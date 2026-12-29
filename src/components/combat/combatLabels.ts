import type { ArmorZone, ChassisConfig, HitLocation } from '../../types/mech';

export function isQuadConfig(config: ChassisConfig): boolean {
  return config === 'Quad' || config === 'Quad Omnimech';
}

export function armorZoneToLocation(zone: ArmorZone): HitLocation {
  if (zone === 'CTR') return 'CT';
  if (zone === 'LTR') return 'LT';
  if (zone === 'RTR') return 'RT';
  return zone;
}

export function isRearZone(zone: ArmorZone): boolean {
  return zone === 'CTR' || zone === 'LTR' || zone === 'RTR';
}

export function getShortLocationLabel(loc: HitLocation, isQuad: boolean): string {
  if (!isQuad) return loc;
  switch (loc) {
    case 'LA':
      return 'FLL';
    case 'RA':
      return 'FRL';
    case 'LL':
      return 'RLL';
    case 'RL':
      return 'RRL';
    default:
      return loc;
  }
}

export function getShortZoneLabel(zone: ArmorZone, isQuad: boolean): string {
  if (zone === 'CTR' || zone === 'LTR' || zone === 'RTR') return zone;
  return getShortLocationLabel(zone, isQuad);
}

export function getGermanZoneName(zone: ArmorZone, isQuad: boolean): string {
  switch (zone) {
    case 'HD':
      return 'Kopf (HD)';
    case 'CT':
      return 'Zentraltorso (Front)';
    case 'CTR':
      return 'Zentraltorso (Rückseite)';
    case 'LT':
      return 'Linker Torso (Front)';
    case 'LTR':
      return 'Linker Torso (Rückseite)';
    case 'RT':
      return 'Rechter Torso (Front)';
    case 'RTR':
      return 'Rechter Torso (Rückseite)';
    case 'LA':
      return isQuad ? 'Vorderbein Links (FLL)' : 'Linker Arm (LA)';
    case 'RA':
      return isQuad ? 'Vorderbein Rechts (FRL)' : 'Rechter Arm (RA)';
    case 'LL':
      return isQuad ? 'Hinterbein Links (RLL)' : 'Linkes Bein (LL)';
    case 'RL':
      return isQuad ? 'Hinterbein Rechts (RRL)' : 'Rechtes Bein (RL)';
  }
}

export function getGermanLocationName(loc: HitLocation, isQuad: boolean): string {
  switch (loc) {
    case 'HD':
      return 'Kopf';
    case 'CT':
      return 'Zentraltorso';
    case 'LT':
      return 'Linker Torso';
    case 'RT':
      return 'Rechter Torso';
    case 'LA':
      return isQuad ? 'Vorderbein Links' : 'Linker Arm';
    case 'RA':
      return isQuad ? 'Vorderbein Rechts' : 'Rechter Arm';
    case 'LL':
      return isQuad ? 'Hinterbein Links' : 'Linkes Bein';
    case 'RL':
      return isQuad ? 'Hinterbein Rechts' : 'Rechtes Bein';
  }
}

export function getArmorHealthColor(current: number, max: number, destroyed: boolean): {
  fill: string;
  stroke: string;
  barClass: string;
  textClass: string;
} {
  if (destroyed) {
    return {
      fill: 'url(#destroyed-stripes)',
      stroke: '#ef4444',
      barClass: 'bg-slate-700',
      textClass: 'text-red-400'
    };
  }
  if (max <= 0 || current <= 0) {
    return {
      fill: '#7f1d1d',
      stroke: '#ef4444',
      barClass: 'bg-red-600',
      textClass: 'text-red-400'
    };
  }
  const pct = (current / max) * 100;
  if (pct > 75) {
    return {
      fill: '#14532d',
      stroke: '#22c55e',
      barClass: 'bg-emerald-500',
      textClass: 'text-emerald-400'
    };
  }
  if (pct > 50) {
    return {
      fill: '#78350f',
      stroke: '#f59e0b',
      barClass: 'bg-amber-500',
      textClass: 'text-amber-400'
    };
  }
  if (pct > 25) {
    return {
      fill: '#7c2d12',
      stroke: '#f97316',
      barClass: 'bg-orange-500',
      textClass: 'text-orange-400'
    };
  }
  return {
    fill: '#7f1d1d',
    stroke: '#ef4444',
    barClass: 'bg-red-500',
    textClass: 'text-red-400'
  };
}

export type LabelLang = 'en' | 'de';

export function getEnglishZoneName(zone: ArmorZone, isQuad: boolean): string {
  switch (zone) {
    case 'HD': return 'Head (HD)';
    case 'CT': return 'Center Torso (Front)';
    case 'CTR': return 'Center Torso (Rear)';
    case 'LT': return 'Left Torso (Front)';
    case 'LTR': return 'Left Torso (Rear)';
    case 'RT': return 'Right Torso (Front)';
    case 'RTR': return 'Right Torso (Rear)';
    case 'LA': return isQuad ? 'Front Left Leg (FLL)' : 'Left Arm (LA)';
    case 'RA': return isQuad ? 'Front Right Leg (FRL)' : 'Right Arm (RA)';
    case 'LL': return isQuad ? 'Rear Left Leg (RLL)' : 'Left Leg (LL)';
    case 'RL': return isQuad ? 'Rear Right Leg (RRL)' : 'Right Leg (RL)';
  }
}

export function getEnglishLocationName(loc: HitLocation, isQuad: boolean): string {
  switch (loc) {
    case 'HD': return 'Head';
    case 'CT': return 'Center Torso';
    case 'LT': return 'Left Torso';
    case 'RT': return 'Right Torso';
    case 'LA': return isQuad ? 'Front Left Leg' : 'Left Arm';
    case 'RA': return isQuad ? 'Front Right Leg' : 'Right Arm';
    case 'LL': return isQuad ? 'Rear Left Leg' : 'Left Leg';
    case 'RL': return isQuad ? 'Rear Right Leg' : 'Right Leg';
  }
}

export function getZoneLabel(zone: ArmorZone, lang: LabelLang, isQuad = false): string {
  return lang === 'de' ? getGermanZoneName(zone, isQuad) : getEnglishZoneName(zone, isQuad);
}

export function getLocationLabel(loc: HitLocation, lang: LabelLang, isQuad = false): string {
  return lang === 'de' ? getGermanLocationName(loc, isQuad) : getEnglishLocationName(loc, isQuad);
}