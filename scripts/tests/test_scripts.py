import os
import sys
import unittest

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from beat_sync import beat_sync_chroma  # noqa: E402
from gen_chords import conf_band, decode, segments_of, templates  # noqa: E402
from gen_key import SH_MAJ, SH_MIN, key_margin, key_scores24, tonal_gate  # noqa: E402


def triad_chroma(root, quality):
    v = np.zeros(12)
    for i in {"maj": (0, 4, 7), "min": (0, 3, 7)}[quality]:
        v[(root + i) % 12] = 1.0
    return v


class KeyTests(unittest.TestCase):
    def test_profile_rotation_recovers_every_major_key(self):
        for r in range(12):
            vec = [SH_MAJ[(i - r) % 12] for i in range(12)]
            scores = key_scores24(vec)
            self.assertEqual(int(np.argmax(scores)), r)

    def test_profile_rotation_recovers_every_minor_key(self):
        for r in range(12):
            vec = [SH_MIN[(i - r) % 12] for i in range(12)]
            scores = key_scores24(vec)
            self.assertEqual(int(np.argmax(scores)), 12 + r)

    def test_flat_chroma_has_no_margin(self):
        _, _, margin, _ = key_margin(np.ones(12))
        self.assertAlmostEqual(margin, 0.0, places=6)

    def test_tonality_gate_rejects_constant_chroma(self):
        C = np.tile(np.ones((12, 1)), (1, 200))
        self.assertFalse(tonal_gate(C, C)["tonal"])


class ChordTests(unittest.TestCase):
    def test_templates_are_unit_length(self):
        _, T = templates("majmin7")
        self.assertTrue(np.allclose(np.linalg.norm(T, axis=1), 1.0))

    def test_decoder_follows_a_clean_progression(self):
        seq = [(0, "maj"), (9, "min"), (5, "maj"), (7, "maj")] * 3
        chroma = np.array([triad_chroma(r, q) for r, q in seq for _ in range(4)])
        out = decode(chroma, method="dp", dur=0.6)
        expected = [f"{['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'][r]}:{q}" for r, q in seq for _ in range(4)]
        self.assertEqual(out["labels"], expected)

    def test_flat_chroma_gives_no_chord(self):
        out = decode(np.full((8, 12), 0.1), method="raw", dur=0.6)
        self.assertEqual(out["labels"], ["N"] * 8)
        self.assertTrue(all(m < 1e-6 for m in out["margin"]))

    def test_band_edges(self):
        self.assertEqual(conf_band(-0.01), "conflict")
        self.assertEqual(conf_band(0.01), "uncertain")
        self.assertEqual(conf_band(0.05), "likely")
        self.assertEqual(conf_band(0.2), "confident")

    def test_segments_merge_runs_and_flag_uncertain(self):
        chroma = np.array([triad_chroma(0, "maj")] * 4 + [triad_chroma(7, "maj")] * 4)
        out = decode(chroma, method="raw", dur=0.6)
        beats = [i * 0.6 for i in range(8)]
        segs = segments_of(beats, out["labels"], out["margin"], out["scores"], out["vocabLabels"])
        self.assertEqual([s["label"] for s in segs], ["C:maj", "G:maj"])
        self.assertEqual([s["beats"] for s in segs], [4, 4])
        self.assertFalse(any(s["uncertain"] for s in segs))


class BeatSyncTests(unittest.TestCase):
    def test_one_row_per_beat_and_rows_are_interval_means(self):
        ch = np.zeros((12, 100))
        ch[0, :50] = 1.0
        ch[1, 50:] = 1.0
        rows, empty = beat_sync_chroma(ch, [0.0, 50 * 512 / 22050], 22050, 512)
        self.assertEqual(rows.shape, (2, 12))
        self.assertEqual(empty, 0)
        self.assertAlmostEqual(rows[0][0], 1.0)
        self.assertAlmostEqual(rows[1][1], 1.0)


if __name__ == "__main__":
    unittest.main()
