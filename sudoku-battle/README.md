# Sudoku Battle 💕

Zwei Personen lösen live je ein eigenes Sudoku; jede richtige Zahl lässt das eigene Monster angreifen
und rückt es auf einem Rundkurs mit Spezialfeldern vor. Dazu: Fähigkeiten, Level 1–30, Coins, Gacha-Automat
und ein Abenteuer-Modus gegen erzeugte, mitwachsende Gegner. **Anleitung für Nicht-Programmierer: [ANLEITUNG.md](ANLEITUNG.md).**

## Stack und warum
| Teil | Wahl | Grund |
|---|---|---|
| Sprache | TypeScript überall | Spielregeln existieren nur einmal (`shared/`) und laufen auf Server und in der Simulation. |
| App | Svelte 5 + Vite, PWA | Klein (≈35 kB gzip), schnell auf Handys, eingebaute Animationen, wenig Code. |
| Server | Cloudflare Workers + 1 Durable Object pro Raum | Live-WebSockets, Spielstand dauerhaft gespeichert (übersteht Abbrüche), Seite und Server bei einem Anbieter, Gratis-Plan ohne Kostenrisiko. |
| Tests | Vitest, Playwright | Logik-/Servertests ohne Cloudflare; echte Zwei-Geräte-Partie im Browser. |

Gratis-Limits (geprüft 17.12.2026 in der offiziellen Cloudflare-Doku): Workers 100 000 Anfragen/Tag, 10 ms CPU pro Anfrage,
statische Dateien frei; Durable Objects 100 000 Anfragen/Tag (WebSocket-Nachrichten zählen 20:1), 13 000 GB-s/Tag,
SQLite 5 Mio. gelesene / 100 000 geschriebene Zeilen pro Tag, 5 GB. Eine Partie braucht grob ein paar hundert davon.
Wegen der 10 ms CPU werden Sudokus **vorab** erzeugt (`npm run gen-puzzles`) und auf dem Server nur neu gemischt.

## Aufbau
```
shared/src/
  balance.ts    ALLE Balancing-Werte
  monsters.ts   9 Monster, Seltenheit, Fähigkeiten (Name + Text)
  progress.ts   Profil, Level/EP, Gacha, Belohnungen, Abenteuer-Gegner (rein, testbar)
  engine.ts     Spielregeln (rein, deterministisch, Zeit nur über advanceTime)
  sudoku.ts     Löser, Generator, Transformation, Pool-Auswahl (nur Server)
  grid.ts       Raster-Helfer ohne Pool (darf ins Gerät)
  settings.ts   Fairness-Einstellungen + Voreinstellungen
  view.ts       Was ein Gerät sehen darf (nie die Lösung)
  protocol.ts   Nachrichten Gerät ↔ Server
server/src/
  roomCore.ts   Raum-Ablauf (Lobby, Start, Pause, Revanche) – ohne Cloudflare testbar
  room.ts       Durable Object: WebSockets (Hibernation), Speicher, Wecker für Gift/Herzschlag
  profileCore.ts Profil + Abenteuer-Kampf (Bot-Gegner) – ohne Cloudflare testbar
  profile.ts    Durable Object pro Profil (Code = Geheimnis, keine Registrierung)
  index.ts      Worker: Raum anlegen, WebSocket weiterleiten, App ausliefern
web/            Svelte-App (eigene SVG-Monster, WebAudio-Sounds)
sim/            Bot-Simulation fürs Balancing (Ergebnis: BALANCING.md)
e2e/            Playwright: ganze Partie Handy + iPad, Abenteuer + Gacha
```

## Befehle
`npm test` · `npm run test:e2e` · `npm run check` · `npm run sim` · `npm run dev` · `npm run deploy`

## Sicherheit / Fairness
- Server entscheidet über Richtigkeit, Schaden, Bewegung, Sieg; Lösung wird nie verschickt (Test prüft auch das App-Bundle).
- Eingaben werden begrenzt und bereinigt; dritte Geräte werden abgewiesen; Wiederverbinden per zufälligem Token.
- Coins, Level und Besitz von Monstern entscheidet nur der Server (Profil-Durable-Object); Duell-Belohnung wird
  einmal pro Partie gebucht und nur bei zwei verschiedenen Profilen.
- Keine Zugangsdaten im Code (Anmeldung bei Cloudflare über `wrangler login`).
