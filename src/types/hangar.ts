import type { EraTag, TechBase, WeightClass } from './mech';

export type TacticalCategory =
  | 'balanced'
  | 'scout'
  | 'brawler'
  | 'fire-support'
  | 'urban'
  | 'heavy-assault'
  | 'is-vs-clan'
  | 'solaris';

export type BalanceMode = 'bv2' | 'tonnage' | 'weight-class' | 'random';

export interface EraYearPreset {
  id: string;
  label: string;
  eraTag?: EraTag;
  yearMin: number;
  yearMax: number;
}

export const ERA_YEAR_PRESETS: EraYearPreset[] = [
  { id: 'star-league', label: 'Star League', eraTag: 'Star League', yearMin: 2571, yearMax: 2780 },
  { id: '3025', label: '3025 / Succ. Wars', eraTag: 'Succession Wars', yearMin: 2781, yearMax: 3049 },
  { id: 'clan-invasion', label: 'Clan Invasion', eraTag: 'Clan Invasion', yearMin: 3050, yearMax: 3061 },
  { id: 'civil-war', label: 'Civil War', eraTag: 'Civil War', yearMin: 3062, yearMax: 3067 },
  { id: 'jihad', label: 'Jihad', eraTag: 'Jihad', yearMin: 3068, yearMax: 3080 },
  { id: 'dark-age', label: 'Dark Age', eraTag: 'Dark Age', yearMin: 3081, yearMax: 3150 },
  { id: 'ilclan', label: 'ilClan', eraTag: 'ilClan', yearMin: 3151, yearMax: 3155 },
  { id: 'all', label: 'Alle Jahre', yearMin: 2439, yearMax: 3155 }
];

export interface PhysicalMiniature {
  id: string;
  chassis: string; // e.g. "Warhammer"
  quantity: number; // how many physical minis owned
  exactModel?: string; // optional restriction e.g. "WHM-6R"
  allowAnyVariant: boolean; // true = chassis-based matching
  packSource?: string; // e.g. "A Game of Armored Combat"
  notes?: string;
  /** True when mini is unpainted / under construction in the MechBay (excluded from matchmaking by default) */
  underConstruction?: boolean;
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
  allowPilotSkillAdjustment: boolean; // adjust pilot skills for closer BV
  balanceWeightClasses: boolean;
  pins: MatchmakerSlotPin[];
  /** Optional year range filter (2439..3155) */
  yearMin?: number;
  yearMax?: number;
  /** When true (default in tabletop), chassis introduced before yearMin remain eligible up to yearMax */
  includeEarlierYears?: boolean;
  /** Optional tactical category bias for random matchup generation */
  category?: TacticalCategory;
  /** Source unit pool: own physical hangar (default) or full catalog */
  sourcePool?: 'hangar' | 'catalog';
  /** Exclude hangar miniatures flagged as underConstruction (default: true) */
  excludeUnderConstruction?: boolean;
  /** Balancing mode: BV2 (default), Tonnage, Weight-Class Mirror, or Free Random */
  balanceMode?: BalanceMode;
  /** Target tonnage per side when balanceMode === 'tonnage' (0 or undefined = auto from picks/pool) */
  targetTonnage?: number;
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
  techBase?: TechBase;
  year?: number;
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
  category?: TacticalCategory;
  balanceMode?: BalanceMode;
}
