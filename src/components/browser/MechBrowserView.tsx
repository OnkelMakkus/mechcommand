import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Calendar,
  Check,
  ChevronDown,
  Download,
  FileUp,
  Filter,
  Footprints,
  Plus,
  Search,
  Shield,
  Sparkles,
  Upload,
  Wrench,
  X
} from 'lucide-react';
import type {
  EraTag,
  MechCatalogSummary,
  MechRecord,
  TechBase,
  WeightClass
} from '../../types/mech';
import { ERA_YEAR_PRESETS, type PhysicalMiniature } from '../../types/hangar';
import { matchesYearFilter } from '../../engine/matchmaker';
import { exportMtf, parseMtf } from '../../engine/mtf';
import { exportMul, parseMul } from '../../engine/mul';
import { useI18n } from '../../i18n/I18nContext';

// Keep tree-shakeable reference so sibling engine utilities are cleanly validated & available
export const BROWSER_IMPORT_VALIDATORS = {
  parseMtf,
  exportMtf,
  parseMul,
  exportMul
};

export interface MechBrowserViewProps {
  catalog: MechCatalogSummary[];
  customMechs: MechRecord[];
  hangar: PhysicalMiniature[];
  onAddToCombat: (
    mechId: string,
    team: 'A' | 'B',
    customMech?: MechRecord
  ) => Promise<void>;
  onCloneToLab: (mechId: string, customMech?: MechRecord) => Promise<void>;
  onImportMtfFile: (fileText: string) => Promise<void>;
  onImportMulFile: (fileText: string) => Promise<void>;
  onExportMtf: (mechId: string, customMech?: MechRecord) => Promise<void>;
  onAddToHangar: (chassis: string) => void;
}

const PAGE_SIZE = 40;
const YEAR_FLOOR = 2439;
const YEAR_CEILING = 3155;

const WEIGHT_CLASSES: Array<{
  id: WeightClass | 'ALL';
  en: string;
  de: string;
}> = [
  { id: 'ALL', en: 'All Classes', de: 'Alle Klassen' },
  { id: 'Light', en: 'Light (20–35t)', de: 'Leicht (20–35t)' },
  { id: 'Medium', en: 'Medium (40–55t)', de: 'Mittel (40–55t)' },
  { id: 'Heavy', en: 'Heavy (60–75t)', de: 'Schwer (60–75t)' },
  { id: 'Assault', en: 'Assault (80–100t)', de: 'Sturm (80–100t)' }
];

const TECH_BASES: Array<{ id: TechBase | 'ALL'; en: string; de: string }> = [
  { id: 'ALL', en: 'All Tech Bases', de: 'Alle Techs' },
  { id: 'Inner Sphere', en: 'Inner Sphere', de: 'Inner Sphere' },
  { id: 'Clan', en: 'Clan', de: 'Clan' },
  { id: 'Mixed', en: 'Mixed', de: 'Mixed' }
];

const ERAS: Array<EraTag | 'ALL'> = [
  'ALL',
  'Star League',
  'Succession Wars',
  'Clan Invasion',
  'Civil War',
  'Jihad',
  'Dark Age',
  'ilClan'
];

type SortField =
  | 'name'
  | 'bv2_asc'
  | 'bv2_desc'
  | 'tonnage_asc'
  | 'tonnage_desc'
  | 'year_asc'
  | 'year_desc';

export const MechBrowserView: React.FC<MechBrowserViewProps> = ({
  catalog,
  customMechs,
  hangar,
  onAddToCombat,
  onCloneToLab,
  onImportMtfFile,
  onImportMulFile,
  onExportMtf,
  onAddToHangar
}) => {
  const { lang, tr } = useI18n();
  const numLocale = lang === 'de' ? 'de-DE' : 'en-US';
  const [searchQuery, setSearchQuery] = useState('');
  const [techFilter, setTechFilter] = useState<TechBase | 'ALL'>('ALL');
  const [eraFilter, setEraFilter] = useState<EraTag | 'ALL'>('ALL');
  const [weightFilter, setWeightFilter] = useState<WeightClass | 'ALL'>('ALL');
  const [bvMin, setBvMin] = useState<string>('');
  const [bvMax, setBvMax] = useState<string>('');
  const [yearMin, setYearMin] = useState<string>('');
  const [yearMax, setYearMax] = useState<string>('');
  const [includeEarlierYears, setIncludeEarlierYears] = useState<boolean>(false);
  const [onlyMyMiniatures, setOnlyMyMiniatures] = useState(false);
  const [onlyCustomMechs, setOnlyCustomMechs] = useState(false);
  const [sortBy, setSortBy] = useState<SortField>('name');
  const [showFiltersMobile, setShowFiltersMobile] = useState(false);

  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);
  const [statusFeedback, setStatusFeedback] = useState<{
    type: 'ok' | 'err';
    msg: string;
  } | null>(null);
  const [recentActionKey, setRecentActionKey] = useState<string | null>(null);

  const mtfInputRef = useRef<HTMLInputElement | null>(null);
  const mulInputRef = useRef<HTMLInputElement | null>(null);

  // Reset pagination whenever filters change
  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [
    searchQuery,
    techFilter,
    eraFilter,
    weightFilter,
    bvMin,
    bvMax,
    yearMin,
    yearMax,
    includeEarlierYears,
    onlyMyMiniatures,
    onlyCustomMechs,
    sortBy
  ]);

  const customMechMap = useMemo(() => {
    const map = new Map<string, MechRecord>();
    for (const cm of customMechs) {
      map.set(cm.id, cm);
    }
    return map;
  }, [customMechs]);

  // Convert customMechs to MechCatalogSummary & combine with catalog
  const combinedList = useMemo<MechCatalogSummary[]>(() => {
    const customSummaries: MechCatalogSummary[] = customMechs.map((cm) => {
      const totalArmor = Object.values(cm.armor).reduce((s, v) => s + v, 0);
      const counts = new Map<string, number>();
      for (const w of cm.weapons) {
        counts.set(w.name, (counts.get(w.name) || 0) + 1);
      }
      const weaponSummary = Array.from(counts.entries()).map(([name, qty]) =>
        qty > 1 ? `${qty}× ${name}` : name
      );

      return {
        id: cm.id,
        chassis: cm.chassis,
        model: cm.model,
        fullName: cm.fullName,
        tonnage: cm.tonnage,
        weightClass: cm.weightClass,
        config: cm.config,
        techBase: cm.techBase,
        rulesLevel: cm.rulesLevel,
        era: cm.era,
        year: cm.year,
        role: cm.role,
        bv2: cm.bv2,
        walkMP: cm.walkMP,
        jumpMP: cm.jumpMP,
        totalArmor,
        weaponSummary,
        isCustom: true
      };
    });

    const customIds = new Set(customSummaries.map((c) => c.id));
    const standardCatalog = catalog.filter((c) => !customIds.has(c.id));
    return [...customSummaries, ...standardCatalog];
  }, [catalog, customMechs]);

  // Owned miniature lookup map: chassisLower -> { totalQty, allowAny, exactModels }
  const ownedChassisMap = useMemo(() => {
    const map = new Map<
      string,
      { qty: number; allowAny: boolean; exactModels: Set<string> }
    >();
    for (const mini of hangar) {
      if (mini.quantity <= 0) continue;
      const key = mini.chassis.trim().toLowerCase();
      const entry = map.get(key) ?? {
        qty: 0,
        allowAny: false,
        exactModels: new Set<string>()
      };
      entry.qty += mini.quantity;
      if (mini.allowAnyVariant || !mini.exactModel) {
        entry.allowAny = true;
      } else if (mini.exactModel) {
        entry.exactModels.add(mini.exactModel.trim().toLowerCase());
      }
      map.set(key, entry);
    }
    return map;
  }, [hangar]);

  const filteredMechs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const minBvNum = bvMin.trim() ? Number(bvMin) : null;
    const maxBvNum = bvMax.trim() ? Number(bvMax) : null;
    const minYearNum = yearMin.trim() ? Number(yearMin) : undefined;
    const maxYearNum = yearMax.trim() ? Number(yearMax) : undefined;
    const hasYearWindow =
      (minYearNum !== undefined && !Number.isNaN(minYearNum)) ||
      (maxYearNum !== undefined && !Number.isNaN(maxYearNum));

    const result = combinedList.filter((m) => {
      if (onlyCustomMechs && !m.isCustom) return false;

      if (onlyMyMiniatures) {
        const owned = ownedChassisMap.get(m.chassis.trim().toLowerCase());
        if (!owned) return false;
        if (
          !owned.allowAny &&
          !owned.exactModels.has(m.model.trim().toLowerCase())
        ) {
          return false;
        }
      }

      if (techFilter !== 'ALL' && m.techBase !== techFilter) return false;
      if (eraFilter !== 'ALL' && m.era !== eraFilter) return false;
      if (weightFilter !== 'ALL' && m.weightClass !== weightFilter) {
        return false;
      }

      if (
        hasYearWindow &&
        !matchesYearFilter(m.year, {
          yearMin: minYearNum,
          yearMax: maxYearNum,
          includeEarlierYears
        })
      ) {
        return false;
      }

      if (minBvNum !== null && !Number.isNaN(minBvNum) && m.bv2 < minBvNum) {
        return false;
      }
      if (maxBvNum !== null && !Number.isNaN(maxBvNum) && m.bv2 > maxBvNum) {
        return false;
      }

      if (q) {
        const inName = m.fullName.toLowerCase().includes(q);
        const inChassis = m.chassis.toLowerCase().includes(q);
        const inModel = m.model.toLowerCase().includes(q);
        const inYear = String(m.year).includes(q);
        const inRole = m.role ? m.role.toLowerCase().includes(q) : false;
        const inWeapons = m.weaponSummary.some((w) =>
          w.toLowerCase().includes(q)
        );
        if (
          !inName &&
          !inChassis &&
          !inModel &&
          !inYear &&
          !inRole &&
          !inWeapons
        ) {
          return false;
        }
      }

      return true;
    });

    result.sort((a, b) => {
      switch (sortBy) {
        case 'bv2_asc':
          return a.bv2 - b.bv2;
        case 'bv2_desc':
          return b.bv2 - a.bv2;
        case 'tonnage_asc':
          return a.tonnage - b.tonnage || a.fullName.localeCompare(b.fullName);
        case 'tonnage_desc':
          return b.tonnage - a.tonnage || a.fullName.localeCompare(b.fullName);
        case 'year_asc':
          return a.year - b.year || a.fullName.localeCompare(b.fullName);
        case 'year_desc':
          return b.year - a.year || a.fullName.localeCompare(b.fullName);
        case 'name':
        default:
          return a.fullName.localeCompare(b.fullName);
      }
    });

    return result;
  }, [
    bvMax,
    bvMin,
    combinedList,
    eraFilter,
    includeEarlierYears,
    onlyCustomMechs,
    onlyMyMiniatures,
    ownedChassisMap,
    searchQuery,
    sortBy,
    techFilter,
    weightFilter,
    yearMax,
    yearMin
  ]);

  const visibleMechs = useMemo(
    () => filteredMechs.slice(0, visibleCount),
    [filteredMechs, visibleCount]
  );

  const flashAction = (key: string) => {
    setRecentActionKey(key);
    setTimeout(() => {
      setRecentActionKey((prev) => (prev === key ? null : prev));
    }, 1200);
  };

  const handleMtfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setStatusFeedback(null);

    try {
      let importedCount = 0;
      for (const file of Array.from(files)) {
        const text = await file.text();
        const parsed = parseMtf(text);
        if (!parsed || !parsed.chassis) {
          throw new Error(
            tr(
              `Invalid MTF structure in ${file.name}`,
              `Ungültige MTF-Struktur in ${file.name}`
            )
          );
        }
        await onImportMtfFile(text);
        importedCount += 1;
      }
      setStatusFeedback({
        type: 'ok',
        msg: tr(
          `Successfully imported ${importedCount} .mtf BattleMech file(s)!`,
          `${importedCount} .mtf BattleMech-Datei(en) erfolgreich importiert!`
        )
      });
    } catch (err) {
      setStatusFeedback({
        type: 'err',
        msg:
          err instanceof Error
            ? tr(
                `MTF import failed: ${err.message}`,
                `MTF-Import fehlgeschlagen: ${err.message}`
              )
            : tr('MTF import failed.', 'MTF-Import fehlgeschlagen.')
      });
    } finally {
      e.target.value = '';
    }
  };

  const handleMulUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusFeedback(null);

    try {
      const text = await file.text();
      const units = parseMul(text);
      if (!units || units.length === 0) {
        throw new Error(
          tr(
            'No valid BattleMech units found in the .mul file.',
            'Keine gültigen BattleMech-Einheiten in der .mul Datei gefunden.'
          )
        );
      }
      await onImportMulFile(text);
      setStatusFeedback({
        type: 'ok',
        msg: tr(
          `Imported .mul force list with ${units.length} unit(s)!`,
          `.mul Truppenliste mit ${units.length} Einheit(en) importiert!`
        )
      });
    } catch (err) {
      setStatusFeedback({
        type: 'err',
        msg:
          err instanceof Error
            ? tr(
                `MUL import failed: ${err.message}`,
                `MUL-Import fehlgeschlagen: ${err.message}`
              )
            : tr('MUL import failed.', 'MUL-Import fehlgeschlagen.')
      });
    } finally {
      e.target.value = '';
    }
  };

  const applyYearPreset = (presetId: string) => {
    if (presetId === 'all') {
      setYearMin('');
      setYearMax('');
      setEraFilter('ALL');
      return;
    }
    const found = ERA_YEAR_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setYearMin(String(found.yearMin));
    setYearMax(String(found.yearMax));
    setEraFilter('ALL');
  };

  const resetAllFilters = () => {
    setSearchQuery('');
    setTechFilter('ALL');
    setEraFilter('ALL');
    setWeightFilter('ALL');
    setBvMin('');
    setBvMax('');
    setYearMin('');
    setYearMax('');
    setIncludeEarlierYears(false);
    setOnlyMyMiniatures(false);
    setOnlyCustomMechs(false);
  };

  const hasActiveFilter =
    Boolean(searchQuery.trim()) ||
    techFilter !== 'ALL' ||
    eraFilter !== 'ALL' ||
    weightFilter !== 'ALL' ||
    Boolean(bvMin.trim()) ||
    Boolean(bvMax.trim()) ||
    Boolean(yearMin.trim()) ||
    Boolean(yearMax.trim()) ||
    onlyMyMiniatures ||
    onlyCustomMechs;

  return (
    <div className="space-y-4 pb-10">
      {/* File Import Bar (.mtf & .mul) */}
      <div className="bg-cockpit-panel border border-cockpit-border rounded-xl p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <FileUp className="w-5 h-5 text-amber-400 shrink-0" />
          <div>
            <div className="text-sm font-bold text-slate-100">
              {tr(
                'Import .mtf / .mul (MegaMekLab / MekBay)',
                'MegaMekLab / MekBay Datei-Import'
              )}
            </div>
            <div className="text-xs text-slate-400">
              {tr('Import individual ', 'Importiere einzelne ')}
              <code className="text-amber-300">.mtf</code>
              {tr(
                ' BattleMechs or complete ',
                ' BattleMechs oder komplette '
              )}
              <code className="text-cyan-300">.mul</code>
              {tr(' Lances / Stars', ' Lanzen/Sterne')}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={mtfInputRef}
            type="file"
            accept=".mtf,.txt"
            multiple
            onChange={handleMtfUpload}
            className="hidden"
          />
          <input
            ref={mulInputRef}
            type="file"
            accept=".mul,.xml"
            onChange={handleMulUpload}
            className="hidden"
          />

          <button
            type="button"
            onClick={() => mtfInputRef.current?.click()}
            className="min-h-[44px] px-3.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/50 text-amber-300 text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors"
          >
            <Upload className="w-4 h-4" />
            <span>{tr('Import .mtf Mech', '.mtf Einzel-Mech laden')}</span>
          </button>

          <button
            type="button"
            onClick={() => mulInputRef.current?.click()}
            className="min-h-[44px] px-3.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 text-cyan-300 text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors"
          >
            <Upload className="w-4 h-4" />
            <span>{tr('Import .mul Force List', '.mul Truppenliste laden')}</span>
          </button>
        </div>
      </div>

      {statusFeedback && (
        <div
          className={`rounded-xl border px-4 py-3 flex items-center justify-between gap-3 text-sm ${
            statusFeedback.type === 'ok'
              ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
              : 'bg-red-500/15 border-red-500/40 text-red-200'
          }`}
        >
          <span>{statusFeedback.msg}</span>
          <button
            type="button"
            aria-label={tr('Dismiss message', 'Meldung schließen')}
            onClick={() => setStatusFeedback(null)}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Search & Filters Panel */}
      <div className="bg-cockpit-panel border border-cockpit-border rounded-xl p-4 space-y-3.5 shadow-lg">
        {/* Search Row */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-5 h-5 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tr(
                'Search chassis, model, year, weapon, or role (e.g. WHM-6R, 3050, Timber Wolf)...',
                'Suche Chassis, Modell, Jahr, Waffe oder Rolle (z. B. WHM-6R, 3050, Timber Wolf)...'
              )}
              className="w-full min-h-[46px] pl-11 pr-10 rounded-lg bg-cockpit-bg border border-cockpit-border text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label={tr('Clear search', 'Suche löschen')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortField)}
              aria-label={tr('Sort order', 'Sortierung')}
              className="min-h-[46px] px-3 rounded-lg bg-cockpit-bg border border-cockpit-border text-sm text-slate-200 focus:outline-none focus:border-cyan-400"
            >
              <option value="name">{tr('Name (A–Z)', 'Name (A–Z)')}</option>
              <option value="bv2_asc">
                {tr('BV2 (Low → High)', 'BV2 aufsteigend')}
              </option>
              <option value="bv2_desc">
                {tr('BV2 (High → Low)', 'BV2 absteigend')}
              </option>
              <option value="tonnage_asc">
                {tr('Tonnage (20t → 100t)', 'Tonnage (20t → 100t)')}
              </option>
              <option value="tonnage_desc">
                {tr('Tonnage (100t → 20t)', 'Tonnage (100t → 20t)')}
              </option>
              <option value="year_asc">
                {tr('Intro Year (Oldest first)', 'Einführungsjahr (älteste zuerst)')}
              </option>
              <option value="year_desc">
                {tr('Intro Year (Newest first)', 'Einführungsjahr (neueste zuerst)')}
              </option>
            </select>

            <button
              type="button"
              onClick={() => setShowFiltersMobile((v) => !v)}
              className="lg:hidden min-h-[46px] px-3.5 rounded-lg bg-cockpit-card border border-cockpit-border text-slate-200 font-semibold flex items-center gap-1.5"
            >
              <Filter className="w-4 h-4 text-amber-400" />
              <span>{tr('Filters', 'Filter')}</span>
            </button>
          </div>
        </div>

        {/* Quick Toggle Chips (Always visible) */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOnlyMyMiniatures((v) => !v)}
            className={`min-h-[44px] px-3.5 rounded-lg border text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors ${
              onlyMyMiniatures
                ? 'bg-amber-500 text-slate-950 border-amber-400'
                : 'bg-cockpit-bg border-cockpit-border text-slate-300 hover:border-amber-400/50'
            }`}
          >
            <Box className="w-4 h-4" />
            <span>{tr('Only My Miniatures', 'Nur meine Miniaturen')}</span>
          </button>

          <button
            type="button"
            onClick={() => setOnlyCustomMechs((v) => !v)}
            className={`min-h-[44px] px-3.5 rounded-lg border text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors ${
              onlyCustomMechs
                ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                : 'bg-cockpit-bg border-cockpit-border text-slate-300 hover:border-cyan-400/50'
            }`}
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {tr(
                `Only Custom Mechs (${customMechs.length})`,
                `Nur Custom Mechs (${customMechs.length})`
              )}
            </span>
          </button>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="min-h-[44px] px-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-300 text-xs font-bold hover:bg-red-500/20"
            >
              {tr('Reset Filters', 'Filter zurücksetzen')}
            </button>
          )}

          <div className="ml-auto text-xs sm:text-sm text-slate-400 font-medium">
            <span className="text-amber-400 font-bold">
              {filteredMechs.length.toLocaleString(numLocale)}
            </span>{' '}
            {tr('matches', 'Treffer')}
          </div>
        </div>

        {/* Detailed Filters + Year Range (Always open on lg+, collapsible on mobile) */}
        <div
          className={`${
            showFiltersMobile ? 'block' : 'hidden lg:block'
          } space-y-3 pt-2 border-t border-cockpit-border/70`}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                {tr('Tech Base', 'Tech-Base')}
              </label>
              <select
                value={techFilter}
                onChange={(e) =>
                  setTechFilter(e.target.value as TechBase | 'ALL')
                }
                className="w-full min-h-[44px] px-3 rounded-lg bg-cockpit-bg border border-cockpit-border text-sm text-slate-200"
              >
                {TECH_BASES.map((tb) => (
                  <option key={tb.id} value={tb.id}>
                    {tr(tb.en, tb.de)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                {tr('Era (Catalog Tag)', 'Ära (Katalog-Tag)')}
              </label>
              <select
                value={eraFilter}
                onChange={(e) => setEraFilter(e.target.value as EraTag | 'ALL')}
                className="w-full min-h-[44px] px-3 rounded-lg bg-cockpit-bg border border-cockpit-border text-sm text-slate-200"
              >
                {ERAS.map((era) => (
                  <option key={era} value={era}>
                    {era === 'ALL' ? tr('All Eras', 'Alle Ären') : era}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                {tr('Weight Class', 'Gewichtsklasse')}
              </label>
              <select
                value={weightFilter}
                onChange={(e) =>
                  setWeightFilter(e.target.value as WeightClass | 'ALL')
                }
                className="w-full min-h-[44px] px-3 rounded-lg bg-cockpit-bg border border-cockpit-border text-sm text-slate-200"
              >
                {WEIGHT_CLASSES.map((wc) => (
                  <option key={wc.id} value={wc.id}>
                    {tr(wc.en, wc.de)}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                {tr('Min BV2', 'BV2 Minimum')}
              </label>
              <input
                type="number"
                min={0}
                step={100}
                value={bvMin}
                onChange={(e) => setBvMin(e.target.value)}
                placeholder={tr('e.g. 800', 'z. B. 800')}
                className="w-full min-h-[44px] px-3 rounded-lg bg-cockpit-bg border border-cockpit-border text-sm text-slate-200 placeholder-slate-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                {tr('Max BV2', 'BV2 Maximum')}
              </label>
              <input
                type="number"
                min={0}
                step={100}
                value={bvMax}
                onChange={(e) => setBvMax(e.target.value)}
                placeholder={tr('e.g. 2500', 'z. B. 2500')}
                className="w-full min-h-[44px] px-3 rounded-lg bg-cockpit-bg border border-cockpit-border text-sm text-slate-200 placeholder-slate-500"
              />
            </div>
          </div>

          {/* Year Range Filter Row (2439–3151+) */}
          <div className="bg-cockpit-bg/60 border border-cockpit-border rounded-xl p-3 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-300">
                <Calendar className="w-4 h-4 text-amber-400" />
                <span>
                  {tr(
                    `Year Range (${YEAR_FLOOR}–3151+)`,
                    `Jahres-Zeitfenster (${YEAR_FLOOR}–3151+)`
                  )}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setIncludeEarlierYears((v) => !v)}
                className={`min-h-[44px] px-3 rounded-lg border text-xs font-bold transition-colors ${
                  includeEarlierYears
                    ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                    : 'bg-cockpit-panel border-cockpit-border text-slate-300'
                }`}
              >
                {tr(
                  'Include earlier chassis (before From Year):',
                  'Ältere Chassis vor Von-Jahr zulassen:'
                )}{' '}
                {includeEarlierYears ? tr('ON', 'EIN') : tr('OFF (Strict)', 'AUS (Strikt)')}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="number"
                min={YEAR_FLOOR}
                max={YEAR_CEILING}
                value={yearMin}
                onChange={(e) => setYearMin(e.target.value)}
                placeholder={tr('From Year (e.g. 3025)', 'Von Jahr (z. B. 3025)')}
                aria-label={tr('From Year', 'Von Jahr')}
                className="w-40 min-h-[44px] px-3 rounded-lg bg-cockpit-panel border border-cockpit-border text-sm text-slate-200 placeholder-slate-500"
              />
              <span className="text-slate-400 font-bold">–</span>
              <input
                type="number"
                min={YEAR_FLOOR}
                max={YEAR_CEILING}
                value={yearMax}
                onChange={(e) => setYearMax(e.target.value)}
                placeholder={tr('To Year (e.g. 3052)', 'Bis Jahr (z. B. 3052)')}
                aria-label={tr('To Year', 'Bis Jahr')}
                className="w-40 min-h-[44px] px-3 rounded-lg bg-cockpit-panel border border-cockpit-border text-sm text-amber-300 placeholder-slate-500"
              />

              <div className="flex flex-wrap gap-1.5">
                {ERA_YEAR_PRESETS.map((preset) => {
                  const isActive =
                    preset.id === 'all'
                      ? !yearMin && !yearMax
                      : yearMin === String(preset.yearMin) &&
                        yearMax === String(preset.yearMax);
                  const presetLabel =
                    preset.id === 'all'
                      ? tr('All Years', 'Alle Jahre')
                      : preset.label;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => applyYearPreset(preset.id)}
                      className={`min-h-[44px] px-2.5 rounded-lg text-xs font-bold border transition-colors ${
                        isActive
                          ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                          : 'bg-cockpit-panel border-cockpit-border text-slate-300 hover:border-amber-400/50'
                      }`}
                    >
                      {presetLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Paginated Mech Cards Grid (40 at a time for 60fps mobile scroll) */}
      {visibleMechs.length === 0 ? (
        <div className="bg-cockpit-panel border border-cockpit-border rounded-xl p-8 text-center space-y-3">
          <p className="text-slate-300 font-semibold">
            {tr(
              'No BattleMechs found matching these filters.',
              'Keine BattleMechs für diese Filterkombination gefunden.'
            )}
          </p>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="min-h-[44px] px-4 rounded-lg bg-amber-500 text-slate-950 font-bold"
            >
              {tr('Reset All Filters', 'Alle Filter zurücksetzen')}
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {visibleMechs.map((mech) => {
              const customRecord = mech.isCustom
                ? customMechMap.get(mech.id)
                : undefined;
              const ownedInfo = ownedChassisMap.get(
                mech.chassis.trim().toLowerCase()
              );
              const runMp = Math.ceil(mech.walkMP * 1.5);

              return (
                <div
                  key={mech.id}
                  className="bg-cockpit-panel border border-cockpit-border hover:border-slate-500/70 rounded-xl p-4 flex flex-col justify-between gap-3 shadow transition-colors"
                >
                  <div className="space-y-2.5">
                    {/* Top Row: Chassis/Model & BV2 */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center flex-wrap gap-1.5">
                          <h3 className="text-base font-extrabold text-slate-100 leading-tight">
                            {mech.chassis}
                          </h3>
                          <span className="text-sm font-bold text-amber-400">
                            {mech.model}
                          </span>
                          <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-cockpit-bg border border-cockpit-border text-amber-200">
                            {mech.year}
                          </span>
                          {mech.isCustom && (
                            <span className="text-[10px] uppercase font-extrabold px-1.5 py-0.5 rounded bg-cyan-500/20 border border-cyan-400/50 text-cyan-300">
                              Custom
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          {mech.tonnage}t {mech.weightClass} • {mech.techBase} •{' '}
                          {mech.era}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-lg font-extrabold text-emerald-400 leading-none">
                          {mech.bv2.toLocaleString(numLocale)}
                        </div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mt-0.5">
                          BV2
                        </div>
                      </div>
                    </div>

                    {/* Movement & Armor Stats Strip */}
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div className="bg-cockpit-bg border border-cockpit-border rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                        <Footprints className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                        <span className="font-bold text-slate-200">
                          {mech.walkMP}/{runMp}/{mech.jumpMP}
                        </span>
                      </div>

                      <div className="bg-cockpit-bg border border-cockpit-border rounded-lg px-2.5 py-1.5 flex items-center gap-1.5">
                        <Shield className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        <span className="font-bold text-slate-200">
                          {mech.totalArmor} {tr('Arm.', 'Pz.')}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          onAddToHangar(mech.chassis);
                          flashAction(`hangar-${mech.id}`);
                        }}
                        title={tr(
                          'Add 1 miniature of this chassis to Hangar',
                          '1 Miniatur dieses Chassis zum Hangar hinzufügen'
                        )}
                        className={`min-h-[38px] rounded-lg px-2 py-1.5 border flex items-center justify-center gap-1 font-bold transition-colors ${
                          ownedInfo
                            ? 'bg-amber-500/15 border-amber-500/40 text-amber-300 hover:bg-amber-500/25'
                            : 'bg-cockpit-bg border-cockpit-border text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {recentActionKey === `hangar-${mech.id}` ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span>+1 Mini</span>
                          </>
                        ) : ownedInfo ? (
                          <span>📦 {ownedInfo.qty}× Mini</span>
                        ) : (
                          <span>+ {tr('Hangar', 'Hangar')}</span>
                        )}
                      </button>
                    </div>

                    {/* Top Weapons Pills */}
                    {mech.weaponSummary && mech.weaponSummary.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {mech.weaponSummary.slice(0, 6).map((w, idx) => (
                          <span
                            key={`${mech.id}-w-${idx}`}
                            className="text-[11px] px-2 py-0.5 rounded bg-cockpit-card border border-cockpit-border text-slate-300"
                          >
                            {w}
                          </span>
                        ))}
                        {mech.weaponSummary.length > 6 && (
                          <span className="text-[11px] px-1.5 py-0.5 text-slate-400">
                            +{mech.weaponSummary.length - 6} {tr('more', 'weitere')}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Action Buttons (>= 44px touch height) */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-cockpit-border/70">
                    <button
                      type="button"
                      onClick={async () => {
                        await onAddToCombat(mech.id, 'A', customRecord);
                        flashAction(`teamA-${mech.id}`);
                      }}
                      className="min-h-[44px] px-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center justify-center gap-1 transition-colors"
                    >
                      {recentActionKey === `teamA-${mech.id}` ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" />
                      )}
                      <span>Team A</span>
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        await onAddToCombat(mech.id, 'B', customRecord);
                        flashAction(`teamB-${mech.id}`);
                      }}
                      className="min-h-[44px] px-2 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-300 text-xs font-bold flex items-center justify-center gap-1 transition-colors"
                    >
                      {recentActionKey === `teamB-${mech.id}` ? (
                        <Check className="w-4 h-4 text-emerald-400" />
                      ) : (
                        <Plus className="w-3.5 h-3.5" />
                      )}
                      <span>Team B</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onCloneToLab(mech.id, customRecord)}
                      className="min-h-[44px] px-2 rounded-lg bg-cockpit-card hover:bg-slate-700/60 border border-cockpit-border text-slate-200 text-xs font-bold flex items-center justify-center gap-1 transition-colors"
                    >
                      <Wrench className="w-3.5 h-3.5 text-cyan-400" />
                      <span>{tr('Edit in MechLab', 'Im Lab umbauen')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onExportMtf(mech.id, customRecord)}
                      className="min-h-[44px] px-2 rounded-lg bg-cockpit-bg hover:bg-cockpit-card border border-cockpit-border text-slate-300 text-xs font-bold flex items-center justify-center gap-1 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>.mtf</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Load More Pagination Button */}
          {visibleCount < filteredMechs.length && (
            <div className="pt-4 flex flex-col items-center gap-2">
              <div className="text-xs text-slate-400">
                {tr(
                  `Showing ${visibleMechs.length} of ${filteredMechs.length.toLocaleString(numLocale)} BattleMechs`,
                  `Zeige ${visibleMechs.length} von ${filteredMechs.length.toLocaleString(numLocale)} BattleMechs`
                )}
              </div>
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                className="min-h-[48px] px-6 rounded-xl bg-cockpit-panel hover:bg-cockpit-card border border-amber-500/50 text-amber-300 font-bold flex items-center gap-2 shadow-lg"
              >
                <ChevronDown className="w-5 h-5" />
                <span>
                  {tr('Load More', 'Mehr laden')} (+
                  {Math.min(PAGE_SIZE, filteredMechs.length - visibleCount)})
                </span>
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default MechBrowserView;
