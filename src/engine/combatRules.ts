import type { CombatMechState } from '../types/combat';
import type { HitLocation, MechWeaponMount } from '../types/mech';
import { deriveCombatStats } from './combatEngine';

// ---------------------------------------------------------------------------
// 2D6 probability
// ---------------------------------------------------------------------------

const TWO_D6_WAYS = [0, 0, 1, 2, 3, 4, 5, 6, 5, 4, 3, 2, 1]; // index = roll

/** Chance (percent, rounded) to roll >= targetNumber on 2D6. */
export function get2d6HitChancePercent(targetNumber: number): number {
  if (targetNumber <= 2) return 100;
  if (targetNumber > 12) return 0;
  let ways = 0;
  for (let r = targetNumber; r <= 12; r += 1) ways += TWO_D6_WAYS[r];
  return Math.round((ways / 36) * 100);
}

export function roll1d6(): number {
  return 1 + Math.floor(Math.random() * 6);
}

export function roll2d6(): number {
  return roll1d6() + roll1d6();
}

// ---------------------------------------------------------------------------
// GATOR
// ---------------------------------------------------------------------------

export interface GatorTargetContext {
  distanceHexes: number;
  targetMovementMod: number; // 0..6
  targetJumping: boolean;
  lightWoods: number; // 0..2
  heavyWoods: number; // 0..2
  partialCover: boolean;
  targetProne: 'none' | 'adjacent' | 'ranged';
  targetImmobile: boolean;
  secondaryTarget: 'none' | 'front' | 'rear_side';
  otherMod: number;
}

export const DEFAULT_GATOR_CONTEXT: GatorTargetContext = {
  distanceHexes: 6,
  targetMovementMod: 0,
  targetJumping: false,
  lightWoods: 0,
  heavyWoods: 0,
  partialCover: false,
  targetProne: 'none',
  targetImmobile: false,
  secondaryTarget: 'none',
  otherMod: 0
};

export type RangeBand = 'short' | 'medium' | 'long' | 'out';

export interface GatorResult {
  gunnery: number;
  attackerMoveMod: number;
  heatMod: number;
  critMod: number;
  rangeBand: RangeBand;
  rangeMod: number | null;
  minRangeMod: number;
  targetMoveMod: number;
  otherMod: number;
  totalTargetNumber: number | null; // null when out of range
  hitProbabilityPercent: number;
  breakdown: string[];
}

const MOVE_MOD: Record<string, number> = { still: 0, walk: 1, run: 2, jump: 3 };

function isCritHit(state: CombatMechState, loc: HitLocation, slotIndex: number): boolean {
  return Boolean(state.destroyedLocations[loc]) || Boolean(state.critHits[`${loc}:${slotIndex}`]);
}

function countHitSlots(
  state: CombatMechState,
  loc: HitLocation,
  match: (name: string) => boolean
): number {
  let n = 0;
  for (const slot of state.mech.criticals[loc] ?? []) {
    if (match(slot.name.toLowerCase()) && isCritHit(state, loc, slot.slotIndex)) n += 1;
  }
  return n;
}

function armActuatorMod(state: CombatMechState, loc: HitLocation): number {
  if (loc !== 'LA' && loc !== 'RA') return 0;
  let mod = 0;
  if (countHitSlots(state, loc, (n) => n.includes('shoulder')) > 0) mod += 4;
  if (countHitSlots(state, loc, (n) => n.includes('upper arm')) > 0) mod += 1;
  if (countHitSlots(state, loc, (n) => n.includes('lower arm')) > 0) mod += 1;
  return mod;
}

export function getRangeBand(weapon: MechWeaponMount, distance: number): RangeBand {
  if (distance <= weapon.shortRange) return 'short';
  if (distance <= weapon.mediumRange) return 'medium';
  if (distance <= weapon.longRange) return 'long';
  return 'out';
}

export function calculateGatorForWeapon(
  state: CombatMechState,
  weapon: MechWeaponMount,
  ctx: GatorTargetContext
): GatorResult {
  const stats = deriveCombatStats(state);
  const gunnery = state.pilot.gunnery;
  const attackerMoveMod = MOVE_MOD[state.movementMode] ?? 0;
  const heatMod = stats.activeHeatEffects.toHitPenalty;
  const sensors = stats.sensorHits;
  const sensorMod = sensors >= 2 ? 4 : sensors === 1 ? 2 : 0;
  const armMod = armActuatorMod(state, weapon.location);
  const critMod = sensorMod + armMod;

  const rangeBand = getRangeBand(weapon, ctx.distanceHexes);
  const rangeMod: number | null =
    rangeBand === 'short' ? 0 : rangeBand === 'medium' ? 2 : rangeBand === 'long' ? 4 : null;
  const minRangeMod =
    weapon.minRange > 0 && ctx.distanceHexes <= weapon.minRange
      ? weapon.minRange - ctx.distanceHexes + 1
      : 0;

  const targetMoveMod = ctx.targetMovementMod;
  const parts: Array<[string, number]> = [];
  if (ctx.targetJumping) parts.push(['Sprung', 1]);
  if (ctx.lightWoods > 0) parts.push(['L.Wald', ctx.lightWoods]);
  if (ctx.heavyWoods > 0) parts.push(['H.Wald', ctx.heavyWoods * 2]);
  if (ctx.partialCover) parts.push(['Deckung', 1]);
  if (ctx.targetProne === 'adjacent') parts.push(['Liegend(nah)', -2]);
  if (ctx.targetProne === 'ranged') parts.push(['Liegend(fern)', 1]);
  if (ctx.targetImmobile) parts.push(['Bewegungsunf.', -4]);
  if (ctx.secondaryTarget === 'front') parts.push(['2.Ziel', 1]);
  if (ctx.secondaryTarget === 'rear_side') parts.push(['2.Ziel', 2]);
  if (ctx.otherMod !== 0) parts.push(['Sonst', ctx.otherMod]);
  const otherMod = parts.reduce((s, [, v]) => s + v, 0);

  const sign = (v: number): string => (v >= 0 ? `+${v}` : `${v}`);
  const breakdown: string[] = [`G:${gunnery}`];
  if (attackerMoveMod) breakdown.push(`Bew:${attackerMoveMod}`);
  if (heatMod) breakdown.push(`Hitze:${heatMod}`);
  if (sensorMod) breakdown.push(`Sensor:${sensorMod}`);
  if (armMod) breakdown.push(`Arm:${armMod}`);
  breakdown.push(`TMM:${targetMoveMod}`);
  if (rangeMod !== null && rangeMod > 0) {
    breakdown.push(`${rangeBand === 'medium' ? 'Med' : 'Lang'}:${sign(rangeMod)}`);
  }
  if (minRangeMod) breakdown.push(`Min:+${minRangeMod}`);
  for (const [label, v] of parts) breakdown.push(`${label}:${sign(v)}`);

  if (rangeMod === null) {
    breakdown.push('AUSSER REICHWEITE');
    return {
      gunnery,
      attackerMoveMod,
      heatMod,
      critMod,
      rangeBand,
      rangeMod,
      minRangeMod,
      targetMoveMod,
      otherMod,
      totalTargetNumber: null,
      hitProbabilityPercent: 0,
      breakdown
    };
  }

  const total =
    gunnery + attackerMoveMod + heatMod + critMod + rangeMod + minRangeMod + targetMoveMod + otherMod;
  const text = breakdown.join(' + ').replace(/\+ ([^+]*:-)/g, '+ $1');
  breakdown.length = 0;
  breakdown.push(`${text} = TN ${total}`);

  return {
    gunnery,
    attackerMoveMod,
    heatMod,
    critMod,
    rangeBand,
    rangeMod,
    minRangeMod,
    targetMoveMod,
    otherMod,
    totalTargetNumber: total,
    hitProbabilityPercent: get2d6HitChancePercent(total),
    breakdown
  };
}

// ---------------------------------------------------------------------------
// Cluster hits table (Total Warfare). Index 0..10 = roll 2..12.
// ---------------------------------------------------------------------------

export const CLUSTER_HITS_COLUMNS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 30] as const;

/** Keyed by cluster size column; array index = 2D6 roll - 2 (Total Warfare p. 116 / BattleMech Manual p. 33). */
export const CLUSTER_HITS_TABLE: Record<number, number[]> = {
  2: [1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2],
  3: [1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3],
  4: [1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4],
  5: [1, 2, 2, 3, 3, 3, 3, 4, 4, 5, 5],
  6: [2, 2, 3, 3, 4, 4, 4, 5, 5, 6, 6],
  7: [2, 2, 3, 4, 4, 4, 4, 6, 6, 7, 7],
  8: [3, 3, 4, 4, 5, 5, 5, 6, 6, 8, 8],
  9: [3, 3, 4, 5, 5, 5, 5, 7, 7, 9, 9],
  10: [3, 3, 4, 6, 6, 6, 6, 8, 8, 10, 10],
  12: [4, 4, 5, 8, 8, 8, 8, 10, 10, 12, 12],
  15: [5, 5, 6, 9, 9, 9, 9, 12, 12, 15, 15],
  20: [6, 6, 9, 12, 12, 12, 12, 16, 16, 20, 20],
  30: [10, 10, 12, 18, 18, 18, 18, 24, 24, 30, 30]
};

function nearestColumn(size: number): number {
  let best: number = CLUSTER_HITS_COLUMNS[0];
  for (const c of CLUSTER_HITS_COLUMNS) {
    if (Math.abs(c - size) < Math.abs(best - size)) best = c;
  }
  return best;
}

/** Modifier: Artemis IV +2, Narc +2, AMS -4 (summed by caller). */
export function lookupClusterHits(clusterSize: number, roll2d6: number, modifier = 0): number {
  if (clusterSize <= 1) return 1;
  const roll = Math.min(12, Math.max(2, Math.round(roll2d6 + modifier)));
  const col = nearestColumn(Math.min(clusterSize, 30));
  const hits = CLUSTER_HITS_TABLE[col][roll - 2];
  if (clusterSize > 30) return Math.round((hits * clusterSize) / 30);
  if (col !== clusterSize) return Math.min(clusterSize, Math.round((hits * clusterSize) / col));
  return hits;
}

export interface WeaponClusterInfo {
  isCluster: boolean;
  clusterSize: number;
  damagePerHit: number;
  groupSize: number;
  isStreak: boolean;
}

export function getWeaponClusterInfo(weapon: MechWeaponMount): WeaponClusterInfo | null {
  const name = weapon.name.toLowerCase();
  const num = (re: RegExp): number | null => {
    const m = name.match(re);
    return m ? Number(m[1]) : null;
  };
  const streak = name.includes('streak');

  const srm = num(/srm[\s-]*(\d+)/);
  if (srm) return { isCluster: true, clusterSize: srm, damagePerHit: 2, groupSize: 2, isStreak: streak };
  const lrm = num(/lrm[\s-]*(\d+)/);
  if (lrm) return { isCluster: true, clusterSize: lrm, damagePerHit: 1, groupSize: 5, isStreak: false };
  const mrm = num(/mrm[\s-]*(\d+)/);
  if (mrm) return { isCluster: true, clusterSize: mrm, damagePerHit: 1, groupSize: 5, isStreak: false };
  const atm = num(/atm[\s-]*(\d+)/);
  if (atm) return { isCluster: true, clusterSize: atm, damagePerHit: 2, groupSize: 5, isStreak: false };
  const lb = num(/lb[\s-]*(\d+)[\s-]*x/);
  if (lb && !name.includes('slug')) {
    return { isCluster: true, clusterSize: lb, damagePerHit: 1, groupSize: 1, isStreak: false };
  }
  const hag = num(/hag[\s-]*(\d+)/);
  if (hag) return { isCluster: true, clusterSize: hag, damagePerHit: 1, groupSize: 5, isStreak: false };
  const uac = num(/uac[\s-]*(\d+)|ultra[\s\w/-]*?(\d+)/);
  if (uac) {
    return {
      isCluster: true,
      clusterSize: 2,
      damagePerHit: uac,
      groupSize: uac,
      isStreak: false
    };
  }
  const rac = num(/rac[\s-]*(\d+)|rotary[\s\w/-]*?(\d+)/);
  if (rac) {
    return { isCluster: true, clusterSize: 6, damagePerHit: rac, groupSize: rac, isStreak: false };
  }
  return null;
}

/** Splits total damage (hits x damagePerHit) into groups of at most groupSize damage (LRM 12 -> [5,5,2]). */
export function groupMissileDamage(hits: number, damagePerHit: number, groupSize: number): number[] {
  const groups: number[] = [];
  let left = Math.max(0, Math.floor(hits)) * damagePerHit;
  const size = Math.max(1, groupSize);
  while (left > 0) {
    const n = Math.min(size, left);
    groups.push(n);
    left -= n;
  }
  return groups;
}

// ---------------------------------------------------------------------------
// Hit locations
// ---------------------------------------------------------------------------

export type HitArc = 'Front' | 'Left' | 'Right' | 'Rear' | 'Punch' | 'Kick';

export interface HitLocationResult {
  location: HitLocation;
  rear: boolean;
  criticalThreat: boolean;
}

const FRONT: HitLocation[] = ['CT', 'RA', 'RA', 'RL', 'RT', 'CT', 'LT', 'LL', 'LA', 'LA', 'HD'];
const LEFT: HitLocation[] = ['LT', 'LL', 'LA', 'LA', 'LL', 'LT', 'CT', 'RT', 'RA', 'RL', 'HD'];
const RIGHT: HitLocation[] = ['RT', 'RL', 'RA', 'RA', 'RL', 'RT', 'CT', 'LT', 'LA', 'LL', 'HD'];

/** 2D6 tables index = roll-2; Punch/Kick are 1D6 tables index = roll-1. */
export const HIT_LOCATION_TABLES: Record<HitArc, HitLocation[]> = {
  Front: FRONT,
  Left: LEFT,
  Right: RIGHT,
  Rear: FRONT,
  Punch: ['LA', 'LT', 'CT', 'RT', 'RA', 'HD'],
  Kick: ['RL', 'RL', 'RL', 'LL', 'LL', 'LL']
};

export function lookupHitLocation(arc: HitArc, roll: number): HitLocationResult {
  const oneDie = arc === 'Punch' || arc === 'Kick';
  const table = HIT_LOCATION_TABLES[arc];
  const idx = oneDie
    ? Math.min(6, Math.max(1, Math.round(roll))) - 1
    : Math.min(12, Math.max(2, Math.round(roll))) - 2;
  const location = table[idx];
  const rear = arc === 'Rear' && (location === 'CT' || location === 'LT' || location === 'RT');
  return { location, rear, criticalThreat: !oneDie && roll === 2 };
}

// ---------------------------------------------------------------------------
// PSR
// ---------------------------------------------------------------------------

export interface PsrTriggers {
  damage20Plus?: boolean;
  standingUp?: boolean;
  kicked?: boolean;
  chargeOrDfa?: boolean;
  waterOrIce?: boolean;
  otherMod?: number;
}

export interface PsrResult {
  basePiloting: number;
  totalTarget: number;
  modifiers: Array<{ label: string; mod: number }>;
}

export function calculatePsrModifiers(state: CombatMechState, triggers: PsrTriggers = {}): PsrResult {
  const modifiers: Array<{ label: string; mod: number }> = [];
  const add = (label: string, mod: number): void => {
    if (mod !== 0) modifiers.push({ label, mod });
  };

  const gyro = deriveCombatStats(state).gyroHits;
  if (gyro > 0) add('Gyro', 3);

  for (const loc of ['LL', 'RL'] as const) {
    if (state.destroyedLocations[loc]) {
      add(`Bein zerstört (${loc})`, 5);
      continue;
    }
    if (countHitSlots(state, loc, (n) => n === 'hip' || n.includes('hip')) > 0) add(`Hüfte (${loc})`, 2);
    if (countHitSlots(state, loc, (n) => n.includes('upper leg')) > 0) add(`Oberschenkel (${loc})`, 1);
    if (countHitSlots(state, loc, (n) => n.includes('lower leg')) > 0) add(`Unterschenkel (${loc})`, 1);
    if (countHitSlots(state, loc, (n) => n.includes('foot')) > 0) add(`Fuß (${loc})`, 1);
  }

  if (triggers.damage20Plus) add('20+ Schaden', 1);
  if (triggers.standingUp) add('Aufstehen', 0);
  if (triggers.kicked) add('Tritt', 0);
  if (triggers.chargeOrDfa) add('Charge/DFA', 0);
  if (triggers.waterOrIce) add('Wasser/Eis', 0);
  if (triggers.otherMod) add('Sonstiges', triggers.otherMod);

  const basePiloting = state.pilot.piloting;
  const totalTarget = basePiloting + modifiers.reduce((s, m) => s + m.mod, 0);
  return { basePiloting, totalTarget, modifiers };
}

