# Mono – schlichter Schwarz-Weiß-Launcher

Eigener Android-Startbildschirm für das Pixel 9 Pro (Kotlin + Jetpack Compose, Android 13+).

## Bedienung

| Geste | Wirkung |
|---|---|
| Nach rechts wischen | App-Liste mit Suche |
| Nach links wischen oder „Heute“ antippen | Heute-Seite: Checkliste, Ernährung (Yazio), WHOOP, nächster Wettkampf, ganz unten der Check-in |
| „Journal: 2 offen“ oben rechts antippen | direkt zum Check-in |
| Aufnahme im Check-in lange drücken | Aufnahme löschen |
| Punkt der Checkliste antippen | abhaken (jeden Tag wieder leer) |
| Punkt auf der Heute-Seite lange drücken | Punkt entfernen |
| Lange auf freie Fläche drücken | Einstellungen |
| Favorit antippen / lange drücken | App öffnen / Favorit neu belegen |
| Bildschirmzeit antippen | Digital Wellbeing öffnen |
| Termin antippen | Termin im Kalender öffnen |
| App in der Liste lange drücken | App-Info (z. B. deinstallieren) |
| Zurück / Home-Geste | zurück zum Startbildschirm |

## Heute-Seite verbinden

Privaten Status-Link der WHOOP-Brücke kopieren, dann Einstellungen → „WHOOP und Wettkämpfe“ antippen.
Der Link wirkt wie ein Passwort. Er liegt nur auf dem Handy und gehört nie in dieses Repository.
Die Checkliste liegt auf dem Handy und wird über die private Brücke mit dem Web-Dashboard abgeglichen. Ohne Netz werden Änderungen gemerkt und später nachgereicht.

## Bauen

```bash
cd launcher
./gradlew assembleDebug          # APK: app/build/outputs/apk/debug/app-debug.apk
./gradlew testDebugUnitTest      # Logik-Tests
```

Oder den Ordner `launcher/` in Android Studio öffnen und auf ▶ drücken.

## Datenschutz

Alles bleibt auf dem Gerät. Ins Internet gehen nur:
- die Wetteranfrage an `api.open-meteo.com` (auf ~1 km gerundete Koordinaten),
- falls verbunden: der Abruf von WHOOP- und Yazio-Werten und Wettkämpfen über deine private Brücke,
- falls verbunden: die Frage an dein Journal-Skript (`journal-skript.gs`), welche Felder ausgefüllt sind,
- Suchanfragen, die du selbst antippst (Google, YouTube, Maps, Play Store).

## Ehrliche Grenzen

- **Bildschirmzeit:** berechnet aus den offiziellen Nutzungsereignissen (`UsageStatsManager`).
  Digital Wellbeing nutzt eigene, nicht veröffentlichte Regeln. Abweichungen von einigen Minuten sind möglich.
- **Digital-Wellbeing-Übersicht:** Es gibt keinen offiziellen Intent. Die App öffnet die
  Digital-Wellbeing-Hauptseite über einen inoffiziellen Klassennamen
  (`com.google.android.apps.wellbeing.settings.TopLevelSettingsActivity`). Klappt das nicht,
  öffnet sie Digital Wellbeing über dessen App-Symbol (falls eingeblendet) und sonst die Android-Einstellungen.
- **Google Fotos:** Es gibt keinen öffentlichen Such-Intent. Der Suchbegriff wird in die
  Zwischenablage kopiert und Google Fotos geöffnet. Du fügst ihn dort selbst ein.
- **YouTube-Suche** nutzt `ACTION_SEARCH` an die YouTube-App (verbreitet, aber nicht offiziell
  dokumentiert). Funktioniert das nicht, öffnet sich die YouTube-Suchseite als Link.
- **App-Verknüpfungen (Shortcuts)** liefert Android nur an den aktuellen Standard-Launcher.
- Arbeitsprofil und „Privater Bereich“ werden nicht angezeigt.
