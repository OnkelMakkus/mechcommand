import { describe, expect, it } from 'vitest';
import { exportMtf, parseMtf } from '../mtf';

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

describe('MTF parser and exporter', () => {
  it('parses Warhammer WHM-6R accurately and round-trips cleanly', () => {
    const parsed = parseMtf(WARHAMMER_6R_MTF);

    expect(parsed.chassis).toBe('Warhammer');
    expect(parsed.model).toBe('WHM-6R');
    expect(parsed.fullName).toBe('Warhammer WHM-6R');
    expect(parsed.tonnage).toBe(70);
    expect(parsed.weightClass).toBe('Heavy');
    expect(parsed.walkMP).toBe(4);
    expect(parsed.runMP).toBe(6);
    expect(parsed.jumpMP).toBe(0);
    expect(parsed.heatSinksCount).toBe(18);
    expect(parsed.heatDissipation).toBe(18);

    // Check armor values
    expect(parsed.armor.LA).toBe(20);
    expect(parsed.armor.CT).toBe(22);
    expect(parsed.armor.CTR).toBe(9);
    expect(parsed.armor.LTR).toBe(8);
    expect(parsed.armor.RTR).toBe(8);

    // Check weapons & ammo
    expect(parsed.weapons.length).toBe(9);
    expect(parsed.ammoBins.length).toBe(2);
    expect(parsed.ammoBins.some((b) => b.location === 'RT')).toBe(true);
    expect(parsed.ammoBins.some((b) => b.location === 'CT')).toBe(true);

    // Multi-slot PPC grouping in Left Arm
    const laPpcSlots = parsed.criticals.LA.filter((s) => s.name === 'PPC');
    expect(laPpcSlots.length).toBe(3);
    expect(laPpcSlots[0].groupId).toBeDefined();
    expect(laPpcSlots[0].groupId).toBe(laPpcSlots[1].groupId);
    expect(laPpcSlots[1].groupId).toBe(laPpcSlots[2].groupId);

    // Roundtrip export -> parse
    const exported = exportMtf(parsed);
    const reparsed = parseMtf(exported);

    expect(reparsed.chassis).toBe(parsed.chassis);
    expect(reparsed.model).toBe(parsed.model);
    expect(reparsed.tonnage).toBe(parsed.tonnage);
    expect(reparsed.armor).toEqual(parsed.armor);
    expect(reparsed.weapons.length).toBe(parsed.weapons.length);
    expect(reparsed.ammoBins.length).toBe(parsed.ammoBins.length);
    expect(reparsed.bv2).toBe(parsed.bv2);
  });

  it('supports newer chassis:/model: MTF headers', () => {
    const modernMtf = `chassis:Timber Wolf
model:Prime
Config:Biped Omnimech
TechBase:Clan
Era:3050
Rules Level:2
Mass:75
Engine:375 XL Engine
Structure:Endo Steel
Heat Sinks:17 Double
Walk MP:5
Jump MP:0
Armor:Ferro-Fibrous
LA armor:24
RA armor:24
LT armor:25
RT armor:25
CT armor:36
HD armor:9
LL armor:32
RL armor:32
RTL armor:7
RTR armor:7
RTC armor:9
Weapons:2
2 CLERLargeLaser, Left Arm
`;
    const parsed = parseMtf(modernMtf);
    expect(parsed.chassis).toBe('Timber Wolf');
    expect(parsed.model).toBe('Prime');
    expect(parsed.techBase).toBe('Clan');
    expect(parsed.engineType).toBe('XL');
    expect(parsed.heatSinkType).toBe('Double');
    expect(parsed.heatDissipation).toBe(34);
    expect(parsed.weapons.length).toBe(2);
  });
});
