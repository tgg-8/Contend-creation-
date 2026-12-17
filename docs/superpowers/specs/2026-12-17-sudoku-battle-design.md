# Sudoku Battle – Design (Version 1)

## Zweck
Persönliches Geschenk für ein Paar: zwei Spieler lösen live je ein eigenes Sudoku, ihre Tiere kämpfen.
Erfolg: eine ganze Partie (10–15 Min.) über einen Link auf zwei Geräten, kostenlos betrieben.
Nicht-Ziele V1: Advancing-Modus, Accounts, mehr als 2 Spieler.

## Ansätze
- **Gewählt: Cloudflare Workers + Durable Object pro Raum (WebSocket, SQLite-Speicher), Svelte+Vite-PWA, TypeScript überall.**
  Ein Anbieter für Seite und Server, Gratis-Plan ohne Kosten-Risiko, Spielstand überlebt Verbindungsabbruch.
- Render/Railway Node-Server: Kaltstart, Zustand im Speicher geht beim Einschlafen verloren.
- Firebase/Supabase: Server-Autorität nur über Cloud Functions/Edge Functions umständlicher.

## Festlegungen (vom Nutzer bestätigt)
- Server entscheidet alles; Lösung bleibt auf dem Server.
- Pfad 30 Felder; Rückschritt (−3) mindert Rundenfortschritt; Hinweis = keine Aktion.
- Gift in Echtzeit, pausiert mit dem Spiel. Disconnect → Pause, Wiederverbinden per Token im localStorage.
- Gratis-Plan: 10 ms CPU pro Anfrage → Rätsel werden vorab erzeugt (Pool), Server transformiert sie (Ziffern-Permutation, Zeilen/Spalten in Bändern, Bänder, Transponieren).
- Balancing zentral in `shared/src/balance.ts`; Tierwerte getrennt in `shared/src/animals.ts`.
- Eigene SVG-Tiere, WebAudio-Sounds, alle Texte deutsch.

## Struktur
sudoku-battle/
  shared/   Spiellogik (rein, deterministisch über Zeit-Parameter), Sudoku, Balancing, Tiere, Protokoll
  server/   Worker + RoomDO
  web/      Svelte-PWA
  sim/      Bot-Simulation
  e2e/      Playwright-Test
