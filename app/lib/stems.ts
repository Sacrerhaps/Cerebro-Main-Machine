export interface StemTrack {
  energy: { times: number[]; values: number[] };
  onsets: number[];
}

export interface Stems {
  meta: { backend: string; note: string };
  duration: number;
  stems: Record<string, StemTrack>;
}

export async function loadStems(dir: string): Promise<Stems | null> {
  try {
    const r = await fetch(`${dir}/stems.json`);
    if (!r.ok) return null;
    const d = (await r.json()) as Stems;
    return d && typeof d.stems === "object" && d.stems ? d : null;
  } catch {
    return null;
  }
}

/** Binary search: energy at time t (nearest earlier sample). */
export function energyAt(times: number[], values: number[], t: number): number {
  if (!times.length) return 0;
  let lo = 0;
  let hi = times.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid - 1;
  }
  return values[lo] ?? 0;
}
