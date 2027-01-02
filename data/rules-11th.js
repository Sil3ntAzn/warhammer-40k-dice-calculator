/**
 * Warhammer 40,000 — 11th Edition Official Core Rules & 23 Weapon Abilities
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
   * Complete 23 Official 11th Edition Core Weapon Abilities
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
      changeNote: 'In 11th Edition (Sec. 06.03 & GW v1.7 FAQ), Hazard rolls fail on unmodified 1–2 and deal 1 Mortal Wound (or 3 MW only if every model is MONSTER/VEHICLE; combined MONSTER/VEHICLE + INFANTRY units take 1 MW per fail).',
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
      detail: 'The Fight Phase resolves in two steps: (1) Fights First (units with Charge Bonus or the Fights First ability) and (2) Remaining Combats. In the opponent\'s turn, the defending player selects the first Fights First unit — so a [FIGHTS FIRST] defender strikes BEFORE chargers in Round 1 as well as in Round 2+ ongoing melee. Slain models are immediately removed and never roll attacks unless they have an active Fight-on-Death ability.'
    },
    {
      title: 'Hazardous (Sec. 06.03) & BS/WS Limits (Sec. 03.05)',
      badge: '11TH ED CORE RULES',
      summary: 'Hazardous fails on 1–2 → 1 MW (3 MW if MONSTER/VEHICLE). BS/WS strictly clamped 2+ to 6+.',
      detail: 'Per verbatim 11th Edition Sec. 06.03, each failed [HAZARDOUS] roll (unmodified 1–2) inflicts 1 mortal wound (or 3 mortal wounds if every model is a MONSTER or VEHICLE), allocated via Mortal Wounds rules (FNP applies). Per Sec. 03.05, Ballistic Skill and Weapon Skill can never be modified better than 2+ or worse than 6+.'
    }
  ];

  /**
   * Complete Official 11th Edition Core Unit Abilities (Hover + Click Glossary)
   */
  const CORE_UNIT_ABILITIES = {
    'DEADLY DEMISE': {
      id: 'DEADLY DEMISE',
      label: 'Deadly Demise X',
      section: '24.09',
      changedIn11th: false,
      summary: 'When destroyed, roll 1D6: on a 6, each unit within 6" suffers X mortal wounds.',
      description: 'When a model with Deadly Demise X is destroyed, roll one D6 before removing it from play. On a 6, it explodes, and each unit within 6" (friendly and enemy!) suffers X mortal wounds.',
      beginnerTip: 'Watch out when killing big Monsters or Vehicles in melee — on a 6 they blow up and deal splash mortal wounds to nearby units on both sides!'
    },
    'DEEP STRIKE': {
      id: 'DEEP STRIKE',
      label: 'Deep Strike',
      section: '24.10 / Reserves',
      changedIn11th: false,
      summary: 'Can start in Reserves and arrive during Reinforcements more than 9" away from enemies.',
      description: 'During the Declare Battle Formations step, units with Deep Strike can be set up in Reserves instead of on the battlefield. In the Reinforcements step of your Movement phase, set the unit up anywhere on the battlefield that is more than 9" horizontally away from all enemy models.',
      beginnerTip: 'Lets elite squads (like Terminators, Daemons, or Jump Troops) drop straight behind enemy lines safely out of Turn 1 firing lanes.'
    },
    'FEEL NO PAIN': {
      id: 'FEEL NO PAIN',
      label: 'Feel No Pain X+',
      section: '24.12',
      changedIn11th: false,
      summary: 'Roll 1D6 for each point of damage lost (including Mortal Wounds): on X+, ignore that wound.',
      description: 'Each time a model with Feel No Pain X+ would lose a wound (even from Devastating Wounds, Hazardous, or Deadly Demise mortal wounds), roll one D6: if the result equals or exceeds X, that wound is not lost.',
      beginnerTip: 'This is a second "pain shrug" save AFTER normal armor/invulnerable saves! Roll one die per point of damage (e.g. 3 dice against a Damage 3 attack).'
    },
    'FIGHTS FIRST': {
      id: 'FIGHTS FIRST',
      label: 'Fights First',
      section: '24.13',
      changedIn11th: false,
      summary: 'Always fights in the Fights First step of the Fight phase — even when charged!',
      description: 'Units with Fights First are eligible to fight in the Fights First step of the Fight phase before Remaining Combats. In the opponent\'s turn, the defending player selects the first Fights First unit, letting a Fights First defender strike BEFORE an enemy that charged them!',
      beginnerTip: 'Huge defensive melee threat! Charging into a Fights First unit lets them swing at you first before your chargers attack.'
    },
    'FIRING DECK': {
      id: 'FIRING DECK',
      label: 'Firing Deck X',
      section: '24.14',
      changedIn11th: true,
      changeNote: '11th Ed Rule 24.14: Excludes [ONE SHOT] weapons; Hazard rolls target the Transport.',
      summary: 'Up to X embarked passenger models can shoot 1 ranged weapon each from inside this Transport.',
      description: 'Each time a Transport with Firing Deck X is selected to shoot, select up to X models embarked inside it (excluding [ONE SHOT] weapons) and pick one ranged weapon each. Until the end of the phase, the Transport counts as being equipped with those weapons (and suffers any [HAZARDOUS] mortal wounds).',
      beginnerTip: 'Turn transports like Trukks, Impulsors, and Gargantuan Squiggoths into rolling gunboats! You can mix and match embarked squads right inside the Dice Arena.'
    },
    'HOVER': {
      id: 'HOVER',
      label: 'Hover',
      section: '24.17',
      changedIn11th: false,
      summary: 'Before the battle, may trade [AIRCRAFT] movement rules for 20" Move and normal turning.',
      description: 'During Declare Battle Formations, you can declare an Aircraft with Hover is in Hover mode. Until the end of the battle, its Move becomes 20", it loses the AIRCRAFT keyword, and it operates like a normal FLY vehicle (able to deploy Turn 1 and move freely without Aircraft flight-path restrictions).',
      beginnerTip: 'Great when you want your gunship on the board Turn 1 without being forced to fly in straight lines off the table edge.'
    },
    'INFILTRATORS': {
      id: 'INFILTRATORS',
      label: 'Infiltrators',
      section: '24.19',
      changedIn11th: false,
      summary: 'During deployment, can set up anywhere on the battlefield more than 9" from enemies & their deployment zone.',
      description: 'During deployment, if every model in a unit has Infiltrators, when you set it up, it can be placed anywhere on the battlefield that is more than 9" horizontally away from the enemy deployment zone and all enemy models.',
      beginnerTip: 'Lets forward scouts grab mid-board objectives on Turn 1 or screen out enemy Infiltrators and Scouts.'
    },
    'LEADER': {
      id: 'LEADER',
      label: 'Leader',
      section: '24.22',
      changedIn11th: false,
      summary: 'Can attach to an eligible Bodyguard unit to share abilities and hide behind Bodyguard wounds.',
      description: 'During Declare Battle Formations, a Character with Leader can attach to one of its eligible Bodyguard units, forming a single Attached unit. Attacks cannot be allocated to the Leader until all Bodyguard models are destroyed (unless the attacker uses [PRECISION]).',
      beginnerTip: 'Use the 👑 Leader dropdown in Dice Arena or Battle Forge to combine Characters with their Bodyguard squad — their weapons, buffs, and wound pools merge automatically!'
    },
    'LONE OPERATIVE': {
      id: 'LONE OPERATIVE',
      label: 'Lone Operative',
      section: '24.23',
      changedIn11th: false,
      summary: 'Unless part of an Attached unit, cannot be targeted by ranged attacks from more than 12" away.',
      description: 'Unless part of an Attached unit, a unit with Lone Operative can only be selected as the target of a ranged attack if the attacking model is within 12" (or the specified distance, e.g. 15").',
      beginnerTip: 'Keeps solo assassins and heroes safe from long-range snipers and tanks across the table — enemies have to get up close to shoot them!'
    },
    'SCOUTS': {
      id: 'SCOUTS',
      label: 'Scouts X"',
      section: '24.28',
      changedIn11th: false,
      summary: 'Before the first turn begins, can make a free normal move of up to X" (staying >9" from enemies).',
      description: 'If every model in a unit has Scouts X", then at the start of the first battle round (before the first turn begins), it can make a Normal move of up to X" as long as it ends more than 9" horizontally away from all enemy models. Dedicated Transports gain Scouts if all embarked units have it.',
      beginnerTip: 'Gives your unit a free pre-game head start — push onto objectives if you go first, or duck behind cover if you go second!'
    },
    'STEALTH': {
      id: 'STEALTH',
      label: 'Stealth',
      section: '24.18 (11th Ed)',
      changedIn11th: true,
      changeNote: '11th Ed Sec. 24.18 & Dec 2026 Errata: Grants Benefit of Cover (BS -1) AND completely blocks [IGNORES COVER]!',
      summary: 'Always has Benefit of Cover vs ranged attacks (worsens attacker BS by 1) and blocks [IGNORES COVER].',
      description: 'In 11th Edition, if every model in a unit has Stealth, it always receives the Benefit of Cover against ranged attacks (worsening incoming Ballistic Skill by 1). Crucially, [IGNORES COVER] has NO EFFECT against units with Stealth (only [TORRENT] bypasses it).',
      beginnerTip: 'Major 11th Ed upgrade! Stealth makes incoming shooting miss more often AND shuts down enemy [IGNORES COVER] guns.'
    },
    'SUPER-HEAVY WALKER': {
      id: 'SUPER-HEAVY WALKER',
      label: 'Super-heavy Walker',
      section: 'Core / Titanic',
      changedIn11th: false,
      summary: 'Can step straight over models & terrain ≤ 4" tall and move through ruin walls (testing Battle-shock).',
      description: 'Each time a model with Super-heavy Walker makes a Normal, Advance, or Fall Back move, it can move over models (excluding Titanic) and terrain features 4" or less in height as if they were not there, and can move through Ruin walls (rolling a D6: on a 1 it becomes Battle-shocked).',
      beginnerTip: 'Lets towering Knights and giant walkers stride straight over small squads, barricades, and ruins instead of getting boxed in.'
    },
    'SUPPORT': {
      id: 'SUPPORT',
      label: 'Support (Co-Leader)',
      section: '24.34 (11th Ed)',
      changedIn11th: true,
      changeNote: '11th Ed Rule 24.34: Replaces the old fine-print co-leader text — Support characters can join a unit that ALREADY has a 👑 Leader!',
      summary: 'Can attach as a 2nd Character alongside a primary 👑 Leader (max 1 Leader + 1 Support per squad).',
      description: 'Introduced in 11th Edition (Sec. 24.34), a Character with Support (such as an Apothecary, Lieutenant, Ancient, or Cryptek) can attach to an eligible Bodyguard unit even if one primary Leader is already attached. A unit can never have more than one Leader and one Support attached.',
      beginnerTip: 'Stack combos like Captain (👑 Leader) + Apothecary or Lieutenant (✚ Support) on the same squad using the 2nd Support dropdown!'
    },
    'DAMAGED': {
      id: 'DAMAGED',
      label: 'Damaged: 1–X Wounds Remaining',
      section: 'Core / Bracket',
      changedIn11th: false,
      summary: 'When reduced to X or fewer wounds remaining, this model suffers -1 to its Hit rolls.',
      description: 'Big Vehicles and Monsters degrade when heavily wounded: while this model has X or fewer wounds remaining, each time it makes an attack, subtract 1 from the Hit roll (and some units also lose OC).',
      beginnerTip: 'In Duel modes, our engine automatically tracks remaining wounds and applies the -1 Hit bracket penalty the moment a big Monster or Vehicle drops into its Damaged threshold!'
    }
  };

  /**
   * Official 11th Edition Faction Ability Quick Explanations (Hover + Click Glossary)
   */
  const BLESSINGS_OF_KHORNE = [
    { name: 'Unbridled Bloodlust', dice: 'Any double', effect: '+1 to Charge rolls.' },
    { name: 'Rage-fuelled Invigoration', dice: 'Double 2+', effect: 'Pile in and consolidate up to 6″.' },
    { name: 'Total Carnage', dice: 'Double 3+', effect: 'A model killed by a melee attack before it has fought can fight after the attacker on a 4+.' },
    { name: 'Martial Excellence', dice: 'Double 4+ or any triple', effect: 'Melee weapons gain Sustained Hits 1.' },
    { name: 'Warp Blades', dice: 'Double 5+ or triple 2+', effect: 'Melee weapons gain Lethal Hits.' },
    { name: 'Decapitating Strikes', dice: 'Double 6 or triple 3+', effect: 'Melee attacks against Infantry gain Devastating Wounds.' }
  ];
  const KHORNE_ROLL = 'At the start of the battle round, roll eight D6. Spend matching dice on up to two different blessings. Each die can only be spent once. Active blessings last for the round and apply to units with this army rule.';
  const KHORNE_MATCH = 'For a double or triple, every die must show the same face and meet the minimum. Warp Blades can use two 5s or three 2s. Decapitating Strikes can use two 6s or three 3s. Set aside the dice you spend before checking a second blessing.';

  const ANGRON_WRATHFUL_PRESENCE = {
    name: 'Wrathful Presence',
    description: 'Choose one of these three options at the start of the battle round. It lasts until the next battle round.',
    options: [
      { name: 'The Blood God’s Favour', effect: 'With Angron on the battlefield, you may reroll up to six dice from each Blessings of Khorne roll.' },
      { name: 'Overwhelming Wrath (Aura)', effect: 'An enemy within 6″ that tries to Fall Back must pass a Leadership test or stay still that phase.' },
      { name: 'Driven by Ultimate Rage (Aura)', effect: 'Friendly World Eaters within 6″ may reroll 1s on melee Hit and Wound rolls.' }
    ]
  };

  const COMBAT_DOCTRINES = [
    { name: 'Assault Doctrine', effect: 'This unit can declare a charge after Advancing.' },
    { name: 'Devastator Doctrine', effect: 'This unit’s ranged attacks have Assault, which lets it shoot after Advancing.' },
    { name: 'Tactical Doctrine', effect: 'This unit can shoot and declare a charge after Falling Back.' }
  ];
  const DOCTRINE_SELECTION = 'At the start of your Command phase, you can select a doctrine for friendly Adeptus Astartes units with this ability until the start of your next Command phase. Unless a rule says otherwise, you can select each doctrine once per battle and only one can be active for each unit at a time.';

  const DREAD_SELECTION = 'Deathly Terror is active from the start of the battle. At the start of battle rounds 1, 2 and 4, choose one other Dread ability or roll two D6 for two random abilities, rerolling duplicates. Each ability can be selected only once per battle. Active abilities last until the battle ends and apply to units with Harbingers of Dread.';
  const DARKNESS = 'In your opponent’s Shooting phase, when an enemy unit is selected to shoot, friendly Chaos Knights units more than 12″ from that unit gain Stealth until it finishes shooting.';
  const DREAD_ABILITIES = [
    { name: 'Deathly Terror (Aura)', dice: 'Automatic', effect: 'Enemy models in units within 9″ of this unit have their Leadership worsened by 1.' },
    { name: 'Despair', dice: '1', effect: 'In your Command phase, you can pick one enemy unit within 12″ of a friendly Character unit with Despair. The enemy unit makes a Battle-shock roll.' },
    { name: 'Doom', dice: '2', effect: 'Models in this unit add 1 to Wound rolls against Battle-shocked targets.' },
    { name: 'Darkness', dice: '3', effect: DARKNESS },
    { name: 'Dismay (Aura)', dice: '4', effect: 'In your opponent’s Battle-shock step, each enemy unit below Starting Strength within 9″ of this model must take a Battle-shock test.' },
    { name: 'Delirium (Aura)', dice: '5', effect: 'When an enemy unit within 9″ of this model fails a Battle-shock test, it suffers D3 mortal wounds.' },
    { name: 'Dominion', dice: '6', effect: 'Increase the range of this model’s Aura abilities by 3″.' }
  ];
  const DREAD_UPDATE = 'Timing and effects follow the December 2026 Chaos Knights rules update.';

  const DETACHMENT_RULE_REFERENCES = {
    'det-orks-dread-mob': {
      'Try Dat Button!': {
        intro: 'When a friendly non-Titanic Orks Walker is selected to attack in your Shooting phase or the Fight phase, you can roll one or two D6. Reroll duplicate dice results. Apply the corresponding effects to its attacks. If you roll two dice, make one hazard roll for the unit after its attacks.',
        choices: [
          { name: 'More attacks', dice: '1–2', effect: 'Add 1 to Attacks.' },
          { name: 'More strength', dice: '3–4', effect: 'Add 2 to Strength.' },
          { name: 'Improved armour penetration', dice: '5–6', effect: 'Improve Armour Penetration by 1.' }
        ]
      }
    },
    'det-orks-madcap-meks': {
      'Unpredictable Genius': {
        intro: 'In your Shooting phase, roll one D6 when a friendly Big Mek, Mek Gunz, Morkanaut or Wazbom Blastajet directs all its ranged attacks at a single enemy unit.',
        choices: [
          { name: 'Dat’s Weird', dice: '1', effect: 'The target has a 4+ invulnerable save until your unit finishes shooting.' },
          { name: 'Hop Splat', dice: '2–3', effect: 'Choose another enemy unit within 3″ of the target. That unit suffers D3 mortal wounds.' },
          { name: 'Seekerz', dice: '4', effect: 'Add 1 to Hit rolls for these attacks.' },
          { name: 'Lifted', dice: '5', effect: 'The target gains Fly and cannot benefit from cover until your unit finishes shooting.' },
          { name: 'Runtified', dice: '6', effect: 'Subtract 1 from the target’s Toughness until your unit finishes shooting.' }
        ]
      }
    }
  };

  function describeRuleReference(intro, choices, note) {
    return [intro, note, ...choices.map(({ name, dice, effect }) => `${name}${dice ? ` — ${dice}` : ''}. ${effect}`)].filter(Boolean).join('\n\n');
  }

  const FACTION_UNIT_ABILITIES = {
    'acts of faith': {
      label: 'Acts of Faith',
      summary: 'Substitute rolled Miracle dice in place of key Hit, Wound, Save, Charge, or Damage rolls.',
      description: 'Adepta Sororitas Army Rule: Gain Miracle dice each battle round and when units are destroyed. Once per phase per unit, substitute one Miracle dice from your pool for a roll instead of rolling.',
      beginnerTip: 'Guarantee clutch Melta damage rolls, 4++ Invulnerable saves, or key Charges when you need them most!'
    },
    'oath of moment': {
      label: 'Oath of Moment',
      summary: 'Pick 1 enemy unit per Command phase: Space Marines re-roll Hit rolls (and +1 Wound in Codex detachments) against it.',
      description: 'Space Marines Army Rule: At the start of your Command phase, select one enemy unit. Until your next Command phase, re-roll Hit rolls against that target (and +1 to Wound for pure Codex: Space Marines armies).',
      beginnerTip: 'Toggle the Oath of Moment chips right inside Dice Arena to see how much harder your Marines hit their priority target!'
    },
    'combat doctrines': {
      label: 'Combat Doctrines',
      summary: 'Select Assault, Devastator or Tactical Doctrine to help units fight after Advancing or Falling Back.',
      description: describeRuleReference(DOCTRINE_SELECTION, COMBAT_DOCTRINES),
      intro: DOCTRINE_SELECTION,
      choices: COMBAT_DOCTRINES,
      beginnerTip: 'Toggle Devastator Doctrine ([ASSAULT]) in Dice Arena to test advancing and firing.'
    },
    'waaagh!': {
      label: 'Waaagh!',
      summary: 'Call the Waaagh! to empower Orks with 5+ Invulnerable Saves, [ASSAULT] ranged weapons, and melee fury.',
      description: '11th Ed Orks Army Rule: Units become Riled Up / empowered during the Waaagh!, gaining 5+ Invulnerable Saves, [ASSAULT] on ranged attacks, and massive melee momentum.',
      beginnerTip: 'Toggle the Waaagh! chip in Dice Arena to see how 5++ saves boost Ork survivability!'
    },
    'dark pacts': {
      label: 'Dark Pacts',
      summary: 'Risk a Leadership test (D3 MW on fail) to give weapons [LETHAL HITS] or [SUSTAINED HITS 1] for the phase.',
      description: 'Chaos Space Marines Army Rule: Each time a unit shoots or fights, make a Dark Pact to grant all its weapons either [LETHAL HITS] or [SUSTAINED HITS 1], then take a Leadership test (suffering D3 mortal wounds if failed).',
      beginnerTip: 'Use the Dark Pacts chips in Dice Arena to compare [LETHAL HITS] vs [SUSTAINED HITS 1] against any target!'
    },
    'blessings of khorne': {
      label: 'Blessings of Khorne',
      summary: 'Roll 8D6 each battle round to activate army-wide Khorne buffs like Sustained Hits 1, Lethal Hits, or Fight on Death 4+.',
      description: describeRuleReference(KHORNE_ROLL, BLESSINGS_OF_KHORNE, KHORNE_MATCH),
      beginnerTip: 'Toggle blessings in Dice Arena to test their effects.',
      choices: BLESSINGS_OF_KHORNE,
      intro: KHORNE_ROLL,
      note: KHORNE_MATCH
    },
    'nurgle\'s gift': {
      label: 'Nurgle\'s Gift (Aura)',
      summary: 'Expanding Contagion Aura afflicts nearby enemies with -1 Toughness plus a Plague debuff (e.g. -1 Save / -1 WS & BS).',
      description: 'Death Guard Army Rule: Enemy units within Contagion Range (3" Turn 1, 6" Turn 2, 9" Turn 3+) are Afflicted, suffering -1 Toughness plus your chosen Plague effect (such as Rattlejoint Ague worsening Save by 1).',
      beginnerTip: 'Toggle Afflicted (-1 T) and Rattlejoint (AP -1) in Dice Arena — they massively boost Death Guard damage!'
    },
    'cabal of sorcerers': {
      label: 'Cabal of Sorcerers',
      summary: 'Psykers channel Warp Rituals each turn to strip enemy armor (AP -1), grant Hit re-rolls, or unleash mortal wounds.',
      description: 'Thousand Sons Army Rule: Friendly Psykers cast Cabal Rituals during your turn (such as Twist of Fate for AP -1 or Destiny\'s Ruin for re-rolling Hit 1s) to swing shooting and psychic phases.',
      beginnerTip: 'Toggle Cabal Rituals in Dice Arena to see how Twist of Fate melts heavily armored targets.'
    },
    'martial ka\'tah': {
      label: 'Martial Ka\'tah',
      summary: 'Choose a melee fighting stance each Fight phase: Dacatarai ([SUSTAINED HITS 1]) or Rendax ([LETHAL HITS]).',
      description: 'Adeptus Custodes Army Rule: Each time a Custodes unit is selected to fight, pick either Dacatarai stance (melee gains [SUSTAINED HITS 1]) or Rendax stance (melee gains [LETHAL HITS]).',
      beginnerTip: 'Rule of thumb: pick Dacatarai (Sustained 1) vs infantry and Rendax (Lethal Hits) vs high-Toughness Monsters & Vehicles!'
    },
    'gate of infinity': {
      label: 'Gate of Infinity',
      summary: 'Teleport Grey Knights units off the battlefield at the end of the opponent\'s turn and redeploy via Deep Strike.',
      description: 'Grey Knights Army Rule: At the end of your opponent\'s turn, pick up Grey Knights units not in Engagement Range and redeploy them in your next Movement phase more than 9" from enemies.',
      beginnerTip: 'Gives Grey Knights unmatched teleport mobility across the entire board.'
    },
    'voice of command': {
      label: 'Voice of Command',
      summary: 'Officers issue Orders to Guard units (e.g. Take Aim! +1 BS, Fix Bayonets! +1 WS, First Rank Fire! +1 A Rapid Fire).',
      description: 'Astra Militarum Army Rule: Officer models issue Orders in the Command phase to Regiment or Squadron units, directly boosting Ballistic Skill, Weapon Skill, Attacks, Movement, or Saves.',
      beginnerTip: 'Toggle Take Aim! (+1 BS) or Fix Bayonets! (+1 WS) right inside Dice Arena!'
    },
    'doctrina imperatives': {
      label: 'Doctrina Imperatives',
      summary: 'Switch your AdMech army each round between Protector (+1 BS & [HEAVY]) or Conqueror (+1 WS, [ASSAULT] & AP -1).',
      description: 'Adeptus Mechanicus Army Rule: At the start of each battle round, select Protector Imperative (boosting ranged accuracy & defense) or Conqueror Imperative (boosting aggression, melee WS, and AP).',
      beginnerTip: 'Toggle Protector vs Conqueror in Dice Arena to see which Doctrine hits harder against your target.'
    },
    'code chivalric': {
      label: 'Code Chivalric',
      summary: 'Imperial Knights fulfill Chivalric Oaths/Deeds to earn army-wide re-rolls (Lay Low the Tyrants: RR Hit 1s & Wound 1s) and FNP.',
      description: 'Imperial Knights Army Rule: Select an Oath at the start of the battle (such as Lay Low the Tyrants for Hit & Wound re-rolls of 1) and gain Honoured bonuses when completed.',
      beginnerTip: 'Toggle Lay Low the Tyrants in Dice Arena to include your Knight\'s re-roll 1s!'
    },
    'harbingers of dread': {
      label: 'Harbingers of Dread',
      summary: 'Start with Deathly Terror. In rounds 1, 2 and 4, pick one more Dread ability or roll for two.',
      description: describeRuleReference(DREAD_SELECTION, DREAD_ABILITIES, DREAD_UPDATE),
      intro: DREAD_SELECTION,
      choices: DREAD_ABILITIES,
      note: DREAD_UPDATE,
      diceLabel: 'D6 results',
      traitorisIntro: 'Traitoris Lance activates every Dread ability at the start of battle round 1 through Paragons of Terror. Skip the Harbingers picks and rolls. The abilities remain active for the rest of the battle.',
      source: 'https://assets.warhammer-community.com/eng_09-12_warhammer_40000_faction_pack_chaos_knights-bhrr78q4tc-a8ipwgohad.pdf#page=25',
      beginnerTip: 'In Dice Arena, enable Darkness and set the range above 12″ to model its Stealth against enemy shooting.'
    },
    'battle focus': {
      label: 'Battle Focus',
      summary: 'Spend Agile Manoeuvre tokens each battle round for lightning-fast Aeldari movement, fade-back, and sudden strikes.',
      description: 'Aeldari Army Rule: Gain Battle Focus tokens each battle round to perform Agile Manoeuvres like Swift as the Wind, Fade Back, Flitting Shadows, or Star Engines.',
      beginnerTip: 'Core Aeldari speed & positioning toolkit — lets fragile Eldar strike hard and slip back behind cover.'
    },
    'power from pain': {
      label: 'Power from Pain',
      summary: 'Spend Pain Tokens (gained from kills & Battle-shock) to Empower Drukhari units with full Hit re-rolls and special bonuses.',
      description: 'Drukhari Army Rule: Earn Pain tokens when enemy units are destroyed or fail Battle-shock, then spend them to Empower your units for full Hit re-rolls and datasheet Pain abilities.',
      beginnerTip: 'Toggle Power from Pain — Empowered in Dice Arena to model Pain Token spikes!'
    },
    'synapse': {
      label: 'Synapse',
      summary: 'Tyranids within 6" of Synapse creatures roll 3D6 for Battle-shock tests and gain +1 Strength to melee attacks.',
      description: 'Tyranids Army Rule: While a Tyranids unit is within 6" of one or more friendly SYNAPSE models, it takes Battle-shock tests on 3D6 and adds 1 to the Strength of its melee weapons.',
      beginnerTip: 'Toggle Synapse Range (+1 S Melee) in Dice Arena — +1 Strength often jumps your wound roll from 5+ to 4+ or 4+ to 3+!'
    },
    'shadow in the warp': {
      label: 'Shadow in the Warp',
      summary: 'Once per battle, force EVERY enemy unit on the battlefield to take a Battle-shock test.',
      description: 'Tyranids Army Rule: Once per battle, in either player\'s Command phase, unleash the Shadow in the Warp — every enemy unit on the battlefield must immediately take a Battle-shock test.',
      beginnerTip: 'Devastating turn-swing ability that shuts off enemy Stratagems and primary Objective scoring across the whole board.'
    },
    'reanimation protocols': {
      label: 'Reanimation Protocols',
      summary: 'At the end of your Command phase, Necron units heal D3 lost wounds and stand destroyed models back up!',
      description: 'Necrons Army Rule: At the end of your Command phase, each damaged Necrons unit activates Reanimation Protocols and recovers D3 wounds (first healing a wounded model, then returning destroyed models to the unit).',
      beginnerTip: 'Makes Necron squads insanely resilient unless you wipe the entire unit out in one turn!'
    },
    'for the greater good': {
      label: 'For the Greater Good',
      summary: 'Observer units Spot an enemy so Guided T\'au units shooting it gain +1 BS and [IGNORES COVER].',
      description: 'T\'au Empire Army Rule: Pair Observer and Guided units in your Shooting phase — Guided units targeting their Spotted enemy improve Ballistic Skill by 1 (and gain [IGNORES COVER] if the Observer has a Markerlight).',
      beginnerTip: 'Toggle For the Greater Good — Guided in Dice Arena to see standard BS 4+ T\'au fire at lethal BS 3+!'
    },
    'prioritised efficiency': {
      label: 'Prioritised Efficiency',
      summary: 'Leagues of Votann Yield Points unlock Hostile Acquisition (+1 Hit vs objectives) or Fortify Takeover (-1 Wound if S > T).',
      description: 'Leagues of Votann Army Rule: Track Yield Points to shift between Hostile Acquisition (<7 YP: aggressive +1 Hit & re-roll Advance/Charge) and Fortify Takeover (7+ YP: defensive -1 to Wound when S > T).',
      beginnerTip: 'Toggle Hostile Acquisition or Fortify Takeover right inside Dice Arena!'
    },
    'cult ambush': {
      label: 'Cult Ambush',
      summary: 'Destroyed Genestealer Cults units can respawn via hidden Ambush markers using Resurgence points.',
      description: 'Genestealer Cults Army Rule: Spend Resurgence points to place Cult Ambush markers when units are destroyed, returning fresh ambush squads onto the battlefield from Reserves.',
      beginnerTip: 'Gives GSC relentless waves of returning infantry.'
    },
    'the shadow of chaos': {
      label: 'The Shadow of Chaos',
      summary: 'Control board zones to heal Daemons on passed Battle-shock, inflict mortal wounds on enemies, and Deep Strike within 6".',
      description: 'Chaos Daemons Army Rule: Controlling objectives projects the Shadow of Chaos across No Man\'s Land, buffing Daemon Battle-shock tests (healing D3 wounds on success) and allowing 6" Deep Strike arrivals.',
      beginnerTip: 'Hold the center of the board to let your Greater Daemons drop closer and regenerate wounds.'
    },
    'thrill seekers': {
      label: 'Thrill Seekers',
      summary: 'Emperor\'s Children units can still shoot and declare charges even after Advancing or Falling Back!',
      description: 'Emperor\'s Children Army Rule: Units with Thrill Seekers are eligible to shoot and declare a charge in a turn in which they Advanced or Fell Back (with target restrictions against already-targeted enemies).',
      beginnerTip: 'Gives Slaanesh Marines blistering speed to close the gap and stay locked in combat.'
    },
    'assigned agents': {
      label: 'Assigned Agents',
      summary: 'Imperial Agents retinues, Assassins, and Requisitioned units that can ally into any Imperium army.',
      description: 'Imperial Agents Army Rule: Allows Imperial Agents units (Assassins, Inquisitors, Grey Knights/Sisters/Deathwatch allies) to be included inside any Imperium detachment up to battle-size limits.',
      beginnerTip: 'Drop a Vindicare, Callidus, or Inquisitor into any Space Marine, Guard, Custodes, or Knight list!'
    },
    'aegis of the emperor': {
      label: 'Aegis of the Emperor',
      summary: 'Custodes & Sisters of Silence elite protection against mortal wounds and psychic attacks.',
      description: 'Adeptus Custodes Faction Rule: Confers legendary resilience against warp sorcery and mortal wounds.',
      beginnerTip: 'Keeps golden guardians standing strong against psychic armies.'
    },
    'daughters of the abyss': {
      label: 'Daughters of the Abyss',
      summary: 'Sisters of Silence blanks have 3+ Feel No Pain against Psychic Attacks and mortal wounds.',
      description: 'Anathema Psykana Faction Rule: Models with Daughters of the Abyss have Feel No Pain 3+ against Psychic Attacks and mortal wounds.',
      beginnerTip: 'Hard counter to Thousand Sons, Grey Knights, and Tyranid psykers!'
    },
    'disparate paths': {
      label: 'Disparate Paths',
      summary: 'Harlequin / Corsair / Ynnari Aeldari detachment & ally rules.',
      description: 'Aeldari Faction Rule governing how specialized Aeldari hosts (Harlequins, Corsairs, Ynnari) integrate into your army.',
      beginnerTip: 'Check your chosen Aeldari Detachment in Battle Forge for specific synergies.'
    },
    'curse of the wulfen': {
      label: 'Curse of the Wulfen',
      summary: 'Space Wolves feral warrior rule impacting Objective Control and savage melee ferocity.',
      description: 'Space Wolves Faction Rule: Wulfen units have OC 0 unless within range of a Space Wolves Character, reflecting their feral, unstoppable berserker fury.',
      beginnerTip: 'Keep a Wolf Priest or Space Wolves Character nearby so Wulfen can still hold objectives!'
    },
    'da boss': {
      label: 'Da Boss',
      summary: 'Ork Warboss command authority governing Waaagh! and Mob leadership.',
      description: '11th Ed Orks Faction Rule marking premier Ork Warbosses who anchor Mob morale and drive the Waaagh!.',
      beginnerTip: 'Attach Da Boss to Boyz, Nobz, or Meganobz to supercharge their melee charge!'
    },
    'strategic commander': {
      label: 'Strategic Commander',
      summary: 'Supreme tactical commander granting command-phase flexibility and strategic presence.',
      description: '11th Ed Faction Rule designating high-command leaders who anchor army strategy and Command Point economy.',
      beginnerTip: 'Usually your prime Warlord choice in Battle Forge.'
    },
    'aquila commander': {
      label: 'Aquila Commander',
      summary: 'Deathwatch / Imperium Watch-Master tactical command authority.',
      description: '11th Ed Faction Rule designating elite Imperial Watch Commanders with mission-tactic leadership.',
      beginnerTip: 'Pair with Deathwatch Veterans or Kill Teams for maximum tactical efficiency.'
    },
    'transhuman strategist': {
      label: 'Transhuman Strategist',
      summary: 'Adeptus Astartes master tactician rule conferring battlefield stratagem & command mastery.',
      description: '11th Ed Space Marines Faction Rule designating elite Chapter tactical commanders.',
      beginnerTip: 'Check the unit\'s Datasheet Abilities below for exact CP discount or tactical triggers.'
    },
    'librarius': {
      label: 'Librarius',
      summary: 'Space Marine Psyker discipline unlocking psychic powers and psychic-focused detachment synergies.',
      description: 'Space Marines Faction Rule marking Astartes Librarians who channel the Librarius psychic discipline.',
      beginnerTip: 'Synergizes with Librarius Conclave detachment rules and psychic enhancements.'
    },
    'unstable energies': {
      label: 'Unstable Energies',
      summary: 'Volatile warp/alien power source capable of surging for extra output at risk of backlash.',
      description: 'Faction Rule governing volatile power cores and unstable weapons — check the unit\'s Datasheet Abilities for exact triggers.',
      beginnerTip: 'High risk, high reward — weigh Feel No Pain protection against potential self-damage.'
    },
    'pact of blood': {
      label: 'Pact of Blood',
      summary: 'Allows Khorne Chaos Daemons to be fielded alongside World Eaters or Khorne Chaos legions.',
      description: 'Chaos Faction Rule permitting allied Khorne Legiones Daemonica units inside matching Chaos armies.',
      beginnerTip: 'Lets you bring Skarbrand, Bloodthirsters, or Bloodletters alongside World Eaters!'
    },
    'pact of decay': {
      label: 'Pact of Decay',
      summary: 'Allows Nurgle Chaos Daemons to be fielded alongside Death Guard armies.',
      description: 'Chaos Faction Rule permitting allied Nurgle Legiones Daemonica units inside matching Chaos armies.',
      beginnerTip: 'Lets you ally Great Unclean Ones, Nurglings, or Beasts of Nurgle into Death Guard!'
    },
    'pact of excess': {
      label: 'Pact of Excess',
      summary: 'Allows Slaanesh Chaos Daemons to be fielded alongside Emperor\'s Children armies.',
      description: 'Chaos Faction Rule permitting allied Slaanesh Legiones Daemonica units inside matching Chaos armies.',
      beginnerTip: 'Lets you ally Keepers of Secrets, Daemonettes, or Fiends into Emperor\'s Children!'
    },
    'pact of sorcery': {
      label: 'Pact of Sorcery',
      summary: 'Allows Tzeentch Chaos Daemons to be fielded alongside Thousand Sons armies.',
      description: 'Chaos Faction Rule permitting allied Tzeentch Legiones Daemonica units inside matching Chaos armies.',
      beginnerTip: 'Lets you ally Kairos Fateweaver, Lords of Change, or Flamers into Thousand Sons!'
    }
  };

  /**
   * Resolves ANY Core or Faction ability pill tag (including dynamic parameters like
   * "Deadly Demise D6", "Feel No Pain 5+", "Scouts 6\"", "Firing Deck 12", "Damaged 4")
   * into a complete, parameter-aware explanation + beginner tip for hover & click popups!
   */
  function explainUnitRuleTag(rawTag, kind, codex) {
    const tag = String(rawTag || '').trim();
    const low = tag.toLowerCase();
    const cleanStem = low.replace(/\s*\([^)]*\)\s*/g, '').trim();

    // 1. Check Core Unit Abilities (with exact parameter interpolation!)
    if (cleanStem.startsWith('deadly demise')) {
      const param = tag.replace(/^deadly demise\s*/i, '').trim() || 'X';
      const base = CORE_UNIT_ABILITIES['DEADLY DEMISE'];
      return {
        id: 'DEADLY DEMISE', kind: 'core', title: tag, section: base.section,
        summary: `When destroyed, roll 1D6: on a 6, every unit within 6" suffers ${param} mortal wounds.`,
        description: `When this model is destroyed, roll one D6 before removing it from play. On a 6, it explodes, and each unit within 6" (friendly and enemy) suffers ${param} mortal wounds.`,
        beginnerTip: base.beginnerTip
      };
    }
    if (cleanStem.startsWith('feel no pain')) {
      const param = tag.replace(/^feel no pain\s*/i, '').trim() || '5+';
      const base = CORE_UNIT_ABILITIES['FEEL NO PAIN'];
      return {
        id: 'FEEL NO PAIN', kind: 'core', title: tag, section: base.section,
        summary: `Roll 1D6 for each wound lost (including Mortal Wounds): on a ${param}, that wound is ignored.`,
        description: `Each time this model would lose a wound (even from Devastating Wounds, Hazardous, or Deadly Demise mortal wounds), roll one D6: on a ${param}, that wound is not lost.`,
        beginnerTip: base.beginnerTip
      };
    }
    if (cleanStem.startsWith('firing deck')) {
      const param = tag.replace(/^firing deck\s*/i, '').trim() || 'X';
      const base = CORE_UNIT_ABILITIES['FIRING DECK'];
      return {
        id: 'FIRING DECK', kind: 'core', title: tag, section: base.section,
        summary: `Up to ${param} embarked passenger models can shoot 1 ranged weapon each from inside this Transport.`,
        description: `Each time this Transport is selected to shoot, select up to ${param} embarked models (excluding [ONE SHOT] weapons) and shoot 1 ranged weapon each as if equipped by the Transport. Any [HAZARDOUS] fails damage the Transport.`,
        beginnerTip: base.beginnerTip
      };
    }
    if (cleanStem.startsWith('scouts')) {
      const param = tag.replace(/^scouts\s*/i, '').trim() || '6"';
      const base = CORE_UNIT_ABILITIES['SCOUTS'];
      return {
        id: 'SCOUTS', kind: 'core', title: tag, section: base.section,
        summary: `Before Turn 1 starts, make a free Normal move of up to ${param} (ending >9" from enemies).`,
        description: `At the start of the first battle round, before the first turn begins, this unit can make a free Normal move of up to ${param}, provided it ends more than 9" horizontally away from all enemy models.`,
        beginnerTip: base.beginnerTip
      };
    }
    if (cleanStem.startsWith('damaged')) {
      const m = tag.match(/(\d+)/);
      const val = m ? m[1] : 'X';
      const base = CORE_UNIT_ABILITIES['DAMAGED'];
      return {
        id: 'DAMAGED', kind: 'core', title: `Damaged: 1–${val} Wounds Remaining`, section: base.section,
        summary: `While reduced to 1–${val} wounds remaining, this model suffers -1 to its Hit rolls.`,
        description: `While this model has 1–${val} wounds remaining, each time this model makes an attack, subtract 1 from the Hit roll.`,
        beginnerTip: base.beginnerTip
      };
    }
    if (cleanStem.startsWith('lone operative')) {
      const m = tag.match(/(\d+")/);
      const dist = m ? m[1] : '12"';
      const base = CORE_UNIT_ABILITIES['LONE OPERATIVE'];
      return {
        id: 'LONE OPERATIVE', kind: 'core', title: tag, section: base.section,
        summary: `Cannot be targeted by ranged attacks from more than ${dist} away (unless in an Attached unit).`,
        description: `Unless part of an Attached unit, this unit can only be selected as the target of a ranged attack if the attacking model is within ${dist}.`,
        beginnerTip: base.beginnerTip
      };
    }
    const coreKey = Object.keys(CORE_UNIT_ABILITIES).find((k) => cleanStem === k.toLowerCase() || cleanStem.startsWith(k.toLowerCase()));
    if (coreKey) {
      const base = CORE_UNIT_ABILITIES[coreKey];
      return {
        id: base.id, kind: 'core', title: tag, section: base.section,
        summary: base.summary, description: base.description, beginnerTip: base.beginnerTip
      };
    }

    // 2. Check Faction Unit Abilities (built-in dictionary + CODEX.ARMY_RULES live fallback!)
    const facKey = Object.keys(FACTION_UNIT_ABILITIES).find((k) => cleanStem === k || cleanStem.startsWith(k) || low.includes(k));
    if (facKey) {
      const f = FACTION_UNIT_ABILITIES[facKey];
      return {
        id: facKey.toUpperCase(), kind: 'faction', title: tag, section: 'Faction Army Rule',
        summary: f.summary, description: f.description, beginnerTip: f.beginnerTip
      };
    }

    if (codex && codex.ARMY_RULES) {
      for (const rulesArr of Object.values(codex.ARMY_RULES)) {
        for (const ar of (rulesArr || [])) {
          if (ar && ar.name && (ar.name.toLowerCase() === cleanStem || cleanStem.includes(ar.name.toLowerCase()))) {
            const description = ar.description || ar.text || ar.name;
            return {
              id: ar.name.toUpperCase(), kind: 'faction', title: tag, section: 'Faction Army Rule',
              summary: description.slice(0, 150) + (description.length > 150 ? '…' : ''),
              description,
              beginnerTip: 'Open the Battle Forge & Codex tab to read the full faction Army Rule and matching Detachments.'
            };
          }
        }
      }
    }

    return {
      id: tag.toUpperCase(),
      kind: kind === 'faction' ? 'faction' : 'core',
      title: tag,
      section: kind === 'faction' ? 'Faction Rule' : '11th Ed Core Rule',
      summary: `Official 11th Edition ${kind === 'faction' ? 'Faction' : 'Core'} unit ability.`,
      description: `Official 11th Edition Warhammer 40,000 ${kind === 'faction' ? 'Faction' : 'Core'} rule: ${tag}.`,
      beginnerTip: 'Check the 11th Edition Rules Glossary or Codex tab for full interaction details.'
    };
  }

  const ALL_KEYWORDS = [
    'INFANTRY', 'BATTLELINE', 'CHARACTER', 'EPIC HERO', 'MONSTER', 'VEHICLE',
    'WALKER', 'TITANIC', 'TOWERING', 'FLY', 'PSYKER', 'SWARM', 'BEAST',
    'TERMINATOR', 'GRAVIS', 'TACTICUS', 'DREADNOUGHT', 'BATTLESUIT',
    'IMPERIUM', 'CHAOS', 'ORKS', 'TYRANIDS', 'NECRONS', 'AELDARI', 'T\'AU EMPIRE', 'IMPERIAL KNIGHTS', 'ADEPTUS CUSTODES'
  ];

  return {
    RULES_VERSION,
    WEAPON_ABILITIES,
    CORE_UNIT_ABILITIES,
    FACTION_UNIT_ABILITIES,
    ANGRON_WRATHFUL_PRESENCE,
    DETACHMENT_RULE_REFERENCES,
    CORE_RULES_11TH,
    ALL_KEYWORDS,
    explainUnitRuleTag
  };
}));
