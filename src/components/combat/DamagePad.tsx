import { useI18n } from '../../i18n/I18nContext';
import React, { useState } from 'react';
import { AlertTriangle, ArrowRight, Plus, Shield, Undo2, Wrench, X } from 'lucide-react';
import type { ArmorZone, HitLocation } from '../../types/mech';
import type { CombatMechState } from '../../types/combat';
import {
  armorZoneToLocation,
  getArmorHealthColor,
  getZoneLabel,
  isQuadConfig,
  isRearZone
} from './combatLabels';

export interface DamagePadProps {
  mechState: CombatMechState;
  selectedZone: ArmorZone;
  onApplyDamage: (zone: ArmorZone, amount: number) => void;
  onRepairZone: (zone: ArmorZone, amount: number, target: 'armor' | 'structure') => void;
  onUndo: () => void;
  onJumpToCrit: (location: HitLocation) => void;
  onDismissCritAlert: (alertId: string) => void;
}

const QUICK_DAMAGE_VALUES = [1, 2, 5, 10, 15, 20];

function renderPipBlocks(current: number, max: number, activeColor: string) {
  if (max <= 0) return null;
  // For readability on mobile, group into <= 24 visual blocks if max is large
  const maxBlocks = 24;
  const blockCount = Math.min(max, maxBlocks);
  const ratio = max > 0 ? current / max : 0;
  const filledBlocks = current <= 0 ? 0 : Math.max(1, Math.round(ratio * blockCount));

  return (
    <div className="mt-1.5 flex flex-wrap gap-1" aria-hidden="true">
      {Array.from({ length: blockCount }).map((_, idx) => (
        <span
          key={idx}
          className={`h-2.5 flex-1 min-w-[8px] max-w-[14px] rounded-[2px] transition-colors ${
            idx < filledBlocks ? activeColor : 'bg-slate-800 border border-slate-700/70'
          }`}
        />
      ))}
    </div>
  );
}

export const DamagePad: React.FC<DamagePadProps> = ({
  mechState,
  selectedZone,
  onApplyDamage,
  onRepairZone,
  onUndo,
  onJumpToCrit,
  onDismissCritAlert
}) => {
  const { tr, lang } = useI18n();
  const [customDmg, setCustomDmg] = useState<string>('');
  const [repairTarget, setRepairTarget] = useState<'armor' | 'structure'>('armor');

  const isQuad = isQuadConfig(mechState.mech.config);
  const loc = armorZoneToLocation(selectedZone);
  const rear = isRearZone(selectedZone);
  const isDestroyed = Boolean(mechState.destroyedLocations[loc]);

  const armorCur = mechState.armor[selectedZone] ?? 0;
  const armorMax = mechState.mech.armor[selectedZone] ?? 0;
  const isCur = mechState.structure[loc] ?? 0;
  const isMax = mechState.mech.structure[loc] ?? 0;

  const pendingArmor = mechState.pendingArmorDamage[selectedZone] ?? 0;
  const pendingIS = mechState.pendingStructureDamage[loc] ?? 0;

  const armorPct = armorMax > 0 ? Math.max(0, Math.min(100, (armorCur / armorMax) * 100)) : 0;
  const isPct = isMax > 0 ? Math.max(0, Math.min(100, (isCur / isMax) * 100)) : 0;
  const armorColors = getArmorHealthColor(armorCur, armorMax, isDestroyed);

  const handleApplyCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseInt(customDmg, 10);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    onApplyDamage(selectedZone, parsed);
    setCustomDmg('');
  };

  return (
    <div className="space-y-3">
      {/* Pending Crit Alerts Banner */}
      {mechState.pendingCritAlerts.length > 0 && (
        <div className="space-y-2">
          {mechState.pendingCritAlerts.map((alert) => (
            <div
              key={alert.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-red-500/80 bg-gradient-to-r from-red-950/90 to-amber-950/70 p-2.5 shadow-md"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 animate-pulse text-amber-400" />
                <div className="min-w-0">
                  <div className="text-sm font-bold text-red-100">
                    {alert.reason}
                  </div>
                  <div className="text-xs text-amber-200/90">
                    {tr('Zone', 'Zone')}: <span className="font-mono font-bold">{alert.location}</span> •{' '}
                    {alert.rolls}× {tr('2d6 critical roll', '2W6 Crit-Wurf')}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onJumpToCrit(alert.location)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-cockpit-amber px-3 text-xs font-extrabold text-slate-950 shadow transition active:scale-95 hover:bg-amber-400"
                >
                  <span>{tr('To Crits', 'Zu Crits')}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDismissCritAlert(alert.id)}
                  aria-label={tr('Dismiss warning', 'Warnung schließen')}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-red-400/40 bg-red-950/60 text-red-200 transition hover:bg-red-900"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Main Damage Pad Card */}
      <div
        className={`rounded-xl border p-3.5 shadow-lg ${
          rear
            ? 'border-cyan-500/50 bg-cockpit-panel'
            : 'border-cockpit-border bg-cockpit-panel'
        }`}
      >
        {/* Zone Header */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={`rounded-md px-2 py-0.5 font-mono text-xs font-black ${
                rear
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                  : 'bg-cockpit-amber/20 text-cockpit-amber border border-cockpit-amber/40'
              }`}
            >
              {selectedZone}
            </span>
            <h3 className="text-base font-bold text-white">
              {getZoneLabel(selectedZone, lang, isQuad)}
            </h3>
          </div>

          <div className="flex items-center gap-1.5">
            {(pendingArmor > 0 || pendingIS > 0) && (
              <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 font-mono text-xs font-bold text-amber-300">
                -{pendingArmor + pendingIS} {tr('this turn', 'diese Runde')}
              </span>
            )}
            {isDestroyed && (
              <span className="rounded-full bg-red-600 px-2.5 py-0.5 text-xs font-extrabold uppercase text-white">
                {tr('Destroyed', 'Zerstört')}
              </span>
            )}
          </div>
        </div>

        {/* Armor & Internal Structure Bars */}
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {/* Armor */}
          <div className="rounded-lg border border-cockpit-border/80 bg-cockpit-card/70 p-2.5">
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="flex items-center gap-1 font-semibold text-slate-300">
                <Shield className="h-3.5 w-3.5 text-cockpit-cyan" />
                {tr('Armor', 'Panzerung')} {rear ? tr('(Rear)', '(Heck)') : ''}
              </span>
              <span className={`font-mono text-sm font-black ${armorColors.textClass}`}>
                {armorCur} / {armorMax}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-900">
              <div
                className={`h-full transition-all duration-200 ${armorColors.barClass}`}
                style={{ width: `${armorPct}%` }}
              />
            </div>
            {renderPipBlocks(armorCur, armorMax, armorColors.barClass)}
          </div>

          {/* Internal Structure */}
          <div className="rounded-lg border border-cockpit-border/80 bg-cockpit-card/70 p-2.5">
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-300">
                {tr('Internal Structure', 'Interne Struktur')} ({loc})
              </span>
              <span
                className={`font-mono text-sm font-black ${
                  isCur === 0
                    ? 'text-red-500'
                    : isCur < isMax
                      ? 'text-amber-400'
                      : 'text-slate-200'
                }`}
              >
                {isCur} / {isMax}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-900">
              <div
                className={`h-full transition-all duration-200 ${
                  isCur < isMax ? 'bg-red-500' : 'bg-cyan-500'
                }`}
                style={{ width: `${isPct}%` }}
              />
            </div>
            {renderPipBlocks(isCur, isMax, isCur < isMax ? 'bg-red-500' : 'bg-cyan-500')}
          </div>
        </div>

        {/* Big Tactile Quick Damage Buttons */}
        <div className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {QUICK_DAMAGE_VALUES.map((dmg) => (
            <button
              key={dmg}
              type="button"
              onClick={() => onApplyDamage(selectedZone, dmg)}
              className="flex min-h-[52px] items-center justify-center rounded-xl border border-red-500/40 bg-red-950/60 font-mono text-lg font-black text-red-200 shadow-sm transition active:scale-95 hover:border-red-400 hover:bg-red-900/80 hover:text-white"
            >
              -{dmg}
            </button>
          ))}
        </div>

        {/* Custom Damage Input */}
        <form onSubmit={handleApplyCustom} className="mb-3 flex gap-2">
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={200}
            value={customDmg}
            onChange={(e) => setCustomDmg(e.target.value)}
            placeholder={tr('Custom damage...', 'Eigener Schaden...')}
            className="min-h-[48px] flex-1 rounded-xl border border-cockpit-border bg-cockpit-bg px-3.5 font-mono text-base font-bold text-white placeholder-slate-500 focus:border-cockpit-amber focus:outline-none"
          />
          <button
            type="submit"
            disabled={!customDmg || parseInt(customDmg, 10) <= 0}
            className="min-h-[48px] rounded-xl bg-red-600 px-4 text-sm font-extrabold text-white shadow transition active:scale-95 hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {tr('Damage', 'Schaden')}
          </button>
        </form>

        {/* Repair + Undo Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-cockpit-border/70 pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="inline-flex rounded-lg border border-cockpit-border bg-cockpit-bg p-0.5">
              <button
                type="button"
                onClick={() => setRepairTarget('armor')}
                className={`min-h-[44px] rounded-md px-2.5 text-xs font-bold transition ${
                  repairTarget === 'armor'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tr('Armor', 'Panzerung')}
              </button>
              <button
                type="button"
                onClick={() => setRepairTarget('structure')}
                className={`min-h-[44px] rounded-md px-2.5 text-xs font-bold transition ${
                  repairTarget === 'structure'
                    ? 'bg-cyan-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {tr('IS', 'IS')}
              </button>
            </div>

            <button
              type="button"
              onClick={() => onRepairZone(selectedZone, 1, repairTarget)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-950/60 px-3.5 text-sm font-bold text-emerald-300 transition active:scale-95 hover:bg-emerald-900/80 hover:text-white"
            >
              <Wrench className="h-4 w-4" />
              <Plus className="h-3.5 w-3.5 -ml-1" />
              <span>{tr('Repair 1', '1 Reparieren')}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onUndo}
            disabled={mechState.undoStack.length === 0}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-cockpit-border bg-cockpit-card px-3.5 text-sm font-bold text-slate-200 transition active:scale-95 hover:border-cockpit-amber hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Undo2 className="h-4 w-4 text-cockpit-amber" />
            <span>{tr('Undo', 'Rückgängig')}</span>
            {mechState.undoStack.length > 0 && (
              <span className="rounded-full bg-cockpit-bg px-1.5 py-0.5 font-mono text-xs text-cockpit-amber">
                {mechState.undoStack.length}
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
