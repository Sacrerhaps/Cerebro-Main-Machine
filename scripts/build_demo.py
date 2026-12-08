#!/usr/bin/env python3
"""Regenerate the demo track and all analysis files that run on a CPU without model downloads.

Steps: synthesize audio, HPSS stems, beat grid (librosa), key, beat-synchronous chroma, chords.
Skipped (need extra packages and model weights, see the README):
  Demucs stems, Beat This! beat grid, vocal flowprint.

Usage: python scripts/build_demo.py
"""
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
STEPS = [
    ["make_demo_track.py"],
    ["gen_stems.py", "demo", "--backend", "hpss"],
    ["gen_flowprint.py", "demo", "--beats", "librosa"],
    ["gen_key.py", "demo", "--backend", "hpss"],
    ["gen_chroma_sync.py", "demo", "--backend", "hpss"],
    ["gen_chords.py", "demo"],
    ["check_demo.py"],
]

for step in STEPS:
    print(f"\n$ python scripts/{' '.join(step)}")
    subprocess.run([sys.executable, os.path.join(HERE, step[0])] + step[1:], check=True, cwd=HERE)
