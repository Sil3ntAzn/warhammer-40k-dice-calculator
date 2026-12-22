/**
 * Warhammer 40,000 — 11th Edition Official Core Rules & 22 Weapon Abilities
 * Baseline: 11th Edition Core Rules (June 2026) + December 2026 Balance Dataslate / MFM v1.7
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.W40K_RULES = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  const RULES_VERSION = {
    edition: '11th Edition',
    dataslate: 'December 2026 Balance Dataslate (MFM v1.7)',
    updated: '2026-12-21',
    sources: [
      'Warhammer 40,000 11th Edition Core Rules (June 2026)',
      'December 2026 Balance Dataslate & Core Rules Errata',
      'Wahapedia 11th Edition Compendium (wh40k11ed)'
    ]
  };

  /**
   * Complete 22 Official 11th Edition Core Weapon Abilities
   */
  const WEAPON_ABILITIES = {
    'ANTI': {
      id: 'ANTI',
      label: 'ANTI-[KEYWORD] Y+',
      short: 'Anti-X Y+',
      phase: 'both',
      section: '24.02',
      changedIn11th: false,
      summary: 'Unmodified wound roll of Y+ against [KEYWORD] is a Critical Wound.',
      description: 'Each time an attack is made with this weapon against a target with the matching [KEYWORD], an unmodified Wound roll of Y+ scores a Critical Wound (automatically wounding regardless of Toughness and triggering [DEVASTATING WOUNDS] if present).'
    },
    'ASSAULT': {
      id: 'ASSAULT',
      label: 'ASSAULT',
      short: 'Assault',
      phase: 'shooting',
      section: '24.03',
      changedIn11th: true,
      changeNote: 'Reclassified in 11th Edition strictly as a shooting type.',
      summary: 'Can be shot even if the bearer\'s unit Advanced this turn.',
      description: 'Weapons with [ASSAULT] can still be selected to shoot even if the bearer\'s unit made an Advance move during the Movement phase of the same turn.'
    },
    'BLAST': {
      id: 'BLAST',
      label: 'BLAST X',
      short: 'Blast',
      phase: 'shooting',
      section: '24.05',
      changedIn11th: true,
      changeNote: 'Now explicitly scales as [BLAST X] (default X = 1, e.g. Rokkit Launcha Blasta has [BLAST 2]).',
      summary: 'Add +X attacks per full 5 models in the target unit. Cannot target units engaged with friendlies.',
      description: 'When gathering attack dice for a [BLAST X] weapon, add X additional attack dice for every full 5 models in the target unit (rounding down). Blast weapons cannot target enemy units within Engagement Range of friendly units.'
    },
    'CLEAVE': {
      id: 'CLEAVE',
      label: 'CLEAVE X',
      short: 'Cleave',
      phase: 'fighting',
      section: '24.06',
      changedIn11th: true,
      changeNote: 'Brand-new melee weapon ability introduced in 11th Edition.',
      summary: 'Melee only: add +X attacks per full 5 models in the target unit when all attacks target one unit.',
      description: 'Melee counterpart to Blast. When gathering attack dice for a [CLEAVE X] weapon, if all of that weapon\'s attacks are allocated to one chosen enemy unit, add X extra attack dice for every full 5 models in that target unit (rounding down).'
    },
    'CLOSE-QUARTERS': {
      id: 'CLOSE-QUARTERS',
      label: 'CLOSE-QUARTERS',
      short: 'Close-Quarters',
      phase: 'shooting',
      section: '24.07',
      changedIn11th: true,
      changeNote: 'Replaces the legacy [PISTOL] weapon ability name in 11th Edition.',
      summary: 'Can be shot while within Engagement Range of enemies, targeting engaged enemies.',
      description: 'Weapons with [CLOSE-QUARTERS] can be shot in the Shooting phase even while the bearer\'s unit is within Engagement Range of enemy units, but must target an enemy unit the bearer\'s unit is engaged with.'
    },
    'CONVERSION': {
      id: 'CONVERSION',
      label: 'CONVERSION',
      short: 'Conversion',
      phase: 'shooting',
      section: '24.08',
      changedIn11th: false,
      summary: 'Unmodified Hit rolls of 4+ score Critical Hits when targeting enemies beyond 12".',
      description: 'Each time an attack is made with a [CONVERSION] weapon against a target more than 12" away, an unmodified successful Hit roll of 4+ scores a Critical Hit.'
    },
    'DEVASTATING WOUNDS': {
      id: 'DEVASTATING WOUNDS',
      label: 'DEVASTATING WOUNDS',
      short: 'Devastating Wounds',
      phase: 'both',
      section: '24.10',
      changedIn11th: true,
      changeNote: 'Inflicts Mortal Wounds equal to D, strictly capped at 1 model max per Critical Wound (no spillover across models). Supports conditional keywords (e.g. non-MONSTER/VEHICLE).',
      summary: 'Critical Wounds bypass all saves and inflict mortal wounds equal to D (max 1 model, FNP applies).',
      description: 'Each time an attack scores a Critical Wound, no saving throw (including Invulnerable Saves) can be made. The target model suffers mortal wounds equal to the weapon\'s Damage characteristic, capped at destroying that single model (excess mortal wounds do not spill over). Feel No Pain rolls still apply.'
    },
    'EXTRA ATTACKS': {
      id: 'EXTRA ATTACKS',
      label: 'EXTRA ATTACKS',
      short: 'Extra Attacks',
      phase: 'fighting',
      section: '24.12',
      changedIn11th: false,
      summary: 'Used in addition to the bearer\'s primary melee weapon. Attacks count cannot be modified.',
      description: 'In the Fight phase, a model attacks with one selected melee weapon plus all of its [EXTRA ATTACKS] weapons. The Attacks characteristic of an [EXTRA ATTACKS] weapon cannot be modified by other rules.'
    },
    'HAZARDOUS': {
      id: 'HAZARDOUS',
      label: 'HAZARDOUS',
      short: 'Hazardous',
      phase: 'both',
      section: '24.15 / 06.03',
      changedIn11th: true,
      changeNote: 'In 11th Edition (Sec. 06.03), Hazard rolls fail on unmodified 1–2 and deal 1 Mortal Wound (or 3 MW if every model in the unit is MONSTER/VEHICLE).',
      summary: 'After attacking, roll 1D6 per Hazardous weapon used; on 1–2, unit suffers 1 MW (or 3 MW if MONSTER/VEHICLE).',
      description: 'After a unit resolves all attacks, make one Hazard roll per [HAZARDOUS] weapon selected. On an unmodified roll of 1–2, that roll fails and the unit suffers 1 mortal wound (or 3 mortal wounds if every model in the unit has the MONSTER or VEHICLE keyword), allocated via standard Mortal Wounds rules (Sec. 06.02).'
    },
    'HEAVY': {
      id: 'HEAVY',
      label: 'HEAVY',
      short: 'Heavy',
      phase: 'shooting',
      section: '24.16',
      changedIn11th: true,
      changeNote: '11th Edition allows moving up to 3" (unengaged & not set up this turn) instead of strict 0" Remain Stationary.',
      summary: '+1 to Hit in Shooting if unengaged, not set up this turn, and moved ≤ 3".',
      description: 'In your Shooting phase, add 1 to the Hit roll for [HEAVY] attacks if the attacking unit is unengaged, was not set up on the battlefield this turn, and no model in the unit moved more than 3" this turn.'
    },
    'IGNORES COVER': {
      id: 'IGNORES COVER',
      label: 'IGNORES COVER',
      short: 'Ignores Cover',
      phase: 'shooting',
      section: '24.18',
      changedIn11th: true,
      changeNote: '11th Edition (Sec. 24.18 & Dec 2026 errata): Has NO EFFECT if the target unit has [STEALTH].',
      summary: 'Target cannot claim Benefit of Cover — UNLESS the target has Stealth (in which case no effect).',
      description: 'When an [IGNORES COVER] attack targets a unit, that unit cannot receive the Benefit of Cover (which worsens BS by 1 in 11th Ed). Crucial 11th Edition rule: if the target unit has [STEALTH], [IGNORES COVER] has NO EFFECT.'
    },
    'INDIRECT FIRE': {
      id: 'INDIRECT FIRE',
      label: 'INDIRECT FIRE',
      short: 'Indirect Fire',
      phase: 'shooting',
      section: '24.19 / 10.07',
      changedIn11th: true,
      changeNote: '11th Edition (Sec. 10.07): Unmodified 1–5 fails (or 1–3 fails if Stationary & Spotted by a friendly unit), target gets Cover, and NO Hit re-rolls.',
      summary: 'Can shoot non-visible targets: target has Cover, no Hit re-rolls, hits only on 6+ (or 4+ if Stationary & Spotted).',
      description: 'Allows shooting at non-visible targets if unengaged and did not Advance. Target receives Benefit of Cover, Hit rolls cannot be re-rolled, and unmodified Hit rolls of 1–5 fail unless the shooter Remained Stationary and a friendly unit has line of sight to the target (in which case 1–3 fail).'
    },
    'LANCE': {
      id: 'LANCE',
      label: 'LANCE',
      short: 'Lance',
      phase: 'fighting',
      section: '24.20',
      changedIn11th: false,
      summary: '+1 to the Wound roll if the bearer\'s unit made a Charge move this turn.',
      description: 'Each time an attack is made with a [LANCE] weapon, if the bearer\'s unit made a Charge move this turn, add 1 to the Wound roll.'
    },
    'LETHAL HITS': {
      id: 'LETHAL HITS',
      label: 'LETHAL HITS',
      short: 'Lethal Hits',
      phase: 'both',
      section: '24.21',
      changedIn11th: true,
      changeNote: 'Now OPTIONAL in 11th Edition! Players may decline auto-wounding to roll for [DEVASTATING WOUNDS] or [ANTI-X]. Supports conditional keywords.',
      summary: 'Critical Hits may optionally auto-wound the target (skips Wound roll; cannot trigger Devastating Wounds).',
      description: 'Each time an attack scores a Critical Hit, you may CHOOSE for that attack to automatically wound the target (bypassing the Wound roll). Declining lets you roll to wound normally—optimal when chasing [DEVASTATING WOUNDS] or [ANTI-X].'
    },
    'MELTA': {
      id: 'MELTA',
      label: 'MELTA X',
      short: 'Melta',
      phase: 'shooting',
      section: '24.22',
      changedIn11th: false,
      summary: 'Add +X to Damage when targeting within half range (applied AFTER Half-Damage / -1 Damage modifiers).',
      description: 'Each time an attack with [MELTA X] targets a unit within half of the weapon\'s maximum range, increase the Damage characteristic of that attack by X. Per official modifier order, Melta +X is added after Division/Subtraction damage reductions.'
    },
    'ONE SHOT': {
      id: 'ONE SHOT',
      label: 'ONE SHOT',
      short: 'One Shot',
      phase: 'shooting',
      section: '24.23',
      changedIn11th: false,
      summary: 'The bearer can only shoot with this weapon once per battle.',
      description: 'High-impact single-use ordnance (such as Hunter-Killer Missiles) that can only be fired once per battle by the equipped model.'
    },
    'PISTOL': {
      id: 'PISTOL',
      label: 'PISTOL (Legacy → Close-Quarters)',
      short: 'Pistol',
      phase: 'shooting',
      section: '24.07',
      changedIn11th: true,
      changeNote: 'Superseded by [CLOSE-QUARTERS] in 11th Edition Codexes; retained for 10th-transition datasheets.',
      summary: 'Legacy equivalent of [CLOSE-QUARTERS]; can be shot while engaged in combat.',
      description: 'Functions identically to [CLOSE-QUARTERS] on transitional datasheets awaiting their 11th Edition Codex.'
    },
    'PRECISION': {
      id: 'PRECISION',
      label: 'PRECISION',
      short: 'Precision',
      phase: 'both',
      section: '24.24',
      changedIn11th: true,
      changeNote: 'Tightened allocation order & save-group rules in 11th Edition when targeting Attached units.',
      summary: 'Successful wounds can be allocated directly to a visible Character model attached to the target unit.',
      description: 'When resolving attacks against an Attached unit, if a Character model is visible to the attacking model, the attacker can choose to allocate successful wounds directly to that Character model.'
    },
    'PSYCHIC': {
      id: 'PSYCHIC',
      label: 'PSYCHIC',
      short: 'Psychic',
      phase: 'both',
      section: '24.25',
      changedIn11th: false,
      summary: 'Designates warp-powered attacks; interacts with Psychic-specific Feel No Pain or defensive rules.',
      description: 'Identifies an attack as a Psychic Attack. Does not alter hit/wound math directly unless the target has specific anti-Psychic protections (such as Feel No Pain vs Psychic Attacks).'
    },
    'RAPID FIRE': {
      id: 'RAPID FIRE',
      label: 'RAPID FIRE X',
      short: 'Rapid Fire',
      phase: 'shooting',
      section: '24.26',
      changedIn11th: false,
      summary: 'Add +X (or dice, e.g. D6+3) to Attacks when targeting an enemy within half range.',
      description: 'Each time an attack is made with a [RAPID FIRE X] weapon against a target within half of the weapon\'s Range characteristic, increase the weapon\'s Attacks characteristic by X.'
    },
    'SUSTAINED HITS': {
      id: 'SUSTAINED HITS',
      label: 'SUSTAINED HITS X',
      short: 'Sustained Hits',
      phase: 'both',
      section: '24.27',
      changedIn11th: false,
      summary: 'Each Critical Hit generates X additional normal hits (extra hits are NOT Critical Hits).',
      description: 'Each time an attack scores a Critical Hit, score X additional hits on the target (supports flat numbers or dice such as D3). Additional hits generated by Sustained Hits are normal hits and do not trigger Lethal Hits.'
    },
    'TORRENT': {
      id: 'TORRENT',
      label: 'TORRENT',
      short: 'Torrent',
      phase: 'shooting',
      section: '24.28',
      changedIn11th: false,
      summary: 'Automatically hits target; bypasses Hit roll, Cover BS penalty, and Stealth. Cannot score Critical Hits.',
      description: 'Each time an attack is made with a [TORRENT] weapon, that attack automatically hits the target without making a Hit roll. Because no Hit roll is made, Benefit of Cover and Stealth do not penalize it, and it cannot score Critical Hits.'
    },
    'TWIN-LINKED': {
      id: 'TWIN-LINKED',
      label: 'TWIN-LINKED',
      short: 'Twin-Linked',
      phase: 'both',
      section: '24.29',
      changedIn11th: false,
      summary: 'Re-roll the Wound roll for every attack made with this weapon.',
      description: 'Each time an attack is made with a [TWIN-LINKED] weapon, you can re-roll the Wound roll.'
    }
  };

  /**
   * Key 11th Edition Rules Highlights for quick reference
   */
  const CORE_RULES_11TH = [
    {
      title: 'Benefit of Cover (Sec. 13.08)',
      badge: 'MAJOR 11TH ED CHANGE',
      summary: 'Worsens attacker BS by 1 (NOT +1 Armor Save).',
      detail: 'In 11th Edition, Benefit of Cover worsens the Ballistic Skill characteristic of incoming ranged attacks by 1 (e.g. BS 3+ becomes BS 4+). It does NOT add +1 to Armor Saves. Because it modifies BS (a characteristic), it stacks with -1 to Hit roll modifiers!'
    },
    {
      title: 'Stealth vs. Ignores Cover (Sec. 24.18 & Dec 2026 Errata)',
      badge: 'DEC 2026 UPDATE',
      summary: 'Stealth grants Benefit of Cover and blocks [IGNORES COVER].',
      detail: 'Units where every model has [STEALTH] always have the Benefit of Cover against ranged attacks. Crucially, [IGNORES COVER] has NO EFFECT against units with [STEALTH]. [TORRENT] weapons still bypass it by auto-hitting.'
    },
    {
      title: 'Optional Lethal Hits & Conditional Keywords',
      badge: '11TH ED UPDATE',
      summary: 'Choose whether to auto-wound; keyword conditions filter abilities.',
      detail: '[LETHAL HITS] is now optional—decline auto-wounding when rolling to wound for [DEVASTATING WOUNDS] or [ANTI-X] is mathematically superior. Many 11th Ed profiles carry conditional keywords like [LETHAL HITS (non-MONSTER/VEHICLE)] that only trigger against matching targets.'
    },
    {
      title: 'Devastating Wounds — 1-Model Cap',
      badge: '11TH ED UPDATE',
      summary: 'Mortal Wounds equal to D, capped at 1 model max.',
      detail: 'Critical Wounds bypass Armor and Invulnerable Saves, dealing mortal wounds equal to D. Each Critical Wound can destroy at most 1 model (excess damage does not spill over to other models in the unit). Feel No Pain still applies.'
    },
    {
      title: 'Wound Roll Strength vs. Toughness Table',
      badge: 'CORE SEQUENCE',
      summary: 'S ≥ 2T: 2+ | S > T: 3+ | S = T: 4+ | S < T: 5+ | S ≤ T/2: 6+',
      detail: 'Unmodified 6 is always a Critical Wound (succeeds); unmodified 1 always fails. Net roll modifiers to Hit or Wound are capped at +1 / -1 (though characteristic modifiers like Cover BS-1 stack separately).'
    },
    {
      title: 'Damage Modifier Order & No Normal Spillover',
      badge: 'CORE SEQUENCE',
      summary: 'Set → Divide (round up) → Multiply → Add → Subtract (min 1) → +Melta X.',
      detail: 'Damage modifiers apply strictly in core mathematical order, with [MELTA X] added afterward. Excess damage from a single attack destroys the allocated model and does not carry over to remaining models.'
    },
    {
      title: 'Engaged Close-Quarters Shooting (Sec. 10.06 & 24.07)',
      badge: '11TH ED SHOOTING',
      summary: 'Engaged Infantry: [CLOSE-QUARTERS] only. Monsters/Vehicles: non-[BLAST] at -1 Hit.',
      detail: 'Once units are within Engagement Range in Round 2+, non-MONSTER/non-VEHICLE models can only shoot [CLOSE-QUARTERS] weapons. MONSTER and VEHICLE units may fire non-[BLAST] ranged weapons while engaged, suffering -1 to Hit on non-[CLOSE-QUARTERS] guns. [HEAVY] requires being unengaged (Sec. 24.16).'
    },
    {
      title: 'Fights First & Fight Sequence (Sec. 12 & 24.13)',
      badge: 'CORE FIGHT PHASE',
      summary: 'Charging units & [FIGHTS FIRST] strike before remaining combats; dead models cannot fight.',
      detail: 'The Fight Phase resolves in two steps: (1) Fights First (units with Charge Bonus or the Fights First ability) and (2) Remaining Combats. In Round 2+ ongoing melee where neither side charged, a unit with [FIGHTS FIRST] strikes before an enemy without it. Slain models are immediately removed and never roll attacks unless they have an active Fight-on-Death ability.'
    },
    {
      title: 'Hazardous (Sec. 06.03) & BS/WS Limits (Sec. 03.05)',
      badge: '11TH ED CORE RULES',
      summary: 'Hazardous fails on 1–2 → 1 MW (3 MW if MONSTER/VEHICLE). BS/WS strictly clamped 2+ to 6+.',
      detail: 'Per verbatim 11th Edition Sec. 06.03, each failed [HAZARDOUS] roll (unmodified 1–2) inflicts 1 mortal wound (or 3 mortal wounds if every model is a MONSTER or VEHICLE), allocated via Mortal Wounds rules (FNP applies). Per Sec. 03.05, Ballistic Skill and Weapon Skill can never be modified better than 2+ or worse than 6+.'
    }
  ];

  const ALL_KEYWORDS = [
    'INFANTRY', 'BATTLELINE', 'CHARACTER', 'EPIC HERO', 'MONSTER', 'VEHICLE',
    'WALKER', 'TITANIC', 'TOWERING', 'FLY', 'PSYKER', 'SWARM', 'BEAST',
    'TERMINATOR', 'GRAVIS', 'TACTICUS', 'DREADNOUGHT', 'BATTLESUIT',
    'IMPERIUM', 'CHAOS', 'ORKS', 'TYRANIDS', 'NECRONS', 'AELDARI', 'T\'AU EMPIRE', 'IMPERIAL KNIGHTS', 'ADEPTUS CUSTODES'
  ];

  return {
    RULES_VERSION,
    WEAPON_ABILITIES,
    CORE_RULES_11TH,
    ALL_KEYWORDS
  };
}));
