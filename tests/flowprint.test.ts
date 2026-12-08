import { describe, expect, it } from "vitest";
import { buildVocalFlow, median, tempoInfo, type FlowprintRaw } from "../app/lib/flowprint";

function raw(overrides: Partial<FlowprintRaw> = {}): FlowprintRaw {
  const beats = Array.from({ length: 40 }, (_, i) => i * 0.5);
  return { duration: 20, tempo: 120, beats, tempoMeta: { method: "test", stable: true, regularity: 1 }, vocals: null, ...overrides };
}

function vocals(hzAt: (t: number) => number | null) {
  const times = Array.from({ length: 400 }, (_, i) => i * 0.05);
  const hz = times.map(hzAt);
  return {
    duration: 20,
    f0: { times, hz },
    voiced: hz.map((h) => (h ? 1 : 0)),
    energy: { times, values: times.map(() => 0.8) },
    onsets: [0.5, 1.0, 1.52, 2.01, 3.3],
  };
}

describe("tempoInfo", () => {
  it("uses the median beat interval for the period", () => {
    expect(tempoInfo(raw()).beatPeriod).toBeCloseTo(0.5);
  });
  it("treats a missing stability flag as unstable", () => {
    expect(tempoInfo(raw({ tempoMeta: undefined })).stable).toBe(false);
  });
});

describe("buildVocalFlow", () => {
  it("returns null when there are no vocals", () => {
    expect(buildVocalFlow(raw())).toBeNull();
  });

  it("keeps the contour flat for a steady note and leaves gaps unvoiced", () => {
    const flow = buildVocalFlow(raw({ vocals: vocals((t) => (t > 10 ? null : 220)) }))!;
    expect(flow.summary.medianPitchHz).toBe(220);
    const voicedPitch = flow.pitch.filter((p) => !Number.isNaN(p));
    expect(Math.max(...voicedPitch) - Math.min(...voicedPitch)).toBeLessThan(1e-6);
    expect(Number.isNaN(flow.pitch[flow.samples - 1])).toBe(true);
  });

  it("folds a short octave jump back to the surrounding octave", () => {
    const flow = buildVocalFlow(raw({ vocals: vocals((t) => (t >= 5 && t < 5.5 ? 440 : 220)) }))!;
    expect(flow.summary.octaveCorrectedRatio).toBeGreaterThan(0);
    const voicedPitch = flow.pitch.filter((p) => !Number.isNaN(p));
    expect(Math.max(...voicedPitch) - Math.min(...voicedPitch)).toBeLessThan(0.1);
  });

  it("marks onsets near a beat as locked", () => {
    const flow = buildVocalFlow(raw({ vocals: vocals(() => 220) }))!;
    const byT = Object.fromEntries(flow.nodes.map((n) => [n.t, n.locked]));
    expect(byT[0.5]).toBe(true);
    expect(byT[3.3]).toBe(false);
  });
});

describe("median", () => {
  it("handles empty and odd inputs", () => {
    expect(median([])).toBe(0);
    expect(median([3, 1, 2])).toBe(2);
  });
});
