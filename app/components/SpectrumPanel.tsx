"use client";

import { useEffect, useRef } from "react";
import Panel from "./Panel";
import { getOrCreateSource } from "../lib/audioSourceCache";
import { COLORS, prepareCanvas } from "../lib/canvas";
import { player } from "../lib/player";
import { useVisibleRaf } from "../lib/useFrame";

const BARS = 48;

export default function SpectrumPanel({ ready }: { ready: boolean }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const analyser = useRef<AnalyserNode | null>(null);
  const data = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const shown = useRef<number[]>(new Array(BARS).fill(0));

  useEffect(() => {
    if (!ready) return;
    const { source, ctx } = getOrCreateSource(player.audio());
    const a = ctx.createAnalyser();
    a.fftSize = 4096;
    a.smoothingTimeConstant = 0.6;
    source.connect(a);
    analyser.current = a;
    data.current = new Uint8Array(new ArrayBuffer(a.frequencyBinCount));
    return () => {
      source.disconnect(a);
      analyser.current = null;
    };
  }, [ready]);

  useVisibleRaf(boxRef, () => {
    const c = canvasRef.current;
    if (!c) return;
    const p = prepareCanvas(c);
    if (!p) return;
    const { ctx, w, h } = p;
    const a = analyser.current;
    const d = data.current;
    const playing = player.state().playing;
    if (a && d && playing) {
      a.getByteFrequencyData(d);
      const sr = a.context.sampleRate;
      const binHz = sr / a.fftSize;
      const lo = 40;
      const hi = Math.min(16000, sr / 2);
      for (let b = 0; b < BARS; b++) {
        const f0 = lo * Math.pow(hi / lo, b / BARS);
        const f1 = lo * Math.pow(hi / lo, (b + 1) / BARS);
        const i0 = Math.max(0, Math.floor(f0 / binHz));
        const i1 = Math.max(i0 + 1, Math.ceil(f1 / binHz));
        let m = 0;
        for (let i = i0; i < i1 && i < d.length; i++) m = Math.max(m, d[i]);
        shown.current[b] = m / 255;
      }
    } else {
      for (let b = 0; b < BARS; b++) shown.current[b] *= 0.85;
    }
    const bw = w / BARS;
    ctx.fillStyle = COLORS.accent;
    for (let b = 0; b < BARS; b++) {
      const v = shown.current[b];
      ctx.globalAlpha = 0.3 + v * 0.7;
      ctx.fillRect(b * bw + 1, h - v * (h - 4), bw - 2, v * (h - 4));
    }
    ctx.globalAlpha = 1;
  }, 30);

  return (
    <Panel title="Spectrum" note="live FFT of the playing audio, 40 Hz to 16 kHz" className="area-spectrum">
      <div ref={boxRef} className="canvas-box">
        <canvas ref={canvasRef} />
      </div>
    </Panel>
  );
}
