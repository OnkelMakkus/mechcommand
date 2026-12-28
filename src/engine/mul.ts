import type { MechRecord } from '../types/mech';

export interface MulParsedUnit {
  chassis: string;
  model: string;
  gunnery: number;
  piloting: number;
  pilotName?: string;
}

export interface MulExportUnit {
  mech: MechRecord;
  gunnery?: number;
  piloting?: number;
  pilotName?: string;
}

function unescapeXml(value: string): string {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function parseAttributes(tagContent: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([A-Za-z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(tagContent)) !== null) {
    const key = match[1].toLowerCase();
    const rawVal = match[2] !== undefined ? match[2] : match[3] ?? '';
    attrs[key] = unescapeXml(rawVal);
  }
  return attrs;
}

/**
 * Parses MegaMek / MekBay `.mul` XML force lists.
 */
export function parseMul(xmlText: string): MulParsedUnit[] {
  const results: MulParsedUnit[] = [];
  if (!xmlText || !xmlText.trim()) return results;

  // Match either <entity ...>...</entity> or self-closing <entity .../>
  const entityRegex = /<entity\b([^>]*?)(?:\/>|>([\s\S]*?)<\/entity>)/gi;
  let match: RegExpExecArray | null;

  while ((match = entityRegex.exec(xmlText)) !== null) {
    const entityAttrs = parseAttributes(match[1] || '');
    const innerXml = match[2] || '';

    const chassis = (entityAttrs.chassis || '').trim();
    const model = (entityAttrs.model || '').trim();
    if (!chassis) continue;

    let gunnery = 4;
    let piloting = 5;
    let pilotName: string | undefined;

    const pilotMatch = /<pilot\b([^>]*?)\/?>/i.exec(innerXml);
    if (pilotMatch) {
      const pilotAttrs = parseAttributes(pilotMatch[1] || '');
      if (pilotAttrs.gunnery !== undefined) {
        const parsedG = parseInt(pilotAttrs.gunnery, 10);
        if (!Number.isNaN(parsedG)) gunnery = parsedG;
      }
      if (pilotAttrs.piloting !== undefined) {
        const parsedP = parseInt(pilotAttrs.piloting, 10);
        if (!Number.isNaN(parsedP)) piloting = parsedP;
      }
      if (pilotAttrs.name && pilotAttrs.name.trim()) {
        pilotName = pilotAttrs.name.trim();
      }
    }

    const entry: MulParsedUnit = {
      chassis,
      model,
      gunnery,
      piloting
    };
    if (pilotName !== undefined) {
      entry.pilotName = pilotName;
    }
    results.push(entry);
  }

  return results;
}

/**
 * Exports a force list to MegaMek / MekBay `.mul` XML format.
 */
export function exportMul(units: MulExportUnit[]): string {
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<unit version="0.49.19">'
  ];

  for (const unit of units) {
    const chassis = escapeXml(unit.mech.chassis);
    const model = escapeXml(unit.mech.model);
    const type = escapeXml(unit.mech.config.includes('Quad') ? 'Quad' : 'Biped');
    const gunnery = unit.gunnery ?? 4;
    const piloting = unit.piloting ?? 5;
    const pilotName = escapeXml(unit.pilotName?.trim() || 'MechWarrior');

    lines.push(`  <entity chassis="${chassis}" model="${model}" type="${type}">`);
    lines.push(
      `    <pilot name="${pilotName}" gunnery="${gunnery}" piloting="${piloting}"/>`
    );
    lines.push('  </entity>');
  }

  lines.push('</unit>');
  return lines.join('\n');
}
