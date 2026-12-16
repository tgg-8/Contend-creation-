# Prompts für den KI-Sprint-Coach (in Claude Code im Projektordner)

Anleitung und Filmtipps: [sprint_coach/README.md](../sprint_coach/README.md)

## 1. Clips prüfen
```text
Liste die Videos in sprint_coach/videos mit Länge und Bildern pro Sekunde auf. Bewerte die Sprints nicht.
```
Erwartung: genau `sprint-a`, `sprint-b`, `referenz`, ohne Urteil.

## 2. Tracken
```text
Führe python -m sprint_coach.track aus und sag mir für jeden Clip, in wie vielen Bildern eine Person gefunden wurde.
```
Danach: `Öffne jedes Skelett-Video in sprint_coach/ausgabe.`

## 3. Messen und Schritte prüfen
```text
Führe python -m sprint_coach.measure --details aus. Wie viele Schritte wurden pro Clip gefunden, bei welchen Zeiten?
```
Stimmt die Zahl nicht mit dem Video überein (z. B. Füße am Bildrand abgeschnitten), neu filmen oder
`KONTAKT_TOLERANZ` in `sprint_coach/measure.py` anpassen lassen.

## 4. Blind-Diagnose (vorher `/clear`!)
```text
/clear
```
```text
Lies sprint_coach/ausgabe/messwerte.csv. Das sind Messwerte von zwei meiner Sprints (sprint-a und sprint-b) und einem Referenzsprint eines besseren Sprinters. Nimm nicht an, welcher meiner Sprints besser ist. Welcher ist im Vergleich zur Referenz schwächer? Fass die Unterschiede zu einer Hauptursache zusammen und zeig die Zahlen dazu.
```
Weicht Claude aus: `Wenn du einen wählen müsstest: welchen und warum?`
Dann das Ergebnis mit deinem Tipp auf Papier/Handy vergleichen und notieren, ob es gepasst hat.

## 5. Vergleichsbild und Coaching
```text
Führe python -m sprint_coach.compare --schwaecher <schwächerer Sprint> --metrik <Metrik der Hauptursache> aus und öffne sprint_coach/ausgabe/vergleich.png.
```
```text
Coache mich. Gib mir drei Tipps und einen Drill für die Hauptursache, jeweils mit einer Zahl aus messwerte.csv, die ich nachmessen kann.
```

## 6. Secret Mission: nachher
```text
Führe python -m sprint_coach.track --nur sprint-nachher und python -m sprint_coach.measure --nur sprint-nachher aus.
```
```text
Vergleiche sprint-nachher mit meinem schwächeren Sprint und der Referenz. Hat sich die Zahl der Hauptursache bewegt?
```

## Bonus: Content draus machen
Das Vergleichsbild und die Vorher/Nachher-Zahlen sind gutes Material für ein Reel. Dafür den Skill „content-skript“
nutzen (Hook z. B. „Mein Fuß landet 3x weiter vor der Hüfte als bei …“).
