import type { PhysicalMiniature } from '../types/hangar';

/**
 * User's personal 35-miniature BattleTech tabletop collection
 * (pre-matched against MegaMek mm-data catalog chassis names).
 */
export const DEFAULT_HANGAR_MINIATURES: PhysicalMiniature[] = [
  {
    id: 'my-mini-01-firestarter',
    chassis: 'Firestarter',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Inner Sphere Recon Lance',
    notes: 'Box: Standard (z. B. FS9-H) • Bemalt • Auf altem Tischfoto gezählt'
  },
  {
    id: 'my-mini-02-spector',
    chassis: 'Spector',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Inner Sphere Recon Lance',
    notes: 'Box: SPR-5F / SPR-6F • Bemalt • Auf altem Tischfoto gezählt'
  },
  {
    id: 'my-mini-03-javelin',
    chassis: 'Javelin',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Inner Sphere Recon Lance',
    notes: 'Box: Standard (z. B. JVN-10N) • Bemalt • Auf altem Tischfoto gezählt'
  },
  {
    id: 'my-mini-04-ostscout',
    chassis: 'Ostscout',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Inner Sphere Recon Lance',
    notes: 'Box: Standard (z. B. OTT-7J) • Unbemalt • Noch offen / unbemalt',
    underConstruction: true
  },
  {
    id: 'my-mini-05-locust-iic',
    chassis: 'Locust IIC',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Clan Cavalry Star',
    notes: 'Empfohlen: Locust IIC (Standard) • Bemalt • 0 A-Pods'
  },
  {
    id: 'my-mini-06-jenner-iic',
    chassis: 'Jenner IIC',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Clan Cavalry Star',
    notes: 'Empfohlen: Jenner IIC (Standard) • Unbemalt • 0 A-Pods',
    underConstruction: true
  },
  {
    id: 'my-mini-07-griffin-iic',
    chassis: 'Griffin IIC',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Clan Cavalry Star',
    notes: 'Empfohlen: Griffin IIC / 2 / 3 • Bemalt • Record Sheet (Griffin IIC 2) im Notizbuch'
  },
  {
    id: 'my-mini-08-shadow-hawk-iic',
    chassis: 'Shadow Hawk IIC',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Clan Cavalry Star',
    notes: 'Empfohlen: Shadow Hawk IIC (Standard) • Bemalt • Auf altem Tischfoto gezählt'
  },
  {
    id: 'my-mini-09-black-python',
    chassis: 'Black Python',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Clan Cavalry Star',
    notes: 'Alias: Viper (Clan) • Empfohlen: Black Python (Standard) / 2 • Unbemalt • Variante 2 ohne MGs',
    underConstruction: true
  },
  {
    id: 'my-mini-10-atlas',
    chassis: 'Atlas',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Inner Sphere Direct Fire Lance',
    notes: 'Box: AS7-D • Empfohlen: AS7-K • Bemalt • Record Sheets (AS7-D, AS7-K) im Notizbuch'
  },
  {
    id: 'my-mini-11-marauder-ii-df',
    chassis: 'Marauder II',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Inner Sphere Direct Fire Lance',
    notes: 'Box: MAD-4A • Empfohlen: MAD-5A • Unklar (1 von 2 bemalt)'
  },
  {
    id: 'my-mini-12-orion',
    chassis: 'Orion',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Inner Sphere Direct Fire Lance',
    notes: 'Box: ON1-K • Empfohlen: ON1-M / Orion IIC (Proxy) • Offen / nicht auf Foto'
  },
  {
    id: 'my-mini-13-crusader',
    chassis: 'Crusader',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Inner Sphere Direct Fire Lance',
    notes: 'Box: CRD-3R • Empfohlen: CRD-5S • Bemalt • Auf altem Tischfoto gezählt'
  },
  {
    id: 'my-mini-14-marauder-bh',
    chassis: 'Marauder',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Legendary MechWarriors Pack III',
    notes: 'Alias: Bounty Hunter • Box: Bounty Hunter (3015 / 3138) • Empfohlen: MAD-5D / Marauder IIC Proxy • Bemalt'
  },
  {
    id: 'my-mini-15-timber-wolf',
    chassis: 'Timber Wolf',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Legendary MechWarriors Pack III',
    notes: 'Alias: Mad Cat (Bounty Hunter) • Empfohlen: Prime / A / C • Bemalt • 0 A-Pods'
  },
  {
    id: 'my-mini-16-hellbringer-loki-mk2',
    chassis: 'Hellbringer',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Legendary MechWarriors Pack III',
    notes: 'Mini: Loki Mk II / Hel • Empfohlen: Hellbringer F / B / A (0 A-Pods) • Bemalt (gelb-violett) • Prime hat 3 A-Pods (meiden)'
  },
  {
    id: 'my-mini-17-warhammer',
    chassis: 'Warhammer',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Legendary MechWarriors Pack III',
    notes: 'Box: WHM-9K / WHM-6R • Empfohlen: WHM-9K / Warhammer IIC Proxy • Bemalt'
  },
  {
    id: 'my-mini-18-marauder-ii-bh',
    chassis: 'Marauder II',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Legendary MechWarriors Pack III',
    notes: 'Alias: Bounty Hunter • Box: MAD-8K / Bounty Hunter • Empfohlen: MAD-8K / MAD-5A • Unklar (1 von 2 bemalt)'
  },
  {
    id: 'my-mini-19-griffin',
    chassis: 'Griffin',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Legendary MechWarriors Pack III',
    notes: 'Box: GRF-2N / GRF-4N / Griffin C • Empfohlen: GRF-2N / GRF-4N • Offen / nicht auf Foto'
  },
  {
    id: 'my-mini-20-gunsmith',
    chassis: 'Gunsmith',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'House Davion Cavalry Lance',
    notes: 'Box: CH11-NG • Unbemalt (in Box)',
    underConstruction: true
  },
  {
    id: 'my-mini-21-hellspawn',
    chassis: 'Hellspawn',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'House Davion Cavalry Lance',
    notes: 'Box: Standard • Unbemalt (in Box)',
    underConstruction: true
  },
  {
    id: 'my-mini-22-enforcer',
    chassis: 'Enforcer',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'House Davion Cavalry Lance',
    notes: 'Box: ENF-5R • Unbemalt (in Box)',
    underConstruction: true
  },
  {
    id: 'my-mini-23-legionnaire',
    chassis: 'Legionnaire',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'House Davion Cavalry Lance',
    notes: 'Box: LGN-2D / LGN-2K • Unbemalt (in Box)',
    underConstruction: true
  },
  {
    id: 'my-mini-24-firebee',
    chassis: 'Firebee',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Proliferation Cycle',
    notes: 'Box: Primitive • Empfohlen: FRB-3E (Jihad) / FRB-2E (3025) • Unbemalt (in Box)',
    underConstruction: true
  },
  {
    id: 'my-mini-25-icarus-ii',
    chassis: 'Icarus II',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Proliferation Cycle',
    notes: 'Box: Primitive (ICR-1S) • Empfohlen: ICR-2S (LB 10-X AC & XL) • Unbemalt (in Box)',
    underConstruction: true
  },
  {
    id: 'my-mini-26-coyotl',
    chassis: 'Coyotl',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Proliferation Cycle',
    notes: 'Box: Clan-OmniMech (Prime) • Empfohlen: Prime / A / B / C / D / E • Unbemalt (in Box)',
    underConstruction: true
  },
  {
    id: 'my-mini-27-gladiator-is',
    chassis: 'Gladiator',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Proliferation Cycle',
    notes: 'IS 55t GLD (nicht Clan Executioner!) • Empfohlen: GLD-4R / GLD-3R • Unbemalt (in Box)',
    underConstruction: true
  },
  {
    id: 'my-mini-28-battleaxe',
    chassis: 'BattleAxe',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Proliferation Cycle',
    notes: 'Box: BKX-7K / BKX-8D • Empfohlen: BKX-8D (3x MML-7) • Unbemalt (in Box)',
    underConstruction: true
  },
  {
    id: 'my-mini-29-ymir',
    chassis: 'Ymir',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Proliferation Cycle',
    notes: 'Box: Primitive • Empfohlen: BWP-3A (DHS + Artemis IV) • Unbemalt (in Box)',
    underConstruction: true
  },
  {
    id: 'my-mini-30-mackie',
    chassis: 'Mackie',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Proliferation Cycle',
    notes: 'Box: Primitive (MSK-6S) • Empfohlen: MSK-9H / MSK-8B • Unbemalt (in Box)',
    underConstruction: true
  },
  {
    id: 'my-mini-31-mist-lynx',
    chassis: 'Mist Lynx',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Clan Command Star',
    notes: 'Alias: Koshi • OmniMech (Konfig nach Wahl) • Unbemalt (in Box)',
    underConstruction: true
  },
  {
    id: 'my-mini-32-shadow-cat',
    chassis: 'Shadow Cat',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Clan Command Star',
    notes: 'OmniMech (Konfig nach Wahl) • Unbemalt (in Box)',
    underConstruction: true
  },
  {
    id: 'my-mini-33-stormcrow',
    chassis: 'Stormcrow',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Clan Command Star',
    notes: 'Alias: Ryoken • OmniMech (Konfig nach Wahl) • Unbemalt (in Box)',
    underConstruction: true
  },
  {
    id: 'my-mini-34-summoner',
    chassis: 'Summoner',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Clan Command Star',
    notes: 'Alias: Thor • OmniMech (Konfig nach Wahl) • Unbemalt (in Box)',
    underConstruction: true
  },
  {
    id: 'my-mini-35-dire-wolf',
    chassis: 'Dire Wolf',
    quantity: 1,
    allowAnyVariant: true,
    packSource: 'Clan Command Star',
    notes: 'Alias: Daishi • OmniMech (Konfig nach Wahl) • Unbemalt (in Box)',
    underConstruction: true
  }
];
