"use client";

import { useRef } from "react";
import Panel from "./Panel";
import { COLORS, prepareCanvas } from "../lib/canvas";
import { NOTE_NAMES } from "../lib/keys";
import { player } from "../lib/player";
import { timeBus } from "../lib/timeBus";
import { useTime, useVisibleRaf } from "../lib/useFrame";
import {
  chromaAt,
  harmonicRhythm,
  prettyChord,
  recentSegments,
  segmentAt,
  type Band,
  type Chords,
  type ChromaSync,
} from "../lib/chords";

const BAND_ALPHA: Record<Band, number> = { confident: 1, likely: 0.85, uncertain: 0.5, conflict: 0.4 };
const PC_COLORS = ["#e07a6a", "#e0955a", "#e0b45a", "#b9c46c", "#7dc46c", "#6cc4a5", "#6cc0c4", "#6c9fc4", "#7d8bd6", "#9c83d6", "#c283d6", "#d683b0"];
const ZERO = new Array(12).fill(0);

export default function HarmonyPanel({ chords, chroma }: { chords: Chords | null; chroma: ChromaSync | null }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const wheelRef = useRef<HTMLCanvasElement>(null);
  const stripRef = useRef<HTMLCanvasElement>(null);
  const shown = useRef<number[]>(new Array(12).fill(0));
  const lastMs = useRef(0);
  const t = useTime(150);

  const seg = segmentAt(chords, t);
  const recent = recentSegments(chords, t, 6);

  useVisibleRaf(boxRef, (now) => {
    const time = timeBus.get();
    const playing = player.state().playing;

    // Wheel: ease toward the measured chroma. Between two beats the target is a straight
    // line between the two measured vectors; no new information is added.
    const wheel = wheelRef.current;
    if (wheel) {
      const target = chromaAt(chroma, time) ?? ZERO;
      const dt = lastMs.current ? Math.min(0.1, (now - lastMs.current) / 1000) : 0.016;
      lastMs.current = now;
      const k = playing ? 1 - Math.exp(-dt / 0.05) : 1;
      for (let i = 0; i < 12; i++) shown.current[i] += (target[i] - shown.current[i]) * k;
      drawWheel(wheel, shown.current, segmentAt(chords, time));
    }
    if (stripRef.current) drawStrip(stripRef.current, chords, time);
  }, 30);

  const seekStrip = (e: React.MouseEvent) => {
    if (!chords?.segments.length) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const end = chords.segments[chords.segments.length - 1].end;
    player.seek(((e.clientX - rect.left) / rect.width) * end);
  };

  return (
    <Panel
      title="Harmony"
      note={chords ? `${chords.meta.vocab} templates, ${chords.meta.method} smoothing` : undefined}
      className="area-harmony"
    >
      <div ref={boxRef} className="harmony">
        <div className="wheel-col">
          <canvas ref={wheelRef} className="wheel" />
        </div>
        <div className="harmony-info">
          <div className="label">Recent chords</div>
          <div className="chips">
            {recent.length ? (
              recent.map((s, i) => (
                <span
                  key={`${s.start}-${i}`}
                  className={`chip ${i === recent.length - 1 ? "now" : ""}`}
                  style={{ opacity: BAND_ALPHA[s.conf] }}
                  title={`${s.start.toFixed(1)} to ${s.end.toFixed(1)} s, ${s.beats} beats, margin ${s.margin.toFixed(3)}, ${s.conf}`}
                >
                  {prettyChord(s.label)}
                  {s.uncertain ? "?" : ""}
                </span>
              ))
            ) : (
              <span className="empty-inline">{chords ? "-" : "no chord data"}</span>
            )}
          </div>
          <div className="label">Chord changes, last 10 s</div>
          <div className="value">{chords ? harmonicRhythm(chords, t) : "-"}</div>
          <div className="label">Segment confidence</div>
          <div className="value">{seg ? `${seg.conf} (${seg.margin.toFixed(3)})` : "-"}</div>
        </div>
      </div>
      <canvas ref={stripRef} className="strip" onClick={seekStrip} aria-label="Chord timeline" />
    </Panel>
  );
}

function drawWheel(canvas: HTMLCanvasElement, values: number[], seg: ReturnType<typeof segmentAt>) {
  const p = prepareCanvas(canvas);
  if (!p) return;
  const { ctx, w, h } = p;
  const cx = w / 2;
  const cy = h / 2;
  const outer = Math.max(0, Math.min(cx, cy) - 13);
  const inner = outer * 0.45;
  for (let i = 0; i < 12; i++) {
    const a0 = (i / 12) * Math.PI * 2 - Math.PI / 2 - Math.PI / 12;
    const a1 = a0 + (Math.PI * 2) / 12;
    const e = Math.max(0, Math.min(1, values[i] || 0));
    const r = inner + (outer - inner) * e;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a0) * inner, cy + Math.sin(a0) * inner);
    ctx.arc(cx, cy, r, a0, a1);
    ctx.lineTo(cx + Math.cos(a1) * inner, cy + Math.sin(a1) * inner);
    ctx.arc(cx, cy, inner, a1, a0, true);
    ctx.closePath();
    ctx.globalAlpha = 0.2 + e * 0.8;
    ctx.fillStyle = PC_COLORS[i];
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 0.5;
    ctx.stroke();
    const la = a0 + Math.PI / 12;
    ctx.font = `${e > 0.3 ? "bold " : ""}10px ui-monospace, Menlo, monospace`;
    ctx.fillStyle = e > 0.3 ? PC_COLORS[i] : COLORS.faint;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(NOTE_NAMES[i], cx + Math.cos(la) * (outer + 8), cy + Math.sin(la) * (outer + 8));
  }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (seg && seg.label !== "N") {
    ctx.globalAlpha = BAND_ALPHA[seg.conf];
    ctx.font = "600 18px ui-sans-serif, system-ui";
    ctx.fillStyle = COLORS.fg;
    ctx.fillText(prettyChord(seg.label) + (seg.uncertain ? " ?" : ""), cx, cy);
    ctx.globalAlpha = 1;
  } else if (seg) {
    ctx.font = "11px ui-monospace, Menlo, monospace";
    ctx.fillStyle = COLORS.muted;
    ctx.fillText("no chord", cx, cy);
  }
}

function drawStrip(canvas: HTMLCanvasElement, chords: Chords | null, time: number) {
  const p = prepareCanvas(canvas);
  if (!p || !chords?.segments.length) return;
  const { ctx, w, h } = p;
  const end = chords.segments[chords.segments.length - 1].end;
  ctx.font = "10px ui-monospace, Menlo, monospace";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  for (const s of chords.segments) {
    const x0 = (s.start / end) * w;
    const x1 = (s.end / end) * w;
    ctx.globalAlpha = BAND_ALPHA[s.conf] * 0.55;
    ctx.fillStyle = s.label === "N" ? COLORS.faint : s.conf === "conflict" ? COLORS.bad : COLORS.accent;
    ctx.fillRect(x0 + 0.5, 2, Math.max(0.5, x1 - x0 - 1), h - 4);
    ctx.globalAlpha = 1;
    if (x1 - x0 > 22) {
      ctx.fillStyle = COLORS.fg;
      ctx.fillText(prettyChord(s.label), x0 + 3, h / 2);
    }
  }
  const x = (time / end) * w;
  ctx.strokeStyle = COLORS.fg;
  ctx.beginPath();
  ctx.moveTo(x, 0);
  ctx.lineTo(x, h);
  ctx.stroke();
}
