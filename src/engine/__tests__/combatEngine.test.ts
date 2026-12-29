import { describe, expect, it } from 'vitest';
import {
  HEAT_SCALE_EFFECTS,
  adjustAmmo,
  applyDamage,
  commitEndPhase,
  commitEndPhaseAll,
  createCombatMech,
  deriveCombatStats,
  dismissCritAlert,
  getMovementTmm,
  repairZone,
  setMovement,
  setOtherHeat,
  setPilotHits,
  toggleCritHit,
  toggleMoved,
  toggleNoFire,
  togglePhysical,
  toggleTurnDone,
  toggleWeaponFired,
  undoCombatStep
} from '../combatEngine';
import { parseMtf } from '../mtf';

const SAMPLE_MECH_MTF = `Version:1.0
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

Weapons:4
1 PPC, Left Arm
1 PPC, Right Arm
1 Medium Laser, Left Torso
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
-Empty-
-Empty-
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
IS Ammo SRM-6
-Empty-
-Empty-
-Empty-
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
-Empty-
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

describe('Combat engine', () => {
  it('defines official Total Warfare heat scale thresholds', () => {
    expect(HEAT_SCALE_EFFECTS.find((e) => e.level === 5 && e.group === 'movement')?.value).toBe(1);
    expect(HEAT_SCALE_EFFECTS.find((e) => e.level === 8 && e.group === 'toHit')?.value).toBe(1);
    expect(HEAT_SCALE_EFFECTS.find((e) => e.level === 14 && e.group === 'shutdown')?.value).toBe(4);
    expect(HEAT_SCALE_EFFECTS.find((e) => e.level === 19 && e.group === 'ammo')?.value).toBe(4);
    expect(HEAT_SCALE_EFFECTS.find((e) => e.level === 30 && e.group === 'shutdown')?.value).toBe(99);
  });

  it('handles armor overflow -> internal structure -> inward transfer and crit alerts', () => {
    const mech = parseMtf(SAMPLE_MECH_MTF);
    let state = createCombatMech(mech, 'A');

    // Left Arm has 20 armor and 11 internal structure = 31 total
    // Apply 36 damage -> destroys LA (31) and transfers 5 damage to LT armor (22 -> 17)
    state = applyDamage(state, 'LA', 36);

    expect(state.armor.LA).toBe(0);
    expect(state.structure.LA).toBe(0);
    expect(state.destroyedLocations.LA).toBe(true);
    expect(state.armor.LT).toBe(17);
    expect(state.pendingArmorDamage.LA).toBe(20);
    expect(state.pendingStructureDamage.LA).toBe(11);
    expect(state.pendingArmorDamage.LT).toBe(5);
    expect(state.pendingCritAlerts.length).toBeGreaterThan(0);

    // Dismiss alert
    const alertId = state.pendingCritAlerts[0].id;
    state = dismissCritAlert(state, alertId);
    expect(state.pendingCritAlerts.some((a) => a.id === alertId)).toBe(false);

    // Undo restores full LA armor/structure
    state = undoCombatStep(state);
    expect(state.armor.LA).toBe(20);
    expect(state.structure.LA).toBe(11);
    expect(state.destroyedLocations.LA).toBe(false);
    expect(state.armor.LT).toBe(22);
  });

  it('blows off attached arm when side torso is destroyed and transfers overflow to CT', () => {
    const mech = parseMtf(SAMPLE_MECH_MTF);
    let state = createCombatMech(mech, 'A');

    // RT has 22 armor + 15 structure = 37; apply 42 -> destroys RT, blows off RA, transfers 5 to CT armor (22 -> 17)
    state = applyDamage(state, 'RT', 42);

    expect(state.destroyedLocations.RT).toBe(true);
    expect(state.destroyedLocations.RA).toBe(true);
    expect(state.armor.RA).toBe(0);
    expect(state.structure.RA).toBe(0);
    expect(state.armor.CT).toBe(17);
  });

  it('tracks engine, leg actuator, heat sink, and multi-slot weapon/ammo crits accurately', () => {
    const mech = parseMtf(SAMPLE_MECH_MTF);
    let state = createCombatMech(mech, 'A');

    // Crit Left Arm PPC (slot 3) -> links slots 3, 4, 5 via groupId
    state = toggleCritHit(state, 'LA', 3);
    expect(state.critHits['LA:3']).toBe('pending');
    expect(state.critHits['LA:4']).toBe('pending');
    expect(state.critHits['LA:5']).toBe('pending');

    // Crit 1 Engine slot in CT (slot 0) -> +5 engine heat
    state = toggleCritHit(state, 'CT', 0);
    // Crit 1 Heat Sink in LT (slot 0) -> dissipation 18 -> 17
    state = toggleCritHit(state, 'LT', 0);
    // Crit Left Leg Upper Leg Actuator (slot 1) -> Walk MP 4 -> 3, Run MP 6 -> 5
    state = toggleCritHit(state, 'LL', 1);

    const stats = deriveCombatStats(state);
    expect(stats.engineHits).toBe(1);
    expect(stats.engineHeat).toBe(5);
    expect(stats.effectiveHeatDissipation).toBe(17);
    expect(stats.effectiveWalkMP).toBe(3);
    expect(stats.effectiveRunMP).toBe(5);
    expect(stats.isDestroyed).toBe(false);

    // Crit Right Torso SRM-6 Ammo (slot 4) -> triggers ammo explosion alert
    state = toggleCritHit(state, 'RT', 4);
    expect(state.pendingCritAlerts.some((a) => a.reason.includes('AMMO EXPLOSION'))).toBe(true);

    // 3rd Engine hit destroys mech
    state = toggleCritHit(state, 'CT', 1);
    state = toggleCritHit(state, 'CT', 2);
    expect(deriveCombatStats(state).isDestroyed).toBe(true);
  });

  it('commits End Phase heat, resets per-turn trackers, and supports Undo', () => {
    const mech = parseMtf(SAMPLE_MECH_MTF);
    let state = createCombatMech(mech, 'A');

    // Run (+2), fire 2 PPCs (+20) and 1 ML (+3), otherHeat (+3) => +28 heat, -18 dissipation => 10 heat
    state = setMovement(state, 'run');
    state = toggleWeaponFired(state, mech.weapons[0].id); // PPC 10
    state = toggleWeaponFired(state, mech.weapons[1].id); // PPC 10
    state = toggleWeaponFired(state, mech.weapons[2].id); // ML 3
    state = setOtherHeat(state, 3);
    state = toggleCritHit(state, 'LT', 0); // pending crit

    // Also test ammo adjustment & repair
    const ammoId = mech.ammoBins[0].id;
    state = adjustAmmo(state, ammoId, -2);
    expect(state.ammoRemaining[ammoId]).toBe(mech.ammoBins[0].shotsMax - 2);

    state = applyDamage(state, 'CT', 10);
    state = repairZone(state, 'CT', 4, 'armor');
    expect(state.armor.CT).toBe(16);

    // Commit End Phase (note: LT:0 heatsink crit reduced dissipation to 17, so 28 - 17 = 11 heat)
    const committed = commitEndPhase(state);
    expect(committed.turn).toBe(2);
    expect(committed.heat).toBe(11);
    expect(committed.movementMode).toBe('still');
    expect(committed.firedWeaponIds).toEqual([]);
    expect(committed.critHits['LT:0']).toBe('committed');
    expect(committed.lastTurnSummary?.heatAdded).toBe(28);
    expect(committed.lastTurnSummary?.heatDissipated).toBe(17);

    // Heat 11 -> -2 MP movement penalty, +1 to-hit penalty
    const postStats = deriveCombatStats(committed);
    expect(postStats.activeHeatEffects.movementPenalty).toBe(2);
    expect(postStats.activeHeatEffects.toHitPenalty).toBe(1);
    expect(postStats.effectiveWalkMP).toBe(2);

    // Undo reverts End Phase cleanly
    const reverted = undoCombatStep(committed);
    expect(reverted.turn).toBe(1);
    expect(reverted.heat).toBe(0);
    expect(reverted.critHits['LT:0']).toBe('pending');
  });

  it('tracks pilot hits and consciousness targets', () => {
    const mech = parseMtf(SAMPLE_MECH_MTF);
    let state = createCombatMech(mech, 'B');
    expect(deriveCombatStats(state).consciousnessTarget).toBeNull();

    state = setPilotHits(state, 3);
    expect(deriveCombatStats(state).consciousnessTarget).toBe(7);
    expect(deriveCombatStats(state).isDestroyed).toBe(false);

    state = setPilotHits(state, 6);
    expect(state.pilot.conscious).toBe(false);
    expect(deriveCombatStats(state).consciousnessTarget).toBeNull();
    expect(deriveCombatStats(state).isDestroyed).toBe(true);
  });

  it('tracks per-turn action flags (Moved, Fired, No Fire, Physical, Turn Done) and resets on commitEndPhase', () => {
    const mech = parseMtf(SAMPLE_MECH_MTF);
    let state = createCombatMech(mech, 'A');

    expect(state.hasMoved).toBe(false);
    expect(state.hasFired).toBe(false);
    expect(state.noFireThisTurn).toBe(false);
    expect(state.hasPhysical).toBe(false);
    expect(state.turnDone).toBe(false);

    // setMovement('run') auto-sets hasMoved: true
    state = setMovement(state, 'run');
    expect(state.movementMode).toBe('run');
    expect(state.hasMoved).toBe(true);

    // toggleMoved can manually toggle moved status
    state = toggleMoved(state);
    expect(state.hasMoved).toBe(false);
    state = toggleMoved(state);
    expect(state.hasMoved).toBe(true);

    // toggleNoFire marks holding fire
    state = toggleNoFire(state);
    expect(state.noFireThisTurn).toBe(true);
    expect(state.hasFired).toBe(false);

    // toggleWeaponFired auto-sets hasFired: true and clears noFireThisTurn
    const w0 = mech.weapons[0].id;
    state = toggleWeaponFired(state, w0);
    expect(state.firedWeaponIds).toEqual([w0]);
    expect(state.hasFired).toBe(true);
    expect(state.noFireThisTurn).toBe(false);

    // Turning toggleNoFire back ON clears firedWeaponIds and sets hasFired: false
    state = toggleNoFire(state);
    expect(state.noFireThisTurn).toBe(true);
    expect(state.firedWeaponIds).toEqual([]);
    expect(state.hasFired).toBe(false);

    // Fire again, plus physical and turnDone
    state = toggleWeaponFired(state, w0);
    state = togglePhysical(state);
    state = toggleTurnDone(state);
    expect(state.hasFired).toBe(true);
    expect(state.hasPhysical).toBe(true);
    expect(state.turnDone).toBe(true);

    // TMM helper check (WHM-6R walk 4, run 6 -> walk=+1, run=+2, still=+0, jump 4=+2)
    expect(getMovementTmm('still', 0, 4, 6)).toBe(0);
    expect(getMovementTmm('walk', 0, 4, 6)).toBe(1);
    expect(getMovementTmm('run', 0, 4, 6)).toBe(2);
    expect(getMovementTmm('jump', 4, 4, 6)).toBe(2);

    // commitEndPhase resets all per-turn action flags cleanly
    const nextTurn = commitEndPhase(state);
    expect(nextTurn.turn).toBe(2);
    expect(nextTurn.hasMoved).toBe(false);
    expect(nextTurn.hasFired).toBe(false);
    expect(nextTurn.noFireThisTurn).toBe(false);
    expect(nextTurn.hasPhysical).toBe(false);
    expect(nextTurn.turnDone).toBe(false);

    // Undo restores flags from prior turn
    const undone = undoCombatStep(nextTurn);
    expect(undone.turn).toBe(1);
    expect(undone.hasMoved).toBe(true);
    expect(undone.hasFired).toBe(true);
    expect(undone.hasPhysical).toBe(true);
    expect(undone.turnDone).toBe(true);
  });

  it('commitEndPhaseAll advances all non-destroyed mechs cleanly while leaving destroyed mechs untouched', () => {
    const mech = parseMtf(SAMPLE_MECH_MTF);
    let m1 = createCombatMech(mech, 'A');
    let m2 = createCombatMech(mech, 'B');
    let mDead = createCombatMech(mech, 'B');

    m1 = setMovement(m1, 'walk');
    m1 = toggleWeaponFired(m1, mech.weapons[0].id); // 10 heat + 1 walk = 11 - 18 = 0
    m1 = toggleTurnDone(m1);

    m2 = setMovement(m2, 'run');
    m2 = toggleWeaponFired(m2, mech.weapons[0].id); // 10
    m2 = toggleWeaponFired(m2, mech.weapons[1].id); // +10 + 2 run = 22 - 18 = 4 heat
    m2 = togglePhysical(m2);

    // Destroy mDead via 6 pilot hits
    mDead = setPilotHits(mDead, 6);
    expect(deriveCombatStats(mDead).isDestroyed).toBe(true);

    const advanced = commitEndPhaseAll([m1, m2, mDead]);
    expect(advanced).toHaveLength(3);

    expect(advanced[0].turn).toBe(2);
    expect(advanced[0].hasMoved).toBe(false);
    expect(advanced[0].hasFired).toBe(false);
    expect(advanced[0].turnDone).toBe(false);

    expect(advanced[1].turn).toBe(2);
    expect(advanced[1].heat).toBe(4);
    expect(advanced[1].hasMoved).toBe(false);
    expect(advanced[1].hasPhysical).toBe(false);

    // Destroyed mech was not advanced
    expect(advanced[2].turn).toBe(1);
    expect(advanced[2]).toBe(mDead);
  });
});
