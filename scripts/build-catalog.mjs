#!/usr/bin/env node
/**
 * BattleTech Catalog Builder (`scripts/build-catalog.mjs`)
 *
 * 1. Clones `https://github.com/MegaMek/mm-data.git` via sparse-checkout into `.mm-data-cache`
 *    if not already cached.
 * 2. Parses all valid 20–100t Biped & Quad BattleMech `.mtf` files into:
 *    - `public/data/catalog-index.json` (`MechCatalogSummary[]`)
 *    - `public/data/mechs-full.json` (`Record<string, MechRecord>`)
 *    - `public/data/chunks/<a..z|other>.json` (fast mobile letter chunks for `catalogService.ts`)
 * 3. Computes official TechManual Base BV2 for every BattleMech.
 * 4. Includes a curated 85+ BattleMech fallback generator if offline without `.mm-data-cache`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const MM_CACHE_DIR = path.join(ROOT_DIR, '.mm-data-cache');
const MM_MEKS_DIR = path.join(MM_CACHE_DIR, 'data', 'mekfiles', 'meks');
const OUT_DIR = path.join(ROOT_DIR, 'public', 'data');
const CHUNKS_DIR = path.join(OUT_DIR, 'chunks');

// ============================================================================
// INTERNAL STRUCTURE & CONSTANTS
// ============================================================================

const ALL_HIT_LOCATIONS = ['HD', 'CT', 'LT', 'RT', 'LA', 'RA', 'LL', 'RL'];
const ALL_ARMOR_ZONES = ['HD', 'CT', 'CTR', 'LT', 'LTR', 'RT', 'RTR', 'LA', 'RA', 'LL', 'RL'];

const INTERNAL_STRUCTURE_TABLE = {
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

function getWeightClass(tonnage) {
  if (tonnage <= 35) return 'Light';
  if (tonnage <= 55) return 'Medium';
  if (tonnage <= 75) return 'Heavy';
  return 'Assault';
}

function getStructureForTonnage(tonnage) {
  const clamped = Math.max(20, Math.min(100, Math.round(tonnage / 5) * 5));
  return { ...(INTERNAL_STRUCTURE_TABLE[clamped] || INTERNAL_STRUCTURE_TABLE[50]) };
}

// ============================================================================
// LOAD WEAPON DEFINITIONS DIRECTLY FROM src/data/weapons.ts
// ============================================================================

function loadWeaponsModuleSource() {
  const weaponsTsPath = path.join(ROOT_DIR, 'src', 'data', 'weapons.ts');
  const tsText = fs.readFileSync(weaponsTsPath, 'utf8');
  const match = tsText.match(/export const WEAPON_DEFS:\s*WeaponDef\[\]\s*=\s*(\[[\s\S]*?\n\]);/);
  if (!match) {
    throw new Error('Could not extract WEAPON_DEFS array from src/data/weapons.ts');
  }
  // Safe evaluation of the pure object literal array
  const fn = new Function(`return (${match[1]});`);
  return fn();
}

const WEAPON_DEFS = loadWeaponsModuleSource();

function normalizeKey(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/\((?:omnipod|r|rear|os)\)/gi, '')
    .replace(/\[(?:os)\]/gi, '')
    .replace(/^\d+\s+/, '')
    .replace(/[^a-z0-9]/g, '');
}

function stripTechPrefix(key) {
  if (key.startsWith('innersphere')) return key.slice(11);
  if (key.startsWith('clan')) return key.slice(4);
  if (key.startsWith('is') && key.length > 4) return key.slice(2);
  if (key.startsWith('cl') && key.length > 4) return key.slice(2);
  return key;
}

const NON_WEAPON_PATTERNS = [
  /^empty$/,
  /^rollagain$/,
  /heatsink/,
  /jumpjet/,
  /fusionengine/,
  /xlengine/,
  /xxlengine/,
  /lightengine/,
  /compactengine/,
  /^engine$/,
  /gyro/,
  /cockpit/,
  /sensors/,
  /lifesupport/,
  /shoulder/,
  /upperarmactuator/,
  /lowerarmactuator/,
  /handactuator/,
  /^hip$/,
  /upperlegactuator/,
  /lowerlegactuator/,
  /footactuator/,
  /endosteel/,
  /endocomposite/,
  /reinforced/,
  /ferrofibrous/,
  /ferrolamellor/,
  /stealth/,
  /reactive/,
  /reflective/,
  /^(?:is|cl|clan)?case(?:ii)?$/,
  /artemis/,
  /apollofcs/,
  /targetingcomputer/,
  /masc/,
  /supercharger/,
  /triplestrengthmyomer/,
  /^tsm$/,
  /coolantpod/,
  /searchlight/,
  /ammo/
];

const isWeaponMap = new Map();
const clanWeaponMap = new Map();
const anyWeaponMap = new Map();

function registerWeaponKey(key, def) {
  if (!key) return;
  if (def.techBase === 'Inner Sphere') {
    if (!isWeaponMap.has(key)) isWeaponMap.set(key, def);
  } else {
    if (!clanWeaponMap.has(key)) clanWeaponMap.set(key, def);
  }
  if (!anyWeaponMap.has(key)) anyWeaponMap.set(key, def);
}

for (const def of WEAPON_DEFS) {
  const keys = [def.id, def.name, ...(def.aliases || [])];
  for (const raw of keys) {
    const norm = normalizeKey(raw);
    registerWeaponKey(norm, def);
    registerWeaponKey(stripTechPrefix(norm), def);
  }
}

const byId = new Map(WEAPON_DEFS.map((d) => [d.id, d]));
for (const [alias, isId, clId] of [
  ['lbxac2', 'is-lb-2-x-ac', 'cl-lb-2-x-ac'],
  ['lbxac5', 'is-lb-5-x-ac', 'cl-lb-5-x-ac'],
  ['lbxac10', 'is-lb-10-x-ac', 'cl-lb-10-x-ac'],
  ['lbxac20', 'is-lb-20-x-ac', 'cl-lb-20-x-ac'],
  ['lb2xac', 'is-lb-2-x-ac', 'cl-lb-2-x-ac'],
  ['lb5xac', 'is-lb-5-x-ac', 'cl-lb-5-x-ac'],
  ['lb10xac', 'is-lb-10-x-ac', 'cl-lb-10-x-ac'],
  ['lb20xac', 'is-lb-20-x-ac', 'cl-lb-20-x-ac'],
  ['uac2', 'is-ultra-ac-2', 'cl-ultra-ac-2'],
  ['uac5', 'is-ultra-ac-5', 'cl-ultra-ac-5'],
  ['uac10', 'is-ultra-ac-10', 'cl-ultra-ac-10'],
  ['uac20', 'is-ultra-ac-20', 'cl-ultra-ac-20'],
  ['rac2', 'is-rotary-ac-2', 'cl-rotary-ac-2'],
  ['rac5', 'is-rotary-ac-5', 'cl-rotary-ac-5'],
  ['ssrm2', 'is-streak-srm-2', 'cl-streak-srm-2'],
  ['ssrm4', 'is-streak-srm-4', 'cl-streak-srm-4'],
  ['ssrm6', 'is-streak-srm-6', 'cl-streak-srm-6'],
  ['gauss', 'is-gauss-rifle', 'cl-gauss-rifle'],
  ['ppc', 'is-ppc', 'cl-er-ppc'],
  ['erppc', 'is-er-ppc', 'cl-er-ppc'],
  ['ams', 'is-ams', 'cl-ams'],
  ['ecm', 'is-guardian-ecm', 'cl-ecm-suite'],
  ['ecmsuite', 'is-guardian-ecm', 'cl-ecm-suite'],
  ['activeprobe', 'is-beagle-active-probe', 'cl-active-probe'],
  ['bap', 'is-beagle-active-probe', 'cl-active-probe']
]) {
  if (byId.get(isId)) registerWeaponKey(alias, byId.get(isId));
  if (clId && byId.get(clId)) registerWeaponKey(alias, byId.get(clId));
}

function findWeaponDef(rawName, techBase) {
  if (!rawName) return undefined;
  let cleaned = String(rawName)
    .trim()
    .replace(/\((?:OMNIPOD|R|Rear)\)/gi, '')
    .replace(/^\d+\s+/, '')
    .trim();

  cleaned = cleaned
    .replace(/^(?:IS|CL)?OS[-\s]+/i, '')
    .replace(/^(IS|CL)OS(?=[A-Z])/i, '$1')
    .replace(/\s+\(OS\)$/i, '')
    .replace(/\s+\[OS\]$/i, '')
    .trim();

  const norm = normalizeKey(cleaned);
  if (!norm) return undefined;

  for (const pat of NON_WEAPON_PATTERNS) {
    if (pat.test(norm) || pat.test(stripTechPrefix(norm))) {
      return undefined;
    }
  }

  let detectedTech;
  if (/^(?:CL(?=[A-Z])|Clan\b)/i.test(cleaned)) detectedTech = 'Clan';
  else if (/^(?:IS(?=[A-Z])|Inner Sphere\b)/i.test(cleaned)) detectedTech = 'Inner Sphere';

  const effectiveTech =
    detectedTech || (techBase === 'Clan' ? 'Clan' : techBase === 'Inner Sphere' ? 'Inner Sphere' : undefined);
  const stripped = stripTechPrefix(norm);

  if (effectiveTech === 'Clan') {
    return (
      clanWeaponMap.get(norm) ||
      clanWeaponMap.get(stripped) ||
      isWeaponMap.get(norm) ||
      isWeaponMap.get(stripped)
    );
  }
  if (effectiveTech === 'Inner Sphere') {
    return (
      isWeaponMap.get(norm) ||
      isWeaponMap.get(stripped) ||
      clanWeaponMap.get(norm) ||
      clanWeaponMap.get(stripped)
    );
  }
  return anyWeaponMap.get(norm) || anyWeaponMap.get(stripped);
}

function getAmmoShotsPerTon(rawAmmoName) {
  if (!rawAmmoName) return 10;
  const s = String(rawAmmoName)
    .replace(/\((?:OMNIPOD)\)/gi, '')
    .trim()
    .toLowerCase();

  const explicitMatch = s.match(/\((\d+)\)/);
  if (explicitMatch) {
    const val = parseInt(explicitMatch[1], 10);
    if (val > 0 && val <= 400) return val;
  }

  const isHalf = /\bhalf\b|\(1\/2\)/i.test(s);
  const halve = (n) => (isHalf ? Math.max(1, Math.floor(n / 2)) : n);

  if (/heavy\s*(?:mg|machine\s*gun)|hmg/.test(s)) return halve(100);
  if (/\b(?:light\s*)?(?:mg|machine\s*gun)|lmg/.test(s)) return halve(200);
  if (/ams/.test(s)) return /\b(?:cl|clan)/.test(s) ? halve(24) : halve(12);
  if (/ap\s*gauss|apgauss/.test(s)) return halve(40);
  if (/magshot/.test(s)) return halve(50);
  if (/light\s*gauss|lightgauss/.test(s)) return halve(16);
  if (/heavy\s*gauss|heavygauss/.test(s)) return halve(4);
  if (/hag|hyper[-\s]*assault\s*gauss/.test(s)) {
    if (/40/.test(s)) return 3;
    if (/30/.test(s)) return 4;
    return 6;
  }
  if (/gauss/.test(s)) return halve(8);
  if (/plasma/.test(s)) return 10;

  const atmMatch = s.match(/atm[-\s/]*(\d+)/);
  if (atmMatch) {
    const size = parseInt(atmMatch[1], 10);
    if (size === 3) return 20;
    if (size === 6) return 10;
    if (size === 9) return 7;
    if (size === 12) return 5;
  }

  const mmlMatch = s.match(/mml[-\s/]*(\d+)/);
  if (mmlMatch) {
    const size = parseInt(mmlMatch[1], 10);
    const isSrm = /\bsrm\b/.test(s);
    if (size === 3) return isSrm ? 33 : 40;
    if (size === 5) return isSrm ? 20 : 24;
    if (size === 7) return isSrm ? 14 : 17;
    if (size === 9) return isSrm ? 11 : 13;
  }

  const mrmMatch = s.match(/mrm[-\s/]*(\d+)/);
  if (mrmMatch) {
    const size = parseInt(mrmMatch[1], 10);
    if (size === 10) return 24;
    if (size === 20) return 12;
    if (size === 30) return 8;
    if (size === 40) return 6;
  }

  const elrmMatch = s.match(/extended\s*lrm[-\s/]*(\d+)|elrm[-\s/]*(\d+)/);
  if (elrmMatch) {
    const size = parseInt(elrmMatch[1] || elrmMatch[2], 10);
    if (size === 5) return 18;
    if (size === 10) return 10;
    if (size === 15) return 6;
    if (size === 20) return 5;
  }

  const lrmMatch = s.match(/lrm[-\s/]*(\d+)/);
  if (lrmMatch) {
    const size = parseInt(lrmMatch[1], 10);
    if (size === 5) return 24;
    if (size === 10) return 12;
    if (size === 15) return 8;
    if (size === 20) return 6;
  }

  const srmMatch = s.match(/srm[-\s/]*(\d+)/);
  if (srmMatch) {
    const size = parseInt(srmMatch[1], 10);
    if (size === 2) return 50;
    if (size === 4) return 25;
    if (size === 6) return 15;
  }

  const tbMatch = s.match(/thunderbolt[-\s/]*(\d+)/);
  if (tbMatch) {
    const size = parseInt(tbMatch[1], 10);
    if (size === 5) return 12;
    if (size === 10) return 6;
    if (size === 15) return 4;
    if (size === 20) return 3;
  }

  const lbxMatch = s.match(/lb[-\s]*(\d+)[-\s]*x|lbx[-\s]*(?:ac[-\s/]*)?(\d+)/);
  if (lbxMatch) {
    const size = parseInt(lbxMatch[1] || lbxMatch[2], 10);
    if (size === 2) return 45;
    if (size === 5) return 20;
    if (size === 10) return 10;
    if (size === 20) return 5;
  }

  const acMatch = s.match(/(?:ac|lac|uac|rac|autocannon|auto\s*cannon)[-\s/]*(\d+)/);
  if (acMatch) {
    const size = parseInt(acMatch[1], 10);
    if (size === 2) return 45;
    if (size === 5) return 20;
    if (size === 10) return 10;
    if (size === 20) return 5;
  }

  if (/inarc|improved\s*narc/.test(s)) return 4;
  if (/narc/.test(s)) return 6;
  if (/arrow/.test(s)) return 5;
  if (/flamer/.test(s)) return 20;

  return 10;
}

// ============================================================================
// OFFICIAL TECHMANUAL BV2 CALCULATOR (100% PARITY WITH src/engine/bv2.ts)
// ============================================================================

function getTargetMovementModifier(mp) {
  if (mp <= 2) return 0;
  if (mp <= 4) return 1;
  if (mp <= 6) return 2;
  if (mp <= 9) return 3;
  if (mp <= 17) return 4;
  if (mp <= 24) return 5;
  return 6;
}

function getWeaponBaseBv(weapon, techBase) {
  const def =
    (weapon.weaponDefId ? findWeaponDef(weapon.weaponDefId, techBase) : undefined) ||
    findWeaponDef(weapon.name, techBase);
  if (def && def.bv > 0) return def.bv;
  const rangeFactor = Math.max(1, (weapon.longRange || 9) / 9);
  return Math.max(1, Math.round((weapon.damage || 1) * 8 * rangeFactor));
}

function getAmmoSlotBv(ammoType, techBase) {
  const cleaned = ammoType
    .replace(/\b(IS|CL|Clan)\b/gi, '')
    .replace(/\bAmmo\b/gi, '')
    .replace(/\(.*?\)/g, '')
    .trim();
  const def = findWeaponDef(cleaned, techBase) || findWeaponDef(ammoType, techBase);
  if (def && def.ammoBv !== undefined) return def.ammoBv;
  if (def && def.bv > 0) return Math.max(1, Math.round(def.bv / 8));
  return 5;
}

function calculateMechBv2Total(mech) {
  const totalArmor = ALL_ARMOR_ZONES.reduce((sum, z) => sum + (mech.armor[z] || 0), 0);
  const armorMod =
    mech.armorType === 'Reflective' || mech.armorType === 'Reactive' ? 1.5 : 1.0;
  const armorPoints = totalArmor * 2.5 * armorMod;

  const totalStructure = ALL_HIT_LOCATIONS.reduce((sum, loc) => sum + (mech.structure[loc] || 0), 0);
  let engineMod = 1.0;
  if (mech.engineType === 'XL') engineMod = mech.techBase === 'Clan' ? 0.75 : 0.5;
  else if (mech.engineType === 'Light') engineMod = 0.75;
  else if (mech.engineType === 'XXL') engineMod = 0.5;

  let structMod = 1.0;
  if (mech.structureType === 'Composite') structMod = 0.5;
  else if (mech.structureType === 'Reinforced') structMod = 2.0;

  const structurePoints = totalStructure * 1.5 * engineMod * structMod;
  const gyroPoints = mech.tonnage * 0.5;

  let defensiveEquipBv = 0;
  const seenEquipGroups = new Set();
  for (const loc of ALL_HIT_LOCATIONS) {
    for (const slot of mech.criticals[loc] || []) {
      if (slot.kind !== 'equipment') continue;
      const key = slot.groupId ? `${loc}:${slot.groupId}` : `${loc}:${slot.slotIndex}`;
      if (seenEquipGroups.has(key)) continue;
      seenEquipGroups.add(key);
      if (/ams|anti-?missile/i.test(slot.name)) defensiveEquipBv += 32;
      else if (/ecm/i.test(slot.name)) defensiveEquipBv += 61;
    }
  }

  let explosivePenalty = 0;
  const hasBuiltInCase = mech.techBase === 'Clan';

  for (const bin of mech.ammoBins) {
    if (!bin.explosive) continue;
    const isProtected =
      (hasBuiltInCase && bin.location !== 'CT' && bin.location !== 'HD') ||
      Boolean(mech.hasCase && mech.hasCase[bin.location]);
    if (!isProtected) explosivePenalty += 15;
  }

  for (const weapon of mech.weapons) {
    const def =
      (weapon.weaponDefId ? findWeaponDef(weapon.weaponDefId, mech.techBase) : undefined) ||
      findWeaponDef(weapon.name, mech.techBase);
    const isExplosive = Boolean(def && def.explosive) || /gauss/i.test(weapon.name);
    if (isExplosive) {
      const isProtected =
        (hasBuiltInCase && weapon.location !== 'CT' && weapon.location !== 'HD') ||
        Boolean(mech.hasCase && mech.hasCase[weapon.location]);
      if (!isProtected) explosivePenalty += 15;
    }
  }

  const baseDefensive = Math.max(
    1,
    armorPoints + structurePoints + gyroPoints + defensiveEquipBv - explosivePenalty
  );

  const runTmm = getTargetMovementModifier(mech.runMP);
  const jumpTmm = mech.jumpMP > 0 ? getTargetMovementModifier(mech.jumpMP) + 1 : 0;
  const maxTmm = Math.max(runTmm, jumpTmm);
  const defensiveMoveFactor = Number((1 + maxTmm * 0.1).toFixed(2));
  const defensive = baseDefensive * defensiveMoveFactor;

  // Offensive Battle Rating
  const heatEfficiency = mech.heatDissipation + 6;
  const scoredWeapons = mech.weapons.map((w) => {
    let bv = getWeaponBaseBv(w, mech.techBase);
    if (w.oneShot) bv *= 0.2;
    return { weapon: w, baseBv: bv, heat: Math.max(0, w.heat || 0), rear: Boolean(w.rear) };
  });

  const frontTotalBv = scoredWeapons.filter((w) => !w.rear).reduce((s, w) => s + w.baseBv, 0);
  const rearTotalBv = scoredWeapons.filter((w) => w.rear).reduce((s, w) => s + w.baseBv, 0);
  const halveRear = rearTotalBv <= frontTotalBv;

  const arcAdjustedWeapons = scoredWeapons.map((w) => {
    const arcMult = w.rear ? (halveRear ? 0.5 : 1.0) : halveRear ? 1.0 : 0.5;
    return { ...w, effectiveBv: w.baseBv * arcMult };
  });

  const zeroHeatWeapons = arcAdjustedWeapons.filter((w) => w.heat === 0);
  const heatWeapons = arcAdjustedWeapons
    .filter((w) => w.heat > 0)
    .sort((a, b) => b.effectiveBv - a.effectiveBv || a.heat - b.heat);

  let weaponBvTotal = zeroHeatWeapons.reduce((s, w) => s + w.effectiveBv, 0);
  let runningHeat = 0;
  for (const w of heatWeapons) {
    if (runningHeat < heatEfficiency) {
      weaponBvTotal += w.effectiveBv;
      runningHeat += w.heat;
    } else {
      weaponBvTotal += w.effectiveBv * 0.5;
    }
  }

  const weaponBvByKey = new Map();
  for (const w of arcAdjustedWeapons) {
    const def =
      (w.weapon.weaponDefId ? findWeaponDef(w.weapon.weaponDefId, mech.techBase) : undefined) ||
      findWeaponDef(w.weapon.name, mech.techBase);
    const key = (def && def.id) || w.weapon.name.toLowerCase();
    weaponBvByKey.set(key, (weaponBvByKey.get(key) || 0) + w.effectiveBv);
  }

  const rawAmmoBvByKey = new Map();
  for (const bin of mech.ammoBins) {
    const cleaned = bin.ammoType
      .replace(/\b(IS|CL|Clan)\b/gi, '')
      .replace(/\bAmmo\b/gi, '')
      .replace(/\(.*?\)/g, '')
      .trim();
    const def = findWeaponDef(cleaned, mech.techBase) || findWeaponDef(bin.ammoType, mech.techBase);
    const key = (def && def.id) || cleaned.toLowerCase();
    rawAmmoBvByKey.set(key, (rawAmmoBvByKey.get(key) || 0) + getAmmoSlotBv(bin.ammoType, mech.techBase));
  }

  let ammoBvTotal = 0;
  for (const [key, rawBv] of rawAmmoBvByKey.entries()) {
    const cap = weaponBvByKey.get(key);
    ammoBvTotal += cap !== undefined ? Math.min(rawBv, cap) : rawBv;
  }

  const tonnageFactor = mech.tonnage * 1.0;
  const effectiveMp = mech.runMP + Math.ceil(mech.jumpMP / 2);
  const speedFactor = Math.pow(1 + (effectiveMp - 5) / 10, 1.2);
  const offensive = (weaponBvTotal + ammoBvTotal + tonnageFactor) * speedFactor;

  return Math.max(50, Math.round(defensive + offensive));
}

// ============================================================================
// MTF PARSER FOR MEGAMEK mm-data
// ============================================================================

const MTF_LOCATION_HEADERS = {
  'left arm': 'LA',
  'right arm': 'RA',
  'front left leg': 'LA',
  'front right leg': 'RA',
  'left torso': 'LT',
  'right torso': 'RT',
  'center torso': 'CT',
  'centre torso': 'CT',
  head: 'HD',
  'left leg': 'LL',
  'right leg': 'RL',
  'rear left leg': 'LL',
  'rear right leg': 'RL'
};

const ARMOR_KEY_TO_ZONE = {
  'la armor': 'LA',
  'ra armor': 'RA',
  'fll armor': 'LA',
  'frl armor': 'RA',
  'lt armor': 'LT',
  'rt armor': 'RT',
  'ct armor': 'CT',
  'hd armor': 'HD',
  'll armor': 'LL',
  'rl armor': 'RL',
  'rll armor': 'LL',
  'rrl armor': 'RL',
  'rtl armor': 'LTR',
  'ltr armor': 'LTR',
  'rtr armor': 'RTR',
  'rtc armor': 'CTR',
  'ctr armor': 'CTR'
};

const LOCATION_NAME_TO_HIT_LOC = {
  la: 'LA',
  'left arm': 'LA',
  fll: 'LA',
  'front left leg': 'LA',
  ra: 'RA',
  'right arm': 'RA',
  frl: 'RA',
  'front right leg': 'RA',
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
  rll: 'LL',
  'rear left leg': 'LL',
  rl: 'RL',
  'right leg': 'RL',
  rrl: 'RL',
  'rear right leg': 'RL'
};

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function resolveEraTag(year, techBase, rulesLevel) {
  if (techBase === 'Clan' && year <= 3061) {
    return 'Clan Invasion';
  }
  if (year <= 2785) {
    // IntroTech 3025 survivors (WHM-6R, AS7-D, MAD-3R, LCT-1V, BLR-1G, etc.) belong to Succession Wars play
    if (rulesLevel === 'Introductory' && techBase === 'Inner Sphere') {
      return 'Succession Wars';
    }
    return 'Star League';
  }
  if (year <= 3048) return 'Succession Wars';
  if (year <= 3061) return 'Clan Invasion';
  if (year <= 3067) return 'Civil War';
  if (year <= 3085) return 'Jihad';
  if (year <= 3150) return 'Dark Age';
  return 'ilClan';
}

function classifyAndFormatCritSlot(rawLine, techBase) {
  const trimmed = rawLine.replace(/\s*\(OMNIPOD\)\s*/gi, '').trim();
  const lower = trimmed.toLowerCase();

  if (!trimmed || lower === '-empty-' || lower === 'empty') {
    return { displayName: '-Empty-', kind: 'empty', crittable: false };
  }

  if (
    lower.includes('endo steel') ||
    lower.includes('endo-steel') ||
    lower.includes('endo-composite') ||
    lower.includes('composite') ||
    lower.includes('reinforced') ||
    lower.includes('ferro-fibrous') ||
    lower.includes('ferro fibrous') ||
    lower.includes('ferro-lamellor') ||
    lower.includes('stealth') ||
    lower.includes('reactive') ||
    lower.includes('reflective') ||
    lower.includes('roll again')
  ) {
    return { displayName: trimmed, kind: 'structure_armor', crittable: false };
  }

  if (
    lower.includes('life support') ||
    lower.includes('sensors') ||
    lower.includes('cockpit') ||
    lower.includes('engine') ||
    lower.includes('gyro')
  ) {
    return { displayName: trimmed, kind: 'system', crittable: true };
  }

  if (lower === 'shoulder' || lower === 'hip' || lower.includes('actuator')) {
    return { displayName: trimmed, kind: 'actuator', crittable: true };
  }

  if (lower.includes('ammo')) {
    return { displayName: trimmed, kind: 'ammo', crittable: true };
  }

  if (lower.includes('heat sink') || lower.includes('heatsink')) {
    const isDouble = /double/i.test(lower);
    return {
      displayName: isDouble ? 'Double Heat Sink' : 'Heat Sink',
      kind: 'heatsink',
      crittable: true
    };
  }

  if (lower.includes('jump jet') || lower.includes('jumpjet')) {
    const isImproved = /improved/i.test(lower);
    return {
      displayName: isImproved ? 'Improved Jump Jet' : 'Jump Jet',
      kind: 'jumpjet',
      crittable: true
    };
  }

  if (/^(?:is|cl|clan\s+)?case(?:\s*ii|ii)?$/i.test(trimmed)) {
    const isII = /ii/i.test(trimmed);
    return { displayName: isII ? 'CASE II' : 'CASE', kind: 'equipment', crittable: false };
  }

  if (
    lower.includes('artemis') ||
    lower.includes('apollo') ||
    lower.includes('targeting comp') ||
    lower.includes('masc') ||
    lower.includes('supercharger') ||
    lower.includes('triple-strength') ||
    lower === 'tsm' ||
    lower.includes('coolant pod')
  ) {
    return { displayName: trimmed, kind: 'equipment', crittable: true };
  }

  const isRear = /\(R\)/i.test(trimmed);
  const cleanedWeapon = trimmed.replace(/\s*\(R\)\s*/gi, '').trim();
  const def = findWeaponDef(cleanedWeapon, techBase);
  if (def) {
    const displayName = isRear ? `${def.name} (R)` : def.name;
    if (def.category === 'Equipment') {
      return { displayName, kind: 'equipment', crittable: true, def };
    }
    return { displayName, kind: 'weapon', crittable: true, def };
  }

  if (
    /(laser|ppc|ac\/|autocannon|gauss|lrm|srm|mg|machine gun|flamer|hatchet|sword|claw|mace|lance|flail|vibroblade|plasma|rotary|rac|mrm|mml|atm|hag|lb\s*\d|uac|thunderbolt|rocket)/i.test(
      lower
    )
  ) {
    return { displayName: trimmed, kind: 'weapon', crittable: true };
  }

  return { displayName: trimmed, kind: 'equipment', crittable: true };
}

function parseMtfFile(text, filePath = '') {
  const rawLines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

  let rawChassis = '';
  let clanName = '';
  let model = '';
  let mulId;
  let rawConfig = '';
  let techBase = 'Inner Sphere';
  let year = 3025;
  let rulesLevel = 'Standard';
  let role;
  let tonnage = 0;
  let rawEngine = '';
  let engineRating = 0;
  let engineType = 'Standard';
  let structureType = 'Standard';
  let armorType = 'Standard';
  let heatSinksCount = 10;
  let heatSinkType = 'Single';
  let walkMP = 0;
  let jumpMP = 0;
  const quirks = [];

  const armor = {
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

  const rawWeaponEntries = [];
  const rawCritLines = { LA: [], RA: [], LT: [], RT: [], CT: [], HD: [], LL: [], RL: [] };

  let i = 0;
  let versionSeen = false;
  let currentCritLoc = null;

  while (i < rawLines.length) {
    const line = rawLines[i].trim();
    i += 1;

    if (!line || line.startsWith('#')) {
      if (!line) currentCritLoc = null;
      continue;
    }

    if (/^version\s*:/i.test(line)) {
      versionSeen = true;
      let lookahead = i;
      while (lookahead < rawLines.length && !rawLines[lookahead].trim()) lookahead += 1;
      if (lookahead < rawLines.length && !rawLines[lookahead].includes(':')) {
        rawChassis = rawLines[lookahead].trim();
        i = lookahead + 1;
        if (i < rawLines.length && rawLines[i].trim() && !rawLines[i].includes(':')) {
          model = rawLines[i].trim();
          i += 1;
        }
      }
      continue;
    }

    const lowerNoColon = line.replace(/:$/, '').trim().toLowerCase();
    if (line.endsWith(':') && MTF_LOCATION_HEADERS[lowerNoColon]) {
      currentCritLoc = MTF_LOCATION_HEADERS[lowerNoColon];
      continue;
    }

    if (currentCritLoc) {
      if (rawCritLines[currentCritLoc].length < 12) {
        rawCritLines[currentCritLoc].push(line);
        continue;
      } else {
        currentCritLoc = null;
      }
    }

    const colonIdx = line.indexOf(':');
    if (colonIdx === -1) {
      if (!versionSeen && !rawChassis) rawChassis = line;
      else if (!versionSeen && !model) model = line;
      continue;
    }

    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const value = line.slice(colonIdx + 1).trim();

    if (key === 'chassis') rawChassis = value;
    else if (key === 'clanname') clanName = value;
    else if (key === 'model') model = value;
    else if (key === 'mul id') {
      const n = parseInt(value, 10);
      if (!Number.isNaN(n) && n > 0) mulId = n;
    } else if (key === 'config') rawConfig = value;
    else if (key === 'techbase') {
      const low = value.toLowerCase();
      if (low.includes('mixed')) techBase = 'Mixed';
      else if (low.includes('clan')) techBase = 'Clan';
      else techBase = 'Inner Sphere';
    } else if (key === 'era') {
      const n = parseInt(value, 10);
      if (!Number.isNaN(n) && n >= 2000 && n <= 3300) year = n;
    } else if (key === 'rules level') {
      const low = value.toLowerCase();
      if (low === '1' || low.includes('intro')) rulesLevel = 'Introductory';
      else if (low === '2' || low.includes('standard') || low.includes('tournament')) rulesLevel = 'Standard';
      else if (low === '3' || low.includes('advanced')) rulesLevel = 'Advanced';
      else rulesLevel = 'Experimental';
    } else if (key === 'role') {
      if (value && value.toLowerCase() !== 'none') role = value;
    } else if (key === 'quirk') {
      if (value) quirks.push(value);
    } else if (key === 'mass') {
      const n = parseInt(value, 10);
      if (!Number.isNaN(n)) tonnage = n;
    } else if (key === 'engine') {
      rawEngine = value;
      const m = value.match(/(\d+)/);
      if (m) engineRating = parseInt(m[1], 10);
      const low = value.toLowerCase();
      if (low.includes('xxl')) engineType = 'XXL';
      else if (low.includes('xl')) engineType = 'XL';
      else if (low.includes('light')) engineType = 'Light';
      else if (low.includes('compact')) engineType = 'Compact';
      else engineType = 'Standard';
    } else if (key === 'structure') {
      const low = value.toLowerCase();
      if (low.includes('composite')) structureType = 'Composite';
      else if (low.includes('reinforced')) structureType = 'Reinforced';
      else if (low.includes('endo')) structureType = 'Endo Steel';
      else structureType = 'Standard';
    } else if (key === 'heat sinks') {
      const m = value.match(/(\d+)/);
      if (m) heatSinksCount = parseInt(m[1], 10);
      heatSinkType = /double|laser/i.test(value) ? 'Double' : 'Single';
    } else if (key === 'walk mp') {
      const n = parseInt(value, 10);
      if (!Number.isNaN(n)) walkMP = n;
    } else if (key === 'jump mp') {
      const n = parseInt(value, 10);
      if (!Number.isNaN(n)) jumpMP = n;
    } else if (key === 'armor') {
      const low = value.toLowerCase();
      if (low.includes('light ferro')) armorType = 'Light Ferro-Fibrous';
      else if (low.includes('heavy ferro')) armorType = 'Heavy Ferro-Fibrous';
      else if (low.includes('ferro')) armorType = 'Ferro-Fibrous';
      else if (low.includes('stealth')) armorType = 'Stealth';
      else if (low.includes('reactive')) armorType = 'Reactive';
      else if (low.includes('reflective')) armorType = 'Reflective';
      else armorType = 'Standard';
    } else if (ARMOR_KEY_TO_ZONE[key]) {
      const n = parseInt(value, 10);
      if (!Number.isNaN(n)) armor[ARMOR_KEY_TO_ZONE[key]] = n;
    } else if (key === 'weapons') {
      const expected = parseInt(value, 10) || 0;
      let readCount = 0;
      while (i < rawLines.length && readCount < expected) {
        const wLine = rawLines[i].trim();
        if (!wLine) {
          i += 1;
          break;
        }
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
        const location = LOCATION_NAME_TO_HIT_LOC[cleanedLoc] || 'CT';
        rawWeaponEntries.push({ count, rawName, location, rear });
      }
    }
  }

  // Filter strictly to valid 20–100t Biped & Quad BattleMechs
  if (!rawChassis || tonnage < 20 || tonnage > 100) return null;

  const cfgLower = rawConfig.trim().toLowerCase();
  let config;
  if (cfgLower === 'biped') config = 'Biped';
  else if (cfgLower === 'quad') config = 'Quad';
  else if (cfgLower === 'biped omnimek' || cfgLower === 'biped omnimech') config = 'Biped Omnimech';
  else if (cfgLower === 'quad omnimek' || cfgLower === 'quad omnimech') config = 'Quad Omnimech';
  else return null; // Excludes Tripods, LAMs, QuadVees, FrankenMeks

  // Exclude Industrial/Primitive non-Fusion engines (ICE, Fuel Cell, Fission, Steam, None)
  if (/i\.?c\.?e\.?|fuel\s*cell|fission|none|primitive/i.test(rawEngine)) {
    return null;
  }

  if (walkMP <= 0) {
    walkMP = Math.max(1, Math.floor((engineRating || tonnage * 4) / tonnage));
  }
  if (engineRating <= 0) {
    engineRating = walkMP * tonnage;
  }
  const runMP = Math.ceil(walkMP * 1.5);

  // Normalize Clan chassis names so Catalyst ForcePacks (Timber Wolf, Summoner, Nova, Dire Wolf, etc.) match 100%
  let chassis = rawChassis.trim();
  let displayPrefix = chassis;
  if (clanName && (techBase === 'Clan' || /clan/i.test(filePath))) {
    const clTrim = clanName.trim();
    if (clTrim && clTrim.toLowerCase() !== chassis.toLowerCase()) {
      if (chassis.toLowerCase() === 'grendel') {
        // Catalyst ForcePack uses "Grendel" while TRO 3058 clanname is "Mongrel"
        chassis = 'Grendel';
        displayPrefix = `Grendel (${clTrim})`;
      } else {
        chassis = clTrim;
        displayPrefix = `${clTrim} (${rawChassis.trim()})`;
      }
    }
  }

  const cleanModel = model.trim();
  const fullName = cleanModel ? `${displayPrefix} ${cleanModel}` : displayPrefix;
  const era = resolveEraTag(year, techBase, rulesLevel);
  const structure = getStructureForTonnage(tonnage);
  const heatDissipation = heatSinksCount * (heatSinkType === 'Double' ? 2 : 1);

  // Build weapons
  const weapons = [];
  let weaponIdx = 0;
  for (const entry of rawWeaponEntries) {
    const def = findWeaponDef(entry.rawName, techBase);
    for (let c = 0; c < entry.count; c += 1) {
      weaponIdx += 1;
      const mount = {
        id: `w-${weaponIdx}`,
        name: def ? def.name : entry.rawName,
        location: entry.location,
        heat: def ? def.heat : 0,
        damage: def ? def.damage : 0,
        minRange: def ? def.minRange : 0,
        shortRange: def ? def.shortRange : 3,
        mediumRange: def ? def.mediumRange : 6,
        longRange: def ? def.longRange : 9
      };
      if (def && def.id) mount.weaponDefId = def.id;
      if (entry.rear) mount.rear = true;
      if (/\bOS\b|\(OS\)|One-?Shot|^Rocket Launcher/i.test(entry.rawName)) mount.oneShot = true;
      if (def && def.damageText) mount.damageText = def.damageText;
      if (def && def.ammoPerTon) mount.ammoType = def.name;
      weapons.push(mount);
    }
  }

  // Build criticals, ammoBins, hasCase, and multi-slot links
  const criticals = { HD: [], CT: [], LT: [], RT: [], LA: [], RA: [], LL: [], RL: [] };
  const ammoBins = [];
  const hasCase = {};
  const linkedWeaponIds = new Set();
  let ammoIdx = 0;
  let groupCounter = 0;

  for (const loc of ALL_HIT_LOCATIONS) {
    const maxSlots = loc === 'HD' || loc === 'LL' || loc === 'RL' ? 6 : 12;
    const lines = rawCritLines[loc];
    const entries = [];

    for (let slotIndex = 0; slotIndex < maxSlots; slotIndex += 1) {
      const rawSlot = lines[slotIndex] ? lines[slotIndex].trim() : '-Empty-';
      if (/\bcase\b|iscase|clcase/i.test(rawSlot)) {
        hasCase[loc] = true;
      }

      const { displayName, kind, crittable } = classifyAndFormatCritSlot(rawSlot, techBase);
      const entry = {
        slotIndex,
        name: displayName,
        kind,
        crittable
      };

      if (kind === 'ammo') {
        ammoIdx += 1;
        const binId = `ammo-${ammoIdx}`;
        const shotsMax = getAmmoShotsPerTon(displayName);
        const explosive = !/gauss|plasma|magshot|coolant/i.test(displayName);
        ammoBins.push({
          id: binId,
          ammoType: displayName,
          location: loc,
          slotIndex,
          shotsMax,
          explosive
        });
        entry.ammoBinId = binId;
      }

      entries.push(entry);
    }

    // Link multi-slot weapons & Double Heat Sinks
    let s = 0;
    while (s < entries.length) {
      const cur = entries[s];
      if (cur.kind === 'weapon') {
        const cleaned = cur.name.replace(/\s*\(R\)\s*/i, '').trim();
        const def = findWeaponDef(cleaned, techBase);
        const expectedSlots = (def && def.slots) || 1;

        const matchedMount = weapons.find(
          (w) =>
            !linkedWeaponIds.has(w.id) &&
            w.location === loc &&
            ((def && w.weaponDefId === def.id) ||
              w.name.toLowerCase() === cleaned.toLowerCase())
        );

        let span = 1;
        while (
          span < expectedSlots &&
          s + span < entries.length &&
          entries[s + span].name.toLowerCase() === cur.name.toLowerCase()
        ) {
          span += 1;
        }

        if (matchedMount) linkedWeaponIds.add(matchedMount.id);
        if (span > 1) {
          groupCounter += 1;
          const gid = `grp-${groupCounter}`;
          for (let k = 0; k < span; k += 1) {
            entries[s + k].groupId = gid;
            if (matchedMount) entries[s + k].weaponMountId = matchedMount.id;
          }
        } else if (matchedMount) {
          entries[s].weaponMountId = matchedMount.id;
        }
        s += span;
      } else if (cur.kind === 'heatsink' && /double/i.test(cur.name)) {
        const expectedSlots = techBase === 'Clan' ? 2 : 3;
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

  // Fallback if Weapons: block was empty
  if (weapons.length === 0) {
    const seenGroups = new Set();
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
        const mount = {
          id: mountId,
          name: def ? def.name : cleaned,
          location: loc,
          heat: def ? def.heat : 0,
          damage: def ? def.damage : 0,
          minRange: def ? def.minRange : 0,
          shortRange: def ? def.shortRange : 3,
          mediumRange: def ? def.mediumRange : 6,
          longRange: def ? def.longRange : 9
        };
        if (def && def.id) mount.weaponDefId = def.id;
        if (rear) mount.rear = true;
        if (def && def.damageText) mount.damageText = def.damageText;
        if (def && def.ammoPerTon) mount.ammoType = def.name;
        weapons.push(mount);
        slot.weaponMountId = mountId;
      }
    }
  }

  const baseId = slugify(`${chassis}-${cleanModel || 'standard'}`);
  const mech = {
    id: baseId,
    chassis,
    model: cleanModel || 'Standard',
    fullName,
    source: 'mm-data',
    ...(mulId ? { mulId } : {}),
    tonnage,
    weightClass: getWeightClass(tonnage),
    config,
    techBase,
    rulesLevel,
    era,
    year,
    ...(role ? { role } : {}),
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
    ...(Object.keys(hasCase).length > 0 ? { hasCase } : {}),
    armor,
    structure,
    weapons,
    ammoBins,
    criticals,
    ...(quirks.length > 0 ? { quirks } : {})
  };

  mech.bv2 = calculateMechBv2Total(mech);
  return mech;
}

// ============================================================================
// CURATED OFFLINE FALLBACK GENERATOR (85+ CLASSIC FORCEPACK MECHS)
// ============================================================================

const FALLBACK_SPECS = [
  ['Locust', 'LCT-1V', 20, 'Inner Sphere', 4, 8, 0, 10, 'Single', 'Standard', 'Standard', 64, [['Medium Laser', 'CT'], ['Machine Gun', 'LA'], ['Machine Gun', 'RA']], [['IS Ammo MG - Full', 'CT']]],
  ['Locust', 'LCT-1E', 20, 'Inner Sphere', 4, 8, 0, 10, 'Single', 'Standard', 'Standard', 64, [['Medium Laser', 'LA'], ['Small Laser', 'LA'], ['Medium Laser', 'RA'], ['Small Laser', 'RA']], []],
  ['Locust', 'LCT-3M', 20, 'Inner Sphere', 5, 8, 0, 10, 'Double', 'Endo Steel', 'Ferro-Fibrous', 62, [['Medium Laser', 'CT'], ['ER Small Laser', 'LA'], ['ER Small Laser', 'LA'], ['ER Small Laser', 'RA'], ['ER Small Laser', 'RA'], ['Anti-Missile System', 'LT']], [['ISAMS Ammo', 'LT']]],
  ['Wasp', 'WSP-1A', 20, 'Inner Sphere', 4, 6, 6, 10, 'Single', 'Standard', 'Standard', 48, [['Medium Laser', 'RA'], ['SRM 2', 'LL']], [['IS Ammo SRM-2', 'LT']]],
  ['Stinger', 'STG-3R', 20, 'Inner Sphere', 4, 6, 6, 10, 'Single', 'Standard', 'Standard', 48, [['Medium Laser', 'RA'], ['Machine Gun', 'LA'], ['Machine Gun', 'RA']], [['IS Ammo MG - Full', 'CT']]],
  ['Flea', 'FLE-17', 20, 'Inner Sphere', 5, 6, 0, 10, 'Double', 'Endo Steel', 'Standard', 48, [['Medium Pulse Laser', 'LA'], ['Medium Pulse Laser', 'RA'], ['Small Laser', 'CT'], ['Flamer', 'CT']], []],
  ['Mercury', 'MCY-99', 20, 'Inner Sphere', 3, 8, 0, 10, 'Single', 'Standard', 'Ferro-Fibrous', 56, [['Medium Laser', 'LA'], ['Medium Laser', 'RA'], ['Small Laser', 'LT'], ['Small Laser', 'RT']], []],
  ['Fire Moth', 'Prime', 20, 'Clan', 5, 10, 0, 10, 'Double', 'Endo Steel', 'Ferro-Fibrous', 38, [['ER Medium Laser', 'RA'], ['SRM 6', 'LT'], ['SRM 4', 'RT']], [['Clan Ammo SRM-6', 'LT'], ['Clan Ammo SRM-4', 'RT']]],
  ['Fire Moth', 'D', 20, 'Clan', 5, 10, 0, 10, 'Double', 'Endo Steel', 'Ferro-Fibrous', 38, [['ER Medium Laser', 'LA'], ['ER Medium Laser', 'LA'], ['ER Medium Laser', 'RA'], ['ER Medium Laser', 'RA'], ['ER Medium Laser', 'CT']], []],
  ['Piranha', '1', 20, 'Clan', 5, 9, 0, 10, 'Double', 'Endo Steel', 'Standard', 48, [['ER Medium Laser', 'CT'], ['ER Small Laser', 'CT'], ['Machine Gun', 'LT'], ['Machine Gun', 'LT'], ['Machine Gun', 'LT'], ['Machine Gun', 'LT'], ['Machine Gun', 'LT'], ['Machine Gun', 'LT'], ['Machine Gun', 'RT'], ['Machine Gun', 'RT'], ['Machine Gun', 'RT'], ['Machine Gun', 'RT'], ['Machine Gun', 'RT'], ['Machine Gun', 'RT']], [['Clan Machine Gun Ammo - Full', 'CT']]],
  ['Howler', '1', 20, 'Clan', 5, 6, 0, 10, 'Single', 'Endo Steel', 'Ferro-Fibrous', 57, [['LRM 5', 'LT'], ['LRM 5', 'CT'], ['LRM 5', 'RT']], [['Clan Ammo LRM-5', 'LT']]],
  ['Commando', 'COM-2D', 25, 'Inner Sphere', 4, 6, 0, 10, 'Single', 'Standard', 'Standard', 64, [['Medium Laser', 'LA'], ['SRM 6', 'CT'], ['SRM 4', 'RA']], [['IS Ammo SRM-6', 'LT'], ['IS Ammo SRM-4', 'RT']]],
  ['Mongoose', 'MON-66', 25, 'Inner Sphere', 3, 8, 0, 10, 'Single', 'Endo Steel', 'Ferro-Fibrous', 80, [['Medium Laser', 'LA'], ['Medium Laser', 'LT'], ['Medium Laser', 'RT'], ['Small Laser', 'CT'], ['Beagle Active Probe', 'HD']], []],
  ['Mist Lynx', 'Prime', 25, 'Clan', 5, 7, 6, 10, 'Double', 'Endo Steel', 'Ferro-Fibrous', 57, [['LRM 10', 'LA'], ['Streak SRM 4', 'RA'], ['Machine Gun', 'LT'], ['Machine Gun', 'RT'], ['Active Probe', 'CT']], [['Clan Ammo LRM-10', 'LA'], ['Clan Streak SRM 4 Ammo', 'RA'], ['Clan Machine Gun Ammo - Half', 'LT']]],
  ['Fire Falcon', 'Prime', 25, 'Clan', 5, 8, 0, 10, 'Double', 'Endo Steel', 'Ferro-Fibrous', 76, [['ER Medium Laser', 'LA'], ['ER Small Laser', 'LA'], ['Medium Pulse Laser', 'RA'], ['Small Pulse Laser', 'RA'], ['Streak SRM 4', 'LT']], [['Clan Streak SRM 4 Ammo', 'LT']]],
  ['Spider', 'SDR-5V', 30, 'Inner Sphere', 4, 8, 8, 10, 'Single', 'Standard', 'Standard', 56, [['Medium Laser', 'CT'], ['Medium Laser', 'CT']], []],
  ['Javelin', 'JVN-10N', 30, 'Inner Sphere', 4, 6, 6, 10, 'Single', 'Standard', 'Standard', 64, [['SRM 6', 'LT'], ['SRM 6', 'RT']], [['IS Ammo SRM-6', 'LT'], ['IS Ammo SRM-6', 'RT']]],
  ['Valkyrie', 'VLK-QA', 30, 'Inner Sphere', 4, 5, 5, 11, 'Single', 'Standard', 'Standard', 88, [['LRM 10', 'LT'], ['Medium Laser', 'RA']], [['IS Ammo LRM-10', 'LT']]],
  ['Firefly', 'FFL-4A', 30, 'Inner Sphere', 4, 5, 4, 11, 'Single', 'Standard', 'Standard', 104, [['Medium Laser', 'LT'], ['Medium Laser', 'RT'], ['Medium Laser', 'CT'], ['Small Laser', 'LA'], ['Small Laser', 'RA'], ['LRM 5', 'RT']], [['IS Ammo LRM-5', 'RT']]],
  ['Kit Fox', 'Prime', 30, 'Clan', 5, 6, 0, 10, 'Double', 'Endo Steel', 'Ferro-Fibrous', 76, [['LB 5-X AC', 'RA'], ['ER Large Laser', 'LA'], ['Small Pulse Laser', 'LA'], ['Streak SRM 4', 'LT']], [['Clan LB 5-X AC Ammo', 'RT'], ['Clan Streak SRM 4 Ammo', 'LT']]],
  ['Arctic Cheetah', 'Prime', 30, 'Clan', 5, 8, 6, 10, 'Double', 'Endo Steel', 'Ferro-Fibrous', 76, [['ER Medium Laser', 'LA'], ['ER Medium Laser', 'RA'], ['Streak SRM 6', 'LT'], ['Streak SRM 6', 'RT'], ['Flamer', 'RT'], ['Active Probe', 'CT'], ['ECM Suite', 'LT']], [['Clan Streak SRM 6 Ammo', 'LT']]],
  ['Incubus', '1', 30, 'Clan', 5, 9, 0, 10, 'Double', 'Endo Steel', 'Ferro-Fibrous', 96, [['Large Pulse Laser', 'CT'], ['ER Medium Laser', 'LA'], ['ER Medium Laser', 'RA'], ['Machine Gun', 'LT'], ['Machine Gun', 'RT']], [['Clan Machine Gun Ammo - Half', 'CT']]],
  ['Pack Hunter', '1', 30, 'Clan', 5, 7, 7, 10, 'Double', 'Endo Steel', 'Ferro-Fibrous', 86, [['ER PPC', 'RT']], []],
  ['Jenner', 'JR7-D', 35, 'Inner Sphere', 4, 7, 5, 10, 'Single', 'Standard', 'Standard', 64, [['Medium Laser', 'LA'], ['Medium Laser', 'LA'], ['Medium Laser', 'RA'], ['Medium Laser', 'RA'], ['SRM 4', 'CT']], [['IS Ammo SRM-4', 'LT']]],
  ['Panther', 'PNT-9R', 35, 'Inner Sphere', 4, 4, 4, 13, 'Single', 'Standard', 'Standard', 104, [['PPC', 'RA'], ['SRM 4', 'CT']], [['IS Ammo SRM-4', 'LT']]],
  ['Wolfhound', 'WLF-1', 35, 'Inner Sphere', 4, 6, 0, 14, 'Single', 'Standard', 'Standard', 120, [['Large Laser', 'RA'], ['Medium Laser', 'LT'], ['Medium Laser', 'CT'], ['Medium Laser', 'RT']], []],
  ['Wolfhound', 'WLF-2', 35, 'Inner Sphere', 5, 6, 0, 10, 'Double', 'Standard', 'Standard', 120, [['ER Large Laser', 'RA'], ['Medium Laser', 'LT'], ['Medium Laser', 'CT'], ['Medium Laser', 'RT'], ['Medium Laser', 'CT']], []],
  ['Firestarter', 'FS9-H', 35, 'Inner Sphere', 4, 6, 6, 10, 'Single', 'Standard', 'Standard', 88, [['Flamer', 'LA'], ['Flamer', 'RA'], ['Flamer', 'CT'], ['Medium Laser', 'LT'], ['Medium Laser', 'RT'], ['Machine Gun', 'LT'], ['Machine Gun', 'RT']], [['IS Ammo MG - Full', 'CT']]],
  ['Raven', 'RVN-3L', 35, 'Inner Sphere', 5, 6, 0, 11, 'Single', 'Standard', 'Ferro-Fibrous', 89, [['Medium Laser', 'RA'], ['Medium Laser', 'RA'], ['SRM 6', 'RT'], ['Narc', 'LA'], ['Guardian ECM Suite', 'LT'], ['Beagle Active Probe', 'LT'], ['TAG', 'CT']], [['IS Ammo SRM-6', 'RT'], ['ISNarc Pods', 'LT']]],
  ['Ostscout', 'OTT-7J', 35, 'Inner Sphere', 4, 8, 8, 10, 'Single', 'Standard', 'Standard', 56, [['Medium Laser', 'CT']], []],
  ['Spector', 'SPR-5F', 35, 'Inner Sphere', 3, 7, 7, 10, 'Double', 'Standard', 'Ferro-Fibrous', 112, [['Large Laser', 'RA'], ['Medium Laser', 'LA'], ['Medium Laser', 'LA'], ['Guardian ECM Suite', 'RT']], []],
  ['Adder', 'Prime', 35, 'Clan', 5, 6, 0, 11, 'Double', 'Endo Steel', 'Ferro-Fibrous', 115, [['ER PPC', 'LA'], ['ER PPC', 'RA'], ['Flamer', 'CT']], []],
  ['Cougar', 'Prime', 35, 'Clan', 5, 5, 0, 10, 'Double', 'Endo Steel', 'Ferro-Fibrous', 105, [['Large Pulse Laser', 'LA'], ['Large Pulse Laser', 'RA'], ['LRM 10', 'LT'], ['LRM 10', 'RT']], [['Clan Ammo LRM-10', 'LT'], ['Clan Ammo LRM-10', 'RT']]],
  ['Horned Owl', '1', 35, 'Clan', 5, 6, 6, 10, 'Double', 'Endo Steel', 'Standard', 112, [['Large Pulse Laser', 'CT'], ['Medium Pulse Laser', 'LA'], ['Medium Pulse Laser', 'RA']], []],
  ['Assassin', 'ASN-21', 40, 'Inner Sphere', 4, 7, 7, 10, 'Single', 'Standard', 'Standard', 64, [['LRM 5', 'RT'], ['SRM 2', 'LT'], ['Medium Laser', 'RA']], [['IS Ammo LRM-5', 'RT'], ['IS Ammo SRM-2', 'LT']]],
  ['Cicada', 'CDA-2A', 40, 'Inner Sphere', 4, 8, 0, 10, 'Single', 'Standard', 'Standard', 64, [['Medium Laser', 'LT'], ['Medium Laser', 'RT'], ['Small Laser', 'CT']], []],
  ['Vulcan', 'VL-2T', 40, 'Inner Sphere', 4, 6, 6, 10, 'Single', 'Standard', 'Standard', 80, [['Autocannon/2', 'RT'], ['Medium Laser', 'LT'], ['Flamer', 'LA'], ['Machine Gun', 'RA']], [['IS Ammo AC/2', 'RT'], ['IS Ammo MG - Full', 'CT']]],
  ['Whitworth', 'WTH-1', 40, 'Inner Sphere', 4, 4, 4, 10, 'Single', 'Standard', 'Standard', 128, [['LRM 10', 'LT'], ['LRM 10', 'RT'], ['Medium Laser', 'LA'], ['Medium Laser', 'RA'], ['Medium Laser', 'HD']], [['IS Ammo LRM-10', 'LT'], ['IS Ammo LRM-10', 'RT']]],
  ['Sentinel', 'STN-3L', 40, 'Inner Sphere', 3, 6, 0, 10, 'Single', 'Endo Steel', 'Ferro-Fibrous', 112, [['Ultra AC/5', 'LA'], ['Streak SRM 2', 'LT'], ['Small Laser', 'RA']], [['IS Ultra AC/5 Ammo', 'LT'], ['IS Streak SRM 2 Ammo', 'LT']]],
  ['Viper', 'Prime', 40, 'Clan', 5, 8, 8, 10, 'Double', 'Endo Steel', 'Ferro-Fibrous', 134, [['Medium Pulse Laser', 'LA'], ['Medium Pulse Laser', 'RA'], ['ER Small Laser', 'LT'], ['ER Small Laser', 'RT'], ['Anti-Missile System', 'HD'], ['SRM 4', 'CT']], [['Clan Ammo SRM-4', 'LT'], ['CLAMS Ammo', 'RT']]],
  ['Pouncer', 'Prime', 40, 'Clan', 5, 6, 5, 12, 'Double', 'Endo Steel', 'Ferro-Fibrous', 115, [['ER PPC', 'LA'], ['ER PPC', 'RA'], ['ER Small Laser', 'CT']], []],
  ['Battle Cobra', 'Prime', 40, 'Clan', 5, 6, 0, 13, 'Double', 'Endo Steel', 'Ferro-Fibrous', 134, [['Large Pulse Laser', 'LA'], ['Large Pulse Laser', 'RA'], ['ER Medium Laser', 'LA'], ['ER Medium Laser', 'RA']], []],
  ['Blackjack', 'BJ-1', 45, 'Inner Sphere', 4, 4, 4, 11, 'Single', 'Standard', 'Standard', 136, [['Autocannon/2', 'LA'], ['Autocannon/2', 'RA'], ['Medium Laser', 'LA'], ['Medium Laser', 'RA'], ['Medium Laser', 'LT'], ['Medium Laser', 'RT']], [['IS Ammo AC/2', 'CT']]],
  ['Blackjack', 'BJ-2', 45, 'Inner Sphere', 5, 4, 4, 11, 'Double', 'Standard', 'Standard', 136, [['ER Large Laser', 'LA'], ['ER Large Laser', 'RA'], ['Streak SRM 2', 'LA'], ['Streak SRM 2', 'RA'], ['Streak SRM 2', 'LT'], ['Streak SRM 2', 'RT']], [['IS Streak SRM 2 Ammo', 'CT']]],
  ['Phoenix Hawk', 'PXH-1', 45, 'Inner Sphere', 4, 6, 6, 10, 'Single', 'Standard', 'Standard', 128, [['Large Laser', 'RA'], ['Medium Laser', 'LA'], ['Medium Laser', 'RA'], ['Machine Gun', 'LA'], ['Machine Gun', 'RA']], [['IS Ammo MG - Full', 'CT']]],
  ['Vindicator', 'VND-1R', 45, 'Inner Sphere', 4, 4, 4, 16, 'Single', 'Standard', 'Standard', 144, [['PPC', 'RA'], ['LRM 5', 'LT'], ['Medium Laser', 'HD'], ['Small Laser', 'LA']], [['IS Ammo LRM-5', 'LT']]],
  ['Hatchetman', 'HCT-3F', 45, 'Inner Sphere', 4, 4, 4, 11, 'Single', 'Standard', 'Standard', 104, [['Autocannon/10', 'RT'], ['Medium Laser', 'LA'], ['Medium Laser', 'RA'], ['Hatchet', 'RA']], [['IS Ammo AC/10', 'RT'], ['IS Ammo AC/10', 'RT']]],
  ['Ice Ferret', 'Prime', 45, 'Clan', 5, 8, 0, 12, 'Double', 'Endo Steel', 'Ferro-Fibrous', 144, [['ER PPC', 'RA'], ['ER Small Laser', 'LA'], ['Streak SRM 2', 'CT']], [['Clan Streak SRM 2 Ammo', 'LT']]],
  ['Shadow Cat', 'Prime', 45, 'Clan', 5, 6, 6, 10, 'Double', 'Endo Steel', 'Ferro-Fibrous', 134, [['Gauss Rifle', 'RA'], ['ER Medium Laser', 'LA'], ['ER Medium Laser', 'LT'], ['Active Probe', 'LT']], [['Clan Gauss Ammo', 'RT'], ['Clan Gauss Ammo', 'RT']]],
  ['Grendel', 'Prime', 45, 'Clan', 5, 7, 7, 12, 'Double', 'Endo Steel', 'Ferro-Fibrous', 144, [['ER Large Laser', 'RA'], ['ER Medium Laser', 'LA'], ['ER Medium Laser', 'LT'], ['ER Medium Laser', 'HD'], ['Streak SRM 6', 'RT']], [['Clan Streak SRM 6 Ammo', 'RT']]],
  ['Hellion', 'Prime', 30, 'Clan', 5, 7, 0, 11, 'Double', 'Endo Steel', 'Ferro-Fibrous', 96, [['ER Medium Laser', 'LA'], ['ER Medium Laser', 'RA'], ['LRM 5', 'LT'], ['LRM 5', 'RT'], ['SRM 2', 'CT']], [['Clan Ammo LRM-5', 'LT'], ['Clan Ammo SRM-2', 'RT']]],
  ['Centurion', 'CN9-A', 50, 'Inner Sphere', 4, 4, 0, 10, 'Single', 'Standard', 'Standard', 136, [['Autocannon/10', 'RA'], ['LRM 10', 'LT'], ['Medium Laser', 'CT'], ['Medium Laser', 'CT']], [['IS Ammo AC/10', 'RT'], ['IS Ammo AC/10', 'RT'], ['IS Ammo LRM-10', 'LT']]],
  ['Hunchback', 'HBK-4G', 50, 'Inner Sphere', 4, 4, 0, 13, 'Single', 'Standard', 'Standard', 160, [['Autocannon/20', 'RT'], ['Medium Laser', 'LA'], ['Medium Laser', 'RA'], ['Small Laser', 'HD']], [['IS Ammo AC/20', 'LT'], ['IS Ammo AC/20', 'LT']]],
  ['Enforcer', 'ENF-4R', 50, 'Inner Sphere', 4, 4, 4, 12, 'Single', 'Standard', 'Standard', 144, [['Autocannon/10', 'RA'], ['Large Laser', 'LA'], ['Small Laser', 'LT']], [['IS Ammo AC/10', 'LT']]],
  ['Trebuchet', 'TBT-5N', 50, 'Inner Sphere', 4, 5, 0, 10, 'Single', 'Standard', 'Standard', 120, [['LRM 15', 'RA'], ['LRM 15', 'LT'], ['Medium Laser', 'LA'], ['Medium Laser', 'LA'], ['Medium Laser', 'RA']], [['IS Ammo LRM-15', 'RT'], ['IS Ammo LRM-15', 'RT']]],
  ['Crab', 'CRB-27', 50, 'Inner Sphere', 3, 5, 0, 10, 'Double', 'Endo Steel', 'Ferro-Fibrous', 160, [['Large Laser', 'LA'], ['Large Laser', 'RA'], ['Medium Laser', 'CT'], ['Small Laser', 'HD']], []],
  ['Chameleon', 'CLN-7V', 50, 'Inner Sphere', 4, 6, 6, 13, 'Single', 'Standard', 'Standard', 144, [['Large Laser', 'RA'], ['Medium Laser', 'LA'], ['Medium Laser', 'RT'], ['Small Laser', 'LT'], ['Small Laser', 'LT'], ['Machine Gun', 'CT'], ['Machine Gun', 'CT']], [['IS Ammo MG - Half', 'CT']]],
  ['Starslayer', 'STY-3C', 50, 'Inner Sphere', 5, 5, 5, 11, 'Double', 'Endo Steel', 'Standard', 168, [['Large Laser', 'RA'], ['Large Laser', 'RT'], ['Medium Laser', 'LA'], ['Medium Laser', 'LT'], ['Small Pulse Laser', 'HD'], ['SRM 4', 'CT']], [['IS Ammo SRM-4', 'LT']]],
  ['Nightsky', 'NGS-4S', 50, 'Inner Sphere', 5, 6, 6, 11, 'Double', 'Standard', 'Standard', 152, [['Large Pulse Laser', 'LA'], ['Medium Pulse Laser', 'LT'], ['Medium Pulse Laser', 'RT'], ['Small Pulse Laser', 'HD'], ['Hatchet', 'RA']], []],
  ['Nova', 'Prime', 50, 'Clan', 5, 5, 5, 18, 'Double', 'Standard', 'Standard', 160, [['ER Medium Laser', 'LA'], ['ER Medium Laser', 'LA'], ['ER Medium Laser', 'LA'], ['ER Medium Laser', 'LA'], ['ER Medium Laser', 'LA'], ['ER Medium Laser', 'LA'], ['ER Medium Laser', 'RA'], ['ER Medium Laser', 'RA'], ['ER Medium Laser', 'RA'], ['ER Medium Laser', 'RA'], ['ER Medium Laser', 'RA'], ['ER Medium Laser', 'RA']], []],
  ['Huntsman', 'Prime', 50, 'Clan', 5, 5, 5, 10, 'Double', 'Endo Steel', 'Ferro-Fibrous', 163, [['ER Large Laser', 'RA'], ['Ultra AC/2', 'LA'], ['LRM 10', 'LT'], ['Streak SRM 4', 'LT'], ['Medium Pulse Laser', 'RT'], ['Anti-Missile System', 'RT'], ['TAG', 'CT'], ['Active Probe', 'CT']], [['Clan Ultra AC/2 Ammo', 'LA'], ['Clan Ammo LRM-10', 'LT'], ['Clan Streak SRM 4 Ammo', 'LT'], ['CLAMS Ammo', 'RT']]],
  ['Conjurer', '1', 50, 'Clan', 5, 6, 6, 10, 'Double', 'Endo Steel', 'Ferro-Fibrous', 134, [['Large Pulse Laser', 'RA'], ['ER Medium Laser', 'LA'], ['ER Medium Laser', 'LA'], ['LRM 10', 'RT'], ['SRM 6', 'LT']], [['Clan Ammo LRM-10', 'RT'], ['Clan Ammo SRM-6', 'LT']]],
  ['Hunchback IIC', '1', 50, 'Clan', 5, 4, 4, 12, 'Double', 'Endo Steel', 'Standard', 96, [['Ultra AC/20', 'LT'], ['Ultra AC/20', 'RT'], ['ER Medium Laser', 'CT'], ['ER Medium Laser', 'CT']], [['Clan Ultra AC/20 Ammo', 'LT'], ['Clan Ultra AC/20 Ammo', 'RT']]],
  ['Shadow Hawk', 'SHD-2H', 55, 'Inner Sphere', 4, 5, 3, 12, 'Single', 'Standard', 'Standard', 152, [['Autocannon/5', 'LT'], ['LRM 5', 'RT'], ['SRM 2', 'HD'], ['Medium Laser', 'RA']], [['IS Ammo AC/5', 'LT'], ['IS Ammo LRM-5', 'RT'], ['IS Ammo SRM-2', 'CT']]],
  ['Wolverine', 'WVR-6R', 55, 'Inner Sphere', 4, 5, 5, 12, 'Single', 'Standard', 'Standard', 152, [['Autocannon/5', 'RA'], ['SRM 6', 'LT'], ['Medium Laser', 'HD']], [['IS Ammo AC/5', 'RT'], ['IS Ammo SRM-6', 'LT']]],
  ['Griffin', 'GRF-1N', 55, 'Inner Sphere', 4, 5, 5, 12, 'Single', 'Standard', 'Standard', 152, [['PPC', 'RA'], ['LRM 10', 'RT']], [['IS Ammo LRM-10', 'RT'], ['IS Ammo LRM-10', 'RT']]],
  ['Scorpion', 'SCP-1N', 55, 'Inner Sphere', 4, 6, 0, 10, 'Single', 'Standard', 'Standard', 112, [['PPC', 'RT'], ['SRM 6', 'RT']], [['IS Ammo SRM-6', 'LT']], 'Quad'],
  ['Bushwacker', 'BSW-X1', 55, 'Inner Sphere', 6, 5, 0, 11, 'Single', 'Standard', 'Ferro-Fibrous', 170, [['Autocannon/10', 'RA'], ['ER Large Laser', 'CT'], ['LRM 5', 'LT'], ['LRM 5', 'RT'], ['Machine Gun', 'LA'], ['Machine Gun', 'LA']], [['IS Ammo AC/10', 'RT'], ['IS Ammo AC/10', 'RT'], ['IS Ammo LRM-5', 'LT'], ['IS Ammo MG - Full', 'LT']]],
  ['Wraith', 'TR1', 55, 'Inner Sphere', 5, 7, 7, 10, 'Double', 'Endo Steel', 'Ferro-Fibrous', 161, [['Large Pulse Laser', 'RA'], ['Medium Pulse Laser', 'LA'], ['Medium Pulse Laser', 'RA']], []],
  ['Stormcrow', 'Prime', 55, 'Clan', 5, 6, 0, 12, 'Double', 'Endo Steel', 'Ferro-Fibrous', 182, [['ER Large Laser', 'LA'], ['ER Large Laser', 'RA'], ['ER Medium Laser', 'LA'], ['ER Medium Laser', 'RA'], ['ER Medium Laser', 'HD']], []],
  ['Black Lanner', 'Prime', 55, 'Clan', 5, 7, 0, 10, 'Double', 'Endo Steel', 'Ferro-Fibrous', 144, [['ER Large Laser', 'RA'], ['Medium Pulse Laser', 'LA'], ['Medium Pulse Laser', 'LA'], ['LRM 10', 'LT'], ['ECM Suite', 'HD']], [['Clan Ammo LRM-10', 'LT']]],
  ['Vapor Eagle', '1', 55, 'Clan', 5, 6, 6, 10, 'Double', 'Endo Steel', 'Ferro-Fibrous', 172, [['Large Pulse Laser', 'RA'], ['Medium Pulse Laser', 'LA'], ['Medium Pulse Laser', 'LT'], ['Medium Pulse Laser', 'RT'], ['Streak SRM 2', 'CT']], [['Clan Streak SRM 2 Ammo', 'CT']]],
  ['Rifleman', 'RFL-3N', 60, 'Inner Sphere', 4, 4, 0, 10, 'Single', 'Standard', 'Standard', 120, [['Autocannon/5', 'LA'], ['Autocannon/5', 'RA'], ['Large Laser', 'LA'], ['Large Laser', 'RA'], ['Medium Laser', 'LT'], ['Medium Laser', 'RT']], [['IS Ammo AC/5', 'CT']]],
  ['Dragon', 'DRG-1N', 60, 'Inner Sphere', 4, 5, 0, 10, 'Single', 'Standard', 'Standard', 160, [['Autocannon/5', 'RA'], ['LRM 10', 'CT'], ['Medium Laser', 'LA'], ['Medium Laser', 'LT']], [['IS Ammo AC/5', 'RT'], ['IS Ammo AC/5', 'RT'], ['IS Ammo LRM-10', 'LT'], ['IS Ammo LRM-10', 'RT']]],
  ['Quickdraw', 'QKD-4G', 60, 'Inner Sphere', 4, 5, 5, 13, 'Single', 'Standard', 'Standard', 128, [['LRM 10', 'LT'], ['SRM 4', 'CT'], ['Medium Laser', 'LA'], ['Medium Laser', 'RA'], ['Medium Laser', 'LT'], ['Medium Laser', 'RT']], [['IS Ammo LRM-10', 'RT'], ['IS Ammo SRM-4', 'RT']]],
  ['Ostsol', 'OTL-4D', 60, 'Inner Sphere', 4, 5, 0, 16, 'Single', 'Standard', 'Standard', 160, [['Large Laser', 'LT'], ['Large Laser', 'RT'], ['Medium Laser', 'LT'], ['Medium Laser', 'RT'], ['Medium Laser', 'LT'], ['Medium Laser', 'RT']], []],
  ['Ostroc', 'OSR-2C', 60, 'Inner Sphere', 4, 5, 0, 15, 'Single', 'Standard', 'Standard', 152, [['Large Laser', 'LT'], ['Large Laser', 'RT'], ['Medium Laser', 'LT'], ['Medium Laser', 'RT'], ['SRM 4', 'CT']], [['IS Ammo SRM-4', 'CT']]],
  ['Merlin', 'MLN-1A', 60, 'Inner Sphere', 4, 4, 4, 18, 'Single', 'Standard', 'Standard', 184, [['PPC', 'RA'], ['LRM 5', 'CT'], ['Medium Laser', 'LA'], ['Medium Laser', 'LT'], ['Flamer', 'RT'], ['Machine Gun', 'RT']], [['IS Ammo LRM-5', 'LT'], ['IS Ammo MG - Full', 'RT']]],
  ['Lancelot', 'LNC25-01', 60, 'Inner Sphere', 3, 6, 0, 13, 'Double', 'Standard', 'Standard', 152, [['PPC', 'CT'], ['Large Laser', 'LA'], ['Large Laser', 'RA'], ['Medium Laser', 'CT']], []],
  ['Mad Dog', 'Prime', 60, 'Clan', 5, 5, 0, 12, 'Double', 'Standard', 'Ferro-Fibrous', 163, [['LRM 20', 'LT'], ['LRM 20', 'RT'], ['Large Pulse Laser', 'LA'], ['Large Pulse Laser', 'RA'], ['Medium Pulse Laser', 'LA'], ['Medium Pulse Laser', 'RA']], [['Clan Ammo LRM-20', 'LT'], ['Clan Ammo LRM-20', 'RT']]],
  ['Catapult', 'CPLT-C1', 65, 'Inner Sphere', 4, 4, 4, 15, 'Single', 'Standard', 'Standard', 160, [['LRM 15', 'LA'], ['LRM 15', 'RA'], ['Medium Laser', 'LT'], ['Medium Laser', 'RT'], ['Medium Laser', 'CT'], ['Medium Laser', 'CT']], [['IS Ammo LRM-15', 'LT'], ['IS Ammo LRM-15', 'RT']]],
  ['Catapult', 'CPLT-K2', 65, 'Inner Sphere', 4, 4, 0, 20, 'Single', 'Standard', 'Standard', 160, [['PPC', 'LA'], ['PPC', 'RA'], ['Medium Laser', 'LT'], ['Medium Laser', 'RT'], ['Machine Gun', 'LT'], ['Machine Gun', 'RT']], [['IS Ammo MG - Full', 'CT']]],
  ['Thunderbolt', 'TDR-5S', 65, 'Inner Sphere', 4, 4, 0, 15, 'Single', 'Standard', 'Standard', 208, [['Large Laser', 'RA'], ['LRM 15', 'RT'], ['Medium Laser', 'LT'], ['Medium Laser', 'LT'], ['Medium Laser', 'LT'], ['SRM 2', 'LT'], ['Machine Gun', 'LA'], ['Machine Gun', 'LA']], [['IS Ammo LRM-15', 'RT'], ['IS Ammo LRM-15', 'RT'], ['IS Ammo SRM-2', 'CT'], ['IS Ammo MG - Full', 'CT']]],
  ['Crusader', 'CRD-3R', 65, 'Inner Sphere', 4, 4, 0, 10, 'Single', 'Standard', 'Standard', 192, [['LRM 15', 'LA'], ['LRM 15', 'RA'], ['SRM 6', 'LL'], ['SRM 6', 'RL'], ['Medium Laser', 'LA'], ['Medium Laser', 'RA'], ['Machine Gun', 'LA'], ['Machine Gun', 'RA']], [['IS Ammo LRM-15', 'LT'], ['IS Ammo LRM-15', 'RT'], ['IS Ammo SRM-6', 'CT'], ['IS Ammo MG - Full', 'CT']]],
  ['JagerMech', 'JM6-S', 65, 'Inner Sphere', 4, 4, 0, 10, 'Single', 'Standard', 'Standard', 96, [['Autocannon/5', 'LA'], ['Autocannon/5', 'RA'], ['Autocannon/2', 'LA'], ['Autocannon/2', 'RA'], ['Medium Laser', 'LT'], ['Medium Laser', 'RT']], [['IS Ammo AC/5', 'LT'], ['IS Ammo AC/5', 'RT'], ['IS Ammo AC/2', 'CT']]],
  ['Axman', 'AXM-1N', 65, 'Inner Sphere', 5, 4, 4, 10, 'Double', 'Standard', 'Ferro-Fibrous', 188, [['Autocannon/20', 'RT'], ['Large Pulse Laser', 'LA'], ['Medium Laser', 'LA'], ['Medium Laser', 'LA'], ['Medium Laser', 'LA'], ['Hatchet', 'RA']], [['IS Ammo AC/20', 'RT'], ['IS Ammo AC/20', 'RT'], ['IS Ammo AC/20', 'RT']]],
  ['Exterminator', 'EXT-4D', 65, 'Inner Sphere', 3, 6, 6, 10, 'Single', 'Endo Steel', 'Standard', 176, [['LRM 10', 'CT'], ['Medium Laser', 'LA'], ['Medium Laser', 'LA'], ['Medium Laser', 'RA'], ['Medium Laser', 'RA'], ['Small Laser', 'HD'], ['Anti-Missile System', 'LT']], [['IS Ammo LRM-10', 'LT'], ['ISAMS Ammo', 'LT']]],
  ['Hellbringer', 'Prime', 65, 'Clan', 5, 5, 0, 13, 'Double', 'Standard', 'Standard', 128, [['ER PPC', 'LA'], ['ER PPC', 'RA'], ['ER Medium Laser', 'LT'], ['ER Medium Laser', 'LT'], ['ER Medium Laser', 'LT'], ['Streak SRM 6', 'RT'], ['Machine Gun', 'LT'], ['Machine Gun', 'RT'], ['Anti-Missile System', 'LT'], ['Active Probe', 'LT'], ['ECM Suite', 'LT']], [['Clan Streak SRM 6 Ammo', 'RT'], ['Clan Machine Gun Ammo - Half', 'RT'], ['CLAMS Ammo', 'LT']]],
  ['Ebon Jaguar', 'Prime', 65, 'Clan', 5, 5, 0, 13, 'Double', 'Endo Steel', 'Ferro-Fibrous', 182, [['Gauss Rifle', 'LA'], ['LB 10-X AC', 'RA'], ['LRM 15', 'RT'], ['Streak SRM 2', 'LT']], [['Clan Gauss Ammo', 'LA'], ['Clan LB 10-X AC Ammo', 'RA'], ['Clan Ammo LRM-15', 'RT'], ['Clan Streak SRM 2 Ammo', 'LT']]],
  ['Linebacker', 'Prime', 65, 'Clan', 5, 6, 0, 14, 'Double', 'Endo Steel', 'Ferro-Fibrous', 182, [['ER PPC', 'LA'], ['ER PPC', 'RA'], ['LRM 5', 'LT'], ['Streak SRM 4', 'RT'], ['ER Small Laser', 'CT']], [['Clan Ammo LRM-5', 'LT'], ['Clan Streak SRM 4 Ammo', 'RT']]],
  ['Crossbow', 'Prime', 65, 'Clan', 5, 5, 0, 10, 'Single', 'Standard', 'Standard', 184, [['LRM 20', 'LA'], ['LRM 20', 'RA']], [['Clan Ammo LRM-20', 'LA'], ['Clan Ammo LRM-20', 'LA'], ['Clan Ammo LRM-20', 'RA'], ['Clan Ammo LRM-20', 'RA']]],
  ['Warhammer', 'WHM-6R', 70, 'Inner Sphere', 4, 4, 0, 18, 'Single', 'Standard', 'Standard', 160, [['PPC', 'LA'], ['PPC', 'RA'], ['SRM 6', 'RT'], ['Medium Laser', 'LT'], ['Medium Laser', 'RT'], ['Small Laser', 'LT'], ['Small Laser', 'RT'], ['Machine Gun', 'LT'], ['Machine Gun', 'RT']], [['IS Ammo SRM-6', 'RT'], ['IS Ammo MG - Full', 'CT']]],
  ['Warhammer', 'WHM-7S', 70, 'Inner Sphere', 5, 4, 0, 16, 'Double', 'Standard', 'Standard', 176, [['ER PPC', 'LA'], ['ER PPC', 'RA'], ['Streak SRM 2', 'RT'], ['Streak SRM 2', 'RT'], ['Medium Pulse Laser', 'LT'], ['Medium Pulse Laser', 'RT'], ['Small Laser', 'LT'], ['Small Laser', 'RT']], [['IS Streak SRM 2 Ammo', 'RT']]],
  ['Archer', 'ARC-2R', 70, 'Inner Sphere', 4, 4, 0, 10, 'Single', 'Standard', 'Standard', 208, [['LRM 20', 'LT'], ['LRM 20', 'RT'], ['Medium Laser', 'LA'], ['Medium Laser', 'RA'], ['Medium Laser', 'CT'], ['Medium Laser', 'CT']], [['IS Ammo LRM-20', 'LT'], ['IS Ammo LRM-20', 'LT'], ['IS Ammo LRM-20', 'RT'], ['IS Ammo LRM-20', 'RT']]],
  ['Archer', 'ARC-2W', 70, 'Inner Sphere', 4, 4, 0, 10, 'Single', 'Standard', 'Standard', 192, [['LRM 20', 'LT'], ['LRM 20', 'RT'], ['SRM 4', 'CT'], ['Medium Laser', 'CT'], ['Medium Laser', 'CT']], [['IS Ammo LRM-20', 'LT'], ['IS Ammo LRM-20', 'RT'], ['IS Ammo SRM-4', 'CT']]],
  ['Grasshopper', 'GHR-5H', 70, 'Inner Sphere', 4, 4, 4, 22, 'Single', 'Standard', 'Standard', 208, [['Large Laser', 'CT'], ['LRM 5', 'HD'], ['Medium Laser', 'LA'], ['Medium Laser', 'RA'], ['Medium Laser', 'LT'], ['Medium Laser', 'RT']], [['IS Ammo LRM-5', 'LT']]],
  ['Cataphract', 'CTF-1X', 70, 'Inner Sphere', 4, 4, 0, 16, 'Single', 'Standard', 'Standard', 176, [['PPC', 'RA'], ['Autocannon/10', 'RT'], ['Medium Laser', 'LA'], ['Medium Laser', 'LT'], ['Medium Laser', 'LT'], ['Medium Laser', 'RT']], [['IS Ammo AC/10', 'RT']]],
  ['Caesar', 'CES-3R', 70, 'Inner Sphere', 5, 4, 0, 12, 'Double', 'Standard', 'Standard', 184, [['ER PPC', 'LA'], ['Gauss Rifle', 'RT'], ['Medium Pulse Laser', 'LT'], ['Medium Pulse Laser', 'LT'], ['Medium Pulse Laser', 'RT'], ['Medium Pulse Laser', 'CT']], [['IS Gauss Ammo', 'RT'], ['IS Gauss Ammo', 'RT']]],
  ['Guillotine', 'GLT-3N', 70, 'Inner Sphere', 3, 4, 4, 23, 'Single', 'Endo Steel', 'Standard', 192, [['Large Laser', 'LA'], ['SRM 6', 'CT'], ['Medium Laser', 'RA'], ['Medium Laser', 'RA'], ['Medium Laser', 'LT'], ['Medium Laser', 'RT']], [['IS Ammo SRM-6', 'LT']]],
  ['Summoner', 'Prime', 70, 'Clan', 5, 5, 5, 14, 'Double', 'Standard', 'Ferro-Fibrous', 182, [['ER PPC', 'RA'], ['LB 10-X AC', 'LA'], ['LRM 15', 'LT']], [['Clan LB 10-X AC Ammo', 'LA'], ['Clan Ammo LRM-15', 'LT']]],
  ['Nova Cat', 'Prime', 70, 'Clan', 5, 4, 0, 25, 'Double', 'Endo Steel', 'Standard', 216, [['ER PPC', 'LA'], ['ER PPC', 'LA'], ['ER Large Laser', 'RA'], ['ER Large Laser', 'RA'], ['ER Large Laser', 'RA']], []],
  ['Marauder', 'MAD-3R', 75, 'Inner Sphere', 4, 4, 0, 16, 'Single', 'Standard', 'Standard', 184, [['PPC', 'LA'], ['PPC', 'RA'], ['Autocannon/5', 'RT'], ['Medium Laser', 'LA'], ['Medium Laser', 'RA']], [['IS Ammo AC/5', 'LT']]],
  ['Orion', 'ON1-K', 75, 'Inner Sphere', 4, 4, 0, 15, 'Single', 'Standard', 'Standard', 216, [['Autocannon/10', 'RT'], ['LRM 15', 'LA'], ['SRM 4', 'LT'], ['Medium Laser', 'LA'], ['Medium Laser', 'RA']], [['IS Ammo AC/10', 'RT'], ['IS Ammo AC/10', 'RT'], ['IS Ammo LRM-15', 'LT'], ['IS Ammo LRM-15', 'LT'], ['IS Ammo SRM-4', 'LT']]],
  ['Black Knight', 'BL-6-KNT', 75, 'Inner Sphere', 3, 4, 0, 20, 'Double', 'Endo Steel', 'Standard', 208, [['PPC', 'RA'], ['Large Laser', 'LT'], ['Large Laser', 'RT'], ['Medium Laser', 'LA'], ['Medium Laser', 'RA'], ['Medium Laser', 'LT'], ['Medium Laser', 'RT'], ['Small Laser', 'HD']], []],
  ['Flashman', 'FLS-8K', 75, 'Inner Sphere', 3, 5, 0, 15, 'Double', 'Standard', 'Standard', 216, [['Large Laser', 'LA'], ['Large Laser', 'RA'], ['Large Laser', 'RT'], ['Medium Laser', 'LA'], ['Medium Laser', 'RA'], ['Medium Laser', 'LT'], ['Medium Laser', 'LT'], ['Medium Laser', 'RT'], ['Flamer', 'HD']], []],
  ['Penetrator', 'PTR-4D', 75, 'Inner Sphere', 5, 4, 4, 15, 'Double', 'Standard', 'Standard', 224, [['ER Large Laser', 'LT'], ['ER Large Laser', 'RT'], ['Medium Pulse Laser', 'LA'], ['Medium Pulse Laser', 'LA'], ['Medium Pulse Laser', 'LA'], ['Medium Pulse Laser', 'RA'], ['Medium Pulse Laser', 'RA'], ['Medium Pulse Laser', 'RA'], ['Anti-Missile System', 'CT']], [['ISAMS Ammo', 'CT']]],
  ['Timber Wolf', 'Prime', 75, 'Clan', 5, 5, 0, 17, 'Double', 'Endo Steel', 'Ferro-Fibrous', 230, [['ER Large Laser', 'LA'], ['ER Medium Laser', 'LA'], ['ER Large Laser', 'RA'], ['ER Medium Laser', 'RA'], ['LRM 20', 'LT'], ['Medium Pulse Laser', 'LT'], ['LRM 20', 'RT'], ['Machine Gun', 'RT'], ['Machine Gun', 'CT']], [['Clan Ammo LRM-20', 'LT'], ['Clan Ammo LRM-20', 'RT'], ['Clan Machine Gun Ammo - Full', 'RT']]],
  ['Timber Wolf', 'S', 75, 'Clan', 5, 5, 5, 15, 'Double', 'Endo Steel', 'Ferro-Fibrous', 230, [['Large Pulse Laser', 'RA'], ['Medium Pulse Laser', 'LA'], ['Medium Pulse Laser', 'RA'], ['SRM 6', 'LT'], ['SRM 6', 'LT'], ['SRM 6', 'RT'], ['SRM 6', 'RT'], ['Machine Gun', 'LT'], ['Machine Gun', 'RT']], [['Clan Ammo SRM-6', 'LT'], ['Clan Ammo SRM-6', 'RT'], ['Clan Machine Gun Ammo - Half', 'CT']]],
  ['Night Gyr', 'Prime', 75, 'Clan', 5, 4, 4, 17, 'Double', 'Endo Steel', 'Ferro-Fibrous', 201, [['Ultra AC/10', 'RA'], ['ER PPC', 'LA'], ['ER PPC', 'LT'], ['Medium Pulse Laser', 'CT'], ['Medium Pulse Laser', 'CT'], ['Medium Pulse Laser', 'RT']], [['Clan Ultra AC/10 Ammo', 'RA'], ['Clan Ultra AC/10 Ammo', 'RA']]],
  ['Awesome', 'AWS-8Q', 80, 'Inner Sphere', 4, 3, 0, 28, 'Single', 'Standard', 'Standard', 240, [['PPC', 'RA'], ['PPC', 'LT'], ['PPC', 'RT'], ['Small Laser', 'HD']], []],
  ['Victor', 'VTR-9B', 80, 'Inner Sphere', 4, 4, 4, 15, 'Single', 'Standard', 'Standard', 184, [['Autocannon/20', 'RA'], ['SRM 4', 'LT'], ['Medium Laser', 'LA'], ['Medium Laser', 'LA']], [['IS Ammo AC/20', 'RT'], ['IS Ammo AC/20', 'RT'], ['IS Ammo AC/20', 'RT'], ['IS Ammo SRM-4', 'LT']]],
  ['Zeus', 'ZEU-6S', 80, 'Inner Sphere', 4, 4, 0, 17, 'Single', 'Standard', 'Standard', 184, [['Autocannon/5', 'LA'], ['Large Laser', 'LT'], ['LRM 15', 'RA'], ['Medium Laser', 'CT'], ['Medium Laser', 'LT']], [['IS Ammo AC/5', 'LT'], ['IS Ammo LRM-15', 'RT'], ['IS Ammo LRM-15', 'RT']]],
  ['Charger', 'CGR-1A1', 80, 'Inner Sphere', 4, 5, 0, 10, 'Single', 'Standard', 'Standard', 160, [['Small Laser', 'LA'], ['Small Laser', 'RA'], ['Small Laser', 'LT'], ['Small Laser', 'RT'], ['Small Laser', 'HD']], []],
  ['Thug', 'THG-11E', 80, 'Inner Sphere', 3, 4, 0, 18, 'Double', 'Endo Steel', 'Standard', 240, [['PPC', 'LA'], ['PPC', 'RA'], ['SRM 6', 'LT'], ['SRM 6', 'RT']], [['IS Ammo SRM-6', 'LT'], ['IS Ammo SRM-6', 'RT']]],
  ['Gargoyle', 'Prime', 80, 'Clan', 5, 5, 0, 16, 'Double', 'Standard', 'Ferro-Fibrous', 211, [['LB 5-X AC', 'LA'], ['LB 5-X AC', 'RA'], ['SRM 6', 'LT'], ['SRM 6', 'RT'], ['ER Small Laser', 'CT']], [['Clan LB 5-X AC Ammo', 'LA'], ['Clan LB 5-X AC Ammo', 'RA'], ['Clan Ammo SRM-6', 'LT'], ['Clan Ammo SRM-6', 'RT']]],
  ['Gargoyle', 'C', 80, 'Clan', 5, 5, 0, 16, 'Double', 'Standard', 'Ferro-Fibrous', 211, [['Ultra AC/20', 'RA'], ['ER Medium Laser', 'LA'], ['ER Medium Laser', 'LA'], ['ER Medium Laser', 'LA'], ['ER Medium Laser', 'LA'], ['ER Medium Laser', 'LA'], ['ER Medium Laser', 'LA']], [['Clan Ultra AC/20 Ammo', 'RT'], ['Clan Ultra AC/20 Ammo', 'RT'], ['Clan Ultra AC/20 Ammo', 'RT']]],
  ['Warhammer IIC', '1', 80, 'Clan', 5, 4, 0, 20, 'Double', 'Endo Steel', 'Ferro-Fibrous', 230, [['ER PPC', 'LA'], ['ER PPC', 'RA'], ['Medium Pulse Laser', 'LT'], ['Medium Pulse Laser', 'LT'], ['Medium Pulse Laser', 'CT'], ['Medium Pulse Laser', 'RT'], ['Medium Pulse Laser', 'RT'], ['SRM 6', 'RT']], [['Clan Ammo SRM-6', 'RT']]],
  ['BattleMaster', 'BLR-1G', 85, 'Inner Sphere', 4, 4, 0, 18, 'Single', 'Standard', 'Standard', 232, [['PPC', 'RA'], ['SRM 6', 'LT'], ['Medium Laser', 'LT'], ['Medium Laser', 'LT'], ['Medium Laser', 'LT'], ['Medium Laser', 'RT'], ['Medium Laser', 'RT'], ['Medium Laser', 'RT'], ['Machine Gun', 'LA'], ['Machine Gun', 'LA']], [['IS Ammo SRM-6', 'LT'], ['IS Ammo SRM-6', 'LT'], ['IS Ammo MG - Full', 'CT']]],
  ['Stalker', 'STK-3F', 85, 'Inner Sphere', 4, 3, 0, 20, 'Single', 'Standard', 'Standard', 216, [['Large Laser', 'LT'], ['Large Laser', 'RT'], ['LRM 10', 'LA'], ['LRM 10', 'RA'], ['SRM 6', 'LT'], ['SRM 6', 'RT'], ['Medium Laser', 'LA'], ['Medium Laser', 'LA'], ['Medium Laser', 'RA'], ['Medium Laser', 'RA']], [['IS Ammo LRM-10', 'LA'], ['IS Ammo LRM-10', 'RA'], ['IS Ammo SRM-6', 'LT'], ['IS Ammo SRM-6', 'RT']]],
  ['Longbow', 'LGB-0W', 85, 'Inner Sphere', 4, 3, 0, 10, 'Single', 'Standard', 'Standard', 176, [['LRM 20', 'LA'], ['LRM 20', 'RA'], ['LRM 5', 'LT'], ['LRM 5', 'RT'], ['Medium Laser', 'LT'], ['Medium Laser', 'RT']], [['IS Ammo LRM-20', 'LT'], ['IS Ammo LRM-20', 'LT'], ['IS Ammo LRM-20', 'RT'], ['IS Ammo LRM-20', 'RT'], ['IS Ammo LRM-5', 'CT']]],
  ['Crockett', 'CRK-5003-1', 85, 'Inner Sphere', 3, 3, 3, 15, 'Double', 'Standard', 'Standard', 232, [['ER Large Laser', 'LA'], ['ER Large Laser', 'RA'], ['LB 10-X AC', 'RT'], ['SRM 6', 'LT'], ['SRM 6', 'RT'], ['Small Laser', 'LT'], ['Small Laser', 'RT']], [['IS LB 10-X AC Ammo', 'RT'], ['IS LB 10-X Cluster Ammo', 'RT'], ['IS Ammo SRM-6', 'LT'], ['IS Ammo SRM-6', 'RT']]],
  ['Gunslinger', 'GUN-1ERD', 85, 'Inner Sphere', 5, 3, 2, 14, 'Double', 'Standard', 'Standard', 248, [['Gauss Rifle', 'LA'], ['Gauss Rifle', 'RA'], ['Medium Pulse Laser', 'LT'], ['Medium Pulse Laser', 'LT'], ['Medium Pulse Laser', 'RT'], ['Medium Pulse Laser', 'RT'], ['Small Laser', 'HD'], ['Beagle Active Probe', 'CT'], ['Guardian ECM Suite', 'CT']], [['IS Gauss Ammo', 'LA'], ['IS Gauss Ammo', 'LA'], ['IS Gauss Ammo', 'RA'], ['IS Gauss Ammo', 'RA']]],
  ['Warhawk', 'Prime', 85, 'Clan', 5, 4, 0, 20, 'Double', 'Standard', 'Ferro-Fibrous', 259, [['ER PPC', 'LA'], ['ER PPC', 'LA'], ['ER PPC', 'RA'], ['ER PPC', 'RA'], ['LRM 10', 'LT']], [['Clan Ammo LRM-10', 'LT']]],
  ['Marauder IIC', '1', 85, 'Clan', 5, 4, 0, 21, 'Double', 'Endo Steel', 'Ferro-Fibrous', 221, [['ER PPC', 'LA'], ['ER PPC', 'RA'], ['ER PPC', 'RT'], ['Medium Pulse Laser', 'LA'], ['Medium Pulse Laser', 'RA'], ['ER Small Laser', 'LT'], ['ER Small Laser', 'LT'], ['ER Small Laser', 'RT'], ['ER Small Laser', 'RT']], []],
  ['Highlander', 'HGN-732', 90, 'Inner Sphere', 3, 3, 3, 12, 'Double', 'Standard', 'Ferro-Fibrous', 259, [['Gauss Rifle', 'RA'], ['LRM 20', 'LT'], ['SRM 6', 'LA'], ['Medium Laser', 'RT'], ['Medium Laser', 'RT'], ['Medium Laser', 'RT']], [['IS Gauss Ammo', 'RT'], ['IS Gauss Ammo', 'RT'], ['IS Ammo LRM-20', 'LT'], ['IS Ammo LRM-20', 'LT'], ['IS Ammo SRM-6', 'LA'], ['IS Ammo SRM-6', 'LA']]],
  ['Cyclops', 'CP-10-Z', 90, 'Inner Sphere', 4, 4, 0, 12, 'Single', 'Standard', 'Standard', 160, [['Autocannon/20', 'RT'], ['LRM 10', 'CT'], ['SRM 4', 'LT'], ['Medium Laser', 'LA'], ['Medium Laser', 'RA']], [['IS Ammo AC/20', 'RT'], ['IS Ammo AC/20', 'RT'], ['IS Ammo LRM-10', 'CT'], ['IS Ammo SRM-4', 'LT']]],
  ['Supernova', '1', 90, 'Clan', 5, 3, 3, 26, 'Double', 'Standard', 'Standard', 240, [['ER Large Laser', 'LA'], ['ER Large Laser', 'LA'], ['ER Large Laser', 'LA'], ['ER Large Laser', 'RA'], ['ER Large Laser', 'RA'], ['ER Large Laser', 'RA']], []],
  ['Kingfisher', 'Prime', 90, 'Clan', 5, 4, 0, 17, 'Double', 'Endo Steel', 'Ferro-Fibrous', 278, [['ER Large Laser', 'CT'], ['Large Pulse Laser', 'RA'], ['Medium Pulse Laser', 'LT'], ['Medium Pulse Laser', 'RT'], ['LRM 15', 'LA'], ['Streak SRM 6', 'RT']], [['Clan Ammo LRM-15', 'LA'], ['Clan Streak SRM 6 Ammo', 'RT']]],
  ['Regent', 'Prime', 90, 'Clan', 6, 3, 0, 17, 'Double', 'Endo Steel', 'Standard', 264, [['LB 20-X AC', 'RT'], ['ER Large Laser', 'LA'], ['ER Large Laser', 'RA'], ['Medium Pulse Laser', 'LA'], ['Medium Pulse Laser', 'RA'], ['Medium Pulse Laser', 'CT'], ['Streak SRM 6', 'LT']], [['Clan LB 20-X AC Ammo', 'RT'], ['Clan LB 20-X Cluster Ammo', 'RT'], ['Clan Streak SRM 6 Ammo', 'LT']]],
  ['Banshee', 'BNC-3E', 95, 'Inner Sphere', 4, 4, 0, 16, 'Single', 'Standard', 'Standard', 240, [['PPC', 'RT'], ['Autocannon/5', 'LT'], ['Small Laser', 'HD']], [['IS Ammo AC/5', 'LT']]],
  ['Banshee', 'BNC-3S', 95, 'Inner Sphere', 4, 3, 0, 21, 'Single', 'Standard', 'Standard', 240, [['PPC', 'LA'], ['PPC', 'RT'], ['Autocannon/10', 'LT'], ['SRM 6', 'LT'], ['Medium Laser', 'RT'], ['Medium Laser', 'RT'], ['Medium Laser', 'CT'], ['Medium Laser', 'CT'], ['Small Laser', 'HD'], ['Small Laser', 'HD']], [['IS Ammo AC/10', 'LT'], ['IS Ammo AC/10', 'LT'], ['IS Ammo SRM-6', 'LT']]],
  ['Nightstar', 'NSR-9J', 95, 'Inner Sphere', 5, 3, 0, 14, 'Double', 'Standard', 'Standard', 272, [['Gauss Rifle', 'LA'], ['Gauss Rifle', 'RA'], ['ER PPC', 'RT'], ['Medium Pulse Laser', 'LT'], ['Medium Pulse Laser', 'RT'], ['Small Laser', 'HD']], [['IS Gauss Ammo', 'LA'], ['IS Gauss Ammo', 'LA'], ['IS Gauss Ammo', 'RA'], ['IS Gauss Ammo', 'RA']]],
  ['Sagittaire', 'SGT-8R', 95, 'Inner Sphere', 5, 3, 3, 18, 'Double', 'Endo Steel', 'Standard', 288, [['Large Pulse Laser', 'LA'], ['Large Pulse Laser', 'RA'], ['Large Pulse Laser', 'LT'], ['Large Pulse Laser', 'RT'], ['Medium Pulse Laser', 'LA'], ['Medium Pulse Laser', 'RA'], ['Medium Pulse Laser', 'LT'], ['Medium Pulse Laser', 'RT'], ['ER Small Laser', 'CT']], []],
  ['Executioner', 'Prime', 95, 'Clan', 5, 4, 4, 16, 'Double', 'Standard', 'Ferro-Fibrous', 259, [['Gauss Rifle', 'RA'], ['ER Large Laser', 'LA'], ['ER Large Laser', 'LA'], ['Machine Gun', 'LT'], ['Machine Gun', 'LT']], [['Clan Gauss Ammo', 'RA'], ['Clan Gauss Ammo', 'RA'], ['Clan Machine Gun Ammo - Half', 'LT']]],
  ['Turkina', 'Prime', 95, 'Clan', 5, 3, 3, 19, 'Double', 'Standard', 'Standard', 288, [['ER PPC', 'LA'], ['ER PPC', 'LA'], ['LB 5-X AC', 'RA'], ['LB 5-X AC', 'RA'], ['LRM 15', 'LT'], ['LRM 15', 'RT']], [['Clan LB 5-X AC Ammo', 'RA'], ['Clan LB 5-X AC Ammo', 'RA'], ['Clan Ammo LRM-15', 'LT'], ['Clan Ammo LRM-15', 'RT']]],
  ['Atlas', 'AS7-D', 100, 'Inner Sphere', 4, 3, 0, 20, 'Single', 'Standard', 'Standard', 304, [['Autocannon/20', 'RT'], ['LRM 20', 'LT'], ['SRM 6', 'LT'], ['Medium Laser', 'LA'], ['Medium Laser', 'RA'], ['Medium Laser', 'CT'], ['Medium Laser', 'CT']], [['IS Ammo AC/20', 'RT'], ['IS Ammo AC/20', 'RT'], ['IS Ammo LRM-20', 'LT'], ['IS Ammo LRM-20', 'LT'], ['IS Ammo SRM-6', 'LT']]],
  ['Marauder II', 'MAD-4A', 100, 'Inner Sphere', 4, 3, 3, 29, 'Single', 'Standard', 'Standard', 304, [['ER PPC', 'LA'], ['ER PPC', 'RA'], ['Large Laser', 'RT'], ['Medium Laser', 'LA'], ['Medium Laser', 'RA']], []],
  ['King Crab', 'KGC-000', 100, 'Inner Sphere', 3, 3, 0, 15, 'Single', 'Standard', 'Ferro-Fibrous', 286, [['Autocannon/20', 'LA'], ['Autocannon/20', 'RA'], ['Large Laser', 'RT'], ['LRM 15', 'LT']], [['IS Ammo AC/20', 'LA'], ['IS Ammo AC/20', 'LA'], ['IS Ammo AC/20', 'RA'], ['IS Ammo AC/20', 'RA'], ['IS Ammo LRM-15', 'LT']]],
  ['Devastator', 'DVS-2', 100, 'Inner Sphere', 5, 3, 0, 14, 'Double', 'Endo Steel', 'Standard', 296, [['Gauss Rifle', 'LA'], ['Gauss Rifle', 'RA'], ['PPC', 'LT'], ['PPC', 'RT'], ['Medium Laser', 'HD'], ['Medium Laser', 'CT'], ['Medium Laser', 'LT'], ['Medium Laser', 'RT']], [['IS Gauss Ammo', 'LA'], ['IS Gauss Ammo', 'LA'], ['IS Gauss Ammo', 'RA'], ['IS Gauss Ammo', 'RA']]],
  ['Annihilator', 'ANH-2A', 100, 'Inner Sphere', 5, 2, 0, 18, 'Single', 'Standard', 'Standard', 200, [['LB 10-X AC', 'LA'], ['LB 10-X AC', 'RA'], ['LB 10-X AC', 'LT'], ['LB 10-X AC', 'RT'], ['Medium Pulse Laser', 'LA'], ['Medium Pulse Laser', 'RA'], ['Medium Pulse Laser', 'CT'], ['Medium Pulse Laser', 'HD']], [['IS LB 10-X AC Ammo', 'LA'], ['IS LB 10-X Cluster Ammo', 'RA'], ['IS LB 10-X AC Ammo', 'LT'], ['IS LB 10-X Cluster Ammo', 'RT']]],
  ['Dire Wolf', 'Prime', 100, 'Clan', 5, 3, 0, 22, 'Double', 'Standard', 'Standard', 304, [['ER Large Laser', 'LA'], ['ER Large Laser', 'LA'], ['ER Large Laser', 'RA'], ['ER Large Laser', 'RA'], ['Medium Pulse Laser', 'LA'], ['Medium Pulse Laser', 'LA'], ['Medium Pulse Laser', 'RA'], ['Medium Pulse Laser', 'RA'], ['Ultra AC/5', 'LA'], ['Ultra AC/5', 'RA'], ['LRM 10', 'LT']], [['Clan Ultra AC/5 Ammo', 'LA'], ['Clan Ultra AC/5 Ammo', 'RA'], ['Clan Ammo LRM-10', 'LT']]],
  ['Stone Rhino', '1', 100, 'Clan', 5, 3, 3, 10, 'Double', 'Standard', 'Ferro-Fibrous', 307, [['Gauss Rifle', 'LT'], ['Gauss Rifle', 'RT'], ['Large Pulse Laser', 'LA'], ['Large Pulse Laser', 'RA'], ['Small Pulse Laser', 'CT']], [['Clan Gauss Ammo', 'LT'], ['Clan Gauss Ammo', 'LT'], ['Clan Gauss Ammo', 'RT'], ['Clan Gauss Ammo', 'RT']]],
  ['Kodiak', '1', 100, 'Clan', 5, 4, 0, 20, 'Double', 'Endo Steel', 'Standard', 272, [['Ultra AC/20', 'RT'], ['ER Large Laser', 'CT'], ['Streak SRM 6', 'LT'], ['Streak SRM 6', 'LT'], ['ER Medium Laser', 'LA'], ['ER Medium Laser', 'LA'], ['ER Medium Laser', 'LA'], ['ER Medium Laser', 'LA'], ['ER Medium Laser', 'RA'], ['ER Medium Laser', 'RA'], ['ER Medium Laser', 'RA'], ['ER Medium Laser', 'RA']], [['Clan Ultra AC/20 Ammo', 'RT'], ['Clan Ultra AC/20 Ammo', 'RT'], ['Clan Ultra AC/20 Ammo', 'RT'], ['Clan Streak SRM 6 Ammo', 'LT'], ['Clan Streak SRM 6 Ammo', 'LT']]]
];

function buildFallbackMechs() {
  const ERA_BY_CODE = {
    3: ['Star League', 2750, 'Standard'],
    4: ['Succession Wars', 3025, 'Introductory'],
    5: ['Clan Invasion', 3052, 'Standard'],
    6: ['Civil War', 3063, 'Standard']
  };

  return FALLBACK_SPECS.map((spec) => {
    const [
      chassis,
      model,
      tonnage,
      techBase,
      eraCode,
      walkMP,
      jumpMP,
      heatSinksCount,
      heatSinkType,
      structureType,
      armorType,
      totalArmorTarget,
      weaponSpecs,
      ammoSpecs,
      cfgOverride
    ] = spec;

    const [era, year, rulesLevel] = ERA_BY_CODE[eraCode] || ['Succession Wars', 3025, 'Standard'];
    const structure = getStructureForTonnage(tonnage);
    const maxStruct = ALL_HIT_LOCATIONS.reduce((s, l) => s + structure[l], 0);
    const ratio = Math.min(1.95, totalArmorTarget / Math.max(1, maxStruct));

    const armor = {
      HD: Math.min(9, Math.max(6, Math.round(9 * Math.min(1, ratio / 1.5)))),
      CT: Math.round(structure.CT * ratio * 0.78),
      CTR: Math.max(2, Math.round(structure.CT * ratio * 0.22)),
      LT: Math.round(structure.LT * ratio * 0.76),
      LTR: Math.max(2, Math.round(structure.LT * ratio * 0.24)),
      RT: Math.round(structure.RT * ratio * 0.76),
      RTR: Math.max(2, Math.round(structure.RT * ratio * 0.24)),
      LA: Math.round(structure.LA * ratio),
      RA: Math.round(structure.RA * ratio),
      LL: Math.round(structure.LL * ratio),
      RL: Math.round(structure.RL * ratio)
    };

    const weapons = weaponSpecs.map(([wName, loc], idx) => {
      const def = findWeaponDef(wName, techBase);
      return {
        id: `w-${idx + 1}`,
        name: def ? def.name : wName,
        ...(def ? { weaponDefId: def.id } : {}),
        location: loc,
        heat: def ? def.heat : 0,
        damage: def ? def.damage : 0,
        ...(def && def.damageText ? { damageText: def.damageText } : {}),
        minRange: def ? def.minRange : 0,
        shortRange: def ? def.shortRange : 3,
        mediumRange: def ? def.mediumRange : 6,
        longRange: def ? def.longRange : 9,
        ...(def && def.ammoPerTon ? { ammoType: def.name } : {})
      };
    });

    const criticals = {
      HD: [
        { slotIndex: 0, name: 'Life Support', kind: 'system', crittable: true },
        { slotIndex: 1, name: 'Sensors', kind: 'system', crittable: true },
        { slotIndex: 2, name: 'Cockpit', kind: 'system', crittable: true },
        { slotIndex: 3, name: '-Empty-', kind: 'empty', crittable: false },
        { slotIndex: 4, name: 'Sensors', kind: 'system', crittable: true },
        { slotIndex: 5, name: 'Life Support', kind: 'system', crittable: true }
      ],
      CT: Array.from({ length: 12 }, (_, idx) => {
        if (idx < 3 || (idx >= 7 && idx < 10)) return { slotIndex: idx, name: 'Fusion Engine', kind: 'system', crittable: true };
        if (idx >= 3 && idx < 7) return { slotIndex: idx, name: 'Gyro', kind: 'system', crittable: true };
        return { slotIndex: idx, name: '-Empty-', kind: 'empty', crittable: false };
      }),
      LT: Array.from({ length: 12 }, (_, idx) => ({ slotIndex: idx, name: '-Empty-', kind: 'empty', crittable: false })),
      RT: Array.from({ length: 12 }, (_, idx) => ({ slotIndex: idx, name: '-Empty-', kind: 'empty', crittable: false })),
      LA: Array.from({ length: 12 }, (_, idx) => {
        const acts = ['Shoulder', 'Upper Arm Actuator', 'Lower Arm Actuator', 'Hand Actuator'];
        return idx < 4
          ? { slotIndex: idx, name: acts[idx], kind: 'actuator', crittable: true }
          : { slotIndex: idx, name: '-Empty-', kind: 'empty', crittable: false };
      }),
      RA: Array.from({ length: 12 }, (_, idx) => {
        const acts = ['Shoulder', 'Upper Arm Actuator', 'Lower Arm Actuator', 'Hand Actuator'];
        return idx < 4
          ? { slotIndex: idx, name: acts[idx], kind: 'actuator', crittable: true }
          : { slotIndex: idx, name: '-Empty-', kind: 'empty', crittable: false };
      }),
      LL: Array.from({ length: 6 }, (_, idx) => {
        const acts = ['Hip', 'Upper Leg Actuator', 'Lower Leg Actuator', 'Foot Actuator'];
        return idx < 4
          ? { slotIndex: idx, name: acts[idx], kind: 'actuator', crittable: true }
          : { slotIndex: idx, name: '-Empty-', kind: 'empty', crittable: false };
      }),
      RL: Array.from({ length: 6 }, (_, idx) => {
        const acts = ['Hip', 'Upper Leg Actuator', 'Lower Leg Actuator', 'Foot Actuator'];
        return idx < 4
          ? { slotIndex: idx, name: acts[idx], kind: 'actuator', crittable: true }
          : { slotIndex: idx, name: '-Empty-', kind: 'empty', crittable: false };
      })
    };

    // Place weapons & ammo into empty slots
    let grpId = 0;
    for (const w of weapons) {
      const def = findWeaponDef(w.name, techBase);
      const slotCount = Math.min(6, (def && def.slots) || 1);
      const locSlots = criticals[w.location];
      const freeIndices = locSlots.filter((s) => s.kind === 'empty').map((s) => s.slotIndex);
      const gid = slotCount > 1 ? `grp-${++grpId}` : undefined;
      for (let k = 0; k < Math.min(slotCount, freeIndices.length); k += 1) {
        const si = freeIndices[k];
        locSlots[si] = {
          slotIndex: si,
          name: w.name,
          kind: def && def.category === 'Equipment' ? 'equipment' : 'weapon',
          crittable: true,
          ...(gid ? { groupId: gid } : {}),
          weaponMountId: w.id
        };
      }
    }

    const ammoBins = [];
    ammoSpecs.forEach(([aName, loc], idx) => {
      const binId = `ammo-${idx + 1}`;
      const locSlots = criticals[loc];
      const emptySlot = locSlots.find((s) => s.kind === 'empty');
      const slotIndex = emptySlot ? emptySlot.slotIndex : 11;
      const bin = {
        id: binId,
        ammoType: aName,
        location: loc,
        slotIndex,
        shotsMax: getAmmoShotsPerTon(aName),
        explosive: !/gauss|plasma/i.test(aName)
      };
      ammoBins.push(bin);
      if (emptySlot) {
        locSlots[slotIndex] = {
          slotIndex,
          name: aName,
          kind: 'ammo',
          crittable: true,
          ammoBinId: binId
        };
      }
    });

    const isOmni = techBase === 'Clan' && /^(Prime|[A-Z])$/.test(model);
    const config = cfgOverride || (isOmni ? 'Biped Omnimech' : 'Biped');
    const engineType = techBase === 'Clan' && isOmni ? 'XL' : 'Standard';
    const mech = {
      id: slugify(`${chassis}-${model}`),
      chassis,
      model,
      fullName: `${chassis} ${model}`,
      source: 'mm-data',
      tonnage,
      weightClass: getWeightClass(tonnage),
      config,
      techBase,
      rulesLevel,
      era,
      year,
      bv2: 0,
      engineRating: walkMP * tonnage,
      engineType,
      walkMP,
      runMP: Math.ceil(walkMP * 1.5),
      jumpMP,
      structureType,
      armorType,
      heatSinksCount,
      heatSinkType,
      heatDissipation: heatSinksCount * (heatSinkType === 'Double' ? 2 : 1),
      armor,
      structure,
      weapons,
      ammoBins,
      criticals
    };
    mech.bv2 = calculateMechBv2Total(mech);
    return mech;
  });
}

// ============================================================================
// MAIN PIPELINE
// ============================================================================

function walkMtfFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkMtfFiles(full, out);
    } else if (entry.name.toLowerCase().endsWith('.mtf')) {
      out.push(full);
    }
  }
  return out;
}

function ensureMmDataCache() {
  const existing = walkMtfFiles(MM_MEKS_DIR);
  if (existing.length > 100) {
    console.log(`[build-catalog] Using existing .mm-data-cache (${existing.length} .mtf files found).`);
    return existing;
  }

  console.log('[build-catalog] Cloning MegaMek/mm-data via sparse-checkout...');
  try {
    if (fs.existsSync(MM_CACHE_DIR)) {
      fs.rmSync(MM_CACHE_DIR, { recursive: true, force: true });
    }
    execSync(
      'git clone --depth 1 --filter=blob:none --sparse https://github.com/MegaMek/mm-data.git .mm-data-cache',
      { cwd: ROOT_DIR, stdio: 'inherit', timeout: 120000 }
    );
    execSync('git -C .mm-data-cache sparse-checkout set data/mekfiles/meks', {
      cwd: ROOT_DIR,
      stdio: 'inherit',
      timeout: 120000
    });
    return walkMtfFiles(MM_MEKS_DIR);
  } catch (err) {
    console.warn(`[build-catalog] git clone failed (${err.message}). Falling back to curated 90+ ForcePack catalog.`);
    return [];
  }
}

function buildWeaponSummary(weapons) {
  const counts = new Map();
  for (const w of weapons) {
    counts.set(w.name, (counts.get(w.name) || 0) + 1);
  }
  const summary = [];
  for (const [name, count] of counts.entries()) {
    summary.push(count > 1 ? `${count}x ${name}` : name);
  }
  return summary;
}

function getChunkKey(id) {
  const first = String(id || '').trim().toLowerCase().charAt(0);
  return /^[a-z]$/.test(first) ? first : 'other';
}

function main() {
  const startTime = Date.now();
  const mtfFiles = ensureMmDataCache();

  let rawMechs = [];
  if (mtfFiles.length > 0) {
    let skipped = 0;
    for (const file of mtfFiles) {
      try {
        const text = fs.readFileSync(file, 'utf8');
        const parsed = parseMtfFile(text, file);
        if (parsed) {
          parsed._sourcePath = file;
          rawMechs.push(parsed);
        } else {
          skipped += 1;
        }
      } catch {
        skipped += 1;
      }
    }
    console.log(`[build-catalog] Parsed ${rawMechs.length} valid Biped/Quad BattleMechs (${skipped} non-standard/non-20-100t skipped).`);
  }

  if (rawMechs.length === 0) {
    rawMechs = buildFallbackMechs();
    console.log(`[build-catalog] Generated ${rawMechs.length} curated fallback BattleMechs.`);
  }

  // Deduplicate identical (chassis, model) pairs across TRO folders, preferring entries with mulId & non-CCE paths
  const byChassisModel = new Map();
  for (const mech of rawMechs) {
    const dedupKey = `${mech.chassis.toLowerCase()}::${mech.model.toLowerCase()}`;
    const existing = byChassisModel.get(dedupKey);
    if (!existing) {
      byChassisModel.set(dedupKey, mech);
    } else {
      const existingScore =
        (existing.mulId ? 10 : 0) + (/\bcce\b/i.test(existing._sourcePath || '') ? -5 : 0);
      const candidateScore =
        (mech.mulId ? 10 : 0) + (/\bcce\b/i.test(mech._sourcePath || '') ? -5 : 0);
      if (candidateScore > existingScore) {
        byChassisModel.set(dedupKey, mech);
      }
    }
  }

  // Sort alphabetically by chassis then model, and assign unique slug IDs
  const sortedMechs = [...byChassisModel.values()].sort(
    (a, b) =>
      a.chassis.localeCompare(b.chassis, 'en') ||
      a.model.localeCompare(b.model, 'en', { numeric: true })
  );

  const usedIds = new Set();
  const catalogIndex = [];
  const mechsFull = {};
  const chunks = {};

  for (const mech of sortedMechs) {
    delete mech._sourcePath;
    let id = mech.id || slugify(`${mech.chassis}-${mech.model}`);
    if (usedIds.has(id)) {
      let suffix = 2;
      while (usedIds.has(`${id}-${suffix}`)) suffix += 1;
      id = `${id}-${suffix}`;
    }
    usedIds.add(id);
    mech.id = id;

    const totalArmor = ALL_ARMOR_ZONES.reduce((sum, z) => sum + (mech.armor[z] || 0), 0);
    const summaryRow = {
      id: mech.id,
      chassis: mech.chassis,
      model: mech.model,
      fullName: mech.fullName,
      tonnage: mech.tonnage,
      weightClass: mech.weightClass,
      config: mech.config,
      techBase: mech.techBase,
      rulesLevel: mech.rulesLevel,
      era: mech.era,
      year: mech.year,
      ...(mech.role ? { role: mech.role } : {}),
      bv2: mech.bv2,
      walkMP: mech.walkMP,
      jumpMP: mech.jumpMP,
      totalArmor,
      weaponSummary: buildWeaponSummary(mech.weapons)
    };

    catalogIndex.push(summaryRow);
    mechsFull[mech.id] = mech;

    const cKey = getChunkKey(mech.id);
    if (!chunks[cKey]) chunks[cKey] = {};
    chunks[cKey][mech.id] = mech;
  }

  // Write output files
  fs.mkdirSync(OUT_DIR, { recursive: true });
  if (fs.existsSync(CHUNKS_DIR)) {
    fs.rmSync(CHUNKS_DIR, { recursive: true, force: true });
  }
  fs.mkdirSync(CHUNKS_DIR, { recursive: true });

  const indexJson = JSON.stringify(catalogIndex);
  const indexPath = path.join(OUT_DIR, 'catalog-index.json');
  fs.writeFileSync(indexPath, indexJson, 'utf8');

  const fullJson = JSON.stringify(mechsFull);
  const fullPath = path.join(OUT_DIR, 'mechs-full.json');
  fs.writeFileSync(fullPath, fullJson, 'utf8');

  let chunkCount = 0;
  for (const [cKey, chunkObj] of Object.entries(chunks)) {
    const chunkPath = path.join(CHUNKS_DIR, `${cKey}.json`);
    fs.writeFileSync(chunkPath, JSON.stringify(chunkObj), 'utf8');
    chunkCount += 1;
  }

  const elapsedMs = Date.now() - startTime;
  const indexMb = (Buffer.byteLength(indexJson, 'utf8') / (1024 * 1024)).toFixed(2);
  const fullMb = (Buffer.byteLength(fullJson, 'utf8') / (1024 * 1024)).toFixed(2);

  console.log(
    `[build-catalog] Done in ${elapsedMs}ms: ${catalogIndex.length} unique BattleMechs written.`
  );
  console.log(
    `[build-catalog] catalog-index.json (${indexMb} MB), mechs-full.json (${fullMb} MB), and ${chunkCount} mobile chunks in public/data/chunks/.`
  );
}

main();
