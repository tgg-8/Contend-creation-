# KI-Sprint-Coach

Nach dem NextWork-Projekt „Build an AI Coach for Your Swing“, umgebaut auf **Sprinten**.
Du filmst zwei eigene Sprints und eine Referenz. MediaPipe macht daraus Skelette, das Skript misst Schritt für Schritt,
Claude sucht **blind** (ohne deinen Tipp) den schwächeren Sprint und die Hauptursache, und am Ende steht ein
Vergleichsbild plus drei messbare Tipps und ein Drill.

Was gemessen wird (Strecken in **Torsolängen**, damit der Abstand zum Handy egal ist):

| Messwert | Bedeutung |
|---|---|
| `kontaktzeit_s` | wie lange der Fuß am Boden ist |
| `flugzeit_s` | Zeit in der Luft bis zum nächsten Aufsetzen |
| `schrittfrequenz_hz` | Schritte pro Sekunde |
| `schrittlaenge_torso` | Weg zwischen zwei Aufsetzpunkten (nur wenn du durchs Bild läufst) |
| `aufsetzen_vor_huefte_torso` | wie weit vor der Hüfte der Fuß landet (groß = Bremsen, „Overstriding“) |
| `kniewinkel_aufsetzen_grad` | Kniewinkel beim Aufsetzen (180 = gestreckt) |
| `kniehub_grad` | höchster Oberschenkelwinkel nach vorn (90 = waagerecht) |
| `rumpfneigung_grad` | Vorlage des Oberkörpers am Boden (0 = aufrecht) |
| `hueft_tempo_torso_s` | Tempo der Hüfte nach vorn |

## 1. Einrichten (einmalig)

```bash
pip install -r sprint_coach/requirements.txt
```
Das Pose-Modell (ca. 9 MB) lädt `track.py` beim ersten Start selbst nach `sprint_coach/modelle/`.

## 2. Filmen

- Handy auf **Hüfthöhe**, **seitlich** zur Laufrichtung, **nicht bewegen** (Stativ, Flasche, Tasche).
- Abstand so, dass mehrere Schritte **komplett** im Bild sind, Füße immer sichtbar.
- **Zeitlupe (120 oder 240 fps)**. Ein Bodenkontakt im Sprint dauert nur ~0,1 s, bei 60 fps sind das 6 Bilder.
- iPhone: Einstellungen > Kamera > Formate > **Maximale Kompatibilität**.
- Drei Clips, alle aus derselben Position:
  - `sprint-a`: deine erste Variante (z. B. fliegender Sprint),
  - `sprint-b`: deine zweite Variante (z. B. müde am Ende der Einheit, oder andere Technik),
  - `referenz`: ein besserer Sprinter, der einverstanden ist (oder dein bester Lauf).
- Nur dich filmen oder Leute, die zugestimmt haben.
- Clips nach `sprint_coach/videos/` kopieren und so umbenennen: `sprint-a.mov`, `sprint-b.mov`, `referenz.mov`
  (Endung bleibt, wie sie ist).
- **Dein Tipp**, welcher Sprint schwächer ist und warum: auf Papier oder ins Handy, **nicht** in den Projektordner.

## 3. Tracken und messen

```bash
python -m sprint_coach.track               # Skelett-Videos + Landmarks in sprint_coach/ausgabe/
python -m sprint_coach.measure --details    # messwerte.csv + jeder erkannte Schritt mit Bild/Zeit
```
Prüfe: Folgt das Skelett in `ausgabe/*_skelett.mp4` dem Körper? Passt die Zahl der Schritte zu dem, was im Clip zu sehen ist?

## 4. Blind-Diagnose, Vergleich, Coaching

Die Prompts für Claude Code stehen in [`aufgaben/sprint-coach.md`](../aufgaben/sprint-coach.md).
Kurz: `/clear`, dann nur `messwerte.csv` lesen lassen, einen schwächeren Sprint + eine Hauptursache mit Zahlen verlangen,
danach mit deinem Tipp vergleichen.

```bash
python -m sprint_coach.compare --schwaecher sprint-b                    # größter Unterschied
python -m sprint_coach.compare --schwaecher sprint-b --metrik aufsetzen_vor_huefte_torso   # Hauptursache vorgeben
```
Ergebnis: `sprint_coach/ausgabe/vergleich.png`.

## 5. Secret Mission: nachher messen

Drill eine Weile trainieren, dann mit **gleichem Aufbau** `sprint-nachher` filmen und in `videos/` legen:
```bash
python -m sprint_coach.track --nur sprint-nachher
python -m sprint_coach.measure --nur sprint-nachher    # hängt die Zeile an messwerte.csv an
```
Dann Claude fragen, ob sich die Zahl der Hauptursache Richtung Referenz bewegt hat.

Die Tipps sind Trainingsideen, keine medizinische Beratung.

## Grenzen

- Nur eine Person im Bild. Läuft jemand durchs Bild, kann das Tracking springen.
- Laufband oder auf der Stelle: Schrittlänge und Hüft-Tempo fehlen (das Bild zeigt dann keine Vorwärtsbewegung).
- Unter 100 fps ist die Kontaktzeit grob, das Skript sagt dann Bescheid.
- Tests der Messlogik: `python -m unittest tests.test_sprint`
