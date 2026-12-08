"use client";

import Panel from "./Panel";
import { beatIndexAt, type Chords } from "../lib/chords";
import { keyName, localKey } from "../lib/keys";
import type { KeyReport } from "../lib/keyReport";
import { useTime } from "../lib/useFrame";

export default function KeyPanel({ report, chords }: { report: KeyReport | null; chords: Chords | null }) {
  const t = useTime(200);
  const i = chords ? beatIndexAt(chords.beats, t) : -1;
  const local = chords && i >= 0 ? localKey(chords.keyScores, i, 8) : null;

  if (!report) {
    return (
      <Panel title="Key" className="area-key">
        <p className="empty">No key.json for this track. Run scripts/gen_key.py.</p>
      </Panel>
    );
  }

  const top = report.keyScores
    .map((s, idx) => ({ idx, s }))
    .sort((a, b) => b.s - a.s)
    .slice(0, 5);
  const max = top[0]?.s || 1;

  return (
    <Panel title="Key" note={report.meta.profiles} className="area-key">
      {report.tonal ? (
        <>
          <div className="label">Whole track</div>
          <div className="big">
            {report.key}
            {report.uncertain ? <span className="flag"> ? margin below gate</span> : null}
          </div>
          <div className="meta">
            correlation {report.keyCorr.toFixed(3)}, margin {report.keyMargin.toFixed(3)} (gate {report.meta.marginGate})
          </div>
          <div className="label">Last 8 beats</div>
          <div className="value">{local ? `${local.name} (margin ${local.margin.toFixed(3)})` : "-"}</div>
          <div className="bars">
            {top.map((r) => (
              <div className="bar-row" key={r.idx}>
                <span className="bar-name">{keyName(r.idx)}</span>
                <span className="bar-track">
                  <span className="bar-fill" style={{ width: `${Math.max(0, r.s / max) * 100}%` }} />
                </span>
                <span className="bar-num">{r.s.toFixed(2)}</span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="big muted">No key reported</div>
          <div className="meta">Tonality gate failed on: {report.gate.failed.join(", ") || "n/a"}.</div>
        </>
      )}
    </Panel>
  );
}
