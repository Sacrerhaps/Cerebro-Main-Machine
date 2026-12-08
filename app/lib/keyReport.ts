export interface KeyReport {
  meta: { backend: string; profiles: string; marginGate: number };
  /** False when the tonality gate failed: no key is reported. */
  tonal: boolean;
  key: string | null;
  keyCorr: number;
  keyMargin: number;
  /** True when the margin between the best two candidates is below the margin gate. */
  uncertain: boolean;
  gate: { tonal: boolean; signals: Record<string, number>; failed: string[]; thresholds: Record<string, string> };
  keyScores: number[];
  chroma: number[];
}

export async function loadKeyReport(dir: string): Promise<KeyReport | null> {
  try {
    const r = await fetch(`${dir}/key.json`);
    if (!r.ok) return null;
    const d = (await r.json()) as KeyReport;
    return d && typeof d.tonal === "boolean" && Array.isArray(d.keyScores) && d.keyScores.length === 24 ? d : null;
  } catch {
    return null;
  }
}
