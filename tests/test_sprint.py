"""Tests für die Sprint-Messlogik mit einem künstlichen Läufer (ohne MediaPipe/OpenCV).

Start: python -m unittest tests.test_sprint
"""

import csv
import math
import tempfile
import unittest
from pathlib import Path

from sprint_coach import measure
from sprint_coach.compare import beschriftung, groesster_unterschied


def kuenstlicher_laeufer(*, fps=240, dauer=2.0, torso=200.0, tempo=4.0, frequenz=4.5, kontakt=0.11,
                         vor_huefte=0.3, vorlage=10.0, richtung=1, breite=1920, hoehe=1080, start_x=None):
    """Erzeugt Landmark-Bilder wie aus track.py. tempo/vor_huefte in Torsolängen."""
    periode = 1 / frequenz
    boden = 900.0
    huefte_y = boden - 1.9 * torso
    start_x = start_x if start_x is not None else (200.0 if richtung > 0 else breite - 200.0)
    bilder = {}
    for n in range(int(dauer * fps)):
        t = n / fps
        hx = start_x + richtung * tempo * torso * t
        pts = {}
        sx = hx + richtung * torso * math.sin(math.radians(vorlage))
        sy = huefte_y - torso * math.cos(math.radians(vorlage))
        pts[measure.SCHULTER_L] = pts[measure.SCHULTER_R] = (sx, sy)
        pts[measure.HUEFTE_L] = pts[measure.HUEFTE_R] = (hx, huefte_y)
        pts[measure.NASE] = (sx + richtung * 0.3 * torso, sy - 0.5 * torso)
        pts[measure.OHR_L] = pts[measure.OHR_R] = (sx + richtung * 0.1 * torso, sy - 0.5 * torso)
        for k, fuss in enumerate(("links", "rechts")):
            # Fuß k setzt bei t = (2j + k) * periode auf (abwechselnd)
            phase = (t - k * periode) % (2 * periode)
            aufsetzen_t = t - phase
            aufsetz_x = start_x + richtung * (tempo * torso * aufsetzen_t + vor_huefte * torso)
            if phase < kontakt:
                fx, fy = aufsetz_x, boden
            else:
                anteil = (phase - kontakt) / (2 * periode - kontakt)
                naechst_x = aufsetz_x + richtung * tempo * torso * 2 * periode
                fx = aufsetz_x + (naechst_x - aufsetz_x) * anteil
                fy = boden - 0.8 * torso * math.sin(math.pi * anteil)
            pts[measure.FERSE[fuss]] = (fx - richtung * 0.1 * torso, fy)
            pts[measure.ZEHE[fuss]] = (fx + richtung * 0.1 * torso, fy)
            pts[measure.KNOECHEL[fuss]] = (fx, fy - 0.1 * torso)
            pts[measure.KNIE[fuss]] = ((hx + fx) / 2 + richtung * 0.2 * torso, (huefte_y + fy) / 2)
        b = {"t": t}
        for nr, (x, y) in pts.items():
            b[nr] = (x / breite, y / hoehe, 0.99)
        bilder[n] = b
    return bilder, {"fps": fps, "breite": breite, "hoehe": hoehe}


class SprintMessungTests(unittest.TestCase):
    def setUp(self):
        self.bilder, self.meta = kuenstlicher_laeufer()
        self.a = measure.analysiere(self.bilder, self.meta, "sprint-a")
        self.z = self.a.zusammenfassung()

    def test_schritte_und_frequenz(self):
        # 2 s * 4.5 Schritte/s = 9 Aufsetzer, angeschnittene am Rand fallen weg
        self.assertGreaterEqual(self.z["schritte"], 7)
        self.assertAlmostEqual(self.z["schrittfrequenz_hz_mittel"], 4.5, delta=0.1)

    def test_kontaktzeit(self):
        self.assertAlmostEqual(self.z["kontaktzeit_s_mittel"], 0.11, delta=2 / 240)
        self.assertAlmostEqual(self.z["flugzeit_s_mittel"], 1 / 4.5 - 0.11, delta=2 / 240)

    def test_strecken_in_torsolaengen(self):
        self.assertAlmostEqual(self.z["schrittlaenge_torso_mittel"], 4.0 / 4.5, delta=0.05)
        self.assertAlmostEqual(self.z["hueft_tempo_torso_s_mittel"], 4.0, delta=0.1)
        self.assertAlmostEqual(self.z["aufsetzen_vor_huefte_torso_mittel"], 0.3, delta=0.05)

    def test_rumpfvorlage(self):
        self.assertAlmostEqual(self.z["rumpfneigung_grad_mittel"], 10.0, delta=1.0)

    def test_kniehub_und_kniewinkel_vorhanden(self):
        self.assertIsNotNone(self.z["kniehub_grad_mittel"])
        self.assertTrue(90 < self.z["kniewinkel_aufsetzen_grad_mittel"] <= 180)

    def test_kameraabstand_egal(self):
        nah = measure.analysiere(*kuenstlicher_laeufer(torso=320.0, start_x=150.0), "nah").zusammenfassung()
        for m in ("schrittlaenge_torso", "aufsetzen_vor_huefte_torso", "hueft_tempo_torso_s", "rumpfneigung_grad"):
            self.assertAlmostEqual(nah[f"{m}_mittel"], self.z[f"{m}_mittel"], delta=0.05 * max(1, abs(self.z[f"{m}_mittel"])), msg=m)

    def test_laufrichtung_links(self):
        z = measure.analysiere(*kuenstlicher_laeufer(richtung=-1), "links").zusammenfassung()
        self.assertEqual(z["schritte"], self.z["schritte"])
        self.assertAlmostEqual(z["aufsetzen_vor_huefte_torso_mittel"], 0.3, delta=0.05)
        self.assertAlmostEqual(z["rumpfneigung_grad_mittel"], 10.0, delta=1.0)

    def test_laufband_ohne_schrittlaenge(self):
        a = measure.analysiere(*kuenstlicher_laeufer(tempo=0.0, start_x=900.0), "band")
        z = a.zusammenfassung()
        self.assertFalse(a.laeuft_durchs_bild)
        self.assertIsNone(z["schrittlaenge_torso_mittel"])
        self.assertAlmostEqual(z["schrittfrequenz_hz_mittel"], 4.5, delta=0.1)

    def test_hinweis_bei_wenig_fps(self):
        a = measure.analysiere(*kuenstlicher_laeufer(fps=30), "langsam")
        self.assertTrue(any("fps" in h for h in a.hinweise))

    def test_csv_runde_und_nachtrag(self):
        with tempfile.TemporaryDirectory() as tmp:
            pfad = Path(tmp) / "messwerte.csv"
            measure.schreibe_csv([self.z], pfad)
            nachher = dict(self.z, clip="sprint-nachher")
            measure.schreibe_csv([nachher], pfad)
            with open(pfad, newline="") as f:
                zeilen = list(csv.DictReader(f))
            self.assertEqual([z["clip"] for z in zeilen], ["sprint-a", "sprint-nachher"])
            self.assertIn("sprint-a", measure.tabelle([self.z]))

    def test_landmark_csv_einlesen(self):
        with tempfile.TemporaryDirectory() as tmp:
            pfad = Path(tmp) / "x_landmarks.csv"
            with open(pfad, "w", newline="") as f:
                w = csv.writer(f)
                w.writerow(["frame", "time", "landmark", "x", "y", "visibility"])
                for n, b in self.bilder.items():
                    for nr, wert in b.items():
                        if nr != "t":
                            w.writerow([n, b["t"], nr, *wert])
            z = measure.analysiere(measure.lies_landmarks(pfad), self.meta, "x").zusammenfassung()
            self.assertEqual(z["schritte"], self.z["schritte"])


class VergleichTests(unittest.TestCase):
    def test_groesster_unterschied_und_text(self):
        schwach = measure.analysiere(*kuenstlicher_laeufer(vor_huefte=0.7), "sprint-b").zusammenfassung()
        ref = measure.analysiere(*kuenstlicher_laeufer(vor_huefte=0.2), "referenz").zusammenfassung()
        metrik, _ = groesster_unterschied(schwach, ref)
        self.assertEqual(metrik, "aufsetzen_vor_huefte_torso")
        text = " ".join(beschriftung(metrik, "sprint-b", schwach, ref))
        self.assertIn("Fuss landet vor der Huefte", text)
        self.assertTrue(text.isascii())  # OpenCV kann keine Umlaute zeichnen


if __name__ == "__main__":
    unittest.main()
