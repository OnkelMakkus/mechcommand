import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bookmark,
  Box,
  Calendar,
  Check,
  Database,
  Download,
  Lock,
  Minus,
  Play,
  Plus,
  RefreshCw,
  Scale,
  Share2,
  Sliders,
  Swords,
  Unlock
} from 'lucide-react';
import {
  ERA_YEAR_PRESETS,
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
  TechBase
} from '../../types/mech';
import type { ForceTemplate, TemplateUnitEntry } from '../../types/templates';
import { calculateAdjustedBv2 } from '../../engine/bv2';
import {
  generateBalancedMatchups,
  getFactionBaselinePilotSkills,
  getMatchingVariantsForMini,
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

  const [targetBv2, setTargetBv2] = useState<number>(5000);
  const [teamASize, setTeamASize] = useState<number>(4);
  const [teamBSize, setTeamBSize] = useState<number>(4);
  const [customFormationMode, setCustomFormationMode] = useState<boolean>(false);

  // Source Pool & Tactical Category
  const [sourcePool, setSourcePool] = useState<'hangar' | 'catalog'>(
    hangar.length > 0 ? 'hangar' : 'catalog'
  );
  const [category, setCategory] = useState<TacticalCategory>('balanced');

  // Year Range Filter (2439–3151/3155) + Older Chassis Toggle
  const [yearMin, setYearMin] = useState<number>(2781);
  const [yearMax, setYearMax] = useState<number>(3067);
  const [includeEarlierYears, setIncludeEarlierYears] = useState<boolean>(true);

  const [techMode, setTechMode] = useState<string>('MIXED');
  const [allowPilotSkillAdjustment, setAllowPilotSkillAdjustment] =
    useState<boolean>(true);
  const [balanceWeightClasses, setBalanceWeightClasses] =
    useState<boolean>(true);
  const [excludeUnderConstruction, setExcludeUnderConstruction] =
    useState<boolean>(true);
  const [pins, setPins] = useState<MatchmakerSlotPin[]>([]);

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
      allowPilotSkillAdjustment,
      balanceWeightClasses,
      pins: sourcePool === 'hangar' ? pins : [],
      yearMin,
      yearMax,
      includeEarlierYears,
      category,
      sourcePool,
      excludeUnderConstruction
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
        p.lockedVariantId === unit.mechId
    );
  };

  const togglePinUnit = (team: 'A' | 'B', unit: MatchedUnit) => {
    setPins((prev) => {
      const exists = prev.some(
        (p) =>
          p.team === team &&
          p.miniatureId === unit.miniatureId &&
          p.lockedVariantId === unit.mechId
      );
      if (exists) {
        return prev.filter(
          (p) =>
            !(
              p.team === team &&
              p.miniatureId === unit.miniatureId &&
              p.lockedVariantId === unit.mechId
            )
        );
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
              onClick={() => setSourcePool('hangar')}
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
              onClick={() => setSourcePool('catalog')}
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
          {/* Target BV2 */}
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

            {/* Start Year / Max Year Sliders + Numeric Inputs */}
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
                    disabled={includeEarlierYears}
                    onChange={(e) => handleYearMinChange(Number(e.target.value))}
                    className="flex-1 accent-amber-500 h-2 cursor-pointer disabled:opacity-40"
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

            {/* Prominent Older Chassis Toggle */}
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
                  `Allow Earlier Chassis (up to ${yearMax})`,
                  `Ältere Chassis zulassen (bis Endjahr ${yearMax})`
                )}
              </span>
              <span className="px-2 py-0.5 rounded text-[11px] uppercase bg-black/30">
                {includeEarlierYears
                  ? tr('ON (Default)', 'EIN (Standard)')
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

        {/* Toggles & Pins Summary */}
        <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-cockpit-border/70">
          <div className="flex flex-col sm:flex-row gap-2.5">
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

          {pins.length > 0 && sourcePool === 'hangar' && (
            <button
              type="button"
              onClick={() => setPins([])}
              className="min-h-[44px] px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>
                {tr(
                  `${pins.length} Mech(s) locked • Unlock all`,
                  `${pins.length} Mech(s) fixiert • Alle lösen`
                )}
              </span>
            </button>
          )}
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
            const diffBadgeColor =
              matchup.bvDiffPercent <= 2.5
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                : matchup.bvDiffPercent <= 6
                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                : 'bg-red-500/20 text-red-300 border-red-500/40';

            return (
              <div
                key={matchup.id}
                className="bg-cockpit-panel border border-cockpit-border rounded-xl p-4 flex flex-col justify-between gap-4 shadow-xl"
              >
                {/* Header & BV2 Comparison Bar */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-extrabold uppercase tracking-wider text-slate-200">
                        {tr(`Option #${mIdx + 1}`, `Option #${mIdx + 1}`)}
                      </span>
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/40 text-cyan-200">
                        {catLabel}
                      </span>
                    </div>
                    <span
                      className={`text-xs font-bold px-2.5 py-1 rounded-full border ${diffBadgeColor}`}
                    >
                      Δ {matchup.bvDifference} BV2 (±
                      {matchup.bvDiffPercent.toFixed(1)}%)
                    </span>
                  </div>

                  {/* Team A vs Team B Bar */}
                  <div className="bg-cockpit-bg border border-cockpit-border rounded-lg p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs font-bold">
                      <div className="text-amber-400">
                        TEAM A: {matchup.teamABv2.toLocaleString(numLocale)} BV2
                        <span className="text-slate-400 font-normal ml-1">
                          ({matchup.teamATonnage}t)
                        </span>
                      </div>
                      <div className="text-cyan-400 text-right">
                        TEAM B: {matchup.teamBBv2.toLocaleString(numLocale)} BV2
                        <span className="text-slate-400 font-normal ml-1">
                          ({matchup.teamBTonnage}t)
                        </span>
                      </div>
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
                                    {sourcePool === 'hangar' && (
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
                                    )}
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
