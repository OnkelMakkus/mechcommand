import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { getDefaultPilotSkills, getPilotSkillPresets } from '../bv2';
import { createCombatMech } from '../combatEngine';
import { parseMtf } from '../mtf';
import {
  CLUSTER_HITS_TABLE,
  DEFAULT_GATOR_CONTEXT,
  calculateGatorForWeapon,
  calculatePsrModifiers,
  get2d6HitChancePercent,
  getWeaponClusterInfo,
  groupMissileDamage,
  lookupClusterHits,
  lookupHitLocation,
  roll2d6
} from '../combatRules';
import type { CombatMechState } from '../../types/combat';
import type { MechRecord } from '../../types/mech';

const src = readFileSync('src/engine/__tests__/combatEngine.test.ts', 'utf8');
const MTF = (src.match(/const SAMPLE_MECH_MTF = `([\s\S]*?)`;/) as RegExpMatchArray)[1];

function makeState(): CombatMechState {
  return createCombatMech(parseMtf(MTF) as MechRecord, 'A');
}

function critSlot(state: CombatMechState, loc: 'LA' | 'RA' | 'LL' | 'RL' | 'HD' | 'CT', re: RegExp, nth = 0): void {
  const slots = state.mech.criticals[loc].filter((s) => re.test(s.name));
  state.critHits[`${loc}:${slots[nth].slotIndex}`] = 'committed';
}

const ctx = { ...DEFAULT_GATOR_CONTEXT };

describe('pilot defaults', () => {
  it('IS 4/5 vs Clan 3/4', () => {
    expect(getDefaultPilotSkills()).toEqual({ gunnery: 4, piloting: 5 });
    expect(getDefaultPilotSkills('Mixed')).toEqual({ gunnery: 4, piloting: 5 });
    expect(getDefaultPilotSkills('Clan')).toEqual({ gunnery: 3, piloting: 4 });
  });
  it('presets', () => {
    expect(getPilotSkillPresets('Clan').map((p) => `${p.gunnery}/${p.piloting}`)).toEqual(['4/5', '3/4', '2/3', '1/2']);
    expect(getPilotSkillPresets('Inner Sphere').map((p) => `${p.gunnery}/${p.piloting}`)).toEqual(['5/6', '4/5', '3/4', '2/3']);
  });
  it('createCombatMech uses defaults', () => {
    const s = makeState();
    expect(s.pilot.gunnery).toBe(4);
    expect(s.pilot.piloting).toBe(5);
    const clanMech = { ...s.mech, techBase: 'Clan' as const };
    const c = createCombatMech(clanMech, 'B');
    expect([c.pilot.gunnery, c.pilot.piloting]).toEqual([3, 4]);
    expect(createCombatMech(clanMech, 'B', { gunnery: 2 }).pilot.piloting).toBe(4);
  });
});

describe('2d6 probability', () => {
  it('matches official values', () => {
    expect(get2d6HitChancePercent(2)).toBe(100);
    expect(get2d6HitChancePercent(7)).toBe(58);
    expect(get2d6HitChancePercent(8)).toBe(42);
    expect(get2d6HitChancePercent(12)).toBe(3);
    expect(get2d6HitChancePercent(13)).toBe(0);
    const r = roll2d6();
    expect(r).toBeGreaterThanOrEqual(2);
    expect(r).toBeLessThanOrEqual(12);
  });
});

describe('GATOR', () => {
  it('range bands and movement', () => {
    const s = makeState();
    const ppc = s.mech.weapons.find((w) => w.name.includes('PPC'))!;
    const r = calculateGatorForWeapon(s, ppc, { ...ctx, distanceHexes: ppc.shortRange });
    expect(r.totalTargetNumber).toBe(4);
    s.movementMode = 'run';
    const med = calculateGatorForWeapon(s, ppc, { ...ctx, distanceHexes: ppc.mediumRange, targetMovementMod: 2 });
    expect(med.rangeBand).toBe('medium');
    expect(med.totalTargetNumber).toBe(4 + 2 + 2 + 2);
    const out = calculateGatorForWeapon(s, ppc, { ...ctx, distanceHexes: 40 });
    expect(out.rangeBand).toBe('out');
    expect(out.totalTargetNumber).toBeNull();
    expect(out.hitProbabilityPercent).toBe(0);
  });
  it('minimum range', () => {
    const s = makeState();
    const ppc = s.mech.weapons.find((w) => w.name.includes('PPC'))!;
    const r = calculateGatorForWeapon(s, ppc, { ...ctx, distanceHexes: 2 });
    expect(r.minRangeMod).toBe(ppc.minRange - 2 + 1);
  });
  it('heat, woods, cover, immobile, secondary', () => {
    const s = makeState();
    const ml = s.mech.weapons.find((w) => w.name.includes('Medium Laser'))!;
    s.heat = 8;
    const heat = calculateGatorForWeapon(s, ml, { ...ctx, distanceHexes: 3 });
    expect(heat.heatMod).toBe(1);
    s.heat = 0;
    const o = calculateGatorForWeapon(s, ml, {
      ...ctx,
      distanceHexes: 3,
      lightWoods: 1,
      partialCover: true,
      secondaryTarget: 'rear_side',
      targetJumping: true
    });
    expect(o.otherMod).toBe(1 + 1 + 2 + 1);
    const imm = calculateGatorForWeapon(s, ml, { ...ctx, distanceHexes: 3, targetImmobile: true });
    expect(imm.totalTargetNumber).toBe(0);
    expect(imm.breakdown[0]).toContain('TN 0');
  });
  it('sensor and arm actuator crits', () => {
    const s = makeState();
    const ppc = s.mech.weapons.find((w) => w.name.includes('PPC') && w.location === 'LA')!;
    critSlot(s, 'HD', /Sensors/, 0);
    expect(calculateGatorForWeapon(s, ppc, { ...ctx, distanceHexes: 3 }).critMod).toBe(2);
    critSlot(s, 'HD', /Sensors/, 1);
    critSlot(s, 'LA', /Shoulder/);
    critSlot(s, 'LA', /Lower Arm/);
    expect(calculateGatorForWeapon(s, ppc, { ...ctx, distanceHexes: 3 }).critMod).toBe(4 + 4 + 1);
  });
});

describe('cluster hits', () => {
  it('table shape', () => {
    for (const col of [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 30]) {
      expect(CLUSTER_HITS_TABLE[col]).toHaveLength(11);
      expect(CLUSTER_HITS_TABLE[col][10]).toBe(col);
    }
  });
  it('official values', () => {
    expect(lookupClusterHits(20, 7)).toBe(12);
    expect(lookupClusterHits(20, 2)).toBe(6);
    expect(lookupClusterHits(6, 7)).toBe(4);
    expect(lookupClusterHits(10, 7)).toBe(6);
    expect(lookupClusterHits(15, 12)).toBe(15);
  });
  it('modifiers clamp', () => {
    expect(lookupClusterHits(20, 7, 2)).toBe(lookupClusterHits(20, 9));
    expect(lookupClusterHits(20, 12, 2)).toBe(20);
    expect(lookupClusterHits(20, 2, -4)).toBe(6);
  });
  it('weapon info and grouping', () => {
    const w = (name: string) => ({ name } as never);
    expect(getWeaponClusterInfo(w('LRM 20'))).toMatchObject({ clusterSize: 20, damagePerHit: 1, groupSize: 5 });
    expect(getWeaponClusterInfo(w('SRM 6'))).toMatchObject({ clusterSize: 6, damagePerHit: 2, groupSize: 2, isStreak: false });
    expect(getWeaponClusterInfo(w('Streak SRM 4'))?.isStreak).toBe(true);
    expect(getWeaponClusterInfo(w('LB 10-X AC'))?.clusterSize).toBe(10);
    expect(getWeaponClusterInfo(w('Medium Laser'))).toBeNull();
    expect(groupMissileDamage(12, 1, 5)).toEqual([5, 5, 2]);
    expect(groupMissileDamage(4, 2, 2)).toEqual([2, 2, 2, 2]);
  });
});

describe('hit locations', () => {
  it('front/left/right/rear', () => {
    expect(lookupHitLocation('Front', 7).location).toBe('CT');
    expect(lookupHitLocation('Front', 12).location).toBe('HD');
    expect(lookupHitLocation('Front', 2).criticalThreat).toBe(true);
    expect(lookupHitLocation('Left', 2).location).toBe('LT');
    expect(lookupHitLocation('Right', 11).location).toBe('LL');
    const rear = lookupHitLocation('Rear', 8);
    expect(rear.location).toBe('LT');
    expect(rear.rear).toBe(true);
  });
  it('punch and kick', () => {
    expect(lookupHitLocation('Punch', 1).location).toBe('LA');
    expect(lookupHitLocation('Punch', 6).location).toBe('HD');
    expect(lookupHitLocation('Kick', 3).location).toBe('RL');
    expect(lookupHitLocation('Kick', 4).location).toBe('LL');
  });
});

describe('PSR', () => {
  it('base and crits', () => {
    const s = makeState();
    expect(calculatePsrModifiers(s, {})).toMatchObject({ basePiloting: 5, totalTarget: 5, modifiers: [] });
    critSlot(s, 'CT', /Gyro/);
    critSlot(s, 'LL', /Hip/);
    critSlot(s, 'RL', /Foot/);
    const r = calculatePsrModifiers(s, { damage20Plus: true, otherMod: 1 });
    expect(r.totalTarget).toBe(5 + 3 + 2 + 1 + 1 + 1);
  });
  it('destroyed leg', () => {
    const s = makeState();
    s.destroyedLocations.LL = true;
    expect(calculatePsrModifiers(s, {}).totalTarget).toBe(10);
  });
});

