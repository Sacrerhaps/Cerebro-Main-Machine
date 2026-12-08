# Data format

All files live in `public/analysis/<track>/`. The browser loads them from the `analysis` URL of the track entry in `public/tracks.json`. Times are seconds. A missing file is allowed; the matching panel shows a message.

## tracks.json

```json
[{ "id": "demo", "title": "Synthetic demo", "artist": "optional", "audio": "/audio/demo/demo.m4a",
   "analysis": "/analysis/demo", "analysisSource": "data/demo.wav" }]
```

`analysisSource` is only read by the Python scripts.

## stems.json

```json
{ "meta": { "backend": "hpss", "note": "..." }, "duration": 78.3,
  "stems": { "harmonic": { "energy": { "times": [], "values": [] }, "onsets": [] } } }
```

`values` are RMS envelopes in 0..1, normalized by the loudest stem so levels stay comparable between stems. Backend `hpss` gives `harmonic` and `percussive`. Backend `demucs` gives `vocals`, `drums`, `bass`, `other`.

## flowprint.json

```json
{ "duration": 78.3, "tempo": 99.38, "beats": [], "tempoMeta": { "method": "", "stable": true, "cv": 0.0, "regularity": 0.97 },
  "vocals": null }
```

`stable` is false when the coefficient of variation of the beat intervals is above 2.0 or there are fewer than 30 beats. `regularity` is the share of intervals within 15 percent of the median. `vocals` is null unless the script ran with `--vocals`; otherwise it holds `f0` (`times`, `hz` with nulls for unvoiced), `voiced`, `energy`, `onsets` and `duration`.

## key.json

```json
{ "meta": {}, "tonal": true, "key": "G major", "keyCorr": 0.786, "keyMargin": 0.059, "uncertain": false,
  "gate": { "tonal": true, "signals": {}, "failed": [], "thresholds": {} },
  "keyScores": [], "chroma": [] }
```

`keyScores` has 24 entries: major C to B, then minor c to b. `key` is null when the tonality gate fails. `uncertain` is true when `keyMargin` is below the margin gate in `meta`.

## chroma_sync.json

```json
{ "meta": { "backend": "hpss", "grid": "librosa beat_track" }, "beats": [], "chroma": [[]] }
```

One 12-bin vector per beat. `chroma[i]` is the mean over the interval from `beats[i]` to `beats[i+1]`. Index 0 is C.

## chords.json

```json
{ "meta": {}, "beats": [], "labels": [], "margin": [], "fit": [],
  "segments": [{ "start": 1.2, "end": 3.6, "label": "C:maj", "beats": 4, "margin": 0.31, "conf": "confident", "uncertain": false }],
  "keyScores": [[]] }
```

Labels use Harte notation, `N` for no chord. `conf` is one of `conflict`, `uncertain`, `likely`, `confident`. `keyScores` has one 24-vector per beat.

## truth.json

Only for the synthetic demo. The chords and keys that `make_demo_track.py` wrote into the audio. Used by `check_demo.py`.
