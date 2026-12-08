# Cerebro Main Machine

[![ci](https://github.com/Sacrerhaps/Cerebro-Main-Machine/actions/workflows/ci.yml/badge.svg)](https://github.com/Sacrerhaps/Cerebro-Main-Machine/actions/workflows/ci.yml)

A browser cockpit for one recorded track. A synchronized player drives six panels: energy per component, key, tempo, chords with a chroma wheel, live spectrum and vocal flow. Every panel except the spectrum reads JSON that Python scripts in `scripts/` produce offline. The browser does not estimate anything about the music.

![Cerebro cockpit with the demo track playing: energy, key, tempo, chords, spectrum and vocal flow panels](docs/images/cockpit.png)

## Why it exists

Cerebro treats audio analysis as a measurement. An instrument can be silent. It should not be confidently wrong. So each number here has a gate, and when the gate closes the panel says so instead of printing a guess.

- Key: a tonality gate checks that the input looks like tonal music at all. A margin gate marks the key uncertain when the best two candidates are close.
- Tempo: no tempo is printed when the beat intervals are too irregular or there are too few beats.
- Chords: each chord segment carries a confidence band. Segments the decoder cannot separate from its runner-up are drawn dim and marked with a question mark.

The earlier version of this project was tested with a stress test whose thresholds were committed before any run. The notes from that test record: a one semitone pitch shift moved the key by exactly one semitone on 3 of 3 tracks; time-stretching by 0.9 and 1.1 kept the tempo within the threshold in 12 of 15 cases; and after the tonality gate was added, confident keys on realistic non-musical audio went from 3 cases to 0. Those batteries ran on commercial recordings. They are not in this repository and I have not rerun them here.

## Run it

```
npm install
npm run dev
```

Open http://localhost:3000. The demo track is included, so the page works without any other setup. Space plays and pauses, the arrow keys seek by 5 seconds, and clicking a timeline seeks.

Other commands:

```
npm run typecheck
npm test            # 25 TypeScript tests
npm run test:py     # 10 Python tests, needs numpy, scipy, soundfile, librosa
npm run build
```

### Regenerate the demo

```
pip install -r requirements.txt
npm run demo
```

`scripts/make_demo_track.py` synthesizes the audio. It writes a lossless WAV to `data/` (git-ignored) and a 660 kB AAC copy to `public/audio/demo/demo.m4a` if `ffmpeg` is installed. The committed `demo.m4a` is what the browser plays. `build_demo.py` then runs the analysis scripts on the WAV.

### Use your own track

1. Put the audio file under `public/audio/`.
2. Add an entry to `public/tracks.json`: `id`, `title`, `audio` (URL path), `analysis` (URL directory for the JSON). Optionally `analysisSource`, a path relative to the repository root, if the analysis should run on a different file than the one the browser plays.
3. Run the scripts in this order:

```
python scripts/gen_stems.py <id>
python scripts/gen_flowprint.py <id> --beats librosa
python scripts/gen_key.py <id>
python scripts/gen_chroma_sync.py <id>
python scripts/gen_chords.py <id>
```

| Script | Output | Needs |
| --- | --- | --- |
| `gen_stems.py` | `stems.json` | librosa. `--backend demucs` needs `demucs` and its weights |
| `gen_flowprint.py` | `flowprint.json` | librosa. `--beats beat_this` needs `beat_this` and its checkpoint. `--vocals` needs `demucs` |
| `gen_key.py` | `key.json` | librosa. `--backend demucs` as above |
| `gen_chroma_sync.py` | `chroma_sync.json` | `flowprint.json`, librosa |
| `gen_chords.py` | `chords.json` | `chroma_sync.json` |

Demucs and Beat This! download their model weights on first use. Nothing in the demo does.

## What the demo track is

A synthetic piece, 78 seconds, 100 BPM. Piano-like chord stabs with a kick and a soft hat. Bars 1 to 16 are C major (C Am F G), bars 17 to 32 are D major (D Bm G A). The key change is there so the key evidence visibly moves. There is no vocal.

These steps ran on it, on a CPU, in about 30 seconds in total:

- HPSS component energy (`gen_stems.py --backend hpss`)
- beat grid with librosa (`gen_flowprint.py --beats librosa`)
- key (`gen_key.py --backend hpss`)
- beat-synchronous chroma and chords

These steps did not run, because they need model weights that are not in the repository: Demucs stems, the Beat This! beat grid, and the vocal flowprint. The code is there. The vocal flow panel shows a message instead.

`scripts/check_demo.py` compares the output with what was synthesized. On this run:

- 125 of 126 beats carry the synthesized chord.
- The mean key scores over bars 1 to 16 read C major and over bars 17 to 32 read D major.
- Tempo reads 99.38 BPM against 100. The librosa beat tracker works on a 23 ms grid, so a small offset is expected.
- The whole-track key reads G major, margin 0.059, above the 0.04 gate. C and D major both sit next to G on the circle of fifths, and the track average falls between them. The panel also shows the key over the last 8 beats, which follows the change.

These numbers describe one synthetic file. They say nothing about accuracy on recordings.

## How it works

```
audio file
  |  scripts/ (Python, offline)
  v
public/analysis/<track>/*.json        see docs/data-format.md
  |  fetch + schema check
  v
app/ (Next.js, React)
  player.ts   one audio element, one animation-frame loop
  timeBus.ts  the loop writes the current time here; panels read it
```

The player writes the playback time to `timeBus` on every frame. Panels subscribe to it and redraw on their own schedule, mostly canvases at 30 frames per second. React state holds the time only where text needs it, a few updates per second. All panels read the same clock, so they always show the same moment.

Every JSON file is checked when it is loaded. A file with a missing or renamed field is treated as absent, and the panel says which script to run.

The analysis, in brief:

- Chroma: CQT chroma from the harmonic part of the signal (HPSS, or Demucs without drums), averaged between beats.
- Key: Pearson correlation of mean CENS chroma with 24 rotated key profiles. The profiles are Sha'ath's, a variant of the Krumhansl and Kessler (1982) probe-tone profiles. Gates as described above. The constants are in `scripts/gen_key.py`.
- Chords: binary triad templates (the Fujishima 1999 approach), cosine score per beat, then a Viterbi pass that penalizes chord changes. Segment confidence comes from the mean score vector of the segment. Band edges are in `scripts/gen_chords.py`.
- Tempo: 60 divided by the median beat interval, with a stability gate.
- Vocal flow: pYIN f0 on a separated vocal stem, an octave-continuity lock, onsets, and a beat-lock ratio.

## Limits

- One track at a time, played from a static file. No upload path.
- With the HPSS backend the two "stems" are a harmonic and a percussive component. They are not instruments. The panel title says so.
- The chord decoder is template matching with Viterbi smoothing, major and minor triads by default. The earlier project used a learned reader that is not part of this repository. Seventh chords, extensions and inversions are not labeled.
- The band edges for chord confidence and the thresholds of the tonality gate were fitted by the original author on small sets of data that are not included. They are heuristics here. Dense percussive atonal material can pass the tonality gate.
- The key is one estimate for the whole track. A track that modulates gets a key between the two regions, as the demo shows.
- No accuracy figure for real music is claimed for this repository.
- The beat grid does not cover the part of the audio before the first detected beat, so there are no chords there.
- The live spectrum needs a browser that allows an AudioContext. Safari starts it only after a click on Play.

## License

MIT. See `LICENSE`.
