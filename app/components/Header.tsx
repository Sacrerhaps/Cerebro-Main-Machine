"use client";

import type { TrackEntry } from "../lib/tracks";

export default function Header({
  tracks,
  currentId,
  onSelect,
}: {
  tracks: TrackEntry[];
  currentId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <header className="topbar">
      <div className="brand">
        <span className="brand-name">Cerebro</span>
        <span className="brand-sub">main machine</span>
      </div>
      <label className="picker">
        <span>Track</span>
        <select value={currentId ?? ""} onChange={(e) => onSelect(e.target.value)} disabled={!tracks.length}>
          {tracks.length === 0 ? <option value="">no tracks in public/tracks.json</option> : null}
          {tracks.map((t) => (
            <option key={t.id} value={t.id}>
              {t.title}
              {t.artist ? ` (${t.artist})` : ""}
            </option>
          ))}
        </select>
      </label>
    </header>
  );
}
