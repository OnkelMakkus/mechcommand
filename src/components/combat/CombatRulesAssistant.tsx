import React, { useEffect, useMemo, useState } from 'react';
import { useI18n } from '../../i18n/I18nContext';
import type { CombatMechState } from '../../types/combat';
import {
  DEFAULT_GATOR_CONTEXT,
  HIT_LOCATION_TABLES,
  calculatePsrModifiers,
  getWeaponClusterInfo,
  groupMissileDamage,
  lookupClusterHits,
  lookupHitLocation,
  roll1d6,
  roll2d6,
  type GatorTargetContext,
  type HitArc
} from '../../engine/combatRules';

export interface ClusterRequest {
  weaponId: string;
  nonce: number;
}

export interface CombatRulesAssistantProps {
  mechState: CombatMechState;
  ctx: GatorTargetContext;
  onCtxChange: (ctx: GatorTargetContext) => void;
  clusterRequest?: ClusterRequest | null;
}

type Tab = 'gator' | 'cluster' | 'hits';

interface ClusterPreset {
  label: string;
  size: number;
  dmg: number;
  group: number;
}

const CLUSTER_PRESETS: ClusterPreset[] = [
  { label: 'LRM 5', size: 5, dmg: 1, group: 5 },
  { label: 'LRM 10', size: 10, dmg: 1, group: 5 },
  { label: 'LRM 15', size: 15, dmg: 1, group: 5 },
  { label: 'LRM 20', size: 20, dmg: 1, group: 5 },
  { label: 'SRM 2', size: 2, dmg: 2, group: 2 },
  { label: 'SRM 4', size: 4, dmg: 2, group: 2 },
  { label: 'SRM 6', size: 6, dmg: 2, group: 2 },
  { label: 'LB-X 10', size: 10, dmg: 1, group: 1 },
  { label: 'LB-X 20', size: 20, dmg: 1, group: 1 },
  { label: 'MRM 10', size: 10, dmg: 1, group: 5 },
  { label: 'MRM 20', size: 20, dmg: 1, group: 5 },
  { label: 'MRM 30', size: 30, dmg: 1, group: 5 },
  { label: 'MRM 40', size: 40, dmg: 1, group: 5 }
];

const btn =
  'min-h-[44px] min-w-[44px] rounded-lg border px-3 text-sm font-bold transition active:scale-95';
const off = 'border-cockpit-border bg-cockpit-bg text-slate-200 hover:border-cockpit-cyan';
const on = 'border-cockpit-cyan bg-cyan-900/50 text-cockpit-cyan';

const ARC_LABELS: Array<[HitArc, string, string]> = [
  ['Front', 'Front', 'Front'],
  ['Left', 'Left', 'Links'],
  ['Right', 'Right', 'Rechts'],
  ['Rear', 'Rear', 'Rückseite'],
  ['Punch', 'Punch', 'Punch'],
  ['Kick', 'Kick', 'Kick']
];

export const CombatRulesAssistant: React.FC<CombatRulesAssistantProps> = ({
  mechState,
  ctx,
  onCtxChange,
  clusterRequest
}) => {
  const { tr } = useI18n();
  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState<Tab>('gator');
  const [preset, setPreset] = useState<ClusterPreset>(CLUSTER_PRESETS[3]);
  const [artemis, setArtemis] = useState(false);
  const [narc, setNarc] = useState(false);
  const [streak, setStreak] = useState(false);
  const [roll, setRoll] = useState<number | null>(null);
  const [arc, setArc] = useState<HitArc>('Front');
  const [locRoll, setLocRoll] = useState<number | null>(null);
  const [psr, setPsr] = useState({ damage20Plus: false, standingUp: false, kicked: false, chargeOrDfa: false, waterOrIce: false });

  const patch = (p: Partial<GatorTargetContext>): void => onCtxChange({ ...ctx, ...p });

  useEffect(() => {
    if (!clusterRequest) return;
    const w = mechState.mech.weapons.find((x) => x.id === clusterRequest.weaponId);
    const info = w ? getWeaponClusterInfo(w) : null;
    if (info) {
      setPreset({ label: w!.name, size: info.clusterSize, dmg: info.damagePerHit, group: info.groupSize });
      setStreak(info.isStreak);
      setRoll(null);
      setTab('cluster');
      setOpen(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clusterRequest?.nonce]);

  const mod = (artemis ? 2 : 0) + (narc ? 2 : 0);
  const hits = useMemo(() => {
    if (streak) return preset.size;
    if (roll === null) return null;
    return lookupClusterHits(preset.size, roll, mod);
  }, [streak, roll, preset, mod]);
  const groups = hits === null ? [] : groupMissileDamage(hits, preset.dmg, preset.group);

  const psrResult = calculatePsrModifiers(mechState, psr);
  const loc = locRoll === null ? null : lookupHitLocation(arc, locRoll);
  const oneDie = arc === 'Punch' || arc === 'Kick';

  return (
    <div className="rounded-xl border border-cockpit-border bg-cockpit-panel shadow-lg">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="flex min-h-[44px] w-full items-center justify-between px-3 text-sm font-bold uppercase tracking-wider text-slate-200"
      >
        <span>{tr('Combat Assistant', 'Kampf-Assistent')}</span>
        <span className="text-cockpit-cyan">{open ? '▲' : '▼'}</span>
      </button>
      {open && (
        <div className="space-y-3 border-t border-cockpit-border p-3">
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                ['gator', tr('GATOR', 'GATOR & Ziel')],
                ['cluster', tr('Missiles/Cluster', 'Cluster / Raketen')],
                ['hits', tr('Hit Locations & PSR', 'Trefferzonen & PSR')]
              ] as Array<[Tab, string]>
            ).map(([t, label]) => (
              <button key={t} type="button" onClick={() => setTab(t)} className={`${btn} text-xs ${tab === t ? on : off}`}>
                {label}
              </button>
            ))}
          </div>

          {tab === 'gator' && (
            <div className="space-y-3">
              <div>
                <div className="mb-1 text-xs font-bold text-slate-400">{tr('Range (hexes)', 'Entfernung (Hexfelder)')}</div>
                <div className="flex items-center gap-2">
                  <button type="button" className={`${btn} ${off}`} onClick={() => patch({ distanceHexes: Math.max(1, ctx.distanceHexes - 1) })}>
                    −
                  </button>
                  <span className="w-10 text-center font-mono text-xl font-bold text-cockpit-cyan">{ctx.distanceHexes}</span>
                  <button type="button" className={`${btn} ${off}`} onClick={() => patch({ distanceHexes: Math.min(30, ctx.distanceHexes + 1) })}>
                    +
                  </button>
                </div>
                <div className="mt-2 flex flex-wrap gap-2">
                  {[3, 6, 9, 12, 15, 20].map((d) => (
                    <button key={d} type="button" className={`${btn} ${ctx.distanceHexes === d ? on : off}`} onClick={() => patch({ distanceHexes: d })}>
                      {d}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-1 text-xs font-bold text-slate-400">{tr('Target Movement Modifier (TMM)', 'Ziel-Bewegungsmodifikator (TMM)')}</div>
                <div className="flex flex-wrap gap-2">
                  {[0, 1, 2, 3, 4, 5, 6].map((m) => (
                    <button key={m} type="button" className={`${btn} ${ctx.targetMovementMod === m ? on : off}`} onClick={() => patch({ targetMovementMod: m })}>
                      {m}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={`${btn} ${ctx.lightWoods > 0 ? on : off}`} onClick={() => patch({ lightWoods: ctx.lightWoods ? 0 : 1 })}>
                  {tr('Light Woods +1', 'L. Wald +1')}
                </button>
                <button type="button" className={`${btn} ${ctx.heavyWoods > 0 ? on : off}`} onClick={() => patch({ heavyWoods: ctx.heavyWoods ? 0 : 1 })}>
                  {tr('Heavy Woods +2', 'H. Wald +2')}
                </button>
                <button type="button" className={`${btn} ${ctx.partialCover ? on : off}`} onClick={() => patch({ partialCover: !ctx.partialCover })}>
                  {tr('Partial Cover +1', 'Teildeckung +1')}
                </button>
                <button type="button" className={`${btn} ${ctx.targetJumping ? on : off}`} onClick={() => patch({ targetJumping: !ctx.targetJumping })}>
                  {tr('Target Jumped +1', 'Ziel springt +1')}
                </button>
                <button
                  type="button"
                  className={`${btn} ${ctx.targetProne !== 'none' ? on : off}`}
                  onClick={() => patch({ targetProne: ctx.targetProne === 'none' ? 'adjacent' : ctx.targetProne === 'adjacent' ? 'ranged' : 'none' })}
                >
                  {tr('Prone', 'Liegend')} {ctx.targetProne === 'adjacent' ? tr('(adjacent −2)', '(nah −2)') : ctx.targetProne === 'ranged' ? tr('(ranged +1)', '(fern +1)') : ''}
                </button>
                <button type="button" className={`${btn} ${ctx.targetImmobile ? on : off}`} onClick={() => patch({ targetImmobile: !ctx.targetImmobile })}>
                  {tr('Immobile −4', 'Bewegungsunfähig −4')}
                </button>
                <button
                  type="button"
                  className={`${btn} ${ctx.secondaryTarget !== 'none' ? on : off}`}
                  onClick={() => patch({ secondaryTarget: ctx.secondaryTarget === 'none' ? 'front' : ctx.secondaryTarget === 'front' ? 'rear_side' : 'none' })}
                >
                  {tr('2nd Target', '2. Ziel')} {ctx.secondaryTarget === 'front' ? '+1' : ctx.secondaryTarget === 'rear_side' ? '+2' : ''}
                </button>
                <button type="button" className={`${btn} border-red-700 bg-red-950/40 text-red-200`} onClick={() => onCtxChange({ ...DEFAULT_GATOR_CONTEXT })}>
                  {tr('Reset', 'Reset')}
                </button>
              </div>
              <div className="text-[11px] text-slate-400">{tr('Target numbers (TN) appear directly in the weapon list.', 'Die Ziel-Nummern (TN) erscheinen direkt in der Waffenliste.')}</div>
            </div>
          )}

          {tab === 'cluster' && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {CLUSTER_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    className={`${btn} text-xs ${preset.label === p.label ? on : off}`}
                    onClick={() => {
                      setPreset(p);
                      setRoll(null);
                    }}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <div className="text-xs text-slate-400">
                {tr('Active', 'Aktiv')}: <span className="font-bold text-white">{preset.label}</span> (Cluster {preset.size}, {preset.dmg} {tr('damage/hit', 'Schaden/Treffer')})
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={`${btn} ${artemis ? on : off}`} onClick={() => setArtemis(!artemis)}>
                  Artemis IV (+2)
                </button>
                <button type="button" className={`${btn} ${narc ? on : off}`} onClick={() => setNarc(!narc)}>
                  Narc (+2)
                </button>
                <button type="button" className={`${btn} ${streak ? on : off}`} onClick={() => setStreak(!streak)}>
                  Streak
                </button>
              </div>
              <div className="grid grid-cols-6 gap-2">
                {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((r) => (
                  <button key={r} type="button" className={`${btn} px-0 ${roll === r ? on : off}`} onClick={() => setRoll(r)}>
                    {r}
                  </button>
                ))}
                <button type="button" className={`${btn} px-0 text-[11px] ${off}`} onClick={() => setRoll(roll2d6())}>
                  {tr('Roll 2D6', '2D6 würfeln')}
                </button>
              </div>
              <div className="rounded-lg border border-cockpit-border bg-cockpit-bg p-3 text-center">
                {hits === null ? (
                  <div className="text-sm text-slate-400">{tr('Select 2D6 roll', '2D6-Wurf wählen')}</div>
                ) : (
                  <>
                    <div className="text-xs text-slate-400">{tr('Hits', 'Treffer')}{roll !== null && !streak ? ` (${tr('Roll', 'Wurf')} ${roll}${mod ? `+${mod}` : ''})` : ''}</div>
                    <div className="text-4xl font-black text-cockpit-cyan">{hits}</div>
                    <div className="mt-1 text-sm font-bold text-amber-300">{tr('Damage groups', 'Schadensgruppen')}: {groups.join(' + ') || '—'}</div>
                  </>
                )}
              </div>
            </div>
          )}

          {tab === 'hits' && (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                {ARC_LABELS.map(([a, en, de]) => (
                  <button
                    key={a}
                    type="button"
                    className={`${btn} ${arc === a ? on : off}`}
                    onClick={() => {
                      setArc(a);
                      setLocRoll(null);
                    }}
                  >
                    {tr(en, de)}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(oneDie ? [1, 2, 3, 4, 5, 6] : [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]).map((r, i) => (
                  <button key={r} type="button" className={`${btn} px-1 ${locRoll === r ? on : off}`} onClick={() => setLocRoll(r)}>
                    <div className="text-sm">{r}</div>
                    <div className="font-mono text-[10px] text-slate-400">
                      {HIT_LOCATION_TABLES[arc][i]}
                    </div>
                  </button>
                ))}
                <button type="button" className={`${btn} text-xs ${off}`} onClick={() => setLocRoll(oneDie ? roll1d6() : roll2d6())}>
                  {tr('Roll', 'Würfeln')} {oneDie ? '1D6' : '2D6'}
                </button>
              </div>
              {loc && (
                <div className="rounded-lg border border-cockpit-border bg-cockpit-bg p-2 text-center text-lg font-black text-amber-300">
                  {loc.location}
                  {loc.rear ? tr(' (Rear)', ' (Rück)') : ''}
                  {loc.criticalThreat ? tr(' – Crit chance!', ' – Krit-Chance!') : ''}
                </div>
              )}

              <div className="border-t border-cockpit-border pt-3">
                <div className="mb-2 text-xs font-bold uppercase text-slate-400">{tr('PSR Calculator', 'PSR-Rechner')}</div>
                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      ['damage20Plus', tr('20+ Damage', '20+ Schaden')],
                      ['standingUp', tr('Standing Up', 'Aufstehen')],
                      ['kicked', tr('Kicked', 'Tritt')],
                      ['chargeOrDfa', 'Charge/DFA'],
                      ['waterOrIce', tr('Water/Ice', 'Wasser/Eis')]
                    ] as const
                  ).map(([k, label]) => (
                    <button key={k} type="button" className={`${btn} text-xs ${psr[k] ? on : off}`} onClick={() => setPsr({ ...psr, [k]: !psr[k] })}>
                      {label}
                    </button>
                  ))}
                </div>
                <div className="mt-2 rounded-lg border border-cockpit-border bg-cockpit-bg p-3 text-center">
                  <div className="text-xs text-slate-400">
                    Piloting {psrResult.basePiloting}
                    {psrResult.modifiers.map((m) => ` ${m.mod > 0 ? '+' : ''}${m.mod} ${m.label}`).join('')}
                  </div>
                  <div className="text-3xl font-black text-cockpit-cyan">
                    PSR {psrResult.totalTarget}+ <span className="text-base text-slate-300">(2D6 ≥ {psrResult.totalTarget})</span>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default CombatRulesAssistant;
