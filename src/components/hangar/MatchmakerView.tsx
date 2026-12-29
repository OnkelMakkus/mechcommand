import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Box,
  Calendar,
  Check,
  Database,
  Dices,
  Download,
  Lock,
  Minus,
  Play,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Share2,
  Sliders,
  Swords,
  Unlock,
  X
} from 'lucide-react';
import {
  ERA_YEAR_PRESETS,
  type BalanceMode,
  type MatchedUnit,
  type MatchmakerConfig,
  type MatchmakerSlotPin,
  type MatchupResult,
  type PhysicalMiniature,
  type TacticalCategory
} from '../../types/hangar';
import type {
  EraTag,
  MechCatalogSummary,
  MechRecord,
  TechBase,
  WeightClass
} from '../../types/mech';
import type { ForceTemplate, TemplateUnitEntry } from '../../types/templates';
import { calculateAdjustedBv2 } from '../../engine/bv2';
import {
  generateBalancedMatchups,
  getFactionBaselinePilotSkills,
  getMatchingVariantsForMini,
  matchesYearFilter,
  recalculateMatchup
} from '../../engine/matchmaker';
import { useI18n } from '../../i18n/I18nContext';

export interface MatchmakerViewProps {
  hangar: PhysicalMiniature[];
  catalog: MechCatalogSummary[];
  customMechs: MechRecord[];
  onLoadMatchupToCombat: (matchup: MatchupResult) => Promise<void>;
  onShareMatchup: (matchup: MatchupResult) => Promise<void>;
  onExportMatchupMul: (
    matchup: MatchupResult,
    team: 'A' | 'B'
  ) => Promise<void>;
  onGoToHangar: () => void;
  onSaveTemplate?: (template: ForceTemplate) => void;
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

const YEAR_FLOOR = 2439;
const YEAR_CEILING = 3155;

const BV_PRESETS = [3000, 4000, 5000, 6000, 8000];
const TONNAGE_PRESETS = [0, 150, 200, 250, 300, 350];

const BALANCE_MODES: Array<{
  id: BalanceMode;
  labelEn: string;
  labelDe: string;
  descEn: string;
  descDe: string;
}> = [
  {
    id: 'bv2',
    labelEn: 'BV2 Balance',
    labelDe: 'BV2-Balance',
    descEn: 'Optimize Battle Value 2 around your target',
    descDe: 'Optimiert Battle Value 2 rund um dein Ziel'
  },
  {
    id: 'tonnage',
    labelEn: 'Tonnage Balance',
    labelDe: 'Tonnage-Balance',
    descEn: 'Match total tonnage per side — fast tabletop setup without BV2 math',
    descDe: 'Gleicht Gesamt-Tonnage pro Seite an — schnell & klassisch ohne BV2-Rechnen'
  },
  {
    id: 'weight-class',
    labelEn: 'Weight-Class Mirror',
    labelDe: 'Klassen-Spiegel',
    descEn: 'Mirrors exact Light / Medium / Heavy / Assault counts across both sides',
    descDe: 'Spiegelt exakte Light / Medium / Heavy / Assault Anzahl auf beiden Seiten'
  },
  {
    id: 'random',
    labelEn: 'Free Random',
    labelDe: 'Freier Zufall',
    descEn: 'Pure randomized matchup honoring formation, year range & pre-picks',
    descDe: 'Freier Zufall nach Formation, Jahresfenster & Vorab-Picks ohne BV2-Druck'
  }
];

function formatWeightClassSummary(units: MatchedUnit[]): string {
  const counts: Record<WeightClass, number> = {
    Light: 0,
    Medium: 0,
    Heavy: 0,
    Assault: 0
  };
  for (const u of units) counts[u.weightClass] += 1;
  const parts: string[] = [];
  if (counts.Light > 0) parts.push(`${counts.Light}L`);
  if (counts.Medium > 0) parts.push(`${counts.Medium}M`);
  if (counts.Heavy > 0) parts.push(`${counts.Heavy}H`);
  if (counts.Assault > 0) parts.push(`${counts.Assault}A`);
  return parts.join(' / ') || '—';
}

function isExactClassMirror(teamA: MatchedUnit[], teamB: MatchedUnit[]): boolean {
  const cA: Record<WeightClass, number> = { Light: 0, Medium: 0, Heavy: 0, Assault: 0 };
  const cB: Record<WeightClass, number> = { Light: 0, Medium: 0, Heavy: 0, Assault: 0 };
  for (const u of teamA) cA[u.weightClass] += 1;
  for (const u of teamB) cB[u.weightClass] += 1;
  return (
    cA.Light === cB.Light &&
    cA.Medium === cB.Medium &&
    cA.Heavy === cB.Heavy &&
    cA.Assault === cB.Assault
  );
}

const FORMATION_PRESETS: Array<{
  id: string;
  labelEn: string;
  labelDe: string;
  a: number;
  b: number;
}> = [
  { id: '1v1', labelEn: '1v1 Solaris', labelDe: '1v1 Solaris', a: 1, b: 1 },
  { id: '2v2', labelEn: '2v2 Duel', labelDe: '2v2 Duell', a: 2, b: 2 },
  { id: '3v3', labelEn: '3v3 Skirmish', labelDe: '3v3 Scharmützel', a: 3, b: 3 },
  { id: '4v4', labelEn: '4v4 Lance', labelDe: '4v4 Lanze', a: 4, b: 4 },
  { id: '4v5', labelEn: '4v5 Lance vs. Star', labelDe: '4v5 Lanze vs. Stern', a: 4, b: 5 },
  { id: '5v5', labelEn: '5v5 Star', labelDe: '5v5 Stern', a: 5, b: 5 }
];

const TACTICAL_CATEGORIES: Array<{
  id: TacticalCategory;
  labelEn: string;
  labelDe: string;
  hintEn: string;
  hintDe: string;
}> = [
  {
    id: 'balanced',
    labelEn: 'Balanced',
    labelDe: 'Ausgewogen',
    hintEn: 'Mixed weight classes & battlefield roles',
    hintDe: 'Gemischte Klassen & Rollen'
  },
  {
    id: 'scout',
    labelEn: 'Recon / Scout',
    labelDe: 'Aufklärung/Scout',
    hintEn: 'Fast Light & Medium Mechs',
    hintDe: 'Schnelle Light/Medium Mechs'
  },
  {
    id: 'brawler',
    labelEn: 'Brawler',
    labelDe: 'Brawler',
    hintEn: 'Heavy armor & close-range firepower',
    hintDe: 'Starke Panzerung & Nahkampf-Feuerkraft'
  },
  {
    id: 'fire-support',
    labelEn: 'Fire Support / Sniper',
    labelDe: 'Fire Support',
    hintEn: 'LRM, PPC, Gauss & long-range fire',
    hintDe: 'LRM, PPC, Gauss & Langstrecke'
  },
  {
    id: 'urban',
    labelEn: 'Urban / Jump',
    labelDe: 'Stadtkampf',
    hintEn: 'Jump Jets & AC/20 / SRM punch',
    hintDe: 'Jump Jets & AC/20 / SRM Punch'
  },
  {
    id: 'heavy-assault',
    labelEn: 'Heavy Assault',
    labelDe: 'Schwerer Sturm',
    hintEn: 'Heavy & Assault Mechs (60–100t)',
    hintDe: 'Heavy & Assault (60–100t)'
  },
  {
    id: 'is-vs-clan',
    labelEn: 'IS vs. Clan',
    labelDe: 'IS vs. Clan',
    hintEn: 'IS (4/5) vs. Clan (3/4) BV2-balanced',
    hintDe: 'IS (4/5) gegen Clan (3/4) BV2-balanciert'
  },
  {
    id: 'solaris',
    labelEn: 'Solaris Duel',
    labelDe: 'Solaris Duell',
    hintEn: 'Arena duels (high firepower & armor)',
    hintDe: 'Arena-Duelle (hohe Feuerkraft/Panzerung)'
  }
];

const TECH_OPTIONS: Array<{
  id: string;
  labelEn: string;
  labelDe: string;
  bases: TechBase[];
}> = [
  { id: 'IS', labelEn: 'Inner Sphere', labelDe: 'Inner Sphere', bases: ['Inner Sphere'] },
  { id: 'CLAN', labelEn: 'Clan', labelDe: 'Clan', bases: ['Clan'] },
  {
    id: 'MIXED',
    labelEn: 'Mixed (All)',
    labelDe: 'Mixed (Alle)',
    bases: ['Inner Sphere', 'Clan', 'Mixed']
  }
];

function getPilotPresetsForTech(
  techBase: TechBase | undefined,
  tr: (en: string, de: string) => string
): Array<{
  label: string;
  g: number;
  p: number;
}> {
  if (techBase === 'Clan') {
    return [
      { label: tr('Green 4/5', 'Grün 4/5'), g: 4, p: 5 },
      { label: tr('Clan Reg 3/4', 'Clan Std 3/4'), g: 3, p: 4 },
      { label: tr('Vet 2/3', 'Vet 2/3'), g: 2, p: 3 },
      { label: tr('Elite 1/2', 'Elite 1/2'), g: 1, p: 2 }
    ];
  }
  return [
    { label: tr('Green 5/6', 'Grün 5/6'), g: 5, p: 6 },
    { label: tr('IS Reg 4/5', 'IS Std 4/5'), g: 4, p: 5 },
    { label: tr('Vet 3/4', 'Vet 3/4'), g: 3, p: 4 },
    { label: tr('Elite 2/3', 'Elite 2/3'), g: 2, p: 3 }
  ];
}

function translateMatchmakerWarning(
  warning: string,
  tr: (en: string, de: string) => string
): string {
  const mDiff = warning.match(/^BV2-Abweichung liegt bei (.+)% \(Ziel ±(.+)%\)\.$/);
  if (mDiff) {
    return tr(
      `BV2 difference is ${mDiff[1]}% (target ±${mDiff[2]}%).`,
      warning
    );
  }
  return warning;
}

function matchedUnitToTemplateEntry(
  u: MatchedUnit,
  fallbackTech?: TechBase
): TemplateUnitEntry {
  return {
    mechId: u.mechId,
    chassis: u.chassis,
    fullName: u.fullName,
    tonnage: u.tonnage,
    techBase: u.techBase ?? fallbackTech ?? 'Inner Sphere',
    baseBv2: u.baseBv2,
    gunnery: u.gunnery,
    piloting: u.piloting,
    adjustedBv2: u.adjustedBv2
  };
}

export const MatchmakerView: React.FC<MatchmakerViewProps> = ({
  hangar,
  catalog,
  customMechs,
  onLoadMatchupToCombat,
  onShareMatchup,
  onExportMatchupMul,
  onGoToHangar,
  onSaveTemplate
}) => {
  const { lang, tr } = useI18n();
  const numLocale = lang === 'de' ? 'de-DE' : 'en-US';

  const getCatLabel = (catId: TacticalCategory): string => {
    const found = TACTICAL_CATEGORIES.find((c) => c.id === catId);
    return found ? tr(found.labelEn, found.labelDe) : tr('Balanced', 'Ausgewogen');
  };
  const getCatHint = (catId: TacticalCategory): string => {
    const found = TACTICAL_CATEGORIES.find((c) => c.id === catId);
    return found ? tr(found.hintEn, found.hintDe) : '';
  };

  const [balanceMode, setBalanceMode] = useState<BalanceMode>('bv2');
  const [targetBv2, setTargetBv2] = useState<number>(5000);
  const [targetTonnage, setTargetTonnage] = useState<number>(0); // 0 = Auto
  const [teamASize, setTeamASize] = useState<number>(4);
  const [teamBSize, setTeamBSize] = useState<number>(4);
  const [customFormationMode, setCustomFormationMode] = useState<boolean>(false);

  // Source Pool & Tactical Category
  const [sourcePool, setSourcePool] = useState<'hangar' | 'catalog'>(
    hangar.length > 0 ? 'hangar' : 'catalog'
  );
  const [category, setCategory] = useState<TacticalCategory>('balanced');

  // Year Range Filter (2439–3151/3155) + Optional Older Chassis Toggle (Strict by default!)
  const [yearMin, setYearMin] = useState<number>(2781);
  const [yearMax, setYearMax] = useState<number>(3067);
  const [includeEarlierYears, setIncludeEarlierYears] = useState<boolean>(false);

  const [techMode, setTechMode] = useState<string>('MIXED');
  const [allowPilotSkillAdjustment, setAllowPilotSkillAdjustment] =
    useState<boolean>(true);
  const [balanceWeightClasses, setBalanceWeightClasses] =
    useState<boolean>(true);
  const [excludeUnderConstruction, setExcludeUnderConstruction] =
    useState<boolean>(true);
  const [pins, setPins] = useState<MatchmakerSlotPin[]>([]);
  const [pickSearchA, setPickSearchA] = useState<string>('');
  const [pickSearchB, setPickSearchB] = useState<string>('');

  const [matchups, setMatchups] = useState<MatchupResult[]>([]);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [savedToastKey, setSavedToastKey] = useState<string | null>(null);

  const totalPhysicalMinis = useMemo(
    () => hangar.reduce((sum, m) => sum + Math.max(0, m.quantity), 0),
    [hangar]
  );

  const underConstructionMinis = useMemo(
    () =>
      hangar.reduce(
        (sum, m) => sum + (m.underConstruction ? Math.max(0, m.quantity) : 0),
        0
      ),
    [hangar]
  );

  const activePhysicalMinis = excludeUnderConstruction
    ? totalPhysicalMinis - underConstructionMinis
    : totalPhysicalMinis;

  // Build quick lookup map for variant swapping (catalog + customMechs)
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

  const allowedTechBases = useMemo<TechBase[]>(() => {
    if (category === 'is-vs-clan') {
      return ['Inner Sphere', 'Clan'];
    }
    const found = TECH_OPTIONS.find((t) => t.id === techMode);
    return found ? found.bases : ['Inner Sphere', 'Clan', 'Mixed'];
  }, [category, techMode]);

  // Eligible chassis pool for Pre-Matchmaker Picks (respects year range, tech base, underConstruction, and remaining qty)
  const eligiblePickPool = useMemo(() => {
    const mergedList = Array.from(mechSummaryMap.values());
    const yearOpts = { yearMin, yearMax, includeEarlierYears };

    // Count how many times each miniatureId is already pinned across Team A & Team B
    const pinnedCounts = new Map<string, number>();
    for (const p of pins) {
      pinnedCounts.set(p.miniatureId, (pinnedCounts.get(p.miniatureId) || 0) + 1);
    }

    const entries: Array<{
      miniatureId: string;
      chassis: string;
      totalQty: number;
      remainingQty: number;
      tonnage: number;
      weightClass: WeightClass;
      variants: MechCatalogSummary[];
    }> = [];

    if (sourcePool === 'hangar') {
      for (const mini of hangar) {
        if (excludeUnderConstruction && mini.underConstruction) continue;
        const qty = Math.max(0, Math.floor(mini.quantity));
        if (qty <= 0) continue;
        const variants = getMatchingVariantsForMini(
          mini,
          mergedList,
          ALL_ERAS,
          allowedTechBases,
          yearOpts
        );
        if (variants.length === 0) continue;
        const used = pinnedCounts.get(mini.id) || 0;
        entries.push({
          miniatureId: mini.id,
          chassis: mini.chassis,
          totalQty: qty,
          remainingQty: Math.max(0, qty - used),
          tonnage: variants[0].tonnage,
          weightClass: variants[0].weightClass,
          variants
        });
      }
    } else {
      const techSet = new Set(allowedTechBases);
      const byChassis = new Map<string, { chassis: string; variants: MechCatalogSummary[] }>();
      for (const m of mergedList) {
        if (!matchesYearFilter(m.year, yearOpts)) continue;
        if (techSet.size > 0 && !techSet.has(m.techBase)) continue;
        const key = m.chassis.trim().toLowerCase().replace(/\s+/g, ' ');
        const group = byChassis.get(key);
        if (group) {
          group.variants.push(m);
        } else {
          byChassis.set(key, { chassis: m.chassis, variants: [m] });
        }
      }
      for (const [key, group] of byChassis.entries()) {
        const miniatureId = `catalog-${key.replace(/[^a-z0-9]+/g, '-')}`;
        const used = pinnedCounts.get(miniatureId) || 0;
        entries.push({
          miniatureId,
          chassis: group.chassis,
          totalQty: 1,
          remainingQty: Math.max(0, 1 - used),
          tonnage: group.variants[0].tonnage,
          weightClass: group.variants[0].weightClass,
          variants: group.variants
        });
      }
    }

    entries.sort((a, b) => a.chassis.localeCompare(b.chassis));
    return entries;
  }, [
    allowedTechBases,
    excludeUnderConstruction,
    hangar,
    includeEarlierYears,
    mechSummaryMap,
    pins,
    sourcePool,
    yearMax,
    yearMin
  ]);

  const pickPoolById = useMemo(() => {
    const map = new Map<string, (typeof eligiblePickPool)[number]>();
    for (const item of eligiblePickPool) {
      map.set(item.miniatureId, item);
    }
    return map;
  }, [eligiblePickPool]);

  const handleSwitchSourcePool = (nextPool: 'hangar' | 'catalog') => {
    if (nextPool === sourcePool) return;
    setSourcePool(nextPool);
    setPins([]);
  };

  const handleAddPrePick = (team: 'A' | 'B', miniatureId: string) => {
    if (!miniatureId) return;
    const maxSlots = team === 'A' ? teamASize : teamBSize;
    const currentTeamCount = pins.filter((p) => p.team === team).length;
    if (currentTeamCount >= maxSlots) return;

    const item = pickPoolById.get(miniatureId);
    if (!item || item.remainingQty <= 0) return;

    setPins((prev) => [
      ...prev,
      {
        team,
        miniatureId: item.miniatureId,
        chassis: item.chassis
      }
    ]);
    if (team === 'A') setPickSearchA('');
    else setPickSearchB('');
  };

  const handleRemovePrePick = (pinIndex: number) => {
    setPins((prev) => prev.filter((_, idx) => idx !== pinIndex));
  };

  const handleSetPrePickMode = (
    pinIndex: number,
    mode: 'auto' | 'exact'
  ) => {
    setPins((prev) =>
      prev.map((p, idx) => {
        if (idx !== pinIndex) return p;
        if (mode === 'auto') {
          return {
            team: p.team,
            miniatureId: p.miniatureId,
            chassis: p.chassis
          };
        }
        const entry = pickPoolById.get(p.miniatureId);
        const firstVariantId = entry?.variants[0]?.id ?? p.lockedVariantId;
        return {
          ...p,
          lockedVariantId: firstVariantId
        };
      })
    );
  };

  const handleSetPrePickVariant = (pinIndex: number, variantId: string) => {
    setPins((prev) =>
      prev.map((p, idx) =>
        idx === pinIndex ? { ...p, lockedVariantId: variantId } : p
      )
    );
  };

  const handleSelectCategory = (nextCat: TacticalCategory) => {
    setCategory(nextCat);
    if (nextCat === 'is-vs-clan') {
      setTechMode('MIXED');
      if (teamASize === 4 && teamBSize === 4) {
        setTeamASize(4);
        setTeamBSize(5);
      }
      if (yearMax < 3050) {
        setYearMax(3061);
      }
    } else if (nextCat === 'solaris') {
      setCustomFormationMode(false);
      setTeamASize(2);
      setTeamBSize(2);
      if (targetBv2 > 4500) {
        setTargetBv2(3000);
      }
    }
  };

  const applyYearPreset = (presetId: string) => {
    const found = ERA_YEAR_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    setYearMin(found.yearMin);
    setYearMax(found.yearMax);
  };

  const handleYearMinChange = (val: number) => {
    const clamped = Math.max(YEAR_FLOOR, Math.min(YEAR_CEILING, val || YEAR_FLOOR));
    setYearMin(clamped);
    if (clamped > yearMax) {
      setYearMax(clamped);
    }
  };

  const handleYearMaxChange = (val: number) => {
    const clamped = Math.max(YEAR_FLOOR, Math.min(YEAR_CEILING, val || YEAR_CEILING));
    setYearMax(clamped);
    if (clamped < yearMin) {
      setYearMin(clamped);
    }
  };

  const handleGenerate = () => {
    setGenerationError(null);
    const needed = teamASize + teamBSize;
    if (sourcePool === 'hangar' && activePhysicalMinis < needed) {
      setGenerationError(
        tr(
          `A ${teamASize}v${teamBSize} formation from your hangar requires at least ${needed} Ready miniatures (currently: ${activePhysicalMinis}${underConstructionMinis > 0 && excludeUnderConstruction ? `, ${underConstructionMinis} hidden as Under Construction // MechBay (N/A)` : ''}). Enable "Include Under Construction" or switch to "Full Catalog".`,
          `Für eine ${teamASize}v${teamBSize}-Aufstellung aus deinem Hangar werden mindestens ${needed} einsatzbereite Miniaturen benötigt (aktuell: ${activePhysicalMinis}${underConstructionMinis > 0 && excludeUnderConstruction ? `, ${underConstructionMinis} in Werft/Under Construction ausgeblendet` : ''}). Aktiviere „Werft-Minis zulassen“ oder wechsle auf „Gesamtkatalog“.`
        )
      );
      return;
    }

    const config: MatchmakerConfig = {
      targetBv2: Math.max(500, targetBv2),
      tolerancePercent: 8,
      teamASize,
      teamBSize,
      allowedEras: ALL_ERAS,
      allowedTechBases,
      allowPilotSkillAdjustment: balanceMode === 'bv2' && allowPilotSkillAdjustment,
      balanceWeightClasses: balanceMode === 'bv2' && balanceWeightClasses,
      pins,
      yearMin,
      yearMax,
      includeEarlierYears,
      category,
      sourcePool,
      excludeUnderConstruction,
      balanceMode,
      targetTonnage: balanceMode === 'tonnage' ? targetTonnage : undefined
    };

    try {
      const results = generateBalancedMatchups(
        hangar,
        catalog,
        config,
        customMechs,
        3
      );
      if (!results || results.length === 0) {
        setGenerationError(
          category === 'is-vs-clan'
            ? tr(
                'No valid IS vs. Clan matchup found in the selected year range. Ensure the max year is ≥ 3050 and sufficient IS & Clan chassis are available.',
                'Keine gültige IS vs. Clan Paarung im gewählten Jahresfenster gefunden. Stelle sicher, dass das Endjahr ≥ 3050 liegt und genügend IS- & Clan-Chassis verfügbar sind.'
              )
            : tr(
                'No matching variants found for your year range and tech filter. Increase the max year, enable "Allow Earlier Chassis", or switch to Full Catalog.',
                'Keine passenden Varianten für dein Jahresfenster und Tech-Filter gefunden. Erhöhe das Endjahr, aktiviere „Ältere Chassis zulassen“ oder wechsle auf Gesamtkatalog.'
              )
        );
      } else {
        setMatchups(results);
      }
    } catch (err) {
      setGenerationError(
        err instanceof Error
          ? err.message
          : tr('Failed to generate matchups.', 'Fehler beim Generieren der Matchups.')
      );
    }
  };

  const isUnitPinned = (team: 'A' | 'B', unit: MatchedUnit): boolean => {
    return pins.some(
      (p) =>
        p.team === team &&
        p.miniatureId === unit.miniatureId &&
        (!p.lockedVariantId || p.lockedVariantId === unit.mechId)
    );
  };

  const togglePinUnit = (team: 'A' | 'B', unit: MatchedUnit) => {
    setPins((prev) => {
      const idx = prev.findIndex(
        (p) =>
          p.team === team &&
          p.miniatureId === unit.miniatureId &&
          (!p.lockedVariantId || p.lockedVariantId === unit.mechId)
      );
      if (idx !== -1) {
        return prev.filter((_, i) => i !== idx);
      }
      const nextPin: MatchmakerSlotPin = {
        team,
        miniatureId: unit.miniatureId,
        chassis: unit.chassis,
        lockedVariantId: unit.mechId,
        gunnery: unit.gunnery,
        piloting: unit.piloting
      };
      return [...prev, nextPin];
    });
  };

  const updateMatchupUnit = (
    matchupId: string,
    team: 'A' | 'B',
    unitIndex: number,
    updater: (unit: MatchedUnit) => MatchedUnit
  ) => {
    setMatchups((prev) =>
      prev.map((m) => {
        if (m.id !== matchupId) return m;
        const nextTeamA =
          team === 'A'
            ? m.teamA.map((u, idx) => (idx === unitIndex ? updater(u) : u))
            : m.teamA;
        const nextTeamB =
          team === 'B'
            ? m.teamB.map((u, idx) => (idx === unitIndex ? updater(u) : u))
            : m.teamB;

        const recalced = recalculateMatchup(nextTeamA, nextTeamB);
        return {
          ...m,
          ...recalced
        };
      })
    );
  };

  const handleSwapVariant = (
    matchupId: string,
    team: 'A' | 'B',
    unitIndex: number,
    newMechId: string
  ) => {
    const summary = mechSummaryMap.get(newMechId);
    if (!summary) return;

    updateMatchupUnit(matchupId, team, unitIndex, (unit) => {
      // If tech base flips (e.g. IS <-> Clan), update pilot baseline unless already custom
      const prevBase = getFactionBaselinePilotSkills(
        unit.techBase ?? 'Inner Sphere'
      );
      const nextBase = getFactionBaselinePilotSkills(summary.techBase);
      const wasAtBaseline =
        unit.gunnery === prevBase.gunnery && unit.piloting === prevBase.piloting;
      const nextG = wasAtBaseline ? nextBase.gunnery : unit.gunnery;
      const nextP = wasAtBaseline ? nextBase.piloting : unit.piloting;

      const nextAdj = calculateAdjustedBv2(summary.bv2, nextG, nextP);
      return {
        ...unit,
        mechId: summary.id,
        fullName: summary.fullName,
        tonnage: summary.tonnage,
        weightClass: summary.weightClass,
        baseBv2: summary.bv2,
        techBase: summary.techBase,
        year: summary.year,
        gunnery: nextG,
        piloting: nextP,
        adjustedBv2: nextAdj
      };
    });
  };

  const handleSetPilotSkillDirect = (
    matchupId: string,
    team: 'A' | 'B',
    unitIndex: number,
    gunnery: number,
    piloting: number
  ) => {
    updateMatchupUnit(matchupId, team, unitIndex, (unit) => ({
      ...unit,
      gunnery,
      piloting,
      adjustedBv2: calculateAdjustedBv2(unit.baseBv2, gunnery, piloting)
    }));
  };

  const handleAdjustPilotSkill = (
    matchupId: string,
    team: 'A' | 'B',
    unitIndex: number,
    field: 'gunnery' | 'piloting',
    delta: number
  ) => {
    updateMatchupUnit(matchupId, team, unitIndex, (unit) => {
      const nextG =
        field === 'gunnery'
          ? Math.min(7, Math.max(0, unit.gunnery + delta))
          : unit.gunnery;
      const nextP =
        field === 'piloting'
          ? Math.min(7, Math.max(0, unit.piloting + delta))
          : unit.piloting;
      return {
        ...unit,
        gunnery: nextG,
        piloting: nextP,
        adjustedBv2: calculateAdjustedBv2(unit.baseBv2, nextG, nextP)
      };
    });
  };

  const getVariantsForUnitDropdown = (
    unit: MatchedUnit
  ): MechCatalogSummary[] => {
    const ids =
      unit.availableVariantIds && unit.availableVariantIds.length > 0
        ? unit.availableVariantIds
        : [unit.mechId];
    const list: MechCatalogSummary[] = [];
    for (const id of ids) {
      const s = mechSummaryMap.get(id);
      if (s) list.push(s);
    }
    if (list.length === 0) {
      const mini = hangar.find((h) => h.id === unit.miniatureId);
      if (mini) {
        return getMatchingVariantsForMini(
          mini,
          Array.from(mechSummaryMap.values()),
          ALL_ERAS,
          allowedTechBases,
          { yearMin, yearMax, includeEarlierYears }
        );
      }
    }
    if (!list.some((s) => s.id === unit.mechId)) {
      const current = mechSummaryMap.get(unit.mechId);
      if (current) list.unshift(current);
    }
    return list;
  };

  const flashSavedToast = (key: string) => {
    setSavedToastKey(key);
    setTimeout(() => {
      setSavedToastKey((prev) => (prev === key ? null : prev));
    }, 1800);
  };

  const handleSaveAsTemplate = (
    matchup: MatchupResult,
    mode: 'matchup' | 'teamA' | 'teamB',
    optionIndex: number
  ) => {
    if (!onSaveTemplate) return;
    const now = Date.now();
    const cat = matchup.category ?? category;
    const catLabel = getCatLabel(cat);

    const entriesA = matchup.teamA.map((u) =>
      matchedUnitToTemplateEntry(u, mechSummaryMap.get(u.mechId)?.techBase)
    );
    const entriesB = matchup.teamB.map((u) =>
      matchedUnitToTemplateEntry(u, mechSummaryMap.get(u.mechId)?.techBase)
    );

    if (mode === 'matchup') {
      const tpl: ForceTemplate = {
        id: `tpl-matchup-${now}-${Math.random().toString(36).slice(2, 7)}`,
        name: `${catLabel} ${matchup.teamA.length}v${matchup.teamB.length} (${yearMax}, ~${Math.round(
          (matchup.teamABv2 + matchup.teamBBv2) / 2
        )} BV)`,
        kind: 'matchup',
        category: cat,
        notes: tr(
          `Generated for period ${
            includeEarlierYears ? `≤ ${yearMax}` : `${yearMin}–${yearMax}`
          } (Option #${optionIndex + 1})`,
          `Generiert für Zeitraum ${
            includeEarlierYears ? `≤ ${yearMax}` : `${yearMin}–${yearMax}`
          } (Option #${optionIndex + 1})`
        ),
        teamAName:
          cat === 'is-vs-clan'
            ? tr('Inner Sphere Lance', 'Inner Sphere Lanze')
            : 'Team Alpha',
        teamBName:
          cat === 'is-vs-clan'
            ? tr('Clan Star', 'Clan Stern')
            : 'Team Bravo',
        teamA: entriesA,
        teamB: entriesB,
        totalBvA: matchup.teamABv2,
        totalBvB: matchup.teamBBv2,
        createdAt: now,
        updatedAt: now
      };
      onSaveTemplate(tpl);
      flashSavedToast(`${matchup.id}-matchup`);
    } else {
      const isA = mode === 'teamA';
      const units = isA ? entriesA : entriesB;
      const totalBv = isA ? matchup.teamABv2 : matchup.teamBBv2;
      const isClanForce =
        units.length > 0 && units.every((u) => u.techBase === 'Clan');
      const formationWord = isClanForce
        ? units.length === 5
          ? tr('Star', 'Stern')
          : tr('Force', 'Trupp')
        : units.length === 4
        ? tr('Lance', 'Lanze')
        : tr('Force', 'Trupp');

      const tpl: ForceTemplate = {
        id: `tpl-force-${now}-${Math.random().toString(36).slice(2, 7)}`,
        name: `${catLabel} ${formationWord} ${isA ? 'Alpha' : 'Bravo'} (${totalBv} BV)`,
        kind: 'force',
        category: cat,
        notes: tr(
          `${units.length} Mechs • Year ≤ ${yearMax}`,
          `${units.length} Mechs • Jahr ≤ ${yearMax}`
        ),
        teamAName: isA ? 'Team Alpha' : 'Team Bravo',
        teamA: units,
        teamB: [],
        totalBvA: totalBv,
        totalBvB: 0,
        createdAt: now,
        updatedAt: now
      };
      onSaveTemplate(tpl);
      flashSavedToast(`${matchup.id}-${mode}`);
    }
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Config Panel */}
      <div className="bg-cockpit-panel border border-cockpit-border rounded-xl p-4 sm:p-5 space-y-5 shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-cockpit-border pb-3">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-5 h-5 text-amber-400 shrink-0" />
            <h2 className="text-lg font-bold text-slate-100">
              {tr(
                '1v1 Matchmaker & Random Force Generator',
                '1v1 Tisch-Matchmaker & Zufalls-Generator'
              )}
            </h2>
          </div>

          {/* Source Pool Toggle: My Hangar vs. Full Catalog */}
          <div className="flex items-center gap-1.5 bg-cockpit-bg p-1 rounded-xl border border-cockpit-border">
            <button
              type="button"
              onClick={() => handleSwitchSourcePool('hangar')}
              className={`min-h-[44px] px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                sourcePool === 'hangar'
                  ? 'bg-amber-500 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Box className="w-4 h-4 shrink-0" />
              <span>
                {tr(
                  `My Hangar (${totalPhysicalMinis})`,
                  `Mein Hangar (${totalPhysicalMinis})`
                )}
              </span>
            </button>
            <button
              type="button"
              onClick={() => handleSwitchSourcePool('catalog')}
              className={`min-h-[44px] px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors ${
                sourcePool === 'catalog'
                  ? 'bg-cyan-400 text-slate-950'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Database className="w-4 h-4 shrink-0" />
              <span>
                {tr(
                  `Full Catalog (${catalog.length})`,
                  `Gesamtkatalog (${catalog.length})`
                )}
              </span>
            </button>
          </div>
        </div>

        {/* 4-Button Balance Mode Selector */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-300">
              {tr('Balance Mode', 'Balance-Modus')}
            </label>
            <span className="text-xs text-emerald-300">
              {tr(
                BALANCE_MODES.find((b) => b.id === balanceMode)?.descEn ?? '',
                BALANCE_MODES.find((b) => b.id === balanceMode)?.descDe ?? ''
              )}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {BALANCE_MODES.map((bm) => {
              const active = balanceMode === bm.id;
              return (
                <button
                  key={bm.id}
                  type="button"
                  onClick={() => setBalanceMode(bm.id)}
                  className={`min-h-[46px] px-3 py-2 rounded-xl text-xs sm:text-sm font-extrabold border transition-colors flex items-center justify-center gap-2 ${
                    active
                      ? 'bg-emerald-500 text-slate-950 border-emerald-300 shadow'
                      : 'bg-cockpit-bg text-slate-200 border-cockpit-border hover:border-emerald-400/50'
                  }`}
                >
                  {bm.id === 'random' ? (
                    <Dices className="w-4 h-4 shrink-0" />
                  ) : (
                    <Scale className="w-4 h-4 shrink-0" />
                  )}
                  <span>{tr(bm.labelEn, bm.labelDe)}</span>
                </button>
              );
            })}
          </div>
        </div>

        {sourcePool === 'hangar' && hangar.length === 0 && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/40 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="text-xs sm:text-sm text-amber-200">
              {tr(
                'Your Physical Miniatures Hangar is currently empty. Add your miniatures or select ',
                'Dein physischer Hangar ist aktuell leer. Befülle deinen Hangar oder nutze oben '
              )}
              <strong>{tr('"Full Catalog"', '„Gesamtkatalog“')}</strong>
              {tr(
                ' above for unrestricted random matchups.',
                ' für freie Zufalls-Matchups.'
              )}
            </div>
            <button
              type="button"
              onClick={onGoToHangar}
              className="min-h-[44px] px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold shrink-0"
            >
              {tr('Open Hangar', 'Hangar öffnen')}
            </button>
          </div>
        )}

        {/* Tactical Category Selector Chips */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-300">
              {tr(
                'Tactical Category (IS Reg 4/5 • Clan Reg 3/4)',
                'Taktische Kategorie (IS Std 4/5 • Clan Std 3/4)'
              )}
            </label>
            <span className="text-xs text-cyan-300">
              {getCatHint(category)}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
            {TACTICAL_CATEGORIES.map((cat) => {
              const active = category === cat.id;
              const label = tr(cat.labelEn, cat.labelDe);
              const hint = tr(cat.hintEn, cat.hintDe);
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => handleSelectCategory(cat.id)}
                  title={hint}
                  className={`min-h-[44px] px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors text-center ${
                    active
                      ? 'bg-amber-500 text-slate-950 border-amber-300 shadow'
                      : 'bg-cockpit-bg text-slate-300 border-cockpit-border hover:border-amber-400/50'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Dynamic Balance Target Panel (BV2 / Tonnage / Weight-Class / Random) */}
          {balanceMode === 'bv2' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  {tr('Target BV2 per Side', 'Ziel-BV2 pro Seite')}
                </label>
                <span className="text-lg font-bold text-amber-400">
                  {targetBv2.toLocaleString(numLocale)} BV2
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {BV_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setTargetBv2(preset)}
                    className={`min-h-[44px] px-3.5 rounded-lg text-sm font-bold border transition-colors ${
                      targetBv2 === preset
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-cockpit-bg text-slate-200 border-cockpit-border hover:border-amber-400/50'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3 pt-1">
                <input
                  type="range"
                  min={1500}
                  max={12000}
                  step={250}
                  value={targetBv2}
                  onChange={(e) => setTargetBv2(Number(e.target.value))}
                  className="flex-1 accent-amber-500 h-2 cursor-pointer"
                />
                <input
                  type="number"
                  min={500}
                  max={25000}
                  step={100}
                  value={targetBv2}
                  onChange={(e) =>
                    setTargetBv2(Math.max(500, Number(e.target.value) || 500))
                  }
                  className="w-24 min-h-[44px] px-2.5 rounded-lg bg-cockpit-bg border border-cockpit-border text-center font-bold text-amber-300 text-sm"
                />
              </div>
            </div>
          )}

          {balanceMode === 'tonnage' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  {tr('Target Tonnage per Side', 'Ziel-Tonnage pro Seite')}
                </label>
                <span className="text-lg font-bold text-emerald-400">
                  {targetTonnage === 0
                    ? tr('Auto (Match Sides)', 'Auto (Seiten angleichen)')
                    : `${targetTonnage}t`}
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                {TONNAGE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setTargetTonnage(preset)}
                    className={`min-h-[44px] px-3.5 rounded-lg text-sm font-bold border transition-colors ${
                      targetTonnage === preset
                        ? 'bg-emerald-500 text-slate-950 border-emerald-300'
                        : 'bg-cockpit-bg text-slate-200 border-cockpit-border hover:border-emerald-400/50'
                    }`}
                  >
                    {preset === 0 ? tr('Auto', 'Auto') : `${preset}t`}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-3 pt-1">
                <span className="text-xs text-slate-400">
                  {tr(
                    'Ignores BV2 target — balances total tonnage evenly across both teams.',
                    'Ignoriert BV2-Ziel — gleicht die Gesamt-Tonnage beider Teams direkt an.'
                  )}
                </span>
                <input
                  type="number"
                  min={0}
                  max={1000}
                  step={25}
                  value={targetTonnage}
                  onChange={(e) =>
                    setTargetTonnage(Math.max(0, Number(e.target.value) || 0))
                  }
                  aria-label={tr('Custom target tonnage', 'Eigene Ziel-Tonnage')}
                  className="w-24 min-h-[44px] px-2.5 rounded-lg bg-cockpit-bg border border-cockpit-border text-center font-bold text-emerald-300 text-sm shrink-0"
                />
              </div>
            </div>
          )}

          {balanceMode === 'weight-class' && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/40 p-4 flex flex-col justify-center space-y-1.5">
              <div className="text-sm font-extrabold text-emerald-300">
                {tr('Weight-Class Mirror Active', 'Gewichtsklassen-Spiegel aktiv')}
              </div>
              <p className="text-xs sm:text-sm text-slate-300">
                {tr(
                  'Matches identical Light / Medium / Heavy / Assault counts across Team Alpha and Team Bravo (honoring Pre-Match Picks first, minimizing tonnage gap as tie-breaker).',
                  'Spiegelt exakt die Anzahl an Light / Medium / Heavy / Assault Mechs zwischen Team Alpha und Team Bravo (Vorab-Picks zuerst, Tonnage-Abstand als Tie-Breaker).'
                )}
              </p>
            </div>
          )}

          {balanceMode === 'random' && (
            <div className="rounded-xl bg-cyan-500/10 border border-cyan-400/40 p-4 flex flex-col justify-center space-y-1.5">
              <div className="text-sm font-extrabold text-cyan-300">
                {tr('Free Random Matchup Mode', 'Freier Zufalls-Modus')}
              </div>
              <p className="text-xs sm:text-sm text-slate-300">
                {tr(
                  'Rolls 3 completely free randomized matchups honoring your formation, year range, tactical category & Pre-Match Picks — with BV2 & Tonnage shown as info only.',
                  'Würfelt 3 völlig freie Zufalls-Matchups gemäß Formation, Jahresfenster, Kategorie & Vorab-Picks — BV2 & Tonnage werden nur als Info angezeigt.'
                )}
              </p>
            </div>
          )}

          {/* Formation */}
          <div className="space-y-2.5">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
              {tr('Formation (Team A vs. Team B)', 'Formation (Team A vs. Team B)')}
            </label>
            <div className="flex flex-wrap gap-2">
              {FORMATION_PRESETS.map((f) => {
                const active =
                  !customFormationMode &&
                  teamASize === f.a &&
                  teamBSize === f.b;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setCustomFormationMode(false);
                      setTeamASize(f.a);
                      setTeamBSize(f.b);
                    }}
                    className={`min-h-[44px] px-3 rounded-lg text-xs sm:text-sm font-bold border transition-colors ${
                      active
                        ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                        : 'bg-cockpit-bg text-slate-200 border-cockpit-border hover:border-cyan-400/50'
                    }`}
                  >
                    {tr(f.labelEn, f.labelDe)}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setCustomFormationMode((v) => !v)}
                className={`min-h-[44px] px-3 rounded-lg text-xs sm:text-sm font-bold border transition-colors ${
                  customFormationMode
                    ? 'bg-cyan-500 text-slate-950 border-cyan-300'
                    : 'bg-cockpit-bg text-slate-300 border-cockpit-border'
                }`}
              >
                {tr('Custom A/B', 'Frei A/B')}
              </button>
            </div>

            {customFormationMode && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="flex items-center justify-between bg-cockpit-bg border border-cockpit-border rounded-lg px-3 py-1">
                  <span className="text-xs font-bold text-amber-400">
                    Team A:
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setTeamASize((s) => Math.max(1, s - 1))}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-200"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-6 text-center font-bold">
                      {teamASize}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTeamASize((s) => Math.min(12, s + 1))}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-200"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between bg-cockpit-bg border border-cockpit-border rounded-lg px-3 py-1">
                  <span className="text-xs font-bold text-cyan-400">
                    Team B:
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setTeamBSize((s) => Math.max(1, s - 1))}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-200"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-6 text-center font-bold">
                      {teamBSize}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTeamBSize((s) => Math.min(12, s + 1))}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center text-slate-200"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Year Range (2439–3151+) & Tech Base */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-2 border-t border-cockpit-border/70">
          <div className="lg:col-span-8 space-y-3 bg-cockpit-bg/60 border border-cockpit-border rounded-xl p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-amber-400 shrink-0" />
                <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
                  {tr(`Year Range (${YEAR_FLOOR}–3151+)`, `Jahreszahl-Filter (${YEAR_FLOOR}–3151+)`)}
                </span>
              </div>
              <span className="text-xs font-bold text-amber-300">
                {includeEarlierYears
                  ? tr(
                      `All Mechs up to ${yearMax} (incl. earlier chassis)`,
                      `Alle Mechs bis ${yearMax} (inkl. ältere Chassis)`
                    )
                  : tr(
                      `Strict ${yearMin} – ${yearMax}`,
                      `Exakt ${yearMin} – ${yearMax}`
                    )}
              </span>
            </div>

            {/* 1-Click Era Quick Presets */}
            <div className="flex flex-wrap gap-1.5">
              {ERA_YEAR_PRESETS.map((preset) => {
                const isSelected =
                  yearMin === preset.yearMin && yearMax === preset.yearMax;
                const presetLabel =
                  preset.id === 'all' ? tr('All Years', 'Alle Jahre') : preset.label;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyYearPreset(preset.id)}
                    className={`min-h-[44px] px-2.5 rounded-lg text-xs font-bold border transition-colors ${
                      isSelected
                        ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                        : 'bg-cockpit-panel border-cockpit-border text-slate-300 hover:border-amber-400/50'
                    }`}
                  >
                    {presetLabel}
                  </button>
                );
              })}
            </div>

            {/* Start Year / Max Year Sliders + Numeric Inputs (ALWAYS editable!) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>{tr('From Year (Start)', 'Von Jahr (Start)')}</span>
                  <span className="font-bold text-slate-200">{yearMin}</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={YEAR_FLOOR}
                    max={YEAR_CEILING}
                    value={yearMin}
                    onChange={(e) => handleYearMinChange(Number(e.target.value))}
                    className="flex-1 accent-amber-500 h-2 cursor-pointer"
                  />
                  <input
                    type="number"
                    min={YEAR_FLOOR}
                    max={YEAR_CEILING}
                    value={yearMin}
                    onChange={(e) => handleYearMinChange(Number(e.target.value))}
                    aria-label={tr('From Year', 'Von Jahr')}
                    className="w-20 min-h-[44px] px-2 rounded-lg bg-cockpit-panel border border-cockpit-border text-center font-bold text-slate-100 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>{tr('To Year (Tech Cutoff)', 'Bis Jahr (Tech-Limit)')}</span>
                  <span className="font-bold text-amber-300">{yearMax}</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={YEAR_FLOOR}
                    max={YEAR_CEILING}
                    value={yearMax}
                    onChange={(e) => handleYearMaxChange(Number(e.target.value))}
                    className="flex-1 accent-amber-500 h-2 cursor-pointer"
                  />
                  <input
                    type="number"
                    min={YEAR_FLOOR}
                    max={YEAR_CEILING}
                    value={yearMax}
                    onChange={(e) => handleYearMaxChange(Number(e.target.value))}
                    aria-label={tr('To Year', 'Bis Jahr')}
                    className="w-20 min-h-[44px] px-2 rounded-lg bg-cockpit-panel border border-cockpit-border text-center font-bold text-amber-300 text-sm"
                  />
                </div>
              </div>
            </div>

            {/* Optional Older Chassis Toggle (Strict From -> To by default!) */}
            <button
              type="button"
              onClick={() => setIncludeEarlierYears((v) => !v)}
              className={`w-full min-h-[44px] px-3.5 py-2 rounded-lg border text-xs sm:text-sm font-bold flex items-center justify-between gap-2 transition-colors ${
                includeEarlierYears
                  ? 'bg-emerald-500/15 border-emerald-400/60 text-emerald-200'
                  : 'bg-cockpit-panel border-cockpit-border text-slate-300'
              }`}
            >
              <span>
                {tr(
                  'Include earlier chassis (before From Year)',
                  'Ältere Chassis vor Von-Jahr zulassen'
                )}
              </span>
              <span className="px-2 py-0.5 rounded text-[11px] uppercase bg-black/30">
                {includeEarlierYears
                  ? tr('ON (≤ To Year)', 'EIN (≤ Bis-Jahr)')
                  : tr('OFF (Strict)', 'AUS (Strikt)')}
              </span>
            </button>
          </div>

          <div className="lg:col-span-4 space-y-3">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
              {tr('Tech Base', 'Tech-Base')}
            </label>
            {category === 'is-vs-clan' ? (
              <div className="rounded-xl bg-cyan-500/15 border border-cyan-400/50 p-3.5 text-xs text-cyan-200 space-y-1">
                <div className="font-bold text-sm">
                  {tr('IS vs. Clan Mode Active', 'IS vs. Clan Modus aktiv')}
                </div>
                <p className="text-slate-300">
                  {tr('Team A fields strictly ', 'Team A spielt strikt ')}
                  <strong>Inner Sphere (4/5)</strong>
                  {tr(', Team B fields strictly ', ', Team B spielt strikt ')}
                  <strong>Clan (3/4)</strong>
                  {tr(
                    ' with automatic BV2 balancing.',
                    ' mit automatischem BV2-Ausgleich.'
                  )}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {TECH_OPTIONS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTechMode(t.id)}
                    className={`min-h-[44px] px-2 rounded-lg text-xs font-bold border transition-colors ${
                      techMode === t.id
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                        : 'bg-cockpit-bg border-cockpit-border text-slate-400'
                    }`}
                  >
                    {tr(t.labelEn, t.labelDe)}
                  </button>
                ))}
              </div>
            )}

            <div className="rounded-xl bg-cockpit-bg/60 border border-cockpit-border p-3 text-xs text-slate-300 space-y-1">
              <div className="font-bold text-slate-200">
                {tr('Standard Faction Pilots:', 'Fraktions-Pilotenstandard:')}
              </div>
              <div>• Inner Sphere / Mixed: Gunnery 4 / Piloting 5 (×1.00 BV)</div>
              <div>
                • {tr('Clan MechWarriors:', 'Clan MechKrieger:')} Gunnery 3 / Piloting 4 (×1.32 BV)
              </div>
            </div>
          </div>
        </div>

        {/* Pre-Matchmaker Picks (Team Alpha & Team Bravo) */}
        <div className="space-y-2.5 pt-2 border-t border-cockpit-border/70">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
                {tr(
                  'Pre-Match Picks (Optional — Lock Mechs Before Rolling)',
                  'Vorab-Picks (Optional — Mechs vor dem Würfeln festlegen)'
                )}
              </span>
            </div>
            {pins.length > 0 && (
              <button
                type="button"
                onClick={() => setPins([])}
                className="min-h-[38px] px-3 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center gap-1.5"
              >
                <X className="w-3.5 h-3.5" />
                <span>
                  {tr(
                    `Clear all picks (${pins.length})`,
                    `Alle Picks leeren (${pins.length})`
                  )}
                </span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {(['A', 'B'] as const).map((teamKey) => {
              const isA = teamKey === 'A';
              const maxSlots = isA ? teamASize : teamBSize;
              const searchVal = isA ? pickSearchA : pickSearchB;
              const setSearchVal = isA ? setPickSearchA : setPickSearchB;
              const teamPins = pins
                .map((pin, idx) => ({ pin, idx }))
                .filter((x) => x.pin.team === teamKey);
              const isFull = teamPins.length >= maxSlots;

              const q = searchVal.trim().toLowerCase();
              const availableOptions = eligiblePickPool.filter((entry) => {
                if (entry.remainingQty <= 0) return false;
                if (category === 'is-vs-clan') {
                  const wantTech = isA ? 'Inner Sphere' : 'Clan';
                  if (!entry.variants.some((v) => v.techBase === wantTech)) {
                    return false;
                  }
                }
                if (!q) return true;
                return (
                  entry.chassis.toLowerCase().includes(q) ||
                  entry.weightClass.toLowerCase().includes(q) ||
                  String(entry.tonnage).includes(q)
                );
              });

              return (
                <div
                  key={teamKey}
                  className={`rounded-xl bg-cockpit-bg/70 border p-3.5 space-y-3 ${
                    isA ? 'border-amber-500/35' : 'border-cyan-500/35'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-extrabold uppercase tracking-wider ${
                        isA ? 'text-amber-400' : 'text-cyan-400'
                      }`}
                    >
                      {isA
                        ? tr('Team Alpha Picks', 'Team Alpha Picks')
                        : tr('Team Bravo Picks', 'Team Bravo Picks')}
                    </span>
                    <span className="text-xs font-bold text-slate-400">
                      {teamPins.length} / {maxSlots}
                    </span>
                  </div>

                  {/* Searchable Chassis Dropdown */}
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={searchVal}
                        disabled={isFull}
                        onChange={(e) => setSearchVal(e.target.value)}
                        placeholder={tr(
                          'Filter chassis...',
                          'Chassis filtern...'
                        )}
                        aria-label={tr(
                          `Filter chassis for Team ${teamKey}`,
                          `Chassis für Team ${teamKey} filtern`
                        )}
                        className="w-full min-h-[44px] pl-9 pr-3 rounded-lg bg-cockpit-panel border border-cockpit-border text-xs sm:text-sm text-slate-100 placeholder-slate-500 disabled:opacity-40"
                      />
                    </div>
                    <select
                      value=""
                      disabled={isFull || availableOptions.length === 0}
                      onChange={(e) => handleAddPrePick(teamKey, e.target.value)}
                      aria-label={tr(
                        `Add Mech to Team ${teamKey}`,
                        `Mech zu Team ${teamKey} hinzufügen`
                      )}
                      className="flex-1 min-h-[44px] px-2.5 rounded-lg bg-cockpit-panel border border-cockpit-border text-xs sm:text-sm text-slate-100 disabled:opacity-40"
                    >
                      <option value="">
                        {isFull
                          ? tr('Slots full', 'Alle Slots belegt')
                          : availableOptions.length === 0
                          ? tr('No eligible chassis', 'Keine Chassis verfügbar')
                          : tr(
                              `+ Add Chassis (${availableOptions.length})`,
                              `+ Chassis wählen (${availableOptions.length})`
                            )}
                      </option>
                      {availableOptions.map((entry) => (
                        <option key={entry.miniatureId} value={entry.miniatureId}>
                          {entry.chassis} ({entry.tonnage}t {entry.weightClass})
                          {sourcePool === 'hangar' && entry.totalQty > 1
                            ? ` • ${entry.remainingQty} ${tr('left', 'frei')}`
                            : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Picked Rows */}
                  {teamPins.length === 0 ? (
                    <div className="text-xs text-slate-500 italic py-1">
                      {tr(
                        'No fixed picks — Matchmaker fills all slots automatically.',
                        'Keine Vorab-Picks — Matchmaker füllt alle Slots automatisch.'
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {teamPins.map(({ pin, idx }) => {
                        const poolEntry = pickPoolById.get(pin.miniatureId);
                        const variants = poolEntry?.variants ?? [];
                        const isExact = Boolean(pin.lockedVariantId);
                        return (
                          <div
                            key={`${pin.miniatureId}-${idx}`}
                            className="rounded-lg bg-cockpit-panel border border-cockpit-border p-2.5 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-xs sm:text-sm font-bold text-slate-100 truncate">
                                  {pin.chassis}
                                  {poolEntry && (
                                    <span className="text-slate-400 font-normal ml-1.5">
                                      ({poolEntry.tonnage}t {poolEntry.weightClass})
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                {/* Any Variant (Auto) vs Exact Variant Toggle */}
                                <div className="flex items-center bg-cockpit-bg p-0.5 rounded-lg border border-cockpit-border">
                                  <button
                                    type="button"
                                    onClick={() => handleSetPrePickMode(idx, 'auto')}
                                    className={`min-h-[34px] px-2 rounded-md text-[11px] font-bold transition-colors ${
                                      !isExact
                                        ? 'bg-emerald-500 text-slate-950'
                                        : 'text-slate-400 hover:text-slate-200'
                                    }`}
                                  >
                                    {tr('Any Variant (Auto)', 'Beliebig (Auto)')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleSetPrePickMode(idx, 'exact')}
                                    className={`min-h-[34px] px-2 rounded-md text-[11px] font-bold transition-colors ${
                                      isExact
                                        ? 'bg-amber-500 text-slate-950'
                                        : 'text-slate-400 hover:text-slate-200'
                                    }`}
                                  >
                                    {tr('Exact Variant', 'Exakte Variante')}
                                  </button>
                                </div>

                                <button
                                  type="button"
                                  onClick={() => handleRemovePrePick(idx)}
                                  aria-label={tr(
                                    `Remove ${pin.chassis}`,
                                    `${pin.chassis} entfernen`
                                  )}
                                  className="min-w-[38px] min-h-[38px] rounded-lg bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-red-300 flex items-center justify-center"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            </div>

                            {isExact && (
                              <select
                                value={pin.lockedVariantId ?? ''}
                                onChange={(e) =>
                                  handleSetPrePickVariant(idx, e.target.value)
                                }
                                aria-label={tr(
                                  `Exact variant for ${pin.chassis}`,
                                  `Exakte Variante für ${pin.chassis}`
                                )}
                                className="w-full min-h-[40px] px-2.5 rounded-lg bg-cockpit-bg border border-amber-400/50 text-xs text-amber-200"
                              >
                                {variants.length > 0 ? (
                                  variants.map((v) => (
                                    <option key={v.id} value={v.id}>
                                      {v.fullName} ({v.bv2} BV • {v.year})
                                    </option>
                                  ))
                                ) : (
                                  <option value={pin.lockedVariantId ?? ''}>
                                    {mechSummaryMap.get(pin.lockedVariantId ?? '')
                                      ?.fullName ?? pin.lockedVariantId}
                                  </option>
                                )}
                              </select>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Toggles & Pins Summary */}
        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-cockpit-border/70">
          <div className="flex flex-col sm:flex-row flex-wrap gap-2.5">
            {balanceMode === 'bv2' && (
              <>
                <button
                  type="button"
                  onClick={() => setAllowPilotSkillAdjustment((v) => !v)}
                  className={`min-h-[44px] px-3.5 py-2 rounded-lg border text-xs sm:text-sm font-semibold flex items-center gap-2 ${
                    allowPilotSkillAdjustment
                      ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                      : 'bg-cockpit-bg border-cockpit-border text-slate-400'
                  }`}
                >
                  <Scale className="w-4 h-4 shrink-0" />
                  <span>
                    {tr(
                      'Fine-tune Pilot Skills (around faction baseline)',
                      'Piloten-Skills feinjustieren (um Fraktions-Standard)'
                    )}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setBalanceWeightClasses((v) => !v)}
                  className={`min-h-[44px] px-3.5 py-2 rounded-lg border text-xs sm:text-sm font-semibold flex items-center gap-2 ${
                    balanceWeightClasses
                      ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                      : 'bg-cockpit-bg border-cockpit-border text-slate-400'
                  }`}
                >
                  <Sliders className="w-4 h-4 shrink-0" />
                  <span>
                    {tr('Balance Weight Classes', 'Gewichtsklassen ausbalancieren')}
                  </span>
                </button>
              </>
            )}

            {sourcePool === 'hangar' && underConstructionMinis > 0 && (
              <button
                type="button"
                onClick={() => setExcludeUnderConstruction((v) => !v)}
                className={`min-h-[44px] px-3.5 py-2 rounded-lg border text-xs sm:text-sm font-semibold flex items-center gap-2 ${
                  excludeUnderConstruction
                    ? 'bg-amber-500/20 border-amber-400/70 text-amber-300'
                    : 'bg-cockpit-bg border-cockpit-border text-slate-300'
                }`}
              >
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  {excludeUnderConstruction
                    ? tr(
                        `Exclude Under Construction (${underConstructionMinis} N/A)`,
                        `Under Construction ausblenden (${underConstructionMinis} N/A)`
                      )
                    : tr(
                        `Include Under Construction (${underConstructionMinis})`,
                        `Auch Under Construction nutzen (${underConstructionMinis})`
                      )}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Big Generate Button */}
        <button
          type="button"
          onClick={handleGenerate}
          className="w-full min-h-[54px] rounded-xl bg-gradient-to-r from-amber-500 to-amber-400 hover:from-amber-400 hover:to-amber-300 text-slate-950 font-extrabold text-base sm:text-lg tracking-wide shadow-lg flex items-center justify-center gap-2.5 transition-all active:scale-[0.99]"
        >
          {matchups.length > 0 ? (
            <RefreshCw className="w-5 h-5" />
          ) : (
            <Swords className="w-5 h-5" />
          )}
          <span>
            {tr(
              `Generate Balanced 1v1 Matchups (${getCatLabel(category)})`,
              `Faire 1v1-Matchups generieren (${getCatLabel(category)})`
            )}
          </span>
        </button>

        {generationError && (
          <div className="rounded-lg bg-red-500/15 border border-red-500/40 p-3.5 flex items-start gap-2.5 text-sm text-red-200">
            <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
            <span>{generationError}</span>
          </div>
        )}
      </div>

      {/* Matchup Result Cards */}
      {matchups.length > 0 && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
          {matchups.map((matchup, mIdx) => {
            const totalBv = Math.max(1, matchup.teamABv2 + matchup.teamBBv2);
            const pctA = Math.round((matchup.teamABv2 / totalBv) * 100);
            const catLabel = getCatLabel(matchup.category ?? category);
            const activeMode: BalanceMode = matchup.balanceMode ?? balanceMode;
            const modeMeta = BALANCE_MODES.find((b) => b.id === activeMode);
            const tonDiff = Math.abs(matchup.teamATonnage - matchup.teamBTonnage);
            const exactMirror = isExactClassMirror(matchup.teamA, matchup.teamB);
            const diffBadgeColor =
              activeMode === 'tonnage'
                ? tonDiff <= 10
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : tonDiff <= 25
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  : 'bg-red-500/20 text-red-300 border-red-500/40'
                : activeMode === 'weight-class'
                ? exactMirror
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                : activeMode === 'random'
                ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/40'
                : matchup.bvDiffPercent <= 2.5
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                : matchup.bvDiffPercent <= 6
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                : 'bg-red-500/20 text-red-300 border-red-500/40';

            return (
              <div
                key={matchup.id}
                className="bg-cockpit-panel border border-cockpit-border rounded-xl p-4 flex flex-col justify-between gap-4 shadow-xl"
              >
                {/* Header & Comparison Bar */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-extrabold uppercase tracking-wider text-slate-200">
                        {tr(`Option #${mIdx + 1}`, `Option #${mIdx + 1}`)}
                      </span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/40 text-cyan-200">
                        {catLabel}
                      </span>
                      {modeMeta && (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-200">
                          {tr(modeMeta.labelEn, modeMeta.labelDe)}
                        </span>
                      )}
                    </div>
                    <span
                      className={`text-xs font-bold px-2.5 py-1 rounded-full border ${diffBadgeColor}`}
                    >
                      {activeMode === 'tonnage'
                        ? `Δ ${tonDiff}t`
                        : activeMode === 'weight-class'
                        ? exactMirror
                          ? tr(`Exact Mirror ✓ (Δ ${tonDiff}t)`, `Exakter Spiegel ✓ (Δ ${tonDiff}t)`)
                          : `Δ ${tonDiff}t`
                        : activeMode === 'random'
                        ? tr('Free Random', 'Freier Zufall')
                        : `Δ ${matchup.bvDifference} BV2 (±${matchup.bvDiffPercent.toFixed(1)}%)`}
                    </span>
                  </div>

                  {/* Team A vs Team B Bar */}
                  <div className="bg-cockpit-bg border border-cockpit-border rounded-lg p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <div className="text-amber-400">
                        TEAM A: {matchup.teamABv2.toLocaleString(numLocale)} BV2
                        <span className="text-slate-300 font-semibold ml-1">
                          ({matchup.teamATonnage}t)
                        </span>
                      </div>
                      <div className="text-cyan-400 text-right">
                        TEAM B: {matchup.teamBBv2.toLocaleString(numLocale)} BV2
                        <span className="text-slate-300 font-semibold ml-1">
                          ({matchup.teamBTonnage}t)
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>{formatWeightClassSummary(matchup.teamA)}</span>
                      <span>
                        Δ {tonDiff}t • Δ {matchup.bvDifference} BV2
                      </span>
                      <span>{formatWeightClassSummary(matchup.teamB)}</span>
                    </div>

                    <div className="h-2.5 rounded-full overflow-hidden bg-slate-800 flex">
                      <div
                        style={{ width: `${pctA}%` }}
                        className="bg-amber-500 transition-all"
                      />
                      <div
                        style={{ width: `${100 - pctA}%` }}
                        className="bg-cyan-400 transition-all"
                      />
                    </div>
                  </div>

                  {matchup.warnings && matchup.warnings.length > 0 && (
                    <div className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5 space-y-0.5">
                      {matchup.warnings.map((w, idx) => (
                        <div key={idx}>⚠️ {translateMatchmakerWarning(w, tr)}</div>
                      ))}
                    </div>
                  )}

                  {/* Team A & Team B Unit Lists */}
                  {(['A', 'B'] as const).map((teamKey) => {
                    const units =
                      teamKey === 'A' ? matchup.teamA : matchup.teamB;
                    const isTeamA = teamKey === 'A';
                    return (
                      <div key={teamKey} className="space-y-2 pt-1">
                        <div
                          className={`text-xs font-extrabold uppercase tracking-wider flex items-center justify-between ${
                            isTeamA ? 'text-amber-400' : 'text-cyan-400'
                          }`}
                        >
                          <span>
                            {isTeamA ? 'Team Alpha' : 'Team Bravo'} (
                            {units.length} {tr('Mechs', 'Mechs')})
                          </span>
                          <span>
                            {isTeamA
                              ? matchup.teamATonnage
                              : matchup.teamBTonnage}{' '}
                            {tr('Tons', 'Tonnen')}
                          </span>
                        </div>

                        <div className="space-y-2">
                          {units.map((unit, uIdx) => {
                            const pinned = isUnitPinned(teamKey, unit);
                            const variants = getVariantsForUnitDropdown(unit);
                            const summary = mechSummaryMap.get(unit.mechId);
                            const unitTech =
                              unit.techBase ??
                              summary?.techBase ??
                              'Inner Sphere';
                            const unitYear = unit.year ?? summary?.year;
                            const pilotPresets = getPilotPresetsForTech(unitTech, tr);

                            return (
                              <div
                                key={`${teamKey}-${unit.miniatureId}-${uIdx}`}
                                className={`rounded-lg border p-2.5 space-y-2 overflow-hidden min-w-0 ${
                                  pinned
                                    ? 'bg-amber-500/10 border-amber-400/70'
                                    : 'bg-cockpit-card border-cockpit-border'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-bold text-sm text-slate-100 truncate">
                                        {unit.fullName}
                                      </span>
                                      <span
                                        className={`text-[10px] font-extrabold uppercase px-1.5 py-0.5 rounded border ${
                                          unitTech === 'Clan'
                                            ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                                            : 'bg-amber-500/15 border-amber-400/40 text-amber-200'
                                        }`}
                                      >
                                        {unitTech === 'Clan' ? 'Clan' : 'IS'}
                                      </span>
                                      {unitYear && (
                                        <span className="text-[11px] font-semibold text-slate-300">
                                          ({unitYear})
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-xs text-slate-400">
                                      {unit.tonnage}t • {unit.weightClass} •{' '}
                                      {tr('Base', 'Basis')} {unit.baseBv2} BV2 •{' '}
                                      {tr('Pilot', 'Pilot')}{' '}
                                      <strong className="text-slate-200">
                                        {unit.gunnery}/{unit.piloting}
                                      </strong>
                                    </div>
                                  </div>

                                  <div className="flex items-center gap-1.5 shrink-0">
                                    <span className="text-sm font-extrabold text-emerald-400">
                                      {unit.adjustedBv2} BV
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        togglePinUnit(teamKey, unit)
                                      }
                                      title={
                                        pinned
                                          ? tr('Unlock unit', 'Fixierung aufheben')
                                          : tr(
                                              'Lock Mech for next roll',
                                              'Mech für nächsten Wurf fixieren'
                                            )
                                      }
                                      aria-label={
                                        pinned
                                          ? tr('Unlock unit', 'Fixierung aufheben')
                                          : tr(
                                              'Lock Mech for next roll',
                                              'Mech für nächsten Wurf fixieren'
                                            )
                                      }
                                      className={`min-w-[44px] min-h-[44px] rounded-lg border flex items-center justify-center transition-colors ${
                                        pinned
                                          ? 'bg-amber-500 text-slate-950 border-amber-300'
                                          : 'bg-cockpit-bg text-slate-300 border-cockpit-border hover:border-amber-400/60'
                                      }`}
                                    >
                                      {pinned ? (
                                        <Lock className="w-4 h-4" />
                                      ) : (
                                        <Unlock className="w-4 h-4" />
                                      )}
                                    </button>
                                  </div>
                                </div>

                                {/* Live Variant Dropdown + Pilot G/P Adjuster (stacked so 3-col cards never overflow) */}
                                <div className="flex flex-col gap-1.5 min-w-0">
                                  <select
                                    value={unit.mechId}
                                    onChange={(e) =>
                                      handleSwapVariant(
                                        matchup.id,
                                        teamKey,
                                        uIdx,
                                        e.target.value
                                      )
                                    }
                                    aria-label={tr(
                                      `Variant for ${unit.chassis}`,
                                      `Variante für ${unit.chassis}`
                                    )}
                                    className="w-full min-w-0 min-h-[42px] px-2.5 rounded-lg bg-cockpit-bg border border-cockpit-border text-xs text-slate-100 focus:outline-none focus:border-cyan-400 truncate"
                                  >
                                    {variants.map((v) => (
                                      <option key={v.id} value={v.id}>
                                        {v.fullName} ({v.bv2} BV • {v.year})
                                      </option>
                                    ))}
                                  </select>

                                  {/* Gunnery / Piloting Quick Adjusters */}
                                  <div className="flex items-center justify-around gap-1 bg-cockpit-bg border border-cockpit-border rounded-lg px-2 py-0.5">
                                    <div className="flex items-center gap-0.5">
                                      <span className="text-[11px] font-bold text-amber-400 mr-1">
                                        G
                                      </span>
                                      <button
                                        type="button"
                                        aria-label={tr('Improve Gunnery', 'Gunnery verbessern')}
                                        onClick={() =>
                                          handleAdjustPilotSkill(
                                            matchup.id,
                                            teamKey,
                                            uIdx,
                                            'gunnery',
                                            -1
                                          )
                                        }
                                        className="min-w-[38px] min-h-[40px] flex items-center justify-center text-slate-300 hover:text-white"
                                      >
                                        <Minus className="w-3.5 h-3.5" />
                                      </button>
                                      <span className="w-5 text-center text-xs font-bold font-mono">
                                        {unit.gunnery}
                                      </span>
                                      <button
                                        type="button"
                                        aria-label={tr('Worsen Gunnery', 'Gunnery verschlechtern')}
                                        onClick={() =>
                                          handleAdjustPilotSkill(
                                            matchup.id,
                                            teamKey,
                                            uIdx,
                                            'gunnery',
                                            1
                                          )
                                        }
                                        className="min-w-[38px] min-h-[40px] flex items-center justify-center text-slate-300 hover:text-white"
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                      </button>
                                    </div>

                                    <span className="text-slate-600">/</span>

                                    <div className="flex items-center gap-0.5">
                                      <span className="text-[11px] font-bold text-cyan-400 mr-1">
                                        P
                                      </span>
                                      <button
                                        type="button"
                                        aria-label={tr('Improve Piloting', 'Piloting verbessern')}
                                        onClick={() =>
                                          handleAdjustPilotSkill(
                                            matchup.id,
                                            teamKey,
                                            uIdx,
                                            'piloting',
                                            -1
                                          )
                                        }
                                        className="min-w-[38px] min-h-[40px] flex items-center justify-center text-slate-300 hover:text-white"
                                      >
                                        <Minus className="w-3.5 h-3.5" />
                                      </button>
                                      <span className="w-5 text-center text-xs font-bold font-mono">
                                        {unit.piloting}
                                      </span>
                                      <button
                                        type="button"
                                        aria-label={tr('Worsen Piloting', 'Piloting verschlechtern')}
                                        onClick={() =>
                                          handleAdjustPilotSkill(
                                            matchup.id,
                                            teamKey,
                                            uIdx,
                                            'piloting',
                                            1
                                          )
                                        }
                                        className="min-w-[38px] min-h-[40px] flex items-center justify-center text-slate-300 hover:text-white"
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
                                </div>

                                {/* Faction Pilot Tier Quick Presets */}
                                <div className="grid grid-cols-4 gap-1">
                                  {pilotPresets.map((pr) => {
                                    const isCur =
                                      unit.gunnery === pr.g &&
                                      unit.piloting === pr.p;
                                    return (
                                      <button
                                        key={`${pr.g}-${pr.p}`}
                                        type="button"
                                        onClick={() =>
                                          handleSetPilotSkillDirect(
                                            matchup.id,
                                            teamKey,
                                            uIdx,
                                            pr.g,
                                            pr.p
                                          )
                                        }
                                        className={`min-h-[36px] px-1 rounded text-[10px] font-bold border transition-colors ${
                                          isCur
                                            ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                                            : 'bg-cockpit-bg border-cockpit-border text-slate-400 hover:text-slate-200'
                                        }`}
                                      >
                                        {pr.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Card Action Buttons */}
                <div className="pt-3 border-t border-cockpit-border space-y-2">
                  <button
                    type="button"
                    disabled={busyActionId === `load-${matchup.id}`}
                    onClick={async () => {
                      setBusyActionId(`load-${matchup.id}`);
                      try {
                        await onLoadMatchupToCombat(matchup);
                      } finally {
                        setBusyActionId(null);
                      }
                    }}
                    className="w-full min-h-[46px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center justify-center gap-2 shadow transition-colors"
                  >
                    <Play className="w-4 h-4" />
                    <span>{tr('Load into Combat', 'Ins Gefecht laden')}</span>
                  </button>

                  {/* Save as Template Buttons */}
                  {onSaveTemplate && (
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          handleSaveAsTemplate(matchup, 'matchup', mIdx)
                        }
                        className="w-full min-h-[44px] px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-amber-200 text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-colors"
                      >
                        {savedToastKey === `${matchup.id}-matchup` ? (
                          <>
                            <Check className="w-4 h-4 text-emerald-400" />
                            <span>
                              {tr(
                                '1v1 Template Saved!',
                                '1v1-Template gespeichert!'
                              )}
                            </span>
                          </>
                        ) : (
                          <>
                            <Bookmark className="w-4 h-4" />
                            <span>
                              {tr(
                                'Save as Template (1v1 Matchup)',
                                '1v1 Matchup als Template speichern'
                              )}
                            </span>
                          </>
                        )}
                      </button>

                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleSaveAsTemplate(matchup, 'teamA', mIdx)
                          }
                          className="min-h-[44px] px-2.5 rounded-lg bg-cockpit-bg hover:bg-cockpit-card border border-amber-500/30 text-amber-300 text-xs font-bold flex items-center justify-center gap-1"
                        >
                          {savedToastKey === `${matchup.id}-teamA` ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                              <span>{tr('Saved', 'Gespeichert')}</span>
                            </>
                          ) : (
                            <>
                              <Bookmark className="w-3.5 h-3.5" />
                              <span>{tr('Save Team A', 'Team A speichern')}</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleSaveAsTemplate(matchup, 'teamB', mIdx)
                          }
                          className="min-h-[44px] px-2.5 rounded-lg bg-cockpit-bg hover:bg-cockpit-card border border-cyan-500/30 text-cyan-300 text-xs font-bold flex items-center justify-center gap-1"
                        >
                          {savedToastKey === `${matchup.id}-teamB` ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" />
                              <span>{tr('Saved', 'Gespeichert')}</span>
                            </>
                          ) : (
                            <>
                              <Bookmark className="w-3.5 h-3.5" />
                              <span>{tr('Save Team B', 'Team B speichern')}</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={busyActionId === `share-${matchup.id}`}
                    onClick={async () => {
                      setBusyActionId(`share-${matchup.id}`);
                      try {
                        await onShareMatchup(matchup);
                      } finally {
                        setBusyActionId(null);
                      }
                    }}
                    className="w-full min-h-[46px] px-4 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/50 text-cyan-200 font-bold flex items-center justify-center gap-2 transition-colors"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>
                      {tr(
                        'Share Matchup (QR / Live Room)',
                        'Mit Kumpel teilen (QR / Live-Raum)'
                      )}
                    </span>
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => onExportMatchupMul(matchup, 'A')}
                      className="min-h-[44px] px-3 rounded-lg bg-cockpit-bg hover:bg-cockpit-card border border-cockpit-border text-amber-300 text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>.mul Team A</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onExportMatchupMul(matchup, 'B')}
                      className="min-h-[44px] px-3 rounded-lg bg-cockpit-bg hover:bg-cockpit-card border border-cockpit-border text-cyan-300 text-xs font-bold flex items-center justify-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>.mul Team B</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default MatchmakerView;
