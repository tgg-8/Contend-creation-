/**
 * Sagt der Mono-App, welche Felder im Journal je Tag ausgefüllt sind. Gibt nie die Werte selbst heraus und ändert nichts.
 *
 * Einrichten: In der Tabelle „Erweiterungen“ > „Apps Script“ öffnen, diesen Text einfügen und speichern.
 * „Bereitstellen“ > „Neue Bereitstellung“ > Typ „Web-App“, ausführen als „Ich“, Zugriff „Jeder“.
 * Danach oben die Funktion „link“ auswählen, „Ausführen“ tippen und den Link aus dem Protokoll in Mono einfügen.
 */
const BLATT = 'tägliches Arbeitsblatt';
// Spalten ab A = 0: B Datum, E Cardio, F Gym, G Gewicht, N Gedanken, U Kalorien
const FELDER = { essen: [20], training: [4, 5], gewicht: [6], gedanken: [13] };

function link() {
  const store = PropertiesService.getScriptProperties();
  if (!store.getProperty('key')) store.setProperty('key', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  const url = ScriptApp.getService().getUrl();
  console.log(url ? url.replace(/\/dev$/, '/exec') + '?k=' + store.getProperty('key') : 'Bitte zuerst als Web-App bereitstellen.');
}

function doGet(e) {
  const key = PropertiesService.getScriptProperties().getProperty('key');
  if (!key || !e || e.parameter.k !== key) return antwort({ error: 'Kein Zugriff' });
  const mappe = SpreadsheetApp.getActive();
  const zone = mappe.getSpreadsheetTimeZone();
  const tag = (d) => Utilities.formatDate(d, zone, 'yyyy-MM-dd');
  const blatt = mappe.getSheetByName(BLATT);
  const letzte = blatt.getLastRow();
  const daten = blatt.getRange(1, 2, letzte, 1).getValues();
  const heute = tag(new Date());
  // Nur die letzten 14 Tage; jede Zeile zählt nur mit echtem Datum.
  const ab = tag(new Date(Date.now() - 14 * 86400000));
  const days = [];
  daten.forEach(([datum], i) => {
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
