import type { TechBase } from './mech';
import type { TacticalCategory } from './hangar';

export interface TemplateUnitEntry {
  mechId: string;
  chassis: string;
  fullName: string;
  tonnage: number;
  techBase: TechBase;
  baseBv2: number;
  gunnery: number;
  piloting: number;
  adjustedBv2: number;
  pilotName?: string;
}

export type ForceTemplateKind = 'force' | 'matchup';

export interface ForceTemplate {
  id: string;
  name: string;
  kind: ForceTemplateKind;
  category: TacticalCategory;
  notes?: string;
  /** For kind === 'force': units live in teamA; for kind === 'matchup': teamA vs teamB */
  teamAName: string;
  teamBName?: string;
  teamA: TemplateUnitEntry[];
  teamB: TemplateUnitEntry[];
  totalBvA: number;
  totalBvB: number;
  createdAt: number;
  updatedAt: number;
}
