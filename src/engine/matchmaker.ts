import {
  ALL_ARMOR_ZONES,
  type EraTag,
  type MechCatalogSummary,
  type MechRecord,
  type TechBase,
  type WeightClass
} from '../types/mech';
import type {
  MatchedUnit,
  MatchmakerConfig,
  MatchupResult,
  PhysicalMiniature
} from '../types/hangar';
import { calculateAdjustedBv2 } from './bv2';

const WEIGHT_CLASS_RANK: Record<WeightClass, number> = {
  Light: 1,
  Medium: 2,
  Heavy: 3,
  Assault: 4
};

const PILOT_SKILL_CANDIDATES: ReadonlyArray<{ gunnery: number; piloting: number }> = [
  { gunnery: 4, piloting: 5 },
  { gunnery: 4, piloting: 4 },
  { gunnery: 3, piloting: 5 },
  { gunnery: 3, piloting: 4 },
  { gunnery: 5, piloting: 5 }
];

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
 * Finds all catalog variants that a physical miniature is allowed to represent.
 */
export function getMatchingVariantsForMini(
  mini: PhysicalMiniature,
  catalog: MechCatalogSummary[],
  allowedEras: EraTag[],
  allowedTechBases: TechBase[]
): MechCatalogSummary[] {
  const targetChassis = normalizeText(mini.chassis);
  const targetModel = mini.exactModel ? normalizeText(mini.exactModel) : null;
  const eraSet = allowedEras.length > 0 ? new Set(allowedEras) : null;
  const techSet = allowedTechBases.length > 0 ? new Set(allowedTechBases) : null;

  return catalog.filter((entry) => {
    if (normalizeText(entry.chassis) !== targetChassis) return false;
    if (!mini.allowAnyVariant && targetModel && normalizeText(entry.model) !== targetModel) {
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
    availableVariantIds: slot.token.variants.map((v) => v.id)
  };
}

function evaluateCandidate(
  teamA: InternalSlot[],
  teamB: InternalSlot[],
  config: MatchmakerConfig
): number {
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

  // Weight class balance penalty
  if (config.balanceWeightClasses) {
    const avgRankA =
      teamA.length > 0
        ? teamA.reduce((s, u) => s + WEIGHT_CLASS_RANK[u.variant.weightClass], 0) / teamA.length
        : 0;
    const avgRankB =
      teamB.length > 0
        ? teamB.reduce((s, u) => s + WEIGHT_CLASS_RANK[u.variant.weightClass], 0) / teamB.length
        : 0;
    const tonA = teamA.reduce((s, u) => s + u.variant.tonnage, 0);
    const tonB = teamB.reduce((s, u) => s + u.variant.tonnage, 0);
    score += Math.abs(avgRankA - avgRankB) * 200 + Math.abs(tonA - tonB) * 3;
  }

  // Slight preference for standard 4/5 pilots when scores are otherwise tied
  const nonStandardPilots = [...teamA, ...teamB].filter(
    (u) => !u.pinnedPilot && (u.gunnery !== 4 || u.piloting !== 5)
  ).length;
  score += nonStandardPilots * 12;

  return score;
}

function pickClosestVariant(
  variants: MechCatalogSummary[],
  desiredBv: number,
  rng: () => number
): MechCatalogSummary {
  if (variants.length === 1) return variants[0];
  const sorted = [...variants].sort(
    (a, b) => Math.abs(a.bv2 - desiredBv) - Math.abs(b.bv2 - desiredBv)
  );
  // Pick among top 3 closest variants with slight randomness for diversity
  const poolSize = Math.min(3, sorted.length);
  const idx = Math.floor(rng() * poolSize);
  return sorted[idx];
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
 * Generates up to `count` balanced, diverse 1v1 Lance/Star matchups using disjoint
 * physical miniatures from the user's hangar.
 */
export function generateBalancedMatchups(
  hangar: PhysicalMiniature[],
  catalog: MechCatalogSummary[],
  config: MatchmakerConfig,
  customMechs: MechRecord[] = [],
  count = 3
): MatchupResult[] {
  const warnings: string[] = [];

  // Merge catalog with custom mechs (avoiding duplicate IDs)
  const catalogById = new Map<string, MechCatalogSummary>();
  for (const item of catalog) {
    catalogById.set(item.id, item);
  }
  for (const cm of customMechs) {
    catalogById.set(cm.id, customMechToSummary(cm));
  }
  const mergedCatalog = Array.from(catalogById.values());

  // Expand physical hangar into individual physical miniature tokens
  const allTokens: PhysicalToken[] = [];
  for (const mini of hangar) {
    const qty = Math.max(0, Math.floor(mini.quantity));
    if (qty <= 0) continue;

    const variants = getMatchingVariantsForMini(
      mini,
      mergedCatalog,
      config.allowedEras,
      config.allowedTechBases
    );
    if (variants.length === 0) {
      warnings.push(
        `No matching variants found for "${mini.chassis}" under current era/tech filters.`
      );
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

  const totalNeeded = config.teamASize + config.teamBSize;
  if (allTokens.length === 0 || totalNeeded <= 0) {
    return [];
  }

  if (allTokens.length < totalNeeded) {
    warnings.push(
      `Only ${allTokens.length} eligible physical miniature(s) available for ${totalNeeded} requested slots.`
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

    const idx = remainingTokens.findIndex(
      (t) =>
        t.mini.id === pin.miniatureId ||
        normalizeText(t.mini.chassis) === normalizeText(pin.chassis)
    );
    if (idx === -1) {
      warnings.push(`Pinned miniature "${pin.chassis}" is not available in hangar.`);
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

    const pinnedPilot = pin.gunnery !== undefined || pin.piloting !== undefined;
    targetTeam.push({
      token,
      variant,
      gunnery: pin.gunnery ?? 4,
      piloting: pin.piloting ?? 5,
      pinnedVariant,
      pinnedPilot
    });
  }

  const needA = Math.max(0, config.teamASize - baseTeamA.length);
  const needB = Math.max(0, config.teamBSize - baseTeamB.length);

  // Run randomized heuristic search + local optimization
  const iterations = Math.max(60, Math.min(180, count * 45));
  const candidates: Array<{
    score: number;
    sig: string;
    teamA: InternalSlot[];
    teamB: InternalSlot[];
  }> = [];

  for (let iter = 0; iter < iterations; iter += 1) {
    const rng = createRng(1337 + iter * 7919 + config.targetBv2 * 31);
    const shuffled = shuffleArray(remainingTokens, rng);

    const teamA: InternalSlot[] = baseTeamA.map((s) => ({ ...s }));
    const teamB: InternalSlot[] = baseTeamB.map((s) => ({ ...s }));

    const perUnitTargetA = config.targetBv2 / Math.max(1, config.teamASize);
    const perUnitTargetB = config.targetBv2 / Math.max(1, config.teamBSize);

    let cursor = 0;
    for (let a = 0; a < needA && cursor < shuffled.length; a += 1) {
      const tok = shuffled[cursor++];
      teamA.push({
        token: tok,
        variant: pickClosestVariant(tok.variants, perUnitTargetA, rng),
        gunnery: 4,
        piloting: 5,
        pinnedVariant: false,
        pinnedPilot: false
      });
    }
    for (let b = 0; b < needB && cursor < shuffled.length; b += 1) {
      const tok = shuffled[cursor++];
      teamB.push({
        token: tok,
        variant: pickClosestVariant(tok.variants, perUnitTargetB, rng),
        gunnery: 4,
        piloting: 5,
        pinnedVariant: false,
        pinnedPilot: false
      });
    }

    // Local hill-climbing: try variant swaps and optional pilot skill tweaks
    let bestScore = evaluateCandidate(teamA, teamB, config);
    const allSlots = [...teamA, ...teamB];

    for (let pass = 0; pass < 3; pass += 1) {
      let improved = false;

      // 1. Variant swaps
      for (const slot of allSlots) {
        if (slot.pinnedVariant || slot.token.variants.length <= 1) continue;
        const originalVariant = slot.variant;
        let bestVar = originalVariant;

        for (const candidateVar of slot.token.variants) {
          slot.variant = candidateVar;
          const sc = evaluateCandidate(teamA, teamB, config);
          if (sc < bestScore) {
            bestScore = sc;
            bestVar = candidateVar;
            improved = true;
          }
        }
        slot.variant = bestVar;
      }

      // 2. Pilot skill fine-tuning (if enabled)
      if (config.allowPilotSkillAdjustment) {
        for (const slot of allSlots) {
          if (slot.pinnedPilot) continue;
          const origG = slot.gunnery;
          const origP = slot.piloting;
          let bestG = origG;
          let bestP = origP;

          for (const skill of PILOT_SKILL_CANDIDATES) {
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
    if (totals.bvDiffPercent > config.tolerancePercent) {
      resultWarnings.push(
        `BV2 difference (${totals.bvDiffPercent}%) exceeds ${config.tolerancePercent}% tolerance.`
      );
    }

    selected.push({
      id: `matchup-${selected.length + 1}`,
      ...totals,
      warnings: resultWarnings
    });
  }

  return selected;
}
