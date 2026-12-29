import React from 'react';
import {
  AlertTriangle,
  Crosshair,
  Flame,
  Minus,
  Plus,
  ShieldCheck,
  Skull,
  Undo2,
  X
} from 'lucide-react';
import { ALL_HIT_LOCATIONS, type CritSlotEntry, type HitLocation } from '../../types/mech';
import type { CombatMechState } from '../../types/combat';
import { deriveCombatStats } from '../../engine/combatEngine';
import { useI18n } from '../../i18n/I18nContext';
import {
  getLocationLabel,
  getShortLocationLabel,
  isQuadConfig
} from './combatLabels';

export interface CritTablePanelProps {
  mechState: CombatMechState;
  selectedLocation: HitLocation;
  onSelectLocation: (loc: HitLocation) => void;
  onToggleCrit: (location: HitLocation, slotIndex: number) => void;
  onAdjustAmmo: (ammoBinId: string, delta: number) => void;
  onSetAmmo: (ammoBinId: string, shots: number) => void;
  onUndo: () => void;
  onDismissCritAlert: (alertId: string) => void;
}

function getKindBadge(
  kind: CritSlotEntry['kind'],
  tr: (en: string, de: string) => string
): { label: string; className: string } {
  switch (kind) {
    case 'system':
      return { label: 'SYS', className: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30' };
    case 'actuator':
      return { label: tr('ACT', 'AKT'), className: 'bg-slate-600/30 text-slate-300 border-slate-500/30' };
    case 'weapon':
      return { label: tr('WPN', 'WAF'), className: 'bg-amber-500/20 text-amber-300 border-amber-500/30' };
    case 'ammo':
      return { label: tr('AMM', 'MUN'), className: 'bg-red-500/20 text-red-300 border-red-500/30' };
    case 'heatsink':
      return { label: 'HS', className: 'bg-sky-500/20 text-sky-300 border-sky-500/30' };
    case 'jumpjet':
      return { label: 'JJ', className: 'bg-purple-500/20 text-purple-300 border-purple-500/30' };
    case 'equipment':
      return { label: tr('EQP', 'AUS'), className: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' };
    case 'structure_armor':
      return { label: 'STR', className: 'bg-slate-800 text-slate-500 border-slate-700' };
    default:
      return { label: tr('EMPTY', 'LEER'), className: 'bg-slate-900 text-slate-600 border-slate-800' };
  }
}

export const CritTablePanel: React.FC<CritTablePanelProps> = ({
  mechState,
  selectedLocation,
  onSelectLocation,
  onToggleCrit,
  onAdjustAmmo,
  onUndo,
  onDismissCritAlert
}) => {
  const { tr, lang } = useI18n();
  const isQuad = isQuadConfig(mechState.mech.config);
  const stats = deriveCombatStats(mechState);
  const slots = mechState.mech.criticals[selectedLocation] ?? [];
  const isLocDestroyed = Boolean(mechState.destroyedLocations[selectedLocation]);
  const hasCaseHere = Boolean(mechState.mech.hasCase?.[selectedLocation]);

  const locationAlerts = mechState.pendingCritAlerts.filter(
    (a) => a.location === selectedLocation
  );

  // Build lookup for ammo bins
  const ammoBinMap = new Map(mechState.mech.ammoBins.map((b) => [b.id, b]));

  const countLocationCrits = (loc: HitLocation) => {
    const locSlots = mechState.mech.criticals[loc] ?? [];
    let pending = 0;
    let committed = 0;
    for (const s of locSlots) {
      const status = mechState.critHits[`${loc}:${s.slotIndex}`];
      if (status === 'pending') pending += 1;
      else if (status === 'committed') committed += 1;
    }
    const alerts = mechState.pendingCritAlerts.filter((a) => a.location === loc).length;
    return { pending, committed, alerts };
  };

  const renderSystemPips = (
    label: string,
    hits: number,
    max: number,
    dangerAtMax: boolean
  ) => (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-cockpit-border/80 bg-cockpit-card/70 px-2.5 py-1.5">
      <span className="text-xs font-semibold text-slate-300">{label}</span>
      <div className="flex items-center gap-1">
        {Array.from({ length: max }).map((_, idx) => {
          const isHit = idx < hits;
          return (
            <span
              key={idx}
              className={`h-3 w-3 rounded-full border transition-colors ${
                isHit
                  ? dangerAtMax && hits >= max
                    ? 'border-red-300 bg-red-500 shadow-[0_0_6px_#ef4444]'
                    : 'border-amber-300 bg-amber-500'
                  : 'border-slate-600 bg-slate-900'
              }`}
            />
          );
        })}
        <span
          className={`ml-1 font-mono text-xs font-bold ${
            hits >= max
              ? 'text-red-400'
              : hits > 0
                ? 'text-amber-300'
                : 'text-slate-400'
          }`}
        >
          {hits}/{max}
        </span>
      </div>
    </div>
  );

  const renderSlotBlock = (title: string, blockSlots: CritSlotEntry[], startNumber: number) => {
    if (blockSlots.length === 0) return null;

    return (
      <div className="rounded-xl border border-cockpit-border bg-cockpit-card/40 p-2.5">
        <div className="mb-2 flex items-center justify-between px-1">
          <span className="text-xs font-extrabold uppercase tracking-wider text-cockpit-cyan">
            {title}
          </span>
          <span className="text-[11px] text-slate-400">{tr('Tap = mark crit', 'Tippen = Crit markieren')}</span>
        </div>

        <div className="space-y-1">
          {blockSlots.map((slot, idx) => {
            const key = `${selectedLocation}:${slot.slotIndex}`;
            const critStatus = mechState.critHits[key];
            const isPending = critStatus === 'pending';
            const isCommitted = critStatus === 'committed';
            const canTap = slot.crittable && !isCommitted;

            // Multi-slot visual grouping
            const prevSlot = idx > 0 ? blockSlots[idx - 1] : null;
            const nextSlot = idx < blockSlots.length - 1 ? blockSlots[idx + 1] : null;
            const groupedWithPrev = Boolean(slot.groupId && prevSlot?.groupId === slot.groupId);
            const groupedWithNext = Boolean(slot.groupId && nextSlot?.groupId === slot.groupId);
            const isGrouped = groupedWithPrev || groupedWithNext;

            const badge = getKindBadge(slot.kind, tr);
            const ammoBin = slot.ammoBinId ? ammoBinMap.get(slot.ammoBinId) : undefined;
            const ammoRemaining = ammoBin
              ? (mechState.ammoRemaining[ammoBin.id] ?? ammoBin.shotsMax)
              : 0;

            return (
              <div
                key={slot.slotIndex}
                className={`relative flex min-h-[48px] items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 transition ${
                  groupedWithPrev ? '-mt-0.5 rounded-t-sm border-t-dashed' : ''
                } ${groupedWithNext ? 'rounded-b-sm' : ''} ${
                  isGrouped ? 'border-l-4 border-l-cockpit-cyan/70' : ''
                } ${
                  !slot.crittable
                    ? 'cursor-not-allowed border-slate-800/80 bg-slate-950/40 opacity-45'
                    : isCommitted
                      ? 'border-red-900/80 bg-red-950/40 text-slate-400'
                      : isPending
                        ? 'border-amber-400 bg-amber-950/60 text-amber-100 shadow-[0_0_10px_rgba(245,158,11,0.2)]'
                        : 'cursor-pointer border-cockpit-border bg-cockpit-panel hover:border-cockpit-amber/70 active:scale-[0.99]'
                }`}
                role={canTap ? 'button' : undefined}
                tabIndex={canTap ? 0 : undefined}
                onClick={() => {
                  if (canTap) {
                    onToggleCrit(selectedLocation, slot.slotIndex);
                  }
                }}
                onKeyDown={(e) => {
                  if (canTap && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onToggleCrit(selectedLocation, slot.slotIndex);
                  }
                }}
              >
                {/* Left: Roll index + Kind + Name */}
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <span
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded font-mono text-xs font-black ${
                      isPending
                        ? 'bg-amber-500 text-slate-950'
                        : isCommitted
                          ? 'bg-red-800 text-red-200'
                          : 'bg-cockpit-bg text-slate-400'
                    }`}
                  >
                    {startNumber + idx}
                  </span>

                  <span
                    className={`shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold ${badge.className}`}
                  >
                    {badge.label}
                  </span>

                  <span
                    className={`truncate text-sm font-semibold ${
                      isCommitted
                        ? 'line-through text-red-300/70'
                        : isPending
                          ? 'text-amber-200'
                          : !slot.crittable
                            ? 'text-slate-500'
                            : 'text-slate-100'
                    }`}
                  >
                    {slot.name}
                  </span>
                </div>

                {/* Right: Ammo controls OR Crit status badge */}
                <div className="flex shrink-0 items-center gap-1.5">
                  {ammoBin && (
                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      {hasCaseHere ? (
                        <span
                          title={tr('Protected by CASE', 'Durch CASE geschützt')}
                          className="inline-flex items-center gap-0.5 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300"
                        >
                          <ShieldCheck className="h-3 w-3" />
                          CASE
                        </span>
                      ) : ammoBin.explosive && ammoRemaining > 0 ? (
                        <span
                          title={tr('Explosive ammo (no CASE)', 'Explosive Munition (kein CASE)')}
                          className="inline-flex items-center rounded bg-red-500/20 px-1 py-0.5 text-[10px] font-bold text-red-300"
                        >
                          <Flame className="h-3 w-3" />
                        </span>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => onAdjustAmmo(ammoBin.id, -1)}
                        disabled={ammoRemaining <= 0}
                        aria-label={tr('Use 1 shot', '1 Schuss verbrauchen')}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-cockpit-border bg-cockpit-bg text-slate-200 transition active:scale-95 hover:border-cockpit-amber disabled:opacity-35"
                      >
                        <Minus className="h-4 w-4" />
                      </button>

                      <span className="min-w-[48px] text-center font-mono text-xs font-black text-white">
                        {ammoRemaining}/{ammoBin.shotsMax}
                      </span>

                      <button
                        type="button"
                        onClick={() => onAdjustAmmo(ammoBin.id, 1)}
                        disabled={ammoRemaining >= ammoBin.shotsMax}
                        aria-label={tr('Add 1 shot', '1 Schuss hinzufügen')}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-cockpit-border bg-cockpit-bg text-slate-200 transition active:scale-95 hover:border-cockpit-cyan disabled:opacity-35"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  )}

                  {isPending && (
                    <span className="rounded-md bg-amber-500 px-2 py-0.5 text-[11px] font-extrabold text-slate-950">
                      CRIT
                    </span>
                  )}
                  {isCommitted && (
                    <span className="rounded-md bg-red-900/90 px-2 py-0.5 text-[11px] font-extrabold text-red-200">
                      {tr('DESTROYED', 'ZERSTÖRT')}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const firstHalf = slots.slice(0, 6);
  const secondHalf = slots.slice(6, 12);

  return (
    <div className="space-y-3">
      {/* Compact System Summary Bar */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {renderSystemPips(tr('Engine', 'Engine'), stats.engineHits, 3, true)}
        {renderSystemPips('Gyro', stats.gyroHits, 2, true)}
        {renderSystemPips(tr('Sensors', 'Sensoren'), stats.sensorHits, 2, false)}
        {renderSystemPips(tr('Life Supp.', 'Lebenserh.'), stats.lifeSupportHit ? 1 : 0, 1, false)}
      </div>

      {/* Location Selector Pills */}
      <div className="rounded-xl border border-cockpit-border bg-cockpit-panel p-3 shadow-lg">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-300">
            <Crosshair className="h-4 w-4 text-cockpit-amber" />
            <span>{tr('Critical Hits & Ammo', 'Kritische Treffer & Munition')}</span>
          </div>
          <button
            type="button"
            onClick={onUndo}
            disabled={mechState.undoStack.length === 0}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-cockpit-border bg-cockpit-card px-3 text-xs font-bold text-slate-200 transition active:scale-95 hover:border-cockpit-amber disabled:opacity-40"
          >
            <Undo2 className="h-3.5 w-3.5 text-cockpit-amber" />
            <span>{tr('Undo', 'Rückgängig')}</span>
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-8">
          {ALL_HIT_LOCATIONS.map((loc) => {
            const counts = countLocationCrits(loc);
            const active = selectedLocation === loc;
            const destroyed = Boolean(mechState.destroyedLocations[loc]);
            const totalCrits = counts.pending + counts.committed;

            return (
              <button
                key={loc}
                type="button"
                onClick={() => onSelectLocation(loc)}
                className={`relative flex min-h-[48px] flex-col items-center justify-center rounded-xl border px-1 text-xs font-black transition active:scale-95 ${
                  active
                    ? 'border-cockpit-amber bg-cockpit-amber/20 text-cockpit-amber shadow-sm'
                    : destroyed
                      ? 'border-red-900 bg-red-950/40 text-red-400'
                      : 'border-cockpit-border bg-cockpit-card text-slate-200 hover:border-slate-500'
                }`}
              >
                <span className={destroyed ? 'line-through' : ''}>
                  {getShortLocationLabel(loc, isQuad)}
                </span>
                {totalCrits > 0 && (
                  <span
                    className={`mt-0.5 rounded px-1 font-mono text-[10px] ${
                      counts.pending > 0
                        ? 'bg-amber-500 text-slate-950'
                        : 'bg-red-800 text-red-100'
                    }`}
                  >
                    {totalCrits}
                  </span>
                )}
                {counts.alerts > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 w-4 animate-bounce items-center justify-center rounded-full bg-red-500 text-[10px] font-black text-white">
                    !
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Selected Location Header */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-cockpit-border/70 pt-2.5">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-white">
              {getLocationLabel(selectedLocation, lang, isQuad)} ({selectedLocation})
            </h3>
            {hasCaseHere && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-950/60 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                {tr('CASE active', 'CASE aktiv')}
              </span>
            )}
            {isLocDestroyed && (
              <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2 py-0.5 text-[11px] font-extrabold text-white">
                <Skull className="h-3 w-3" />
                {tr('Destroyed', 'Zerstört')}
              </span>
            )}
          </div>
          <span className="font-mono text-xs text-slate-400">
            {tr('IS', 'IS')}: {mechState.structure[selectedLocation] ?? 0} /{' '}
            {mechState.mech.structure[selectedLocation] ?? 0}
          </span>
        </div>

        {/* Location-specific Pending Crit Alerts */}
        {locationAlerts.length > 0 && (
          <div className="mt-2.5 space-y-1.5">
            {locationAlerts.map((alert) => (
              <div
                key={alert.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/70 bg-amber-950/50 px-3 py-2 text-xs text-amber-100"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
                  <span>
                    <strong>{alert.reason}</strong> ({alert.rolls}× {tr('2D6', '2W6')})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onDismissCritAlert(alert.id)}
                  aria-label={tr('Dismiss warning', 'Warnung schließen')}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-md text-amber-300 hover:bg-amber-900/60"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Classic 1–3 and 4–6 Blocks */}
        <div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-2">
          {secondHalf.length > 0 ? (
            <>
              {renderSlotBlock(tr('Roll 1–3 (Slots 1–6)', 'Wurf 1–3 (Slots 1–6)'), firstHalf, 1)}
              {renderSlotBlock(tr('Roll 4–6 (Slots 7–12)', 'Wurf 4–6 (Slots 7–12)'), secondHalf, 1)}
            </>
          ) : (
            <div className="xl:col-span-2">
              {renderSlotBlock(tr('Roll 1–6 (Slots 1–6)', 'Wurf 1–6 (Slots 1–6)'), firstHalf, 1)}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
