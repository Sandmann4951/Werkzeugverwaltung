# Werkzeug- & Messmittelverwaltung

Web-App für die Werkstatt: Werkzeuge und Messgeräte erfassen, ausleihen/zurückgeben, Kalibrierungen und DGUV-V3-Prüfungen im Blick behalten. Optimiert für ein Tablet in der Werkstatt, funktioniert auch am Smartphone und PC.

## Funktionen (Version 1)

- **Übersicht für die Werkstatt**: große Schaltflächen *Scannen / Ausleihen / Zurückgeben*, „Wer hat was?“ nach Monteur, fällige Prüfungen, überfällige Rückgaben, defekte Geräte
- **Geräte**: Inventar-Nr., Bezeichnung, Art (Messgerät / Werkzeug / Set), Kategorie, Hersteller, Typ, Seriennr., Kaufdatum, Preis, Stammplatz, Foto, Notizen
- **Prüfungen**: Kalibrierung und DGUV-Prüfung getrennt; Intervalle als Standard pro Kategorie, pro Gerät überschreibbar; Ampel (OK / bald fällig / überfällig); Prüfhistorie mit Prüfer, Ergebnis und **Anhängen** (Zertifikat/Protokoll als PDF oder Foto)
- **Ausleihe** mit Mitarbeiterliste, Baustelle/Projekt und geplantem Rückgabedatum; **Rückgabe** mit Zustand OK/defekt
- **Sperre**: Geräte mit überfälliger Prüfung oder Defekt können nicht ausgeliehen werden (abschaltbar)
- **Status**: verfügbar, unterwegs, defekt, in Reparatur, extern (Prüfung/Kalibrierung), ausgemustert – mit Verlauf
- **Sets / Koffer**: Teile einem Set zuordnen; Set ausleihen = Inhalt geht mit
- **Standorte**: Werkstatt, Fahrzeuge (Dauerausstattung), extern
- **QR-Etiketten** drucken (A4-Bögen 3×8 oder 4×12, Etikettendrucker 62×29 mm); Scannen per Tablet-/Handykamera öffnet direkt das Gerät
- **Prüfplan** mit Export (Excel/CSV) und Druck/PDF – z. B. als Liste für den DGUV-Prüfer oder Kalibrierdienst
- **Exporte**: Inventarliste, Ausleihhistorie (CSV für Excel)
- **Sicherung** herunterladen / einspielen (JSON inkl. Anhängen und Fotos)
- **Werkstatt-Modus**: kehrt nach X Minuten Inaktivität zur Übersicht zurück
- **Offline-fähig** (PWA): lässt sich auf Tablet/Handy „zum Startbildschirm hinzufügen“

## Wo liegen die Daten?

Aktuell **lokal im Browser** des jeweiligen Geräts (IndexedDB). Das heißt:

- Das Werkstatt-Tablet ist die „Hauptdatenbank“. Ein anderes Gerät sieht diese Daten nicht.
- Bitte regelmäßig unter *Stammdaten → Daten → Sicherung herunterladen* sichern (z. B. in OneDrive).
- Nicht im privaten/Inkognito-Modus verwenden, und Browserdaten der Seite nicht löschen.

Die Speicherschicht ist gekapselt (`js/db.js`), sodass später ein gemeinsamer Speicher angebunden werden kann – siehe Ausbaustufen.

## Starten

Es gibt keinen Build-Schritt – reine HTML/CSS/JavaScript-Dateien.

**Lokal am PC testen**

```bash
npm start            # startet http://localhost:8080
# oder: python3 -m http.server 8080
```

**Auf dem Tablet nutzen**

Kamera-Scan und Offline-Modus funktionieren nur über **HTTPS** (oder `localhost`). Einfachste Variante:

1. GitHub Pages aktivieren: *Settings → Pages → Branch `main` / root*. (Bei privaten Repos braucht GitHub Pages ein kostenpflichtiges GitHub-Konto – alternativ das Repo öffentlich machen; es enthält keine Firmendaten, die liegen nur auf dem Tablet.)
2. Die Pages-Adresse am Tablet in Chrome/Safari öffnen → *Zum Startbildschirm hinzufügen*.
3. Unter *Stammdaten* Kategorien mit Intervallen, Mitarbeiter und Standorte anlegen (oder zum Testen „Beispieldaten laden“).

> Nach Code-Änderungen in `sw.js` die `VERSION` erhöhen, damit Tablets das Update laden.

## Tests

```bash
npm test
```

Testet die Fachlogik (Fälligkeiten, Intervalle, Monatsenden, Sperren, Inventarnummern, CSV).

## Aufbau

```
index.html            Einstieg
css/app.css           Gestaltung inkl. Druck-Layouts (Etiketten, Prüfplan)
js/app.js             Router, Navigation, globale Aktionen, Werkstatt-Modus
js/store.js           Zustand + alle Aktionen (Ausleihe, Rückgabe, Prüfungen, Backup)
js/db.js              Speicherschicht (IndexedDB) – hier später Server/Cloud anbinden
js/model.js           Reine Fachlogik (testbar in Node)
js/scanner.js         QR-Scan (BarcodeDetector bzw. jsQR) und QR-Erzeugung
js/views/*.js         Ansichten (Übersicht, Geräte, Prüfplan, Etiketten, Stammdaten, Dialoge)
vendor/               qrcode-generator (MIT, Kazuhiko Arase), jsQR (Apache-2.0)
sw.js                 Service Worker (offline)
```

## Ausbaustufen (Ideen)

1. **Gemeinsame Datenbank**, damit alle Monteure per Smartphone sehen, was unterwegs ist – Optionen:
   - Microsoft 365: SharePoint-Listen über Microsoft Graph (Anmeldung mit Firmenkonto)
   - Supabase/Firebase (gehostete Datenbank mit Login)
   - Kleiner eigener Server (Node + SQLite) im Firmennetz
   Dafür wird in `js/db.js` ein zweiter Adapter mit denselben Methoden geschrieben.
2. **Erinnerungs-Mail** vor Fälligkeit (braucht Stufe 1)
3. Anmeldung / Rechte (z. B. nur Werkstattleitung darf Geräte anlegen und Prüfungen erfassen)
4. Reservierungen für geplante Baustellen
