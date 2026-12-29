import { describe, expect, it } from 'vitest';
import {
  generateBalancedMatchups,
  getFactionBaselinePilotSkills,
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
    id: 'warhammer-whm-8d',
    chassis: 'Warhammer',
    model: 'WHM-8D',
    fullName: 'Warhammer WHM-8D',
    tonnage: 70,
    weightClass: 'Heavy',
    config: 'Biped',
    techBase: 'Inner Sphere',
    rulesLevel: 'Standard',
    era: 'Civil War',
    year: 3064,
    bv2: 1642,
    walkMP: 4,
    jumpMP: 0,
    totalArmor: 216,
    weaponSummary: ['2x ER PPC', '2x Medium Pulse Laser']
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
    id: 'atlas-as7-d',
    chassis: 'Atlas',
    model: 'AS7-D',
    fullName: 'Atlas AS7-D',
    tonnage: 100,
    weightClass: 'Assault',
    config: 'Biped',
    techBase: 'Inner Sphere',
    rulesLevel: 'Introductory',
    era: 'Succession Wars',
    year: 3025,
    bv2: 1897,
    walkMP: 3,
    jumpMP: 0,
    totalArmor: 304,
    weaponSummary: ['1x AC/20', '1x LRM 20', '1x SRM 6']
  },
  {
    id: 'awesome-aws-8q',
    chassis: 'Awesome',
    model: 'AWS-8Q',
    fullName: 'Awesome AWS-8Q',
    tonnage: 80,
    weightClass: 'Assault',
    config: 'Biped',
    techBase: 'Inner Sphere',
    rulesLevel: 'Introductory',
    era: 'Succession Wars',
    year: 3025,
    bv2: 1605,
    walkMP: 3,
    jumpMP: 0,
    totalArmor: 240,
    weaponSummary: ['3x PPC']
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
  },
  {
    id: 'jenner-jr7-d',
    chassis: 'Jenner',
    model: 'JR7-D',
    fullName: 'Jenner JR7-D',
    tonnage: 35,
    weightClass: 'Light',
    config: 'Biped',
    techBase: 'Inner Sphere',
    rulesLevel: 'Introductory',
    era: 'Succession Wars',
    year: 3025,
    bv2: 875,
    walkMP: 7,
    jumpMP: 5,
    totalArmor: 64,
    weaponSummary: ['4x Medium Laser', '1x SRM 4']
  },
  {
    id: 'spider-sdr-5v',
    chassis: 'Spider',
    model: 'SDR-5V',
    fullName: 'Spider SDR-5V',
    tonnage: 30,
    weightClass: 'Light',
    config: 'Biped',
    techBase: 'Inner Sphere',
    rulesLevel: 'Introductory',
    era: 'Succession Wars',
    year: 3025,
    bv2: 621,
    walkMP: 8,
    jumpMP: 8,
    totalArmor: 56,
    weaponSummary: ['2x Medium Laser']
  },
  {
    id: 'raven-rvn-3l',
    chassis: 'Raven',
    model: 'RVN-3L',
    fullName: 'Raven RVN-3L',
    tonnage: 35,
    weightClass: 'Light',
    config: 'Biped',
    techBase: 'Inner Sphere',
    rulesLevel: 'Standard',
    era: 'Clan Invasion',
    year: 3050,
    bv2: 708,
    walkMP: 6,
    jumpMP: 0,
    totalArmor: 88,
    weaponSummary: ['2x Medium Laser', '1x SRM 6']
  },
  {
    id: 'timber-wolf-prime',
    chassis: 'Timber Wolf',
    model: 'Prime',
    fullName: 'Timber Wolf Prime',
    tonnage: 75,
    weightClass: 'Heavy',
    config: 'Biped Omnimech',
    techBase: 'Clan',
    rulesLevel: 'Standard',
    era: 'Clan Invasion',
    year: 3050,
    bv2: 2737,
    walkMP: 5,
    jumpMP: 0,
    totalArmor: 240,
    weaponSummary: ['2x ER Large Laser', '2x LRM 20']
  },
  {
    id: 'stormcrow-prime',
    chassis: 'Stormcrow',
    model: 'Prime',
    fullName: 'Stormcrow Prime',
    tonnage: 55,
    weightClass: 'Medium',
    config: 'Biped Omnimech',
    techBase: 'Clan',
    rulesLevel: 'Standard',
    era: 'Clan Invasion',
    year: 3050,
    bv2: 2073,
    walkMP: 6,
    jumpMP: 0,
    totalArmor: 182,
    weaponSummary: ['2x ER Large Laser', '3x ER Medium Laser']
  },
  {
    id: 'adder-prime',
    chassis: 'Adder',
    model: 'Prime',
    fullName: 'Adder Prime',
    tonnage: 35,
    weightClass: 'Light',
    config: 'Biped Omnimech',
    techBase: 'Clan',
    rulesLevel: 'Standard',
    era: 'Clan Invasion',
    year: 3050,
    bv2: 2083,
    walkMP: 6,
    jumpMP: 0,
    totalArmor: 115,
    weaponSummary: ['2x ER PPC']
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
      {
        id: '1',
        chassis: 'Warhammer',
        quantity: 1,
        allowAnyVariant: false,
        exactModel: 'WHM-6R'
      },
      SAMPLE_CATALOG,
      ['Succession Wars'],
      ['Inner Sphere']
    );
    expect(exactWhm).toHaveLength(1);
    expect(exactWhm[0].id).toBe('warhammer-whm-6r');
  });

  it('supports year-range filtering with includeEarlierYears true vs false', () => {
    const whmMini: PhysicalMiniature = {
      id: '1',
      chassis: 'Warhammer',
      quantity: 1,
      allowAnyVariant: true
    };

    // Up to 3052 with includeEarlierYears=true -> includes 3025 WHM-6R & 6D, excludes 3064 WHM-8D
    const upTo3052 = getMatchingVariantsForMini(
      whmMini,
      SAMPLE_CATALOG,
      ['Succession Wars'],
      ['Inner Sphere'],
      { yearMin: 3050, yearMax: 3052, includeEarlierYears: true }
    );
    expect(upTo3052.map((v) => v.id)).toEqual([
      'warhammer-whm-6r',
      'warhammer-whm-6d'
    ]);

    // Strict 3050–3070 with includeEarlierYears=false -> only 3064 WHM-8D
    const strictCivilWar = getMatchingVariantsForMini(
      whmMini,
      SAMPLE_CATALOG,
      ['Succession Wars'],
      ['Inner Sphere'],
      { yearMin: 3050, yearMax: 3070, includeEarlierYears: false }
    );
    expect(strictCivilWar).toHaveLength(1);
    expect(strictCivilWar[0].id).toBe('warhammer-whm-8d');
  });

  it('assigns IS 4/5 and Clan 3/4 default pilot skills', () => {
    expect(getFactionBaselinePilotSkills('Inner Sphere')).toEqual({
      gunnery: 4,
      piloting: 5
    });
    expect(getFactionBaselinePilotSkills('Clan')).toEqual({
      gunnery: 3,
      piloting: 4
    });

    const mixedHangar: PhysicalMiniature[] = [
      { id: 'is-1', chassis: 'Atlas', quantity: 1, allowAnyVariant: true },
      { id: 'is-2', chassis: 'Awesome', quantity: 1, allowAnyVariant: true },
      { id: 'is-3', chassis: 'Warhammer', quantity: 1, allowAnyVariant: true },
      { id: 'cl-1', chassis: 'Timber Wolf', quantity: 1, allowAnyVariant: true },
      { id: 'cl-2', chassis: 'Stormcrow', quantity: 1, allowAnyVariant: true }
    ];

    const res = generateBalancedMatchups(
      mixedHangar,
      SAMPLE_CATALOG,
      {
        targetBv2: 5500,
        tolerancePercent: 15,
        teamASize: 3,
        teamBSize: 2,
        allowedEras: ['Succession Wars', 'Clan Invasion'],
        allowedTechBases: ['Inner Sphere', 'Clan'],
        allowPilotSkillAdjustment: false,
        balanceWeightClasses: false,
        pins: [],
        yearMin: 2781,
        yearMax: 3055,
        includeEarlierYears: true,
        category: 'is-vs-clan'
      },
      [],
      1
    );

    expect(res).toHaveLength(1);
    const matchup = res[0];
    expect(matchup.category).toBe('is-vs-clan');

    // Team A must be strictly Inner Sphere at 4/5
    for (const u of matchup.teamA) {
      expect(u.techBase).toBe('Inner Sphere');
      expect(u.gunnery).toBe(4);
      expect(u.piloting).toBe(5);
    }

    // Team B must be strictly Clan at 3/4
    for (const u of matchup.teamB) {
      expect(u.techBase).toBe('Clan');
      expect(u.gunnery).toBe(3);
      expect(u.piloting).toBe(4);
    }
  });

  it('generates tactical category matchups (scout & heavy-assault) from catalog pool', () => {
    const scoutResults = generateBalancedMatchups(
      [],
      SAMPLE_CATALOG,
      {
        targetBv2: 1600,
        tolerancePercent: 15,
        teamASize: 2,
        teamBSize: 2,
        allowedEras: ['Succession Wars', 'Clan Invasion'],
        allowedTechBases: ['Inner Sphere'],
        allowPilotSkillAdjustment: true,
        balanceWeightClasses: true,
        pins: [],
        yearMax: 3052,
        includeEarlierYears: true,
        category: 'scout',
        sourcePool: 'catalog'
      },
      [],
      1
    );

    expect(scoutResults).toHaveLength(1);
    const scoutUnits = [...scoutResults[0].teamA, ...scoutResults[0].teamB];
    const lightOrMedCount = scoutUnits.filter((u) => u.tonnage <= 55).length;
    expect(lightOrMedCount).toBe(4);

    const heavyAssaultResults = generateBalancedMatchups(
      [],
      SAMPLE_CATALOG,
      {
        targetBv2: 3200,
        tolerancePercent: 15,
        teamASize: 2,
        teamBSize: 2,
        allowedEras: ['Succession Wars'],
        allowedTechBases: ['Inner Sphere'],
        allowPilotSkillAdjustment: true,
        balanceWeightClasses: true,
        pins: [],
        yearMax: 3025,
        includeEarlierYears: true,
        category: 'heavy-assault',
        sourcePool: 'catalog'
      },
      [],
      1
    );

    expect(heavyAssaultResults).toHaveLength(1);
    const heavyUnits = [
      ...heavyAssaultResults[0].teamA,
      ...heavyAssaultResults[0].teamB
    ];
    for (const u of heavyUnits) {
      expect(u.tonnage).toBeGreaterThanOrEqual(65);
    }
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

    const results = generateBalancedMatchups(
      SAMPLE_HANGAR,
      SAMPLE_CATALOG,
      config,
      [],
      3
    );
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

  it('supports Pre-Picks with Any Variant (Auto) vs Exact Variant in both hangar and catalog modes (disjoint)', () => {
    // Hangar mode: Warhammer pinned on Team A (Any Variant / Auto) and Marauder pinned on Team B (Exact Variant)
    const hangarResults = generateBalancedMatchups(
      SAMPLE_HANGAR,
      SAMPLE_CATALOG,
      {
        targetBv2: 4800,
        tolerancePercent: 8,
        teamASize: 4,
        teamBSize: 4,
        allowedEras: ['Succession Wars'],
        allowedTechBases: ['Inner Sphere'],
        allowPilotSkillAdjustment: false,
        balanceWeightClasses: true,
        sourcePool: 'hangar',
        pins: [
          {
            team: 'A',
            miniatureId: 'm-whm',
            chassis: 'Warhammer'
          },
          {
            team: 'B',
            miniatureId: 'm-mad',
            chassis: 'Marauder',
            lockedVariantId: 'marauder-mad-3r'
          }
        ]
      },
      [],
      2
    );

    expect(hangarResults.length).toBeGreaterThan(0);
    for (const r of hangarResults) {
      const whmA = r.teamA.find((u) => u.miniatureId === 'm-whm');
      const madB = r.teamB.find((u) => u.miniatureId === 'm-mad');
      expect(whmA).toBeDefined();
      expect(['warhammer-whm-6r', 'warhammer-whm-6d']).toContain(whmA?.mechId);
      expect(madB).toBeDefined();
      expect(madB?.mechId).toBe('marauder-mad-3r');

      // Disjointness check
      const counts = new Map<string, number>();
      for (const u of [...r.teamA, ...r.teamB]) {
        counts.set(u.miniatureId, (counts.get(u.miniatureId) || 0) + 1);
      }
      for (const mini of SAMPLE_HANGAR) {
        expect(counts.get(mini.id) || 0).toBeLessThanOrEqual(mini.quantity);
      }
    }

    // Catalog mode: Any Variant (Auto) pin on Team A + Exact Variant pin on Team B
    const catalogResults = generateBalancedMatchups(
      [],
      SAMPLE_CATALOG,
      {
        targetBv2: 2600,
        tolerancePercent: 10,
        teamASize: 2,
        teamBSize: 2,
        allowedEras: ['Succession Wars', 'Civil War'],
        allowedTechBases: ['Inner Sphere'],
        allowPilotSkillAdjustment: false,
        balanceWeightClasses: false,
        sourcePool: 'catalog',
        pins: [
          {
            team: 'A',
            miniatureId: 'catalog-warhammer',
            chassis: 'Warhammer'
          },
          {
            team: 'B',
            miniatureId: 'catalog-atlas',
            chassis: 'Atlas',
            lockedVariantId: 'atlas-as7-d'
          }
        ]
      },
      [],
      2
    );

    expect(catalogResults.length).toBeGreaterThan(0);
    for (const r of catalogResults) {
      expect(r.teamA.some((u) => u.chassis === 'Warhammer')).toBe(true);
      expect(r.teamB.some((u) => u.mechId === 'atlas-as7-d')).toBe(true);
      // Disjoint chassis across Team A and Team B in catalog mode
      const allIds = [...r.teamA, ...r.teamB].map((u) => u.miniatureId);
      expect(new Set(allIds).size).toBe(allIds.length);
    }
  });

  it('optimizes tonnage delta in balanceMode: "tonnage" without BV2 warnings', () => {
    const results = generateBalancedMatchups(
      SAMPLE_HANGAR,
      SAMPLE_CATALOG,
      {
        targetBv2: 1000, // deliberately low BV2 target to prove it is ignored
        tolerancePercent: 2,
        teamASize: 4,
        teamBSize: 4,
        allowedEras: ['Succession Wars'],
        allowedTechBases: ['Inner Sphere'],
        allowPilotSkillAdjustment: false,
        balanceWeightClasses: false,
        pins: [],
        balanceMode: 'tonnage',
        targetTonnage: 240
      },
      [],
      3
    );

    expect(results.length).toBeGreaterThan(0);
    const best = results[0];
    expect(best.balanceMode).toBe('tonnage');
    expect(best.teamA).toHaveLength(4);
    expect(best.teamB).toHaveLength(4);
    expect(Math.abs(best.teamATonnage - best.teamBTonnage)).toBeLessThanOrEqual(20);
    expect(best.warnings.some((w) => w.includes('BV2'))).toBe(false);
  });

  it('mirrors identical weight-class multisets in balanceMode: "weight-class"', () => {
    const results = generateBalancedMatchups(
      [],
      SAMPLE_CATALOG,
      {
        targetBv2: 5000,
        tolerancePercent: 5,
        teamASize: 4,
        teamBSize: 4,
        allowedEras: ['Succession Wars'],
        allowedTechBases: ['Inner Sphere'],
        allowPilotSkillAdjustment: false,
        balanceWeightClasses: false,
        sourcePool: 'catalog',
        pins: [
          {
            team: 'A',
            miniatureId: 'catalog-atlas',
            chassis: 'Atlas',
            lockedVariantId: 'atlas-as7-d'
          }
        ],
        balanceMode: 'weight-class'
      },
      [],
      3
    );

    expect(results.length).toBeGreaterThan(0);
    const best = results[0];
    expect(best.balanceMode).toBe('weight-class');
    expect(best.teamA.some((u) => u.mechId === 'atlas-as7-d')).toBe(true);

    const classesA = best.teamA.map((u) => u.weightClass).sort();
    const classesB = best.teamB.map((u) => u.weightClass).sort();
    expect(classesA).toEqual(classesB);
  });

  it('generates valid disjoint random matchups in balanceMode: "random" without BV2 failure', () => {
    const results = generateBalancedMatchups(
      SAMPLE_HANGAR,
      SAMPLE_CATALOG,
      {
        targetBv2: 500, // deliberately extreme BV2 target
        tolerancePercent: 1,
        teamASize: 4,
        teamBSize: 4,
        allowedEras: ['Succession Wars'],
        allowedTechBases: ['Inner Sphere'],
        allowPilotSkillAdjustment: false,
        balanceWeightClasses: false,
        pins: [
          {
            team: 'A',
            miniatureId: 'm-whm',
            chassis: 'Warhammer'
          }
        ],
        balanceMode: 'random'
      },
      [],
      3
    );

    expect(results.length).toBe(3);
    for (const r of results) {
      expect(r.balanceMode).toBe('random');
      expect(r.teamA).toHaveLength(4);
      expect(r.teamB).toHaveLength(4);
      expect(r.teamA.some((u) => u.miniatureId === 'm-whm')).toBe(true);
      expect(r.warnings.some((w) => w.includes('BV2'))).toBe(false);

      const counts = new Map<string, number>();
      for (const u of [...r.teamA, ...r.teamB]) {
        counts.set(u.miniatureId, (counts.get(u.miniatureId) || 0) + 1);
      }
      for (const mini of SAMPLE_HANGAR) {
        expect(counts.get(mini.id) || 0).toBeLessThanOrEqual(mini.quantity);
      }
    }
  });
});
