export type TechBase = 'Inner Sphere' | 'Clan' | 'Mixed';

export type RulesLevel = 'Introductory' | 'Standard' | 'Advanced' | 'Experimental';

export type EngineType = 'Standard' | 'XL' | 'Light' | 'XXL' | 'Compact';

export type StructureType = 'Standard' | 'Endo Steel' | 'Composite' | 'Reinforced';

export type ArmorType =
  | 'Standard'
  | 'Ferro-Fibrous'
  | 'Light Ferro-Fibrous'
  | 'Heavy Ferro-Fibrous'
  | 'Stealth'
  | 'Reactive'
  | 'Reflective';

export type HeatSinkType = 'Single' | 'Double';

export type ChassisConfig = 'Biped' | 'Quad' | 'Biped Omnimech' | 'Quad Omnimech';

export type HitLocation = 'HD' | 'CT' | 'LT' | 'RT' | 'LA' | 'RA' | 'LL' | 'RL';

export type ArmorZone =
  | 'HD'
  | 'CT'
  | 'CTR'
  | 'LT'
  | 'LTR'
  | 'RT'
  | 'RTR'
  | 'LA'
  | 'RA'
  | 'LL'
  | 'RL';

export type WeightClass = 'Light' | 'Medium' | 'Heavy' | 'Assault';

export type EraTag =
  | 'Star League'
  | 'Succession Wars'
  | 'Clan Invasion'
  | 'Civil War'
  | 'Jihad'
  | 'Dark Age'
  | 'ilClan';

export interface WeaponDef {
  id: string;
  name: string;
  aliases?: string[];
  techBase: 'Inner Sphere' | 'Clan';
  category: 'Energy' | 'Ballistic' | 'Missile' | 'Physical' | 'Equipment';
  heat: number;
  damage: number;
  damageText?: string; // e.g. "1/msl", "2/msl", "2d6"
  minRange: number;
  shortRange: number;
  mediumRange: number;
  longRange: number;
  tonnage: number;
  slots: number;
  bv: number;
  ammoPerTon?: number;
  ammoBv?: number;
  explosive?: boolean;
  clusterSize?: number; // e.g. 20 for LRM 20
}

export interface MechWeaponMount {
  id: string; // unique mount id within this mech
  name: string; // canonical name matching WeaponDef or raw MTF name
  weaponDefId?: string;
  location: HitLocation;
  rear?: boolean;
  oneShot?: boolean;
  heat: number;
  damage: number;
  damageText?: string;
  minRange: number;
  shortRange: number;
  mediumRange: number;
  longRange: number;
  ammoType?: string; // e.g. "LRM 15"
}

export interface AmmoBin {
  id: string;
  ammoType: string; // e.g. "IS Ammo LRM-15"
  location: HitLocation;
  slotIndex: number; // 0..11 in location
  shotsMax: number;
  explosive: boolean;
}

export interface CritSlotEntry {
  slotIndex: number; // 0..5 for HD/LL/RL, 0..11 for CT/LT/RT/LA/RA
  name: string; // raw display name e.g. "PPC", "Medium Laser", "-Empty-", "Shoulder"
  kind:
    | 'empty'
    | 'system' // Life Support, Sensors, Cockpit, Fusion Engine, Gyro
    | 'actuator' // Shoulder, Upper Arm Actuator, Lower Arm Actuator, Hand Actuator, Hip, Upper Leg, Lower Leg, Foot
    | 'weapon'
    | 'ammo'
    | 'heatsink'
    | 'jumpjet'
    | 'equipment' // CASE, ECM, Beagle, AMS, Masc, C3, etc.
    | 'structure_armor'; // Endo Steel, Ferro-Fibrous (non-crittable)
  crittable: boolean;
  groupId?: string; // links multi-slot items (weapons, DHS, etc.)
  weaponMountId?: string;
  ammoBinId?: string;
}

export interface MechRecord {
  id: string; // slug e.g. "warhammer-whm-6r" or "custom-<uuid>"
  chassis: string; // e.g. "Warhammer"
  model: string; // e.g. "WHM-6R"
  fullName: string; // e.g. "Warhammer WHM-6R"
  isCustom?: boolean;
  source?: 'mm-data' | 'mtf-import' | 'custom';
  mulId?: number;
  tonnage: number;
  weightClass: WeightClass;
  config: ChassisConfig;
  techBase: TechBase;
  rulesLevel: RulesLevel;
  era: EraTag;
  year: number;
  role?: string;
  bv2: number;

  // Movement & engine
  engineRating: number;
  engineType: EngineType;
  walkMP: number;
  runMP: number;
  jumpMP: number;

  // Construction
  structureType: StructureType;
  armorType: ArmorType;
  heatSinksCount: number;
  heatSinkType: HeatSinkType;
  heatDissipation: number; // count * (1 or 2)
  hasCase?: Partial<Record<HitLocation, boolean>>;

  // Armor & internal structure max values
  armor: Record<ArmorZone, number>;
  structure: Record<HitLocation, number>;

  // Combat inventory
  weapons: MechWeaponMount[];
  ammoBins: AmmoBin[];
  criticals: Record<HitLocation, CritSlotEntry[]>;
  quirks?: string[];
  notes?: string;
}

/** Lightweight catalog index row for fast search & matchmaking before full load */
export interface MechCatalogSummary {
  id: string;
  chassis: string;
  model: string;
  fullName: string;
  tonnage: number;
  weightClass: WeightClass;
  config: ChassisConfig;
  techBase: TechBase;
  rulesLevel: RulesLevel;
  era: EraTag;
  year: number;
  role?: string;
  bv2: number;
  walkMP: number;
  jumpMP: number;
  totalArmor: number;
  weaponSummary: string[];
  isCustom?: boolean;
}

export const ALL_HIT_LOCATIONS: HitLocation[] = [
  'HD',
  'CT',
  'LT',
  'RT',
  'LA',
  'RA',
  'LL',
  'RL'
];

export const ALL_ARMOR_ZONES: ArmorZone[] = [
  'HD',
  'CT',
  'CTR',
  'LT',
  'LTR',
  'RT',
  'RTR',
  'LA',
  'RA',
  'LL',
  'RL'
];

export const INTERNAL_STRUCTURE_TABLE: Record<number, Record<HitLocation, number>> = {
  20: { HD: 3, CT: 6, LT: 5, RT: 5, LA: 3, RA: 3, LL: 4, RL: 4 },
  25: { HD: 3, CT: 8, LT: 6, RT: 6, LA: 4, RA: 4, LL: 6, RL: 6 },
  30: { HD: 3, CT: 10, LT: 7, RT: 7, LA: 5, RA: 5, LL: 7, RL: 7 },
  35: { HD: 3, CT: 11, LT: 8, RT: 8, LA: 6, RA: 6, LL: 8, RL: 8 },
  40: { HD: 3, CT: 12, LT: 10, RT: 10, LA: 6, RA: 6, LL: 10, RL: 10 },
  45: { HD: 3, CT: 14, LT: 11, RT: 11, LA: 7, RA: 7, LL: 11, RL: 11 },
  50: { HD: 3, CT: 16, LT: 12, RT: 12, LA: 8, RA: 8, LL: 12, RL: 12 },
  55: { HD: 3, CT: 18, LT: 13, RT: 13, LA: 9, RA: 9, LL: 13, RL: 13 },
  60: { HD: 3, CT: 20, LT: 14, RT: 14, LA: 10, RA: 10, LL: 14, RL: 14 },
  65: { HD: 3, CT: 21, LT: 15, RT: 15, LA: 10, RA: 10, LL: 15, RL: 15 },
  70: { HD: 3, CT: 22, LT: 15, RT: 15, LA: 11, RA: 11, LL: 15, RL: 15 },
  75: { HD: 3, CT: 23, LT: 16, RT: 16, LA: 12, RA: 12, LL: 16, RL: 16 },
  80: { HD: 3, CT: 25, LT: 17, RT: 17, LA: 13, RA: 13, LL: 17, RL: 17 },
  85: { HD: 3, CT: 27, LT: 18, RT: 18, LA: 14, RA: 14, LL: 18, RL: 18 },
  90: { HD: 3, CT: 29, LT: 19, RT: 19, LA: 15, RA: 15, LL: 19, RL: 19 },
  95: { HD: 3, CT: 30, LT: 20, RT: 20, LA: 16, RA: 16, LL: 20, RL: 20 },
  100: { HD: 3, CT: 31, LT: 21, RT: 21, LA: 17, RA: 17, LL: 21, RL: 21 }
};

export function getWeightClass(tonnage: number): WeightClass {
  if (tonnage <= 35) return 'Light';
  if (tonnage <= 55) return 'Medium';
  if (tonnage <= 75) return 'Heavy';
  return 'Assault';
}
