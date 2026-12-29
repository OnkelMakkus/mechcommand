import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { MechCatalogSummary } from '../../types/mech';
import { DEFAULT_HANGAR_MINIATURES } from '../../data/defaultHangar';
import { exportHangarCsv, parseHangarImportText } from '../hangarImport';

const catalogPath = path.resolve(process.cwd(), 'public/data/catalog-index.json');
const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as MechCatalogSummary[];

describe('hangarImport & DEFAULT_HANGAR_MINIATURES', () => {
  it('matches all 35 personal default miniatures against the real MegaMek catalog', () => {
    expect(DEFAULT_HANGAR_MINIATURES).toHaveLength(35);
    const catalogChassis = new Set(catalog.map((m) => m.chassis.toLowerCase()));

    for (const mini of DEFAULT_HANGAR_MINIATURES) {
      expect(catalogChassis.has(mini.chassis.toLowerCase())).toBe(true);
    }
  });

  it('parses the user CSV format with BOM, quoted fields, and aliases cleanly', () => {
    const sampleCsv = `\uFEFFNr,Mech,Alias,Fraktion,Gewichtsklasse,Tonnage_t,ForcePack,Box_Variante,Empfohlene_Moderne_Variante,Bemalstatus,Hinweise
10,Atlas,,Inner Sphere,Assault,100,Inner Sphere Direct Fire Lance,Standard (z. B. AS7-D),AS7-K,Bemalt,"Record Sheets (AS7-D, AS7-K) im Notizbuch"
16,Loki Mk II,Hel (oft als Loki/Hellbringer geführt),Clan,Heavy,65,Legendary MechWarriors Pack III,Prime / A,Hellbringer F / B / A (0 A-Pods),Bemalt (gelb-violett),Exklusiv im Pack
27,Gladiator,GLD (nicht Clan Executioner!),Inner Sphere,Medium,55,Proliferation Cycle,Primitive (GLD-1R),GLD-4R / GLD-3R,Unbemalt (in Box),Foto 1000037186.jpg`;

    const result = parseHangarImportText(sampleCsv, catalog);
    expect(result.format).toBe('csv');
    expect(result.items).toHaveLength(3);
    expect(result.unknownCount).toBe(0);

    expect(result.items[0].resolvedChassis).toBe('Atlas');
    expect(result.items[0].packSource).toBe('Inner Sphere Direct Fire Lance');

    expect(result.items[1].resolvedChassis).toBe('Hellbringer');
    expect(result.items[1].status).toBe('alias');

    expect(result.items[2].resolvedChassis).toBe('Gladiator');
    expect(result.items[2].status).toBe('matched');
  });

  it('parses plain-text miniature lists with quantities, aliases, and optional exact models', () => {
    const text = `
      2x Warhammer
      1x Mad Cat (Prime)
      Atlas, 2
      - Timber Wolf
    `;
    const result = parseHangarImportText(text, catalog);
    expect(result.format).toBe('text');
    expect(result.items).toHaveLength(4);
    expect(result.totalMinis).toBe(6);

    expect(result.items[0]).toMatchObject({
      resolvedChassis: 'Warhammer',
      quantity: 2,
      status: 'matched',
      allowAnyVariant: true
    });
    expect(result.items[1]).toMatchObject({
      resolvedChassis: 'Timber Wolf',
      quantity: 1,
      status: 'alias',
      exactModel: 'Prime',
      allowAnyVariant: false
    });
    expect(result.items[2]).toMatchObject({
      resolvedChassis: 'Atlas',
      quantity: 2,
      status: 'matched'
    });
  });

  it('roundtrips hangar export to CSV cleanly', () => {
    const csv = exportHangarCsv(DEFAULT_HANGAR_MINIATURES.slice(0, 5));
    const reimported = parseHangarImportText(csv, catalog);
    expect(reimported.format).toBe('csv');
    expect(reimported.items).toHaveLength(5);
    expect(reimported.unknownCount).toBe(0);
  });
});
