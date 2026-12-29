import type { PhysicalMiniature } from '../types/hangar';
import type { MechCatalogSummary } from '../types/mech';

export interface HangarImportPreviewItem {
  lineNumber: number;
  rawName: string;
  resolvedChassis: string;
  status: 'matched' | 'alias' | 'unknown';
  quantity: number;
  exactModel?: string;
  allowAnyVariant: boolean;
  packSource?: string;
  notes?: string;
  variantCount: number;
  miniature: PhysicalMiniature;
}

export interface HangarImportResult {
  format: 'csv' | 'text';
  items: HangarImportPreviewItem[];
  matchedCount: number;
  aliasCount: number;
  unknownCount: number;
  totalMinis: number;
}

/**
 * Common Inner Sphere reporting names & table nicknames -> canonical MegaMek catalog chassis names.
 * Note: "Gladiator" intentionally stays "Gladiator" (55t IS) unless explicitly written as "Executioner".
 */
const CHASSIS_ALIAS_MAP: Record<string, string> = {
  'mad cat': 'Timber Wolf',
  'mad cat (bounty hunter)': 'Timber Wolf',
  'loki': 'Hellbringer',
  'loki mk ii': 'Hellbringer',
  'loki mk 2': 'Hellbringer',
  'koshi': 'Mist Lynx',
  'ryoken': 'Stormcrow',
  'thor': 'Summoner',
  'daishi': 'Dire Wolf',
  'vulture': 'Mad Dog',
  'uller': 'Kit Fox',
  'puma': 'Adder',
  'fenris': 'Ice Ferret',
  'masakari': 'Warhawk',
  "man o' war": 'Gargoyle',
  'man o war': 'Gargoyle',
  'black hawk': 'Nova',
  'dragonfly': 'Viper',
  'viper (clan)': 'Black Python',
  'dasher': 'Fire Moth',
  'cauldron-born': 'Ebon Jaguar',
  'cauldron born': 'Ebon Jaguar',
  'hankyu': 'Arctic Cheetah',
  'nobori-nin': 'Huntsman',
  'shadow cat ii': 'Shadow Cat II',
  'bounty hunter': 'Marauder'
};

function makeImportId(chassis: string, index: number): string {
  const slug = chassis
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `imp-${slug}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `imp-${slug}-${Date.now()}-${index}`;
}

/** RFC-4180 style CSV line parser handling quoted fields & escaped quotes. */
function parseCsvRow(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function buildCatalogLookup(catalog: MechCatalogSummary[]) {
  const map = new Map<string, { chassis: string; count: number; models: Set<string> }>();
  for (const m of catalog) {
    const key = m.chassis.trim().toLowerCase();
    if (!key) continue;
    const existing = map.get(key) ?? {
      chassis: m.chassis.trim(),
      count: 0,
      models: new Set<string>()
    };
    existing.count += 1;
    if (m.model) existing.models.add(m.model.trim().toLowerCase());
    map.set(key, existing);
  }
  return map;
}

function resolveChassisName(
  rawChassis: string,
  aliasHint: string | undefined,
  recommendedHint: string | undefined,
  lookup: Map<string, { chassis: string; count: number; models: Set<string> }>
): { chassis: string; status: 'matched' | 'alias' | 'unknown'; variantCount: number } {
  const clean = rawChassis.trim();
  const key = clean.toLowerCase();

  // 1. Known IS/Clan reporting-name alias table (checked first so e.g. "Mad Cat" resolves to 19-variant "Timber Wolf")
  const aliasTarget = CHASSIS_ALIAS_MAP[key];
  if (aliasTarget) {
    const hit = lookup.get(aliasTarget.toLowerCase());
    if (hit) {
      return { chassis: hit.chassis, status: 'alias', variantCount: hit.count };
    }
  }

  // 2. Direct exact catalog match
  const exact = lookup.get(key);
  if (exact) {
    return { chassis: exact.chassis, status: 'matched', variantCount: exact.count };
  }

  // 3. Check alias / recommended hint columns (e.g. "Hellbringer F / B / A" or "Hel")
  const hintTexts = [recommendedHint, aliasHint].filter(Boolean) as string[];
  for (const hint of hintTexts) {
    const lowerHint = hint.toLowerCase();
    // Try longest matching chassis name contained in hint
    let best: { chassis: string; count: number } | null = null;
    for (const [cKey, entry] of lookup.entries()) {
      if (cKey.length >= 4 && lowerHint.includes(cKey)) {
        if (!best || cKey.length > best.chassis.length) {
          best = entry;
        }
      }
    }
    if (best) {
      return { chassis: best.chassis, status: 'alias', variantCount: best.count };
    }
  }

  // 4. Case-insensitive normalized match (strip hyphens/spaces)
  const compact = key.replace(/[\s\-_']/g, '');
  for (const [cKey, entry] of lookup.entries()) {
    if (cKey.replace(/[\s\-_']/g, '') === compact) {
      return { chassis: entry.chassis, status: 'alias', variantCount: entry.count };
    }
  }

  return { chassis: clean, status: 'unknown', variantCount: 0 };
}

function isHeaderRow(cells: string[]): boolean {
  const joined = cells.map((c) => c.toLowerCase()).join('|');
  return (
    /(^|\|)(mech|chassis|name|unit|modell)(\||$)/.test(joined) ||
    joined.includes('forcepack') ||
    joined.includes('tonnage') ||
    joined.includes('gewichts')
  );
}

/**
 * Parses either a structured CSV table (like the user's 35-mech collection sheet)
 * OR a simple line-by-line text list (`2x Warhammer`, `Timber Wolf (Prime)`, `Atlas, 2`).
 */
export function parseHangarImportText(
  rawInput: string,
  catalog: MechCatalogSummary[]
): HangarImportResult {
  const cleanedText = rawInput.replace(/^\uFEFF/, '').trim();
  if (!cleanedText) {
    return {
      format: 'text',
      items: [],
      matchedCount: 0,
      aliasCount: 0,
      unknownCount: 0,
      totalMinis: 0
    };
  }

  const lookup = buildCatalogLookup(catalog);
  const rawLines = cleanedText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#'));

  if (rawLines.length === 0) {
    return {
      format: 'text',
      items: [],
      matchedCount: 0,
      aliasCount: 0,
      unknownCount: 0,
      totalMinis: 0
    };
  }

  const firstLine = rawLines[0];
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const delimiter = semiCount > commaCount ? ';' : ',';
  const firstCells = parseCsvRow(firstLine, delimiter);
  const looksLikeCsvHeader = firstCells.length >= 2 && isHeaderRow(firstCells);

  const items: HangarImportPreviewItem[] = [];

  if (looksLikeCsvHeader) {
    const headers = firstCells.map((h) => h.trim().toLowerCase());
    const findCol = (...patterns: RegExp[]) =>
      headers.findIndex((h) => patterns.some((p) => p.test(h)));

    const colMech = findCol(/^(mech|chassis|name|unit|modell)$/, /mech|chassis/);
    const colQty = findCol(/^(qty|quantity|anzahl|menge|count|stück|stueck)$/);
    const colAlias = findCol(/^alias$/);
    const colPack = findCol(/forcepack|pack|box_name|quelle|source/);
    const colBoxVar = findCol(/box_variante|variante|variant|model/);
    const colRecVar = findCol(/empfohlen|recommended/);
    const colPaint = findCol(/bemal|paint|status/);
    const colNotes = findCol(/hinweis|note|kommentar/);

    for (let i = 1; i < rawLines.length; i++) {
      const cells = parseCsvRow(rawLines[i], delimiter);
      const rawName = (colMech >= 0 ? cells[colMech] : cells[0])?.trim() ?? '';
      if (!rawName) continue;

      const qtyStr = colQty >= 0 ? cells[colQty] : '1';
      const parsedQty = Number.parseInt(qtyStr || '1', 10);
      const quantity = Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : 1;

      const aliasVal = colAlias >= 0 ? cells[colAlias]?.trim() : undefined;
      const packSource = colPack >= 0 ? cells[colPack]?.trim() || undefined : undefined;
      const boxVar = colBoxVar >= 0 ? cells[colBoxVar]?.trim() : undefined;
      const recVar = colRecVar >= 0 ? cells[colRecVar]?.trim() : undefined;
      const paint = colPaint >= 0 ? cells[colPaint]?.trim() : undefined;
      const extraNotes = colNotes >= 0 ? cells[colNotes]?.trim() : undefined;

      const resolved = resolveChassisName(rawName, aliasVal, recVar, lookup);

      const noteParts: string[] = [];
      if (resolved.status === 'alias' && rawName.toLowerCase() !== resolved.chassis.toLowerCase()) {
        noteParts.push(`Mini: ${rawName}`);
      }
      if (aliasVal) noteParts.push(`Alias: ${aliasVal}`);
      if (recVar) noteParts.push(`Empfohlen: ${recVar}`);
      else if (boxVar) noteParts.push(`Box: ${boxVar}`);
      if (paint) noteParts.push(paint);
      if (extraNotes) noteParts.push(extraNotes);

      const notes = noteParts.length > 0 ? noteParts.join(' • ') : undefined;
      const statusText = `${paint ?? ''} ${extraNotes ?? ''}`.toLowerCase();
      const underConstruction =
        /\b(unbemalt|unpainted|under construction|werft|n\/a|wip|in box)\b/.test(
          statusText
        );

      const miniature: PhysicalMiniature = {
        id: makeImportId(resolved.chassis, i),
        chassis: resolved.chassis,
        quantity,
        allowAnyVariant: true,
        packSource,
        notes,
        ...(underConstruction ? { underConstruction: true } : {})
      };

      items.push({
        lineNumber: i + 1,
        rawName,
        resolvedChassis: resolved.chassis,
        status: resolved.status,
        quantity,
        allowAnyVariant: true,
        packSource,
        notes,
        variantCount: resolved.variantCount,
        miniature
      });
    }

    return summarizeImport('csv', items);
  }

  // Plain text list mode: e.g. "2x Warhammer", "Timber Wolf (Prime)", "Atlas, 2", "1 Marauder"
  for (let i = 0; i < rawLines.length; i++) {
    let line = rawLines[i];
    // Strip leading bullets or numbering like "1. " or "- " or "* "
    line = line.replace(/^(\d+[.)]\s+|[-*•]\s+)/, '').trim();
    if (!line) continue;

    let quantity = 1;
    let exactModel: string | undefined;
    let allowAnyVariant = true;

    // Leading quantity: "2x Warhammer", "2× Warhammer", "2 Warhammer"
    const leadQty = line.match(/^(\d+)\s*[x×]\s+(.+)$/i);
    if (leadQty) {
      quantity = Math.max(1, Number.parseInt(leadQty[1], 10) || 1);
      line = leadQty[2].trim();
    } else {
      // Trailing CSV-like quantity: "Atlas, 2" or "Atlas; 2" or "Atlas x2"
      const trailQty = line.match(/^(.+?)\s*(?:[,;]\s*|\s+[x×]\s*)(\d+)$/i);
      if (trailQty) {
        line = trailQty[1].trim();
        quantity = Math.max(1, Number.parseInt(trailQty[2], 10) || 1);
      }
    }

    // Optional parenthesized model: "Atlas (AS7-D)" or "Timber Wolf (Prime)"
    const parenMatch = line.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    const rawName = parenMatch ? parenMatch[1].trim() : line;
    const parenText = parenMatch ? parenMatch[2].trim() : undefined;

    const resolved = resolveChassisName(rawName, parenText, undefined, lookup);

    // Only lock exactModel if parenthesized text matches a real model of this chassis
    if (parenText) {
      const entry = lookup.get(resolved.chassis.toLowerCase());
      if (entry && entry.models.has(parenText.toLowerCase())) {
        exactModel = parenText;
        allowAnyVariant = false;
      }
    }

    const notes =
      parenText && !exactModel
        ? `Hinweis: ${parenText}`
        : resolved.status === 'alias'
          ? `Importiert als: ${rawName}`
          : undefined;

    const miniature: PhysicalMiniature = {
      id: makeImportId(resolved.chassis, i),
      chassis: resolved.chassis,
      quantity,
      exactModel,
      allowAnyVariant,
      notes
    };

    items.push({
      lineNumber: i + 1,
      rawName,
      resolvedChassis: resolved.chassis,
      status: resolved.status,
      quantity,
      exactModel,
      allowAnyVariant,
      notes,
      variantCount: resolved.variantCount,
      miniature
    });
  }

  return summarizeImport('text', items);
}

function summarizeImport(
  format: 'csv' | 'text',
  items: HangarImportPreviewItem[]
): HangarImportResult {
  let matchedCount = 0;
  let aliasCount = 0;
  let unknownCount = 0;
  let totalMinis = 0;

  for (const item of items) {
    totalMinis += item.quantity;
    if (item.status === 'matched') matchedCount++;
    else if (item.status === 'alias') aliasCount++;
    else unknownCount++;
  }

  return {
    format,
    items,
    matchedCount,
    aliasCount,
    unknownCount,
    totalMinis
  };
}

function escapeCsvCell(value: string | number | undefined): string {
  const s = value === undefined || value === null ? '' : String(value);
  if (/[",\r\n]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/** Exports the user's current Hangar back to clean UTF-8 CSV. */
export function exportHangarCsv(hangar: PhysicalMiniature[]): string {
  const header = 'Nr,Mech,Anzahl,ForcePack,Exakte_Variante,Alle_Varianten,Status,Hinweise';
  const rows = hangar.map((m, idx) =>
    [
      idx + 1,
      escapeCsvCell(m.chassis),
      m.quantity,
      escapeCsvCell(m.packSource),
      escapeCsvCell(m.exactModel),
      m.allowAnyVariant ? 'Ja' : 'Nein',
      m.underConstruction ? 'Under Construction' : 'Einsatzbereit',
      escapeCsvCell(m.notes)
    ].join(',')
  );
  return [header, ...rows].join('\n');
}
