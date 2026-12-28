import { describe, expect, it } from 'vitest';
import {
  generateBalancedMatchups,
  getMatchingVariantsForMini,
  recalculateMatchup
} from '../matchmaker';
import type { MechCatalogSummary } from '../../types/mech';
import type { MatchmakerConfig, PhysicalMiniature } from '../../types/hangar';

const SAMPLE_CATALOG: MechCatalogSummary[] = [
  {
    id: 'warhammer-whm-6r',
    chassis: 'Warhammer',
    model: 'WHM-6R',
    fullName: 'Warhammer WHM-6R',
    tonnage: 70,
    weightClass: 'Heavy',
    config: 'Biped',
    techBase: 'Inner Sphere',
    rulesLevel: 'Introductory',
    era: 'Succession Wars',
    year: 3025,
    bv2: 1299,
    walkMP: 4,
    jumpMP: 0,
    totalArmor: 160,
    weaponSummary: ['2x PPC', '2x Medium Laser']
  },
  {
    id: 'warhammer-whm-6d',
    chassis: 'Warhammer',
    model: 'WHM-6D',
    fullName: 'Warhammer WHM-6D',
    tonnage: 70,
    weightClass: 'Heavy',
    config: 'Biped',
    techBase: 'Inner Sphere',
    rulesLevel: 'Introductory',
    era: 'Succession Wars',
    year: 3025,
    bv2: 1471,
    walkMP: 4,
    jumpMP: 0,
    totalArmor: 208,
    weaponSummary: ['2x PPC', '2x Medium Laser']
  },
  {
    id: 'marauder-mad-3r',
    chassis: 'Marauder',
    model: 'MAD-3R',
    fullName: 'Marauder MAD-3R',
    tonnage: 75,
    weightClass: 'Heavy',
    config: 'Biped',
    techBase: 'Inner Sphere',
    rulesLevel: 'Introductory',
    era: 'Succession Wars',
    year: 3025,
    bv2: 1363,
    walkMP: 4,
    jumpMP: 0,
    totalArmor: 184,
    weaponSummary: ['2x PPC', '1x AC/5']
  },
  {
    id: 'thunderbolt-tdr-5s',
    chassis: 'Thunderbolt',
    model: 'TDR-5S',
    fullName: 'Thunderbolt TDR-5S',
    tonnage: 65,
    weightClass: 'Heavy',
    config: 'Biped',
    techBase: 'Inner Sphere',
    rulesLevel: 'Introductory',
    era: 'Succession Wars',
    year: 3025,
    bv2: 1335,
    walkMP: 4,
    jumpMP: 0,
    totalArmor: 208,
    weaponSummary: ['1x Large Laser', '1x LRM 15']
  },
  {
    id: 'catapult-cplt-c1',
    chassis: 'Catapult',
    model: 'CPLT-C1',
    fullName: 'Catapult CPLT-C1',
    tonnage: 65,
    weightClass: 'Heavy',
    config: 'Biped',
    techBase: 'Inner Sphere',
    rulesLevel: 'Introductory',
    era: 'Succession Wars',
    year: 3025,
    bv2: 1399,
    walkMP: 4,
    jumpMP: 4,
    totalArmor: 160,
    weaponSummary: ['2x LRM 15', '4x Medium Laser']
  },
  {
    id: 'wolverine-wvr-6r',
    chassis: 'Wolverine',
    model: 'WVR-6R',
    fullName: 'Wolverine WVR-6R',
    tonnage: 55,
    weightClass: 'Medium',
    config: 'Biped',
    techBase: 'Inner Sphere',
    rulesLevel: 'Introductory',
    era: 'Succession Wars',
    year: 3025,
    bv2: 1101,
    walkMP: 5,
    jumpMP: 5,
    totalArmor: 152,
    weaponSummary: ['1x AC/5', '1x SRM 6']
  },
  {
    id: 'shadow-hawk-shd-2h',
    chassis: 'Shadow Hawk',
    model: 'SHD-2H',
    fullName: 'Shadow Hawk SHD-2H',
    tonnage: 55,
    weightClass: 'Medium',
    config: 'Biped',
    techBase: 'Inner Sphere',
    rulesLevel: 'Introductory',
    era: 'Succession Wars',
    year: 3025,
    bv2: 1064,
    walkMP: 5,
    jumpMP: 3,
    totalArmor: 152,
    weaponSummary: ['1x AC/5', '1x LRM 5']
  },
  {
    id: 'griffin-grf-1n',
    chassis: 'Griffin',
    model: 'GRF-1N',
    fullName: 'Griffin GRF-1N',
    tonnage: 55,
    weightClass: 'Medium',
    config: 'Biped',
    techBase: 'Inner Sphere',
    rulesLevel: 'Introductory',
    era: 'Succession Wars',
    year: 3025,
    bv2: 1272,
    walkMP: 5,
    jumpMP: 5,
    totalArmor: 152,
    weaponSummary: ['1x PPC', '1x LRM 10']
  },
  {
    id: 'locust-lct-1v',
    chassis: 'Locust',
    model: 'LCT-1V',
    fullName: 'Locust LCT-1V',
    tonnage: 20,
    weightClass: 'Light',
    config: 'Biped',
    techBase: 'Inner Sphere',
    rulesLevel: 'Introductory',
    era: 'Succession Wars',
    year: 3025,
    bv2: 432,
    walkMP: 8,
    jumpMP: 0,
    totalArmor: 64,
    weaponSummary: ['1x Medium Laser', '2x Machine Gun']
  }
];

const SAMPLE_HANGAR: PhysicalMiniature[] = [
  { id: 'm-whm', chassis: 'Warhammer', quantity: 1, allowAnyVariant: true },
  { id: 'm-mad', chassis: 'Marauder', quantity: 1, allowAnyVariant: true },
  { id: 'm-tdr', chassis: 'Thunderbolt', quantity: 1, allowAnyVariant: true },
  { id: 'm-cplt', chassis: 'Catapult', quantity: 1, allowAnyVariant: true },
  { id: 'm-wvr', chassis: 'Wolverine', quantity: 2, allowAnyVariant: true },
  { id: 'm-shd', chassis: 'Shadow Hawk', quantity: 1, allowAnyVariant: true },
  { id: 'm-grf', chassis: 'Griffin', quantity: 1, allowAnyVariant: true },
  { id: 'm-lct', chassis: 'Locust', quantity: 1, allowAnyVariant: true }
];

describe('Matchmaker engine', () => {
  it('filters matching variants respecting exactModel, era, and techBase', () => {
    const anyWhm = getMatchingVariantsForMini(
      { id: '1', chassis: 'Warhammer', quantity: 1, allowAnyVariant: true },
      SAMPLE_CATALOG,
      ['Succession Wars'],
      ['Inner Sphere']
    );
    expect(anyWhm).toHaveLength(2);

    const exactWhm = getMatchingVariantsForMini(
      { id: '1', chassis: 'Warhammer', quantity: 1, allowAnyVariant: false, exactModel: 'WHM-6R' },
      SAMPLE_CATALOG,
      ['Succession Wars'],
      ['Inner Sphere']
    );
    expect(exactWhm).toHaveLength(1);
    expect(exactWhm[0].id).toBe('warhammer-whm-6r');
  });

  it('guarantees disjoint physical miniatures across Team A and Team B and respects pins', () => {
    const config: MatchmakerConfig = {
      targetBv2: 4800,
      tolerancePercent: 5,
      teamASize: 4,
      teamBSize: 4,
      allowedEras: ['Succession Wars'],
      allowedTechBases: ['Inner Sphere'],
      allowPilotSkillAdjustment: true,
      balanceWeightClasses: true,
      pins: [
        {
          team: 'A',
          miniatureId: 'm-whm',
          chassis: 'Warhammer',
          lockedVariantId: 'warhammer-whm-6r',
          gunnery: 3,
          piloting: 4
        }
      ]
    };

    const results = generateBalancedMatchups(SAMPLE_HANGAR, SAMPLE_CATALOG, config, [], 3);
    expect(results.length).toBeGreaterThan(0);

    const best = results[0];
    expect(best.teamA).toHaveLength(4);
    expect(best.teamB).toHaveLength(4);

    // Pinned Warhammer must be on Team A with locked variant & pilot 3/4
    const pinnedWhm = best.teamA.find((u) => u.miniatureId === 'm-whm');
    expect(pinnedWhm).toBeDefined();
    expect(pinnedWhm?.mechId).toBe('warhammer-whm-6r');
    expect(pinnedWhm?.gunnery).toBe(3);
    expect(pinnedWhm?.piloting).toBe(4);

    // Disjoint physical miniature quantity check across both teams
    const counts = new Map<string, number>();
    for (const unit of [...best.teamA, ...best.teamB]) {
      counts.set(unit.miniatureId, (counts.get(unit.miniatureId) || 0) + 1);
    }
    for (const mini of SAMPLE_HANGAR) {
      expect(counts.get(mini.id) || 0).toBeLessThanOrEqual(mini.quantity);
    }

    // BV2 balance check
    expect(best.bvDiffPercent).toBeLessThan(10);

    // Recalculate consistency
    const recalc = recalculateMatchup(best.teamA, best.teamB);
    expect(recalc.teamABv2).toBe(best.teamABv2);
    expect(recalc.teamBBv2).toBe(best.teamBBv2);
    expect(recalc.bvDifference).toBe(best.bvDifference);
  });
});
