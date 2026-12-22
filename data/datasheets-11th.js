/**
 * Warhammer 40,000 — Verified Official 11th Edition Datasheets (Dec 2026 Baseline)
 * Verified against 11th Edition Codexes & Wahapedia 11th Ed Compendium (wh40k11ed)
 *
 * Schema supports live inline editing, custom units, and JSON import/export updates
 * whenever Games Workshop publishes a new Codex, Balance Dataslate, or MFM.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.W40K_DATASHEETS = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  const FACTION_META = {
    'Space Marines':      { color: '#2563eb', badge: 'ADEPTUS ASTARTES', accent: '#60a5fa' },
    'Orks':               { color: '#16a34a', badge: 'ORKS',             accent: '#4ade80' },
    'Chaos Space Marines':{ color: '#dc2626', badge: 'HERETIC ASTARTES', accent: '#f87171' },
    'Adeptus Custodes':   { color: '#d97706', badge: 'ADEPTUS CUSTODES', accent: '#fbbf24' },
    'Astra Militarum':    { color: '#4d7c0f', badge: 'ASTRA MILITARUM',  accent: '#a3e635' },
    'Tyranids':           { color: '#9333ea', badge: 'TYRANIDS',         accent: '#c084fc' },
    'Necrons':            { color: '#059669', badge: 'NECRONS',          accent: '#34d399' },
    'Aeldari':            { color: '#0284c7', badge: 'AELDARI',          accent: '#38bdf8' },
    'T\'au Empire':       { color: '#ea580c', badge: 'T\'AU EMPIRE',     accent: '#fb923c' },
    'Imperial Knights':   { color: '#7c3aed', badge: 'IMPERIAL KNIGHTS', accent: '#a78bfa' }
  };

  /**
   * Weapon ability object shape:
   * { id: 'LETHAL HITS', value?: number|string, keyword?: string, condition?: 'non-MONSTER/VEHICLE' | 'MONSTER/VEHICLE' | 'INFANTRY' | ... }
   *
   * Unit ability object shape:
   * { id, name, role: 'attacker'|'defender'|'both', phase: 'shooting'|'fighting'|'both',
   *   defaultActive: boolean, requiresCharge?: boolean, description: string, effect: {...} }
   */
  const OFFICIAL_DATASHEETS = [
    // =========================================================================
    // 1. SPACE MARINES — INTERCESSOR SQUAD (11th Ed Codex)
    // =========================================================================
    {
      id: 'sm-intercessor-squad',
      name: 'Intercessor Squad',
      faction: 'Space Marines',
      modelKey: 'intercessor',
      baseSize: '32mm',
      editionTag: '11th Ed · Wahapedia wh40k11ed',
      lastUpdated: '2026-12-09',
      models: 5,
      minModels: 5,
      maxModels: 10,
      stats: { M: '6"', T: 5, Sv: 3, Inv: null, W: 2, Ld: '6+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE', 'GRENADES', 'IMPERIUM', 'TACTICUS', 'INTERCESSOR SQUAD'],
      abilities: [
        {
          id: 'bolter-discipline',
          name: 'Bolter Discipline',
          role: 'attacker',
          phase: 'shooting',
          defaultActive: false,
          description: 'In your Shooting phase, if this unit or the target unit is within range of an objective, this unit\'s ranged attacks gain +1 to Hit rolls.',
          effect: { hitMod: 1 }
        },
        {
          id: 'oath-of-moment',
          name: 'Oath of Moment (Hit Re-roll)',
          role: 'attacker',
          phase: 'both',
          defaultActive: false,
          description: 'Faction Ability: Re-roll Hit rolls for attacks targeting your Oath of Moment target.',
          effect: { hitReroll: 'failed' }
        },
        {
          id: 'oath-codex-wound',
          name: 'Oath of Moment (Codex +1 Wound)',
          role: 'attacker',
          phase: 'both',
          defaultActive: false,
          description: 'Codex: Space Marines bonus (without divergent Chapter units): +1 to Wound rolls against your Oath of Moment target.',
          effect: { woundMod: 1 }
        }
      ],
      weapons: [
        {
          id: 'br-saturation',
          name: 'Bolt Rifle — Saturation',
          phase: 'shooting',
          range: '24"',
          A: '2',
          skill: 3,
          S: 5,
          AP: -1,
          D: '1',
          count: 5,
          active: true,
          profileGroup: 'bolt-rifle',
          abilities: [{ id: 'ASSAULT' }, { id: 'RAPID FIRE', value: 1 }]
        },
        {
          id: 'br-focused',
          name: 'Bolt Rifle — Focused Fire',
          phase: 'shooting',
          range: '24"',
          A: '1',
          skill: 3,
          S: 6,
          AP: -1,
          D: '2',
          count: 5,
          active: false,
          profileGroup: 'bolt-rifle',
          abilities: [{ id: 'RAPID FIRE', value: 1 }, { id: 'HEAVY' }]
        },
        {
          id: 'agl-frag',
          name: 'Astartes Grenade Launcher — Frag',
          phase: 'shooting',
          range: '24"',
          A: 'D3',
          skill: 3,
          S: 4,
          AP: 0,
          D: '1',
          count: 1,
          active: false,
          abilities: [{ id: 'BLAST', value: 1 }]
        },
        {
          id: 'agl-krak',
          name: 'Astartes Grenade Launcher — Krak',
          phase: 'shooting',
          range: '24"',
          A: '1',
          skill: 3,
          S: 9,
          AP: -2,
          D: 'D3',
          count: 1,
          active: false,
          abilities: []
        },
        {
          id: 'sm-bolt-pistol',
          name: 'Bolt Pistol',
          phase: 'shooting',
          range: '12"',
          A: '1',
          skill: 3,
          S: 4,
          AP: 0,
          D: '1',
          count: 5,
          active: false,
          abilities: [{ id: 'CLOSE-QUARTERS' }]
        },
        {
          id: 'knives-fists',
          name: 'Knives and Fists',
          phase: 'fighting',
          range: 'Melee',
          A: '3',
          skill: 3,
          S: 5,
          AP: 0,
          D: '1',
          count: 4,
          active: true,
          abilities: []
        },
        {
          id: 'sgt-power-fist',
          name: 'Power Fist (Sergeant)',
          phase: 'fighting',
          range: 'Melee',
          A: '3',
          skill: 3,
          S: 8,
          AP: -2,
          D: '2',
          count: 1,
          active: true,
          abilities: []
        }
      ]
    },

    // =========================================================================
    // 2. SPACE MARINES — ASSAULT INTERCESSOR SQUAD (11th Ed)
    // =========================================================================
    {
      id: 'sm-assault-intercessors',
      name: 'Assault Intercessor Squad',
      faction: 'Space Marines',
      modelKey: 'assault-intercessor',
      baseSize: '32mm',
      editionTag: '11th Ed · Wahapedia wh40k11ed',
      lastUpdated: '2026-12-09',
      models: 5,
      minModels: 5,
      maxModels: 10,
      stats: { M: '6"', T: 5, Sv: 3, Inv: null, W: 2, Ld: '6+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE', 'GRENADES', 'IMPERIUM', 'TACTICUS'],
      abilities: [
        {
          id: 'targeted-intercession',
          name: 'Targeted Intercession (On Charge)',
          role: 'attacker',
          phase: 'fighting',
          defaultActive: true,
          requiresCharge: true,
          description: 'If this unit made a Charge move this turn, this unit\'s melee attacks gain +1 Strength and improve AP by 1 (e.g. AP -1 → -2).',
          effect: { strengthMod: 1, apMod: -1 }
        },
        {
          id: 'oath-of-moment',
          name: 'Oath of Moment (Hit Re-roll)',
          role: 'attacker',
          phase: 'both',
          defaultActive: false,
          description: 'Faction Ability: Re-roll Hit rolls against your Oath of Moment target.',
          effect: { hitReroll: 'failed' }
        },
        {
          id: 'oath-codex-wound',
          name: 'Oath of Moment (Codex +1 Wound)',
          role: 'attacker',
          phase: 'both',
          defaultActive: false,
          description: 'Codex: Space Marines bonus: +1 to Wound rolls against your Oath of Moment target.',
          effect: { woundMod: 1 }
        }
      ],
      weapons: [
        {
          id: 'heavy-bolt-pistol',
          name: 'Heavy Bolt Pistol',
          phase: 'shooting',
          range: '18"',
          A: '1',
          skill: 3,
          S: 5,
          AP: -1,
          D: '1',
          count: 4,
          active: true,
          abilities: [{ id: 'CLOSE-QUARTERS' }]
        },
        {
          id: 'sgt-plasma-super',
          name: 'Plasma Pistol — Supercharge (Sgt)',
          phase: 'shooting',
          range: '12"',
          A: '1',
          skill: 3,
          S: 8,
          AP: -3,
          D: '2',
          count: 1,
          active: true,
          abilities: [{ id: 'CLOSE-QUARTERS' }, { id: 'HAZARDOUS' }]
        },
        {
          id: 'astartes-chainsword',
          name: 'Astartes Chainsword',
          phase: 'fighting',
          range: 'Melee',
          A: '4',
          skill: 3,
          S: 5,
          AP: -1,
          D: '1',
          count: 4,
          active: true,
          abilities: []
        },
        {
          id: 'sgt-pf-assault',
          name: 'Power Fist (Sergeant)',
          phase: 'fighting',
          range: 'Melee',
          A: '3',
          skill: 3,
          S: 8,
          AP: -2,
          D: '2',
          count: 1,
          active: true,
          abilities: []
        }
      ]
    },

    // =========================================================================
    // 3. SPACE MARINES — TERMINATOR SQUAD (11th Ed)
    // =========================================================================
    {
      id: 'sm-terminator-squad',
      name: 'Terminator Squad',
      faction: 'Space Marines',
      modelKey: 'terminator',
      baseSize: '40mm',
      editionTag: '11th Ed · Wahapedia wh40k11ed',
      lastUpdated: '2026-12-09',
      models: 5,
      minModels: 5,
      maxModels: 10,
      stats: { M: '5"', T: 6, Sv: 2, Inv: 4, W: 3, Ld: '6+', OC: 1 },
      keywords: ['INFANTRY', 'IMPERIUM', 'TERMINATOR'],
      abilities: [
        {
          id: 'fury-of-the-first',
          name: 'Fury of the First (+1 Hit vs Oath)',
          role: 'attacker',
          phase: 'both',
          defaultActive: false,
          description: 'Each time a model in this unit makes an attack targeting your Oath of Moment target, add 1 to the Hit roll.',
          effect: { hitMod: 1 }
        },
        {
          id: 'oath-of-moment',
          name: 'Oath of Moment (Hit Re-roll)',
          role: 'attacker',
          phase: 'both',
          defaultActive: false,
          description: 'Faction Ability: Re-roll Hit rolls against your Oath of Moment target.',
          effect: { hitReroll: 'failed' }
        },
        {
          id: 'oath-codex-wound',
          name: 'Oath of Moment (Codex +1 Wound)',
          role: 'attacker',
          phase: 'both',
          defaultActive: false,
          description: 'Codex: Space Marines bonus: +1 to Wound rolls against your Oath of Moment target.',
          effect: { woundMod: 1 }
        }
      ],
      weapons: [
        {
          id: 'term-storm-bolter',
          name: 'Storm Bolter',
          phase: 'shooting',
          range: '24"',
          A: '2',
          skill: 3,
          S: 4,
          AP: 0,
          D: '1',
          count: 4,
          active: true,
          abilities: [{ id: 'RAPID FIRE', value: 2 }]
        },
        {
          id: 'term-assault-cannon',
          name: 'Assault Cannon',
          phase: 'shooting',
          range: '24"',
          A: '6',
          skill: 3,
          S: 6,
          AP: 0,
          D: '1',
          count: 1,
          active: true,
          abilities: [{ id: 'SUSTAINED HITS', value: 1 }]
        },
        {
          id: 'term-heavy-flamer',
          name: 'Heavy Flamer',
          phase: 'shooting',
          range: '12"',
          A: 'D6',
          skill: null,
          S: 5,
          AP: -1,
          D: '1',
          count: 1,
          active: false,
          abilities: [{ id: 'IGNORES COVER' }, { id: 'TORRENT' }]
        },
        {
          id: 'term-cyclone-krak',
          name: 'Cyclone Missile Launcher — Krak',
          phase: 'shooting',
          range: '36"',
          A: '2',
          skill: 3,
          S: 9,
          AP: -2,
          D: 'D3',
          count: 1,
          active: false,
          abilities: []
        },
        {
          id: 'term-cyclone-frag',
          name: 'Cyclone Missile Launcher — Frag',
          phase: 'shooting',
          range: '36"',
          A: 'D6',
          skill: 3,
          S: 4,
          AP: 0,
          D: '1',
          count: 1,
          active: false,
          abilities: [{ id: 'BLAST', value: 1 }]
        },
        {
          id: 'term-power-fist',
          name: 'Power Fist',
          phase: 'fighting',
          range: 'Melee',
          A: '3',
          skill: 3,
          S: 8,
          AP: -2,
          D: '2',
          count: 5,
          active: true,
          abilities: []
        },
        {
          id: 'term-chainfist',
          name: 'Chainfist',
          phase: 'fighting',
          range: 'Melee',
          A: '3',
          skill: 4,
          S: 8,
          AP: -2,
          D: '2',
          count: 5,
          active: false,
          abilities: [{ id: 'ANTI', keyword: 'VEHICLE', value: 3 }]
        }
      ]
    },

    // =========================================================================
    // 4. SPACE MARINES — ERADICATOR SQUAD (11th Ed)
    // =========================================================================
    {
      id: 'sm-eradicator-squad',
      name: 'Eradicator Squad',
      faction: 'Space Marines',
      modelKey: 'eradicator',
      baseSize: '40mm',
      editionTag: '11th Ed · Wahapedia wh40k11ed',
      lastUpdated: '2026-12-09',
      models: 3,
      minModels: 3,
      maxModels: 6,
      stats: { M: '5"', T: 6, Sv: 3, Inv: null, W: 3, Ld: '6+', OC: 1 },
      keywords: ['INFANTRY', 'GRENADES', 'IMPERIUM', 'GRAVIS'],
      abilities: [
        {
          id: 'total-obliteration',
          name: 'Total Obliteration (vs Monster/Vehicle)',
          role: 'attacker',
          phase: 'shooting',
          defaultActive: true,
          description: 'When making ranged attacks against a MONSTER or VEHICLE unit, re-roll Hit rolls, re-roll Wound rolls, and re-roll Damage rolls.',
          effect: { targetKeyword: ['MONSTER', 'VEHICLE'], hitReroll: 'failed', woundReroll: 'failed', damageReroll: true }
        },
        {
          id: 'oath-of-moment',
          name: 'Oath of Moment (Hit Re-roll)',
          role: 'attacker',
          phase: 'both',
          defaultActive: false,
          description: 'Re-roll Hit rolls against your Oath of Moment target.',
          effect: { hitReroll: 'failed' }
        }
      ],
      weapons: [
        {
          id: 'erad-melta-rifle',
          name: 'Melta Rifle',
          phase: 'shooting',
          range: '18"',
          A: '1',
          skill: 3,
          S: 9,
          AP: -4,
          D: 'D6',
          count: 2,
          active: true,
          abilities: [{ id: 'MELTA', value: 2 }]
        },
        {
          id: 'erad-multi-melta',
          name: 'Multi-Melta',
          phase: 'shooting',
          range: '18"',
          A: '2',
          skill: 4,
          S: 10,
          AP: -4,
          D: 'D6',
          count: 1,
          active: true,
          abilities: [{ id: 'HEAVY' }, { id: 'MELTA', value: 2 }, { id: 'TWIN-LINKED' }]
        },
        {
          id: 'erad-ccw',
          name: 'Close Combat Weapon',
          phase: 'fighting',
          range: 'Melee',
          A: '3',
          skill: 3,
          S: 4,
          AP: 0,
          D: '1',
          count: 3,
          active: true,
          abilities: []
        }
      ]
    },

    // =========================================================================
    // 5. SPACE MARINES — REDEMPTOR DREADNOUGHT (11th Ed)
    // =========================================================================
    {
      id: 'sm-redemptor-dreadnought',
      name: 'Redemptor Dreadnought',
      faction: 'Space Marines',
      modelKey: 'redemptor-dreadnought',
      baseSize: '90mm',
      editionTag: '11th Ed · Wahapedia wh40k11ed',
      lastUpdated: '2026-12-09',
      models: 1,
      minModels: 1,
      maxModels: 1,
      stats: { M: '8"', T: 10, Sv: 2, Inv: null, W: 12, Ld: '6+', OC: 4 },
      keywords: ['VEHICLE', 'WALKER', 'IMPERIUM', 'DREADNOUGHT'],
      abilities: [
        {
          id: 'duty-eternal-11th',
          name: 'Duty Eternal (-1 Wound if S > T)',
          role: 'defender',
          phase: 'both',
          defaultActive: true,
          description: '11th Ed Datasheet Ability: Each time an attack targets this unit, if that attack\'s Strength is greater than this unit\'s Toughness, subtract 1 from the Wound roll.',
          effect: { woundModIfSGtT: -1 }
        },
        {
          id: 'oath-of-moment',
          name: 'Oath of Moment (Hit Re-roll)',
          role: 'attacker',
          phase: 'both',
          defaultActive: false,
          description: 'Re-roll Hit rolls against your Oath of Moment target.',
          effect: { hitReroll: 'failed' }
        }
      ],
      weapons: [
        {
          id: 'macro-plasma-super',
          name: 'Macro Plasma Incinerator — Supercharge',
          phase: 'shooting',
          range: '36"',
          A: 'D3+3',
          skill: 3,
          S: 10,
          AP: -4,
          D: '3',
          count: 1,
          active: true,
          abilities: [{ id: 'BLAST', value: 1 }, { id: 'HAZARDOUS' }]
        },
        {
          id: 'macro-plasma-std',
          name: 'Macro Plasma Incinerator — Standard',
          phase: 'shooting',
          range: '36"',
          A: 'D3+3',
          skill: 3,
          S: 9,
          AP: -3,
          D: '2',
          count: 1,
          active: false,
          abilities: [{ id: 'BLAST', value: 1 }]
        },
        {
          id: 'onslaught-gatling',
          name: 'Onslaught Gatling Cannon',
          phase: 'shooting',
          range: '24"',
          A: '8',
          skill: 3,
          S: 5,
          AP: -1,
          D: '1',
          count: 1,
          active: true,
          abilities: [{ id: 'DEVASTATING WOUNDS', condition: 'non-MONSTER/VEHICLE' }]
        },
        {
          id: 'heavy-onslaught',
          name: 'Heavy Onslaught Gatling Cannon',
          phase: 'shooting',
          range: '24"',
          A: '12',
          skill: 3,
          S: 6,
          AP: -1,
          D: '1',
          count: 1,
          active: false,
          abilities: [{ id: 'DEVASTATING WOUNDS', condition: 'non-MONSTER/VEHICLE' }]
        },
        {
          id: 'redemptor-fist',
          name: 'Redemptor Fist',
          phase: 'fighting',
          range: 'Melee',
          A: '5',
          skill: 3,
          S: 12,
          AP: -3,
          D: 'D3+3',
          count: 1,
          active: true,
          abilities: []
        }
      ]
    },

    // =========================================================================
    // 6. ORKS — BOYZ (11th Ed Codex: Orks — Aug 2026)
    // =========================================================================
    {
      id: 'ork-boyz',
      name: 'Ork Boyz',
      faction: 'Orks',
      modelKey: 'ork-boyz',
      baseSize: '32mm',
      editionTag: '11th Ed Codex: Orks (Aug 2026)',
      lastUpdated: '2026-12-09',
      models: 10,
      minModels: 10,
      maxModels: 20,
      stats: { M: '6"', T: 5, Sv: 5, Inv: null, W: 1, Ld: '7+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE', 'MOB', 'GRENADES', 'ORKS'],
      abilities: [
        {
          id: 'tide-of-muscle',
          name: 'Tide of Muscle (Charge → Lethal Hits)',
          role: 'attacker',
          phase: 'fighting',
          defaultActive: true,
          requiresCharge: true,
          description: 'In the Fight phase, if this unit made a Charge move this turn, this unit\'s melee attacks gain [LETHAL HITS].',
          effect: { grantAbility: { id: 'LETHAL HITS' } }
        },
        {
          id: 'ammo-runts',
          name: 'Ammo Runts (1/Battle +1 Hit Shooting)',
          role: 'attacker',
          phase: 'shooting',
          defaultActive: false,
          description: 'Once per battle in your Shooting phase, this unit\'s ranged attacks gain +1 to Hit rolls.',
          effect: { hitMod: 1 }
        },
        {
          id: 'waaagh-riled-up',
          name: 'Waaagh! — Riled Up (5+ Invuln & Assault)',
          role: 'both',
          phase: 'both',
          defaultActive: false,
          description: '11th Ed Waaagh! War Cry: While riled up, unit gains a 5+ Invulnerable Save and ranged attacks gain [ASSAULT].',
          effect: { grantInv: 5, grantShootingAbility: { id: 'ASSAULT' } }
        }
      ],
      weapons: [
        {
          id: 'ork-shoota',
          name: 'Shoota',
          phase: 'shooting',
          range: '18"',
          A: '2',
          skill: 5,
          S: 4,
          AP: 0,
          D: '1',
          count: 8,
          active: true,
          abilities: [
            { id: 'LETHAL HITS', condition: 'non-MONSTER/VEHICLE' },
            { id: 'RAPID FIRE', value: 1 }
          ]
        },
        {
          id: 'ork-rokkit-blasta',
          name: 'Rokkit Launcha — Blasta',
          phase: 'shooting',
          range: '24"',
          A: '2',
          skill: 5,
          S: 4,
          AP: 0,
          D: '1',
          count: 1,
          active: true,
          abilities: [{ id: 'BLAST', value: 2 }]
        },
        {
          id: 'ork-rokkit-busta',
          name: 'Rokkit Launcha — Busta',
          phase: 'shooting',
          range: '24"',
          A: '2',
          skill: 5,
          S: 10,
          AP: -2,
          D: '3',
          count: 1,
          active: false,
          abilities: []
        },
        {
          id: 'ork-slugga',
          name: 'Slugga',
          phase: 'shooting',
          range: '12"',
          A: '1',
          skill: 5,
          S: 4,
          AP: 0,
          D: '1',
          count: 10,
          active: false,
          abilities: [
            { id: 'CLOSE-QUARTERS' },
            { id: 'LETHAL HITS', condition: 'non-MONSTER/VEHICLE' }
          ]
        },
        {
          id: 'ork-choppa',
          name: 'Choppa',
          phase: 'fighting',
          range: 'Melee',
          A: '3',
          skill: 3,
          S: 5,
          AP: -1,
          D: '1',
          count: 9,
          active: true,
          abilities: []
        },
        {
          id: 'nob-power-klaw',
          name: 'Power Klaw (Boss Nob)',
          phase: 'fighting',
          range: 'Melee',
          A: '3',
          skill: 3,
          S: 10,
          AP: -2,
          D: '2',
          count: 1,
          active: true,
          abilities: []
        },
        {
          id: 'nob-kustom-choppa',
          name: 'Kustom Choppa (Boss Nob)',
          phase: 'fighting',
          range: 'Melee',
          A: '4',
          skill: 3,
          S: 5,
          AP: -2,
          D: '2',
          count: 1,
          active: false,
          abilities: []
        }
      ]
    },

    // =========================================================================
    // 7. ORKS — WARBOSS (11th Ed Codex: Orks — Aug 2026)
    // =========================================================================
    {
      id: 'ork-warboss',
      name: 'Warboss',
      faction: 'Orks',
      modelKey: 'ork-warboss',
      baseSize: '40mm',
      editionTag: '11th Ed Codex: Orks (Aug 2026)',
      lastUpdated: '2026-12-09',
      models: 1,
      minModels: 1,
      maxModels: 1,
      stats: { M: '6"', T: 6, Sv: 4, Inv: null, W: 6, Ld: '6+', OC: 1 },
      keywords: ['INFANTRY', 'CHARACTER', 'GRENADES', 'WARBOSS', 'ORKS'],
      abilities: [
        {
          id: 'might-is-right',
          name: 'Might Is Right (Charge: +3 A, +2 S)',
          role: 'attacker',
          phase: 'fighting',
          defaultActive: true,
          requiresCharge: true,
          description: '11th Ed Warboss Ability: If this unit made a Charge move this turn, this model\'s melee attacks gain +3 Attacks and +2 Strength.',
          effect: { attacksMod: 3, strengthMod: 2 }
        },
        {
          id: 'boss-ammo-runt',
          name: 'Boss\' Ammo Runt (1/Battle +1 Hit)',
          role: 'attacker',
          phase: 'shooting',
          defaultActive: false,
          description: 'Once per battle in your Shooting phase, this model\'s ranged attacks gain +1 to Hit rolls.',
          effect: { hitMod: 1 }
        },
        {
          id: 'waaagh-riled-up',
          name: 'Waaagh! — Riled Up (5+ Invuln)',
          role: 'defender',
          phase: 'both',
          defaultActive: false,
          description: 'While riled up via Waaagh!, model has a 5+ Invulnerable Save.',
          effect: { grantInv: 5 }
        }
      ],
      weapons: [
        {
          id: 'wb-kombi',
          name: 'Kombi-Weapon',
          phase: 'shooting',
          range: '24"',
          A: '1',
          skill: 5,
          S: 4,
          AP: 0,
          D: '1',
          count: 1,
          active: true,
          abilities: [
            { id: 'ANTI', keyword: 'INFANTRY', value: 4 },
            { id: 'DEVASTATING WOUNDS' },
            { id: 'RAPID FIRE', value: 1 }
          ]
        },
        {
          id: 'wb-twin-slugga',
          name: 'Twin Slugga',
          phase: 'shooting',
          range: '12"',
          A: '2',
          skill: 5,
          S: 4,
          AP: 0,
          D: '1',
          count: 1,
          active: true,
          abilities: [{ id: 'CLOSE-QUARTERS' }, { id: 'TWIN-LINKED' }]
        },
        {
          id: 'wb-power-klaw',
          name: 'Power Klaw',
          phase: 'fighting',
          range: 'Melee',
          A: '6',
          skill: 2,
          S: 12,
          AP: -2,
          D: '2',
          count: 1,
          active: true,
          abilities: []
        },
        {
          id: 'wb-kustom-choppa',
          name: 'Kustom Choppa',
          phase: 'fighting',
          range: 'Melee',
          A: '6',
          skill: 2,
          S: 7,
          AP: -2,
          D: '2',
          count: 1,
          active: false,
          abilities: [{ id: 'CLEAVE', value: 2 }]
        }
      ]
    },

    // =========================================================================
    // 8. ORKS — GHAZGHKULL THRAKA (11th Ed Codex: Orks — Aug 2026)
    // =========================================================================
    {
      id: 'ork-ghazghkull',
      name: 'Ghazghkull Thraka',
      faction: 'Orks',
      modelKey: 'ghazghkull',
      baseSize: '80mm',
      editionTag: '11th Ed Codex: Orks (Aug 2026)',
      lastUpdated: '2026-12-09',
      models: 1,
      minModels: 1,
      maxModels: 1,
      stats: { M: '8"', T: 10, Sv: 2, Inv: 4, W: 16, Ld: '6+', OC: 4 },
      keywords: ['INFANTRY', 'CHARACTER', 'EPIC HERO', 'WARBOSS', 'ORKS'],
      abilities: [
        {
          id: 'prophet-great-waaagh',
          name: 'Prophet of da Great Waaagh! (+1 Hit & +1 Wound Melee)',
          role: 'attacker',
          phase: 'fighting',
          defaultActive: true,
          description: 'Aura (6"): Friendly ORKS units within 6" add +1 to Hit rolls and +1 to Wound rolls for melee attacks.',
          effect: { hitMod: 1, woundMod: 1 }
        }
      ],
      weapons: [
        {
          id: 'morks-roar-aimed',
          name: 'Mork\'s Roar — Aimed',
          phase: 'shooting',
          range: '36"',
          A: '12',
          skill: 5,
          S: 6,
          AP: -1,
          D: '1',
          count: 1,
          active: true,
          abilities: [
            { id: 'LETHAL HITS', condition: 'non-MONSTER/VEHICLE' },
            { id: 'RAPID FIRE', value: 4 }
          ]
        },
        {
          id: 'morks-roar-pb',
          name: 'Mork\'s Roar — Point Blank',
          phase: 'shooting',
          range: '9"',
          A: '2D6+2',
          skill: null,
          S: 6,
          AP: -1,
          D: '1',
          count: 1,
          active: false,
          abilities: [{ id: 'CLOSE-QUARTERS' }, { id: 'TORRENT' }]
        },
        {
          id: 'gorks-klaw',
          name: 'Gork\'s Klaw',
          phase: 'fighting',
          range: 'Melee',
          A: '7',
          skill: 2,
          S: 14,
          AP: -3,
          D: '4',
          count: 1,
          active: true,
          abilities: [{ id: 'CLEAVE', value: 2 }, { id: 'DEVASTATING WOUNDS' }]
        },
        {
          id: 'adamantine-eadbutt',
          name: 'Adamantine \'Eadbutt',
          phase: 'fighting',
          range: 'Melee',
          A: '1',
          skill: 2,
          S: 14,
          AP: -2,
          D: 'D3+3',
          count: 1,
          active: true,
          abilities: [{ id: 'DEVASTATING WOUNDS' }, { id: 'EXTRA ATTACKS' }, { id: 'PRECISION' }]
        }
      ]
    },

    // =========================================================================
    // 9. CHAOS SPACE MARINES — LEGIONARIES (11th Ed)
    // =========================================================================
    {
      id: 'csm-legionaries',
      name: 'Legionaries',
      faction: 'Chaos Space Marines',
      modelKey: 'csm-legionaries',
      baseSize: '32mm',
      editionTag: '11th Ed · Wahapedia wh40k11ed',
      lastUpdated: '2026-12-09',
      models: 5,
      minModels: 5,
      maxModels: 10,
      stats: { M: '6"', T: 5, Sv: 3, Inv: null, W: 2, Ld: '6+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE', 'CHAOS', 'GRENADES', 'HERETIC ASTARTES'],
      abilities: [
        {
          id: 'dark-pacts-sustained',
          name: 'Dark Pacts — Sustained Hits 1',
          role: 'attacker',
          phase: 'both',
          defaultActive: true,
          description: 'Faction Ability: Weapons gain [SUSTAINED HITS 1] until end of phase (take Leadership test after choosing).',
          effect: { grantAbility: { id: 'SUSTAINED HITS', value: 1 } }
        },
        {
          id: 'dark-pacts-lethal',
          name: 'Dark Pacts — Lethal Hits',
          role: 'attacker',
          phase: 'both',
          defaultActive: false,
          description: 'Faction Ability: Weapons gain [LETHAL HITS] until end of phase.',
          effect: { grantAbility: { id: 'LETHAL HITS' } }
        },
        {
          id: 'veterans-long-war',
          name: 'Veterans of the Long War (Re-roll Wound 1s / Full on Obj)',
          role: 'attacker',
          phase: 'fighting',
          defaultActive: true,
          description: 'Melee attacks re-roll Wound rolls of 1, or full Wound re-rolls if targeting a unit within range of an objective.',
          effect: { woundReroll: 'failed' }
        }
      ],
      weapons: [
        {
          id: 'csm-boltgun',
          name: 'Boltgun',
          phase: 'shooting',
          range: '24"',
          A: '2',
          skill: 3,
          S: 5,
          AP: -1,
          D: '1',
          count: 3,
          active: true,
          abilities: []
        },
        {
          id: 'csm-plasma-super',
          name: 'Plasma Gun — Supercharge',
          phase: 'shooting',
          range: '24"',
          A: '1',
          skill: 3,
          S: 8,
          AP: -3,
          D: '2',
          count: 1,
          active: true,
          abilities: [{ id: 'HAZARDOUS' }, { id: 'RAPID FIRE', value: 1 }]
        },
        {
          id: 'csm-lascannon',
          name: 'Lascannon',
          phase: 'shooting',
          range: '48"',
          A: '1',
          skill: 4,
          S: 12,
          AP: -3,
          D: 'D6+1',
          count: 1,
          active: true,
          abilities: [{ id: 'HEAVY' }]
        },
        {
          id: 'csm-meltagun',
          name: 'Meltagun',
          phase: 'shooting',
          range: '12"',
          A: '1',
          skill: 3,
          S: 9,
          AP: -4,
          D: 'D6',
          count: 1,
          active: false,
          abilities: [{ id: 'MELTA', value: 2 }]
        },
        {
          id: 'csm-heavy-bolter',
          name: 'Heavy Bolter',
          phase: 'shooting',
          range: '36"',
          A: '3',
          skill: 4,
          S: 5,
          AP: -1,
          D: '2',
          count: 1,
          active: false,
          abilities: [{ id: 'HEAVY' }, { id: 'SUSTAINED HITS', value: 1 }]
        },
        {
          id: 'csm-chainsword',
          name: 'Astartes Chainsword',
          phase: 'fighting',
          range: 'Melee',
          A: '4',
          skill: 3,
          S: 5,
          AP: -1,
          D: '1',
          count: 3,
          active: true,
          abilities: []
        },
        {
          id: 'csm-heavy-melee',
          name: 'Heavy Melee Weapon',
          phase: 'fighting',
          range: 'Melee',
          A: '3',
          skill: 3,
          S: 8,
          AP: -2,
          D: '2',
          count: 2,
          active: true,
          abilities: []
        }
      ]
    },

    // =========================================================================
    // 10. ADEPTUS CUSTODES — CUSTODIAN GUARD (11th Ed Sodality)
    // =========================================================================
    {
      id: 'custodes-guard',
      name: 'Custodian Guard',
      faction: 'Adeptus Custodes',
      modelKey: 'custodian-guard',
      baseSize: '40mm',
      editionTag: '11th Ed · Wahapedia wh40k11ed',
      lastUpdated: '2026-12-09',
      models: 5,
      minModels: 4,
      maxModels: 5,
      stats: { M: '8"', T: 7, Sv: 2, Inv: 4, W: 5, Ld: '6+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE', 'IMPERIUM', 'ADEPTUS CUSTODES'],
      abilities: [
        {
          id: 'impenetrable-defence',
          name: 'Impenetrable Defence (Obj → Sustained 1)',
          role: 'attacker',
          phase: 'both',
          defaultActive: false,
          description: 'If this unit or target is within range of an objective, attacks gain [SUSTAINED HITS 1 (non-MONSTER/VEHICLE)].',
          effect: { grantAbility: { id: 'SUSTAINED HITS', value: 1, condition: 'non-MONSTER/VEHICLE' } }
        },
        {
          id: 'martial-katah-sustained',
          name: 'Martial Ka\'tah — Dacatarai (Sustained Hits 1)',
          role: 'attacker',
          phase: 'fighting',
          defaultActive: true,
          description: 'Army Rule (Melee): Select Dacatarai stance to grant melee weapons [SUSTAINED HITS 1].',
          effect: { grantAbility: { id: 'SUSTAINED HITS', value: 1 } }
        },
        {
          id: 'martial-katah-lethal',
          name: 'Martial Ka\'tah — Rendax (Lethal Hits)',
          role: 'attacker',
          phase: 'fighting',
          defaultActive: false,
          description: 'Army Rule (Melee): Select Rendax stance to grant melee weapons [LETHAL HITS].',
          effect: { grantAbility: { id: 'LETHAL HITS' } }
        }
      ],
      weapons: [
        {
          id: 'guardian-spear-ranged',
          name: 'Guardian Spear (Ranged)',
          phase: 'shooting',
          range: '24"',
          A: '2',
          skill: 2,
          S: 5,
          AP: -1,
          D: '2',
          count: 5,
          active: true,
          abilities: [{ id: 'ASSAULT' }, { id: 'RAPID FIRE', value: 2 }]
        },
        {
          id: 'guardian-spear-melee',
          name: 'Guardian Spear (Melee)',
          phase: 'fighting',
          range: 'Melee',
          A: '6',
          skill: 2,
          S: 8,
          AP: -2,
          D: '2',
          count: 5,
          active: true,
          abilities: []
        }
      ]
    },

    // =========================================================================
    // 11. ASTRA MILITARUM — LEMAN RUSS BATTLE TANK (11th Ed)
    // =========================================================================
    {
      id: 'am-leman-russ',
      name: 'Leman Russ Battle Tank',
      faction: 'Astra Militarum',
      modelKey: 'leman-russ',
      baseSize: 'Hull (No Base)',
      editionTag: '11th Ed · Wahapedia wh40k11ed',
      lastUpdated: '2026-12-09',
      models: 1,
      minModels: 1,
      maxModels: 1,
      stats: { M: '10"', T: 11, Sv: 2, Inv: null, W: 13, Ld: '7+', OC: 3 },
      keywords: ['VEHICLE', 'IMPERIUM', 'SQUADRON', 'SMOKE', 'LEMAN RUSS'],
      abilities: [
        {
          id: 'armoured-spearhead-1s',
          name: 'Armoured Spearhead (Re-roll Hit 1s)',
          role: 'attacker',
          phase: 'both',
          defaultActive: true,
          description: 'Re-roll Hit rolls of 1 for attacks made by this model.',
          effect: { hitReroll: 'ones' }
        },
        {
          id: 'armoured-spearhead-full',
          name: 'Armoured Spearhead (Full Re-roll on Obj)',
          role: 'attacker',
          phase: 'both',
          defaultActive: false,
          description: 'If targeting an enemy unit within range of an objective marker you do not control, re-roll the full Hit roll.',
          effect: { hitReroll: 'failed' }
        }
      ],
      weapons: [
        {
          id: 'lr-battle-cannon',
          name: 'Leman Russ Battle Cannon',
          phase: 'shooting',
          range: '48"',
          A: 'D6+3',
          skill: 4,
          S: 10,
          AP: -1,
          D: '2',
          count: 1,
          active: true,
          abilities: [{ id: 'BLAST', value: 1 }]
        },
        {
          id: 'lr-hull-lascannon',
          name: 'Lascannon (Hull)',
          phase: 'shooting',
          range: '48"',
          A: '1',
          skill: 4,
          S: 12,
          AP: -3,
          D: 'D6+1',
          count: 1,
          active: true,
          abilities: []
        },
        {
          id: 'lr-sponson-mm',
          name: 'Multi-Melta (Sponsons)',
          phase: 'shooting',
          range: '18"',
          A: '2',
          skill: 4,
          S: 9,
          AP: -4,
          D: 'D6',
          count: 2,
          active: true,
          abilities: [{ id: 'MELTA', value: 2 }]
        },
        {
          id: 'lr-sponson-hb',
          name: 'Heavy Bolter (Sponsons)',
          phase: 'shooting',
          range: '36"',
          A: '3',
          skill: 4,
          S: 5,
          AP: -1,
          D: '2',
          count: 2,
          active: false,
          abilities: [{ id: 'SUSTAINED HITS', value: 1 }]
        },
        {
          id: 'lr-tracks',
          name: 'Armoured Tracks',
          phase: 'fighting',
          range: 'Melee',
          A: '6',
          skill: 4,
          S: 6,
          AP: 0,
          D: '1',
          count: 1,
          active: true,
          abilities: []
        }
      ]
    },

    // =========================================================================
    // 12. TYRANIDS — TERMAGANTS (11th Ed)
    // =========================================================================
    {
      id: 'tyr-termagants',
      name: 'Termagants',
      faction: 'Tyranids',
      modelKey: 'termagant',
      baseSize: '28.5mm',
      editionTag: '11th Ed · Wahapedia wh40k11ed',
      lastUpdated: '2026-12-09',
      models: 10,
      minModels: 10,
      maxModels: 20,
      stats: { M: '6"', T: 3, Sv: 5, Inv: null, W: 1, Ld: '8+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE', 'GREAT DEVOURER', 'ENDLESS MULTITUDE', 'TYRANIDS'],
      abilities: [
        {
          id: 'synapse-melee',
          name: 'Synapse (+1 Strength Melee)',
          role: 'attacker',
          phase: 'fighting',
          defaultActive: false,
          description: 'Faction Rule: While within Synapse range (6"), Tyranids units add +1 to the Strength characteristic of melee weapons.',
          effect: { strengthMod: 1 }
        }
      ],
      weapons: [
        {
          id: 'tyr-fleshborer',
          name: 'Fleshborer',
          phase: 'shooting',
          range: '18"',
          A: '1',
          skill: 4,
          S: 5,
          AP: 0,
          D: '1',
          count: 10,
          active: true,
          abilities: [{ id: 'ASSAULT' }]
        },
        {
          id: 'tyr-devourer',
          name: 'Termagant Devourer',
          phase: 'shooting',
          range: '18"',
          A: '2',
          skill: 4,
          S: 4,
          AP: 0,
          D: '1',
          count: 10,
          active: false,
          abilities: []
        },
        {
          id: 'tyr-spinefists',
          name: 'Termagant Spinefists',
          phase: 'shooting',
          range: '12"',
          A: '2',
          skill: 4,
          S: 3,
          AP: 0,
          D: '1',
          count: 10,
          active: false,
          abilities: [{ id: 'ASSAULT' }, { id: 'CLOSE-QUARTERS' }, { id: 'TWIN-LINKED' }]
        },
        {
          id: 'tyr-strangleweb',
          name: 'Strangleweb',
          phase: 'shooting',
          range: '18"',
          A: 'D6',
          skill: null,
          S: 2,
          AP: 0,
          D: '1',
          count: 1,
          active: false,
          abilities: [{ id: 'ASSAULT' }, { id: 'DEVASTATING WOUNDS' }, { id: 'TORRENT' }]
        },
        {
          id: 'tyr-claws',
          name: 'Chitinous Claws and Teeth',
          phase: 'fighting',
          range: 'Melee',
          A: '1',
          skill: 4,
          S: 3,
          AP: 0,
          D: '1',
          count: 10,
          active: true,
          abilities: []
        }
      ]
    },

    // =========================================================================
    // 13. TYRANIDS — HIVE TYRANT (11th Ed)
    // =========================================================================
    {
      id: 'tyr-hive-tyrant',
      name: 'Hive Tyrant',
      faction: 'Tyranids',
      modelKey: 'hive-tyrant',
      baseSize: '60mm',
      editionTag: '11th Ed · Wahapedia wh40k11ed',
      lastUpdated: '2026-12-09',
      models: 1,
      minModels: 1,
      maxModels: 1,
      stats: { M: '8"', T: 10, Sv: 2, Inv: 4, W: 10, Ld: '7+', OC: 3 },
      keywords: ['MONSTER', 'CHARACTER', 'PSYKER', 'SYNAPSE', 'GREAT DEVOURER', 'TYRANIDS'],
      abilities: [
        {
          id: 'ht-onslaught',
          name: 'Onslaught Aura (Ranged: Assault & Lethal Hits)',
          role: 'attacker',
          phase: 'shooting',
          defaultActive: true,
          description: 'Aura (6"): Ranged weapons equipped by models in friendly Tyranids units within 6" gain [ASSAULT] and [LETHAL HITS].',
          effect: { grantAbility: { id: 'LETHAL HITS' } }
        },
        {
          id: 'synapse-melee-ht',
          name: 'Synapse (+1 Strength Melee)',
          role: 'attacker',
          phase: 'fighting',
          defaultActive: true,
          description: 'Within Synapse range: +1 Strength to melee weapons.',
          effect: { strengthMod: 1 }
        }
      ],
      weapons: [
        {
          id: 'ht-heavy-venom',
          name: 'Heavy Venom Cannon',
          phase: 'shooting',
          range: '36"',
          A: 'D3',
          skill: 2,
          S: 9,
          AP: -2,
          D: '3',
          count: 1,
          active: true,
          abilities: [{ id: 'BLAST', value: 1 }]
        },
        {
          id: 'ht-stranglethorn',
          name: 'Stranglethorn Cannon',
          phase: 'shooting',
          range: '36"',
          A: 'D6+1',
          skill: 2,
          S: 7,
          AP: -1,
          D: '2',
          count: 1,
          active: false,
          abilities: [{ id: 'BLAST', value: 1 }]
        },
        {
          id: 'ht-bonesword',
          name: 'Monstrous Bonesword & Lash Whip',
          phase: 'fighting',
          range: 'Melee',
          A: '6',
          skill: 2,
          S: 9,
          AP: -2,
          D: '3',
          count: 1,
          active: true,
          abilities: [{ id: 'TWIN-LINKED' }]
        },
        {
          id: 'ht-scything-talons',
          name: 'Monstrous Scything Talons',
          phase: 'fighting',
          range: 'Melee',
          A: '4',
          skill: 2,
          S: 7,
          AP: -2,
          D: '2',
          count: 1,
          active: true,
          abilities: [{ id: 'EXTRA ATTACKS' }]
        }
      ]
    },

    // =========================================================================
    // 14. NECRONS — NECRON WARRIORS (11th Ed)
    // =========================================================================
    {
      id: 'nec-warriors',
      name: 'Necron Warriors',
      faction: 'Necrons',
      modelKey: 'necron-warriors',
      baseSize: '32mm',
      editionTag: '11th Ed · Wahapedia wh40k11ed',
      lastUpdated: '2026-12-09',
      models: 10,
      minModels: 10,
      maxModels: 20,
      stats: { M: '5"', T: 4, Sv: 4, Inv: null, W: 1, Ld: '7+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE', 'NECRONS'],
      abilities: [],
      weapons: [
        {
          id: 'nec-gauss-flayer',
          name: 'Gauss Flayer',
          phase: 'shooting',
          range: '24"',
          A: '1',
          skill: 4,
          S: 4,
          AP: 0,
          D: '1',
          count: 10,
          active: true,
          abilities: [{ id: 'LETHAL HITS' }, { id: 'RAPID FIRE', value: 1 }]
        },
        {
          id: 'nec-gauss-reaper',
          name: 'Gauss Reaper',
          phase: 'shooting',
          range: '12"',
          A: '2',
          skill: 4,
          S: 4,
          AP: -1,
          D: '1',
          count: 10,
          active: false,
          abilities: [{ id: 'LETHAL HITS' }]
        },
        {
          id: 'nec-ccw',
          name: 'Close Combat Weapon',
          phase: 'fighting',
          range: 'Melee',
          A: '1',
          skill: 4,
          S: 4,
          AP: 0,
          D: '1',
          count: 10,
          active: true,
          abilities: []
        }
      ]
    },

    // =========================================================================
    // 15. AELDARI — WRAITHGUARD (11th Ed)
    // =========================================================================
    {
      id: 'ael-wraithguard',
      name: 'Wraithguard',
      faction: 'Aeldari',
      modelKey: 'wraithguard',
      baseSize: '40mm',
      editionTag: '11th Ed · Wahapedia wh40k11ed',
      lastUpdated: '2026-12-09',
      models: 5,
      minModels: 5,
      maxModels: 10,
      stats: { M: '6"', T: 6, Sv: 2, Inv: null, W: 3, Ld: '8+', OC: 1 },
      keywords: ['INFANTRY', 'AELDARI', 'WRAITH CONSTRUCT'],
      abilities: [],
      weapons: [
        {
          id: 'ael-wraithcannon',
          name: 'Wraithcannon',
          phase: 'shooting',
          range: '18"',
          A: '1',
          skill: 4,
          S: 14,
          AP: -4,
          D: 'D6+1',
          count: 5,
          active: true,
          abilities: []
        },
        {
          id: 'ael-d-scythe',
          name: 'D-Scythe',
          phase: 'shooting',
          range: '12"',
          A: 'D6',
          skill: null,
          S: 7,
          AP: -3,
          D: '1',
          count: 5,
          active: false,
          abilities: [{ id: 'TORRENT' }]
        },
        {
          id: 'ael-ccw',
          name: 'Close Combat Weapon',
          phase: 'fighting',
          range: 'Melee',
          A: '3',
          skill: 4,
          S: 5,
          AP: 0,
          D: '1',
          count: 5,
          active: true,
          abilities: []
        }
      ]
    },

    // =========================================================================
    // 16. T'AU EMPIRE — CRISIS BATTLESUITS (11th Ed)
    // =========================================================================
    {
      id: 'tau-crisis-suits',
      name: 'Crisis Battlesuits',
      faction: 'T\'au Empire',
      modelKey: 'crisis-battlesuit',
      baseSize: '50mm',
      editionTag: '11th Ed · Wahapedia wh40k11ed',
      lastUpdated: '2026-12-09',
      models: 3,
      minModels: 3,
      maxModels: 6,
      stats: { M: '10"', T: 5, Sv: 3, Inv: 4, W: 4, Ld: '7+', OC: 2 },
      keywords: ['VEHICLE', 'WALKER', 'FLY', 'BATTLESUIT', 'T\'AU EMPIRE'],
      abilities: [
        {
          id: 'ftgg-guided',
          name: 'For the Greater Good (Guided: +1 BS)',
          role: 'attacker',
          phase: 'shooting',
          defaultActive: true,
          description: 'Faction Rule: While Guided by an Observer unit, improve the Ballistic Skill characteristic of ranged weapons by 1 (BS 4+ → 3+).',
          effect: { bsImprove: 1 }
        }
      ],
      weapons: [
        {
          id: 'tau-burst-cannon',
          name: 'Burst Cannon (×2 per Suit)',
          phase: 'shooting',
          range: '18"',
          A: '4',
          skill: 4,
          S: 5,
          AP: 0,
          D: '1',
          count: 6,
          active: true,
          abilities: []
        },
        {
          id: 'tau-fusion-blaster',
          name: 'Fusion Blaster (×2 per Suit)',
          phase: 'shooting',
          range: '12"',
          A: '1',
          skill: 4,
          S: 9,
          AP: -4,
          D: 'D6',
          count: 6,
          active: false,
          abilities: [{ id: 'MELTA', value: 2 }]
        },
        {
          id: 'tau-plasma-rifle',
          name: 'Plasma Rifle (×2 per Suit)',
          phase: 'shooting',
          range: '18"',
          A: '1',
          skill: 4,
          S: 8,
          AP: -3,
          D: '3',
          count: 6,
          active: false,
          abilities: []
        },
        {
          id: 'tau-fists',
          name: 'Battlesuit Fists',
          phase: 'fighting',
          range: 'Melee',
          A: '3',
          skill: 5,
          S: 5,
          AP: 0,
          D: '1',
          count: 3,
          active: true,
          abilities: []
        }
      ]
    },

    // =========================================================================
    // 17. IMPERIAL KNIGHTS — KNIGHT PALADIN (11th Ed)
    // =========================================================================
    {
      id: 'ik-knight-paladin',
      name: 'Knight Paladin',
      faction: 'Imperial Knights',
      modelKey: 'knight-paladin',
      baseSize: '170×105mm Oval',
      editionTag: '11th Ed · Wahapedia wh40k11ed',
      lastUpdated: '2026-12-09',
      models: 1,
      minModels: 1,
      maxModels: 1,
      stats: { M: '10"', T: 12, Sv: 3, Inv: 5, invRangedOnly: true, W: 22, Ld: '6+', OC: 10 },
      keywords: ['VEHICLE', 'WALKER', 'TITANIC', 'TOWERING', 'IMPERIUM', 'IMPERIAL KNIGHTS'],
      abilities: [
        {
          id: 'ik-ion-shield',
          name: 'Ion Shield (5+ Invuln vs Ranged Only)',
          role: 'defender',
          phase: 'shooting',
          defaultActive: true,
          description: 'This model has a 5+ Invulnerable Save against Ranged attacks only (does NOT apply in Melee).',
          effect: { invRangedOnly: 5 }
        }
      ],
      weapons: [
        {
          id: 'ik-rfbc',
          name: 'Rapid-Fire Battle Cannon',
          phase: 'shooting',
          range: '72"',
          A: 'D6+3',
          skill: 3,
          S: 10,
          AP: -1,
          D: '3',
          count: 1,
          active: true,
          abilities: [{ id: 'BLAST', value: 1 }, { id: 'RAPID FIRE', value: 'D6+3' }]
        },
        {
          id: 'ik-meltagun',
          name: 'Meltagun (Hull)',
          phase: 'shooting',
          range: '12"',
          A: '1',
          skill: 3,
          S: 9,
          AP: -4,
          D: 'D6',
          count: 1,
          active: true,
          abilities: [{ id: 'MELTA', value: 2 }]
        },
        {
          id: 'ik-chainsword-strike',
          name: 'Reaper Chainsword — Strike',
          phase: 'fighting',
          range: 'Melee',
          A: '5',
          skill: 3,
          S: 14,
          AP: -4,
          D: '6',
          count: 1,
          active: true,
          abilities: []
        },
        {
          id: 'ik-chainsword-sweep',
          name: 'Reaper Chainsword — Sweep',
          phase: 'fighting',
          range: 'Melee',
          A: '15',
          skill: 3,
          S: 9,
          AP: -3,
          D: '2',
          count: 1,
          active: false,
          abilities: []
        }
      ]
    }
  ];

  return {
    FACTION_META,
    OFFICIAL_DATASHEETS
  };
}));
