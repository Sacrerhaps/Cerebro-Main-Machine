"""Shared helpers for the analysis scripts."""
import json
import os

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SR = 22050

NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]


def load_tracks():
    with open(os.path.join(ROOT, "public", "tracks.json"), encoding="utf-8") as f:
        return json.load(f)


def resolve(track_id):
    """Return (analysis_audio_path, output_dir) for a track id from public/tracks.json.

    `analysisSource` (a path relative to the repository root) is used for analysis when
    present. Otherwise the playback file under public/ is used.
    """
    for t in load_tracks():
        if t["id"] == track_id:
            src = t.get("analysisSource")
            audio = os.path.join(ROOT, src) if src else os.path.join(ROOT, "public", t["audio"].lstrip("/"))
            out = os.path.join(ROOT, "public", t["analysis"].lstrip("/"))
            os.makedirs(out, exist_ok=True)
            return audio, out
    raise SystemExit(f"unknown track id: {track_id} (see public/tracks.json)")


def write_json(path, obj):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, separators=(",", ":"))
    print(f"wrote {os.path.relpath(path, ROOT)} ({os.path.getsize(path) / 1024:.0f} KB)")


def read_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


_demucs_model = None


def demucs_sources(path, device="cpu"):
    """Run htdemucs and return (dict name -> mono signal at SR).

    Needs the `demucs` package and the htdemucs weights. The weights are downloaded by
    demucs on first use, so this is only called when --backend demucs is requested.
    """
    global _demucs_model
    import librosa
    import torch
    from demucs.apply import apply_model
    from demucs.audio import AudioFile
    from demucs.pretrained import get_model

    if _demucs_model is None:
        _demucs_model = get_model("htdemucs")
        _demucs_model.to(device).eval()
    m = _demucs_model
    wav = AudioFile(path).read(streams=0, samplerate=m.samplerate, channels=m.audio_channels)
    ref = wav.mean(0)
    wav = (wav - ref.mean()) / (ref.std() + 1e-8)
    with torch.no_grad():
        src = apply_model(m, wav[None], device=device)[0]
    src = src * (ref.std() + 1e-8) + ref.mean()
    out = {}
    for i, name in enumerate(m.sources):
        mono = src[i].mean(0).cpu().numpy()
        out[name] = librosa.resample(mono, orig_sr=m.samplerate, target_sr=SR)
    return out


def harmonic_audio(path, backend="hpss"):
    """Mono signal used for tonal analysis, at SR.

    hpss   : harmonic part from librosa's harmonic/percussive separation. CPU, no model.
    demucs : bass + other + vocals from htdemucs; drums are removed by separation.
    """
    import librosa

    if backend == "demucs":
        s = demucs_sources(path)
        return sum(v for k, v in s.items() if k != "drums"), SR
    y, _ = librosa.load(path, sr=SR, mono=True)
    return librosa.effects.harmonic(y, margin=3.0), SR


def corr(a, b):
    a = np.asarray(a, float) - np.mean(a)
    b = np.asarray(b, float) - np.mean(b)
    d = np.sqrt((a * a).sum() * (b * b).sum())
    return float((a * b).sum() / d) if d else 0.0
