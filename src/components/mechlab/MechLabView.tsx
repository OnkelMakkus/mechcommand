import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Cpu,
  Crosshair,
  Download,
  Flame,
  FolderOpen,
  Minus,
  PackagePlus,
  Plus,
  RotateCcw,
  Save,
  Search,
  Shield,
  Sliders,
  Swords,
  Trash2,
  Wrench
} from 'lucide-react';
import {
  ALL_HIT_LOCATIONS,
  AmmoBin,
  ArmorType,
  ArmorZone,
  EngineType,
  EraTag,
  HeatSinkType,
  HitLocation,
  MechRecord,
  MechWeaponMount,
  StructureType,
  TechBase,
  WeaponDef
} from '../../types/mech';
import { WEAPON_DEFS } from '../../data/weapons';
import { calculateMechBv2 } from '../../engine/bv2';
import { exportMtf } from '../../engine/mtf';
import { useI18n } from '../../i18n/I18nContext';
import {
  buildAndValidateMech,
  calculateTonnageBreakdown,
  cloneMechToDraft,
  createBlankMechDraft,
  createMaxArmorForTonnage,
  createZeroArmor,
  getAmmoBinWeight,
  getArmorWeight,
  getArmorZoneLabel,
  getEndoFerroSlotCounts,
  getEngineWeight,
  getGyroWeight,
  getHeatSinkStats,
  getInternalStructureWeight,
  getJumpJetsWeight,
  getLocationLabel,
  getMaxArmorByLocation,
  getTotalArmorPoints,
  getTotalMaxArmorPoints,
  LOCATION_SLOT_CAPACITY,
  lookupWeaponDef
} from './mechBuilderUtils';

export interface MechLabViewProps {
  initialMech?: MechRecord | null;
  customMechs: MechRecord[];
  onSaveCustomMech: (mech: MechRecord) => void;
  onDeleteCustomMech: (id: string) => void;
  onSendToCombat: (mech: MechRecord, team: 'A' | 'B') => void;
  onAddChassisToHangar: (chassis: string, exactModel?: string) => void;
}

type MechLabTab = 'chassis' | 'armor' | 'weapons' | 'saved';
type WeaponCategoryFilter = 'ALL' | 'Energy' | 'Ballistic' | 'Missile' | 'Physical' | 'Equipment';

const TONNAGE_STEPS: number[] = [
  20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 75, 80, 85, 90, 95, 100
];

const ERA_OPTIONS: Array<{ value: EraTag; labelEn: string; labelDe: string }> = [
  { value: 'Star League', labelEn: 'Star League (2750)', labelDe: 'Sternenbund (2750)' },
  { value: 'Succession Wars', labelEn: 'Succession Wars (3025)', labelDe: 'Nachfolgekriege (3025)' },
  { value: 'Clan Invasion', labelEn: 'Clan Invasion (3050–3058)', labelDe: 'Clan-Invasion (3050–3058)' },
  { value: 'Civil War', labelEn: 'Civil War (3062)', labelDe: 'Bürgerkrieg (3062)' },
  { value: 'Jihad', labelEn: 'Jihad (3072)', labelDe: 'Jihad (3072)' },
  { value: 'Dark Age', labelEn: 'Dark Age (3132)', labelDe: 'Dark Age (3132)' },
  { value: 'ilClan', labelEn: 'ilClan (3151)', labelDe: 'ilClan (3151)' }
];

const WEIGHT_CLASS_EN: Record<string, string> = {
  Light: 'Light',
  Medium: 'Medium',
  Heavy: 'Heavy',
  Assault: 'Assault'
};

const WEIGHT_CLASS_DE: Record<string, string> = {
  Light: 'Leicht',
  Medium: 'Mittel',
  Heavy: 'Schwer',
  Assault: 'Überschwer'
};

function formatAmmoName(weapon: WeaponDef, techBase: TechBase): string {
  const prefix = techBase === 'Clan' ? 'Clan' : 'IS';
  const cleanName = weapon.name.replace(/^(IS|Clan)\s+/i, '').trim();
  return `${prefix} ${cleanName} Ammo`;
}

function triggerMtfDownload(mech: MechRecord): void {
  const content = exportMtf(mech);
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const safeFilename = `${mech.chassis}_${mech.model}`
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${safeFilename || 'custom_mech'}.mtf`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export const MechLabView: React.FC<MechLabViewProps> = ({
  initialMech,
  customMechs,
  onSaveCustomMech,
  onDeleteCustomMech,
  onSendToCombat,
  onAddChassisToHangar
}) => {
  const { lang, tr } = useI18n();
  const [activeTab, setActiveTab] = useState<MechLabTab>('chassis');
  const [draft, setDraft] = useState<MechRecord>(() => {
    if (initialMech) {
      return initialMech.isCustom
        ? buildAndValidateMech(initialMech, lang).mech
        : cloneMechToDraft(initialMech);
    }
    return createBlankMechDraft(50);
  });

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [showValidationDetails, setShowValidationDetails] = useState<boolean>(false);

  // Weapons & Ammo Picker State
  const [weaponSearch, setWeaponSearch] = useState<string>('');
  const [categoryFilter, setCategoryFilter] = useState<WeaponCategoryFilter>('ALL');
  const [targetLocation, setTargetLocation] = useState<HitLocation>('RT');
  const [rearMount, setRearMount] = useState<boolean>(false);

  useEffect(() => {
    if (!initialMech) return;
    setDraft(
      initialMech.isCustom
        ? buildAndValidateMech(initialMech, lang).mech
        : cloneMechToDraft(initialMech)
    );
    setActiveTab('chassis');
  }, [initialMech, lang]);

  useEffect(() => {
    if (!statusMessage) return;
    const timer = window.setTimeout(() => setStatusMessage(null), 3200);
    return () => window.clearTimeout(timer);
  }, [statusMessage]);

  const validation = useMemo(() => buildAndValidateMech(draft, lang), [draft, lang]);
  const validatedMech = validation.mech;

  const bv2Details = useMemo(() => calculateMechBv2(validatedMech), [validatedMech]);
  const tonnageBreakdown = useMemo(
    () => calculateTonnageBreakdown(validatedMech),
    [validatedMech]
  );

  const alphaHeat = useMemo(
    () => validatedMech.weapons.reduce((sum, w) => sum + (w.heat || 0), 0),
    [validatedMech.weapons]
  );

  const maxArmorByLoc = useMemo(
    () => getMaxArmorByLocation(validatedMech.tonnage),
    [validatedMech.tonnage]
  );
  const totalArmorPoints = useMemo(
    () => getTotalArmorPoints(validatedMech.armor),
    [validatedMech.armor]
  );
  const totalMaxArmorPoints = useMemo(
    () => getTotalMaxArmorPoints(validatedMech.tonnage),
    [validatedMech.tonnage]
  );

  const hsStats = useMemo(
    () =>
      getHeatSinkStats(
        validatedMech.engineRating,
        validatedMech.heatSinksCount,
        validatedMech.heatSinkType,
        validatedMech.techBase
      ),
    [
      validatedMech.engineRating,
      validatedMech.heatSinksCount,
      validatedMech.heatSinkType,
      validatedMech.techBase
    ]
  );

  const endoFerroSlots = useMemo(
    () =>
      getEndoFerroSlotCounts(
        validatedMech.structureType,
        validatedMech.armorType,
        validatedMech.techBase
      ),
    [validatedMech.structureType, validatedMech.armorType, validatedMech.techBase]
  );

  const isTorsoTarget =
    targetLocation === 'CT' || targetLocation === 'LT' || targetLocation === 'RT';

  useEffect(() => {
    if (!isTorsoTarget && rearMount) {
      setRearMount(false);
    }
  }, [isTorsoTarget, rearMount]);

  const filteredWeapons = useMemo<WeaponDef[]>(() => {
    const activeBase = validatedMech.techBase === 'Clan' ? 'Clan' : 'Inner Sphere';
    const q = weaponSearch.trim().toLowerCase();
    const catalog: WeaponDef[] = WEAPON_DEFS;
    return catalog.filter((w: WeaponDef) => {
      if (w.techBase !== activeBase) return false;
      if (categoryFilter !== 'ALL' && w.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        w.name.toLowerCase().includes(q) ||
        w.id.toLowerCase().includes(q) ||
        w.aliases?.some((a: string) => a.toLowerCase().includes(q))
      );
    });
  }, [validatedMech.techBase, categoryFilter, weaponSearch]);

  const updateDraft = (updater: (prev: MechRecord) => MechRecord) => {
    setDraft((prev) => updater(prev));
  };

  const handleTonnageChange = (newTonnage: number) => {
    updateDraft((prev) => {
      const minWalk = Math.max(1, Math.ceil(100 / newTonnage));
      const maxWalk = Math.max(1, Math.floor(400 / newTonnage));
      const clampedWalk = Math.max(minWalk, Math.min(maxWalk, prev.walkMP));
      const clampedJump = Math.min(prev.jumpMP, clampedWalk);

      const newMaxArmor = getMaxArmorByLocation(newTonnage);
      const nextArmor = { ...prev.armor };
      nextArmor.HD = Math.min(nextArmor.HD, newMaxArmor.HD);
      nextArmor.LA = Math.min(nextArmor.LA, newMaxArmor.LA);
      nextArmor.RA = Math.min(nextArmor.RA, newMaxArmor.RA);
      nextArmor.LL = Math.min(nextArmor.LL, newMaxArmor.LL);
      nextArmor.RL = Math.min(nextArmor.RL, newMaxArmor.RL);

      for (const [front, rear, loc] of [
        ['CT', 'CTR', 'CT'],
        ['LT', 'LTR', 'LT'],
        ['RT', 'RTR', 'RT']
      ] as const) {
        const total = nextArmor[front] + nextArmor[rear];
        if (total > newMaxArmor[loc]) {
          const rearVal = Math.min(nextArmor[rear], Math.floor(newMaxArmor[loc] * 0.25));
          nextArmor[rear] = rearVal;
          nextArmor[front] = Math.max(0, newMaxArmor[loc] - rearVal);
        }
      }

      return {
        ...prev,
        tonnage: newTonnage,
        walkMP: clampedWalk,
        jumpMP: clampedJump,
        armor: nextArmor
      };
    });
  };

  const handleWalkMpDelta = (delta: number) => {
    updateDraft((prev) => {
      const minWalk = Math.max(1, Math.ceil(100 / prev.tonnage));
      const maxWalk = Math.max(1, Math.floor(400 / prev.tonnage));
      const nextWalk = Math.max(minWalk, Math.min(maxWalk, prev.walkMP + delta));
      return {
        ...prev,
        walkMP: nextWalk,
        jumpMP: Math.min(prev.jumpMP, nextWalk)
      };
    });
  };

  const handleJumpMpDelta = (delta: number) => {
    updateDraft((prev) => {
      const nextJump = Math.max(0, Math.min(prev.walkMP, prev.jumpMP + delta));
      return {
        ...prev,
        jumpMP: nextJump
      };
    });
  };

  const handleHeatSinkDelta = (delta: number) => {
    updateDraft((prev) => ({
      ...prev,
      heatSinksCount: Math.max(10, Math.min(40, prev.heatSinksCount + delta))
    }));
  };

  const handleTechBaseChange = (newBase: TechBase) => {
    updateDraft((prev) => ({
      ...prev,
      techBase: newBase,
      era:
        newBase === 'Clan' &&
        (prev.era === 'Star League' || prev.era === 'Succession Wars')
          ? 'Clan Invasion'
          : prev.era
    }));
  };

  const handleArmorZoneChange = (zone: ArmorZone, nextVal: number) => {
    updateDraft((prev) => {
      const maxLoc = getMaxArmorByLocation(prev.tonnage);
      const clampedNonNeg = Math.max(0, Math.floor(nextVal));
      const nextArmor = { ...prev.armor };

      if (zone === 'HD') {
        nextArmor.HD = Math.min(maxLoc.HD, clampedNonNeg);
      } else if (zone === 'LA' || zone === 'RA' || zone === 'LL' || zone === 'RL') {
        nextArmor[zone] = Math.min(maxLoc[zone], clampedNonNeg);
      } else if (zone === 'CT') {
        nextArmor.CT = Math.min(maxLoc.CT - nextArmor.CTR, clampedNonNeg);
      } else if (zone === 'CTR') {
        nextArmor.CTR = Math.min(maxLoc.CT - nextArmor.CT, clampedNonNeg);
      } else if (zone === 'LT') {
        nextArmor.LT = Math.min(maxLoc.LT - nextArmor.LTR, clampedNonNeg);
      } else if (zone === 'LTR') {
        nextArmor.LTR = Math.min(maxLoc.LT - nextArmor.LT, clampedNonNeg);
      } else if (zone === 'RT') {
        nextArmor.RT = Math.min(maxLoc.RT - nextArmor.RTR, clampedNonNeg);
      } else if (zone === 'RTR') {
        nextArmor.RTR = Math.min(maxLoc.RT - nextArmor.RT, clampedNonNeg);
      }

      return {
        ...prev,
        armor: nextArmor
      };
    });
  };

  const handleMaxArmor = () => {
    updateDraft((prev) => ({
      ...prev,
      armor: createMaxArmorForTonnage(prev.tonnage)
    }));
    setStatusMessage(tr('Maximum armor allocated.', 'Maximale Panzerung verteilt.'));
  };

  const handleClearArmor = () => {
    updateDraft((prev) => ({
      ...prev,
      armor: createZeroArmor()
    }));
    setStatusMessage(tr('All armor stripped.', 'Gesamte Panzerung entfernt.'));
  };

  const handleAddWeapon = (wDef: WeaponDef) => {
    const newMount: MechWeaponMount = {
      id: `wpn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: wDef.name,
      weaponDefId: wDef.id,
      location: targetLocation,
      rear: isTorsoTarget ? rearMount : false,
      heat: wDef.heat,
      damage: wDef.damage,
      damageText: wDef.damageText,
      minRange: wDef.minRange,
      shortRange: wDef.shortRange,
      mediumRange: wDef.mediumRange,
      longRange: wDef.longRange,
      ammoType:
        wDef.ammoPerTon && wDef.ammoPerTon > 0
          ? wDef.name.replace(/^(IS|Clan)\s+/i, '')
          : undefined
    };

    updateDraft((prev) => ({
      ...prev,
      weapons: [...prev.weapons, newMount]
    }));
  };

  const handleAddAmmo = (wDef: WeaponDef) => {
    if (!wDef.ammoPerTon || wDef.ammoPerTon <= 0) return;
    const newBin: AmmoBin = {
      id: `ammo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      ammoType: formatAmmoName(wDef, validatedMech.techBase),
      location: targetLocation,
      slotIndex: 0,
      shotsMax: wDef.ammoPerTon,
      explosive: wDef.explosive !== false
    };

    updateDraft((prev) => ({
      ...prev,
      ammoBins: [...prev.ammoBins, newBin]
    }));
  };

  const handleRemoveWeapon = (weaponId: string) => {
    updateDraft((prev) => ({
      ...prev,
      weapons: prev.weapons.filter((w) => w.id !== weaponId)
    }));
  };

  const handleRemoveAmmo = (ammoId: string) => {
    updateDraft((prev) => ({
      ...prev,
      ammoBins: prev.ammoBins.filter((b) => b.id !== ammoId)
    }));
  };

  const handleToggleCase = (loc: 'LT' | 'RT' | 'CT') => {
    updateDraft((prev) => ({
      ...prev,
      hasCase: {
        ...prev.hasCase,
        [loc]: !prev.hasCase?.[loc]
      }
    }));
  };

  const handleToggleArmActuator = (
    arm: 'LA' | 'RA',
    actuatorType: 'lower' | 'hand'
  ) => {
    updateDraft((prev) => {
      const currentSlots = prev.criticals[arm] ?? [];
      const hasLower =
        currentSlots.length === 0 ||
        !currentSlots.some((s) => s.name === 'Shoulder') ||
        currentSlots.some((s) => s.name === 'Lower Arm Actuator');
      const hasHand =
        hasLower &&
        (currentSlots.length === 0 ||
          !currentSlots.some((s) => s.name === 'Shoulder') ||
          currentSlots.some((s) => s.name === 'Hand Actuator'));

      let nextLower = hasLower;
      let nextHand = hasHand;

      if (actuatorType === 'lower') {
        nextLower = !hasLower;
        if (!nextLower) nextHand = false;
      } else {
        nextHand = !hasHand;
        if (nextHand) nextLower = true;
      }

      const syntheticSlots = [
        { slotIndex: 0, name: 'Shoulder', kind: 'actuator' as const, crittable: true },
        {
          slotIndex: 1,
          name: 'Upper Arm Actuator',
          kind: 'actuator' as const,
          crittable: true
        }
      ];
      if (nextLower) {
        syntheticSlots.push({
          slotIndex: 2,
          name: 'Lower Arm Actuator',
          kind: 'actuator' as const,
          crittable: true
        });
      }
      if (nextHand) {
        syntheticSlots.push({
          slotIndex: 3,
          name: 'Hand Actuator',
          kind: 'actuator' as const,
          crittable: true
        });
      }

      return {
        ...prev,
        criticals: {
          ...prev.criticals,
          [arm]: syntheticSlots
        }
      };
    });
  };

  const handleSaveMech = () => {
    onSaveCustomMech(validatedMech);
    setStatusMessage(
      tr(`"${validatedMech.fullName}" saved!`, `"${validatedMech.fullName}" gespeichert!`)
    );
  };

  const handleNewBlank = () => {
    const fresh = createBlankMechDraft(validatedMech.tonnage);
    setDraft(fresh);
    setStatusMessage(tr('New mech draft created.', 'Neuer Mech-Entwurf erstellt.'));
  };

  const handleCloneCurrent = () => {
    const cloned = cloneMechToDraft(validatedMech);
    setDraft(cloned);
    setStatusMessage(
      tr(`Clone "${cloned.fullName}" created.`, `Kopie "${cloned.fullName}" erstellt.`)
    );
  };

  const isValid = validation.errors.length === 0;
  const minWalkForTonnage = Math.max(1, Math.ceil(100 / validatedMech.tonnage));
  const maxWalkForTonnage = Math.max(1, Math.floor(400 / validatedMech.tonnage));
  const getWeightClassLabel = (wc: string) =>
    tr(WEIGHT_CLASS_EN[wc] ?? wc, WEIGHT_CLASS_DE[wc] ?? wc);
  const getRulesLevelLabel = (rl: string) =>
    rl === 'Introductory'
      ? tr('Introductory', 'Einführung (IntroTech)')
      : rl === 'Standard'
      ? tr('Standard', 'Standard')
      : rl;

  return (
    <div className="flex flex-col gap-4 pb-10 text-slate-100">
      {/* Compact Mobile Sticky Summary Bar (< lg) */}
      <div className="sticky top-[56px] z-20 lg:hidden bg-cockpit-panel/95 backdrop-blur border border-cockpit-border rounded-xl px-3 py-1.5 shadow-lg">
        <div className="min-h-[32px] flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 min-w-0 truncate">
            <span
              className={`font-bold ${
                validation.remainingTonnage < 0 ? 'text-red-400' : 'text-amber-400'
              }`}
            >
              {validation.usedTonnage.toFixed(1)}/{validatedMech.tonnage}t
            </span>
            <span className="text-slate-500">•</span>
            <span className="font-bold text-amber-300">
              BV {bv2Details.total.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US')}
            </span>
            <span className="text-slate-500">•</span>
            {isValid ? (
              <span className="inline-flex items-center gap-1 text-emerald-400 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>✓</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-red-400 font-semibold">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>⚠ {validation.errors.length}</span>
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setShowValidationDetails((prev) => !prev)}
            className="min-h-[32px] px-2.5 py-1 rounded-lg bg-cockpit-card border border-cockpit-border text-cyan-300 font-semibold shrink-0"
          >
            {showValidationDetails
              ? tr('Hide', 'Ausblenden')
              : tr('Details', 'Details')}
          </button>
        </div>

        {showValidationDetails && (
          <div className="mt-2 pt-2 border-t border-cockpit-border max-h-48 overflow-y-auto space-y-1.5 text-xs">
            {validation.errors.map((err, i) => (
              <div key={`m-err-${i}`} className="flex items-start gap-1.5 text-red-300">
                <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                <span>{err}</span>
              </div>
            ))}
            {validation.warnings.map((warn, i) => (
              <div key={`m-warn-${i}`} className="flex items-start gap-1.5 text-amber-300">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span>{warn}</span>
              </div>
            ))}
            {isValid && validation.warnings.length === 0 && (
              <div className="flex items-center gap-1.5 text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>
                  {tr(
                    `All construction rules satisfied. Speed Factor: ${bv2Details.speedFactor.toFixed(2)}`,
                    `Alle Konstruktionsregeln erfüllt. Speed-Faktor: ${bv2Details.speedFactor.toFixed(2)}`
                  )}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Full Live Stats Header (non-sticky on mobile, sticky on lg+) */}
      <div className="lg:sticky lg:top-[64px] lg:z-20 bg-cockpit-panel/95 backdrop-blur border border-cockpit-border rounded-xl p-3 sm:p-4 shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Identity & Save Controls */}
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-lg bg-cockpit-card border border-cockpit-border text-amber-400 shrink-0">
              <Wrench className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-bold text-slate-100 truncate">
                  {validatedMech.fullName}
                </h2>
                <span className="text-xs px-2 py-0.5 rounded bg-cockpit-card border border-cockpit-border text-cyan-300 font-medium">
                  {validatedMech.tonnage}t • {getWeightClassLabel(validatedMech.weightClass)}
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate">
                {tr('Custom MechLab', 'Custom Mech-Lab')} • {validatedMech.techBase} •{' '}
                {validatedMech.engineRating} {validatedMech.engineType}{' '}
                {tr('Engine', 'Reaktor')} • {getRulesLevelLabel(validatedMech.rulesLevel)}
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleNewBlank}
              className="min-h-[44px] px-3 py-2 rounded-lg bg-cockpit-card hover:bg-slate-800 border border-cockpit-border text-slate-200 text-xs sm:text-sm font-medium flex items-center gap-1.5 transition-colors"
              title={tr('New blank draft', 'Neuer leerer Entwurf')}
            >
              <RotateCcw className="w-4 h-4 text-cyan-400" />
              <span className="hidden sm:inline">{tr('New', 'Neu')}</span>
            </button>
            <button
              type="button"
              onClick={() => triggerMtfDownload(validatedMech)}
              className="min-h-[44px] px-3 py-2 rounded-lg bg-cockpit-card hover:bg-slate-800 border border-cyan-500/40 text-cyan-300 text-xs sm:text-sm font-medium flex items-center gap-1.5 transition-colors"
              title={tr('Export as MegaMekLab .mtf file', 'Als MegaMekLab .mtf Datei exportieren')}
            >
              <Download className="w-4 h-4" />
              <span>{tr('Export .mtf', '.MTF')}</span>
            </button>
            <button
              type="button"
              onClick={handleSaveMech}
              className="min-h-[44px] px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>{tr('Save', 'Speichern')}</span>
            </button>
          </div>
        </div>

        {/* Live Metrics Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 mt-3">
          {/* Tonnage */}
          <div
            className={`rounded-lg p-2.5 border ${
              validation.remainingTonnage < 0
                ? 'bg-red-950/50 border-red-500/60'
                : 'bg-cockpit-card border-cockpit-border'
            }`}
          >
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              {tr('Tonnage', 'Tonnage')}
            </div>
            <div className="text-sm sm:text-base font-bold mt-0.5 flex items-baseline gap-1">
              <span
                className={
                  validation.remainingTonnage < 0 ? 'text-red-400' : 'text-amber-400'
                }
              >
                {validation.usedTonnage.toFixed(1)}
              </span>
              <span className="text-slate-400 text-xs">
                / {validatedMech.tonnage.toFixed(1)} t
              </span>
            </div>
            <div className="text-[11px] text-slate-400">
              {validation.remainingTonnage >= 0
                ? tr(
                    `${validation.remainingTonnage.toFixed(1)} t free`,
                    `${validation.remainingTonnage.toFixed(1)} t frei`
                  )
                : tr(
                    `${Math.abs(validation.remainingTonnage).toFixed(1)} t overweight`,
                    `${Math.abs(validation.remainingTonnage).toFixed(1)} t Übergewicht`
                  )}
            </div>
          </div>

          {/* Movement MP */}
          <div className="rounded-lg p-2.5 bg-cockpit-card border border-cockpit-border">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              {tr('Movement (MP)', 'Bewegung (MP)')}
            </div>
            <div className="text-sm sm:text-base font-bold text-cyan-300 mt-0.5">
              {validatedMech.walkMP} / {validatedMech.runMP} / {validatedMech.jumpMP}
            </div>
            <div className="text-[11px] text-slate-400">
              {tr('Walk / Run / Jump', 'Gehen / Laufen / Springen')}
            </div>
          </div>

          {/* Heat Dissipation vs Alpha */}
          <div className="rounded-lg p-2.5 bg-cockpit-card border border-cockpit-border">
            <div className="text-[11px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-amber-400" />
              {tr('Heat (Sink / Alpha)', 'Hitze (Kühlung / Alpha)')}
            </div>
            <div className="text-sm sm:text-base font-bold mt-0.5">
              <span className="text-emerald-400">{validatedMech.heatDissipation}</span>
              <span className="text-slate-500 mx-1">vs</span>
              <span
                className={
                  alphaHeat > validatedMech.heatDissipation
                    ? 'text-amber-400'
                    : 'text-slate-200'
                }
              >
                {alphaHeat}
              </span>
            </div>
            <div className="text-[11px] text-slate-400">
              {tr('Delta:', 'Delta:')}{' '}
              {alphaHeat - validatedMech.heatDissipation > 0
                ? tr(
                    `+${alphaHeat - validatedMech.heatDissipation} Heat`,
                    `+${alphaHeat - validatedMech.heatDissipation} Hitze`
                  )
                : tr(
                    `${alphaHeat - validatedMech.heatDissipation} Reserve`,
                    `${alphaHeat - validatedMech.heatDissipation} Reserve`
                  )}
            </div>
          </div>

          {/* Live BV2 */}
          <div className="rounded-lg p-2.5 bg-cockpit-card border border-amber-500/40">
            <div className="text-[11px] uppercase tracking-wider text-amber-300 font-semibold">
              {tr('Live BV2', 'Live BV2')}
            </div>
            <div className="text-base sm:text-lg font-extrabold text-amber-400 mt-0.5">
              {bv2Details.total.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US')}
            </div>
            <div className="text-[11px] text-slate-300 truncate">
              {tr('Def', 'Def')}: {Math.round(bv2Details.defensive)} • {tr('Off', 'Off')}:{' '}
              {Math.round(bv2Details.offensive)}
            </div>
          </div>

          {/* Validation Badge */}
          <button
            type="button"
            onClick={() => setShowValidationDetails((prev) => !prev)}
            className={`col-span-2 sm:col-span-1 rounded-lg p-2.5 border text-left transition-colors min-h-[44px] ${
              isValid
                ? 'bg-emerald-950/40 border-emerald-500/50 hover:bg-emerald-950/60'
                : 'bg-red-950/50 border-red-500/60 hover:bg-red-950/70'
            }`}
          >
            <div className="text-[11px] uppercase tracking-wider text-slate-300 flex items-center justify-between">
              <span>{tr('Status', 'Status')}</span>
              <span className="underline text-[10px]">{tr('Details', 'Details')}</span>
            </div>
            <div className="flex items-center gap-1.5 mt-0.5">
              {isValid ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-xs sm:text-sm font-bold text-emerald-300">
                    {tr('Legal / Valid', 'Regelkonform')}
                  </span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                  <span className="text-xs sm:text-sm font-bold text-red-300">
                    {validation.errors.length}{' '}
                    {validation.errors.length === 1
                      ? tr('Error', 'Fehler')
                      : tr('Errors', 'Fehler')}
                  </span>
                </>
              )}
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {isValid
                ? validation.warnings[0] ??
                  tr('Ready for Combat & Export', 'Bereit für Gefecht & Export')
                : validation.errors[0]}
            </div>
          </button>
        </div>

        {/* Status Toast or Expanded Validation Errors */}
        {statusMessage && (
          <div className="mt-2.5 px-3 py-1.5 rounded-lg bg-cyan-950/70 border border-cyan-500/40 text-cyan-200 text-xs font-medium">
            {statusMessage}
          </div>
        )}

        {(!isValid || showValidationDetails) && (
          <div className="mt-2.5 p-3 rounded-lg bg-cockpit-bg/90 border border-cockpit-border space-y-1.5 text-xs">
            {validation.errors.map((err, i) => (
              <div key={`err-${i}`} className="flex items-start gap-2 text-red-300">
                <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{err}</span>
              </div>
            ))}
            {validation.warnings.map((warn, i) => (
              <div key={`warn-${i}`} className="flex items-start gap-2 text-amber-300">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <span>{warn}</span>
              </div>
            ))}
            {isValid && validation.warnings.length === 0 && (
              <div className="flex items-center gap-2 text-emerald-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <span>
                  {tr(
                    `All construction rules satisfied. Speed Factor: ${bv2Details.speedFactor.toFixed(2)}`,
                    `Alle Konstruktionsregeln erfüllt. Speed-Faktor: ${bv2Details.speedFactor.toFixed(2)}`
                  )}
                </span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Section Navigation Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('chassis')}
          className={`min-h-[48px] px-3 py-2.5 rounded-xl font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 border transition-colors ${
            activeTab === 'chassis'
              ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
              : 'bg-cockpit-panel text-slate-200 border-cockpit-border hover:bg-cockpit-card'
          }`}
        >
          <Sliders className="w-4 h-4 shrink-0" />
          <span>{tr('Chassis & Engine', 'Chassis & Antrieb')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('armor')}
          className={`min-h-[48px] px-3 py-2.5 rounded-xl font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 border transition-colors ${
            activeTab === 'armor'
              ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
              : 'bg-cockpit-panel text-slate-200 border-cockpit-border hover:bg-cockpit-card'
          }`}
        >
          <Shield className="w-4 h-4 shrink-0" />
          <span>
            {tr('Armor', 'Panzerung')} ({totalArmorPoints}/{totalMaxArmorPoints})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('weapons')}
          className={`min-h-[48px] px-3 py-2.5 rounded-xl font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 border transition-colors ${
            activeTab === 'weapons'
              ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
              : 'bg-cockpit-panel text-slate-200 border-cockpit-border hover:bg-cockpit-card'
          }`}
        >
          <Crosshair className="w-4 h-4 shrink-0" />
          <span>
            {tr('Weapons & Ammo', 'Waffen & Muni')} (
            {validatedMech.weapons.length + validatedMech.ammoBins.length})
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('saved')}
          className={`min-h-[48px] px-3 py-2.5 rounded-xl font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 border transition-colors ${
            activeTab === 'saved'
              ? 'bg-amber-500 text-slate-950 border-amber-400 shadow'
              : 'bg-cockpit-panel text-slate-200 border-cockpit-border hover:bg-cockpit-card'
          }`}
        >
          <FolderOpen className="w-4 h-4 shrink-0" />
          <span>
            {tr('My Custom Mechs', 'Meine Custom Mechs')} ({customMechs.length})
          </span>
        </button>
      </div>

      {/* TAB 1: CHASSIS & ANTRIEB */}
      {activeTab === 'chassis' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Left Column: Basic Identity & Chassis */}
          <div className="bg-cockpit-panel border border-cockpit-border rounded-xl p-4 space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-amber-400 flex items-center gap-2">
              <Cpu className="w-4 h-4" />
              {tr('Identity & Chassis', 'Grunddaten & Chassis')}
            </h3>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {tr('Chassis Name', 'Chassis-Name')}
                </label>
                <input
                  type="text"
                  value={draft.chassis}
                  onChange={(e) =>
                    updateDraft((prev) => ({ ...prev, chassis: e.target.value }))
                  }
                  placeholder={tr('e.g. Warhammer', 'z.B. Warhammer')}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-cockpit-bg border border-cockpit-border text-slate-100 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {tr('Model / Variant', 'Modell / Variante')}
                </label>
                <input
                  type="text"
                  value={draft.model}
                  onChange={(e) =>
                    updateDraft((prev) => ({ ...prev, model: e.target.value }))
                  }
                  placeholder={tr('e.g. WHM-6R-CUSTOM', 'z.B. WHM-6R-CUSTOM')}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-cockpit-bg border border-cockpit-border text-slate-100 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {tr('Tonnage (20 – 100 t)', 'Tonnage (20 – 100 t)')}
                </label>
                <select
                  value={validatedMech.tonnage}
                  onChange={(e) => handleTonnageChange(Number(e.target.value))}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-cockpit-bg border border-cockpit-border text-slate-100 focus:outline-none focus:border-cyan-400"
                >
                  {TONNAGE_STEPS.map((t) => (
                    <option key={t} value={t}>
                      {t} {tr('Tons', 'Tonnen')} (
                      {t <= 35
                        ? tr('Light', 'Leicht')
                        : t <= 55
                        ? tr('Medium', 'Mittel')
                        : t <= 75
                        ? tr('Heavy', 'Schwer')
                        : tr('Assault', 'Überschwer')}
                      )
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {tr('Tech Base', 'Tech-Basis')}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(['Inner Sphere', 'Clan'] as TechBase[]).map((tb) => (
                    <button
                      key={tb}
                      type="button"
                      onClick={() => handleTechBaseChange(tb)}
                      className={`min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold border transition-colors ${
                        validatedMech.techBase === tb
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                          : 'bg-cockpit-card border-cockpit-border text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {tb}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {tr('Era', 'Ära')}
                </label>
                <select
                  value={validatedMech.era}
                  onChange={(e) =>
                    updateDraft((prev) => ({
                      ...prev,
                      era: e.target.value as EraTag
                    }))
                  }
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-cockpit-bg border border-cockpit-border text-slate-100 focus:outline-none focus:border-cyan-400"
                >
                  {ERA_OPTIONS.map((eraOpt) => (
                    <option key={eraOpt.value} value={eraOpt.value}>
                      {tr(eraOpt.labelEn, eraOpt.labelDe)}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Center Column: Engine & Movement */}
          <div className="bg-cockpit-panel border border-cockpit-border rounded-xl p-4 space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-amber-400">
              {tr('Engine & Movement', 'Antrieb & Bewegung')}
            </h3>

            {/* Engine Type */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                {tr('Engine Type', 'Reaktor-Typ')} (
                {getEngineWeight(validatedMech.engineRating, validatedMech.engineType).toFixed(
                  1
                )}{' '}
                t + Gyro {getGyroWeight(validatedMech.engineRating).toFixed(1)} t)
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {(['Standard', 'XL', 'Light', 'Compact', 'XXL'] as EngineType[]).map((et) => (
                  <button
                    key={et}
                    type="button"
                    onClick={() =>
                      updateDraft((prev) => ({ ...prev, engineType: et }))
                    }
                    className={`min-h-[44px] px-2.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                      validatedMech.engineType === et
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                        : 'bg-cockpit-card border-cockpit-border text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {et === 'Standard'
                      ? tr('Standard Fusion', 'Standard Fusion')
                      : et === 'XL'
                      ? tr(
                          `XL (${validatedMech.techBase === 'Clan' ? '2' : '3'} ST)`,
                          `XL (${validatedMech.techBase === 'Clan' ? '2' : '3'} ST)`
                        )
                      : et === 'Light'
                      ? tr('Light (2 ST)', 'Leicht (2 ST)')
                      : et === 'Compact'
                      ? tr('Compact (3 CT)', 'Kompakt (3 CT)')
                      : tr(
                          `XXL (${validatedMech.techBase === 'Clan' ? '4' : '6'} ST)`,
                          `XXL (${validatedMech.techBase === 'Clan' ? '4' : '6'} ST)`
                        )}
                  </button>
                ))}
              </div>
            </div>

            {/* Walk MP Stepper */}
            <div className="p-3 rounded-lg bg-cockpit-card border border-cockpit-border">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <div className="text-xs font-semibold text-slate-200">
                    {tr('Walk MP / Run MP', 'Geh-MP / Lauf-MP')}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {tr(
                      `Engine Rating: ${validatedMech.engineRating} (Valid: ${minWalkForTonnage}–${maxWalkForTonnage} Walk MP)`,
                      `Reaktor-Rating: ${validatedMech.engineRating} (Erlaubt: ${minWalkForTonnage}–${maxWalkForTonnage} Geh-MP)`
                    )}
                  </div>
                </div>
                <div className="text-base font-bold text-cyan-300">
                  {validatedMech.walkMP} / {validatedMech.runMP}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleWalkMpDelta(-1)}
                  disabled={validatedMech.walkMP <= minWalkForTonnage}
                  aria-label={tr('Decrease Walk MP', 'Geh-MP verringern')}
                  className="min-h-[44px] min-w-[44px] flex-1 rounded-lg bg-cockpit-bg hover:bg-slate-800 disabled:opacity-40 border border-cockpit-border flex items-center justify-center text-slate-100"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <div className="px-4 text-sm font-bold text-amber-400">
                  {tr('Rating', 'Rating')} {validatedMech.engineRating}
                </div>
                <button
                  type="button"
                  onClick={() => handleWalkMpDelta(1)}
                  disabled={validatedMech.walkMP >= maxWalkForTonnage}
                  aria-label={tr('Increase Walk MP', 'Geh-MP erhöhen')}
                  className="min-h-[44px] min-w-[44px] flex-1 rounded-lg bg-cockpit-bg hover:bg-slate-800 disabled:opacity-40 border border-cockpit-border flex items-center justify-center text-slate-100"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Jump MP Stepper */}
            <div className="p-3 rounded-lg bg-cockpit-card border border-cockpit-border">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <div className="text-xs font-semibold text-slate-200">
                    {tr('Jump Jets (Jump MP)', 'Sprungdüsen (Jump MP)')}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {tr('Weight:', 'Gewicht:')}{' '}
                    {getJumpJetsWeight(
                      validatedMech.tonnage,
                      validatedMech.jumpMP
                    ).toFixed(1)}{' '}
                    t ({tr('max', 'max.')} {validatedMech.walkMP} MP)
                  </div>
                </div>
                <div className="text-base font-bold text-cyan-300">
                  {validatedMech.jumpMP} MP
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleJumpMpDelta(-1)}
                  disabled={validatedMech.jumpMP <= 0}
                  aria-label={tr('Decrease Jump Jets', 'Sprungdüsen verringern')}
                  className="min-h-[44px] min-w-[44px] flex-1 rounded-lg bg-cockpit-bg hover:bg-slate-800 disabled:opacity-40 border border-cockpit-border flex items-center justify-center text-slate-100"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <div className="px-4 text-sm font-semibold text-slate-300">
                  {validatedMech.jumpMP} {tr('Jump Jets', 'Düsen')}
                </div>
                <button
                  type="button"
                  onClick={() => handleJumpMpDelta(1)}
                  disabled={validatedMech.jumpMP >= validatedMech.walkMP}
                  aria-label={tr('Increase Jump Jets', 'Sprungdüsen erhöhen')}
                  className="min-h-[44px] min-w-[44px] flex-1 rounded-lg bg-cockpit-bg hover:bg-slate-800 disabled:opacity-40 border border-cockpit-border flex items-center justify-center text-slate-100"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Heat Sinks */}
            <div className="p-3 rounded-lg bg-cockpit-card border border-cockpit-border space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-slate-200">
                    {tr('Heat Sinks', 'Wärmetauscher')} ({hsStats.tonnage.toFixed(1)} t)
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {tr(
                      `${hsStats.engineInternalCount} Engine-Internal (0 Slots) • ${hsStats.externalCount} External (${hsStats.totalCritSlotsNeeded} Slots)`,
                      `${hsStats.engineInternalCount} im Reaktor (0 Slots) • ${hsStats.externalCount} extern (${hsStats.totalCritSlotsNeeded} Slots)`
                    )}
                  </div>
                </div>
                <div className="text-sm font-bold text-emerald-400">
                  {tr('Dissipation', 'Kühlung')} {hsStats.dissipation}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {(['Single', 'Double'] as HeatSinkType[]).map((hst) => (
                  <button
                    key={hst}
                    type="button"
                    onClick={() =>
                      updateDraft((prev) => ({ ...prev, heatSinkType: hst }))
                    }
                    className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                      validatedMech.heatSinkType === hst
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                        : 'bg-cockpit-bg border-cockpit-border text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {hst === 'Single'
                      ? tr('Single (1 Slot)', 'Einfach (1 Slot)')
                      : tr(
                          `Double (${validatedMech.techBase === 'Clan' ? '2' : '3'} Slots)`,
                          `Doppelt (${validatedMech.techBase === 'Clan' ? '2' : '3'} Slots)`
                        )}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleHeatSinkDelta(-1)}
                  disabled={validatedMech.heatSinksCount <= 10}
                  aria-label={tr('Decrease Heat Sinks', 'Wärmetauscher verringern')}
                  className="min-h-[44px] min-w-[44px] flex-1 rounded-lg bg-cockpit-bg hover:bg-slate-800 disabled:opacity-40 border border-cockpit-border flex items-center justify-center text-slate-100"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <div className="px-4 text-sm font-bold text-amber-400">
                  {validatedMech.heatSinksCount} {tr('Heat Sinks', 'Stück')}
                </div>
                <button
                  type="button"
                  onClick={() => handleHeatSinkDelta(1)}
                  aria-label={tr('Increase Heat Sinks', 'Wärmetauscher erhöhen')}
                  className="min-h-[44px] min-w-[44px] flex-1 rounded-lg bg-cockpit-bg hover:bg-slate-800 border border-cockpit-border flex items-center justify-center text-slate-100"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Structure, Armor Tech, Arm Actuators & Weight Summary */}
          <div className="bg-cockpit-panel border border-cockpit-border rounded-xl p-4 space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-amber-400">
              {tr('Structure, Armor Tech & Tonnage', 'Struktur, Panzerungstyp & Bilanz')}
            </h3>

            {/* Structure Type */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                {tr('Internal Structure', 'Interne Struktur')} (
                {getInternalStructureWeight(
                  validatedMech.tonnage,
                  validatedMech.structureType
                ).toFixed(1)}{' '}
                t)
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['Standard', 'Endo Steel', 'Composite', 'Reinforced'] as StructureType[]).map(
                  (st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() =>
                        updateDraft((prev) => ({ ...prev, structureType: st }))
                      }
                      className={`min-h-[44px] px-2.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                        validatedMech.structureType === st
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                          : 'bg-cockpit-card border-cockpit-border text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      {st === 'Standard'
                        ? tr('Standard (0 Slots)', 'Standard (0 Slots)')
                        : st === 'Endo Steel'
                        ? tr(
                            `Endo Steel (${validatedMech.techBase === 'Clan' ? '7' : '14'} Slots)`,
                            `Endo-Stahl (${validatedMech.techBase === 'Clan' ? '7' : '14'} Slots)`
                          )
                        : st === 'Composite'
                        ? tr('Composite (0.5× wt)', 'Komposit (0,5× Gew.)')
                        : tr('Reinforced (2× wt)', 'Verstärkt (2× Gew.)')}
                    </button>
                  )
                )}
              </div>
            </div>

            {/* Armor Type */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                {tr('Armor Type', 'Panzerungs-Typ')} (
                {getArmorWeight(
                  totalArmorPoints,
                  validatedMech.armorType,
                  validatedMech.techBase
                ).toFixed(1)}{' '}
                t)
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    'Standard',
                    'Ferro-Fibrous',
                    'Light Ferro-Fibrous',
                    'Heavy Ferro-Fibrous',
                    'Stealth'
                  ] as ArmorType[]
                ).map((at) => (
                  <button
                    key={at}
                    type="button"
                    onClick={() =>
                      updateDraft((prev) => ({ ...prev, armorType: at }))
                    }
                    className={`min-h-[44px] px-2.5 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                      validatedMech.armorType === at
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                        : 'bg-cockpit-card border-cockpit-border text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {at === 'Standard'
                      ? tr('Standard (16 pts/t)', 'Standard (16 Pkt/t)')
                      : at === 'Ferro-Fibrous'
                      ? tr(
                          `Ferro-Fibrous (${validatedMech.techBase === 'Clan' ? '7' : '14'} Slots)`,
                          `Ferro-Faser (${validatedMech.techBase === 'Clan' ? '7' : '14'} Slots)`
                        )
                      : at === 'Light Ferro-Fibrous'
                      ? tr('Light Ferro (7 Slots)', 'Leicht Ferro (7 Slots)')
                      : at === 'Heavy Ferro-Fibrous'
                      ? tr('Heavy Ferro (21 Slots)', 'Schwer Ferro (21 Slots)')
                      : tr('Stealth (12 Slots)', 'Stealth (12 Slots)')}
                  </button>
                ))}
              </div>
            </div>

            {/* Optional Lower Arm / Hand Actuators */}
            <div className="p-3 rounded-lg bg-cockpit-card border border-cockpit-border space-y-2">
              <div className="text-xs font-semibold text-slate-200">
                {tr(
                  'Arm Actuators (removable for large arm weapons)',
                  'Arm-Aktuatoren (für große Arm-Waffen ausbaubar)'
                )}
              </div>
              {(['LA', 'RA'] as const).map((arm) => {
                const armCrits = validatedMech.criticals[arm];
                const hasLower = armCrits.some((c) => c.name === 'Lower Arm Actuator');
                const hasHand = armCrits.some((c) => c.name === 'Hand Actuator');
                return (
                  <div
                    key={arm}
                    className="flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <span className="text-slate-300 font-medium">
                      {arm === 'LA'
                        ? tr('Left Arm:', 'Linker Arm:')
                        : tr('Right Arm:', 'Rechter Arm:')}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleArmActuator(arm, 'lower')}
                        className={`min-h-[44px] px-2.5 py-1.5 rounded-lg border font-medium transition-colors ${
                          hasLower
                            ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                            : 'bg-cockpit-bg border-cockpit-border text-slate-400'
                        }`}
                      >
                        {tr('Lower Arm', 'Unterarm')}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleArmActuator(arm, 'hand')}
                        className={`min-h-[44px] px-2.5 py-1.5 rounded-lg border font-medium transition-colors ${
                          hasHand
                            ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                            : 'bg-cockpit-bg border-cockpit-border text-slate-400'
                        }`}
                      >
                        {tr('Hand', 'Hand')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Detailed Weight Breakdown */}
            <div className="p-3 rounded-lg bg-cockpit-bg border border-cockpit-border space-y-1.5 text-xs">
              <div className="font-bold text-amber-400 uppercase tracking-wider mb-1">
                {tr('Tonnage Breakdown', 'Gewichts-Aufschlüsselung')}
              </div>
              <div className="flex justify-between text-slate-300">
                <span>
                  {tr('Internal Structure', 'Interne Struktur')} ({validatedMech.structureType})
                </span>
                <span>{tonnageBreakdown.structure.toFixed(1)} t</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>
                  {tr('Engine', 'Reaktor')} ({validatedMech.engineRating}{' '}
                  {validatedMech.engineType})
                </span>
                <span>{tonnageBreakdown.engine.toFixed(1)} t</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Gyro + Cockpit</span>
                <span>
                  {(tonnageBreakdown.gyro + tonnageBreakdown.cockpit).toFixed(1)} t
                </span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>
                  {tr('Heat Sinks', 'Externe Wärmetauscher')} ({validatedMech.heatSinksCount})
                </span>
                <span>{tonnageBreakdown.heatSinks.toFixed(1)} t</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>
                  {tr('Jump Jets', 'Sprungdüsen')} ({validatedMech.jumpMP})
                </span>
                <span>{tonnageBreakdown.jumpJets.toFixed(1)} t</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>
                  {tr(
                    `Armor (${totalArmorPoints} pts)`,
                    `Panzerung (${totalArmorPoints} Punkte)`
                  )}
                </span>
                <span>{tonnageBreakdown.armor.toFixed(1)} t</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>{tr('Weapons & Equipment', 'Waffen & Ausrüstung')}</span>
                <span>
                  {(tonnageBreakdown.weapons + tonnageBreakdown.case).toFixed(1)} t
                </span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>
                  {tr(
                    `Ammunition (${validatedMech.ammoBins.length} Bins)`,
                    `Munition (${validatedMech.ammoBins.length} Slots)`
                  )}
                </span>
                <span>{tonnageBreakdown.ammo.toFixed(1)} t</span>
              </div>
              {(endoFerroSlots.endoSlots > 0 || endoFerroSlots.ferroSlots > 0) && (
                <div className="flex justify-between text-cyan-300 pt-1 border-t border-cockpit-border">
                  <span>
                    {tr('Structure / Armor Slots Used', 'Belegte Struktur-/Panzer-Slots')}
                  </span>
                  <span>
                    {endoFerroSlots.endoSlots + endoFerroSlots.ferroSlots}{' '}
                    {tr('Critical Slots', 'Krit-Slots')}
                  </span>
                </div>
              )}
              <div className="flex justify-between font-bold text-sm pt-1.5 border-t border-cockpit-border">
                <span className="text-slate-100">
                  {tr('Total Tonnage', 'Gesamtgewicht')}
                </span>
                <span
                  className={
                    validation.remainingTonnage < 0 ? 'text-red-400' : 'text-amber-400'
                  }
                >
                  {tonnageBreakdown.total.toFixed(1)} / {validatedMech.tonnage.toFixed(1)} t
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ARMOR */}
      {activeTab === 'armor' && (
        <div className="bg-cockpit-panel border border-cockpit-border rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-amber-400 uppercase tracking-wider">
                {tr('Armor Allocation', 'Panzerungs-Verteilung')} ({totalArmorPoints} /{' '}
                {totalMaxArmorPoints} {tr('pts', 'Punkte')} •{' '}
                {tonnageBreakdown.armor.toFixed(1)} t)
              </h3>
              <p className="text-xs text-slate-400">
                {tr(
                  'Head max 9 pts; all other locations max 2× Internal Structure (Front + Rear combined for Torsos).',
                  'Kopf max. 9 Punkte; alle anderen Zonen max. 2× Interne Struktur (Front + Heck kombiniert für Torso).'
                )}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleMaxArmor}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm flex items-center gap-1.5 transition-colors"
              >
                <Shield className="w-4 h-4" />
                <span>{tr('Max Armor', 'Max Panzerung')}</span>
              </button>
              <button
                type="button"
                onClick={handleClearArmor}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-cockpit-card hover:bg-red-950/60 border border-red-500/40 text-red-300 font-semibold text-xs sm:text-sm flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                <span>{tr('Strip Armor', 'Panzerung entfernen')}</span>
              </button>
            </div>
          </div>

          {/* Single-zone locations: HD, LA, RA, LL, RL + Paired Torso Locations */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Head & Limbs */}
            {(['HD', 'LA', 'RA', 'LL', 'RL'] as const).map((zone) => {
              const val = validatedMech.armor[zone];
              const max = maxArmorByLoc[zone];
              const isVal = validatedMech.structure[zone];
              const zoneLabel = getArmorZoneLabel(zone, lang);
              return (
                <div
                  key={zone}
                  className="p-3.5 rounded-xl bg-cockpit-card border border-cockpit-border space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-sm font-bold text-slate-100">
                        {zoneLabel}
                      </span>
                      <span className="ml-2 text-xs text-slate-400">
                        ({tr('Structure', 'Struktur')}: {isVal})
                      </span>
                    </div>
                    <span className="text-sm font-bold text-cyan-300">
                      {val} / {max}
                    </span>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => handleArmorZoneChange(zone, val - 1)}
                      disabled={val <= 0}
                      className="min-h-[44px] min-w-[44px] rounded-lg bg-cockpit-bg hover:bg-slate-800 disabled:opacity-40 border border-cockpit-border flex items-center justify-center"
                      aria-label={tr(`Decrease ${zoneLabel}`, `${zoneLabel} verringern`)}
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={max}
                      value={val}
                      onChange={(e) =>
                        handleArmorZoneChange(zone, Number(e.target.value))
                      }
                      className="flex-1 accent-amber-400 h-2 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => handleArmorZoneChange(zone, val + 1)}
                      disabled={val >= max}
                      className="min-h-[44px] min-w-[44px] rounded-lg bg-cockpit-bg hover:bg-slate-800 disabled:opacity-40 border border-cockpit-border flex items-center justify-center"
                      aria-label={tr(`Increase ${zoneLabel}`, `${zoneLabel} erhöhen`)}
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}

            {/* Torso Front + Rear pairs */}
            {(
              [
                {
                  loc: 'CT',
                  front: 'CT',
                  rear: 'CTR',
                  titleEn: 'Center Torso (CT / CTR)',
                  titleDe: 'Mittlerer Torso (CT / CTR)'
                },
                {
                  loc: 'LT',
                  front: 'LT',
                  rear: 'LTR',
                  titleEn: 'Left Torso (LT / LTR)',
                  titleDe: 'Linker Torso (LT / LTR)'
                },
                {
                  loc: 'RT',
                  front: 'RT',
                  rear: 'RTR',
                  titleEn: 'Right Torso (RT / RTR)',
                  titleDe: 'Rechter Torso (RT / RTR)'
                }
              ] as const
            ).map(({ loc, front, rear, titleEn, titleDe }) => {
              const frontVal = validatedMech.armor[front];
              const rearVal = validatedMech.armor[rear];
              const combinedMax = maxArmorByLoc[loc];
              const frontMaxAllowed = Math.max(0, combinedMax - rearVal);
              const rearMaxAllowed = Math.max(0, combinedMax - frontVal);
              const isVal = validatedMech.structure[loc];

              return (
                <div
                  key={loc}
                  className="p-3.5 rounded-xl bg-cockpit-card border border-cockpit-border space-y-3 md:col-span-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-cockpit-border pb-2">
                    <div>
                      <span className="text-sm font-bold text-amber-300">
                        {tr(titleEn, titleDe)}
                      </span>
                      <span className="ml-2 text-xs text-slate-400">
                        ({tr('Internal Structure', 'Interne Struktur')}: {isVal})
                      </span>
                    </div>
                    <span className="text-xs sm:text-sm font-bold text-cyan-300">
                      {tr('Total', 'Gesamt')}: {frontVal + rearVal} / {combinedMax}{' '}
                      {tr('pts', 'Pkt')}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Front Slider */}
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-200 font-semibold">
                          {tr('Front', 'Front')} ({front})
                        </span>
                        <span className="text-cyan-300 font-bold">
                          {frontVal} ({tr('max', 'max')} {frontMaxAllowed})
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleArmorZoneChange(front, frontVal - 1)}
                          disabled={frontVal <= 0}
                          aria-label={tr(
                            `Decrease ${getArmorZoneLabel(front, lang)}`,
                            `${getArmorZoneLabel(front, lang)} verringern`
                          )}
                          className="min-h-[44px] min-w-[44px] rounded-lg bg-cockpit-bg hover:bg-slate-800 disabled:opacity-40 border border-cockpit-border flex items-center justify-center"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <input
                          type="range"
                          min={0}
                          max={frontMaxAllowed}
                          value={frontVal}
                          onChange={(e) =>
                            handleArmorZoneChange(front, Number(e.target.value))
                          }
                          className="flex-1 accent-amber-400 h-2 cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() => handleArmorZoneChange(front, frontVal + 1)}
                          disabled={frontVal >= frontMaxAllowed}
                          aria-label={tr(
                            `Increase ${getArmorZoneLabel(front, lang)}`,
                            `${getArmorZoneLabel(front, lang)} erhöhen`
                          )}
                          className="min-h-[44px] min-w-[44px] rounded-lg bg-cockpit-bg hover:bg-slate-800 disabled:opacity-40 border border-cockpit-border flex items-center justify-center"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Rear Slider */}
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-200 font-semibold">
                          {tr('Rear', 'Heck')} ({rear})
                        </span>
                        <span className="text-amber-300 font-bold">
                          {rearVal} ({tr('max', 'max')} {rearMaxAllowed})
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleArmorZoneChange(rear, rearVal - 1)}
                          disabled={rearVal <= 0}
                          aria-label={tr(
                            `Decrease ${getArmorZoneLabel(rear, lang)}`,
                            `${getArmorZoneLabel(rear, lang)} verringern`
                          )}
                          className="min-h-[44px] min-w-[44px] rounded-lg bg-cockpit-bg hover:bg-slate-800 disabled:opacity-40 border border-cockpit-border flex items-center justify-center"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <input
                          type="range"
                          min={0}
                          max={rearMaxAllowed}
                          value={rearVal}
                          onChange={(e) =>
                            handleArmorZoneChange(rear, Number(e.target.value))
                          }
                          className="flex-1 accent-cyan-400 h-2 cursor-pointer"
                        />
                        <button
                          type="button"
                          onClick={() => handleArmorZoneChange(rear, rearVal + 1)}
                          disabled={rearVal >= rearMaxAllowed}
                          aria-label={tr(
                            `Increase ${getArmorZoneLabel(rear, lang)}`,
                            `${getArmorZoneLabel(rear, lang)} erhöhen`
                          )}
                          className="min-h-[44px] min-w-[44px] rounded-lg bg-cockpit-bg hover:bg-slate-800 disabled:opacity-40 border border-cockpit-border flex items-center justify-center"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: WEAPONS & AMMO */}
      {activeTab === 'weapons' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Column (7 cols): Target Location Selector, CASE & Weapon Catalog Picker */}
          <div className="lg:col-span-7 bg-cockpit-panel border border-cockpit-border rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold uppercase tracking-wider text-amber-400">
                {tr('Weapons & Equipment Catalog', 'Waffen- & Ausrüstungs-Katalog')} (
                {validatedMech.techBase})
              </h3>
              <span className="text-xs text-slate-400">
                {tr('Remaining Tonnage:', 'Freie Tonnage:')}{' '}
                <strong
                  className={
                    validation.remainingTonnage < 0 ? 'text-red-400' : 'text-emerald-400'
                  }
                >
                  {validation.remainingTonnage.toFixed(1)} t
                </strong>
              </span>
            </div>

            {/* Target Location Selector with Free Crit Indicators */}
            <div className="p-3 rounded-xl bg-cockpit-card border border-cockpit-border space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-200">
                  {tr('Select Target Hit Location:', 'Ziel-Trefferzone für Einbau wählen:')}
                </span>
                {isTorsoTarget && (
                  <button
                    type="button"
                    onClick={() => setRearMount((prev) => !prev)}
                    className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                      rearMount
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-cockpit-bg text-slate-300 border-cockpit-border hover:bg-slate-800'
                    }`}
                  >
                    {tr('Rear-Facing:', 'Rückseite (Heck):')}{' '}
                    {rearMount ? tr('ON', 'AKTIV') : tr('OFF', 'AUS')}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                {ALL_HIT_LOCATIONS.map((loc) => {
                  const freeSlots = validation.freeSlotsByLocation[loc];
                  const isSelected = targetLocation === loc;
                  return (
                    <button
                      key={loc}
                      type="button"
                      onClick={() => setTargetLocation(loc)}
                      className={`min-h-[48px] p-1.5 rounded-lg border text-center transition-colors flex flex-col items-center justify-center ${
                        isSelected
                          ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                          : 'bg-cockpit-bg border-cockpit-border text-slate-300 hover:bg-slate-800'
                      }`}
                    >
                      <span className="text-xs font-bold">{loc}</span>
                      <span
                        className={`text-[10px] ${
                          freeSlots === 0 ? 'text-red-400' : 'text-slate-400'
                        }`}
                      >
                        {freeSlots} {tr('free', 'frei')}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* CASE Toggles for LT / CT / RT */}
              <div className="pt-2 border-t border-cockpit-border flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-300 font-medium">
                  {tr('CASE Ammo Explosion Protection', 'CASE Explosionsschutz')} (
                  {validatedMech.techBase === 'Clan'
                    ? tr('Clan: 0t / 0 Slots built-in', 'Clan: 0t / 0 Slots integriert')
                    : tr('IS: 0.5t & 1 Slot per Torso', 'IS: 0.5t & 1 Slot je Torso')}
                  ):
                </span>
                <div className="flex items-center gap-2">
                  {(['LT', 'CT', 'RT'] as const).map((loc) => {
                    const active = Boolean(validatedMech.hasCase?.[loc]);
                    return (
                      <button
                        key={loc}
                        type="button"
                        onClick={() => handleToggleCase(loc)}
                        className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                          active
                            ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                            : 'bg-cockpit-bg border-cockpit-border text-slate-400 hover:bg-slate-800'
                        }`}
                      >
                        CASE {loc}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Search & Category Filter */}
            <div className="space-y-2.5">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={weaponSearch}
                  onChange={(e) => setWeaponSearch(e.target.value)}
                  placeholder={tr(
                    'Search weapons (e.g. PPC, Medium Laser, LRM 20, AC/20, Gauss)...',
                    'Waffe suchen (z.B. PPC, Medium Laser, LRM 20, AC/20, Gauss)...'
                  )}
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-lg bg-cockpit-bg border border-cockpit-border text-sm text-slate-100 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'ALL', label: tr('All', 'Alle') },
                    { id: 'Energy', label: tr('Energy', 'Energie') },
                    { id: 'Ballistic', label: tr('Ballistic', 'Ballistik') },
                    { id: 'Missile', label: tr('Missile', 'Raketen') },
                    { id: 'Equipment', label: tr('Equipment', 'Ausrüstung') },
                    { id: 'Physical', label: tr('Physical', 'Nahkampf') }
                  ] as Array<{ id: WeaponCategoryFilter; label: string }>
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategoryFilter(cat.id)}
                    className={`min-h-[44px] px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                      categoryFilter === cat.id
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-cockpit-card text-slate-300 border-cockpit-border hover:bg-slate-800'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Filtered Weapon List */}
            <div className="max-h-[460px] overflow-y-auto space-y-2 pr-1">
              {filteredWeapons.length === 0 ? (
                <div className="p-6 text-center text-sm text-slate-400 bg-cockpit-card rounded-xl border border-cockpit-border">
                  {tr(
                    'No matching weapons found for this filter.',
                    'Keine passenden Waffen für diesen Filter gefunden.'
                  )}
                </div>
              ) : (
                filteredWeapons.map((wDef: WeaponDef) => {
                  const freeInTarget = validation.freeSlotsByLocation[targetLocation];
                  const hasAmmo = Boolean(wDef.ammoPerTon && wDef.ammoPerTon > 0);
                  const fitsSlots = freeInTarget >= wDef.slots;

                  return (
                    <div
                      key={wDef.id}
                      className="p-3 rounded-xl bg-cockpit-card border border-cockpit-border flex flex-wrap items-center justify-between gap-2.5"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-slate-100">
                            {wDef.name}
                          </span>
                          <span className="text-[11px] px-2 py-0.5 rounded bg-cockpit-bg border border-cockpit-border text-amber-300">
                            BV {wDef.bv}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                          <span>{wDef.tonnage}t</span>
                          <span>
                            {wDef.slots}{' '}
                            {wDef.slots === 1
                              ? tr('Slot', 'Slot')
                              : tr('Slots', 'Slots')}
                          </span>
                          <span>
                            {tr('Dmg:', 'Schaden:')} {wDef.damageText ?? wDef.damage}
                          </span>
                          <span>
                            {tr('Heat:', 'Hitze:')} {wDef.heat}
                          </span>
                          <span>
                            {tr('Rng:', 'RW:')}{' '}
                            {wDef.minRange > 0 ? `(Min ${wDef.minRange}) ` : ''}
                            {wDef.shortRange}/{wDef.mediumRange}/{wDef.longRange}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleAddWeapon(wDef)}
                          title={tr(
                            `Mount in ${targetLocation}${
                              isTorsoTarget && rearMount ? ' (Rear)' : ''
                            }`,
                            `In ${targetLocation}${
                              isTorsoTarget && rearMount ? ' (Heck)' : ''
                            } einbauen`
                          )}
                          className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-bold flex items-center gap-1 border transition-colors ${
                            fitsSlots
                              ? 'bg-cyan-500/20 hover:bg-cyan-500/30 border-cyan-400 text-cyan-200'
                              : 'bg-cockpit-bg border-red-500/40 text-red-300 hover:bg-red-950/40'
                          }`}
                        >
                          <Plus className="w-4 h-4" />
                          <span>
                            + {targetLocation}
                            {isTorsoTarget && rearMount ? ' (R)' : ''}
                          </span>
                        </button>

                        {hasAmmo && (
                          <button
                            type="button"
                            onClick={() => handleAddAmmo(wDef)}
                            title={tr(
                              `Mount 1t Ammo (${wDef.ammoPerTon} shots) in ${targetLocation}`,
                              `1t Munition (${wDef.ammoPerTon} Schuss) in ${targetLocation} einbauen`
                            )}
                            className="min-h-[44px] px-3 py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/60 text-amber-200 text-xs font-bold flex items-center gap-1 transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>
                              {tr(
                                `1t Ammo (${wDef.ammoPerTon})`,
                                `1t Muni (${wDef.ammoPerTon})`
                              )}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Column (5 cols): Installed Loadout & Per-Location Crit Slots Overview */}
          <div className="lg:col-span-5 space-y-4">
            {/* Mounted Weapons & Ammo List */}
            <div className="bg-cockpit-panel border border-cockpit-border rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold uppercase tracking-wider text-amber-400">
                  {tr('Mounted Weapons & Ammo', 'Eingebaute Bewaffnung & Munition')}
                </h3>
                <span className="text-xs text-slate-400">
                  {(tonnageBreakdown.weapons + tonnageBreakdown.ammo).toFixed(1)} t
                </span>
              </div>

              {validatedMech.weapons.length === 0 &&
              validatedMech.ammoBins.length === 0 ? (
                <div className="p-5 text-center text-xs text-slate-400 bg-cockpit-card rounded-xl border border-cockpit-border">
                  {tr(
                    'No weapons or ammunition mounted yet. Select a location on the left and add equipment.',
                    'Noch keine Waffen oder Munition eingebaut. Wähle links eine Zone und füge Ausrüstung hinzu.'
                  )}
                </div>
              ) : (
                <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                  {validatedMech.weapons.map((w) => {
                    const def = lookupWeaponDef(w, validatedMech.techBase);
                    return (
                      <div
                        key={w.id}
                        className="p-2.5 rounded-lg bg-cockpit-card border border-cockpit-border flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold px-2 py-0.5 rounded bg-cyan-950 border border-cyan-500/40 text-cyan-300">
                              {w.location}
                              {w.rear ? tr(' (Rear)', ' (Heck)') : ''}
                            </span>
                            <span className="text-sm font-semibold text-slate-100 truncate">
                              {w.name}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {def ? `${def.tonnage}t • ${def.slots} Slots • ` : ''}
                            {tr('Dmg', 'Schaden')} {w.damageText ?? w.damage} •{' '}
                            {tr('Heat', 'Hitze')} {w.heat}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveWeapon(w.id)}
                          className="min-h-[44px] min-w-[44px] rounded-lg bg-cockpit-bg hover:bg-red-950/60 border border-red-500/40 text-red-300 flex items-center justify-center shrink-0 transition-colors"
                          aria-label={tr(`Remove ${w.name}`, `${w.name} entfernen`)}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}

                  {validatedMech.ammoBins.map((bin) => (
                    <div
                      key={bin.id}
                      className="p-2.5 rounded-lg bg-cockpit-card border border-amber-500/30 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold px-2 py-0.5 rounded bg-amber-950 border border-amber-500/40 text-amber-300">
                            {bin.location}
                          </span>
                          <span className="text-sm font-semibold text-amber-200 truncate">
                            {bin.ammoType}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {getAmmoBinWeight(bin).toFixed(1)}t • 1 Slot • {bin.shotsMax}{' '}
                          {tr('Shots', 'Schuss')}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveAmmo(bin.id)}
                        className="min-h-[44px] min-w-[44px] rounded-lg bg-cockpit-bg hover:bg-red-950/60 border border-red-500/40 text-red-300 flex items-center justify-center shrink-0 transition-colors"
                        aria-label={tr(`Remove ${bin.ammoType}`, `${bin.ammoType} entfernen`)}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Critical Slot Table Summary */}
            <div className="bg-cockpit-panel border border-cockpit-border rounded-xl p-4 space-y-3">
              <h3 className="text-sm font-bold uppercase tracking-wider text-cyan-300">
                {tr('Critical Slots by Location', 'Kritische Slots nach Trefferzone')}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[420px] overflow-y-auto pr-1">
                {ALL_HIT_LOCATIONS.map((loc) => {
                  const slots = validatedMech.criticals[loc];
                  const freeCount = validation.freeSlotsByLocation[loc];
                  const capacity = LOCATION_SLOT_CAPACITY[loc];
                  return (
                    <div
                      key={loc}
                      className="p-2.5 rounded-lg bg-cockpit-card border border-cockpit-border text-xs"
                    >
                      <div className="flex items-center justify-between font-bold pb-1.5 mb-1.5 border-b border-cockpit-border">
                        <span className="text-slate-200">
                          {getLocationLabel(loc, lang)}
                        </span>
                        <span
                          className={
                            freeCount === 0 ? 'text-amber-400' : 'text-emerald-400'
                          }
                        >
                          {freeCount}/{capacity} {tr('free', 'frei')}
                        </span>
                      </div>
                      <div className="space-y-0.5 text-[11px]">
                        {slots.map((slot) => (
                          <div
                            key={`${loc}-${slot.slotIndex}`}
                            className={`truncate px-1.5 py-0.5 rounded ${
                              slot.kind === 'empty'
                                ? 'text-slate-500'
                                : slot.kind === 'weapon'
                                ? 'bg-cyan-950/60 text-cyan-200 font-medium'
                                : slot.kind === 'ammo'
                                ? 'bg-amber-950/60 text-amber-200 font-medium'
                                : slot.kind === 'structure_armor'
                                ? 'text-purple-300'
                                : 'text-slate-300'
                            }`}
                          >
                            {slot.slotIndex + 1}.{' '}
                            {slot.name === '-Empty-'
                              ? tr('-Empty-', '-Leer-')
                              : slot.name}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: MY CUSTOM MECHS */}
      {activeTab === 'saved' && (
        <div className="bg-cockpit-panel border border-cockpit-border rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-amber-400 uppercase tracking-wider">
                {tr('My Custom Mechs', 'Gespeicherte Custom Mechs')} ({customMechs.length})
              </h3>
              <p className="text-xs text-slate-400">
                {tr(
                  'Load or clone your custom builds, deploy them straight into combat, link the chassis to your Hangar, or export a `.mtf` file for MegaMekLab & MekBay.',
                  'Lade oder klone eigene Konstruktionen, sende sie direkt ins Gefecht, verknüpfe das Chassis mit deinem Hangar oder exportiere eine `.mtf`-Datei für MegaMekLab & MekBay.'
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCloneCurrent}
              className="min-h-[44px] px-4 py-2 rounded-lg bg-cockpit-card hover:bg-slate-800 border border-cockpit-border text-cyan-300 text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Copy className="w-4 h-4" />
              <span>{tr('Clone Current Draft', 'Aktuellen Entwurf klonen')}</span>
            </button>
          </div>

          {customMechs.length === 0 ? (
            <div className="p-8 text-center rounded-xl bg-cockpit-card border border-cockpit-border space-y-2">
              <p className="text-sm font-semibold text-slate-200">
                {tr('No custom mechs saved yet.', 'Noch keine Custom Mechs gespeichert.')}
              </p>
              <p className="text-xs text-slate-400">
                {tr(
                  'Configure your BattleMech in the Custom MechLab and click "Save" in the top right.',
                  'Konfiguriere deinen BattleMech im Mech-Lab und klicke oben rechts auf „Speichern“.'
                )}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {customMechs.map((mech) => {
                const armorPts = getTotalArmorPoints(mech.armor);
                const isCurrent = mech.id === validatedMech.id;
                return (
                  <div
                    key={mech.id}
                    className={`p-4 rounded-xl border space-y-3 ${
                      isCurrent
                        ? 'bg-cockpit-card border-amber-400/70'
                        : 'bg-cockpit-card border-cockpit-border'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-base font-bold text-slate-100">
                            {mech.fullName}
                          </h4>
                          {isCurrent && (
                            <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/40 font-bold">
                              {tr('Active in Editor', 'Aktiv im Editor')}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {mech.tonnage}t ({getWeightClassLabel(mech.weightClass)}) •{' '}
                          {mech.techBase} • MP {mech.walkMP}/{mech.runMP}/{mech.jumpMP} •{' '}
                          {tr('Armor', 'Panzerung')} {armorPts}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs text-slate-400">BV2</div>
                        <div className="text-base font-extrabold text-amber-400">
                          {mech.bv2.toLocaleString(lang === 'de' ? 'de-DE' : 'en-US')}
                        </div>
                      </div>
                    </div>

                    {mech.weapons.length > 0 && (
                      <div className="text-xs text-slate-300 truncate">
                        {tr('Weapons:', 'Bewaffnung:')}{' '}
                        {mech.weapons.map((w) => w.name).join(', ')}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2 pt-2 border-t border-cockpit-border">
                      <button
                        type="button"
                        onClick={() => {
                          setDraft(buildAndValidateMech(mech, lang).mech);
                          setActiveTab('chassis');
                          setStatusMessage(
                            tr(`"${mech.fullName}" loaded.`, `"${mech.fullName}" geladen.`)
                          );
                        }}
                        className="min-h-[44px] px-3 py-2 rounded-lg bg-cockpit-bg hover:bg-slate-800 border border-cockpit-border text-slate-100 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <FolderOpen className="w-4 h-4 text-cyan-400" />
                        <span>{tr('Load', 'Laden')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const cloned = cloneMechToDraft(mech);
                          setDraft(cloned);
                          setActiveTab('chassis');
                          setStatusMessage(
                            tr(
                              `Clone "${cloned.fullName}" loaded.`,
                              `Klon "${cloned.fullName}" geladen.`
                            )
                          );
                        }}
                        className="min-h-[44px] px-3 py-2 rounded-lg bg-cockpit-bg hover:bg-slate-800 border border-cockpit-border text-slate-100 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Copy className="w-4 h-4 text-cyan-400" />
                        <span>{tr('Clone', 'Klonen')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => triggerMtfDownload(mech)}
                        className="min-h-[44px] px-3 py-2 rounded-lg bg-cockpit-bg hover:bg-slate-800 border border-cyan-500/40 text-cyan-300 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Download className="w-4 h-4" />
                        <span>{tr('Export .mtf', '.MTF Export')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onAddChassisToHangar(mech.chassis, mech.model);
                          setStatusMessage(
                            tr(
                              `"${mech.fullName}" added to Miniatures Hangar.`,
                              `"${mech.fullName}" zum Miniatur-Hangar hinzugefügt.`
                            )
                          );
                        }}
                        className="min-h-[44px] px-3 py-2 rounded-lg bg-cockpit-bg hover:bg-slate-800 border border-cockpit-border text-amber-300 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <PackagePlus className="w-4 h-4" />
                        <span>{tr('Add to Hangar', 'In Hangar')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onSendToCombat(mech, 'A')}
                        className="min-h-[44px] px-3 py-2 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-500/40 text-emerald-200 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Swords className="w-4 h-4" />
                        <span>{tr('Team A', 'Team A')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onSendToCombat(mech, 'B')}
                        className="min-h-[44px] px-3 py-2 rounded-lg bg-amber-950/60 hover:bg-amber-900/60 border border-amber-500/40 text-amber-200 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Swords className="w-4 h-4" />
                        <span>{tr('Team B', 'Team B')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteCustomMech(mech.id)}
                        className="min-h-[44px] px-3 py-2 rounded-lg bg-cockpit-bg hover:bg-red-950/60 border border-red-500/40 text-red-300 text-xs font-semibold flex items-center gap-1.5 ml-auto"
                        aria-label={tr(`Delete ${mech.fullName}`, `${mech.fullName} löschen`)}
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>{tr('Delete', 'Löschen')}</span>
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

export default MechLabView;
