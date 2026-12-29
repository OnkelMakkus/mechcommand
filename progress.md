# MekCommand – Projektfortschritt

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

## Geplante V2-Erweiterungen (Roadmap)
- [x] **Hangar-Import & 35-Miniaturen-Bestand:** Vorbefüllte persönliche Sammlung (35 Minis) + CSV-/Text-Bulk-Import & Export *(bereits umgesetzt, lokal committbereit)*.
- [ ] **Jahreszahl-Range & Ära-Filter:** Einstellbare Von–Bis-Jahres-Range (`2439–3151`) in Matchmaker & Browser.
- [ ] **Firestore-Login & Cloud-Sync:** Synchronisation von Hangar (inkl. 35 Minis), Custom Mechs, Templates und Matches über eigene Geräte (zusätzlich zum Invite-Code).
- [ ] **Kampfregeln & Modifikatoren:** GATOR To-Hit, Cluster-Hits-Tabelle (Raketen/Cluster-Treffer), Trefferzonen – abgeglichen mit dem Regelwerk-PDF in NotebookLM.
- [ ] **Piloten-Skillsets (IS vs. Clan):** Standard-Defaults (`4/5` IS, `3/4` Clan) & Skill-Presets inkl. BV2-Anpassung.
- [ ] **Gefechtsaufstellungs-Templates & Zufalls-Kategorien:** Speicherbare Aufstellungen + kategorisierte Random-Vorschläge aus dem eigenen Miniaturen-Hangar.
- [ ] **80er-Jahre Retro-Optik:** Grün/Schwarz-Tactical-CRT-Look mit Gitternetzlinien und hoher Lesbarkeit auf Smartphone & Tablet.
