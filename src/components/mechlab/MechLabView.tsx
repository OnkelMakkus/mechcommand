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
import {
  ARMOR_ZONE_LABELS_DE,
  buildAndValidateMech,
  calculateTonnageBreakdown,
  cloneMechToDraft,
  createBlankMechDraft,
  createMaxArmorForTonnage,
  createZeroArmor,
  getArmorWeight,
  getEndoFerroSlotCounts,
  getEngineWeight,
  getGyroWeight,
  getHeatSinkStats,
  getInternalStructureWeight,
  getJumpJetsWeight,
  getMaxArmorByLocation,
  getTotalArmorPoints,
  getTotalMaxArmorPoints,
  LOCATION_LABELS_DE,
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

const ERA_OPTIONS: Array<{ value: EraTag; label: string }> = [
  { value: 'Star League', label: 'Sternenbund (2750)' },
  { value: 'Succession Wars', label: 'Nachfolgekriege (3025)' },
  { value: 'Clan Invasion', label: 'Clan-Invasion (3050–3058)' },
  { value: 'Civil War', label: 'Bürgerkrieg (3062)' },
  { value: 'Jihad', label: 'Jihad (3072)' },
  { value: 'Dark Age', label: 'Dark Age (3132)' },
  { value: 'ilClan', label: 'ilClan (3151)' }
];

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
  const [activeTab, setActiveTab] = useState<MechLabTab>('chassis');
  const [draft, setDraft] = useState<MechRecord>(() => {
    if (initialMech) {
      return initialMech.isCustom
        ? buildAndValidateMech(initialMech).mech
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
        ? buildAndValidateMech(initialMech).mech
        : cloneMechToDraft(initialMech)
    );
    setActiveTab('chassis');
  }, [initialMech]);

  useEffect(() => {
    if (!statusMessage) return;
    const timer = window.setTimeout(() => setStatusMessage(null), 3200);
    return () => window.clearTimeout(timer);
  }, [statusMessage]);

  const validation = useMemo(() => buildAndValidateMech(draft), [draft]);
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
    setStatusMessage('Maximale Panzerung verteilt.');
  };

  const handleClearArmor = () => {
    updateDraft((prev) => ({
      ...prev,
      armor: createZeroArmor()
    }));
    setStatusMessage('Gesamte Panzerung entfernt.');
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
    setStatusMessage(`"${validatedMech.fullName}" gespeichert!`);
  };

  const handleNewBlank = () => {
    const fresh = createBlankMechDraft(validatedMech.tonnage);
    setDraft(fresh);
    setStatusMessage('Neuer Mech-Entwurf erstellt.');
  };

  const handleCloneCurrent = () => {
    const cloned = cloneMechToDraft(validatedMech);
    setDraft(cloned);
    setStatusMessage(`Kopie "${cloned.fullName}" erstellt.`);
  };

  const isValid = validation.errors.length === 0;
  const minWalkForTonnage = Math.max(1, Math.ceil(100 / validatedMech.tonnage));
  const maxWalkForTonnage = Math.max(1, Math.floor(400 / validatedMech.tonnage));

  return (
    <div className="flex flex-col gap-4 pb-10 text-slate-100">
      {/* Top Sticky Live Stats Header */}
      <div className="sticky top-0 z-20 bg-cockpit-panel/95 backdrop-blur border border-cockpit-border rounded-xl p-3 sm:p-4 shadow-lg">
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
                  {validatedMech.tonnage}t • {WEIGHT_CLASS_DE[validatedMech.weightClass]}
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate">
                {validatedMech.techBase} • {validatedMech.engineRating}{' '}
                {validatedMech.engineType} Reaktor • {validatedMech.rulesLevel}
              </p>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleNewBlank}
              className="min-h-[44px] px-3 py-2 rounded-lg bg-cockpit-card hover:bg-slate-800 border border-cockpit-border text-slate-200 text-xs sm:text-sm font-medium flex items-center gap-1.5 transition-colors"
              title="Neuer leerer Entwurf"
            >
              <RotateCcw className="w-4 h-4 text-cyan-400" />
              <span className="hidden sm:inline">Neu</span>
            </button>
            <button
              type="button"
              onClick={() => triggerMtfDownload(validatedMech)}
              className="min-h-[44px] px-3 py-2 rounded-lg bg-cockpit-card hover:bg-slate-800 border border-cyan-500/40 text-cyan-300 text-xs sm:text-sm font-medium flex items-center gap-1.5 transition-colors"
              title="Als MegaMekLab .mtf Datei exportieren"
            >
              <Download className="w-4 h-4" />
              <span>.MTF</span>
            </button>
            <button
              type="button"
              onClick={handleSaveMech}
              className="min-h-[44px] px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs sm:text-sm font-bold flex items-center gap-1.5 shadow transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>Speichern</span>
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
              Tonnage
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
                ? `${validation.remainingTonnage.toFixed(1)} t frei`
                : `${Math.abs(validation.remainingTonnage).toFixed(1)} t Übergewicht`}
            </div>
          </div>

          {/* Movement MP */}
          <div className="rounded-lg p-2.5 bg-cockpit-card border border-cockpit-border">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Bewegung (MP)
            </div>
            <div className="text-sm sm:text-base font-bold text-cyan-300 mt-0.5">
              {validatedMech.walkMP} / {validatedMech.runMP} / {validatedMech.jumpMP}
            </div>
            <div className="text-[11px] text-slate-400">Gehen / Laufen / Springen</div>
          </div>

          {/* Heat Dissipation vs Alpha */}
          <div className="rounded-lg p-2.5 bg-cockpit-card border border-cockpit-border">
            <div className="text-[11px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-amber-400" />
              Hitze (Kühlung / Alpha)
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
              Delta:{' '}
              {alphaHeat - validatedMech.heatDissipation > 0
                ? `+${alphaHeat - validatedMech.heatDissipation} Hitze`
                : `${alphaHeat - validatedMech.heatDissipation} Reserve`}
            </div>
          </div>

          {/* Live BV2 */}
          <div className="rounded-lg p-2.5 bg-cockpit-card border border-amber-500/40">
            <div className="text-[11px] uppercase tracking-wider text-amber-300 font-semibold">
              Live BV2
            </div>
            <div className="text-base sm:text-lg font-extrabold text-amber-400 mt-0.5">
              {bv2Details.total.toLocaleString('de-DE')}
            </div>
            <div className="text-[11px] text-slate-300 truncate">
              Def: {Math.round(bv2Details.defensive)} • Off:{' '}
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
              <span>Status</span>
              <span className="underline text-[10px]">Details</span>
            </div>
            <div className="flex items-center gap-1.5 mt-0.5">
              {isValid ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="text-xs sm:text-sm font-bold text-emerald-300">
                    Regelkonform
                  </span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
                  <span className="text-xs sm:text-sm font-bold text-red-300">
                    {validation.errors.length} Fehler
                  </span>
                </>
              )}
            </div>
            <div className="text-[11px] text-slate-400 truncate">
              {isValid
                ? validation.warnings[0] ?? 'Bereit für Gefecht & Export'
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
                  Alle Konstruktionsregeln erfüllt. Speed-Faktor:{' '}
                  {bv2Details.speedFactor.toFixed(2)}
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
          <span>Chassis & Antrieb</span>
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
            Panzerung ({totalArmorPoints}/{totalMaxArmorPoints})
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
            Waffen & Muni ({validatedMech.weapons.length + validatedMech.ammoBins.length})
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
          <span>Meine Custom Mechs ({customMechs.length})</span>
        </button>
      </div>

      {/* TAB 1: CHASSIS & ANTRIEB */}
      {activeTab === 'chassis' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* Left Column: Basic Identity & Chassis */}
          <div className="bg-cockpit-panel border border-cockpit-border rounded-xl p-4 space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-amber-400 flex items-center gap-2">
              <Cpu className="w-4 h-4" />
              Grunddaten & Chassis
            </h3>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Chassis-Name
                </label>
                <input
                  type="text"
                  value={draft.chassis}
                  onChange={(e) =>
                    updateDraft((prev) => ({ ...prev, chassis: e.target.value }))
                  }
                  placeholder="z.B. Warhammer"
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-cockpit-bg border border-cockpit-border text-slate-100 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Modell / Variante
                </label>
                <input
                  type="text"
                  value={draft.model}
                  onChange={(e) =>
                    updateDraft((prev) => ({ ...prev, model: e.target.value }))
                  }
                  placeholder="z.B. WHM-6R-CUSTOM"
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-cockpit-bg border border-cockpit-border text-slate-100 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Tonnage (20 – 100 t)
                </label>
                <select
                  value={validatedMech.tonnage}
                  onChange={(e) => handleTonnageChange(Number(e.target.value))}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-cockpit-bg border border-cockpit-border text-slate-100 focus:outline-none focus:border-cyan-400"
                >
                  {TONNAGE_STEPS.map((t) => (
                    <option key={t} value={t}>
                      {t} Tonnen (
                      {t <= 35
                        ? 'Leicht'
                        : t <= 55
                        ? 'Mittel'
                        : t <= 75
                        ? 'Schwer'
                        : 'Überschwer'}
                      )
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Tech-Basis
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
                  Ära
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
                      {eraOpt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Center Column: Engine & Movement */}
          <div className="bg-cockpit-panel border border-cockpit-border rounded-xl p-4 space-y-4">
            <h3 className="text-sm font-bold uppercase tracking-wider text-amber-400">
              Antrieb & Bewegung
            </h3>

            {/* Engine Type */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Reaktor-Typ ({getEngineWeight(validatedMech.engineRating, validatedMech.engineType).toFixed(1)} t + Gyro {getGyroWeight(validatedMech.engineRating).toFixed(1)} t)
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['Standard', 'XL'] as EngineType[]).map((et) => (
                  <button
                    key={et}
                    type="button"
                    onClick={() =>
                      updateDraft((prev) => ({ ...prev, engineType: et }))
                    }
                    className={`min-h-[44px] px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold border transition-colors ${
                      validatedMech.engineType === et
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                        : 'bg-cockpit-card border-cockpit-border text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {et === 'Standard'
                      ? 'Standard Fusion'
                      : `XL Fusion (${validatedMech.techBase === 'Clan' ? '2' : '3'} Seitentorso-Slots)`}
                  </button>
                ))}
              </div>
            </div>

            {/* Walk MP Stepper */}
            <div className="p-3 rounded-lg bg-cockpit-card border border-cockpit-border">
              <div className="flex items-center justify-between mb-2">
                <div>
                  <div className="text-xs font-semibold text-slate-200">
                    Geh-MP / Lauf-MP
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Reaktor-Rating: {validatedMech.engineRating} (Erlaubt:{' '}
                    {minWalkForTonnage}–{maxWalkForTonnage} Geh-MP)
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
                  className="min-h-[44px] min-w-[44px] flex-1 rounded-lg bg-cockpit-bg hover:bg-slate-800 disabled:opacity-40 border border-cockpit-border flex items-center justify-center text-slate-100"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <div className="px-4 text-sm font-bold text-amber-400">
                  Rating {validatedMech.engineRating}
                </div>
                <button
                  type="button"
                  onClick={() => handleWalkMpDelta(1)}
                  disabled={validatedMech.walkMP >= maxWalkForTonnage}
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
                    Sprungdüsen (Jump MP)
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Gewicht:{' '}
                    {getJumpJetsWeight(
                      validatedMech.tonnage,
                      validatedMech.jumpMP
                    ).toFixed(1)}{' '}
                    t (max. {validatedMech.walkMP} MP)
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
                  className="min-h-[44px] min-w-[44px] flex-1 rounded-lg bg-cockpit-bg hover:bg-slate-800 disabled:opacity-40 border border-cockpit-border flex items-center justify-center text-slate-100"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <div className="px-4 text-sm font-semibold text-slate-300">
                  {validatedMech.jumpMP} Düsen
                </div>
                <button
                  type="button"
                  onClick={() => handleJumpMpDelta(1)}
                  disabled={validatedMech.jumpMP >= validatedMech.walkMP}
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
                    Wärmetauscher ({hsStats.tonnage.toFixed(1)} t)
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {hsStats.engineInternalCount} im Reaktor (0 Slots) •{' '}
                    {hsStats.externalCount} extern ({hsStats.totalCritSlotsNeeded} Slots)
                  </div>
                </div>
                <div className="text-sm font-bold text-emerald-400">
                  Kühlung {hsStats.dissipation}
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
                      ? 'Einfach (1 Slot)'
                      : `Doppelt (${validatedMech.techBase === 'Clan' ? '2' : '3'} Slots)`}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleHeatSinkDelta(-1)}
                  disabled={validatedMech.heatSinksCount <= 10}
                  className="min-h-[44px] min-w-[44px] flex-1 rounded-lg bg-cockpit-bg hover:bg-slate-800 disabled:opacity-40 border border-cockpit-border flex items-center justify-center text-slate-100"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <div className="px-4 text-sm font-bold text-amber-400">
                  {validatedMech.heatSinksCount} Stück
                </div>
                <button
                  type="button"
                  onClick={() => handleHeatSinkDelta(1)}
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
              Struktur, Panzerungstyp & Bilanz
            </h3>

            {/* Structure Type */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Interne Struktur (
                {getInternalStructureWeight(
                  validatedMech.tonnage,
                  validatedMech.structureType
                ).toFixed(1)}{' '}
                t)
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['Standard', 'Endo Steel'] as StructureType[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() =>
                      updateDraft((prev) => ({ ...prev, structureType: st }))
                    }
                    className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                      validatedMech.structureType === st
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                        : 'bg-cockpit-card border-cockpit-border text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {st === 'Standard'
                      ? 'Standard (0 Slots)'
                      : `Endo-Stahl (${validatedMech.techBase === 'Clan' ? '7' : '14'} Slots)`}
                  </button>
                ))}
              </div>
            </div>

            {/* Armor Type */}
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Panzerungs-Typ (
                {getArmorWeight(
                  totalArmorPoints,
                  validatedMech.armorType,
                  validatedMech.techBase
                ).toFixed(1)}{' '}
                t)
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(['Standard', 'Ferro-Fibrous'] as ArmorType[]).map((at) => (
                  <button
                    key={at}
                    type="button"
                    onClick={() =>
                      updateDraft((prev) => ({ ...prev, armorType: at }))
                    }
                    className={`min-h-[44px] px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                      validatedMech.armorType === at
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                        : 'bg-cockpit-card border-cockpit-border text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {at === 'Standard'
                      ? 'Standard (16 Pkt/t)'
                      : `Ferro-Faser (${validatedMech.techBase === 'Clan' ? '7' : '14'} Slots)`}
                  </button>
                ))}
              </div>
            </div>

            {/* Optional Lower Arm / Hand Actuators */}
            <div className="p-3 rounded-lg bg-cockpit-card border border-cockpit-border space-y-2">
              <div className="text-xs font-semibold text-slate-200">
                Arm-Aktuatoren (für große Arm-Waffen ausbaubar)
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
                      {arm === 'LA' ? 'Linker Arm:' : 'Rechter Arm:'}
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
                        Unterarm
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
                        Hand
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Detailed Weight Breakdown */}
            <div className="p-3 rounded-lg bg-cockpit-bg border border-cockpit-border space-y-1.5 text-xs">
              <div className="font-bold text-amber-400 uppercase tracking-wider mb-1">
                Gewichts-Aufschlüsselung
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Interne Struktur ({validatedMech.structureType})</span>
                <span>{tonnageBreakdown.structure.toFixed(1)} t</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>
                  Reaktor ({validatedMech.engineRating} {validatedMech.engineType})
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
                <span>Externe Wärmetauscher ({validatedMech.heatSinksCount})</span>
                <span>{tonnageBreakdown.heatSinks.toFixed(1)} t</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Sprungdüsen ({validatedMech.jumpMP})</span>
                <span>{tonnageBreakdown.jumpJets.toFixed(1)} t</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Panzerung ({totalArmorPoints} Punkte)</span>
                <span>{tonnageBreakdown.armor.toFixed(1)} t</span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Waffen & Ausrüstung</span>
                <span>
                  {(tonnageBreakdown.weapons + tonnageBreakdown.case).toFixed(1)} t
                </span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Munition ({validatedMech.ammoBins.length} Slots)</span>
                <span>{tonnageBreakdown.ammo.toFixed(1)} t</span>
              </div>
              {(endoFerroSlots.endoSlots > 0 || endoFerroSlots.ferroSlots > 0) && (
                <div className="flex justify-between text-cyan-300 pt-1 border-t border-cockpit-border">
                  <span>Belegte Struktur-/Panzer-Slots</span>
                  <span>
                    {endoFerroSlots.endoSlots + endoFerroSlots.ferroSlots} Krit-Slots
                  </span>
                </div>
              )}
              <div className="flex justify-between font-bold text-sm pt-1.5 border-t border-cockpit-border">
                <span className="text-slate-100">Gesamtgewicht</span>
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

      {/* TAB 2: PANZERUNG */}
      {activeTab === 'armor' && (
        <div className="bg-cockpit-panel border border-cockpit-border rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-amber-400 uppercase tracking-wider">
                Panzerungs-Verteilung ({totalArmorPoints} / {totalMaxArmorPoints} Punkte •{' '}
                {tonnageBreakdown.armor.toFixed(1)} t)
              </h3>
              <p className="text-xs text-slate-400">
                Kopf max. 9 Punkte; alle anderen Zonen max. 2× Interne Struktur (Front +
                Heck kombiniert für Torso).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleMaxArmor}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs sm:text-sm flex items-center gap-1.5 transition-colors"
              >
                <Shield className="w-4 h-4" />
                <span>Max Panzerung</span>
              </button>
              <button
                type="button"
                onClick={handleClearArmor}
                className="min-h-[44px] px-4 py-2 rounded-lg bg-cockpit-card hover:bg-red-950/60 border border-red-500/40 text-red-300 font-semibold text-xs sm:text-sm flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-4 h-4" />
                <span>Panzerung entfernen</span>
              </button>
            </div>
          </div>

          {/* Single-zone locations: HD, LA, RA, LL, RL + Paired Torso Locations */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {/* Head */}
            {(['HD', 'LA', 'RA', 'LL', 'RL'] as const).map((zone) => {
              const val = validatedMech.armor[zone];
              const max = maxArmorByLoc[zone];
              const isVal = validatedMech.structure[zone];
              return (
                <div
                  key={zone}
                  className="p-3.5 rounded-xl bg-cockpit-card border border-cockpit-border space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-sm font-bold text-slate-100">
                        {ARMOR_ZONE_LABELS_DE[zone]}
                      </span>
                      <span className="ml-2 text-xs text-slate-400">
                        (Struktur: {isVal})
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
                      aria-label={`${ARMOR_ZONE_LABELS_DE[zone]} verringern`}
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
                      aria-label={`${ARMOR_ZONE_LABELS_DE[zone]} erhöhen`}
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
                { loc: 'CT', front: 'CT', rear: 'CTR', title: 'Mittlerer Torso (CT / CTR)' },
                { loc: 'LT', front: 'LT', rear: 'LTR', title: 'Linker Torso (LT / LTR)' },
                { loc: 'RT', front: 'RT', rear: 'RTR', title: 'Rechter Torso (RT / RTR)' }
              ] as const
            ).map(({ loc, front, rear, title }) => {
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
                      <span className="text-sm font-bold text-amber-300">{title}</span>
                      <span className="ml-2 text-xs text-slate-400">
                        (Interne Struktur: {isVal})
                      </span>
                    </div>
                    <span className="text-xs sm:text-sm font-bold text-cyan-300">
                      Gesamt: {frontVal + rearVal} / {combinedMax} Pkt
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Front Slider */}
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-200 font-semibold">
                          Front ({front})
                        </span>
                        <span className="text-cyan-300 font-bold">
                          {frontVal} (max {frontMaxAllowed})
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleArmorZoneChange(front, frontVal - 1)}
                          disabled={frontVal <= 0}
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
                          Heck ({rear})
                        </span>
                        <span className="text-amber-300 font-bold">
                          {rearVal} (max {rearMaxAllowed})
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleArmorZoneChange(rear, rearVal - 1)}
                          disabled={rearVal <= 0}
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

      {/* TAB 3: WAFFEN & MUNITION */}
      {activeTab === 'weapons' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left Column (7 cols): Target Location Selector, CASE & Weapon Catalog Picker */}
          <div className="lg:col-span-7 bg-cockpit-panel border border-cockpit-border rounded-xl p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold uppercase tracking-wider text-amber-400">
                Waffen- & Ausrüstungs-Katalog ({validatedMech.techBase})
              </h3>
              <span className="text-xs text-slate-400">
                Freie Tonnage:{' '}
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
                  Ziel-Trefferzone für Einbau wählen:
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
                    Rückseite (Heck): {rearMount ? 'AKTIV' : 'AUS'}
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
                        {freeSlots} frei
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* CASE Toggles for LT / CT / RT */}
              <div className="pt-2 border-t border-cockpit-border flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-slate-300 font-medium">
                  CASE Explosionsschutz (
                  {validatedMech.techBase === 'Clan'
                    ? 'Clan: 0t / 0 Slots integriert'
                    : 'IS: 0.5t & 1 Slot je Torso'}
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
                  placeholder="Waffe suchen (z.B. PPC, Medium Laser, LRM 20, AC/20, Gauss)..."
                  className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-lg bg-cockpit-bg border border-cockpit-border text-sm text-slate-100 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: 'ALL', label: 'Alle' },
                    { id: 'Energy', label: 'Energie' },
                    { id: 'Ballistic', label: 'Ballistik' },
                    { id: 'Missile', label: 'Raketen' },
                    { id: 'Equipment', label: 'Ausrüstung' },
                    { id: 'Physical', label: 'Nahkampf' }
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
                  Keine passenden Waffen für diesen Filter gefunden.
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
                          <span>{wDef.slots} Slots</span>
                          <span>Schaden: {wDef.damageText ?? wDef.damage}</span>
                          <span>Hitze: {wDef.heat}</span>
                          <span>
                            RW:{' '}
                            {wDef.minRange > 0 ? `(Min ${wDef.minRange}) ` : ''}
                            {wDef.shortRange}/{wDef.mediumRange}/{wDef.longRange}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleAddWeapon(wDef)}
                          title={`In ${targetLocation}${
                            isTorsoTarget && rearMount ? ' (Heck)' : ''
                          } einbauen`}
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
                            title={`1t Munition (${wDef.ammoPerTon} Schuss) in ${targetLocation} einbauen`}
                            className="min-h-[44px] px-3 py-2 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/60 text-amber-200 text-xs font-bold flex items-center gap-1 transition-colors"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>1t Muni ({wDef.ammoPerTon})</span>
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
                  Eingebaute Bewaffnung & Munition
                </h3>
                <span className="text-xs text-slate-400">
                  {(tonnageBreakdown.weapons + tonnageBreakdown.ammo).toFixed(1)} t
                </span>
              </div>

              {validatedMech.weapons.length === 0 &&
              validatedMech.ammoBins.length === 0 ? (
                <div className="p-5 text-center text-xs text-slate-400 bg-cockpit-card rounded-xl border border-cockpit-border">
                  Noch keine Waffen oder Munition eingebaut. Wähle links eine Zone und
                  füge Ausrüstung hinzu.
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
                              {w.rear ? ' (Heck)' : ''}
                            </span>
                            <span className="text-sm font-semibold text-slate-100 truncate">
                              {w.name}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            {def ? `${def.tonnage}t • ${def.slots} Slots • ` : ''}
                            Schaden {w.damageText ?? w.damage} • Hitze {w.heat}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveWeapon(w.id)}
                          className="min-h-[44px] min-w-[44px] rounded-lg bg-cockpit-bg hover:bg-red-950/60 border border-red-500/40 text-red-300 flex items-center justify-center shrink-0 transition-colors"
                          aria-label={`${w.name} entfernen`}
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
                          1.0t • 1 Slot • {bin.shotsMax} Schuss
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveAmmo(bin.id)}
                        className="min-h-[44px] min-w-[44px] rounded-lg bg-cockpit-bg hover:bg-red-950/60 border border-red-500/40 text-red-300 flex items-center justify-center shrink-0 transition-colors"
                        aria-label={`${bin.ammoType} entfernen`}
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
                Kritische Slots nach Trefferzone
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
                        <span className="text-slate-200">{LOCATION_LABELS_DE[loc]}</span>
                        <span
                          className={
                            freeCount === 0 ? 'text-amber-400' : 'text-emerald-400'
                          }
                        >
                          {freeCount}/{capacity} frei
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
                            {slot.slotIndex + 1}. {slot.name}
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

      {/* TAB 4: MEINE CUSTOM MECHS */}
      {activeTab === 'saved' && (
        <div className="bg-cockpit-panel border border-cockpit-border rounded-xl p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-amber-400 uppercase tracking-wider">
                Gespeicherte Custom Mechs ({customMechs.length})
              </h3>
              <p className="text-xs text-slate-400">
                Lade oder klone eigene Konstruktionen, sende sie direkt ins Gefecht,
                verknüpfe das Chassis mit deinem Hangar oder exportiere eine `.mtf`-Datei
                für MegaMekLab & MekBay.
              </p>
            </div>
            <button
              type="button"
              onClick={handleCloneCurrent}
              className="min-h-[44px] px-4 py-2 rounded-lg bg-cockpit-card hover:bg-slate-800 border border-cockpit-border text-cyan-300 text-xs sm:text-sm font-semibold flex items-center gap-1.5 transition-colors"
            >
              <Copy className="w-4 h-4" />
              <span>Aktuellen Entwurf klonen</span>
            </button>
          </div>

          {customMechs.length === 0 ? (
            <div className="p-8 text-center rounded-xl bg-cockpit-card border border-cockpit-border space-y-2">
              <p className="text-sm font-semibold text-slate-200">
                Noch keine Custom Mechs gespeichert.
              </p>
              <p className="text-xs text-slate-400">
                Konfiguriere deinen BattleMech im Mech-Lab und klicke oben rechts auf
                &ldquo;Speichern&rdquo;.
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
                              Aktiv im Editor
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {mech.tonnage}t ({WEIGHT_CLASS_DE[mech.weightClass]}) •{' '}
                          {mech.techBase} • MP {mech.walkMP}/{mech.runMP}/{mech.jumpMP} •
                          Panzerung {armorPts}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-xs text-slate-400">BV2</div>
                        <div className="text-base font-extrabold text-amber-400">
                          {mech.bv2.toLocaleString('de-DE')}
                        </div>
                      </div>
                    </div>

                    {mech.weapons.length > 0 && (
                      <div className="text-xs text-slate-300 truncate">
                        Bewaffnung: {mech.weapons.map((w) => w.name).join(', ')}
                      </div>
                    )}

                    <div className="flex flex-wrap gap-2 pt-2 border-t border-cockpit-border">
                      <button
                        type="button"
                        onClick={() => {
                          setDraft(buildAndValidateMech(mech).mech);
                          setActiveTab('chassis');
                          setStatusMessage(`"${mech.fullName}" geladen.`);
                        }}
                        className="min-h-[44px] px-3 py-2 rounded-lg bg-cockpit-bg hover:bg-slate-800 border border-cockpit-border text-slate-100 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <FolderOpen className="w-4 h-4 text-cyan-400" />
                        <span>Laden</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          const cloned = cloneMechToDraft(mech);
                          setDraft(cloned);
                          setActiveTab('chassis');
                          setStatusMessage(`Klon "${cloned.fullName}" geladen.`);
                        }}
                        className="min-h-[44px] px-3 py-2 rounded-lg bg-cockpit-bg hover:bg-slate-800 border border-cockpit-border text-slate-100 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Copy className="w-4 h-4 text-cyan-400" />
                        <span>Klonen</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => triggerMtfDownload(mech)}
                        className="min-h-[44px] px-3 py-2 rounded-lg bg-cockpit-bg hover:bg-slate-800 border border-cyan-500/40 text-cyan-300 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Download className="w-4 h-4" />
                        <span>.MTF Export</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          onAddChassisToHangar(mech.chassis, mech.model);
                          setStatusMessage(
                            `"${mech.fullName}" zum Miniatur-Hangar hinzugefügt.`
                          );
                        }}
                        className="min-h-[44px] px-3 py-2 rounded-lg bg-cockpit-bg hover:bg-slate-800 border border-cockpit-border text-amber-300 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <PackagePlus className="w-4 h-4" />
                        <span>In Hangar</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onSendToCombat(mech, 'A')}
                        className="min-h-[44px] px-3 py-2 rounded-lg bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-500/40 text-emerald-200 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Swords className="w-4 h-4" />
                        <span>Team A</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onSendToCombat(mech, 'B')}
                        className="min-h-[44px] px-3 py-2 rounded-lg bg-amber-950/60 hover:bg-amber-900/60 border border-amber-500/40 text-amber-200 text-xs font-semibold flex items-center gap-1.5"
                      >
                        <Swords className="w-4 h-4" />
                        <span>Team B</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onDeleteCustomMech(mech.id)}
                        className="min-h-[44px] px-3 py-2 rounded-lg bg-cockpit-bg hover:bg-red-950/60 border border-red-500/40 text-red-300 text-xs font-semibold flex items-center gap-1.5 ml-auto"
                        aria-label={`${mech.fullName} löschen`}
                      >
                        <Trash2 className="w-4 h-4" />
                        <span>Löschen</span>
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
