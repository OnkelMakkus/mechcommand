import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Box,
  Cloud,
  Crosshair,
  Monitor,
  Radio,
  Search,
  Share2,
  Shield,
  Sparkles,
  Swords,
  User as UserIcon,
  Wrench
} from 'lucide-react';
import type { CombatMechState } from './types/combat';
import type { MatchupResult, PhysicalMiniature } from './types/hangar';
import type { MechCatalogSummary, MechRecord } from './types/mech';
import type { FirebaseConfigSettings } from './types/session';
import type { ForceTemplate, TemplateUnitEntry } from './types/templates';
import { loadCatalogIndex, loadFullMech } from './services/catalogService';
import {
  addForcePack,
  deleteCustomMech,
  deleteMiniature,
  deleteTemplate,
  exportFullBackupJson,
  getCustomMechs,
  getHangar,
  getTemplates,
  importFullBackupJson,
  importMiniaturesBatch,
  loadCombatSession,
  replaceCustomMechs,
  replaceHangar,
  replaceTemplates,
  resetToDefaultHangar,
  saveCombatSession,
  saveCustomMech,
  saveMiniature,
  saveTemplate,
  seedDefaultHangarIfEmpty
} from './services/db';
import {
  createLiveRoom,
  decodeSharePayload,
  joinLiveRoom,
  pushRoomUpdate
} from './services/share';
import {
  applyTheme,
  getStoredScanlines,
  getStoredTheme,
  type UiTheme
} from './services/theme';
import { useI18n } from './i18n/I18nContext';
import {
  pushUserCloudSection,
  signInWithGoogleAccount,
  signOutAccount,
  subscribeAuthUser,
  syncUserCloudData,
  type AuthUserSummary
} from './services/userSync';
import { commitEndPhaseAll, createCombatMech } from './engine/combatEngine';
import { exportMtf, parseMtf } from './engine/mtf';
import { exportMul, parseMul } from './engine/mul';
import { CombatView } from './components/combat/CombatView';
import { HangarView } from './components/hangar/HangarView';
import { MatchmakerView } from './components/hangar/MatchmakerView';
import { MechBrowserView } from './components/browser/MechBrowserView';
import { MechLabView } from './components/mechlab/MechLabView';
import { TemplatesView } from './components/templates/TemplatesView';
import { ShareRoomModal } from './components/share/ShareRoomModal';
import { AccountModal } from './components/auth/AccountModal';

type AppTab = 'combat' | 'matchmaker' | 'templates' | 'hangar' | 'browser' | 'mechlab';

function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function App() {
  const { lang, toggleLang, tr } = useI18n();
  const [activeTab, setActiveTab] = useState<AppTab>('combat');
  const [catalog, setCatalog] = useState<MechCatalogSummary[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [hangar, setHangar] = useState<PhysicalMiniature[]>([]);
  const [customMechs, setCustomMechs] = useState<MechRecord[]>([]);
  const [templates, setTemplates] = useState<ForceTemplate[]>([]);
  const [combatMechs, setCombatMechs] = useState<CombatMechState[]>([]);
  const [activeMechId, setActiveMechId] = useState<string | null>(null);
  const [labInitialMech, setLabInitialMech] = useState<MechRecord | null>(null);

  // Theme state (80s Tactical HUD default + Scanlines toggle)
  const [uiTheme, setUiTheme] = useState<UiTheme>(() => getStoredTheme());
  const [scanlines, setScanlines] = useState<boolean>(() => getStoredScanlines());

  // Google Auth & Personal Cloud Sync state
  const [accountOpen, setAccountOpen] = useState(false);
  const [authUser, setAuthUser] = useState<AuthUserSummary | null>(null);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'synced' | 'error'>('idle');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const dataLoadedRef = useRef(false);
  const initialUserSyncedUidRef = useRef<string | null>(null);

  // Refs to latest data for clean cloud sync without stale closures
  const latestDataRef = useRef({
    hangar,
    customMechs,
    templates,
    combatMechs
  });
  latestDataRef.current = { hangar, customMechs, templates, combatMechs };

  // Sharing & Live Room state
  const [shareOpen, setShareOpen] = useState(false);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [localTeam, setLocalTeam] = useState<'A' | 'B' | 'BOTH'>('BOTH');
  const [hideOpponentInternals, setHideOpponentInternals] = useState(true);
  const [teamAName, setTeamAName] = useState('Team Alpha');
  const [teamBName, setTeamBName] = useState('Team Bravo');
  const roomUnsubRef = useRef<(() => void) | null>(null);
  const roomConfigRef = useRef<FirebaseConfigSettings | undefined>(undefined);
  const suppressNextPushRef = useRef(false);

  // Wake Lock & Toast
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const wakeLockSentinelRef = useRef<{ release: () => Promise<void> } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3500);
  }, []);

  // Apply theme & scanlines on mount & change
  useEffect(() => {
    applyTheme(uiTheme, scanlines);
  }, [uiTheme, scanlines]);

  const handleToggleTheme = useCallback(() => {
    setUiTheme((prev) => {
      const next: UiTheme = prev === 'crt80s' ? 'modern' : 'crt80s';
      showToast(
        next === 'crt80s'
          ? tr('80s Tactical HUD active', '80er Tactical HUD aktiv')
          : tr('Modern Dark theme active', 'Modern Dark Design aktiv')
      );
      return next;
    });
  }, [showToast, tr]);

  const handleToggleScanlines = useCallback(() => {
    setScanlines((prev) => {
      const next = !prev;
      showToast(
        next
          ? tr('CRT Scanlines ON', 'CRT-Scanlines ein')
          : tr('CRT Scanlines OFF', 'CRT-Scanlines aus')
      );
      return next;
    });
  }, [showToast, tr]);

  const handleToggleLanguage = useCallback(() => {
    toggleLang();
    showToast(lang === 'en' ? 'Sprache: Deutsch' : 'Language: English');
  }, [toggleLang, lang, showToast]);

  const resolveMechById = useCallback(
    async (mechId: string, provided?: MechRecord): Promise<MechRecord | null> => {
      if (provided) return provided;
      const custom = customMechs.find((m) => m.id === mechId);
      if (custom) return custom;
      return loadFullMech(mechId);
    },
    [customMechs]
  );

  // Cloud section push helper (silent offline-first)
  const pushSectionIfLoggedIn = useCallback(
    (section: 'hangar' | 'customMechs' | 'templates' | 'combatSession', items: unknown) => {
      if (!authUser || authUser.isAnonymous) return;
      void pushUserCloudSection(authUser.uid, section, items)
        .then(() => {
          setSyncStatus('synced');
          setLastSyncedAt(Date.now());
          setSyncError(null);
        })
        .catch((err) => {
          setSyncStatus('error');
          setSyncError(err instanceof Error ? err.message : String(err));
        });
    },
    [authUser]
  );

  // Perform full bidirectional user cloud sync
  const performUserCloudSync = useCallback(
    async (uid: string, silent = false) => {
      setSyncStatus('syncing');
      setSyncError(null);
      try {
        const merged = await syncUserCloudData(uid, latestDataRef.current);
        await Promise.all([
          replaceHangar(merged.hangar),
          replaceCustomMechs(merged.customMechs),
          replaceTemplates(merged.templates),
          saveCombatSession(merged.combatMechs)
        ]);
        setHangar(merged.hangar);
        setCustomMechs(merged.customMechs);
        setTemplates(merged.templates);
        setCombatMechs(merged.combatMechs);
        if (merged.combatMechs.length > 0) {
          setActiveMechId((prev) =>
            prev && merged.combatMechs.some((m) => m.instanceId === prev)
              ? prev
              : merged.combatMechs[0].instanceId
          );
        }
        setSyncStatus('synced');
        setLastSyncedAt(merged.updatedAt);
        if (!silent) {
          showToast('Cloud-Sync abgeschlossen!');
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setSyncStatus('error');
        setSyncError(msg);
        if (!silent) {
          showToast(`Sync-Fehler: ${msg}`);
        }
      }
    },
    [showToast]
  );

  // Initial load: Catalog + IndexedDB + Share URL hash
  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      try {
        const [idx, loadedHangar, loadedCustom, loadedTemplates, loadedSession] =
          await Promise.all([
            loadCatalogIndex().catch(() => [] as MechCatalogSummary[]),
            seedDefaultHangarIfEmpty().catch(() => [] as PhysicalMiniature[]),
            getCustomMechs().catch(() => [] as MechRecord[]),
            getTemplates().catch(() => [] as ForceTemplate[]),
            loadCombatSession().catch(() => [] as CombatMechState[])
          ]);

        if (cancelled) return;
        setCatalog(idx);
        setHangar(loadedHangar);
        setCustomMechs(loadedCustom);
        setTemplates(loadedTemplates);
        setCombatMechs(loadedSession);
        if (loadedSession.length > 0) {
          setActiveMechId(loadedSession[0].instanceId);
        }
        dataLoadedRef.current = true;

        // Check URL hash for instant shared matchup (#share=...)
        const hash = window.location.hash || '';
        if (hash.startsWith('#share=')) {
          const payload = decodeSharePayload(hash);
          if (payload && payload.units.length > 0) {
            const importedCombat: CombatMechState[] = [];
            for (const u of payload.units) {
              const mechRecord =
                u.customMech ??
                loadedCustom.find((c) => c.id === u.mechId) ??
                (await loadFullMech(u.mechId));
              if (mechRecord) {
                importedCombat.push(
                  createCombatMech(mechRecord, u.team, {
                    name: u.pilotName || `${mechRecord.model} Pilot`,
                    gunnery: u.gunnery,
                    piloting: u.piloting
                  })
                );
              }
            }
            if (!cancelled && importedCombat.length > 0) {
              setTeamAName(payload.teamAName || 'Team Alpha');
              setTeamBName(payload.teamBName || 'Team Bravo');
              setCombatMechs(importedCombat);
              setActiveMechId(importedCombat[0].instanceId);
              await saveCombatSession(importedCombat);
              setActiveTab('combat');
              showToast(`Geteiltes 1v1-Matchup geladen (${importedCombat.length} Mechs)!`);
              window.history.replaceState(
                null,
                '',
                window.location.pathname + window.location.search
              );
            }
          }
        }
      } finally {
        if (!cancelled) setCatalogLoading(false);
      }
    }

    bootstrap();
    return () => {
      cancelled = true;
    };
  }, [showToast]);

  // Subscribe to Google Auth user state (handles iOS Safari redirect logins too)
  useEffect(() => {
    const unsub = subscribeAuthUser((user) => {
      setAuthUser(user);
      if (!user) {
        initialUserSyncedUidRef.current = null;
        setSyncStatus('idle');
      }
    });
    return unsub;
  }, []);

  // Auto-sync once both local DB is loaded and Google user is signed in
  useEffect(() => {
    if (
      authUser &&
      !authUser.isAnonymous &&
      !catalogLoading &&
      dataLoadedRef.current &&
      initialUserSyncedUidRef.current !== authUser.uid
    ) {
      initialUserSyncedUidRef.current = authUser.uid;
      void performUserCloudSync(authUser.uid, true);
    }
  }, [authUser, catalogLoading, performUserCloudSync]);

  // Persist combat session & sync to Firebase room / user cloud
  const commitCombatChange = useCallback(
    (nextMechs: CombatMechState[]) => {
      setCombatMechs(nextMechs);
      void saveCombatSession(nextMechs);
      pushSectionIfLoggedIn('combatSession', nextMechs);

      if (roomCode && !suppressNextPushRef.current) {
        void pushRoomUpdate(
          roomCode,
          nextMechs,
          { teamAName, teamBName, hideOpponentInternals },
          roomConfigRef.current
        ).catch(() => {
          // Offline-first: local state stays intact
        });
      }
    },
    [roomCode, teamAName, teamBName, hideOpponentInternals, pushSectionIfLoggedIn]
  );

  // Screen Wake Lock toggle (Android Chrome / iOS 16.4+ Safari)
  const handleToggleWakeLock = useCallback(async () => {
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
    };
    if (wakeLockActive && wakeLockSentinelRef.current) {
      try {
        await wakeLockSentinelRef.current.release();
      } catch {
        // ignore
      }
      wakeLockSentinelRef.current = null;
      setWakeLockActive(false);
      showToast('Display-Wachhalter deaktiviert');
      return;
    }

    if (!nav.wakeLock) {
      showToast('Display-Wachhalter wird von diesem Browser nicht unterstützt.');
      return;
    }

    try {
      const sentinel = await nav.wakeLock.request('screen');
      wakeLockSentinelRef.current = sentinel;
      setWakeLockActive(true);
      showToast('Display bleibt am Spieltisch aktiv');
    } catch {
      showToast('Display-Wachhalter konnte nicht aktiviert werden.');
    }
  }, [wakeLockActive, showToast]);

  // Cleanup room subscription on unmount
  useEffect(() => {
    return () => {
      roomUnsubRef.current?.();
    };
  }, []);

  // --- Combat Handlers ---
  const handleUpdateMech = useCallback(
    (updated: CombatMechState) => {
      const next = combatMechs.map((m) =>
        m.instanceId === updated.instanceId ? updated : m
      );
      commitCombatChange(next);
    },
    [combatMechs, commitCombatChange]
  );

  const handleCommitEndPhaseAll = useCallback(() => {
    if (combatMechs.length === 0) return;
    const next = commitEndPhaseAll(combatMechs);
    commitCombatChange(next);
    showToast(
      tr(
        'End Phase committed for all active mechs — Next Turn!',
        'End Phase für alle aktiven Mechs abgeschlossen — Nächste Runde!'
      )
    );
  }, [combatMechs, commitCombatChange, showToast, tr]);

  const handleRemoveMech = useCallback(
    (instanceId: string) => {
      const next = combatMechs.filter((m) => m.instanceId !== instanceId);
      commitCombatChange(next);
      if (activeMechId === instanceId) {
        setActiveMechId(next[0]?.instanceId ?? null);
      }
    },
    [combatMechs, activeMechId, commitCombatChange]
  );

  const handleAddToCombat = useCallback(
    async (mechId: string, team: 'A' | 'B', provided?: MechRecord) => {
      const full = await resolveMechById(mechId, provided);
      if (!full) {
        showToast('Mech-Daten konnten nicht geladen werden.');
        return;
      }
      const instance = createCombatMech(full, team);
      const next = [...combatMechs, instance];
      commitCombatChange(next);
      setActiveMechId(instance.instanceId);
      showToast(
        `${full.fullName} zu Team ${team} hinzugefügt (${instance.pilot.gunnery}/${instance.pilot.piloting})`
      );
    },
    [resolveMechById, combatMechs, commitCombatChange, showToast]
  );

  const handleExportCombatMul = useCallback(
    (team?: 'A' | 'B') => {
      const list = team ? combatMechs.filter((m) => m.team === team) : combatMechs;
      if (list.length === 0) {
        showToast('Keine Mechs zum Exportieren vorhanden.');
        return;
      }
      const xml = exportMul(
        list.map((m) => ({
          mech: m.mech,
          gunnery: m.pilot.gunnery,
          piloting: m.pilot.piloting,
          pilotName: m.pilot.name
        }))
      );
      const suffix = team ? `team-${team.toLowerCase()}` : 'force';
      downloadTextFile(`mechcommand-${suffix}.mul`, xml, 'application/xml;charset=utf-8');
      showToast(`.mul Force (${list.length} Mechs) exportiert`);
    },
    [combatMechs, showToast]
  );

  // --- Hangar Handlers ---
  const handleSaveMiniature = useCallback(
    async (mini: PhysicalMiniature) => {
      await saveMiniature(mini);
      const refreshed = await getHangar();
      setHangar(refreshed);
      pushSectionIfLoggedIn('hangar', refreshed);
    },
    [pushSectionIfLoggedIn]
  );

  const handleDeleteMiniature = useCallback(
    async (id: string) => {
      await deleteMiniature(id);
      const refreshed = await getHangar();
      setHangar(refreshed);
      pushSectionIfLoggedIn('hangar', refreshed);
    },
    [pushSectionIfLoggedIn]
  );

  const handleAddForcePack = useCallback(
    async (packId: string) => {
      const refreshed = await addForcePack(packId);
      setHangar(refreshed);
      pushSectionIfLoggedIn('hangar', refreshed);
      showToast('ForcePack zum Hangar hinzugefügt!');
    },
    [pushSectionIfLoggedIn, showToast]
  );

  const handleImportMiniatures = useCallback(
    async (minis: PhysicalMiniature[], mode: 'append' | 'replace') => {
      const refreshed = await importMiniaturesBatch(minis, mode);
      setHangar(refreshed);
      pushSectionIfLoggedIn('hangar', refreshed);
      const total = minis.reduce((s, m) => s + m.quantity, 0);
      showToast(
        mode === 'replace'
          ? `Hangar ersetzt (${total} Miniaturen geladen)`
          : `${total} Miniaturen zum Hangar hinzugefügt`
      );
    },
    [pushSectionIfLoggedIn, showToast]
  );

  const handleResetDefaultHangar = useCallback(async () => {
    const refreshed = await resetToDefaultHangar();
    setHangar(refreshed);
    pushSectionIfLoggedIn('hangar', refreshed);
    showToast(`Deine Sammlung (${refreshed.length} Miniaturen) geladen!`);
  }, [pushSectionIfLoggedIn, showToast]);

  const handleAddChassisToHangar = useCallback(
    async (chassis: string, exactModel?: string) => {
      const existing = hangar.find(
        (m) => m.chassis.toLowerCase() === chassis.toLowerCase() && m.allowAnyVariant
      );
      if (existing && !exactModel) {
        await handleSaveMiniature({ ...existing, quantity: existing.quantity + 1 });
      } else {
        await handleSaveMiniature({
          id: `mini-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          chassis,
          quantity: 1,
          exactModel,
          allowAnyVariant: !exactModel
        });
      }
      showToast(
        tr(
          `${chassis} saved to Miniatures Hangar`,
          `${chassis} im Miniaturen-Hangar gespeichert`
        )
      );
    },
    [hangar, handleSaveMiniature, showToast, tr]
  );

  // --- Templates Handlers ---
  const handleSaveTemplate = useCallback(
    async (template: ForceTemplate) => {
      await saveTemplate(template);
      const refreshed = await getTemplates();
      setTemplates(refreshed);
      pushSectionIfLoggedIn('templates', refreshed);
      showToast(tr(`Template "${template.name}" saved!`, `Template „${template.name}“ gespeichert!`));
    },
    [pushSectionIfLoggedIn, showToast, tr]
  );

  const handleDeleteTemplate = useCallback(
    async (id: string) => {
      await deleteTemplate(id);
      const refreshed = await getTemplates();
      setTemplates(refreshed);
      pushSectionIfLoggedIn('templates', refreshed);
      showToast(tr('Template deleted', 'Template gelöscht'));
    },
    [pushSectionIfLoggedIn, showToast, tr]
  );

  const handleLaunchTemplateMatchup = useCallback(
    async (
      teamA: TemplateUnitEntry[],
      teamB: TemplateUnitEntry[],
      aName?: string,
      bName?: string
    ) => {
      const instances: CombatMechState[] = [];
      for (const u of teamA) {
        const full = await resolveMechById(u.mechId);
        if (full) {
          instances.push(
            createCombatMech(full, 'A', {
              name: u.pilotName || `${u.chassis} A`,
              gunnery: u.gunnery,
              piloting: u.piloting
            })
          );
        }
      }
      for (const u of teamB) {
        const full = await resolveMechById(u.mechId);
        if (full) {
          instances.push(
            createCombatMech(full, 'B', {
              name: u.pilotName || `${u.chassis} B`,
              gunnery: u.gunnery,
              piloting: u.piloting
            })
          );
        }
      }
      if (instances.length === 0) {
        showToast(tr('Could not load any mechs from template.', 'Konnte keine Mechs aus dem Template laden.'));
        return;
      }
      if (aName) setTeamAName(aName);
      if (bName) setTeamBName(bName);
      commitCombatChange(instances);
      setActiveMechId(instances[0].instanceId);
      setActiveTab('combat');
      showToast(
        tr(
          `Deployment launched (${teamA.length} vs ${teamB.length})`,
          `Aufstellung gestartet (${teamA.length} vs ${teamB.length})`
        )
      );
    },
    [resolveMechById, commitCombatChange, showToast, tr]
  );

  const handleShareTemplate = useCallback(
    async (template: ForceTemplate) => {
      await handleLaunchTemplateMatchup(
        template.teamA,
        template.teamB,
        template.teamAName,
        template.teamBName
      );
      setShareOpen(true);
    },
    [handleLaunchTemplateMatchup]
  );

  // --- Matchmaker Handlers ---
  const buildCombatFromMatchup = useCallback(
    async (matchup: MatchupResult): Promise<CombatMechState[]> => {
      const result: CombatMechState[] = [];
      for (const unit of matchup.teamA) {
        const full = await resolveMechById(unit.mechId);
        if (full) {
          result.push(
            createCombatMech(full, 'A', {
              name: `${unit.chassis} A`,
              gunnery: unit.gunnery,
              piloting: unit.piloting
            })
          );
        }
      }
      for (const unit of matchup.teamB) {
        const full = await resolveMechById(unit.mechId);
        if (full) {
          result.push(
            createCombatMech(full, 'B', {
              name: `${unit.chassis} B`,
              gunnery: unit.gunnery,
              piloting: unit.piloting
            })
          );
        }
      }
      return result;
    },
    [resolveMechById]
  );

  const handleLoadMatchupToCombat = useCallback(
    async (matchup: MatchupResult) => {
      const instances = await buildCombatFromMatchup(matchup);
      if (instances.length === 0) {
        showToast(tr('Could not load any mechs from matchup.', 'Konnte keine Mechs aus dem Matchup laden.'));
        return;
      }
      commitCombatChange(instances);
      setActiveMechId(instances[0].instanceId);
      setActiveTab('combat');
      showToast(
        tr(
          `1v1 Matchup loaded (${matchup.teamA.length} vs ${matchup.teamB.length})`,
          `1v1 Matchup geladen (${matchup.teamA.length} vs ${matchup.teamB.length})`
        )
      );
    },
    [buildCombatFromMatchup, commitCombatChange, showToast, tr]
  );

  const handleShareMatchup = useCallback(
    async (matchup: MatchupResult) => {
      const instances = await buildCombatFromMatchup(matchup);
      if (instances.length > 0) {
        commitCombatChange(instances);
        setActiveMechId(instances[0].instanceId);
      }
      setShareOpen(true);
    },
    [buildCombatFromMatchup, commitCombatChange]
  );

  const handleExportMatchupMul = useCallback(
    async (matchup: MatchupResult, team: 'A' | 'B') => {
      const side = team === 'A' ? matchup.teamA : matchup.teamB;
      const units: Array<{ mech: MechRecord; gunnery: number; piloting: number }> = [];
      for (const u of side) {
        const full = await resolveMechById(u.mechId);
        if (full) {
          units.push({ mech: full, gunnery: u.gunnery, piloting: u.piloting });
        }
      }
      if (units.length === 0) return;
      const xml = exportMul(units);
      downloadTextFile(`matchup-team-${team.toLowerCase()}.mul`, xml, 'application/xml;charset=utf-8');
      showToast(`Team ${team} als .mul exportiert`);
    },
    [resolveMechById, showToast]
  );

  // --- Browser & File Import/Export ---
  const handleCloneToLab = useCallback(
    async (mechId: string, provided?: MechRecord) => {
      const full = await resolveMechById(mechId, provided);
      if (!full) {
        showToast(tr('Could not load mech into MechLab.', 'Mech konnte nicht ins Labor geladen werden.'));
        return;
      }
      setLabInitialMech(full);
      setActiveTab('mechlab');
      showToast(tr(`${full.fullName} opened in MechLab`, `${full.fullName} im MechLab geöffnet`));
    },
    [resolveMechById, showToast, tr]
  );

  const handleImportMtfFile = useCallback(
    async (fileText: string) => {
      try {
        const parsed = parseMtf(fileText);
        parsed.isCustom = true;
        parsed.source = 'mtf-import';
        await saveCustomMech(parsed);
        const refreshed = await getCustomMechs();
        setCustomMechs(refreshed);
        pushSectionIfLoggedIn('customMechs', refreshed);
        const instance = createCombatMech(parsed, 'A');
        const next = [...combatMechs, instance];
        commitCombatChange(next);
        setActiveMechId(instance.instanceId);
        setActiveTab('combat');
        showToast(`.mtf importiert: ${parsed.fullName} (BV2 ${parsed.bv2})`);
      } catch (err) {
        showToast(`MTF-Import fehlgeschlagen: ${(err as Error).message}`);
      }
    },
    [combatMechs, commitCombatChange, pushSectionIfLoggedIn, showToast]
  );

  const handleImportMulFile = useCallback(
    async (fileText: string) => {
      try {
        const entries = parseMul(fileText);
        if (entries.length === 0) {
          showToast('Keine Einheiten in der .mul-Datei gefunden.');
          return;
        }
        const added: CombatMechState[] = [];
        for (const entry of entries) {
          const match = catalog.find(
            (c) =>
              c.chassis.toLowerCase() === entry.chassis.toLowerCase() &&
              c.model.toLowerCase() === entry.model.toLowerCase()
          );
          const customMatch = customMechs.find(
            (c) =>
              c.chassis.toLowerCase() === entry.chassis.toLowerCase() &&
              c.model.toLowerCase() === entry.model.toLowerCase()
          );
          const full = customMatch ?? (match ? await loadFullMech(match.id) : null);
          if (full) {
            added.push(
              createCombatMech(full, 'A', {
                name: entry.pilotName || `${full.model} Pilot`,
                gunnery: entry.gunnery,
                piloting: entry.piloting
              })
            );
          }
        }
        if (added.length === 0) {
          showToast('Keine passenden Mechs im Katalog für diese .mul gefunden.');
          return;
        }
        const next = [...combatMechs, ...added];
        commitCombatChange(next);
        setActiveMechId(added[0].instanceId);
        setActiveTab('combat');
        showToast(`.mul importiert: ${added.length}/${entries.length} Mechs geladen`);
      } catch (err) {
        showToast(`MUL-Import fehlgeschlagen: ${(err as Error).message}`);
      }
    },
    [catalog, customMechs, combatMechs, commitCombatChange, showToast]
  );

  const handleExportMtf = useCallback(
    async (mechId: string, provided?: MechRecord) => {
      const full = await resolveMechById(mechId, provided);
      if (!full) return;
      const mtf = exportMtf(full);
      const safeName = `${full.chassis}_${full.model}`.replace(/[^a-zA-Z0-9_-]+/g, '_');
      downloadTextFile(`${safeName}.mtf`, mtf);
      showToast(`${safeName}.mtf exportiert`);
    },
    [resolveMechById, showToast]
  );

  // --- Custom MechLab Handlers ---
  const handleSaveCustomMech = useCallback(
    async (mech: MechRecord) => {
      await saveCustomMech(mech);
      const refreshed = await getCustomMechs();
      setCustomMechs(refreshed);
      pushSectionIfLoggedIn('customMechs', refreshed);
      showToast(
        tr(
          `Custom Mech saved: ${mech.fullName} (BV2 ${mech.bv2})`,
          `Custom Mech gespeichert: ${mech.fullName} (BV2 ${mech.bv2})`
        )
      );
    },
    [pushSectionIfLoggedIn, showToast, tr]
  );

  const handleDeleteCustomMech = useCallback(
    async (id: string) => {
      await deleteCustomMech(id);
      const refreshed = await getCustomMechs();
      setCustomMechs(refreshed);
      pushSectionIfLoggedIn('customMechs', refreshed);
      showToast(tr('Custom Mech deleted', 'Custom Mech gelöscht'));
    },
    [pushSectionIfLoggedIn, showToast, tr]
  );

  // --- Google Auth Handlers ---
  const handleSignInGoogle = useCallback(async () => {
    setSyncError(null);
    try {
      const user = await signInWithGoogleAccount();
      setAuthUser(user);
      initialUserSyncedUidRef.current = user.uid;
      await performUserCloudSync(user.uid, false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setSyncError(msg);
      showToast(msg);
      throw err;
    }
  }, [performUserCloudSync, showToast]);

  const handleSignOut = useCallback(async () => {
    await signOutAccount();
    setAuthUser(null);
    setSyncStatus('idle');
    setSyncError(null);
    showToast('Abgemeldet – lokale Daten bleiben gespeichert');
  }, [showToast]);

  const handleSyncNow = useCallback(async () => {
    if (!authUser) return;
    await performUserCloudSync(authUser.uid, false);
  }, [authUser, performUserCloudSync]);

  // --- Live Room Handlers (Firebase) ---
  const subscribeToRoom = useCallback(
    (code: string, cfg?: FirebaseConfigSettings) => {
      roomUnsubRef.current?.();
      roomConfigRef.current = cfg;
      const unsub = joinLiveRoom(
        code,
        (room) => {
          suppressNextPushRef.current = true;
          setTeamAName(room.teamAName || 'Team Alpha');
          setTeamBName(room.teamBName || 'Team Bravo');
          setHideOpponentInternals(Boolean(room.hideOpponentInternals));
          setCombatMechs(room.mechs || []);
          void saveCombatSession(room.mechs || []);
          setActiveMechId((prev) =>
            prev && room.mechs?.some((m) => m.instanceId === prev)
              ? prev
              : room.mechs?.[0]?.instanceId ?? null
          );
          window.setTimeout(() => {
            suppressNextPushRef.current = false;
          }, 50);
        },
        (err) => showToast(err),
        cfg
      );
      roomUnsubRef.current = unsub;
      setRoomCode(code);
    },
    [showToast]
  );

  const handleHostRoom = useCallback(
    async (opts: {
      teamAName: string;
      teamBName: string;
      localTeam: 'A' | 'B' | 'BOTH';
      hideOpponentInternals: boolean;
      firebaseConfig?: FirebaseConfigSettings;
    }) => {
      const code = await createLiveRoom(
        combatMechs,
        {
          teamAName: opts.teamAName,
          teamBName: opts.teamBName,
          hideOpponentInternals: opts.hideOpponentInternals
        },
        opts.firebaseConfig
      );
      setTeamAName(opts.teamAName);
      setTeamBName(opts.teamBName);
      setLocalTeam(opts.localTeam);
      setHideOpponentInternals(opts.hideOpponentInternals);
      subscribeToRoom(code, opts.firebaseConfig);
      showToast(`Live-Raum ${code} aktiv!`);
      return code;
    },
    [combatMechs, subscribeToRoom, showToast]
  );

  const handleJoinRoom = useCallback(
    async (
      code: string,
      team: 'A' | 'B' | 'BOTH',
      firebaseConfig?: FirebaseConfigSettings
    ) => {
      setLocalTeam(team);
      subscribeToRoom(code, firebaseConfig);
      setActiveTab('combat');
      showToast(`Live-Raum ${code} beigetreten (Team ${team})`);
    },
    [subscribeToRoom, showToast]
  );

  const handleLeaveRoom = useCallback(() => {
    roomUnsubRef.current?.();
    roomUnsubRef.current = null;
    setRoomCode(null);
    setLocalTeam('BOTH');
    showToast('Live-Raum verlassen');
  }, [showToast]);

  // --- Backup JSON ---
  const handleExportBackup = useCallback(async () => {
    const json = await exportFullBackupJson();
    downloadTextFile('mechcommand-backup.json', json, 'application/json;charset=utf-8');
    showToast('Komplettes Backup heruntergeladen');
  }, [showToast]);

  const handleImportBackup = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        await importFullBackupJson(text);
        const [h, c, t, s] = await Promise.all([
          getHangar(),
          getCustomMechs(),
          getTemplates(),
          loadCombatSession()
        ]);
        setHangar(h);
        setCustomMechs(c);
        setTemplates(t);
        setCombatMechs(s);
        setActiveMechId(s[0]?.instanceId ?? null);
        showToast('Backup erfolgreich wiederhergestellt!');
      } catch (err) {
        showToast(`Backup-Fehler: ${(err as Error).message}`);
      } finally {
        e.target.value = '';
      }
    },
    [showToast]
  );

  const navItems: Array<{
    id: AppTab;
    label: string;
    shortLabel: string;
    icon: React.ReactNode;
    badge?: number;
  }> = useMemo(
    () => [
      {
        id: 'combat',
        label: tr('Combat', 'Gefecht'),
        shortLabel: tr('Combat', 'Gefecht'),
        icon: <Crosshair className="w-5 h-5" />,
        badge: combatMechs.length || undefined
      },
      {
        id: 'matchmaker',
        label: tr('1v1 Match', '1v1 Match'),
        shortLabel: '1v1',
        icon: <Swords className="w-5 h-5" />
      },
      {
        id: 'templates',
        label: tr('Templates', 'Vorlagen'),
        shortLabel: tr('Templates', 'Vorlagen'),
        icon: <Bookmark className="w-5 h-5" />,
        badge: templates.length || undefined
      },
      {
        id: 'hangar',
        label: 'Hangar',
        shortLabel: 'Hangar',
        icon: <Box className="w-5 h-5" />,
        badge: hangar.reduce((sum, m) => sum + m.quantity, 0) || undefined
      },
      {
        id: 'browser',
        label: 'Mechs',
        shortLabel: 'Mechs',
        icon: <Search className="w-5 h-5" />
      },
      {
        id: 'mechlab',
        label: 'MechLab',
        shortLabel: 'Lab',
        icon: <Wrench className="w-5 h-5" />,
        badge: customMechs.length || undefined
      }
    ],
    [combatMechs.length, templates.length, hangar, customMechs.length, tr]
  );

  return (
    <div className="min-h-[100dvh] flex flex-col bg-cockpit-bg text-slate-100 overflow-x-clip">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-cockpit-panel/95 backdrop-blur border-b border-cockpit-border px-1.5 sm:px-3 py-2">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-1 sm:gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 shrink">
            <div className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg bg-cockpit-accent/15 border border-cockpit-accent/50 flex items-center justify-center shrink-0">
              <Shield className="w-4 h-4 sm:w-5 sm:h-5 text-cockpit-accent" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1">
                <h1 className="font-bt text-[10px] sm:text-sm xl:text-base font-bold tracking-normal text-slate-100 whitespace-nowrap">
                  MECH<span className="text-cockpit-accent">COMMAND</span>
                </h1>
                {roomCode && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 whitespace-nowrap">
                    <Radio className="w-3 h-3 animate-pulse" />
                    {roomCode}
                  </span>
                )}
              </div>
              <p className="text-[10px] text-slate-400 font-mono hidden xl:block">
                {catalogLoading
                  ? tr('LOADING MEGAMEK CATALOG...', 'LADE MEGAMEK-KATALOG...')
                  : tr(
                      `${catalog.length.toLocaleString('en-US')} MECHS READY OFFLINE`,
                      `${catalog.length.toLocaleString('de-DE')} MECHS OFFLINE BEREIT`
                    )}
              </p>
            </div>
          </div>

          {/* Desktop / Landscape Tablet Navigation (>= lg) */}
          <nav className="hidden lg:flex items-center gap-0.5 xl:gap-1 bg-cockpit-bg/80 p-1 rounded-xl border border-cockpit-border shrink-0">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-1 xl:gap-1.5 px-2 xl:px-2.5 py-2 rounded-lg text-xs xl:text-sm font-medium whitespace-nowrap transition min-h-[40px] ${
                    active
                      ? 'bg-cockpit-accent text-slate-950 font-bold shadow'
                      : 'text-slate-300 hover:bg-cockpit-card hover:text-white'
                  }`}
                >
                  {item.icon}
                  <span>{item.shortLabel === '1v1' ? '1v1' : item.label}</span>
                  {item.badge !== undefined && (
                    <span
                      className={`text-[11px] px-1.5 py-0.2 rounded-full font-mono ${
                        active
                          ? 'bg-slate-950/20 text-slate-950'
                          : 'bg-cockpit-panel text-cockpit-accent'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Header Actions */}
          <div className="flex items-center gap-1 shrink-0">
            {/* Language Toggle (EN / DE, English default) */}
            <button
              onClick={handleToggleLanguage}
              className="flex items-center justify-center px-1.5 sm:px-2 py-2 min-h-[40px] min-w-[34px] sm:min-w-[38px] rounded-lg bg-cockpit-card hover:bg-cockpit-panel border border-cockpit-border text-cockpit-accent text-xs font-mono font-extrabold uppercase transition"
              title={tr('Switch language (English / Deutsch)', 'Sprache wechseln (English / Deutsch)')}
            >
              {lang.toUpperCase()}
            </button>

            {/* Theme Toggle (80s CRT vs Modern) */}
            <button
              onClick={handleToggleTheme}
              className="flex items-center justify-center gap-1 px-1.5 sm:px-2 py-2 min-h-[40px] min-w-[34px] sm:min-w-[40px] rounded-lg bg-cockpit-card hover:bg-cockpit-panel border border-cockpit-border text-cockpit-accent text-xs font-mono font-semibold transition"
              title={
                uiTheme === 'crt80s'
                  ? tr('Switch theme (current: 80s Tactical HUD)', 'Theme wechseln (aktuell: 80er Tactical HUD)')
                  : tr('Switch theme (current: Modern Dark)', 'Theme wechseln (aktuell: Modern Dark)')
              }
            >
              <Monitor className="w-4 h-4" />
              <span className="hidden xl:inline">
                {uiTheme === 'crt80s' ? '80s' : 'Mod'}
              </span>
            </button>

            {/* Scanlines Toggle (only in 80s mode) */}
            {uiTheme === 'crt80s' && (
              <button
                onClick={handleToggleScanlines}
                className={`flex items-center justify-center px-1.5 sm:px-2 py-2 min-h-[40px] min-w-[34px] sm:min-w-[40px] rounded-lg border text-xs font-mono transition ${
                  scanlines
                    ? 'bg-cockpit-accent/15 border-cockpit-accent/50 text-cockpit-accent'
                    : 'bg-cockpit-card border-cockpit-border text-slate-400'
                }`}
                title={
                  scanlines
                    ? tr('Turn CRT scanlines off', 'CRT-Scanlines ausschalten')
                    : tr('Turn CRT scanlines on', 'CRT-Scanlines einschalten')
                }
              >
                <Sparkles className="w-4 h-4" />
              </button>
            )}

            {/* Account & Cloud-Sync */}
            <button
              onClick={() => setAccountOpen(true)}
              className={`relative flex items-center justify-center gap-1 px-1.5 sm:px-2 py-2 min-h-[40px] min-w-[34px] sm:min-w-[40px] rounded-lg border text-xs font-semibold transition ${
                authUser
                  ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-300'
                  : 'bg-cockpit-card hover:bg-cockpit-panel border-cockpit-border text-slate-300'
              }`}
              title={tr('Account & Cloud Sync (Google / Backup)', 'Konto & Cloud-Sync (Google / Backup)')}
            >
              {authUser ? <Cloud className="w-4 h-4" /> : <UserIcon className="w-4 h-4" />}
              <span className="hidden xl:inline">
                {authUser ? (authUser.displayName?.split(' ')[0] || 'Sync') : 'Sync'}
              </span>
              {authUser && (
                <span
                  className={`w-2 h-2 rounded-full ${
                    syncStatus === 'error'
                      ? 'bg-red-500'
                      : syncStatus === 'syncing'
                        ? 'bg-amber-400 animate-pulse'
                        : 'bg-emerald-400'
                  }`}
                />
              )}
            </button>

            {/* Share / Live Room */}
            <button
              onClick={() => setShareOpen(true)}
              className="flex items-center justify-center gap-1 px-1.5 sm:px-2.5 py-2 min-h-[40px] min-w-[34px] sm:min-w-[40px] rounded-lg bg-cockpit-cyan/15 hover:bg-cockpit-cyan/25 border border-cockpit-cyan/50 text-cockpit-cyan text-xs font-semibold transition"
              title={tr('Share with opponent (QR / Live Room)', 'Mit Kumpel teilen (QR / Live-Raum)')}
            >
              <Share2 className="w-4 h-4" />
              <span className="hidden xl:inline">{tr('Share', 'Teilen')}</span>
            </button>

            <input
              ref={backupInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={handleImportBackup}
            />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-2 sm:px-4 pt-3 pb-24 lg:pb-6">
        {activeTab === 'combat' && (
          <CombatView
            mechs={combatMechs}
            activeMechId={activeMechId}
            onSelectMech={setActiveMechId}
            onUpdateMech={handleUpdateMech}
            onCommitEndPhaseAll={handleCommitEndPhaseAll}
            onRemoveMech={handleRemoveMech}
            onOpenAddMech={() => setActiveTab('browser')}
            onOpenShare={() => setShareOpen(true)}
            onExportMul={handleExportCombatMul}
            localTeam={localTeam}
            hideOpponentInternals={hideOpponentInternals}
            roomCode={roomCode}
            wakeLockActive={wakeLockActive}
            onToggleWakeLock={handleToggleWakeLock}
          />
        )}

        {activeTab === 'matchmaker' && (
          <MatchmakerView
            hangar={hangar}
            catalog={catalog}
            customMechs={customMechs}
            onLoadMatchupToCombat={handleLoadMatchupToCombat}
            onShareMatchup={handleShareMatchup}
            onExportMatchupMul={handleExportMatchupMul}
            onSaveTemplate={(tpl) => void handleSaveTemplate(tpl)}
            onGoToHangar={() => setActiveTab('hangar')}
          />
        )}

        {activeTab === 'templates' && (
          <TemplatesView
            templates={templates}
            hangar={hangar}
            catalog={catalog}
            customMechs={customMechs}
            onSaveTemplate={(tpl) => void handleSaveTemplate(tpl)}
            onDeleteTemplate={(id) => void handleDeleteTemplate(id)}
            onLaunchMatchup={handleLaunchTemplateMatchup}
            onShareTemplate={handleShareTemplate}
            onGoToMatchmaker={() => setActiveTab('matchmaker')}
          />
        )}

        {activeTab === 'hangar' && (
          <HangarView
            hangar={hangar}
            catalog={catalog}
            customMechs={customMechs}
            onSaveMiniature={handleSaveMiniature}
            onDeleteMiniature={handleDeleteMiniature}
            onAddForcePack={handleAddForcePack}
            onImportMiniatures={(minis, mode) =>
              void handleImportMiniatures(minis, mode)
            }
            onResetDefaultHangar={() => void handleResetDefaultHangar()}
            onGoToMatchmaker={() => setActiveTab('matchmaker')}
          />
        )}

        {activeTab === 'browser' && (
          <MechBrowserView
            catalog={catalog}
            customMechs={customMechs}
            hangar={hangar}
            onAddToCombat={handleAddToCombat}
            onCloneToLab={handleCloneToLab}
            onImportMtfFile={handleImportMtfFile}
            onImportMulFile={handleImportMulFile}
            onExportMtf={handleExportMtf}
            onAddToHangar={(chassis) => void handleAddChassisToHangar(chassis)}
          />
        )}

        {activeTab === 'mechlab' && (
          <MechLabView
            initialMech={labInitialMech}
            customMechs={customMechs}
            onSaveCustomMech={handleSaveCustomMech}
            onDeleteCustomMech={handleDeleteCustomMech}
            onSendToCombat={(mech, team) => void handleAddToCombat(mech.id, team, mech)}
            onAddChassisToHangar={(chassis, exactModel) =>
              void handleAddChassisToHangar(chassis, exactModel)
            }
          />
        )}
      </main>

      {/* Mobile & Portrait iPad Bottom Navigation Bar (< lg) */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-cockpit-panel/95 backdrop-blur border-t border-cockpit-border px-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] pt-1">
        <div className="grid grid-cols-6 gap-0.5 sm:gap-1 max-w-2xl mx-auto">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`relative flex flex-col items-center justify-center py-1.5 rounded-lg min-h-[52px] transition ${
                  active
                    ? 'bg-cockpit-accent/20 text-cockpit-accent font-bold border border-cockpit-accent/40'
                    : 'text-slate-400 active:bg-cockpit-card'
                }`}
              >
                {item.icon}
                <span className="text-[10px] sm:text-[11px] mt-0.5 leading-none truncate max-w-full px-0.5">
                  {item.shortLabel}
                </span>
                {item.badge !== undefined && (
                  <span className="absolute top-0.5 right-1 min-w-[16px] h-4 px-1 rounded-full bg-cockpit-accent text-slate-950 text-[10px] font-bold flex items-center justify-center">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* Share / Live Room Modal */}
      {shareOpen && (
        <ShareRoomModal
          isOpen={shareOpen}
          onClose={() => setShareOpen(false)}
          mechs={combatMechs}
          activeRoomCode={roomCode}
          localTeam={localTeam}
          hideOpponentInternals={hideOpponentInternals}
          teamAName={teamAName}
          teamBName={teamBName}
          onHostRoom={handleHostRoom}
          onJoinRoom={handleJoinRoom}
          onLeaveRoom={handleLeaveRoom}
          onChangeLocalTeam={setLocalTeam}
          onToggleHideOpponentInternals={setHideOpponentInternals}
        />
      )}

      {/* Account & Cloud-Sync Modal */}
      <AccountModal
        isOpen={accountOpen}
        onClose={() => setAccountOpen(false)}
        user={authUser}
        syncStatus={syncStatus}
        lastSyncedAt={lastSyncedAt}
        syncError={syncError}
        onSignInGoogle={handleSignInGoogle}
        onSignOut={handleSignOut}
        onSyncNow={handleSyncNow}
        onExportBackup={handleExportBackup}
        onImportBackupClick={() => backupInputRef.current?.click()}
      />

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-cockpit-panel/95 border border-cockpit-accent/60 text-cockpit-accent text-sm font-medium shadow-2xl max-w-[92vw] text-center">
          {toast}
        </div>
      )}
    </div>
  );
}
