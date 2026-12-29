import {
  ALL_ARMOR_ZONES,
  ALL_HIT_LOCATIONS,
  type ArmorZone,
  type HitLocation,
  type MechRecord
} from '../types/mech';
import type {
  CombatMechState,
  CombatSnapshot,
  DerivedCombatStats,
  HeatScaleEffect,
  MovementMode,
  PendingCritAlert,
  PilotState,
  TurnSummary
} from '../types/combat';
import { calculateAdjustedBv2, getDefaultPilotSkills } from './bv2';

const MAX_UNDO_STACK = 50;

/**
 * Official Classic BattleTech (Total Warfare) Heat Scale 0-30.
 */
export const HEAT_SCALE_EFFECTS: HeatScaleEffect[] = [
  { level: 5, group: 'movement', label: '-1 Movement Point', value: 1 },
  { level: 8, group: 'toHit', label: '+1 Modifier to Fire', value: 1 },
  { level: 10, group: 'movement', label: '-2 Movement Points', value: 2 },
  { level: 13, group: 'toHit', label: '+2 Modifier to Fire', value: 2 },
  { level: 14, group: 'shutdown', label: 'Shutdown, avoid on 4+', value: 4 },
  { level: 15, group: 'movement', label: '-3 Movement Points', value: 3 },
  { level: 17, group: 'toHit', label: '+3 Modifier to Fire', value: 3 },
  { level: 18, group: 'shutdown', label: 'Shutdown, avoid on 6+', value: 6 },
  { level: 19, group: 'ammo', label: 'Ammo Explosion, avoid on 4+', value: 4 },
  { level: 20, group: 'movement', label: '-4 Movement Points', value: 4 },
  { level: 22, group: 'shutdown', label: 'Shutdown, avoid on 8+', value: 8 },
  { level: 23, group: 'ammo', label: 'Ammo Explosion, avoid on 6+', value: 6 },
  { level: 24, group: 'toHit', label: '+4 Modifier to Fire', value: 4 },
  { level: 25, group: 'movement', label: '-5 Movement Points', value: 5 },
  { level: 26, group: 'shutdown', label: 'Shutdown, avoid on 10+', value: 10 },
  { level: 28, group: 'ammo', label: 'Ammo Explosion, avoid on 8+', value: 8 },
  { level: 30, group: 'shutdown', label: 'Automatic Shutdown', value: 99 }
];

const ZONE_TO_LOCATION: Record<ArmorZone, HitLocation> = {
  HD: 'HD',
  CT: 'CT',
  CTR: 'CT',
  LT: 'LT',
  LTR: 'LT',
  RT: 'RT',
  RTR: 'RT',
  LA: 'LA',
  RA: 'RA',
  LL: 'LL',
  RL: 'RL'
};

/**
 * Inward damage transfer table when a location's internal structure is destroyed.
 * Rear side torso transfers to Center Torso Rear; front limbs/torsos transfer to front inward zones.
 */
const INWARD_TRANSFER_ZONE: Partial<Record<ArmorZone, ArmorZone>> = {
  LA: 'LT',
  RA: 'RT',
  LL: 'LT',
  RL: 'RT',
  LT: 'CT',
  RT: 'CT',
  LTR: 'CTR',
  RTR: 'CTR'
};

function makeEmptyArmorRecord(): Record<ArmorZone, number> {
  return {
    HD: 0,
    CT: 0,
    CTR: 0,
    LT: 0,
    LTR: 0,
    RT: 0,
    RTR: 0,
    LA: 0,
    RA: 0,
    LL: 0,
    RL: 0
  };
}

function makeEmptyStructureRecord(): Record<HitLocation, number> {
  return {
    HD: 0,
    CT: 0,
    LT: 0,
    RT: 0,
    LA: 0,
    RA: 0,
    LL: 0,
    RL: 0
  };
}

function makeEmptyDestroyedRecord(): Record<HitLocation, boolean> {
  return {
    HD: false,
    CT: false,
    LT: false,
    RT: false,
    LA: false,
    RA: false,
    LL: false,
    RL: false
  };
}

function extractSnapshot(state: CombatMechState): CombatSnapshot {
  return {
    armor: { ...state.armor },
    structure: { ...state.structure },
    destroyedLocations: { ...state.destroyedLocations },
    critHits: { ...state.critHits },
    ammoRemaining: { ...state.ammoRemaining },
    pendingArmorDamage: { ...state.pendingArmorDamage },
    pendingStructureDamage: { ...state.pendingStructureDamage },
    pendingCritAlerts: state.pendingCritAlerts.map((a) => ({ ...a })),
    heat: state.heat,
    movementMode: state.movementMode,
    jumpHexes: state.jumpHexes,
    firedWeaponIds: [...state.firedWeaponIds],
    otherHeat: state.otherHeat,
    pilot: { ...state.pilot },
    turn: state.turn,
    hasMoved: state.hasMoved ?? false,
    hasFired: state.hasFired ?? false,
    noFireThisTurn: state.noFireThisTurn ?? false,
    hasPhysical: state.hasPhysical ?? false,
    turnDone: state.turnDone ?? false
  };
}

function pushUndo(state: CombatMechState): CombatSnapshot[] {
  const next = [...state.undoStack, extractSnapshot(state)];
  if (next.length > MAX_UNDO_STACK) {
    return next.slice(next.length - MAX_UNDO_STACK);
  }
  return next;
}

let alertSeq = 0;
function nextAlertId(): string {
  alertSeq += 1;
  return `crit-alert-${Date.now()}-${alertSeq}`;
}

export function createCombatMech(
  mech: MechRecord,
  team: 'A' | 'B',
  pilot?: Partial<PilotState>
): CombatMechState {
  const defaults = getDefaultPilotSkills(mech.techBase);
  const gunnery = pilot?.gunnery ?? defaults.gunnery;
  const piloting = pilot?.piloting ?? defaults.piloting;
  const pilotState: PilotState = {
    name: pilot?.name ?? 'MechWarrior',
    gunnery,
    piloting,
    hits: pilot?.hits ?? 0,
    conscious: pilot?.conscious ?? true
  };

  const ammoRemaining: Record<string, number> = {};
  for (const bin of mech.ammoBins) {
    ammoRemaining[bin.id] = bin.shotsMax;
  }

  return {
    instanceId: `${mech.id}-${team}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    team,
    mech,
    adjustedBv2: calculateAdjustedBv2(mech.bv2, gunnery, piloting),
    armor: { ...mech.armor },
    structure: { ...mech.structure },
    destroyedLocations: makeEmptyDestroyedRecord(),
    critHits: {},
    ammoRemaining,
    pendingArmorDamage: makeEmptyArmorRecord(),
    pendingStructureDamage: makeEmptyStructureRecord(),
    pendingCritAlerts: [],
    heat: 0,
    movementMode: 'still',
    jumpHexes: 0,
    firedWeaponIds: [],
    otherHeat: 0,
    pilot: pilotState,
    turn: 1,
    hasMoved: false,
    hasFired: false,
    noFireThisTurn: false,
    hasPhysical: false,
    turnDone: false,
    undoStack: []
  };
}

function getActiveHeatEffects(heat: number): DerivedCombatStats['activeHeatEffects'] {
  let movementPenalty = 0;
  let toHitPenalty = 0;
  let shutdownTarget: number | null = null;
  let ammoExplosionTarget: number | null = null;

  for (const eff of HEAT_SCALE_EFFECTS) {
    if (heat >= eff.level) {
      if (eff.group === 'movement') movementPenalty = eff.value;
      else if (eff.group === 'toHit') toHitPenalty = eff.value;
      else if (eff.group === 'shutdown') shutdownTarget = eff.value;
      else if (eff.group === 'ammo') ammoExplosionTarget = eff.value;
    }
  }

  return {
    movementPenalty,
    toHitPenalty,
    shutdownTarget,
    ammoExplosionTarget
  };
}

function getConsciousnessTarget(hits: number): number | null {
  switch (hits) {
    case 1:
      return 3;
    case 2:
      return 5;
    case 3:
      return 7;
    case 4:
      return 10;
    case 5:
      return 11;
    default:
      return null;
  }
}

export function deriveCombatStats(state: CombatMechState): DerivedCombatStats {
  const { mech, critHits, destroyedLocations } = state;

  let engineHits = 0;
  let gyroHits = 0;
  let sensorHits = 0;
  let lifeSupportHit = false;
  let destroyedHeatSinks = 0;
  let destroyedJumpJets = 0;

  let hipHits = 0;
  let legActuatorHits = 0;

  const countedHeatSinkGroups = new Set<string>();

  for (const loc of ALL_HIT_LOCATIONS) {
    const locDestroyed = Boolean(destroyedLocations[loc]);
    const slots = mech.criticals[loc] || [];
    const isLeg = loc === 'LL' || loc === 'RL';

    for (const slot of slots) {
      const key = `${loc}:${slot.slotIndex}`;
      const isHit = locDestroyed || Boolean(critHits[key]);
      if (!isHit) continue;

      const lower = slot.name.toLowerCase();

      if (slot.kind === 'system') {
        if (lower.includes('engine')) engineHits += 1;
        else if (lower.includes('gyro')) gyroHits += 1;
        else if (lower.includes('sensor')) sensorHits += 1;
        else if (lower.includes('life support')) lifeSupportHit = true;
      } else if (slot.kind === 'heatsink') {
        const hsKey = slot.groupId ? `${loc}:${slot.groupId}` : key;
        if (!countedHeatSinkGroups.has(hsKey)) {
          countedHeatSinkGroups.add(hsKey);
          destroyedHeatSinks += 1;
        }
      } else if (slot.kind === 'jumpjet') {
        destroyedJumpJets += 1;
      } else if (slot.kind === 'actuator' && isLeg && !locDestroyed) {
        if (lower === 'hip' || lower.includes('hip')) {
          hipHits += 1;
        } else if (
          lower.includes('upper leg') ||
          lower.includes('lower leg') ||
          lower.includes('foot')
        ) {
          legActuatorHits += 1;
        }
      }
    }
  }

  const heatSinkValue = mech.heatSinkType === 'Double' ? 2 : 1;
  const effectiveHeatDissipation = Math.max(
    0,
    mech.heatDissipation - destroyedHeatSinks * heatSinkValue
  );

  const activeHeatEffects = getActiveHeatEffects(state.heat);

  // Calculate effective Walk / Run MP
  const legsDestroyedCount = (destroyedLocations.LL ? 1 : 0) + (destroyedLocations.RL ? 1 : 0);
  let effectiveWalkMP = mech.walkMP;
  let canRun = true;

  if (legsDestroyedCount >= 2) {
    effectiveWalkMP = 0;
    canRun = false;
  } else if (legsDestroyedCount === 1) {
    effectiveWalkMP = Math.min(1, effectiveWalkMP);
    canRun = false;
  } else {
    // Apply Hip hits (each halves walk MP rounded up)
    for (let h = 0; h < hipHits; h += 1) {
      effectiveWalkMP = Math.ceil(effectiveWalkMP / 2);
    }
    if (hipHits >= 2) {
      effectiveWalkMP = 0;
      canRun = false;
    }
    // Apply Upper/Lower/Foot actuator hits (-1 Walk MP each)
    effectiveWalkMP = Math.max(0, effectiveWalkMP - legActuatorHits);
  }

  // Apply Heat Movement Penalty
  effectiveWalkMP = Math.max(0, effectiveWalkMP - activeHeatEffects.movementPenalty);

  const effectiveRunMP =
    effectiveWalkMP <= 0 ? 0 : canRun ? Math.ceil(effectiveWalkMP * 1.5) : effectiveWalkMP;

  const effectiveJumpMP =
    legsDestroyedCount >= 2 ? 0 : Math.max(0, mech.jumpMP - destroyedJumpJets);

  // Heat generation for current turn
  let movementHeat = 0;
  if (state.movementMode === 'walk') movementHeat = 1;
  else if (state.movementMode === 'run') movementHeat = 2;
  else if (state.movementMode === 'jump') movementHeat = Math.max(3, state.jumpHexes || 0);

  const firedSet = new Set(state.firedWeaponIds);
  const weaponHeat = mech.weapons
    .filter((w) => firedSet.has(w.id))
    .reduce((sum, w) => sum + w.heat, 0);

  const engineHeat = engineHits * 5;
  const projectedHeat = Math.max(
    0,
    state.heat + movementHeat + weaponHeat + engineHeat + state.otherHeat - effectiveHeatDissipation
  );

  // Armor & Structure totals
  const armorRemainingTotal = ALL_ARMOR_ZONES.reduce((sum, z) => sum + (state.armor[z] || 0), 0);
  const armorMaxTotal = ALL_ARMOR_ZONES.reduce((sum, z) => sum + (mech.armor[z] || 0), 0);
  const armorPercent =
    armorMaxTotal > 0 ? Math.round((armorRemainingTotal / armorMaxTotal) * 100) : 0;

  const structureRemainingTotal = ALL_HIT_LOCATIONS.reduce(
    (sum, loc) => sum + (state.structure[loc] || 0),
    0
  );
  const structureMaxTotal = ALL_HIT_LOCATIONS.reduce(
    (sum, loc) => sum + (mech.structure[loc] || 0),
    0
  );

  const isDestroyed = Boolean(
    destroyedLocations.CT ||
      destroyedLocations.HD ||
      engineHits >= 3 ||
      gyroHits >= 2 ||
      state.pilot.hits >= 6
  );

  return {
    effectiveWalkMP,
    effectiveRunMP,
    effectiveJumpMP,
    effectiveHeatDissipation,
    engineHits,
    gyroHits,
    sensorHits,
    lifeSupportHit,
    movementHeat,
    weaponHeat,
    engineHeat,
    projectedHeat,
    activeHeatEffects,
    armorRemainingTotal,
    armorMaxTotal,
    armorPercent,
    structureRemainingTotal,
    structureMaxTotal,
    isDestroyed,
    consciousnessTarget: getConsciousnessTarget(state.pilot.hits)
  };
}

export function applyDamage(
  state: CombatMechState,
  zone: ArmorZone,
  amount: number
): CombatMechState {
  const dmg = Math.floor(amount);
  if (dmg <= 0) return state;

  const undoStack = pushUndo(state);
  const armor = { ...state.armor };
  const structure = { ...state.structure };
  const destroyedLocations = { ...state.destroyedLocations };
  const pendingArmorDamage = { ...state.pendingArmorDamage };
  const pendingStructureDamage = { ...state.pendingStructureDamage };
  const pendingCritAlerts: PendingCritAlert[] = [...state.pendingCritAlerts];

  const applyRecursive = (currentZone: ArmorZone, remaining: number): void => {
    if (remaining <= 0) return;

    const loc = ZONE_TO_LOCATION[currentZone];

    // If this location is already destroyed, transfer all damage inward immediately
    if (destroyedLocations[loc]) {
      const nextZone = INWARD_TRANSFER_ZONE[currentZone];
      if (nextZone) {
        applyRecursive(nextZone, remaining);
      }
      return;
    }

    let left = remaining;

    // 1. Damage armor first
    const armorBefore = armor[currentZone];
    if (armorBefore > 0) {
      const absorbed = Math.min(armorBefore, left);
      armor[currentZone] = armorBefore - absorbed;
      pendingArmorDamage[currentZone] = (pendingArmorDamage[currentZone] || 0) + absorbed;
      left -= absorbed;

      // Armor breached to 0 without IS overflow still alerts player (especially rear/front breach)
      if (armor[currentZone] === 0 && left === 0) {
        pendingCritAlerts.push({
          id: nextAlertId(),
          location: loc,
          reason: `${currentZone} armor breached (0 remaining)`,
          rolls: 0
        });
      }
    }

    // 2. Overflow into Internal Structure
    if (left > 0) {
      const structBefore = structure[loc];
      const structTaken = Math.min(structBefore, left);
      structure[loc] = structBefore - structTaken;
      pendingStructureDamage[loc] = (pendingStructureDamage[loc] || 0) + structTaken;
      left -= structTaken;

      if (structTaken > 0) {
        pendingCritAlerts.push({
          id: nextAlertId(),
          location: loc,
          reason: `Internal structure damage (${structTaken} dmg to ${loc}) — roll critical hit!`,
          rolls: 1
        });
      }

      // Check location destruction
      if (structure[loc] <= 0 && !destroyedLocations[loc]) {
        destroyedLocations[loc] = true;

        // Side torso destruction also destroys the attached arm
        if (loc === 'LT' && !destroyedLocations.LA) {
          destroyedLocations.LA = true;
          armor.LA = 0;
          structure.LA = 0;
          pendingCritAlerts.push({
            id: nextAlertId(),
            location: 'LA',
            reason: 'Left Arm blown off due to Left Torso destruction!',
            rolls: 0
          });
        } else if (loc === 'RT' && !destroyedLocations.RA) {
          destroyedLocations.RA = true;
          armor.RA = 0;
          structure.RA = 0;
          pendingCritAlerts.push({
            id: nextAlertId(),
            location: 'RA',
            reason: 'Right Arm blown off due to Right Torso destruction!',
            rolls: 0
          });
        }
      }

      // 3. Transfer remaining overflow inward
      if (left > 0) {
        const nextZone = INWARD_TRANSFER_ZONE[currentZone];
        if (nextZone) {
          applyRecursive(nextZone, left);
        }
      }
    }
  };

  applyRecursive(zone, dmg);

  return {
    ...state,
    armor,
    structure,
    destroyedLocations,
    pendingArmorDamage,
    pendingStructureDamage,
    pendingCritAlerts,
    undoStack
  };
}

export function repairZone(
  state: CombatMechState,
  zone: ArmorZone,
  amount: number,
  target: 'armor' | 'structure' = 'armor'
): CombatMechState {
  const heal = Math.floor(amount);
  if (heal <= 0) return state;

  const undoStack = pushUndo(state);
  const loc = ZONE_TO_LOCATION[zone];

  if (target === 'armor') {
    const maxArmor = state.mech.armor[zone] || 0;
    const nextArmor = Math.min(maxArmor, state.armor[zone] + heal);
    return {
      ...state,
      armor: { ...state.armor, [zone]: nextArmor },
      undoStack
    };
  }

  const maxStruct = state.mech.structure[loc] || 0;
  const nextStruct = Math.min(maxStruct, state.structure[loc] + heal);
  const nextDestroyed = {
    ...state.destroyedLocations,
    [loc]: nextStruct <= 0
  };

  return {
    ...state,
    structure: { ...state.structure, [loc]: nextStruct },
    destroyedLocations: nextDestroyed,
    undoStack
  };
}

export function toggleCritHit(
  state: CombatMechState,
  location: HitLocation,
  slotIndex: number
): CombatMechState {
  const slots = state.mech.criticals[location] || [];
  const targetSlot = slots.find((s) => s.slotIndex === slotIndex);
  if (!targetSlot || !targetSlot.crittable) {
    return state;
  }

  const undoStack = pushUndo(state);
  const critHits = { ...state.critHits };
  const pendingCritAlerts = [...state.pendingCritAlerts];
  const key = `${location}:${slotIndex}`;
  const isCurrentlyHit = Boolean(critHits[key]);

  // Link multi-slot items via groupId (weapons, double heat sinks, etc.)
  const linkedSlots = targetSlot.groupId
    ? slots.filter((s) => s.groupId === targetSlot.groupId)
    : [targetSlot];

  if (isCurrentlyHit) {
    for (const s of linkedSlots) {
      delete critHits[`${location}:${s.slotIndex}`];
    }
  } else {
    for (const s of linkedSlots) {
      critHits[`${location}:${s.slotIndex}`] = 'pending';
    }

    // Ammo explosion alert when an explosive ammo bin with remaining shots is critted
    if (targetSlot.kind === 'ammo' && targetSlot.ammoBinId) {
      const bin = state.mech.ammoBins.find((b) => b.id === targetSlot.ammoBinId);
      const shotsLeft = state.ammoRemaining[targetSlot.ammoBinId] ?? 0;
      if (bin && bin.explosive && shotsLeft > 0) {
        const hasCase =
          Boolean(state.mech.hasCase?.[location]) ||
          (state.mech.techBase === 'Clan' && location !== 'CT' && location !== 'HD');
        pendingCritAlerts.push({
          id: nextAlertId(),
          location,
          reason: hasCase
            ? `AMMO EXPLOSION (${bin.ammoType}, ${shotsLeft} shots) in ${location} — CASE contains damage to ${location} (2 pilot hits)!`
            : `AMMO EXPLOSION (${bin.ammoType}, ${shotsLeft} shots) in ${location} — NO CASE! Mech likely destroyed (2 pilot hits)!`,
          rolls: 0
        });
      }
    }
  }

  return {
    ...state,
    critHits,
    pendingCritAlerts,
    undoStack
  };
}

export function adjustAmmo(
  state: CombatMechState,
  ammoBinId: string,
  delta: number
): CombatMechState {
  const bin = state.mech.ammoBins.find((b) => b.id === ammoBinId);
  if (!bin) return state;
  const current = state.ammoRemaining[ammoBinId] ?? 0;
  const next = Math.max(0, Math.min(bin.shotsMax, current + delta));
  if (next === current) return state;

  return {
    ...state,
    ammoRemaining: {
      ...state.ammoRemaining,
      [ammoBinId]: next
    },
    undoStack: pushUndo(state)
  };
}

export function setAmmo(
  state: CombatMechState,
  ammoBinId: string,
  shots: number
): CombatMechState {
  const bin = state.mech.ammoBins.find((b) => b.id === ammoBinId);
  if (!bin) return state;
  const next = Math.max(0, Math.min(bin.shotsMax, Math.floor(shots)));
  if (next === state.ammoRemaining[ammoBinId]) return state;

  return {
    ...state,
    ammoRemaining: {
      ...state.ammoRemaining,
      [ammoBinId]: next
    },
    undoStack: pushUndo(state)
  };
}

export function toggleWeaponFired(
  state: CombatMechState,
  weaponId: string
): CombatMechState {
  const exists = state.mech.weapons.some((w) => w.id === weaponId);
  if (!exists) return state;

  const alreadyFired = state.firedWeaponIds.includes(weaponId);
  const nextFired = alreadyFired
    ? state.firedWeaponIds.filter((id) => id !== weaponId)
    : [...state.firedWeaponIds, weaponId];

  return {
    ...state,
    firedWeaponIds: nextFired,
    hasFired: nextFired.length > 0,
    noFireThisTurn: nextFired.length > 0 ? false : (state.noFireThisTurn ?? false),
    undoStack: pushUndo(state)
  };
}

export function setMovement(
  state: CombatMechState,
  mode: MovementMode,
  jumpHexes?: number
): CombatMechState {
  const nextJump =
    mode === 'jump'
      ? Math.max(1, jumpHexes ?? (state.jumpHexes || state.mech.jumpMP || 1))
      : 0;

  return {
    ...state,
    movementMode: mode,
    jumpHexes: nextJump,
    hasMoved: mode !== 'still' ? true : true,
    undoStack: pushUndo(state)
  };
}

export function toggleMoved(state: CombatMechState): CombatMechState {
  return {
    ...state,
    hasMoved: !Boolean(state.hasMoved),
    undoStack: pushUndo(state)
  };
}

export function toggleNoFire(state: CombatMechState): CombatMechState {
  const nextNoFire = !Boolean(state.noFireThisTurn);
  return {
    ...state,
    noFireThisTurn: nextNoFire,
    firedWeaponIds: nextNoFire ? [] : state.firedWeaponIds,
    hasFired: nextNoFire ? false : Boolean(state.hasFired),
    undoStack: pushUndo(state)
  };
}

export function togglePhysical(state: CombatMechState): CombatMechState {
  return {
    ...state,
    hasPhysical: !Boolean(state.hasPhysical),
    undoStack: pushUndo(state)
  };
}

export function toggleTurnDone(state: CombatMechState): CombatMechState {
  return {
    ...state,
    turnDone: !Boolean(state.turnDone),
    undoStack: pushUndo(state)
  };
}

/**
 * Official Classic BattleTech Target Movement Modifier (TMM) helper based on max hexes moved.
 * 0-2 hexes: +0, 3-4: +1, 5-6: +2, 7-9: +3, 10-17: +4, 18-24: +5, 25+: +6.
 * Jumping adds an extra +1 TMM.
 */
export function getMovementTmm(
  mode: MovementMode,
  jumpHexes: number,
  effectiveWalk: number,
  effectiveRun: number
): number {
  if (mode === 'still') return 0;

  const hexes =
    mode === 'walk'
      ? Math.max(0, effectiveWalk)
      : mode === 'run'
        ? Math.max(0, effectiveRun)
        : Math.max(0, jumpHexes);

  let tmm = 0;
  if (hexes >= 25) tmm = 6;
  else if (hexes >= 18) tmm = 5;
  else if (hexes >= 10) tmm = 4;
  else if (hexes >= 7) tmm = 3;
  else if (hexes >= 5) tmm = 2;
  else if (hexes >= 3) tmm = 1;

  if (mode === 'jump' && hexes > 0) {
    tmm += 1;
  }

  return tmm;
}

export function setOtherHeat(state: CombatMechState, otherHeat: number): CombatMechState {
  const nextHeat = Math.max(0, Math.floor(otherHeat));
  if (nextHeat === state.otherHeat) return state;

  return {
    ...state,
    otherHeat: nextHeat,
    undoStack: pushUndo(state)
  };
}

export function setPilotHits(state: CombatMechState, hits: number): CombatMechState {
  const clamped = Math.max(0, Math.min(6, Math.floor(hits)));
  if (clamped === state.pilot.hits) return state;

  return {
    ...state,
    pilot: {
      ...state.pilot,
      hits: clamped,
      conscious: clamped >= 6 ? false : state.pilot.conscious
    },
    undoStack: pushUndo(state)
  };
}

export function setPilotInfo(
  state: CombatMechState,
  patch: Partial<PilotState>
): CombatMechState {
  const nextPilot: PilotState = {
    ...state.pilot,
    ...patch
  };
  if (nextPilot.hits >= 6) {
    nextPilot.hits = 6;
    nextPilot.conscious = false;
  } else if (nextPilot.hits < 0) {
    nextPilot.hits = 0;
  }

  return {
    ...state,
    pilot: nextPilot,
    adjustedBv2: calculateAdjustedBv2(
      state.mech.bv2,
      nextPilot.gunnery,
      nextPilot.piloting
    ),
    undoStack: pushUndo(state)
  };
}

export function dismissCritAlert(
  state: CombatMechState,
  alertId: string
): CombatMechState {
  const nextAlerts = state.pendingCritAlerts.filter((a) => a.id !== alertId);
  if (nextAlerts.length === state.pendingCritAlerts.length) return state;

  return {
    ...state,
    pendingCritAlerts: nextAlerts
  };
}

export function commitEndPhase(state: CombatMechState): CombatMechState {
  const undoStack = pushUndo(state);
  const stats = deriveCombatStats(state);

  const heatAdded =
    stats.movementHeat + stats.weaponHeat + stats.engineHeat + state.otherHeat;
  const heatDissipated = stats.effectiveHeatDissipation;
  const newHeat = Math.max(0, state.heat + heatAdded - heatDissipated);

  // Collect newly destroyed weapons (any weapon with a 'pending' crit this turn)
  const newlyDestroyedWeaponsSet = new Set<string>();
  const committedCrits: Record<string, 'pending' | 'committed'> = {};
  for (const [key, status] of Object.entries(state.critHits)) {
    committedCrits[key] = 'committed';
    if (status === 'pending') {
      const [locStr, idxStr] = key.split(':');
      const loc = locStr as HitLocation;
      const slotIdx = parseInt(idxStr, 10);
      const slot = (state.mech.criticals[loc] || []).find((s) => s.slotIndex === slotIdx);
      if (slot && slot.kind === 'weapon') {
        newlyDestroyedWeaponsSet.add(`${slot.name} (${loc})`);
      }
    }
  }

  // Collect newly destroyed locations (locations that took pending structure damage and are now destroyed)
  const newlyDestroyedLocations: HitLocation[] = [];
  for (const loc of ALL_HIT_LOCATIONS) {
    if (state.destroyedLocations[loc] && (state.pendingStructureDamage[loc] || 0) > 0) {
      newlyDestroyedLocations.push(loc);
    }
  }

  const nextHeatEffects = getActiveHeatEffects(newHeat);
  const summaryAlerts: string[] = [];
  if (nextHeatEffects.shutdownTarget !== null) {
    summaryAlerts.push(
      nextHeatEffects.shutdownTarget >= 99
        ? 'Automatic Shutdown at 30+ heat!'
        : `Shutdown check required (${nextHeatEffects.shutdownTarget}+ on 2d6)`
    );
  }
  if (nextHeatEffects.ammoExplosionTarget !== null) {
    summaryAlerts.push(
      `Ammo Explosion check required (${nextHeatEffects.ammoExplosionTarget}+ on 2d6)`
    );
  }

  const lastTurnSummary: TurnSummary = {
    turnNumber: state.turn,
    heatAdded,
    heatDissipated,
    newHeat,
    newlyDestroyedLocations,
    newlyDestroyedWeapons: Array.from(newlyDestroyedWeaponsSet),
    alerts: summaryAlerts
  };

  return {
    ...state,
    critHits: committedCrits,
    pendingArmorDamage: makeEmptyArmorRecord(),
    pendingStructureDamage: makeEmptyStructureRecord(),
    pendingCritAlerts: [],
    heat: newHeat,
    movementMode: 'still',
    jumpHexes: 0,
    firedWeaponIds: [],
    otherHeat: 0,
    turn: state.turn + 1,
    hasMoved: false,
    hasFired: false,
    noFireThisTurn: false,
    hasPhysical: false,
    turnDone: false,
    lastTurnSummary,
    undoStack
  };
}

export function commitEndPhaseAll(mechs: CombatMechState[]): CombatMechState[] {
  return mechs.map((mech) => {
    const stats = deriveCombatStats(mech);
    if (stats.isDestroyed) {
      return mech;
    }
    return commitEndPhase(mech);
  });
}

export function undoCombatStep(state: CombatMechState): CombatMechState {
  if (state.undoStack.length === 0) return state;

  const previous = state.undoStack[state.undoStack.length - 1];
  const nextUndoStack = state.undoStack.slice(0, -1);

  return {
    ...state,
    ...previous,
    adjustedBv2: calculateAdjustedBv2(
      state.mech.bv2,
      previous.pilot.gunnery,
      previous.pilot.piloting
    ),
    undoStack: nextUndoStack
  };
}


