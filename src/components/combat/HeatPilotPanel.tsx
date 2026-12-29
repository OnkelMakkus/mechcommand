import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Flame,
  Footprints,
  HeartPulse,
  Minus,
  Plus,
  ShieldAlert,
  Swords,
  User,
  X
} from 'lucide-react';
import type { AmmoBin, MechWeaponMount } from '../../types/mech';
import type { CombatMechState, MovementMode, PilotState } from '../../types/combat';
import { deriveCombatStats, getMovementTmm, HEAT_SCALE_EFFECTS } from '../../engine/combatEngine';
import { calculateAdjustedBv2, getPilotSkillPresets } from '../../engine/bv2';
import {
  DEFAULT_GATOR_CONTEXT,
  calculateGatorForWeapon,
  getWeaponClusterInfo,
  type GatorTargetContext
} from '../../engine/combatRules';
import { CombatRulesAssistant, type ClusterRequest } from './CombatRulesAssistant';
import { useI18n } from '../../i18n/I18nContext';

export interface HeatPilotPanelProps {
  mechState: CombatMechState;
  section?: 'all' | 'heat' | 'pilot';
  onSetMovement: (mode: MovementMode, jumpHexes?: number) => void;
  onToggleWeapon: (weaponId: string) => void;
  onAdjustAmmo: (ammoBinId: string, delta: number) => void;
  onSetOtherHeat: (otherHeat: number) => void;
  onSetPilotHits: (hits: number) => void;
  onSetPilotInfo: (patch: Partial<PilotState>) => void;
  onCommitEndPhase: () => void;
  onUndo: () => void;
  hideWeaponsAmmo?: boolean;
  onToggleMoved?: () => void;
  onToggleNoFire?: () => void;
  onTogglePhysical?: () => void;
  onToggleTurnDone?: () => void;
}

const PILOT_HIT_LABELS = [
  { hit: 1, target: '3+' },
  { hit: 2, target: '5+' },
  { hit: 3, target: '7+' },
  { hit: 4, target: '10+' },
  { hit: 5, target: '11+' },
  { hit: 6, target: 'DEAD' }
];

function isWeaponDestroyed(state: CombatMechState, weapon: MechWeaponMount): boolean {
  if (state.destroyedLocations[weapon.location]) return true;
  const locSlots = state.mech.criticals[weapon.location] ?? [];
  return locSlots.some((slot) => {
    if (slot.weaponMountId !== weapon.id) return false;
    const hit = state.critHits[`${weapon.location}:${slot.slotIndex}`];
    return hit === 'pending' || hit === 'committed';
  });
}

function findMatchingAmmoBins(state: CombatMechState, weapon: MechWeaponMount): AmmoBin[] {
  if (!weapon.ammoType) return [];
  const norm = weapon.ammoType.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!norm) return [];
  return state.mech.ammoBins.filter((bin) => {
    const binNorm = bin.ammoType.toLowerCase().replace(/[^a-z0-9]/g, '');
    return binNorm.includes(norm) || norm.includes(binNorm);
  });
}

export const HeatPilotPanel: React.FC<HeatPilotPanelProps> = ({
  mechState,
  section = 'all',
  onSetMovement,
  onToggleWeapon,
  onAdjustAmmo,
  onSetOtherHeat,
  onSetPilotHits,
  onSetPilotInfo,
  onCommitEndPhase,
  hideWeaponsAmmo = false,
  onToggleMoved,
  onToggleNoFire,
  onTogglePhysical,
  onToggleTurnDone
}) => {
  const { tr } = useI18n();
  const [showScaleTable, setShowScaleTable] = useState(false);
  const [assistantOn, setAssistantOn] = useState(false);
  const [gatorCtx, setGatorCtx] = useState<GatorTargetContext>({ ...DEFAULT_GATOR_CONTEXT });
  const [clusterRequest, setClusterRequest] = useState<ClusterRequest | null>(null);
  const [dismissedTurnSummary, setDismissedTurnSummary] = useState<number | null>(null);

  const stats = useMemo(() => deriveCombatStats(mechState), [mechState]);
  const adjustedBv2 = useMemo(
    () =>
      calculateAdjustedBv2(
        mechState.mech.bv2,
        mechState.pilot.gunnery,
        mechState.pilot.piloting
      ),
    [mechState.mech.bv2, mechState.pilot.gunnery, mechState.pilot.piloting]
  );

  const showHeatSection = section === 'all' || section === 'heat';
  const showPilotSection = section === 'all' || section === 'pilot';

  const summary = mechState.lastTurnSummary;
  const showSummaryToast =
    summary && dismissedTurnSummary !== summary.turnNumber;

  const jumpHeatDisplay =
    mechState.movementMode === 'jump'
      ? Math.max(3, mechState.jumpHexes || 1)
      : Math.max(3, stats.effectiveJumpMP);

  const ownTmm = getMovementTmm(
    mechState.movementMode,
    mechState.jumpHexes,
    stats.effectiveWalkMP,
    stats.effectiveRunMP
  );

  const movementLabelMap: Record<MovementMode, string> = {
    still: tr('Still', 'Stehen'),
    walk: tr('Walk', 'Gehen'),
    run: tr('Run', 'Rennen'),
    jump: tr('Jump', 'Springen')
  };

  const firedCount = mechState.firedWeaponIds.length;
  const hasMovedFlag = Boolean(mechState.hasMoved);
  const hasFiredFlag = Boolean(mechState.hasFired) || firedCount > 0;
  const noFireFlag = Boolean(mechState.noFireThisTurn);
  const hasPhysicalFlag = Boolean(mechState.hasPhysical);
  const turnDoneFlag = Boolean(mechState.turnDone);

  const handleMovementSelect = (mode: MovementMode) => {
    if (mode === 'jump') {
      const hexes =
        mechState.jumpHexes > 0
          ? Math.min(mechState.jumpHexes, stats.effectiveJumpMP)
          : Math.min(3, stats.effectiveJumpMP) || 1;
      onSetMovement('jump', hexes);
    } else {
      onSetMovement(mode);
    }
  };

  return (
    <div className="space-y-3">
      {/* Turn Summary Toast */}
      {showSummaryToast && (
        <div className="rounded-xl border border-emerald-500/60 bg-emerald-950/60 p-3 text-sm text-emerald-100 shadow-md">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
              <div>
                <div className="font-bold text-emerald-200">
                  {tr(`Turn ${summary.turnNumber} complete`, `Runde ${summary.turnNumber} abgeschlossen`)}
                </div>
                <div className="mt-0.5 text-xs text-emerald-100/90">
                  {tr('Heat', 'Hitze')}: +{summary.heatAdded} / −{summary.heatDissipated} {tr('dissipated', 'Kühlung')} →{' '}
                  <strong className="font-mono text-white">{summary.newHeat} {tr('Heat', 'Hitze')}</strong>
                </div>
                {summary.newlyDestroyedLocations.length > 0 && (
                  <div className="mt-1 text-xs font-bold text-red-300">
                    {tr('Destroyed locations', 'Zerstörte Zonen')}: {summary.newlyDestroyedLocations.join(', ')}
                  </div>
                )}
                {summary.newlyDestroyedWeapons.length > 0 && (
                  <div className="mt-0.5 text-xs text-amber-200">
                    {tr('Destroyed weapons', 'Zerstörte Waffen')}: {summary.newlyDestroyedWeapons.join(', ')}
                  </div>
                )}
                {summary.alerts.length > 0 && (
                  <ul className="mt-1 list-disc pl-4 text-xs text-amber-200">
                    {summary.alerts.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDismissedTurnSummary(summary.turnNumber)}
              aria-label={tr('Close summary', 'Zusammenfassung schließen')}
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-emerald-300 hover:bg-emerald-900/60"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {showHeatSection && (
        <>
          {/* Turn Status Checklist Bar */}
          <div className="rounded-xl border border-cockpit-border bg-cockpit-panel p-2.5 shadow-lg">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                {tr('Turn Action Checklist', 'Runden-Aktionsstatus')} ({tr('Turn', 'Runde')}{' '}
                {mechState.turn})
              </span>
              {hasMovedFlag && (
                <span className="rounded bg-cockpit-bg px-2 py-0.5 font-mono text-[11px] font-bold text-cockpit-cyan">
                  TMM +{ownTmm}
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {/* 1. Moved */}
              <button
                type="button"
                onClick={() => {
                  if (onToggleMoved) {
                    onToggleMoved();
                  } else {
                    onSetMovement(mechState.movementMode);
                  }
                }}
                aria-pressed={hasMovedFlag}
                className={`flex min-h-[48px] items-center justify-between gap-1.5 rounded-xl border px-2.5 py-1.5 text-left transition active:scale-95 ${
                  hasMovedFlag
                    ? 'border-emerald-500/70 bg-emerald-950/60 text-emerald-200 shadow-[0_0_10px_rgba(16,185,129,0.16)]'
                    : 'border-cockpit-border bg-cockpit-card text-slate-300 hover:border-slate-500'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-xs font-extrabold">
                    <Footprints className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{tr('Moved', 'Bewegt')}</span>
                  </div>
                  <div className="truncate font-mono text-[10px] text-slate-300">
                    {hasMovedFlag
                      ? `${movementLabelMap[mechState.movementMode]} ✓`
                      : tr('Tap to confirm', 'Bestätigen')}
                  </div>
                </div>
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-black ${
                    hasMovedFlag
                      ? 'bg-emerald-500 text-slate-950'
                      : 'border border-cockpit-border bg-cockpit-bg text-slate-500'
                  }`}
                >
                  {hasMovedFlag ? <Check className="h-3.5 w-3.5" /> : '?'}
                </span>
              </button>

              {/* 2. Fired / No Fire */}
              <button
                type="button"
                onClick={() => onToggleNoFire?.()}
                disabled={!onToggleNoFire}
                aria-pressed={hasFiredFlag || noFireFlag}
                title={tr(
                  'Tap to toggle holding fire (No Fire) — clears active weapons when turned on',
                  'Tippen für Feuerverzicht (Kein Feuer) — setzt aktive Waffen zurück'
                )}
                className={`flex min-h-[48px] items-center justify-between gap-1.5 rounded-xl border px-2.5 py-1.5 text-left transition active:scale-95 disabled:opacity-60 ${
                  hasFiredFlag
                    ? 'border-cockpit-amber bg-amber-950/60 text-amber-200 shadow-[0_0_10px_rgba(245,158,11,0.18)]'
                    : noFireFlag
                      ? 'border-cockpit-cyan bg-cyan-950/60 text-cyan-200 shadow-[0_0_10px_rgba(56,189,248,0.18)]'
                      : 'border-cockpit-border bg-cockpit-card text-slate-300 hover:border-slate-500'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-xs font-extrabold">
                    {noFireFlag ? (
                      <Ban className="h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <Flame className="h-3.5 w-3.5 shrink-0" />
                    )}
                    <span className="truncate">
                      {hasFiredFlag
                        ? `${tr('Fired', 'Feuer')} (${firedCount})`
                        : noFireFlag
                          ? tr('No Fire', 'Kein Feuer')
                          : tr('No Fire', 'Kein Feuer')}
                    </span>
                  </div>
                  <div className="truncate font-mono text-[10px] text-slate-300">
                    {hasFiredFlag
                      ? tr('Tap = No Fire', 'Tippen = Kein Feuer')
                      : noFireFlag
                        ? tr('Holding fire ✓', 'Feuerverzicht ✓')
                        : tr('Hold fire / weapons', 'Feuerverzicht')}
                  </div>
                </div>
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-black ${
                    hasFiredFlag
                      ? 'bg-cockpit-amber text-slate-950'
                      : noFireFlag
                        ? 'bg-cockpit-cyan text-slate-950'
                        : 'border border-cockpit-border bg-cockpit-bg text-slate-500'
                  }`}
                >
                  {hasFiredFlag || noFireFlag ? <Check className="h-3.5 w-3.5" /> : '?'}
                </span>
              </button>

              {/* 3. Physical */}
              <button
                type="button"
                onClick={() => onTogglePhysical?.()}
                disabled={!onTogglePhysical}
                aria-pressed={hasPhysicalFlag}
                className={`flex min-h-[48px] items-center justify-between gap-1.5 rounded-xl border px-2.5 py-1.5 text-left transition active:scale-95 disabled:opacity-60 ${
                  hasPhysicalFlag
                    ? 'border-purple-400/80 bg-purple-950/60 text-purple-200 shadow-[0_0_10px_rgba(192,132,252,0.18)]'
                    : 'border-cockpit-border bg-cockpit-card text-slate-300 hover:border-slate-500'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-xs font-extrabold">
                    <Swords className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{tr('Physical', 'Nahkampf')}</span>
                  </div>
                  <div className="truncate font-mono text-[10px] text-slate-300">
                    {hasPhysicalFlag
                      ? tr('Kick/Punch ✓', 'Tritt/Schlag ✓')
                      : tr('Optional melee', 'Optional')}
                  </div>
                </div>
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-black ${
                    hasPhysicalFlag
                      ? 'bg-purple-400 text-slate-950'
                      : 'border border-cockpit-border bg-cockpit-bg text-slate-500'
                  }`}
                >
                  {hasPhysicalFlag ? <Check className="h-3.5 w-3.5" /> : '–'}
                </span>
              </button>

              {/* 4. Turn Done */}
              <button
                type="button"
                onClick={() => onToggleTurnDone?.()}
                disabled={!onToggleTurnDone}
                aria-pressed={turnDoneFlag}
                className={`flex min-h-[48px] items-center justify-between gap-1.5 rounded-xl border px-2.5 py-1.5 text-left transition active:scale-95 disabled:opacity-60 ${
                  turnDoneFlag
                    ? 'border-emerald-400 bg-emerald-600/30 text-emerald-100 shadow-[0_0_12px_rgba(52,211,153,0.22)]'
                    : 'border-cockpit-border bg-cockpit-card text-slate-300 hover:border-emerald-500/50'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1 text-xs font-extrabold">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{tr('Turn Done', 'Fertig')}</span>
                  </div>
                  <div className="truncate font-mono text-[10px] text-slate-300">
                    {turnDoneFlag
                      ? tr('Ready ✓', 'Bereit ✓')
                      : tr('Mark finished', 'Abschließen')}
                  </div>
                </div>
                <span
                  className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[11px] font-black ${
                    turnDoneFlag
                      ? 'bg-emerald-400 text-slate-950'
                      : 'border border-cockpit-border bg-cockpit-bg text-slate-500'
                  }`}
                >
                  {turnDoneFlag ? <Check className="h-3.5 w-3.5" /> : '○'}
                </span>
              </button>
            </div>
          </div>

          {/* Movement Selection */}
          <div className="rounded-xl border border-cockpit-border bg-cockpit-panel p-3 shadow-lg">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
                <Footprints className="h-4 w-4 text-cockpit-cyan" />
                <span>{tr('Movement this turn', 'Bewegung diese Runde')}</span>
              </div>
              <div className="font-mono text-xs text-slate-300">
                {tr('Effective', 'Effektiv')}:{' '}
                <span className="font-bold text-cockpit-cyan">
                  {stats.effectiveWalkMP}/{stats.effectiveRunMP}/{stats.effectiveJumpMP}
                </span>{' '}
                MP
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  {
                    mode: 'still' as const,
                    label: tr('Still', 'Stehen'),
                    heat: '+0',
                    mp: '0 MP',
                    disabled: false
                  },
                  {
                    mode: 'walk' as const,
                    label: tr('Walk', 'Gehen'),
                    heat: '+1',
                    mp: `${stats.effectiveWalkMP} MP`,
                    disabled: stats.effectiveWalkMP <= 0
                  },
                  {
                    mode: 'run' as const,
                    label: tr('Run', 'Rennen'),
                    heat: '+2',
                    mp: `${stats.effectiveRunMP} MP`,
                    disabled: stats.effectiveRunMP <= 0
                  },
                  {
                    mode: 'jump' as const,
                    label: tr('Jump', 'Springen'),
                    heat: `+${jumpHeatDisplay}`,
                    mp: `${stats.effectiveJumpMP} MP`,
                    disabled: stats.effectiveJumpMP <= 0
                  }
                ] as const
              ).map((item) => {
                const active = mechState.movementMode === item.mode;
                return (
                  <button
                    key={item.mode}
                    type="button"
                    disabled={item.disabled}
                    onClick={() => handleMovementSelect(item.mode)}
                    className={`flex min-h-[54px] flex-col items-center justify-center rounded-xl border px-2 py-1.5 transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 ${
                      active
                        ? 'border-cockpit-amber bg-cockpit-amber text-slate-950 shadow-md'
                        : 'border-cockpit-border bg-cockpit-card text-slate-200 hover:border-slate-500'
                    }`}
                  >
                    <span className="text-sm font-extrabold">{item.label}</span>
                    <span
                      className={`font-mono text-[11px] font-bold ${
                        active ? 'text-slate-900' : 'text-slate-400'
                      }`}
                    >
                      {item.heat} • {item.mp}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Jump Hex Stepper */}
            {mechState.movementMode === 'jump' && stats.effectiveJumpMP > 0 && (
              <div className="mt-2.5 flex items-center justify-between rounded-lg border border-cockpit-amber/40 bg-cockpit-bg/70 px-3 py-2">
                <div>
                  <div className="text-xs font-bold text-cockpit-amber">{tr('Jump Hexes', 'Sprung-Felder (Hexes)')}</div>
                  <div className="text-[11px] text-slate-400">
                    {tr(`Min. 3 heat when jumping (max. ${stats.effectiveJumpMP} hexes)`, `Min. 3 Hitze beim Springen (max. ${stats.effectiveJumpMP} Felder)`)}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onSetMovement('jump', Math.max(1, (mechState.jumpHexes || 1) - 1))
                    }
                    disabled={(mechState.jumpHexes || 1) <= 1}
                    aria-label={tr('Decrease jump hexes', 'Sprungfelder verringern')}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-cockpit-border bg-cockpit-card text-white active:scale-95 disabled:opacity-40"
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="min-w-[36px] text-center font-mono text-lg font-black text-cockpit-amber">
                    {mechState.jumpHexes || 1}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onSetMovement(
                        'jump',
                        Math.min(stats.effectiveJumpMP, (mechState.jumpHexes || 1) + 1)
                      )
                    }
                    disabled={(mechState.jumpHexes || 1) >= stats.effectiveJumpMP}
                    aria-label={tr('Increase jump hexes', 'Sprungfelder erhöhen')}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-cockpit-border bg-cockpit-card text-white active:scale-95 disabled:opacity-40"
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Kampf-Assistent (GATOR, Cluster/Raketen, Trefferzonen & PSR) */}
          <button
            type="button"
            onClick={() => setAssistantOn((v) => !v)}
            aria-pressed={assistantOn}
            className={`flex min-h-[52px] w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-left transition active:scale-[0.99] ${
              assistantOn
                ? 'border-cockpit-accent bg-cockpit-accent/20 text-cockpit-accent shadow-[0_0_12px_rgba(34,197,94,0.2)]'
                : 'border-cockpit-accent/60 bg-cockpit-panel text-slate-100 hover:bg-cockpit-card'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <Crosshair className="h-5 w-5 shrink-0 text-cockpit-accent" />
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-black uppercase tracking-wider truncate">
                  {tr('Combat Assistant: GATOR · Missiles/Cluster · Hit Locations & PSR', 'Kampf-Assistent: GATOR · Raketen/Cluster · Zonen & PSR')}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {assistantOn
                    ? tr('Active: target numbers (TN & %) + cluster buttons appear on each weapon', 'Aktiv: Zielwerte (TN & %) + Cluster-Buttons erscheinen direkt bei jeder Waffe')
                    : tr('Tap for GATOR calculator, 2D6 missile hits, hit locations & PSR', 'Antippen für GATOR-Rechner, 2D6-Missile-Treffer, Trefferzonen & PSR')}
                </div>
              </div>
            </div>
            <span
              className={`shrink-0 rounded px-2.5 py-1 font-mono text-xs font-black uppercase ${
                assistantOn
                  ? 'bg-cockpit-accent text-slate-950'
                  : 'border border-cockpit-accent/50 bg-cockpit-bg text-cockpit-accent'
              }`}
            >
              {assistantOn ? tr('ON', 'EIN') : tr('OPEN', 'ÖFFNEN')}
            </span>
          </button>
          {assistantOn && (
            <CombatRulesAssistant
              mechState={mechState}
              ctx={gatorCtx}
              onCtxChange={setGatorCtx}
              clusterRequest={clusterRequest}
            />
          )}

          {/* Weapons Firing List */}
          <div className="rounded-xl border border-cockpit-border bg-cockpit-panel p-3 shadow-lg">
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
                <Crosshair className="h-4 w-4 text-cockpit-amber" />
                <span>{tr(`Weapons & Heat (${mechState.firedWeaponIds.length} firing)`, `Waffen-Feuer-Liste (${mechState.firedWeaponIds.length} aktiv)`)}</span>
              </div>
              <span className="font-mono text-xs font-bold text-amber-400">
                +{stats.weaponHeat} {tr('Heat', 'Hitze')}
              </span>
            </div>

            {mechState.mech.weapons.length === 0 ? (
              <div className="rounded-lg border border-dashed border-cockpit-border p-4 text-center text-xs text-slate-400">
                {tr('No weapons mounted.', 'Keine Waffen montiert.')}
              </div>
            ) : (
              <div className="space-y-1.5">
                {mechState.mech.weapons.map((w) => {
                  const destroyed = !hideWeaponsAmmo && isWeaponDestroyed(mechState, w);
                  const fired = mechState.firedWeaponIds.includes(w.id);
                  const matchingBins = hideWeaponsAmmo
                    ? []
                    : findMatchingAmmoBins(mechState, w);
                  const totalAmmo = matchingBins.reduce(
                    (sum, bin) => sum + (mechState.ammoRemaining[bin.id] ?? bin.shotsMax),
                    0
                  );
                  const spendableBin = matchingBins.find(
                    (bin) => (mechState.ammoRemaining[bin.id] ?? bin.shotsMax) > 0
                  );

                  return (
                    <div
                      key={w.id}
                      role={destroyed ? undefined : 'button'}
                      tabIndex={destroyed ? undefined : 0}
                      onClick={() => {
                        if (!destroyed) onToggleWeapon(w.id);
                      }}
                      onKeyDown={(e) => {
                        if (!destroyed && (e.key === 'Enter' || e.key === ' ')) {
                          e.preventDefault();
                          onToggleWeapon(w.id);
                        }
                      }}
                      className={`flex min-h-[56px] items-center justify-between gap-2 rounded-xl border px-3 py-2 transition ${
                        destroyed
                          ? 'cursor-not-allowed border-red-900/50 bg-red-950/20 opacity-50'
                          : fired
                            ? 'cursor-pointer border-cockpit-amber bg-amber-950/60 shadow-[0_0_12px_rgba(245,158,11,0.18)]'
                            : 'cursor-pointer border-cockpit-border bg-cockpit-card/80 hover:border-slate-500 active:scale-[0.99]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-sm font-bold ${
                              destroyed
                                ? 'line-through text-red-300'
                                : fired
                                  ? 'text-amber-200'
                                  : 'text-white'
                            }`}
                          >
                            {w.name}
                          </span>
                          <span className="rounded bg-cockpit-bg px-1.5 py-0.5 font-mono text-[10px] font-bold text-cockpit-cyan">
                            {w.location}
                            {w.rear ? ' (R)' : ''}
                          </span>
                          {w.oneShot && (
                            <span className="rounded bg-purple-500/20 px-1.5 py-0.5 text-[10px] font-bold text-purple-300">
                              OS
                            </span>
                          )}
                          {destroyed && (
                            <span className="rounded bg-red-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              {tr('DESTROYED', 'ZERSTÖRT')}
                            </span>
                          )}
                        </div>

                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono text-[11px] text-slate-300">
                          <span className="text-amber-300">{tr('Heat', 'Hitze')}: {w.heat}</span>
                          <span className="text-emerald-300">
                            DMG: {w.damageText ?? w.damage}
                          </span>
                          <span className="text-slate-400">
                            {tr('RNG', 'RW')}: {w.minRange > 0 ? `${w.minRange}/` : '—/'}
                            {w.shortRange}/{w.mediumRange}/{w.longRange}
                            {assistantOn && !destroyed && (() => {
                              const g = calculateGatorForWeapon(mechState, w, gatorCtx);
                              const band = { short: 'S', medium: 'M', long: 'L', out: tr('OUT', 'AUSSEN') }[g.rangeBand];
                              return (
                                <span className="ml-2 rounded bg-cyan-900/60 px-1.5 py-0.5 font-bold text-cockpit-cyan" title={g.breakdown.join(' ')}>
                                  {g.totalTargetNumber === null
                                    ? band
                                    : `TN ${g.totalTargetNumber} • ${g.hitProbabilityPercent}% • ${band}`}
                                </span>
                              );
                            })()}
                          </span>
                        </div>
                      </div>

                      {/* Right side: Optional 1-tap ammo spend + Fired state */}
                      <div className="flex shrink-0 items-center gap-1.5">
                        {assistantOn && !destroyed && getWeaponClusterInfo(w) && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setClusterRequest({ weaponId: w.id, nonce: Date.now() });
                            }}
                            className="min-h-[44px] min-w-[44px] rounded-lg border border-cockpit-cyan bg-cyan-900/40 px-2.5 text-[11px] font-bold text-cockpit-cyan transition active:scale-95"
                          >
                            Cluster
                          </button>
                        )}
                        {!hideWeaponsAmmo && matchingBins.length > 0 && (
                          <button
                            type="button"
                            disabled={!spendableBin || destroyed}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (spendableBin) onAdjustAmmo(spendableBin.id, -1);
                            }}
                            title={tr('Spend 1 round', '1 Schuss verbrauchen')}
                            className="flex min-h-[44px] flex-col items-center justify-center rounded-lg border border-cockpit-border bg-cockpit-bg px-2.5 text-[11px] font-bold text-slate-200 transition active:scale-95 hover:border-cockpit-cyan disabled:opacity-35"
                          >
                            <span className="font-mono text-xs text-cockpit-cyan">
                              {totalAmmo}
                            </span>
                            <span className="text-[10px] text-slate-400">{tr('-1 rd.', '-1 Sch.')}</span>
                          </button>
                        )}

                        <div
                          className={`flex h-9 w-9 items-center justify-center rounded-lg border font-bold ${
                            fired
                              ? 'border-amber-300 bg-cockpit-amber text-slate-950'
                              : 'border-cockpit-border bg-cockpit-bg text-slate-500'
                          }`}
                        >
                          <Flame className="h-4 w-4" />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Heat Preview & Scale */}
          <div className="rounded-xl border border-cockpit-border bg-cockpit-panel p-3 shadow-lg">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
                <Flame className="h-4 w-4 text-orange-400" />
                <span>{tr('Heat Preview & Heat Scale (0–30)', 'Hitze-Vorschau & Heat Scale (0–30)')}</span>
              </div>
              <span className="font-mono text-sm font-black text-white">
                {tr('Current', 'Aktuell')}: <span className="text-amber-400">{mechState.heat}</span> → {tr('New', 'Neu')}:{' '}
                <span
                  className={
                    stats.projectedHeat >= 19
                      ? 'text-red-400'
                      : stats.projectedHeat >= 14
                        ? 'text-orange-400'
                        : stats.projectedHeat >= 5
                          ? 'text-amber-300'
                          : 'text-emerald-400'
                  }
                >
                  {stats.projectedHeat}
                </span>
              </span>
            </div>

            {/* Formula Bar */}
            <div className="mb-3 grid grid-cols-3 gap-1.5 rounded-lg border border-cockpit-border/80 bg-cockpit-bg/80 p-2 text-center font-mono text-xs sm:grid-cols-7">
              <div>
                <div className="text-[10px] text-slate-400">{tr('Current', 'Aktuell')}</div>
                <div className="font-bold text-slate-200">{mechState.heat}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">{tr('+Move', '+Beweg.')}</div>
                <div className="font-bold text-cyan-300">+{stats.movementHeat}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">{tr('+Weapons', '+Waffen')}</div>
                <div className="font-bold text-amber-300">+{stats.weaponHeat}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">+Engine</div>
                <div className="font-bold text-red-300">+{stats.engineHeat}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">{tr('+Other', '+Sonst.')}</div>
                <div className="font-bold text-orange-300">+{mechState.otherHeat}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">{tr('−Dissip.', '−Kühlung')}</div>
                <div className="font-bold text-emerald-400">
                  −{stats.effectiveHeatDissipation}
                </div>
              </div>
              <div className="col-span-3 rounded bg-cockpit-card py-0.5 sm:col-span-1">
                <div className="text-[10px] text-slate-400">= {tr('New', 'Neu')}</div>
                <div className="text-sm font-black text-white">{stats.projectedHeat}</div>
              </div>
            </div>

            {/* Other Heat Stepper */}
            <div className="mb-3 flex items-center justify-between rounded-lg border border-cockpit-border/70 bg-cockpit-card/50 px-3 py-1.5">
              <span className="text-xs font-semibold text-slate-300">
                {tr('Other heat (fire, flamer, plasma)', 'Sonstige Hitze (Feuer, Flamer, Plasma)')}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSetOtherHeat(Math.max(0, mechState.otherHeat - 1))}
                  disabled={mechState.otherHeat <= 0}
                  aria-label={tr('Decrease other heat', 'Sonstige Hitze verringern')}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-cockpit-border bg-cockpit-bg text-white active:scale-95 disabled:opacity-40"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="min-w-[28px] text-center font-mono text-base font-black text-orange-300">
                  {mechState.otherHeat}
                </span>
                <button
                  type="button"
                  onClick={() => onSetOtherHeat(mechState.otherHeat + 1)}
                  aria-label={tr('Increase other heat', 'Sonstige Hitze erhöhen')}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-cockpit-border bg-cockpit-bg text-white active:scale-95"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Visual Heat Gauge 0-30 */}
            <div className="mb-2.5">
              <div className="relative h-4 w-full overflow-hidden rounded-full bg-slate-900 border border-cockpit-border">
                <div
                  className="h-full bg-gradient-to-r from-emerald-500 via-amber-500 to-red-600 transition-all duration-300"
                  style={{ width: `${Math.min(100, (stats.projectedHeat / 30) * 100)}%` }}
                />
                {/* Current heat marker */}
                <div
                  className="absolute top-0 bottom-0 w-1 bg-white shadow"
                  style={{ left: `${Math.min(100, (mechState.heat / 30) * 100)}%` }}
                  title={`${tr('Current heat', 'Aktuelle Hitze')}: ${mechState.heat}`}
                />
              </div>
              <div className="mt-1 flex justify-between font-mono text-[10px] text-slate-400">
                <span>0</span>
                <span>5</span>
                <span>10</span>
                <span>15</span>
                <span>20</span>
                <span>25</span>
                <span>30</span>
              </div>
            </div>

            {/* Active Heat Effects Summary */}
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              <div
                className={`rounded-lg border px-2 py-1.5 text-xs ${
                  stats.activeHeatEffects.movementPenalty > 0
                    ? 'border-amber-500/60 bg-amber-950/50 text-amber-200'
                    : 'border-cockpit-border/60 bg-cockpit-bg/50 text-slate-500'
                }`}
              >
                <div className="text-[10px] uppercase">{tr('Movement', 'Bewegung')}</div>
                <div className="font-mono font-black">
                  {stats.activeHeatEffects.movementPenalty > 0
                    ? `−${stats.activeHeatEffects.movementPenalty} MP`
                    : tr('Normal', 'Normal')}
                </div>
              </div>

              <div
                className={`rounded-lg border px-2 py-1.5 text-xs ${
                  stats.activeHeatEffects.toHitPenalty > 0
                    ? 'border-orange-500/60 bg-orange-950/50 text-orange-200'
                    : 'border-cockpit-border/60 bg-cockpit-bg/50 text-slate-500'
                }`}
              >
                <div className="text-[10px] uppercase">{tr('To-Hit Mod.', 'Treffer-Malus')}</div>
                <div className="font-mono font-black">
                  {stats.activeHeatEffects.toHitPenalty > 0
                    ? `+${stats.activeHeatEffects.toHitPenalty}`
                    : '±0'}
                </div>
              </div>

              <div
                className={`rounded-lg border px-2 py-1.5 text-xs ${
                  stats.activeHeatEffects.shutdownTarget !== null
                    ? 'border-red-500/70 bg-red-950/60 text-red-200'
                    : 'border-cockpit-border/60 bg-cockpit-bg/50 text-slate-500'
                }`}
              >
                <div className="text-[10px] uppercase">Shutdown</div>
                <div className="font-mono font-black">
                  {stats.activeHeatEffects.shutdownTarget === null
                    ? tr('Safe', 'Sicher')
                    : stats.activeHeatEffects.shutdownTarget >= 99
                      ? 'AUTO!'
                      : `2D6 ≥ ${stats.activeHeatEffects.shutdownTarget}+`}
                </div>
              </div>

              <div
                className={`rounded-lg border px-2 py-1.5 text-xs ${
                  stats.activeHeatEffects.ammoExplosionTarget !== null
                    ? 'border-red-500 bg-red-950/80 text-red-100'
                    : 'border-cockpit-border/60 bg-cockpit-bg/50 text-slate-500'
                }`}
              >
                <div className="text-[10px] uppercase">{tr('Ammo Explosion', 'Mun-Explosion')}</div>
                <div className="font-mono font-black">
                  {stats.activeHeatEffects.ammoExplosionTarget === null
                    ? tr('Safe', 'Sicher')
                    : `2D6 ≥ ${stats.activeHeatEffects.ammoExplosionTarget}+`}
                </div>
              </div>
            </div>

            {/* Expandable Full Heat Scale */}
            <button
              type="button"
              onClick={() => setShowScaleTable((v) => !v)}
              className="mt-2 flex min-h-[44px] w-full items-center justify-between rounded-lg border border-cockpit-border/60 bg-cockpit-bg/40 px-3 text-xs font-semibold text-slate-300 hover:text-white"
            >
              <span>{tr('Heat Scale Table (0–30)', 'Heat Scale Tabelle (0–30)')} {showScaleTable ? tr('hide', 'ausblenden') : tr('show', 'anzeigen')}</span>
              {showScaleTable ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>

            {showScaleTable && (
              <div className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2">
                {HEAT_SCALE_EFFECTS.map((ef) => {
                  const active = stats.projectedHeat >= ef.level;
                  return (
                    <div
                      key={`${ef.level}-${ef.group}`}
                      className={`flex items-center justify-between rounded-md border px-2.5 py-1 text-xs ${
                        active
                          ? ef.group === 'ammo' || ef.group === 'shutdown'
                            ? 'border-red-500/70 bg-red-950/60 font-bold text-red-200'
                            : 'border-amber-500/60 bg-amber-950/50 font-bold text-amber-200'
                          : 'border-cockpit-border/40 bg-cockpit-bg/40 text-slate-400'
                      }`}
                    >
                      <span className="font-mono font-bold">{tr('Heat', 'Hitze')} {ef.level}</span>
                      <span>{ef.label}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {showPilotSection && (
        <div className="rounded-xl border border-cockpit-border bg-cockpit-panel p-3.5 shadow-lg">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
              <User className="h-4 w-4 text-cockpit-cyan" />
              <span>{tr('Pilot & Pilot Damage', 'Pilot & Pilotenschaden')}</span>
            </div>
            <span className="rounded-full border border-cockpit-amber/40 bg-cockpit-amber/15 px-2.5 py-0.5 font-mono text-xs font-black text-cockpit-amber">
              BV2: {adjustedBv2}
            </span>
          </div>

          {/* Pilot Name + Gunnery/Piloting Steppers */}
          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-400">
                {tr('Pilot Name', 'Pilotenname')}
              </label>
              <input
                type="text"
                value={mechState.pilot.name}
                onChange={(e) => onSetPilotInfo({ name: e.target.value })}
                placeholder={tr('MechWarrior...', 'MechKrieger...')}
                className="min-h-[44px] w-full rounded-lg border border-cockpit-border bg-cockpit-bg px-3 text-sm font-semibold text-white placeholder-slate-500 focus:border-cockpit-amber focus:outline-none"
              />
            </div>

            {/* Gunnery */}
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-400">
                {tr('Gunnery', 'Schießen (Gunnery)')}
              </label>
              <div className="flex items-center justify-between rounded-lg border border-cockpit-border bg-cockpit-bg p-1">
                <button
                  type="button"
                  onClick={() =>
                    onSetPilotInfo({ gunnery: Math.max(0, mechState.pilot.gunnery - 1) })
                  }
                  disabled={mechState.pilot.gunnery <= 0}
                  aria-label={tr('Decrease Gunnery', 'Gunnery verringern')}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md bg-cockpit-card text-white active:scale-95 disabled:opacity-40"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="font-mono text-lg font-black text-cockpit-cyan">
                  {mechState.pilot.gunnery}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onSetPilotInfo({ gunnery: Math.min(8, mechState.pilot.gunnery + 1) })
                  }
                  disabled={mechState.pilot.gunnery >= 8}
                  aria-label={tr('Increase Gunnery', 'Gunnery erhöhen')}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md bg-cockpit-card text-white active:scale-95 disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Piloting */}
            <div>
              <label className="mb-1 block text-[11px] font-semibold uppercase text-slate-400">
                {tr('Piloting', 'Steuern (Piloting)')}
              </label>
              <div className="flex items-center justify-between rounded-lg border border-cockpit-border bg-cockpit-bg p-1">
                <button
                  type="button"
                  onClick={() =>
                    onSetPilotInfo({ piloting: Math.max(0, mechState.pilot.piloting - 1) })
                  }
                  disabled={mechState.pilot.piloting <= 0}
                  aria-label={tr('Decrease Piloting', 'Piloting verringern')}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md bg-cockpit-card text-white active:scale-95 disabled:opacity-40"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="font-mono text-lg font-black text-cockpit-cyan">
                  {mechState.pilot.piloting}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onSetPilotInfo({ piloting: Math.min(8, mechState.pilot.piloting + 1) })
                  }
                  disabled={mechState.pilot.piloting >= 8}
                  aria-label={tr('Increase Piloting', 'Piloting erhöhen')}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md bg-cockpit-card text-white active:scale-95 disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* IS / Clan skill presets */}
          <div className="mb-4">
            <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase text-slate-400">
              <span>{tr('Skill Tiers', 'Skillset-Stufen')}</span>
              <span className="rounded-full border border-cockpit-border bg-cockpit-bg px-2 py-0.5 font-mono text-cockpit-cyan">
                {mechState.mech.techBase === 'Clan' ? 'Clan Standard 3/4' : 'Inner Sphere Standard 4/5'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {getPilotSkillPresets(mechState.mech.techBase).map((p) => {
                const active = mechState.pilot.gunnery === p.gunnery && mechState.pilot.piloting === p.piloting;
                return (
                  <button
                    key={p.tier}
                    type="button"
                    onClick={() => onSetPilotInfo({ gunnery: p.gunnery, piloting: p.piloting })}
                    className={`min-h-[44px] rounded-lg border px-2 text-xs font-bold transition active:scale-95 ${
                      active
                        ? 'border-cockpit-cyan bg-cyan-900/50 text-cockpit-cyan'
                        : 'border-cockpit-border bg-cockpit-bg text-slate-200 hover:border-cockpit-cyan'
                    }`}
                  >
                    {p.label} <span className="font-mono">{p.gunnery}/{p.piloting}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 6 Big Pilot Hit Tap Boxes */}
          <div className="mb-3">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="flex items-center gap-1 font-semibold text-slate-300">
                <HeartPulse className="h-4 w-4 text-red-400" />
                {tr('Pilot Hits', 'Pilotentreffer')} ({mechState.pilot.hits}/6)
              </span>
              <span className="font-mono text-xs font-bold text-amber-300">
                {mechState.pilot.hits === 0
                  ? tr('Unhurt', 'Unverletzt')
                  : mechState.pilot.hits >= 6
                    ? tr('PILOT DEAD', 'PILOT TOT')
                    : `${tr('Consciousness', 'Bewusstsein')}: 2D6 ≥ ${stats.consciousnessTarget}+`}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {PILOT_HIT_LABELS.map(({ hit, target }) => {
                const filled = mechState.pilot.hits >= hit;
                const isFatal = hit === 6;
                return (
                  <button
                    key={hit}
                    type="button"
                    onClick={() =>
                      onSetPilotHits(mechState.pilot.hits === hit ? hit - 1 : hit)
                    }
                    className={`flex min-h-[56px] flex-col items-center justify-center rounded-xl border transition active:scale-95 ${
                      filled
                        ? isFatal
                          ? 'border-red-400 bg-red-700 text-white shadow-[0_0_12px_rgba(239,68,68,0.4)]'
                          : 'border-red-500 bg-red-950/80 text-red-100'
                        : 'border-cockpit-border bg-cockpit-card text-slate-300 hover:border-red-500/50'
                    }`}
                  >
                    <span className="font-mono text-base font-black">{hit}</span>
                    <span
                      className={`text-[11px] font-bold ${
                        filled ? 'text-amber-200' : 'text-slate-400'
                      }`}
                    >
                      {target}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Conscious Toggle */}
          <div className="flex items-center justify-between rounded-lg border border-cockpit-border/70 bg-cockpit-card/50 px-3 py-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              {mechState.pilot.conscious ? (
                <ShieldAlert className="h-4 w-4 text-emerald-400" />
              ) : (
                <AlertTriangle className="h-4 w-4 animate-pulse text-red-400" />
              )}
              {tr('Consciousness Status', 'Bewusstseins-Status')}
            </span>
            <button
              type="button"
              onClick={() => onSetPilotInfo({ conscious: !mechState.pilot.conscious })}
              className={`min-h-[44px] rounded-lg px-4 text-xs font-extrabold transition active:scale-95 ${
                mechState.pilot.conscious
                  ? 'bg-emerald-600/25 text-emerald-300 border border-emerald-500/50'
                  : 'bg-red-600 text-white shadow'
              }`}
            >
              {mechState.pilot.conscious ? tr('Conscious', 'Bei Bewusstsein') : tr('UNCONSCIOUS', 'BEWUSSTLOS')}
            </button>
          </div>
        </div>
      )}

      {/* Prominent Commit End Phase Button */}
      <button
        type="button"
        onClick={onCommitEndPhase}
        className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 text-base font-black text-slate-950 shadow-lg shadow-amber-950/40 transition active:scale-[0.98] hover:from-amber-400 hover:to-orange-400"
      >
        <CheckCircle2 className="h-5 w-5" />
        <span>
          {tr(`End Phase (Turn ${mechState.turn}) → Heat ${stats.projectedHeat}`, `Runde ${mechState.turn} abschließen (End Phase) → Hitze ${stats.projectedHeat}`)}
        </span>
      </button>
    </div>
  );
};
