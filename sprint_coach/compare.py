"""vergleich.png: dein schwächerer Sprint neben der Referenz, im selben Moment, mit Skelett und Beschriftung.

Moment = ein Aufsetzen aus der Mitte des Clips (beim Kniehub: der Moment des höchsten Knies).
Beschriftet wird der größte Unterschied zur Referenz oder die Metrik, die du mit --metrik vorgibst
(z. B. die Hauptursache aus der Blind-Diagnose).

Start:  python -m sprint_coach.compare --schwaecher sprint-a
        python -m sprint_coach.compare --schwaecher sprint-b --metrik aufsetzen_vor_huefte_torso
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from . import AUSGABE, VIDEO_ENDUNGEN, VIDEOS
from .measure import KLARTEXT, METRIKEN, Analyse, analysiere_clip


def groesster_unterschied(a: dict, ref: dict) -> tuple[str, float]:
    """Metrik mit dem größten relativen Abstand zur Referenz (gemessen an Referenzwert bzw. Streuung)."""
    bester, abstand = None, -1.0
    for m in METRIKEN:
        wa, wr = a.get(f"{m}_mittel"), ref.get(f"{m}_mittel")
        if wa is None or wr is None:
            continue
        massstab = max(abs(wr), float(ref.get(f"{m}_streuung") or 0), 1e-6)
        rel = abs(wa - wr) / massstab
        if rel > abs(abstand):
            bester, abstand = m, (wa - wr) / massstab
    if bester is None:
        raise ValueError("keine gemeinsamen Messwerte")
    return bester, abstand


def beschriftung(metrik: str, clip: str, a: dict, ref: dict) -> list[str]:
    name, einheit = KLARTEXT[metrik]
    wa, wr = a[f"{metrik}_mittel"], ref[f"{metrik}_mittel"]
    prozent = f" ({(wa - wr) / abs(wr) * 100:+.0f} %)" if wr else ""
    return [f"Groesster Unterschied: {name}",
            f"{clip}: {wa:.2f}   Referenz: {wr:.2f} {einheit}{prozent}"]


def moment(analyse: Analyse, metrik: str) -> int:
    """Bildnummer für den Vergleich: Schritt aus der Mitte des Clips."""
    if not analyse.schritte:
        raise ValueError(f"{analyse.clip}: keine Schritte erkannt")
    s = analyse.schritte[len(analyse.schritte) // 2]
    if metrik == "kniehub_grad" and s.bild_kniehub is not None:
        return s.bild_kniehub
    return s.bild_aufsetzen


def _bild(clip: str, nummer: int, ausgabe: Path):
    import cv2

    quelle = ausgabe / f"{clip}_skelett.mp4"
    if not quelle.exists():
        roh = [p for p in VIDEOS.glob(f"{clip}.*") if p.suffix.lower() in VIDEO_ENDUNGEN]
        if not roh:
            raise FileNotFoundError(f"kein Video für {clip}")
        quelle = roh[0]
    cap = cv2.VideoCapture(str(quelle))
    cap.set(cv2.CAP_PROP_POS_FRAMES, nummer)
    ok, bild = cap.read()
    cap.release()
    if not ok:
        raise RuntimeError(f"Bild {nummer} aus {quelle.name} nicht lesbar")
    return bild


def baue_vergleich(schwaecher: str, referenz: str, metrik: str | None, ausgabe: Path = AUSGABE) -> Path:
    import cv2
    import numpy as np

    an_a, an_r = analysiere_clip(schwaecher, ausgabe), analysiere_clip(referenz, ausgabe)
    za, zr = an_a.zusammenfassung(), an_r.zusammenfassung()
    if metrik is None:
        metrik, _ = groesster_unterschied(za, zr)
    elif metrik not in METRIKEN:
        raise ValueError(f"unbekannte Metrik {metrik}. Möglich: {', '.join(METRIKEN)}")
    if za.get(f"{metrik}_mittel") is None or zr.get(f"{metrik}_mittel") is None:
        raise ValueError(f"{metrik} fehlt für einen der Clips")

    bilder = []
    for clip, an in ((schwaecher, an_a), (referenz, an_r)):
        b = _bild(clip, moment(an, metrik), ausgabe)
        h = 720
        b = cv2.resize(b, (round(b.shape[1] * h / b.shape[0]), h))
        cv2.putText(b, clip, (20, 50), cv2.FONT_HERSHEY_SIMPLEX, 1.4, (0, 0, 0), 6, cv2.LINE_AA)
        cv2.putText(b, clip, (20, 50), cv2.FONT_HERSHEY_SIMPLEX, 1.4, (255, 255, 255), 2, cv2.LINE_AA)
        bilder.append(b)
    nebeneinander = np.hstack(bilder)
    zeilen = beschriftung(metrik, schwaecher, za, zr)
    band = np.full((60 + 50 * len(zeilen), nebeneinander.shape[1], 3), 255, np.uint8)
    for k, text in enumerate(zeilen):
        cv2.putText(band, text, (20, 55 + 50 * k), cv2.FONT_HERSHEY_SIMPLEX, 1.1, (20, 20, 20), 2, cv2.LINE_AA)
    ziel = ausgabe / "vergleich.png"
    cv2.imwrite(str(ziel), np.vstack([band, nebeneinander]))
    return ziel


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Vergleichsbild schwächerer Sprint vs. Referenz")
    parser.add_argument("--schwaecher", required=True, help="Clipname, z. B. sprint-a")
    parser.add_argument("--referenz", default="referenz")
    parser.add_argument("--metrik", choices=METRIKEN, help="diese Metrik beschriften statt des größten Unterschieds")
    parser.add_argument("--ausgabe", type=Path, default=AUSGABE)
    args = parser.parse_args(argv)
    try:
        ziel = baue_vergleich(args.schwaecher, args.referenz, args.metrik, args.ausgabe)
    except (ValueError, FileNotFoundError, RuntimeError) as fehler:
        sys.exit(f"Fehler: {fehler}")
    print(f"Gespeichert: {ziel}")


if __name__ == "__main__":
    main()
