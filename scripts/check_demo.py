#!/usr/bin/env python3
"""Compare the demo analysis with the chords and keys that were synthesized.

Reads public/analysis/demo/{truth,chords,flowprint}.json and prints
  - chord agreement per beat (beat center vs the synthesized chord at that time)
  - the key in each synthesized section, from the mean per-beat key scores
  - the tempo error

Usage: python scripts/check_demo.py
"""
import os

import numpy as np

from common import NOTES, ROOT, read_json


def main():
    d = os.path.join(ROOT, "public", "analysis", "demo")
    truth = read_json(os.path.join(d, "truth.json"))
    chords = read_json(os.path.join(d, "chords.json"))
    fp = read_json(os.path.join(d, "flowprint.json"))

    beats = chords["beats"]
    ends = beats[1:] + [beats[-1] + (beats[-1] - beats[-2])]
    hit = total = 0
    for b0, b1, label in zip(beats, ends, chords["labels"]):
        mid = 0.5 * (b0 + b1)
        ref = next((c["label"] for c in truth["chords"] if c["start"] <= mid < c["end"]), None)
        if ref is None:
            continue
        total += 1
        hit += int(ref == label)
    print(f"chords: {hit}/{total} beats match the synthesized chord ({100 * hit / total:.1f}%)")

    scores = np.asarray(chords["keyScores"])
    for sec in truth["keys"]:
        sel = [i for i, b in enumerate(beats) if sec["start"] <= b < sec["end"]]
        m = scores[sel].mean(axis=0)
        k = int(np.argmax(m))
        name = f"{NOTES[k % 12]} {'major' if k < 12 else 'minor'}"
        print(f"key {sec['start']:.1f}-{sec['end']:.1f} s: truth {sec['key']}, measured {name} ({'ok' if name == sec['key'] else 'MISMATCH'})")

    print(f"tempo: truth {truth['bpm']} BPM, measured {fp['tempo']} BPM ({100 * (fp['tempo'] - truth['bpm']) / truth['bpm']:+.2f}%)")


if __name__ == "__main__":
    main()
