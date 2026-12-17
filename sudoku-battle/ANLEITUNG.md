# Sudoku Battle – Anleitung (ohne Programmierkenntnisse)

Du brauchst einen Computer (Windows, Mac oder Linux). Alles hier ist kostenlos.

---

## Teil A: Einmalig vorbereiten (ca. 10 Minuten)

1. **Node.js installieren**
   Geh auf <https://nodejs.org>, lade die Version mit „LTS“ herunter und installiere sie (immer „Weiter“).

2. **Projekt herunterladen**
   Auf GitHub im Repository auf den grünen Knopf **„Code“** → **„Download ZIP“**. Die ZIP-Datei entpacken.
   (Achte darauf, den Branch mit Sudoku Battle zu wählen, solange er noch nicht im Haupt-Branch ist.)

3. **Terminal im richtigen Ordner öffnen**
   - Windows: den Ordner `sudoku-battle` im Explorer öffnen, oben in die Adresszeile `cmd` tippen, Enter.
   - Mac: Programm „Terminal“ öffnen, `cd ` tippen (mit Leerzeichen), den Ordner `sudoku-battle` ins Fenster ziehen, Enter.

4. **Bausteine installieren** – im Terminal eingeben:
   ```
   npm install
   ```
   Das dauert 1–2 Minuten. Warnungen (gelber Text) sind normal.

---

## Teil B: Auf dem eigenen Computer ausprobieren

```
npm run dev
```
Dann im Browser <http://localhost:8787> öffnen. Mit einem zweiten Browserfenster (z. B. privates Fenster)
kannst du gegen dich selbst spielen. Beenden: im Terminal `Strg + C`.

**Mit Handy/iPad im selben WLAN testen:** statt `npm run dev` → `npm run dev:lan`.
Dann am Handy `http://<IP-deines-Computers>:8787` öffnen (die IP steht z. B. unter
Windows mit `ipconfig`, am Mac in Systemeinstellungen → WLAN → Details).
Hinweis: So läuft das Spiel, aber „Zum Homescreen hinzufügen“ funktioniert erst richtig nach dem Veröffentlichen (Teil C).

---

## Teil C: Veröffentlichen, damit ihr überall spielen könnt (kostenlos)

Die App läuft bei **Cloudflare** im Gratis-Plan. Es wird **keine Kreditkarte** verlangt; wird ein Gratis-Limit
überschritten, funktioniert das Spiel nur kurz nicht – es entstehen keine Kosten.

1. **Konto anlegen:** <https://dash.cloudflare.com/sign-up> – mit E-Mail und Passwort registrieren und die E-Mail bestätigen.
2. **Im Terminal anmelden** (im Ordner `sudoku-battle`):
   ```
   npx wrangler login
   ```
   Es öffnet sich der Browser → **„Allow“** klicken.
3. **Veröffentlichen:**
   ```
   npm run deploy
   ```
   Beim allerersten Mal fragt Cloudflare evtl. nach einem Namen für deine Subdomain (z. B. `lena-und-tom`).
   Am Ende steht eine Adresse wie **`https://sudoku-battle.lena-und-tom.workers.dev`** – das ist euer Spiel!
4. **Später Änderungen veröffentlichen:** einfach wieder `npm run deploy`.

> Aktuell veröffentlicht unter **https://sudoku-battle.sudoku-herzchen.workers.dev**.
> Falls `npm run deploy` beim Hochladen der Dateien mit „401 Unauthorized“ scheitert (passiert hinter manchen Proxys),
> nimm `npm run deploy:embedded` – das packt die App direkt in den Worker.

---

## Teil D: Auf den Homescreen legen

- **Android (Chrome):** Adresse öffnen → Menü (⋮) → **„Zum Startbildschirm hinzufügen“** bzw. **„App installieren“**.
- **iPad (Safari):** Adresse öffnen → Teilen-Symbol (Quadrat mit Pfeil) → **„Zum Home-Bildschirm“**.

---

## Teil E: Spielen

### Duell (zu zweit)
1. Einer tippt **„Duell erstellen“** und dann **„Link teilen“** (oder sagt den 4-stelligen Code).
2. Der andere öffnet den Link oder gibt den Code bei **„Beitreten“** ein.
3. Name, eigenes Monster und Monstername wählen.
4. **Fairness:** „Ausgeglichen“, „Leichter Vorteil“ oder „Großer Vorteil“ wählen und bei „Vorteil für“ die Person
   antippen, die Hilfe bekommt. Alles lässt sich danach noch einzeln anpassen. Beide tippen **„Bereit!“**.
   - Etwas besser → „Leichter Vorteil“. Deutlich besser → „Großer Vorteil“.
   - Wenn eine Partie zu kurz/lang ist: Lebenspunkte für beide erhöhen/senken.
5. Im Spiel: Feld antippen, Zahl antippen. **Notizen** schaltet den Notizmodus um.
   Richtige Zahl = Angriff + so viele Felder vor, wie die Zahl groß ist. Falsche Zahl = 3 Felder zurück.
6. Handy gesperrt oder Verbindung weg? Das Spiel **pausiert** und geht weiter, sobald ihr beide wieder da seid
   (einfach den Link/die App wieder öffnen).
7. Jedes Monster hat eine **Fähigkeit**: nach 6 richtigen Zahlen löst sie aus (die Punkte unter dem Monster zeigen,
   wie weit). Im Duell kämpfen beide Monster auf **demselben Level** – nur die Fähigkeit unterscheidet sich.
8. Dauert ein Kampf länger als 10 Minuten, beginnt die **Verlängerung**: Die Uhr wird rot und jeder Treffer
   wird pro Minute 20 % stärker.
9. Belohnung: Sieg **+2 Coins**, Niederlage **+1 Coin** (plus Erfahrung für das Monster).

### Abenteuer (allein)
- Auf der Startseite **„Abenteuer“** tippen. Ihr löst euer Sudoku, ein Gegner-Monster greift im Takt an.
- Die Gegner werden erzeugt und passen sich an: Wer oft gewinnt, bekommt schnellere Gegner, wer verliert, langsamere.
  Alle 10 Stufen kommt ein **Boss**.
- Sieg **+1 Coin**, Boss **+3 Coins**. „Pause“ hält den Kampf an.

### Gacha-Automat und Sammlung
- Eine Kapsel kostet **3 Coins**. Kapsel antippen → neues Monster! Doppelte geben Erfahrung.
- Seltenheiten: Häufig, Fein, Selten, Episch, Legendär (Drachi – am stärksten).
- Unter **„Meine Monster“**: Level (bis 30), Fähigkeit, Meilensteine, umbenennen und auswählen.
- **Wiederherstellungscode:** Ebenfalls unter „Meine Monster“. Aufschreiben! Damit holt ihr euren Fortschritt
  auf ein neues Gerät oder nach dem Löschen der Browserdaten zurück. Niemandem sonst geben.

---

## Teil F: Werte ändern (Balancing)

Alle Zahlen (Schaden, Heilung, Lebenspunkte, Voreinstellungen, Fähigkeiten, Coins, Gacha-Chancen, Level …) stehen in **einer** Datei:
`shared/src/balance.ts`. Mit einem Texteditor öffnen, Zahl ändern, speichern. Danach:
```
npm test        (prüft, ob alles noch stimmt)
npm run sim     (zeigt Spieldauer und Siegchancen)
npm run deploy  (veröffentlichen; klappt das Hochladen nicht: npm run deploy:embedded)
```

---

## Hilfe bei Problemen

| Problem | Lösung |
|---|---|
| `npm` wird nicht gefunden | Node.js (Teil A1) installieren und Terminal neu öffnen. |
| „Dieser Raum ist schon voll.“ | Es sind schon zwei Geräte drin. Neuen Raum erstellen. |
| „Diesen Raum gibt es nicht (mehr).“ | Code vertippt? Sonst neuen Raum erstellen. |
| Kein Ton auf dem iPad | Stummschalter/Lautstärke prüfen und einmal auf den Bildschirm tippen; in der App „Ton an“. |
| Nach dem Veröffentlichen alte Version sichtbar | Seite neu laden (oder App schließen und neu öffnen). |
