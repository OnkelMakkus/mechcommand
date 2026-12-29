import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Crosshair,
  Download,
  Radio,
  Search,
  Share2,
  Shield,
  Swords,
  Upload,
  Wrench
} from 'lucide-react';
import type { CombatMechState } from './types/combat';
import type { MatchupResult, PhysicalMiniature } from './types/hangar';
import type { MechCatalogSummary, MechRecord } from './types/mech';
import type { FirebaseConfigSettings } from './types/session';
import { loadCatalogIndex, loadFullMech } from './services/catalogService';
import {
  addForcePack,
  deleteCustomMech,
  deleteMiniature,
  exportFullBackupJson,
  getCustomMechs,
  getHangar,
  importFullBackupJson,
  importMiniaturesBatch,
  loadCombatSession,
  resetToDefaultHangar,
  saveCombatSession,
  saveCustomMech,
  saveMiniature,
  seedDefaultHangarIfEmpty
} from './services/db';
import {
  createLiveRoom,
  decodeSharePayload,
  joinLiveRoom,
  pushRoomUpdate
} from './services/share';
import { createCombatMech } from './engine/combatEngine';
import { exportMtf, parseMtf } from './engine/mtf';
import { exportMul, parseMul } from './engine/mul';
import { CombatView } from './components/combat/CombatView';
import { HangarView } from './components/hangar/HangarView';
import { MatchmakerView } from './components/hangar/MatchmakerView';
import { MechBrowserView } from './components/browser/MechBrowserView';
import { MechLabView } from './components/mechlab/MechLabView';
import { ShareRoomModal } from './components/share/ShareRoomModal';

type AppTab = 'combat' | 'matchmaker' | 'hangar' | 'browser' | 'mechlab';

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
  const [activeTab, setActiveTab] = useState<AppTab>('combat');
  const [catalog, setCatalog] = useState<MechCatalogSummary[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [hangar, setHangar] = useState<PhysicalMiniature[]>([]);
  const [customMechs, setCustomMechs] = useState<MechRecord[]>([]);
  const [combatMechs, setCombatMechs] = useState<CombatMechState[]>([]);
  const [activeMechId, setActiveMechId] = useState<string | null>(null);
  const [labInitialMech, setLabInitialMech] = useState<MechRecord | null>(null);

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

  const resolveMechById = useCallback(
    async (mechId: string, provided?: MechRecord): Promise<MechRecord | null> => {
      if (provided) return provided;
      const custom = customMechs.find((m) => m.id === mechId);
      if (custom) return custom;
      return loadFullMech(mechId);
    },
    [customMechs]
  );

  // Initial load: Catalog + IndexedDB + Share URL hash
  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      try {
        const [idx, loadedHangar, loadedCustom, loadedSession] = await Promise.all([
          loadCatalogIndex().catch(() => [] as MechCatalogSummary[]),
          seedDefaultHangarIfEmpty().catch(() => [] as PhysicalMiniature[]),
          getCustomMechs().catch(() => [] as MechRecord[]),
          loadCombatSession().catch(() => [] as CombatMechState[])
        ]);

        if (cancelled) return;
        setCatalog(idx);
        setHangar(loadedHangar);
        setCustomMechs(loadedCustom);
        setCombatMechs(loadedSession);
        if (loadedSession.length > 0) {
          setActiveMechId(loadedSession[0].instanceId);
        }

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
              window.history.replaceState(null, '', window.location.pathname + window.location.search);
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

  // Persist combat session & sync to Firebase room when active
  const commitCombatChange = useCallback(
    (nextMechs: CombatMechState[]) => {
      setCombatMechs(nextMechs);
      void saveCombatSession(nextMechs);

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
    [roomCode, teamAName, teamBName, hideOpponentInternals]
  );

  // Screen Wake Lock toggle (Android Chrome / supported browsers)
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
      showToast(`${full.fullName} zu Team ${team} hinzugefügt`);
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
      downloadTextFile(`mekcommand-${suffix}.mul`, xml, 'application/xml;charset=utf-8');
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
    },
    []
  );

  const handleDeleteMiniature = useCallback(async (id: string) => {
    await deleteMiniature(id);
    const refreshed = await getHangar();
    setHangar(refreshed);
  }, []);

  const handleAddForcePack = useCallback(
    async (packId: string) => {
      const refreshed = await addForcePack(packId);
      setHangar(refreshed);
      showToast('ForcePack zum Hangar hinzugefügt!');
    },
    [showToast]
  );

  const handleImportMiniatures = useCallback(
    async (minis: PhysicalMiniature[], mode: 'append' | 'replace') => {
      const refreshed = await importMiniaturesBatch(minis, mode);
      setHangar(refreshed);
      const total = minis.reduce((s, m) => s + m.quantity, 0);
      showToast(
        mode === 'replace'
          ? `Hangar ersetzt (${total} Miniaturen geladen)`
          : `${total} Miniaturen zum Hangar hinzugefügt`
      );
    },
    [showToast]
  );

  const handleResetDefaultHangar = useCallback(async () => {
    const refreshed = await resetToDefaultHangar();
    setHangar(refreshed);
    showToast(`Deine Sammlung (${refreshed.length} Miniaturen) geladen!`);
  }, [showToast]);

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
      showToast(`${chassis} im Miniaturen-Hangar gespeichert`);
    },
    [hangar, handleSaveMiniature, showToast]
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
        showToast('Konnte keine Mechs aus dem Matchup laden.');
        return;
      }
      commitCombatChange(instances);
      setActiveMechId(instances[0].instanceId);
      setActiveTab('combat');
      showToast(`1v1 Matchup geladen (${matchup.teamA.length} vs ${matchup.teamB.length})`);
    },
    [buildCombatFromMatchup, commitCombatChange, showToast]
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
        showToast('Mech konnte nicht ins Labor geladen werden.');
        return;
      }
      setLabInitialMech(full);
      setActiveTab('mechlab');
      showToast(`${full.fullName} im MechLab geöffnet`);
    },
    [resolveMechById, showToast]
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
    [combatMechs, commitCombatChange, showToast]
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
      showToast(`Custom Mech gespeichert: ${mech.fullName} (BV2 ${mech.bv2})`);
    },
    [showToast]
  );

  const handleDeleteCustomMech = useCallback(
    async (id: string) => {
      await deleteCustomMech(id);
      const refreshed = await getCustomMechs();
      setCustomMechs(refreshed);
      showToast('Custom Mech gelöscht');
    },
    [showToast]
  );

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
    downloadTextFile('mekcommand-backup.json', json, 'application/json;charset=utf-8');
    showToast('Komplettes Backup heruntergeladen');
  }, [showToast]);

  const handleImportBackup = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        await importFullBackupJson(text);
        const [h, c, s] = await Promise.all([
          getHangar(),
          getCustomMechs(),
          loadCombatSession()
        ]);
        setHangar(h);
        setCustomMechs(c);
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
        label: 'Gefecht',
        shortLabel: 'Gefecht',
        icon: <Crosshair className="w-5 h-5" />,
        badge: combatMechs.length || undefined
      },
      {
        id: 'matchmaker',
        label: '1v1 Match',
        shortLabel: '1v1',
        icon: <Swords className="w-5 h-5" />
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
    [combatMechs.length, hangar, customMechs.length]
  );


  return (
    <div className="min-h-screen flex flex-col bg-cockpit-bg text-slate-100">
      {/* Top Header */}
      <header className="sticky top-0 z-30 bg-cockpit-panel/95 backdrop-blur border-b border-cockpit-border px-3 py-2">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 text-amber-400" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold tracking-wide text-slate-100 truncate">
                  MEK<span className="text-amber-400">COMMAND</span>
                </h1>
                {roomCode && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                    <Radio className="w-3 h-3 animate-pulse" />
                    {roomCode}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">
                {catalogLoading
                  ? 'Lade MegaMek-Katalog...'
                  : `${catalog.length.toLocaleString('de-DE')} Mechs offline bereit`}
              </p>
            </div>
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden md:flex items-center gap-1 bg-cockpit-bg/80 p-1 rounded-xl border border-cockpit-border">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium transition min-h-[40px] ${
                    active
                      ? 'bg-amber-500 text-slate-950 font-semibold shadow'
                      : 'text-slate-300 hover:bg-cockpit-card hover:text-white'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span
                      className={`text-[11px] px-1.5 py-0.2 rounded-full font-mono ${
                        active
                          ? 'bg-slate-950/20 text-slate-950'
                          : 'bg-cockpit-panel text-amber-300'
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
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setShareOpen(true)}
              className="flex items-center gap-1.5 px-3 py-2 min-h-[42px] rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-500/40 text-cyan-300 text-xs sm:text-sm font-semibold transition"
              title="Mit Kumpel teilen (QR / Live-Raum)"
            >
              <Share2 className="w-4 h-4" />
              <span className="hidden sm:inline">Teilen</span>
            </button>

            <button
              onClick={handleExportBackup}
              className="p-2.5 min-h-[42px] min-w-[42px] rounded-lg bg-cockpit-card hover:bg-slate-700 border border-cockpit-border text-slate-300 transition hidden sm:flex items-center justify-center"
              title="Lokales Backup exportieren (JSON)"
            >
              <Download className="w-4 h-4" />
            </button>
            <button
              onClick={() => backupInputRef.current?.click()}
              className="p-2.5 min-h-[42px] min-w-[42px] rounded-lg bg-cockpit-card hover:bg-slate-700 border border-cockpit-border text-slate-300 transition hidden sm:flex items-center justify-center"
              title="Backup importieren (JSON)"
            >
              <Upload className="w-4 h-4" />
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
      <main className="flex-1 w-full max-w-7xl mx-auto px-2 sm:px-4 pt-3 pb-24 md:pb-6">
        {activeTab === 'combat' && (
          <CombatView
            mechs={combatMechs}
            activeMechId={activeMechId}
            onSelectMech={setActiveMechId}
            onUpdateMech={handleUpdateMech}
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
            onGoToHangar={() => setActiveTab('hangar')}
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

      {/* Mobile Bottom Navigation Bar (Pixel 6 / Phone Thumb-Friendly) */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-cockpit-panel/95 backdrop-blur border-t border-cockpit-border px-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] pt-1">
        <div className="grid grid-cols-5 gap-1">
          {navItems.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`relative flex flex-col items-center justify-center py-1.5 rounded-lg min-h-[52px] transition ${
                  active
                    ? 'bg-amber-500/20 text-amber-400 font-semibold'
                    : 'text-slate-400 active:bg-cockpit-card'
                }`}
              >
                {item.icon}
                <span className="text-[11px] mt-0.5 leading-none">{item.shortLabel}</span>
                {item.badge !== undefined && (
                  <span className="absolute top-1 right-2 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-slate-950 text-[10px] font-bold flex items-center justify-center">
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

      {/* Toast Notification */}
      {toast && (
        <div className="fixed bottom-20 md:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-900/95 border border-amber-500/50 text-amber-200 text-sm font-medium shadow-2xl max-w-[92vw] text-center">
          {toast}
        </div>
      )}
    </div>
  );
}
