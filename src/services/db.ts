import Dexie, { type Table } from 'dexie';
import type { ForcePackPreset, PhysicalMiniature } from '../types/hangar';
import type { MechRecord } from '../types/mech';
import type { CombatMechState } from '../types/combat';
import type { FirebaseConfigSettings } from '../types/session';
import type { ForceTemplate } from '../types/templates';
import { FORCE_PACK_PRESETS } from '../data/forcepacks';
import { DEFAULT_HANGAR_MINIATURES } from '../data/defaultHangar';

export interface CombatSessionRow {
  id: string;
  mechs: CombatMechState[];
  updatedAt: number;
}

export interface SettingRow {
  key: string;
  value: unknown;
}

export interface MekCommandBackupV1 {
  version: 1;
  exportedAt: number;
  hangar: PhysicalMiniature[];
  customMechs: MechRecord[];
  templates?: ForceTemplate[];
  combatSession?: CombatSessionRow | null;
  settings?: SettingRow[];
}

export class MekCommandDB extends Dexie {
  hangar!: Table<PhysicalMiniature, string>;
  customMechs!: Table<MechRecord, string>;
  combatSession!: Table<CombatSessionRow, string>;
  templates!: Table<ForceTemplate, string>;
  settings!: Table<SettingRow, string>;

  constructor() {
    super('MekCommandDB');
    this.version(1).stores({
      hangar: 'id, chassis, packSource',
      customMechs: 'id, chassis, model, fullName',
      combatSession: 'id',
      settings: 'key'
    });
    this.version(2).stores({
      hangar: 'id, chassis, packSource',
      customMechs: 'id, chassis, model, fullName',
      combatSession: 'id',
      templates: 'id, kind, category, updatedAt',
      settings: 'key'
    });
  }
}

export const db = new MekCommandDB();

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

// --- Hangar Helpers ---

export async function getHangar(): Promise<PhysicalMiniature[]> {
  const items = await db.hangar.toArray();
  return items.sort((a, b) => a.chassis.localeCompare(b.chassis));
}

export async function saveMiniature(mini: PhysicalMiniature): Promise<void> {
  const normalized: PhysicalMiniature = {
    ...mini,
    id: mini.id || makeId('mini'),
    chassis: mini.chassis.trim(),
    quantity: Math.max(1, Math.floor(mini.quantity || 1))
  };
  await db.hangar.put(normalized);
}

export async function deleteMiniature(id: string): Promise<void> {
  await db.hangar.delete(id);
}

export async function replaceHangar(items: PhysicalMiniature[]): Promise<void> {
  await db.transaction('rw', [db.hangar, db.settings], async () => {
    await db.hangar.clear();
    const normalized = items.map((mini) => ({
      ...mini,
      id: mini.id || makeId('mini'),
      chassis: mini.chassis.trim(),
      quantity: Math.max(1, Math.floor(mini.quantity || 1))
    }));
    if (normalized.length > 0) {
      await db.hangar.bulkPut(normalized);
    }
    await db.settings.put({ key: DEFAULT_HANGAR_SEEDED_KEY, value: true });
  });
}

const DEFAULT_HANGAR_SEEDED_KEY = 'defaultHangarSeededV1';

/**
 * Populates the user's default 35-miniature collection once on first launch
 * when the Hangar is empty. Subsequent deletions are respected.
 */
export async function seedDefaultHangarIfEmpty(): Promise<PhysicalMiniature[]> {
  const existing = await db.hangar.toArray();
  if (existing.length > 0) {
    return existing.sort((a, b) => a.chassis.localeCompare(b.chassis));
  }

  const alreadySeeded = await db.settings.get(DEFAULT_HANGAR_SEEDED_KEY);
  if (alreadySeeded?.value) {
    return [];
  }

  await db.transaction('rw', [db.hangar, db.settings], async () => {
    await db.hangar.bulkPut(DEFAULT_HANGAR_MINIATURES);
    await db.settings.put({ key: DEFAULT_HANGAR_SEEDED_KEY, value: true });
  });

  return getHangar();
}

export async function importMiniaturesBatch(
  minis: PhysicalMiniature[],
  mode: 'append' | 'replace' = 'append'
): Promise<PhysicalMiniature[]> {
  await db.transaction('rw', [db.hangar, db.settings], async () => {
    if (mode === 'replace') {
      await db.hangar.clear();
    }
    const normalized = minis.map((mini) => ({
      ...mini,
      id: mini.id || makeId('mini'),
      chassis: mini.chassis.trim(),
      quantity: Math.max(1, Math.floor(mini.quantity || 1))
    }));
    if (normalized.length > 0) {
      await db.hangar.bulkPut(normalized);
    }
    await db.settings.put({ key: DEFAULT_HANGAR_SEEDED_KEY, value: true });
  });

  return getHangar();
}

export async function resetToDefaultHangar(): Promise<PhysicalMiniature[]> {
  return importMiniaturesBatch(DEFAULT_HANGAR_MINIATURES, 'replace');
}

export async function addForcePack(packId: string): Promise<PhysicalMiniature[]> {
  const pack = (FORCE_PACK_PRESETS as ForcePackPreset[]).find(
    (p: ForcePackPreset) => p.id === packId
  );
  if (!pack) {
    return getHangar();
  }

  await db.transaction('rw', db.hangar, async () => {
    const existing = await db.hangar.toArray();
    for (const entry of pack.minis) {
      const qtyToAdd = entry.quantity ?? 1;
      const chassisKey = entry.chassis.trim().toLowerCase();
      // Merge into an existing general chassis entry if available (allowAnyVariant && no specific pack override restriction needed)
      const match = existing.find(
        (m) =>
          m.chassis.trim().toLowerCase() === chassisKey &&
          m.allowAnyVariant &&
          !m.exactModel
      );
      if (match) {
        match.quantity += qtyToAdd;
        if (!match.packSource) {
          match.packSource = pack.name;
        } else if (!match.packSource.includes(pack.name)) {
          match.packSource = `${match.packSource}, ${pack.name}`;
        }
        await db.hangar.put(match);
      } else {
        const created: PhysicalMiniature = {
          id: makeId('mini'),
          chassis: entry.chassis.trim(),
          quantity: qtyToAdd,
          exactModel: entry.defaultModel,
          allowAnyVariant: true,
          packSource: pack.name
        };
        existing.push(created);
        await db.hangar.put(created);
      }
    }
  });

  return getHangar();
}

// --- Custom Mechs Helpers ---

export async function getCustomMechs(): Promise<MechRecord[]> {
  const items = await db.customMechs.toArray();
  return items.sort((a, b) => a.fullName.localeCompare(b.fullName));
}

export async function saveCustomMech(mech: MechRecord): Promise<void> {
  const normalized: MechRecord = {
    ...mech,
    id: mech.id || makeId('custom'),
    isCustom: true
  };
  await db.customMechs.put(normalized);
}

export async function deleteCustomMech(id: string): Promise<void> {
  await db.customMechs.delete(id);
}

export async function replaceCustomMechs(items: MechRecord[]): Promise<void> {
  await db.transaction('rw', db.customMechs, async () => {
    await db.customMechs.clear();
    const normalized = items.map((mech) => ({
      ...mech,
      id: mech.id || makeId('custom'),
      isCustom: true
    }));
    if (normalized.length > 0) {
      await db.customMechs.bulkPut(normalized);
    }
  });
}

// --- Templates Helpers ---

export async function getTemplates(): Promise<ForceTemplate[]> {
  const items = await db.templates.toArray();
  return items.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export async function saveTemplate(tpl: ForceTemplate): Promise<void> {
  const now = Date.now();
  const normalized: ForceTemplate = {
    ...tpl,
    id: tpl.id || makeId('tpl'),
    name: tpl.name.trim() || 'Unbenanntes Template',
    createdAt: tpl.createdAt || now,
    updatedAt: tpl.updatedAt || now
  };
  await db.templates.put(normalized);
}

export async function deleteTemplate(id: string): Promise<void> {
  await db.templates.delete(id);
}

export async function replaceTemplates(items: ForceTemplate[]): Promise<void> {
  await db.transaction('rw', db.templates, async () => {
    await db.templates.clear();
    const now = Date.now();
    const normalized = items.map((tpl) => ({
      ...tpl,
      id: tpl.id || makeId('tpl'),
      name: tpl.name?.trim() || 'Unbenanntes Template',
      createdAt: tpl.createdAt || now,
      updatedAt: tpl.updatedAt || now
    }));
    if (normalized.length > 0) {
      await db.templates.bulkPut(normalized);
    }
  });
}

// --- Combat Session Helpers ---

export async function loadCombatSession(
  sessionId = 'current'
): Promise<CombatMechState[]> {
  const row = await db.combatSession.get(sessionId);
  return row?.mechs ?? [];
}

export async function saveCombatSession(
  mechs: CombatMechState[],
  sessionId = 'current'
): Promise<void> {
  await db.combatSession.put({
    id: sessionId,
    mechs,
    updatedAt: Date.now()
  });
}

// --- Settings & Firebase Config Helpers ---

const FIREBASE_SETTINGS_KEY = 'firebaseConfig';
const FIREBASE_LOCALSTORAGE_KEY = 'mekcommand.firebaseConfig';

export async function getSetting<T>(key: string): Promise<T | null> {
  const row = await db.settings.get(key);
  return row ? (row.value as T) : null;
}

export async function saveSetting<T>(key: string, value: T): Promise<void> {
  await db.settings.put({ key, value });
}

export async function getFirebaseConfig(): Promise<FirebaseConfigSettings | null> {
  try {
    const row = await db.settings.get(FIREBASE_SETTINGS_KEY);
    if (row?.value) {
      const cfg = row.value as FirebaseConfigSettings;
      if (cfg.apiKey && cfg.projectId && cfg.appId) {
        return cfg;
      }
    }
  } catch {
    // Fallback to localStorage below
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(FIREBASE_LOCALSTORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as FirebaseConfigSettings;
        if (parsed.apiKey && parsed.projectId && parsed.appId) {
          return parsed;
        }
      }
    }
  } catch {
    // Ignore parse error
  }

  return null;
}

export async function saveFirebaseConfig(
  cfg: FirebaseConfigSettings | null
): Promise<void> {
  if (!cfg || !cfg.apiKey.trim() || !cfg.projectId.trim()) {
    await db.settings.delete(FIREBASE_SETTINGS_KEY);
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(FIREBASE_LOCALSTORAGE_KEY);
    }
    return;
  }

  const cleaned: FirebaseConfigSettings = {
    apiKey: cfg.apiKey.trim(),
    authDomain: cfg.authDomain.trim(),
    projectId: cfg.projectId.trim(),
    storageBucket: cfg.storageBucket?.trim() || undefined,
    messagingSenderId: cfg.messagingSenderId?.trim() || undefined,
    appId: cfg.appId.trim()
  };

  await db.settings.put({ key: FIREBASE_SETTINGS_KEY, value: cleaned });
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(FIREBASE_LOCALSTORAGE_KEY, JSON.stringify(cleaned));
  }
}

// --- Full Backup Export / Import ---

export async function exportFullBackupJson(): Promise<string> {
  const [hangar, customMechs, templates, combatSession, settings] =
    await Promise.all([
      db.hangar.toArray(),
      db.customMechs.toArray(),
      db.templates.toArray(),
      db.combatSession.get('current'),
      db.settings.toArray()
    ]);

  const payload: MekCommandBackupV1 = {
    version: 1,
    exportedAt: Date.now(),
    hangar,
    customMechs,
    templates,
    combatSession: combatSession ?? null,
    settings
  };

  return JSON.stringify(payload, null, 2);
}

export async function importFullBackupJson(jsonText: string): Promise<{
  hangarCount: number;
  customMechsCount: number;
  templatesCount: number;
  restoredCombat: boolean;
}> {
  const parsed = JSON.parse(jsonText) as Partial<MekCommandBackupV1>;
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('Ungültige Backup-Datei.');
  }

  const hangar = Array.isArray(parsed.hangar) ? parsed.hangar : [];
  const customMechs = Array.isArray(parsed.customMechs) ? parsed.customMechs : [];
  const hasTemplatesField = Array.isArray(parsed.templates);
  const templates = hasTemplatesField ? parsed.templates! : [];
  const settings = Array.isArray(parsed.settings) ? parsed.settings : [];
  const combatSession = parsed.combatSession ?? null;

  await db.transaction(
    'rw',
    [db.hangar, db.customMechs, db.templates, db.combatSession, db.settings],
    async () => {
      await db.hangar.clear();
      if (hangar.length > 0) {
        await db.hangar.bulkPut(hangar);
      }

      await db.customMechs.clear();
      if (customMechs.length > 0) {
        await db.customMechs.bulkPut(customMechs);
      }

      if (hasTemplatesField) {
        await db.templates.clear();
        if (templates.length > 0) {
          await db.templates.bulkPut(templates);
        }
      }

      if (combatSession && Array.isArray(combatSession.mechs)) {
        await db.combatSession.put({
          id: combatSession.id || 'current',
          mechs: combatSession.mechs,
          updatedAt: combatSession.updatedAt || Date.now()
        });
      }

      for (const s of settings) {
        if (s && typeof s.key === 'string') {
          await db.settings.put(s);
          if (
            s.key === FIREBASE_SETTINGS_KEY &&
            s.value &&
            typeof localStorage !== 'undefined'
          ) {
            localStorage.setItem(
              FIREBASE_LOCALSTORAGE_KEY,
              JSON.stringify(s.value)
            );
          }
        }
      }
    }
  );

  const finalTemplatesCount = hasTemplatesField
    ? templates.length
    : await db.templates.count();

  return {
    hangarCount: hangar.length,
    customMechsCount: customMechs.length,
    templatesCount: finalTemplatesCount,
    restoredCombat: Boolean(combatSession && Array.isArray(combatSession.mechs))
  };
}
