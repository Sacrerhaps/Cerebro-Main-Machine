#!/usr/bin/env python3
"""Stem energy envelopes -> public/analysis/<track>/stems.json

Backends:
  hpss    harmonic and percussive parts (librosa). CPU, no model. These are two
          signal components, not instrument stems, and the file says so.
  demucs  vocals, drums, bass, other from htdemucs. Needs the demucs package and
          its weights (downloaded by demucs on first use).

Each stem gets an RMS envelope normalized by the loudest stem (so levels between
stems stay comparable) and a list of onset times.

Usage: python scripts/gen_stems.py <track-id> [--backend hpss|demucs]
"""
import argparse

import librosa
import numpy as np

from common import SR, demucs_sources, resolve, write_json

HOP = 2048


def envelope(y):
    rms = librosa.feature.rms(y=y, hop_length=HOP)[0]
    times = librosa.times_like(rms, sr=SR, hop_length=HOP)
    onsets = librosa.onset.onset_detect(y=y, sr=SR, hop_length=HOP, units="time")
    return rms, times, onsets


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("track")
    ap.add_argument("--backend", choices=["hpss", "demucs"], default="hpss")
    a = ap.parse_args()
    audio, out = resolve(a.track)

    if a.backend == "demucs":
        sources = demucs_sources(audio)
        note = "htdemucs stems"
    else:
        y, _ = librosa.load(audio, sr=SR, mono=True)
        harm, perc = librosa.effects.hpss(y, margin=3.0)
        sources = {"harmonic": harm, "percussive": perc}
        note = "HPSS components (harmonic, percussive), not instrument stems"

    env = {k: envelope(v) for k, v in sources.items()}
    peak = max(float(r.max()) for r, _, _ in env.values()) or 1.0
    duration = max(len(v) for v in sources.values()) / SR
    stems = {}
    for name, (rms, times, onsets) in env.items():
        stems[name] = {
            "energy": {
                "times": [round(float(t), 3) for t in times],
                "values": [round(float(v), 4) for v in np.clip(rms / peak, 0, 1)],
            },
            "onsets": [round(float(o), 3) for o in onsets],
        }
    write_json(f"{out}/stems.json", {
        "meta": {"backend": a.backend, "note": note},
        "duration": round(duration, 3),
        "stems": stems,
    })


if __name__ == "__main__":
    main()
