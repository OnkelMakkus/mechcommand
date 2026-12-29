import type { ArmorZone, HitLocation, MechRecord } from './mech';

export type MovementMode = 'still' | 'walk' | 'run' | 'jump';

export type PilotSkillTier = 'green' | 'regular' | 'veteran' | 'elite';

export interface PilotSkillPreset {
  tier: PilotSkillTier;
  label: string;
  gunnery: number;
  piloting: number;
}

export interface PilotState {
  name: string;
  gunnery: number; // IS default 4, Clan default 3
  piloting: number; // IS default 5, Clan default 4
  hits: number; // 0..6
  conscious: boolean;
}

export interface PendingCritAlert {
  id: string;
  location: HitLocation;
  reason: string;
  rolls: number;
}

export interface TurnSummary {
  turnNumber: number;
  heatAdded: number;
  heatDissipated: number;
  newHeat: number;
  newlyDestroyedLocations: HitLocation[];
  newlyDestroyedWeapons: string[];
  alerts: string[];
}

export interface CombatSnapshot {
  armor: Record<ArmorZone, number>;
  structure: Record<HitLocation, number>;
  destroyedLocations: Record<HitLocation, boolean>;
  /** Key: `${location}:${slotIndex}` -> 'pending' | 'committed' */
  critHits: Record<string, 'pending' | 'committed'>;
  /** Key: ammoBinId -> remaining shots */
  ammoRemaining: Record<string, number>;
  /** Pending armor damage this turn (for visual highlight before End Phase) */
  pendingArmorDamage: Record<ArmorZone, number>;
  pendingStructureDamage: Record<HitLocation, number>;
  pendingCritAlerts: PendingCritAlert[];
  heat: number;
  movementMode: MovementMode;
  jumpHexes: number;
  firedWeaponIds: string[];
  otherHeat: number;
  pilot: PilotState;
  turn: number;
  /** Per-turn action overview flags (reset on End Phase) */
  hasMoved?: boolean;
  hasFired?: boolean;
  noFireThisTurn?: boolean;
  hasPhysical?: boolean;
  turnDone?: boolean;
}

export interface CombatMechState extends CombatSnapshot {
  instanceId: string;
  team: 'A' | 'B';
  mech: MechRecord;
  adjustedBv2: number;
  lastTurnSummary?: TurnSummary;
  undoStack: CombatSnapshot[];
}

export interface HeatScaleEffect {
  level: number;
  group: 'movement' | 'toHit' | 'shutdown' | 'ammo';
  label: string;
  value: number; // MP penalty, to-hit modifier, or 2d6 target number
}

export interface DerivedCombatStats {
  effectiveWalkMP: number;
  effectiveRunMP: number;
  effectiveJumpMP: number;
  effectiveHeatDissipation: number;
  engineHits: number;
  gyroHits: number;
  sensorHits: number;
  lifeSupportHit: boolean;
  movementHeat: number;
  weaponHeat: number;
  engineHeat: number;
  projectedHeat: number;
  activeHeatEffects: {
    movementPenalty: number;
    toHitPenalty: number;
    shutdownTarget: number | null; // null or 4/6/8/10/99 (auto)
    ammoExplosionTarget: number | null; // null or 4/6/8
  };
  armorRemainingTotal: number;
  armorMaxTotal: number;
  armorPercent: number;
  structureRemainingTotal: number;
  structureMaxTotal: number;
  isDestroyed: boolean;
  consciousnessTarget: number | null; // 3, 5, 7, 10, 11, or null (dead at 6)
}
