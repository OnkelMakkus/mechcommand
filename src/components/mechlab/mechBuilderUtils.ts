import {
  ALL_ARMOR_ZONES,
  ALL_HIT_LOCATIONS,
  AmmoBin,
  ArmorType,
  ArmorZone,
  CritSlotEntry,
  EngineType,
  EraTag,
  getWeightClass,
  HeatSinkType,
  HitLocation,
  INTERNAL_STRUCTURE_TABLE,
  MechRecord,
  MechWeaponMount,
  RulesLevel,
  StructureType,
  TechBase,
  WeaponDef
} from '../../types/mech';
import { WEAPON_DEFS } from '../../data/weapons';
import { calculateMechBv2 } from '../../engine/bv2';
import type { Language } from '../../i18n/I18nContext';

export interface MechBuilderValidationResult {
  mech: MechRecord;
  usedTonnage: number;
  remainingTonnage: number;
  freeSlotsByLocation: Record<HitLocation, number>;
  errors: string[];
  warnings: string[];
}

export interface TonnageBreakdown {
  structure: number;
  engine: number;
  gyro: number;
  cockpit: number;
  heatSinks: number;
  jumpJets: number;
  armor: number;
  weapons: number;
  ammo: number;
  case: number;
  total: number;
}

/**
 * Official BattleTech Standard Fusion Engine Weight Table (Ratings 10 to 400 in steps of 5).
 */
export const STANDARD_ENGINE_WEIGHTS: Record<number, number> = {
  10: 0.5,
  15: 0.5,
  20: 0.5,
  25: 0.5,
  30: 1.0,
  35: 1.0,
  40: 1.0,
  45: 1.0,
  50: 1.5,
  55: 1.5,
  60: 1.5,
  65: 2.0,
  70: 2.0,
  75: 2.0,
  80: 2.5,
  85: 2.5,
  90: 3.0,
  95: 3.0,
  100: 3.0,
  105: 3.5,
  110: 3.5,
  115: 4.0,
  120: 4.0,
  125: 4.0,
  130: 4.5,
  135: 4.5,
  140: 5.0,
  145: 5.0,
  150: 5.5,
  155: 5.5,
  160: 6.0,
  165: 6.0,
  170: 6.0,
  175: 7.0,
  180: 7.0,
  185: 7.5,
  190: 7.5,
  195: 8.0,
  200: 8.5,
  205: 8.5,
  210: 9.0,
  215: 9.5,
  220: 10.0,
  225: 10.0,
  230: 10.5,
  235: 11.0,
  240: 11.5,
  245: 12.0,
  250: 12.5,
  255: 13.0,
  260: 13.5,
  265: 14.0,
  270: 14.5,
  275: 15.5,
  280: 16.0,
  285: 16.5,
  290: 17.5,
  295: 18.0,
  300: 19.0,
  305: 19.5,
  310: 20.5,
  315: 21.5,
  320: 22.5,
  325: 23.5,
  330: 24.5,
  335: 25.5,
  340: 27.0,
  345: 28.5,
  350: 29.5,
  355: 31.5,
  360: 33.0,
  365: 34.5,
  370: 36.5,
  375: 38.5,
  380: 41.0,
  385: 43.5,
  390: 46.0,
  395: 49.0,
  400: 52.5
};

export const LOCATION_LABELS_EN: Record<HitLocation, string> = {
  HD: 'Head (HD)',
  CT: 'Center Torso (CT)',
  LT: 'Left Torso (LT)',
  RT: 'Right Torso (RT)',
  LA: 'Left Arm (LA)',
  RA: 'Right Arm (RA)',
  LL: 'Left Leg (LL)',
  RL: 'Right Leg (RL)'
};

export const LOCATION_LABELS_DE: Record<HitLocation, string> = {
  HD: 'Kopf (HD)',
  CT: 'Mittlerer Torso (CT)',
  LT: 'Linker Torso (LT)',
  RT: 'Rechter Torso (RT)',
  LA: 'Linker Arm (LA)',
  RA: 'Rechter Arm (RA)',
  LL: 'Linkes Bein (LL)',
  RL: 'Rechtes Bein (RL)'
};

export const ARMOR_ZONE_LABELS_EN: Record<ArmorZone, string> = {
  HD: 'Head (HD)',
  CT: 'Center Torso Front (CT)',
  CTR: 'Center Torso Rear (CTR)',
  LT: 'Left Torso Front (LT)',
  LTR: 'Left Torso Rear (LTR)',
  RT: 'Right Torso Front (RT)',
  RTR: 'Right Torso Rear (RTR)',
  LA: 'Left Arm (LA)',
  RA: 'Right Arm (RA)',
  LL: 'Left Leg (LL)',
  RL: 'Right Leg (RL)'
};

export const ARMOR_ZONE_LABELS_DE: Record<ArmorZone, string> = {
  HD: 'Kopf (HD)',
  CT: 'Mittlerer Torso Front (CT)',
  CTR: 'Mittlerer Torso Heck (CTR)',
  LT: 'Linker Torso Front (LT)',
  LTR: 'Linker Torso Heck (LTR)',
  RT: 'Rechter Torso Front (RT)',
  RTR: 'Rechter Torso Heck (RTR)',
  LA: 'Linker Arm (LA)',
  RA: 'Rechter Arm (RA)',
  LL: 'Linkes Bein (LL)',
  RL: 'Rechtes Bein (RL)'
};

export function getLocationLabel(loc: HitLocation, lang: Language = 'en'): string {
  return lang === 'de' ? LOCATION_LABELS_DE[loc] : LOCATION_LABELS_EN[loc];
}

export function getArmorZoneLabel(zone: ArmorZone, lang: Language = 'en'): string {
  return lang === 'de' ? ARMOR_ZONE_LABELS_DE[zone] : ARMOR_ZONE_LABELS_EN[zone];
}

export const LOCATION_SLOT_CAPACITY: Record<HitLocation, number> = {
  HD: 6,
  CT: 12,
  LT: 12,
  RT: 12,
  LA: 12,
  RA: 12,
  LL: 6,
  RL: 6
};

const ERA_DEFAULT_YEAR: Record<EraTag, number> = {
  'Star League': 2750,
  'Succession Wars': 3025,
  'Clan Invasion': 3052,
  'Civil War': 3062,
  Jihad: 3072,
  'Dark Age': 3132,
  ilClan: 3151
};

export function roundUpHalfTon(tons: number): number {
  if (tons <= 0) return 0;
  return Math.ceil((tons - 1e-9) * 2) / 2;
}

export function getEngineWeight(rating: number, engineType: EngineType): number {
  const clamped = Math.max(10, Math.min(400, Math.round(rating / 5) * 5));
  const stdWeight = STANDARD_ENGINE_WEIGHTS[clamped] ?? 52.5;
  if (engineType === 'XL') {
    return Math.ceil(stdWeight * 0.5 * 2 - 1e-9) / 2;
  }
  if (engineType === 'Light') {
    return Math.ceil(stdWeight * 0.75 * 2 - 1e-9) / 2;
  }
  if (engineType === 'Compact') {
    return Math.ceil(stdWeight * 1.5 * 2 - 1e-9) / 2;
  }
  if (engineType === 'XXL') {
    return Math.ceil((stdWeight / 3) * 2 - 1e-9) / 2;
  }
  return stdWeight;
}

export function getGyroWeight(engineRating: number): number {
  return Math.max(1, Math.ceil(engineRating / 100));
}

export function getCockpitWeight(): number {
  return 3.0;
}

export function getInternalStructureWeight(
  tonnage: number,
  structureType: StructureType
): number {
  if (structureType === 'Endo Steel') {
    return Math.ceil(tonnage * 0.05 * 2 - 1e-9) / 2;
  }
  if (structureType === 'Composite') {
    return Math.ceil(tonnage * 0.05 * 2 - 1e-9) / 2;
  }
  if (structureType === 'Reinforced') {
    return tonnage * 0.2;
  }
  return Math.round(tonnage * 0.1 * 10) / 10;
}

export function getMaxArmorByLocation(tonnage: number): Record<HitLocation, number> {
  const isTable = INTERNAL_STRUCTURE_TABLE[tonnage] ?? INTERNAL_STRUCTURE_TABLE[50];
  return {
    HD: 9,
    CT: isTable.CT * 2,
    LT: isTable.LT * 2,
    RT: isTable.RT * 2,
    LA: isTable.LA * 2,
    RA: isTable.RA * 2,
    LL: isTable.LL * 2,
    RL: isTable.RL * 2
  };
}

export function getTotalMaxArmorPoints(tonnage: number): number {
  const maxByLoc = getMaxArmorByLocation(tonnage);
  return ALL_HIT_LOCATIONS.reduce((sum, loc) => sum + maxByLoc[loc], 0);
}

export function getTotalArmorPoints(armor: Record<ArmorZone, number>): number {
  return ALL_ARMOR_ZONES.reduce((sum, zone) => sum + Math.max(0, armor[zone] ?? 0), 0);
}

export function getArmorWeight(
  totalPoints: number,
  armorType: ArmorType,
  techBase: TechBase
): number {
  if (totalPoints <= 0) return 0;
  let pointsPerTon = 16;
  if (armorType === 'Ferro-Fibrous') {
    pointsPerTon = techBase === 'Clan' ? 19.2 : 17.92;
  } else if (armorType === 'Light Ferro-Fibrous') {
    pointsPerTon = 16.96;
  } else if (armorType === 'Heavy Ferro-Fibrous') {
    pointsPerTon = 19.84;
  }
  return roundUpHalfTon(totalPoints / pointsPerTon);
}

export function getHeatSinkStats(
  engineRating: number,
  heatSinksCount: number,
  heatSinkType: HeatSinkType,
  techBase: TechBase
): {
  tonnage: number;
  engineInternalCount: number;
  externalCount: number;
  slotsPerSink: number;
  totalCritSlotsNeeded: number;
  dissipation: number;
} {
  const count = Math.max(10, Math.floor(heatSinksCount));
  const engineInternalCapacity = Math.floor(engineRating / 25);
  const engineInternalCount = Math.min(count, engineInternalCapacity);
  const externalCount = Math.max(0, count - engineInternalCount);
  const extraTonnage = Math.max(0, count - 10);
  const slotsPerSink =
    heatSinkType === 'Single' ? 1 : techBase === 'Clan' ? 2 : 3;

  return {
    tonnage: extraTonnage,
    engineInternalCount,
    externalCount,
    slotsPerSink,
    totalCritSlotsNeeded: externalCount * slotsPerSink,
    dissipation: count * (heatSinkType === 'Double' ? 2 : 1)
  };
}

export function getJumpJetUnitWeight(tonnage: number): number {
  if (tonnage <= 55) return 0.5;
  if (tonnage <= 85) return 1.0;
  return 2.0;
}

export function getJumpJetsWeight(tonnage: number, jumpMP: number): number {
  if (jumpMP <= 0) return 0;
  return jumpMP * getJumpJetUnitWeight(tonnage);
}

export function getEndoFerroSlotCounts(
  structureType: StructureType,
  armorType: ArmorType,
  techBase: TechBase
): { endoSlots: number; ferroSlots: number } {
  const isClan = techBase === 'Clan';
  const endoSlots = structureType === 'Endo Steel' ? (isClan ? 7 : 14) : 0;
  const ferroSlots = armorType === 'Ferro-Fibrous' ? (isClan ? 7 : 14) : 0;
  return { endoSlots, ferroSlots };
}

export function lookupWeaponDef(mount: MechWeaponMount, techBase: TechBase): WeaponDef | undefined {
  const catalog: WeaponDef[] = WEAPON_DEFS;
  if (mount.weaponDefId) {
    const exactId = catalog.find((w: WeaponDef) => w.id === mount.weaponDefId);
    if (exactId) return exactId;
  }
  const preferredBase = techBase === 'Clan' ? 'Clan' : 'Inner Sphere';
  const normalized = mount.name.trim().toLowerCase();

  const exactWithBase = catalog.find(
    (w: WeaponDef) =>
      w.techBase === preferredBase &&
      (w.name.toLowerCase() === normalized ||
        w.id.toLowerCase() === normalized ||
        w.aliases?.some((a: string) => a.toLowerCase() === normalized))
  );
  if (exactWithBase) return exactWithBase;

  return catalog.find(
    (w: WeaponDef) =>
      w.name.toLowerCase() === normalized ||
      w.id.toLowerCase() === normalized ||
      w.aliases?.some((a: string) => a.toLowerCase() === normalized)
  );
}

export function getCaseWeightAndSlots(
  hasCase: Partial<Record<HitLocation, boolean>> | undefined,
  techBase: TechBase
): { tonnage: number; locations: HitLocation[]; requiresSlot: boolean } {
  if (!hasCase) {
    return { tonnage: 0, locations: [], requiresSlot: false };
  }
  const allowed: HitLocation[] = ['LT', 'RT', 'CT'];
  const activeLocs = allowed.filter((loc) => Boolean(hasCase[loc]));
  if (activeLocs.length === 0) {
    return { tonnage: 0, locations: [], requiresSlot: false };
  }
  if (techBase === 'Clan') {
    // Clan CASE is built-in at 0 tons and 0 critical slots
    return { tonnage: 0, locations: activeLocs, requiresSlot: false };
  }
  return {
    tonnage: activeLocs.length * 0.5,
    locations: activeLocs,
    requiresSlot: true
  };
}

function makeEmptySlot(slotIndex: number): CritSlotEntry {
  return {
    slotIndex,
    name: '-Empty-',
    kind: 'empty',
    crittable: false
  };
}

function hasLowerArmInSource(sourceCriticals: CritSlotEntry[] | undefined): {
  hasLowerArm: boolean;
  hasHand: boolean;
} {
  if (!sourceCriticals || sourceCriticals.length === 0) {
    return { hasLowerArm: true, hasHand: true };
  }
  const names = sourceCriticals.map((s) => s.name.toLowerCase());
  const hasLowerArm = names.some((n) => n.includes('lower arm'));
  const hasHand = names.some((n) => n.includes('hand actuator'));
  // If source was an empty array or unpopulated template without Shoulder, default true
  const hasShoulder = names.some((n) => n.includes('shoulder'));
  if (!hasShoulder) {
    return { hasLowerArm: true, hasHand: true };
  }
  return {
    hasLowerArm,
    hasHand: hasLowerArm && hasHand
  };
}

export function calculateTonnageBreakdown(draft: MechRecord): TonnageBreakdown {
  const engineRating = draft.walkMP * draft.tonnage;
  const structure = getInternalStructureWeight(draft.tonnage, draft.structureType);
  const engine = getEngineWeight(engineRating, draft.engineType);
  const gyro = getGyroWeight(engineRating);
  const cockpit = getCockpitWeight();
  const hsStats = getHeatSinkStats(
    engineRating,
    draft.heatSinksCount,
    draft.heatSinkType,
    draft.techBase
  );
  const jumpJets = getJumpJetsWeight(draft.tonnage, draft.jumpMP);
  const armor = getArmorWeight(
    getTotalArmorPoints(draft.armor),
    draft.armorType,
    draft.techBase
  );

  let weapons = 0;
  for (const w of draft.weapons) {
    const def = lookupWeaponDef(w, draft.techBase);
    weapons += def ? def.tonnage : 1.0;
  }

  const ammo = draft.ammoBins.length * 1.0;
  const caseStats = getCaseWeightAndSlots(draft.hasCase, draft.techBase);

  const total =
    Math.round(
      (structure +
        engine +
        gyro +
        cockpit +
        hsStats.tonnage +
        jumpJets +
        armor +
        weapons +
        ammo +
        caseStats.tonnage) *
        100
    ) / 100;

  return {
    structure,
    engine,
    gyro,
    cockpit,
    heatSinks: hsStats.tonnage,
    jumpJets,
    armor,
    weapons: Math.round(weapons * 100) / 100,
    ammo,
    case: caseStats.tonnage,
    total
  };
}

function deriveRulesLevel(draft: MechRecord): RulesLevel {
  if (
    draft.techBase === 'Inner Sphere' &&
    draft.engineType === 'Standard' &&
    draft.structureType === 'Standard' &&
    draft.armorType === 'Standard' &&
    draft.heatSinkType === 'Single' &&
    !draft.hasCase?.LT &&
    !draft.hasCase?.RT &&
    !draft.hasCase?.CT
  ) {
    const hasAdvWeapon = draft.weapons.some((w) => {
      const n = w.name.toLowerCase();
      return (
        n.includes('er ') ||
        n.includes('pulse') ||
        n.includes('gauss') ||
        n.includes('ultra') ||
        n.includes('lb ') ||
        n.includes('lb-') ||
        n.includes('streak') ||
        n.includes('artemis') ||
        n.includes('ams') ||
        n.includes('ecm') ||
        n.includes('beagle') ||
        n.includes('tag') ||
        n.includes('narc') ||
        n.includes('c3')
      );
    });
    if (!hasAdvWeapon) {
      return 'Introductory';
    }
  }
  return 'Standard';
}

/**
 * Rebuilds critical slots, recalculates derived movement, armor/structure tables,
 * tonnage, BV2, and validates BattleTech construction rules (20–100t, IntroTech & Standard).
 */
export function buildAndValidateMech(
  input: MechRecord,
  lang: Language = 'en'
): MechBuilderValidationResult {
  const tr = (en: string, de: string) => (lang === 'de' ? de : en);
  const errors: string[] = [];
  const warnings: string[] = [];

  const tonnage = Math.max(20, Math.min(100, Math.round(input.tonnage / 5) * 5));
  if (input.tonnage < 20 || input.tonnage > 100 || input.tonnage % 5 !== 0) {
    errors.push(
      tr(
        `Invalid tonnage (${input.tonnage}t). Allowed: 20–100t in 5t increments.`,
        `Ungültige Tonnage (${input.tonnage}t). Erlaubt sind 20–100t in 5t-Schritten.`
      )
    );
  }

  const walkMP = Math.max(1, Math.floor(input.walkMP || 1));
  const runMP = Math.ceil(walkMP * 1.5);
  const jumpMP = Math.max(0, Math.floor(input.jumpMP || 0));
  const engineRating = walkMP * tonnage;

  if (engineRating < 100 || engineRating > 400) {
    errors.push(
      tr(
        `Engine rating ${engineRating} is outside the valid range (100–400). Adjust Walk MP or Tonnage.`,
        `Reaktor-Rating ${engineRating} liegt außerhalb des gültigen Bereichs (100–400). Bitte Geh-MP oder Tonnage anpassen.`
      )
    );
  }

  if (jumpMP > walkMP) {
    errors.push(
      tr(
        `Jump MP (${jumpMP}) cannot exceed Walk MP (${walkMP}).`,
        `Sprung-MP (${jumpMP}) darf Geh-MP (${walkMP}) nicht überschreiten.`
      )
    );
  }

  if (input.heatSinksCount < 10) {
    errors.push(
      tr(
        `At least 10 Heat Sinks required (current: ${input.heatSinksCount}).`,
        `Mindestens 10 Wärmetauscher erforderlich (aktuell: ${input.heatSinksCount}).`
      )
    );
  }

  const structureTable = INTERNAL_STRUCTURE_TABLE[tonnage] ?? INTERNAL_STRUCTURE_TABLE[50];
  const structure: Record<HitLocation, number> = { ...structureTable };
  const maxArmor = getMaxArmorByLocation(tonnage);

  const armor: Record<ArmorZone, number> = {
    HD: Math.max(0, Math.floor(input.armor?.HD ?? 0)),
    CT: Math.max(0, Math.floor(input.armor?.CT ?? 0)),
    CTR: Math.max(0, Math.floor(input.armor?.CTR ?? 0)),
    LT: Math.max(0, Math.floor(input.armor?.LT ?? 0)),
    LTR: Math.max(0, Math.floor(input.armor?.LTR ?? 0)),
    RT: Math.max(0, Math.floor(input.armor?.RT ?? 0)),
    RTR: Math.max(0, Math.floor(input.armor?.RTR ?? 0)),
    LA: Math.max(0, Math.floor(input.armor?.LA ?? 0)),
    RA: Math.max(0, Math.floor(input.armor?.RA ?? 0)),
    LL: Math.max(0, Math.floor(input.armor?.LL ?? 0)),
    RL: Math.max(0, Math.floor(input.armor?.RL ?? 0))
  };

  if (armor.HD > maxArmor.HD) {
    errors.push(
      tr(
        `Head armor (${armor.HD}) exceeds maximum (${maxArmor.HD}).`,
        `Kopf-Panzerung (${armor.HD}) überschreitet Maximum (${maxArmor.HD}).`
      )
    );
  }
  if (armor.CT + armor.CTR > maxArmor.CT) {
    errors.push(
      tr(
        `Center Torso Front+Rear armor (${armor.CT + armor.CTR}) exceeds maximum (${maxArmor.CT}).`,
        `Mittlerer Torso Front+Heck (${armor.CT + armor.CTR}) überschreitet Maximum (${maxArmor.CT}).`
      )
    );
  }
  if (armor.LT + armor.LTR > maxArmor.LT) {
    errors.push(
      tr(
        `Left Torso Front+Rear armor (${armor.LT + armor.LTR}) exceeds maximum (${maxArmor.LT}).`,
        `Linker Torso Front+Heck (${armor.LT + armor.LTR}) überschreitet Maximum (${maxArmor.LT}).`
      )
    );
  }
  if (armor.RT + armor.RTR > maxArmor.RT) {
    errors.push(
      tr(
        `Right Torso Front+Rear armor (${armor.RT + armor.RTR}) exceeds maximum (${maxArmor.RT}).`,
        `Rechter Torso Front+Heck (${armor.RT + armor.RTR}) überschreitet Maximum (${maxArmor.RT}).`
      )
    );
  }
  for (const limb of ['LA', 'RA', 'LL', 'RL'] as const) {
    if (armor[limb] > maxArmor[limb]) {
      errors.push(
        tr(
          `${getLocationLabel(limb, lang)} armor (${armor[limb]}) exceeds maximum (${maxArmor[limb]}).`,
          `${LOCATION_LABELS_DE[limb]} Panzerung (${armor[limb]}) überschreitet Maximum (${maxArmor[limb]}).`
        )
      );
    }
  }

  // Initialize fixed critical slot arrays
  const criticals: Record<HitLocation, CritSlotEntry[]> = {
    HD: Array.from({ length: 6 }, (_, i) => makeEmptySlot(i)),
    CT: Array.from({ length: 12 }, (_, i) => makeEmptySlot(i)),
    LT: Array.from({ length: 12 }, (_, i) => makeEmptySlot(i)),
    RT: Array.from({ length: 12 }, (_, i) => makeEmptySlot(i)),
    LA: Array.from({ length: 12 }, (_, i) => makeEmptySlot(i)),
    RA: Array.from({ length: 12 }, (_, i) => makeEmptySlot(i)),
    LL: Array.from({ length: 6 }, (_, i) => makeEmptySlot(i)),
    RL: Array.from({ length: 6 }, (_, i) => makeEmptySlot(i))
  };

  // Fixed Head (HD): 0 Life Support, 1 Sensors, 2 Cockpit, 3 Empty, 4 Sensors, 5 Life Support
  criticals.HD[0] = { slotIndex: 0, name: 'Life Support', kind: 'system', crittable: true };
  criticals.HD[1] = { slotIndex: 1, name: 'Sensors', kind: 'system', crittable: true };
  criticals.HD[2] = { slotIndex: 2, name: 'Cockpit', kind: 'system', crittable: true };
  criticals.HD[4] = { slotIndex: 4, name: 'Sensors', kind: 'system', crittable: true };
  criticals.HD[5] = { slotIndex: 5, name: 'Life Support', kind: 'system', crittable: true };

  // Fixed Center Torso (CT): 0..2 Engine, 3..6 Gyro, 7..9 Engine, 10..11 Free
  for (const idx of [0, 1, 2, 7, 8, 9]) {
    criticals.CT[idx] = {
      slotIndex: idx,
      name: 'Fusion Engine',
      kind: 'system',
      crittable: true,
      groupId: 'engine-ct'
    };
  }
  for (const idx of [3, 4, 5, 6]) {
    criticals.CT[idx] = {
      slotIndex: idx,
      name: 'Gyro',
      kind: 'system',
      crittable: true,
      groupId: 'gyro-ct'
    };
  }

  // Fixed Side Torsos (LT/RT) for XL / Light engines
  if (input.engineType === 'XL') {
    const sideEngineSlots = input.techBase === 'Clan' ? 2 : 3;
    for (const loc of ['LT', 'RT'] as const) {
      for (let i = 0; i < sideEngineSlots; i++) {
        criticals[loc][i] = {
          slotIndex: i,
          name: 'Fusion Engine',
          kind: 'system',
          crittable: true,
          groupId: `engine-${loc.toLowerCase()}`
        };
      }
    }
  } else if (input.engineType === 'Light') {
    for (const loc of ['LT', 'RT'] as const) {
      for (let i = 0; i < 2; i++) {
        criticals[loc][i] = {
          slotIndex: i,
          name: 'Fusion Engine',
          kind: 'system',
          crittable: true,
          groupId: `engine-${loc.toLowerCase()}`
        };
      }
    }
  }

  // Fixed Legs (LL/RL): Hip, Upper Leg, Lower Leg, Foot
  for (const leg of ['LL', 'RL'] as const) {
    criticals[leg][0] = { slotIndex: 0, name: 'Hip', kind: 'actuator', crittable: true };
    criticals[leg][1] = {
      slotIndex: 1,
      name: 'Upper Leg Actuator',
      kind: 'actuator',
      crittable: true
    };
    criticals[leg][2] = {
      slotIndex: 2,
      name: 'Lower Leg Actuator',
      kind: 'actuator',
      crittable: true
    };
    criticals[leg][3] = {
      slotIndex: 3,
      name: 'Foot Actuator',
      kind: 'actuator',
      crittable: true
    };
  }

  // Fixed Arms (LA/RA): Shoulder, Upper Arm, optional Lower Arm & Hand (preserved from input criticals if configured)
  for (const arm of ['LA', 'RA'] as const) {
    const armFlags = hasLowerArmInSource(input.criticals?.[arm]);
    criticals[arm][0] = { slotIndex: 0, name: 'Shoulder', kind: 'actuator', crittable: true };
    criticals[arm][1] = {
      slotIndex: 1,
      name: 'Upper Arm Actuator',
      kind: 'actuator',
      crittable: true
    };
    if (armFlags.hasLowerArm) {
      criticals[arm][2] = {
        slotIndex: 2,
        name: 'Lower Arm Actuator',
        kind: 'actuator',
        crittable: true
      };
      if (armFlags.hasHand) {
        criticals[arm][3] = {
          slotIndex: 3,
          name: 'Hand Actuator',
          kind: 'actuator',
          crittable: true
        };
      }
    }
  }

  const getFreeSlotIndices = (loc: HitLocation): number[] => {
    const indices: number[] = [];
    for (let i = 0; i < criticals[loc].length; i++) {
      if (criticals[loc][i].kind === 'empty') {
        indices.push(i);
      }
    }
    return indices;
  };

  const allocateInLocation = (
    loc: HitLocation,
    slotCount: number,
    entryBuilder: (slotIndex: number) => CritSlotEntry
  ): number[] | null => {
    const free = getFreeSlotIndices(loc);
    if (free.length < slotCount) {
      return null;
    }
    const chosen = free.slice(0, slotCount);
    for (const idx of chosen) {
      criticals[loc][idx] = entryBuilder(idx);
    }
    return chosen;
  };

  // 1. Place mounted weapons in their specified locations
  const normalizedWeapons: MechWeaponMount[] = [];
  for (const w of input.weapons) {
    const def = lookupWeaponDef(w, input.techBase);
    const slotCount = def ? Math.max(1, def.slots) : 1;

    if (w.rear && w.location !== 'CT' && w.location !== 'LT' && w.location !== 'RT') {
      errors.push(
        tr(
          `Weapon "${w.name}" in ${w.location}: Rear-facing mount is only permitted in torso locations (CT/LT/RT).`,
          `Waffe "${w.name}" in ${w.location}: Rückseiten-Montage ist nur in Torso-Zonen (CT/LT/RT) erlaubt.`
        )
      );
    }

    if (
      def &&
      input.techBase !== 'Mixed' &&
      def.techBase !== input.techBase
    ) {
      errors.push(
        tr(
          `Weapon "${w.name}" (${def.techBase}) does not match selected Tech Base (${input.techBase}).`,
          `Waffe "${w.name}" (${def.techBase}) passt nicht zur gewählten Tech-Basis (${input.techBase}).`
        )
      );
    }

    const displayName = w.rear ? `${w.name} (R)` : w.name;
    const allocated = allocateInLocation(w.location, slotCount, (slotIndex) => ({
      slotIndex,
      name: displayName,
      kind: def?.category === 'Equipment' ? 'equipment' : 'weapon',
      crittable: true,
      groupId: `wpn-${w.id}`,
      weaponMountId: w.id
    }));

    if (!allocated) {
      errors.push(
        tr(
          `Insufficient critical slots in ${getLocationLabel(w.location, lang)} for "${w.name}" (${slotCount} required).`,
          `Nicht genügend kritische Slots in ${LOCATION_LABELS_DE[w.location]} für "${w.name}" (${slotCount} benötigt).`
        )
      );
    }

    normalizedWeapons.push({
      ...w,
      weaponDefId: def?.id ?? w.weaponDefId,
      heat: def?.heat ?? w.heat,
      damage: def?.damage ?? w.damage,
      damageText: def?.damageText ?? w.damageText,
      minRange: def?.minRange ?? w.minRange,
      shortRange: def?.shortRange ?? w.shortRange,
      mediumRange: def?.mediumRange ?? w.mediumRange,
      longRange: def?.longRange ?? w.longRange
    });
  }

  // 2. Place ammo bins in their specified locations
  const normalizedAmmoBins: AmmoBin[] = [];
  for (const bin of input.ammoBins) {
    const allocated = allocateInLocation(bin.location, 1, (slotIndex) => ({
      slotIndex,
      name: bin.ammoType,
      kind: 'ammo',
      crittable: true,
      ammoBinId: bin.id
    }));

    if (!allocated) {
      errors.push(
        tr(
          `No free critical slot in ${getLocationLabel(bin.location, lang)} for ammo "${bin.ammoType}".`,
          `Kein freier Slot in ${LOCATION_LABELS_DE[bin.location]} für Munition "${bin.ammoType}".`
        )
      );
    }

    normalizedAmmoBins.push({
      ...bin,
      slotIndex: allocated ? allocated[0] : 0
    });
  }

  // 3. Place CASE (Inner Sphere takes 1 slot in each active torso; Clan CASE takes 0 slots)
  const caseStats = getCaseWeightAndSlots(input.hasCase, input.techBase);
  if (caseStats.requiresSlot) {
    for (const loc of caseStats.locations) {
      const allocated = allocateInLocation(loc, 1, (slotIndex) => ({
        slotIndex,
        name: 'CASE',
        kind: 'equipment',
        crittable: false
      }));
      if (!allocated) {
        errors.push(
          tr(
            `No free critical slot in ${getLocationLabel(loc, lang)} for CASE.`,
            `Kein freier Slot in ${LOCATION_LABELS_DE[loc]} für CASE.`
          )
        );
      }
    }
  }

  // 4. Place Jump Jets (auto-distributed across LL, RL, LT, RT, CT)
  if (jumpMP > 0) {
    const jjOrder: HitLocation[] = ['LL', 'RL', 'CT', 'LT', 'RT'];
    let placedJJ = 0;
    for (let j = 0; j < jumpMP; j++) {
      let placed = false;
      // Alternate legs/torsos evenly
      const rotatedOrder = [
        ...jjOrder.slice(j % jjOrder.length),
        ...jjOrder.slice(0, j % jjOrder.length)
      ];
      for (const loc of rotatedOrder) {
        const res = allocateInLocation(loc, 1, (slotIndex) => ({
          slotIndex,
          name: 'Jump Jet',
          kind: 'jumpjet',
          crittable: true,
          groupId: `jj-${j + 1}`
        }));
        if (res) {
          placed = true;
          placedJJ++;
          break;
        }
      }
      if (!placed) {
        break;
      }
    }
    if (placedJJ < jumpMP) {
      errors.push(
        tr(
          `Insufficient free leg/torso critical slots for ${jumpMP} Jump Jets (only ${placedJJ} fits).`,
          `Nicht genügend freie Bein-/Torso-Slots für ${jumpMP} Sprungdüsen (nur ${placedJJ} platzierbar).`
        )
      );
    }
  }

  // 5. Place External Heat Sinks (each sink must fit completely within a single location)
  const hsStats = getHeatSinkStats(
    engineRating,
    input.heatSinksCount,
    input.heatSinkType,
    input.techBase
  );
  const hsOrder: HitLocation[] = ['LT', 'RT', 'CT', 'LA', 'RA', 'LL', 'RL', 'HD'];
  const hsDisplayName =
    input.heatSinkType === 'Double' ? 'Double Heat Sink' : 'Heat Sink';
  let placedSinks = 0;

  for (let s = 0; s < hsStats.externalCount; s++) {
    let placed = false;
    // Prefer torso locations with the most free slots so multi-slot DHS pack cleanly
    const sortedLocs = [...hsOrder].sort(
      (a, b) => getFreeSlotIndices(b).length - getFreeSlotIndices(a).length
    );
    for (const loc of sortedLocs) {
      const res = allocateInLocation(loc, hsStats.slotsPerSink, (slotIndex) => ({
        slotIndex,
        name: hsDisplayName,
        kind: 'heatsink',
        crittable: true,
        groupId: `hs-ext-${s + 1}`
      }));
      if (res) {
        placed = true;
        placedSinks++;
        break;
      }
    }
    if (!placed) {
      break;
    }
  }

  if (placedSinks < hsStats.externalCount) {
    const missing = hsStats.externalCount - placedSinks;
    errors.push(
      tr(
        `Insufficient contiguous critical slots for ${missing} external ${hsDisplayName}(s) (${hsStats.slotsPerSink} slot(s) per sink required).`,
        `Nicht genügend zusammenhängende Slots für ${missing} externe(n) ${hsDisplayName} (${hsStats.slotsPerSink} Slot(s) pro Stück benötigt).`
      )
    );
  }

  // 6. Place Endo Steel & Ferro-Fibrous roll-again slots across remaining free locations
  const { endoSlots, ferroSlots } = getEndoFerroSlotCounts(
    input.structureType,
    input.armorType,
    input.techBase
  );

  const rollOrder: HitLocation[] = ['LA', 'RA', 'LT', 'RT', 'LL', 'RL', 'CT', 'HD'];

  const distributeStructureArmorSlots = (count: number, label: string): number => {
    let placed = 0;
    while (placed < count) {
      const candidate = [...rollOrder].sort(
        (a, b) => getFreeSlotIndices(b).length - getFreeSlotIndices(a).length
      )[0];
      if (!candidate || getFreeSlotIndices(candidate).length === 0) {
        break;
      }
      allocateInLocation(candidate, 1, (slotIndex) => ({
        slotIndex,
        name: label,
        kind: 'structure_armor',
        crittable: false
      }));
      placed++;
    }
    return placed;
  };

  if (endoSlots > 0) {
    const placedEndo = distributeStructureArmorSlots(endoSlots, 'Endo Steel');
    if (placedEndo < endoSlots) {
      errors.push(
        tr(
          `Endo Steel requires ${endoSlots} free critical slots (only ${placedEndo} available).`,
          `Endo-Stahl benötigt ${endoSlots} freie kritische Slots (nur ${placedEndo} verfügbar).`
        )
      );
    }
  }

  if (ferroSlots > 0) {
    const placedFerro = distributeStructureArmorSlots(ferroSlots, 'Ferro-Fibrous');
    if (placedFerro < ferroSlots) {
      errors.push(
        tr(
          `Ferro-Fibrous requires ${ferroSlots} free critical slots (only ${placedFerro} available).`,
          `Ferro-Faser benötigt ${ferroSlots} freie kritische Slots (nur ${placedFerro} verfügbar).`
        )
      );
    }
  }

  const freeSlotsByLocation: Record<HitLocation, number> = {
    HD: getFreeSlotIndices('HD').length,
    CT: getFreeSlotIndices('CT').length,
    LT: getFreeSlotIndices('LT').length,
    RT: getFreeSlotIndices('RT').length,
    LA: getFreeSlotIndices('LA').length,
    RA: getFreeSlotIndices('RA').length,
    LL: getFreeSlotIndices('LL').length,
    RL: getFreeSlotIndices('RL').length
  };

  const chassis = input.chassis.trim() || tr('Unnamed', 'Unbenannt');
  const model = input.model.trim() || 'CUSTOM-1';
  const fullName = `${chassis} ${model}`.trim();

  const candidateMech: MechRecord = {
    ...input,
    chassis,
    model,
    fullName,
    isCustom: true,
    source: 'custom',
    tonnage,
    weightClass: getWeightClass(tonnage),
    engineRating,
    walkMP,
    runMP,
    jumpMP,
    heatSinksCount: Math.max(10, Math.floor(input.heatSinksCount)),
    heatDissipation: hsStats.dissipation,
    armor,
    structure,
    weapons: normalizedWeapons,
    ammoBins: normalizedAmmoBins,
    criticals,
    year: input.year || ERA_DEFAULT_YEAR[input.era] || 3025,
    rulesLevel: deriveRulesLevel(input)
  };

  const breakdown = calculateTonnageBreakdown(candidateMech);
  const usedTonnage = breakdown.total;
  const remainingTonnage = Math.round((tonnage - usedTonnage) * 100) / 100;

  if (usedTonnage > tonnage + 1e-6) {
    errors.push(
      tr(
        `Overweight: ${usedTonnage.toFixed(1)}t used of ${tonnage.toFixed(1)}t max (${Math.abs(remainingTonnage).toFixed(1)}t overweight).`,
        `Übergewicht: ${usedTonnage.toFixed(1)}t verwendet von maximal ${tonnage.toFixed(1)}t (${Math.abs(remainingTonnage).toFixed(1)}t zu viel).`
      )
    );
  } else if (remainingTonnage >= 0.5) {
    warnings.push(
      tr(
        `${remainingTonnage.toFixed(1)}t unused tonnage remaining.`,
        `${remainingTonnage.toFixed(1)}t ungenutzte Tonnage verfügbar.`
      )
    );
  }

  if (normalizedWeapons.length === 0) {
    warnings.push(tr('No weapons mounted.', 'Keine Waffen montiert.'));
  }

  // Warn if ammo-using weapon has no matching ammo bin
  for (const w of normalizedWeapons) {
    const def = lookupWeaponDef(w, candidateMech.techBase);
    if (
      def &&
      def.ammoPerTon &&
      def.ammoPerTon > 0 &&
      !w.oneShot &&
      def.category !== 'Energy' &&
      def.category !== 'Physical'
    ) {
      const baseKey = def.name
        .replace(/^(IS|Clan)\s+/i, '')
        .replace(/-/g, ' ')
        .toLowerCase();
      const hasMatchingAmmo = normalizedAmmoBins.some((b) => {
        const bClean = b.ammoType.replace(/-/g, ' ').toLowerCase();
        return bClean.includes(baseKey) || (w.ammoType && bClean.includes(w.ammoType.toLowerCase()));
      });
      if (!hasMatchingAmmo) {
        warnings.push(
          tr(
            `Weapon "${w.name}" has no matching ammo bin installed.`,
            `Waffe "${w.name}" hat keine passende Munition an Bord.`
          )
        );
      }
    }
  }

  if (getTotalArmorPoints(armor) === 0) {
    warnings.push(tr('No armor allocated.', 'Keine Panzerung zugewiesen.'));
  }

  const bvResult = calculateMechBv2(candidateMech);
  const finalizedMech: MechRecord = {
    ...candidateMech,
    bv2: bvResult.total
  };

  return {
    mech: finalizedMech,
    usedTonnage,
    remainingTonnage,
    freeSlotsByLocation,
    errors,
    warnings
  };
}

export function createMaxArmorForTonnage(tonnage: number): Record<ArmorZone, number> {
  const maxLoc = getMaxArmorByLocation(tonnage);
  const ctRear = Math.max(2, Math.floor(maxLoc.CT * 0.22));
  const stRear = Math.max(2, Math.floor(maxLoc.LT * 0.22));

  return {
    HD: maxLoc.HD,
    CT: maxLoc.CT - ctRear,
    CTR: ctRear,
    LT: maxLoc.LT - stRear,
    LTR: stRear,
    RT: maxLoc.RT - stRear,
    RTR: stRear,
    LA: maxLoc.LA,
    RA: maxLoc.RA,
    LL: maxLoc.LL,
    RL: maxLoc.RL
  };
}

export function createZeroArmor(): Record<ArmorZone, number> {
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

function generateCustomId(): string {
  const rand = Math.random().toString(36).substring(2, 9);
  return `custom-${Date.now().toString(36)}-${rand}`;
}

export function createBlankMechDraft(tonnage = 50): MechRecord {
  const clampedTonnage = Math.max(20, Math.min(100, Math.round(tonnage / 5) * 5));
  const defaultWalk = clampedTonnage <= 35 ? 6 : clampedTonnage <= 55 ? 5 : clampedTonnage <= 75 ? 4 : 3;
  const engineRating = defaultWalk * clampedTonnage;
  const structureTable =
    INTERNAL_STRUCTURE_TABLE[clampedTonnage] ?? INTERNAL_STRUCTURE_TABLE[50];

  const baseDraft: MechRecord = {
    id: generateCustomId(),
    chassis: 'Custom Mech',
    model: `CM-${clampedTonnage}`,
    fullName: `Custom Mech CM-${clampedTonnage}`,
    isCustom: true,
    source: 'custom',
    tonnage: clampedTonnage,
    weightClass: getWeightClass(clampedTonnage),
    config: 'Biped',
    techBase: 'Inner Sphere',
    rulesLevel: 'Introductory',
    era: 'Succession Wars',
    year: 3025,
    bv2: 0,
    engineRating,
    engineType: 'Standard',
    walkMP: defaultWalk,
    runMP: Math.ceil(defaultWalk * 1.5),
    jumpMP: 0,
    structureType: 'Standard',
    armorType: 'Standard',
    heatSinksCount: 10,
    heatSinkType: 'Single',
    heatDissipation: 10,
    hasCase: {},
    armor: createMaxArmorForTonnage(clampedTonnage),
    structure: { ...structureTable },
    weapons: [],
    ammoBins: [],
    criticals: {
      HD: [],
      CT: [],
      LT: [],
      RT: [],
      LA: [],
      RA: [],
      LL: [],
      RL: []
    }
  };

  return buildAndValidateMech(baseDraft).mech;
}

export function cloneMechToDraft(source: MechRecord): MechRecord {
  const newId = generateCustomId();
  const baseModel = source.model.endsWith('-C') ? source.model : `${source.model}-C`;
  const normalizedEngineType: EngineType =
    source.engineType === 'XL' ? 'XL' : 'Standard';
  const normalizedStructureType: StructureType =
    source.structureType === 'Endo Steel' ? 'Endo Steel' : 'Standard';
  const normalizedArmorType: ArmorType =
    source.armorType === 'Ferro-Fibrous' ? 'Ferro-Fibrous' : 'Standard';
  const normalizedTechBase: TechBase =
    source.techBase === 'Clan' ? 'Clan' : 'Inner Sphere';

  const clonedWeapons: MechWeaponMount[] = source.weapons.map((w, idx) => ({
    ...w,
    id: `wpn-${Date.now().toString(36)}-${idx}`
  }));

  const clonedAmmo: AmmoBin[] = source.ammoBins.map((b, idx) => ({
    ...b,
    id: `ammo-${Date.now().toString(36)}-${idx}`
  }));

  const clonedCriticals: Record<HitLocation, CritSlotEntry[]> = {
    HD: source.criticals.HD.map((c) => ({ ...c })),
    CT: source.criticals.CT.map((c) => ({ ...c })),
    LT: source.criticals.LT.map((c) => ({ ...c })),
    RT: source.criticals.RT.map((c) => ({ ...c })),
    LA: source.criticals.LA.map((c) => ({ ...c })),
    RA: source.criticals.RA.map((c) => ({ ...c })),
    LL: source.criticals.LL.map((c) => ({ ...c })),
    RL: source.criticals.RL.map((c) => ({ ...c }))
  };

  const draft: MechRecord = {
    ...source,
    id: newId,
    model: baseModel,
    fullName: `${source.chassis} ${baseModel}`.trim(),
    isCustom: true,
    source: 'custom',
    techBase: normalizedTechBase,
    engineType: normalizedEngineType,
    structureType: normalizedStructureType,
    armorType: normalizedArmorType,
    armor: { ...source.armor },
    structure: { ...source.structure },
    hasCase: source.hasCase ? { ...source.hasCase } : {},
    weapons: clonedWeapons,
    ammoBins: clonedAmmo,
    criticals: clonedCriticals
  };

  return buildAndValidateMech(draft).mech;
}
