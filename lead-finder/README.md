# Lead Finder (Mac-App für Ben)

Findet B2B-Leads in den USA und übergibt sie mit Tags an eine E-Mail-Sequenz in GoHighLevel.
Läuft lokal, Oberfläche auf Englisch. Anleitung für Ben: [SETUP_GUIDE.md](SETUP_GUIDE.md).

## Entscheidungen (Stand 14.12.2026)

| Frage | Ergebnis | Quelle |
|---|---|---|
| Google Places als Quelle? | **Nein.** Laut Abschnitt 3.2.3(a) ist verboten: *"copy and save business names, addresses"* und *"export, extract … for use outside the Services"*. Dauerhaft speichern darf man nur die `place_id`. | [Maps Platform Terms](https://cloud.google.com/maps-platform/terms), [Service Specific Terms](https://cloud.google.com/maps-platform/terms/maps-service-terms) |
| Stattdessen | OpenStreetMap über Nominatim und Overpass. Speichern und Weiterverwenden ist mit Quellenangabe erlaubt (ODbL). Alternativ eine eigene CSV-Liste. | [OSM Copyright](https://www.openstreetmap.org/copyright) |
| Kalte Mails über LC Email? | Nicht ausdrücklich verboten, aber „generally not recommended“. Bedingungen: eigener Sub-Account, eigene Domain, E-Mails vorher prüfen, langsam steigern. Die AGB selbst konnte ich nicht abrufen. | [Email Sending Guide](https://help.gohighlevel.com/support/solutions/articles/155000001021-email-sending-guide-email-best-practices-email-warm-up) |
| API: Kontakte, Tags, Workflow | Möglich: `POST /contacts/upsert`, `POST /contacts/{id}/tags`, `POST /contacts/{id}/workflow/{workflowId}` | [Add Contact to Workflow](https://marketplace.gohighlevel.com/docs/ghl/contacts/add-contact-to-workflow.md) |

## Kosten bei 500 Mails pro Tag (geschätzt)

- **Firmendaten:** OpenStreetMap kostet nichts.
- **Domain:** etwa 10–20 $ im Jahr.
- **Versand:** LC Email nach dem Tarif des Kontos, nicht geprüft.

## Technik

- Nur Python-Standardbibliothek plus `certifi`. Ein lokaler Server auf `127.0.0.1:8765` mit Zugriffsschutz per Token; die Oberfläche ist `leadfinder/static/index.html`.
- Einstellungen und Datenbank liegen in `~/Library/Application Support/Lead Finder/`. Die Einstellungsdatei ist nur für Ben lesbar (Dateirechte 600).
- **Mac-Build:** GitHub Actions (`.github/workflows/lead-finder-mac.yml`) baut mit PyInstaller die `.app` und legt sie als Artefakt „Lead-Finder-Mac“ ab.
- **Tests:** `python3 -m unittest tests.test_leadfinder` läuft mit erfundenen Daten. OpenStreetMap, Firmenwebsites und GoHighLevel werden dabei lokal simuliert.

## Wie viele Leads realistisch sind (Live-Test im Mac-Build, 14.12.2026)

| Stadt | Firmen mit Website in OpenStreetMap (25 km) | mit veröffentlichter E-Mail |
|---|---|---|
| Fairhope, AL | 2 | 0 |
| Gilbert, AZ | 5 | 3 |
| Katy, TX | Server ausgelastet (502), kein Ergebnis | – |

In OpenStreetMap stehen pro Kleinstadt nur wenige Patio-Firmen. Für 500 Mails pro Tag reicht das allein nicht. Für mehr Menge lädt Ben eine lizenzierte Firmenliste (CSV mit Name, Website, Stadt) über „Use my own company list“. Die App sucht dann die E-Mail auf der Website und übernimmt den Rest. Der Anbieter der Liste muss Speichern und Nutzung für Outreach erlauben.
