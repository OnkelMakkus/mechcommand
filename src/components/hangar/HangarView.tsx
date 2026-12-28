import React, { useMemo, useState } from 'react';
import {
  Box,
  Check,
  Layers,
  Minus,
  PackagePlus,
  Plus,
  Search,
  Shield,
  Swords,
  Trash2,
  X
} from 'lucide-react';
import type { ForcePackPreset, PhysicalMiniature } from '../../types/hangar';
import type { MechCatalogSummary, MechRecord } from '../../types/mech';
import { FORCE_PACK_PRESETS } from '../../data/forcepacks';

export interface HangarViewProps {
  hangar: PhysicalMiniature[];
  catalog: MechCatalogSummary[];
  customMechs: MechRecord[];
  onSaveMiniature: (mini: PhysicalMiniature) => void;
  onDeleteMiniature: (id: string) => void;
  onAddForcePack: (packId: string) => void;
  onGoToMatchmaker: () => void;
}

function makeMiniId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `mini-${crypto.randomUUID()}`;
  }
  return `mini-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const HangarView: React.FC<HangarViewProps> = ({
  hangar,
  catalog,
  customMechs,
  onSaveMiniature,
  onDeleteMiniature,
  onAddForcePack,
  onGoToMatchmaker
}) => {
  // ForcePack Drawer / Modal state
  const [packModalOpen, setPackModalOpen] = useState(false);
  const [packSearch, setPackSearch] = useState('');
  const [packFactionFilter, setPackFactionFilter] = useState<string>('ALL');
  const [selectedPackIds, setSelectedPackIds] = useState<string[]>([]);
  const [justAddedPackIds, setJustAddedPackIds] = useState<Record<string, number>>(
    {}
  );

  // Single Miniature Form state
  const [chassisInput, setChassisInput] = useState('');
  const [chassisDropdownOpen, setChassisDropdownOpen] = useState(false);
  const [quantityInput, setQuantityInput] = useState<number>(1);
  const [allowAnyVariant, setAllowAnyVariant] = useState<boolean>(true);
  const [exactModelInput, setExactModelInput] = useState<string>('');
  const [notesInput, setNotesInput] = useState<string>('');

  // Owned list filter
  const [hangarFilter, setHangarFilter] = useState('');

  // Aggregate chassis map from catalog + custom mechs
  const variantsByChassis = useMemo(() => {
    const map = new Map<
      string,
      { displayChassis: string; models: string[]; count: number }
    >();

    for (const item of catalog) {
      const key = item.chassis.trim().toLowerCase();
      if (!key) continue;
      const entry = map.get(key) ?? {
        displayChassis: item.chassis.trim(),
        models: [],
        count: 0
      };
      entry.count += 1;
      if (item.model && !entry.models.includes(item.model)) {
        entry.models.push(item.model);
      }
      map.set(key, entry);
    }

    for (const cm of customMechs) {
      const key = cm.chassis.trim().toLowerCase();
      if (!key) continue;
      const entry = map.get(key) ?? {
        displayChassis: cm.chassis.trim(),
        models: [],
        count: 0
      };
      entry.count += 1;
      if (cm.model && !entry.models.includes(cm.model)) {
        entry.models.push(cm.model);
      }
      map.set(key, entry);
    }

    return map;
  }, [catalog, customMechs]);

  const allChassisOptions = useMemo(() => {
    return Array.from(variantsByChassis.values()).sort((a, b) =>
      a.displayChassis.localeCompare(b.displayChassis)
    );
  }, [variantsByChassis]);

  const filteredChassisSuggestions = useMemo(() => {
    const q = chassisInput.trim().toLowerCase();
    if (!q) return allChassisOptions.slice(0, 12);
    return allChassisOptions
      .filter((c) => c.displayChassis.toLowerCase().includes(q))
      .slice(0, 12);
  }, [allChassisOptions, chassisInput]);

  const modelsForSelectedChassis = useMemo(() => {
    const key = chassisInput.trim().toLowerCase();
    if (!key) return [];
    return variantsByChassis.get(key)?.models ?? [];
  }, [chassisInput, variantsByChassis]);

  // Summary metrics
  const totalPhysicalMinis = useMemo(
    () => hangar.reduce((sum, m) => sum + Math.max(0, m.quantity), 0),
    [hangar]
  );

  const uniqueChassisCount = useMemo(() => {
    const set = new Set(hangar.map((m) => m.chassis.trim().toLowerCase()));
    return set.size;
  }, [hangar]);

  const filteredHangar = useMemo(() => {
    const q = hangarFilter.trim().toLowerCase();
    if (!q) return hangar;
    return hangar.filter(
      (m) =>
        m.chassis.toLowerCase().includes(q) ||
        (m.exactModel && m.exactModel.toLowerCase().includes(q)) ||
        (m.packSource && m.packSource.toLowerCase().includes(q))
    );
  }, [hangar, hangarFilter]);

  const filteredForcePacks = useMemo(() => {
    const q = packSearch.trim().toLowerCase();
    return (FORCE_PACK_PRESETS as ForcePackPreset[]).filter(
      (pack: ForcePackPreset) => {
        if (packFactionFilter !== 'ALL' && pack.faction !== packFactionFilter) {
          return false;
        }
        if (!q) return true;
        const inName = pack.name.toLowerCase().includes(q);
        const inMinis = pack.minis.some((m) =>
          m.chassis.toLowerCase().includes(q)
        );
        return inName || inMinis;
      }
    );
  }, [packFactionFilter, packSearch]);

  const handleAddSingleMini = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedChassis = chassisInput.trim();
    if (!cleanedChassis) return;

    const canonical =
      variantsByChassis.get(cleanedChassis.toLowerCase())?.displayChassis ||
      cleanedChassis;

    // Check if identical config already exists -> increment quantity
    const existing = hangar.find(
      (m) =>
        m.chassis.trim().toLowerCase() === canonical.toLowerCase() &&
        m.allowAnyVariant === allowAnyVariant &&
        (m.exactModel || '') === (allowAnyVariant ? '' : exactModelInput.trim())
    );

    if (existing) {
      onSaveMiniature({
        ...existing,
        quantity: existing.quantity + Math.max(1, quantityInput),
        notes: notesInput.trim() || existing.notes
      });
    } else {
      onSaveMiniature({
        id: makeMiniId(),
        chassis: canonical,
        quantity: Math.max(1, quantityInput),
        allowAnyVariant,
        exactModel: allowAnyVariant
          ? undefined
          : exactModelInput.trim() || undefined,
        notes: notesInput.trim() || undefined
      });
    }

    setChassisInput('');
    setQuantityInput(1);
    setExactModelInput('');
    setNotesInput('');
    setChassisDropdownOpen(false);
  };

  const handleAdjustQuantity = (mini: PhysicalMiniature, delta: number) => {
    const nextQty = mini.quantity + delta;
    if (nextQty <= 0) {
      onDeleteMiniature(mini.id);
    } else {
      onSaveMiniature({ ...mini, quantity: nextQty });
    }
  };

  const togglePackSelection = (packId: string) => {
    setSelectedPackIds((prev) =>
      prev.includes(packId)
        ? prev.filter((id) => id !== packId)
        : [...prev, packId]
    );
  };

  const handleQuickAddPack = (packId: string) => {
    onAddForcePack(packId);
    setJustAddedPackIds((prev) => ({
      ...prev,
      [packId]: (prev[packId] || 0) + 1
    }));
  };

  const handleAddSelectedPacks = () => {
    for (const id of selectedPackIds) {
      onAddForcePack(id);
    }
    setSelectedPackIds([]);
    setPackModalOpen(false);
  };

  const getVariantCountForMini = (mini: PhysicalMiniature): number => {
    const entry = variantsByChassis.get(mini.chassis.trim().toLowerCase());
    if (!entry) return 0;
    if (!mini.allowAnyVariant && mini.exactModel) {
      const exactLower = mini.exactModel.trim().toLowerCase();
      return entry.models.some((m) => m.toLowerCase() === exactLower) ? 1 : 0;
    }
    return entry.count;
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Top Cockpit Summary Banner */}
      <div className="bg-cockpit-panel border border-cockpit-border rounded-xl p-4 sm:p-5 shadow-lg">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center text-amber-400 shrink-0">
              <Shield className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-100 tracking-wide">
                Physischer Miniaturen-Hangar
              </h2>
              <p className="text-sm text-slate-400">
                Verwalte deine echten Tisch-Miniaturen für faire 1v1-Lanzen ohne
                Doppelbelegung.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:flex sm:items-center gap-3">
            <div className="bg-cockpit-card border border-cockpit-border rounded-lg px-4 py-2.5">
              <div className="text-xs uppercase tracking-wider text-slate-400">
                Miniaturen gesamt
              </div>
              <div className="text-2xl font-bold text-amber-400">
                {totalPhysicalMinis}
              </div>
            </div>
            <div className="bg-cockpit-card border border-cockpit-border rounded-lg px-4 py-2.5">
              <div className="text-xs uppercase tracking-wider text-slate-400">
                Unterschiedliche Chassis
              </div>
              <div className="text-2xl font-bold text-cyan-400">
                {uniqueChassisCount}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-cockpit-border/70 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => setPackModalOpen(true)}
            className="min-h-[46px] px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold flex items-center gap-2 transition-colors shadow"
          >
            <PackagePlus className="w-5 h-5" />
            <span>ForcePack hinzufügen</span>
          </button>

          <button
            type="button"
            onClick={onGoToMatchmaker}
            className="min-h-[46px] px-4 py-2.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/50 text-cyan-300 font-semibold flex items-center gap-2 transition-colors"
          >
            <Swords className="w-5 h-5" />
            <span>Zum 1v1-Matchmaker ({totalPhysicalMinis} Minis)</span>
          </button>
        </div>
      </div>

      {/* Add Single Miniature Card */}
      <form
        onSubmit={handleAddSingleMini}
        className="bg-cockpit-panel border border-cockpit-border rounded-xl p-4 sm:p-5 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-amber-400 uppercase tracking-wider flex items-center gap-2">
            <Plus className="w-5 h-5" />
            Einzelne Miniatur hinzufügen
          </h3>
          <span className="text-xs text-slate-400">
            {allChassisOptions.length} Chassis im Katalog
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          {/* Autocomplete Chassis Search */}
          <div className="md:col-span-5 relative">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
              BattleMech-Chassis
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={chassisInput}
                onFocus={() => setChassisDropdownOpen(true)}
                onBlur={() => {
                  // Delay so click on suggestion registers cleanly
                  setTimeout(() => setChassisDropdownOpen(false), 160);
                }}
                onChange={(e) => {
                  setChassisInput(e.target.value);
                  setChassisDropdownOpen(true);
                }}
                placeholder="z. B. Warhammer, Timber Wolf, Atlas..."
                className="w-full min-h-[46px] pl-10 pr-4 rounded-lg bg-cockpit-bg border border-cockpit-border text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-400"
              />
            </div>

            {chassisDropdownOpen && filteredChassisSuggestions.length > 0 && (
              <div className="absolute z-30 left-0 right-0 mt-1 max-h-64 overflow-y-auto rounded-lg bg-cockpit-card border border-cockpit-border shadow-2xl divide-y divide-cockpit-border/50">
                {filteredChassisSuggestions.map((option) => (
                  <button
                    key={option.displayChassis}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setChassisInput(option.displayChassis);
                      if (
                        !allowAnyVariant &&
                        option.models.length > 0 &&
                        !exactModelInput
                      ) {
                        setExactModelInput(option.models[0]);
                      }
                      setChassisDropdownOpen(false);
                    }}
                    className="w-full min-h-[44px] px-3.5 py-2.5 text-left hover:bg-amber-500/15 flex items-center justify-between transition-colors"
                  >
                    <span className="font-semibold text-slate-100">
                      {option.displayChassis}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded bg-cockpit-bg text-cyan-300 border border-cyan-500/30">
                      {option.count} Varianten
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Quantity Stepper */}
          <div className="md:col-span-3">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5">
              Anzahl
            </label>
            <div className="flex items-center bg-cockpit-bg border border-cockpit-border rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => setQuantityInput((q) => Math.max(1, q - 1))}
                aria-label="Anzahl verringern"
                className="min-w-[46px] min-h-[46px] flex items-center justify-center text-slate-200 hover:bg-cockpit-card active:bg-amber-500/20"
              >
                <Minus className="w-4 h-4" />
              </button>
              <input
                type="number"
                min={1}
                max={99}
                value={quantityInput}
                onChange={(e) =>
                  setQuantityInput(Math.max(1, parseInt(e.target.value, 10) || 1))
                }
                className="w-full min-h-[46px] bg-transparent text-center font-bold text-slate-100 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setQuantityInput((q) => q + 1)}
                aria-label="Anzahl erhöhen"
                className="min-w-[46px] min-h-[46px] flex items-center justify-center text-slate-200 hover:bg-cockpit-card active:bg-amber-500/20"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Submit Button */}
          <div className="md:col-span-4">
            <button
              type="submit"
              disabled={!chassisInput.trim()}
              className="w-full min-h-[46px] px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold flex items-center justify-center gap-2 transition-colors"
            >
              <Plus className="w-5 h-5" />
              <span>In Hangar aufnehmen</span>
            </button>
          </div>
        </div>

        {/* Variant Restriction Toggle */}
        <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-3">
          <button
            type="button"
            onClick={() => setAllowAnyVariant((v) => !v)}
            className={`min-h-[44px] px-3.5 py-2 rounded-lg border text-sm font-medium flex items-center gap-2.5 transition-colors ${
              allowAnyVariant
                ? 'bg-cyan-500/15 border-cyan-400/50 text-cyan-200'
                : 'bg-cockpit-bg border-cockpit-border text-slate-300'
            }`}
          >
            <div
              className={`w-5 h-5 rounded flex items-center justify-center border ${
                allowAnyVariant
                  ? 'bg-cyan-400 border-cyan-300 text-slate-950'
                  : 'border-slate-500'
              }`}
            >
              {allowAnyVariant && <Check className="w-3.5 h-3.5 stroke-[3]" />}
            </div>
            <span>Alle Varianten dieses Chassis erlauben (empfohlen)</span>
          </button>

          {!allowAnyVariant && (
            <div className="flex-1 flex flex-col sm:flex-row gap-2">
              {modelsForSelectedChassis.length > 0 ? (
                <select
                  value={exactModelInput}
                  onChange={(e) => setExactModelInput(e.target.value)}
                  className="min-h-[44px] px-3 rounded-lg bg-cockpit-bg border border-amber-500/50 text-slate-100 text-sm focus:outline-none focus:border-amber-400"
                >
                  <option value="">-- Exaktes Modell wählen --</option>
                  {modelsForSelectedChassis.map((mod) => (
                    <option key={mod} value={mod}>
                      {mod}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={exactModelInput}
                  onChange={(e) => setExactModelInput(e.target.value)}
                  placeholder="Exakter Modellcode (z. B. WHM-6R)"
                  className="min-h-[44px] px-3 rounded-lg bg-cockpit-bg border border-amber-500/50 text-slate-100 text-sm focus:outline-none focus:border-amber-400"
                />
              )}
            </div>
          )}
        </div>
      </form>

      {/* Owned Miniatures List */}
      <div className="bg-cockpit-panel border border-cockpit-border rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-base font-bold text-slate-100 uppercase tracking-wider flex items-center gap-2">
            <Layers className="w-5 h-5 text-cyan-400" />
            Meine Miniaturen ({totalPhysicalMinis})
          </h3>

          {hangar.length > 0 && (
            <div className="relative sm:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={hangarFilter}
                onChange={(e) => setHangarFilter(e.target.value)}
                placeholder="Hangar durchsuchen..."
                className="w-full min-h-[44px] pl-9 pr-3 rounded-lg bg-cockpit-bg border border-cockpit-border text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>
          )}
        </div>

        {hangar.length === 0 ? (
          <div className="rounded-xl border border-dashed border-cockpit-border bg-cockpit-bg/60 p-8 text-center space-y-3">
            <Box className="w-12 h-12 text-amber-400/70 mx-auto" />
            <h4 className="text-lg font-bold text-slate-200">
              Dein Hangar ist noch leer
            </h4>
            <p className="text-sm text-slate-400 max-w-md mx-auto">
              Füge mit einem Klick deine Catalyst ForcePacks / Starterboxen
              hinzu oder trage einzelne BattleMech-Miniaturen ein.
            </p>
            <button
              type="button"
              onClick={() => setPackModalOpen(true)}
              className="min-h-[46px] px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold inline-flex items-center gap-2"
            >
              <PackagePlus className="w-5 h-5" />
              <span>ForcePack-Auswahl öffnen</span>
            </button>
          </div>
        ) : filteredHangar.length === 0 ? (
          <div className="text-center py-6 text-slate-400 text-sm">
            Keine Miniaturen für „{hangarFilter}“ gefunden.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredHangar.map((mini) => {
              const variantCount = getVariantCountForMini(mini);
              return (
                <div
                  key={mini.id}
                  className="bg-cockpit-card border border-cockpit-border rounded-xl p-3.5 flex items-center justify-between gap-3 hover:border-slate-500/60 transition-colors"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center flex-wrap gap-2">
                      <span className="font-bold text-base text-slate-100 truncate">
                        {mini.chassis}
                      </span>
                      {!mini.allowAnyVariant && mini.exactModel ? (
                        <span className="text-xs px-2 py-0.5 rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 font-semibold">
                          Nur {mini.exactModel}
                        </span>
                      ) : (
                        <span className="text-xs px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-300">
                          {variantCount}{' '}
                          {variantCount === 1
                            ? 'Variante im Katalog'
                            : 'Varianten im Katalog'}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center flex-wrap gap-2 text-xs text-slate-400">
                      {mini.packSource && (
                        <span className="truncate max-w-[240px]">
                          📦 {mini.packSource}
                        </span>
                      )}
                      {mini.allowAnyVariant && mini.exactModel && (
                        <span className="text-slate-500">
                          (Modell: {mini.exactModel})
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Quick +/- Quantity Controls + Delete (>= 44px touch targets) */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleAdjustQuantity(mini, -1)}
                      aria-label={`${mini.chassis} reduzieren`}
                      className="min-w-[44px] min-h-[44px] rounded-lg bg-cockpit-bg border border-cockpit-border hover:border-amber-400/60 flex items-center justify-center text-slate-200 active:bg-amber-500/20"
                    >
                      <Minus className="w-4 h-4" />
                    </button>

                    <div className="min-w-[40px] text-center font-bold text-lg text-amber-400">
                      {mini.quantity}×
                    </div>

                    <button
                      type="button"
                      onClick={() => handleAdjustQuantity(mini, 1)}
                      aria-label={`${mini.chassis} erhöhen`}
                      className="min-w-[44px] min-h-[44px] rounded-lg bg-cockpit-bg border border-cockpit-border hover:border-amber-400/60 flex items-center justify-center text-slate-200 active:bg-amber-500/20"
                    >
                      <Plus className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteMiniature(mini.id)}
                      aria-label={`${mini.chassis} löschen`}
                      className="min-w-[44px] min-h-[44px] rounded-lg bg-red-500/10 border border-red-500/30 hover:bg-red-500/25 flex items-center justify-center text-red-400 ml-1"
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

      {/* ForcePack Modal / Drawer */}
      {packModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-cockpit-panel border border-cockpit-border w-full max-w-4xl max-h-[90vh] sm:rounded-2xl rounded-t-2xl flex flex-col shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-cockpit-border flex items-center justify-between gap-3 bg-cockpit-bg/60">
              <div>
                <h3 className="text-lg font-bold text-amber-400 flex items-center gap-2">
                  <PackagePlus className="w-5 h-5" />
                  Catalyst ForcePacks & Box-Sets hinzufügen
                </h3>
                <p className="text-xs text-slate-400">
                  Wähle mehrere Boxen per Checkbox oder füge sie direkt mit 1
                  Klick hinzu.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPackModalOpen(false)}
                aria-label="Schließen"
                className="min-w-[44px] min-h-[44px] rounded-lg bg-cockpit-card border border-cockpit-border flex items-center justify-center text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Filter Bar */}
            <div className="p-4 border-b border-cockpit-border space-y-3 bg-cockpit-panel">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={packSearch}
                  onChange={(e) => setPackSearch(e.target.value)}
                  placeholder="Box oder enthaltenen Mech suchen (z. B. Timber Wolf, Armored Combat)..."
                  className="w-full min-h-[44px] pl-10 pr-4 rounded-lg bg-cockpit-bg border border-cockpit-border text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['ALL', 'Alle'],
                    ['Starter Box', 'Starter-Boxen'],
                    ['Inner Sphere', 'Inner Sphere'],
                    ['Clan', 'Clan'],
                    ['ComStar', 'ComStar'],
                    ['Mercenary', 'Söldner']
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setPackFactionFilter(val)}
                    className={`min-h-[40px] px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wider border transition-colors ${
                      packFactionFilter === val
                        ? 'bg-amber-500 text-slate-950 border-amber-400'
                        : 'bg-cockpit-bg text-slate-300 border-cockpit-border hover:border-slate-500'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Pack List */}
            <div className="flex-1 overflow-y-auto p-4 grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredForcePacks.map((pack) => {
                const isChecked = selectedPackIds.includes(pack.id);
                const addedCount = justAddedPackIds[pack.id] || 0;
                return (
                  <div
                    key={pack.id}
                    className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                      isChecked
                        ? 'bg-amber-500/10 border-amber-400'
                        : 'bg-cockpit-card border-cockpit-border'
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => togglePackSelection(pack.id)}
                          className="flex items-start gap-2.5 text-left min-h-[44px] flex-1"
                        >
                          <div
                            className={`mt-0.5 w-5 h-5 rounded border flex items-center justify-center shrink-0 ${
                              isChecked
                                ? 'bg-amber-500 border-amber-400 text-slate-950'
                                : 'border-slate-500 bg-cockpit-bg'
                            }`}
                          >
                            {isChecked && (
                              <Check className="w-3.5 h-3.5 stroke-[3]" />
                            )}
                          </div>
                          <div>
                            <div className="font-bold text-slate-100 leading-tight">
                              {pack.name}
                            </div>
                            <div className="text-xs text-cyan-300 mt-0.5">
                              {pack.faction} • {pack.minis.length} Mechs
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleQuickAddPack(pack.id)}
                          className="min-h-[44px] px-3 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/35 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-1.5 shrink-0"
                        >
                          <Plus className="w-4 h-4" />
                          <span>
                            {addedCount > 0
                              ? `Hinzugefügt (${addedCount}×)`
                              : '1-Klick'}
                          </span>
                        </button>
                      </div>

                      {/* Included Mechs Pills */}
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {pack.minis.map((m, idx) => (
                          <span
                            key={`${pack.id}-${m.chassis}-${idx}`}
                            className="text-xs px-2 py-1 rounded bg-cockpit-bg border border-cockpit-border text-slate-200"
                          >
                            {m.quantity && m.quantity > 1
                              ? `${m.quantity}× `
                              : ''}
                            {m.chassis}
                            {m.defaultModel ? (
                              <span className="text-slate-400">
                                {' '}
                                ({m.defaultModel})
                              </span>
                            ) : null}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-cockpit-border bg-cockpit-bg/80 flex items-center justify-between gap-3">
              <div className="text-sm text-slate-300">
                {selectedPackIds.length > 0 ? (
                  <span className="text-amber-400 font-bold">
                    {selectedPackIds.length} ForcePack(s) markiert
                  </span>
                ) : (
                  <span className="text-slate-400">
                    Markiere mehrere Packs oder nutze „1-Klick“
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPackModalOpen(false)}
                  className="min-h-[44px] px-4 rounded-lg bg-cockpit-card border border-cockpit-border text-slate-200 font-semibold"
                >
                  Fertig
                </button>
                {selectedPackIds.length > 0 && (
                  <button
                    type="button"
                    onClick={handleAddSelectedPacks}
                    className="min-h-[44px] px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold flex items-center gap-2"
                  >
                    <PackagePlus className="w-4 h-4" />
                    <span>Auswahl hinzufügen ({selectedPackIds.length})</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default HangarView;
