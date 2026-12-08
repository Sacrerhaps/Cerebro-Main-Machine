#!/usr/bin/env python3
"""Beat-synchronous chroma -> public/analysis/<track>/chroma_sync.json

Needs flowprint.json (the beat grid). Harmonic signal -> tuning estimate ->
chroma_cqt -> mean over each beat interval. If the track has fewer than 4 beats,
a uniform 2 second grid is used and the file says so (`meta.grid`).

This file feeds the chord decoder, the chroma wheel in the UI, and the
per-beat key scores that drive the torus orbit.

Usage: python scripts/gen_chroma_sync.py <track-id> [--backend hpss|demucs]
"""
import argparse
import os

import librosa
import numpy as np

from beat_sync import beat_sync_chroma
from common import SR, harmonic_audio, read_json, resolve, write_json

HOP = 512


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("track")
    ap.add_argument("--backend", choices=["hpss", "demucs"], default="hpss")
    a = ap.parse_args()
    audio, out = resolve(a.track)
    fp_path = os.path.join(out, "flowprint.json")
    if not os.path.exists(fp_path):
        raise SystemExit("flowprint.json is missing; run gen_flowprint.py first")
    fp = read_json(fp_path)
    beats = fp.get("beats") or []
    if len(beats) < 4:
        beats = [round(t, 3) for t in np.arange(0, fp.get("duration") or 0, 2.0)]
        grid = "uniform 2 s (no beat grid)"
    else:
        grid = fp["tempoMeta"]["method"]

    y, _ = harmonic_audio(audio, a.backend)
    tuning = librosa.estimate_tuning(y=y, sr=SR)
    ch = librosa.feature.chroma_cqt(y=y, sr=SR, hop_length=HOP, tuning=tuning)
    rows, _empty = beat_sync_chroma(ch, beats, SR, HOP)
    write_json(f"{out}/chroma_sync.json", {
        "meta": {"backend": a.backend, "grid": grid},
        "beats": [round(float(b), 3) for b in beats],
        "chroma": [[round(float(v), 4) for v in row] for row in rows],
    })


if __name__ == "__main__":
    main()
