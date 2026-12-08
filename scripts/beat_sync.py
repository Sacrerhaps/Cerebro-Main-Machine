"""Beat-synchronous chroma.

Row i is the mean chroma over [beat i, beat i+1). The last row runs to the end of the
audio. The number of rows always equals the number of beats.

librosa.util.sync pads the frame list at both ends and returns one more segment than
there are beats, with segment i covering the interval before beat i. Using it directly
shifts every chord label one beat late, so the intervals are built explicitly here.
"""
import numpy as np


def beat_frames(beats, sr, hop, n_frames):
    f = np.floor(np.asarray(beats, float) * sr / hop + 1e-9).astype(int)
    return np.clip(f, 0, max(n_frames - 1, 0))


def beat_sync_chroma(ch, beats, sr, hop):
    """ch: [12, n_frames]. Returns ([n_beats, 12], number of empty intervals)."""
    ch = np.asarray(ch, float)
    n = ch.shape[1]
    f = beat_frames(beats, sr, hop, n)
    bounds = np.append(f, n)
    rows, empty = [], 0
    for i in range(len(f)):
        a, b = int(bounds[i]), int(bounds[i + 1])
        if b <= a:
            empty += 1
            b = min(a + 1, n)
        rows.append(ch[:, a:b].mean(axis=1))
    return np.asarray(rows), empty
