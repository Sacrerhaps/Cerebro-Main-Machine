// Key helpers shared by the panels. Nothing here estimates a key; scores come from the
// analysis scripts (scripts/gen_key.py, scripts/gen_chords.py).
//
// Score order everywhere: major C..B at 0-11, then minor c..b at 12-23.

export const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export function keyName(index: number): string {
  return `${NOTE_NAMES[index % 12]} ${index < 12 ? "major" : "minor"}`;
}

export function argmax(a: number[]): number {
  let best = 0;
  for (let i = 1; i < a.length; i++) if (a[i] > a[best]) best = i;
  return best;
}

export function keyNameFromScores(scores: number[]): string {
  return keyName(argmax(scores));
}

/** Gap between the best and the second best score. */
export function margin(scores: number[]): number {
  const s = [...scores].sort((a, b) => b - a);
  return s.length > 1 ? s[0] - s[1] : 0;
}

export interface LocalKey {
  name: string;
  index: number;
  margin: number;
}

/**
 * Key over a short window: the mean of the per-beat score vectors for beats
 * (i - window, i]. This is a sliding view of the same correlations the whole-track
 * key uses, so a modulation shows up here before it shows up in the track average.
 */
export function localKey(keyScores: number[][], i: number, window = 8): LocalKey | null {
  if (!keyScores.length || i < 0) return null;
  const end = Math.min(i, keyScores.length - 1);
  const start = Math.max(0, end - window + 1);
  const mean = new Array(24).fill(0);
  for (let b = start; b <= end; b++) for (let k = 0; k < 24; k++) mean[k] += keyScores[b][k];
  const n = end - start + 1;
  for (let k = 0; k < 24; k++) mean[k] /= n;
  const index = argmax(mean);
  return { name: keyName(index), index, margin: margin(mean) };
}
