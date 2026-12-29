import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AmmoBin, MechRecord, MechWeaponMount } from '../../../types/mech';
import { WEAPON_DEFS } from '../../../data/weapons';
import {
  buildAndValidateMech,
  calculateTonnageBreakdown,
  cloneMechToDraft,
  createBlankMechDraft,
  doesAmmoBinMatchWeapon,
  getAmmoBinWeight,
  getEndoFerroSlotCounts,
  getEngineCritSlots
} from '../mechBuilderUtils';

function loadCatalogMech(chunkLetter: string, predicate: (m: MechRecord) => boolean): MechRecord {
  const filePath = resolve(process.cwd(), `public/data/chunks/${chunkLetter}.json`);
  const raw = JSON.parse(readFileSync(filePath, 'utf8')) as Record<string, MechRecord> | MechRecord[];
  const records = Array.isArray(raw) ? raw : Object.values(raw);
  const found = records.find(predicate);
  if (!found) {
    throw new Error(`Mech not found in chunk ${chunkLetter}.json`);
  }
  return found;
}

describe('MechLab Regression Tests (Real Catalog Mechs)', () => {
  it("clones 'Gestalt' D2X-G at exact 45.0t preserving Heavy Ferro-Fibrous, XL Engine & special equipment", () => {
    const gestalt = loadCatalogMech('g', (m) => m.fullName === "'Gestalt' D2X-G");
    const cloned = cloneMechToDraft(gestalt);
    const result = buildAndValidateMech(cloned, 'en');

    expect(cloned.tonnage).toBe(45);
    expect(cloned.structureType).toBe('Standard');
    expect(cloned.armorType).toBe('Heavy Ferro-Fibrous');
    expect(cloned.engineType).toBe('XL');
    expect(cloned.techBase).toBe('Inner Sphere');

    expect(result.errors).toEqual([]);
    expect(result.usedTonnage).toBe(45);
    expect(result.remainingTonnage).toBe(0);

    const allCrits = Object.values(result.mech.criticals).flat();
    const hffSlots = allCrits.filter((s) => s.name === 'Heavy Ferro-Fibrous');
    expect(hffSlots.length).toBe(21);

    // Preserved non-weapon special equipment from catalog criticals
    const specialEquip = allCrits.filter(
      (s) => s.kind === 'equipment' && (s.name.includes('Void Signature') || s.name.includes('Angel ECM'))
    );
    expect(specialEquip.length).toBeGreaterThan(0);
  });

  it("clones Annihilator C 'Gausszilla' with 0 errors, <= 100t, and NO false missing-ammo warnings", () => {
    const gausszilla = loadCatalogMech('a', (m) => m.fullName === "Annihilator C 'Gausszilla'");
    const cloned = cloneMechToDraft(gausszilla);
    const result = buildAndValidateMech(cloned, 'en');

    expect(cloned.tonnage).toBe(100);
    expect(cloned.structureType).toBe('Endo Steel');
    expect(cloned.armorType).toBe('Standard');
    expect(cloned.engineType).toBe('Standard');
    expect(cloned.techBase).toBe('Clan');

    expect(result.errors).toEqual([]);
    expect(result.usedTonnage).toBeLessThanOrEqual(gausszilla.tonnage);
    expect(result.usedTonnage).toBe(100);

    const missingAmmoWarnings = result.warnings.filter((w) =>
      w.toLowerCase().includes('no matching ammo')
    );
    expect(missingAmmoWarnings).toEqual([]);
  });

  it('clones Annihilator C with 0 errors, <= 100t, and NO false missing-ammo warnings', () => {
    const annC = loadCatalogMech('a', (m) => m.fullName === 'Annihilator C');
    const cloned = cloneMechToDraft(annC);
    const result = buildAndValidateMech(cloned, 'en');

    expect(cloned.tonnage).toBe(100);
    expect(cloned.structureType).toBe('Endo Steel');
    expect(cloned.armorType).toBe('Standard');
    expect(cloned.engineType).toBe('Standard');

    expect(result.errors).toEqual([]);
    expect(result.usedTonnage).toBeLessThanOrEqual(annC.tonnage);

    const missingAmmoWarnings = result.warnings.filter((w) =>
      w.toLowerCase().includes('no matching ammo')
    );
    expect(missingAmmoWarnings).toEqual([]);
  });

  it('clones Warhammer WHM-6R with 0 errors and <= 70t', () => {
    const whm = loadCatalogMech('w', (m) => m.chassis === 'Warhammer' && m.model === 'WHM-6R');
    const cloned = cloneMechToDraft(whm);
    const result = buildAndValidateMech(cloned, 'en');

    expect(cloned.tonnage).toBe(70);
    expect(cloned.structureType).toBe(whm.structureType);
    expect(cloned.armorType).toBe(whm.armorType);
    expect(cloned.engineType).toBe(whm.engineType);
    expect(result.errors).toEqual([]);
    expect(result.usedTonnage).toBeLessThanOrEqual(whm.tonnage);
    expect(result.warnings.filter((w) => w.toLowerCase().includes('no matching ammo'))).toEqual([]);
  });

  it('clones Timber Wolf Prime with 0 errors and <= 75t', () => {
    const tw = loadCatalogMech(
      't',
      (m) => m.chassis.includes('Timber Wolf') && m.model === 'Prime'
    );
    const cloned = cloneMechToDraft(tw);
    const result = buildAndValidateMech(cloned, 'en');

    expect(cloned.tonnage).toBe(75);
    expect(cloned.structureType).toBe('Endo Steel');
    expect(cloned.armorType).toBe('Ferro-Fibrous');
    expect(cloned.engineType).toBe('XL');
    expect(result.errors).toEqual([]);
    expect(result.usedTonnage).toBeLessThanOrEqual(tw.tonnage);
    expect(result.warnings.filter((w) => w.toLowerCase().includes('no matching ammo'))).toEqual([]);
  });

  it('clones Atlas AS7-D with 0 errors and <= 100t', () => {
    const atlas = loadCatalogMech('a', (m) => m.chassis === 'Atlas' && m.model === 'AS7-D');
    const cloned = cloneMechToDraft(atlas);
    const result = buildAndValidateMech(cloned, 'en');

    expect(cloned.tonnage).toBe(100);
    expect(cloned.structureType).toBe(atlas.structureType);
    expect(cloned.armorType).toBe(atlas.armorType);
    expect(cloned.engineType).toBe(atlas.engineType);
    expect(result.errors).toEqual([]);
    expect(result.usedTonnage).toBeLessThanOrEqual(atlas.tonnage);
    expect(result.warnings.filter((w) => w.toLowerCase().includes('no matching ammo'))).toEqual([]);
  });
});

describe('MechBuilder Slot Counts, Half-Ton Ammo & Ammo Matching', () => {
  it('computes accurate Endo/Ferro/Light Ferro/Heavy Ferro/Stealth slot counts', () => {
    expect(getEndoFerroSlotCounts('Endo Steel', 'Standard', 'Inner Sphere')).toEqual({
      endoSlots: 14,
      ferroSlots: 0
    });
    expect(getEndoFerroSlotCounts('Endo Steel', 'Ferro-Fibrous', 'Clan')).toEqual({
      endoSlots: 7,
      ferroSlots: 7
    });
    expect(getEndoFerroSlotCounts('Standard', 'Light Ferro-Fibrous', 'Inner Sphere')).toEqual({
      endoSlots: 0,
      ferroSlots: 7
    });
    expect(getEndoFerroSlotCounts('Standard', 'Heavy Ferro-Fibrous', 'Inner Sphere')).toEqual({
      endoSlots: 0,
      ferroSlots: 21
    });
    expect(getEndoFerroSlotCounts('Standard', 'Stealth', 'Inner Sphere')).toEqual({
      endoSlots: 0,
      ferroSlots: 12
    });
  });

  it('computes accurate Engine critical slots for Standard, XL, Light, Compact, XXL', () => {
    expect(getEngineCritSlots('Standard', 'Inner Sphere')).toEqual({ ctSlots: 6, sideTorsoSlots: 0 });
    expect(getEngineCritSlots('XL', 'Inner Sphere')).toEqual({ ctSlots: 6, sideTorsoSlots: 3 });
    expect(getEngineCritSlots('XL', 'Clan')).toEqual({ ctSlots: 6, sideTorsoSlots: 2 });
    expect(getEngineCritSlots('Light', 'Inner Sphere')).toEqual({ ctSlots: 6, sideTorsoSlots: 2 });
    expect(getEngineCritSlots('XXL', 'Inner Sphere')).toEqual({ ctSlots: 6, sideTorsoSlots: 6 });
    expect(getEngineCritSlots('XXL', 'Clan')).toEqual({ ctSlots: 6, sideTorsoSlots: 4 });
    expect(getEngineCritSlots('Compact', 'Inner Sphere')).toEqual({ ctSlots: 3, sideTorsoSlots: 0 });
  });

  it('places Compact Engine in 3 CT slots (freeing 3 extra CT slots) and Stealth Armor 2 per LA/RA/LT/RT/LL/RL', () => {
    const draft = createBlankMechDraft(50);
    draft.engineType = 'Compact';
    draft.armorType = 'Stealth';
    const result = buildAndValidateMech(draft, 'en');

    const ctEngineSlots = result.mech.criticals.CT.filter((s) => s.groupId === 'engine-ct');
    expect(ctEngineSlots.length).toBe(3);
    expect(result.freeSlotsByLocation.CT).toBe(5); // 12 - 3 Engine - 4 Gyro = 5

    for (const loc of ['LA', 'RA', 'LT', 'RT', 'LL', 'RL'] as const) {
      const stealthInLoc = result.mech.criticals[loc].filter((s) => s.name === 'Stealth Armor');
      expect(stealthInLoc.length).toBe(2);
    }
  });

  it('weighs Half-ton ammo bins at 0.5t instead of 1.0t', () => {
    const halfBin: AmmoBin = {
      id: 'a1',
      ammoType: 'IS Machine Gun Ammo - Half',
      location: 'CT',
      slotIndex: 0,
      shotsMax: 100,
      explosive: true
    };
    const fullBin: AmmoBin = {
      id: 'a2',
      ammoType: 'Clan Machine Gun Ammo - Full',
      location: 'CT',
      slotIndex: 1,
      shotsMax: 200,
      explosive: true
    };
    expect(getAmmoBinWeight(halfBin)).toBe(0.5);
    expect(getAmmoBinWeight(fullBin)).toBe(1.0);

    const draft = createBlankMechDraft(50);
    draft.ammoBins = [halfBin, fullBin];
    const breakdown = calculateTonnageBreakdown(draft);
    expect(breakdown.ammo).toBe(1.5);
  });

  it('matches all common BattleTech weapon-to-ammo naming conventions', () => {
    const check = (weaponId: string, ammoType: string, expected: boolean) => {
      const def = WEAPON_DEFS.find((w) => w.id === weaponId);
      expect(def, `Missing WeaponDef ${weaponId}`).toBeDefined();
      const mount: MechWeaponMount = {
        id: 'test-w',
        name: def!.name,
        weaponDefId: def!.id,
        location: 'RT',
        heat: def!.heat,
        damage: def!.damage,
        minRange: def!.minRange,
        shortRange: def!.shortRange,
        mediumRange: def!.mediumRange,
        longRange: def!.longRange
      };
      const bin: AmmoBin = {
        id: 'test-b',
        ammoType,
        location: 'RT',
        slotIndex: 0,
        shotsMax: 10,
        explosive: true
      };
      expect(doesAmmoBinMatchWeapon(mount, def!, bin)).toBe(expected);
    };

    check('cl-gauss-rifle', 'Clan Gauss Ammo', true);
    check('is-gauss-rifle', 'IS Gauss Ammo', true);
    check('is-gauss-rifle', 'IS Heavy Gauss Ammo', false);
    check('is-lb-10-x-ac', 'IS LB 10-X Cluster Ammo', true);
    check('cl-ultra-ac-10', 'Clan Ultra AC/10 Ammo', true);
    check('is-machine-gun', 'IS MG Ammo - Half', true);
    check('cl-machine-gun', 'Clan Machine Gun Ammo - Full', true);
    check('is-lrm-15', 'IS Ammo LRM-15', true);
    check('cl-srm-6', 'Clan Ammo SRM-6 (Clan) Artemis V-capable', true);
    check('cl-streak-srm-6', 'Clan Streak SRM 6 Ammo', true);
    check('is-srm-6', 'IS Streak SRM 6 Ammo', false);
    check('cl-atm-9', 'Clan Ammo ATM-9 HE', true);
    check('is-mrm-30', 'IS MRM 30 Ammo', true);
    check('is-ac-20', 'IS Ammo AC/20', true);
    check('is-ac-10', 'IS Ultra AC/10 Ammo', false);
  });
});
