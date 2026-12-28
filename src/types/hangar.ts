import type { EraTag, TechBase, WeightClass } from './mech';

export interface PhysicalMiniature {
  id: string;
  chassis: string; // e.g. "Warhammer"
  quantity: number; // how many physical minis owned
  exactModel?: string; // optional restriction e.g. "WHM-6R"
  allowAnyVariant: boolean; // true = chassis-based matching
  packSource?: string; // e.g. "A Game of Armored Combat"
  notes?: string;
}

export interface ForcePackPreset {
  id: string;
  name: string;
  faction: 'Inner Sphere' | 'Clan' | 'ComStar' | 'Mercenary' | 'Starter Box';
  minis: { chassis: string; defaultModel?: string; quantity?: number }[];
}

export interface MatchmakerSlotPin {
  team: 'A' | 'B';
  miniatureId: string;
  chassis: string;
  lockedVariantId?: string;
  gunnery?: number;
  piloting?: number;
}

export interface MatchmakerConfig {
  targetBv2: number; // per side, e.g. 4000 or 6000
  tolerancePercent: number; // e.g. 5
  teamASize: number; // e.g. 4 (Lance)
  teamBSize: number; // e.g. 4 (Lance) or 5 (Star)
  allowedEras: EraTag[];
  allowedTechBases: TechBase[];
  allowPilotSkillAdjustment: boolean; // adjust 4/5 -> 3/4, 3/5, 4/4, 5/5 for closer BV
  balanceWeightClasses: boolean;
  pins: MatchmakerSlotPin[];
}

export interface MatchedUnit {
  miniatureId: string;
  chassis: string;
  mechId: string;
  fullName: string;
  tonnage: number;
  weightClass: WeightClass;
  baseBv2: number;
  gunnery: number;
  piloting: number;
  adjustedBv2: number;
  availableVariantIds: string[]; // so user can swap variants via dropdown
}

export interface MatchupResult {
  id: string;
  teamA: MatchedUnit[];
  teamB: MatchedUnit[];
  teamABv2: number;
  teamBBv2: number;
  bvDifference: number;
  bvDiffPercent: number;
  teamATonnage: number;
  teamBTonnage: number;
  warnings: string[];
}
