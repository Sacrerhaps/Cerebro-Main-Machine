"use client";

import { useRef } from "react";
import Panel from "./Panel";
import { COLORS, prepareCanvas } from "../lib/canvas";
import { player } from "../lib/player";
import { timeBus } from "../lib/timeBus";
import { useVisibleRaf } from "../lib/useFrame";
import type { Stems } from "../lib/stems";

export default function StemPanel({ stems }: { stems: Stems | null }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useVisibleRaf(boxRef, () => {
    const c = canvasRef.current;
    if (!c) return;
    const p = prepareCanvas(c);
    if (!p) return;
    const { ctx, w, h } = p;
    if (!stems) return;
    const names = Object.keys(stems.stems);
    const dur = stems.duration || 1;
    const rowH = h / names.length;
    const labelW = 78;
    ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textBaseline = "middle";
    names.forEach((name, r) => {
      const y0 = r * rowH;
      const color = COLORS.stems[r % COLORS.stems.length];
      const e = stems.stems[name].energy;
      ctx.fillStyle = COLORS.muted;
      ctx.fillText(name, 4, y0 + rowH / 2);
      ctx.strokeStyle = COLORS.line;
      ctx.beginPath();
      ctx.moveTo(labelW, y0 + rowH - 0.5);
      ctx.lineTo(w, y0 + rowH - 0.5);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(labelW, y0 + rowH - 3);
      for (let i = 0; i < e.times.length; i++) {
        const x = labelW + (e.times[i] / dur) * (w - labelW);
        ctx.lineTo(x, y0 + rowH - 3 - e.values[i] * (rowH - 8));
      }
      ctx.lineTo(w, y0 + rowH - 3);
      ctx.closePath();
      ctx.fillStyle = color + "55";
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.stroke();
    });
    const x = labelW + (timeBus.get() / dur) * (w - labelW);
    ctx.strokeStyle = COLORS.fg;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }, 30);

  const seek = (e: React.MouseEvent) => {
    if (!stems) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const labelW = 78;
    const f = (e.clientX - rect.left - labelW) / (rect.width - labelW);
    if (f >= 0 && f <= 1) player.seek(f * stems.duration);
  };

  return (
    <Panel
      title="Energy by component"
      note={stems ? (stems.meta.backend === "hpss" ? "HPSS components, not instrument stems" : stems.meta.note) : undefined}
      className="area-stems"
    >
      <div ref={boxRef} className="canvas-box" onClick={seek}>
        {stems ? <canvas ref={canvasRef} /> : <p className="empty">No stems.json for this track. Run scripts/gen_stems.py.</p>}
      </div>
    </Panel>
  );
}
