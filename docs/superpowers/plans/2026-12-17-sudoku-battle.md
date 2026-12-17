# Sudoku Battle Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Zwei-Spieler-Live-Sudoku-Battle als PWA, kostenlos auf Cloudflare betreibbar.
**Architecture:** Reine, deterministische Spiellogik in `shared/` (Zeit als Parameter). `server/RoomCore` kapselt Raum-Ablauf ohne Cloudflare-Abhängigkeit; `RoomDO` ist dünner Kleber (WebSocket-Hibernation, Storage, Alarme). Svelte-Client zeigt nur, was der Server schickt.
**Tech Stack:** TypeScript, Svelte 5, Vite, Cloudflare Workers + Durable Objects (SQLite), Vitest, Playwright, tsx.
**Spec:** docs/superpowers/specs/2026-12-17-sudoku-battle-design.md

## Global Constraints
- Alle UI-Texte deutsch. Keine fremden Grafiken/Figuren. Sounds abschaltbar.
- Lösung verlässt nie den Server. Server entscheidet Richtigkeit, Schaden, Bewegung, Sieg.
- Pro Server-Anfrage < 10 ms CPU (Gratis-Plan) → kein Generieren zur Laufzeit, nur Pool + Transformation.
- Alle Balancing-Werte in `shared/src/balance.ts`; Tierwerte in `shared/src/animals.ts`.
- Keine Zugangsdaten im Code.

## Review Focus
- Doppelte/zu schnelle Eingabe auf dieselbe Zelle → zweite wird ignoriert, kein doppelter Angriff (engine test).
- Eingabe auf vorgegebene oder schon gelöste Zelle → ignoriert (engine test).
- Dritter Browser öffnet Link → „Raum ist voll“, Spielstand unverändert (RoomCore test).
- Reload / Tab im Hintergrund während Gift → Spiel pausiert, Gift tickt nicht weiter (RoomCore test).
- Revanche, während der andere den Siegerbildschirm noch sieht → beide landen in der Lobby mit alten Einstellungen (RoomCore test).

---

### Task 1: Sudoku-Kern + Puzzle-Pool
Files: `shared/src/rng.ts`, `shared/src/sudoku.ts`, `shared/scripts/gen-puzzles.ts`, `shared/src/puzzles.json`, `shared/test/sudoku.test.ts`
Produces: `solve(grid)`, `countSolutions(grid, limit)`, `generatePuzzle(difficulty, rng)`, `transformPuzzle(p, rng)`, `pickPuzzle(difficulty, rng)`; `Difficulty = 'leicht'|'mittel'|'schwer'|'experte'`.
Tests: generiertes Rätsel hat genau 1 Lösung; Hinweisanzahl im Bereich aus balance; transformiertes Rätsel bleibt gültig + eindeutig; alle Pool-Rätsel eindeutig.

### Task 2: Spiel-Engine
Files: `shared/src/balance.ts`, `shared/src/animals.ts`, `shared/src/engine.ts`, `shared/src/view.ts`, `shared/test/engine.test.ts`
Produces: `createGame(setup, rng)`, `placeNumber(g, p, cell, value)`, `useHint(g, p)`, `advanceTime(g, ms)`, `viewFor(g, p)`; Events-Liste für Animationen.
Tests: richtige Zahl → Schaden + Vorrücken um Zahlwert + Feldeffekt; falsche Zahl → nicht eingetragen, −3 ohne Effekt, Rundenfortschritt −3; Rundenbonus bei 30 Netto-Feldern; Gift tickt nur über advanceTime; Schild/Doppelt/Schwächung; Sudoku gelöst → Finale + neues Rätsel; HP 0 → Sieg; view enthält keine Lösung.

### Task 3: Raum-Server
Files: `server/src/roomCore.ts`, `server/src/room.ts`, `server/src/index.ts`, `server/test/roomCore.test.ts`, `wrangler.jsonc`
Tests: Beitritt/Token/Sitzplatz, voll, Lobby-Einstellungen + Bereit, Start, Disconnect → Pause, Reconnect → weiter ohne Verlust, Revanche, Zustand aus Storage wiederherstellbar.

### Task 4: Balancing-Simulation
Files: `sim/simulate.ts`. Bot-Modelle (Sekunden/Zahl, Fehlerquote je Schwierigkeit). Ziel: Median 10–15 Min., Fairness-Stufen heben Siegquote des Schwächeren spürbar.

### Task 5: Oberfläche + PWA
Files: `web/` (Svelte), eigene SVG-Tiere, WebAudio-Sounds, Manifest + Service Worker.

### Task 6: E2E + Anleitung
Files: `e2e/battle.spec.ts`, `ANLEITUNG.md`. Zwei Kontexte (Pixel-Größe, iPad-Größe), falsche Zahl, Abbruch, Sieg (Test-Hook nur im Dev-Modus für schnelleren Sieg).
