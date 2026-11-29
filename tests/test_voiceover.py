"""Çok sesli seslendirme hattı testleri (ağ ve ElevenLabs kredisi gerektirmez).

    python -m unittest discover -s tests
"""
import unittest
from pathlib import Path

from viral import vo_sfx
from viral.vo_media import chunk_words
from viral.voiceover import Engine, _wer, layout, load_series, spoken_lines, synth_episode, validate

SERIES = Path(__file__).resolve().parent.parent / "content" / "series" / "47-saniye"


class ScriptTests(unittest.TestCase):
    def test_series_is_valid(self):
        series, eps = load_series(SERIES)
        self.assertEqual(validate(series, eps), [])
        self.assertEqual([e["n"] for e in eps], list(range(1, 17)))

    def test_voice_rule(self):
        """ANLATICI hep Kerem'in sesi; 1–14'te KEREM'in ağzından Murat'ın, 7–14'te MURAT'ın ağzından Kerem'in sesi çıkar."""
        series, eps = load_series(SERIES)
        from viral.voiceover import role_of
        for ep in eps:
            for ln in spoken_lines(ep):
                r = role_of(series, ep, ln["who"])
                if ln["who"] == "ANLATICI":
                    self.assertEqual(r, "kerem")
                if ln["who"] == "KEREM":
                    self.assertEqual(r, "murat" if ep["n"] <= 14 else "kerem", ep["_file"])
                if ln["who"] == "MURAT":
                    self.assertEqual(r, "kerem", ep["_file"])


class LayoutTests(unittest.TestCase):
    def test_hook_first_and_monotonic(self):
        series, eps = load_series(SERIES)
        eng = Engine("none", series, {})
        ep = eps[0]
        clips = synth_episode(eng, series, ep, {}, workers=1)
        tl = layout(series, ep, clips)
        self.assertAlmostEqual(tl["lines"][0]["start"], 0.10, places=2)
        self.assertEqual(tl["sfx"][0]["t"], 0.0)          # ilk karede motif efekti
        ends = 0.0
        for ln in tl["lines"]:
            self.assertGreaterEqual(ln["start"], ends - 1e-6)
            self.assertEqual(len(ln["word_spans"]), len(ln["display_words"]))
            ends = ln["end"]
        self.assertGreater(tl["duration"], ends + 1.0)    # merak kancası için kuyruk


class CaptionTests(unittest.TestCase):
    def test_two_to_four_words(self):
        w = "Bana Murat diyordu. Oysa benim adım Kerem Yaman. Kırk iki yaşında bir komiserim.".split()
        ch = [c for c, _ in chunk_words(w, [(0, 0)] * len(w))]
        self.assertEqual(sum(len(c) for c in ch), len(w))
        self.assertTrue(all(1 <= len(c) <= 5 for c in ch))
        self.assertIn(["bir", "komiserim."], ch)          # yetim kelime bırakılmaz


class QATests(unittest.TestCase):
    def test_wer_turkish(self):
        self.assertEqual(_wer(["İSTANBUL'da", "Işık"], ["istanbulda", "ışık"]), 0.0)
        self.assertEqual(_wer(["kırk", "yedi", "saniye"], ["47", "saniye"]), 0.0)
        self.assertGreater(_wer(["aynadaki", "adam", "ben", "değildim."], ["aynadaki", "kadın"]), 0.5)


class SfxTests(unittest.TestCase):
    def test_all_effects_render(self):
        for k in vo_sfx.REGISTRY:
            x = vo_sfx.render(k, {})
            self.assertEqual(x.ndim, 2, k)
            self.assertFalse((abs(x) > 4).any(), k)


if __name__ == "__main__":
    unittest.main()
