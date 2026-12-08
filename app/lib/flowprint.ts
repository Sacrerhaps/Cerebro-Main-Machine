// Tempo and vocal flow from flowprint.json.
//
// The Python script measures raw signals: a beat grid, and (only when vocals were
// separated) an f0 contour, a vocal energy envelope and vocal onsets. This file turns
// the raw signals into the curves the flow panel draws. The derivation is deterministic
// and every step is reversible except the octave lock, whose correction rate is
// reported in the summary.

export interface VocalsRaw {
  duration: number;
  f0: { times: number[]; hz: (number | null)[] };
  voiced: number[];
  energy: { times: number[]; values: number[] };
  onsets: number[];
}

export interface FlowprintRaw {
  duration: number;
  tempo: number;
  beats: number[];
  tempoMeta?: { method?: string; stable?: boolean; cv?: number; regularity?: number };
  /** Null when no vocal stem was separated for this track. */
  vocals: VocalsRaw | null;
}

export interface TempoInfo {
  tempo: number;
  /** False: do not print a tempo. The beats are too irregular or too few. */
  stable: boolean;
  regularity: number;
  method: string;
  beats: number[];
  beatPeriod: number;
}

export interface FlowNode {
  t: number;
  pitch: number;
  voiced: boolean;
  locked: boolean;
}

export interface VocalFlow {
  duration: number;
  samples: number;
  /** Melodic contour 0-1 around the median pitch. NaN where unvoiced. */
  pitch: number[];
  voiced: number[];
  presence: number[];
  /** Vocal onsets per second in a 2 s window, scaled to its own maximum. */
  cadence: number[];
  /** Share of vocal onsets within 18 percent of a beat period of a beat, in a 4 s window. */
  beatAlign: number[];
  nodes: FlowNode[];
  summary: {
    medianPitchHz: number;
    pitchRangeSemitones: number;
    meanCadenceHz: number;
    onBeatRatio: number;
    voicedRatio: number;
    octaveCorrectedRatio: number;
  };
}

const N = 1024;
const VOCAL_GATE = 0.06;
const LOCK_LAMBDA = 0.35;
const LOCK_BOUND = 12;

export function median(a: number[]): number {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
}

function percentile(sorted: number[], p: number): number {
  if (!sorted.length) return 0;
  return sorted[Math.max(0, Math.min(sorted.length - 1, Math.round((p / 100) * (sorted.length - 1))))];
}

/** Nearest-frame resample. No interpolation across unvoiced gaps, so no pitch is invented there. */
function resampleNearest(times: number[], values: number[], duration: number, n: number): number[] {
  const out = new Array(n).fill(NaN);
  if (!times.length) return out;
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * duration;
    while (j < times.length - 1 && times[j + 1] <= t) j++;
    const hi = Math.min(times.length - 1, j + 1);
    out[i] = Math.abs(times[j] - t) <= Math.abs(times[hi] - t) ? values[j] : values[hi];
  }
  return out;
}

function resampleLinear(times: number[], values: number[], duration: number, n: number): number[] {
  const out = new Array(n).fill(0);
  if (!times.length || !values.length) return out;
  let j = 0;
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * duration;
    while (j < times.length - 1 && times[j + 1] < t) j++;
    const k = Math.min(j + 1, times.length - 1);
    const t0 = times[j];
    const t1 = times[k];
    out[i] = t1 === t0 ? values[j] : values[j] + ((values[Math.min(k, values.length - 1)] - values[j]) * (t - t0)) / (t1 - t0);
  }
  return out;
}

function windowFilterNaN(a: number[], w: number, reduce: (win: number[]) => number): number[] {
  const h = Math.floor(w / 2);
  return a.map((v, i) => {
    if (Number.isNaN(v)) return NaN;
    const win: number[] = [];
    for (let j = -h; j <= h; j++) {
      const k = i + j;
      if (k >= 0 && k < a.length && !Number.isNaN(a[k])) win.push(a[k]);
    }
    return win.length ? reduce(win) : NaN;
  });
}

function makeSampler(times: number[], values: number[]): (t: number) => number {
  if (!times.length) return () => 0;
  return (t: number) => {
    let lo = 0;
    let hi = times.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (times[m] < t) lo = m + 1;
      else hi = m;
    }
    const i0 = Math.max(0, lo - 1);
    const t0 = times[i0];
    const t1 = times[lo];
    return t1 === t0 ? values[i0] : values[i0] + ((values[lo] - values[i0]) * (t - t0)) / (t1 - t0);
  };
}

export function tempoInfo(raw: FlowprintRaw): TempoInfo {
  const beats = raw.beats ?? [];
  const ioi: number[] = [];
  for (let i = 1; i < beats.length; i++) ioi.push(beats[i] - beats[i - 1]);
  const beatPeriod = ioi.length ? median(ioi) : raw.tempo ? 60 / raw.tempo : 0.5;
  return {
    tempo: raw.tempo ?? 0,
    stable: raw.tempoMeta?.stable ?? false,
    regularity: raw.tempoMeta?.regularity ?? 0,
    method: raw.tempoMeta?.method ?? "unknown",
    beats,
    beatPeriod,
  };
}

/**
 * Derive the vocal flow curves. Returns null when the file has no vocals.
 *
 * gateEnergy: optional vocal energy normalized across all stems. Where it is below
 * VOCAL_GATE the frame is treated as having no vocal, which removes pitch that pYIN
 * invents from stem leakage on instrumental passages.
 */
export function buildVocalFlow(raw: FlowprintRaw, gateEnergy?: { times: number[]; values: number[] }): VocalFlow | null {
  const v = raw.vocals;
  const dur = raw.duration || v?.duration || 0;
  if (!v || !dur || !v.f0?.hz?.length) return null;

  const gateSample = gateEnergy?.values?.length ? makeSampler(gateEnergy.times, gateEnergy.values) : null;
  const gated = (t: number) => (gateSample ? gateSample(t) >= VOCAL_GATE : true);
  const { beatPeriod, beats } = tempoInfo(raw);

  // Hz -> semitones around the median pitch (log scale, as the ear hears it).
  const times = v.f0.times;
  const hz = v.f0.hz.map((x, i) => (gated(times[i]) ? x : null));
  const voicedHz = hz.filter((x): x is number => x != null && x > 0);
  const medHz = voicedHz.length ? median(voicedHz) : 0;
  const semisRaw = hz.map((x) => (x != null && x > 0 && medHz > 0 ? 12 * Math.log2(x / medHz) : NaN));

  // Octave lock. pYIN often jumps by an octave between frames. Each voiced frame is moved
  // to the octave that is closest to the previous locked frame, with a pull toward the
  // median (LOCK_LAMBDA) so one bad frame cannot drag the rest of a run away, and a hard
  // bound of one octave around the median so the contour never leaves the range pYIN measures.
  let corrected = 0;
  let voicedFrames = 0;
  const locked: number[] = [];
  let prev: number | null = null;
  for (const s of semisRaw) {
    if (Number.isNaN(s)) {
      locked.push(NaN);
      prev = null;
      continue;
    }
    const anchor = prev ?? 0;
    let best: number | null = null;
    let bestCost = Infinity;
    let bestK = 0;
    for (let k = -2; k <= 2; k++) {
      const c = s + 12 * k;
      if (Math.abs(c) > LOCK_BOUND) continue;
      const cost = Math.abs(c - anchor) + LOCK_LAMBDA * Math.abs(c);
      if (cost < bestCost) {
        best = c;
        bestCost = cost;
        bestK = k;
      }
    }
    if (best === null) {
      best = Math.max(-LOCK_BOUND, Math.min(LOCK_BOUND, s));
      bestK = 0;
    }
    locked.push(best);
    prev = best;
    voicedFrames++;
    if (bestK !== 0) corrected++;
  }

  const semis = windowFilterNaN(windowFilterNaN(locked, 7, median), 9, (w) => w.reduce((a, b) => a + b, 0) / w.length);
  const sortedSemis = semis.filter((x) => !Number.isNaN(x)).sort((a, b) => a - b);
  const half = Math.min(9, Math.max(3, Math.abs(percentile(sortedSemis, 15)), Math.abs(percentile(sortedSemis, 85))));

  const pitchFrames = semis.map((s) => (Number.isNaN(s) ? NaN : Math.max(0, Math.min(1, (s + half) / (2 * half)))));
  const pitch = resampleNearest(times, pitchFrames, dur, N);
  const voiced = resampleNearest(times, hz.map((x) => (x != null && x > 0 ? 1 : 0)), dur, N).map((x) => (x >= 0.5 ? 1 : 0));
  const presence = resampleLinear(v.energy.times, v.energy.values, dur, N).map((e, i) => (voiced[i] ? e : 0));

  // Cadence: onsets per second in a 2 s window.
  const onsets = (v.onsets ?? []).filter((o) => gated(o));
  const CAD_W = 2;
  const rate = new Array(N).fill(0);
  for (let i = 0; i < N; i++) {
    const t = (i / (N - 1)) * dur;
    let c = 0;
    for (const o of onsets) {
      if (o >= t - CAD_W / 2 && o <= t + CAD_W / 2) c++;
      else if (o > t + CAD_W / 2) break;
    }
    rate[i] = c / CAD_W;
  }
  const rateMax = Math.max(1e-4, ...rate);
  const cadence = rate.map((r) => r / rateMax);

  // Beat alignment.
  const tol = 0.18 * beatPeriod;
  const nearestBeat = (t: number): number => {
    if (!beats.length) return Infinity;
    let lo = 0;
    let hi = beats.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (beats[m] < t) lo = m + 1;
      else hi = m;
    }
    let best = Math.abs(beats[lo] - t);
    if (lo > 0) best = Math.min(best, Math.abs(beats[lo - 1] - t));
    return best;
  };
  const ALIGN_W = 4;
  const beatAlign = new Array(N).fill(0);
  for (let i = 0; i < N; i++) {
    const t = (i / (N - 1)) * dur;
    let inWin = 0;
    let lockedN = 0;
    for (const o of onsets) {
      if (o < t - ALIGN_W / 2) continue;
      if (o > t + ALIGN_W / 2) break;
      inWin++;
      if (nearestBeat(o) <= tol) lockedN++;
    }
    beatAlign[i] = inWin ? lockedN / inWin : 0;
  }
  const onBeat = onsets.filter((o) => nearestBeat(o) <= tol).length;

  const pitchAt = (t: number): number => {
    if (!times.length) return NaN;
    let lo = 0;
    let hi = times.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (times[m] < t) lo = m + 1;
      else hi = m;
    }
    const b = Math.max(0, lo - 1);
    return pitchFrames[Math.abs(times[lo] - t) <= Math.abs(times[b] - t) ? lo : b];
  };
  const nodes: FlowNode[] = onsets.map((t) => {
    const p = pitchAt(t);
    return { t, pitch: Number.isNaN(p) ? 0 : p, voiced: !Number.isNaN(p), locked: nearestBeat(t) <= tol };
  });

  const r2 = (x: number) => Math.round(x * 100) / 100;
  return {
    duration: dur,
    samples: N,
    pitch,
    voiced,
    presence,
    cadence,
    beatAlign,
    nodes,
    summary: {
      medianPitchHz: Math.round(medHz * 10) / 10,
      pitchRangeSemitones: Math.round(half * 10) / 10,
      meanCadenceHz: r2(dur ? onsets.length / dur : 0),
      onBeatRatio: r2(onsets.length ? onBeat / onsets.length : 0),
      voicedRatio: r2(hz.length ? voicedHz.length / hz.length : 0),
      octaveCorrectedRatio: r2(voicedFrames ? corrected / voicedFrames : 0),
    },
  };
}

export async function loadFlowprintRaw(dir: string): Promise<FlowprintRaw | null> {
  try {
    const r = await fetch(`${dir}/flowprint.json`);
    if (!r.ok) return null;
    const d = (await r.json()) as FlowprintRaw;
    return d && Array.isArray(d.beats) && typeof d.duration === "number" ? d : null;
  } catch {
    return null;
  }
}
