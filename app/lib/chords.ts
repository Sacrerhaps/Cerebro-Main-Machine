// Readers for chords.json and chroma_sync.json.
//
// Nothing is decided here. Labels, margins, confidence bands and the per-beat key
// scores are produced by the Python scripts; this file loads them and looks up the
// value at a given time.

export type Band = "conflict" | "uncertain" | "likely" | "confident";

export interface ChordSegment {
  start: number;
  end: number;
  /** Harte notation: "C:maj", "A:min", or "N" for no chord. */
  label: string;
  beats: number;
  /** Margin of the segment's mean score vector. */
  margin: number;
  conf: Band;
  /** True when the band is "conflict" or "uncertain". */
  uncertain: boolean;
}

export interface Chords {
  meta: { grid: string; method: string; vocab: string; lambda: number; fitGate: number };
  beats: number[];
  labels: string[];
  margin: number[];
  fit: number[];
  segments: ChordSegment[];
  /** [beat][24]: correlation with each key profile. Major C..B, then minor c..b. */
  keyScores: number[][];
}

export interface ChromaSync {
  meta: { backend?: string; grid: string };
  beats: number[];
  chroma: number[][]; // [beat][12]
}

const BANDS = new Set(["conflict", "uncertain", "likely", "confident"]);

/** Schema check at the JSON boundary. Returns false for files the UI cannot read. */
export function isChords(d: unknown): d is Chords {
  const c = d as Chords;
  return (
    !!c &&
    Array.isArray(c.beats) &&
    Array.isArray(c.labels) &&
    Array.isArray(c.segments) &&
    Array.isArray(c.keyScores) &&
    c.segments.every(
      (s) => typeof s?.label === "string" && typeof s?.start === "number" && typeof s?.end === "number" && BANDS.has(s?.conf),
    )
  );
}

export async function loadChords(dir: string): Promise<Chords | null> {
  try {
    const r = await fetch(`${dir}/chords.json`);
    if (!r.ok) return null;
    const d = await r.json();
    return isChords(d) ? d : null;
  } catch {
    return null;
  }
}

export async function loadChromaSync(dir: string): Promise<ChromaSync | null> {
  try {
    const r = await fetch(`${dir}/chroma_sync.json`);
    if (!r.ok) return null;
    const d = (await r.json()) as ChromaSync;
    return Array.isArray(d?.beats) && Array.isArray(d?.chroma) ? d : null;
  } catch {
    return null;
  }
}

/** Index of the beat that contains t, or -1 before the first beat. */
export function beatIndexAt(beats: number[], t: number): number {
  if (!beats.length || t < beats[0]) return -1;
  let lo = 0;
  let hi = beats.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (beats[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/** The chord segment that contains t. */
export function segmentAt(c: Chords | null, t: number): ChordSegment | null {
  if (!c) return null;
  for (let i = c.segments.length - 1; i >= 0; i--) {
    const s = c.segments[i];
    if (t >= s.start && t < s.end) return s;
  }
  return null;
}

/** The last n segments that started at or before t, oldest first. */
export function recentSegments(c: Chords | null, t: number, n = 6): ChordSegment[] {
  if (!c) return [];
  return c.segments.filter((s) => s.start <= t).slice(-n);
}

/** Chroma at t, linearly interpolated between the two surrounding beats. */
export function chromaAt(cs: ChromaSync | null, t: number): number[] | null {
  if (!cs) return null;
  const i = beatIndexAt(cs.beats, t);
  if (i < 0 || i >= cs.chroma.length) return null;
  const a = cs.chroma[i];
  const b = cs.chroma[i + 1];
  if (!b) return a;
  const span = cs.beats[i + 1] - cs.beats[i];
  if (!(span > 0)) return a;
  const f = Math.max(0, Math.min(1, (t - cs.beats[i]) / span));
  return a.map((v, k) => v + (b[k] - v) * f);
}

/** Chord changes in the last `win` seconds. A count, not an estimate. */
export function harmonicRhythm(c: Chords | null, t: number, win = 10): number {
  if (!c) return 0;
  return c.segments.filter((s) => s.start > t - win && s.start <= t).length;
}

/** "A:min" -> "Am", "C:maj" -> "C", "N" -> "-". */
export function prettyChord(label: string): string {
  if (!label || label === "N") return "-";
  const [root, q] = label.split(":");
  return q === "min" ? `${root}m` : q === "7" ? `${root}7` : q === "dim" ? `${root}dim` : root;
}
