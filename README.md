# MechCommand – BattleTech Mobile Combat Tracker, Hangar & MechLab (PWA)

Eine **Touch-First Progressive Web App (PWA)** für **Android (Pixel 6 & Lenovo Tablet)**, **Apple (iPad / iPhone)** und Desktop – optimiert für Classic BattleTech am Spieltisch.

## Features
- **Touch-First Multi-Mech Combat Tracker:** Mehrere Mechs gleichzeitig offen, große klickbare Trefferzonen (Front/Rückseite), Daumen-Schadenspad (`-1/-2/-5/-10/-15/-20` + Undo), automatische Armor → Internal Structure → Inward-Transfer-Kaskade, Crit-Warnungen, vollständige Crit-Tabellen (inkl. Multi-Slot-Verknüpfung, Engine/Gyro/Sensor/Actuator-Automatik), Munition & CASE, Pilotenschaden (`3+/5+/7+/10+/11+/TOT`), Heat Management (0–30 Heat Scale + End-Phase Commit) und Tablet-Split-View.
- **MegaMek / MekBay Katalog (4.105 BattleMechs):** Gebaut direkt aus [`MegaMek/mm-data`](https://github.com/MegaMek/mm-data) – 100 % offline-fähig in 26 schnellen Chunks.
- **Physischer Miniaturen-Hangar & 1v1-Matchmaker:** Eigene Miniaturen einzeln oder über **34 Catalyst Game Labs ForcePack-Vorlagen** erfassen → der Matchmaker erstellt disjunkte, BV2-ausgewogene 1v1-Lanzen/Sterne mit automatischer Varianten- und Piloten-Skill-Wahl (inkl. Lock-Funktion & Varianten-Dropdown).
- **Android ↔ iPad Live-Sharing:**
  - **Sofort-Share per QR-Code / Link** (ohne Server/Account, komprimiert im URL-Hash).
  - **Firebase Live-Gefechtsraum (`BT-XXXX`)** für Echtzeit-Sync zwischen Android & iPad inkl. Team-Auswahl und optionalem Verbergen gegnerischer Interna.
- **Custom-Mech-Lab (BV2) & `.mtf` / `.mul` Kompatibilität:** Eigene Mechs (20–100t, IntroTech & Standard IS/Clan) mit Echtzeit-BV2-Berechnung bauen, als `.mtf` (MegaMekLab/MekBay) exportieren und komplette Lanzen als `.mul` (MekBay/MegaMek) importieren/exportieren.

## Lokal starten
```powershell
npm install
npm run dev
```

## Tests & Produktions-Build
```powershell
npm test
npm run build
```

## MegaMek-Katalog aktualisieren
```powershell
npm run build:catalog
```

## GitHub Pages Deployment
1. Neues GitHub-Repository anlegen und dieses Projekt auf `main` pushen.
2. In den Repository-Einstellungen unter **Pages → Source** auf **GitHub Actions** umstellen.
3. Der Workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) testet, baut und veröffentlicht die PWA automatisch.

## Optional: Firebase Live-Gefechtsraum einrichten (kostenloser Spark-Plan)
1. Kostenloses Projekt auf [console.firebase.google.com](https://console.firebase.google.com) anlegen.
2. **Firestore Database** aktivieren (und optional **Authentication → Anonymous** einschalten).
3. In der App auf **Teilen → Live-Raum → Firebase einrichten** klicken und die Web-App-Config einfügen (oder als `VITE_FIREBASE_*` GitHub-Secrets hinterlegen).

## Lizenz & Hinweis
BattleMech-Daten stammen aus **MegaMek Data (`mm-data`)** unter **CC BY-NC-SA 4.0** (nur für nicht-kommerzielle Fan-Nutzung). BattleTech, MechWarrior und 'Mech sind Marken von The Topps Company, Inc. Dieses Fan-Tool steht in keiner Verbindung zu Catalyst Game Labs oder Topps.
