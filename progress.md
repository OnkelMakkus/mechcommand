# MechCommand – Projektfortschritt

> Touch-First BattleTech PWA für Android (Pixel 6 & Lenovo Tablet) und Apple (iPad/iPhone) – Multi-Mech Combat Tracker, Physischer Miniaturen-Hangar & 1v1-Matchmaker, Live-Sharing (QR/Link + Firebase) sowie Custom-Mech-Lab (BV2) mit `.mtf`/`.mul`-Kompatibilität.

## Status-Übersicht

| Phase | Bereich | Status | Verantwortlich | Modell |
| :--- | :--- | :--- | :--- | :--- |
| **Phase 0** | Projekt-Scaffold, Shared Types, `npm install` (Node 20.10.0) | ✅ Fertig | Coordinator | — |
| **Phase 1A** | `MegaMek/mm-data` Katalog (4.105 Mechs), 125+ Waffen & 34 CGL ForcePacks | ✅ Fertig | `catalog-builder` | `gemini-4-carbon-low` |
| **Phase 1B** | `.mtf`/`.mul`-Engine, BV2-Rechner, Combat-Engine, 1v1-Matchmaker + 16 Tests | ✅ Fertig | `rules-engine` | `gemini-4-neon-medium` |
| **Phase 2** | Android/iPad Touch-First Multi-Mech Combat Tracker UI | ✅ Fertig | `combat-ui` | `gemini-4-neon-medium` |
| **Phase 3 & 4** | Physischer Hangar, 1v1-Matchmaker UI, Browser, IndexedDB & QR/Firebase Live-Sharing | ✅ Fertig | `hangar-share-ui` | `gemini-4-carbon-low` |
| **Phase 5** | Custom-Mech-Lab UI mit Live-BV2 & `.mtf`-Export | ✅ Fertig | `mechlab-ui` | `gemini-4-carbon-low` |
| **Integration** | `App.tsx`, Mobile Bottom-Nav, WakeLock, PWA Workbox, GitHub Pages Workflow, `README.md` | ✅ Fertig | Coordinator | — |
| **Verifikation** | `vitest` (16/16 ✅), `tsc -b && vite build` (✅), Live-UI-Test (Tablet `1180×820` ✅ & Pixel 6 `412×915` ✅) | ✅ Fertig | Coordinator + Browser Verifier | — |

## Änderungsprotokoll

### 2026-12-28 – Vollständige Fertigstellung & Live-Verifikation
- [x] **Katalog-Pipeline (`catalog-builder`):** **4.105** offizielle 20–100t Biped/Quad BattleMechs direkt aus `MegaMek/mm-data` geparst, **34** CGL ForcePack-/Starter-Box-Vorlagen (100 % Katalog-Match) & **125+** IS/Clan-Waffen integriert; in 26 mobile JSON-Chunks unter `public/data/chunks/` aufgeteilt.
- [x] **Regel-Engines (`rules-engine`):** `.mtf`/`.mul`-Parser & Exporter, TechManual-BV2-Rechner (inkl. Piloten-Matrix), Combat-Schadens-/Crit-/Heat-Engine und disjunkter 1v1-Matchmaker implementiert; **5/5 Test-Suites, 16/16 Tests bestanden**.
- [x] **Touch-First Combat Tracker (`combat-ui`):** `MechSilhouette`, `DamagePad`, `CritTablePanel`, `HeatPilotPanel`, `CombatView` für Pixel 6 Portrait & Lenovo Tablet / iPad Querformat umgesetzt.
- [x] **Hangar, Matchmaker & Live-Sharing (`hangar-share-ui`):** Dexie IndexedDB, ForcePack-Hangar, 1v1-Varianten-Matchmaker, 60fps-Browser, Offline-QR/Link-Share & Firebase Live-Raum (`BT-XXXX`) gebaut.
- [x] **Custom-Mech-Lab (`mechlab-ui`):** 20–100t Editor (IS/Clan, Std/XL, Endo/Ferro, SHS/DHS, CASE) mit Live-BV2 und `.mtf`-Export fertiggestellt.
- [x] **App-Integration & Deployment:** `src/App.tsx`, mobile Daumen-Navigation, Display-Wachhalter (Wake Lock), `.github/workflows/deploy.yml` (GitHub Pages) und PWA-Caching (`CacheFirst` für Mech-Chunks) integriert.
- [x] **End-to-End Live-Verifikation (Browser):**
  - **Tablet-Querformat (`1180×820`):** Katalog (4.105 Mechs), ForcePack „A Game of Armored Combat“ (8 Minis), 4v4 1v1-Matchmaker (`5.002 vs 4.997 BV2`, `±0,1 %`), Combat Split-View, LT-Panzerungsbruch → Interne Struktur → Crit-Alert → Engine-Crit → Heat-Scale End-Phase-Commit, QR-Share-Modal & MechLab Live-BV2 alle **PASS**, 0 Konsolenfehler.
  - **Pixel 6 Hochformat (`412×915`):** Überlappung der mobilen Combat-Sub-Navigation mit der App-Bottom-Bar entdeckt, auf `sticky top-[58px]` über den Combat-Panels korrigiert, neu gebaut und verifiziert – alle 4 Tabs (`Panzerung`, `Waffen/Hitze`, `Crits/Mun`, `Pilot`) ohne Überlappung klickbar, kein horizontaler Überlauf, 0 Konsolenfehler (**PASS**).
- [x] **GitHub & GitHub Pages Deployment:** Repository `https://github.com/OnkelMakkus/mekcommand` angelegt, `main` gepusht und GitHub Pages (`build_type: workflow`) unter `https://onkelmakkus.github.io/mekcommand/` aktiviert.
- [x] **Firebase Live-Raum Setup:** Neues Projekt `mekcommand-live` angelegt, Web-App (`MekCommand PWA`) erstellt, sichere `firestore.rules` (nur `/rooms/BT-XXXX`, kein `list`/`delete`, strikte Typ-/Längenprüfung) deployed, `firebase.json`/`.firebaserc` angelegt und alle 6 `VITE_FIREBASE_*` Secrets im GitHub-Actions-Workflow verdrahtet.
- [x] **Persönlicher 35-Miniaturen-Hangar & CSV-/Text-Import:** Alle 35 Miniaturen aus der persönlichen Sammlung (`src/data/defaultHangar.ts`) gegen den 4.105-Mech-Katalog verifiziert und als Erststart-Standard in IndexedDB hinterlegt; zusätzlich CSV-/Text-Bulk-Import & CSV-Export (`src/engine/hangarImport.ts` + UI-Modal in `HangarView.tsx`) inkl. IS/Clan-Alias-Auflösung gebaut (**20/20 Unit-Tests** & PWA-Build grün).

## Aktueller Ausbau (Taktik- & 80er-HUD-Meilenstein – läuft)
- [x] **Hangar-Import & 35-Miniaturen-Bestand:** Vorbefüllte persönliche Sammlung (35 Minis) + CSV-/Text-Bulk-Import & Export (`f2191a1`).
- [x] **80er-Jahre Tactical HUD & BattleTech Font (`theme-80s`, `claude-sonnet-5-5-low`):** Grün/Schwarz-CRT-Look mit Vektor-Gitternetz, `battletech-oldstyle.ttf` Font, Scanline- & Theme-Toggle.
- [x] **Kampfregeln, Modifikatoren & IS/Clan-Skillsets (`combat-rules-pilot`, `claude-sonnet-5-5-low`):** GATOR To-Hit, Cluster-Hits (`2–30` inkl. Artemis IV/Narc & LRM-5er-Gruppen), Hit Locations, PSR & IS `4/5` vs. Clan `3/4` Defaults (36/36 Tests grün).
- [x] **Jahreszahl-Range, Templates & Random-Kategorien (`era-templates-matchmaker`, `gemini-4-carbon-low`):** Von–Bis-Jahres-Range (`2439–3151`), Ära-Presets, speicherbare Lanzen/Sterne & 1v1-Templates, taktische Random-Kategorien.
- [x] **Google-Login & persönlicher Firestore-Sync (`firebase-user-sync`, `gemini-4-carbon-low` + `firestore-rules-author`):** Offline-First Cloud-Sync (`/users/{uid}/data/*`) für Hangar, Custom Mechs, Templates & Gefechte + erweiterte `firestore.rules` auf `mekcommand-live` deployed.
- [x] **Umbenennung zu MechCommand & App-Integration:** Komplettes Branding auf `MechCommand` umgestellt, alle 6 Module in `App.tsx` integriert, **7/7 Test-Suites (39/39 Tests)** & `tsc -b && vite build` grün.
- [x] **Multi-Device Browser-Verifikation (Tablet `1180×820`, iPad Hochformat `768×1024`, iPhone `390×844`):** 0 Konsolenfehler; 80er-HUD + `BattleTechOldStyle` Font, 35-Mini-Hangar, Jahres-Range, `IS vs. Clan` Matchmaker, GATOR + Cluster-Treffer (`LRM 20` Wurf `8` → `12` Treffer, `5+5+2`), IS `4/5` / Clan `3/4` Presets, Vorlagen-Speichern, Account-Modal & Theme-Toggle bestanden; Header-Logo-Breite bei `390px`/`1180px` & Vorlagen-Button-Umbruch bei `768px` feingeschliffen.
- [x] **Under Construction (Werft / N/A) & UI-Fixes:** Gelb-schwarze Hazard-Stripe-Banderole (`UNDER CONSTRUCTION // MECHBAY (N/A)`) + 1-Tap-Toggle & Status-Filter (`Alle / Bereit / Werft`) im Hangar, automatische Vorbelegung der 19 unbemalten Minis in `defaultHangar.ts`, Matchmaker-Toggle „Under Construction ausblenden“, CSV-Import/Export-Status-Support, Fix des überstehenden G/P-Steppers in 3-Spalten-Matchup-Karten sowie deutlich sichtbare 80er-CRT-Scanlines + Vignette.
- [x] **BattleTech `.mtf`-Skill & Gemini Gem:** Globaler & Repo-Skill `battletech-mtf-builder` sowie fertiger Gemini-Gem-Prompt (`docs/gemini-mtf-gem-prompt.md`) erstellt; GATOR-/Cluster-Button im Gefecht deutlich hervorgehoben; versehentliches Löschen bei `−` im Hangar durch Min-1-Sperre, 2-Stufen-Löschen & Rückgängig-Banner behoben.
- [x] **Zweisprachige Oberfläche (`EN` Standard / `DE` umschaltbar) & Scanlines hinter der Schrift:** Komplettes Interface (Combat Tracker, GATOR/Cluster/PSR, Hangar, Matchmaker, Templates, Browser, MechLab, Share/Live-Room & Account-Modal) über `I18nContext` mit authentischen englischen Classic-BattleTech-Begriffen als Standard + 1-Klick `EN`/`DE`-Header-Schalter umgesetzt; CRT-Scanlines in die Hintergrund-Layer verschoben, sodass keine Schrift mehr von Scanlines durchschnitten wird.

## Aktueller Ausbau (Runden-Überblick, Flexible Matchmaking-Modi & MechLab-Fixes – läuft)
- [x] **MechLab-Fixes & iPhone-Layout (`mechlab-fixer`, `gemini-4-neon-medium`):** Kompakte 44px 1-Zeilen-Mobile-Statusbar, Erhalt aller Struktur-/Panzerungs-/Engine-Typen & Spezial-Equipment beim Klonen (*Gestalt 45,0t*), Gauss-Munitions- & Tonnage-Fix (*Annihilator C 100,0t*) + 11 echte Katalog-Regressionstests (52/52 Tests grün).
- [x] **Combat Runden-/Aktions-Überblick (`combat-turn-tracker`, `gemini-4-carbon-low`):** Pro Mech `Moved / Fired / No Fire / Physical / Turn Done` direkt auf Mech-Tabs + Checkliste & globaler `Next Turn (All)`-Button (41/41 Tests grün).
- [x] **Freie `Von → Bis`-Range, Pre-Picks & 4 Balance-Modi (`matchmaker-modes`, `gemini-4-neon-medium`):** Immer bedienbare strikte `Von → Bis`-Jahres-Range in Matchmaker, Browser & Vorlagen, Team-Alpha/Bravo-Wunsch-Mechs (Chassis-Auto oder Exakte Variante, Hangar & Katalog) & 4 Balance-Modi (`BV2`, `Tonnage`, `Weight-Class Mirror`, `Free Random`) – **8/8 Test-Suites, 56/56 Tests grün**.
