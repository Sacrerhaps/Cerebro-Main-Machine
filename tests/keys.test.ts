import { describe, expect, it } from "vitest";
import { keyName, keyNameFromScores, localKey, margin } from "../app/lib/keys";

const peak = (idx: number, v = 0.9) => {
  const a = new Array(24).fill(0);
  a[idx] = v;
  return a;
};

describe("key names", () => {
  it("maps score indices to names", () => {
    expect(keyName(0)).toBe("C major");
    expect(keyName(11)).toBe("B major");
    expect(keyName(12)).toBe("C minor");
    expect(keyName(21)).toBe("A minor");
  });
  it("picks the best score", () => {
    expect(keyNameFromScores(peak(2))).toBe("D major");
  });
});

describe("margin", () => {
  it("is the gap between the two best scores", () => {
    const a = new Array(24).fill(0);
    a[3] = 0.9;
    a[4] = 0.6;
    expect(margin(a)).toBeCloseTo(0.3);
  });
});

describe("localKey", () => {
  const scores = [...Array(10).fill(0).map(() => peak(0)), ...Array(10).fill(0).map(() => peak(2))];
  it("follows a modulation", () => {
    expect(localKey(scores, 5, 4)?.name).toBe("C major");
    expect(localKey(scores, 19, 4)?.name).toBe("D major");
  });
  it("shows a tie while the window holds two beats of each key", () => {
    expect(localKey(scores, 11, 4)?.margin).toBeCloseTo(0);
  });
  it("leans toward the new key once it has more beats in the window", () => {
    const k = localKey(scores, 12, 4);
    expect(k?.name).toBe("D major");
    expect(k?.margin).toBeCloseTo(0.9 * 0.5);
  });
  it("returns null without data or before the first beat", () => {
    expect(localKey([], 3)).toBeNull();
    expect(localKey(scores, -1)).toBeNull();
  });
});
