import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  beatIndexAt,
  chromaAt,
  harmonicRhythm,
  isChords,
  prettyChord,
  recentSegments,
  segmentAt,
  type Chords,
} from "../app/lib/chords";

const seg = (start: number, end: number, label: string, conf: "confident" | "uncertain" = "confident") => ({
  start, end, label, beats: 2, margin: 0.2, conf, uncertain: conf === "uncertain",
});

const chords: Chords = {
  meta: { grid: "test", method: "dp", vocab: "majmin", lambda: 0.15, fitGate: 0.55 },
  beats: [1, 2, 3, 4],
  labels: ["C:maj", "C:maj", "G:maj", "G:maj"],
  margin: [0.2, 0.2, 0.2, 0.2],
  fit: [1, 1, 1, 1],
  segments: [seg(1, 3, "C:maj"), seg(3, 5, "G:maj", "uncertain")],
  keyScores: [],
};

describe("beatIndexAt", () => {
  it("returns -1 before the first beat", () => {
    expect(beatIndexAt([1, 2, 3], 0.5)).toBe(-1);
  });
  it("returns the beat that contains t", () => {
    expect(beatIndexAt([1, 2, 3], 1)).toBe(0);
    expect(beatIndexAt([1, 2, 3], 2.99)).toBe(1);
    expect(beatIndexAt([1, 2, 3], 10)).toBe(2);
  });
  it("handles an empty grid", () => {
    expect(beatIndexAt([], 1)).toBe(-1);
  });
});

describe("segment lookups", () => {
  it("finds the segment that contains t", () => {
    expect(segmentAt(chords, 2)?.label).toBe("C:maj");
    expect(segmentAt(chords, 3)?.label).toBe("G:maj");
    expect(segmentAt(chords, 9)).toBeNull();
    expect(segmentAt(null, 2)).toBeNull();
  });
  it("lists recent segments oldest first", () => {
    expect(recentSegments(chords, 3.5, 6).map((s) => s.label)).toEqual(["C:maj", "G:maj"]);
    expect(recentSegments(chords, 2, 6).map((s) => s.label)).toEqual(["C:maj"]);
  });
  it("counts chord changes in a window", () => {
    expect(harmonicRhythm(chords, 4, 10)).toBe(2);
    expect(harmonicRhythm(chords, 4, 1.5)).toBe(1);
  });
});

describe("chromaAt", () => {
  const cs = { meta: { grid: "t" }, beats: [0, 2], chroma: [new Array(12).fill(0), new Array(12).fill(1)] };
  it("interpolates between the two surrounding beats", () => {
    expect(chromaAt(cs, 1)?.[0]).toBeCloseTo(0.5);
  });
  it("returns null before the first beat and for no data", () => {
    expect(chromaAt(cs, -1)).toBeNull();
    expect(chromaAt(null, 1)).toBeNull();
  });
});

describe("prettyChord", () => {
  it("formats Harte labels", () => {
    expect(prettyChord("A:min")).toBe("Am");
    expect(prettyChord("C:maj")).toBe("C");
    expect(prettyChord("G:7")).toBe("G7");
    expect(prettyChord("N")).toBe("-");
  });
});

describe("schema check", () => {
  it("rejects files with a missing or renamed field", () => {
    expect(isChords({ ...chords, segments: undefined })).toBe(false);
    expect(isChords({ ...chords, segments: [{ ...seg(0, 1, "C:maj"), conf: "maybe" }] })).toBe(false);
    expect(isChords(null)).toBe(false);
  });
  it("accepts the committed demo file", () => {
    const raw = JSON.parse(readFileSync(join(__dirname, "../public/analysis/demo/chords.json"), "utf-8"));
    expect(isChords(raw)).toBe(true);
    expect(raw.keyScores).toHaveLength(raw.beats.length);
    expect(raw.keyScores[0]).toHaveLength(24);
  });
});
