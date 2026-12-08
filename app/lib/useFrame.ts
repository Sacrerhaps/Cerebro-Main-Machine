"use client";
// Small hooks for components that draw on a canvas or follow the playback time.
import { useEffect, useRef, useState } from "react";
import { timeBus } from "./timeBus";

/**
 * Calls onFrame at most `fps` times a second while `enabled` and while the element is
 * on screen. Stops by itself when the element scrolls out of view.
 */
export function useVisibleRaf(
  targetRef: React.RefObject<Element | null>,
  onFrame: (now: number) => void,
  fps = 30,
  enabled = true,
) {
  const cb = useRef(onFrame);
  cb.current = onFrame;

  useEffect(() => {
    if (!enabled) return;
    const el = targetRef.current;
    let visible = true;
    let raf = 0;
    let last = 0;
    const interval = 1000 / Math.max(1, fps);
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible || now - last < interval) return;
      last = now;
      cb.current(now);
    };
    let io: IntersectionObserver | null = null;
    if (el && typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver((entries) => {
        visible = entries[0]?.isIntersecting ?? true;
      }, { threshold: 0.02 });
      io.observe(el);
    }
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      io?.disconnect();
    };
  }, [targetRef, fps, enabled]);
}

/** The playback time as React state, updated at most every `minMs` milliseconds. */
export function useTime(minMs = 120): number {
  const [t, setT] = useState(0);
  const last = useRef(0);
  useEffect(() => {
    setT(timeBus.get());
    return timeBus.on((nt) => {
      const now = performance.now();
      if (now - last.current < minMs) return;
      last.current = now;
      setT(nt);
    });
  }, [minMs]);
  return t;
}
