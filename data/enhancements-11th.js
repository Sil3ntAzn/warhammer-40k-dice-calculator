/**
 * Warhammer 40,000 — 11th Edition Detachment Enhancements Library
 * Supports adding/removing official faction enhancements AND user-created custom enhancements
 * on both Attacker and Defender units with live statline & weapon updates.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.W40K_ENHANCEMENTS = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  /**
   * Enhancement object shape:
   * {
   *   id: string,
   *   name: string,
   *   faction: string,          // Faction name or 'Universal'
   *   detachment: string,
   *   pts: number,
   *   role: 'attacker' | 'defender' | 'both',
   *   phase: 'shooting' | 'fighting' | 'both',
   *   summary: string,
   *   description: string,
   *   effect: {
   *     // Offensive (Attacker)
   *     attacksMod?: number,
   *     strengthMod?: number,
   *     apMod?: number,         // negative improves AP (e.g. -1)
   *     damageMod?: number,     // flat +D bonus (e.g. +1)
   *     hitMod?: number,
   *     woundMod?: number,
   *     bsImprove?: number,
   *     critHitOn?: number,     // e.g. 5
   *     critWoundOn?: number,   // e.g. 5
   *     hitReroll?: 'ones' | 'failed' | 'fish',
   *     woundReroll?: 'ones' | 'failed' | 'fish',
   *     grantAbility?: { id: string, value?: number|string, keyword?: string, condition?: string },
   *     // Defensive (Defender)
   *     toughnessMod?: number,
   *     woundsMod?: number,
   *     setSv?: number,         // e.g. 2 for 2+ Armor Save
   *     grantInv?: number,      // e.g. 4 for 4+ Invuln
   *     grantFnp?: number,      // e.g. 5 for 5+ FNP
   *     grantStealth?: boolean,
   *     armorOfContempt?: boolean,
   *     defDamageMod?: 'minus1' | 'half',
   *     saveReroll?: 'ones' | 'failed'
   *   }
   * }
   */
  const OFFICIAL_ENHANCEMENTS = [
    // --- SPACE MARINES ---
    {
      id: 'enh-sm-fire-discipline',
      name: 'Fire Discipline',
      faction: 'Space Marines',
      detachment: 'Gladius Task Force',
      pts: 25,
      role: 'attacker',
      phase: 'shooting',
      summary: 'Ranged: [SUSTAINED HITS 1]',
      description: 'While leading a unit, ranged weapons equipped by models in that unit gain [SUSTAINED HITS 1].',
      effect: { grantAbility: { id: 'SUSTAINED HITS', value: 1 } }
    },
    {
      id: 'enh-sm-fire-discipline-dev',
      name: 'Fire Discipline (Devastator Doctrine)',
      faction: 'Space Marines',
      detachment: 'Gladius Task Force',
      pts: 25,
      role: 'attacker',
      phase: 'shooting',
      summary: 'Ranged: [SUSTAINED HITS 1] & Crit Hit 5+',
      description: 'With Devastator Doctrine active: ranged weapons gain [SUSTAINED HITS 1] and score Critical Hits on unmodified 5+.',
      effect: { grantAbility: { id: 'SUSTAINED HITS', value: 1 }, critHitOn: 5 }
    },
    {
      id: 'enh-sm-honour-vehement',
      name: 'The Honour Vehement',
      faction: 'Space Marines',
      detachment: 'Gladius Task Force',
      pts: 15,
      role: 'attacker',
      phase: 'fighting',
      summary: 'Melee: +1 A, +1 S',
      description: 'Add 1 to the Attacks and Strength characteristics of the bearer\'s melee weapons.',
      effect: { attacksMod: 1, strengthMod: 1 }
    },
    {
      id: 'enh-sm-honour-vehement-assault',
      name: 'The Honour Vehement (Assault Doctrine)',
      faction: 'Space Marines',
      detachment: 'Gladius Task Force',
      pts: 15,
      role: 'attacker',
      phase: 'fighting',
      summary: 'Melee: +2 A, +2 S',
      description: 'While Assault Doctrine is active, add 2 to the Attacks and Strength characteristics of the bearer\'s melee weapons.',
      effect: { attacksMod: 2, strengthMod: 2 }
    },
    {
      id: 'enh-sm-artificer-armour',
      name: 'Artificer Armour',
      faction: 'Space Marines',
      detachment: 'Gladius Task Force',
      pts: 10,
      role: 'defender',
      phase: 'both',
      summary: 'Sv 2+ & Feel No Pain 5+',
      description: 'The bearer has a 2+ Save characteristic and the Feel No Pain 5+ ability.',
      effect: { setSv: 2, grantFnp: 5 }
    },
    {
      id: 'enh-sm-champion-of-humanity',
      name: 'Champion\'s Master-Crafted Edge',
      faction: 'Space Marines',
      detachment: '1st Company / Firestorm',
      pts: 15,
      role: 'attacker',
      phase: 'fighting',
      summary: 'Melee: +1 AP, +1 Damage',
      description: 'Improve the Armour Penetration by 1 and add 1 to the Damage characteristic of the bearer\'s melee weapons.',
      effect: { apMod: -1, damageMod: 1 }
    },

    // --- ORKS ---
    {
      id: 'enh-ork-headwoppa',
      name: 'Headwoppa\'s Killchoppa',
      faction: 'Orks',
      detachment: 'War Horde',
      pts: 20,
      role: 'attacker',
      phase: 'fighting',
      summary: 'Melee: [DEVASTATING WOUNDS]',
      description: 'Bearer\'s melee weapons gain the [DEVASTATING WOUNDS] ability (mortal wounds capped at 1 model per Critical Wound in 11th Ed).',
      effect: { grantAbility: { id: 'DEVASTATING WOUNDS' } }
    },
    {
      id: 'enh-ork-supa-cybork',
      name: 'Supa-Cybork Body',
      faction: 'Orks',
      detachment: 'War Horde',
      pts: 15,
      role: 'defender',
      phase: 'both',
      summary: 'Feel No Pain 4+',
      description: 'The bearer has the Feel No Pain 4+ ability.',
      effect: { grantFnp: 4 }
    },
    {
      id: 'enh-ork-follow-me-ladz',
      name: 'Kunnin\' Brutality (Waaagh! Momentum)',
      faction: 'Orks',
      detachment: 'War Horde / Bully Boyz',
      pts: 25,
      role: 'attacker',
      phase: 'fighting',
      summary: 'Melee: [SUSTAINED HITS 1], +1 S',
      description: 'Melee attacks gain [SUSTAINED HITS 1] and +1 Strength.',
      effect: { grantAbility: { id: 'SUSTAINED HITS', value: 1 }, strengthMod: 1 }
    },

    // --- CHAOS SPACE MARINES ---
    {
      id: 'enh-csm-talisman-blood',
      name: 'Talisman of Burning Blood',
      faction: 'Chaos Space Marines',
      detachment: 'Pactbound Zealots',
      pts: 20,
      role: 'attacker',
      phase: 'fighting',
      summary: 'Melee: +2 A, +2 S',
      description: 'Add 2 to the Attacks and Strength characteristics of the bearer\'s melee weapons (representing Khorne\'s dark blessing).',
      effect: { attacksMod: 2, strengthMod: 2 }
    },
    {
      id: 'enh-csm-intoxicating-elixir',
      name: 'Intoxicating Elixir',
      faction: 'Chaos Space Marines',
      detachment: 'Pactbound Zealots',
      pts: 15,
      role: 'defender',
      phase: 'both',
      summary: 'Feel No Pain 5+',
      description: 'The bearer gains the Feel No Pain 5+ ability.',
      effect: { grantFnp: 5 }
    },
    {
      id: 'enh-csm-dark-blessing-crit5',
      name: 'Pactbound Mark (Crit Hits on 5+)',
      faction: 'Chaos Space Marines',
      detachment: 'Pactbound Zealots',
      pts: 15,
      role: 'attacker',
      phase: 'both',
      summary: 'Dark Pact Critical Hits on 5+',
      description: 'Unmodified Hit rolls of 5+ score Critical Hits when making a Dark Pact.',
      effect: { critHitOn: 5 }
    },

    // --- ADEPTUS CUSTODES ---
    {
      id: 'enh-cust-auric-mantle',
      name: 'Auric Mantle',
      faction: 'Adeptus Custodes',
      detachment: 'Shield Host',
      pts: 15,
      role: 'defender',
      phase: 'both',
      summary: '+2 Wounds Characteristic',
      description: 'Add 2 to the bearer\'s Wounds characteristic.',
      effect: { woundsMod: 2 }
    },
    {
      id: 'enh-cust-castellans-mark',
      name: 'From the Hall of Armouries',
      faction: 'Adeptus Custodes',
      detachment: 'Shield Host',
      pts: 25,
      role: 'attacker',
      phase: 'fighting',
      summary: 'Melee: +1 S, +1 Damage',
      description: 'Add 1 to the Strength and Damage characteristics of the bearer\'s melee weapons.',
      effect: { strengthMod: 1, damageMod: 1 }
    },

    // --- TYRANIDS ---
    {
      id: 'enh-tyr-adaptive-biology',
      name: 'Adaptive Biology',
      faction: 'Tyranids',
      detachment: 'Invasion Fleet',
      pts: 25,
      role: 'defender',
      phase: 'both',
      summary: 'Feel No Pain 5+',
      description: 'The bearer has the Feel No Pain 5+ ability (improves to 4+ once wounded).',
      effect: { grantFnp: 5 }
    },
    {
      id: 'enh-tyr-perfectly-adapted',
      name: 'Perfectly Adapted',
      faction: 'Tyranids',
      detachment: 'Invasion Fleet',
      pts: 15,
      role: 'attacker',
      phase: 'both',
      summary: 'Re-roll Hit 1s & Wound 1s',
      description: 'Synaptic adaptation grants re-rolls of 1 on Hit and Wound rolls.',
      effect: { hitReroll: 'ones', woundReroll: 'ones' }
    },

    // --- NECRONS ---
    {
      id: 'enh-nec-nether-realm-casket',
      name: 'Nether-Realm Casket',
      faction: 'Necrons',
      detachment: 'Awakened Dynasty',
      pts: 20,
      role: 'defender',
      phase: 'shooting',
      summary: 'Grants [STEALTH] (Cover BS-1, blocks Ignores Cover)',
      description: 'While leading a unit, models in that unit have the [STEALTH] ability (grants Benefit of Cover and blocks [IGNORES COVER] in 11th Ed).',
      effect: { grantStealth: true }
    },
    {
      id: 'enh-nec-phasal-subjugator',
      name: 'Phasal Subjugator (Aura)',
      faction: 'Necrons',
      detachment: 'Awakened Dynasty',
      pts: 35,
      role: 'attacker',
      phase: 'both',
      summary: '+1 to Hit Rolls',
      description: 'Friendly Necrons units within 6" add 1 to Hit rolls.',
      effect: { hitMod: 1 }
    },

    // --- ASTRA MILITARUM ---
    {
      id: 'enh-am-drill-commander',
      name: 'Drill Commander',
      faction: 'Astra Militarum',
      detachment: 'Combined Regiment',
      pts: 20,
      role: 'attacker',
      phase: 'shooting',
      summary: 'Ranged: Critical Hits on 5+',
      description: 'While stationary, unmodified Hit rolls of 5+ made by models in the bearer\'s unit score Critical Hits.',
      effect: { critHitOn: 5 }
    },

    // --- AELDARI ---
    {
      id: 'enh-ael-fate-messenger',
      name: 'Weeping Stones / Fate Precision',
      faction: 'Aeldari',
      detachment: 'Battle Host',
      pts: 15,
      role: 'attacker',
      phase: 'both',
      summary: '+1 Wound Roll & [IGNORES COVER]',
      description: 'Psychic foresight guides strikes around cover and into weak points (+1 to Wound, [IGNORES COVER]).',
      effect: { woundMod: 1, grantAbility: { id: 'IGNORES COVER' } }
    },

    // --- T'AU EMPIRE ---
    {
      id: 'enh-tau-exemplar-kauyon',
      name: 'Exemplar of the Kauyon',
      faction: 'T\'au Empire',
      detachment: 'Kauyon',
      pts: 20,
      role: 'attacker',
      phase: 'shooting',
      summary: 'Ranged: [SUSTAINED HITS 2]',
      description: 'Patient Hunter precision grants [SUSTAINED HITS 2] to ranged weapons equipped by the unit.',
      effect: { grantAbility: { id: 'SUSTAINED HITS', value: 2 } }
    },
    {
      id: 'enh-tau-solid-image',
      name: 'Solid-Image Projection Unit',
      faction: 'T\'au Empire',
      detachment: 'Kauyon',
      pts: 30,
      role: 'defender',
      phase: 'both',
      summary: '4+ Invulnerable Save & [STEALTH]',
      description: 'Holographic decoy field grants a 4+ Invulnerable Save and [STEALTH].',
      effect: { grantInv: 4, grantStealth: true }
    },

    // --- IMPERIAL KNIGHTS ---
    {
      id: 'enh-ik-unyielding-paragon',
      name: 'Unyielding Paragon',
      faction: 'Imperial Knights',
      detachment: 'Noble Lance',
      pts: 40,
      role: 'defender',
      phase: 'both',
      summary: 'Worsen Incoming AP by 1',
      description: 'Each time an attack targets the bearer, worsen the Armour Penetration characteristic of that attack by 1.',
      effect: { armorOfContempt: true }
    },

    // --- UNIVERSAL TACTICAL ENHANCEMENTS ---
    {
      id: 'enh-univ-half-dmg',
      name: 'Ironclad Relic (Halve Damage)',
      faction: 'Universal',
      detachment: 'Custom / Detachment',
      pts: 25,
      role: 'defender',
      phase: 'both',
      summary: 'Halve Incoming Damage (round up)',
      description: 'Halve the Damage characteristic of incoming attacks (rounding up, applied before [MELTA X]).',
      effect: { defDamageMod: 'half' }
    },
    {
      id: 'enh-univ-minus1-dmg',
      name: 'Armoured Plate (-1 Damage)',
      faction: 'Universal',
      detachment: 'Custom / Detachment',
      pts: 20,
      role: 'defender',
      phase: 'both',
      summary: '-1 Incoming Damage (min 1)',
      description: 'Subtract 1 from the Damage characteristic of incoming attacks (to a minimum of 1, before [MELTA X]).',
      effect: { defDamageMod: 'minus1' }
    },
    {
      id: 'enh-univ-lance',
      name: 'Shock Assault Banner ([LANCE])',
      faction: 'Universal',
      detachment: 'Custom / Detachment',
      pts: 15,
      role: 'attacker',
      phase: 'fighting',
      summary: 'Melee: [LANCE] (+1 Wound on Charge)',
      description: 'Grants the [LANCE] weapon ability to melee weapons equipped by models in the unit.',
      effect: { grantAbility: { id: 'LANCE' } }
    }
  ];

  return {
    OFFICIAL_ENHANCEMENTS
  };
}));
