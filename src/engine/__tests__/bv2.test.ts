import { describe, expect, it } from 'vitest';
import {
  calculateAdjustedBv2,
  calculateMechBv2,
  getPilotSkillMultiplier
} from '../bv2';
import { parseMtf } from '../mtf';
import { INTERNAL_STRUCTURE_TABLE, type MechRecord } from '../../types/mech';

const WARHAMMER_6R_MTF = `Version:1.0
Warhammer
WHM-6R

Config:Biped
TechBase:Inner Sphere
Era:3025
Rules Level:1

Mass:70
Engine:280 Fusion Engine
Structure:Standard
Myomer:Standard

Heat Sinks:18 Single
Walk MP:4
Jump MP:0

Armor:Standard
LA armor:20
RA armor:20
LT armor:22
RT armor:22
CT armor:22
HD armor:9
LL armor:15
RL armor:15
RTL armor:8
RTR armor:8
RTC armor:9

Weapons:9
1 PPC, Left Arm
1 PPC, Right Arm
1 Medium Laser, Left Torso
1 Medium Laser, Right Torso
1 Small Laser, Left Torso
1 Small Laser, Right Torso
1 Machine Gun, Left Torso
1 Machine Gun, Right Torso
1 SRM 6, Right Torso

Left Arm:
Shoulder
Upper Arm Actuator
Lower Arm Actuator
PPC
PPC
PPC
-Empty-
-Empty-
-Empty-
-Empty-
-Empty-
-Empty-

Right Arm:
Shoulder
Upper Arm Actuator
Lower Arm Actuator
PPC
PPC
PPC
-Empty-
-Empty-
-Empty-
-Empty-
-Empty-
-Empty-

Left Torso:
Heat Sink
Heat Sink
Medium Laser
Small Laser
Machine Gun
-Empty-
-Empty-
-Empty-
-Empty-
-Empty-
-Empty-
-Empty-

Right Torso:
Heat Sink
Heat Sink
SRM 6
SRM 6
Medium Laser
Small Laser
Machine Gun
IS Ammo SRM-6
-Empty-
-Empty-
-Empty-
-Empty-

Center Torso:
Fusion Engine
Fusion Engine
Fusion Engine
Gyro
Gyro
Gyro
Gyro
Fusion Engine
Fusion Engine
Fusion Engine
IS Ammo MG - Full
-Empty-

Head:
Life Support
Sensors
Cockpit
-Empty-
Sensors
Life Support

Left Leg:
Hip
Upper Leg Actuator
Lower Leg Actuator
Foot Actuator
Heat Sink
Heat Sink

Right Leg:
Hip
Upper Leg Actuator
Lower Leg Actuator
Foot Actuator
Heat Sink
Heat Sink
`;

function makeLocust(): MechRecord {
  return {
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
    bv2: 0,
    engineRating: 160,
    engineType: 'Standard',
    walkMP: 8,
    runMP: 12,
    jumpMP: 0,
    structureType: 'Standard',
    armorType: 'Standard',
    heatSinksCount: 10,
    heatSinkType: 'Single',
    heatDissipation: 10,
    armor: {
      HD: 8,
      CT: 10,
      CTR: 2,
      LT: 8,
      LTR: 2,
      RT: 8,
      RTR: 2,
      LA: 4,
      RA: 4,
      LL: 8,
      RL: 8
    },
    structure: { ...INTERNAL_STRUCTURE_TABLE[20] },
    weapons: [
      {
        id: 'w1',
        name: 'Medium Laser',
        location: 'CT',
        heat: 3,
        damage: 5,
        minRange: 0,
        shortRange: 3,
        mediumRange: 6,
        longRange: 9
      },
      {
        id: 'w2',
        name: 'Machine Gun',
        location: 'LA',
        heat: 0,
        damage: 2,
        minRange: 0,
        shortRange: 1,
        mediumRange: 2,
        longRange: 3
      },
      {
        id: 'w3',
        name: 'Machine Gun',
        location: 'RA',
        heat: 0,
        damage: 2,
        minRange: 0,
        shortRange: 1,
        mediumRange: 2,
        longRange: 3
      }
    ],
    ammoBins: [
      {
        id: 'a1',
        ammoType: 'IS Ammo MG',
        location: 'CT',
        slotIndex: 10,
        shotsMax: 200,
        explosive: true
      }
    ],
    criticals: { HD: [], CT: [], LT: [], RT: [], LA: [], RA: [], LL: [], RL: [] }
  };
}

function makeAtlas(): MechRecord {
  return {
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
    bv2: 0,
    engineRating: 300,
    engineType: 'Standard',
    walkMP: 3,
    runMP: 5,
    jumpMP: 0,
    structureType: 'Standard',
    armorType: 'Standard',
    heatSinksCount: 20,
    heatSinkType: 'Single',
    heatDissipation: 20,
    armor: {
      HD: 9,
      CT: 47,
      CTR: 14,
      LT: 32,
      LTR: 10,
      RT: 32,
      RTR: 10,
      LA: 34,
      RA: 34,
      LL: 41,
      RL: 41
    },
    structure: { ...INTERNAL_STRUCTURE_TABLE[100] },
    weapons: [
      {
        id: 'w1',
        name: 'Autocannon/20',
        location: 'RT',
        heat: 7,
        damage: 20,
        minRange: 0,
        shortRange: 3,
        mediumRange: 6,
        longRange: 9
      },
      {
        id: 'w2',
        name: 'LRM 20',
        location: 'LT',
        heat: 6,
        damage: 20,
        minRange: 6,
        shortRange: 7,
        mediumRange: 14,
        longRange: 21
      },
      {
        id: 'w3',
        name: 'SRM 6',
        location: 'LT',
        heat: 4,
        damage: 12,
        minRange: 0,
        shortRange: 3,
        mediumRange: 6,
        longRange: 9
      },
      {
        id: 'w4',
        name: 'Medium Laser',
        location: 'LA',
        heat: 3,
        damage: 5,
        minRange: 0,
        shortRange: 3,
        mediumRange: 6,
        longRange: 9
      },
      {
        id: 'w5',
        name: 'Medium Laser',
        location: 'RA',
        heat: 3,
        damage: 5,
        minRange: 0,
        shortRange: 3,
        mediumRange: 6,
        longRange: 9
      },
      {
        id: 'w6',
        name: 'Medium Laser',
        location: 'CT',
        rear: true,
        heat: 3,
        damage: 5,
        minRange: 0,
        shortRange: 3,
        mediumRange: 6,
        longRange: 9
      },
      {
        id: 'w7',
        name: 'Medium Laser',
        location: 'CT',
        rear: true,
        heat: 3,
        damage: 5,
        minRange: 0,
        shortRange: 3,
        mediumRange: 6,
        longRange: 9
      }
    ],
    ammoBins: [
      { id: 'a1', ammoType: 'IS Ammo AC/20', location: 'RT', slotIndex: 0, shotsMax: 5, explosive: true },
      { id: 'a2', ammoType: 'IS Ammo AC/20', location: 'RT', slotIndex: 1, shotsMax: 5, explosive: true },
      { id: 'a3', ammoType: 'IS Ammo LRM-20', location: 'LT', slotIndex: 0, shotsMax: 6, explosive: true },
      { id: 'a4', ammoType: 'IS Ammo LRM-20', location: 'LT', slotIndex: 1, shotsMax: 6, explosive: true },
      { id: 'a5', ammoType: 'IS Ammo SRM-6', location: 'LT', slotIndex: 2, shotsMax: 15, explosive: true }
    ],
    criticals: { HD: [], CT: [], LT: [], RT: [], LA: [], RA: [], LL: [], RL: [] }
  };
}

describe('BV2 rules engine', () => {
  it('returns official TechManual pilot skill multipliers', () => {
    expect(getPilotSkillMultiplier(4, 5)).toBe(1.0);
    expect(getPilotSkillMultiplier(3, 4)).toBe(1.32);
    expect(getPilotSkillMultiplier(3, 5)).toBe(1.2);
    expect(getPilotSkillMultiplier(4, 4)).toBe(1.1);
    expect(getPilotSkillMultiplier(5, 5)).toBe(0.86);
    expect(getPilotSkillMultiplier(5, 6)).toBe(0.77);
    expect(getPilotSkillMultiplier(0, 0)).toBe(2.42);
    expect(getPilotSkillMultiplier(8, 8)).toBe(0.43);

    // Clamping out-of-bounds
    expect(getPilotSkillMultiplier(-2, -1)).toBe(2.42);
    expect(getPilotSkillMultiplier(12, 12)).toBe(0.43);
  });

  it('adjusts BV2 accurately for pilot skill', () => {
    expect(calculateAdjustedBv2(1299, 4, 5)).toBe(1299);
    expect(calculateAdjustedBv2(1299, 3, 4)).toBe(Math.round(1299 * 1.32));
    expect(calculateAdjustedBv2(1000, 5, 5)).toBe(860);
  });

  it('computes realistic BV2 for Warhammer WHM-6R (~1299)', () => {
    const whm = parseMtf(WARHAMMER_6R_MTF);
    const res = calculateMechBv2(whm);
    expect(res.total).toBeGreaterThanOrEqual(1250);
    expect(res.total).toBeLessThanOrEqual(1360);
    expect(res.defensive).toBeGreaterThan(600);
    expect(res.offensive).toBeGreaterThan(550);
    expect(res.speedFactor).toBeCloseTo(1.121, 2);
    expect(res.breakdown.length).toBeGreaterThan(5);
  });

  it('computes realistic BV2 for Locust LCT-1V (~432) and Atlas AS7-D (~1897)', () => {
    const locustBv = calculateMechBv2(makeLocust());
    const atlasBv = calculateMechBv2(makeAtlas());

    expect(locustBv.total).toBeGreaterThanOrEqual(380);
    expect(locustBv.total).toBeLessThanOrEqual(500);

    expect(atlasBv.total).toBeGreaterThanOrEqual(1750);
    expect(atlasBv.total).toBeLessThanOrEqual(2050);
    expect(atlasBv.total).toBeGreaterThan(locustBv.total * 3);
  });
});
