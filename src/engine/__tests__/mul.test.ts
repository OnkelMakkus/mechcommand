import { describe, expect, it } from 'vitest';
import { exportMul, parseMul } from '../mul';
import { INTERNAL_STRUCTURE_TABLE, type MechRecord } from '../../types/mech';

function makeDummyMech(chassis: string, model: string, quad = false): MechRecord {
  return {
    id: `${chassis}-${model}`.toLowerCase(),
    chassis,
    model,
    fullName: `${chassis} ${model}`,
    tonnage: 70,
    weightClass: 'Heavy',
    config: quad ? 'Quad' : 'Biped',
    techBase: 'Inner Sphere',
    rulesLevel: 'Introductory',
    era: 'Succession Wars',
    year: 3025,
    bv2: 1299,
    engineRating: 280,
    engineType: 'Standard',
    walkMP: 4,
    runMP: 6,
    jumpMP: 0,
    structureType: 'Standard',
    armorType: 'Standard',
    heatSinksCount: 18,
    heatSinkType: 'Single',
    heatDissipation: 18,
    armor: {
      HD: 9,
      CT: 22,
      CTR: 9,
      LT: 22,
      LTR: 8,
      RT: 22,
      RTR: 8,
      LA: 20,
      RA: 20,
      LL: 15,
      RL: 15
    },
    structure: { ...INTERNAL_STRUCTURE_TABLE[70] },
    weapons: [],
    ammoBins: [],
    criticals: { HD: [], CT: [], LT: [], RT: [], LA: [], RA: [], LL: [], RL: [] }
  };
}

describe('MUL XML parser and exporter', () => {
  it('round-trips a lance force list with pilot names and skills', () => {
    const whm = makeDummyMech('Warhammer', 'WHM-6R');
    const mad = makeDummyMech('Marauder', 'MAD-3R');
    const goliath = makeDummyMech('Goliath', 'GOL-1H', true);

    const xml = exportMul([
      { mech: whm, gunnery: 3, piloting: 4, pilotName: 'Natasha Kerensky' },
      { mech: mad, gunnery: 4, piloting: 5, pilotName: 'Grayson "Death" Carlyle' },
      { mech: goliath }
    ]);

    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('type="Quad"');
    expect(xml).toContain('&quot;Death&quot;');

    const parsed = parseMul(xml);
    expect(parsed).toHaveLength(3);
    expect(parsed[0]).toEqual({
      chassis: 'Warhammer',
      model: 'WHM-6R',
      gunnery: 3,
      piloting: 4,
      pilotName: 'Natasha Kerensky'
    });
    expect(parsed[1]).toEqual({
      chassis: 'Marauder',
      model: 'MAD-3R',
      gunnery: 4,
      piloting: 5,
      pilotName: 'Grayson "Death" Carlyle'
    });
    expect(parsed[2]).toEqual({
      chassis: 'Goliath',
      model: 'GOL-1H',
      gunnery: 4,
      piloting: 5,
      pilotName: 'MechWarrior'
    });
  });

  it('defaults pilot skills to 4/5 when pilot element is omitted', () => {
    const xml = `<unit><entity chassis="Atlas" model="AS7-D" type="Biped"/></unit>`;
    const parsed = parseMul(xml);
    expect(parsed).toEqual([{ chassis: 'Atlas', model: 'AS7-D', gunnery: 4, piloting: 5 }]);
  });
});
