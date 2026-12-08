"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { player } from "../lib/player";
import { timeBus } from "../lib/timeBus";
import { resumeAudioContext } from "../lib/audioSourceCache";
import { formatTime } from "../lib/format";
import { useTime } from "../lib/useFrame";

export default function Transport({ title }: { title: string | null }) {
  const t = useTime(100);
  const [playing, setPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(() => player.state().volume);
  const [repeat, setRepeat] = useState(false);
  const repeatRef = useRef(repeat);
  repeatRef.current = repeat;

  useEffect(
    () =>
      player.on((s) => {
        setPlaying(s.playing);
        setDuration(s.duration);
      }),
    [],
  );

  useEffect(() => {
    player.setOnEnded(() => {
      if (repeatRef.current) {
        player.seek(0);
        player.play();
      }
    });
    return () => player.setOnEnded(null);
  }, []);

  const toggle = useCallback(() => {
    resumeAudioContext(player.audio());
    player.toggle();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === " ") {
        e.preventDefault();
        toggle();
      } else if (e.key === "ArrowLeft") {
        player.seek(timeBus.get() - 5);
      } else if (e.key === "ArrowRight") {
        player.seek(timeBus.get() + 5);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);

  return (
    <footer className="transport">
      <button className="btn play" onClick={toggle} disabled={!title} aria-label={playing ? "Pause" : "Play"}>
        {playing ? "Pause" : "Play"}
      </button>
      <span className="time">{formatTime(t)}</span>
      <input
        className="seek"
        type="range"
        min={0}
        max={duration || 1}
        step={0.01}
        value={Math.min(t, duration || 1)}
        onChange={(e) => player.seek(parseFloat(e.target.value))}
        aria-label="Seek"
      />
      <span className="time">{formatTime(duration)}</span>
      <button className={`btn ${repeat ? "on" : ""}`} onClick={() => setRepeat((r) => !r)} aria-pressed={repeat}>
        Repeat
      </button>
      <label className="vol">
        <span>Volume</span>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={volume}
          onChange={(e) => {
            const v = parseFloat(e.target.value);
            setVolume(v);
            player.setVolume(v);
          }}
        />
      </label>
    </footer>
  );
}
