#!/usr/bin/env python3
"""Beat grid, tempo and (optionally) the vocal flowprint -> public/analysis/<track>/flowprint.json

Beat grid
  --beats beat_this   Beat This! (needs the beat_this package and its checkpoint,
                      which it downloads on first use)
  --beats librosa     librosa beat tracker (CPU, no model)
Tempo is 60 / median inter-beat interval, not a quantized lag.
Stability gate: if the coefficient of variation of the intervals is above 2.0, or
there are fewer than 30 beats, `tempoMeta.stable` is false and the UI prints no
tempo. Regularity is the share of intervals within 15 percent of the median.

Vocal flowprint (only with --vocals)
  Separates the vocal stem with htdemucs, then measures an f0 contour (pYIN),
  an energy envelope and vocal onsets. Needs demucs and its weights. Without
  --vocals the file carries `"vocals": null` and the UI hides the flow panel.

Usage: python scripts/gen_flowprint.py <track-id> [--beats beat_this|librosa] [--vocals]
"""
import argparse

import librosa
import numpy as np

from common import SR, demucs_sources, resolve, write_json

HOP = 512
CV_GATE = 2.0
MIN_BEATS = 30


def beat_grid(path, backend):
    if backend == "beat_this":
        from beat_this.inference import File2Beats

        beats, _downbeats = File2Beats(checkpoint_path="final0", device="cpu", dbn=False)(path)
        beats = [float(b) for b in beats]
        method = "beat_this"
    else:
        y, _ = librosa.load(path, sr=SR, mono=True)
        _, frames = librosa.beat.beat_track(y=y, sr=SR, hop_length=HOP, units="time")
        beats = [float(b) for b in frames]
        method = "librosa beat_track"
    if len(beats) >= 8:
        ioi = np.diff(beats)
        med = float(np.median(ioi))
        tempo = 60.0 / med if med > 0 else 0.0
        cv = float(np.std(ioi) / med) if med > 0 else 99.0
        regularity = float(np.mean(np.abs(ioi - med) <= 0.15 * med))
    else:
        tempo, cv, regularity = 0.0, 99.0, 0.0
    stable = bool(cv <= CV_GATE and len(beats) >= MIN_BEATS)
    return {
        "tempo": round(tempo, 2),
        "beats": [round(b, 3) for b in beats],
        "tempoMeta": {"method": method, "stable": stable, "cv": round(cv, 3), "regularity": round(regularity, 3)},
    }


def vocal_flowprint(path):
    vocals = demucs_sources(path)["vocals"]
    fmin, fmax = librosa.note_to_hz("C2"), librosa.note_to_hz("C6")
    f0, voiced, _ = librosa.pyin(vocals, fmin=fmin, fmax=fmax, sr=SR, frame_length=2048, hop_length=2048)
    t_f0 = librosa.times_like(f0, sr=SR, hop_length=2048)
    rms = librosa.feature.rms(y=vocals, hop_length=2048)[0]
    t_rms = librosa.times_like(rms, sr=SR, hop_length=2048)
    onsets = librosa.onset.onset_detect(y=vocals, sr=SR, hop_length=2048, units="time")
    return {
        "duration": round(len(vocals) / SR, 3),
        "f0": {"times": [round(float(t), 3) for t in t_f0],
               "hz": [None if np.isnan(v) else round(float(v), 1) for v in f0]},
        "voiced": [int(bool(v)) for v in voiced],
        "energy": {"times": [round(float(t), 3) for t in t_rms],
                   "values": [round(float(v), 4) for v in np.clip(rms / (rms.max() or 1.0), 0, 1)]},
        "onsets": [round(float(o), 3) for o in onsets],
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("track")
    ap.add_argument("--beats", choices=["beat_this", "librosa"], default="beat_this")
    ap.add_argument("--vocals", action="store_true")
    a = ap.parse_args()
    audio, out = resolve(a.track)
    y, _ = librosa.load(audio, sr=SR, mono=True)
    grid = beat_grid(audio, a.beats)
    write_json(f"{out}/flowprint.json", {
        "duration": round(len(y) / SR, 3),
        "tempo": grid["tempo"],
        "beats": grid["beats"],
        "tempoMeta": grid["tempoMeta"],
        "vocals": vocal_flowprint(audio) if a.vocals else None,
    })
    m = grid["tempoMeta"]
    print(f"tempo {grid['tempo']} BPM, {len(grid['beats'])} beats, stable={m['stable']}, regularity={m['regularity']}")


if __name__ == "__main__":
    main()
