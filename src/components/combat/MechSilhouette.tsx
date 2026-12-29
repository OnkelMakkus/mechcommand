import { useI18n } from '../../i18n/I18nContext';
import React from 'react';
import { RotateCcw, Shield, Skull } from 'lucide-react';
import type { ArmorZone, HitLocation } from '../../types/mech';
import type { CombatMechState } from '../../types/combat';
import {
  getArmorHealthColor,
  getZoneLabel,
  getShortZoneLabel,
  isQuadConfig,
  isRearZone
} from './combatLabels';

export interface MechSilhouetteProps {
  mechState: CombatMechState;
  selectedZone: ArmorZone;
  onSelectZone: (zone: ArmorZone) => void;
  rearView: boolean;
  onToggleRearView: (rear: boolean) => void;
}

interface ZoneGeometry {
  location: HitLocation;
  frontZone: ArmorZone;
  rearZone: ArmorZone;
  path: string;
  labelX: number;
  labelY: number;
  badgeX: number;
  badgeY: number;
}

const BIPED_ZONES: ZoneGeometry[] = [
  {
    location: 'HD',
    frontZone: 'HD',
    rearZone: 'HD',
    path: 'M 146 14 L 214 14 L 222 32 L 214 68 L 146 68 L 138 32 Z',
    labelX: 180,
    labelY: 33,
    badgeX: 215,
    badgeY: 20
  },
  {
    location: 'CT',
    frontZone: 'CT',
    rearZone: 'CTR',
    path: 'M 136 74 L 224 74 L 228 194 L 204 224 L 156 224 L 132 194 Z',
    labelX: 180,
    labelY: 126,
    badgeX: 220,
    badgeY: 84
  },
  {
    location: 'LT',
    frontZone: 'LT',
    rearZone: 'LTR',
    path: 'M 72 78 L 130 74 L 128 194 L 92 204 L 70 166 Z',
    labelX: 100,
    labelY: 126,
    badgeX: 78,
    badgeY: 88
  },
  {
    location: 'RT',
    frontZone: 'RT',
    rearZone: 'RTR',
    path: 'M 230 74 L 288 78 L 290 166 L 268 204 L 232 194 Z',
    labelX: 260,
    labelY: 126,
    badgeX: 282,
    badgeY: 88
  },
  {
    location: 'LA',
    frontZone: 'LA',
    rearZone: 'LA',
    path: 'M 14 96 L 64 86 L 66 232 L 46 254 L 12 246 L 8 152 Z',
    labelX: 38,
    labelY: 162,
    badgeX: 22,
    badgeY: 104
  },
  {
    location: 'RA',
    frontZone: 'RA',
    rearZone: 'RA',
    path: 'M 296 86 L 346 96 L 352 152 L 348 246 L 314 254 L 294 232 Z',
    labelX: 322,
    labelY: 162,
    badgeX: 338,
    badgeY: 104
  },
  {
    location: 'LL',
    frontZone: 'LL',
    rearZone: 'LL',
    path: 'M 94 214 L 152 228 L 154 374 L 136 390 L 82 390 L 76 352 L 86 270 Z',
    labelX: 118,
    labelY: 300,
    badgeX: 96,
    badgeY: 230
  },
  {
    location: 'RL',
    frontZone: 'RL',
    rearZone: 'RL',
    path: 'M 208 228 L 266 214 L 274 270 L 284 352 L 278 390 L 224 390 L 206 374 Z',
    labelX: 242,
    labelY: 300,
    badgeX: 264,
    badgeY: 230
  }
];

const QUAD_ZONES: ZoneGeometry[] = [
  {
    location: 'HD',
    frontZone: 'HD',
    rearZone: 'HD',
    path: 'M 146 14 L 214 14 L 222 32 L 214 68 L 146 68 L 138 32 Z',
    labelX: 180,
    labelY: 33,
    badgeX: 215,
    badgeY: 20
  },
  {
    location: 'CT',
    frontZone: 'CT',
    rearZone: 'CTR',
    path: 'M 136 74 L 224 74 L 228 194 L 204 220 L 156 220 L 132 194 Z',
    labelX: 180,
    labelY: 126,
    badgeX: 220,
    badgeY: 84
  },
  {
    location: 'LT',
    frontZone: 'LT',
    rearZone: 'LTR',
    path: 'M 72 78 L 130 74 L 128 194 L 92 204 L 70 166 Z',
    labelX: 100,
    labelY: 126,
    badgeX: 78,
    badgeY: 88
  },
  {
    location: 'RT',
    frontZone: 'RT',
    rearZone: 'RTR',
    path: 'M 230 74 L 288 78 L 290 166 L 268 204 L 232 194 Z',
    labelX: 260,
    labelY: 126,
    badgeX: 282,
    badgeY: 88
  },
  // Front legs (LA / RA)
  {
    location: 'LA',
    frontZone: 'LA',
    rearZone: 'LA',
    path: 'M 12 106 L 64 96 L 68 270 L 48 286 L 14 286 L 8 242 Z',
    labelX: 38,
    labelY: 184,
    badgeX: 22,
    badgeY: 112
  },
  {
    location: 'RA',
    frontZone: 'RA',
    rearZone: 'RA',
    path: 'M 296 96 L 348 106 L 352 242 L 346 286 L 312 286 L 292 270 Z',
    labelX: 322,
    labelY: 184,
    badgeX: 338,
    badgeY: 112
  },
  // Rear legs (LL / RL)
  {
    location: 'LL',
    frontZone: 'LL',
    rearZone: 'LL',
    path: 'M 88 216 L 152 226 L 154 374 L 136 390 L 82 390 L 76 352 Z',
    labelX: 116,
    labelY: 302,
    badgeX: 96,
    badgeY: 230
  },
  {
    location: 'RL',
    frontZone: 'RL',
    rearZone: 'RL',
    path: 'M 208 226 L 272 216 L 284 352 L 278 390 L 224 390 L 206 374 Z',
    labelX: 244,
    labelY: 302,
    badgeX: 264,
    badgeY: 230
  }
];

export const MechSilhouette: React.FC<MechSilhouetteProps> = ({
  mechState,
  selectedZone,
  onSelectZone,
  rearView,
  onToggleRearView
}) => {
  const { tr, lang } = useI18n();
  const isQuad = isQuadConfig(mechState.mech.config);
  const zones = isQuad ? QUAD_ZONES : BIPED_ZONES;

  const handleRearToggle = (nextRear: boolean) => {
    onToggleRearView(nextRear);
    // Automatically flip torso selection between Front and Rear when toggling view
    if (nextRear) {
      if (selectedZone === 'CT') onSelectZone('CTR');
      else if (selectedZone === 'LT') onSelectZone('LTR');
      else if (selectedZone === 'RT') onSelectZone('RTR');
    } else {
      if (selectedZone === 'CTR') onSelectZone('CT');
      else if (selectedZone === 'LTR') onSelectZone('LT');
      else if (selectedZone === 'RTR') onSelectZone('RT');
    }
  };

  return (
    <div className="rounded-xl border border-cockpit-border bg-cockpit-panel p-3 shadow-lg">
      {/* Top Front / Rear Segmented Toggle */}
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300">
          <Shield className="h-4 w-4 text-cockpit-amber" />
          <span className="font-bt tracking-widest">
            {isQuad
              ? tr('Quad Armor', 'Quad-Panzerung')
              : tr('Armor Diagram', 'Panzerungs-Diagramm')}
          </span>
        </div>

        <div
          className="inline-flex rounded-lg border border-cockpit-border bg-cockpit-bg p-0.5"
          role="group"
          aria-label={tr('Switch view', 'Ansicht wechseln')}
        >
          <button
            type="button"
            onClick={() => handleRearToggle(false)}
            className={`min-h-[44px] rounded-md px-3.5 text-sm font-bold transition-all ${
              !rearView
                ? 'bg-cockpit-amber text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            {tr('Front', 'Front')}
          </button>
          <button
            type="button"
            onClick={() => handleRearToggle(true)}
            className={`flex min-h-[44px] items-center gap-1.5 rounded-md px-3.5 text-sm font-bold transition-all ${
              rearView
                ? 'bg-gradient-to-r from-cyan-400 to-purple-500 text-slate-950 shadow-sm'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{tr('Rear', 'Rückseite')}</span>
          </button>
        </div>
      </div>

      {rearView && (
        <div className="mb-2 flex items-center justify-center gap-2 rounded-lg border border-cyan-500/40 bg-cyan-950/40 px-3 py-1.5 text-xs font-semibold text-cyan-200">
          <span>{tr('REAR VIEW ACTIVE — torsos show rear armor (CTR / LTR / RTR)', 'RÜCKANSICHT AKTIV — Torsi zeigen Heckpanzerung (CTR / LTR / RTR)')}</span>
        </div>
      )}

      {/* Main BattleMech SVG */}
      <div className="relative mx-auto w-full max-w-[360px] select-none">
        <svg
          viewBox="0 0 360 404"
          className="h-auto w-full touch-manipulation"
          role="img"
          aria-label={`${mechState.mech.fullName} ${tr('hit locations', 'Trefferzonen')}`}
        >
          <defs>
            <pattern
              id="destroyed-stripes"
              width="10"
              height="10"
              patternTransform="rotate(45 0 0)"
              patternUnits="userSpaceOnUse"
            >
              <rect width="10" height="10" fill="#0f172a" />
              <line x1="0" y1="0" x2="0" y2="10" stroke="#450a0a" strokeWidth="5" />
            </pattern>
            <filter id="glow-amber" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id="glow-cyan" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* 80s targeting vector grid */}
          <defs>
            <pattern id="bt-grid" width="20" height="20" patternUnits="userSpaceOnUse">
              <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#22c55e" strokeWidth="0.5" opacity="0.18" />
            </pattern>
          </defs>
          <rect x="0" y="0" width="360" height="404" fill="url(#bt-grid)" pointerEvents="none" />
          <g stroke="#4ade80" strokeWidth="1.5" opacity="0.5" fill="none" pointerEvents="none">
            <path d="M 2 14 L 2 2 L 14 2" />
            <path d="M 346 2 L 358 2 L 358 14" />
            <path d="M 2 390 L 2 402 L 14 402" />
            <path d="M 346 402 L 358 402 L 358 390" />
            <path d="M 172 202 L 188 202 M 180 194 L 180 210" />
          </g>

          {/* Subtle cockpit grid lines */}
          <g stroke="#1e293b" strokeWidth="1" opacity="0.5">
            <line x1="180" y1="6" x2="180" y2="398" strokeDasharray="4 4" />
            <line x1="10" y1="202" x2="350" y2="202" strokeDasharray="4 4" />
          </g>

          {/* Structural connectors */}
          <g stroke="#334155" strokeWidth="4" strokeLinecap="round">
            <line x1="180" y1="68" x2="180" y2="75" />
            <line x1="64" y1="126" x2="72" y2="126" />
            <line x1="288" y1="126" x2="296" y2="126" />
            <line x1="138" y1="205" x2="125" y2="222" />
            <line x1="222" y1="205" x2="235" y2="222" />
          </g>

          {zones.map((z) => {
            const activeZone = rearView ? z.rearZone : z.frontZone;
            const rearHighlight = isRearZone(activeZone);
            const loc = z.location;
            const isSelected = selectedZone === activeZone;
            const isDestroyed = Boolean(mechState.destroyedLocations[loc]);

            const armorCur = mechState.armor[activeZone] ?? 0;
            const armorMax = mechState.mech.armor[activeZone] ?? 0;
            const isCur = mechState.structure[loc] ?? 0;
            const isMax = mechState.mech.structure[loc] ?? 0;

            const pendingArmor = mechState.pendingArmorDamage[activeZone] ?? 0;
            const pendingIS = mechState.pendingStructureDamage[loc] ?? 0;
            const pendingTotal = pendingArmor + pendingIS;
            const isDamagedThisTurn = pendingTotal > 0;

            const colors = getArmorHealthColor(armorCur, armorMax, isDestroyed);
            const shortLabel = getShortZoneLabel(activeZone, isQuad);

            const strokeColor = isSelected
              ? rearHighlight
                ? '#38bdf8'
                : '#f59e0b'
              : isDamagedThisTurn
                ? '#fbbf24'
                : rearHighlight && !isDestroyed
                  ? '#a855f7'
                  : colors.stroke;

            const strokeWidth = isSelected ? 4 : isDamagedThisTurn ? 3 : 2;
            const filterAttr = isSelected
              ? rearHighlight
                ? 'url(#glow-cyan)'
                : 'url(#glow-amber)'
              : undefined;

            return (
              <g
                key={loc}
                role="button"
                tabIndex={0}
                aria-label={tr(`${getZoneLabel(activeZone, lang, isQuad)}: armor ${armorCur} of ${armorMax}, structure ${isCur} of ${isMax}`, `${getZoneLabel(activeZone, lang, isQuad)}: Panzerung ${armorCur} von ${armorMax}, Struktur ${isCur} von ${isMax}`)}
                onClick={() => onSelectZone(activeZone)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectZone(activeZone);
                  }
                }}
                className="cursor-pointer outline-none focus:outline-none"
              >
                {/* Main hit zone polygon */}
                <path
                  d={z.path}
                  fill={colors.fill}
                  stroke={strokeColor}
                  strokeWidth={strokeWidth}
                  strokeLinejoin="round"
                  filter={filterAttr}
                  className={isDamagedThisTurn && !isDestroyed ? 'animate-pulse' : ''}
                />

                {/* Subtle rear cyan/purple overlay tint for rear torso zones */}
                {rearHighlight && !isDestroyed && (
                  <path
                    d={z.path}
                    fill="#38bdf8"
                    fillOpacity="0.12"
                    pointerEvents="none"
                  />
                )}

                {/* Zone Code */}
                <text
                  x={z.labelX}
                  y={z.labelY}
                  textAnchor="middle"
                  className="pointer-events-none select-none font-bt"
                  fill={rearHighlight ? '#67e8f9' : '#f8fafc'}
                  fontSize={loc === 'HD' ? '13' : '15'}
                >
                  {shortLabel}
                </text>

                {isDestroyed ? (
                  <text
                    x={z.labelX}
                    y={z.labelY + 19}
                    textAnchor="middle"
                    className="pointer-events-none select-none font-extrabold"
                    fill="#f87171"
                    fontSize="11"
                  >
                    {tr('DESTROYED', 'ZERSTÖRT')}
                  </text>
                ) : (
                  <>
                    {/* Armor readout */}
                    <text
                      x={z.labelX}
                      y={z.labelY + (loc === 'HD' ? 14 : 18)}
                      textAnchor="middle"
                      className="pointer-events-none select-none font-mono font-bold"
                      fill={armorCur === 0 ? '#fca5a5' : '#ffffff'}
                      fontSize={loc === 'HD' ? '11' : '12'}
                    >
                      A:{armorCur}/{armorMax}
                    </text>

                    {/* Internal Structure readout */}
                    <text
                      x={z.labelX}
                      y={z.labelY + (loc === 'HD' ? 27 : 34)}
                      textAnchor="middle"
                      className="pointer-events-none select-none font-mono font-semibold"
                      fill={isCur < isMax ? '#fbbf24' : '#cbd5e1'}
                      fontSize={loc === 'HD' ? '10' : '11'}
                    >
                      IS:{isCur}/{isMax}
                    </text>
                  </>
                )}

                {/* Pending damage this turn badge */}
                {pendingTotal > 0 && (
                  <g pointerEvents="none">
                    <rect
                      x={z.badgeX - 16}
                      y={z.badgeY - 10}
                      width="32"
                      height="18"
                      rx="9"
                      fill={pendingIS > 0 ? '#dc2626' : '#d97706'}
                      stroke="#fef3c7"
                      strokeWidth="1.2"
                    />
                    <text
                      x={z.badgeX}
                      y={z.badgeY + 3}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize="10"
                      className="font-mono font-bold"
                    >
                      -{pendingTotal}
                    </text>
                  </g>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Compact Legend */}
      <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-cockpit-border/60 pt-2 text-[11px] text-slate-400">
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-emerald-600" />
          &gt;75%
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-amber-600" />
          51–75%
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-orange-600" />
          26–50%
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-red-700" />
          ≤25% / IS
        </span>
        <span className="inline-flex items-center gap-1 text-red-400">
          <Skull className="h-3 w-3" />
          {tr('Destroyed', 'Zerstört')}
        </span>
      </div>
    </div>
  );
};
