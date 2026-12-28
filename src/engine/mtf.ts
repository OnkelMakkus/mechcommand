import { findWeaponDef, getAmmoShotsPerTon } from '../data/weapons';
import {
  ALL_HIT_LOCATIONS,
  INTERNAL_STRUCTURE_TABLE,
  getWeightClass,
  type AmmoBin,
  type ArmorType,
  type ArmorZone,
  type ChassisConfig,
  type CritSlotEntry,
  type EngineType,
  type EraTag,
  type HeatSinkType,
  type HitLocation,
  type MechRecord,
  type MechWeaponMount,
  type RulesLevel,
  type StructureType,
  type TechBase
} from '../types/mech';
import { calculateMechBv2 } from './bv2';

const MTF_LOCATION_HEADERS: Record<string, HitLocation> = {
  'left arm': 'LA',
  'right arm': 'RA',
  'left torso': 'LT',
  'right torso': 'RT',
  'center torso': 'CT',
  'centre torso': 'CT',
  head: 'HD',
  'left leg': 'LL',
  'right leg': 'RL'
};

const MTF_EXPORT_LOCATION_ORDER: Array<{ loc: HitLocation; header: string; slots: number }> = [
  { loc: 'LA', header: 'Left Arm', slots: 12 },
  { loc: 'RA', header: 'Right Arm', slots: 12 },
  { loc: 'LT', header: 'Left Torso', slots: 12 },
  { loc: 'RT', header: 'Right Torso', slots: 12 },
  { loc: 'CT', header: 'Center Torso', slots: 12 },
  { loc: 'HD', header: 'Head', slots: 6 },
  { loc: 'LL', header: 'Left Leg', slots: 6 },
  { loc: 'RL', header: 'Right Leg', slots: 6 }
];

const ARMOR_KEY_TO_ZONE: Record<string, ArmorZone> = {
  'la armor': 'LA',
  'ra armor': 'RA',
  'lt armor': 'LT',
  'rt armor': 'RT',
  'ct armor': 'CT',
  'hd armor': 'HD',
  'll armor': 'LL',
  'rl armor': 'RL',
  'rtl armor': 'LTR',
  'ltr armor': 'LTR',
  'rtr armor': 'RTR',
  'rtc armor': 'CTR',
  'ctr armor': 'CTR'
};

const LOCATION_NAME_TO_HIT_LOC: Record<string, HitLocation> = {
  la: 'LA',
  'left arm': 'LA',
  ra: 'RA',
  'right arm': 'RA',
  lt: 'LT',
  'left torso': 'LT',
  rt: 'RT',
  'right torso': 'RT',
  ct: 'CT',
  'center torso': 'CT',
  'centre torso': 'CT',
  hd: 'HD',
  head: 'HD',
  ll: 'LL',
  'left leg': 'LL',
  rl: 'RL',
  'right leg': 'RL'
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function yearToEra(year: number): EraTag {
  if (year <= 2780) return 'Star League';
  if (year <= 3049) return 'Succession Wars';
  if (year <= 3061) return 'Clan Invasion';
  if (year <= 3067) return 'Civil War';
  if (year <= 3085) return 'Jihad';
  if (year <= 3150) return 'Dark Age';
  return 'ilClan';
}

function parseEra(raw: string): { year: number; era: EraTag } {
  const num = parseInt(raw, 10);
  if (!Number.isNaN(num) && num >= 2000) {
    return { year: num, era: yearToEra(num) };
  }
  const lower = raw.toLowerCase();
  if (lower.includes('star league')) return { year: 2750, era: 'Star League' };
  if (lower.includes('succession')) return { year: 3025, era: 'Succession Wars' };
  if (lower.includes('clan invasion')) return { year: 3050, era: 'Clan Invasion' };
  if (lower.includes('civil war')) return { year: 3062, era: 'Civil War' };
  if (lower.includes('jihad')) return { year: 3070, era: 'Jihad' };
  if (lower.includes('dark age')) return { year: 3130, era: 'Dark Age' };
  if (lower.includes('ilclan')) return { year: 3151, era: 'ilClan' };
  return { year: 3025, era: 'Succession Wars' };
}

function parseTechBase(raw: string): TechBase {
  const lower = raw.toLowerCase();
  if (lower.includes('mixed')) return 'Mixed';
  if (lower.includes('clan')) return 'Clan';
  return 'Inner Sphere';
}

function parseRulesLevel(raw: string): RulesLevel {
  const trimmed = raw.trim().toLowerCase();
  if (trimmed === '1' || trimmed.includes('intro')) return 'Introductory';
  if (trimmed === '2' || trimmed.includes('standard')) return 'Standard';
  if (trimmed === '3' || trimmed.includes('advanced')) return 'Advanced';
  if (trimmed === '4' || trimmed === '5' || trimmed.includes('exp')) return 'Experimental';
  return 'Standard';
}

function parseConfig(raw: string): ChassisConfig {
  const lower = raw.toLowerCase();
  const isOmni = lower.includes('omni');
  const isQuad = lower.includes('quad');
  if (isQuad && isOmni) return 'Quad Omnimech';
  if (isQuad) return 'Quad';
  if (isOmni) return 'Biped Omnimech';
  return 'Biped';
}

function parseEngine(raw: string, tonnage: number): { rating: number; type: EngineType } {
  const ratingMatch = raw.match(/(\d+)/);
  const rating = ratingMatch ? parseInt(ratingMatch[1], 10) : tonnage * 4;
  const lower = raw.toLowerCase();
  let type: EngineType = 'Standard';
  if (lower.includes('xxl')) type = 'XXL';
  else if (lower.includes('xl')) type = 'XL';
  else if (lower.includes('light')) type = 'Light';
  else if (lower.includes('compact')) type = 'Compact';
  return { rating, type };
}

function parseStructureType(raw: string): StructureType {
  const lower = raw.toLowerCase();
  if (lower.includes('endo')) return 'Endo Steel';
  if (lower.includes('composite')) return 'Composite';
  if (lower.includes('reinforced')) return 'Reinforced';
  return 'Standard';
}

function parseArmorType(raw: string): ArmorType {
  const lower = raw.toLowerCase();
  if (lower.includes('light ferro')) return 'Light Ferro-Fibrous';
  if (lower.includes('heavy ferro')) return 'Heavy Ferro-Fibrous';
  if (lower.includes('ferro')) return 'Ferro-Fibrous';
  if (lower.includes('stealth')) return 'Stealth';
  if (lower.includes('reactive')) return 'Reactive';
  if (lower.includes('reflective')) return 'Reflective';
  return 'Standard';
}

function parseHeatSinks(raw: string): { count: number; type: HeatSinkType } {
  const numMatch = raw.match(/(\d+)/);
  const count = numMatch ? parseInt(numMatch[1], 10) : 10;
  const type: HeatSinkType = /double/i.test(raw) ? 'Double' : 'Single';
  return { count, type };
}

function classifyCritSlot(
  rawName: string,
  techBase: TechBase
): { kind: CritSlotEntry['kind']; crittable: boolean } {
  const trimmed = rawName.trim();
  const lower = trimmed.toLowerCase();

  if (!trimmed || lower === '-empty-' || lower === 'empty') {
    return { kind: 'empty', crittable: false };
  }

  if (
    lower.includes('endo steel') ||
    lower.includes('endo-steel') ||
    lower.includes('ferro-fibrous') ||
    lower.includes('ferro fibrous') ||
    lower.includes('stealth armor') ||
    lower.includes('reactive armor') ||
    lower.includes('reflective armor') ||
    lower.includes('roll again')
  ) {
    return { kind: 'structure_armor', crittable: false };
  }

  if (
    lower.includes('life support') ||
    lower.includes('sensors') ||
    lower.includes('cockpit') ||
    lower.includes('engine') ||
    lower.includes('gyro')
  ) {
    return { kind: 'system', crittable: true };
  }

  if (
    lower === 'shoulder' ||
    lower === 'hip' ||
    lower.includes('actuator')
  ) {
    return { kind: 'actuator', crittable: true };
  }

  if (lower.includes('ammo')) {
    return { kind: 'ammo', crittable: true };
  }

  if (lower.includes('heat sink') || lower.includes('heatsink')) {
    return { kind: 'heatsink', crittable: true };
  }

  if (lower.includes('jump jet') || lower.includes('jumpjet')) {
    return { kind: 'jumpjet', crittable: true };
  }

  if (
    lower.includes('case') ||
    lower.includes('ecm') ||
    lower.includes('beagle') ||
    lower.includes('active probe') ||
    lower.includes('masc') ||
    lower.includes('c3') ||
    lower.includes('targeting comp') ||
    lower.includes('artemis') ||
    lower.includes('supercharger') ||
    lower.includes('tsm')
  ) {
    return { kind: 'equipment', crittable: true };
  }

  const cleanedWeaponName = trimmed.replace(/\s*\(R\)\s*/i, '').trim();
  const def = findWeaponDef(cleanedWeaponName, techBase);
  if (def) {
    if (def.category === 'Equipment') {
      return { kind: 'equipment', crittable: true };
    }
    return { kind: 'weapon', crittable: true };
  }

  // Heuristic fallback for weapons not matched by name
  if (
    /(laser|ppc|ac\/|autocannon|gauss|lrm|srm|mg|machine gun|flamer|hatchet|sword|plasma|rail|rotary|rac|mrm|atm|hgr|lb\s*\d|uac)/i.test(
      lower
    )
  ) {
    return { kind: 'weapon', crittable: true };
  }

  return { kind: 'equipment', crittable: true };
}

function getStructureForTonnage(tonnage: number): Record<HitLocation, number> {
  const clamped = Math.max(20, Math.min(100, Math.round(tonnage / 5) * 5));
  const row = INTERNAL_STRUCTURE_TABLE[clamped] || INTERNAL_STRUCTURE_TABLE[50];
  return { ...row };
}

/**
 * Parses a MegaMekLab `.mtf` text file into a full `MechRecord`.
 */
export function parseMtf(text: string): MechRecord {
  const rawLines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

  let chassis = '';
  let model = '';
  let config: ChassisConfig = 'Biped';
  let techBase: TechBase = 'Inner Sphere';
  let era: EraTag = 'Succession Wars';
  let year = 3025;
  let rulesLevel: RulesLevel = 'Standard';
  let role: string | undefined;
  let tonnage = 50;
  let engineRating = 200;
  let engineType: EngineType = 'Standard';
  let structureType: StructureType = 'Standard';
  let armorType: ArmorType = 'Standard';
  let heatSinksCount = 10;
  let heatSinkType: HeatSinkType = 'Single';
  let walkMP = 4;
  let jumpMP = 0;

  const armor: Record<ArmorZone, number> = {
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

  const rawWeaponEntries: Array<{
    count: number;
    rawName: string;
    location: HitLocation;
    rear: boolean;
  }> = [];

  const rawCritLines: Record<HitLocation, string[]> = {
    LA: [],
    RA: [],
    LT: [],
    RT: [],
    CT: [],
    HD: [],
    LL: [],
    RL: []
  };

  let i = 0;
  let versionSeen = false;
  let currentCritLoc: HitLocation | null = null;

  while (i < rawLines.length) {
    const line = rawLines[i].trim();
    i += 1;

    if (!line) {
      currentCritLoc = null;
      continue;
    }

    // Classic MTF header: Version:1.0 followed by Chassis line and Model line
    if (/^version\s*:/i.test(line)) {
      versionSeen = true;
      // Check if next non-empty lines are plain Chassis and Model (without colons)
      let lookahead = i;
      while (lookahead < rawLines.length && !rawLines[lookahead].trim()) {
        lookahead += 1;
      }
      if (lookahead < rawLines.length && !rawLines[lookahead].includes(':')) {
        chassis = rawLines[lookahead].trim();
        i = lookahead + 1;
        if (i < rawLines.length && rawLines[i].trim() && !rawLines[i].includes(':')) {
          model = rawLines[i].trim();
          i += 1;
        }
      }
      continue;
    }

    // Check if line starts a critical slot section (e.g. "Left Arm:")
    const lowerNoColon = line.replace(/:$/, '').trim().toLowerCase();
    if (line.endsWith(':') && MTF_LOCATION_HEADERS[lowerNoColon]) {
      currentCritLoc = MTF_LOCATION_HEADERS[lowerNoColon];
      continue;
    }

    // Inside a critical slot section
    if (currentCritLoc) {
      const maxSlots =
        currentCritLoc === 'HD' || currentCritLoc === 'LL' || currentCritLoc === 'RL' ? 6 : 12;
      if (rawCritLines[currentCritLoc].length < maxSlots) {
        rawCritLines[currentCritLoc].push(line);
        continue;
      } else {
        currentCritLoc = null;
      }
    }

    // Parse Key:Value lines
    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) {
      // Fallback: if version wasn't seen and chassis is empty, treat first plain lines as chassis/model
      if (!versionSeen && !chassis) {
        chassis = line;
      } else if (!versionSeen && !model) {
        model = line;
      }
      continue;
    }

    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();

    if (key === 'chassis') {
      chassis = value;
    } else if (key === 'model') {
      model = value;
    } else if (key === 'config') {
      config = parseConfig(value);
    } else if (key === 'techbase') {
      techBase = parseTechBase(value);
    } else if (key === 'era') {
      const parsed = parseEra(value);
      year = parsed.year;
      era = parsed.era;
    } else if (key === 'rules level') {
      rulesLevel = parseRulesLevel(value);
    } else if (key === 'role') {
      role = value || undefined;
    } else if (key === 'mass') {
      const parsedMass = parseInt(value, 10);
      if (!Number.isNaN(parsedMass)) tonnage = parsedMass;
    } else if (key === 'engine') {
      const eng = parseEngine(value, tonnage);
      engineRating = eng.rating;
      engineType = eng.type;
    } else if (key === 'structure') {
      structureType = parseStructureType(value);
    } else if (key === 'heat sinks') {
      const hs = parseHeatSinks(value);
      heatSinksCount = hs.count;
      heatSinkType = hs.type;
    } else if (key === 'walk mp') {
      const mp = parseInt(value, 10);
      if (!Number.isNaN(mp)) walkMP = mp;
    } else if (key === 'jump mp') {
      const mp = parseInt(value, 10);
      if (!Number.isNaN(mp)) jumpMP = mp;
    } else if (key === 'armor') {
      armorType = parseArmorType(value);
    } else if (ARMOR_KEY_TO_ZONE[key]) {
      const val = parseInt(value, 10);
      if (!Number.isNaN(val)) {
        armor[ARMOR_KEY_TO_ZONE[key]] = val;
      }
    } else if (key === 'weapons') {
      const weaponLinesCount = parseInt(value, 10) || 0;
      let readCount = 0;
      while (i < rawLines.length && readCount < weaponLinesCount) {
        const wLine = rawLines[i].trim();
        if (!wLine) {
          i += 1;
          break;
        }
        // Stop early if we hit a section header
        const nextColon = wLine.indexOf(':');
        if (nextColon > 0 && MTF_LOCATION_HEADERS[wLine.slice(0, nextColon).trim().toLowerCase()]) {
          break;
        }
        i += 1;
        readCount += 1;

        const parts = wLine.split(',');
        const leftPart = (parts[0] || '').trim();
        const locPart = (parts[1] || 'CT').trim();

        const rear = /\(R\)/i.test(wLine);
        const countMatch = leftPart.match(/^(\d+)\s+(.+)$/);
        const count = countMatch ? parseInt(countMatch[1], 10) : 1;
        const rawName = (countMatch ? countMatch[2] : leftPart)
          .replace(/\s*\(R\)\s*/gi, '')
          .trim();

        const cleanedLoc = locPart.replace(/\s*\(R\)\s*/gi, '').trim().toLowerCase();
        const location: HitLocation = LOCATION_NAME_TO_HIT_LOC[cleanedLoc] || 'CT';

        rawWeaponEntries.push({ count, rawName, location, rear });
      }
    }
  }

  // Build weapons list from Weapons: block
  const weapons: MechWeaponMount[] = [];
  let weaponIdx = 0;

  for (const entry of rawWeaponEntries) {
    const def = findWeaponDef(entry.rawName, techBase);
    for (let c = 0; c < entry.count; c += 1) {
      weaponIdx += 1;
      const mount: MechWeaponMount = {
        id: `w-${weaponIdx}`,
        name: def ? def.name : entry.rawName,
        weaponDefId: def?.id,
        location: entry.location,
        rear: entry.rear || undefined,
        oneShot: /\bOS\b|\(OS\)|One-?Shot/i.test(entry.rawName) || undefined,
        heat: def ? def.heat : 0,
        damage: def ? def.damage : 0,
        damageText: def?.damageText,
        minRange: def ? def.minRange : 0,
        shortRange: def ? def.shortRange : 3,
        mediumRange: def ? def.mediumRange : 6,
        longRange: def ? def.longRange : 9,
        ammoType: def?.ammoPerTon ? def.name : undefined
      };
      weapons.push(mount);
    }
  }

  // Build criticals, ammoBins, hasCase, and link multi-slot groups
  const criticals: Record<HitLocation, CritSlotEntry[]> = {
    HD: [],
    CT: [],
    LT: [],
    RT: [],
    LA: [],
    RA: [],
    LL: [],
    RL: []
  };
  const ammoBins: AmmoBin[] = [];
  const hasCase: Partial<Record<HitLocation, boolean>> = {};

  // Track which weapons in a location have already been linked to crit slots
  const linkedWeaponIds = new Set<string>();
  let ammoIdx = 0;
  let groupCounter = 0;

  for (const loc of ALL_HIT_LOCATIONS) {
    const maxSlots = loc === 'HD' || loc === 'LL' || loc === 'RL' ? 6 : 12;
    const lines = rawCritLines[loc];
    const entries: CritSlotEntry[] = [];

    for (let slotIndex = 0; slotIndex < maxSlots; slotIndex += 1) {
      const rawName = lines[slotIndex] ? lines[slotIndex].trim() : '-Empty-';
      const { kind, crittable } = classifyCritSlot(rawName, techBase);

      if (kind === 'equipment' && /\bcase\b|iscase|clcase/i.test(rawName)) {
        hasCase[loc] = true;
      }

      const entry: CritSlotEntry = {
        slotIndex,
        name: rawName,
        kind,
        crittable
      };

      if (kind === 'ammo') {
        ammoIdx += 1;
        const binId = `ammo-${ammoIdx}`;
        const shotsMax = getAmmoShotsPerTon(rawName);
        const explosive = !/gauss/i.test(rawName);
        ammoBins.push({
          id: binId,
          ammoType: rawName,
          location: loc,
          slotIndex,
          shotsMax,
          explosive
        });
        entry.ammoBinId = binId;
      }

      entries.push(entry);
    }

    // Group consecutive multi-slot items (weapons and Double Heat Sinks) and link weaponMountId
    let s = 0;
    while (s < entries.length) {
      const cur = entries[s];
      if (cur.kind === 'weapon') {
        const cleaned = cur.name.replace(/\s*\(R\)\s*/i, '').trim();
        const def = findWeaponDef(cleaned, techBase);
        const expectedSlots = def?.slots ?? 1;

        // Match an unlinked weapon mount in this location
        const matchedMount = weapons.find(
          (w) =>
            !linkedWeaponIds.has(w.id) &&
            w.location === loc &&
            ((def && w.weaponDefId === def.id) ||
              w.name.toLowerCase() === cleaned.toLowerCase() ||
              w.name.toLowerCase() === (def?.name.toLowerCase() ?? ''))
        );

        let span = 1;
        while (
          span < expectedSlots &&
          s + span < entries.length &&
          entries[s + span].name.toLowerCase() === cur.name.toLowerCase()
        ) {
          span += 1;
        }

        groupCounter += 1;
        const gid = `grp-${groupCounter}`;
        if (matchedMount) {
          linkedWeaponIds.add(matchedMount.id);
        }

        for (let k = 0; k < span; k += 1) {
          if (span > 1) entries[s + k].groupId = gid;
          if (matchedMount) entries[s + k].weaponMountId = matchedMount.id;
        }
        s += span;
      } else if (cur.kind === 'heatsink' && /double/i.test(cur.name)) {
        const expectedSlots = techBase === 'Clan' || /^cl/i.test(cur.name) ? 2 : 3;
        let span = 1;
        while (
          span < expectedSlots &&
          s + span < entries.length &&
          entries[s + span].name.toLowerCase() === cur.name.toLowerCase()
        ) {
          span += 1;
        }
        if (span > 1) {
          groupCounter += 1;
          const gid = `grp-${groupCounter}`;
          for (let k = 0; k < span; k += 1) {
            entries[s + k].groupId = gid;
          }
        }
        s += span;
      } else {
        s += 1;
      }
    }

    criticals[loc] = entries;
  }

  // If Weapons: block was omitted in MTF, derive weapons from criticals
  if (weapons.length === 0) {
    const seenGroups = new Set<string>();
    for (const loc of ALL_HIT_LOCATIONS) {
      for (const slot of criticals[loc]) {
        if (slot.kind !== 'weapon') continue;
        if (slot.groupId) {
          if (seenGroups.has(slot.groupId)) continue;
          seenGroups.add(slot.groupId);
        }
        const rear = /\(R\)/i.test(slot.name);
        const cleaned = slot.name.replace(/\s*\(R\)\s*/i, '').trim();
        const def = findWeaponDef(cleaned, techBase);
        weaponIdx += 1;
        const mountId = `w-${weaponIdx}`;
        weapons.push({
          id: mountId,
          name: def ? def.name : cleaned,
          weaponDefId: def?.id,
          location: loc,
          rear: rear || undefined,
          heat: def ? def.heat : 0,
          damage: def ? def.damage : 0,
          damageText: def?.damageText,
          minRange: def ? def.minRange : 0,
          shortRange: def ? def.shortRange : 3,
          mediumRange: def ? def.mediumRange : 6,
          longRange: def ? def.longRange : 9,
          ammoType: def?.ammoPerTon ? def.name : undefined
        });
        slot.weaponMountId = mountId;
      }
    }
  }

  const finalChassis = chassis || 'Unknown';
  const finalModel = model || 'Custom';
  const fullName = `${finalChassis} ${finalModel}`.trim();
  const runMP = Math.ceil(walkMP * 1.5);
  const heatDissipation = heatSinksCount * (heatSinkType === 'Double' ? 2 : 1);
  const structure = getStructureForTonnage(tonnage);

  const mech: MechRecord = {
    id: slugify(fullName) || 'imported-mech',
    chassis: finalChassis,
    model: finalModel,
    fullName,
    source: 'mtf-import',
    tonnage,
    weightClass: getWeightClass(tonnage),
    config,
    techBase,
    rulesLevel,
    era,
    year,
    role,
    bv2: 0,
    engineRating,
    engineType,
    walkMP,
    runMP,
    jumpMP,
    structureType,
    armorType,
    heatSinksCount,
    heatSinkType,
    heatDissipation,
    hasCase: Object.keys(hasCase).length > 0 ? hasCase : undefined,
    armor,
    structure,
    weapons,
    ammoBins,
    criticals
  };

  mech.bv2 = calculateMechBv2(mech).total;
  return mech;
}

function rulesLevelToNumber(level: RulesLevel): number {
  switch (level) {
    case 'Introductory':
      return 1;
    case 'Standard':
      return 2;
    case 'Advanced':
      return 3;
    case 'Experimental':
      return 4;
  }
}

const HIT_LOC_TO_MTF_NAME: Record<HitLocation, string> = {
  LA: 'Left Arm',
  RA: 'Right Arm',
  LT: 'Left Torso',
  RT: 'Right Torso',
  CT: 'Center Torso',
  HD: 'Head',
  LL: 'Left Leg',
  RL: 'Right Leg'
};

/**
 * Exports a `MechRecord` to MegaMekLab `.mtf` format.
 */
export function exportMtf(mech: MechRecord): string {
  const lines: string[] = [];
  lines.push('Version:1.0');
  lines.push(mech.chassis);
  lines.push(mech.model);
  lines.push('');
  lines.push(`Config:${mech.config}`);
  lines.push(`TechBase:${mech.techBase}`);
  lines.push(`Era:${mech.year}`);
  lines.push(`Rules Level:${rulesLevelToNumber(mech.rulesLevel)}`);
  if (mech.role) {
    lines.push(`Role:${mech.role}`);
  }
  lines.push('');
  lines.push(`Mass:${mech.tonnage}`);
  const engineLabel =
    mech.engineType === 'Standard'
      ? `${mech.engineRating} Fusion Engine`
      : `${mech.engineRating} ${mech.engineType} Engine`;
  lines.push(`Engine:${engineLabel}`);
  lines.push(`Structure:${mech.structureType}`);
  lines.push('Myomer:Standard');
  lines.push('');
  lines.push(`Heat Sinks:${mech.heatSinksCount} ${mech.heatSinkType}`);
  lines.push(`Walk MP:${mech.walkMP}`);
  lines.push(`Jump MP:${mech.jumpMP}`);
  lines.push('');
  lines.push(`Armor:${mech.armorType}`);
  lines.push(`LA armor:${mech.armor.LA}`);
  lines.push(`RA armor:${mech.armor.RA}`);
  lines.push(`LT armor:${mech.armor.LT}`);
  lines.push(`RT armor:${mech.armor.RT}`);
  lines.push(`CT armor:${mech.armor.CT}`);
  lines.push(`HD armor:${mech.armor.HD}`);
  lines.push(`LL armor:${mech.armor.LL}`);
  lines.push(`RL armor:${mech.armor.RL}`);
  lines.push(`RTL armor:${mech.armor.LTR}`);
  lines.push(`RTR armor:${mech.armor.RTR}`);
  lines.push(`RTC armor:${mech.armor.CTR}`);
  lines.push('');

  // Weapons block
  lines.push(`Weapons:${mech.weapons.length}`);
  for (const w of mech.weapons) {
    const rearSuffix = w.rear ? ' (R)' : '';
    lines.push(`1 ${w.name}, ${HIT_LOC_TO_MTF_NAME[w.location]}${rearSuffix}`);
  }
  lines.push('');

  // Critical slots blocks
  for (const { loc, header, slots } of MTF_EXPORT_LOCATION_ORDER) {
    lines.push(`${header}:`);
    const critList = mech.criticals[loc] || [];
    for (let idx = 0; idx < slots; idx += 1) {
      const entry = critList[idx];
      lines.push(entry ? entry.name : '-Empty-');
    }
    lines.push('');
  }

  return lines.join('\n').trimEnd() + '\n';
}
