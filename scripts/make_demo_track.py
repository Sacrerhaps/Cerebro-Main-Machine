#!/usr/bin/env python3
"""Synthesize a license-free demo track.

Piano-like chord stabs over a steady 100 BPM pulse, 32 bars (about 77 seconds).
Bars 1-16 are in C major (C Am F G), bars 17-32 are in D major (D Bm G A).
The key change is the point of the track: it moves the key evidence from one
region of the key torus to another.

Writes:
  data/demo.wav                       lossless source used by the analysis scripts (git-ignored)
  public/audio/demo/demo.m4a          small AAC copy for the browser (needs ffmpeg)
  public/analysis/demo/truth.json     the chord and key sequence that was synthesized

Everything is deterministic: same script, same samples.
"""
import os
import shutil
import subprocess

import numpy as np

from common import ROOT, SR, NOTES, write_json

BPM = 100.0
BEAT = 60.0 / BPM
BARS = 32
SECTIONS = [
    {"key": "C major", "tonic": 0, "chords": [(0, "maj"), (9, "min"), (5, "maj"), (7, "maj")]},
    {"key": "D major", "tonic": 2, "chords": [(2, "maj"), (11, "min"), (7, "maj"), (9, "maj")]},
]
TRIAD = {"maj": (0, 4, 7), "min": (0, 3, 7)}
STAB_VELOCITY = [1.0, 0.55, 0.8, 0.55]  # per beat in the bar


def midi_hz(m):
    return 440.0 * 2.0 ** ((m - 69) / 12.0)


def piano_note(midi, dur, vel, rng):
    """Additive tone with slightly stretched partials and a pitch-dependent decay."""
    f0 = midi_hz(midi)
    n = int(SR * dur)
    t = np.arange(n) / SR
    out = np.zeros(n)
    tau = 2.2 - 0.025 * (midi - 36)  # low notes ring longer
    tau = max(0.5, tau)
    for k in range(1, 9):
        fk = f0 * k * np.sqrt(1 + 0.0004 * k * k)
        if fk > SR / 2.2:
            break
        amp = 1.0 / k ** 1.15
        out += amp * np.sin(2 * np.pi * fk * t + rng.uniform(0, 2 * np.pi)) * np.exp(-t / (tau / (1 + 0.35 * (k - 1))))
    attack = np.minimum(1.0, t / 0.004)
    out *= attack
    # short filtered noise burst for the hammer
    h = rng.standard_normal(int(SR * 0.012))
    h = np.convolve(h, np.ones(6) / 6, mode="same") * np.exp(-np.arange(len(h)) / (SR * 0.003))
    out[: len(h)] += 0.15 * h
    return vel * out / 3.0


def kick(rng):
    n = int(SR * 0.18)
    t = np.arange(n) / SR
    f = 120 * np.exp(-t * 22) + 45
    phase = 2 * np.pi * np.cumsum(f) / SR
    return 0.9 * np.sin(phase) * np.exp(-t * 16)


def hat(rng):
    n = int(SR * 0.05)
    x = rng.standard_normal(n)
    x = x - np.concatenate(([0.0], x[:-1])) * 0.95  # crude high-pass
    return 0.08 * x * np.exp(-np.arange(n) / (SR * 0.010))


def add(buf, start_s, sig):
    i = int(round(start_s * SR))
    j = min(len(buf), i + len(sig))
    if i < len(buf):
        buf[i:j] += sig[: j - i]


def main():
    rng = np.random.default_rng(20260101)
    total = BARS * 4 * BEAT + 1.5
    buf = np.zeros(int(total * SR))
    truth_chords = []
    kick_s, hat_s = kick(rng), hat(rng)

    for bar in range(BARS):
        sec = SECTIONS[0] if bar < BARS // 2 else SECTIONS[1]
        root, quality = sec["chords"][bar % 4]
        t_bar = bar * 4 * BEAT
        truth_chords.append({"start": round(t_bar, 3), "end": round(t_bar + 4 * BEAT, 3),
                             "label": f"{NOTES[root]}:{'maj' if quality == 'maj' else 'min'}", "key": sec["key"]})
        base = 60 + root  # chord root around C4..B4
        notes = [base + iv for iv in TRIAD[quality]]
        notes = [n if n < 68 else n - 12 for n in notes]
        for b in range(4):
            t0 = t_bar + b * BEAT
            for m in notes:
                add(buf, t0, piano_note(m, BEAT * 1.8, STAB_VELOCITY[b], rng))
            if b in (0, 2):
                add(buf, t0, piano_note(36 + root, BEAT * 2.0, 1.2 if b == 0 else 0.8, rng))
            add(buf, t0, kick_s * (1.0 if b in (0, 2) else 0.7))
            add(buf, t0 + BEAT / 2, hat_s)

    buf *= 0.85 / np.max(np.abs(buf))
    wav_path = os.path.join(ROOT, "data", "demo.wav")
    os.makedirs(os.path.dirname(wav_path), exist_ok=True)
    try:
        import soundfile as sf
        sf.write(wav_path, buf.astype(np.float32), SR, subtype="PCM_16")
    except ImportError:
        from scipy.io import wavfile
        wavfile.write(wav_path, SR, (buf * 32767).astype(np.int16))
    print(f"wrote {os.path.relpath(wav_path, ROOT)} ({total:.1f} s)")

    truth = {
        "bpm": BPM,
        "beat_seconds": round(BEAT, 4),
        "keys": [
            {"key": "C major", "start": 0.0, "end": round(BARS // 2 * 4 * BEAT, 3)},
            {"key": "D major", "start": round(BARS // 2 * 4 * BEAT, 3), "end": round(BARS * 4 * BEAT, 3)},
        ],
        "chords": truth_chords,
    }
    out_dir = os.path.join(ROOT, "public", "analysis", "demo")
    os.makedirs(out_dir, exist_ok=True)
    write_json(os.path.join(out_dir, "truth.json"), truth)

    m4a = os.path.join(ROOT, "public", "audio", "demo", "demo.m4a")
    os.makedirs(os.path.dirname(m4a), exist_ok=True)
    if shutil.which("ffmpeg"):
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav_path, "-c:a", "aac", "-b:a", "64k", m4a], check=True)
        print(f"wrote {os.path.relpath(m4a, ROOT)} ({os.path.getsize(m4a) / 1024:.0f} KB)")
    else:
        print("ffmpeg not found: skipped the m4a playback copy (the committed one is used if present)")


if __name__ == "__main__":
    main()
