# Monsterchen, Gacha, Level und Abenteuer – Design

Stand: 2026-12-17, vom Nutzer freigegeben („Passt“).

## Ziel
Die Tiere werden zu eigenen, selbst gezeichneten Monsterchen. Für Kämpfe gibt es Coins
und Erfahrung, mit Coins zieht man im Gacha-Automaten neue Monster. Monster leveln,
schalten Fähigkeiten und Boni frei. Neu ist der Solo-Modus „Abenteuer“ mit erzeugten,
sich anpassenden Gegnern.

## Entscheidungen
- 9 Monster, 5 Seltenheiten (Häufig, Fein, Selten, Episch, Legendär). Start: die 3 häufigen.
  Drachi (legendär) ist am stärksten.
- Jedes Monster hat eine Fähigkeit, die nach N richtigen Zahlen auslöst.
  Level 1–30; Meilensteine alle 5 Level (Fähigkeit stärker / öfter / Werte).
- **Duell bleibt fair:** Beide Monster kämpfen dort mit festem Duell-Level und ohne
  Seltenheits-Vorteil; nur die Fähigkeit (Art) unterscheidet sich. Fairness-Stufen bleiben.
- **Abenteuer:** Level und Seltenheit zählen voll. Gegner werden erzeugt (Art, Farbe, Name,
  Level, Boss alle 10 Stufen). Sie handeln in einem Takt, der sich an das gemessene Lösetempo
  und an Siege/Niederlagen anpasst.
- Coins: Duell-Sieg 2, Niederlage 1; Abenteuer-Sieg 1, Boss 3. Ziehen kostet 3.
  Doppelte Monster geben Erfahrung für dieses Monster.
- Profil ohne Registrierung: zufälliger Code = Wiederherstellungscode, gespeichert im
  Durable Object `Profile`. Server entscheidet Coins, EP, Ziehungen, Kämpfe.
- Alle Zahlen in `shared/src/balance.ts`.

## Bausteine
- `shared/src/monsters.ts` – Monster, Seltenheit, Fähigkeit.
- `shared/src/progress.ts` – Profil, EP/Level, Werte, Fähigkeitsstärke, Gacha, Gegner-Erzeugung,
  Anpassung (rein, testbar).
- `shared/src/engine.ts` – Fähigkeiten (Ladung, Auslösen), Bot-Gegner im Takt.
- `server/src/profileCore.ts` + `profile.ts` – Profil-API und Abenteuer-Kampf.
- `server/src/room.ts` – prüft Monster-Besitz, verteilt Belohnungen nach dem Duell.
- Web: Monster-Zeichnungen mit Stimmungen, Sammlung, Automat, Abenteuer-Seite, Belohnungen.
