"""Körper-Tracking: läuft den MediaPipe Pose Landmarker (VIDEO-Modus) über jedes Bild jedes Clips.

Pro Clip entstehen in sprint_coach/ausgabe/:
    <clip>_landmarks.csv   frame, time, landmark, x, y, visibility (x/y normiert 0..1)
    <clip>.meta.json       fps, Breite, Höhe, Bildanzahl
    <clip>_skelett.mp4     Kopie des Videos mit eingezeichnetem Skelett

Start:  python -m sprint_coach.track                 (alle Clips in sprint_coach/videos)
        python -m sprint_coach.track --nur sprint-nachher
"""

from __future__ import annotations

import argparse
import csv
import json
import shutil
import subprocess
import sys
import urllib.request
from pathlib import Path

from . import AUSGABE, MODELLE, VIDEO_ENDUNGEN, VIDEOS

MODELL_DATEI = "pose_landmarker_full.task"
MODELL_QUELLEN = [
    "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/"
    "pose_landmarker_full.task",
    "https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Full/resolve/main/pose_landmarker_full.task",
]


def hole_modell(ordner: Path = MODELLE) -> Path:
    """Lädt das Pose-Landmarker-Modell (ca. 9 MB) einmalig herunter."""
    ziel = ordner / MODELL_DATEI
    if ziel.exists() and ziel.stat().st_size > 1_000_000:
        return ziel
    ordner.mkdir(parents=True, exist_ok=True)
    for url in MODELL_QUELLEN:
        try:
            print(f"Lade Modell: {url}")
            tmp = ziel.with_suffix(".part")
            urllib.request.urlretrieve(url, tmp)
            tmp.replace(ziel)
            return ziel
        except Exception as fehler:  # nächste Quelle probieren
            print(f"  fehlgeschlagen: {fehler}")
    sys.exit(f"Modell konnte nicht geladen werden. Lade es von Hand nach {ziel}.")


def finde_videos(ordner: Path, nur: list[str] | None = None) -> list[Path]:
    videos = sorted(p for p in ordner.iterdir() if p.suffix.lower() in VIDEO_ENDUNGEN) if ordner.exists() else []
    if nur:
        videos = [p for p in videos if p.stem in nur]
    return videos


def _oeffnen(pfad: Path, ausgabe: Path):
    """Öffnet ein Video; klappt das nicht (z. B. iPhone-HEVC unter Windows), wird mit ffmpeg nach H.264 umgewandelt."""
    import cv2

    cap = cv2.VideoCapture(str(pfad))
    ok, _ = cap.read()
    if ok:
        cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
        return cap
    cap.release()
    if not shutil.which("ffmpeg"):
        raise RuntimeError(f"{pfad.name} lässt sich nicht öffnen. Am iPhone 'Kamera > Formate > Maximale "
                           "Kompatibilität' wählen oder ffmpeg installieren.")
    umgewandelt = ausgabe / f"{pfad.stem}_h264.mp4"
    print(f"  {pfad.name} wird mit ffmpeg umgewandelt …")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(pfad), "-c:v", "libx264", "-crf", "18",
                    "-an", str(umgewandelt)], check=True)
    return cv2.VideoCapture(str(umgewandelt))


def _zeichne(bild, punkte, verbindungen):
    import cv2

    h, w = bild.shape[:2]
    dicke = max(2, round(min(h, w) / 300))
    pix = [(int(p.x * w), int(p.y * h), (p.visibility or 0)) for p in punkte]
    for v in verbindungen:
        a, b = pix[v.start], pix[v.end]
        if a[2] > 0.3 and b[2] > 0.3:
            cv2.line(bild, a[:2], b[:2], (255, 255, 255), dicke + 2, cv2.LINE_AA)
            cv2.line(bild, a[:2], b[:2], (0, 200, 255), dicke, cv2.LINE_AA)
    for x, y, vis in pix:
        if vis > 0.3:
            cv2.circle(bild, (x, y), dicke + 2, (0, 0, 255), -1, cv2.LINE_AA)


def verfolge(video: Path, modell: Path, ausgabe: Path = AUSGABE) -> tuple[int, int]:
    """Trackt einen Clip. Gibt (Bilder mit Person, Bilder gesamt) zurück."""
    import cv2
    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision

    ausgabe.mkdir(parents=True, exist_ok=True)
    cap = _oeffnen(video, ausgabe)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    breite = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    hoehe = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    schreiber = None

    optionen = vision.PoseLandmarkerOptions(
        base_options=BaseOptions(model_asset_path=str(modell)),
        running_mode=vision.RunningMode.VIDEO,
        num_poses=1,
    )
    verbindungen = vision.PoseLandmarksConnections.POSE_LANDMARKS
    gefunden = gesamt = 0
    letzter_ms = -1
    with vision.PoseLandmarker.create_from_options(optionen) as landmarker, \
            open(ausgabe / f"{video.stem}_landmarks.csv", "w", newline="") as f:
        csv_out = csv.writer(f)
        csv_out.writerow(["frame", "time", "landmark", "x", "y", "visibility"])
        while True:
            ok, bild = cap.read()
            if not ok:
                break
            if schreiber is None:  # Größe erst am ersten Bild festlegen (Drehung schon angewendet)
                hoehe, breite = bild.shape[:2]
                schreiber = cv2.VideoWriter(str(ausgabe / f"{video.stem}_skelett.mp4"),
                                            cv2.VideoWriter_fourcc(*"mp4v"), fps, (breite, hoehe))
            zeit = gesamt / fps
            ms = max(int(round(zeit * 1000)), letzter_ms + 1)  # Zeitstempel müssen streng steigen
            letzter_ms = ms
            rgb = cv2.cvtColor(bild, cv2.COLOR_BGR2RGB)
            ergebnis = landmarker.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), ms)
            if ergebnis.pose_landmarks:
                gefunden += 1
                punkte = ergebnis.pose_landmarks[0]
                for nr, p in enumerate(punkte):
                    csv_out.writerow([gesamt, f"{zeit:.5f}", nr, f"{p.x:.5f}", f"{p.y:.5f}",
                                      f"{(p.visibility or 0):.3f}"])
                _zeichne(bild, punkte, verbindungen)
            schreiber.write(bild)
            gesamt += 1
    cap.release()
    if schreiber is not None:
        schreiber.release()
    (ausgabe / f"{video.stem}.meta.json").write_text(json.dumps(
        {"clip": video.stem, "datei": video.name, "fps": fps, "breite": breite, "hoehe": hoehe,
         "bilder": gesamt, "bilder_mit_person": gefunden}, indent=2))
    return gefunden, gesamt


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Körper-Tracking für Sprint-Clips")
    parser.add_argument("--ordner", type=Path, default=VIDEOS, help="Ordner mit den Clips")
    parser.add_argument("--ausgabe", type=Path, default=AUSGABE)
    parser.add_argument("--nur", nargs="+", help="nur diese Clips (Dateiname ohne Endung)")
    args = parser.parse_args(argv)

    videos = finde_videos(args.ordner, args.nur)
    if not videos:
        sys.exit(f"Keine Videos in {args.ordner} gefunden.")
    modell = hole_modell()
    for video in videos:
        gefunden, gesamt = verfolge(video, modell, args.ausgabe)
        anteil = gefunden / gesamt if gesamt else 0
        hinweis = "" if anteil >= 0.8 else "  <- wenig erkannt: näher filmen, ganzer Körper im Bild"
        print(f"{video.stem}: Person in {gefunden} von {gesamt} Bildern gefunden ({anteil:.0%}){hinweis}")
    print(f"Fertig. Ergebnisse in {args.ausgabe}")


if __name__ == "__main__":
    main()
