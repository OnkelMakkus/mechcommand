import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Box,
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
import type {
  MatchedUnit,
  MatchmakerConfig,
  MatchmakerSlotPin,
  MatchupResult,
  PhysicalMiniature
} from '../../types/hangar';
import type {
  EraTag,
  MechCatalogSummary,
  MechRecord,
  TechBase
} from '../../types/mech';
import { calculateAdjustedBv2 } from '../../engine/bv2';
import {
  generateBalancedMatchups,
  getMatchingVariantsForMini,
  recalculateMatchup
} from '../../engine/matchmaker';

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

const BV_PRESETS = [3000, 4000, 5000, 6000, 8000];

const FORMATION_PRESETS: Array<{
  id: string;
  label: string;
  a: number;
  b: number;
}> = [
  { id: '2v2', label: '2v2 Duell', a: 2, b: 2 },
  { id: '3v3', label: '3v3 Scharmützel', a: 3, b: 3 },
  { id: '4v4', label: '4v4 Lanze', a: 4, b: 4 },
  { id: '4v5', label: '4v5 Lanze vs. Stern', a: 4, b: 5 },
  { id: '5v5', label: '5v5 Stern', a: 5, b: 5 }
];

const TECH_OPTIONS: Array<{
  id: string;
  label: string;
  bases: TechBase[];
}> = [
  { id: 'IS', label: 'Inner Sphere', bases: ['Inner Sphere'] },
  { id: 'CLAN', label: 'Clan', bases: ['Clan'] },
  {
    id: 'MIXED',
    label: 'Mixed (Alle)',
    bases: ['Inner Sphere', 'Clan', 'Mixed']
  }
];

export const MatchmakerView: React.FC<MatchmakerViewProps> = ({
  hangar,
  catalog,
  customMechs,
  onLoadMatchupToCombat,
  onShareMatchup,
  onExportMatchupMul,
  onGoToHangar
}) => {
  const [targetBv2, setTargetBv2] = useState<number>(5000);
  const [teamASize, setTeamASize] = useState<number>(4);
  const [teamBSize, setTeamBSize] = useState<number>(4);
  const [customFormationMode, setCustomFormationMode] = useState<boolean>(false);
  const [allowedEras, setAllowedEras] = useState<EraTag[]>([
    'Succession Wars',
    'Clan Invasion',
    'Civil War'
  ]);
  const [techMode, setTechMode] = useState<string>('MIXED');
  const [allowPilotSkillAdjustment, setAllowPilotSkillAdjustment] =
    useState<boolean>(true);
  const [balanceWeightClasses, setBalanceWeightClasses] =
    useState<boolean>(true);
  const [pins, setPins] = useState<MatchmakerSlotPin[]>([]);

  const [matchups, setMatchups] = useState<MatchupResult[]>([]);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  const totalPhysicalMinis = useMemo(
    () => hangar.reduce((sum, m) => sum + Math.max(0, m.quantity), 0),
    [hangar]
  );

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
    const found = TECH_OPTIONS.find((t) => t.id === techMode);
    return found ? found.bases : ['Inner Sphere', 'Clan', 'Mixed'];
  }, [techMode]);

  const toggleEra = (era: EraTag) => {
    setAllowedEras((prev) => {
      if (prev.includes(era)) {
        if (prev.length === 1) return prev; // Keep at least 1 era active
        return prev.filter((e) => e !== era);
      }
      return [...prev, era];
    });
  };

  const handleGenerate = () => {
    setGenerationError(null);
    const needed = teamASize + teamBSize;
    if (totalPhysicalMinis < needed) {
      setGenerationError(
        `Für eine ${teamASize}v${teamBSize}-Aufstellung werden mindestens ${needed} physische Miniaturen im Hangar benötigt (aktuell: ${totalPhysicalMinis}).`
      );
      return;
    }

    const config: MatchmakerConfig = {
      targetBv2: Math.max(500, targetBv2),
      tolerancePercent: 8,
      teamASize,
      teamBSize,
      allowedEras,
      allowedTechBases,
      allowPilotSkillAdjustment,
      balanceWeightClasses,
      pins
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
          'Keine passenden Varianten für deine aktuellen Ära- und Tech-Filter gefunden. Aktiviere weitere Ären oder setze Tech-Base auf „Mixed“.'
        );
      } else {
        setMatchups(results);
      }
    } catch (err) {
      setGenerationError(
        err instanceof Error
          ? err.message
          : 'Fehler beim Generieren der Matchups.'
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
      const nextAdj = calculateAdjustedBv2(
        summary.bv2,
        unit.gunnery,
        unit.piloting
      );
      return {
        ...unit,
        mechId: summary.id,
        fullName: summary.fullName,
        tonnage: summary.tonnage,
        weightClass: summary.weightClass,
        baseBv2: summary.bv2,
        adjustedBv2: nextAdj
      };
    });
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
          allowedEras,
          allowedTechBases
        );
      }
    }
    if (!list.some((s) => s.id === unit.mechId)) {
      const current = mechSummaryMap.get(unit.mechId);
      if (current) list.unshift(current);
    }
    return list;
  };

  if (hangar.length === 0) {
    return (
      <div className="bg-cockpit-panel border border-cockpit-border rounded-xl p-8 text-center space-y-4">
        <Box className="w-12 h-12 text-amber-400 mx-auto" />
        <h2 className="text-xl font-bold text-slate-100">
          Keine physischen Miniaturen im Hangar
        </h2>
        <p className="text-sm text-slate-400 max-w-md mx-auto">
          Der 1v1-Matchmaker stellt faire Lanzen ausschließlich aus deinen
          tatsächlich vorhandenen Tisch-Miniaturen zusammen.
        </p>
        <button
          type="button"
          onClick={onGoToHangar}
          className="min-h-[46px] px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold inline-flex items-center gap-2"
        >
          <span>Jetzt Hangar befüllen</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-10">
      {/* Config Panel */}
      <div className="bg-cockpit-panel border border-cockpit-border rounded-xl p-4 sm:p-5 space-y-5 shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-cockpit-border pb-3">
          <div className="flex items-center gap-2.5">
            <Sliders className="w-5 h-5 text-amber-400" />
            <h2 className="text-lg font-bold text-slate-100">
              1v1 Tisch-Matchmaker Konfiguration
            </h2>
          </div>
          <div className="text-xs text-cyan-300 font-semibold">
            Verfügbar im Hangar: {totalPhysicalMinis} Miniaturen
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Target BV2 */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Ziel-BV2 pro Seite
              </label>
              <span className="text-lg font-bold text-amber-400">
                {targetBv2.toLocaleString('de-DE')} BV2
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
              Formation (Team A vs. Team B)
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
                    {f.label}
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
                Frei A/B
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
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-200"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-6 text-center font-bold">
                      {teamASize}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTeamASize((s) => Math.min(12, s + 1))}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-200"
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
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-200"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="w-6 text-center font-bold">
                      {teamBSize}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTeamBSize((s) => Math.min(12, s + 1))}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-200"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Era Chips & Tech Base */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-1">
          <div className="lg:col-span-8 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-300">
                Ära-Filter (Mehrfachauswahl)
              </label>
              <button
                type="button"
                onClick={() => setAllowedEras(ALL_ERAS)}
                className="text-xs text-cyan-400 hover:underline"
              >
                Alle Ären wählen
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {ALL_ERAS.map((era) => {
                const selected = allowedEras.includes(era);
                return (
                  <button
                    key={era}
                    type="button"
                    onClick={() => toggleEra(era)}
                    className={`min-h-[44px] px-3 rounded-lg text-xs font-bold border transition-colors ${
                      selected
                        ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                        : 'bg-cockpit-bg border-cockpit-border text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {era}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-300">
              Tech-Base
            </label>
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
                  {t.label}
                </button>
              ))}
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
              <span>Piloten-Skills anpassen (für exakte BV2)</span>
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
              <span>Gewichtsklassen ausbalancieren</span>
            </button>
          </div>

          {pins.length > 0 && (
            <button
              type="button"
              onClick={() => setPins([])}
              className="min-h-[44px] px-3 py-1.5 rounded-lg bg-amber-500/15 border border-amber-500/40 text-amber-300 text-xs font-bold flex items-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>{pins.length} Mech(s) fixiert • Alle lösen</span>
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
          <span>Faire 1v1-Matchups generieren</span>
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
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold uppercase tracking-wider text-slate-200">
                      Option #{mIdx + 1}
                    </span>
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
                        TEAM A: {matchup.teamABv2.toLocaleString('de-DE')} BV2
                        <span className="text-slate-400 font-normal ml-1">
                          ({matchup.teamATonnage}t)
                        </span>
                      </div>
                      <div className="text-cyan-400 text-right">
                        TEAM B: {matchup.teamBBv2.toLocaleString('de-DE')} BV2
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
                        <div key={idx}>⚠️ {w}</div>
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
                            {units.length} Mechs)
                          </span>
                          <span>
                            {isTeamA ? matchup.teamATonnage : matchup.teamBTonnage}{' '}
                            Tonnen
                          </span>
                        </div>

                        <div className="space-y-2">
                          {units.map((unit, uIdx) => {
                            const pinned = isUnitPinned(teamKey, unit);
                            const variants = getVariantsForUnitDropdown(unit);

                            return (
                              <div
                                key={`${teamKey}-${unit.miniatureId}-${uIdx}`}
                                className={`rounded-lg border p-2.5 space-y-2 ${
                                  pinned
                                    ? 'bg-amber-500/10 border-amber-400/70'
                                    : 'bg-cockpit-card border-cockpit-border'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="font-bold text-sm text-slate-100 truncate">
                                      {unit.fullName}
                                    </div>
                                    <div className="text-xs text-slate-400">
                                      {unit.tonnage}t • {unit.weightClass} •
                                      Basis {unit.baseBv2} BV2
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
                                          ? 'Fixierung aufheben'
                                          : 'Mech für nächsten Wurf fixieren'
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

                                {/* Live Variant Dropdown + Pilot G/P Adjuster */}
                                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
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
                                    aria-label={`Variante für ${unit.chassis}`}
                                    className="flex-1 min-h-[44px] px-2.5 rounded-lg bg-cockpit-bg border border-cockpit-border text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
                                  >
                                    {variants.map((v) => (
                                      <option key={v.id} value={v.id}>
                                        {v.fullName} ({v.bv2} BV • {v.era})
                                      </option>
                                    ))}
                                  </select>

                                  {/* Gunnery / Piloting Quick Adjusters */}
                                  <div className="flex items-center justify-between gap-1.5 bg-cockpit-bg border border-cockpit-border rounded-lg px-2 py-0.5 shrink-0">
                                    <div className="flex items-center gap-0.5">
                                      <span className="text-[11px] font-bold text-amber-400 mr-0.5">
                                        G
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleAdjustPilotSkill(
                                            matchup.id,
                                            teamKey,
                                            uIdx,
                                            'gunnery',
                                            -1
                                          )
                                        }
                                        className="min-w-[36px] min-h-[40px] flex items-center justify-center text-slate-300 hover:text-white"
                                      >
                                        <Minus className="w-3.5 h-3.5" />
                                      </button>
                                      <span className="w-4 text-center text-xs font-bold">
                                        {unit.gunnery}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleAdjustPilotSkill(
                                            matchup.id,
                                            teamKey,
                                            uIdx,
                                            'gunnery',
                                            1
                                          )
                                        }
                                        className="min-w-[36px] min-h-[40px] flex items-center justify-center text-slate-300 hover:text-white"
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                      </button>
                                    </div>

                                    <span className="text-slate-600">/</span>

                                    <div className="flex items-center gap-0.5">
                                      <span className="text-[11px] font-bold text-cyan-400 mr-0.5">
                                        P
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleAdjustPilotSkill(
                                            matchup.id,
                                            teamKey,
                                            uIdx,
                                            'piloting',
                                            -1
                                          )
                                        }
                                        className="min-w-[36px] min-h-[40px] flex items-center justify-center text-slate-300 hover:text-white"
                                      >
                                        <Minus className="w-3.5 h-3.5" />
                                      </button>
                                      <span className="w-4 text-center text-xs font-bold">
                                        {unit.piloting}
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleAdjustPilotSkill(
                                            matchup.id,
                                            teamKey,
                                            uIdx,
                                            'piloting',
                                            1
                                          )
                                        }
                                        className="min-w-[36px] min-h-[40px] flex items-center justify-center text-slate-300 hover:text-white"
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </div>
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
                    <span>Ins Gefecht laden</span>
                  </button>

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
                    <span>Mit Kumpel teilen (QR / Live-Raum)</span>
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
