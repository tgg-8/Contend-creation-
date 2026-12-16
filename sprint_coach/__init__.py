"""KI-Sprint-Coach: Sprints per Handyvideo und Körper-Tracking (MediaPipe) vermessen.

Ablauf (Details in sprint_coach/README.md):
    python -m sprint_coach.track      # Skelett-Videos + Landmark-CSVs
    python -m sprint_coach.measure    # messwerte.csv (in Torsolängen)
    python -m sprint_coach.compare --schwaecher sprint-a   # vergleich.png
"""

from pathlib import Path

ORDNER = Path(__file__).resolve().parent
VIDEOS = ORDNER / "videos"
AUSGABE = ORDNER / "ausgabe"
MODELLE = ORDNER / "modelle"
VIDEO_ENDUNGEN = {".mp4", ".mov", ".m4v", ".avi", ".mkv"}
