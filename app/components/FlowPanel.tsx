"use client";

import { useMemo, useRef } from "react";
import Panel from "./Panel";
import { COLORS, prepareCanvas } from "../lib/canvas";
import type { VocalFlow } from "../lib/flowprint";
import { player } from "../lib/player";
import { timeBus } from "../lib/timeBus";
import { useVisibleRaf } from "../lib/useFrame";

export default function FlowPanel({ flow }: { flow: VocalFlow | null }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useVisibleRaf(boxRef, () => {
    const c = canvasRef.current;
    if (!c || !flow) return;
    const p = prepareCanvas(c);
    if (!p) return;
    const { ctx, w, h } = p;
    const n = flow.samples;
    const X = (i: number) => (i / (n - 1)) * w;

    // cadence and beat alignment as faint areas under the contour
    for (const [series, color] of [[flow.cadence, COLORS.warn], [flow.beatAlign, COLORS.stems[2]]] as const) {
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let i = 0; i < n; i++) ctx.lineTo(X(i), h - series[i] * h * 0.35);
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = color;
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // pitch contour, broken at unvoiced gaps
    ctx.strokeStyle = COLORS.accent;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    let pen = false;
    for (let i = 0; i < n; i++) {
      const v = flow.pitch[i];
      if (Number.isNaN(v)) {
        pen = false;
        continue;
      }
      const y = (1 - v) * (h * 0.85) + 4;
      if (pen) ctx.lineTo(X(i), y);
      else ctx.moveTo(X(i), y);
      pen = true;
    }
    ctx.stroke();

    // vocal onsets, filled when locked to a beat
    for (const nd of flow.nodes) {
      const x = (nd.t / flow.duration) * w;
      const y = nd.voiced ? (1 - nd.pitch) * (h * 0.85) + 4 : h - 4;
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      if (nd.locked) {
        ctx.fillStyle = COLORS.fg;
        ctx.fill();
      } else {
        ctx.strokeStyle = COLORS.muted;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    const x = (timeBus.get() / flow.duration) * w;
    ctx.strokeStyle = COLORS.fg;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }, 30, !!flow);

  const s = flow?.summary;
  const seek = (e: React.MouseEvent) => {
    if (!flow) return;
    const r = e.currentTarget.getBoundingClientRect();
    player.seek(((e.clientX - r.left) / r.width) * flow.duration);
  };
  const stats = useMemo(
    () =>
      s
        ? [
            ["median pitch", `${s.medianPitchHz} Hz`],
            ["voiced", `${Math.round(s.voicedRatio * 100)}%`],
            ["on beat", `${Math.round(s.onBeatRatio * 100)}%`],
            ["octave corrected", `${Math.round(s.octaveCorrectedRatio * 100)}%`],
          ]
        : [],
    [s],
  );

  return (
    <Panel title="Vocal flow" note="pitch contour, onsets, beat lock" className="area-flow">
      {flow ? (
        <div ref={boxRef}>
          <div className="canvas-box short" onClick={seek}>
            <canvas ref={canvasRef} />
          </div>
          <div className="stats">
            {stats.map(([k, v]) => (
              <span key={k}>
                {k} <b>{v}</b>
              </span>
            ))}
          </div>
        </div>
      ) : (
        <p className="empty">
          No vocal flowprint for this track. It needs a separated vocal stem: run scripts/gen_flowprint.py with --vocals
          (requires demucs and its model weights).
        </p>
      )}
    </Panel>
  );
}
