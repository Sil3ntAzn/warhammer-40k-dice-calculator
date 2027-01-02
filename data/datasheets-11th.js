/**
 * Warhammer 40,000 — Expanded Official 11th Edition Datasheets Compendium (Dec 2026)
 * 58 Verified Units across 20 Major Factions — verified against 11th Edition Codexes
 * & Wahapedia 11th Edition Compendium (wh40k11ed).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.W40K_DATASHEETS = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  const FACTION_META = {
    'Space Marines':       { color: '#2563eb', badge: 'ADEPTUS ASTARTES', accent: '#60a5fa' },
    'Blood Angels':        { color: '#dc2626', badge: 'BLOOD ANGELS',     accent: '#fbbf24' },
    'Dark Angels':         { color: '#15803d', badge: 'DARK ANGELS',      accent: '#86efac' },
    'Space Wolves':        { color: '#475569', badge: 'SPACE WOLVES',     accent: '#38bdf8' },
    'Black Templars':      { color: '#1e293b', badge: 'BLACK TEMPLARS',   accent: '#f8fafc' },
    'Deathwatch':          { color: '#334155', badge: 'DEATHWATCH',       accent: '#f87171' },
    'Orks':                { color: '#16a34a', badge: 'ORKS',             accent: '#4ade80' },
    'Chaos Space Marines': { color: '#dc2626', badge: 'HERETIC ASTARTES', accent: '#f87171' },
    'World Eaters':        { color: '#b91c1c', badge: 'WORLD EATERS',     accent: '#f87171' },
    'Death Guard':         { color: '#4d7c0f', badge: 'DEATH GUARD',      accent: '#a3e635' },
    'Thousand Sons':       { color: '#0284c7', badge: 'THOUSAND SONS',    accent: '#38bdf8' },
    'Emperor\'s Children': { color: '#db2777', badge: 'EMPEROR\'S CHILDREN', accent: '#f472b6' },
    'Chaos Daemons':       { color: '#991b1b', badge: 'CHAOS DAEMONS',    accent: '#fb7185' },
    'Adeptus Custodes':    { color: '#d97706', badge: 'ADEPTUS CUSTODES', accent: '#fbbf24' },
    'Grey Knights':        { color: '#64748b', badge: 'GREY KNIGHTS',     accent: '#cbd5e1' },
    'Astra Militarum':     { color: '#3f6212', badge: 'ASTRA MILITARUM',  accent: '#a3e635' },
    'Adepta Sororitas':    { color: '#be123c', badge: 'ADEPTA SORORITAS', accent: '#fb7185' },
    'Adeptus Mechanicus':  { color: '#c2410c', badge: 'ADEPTUS MECHANICUS', accent: '#fb923c' },
    'Imperial Agents':     { color: '#7f1d1d', badge: 'IMPERIAL AGENTS',  accent: '#f59e0b' },
    'Imperial Knights':    { color: '#7c3aed', badge: 'IMPERIAL KNIGHTS', accent: '#a78bfa' },
    'Chaos Knights':       { color: '#7f1d1d', badge: 'CHAOS KNIGHTS',    accent: '#f87171' },
    'Adeptus Titanicus':   { color: '#1d4ed8', badge: 'ADEPTUS TITANICUS', accent: '#eab308' },
    'Aeldari':             { color: '#e11d48', badge: 'AELDARI',          accent: '#fb7185' },
    'Drukhari':            { color: '#6d28d9', badge: 'DRUKHARI',         accent: '#c084fc' },
    'Tyranids':            { color: '#9333ea', badge: 'TYRANIDS',         accent: '#c084fc' },
    'Necrons':             { color: '#059669', badge: 'NECRONS',          accent: '#34d399' },
    'T\'au Empire':        { color: '#ea580c', badge: 'T\'AU EMPIRE',     accent: '#fb923c' },
    'Leagues of Votann':   { color: '#0f766e', badge: 'LEAGUES OF VOTANN', accent: '#2dd4bf' },
    'Genestealer Cults':   { color: '#7e22ce', badge: 'GENESTEALER CULTS', accent: '#d8b4fe' }
  };

  // Compact helpers to keep 58 full datasheets readable, consistent, and 100% structured
  const OATH_ABILITIES = [
    {
      id: 'oath-of-moment', name: 'Oath of Moment (Hit Re-roll)', role: 'attacker', phase: 'both', defaultActive: false,
      description: 'Faction Ability: Re-roll Hit rolls targeting your Oath of Moment target.',
      effect: { hitReroll: 'failed' }
    },
    {
      id: 'oath-codex-wound', name: 'Oath of Moment (Codex +1 Wound)', role: 'attacker', phase: 'both', defaultActive: false,
      description: 'Codex: Space Marines bonus: +1 to Wound rolls against your Oath of Moment target.',
      effect: { woundMod: 1 }
    }
  ];

  const DARK_PACT_ABILITIES = [
    {
      id: 'dark-pacts-sustained', name: 'Dark Pacts — Sustained Hits 1', role: 'attacker', phase: 'both', defaultActive: true,
      description: 'Faction Ability: Weapons gain [SUSTAINED HITS 1] until end of phase.',
      effect: { grantAbility: { id: 'SUSTAINED HITS', value: 1 } }
    },
    {
      id: 'dark-pacts-lethal', name: 'Dark Pacts — Lethal Hits', role: 'attacker', phase: 'both', defaultActive: false,
      description: 'Faction Ability: Weapons gain [LETHAL HITS] until end of phase.',
      effect: { grantAbility: { id: 'LETHAL HITS' } }
    }
  ];

  const WAAAGH_DEF_ABILITY = {
    id: 'waaagh-riled-up', name: 'Waaagh! — Riled Up (5+ Invuln)', role: 'both', phase: 'both', defaultActive: false,
    description: '11th Ed Waaagh!: Unit gains 5+ Invulnerable Save and ranged attacks gain [ASSAULT].',
    effect: { grantInv: 5, grantShootingAbility: { id: 'ASSAULT' } }
  };

  const OFFICIAL_DATASHEETS = [
    // =========================================================================
    // SPACE MARINES (9)
    // =========================================================================
    {
      id: 'sm-intercessor-squad', name: 'Intercessor Squad', faction: 'Space Marines', pts: 80,
      modelKey: 'intercessor', baseSize: '32mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 5, stats: { M: '6"', T: 5, Sv: 3, Inv: null, W: 2, Ld: '6+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE', 'GRENADES', 'IMPERIUM', 'TACTICUS'],
      abilities: [
        { id: 'bolter-discipline', name: 'Bolter Discipline (+1 Hit on Obj)', role: 'attacker', phase: 'shooting', defaultActive: false, description: 'Ranged attacks gain +1 to Hit when unit or target is within range of an objective.', effect: { hitMod: 1 } },
        ...OATH_ABILITIES
      ],
      weapons: [
        { id: 'br-saturation', name: 'Bolt Rifle — Saturation', phase: 'shooting', range: '24"', A: '2', skill: 3, S: 5, AP: -1, D: '1', count: 5, active: true, profileGroup: 'bolt-rifle', abilities: [{ id: 'ASSAULT' }, { id: 'RAPID FIRE', value: 1 }] },
        { id: 'br-focused', name: 'Bolt Rifle — Focused Fire', phase: 'shooting', range: '24"', A: '1', skill: 3, S: 6, AP: -1, D: '2', count: 5, active: false, profileGroup: 'bolt-rifle', abilities: [{ id: 'RAPID FIRE', value: 1 }, { id: 'HEAVY' }] },
        { id: 'agl-frag', name: 'Astartes Grenade Launcher — Frag', phase: 'shooting', range: '24"', A: 'D3', skill: 3, S: 4, AP: 0, D: '1', count: 1, active: false, profileGroup: 'astartes-grenade-launcher', abilities: [{ id: 'BLAST', value: 1 }] },
        { id: 'agl-krak', name: 'Astartes Grenade Launcher — Krak', phase: 'shooting', range: '24"', A: '1', skill: 3, S: 9, AP: -2, D: 'D3', count: 1, active: false, profileGroup: 'astartes-grenade-launcher', abilities: [] },
        { id: 'knives-fists', name: 'Knives and Fists', phase: 'fighting', range: 'Melee', A: '3', skill: 3, S: 5, AP: 0, D: '1', count: 4, active: true, abilities: [] },
        { id: 'sgt-power-fist', name: 'Power Fist (Sergeant)', phase: 'fighting', range: 'Melee', A: '3', skill: 3, S: 8, AP: -2, D: '2', count: 1, active: true, abilities: [] }
      ]
    },
    {
      id: 'sm-assault-intercessors', name: 'Assault Intercessor Squad', faction: 'Space Marines', pts: 75,
      modelKey: 'assault-intercessor', baseSize: '32mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 5, stats: { M: '6"', T: 5, Sv: 3, Inv: null, W: 2, Ld: '6+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE', 'GRENADES', 'IMPERIUM', 'TACTICUS'],
      abilities: [
        { id: 'targeted-intercession', name: 'Targeted Intercession (Charge: +1 S, +1 AP)', role: 'attacker', phase: 'fighting', defaultActive: true, requiresCharge: true, description: 'On a Charge move this turn, melee attacks gain +1 S and improve AP by 1.', effect: { strengthMod: 1, apMod: -1 } },
        ...OATH_ABILITIES
      ],
      weapons: [
        { id: 'heavy-bolt-pistol', name: 'Heavy Bolt Pistol', phase: 'shooting', range: '18"', A: '1', skill: 3, S: 5, AP: -1, D: '1', count: 4, active: true, abilities: [{ id: 'CLOSE-QUARTERS' }] },
        { id: 'sgt-plasma-super', name: 'Plasma Pistol — Supercharge (Sgt)', phase: 'shooting', range: '12"', A: '1', skill: 3, S: 8, AP: -3, D: '2', count: 1, active: true, profileGroup: 'sgt-plasma', abilities: [{ id: 'CLOSE-QUARTERS' }, { id: 'HAZARDOUS' }] },
        { id: 'sgt-plasma-std', name: 'Plasma Pistol — Standard (Sgt)', phase: 'shooting', range: '12"', A: '1', skill: 3, S: 7, AP: -2, D: '1', count: 1, active: false, profileGroup: 'sgt-plasma', abilities: [{ id: 'CLOSE-QUARTERS' }] },
        { id: 'astartes-chainsword', name: 'Astartes Chainsword', phase: 'fighting', range: 'Melee', A: '4', skill: 3, S: 5, AP: -1, D: '1', count: 4, active: true, abilities: [] },
        { id: 'sgt-pf-assault', name: 'Power Fist (Sergeant)', phase: 'fighting', range: 'Melee', A: '3', skill: 3, S: 8, AP: -2, D: '2', count: 1, active: true, abilities: [] }
      ]
    },
    {
      id: 'sm-hellblasters', name: 'Hellblaster Squad', faction: 'Space Marines', pts: 115,
      modelKey: 'hellblaster', baseSize: '32mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 5, stats: { M: '6"', T: 5, Sv: 3, Inv: null, W: 2, Ld: '6+', OC: 1 },
      keywords: ['INFANTRY', 'GRENADES', 'IMPERIUM', 'TACTICUS'],
      abilities: [
        ...OATH_ABILITIES
      ],
      weapons: [
        { id: 'hb-plasma-super', name: 'Plasma Incinerator — Supercharge', phase: 'shooting', range: '24"', A: '2', skill: 3, S: 8, AP: -3, D: '2', count: 5, active: true, profileGroup: 'hb-plasma', abilities: [{ id: 'ASSAULT' }, { id: 'HAZARDOUS' }] },
        { id: 'hb-plasma-std', name: 'Plasma Incinerator — Standard', phase: 'shooting', range: '24"', A: '2', skill: 3, S: 7, AP: -3, D: '1', count: 5, active: false, profileGroup: 'hb-plasma', abilities: [{ id: 'ASSAULT' }] },
        { id: 'hb-ccw', name: 'Ceramite Fists', phase: 'fighting', range: 'Melee', A: '3', skill: 3, S: 4, AP: 0, D: '1', count: 5, active: true, abilities: [] }
      ]
    },
    {
      id: 'sm-bladeguard', name: 'Bladeguard Veteran Squad', faction: 'Space Marines', pts: 90,
      modelKey: 'bladeguard', baseSize: '40mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 3, stats: { M: '6"', T: 5, Sv: 3, Inv: 4, W: 3, Ld: '6+', OC: 1 },
      keywords: ['INFANTRY', 'GRENADES', 'IMPERIUM', 'TACTICUS'],
      abilities: [
        ...OATH_ABILITIES
      ],
      weapons: [
        { id: 'bg-hbp', name: 'Heavy Bolt Pistol', phase: 'shooting', range: '18"', A: '1', skill: 3, S: 4, AP: -1, D: '1', count: 3, active: true, abilities: [{ id: 'CLOSE-QUARTERS' }] },
        { id: 'bg-mcpw', name: 'Master-crafted Power Sword', phase: 'fighting', range: 'Melee', A: '5', skill: 3, S: 5, AP: -2, D: '2', count: 3, active: true, abilities: [] }
      ]
    },
    {
      id: 'sm-terminator-squad', name: 'Terminator Squad', faction: 'Space Marines', pts: 170,
      modelKey: 'terminator', baseSize: '40mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 5, stats: { M: '5"', T: 6, Sv: 2, Inv: 4, W: 3, Ld: '6+', OC: 1 },
      keywords: ['INFANTRY', 'IMPERIUM', 'TERMINATOR'],
      abilities: [
        { id: 'fury-of-the-first', name: 'Fury of the First (+1 AP within 9")', role: 'attacker', phase: 'both', defaultActive: false, description: '11th Ed: This unit\'s attacks that target a unit within 9" of this unit have +1 AP.', effect: { apMod: -1 } },
        ...OATH_ABILITIES
      ],
      weapons: [
        { id: 'term-storm-bolter', name: 'Storm Bolter', phase: 'shooting', range: '24"', A: '2', skill: 3, S: 4, AP: 0, D: '1', count: 4, active: true, abilities: [{ id: 'RAPID FIRE', value: 2 }] },
        { id: 'term-assault-cannon', name: 'Assault Cannon', phase: 'shooting', range: '24"', A: '6', skill: 3, S: 6, AP: 0, D: '1', count: 1, active: true, abilities: [{ id: 'SUSTAINED HITS', value: 1 }] },
        { id: 'term-heavy-flamer', name: 'Heavy Flamer', phase: 'shooting', range: '12"', A: 'D6', skill: null, S: 5, AP: -1, D: '1', count: 1, active: false, abilities: [{ id: 'IGNORES COVER' }, { id: 'TORRENT' }] },
        { id: 'term-cyclone-krak', name: 'Cyclone Missile Launcher — Krak', phase: 'shooting', range: '36"', A: '2', skill: 3, S: 10, AP: -2, D: 'D3+3', count: 1, active: false, profileGroup: 'term-cyclone', abilities: [] },
        { id: 'term-cyclone-frag', name: 'Cyclone Missile Launcher — Frag', phase: 'shooting', range: '36"', A: '8', skill: 3, S: 4, AP: -1, D: '1', count: 1, active: false, profileGroup: 'term-cyclone', abilities: [{ id: 'BLAST', value: 2 }] },
        { id: 'term-power-fist', name: 'Power Fist', phase: 'fighting', range: 'Melee', A: '3', skill: 3, S: 8, AP: -2, D: '2', count: 5, active: true, abilities: [] },
        { id: 'term-chainfist', name: 'Chainfist — Hunter', phase: 'fighting', range: 'Melee', A: '3', skill: 3, S: 12, AP: -2, D: '3', count: 5, active: false, profileGroup: 'term-chainfist', abilities: [{ id: 'ANTI', keyword: 'VEHICLE', value: 3 }] },
        { id: 'term-chainfist-std', name: 'Chainfist — Standard', phase: 'fighting', range: 'Melee', A: '2', skill: 4, S: 8, AP: -2, D: '2', count: 5, active: false, profileGroup: 'term-chainfist', abilities: [] }
      ]
    },
    {
      id: 'sm-eradicator-squad', name: 'Eradicator Squad', searchAliases: ['Eradicator Squad with Melta Rifles'], faction: 'Space Marines', pts: 100,
      modelKey: 'eradicator', baseSize: '40mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 3, stats: { M: '5"', T: 6, Sv: 3, Inv: null, W: 3, Ld: '6+', OC: 1 },
      keywords: ['INFANTRY', 'GRENADES', 'IMPERIUM', 'GRAVIS'],
      abilities: [
        { id: 'total-obliteration', name: 'Total Obliteration (vs Monster/Vehicle)', role: 'attacker', phase: 'shooting', defaultActive: true, description: 'Against MONSTER or VEHICLE: re-roll Hit, Wound, and Damage rolls.', effect: { targetKeyword: ['MONSTER', 'VEHICLE'], hitReroll: 'failed', woundReroll: 'failed', damageReroll: true } },
        ...OATH_ABILITIES
      ],
      weapons: [
        { id: 'erad-melta-rifle', name: 'Melta Rifle', phase: 'shooting', range: '18"', A: '1', skill: 3, S: 9, AP: -4, D: 'D6', count: 2, active: true, abilities: [{ id: 'MELTA', value: 2 }] },
        { id: 'erad-multi-melta', name: 'Multi-Melta', phase: 'shooting', range: '18"', A: '2', skill: 4, S: 10, AP: -4, D: 'D6', count: 1, active: true, abilities: [{ id: 'HEAVY' }, { id: 'MELTA', value: 2 }, { id: 'TWIN-LINKED' }] },
        { id: 'erad-ccw', name: 'Ceramite Fists', phase: 'fighting', range: 'Melee', A: '3', skill: 3, S: 4, AP: 0, D: '1', count: 3, active: true, abilities: [] }
      ]
    },
    {
      id: 'sm-redemptor-dreadnought', name: 'Redemptor Dreadnought', faction: 'Space Marines', pts: 210,
      modelKey: 'redemptor-dreadnought', baseSize: '90mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, damagedAt: 4, stats: { M: '8"', T: 10, Sv: 2, Inv: null, W: 12, Ld: '6+', OC: 4 },
      keywords: ['VEHICLE', 'WALKER', 'IMPERIUM', 'DREADNOUGHT'],
      abilities: [
        { id: 'duty-eternal-11th', name: 'Duty Eternal (-1 Wound if S > T)', role: 'defender', phase: 'both', defaultActive: true, description: '11th Ed: If incoming Strength > Toughness, subtract 1 from the Wound roll.', effect: { woundModIfSGtT: -1 } },
        ...OATH_ABILITIES
      ],
      weapons: [
        {id: "fragstorm-grenade-launchers-shooting", name: "Fragstorm Grenade Launchers", phase: "shooting", range: "18\"", A: "6", skill: 3, S: 4, AP: -1, D: "1", count: 0, active: false, abilities: [{id: "BLAST", value: 2}]},
        {id: "heavy-flamer-shooting", name: "Heavy Flamer", phase: "shooting", range: "12\"", A: "3", skill: null, S: 5, AP: -1, D: "1", count: 0, active: false, abilities: [{id: "BLAST", value: 2}, {id: "TORRENT"}]},
        {id: "heavy-onslaught-gatling-cannon-shooting", name: "Heavy Onslaught Gatling Cannon", phase: "shooting", range: "24\"", A: "12", skill: 3, S: 6, AP: -1, D: "1", count: 0, active: false, abilities: [{id: "DEVASTATING WOUNDS", condition: "non-MONSTER/VEHICLE"}, {id: "SUSTAINED HITS", value: 2, condition: "non-MONSTER/VEHICLE"}]},
        {id: "icarus-rocket-pod-shooting", name: "Icarus Rocket Pod", phase: "shooting", range: "24\"", A: "3", skill: 3, S: 6, AP: -1, D: "2", count: 0, active: false, abilities: [{id: "ANTI", keyword: "FLY", value: 2}]},
        {id: "storm-bolters-shooting", name: "Storm Bolters", phase: "shooting", range: "24\"", A: "4", skill: 3, S: 5, AP: -1, D: "1", count: 0, active: false, abilities: [{id: "RAPID FIRE", value: 4}]},
        { id: 'macro-plasma-super', name: 'Macro Plasma — Supercharge', phase: 'shooting', range: '36"', A: 'D3+3', skill: 3, S: 10, AP: -4, D: '3', count: 1, active: true, profileGroup: 'macro-plasma', abilities: [{ id: 'BLAST', value: 1 }, { id: 'HAZARDOUS' }] },
        { id: 'macro-plasma-std', name: 'Macro Plasma — Standard', phase: 'shooting', range: '36"', A: 'D3+3', skill: 3, S: 9, AP: -3, D: '2', count: 1, active: false, profileGroup: 'macro-plasma', abilities: [{ id: 'BLAST', value: 1 }] },
        { id: 'onslaught-gatling', name: 'Onslaught Gatling Cannon', phase: 'shooting', range: '24"', A: '8', skill: 3, S: 5, AP: -1, D: '1', count: 1, active: true, abilities: [{ id: 'DEVASTATING WOUNDS', condition: 'non-MONSTER/VEHICLE' }] },
        { id: 'redemptor-fist', name: 'Redemptor Fist', phase: 'fighting', range: 'Melee', A: '5', skill: 3, S: 12, AP: -3, D: 'D3+3', count: 1, active: true, abilities: [] }
      ]
    },
    {
      id: 'sm-ballistus-dreadnought', name: 'Ballistus Dreadnought', faction: 'Space Marines', pts: 140,
      modelKey: 'ballistus-dreadnought', baseSize: '90mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, damagedAt: 4, stats: { M: '8"', T: 10, Sv: 2, Inv: null, W: 12, Ld: '6+', OC: 4 },
      keywords: ['VEHICLE', 'WALKER', 'IMPERIUM', 'DREADNOUGHT'],
      abilities: [
        { id: 'ballistus-strike', name: 'Ballistus Strike (Ranged [SUSTAINED HITS 1] ≤24")', role: 'attacker', phase: 'shooting', defaultActive: false, description: '11th Ed: This unit\'s ranged attacks that target an enemy unit within 24" of this unit have [SUSTAINED HITS 1].', effect: { grantAbility: { id: 'SUSTAINED HITS', value: 1 } } },
        ...OATH_ABILITIES
      ],
      weapons: [
        { id: 'bal-lascannon', name: 'Ballistus Lascannon', phase: 'shooting', range: '48"', A: '2', skill: 3, S: 12, AP: -3, D: 'D6+1', count: 1, active: true, abilities: [] },
        { id: 'bal-krak', name: 'Ballistus Missile Launcher — Krak', phase: 'shooting', range: '48"', A: '2', skill: 3, S: 10, AP: -2, D: 'D6', count: 1, active: true, profileGroup: 'bal-msl', abilities: [] },
        { id: 'bal-frag', name: 'Ballistus Missile Launcher — Frag', phase: 'shooting', range: '48"', A: '2D6', skill: 3, S: 5, AP: 0, D: '1', count: 1, active: false, profileGroup: 'bal-msl', abilities: [{ id: 'BLAST', value: 1 }] },
        { id: 'bal-sb', name: 'Storm Bolter', phase: 'shooting', range: '24"', A: '2', skill: 3, S: 4, AP: 0, D: '1', count: 1, active: true, abilities: [{ id: 'RAPID FIRE', value: 2 }] },
        { id: 'bal-feet', name: 'Armoured Feet', phase: 'fighting', range: 'Melee', A: '5', skill: 3, S: 7, AP: 0, D: '1', count: 1, active: true, abilities: [] }
      ]
    },
    {
      id: 'sm-gladiator-lancer', name: 'Gladiator Lancer', faction: 'Space Marines', pts: 160,
      modelKey: 'gladiator-tank', baseSize: '100mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, damagedAt: 4, stats: { M: '10"', T: 10, Sv: 3, Inv: null, W: 12, Ld: '6+', OC: 3 },
      keywords: ['VEHICLE', 'SMOKE', 'IMPERIUM', 'GLADIATOR'],
      abilities: [
        { id: 'aquilon-optics', name: 'Aquilon Optics (RR Hit/Wound/Dmg vs Mon/Veh)', role: 'attacker', phase: 'shooting', defaultActive: true, description: '11th Ed: Ranged attacks targeting a MONSTER/VEHICLE unit can re-roll one Hit, one Wound, and one Damage roll.', effect: { targetKeyword: ['MONSTER', 'VEHICLE'], hitReroll: 'ones', woundReroll: 'failed', damageReroll: true } },
        ...OATH_ABILITIES
      ],
      weapons: [
        { id: 'glad-laser', name: 'Lancer Laser Destroyer', phase: 'shooting', range: '72"', A: '2', skill: 3, S: 14, AP: -3, D: 'D6+3', count: 1, active: true, abilities: [{ id: 'HEAVY' }] },
        { id: 'glad-array', name: 'Defensive Array', phase: 'shooting', range: '24"', A: '6', skill: 3, S: 5, AP: -1, D: '1', count: 1, active: true, abilities: [{ id: 'RAPID FIRE', value: 6 }] },
        { id: 'glad-hull', name: 'Armoured Hull', phase: 'fighting', range: 'Melee', A: '3', skill: 4, S: 6, AP: 0, D: '1', count: 1, active: true, abilities: [] }
      ]
    },

    // =========================================================================
    // ORKS (7 — 11th Ed Codex: Orks)
    // =========================================================================
    {
      id: 'ork-boyz', name: 'Ork Boyz', faction: 'Orks', pts: 80,
      modelKey: 'ork-boyz', baseSize: '32mm', editionTag: '11th Ed Codex: Orks', lastUpdated: '2026-12-09',
      models: 10, stats: { M: '6"', T: 5, Sv: 5, Inv: null, W: 1, Ld: '7+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE', 'MOB', 'GRENADES', 'ORKS'],
      abilities: [
        { id: 'tide-of-muscle', name: 'Tide of Muscle (Charge → Lethal Hits)', role: 'attacker', phase: 'fighting', defaultActive: true, requiresCharge: true, description: 'Melee attacks gain [LETHAL HITS] on Charge.', effect: { grantAbility: { id: 'LETHAL HITS' } } },
        { id: 'ammo-runts', name: 'Ammo Runts (+1 Hit Shooting)', role: 'attacker', phase: 'shooting', defaultActive: false, description: 'Once per battle: +1 to Hit in Shooting.', effect: { hitMod: 1 } },
        WAAAGH_DEF_ABILITY
      ],
      weapons: [
        {id: "big-shoota-shooting", name: "Big Shoota", phase: "shooting", range: "36\"", A: "3", skill: 5, S: 4, AP: 0, D: "1", count: 0, active: false, abilities: [{id: "LETHAL HITS", condition: "non-MONSTER/VEHICLE"}, {id: "RAPID FIRE", value: 2}]},
        {id: "burna-shooting", name: "Burna", phase: "shooting", range: "12\"", A: "3", skill: null, S: 4, AP: 0, D: "1", count: 0, active: false, abilities: [{id: "BLAST", value: 1}, {id: "TORRENT"}]},
        {id: "big-choppa-fighting", name: "Big Choppa", phase: "fighting", range: "Melee", A: "4", skill: 3, S: 7, AP: -1, D: "2", count: 0, active: false, abilities: [{id: "CLEAVE", value: 2}]},
        {id: "kombi-rokkit-busta-rokkit-shooting", name: "Kombi-rokkit — Busta Rokkit", phase: "shooting", range: '24"', A: "1", skill: 5, S: 10, AP: -2, D: "3", count: 0, active: false, abilities: [], profileGroup: "kombi-rokkit-shooting"},
        {id: "kombi-rokkit-shoota-shooting", name: "Kombi-rokkit — Shoota", phase: "shooting", range: '18"', A: "2", skill: 5, S: 4, AP: 0, D: "1", count: 0, active: false, abilities: [{id: "LETHAL HITS", condition: "non-MONSTER/VEHICLE"}, {id: "RAPID FIRE", value: 1}], profileGroup: "kombi-rokkit-shooting"},
        {id: "kombi-skorcha-shoota-shooting", name: "Kombi-skorcha — Shoota", phase: "shooting", range: '18"', A: "2", skill: 5, S: 4, AP: 0, D: "1", count: 0, active: false, abilities: [{id: "LETHAL HITS", condition: "non-MONSTER/VEHICLE"}, {id: "RAPID FIRE", value: 1}], profileGroup: "kombi-skorcha-shooting"},
        {id: "kombi-skorcha-skorcha-shooting", name: "Kombi-skorcha — Skorcha", phase: "shooting", range: '12"', A: "3", skill: null, S: 5, AP: 0, D: "1", count: 0, active: false, abilities: [{id: "BLAST", value: 1}, {id: "TORRENT"}], profileGroup: "kombi-skorcha-shooting"},
        {id: "kustom-shoota-shooting", name: "Kustom Shoota", phase: "shooting", range: '18"', A: "4", skill: 5, S: 4, AP: 0, D: "1", count: 0, active: false, abilities: [{id: "LETHAL HITS", condition: "non-MONSTER/VEHICLE"}, {id: "RAPID FIRE", value: 2}]},
        {id: "slugga-shooting", name: "Slugga", phase: "shooting", range: '12"', A: "1", skill: 5, S: 4, AP: 0, D: "1", count: 0, active: false, abilities: [{id: "CLOSE-QUARTERS"}, {id: "LETHAL HITS", condition: "non-MONSTER/VEHICLE"}]},
        {id: "kustom-choppa-fighting", name: "Kustom Choppa", phase: "fighting", range: "Melee", A: "4", skill: 3, S: 5, AP: -2, D: "2", count: 0, active: false, abilities: []},
        { id: 'ork-shoota', name: 'Shoota', phase: 'shooting', range: '18"', A: '2', skill: 5, S: 4, AP: 0, D: '1', count: 8, active: true, abilities: [{ id: 'LETHAL HITS', condition: 'non-MONSTER/VEHICLE' }, { id: 'RAPID FIRE', value: 1 }] },
        { id: 'ork-rokkit-blasta', name: 'Rokkit Launcha — Blasta', phase: 'shooting', range: '24"', A: '2', skill: 5, S: 4, AP: 0, D: '1', count: 1, active: true, profileGroup: 'rokkit-launcha', abilities: [{ id: 'BLAST', value: 2 }] },
        { id: 'ork-rokkit-busta', name: 'Rokkit Launcha — Busta', phase: 'shooting', range: '24"', A: '2', skill: 5, S: 10, AP: -2, D: '3', count: 1, active: false, profileGroup: 'rokkit-launcha', abilities: [] },
        { id: 'ork-choppa', name: 'Choppa', phase: 'fighting', range: 'Melee', A: '3', skill: 3, S: 5, AP: -1, D: '1', count: 9, active: true, abilities: [] },
        { id: 'nob-power-klaw', name: 'Power Klaw (Boss Nob)', phase: 'fighting', range: 'Melee', A: '3', skill: 3, S: 10, AP: -2, D: '2', count: 1, active: true, abilities: [] }
      ]
    },
    {
      id: 'ork-nobz', name: 'Nobz', faction: 'Orks', pts: 105,
      modelKey: 'ork-nob', baseSize: '32mm', editionTag: '11th Ed Codex: Orks', lastUpdated: '2026-12-09',
      models: 5, stats: { M: '6"', T: 5, Sv: 4, Inv: null, W: 2, Ld: '7+', OC: 1 },
      keywords: ['INFANTRY', 'GRENADES', 'ORKS'],
      abilities: [WAAAGH_DEF_ABILITY],
      weapons: [
        { id: 'nobz-slugga', name: 'Kustom Shoota', phase: 'shooting', range: '18"', A: '4', skill: 5, S: 4, AP: 0, D: '1', count: 5, active: true, abilities: [{ id: 'RAPID FIRE', value: 2 }] },
        { id: 'nobz-klaw', name: 'Kustom Krumpa', phase: 'fighting', range: 'Melee', A: '3', skill: 4, S: 9, AP: -2, D: '2', count: 5, active: true, profileGroup: 'nobz-melee', abilities: [] },
        { id: 'nobz-choppa', name: 'Big Choppa', phase: 'fighting', range: 'Melee', A: '4', skill: 3, S: 7, AP: -1, D: '2', count: 1, active: false, profileGroup: 'nobz-melee', abilities: [] }
      ]
    },
    {
      id: 'ork-meganobz', name: 'Meganobz', faction: 'Orks', pts: 105,
      modelKey: 'meganob', baseSize: '40mm', editionTag: '11th Ed Codex: Orks', lastUpdated: '2026-12-09',
      models: 3, stats: { M: '5"', T: 6, Sv: 2, Inv: null, W: 3, Ld: '7+', OC: 1 },
      keywords: ['INFANTRY', 'MEGA ARMOUR', 'ORKS'],
      abilities: [WAAAGH_DEF_ABILITY],
      weapons: [
        { id: 'mn-kustom', name: 'Kustom Shoota', phase: 'shooting', range: '18"', A: '4', skill: 5, S: 4, AP: 0, D: '1', count: 3, active: true, abilities: [{ id: 'RAPID FIRE', value: 2 }] },
        { id: 'mn-klaw', name: 'Power Klaw', phase: 'fighting', range: 'Melee', A: '3', skill: 4, S: 9, AP: -2, D: '2', count: 3, active: true, profileGroup: 'mn-melee', abilities: [] },
        { id: 'mn-killsaws', name: 'Twin Killsaws', phase: 'fighting', range: 'Melee', A: '2', skill: 4, S: 12, AP: -3, D: '2', count: 3, active: false, profileGroup: 'mn-melee', abilities: [{ id: 'TWIN-LINKED' }] }
      ]
    },
    {
      id: 'ork-flash-gitz', name: 'Flash Gitz', faction: 'Orks', pts: 80,
      modelKey: 'flash-git', baseSize: '40mm', editionTag: '11th Ed Codex: Orks', lastUpdated: '2026-12-09',
      models: 5, stats: { M: '6"', T: 5, Sv: 4, Inv: null, W: 2, Ld: '7+', OC: 1 },
      keywords: ['INFANTRY', 'GRENADES', 'ORKS'],
      abilities: [
        WAAAGH_DEF_ABILITY
      ],
      weapons: [
        { id: 'fg-snazzgun', name: 'Snazzgun — Dakka', phase: 'shooting', range: '24"', A: '3', skill: 4, S: 6, AP: -1, D: '2', count: 5, active: true, profileGroup: 'fg-snazzgun', abilities: [{ id: 'LETHAL HITS', condition: 'non-MONSTER/VEHICLE' }, { id: 'SUSTAINED HITS', value: 1 }] },
        { id: 'fg-snazzgun-cutta', name: 'Snazzgun — Cutta', phase: 'shooting', range: '12"', A: '1', skill: 4, S: 9, AP: -3, D: 'D3+2', count: 5, active: false, profileGroup: 'fg-snazzgun', abilities: [{ id: 'HAZARDOUS' }, { id: 'MELTA', value: 2 }] },
        { id: 'fg-snazzgun-killshot', name: 'Snazzgun — Kill Shot', phase: 'shooting', range: '36"', A: '2', skill: 4, S: 8, AP: -2, D: '2', count: 5, active: false, profileGroup: 'fg-snazzgun', abilities: [{ id: 'HAZARDOUS' }] },
        { id: 'fg-choppa', name: 'Choppa', phase: 'fighting', range: 'Melee', A: '4', skill: 3, S: 5, AP: -1, D: '1', count: 5, active: true, abilities: [] }
      ]
    },
    {
      id: 'ork-deff-dread', name: 'Deff Dread', faction: 'Orks', pts: 120,
      modelKey: 'deff-dread', baseSize: '60mm', editionTag: '11th Ed Codex: Orks', lastUpdated: '2026-12-09',
      models: 1, stats: { M: '8"', T: 9, Sv: 2, Inv: null, W: 8, Ld: '7+', OC: 3 },
      keywords: ['VEHICLE', 'WALKER', 'ORKS'],
      abilities: [WAAAGH_DEF_ABILITY],
      weapons: [
        { id: 'dd-skorcha', name: 'Skorcha', phase: 'shooting', range: '12"', A: 'D6', skill: null, S: 5, AP: -1, D: '1', count: 1, active: true, abilities: [{ id: 'IGNORES COVER' }, { id: 'TORRENT' }] },
        { id: 'dd-kmb', name: 'Kustom Mega-Blasta', phase: 'shooting', range: '24"', A: '3', skill: 5, S: 9, AP: -2, D: 'D6', count: 1, active: true, abilities: [{ id: 'HAZARDOUS' }] },
        { id: 'dd-klaw', name: 'Dread Klaw (×2)', phase: 'fighting', range: 'Melee', A: '5', skill: 3, S: 12, AP: -2, D: '3', count: 1, active: true, abilities: [] }
      ]
    },
    {
      id: 'ork-warboss', name: 'Warboss', faction: 'Orks', pts: 75,
      modelKey: 'ork-warboss', baseSize: '40mm', editionTag: '11th Ed Codex: Orks', lastUpdated: '2026-12-09',
      models: 1, stats: { M: '6"', T: 6, Sv: 4, Inv: null, W: 6, Ld: '6+', OC: 1 },
      keywords: ['INFANTRY', 'CHARACTER', 'GRENADES', 'WARBOSS', 'ORKS'],
      abilities: [
        { id: 'might-is-right', name: 'Might Is Right (Charge: +3 A, +2 S)', role: 'attacker', phase: 'fighting', defaultActive: true, requiresCharge: true, description: 'On Charge: +3 Attacks and +2 Strength in melee.', effect: { attacksMod: 3, strengthMod: 2 } },
        { id: 'boss-ammo-runt', name: 'Boss\' Ammo Runt (+1 Hit Shooting)', role: 'attacker', phase: 'shooting', defaultActive: false, description: 'Once per battle: +1 to Hit in Shooting.', effect: { hitMod: 1 } },
        WAAAGH_DEF_ABILITY
      ],
      weapons: [
        { id: 'wb-kombi', name: 'Kustom Shoota', phase: 'shooting', range: '18"', A: '4', skill: 5, S: 4, AP: 0, D: '1', count: 1, active: true, abilities: [{ id: 'RAPID FIRE', value: 2 }] },
        { id: 'wb-kombi-rokkit', name: 'Kombi-rokkit', phase: 'shooting', range: '24"', A: '1', skill: 5, S: 10, AP: -2, D: '3', count: 0, active: false, abilities: [] },
        { id: 'wb-kombi-skorcha', name: 'Kombi-skorcha', phase: 'shooting', range: '12"', A: 'D6', skill: null, S: 5, AP: -1, D: '1', count: 0, active: false, abilities: [{ id: 'IGNORES COVER' }, { id: 'TORRENT' }] },
        { id: 'wb-power-klaw', name: 'Power Klaw', phase: 'fighting', range: 'Melee', A: '6', skill: 2, S: 12, AP: -2, D: '2', count: 1, active: true, profileGroup: 'wb-melee', abilities: [] },
        { id: 'wb-kustom-choppa', name: 'Kustom Choppa', phase: 'fighting', range: 'Melee', A: '6', skill: 2, S: 7, AP: -2, D: '2', count: 1, active: false, profileGroup: 'wb-melee', abilities: [{ id: 'CLEAVE', value: 2 }] }
      ]
    },
    {
      id: 'ork-ghazghkull', name: 'Ghazghkull Thraka', faction: 'Orks', pts: 290,
      modelKey: 'ghazghkull', baseSize: '80mm', editionTag: '11th Ed Codex: Orks', lastUpdated: '2026-12-09',
      models: 1, stats: { M: '8"', T: 10, Sv: 2, Inv: 4, W: 16, Ld: '6+', OC: 4 },
      keywords: ['INFANTRY', 'CHARACTER', 'EPIC HERO', 'WARBOSS', 'ORKS'],
      abilities: [
        { id: 'prophet-great-waaagh', name: 'Prophet of da Great Waaagh! (+1 Hit & +1 Wound Melee)', role: 'attacker', phase: 'fighting', defaultActive: true, description: 'Aura (6"): +1 Hit and +1 Wound in melee.', effect: { hitMod: 1, woundMod: 1 } }
      ],
      weapons: [
        { id: 'morks-roar-aimed', name: 'Mork\'s Roar — Aimed', phase: 'shooting', range: '36"', A: '12', skill: 5, S: 6, AP: -1, D: '1', count: 1, active: true, profileGroup: 'morks-roar', abilities: [{ id: 'LETHAL HITS', condition: 'non-MONSTER/VEHICLE' }, { id: 'RAPID FIRE', value: 4 }] },
        { id: 'morks-roar-pb', name: 'Mork\'s Roar — Point Blank', phase: 'shooting', range: '9"', A: '2D6+2', skill: null, S: 6, AP: -1, D: '1', count: 1, active: false, profileGroup: 'morks-roar', abilities: [{ id: 'CLOSE-QUARTERS' }, { id: 'TORRENT' }] },
        { id: 'gorks-klaw', name: 'Gork\'s Klaw', phase: 'fighting', range: 'Melee', A: '7', skill: 2, S: 14, AP: -3, D: '4', count: 1, active: true, abilities: [{ id: 'CLEAVE', value: 2 }, { id: 'DEVASTATING WOUNDS' }] },
        { id: 'adamantine-eadbutt', name: 'Adamantine \'Eadbutt', phase: 'fighting', range: 'Melee', A: '1', skill: 2, S: 14, AP: -2, D: 'D3+3', count: 1, active: true, abilities: [{ id: 'DEVASTATING WOUNDS' }, { id: 'EXTRA ATTACKS' }, { id: 'PRECISION' }] }
      ]
    },

    // =========================================================================
    // CHAOS SPACE MARINES (4)
    // =========================================================================
    {
      id: 'csm-legionaries', name: 'Legionaries', faction: 'Chaos Space Marines', pts: 90,
      modelKey: 'csm-legionaries', baseSize: '32mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 5, stats: { M: '6"', T: 5, Sv: 3, Inv: null, W: 2, Ld: '6+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE', 'CHAOS', 'GRENADES', 'HERETIC ASTARTES'],
      abilities: [
        ...DARK_PACT_ABILITIES,
        { id: 'veterans-long-war', name: 'Veterans of the Long War (Re-roll Wound)', role: 'attacker', phase: 'fighting', defaultActive: true, description: 'Melee re-rolls Wound 1s (full Wound re-rolls on objective).', effect: { woundReroll: 'failed' } }
      ],
      weapons: [
        { id: 'csm-boltgun', name: 'Boltgun', phase: 'shooting', range: '24"', A: '2', skill: 3, S: 5, AP: -1, D: '1', count: 0, active: false, abilities: [] },
        { id: 'csm-bolt-pistol', name: 'Bolt Pistol', phase: 'shooting', range: '12"', A: '1', skill: 3, S: 4, AP: 0, D: '1', count: 4, active: true, abilities: [{ id: 'CLOSE-QUARTERS' }] },
        { id: 'csm-plasma-super', name: 'Plasma Gun — Supercharge', phase: 'shooting', range: '24"', A: '1', skill: 3, S: 8, AP: -3, D: '2', count: 0, active: false, profileGroup: 'csm-plasma', abilities: [{ id: 'HAZARDOUS' }, { id: 'RAPID FIRE', value: 1 }] },
        { id: 'csm-plasma-std', name: 'Plasma Gun — Standard', phase: 'shooting', range: '24"', A: '1', skill: 3, S: 7, AP: -2, D: '1', count: 0, active: false, profileGroup: 'csm-plasma', abilities: [{ id: 'RAPID FIRE', value: 1 }] },
        { id: 'csm-lascannon', name: 'Lascannon', phase: 'shooting', range: '48"', A: '1', skill: 4, S: 12, AP: -3, D: 'D6+1', count: 1, active: true, abilities: [{ id: 'HEAVY' }] },
        { id: 'csm-chainsword', name: 'Astartes Chainsword', phase: 'fighting', range: 'Melee', A: '4', skill: 3, S: 5, AP: -1, D: '1', count: 2, active: true, abilities: [] },
        { id: 'csm-heavy-melee', name: 'Heavy Melee Weapon', phase: 'fighting', range: 'Melee', A: '3', skill: 3, S: 8, AP: -2, D: '2', count: 2, active: true, abilities: [] }
      ]
    },
    {
      id: 'csm-chosen', name: 'Chosen', faction: 'Chaos Space Marines', pts: 125,
      modelKey: 'csm-chosen', baseSize: '32mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 5, stats: { M: '6"', T: 5, Sv: 3, Inv: null, W: 3, Ld: '6+', OC: 1 },
      keywords: ['INFANTRY', 'CHAOS', 'GRENADES', 'HERETIC ASTARTES'],
      abilities: [...DARK_PACT_ABILITIES],
      weapons: [
        { id: 'ch-combi', name: 'Combi-Weapon', phase: 'shooting', range: '24"', A: '1', skill: 4, S: 4, AP: 0, D: '1', count: 2, active: true, abilities: [{ id: 'ANTI', keyword: 'INFANTRY', value: 4 }, { id: 'DEVASTATING WOUNDS' }, { id: 'RAPID FIRE', value: 1 }] },
        { id: 'ch-boltgun', name: 'Boltgun', phase: 'shooting', range: '24"', A: '2', skill: 3, S: 5, AP: -1, D: '1', count: 3, active: true, abilities: [] },
        { id: 'ch-accursed', name: 'Accursed Weapon', phase: 'fighting', range: 'Melee', A: '4', skill: 3, S: 5, AP: -2, D: '1', count: 3, active: true, abilities: [] },
        { id: 'ch-paired', name: 'Paired Accursed Weapons', phase: 'fighting', range: 'Melee', A: '5', skill: 3, S: 5, AP: -2, D: '1', count: 1, active: true, abilities: [{ id: 'TWIN-LINKED' }] },
        { id: 'ch-pf', name: 'Power Fist', phase: 'fighting', range: 'Melee', A: '4', skill: 3, S: 8, AP: -2, D: '2', count: 1, active: true, abilities: [] }
      ]
    },
    {
      id: 'csm-forgefiend', name: 'Forgefiend', faction: 'Chaos Space Marines', pts: 180,
      modelKey: 'forgefiend', baseSize: '120×92mm Oval', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, damagedAt: 4, stats: { M: '8"', T: 10, Sv: 3, Inv: 5, W: 14, Ld: '6+', OC: 3 },
      keywords: ['VEHICLE', 'WALKER', 'CHAOS', 'DAEMON', 'HERETIC ASTARTES'],
      abilities: [
        ...DARK_PACT_ABILITIES
      ],
      weapons: [
        { id: 'ff-ecto', name: 'Ectoplasma Cannon (×3)', phase: 'shooting', range: '36"', A: 'D3', skill: 4, S: 10, AP: -3, D: '3', count: 3, active: true, profileGroup: 'ff-guns', abilities: [{ id: 'BLAST', value: 1 }, { id: 'RAPID FIRE', value: 1 }] },
        { id: 'ff-hades', name: 'Hades Autocannon (×2)', phase: 'shooting', range: '36"', A: '6', skill: 4, S: 8, AP: -1, D: '2', count: 2, active: false, profileGroup: 'ff-guns', abilities: [{ id: 'RAPID FIRE', value: 4 }] },
        { id: 'ff-limbs', name: 'Armoured Limbs', phase: 'fighting', range: 'Melee', A: '2', skill: 3, S: 6, AP: 0, D: '1', count: 1, active: true, abilities: [] },
        { id: 'ff-claws', name: 'Forgefiend Jaws', phase: 'fighting', range: 'Melee', A: '5', skill: 3, S: 7, AP: 0, D: '2', count: 0, active: false, abilities: [] }
      ]
    },
    {
      id: 'csm-abaddon', name: 'Abaddon the Despoiler', faction: 'Chaos Space Marines', pts: 280,
      modelKey: 'abaddon', baseSize: '60mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, stats: { M: '5"', T: 6, Sv: 2, Inv: 4, W: 9, Ld: '5+', OC: 4 },
      keywords: ['INFANTRY', 'CHARACTER', 'EPIC HERO', 'TERMINATOR', 'CHAOS', 'HERETIC ASTARTES'],
      abilities: [
        ...DARK_PACT_ABILITIES
      ],
      weapons: [
        { id: 'ab-talon-shoot', name: 'Talon of Horus (Ranged)', phase: 'shooting', range: '24"', A: '4', skill: 2, S: 5, AP: -1, D: '2', count: 1, active: true, abilities: [{ id: 'SUSTAINED HITS', value: 1 }] },
        { id: 'ab-drachnyen', name: 'Drach\'nyen', phase: 'fighting', range: 'Melee', A: '8', skill: 2, S: 14, AP: -4, D: '3', count: 1, active: true, profileGroup: 'ab-melee', abilities: [{ id: 'DEVASTATING WOUNDS' }] },
        { id: 'ab-talon-melee', name: 'Talon of Horus (Melee)', phase: 'fighting', range: 'Melee', A: '14', skill: 2, S: 7, AP: -3, D: '1', count: 1, active: false, profileGroup: 'ab-melee', abilities: [{ id: 'DEVASTATING WOUNDS' }] }
      ]
    },

    // =========================================================================
    // WORLD EATERS (2)
    // =========================================================================
    {
      id: 'we-berzerkers', name: 'Khorne Berzerkers', faction: 'World Eaters', pts: 90,
      modelKey: 'berzerker', baseSize: '32mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 5, stats: { M: '8"', T: 5, Sv: 3, Inv: null, W: 2, Ld: '6+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE', 'CHAOS', 'KHORNE', 'GRENADES'],
      abilities: [],
      weapons: [
        { id: 'we-bp', name: 'Bolt Pistol', phase: 'shooting', range: '12"', A: '1', skill: 4, S: 5, AP: -1, D: '1', count: 4, active: true, abilities: [{ id: 'CLOSE-QUARTERS' }] },
        { id: 'we-plasma', name: 'Plasma Pistol — Supercharge', phase: 'shooting', range: '12"', A: '1', skill: 4, S: 8, AP: -3, D: '2', count: 1, active: true, profileGroup: 'we-plasma', abilities: [{ id: 'CLOSE-QUARTERS' }, { id: 'HAZARDOUS' }] },
        { id: 'we-plasma-std', name: 'Plasma Pistol — Standard', phase: 'shooting', range: '12"', A: '1', skill: 4, S: 7, AP: -2, D: '1', count: 1, active: false, profileGroup: 'we-plasma', abilities: [{ id: 'CLOSE-QUARTERS' }] },
        { id: 'we-chainblade', name: 'Berzerker Chainblade', phase: 'fighting', range: 'Melee', A: '4', skill: 3, S: 5, AP: -1, D: '1', count: 4, active: true, abilities: [] },
        { id: 'we-evisc', name: 'Khornate Eviscerator', phase: 'fighting', range: 'Melee', A: '3', skill: 3, S: 8, AP: -2, D: '2', count: 1, active: true, abilities: [] }
      ]
    },
    {
      id: 'we-angron', name: 'Angron', faction: 'World Eaters', pts: 415,
      modelKey: 'daemon-primarch-red', baseSize: '100mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, damagedAt: 6, stats: { M: '14"', T: 11, Sv: 2, Inv: 4, W: 16, Ld: '5+', OC: 6 },
      keywords: ['MONSTER', 'FLY', 'CHARACTER', 'EPIC HERO', 'CHAOS', 'KHORNE', 'DAEMON', 'PRIMARCH', 'ANGRON'],
      factionKeywords: ['WORLD EATERS'],
      abilities: [],
      weapons: [
        { id: 'ang-strike', name: 'Samni\'arius & Spinegrinder — Strike', phase: 'fighting', range: 'Melee', A: '8', skill: 2, S: 16, AP: -4, D: 'D6+2', count: 1, active: true, profileGroup: 'angron-melee', abilities: [] },
        { id: 'ang-sweep', name: 'Samni\'arius & Spinegrinder — Sweep', phase: 'fighting', range: 'Melee', A: '18', skill: 2, S: 8, AP: -2, D: '2', count: 1, active: false, profileGroup: 'angron-melee', abilities: [] }
      ]
    },

    // =========================================================================
    // DEATH GUARD (2)
    // =========================================================================
    {
      id: 'dg-plague-marines', name: 'Plague Marines', faction: 'Death Guard', pts: 90,
      modelKey: 'plague-marine', baseSize: '32mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 5, stats: { M: '5"', T: 5, Sv: 3, Inv: null, W: 2, Ld: '6+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE', 'CHAOS', 'NURGLE', 'GRENADES'],
      abilities: [],
      weapons: [
        {id: "meltagun-shooting", name: "Meltagun", phase: "shooting", range: "12\"", A: "1", skill: 3, S: 9, AP: -4, D: "D6", count: 0, active: false, abilities: [{id: "MELTA", value: 2}]},
        {id: "plague-belcher-shooting", name: "Plague belcher", phase: "shooting", range: "12\"", A: "D6", skill: null, S: 4, AP: 0, D: "1", count: 0, active: false, abilities: [{id: "ANTI", keyword: "INFANTRY", value: 4}, {id: "IGNORES COVER"}, {id: "TORRENT"}]},
        {id: "plasma-gun-standard-shooting", name: "Plasma gun — standard", phase: "shooting", range: "24\"", A: "1", skill: 3, S: 7, AP: -2, D: "1", count: 0, active: false, abilities: [{id: "RAPID FIRE", value: 1}], profileGroup: "plasma-gun-shooting"},
        {id: "plasma-gun-supercharge-shooting", name: "Plasma gun — supercharge", phase: "shooting", range: "24\"", A: "1", skill: 3, S: 8, AP: -3, D: "2", count: 0, active: false, abilities: [{id: "HAZARDOUS"}, {id: "RAPID FIRE", value: 1}], profileGroup: "plasma-gun-shooting"},
        {id: "bolt-pistol-shooting", name: "Bolt pistol", phase: "shooting", range: '12"', A: "1", skill: 3, S: 5, AP: -1, D: "1", count: 0, active: false, abilities: [{id: "LETHAL HITS"}, {id: "CLOSE-QUARTERS"}]},
        {id: "plasma-pistol-standard-shooting", name: "Plasma pistol — standard", phase: "shooting", range: '12"', A: "1", skill: 3, S: 7, AP: -2, D: "1", count: 0, active: false, abilities: [{id: "CLOSE-QUARTERS"}], profileGroup: "plasma-pistol-shooting"},
        {id: "plasma-pistol-supercharge-shooting", name: "Plasma pistol — supercharge", phase: "shooting", range: '12"', A: "1", skill: 3, S: 8, AP: -3, D: "2", count: 0, active: false, abilities: [{id: "HAZARDOUS"}, {id: "CLOSE-QUARTERS"}], profileGroup: "plasma-pistol-shooting"},
        {id: "plague-knives-fighting", name: "Plague knives", phase: "fighting", range: "Melee", A: "3", skill: 3, S: 5, AP: -1, D: "1", count: 0, active: false, abilities: [{id: "LETHAL HITS"}]},
        {id: "power-fist-fighting", name: "Power fist", phase: "fighting", range: "Melee", A: "3", skill: 3, S: 8, AP: -2, D: "2", count: 0, active: false, abilities: [{id: "LETHAL HITS"}]},
        { id: 'dg-boltgun', name: 'Boltgun', phase: 'shooting', range: '24"', A: '2', skill: 3, S: 5, AP: -1, D: '1', count: 1, active: true, abilities: [{ id: 'LETHAL HITS' }] },
        { id: 'dg-blight', name: 'Blight Launcher', phase: 'shooting', range: '24"', A: '2', skill: 3, S: 6, AP: -1, D: '2', count: 1, active: true, abilities: [{ id: 'LETHAL HITS' }] },
        { id: 'dg-spewer', name: 'Plague Spewer', phase: 'shooting', range: '12"', A: 'D6', skill: null, S: 5, AP: -1, D: '1', count: 1, active: true, abilities: [{ id: 'ANTI', keyword: 'INFANTRY', value: 2 }, { id: 'IGNORES COVER' }, { id: 'TORRENT' }] },
        { id: 'dg-heavy-pw', name: 'Heavy Plague Weapon', phase: 'fighting', range: 'Melee', A: '3', skill: 4, S: 8, AP: -2, D: '2', count: 2, active: true, abilities: [{ id: 'LETHAL HITS' }] },
        { id: 'dg-bubotic', name: 'Bubotic Weapons', phase: 'fighting', range: 'Melee', A: '4', skill: 3, S: 5, AP: -2, D: '1', count: 1, active: true, abilities: [{ id: 'LETHAL HITS' }] }
      ]
    },
    {
      id: 'dg-mortarion', name: 'Mortarion', faction: 'Death Guard', pts: 300,
      modelKey: 'daemon-primarch-green', baseSize: '100mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, damagedAt: 6, stats: { M: '8"', T: 12, Sv: 2, Inv: 4, Fnp: 5, W: 16, Ld: '5+', OC: 6 },
      keywords: ['MONSTER', 'FLY', 'PSYKER', 'CHARACTER', 'EPIC HERO', 'CHAOS', 'NURGLE', 'DAEMON', 'PRIMARCH'],
      abilities: [
        { id: 'mort-fnp', name: 'Resilient Primarch (5+ Feel No Pain)', role: 'defender', phase: 'both', defaultActive: true, description: 'Built-in 5+ Feel No Pain.', effect: { grantFnp: 5 } }
      ],
      weapons: [
        { id: 'mort-lantern', name: 'The Lantern', phase: 'shooting', range: '18"', A: '1', skill: 2, S: 9, AP: -3, D: '3', count: 1, active: true, abilities: [{ id: 'CLOSE-QUARTERS' }, { id: 'SUSTAINED HITS', value: 1 }] },
        { id: 'mort-rot', name: 'Rotwind', phase: 'shooting', range: '18"', A: 'D6+3', skill: 2, S: 7, AP: -2, D: '1', count: 1, active: true, abilities: [{ id: 'BLAST', value: 1 }, { id: 'DEVASTATING WOUNDS' }, { id: 'LETHAL HITS' }, { id: 'PSYCHIC' }] },
        { id: 'mort-strike', name: 'Silence — Strike', phase: 'fighting', range: 'Melee', A: '5', skill: 2, S: 14, AP: -3, D: '4', count: 1, active: true, profileGroup: 'mort-melee', abilities: [{ id: 'LETHAL HITS' }] },
        { id: 'mort-sweep', name: 'Silence — Sweep', phase: 'fighting', range: 'Melee', A: '15', skill: 2, S: 7, AP: -1, D: '1', count: 1, active: false, profileGroup: 'mort-melee', abilities: [{ id: 'LETHAL HITS' }] }
      ]
    },

    // =========================================================================
    // THOUSAND SONS (2)
    // =========================================================================
    {
      id: 'ts-rubric-marines', name: 'Rubric Marines', faction: 'Thousand Sons', pts: 105,
      modelKey: 'rubric-marine', baseSize: '32mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 5, stats: { M: '6"', T: 4, Sv: 3, Inv: 5, W: 2, Ld: '6+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE', 'CHAOS', 'TZEENTCH', 'PSYKER', 'RUBRICAE'],
      abilities: [
        { id: 'ts-bring-change', name: 'Bringers of Change (Re-roll Wound 1s / Full on Obj)', role: 'attacker', phase: 'both', defaultActive: true, description: 'Re-roll Wound rolls of 1 (full Wound re-rolls if target on objective).', effect: { woundReroll: 'failed' } }
      ],
      weapons: [
        { id: 'ts-warpflamer', name: 'Warpflamer', phase: 'shooting', range: '12"', A: 'D6', skill: null, S: 4, AP: -1, D: '1', count: 3, active: true, abilities: [{ id: 'IGNORES COVER' }, { id: 'TORRENT' }] },
        { id: 'ts-soulreaper', name: 'Soulreaper Cannon', phase: 'shooting', range: '24"', A: '6', skill: 3, S: 6, AP: -2, D: '1', count: 1, active: true, abilities: [{ id: 'DEVASTATING WOUNDS' }] },
        { id: 'ts-malefic', name: 'Malefic Curse (Aspiring Sorcerer)', phase: 'shooting', range: '24"', A: '3', skill: 3, S: 4, AP: -3, D: '1', count: 1, active: true, abilities: [{ id: 'ANTI', keyword: 'INFANTRY', value: 4 }, { id: 'DEVASTATING WOUNDS' }, { id: 'PSYCHIC' }] },
        { id: 'ts-boltgun', name: 'Inferno Boltgun', phase: 'shooting', range: '24"', A: '2', skill: 3, S: 5, AP: -2, D: '1', count: 4, active: false, abilities: [] },
        { id: 'ts-ccw', name: 'Close Combat Weapon', phase: 'fighting', range: 'Melee', A: '2', skill: 3, S: 5, AP: 0, D: '1', count: 4, active: true, abilities: [] },
        { id: 'ts-force', name: 'Force Weapon (Sorcerer)', phase: 'fighting', range: 'Melee', A: '3', skill: 3, S: 6, AP: -1, D: 'D3', count: 1, active: true, abilities: [{ id: 'PSYCHIC' }] }
      ]
    },
    {
      id: 'ts-magnus', name: 'Magnus the Red', faction: 'Thousand Sons', pts: 440,
      modelKey: 'daemon-primarch-blue', baseSize: '100mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, damagedAt: 6, stats: { M: '14"', T: 11, Sv: 2, Inv: 4, W: 16, Ld: '5+', OC: 6 },
      keywords: ['MONSTER', 'FLY', 'PSYKER', 'CHARACTER', 'EPIC HERO', 'CHAOS', 'TZEENTCH', 'DAEMON', 'PRIMARCH'],
      abilities: [],
      weapons: [
        { id: 'mag-gaze', name: 'Gaze of Magnus', phase: 'shooting', range: '24"', A: '3D3', skill: 2, S: 11, AP: -2, D: '3', count: 1, active: true, abilities: [{ id: 'DEVASTATING WOUNDS' }, { id: 'PSYCHIC' }] },
        { id: 'mag-firestorm', name: 'Tzeentch\'s Firestorm', phase: 'shooting', range: '24"', A: 'D6+3', skill: 2, S: 5, AP: -1, D: '2', count: 1, active: true, abilities: [{ id: 'BLAST', value: 1 }, { id: 'PSYCHIC' }] },
        { id: 'mag-strike', name: 'Blade of Magnus — Strike', phase: 'fighting', range: 'Melee', A: '7', skill: 2, S: 16, AP: -3, D: '3', count: 1, active: true, profileGroup: 'mag-melee', abilities: [{ id: 'DEVASTATING WOUNDS' }, { id: 'PSYCHIC' }] },
        { id: 'mag-sweep', name: 'Blade of Magnus — Sweep', phase: 'fighting', range: 'Melee', A: '14', skill: 2, S: 8, AP: -1, D: '2', count: 1, active: false, profileGroup: 'mag-melee', abilities: [{ id: 'PSYCHIC' }] }
      ]
    },

    // =========================================================================
    // ADEPTUS CUSTODES (2)
    // =========================================================================
    {
      id: 'custodes-guard', name: 'Custodian Guard', searchAliases: ['Custodian Guard Sodality'], faction: 'Adeptus Custodes', pts: 230,
      modelKey: 'custodian-guard', baseSize: '40mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 3, stats: { M: '8"', T: 7, Sv: 2, Inv: 4, W: 5, Ld: '6+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE', 'IMPERIUM', 'ADEPTUS CUSTODES'],
      abilities: [
        { id: 'impenetrable-defence', name: 'Impenetrable Defence (Obj → Sustained 1)', role: 'attacker', phase: 'both', defaultActive: false, description: 'Attacks gain [SUSTAINED HITS 1 (non-MONSTER/VEHICLE)] on objectives.', effect: { grantAbility: { id: 'SUSTAINED HITS', value: 1, condition: 'non-MONSTER/VEHICLE' } } },
        { id: 'martial-katah-sustained', name: 'Martial Ka\'tah — Dacatarai (Sustained 1)', role: 'attacker', phase: 'fighting', defaultActive: true, description: 'Melee gains [SUSTAINED HITS 1].', effect: { grantAbility: { id: 'SUSTAINED HITS', value: 1 } } },
        { id: 'martial-katah-lethal', name: 'Martial Ka\'tah — Rendax (Lethal Hits)', role: 'attacker', phase: 'fighting', defaultActive: false, description: 'Melee gains [LETHAL HITS].', effect: { grantAbility: { id: 'LETHAL HITS' } } }
      ],
      weapons: [
        { id: 'guardian-spear-ranged', name: 'Guardian Spear (Ranged)', phase: 'shooting', range: '24"', A: '2', skill: 2, S: 5, AP: -1, D: '2', count: 3, active: true, abilities: [{ id: 'ASSAULT' }, { id: 'RAPID FIRE', value: 2 }] },
        { id: 'guardian-spear-melee', name: 'Guardian Spear (Melee)', phase: 'fighting', range: 'Melee', A: '6', skill: 2, S: 8, AP: -2, D: '2', count: 3, active: true, abilities: [] }
      ]
    },
    {
      id: 'custodes-allarus', name: 'Allarus Custodians', faction: 'Adeptus Custodes', pts: 195,
      modelKey: 'allarus-custodian', baseSize: '40mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 3, stats: { M: '5"', T: 7, Sv: 2, Inv: 4, W: 4, Ld: '6+', OC: 2 },
      keywords: ['INFANTRY', 'TERMINATOR', 'IMPERIUM', 'ADEPTUS CUSTODES'],
      abilities: [],
      weapons: [
        { id: 'all-balistus', name: 'Balistus Grenade Launcher', phase: 'shooting', range: '18"', A: 'D6', skill: 2, S: 4, AP: -1, D: '1', count: 3, active: true, abilities: [{ id: 'BLAST', value: 1 }] },
        { id: 'all-spear-r', name: 'Guardian Spear (Ranged)', phase: 'shooting', range: '24"', A: '2', skill: 2, S: 4, AP: -1, D: '2', count: 3, active: true, abilities: [{ id: 'ASSAULT' }] },
        { id: 'all-spear-m', name: 'Guardian Spear (Melee)', phase: 'fighting', range: 'Melee', A: '5', skill: 2, S: 7, AP: -2, D: '2', count: 3, active: true, profileGroup: 'all-melee', abilities: [] },
        { id: 'all-axe', name: 'Castellan Axe', phase: 'fighting', range: 'Melee', A: '4', skill: 2, S: 9, AP: -1, D: '3', count: 3, active: false, profileGroup: 'all-melee', abilities: [] }
      ]
    },

    // =========================================================================
    // GREY KNIGHTS (2)
    // =========================================================================
    {
      id: 'gk-terminators', name: 'Brotherhood Terminators', faction: 'Grey Knights', pts: 210,
      modelKey: 'grey-knight-term', baseSize: '40mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 5, stats: { M: '5"', T: 5, Sv: 2, Inv: 4, W: 3, Ld: '6+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE', 'PSYKER', 'TERMINATOR', 'IMPERIUM', 'GREY KNIGHTS'],
      abilities: [
        { id: 'gk-hammerhand', name: 'Hammerhand (Charge → Lethal Hits)', role: 'attacker', phase: 'fighting', defaultActive: true, requiresCharge: true, description: 'On Charge: melee weapons gain [LETHAL HITS].', effect: { grantAbility: { id: 'LETHAL HITS' } } }
      ],
      weapons: [
        { id: 'gk-sb', name: 'Storm Bolter', phase: 'shooting', range: '24"', A: '2', skill: 3, S: 4, AP: 0, D: '1', count: 4, active: true, abilities: [{ id: 'RAPID FIRE', value: 2 }] },
        { id: 'gk-psycannon', name: 'Psycannon', phase: 'shooting', range: '24"', A: '3', skill: 3, S: 8, AP: -1, D: '2', count: 1, active: true, abilities: [{ id: 'PSYCHIC' }] },
        { id: 'gk-nemesis', name: 'Nemesis Force Weapon', phase: 'fighting', range: 'Melee', A: '4', skill: 3, S: 6, AP: -2, D: '2', count: 5, active: true, abilities: [{ id: 'PSYCHIC' }] }
      ]
    },
    {
      id: 'gk-dreadknight', name: 'Nemesis Dreadknight', faction: 'Grey Knights', pts: 205,
      modelKey: 'dreadknight', baseSize: '120×92mm Oval', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, damagedAt: 4, stats: { M: '8"', T: 9, Sv: 2, Inv: 4, W: 13, Ld: '6+', OC: 4 },
      keywords: ['VEHICLE', 'WALKER', 'PSYKER', 'IMPERIUM', 'GREY KNIGHTS'],
      abilities: [],
      weapons: [
        { id: 'ndk-psycannon', name: 'Heavy Psycannon', phase: 'shooting', range: '24"', A: '6', skill: 3, S: 10, AP: -2, D: '3', count: 1, active: true, abilities: [{ id: 'IGNORES COVER' }, { id: 'PSYCHIC' }] },
        { id: 'ndk-incinerator', name: 'Heavy Incinerator', phase: 'shooting', range: '18"', A: '2D6', skill: null, S: 6, AP: -1, D: '1', count: 1, active: true, abilities: [{ id: 'IGNORES COVER' }, { id: 'TORRENT' }] },
        { id: 'ndk-hammer', name: 'Nemesis Daemon Greathammer', phase: 'fighting', range: 'Melee', A: '5', skill: 3, S: 14, AP: -3, D: 'D6+1', count: 1, active: true, profileGroup: 'ndk-m', abilities: [{ id: 'PSYCHIC' }] },
        { id: 'ndk-sword-strike', name: 'Nemesis Greatsword — Strike', phase: 'fighting', range: 'Melee', A: '5', skill: 2, S: 10, AP: -2, D: 'D6', count: 1, active: false, profileGroup: 'ndk-m', abilities: [{ id: 'PSYCHIC' }] },
        { id: 'ndk-sword-sweep', name: 'Nemesis Greatsword — Sweep', phase: 'fighting', range: 'Melee', A: '10', skill: 2, S: 5, AP: -1, D: '1', count: 1, active: false, profileGroup: 'ndk-m', abilities: [{ id: 'PSYCHIC' }] }
      ]
    },

    // =========================================================================
    // ASTRA MILITARUM (3)
    // =========================================================================
    {
      id: 'am-cadian-shock', name: 'Cadian Shock Troops', faction: 'Astra Militarum', pts: 60,
      modelKey: 'guardsman', baseSize: '25mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 10, stats: { M: '6"', T: 3, Sv: 5, Inv: null, W: 1, Ld: '7+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE', 'IMPERIUM', 'REGIMENT', 'GRENADES'],
      abilities: [
        { id: 'am-take-aim', name: 'Order: Take Aim! (+1 BS)', role: 'attacker', phase: 'shooting', defaultActive: false, description: 'Improve Ballistic Skill characteristic by 1.', effect: { bsImprove: 1 } },
        { id: 'am-frfsrf', name: 'Order: First Rank Fire! (+1 A Rapid Fire)', role: 'attacker', phase: 'shooting', defaultActive: false, description: '+1 Attacks for Rapid Fire weapons.', effect: { attacksMod: 1 } }
      ],
      weapons: [
        { id: 'am-lasgun', name: 'Lasgun', phase: 'shooting', range: '24"', A: '1', skill: 4, S: 3, AP: 0, D: '1', count: 7, active: true, abilities: [{ id: 'RAPID FIRE', value: 1 }] },
        { id: 'am-plasma', name: 'Plasma Gun — Supercharge', phase: 'shooting', range: '24"', A: '1', skill: 4, S: 8, AP: -3, D: '2', count: 1, active: true, profileGroup: 'am-plasma', abilities: [{ id: 'HAZARDOUS' }, { id: 'RAPID FIRE', value: 1 }] },
        { id: 'am-plasma-std', name: 'Plasma Gun — Standard', phase: 'shooting', range: '24"', A: '1', skill: 4, S: 7, AP: -2, D: '1', count: 1, active: false, profileGroup: 'am-plasma', abilities: [{ id: 'RAPID FIRE', value: 1 }] },
        { id: 'am-melta', name: 'Meltagun', phase: 'shooting', range: '12"', A: '1', skill: 4, S: 9, AP: -4, D: 'D6', count: 1, active: true, abilities: [{ id: 'MELTA', value: 2 }] },
        { id: 'am-ccw', name: 'Close Combat Weapon', phase: 'fighting', range: 'Melee', A: '1', skill: 4, S: 3, AP: 0, D: '1', count: 10, active: true, abilities: [] }
      ]
    },
    {
      id: 'am-leman-russ', name: 'Leman Russ Battle Tank', faction: 'Astra Militarum', pts: 170,
      modelKey: 'leman-russ', baseSize: 'Hull', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, damagedAt: 4, stats: { M: '10"', T: 11, Sv: 2, Inv: null, W: 13, Ld: '7+', OC: 3 },
      keywords: ['VEHICLE', 'IMPERIUM', 'SQUADRON', 'SMOKE', 'LEMAN RUSS'],
      abilities: [
        { id: 'armoured-spearhead-1s', name: 'Armoured Spearhead (Re-roll Hit 1s)', role: 'attacker', phase: 'both', defaultActive: true, description: 'Re-roll Hit rolls of 1.', effect: { hitReroll: 'ones' } },
        { id: 'armoured-spearhead-full', name: 'Armoured Spearhead (Full Hit RR on Obj)', role: 'attacker', phase: 'both', defaultActive: false, description: 'Re-roll full Hit rolls against enemy on objective.', effect: { hitReroll: 'failed' } }
      ],
      weapons: [
        { id: 'lr-battle-cannon', name: 'Leman Russ Battle Cannon', phase: 'shooting', range: '48"', A: 'D6+3', skill: 4, S: 10, AP: -1, D: '2', count: 1, active: true, abilities: [{ id: 'BLAST', value: 1 }] },
        { id: 'lr-hull-lascannon', name: 'Lascannon (Hull)', phase: 'shooting', range: '48"', A: '1', skill: 4, S: 12, AP: -3, D: 'D6+1', count: 1, active: true, abilities: [] },
        { id: 'lr-sponson-mm', name: 'Multi-Melta (Sponsons)', phase: 'shooting', range: '18"', A: '2', skill: 4, S: 9, AP: -4, D: 'D6', count: 2, active: true, abilities: [{ id: 'MELTA', value: 2 }] },
        { id: 'lr-heavy-bolter', name: 'Heavy Bolter', phase: 'shooting', range: '36"', A: '3', skill: 4, S: 5, AP: -1, D: '2', count: 0, active: false, abilities: [{ id: 'SUSTAINED HITS', value: 1 }] },
        { id: 'lr-heavy-flamer', name: 'Heavy Flamer', phase: 'shooting', range: '12"', A: 'D6', skill: null, S: 5, AP: -1, D: '1', count: 0, active: false, abilities: [{ id: 'IGNORES COVER' }, { id: 'TORRENT' }] },
        { id: 'lr-plasma-cannon-std', name: 'Plasma Cannon — Standard', phase: 'shooting', range: '36"', A: 'D3', skill: 4, S: 7, AP: -2, D: '1', count: 0, active: false, profileGroup: 'lr-plasma', abilities: [{ id: 'BLAST', value: 1 }] },
        { id: 'lr-plasma-cannon-sup', name: 'Plasma Cannon — Supercharge', phase: 'shooting', range: '36"', A: 'D3', skill: 4, S: 8, AP: -3, D: '2', count: 0, active: false, profileGroup: 'lr-plasma', abilities: [{ id: 'BLAST', value: 1 }, { id: 'HAZARDOUS' }] },
        { id: 'lr-heavy-stubber', name: 'Heavy Stubber', phase: 'shooting', range: '36"', A: '3', skill: 4, S: 4, AP: 0, D: '1', count: 0, active: false, abilities: [{ id: 'RAPID FIRE', value: 3 }] },
        { id: 'lr-storm-bolter', name: 'Storm Bolter', phase: 'shooting', range: '24"', A: '2', skill: 4, S: 4, AP: 0, D: '1', count: 0, active: false, abilities: [{ id: 'RAPID FIRE', value: 2 }] },
        { id: 'lr-hk-missile', name: 'Hunter-killer Missile', phase: 'shooting', range: '48"', A: '1', skill: 4, S: 14, AP: -3, D: 'D6', count: 0, active: false, abilities: [{ id: 'ONE SHOT' }] },
        { id: 'lr-tracks', name: 'Armoured Tracks', phase: 'fighting', range: 'Melee', A: '6', skill: 4, S: 6, AP: 0, D: '1', count: 1, active: true, abilities: [] }
      ]
    },
    {
      id: 'am-rogal-dorn', name: 'Rogal Dorn Battle Tank', faction: 'Astra Militarum', pts: 240,
      modelKey: 'rogal-dorn', baseSize: 'Hull', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, damagedAt: 6, stats: { M: '10"', T: 12, Sv: 2, Inv: null, W: 18, Ld: '7+', OC: 5 },
      keywords: ['VEHICLE', 'IMPERIUM', 'SQUADRON', 'SMOKE', 'ROGAL DORN'],
      abilities: [
        { id: 'rd-take-aim', name: 'Order: Take Aim! (+1 BS)', role: 'attacker', phase: 'shooting', defaultActive: false, description: 'Improve BS characteristic by 1.', effect: { bsImprove: 1 } }
      ],
      weapons: [
        { id: 'rd-oppressor', name: 'Oppressor Cannon', phase: 'shooting', range: '72"', A: 'D6+3', skill: 4, S: 12, AP: -2, D: '3', count: 1, active: true, abilities: [{ id: 'BLAST', value: 1 }] },
        { id: 'rd-coax', name: 'Co-Axial Autocannon', phase: 'shooting', range: '48"', A: '2', skill: 4, S: 9, AP: -1, D: '3', count: 1, active: true, abilities: [] },
        { id: 'rd-pulveriser', name: 'Pulveriser Cannon', phase: 'shooting', range: '24"', A: 'D6', skill: 4, S: 9, AP: -3, D: '3', count: 1, active: true, abilities: [{ id: 'BLAST', value: 1 }] },
        { id: 'rd-mm', name: 'Multi-Melta (Sponsons)', phase: 'shooting', range: '18"', A: '2', skill: 4, S: 9, AP: -4, D: 'D6', count: 2, active: true, abilities: [{ id: 'MELTA', value: 2 }] },
        { id: 'rd-tracks', name: 'Armoured Tracks', phase: 'fighting', range: 'Melee', A: '6', skill: 4, S: 7, AP: 0, D: '1', count: 1, active: true, abilities: [] }
      ]
    },

    // =========================================================================
    // ADEPTA SORORITAS (2)
    // =========================================================================
    {
      id: 'as-battle-sisters', name: 'Battle Sisters Squad', faction: 'Adepta Sororitas', pts: 105,
      modelKey: 'sister-of-battle', baseSize: '32mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 10, stats: { M: '6"', T: 3, Sv: 3, Inv: 6, W: 1, Ld: '7+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE', 'GRENADES', 'IMPERIUM', 'ADEPTA SORORITAS'],
      abilities: [],
      weapons: [
        { id: 'as-boltgun', name: 'Boltgun', phase: 'shooting', range: '24"', A: '1', skill: 3, S: 4, AP: 0, D: '1', count: 8, active: true, abilities: [{ id: 'RAPID FIRE', value: 1 }] },
        { id: 'as-melta', name: 'Meltagun', phase: 'shooting', range: '12"', A: '1', skill: 3, S: 9, AP: -4, D: 'D6', count: 1, active: true, abilities: [{ id: 'MELTA', value: 2 }] },
        { id: 'as-mm', name: 'Multi-Melta', phase: 'shooting', range: '18"', A: '2', skill: 4, S: 9, AP: -4, D: 'D6', count: 1, active: true, abilities: [{ id: 'HEAVY' }, { id: 'MELTA', value: 2 }] },
        { id: 'as-ccw', name: 'Close Combat Weapon', phase: 'fighting', range: 'Melee', A: '1', skill: 4, S: 3, AP: 0, D: '1', count: 10, active: true, abilities: [] }
      ]
    },
    {
      id: 'as-paragon-warsuits', name: 'Paragon Warsuits', faction: 'Adepta Sororitas', pts: 210,
      modelKey: 'paragon-warsuit', baseSize: '50mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 3, stats: { M: '8"', T: 7, Sv: 2, Inv: 4, W: 4, Ld: '7+', OC: 2 },
      keywords: ['VEHICLE', 'WALKER', 'GRENADES', 'IMPERIUM', 'ADEPTA SORORITAS'],
      abilities: [
        { id: 'paragon-righteous', name: 'Righteous Paragons (+1 Hit & +1 Wound vs Mon/Veh)', role: 'attacker', phase: 'both', defaultActive: true, description: '+1 Hit and +1 Wound against MONSTER or VEHICLE units.', effect: { targetKeyword: ['MONSTER', 'VEHICLE'], hitMod: 1, woundMod: 1 } }
      ],
      weapons: [
        { id: 'pw-mm', name: 'Multi-Melta', phase: 'shooting', range: '18"', A: '2', skill: 3, S: 9, AP: -4, D: 'D6', count: 3, active: true, abilities: [{ id: 'MELTA', value: 2 }] },
        { id: 'pw-grenade', name: 'Paragon Grenade Launchers', phase: 'shooting', range: '24"', A: '1', skill: 3, S: 9, AP: -2, D: 'D3', count: 3, active: true, abilities: [{ id: 'TWIN-LINKED' }] },
        { id: 'pw-mace', name: 'Paragon War Mace', phase: 'fighting', range: 'Melee', A: '3', skill: 3, S: 12, AP: -1, D: '3', count: 3, active: true, profileGroup: 'pw-m', abilities: [] },
        { id: 'pw-blade', name: 'Paragon War Blade', phase: 'fighting', range: 'Melee', A: '4', skill: 3, S: 8, AP: -2, D: '2', count: 3, active: false, profileGroup: 'pw-m', abilities: [] }
      ]
    },

    // =========================================================================
    // ADEPTUS MECHANICUS (2)
    // =========================================================================
    {
      id: 'admech-skitarii', name: 'Skitarii Rangers', faction: 'Adeptus Mechanicus', pts: 85,
      modelKey: 'skitarii', baseSize: '25mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 10, stats: { M: '6"', T: 3, Sv: 4, Inv: 5, W: 1, Ld: '7+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE', 'IMPERIUM', 'SKITARII'],
      abilities: [
        { id: 'admech-protector', name: 'Protector Imperative (+1 BS Heavy)', role: 'attacker', phase: 'shooting', defaultActive: false, description: 'Ranged weapons gain [HEAVY] and +1 BS.', effect: { bsImprove: 1 } }
      ],
      weapons: [
        { id: 'sk-galv', name: 'Galvanic Rifle', phase: 'shooting', range: '30"', A: '2', skill: 4, S: 4, AP: 0, D: '1', count: 7, active: true, abilities: [] },
        { id: 'sk-arc', name: 'Arc Rifle', phase: 'shooting', range: '30"', A: '1', skill: 4, S: 8, AP: -1, D: 'D3', count: 1, active: true, abilities: [{ id: 'ANTI', keyword: 'VEHICLE', value: 4 }, { id: 'DEVASTATING WOUNDS' }, { id: 'RAPID FIRE', value: 1 }] },
        { id: 'sk-plasma', name: 'Plasma Caliver — Supercharge', phase: 'shooting', range: '30"', A: '2', skill: 4, S: 8, AP: -3, D: '2', count: 1, active: true, profileGroup: 'sk-plasma', abilities: [{ id: 'HAZARDOUS' }] },
        { id: 'sk-plasma-std', name: 'Plasma Caliver — Standard', phase: 'shooting', range: '30"', A: '2', skill: 4, S: 7, AP: -2, D: '1', count: 1, active: false, profileGroup: 'sk-plasma', abilities: [] },
        { id: 'sk-arquebus', name: 'Transuranic Arquebus', phase: 'shooting', range: '36"', A: '1', skill: 4, S: 7, AP: -2, D: 'D3', count: 1, active: true, abilities: [{ id: 'HEAVY' }, { id: 'PRECISION' }] },
        { id: 'sk-ccw', name: 'Close Combat Weapon', phase: 'fighting', range: 'Melee', A: '1', skill: 4, S: 3, AP: 0, D: '1', count: 10, active: true, abilities: [] }
      ]
    },
    {
      id: 'admech-kataphron', name: 'Kataphron Breachers', faction: 'Adeptus Mechanicus', pts: 160,
      modelKey: 'kataphron', baseSize: '60mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 3, stats: { M: '5"', T: 7, Sv: 3, Inv: 6, W: 3, Ld: '7+', OC: 1 },
      keywords: ['INFANTRY', 'IMPERIUM', 'CULT MECHANICUS'],
      abilities: [
        { id: 'kb-breaching', name: 'Breaching Command (Full Hit Re-roll)', role: 'attacker', phase: 'both', defaultActive: true, description: 'Re-roll Hit rolls while near Battleline.', effect: { hitReroll: 'failed' } }
      ],
      weapons: [
        { id: 'kb-heavy-arc', name: 'Heavy Arc Rifle', phase: 'shooting', range: '30"', A: '2', skill: 4, S: 8, AP: -2, D: '3', count: 3, active: true, abilities: [{ id: 'ANTI', keyword: 'VEHICLE', value: 4 }, { id: 'RAPID FIRE', value: 2 }] },
        { id: 'kb-hydraulic', name: 'Hydraulic Claw', phase: 'fighting', range: 'Melee', A: '2', skill: 4, S: 8, AP: -2, D: '3', count: 3, active: true, abilities: [] }
      ]
    },

    // =========================================================================
    // IMPERIAL KNIGHTS (2 — INCLUDES ARMIGER WARGLAIVE FROM SAMPLE VIDEO!)
    // =========================================================================
    {
      id: 'ik-armiger-warglaive', name: 'Armiger Warglaive', faction: 'Imperial Knights', pts: 140,
      modelKey: 'armiger-warglaive', baseSize: '100mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, damagedAt: 4, stats: { M: '12"', T: 9, Sv: 3, Inv: 5, invRangedOnly: true, W: 14, Ld: '7+', OC: 8 },
      keywords: ['VEHICLE', 'WALKER', 'IMPERIUM', 'ARMIGER', 'IMPERIAL KNIGHTS'],
      abilities: [
        { id: 'aw-ion-shield', name: 'Ion Shield (5++ Invuln vs Ranged Only)', role: 'defender', phase: 'shooting', defaultActive: true, description: '5+ Invulnerable Save against Ranged attacks only.', effect: { invRangedOnly: 5 } },
        { id: 'aw-impetuous', name: 'Impetuous Glory (+1 A on Charge)', role: 'attacker', phase: 'fighting', defaultActive: true, requiresCharge: true, description: 'On a Charge move this turn, add 1 to Attacks of melee weapons.', effect: { attacksMod: 1 } }
      ],
      weapons: [
        { id: 'aw-thermal', name: 'Thermal Spear', phase: 'shooting', range: '18"', A: '2', skill: 3, S: 12, AP: -4, D: 'D6', count: 1, active: true, abilities: [{ id: 'MELTA', value: 4 }] },
        { id: 'aw-melta', name: 'Meltagun (Carapace)', phase: 'shooting', range: '12"', A: '1', skill: 3, S: 9, AP: -4, D: 'D6', count: 1, active: true, profileGroup: 'aw-top', abilities: [{ id: 'MELTA', value: 2 }] },
        { id: 'aw-stubber', name: 'Questoris Heavy Stubber', phase: 'shooting', range: '36"', A: '3', skill: 3, S: 4, AP: -1, D: '1', count: 1, active: false, profileGroup: 'aw-top', abilities: [{ id: 'RAPID FIRE', value: 3 }] },
        { id: 'aw-cleaver-strike', name: 'Reaper Chain-Cleaver — Strike', phase: 'fighting', range: 'Melee', A: '4', skill: 3, S: 10, AP: -3, D: '3', count: 1, active: true, profileGroup: 'aw-melee', abilities: [] },
        { id: 'aw-cleaver-sweep', name: 'Reaper Chain-Cleaver — Sweep', phase: 'fighting', range: 'Melee', A: '8', skill: 3, S: 8, AP: -2, D: '1', count: 1, active: false, profileGroup: 'aw-melee', abilities: [] }
      ]
    },
    {
      id: 'ik-knight-paladin', name: 'Knight Paladin', faction: 'Imperial Knights', pts: 405,
      modelKey: 'knight-paladin', baseSize: '170×105mm Oval', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, damagedAt: 7, stats: { M: '10"', T: 12, Sv: 3, Inv: 5, invRangedOnly: true, W: 22, Ld: '6+', OC: 10 },
      keywords: ['VEHICLE', 'WALKER', 'TITANIC', 'TOWERING', 'IMPERIUM', 'IMPERIAL KNIGHTS'],
      abilities: [
        { id: 'ik-ion-shield', name: 'Ion Shield (5+ Invuln vs Ranged Only)', role: 'defender', phase: 'shooting', defaultActive: true, description: '5+ Invulnerable Save against Ranged attacks only.', effect: { invRangedOnly: 5 } }
      ],
      weapons: [
        { id: 'ik-rfbc', name: 'Rapid-Fire Battle Cannon', phase: 'shooting', range: '72"', A: 'D6+3', skill: 3, S: 10, AP: -1, D: '3', count: 1, active: true, abilities: [{ id: 'BLAST', value: 1 }, { id: 'RAPID FIRE', value: 'D6+3' }] },
        { id: 'ik-meltagun', name: 'Meltagun (Hull)', phase: 'shooting', range: '12"', A: '1', skill: 3, S: 9, AP: -4, D: 'D6', count: 1, active: true, abilities: [{ id: 'MELTA', value: 2 }] },
        { id: 'ik-chainsword-strike', name: 'Reaper Chainsword — Strike', phase: 'fighting', range: 'Melee', A: '5', skill: 3, S: 14, AP: -4, D: '6', count: 1, active: true, profileGroup: 'ik-m', abilities: [] },
        { id: 'ik-chainsword-sweep', name: 'Reaper Chainsword — Sweep', phase: 'fighting', range: 'Melee', A: '15', skill: 3, S: 9, AP: -3, D: '2', count: 1, active: false, profileGroup: 'ik-m', abilities: [] },
        { id: 'ik-gauntlet-strike', name: 'Thunderstrike Gauntlet — Strike', phase: 'fighting', range: 'Melee', A: '5', skill: 3, S: 20, AP: -3, D: '8', count: 1, active: false, profileGroup: 'ik-m', abilities: [] },
        { id: 'ik-gauntlet-sweep', name: 'Thunderstrike Gauntlet — Sweep', phase: 'fighting', range: 'Melee', A: '10', skill: 3, S: 10, AP: -2, D: '3', count: 1, active: false, profileGroup: 'ik-m', abilities: [] }
      ]
    },

    // =========================================================================
    // CHAOS KNIGHTS (1)
    // =========================================================================
    {
      id: 'ck-war-dog-brigand', name: 'War Dog Brigand', faction: 'Chaos Knights', pts: 165,
      modelKey: 'war-dog', baseSize: '100mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, damagedAt: 4, stats: { M: '12"', T: 10, Sv: 3, Inv: 5, invRangedOnly: true, W: 12, Ld: '7+', OC: 8 },
      keywords: ['VEHICLE', 'WALKER', 'CHAOS', 'WAR DOG', 'CHAOS KNIGHTS'],
      abilities: [
        { id: 'wd-brigand-ap', name: 'Brigand (Ranged [IGNORES COVER] on Obj)', role: 'attacker', phase: 'shooting', defaultActive: false, description: '11th Ed: Ranged attacks targeting a unit within range of one or more objective markers gain [IGNORES COVER].', effect: { grantAbility: { id: 'IGNORES COVER' } } }
      ],
      weapons: [
        { id: 'wd-chaincannon', name: 'Avenger Chaincannon', phase: 'shooting', range: '24"', A: '12', skill: 2, S: 6, AP: -1, D: '1', count: 1, active: true, abilities: [] },
        { id: 'wd-spear', name: 'Daemonbreath Spear', phase: 'shooting', range: '24"', A: '2', skill: 2, S: 12, AP: -4, D: 'D6', count: 1, active: true, abilities: [{ id: 'MELTA', value: 4 }] },
        { id: 'wd-havoc', name: 'Havoc Multi-Launcher', phase: 'shooting', range: '48"', A: 'D6', skill: 2, S: 5, AP: 0, D: '1', count: 1, active: true, abilities: [{ id: 'BLAST', value: 1 }, { id: 'INDIRECT FIRE' }] },
        { id: 'wd-feet', name: 'Armoured Feet', phase: 'fighting', range: 'Melee', A: '4', skill: 3, S: 6, AP: 0, D: '1', count: 1, active: true, abilities: [] }
      ]
    },

    // =========================================================================
    // AELDARI (4 — INCLUDES WRAITHLORD FROM SAMPLE VIDEO!)
    // =========================================================================
    {
      id: 'ael-wraithlord', name: 'Wraithlord', faction: 'Aeldari', pts: 125,
      modelKey: 'wraithlord', baseSize: '60mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, stats: { M: '8"', T: 10, Sv: 2, Inv: null, W: 10, Ld: '8+', OC: 3 },
      keywords: ['MONSTER', 'WALKER', 'AELDARI', 'WRAITH CONSTRUCT'],
      abilities: [
        { id: 'wl-fated-hero', name: 'Fated Hero (Re-roll Hit 1s & Wound 1s vs Mon/Veh)', role: 'attacker', phase: 'both', defaultActive: true, description: 'Re-roll Hit 1s and Wound 1s against MONSTER or VEHICLE targets.', effect: { targetKeyword: ['MONSTER', 'VEHICLE'], hitReroll: 'ones', woundReroll: 'ones' } }
      ],
      weapons: [
        { id: 'wl-bright-lance', name: 'Bright Lance (×2)', phase: 'shooting', range: '36"', A: '1', skill: 4, S: 12, AP: -3, D: 'D6+2', count: 2, active: true, abilities: [] },
        { id: 'wl-flamer', name: 'Aeldari Flamer (×2)', phase: 'shooting', range: '12"', A: 'D6', skill: null, S: 4, AP: 0, D: '1', count: 2, active: true, abilities: [{ id: 'IGNORES COVER' }, { id: 'TORRENT' }] },
        { id: 'wl-shuriken', name: 'Shuriken Catapult (×2)', phase: 'shooting', range: '18"', A: '2', skill: 4, S: 4, AP: -1, D: '1', count: 2, active: false, abilities: [{ id: 'ASSAULT' }] },
        { id: 'wl-glaive-strike', name: 'Ghostglaive — Strike', phase: 'fighting', range: 'Melee', A: '4', skill: 4, S: 10, AP: -3, D: 'D6+1', count: 1, active: true, profileGroup: 'wl-melee', abilities: [] },
        { id: 'wl-glaive-sweep', name: 'Ghostglaive — Sweep', phase: 'fighting', range: 'Melee', A: '8', skill: 4, S: 7, AP: -2, D: '2', count: 1, active: false, profileGroup: 'wl-melee', abilities: [] }
      ]
    },
    {
      id: 'ael-wraithguard', name: 'Wraithguard', faction: 'Aeldari', pts: 170,
      modelKey: 'wraithguard', baseSize: '40mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 5, stats: { M: '6"', T: 6, Sv: 2, Inv: null, W: 3, Ld: '8+', OC: 1 },
      keywords: ['INFANTRY', 'AELDARI', 'WRAITH CONSTRUCT'],
      abilities: [],
      weapons: [
        { id: 'ael-wraithcannon', name: 'Wraithcannon', phase: 'shooting', range: '18"', A: '1', skill: 4, S: 14, AP: -4, D: 'D6+1', count: 5, active: true, profileGroup: 'wg-r', abilities: [] },
        { id: 'ael-d-scythe', name: 'D-Scythe', phase: 'shooting', range: '12"', A: 'D6', skill: null, S: 7, AP: -3, D: '1', count: 5, active: false, profileGroup: 'wg-r', abilities: [{ id: 'TORRENT' }] },
        { id: 'ael-ccw', name: 'Close Combat Weapon', phase: 'fighting', range: 'Melee', A: '3', skill: 4, S: 5, AP: 0, D: '1', count: 5, active: true, abilities: [] }
      ]
    },
    {
      id: 'ael-guardians', name: 'Guardian Defenders', faction: 'Aeldari', pts: 100,
      modelKey: 'aeldari-guardian', baseSize: '28.5mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 10, stats: { M: '7"', T: 3, Sv: 4, Inv: null, W: 1, Ld: '7+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE', 'GRENADES', 'AELDARI'],
      abilities: [],
      weapons: [
        { id: 'gd-shuriken', name: 'Shuriken Catapult', phase: 'shooting', range: '18"', A: '2', skill: 3, S: 4, AP: -1, D: '1', count: 10, active: true, abilities: [{ id: 'ASSAULT' }] },
        { id: 'gd-platform', name: 'Bright Lance (Weapon Platform)', phase: 'shooting', range: '36"', A: '1', skill: 3, S: 12, AP: -3, D: 'D6+2', count: 1, active: true, abilities: [] },
        { id: 'gd-ccw', name: 'Close Combat Weapon', phase: 'fighting', range: 'Melee', A: '1', skill: 3, S: 3, AP: 0, D: '1', count: 10, active: true, abilities: [] }
      ]
    },
    {
      id: 'ael-avatar-khaine', name: 'Avatar of Khaine', faction: 'Aeldari', pts: 300,
      modelKey: 'avatar-khaine', baseSize: '80mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, stats: { M: '10"', T: 11, Sv: 2, Inv: 4, W: 14, Ld: '6+', OC: 5 },
      keywords: ['MONSTER', 'CHARACTER', 'EPIC HERO', 'DAEMON', 'AELDARI'],
      abilities: [
        { id: 'av-molten', name: 'Molten Form (Halve Incoming Damage)', role: 'defender', phase: 'both', defaultActive: true, description: 'Halve incoming Damage (round up, applied before Melta).', effect: { defDamageMod: 'half' } }
      ],
      weapons: [
        { id: 'av-shoot', name: 'The Wailing Doom (Ranged)', phase: 'shooting', range: '12"', A: '1', skill: 2, S: 16, AP: -4, D: 'D6+2', count: 1, active: true, abilities: [{ id: 'SUSTAINED HITS', value: 'D3' }] },
        { id: 'av-strike', name: 'The Wailing Doom — Strike', phase: 'fighting', range: 'Melee', A: '6', skill: 2, S: 14, AP: -4, D: 'D6+2', count: 1, active: true, profileGroup: 'av-m', abilities: [] },
        { id: 'av-sweep', name: 'The Wailing Doom — Sweep', phase: 'fighting', range: 'Melee', A: '12', skill: 2, S: 8, AP: -2, D: '2', count: 1, active: false, profileGroup: 'av-m', abilities: [] }
      ]
    },

    // =========================================================================
    // DRUKHARI (1)
    // =========================================================================
    {
      id: 'dru-incubi', name: 'Incubi', faction: 'Drukhari', pts: 85,
      modelKey: 'incubi', baseSize: '28.5mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 5, stats: { M: '7"', T: 3, Sv: 3, Inv: 5, W: 1, Ld: '6+', OC: 1 },
      keywords: ['INFANTRY', 'AELDARI', 'DRUKHARI', 'INCUBI'],
      abilities: [],
      weapons: [
        { id: 'inc-klaive', name: 'Klaive', phase: 'fighting', range: 'Melee', A: '3', skill: 3, S: 4, AP: -2, D: '2', count: 4, active: true, abilities: [] },
        { id: 'inc-demi', name: 'Demiklaives — Dual Blades (Klaivex)', phase: 'fighting', range: 'Melee', A: '6', skill: 3, S: 4, AP: -2, D: '1', count: 1, active: true, profileGroup: 'inc-demi', abilities: [{ id: 'TWIN-LINKED' }] },
        { id: 'inc-demi-single', name: 'Demiklaives — Single Blade (Klaivex)', phase: 'fighting', range: 'Melee', A: '4', skill: 3, S: 5, AP: -2, D: '2', count: 1, active: false, profileGroup: 'inc-demi', abilities: [] }
      ]
    },

    // =========================================================================
    // TYRANIDS (4)
    // =========================================================================
    {
      id: 'tyr-termagants', name: 'Termagants', faction: 'Tyranids', pts: 60,
      modelKey: 'termagant', baseSize: '28.5mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 10, stats: { M: '6"', T: 3, Sv: 5, Inv: null, W: 1, Ld: '8+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE', 'GREAT DEVOURER', 'ENDLESS MULTITUDE', 'TYRANIDS'],
      abilities: [
        { id: 'synapse-melee', name: 'Synapse (+1 Strength Melee)', role: 'attacker', phase: 'fighting', defaultActive: false, description: '+1 Strength in Melee while in Synapse.', effect: { strengthMod: 1 } }
      ],
      weapons: [
        { id: 'tyr-fleshborer', name: 'Fleshborer', phase: 'shooting', range: '18"', A: '1', skill: 4, S: 5, AP: 0, D: '1', count: 10, active: true, profileGroup: 'gant-r', abilities: [{ id: 'ASSAULT' }] },
        { id: 'tyr-spinefists', name: 'Termagant Spinefists', phase: 'shooting', range: '12"', A: '2', skill: 4, S: 3, AP: 0, D: '1', count: 10, active: false, profileGroup: 'gant-r', abilities: [{ id: 'ASSAULT' }, { id: 'CLOSE-QUARTERS' }, { id: 'TWIN-LINKED' }] },
        { id: 'tyr-strangleweb', name: 'Strangleweb', phase: 'shooting', range: '18"', A: 'D6', skill: null, S: 2, AP: 0, D: '1', count: 1, active: false, abilities: [{ id: 'ASSAULT' }, { id: 'DEVASTATING WOUNDS' }, { id: 'TORRENT' }] },
        { id: 'tyr-claws', name: 'Chitinous Claws and Teeth', phase: 'fighting', range: 'Melee', A: '1', skill: 4, S: 3, AP: 0, D: '1', count: 10, active: true, abilities: [] }
      ]
    },
    {
      id: 'tyr-hive-tyrant', name: 'Hive Tyrant', faction: 'Tyranids', pts: 235,
      modelKey: 'hive-tyrant', baseSize: '60mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, stats: { M: '8"', T: 10, Sv: 2, Inv: 4, W: 10, Ld: '7+', OC: 3 },
      keywords: ['MONSTER', 'CHARACTER', 'PSYKER', 'SYNAPSE', 'GREAT DEVOURER', 'TYRANIDS'],
      abilities: [
        { id: 'synapse-melee-ht', name: 'Synapse (+1 Strength Melee)', role: 'attacker', phase: 'fighting', defaultActive: true, description: '+1 Strength in Melee.', effect: { strengthMod: 1 } }
      ],
      weapons: [
        { id: 'ht-heavy-venom', name: 'Heavy Venom Cannon', phase: 'shooting', range: '36"', A: 'D3', skill: 2, S: 9, AP: -2, D: '3', count: 1, active: true, abilities: [{ id: 'BLAST', value: 1 }] },
        { id: 'ht-bonesword', name: 'Monstrous Bonesword & Lash Whip', phase: 'fighting', range: 'Melee', A: '6', skill: 2, S: 9, AP: -2, D: '3', count: 1, active: true, abilities: [{ id: 'TWIN-LINKED' }] },
        { id: 'ht-scything-talons', name: 'Monstrous Scything Talons', phase: 'fighting', range: 'Melee', A: '4', skill: 2, S: 7, AP: -2, D: '2', count: 0, active: false, abilities: [{ id: 'EXTRA ATTACKS' }] }
      ]
    },
    {
      id: 'tyr-exocrine', name: 'Exocrine', faction: 'Tyranids', pts: 135,
      modelKey: 'exocrine', baseSize: '120×92mm Oval', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, damagedAt: 4, stats: { M: '8"', T: 10, Sv: 3, Inv: null, W: 14, Ld: '8+', OC: 4 },
      keywords: ['MONSTER', 'GREAT DEVOURER', 'TYRANIDS'],
      abilities: [
        { id: 'exo-symb', name: 'Symbiotic Targeting (Re-roll Hit 1s)', role: 'attacker', phase: 'shooting', defaultActive: false, description: 'Marks target for friendly Tyranids to re-roll Hit rolls of 1.', effect: { hitReroll: 'ones' } }
      ],
      weapons: [
        { id: 'exo-cannon', name: 'Bio-Plasmic Cannon', phase: 'shooting', range: '36"', A: 'D6+3', skill: 3, S: 10, AP: -3, D: '3', count: 1, active: true, abilities: [{ id: 'BLAST', value: 1 }, { id: 'HEAVY' }] },
        { id: 'exo-limbs', name: 'Powerful Limbs', phase: 'fighting', range: 'Melee', A: '3', skill: 3, S: 7, AP: 0, D: '2', count: 1, active: true, abilities: [] }
      ]
    },
    {
      id: 'tyr-tyrannofex', name: 'Tyrannofex', faction: 'Tyranids', pts: 190,
      modelKey: 'tyrannofex', baseSize: '120×92mm Oval', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, damagedAt: 5, stats: { M: '8"', T: 12, Sv: 2, Inv: null, W: 16, Ld: '8+', OC: 5 },
      keywords: ['MONSTER', 'GREAT DEVOURER', 'TYRANIDS'],
      abilities: [],
      weapons: [
        { id: 'tfex-rupture', name: 'Rupture Cannon', phase: 'shooting', range: '48"', A: '2', skill: 4, S: 14, AP: -4, D: 'D6+6', count: 1, active: true, profileGroup: 'tfex-gun', abilities: [{ id: 'ANTI', keyword: 'VEHICLE', value: 4 }, { id: 'HEAVY' }] },
        { id: 'tfex-acid', name: 'Acid Spray', phase: 'shooting', range: '18"', A: '2D6', skill: null, S: 6, AP: -2, D: '2', count: 1, active: false, profileGroup: 'tfex-gun', abilities: [{ id: 'IGNORES COVER' }, { id: 'TORRENT' }] },
        { id: 'tfex-hive', name: 'Fleshborer Hive', phase: 'shooting', range: '36"', A: '20', skill: 4, S: 6, AP: 0, D: '1', count: 1, active: false, profileGroup: 'tfex-gun', abilities: [{ id: 'DEVASTATING WOUNDS' }] },
        { id: 'tfex-limbs', name: 'Powerful Limbs', phase: 'fighting', range: 'Melee', A: '5', skill: 4, S: 8, AP: 0, D: '2', count: 1, active: true, abilities: [] }
      ]
    },

    // =========================================================================
    // NECRONS (4)
    // =========================================================================
    {
      id: 'nec-warriors', name: 'Necron Warriors', faction: 'Necrons', pts: 100,
      modelKey: 'necron-warriors', baseSize: '32mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 10, stats: { M: '5"', T: 4, Sv: 4, Inv: null, W: 1, Ld: '7+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE', 'NECRONS'],
      abilities: [],
      weapons: [
        { id: 'nec-gauss-flayer', name: 'Gauss Flayer', phase: 'shooting', range: '24"', A: '1', skill: 4, S: 4, AP: 0, D: '1', count: 10, active: true, profileGroup: 'nec-gun', abilities: [{ id: 'LETHAL HITS' }, { id: 'RAPID FIRE', value: 1 }] },
        { id: 'nec-gauss-reaper', name: 'Gauss Reaper', phase: 'shooting', range: '12"', A: '2', skill: 4, S: 4, AP: -1, D: '1', count: 10, active: false, profileGroup: 'nec-gun', abilities: [{ id: 'LETHAL HITS' }] },
        { id: 'nec-ccw', name: 'Close Combat Weapon', phase: 'fighting', range: 'Melee', A: '1', skill: 4, S: 4, AP: 0, D: '1', count: 10, active: true, abilities: [] }
      ]
    },
    {
      id: 'nec-skorpekh', name: 'Skorpekh Destroyers', faction: 'Necrons', pts: 90,
      modelKey: 'skorpekh', baseSize: '50mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 3, stats: { M: '8"', T: 6, Sv: 3, Inv: null, W: 3, Ld: '7+', OC: 2 },
      keywords: ['INFANTRY', 'DESTROYER CULT', 'NECRONS'],
      abilities: [
        { id: 'skorp-whirling', name: 'Whirling Onslaught (Re-roll Hit 1s / Full on Charge)', role: 'attacker', phase: 'fighting', defaultActive: true, description: 'Re-roll Hit rolls of 1 in Melee (full Hit re-rolls on Charge).', effect: { hitReroll: 'failed' } },
        { id: 'skorp-plasmacyte', name: 'Plasmacyte (Devastating Wounds)', role: 'attacker', phase: 'fighting', defaultActive: false, description: 'Once per battle: melee weapons gain [DEVASTATING WOUNDS].', effect: { grantAbility: { id: 'DEVASTATING WOUNDS' } } }
      ],
      weapons: [
        { id: 'skorp-blade', name: 'Skorpekh Hyperphase Weapons', phase: 'fighting', range: 'Melee', A: '4', skill: 3, S: 7, AP: -2, D: '2', count: 3, active: true, abilities: [] }
      ]
    },
    {
      id: 'nec-doomsday-ark', name: 'Doomsday Ark', faction: 'Necrons', pts: 190,
      modelKey: 'doomsday-ark', baseSize: 'Flying Base', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, damagedAt: 4, stats: { M: '10"', T: 10, Sv: 3, Inv: 4, W: 14, Ld: '7+', OC: 5 },
      keywords: ['VEHICLE', 'FLY', 'NECRONS'],
      abilities: [
        { id: 'dda-overwhelming', name: 'Overwhelming Obliteration (Heavy → Devastating)', role: 'attacker', phase: 'shooting', defaultActive: true, description: 'If stationary (≤3"), Doomsday Cannon gains [DEVASTATING WOUNDS].', effect: { grantAbility: { id: 'DEVASTATING WOUNDS' } } }
      ],
      weapons: [
        { id: 'dda-cannon-low', name: 'Doomsday Cannon — Low Power', phase: 'shooting', range: '72"', A: 'D6', skill: 4, S: 10, AP: -2, D: '3', count: 1, active: true, profileGroup: 'dda-main', abilities: [{ id: 'BLAST', value: 1 }, { id: 'HEAVY' }] },
        { id: 'dda-cannon-high', name: 'Doomsday Cannon — High Power', phase: 'shooting', range: '72"', A: '1', skill: 4, S: 20, AP: -5, D: '6', count: 1, active: false, profileGroup: 'dda-main', abilities: [{ id: 'BLAST', value: 1 }, { id: 'HEAVY' }] },
        { id: 'dda-flayers', name: 'Gauss Flayer Array (×2)', phase: 'shooting', range: '24"', A: '4', skill: 4, S: 4, AP: 0, D: '1', count: 2, active: true, abilities: [{ id: 'LETHAL HITS' }] },
        { id: 'dda-bulk', name: 'Armoured Bulk', phase: 'fighting', range: 'Melee', A: '3', skill: 4, S: 6, AP: 0, D: '1', count: 1, active: true, abilities: [] }
      ]
    },
    {
      id: 'nec-nightbringer', name: 'C\'tan Shard of the Nightbringer', faction: 'Necrons', pts: 295,
      modelKey: 'ctan-nightbringer', baseSize: '40mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, stats: { M: '7"', T: 11, Sv: 4, Inv: 4, Fnp: 5, W: 12, Ld: '6+', OC: 4 },
      keywords: ['MONSTER', 'CHARACTER', 'EPIC HERO', 'FLY', 'C\'TAN', 'NECRONS'],
      abilities: [
        { id: 'ctan-necrodermis', name: 'Necrodermis (Halve Damage & 5+ FNP)', role: 'defender', phase: 'both', defaultActive: true, description: 'Halve incoming Damage (round up) and 5+ Feel No Pain.', effect: { defDamageMod: 'half', grantFnp: 5 } }
      ],
      weapons: [
        { id: 'ctan-gaze', name: 'Gaze of Death', phase: 'shooting', range: '18"', A: 'D3', skill: 2, S: 12, AP: -3, D: 'D6+3', count: 1, active: true, abilities: [] },
        { id: 'ctan-strike', name: 'Scythe of the Nightbringer — Strike', phase: 'fighting', range: 'Melee', A: '6', skill: 2, S: 14, AP: -4, D: 'D6+2', count: 1, active: true, profileGroup: 'ctan-m', abilities: [{ id: 'DEVASTATING WOUNDS' }] },
        { id: 'ctan-sweep', name: 'Scythe of the Nightbringer — Sweep', phase: 'fighting', range: 'Melee', A: '14', skill: 2, S: 8, AP: -2, D: '2', count: 1, active: false, profileGroup: 'ctan-m', abilities: [] }
      ]
    },

    // =========================================================================
    // T'AU EMPIRE (3)
    // =========================================================================
    {
      id: 'tau-crisis-suits', name: 'Crisis Battlesuits', faction: 'T\'au Empire', pts: 150,
      modelKey: 'crisis-battlesuit', baseSize: '50mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 3, stats: { M: '10"', T: 5, Sv: 3, Inv: 4, W: 4, Ld: '7+', OC: 2 },
      keywords: ['VEHICLE', 'WALKER', 'FLY', 'BATTLESUIT', 'T\'AU EMPIRE'],
      abilities: [
        { id: 'ftgg-guided', name: 'For the Greater Good (Guided: +1 BS)', role: 'attacker', phase: 'shooting', defaultActive: true, description: 'Improve BS characteristic by 1 while Guided.', effect: { bsImprove: 1 } }
      ],
      weapons: [
        { id: 'tau-burst-cannon', name: 'Burst Cannon (×2 per Suit)', phase: 'shooting', range: '18"', A: '4', skill: 4, S: 5, AP: 0, D: '1', count: 6, active: true, profileGroup: 'tau-c', abilities: [] },
        { id: 'tau-fusion-blaster', name: 'Fusion Blaster (×2 per Suit)', phase: 'shooting', range: '12"', A: '1', skill: 4, S: 9, AP: -4, D: 'D6', count: 6, active: false, profileGroup: 'tau-c', abilities: [{ id: 'MELTA', value: 2 }] },
        { id: 'tau-plasma-rifle', name: 'Plasma Rifle (×2 per Suit)', phase: 'shooting', range: '18"', A: '1', skill: 4, S: 8, AP: -3, D: '3', count: 6, active: false, profileGroup: 'tau-c', abilities: [] },
        { id: 'tau-fists', name: 'Battlesuit Fists', phase: 'fighting', range: 'Melee', A: '3', skill: 5, S: 5, AP: 0, D: '1', count: 3, active: true, abilities: [] }
      ]
    },
    {
      id: 'tau-broadside', name: 'Broadside Battlesuits', faction: 'T\'au Empire', pts: 90,
      modelKey: 'broadside-battlesuit', baseSize: '60mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, stats: { M: '5"', T: 6, Sv: 2, Inv: null, W: 8, Ld: '7+', OC: 2 },
      keywords: ['VEHICLE', 'WALKER', 'BATTLESUIT', 'T\'AU EMPIRE'],
      abilities: [
        { id: 'bs-guided', name: 'For the Greater Good (Guided: +1 BS)', role: 'attacker', phase: 'shooting', defaultActive: true, description: 'Improve BS by 1 while Guided.', effect: { bsImprove: 1 } }
      ],
      weapons: [
        {id: "high-yield-missile-pods-shooting", name: "High-yield missile pods", phase: "shooting", range: "30\"", A: "6", skill: 4, S: 7, AP: -1, D: "2", count: 0, active: false, abilities: [{id: "TWIN-LINKED"}]},
        {id: "seeker-missile-shooting", name: "Seeker missile", phase: "shooting", range: "48\"", A: "1", skill: 4, S: 14, AP: -3, D: "D6+1", count: 0, active: false, abilities: [{id: "ONE SHOT"}]},
        {id: "twin-smart-missile-system-shooting", name: "Twin smart missile system", phase: "shooting", range: "30\"", A: "4", skill: 4, S: 5, AP: 0, D: "1", count: 0, active: false, abilities: [{id: "INDIRECT FIRE"}, {id: "TWIN-LINKED"}]},
        { id: 'bs-rail', name: 'Heavy Rail Rifle', phase: 'shooting', range: '60"', A: '2', skill: 4, S: 12, AP: -4, D: 'D6+1', count: 1, active: true, abilities: [{ id: 'DEVASTATING WOUNDS' }, { id: 'HEAVY' }] },
        { id: 'bs-plasma', name: 'Twin Plasma Rifle', phase: 'shooting', range: '18"', A: '1', skill: 4, S: 8, AP: -3, D: '3', count: 1, active: true, abilities: [{ id: 'TWIN-LINKED' }] },
        { id: 'bs-bulk', name: 'Crushing Bulk', phase: 'fighting', range: 'Melee', A: '3', skill: 5, S: 6, AP: 0, D: '1', count: 1, active: true, abilities: [] }
      ]
    },
    {
      id: 'tau-riptide', name: 'Riptide Battlesuit', faction: 'T\'au Empire', pts: 190,
      modelKey: 'riptide-battlesuit', baseSize: '120×92mm Oval', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 1, damagedAt: 4, stats: { M: '10"', T: 9, Sv: 2, Inv: 4, W: 14, Ld: '7+', OC: 4 },
      keywords: ['VEHICLE', 'WALKER', 'FLY', 'BATTLESUIT', 'T\'AU EMPIRE'],
      abilities: [
        { id: 'rt-guided', name: 'For the Greater Good (Guided: +1 BS)', role: 'attacker', phase: 'shooting', defaultActive: true, description: 'Improve BS by 1 while Guided.', effect: { bsImprove: 1 } },
        { id: 'rt-nova', name: 'Nova Charge (Devastating Wounds)', role: 'attacker', phase: 'shooting', defaultActive: false, description: 'Once per battle: main weapon gains [DEVASTATING WOUNDS].', effect: { grantAbility: { id: 'DEVASTATING WOUNDS' } } }
      ],
      weapons: [
        { id: 'rt-ion-over', name: 'Ion Accelerator — Supercharge', phase: 'shooting', range: '72"', A: '6', skill: 4, S: 10, AP: -3, D: '4', count: 1, active: true, profileGroup: 'rt-main', abilities: [{ id: 'HAZARDOUS' }] },
        { id: 'rt-ion-std', name: 'Ion Accelerator — Standard', phase: 'shooting', range: '72"', A: '6', skill: 4, S: 9, AP: -2, D: '3', count: 1, active: false, profileGroup: 'rt-main', abilities: [] },
        { id: 'rt-burst', name: 'Heavy Burst Cannon', phase: 'shooting', range: '36"', A: '12', skill: 4, S: 6, AP: -1, D: '2', count: 1, active: false, profileGroup: 'rt-main', abilities: [] },
        { id: 'rt-plasma', name: 'Twin Plasma Rifle', phase: 'shooting', range: '18"', A: '1', skill: 4, S: 8, AP: -3, D: '3', count: 1, active: true, abilities: [{ id: 'TWIN-LINKED' }] },
        { id: 'rt-fists', name: 'Riptide Fists', phase: 'fighting', range: 'Melee', A: '6', skill: 5, S: 6, AP: 0, D: '2', count: 1, active: true, abilities: [] }
      ]
    },

    // =========================================================================
    // LEAGUES OF VOTANN (1)
    // =========================================================================
    {
      id: 'lov-hearthguard', name: 'Einhyr Hearthguard', faction: 'Leagues of Votann', pts: 150,
      modelKey: 'votann-hearthguard', baseSize: '32mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 5, stats: { M: '5"', T: 5, Sv: 2, Inv: null, W: 2, Ld: '7+', OC: 1 },
      keywords: ['INFANTRY', 'EXO-ARMOUR', 'LEAGUES OF VOTANN'],
      abilities: [
        { id: 'lov-judgement', name: 'Eye of the Ancestors (+1 Hit & +1 Wound)', role: 'attacker', phase: 'both', defaultActive: false, description: 'Against Judged target: +1 Hit and +1 Wound.', effect: { hitMod: 1, woundMod: 1 } }
      ],
      weapons: [
        { id: 'lov-plasma', name: 'EtaCarn Plasma Gun', phase: 'shooting', range: '24"', A: '1', skill: 3, S: 8, AP: -3, D: '2', count: 5, active: true, profileGroup: 'lov-r', abilities: [] },
        { id: 'lov-volk', name: 'Volkanite Disintegrator', phase: 'shooting', range: '18"', A: '3', skill: 3, S: 5, AP: 0, D: '1', count: 5, active: false, profileGroup: 'lov-r', abilities: [{ id: 'DEVASTATING WOUNDS' }] },
        { id: 'lov-grenade', name: 'Exo-Armour Grenade Launcher', phase: 'shooting', range: '18"', A: 'D6', skill: 3, S: 4, AP: 0, D: '1', count: 5, active: true, abilities: [{ id: 'BLAST', value: 1 }] },
        { id: 'lov-gauntlet', name: 'Concussion Gauntlet', phase: 'fighting', range: 'Melee', A: '2', skill: 3, S: 9, AP: -2, D: '2', count: 5, active: true, abilities: [] }
      ]
    },

    // =========================================================================
    // GENESTEALER CULTS (1)
    // =========================================================================
    {
      id: 'gsc-aberrants', name: 'Aberrants', faction: 'Genestealer Cults', pts: 135,
      modelKey: 'aberrant', baseSize: '32mm', editionTag: '11th Ed · wh40k11ed', lastUpdated: '2026-12-09',
      models: 5, stats: { M: '6"', T: 6, Sv: 5, Inv: null, Fnp: 5, W: 3, Ld: '7+', OC: 1 },
      keywords: ['INFANTRY', 'GREAT DEVOURER', 'GENESTEALER CULTS'],
      abilities: [
        { id: 'gsc-hulking', name: 'Hulking Bodyguards (-1 Wound if S > T w/ Leader)', role: 'defender', phase: 'both', defaultActive: false, requiresLeaderAlive: true, description: '11th Ed: While a Character is leading this unit, subtract 1 from incoming Wound rolls if incoming Strength > Toughness.', effect: { woundModIfSGtT: -1 } }
      ],
      weapons: [
        { id: 'gsc-hammer', name: 'Aberrant Weapons (Power Hammer)', phase: 'fighting', range: 'Melee', A: '3', skill: 3, S: 7, AP: -2, D: '2', count: 5, active: true, abilities: [] }
      ]
    }
  ];

  // Ensure every single one of the 58 hand-crafted flagship units also exposes its official
  // optional 11th Edition Faction Army Rule toggles (matching all 948 Wahapedia roster units!).
  const FLAGSHIP_ARMY_RULES_BY_FACTION = {
    'Space Marines': [
      { id: 'oath-of-moment', name: 'Oath of Moment (Hit Re-roll)', role: 'attacker', phase: 'both', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: 'RR Hits', description: 'Space Marines Army Rule: Re-roll Hit rolls targeting your Oath of Moment target.', effect: { hitReroll: 'failed' } },
      { id: 'oath-codex-wound', name: 'Oath of Moment (+1 Wound)', role: 'attacker', phase: 'both', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: '+1 Wound', description: 'Space Marines Army Rule: +1 to Wound rolls against your Oath of Moment target.', effect: { woundMod: 1 } },
      { id: 'sm-devastator-doctrine', name: 'Devastator Doctrine ([ASSAULT])', role: 'attacker', phase: 'shooting', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: 'Ranged: [ASSAULT]', description: '11th Ed Combat Doctrines: This unit\'s ranged attacks gain [ASSAULT].', effect: { grantAbilities: [{ id: 'ASSAULT' }] } }
    ],
    'Orks': [
      { id: 'waaagh-riled-up', name: 'Waaagh! — Riled Up (5++ Inv)', role: 'both', phase: 'both', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: '5++ Inv, Ranged [ASSAULT]', description: '11th Ed Orks Army Rule: While Riled Up, this unit has 5+ Invulnerable Save and ranged attacks have [ASSAULT].', effect: { grantInv: 5, grantAbilities: [{ id: 'ASSAULT' }] } }
    ],
    'Chaos Space Marines': [
      { id: 'dark-pacts-sustained', name: 'Dark Pacts — Sustained Hits 1', role: 'attacker', phase: 'both', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: '[SUSTAINED HITS 1]', description: 'Chaos Space Marines Army Rule: Weapons gain [SUSTAINED HITS 1] until end of phase.', effect: { grantAbilities: [{ id: 'SUSTAINED HITS', value: 1 }] } },
      { id: 'dark-pacts-lethal', name: 'Dark Pacts — Lethal Hits', role: 'attacker', phase: 'both', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: '[LETHAL HITS]', description: 'Chaos Space Marines Army Rule: Weapons gain [LETHAL HITS] until end of phase.', effect: { grantAbilities: [{ id: 'LETHAL HITS' }] } }
    ],
    'World Eaters': [
      { id: 'khorne-sustained', name: 'Blessings — Martial Excellence', role: 'attacker', phase: 'fighting', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: 'Melee: [SUSTAINED HITS 1]', description: 'World Eaters Army Rule: Melee weapons gain [SUSTAINED HITS 1].', effect: { grantAbilities: [{ id: 'SUSTAINED HITS', value: 1 }] } },
      { id: 'khorne-lethal', name: 'Blessings — Warp Blades', role: 'attacker', phase: 'fighting', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: 'Melee: [LETHAL HITS]', description: 'World Eaters Army Rule: Melee weapons gain [LETHAL HITS].', effect: { grantAbilities: [{ id: 'LETHAL HITS' }] } },
      { id: 'khorne-fod', name: 'Blessings — Total Carnage', role: 'both', phase: 'fighting', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: 'Fight on Death 4+', description: 'World Eaters Army Rule: Destroyed models that have not fought can Fight on Death on a 4+.', effect: { fightOnDeathOn: 4 } }
    ],
    'Death Guard': [
      { id: 'nurgles-gift-afflicted', name: 'Nurgle\'s Gift — Afflicted (-1 T)', role: 'attacker', phase: 'both', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: '-1 Target T', description: 'Death Guard Army Rule: Afflicted enemy units within Contagion Range suffer -1 Toughness.', effect: { targetToughnessMod: -1 } },
      { id: 'nurgles-gift-skullsquirm', name: 'Nurgle\'s Gift — Rattlejoint (AP -1)', role: 'attacker', phase: 'both', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: 'AP -1 vs Afflicted', description: 'Death Guard Army Rule (Rattlejoint Ague): Worsen Afflicted target\'s Save by 1 (AP -1).', effect: { apMod: -1 } }
    ],
    'Thousand Sons': [
      { id: 'ts-twist-of-fate', name: 'Cabal Ritual — Twist of Fate (AP -1)', role: 'attacker', phase: 'both', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: 'AP -1 (Ritual)', description: 'Thousand Sons Army Rule (Cabal of Sorcerers): Improve AP of attacks targeting the afflicted enemy unit by 1.', effect: { apMod: -1 } },
      { id: 'ts-destinys-ruin', name: 'Cabal Ritual — Destiny\'s Ruin (RR Hit 1s)', role: 'attacker', phase: 'both', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: 'RR Hit 1s (Ritual)', description: 'Thousand Sons Army Rule (Cabal of Sorcerers): Re-roll Hit rolls of 1 against the targeted enemy unit.', effect: { hitReroll: 'ones' } }
    ],
    'Adeptus Custodes': [
      { id: 'katah-dacatarai', name: 'Martial Ka\'tah — Dacatarai', role: 'attacker', phase: 'fighting', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: 'Melee: [SUSTAINED HITS 1]', description: 'Adeptus Custodes Army Rule: Melee weapons gain [SUSTAINED HITS 1] while in Dacatarai stance.', effect: { grantAbilities: [{ id: 'SUSTAINED HITS', value: 1 }] } },
      { id: 'katah-rendax', name: 'Martial Ka\'tah — Rendax', role: 'attacker', phase: 'fighting', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: 'Melee: [LETHAL HITS]', description: 'Adeptus Custodes Army Rule: Melee weapons gain [LETHAL HITS] while in Rendax stance.', effect: { grantAbilities: [{ id: 'LETHAL HITS' }] } }
    ],
    'Astra Militarum': [
      { id: 'am-order-take-aim', name: 'Order: Take Aim! (+1 BS)', role: 'attacker', phase: 'shooting', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: 'Ranged: +1 BS', description: 'Astra Militarum Order: Improve Ballistic Skill of ranged weapons by 1.', effect: { bsImprove: 1 } },
      { id: 'am-order-fix-bayonets', name: 'Order: Fix Bayonets! (+1 WS)', role: 'attacker', phase: 'fighting', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: 'Melee: +1 WS', description: 'Astra Militarum Order: Improve Weapon Skill of melee weapons by 1.', effect: { wsImprove: 1 } }
    ],
    'Adeptus Mechanicus': [
      { id: 'adm-protector', name: 'Protector Imperative (+1 BS, Heavy)', role: 'attacker', phase: 'shooting', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: '+1 BS, [HEAVY]', description: 'Adeptus Mechanicus Army Rule: Ranged weapons improve BS by 1 and gain [HEAVY].', effect: { bsImprove: 1, grantAbilities: [{ id: 'HEAVY' }] } },
      { id: 'adm-conqueror', name: 'Conqueror Imperative (+1 WS, AP -1)', role: 'attacker', phase: 'both', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: '+1 WS, AP -1, [ASSAULT]', description: 'Adeptus Mechanicus Army Rule: Melee improves WS by 1, ranged gains [ASSAULT], and attacks improve AP by 1.', effect: { wsImprove: 1, apMod: -1, grantAbilities: [{ id: 'ASSAULT' }] } }
    ],
    'Drukhari': [
      { id: 'dru-pfp-empowered', name: 'Power from Pain — Empowered', role: 'attacker', phase: 'both', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: 'RR Hits', description: 'Drukhari Army Rule: Spend a Pain Token to Empower this unit and re-roll Hit rolls.', effect: { hitReroll: 'failed' } }
    ],
    'Tyranids': [
      { id: 'tyranid-synapse', name: 'Synapse Range (+1 S Melee)', role: 'attacker', phase: 'fighting', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: 'Melee: +1 S', description: 'Tyranids Army Rule: While within 6" of a friendly Synapse model, add 1 to melee Strength.', effect: { strengthMod: 1 } }
    ],
    'T\'au Empire': [
      { id: 'tau-ftgg-guided', name: 'For the Greater Good — Guided', role: 'attacker', phase: 'shooting', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: 'Ranged: +1 BS, [IGNORES COVER]', description: 'T\'au Empire Army Rule: Guided unit shooting a Spotted enemy improves BS by 1 and gains [IGNORES COVER].', effect: { bsImprove: 1, grantAbilities: [{ id: 'IGNORES COVER' }] } }
    ],
    'Leagues of Votann': [
      { id: 'lov-hostile-acq', name: 'Hostile Acquisition (+1 Hit)', role: 'attacker', phase: 'both', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: '+1 Hit', description: 'Leagues of Votann Army Rule (<7 YP): +1 to Hit rolls against enemy units within range of an objective.', effect: { hitMod: 1 } },
      { id: 'lov-fortify-takeover', name: 'Fortify Takeover (-1 Wound if S>T)', role: 'defender', phase: 'both', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: '-1 Wound if S>T', description: 'Leagues of Votann Army Rule (7+ YP): Incoming attacks with S > T suffer -1 to Wound rolls.', effect: { woundModIfSGtT: -1 } }
    ],
    'Imperial Knights': [
      { id: 'ik-lay-low', name: 'Code Chivalric — Lay Low the Tyrants', role: 'attacker', phase: 'both', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: 'RR Hit 1s, RR Wound 1s', description: 'Imperial Knights Army Rule: Re-roll Hit rolls of 1 and Wound rolls of 1.', effect: { hitReroll: 'ones', woundReroll: 'ones' } }
    ],
    'Chaos Knights': [
      { id: 'ck-harbingers-dread', name: 'Harbingers of Dread — Darkness', role: 'defender', phase: 'shooting', category: 'optional', isArmyRule: true, defaultActive: false, optionalReason: 'Army Rule', summary: 'Stealth vs enemy shooting beyond 12″', description: 'While Darkness is active, this unit gains Stealth against enemy units shooting from more than 12″ away in their Shooting phase.', effect: { stealthBeyond: 12 } }
    ]
  };

  for (const u of OFFICIAL_DATASHEETS) {
    const tmpls = FLAGSHIP_ARMY_RULES_BY_FACTION[u.faction];
    if (!tmpls || !tmpls.length) continue;
    u.abilities = u.abilities || [];
    const existingIds = new Set(u.abilities.map((a) => a.id));
    const existingNames = u.abilities.map((a) => String(a.name || '').toLowerCase());
    for (const t of tmpls) {
      if (existingIds.has(t.id)) {
        const match = u.abilities.find((a) => a.id === t.id);
        if (match) match.isArmyRule = true;
        continue;
      }
      // Avoid duplicating semantically identical hand-crafted flagship army toggles (e.g. tau-guided, tyranid-synapse, custodes-katah, adm-protector)
      const tKey = t.name.split('—')[0].split('(')[0].trim().toLowerCase();
      const tFullPrefix = t.name.split('(')[0].trim().toLowerCase();
      const matchedExisting = u.abilities.find((a) => {
        const nm = String(a.name || '').toLowerCase();
        if (nm.includes(tFullPrefix)) return true;
        if (t.id === 'tyranid-synapse' && nm.startsWith('synapse')) return true;
        if (tKey.length >= 6 && nm.includes(tKey) && !t.id.startsWith('oath-') && !t.id.startsWith('dark-pacts-') && !t.id.startsWith('khorne-') && !t.id.startsWith('katah-') && !t.id.startsWith('nurgles-gift') && !t.id.startsWith('am-order-') && !t.id.startsWith('ts-')) {
          return true;
        }
        return false;
      });
      if (matchedExisting) {
        matchedExisting.isArmyRule = true;
        continue;
      }
      u.abilities.push(JSON.parse(JSON.stringify(t)));
      existingIds.add(t.id);
    }
  }

  return {
    FACTION_META,
    OFFICIAL_DATASHEETS
  };
}));
