#!/usr/bin/env python3
"""Chord decoder -> public/analysis/<track>/chords.json

Input is chroma_sync.json (one chroma vector per beat). Output has one label per
beat, per-beat evidence, merged segments with a confidence band, and the 24 key
correlations of every beat (the raw material of the torus orbit).

Decoder
  Binary triad templates (Fujishima 1999 lineage), L2-normalized, cosine score
  against each beat's chroma. Vocabulary "majmin" is 24 chords. "majmin7" adds
  dominant sevenths, "majmindim7" adds diminished triads.
  Smoothing: "dp" (default) is a Viterbi pass that maximizes the summed score
  minus LAMBDA_DP per chord change. "median" and "raw" are kept as baselines.
  Penalties are in cosine-seconds, so they do not depend on the beat rate.

Gates
  margin : best minus second best cosine on the raw evidence of each beat.
  fit    : best cosine below FIT_GATE means "N" (no chord). FIT_GATE is a plain
           heuristic and was not calibrated.

Confidence bands (per segment)
  The segment margin is computed on the mean score vector of the beats in the
  segment, not on single beats, because the smoother already pools evidence across
  beats. Band edges were placed at the breakpoints the original author found when
  measuring against GuitarSet annotations (about 10 percent of segment time correct
  below margin 0, about 95 percent above 0.10). Those measurements used a solo
  guitar data set and are not reproduced here.
    conflict  : margin < 0      the smoothed label disagrees with its own evidence
    uncertain : 0.00 - 0.02     about a coin flip
    likely    : 0.02 - 0.10
    confident : >= 0.10
  A segment with band "conflict" or "uncertain" is flagged `uncertain: true`.

Usage: python scripts/gen_chords.py <track-id> [--method dp|median|raw] [--vocab majmin|majmin7|majmindim7]
"""
import argparse
import os

import numpy as np

from common import NOTES, read_json, resolve, write_json
from gen_key import key_scores24

FIT_GATE = 0.55
LAMBDA_DP = 0.15
SMOOTH_SEC = 1.5
DEFAULT_VOCAB = "majmin"

CONF_BANDS = [("conflict", -9.9, 0.00), ("uncertain", 0.00, 0.02), ("likely", 0.02, 0.10), ("confident", 0.10, 9.9)]

QUALITIES = {"maj": (0, 4, 7), "min": (0, 3, 7), "7": (0, 4, 7, 10), "dim": (0, 3, 6)}
VOCABS = {"majmin": ["maj", "min"], "majmin7": ["maj", "min", "7"], "majmindim7": ["maj", "min", "7", "dim"]}


def conf_band(margin):
    for name, lo, hi in CONF_BANDS:
        if lo <= margin < hi:
            return name
    return "confident"


def templates(vocab=DEFAULT_VOCAB):
    """Chord labels in Harte notation ("C:maj", "A:min", "G:7") and the template matrix."""
    labels, rows = [], []
    for q in VOCABS[vocab]:
        for r in range(12):
            v = np.zeros(12)
            for i in QUALITIES[q]:
                v[(r + i) % 12] = 1.0
            labels.append(f"{NOTES[r]}:{q}")
            rows.append(v / np.linalg.norm(v))
    return labels, np.array(rows)


def _viterbi(S, lam):
    """Maximize sum of scores minus lam per change. Uniform change cost, so O(n * k)."""
    n, k = S.shape
    D = np.zeros((n, k))
    B = np.zeros((n, k), int)
    D[0] = S[0]
    B[0] = -1
    for t in range(1, n):
        best = int(np.argmax(D[t - 1]))
        switch = D[t - 1][best] - lam
        stay = D[t - 1] >= switch
        D[t] = S[t] + np.where(stay, D[t - 1], switch)
        B[t] = np.where(stay, np.arange(k), best)
    idx = np.zeros(n, int)
    idx[-1] = int(np.argmax(D[-1]))
    for t in range(n - 1, 0, -1):
        idx[t - 1] = B[t][idx[t]]
    return idx


def decode(chroma, method="dp", vocab=DEFAULT_VOCAB, lam=LAMBDA_DP, fit_gate=FIT_GATE, dur=None, smooth_sec=SMOOTH_SEC):
    """chroma [n, 12] -> dict with labels, per-beat margin and fit, and the raw score matrix.

    `dur` is the duration of each observation in seconds (scalar or array). Smoothing
    parameters are in seconds, so results do not depend on the observation rate.
    """
    X = np.asarray(chroma, float)
    if X.ndim != 2 or X.shape[1] != 12:
        raise ValueError(f"chroma must be [n, 12], got {X.shape}")
    labels, T = templates(vocab)
    n = len(X)
    d = np.full(n, float(dur)) if np.isscalar(dur) else (np.ones(n) if dur is None else np.asarray(dur, float))

    Xn = X / (np.linalg.norm(X, axis=1, keepdims=True) + 1e-9)
    S = Xn @ T.T
    order = np.argsort(-S, axis=1)
    fit = S[np.arange(n), order[:, 0]]
    margin = fit - S[np.arange(n), order[:, 1]]

    if method == "median":
        from scipy.ndimage import median_filter

        w = max(1, int(round(smooth_sec / max(float(np.median(d)), 1e-6))))
        w += (w + 1) % 2
        Xs = median_filter(X, size=(w, 1), mode="nearest")
        Xs = Xs / (np.linalg.norm(Xs, axis=1, keepdims=True) + 1e-9)
        idx = np.argmax(Xs @ T.T, axis=1)
    elif method == "dp":
        idx = _viterbi(S * d[:, None], lam)
    elif method == "raw":
        idx = order[:, 0]
    else:
        raise ValueError(f"unknown method: {method}")

    out = ["N" if f < fit_gate else labels[i] for i, f in zip(idx, fit)]
    return {"labels": out, "margin": [round(float(m), 4) for m in margin],
            "fit": [round(float(f), 4) for f in fit], "vocabLabels": labels, "scores": S}


def segments_of(beats, labels, margin, scores, vocab_labels):
    """Merge runs of equal labels. Segment margin comes from the mean score vector."""
    segs = []
    for i, label in enumerate(labels):
        t0 = beats[i]
        t1 = beats[i + 1] if i + 1 < len(beats) else beats[i] + (beats[i] - beats[i - 1] if i else 2.0)
        if segs and segs[-1]["label"] == label:
            segs[-1]["end"] = round(float(t1), 3)
            segs[-1]["_i"].append(i)
        else:
            segs.append({"start": round(float(t0), 3), "end": round(float(t1), 3), "label": label, "_i": [i]})
    for s in segs:
        idx = s.pop("_i")
        s["beats"] = len(idx)
        if s["label"] == "N":
            s["margin"] = round(float(np.mean([margin[i] for i in idx])), 4)
            s["conf"] = "uncertain"
            s["uncertain"] = True
        else:
            mean_sc = np.asarray(scores)[idx].mean(axis=0)
            li = vocab_labels.index(s["label"])
            s["margin"] = round(float(mean_sc[li] - np.delete(mean_sc, li).max()), 4)
            s["conf"] = conf_band(s["margin"])
            s["uncertain"] = s["conf"] in ("conflict", "uncertain")
    return segs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("track")
    ap.add_argument("--method", choices=["dp", "median", "raw"], default="dp")
    ap.add_argument("--vocab", choices=list(VOCABS), default=DEFAULT_VOCAB)
    ap.add_argument("--lam", type=float, default=LAMBDA_DP)
    a = ap.parse_args()
    _audio, out = resolve(a.track)
    cs_path = os.path.join(out, "chroma_sync.json")
    if not os.path.exists(cs_path):
        raise SystemExit("chroma_sync.json is missing; run gen_chroma_sync.py first")
    cs = read_json(cs_path)
    n = min(len(cs["beats"]), len(cs["chroma"]))
    beats, chroma = cs["beats"][:n], cs["chroma"][:n]
    db = np.diff(np.asarray(beats, float))
    dur = np.append(db, db[-1] if len(db) else 2.0)
    r = decode(chroma, method=a.method, vocab=a.vocab, lam=a.lam, dur=dur)
    segs = segments_of(beats, r["labels"], r["margin"], r["scores"], r["vocabLabels"])
    write_json(f"{out}/chords.json", {
        "meta": {"grid": cs["meta"]["grid"], "method": a.method, "vocab": a.vocab, "lambda": a.lam,
                 "fitGate": FIT_GATE, "bands": {name: [lo, hi] for name, lo, hi in CONF_BANDS}},
        "beats": beats,
        "labels": r["labels"],
        "margin": r["margin"],
        "fit": r["fit"],
        "segments": segs,
        "keyScores": [[round(float(s), 3) for s in key_scores24(c)] for c in chroma],
    })
    print(f"{n} beats, {len(segs)} segments, {sum(s['uncertain'] for s in segs)} uncertain, "
          f"{sum(1 for l in r['labels'] if l == 'N')} beats without a chord")


if __name__ == "__main__":
    main()
