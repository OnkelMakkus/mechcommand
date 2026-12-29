import {
  ALL_ARMOR_ZONES,
  type EraTag,
  type MechCatalogSummary,
  type MechRecord,
  type TechBase,
  type WeightClass
} from '../types/mech';
import type {
  BalanceMode,
  MatchedUnit,
  MatchmakerConfig,
  MatchupResult,
  PhysicalMiniature,
  TacticalCategory
} from '../types/hangar';
import { calculateAdjustedBv2, getDefaultPilotSkills } from './bv2';

const ALL_WEIGHT_CLASSES: WeightClass[] = ['Light', 'Medium', 'Heavy', 'Assault'];

const WEIGHT_CLASS_RANK: Record<WeightClass, number> = {
  Light: 1,
  Medium: 2,
  Heavy: 3,
  Assault: 4
};

export interface YearFilterOptions {
  yearMin?: number;
  yearMax?: number;
  includeEarlierYears?: boolean;
}

/**
 * Returns standard BattleTech pilot skills by faction tech base:
 * - Clan: 3/4 (Gunnery 3, Piloting 4)
 * - Inner Sphere / Mixed: 4/5 (Gunnery 4, Piloting 5)
 */
export function getFactionBaselinePilotSkills(techBase: TechBase): {
  gunnery: number;
  piloting: number;
} {
  return getDefaultPilotSkills(techBase);
}

/**
 * Returns tuning candidate skills centered around the unit's faction baseline.
 */
function getPilotSkillCandidatesForTech(
  techBase: TechBase
): ReadonlyArray<{ gunnery: number; piloting: number }> {
  if (techBase === 'Clan') {
    return [
      { gunnery: 3, piloting: 4 }, // Clan Regular baseline
      { gunnery: 3, piloting: 3 },
      { gunnery: 3, piloting: 5 },
      { gunnery: 2, piloting: 4 },
      { gunnery: 4, piloting: 4 },
      { gunnery: 4, piloting: 5 },
      { gunnery: 2, piloting: 3 }
    ];
  }
  return [
    { gunnery: 4, piloting: 5 }, // Inner Sphere Regular baseline
    { gunnery: 4, piloting: 4 },
    { gunnery: 3, piloting: 5 },
    { gunnery: 3, piloting: 4 },
    { gunnery: 5, piloting: 5 },
    { gunnery: 4, piloting: 6 }
  ];
}

function normalizeText(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function customMechToSummary(mech: MechRecord): MechCatalogSummary {
  const totalArmor = ALL_ARMOR_ZONES.reduce((sum, z) => sum + (mech.armor[z] || 0), 0);
  return {
    id: mech.id,
    chassis: mech.chassis,
    model: mech.model,
    fullName: mech.fullName,
    tonnage: mech.tonnage,
    weightClass: mech.weightClass,
    config: mech.config,
    techBase: mech.techBase,
    rulesLevel: mech.rulesLevel,
    era: mech.era,
    year: mech.year,
    role: mech.role,
    bv2: mech.bv2,
    walkMP: mech.walkMP,
    jumpMP: mech.jumpMP,
    totalArmor,
    weaponSummary: mech.weapons.map((w) => w.name),
    isCustom: true
  };
}

/**
 * Evaluates whether a mech's introduction year satisfies the configured year window.
 */
export function matchesYearFilter(
  mechYear: number,
  yearOpts?: YearFilterOptions
): boolean {
  if (!yearOpts) return true;
  const hasMin = typeof yearOpts.yearMin === 'number' && !Number.isNaN(yearOpts.yearMin);
  const hasMax = typeof yearOpts.yearMax === 'number' && !Number.isNaN(yearOpts.yearMax);
  if (!hasMin && !hasMax) return true;

  const includeEarlier = yearOpts.includeEarlierYears !== false;
  if (hasMax && mechYear > (yearOpts.yearMax as number)) {
    return false;
  }
  if (!includeEarlier && hasMin && mechYear < (yearOpts.yearMin as number)) {
    return false;
  }
  return true;
}

/**
 * Finds all catalog variants that a physical miniature is allowed to represent.
 * Backward-compatible 4-arg signature with optional 5th `yearOptions` parameter.
 */
export function getMatchingVariantsForMini(
  mini: PhysicalMiniature,
  catalog: MechCatalogSummary[],
  allowedEras: EraTag[],
  allowedTechBases: TechBase[],
  yearOptions?: YearFilterOptions
): MechCatalogSummary[] {
  const targetChassis = normalizeText(mini.chassis);
  const targetModel = mini.exactModel ? normalizeText(mini.exactModel) : null;
  const hasYearWindow =
    yearOptions !== undefined &&
    ((typeof yearOptions.yearMin === 'number' && !Number.isNaN(yearOptions.yearMin)) ||
      (typeof yearOptions.yearMax === 'number' && !Number.isNaN(yearOptions.yearMax)));

  // When yearMin/yearMax is active, year range takes precedence over broad allowedEras
  // so custom ranges like 3025–3052 work accurately across era boundaries!
  const eraSet = !hasYearWindow && allowedEras.length > 0 ? new Set(allowedEras) : null;
  const techSet = allowedTechBases.length > 0 ? new Set(allowedTechBases) : null;

  return catalog.filter((entry) => {
    if (normalizeText(entry.chassis) !== targetChassis) return false;
    if (!mini.allowAnyVariant && targetModel && normalizeText(entry.model) !== targetModel) {
      return false;
    }
    if (hasYearWindow && !matchesYearFilter(entry.year, yearOptions)) {
      return false;
    }
    if (eraSet && !eraSet.has(entry.era)) return false;
    if (techSet && !techSet.has(entry.techBase)) return false;
    return true;
  });
}

/**
 * Recomputes BV2 totals, differences, and tonnages for a matchup.
 */
export function recalculateMatchup(
  teamA: MatchedUnit[],
  teamB: MatchedUnit[]
): Omit<MatchupResult, 'id' | 'warnings'> {
  const teamABv2 = teamA.reduce((s, u) => s + u.adjustedBv2, 0);
  const teamBBv2 = teamB.reduce((s, u) => s + u.adjustedBv2, 0);
  const bvDifference = Math.abs(teamABv2 - teamBBv2);
  const maxBv = Math.max(teamABv2, teamBBv2, 1);
  const bvDiffPercent = Math.round((bvDifference / maxBv) * 1000) / 10;
  const teamATonnage = teamA.reduce((s, u) => s + u.tonnage, 0);
  const teamBTonnage = teamB.reduce((s, u) => s + u.tonnage, 0);

  return {
    teamA,
    teamB,
    teamABv2,
    teamBBv2,
    bvDifference,
    bvDiffPercent,
    teamATonnage,
    teamBTonnage
  };
}

/**
 * Computes a positive affinity score (0..100+) for how well a variant fits a TacticalCategory.
 * Higher = stronger match for that tactical archetype.
 */
export function scoreVariantForCategory(
  variant: MechCatalogSummary,
  category: TacticalCategory | undefined,
  team?: 'A' | 'B'
): number {
  const cat = category ?? 'balanced';
  const weaponsText = variant.weaponSummary.join(' ').toLowerCase();
  const roleText = (variant.role || '').toLowerCase();
  const armorPerTon = variant.totalArmor / Math.max(20, variant.tonnage);

  switch (cat) {
    case 'scout': {
      let s = 0;
      if (variant.tonnage <= 35) s += 45;
      else if (variant.tonnage <= 55) s += 30;
      else s -= (variant.tonnage - 55) * 1.2;

      if (variant.walkMP >= 7) s += 35;
      else if (variant.walkMP >= 6) s += 25;
      else if (variant.walkMP < 5) s -= 25;

      if (variant.jumpMP >= 5) s += 25;
      else if (variant.jumpMP >= 4) s += 18;

      if (/scout|striker|recon/.test(roleText)) s += 15;
      return s;
    }

    case 'brawler': {
      let s = 0;
      // High armor-to-tonnage ratio (max armor is ~3.0-3.3 pts/ton)
      s += Math.min(40, armorPerTon * 13);
      if (variant.tonnage >= 50 && variant.tonnage <= 85) s += 18;
      if (/ac\/20|ultra ac\/20|lb 20-x|srm|streak srm|medium laser|er medium|pulse/.test(weaponsText)) {
        s += 28;
      }
      if (/brawler|juggernaut|skirmisher/.test(roleText)) s += 16;
      return s;
    }

    case 'fire-support': {
      let s = 0;
      let longMatches = 0;
      if (/lrm|extended lrm|atm/.test(weaponsText)) longMatches += 1;
      if (/ppc|er ppc|heavy ppc/.test(weaponsText)) longMatches += 1;
      if (/gauss/.test(weaponsText)) longMatches += 1;
      if (/ac\/5|ac\/2|ultra ac\/5|lb 10-x|ac\/10/.test(weaponsText)) longMatches += 1;
      if (/er large|large laser|large pulse/.test(weaponsText)) longMatches += 1;
      s += longMatches * 24;
      if (/sniper|missile boat|fire-support/.test(roleText)) s += 20;
      if (longMatches === 0) s -= 30;
      return s;
    }

    case 'urban': {
      let s = 0;
      if (variant.jumpMP >= 4) s += 32;
      else if (variant.jumpMP >= 3) s += 24;

      if (/ac\/20|ultra ac\/20|lb 20-x|srm|medium laser|pulse|flamer|machine gun/.test(weaponsText)) {
        s += 30;
      }
      s += Math.min(25, armorPerTon * 8);
      if (/urban|ambusher|juggernaut|brawler/.test(roleText)) s += 15;
      return s;
    }

    case 'heavy-assault': {
      let s = 0;
      if (variant.tonnage >= 80) s += 55;
      else if (variant.tonnage >= 60) s += 40;
      else if (variant.tonnage === 55) s -= 15;
      else s -= 50;
      return s;
    }

    case 'is-vs-clan': {
      if (team === 'A') {
        return variant.techBase === 'Inner Sphere' ? 60 : -200;
      }
      if (team === 'B') {
        return variant.techBase === 'Clan' ? 60 : -200;
      }
      return 20;
    }

    case 'solaris': {
      // Dueling focus: high firepower & armor density, pulse/close-mid punch
      let s = 0;
      s += Math.min(35, armorPerTon * 11);
      const bvPerTon = variant.bv2 / Math.max(20, variant.tonnage);
      s += Math.min(35, bvPerTon * 1.1);
      if (/pulse|ac\/20|gauss|srm|er medium|ppc|claw|hatchet|sword/.test(weaponsText)) {
        s += 20;
      }
      return s;
    }

    case 'balanced':
    default:
      return 15;
  }
}

interface PhysicalToken {
  tokenId: string;
  mini: PhysicalMiniature;
  variants: MechCatalogSummary[];
}

interface InternalSlot {
  token: PhysicalToken;
  variant: MechCatalogSummary;
  gunnery: number;
  piloting: number;
  pinnedVariant: boolean;
  pinnedPilot: boolean;
}

function slotToMatchedUnit(slot: InternalSlot): MatchedUnit {
  return {
    miniatureId: slot.token.mini.id,
    chassis: slot.token.mini.chassis,
    mechId: slot.variant.id,
    fullName: slot.variant.fullName,
    tonnage: slot.variant.tonnage,
    weightClass: slot.variant.weightClass,
    baseBv2: slot.variant.bv2,
    gunnery: slot.gunnery,
    piloting: slot.piloting,
    adjustedBv2: calculateAdjustedBv2(slot.variant.bv2, slot.gunnery, slot.piloting),
    techBase: slot.variant.techBase,
    year: slot.variant.year,
    availableVariantIds: slot.token.variants.map((v) => v.id)
  };
}

function evaluateCandidate(
  teamA: InternalSlot[],
  teamB: InternalSlot[],
  config: MatchmakerConfig
): number {
  const balanceMode: BalanceMode = config.balanceMode ?? 'bv2';
  const category = config.category ?? 'balanced';

  const tonA = teamA.reduce((s, u) => s + u.variant.tonnage, 0);
  const tonB = teamB.reduce((s, u) => s + u.variant.tonnage, 0);
  const tonDiff = Math.abs(tonA - tonB);

  if (balanceMode === 'random') {
    // No BV2 or tonnage pressure; only gentle category affinity if non-balanced
    if (category === 'balanced') return 0;
    let catAffinity = 0;
    for (const slot of teamA) {
      catAffinity += scoreVariantForCategory(slot.variant, category, 'A');
    }
    for (const slot of teamB) {
      catAffinity += scoreVariantForCategory(slot.variant, category, 'B');
    }
    return -catAffinity;
  }

  if (balanceMode === 'tonnage') {
    let score = tonDiff * 40;
    if (config.targetTonnage && config.targetTonnage > 0) {
      score +=
        Math.abs(tonA - config.targetTonnage) * 14 +
        Math.abs(tonB - config.targetTonnage) * 14;
    }
    if (category !== 'balanced') {
      let catAffinity = 0;
      for (const slot of teamA) {
        catAffinity += scoreVariantForCategory(slot.variant, category, 'A');
      }
      for (const slot of teamB) {
        catAffinity += scoreVariantForCategory(slot.variant, category, 'B');
      }
      score -= catAffinity * 3;
    }
    return score;
  }

  if (balanceMode === 'weight-class') {
    const countsA: Record<WeightClass, number> = {
      Light: 0,
      Medium: 0,
      Heavy: 0,
      Assault: 0
    };
    const countsB: Record<WeightClass, number> = {
      Light: 0,
      Medium: 0,
      Heavy: 0,
      Assault: 0
    };
    for (const slot of teamA) countsA[slot.variant.weightClass] += 1;
    for (const slot of teamB) countsB[slot.variant.weightClass] += 1;

    let classMismatch = 0;
    for (const wc of ALL_WEIGHT_CLASSES) {
      classMismatch += Math.abs(countsA[wc] - countsB[wc]);
    }

    let score = classMismatch * 10000 + tonDiff * 25;
    if (category !== 'balanced') {
      let catAffinity = 0;
      for (const slot of teamA) {
        catAffinity += scoreVariantForCategory(slot.variant, category, 'A');
      }
      for (const slot of teamB) {
        catAffinity += scoreVariantForCategory(slot.variant, category, 'B');
      }
      score -= catAffinity * 3;
    }
    return score;
  }

  // Default: 'bv2'
  const bvA = teamA.reduce(
    (s, u) => s + calculateAdjustedBv2(u.variant.bv2, u.gunnery, u.piloting),
    0
  );
  const bvB = teamB.reduce(
    (s, u) => s + calculateAdjustedBv2(u.variant.bv2, u.gunnery, u.piloting),
    0
  );

  const bvDiff = Math.abs(bvA - bvB);
  const distA = Math.abs(bvA - config.targetBv2);
  const distB = Math.abs(bvB - config.targetBv2);

  let score = bvDiff * 2.5 + distA * 1.0 + distB * 1.0;

  // Penalize exceeding tolerance percentage
  const maxBv = Math.max(bvA, bvB, 1);
  const diffPct = (bvDiff / maxBv) * 100;
  if (diffPct > config.tolerancePercent) {
    score += (diffPct - config.tolerancePercent) * 150;
  }

  // Weight class balance penalty (skip strict tonnage symmetry in asymmetric IS-vs-Clan mode)
  if (config.balanceWeightClasses && category !== 'is-vs-clan') {
    const avgRankA =
      teamA.length > 0
        ? teamA.reduce((s, u) => s + WEIGHT_CLASS_RANK[u.variant.weightClass], 0) / teamA.length
        : 0;
    const avgRankB =
      teamB.length > 0
        ? teamB.reduce((s, u) => s + WEIGHT_CLASS_RANK[u.variant.weightClass], 0) / teamB.length
        : 0;
    score += Math.abs(avgRankA - avgRankB) * 200 + tonDiff * 3;
  }

  // Tactical category scoring
  if (category === 'balanced') {
    // Reward mixed weight classes within each team when size >= 3
    for (const team of [teamA, teamB]) {
      if (team.length >= 3) {
        const distinctClasses = new Set(team.map((u) => u.variant.weightClass)).size;
        score -= distinctClasses * 35;
      }
    }
  } else {
    let catAffinity = 0;
    for (const slot of teamA) {
      catAffinity += scoreVariantForCategory(slot.variant, category, 'A');
    }
    for (const slot of teamB) {
      catAffinity += scoreVariantForCategory(slot.variant, category, 'B');
    }
    // Subtract affinity (lower score = better)
    score -= catAffinity * 8;
  }

  // Slight preference for faction-baseline pilots (IS 4/5, Clan 3/4) when scores are otherwise close
  const nonStandardPilots = [...teamA, ...teamB].filter((u) => {
    if (u.pinnedPilot) return false;
    const base = getFactionBaselinePilotSkills(u.variant.techBase);
    return u.gunnery !== base.gunnery || u.piloting !== base.piloting;
  }).length;
  score += nonStandardPilots * 14;

  return score;
}

function pickVariantForMode(
  variants: MechCatalogSummary[],
  desiredBv: number,
  category: TacticalCategory | undefined,
  team: 'A' | 'B',
  balanceMode: BalanceMode,
  rng: () => number
): MechCatalogSummary {
  if (variants.length === 1) return variants[0];
  if (balanceMode === 'random') {
    return variants[Math.floor(rng() * variants.length)];
  }
  if (balanceMode === 'tonnage' || balanceMode === 'weight-class') {
    // Pick among top category-affinity variants with slight randomness
    const scored = variants.map((v) => ({
      v,
      score: scoreVariantForCategory(v, category, team) + (rng() - 0.5) * 20
    }));
    scored.sort((a, b) => b.score - a.score);
    const poolSize = Math.min(3, scored.length);
    return scored[Math.floor(rng() * poolSize)].v;
  }
  return pickBestVariantForTarget(variants, desiredBv, category, team, rng);
}

function pickBestVariantForTarget(
  variants: MechCatalogSummary[],
  desiredBaseBvOrAdjusted: number,
  category: TacticalCategory | undefined,
  team: 'A' | 'B',
  rng: () => number
): MechCatalogSummary {
  if (variants.length === 1) return variants[0];

  const scored = variants.map((v) => {
    const baseline = getFactionBaselinePilotSkills(v.techBase);
    const baselineAdjBv = calculateAdjustedBv2(v.bv2, baseline.gunnery, baseline.piloting);
    const bvDist = Math.abs(baselineAdjBv - desiredBaseBvOrAdjusted);
    const catBonus = scoreVariantForCategory(v, category, team) * 9;
    return {
      v,
      cost: bvDist - catBonus
    };
  });

  scored.sort((a, b) => a.cost - b.cost);
  const poolSize = Math.min(3, scored.length);
  const idx = Math.floor(rng() * poolSize);
  return scored[idx].v;
}

function shuffleArray<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Deterministic fast PRNG (Mulberry32) seeded for reproducible yet diverse candidates */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildCompositionSignature(teamA: InternalSlot[], teamB: InternalSlot[]): string {
  const sigA = teamA
    .map((u) => `${u.token.mini.id}:${u.variant.id}`)
    .sort()
    .join(',');
  const sigB = teamB
    .map((u) => `${u.token.mini.id}:${u.variant.id}`)
    .sort()
    .join(',');
  return sigA <= sigB ? `${sigA}|${sigB}` : `${sigB}|${sigA}`;
}

/**
 * Synthesizes virtual chassis tokens from the full catalog when `config.sourcePool === 'catalog'`.
 */
function buildCatalogVirtualTokens(
  mergedCatalog: MechCatalogSummary[],
  config: MatchmakerConfig,
  yearOpts: YearFilterOptions,
  effectiveTechBases: TechBase[]
): PhysicalToken[] {
  const hasYearWindow =
    (typeof yearOpts.yearMin === 'number' && !Number.isNaN(yearOpts.yearMin)) ||
    (typeof yearOpts.yearMax === 'number' && !Number.isNaN(yearOpts.yearMax));
  const eraSet =
    !hasYearWindow && config.allowedEras.length > 0 ? new Set(config.allowedEras) : null;
  const techSet = effectiveTechBases.length > 0 ? new Set(effectiveTechBases) : null;

  const byChassis = new Map<string, { chassis: string; variants: MechCatalogSummary[] }>();
  for (const entry of mergedCatalog) {
    if (hasYearWindow && !matchesYearFilter(entry.year, yearOpts)) continue;
    if (eraSet && !eraSet.has(entry.era)) continue;
    if (techSet && !techSet.has(entry.techBase)) continue;

    const key = normalizeText(entry.chassis);
    const group = byChassis.get(key);
    if (group) {
      group.variants.push(entry);
    } else {
      byChassis.set(key, { chassis: entry.chassis, variants: [entry] });
    }
  }

  const tokens: PhysicalToken[] = [];
  for (const [key, group] of byChassis.entries()) {
    const virtualMini: PhysicalMiniature = {
      id: `catalog-${key.replace(/[^a-z0-9]+/g, '-')}`,
      chassis: group.chassis,
      quantity: 1,
      allowAnyVariant: true,
      packSource: 'Gesamtkatalog'
    };
    tokens.push({
      tokenId: `${virtualMini.id}#0`,
      mini: virtualMini,
      variants: group.variants
    });
  }

  return tokens;
}

function tokenMaxCategoryAffinity(
  token: PhysicalToken,
  category: TacticalCategory | undefined,
  team?: 'A' | 'B'
): number {
  let best = -Infinity;
  for (const v of token.variants) {
    const sc = scoreVariantForCategory(v, category, team);
    if (sc > best) best = sc;
  }
  return best;
}

/**
 * Picks biased token pool for non-balanced categories so large catalogs or 35-mini hangars
 * reliably surface strong tactical archetypes while keeping diverse matchups across iterations.
 */
function orderTokensForCategory(
  tokens: PhysicalToken[],
  category: TacticalCategory | undefined,
  rng: () => number,
  team?: 'A' | 'B'
): PhysicalToken[] {
  const shuffled = shuffleArray(tokens, rng);
  if (!category || category === 'balanced') {
    return shuffled;
  }
  // Score with random jitter so top candidates lead while preserving diversity
  const withJitter = shuffled.map((t) => ({
    t,
    s: tokenMaxCategoryAffinity(t, category, team) + (rng() - 0.5) * 28
  }));
  withJitter.sort((a, b) => b.s - a.s);
  return withJitter.map((x) => x.t);
}

/**
 * Generates up to `count` balanced, diverse 1v1 Lance/Star matchups using disjoint
 * physical miniatures from the user's hangar (or virtual chassis from the catalog).
 */
export function generateBalancedMatchups(
  hangar: PhysicalMiniature[],
  catalog: MechCatalogSummary[],
  config: MatchmakerConfig,
  customMechs: MechRecord[] = [],
  count = 3
): MatchupResult[] {
  const warnings: string[] = [];
  const category: TacticalCategory = config.category ?? 'balanced';
  const sourcePool = config.sourcePool ?? 'hangar';
  const balanceMode: BalanceMode = config.balanceMode ?? 'bv2';

  const yearOptions: YearFilterOptions = {
    yearMin: config.yearMin,
    yearMax: config.yearMax,
    includeEarlierYears: config.includeEarlierYears
  };

  // In 'is-vs-clan' mode, ensure both Inner Sphere and Clan tech bases are permitted when gathering tokens
  const effectiveTechBases: TechBase[] =
    category === 'is-vs-clan'
      ? ['Inner Sphere', 'Clan']
      : config.allowedTechBases;

  // Merge catalog with custom mechs (avoiding duplicate IDs)
  const catalogById = new Map<string, MechCatalogSummary>();
  for (const item of catalog) {
    catalogById.set(item.id, item);
  }
  for (const cm of customMechs) {
    catalogById.set(cm.id, customMechToSummary(cm));
  }
  const mergedCatalog = Array.from(catalogById.values());

  // Build available tokens from either physical hangar or full catalog
  let allTokens: PhysicalToken[] = [];
  if (sourcePool === 'catalog') {
    allTokens = buildCatalogVirtualTokens(
      mergedCatalog,
      config,
      yearOptions,
      effectiveTechBases
    );
  } else {
    const excludeUnderConstruction = config.excludeUnderConstruction !== false;
    for (const mini of hangar) {
      if (excludeUnderConstruction && mini.underConstruction) continue;
      const qty = Math.max(0, Math.floor(mini.quantity));
      if (qty <= 0) continue;

      const variants = getMatchingVariantsForMini(
        mini,
        mergedCatalog,
        config.allowedEras,
        effectiveTechBases,
        yearOptions
      );
      if (variants.length === 0) {
        continue;
      }

      for (let q = 0; q < qty; q += 1) {
        allTokens.push({
          tokenId: `${mini.id}#${q}`,
          mini,
          variants
        });
      }
    }
  }

  const totalNeeded = config.teamASize + config.teamBSize;
  if (allTokens.length === 0 || totalNeeded <= 0) {
    return [];
  }

  if (allTokens.length < totalNeeded) {
    warnings.push(
      `Nur ${allTokens.length} passende Miniatur(en) für ${totalNeeded} angeforderte Slots verfügbar.`
    );
  }

  // Resolve pinned slots first, consuming physical tokens so they cannot be reused
  const remainingTokens = [...allTokens];
  const baseTeamA: InternalSlot[] = [];
  const baseTeamB: InternalSlot[] = [];

  for (const pin of config.pins) {
    const targetTeam = pin.team === 'A' ? baseTeamA : baseTeamB;
    const maxSize = pin.team === 'A' ? config.teamASize : config.teamBSize;
    if (targetTeam.length >= maxSize) continue;

    // Prefer exact miniatureId match first, then fallback to chassis match (works for both hangar & catalog)
    let idx = remainingTokens.findIndex((t) => t.mini.id === pin.miniatureId);
    if (idx === -1) {
      idx = remainingTokens.findIndex(
        (t) => normalizeText(t.mini.chassis) === normalizeText(pin.chassis)
      );
    }
    if (idx === -1) {
      warnings.push(`Fixierte Miniatur "${pin.chassis}" ist unter den aktuellen Filtern nicht verfügbar.`);
      continue;
    }

    const [token] = remainingTokens.splice(idx, 1);
    let variant = token.variants[0];
    let pinnedVariant = false;

    if (pin.lockedVariantId) {
      const found =
        token.variants.find((v) => v.id === pin.lockedVariantId) ||
        catalogById.get(pin.lockedVariantId);
      if (found) {
        variant = found;
        pinnedVariant = true;
      }
    }

    const factionBaseline = getFactionBaselinePilotSkills(variant.techBase);
    const pinnedPilot = pin.gunnery !== undefined || pin.piloting !== undefined;
    targetTeam.push({
      token,
      variant,
      gunnery: pin.gunnery ?? factionBaseline.gunnery,
      piloting: pin.piloting ?? factionBaseline.piloting,
      pinnedVariant,
      pinnedPilot
    });
  }

  const needA = Math.max(0, config.teamASize - baseTeamA.length);
  const needB = Math.max(0, config.teamBSize - baseTeamB.length);

  // Check IS vs Clan availability when in 'is-vs-clan' mode
  if (category === 'is-vs-clan') {
    const isEligibleCount =
      baseTeamA.length +
      remainingTokens.filter((t) => t.variants.some((v) => v.techBase === 'Inner Sphere')).length;
    const clanEligibleCount =
      baseTeamB.length +
      remainingTokens.filter((t) => t.variants.some((v) => v.techBase === 'Clan')).length;
    if (isEligibleCount < config.teamASize || clanEligibleCount < config.teamBSize) {
      return [];
    }
  }

  // Run randomized heuristic search + local optimization
  const iterations = Math.max(65, Math.min(180, count * 48));
  const candidates: Array<{
    score: number;
    sig: string;
    teamA: InternalSlot[];
    teamB: InternalSlot[];
  }> = [];

  // Mix category & balanceMode hash into seed (32-bit integer) so different modes produce distinct compositions
  const catSeedOffset = Array.from(`${category}:${balanceMode}`).reduce(
    (acc, ch) => (Math.imul(acc, 31) + ch.charCodeAt(0)) | 0,
    7
  );

  for (let iter = 0; iter < iterations; iter += 1) {
    const rng = createRng(
      1337 +
        iter * 7919 +
        config.targetBv2 * 31 +
        (config.targetTonnage ?? 0) * 17 +
        catSeedOffset
    );

    const perUnitTargetA = config.targetBv2 / Math.max(1, config.teamASize);
    const perUnitTargetB = config.targetBv2 / Math.max(1, config.teamBSize);

    const teamA: InternalSlot[] = baseTeamA.map((s) => {
      if (!s.pinnedVariant && s.token.variants.length > 1) {
        const chosen = pickVariantForMode(
          s.token.variants,
          perUnitTargetA,
          category,
          'A',
          balanceMode,
          rng
        );
        const basePilot = getFactionBaselinePilotSkills(chosen.techBase);
        return {
          ...s,
          variant: chosen,
          gunnery: s.pinnedPilot ? s.gunnery : basePilot.gunnery,
          piloting: s.pinnedPilot ? s.piloting : basePilot.piloting
        };
      }
      return { ...s };
    });
    const teamB: InternalSlot[] = baseTeamB.map((s) => {
      if (!s.pinnedVariant && s.token.variants.length > 1) {
        const chosen = pickVariantForMode(
          s.token.variants,
          perUnitTargetB,
          category,
          'B',
          balanceMode,
          rng
        );
        const basePilot = getFactionBaselinePilotSkills(chosen.techBase);
        return {
          ...s,
          variant: chosen,
          gunnery: s.pinnedPilot ? s.gunnery : basePilot.gunnery,
          piloting: s.pinnedPilot ? s.piloting : basePilot.piloting
        };
      }
      return { ...s };
    });

    if (category === 'is-vs-clan') {
      // Strictly assign Inner Sphere tokens to Team A and Clan tokens to Team B
      const usedTokenIds = new Set<string>();
      const orderedForA = orderTokensForCategory(
        remainingTokens.filter((t) => t.variants.some((v) => v.techBase === 'Inner Sphere')),
        category,
        rng,
        'A'
      );

      for (const tok of orderedForA) {
        if (teamA.length >= config.teamASize) break;
        const isVariants = tok.variants.filter((v) => v.techBase === 'Inner Sphere');
        if (isVariants.length === 0) continue;
        usedTokenIds.add(tok.tokenId);
        const chosen = pickVariantForMode(
          isVariants,
          perUnitTargetA,
          category,
          'A',
          balanceMode,
          rng
        );
        const basePilot = getFactionBaselinePilotSkills(chosen.techBase);
        teamA.push({
          token: { ...tok, variants: isVariants },
          variant: chosen,
          gunnery: basePilot.gunnery,
          piloting: basePilot.piloting,
          pinnedVariant: false,
          pinnedPilot: false
        });
      }

      const orderedForB = orderTokensForCategory(
        remainingTokens.filter(
          (t) => !usedTokenIds.has(t.tokenId) && t.variants.some((v) => v.techBase === 'Clan')
        ),
        category,
        rng,
        'B'
      );

      for (const tok of orderedForB) {
        if (teamB.length >= config.teamBSize) break;
        const clanVariants = tok.variants.filter((v) => v.techBase === 'Clan');
        if (clanVariants.length === 0) continue;
        usedTokenIds.add(tok.tokenId);
        const chosen = pickVariantForMode(
          clanVariants,
          perUnitTargetB,
          category,
          'B',
          balanceMode,
          rng
        );
        const basePilot = getFactionBaselinePilotSkills(chosen.techBase);
        teamB.push({
          token: { ...tok, variants: clanVariants },
          variant: chosen,
          gunnery: basePilot.gunnery,
          piloting: basePilot.piloting,
          pinnedVariant: false,
          pinnedPilot: false
        });
      }

      if (teamA.length < config.teamASize || teamB.length < config.teamBSize) {
        continue;
      }
    } else if (balanceMode === 'weight-class') {
      // Mirror exact Light / Medium / Heavy / Assault counts across Team A and Team B
      const pool = orderTokensForCategory(remainingTokens, category, rng);
      const takeByClass = (wc: WeightClass): PhysicalToken | null => {
        const idx = pool.findIndex((t) => t.variants[0]?.weightClass === wc);
        if (idx === -1) return null;
        return pool.splice(idx, 1)[0];
      };
      const pushTok = (target: InternalSlot[], teamKey: 'A' | 'B', tok: PhysicalToken) => {
        const chosen = pickVariantForMode(
          tok.variants,
          teamKey === 'A' ? perUnitTargetA : perUnitTargetB,
          category,
          teamKey,
          balanceMode,
          rng
        );
        const basePilot = getFactionBaselinePilotSkills(chosen.techBase);
        target.push({
          token: tok,
          variant: chosen,
          gunnery: basePilot.gunnery,
          piloting: basePilot.piloting,
          pinnedVariant: false,
          pinnedPilot: false
        });
      };

      // 1. Mirror any pre-pinned weight classes onto the opposite team first
      const pinCountsA: Record<WeightClass, number> = { Light: 0, Medium: 0, Heavy: 0, Assault: 0 };
      const pinCountsB: Record<WeightClass, number> = { Light: 0, Medium: 0, Heavy: 0, Assault: 0 };
      for (const s of teamA) pinCountsA[s.variant.weightClass] += 1;
      for (const s of teamB) pinCountsB[s.variant.weightClass] += 1;

      for (const wc of shuffleArray(ALL_WEIGHT_CLASSES, rng)) {
        while (pinCountsA[wc] > pinCountsB[wc] && teamB.length < config.teamBSize) {
          const tok = takeByClass(wc);
          if (!tok) break;
          pushTok(teamB, 'B', tok);
          pinCountsB[wc] += 1;
        }
        while (pinCountsB[wc] > pinCountsA[wc] && teamA.length < config.teamASize) {
          const tok = takeByClass(wc);
          if (!tok) break;
          pushTok(teamA, 'A', tok);
          pinCountsA[wc] += 1;
        }
      }

      // 2. Pair remaining open slots with matching weight classes
      while (teamA.length < config.teamASize && teamB.length < config.teamBSize && pool.length >= 2) {
        const availableClasses = ALL_WEIGHT_CLASSES.filter(
          (wc) => pool.filter((t) => t.variants[0]?.weightClass === wc).length >= 2
        );
        if (availableClasses.length === 0) break;
        const chosenWc = availableClasses[Math.floor(rng() * availableClasses.length)];
        const tokA = takeByClass(chosenWc);
        const tokB = takeByClass(chosenWc);
        if (tokA) pushTok(teamA, 'A', tokA);
        if (tokB) pushTok(teamB, 'B', tokB);
      }

      // 3. Fill any leftover slots if asymmetric or no exact pairs left
      while (teamA.length < config.teamASize && pool.length > 0) {
        pushTok(teamA, 'A', pool.shift()!);
      }
      while (teamB.length < config.teamBSize && pool.length > 0) {
        pushTok(teamB, 'B', pool.shift()!);
      }
    } else if (balanceMode === 'tonnage') {
      // Greedily pick tokens that balance total tonnage (and hit targetTonnage if set)
      const pool = orderTokensForCategory(remainingTokens, category, rng);
      const targetTon = config.targetTonnage && config.targetTonnage > 0 ? config.targetTonnage : 0;

      const pickClosestTon = (desiredTon: number): PhysicalToken | null => {
        if (pool.length === 0) return null;
        // Look at a random/top window to preserve diversity across iterations
        let bestIdx = 0;
        let bestDist = Infinity;
        const limit = Math.min(pool.length, 24);
        for (let i = 0; i < limit; i += 1) {
          const tTon = pool[i].variants[0]?.tonnage ?? 50;
          const dist = Math.abs(tTon - desiredTon) + rng() * 6;
          if (dist < bestDist) {
            bestDist = dist;
            bestIdx = i;
          }
        }
        return pool.splice(bestIdx, 1)[0];
      };

      const pushTok = (target: InternalSlot[], teamKey: 'A' | 'B', tok: PhysicalToken) => {
        const chosen = pickVariantForMode(
          tok.variants,
          teamKey === 'A' ? perUnitTargetA : perUnitTargetB,
          category,
          teamKey,
          balanceMode,
          rng
        );
        const basePilot = getFactionBaselinePilotSkills(chosen.techBase);
        target.push({
          token: tok,
          variant: chosen,
          gunnery: basePilot.gunnery,
          piloting: basePilot.piloting,
          pinnedVariant: false,
          pinnedPilot: false
        });
      };

      while (
        (teamA.length < config.teamASize || teamB.length < config.teamBSize) &&
        pool.length > 0
      ) {
        const tonA = teamA.reduce((s, u) => s + u.variant.tonnage, 0);
        const tonB = teamB.reduce((s, u) => s + u.variant.tonnage, 0);
        const remA = config.teamASize - teamA.length;
        const remB = config.teamBSize - teamB.length;

        // Add to whichever team has fewer units or lower tonnage
        const pickForA = remA > 0 && (remB === 0 || (teamA.length <= teamB.length && (remA >= remB || tonA <= tonB)));
        if (pickForA) {
          const desired =
            targetTon > 0
              ? (targetTon - tonA) / remA
              : remB === 0
              ? (tonB - tonA) / remA
              : pool[0].variants[0]?.tonnage ?? 55;
          const tok = targetTon > 0 || remB === 0 ? pickClosestTon(desired) : pool.shift()!;
          if (tok) pushTok(teamA, 'A', tok);
        } else if (remB > 0) {
          const desired =
            targetTon > 0
              ? (targetTon - tonB) / remB
              : (tonA - tonB) / remB;
          const tok = pickClosestTon(desired);
          if (tok) pushTok(teamB, 'B', tok);
        }
      }
    } else {
      const ordered = orderTokensForCategory(remainingTokens, category, rng);
      // Interleave picks A, B, A, B so high-affinity tokens split evenly across both teams
      let cursor = 0;
      let addedA = 0;
      let addedB = 0;
      while ((addedA < needA || addedB < needB) && cursor < ordered.length) {
        if (addedA < needA && cursor < ordered.length) {
          const tok = ordered[cursor++];
          const chosen = pickVariantForMode(
            tok.variants,
            perUnitTargetA,
            category,
            'A',
            balanceMode,
            rng
          );
          const basePilot = getFactionBaselinePilotSkills(chosen.techBase);
          teamA.push({
            token: tok,
            variant: chosen,
            gunnery: basePilot.gunnery,
            piloting: basePilot.piloting,
            pinnedVariant: false,
            pinnedPilot: false
          });
          addedA += 1;
        }
        if (addedB < needB && cursor < ordered.length) {
          const tok = ordered[cursor++];
          const chosen = pickVariantForMode(
            tok.variants,
            perUnitTargetB,
            category,
            'B',
            balanceMode,
            rng
          );
          const basePilot = getFactionBaselinePilotSkills(chosen.techBase);
          teamB.push({
            token: tok,
            variant: chosen,
            gunnery: basePilot.gunnery,
            piloting: basePilot.piloting,
            pinnedVariant: false,
            pinnedPilot: false
          });
          addedB += 1;
        }
      }
    }

    // Local hill-climbing: skip for 'random' mode
    let bestScore = evaluateCandidate(teamA, teamB, config);
    if (balanceMode !== 'random') {
      const allSlots = [...teamA, ...teamB];

      for (let pass = 0; pass < 3; pass += 1) {
        let improved = false;

        // 1. Variant swaps (updating pilot skills to new variant's faction baseline if unpinned & untuned)
        for (const slot of allSlots) {
          if (slot.pinnedVariant || slot.token.variants.length <= 1) continue;
          const originalVariant = slot.variant;
          const origG = slot.gunnery;
          const origP = slot.piloting;
          let bestVar = originalVariant;
          let bestG = origG;
          let bestP = origP;

          for (const candidateVar of slot.token.variants) {
            slot.variant = candidateVar;
            if (!slot.pinnedPilot) {
              const base = getFactionBaselinePilotSkills(candidateVar.techBase);
              slot.gunnery = base.gunnery;
              slot.piloting = base.piloting;
            }
            const sc = evaluateCandidate(teamA, teamB, config);
            if (sc < bestScore) {
              bestScore = sc;
              bestVar = candidateVar;
              bestG = slot.gunnery;
              bestP = slot.piloting;
              improved = true;
            }
          }
          slot.variant = bestVar;
          slot.gunnery = bestG;
          slot.piloting = bestP;
        }

        // 2. Pilot skill fine-tuning around each unit's faction baseline (only relevant in BV2 mode)
        if (balanceMode === 'bv2' && config.allowPilotSkillAdjustment) {
          for (const slot of allSlots) {
            if (slot.pinnedPilot) continue;
            const origG = slot.gunnery;
            const origP = slot.piloting;
            let bestG = origG;
            let bestP = origP;

            const skillCandidates = getPilotSkillCandidatesForTech(slot.variant.techBase);
            for (const skill of skillCandidates) {
              slot.gunnery = skill.gunnery;
              slot.piloting = skill.piloting;
              const sc = evaluateCandidate(teamA, teamB, config);
              if (sc < bestScore) {
                bestScore = sc;
                bestG = skill.gunnery;
                bestP = skill.piloting;
                improved = true;
              }
            }
            slot.gunnery = bestG;
            slot.piloting = bestP;
          }
        }

        if (!improved) break;
      }
    }

    const sig = buildCompositionSignature(teamA, teamB);
    candidates.push({ score: bestScore, sig, teamA, teamB });
  }

  candidates.sort((a, b) => a.score - b.score);

  const selected: MatchupResult[] = [];
  const usedSigs = new Set<string>();

  for (const cand of candidates) {
    if (selected.length >= count) break;
    if (usedSigs.has(cand.sig)) continue;
    usedSigs.add(cand.sig);

    const matchedA = cand.teamA.map(slotToMatchedUnit);
    const matchedB = cand.teamB.map(slotToMatchedUnit);
    const totals = recalculateMatchup(matchedA, matchedB);

    const resultWarnings = [...warnings];
    if (balanceMode === 'bv2' && totals.bvDiffPercent > config.tolerancePercent) {
      resultWarnings.push(
        `BV2-Differenz (${totals.bvDiffPercent}%) überschreitet ${config.tolerancePercent}% Toleranz.`
      );
    }

    selected.push({
      id: `matchup-${selected.length + 1}`,
      ...totals,
      warnings: resultWarnings,
      category,
      balanceMode
    });
  }

  return selected;
}
