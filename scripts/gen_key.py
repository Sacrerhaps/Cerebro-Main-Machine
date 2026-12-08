#!/usr/bin/env python3
"""Key estimate with a tonality gate and a margin gate -> public/analysis/<track>/key.json

Method
  1. Harmonic signal (HPSS harmonic part, or bass+other+vocals from Demucs).
  2. CENS chroma, averaged over the track.
  3. Pearson correlation of the mean chroma with 24 rotated key profiles
     (12 major, 12 minor). The profiles are Sha'ath's, a variant of the
     Krumhansl-Kessler (1982) probe-tone profiles.
  4. Two gates decide whether anything is reported:
     - tonality gate: five shape signals on the CENS frames and one motion signal
       on raw chroma. If any fails, the key is not reported at all.
     - margin gate: if the best and second best correlations differ by less than
       MARGIN_GATE the key is reported as uncertain.

The tonality gate exists because the margin gate alone only says whether the
candidates are well separated. It does not say whether the input is music. Noise,
a bare sine and speech all produced confident keys before the tonality gate was added.
The thresholds below were fitted by the original author on a small catalog plus
GuitarSet plus seeded synthetic signals (midpoint rule). Dense, percussive
atonal clusters can still pass; that is a known limit.

Usage: python scripts/gen_key.py <track-id> [--backend hpss|demucs]
"""
import argparse

import librosa
import numpy as np

from common import NOTES, corr, harmonic_audio, resolve, write_json

SH_MAJ = [6.6, 2.0, 3.5, 2.3, 4.6, 4.0, 2.5, 5.2, 2.4, 3.7, 2.3, 3.4]
SH_MIN = [6.5, 2.7, 3.5, 5.4, 2.6, 3.5, 2.5, 5.2, 4.0, 2.7, 4.3, 3.2]
MARGIN_GATE = 0.04

TONAL_GATES = {
    "meanFlat": (">=", 0.27),      # flatness of the mean chroma
    "frameEntropy": ("<=", 3.46),  # mean per-frame chroma entropy
    "framePeak": (">=", 0.15),     # mean per-frame chroma peak share
    "frameFlat": ("<=", 0.91),     # mean per-frame flatness
    "profCorr": (">=", 0.33),      # best per-frame profile correlation
    "rawMotion": (">=", 0.02),     # lag-8 motion of raw chroma; static signals sit near 0
}
MOTION_LAG = 8


def key_scores24(vec):
    """All 24 correlations. Order: major C..B (0-11), then minor c..b (12-23)."""
    majors, minors = [], []
    for r in range(12):
        rot = [vec[(i + r) % 12] for i in range(12)]
        majors.append(corr(rot, SH_MAJ))
        minors.append(corr(rot, SH_MIN))
    return majors + minors


def key_margin(vec):
    scores = key_scores24(vec)
    cands = sorted(((f"{NOTES[i % 12]} {'major' if i < 12 else 'minor'}", s) for i, s in enumerate(scores)),
                   key=lambda kv: -kv[1])
    return cands[0][0], cands[0][1], cands[0][1] - cands[1][1], scores


def _profile_matrix():
    rows = []
    for r in range(12):
        rows.append([SH_MAJ[(i - r) % 12] for i in range(12)])
        rows.append([SH_MIN[(i - r) % 12] for i in range(12)])
    P = np.asarray(rows, float)
    P -= P.mean(axis=1, keepdims=True)
    return P / np.linalg.norm(P, axis=1, keepdims=True)


def _motion(C, lag=MOTION_LAG):
    """1 - mean lag correlation between chroma frames. About 0 for static signals."""
    C = np.asarray(C, float)
    active = C.sum(axis=0) > 1e-6
    if active.sum() <= lag + 4:
        return None
    Ca = C[:, active]
    A0, A1 = Ca[:, :-lag], Ca[:, lag:]
    c0 = A0 - A0.mean(axis=0, keepdims=True)
    c1 = A1 - A1.mean(axis=0, keepdims=True)
    n0, n1 = np.linalg.norm(c0, axis=0), np.linalg.norm(c1, axis=0)
    ok = (n0 > 0) & (n1 > 0)
    if not ok.any():
        return None
    return round(float(1.0 - np.mean((c0[:, ok] * c1[:, ok]).sum(axis=0) / (n0[ok] * n1[ok]))), 4)


def tonal_gate(C, C_raw=None):
    """C: CENS frames (12, T). C_raw: raw chroma frames for the motion signal."""
    C = np.asarray(C, float)
    active = C.sum(axis=0) > 1e-6
    if not active.any():
        sig = {k: 0.0 for k in TONAL_GATES if k != "rawMotion"}
    else:
        Ca = C[:, active]
        P = Ca / Ca.sum(axis=0, keepdims=True)
        vec = C.mean(axis=1)
        mean_flat = float(np.exp(np.mean(np.log(vec + 1e-12))) / (vec.mean() + 1e-12)) if vec.mean() else 0.0
        Fc = Ca - Ca.mean(axis=0, keepdims=True)
        n = np.linalg.norm(Fc, axis=0)
        n[n == 0] = 1.0
        sig = {
            "meanFlat": round(mean_flat, 4),
            "frameEntropy": round(float(np.mean(-(P * np.log2(P + 1e-12)).sum(axis=0))), 4),
            "framePeak": round(float(np.mean(P.max(axis=0))), 4),
            "frameFlat": round(float(np.mean(np.exp(np.mean(np.log(Ca + 1e-12), axis=0)) / (Ca.mean(axis=0) + 1e-12))), 4),
            "profCorr": round(float(np.mean((_profile_matrix() @ (Fc / n)).max(axis=0))), 4),
        }
    if C_raw is not None:
        m = _motion(C_raw)
        if m is not None:
            sig["rawMotion"] = m
    failed = []
    for k, (op, th) in TONAL_GATES.items():
        if k in sig and not (sig[k] >= th if op == ">=" else sig[k] <= th):
            failed.append(k)
    return {"tonal": not failed, "signals": sig, "failed": failed,
            "thresholds": {k: f"{op} {th}" for k, (op, th) in TONAL_GATES.items()}}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("track")
    ap.add_argument("--backend", choices=["hpss", "demucs"], default="hpss")
    a = ap.parse_args()
    audio, out = resolve(a.track)

    y, sr = harmonic_audio(audio, a.backend)
    cens = librosa.feature.chroma_cens(y=y, sr=sr, hop_length=2048)
    raw = librosa.feature.chroma_cqt(y=y, sr=sr, hop_length=2048)
    vec = cens.mean(axis=1)
    gate = tonal_gate(cens, raw)
    key, best, margin, scores = key_margin(vec)
    report = {
        "meta": {"backend": a.backend, "profiles": "Sha'ath (variant of Krumhansl-Kessler)", "marginGate": MARGIN_GATE},
        "tonal": gate["tonal"],
        "key": key if gate["tonal"] else None,
        "keyCorr": round(best, 3),
        "keyMargin": round(margin, 3),
        "uncertain": bool(margin < MARGIN_GATE),
        "gate": gate,
        "keyScores": [round(s, 4) for s in scores],
        "chroma": [round(float(v), 4) for v in vec],
    }
    write_json(f"{out}/key.json", report)
    status = "uncertain" if report["uncertain"] else "ok"
    print(f"key {key}  corr {best:.3f}  margin {margin:.3f} ({status})  tonal={gate['tonal']} failed={gate['failed']}")


if __name__ == "__main__":
    main()
