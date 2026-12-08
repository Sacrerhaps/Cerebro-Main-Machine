export interface TrackEntry {
  id: string;
  title: string;
  artist?: string;
  /** URL of the file the browser plays. */
  audio: string;
  /** URL directory that holds this track's analysis JSON. */
  analysis: string;
}

export async function loadTracks(): Promise<TrackEntry[]> {
  try {
    const r = await fetch("/tracks.json");
    if (!r.ok) return [];
    const d = (await r.json()) as TrackEntry[];
    return Array.isArray(d) ? d.filter((t) => t && t.id && t.audio && t.analysis) : [];
  } catch {
    return [];
  }
}
