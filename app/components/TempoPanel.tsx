"use client";

import { useRef } from "react";
import Panel from "./Panel";
import { beatIndexAt } from "../lib/chords";
import type { TempoInfo } from "../lib/flowprint";
import { timeBus } from "../lib/timeBus";
import { useVisibleRaf } from "../lib/useFrame";

export default function TempoPanel({ info }: { info: TempoInfo | null }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const dotRef = useRef<HTMLSpanElement>(null);
  const countRef = useRef<HTMLSpanElement>(null);

  useVisibleRaf(boxRef, () => {
    if (!info || !dotRef.current) return;
    const t = timeBus.get();
    const i = beatIndexAt(info.beats, t);
    const since = i >= 0 ? t - info.beats[i] : 9;
    dotRef.current.style.opacity = String(Math.max(0.15, 1 - since / 0.25));
    if (countRef.current) countRef.current.textContent = i >= 0 ? String(i + 1) : "-";
  }, 30);

  return (
    <Panel title="Tempo" note={info?.method} className="area-tempo">
      <div ref={boxRef}>
        {!info ? (
          <p className="empty">No flowprint.json for this track. Run scripts/gen_flowprint.py.</p>
        ) : info.stable ? (
          <>
            <div className="big">
              {info.tempo.toFixed(1)} <span className="unit">BPM</span>
              <span ref={dotRef} className="pulse" />
            </div>
            <div className="meta">
              {info.beats.length} beats, regularity {Math.round(info.regularity * 100)}% (intervals within 15% of the median)
            </div>
            <div className="meta">
              beat <span ref={countRef}>-</span>
            </div>
          </>
        ) : (
          <>
            <div className="big muted">No stable tempo</div>
            <div className="meta">The beat intervals are too irregular, or there are too few beats, to report a tempo.</div>
          </>
        )}
      </div>
    </Panel>
  );
}
