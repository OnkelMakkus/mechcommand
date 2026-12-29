import { useI18n } from '../../i18n/I18nContext';
import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  FastForward,
  Flame,
  Plus,
  Radio,
  Shield,
  Skull,
  Sun,
  Trash2,
  User,
  Wrench
} from 'lucide-react';
import type { ArmorZone, HitLocation } from '../../types/mech';
import type { CombatMechState, MovementMode, PilotState } from '../../types/combat';
import {
  adjustAmmo,
  applyDamage,
  commitEndPhase,
  deriveCombatStats,
  dismissCritAlert,
  repairZone,
  setAmmo,
  setMovement,
  setOtherHeat,
  setPilotHits,
  setPilotInfo,
  toggleCritHit,
  toggleMoved,
  toggleNoFire,
  togglePhysical,
  toggleTurnDone,
  toggleWeaponFired,
  undoCombatStep
} from '../../engine/combatEngine';
import { MechSilhouette } from './MechSilhouette';
import { DamagePad } from './DamagePad';
import { CritTablePanel } from './CritTablePanel';
import { HeatPilotPanel } from './HeatPilotPanel';

export interface CombatViewProps {
  mechs: CombatMechState[];
  activeMechId: string | null;
  onSelectMech: (instanceId: string) => void;
  onUpdateMech: (updated: CombatMechState) => void;
  onRemoveMech: (instanceId: string) => void;
  onOpenAddMech: () => void;
  onOpenShare: () => void;
  onExportMul: (team?: 'A' | 'B') => void;
  onCommitEndPhaseAll?: () => void;
  localTeam?: 'A' | 'B' | 'BOTH';
  hideOpponentInternals?: boolean;
  roomCode?: string | null;
  wakeLockActive?: boolean;
  onToggleWakeLock?: () => void;
}

type MobileTab = 'armor' | 'heat' | 'crits' | 'pilot';
type RightColumnTab = 'heat' | 'crits' | 'pilot';
type TeamFilter = 'ALL' | 'A' | 'B';

export const CombatView: React.FC<CombatViewProps> = ({
  mechs,
  activeMechId,
  onSelectMech,
  onUpdateMech,
  onRemoveMech,
  onOpenAddMech,
  onOpenShare,
  onExportMul,
  onCommitEndPhaseAll,
  localTeam = 'BOTH',
  hideOpponentInternals = false,
  roomCode = null,
  wakeLockActive = false,
  onToggleWakeLock
}) => {
  const { tr } = useI18n();
  const [teamFilter, setTeamFilter] = useState<TeamFilter>('ALL');
  const [selectedZone, setSelectedZone] = useState<ArmorZone>('CT');
  const [rearView, setRearView] = useState<boolean>(false);
  const [selectedCritLoc, setSelectedCritLoc] = useState<HitLocation>('CT');
  const [mobileTab, setMobileTab] = useState<MobileTab>('armor');
  const [rightTab, setRightTab] = useState<RightColumnTab>('heat');
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [confirmNextTurnAll, setConfirmNextTurnAll] = useState<boolean>(false);
  const [revealInternalsOverride, setRevealInternalsOverride] = useState<boolean>(false);

  const filteredMechs = useMemo(() => {
    if (teamFilter === 'ALL') return mechs;
    return mechs.filter((m) => m.team === teamFilter);
  }, [mechs, teamFilter]);

  const activeMech = useMemo(() => {
    if (mechs.length === 0) return null;
    return (
      mechs.find((m) => m.instanceId === activeMechId) ??
      filteredMechs[0] ??
      mechs[0]
    );
  }, [mechs, activeMechId, filteredMechs]);

  const activeStats = useMemo(
    () => (activeMech ? deriveCombatStats(activeMech) : null),
    [activeMech]
  );

  const isOpponentHidden =
    Boolean(activeMech) &&
    hideOpponentInternals &&
    localTeam !== 'BOTH' &&
    activeMech?.team !== localTeam &&
    !revealInternalsOverride;

  const teamACount = mechs.filter((m) => m.team === 'A').length;
  const teamBCount = mechs.filter((m) => m.team === 'B').length;

  const { aliveCount, readyCount } = useMemo(() => {
    let alive = 0;
    let ready = 0;
    for (const m of mechs) {
      const st = deriveCombatStats(m);
      if (st.isDestroyed) continue;
      alive += 1;
      const firedOrHeld =
        Boolean(m.hasFired) || m.firedWeaponIds.length > 0 || Boolean(m.noFireThisTurn);
      if (Boolean(m.turnDone) || (Boolean(m.hasMoved) && firedOrHeld)) {
        ready += 1;
      }
    }
    return { aliveCount: alive, readyCount: ready };
  }, [mechs]);

  const handleJumpToCrit = (location: HitLocation) => {
    setSelectedCritLoc(location);
    setMobileTab('crits');
    setRightTab('crits');
  };

  // Empty State
  if (mechs.length === 0 || !activeMech || !activeStats) {
    return (
      <div className="mx-auto flex max-w-xl flex-col items-center justify-center rounded-2xl border border-cockpit-border bg-cockpit-panel px-6 py-12 text-center shadow-xl">
        <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-cockpit-amber/40 bg-cockpit-amber/15">
          <Shield className="h-9 w-9 text-cockpit-amber" />
        </div>
        <h2 className="text-xl font-black text-white">{tr('No mechs in combat', 'Keine Mechs im Gefecht')}</h2>
        <p className="mt-2 text-sm text-slate-300">
          {tr('Add BattleMechs from the catalog, the matchmaker or via', 'Füge BattleMechs aus dem Katalog, dem Matchmaker oder per')}{' '}
          <span className="font-mono text-cockpit-cyan">.mtf</span>{tr(' import to start the touch combat tracker.', '-Import hinzu, um den Touch-Gefechtstracker zu starten.')}
        </p>
        <div className="mt-6 flex w-full flex-col gap-3 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={onOpenAddMech}
            className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-cockpit-amber px-5 text-sm font-black text-slate-950 shadow-lg transition active:scale-95 hover:bg-amber-400"
          >
            <Plus className="h-5 w-5" />
            <span>{tr('Add Mech', 'Mech hinzufügen')}</span>
          </button>
          <button
            type="button"
            onClick={onOpenShare}
            className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-cockpit-border bg-cockpit-card px-5 text-sm font-bold text-slate-100 transition active:scale-95 hover:border-cockpit-cyan"
          >
            <Radio className="h-5 w-5 text-cockpit-cyan" />
            <span>{tr('Join Live Room', 'Live-Raum beitreten')}</span>
          </button>
        </div>
      </div>
    );
  }

  // Action wrappers bound to activeMech
  const onApplyDmg = (zone: ArmorZone, amount: number) =>
    onUpdateMech(applyDamage(activeMech, zone, amount));
  const onRepair = (zone: ArmorZone, amount: number, target: 'armor' | 'structure') =>
    onUpdateMech(repairZone(activeMech, zone, amount, target));
  const onUndo = () => onUpdateMech(undoCombatStep(activeMech));
  const onDismissAlert = (alertId: string) =>
    onUpdateMech(dismissCritAlert(activeMech, alertId));
  const onToggleCrit = (loc: HitLocation, slotIndex: number) =>
    onUpdateMech(toggleCritHit(activeMech, loc, slotIndex));
  const onAdjAmmo = (binId: string, delta: number) =>
    onUpdateMech(adjustAmmo(activeMech, binId, delta));
  const onSetAmmoVal = (binId: string, shots: number) =>
    onUpdateMech(setAmmo(activeMech, binId, shots));
  const onMove = (mode: MovementMode, jumpHexes?: number) =>
    onUpdateMech(setMovement(activeMech, mode, jumpHexes));
  const onToggleWep = (weaponId: string) =>
    onUpdateMech(toggleWeaponFired(activeMech, weaponId));
  const onOtherHeat = (val: number) => onUpdateMech(setOtherHeat(activeMech, val));
  const onPilotHits = (hits: number) => onUpdateMech(setPilotHits(activeMech, hits));
  const onPilotInfo = (patch: Partial<PilotState>) =>
    onUpdateMech(setPilotInfo(activeMech, patch));
  const onCommitEnd = () => onUpdateMech(commitEndPhase(activeMech));
  const onToggleMovedAction = () => onUpdateMech(toggleMoved(activeMech));
  const onToggleNoFireAction = () => onUpdateMech(toggleNoFire(activeMech));
  const onTogglePhysicalAction = () => onUpdateMech(togglePhysical(activeMech));
  const onToggleTurnDoneAction = () => onUpdateMech(toggleTurnDone(activeMech));

  const handleTriggerNextTurnAll = () => {
    if (onCommitEndPhaseAll) {
      onCommitEndPhaseAll();
    } else {
      for (const m of mechs) {
        if (!deriveCombatStats(m).isDestroyed) {
          onUpdateMech(commitEndPhase(m));
        }
      }
    }
    setConfirmNextTurnAll(false);
  };

  const renderInternalsHiddenCard = () => (
    <div className="rounded-xl border border-cyan-500/40 bg-cockpit-panel p-6 text-center shadow-lg">
      <EyeOff className="mx-auto mb-2 h-8 w-8 text-cockpit-cyan" />
      <h3 className="text-base font-bold text-white">{tr('Opponent internals hidden', 'Gegner-Interna verborgen')}</h3>
      <p className="mt-1 text-xs text-slate-300">
        {tr('In a live room, unrevealed critical hits and ammo stocks of the opponent are hidden.', 'Im Live-Raum sind unaufgedeckte kritische Treffer und Munitionsvorräte des Gegners ausgeblendet.')}
      </p>
      <button
        type="button"
        onClick={() => setRevealInternalsOverride(true)}
        className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-cockpit-border bg-cockpit-card px-4 text-xs font-bold text-slate-200 hover:border-cockpit-cyan"
      >
        <Eye className="h-4 w-4 text-cockpit-cyan" />
        <span>{tr('Show anyway', 'Trotzdem anzeigen')}</span>
      </button>
    </div>
  );

  return (
    <div className="space-y-3 pb-20 lg:pb-6">
      {/* Top Toolbar: Team Filter + Quick Actions */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cockpit-border bg-cockpit-panel p-2 shadow-md">
        <div className="inline-flex rounded-lg border border-cockpit-border bg-cockpit-bg p-0.5">
          {(
            [
              { id: 'ALL' as const, label: `${tr('All', 'Alle')} (${mechs.length})` },
              { id: 'A' as const, label: `${tr('Team A', 'Team A')} (${teamACount})` },
              { id: 'B' as const, label: `Team B (${teamBCount})` }
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setTeamFilter(f.id)}
              className={`min-h-[44px] rounded-md px-3 text-xs font-bold transition ${
                teamFilter === f.id
                  ? 'bg-cockpit-card text-white shadow'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {aliveCount > 0 &&
            (confirmNextTurnAll ? (
              <div className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/70 bg-emerald-950/80 p-0.5">
                <button
                  type="button"
                  onClick={handleTriggerNextTurnAll}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-emerald-500 px-3 text-xs font-black text-slate-950 transition active:scale-95 hover:bg-emerald-400"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{tr('Confirm All', 'Alle bestätigen')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmNextTurnAll(false)}
                  className="min-h-[40px] rounded-md px-2 text-xs font-bold text-slate-300 hover:text-white"
                >
                  {tr('Cancel', 'Abbr.')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (readyCount >= aliveCount && onCommitEndPhaseAll) {
                    handleTriggerNextTurnAll();
                  } else {
                    setConfirmNextTurnAll(true);
                  }
                }}
                title={tr(
                  'Commit End Phase for all non-destroyed mechs and advance to next turn',
                  'End Phase für alle aktiven Mechs ausführen und nächste Runde starten'
                )}
                className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3 text-xs font-black transition active:scale-95 ${
                  readyCount >= aliveCount
                    ? 'border-emerald-400 bg-emerald-500 text-slate-950 shadow-[0_0_12px_rgba(16,185,129,0.3)] hover:bg-emerald-400'
                    : 'border-emerald-500/50 bg-emerald-950/50 text-emerald-200 hover:border-emerald-400'
                }`}
              >
                <FastForward className="h-4 w-4" />
                <span>{tr('Next Turn (All)', 'Nächste Runde (Alle)')}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-black ${
                    readyCount >= aliveCount
                      ? 'bg-slate-950/20 text-slate-950'
                      : 'bg-cockpit-bg text-emerald-300'
                  }`}
                >
                  {readyCount}/{aliveCount}
                </span>
              </button>
            ))}

          <button
            type="button"
            onClick={onOpenAddMech}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-cockpit-amber px-3 text-xs font-black text-slate-950 transition active:scale-95 hover:bg-amber-400"
          >
            <Plus className="h-4 w-4" />
            <span>Mech</span>
          </button>

          <button
            type="button"
            onClick={onOpenShare}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border px-3 text-xs font-bold transition active:scale-95 ${
              roomCode
                ? 'border-emerald-500/60 bg-emerald-950/60 text-emerald-200'
                : 'border-cockpit-border bg-cockpit-card text-slate-200 hover:border-cockpit-cyan'
            }`}
          >
            <Radio className={`h-4 w-4 ${roomCode ? 'animate-pulse text-emerald-400' : 'text-cockpit-cyan'}`} />
            <span>{roomCode ? `Live: ${roomCode}` : tr('Share', 'Teilen')}</span>
          </button>

          <button
            type="button"
            onClick={() => onExportMul(teamFilter === 'ALL' ? undefined : teamFilter)}
            title={tr('Export as MegaMek .mul', 'Als MegaMek .mul exportieren')}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-cockpit-border bg-cockpit-card px-3 text-xs font-bold text-slate-200 transition active:scale-95 hover:border-cockpit-amber"
          >
            <Download className="h-4 w-4 text-cockpit-amber" />
            <span className="hidden sm:inline">.mul</span>
          </button>

          {onToggleWakeLock && (
            <button
              type="button"
              onClick={onToggleWakeLock}
              title={tr('Keep screen awake at the game table', 'Bildschirm am Spieltisch wach halten')}
              className={`inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border px-2.5 text-xs font-bold transition active:scale-95 ${
                wakeLockActive
                  ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                  : 'border-cockpit-border bg-cockpit-card text-slate-400 hover:text-white'
              }`}
            >
              <Sun className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Horizontal Scrollable Multi-Mech Switcher Strip */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {filteredMechs.map((m) => {
          const st = deriveCombatStats(m);
          const isActive = m.instanceId === activeMech.instanceId;
          const hasCritAlert = m.pendingCritAlerts.length > 0;
          const armorBarColor = st.isDestroyed
            ? 'bg-red-700'
            : st.armorPercent > 60
              ? 'bg-emerald-500'
              : st.armorPercent > 30
                ? 'bg-amber-500'
                : 'bg-red-500';

          const moved = Boolean(m.hasMoved);
          const fired = Boolean(m.hasFired) || m.firedWeaponIds.length > 0;
          const noFire = Boolean(m.noFireThisTurn);
          const phys = Boolean(m.hasPhysical);
          const done = Boolean(m.turnDone);

          const modeShort =
            m.movementMode === 'run'
              ? tr('RUN', 'RENN')
              : m.movementMode === 'walk'
                ? tr('WALK', 'GEH')
                : m.movementMode === 'jump'
                  ? tr('JUMP', 'SPR')
                  : tr('STILL', 'STEH');

          return (
            <button
              key={m.instanceId}
              type="button"
              onClick={() => {
                onSelectMech(m.instanceId);
                setConfirmRemoveId(null);
              }}
              className={`relative flex min-h-[82px] min-w-[184px] max-w-[235px] shrink-0 flex-col justify-between rounded-xl border-2 px-3 py-2 text-left transition active:scale-[0.98] ${
                isActive
                  ? m.team === 'A'
                    ? 'border-cockpit-cyan bg-cockpit-card shadow-[0_0_12px_rgba(56,189,248,0.22)]'
                    : 'border-cockpit-amber bg-cockpit-card shadow-[0_0_12px_rgba(245,158,11,0.22)]'
                  : done || st.isDestroyed
                    ? 'border-emerald-900/60 bg-cockpit-panel/60 opacity-75 hover:opacity-100 hover:border-slate-500'
                    : 'border-cockpit-border bg-cockpit-panel hover:border-slate-500'
              }`}
            >
              {/* Team stripe + Name + Alert */}
              <div className="flex items-start justify-between gap-1.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        m.team === 'A' ? 'bg-cockpit-cyan' : 'bg-cockpit-amber'
                      }`}
                    />
                    <span className="truncate font-mono text-xs font-black text-white">
                      {m.mech.model}
                    </span>
                  </div>
                  <div className="truncate text-[11px] text-slate-400">
                    {m.mech.chassis}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {st.isDestroyed ? (
                    <Skull className="h-4 w-4 text-red-500" />
                  ) : hasCritAlert ? (
                    <AlertTriangle className="h-4 w-4 animate-pulse text-amber-400" />
                  ) : null}
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-bold ${
                      m.heat >= 14
                        ? 'bg-red-600/80 text-white'
                        : m.heat >= 5
                          ? 'bg-amber-500/25 text-amber-300'
                          : 'bg-cockpit-bg text-slate-300'
                    }`}
                  >
                    🔥{m.heat}
                  </span>
                </div>
              </div>

              {/* Turn Status Micro-Row */}
              {!st.isDestroyed && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1 font-mono text-[9px] font-extrabold leading-none">
                  <span
                    className={`rounded px-1.5 py-0.5 ${
                      moved
                        ? 'border border-emerald-500/50 bg-emerald-950/80 text-emerald-300'
                        : 'border border-cockpit-border bg-cockpit-bg text-slate-500'
                    }`}
                  >
                    {moved ? `MOV: ${modeShort} ✓` : 'MOV ?'}
                  </span>

                  <span
                    className={`rounded px-1.5 py-0.5 ${
                      fired
                        ? 'border border-amber-500/60 bg-amber-950/80 text-amber-300'
                        : noFire
                          ? 'border border-cyan-500/60 bg-cyan-950/80 text-cyan-300'
                          : 'border border-cockpit-border bg-cockpit-bg text-slate-500'
                    }`}
                  >
                    {fired
                      ? 'FIRE ✓'
                      : noFire
                        ? tr('NO FIRE', 'KEIN FEUER')
                        : 'FIRE ?'}
                  </span>

                  {phys && (
                    <span className="rounded border border-purple-400/60 bg-purple-950/80 px-1.5 py-0.5 text-purple-300">
                      PHYS ✓
                    </span>
                  )}

                  {done && (
                    <span className="rounded bg-emerald-500 px-1.5 py-0.5 text-slate-950">
                      {tr('DONE', 'FERTIG')} ✓
                    </span>
                  )}
                </div>
              )}

              {/* Mini Armor % Bar */}
              <div className="mt-1.5 flex items-center gap-2">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-900">
                  <div
                    className={`h-full transition-all ${armorBarColor}`}
                    style={{ width: `${st.armorPercent}%` }}
                  />
                </div>
                <span className="font-mono text-[10px] font-bold text-slate-300">
                  {Math.round(st.armorPercent)}%
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Active Mech Compact Status Banner */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-cockpit-border bg-cockpit-card/70 px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span
            className={`rounded px-2 py-0.5 text-xs font-black ${
              activeMech.team === 'A'
                ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
            }`}
          >
            Team {activeMech.team}
          </span>
          <h2 className="text-base font-black text-white">
            {activeMech.mech.fullName}
          </h2>
          <span className="font-mono text-xs text-slate-300">
            {activeMech.mech.tonnage}t • {activeMech.mech.techBase} • BV2{' '}
            <strong className="text-cockpit-amber">{activeMech.adjustedBv2}</strong>
          </span>
          <span className="rounded bg-cockpit-bg px-2 py-0.5 font-mono text-xs font-bold text-cockpit-cyan">
            {tr('Turn', 'Runde')} {activeMech.turn}
          </span>
          {activeStats.isDestroyed && (
            <span className="inline-flex items-center gap-1 rounded bg-red-600 px-2 py-0.5 text-xs font-extrabold text-white">
              <Skull className="h-3.5 w-3.5" />
              {tr('OUT OF ACTION', 'AUSSER GEFECHT')}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {revealInternalsOverride && hideOpponentInternals && (
            <button
              type="button"
              onClick={() => setRevealInternalsOverride(false)}
              className="inline-flex min-h-[44px] items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-950/50 px-2.5 text-xs font-bold text-cyan-200"
            >
              <EyeOff className="h-3.5 w-3.5" />
              <span>{tr('Hide', 'Verbergen')}</span>
            </button>
          )}

          {confirmRemoveId === activeMech.instanceId ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onRemoveMech(activeMech.instanceId);
                  setConfirmRemoveId(null);
                }}
                className="min-h-[44px] rounded-lg bg-red-600 px-3 text-xs font-extrabold text-white"
              >
                {tr('Confirm remove', 'Wirklich entfernen')}
              </button>
              <button
                type="button"
                onClick={() => setConfirmRemoveId(null)}
                className="min-h-[44px] rounded-lg border border-cockpit-border bg-cockpit-panel px-2.5 text-xs font-bold text-slate-300"
              >
                {tr('Cancel', 'Abbrechen')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmRemoveId(activeMech.instanceId)}
              aria-label={tr('Remove mech from combat', 'Mech aus Gefecht entfernen')}
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-cockpit-border bg-cockpit-panel text-slate-400 transition hover:border-red-500/60 hover:text-red-400"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* MOBILE LAYOUT (< lg): 4 clear tabbed views with sticky top bar */}
      <div className="space-y-3 lg:hidden">
        {/* Sticky Mobile Combat Sub-Navigation (never collides with App bottom bar) */}
        <nav
          aria-label={tr('Combat sections', 'Gefechts-Bereiche')}
          className="sticky top-[58px] z-20 rounded-xl border border-cockpit-border bg-cockpit-panel/95 p-1.5 shadow-lg backdrop-blur-md"
        >
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                {
                  id: 'armor' as const,
                  label: tr('Armor', 'Panzerung'),
                  icon: Shield,
                  badge: null
                },
                {
                  id: 'heat' as const,
                  label: tr('Weapons/Heat', 'Waffen/Hitze'),
                  icon: Flame,
                  badge: activeMech.heat > 0 ? `${activeMech.heat}` : null
                },
                {
                  id: 'crits' as const,
                  label: tr('Crits/Ammo', 'Crits/Mun'),
                  icon: Wrench,
                  badge:
                    activeMech.pendingCritAlerts.length > 0
                      ? `!${activeMech.pendingCritAlerts.length}`
                      : null
                },
                {
                  id: 'pilot' as const,
                  label: tr('Pilot', 'Pilot'),
                  icon: User,
                  badge:
                    activeMech.pilot.hits > 0 ? `${activeMech.pilot.hits}/6` : null
                }
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = mobileTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setMobileTab(tab.id)}
                  className={`relative flex min-h-[48px] flex-col items-center justify-center rounded-lg px-1 text-[11px] font-bold transition ${
                    active
                      ? 'bg-cockpit-amber/20 text-cockpit-amber border border-cockpit-amber/50'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Icon className="mb-0.5 h-4 w-4" />
                  <span className="truncate">{tab.label}</span>
                  {tab.badge && (
                    <span className="absolute right-1 top-1 rounded-full bg-red-600 px-1.5 py-0.2 font-mono text-[10px] font-black text-white">
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        {mobileTab === 'armor' && (
          <div className="space-y-3">
            <MechSilhouette
              mechState={activeMech}
              selectedZone={selectedZone}
              onSelectZone={setSelectedZone}
              rearView={rearView}
              onToggleRearView={setRearView}
            />
            <DamagePad
              mechState={activeMech}
              selectedZone={selectedZone}
              onApplyDamage={onApplyDmg}
              onRepairZone={onRepair}
              onUndo={onUndo}
              onJumpToCrit={handleJumpToCrit}
              onDismissCritAlert={onDismissAlert}
            />
          </div>
        )}

        {mobileTab === 'heat' && (
          <HeatPilotPanel
            mechState={activeMech}
            section="heat"
            onSetMovement={onMove}
            onToggleWeapon={onToggleWep}
            onAdjustAmmo={onAdjAmmo}
            onSetOtherHeat={onOtherHeat}
            onSetPilotHits={onPilotHits}
            onSetPilotInfo={onPilotInfo}
            onCommitEndPhase={onCommitEnd}
            onUndo={onUndo}
            hideWeaponsAmmo={isOpponentHidden}
            onToggleMoved={onToggleMovedAction}
            onToggleNoFire={onToggleNoFireAction}
            onTogglePhysical={onTogglePhysicalAction}
            onToggleTurnDone={onToggleTurnDoneAction}
          />
        )}

        {mobileTab === 'crits' &&
          (isOpponentHidden ? (
            renderInternalsHiddenCard()
          ) : (
            <CritTablePanel
              mechState={activeMech}
              selectedLocation={selectedCritLoc}
              onSelectLocation={setSelectedCritLoc}
              onToggleCrit={onToggleCrit}
              onAdjustAmmo={onAdjAmmo}
              onSetAmmo={onSetAmmoVal}
              onUndo={onUndo}
              onDismissCritAlert={onDismissAlert}
            />
          ))}

        {mobileTab === 'pilot' && (
          <HeatPilotPanel
            mechState={activeMech}
            section="pilot"
            onSetMovement={onMove}
            onToggleWeapon={onToggleWep}
            onAdjustAmmo={onAdjAmmo}
            onSetOtherHeat={onOtherHeat}
            onSetPilotHits={onPilotHits}
            onSetPilotInfo={onPilotInfo}
            onCommitEndPhase={onCommitEnd}
            onUndo={onUndo}
            hideWeaponsAmmo={isOpponentHidden}
            onToggleMoved={onToggleMovedAction}
            onToggleNoFire={onToggleNoFireAction}
            onTogglePhysical={onTogglePhysicalAction}
            onToggleTurnDone={onToggleTurnDoneAction}
          />
        )}
      </div>

      {/* TABLET / DESKTOP LAYOUT (>= lg): 2-Column Cockpit Split-View */}
      <div className="hidden lg:grid lg:grid-cols-12 lg:items-start lg:gap-4">
        {/* Left Column: Silhouette + DamagePad ALWAYS visible */}
        <div className="space-y-3 lg:col-span-5">
          <MechSilhouette
            mechState={activeMech}
            selectedZone={selectedZone}
            onSelectZone={setSelectedZone}
            rearView={rearView}
            onToggleRearView={setRearView}
          />
          <DamagePad
            mechState={activeMech}
            selectedZone={selectedZone}
            onApplyDamage={onApplyDmg}
            onRepairZone={onRepair}
            onUndo={onUndo}
            onJumpToCrit={handleJumpToCrit}
            onDismissCritAlert={onDismissAlert}
          />
        </div>

        {/* Right Column: Tabbed Heat/Weapons, Crits/Ammo, Pilot */}
        <div className="space-y-3 lg:col-span-7">
          <div className="grid grid-cols-3 gap-2 rounded-xl border border-cockpit-border bg-cockpit-panel p-1.5 shadow-md">
            {(
              [
                {
                  id: 'heat' as const,
                  label: tr('Weapons & Heat', 'Waffen & Hitze'),
                  icon: Flame,
                  badge: `🔥 ${activeMech.heat}`
                },
                {
                  id: 'crits' as const,
                  label: tr('Critical Hits & Ammo', 'Crits & Munition'),
                  icon: Crosshair,
                  badge:
                    activeMech.pendingCritAlerts.length > 0
                      ? `${activeMech.pendingCritAlerts.length} ${tr('warn.', 'Warn.')}`
                      : null
                },
                {
                  id: 'pilot' as const,
                  label: tr('Pilot & Status', 'Pilot & Status'),
                  icon: User,
                  badge: `${activeMech.pilot.gunnery}/${activeMech.pilot.piloting}`
                }
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = rightTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setRightTab(tab.id)}
                  className={`flex min-h-[48px] items-center justify-center gap-2 rounded-lg px-3 text-sm font-bold transition ${
                    active
                      ? 'bg-cockpit-amber text-slate-950 shadow'
                      : 'text-slate-300 hover:bg-cockpit-card hover:text-white'
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{tab.label}</span>
                  {tab.badge && (
                    <span
                      className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-extrabold ${
                        active
                          ? 'bg-slate-950/20 text-slate-950'
                          : tab.id === 'crits'
                            ? 'bg-red-600 text-white'
                            : 'bg-cockpit-bg text-slate-300'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {rightTab === 'heat' && (
            <HeatPilotPanel
              mechState={activeMech}
              section="heat"
              onSetMovement={onMove}
              onToggleWeapon={onToggleWep}
              onAdjustAmmo={onAdjAmmo}
              onSetOtherHeat={onOtherHeat}
              onSetPilotHits={onPilotHits}
              onSetPilotInfo={onPilotInfo}
              onCommitEndPhase={onCommitEnd}
              onUndo={onUndo}
              hideWeaponsAmmo={isOpponentHidden}
            />
          )}

          {rightTab === 'crits' &&
            (isOpponentHidden ? (
              renderInternalsHiddenCard()
            ) : (
              <CritTablePanel
                mechState={activeMech}
                selectedLocation={selectedCritLoc}
                onSelectLocation={setSelectedCritLoc}
                onToggleCrit={onToggleCrit}
                onAdjustAmmo={onAdjAmmo}
                onSetAmmo={onSetAmmoVal}
                onUndo={onUndo}
                onDismissCritAlert={onDismissAlert}
              />
            ))}

          {rightTab === 'pilot' && (
            <HeatPilotPanel
              mechState={activeMech}
              section="pilot"
              onSetMovement={onMove}
              onToggleWeapon={onToggleWep}
              onAdjustAmmo={onAdjAmmo}
              onSetOtherHeat={onOtherHeat}
              onSetPilotHits={onPilotHits}
              onSetPilotInfo={onPilotInfo}
              onCommitEndPhase={onCommitEnd}
              onUndo={onUndo}
              hideWeaponsAmmo={isOpponentHidden}
            />
          )}
        </div>
      </div>
    </div>
  );
};
