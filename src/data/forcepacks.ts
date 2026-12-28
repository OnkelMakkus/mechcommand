import type { ForcePackPreset } from '../types/hangar';

export const FORCE_PACK_PRESETS: ForcePackPreset[] = [
  // ============================================================================
  // STARTER & EXPANSION BOX SETS
  // ============================================================================
  {
    id: 'agoac',
    name: 'A Game of Armored Combat',
    faction: 'Starter Box',
    minis: [
      { chassis: 'Awesome', defaultModel: 'AWS-8Q' },
      { chassis: 'BattleMaster', defaultModel: 'BLR-1G' },
      { chassis: 'Catapult', defaultModel: 'CPLT-C1' },
      { chassis: 'Thunderbolt', defaultModel: 'TDR-5S' },
      { chassis: 'Shadow Hawk', defaultModel: 'SHD-2H' },
      { chassis: 'Wolverine', defaultModel: 'WVR-6R' },
      { chassis: 'Commando', defaultModel: 'COM-2D' },
      { chassis: 'Locust', defaultModel: 'LCT-1V' }
    ]
  },
  {
    id: 'beginner-box',
    name: 'Beginner Box (2nd Edition)',
    faction: 'Starter Box',
    minis: [
      { chassis: 'Griffin', defaultModel: 'GRF-1N' },
      { chassis: 'Vindicator', defaultModel: 'VND-1R' }
    ]
  },
  {
    id: 'essentials-box',
    name: 'BattleTech Essentials',
    faction: 'Starter Box',
    minis: [
      { chassis: 'Centurion', defaultModel: 'CN9-A' },
      { chassis: 'Rifleman', defaultModel: 'RFL-3N' }
    ]
  },
  {
    id: 'clan-invasion-box',
    name: 'Clan Invasion Box Set',
    faction: 'Starter Box',
    minis: [
      { chassis: 'Timber Wolf', defaultModel: 'Prime' },
      { chassis: 'Executioner', defaultModel: 'Prime' },
      { chassis: 'Nova', defaultModel: 'Prime' },
      { chassis: 'Grendel', defaultModel: 'Prime' },
      { chassis: 'Adder', defaultModel: 'Prime' }
    ]
  },
  {
    id: 'alpha-strike-box',
    name: 'Alpha Strike Box Set',
    faction: 'Starter Box',
    minis: [
      { chassis: 'Atlas', defaultModel: 'AS7-D' },
      { chassis: 'Warhammer', defaultModel: 'WHM-6R' },
      { chassis: 'Archer', defaultModel: 'ARC-2R' },
      { chassis: 'Blackjack', defaultModel: 'BJ-1' },
      { chassis: 'Phoenix Hawk', defaultModel: 'PXH-1' },
      { chassis: 'Wraith', defaultModel: 'TR1' },
      { chassis: 'Wasp', defaultModel: 'WSP-1A' },
      { chassis: 'Locust', defaultModel: 'LCT-3M' },
      { chassis: 'Warhawk', defaultModel: 'Prime' },
      { chassis: 'Timber Wolf', defaultModel: 'S' },
      { chassis: 'Nova', defaultModel: 'Prime' },
      { chassis: 'Pouncer', defaultModel: 'Prime' },
      { chassis: 'Fire Moth', defaultModel: 'D' }
    ]
  },
  {
    id: 'mercenaries-box',
    name: 'Mercenaries Box Set',
    faction: 'Starter Box',
    minis: [
      { chassis: 'Devastator', defaultModel: 'DVS-2' },
      { chassis: 'Caesar', defaultModel: 'CES-3R' },
      { chassis: 'Quickdraw', defaultModel: 'QKD-4G' },
      { chassis: 'Ostsol', defaultModel: 'OTL-4D' },
      { chassis: 'Starslayer', defaultModel: 'STY-3C' },
      { chassis: 'Chameleon', defaultModel: 'CLN-7V' },
      { chassis: 'Firefly', defaultModel: 'FFL-4A' },
      { chassis: 'Flea', defaultModel: 'FLE-17' }
    ]
  },

  // ============================================================================
  // INNER SPHERE FORCEPACKS
  // ============================================================================
  {
    id: 'is-command-lance',
    name: 'Inner Sphere Command Lance',
    faction: 'Inner Sphere',
    minis: [
      { chassis: 'Marauder', defaultModel: 'MAD-3R' },
      { chassis: 'Archer', defaultModel: 'ARC-2R' },
      { chassis: 'Valkyrie', defaultModel: 'VLK-QA' },
      { chassis: 'Stinger', defaultModel: 'STG-3R' }
    ]
  },
  {
    id: 'is-battle-lance',
    name: 'Inner Sphere Battle Lance',
    faction: 'Inner Sphere',
    minis: [
      { chassis: 'Warhammer', defaultModel: 'WHM-6R' },
      { chassis: 'Rifleman', defaultModel: 'RFL-3N' },
      { chassis: 'Phoenix Hawk', defaultModel: 'PXH-1' },
      { chassis: 'Wasp', defaultModel: 'WSP-1A' }
    ]
  },
  {
    id: 'is-direct-fire-lance',
    name: 'Inner Sphere Direct Fire Lance',
    faction: 'Inner Sphere',
    minis: [
      { chassis: 'Atlas', defaultModel: 'AS7-D' },
      { chassis: 'Marauder II', defaultModel: 'MAD-4A' },
      { chassis: 'Orion', defaultModel: 'ON1-K' },
      { chassis: 'Crusader', defaultModel: 'CRD-3R' }
    ]
  },
  {
    id: 'is-heavy-lance',
    name: 'Inner Sphere Heavy Lance',
    faction: 'Inner Sphere',
    minis: [
      { chassis: 'Banshee', defaultModel: 'BNC-3S' },
      { chassis: 'Grasshopper', defaultModel: 'GHR-5H' },
      { chassis: 'Centurion', defaultModel: 'CN9-A' },
      { chassis: 'Hatchetman', defaultModel: 'HCT-3F' }
    ]
  },
  {
    id: 'is-striker-lance',
    name: 'Inner Sphere Striker Lance',
    faction: 'Inner Sphere',
    minis: [
      { chassis: 'Blackjack', defaultModel: 'BJ-1' },
      { chassis: 'Wolfhound', defaultModel: 'WLF-1' },
      { chassis: 'Jenner', defaultModel: 'JR7-D' },
      { chassis: 'Panther', defaultModel: 'PNT-9R' }
    ]
  },
  {
    id: 'is-fire-lance',
    name: 'Inner Sphere Fire Lance',
    faction: 'Inner Sphere',
    minis: [
      { chassis: 'Longbow', defaultModel: 'LGB-0W' },
      { chassis: 'Stalker', defaultModel: 'STK-3F' },
      { chassis: 'Zeus', defaultModel: 'ZEU-6S' },
      { chassis: 'Trebuchet', defaultModel: 'TBT-5N' }
    ]
  },
  {
    id: 'is-heavy-battle-lance',
    name: 'Inner Sphere Heavy Battle Lance',
    faction: 'Inner Sphere',
    minis: [
      { chassis: 'Nightstar', defaultModel: 'NSR-9J' },
      { chassis: 'Cataphract', defaultModel: 'CTF-1X' },
      { chassis: 'Axman', defaultModel: 'AXM-1N' },
      { chassis: 'Bushwacker', defaultModel: 'BSW-X1' }
    ]
  },
  {
    id: 'is-urban-lance',
    name: 'Inner Sphere Urban Lance',
    faction: 'Inner Sphere',
    minis: [
      { chassis: 'Victor', defaultModel: 'VTR-9B' },
      { chassis: 'Enforcer', defaultModel: 'ENF-4R' },
      { chassis: 'Hunchback', defaultModel: 'HBK-4G' },
      { chassis: 'Raven', defaultModel: 'RVN-3L' }
    ]
  },
  {
    id: 'is-support-lance',
    name: 'Inner Sphere Support Lance',
    faction: 'Inner Sphere',
    minis: [
      { chassis: 'Cyclops', defaultModel: 'CP-10-Z' },
      { chassis: 'Thug', defaultModel: 'THG-11E' },
      { chassis: 'Dragon', defaultModel: 'DRG-1N' },
      { chassis: 'Spider', defaultModel: 'SDR-5V' }
    ]
  },
  {
    id: 'is-recon-lance',
    name: 'Inner Sphere Recon Lance',
    faction: 'Inner Sphere',
    minis: [
      { chassis: 'Firestarter', defaultModel: 'FS9-H' },
      { chassis: 'Ostscout', defaultModel: 'OTT-7J' },
      { chassis: 'Spector', defaultModel: 'SPR-5F' },
      { chassis: 'Javelin', defaultModel: 'JVN-10N' }
    ]
  },
  {
    id: 'is-heavy-recon-lance',
    name: 'Inner Sphere Heavy Recon Lance',
    faction: 'Inner Sphere',
    minis: [
      { chassis: 'Charger', defaultModel: 'CGR-1A1' },
      { chassis: 'Ostroc', defaultModel: 'OSR-2C' },
      { chassis: 'Merlin', defaultModel: 'MLN-1A' },
      { chassis: 'Assassin', defaultModel: 'ASN-21' }
    ]
  },
  {
    id: 'is-security-lance',
    name: 'Inner Sphere Security Lance',
    faction: 'Inner Sphere',
    minis: [
      { chassis: 'JagerMech', defaultModel: 'JM6-S' },
      { chassis: 'Scorpion', defaultModel: 'SCP-1N' },
      { chassis: 'Whitworth', defaultModel: 'WTH-1' },
      { chassis: 'Vulcan', defaultModel: 'VL-2T' }
    ]
  },

  // ============================================================================
  // COMSTAR LEVEL II PACKS
  // ============================================================================
  {
    id: 'comstar-command-level-ii',
    name: 'ComStar Command Level II',
    faction: 'ComStar',
    minis: [
      { chassis: 'King Crab', defaultModel: 'KGC-000' },
      { chassis: 'Highlander', defaultModel: 'HGN-732' },
      { chassis: 'Black Knight', defaultModel: 'BL-6-KNT' },
      { chassis: 'Exterminator', defaultModel: 'EXT-4D' },
      { chassis: 'Sentinel', defaultModel: 'STN-3L' },
      { chassis: 'Mercury', defaultModel: 'MCY-99' }
    ]
  },
  {
    id: 'comstar-battle-level-ii',
    name: 'ComStar Battle Level II',
    faction: 'ComStar',
    minis: [
      { chassis: 'Crockett', defaultModel: 'CRK-5003-1' },
      { chassis: 'Flashman', defaultModel: 'FLS-8K' },
      { chassis: 'Guillotine', defaultModel: 'GLT-3N' },
      { chassis: 'Lancelot', defaultModel: 'LNC25-01' },
      { chassis: 'Crab', defaultModel: 'CRB-27' },
      { chassis: 'Mongoose', defaultModel: 'MON-66' }
    ]
  },

  // ============================================================================
  // CLAN FORCEPACKS (STARS)
  // ============================================================================
  {
    id: 'clan-command-star',
    name: 'Clan Command Star',
    faction: 'Clan',
    minis: [
      { chassis: 'Dire Wolf', defaultModel: 'Prime' },
      { chassis: 'Summoner', defaultModel: 'Prime' },
      { chassis: 'Stormcrow', defaultModel: 'Prime' },
      { chassis: 'Shadow Cat', defaultModel: 'Prime' },
      { chassis: 'Mist Lynx', defaultModel: 'Prime' }
    ]
  },
  {
    id: 'clan-heavy-star',
    name: 'Clan Heavy Star',
    faction: 'Clan',
    minis: [
      { chassis: 'Stone Rhino' },
      { chassis: 'Supernova' },
      { chassis: 'Marauder IIC' },
      { chassis: 'Warhammer IIC' },
      { chassis: 'Hunchback IIC' }
    ]
  },
  {
    id: 'clan-heavy-striker-star',
    name: 'Clan Heavy Striker Star',
    faction: 'Clan',
    minis: [
      { chassis: 'Gargoyle', defaultModel: 'Prime' },
      { chassis: 'Hellbringer', defaultModel: 'Prime' },
      { chassis: 'Mad Dog', defaultModel: 'Prime' },
      { chassis: 'Ice Ferret', defaultModel: 'Prime' },
      { chassis: 'Viper', defaultModel: 'Prime' }
    ]
  },
  {
    id: 'clan-fire-star',
    name: 'Clan Fire Star',
    faction: 'Clan',
    minis: [
      { chassis: 'Warhawk', defaultModel: 'Prime' },
      { chassis: 'Nova Cat', defaultModel: 'Prime' },
      { chassis: 'Cougar', defaultModel: 'Prime' },
      { chassis: 'Kit Fox', defaultModel: 'Prime' },
      { chassis: 'Fire Moth', defaultModel: 'Prime' }
    ]
  },
  {
    id: 'clan-support-star',
    name: 'Clan Support Star',
    faction: 'Clan',
    minis: [
      { chassis: 'Night Gyr', defaultModel: 'Prime' },
      { chassis: 'Linebacker', defaultModel: 'Prime' },
      { chassis: 'Black Lanner', defaultModel: 'Prime' },
      { chassis: 'Battle Cobra', defaultModel: 'Prime' },
      { chassis: 'Arctic Cheetah', defaultModel: 'Prime' }
    ]
  },
  {
    id: 'clan-heavy-battle-star',
    name: 'Clan Heavy Battle Star',
    faction: 'Clan',
    minis: [
      { chassis: 'Turkina', defaultModel: 'Prime' },
      { chassis: 'Kingfisher', defaultModel: 'Prime' },
      { chassis: 'Crossbow', defaultModel: 'Prime' },
      { chassis: 'Ebon Jaguar', defaultModel: 'Prime' },
      { chassis: 'Huntsman', defaultModel: 'Prime' }
    ]
  },
  {
    id: 'clan-striker-star',
    name: 'Clan Striker Star',
    faction: 'Clan',
    minis: [
      { chassis: 'Vapor Eagle' },
      { chassis: 'Conjurer' },
      { chassis: 'Horned Owl' },
      { chassis: 'Incubus' },
      { chassis: 'Piranha' }
    ]
  },
  {
    id: 'clan-ad-hoc-star',
    name: 'Clan Ad Hoc Star',
    faction: 'Clan',
    minis: [
      { chassis: 'Kodiak' },
      { chassis: 'Pack Hunter' },
      { chassis: 'Hellion', defaultModel: 'Prime' },
      { chassis: 'Fire Falcon', defaultModel: 'Prime' },
      { chassis: 'Howler' }
    ]
  },

  // ============================================================================
  // MERCENARY & FACTION FORCEPACKS
  // ============================================================================
  {
    id: 'wolfs-dragoons-assault-star',
    name: "Wolf's Dragoons Assault Star",
    faction: 'Mercenary',
    minis: [
      { chassis: 'Annihilator', defaultModel: 'ANH-2A' },
      { chassis: 'Timber Wolf', defaultModel: 'Prime' },
      { chassis: 'Rifleman', defaultModel: 'RFL-3N' },
      { chassis: 'Archer', defaultModel: 'ARC-2W' },
      { chassis: 'Blackjack', defaultModel: 'BJ-2' }
    ]
  },
  {
    id: 'hansens-roughriders-battle-lance',
    name: "Hansen's Roughriders Battle Lance",
    faction: 'Mercenary',
    minis: [
      { chassis: 'Atlas', defaultModel: 'AS7-D' },
      { chassis: 'Penetrator', defaultModel: 'PTR-4D' },
      { chassis: 'Hatchetman', defaultModel: 'HCT-6D' },
      { chassis: 'Enforcer', defaultModel: 'ENF-5D' }
    ]
  },
  {
    id: 'eridani-light-horse-hunter-lance',
    name: 'Eridani Light Horse Hunter Lance',
    faction: 'Mercenary',
    minis: [
      { chassis: 'Banshee', defaultModel: 'BNC-3E' },
      { chassis: 'Cyclops', defaultModel: 'CP-11-A' },
      { chassis: 'Sagittaire', defaultModel: 'SGT-8R' },
      { chassis: 'Thunderbolt', defaultModel: 'TDR-5SE' }
    ]
  },
  {
    id: 'northwind-highlanders-command-lance',
    name: 'Northwind Highlanders Command Lance',
    faction: 'Mercenary',
    minis: [
      { chassis: 'Highlander', defaultModel: 'HGN-732' },
      { chassis: 'Gunslinger', defaultModel: 'GUN-1ERD' },
      { chassis: 'Warhammer', defaultModel: 'WHM-7S' },
      { chassis: 'Grasshopper', defaultModel: 'GHR-5J' }
    ]
  },
  {
    id: 'kell-hounds-striker-lance',
    name: 'Kell Hounds Striker Lance',
    faction: 'Mercenary',
    minis: [
      { chassis: 'Crusader', defaultModel: 'CRD-5M' },
      { chassis: 'Griffin', defaultModel: 'GRF-1DS' },
      { chassis: 'Nightsky', defaultModel: 'NGS-4S' },
      { chassis: 'Wolfhound', defaultModel: 'WLF-2' }
    ]
  },
  {
    id: 'gray-death-legion-heavy-battle-lance',
    name: 'Gray Death Legion Heavy Battle Lance',
    faction: 'Mercenary',
    minis: [
      { chassis: 'Regent', defaultModel: 'Prime' },
      { chassis: 'Gargoyle', defaultModel: 'C' },
      { chassis: 'Catapult', defaultModel: 'CPLT-K2' },
      { chassis: 'Shadow Hawk', defaultModel: 'SHD-2H' }
    ]
  }
];
