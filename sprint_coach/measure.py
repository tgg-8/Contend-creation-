"""Sprint-Messwerte aus den Landmark-CSVs, alle Strecken in Torsolängen.

Torsolänge = Abstand Schultermitte–Hüftmitte. Damit ist egal, wie weit das Handy weg stand.
Jeder Bodenkontakt eines Fußes zählt als ein Schritt. Pro Schritt wird gemessen:

    kontaktzeit_s               wie lange der Fuß am Boden ist
    flugzeit_s                  Zeit ohne Bodenkontakt bis zum nächsten Schritt
    schrittfrequenz_hz          Schritte pro Sekunde
    schrittlaenge_torso         Weg zwischen zwei Aufsetzpunkten (nur wenn du durchs Bild läufst)
    aufsetzen_vor_huefte_torso  wie weit der Fuß beim Aufsetzen vor der Hüfte landet (groß = Bremsen)
    kniewinkel_aufsetzen_grad   Kniewinkel beim Aufsetzen (180 = gestreckt)
    kniehub_grad                höchster Oberschenkelwinkel nach vorn vor dem Aufsetzen (90 = waagerecht)
    rumpfneigung_grad           Vorlage des Oberkörpers während des Kontakts (0 = aufrecht)
    hueft_tempo_torso_s         Tempo der Hüfte nach vorn (nur wenn du durchs Bild läufst)

Pro Clip landen Mittelwert und Streuung in messwerte.csv.

Start:  python -m sprint_coach.measure              (alle Clips)
        python -m sprint_coach.measure --nur sprint-nachher --details
Nur Standardbibliothek, damit die Logik ohne MediaPipe testbar ist.
"""

from __future__ import annotations

import argparse
import csv
import json
import math
import statistics
import sys
from dataclasses import dataclass, field
from pathlib import Path

from . import AUSGABE

# MediaPipe-Pose-Punkte
NASE, OHR_L, OHR_R = 0, 7, 8
SCHULTER_L, SCHULTER_R, HUEFTE_L, HUEFTE_R = 11, 12, 23, 24
KNIE = {"links": 25, "rechts": 26}
KNOECHEL = {"links": 27, "rechts": 28}
FERSE = {"links": 29, "rechts": 30}
ZEHE = {"links": 31, "rechts": 32}
HUEFTE = {"links": HUEFTE_L, "rechts": HUEFTE_R}

METRIKEN = [
    "kontaktzeit_s", "flugzeit_s", "schrittfrequenz_hz", "schrittlaenge_torso", "aufsetzen_vor_huefte_torso",
    "kniewinkel_aufsetzen_grad", "kniehub_grad", "rumpfneigung_grad", "hueft_tempo_torso_s",
]
KLARTEXT = {
    "kontaktzeit_s": ("Bodenkontaktzeit", "s"),
    "flugzeit_s": ("Flugzeit", "s"),
    "schrittfrequenz_hz": ("Schrittfrequenz", "Schritte/s"),
    "schrittlaenge_torso": ("Schrittlaenge", "Torsolaengen"),
    "aufsetzen_vor_huefte_torso": ("Fuss landet vor der Huefte", "Torsolaengen"),
    "kniewinkel_aufsetzen_grad": ("Kniewinkel beim Aufsetzen", "Grad"),
    "kniehub_grad": ("Kniehub", "Grad"),
    "rumpfneigung_grad": ("Rumpfvorlage", "Grad"),
    "hueft_tempo_torso_s": ("Hueft-Tempo", "Torsolaengen/s"),
}

SICHTBAR = 0.5          # Punkte darunter werden ignoriert
KONTAKT_TOLERANZ = 0.12  # Fuß gilt als am Boden, wenn er höchstens so viele Torsolängen über dem Boden ist
MIN_TEMPO_LAUF = 0.5     # ab diesem Hüft-Tempo (Torso/s) läuft man durchs Bild, sonst Laufband/auf der Stelle


@dataclass
class Schritt:
    fuss: str
    bild_aufsetzen: int
    zeit_aufsetzen: float
    zeit_abheben: float
    bild_kniehub: int | None = None
    werte: dict[str, float | None] = field(default_factory=dict)


@dataclass
class Analyse:
    clip: str
    fps: float
    torso_px: float
    richtung: int
    laeuft_durchs_bild: bool
    schritte: list[Schritt]
    hinweise: list[str]

    def zusammenfassung(self) -> dict[str, float | int | str | None]:
        zeile: dict[str, float | int | str | None] = {"clip": self.clip, "schritte": len(self.schritte)}
        for m in METRIKEN:
            werte = [s.werte.get(m) for s in self.schritte]
            werte = [w for w in werte if w is not None]
            zeile[f"{m}_mittel"] = round(statistics.fmean(werte), 3) if werte else None
            zeile[f"{m}_streuung"] = round(statistics.pstdev(werte), 3) if len(werte) > 1 else (0.0 if werte else None)
        return zeile


# ---------------------------------------------------------------- Einlesen

def lies_landmarks(pfad: Path) -> dict[int, dict]:
    """CSV -> {frame: {"t": zeit, punkt_nr: (x, y, sichtbarkeit)}} mit x/y normiert 0..1."""
    bilder: dict[int, dict] = {}
    with open(pfad, newline="") as f:
        for z in csv.DictReader(f):
            b = bilder.setdefault(int(z["frame"]), {"t": float(z["time"])})
            b[int(z["landmark"])] = (float(z["x"]), float(z["y"]), float(z["visibility"]))
    return bilder


def lies_meta(pfad: Path) -> dict:
    return json.loads(pfad.read_text()) if pfad.exists() else {}


# ---------------------------------------------------------------- Geometrie

def _mitte(a, b):
    return ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)


def _winkel(a, b, c) -> float:
    """Winkel bei b zwischen a und c in Grad."""
    v1 = (a[0] - b[0], a[1] - b[1])
    v2 = (c[0] - b[0], c[1] - b[1])
    n = math.hypot(*v1) * math.hypot(*v2)
    if n == 0:
        return float("nan")
    return math.degrees(math.acos(max(-1.0, min(1.0, (v1[0] * v2[0] + v1[1] * v2[1]) / n))))


def _neigung_vorn(unten, oben, richtung: int) -> float:
    """Winkel der Linie unten->oben gegen die Senkrechte, positiv = nach vorn geneigt (y zeigt nach unten)."""
    dx = (oben[0] - unten[0]) * richtung
    dy = unten[1] - oben[1]
    return math.degrees(math.atan2(dx, dy))


def _glaette(werte: list[float | None], fenster: int = 1) -> list[float | None]:
    """Gleitender Mittelwert über +-fenster Bilder, Lücken bleiben Lücken."""
    aus: list[float | None] = []
    for i, w in enumerate(werte):
        if w is None:
            aus.append(None)
            continue
        nachbarn = [v for v in werte[max(0, i - fenster): i + fenster + 1] if v is not None]
        aus.append(sum(nachbarn) / len(nachbarn))
    return aus


def _steigung(xs: list[float], ys: list[float]) -> float:
    if len(xs) < 2:
        return 0.0
    mx, my = statistics.fmean(xs), statistics.fmean(ys)
    nenner = sum((x - mx) ** 2 for x in xs)
    return sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / nenner if nenner else 0.0


# ---------------------------------------------------------------- Analyse

def analysiere(bilder: dict[int, dict], meta: dict, clip: str = "clip") -> Analyse:
    breite = float(meta.get("breite") or 1)
    hoehe = float(meta.get("hoehe") or 1)
    nummern = sorted(bilder)
    hinweise: list[str] = []
    if not nummern:
        return Analyse(clip, 0, 0, 1, False, [], ["keine Person erkannt"])
    zeiten = [bilder[n]["t"] for n in nummern]
    fps = float(meta.get("fps") or 0) or ((len(zeiten) - 1) / (zeiten[-1] - zeiten[0]) if zeiten[-1] > zeiten[0] else 30)
    dt = 1 / fps

    def punkt(b: dict, nr: int, mindest: float = SICHTBAR):
        p = b.get(nr)
        if p is None or p[2] < mindest:
            return None
        return (p[0] * breite, p[1] * hoehe)

    # Torsolänge in Pixeln (Median über den Clip)
    torsi = []
    for n in nummern:
        b = bilder[n]
        ps = [punkt(b, i, 0.3) for i in (SCHULTER_L, SCHULTER_R, HUEFTE_L, HUEFTE_R)]
        if all(ps):
            torsi.append(math.dist(_mitte(ps[0], ps[1]), _mitte(ps[2], ps[3])))
    if not torsi:
        return Analyse(clip, fps, 0, 1, False, [], ["Schultern/Hüften nicht erkannt"])
    torso = statistics.median(torsi)

    def norm(p):
        return None if p is None else (p[0] / torso, p[1] / torso)

    # Reihen pro Bild (normiert auf Torsolängen)
    reihe: dict[str, list] = {k: [] for k in ("huefte", "schulter", "nase", "ohr")}
    for fuss in ("links", "rechts"):
        for k in ("knie", "knoechel", "huefte_", "fuss_y", "fuss_x"):
            reihe[f"{k}{fuss}"] = []
    for n in nummern:
        b = bilder[n]
        hl, hr, sl, sr = (punkt(b, i, 0.3) for i in (HUEFTE_L, HUEFTE_R, SCHULTER_L, SCHULTER_R))
        reihe["huefte"].append(norm(_mitte(hl, hr)) if hl and hr else None)
        reihe["schulter"].append(norm(_mitte(sl, sr)) if sl and sr else None)
        reihe["nase"].append(norm(punkt(b, NASE, 0.3)))
        ol, orr = punkt(b, OHR_L, 0.3), punkt(b, OHR_R, 0.3)
        reihe["ohr"].append(norm(_mitte(ol, orr)) if ol and orr else norm(ol or orr))
        for fuss in ("links", "rechts"):
            reihe[f"knie{fuss}"].append(norm(punkt(b, KNIE[fuss])))
            reihe[f"knoechel{fuss}"].append(norm(punkt(b, KNOECHEL[fuss])))
            reihe[f"huefte_{fuss}"].append(norm(punkt(b, HUEFTE[fuss], 0.3)))
            ferse, zehe = norm(punkt(b, FERSE[fuss])), norm(punkt(b, ZEHE[fuss]))
            fuesse = [p for p in (ferse, zehe) if p]
            if fuesse:
                tief = max(fuesse, key=lambda p: p[1])  # tiefster Punkt des Fußes (y nach unten)
                reihe[f"fuss_y{fuss}"].append(tief[1])
                reihe[f"fuss_x{fuss}"].append(statistics.fmean(p[0] for p in fuesse))
            else:
                reihe[f"fuss_y{fuss}"].append(None)
                reihe[f"fuss_x{fuss}"].append(None)

    for fuss in ("links", "rechts"):
        reihe[f"fuss_y{fuss}"] = _glaette(reihe[f"fuss_y{fuss}"])
        reihe[f"fuss_x{fuss}"] = _glaette(reihe[f"fuss_x{fuss}"])

    # Laufrichtung und Hüft-Tempo
    gueltig = [(t, h[0]) for t, h in zip(zeiten, reihe["huefte"]) if h]
    tempo = _steigung([t for t, _ in gueltig], [x for _, x in gueltig])
    laeuft = abs(tempo) >= MIN_TEMPO_LAUF
    if laeuft:
        richtung = 1 if tempo > 0 else -1
    else:
        blick = [n[0] - o[0] for n, o in zip(reihe["nase"], reihe["ohr"]) if n and o]
        richtung = 1 if (statistics.fmean(blick) if blick else 0) >= 0 else -1
        hinweise.append("Kaum Vorwärtsbewegung im Bild (Laufband/auf der Stelle): Schrittlänge und Hüft-Tempo fehlen.")

    # Bodenlinie: Gerade durch die tiefsten Fußpunkte (falls das Handy leicht schief stand)
    punkte_boden = [(x, y) for fuss in ("links", "rechts")
                    for x, y in zip(reihe[f"fuss_x{fuss}"], reihe[f"fuss_y{fuss}"]) if x is not None and y is not None]
    if len(punkte_boden) < 5:
        return Analyse(clip, fps, torso, richtung, laeuft, [], ["Füße kaum erkannt: Füße müssen im Bild sein"])
    ys = sorted(y for _, y in punkte_boden)
    schwelle = ys[int(len(ys) * 0.8)]
    tief = [(x, y) for x, y in punkte_boden if y >= schwelle]
    m = _steigung([x for x, _ in tief], [y for _, y in tief]) if laeuft else 0.0
    if abs(m) > 0.15:  # unplausibel schief -> waagerecht annehmen
        m = 0.0
    c = statistics.median(y - m * x for x, y in tief)

    def hoehe_ueber_boden(x, y):
        return (m * x + c) - y

    # Bodenkontakte je Fuß finden
    schritte: list[Schritt] = []
    for fuss in ("links", "rechts"):
        xs_f, ys_f = reihe[f"fuss_x{fuss}"], reihe[f"fuss_y{fuss}"]
        am_boden = [
            (x is not None and y is not None and hoehe_ueber_boden(x, y) <= KONTAKT_TOLERANZ)
            for x, y in zip(xs_f, ys_f)
        ]
        if laeuft:
            # Wer durchs Bild läuft: der Fuß steht beim Kontakt still, in der Luft bewegt er sich schnell
            grenze = 0.5 * abs(tempo)
            for k in range(len(am_boden)):
                vor, nach = xs_f[max(0, k - 1)], xs_f[min(len(xs_f) - 1, k + 1)]
                if am_boden[k] and vor is not None and nach is not None:
                    schritte_dt = zeiten[min(len(xs_f) - 1, k + 1)] - zeiten[max(0, k - 1)]
                    if schritte_dt > 0 and abs(nach - vor) / schritte_dt > grenze:
                        am_boden[k] = False
        i = 0
        while i < len(nummern):
            if not am_boden[i]:
                i += 1
                continue
            start = i
            while i + 1 < len(nummern) and (am_boden[i + 1] or (i + 2 < len(nummern) and am_boden[i + 2])):
                i += 1
            ende = i
            i += 1
            if start == 0 or ende == len(nummern) - 1:
                continue  # angeschnittener Kontakt am Clip-Rand
            if nummern[ende] - nummern[start] > 20 * fps:  # stehen, nicht laufen
                continue
            schritte.append(Schritt(fuss, nummern[start], zeiten[start], zeiten[ende] + dt))
    schritte.sort(key=lambda s: s.zeit_aufsetzen)

    index = {n: k for k, n in enumerate(nummern)}

    def fuss_x_kontakt(st: Schritt) -> float | None:
        """Aufsetzpunkt: Median der Fußposition während des Kontakts (robust gegen Glätten und Rauschen)."""
        i0 = index[st.bild_aufsetzen]
        i1 = i0 + max(1, round((st.zeit_abheben - st.zeit_aufsetzen) * fps))
        xs = [x for x in reihe[f"fuss_x{st.fuss}"][i0:i1] if x is not None]
        return statistics.median(xs) if xs else None

    for k, s in enumerate(schritte):
        i = index[s.bild_aufsetzen]
        w = s.werte
        w["kontaktzeit_s"] = s.zeit_abheben - s.zeit_aufsetzen
        nxt = schritte[k + 1] if k + 1 < len(schritte) else None
        if nxt:
            abstand = nxt.zeit_aufsetzen - s.zeit_aufsetzen
            w["schrittfrequenz_hz"] = 1 / abstand if abstand > 0 else None
            w["flugzeit_s"] = max(0.0, nxt.zeit_aufsetzen - s.zeit_abheben)
            if laeuft:
                xa, xb = fuss_x_kontakt(s), fuss_x_kontakt(nxt)
                w["schrittlaenge_torso"] = (xb - xa) * richtung if xa is not None and xb is not None else None
                ha, hb = reihe["huefte"][i], reihe["huefte"][index[nxt.bild_aufsetzen]]
                w["hueft_tempo_torso_s"] = (hb[0] - ha[0]) * richtung / abstand if ha and hb and abstand > 0 else None
        h, x = reihe["huefte"][i], fuss_x_kontakt(s)
        # Das Aufsetzen liegt im Mittel ein halbes Bild vor dem ersten erkannten Kontaktbild:
        # so weit war die Hüfte da noch nicht.
        korrektur = abs(tempo) * 0.5 * dt if laeuft else 0.0
        w["aufsetzen_vor_huefte_torso"] = (x - h[0]) * richtung + korrektur if h and x is not None else None
        hf, kn, kc = reihe[f"huefte_{s.fuss}"][i], reihe[f"knie{s.fuss}"][i], reihe[f"knoechel{s.fuss}"][i]
        w["kniewinkel_aufsetzen_grad"] = _winkel(hf, kn, kc) if hf and kn and kc else None
        # Rumpfvorlage gemittelt über den Kontakt
        j_ende = i + max(1, round((s.zeit_abheben - s.zeit_aufsetzen) * fps))
        neig = [_neigung_vorn(hp, sp, richtung) for hp, sp in zip(reihe["huefte"][i:j_ende], reihe["schulter"][i:j_ende])
                if hp and sp]
        w["rumpfneigung_grad"] = statistics.fmean(neig) if neig else None
        # Kniehub: höchster Oberschenkelwinkel dieses Beins in der Schwungphase vor dem Aufsetzen
        frueher = [p for p in schritte[:k] if p.fuss == s.fuss]
        t_von = frueher[-1].zeit_abheben if frueher else s.zeit_aufsetzen - 0.6
        bester, bester_bild = None, None
        for j in range(i, -1, -1):
            if zeiten[j] < t_von:
                break
            hp, kp = reihe[f"huefte_{s.fuss}"][j], reihe[f"knie{s.fuss}"][j]
            if hp and kp:
                # Oberschenkel Hüfte->Knie gegen die Senkrechte nach unten, positiv = Knie vorn
                wink = math.degrees(math.atan2((kp[0] - hp[0]) * richtung, kp[1] - hp[1]))
                if bester is None or wink > bester:
                    bester, bester_bild = wink, nummern[j]
        w["kniehub_grad"] = bester if frueher or (zeiten[i] - zeiten[0]) >= 0.3 else None
        s.bild_kniehub = bester_bild

    if fps < 100:
        hinweise.append(f"Nur {fps:.0f} fps: Bodenkontaktzeit ist grob ({1000 / fps:.0f} ms pro Bild). "
                        "Besser in Zeitlupe (120/240 fps) filmen.")
    if len(schritte) < 4:
        hinweise.append(f"Nur {len(schritte)} Schritte erkannt: mehr Schritte im Bild = verlässlichere Werte.")
    return Analyse(clip, fps, torso, richtung, laeuft, schritte, hinweise)


def analysiere_clip(clip: str, ausgabe: Path = AUSGABE) -> Analyse:
    return analysiere(lies_landmarks(ausgabe / f"{clip}_landmarks.csv"), lies_meta(ausgabe / f"{clip}.meta.json"), clip)


# ---------------------------------------------------------------- Ausgabe

def schreibe_csv(zeilen: list[dict], pfad: Path) -> None:
    """Schreibt messwerte.csv. Vorhandene Zeilen anderer Clips bleiben erhalten."""
    alt: dict[str, dict] = {}
    if pfad.exists():
        with open(pfad, newline="") as f:
            alt = {z["clip"]: z for z in csv.DictReader(f)}
    for z in zeilen:
        alt[str(z["clip"])] = z
    spalten = ["clip", "schritte"] + [f"{m}_{a}" for m in METRIKEN for a in ("mittel", "streuung")]
    with open(pfad, "w", newline="") as f:
        out = csv.DictWriter(f, fieldnames=spalten, extrasaction="ignore")
        out.writeheader()
        for z in alt.values():
            out.writerow({k: ("" if z.get(k) is None else z.get(k)) for k in spalten})


def tabelle(zeilen: list[dict]) -> str:
    kopf = ["Messwert"] + [str(z["clip"]) for z in zeilen]
    reihen = [["schritte"] + [str(z["schritte"]) for z in zeilen]]
    for m in METRIKEN:
        r = [m]
        for z in zeilen:
            mw, st = z.get(f"{m}_mittel"), z.get(f"{m}_streuung")
            r.append("-" if mw in (None, "") else f"{float(mw):.3f} ± {float(st or 0):.3f}")
        reihen.append(r)
    breiten = [max(len(r[i]) for r in [kopf] + reihen) for i in range(len(kopf))]
    linie = lambda r: "  ".join(t.ljust(b) for t, b in zip(r, breiten))  # noqa: E731
    return "\n".join([linie(kopf), "  ".join("-" * b for b in breiten)] + [linie(r) for r in reihen])


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Sprint-Messwerte aus den Landmark-CSVs")
    parser.add_argument("--ausgabe", type=Path, default=AUSGABE)
    parser.add_argument("--nur", nargs="+", help="nur diese Clips")
    parser.add_argument("--details", action="store_true", help="jeden erkannten Schritt mit Bild und Zeit zeigen")
    args = parser.parse_args(argv)

    clips = sorted(p.name[: -len("_landmarks.csv")] for p in args.ausgabe.glob("*_landmarks.csv"))
    if args.nur:
        clips = [c for c in clips if c in args.nur]
    if not clips:
        sys.exit(f"Keine Landmark-CSVs in {args.ausgabe}. Erst python -m sprint_coach.track laufen lassen.")
    zeilen = []
    for clip in clips:
        a = analysiere_clip(clip, args.ausgabe)
        zeilen.append(a.zusammenfassung())
        print(f"{clip}: {len(a.schritte)} Schritte, {a.fps:.0f} fps")
        if args.details:
            for s in a.schritte:
                print(f"    {s.fuss:6s} setzt auf bei Bild {s.bild_aufsetzen} ({s.zeit_aufsetzen:.3f} s), "
                      f"Kontakt {1000 * (s.zeit_abheben - s.zeit_aufsetzen):.0f} ms")
        for h in a.hinweise:
            print(f"    Hinweis: {h}")
    ziel = args.ausgabe / "messwerte.csv"
    schreibe_csv(zeilen, ziel)
    print()
    print(tabelle(zeilen))
    print(f"\nGespeichert: {ziel}")


if __name__ == "__main__":
    main()
