/**
 * Sagt der Mono-App, welche Felder im Journal je Tag ausgefüllt sind.
 * Gibt nie die Werte selbst heraus und ändert nichts in der Tabelle.
 *
 * Einrichten: Auf script.google.com ein neues Projekt anlegen, diesen Text einfügen, TABELLE und SCHLUESSEL eintragen.
 * „Bereitstellen“ > „Neue Bereitstellung“ > Typ „Web-App“, ausführen als „Ich“, Zugriff „Jeder“.
 * Link für Mono: die Web-App-URL (endet auf /exec) und dahinter ?k= mit dem Schlüssel.
 */
const TABELLE = 'HIER_TABELLEN_ID';
const SCHLUESSEL = 'HIER_SCHLUESSEL'; // mindestens 40 Zeichen aus 0-9 und a-f, wirkt wie ein Passwort
const BLATT = 'tägliches Arbeitsblatt';
// Spalten ab A = 0: B Datum, E Cardio, F Gym, G Gewicht, N Gedanken, U Kalorien
const FELDER = { essen: [20], training: [4, 5], gewicht: [6], gedanken: [13] };

function doGet(e) {
  if (SCHLUESSEL.length < 40 || !e || !e.parameter || e.parameter.k !== SCHLUESSEL) return antwort({ error: 'Kein Zugriff' });
  const mappe = SpreadsheetApp.openById(TABELLE);
  const blatt = mappe.getSheetByName(BLATT);
  if (!blatt) return antwort({ error: 'Journal nicht gefunden' });
  const tag = (d) => Utilities.formatDate(d, mappe.getSpreadsheetTimeZone(), 'yyyy-MM-dd');
  const heute = tag(new Date());
  const ab = tag(new Date(Date.now() - 14 * 86400000));
  const days = [];
  // Nur die letzten 14 Tage; jede Zeile zählt nur mit echtem Datum.
  blatt.getRange(1, 2, blatt.getLastRow(), 1).getValues().forEach(([datum], i) => {
    if (!(datum instanceof Date)) return;
    const d = tag(datum);
    if (d < ab || d > heute) return;
    const zeile = blatt.getRange(i + 1, 1, 1, 21).getDisplayValues()[0];
    days.push({ d, filled: Object.keys(FELDER).filter((k) => FELDER[k].some((s) => zeile[s].trim() !== '')) });
  });
  return antwort({ days });
}

function antwort(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
