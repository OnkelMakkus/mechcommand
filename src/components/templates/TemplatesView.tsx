import React, { useMemo, useState } from 'react';
import {
  Bookmark,
  Check,
  Dices,
  Layers,
  Minus,
  Play,
  Plus,
  Search,
  Share2,
  Sliders,
  Swords,
  Trash2,
  X
} from 'lucide-react';
import type { ForceTemplate, TemplateUnitEntry } from '../../types/templates';
import type {
  BalanceMode,
  MatchedUnit,
  MatchupResult,
  PhysicalMiniature,
  TacticalCategory
} from '../../types/hangar';
import type {
  EraTag,
  MechCatalogSummary,
  MechRecord
} from '../../types/mech';
import { calculateAdjustedBv2 } from '../../engine/bv2';
import {
  generateBalancedMatchups,
  getFactionBaselinePilotSkills
} from '../../engine/matchmaker';
import { useI18n } from '../../i18n/I18nContext';

export interface TemplatesViewProps {
  templates: ForceTemplate[];
  hangar: PhysicalMiniature[];
  catalog: MechCatalogSummary[];
  customMechs: MechRecord[];
  onSaveTemplate: (template: ForceTemplate) => void;
  onDeleteTemplate: (id: string) => void;
  onLaunchMatchup: (
    teamA: TemplateUnitEntry[],
    teamB: TemplateUnitEntry[],
    teamAName?: string,
    teamBName?: string
  ) => Promise<void>;
  onShareTemplate?: (template: ForceTemplate) => Promise<void>;
  onGoToMatchmaker: () => void;
}

const ALL_ERAS: EraTag[] = [
  'Star League',
  'Succession Wars',
  'Clan Invasion',
  'Civil War',
  'Jihad',
  'Dark Age',
  'ilClan'
];

const QUICK_BALANCE_MODES: Array<{ id: BalanceMode; en: string; de: string }> = [
  { id: 'bv2', en: 'BV2', de: 'BV2' },
  { id: 'tonnage', en: 'Tonnage', de: 'Tonnage' },
  { id: 'weight-class', en: 'Weight-Class', de: 'Klassen-Spiegel' },
  { id: 'random', en: 'Random', de: 'Zufall' }
];

const QUICK_ERA_PRESETS: Array<{
  id: string;
  en: string;
  de: string;
  min: number;
  max: number;
}> = [
  { id: '3025', en: '3025', de: '3025', min: 2781, max: 3049 },
  { id: '3052', en: '3052', de: '3052', min: 3025, max: 3052 },
  { id: '3067', en: '3067', de: '3067', min: 3050, max: 3067 },
  { id: 'all', en: 'All', de: 'Alle', min: 2439, max: 3155 }
];

const YEAR_FLOOR = 2439;
const YEAR_CEILING = 3155;

const CATEGORY_META: Array<{ id: TacticalCategory; en: string; de: string }> = [
  { id: 'balanced', en: 'Balanced', de: 'Ausgewogen' },
  { id: 'scout', en: 'Recon / Scout', de: 'Scout / Aufklärung' },
  { id: 'brawler', en: 'Brawler', de: 'Brawler' },
  { id: 'fire-support', en: 'Fire Support / Sniper', de: 'Fire Support' },
  { id: 'urban', en: 'Urban / Jump', de: 'Stadtkampf' },
  { id: 'heavy-assault', en: 'Heavy Assault', de: 'Schwerer Sturm' },
  { id: 'is-vs-clan', en: 'IS vs. Clan', de: 'IS vs. Clan' },
  { id: 'solaris', en: 'Solaris Duel', de: 'Solaris Duell' }
];

function matchedToTemplateEntry(
  u: MatchedUnit,
  summaryMap: Map<string, MechCatalogSummary>
): TemplateUnitEntry {
  const sum = summaryMap.get(u.mechId);
  return {
    mechId: u.mechId,
    chassis: u.chassis,
    fullName: u.fullName,
    tonnage: u.tonnage,
    techBase: u.techBase ?? sum?.techBase ?? 'Inner Sphere',
    baseBv2: u.baseBv2,
    gunnery: u.gunnery,
    piloting: u.piloting,
    adjustedBv2: u.adjustedBv2
  };
}

export const TemplatesView: React.FC<TemplatesViewProps> = ({
  templates,
  hangar,
  catalog,
  customMechs,
  onSaveTemplate,
  onDeleteTemplate,
  onLaunchMatchup,
  onShareTemplate,
  onGoToMatchmaker
}) => {
  const { lang, tr } = useI18n();
  const numLocale = lang === 'de' ? 'de-DE' : 'en-US';
  const getCategoryLabel = (cat: TacticalCategory): string => {
    const f = CATEGORY_META.find((c) => c.id === cat);
    return f ? tr(f.en, f.de) : tr('Balanced', 'Ausgewogen');
  };
  const [activeTab, setActiveTab] = useState<'matchups' | 'forces'>('matchups');

  // Quick Random Suggestion Bar State
  const [quickCategory, setQuickCategory] =
    useState<TacticalCategory>('balanced');
  const [quickBalanceMode, setQuickBalanceMode] = useState<BalanceMode>('bv2');
  const [quickTargetBv, setQuickTargetBv] = useState<number>(5000);
  const [quickTargetTonnage, setQuickTargetTonnage] = useState<number>(0);
  const [quickYearMin, setQuickYearMin] = useState<number>(2781);
  const [quickYearMax, setQuickYearMax] = useState<number>(3067);
  const [quickIncludeEarlierYears, setQuickIncludeEarlierYears] =
    useState<boolean>(false);
  const [quickSuggestion, setQuickSuggestion] = useState<MatchupResult | null>(
    null
  );
  const [quickSavedFeedback, setQuickSavedFeedback] = useState<boolean>(false);
  const [quickSeedCount, setQuickSeedCount] = useState<number>(0);
  const [quickError, setQuickError] = useState<string | null>(null);

  // Tab 2: Pairing Single Forces State
  const [selectedForceAId, setSelectedForceAId] = useState<string>('');
  const [selectedForceBId, setSelectedForceBId] = useState<string>('');

  // Tab 2: Quick Builder for new Single Force (Lanze/Stern)
  const [showBuilder, setShowBuilder] = useState<boolean>(false);
  const [builderName, setBuilderName] = useState<string>('');
  const [builderCategory, setBuilderCategory] =
    useState<TacticalCategory>('balanced');
  const [builderNotes, setBuilderNotes] = useState<string>('');
  const [builderOnlyHangar, setBuilderOnlyHangar] = useState<boolean>(true);
  const [builderSearch, setBuilderSearch] = useState<string>('');
  const [builderUnits, setBuilderUnits] = useState<TemplateUnitEntry[]>([]);

  const [busyId, setBusyId] = useState<string | null>(null);

  // Combined catalog lookup
  const mechSummaryMap = useMemo(() => {
    const map = new Map<string, MechCatalogSummary>();
    for (const c of catalog) {
      map.set(c.id, c);
    }
    for (const cm of customMechs) {
      const totalArmor = Object.values(cm.armor).reduce((s, v) => s + v, 0);
      map.set(cm.id, {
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
        weaponSummary: cm.weapons.map((w) => w.name),
        isCustom: true
      });
    }
    return map;
  }, [catalog, customMechs]);

  const ownedChassisSet = useMemo(() => {
    const set = new Set<string>();
    for (const m of hangar) {
      if (m.quantity > 0) {
        set.add(m.chassis.trim().toLowerCase());
      }
    }
    return set;
  }, [hangar]);

  const matchupTemplates = useMemo(
    () =>
      templates
        .filter((t) => t.kind === 'matchup')
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [templates]
  );

  const forceTemplates = useMemo(
    () =>
      templates
        .filter((t) => t.kind === 'force')
        .sort((a, b) => b.updatedAt - a.updatedAt),
    [templates]
  );

  const selectedForceA = useMemo(
    () => forceTemplates.find((f) => f.id === selectedForceAId) ?? null,
    [forceTemplates, selectedForceAId]
  );
  const selectedForceB = useMemo(
    () => forceTemplates.find((f) => f.id === selectedForceBId) ?? null,
    [forceTemplates, selectedForceBId]
  );

  const handleQuickYearMinChange = (val: number) => {
    const clamped = Math.max(YEAR_FLOOR, Math.min(YEAR_CEILING, val || YEAR_FLOOR));
    setQuickYearMin(clamped);
    if (clamped > quickYearMax) {
      setQuickYearMax(clamped);
    }
  };

  const handleQuickYearMaxChange = (val: number) => {
    const clamped = Math.max(YEAR_FLOOR, Math.min(YEAR_CEILING, val || YEAR_CEILING));
    setQuickYearMax(clamped);
    if (clamped < quickYearMin) {
      setQuickYearMin(clamped);
    }
  };

  // Generate Quick Categorized Random Suggestion from Hangar (fallback to catalog if hangar too small)
  const handleRollQuickSuggestion = () => {
    setQuickError(null);
    setQuickSavedFeedback(false);
    const totalMinis = hangar.reduce((s, m) => s + Math.max(0, m.quantity), 0);
    const isSolaris = quickCategory === 'solaris';
    const isVsClan = quickCategory === 'is-vs-clan';
    const sizeA = isSolaris ? 2 : 4;
    const sizeB = isSolaris ? 2 : isVsClan ? 5 : 4;
    const usePool: 'hangar' | 'catalog' =
      totalMinis >= sizeA + sizeB ? 'hangar' : 'catalog';

    // Vary targetBv slightly by seed offset so consecutive clicks cycle through top candidates
    const nextSeed = quickSeedCount + 1;
    setQuickSeedCount(nextSeed);

    const results = generateBalancedMatchups(
      hangar,
      catalog,
      {
        targetBv2: Math.max(1000, quickTargetBv + (nextSeed % 3) * 5),
        tolerancePercent: 8,
        teamASize: sizeA,
        teamBSize: sizeB,
        allowedEras: ALL_ERAS,
        allowedTechBases: ['Inner Sphere', 'Clan', 'Mixed'],
        allowPilotSkillAdjustment: quickBalanceMode === 'bv2',
        balanceWeightClasses: quickBalanceMode === 'bv2' && !isVsClan,
        pins: [],
        yearMin: quickYearMin,
        yearMax: isVsClan ? Math.max(3050, quickYearMax) : quickYearMax,
        includeEarlierYears: quickIncludeEarlierYears,
        category: quickCategory,
        sourcePool: usePool,
        balanceMode: quickBalanceMode,
        targetTonnage: quickBalanceMode === 'tonnage' ? quickTargetTonnage : undefined
      },
      customMechs,
      3
    );

    if (!results || results.length === 0) {
      setQuickError(
        tr(
          'Could not build a matchup for this category & year range from your hangar. Adjust From/To years or open the Matchmaker for advanced filters.',
          'Für diese Kategorie & dieses Jahresfenster konnte aus deinem Hangar kein Matchup gebaut werden. Passe Von/Bis-Jahr an oder öffne den Matchmaker.'
        )
      );
      setQuickSuggestion(null);
      return;
    }

    const picked = results[(nextSeed - 1) % results.length];
    setQuickSuggestion(picked);
  };

  const handleSaveQuickSuggestion = () => {
    if (!quickSuggestion) return;
    const now = Date.now();
    const cat = quickSuggestion.category ?? quickCategory;
    const entriesA = quickSuggestion.teamA.map((u) =>
      matchedToTemplateEntry(u, mechSummaryMap)
    );
    const entriesB = quickSuggestion.teamB.map((u) =>
      matchedToTemplateEntry(u, mechSummaryMap)
    );

    const tpl: ForceTemplate = {
      id: `tpl-quick-${now}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${getCategoryLabel(cat)} ${entriesA.length}v${entriesB.length} (~${Math.round(
        (quickSuggestion.teamABv2 + quickSuggestion.teamBBv2) / 2
      )} BV)`,
      kind: 'matchup',
      category: cat,
      notes: tr(
        `Random suggestion (${
          quickIncludeEarlierYears
            ? `≤ ${cat === 'is-vs-clan' ? Math.max(3050, quickYearMax) : quickYearMax}`
            : `${quickYearMin}–${cat === 'is-vs-clan' ? Math.max(3050, quickYearMax) : quickYearMax}`
        })`,
        `Zufallsvorschlag (${
          quickIncludeEarlierYears
            ? `≤ ${cat === 'is-vs-clan' ? Math.max(3050, quickYearMax) : quickYearMax}`
            : `${quickYearMin}–${cat === 'is-vs-clan' ? Math.max(3050, quickYearMax) : quickYearMax}`
        })`
      ),
      teamAName: cat === 'is-vs-clan' ? tr('Inner Sphere Lance', 'Inner Sphere Lanze') : 'Team Alpha',
      teamBName: cat === 'is-vs-clan' ? tr('Clan Star', 'Clan Stern') : 'Team Bravo',
      teamA: entriesA,
      teamB: entriesB,
      totalBvA: quickSuggestion.teamABv2,
      totalBvB: quickSuggestion.teamBBv2,
      createdAt: now,
      updatedAt: now
    };
    onSaveTemplate(tpl);
    setQuickSavedFeedback(true);
  };

  const handlePlayQuickSuggestion = async () => {
    if (!quickSuggestion) return;
    const cat = quickSuggestion.category ?? quickCategory;
    const entriesA = quickSuggestion.teamA.map((u) =>
      matchedToTemplateEntry(u, mechSummaryMap)
    );
    const entriesB = quickSuggestion.teamB.map((u) =>
      matchedToTemplateEntry(u, mechSummaryMap)
    );
    setBusyId('quick-play');
    try {
      await onLaunchMatchup(
        entriesA,
        entriesB,
        cat === 'is-vs-clan' ? tr('Inner Sphere Lance', 'Inner Sphere Lanze') : 'Team Alpha',
        cat === 'is-vs-clan' ? tr('Clan Star', 'Clan Stern') : 'Team Bravo'
      );
    } finally {
      setBusyId(null);
    }
  };

  // Builder Search Results
  const builderCandidateMechs = useMemo(() => {
    const q = builderSearch.trim().toLowerCase();
    const all = Array.from(mechSummaryMap.values());
    const filtered = all.filter((m) => {
      if (
        builderOnlyHangar &&
        ownedChassisSet.size > 0 &&
        !ownedChassisSet.has(m.chassis.trim().toLowerCase())
      ) {
        return false;
      }
      if (!q) return true;
      return (
        m.fullName.toLowerCase().includes(q) ||
        m.chassis.toLowerCase().includes(q) ||
        m.model.toLowerCase().includes(q)
      );
    });
    filtered.sort((a, b) => a.fullName.localeCompare(b.fullName));
    return filtered.slice(0, 30);
  }, [builderOnlyHangar, builderSearch, mechSummaryMap, ownedChassisSet]);

  const addUnitToBuilder = (mech: MechCatalogSummary) => {
    const pilot = getFactionBaselinePilotSkills(mech.techBase);
    const adj = calculateAdjustedBv2(mech.bv2, pilot.gunnery, pilot.piloting);
    setBuilderUnits((prev) => [
      ...prev,
      {
        mechId: mech.id,
        chassis: mech.chassis,
        fullName: mech.fullName,
        tonnage: mech.tonnage,
        techBase: mech.techBase,
        baseBv2: mech.bv2,
        gunnery: pilot.gunnery,
        piloting: pilot.piloting,
        adjustedBv2: adj
      }
    ]);
  };

  const adjustBuilderUnitPilot = (
    idx: number,
    field: 'gunnery' | 'piloting',
    delta: number
  ) => {
    setBuilderUnits((prev) =>
      prev.map((u, i) => {
        if (i !== idx) return u;
        const g =
          field === 'gunnery'
            ? Math.max(0, Math.min(7, u.gunnery + delta))
            : u.gunnery;
        const p =
          field === 'piloting'
            ? Math.max(0, Math.min(7, u.piloting + delta))
            : u.piloting;
        return {
          ...u,
          gunnery: g,
          piloting: p,
          adjustedBv2: calculateAdjustedBv2(u.baseBv2, g, p)
        };
      })
    );
  };

  const removeBuilderUnit = (idx: number) => {
    setBuilderUnits((prev) => prev.filter((_, i) => i !== idx));
  };

  const builderTotalBv = useMemo(
    () => builderUnits.reduce((s, u) => s + u.adjustedBv2, 0),
    [builderUnits]
  );

  const handleSaveBuiltForce = () => {
    if (builderUnits.length === 0) return;
    const now = Date.now();
    const cleanName =
      builderName.trim() ||
      `${getCategoryLabel(builderCategory)} ${tr('Force', 'Aufstellung')} (${builderTotalBv} BV)`;
    const tpl: ForceTemplate = {
      id: `tpl-force-${now}-${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName,
      kind: 'force',
      category: builderCategory,
      notes: builderNotes.trim() || undefined,
      teamAName: cleanName,
      teamA: builderUnits,
      teamB: [],
      totalBvA: builderTotalBv,
      totalBvB: 0,
      createdAt: now,
      updatedAt: now
    };
    onSaveTemplate(tpl);
    setBuilderName('');
    setBuilderNotes('');
    setBuilderUnits([]);
    setShowBuilder(false);
    setActiveTab('forces');
  };

  const pairedDiff =
    selectedForceA && selectedForceB
      ? Math.abs(selectedForceA.totalBvA - selectedForceB.totalBvA)
      : 0;
  const pairedDiffPct =
    selectedForceA && selectedForceB
      ? Math.round(
          (pairedDiff /
            Math.max(1, selectedForceA.totalBvA, selectedForceB.totalBvA)) *
            1000
        ) / 10
      : 0;

  return (
    <div className="space-y-6 pb-10">
      {/* Top Quick Random Vorschlag Bar */}
      <div className="bg-cockpit-panel border border-cockpit-border rounded-xl p-4 sm:p-5 space-y-4 shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-cockpit-border pb-3">
          <div className="flex items-center gap-2.5">
            <Dices className="w-5 h-5 text-amber-400 shrink-0" />
            <div>
              <h2 className="text-base sm:text-lg font-bold text-slate-100">
                {tr('Quick Random Suggestion by Category', 'Schneller Zufalls-Vorschlag nach Kategorie')}
              </h2>
              <p className="text-xs text-slate-400">
                {tr(
                  'Instantly rolls a fair setup from your hangar (IS 4/5 vs. Clan 3/4) to save or play right away',
                  'Würfelt sofort ein faires Setup aus deinem Hangar (IS 4/5 vs. Clan 3/4) zum Speichern oder Direktspielen'
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onGoToMatchmaker}
            className="min-h-[44px] px-3.5 rounded-lg bg-cockpit-bg hover:bg-cockpit-card border border-cockpit-border text-cyan-300 text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto"
          >
            <Sliders className="w-4 h-4" />
            <span>{tr('Open Advanced Matchmaker', 'Profi-Matchmaker öffnen')}</span>
          </button>
        </div>

        {/* Category Pills */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
          {CATEGORY_META.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setQuickCategory(cat.id)}
              className={`min-h-[44px] px-2.5 rounded-lg text-xs font-bold border transition-colors ${
                quickCategory === cat.id
                  ? 'bg-amber-500 text-slate-950 border-amber-300'
                  : 'bg-cockpit-bg border-cockpit-border text-slate-300 hover:border-amber-400/50'
              }`}
            >
              {tr(cat.en, cat.de)}
            </button>
          ))}
        </div>

        {/* Balance Mode + Target + Year Range + Roll Button */}
        <div className="flex flex-wrap items-stretch lg:items-center gap-2.5">
          {/* Balance Mode Selector */}
          <div className="flex flex-wrap items-center gap-1 bg-cockpit-bg border border-cockpit-border rounded-lg px-2 py-1">
            <span className="text-xs font-bold text-slate-400 px-1">
              {tr('Mode:', 'Modus:')}
            </span>
            {QUICK_BALANCE_MODES.map((bm) => (
              <button
                key={bm.id}
                type="button"
                onClick={() => setQuickBalanceMode(bm.id)}
                className={`min-h-[38px] px-2.5 rounded text-xs font-bold transition-colors ${
                  quickBalanceMode === bm.id
                    ? 'bg-emerald-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {tr(bm.en, bm.de)}
              </button>
            ))}
          </div>

          {quickBalanceMode === 'bv2' && (
            <div className="flex flex-wrap items-center gap-1.5 bg-cockpit-bg border border-cockpit-border rounded-lg px-2.5 py-1.5">
              <span className="text-xs font-bold text-slate-400">
                {tr('Target BV2:', 'Ziel-BV2:')}
              </span>
              {[3000, 4000, 5000, 6000, 7500].map((bv) => (
                <button
                  key={bv}
                  type="button"
                  onClick={() => setQuickTargetBv(bv)}
                  className={`min-h-[38px] px-2 rounded text-xs font-bold transition-colors ${
                    quickTargetBv === bv
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {bv}
                </button>
              ))}
            </div>
          )}

          {quickBalanceMode === 'tonnage' && (
            <div className="flex flex-wrap items-center gap-1.5 bg-cockpit-bg border border-cockpit-border rounded-lg px-2.5 py-1.5">
              <span className="text-xs font-bold text-slate-400">
                {tr('Target Tonnage:', 'Ziel-Tonnage:')}
              </span>
              {[0, 150, 200, 250, 300, 350].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setQuickTargetTonnage(t)}
                  className={`min-h-[38px] px-2 rounded text-xs font-bold transition-colors ${
                    quickTargetTonnage === t
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {t === 0 ? tr('Auto', 'Auto') : `${t}t`}
                </button>
              ))}
            </div>
          )}

          {/* Compact From -> To Year Range + Quick Era Presets */}
          <div className="flex flex-wrap items-center gap-1.5 bg-cockpit-bg border border-cockpit-border rounded-lg px-2.5 py-1.5">
            <span className="text-xs font-bold text-slate-400">
              {tr('Years:', 'Jahre:')}
            </span>
            <input
              type="number"
              min={YEAR_FLOOR}
              max={YEAR_CEILING}
              value={quickYearMin}
              onChange={(e) => handleQuickYearMinChange(Number(e.target.value))}
              aria-label={tr('From Year', 'Von Jahr')}
              className="w-20 min-h-[38px] px-2 rounded bg-cockpit-panel border border-cockpit-border text-center text-xs font-bold text-slate-100"
            />
            <span className="text-slate-400 font-bold text-xs">→</span>
            <input
              type="number"
              min={YEAR_FLOOR}
              max={YEAR_CEILING}
              value={quickYearMax}
              onChange={(e) => handleQuickYearMaxChange(Number(e.target.value))}
              aria-label={tr('To Year', 'Bis Jahr')}
              className="w-20 min-h-[38px] px-2 rounded bg-cockpit-panel border border-cockpit-border text-center text-xs font-bold text-amber-300"
            />
            <div className="flex items-center gap-1 pl-1">
              {QUICK_ERA_PRESETS.map((preset) => {
                const active =
                  quickYearMin === preset.min && quickYearMax === preset.max;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setQuickYearMin(preset.min);
                      setQuickYearMax(preset.max);
                    }}
                    className={`min-h-[38px] px-2 rounded text-xs font-bold transition-colors ${
                      active
                        ? 'bg-cyan-400 text-slate-950'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {tr(preset.en, preset.de)}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setQuickIncludeEarlierYears((v) => !v)}
              title={tr(
                'Include earlier chassis (before From Year)',
                'Ältere Chassis vor Von-Jahr zulassen'
              )}
              className={`min-h-[38px] px-2 rounded border text-[11px] font-bold transition-colors ${
                quickIncludeEarlierYears
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                  : 'bg-cockpit-panel border-cockpit-border text-slate-400 hover:text-slate-200'
              }`}
            >
              {quickIncludeEarlierYears
                ? tr('Incl. Earlier: ON', 'Ältere: EIN')
                : tr('Strict Range', 'Strikt')}
            </button>
          </div>

          <button
            type="button"
            onClick={handleRollQuickSuggestion}
            className="lg:ml-auto min-h-[46px] px-4 rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2 shadow whitespace-nowrap"
          >
            <Dices className="w-4 h-4" />
            <span>{tr('Roll Random Matchup', 'Zufalls-Matchup würfeln')}</span>
          </button>
        </div>

        {quickError && (
          <div className="text-xs text-red-200 bg-red-500/15 border border-red-500/40 rounded-lg p-3">
            {quickError}
          </div>
        )}

        {/* Quick Suggestion Preview Card */}
        {quickSuggestion && (
          <div className="rounded-xl bg-cockpit-bg border border-amber-500/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-extrabold uppercase px-2 py-0.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200">
                  {getCategoryLabel(quickSuggestion.category ?? quickCategory)}
                </span>
                <span className="text-xs font-bold px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-200">
                  {tr(
                    QUICK_BALANCE_MODES.find(
                      (m) => m.id === (quickSuggestion.balanceMode ?? quickBalanceMode)
                    )?.en ?? 'BV2',
                    QUICK_BALANCE_MODES.find(
                      (m) => m.id === (quickSuggestion.balanceMode ?? quickBalanceMode)
                    )?.de ?? 'BV2'
                  )}
                </span>
                <span className="text-xs text-slate-300 font-semibold">
                  Δ {quickSuggestion.bvDifference} BV2 (±
                  {quickSuggestion.bvDiffPercent.toFixed(1)}%) •{' '}
                  {quickSuggestion.teamATonnage}t vs {quickSuggestion.teamBTonnage}t
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveQuickSuggestion}
                  className="min-h-[44px] px-3.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-xs font-bold flex items-center gap-1.5"
                >
                  {quickSavedFeedback ? (
                    <>
                      <Check className="w-4 h-4 text-emerald-400" />
                      <span>{tr('Saved as Template!', 'Als Template gespeichert!')}</span>
                    </>
                  ) : (
                    <>
                      <Bookmark className="w-4 h-4" />
                      <span>{tr('Save as Template', 'Als Template speichern')}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={busyId === 'quick-play'}
                  onClick={handlePlayQuickSuggestion}
                  className="min-h-[44px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow"
                >
                  <Play className="w-4 h-4" />
                  <span>{tr('Play Now', 'Direkt spielen')}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg bg-cockpit-panel border border-cockpit-border p-3 space-y-1.5">
                <div className="font-bold text-amber-400 flex justify-between">
                  <span>TEAM ALPHA ({quickSuggestion.teamA.length})</span>
                  <span>{quickSuggestion.teamABv2} BV2</span>
                </div>
                {quickSuggestion.teamA.map((u, idx) => (
                  <div
                    key={`qa-${idx}`}
                    className="flex items-center justify-between text-slate-200"
                  >
                    <span className="truncate pr-2">
                      {u.fullName}{' '}
                      <span className="text-slate-400">
                        ({u.gunnery}/{u.piloting})
                      </span>
                    </span>
                    <span className="text-emerald-400 font-bold shrink-0">
                      {u.adjustedBv2}
                    </span>
                  </div>
                ))}
              </div>

              <div className="rounded-lg bg-cockpit-panel border border-cockpit-border p-3 space-y-1.5">
                <div className="font-bold text-cyan-400 flex justify-between">
                  <span>TEAM BRAVO ({quickSuggestion.teamB.length})</span>
                  <span>{quickSuggestion.teamBBv2} BV2</span>
                </div>
                {quickSuggestion.teamB.map((u, idx) => (
                  <div
                    key={`qb-${idx}`}
                    className="flex items-center justify-between text-slate-200"
                  >
                    <span className="truncate pr-2">
                      {u.fullName}{' '}
                      <span className="text-slate-400">
                        ({u.gunnery}/{u.piloting})
                      </span>
                    </span>
                    <span className="text-emerald-400 font-bold shrink-0">
                      {u.adjustedBv2}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Tabs Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 bg-cockpit-panel p-1.5 rounded-xl border border-cockpit-border">
          <button
            type="button"
            onClick={() => setActiveTab('matchups')}
            className={`min-h-[44px] px-4 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors ${
              activeTab === 'matchups'
                ? 'bg-amber-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Swords className="w-4 h-4" />
            <span>{tr(`1v1 Matchups (${matchupTemplates.length})`, `1v1-Matchup-Templates (${matchupTemplates.length})`)}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('forces')}
            className={`min-h-[44px] px-4 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors ${
              activeTab === 'forces'
                ? 'bg-cyan-400 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Layers className="w-4 h-4" />
            <span>{tr(`Lances & Stars (${forceTemplates.length})`, `Lanzen & Sterne (${forceTemplates.length})`)}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setActiveTab('forces');
            setShowBuilder((v) => !v);
          }}
          className="min-h-[44px] px-4 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 text-xs sm:text-sm font-bold flex items-center gap-2"
        >
          {showBuilder ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          <span>
            {showBuilder
              ? tr('Close Builder', 'Builder schließen')
              : tr('Build New Lance / Star', 'Neue Lanze / Stern bauen')}
          </span>
        </button>
      </div>

      {/* Quick Force Builder Drawer */}
      {showBuilder && (
        <div className="bg-cockpit-panel border border-cyan-400/50 rounded-xl p-4 sm:p-5 space-y-4 shadow-xl">
          <div className="flex items-center justify-between border-b border-cockpit-border pb-2.5">
            <h3 className="text-base font-bold text-cyan-300">
              {tr('Create New Single Force (Lance / Star)', 'Neue Einzel-Aufstellung (Lanze / Stern) erstellen')}
            </h3>
            <span className="text-sm font-extrabold text-emerald-400">
              {tr('Total', 'Gesamt')}: {builderTotalBv.toLocaleString(numLocale)} BV2 (
              {builderUnits.length} Mechs)
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              value={builderName}
              onChange={(e) => setBuilderName(e.target.value)}
              placeholder={tr('Name (e.g. Steiner Heavy Lance 3050)', 'Name (z. B. Steiner Schwere Lanze 3050)')}
              className="min-h-[44px] px-3 rounded-lg bg-cockpit-bg border border-cockpit-border text-sm text-slate-100"
            />
            <select
              value={builderCategory}
              onChange={(e) =>
                setBuilderCategory(e.target.value as TacticalCategory)
              }
              className="min-h-[44px] px-3 rounded-lg bg-cockpit-bg border border-cockpit-border text-sm text-slate-200"
            >
              {CATEGORY_META.map((c) => (
                <option key={c.id} value={c.id}>
                  {tr('Category', 'Kategorie')}: {tr(c.en, c.de)}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={builderNotes}
              onChange={(e) => setBuilderNotes(e.target.value)}
              placeholder={tr('Note (optional)', 'Notiz (optional)')}
              className="min-h-[44px] px-3 rounded-lg bg-cockpit-bg border border-cockpit-border text-sm text-slate-100"
            />
          </div>

          {/* Search & Add Mechs */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={builderSearch}
                    onChange={(e) => setBuilderSearch(e.target.value)}
                    placeholder={tr('Search Mech (e.g. Atlas, Mad Cat)...', 'Mech suchen (z. B. Atlas, Mad Cat)...')}
                    className="w-full min-h-[44px] pl-9 pr-3 rounded-lg bg-cockpit-bg border border-cockpit-border text-xs sm:text-sm text-slate-100"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setBuilderOnlyHangar((v) => !v)}
                  className={`min-h-[44px] px-3 rounded-lg border text-xs font-bold shrink-0 ${
                    builderOnlyHangar
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                      : 'bg-cockpit-bg border-cockpit-border text-slate-400'
                  }`}
                >
                  {builderOnlyHangar ? tr('Hangar Only', 'Nur Hangar') : tr('All 4,105', 'Alle 4.105')}
                </button>
              </div>

              <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                {builderCandidateMechs.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-lg bg-cockpit-bg border border-cockpit-border px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-100 truncate">
                        {m.fullName}{' '}
                        <span className="text-slate-400">({m.year})</span>
                      </div>
                      <div className="text-slate-400">
                        {m.tonnage}t • {m.techBase} • {tr('Base', 'Basis')} {m.bv2} BV
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => addUnitToBuilder(m)}
                      className="min-h-[44px] px-3 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 font-bold shrink-0 flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{tr('Add', 'Rein')}</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Current Force Roster */}
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-300">
                {tr('Selected Units', 'Gewählte Einheiten')} ({builderUnits.length})
              </div>
              {builderUnits.length === 0 ? (
                <div className="rounded-lg bg-cockpit-bg border border-cockpit-border p-6 text-center text-xs text-slate-400">
                  {tr(
                    'Select BattleMechs on the left to assemble your Lance or Star. Clan Mechs start at 3/4 automatically, IS Mechs at 4/5.',
                    'Wähle links BattleMechs aus, um deine Lanze oder deinen Stern zusammenzustellen. Clan-Mechs starten automatisch mit 3/4, IS-Mechs mit 4/5.'
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  {builderUnits.map((u, idx) => (
                    <div
                      key={`${u.mechId}-${idx}`}
                      className="rounded-lg bg-cockpit-bg border border-cockpit-border p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-100">
                          {u.fullName}
                        </div>
                        <div className="text-slate-400">
                          {u.tonnage}t • {u.techBase} •{' '}
                          <span className="text-emerald-400 font-bold">
                            {u.adjustedBv2} BV
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            adjustBuilderUnitPilot(idx, 'gunnery', -1)
                          }
                          className="min-w-[38px] min-h-[44px] rounded bg-cockpit-panel border border-cockpit-border flex items-center justify-center"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-bold text-amber-300 px-1">
                          G{u.gunnery}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            adjustBuilderUnitPilot(idx, 'gunnery', 1)
                          }
                          className="min-w-[38px] min-h-[44px] rounded bg-cockpit-panel border border-cockpit-border flex items-center justify-center"
                        >
                          <Plus className="w-3 h-3" />
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            adjustBuilderUnitPilot(idx, 'piloting', -1)
                          }
                          className="min-w-[38px] min-h-[44px] rounded bg-cockpit-panel border border-cockpit-border flex items-center justify-center"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-bold text-cyan-300 px-1">
                          P{u.piloting}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            adjustBuilderUnitPilot(idx, 'piloting', 1)
                          }
                          className="min-w-[38px] min-h-[44px] rounded bg-cockpit-panel border border-cockpit-border flex items-center justify-center"
                        >
                          <Plus className="w-3 h-3" />
                        </button>

                        <button
                          type="button"
                          onClick={() => removeBuilderUnit(idx)}
                          aria-label={tr('Remove unit', 'Einheit entfernen')}
                          className="min-w-[44px] min-h-[44px] rounded-lg bg-red-500/15 border border-red-500/40 text-red-300 flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                disabled={builderUnits.length === 0}
                onClick={handleSaveBuiltForce}
                className="w-full min-h-[46px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 font-extrabold text-sm flex items-center justify-center gap-2"
              >
                <Bookmark className="w-4 h-4" />
                <span>{tr('Save Lance / Star as Template', 'Lanze / Stern als Template speichern')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 1: 1v1 Matchup Templates */}
      {activeTab === 'matchups' && (
        <div className="space-y-4">
          {matchupTemplates.length === 0 ? (
            <div className="bg-cockpit-panel border border-cockpit-border rounded-xl p-8 text-center space-y-3">
              <Bookmark className="w-10 h-10 text-amber-400 mx-auto" />
              <h3 className="text-lg font-bold text-slate-100">
                {tr('No 1v1 matchup templates saved yet', 'Noch keine 1v1-Matchup-Templates gespeichert')}
              </h3>
              <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
                {tr(
                  'Roll a matchup from your hangar using the quick suggestion above or save your favorite pairing directly in the Matchmaker.',
                  'Würfle oben per Schnell-Vorschlag ein Matchup aus deinem Hangar oder speichere deine Lieblings-Paarung direkt im Matchmaker.'
                )}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {matchupTemplates.map((tpl) => {
                const diff = Math.abs(tpl.totalBvA - tpl.totalBvB);
                return (
                  <div
                    key={tpl.id}
                    className="bg-cockpit-panel border border-cockpit-border rounded-xl p-4 flex flex-col justify-between gap-4 shadow-lg"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center flex-wrap gap-2">
                            <h3 className="text-base font-extrabold text-slate-100">
                              {tpl.name}
                            </h3>
                            <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/40 text-cyan-200">
                              {getCategoryLabel(tpl.category)}
                            </span>
                          </div>
                          {tpl.notes && (
                            <p className="text-xs text-slate-400 mt-0.5">
                              {tpl.notes}
                            </p>
                          )}
                        </div>
                        <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 shrink-0">
                          Δ {diff} BV2
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                        <div className="rounded-lg bg-cockpit-bg border border-cockpit-border p-2.5 space-y-1">
                          <div className="font-bold text-amber-400 flex justify-between">
                            <span>{tpl.teamAName || 'Team Alpha'}</span>
                            <span>{tpl.totalBvA} BV2</span>
                          </div>
                          {tpl.teamA.map((u, idx) => (
                            <div
                              key={`${tpl.id}-a-${idx}`}
                              className="flex justify-between text-slate-200"
                            >
                              <span className="truncate pr-1">
                                {u.fullName} ({u.gunnery}/{u.piloting})
                              </span>
                              <span className="text-slate-400 shrink-0">
                                {u.adjustedBv2}
                              </span>
                            </div>
                          ))}
                        </div>

                        <div className="rounded-lg bg-cockpit-bg border border-cockpit-border p-2.5 space-y-1">
                          <div className="font-bold text-cyan-400 flex justify-between">
                            <span>{tpl.teamBName || 'Team Bravo'}</span>
                            <span>{tpl.totalBvB} BV2</span>
                          </div>
                          {tpl.teamB.map((u, idx) => (
                            <div
                              key={`${tpl.id}-b-${idx}`}
                              className="flex justify-between text-slate-200"
                            >
                              <span className="truncate pr-1">
                                {u.fullName} ({u.gunnery}/{u.piloting})
                              </span>
                              <span className="text-slate-400 shrink-0">
                                {u.adjustedBv2}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-cockpit-border">
                      <button
                        type="button"
                        disabled={busyId === tpl.id}
                        onClick={async () => {
                          setBusyId(tpl.id);
                          try {
                            await onLaunchMatchup(
                              tpl.teamA,
                              tpl.teamB,
                              tpl.teamAName,
                              tpl.teamBName
                            );
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="flex-1 min-h-[44px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 shadow"
                      >
                        <Play className="w-4 h-4" />
                        <span>{tr('Load into Combat', 'Ins Gefecht starten')}</span>
                      </button>

                      {onShareTemplate && (
                        <button
                          type="button"
                          onClick={() => onShareTemplate(tpl)}
                          className="min-h-[44px] px-3.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 text-xs font-bold flex items-center gap-1.5"
                        >
                          <Share2 className="w-4 h-4" />
                          <span>{tr('Share', 'Teilen')}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => onDeleteTemplate(tpl.id)}
                        aria-label={tr('Delete template', 'Template löschen')}
                        className="min-w-[44px] min-h-[44px] rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Single Forces (Lanzen & Sterne) + Live Pairing Bar */}
      {activeTab === 'forces' && (
        <div className="space-y-4">
          {/* Pairing Arena Bar */}
          {forceTemplates.length > 0 && (
            <div className="bg-cockpit-panel border border-cyan-400/40 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
                <div className="rounded-lg bg-cockpit-bg border border-amber-500/40 px-3 py-2">
                  <div className="text-[11px] font-bold uppercase text-amber-400">
                    {tr('Team Alpha Selection', 'Team Alpha Auswahl')}
                  </div>
                  <div className="text-sm font-bold text-slate-100 truncate">
                    {selectedForceA
                      ? `${selectedForceA.name} (${selectedForceA.totalBvA} BV)`
                      : tr('Pick "As Team A" below...', 'Unten „Als Team A“ wählen...')}
                  </div>
                </div>
                <div className="rounded-lg bg-cockpit-bg border border-cyan-500/40 px-3 py-2">
                  <div className="text-[11px] font-bold uppercase text-cyan-400">
                    {tr('Team Bravo Selection', 'Team Bravo Auswahl')}
                  </div>
                  <div className="text-sm font-bold text-slate-100 truncate">
                    {selectedForceB
                      ? `${selectedForceB.name} (${selectedForceB.totalBvA} BV)`
                      : tr('Pick "As Team B" below...', 'Unten „Als Team B“ wählen...')}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {selectedForceA && selectedForceB && (
                  <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-amber-500/15 border border-amber-400/40 text-amber-200">
                    Δ {pairedDiff} BV2 (±{pairedDiffPct}%)
                  </span>
                )}
                <button
                  type="button"
                  disabled={
                    !selectedForceA || !selectedForceB || busyId === 'pair-play'
                  }
                  onClick={async () => {
                    if (!selectedForceA || !selectedForceB) return;
                    setBusyId('pair-play');
                    try {
                      await onLaunchMatchup(
                        selectedForceA.teamA,
                        selectedForceB.teamA,
                        selectedForceA.name,
                        selectedForceB.name
                      );
                    } finally {
                      setBusyId(null);
                    }
                  }}
                  className="min-h-[46px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-bold text-sm flex items-center gap-2 shadow"
                >
                  <Play className="w-4 h-4" />
                  <span>{tr('Start Combined 1v1', 'Kombiniertes 1v1 starten')}</span>
                </button>
              </div>
            </div>
          )}

          {forceTemplates.length === 0 ? (
            <div className="bg-cockpit-panel border border-cockpit-border rounded-xl p-8 text-center space-y-3">
              <Layers className="w-10 h-10 text-cyan-400 mx-auto" />
              <h3 className="text-lg font-bold text-slate-100">
                {tr('No single Lances or Stars saved yet', 'Noch keine einzelnen Lanzen oder Sterne gespeichert')}
              </h3>
              <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto">
                {tr(
                  'Click "Build New Lance / Star" or save Team A / Team B individually from the Matchmaker to pit any forces against each other.',
                  'Klicke auf „Neue Lanze / Stern bauen“ oder speichere im Matchmaker Team A bzw. Team B einzeln, um beliebige Lanzen gegeneinander antreten zu lassen.'
                )}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {forceTemplates.map((tpl) => {
                const isA = selectedForceAId === tpl.id;
                const isB = selectedForceBId === tpl.id;

                return (
                  <div
                    key={tpl.id}
                    className={`bg-cockpit-panel border rounded-xl p-4 flex flex-col justify-between gap-3 shadow ${
                      isA
                        ? 'border-amber-400'
                        : isB
                        ? 'border-cyan-400'
                        : 'border-cockpit-border'
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-extrabold text-slate-100">
                            {tpl.name}
                          </h3>
                          <span className="inline-block mt-0.5 text-[11px] font-bold px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/40 text-cyan-200">
                            {getCategoryLabel(tpl.category)}
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-base font-extrabold text-emerald-400">
                            {tpl.totalBvA.toLocaleString(numLocale)}
                          </div>
                          <div className="text-[10px] uppercase text-slate-400 font-bold">
                            BV2
                          </div>
                        </div>
                      </div>

                      {tpl.notes && (
                        <p className="text-xs text-slate-400">{tpl.notes}</p>
                      )}

                      <div className="rounded-lg bg-cockpit-bg border border-cockpit-border p-2.5 space-y-1 text-xs">
                        {tpl.teamA.map((u, idx) => (
                          <div
                            key={`${tpl.id}-u-${idx}`}
                            className="flex justify-between text-slate-200"
                          >
                            <span className="truncate pr-1">
                              {u.fullName} ({u.gunnery}/{u.piloting})
                            </span>
                            <span className="text-slate-400 shrink-0">
                              {u.adjustedBv2} BV
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 pt-2 border-t border-cockpit-border">
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedForceAId((prev) =>
                            prev === tpl.id ? '' : tpl.id
                          )
                        }
                        className={`flex-1 min-h-[44px] px-2.5 rounded-lg border text-xs font-bold transition-colors ${
                          isA
                            ? 'bg-amber-500 text-slate-950 border-amber-300'
                            : 'bg-cockpit-bg border-amber-500/40 text-amber-300 hover:bg-amber-500/15'
                        }`}
                      >
                        {isA ? '✓ Team A' : tr('As Team A', 'Als Team A')}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setSelectedForceBId((prev) =>
                            prev === tpl.id ? '' : tpl.id
                          )
                        }
                        className={`flex-1 min-h-[44px] px-2.5 rounded-lg border text-xs font-bold transition-colors ${
                          isB
                            ? 'bg-cyan-400 text-slate-950 border-cyan-300'
                            : 'bg-cockpit-bg border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/15'
                        }`}
                      >
                        {isB ? '✓ Team B' : tr('As Team B', 'Als Team B')}
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteTemplate(tpl.id)}
                        aria-label={tr('Delete template', 'Template löschen')}
                        className="min-w-[44px] min-h-[44px] rounded-lg bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default TemplatesView;
