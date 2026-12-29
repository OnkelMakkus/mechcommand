import { findWeaponDef } from '../data/weapons';
import type { PilotSkillPreset } from '../types/combat';
import {
  ALL_ARMOR_ZONES,
  ALL_HIT_LOCATIONS,
  type ArmorType,
  type EngineType,
  type MechRecord,
  type MechWeaponMount,
  type StructureType,
  type TechBase
} from '../types/mech';

/**
 * Official BattleTech TechManual BV2 Pilot Skill Multiplier Matrix (Gunnery 0..8 x Piloting 0..8).
 * Standard 4/5 = 1.00.
 */
const PILOT_SKILL_MULTIPLIERS: readonly (readonly number[])[] = [
  // P:  0     1     2     3     4     5     6     7     8
  [2.42, 2.31, 2.21, 2.10, 1.93, 1.75, 1.68, 1.59, 1.50], // G 0
  [2.21, 2.11, 2.02, 1.92, 1.76, 1.60, 1.54, 1.46, 1.38], // G 1
  [1.93, 1.85, 1.76, 1.68, 1.54, 1.40, 1.35, 1.28, 1.21], // G 2
  [1.66, 1.58, 1.51, 1.44, 1.32, 1.20, 1.16, 1.10, 1.04], // G 3
  [1.38, 1.32, 1.26, 1.20, 1.10, 1.00, 0.95, 0.90, 0.85], // G 4
  [1.31, 1.19, 1.13, 1.08, 0.99, 0.86, 0.77, 0.73, 0.69], // G 5
  [1.24, 1.12, 1.07, 1.02, 0.94, 0.77, 0.68, 0.64, 0.60], // G 6
  [1.17, 1.06, 1.01, 0.96, 0.88, 0.68, 0.59, 0.55, 0.52], // G 7
  [1.10, 0.99, 0.95, 0.90, 0.83, 0.59, 0.50, 0.46, 0.43] // G 8
];

export function getPilotSkillMultiplier(gunnery: number, piloting: number): number {
  const g = Math.max(0, Math.min(8, Math.round(gunnery)));
  const p = Math.max(0, Math.min(8, Math.round(piloting)));
  return PILOT_SKILL_MULTIPLIERS[g][p];
}

export function calculateAdjustedBv2(
  baseBv2: number,
  gunnery: number,
  piloting: number
): number {
  return Math.round(Math.max(0, baseBv2) * getPilotSkillMultiplier(gunnery, piloting));
}

function getArmorTypeModifier(armorType: ArmorType): number {
  switch (armorType) {
    case 'Reflective':
    case 'Reactive':
      return 1.5;
    default:
      return 1.0;
  }
}

function getEngineStructureModifier(
  engineType: EngineType,
  techBase: MechRecord['techBase']
): number {
  switch (engineType) {
    case 'XL':
      return techBase === 'Clan' ? 0.75 : 0.5;
    case 'Light':
      return 0.75;
    case 'XXL':
      return 0.5;
    case 'Standard':
    case 'Compact':
    default:
      return 1.0;
  }
}

function getStructureTypeModifier(structureType: StructureType): number {
  switch (structureType) {
    case 'Composite':
      return 0.5;
    case 'Reinforced':
      return 2.0;
    case 'Standard':
    case 'Endo Steel':
    default:
      return 1.0;
  }
}

function getTargetMovementModifier(mp: number): number {
  if (mp <= 2) return 0;
  if (mp <= 4) return 1;
  if (mp <= 6) return 2;
  if (mp <= 9) return 3;
  if (mp <= 17) return 4;
  if (mp <= 24) return 5;
  return 6;
}

function getWeaponBaseBv(weapon: MechWeaponMount, techBase: MechRecord['techBase']): number {
  const def =
    (weapon.weaponDefId ? findWeaponDef(weapon.weaponDefId, techBase) : undefined) ??
    findWeaponDef(weapon.name, techBase);
  if (def && def.bv > 0) {
    return def.bv;
  }
  // Safe fallback estimation if weapon is unknown/custom
  const rangeFactor = Math.max(1, weapon.longRange / 9);
  return Math.max(1, Math.round(weapon.damage * 8 * rangeFactor));
}

function getAmmoSlotBv(ammoType: string, techBase: MechRecord['techBase']): number {
  const cleaned = ammoType
    .replace(/\b(IS|CL|Clan)\b/gi, '')
    .replace(/\bAmmo\b/gi, '')
    .replace(/\(.*?\)/g, '')
    .trim();
  const def = findWeaponDef(cleaned, techBase) ?? findWeaponDef(ammoType, techBase);
  if (def && def.ammoBv !== undefined) {
    return def.ammoBv;
  }
  if (def && def.bv > 0) {
    return Math.max(1, Math.round(def.bv / 8));
  }
  return 5;
}

function isExplosiveWeapon(weapon: MechWeaponMount, techBase: MechRecord['techBase']): boolean {
  const def =
    (weapon.weaponDefId ? findWeaponDef(weapon.weaponDefId, techBase) : undefined) ??
    findWeaponDef(weapon.name, techBase);
  if (def?.explosive) return true;
  return /gauss/i.test(weapon.name);
}

export interface Bv2CalculationResult {
  total: number;
  defensive: number;
  offensive: number;
  speedFactor: number;
  breakdown: string[];
}

export function calculateMechBv2(mech: MechRecord): Bv2CalculationResult {
  const breakdown: string[] = [];

  // --- 1. DEFENSIVE BATTLE RATING (DBR) ---
  const totalArmor = ALL_ARMOR_ZONES.reduce((sum, z) => sum + (mech.armor[z] || 0), 0);
  const armorMod = getArmorTypeModifier(mech.armorType);
  const armorPoints = totalArmor * 2.5 * armorMod;

  const totalStructure = ALL_HIT_LOCATIONS.reduce((sum, loc) => sum + (mech.structure[loc] || 0), 0);
  const engineMod = getEngineStructureModifier(mech.engineType, mech.techBase);
  const structMod = getStructureTypeModifier(mech.structureType);
  const structurePoints = totalStructure * 1.5 * engineMod * structMod;

  const gyroPoints = mech.tonnage * 0.5;

  // Defensive equipment BV (e.g. AMS, ECM)
  let defensiveEquipBv = 0;
  const seenEquipGroups = new Set<string>();
  for (const loc of ALL_HIT_LOCATIONS) {
    for (const slot of mech.criticals[loc] || []) {
      if (slot.kind !== 'equipment') continue;
      const key = slot.groupId ? `${loc}:${slot.groupId}` : `${loc}:${slot.slotIndex}`;
      if (seenEquipGroups.has(key)) continue;
      seenEquipGroups.add(key);
      if (/ams|anti-?missile/i.test(slot.name)) {
        defensiveEquipBv += 32;
      } else if (/ecm/i.test(slot.name)) {
        defensiveEquipBv += 61;
      }
    }
  }

  // Unprotected explosive ammo & explosive weapons (e.g. Gauss)
  let explosivePenalty = 0;
  let unprotectedExplosiveSlots = 0;
  const hasBuiltInCase = mech.techBase === 'Clan';

  for (const bin of mech.ammoBins) {
    if (!bin.explosive) continue;
    const isProtected =
      (hasBuiltInCase && bin.location !== 'CT' && bin.location !== 'HD') ||
      Boolean(mech.hasCase?.[bin.location]);
    if (!isProtected) {
      unprotectedExplosiveSlots += 1;
      explosivePenalty += 15;
    }
  }

  for (const weapon of mech.weapons) {
    if (isExplosiveWeapon(weapon, mech.techBase)) {
      const isProtected =
        (hasBuiltInCase && weapon.location !== 'CT' && weapon.location !== 'HD') ||
        Boolean(mech.hasCase?.[weapon.location]);
      if (!isProtected) {
        unprotectedExplosiveSlots += 1;
        explosivePenalty += 15;
      }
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

  breakdown.push(
    `Armor: ${totalArmor} × 2.5${armorMod !== 1 ? ` × ${armorMod}` : ''} = ${armorPoints.toFixed(1)}`
  );
  breakdown.push(
    `Structure: ${totalStructure} × 1.5 × ${engineMod} (engine) × ${structMod} (struct) = ${structurePoints.toFixed(1)}`
  );
  breakdown.push(`Gyro: ${mech.tonnage}t × 0.5 = ${gyroPoints.toFixed(1)}`);
  if (defensiveEquipBv > 0) {
    breakdown.push(`Defensive Equipment: +${defensiveEquipBv.toFixed(1)}`);
  }
  if (explosivePenalty > 0) {
    breakdown.push(
      `Explosive Penalty: -${explosivePenalty} (${unprotectedExplosiveSlots} unprotected slots)`
    );
  }
  breakdown.push(
    `Defensive Move Factor: ×${defensiveMoveFactor.toFixed(2)} (max TMM +${maxTmm}) → DBR = ${defensive.toFixed(1)}`
  );

  // --- 2. OFFENSIVE BATTLE RATING (OBR) ---
  const heatEfficiency = mech.heatDissipation + 6;

  // Separate front and rear weapons for TechManual rear-arc halving rule
  const scoredWeapons = mech.weapons.map((w) => {
    let bv = getWeaponBaseBv(w, mech.techBase);
    if (w.oneShot) {
      bv *= 0.2;
    }
    return {
      weapon: w,
      baseBv: bv,
      heat: Math.max(0, w.heat),
      rear: Boolean(w.rear)
    };
  });

  const frontTotalBv = scoredWeapons
    .filter((w) => !w.rear)
    .reduce((s, w) => s + w.baseBv, 0);
  const rearTotalBv = scoredWeapons
    .filter((w) => w.rear)
    .reduce((s, w) => s + w.baseBv, 0);

  // Apply rear-arc halving (whichever arc has smaller total BV is halved)
  const halveRear = rearTotalBv <= frontTotalBv;
  const arcAdjustedWeapons = scoredWeapons.map((w) => {
    const arcMult = w.rear ? (halveRear ? 0.5 : 1.0) : halveRear ? 1.0 : 0.5;
    return {
      ...w,
      effectiveBv: w.baseBv * arcMult
    };
  });

  // Zero-heat weapons always count at full BV; heat-generating weapons are sorted by BV desc
  const zeroHeatWeapons = arcAdjustedWeapons.filter((w) => w.heat === 0);
  const heatWeapons = arcAdjustedWeapons
    .filter((w) => w.heat > 0)
    .sort((a, b) => b.effectiveBv - a.effectiveBv || a.heat - b.heat);

  let weaponBvTotal = zeroHeatWeapons.reduce((s, w) => s + w.effectiveBv, 0);
  let runningHeat = 0;
  let heatCappedCount = 0;

  for (const w of heatWeapons) {
    if (runningHeat < heatEfficiency) {
      weaponBvTotal += w.effectiveBv;
      runningHeat += w.heat;
    } else {
      weaponBvTotal += w.effectiveBv * 0.5;
      heatCappedCount += 1;
    }
  }

  // Ammo BV (capped per ammo type at the total BV of weapons using that ammo)
  const weaponBvByKey = new Map<string, number>();
  for (const w of arcAdjustedWeapons) {
    const def =
      (w.weapon.weaponDefId ? findWeaponDef(w.weapon.weaponDefId, mech.techBase) : undefined) ??
      findWeaponDef(w.weapon.name, mech.techBase);
    const key = def?.id ?? w.weapon.name.toLowerCase();
    weaponBvByKey.set(key, (weaponBvByKey.get(key) || 0) + w.effectiveBv);
  }

  const rawAmmoBvByKey = new Map<string, number>();
  for (const bin of mech.ammoBins) {
    const cleaned = bin.ammoType
      .replace(/\b(IS|CL|Clan)\b/gi, '')
      .replace(/\bAmmo\b/gi, '')
      .replace(/\(.*?\)/g, '')
      .trim();
    const def = findWeaponDef(cleaned, mech.techBase) ?? findWeaponDef(bin.ammoType, mech.techBase);
    const key = def?.id ?? cleaned.toLowerCase();
    const slotBv = getAmmoSlotBv(bin.ammoType, mech.techBase);
    rawAmmoBvByKey.set(key, (rawAmmoBvByKey.get(key) || 0) + slotBv);
  }

  let ammoBvTotal = 0;
  for (const [key, rawBv] of rawAmmoBvByKey.entries()) {
    const cap = weaponBvByKey.get(key);
    ammoBvTotal += cap !== undefined ? Math.min(rawBv, cap) : rawBv;
  }

  // Tonnage / Physical Melee factor
  const tonnageFactor = mech.tonnage * 1.0;

  // Speed Factor
  const effectiveMp = mech.runMP + Math.ceil(mech.jumpMP / 2);
  const speedFactor = Math.pow(1 + (effectiveMp - 5) / 10, 1.2);

  const baseOffensive = weaponBvTotal + ammoBvTotal + tonnageFactor;
  const offensive = baseOffensive * speedFactor;

  breakdown.push(
    `Weapons: ${weaponBvTotal.toFixed(1)} (Heat Eff ${heatEfficiency}${heatCappedCount > 0 ? `, ${heatCappedCount} excess halved` : ''})`
  );
  if (ammoBvTotal > 0) {
    breakdown.push(`Ammo BV: +${ammoBvTotal.toFixed(1)}`);
  }
  breakdown.push(`Tonnage/Melee Factor: +${tonnageFactor.toFixed(1)}`);
  breakdown.push(
    `Speed Factor: ×${speedFactor.toFixed(3)} (Run ${mech.runMP} + ceil(Jump ${mech.jumpMP}/2) = ${effectiveMp}) → OBR = ${offensive.toFixed(1)}`
  );

  const total = Math.round(defensive + offensive);
  breakdown.push(`Total Base BV2: ${total}`);

  return {
    total,
    defensive: Math.round(defensive * 10) / 10,
    offensive: Math.round(offensive * 10) / 10,
    speedFactor: Math.round(speedFactor * 1000) / 1000,
    breakdown
  };
}

export function getDefaultPilotSkills(techBase?: TechBase): { gunnery: number; piloting: number } {
  return techBase === 'Clan' ? { gunnery: 3, piloting: 4 } : { gunnery: 4, piloting: 5 };
}

export function getPilotSkillPresets(techBase?: TechBase): PilotSkillPreset[] {
  const clan = techBase === 'Clan';
  const o = clan ? 0 : 1;
  return [
    { tier: 'green', label: 'Green', gunnery: 4 + o, piloting: 5 + o },
    { tier: 'regular', label: 'Regular', gunnery: 3 + o, piloting: 4 + o },
    { tier: 'veteran', label: 'Veteran', gunnery: 2 + o, piloting: 3 + o },
    { tier: 'elite', label: 'Elite', gunnery: 1 + o, piloting: 2 + o }
  ];
}
