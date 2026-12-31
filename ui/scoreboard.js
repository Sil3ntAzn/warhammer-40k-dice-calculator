/**
 * Warhammer 40,000 — 11th Edition Live Game-Day Tabletop Scoreboard (v3.6.0)
 * Official Chapter Approved 2026–27 Mission Deck:
 *  - 45 Primary (max 15/rd) / 45 Secondary (max 15/rd, 20 max per Fixed card) / 10 Battle Ready = 100 VP
 *  - 5 Official Force Dispositions × 25 Asymmetric Primary Missions (auto-resolved from Player vs Opponent)
 *  - All 18 Official Chapter Approved 2026–27 Secondary Mission Cards (4 Fixed/Tactical + 14 Tactical-Only)
 *  - Official When-Drawn Redraw Rules (Rd 1 Defend Stronghold auto-redraw, Plunder/Cleanse swap, New Orders 1 CP)
 *  - 6 Official Deployments, 5-Round Phase Bar, Chess-Clock Timers, Battle-shock Tracker, 15-Step Undo & Match History
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.W40K_SCOREBOARD = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  const STORAGE_KEY = 'w40k_11th_scoreboard_v2';
  const LEGACY_STORAGE_KEY = 'w40k_11th_scoreboard_v1';
  const HISTORY_STORAGE_KEY = 'w40k_11th_match_history_v1';
  const TOURNAMENTS_STORAGE_KEY = 'w40k_11th_tournaments_v1';
  const MATCH_NOTE_DRAFT_STATUS = 'Unsaved changes. Save Notes to include these edits in Match History.';

  const TOURNAMENT_FORMATS = [
    { id: 'rtt3', label: '3-Round RTT', rounds: 3 },
    { id: 'gt5', label: '5-Round GT', rounds: 5 },
    { id: 'super6', label: '6-Round Super-Major', rounds: 6 }
  ];

  // Official 11th Edition Chapter Approved 2026–27 VP Caps (Determine Victor)
  const PRIMARY_CAP = 45;
  const SECONDARY_CAP = 45;
  const ROUND_VP_CAP = 15;
  const FIXED_CARD_CAP = 20;
  const PAINTED_BONUS = 10;
  const MAX_TOTAL_VP = 100;

  const PHASES = [
    { id: 'command', label: '1. Command', short: 'Cmd', tip: 'Gain +1 CP each, draw up to 2 Tactical Secondaries, test Battle-shock (<Half Strength · Insane Bravery 1 CP), score Primary (Rd 2+), New Orders (-1 CP).' },
    { id: 'movement', label: '2. Movement', short: 'Move', tip: 'Normal Move, Advance, Fall Back, and Reinforcements / Deep Strike (Rd 2+). End of Movement: Fire Overwatch 1 CP / Rapid Ingress 1 CP (Rd 2+).' },
    { id: 'shooting', label: '3. Shooting', short: 'Shoot', tip: 'Fire ranged weapons or start Objective Actions (Plunder / Cleanse). Explosives 1 CP (Active) / Smokescreen 1 CP (Opponent start of phase).' },
    { id: 'charge', label: '4. Charge', short: 'Charge', tip: 'Declare charges within 12", roll 2D6 (Crushing Impact 1 CP after Charge · Heroic Intervention 1 CP at end of Opponent Charge).' },
    { id: 'fight', label: '5. Fight', short: 'Fight', tip: 'Fights First (Chargers) then alternating combats (Counter-Offensive 2 CP · Epic Challenge 1 CP). Score End-of-Turn Secondaries.' }
  ];

  const DEPLOYMENTS = [
    { id: 'tipping-point', name: 'Tipping Point' },
    { id: 'sweeping-engagement', name: 'Sweeping Engagement' },
    { id: 'search-and-destroy', name: 'Search and Destroy' },
    { id: 'hammer-and-anvil', name: 'Hammer and Anvil' },
    { id: 'dawn-of-war', name: 'Dawn of War' },
    { id: 'crucible-of-battle', name: 'Crucible of Battle' }
  ];

  // All 6 Official 11th Edition Chapter Approved 2026–27 Twist Cards (Optional Casual / Club Rules)
  const TWIST_DECK = [
    { id: 'none', name: 'None (Standard)', summary: 'Standard matched play rules with no active Twist card.' },
    { id: 'nowhere-to-hide', name: 'Nowhere to Hide', summary: 'Terrain features do not have the Solid rule — models draw true line of sight through gaps in terrain.' },
    { id: 'mirrored-world', name: 'Mirrored World', mirrorsPrimary: true, summary: 'Both players share the SAME Primary Mission (agree on or roll D6: 1 Battlefield Dominance, 2 Meatgrinder, 3 Outmanoeuvre, 4 Gather Intel, 5 Sabotage, 6 Reroll).' },
    { id: 'scrambled-communications', name: 'Scrambled Communications', swapsPrimary: true, summary: 'Both players EXCHANGE their Primary Mission cards (auto-swapped below!).' },
    { id: 'martial-pride', name: 'Martial Pride', summary: 'BATTLELINE units can start an Action in a turn they Advanced, AND can still shoot in a turn they started an Action.' },
    { id: 'ruinscape', name: 'Ruinscape', summary: 'When a unit makes a Normal or Advance move, models in that unit gain the MOBILE keyword until that move ends.' },
    { id: 'night-fighting', name: 'Night Fighting', summary: 'Units are NOT visible to enemies unless within 18", and cannot be targeted by [INDIRECT FIRE] unless the attacker is within 18".' }
  ];

  // All 5 Official 11th Edition Force Dispositions & Exact 5x5 Pairing Matrix (Chapter Approved 2026–27)
  const FORCE_DISPOSITIONS = [
    {
      id: 'take-and-hold',
      name: 'Take and Hold',
      icon: '🏰',
      summary: 'Press forward and hold objective markers through Command Phases to dominate the warzone.',
      vs: {
        'take-and-hold': 'battlefield-dominance',
        'purge-the-foe': 'immovable-object',
        'disruption': 'determined-acquisition',
        'reconnaissance': 'purge-and-secure',
        'priority-assets': 'inescapable-dominion'
      }
    },
    {
      id: 'purge-the-foe',
      name: 'Purge the Foe',
      icon: '💀',
      summary: 'Demand bloodshed: score Primary VP by destroying enemy units and breaking their ranks.',
      vs: {
        'take-and-hold': 'unstoppable-force',
        'purge-the-foe': 'meatgrinder',
        'disruption': 'punishment',
        'reconnaissance': 'consecrate',
        'priority-assets': 'destroyers-wrath'
      }
    },
    {
      id: 'priority-assets',
      name: 'Priority Assets',
      icon: '📦',
      summary: 'Prioritise recovering, defending, or sabotaging strategic objectives and operation markers.',
      vs: {
        'take-and-hold': 'secure-asset',
        'purge-the-foe': 'vital-link',
        'disruption': 'extract-relic',
        'reconnaissance': 'vanguard-operation',
        'priority-assets': 'sabotage-primary'
      }
    },
    {
      id: 'disruption',
      name: 'Disruption',
      icon: '🕸️',
      summary: 'Sabotage the enemy battle plan with traps, decoys, and raids into opponent territory.',
      vs: {
        'take-and-hold': 'death-trap',
        'purge-the-foe': 'delaying-action',
        'disruption': 'outmanoeuvre',
        'reconnaissance': 'smoke-and-mirrors',
        'priority-assets': 'locate-and-deny'
      }
    },
    {
      id: 'reconnaissance',
      name: 'Reconnaissance',
      icon: '🔭',
      summary: 'Deploy forward recon units to probe table quarters, triangulate signals, and gather intel.',
      vs: {
        'take-and-hold': 'reconnaissance-sweep',
        'purge-the-foe': 'triangulation',
        'disruption': 'surveil-the-foe',
        'reconnaissance': 'gather-intel',
        'priority-assets': 'search-and-scour'
      }
    }
  ];

  // All 25 Official 11th Edition Chapter Approved 2026–27 Primary Missions (Max 45 VP total, 15 VP/round)
  const PRIMARY_MISSIONS = [
    // Take and Hold
    { id: 'battlefield-dominance', disposition: 'take-and-hold', name: 'Battlefield Dominance', summary: 'Rd 1–2 End of turn: 2 VP hold more objectives. Rd 2+ Cmd (Rd 5 end): 3 VP/obj held (+2 VP each non-home if you also control Home).' },
    { id: 'immovable-object', disposition: 'take-and-hold', name: 'Immovable Object', summary: 'Any Rd End of turn: 3 VP control a central objective. Rd 2–4 Cmd / Rd 5 End: 5 VP per non-home objective controlled.' },
    { id: 'determined-acquisition', disposition: 'take-and-hold', name: 'Determined Acquisition', summary: 'Any Rd End of turn: 2 VP flip a non-home objective. Rd 2+ Cmd (Rd 5 end): 3 VP/non-home obj (+3 VP each in enemy territory).' },
    { id: 'purge-and-secure', disposition: 'take-and-hold', name: 'Purge and Secure', summary: 'Any Rd End of turn: 3 VP kill enemy from an obj OR kill enemy on an obj. Rd 2+ Cmd (Rd 5 end): score per non-home obj controlled.' },
    { id: 'inescapable-dominion', disposition: 'take-and-hold', name: 'Inescapable Dominion', summary: 'Any Rd End: 4 VP hold 3+ obj. Rd 2+ Cmd (Rd 5 end): 5 VP hold 2+ obj, 4 VP hold more. End of battle: 5 VP enemy Home obj.' },
    // Purge the Foe
    { id: 'unstoppable-force', disposition: 'purge-the-foe', name: 'Unstoppable Force', summary: 'Any Rd End: 3 VP kill 1+ enemy unit. Rd 2+ Cmd (Rd 5 end): 4 VP/non-home obj. End of turn: 3 VP flip a non-home obj.' },
    { id: 'meatgrinder', disposition: 'purge-the-foe', name: 'Meatgrinder', summary: 'Any Rd End: 3 VP kill 1+ unit. Rd 2+ Cmd: 4 VP hold 1+ non-home obj. Rd 2+ End of turn: 5 VP kill more units than you lost last turn.' },
    { id: 'punishment', disposition: 'purge-the-foe', name: 'Punishment', summary: 'Start of turn: Condemn 1–3 enemy units on objs or that killed yours. End of turn: 5 VP if 1+ condemned enemy unit destroyed/removed.' },
    { id: 'consecrate', disposition: 'purge-the-foe', name: 'Consecrate', summary: 'Units that kill an enemy become Consecration units and place operation markers on non-home objectives at end of turn to score Primary VP.' },
    { id: 'destroyers-wrath', disposition: 'purge-the-foe', name: "Destroyer's Wrath", summary: 'Any Rd End: 3 VP kill 1+ unit. Rd 2+ Cmd (Rd 5 end): 4 VP hold 1+ non-home obj, 6 VP hold more. End: bonus for killing more.' },
    // Disruption
    { id: 'death-trap', disposition: 'disruption', name: 'Death Trap', summary: 'Any Rd End: 2 VP per terrain trapped (+3 VP if objective), 3 VP kill enemy starting in trapped terrain. Rd 2+ Cmd: hold objectives.' },
    { id: 'delaying-action', disposition: 'disruption', name: 'Delaying Action', summary: 'Any Rd End: 2 VP per enemy destroyed. Rd 2+ Cmd (Rd 5 end): 4 VP hold 1+ NML obj. End: 3 VP hold central + expansion objective.' },
    { id: 'outmanoeuvre', disposition: 'disruption', name: 'Outmanoeuvre', summary: 'Any Rd End: 10 VP control enemy Home obj! Rd 1 End: 4 VP/non-home obj. Rd 2–3 Cmd: 5 VP/non-home obj. Rd 4+ End: score/non-home obj.' },
    { id: 'smoke-and-mirrors', disposition: 'disruption', name: 'Smoke and Mirrors', summary: 'Any Rd End: 2 VP/decoyed obj (+2 VP in enemy territory). Rd 2+ Cmd: 4 VP hold 1+ non-home obj. End of battle: 10 VP if 4+ decoyed.' },
    { id: 'locate-and-deny', disposition: 'disruption', name: 'Locate and Deny', summary: 'Start: place 5 operation markers in terrain outside DZ. Any Rd End: 4 VP kill enemy on an objective + bonus when only 1 marker remains.' },
    // Reconnaissance
    { id: 'reconnaissance-sweep', disposition: 'reconnaissance', name: 'Reconnaissance Sweep', summary: 'Any Rd End: 3 VP for 3 quarters / 6 VP for 4 quarters (>6" center) + 1 VP per enemy unit destroyed. Rd 2+ Cmd: objective scoring.' },
    { id: 'triangulation', disposition: 'reconnaissance', name: 'Triangulation', summary: 'Rd 2+ Cmd: 4 VP hold 1+ non-home obj. Rd 2+ End: 3/6/10 VP for 1/2/3+ triangulated objectives. End of battle: 10 VP control 4+ obj.' },
    { id: 'surveil-the-foe', disposition: 'reconnaissance', name: 'Surveil the Foe', summary: 'Clear enemy op markers by moving onto objs. Any Rd End: 4 VP if 1+ enemy unit surveilled (not on a marked obj). Rd 2+ Cmd: hold objs.' },
    { id: 'gather-intel', disposition: 'reconnaissance', name: 'Gather Intel', summary: 'Rd 1 End: 6 VP control central obj. Rd 2+ Cmd: 4 VP hold 1+ non-home obj. Rd 2+ End: 7 VP per unit completing Extract Intelligence.' },
    { id: 'search-and-scour', disposition: 'reconnaissance', name: 'Search and Scour', summary: 'Any Rd End: 3 VP central obj, 2 VP kill enemy in terrain. Rd 2+ Cmd: 4 VP/non-home obj. End of battle: 5 VP no enemies in territory.' },
    // Priority Assets
    { id: 'secure-asset', disposition: 'priority-assets', name: 'Secure Asset', summary: 'Any Rd End: 4 VP secure asset, 2 VP kill enemy on central obj. Rd 2+ Cmd (Rd 5 end): 4 VP hold 1+ non-home obj, 4 VP hold 3+ obj.' },
    { id: 'vital-link', disposition: 'priority-assets', name: 'Vital Link', summary: 'Any Rd End: 2 VP central obj (+1 VP per op marker on it). Rd 2+ Cmd (Rd 5 end): 4 VP hold 1+ non-home obj (+4 VP if central).' },
    { id: 'extract-relic', disposition: 'priority-assets', name: 'Extract Relic', summary: 'Any Rd End: 4 VP sensor sweep, 3 VP kill enemy on obj, 4 VP clear last enemy op marker terrain. Rd 2+ Cmd: hold objectives.' },
    { id: 'vanguard-operation', disposition: 'priority-assets', name: 'Vanguard Operation', summary: 'Any Rd End: 4 VP vanguard operation, 2 VP kill 1+ unit. Rd 2+ Cmd: 4 VP hold 1+ non-home obj. End of battle: 10 VP enemy Home obj.' },
    { id: 'sabotage-primary', disposition: 'priority-assets', name: 'Sabotage', summary: 'Any Rd End: 3 VP per unit committing Sabotage (+2 VP if on obj in enemy territory). Rd 2+ Cmd: 4 VP hold 1+ non-home objective.' }
  ];

  const MIRRORED_PRIMARY_IDS = [
    'battlefield-dominance',
    'meatgrinder',
    'outmanoeuvre',
    'gather-intel',
    'sabotage-primary'
  ];

  // ALL 18 Official Warhammer 40,000 11th Edition Chapter Approved 2026–27 Secondary Mission Cards
  // Strictly 4 Fixed-Eligible cards + 14 Tactical-Only cards!
  const SECONDARY_DECK = [
    // --- 4 DUAL-MODE CARDS (FIXED OR TACTICAL) ---
    {
      id: 'assassination',
      name: 'Assassination',
      fixedOk: true,
      vpLow: 3,
      vpHigh: 5,
      fixedOpts: [
        { vp: 3, label: '+3 VP (Char <4W)' },
        { vp: 4, label: '+4 VP (Char 4+W)' }
      ],
      tacticalOpts: [
        { vp: 5, label: '+5 VP' }
      ],
      timing: 'End of a turn',
      whenDrawn: '',
      hint: 'Fixed: 3 VP per enemy CHARACTER model destroyed (+1 VP if W 4+ = 4 VP, max 20 VP/card). Tactical: 5 VP if 1+ CHARACTER destroyed this turn (or all enemy CHARACTERs destroyed).'
    },
    {
      id: 'bring-it-down',
      name: 'Bring It Down',
      fixedOk: true,
      vpLow: 4,
      vpHigh: 5,
      fixedOpts: [
        { vp: 4, label: '+4 VP (W 10+)' }
      ],
      tacticalOpts: [
        { vp: 5, label: '+5 VP' }
      ],
      timing: 'End of a turn',
      whenDrawn: 'If no enemy models with W 10+ are on the battlefield, you may discard & draw a new card.',
      redrawable: true,
      hint: 'Destroy enemy models with Wounds 10+: 4 VP Fixed / 5 VP Tactical (up to 5 VP/turn; 20 VP max Fixed card).'
    },
    {
      id: 'a-grievous-blow',
      name: 'A Grievous Blow',
      fixedOk: true,
      vpLow: 4,
      vpHigh: 5,
      fixedOpts: [
        { vp: 4, label: '+4 VP (13+ models)' }
      ],
      tacticalOpts: [
        { vp: 5, label: '+5 VP' }
      ],
      timing: 'End of a turn',
      whenDrawn: 'If no enemy units with Starting Strength 13+ are on the battlefield, you may discard & draw a new card.',
      redrawable: true,
      hint: 'Destroy an enemy unit with Starting Strength 13+ models: 4 VP Fixed / 5 VP Tactical (up to 5 VP/turn; 20 VP max Fixed card).'
    },
    {
      id: 'engage-on-all-fronts',
      name: 'Engage on All Fronts',
      fixedOk: true,
      vpLow: 2,
      vpHigh: 5,
      fixedOpts: [
        { vp: 2, label: '+2 VP (3 Qtrs)' },
        { vp: 4, label: '+4 VP (4 Qtrs)' }
      ],
      tacticalOpts: [
        { vp: 3, label: '+3 VP (3 Qtrs)' },
        { vp: 5, label: '+5 VP (4 Qtrs)' }
      ],
      timing: 'End of your turn',
      whenDrawn: '',
      hint: 'Friendly units (excl. AIRCRAFT & Battle-shocked) wholly in 3 or 4 table quarters (>6" from center): Fixed 2/4 VP · Tactical 3/5 VP.'
    },

    // --- 14 TACTICAL-ONLY CARDS ---
    {
      id: 'no-prisoners',
      name: 'No Prisoners',
      fixedOk: false,
      vpLow: 2,
      vpHigh: 5,
      tacticalOpts: [
        { vp: 2, label: '+2 VP (1 kill)' },
        { vp: 4, label: '+4 VP (2 kills)' },
        { vp: 5, label: '+5 VP (3+ kills)' }
      ],
      timing: 'End of a turn',
      whenDrawn: '',
      hint: '2 VP for each enemy unit destroyed this turn (up to 5 VP max).'
    },
    {
      id: 'overwhelming-force',
      name: 'Overwhelming Force',
      fixedOk: false,
      vpLow: 3,
      vpHigh: 5,
      tacticalOpts: [
        { vp: 3, label: '+3 VP (1 unit)' },
        { vp: 5, label: '+5 VP (2+ units)' }
      ],
      timing: 'End of a turn',
      whenDrawn: '',
      hint: '3 VP for each enemy unit destroyed that started the turn within range of 1+ objectives (up to 5 VP max).'
    },
    {
      id: 'plunder',
      name: 'Plunder',
      fixedOk: false,
      vpLow: 5,
      vpHigh: 5,
      tacticalOpts: [
        { vp: 5, label: '+5 VP' }
      ],
      timing: 'Shooting Action → End of your turn',
      whenDrawn: 'If Cleanse is active, you may draw a new card and shuffle Plunder back into your deck.',
      conflictCardId: 'cleanse',
      hint: 'Objective Action (Shooting, once/turn, completes immediately): 1 unit inside a terrain area outside your territory → 5 VP at end of turn.'
    },
    {
      id: 'display-of-might',
      name: 'Display of Might',
      fixedOk: false,
      vpLow: 2,
      vpHigh: 5,
      tacticalOpts: [
        { vp: 2, label: '+2 VP (Your Turn)' },
        { vp: 5, label: '+5 VP (Opp Turn)' }
      ],
      timing: 'End of your OR opponent\'s turn',
      whenDrawn: '',
      hint: 'Have more friendly units than enemy units (excl. AIRCRAFT & Battle-shocked) wholly in No Man\'s Land: 2 VP end of your turn OR 5 VP end of opponent\'s turn!'
    },
    {
      id: 'outflank',
      name: 'Outflank',
      fixedOk: false,
      vpLow: 3,
      vpHigh: 5,
      tacticalOpts: [
        { vp: 3, label: '+3 VP (1 Edge)' },
        { vp: 5, label: '+5 VP (Opposite)' }
      ],
      timing: 'End of your turn',
      whenDrawn: '',
      hint: '3 VP: 1+ unit within 6" of an edge outside your territory. 5 VP: 2+ units within 6" of opposite (parallel) edges (1+ outside territory). Excl. AIRCRAFT/Battle-shocked.'
    },
    {
      id: 'beacon',
      name: 'Beacon',
      fixedOk: false,
      vpLow: 3,
      vpHigh: 5,
      tacticalOpts: [
        { vp: 3, label: '+3 VP (Out of DZ)' },
        { vp: 5, label: '+5 VP (Out of Terr.)' }
      ],
      timing: 'End of opponent\'s turn (or Rd 5)',
      whenDrawn: 'Pick 1 friendly unit on the battlefield (or embarked in a TRANSPORT) to be your Beacon unit.',
      hint: 'End of opponent\'s turn (or Rd 5): Beacon unit alive on battlefield outside your Deployment Zone (3 VP) OR outside your Territory (5 VP).'
    },
    {
      id: 'cleanse',
      name: 'Cleanse',
      fixedOk: false,
      vpLow: 2,
      vpHigh: 5,
      tacticalOpts: [
        { vp: 2, label: '+2 VP (1 Obj)' },
        { vp: 5, label: '+5 VP (2+ Obj)' }
      ],
      timing: 'Shooting Action → End of your turn',
      whenDrawn: 'If Plunder is active, you may draw a new card and shuffle Cleanse back into your deck.',
      conflictCardId: 'plunder',
      hint: 'Objective Action (Shooting, unlimited units on different non-home objectives, completes end of turn if controlled): 2 VP (1 obj) or 5 VP (2+ obj).'
    },
    {
      id: 'defend-stronghold',
      name: 'Defend Stronghold',
      fixedOk: false,
      vpLow: 3,
      vpHigh: 5,
      tacticalOpts: [
        { vp: 3, label: '+3 VP (Home)' },
        { vp: 5, label: '+5 VP (Home + Clear DZ)' }
      ],
      timing: 'Rd 2+ · End of opponent\'s turn (or Rd 5)',
      whenDrawn: 'Round 1: MUST draw a new card and shuffle Defend Stronghold back into your deck (auto-handled in Rd 1!).',
      rd1AutoRedraw: true,
      hint: 'Rd 2+, end of opponent\'s turn (or Rd 5): 3 VP if you control your home objective + 2 VP cumulative (5 VP) if no enemy units are in your DZ.'
    },
    {
      id: 'secure-no-mans-land',
      name: "Secure No Man's Land",
      fixedOk: false,
      vpLow: 5,
      vpHigh: 5,
      tacticalOpts: [
        { vp: 5, label: '+5 VP' }
      ],
      timing: 'End of your turn',
      whenDrawn: '',
      hint: 'Control two or more objectives within No Man\'s Land (excluding your home objective) at end of your turn → 5 VP.'
    },
    {
      id: 'forward-position',
      name: 'Forward Position',
      fixedOk: false,
      vpLow: 5,
      vpHigh: 5,
      tacticalOpts: [
        { vp: 5, label: '+5 VP' }
      ],
      timing: 'End of your turn',
      whenDrawn: 'Round 1: You may draw a new card and shuffle Forward Position back into your deck.',
      rd1OptionalRedraw: true,
      hint: 'Control your opponent\'s home objective and/or each expansion objective at end of your turn → 5 VP.'
    },
    {
      id: 'centre-ground',
      name: 'Centre Ground',
      fixedOk: false,
      vpLow: 3,
      vpHigh: 5,
      tacticalOpts: [
        { vp: 3, label: '+3 VP (No Enemy 3")' },
        { vp: 5, label: '+5 VP (No Enemy 6")' }
      ],
      timing: 'End of your turn',
      whenDrawn: '',
      hint: 'Friendly unit (excl. AIRCRAFT/Battle-shocked) within 3" of battlefield center: 3 VP if no enemies within 3", OR 5 VP if no enemies within 6".'
    },
    {
      id: 'a-tempting-target',
      name: 'A Tempting Target',
      fixedOk: false,
      vpLow: 5,
      vpHigh: 5,
      tacticalOpts: [
        { vp: 5, label: '+5 VP' }
      ],
      timing: 'End of your turn',
      whenDrawn: 'Your opponent selects 1 objective (excl. home objectives) in No Man\'s Land as your Tempting Target.',
      hint: 'Control your Tempting Target objective at the end of your turn → 5 VP.'
    },
    {
      id: 'behind-enemy-lines',
      name: 'Behind Enemy Lines',
      fixedOk: false,
      vpLow: 3,
      vpHigh: 5,
      tacticalOpts: [
        { vp: 3, label: '+3 VP (1 Unit)' },
        { vp: 5, label: '+5 VP (2+ Units)' }
      ],
      timing: 'End of your turn',
      whenDrawn: 'Round 1: You may draw a new card and shuffle Behind Enemy Lines back into your deck.',
      rd1OptionalRedraw: true,
      hint: '3 VP for each friendly unit (excl. AIRCRAFT & Battle-shocked) wholly within your opponent\'s Deployment Zone (up to 5 VP max).'
    },
    {
      id: 'burden-of-trust',
      name: 'Burden of Trust',
      fixedOk: false,
      vpLow: 2,
      vpHigh: 5,
      tacticalOpts: [
        { vp: 2, label: '+2 VP (1 Obj)' },
        { vp: 4, label: '+4 VP (2 Obj)' },
        { vp: 5, label: '+5 VP (3+ Obj)' }
      ],
      timing: 'End of opponent\'s turn (or Rd 5)',
      whenDrawn: 'Start of turn / When drawn: pick friendly units on the battlefield to guard objectives they are within range of.',
      hint: '2 VP for each objective still guarded (controlled & unit in range) at end of opponent\'s turn or Rd 5 (up to 5 VP max).'
    }
  ];

  const QUICK_STRATS = [
    {
      id: 'core-command-reroll',
      name: 'Command Re-roll',
      cp: 1,
      icon: '🎲',
      turn: "Either player's turn",
      phase: 'Any phase',
      when: 'Any phase, just after you make an Advance, Charge, Damage, Hazard, Hit, Save, Wound, or variable Attacks roll for a friendly unit or model.',
      target: 'That friendly unit or model.',
      effect: 'Re-roll that roll. If rolling multiple dice together, re-roll one of those dice (excluding Charge rolls, which you must re-roll in full).',
      restrictions: ''
    },
    {
      id: 'core-fire-overwatch',
      name: 'Fire Overwatch',
      cp: 1,
      icon: '🔥',
      turn: "Opponent's turn",
      phase: 'Movement phase',
      when: "End of your opponent's Movement phase.",
      target: 'One friendly unengaged unit (excluding TITANIC units).',
      effect: 'Your unit shoots using Snap Shooting (hits only on unmodified 6+; [TORRENT] weapons still auto-hit).',
      restrictions: ''
    },
    {
      id: 'core-explosives',
      name: 'Explosives',
      cp: 1,
      icon: '💣',
      turn: 'Your turn',
      phase: 'Shooting phase',
      when: 'Your Shooting phase.',
      target: 'One friendly unengaged EXPLOSIVES/GRENADES unit that is eligible to shoot and did not make an Advance move this turn.',
      effect: 'Select one EXPLOSIVES/GRENADES model in your unit and one unengaged visible enemy unit within 8". Roll 6D6: each 4+ inflicts 1 Mortal Wound.',
      restrictions: ''
    },
    {
      id: 'core-crushing-impact',
      name: 'Crushing Impact',
      cp: 1,
      icon: '🚜',
      turn: 'Your turn',
      phase: 'Charge phase',
      when: 'Your Charge phase, just after a friendly MONSTER/VEHICLE unit ends a Charge move.',
      target: 'That MONSTER/VEHICLE unit.',
      effect: 'Pick one engaged enemy unit and one engaged model in your unit. Roll D6 equal to its Toughness (T): each 5+ inflicts 1 Mortal Wound on the enemy (max 6); each 1 deals 1 Mortal Wound to your unit.',
      restrictions: ''
    },
    {
      id: 'core-insane-bravery',
      name: 'Insane Bravery',
      cp: 1,
      icon: '🛡️',
      turn: 'Your turn',
      phase: 'Command phase',
      when: 'Battle-shock step of your Command phase, just before you make a Battle-shock roll for a friendly unit.',
      target: 'That friendly unit.',
      effect: 'That Battle-shock roll is automatically successful.',
      restrictions: 'You cannot use this stratagem more than once per battle.'
    },
    {
      id: 'core-smokescreen',
      name: 'Smokescreen',
      cp: 1,
      icon: '💨',
      turn: "Opponent's turn",
      phase: 'Shooting phase',
      when: "Start of your opponent's Shooting phase.",
      target: 'One friendly SMOKE unit.',
      effect: 'Until the end of the phase, attacks targeting your SMOKE unit — or any friendly unit not fully visible through it — grant the target the Benefit of Cover (worsens enemy BS by 1 in 11th Ed).',
      restrictions: ''
    },
    {
      id: 'core-counter-offensive',
      name: 'Counter-Offensive',
      cp: 2,
      icon: '⚔️',
      turn: "Opponent's turn",
      phase: 'Fight phase',
      when: "Fight step of your opponent's Fight phase, just after an enemy unit has resolved its attacks.",
      target: 'One friendly unit that is eligible to fight.',
      effect: 'Until the end of the phase, your unit gains the Fights First ability and must be the next unit you select to fight.',
      restrictions: ''
    },
    {
      id: 'core-epic-challenge',
      name: 'Epic Challenge',
      cp: 1,
      icon: '🏆',
      turn: "Either player's turn",
      phase: 'Fight phase',
      when: 'Fight phase, just after a friendly CHARACTER unit is selected to fight.',
      target: 'That CHARACTER unit.',
      effect: "Select one CHARACTER model in your unit. Until the end of the phase, that model's melee weapons gain the [PRECISION] ability.",
      restrictions: ''
    },
    {
      id: 'core-heroic-intervention',
      name: 'Heroic Intervention',
      cp: 1,
      icon: '⚡',
      turn: "Opponent's turn",
      phase: 'Charge phase',
      when: "End of your opponent's Charge phase.",
      target: 'One friendly unengaged unit within 12" of one or more enemy units (VEHICLE units only if CHARACTER/WALKER).',
      effect: 'Resolve a charge with your unit. Choose a mode before rolling: Leap to Defend (1 CP — target enemies that charged this phase) or Into the Fray (+1 CP — cap charge roll at 6", target any enemy within 6").',
      restrictions: ''
    },
    {
      id: 'core-rapid-ingress',
      name: 'Rapid Ingress',
      cp: 1,
      icon: '🪂',
      turn: "Opponent's turn",
      phase: 'Movement phase',
      when: "End of your opponent's Movement phase.",
      target: 'One friendly unit in Strategic Reserves (excluding AIRCRAFT).',
      effect: 'Your unit makes an Ingress move onto the battlefield following Reserves setup rules.',
      restrictions: 'You cannot use this stratagem during the first battle round.'
    }
  ];

  function stratTurnClass(turnStr) {
    const t = String(turnStr || '').toLowerCase();
    if (t.includes('either')) return 'turn-either';
    if (t.includes('opponent')) return 'turn-opponent';
    if (t.includes('your')) return 'turn-yours';
    return 'turn-either';
  }

  function formatStratProse(txt) {
    const clean = String(txt || '').trim();
    if (!clean) return '';
    return esc(clean).replace(/\n{2,}/g, '<br/>').replace(/\n/g, '<br/>');
  }

  function stratPlainTooltip(st) {
    if (!st) return '';
    const bits = [];
    const meta = [st.turn, st.phase].filter(Boolean).join(' · ');
    if (meta) bits.push(`${st.name} (${st.cp} CP · ${meta})`);
    else bits.push(`${st.name} (${st.cp} CP)`);
    if (st.when) bits.push(`WHEN: ${String(st.when).replace(/\s+/g, ' ').trim()}`);
    if (st.target) bits.push(`TARGET: ${String(st.target).replace(/\s+/g, ' ').trim()}`);
    if (st.effect) bits.push(`EFFECT: ${String(st.effect).replace(/\s+/g, ' ').trim()}`);
    else if (st.description) bits.push(String(st.description).replace(/\s+/g, ' ').trim());
    if (st.restrictions) bits.push(`RESTRICTIONS: ${String(st.restrictions).replace(/\s+/g, ' ').trim()}`);
    return bits.join('\n');
  }

  /**
   * Determine if a Core or Detachment Stratagem is legally usable right now
   * for a given player in the current Battle Round, Turn, and Phase.
   */
  function isStratUsableInPhase(st, phaseId, isActivePlayerTurn, round) {
    if (!st) return false;
    const rd = Math.max(1, Number(round) || 1);
    const restr = String(st.restrictions || '').toLowerCase();
    if (rd === 1 && (restr.includes('first battle round') || String(st.id || '') === 'core-rapid-ingress')) {
      return false;
    }
    // 1. Check Phase eligibility first (handles single or multi-phase strings like "Shooting or Fight phase")
    const turn = String(st.turn || '').toLowerCase();
    const phase = String(st.phase || '').toLowerCase();
    const when = String(st.when || '').toLowerCase();
    const pid = String(phaseId || 'command').toLowerCase();
    let phaseOk = false;
    if (!phase || phase.includes('any')) phaseOk = true;
    else if (phase.includes(pid)) phaseOk = true;
    else if (pid === 'command' && when.includes('command phase')) phaseOk = true;
    else if (pid === 'movement' && when.includes('movement phase')) phaseOk = true;
    else if (pid === 'shooting' && when.includes('shooting phase')) phaseOk = true;
    else if (pid === 'charge' && when.includes('charge phase')) phaseOk = true;
    else if (pid === 'fight' && when.includes('fight phase')) phaseOk = true;
    if (!phaseOk) return false;

    // 2. Check explicit verbatim WHEN turn binding for this phase first (catches split-turn stratagems like
    //    Armour of Contempt AND source metadata typos like Dispersed Formation saying "Your Shooting phase").
    if (when) {
      const oppRe = new RegExp(`opponent['’]?s\\s+${pid}\\s+phase`);
      const yourRe = new RegExp(`(?<!opponent['’]?s\\s+)your\\s+${pid}\\s+phase`);
      const anyPhaseRe = new RegExp(`(either\\s+player['’]?s|any)\\s+${pid}\\s+phase`);
      const oppSpecific = oppRe.test(when);
      const yourSpecific = yourRe.test(when);
      if (!anyPhaseRe.test(when)) {
        if (oppSpecific && !yourSpecific) return !isActivePlayerTurn;
        if (yourSpecific && !oppSpecific) return Boolean(isActivePlayerTurn);
      }
    }

    // 3. Fallback to standard Turn metadata (Your turn / Opponent's turn / Either player's turn)
    if (turn.includes('either') || turn.includes('any')) return true;
    if (turn.includes('opponent')) return !isActivePlayerTurn;
    if (turn.includes('your')) return Boolean(isActivePlayerTurn);
    return true;
  }

  /**
   * Build list of phase-specific tabletop reminders & active Secondary Mission actions
   * usable by a player in the current Round / Turn / Phase.
   */
  function getPhaseActionsForPlayer(player, phaseId, isActivePlayerTurn, round, primaryMission) {
    const out = [];
    const pid = String(phaseId || 'command').toLowerCase();
    const rd = Math.max(1, Number(round) || 1);
    const cards = (player && Array.isArray(player.activeSecondaries) ? player.activeSecondaries : [])
      .map((id) => SECONDARY_DECK.find((c) => c.id === id))
      .filter(Boolean);

    if (pid === 'command') {
      if (isActivePlayerTurn) {
        out.push({ icon: '⚡', label: 'Gain +1 CP (both players) & test Battle-shock (< Half Strength)' });
        if (rd >= 2 && primaryMission) {
          out.push({ icon: '🏆', label: `Score Primary: ${primaryMission.name} (Rd ${rd} Command)` });
        }
        if (player && player.secondaryMode !== 'fixed' && !player.newOrdersUsed && cards.length > 0) {
          out.push({ icon: '🔄', label: 'New Orders (−1 CP, 1×/battle) available at end of Command phase' });
        }
      } else {
        out.push({ icon: '⚡', label: 'Gain +1 CP at start of Command phase' });
      }
    } else if (pid === 'movement') {
      if (isActivePlayerTurn) {
        out.push({ icon: '🏃', label: rd >= 2 ? 'Move / Advance / Fall Back / Arrive from Reserves (Rd 2+)' : 'Move / Advance / Fall Back (no Strategic Reserves Rd 1)' });
      } else {
        out.push({ icon: '👁️', label: rd >= 2 ? 'Watch enemy moves for Fire Overwatch & Rapid Ingress' : 'Watch enemy moves for Fire Overwatch (end of Movement)' });
      }
    } else if (pid === 'shooting') {
      if (isActivePlayerTurn) {
        out.push({ icon: '🎯', label: 'Select eligible units to Shoot or start Shooting Actions' });
      } else {
        out.push({ icon: '🛡️', label: 'Resolve Armor / Invuln / FNP saves & start-of-phase Smokescreen' });
      }
    } else if (pid === 'charge') {
      if (isActivePlayerTurn) {
        out.push({ icon: '⚡', label: 'Declare Charges (2D6 within 12") & Pile-in setup' });
      } else {
        out.push({ icon: '⚔️', label: 'Prepare Heroic Intervention at end of opponent Charge phase' });
      }
    } else if (pid === 'fight') {
      out.push({ icon: '⚔️', label: isActivePlayerTurn ? 'Fights First (opponent picks 1st), then Alternating Fight + End-of-Turn VP' : 'Fights First (you pick 1st!), Counter-Offensive (2 CP) & End-of-Turn VP' });
    }

    // Surface any currently held Secondary Mission cards that act or score in this phase (strict Turn & Round accuracy!)
    for (const c of cards) {
      const timing = String(c.timing || '').toLowerCase();
      if (timing.includes('rd 2+') && rd < 2) continue;
      if (pid === 'shooting' && isActivePlayerTurn && timing.includes('shooting action')) {
        out.push({ icon: '🃏', label: `${c.name}: Shooting Action available now!` });
      } else if (pid === 'fight') {
        const bothTurns = timing.includes('end of a turn') || timing.includes("your or opponent") || timing.includes('either');
        const yourTurnOnly = !bothTurns && timing.includes('end of your turn');
        const oppTurn = !bothTurns && timing.includes("end of opponent");
        const rd5Bonus = oppTurn && rd === 5 && timing.includes('rd 5');
        if (bothTurns || (yourTurnOnly && isActivePlayerTurn) || (oppTurn && !isActivePlayerTurn) || rd5Bonus) {
          out.push({ icon: '🃏', label: `${c.name}: Score at End of Turn (${c.timing})` });
        }
      } else if (pid === 'command' && timing.includes('command')) {
        out.push({ icon: '🃏', label: `${c.name}: ${c.timing}` });
      }
    }
    return out;
  }

  // Official Tournament Chess-Clock Presets (0 = Count Up Casual, >0 = Seconds per Player Countdown!)
  const CLOCK_PRESETS = [
    { id: 'countup', sec: 0, label: '⏱ Count Up (Casual)' },
    { id: 'gt-90', sec: 5400, label: '⏰ 1h 30m / Player (3h GT)' },
    { id: 'rtt-75', sec: 4500, label: '⏰ 1h 15m / Player (2.5h RTT)' },
    { id: 'fast-60', sec: 3600, label: '⏰ 1h 00m / Player (Incursion)' }
  ];

  function getPlayerClockDisplay(player, clockBudgetSec) {
    const elapsed = Math.max(0, Math.floor(Number(player && player.elapsedSec) || 0));
    const budget = Math.max(0, Math.floor(Number(clockBudgetSec) || 0));
    if (budget <= 0) {
      return { isCountdown: false, remainingSec: null, text: formatClock(elapsed), status: 'normal' };
    }
    const rem = Math.max(0, budget - elapsed);
    const status = rem === 0 ? 'expired' : (rem <= 300 ? 'warn5' : (rem <= 900 ? 'warn15' : 'normal'));
    return {
      isCountdown: true,
      remainingSec: rem,
      text: rem === 0 ? '00:00 TIME UP' : formatClock(rem),
      status
    };
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normalizeDispositionId(val) {
    const raw = String(val || '').toLowerCase().trim();
    if (!raw) return 'take-and-hold';
    // Battle Forge detachments can list comma-separated dispositions like "Priority Assets, Take and Hold" — match first valid one
    const firstPart = raw.split(',')[0].trim();
    const byId = FORCE_DISPOSITIONS.find((d) => d.id === firstPart || d.name.toLowerCase() === firstPart);
    if (byId) return byId.id;
    const partial = FORCE_DISPOSITIONS.find((d) => raw.includes(d.name.toLowerCase()) || raw.includes(d.id));
    return partial ? partial.id : 'take-and-hold';
  }

  function resolvePrimaryMission(myDispId, oppDispId) {
    const myD = FORCE_DISPOSITIONS.find((d) => d.id === normalizeDispositionId(myDispId)) || FORCE_DISPOSITIONS[0];
    const oppId = normalizeDispositionId(oppDispId);
    const primId = (myD.vs && myD.vs[oppId]) || 'battlefield-dominance';
    return PRIMARY_MISSIONS.find((m) => m.id === primId) || PRIMARY_MISSIONS[0];
  }

  function createPlayerState(name, faction, detachment, dispositionId) {
    return {
      name: name || 'Player',
      faction: faction || 'Space Marines',
      detachment: detachment || 'Gladius Task Force',
      forceDisposition: normalizeDispositionId(dispositionId || 'take-and-hold'),
      cp: 1,
      painted: true,
      secondaryMode: 'tactical', // 'tactical' | 'fixed'
      activeSecondaries: [], // array of SECONDARY_DECK ids (max 2)
      usedSecondaries: [], // already drawn/scored tactical card ids
      fixedCardVp: {}, // { [cardId]: totalVpScored } (official 11th Ed 20 VP max per Fixed card)
      newOrdersUsed: false, // Once per battle: 1 CP at end of Command Phase to swap 1 Tactical card
      rounds: [
        { primary: 0, secondary: 0 },
        { primary: 0, secondary: 0 },
        { primary: 0, secondary: 0 },
        { primary: 0, secondary: 0 },
        { primary: 0, secondary: 0 }
      ],
      battleShockedUnits: [],
      unitReminders: [],
      elapsedSec: 0
    };
  }

  const VALID_SEC_IDS = new Set(SECONDARY_DECK.map((c) => c.id));
  const FIXED_SEC_IDS = new Set(SECONDARY_DECK.filter((c) => c.fixedOk).map((c) => c.id));

  function normalizePlayer(p, idx) {
    const def = createPlayerState(
      `Player ${idx + 1}`,
      idx === 0 ? 'Space Marines' : 'Orks',
      idx === 0 ? 'Gladius Task Force' : 'War Horde',
      idx === 0 ? 'take-and-hold' : 'purge-the-foe'
    );
    const merged = { ...def, ...(p || {}) };
    merged.forceDisposition = normalizeDispositionId(merged.forceDisposition);
    if (merged.secondaryMode !== 'fixed') merged.secondaryMode = 'tactical';
    if (!Array.isArray(merged.activeSecondaries)) merged.activeSecondaries = [];
    // Filter out any legacy retired 10th-Ed card IDs and enforce strict 11th-Ed 4-card Fixed legality
    merged.activeSecondaries = merged.activeSecondaries.filter((id) =>
      VALID_SEC_IDS.has(id) && (merged.secondaryMode !== 'fixed' || FIXED_SEC_IDS.has(id))
    ).slice(0, 2);
    if (!Array.isArray(merged.usedSecondaries)) merged.usedSecondaries = [];
    merged.usedSecondaries = merged.usedSecondaries.filter((id) => VALID_SEC_IDS.has(id));
    if (!merged.fixedCardVp || typeof merged.fixedCardVp !== 'object') merged.fixedCardVp = {};
    merged.newOrdersUsed = Boolean(merged.newOrdersUsed);
    if (!Array.isArray(merged.battleShockedUnits)) merged.battleShockedUnits = [];
    if (!Array.isArray(merged.unitReminders)) merged.unitReminders = [];
    merged.unitReminders = merged.unitReminders.filter((r) => r && r.id && r.title).slice(0, 40).map((r) => ({
      id: String(r.id),
      unit: String(r.unit || 'Army'),
      title: String(r.title),
      phases: Array.isArray(r.phases) && r.phases.length ? r.phases : ['any'],
      turn: r.turn === 'opp' || r.turn === 'either' ? r.turn : 'your',
      cadence: r.cadence === 'battle' ? 'battle' : 'turn',
      text: String(r.text || ''),
      used: Boolean(r.used)
    }));
    if (!Array.isArray(merged.rounds) || merged.rounds.length !== 5) merged.rounds = def.rounds;
    return merged;
  }

  function createDefaultGameState() {
    return {
      round: 1,
      phaseIdx: 0,
      activePlayer: 0,
      clockBudgetSec: 0, // 0 = Count Up, 5400 = 1h30m GT Countdown, 4500 = 1h15m RTT, 3600 = 1h00m
      deploymentId: 'tipping-point',
      twistId: 'none',
      mirroredPrimaryId: 'battlefield-dominance',
      primaryMissionId: 'immovable-object', // P1 Take and Hold vs P2 Purge the Foe
      missionName: 'Chapter Approved 2026–27 · 2,000 pts',
      players: [
        createPlayerState('Player 1 (Attacker)', 'Space Marines', 'Gladius Task Force', 'take-and-hold'),
        createPlayerState('Player 2 (Defender)', 'Orks', 'War Horde', 'purge-the-foe')
      ],
      log: []
    };
  }

  function applyArmyToMatchPlayer(player, army, disposition) {
    player.name = army.name || player.name;
    player.faction = army.faction || player.faction;
    player.detachment = army.detachment || '';
    player.detachmentStratagems = army.detachmentStratagems || [];
    player.unitReminders = army.unitReminders || [];
    if (typeof army.allBattleReady === 'boolean') player.painted = army.allBattleReady;
    if (disposition || army.forceDisposition) {
      player.forceDisposition = normalizeDispositionId(disposition || army.forceDisposition);
    }
  }

  function snapshotMatchArmy(army) {
    return {
      id: army.id,
      name: army.name,
      faction: army.faction,
      detachment: army.detachment,
      units: army.configuredUnits.map((unit) => ({
        entryId: unit.entryId,
        unitId: unit.unitId,
        name: unit.name,
        models: unit.models,
        pts: unit.pts,
        attachedToEntryId: unit.attachedToEntryId,
        wargearChoices: unit.wargearChoices,
        enhancementId: unit.enhancements?.[0]?.id,
        weapons: (unit.weapons || []).filter((weapon) => weapon.active !== false && weapon.count !== 0)
          .map((weapon) => weapon.name)
      }))
    };
  }

  function normalizeMatchNotes(notes) {
    return Array.from({ length: 5 }, (_, index) =>
      String(Array.isArray(notes) ? notes[index] ?? '' : '').trim().slice(0, 500)
    );
  }

  function getRecordedPrimaryMission(match) {
    const label = String(match.mission || '');
    return match.primaryMission || PRIMARY_MISSIONS.find((mission) =>
      label === mission.name || label.startsWith(`${mission.name} (`)
    )?.name || label;
  }

  function computePlayerScore(player) {
    const rounds = Array.isArray(player && player.rounds) ? player.rounds : [];
    const rawPrimary = rounds.reduce((s, r) => s + Math.min(ROUND_VP_CAP, Math.max(0, Number(r && r.primary) || 0)), 0);
    const rawSecondary = rounds.reduce((s, r) => s + Math.min(ROUND_VP_CAP, Math.max(0, Number(r && r.secondary) || 0)), 0);
    const primary = Math.min(PRIMARY_CAP, rawPrimary);
    const secondary = Math.min(SECONDARY_CAP, rawSecondary);
    const painted = player && player.painted ? PAINTED_BONUS : 0;
    const total = Math.min(MAX_TOTAL_VP, primary + secondary + painted);
    return { rawPrimary, rawSecondary, primary, secondary, painted, total };
  }

  // v7.0.0 Live Game-Day Tabletop Unit Wounds, Half-Strength & Battle-Shock Tracker
  function buildGameDayUnitsFromArmy(configuredUnits) {
    const raw = Array.isArray(configuredUnits) ? configuredUnits : [];
    return raw.map((u, idx) => {
      const startModels = Math.max(1, Number(u.models) || 1);
      const maxW = Math.max(1, Number(u.W || (u.stats && u.stats.W)) || 1);
      const oc = Math.max(0, Number(u.OC !== undefined ? u.OC : (u.stats && u.stats.OC)) || 0);
      const hasOneShot = (u.weapons || []).some((w) =>
        w && (w.abilities || []).some((a) => (typeof a === 'string' ? /one\s*shot/i.test(a) : /one[\s_-]*shot/i.test(String(a && (a.id || a.name) || ''))))
      );
      return {
        uid: u.entryId || `lu_${idx}_${u.unitId || 'u'}`,
        unitId: u.unitId || null,
        name: u.name || 'Unit',
        faction: u.faction || '',
        startModels,
        curModels: startModels,
        maxW,
        curWoundedHp: maxW,
        ocPerModel: oc,
        pts: Math.max(0, Number(u.pts) || 0),
        battleShocked: false,
        inReserves: false,
        destroyed: false,
        hasOneShot,
        oneShotUsed: false
      };
    });
  }

  function evaluateGameDayArmyStatus(units) {
    const list = Array.isArray(units) ? units : [];
    let aliveUnits = 0;
    let destroyedUnits = 0;
    let belowHalfUnits = 0;
    let battleShockedCount = 0;
    let reservesCount = 0;
    let alivePts = 0;
    let startPts = 0;
    let totalLiveOc = 0;

    const evaluated = list.map((u) => {
      const startM = Math.max(1, Number(u.startModels) || 1);
      const maxW = Math.max(1, Number(u.maxW) || 1);
      const destroyed = Boolean(u.destroyed || (Number(u.curModels) || 0) <= 0);
      const curM = destroyed ? 0 : Math.max(1, Math.min(startM, Number(u.curModels) || 1));
      const curW = destroyed ? 0 : Math.max(1, Math.min(maxW, Number(u.curWoundedHp) || maxW));
      const maxHp = startM * maxW;
      const curHp = destroyed ? 0 : ((curM - 1) * maxW + curW);
      // Official 11th Ed Below Half-Strength: 1-model = curW < maxW/2; multi-model = curM < startM/2
      const isBelowHalf = !destroyed && (startM === 1 ? (curW < maxW / 2) : (curM < startM / 2));
      const liveOc = (destroyed || u.inReserves || u.battleShocked) ? 0 : (curM * Math.max(0, Number(u.ocPerModel) || 0));
      const pts = Math.max(0, Number(u.pts) || 0);
      startPts += pts;
      if (destroyed) {
        destroyedUnits++;
      } else {
        aliveUnits++;
        alivePts += pts;
        if (isBelowHalf) belowHalfUnits++;
        if (u.battleShocked) battleShockedCount++;
        if (u.inReserves) reservesCount++;
        totalLiveOc += liveOc;
      }
      return { ...u, curModels: curM, curWoundedHp: curW, destroyed, maxHp, curHp, isBelowHalf, liveOc };
    });

    return {
      units: evaluated,
      totalUnits: list.length,
      aliveUnits,
      destroyedUnits,
      belowHalfUnits,
      battleShockedCount,
      reservesCount,
      alivePts,
      startPts,
      totalLiveOc
    };
  }

  // v6.0.0 Round 1–5 Cumulative VP Momentum & Projected Final Score Engine
  function computeVpTrajectory(game) {
    const g = game || createDefaultGameState();
    const p0 = (g.players && g.players[0]) || createPlayerState('Player 1', 'Space Marines');
    const p1 = (g.players && g.players[1]) || createPlayerState('Player 2', 'Orks');
    const curRd = Math.max(1, Math.min(5, Number(g.round) || 1));
    const p0Paint = p0.painted ? PAINTED_BONUS : 0;
    const p1Paint = p1.painted ? PAINTED_BONUS : 0;

    let rawP0Pri = 0; let rawP0Sec = 0;
    let rawP1Pri = 0; let rawP1Sec = 0;
    let prevTot0 = p0Paint;
    let prevTot1 = p1Paint;
    let maxLeadP1 = 0;
    let maxLeadP2 = 0;
    let biggestSwingRound = null;
    let biggestSwingAbs = 0;
    let prevLead = p0Paint - p1Paint;

    let highestScoredRound = 1;
    for (let i = 0; i < 5; i++) {
      const r0 = (Array.isArray(p0.rounds) && p0.rounds[i]) || {};
      const r1 = (Array.isArray(p1.rounds) && p1.rounds[i]) || {};
      if ((Number(r0.primary) || 0) > 0 || (Number(r0.secondary) || 0) > 0 || (Number(r1.primary) || 0) > 0 || (Number(r1.secondary) || 0) > 0) {
        highestScoredRound = i + 1;
      }
    }
    const effectiveRound = Math.max(curRd, highestScoredRound);

    const rounds = [];
    for (let i = 0; i < 5; i++) {
      const r0 = (Array.isArray(p0.rounds) && p0.rounds[i]) || { primary: 0, secondary: 0 };
      const r1 = (Array.isArray(p1.rounds) && p1.rounds[i]) || { primary: 0, secondary: 0 };
      const g0Pri = Math.min(ROUND_VP_CAP, Math.max(0, Number(r0.primary) || 0));
      const g0Sec = Math.min(ROUND_VP_CAP, Math.max(0, Number(r0.secondary) || 0));
      const g1Pri = Math.min(ROUND_VP_CAP, Math.max(0, Number(r1.primary) || 0));
      const g1Sec = Math.min(ROUND_VP_CAP, Math.max(0, Number(r1.secondary) || 0));

      rawP0Pri += g0Pri;
      rawP0Sec += g0Sec;
      rawP1Pri += g1Pri;
      rawP1Sec += g1Sec;

      const c0Pri = Math.min(PRIMARY_CAP, rawP0Pri);
      const c0Sec = Math.min(SECONDARY_CAP, rawP0Sec);
      const c1Pri = Math.min(PRIMARY_CAP, rawP1Pri);
      const c1Sec = Math.min(SECONDARY_CAP, rawP1Sec);

      const tot0 = Math.min(MAX_TOTAL_VP, c0Pri + c0Sec + p0Paint);
      const tot1 = Math.min(MAX_TOTAL_VP, c1Pri + c1Sec + p1Paint);
      const d0 = tot0 - prevTot0;
      const d1 = tot1 - prevTot1;
      const lead = tot0 - tot1;
      const swing = lead - prevLead;
      const rdNum = i + 1;
      const hasData = rdNum <= effectiveRound;

      if (hasData) {
        if (lead > maxLeadP1) maxLeadP1 = lead;
        if (-lead > maxLeadP2) maxLeadP2 = -lead;
        if (Math.abs(swing) > biggestSwingAbs) {
          biggestSwingAbs = Math.abs(swing);
          biggestSwingRound = { round: rdNum, swing, leader: swing >= 0 ? p0.name : p1.name };
        }
      }

      rounds.push({
        round: rdNum,
        hasData,
        p1PriGain: g0Pri,
        p1SecGain: g0Sec,
        p1Primary: c0Pri,
        p1Secondary: c0Sec,
        p1Total: tot0,
        p1Delta: d0,
        p2PriGain: g1Pri,
        p2SecGain: g1Sec,
        p2Primary: c1Pri,
        p2Secondary: c1Sec,
        p2Total: tot1,
        p2Delta: d1,
        lead,
        swing
      });
      prevTot0 = tot0;
      prevTot1 = tot1;
      prevLead = lead;
    }

    const lastPlayed = rounds[effectiveRound - 1] || rounds[0];
    const remRounds = Math.max(0, 5 - effectiveRound);

    // Official 11th Ed: Primary Missions score on Rounds 2–5 (4 scoring rounds), Secondary scores on Rounds 1–5 (5 rounds).
    const priDenom = effectiveRound >= 2 ? (effectiveRound - 1) : 1;
    const avgPri0 = lastPlayed.p1Primary / priDenom;
    const avgSec0 = lastPlayed.p1Secondary / effectiveRound;
    const avgPri1 = lastPlayed.p2Primary / priDenom;
    const avgSec1 = lastPlayed.p2Secondary / effectiveRound;

    const projP1 = remRounds > 0
      ? Math.min(MAX_TOTAL_VP, Math.round(Math.min(PRIMARY_CAP, lastPlayed.p1Primary + avgPri0 * remRounds) + Math.min(SECONDARY_CAP, lastPlayed.p1Secondary + avgSec0 * remRounds) + p0Paint))
      : lastPlayed.p1Total;
    const projP2 = remRounds > 0
      ? Math.min(MAX_TOTAL_VP, Math.round(Math.min(PRIMARY_CAP, lastPlayed.p2Primary + avgPri1 * remRounds) + Math.min(SECONDARY_CAP, lastPlayed.p2Secondary + avgSec1 * remRounds) + p1Paint))
      : lastPlayed.p2Total;

    return {
      currentRound: effectiveRound,
      p1Name: p0.name || 'Player 1',
      p2Name: p1.name || 'Player 2',
      p1Painted: p0Paint,
      p2Painted: p1Paint,
      rounds,
      currentP1: lastPlayed.p1Total,
      currentP2: lastPlayed.p2Total,
      currentLead: lastPlayed.lead,
      maxLeadP1,
      maxLeadP2,
      projP1,
      projP2,
      biggestSwingRound
    };
  }

  function renderVpMomentumSvg(traj, opts) {
    const t = traj || computeVpTrajectory(null);
    const cb = Boolean(opts && opts.colorblind);
    const c1 = cb ? '#0072B2' : '#38bdf8';
    const c2 = cb ? '#D55E00' : '#fb7185';
    const W = 640;
    const H = 196;
    const padL = 38;
    const padR = 26;
    const padT = 18;
    const padB = 28;
    const pw = W - padL - padR;
    const ph = H - padT - padB;
    const xFor = (rdIdx) => padL + (rdIdx / 4) * pw; // rdIdx 0..4 => R1..R5
    const yFor = (vp) => padT + ph - (Math.max(0, Math.min(100, vp)) / 100) * ph;

    const played = t.rounds.filter((r) => r.hasData);
    const pts1 = played.map((r) => `${xFor(r.round - 1).toFixed(1)},${yFor(r.p1Total).toFixed(1)}`).join(' ');
    const pts2 = played.map((r) => `${xFor(r.round - 1).toFixed(1)},${yFor(r.p2Total).toFixed(1)}`).join(' ');

    // Translucent area under lines
    const areaPath = (ptsArr, key) => {
      if (!ptsArr.length) return '';
      const firstX = xFor(ptsArr[0].round - 1).toFixed(1);
      const lastX = xFor(ptsArr[ptsArr.length - 1].round - 1).toFixed(1);
      const baseY = yFor(0).toFixed(1);
      const line = ptsArr.map((r) => `L${xFor(r.round - 1).toFixed(1)},${yFor(r[key]).toFixed(1)}`).join(' ');
      return `M${firstX},${baseY} ${line} L${lastX},${baseY} Z`;
    };

    // Dashed projection segment from last played round to R5
    const lastP = played[played.length - 1];
    const showProj = lastP && lastP.round < 5;
    const projLines = showProj ? `
      <line x1="${xFor(lastP.round - 1).toFixed(1)}" y1="${yFor(lastP.p1Total).toFixed(1)}" x2="${xFor(4).toFixed(1)}" y2="${yFor(t.projP1).toFixed(1)}" stroke="${c1}" stroke-width="2" stroke-dasharray="5,4" opacity="0.65" />
      <line x1="${xFor(lastP.round - 1).toFixed(1)}" y1="${yFor(lastP.p2Total).toFixed(1)}" x2="${xFor(4).toFixed(1)}" y2="${yFor(t.projP2).toFixed(1)}" stroke="${c2}" stroke-width="2" stroke-dasharray="5,4" opacity="0.65" />
      <circle cx="${xFor(4).toFixed(1)}" cy="${yFor(t.projP1).toFixed(1)}" r="3.5" fill="none" stroke="${c1}" stroke-width="2" />
      <circle cx="${xFor(4).toFixed(1)}" cy="${yFor(t.projP2).toFixed(1)}" r="3.5" fill="none" stroke="${c2}" stroke-width="2" />
    ` : '';

    const gridY = [0, 25, 50, 75, 100].map((v) => {
      const y = yFor(v).toFixed(1);
      return `
        <line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="var(--border)" stroke-width="1" stroke-dasharray="${v === 0 ? '' : '3,4'}" opacity="0.65" />
        <text x="${padL - 6}" y="${Number(y) + 4}" text-anchor="end" font-size="10" fill="var(--muted)" font-family="var(--font-mono)">${v}</text>
      `;
    }).join('');

    const curX = xFor(t.currentRound - 1);
    const rdGuides = t.rounds.map((r, i) => {
      const x = xFor(i).toFixed(1);
      const isCur = r.round === t.currentRound;
      return `
        <line x1="${x}" y1="${padT}" x2="${x}" y2="${H - padB}" stroke="${isCur ? 'var(--primary)' : 'var(--border)'}" stroke-width="${isCur ? '1.5' : '1'}" opacity="${isCur ? '0.6' : '0.35'}" />
        <text x="${x}" y="${H - 8}" text-anchor="middle" font-size="11" font-weight="${isCur ? '800' : '600'}" fill="${isCur ? 'var(--primary)' : 'var(--muted)'}" font-family="var(--font-mono)">R${r.round}</text>
      `;
    }).join('');

    const dots = played.map((r) => {
      const x = xFor(r.round - 1);
      const y1 = yFor(r.p1Total);
      const y2 = yFor(r.p2Total);
      const close = Math.abs(y1 - y2) < 14;
      const lblY1 = close ? Math.max(12, Math.min(y1, y2) - 8) : Math.max(12, y1 - 8);
      const lblY2 = close ? Math.min(H - padB - 4, Math.max(y1, y2) + 14) : Math.max(12, y2 - 8);
      return `
        <circle cx="${x.toFixed(1)}" cy="${y1.toFixed(1)}" r="4.5" fill="${c1}" stroke="var(--card)" stroke-width="1.8" />
        <text x="${x.toFixed(1)}" y="${lblY1.toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="800" fill="${c1}" font-family="var(--font-mono)">${r.p1Total}</text>
        <circle cx="${x.toFixed(1)}" cy="${y2.toFixed(1)}" r="4.5" fill="${c2}" stroke="var(--card)" stroke-width="1.8" />
        <text x="${x.toFixed(1)}" y="${lblY2.toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="800" fill="${c2}" font-family="var(--font-mono)">${r.p2Total}</text>
      `;
    }).join('');

    return `
      <svg class="sb-momentum-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Round 1 to 5 Cumulative Victory Points Momentum Chart">
        <rect x="${(curX - 18).toFixed(1)}" y="${padT}" width="36" height="${ph}" rx="6" fill="var(--primary)" opacity="0.08" />
        ${gridY}
        ${rdGuides}
        ${played.length >= 2 ? `<path d="${areaPath(played, 'p1Total')}" fill="${c1}" opacity="0.11" />` : ''}
        ${played.length >= 2 ? `<path d="${areaPath(played, 'p2Total')}" fill="${c2}" opacity="0.11" />` : ''}
        ${projLines}
        ${played.length >= 2 ? `<polyline points="${pts1}" fill="none" stroke="${c1}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />` : ''}
        ${played.length >= 2 ? `<polyline points="${pts2}" fill="none" stroke="${c2}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" />` : ''}
        ${dots}
      </svg>
    `;
  }

  function formatClock(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${pad(m)}:${pad(r)}`;
  }

  function formatMatchReportText(game) {
    const p1 = game.players[0];
    const p2 = game.players[1];
    const s1 = computePlayerScore(p1);
    const s2 = computePlayerScore(p2);
    const curTwist = TWIST_DECK.find((t) => t.id === game.twistId) || TWIST_DECK[0];
    const rawPm1 = resolvePrimaryMission(p1.forceDisposition, p2.forceDisposition);
    const rawPm2 = resolvePrimaryMission(p2.forceDisposition, p1.forceDisposition);
    const mirroredPm = curTwist.mirrorsPrimary
      ? (PRIMARY_MISSIONS.find((m) => m.id === game.mirroredPrimaryId) || PRIMARY_MISSIONS[0])
      : null;
    const pm1 = mirroredPm || (curTwist.swapsPrimary ? rawPm2 : rawPm1);
    const pm2 = mirroredPm || (curTwist.swapsPrimary ? rawPm1 : rawPm2);
    const pmTag = mirroredPm ? ' (Mirrored)' : (curTwist.swapsPrimary ? ' (Swapped)' : '');
    const dep = DEPLOYMENTS.find((d) => d.id === game.deploymentId) || DEPLOYMENTS[0];
    const d1 = FORCE_DISPOSITIONS.find((d) => d.id === p1.forceDisposition) || FORCE_DISPOSITIONS[0];
    const d2 = FORCE_DISPOSITIONS.find((d) => d.id === p2.forceDisposition) || FORCE_DISPOSITIONS[0];
    const winner = s1.total > s2.total
      ? `${p1.name} Wins (+${s1.total - s2.total} VP)`
      : (s2.total > s1.total ? `${p2.name} Wins (+${s2.total - s1.total} VP)` : 'Draw');
    const twistTag = curTwist.id !== 'none' ? ` · Twist: ${curTwist.name}` : '';
    const lines = [
      `🏆 Warhammer 40,000 (11th Ed · Chapter Approved 2026–27) — Match Scoreboard`,
      `${game.missionName || 'Chapter Approved 2026–27'} · Deployment: ${dep.name}${twistTag} · Round ${game.round}/5`,
      `Result: ${winner}`,
      '',
      `• ${p1.name} (${p1.faction}${p1.detachment ? ` — ${p1.detachment}` : ''}) [${d1.name} → ${pm1.name}${pmTag}]: ${s1.total} VP [Primary ${s1.primary}/45 · Secondary ${s1.secondary}/45 (${p1.secondaryMode === 'fixed' ? 'Fixed' : 'Tactical'}) · Painted ${s1.painted}/10] · ${p1.cp} CP · Clock ${formatClock(p1.elapsedSec)}`,
      `• ${p2.name} (${p2.faction}${p2.detachment ? ` — ${p2.detachment}` : ''}) [${d2.name} → ${pm2.name}${pmTag}]: ${s2.total} VP [Primary ${s2.primary}/45 · Secondary ${s2.secondary}/45 (${p2.secondaryMode === 'fixed' ? 'Fixed' : 'Tactical'}) · Painted ${s2.painted}/10] · ${p2.cp} CP · Clock ${formatClock(p2.elapsedSec)}`,
      '',
      'Round-by-Round (Primary / Secondary — max 15/rd each):',
      ...Array.from({ length: 5 }, (_, i) => {
        const r1 = p1.rounds[i] || { primary: 0, secondary: 0 };
        const r2 = p2.rounds[i] || { primary: 0, secondary: 0 };
        return `  Rd ${i + 1}: ${p1.name} ${r1.primary}/${r1.secondary}  |  ${p2.name} ${r2.primary}/${r2.secondary}`;
      })
    ];
    return lines.join('\n');
  }

  function computeMatchHistoryStats(matches) {
    const list = Array.isArray(matches) ? matches : [];
    let wins = 0, losses = 0, draws = 0;
    let sumP1 = 0, sumP2 = 0, sumDiff = 0;
    const byMyFaction = {};
    const byOpponent = {};

    for (const m of list) {
      const p1 = Number(m.p1Total) || 0;
      const p2 = Number(m.p2Total) || 0;
      const outcome = p1 > p2 ? 'W' : (p1 < p2 ? 'L' : 'D');
      if (outcome === 'W') wins++;
      else if (outcome === 'L') losses++;
      else draws++;
      sumP1 += p1;
      sumP2 += p2;
      sumDiff += (p1 - p2);

      const myKey = m.p1Detachment ? `${m.p1Faction} (${m.p1Detachment})` : (m.p1Faction || 'Unknown');
      if (!byMyFaction[myKey]) byMyFaction[myKey] = { label: myKey, wins: 0, losses: 0, draws: 0, games: 0, sumVp: 0 };
      byMyFaction[myKey].games++;
      byMyFaction[myKey].sumVp += p1;
      if (outcome === 'W') byMyFaction[myKey].wins++;
      else if (outcome === 'L') byMyFaction[myKey].losses++;
      else byMyFaction[myKey].draws++;

      const oppKey = m.p2Faction || 'Unknown';
      if (!byOpponent[oppKey]) byOpponent[oppKey] = { faction: oppKey, wins: 0, losses: 0, draws: 0, games: 0, sumDiff: 0 };
      byOpponent[oppKey].games++;
      byOpponent[oppKey].sumDiff += (p1 - p2);
      if (outcome === 'W') byOpponent[oppKey].wins++;
      else if (outcome === 'L') byOpponent[oppKey].losses++;
      else byOpponent[oppKey].draws++;
    }

    const total = list.length;
    return {
      total,
      wins,
      losses,
      draws,
      winRate: total > 0 ? (wins / total) * 100 : 0,
      avgVp: total > 0 ? sumP1 / total : 0,
      avgOppVp: total > 0 ? sumP2 / total : 0,
      avgDiff: total > 0 ? sumDiff / total : 0,
      byMyFaction: Object.values(byMyFaction).sort((a, b) => b.games - a.games),
      byOpponent: Object.values(byOpponent).sort((a, b) => b.games - a.games)
    };
  }

  function createTournamentRun(opts) {
    const o = opts || {};
    const fmt = TOURNAMENT_FORMATS.find((f) => f.id === o.formatId) || TOURNAMENT_FORMATS[0];
    const numRounds = Math.max(1, Math.min(8, Number(o.rounds) || fmt.rounds));
    const rounds = [];
    for (let i = 1; i <= numRounds; i++) {
      rounds.push({
        round: i,
        played: false,
        oppName: '',
        oppFaction: '',
        mission: '',
        myVp: 0,
        oppVp: 0,
        notes: ''
      });
    }
    return {
      id: `tour-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: String(o.name || `Weekend ${fmt.label}`).trim(),
      formatId: fmt.id,
      formatLabel: fmt.label,
      date: o.date || new Date().toISOString().slice(0, 10),
      faction: o.faction || 'Space Marines',
      detachment: o.detachment || '',
      rounds
    };
  }

  function computeTournamentStats(run) {
    const rList = (run && Array.isArray(run.rounds)) ? run.rounds : [];
    let played = 0;
    let wins = 0;
    let losses = 0;
    let draws = 0;
    let totalVp = 0;
    let totalOppVp = 0;
    for (const r of rList) {
      if (!r || !r.played) continue;
      played++;
      const a = Math.max(0, Math.min(MAX_TOTAL_VP, Number(r.myVp) || 0));
      const b = Math.max(0, Math.min(MAX_TOTAL_VP, Number(r.oppVp) || 0));
      totalVp += a;
      totalOppVp += b;
      if (a > b) wins++;
      else if (a < b) losses++;
      else draws++;
    }
    return {
      played,
      totalRounds: rList.length,
      wins,
      losses,
      draws,
      totalVp,
      totalOppVp,
      maxPossibleVp: rList.length * MAX_TOTAL_VP,
      avgVp: played > 0 ? totalVp / played : 0,
      avgDiff: played > 0 ? (totalVp - totalOppVp) / played : 0
    };
  }

  function findFactionHeroSpriteUrl(faction) {
    try {
      const mods = (typeof window !== 'undefined' && window.W40K_MODELS) || null;
      if (!mods || typeof mods.getSpriteUrl !== 'function') return null;
      const target = String(faction || '').trim().toLowerCase();
      // Prefer official faction crest icon hero sprite first, then search ALL 1,019 Matched Play units (flagships + full roster)!
      const ab = (typeof window !== 'undefined' && window.W40K_ARMY_BUILDER) || null;
      if (ab && ab.FACTION_ICON_SPRITE && ab.FACTION_ICON_SPRITE[faction]) {
        const iconUrl = mods.getSpriteUrl(ab.FACTION_ICON_SPRITE[faction]);
        if (iconUrl) return iconUrl;
      }
      const allDs = (typeof window !== 'undefined' && window.W40K_DATASHEETS && window.W40K_DATASHEETS.OFFICIAL_DATASHEETS) || [];
      const facUnits = allDs.filter((u) => u && String(u.faction || '').toLowerCase() === target && u.modelKey);
      const pick = facUnits.find((u) => (u.keywords || []).some((k) => /EPIC HERO/i.test(String(k))))
        || facUnits.find((u) => (u.keywords || []).some((k) => /CHARACTER/i.test(String(k))))
        || facUnits[0];
      return pick ? mods.getSpriteUrl(pick.modelKey) : null;
    } catch { return null; }
  }

  function loadImageSafe(url) {
    return new Promise((resolve) => {
      if (!url || typeof Image === 'undefined') { resolve(null); return; }
      const img = new Image();
      const isCrossOrigin = /^https?:\/\//i.test(url) && (typeof location === 'undefined' || !url.startsWith(location.origin));
      if (isCrossOrigin) img.crossOrigin = 'anonymous';
      const timer = setTimeout(() => resolve(null), 2200);
      img.onload = () => { clearTimeout(timer); resolve(img); };
      img.onerror = () => { clearTimeout(timer); resolve(null); };
      img.src = url;
    });
  }

  function buildRecapPayloadFromGame(g, opts) {
    const p1 = g.players[0] || {};
    const p2 = g.players[1] || {};
    const s1 = computePlayerScore(p1);
    const s2 = computePlayerScore(p2);
    const dep = DEPLOYMENTS.find((d) => d.id === g.deploymentId);
    const tw = TWIST_DECK.find((t) => t.id === g.twistId);
    const fd1 = FORCE_DISPOSITIONS.find((f) => f.id === p1.forceDisposition);
    const fd2 = FORCE_DISPOSITIONS.find((f) => f.id === p2.forceDisposition);
    const getCol = (opts && opts.getFactionColor) || (() => '#eab308');
    return {
      date: new Date().toISOString().slice(0, 10),
      round: g.round || 5,
      mission: g.missionName || (dep ? dep.name : 'Chapter Approved 2026–27'),
      deployment: dep ? dep.name : '',
      twist: (tw && tw.id !== 'none') ? tw.name : '',
      p1: {
        name: p1.name || 'Player 1',
        faction: p1.faction || 'Space Marines',
        detachment: p1.detachment || '',
        fd: fd1 ? fd1.name : '',
        color: getCol(p1.faction || 'Space Marines'),
        primary: s1.primary,
        secondary: s1.secondary,
        painted: s1.painted,
        total: s1.total,
        cp: Number(p1.cp) || 0,
        clockSec: Number(p1.elapsedSec != null ? p1.elapsedSec : p1.clockSec) || 0,
        rounds: (p1.rounds || []).map((r) => (Number(r.primary) || 0) + (Number(r.secondary) || 0))
      },
      p2: {
        name: p2.name || 'Player 2',
        faction: p2.faction || 'Tyranids',
        detachment: p2.detachment || '',
        fd: fd2 ? fd2.name : '',
        color: getCol(p2.faction || 'Tyranids'),
        primary: s2.primary,
        secondary: s2.secondary,
        painted: s2.painted,
        total: s2.total,
        cp: Number(p2.cp) || 0,
        clockSec: Number(p2.elapsedSec != null ? p2.elapsedSec : p2.clockSec) || 0,
        rounds: (p2.rounds || []).map((r) => (Number(r.primary) || 0) + (Number(r.secondary) || 0))
      }
    };
  }

  function buildRecapPayloadFromHistory(m, opts) {
    const getCol = (opts && opts.getFactionColor) || (() => '#eab308');
    const p1Painted = m.p1Painted != null ? Number(m.p1Painted) : Math.max(0, (Number(m.p1Total) || 0) - (Number(m.p1Primary) || 0) - (Number(m.p1Secondary) || 0));
    const p2Painted = m.p2Painted != null ? Number(m.p2Painted) : Math.max(0, (Number(m.p2Total) || 0) - (Number(m.p2Primary) || 0) - (Number(m.p2Secondary) || 0));
    return {
      date: m.date || new Date().toISOString().slice(0, 10),
      round: m.round || 5,
      mission: m.mission || 'Chapter Approved 2026–27',
      deployment: m.deployment || '',
      twist: m.twist || '',
      p1: {
        name: m.p1Name || 'Player 1',
        faction: m.p1Faction || 'Space Marines',
        detachment: m.p1Detachment || '',
        fd: m.p1Fd || '',
        color: getCol(m.p1Faction || 'Space Marines'),
        primary: Number(m.p1Primary) || 0,
        secondary: Number(m.p1Secondary) || 0,
        painted: p1Painted,
        total: Number(m.p1Total) || 0,
        cp: m.p1Cp != null ? Number(m.p1Cp) : null,
        clockSec: Number(m.p1ClockSec) || 0,
        rounds: Array.isArray(m.p1Rounds) ? m.p1Rounds : []
      },
      p2: {
        name: m.p2Name || 'Player 2',
        faction: m.p2Faction || 'Tyranids',
        detachment: m.p2Detachment || '',
        fd: m.p2Fd || '',
        color: getCol(m.p2Faction || 'Tyranids'),
        primary: Number(m.p2Primary) || 0,
        secondary: Number(m.p2Secondary) || 0,
        painted: p2Painted,
        total: Number(m.p2Total) || 0,
        cp: m.p2Cp != null ? Number(m.p2Cp) : null,
        clockSec: Number(m.p2ClockSec) || 0,
        rounds: Array.isArray(m.p2Rounds) ? m.p2Rounds : []
      }
    };
  }

  function formatClockShort(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const pad2 = (n) => (n < 10 ? `0${n}` : String(n));
    return h > 0 ? `${h}:${pad2(m)}:${pad2(r)}` : `${pad2(m)}:${pad2(r)}`;
  }

  async function renderMatchRecapCanvas(payload, canvasEl) {
    const W = 1200;
    const H = 675;
    const canvas = canvasEl || (typeof document !== 'undefined' ? document.createElement('canvas') : null);
    if (!canvas) return null;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const rr = (x, y, w, h, rad) => {
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, h, rad);
      else ctx.rect(x, y, w, h);
    };

    const fitText = (text, maxW) => {
      const str = String(text || '');
      if (!maxW || ctx.measureText(str).width <= maxW) return str;
      let lo = 0;
      let hi = str.length;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (ctx.measureText(`${str.slice(0, mid)}…`).width <= maxW) lo = mid;
        else hi = mid - 1;
      }
      return lo > 0 ? `${str.slice(0, lo).trimEnd()}…` : '…';
    };

    const hexToRgb = (hex) => {
      const m = String(hex || '').trim().match(/^#?([0-9a-f]{6})$/i);
      if (!m) return null;
      const n = parseInt(m[1], 16);
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    };

    const pickDistinctBarColors = (raw1, raw2) => {
      const a = raw1 || '#38bdf8';
      const b = raw2 || '#f43f5e';
      const ra = hexToRgb(a);
      const rb = hexToRgb(b);
      if (ra && rb) {
        const dist = Math.hypot(ra[0] - rb[0], ra[1] - rb[1], ra[2] - rb[2]);
        if (dist < 110) {
          // Mirror match or two same-hue factions (e.g. Red vs Red): keep P1 faction color and choose highest-contrast P2 bar color!
          const candidates = ['#38bdf8', '#f59e0b', '#a855f7', '#10b981', '#f43f5e'];
          let best = '#38bdf8';
          let bestD = -1;
          for (const cand of candidates) {
            const rc = hexToRgb(cand);
            const d = Math.hypot(ra[0] - rc[0], ra[1] - rc[1], ra[2] - rc[2]);
            if (d > bestD) { bestD = d; best = cand; }
          }
          return [a, best];
        }
      }
      return [a, b];
    };

    const cbMode = typeof document !== 'undefined' && document.documentElement.dataset.cb === '1';
    const [chartC1, chartC2] = cbMode
      ? ['#0072B2', '#D55E00']
      : pickDistinctBarColors(payload.p1.color, payload.p2.color);

    const drawCard = (img1, img2) => {
      const bgGrad = ctx.createLinearGradient(0, 0, W, H);
      bgGrad.addColorStop(0, '#070b14');
      bgGrad.addColorStop(0.5, '#0d1424');
      bgGrad.addColorStop(1, '#090d18');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, W, H);

      const drawGlow = (cx, cy, col) => {
        const g = ctx.createRadialGradient(cx, cy, 20, cx, cy, 340);
        g.addColorStop(0, `${col}2e`);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      };
      drawGlow(260, 260, chartC1);
      drawGlow(940, 260, chartC2);

      ctx.strokeStyle = 'rgba(234, 179, 8, 0.58)';
      ctx.lineWidth = 3;
      rr(14, 14, W - 28, H - 28, 18);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(234, 179, 8, 0.18)';
      ctx.lineWidth = 1;
      rr(22, 22, W - 44, H - 44, 14);
      ctx.stroke();

      ctx.fillStyle = '#eab308';
      ctx.font = '800 15px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('WARHAMMER 40,000  ·  11TH EDITION  ·  CHAPTER APPROVED 2026–27', 44, 54);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 14px ui-monospace, SFMono-Regular, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(`${payload.date}  ·  BR ${payload.round}/5`, W - 44, 54);

      const metaTags = [payload.mission, payload.deployment && !String(payload.mission || '').includes(payload.deployment) ? payload.deployment : '', payload.twist ? `Twist: ${payload.twist}` : ''].filter(Boolean).join('   •   ');
      ctx.fillStyle = '#f8fafc';
      ctx.font = '700 20px system-ui, -apple-system, Segoe UI, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(fitText(metaTags, W - 88), 44, 86);

      ctx.strokeStyle = 'rgba(234, 179, 8, 0.25)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(44, 102); ctx.lineTo(W - 44, 102); ctx.stroke();

      const p1Win = payload.p1.total > payload.p2.total;
      const p2Win = payload.p2.total > payload.p1.total;
      const isDraw = payload.p1.total === payload.p2.total;

      const drawPlayerBox = (pl, x, y, w, h, sprite, isWinner, alignRight, accentCol) => {
        const accent = accentCol || pl.color || (alignRight ? '#f43f5e' : '#38bdf8');
        rr(x, y, w, h, 14);
        ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
        ctx.fill();
        ctx.strokeStyle = isWinner ? '#facc15' : 'rgba(148, 163, 184, 0.28)';
        ctx.lineWidth = isWinner ? 2.8 : 1.5;
        ctx.stroke();

        ctx.save();
        rr(x, y, w, h, 14);
        ctx.clip();
        ctx.fillStyle = accent;
        ctx.fillRect(x, y, w, 7);
        ctx.restore();

        const spSize = 148;
        const spX = alignRight ? (x + w - spSize - 16) : (x + 16);
        const spY = y + 36;
        if (sprite) {
          ctx.save();
          if (alignRight) {
            ctx.translate(spX + spSize, spY);
            ctx.scale(-1, 1);
            ctx.drawImage(sprite, 0, 0, spSize, spSize);
          } else {
            ctx.drawImage(sprite, spX, spY, spSize, spSize);
          }
          ctx.restore();
        }

        const txtX = alignRight ? (x + w - spSize - 30) : (x + spSize + 28);
        const maxTxtW = w - spSize - 58; // Leaves clear buffer before the center VS emblem!
        ctx.textAlign = alignRight ? 'right' : 'left';

        const badgeTxt = isWinner ? '👑 VICTORY' : (isDraw ? '🤝 DRAW' : 'DEFEAT');
        ctx.fillStyle = isWinner ? '#facc15' : (isDraw ? '#38bdf8' : '#94a3b8');
        ctx.font = '800 13px system-ui, sans-serif';
        ctx.fillText(badgeTxt, txtX, y + 38);

        ctx.fillStyle = '#f8fafc';
        ctx.font = '800 25px system-ui, sans-serif';
        ctx.fillText(fitText(String(pl.faction || 'Army'), maxTxtW), txtX, y + 68);

        ctx.fillStyle = '#cbd5e1';
        ctx.font = '600 13.5px system-ui, sans-serif';
        const subLine = [pl.name, pl.detachment].filter(Boolean).join(' · ');
        ctx.fillText(fitText(subLine, maxTxtW), txtX, y + 92);

        if (pl.fd) {
          ctx.fillStyle = '#fde047';
          ctx.font = '700 12.5px system-ui, sans-serif';
          ctx.fillText(fitText(`Force Disposition: ${pl.fd}`, maxTxtW), txtX, y + 114);
        }

        ctx.fillStyle = isWinner ? '#fef08a' : '#ffffff';
        ctx.font = '900 72px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText(String(pl.total), txtX, y + 188);

        ctx.fillStyle = '#94a3b8';
        ctx.font = '700 13px ui-monospace, SFMono-Regular, monospace';
        ctx.fillText(fitText(`PRI ${pl.primary}/45 · SEC ${pl.secondary}/45 · PAINT ${pl.painted}/10`, maxTxtW + 10), txtX, y + 216);

        const extraBits = [];
        if (pl.cp != null) extraBits.push(`${pl.cp} CP`);
        if (pl.clockSec > 0) extraBits.push(`⏱ ${formatClockShort(pl.clockSec)}`);
        if (extraBits.length) {
          ctx.fillStyle = '#94a3b8';
          ctx.font = '700 12.5px ui-monospace, SFMono-Regular, monospace';
          ctx.fillText(fitText(extraBits.join('  ·  '), maxTxtW), txtX, y + 238);
        }
      };

      drawPlayerBox(payload.p1, 44, 122, 536, 260, img1, p1Win, false, chartC1);
      drawPlayerBox(payload.p2, 620, 122, 536, 260, img2, p2Win, true, chartC2);

      ctx.save();
      ctx.beginPath();
      ctx.arc(W / 2, 252, 28, 0, Math.PI * 2);
      ctx.fillStyle = '#0b1120';
      ctx.fill();
      ctx.strokeStyle = '#eab308';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#facc15';
      ctx.font = '900 18px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('VS', W / 2, 258);
      ctx.restore();

      const chartX = 44;
      const chartY = 404;
      const chartW = W - 88;
      const chartH = 204;
      rr(chartX, chartY, chartW, chartH, 14);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.80)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '800 14px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('BATTLE ROUND VP BREAKDOWN (PRIMARY + SECONDARY PER ROUND)', chartX + 22, chartY + 30);

      const c1 = chartC1;
      const c2 = chartC2;
      ctx.fillStyle = c2;
      ctx.fillRect(chartX + chartW - 224, chartY + 18, 12, 12);
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(fitText(String(payload.p2.faction || 'P2'), 194), chartX + chartW - 206, chartY + 28);

      ctx.fillStyle = c1;
      ctx.fillRect(chartX + chartW - 434, chartY + 18, 12, 12);
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(fitText(String(payload.p1.faction || 'P1'), 184), chartX + chartW - 416, chartY + 28);

      const r1 = (payload.p1.rounds && payload.p1.rounds.length === 5) ? payload.p1.rounds : [0, 0, 0, 0, 0];
      const r2 = (payload.p2.rounds && payload.p2.rounds.length === 5) ? payload.p2.rounds : [0, 0, 0, 0, 0];
      const hasRoundData = r1.some((v) => v > 0) || r2.some((v) => v > 0);
      const maxRd = Math.max(20, ...r1, ...r2);
      const plotTop = chartY + 52;
      const plotBottom = chartY + chartH - 36;
      const plotH = plotBottom - plotTop;

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(chartX + 26, plotBottom); ctx.lineTo(chartX + chartW - 26, plotBottom); ctx.stroke();

      if (hasRoundData) {
        const slotW = (chartW - 80) / 5;
        for (let i = 0; i < 5; i++) {
          const cx = chartX + 40 + slotW * i + slotW / 2;
          const barW = 46;
          const h1 = Math.max(4, (r1[i] / maxRd) * plotH);
          const h2 = Math.max(4, (r2[i] / maxRd) * plotH);

          rr(cx - barW - 5, plotBottom - h1, barW, h1, 5);
          ctx.fillStyle = c1;
          ctx.fill();
          ctx.fillStyle = '#f8fafc';
          ctx.font = '800 13px ui-monospace, monospace';
          ctx.textAlign = 'center';
          ctx.fillText(String(r1[i]), cx - barW / 2 - 5, plotBottom - h1 - 6);

          rr(cx + 5, plotBottom - h2, barW, h2, 5);
          ctx.fillStyle = c2;
          ctx.fill();
          ctx.fillStyle = '#f8fafc';
          ctx.fillText(String(r2[i]), cx + barW / 2 + 5, plotBottom - h2 - 6);

          ctx.fillStyle = '#94a3b8';
          ctx.font = '700 13px ui-monospace, monospace';
          ctx.fillText(`ROUND ${i + 1}`, cx, plotBottom + 22);
        }
      } else {
        const cats = [
          ['PRIMARY (Max 45)', payload.p1.primary, payload.p2.primary, 45],
          ['SECONDARY (Max 45)', payload.p1.secondary, payload.p2.secondary, 45],
          ['BATTLE READY (Max 10)', payload.p1.painted, payload.p2.painted, 10]
        ];
        const slotW = (chartW - 80) / 3;
        cats.forEach(([lbl, v1, v2, cap], i) => {
          const cx = chartX + 40 + slotW * i + slotW / 2;
          const barW = 54;
          const h1 = Math.max(4, (v1 / cap) * plotH);
          const h2 = Math.max(4, (v2 / cap) * plotH);
          rr(cx - barW - 6, plotBottom - h1, barW, h1, 5);
          ctx.fillStyle = c1;
          ctx.fill();
          ctx.fillStyle = '#f8fafc';
          ctx.font = '800 13px ui-monospace, monospace';
          ctx.textAlign = 'center';
          ctx.fillText(String(v1), cx - barW / 2 - 6, plotBottom - h1 - 6);

          rr(cx + 6, plotBottom - h2, barW, h2, 5);
          ctx.fillStyle = c2;
          ctx.fill();
          ctx.fillStyle = '#f8fafc';
          ctx.fillText(String(v2), cx + barW / 2 + 6, plotBottom - h2 - 6);

          ctx.fillStyle = '#94a3b8';
          ctx.font = '700 12px ui-monospace, monospace';
          ctx.fillText(lbl, cx, plotBottom + 22);
        });
      }

      ctx.fillStyle = '#64748b';
      ctx.font = '700 12.5px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText('Generated by Warhammer 40K Dice Arena & Battle Forge (11th Edition)', 44, H - 34);
      ctx.fillStyle = '#eab308';
      ctx.textAlign = 'right';
      ctx.fillText('sil3ntazn.github.io/warhammer-40k-dice-calculator', W - 44, H - 34);
    };

    // Immediate zero-latency first paint so canvas is NEVER blank while sprites load!
    drawCard(null, null);
    const [img1, img2] = await Promise.all([
      loadImageSafe(findFactionHeroSpriteUrl(payload.p1.faction)),
      loadImageSafe(findFactionHeroSpriteUrl(payload.p2.faction))
    ]);
    if (img1 || img2) drawCard(img1, img2);
    return canvas;
  }

  function formatTournamentRecapText(run) {
    if (!run) return '';
    const st = computeTournamentStats(run);
    const rec = `${st.wins}W–${st.losses}L${st.draws ? `–${st.draws}D` : ''}`;
    const lines = [
      `🏆 ${run.name} (${run.formatLabel || `${st.totalRounds} Rounds`} · ${run.date || ''})`,
      `🛡️ Army: ${run.faction || 'Unknown'}${run.detachment ? ` — ${run.detachment}` : ''}`,
      `📊 Final Record: ${rec} · Total Battle Points: ${st.totalVp} / ${st.maxPossibleVp} VP (Avg ${st.avgVp.toFixed(1)} VP · ${st.avgDiff >= 0 ? '+' : ''}${st.avgDiff.toFixed(1)} diff)`,
      ''
    ];
    for (const r of (run.rounds || [])) {
      if (!r.played) {
        lines.push(`• Rd ${r.round}: [Unplayed]`);
        continue;
      }
      const res = r.myVp > r.oppVp ? 'WIN' : (r.myVp < r.oppVp ? 'LOSS' : 'DRAW');
      const opp = [r.oppFaction || 'Opponent', r.oppName ? `(${r.oppName})` : ''].filter(Boolean).join(' ');
      lines.push(`• Rd ${r.round} [${res}] ${r.myVp}–${r.oppVp} vs ${opp}${r.mission ? ` · ${r.mission}` : ''}${r.notes ? ` — ${r.notes}` : ''}`);
    }
    lines.push('', 'Tracked with Warhammer 40K Visual Dice Arena & Scoreboard (11th Ed)');
    return lines.join('\n');
  }

  const ARMY_PHASE_HINTS = {
    'Space Marines': { title: 'Oath of Moment', phases: ['command'], turn: 'your', cadence: 'turn', text: 'Start of your Command phase: select 1 enemy unit to re-roll all Hit rolls (+1 to Wound for pure Codex Chapters).' },
    'Blood Angels': { title: 'Oath of Moment', phases: ['command'], turn: 'your', cadence: 'turn', text: 'Start of your Command phase: select 1 enemy Oath target.' },
    'Dark Angels': { title: 'Oath of Moment', phases: ['command'], turn: 'your', cadence: 'turn', text: 'Start of your Command phase: select 1 enemy Oath target.' },
    'Space Wolves': { title: 'Oath of Moment', phases: ['command'], turn: 'your', cadence: 'turn', text: 'Start of your Command phase: select 1 enemy Oath target.' },
    'Black Templars': { title: 'Oath of Moment', phases: ['command'], turn: 'your', cadence: 'turn', text: 'Start of your Command phase: select 1 enemy Oath target.' },
    'Deathwatch': { title: 'Oath of Moment', phases: ['command'], turn: 'your', cadence: 'turn', text: 'Start of your Command phase: select 1 enemy Oath target.' },
    'Orks': { title: 'Waaagh! / Riled Up', phases: ['command'], turn: 'your', cadence: 'battle', text: '11th Ed Orks: Call Waaagh! (Once per Battle) & track Riled Up units (5++ Invuln and ranged [ASSAULT]).' },
    'Adepta Sororitas': { title: 'Acts of Faith (Miracle Dice)', phases: ['any'], turn: 'either', cadence: 'turn', text: 'Gain 1 Miracle die at start of each turn and when Adepta Sororitas units are destroyed; substitute dice rolls.' },
    'Tyranids': { title: 'Shadow in the Warp (Once per Battle)', phases: ['command'], turn: 'either', cadence: 'battle', text: 'Either player\'s Command phase (Once per Battle): every enemy unit on the board must take a Battle-shock test.' },
    'Necrons': { title: 'Reanimation Protocols', phases: ['command'], turn: 'your', cadence: 'turn', text: 'End of your Command phase: every damaged Necrons unit reanimates D3 lost wounds / slain models.' },
    'Astra Militarum': { title: 'Voice of Command (Orders)', phases: ['command'], turn: 'your', cadence: 'turn', text: 'Your Command phase: Officers issue Orders (Take Aim!, Move! Move! Move!, Fix Bayonets!, Take Cover!, Duty & Honour!).' },
    'World Eaters': { title: 'Blessings of Khorne', phases: ['command'], turn: 'your', cadence: 'turn', text: 'Start of Battle Round: roll 8D6 to activate up to 2 Khorne Blessings (FNP, Sustained, Lethal, +2" Move, Fight on Death).' },
    'Chaos Space Marines': { title: 'Dark Pacts', phases: ['shooting', 'fight'], turn: 'either', cadence: 'turn', text: 'Each time a unit shoots or fights: choose [LETHAL HITS] or [SUSTAINED HITS 1], then pass a Leadership test or suffer D3 mortals.' },
    'Aeldari': { title: 'Battle Focus / Strands of Fate', phases: ['movement', 'shooting', 'fight'], turn: 'either', cadence: 'turn', text: 'Spend agile Battle Focus tokens for Swift as the Wind, Flitting Shadows, Fade Back, or Star Engines.' },
    'Drukhari': { title: 'Power from Pain', phases: ['movement', 'shooting', 'charge', 'fight'], turn: 'either', cadence: 'turn', text: 'Spend Pain tokens to Empower Drukhari units and trigger each datasheet\'s 11th Ed (Pain) ability.' },
    "T'au Empire": { title: 'For the Greater Good (Observe)', phases: ['shooting'], turn: 'your', cadence: 'turn', text: 'Your Shooting phase: pair Observer units to Spot enemy targets for Guided units (+1 BS & Markerlight Ignores Cover).' },
    'Adeptus Mechanicus': { title: 'Doctrina Imperatives', phases: ['command'], turn: 'your', cadence: 'turn', text: 'Start of Battle Round: choose Protector Imperative (Heavy, +1 BS) or Conqueror Imperative (Assault, +1 WS, -1 AP).' },
    'Grey Knights': { title: 'Teleport Assault', phases: ['command'], turn: 'opp', cadence: 'turn', text: 'End of your opponent\'s turn: lift up to 3 eligible Grey Knights units into Strategic Reserves for Deep Strike.' },
    'Thousand Sons': { title: 'Cabal of Sorcerers (Rituals)', phases: ['command', 'movement', 'shooting'], turn: 'your', cadence: 'turn', text: 'Generate Cabal Points in your Command phase to cast Doombolt, Temporal Surge, Twist of Fate, or Echoes from the Warp.' },
    'Genestealer Cults': { title: 'Cult Ambush (Resurgence)', phases: ['movement'], turn: 'either', cadence: 'turn', text: 'Spend Resurgence points when Infantry units are destroyed to place Cult Ambush markers & respawn in Reinforcements.' },
    'Adeptus Custodes': { title: "Martial Ka'tah", phases: ['fight'], turn: 'either', cadence: 'turn', text: 'Each time a Custodes unit fights: pick Dacatarai ([SUSTAINED HITS 1]) or Rendax ([LETHAL HITS]).' },
    'Leagues of Votann': { title: 'Eye of the Ancestors (Judgement)', phases: ['command'], turn: 'your', cadence: 'turn', text: 'Assign Judgement Tokens (+1 to Hit at 1 token, +1 to Wound at 2 tokens) when enemy units destroy yours.' },
    'Imperial Knights': { title: 'Code Chivalric (Bondsman)', phases: ['command'], turn: 'your', cadence: 'turn', text: 'Your Command phase: Questoris Knights activate Bondsman abilities onto nearby Armigers.' },
    'Chaos Knights': { title: 'Harbingers of Dread (Battle-shock)', phases: ['command'], turn: 'opp', cadence: 'turn', text: 'Enemy Command phase: apply Dread aura (-1 Ld / Battle-shock checks below Starting Strength within 12").' },
    'Death Guard': { title: "Nurgle's Gift (Contagion Range)", phases: ['command'], turn: 'your', cadence: 'turn', text: 'Contagion Aura expands each round (Rd1: 3", Rd2: 6", Rd3+: 9") imposing -1 T and Plague debuff.' },
    'Chaos Daemons': { title: 'The Shadow of Chaos', phases: ['command'], turn: 'either', cadence: 'turn', text: 'Check Shadow of Chaos board control for 6" Deep Strike & Battle-shock healing/mortal wounds.' },
    'Emperor\'s Children': { title: 'Thrill Seekers', phases: ['movement', 'charge'], turn: 'your', cadence: 'turn', text: 'Units can Advance & Shoot / Advance & Charge into untouched enemy targets.' },
    'Imperial Agents': { title: 'Assigned Agents / Retinue', phases: ['command'], turn: 'your', cadence: 'turn', text: 'Check Assassin/Inquisitor once-per-battle tricks, Shadow Assignment swap & free CP refunds.' },
    'Adeptus Titanicus': { title: 'Super-Heavy Walker / Void Shields', phases: ['command', 'shooting'], turn: 'either', cadence: 'turn', text: 'Check Towering LoS, Super-Heavy Walker movement over terrain, and Titan Void Shield / Overwatch triggers.' }
  };

  function _detectReminderTiming(name, text) {
    const blob = `${name || ''} ${text || ''}`.toLowerCase();
    const isOnceBattle = /\bonce per battle\b(?!\s+round)|\bonce per game\b|\bone shot\b|\b\[one shot\]\b/.test(blob);
    const phases = [];
    if (/\bcommand phase\b|\bstart of the battle\b|\bdeclare battle formations\b|\bstart of your turn\b|\bsticky\b|\bremains under your control\b|\bgain 1 cp\b|\bcp cost\b|\breduce the cp\b/.test(blob)) phases.push('command');
    if (/\bmovement phase\b|\breinforcements\b|\bdeep strike\b|\bnormal move\b|\bfall back\b|\badvance\b|\binfiltrat|\bscouts\b|\bwithin 9"\b/.test(blob)) phases.push('movement');
    if (/\bshooting phase\b|\bselected to shoot\b|\branged attack|\boverwatch\b|\bone shot\b|\bhunter-killer\b|\bseeker missile\b/.test(blob)) phases.push('shooting');
    if (/\bcharge phase\b|\bdeclare a charge\b|\bcharge roll\b|\bheroic intervention\b|\btank shock\b/.test(blob)) phases.push('charge');
    if (/\bfight phase\b|\bfights first\b|\bselected to fight\b|\bmelee attack|\bfight on death\b|\bpile-in\b/.test(blob)) phases.push('fight');
    if (!phases.length) phases.push('any');
    let turn = 'your';
    if (/\bopponent'?s\b|\benemy\s+(?:movement|shooting|charge|command)\b|\bwhen an enemy unit\b|\btargeted by\b/.test(blob)) {
      turn = /\byour\b|\beither\b|\beach\b/.test(blob) ? 'either' : 'opp';
    } else if (/\bfight phase\b|\bfights first\b|\beither player\b|\beach time\b|\bany phase\b/.test(blob)) {
      turn = 'either';
    }
    return {
      phases: [...new Set(phases)],
      turn,
      cadence: isOnceBattle ? 'battle' : 'turn'
    };
  }

  /**
   * Pure extractor: pulls Army Rule, Detachment Rule, Once-Per-Battle abilities, [ONE SHOT] weapons,
   * and phase-triggered datasheet abilities directly from a Battle Forge roster for Live Scoreboard tracking.
   */
  function extractArmyPhaseReminders(opts) {
    const o = opts || {};
    const faction = String(o.faction || '').trim();
    const units = Array.isArray(o.units) ? o.units : [];
    const dets = Array.isArray(o.detachments) ? o.detachments : [];
    const out = [];
    const seenKeys = new Set();

    // 1. Canonical Army Rule phase reminder
    const armyHint = ARMY_PHASE_HINTS[faction];
    if (armyHint) {
      out.push({
        id: `rem-army-${faction.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        unit: faction,
        title: armyHint.title,
        phases: armyHint.phases,
        turn: armyHint.turn,
        cadence: armyHint.cadence,
        text: armyHint.text,
        used: false
      });
    }

    // 2. Active Detachment Rule reminder(s)
    for (const d of dets) {
      const r0 = d && Array.isArray(d.rules) ? d.rules[0] : null;
      const rName = (r0 && r0.name) || (d && d.ruleName) || '';
      const rText = (r0 && (r0.description || r0.text)) || (d && d.ruleText) || '';
      if (rName && rText) {
        const timing = _detectReminderTiming(rName, rText);
        const k = `det::${rName.toLowerCase()}`;
        if (!seenKeys.has(k)) {
          seenKeys.add(k);
          out.push({
            id: `rem-det-${out.length + 1}`,
            unit: (d && d.name) || 'Detachment',
            title: rName,
            phases: timing.phases,
            turn: timing.turn,
            cadence: timing.cadence,
            text: String(rText).replace(/\s+/g, ' ').trim().slice(0, 220),
            used: false
          });
        }
      }
    }

    // 3. Per-unit Once-Per-Battle abilities, [ONE SHOT] weapons & phase-specific triggers
    const unitCopyCounts = new Map();
    for (const u of units) {
      if (!u || !u.name) continue;
      const cnt = (unitCopyCounts.get(u.name) || 0) + 1;
      unitCopyCounts.set(u.name, cnt);
      const unitLabel = cnt > 1 ? `${u.name} #${cnt}` : u.name;

      // 3a. [ONE SHOT] weapons (e.g., Hunter-Killer Missile, Seeker Missile, Tachyon Arrow) — tracked individually per unit!
      const oneShots = (u.weapons || []).filter((w) => w && w.active !== false && Array.isArray(w.abilities) && w.abilities.some((ab) => /one\s*shot/i.test(String(ab && typeof ab === 'object' ? (ab.id || ab.name || '') : ab))));
      for (const w of oneShots) {
        const wk = `os::${unitLabel}::${w.name}`.toLowerCase();
        if (seenKeys.has(wk)) continue;
        seenKeys.add(wk);
        out.push({
          id: `rem-os-${out.length + 1}`,
          unit: unitLabel,
          title: `${w.name} [ONE SHOT]`,
          phases: ['shooting'],
          turn: 'your',
          cadence: 'battle',
          text: `One-Shot weapon (${w.range || '48"'}, A:${w.A || 1}, S:${w.S || '?'}, AP:${w.AP || 0}, D:${w.D || '?'}) — can only be fired once per battle.`,
          used: false
        });
      }

      // 3b. Datasheet abilities & equipped Enhancements with Once-Per-Battle or clear phase triggers
      const abs = [
        ...(Array.isArray(u.abilities) ? u.abilities : []),
        ...(Array.isArray(u.enhancements) ? u.enhancements.map((e) => ({ name: `★ ${e.name}`, description: e.description || e.summary || '' })) : [])
      ];
      for (const ab of abs) {
        if (!ab || !ab.name) continue;
        const nm = String(ab.name).trim();
        const desc = String(ab.description || ab.text || '').replace(/\s+/g, ' ').replace(/\.([A-Z\[])/g, '. $1').trim();
        if (!desc) continue;
        // Skip generic core keywords that don't need active checkboxes unless phase-specific
        if (/^(leader|deadly demise|deep strike|damaged:|invulnerable save|firing deck|transport)$/i.test(nm)) continue;
        const blob = `${nm} ${desc}`.toLowerCase();
        const isOnce = /\bonce per battle\b(?!\s+round)|\bonce per game\b/.test(blob);
        const isHighValuePhase = /\b(command phase|movement phase|shooting phase|charge phase|fight phase|start of the battle round|end of your opponent|free stratagem|reduce the cp|0 cp|fights first|fight on death|remains under your control|sticky|once per battle round|once per turn|miracle|pain token|oath of moment|cabal|reanimat)\b/.test(blob);
        if (!isOnce && !isHighValuePhase) continue;
        const dedupKey = isOnce ? `once::${unitLabel}::${nm}`.toLowerCase() : `ab::${u.name}::${nm}`.toLowerCase();
        if (seenKeys.has(dedupKey)) continue;
        seenKeys.add(dedupKey);
        const timing = _detectReminderTiming(nm, desc);
        out.push({
          id: `rem-ab-${out.length + 1}`,
          unit: isOnce ? unitLabel : u.name,
          title: nm,
          phases: timing.phases,
          turn: timing.turn,
          cadence: isOnce ? 'battle' : 'turn',
          text: desc.length > 220 ? `${desc.slice(0, 219).trimEnd()}…` : desc,
          used: false
        });
        if (out.length >= 36) break;
      }
      if (out.length >= 36) break;
    }

    // Sort: Once-Per-Battle first, then Command -> Movement -> Shooting -> Charge -> Fight -> Any
    const phOrder = { command: 0, movement: 1, shooting: 2, charge: 3, fight: 4, any: 5 };
    out.sort((a, b) => {
      if (a.cadence !== b.cadence) return a.cadence === 'battle' ? -1 : 1;
      const pa = phOrder[a.phases[0]] != null ? phOrder[a.phases[0]] : 5;
      const pb = phOrder[b.phases[0]] != null ? phOrder[b.phases[0]] : 5;
      return pa - pb;
    });
    return out.slice(0, 36);
  }

  function isReminderUsableInPhase(rem, phaseId, isActivePlayer) {
    if (!rem || rem.used) return false;
    const ph = String(phaseId || 'command').toLowerCase();
    const phases = Array.isArray(rem.phases) ? rem.phases : ['any'];
    const phaseMatch = phases.includes('any') || phases.includes(ph);
    if (!phaseMatch) return false;
    if (rem.turn === 'either') return true;
    if (rem.turn === 'opp') return !isActivePlayer;
    return Boolean(isActivePlayer);
  }

  function triggerHaptic(pattern) {
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return false;
        navigator.vibrate(pattern == null ? 10 : pattern);
        return true;
      }
    } catch { /* ignore */ }
    return false;
  }

  /**
   * Pure-JS Offline Voice Command Parser for Hands-Free Tabletop Scoreboard Control (v5.4.0).
   * Parses natural phrases like:
   *  - "next phase" / "advance phase" / "next turn" / "next round" / "advance round"
   *  - "player 1 plus 5 primary" / "p2 add 4 secondary" / "player 1 minus 1 cp" / "p2 spend 2 cp"
   *  - "start clock" / "pause clock" / "switch player" / "undo" / "both gain 1 cp" / "draw secondaries" / "battle ready"
   */
  function parseVoiceCommand(transcript) {
    const raw = String(transcript || '').toLowerCase().replace(/[^a-z0-9\s+\-]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!raw) return null;
    const wordToNum = {
      zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5,
      six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
      eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15
    };
    const norm = raw.split(' ').map((w) => (w in wordToNum ? String(wordToNum[w]) : w)).join(' ');

    if (/\b(next\s+phase|advance\s+phase|next\s+turn)\b/.test(norm)) return { action: 'next_phase' };
    if (/\b(next\s+round|advance\s+round|new\s+round|battle\s+round\s+next)\b/.test(norm)) return { action: 'next_round' };
    if (/\b(start\s+clock|resume\s+clock|begin\s+clock)\b/.test(norm)) return { action: 'clock', running: true };
    if (/\b(pause\s+clock|stop\s+clock|halt\s+clock)\b/.test(norm)) return { action: 'clock', running: false };
    if (/\b(switch\s+player|swap\s+player|switch\s+clock|swap\s+clock|switch\s+turn|pass\s+turn|end\s+turn)\b/.test(norm)) return { action: 'switch_player' };
    if (/\b(undo|undo\s+last)\b/.test(norm)) return { action: 'undo' };
    const mPlayer = norm.match(/\b(?:player\s*([12])|p([12]))\b/);
    const playerIdx = mPlayer ? (parseInt(mPlayer[1] || mPlayer[2], 10) - 1) : null;
    if (playerIdx === null && /\b(gain\s+cp|gain\s+1\s+cp\s+both|plus\s+1\s+cp\s+both|both\s+(?:players?\s+)?(?:gain|plus|add|get)\s+(?:\d+\s+)?cp|both\s+cp|command\s+phase\s+cp)\b/.test(norm)) return { action: 'gain_both_cp' };
    if (/\b(battle\s+ready|toggle\s+painted|toggle\s+battle\s+ready|painted\s+bonus)\b/.test(norm)) {
      return { action: 'toggle_painted', playerIdx };
    }
    if (/\bdraw\s+(?:secondar\w*|tactical\w*|cards?)\b/.test(norm)) {
      return { action: 'draw_sec', playerIdx };
    }

    // Player-targeted VP or CP adjustment: "player 1 plus 5 primary", "score secondary 1 for 5", "p2 spends/loses 1 cp"
    const isMinus = /\b(minus|subtract(?:s|ed)?|spend(?:s)?|spent|use(?:s|d)?|los(?:e|es|t)|remov(?:e|es|ed)|deduct(?:s|ed)?|drop(?:s|ped)?|pay(?:s)?|paid)\b|-/.test(norm);
    const isPlus = /\b(plus|add(?:s|ed)?|scor(?:e|es|ed)|gain(?:s|ed)?|get(?:s)?|got|earn(?:s|ed)?)\b|\+/.test(norm);
    // Strip "player 1"/"p2" AND strip slot index ("secondary 1 for 5" / "card 2 plus 4") when a score follows it
    const normForAmt = norm
      .replace(/\b(?:player\s*[12]|p[12])\b/g, '')
      .replace(/\b(?:secondary|secondaries|card|slot)\s+[12]\b(?=\s*(?:for|plus|add(?:s|ed)?|minus|subtract(?:s|ed)?|scor(?:e|es|ed)|\+|-)?\s*\d{1,2}\b)/g, '');
    const mAmt = normForAmt.match(/\b(\d{1,2})\b/);
    const amt = mAmt ? Math.max(1, Math.min(15, parseInt(mAmt[1], 10))) : 1;

    if (/\b(cp|command\s+points?)\b/.test(norm) && (isMinus || isPlus || mAmt)) {
      return { action: 'cp', playerIdx, delta: isMinus ? -amt : amt };
    }
    if (/\b(primary|primaries)\b/.test(norm) && (isMinus || isPlus || mAmt)) {
      return { action: 'vp', kind: 'primary', playerIdx, delta: isMinus ? -amt : amt };
    }
    if (/\b(secondary|secondaries)\b/.test(norm) && (isMinus || isPlus || mAmt)) {
      return { action: 'vp', kind: 'secondary', playerIdx, delta: isMinus ? -amt : amt };
    }
    return null;
  }

  class ScoreboardController {
    constructor(opts) {
      this.container = opts.container;
      this.badgeEl = opts.badgeEl || null;
      this.getActiveBattleForgeArmy = opts.getActiveBattleForgeArmy || (() => null);
      this.getBattleForgeArmies = opts.getBattleForgeArmies || (() => []);
      this.getStratagemsForDetachment = opts.getStratagemsForDetachment || (() => []);
      this.getDetachmentsForFaction = opts.getDetachmentsForFaction || (() => []);
      this.getArmyTokens = opts.getArmyTokens || (() => []);
      this.onSendLosToArena = opts.onSendLosToArena || null;
      this.onSendLiveUnitToArena = opts.onSendLiveUnitToArena || null;
      this.getArmyWeapons = opts.getArmyWeapons || (() => []);
      this.getFactions = opts.getFactions || (() => ['Space Marines', 'Orks']);
      this.getFactionColor = opts.getFactionColor || (() => '#d4a64a');
      this.getShareBaseUrl = opts.getShareBaseUrl || (() => {
        if (typeof window !== 'undefined' && window.location && /^https?:$/i.test(window.location.protocol)) {
          return `${window.location.origin}${window.location.pathname}`;
        }
        return 'https://sil3ntazn.github.io/warhammer-40k-dice-calculator/';
      });
      this.onToast = opts.onToast || (() => {});
      this.game = this._load();
      this.history = this._loadHistory();
      this.tournaments = this._loadTournaments();
      this.activeTournamentId = this.tournaments[0] ? this.tournaments[0].id : null;
      this.subView = 'score'; // 'score' | 'map' | 'roller' | 'history'
      this.historyFilter = { faction: '', mission: '', query: '' };
      this.openHistoryNotesId = null;
      this.gameDayDraft = null;
      this.mobileFocus = 'both'; // 'both' | '0' | '1' (1-tap phone player focus switcher)
      this.mapCtrl = null;
      this.rollerCtrl = null;
      this._undoStack = [];
      this._inspectedCoreStrat = { 0: null, 1: null };
      this._expandedDetStrats = new Set();
      this._openDetDrawers = new Set();
      this._openRemDrawers = new Set();
      this._inspectedReminder = { 0: null, 1: null };
      this._hoverTipEl = null;
      this._lastDetStrats = { 0: [], 1: [] };
      this.timerRunning = false;
      this._timerId = null;
      this.giantClockOpen = false;
      this.giantClockFlipP2 = true;
      this._clockAnchorMs = 0;
      this._clockBaseElapsed = [
        Math.max(0, Number(this.game.players[0] && this.game.players[0].elapsedSec) || 0),
        Math.max(0, Number(this.game.players[1] && this.game.players[1].elapsedSec) || 0)
      ];
      this.liveSync = null;
      this.liveStatus = null;
      this._hasInitialLiveSync = false;
      this._suppressSyncBroadcast = false;
      this._secretOpen = false;
      this._secret = {
        0: { committed: false, revealed: false, choice: null },
        1: { committed: false, revealed: false, choice: null },
        myDraftFd: null,
        myDraftMode: null,
        lastRevealBanner: null
      };
      this._syncModalPrefs = {
        hostPermMode: 'shared',
        joinRole: 'guest',
        showOfflineQr: false
      };
      this.wakeLockWanted = false;
      this._wakeLockSentinel = null;
      this.voiceCallouts = false;
      this.voiceListening = false;
      this._voiceRecog = null;
      this._lastVoiceHeard = '';
      this._latestRemoteMapState = null;
      this._latestRemoteDiceRolls = [];
      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            if (this.wakeLockWanted) this._acquireWakeLock(true);
            if (this.timerRunning) this._tickClockOnce();
          }
        });
      }
      this._bindEvents();
      if (typeof document !== 'undefined') {
        this._onKeyDownEsc = (ev) => {
          if (ev.key === 'Escape' && this.giantClockOpen) {
            this.giantClockOpen = false;
            this.render();
          }
        };
        document.addEventListener('keydown', this._onKeyDownEsc);
      }
      this.render();
    }

    _loadHistory() {
      try {
        const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }

    _saveHistory(history = this.history) {
      try {
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
        return true;
      } catch {
        return false;
      }
    }

    _loadTournaments() {
      try {
        const raw = localStorage.getItem(TOURNAMENTS_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }

    _saveTournaments() {
      try { localStorage.setItem(TOURNAMENTS_STORAGE_KEY, JSON.stringify(this.tournaments)); } catch { /* ignore */ }
    }

    _getActiveTournament() {
      if (!Array.isArray(this.tournaments) || !this.tournaments.length) return null;
      return this.tournaments.find((t) => t.id === this.activeTournamentId) || this.tournaments[0];
    }

    _resolveEffectivePrimaryMission(pi) {
      const g = this.game;
      const p = g.players[pi];
      const opp = g.players[1 - pi];
      const curTwist = TWIST_DECK.find((t) => t.id === g.twistId) || TWIST_DECK[0];
      if (curTwist.mirrorsPrimary) {
        const pm = PRIMARY_MISSIONS.find((m) => m.id === g.mirroredPrimaryId) || PRIMARY_MISSIONS[0];
        return { mission: pm, tag: 'Mirrored' };
      }
      if (curTwist.swapsPrimary) {
        return { mission: resolvePrimaryMission(opp.forceDisposition, p.forceDisposition), tag: 'Swapped' };
      }
      return { mission: resolvePrimaryMission(p.forceDisposition, opp.forceDisposition), tag: '' };
    }

    _importScoreboardIntoTournamentRound(roundIdx) {
      const run = this._getActiveTournament();
      if (!run || !run.rounds || !run.rounds[roundIdx]) return;
      const g = this.game;
      const p1 = g.players[0];
      const p2 = g.players[1];
      const s1 = computePlayerScore(p1);
      const s2 = computePlayerScore(p2);
      const { mission: pm1, tag: pmTag } = this._resolveEffectivePrimaryMission(0);
      const dep = DEPLOYMENTS.find((d) => d.id === g.deploymentId);
      const metaBits = [dep ? dep.name : '', pmTag].filter(Boolean).join(' · ');
      const slot = run.rounds[roundIdx];
      slot.played = true;
      slot.oppFaction = p2.faction || 'Opponent';
      slot.oppName = p2.name && p2.name !== 'Player 2 (Defender)' ? p2.name : '';
      slot.mission = `${pm1.name}${metaBits ? ` (${metaBits})` : ''}`;
      slot.myVp = s1.total;
      slot.oppVp = s2.total;
      this._saveTournaments();
      this.render();
      this.onToast(`🏆 Imported Live Scoreboard (${s1.total}–${s2.total} vs ${slot.oppFaction}) into ${run.name} · Round ${slot.round}!`);
    }

    _saveCurrentMatchToHistory() {
      if (this.timerRunning) this._commitClockElapsed();
      const g = this.game;
      const p1 = g.players[0];
      const p2 = g.players[1];
      const s1 = computePlayerScore(p1);
      const s2 = computePlayerScore(p2);
      const { mission: pm1, tag: pmTag } = this._resolveEffectivePrimaryMission(0);
      const dep = DEPLOYMENTS.find((d) => d.id === g.deploymentId);
      const metaBits = [dep ? dep.name : '', pmTag].filter(Boolean).join(' · ');
      const p1Fd = FORCE_DISPOSITIONS.find((f) => f.id === p1.forceDisposition);
      const p2Fd = FORCE_DISPOSITIONS.find((f) => f.id === p2.forceDisposition);
      const tw = TWIST_DECK.find((t) => t.id === g.twistId);
      const rec = {
        id: g.gameDay?.id || `m-${Date.now()}`,
        date: new Date().toISOString().slice(0, 10),
        mission: `${pm1.name}${metaBits ? ` (${metaBits})` : ''}`,
        primaryMission: pm1.name,
        deployment: dep ? dep.name : '',
        twist: (tw && tw.id !== 'none') ? tw.name : '',
        round: g.round,
        p1Name: p1.name,
        p1Faction: p1.faction,
        p1Detachment: p1.detachment || '',
        p1Fd: p1Fd ? p1Fd.name : '',
        p1Primary: s1.primary,
        p1Secondary: s1.secondary,
        p1Painted: s1.painted,
        p1Total: s1.total,
        p1Cp: Number(p1.cp) || 0,
        p1ClockSec: Number(p1.elapsedSec != null ? p1.elapsedSec : p1.clockSec) || 0,
        p1Rounds: (p1.rounds || []).map((r) => (Number(r.primary) || 0) + (Number(r.secondary) || 0)),
        p2Name: p2.name,
        p2Faction: p2.faction,
        p2Detachment: p2.detachment || '',
        p2Fd: p2Fd ? p2Fd.name : '',
        p2Primary: s2.primary,
        p2Secondary: s2.secondary,
        p2Painted: s2.painted,
        p2Total: s2.total,
        p2Cp: Number(p2.cp) || 0,
        p2ClockSec: Number(p2.elapsedSec != null ? p2.elapsedSec : p2.clockSec) || 0,
        p2Rounds: (p2.rounds || []).map((r) => (Number(r.primary) || 0) + (Number(r.secondary) || 0)),
        notes: normalizeMatchNotes(g.matchNotes),
        armySnapshots: g.gameDay?.armies || g.matchArmies || []
      };
      const history = [rec, ...this.history.filter((entry) => entry.id !== rec.id)].slice(0, 200);
      if (!this._saveHistory(history)) {
        this.onToast('Could not save this match. Check available browser storage and try again.');
        return;
      }
      this.history = history;
      this.render();
      this.onToast(`💾 Saved match to Career History: ${p1.faction} ${s1.total} – ${s2.total} ${p2.faction}!`);
    }

    _pushUndo(game = this.game) {
      this._undoStack.push(JSON.parse(JSON.stringify(game)));
      if (this._undoStack.length > 15) this._undoStack.shift();
    }

    _undo() {
      if (this.isLiveSyncActive() && this.liveSync.role === 'spectator') {
        this.onToast('👁️ Spectator Mode is read-only.');
        return;
      }
      if (!this._undoStack.length) {
        this.onToast('Nothing to undo yet.');
        return;
      }
      // Preserve live running tournament chess clock elapsed time across Undo & re-anchor cleanly
      if (this.timerRunning) this._commitClockElapsed();
      const liveElapsed = [
        Math.max(0, Math.floor(Number(this.game.players[0] && this.game.players[0].elapsedSec) || 0)),
        Math.max(0, Math.floor(Number(this.game.players[1] && this.game.players[1].elapsedSec) || 0))
      ];
      const beforeUndo = this.game;
      this.game = this._undoStack.pop();
      if (this.game.gameDay?.id === beforeUndo.gameDay?.id) {
        if (beforeUndo.matchNotes !== undefined) this.game.matchNotes = beforeUndo.matchNotes;
        if (beforeUndo.noteDraft !== undefined || beforeUndo.matchNotes !== undefined) {
          this.game.noteDraft = beforeUndo.noteDraft;
        }
        if (this.game.gameDay && this.game.deploymentId === beforeUndo.deploymentId) {
          this.game.gameDay.mapState = beforeUndo.gameDay.mapState;
        }
      }
      if (this.timerRunning && Array.isArray(this.game.players) && this.game.players.length === 2) {
        this.game.players[0].elapsedSec = liveElapsed[0];
        this.game.players[1].elapsedSec = liveElapsed[1];
      }
      this._reanchorClock();
      this._save();
      this.render();
      this.onToast('↶ Undid last Scoreboard action.');
    }

    _load() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
        if (!raw) return createDefaultGameState();
        const parsed = JSON.parse(raw);
        if (!parsed || !Array.isArray(parsed.players) || parsed.players.length !== 2) return createDefaultGameState();
        const players = [normalizePlayer(parsed.players[0], 0), normalizePlayer(parsed.players[1], 1)];
        const pm1 = resolvePrimaryMission(players[0].forceDisposition, players[1].forceDisposition);
        return {
          ...createDefaultGameState(),
          ...parsed,
          primaryMissionId: pm1.id,
          players
        };
      } catch {
        return createDefaultGameState();
      }
    }

    _save(opts) {
      let saved = false;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.game));
        saved = true;
      } catch {
        // ignore storage quota errors
      }
      const o = opts || {};
      if (!o.localOnly && !this._suppressSyncBroadcast && this.isLiveSyncActive() && this.liveSync.role !== 'spectator') {
        this._broadcastLiveState();
      }
      return saved;
    }

    _startGameDay(form) {
      if (this.isLiveSyncActive()) {
        this.onToast('Leave the current Live Sync room before starting a new Game Day match.');
        return;
      }
      const fields = new FormData(form);
      const armyIds = [fields.get('army0'), fields.get('army1')];
      const armies = armyIds.map((id) => id ? this.getActiveBattleForgeArmy(id) : null);
      if (armies.some((army) => !army?.configuredUnits?.length)) {
        this.onToast('Choose two saved Battle Forge armies with units.');
        return;
      }
      const previous = this.game;
      const hasProgress = previous.gameDay || previous.round > 1 || (previous.log || []).length
        || previous.players.some((p) => p.rounds.some((r) => r.primary || r.secondary) || p.elapsedSec)
        || normalizeMatchNotes(previous.matchNotes).some(Boolean) || normalizeMatchNotes(previous.noteDraft).some(Boolean);
      if (hasProgress && !window.confirm('Start a fresh match and replace the active Scoreboard? Saved Match History stays available.')) return;
      if (this.timerRunning) this._commitClockElapsed();

      const game = createDefaultGameState();
      const deploymentId = fields.get('deployment');
      const twistId = fields.get('twist');
      const mirroredId = fields.get('mirrored');
      if (DEPLOYMENTS.some((item) => item.id === deploymentId)) game.deploymentId = deploymentId;
      if (TWIST_DECK.some((item) => item.id === twistId)) game.twistId = twistId;
      if (MIRRORED_PRIMARY_IDS.includes(mirroredId)) game.mirroredPrimaryId = mirroredId;
      armies.forEach((army, seat) => applyArmyToMatchPlayer(game.players[seat], army, fields.get(`disposition${seat}`)));
      game.primaryMissionId = resolvePrimaryMission(game.players[0].forceDisposition, game.players[1].forceDisposition).id;
      game.clockBudgetSec = previous.clockBudgetSec;
      game.liveUnits = armies.flatMap((army, seat) => buildGameDayUnitsFromArmy(army.configuredUnits).map((unit) => ({
        ...unit,
        seat,
        entryId: unit.uid,
        uid: `${seat}:${unit.uid}`
      })));
      game.liveUnitsArmyName = armies.map((army) => army.name).join(' vs ');
      game.gameDay = {
        id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        armies: armies.map(snapshotMatchArmy),
        mapTokens: window.W40K_TABLETOP_MAP.buildGameDayMapTokens(armyIds.map((id) => this.getArmyTokens(id)), game.deploymentId)
      };
      this.game = game;
      if (!this._save({ localOnly: true })) {
        this.game = previous;
        this.onToast('Could not save the new match. Check available browser storage and try again.');
        return;
      }
      this._pushUndo(previous);
      if (this.timerRunning) this._stopClockTicker();
      this._clockBaseElapsed = [0, 0];
      this._clockAnchorMs = 0;
      this.giantClockOpen = false;
      this._latestRemoteMapState = null;
      this._latestRemoteDiceRolls = [];
      this.gameDayDraft = null;
      this.subView = 'score';
      this.render();
      this.onToast('Game Day match started. Both rosters are ready in Map and Live Units.');
    }

    _previewGameDayMissions(form) {
      const twist = TWIST_DECK.find((item) => item.id === form.elements.twist.value);
      form.querySelector('[data-game-day-mirrored]').hidden = !twist?.mirrorsPrimary;
      const result = form.querySelector('output');
      if (!form.elements.army0.value || !form.elements.army1.value) {
        result.textContent = 'Choose both armies to see the Primary Missions.';
        return;
      }
      const dispositions = [0, 1].map((seat) =>
        form.elements[`disposition${seat}`].value
        || form.elements[`army${seat}`].selectedOptions[0].dataset.disposition
        || (seat === 0 ? 'take-and-hold' : 'purge-the-foe')
      );
      if (twist?.mirrorsPrimary) {
        result.textContent = `Shared Primary: ${form.elements.mirrored.selectedOptions[0].textContent}`;
        return;
      }
      const missions = [resolvePrimaryMission(...dispositions), resolvePrimaryMission(dispositions[1], dispositions[0])];
      if (twist?.swapsPrimary) missions.reverse();
      result.textContent = `Player 1: ${missions[0].name} · Player 2: ${missions[1].name}`;
    }

    _renderGameDaySetup(savedArmies) {
      const game = this.game;
      const armies = savedArmies.filter((army) => army.unitCount > 0);
      const armyOptions = armies.map((army) =>
        `<option value="${esc(army.id)}" data-disposition="${esc(army.forceDisposition)}">${esc(army.name)} · ${esc(army.faction)}</option>`
      ).join('');
      return `
        <section class="sb-game-day" aria-labelledby="sbGameDayTitle">
          <h2 id="sbGameDayTitle" class="card-title">Game Day Setup</h2>
          ${game.gameDay ? `
            <div class="sb-game-day-current">
              <span><strong>${esc(game.players[0].name)} vs ${esc(game.players[1].name)}</strong> · Round ${game.round}</span>
              <button type="button" class="btn btn-sm" data-sb-subview="score">Resume Match</button>
            </div>` : ''}
          ${!armies.length
            ? '<p>Save an army with units in Battle Forge to start a match.</p>'
            : `<form id="sbGameDayForm">
              <div class="sb-game-day-fields">
                ${[0, 1].map((seat) => `
                  <label>Player ${seat + 1} army <select name="army${seat}" required>
                    <option value="">Choose saved army</option>${armyOptions}
                  </select></label>
                  <label>Player ${seat + 1} Force Disposition <select name="disposition${seat}">
                    <option value="">Use army default</option>
                    ${FORCE_DISPOSITIONS.map((item) => `<option value="${esc(item.id)}">${esc(item.name)}</option>`).join('')}
                  </select></label>`).join('')}
                <label>Deployment <select name="deployment">
                  ${DEPLOYMENTS.map((item) => `<option value="${esc(item.id)}" ${item.id === game.deploymentId ? 'selected' : ''}>${esc(item.name)}</option>`).join('')}
                </select></label>
                <label>Twist <select name="twist">
                  ${TWIST_DECK.map((item) => `<option value="${esc(item.id)}">${esc(item.name)}</option>`).join('')}
                </select></label>
                <label data-game-day-mirrored hidden>Shared Primary Mission <select name="mirrored">
                  ${MIRRORED_PRIMARY_IDS.map((id) => `<option value="${esc(id)}">${esc(PRIMARY_MISSIONS.find((item) => item.id === id).name)}</option>`).join('')}
                </select></label>
              </div>
              <output aria-live="polite">Choose both armies to see the Primary Missions.</output>
              <button type="submit" class="btn btn-primary">Start New Match</button>
            </form>`}
        </section>`;
    }

    _renderMatchNotes() {
      const notes = normalizeMatchNotes(this.game.matchNotes);
      const count = notes.filter(Boolean).length;
      const hasDraft = Array.isArray(this.game.noteDraft);
      const draft = hasDraft ? notes.map((note, index) => this.game.noteDraft[index] ?? note) : notes;
      return `
        <section class="sb-match-notes" aria-labelledby="sbMatchNotesTitle">
          <h2 id="sbMatchNotesTitle" class="card-title" tabindex="-1">Match Notes</h2>
          <form id="sbMatchNotesForm">
            <p id="sbMatchNotesStatus" role="status">${hasDraft ? MATCH_NOTE_DRAFT_STATUS : `${count}/5 rounds saved. Notes stay on this device and are included when you save the match to history.`}</p>
            <div class="sb-game-day-fields">
              ${draft.map((note, index) => `<label>Round ${index + 1}
                <textarea name="round${index}" rows="2" maxlength="500">${esc(note)}</textarea></label>`).join('')}
            </div>
            <button type="submit" class="btn btn-sm btn-primary">Save Notes</button>
          </form>
        </section>`;
    }

    _setDeployment(deploymentId) {
      const gameDay = this.game.gameDay;
      if (gameDay) window.W40K_TABLETOP_MAP.updateGameDayDeployment(gameDay, gameDay.mapState, deploymentId);
      this.game.deploymentId = deploymentId;
    }

    // ==================== LIVE PHONE-TO-PHONE SYNC & OFFLINE QR SNAPSHOT ====================

    _getLiveSyncLib() {
      if (typeof window !== 'undefined' && window.W40K_LIVE_SYNC) return window.W40K_LIVE_SYNC;
      if (typeof require === 'function') {
        try { return require('./live-sync.js'); } catch { return null; }
      }
      return null;
    }

    _getSnapshotRefs() {
      return {
        deployments: DEPLOYMENTS,
        twists: TWIST_DECK,
        forceDispositions: FORCE_DISPOSITIONS,
        secondaries: SECONDARY_DECK,
        primaryMissions: PRIMARY_MISSIONS
      };
    }

    _copyTextWithFallback(txt, okMsg, failMsg) {
      const str = String(txt || '');
      const fallback = () => {
        try {
          const ta = document.createElement('textarea');
          ta.value = str;
          ta.setAttribute('readonly', '');
          ta.style.cssText = 'position:fixed;opacity:0;left:-9999px;top:0;';
          document.body.appendChild(ta);
          ta.select();
          ta.setSelectionRange(0, str.length);
          const ok = document.execCommand && document.execCommand('copy');
          document.body.removeChild(ta);
          this.onToast(ok ? okMsg : (failMsg || '⚠️ Could not copy automatically — tap and hold to copy.'));
        } catch {
          this.onToast(failMsg || '⚠️ Could not copy automatically — tap and hold to copy.');
        }
      };
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(str).then(() => this.onToast(okMsg)).catch(fallback);
      } else {
        fallback();
      }
    }

    isLiveSyncActive() {
      return Boolean(this.liveSync && !this.liveSync.destroyed);
    }

    getLiveJoinUrl(roleOverride) {
      if (!this.isLiveSyncActive()) return `${this.getShareBaseUrl()}?v=scoreboard`;
      const base = this.getShareBaseUrl();
      const role = roleOverride === 'spectator' ? '&role=spectator' : '';
      return `${base}?v=scoreboard&room=${encodeURIComponent(this.liveSync.roomCode)}${role}`;
    }

    getSnapshotUrl() {
      const lib = this._getLiveSyncLib();
      const base = this.getShareBaseUrl();
      if (!lib || typeof lib.encodeScoreboardSnapshot !== 'function') return `${base}?v=scoreboard`;
      this._commitClockElapsed();
      const enc = lib.encodeScoreboardSnapshot(this.game, this._getSnapshotRefs());
      return enc ? `${base}?v=scoreboard&sbs=${encodeURIComponent(enc)}` : `${base}?v=scoreboard`;
    }

    importSnapshotEncoded(encoded) {
      const lib = this._getLiveSyncLib();
      if (!lib || typeof lib.decodeScoreboardSnapshot !== 'function') return false;
      const snap = lib.decodeScoreboardSnapshot(encoded, this._getSnapshotRefs());
      if (!snap || !Array.isArray(snap.players) || snap.players.length !== 2) {
        this.onToast('⚠️ Could not decode Scoreboard QR snapshot.');
        return false;
      }
      this._pushUndo();
      if (this.timerRunning) this._stopClockTicker();
      const players = [normalizePlayer(snap.players[0], 0), normalizePlayer(snap.players[1], 1)];
      const pm1 = resolvePrimaryMission(players[0].forceDisposition, players[1].forceDisposition);
      this.game = {
        ...createDefaultGameState(),
        ...snap,
        primaryMissionId: pm1.id,
        players,
        log: [`📷 Imported Scoreboard snapshot (Rd ${snap.round})`]
      };
      this._clockBaseElapsed = [players[0].elapsedSec || 0, players[1].elapsedSec || 0];
      this._save();
      this.render();
      const s0 = computePlayerScore(players[0]);
      const s1 = computePlayerScore(players[1]);
      this.onToast(`📷 Loaded Scoreboard snapshot! Rd ${this.game.round} · ${s0.total}–${s1.total} VP`);
      return true;
    }

    _canEditSeat(pi, silent) {
      if (!this.isLiveSyncActive()) return true;
      if (this.liveSync.role === 'spectator') {
        if (!silent) this.onToast('👁️ Spectator Mode is read-only — leave room or rejoin as Opponent to edit.');
        return false;
      }
      if (this.liveSync.permMode === 'seats') {
        const mySeat = this.liveSync.role === 'host' ? 0 : 1;
        if (pi !== mySeat) {
          if (!silent) this.onToast(`🔒 Seat-Locked Mode: Player ${pi + 1} controls their own card (Host can toggle Shared Control anytime).`);
          return false;
        }
      }
      return true;
    }

    _canEditGlobal(allowGuestActiveTurn, silent) {
      if (!this.isLiveSyncActive()) return true;
      if (this.liveSync.role === 'spectator') {
        if (!silent) this.onToast('👁️ Spectator Mode is read-only.');
        return false;
      }
      if (this.liveSync.permMode === 'seats' && this.liveSync.role !== 'host') {
        if (allowGuestActiveTurn && this.game.activePlayer === 1) return true;
        if (!silent) this.onToast('🔒 Seat-Locked Mode: Host controls mission & round settings (or switch to Shared Control).');
        return false;
      }
      return true;
    }

    _buildSyncPayloadGame() {
      const g = this.game;
      return {
        round: g.round,
        phaseIdx: g.phaseIdx,
        activePlayer: g.activePlayer,
        clockBudgetSec: Number(g.clockBudgetSec) || 0,
        deploymentId: g.deploymentId,
        twistId: g.twistId,
        mirroredPrimaryId: g.mirroredPrimaryId,
        primaryMissionId: g.primaryMissionId,
        missionName: g.missionName,
        players: g.players.map((p) => {
          const copy = { ...p };
          delete copy.detachmentStratagems; // resolved locally from Codex on each phone (saves ~10 KB/msg!)
          return copy;
        }),
        log: (g.log || []).slice(0, 30)
      };
    }

    _getClockMeta() {
      this._commitClockElapsed();
      return {
        running: Boolean(this.timerRunning),
        activePlayer: this.game.activePlayer === 1 ? 1 : 0,
        anchorEpochMs: this._clockAnchorMs || Date.now(),
        baseElapsed: [
          Math.max(0, Math.floor(Number(this.game.players[0] && this.game.players[0].elapsedSec) || 0)),
          Math.max(0, Math.floor(Number(this.game.players[1] && this.game.players[1].elapsedSec) || 0))
        ]
      };
    }

    _broadcastLiveState() {
      if (!this.isLiveSyncActive() || this.liveSync.role === 'spectator') return;
      this.liveSync.broadcastState(this._buildSyncPayloadGame(), this._getClockMeta());
    }

    _applyRemoteState(payload) {
      if (!payload || !payload.game || !Array.isArray(payload.game.players) || payload.game.players.length !== 2) return;
      const incoming = payload.game;
      const inP0 = normalizePlayer(incoming.players[0], 0);
      const inP1 = normalizePlayer(incoming.players[1], 1);

      let nextPlayers = [inP0, inP1];
      if (this.isLiveSyncActive() && this.liveSync.permMode === 'seats') {
        const isTurnAdvance = (Number(incoming.round) || 1) !== (Number(this.game.round) || 1)
          || (incoming.activePlayer !== this.game.activePlayer);
        const isFreshReset = Number(incoming.round) === 1 && Number(incoming.phaseIdx) === 0
          && (incoming.log || []).length === 0
          && inP0.rounds.every((r) => !r.primary && !r.secondary)
          && inP1.rounds.every((r) => !r.primary && !r.secondary);
        const isRevealSync = (incoming.log || []).some((ln) => String(ln).includes('Simultaneous Reveal'))
          && !(this.game.log || []).some((ln) => String(ln).includes('Simultaneous Reveal'));
        if (this.liveSync.role === 'host' && payload.senderRole === 'guest' && !isTurnAdvance) {
          // Preserve Host's P1 card while accepting Guest's P2 edits
          nextPlayers = [this.game.players[0], inP1];
        } else if (this.liveSync.role === 'guest' && payload.senderRole === 'host' && this._hasInitialLiveSync && !isTurnAdvance && !isFreshReset && !isRevealSync) {
          // After initial join sync, preserve Guest's P2 edits against simultaneous Host P1 taps
          nextPlayers = [inP0, this.game.players[1]];
        }
      }
      this._hasInitialLiveSync = true;

      const pm1 = resolvePrimaryMission(nextPlayers[0].forceDisposition, nextPlayers[1].forceDisposition);
      const preservedLiveUnits = Array.isArray(this.game && this.game.liveUnits) ? this.game.liveUnits : [];
      const preservedLiveUnitsArmy = (this.game && this.game.liveUnitsArmyName) || '';
      this.game = {
        ...createDefaultGameState(),
        ...incoming,
        primaryMissionId: pm1.id,
        players: nextPlayers,
        liveUnits: preservedLiveUnits,
        liveUnitsArmyName: preservedLiveUnitsArmy,
        gameDay: this.game.gameDay,
        matchNotes: this.game.matchNotes,
        noteDraft: this.game.noteDraft,
        matchArmies: this.game.matchArmies,
        log: Array.isArray(incoming.log) ? incoming.log.slice(0, 50) : (this.game.log || [])
      };

      if (payload.clock) {
        this._applyRemoteClock(payload.clock);
      } else {
        this._clockBaseElapsed = [
          Math.max(0, Number(this.game.players[0].elapsedSec) || 0),
          Math.max(0, Number(this.game.players[1].elapsedSec) || 0)
        ];
      }

      this._suppressSyncBroadcast = true;
      try {
        this._save({ localOnly: true });
      } finally {
        this._suppressSyncBroadcast = false;
      }

      this._renderIfOnScoreTab();
    }

    _renderIfOnScoreTab() {
      this._syncBadge();
      this._refreshLiveSyncModalIfOpen();
      // Never destroy/remount active Map canvas, 120-D6 Roller tray, or History inputs when remote sync updates arrive!
      if (this.subView === 'score') {
        this._renderPreservingFocus();
      }
    }

    _renderPreservingFocus() {
      let activeSelector = null;
      let savedVal = null;
      let selStart = null;
      let selEnd = null;
      if (typeof document !== 'undefined' && this.container && document.activeElement && this.container.contains(document.activeElement)) {
        const ae = document.activeElement;
        if (ae.tagName === 'INPUT' && (ae.type === 'text' || ae.type === 'search' || !ae.type)) {
          if (ae.id) activeSelector = `#${ae.id}`;
          else if (ae.dataset && ae.dataset.sbPname !== undefined) activeSelector = `[data-sb-pname="${ae.dataset.sbPname}"]`;
          savedVal = ae.value;
          selStart = ae.selectionStart;
          selEnd = ae.selectionEnd;
        }
      }
      this.render();
      if (activeSelector && this.container) {
        const restored = this.container.querySelector(activeSelector);
        if (restored && typeof restored.focus === 'function') {
          if (savedVal !== null && restored.value !== savedVal) restored.value = savedVal;
          restored.focus({ preventScroll: true });
          try {
            if (selStart !== null && selEnd !== null) restored.setSelectionRange(selStart, selEnd);
          } catch { /* ignore */ }
        }
      }
    }

    hostLiveRoom(opts) {
      const lib = this._getLiveSyncLib();
      if (!lib || !lib.LiveSyncSession) {
        this.onToast('⚠️ Live Sync module not loaded.');
        return null;
      }
      const o = opts || {};
      const permMode = o.permMode === 'seats' ? 'seats' : 'shared';
      this._syncModalPrefs.hostPermMode = permMode;
      this._startLiveSession({
        roomCode: o.roomCode ? lib.normalizeRoomCode(o.roomCode) : lib.generateRoomCode(),
        role: 'host',
        permMode,
        peerName: (this.game.players[0] && this.game.players[0].name) || 'Host (P1)',
        disableNetwork: Boolean(o.disableNetwork)
      });
      if (typeof window !== 'undefined' && window.innerWidth <= 960 && permMode === 'seats') {
        this.mobileFocus = '0';
      }
      this.onToast(`📡 Live Room ${this.liveSync.roomCode} created! Have your opponent scan the QR code.`);
      this.render();
      this._refreshLiveSyncModalIfOpen();
      return this.liveSync.roomCode;
    }

    joinLiveRoom(roomCode, opts) {
      const lib = this._getLiveSyncLib();
      if (!lib || !lib.LiveSyncSession) {
        this.onToast('⚠️ Live Sync module not loaded.');
        return false;
      }
      const norm = lib.normalizeRoomCode(roomCode);
      if (!norm) {
        this.onToast('⚠️ Enter a valid Room Code (e.g. K4RT-9M) or paste a join link.');
        return false;
      }
      const o = opts || {};
      const role = o.role === 'spectator' ? 'spectator' : 'guest';
      this._syncModalPrefs.joinRole = role;
      this._startLiveSession({
        roomCode: norm,
        role,
        permMode: 'shared',
        peerName: role === 'spectator' ? 'Spectator' : ((this.game.players[1] && this.game.players[1].name) || 'Opponent (P2)'),
        disableNetwork: Boolean(o.disableNetwork)
      });
      if (typeof window !== 'undefined' && window.innerWidth <= 960 && role === 'guest') {
        this.mobileFocus = '1';
      }
      this.onToast(`🔗 Connecting to Live Room ${norm}${role === 'spectator' ? ' (Spectator)' : ''}…`);
      this.render();
      this._refreshLiveSyncModalIfOpen();
      return true;
    }

    leaveLiveRoom() {
      if (this.liveSync) {
        const code = this.liveSync.roomCode;
        this.liveSync.destroy();
        this.liveSync = null;
        this.liveStatus = null;
        this._hasInitialLiveSync = false;
        this._secretOpen = false;
        this._resetSecretStateLocal();
        // Clean ?room= and &role= from URL bar so refreshing later doesn't unexpectedly rejoin an ended room
        if (typeof window !== 'undefined' && window.location && window.history && typeof window.history.replaceState === 'function') {
          try {
            const url = new URL(window.location.href);
            if (url.searchParams.has('room') || url.searchParams.has('role')) {
              url.searchParams.delete('room');
              url.searchParams.delete('role');
              window.history.replaceState({}, '', url.pathname + (url.searchParams.toString() ? `?${url.searchParams.toString()}` : '') + url.hash);
            }
          } catch { /* ignore on file:// */ }
        }
        this._renderIfOnScoreTab();
        this.onToast(`🔌 Left Live Room ${code}. Your match stays saved locally!`);
      }
    }

    _startLiveSession(cfg) {
      const lib = this._getLiveSyncLib();
      if (this.liveSync) {
        this.liveSync.destroy();
        this.liveSync = null;
      }
      if (cfg.role === 'spectator' && this.voiceListening) {
        this.voiceListening = false;
        try { if (this._voiceRecog) this._voiceRecog.stop(); } catch { /* ignore */ }
        this._voiceRecog = null;
      }
      this._hasInitialLiveSync = false;
      this._resetSecretStateLocal();
      let prevPeerCount = 0;

      const session = new lib.LiveSyncSession({
        roomCode: cfg.roomCode,
        role: cfg.role,
        permMode: cfg.permMode,
        peerName: cfg.peerName,
        disableNetwork: cfg.disableNetwork,
        onStatus: (st) => {
          this.liveStatus = st;
          this._renderIfOnScoreTab();
        },
        onPeerChange: (st) => {
          this.liveStatus = st;
          if (st.peerCount > prevPeerCount) {
            triggerHaptic([15, 40, 20]);
            const newest = st.peers[st.peers.length - 1];
            const who = newest ? `${newest.name}${newest.role === 'spectator' ? ' (Spectator)' : ''}` : 'Opponent';
            this.onToast(`🟢 ${who} connected to Room ${st.roomCode}!`);
          } else if (st.peerCount < prevPeerCount && prevPeerCount > 0) {
            this.onToast(`📡 A device disconnected from Room ${st.roomCode} (auto-reconnect ready).`);
          }
          prevPeerCount = st.peerCount;
          this._renderIfOnScoreTab();
        },
        onSyncRequest: () => {
          if (this.liveSync && this.liveSync.role === 'host') {
            this._broadcastLiveState();
            const day = this.game.gameDay;
            const mapState = day
              ? (day.mapState || { deploymentId: this.game.deploymentId, terrainId: 'gw-1', tokens: day.mapTokens })
              : this.mapCtrl?.state;
            if (mapState) this.liveSync.broadcastMapState(mapState);
          }
        },
        onRemoteState: (payload) => {
          this._applyRemoteState(payload);
        },
        onRemoteMapState: (payload) => {
          if (!payload || !payload.map) return;
          this._latestRemoteMapState = payload.map;
          if (this.subView === 'map' && this.mapCtrl && typeof this.mapCtrl.applyRemoteState === 'function') {
            this.mapCtrl.applyRemoteState(payload.map);
          } else if (!this.game.gameDay) {
            try { localStorage.setItem('w40k_11th_tabletop_map_v1', JSON.stringify(payload.map)); } catch { /* ignore */ }
          }
        },
        onRemoteDiceRoll: (payload) => {
          if (!payload || !payload.roll) return;
          this._latestRemoteDiceRolls.unshift(payload);
          if (this._latestRemoteDiceRolls.length > 5) this._latestRemoteDiceRolls.length = 5;
          if (this.rollerCtrl && typeof this.rollerCtrl.applyRemoteRoll === 'function') {
            this.rollerCtrl.applyRemoteRoll(payload);
          }
          const r = payload.roll;
          this.onToast(`🎲 ${payload.senderName || 'Opponent'} (${r.step}): ${r.summary}`);
        },
        onSecretEvent: (msg) => {
          this._handleSecretEvent(msg);
        }
      });

      this.liveSync = session;
      this.liveStatus = session.getStatusSnapshot();
      session.start();
    }

    // ---- Secret 11th Ed Force Disposition & Secondary Mode Simultaneous Reveal ----

    _resetSecretStateLocal() {
      this._secret = {
        0: { committed: false, revealed: false, choice: null },
        1: { committed: false, revealed: false, choice: null },
        myDraftFd: null,
        myDraftMode: null,
        lastRevealBanner: null
      };
    }

    _getMySecretSeat() {
      if (!this.isLiveSyncActive()) return 0;
      return this.liveSync.role === 'guest' ? 1 : 0;
    }

    _commitSecretChoice(fdId, secMode) {
      if (!this.isLiveSyncActive() || this.liveSync.role === 'spectator') return;
      const seat = this._getMySecretSeat();
      const normFd = normalizeDispositionId(fdId);
      const normMode = secMode === 'fixed' ? 'fixed' : 'tactical';
      const choice = { fd: normFd, mode: normMode };
      this._secret[seat] = { committed: true, revealed: false, choice };
      this._secret.lastRevealBanner = null;
      this.liveSync.sendSecretCommit(seat, `${normFd.length}:${normMode.length}:${Date.now()}`);
      this.onToast(`🔒 Secret Force Disposition locked in! Waiting for Player ${2 - seat}…`);
      // If the other seat already committed, immediately trigger reveal!
      if (this._secret[1 - seat].committed) {
        this._sendMySecretReveal();
      }
      this.render();
    }

    _sendMySecretReveal() {
      if (!this.isLiveSyncActive()) return;
      const seat = this._getMySecretSeat();
      const mine = this._secret[seat];
      if (!mine || !mine.committed || !mine.choice || mine.revealed) return;
      mine.revealed = true;
      this.liveSync.sendSecretReveal(seat, mine.choice);
      this._tryFinalizeSecretReveal();
    }

    _handleSecretEvent(msg) {
      if (!msg || !this.isLiveSyncActive()) return;
      if (msg.type === 'secret_reset') {
        this._resetSecretStateLocal();
        this._renderIfOnScoreTab();
        return;
      }
      const seat = msg.seat === 1 ? 1 : 0;
      if (msg.type === 'secret_commit') {
        this._secret[seat].committed = true;
        this._secretOpen = true;
        const mySeat = this._getMySecretSeat();
        if (this._secret[mySeat].committed && this._secret[mySeat].choice) {
          this._sendMySecretReveal();
        } else {
          this.onToast(`🕵️ Player ${seat + 1} locked in their Secret Force Disposition! Lock yours in to reveal.`);
        }
        this._renderIfOnScoreTab();
      } else if (msg.type === 'secret_reveal' && msg.choice) {
        this._secret[seat] = {
          committed: true,
          revealed: true,
          choice: {
            fd: normalizeDispositionId(msg.choice.fd),
            mode: msg.choice.mode === 'fixed' ? 'fixed' : 'tactical'
          }
        };
        const mySeat = this._getMySecretSeat();
        if (this._secret[mySeat].committed && !this._secret[mySeat].revealed) {
          this._sendMySecretReveal();
        }
        this._tryFinalizeSecretReveal();
        this._renderIfOnScoreTab();
      }
    }

    _tryFinalizeSecretReveal() {
      const s0 = this._secret[0];
      const s1 = this._secret[1];
      if (!s0.revealed || !s1.revealed || !s0.choice || !s1.choice) return;
      this._pushUndo();
      this.game.players[0].forceDisposition = s0.choice.fd;
      this.game.players[0].secondaryMode = s0.choice.mode;
      this.game.players[0].activeSecondaries = [];
      this.game.players[1].forceDisposition = s1.choice.fd;
      this.game.players[1].secondaryMode = s1.choice.mode;
      this.game.players[1].activeSecondaries = [];

      const pm0 = resolvePrimaryMission(s0.choice.fd, s1.choice.fd);
      const pm1 = resolvePrimaryMission(s1.choice.fd, s0.choice.fd);
      this.game.primaryMissionId = pm0.id;

      const fd0 = FORCE_DISPOSITIONS.find((d) => d.id === s0.choice.fd) || FORCE_DISPOSITIONS[0];
      const fd1 = FORCE_DISPOSITIONS.find((d) => d.id === s1.choice.fd) || FORCE_DISPOSITIONS[0];
      this._secret.lastRevealBanner = {
        p0Name: this.game.players[0].name,
        p0Fd: `${fd0.icon} ${fd0.name}`,
        p0Mode: s0.choice.mode === 'fixed' ? 'Fixed' : 'Tactical',
        p0Prim: pm0.name,
        p1Name: this.game.players[1].name,
        p1Fd: `${fd1.icon} ${fd1.name}`,
        p1Mode: s1.choice.mode === 'fixed' ? 'Fixed' : 'Tactical',
        p1Prim: pm1.name
      };
      this._pushLog(`🕵️ Simultaneous Reveal: ${this.game.players[0].name} [${fd0.name} / ${this._secret.lastRevealBanner.p0Mode}] → ${pm0.name}  vs  ${this.game.players[1].name} [${fd1.name} / ${this._secret.lastRevealBanner.p1Mode}] → ${pm1.name}`);
      // Clear locks so players can run another reveal on a new game
      this._secret[0] = { committed: false, revealed: false, choice: null };
      this._secret[1] = { committed: false, revealed: false, choice: null };
      // Host broadcasts authoritative merged game state; Guest saves locally
      this._save({ localOnly: this.isLiveSyncActive() && this.liveSync.role !== 'host' });
      triggerHaptic([20, 40, 30]);
      this.onToast(`🕵️ Simultaneous Reveal! P1: ${fd0.name} (${pm0.name}) vs P2: ${fd1.name} (${pm1.name})`);
    }

    openLiveSyncModal() {
      if (typeof document === 'undefined') return;
      const modal = document.getElementById('sbLiveSyncModal');
      if (!modal) return;
      this._renderLiveSyncModal();
      modal.classList.add('open');
    }

    _refreshLiveSyncModalIfOpen() {
      if (typeof document === 'undefined') return;
      const modal = document.getElementById('sbLiveSyncModal');
      if (modal && modal.classList.contains('open')) {
        this._renderLiveSyncModal();
      }
    }

    _renderLiveSyncModal() {
      if (typeof document === 'undefined') return;
      const body = document.getElementById('sbLiveSyncModalBody');
      if (!body) return;
      const active = this.isLiveSyncActive();
      const st = active ? (this.liveStatus || this.liveSync.getStatusSnapshot()) : null;
      const QR = typeof window !== 'undefined' ? window.W40K_QR : null;
      const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

      const transportMeta = (t) => {
        if (t === 'p2p') return { cls: 'ok', text: '⚡ Direct Phone-to-Phone (WebRTC P2P)' };
        if (t === 'mqtt') return { cls: 'ok', text: '📡 Live Cloud Relay (WSS · Auto-upgrading to P2P)' };
        if (t === 'https') return { cls: 'ok', text: '🔒 Port-443 HTTPS Relay (Firewall-Safe)' };
        if (t === 'local') return { cls: 'ok', text: '🖥️ Local Device Tab Sync' };
        return { cls: 'warn', text: '🔄 Connecting / Reconnecting…' };
      };

      const renderOfflineSnapshotBlock = () => {
        if (!this._syncModalPrefs.showOfflineQr) {
          return `
            <div class="sb-sync-offline-row">
              <div>
                <strong>📷 Offline Basement Fallback (Zero Cell Signal)</strong>
                <div class="sb-sync-sub">Transfer the full current score, round, CP, Force Dispositions &amp; active cards via an offline QR code — works in Airplane Mode!</div>
              </div>
              <button type="button" id="btnSbGenOfflineQr" class="btn btn-sm">📷 Generate Score QR</button>
            </div>
          `;
        }
        const snapUrl = this.getSnapshotUrl();
        const snapQr = QR && typeof QR.renderQRSvg === 'function' ? QR.renderQRSvg(snapUrl, { size: 204 }) : null;
        return `
          <div class="sb-sync-offline-open">
            <div class="sb-sync-head-row">
              <strong>📷 Offline Scoreboard Snapshot QR (Zero Internet Needed)</strong>
              <button type="button" id="btnSbHideOfflineQr" class="btn btn-xs">Hide</button>
            </div>
            <div class="qr-stage" style="margin:8px 0;">
              ${snapQr ? `<div class="qr-card-frame">${snapQr.svg}</div><div class="qr-meta-pill">Offline ISO QR · Version ${snapQr.version} (${snapQr.byteLength} bytes)</div>` : `<div class="qr-too-long-note">Use Copy Snapshot Link below.</div>`}
            </div>
            <div class="army-io-url-row">
              <input type="text" readonly value="${esc(snapUrl)}" aria-label="Offline Snapshot URL" />
              <button type="button" id="btnSbCopySnapUrl" class="btn btn-sm btn-primary">📋 Copy Snapshot</button>
            </div>
          </div>
        `;
      };

      if (active && st) {
        const joinUrl = this.getLiveJoinUrl('guest');
        const specUrl = this.getLiveJoinUrl('spectator');
        const qrRes = QR && typeof QR.renderQRSvg === 'function' ? QR.renderQRSvg(joinUrl, { size: 220 }) : null;
        const tm = transportMeta(st.transport);
        const totalDevices = 1 + (st.peerCount || 0);

        body.innerHTML = `
          <div class="sb-sync-modal-grid">
            <section class="sb-sync-card sb-sync-live-card">
              <div class="sb-sync-head-row">
                <div>
                  <span class="sb-sync-pill ${tm.cls}">${tm.text}</span>
                  <div class="sb-sync-code-big">Room Code: <code>${esc(st.roomCode)}</code></div>
                </div>
                <div class="sb-sync-devices-badge ${st.peerCount > 0 ? 'has-peer' : ''}">
                  ${st.peerCount > 0 ? `🟢 ${totalDevices} Phones Linked` : '⏳ Waiting for Opponent…'}
                </div>
              </div>

              <div class="sb-sync-peers-list">
                <span class="sb-sync-peer-chip is-me">📱 You (${st.role === 'host' ? 'Host · P1' : (st.role === 'spectator' ? 'Spectator' : 'Opponent · P2')})</span>
                ${(st.peers || []).map((pr) => `
                  <span class="sb-sync-peer-chip">🟢 ${esc(pr.name)} (${pr.role === 'host' ? 'Host' : (pr.role === 'spectator' ? 'Spectator' : 'P2')})${pr.p2p ? ' ⚡P2P' : ''}</span>
                `).join('')}
              </div>

              ${st.role === 'host' ? `
                <div class="sb-sync-mode-bar">
                  <span class="sb-mini-lbl">Table Control Mode:</span>
                  <button type="button" class="preset-pill ${st.permMode === 'shared' ? 'active-pill' : ''}" data-sb-live-perm="shared">🤝 Shared Control</button>
                  <button type="button" class="preset-pill ${st.permMode === 'seats' ? 'active-pill' : ''}" data-sb-live-perm="seats">🔒 Seat-Locked (P1 / P2)</button>
                </div>
              ` : `
                <div class="sb-sync-sub" style="margin-top:6px;">
                  ${st.role === 'spectator'
                    ? '👁️ You are in <strong>Read-Only Spectator Mode</strong> — scores, phases &amp; clocks update automatically.'
                    : (st.permMode === 'seats'
                      ? '🔒 <strong>Seat-Locked Mode:</strong> You control <strong>Player 2</strong> &amp; pass turn on your active turn.'
                      : '🤝 <strong>Shared Control Mode:</strong> Both phones can tap VP, CP, Secondaries, Phases &amp; Clock.')}
                </div>
              `}

              <div class="qr-stage">
                ${qrRes ? `<div class="qr-card-frame">${qrRes.svg}</div><div class="qr-meta-pill">Have opponent point their phone camera here — joins automatically!</div>` : ''}
              </div>

              <div class="army-io-url-row">
                <input type="text" id="inpSbLiveJoinUrl" readonly value="${esc(joinUrl)}" aria-label="Live Room Join URL" />
                <button type="button" id="btnSbCopyRoomCode" class="btn btn-sm">📋 Code</button>
                <button type="button" id="btnSbCopyJoinUrl" class="btn btn-sm btn-primary">🔗 Copy Join Link</button>
                ${canNativeShare ? `<button type="button" id="btnSbShareJoinUrl" class="btn btn-sm">📤 Share</button>` : ''}
              </div>

              <div class="sb-sync-footer-actions">
                <button type="button" id="btnSbCopySpecUrl" class="btn btn-xs">👁️ Copy Spectator Link (Read-Only)</button>
                <button type="button" id="btnSbForceResync" class="btn btn-xs">🔄 Re-Sync Now</button>
                <button type="button" id="btnSbOpenSecretFromModal" class="btn btn-xs btn-primary">🕵️ Secret Force Disposition Reveal</button>
                <button type="button" id="btnSbLeaveLiveRoom" class="btn btn-xs bf-rm-btn">✕ Disconnect Room</button>
              </div>
            </section>

            <section class="sb-sync-card">
              ${renderOfflineSnapshotBlock()}
            </section>
          </div>
        `;
      } else {
        body.innerHTML = `
          <div class="sb-sync-modal-grid">
            <section class="sb-sync-card">
              <div class="sb-sync-head-row">
                <strong>📡 Host a Live Match (Show QR Code)</strong>
                <span class="bf-pts-badge">Zero Login · 5G &amp; Wi-Fi</span>
              </div>
              <p class="sb-sync-sub">Start a live room on your phone and let your opponent scan the QR code. VP, CP, Phases, Chess Clock, Stratagems, Battle-shock &amp; Secret Force Dispositions sync in real time!</p>
              <div class="sb-sync-mode-bar" style="margin:8px 0 10px;">
                <span class="sb-mini-lbl">Control Mode:</span>
                <button type="button" class="preset-pill ${this._syncModalPrefs.hostPermMode === 'shared' ? 'active-pill' : ''}" data-sb-host-pref="shared">🤝 Shared Control</button>
                <button type="button" class="preset-pill ${this._syncModalPrefs.hostPermMode === 'seats' ? 'active-pill' : ''}" data-sb-host-pref="seats">🔒 Seat-Locked (P1 / P2)</button>
              </div>
              <button type="button" id="btnSbStartHostRoom" class="btn btn-primary" style="width:100%;justify-content:center;">📡 Create Live Room &amp; Show QR Code</button>
            </section>

            <section class="sb-sync-card">
              <div class="sb-sync-head-row">
                <strong>🔗 Join Opponent's Room</strong>
                <span class="bf-pts-badge">Code or Link</span>
              </div>
              <p class="sb-sync-sub">Enter the 6-character code shown on your opponent's phone (or paste their join link directly):</p>
              <div class="sb-sync-join-row">
                <input type="text" id="inpSbJoinRoomCode" class="sb-sync-code-inp" placeholder="e.g. K4RT-9M" autocomplete="off" autocapitalize="characters" spellcheck="false" aria-label="Opponent Room Code or Join Link" />
                <button type="button" id="btnSbJoinLiveRoom" class="btn btn-primary">🔗 Connect</button>
              </div>
              <div class="sb-sync-mode-bar" style="margin-top:8px;">
                <span class="sb-mini-lbl">Join As:</span>
                <button type="button" class="preset-pill ${this._syncModalPrefs.joinRole === 'guest' ? 'active-pill' : ''}" data-sb-join-role="guest">⚔️ Opponent (P2)</button>
                <button type="button" class="preset-pill ${this._syncModalPrefs.joinRole === 'spectator' ? 'active-pill' : ''}" data-sb-join-role="spectator">👁️ Spectator (Read-Only)</button>
              </div>
            </section>

            <section class="sb-sync-card">
              ${renderOfflineSnapshotBlock()}
            </section>
          </div>
        `;
      }

      // Bind modal interactions cleanly (re-bound per render on fresh DOM inside #sbLiveSyncModalBody)
      const copyStr = (txt, msg) => this._copyTextWithFallback(txt, msg);

      body.querySelectorAll('[data-sb-host-pref]').forEach((b) => {
        b.addEventListener('click', () => {
          this._syncModalPrefs.hostPermMode = b.dataset.sbHostPref === 'seats' ? 'seats' : 'shared';
          this._renderLiveSyncModal();
        });
      });
      body.querySelectorAll('[data-sb-join-role]').forEach((b) => {
        b.addEventListener('click', () => {
          this._syncModalPrefs.joinRole = b.dataset.sbJoinRole === 'spectator' ? 'spectator' : 'guest';
          this._renderLiveSyncModal();
        });
      });
      body.querySelectorAll('[data-sb-live-perm]').forEach((b) => {
        b.addEventListener('click', () => {
          if (!this.isLiveSyncActive() || this.liveSync.role !== 'host') return;
          const m = b.dataset.sbLivePerm === 'seats' ? 'seats' : 'shared';
          this.liveSync.setPermMode(m);
          this._broadcastLiveState();
          this.onToast(m === 'seats' ? '🔒 Switched to Seat-Locked Mode (Host = P1, Opponent = P2).' : '🤝 Switched to Shared Control Mode.');
          this.render();
          this._renderLiveSyncModal();
        });
      });

      const btnHost = body.querySelector('#btnSbStartHostRoom');
      if (btnHost) btnHost.addEventListener('click', () => {
        this.hostLiveRoom({ permMode: this._syncModalPrefs.hostPermMode });
      });

      const btnJoin = body.querySelector('#btnSbJoinLiveRoom');
      const inpJoin = body.querySelector('#inpSbJoinRoomCode');
      const doJoin = () => {
        if (!inpJoin) return;
        const ok = this.joinLiveRoom(inpJoin.value, { role: this._syncModalPrefs.joinRole });
        if (ok) {
          const modal = document.getElementById('sbLiveSyncModal');
          if (modal) modal.classList.remove('open');
        }
      };
      if (btnJoin) btnJoin.addEventListener('click', doJoin);
      if (inpJoin) inpJoin.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); doJoin(); }
      });

      const btnCopyCode = body.querySelector('#btnSbCopyRoomCode');
      if (btnCopyCode && st) btnCopyCode.addEventListener('click', () => copyStr(st.roomCode, `📋 Copied Room Code: ${st.roomCode}`));
      const btnCopyJoin = body.querySelector('#btnSbCopyJoinUrl');
      if (btnCopyJoin) btnCopyJoin.addEventListener('click', () => copyStr(this.getLiveJoinUrl('guest'), '🔗 Copied Live Scoreboard Join Link!'));
      const btnCopySpec = body.querySelector('#btnSbCopySpecUrl');
      if (btnCopySpec) btnCopySpec.addEventListener('click', () => copyStr(this.getLiveJoinUrl('spectator'), '👁️ Copied Read-Only Spectator Link!'));
      const btnShareJoin = body.querySelector('#btnSbShareJoinUrl');
      if (btnShareJoin && canNativeShare && st) btnShareJoin.addEventListener('click', () => {
        navigator.share({
          title: `40K Live Scoreboard — Room ${st.roomCode}`,
          text: `Join my live Warhammer 40K 11th Edition Scoreboard (Room ${st.roomCode}):`,
          url: this.getLiveJoinUrl('guest')
        }).catch(() => {});
      });
      const btnResync = body.querySelector('#btnSbForceResync');
      if (btnResync) btnResync.addEventListener('click', () => {
        if (!this.isLiveSyncActive()) return;
        if (this.liveSync.role === 'host') this._broadcastLiveState();
        else this.liveSync.requestSync();
        this.onToast('🔄 Synced latest match state with linked phones!');
      });
      const btnOpenSec = body.querySelector('#btnSbOpenSecretFromModal');
      if (btnOpenSec) btnOpenSec.addEventListener('click', () => {
        this._secretOpen = true;
        const modal = document.getElementById('sbLiveSyncModal');
        if (modal) modal.classList.remove('open');
        this.render();
      });
      const btnLeave = body.querySelector('#btnSbLeaveLiveRoom');
      if (btnLeave) btnLeave.addEventListener('click', () => this.leaveLiveRoom());

      const btnGenSnap = body.querySelector('#btnSbGenOfflineQr');
      if (btnGenSnap) btnGenSnap.addEventListener('click', () => {
        this._syncModalPrefs.showOfflineQr = true;
        this._renderLiveSyncModal();
      });
      const btnHideSnap = body.querySelector('#btnSbHideOfflineQr');
      if (btnHideSnap) btnHideSnap.addEventListener('click', () => {
        this._syncModalPrefs.showOfflineQr = false;
        this._renderLiveSyncModal();
      });
      const btnCopySnap = body.querySelector('#btnSbCopySnapUrl');
      if (btnCopySnap) btnCopySnap.addEventListener('click', () => copyStr(this.getSnapshotUrl(), '📷 Copied Offline Scoreboard Snapshot Link!'));
    }

    _pushLog(msg) {
      const ph = PHASES[this.game.phaseIdx] || PHASES[0];
      const pName = (this.game.players[this.game.activePlayer] || {}).name || 'P1';
      this.game.log.unshift(`Rd ${this.game.round} · ${ph.short} (${pName}): ${msg}`);
      if (this.game.log.length > 50) this.game.log.length = 50;
    }

    _syncBadge() {
      if (!this.badgeEl) return;
      const s1 = computePlayerScore(this.game.players[0]);
      const s2 = computePlayerScore(this.game.players[1]);
      this.badgeEl.textContent = `Rd ${this.game.round} · ${s1.total}–${s2.total}`;
    }

    _commitClockElapsed() {
      if (!this.timerRunning || !this._clockAnchorMs) return;
      const pi = this.game.activePlayer === 1 ? 1 : 0;
      const now = Date.now();
      const dt = Math.max(0, Math.floor((now - this._clockAnchorMs) / 1000));
      if (dt > 0 && this.game.players[pi]) {
        const base = Number(this._clockBaseElapsed[pi]) || 0;
        this.game.players[pi].elapsedSec = base + dt;
        this._clockBaseElapsed[pi] = this.game.players[pi].elapsedSec;
        this._clockAnchorMs = this._clockAnchorMs + dt * 1000;
      }
    }

    _reanchorClock() {
      this._clockAnchorMs = Date.now();
      this._clockBaseElapsed = [
        Math.max(0, Math.floor(Number(this.game.players[0] && this.game.players[0].elapsedSec) || 0)),
        Math.max(0, Math.floor(Number(this.game.players[1] && this.game.players[1].elapsedSec) || 0))
      ];
    }

    _tickClockOnce() {
      const pi = this.game.activePlayer === 1 ? 1 : 0;
      const ap = this.game.players[pi];
      if (!ap) return;
      const budget = Math.max(0, Number(this.game.clockBudgetSec) || 0);
      const prevElapsed = Math.max(0, Math.floor(Number(ap.elapsedSec) || 0));
      const prevRem = budget > 0 ? Math.max(0, budget - prevElapsed) : null;
      const dt = this._clockAnchorMs ? Math.max(0, Math.floor((Date.now() - this._clockAnchorMs) / 1000)) : 1;
      ap.elapsedSec = (Number(this._clockBaseElapsed[pi]) || 0) + dt;
      const disp = getPlayerClockDisplay(ap, budget);
      const el = this.container && this.container.querySelector(`[data-sb-clock="${pi}"]`);
      if (el) {
        el.textContent = disp.text;
        const pill = el.closest('.sb-clock-pill');
        if (pill) {
          pill.classList.toggle('clock-warn15', disp.status === 'warn15');
          pill.classList.toggle('clock-warn5', disp.status === 'warn5');
          pill.classList.toggle('clock-expired', disp.status === 'expired');
        }
      }
      const gEl = this.container && this.container.querySelector(`[data-sb-giant-clock="${pi}"]`);
      if (gEl) {
        gEl.textContent = disp.text;
        const half = gEl.closest('.sb-gc-half');
        if (half) {
          half.classList.toggle('clock-warn15', disp.status === 'warn15');
          half.classList.toggle('clock-warn5', disp.status === 'warn5');
          half.classList.toggle('clock-expired', disp.status === 'expired');
        }
      }
      // Fire soft 15-min, 5-min & Time-Up tournament audio alerts exactly once per threshold!
      if (budget > 0 && prevRem !== null) {
        const SFX = (typeof window !== 'undefined' && window.W40K_SFX) ? window.W40K_SFX : null;
        if (prevRem > 900 && disp.remainingSec <= 900) {
          if (SFX && SFX.playClockWarning) SFX.playClockWarning('warn15');
          this._speak(`${ap.name}, fifteen minutes remaining on clock.`);
          this._pushLog(`${ap.name} chess clock: 15:00 remaining!`);
          this.onToast(`⏰ ${ap.name}: 15 minutes remaining on tournament clock!`);
        } else if (prevRem > 300 && disp.remainingSec <= 300) {
          if (SFX && SFX.playClockWarning) SFX.playClockWarning('warn5');
          this._speak(`Warning. ${ap.name}, five minutes remaining on clock.`);
          this._pushLog(`${ap.name} chess clock: 5:00 remaining!`);
          this.onToast(`⚠️ ${ap.name}: Only 5 minutes left on clock!`);
        } else if (prevRem > 0 && disp.remainingSec === 0) {
          if (SFX && SFX.playClockWarning) SFX.playClockWarning('expired');
          this._speak(`${ap.name}, tournament clock expired.`);
          this._pushLog(`${ap.name} chess clock EXPIRED (00:00)!`);
          this.onToast(`🔔 ${ap.name} — Tournament Clock Expired (00:00)!`);
        }
      }
      if (ap.elapsedSec > prevElapsed && ap.elapsedSec % 5 === 0) {
        this._save({ localOnly: true });
      }
    }

    _startClockTicker() {
      if (this._timerId) clearInterval(this._timerId);
      this.timerRunning = true;
      this._timerId = setInterval(() => this._tickClockOnce(), 1000);
    }

    _stopClockTicker() {
      if (this._timerId) {
        clearInterval(this._timerId);
        this._timerId = null;
      }
      this.timerRunning = false;
    }

    _applyRemoteClock(clock) {
      if (!clock || typeof clock !== 'object') return;
      const base = Array.isArray(clock.baseElapsed) ? clock.baseElapsed : [0, 0];
      const act = clock.activePlayer === 1 ? 1 : 0;
      const anchor = Number(clock.anchorEpochMs) || Date.now();
      const dt = clock.running ? Math.max(0, Math.floor((Date.now() - anchor) / 1000)) : 0;
      this._clockBaseElapsed = [
        Math.max(0, Math.floor(Number(base[0]) || 0)),
        Math.max(0, Math.floor(Number(base[1]) || 0))
      ];
      this._clockAnchorMs = anchor;
      if (this.game.players[0]) this.game.players[0].elapsedSec = this._clockBaseElapsed[0] + (act === 0 ? dt : 0);
      if (this.game.players[1]) this.game.players[1].elapsedSec = this._clockBaseElapsed[1] + (act === 1 ? dt : 0);
      if (clock.running) {
        if (!this.timerRunning) this._startClockTicker();
      } else if (this.timerRunning) {
        this._stopClockTicker();
      }
    }

    _toggleTimer() {
      if (!this._canEditGlobal(true)) return;
      if (this.timerRunning) {
        this._commitClockElapsed();
        this._stopClockTicker();
        this._save();
        this.render();
      } else {
        if (typeof window !== 'undefined' && window.W40K_SFX) window.W40K_SFX.unlock();
        this._reanchorClock();
        this._startClockTicker();
        this._save();
        this.render();
      }
    }

    _advancePhase() {
      if (!this._canEditGlobal(true)) return;
      this._pushUndo();
      if (this.timerRunning) this._commitClockElapsed();
      if (this.game.phaseIdx < PHASES.length - 1) {
        this.game.phaseIdx += 1;
      } else if (this.game.activePlayer === 0) {
        this.game.activePlayer = 1;
        this.game.phaseIdx = 0;
        this.game.players[0].cp += 1;
        this.game.players[1].cp += 1;
        this.game.players[1].battleShockedUnits = [];
        for (const rm of (this.game.players[1].unitReminders || [])) {
          if (rm && rm.cadence !== 'battle') rm.used = false;
        }
        this._pushLog(`Player 2 Command Phase (+1 CP to both players)`);
      } else if (this.game.round < 5) {
        this.game.round += 1;
        this.game.activePlayer = 0;
        this.game.phaseIdx = 0;
        this.game.players[0].cp += 1;
        this.game.players[1].cp += 1;
        this.game.players[0].battleShockedUnits = [];
        for (const rm of (this.game.players[0].unitReminders || [])) {
          if (rm && rm.cadence !== 'battle') rm.used = false;
        }
        this._pushLog(`Battle Round ${this.game.round} begins (+1 CP to both players)`);
      } else {
        this._undoStack.pop();
        this.onToast('🏆 Battle Round 5 Fight Phase complete — Final Score ready!');
        return;
      }
      if (this.timerRunning) this._reanchorClock();
      this._save();
      this.render();
      const apNow = this.game.players[this.game.activePlayer];
      const phNow = PHASES[this.game.phaseIdx] || PHASES[0];
      if (apNow && phNow) {
        this._speak(`Battle Round ${this.game.round}, ${apNow.name}, ${phNow.label} Phase.`);
      }
    }

    _speak(text) {
      if (!this.voiceCallouts || !text) return;
      try {
        if (typeof window !== 'undefined' && window.speechSynthesis && typeof window.SpeechSynthesisUtterance === 'function') {
          window.speechSynthesis.cancel();
          const u = new window.SpeechSynthesisUtterance(String(text));
          u.rate = 1.05;
          u.pitch = 1.0;
          window.speechSynthesis.speak(u);
        }
      } catch { /* ignore */ }
    }

    _executeVoiceCommand(transcript) {
      const cmd = parseVoiceCommand(transcript);
      this._lastVoiceHeard = String(transcript || '').trim().slice(0, 64);
      if (!cmd) {
        this.onToast(`🎙️ Heard "${this._lastVoiceHeard}" — try "Next phase", "P1 plus 5 primary", or "Pause clock".`);
        this.render();
        return false;
      }
      const g = this.game;
      const pi = cmd.playerIdx != null ? cmd.playerIdx : (g.activePlayer === 1 ? 1 : 0);
      const pl = g.players[pi];
      if (cmd.action === 'next_phase') {
        this._advancePhase();
        return true;
      }
      if (cmd.action === 'next_round') {
        if (!this._canEditGlobal(true)) return false;
        const curR = Math.max(1, Math.min(5, Number(g.round) || 1));
        if (curR >= 5) {
          this.onToast('🏆 Already in Battle Round 5.');
          return false;
        }
        this._pushUndo();
        if (this.timerRunning) this._commitClockElapsed();
        g.round = curR + 1;
        g.activePlayer = 0;
        g.phaseIdx = 0;
        g.players[0].battleShockedUnits = [];
        for (const rm of (g.players[0].unitReminders || [])) {
          if (rm && rm.cadence !== 'battle') rm.used = false;
        }
        if (this.timerRunning) this._reanchorClock();
        this._pushLog(`Voice Cmd: Advanced to Battle Round ${g.round}`);
        this._save();
        this.render();
        this._speak(`Battle round ${g.round}.`);
        return true;
      }
      if (cmd.action === 'toggle_painted' && pl) {
        if (!this._canEditSeat(pi)) return false;
        this._pushUndo();
        pl.painted = !pl.painted;
        const sc = computePlayerScore(pl);
        this._pushLog(`Voice Cmd: ${pl.name} Battle Ready ${pl.painted ? 'ON (+10 VP)' : 'OFF'} (Total ${sc.total})`);
        this._save();
        this.render();
        this._speak(`${pl.name} battle ready ${pl.painted ? 'on' : 'off'}.`);
        return true;
      }
      if (cmd.action === 'clock') {
        if (!this._canEditGlobal(true)) return false;
        if (cmd.running && !this.timerRunning) this._toggleTimer();
        else if (!cmd.running && this.timerRunning) this._toggleTimer();
        this._speak(cmd.running ? 'Clock started.' : 'Clock paused.');
        return true;
      }
      if (cmd.action === 'switch_player') {
        if (!this._canEditGlobal(true)) return false;
        this._pushUndo();
        if (this.timerRunning) this._commitClockElapsed();
        g.activePlayer = g.activePlayer === 0 ? 1 : 0;
        if (this.timerRunning) this._reanchorClock();
        this._pushLog(`Voice Cmd: Switched turn to ${g.players[g.activePlayer].name}`);
        this._save();
        this.render();
        this._speak(`Switched turn to ${g.players[g.activePlayer].name}.`);
        return true;
      }
      if (cmd.action === 'undo') {
        if (!this._canEditGlobal(true)) return false;
        if (!this._undoStack || !this._undoStack.length) {
          this.onToast('Nothing to undo.');
          return false;
        }
        this._undo();
        this._speak('Undid last action.');
        return true;
      }
      if (cmd.action === 'gain_both_cp') {
        if (!this._canEditGlobal(true)) return false;
        this._pushUndo();
        g.players[0].cp = Math.min(20, (Number(g.players[0].cp) || 0) + 1);
        g.players[1].cp = Math.min(20, (Number(g.players[1].cp) || 0) + 1);
        this._pushLog('Voice Cmd: +1 CP to both players');
        this._save();
        this.render();
        this._speak('Plus one command point to both players.');
        return true;
      }
      if (cmd.action === 'draw_sec' && pl) {
        this._drawTacticalCard(pi);
        return true;
      }
      if (cmd.action === 'cp' && pl) {
        if (!this._canEditSeat(pi)) return false;
        this._pushUndo();
        pl.cp = Math.max(0, Math.min(20, (Number(pl.cp) || 0) + cmd.delta));
        this._pushLog(`Voice Cmd: ${pl.name} ${cmd.delta >= 0 ? '+' : ''}${cmd.delta} CP → ${pl.cp}`);
        this._save();
        this.render();
        this._speak(`${pl.name} now has ${pl.cp} command points.`);
        return true;
      }
      if (cmd.action === 'vp' && pl) {
        if (!this._canEditSeat(pi)) return false;
        const ri = Math.max(0, Math.min(4, (g.round || 1) - 1));
        this._pushUndo();
        const cur = Number(pl.rounds[ri][cmd.kind]) || 0;
        pl.rounds[ri][cmd.kind] = Math.max(0, Math.min(ROUND_VP_CAP, cur + cmd.delta));
        const sc = computePlayerScore(pl);
        this._pushLog(`Voice Cmd: ${pl.name} ${cmd.delta >= 0 ? '+' : ''}${cmd.delta} ${cmd.kind} VP (Total ${sc.total})`);
        this._save();
        this.render();
        this._speak(`${pl.name} ${sc.total} victory points.`);
        return true;
      }
      return false;
    }

    _toggleVoiceCommands() {
      if (this.isLiveSyncActive() && this.liveSync.role === 'spectator') {
        this.onToast('👁️ Spectator Mode is read-only — voice commands are disabled.');
        return;
      }
      const SR = (typeof window !== 'undefined') && (window.SpeechRecognition || window.webkitSpeechRecognition);
      if (!SR) {
        this.onToast('🎙️ Voice recognition requires Chrome, Edge, or Safari with microphone support.');
        return;
      }
      if (this.voiceListening) {
        this.voiceListening = false;
        try { if (this._voiceRecog) this._voiceRecog.stop(); } catch { /* ignore */ }
        this._voiceRecog = null;
        this.onToast('🎙️ Voice Commands OFF.');
        this.render();
        return;
      }
      try {
        const rec = new SR();
        rec.lang = 'en-US';
        rec.continuous = true;
        rec.interimResults = false;
        rec.onresult = (ev) => {
          const last = ev.results[ev.results.length - 1];
          if (last && last.isFinal && last[0] && last[0].transcript) {
            this._executeVoiceCommand(last[0].transcript);
          }
        };
        rec.onerror = (ev) => {
          if (ev && (ev.error === 'not-allowed' || ev.error === 'service-not-allowed')) {
            this.voiceListening = false;
            this._voiceRecog = null;
            this.onToast('🎙️ Microphone permission denied.');
            this.render();
          }
        };
        rec.onend = () => {
          if (this.voiceListening && this._voiceRecog === rec) {
            try { rec.start(); } catch { this.voiceListening = false; this.render(); }
          }
        };
        this._voiceRecog = rec;
        this.voiceListening = true;
        rec.start();
        this.onToast('🎙️ Listening! Say "Next phase", "Player 1 plus 5 primary", "P2 spend 1 CP", or "Pause clock".');
        this.render();
      } catch {
        this.voiceListening = false;
        this.onToast('🎙️ Could not start microphone voice commands.');
        this.render();
      }
    }

    _pickRandomTacticalFromDeck(p, extraExcludeIds) {
      const blocked = new Set([...p.activeSecondaries, ...p.usedSecondaries, ...(extraExcludeIds || [])]);
      // Official 11th Ed Rule: Defend Stronghold drawn in Round 1 MUST be shuffled back & redrawn!
      let pool = SECONDARY_DECK.filter((c) => !blocked.has(c.id) && !(this.game.round === 1 && c.rd1AutoRedraw));
      if (!pool.length) {
        p.usedSecondaries = [];
        pool = SECONDARY_DECK.filter((c) => !p.activeSecondaries.includes(c.id) && !(extraExcludeIds || []).includes(c.id) && !(this.game.round === 1 && c.rd1AutoRedraw));
      }
      if (!pool.length) return null;
      return pool[Math.floor(Math.random() * pool.length)];
    }

    _drawTacticalCard(pi) {
      if (!this._canEditSeat(pi)) return;
      const p = this.game.players[pi];
      if (!p) return;
      if (p.activeSecondaries.length >= 2) {
        this.onToast(`🃏 ${p.name} already has 2 active Tactical Secondaries (Score or Discard one first).`);
        return;
      }
      const picked = this._pickRandomTacticalFromDeck(p, []);
      if (!picked) return;
      this._pushUndo();
      p.activeSecondaries.push(picked.id);
      this._pushLog(`${p.name} drew Tactical Secondary: ${picked.name}`);
      this._save();
      this.render();
      this.onToast(`🃏 ${p.name} drew "${picked.name}"!`);
    }

    _redrawSecondaryFree(pi, cardId, shuffleBack) {
      if (!this._canEditSeat(pi)) return;
      const p = this.game.players[pi];
      const oldCard = SECONDARY_DECK.find((c) => c.id === cardId);
      if (!p || !oldCard || p.secondaryMode !== 'tactical') return;
      const replacement = this._pickRandomTacticalFromDeck(p, [cardId]);
      if (!replacement) return;
      this._pushUndo();
      p.activeSecondaries = p.activeSecondaries.filter((id) => id !== cardId);
      if (!shuffleBack && !p.usedSecondaries.includes(cardId)) {
        p.usedSecondaries.push(cardId);
      }
      p.activeSecondaries.push(replacement.id);
      this._pushLog(`${p.name} redrew ${oldCard.name} (${shuffleBack ? 'shuffled back' : 'discarded'}) → drew ${replacement.name}`);
      this._save();
      this.render();
      this.onToast(`🔄 ${p.name} swapped "${oldCard.name}" → "${replacement.name}"!`);
    }

    _newOrdersSwap(pi, cardId) {
      if (!this._canEditSeat(pi)) return;
      const p = this.game.players[pi];
      const oldCard = SECONDARY_DECK.find((c) => c.id === cardId);
      if (!p || !oldCard || p.secondaryMode !== 'tactical') return;
      if (p.newOrdersUsed) {
        this.onToast(`⚠️ ${p.name} already used New Orders (Once per battle in 11th Ed).`);
        return;
      }
      if ((Number(p.cp) || 0) < 1) {
        this.onToast(`⚠️ ${p.name} needs 1 CP for New Orders.`);
        return;
      }
      const replacement = this._pickRandomTacticalFromDeck(p, [cardId]);
      if (!replacement) return;
      this._pushUndo();
      p.cp -= 1;
      p.newOrdersUsed = true;
      p.activeSecondaries = p.activeSecondaries.filter((id) => id !== cardId);
      if (!p.usedSecondaries.includes(cardId)) p.usedSecondaries.push(cardId);
      p.activeSecondaries.push(replacement.id);
      this._pushLog(`${p.name} used New Orders (-1 CP): discarded ${oldCard.name} → drew ${replacement.name}`);
      this._save();
      this.render();
      this.onToast(`⚡ New Orders (-1 CP): "${oldCard.name}" → "${replacement.name}"!`);
    }

    _scoreSecondaryCard(pi, cardId, vp) {
      if (!this._canEditSeat(pi)) return;
      const p = this.game.players[pi];
      const card = SECONDARY_DECK.find((c) => c.id === cardId);
      if (!p || !card) return;
      const ri = Math.max(0, Math.min(4, (this.game.round || 1) - 1));
      let addVp = vp;
      if (p.secondaryMode === 'fixed') {
        const curCardVp = Number((p.fixedCardVp || {})[cardId]) || 0;
        const room = Math.max(0, FIXED_CARD_CAP - curCardVp);
        if (room <= 0) {
          this.onToast(`⚠️ "${card.name}" already reached the official 20 VP Fixed cap!`);
          return;
        }
        addVp = Math.min(vp, room);
      }
      const curRdSec = Number(p.rounds[ri].secondary) || 0;
      const rdRoom = Math.max(0, ROUND_VP_CAP - curRdSec);
      if (rdRoom <= 0) {
        this.onToast(`⚠️ Round ${ri + 1} Secondary VP is already at the official 15 VP/round cap!`);
        return;
      }
      addVp = Math.min(addVp, rdRoom);
      this._pushUndo();
      p.rounds[ri].secondary = curRdSec + addVp;
      if (p.secondaryMode === 'fixed') {
        if (!p.fixedCardVp) p.fixedCardVp = {};
        p.fixedCardVp[cardId] = (Number(p.fixedCardVp[cardId]) || 0) + addVp;
      } else {
        p.activeSecondaries = p.activeSecondaries.filter((id) => id !== cardId);
        if (!p.usedSecondaries.includes(cardId)) p.usedSecondaries.push(cardId);
      }
      this._pushLog(`${p.name} scored ${card.name} (+${addVp} Secondary VP in Rd ${ri + 1})`);
      this._save();
      this.render();
      this.onToast(`✓ ${p.name} scored "${card.name}" (+${addVp} VP)!`);
    }

    _discardSecondaryForCp(pi, cardId, gainCp) {
      if (!this._canEditSeat(pi)) return;
      const p = this.game.players[pi];
      const card = SECONDARY_DECK.find((c) => c.id === cardId);
      if (!p || !card) return;
      this._pushUndo();
      p.activeSecondaries = p.activeSecondaries.filter((id) => id !== cardId);
      if (p.secondaryMode === 'tactical' && !p.usedSecondaries.includes(cardId)) {
        p.usedSecondaries.push(cardId);
      }
      if (gainCp) {
        p.cp = Math.min(20, (Number(p.cp) || 0) + 1);
        this._pushLog(`${p.name} discarded ${card.name} (+1 CP → ${p.cp} CP)`);
        this.onToast(`♻ ${p.name} discarded "${card.name}" for +1 CP!`);
      } else {
        this._pushLog(`${p.name} removed Secondary: ${card.name}`);
      }
      this._save();
      this.render();
    }

    async _acquireWakeLock(silent) {
      if (typeof navigator === 'undefined' || !navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') {
        this.wakeLockWanted = false;
        this._wakeLockSentinel = null;
        if (!silent) this.onToast('☀️ Screen Wake Lock requires a modern mobile/HTTPS browser.');
        this.render();
        return false;
      }
      try {
        const sentinel = await navigator.wakeLock.request('screen');
        this._wakeLockSentinel = sentinel;
        sentinel.addEventListener('release', () => {
          if (this._wakeLockSentinel === sentinel) {
            this._wakeLockSentinel = null;
            if (!this.wakeLockWanted) this.render();
          }
        });
        if (!silent) this.onToast('☀️ Keep Awake ON — phone screen will stay awake during your match!');
        this.render();
        return true;
      } catch {
        this.wakeLockWanted = false;
        this._wakeLockSentinel = null;
        if (!silent) this.onToast('☀️ Could not lock screen (check battery saver or browser permissions).');
        this.render();
        return false;
      }
    }

    async toggleWakeLock() {
      triggerHaptic(12);
      if (this.wakeLockWanted || this._wakeLockSentinel) {
        this.wakeLockWanted = false;
        try {
          if (this._wakeLockSentinel) await this._wakeLockSentinel.release();
        } catch { /* ignore */ }
        this._wakeLockSentinel = null;
        this.onToast('🌙 Keep Awake OFF — normal screen sleep restored.');
        this.render();
        return false;
      }
      this.wakeLockWanted = true;
      return this._acquireWakeLock(false);
    }

    _bindEvents() {
      if (!this.container) return;

      const lookupStratFromAnchor = (el) => {
        if (!el) return null;
        const kind = el.dataset.sbStratTip;
        if (kind === 'core') {
          const cid = el.dataset.sbCoreId || el.dataset.sbInspectCore;
          return QUICK_STRATS.find((s) => s.id === cid) || null;
        }
        if (kind === 'det') {
          const pi = parseInt(el.dataset.sbP, 10);
          const nm = el.dataset.sbDetName || '';
          const list = (this._lastDetStrats && this._lastDetStrats[pi]) || [];
          return list.find((s) => s.name === nm) || null;
        }
        return null;
      };

      const ensureHoverTip = () => {
        if (typeof document === 'undefined') return null;
        if (!this._hoverTipEl || !document.body.contains(this._hoverTipEl)) {
          const tip = document.createElement('div');
          tip.className = 'sb-strat-popover';
          tip.setAttribute('role', 'tooltip');
          tip.hidden = true;
          document.body.appendChild(tip);
          this._hoverTipEl = tip;
        }
        return this._hoverTipEl;
      };

      const hideHoverTip = () => {
        if (this._hoverTipEl) this._hoverTipEl.hidden = true;
      };

      const showHoverTip = (anchorEl, st, kind) => {
        if (!anchorEl || !st) return;
        // On touch devices (no true mouse hover), skip floating hover popovers so they never stick on screen —
        // tapping any Core or Detachment Stratagem opens its full inline rule card directly!
        if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
          if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
        }
        const tip = ensureHoverTip();
        if (!tip) return;
        const tCls = stratTurnClass(st.turn);
        const effText = st.effect || st.description || '';
        tip.className = `sb-strat-popover ${tCls}`;
        tip.innerHTML = `
          <div class="sb-sp-head">
            <strong>${st.icon ? `${st.icon} ` : '⚡ '}${esc(st.name)}</strong>
            <span class="sb-sp-cp">${st.cp} CP</span>
          </div>
          ${(st.turn || st.phase) ? `<div class="sb-sp-meta">${esc([st.turn, st.phase].filter(Boolean).join(' · '))}</div>` : ''}
          ${st.when ? `<div class="sb-sp-row"><b>WHEN:</b> ${formatStratProse(st.when)}</div>` : ''}
          ${st.target ? `<div class="sb-sp-row"><b>TARGET:</b> ${formatStratProse(st.target)}</div>` : ''}
          ${effText ? `<div class="sb-sp-row"><b>EFFECT:</b> ${formatStratProse(effText)}</div>` : ''}
          ${st.restrictions ? `<div class="sb-sp-row sb-sp-restr"><b>RESTRICTIONS:</b> ${formatStratProse(st.restrictions)}</div>` : ''}
          <div class="sb-sp-foot">${kind === 'core' ? 'Tap to pin full rule card &amp; spend CP' : 'Tap card for full rules · Click −CP button to spend'}</div>
        `;
        tip.hidden = false;
        const rect = anchorEl.getBoundingClientRect();
        const tw = Math.min(360, window.innerWidth - 20);
        tip.style.maxWidth = `${tw}px`;
        const tipRect = tip.getBoundingClientRect();
        let left = rect.left + (rect.width / 2) - (tipRect.width / 2);
        left = Math.max(10, Math.min(window.innerWidth - tipRect.width - 10, left));
        let top = rect.top - tipRect.height - 8;
        if (top < 10) top = rect.bottom + 8;
        if (top + tipRect.height > window.innerHeight - 10) {
          top = Math.max(10, window.innerHeight - tipRect.height - 10);
        }
        tip.style.left = `${Math.round(left)}px`;
        tip.style.top = `${Math.round(top)}px`;
      };

      this._hideStratTooltip = hideHoverTip;

      this.container.addEventListener('mouseover', (e) => {
        const anchor = e.target.closest('[data-sb-strat-tip]');
        if (!anchor) return;
        const st = lookupStratFromAnchor(anchor);
        if (st) showHoverTip(anchor, st, anchor.dataset.sbStratTip);
      });
      this.container.addEventListener('mouseout', (e) => {
        const anchor = e.target.closest('[data-sb-strat-tip]');
        if (!anchor) return;
        if (e.relatedTarget && anchor.contains(e.relatedTarget)) return;
        hideHoverTip();
      });
      this.container.addEventListener('focusin', (e) => {
        const anchor = e.target.closest('[data-sb-strat-tip]');
        if (!anchor) return;
        const st = lookupStratFromAnchor(anchor);
        if (st) showHoverTip(anchor, st, anchor.dataset.sbStratTip);
      });
      this.container.addEventListener('focusout', (e) => {
        const anchor = e.target.closest('[data-sb-strat-tip]');
        if (!anchor) return;
        hideHoverTip();
      });
      this.container.addEventListener('toggle', (e) => {
        const detDrawer = e.target.closest('[data-sb-det-drawer]');
        if (detDrawer) {
          const pi = parseInt(detDrawer.dataset.sbDetDrawer, 10);
          if (detDrawer.open) this._openDetDrawers.add(pi);
          else this._openDetDrawers.delete(pi);
        }
      }, true);
      if (typeof window !== 'undefined') {
        window.addEventListener('scroll', hideHoverTip, { passive: true });
        window.addEventListener('blur', hideHoverTip);
        window.addEventListener('keydown', (e) => {
          if (e.key === 'Escape') hideHoverTip();
        });
      }
      if (typeof document !== 'undefined') {
        document.addEventListener('pointerdown', (e) => {
          if (!this.container || !this.container.contains(e.target)) hideHoverTip();
        }, true);
      }

      this.container.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter') return;
        const bsInp = e.target.closest('.sb-bs-inp');
        if (bsInp && bsInp.id) {
          const m = bsInp.id.match(/^inpSbBs(\d)$/);
          if (m) {
            e.preventDefault();
            const btn = this.container.querySelector(`[data-sb-add-bs="${m[1]}"]`);
            if (btn) btn.click();
          }
          return;
        }
        if (e.target.id === 'inpSbTourName') {
          e.preventDefault();
          const btn = this.container.querySelector('#btnSbCreateTournament');
          if (btn) btn.click();
        }
      });

      this.container.addEventListener('submit', (e) => {
        if (e.target.id === 'sbGameDayForm') {
          e.preventDefault();
          this._startGameDay(e.target);
        } else if (e.target.id === 'sbMatchNotesForm') {
          e.preventDefault();
          const fields = new FormData(e.target);
          const previous = this.game.matchNotes;
          const previousDraft = this.game.noteDraft;
          this.game.matchNotes = normalizeMatchNotes(Array.from({ length: 5 }, (_, i) => fields.get(`round${i}`)));
          delete this.game.noteDraft;
          if (!this._save({ localOnly: true })) {
            this.game.matchNotes = previous;
            this.game.noteDraft = previousDraft;
            this.onToast('Could not save these notes. Check available browser storage and try again.');
            return;
          }
          this.render();
          this.container.querySelector('#sbMatchNotesTitle').focus();
          this.onToast('Match notes saved on this device.');
        } else if (e.target.id === 'sbHistoryFilter') {
          e.preventDefault();
          const fields = new FormData(e.target);
          this.historyFilter = {
            faction: String(fields.get('faction') || ''),
            mission: String(fields.get('mission') || ''),
            query: String(fields.get('query') || '').trim()
          };
          this.openHistoryNotesId = null;
          this.render();
          this.container.querySelector('#sbHistoryFilter button[type="submit"]').focus();
        }
      });

      this.container.addEventListener('input', (e) => {
        if (e.target.form?.id !== 'sbMatchNotesForm') return;
        const fields = new FormData(e.target.form);
        if (!this.game.noteDraft) this.container.querySelector('#sbMatchNotesStatus').textContent = MATCH_NOTE_DRAFT_STATUS;
        this.game.noteDraft = Array.from({ length: 5 }, (_, index) => String(fields.get(`round${index}`) || ''));
      });

      this.container.addEventListener('click', (e) => {
        const g = this.game;
        hideHoverTip();

        if (e.target.closest('#btnSbWakeLock')) {
          this.toggleWakeLock();
          return;
        }
        if (e.target.closest('#btnSbVoiceCallouts')) {
          this.voiceCallouts = !this.voiceCallouts;
          this.onToast(this.voiceCallouts ? '🔊 Spoken Phase & Clock Callouts ON (100% Offline)!' : '🔇 Spoken Callouts OFF.');
          if (this.voiceCallouts) {
            const ph = PHASES[g.phaseIdx] || PHASES[0];
            this._speak(`Voice callouts enabled. Battle Round ${g.round}, ${ph.label} Phase.`);
          } else if (typeof window !== 'undefined' && window.speechSynthesis) {
            try { window.speechSynthesis.cancel(); } catch { /* ignore */ }
          }
          this.render();
          return;
        }
        if (e.target.closest('#btnSbVoiceCmds')) {
          this._toggleVoiceCommands();
          return;
        }
        if (e.target.closest('#btnSbLiveSync, [data-sb-open-sync]')) {
          triggerHaptic(10);
          this.openLiveSyncModal();
          return;
        }
        if (e.target.closest('#btnSbBannerLeave')) {
          this.leaveLiveRoom();
          return;
        }
        if (e.target.closest('#btnSbBannerToggleSecret')) {
          this._secretOpen = !this._secretOpen;
          this.render();
          return;
        }
        if (e.target.closest('#btnSbSecretLockIn')) {
          const fdEl = this.container.querySelector('#selSbSecretFd');
          const mdEl = this.container.querySelector('#selSbSecretMode');
          const fdVal = fdEl ? fdEl.value : (this.game.players[this._getMySecretSeat()] || {}).forceDisposition;
          const mdVal = mdEl ? mdEl.value : (this.game.players[this._getMySecretSeat()] || {}).secondaryMode;
          this._commitSecretChoice(fdVal, mdVal);
          return;
        }
        if (e.target.closest('#btnSbSecretReset')) {
          this._resetSecretStateLocal();
          if (this.isLiveSyncActive()) this.liveSync.sendSecretReset();
          this.render();
          this.onToast('↺ Cleared Secret Force Disposition locks.');
          return;
        }
        if (e.target.closest('#btnSbDismissRevealBanner')) {
          this._secret.lastRevealBanner = null;
          this.render();
          return;
        }
        if (e.target.closest('button[data-sb-vp], button[data-sb-cp], button[data-sb-strat], button[data-sb-draw-sec], button[data-sb-score-sec], #btnSbNextPhase, [data-sb-quick-next], [data-sb-mob-focus], #btnSbGainBothCp, #btnSbToggleClock')) {
          triggerHaptic(10);
        }

        const mobFocBtn = e.target.closest('[data-sb-mob-focus]');
        if (mobFocBtn) {
          const val = mobFocBtn.dataset.sbMobFocus;
          this.mobileFocus = (val === '0' || val === '1') ? val : 'both';
          this.render();
          return;
        }
        if (e.target.closest('[data-sb-quick-next]')) {
          const prevActive = g.activePlayer;
          this._advancePhase();
          if ((this.mobileFocus === '0' || this.mobileFocus === '1') && this.game.activePlayer !== prevActive) {
            this.mobileFocus = String(this.game.activePlayer);
            this.render();
          }
          return;
        }

        const svBtn = e.target.closest('[data-sb-subview]');
        if (svBtn) {
          this.subView = svBtn.dataset.sbSubview;
          if (this.subView === 'units' && !g.gameDay && (!Array.isArray(g.liveUnits) || !g.liveUnits.length)) {
            const activeArmy = this.getActiveBattleForgeArmy();
            if (activeArmy && Array.isArray(activeArmy.configuredUnits) && activeArmy.configuredUnits.length) {
              g.liveUnits = buildGameDayUnitsFromArmy(activeArmy.configuredUnits);
              g.liveUnitsArmyName = activeArmy.name || '';
              this._save();
            }
          }
          this.render();
          return;
        }
        if (e.target.closest('#btnSbSyncUnits')) {
          if (g.gameDay) return;
          const activeArmy = this.getActiveBattleForgeArmy();
          if (!activeArmy || !Array.isArray(activeArmy.configuredUnits) || !activeArmy.configuredUnits.length) {
            this.onToast('Build an army in Battle Forge first to sync your Live Game-Day Units!');
            return;
          }
          this._pushUndo();
          g.liveUnits = buildGameDayUnitsFromArmy(activeArmy.configuredUnits);
          g.liveUnitsArmyName = activeArmy.name || '';
          this._save();
          this.render();
          this.onToast(`📋 Synced ${g.liveUnits.length} units from "${activeArmy.name}" into Live Tracker!`);
          return;
        }
        if (e.target.closest('#btnSbClearAllShock')) {
          const shockedUnits = (g.liveUnits || []).filter((u) => u?.battleShocked && (!g.gameDay || this._canEditSeat(u.seat, true)));
          if (!shockedUnits.length) return;
          this._pushUndo();
          for (const unit of shockedUnits) unit.battleShocked = false;
          const cleared = shockedUnits.length;
          this._save();
          this.render();
          this.onToast(`✨ Cleared Battle-shock on ${cleared} unit${cleared === 1 ? '' : 's'} (Start of Command Phase)!`);
          return;
        }
        if (e.target.closest('#btnSbResetUnits')) {
          const units = (g.liveUnits || []).filter((u) => !g.gameDay || this._canEditSeat(u.seat, true));
          if (!units.length) return;
          this._pushUndo();
          units.forEach((u) => {
            u.curModels = u.startModels;
            u.curWoundedHp = u.maxW;
            u.destroyed = false;
            u.battleShocked = false;
            u.inReserves = false;
            u.oneShotUsed = false;
          });
          this._save();
          this.render();
          this.onToast('↺ Reset all Live Units to full strength!');
          return;
        }
        const luActBtn = e.target.closest('[data-lu-act]');
        if (luActBtn) {
          const uid = luActBtn.dataset.luUid;
          const act = luActBtn.dataset.luAct;
          const u = Array.isArray(g.liveUnits) ? g.liveUnits.find((x) => x.uid === uid) : null;
          if (!u) return;
          triggerHaptic(10);
          if (act === 'arena') {
            if (typeof this.onSendLiveUnitToArena === 'function' && u.unitId) {
              this.onSendLiveUnitToArena(u.unitId, Math.max(1, u.curModels || 1), u.battleShocked, u.entryId || u.uid, g.gameDay?.armies[u.seat]);
            }
            return;
          }
          if (g.gameDay && !this._canEditSeat(u.seat)) return;
          this._pushUndo();
          if (act === 'dmg' && !u.destroyed) {
            u.curWoundedHp = (Number(u.curWoundedHp) || u.maxW) - 1;
            if (u.curWoundedHp <= 0) {
              u.curModels = Math.max(0, (Number(u.curModels) || 1) - 1);
              if (u.curModels <= 0) { u.destroyed = true; u.curWoundedHp = 0; }
              else u.curWoundedHp = u.maxW;
            }
          } else if (act === 'heal') {
            if (u.destroyed) {
              u.destroyed = false; u.curModels = 1; u.curWoundedHp = 1;
            } else if (u.curWoundedHp < u.maxW) {
              u.curWoundedHp += 1;
            } else if (u.curModels < u.startModels) {
              u.curModels += 1; u.curWoundedHp = u.maxW;
            }
          } else if (act === 'kill' && !u.destroyed) {
            u.curModels = Math.max(0, (Number(u.curModels) || 1) - 1);
            if (u.curModels <= 0) { u.destroyed = true; u.curWoundedHp = 0; }
            else u.curWoundedHp = u.maxW;
          } else if (act === 'bshock' && !u.destroyed) {
            u.battleShocked = !u.battleShocked;
          } else if (act === 'res' && !u.destroyed) {
            u.inReserves = !u.inReserves;
          } else if (act === 'oneshot') {
            u.oneShotUsed = !u.oneShotUsed;
          } else if (act === 'wipe') {
            if (u.destroyed) { u.destroyed = false; u.curModels = u.startModels; u.curWoundedHp = u.maxW; }
            else { u.destroyed = true; u.curModels = 0; u.curWoundedHp = 0; u.battleShocked = false; }
          }
          this._save();
          this.render();
          return;
        }
        if (e.target.closest('#btnSbShareRecapPng')) {
          if (this.timerRunning) this._commitClockElapsed();
          this._openRecapPngModal(buildRecapPayloadFromGame(g, { getFactionColor: this.getFactionColor }));
          return;
        }
        const histPngBtn = e.target.closest('[data-sb-hist-png]');
        if (histPngBtn) {
          const mid = histPngBtn.dataset.sbHistPng;
          const m = this.history.find((x) => x.id === mid);
          if (m) this._openRecapPngModal(buildRecapPayloadFromHistory(m, { getFactionColor: this.getFactionColor }));
          return;
        }
        const histNotes = e.target.closest('[data-sb-hist-notes]');
        if (histNotes) {
          this.openHistoryNotesId = histNotes.dataset.sbHistNotes;
          this.render();
          this.container.querySelector('#sbArchiveNotes')?.focus();
          return;
        }
        if (e.target.closest('#btnSbSaveMatch')) {
          this._saveCurrentMatchToHistory();
          return;
        }
        const delHistBtn = e.target.closest('[data-sb-del-hist]');
        if (delHistBtn) {
          const mid = delHistBtn.dataset.sbDelHist;
          this.history = this.history.filter((x) => x.id !== mid);
          this._saveHistory();
          this.render();
          this.onToast('🗑 Removed match from history.');
          return;
        }
        if (e.target.closest('#btnSbExportHistory')) {
          const json = JSON.stringify(this.history, null, 2);
          this._copyTextWithFallback(json, '📋 Copied Match History JSON to clipboard!');
          return;
        }
        if (e.target.closest('#btnSbRollMatch')) {
          if (!this._canEditGlobal(false)) return;
          this._pushUndo();
          const dep = DEPLOYMENTS[Math.floor(Math.random() * DEPLOYMENTS.length)];
          this._setDeployment(dep.id);
          const activeTwists = TWIST_DECK.filter((t) => t.id !== 'none');
          if (g.twistId && g.twistId !== 'none') {
            const tw = activeTwists[Math.floor(Math.random() * activeTwists.length)];
            g.twistId = tw.id;
            this._pushLog(`Rolled Random Match: ${dep.name} + Twist: ${tw.name}`);
            this._save();
            this.render();
            this.onToast(`🎲 Rolled ${dep.name} + Twist: ${tw.name} (synced to 60"×44" Map)!`);
          } else {
            this._pushLog(`Rolled Random Deployment: ${dep.name}`);
            this._save();
            this.render();
            this.onToast(`🎲 Rolled Deployment: ${dep.name} (synced to 60"×44" Map)!`);
          }
          return;
        }
        if (e.target.closest('#btnSbRollMirrored')) {
          if (!this._canEditGlobal(false)) return;
          this._pushUndo();
          const roll = 1 + Math.floor(Math.random() * 5); // Official D6 (1–5; 6 rerolls)
          const pid = MIRRORED_PRIMARY_IDS[roll - 1] || MIRRORED_PRIMARY_IDS[0];
          g.mirroredPrimaryId = pid;
          const pm = PRIMARY_MISSIONS.find((m) => m.id === pid) || PRIMARY_MISSIONS[0];
          this._pushLog(`Mirrored World rolled D6 (${roll}): Both players share "${pm.name}"`);
          this._save();
          this.render();
          this.onToast(`🪞 Mirrored World (D6=${roll}): Both players share "${pm.name}"!`);
          return;
        }
        if (e.target.closest('#btnSbUndo')) {
          this._undo();
          return;
        }
        const rdBtn = e.target.closest('[data-sb-round]');
        if (rdBtn) {
          if (!this._canEditGlobal(false)) return;
          this._pushUndo();
          g.round = Math.max(1, Math.min(5, parseInt(rdBtn.dataset.sbRound, 10) || 1));
          this._save();
          this.render();
          return;
        }
        const phBtn = e.target.closest('[data-sb-phase]');
        if (phBtn) {
          if (!this._canEditGlobal(true)) return;
          this._pushUndo();
          g.phaseIdx = Math.max(0, Math.min(PHASES.length - 1, parseInt(phBtn.dataset.sbPhase, 10) || 0));
          this._save();
          this.render();
          return;
        }
        const apBtn = e.target.closest('[data-sb-active-p]');
        if (apBtn) {
          if (!this._canEditGlobal(true)) return;
          this._pushUndo();
          if (this.timerRunning) this._commitClockElapsed();
          g.activePlayer = parseInt(apBtn.dataset.sbActiveP, 10) === 1 ? 1 : 0;
          if (this.timerRunning) this._reanchorClock();
          this._save();
          this.render();
          return;
        }
        if (e.target.closest('#btnSbNextPhase')) {
          this._advancePhase();
          return;
        }
        if (e.target.closest('#btnSbToggleClock')) {
          this._toggleTimer();
          return;
        }
        if (e.target.closest('#btnSbGiantClock, [data-gc-open]')) {
          this.giantClockOpen = true;
          this.render();
          return;
        }
        if (e.target.closest('#btnGcExit')) {
          this.giantClockOpen = false;
          this.render();
          return;
        }
        if (e.target.closest('#btnGcToggleTimer')) {
          triggerHaptic(12);
          this._toggleTimer();
          return;
        }
        if (e.target.closest('#btnGcFlipP2')) {
          this.giantClockFlipP2 = !this.giantClockFlipP2;
          this.render();
          return;
        }
        if (e.target.closest('#btnGcNextPhase')) {
          triggerHaptic(12);
          this._advancePhase();
          return;
        }
        const gcHalf = e.target.closest('[data-gc-tap]');
        if (gcHalf) {
          if (!this._canEditGlobal(true)) return;
          const tappedIdx = parseInt(gcHalf.dataset.gcTap, 10) === 1 ? 1 : 0;
          const nextIdx = tappedIdx === 0 ? 1 : 0;
          triggerHaptic(18);
          if (this.timerRunning) this._commitClockElapsed();
          g.activePlayer = nextIdx;
          this._reanchorClock();
          if (!this.timerRunning) {
            this._startClockTicker();
          }
          const SFX = (typeof window !== 'undefined' && window.W40K_SFX) ? window.W40K_SFX : null;
          if (SFX && typeof SFX.playDiceClick === 'function') SFX.playDiceClick();
          this._save();
          this.render();
          return;
        }
        if (e.target.closest('#btnSbGainBothCp')) {
          if (!this._canEditGlobal(false)) return;
          this._pushUndo();
          g.players[0].cp += 1;
          g.players[1].cp += 1;
          this._pushLog('Command Phase: +1 CP to both players');
          this._save();
          this.render();
          this.onToast('⚡ +1 CP added to both players!');
          return;
        }
        const cpBtn = e.target.closest('[data-sb-cp]');
        if (cpBtn) {
          const pi = parseInt(cpBtn.dataset.sbP, 10);
          if (!this._canEditSeat(pi)) return;
          const delta = parseInt(cpBtn.dataset.sbCp, 10) || 0;
          const p = g.players[pi];
          if (p) {
            this._pushUndo();
            p.cp = Math.max(0, Math.min(20, (Number(p.cp) || 0) + delta));
            this._pushLog(`${p.name} ${delta > 0 ? `+${delta}` : delta} CP (now ${p.cp} CP)`);
            this._save();
            this.render();
          }
          return;
        }
        const inspCoreBtn = e.target.closest('[data-sb-inspect-core]');
        if (inspCoreBtn) {
          const pi = parseInt(inspCoreBtn.dataset.sbP, 10);
          const cid = inspCoreBtn.dataset.sbInspectCore;
          if (pi === 0 || pi === 1) {
            this._inspectedCoreStrat[pi] = (this._inspectedCoreStrat[pi] === cid) ? null : cid;
            this.render();
          }
          return;
        }
        const closeCoreBtn = e.target.closest('[data-sb-close-core]');
        if (closeCoreBtn) {
          const pi = parseInt(closeCoreBtn.dataset.sbCloseCore, 10);
          if (pi === 0 || pi === 1) {
            this._inspectedCoreStrat[pi] = null;
            this.render();
          }
          return;
        }
        const toggleDetStratBtn = e.target.closest('[data-sb-toggle-det-strat]');
        if (toggleDetStratBtn) {
          const key = toggleDetStratBtn.dataset.sbToggleDetStrat;
          if (this._expandedDetStrats.has(key)) this._expandedDetStrats.delete(key);
          else this._expandedDetStrats.add(key);
          this.render();
          return;
        }
        const jumpDetBtn = e.target.closest('[data-sb-jump-det-strat]');
        if (jumpDetBtn) {
          const pi = parseInt(jumpDetBtn.dataset.sbP, 10);
          const nm = jumpDetBtn.dataset.sbJumpDetStrat;
          const key = `${pi}::${nm}`;
          if (pi === 0 || pi === 1) {
            this._openDetDrawers.add(pi);
            if (this._expandedDetStrats.has(key)) this._expandedDetStrats.delete(key);
            else this._expandedDetStrats.add(key);
            this.render();
          }
          return;
        }
        const stBtn = e.target.closest('[data-sb-strat]');
        if (stBtn) {
          const pi = parseInt(stBtn.dataset.sbP, 10);
          if (!this._canEditSeat(pi)) return;
          const parsedCost = parseInt(stBtn.dataset.sbCost, 10);
          const cost = Number.isFinite(parsedCost) ? Math.max(0, parsedCost) : 1;
          const nm = stBtn.dataset.sbStrat;
          const p = g.players[pi];
          if (p) {
            if (p.cp < cost) {
              this.onToast(`⚠️ ${p.name} only has ${p.cp} CP (needs ${cost} CP for ${nm}).`);
              return;
            }
            this._pushUndo();
            p.cp -= cost;
            this._pushLog(`${p.name} used ${nm} (-${cost} CP → ${p.cp} left)`);
            this._save();
            this.render();
            this.onToast(`⚡ ${p.name}: ${nm} (-${cost} CP)`);
          }
          return;
        }
        const secModeBtn = e.target.closest('[data-sb-sec-mode]');
        if (secModeBtn) {
          const pi = parseInt(secModeBtn.dataset.sbP, 10);
          if (!this._canEditSeat(pi)) return;
          const mode = secModeBtn.dataset.sbSecMode === 'fixed' ? 'fixed' : 'tactical';
          const p = g.players[pi];
          if (p && p.secondaryMode !== mode) {
            this._pushUndo();
            p.secondaryMode = mode;
            p.activeSecondaries = [];
            this._save();
            this.render();
          }
          return;
        }
        const drawBtn = e.target.closest('[data-sb-draw-sec]');
        if (drawBtn) {
          this._drawTacticalCard(parseInt(drawBtn.dataset.sbDrawSec, 10));
          return;
        }
        const redrawBtn = e.target.closest('[data-sb-redraw-sec]');
        if (redrawBtn) {
          const pi = parseInt(redrawBtn.dataset.sbP, 10);
          const cid = redrawBtn.dataset.sbRedrawSec;
          const shuffleBack = redrawBtn.dataset.sbShuffle === '1';
          this._redrawSecondaryFree(pi, cid, shuffleBack);
          return;
        }
        const newOrdBtn = e.target.closest('[data-sb-new-orders]');
        if (newOrdBtn) {
          const pi = parseInt(newOrdBtn.dataset.sbP, 10);
          const cid = newOrdBtn.dataset.sbNewOrders;
          this._newOrdersSwap(pi, cid);
          return;
        }
        const scoreSecBtn = e.target.closest('[data-sb-score-sec]');
        if (scoreSecBtn) {
          const pi = parseInt(scoreSecBtn.dataset.sbP, 10);
          const cid = scoreSecBtn.dataset.sbScoreSec;
          const vp = parseInt(scoreSecBtn.dataset.sbVpVal, 10) || 0;
          this._scoreSecondaryCard(pi, cid, vp);
          return;
        }
        const discSecBtn = e.target.closest('[data-sb-disc-sec]');
        if (discSecBtn) {
          const pi = parseInt(discSecBtn.dataset.sbP, 10);
          const cid = discSecBtn.dataset.sbDiscSec;
          const gainCp = discSecBtn.dataset.sbGainCp === '1';
          this._discardSecondaryForCp(pi, cid, gainCp);
          return;
        }
        const vpBtn = e.target.closest('[data-sb-vp]');
        if (vpBtn) {
          const pi = parseInt(vpBtn.dataset.sbP, 10);
          if (!this._canEditSeat(pi)) return;
          const ri = parseInt(vpBtn.dataset.sbRi, 10);
          const kind = vpBtn.dataset.sbKind;
          const delta = parseInt(vpBtn.dataset.sbVp, 10) || 0;
          const p = g.players[pi];
          if (p && p.rounds[ri]) {
            this._pushUndo();
            p.rounds[ri][kind] = Math.max(0, Math.min(ROUND_VP_CAP, (Number(p.rounds[ri][kind]) || 0) + delta));
            this._save();
            this.render();
          }
          return;
        }
        const paintBtn = e.target.closest('[data-sb-painted]');
        if (paintBtn) {
          const pi = parseInt(paintBtn.dataset.sbPainted, 10);
          if (!this._canEditSeat(pi)) return;
          if (g.players[pi]) {
            this._pushUndo();
            g.players[pi].painted = !g.players[pi].painted;
            this._save();
            this.render();
          }
          return;
        }
        const loadBfBtn = e.target.closest('[data-sb-load-bf]');
        if (loadBfBtn) {
          if (g.gameDay) return;
          const pi = parseInt(loadBfBtn.dataset.sbLoadBf, 10);
          if (!this._canEditSeat(pi)) return;
          const pickSel = this.container.querySelector(`[data-sb-bf-pick="${pi}"]`);
          const chosenArmyId = pickSel && pickSel.value ? pickSel.value : null;
          const info = this.getActiveBattleForgeArmy(chosenArmyId);
          if (!info) {
            this.onToast('Build an army in 🛡️ Army Builder first to load it here!');
            return;
          }
          const p = g.players[pi];
          if (p) {
            this._pushUndo();
            applyArmyToMatchPlayer(p, info);
            if (Array.isArray(info.configuredUnits)) {
              if (!Array.isArray(g.matchArmies)) g.matchArmies = [null, null];
              g.matchArmies[pi] = snapshotMatchArmy(info);
            }
            const pm1 = resolvePrimaryMission(g.players[0].forceDisposition, g.players[1].forceDisposition);
            g.primaryMissionId = pm1.id;
            const remCnt = (p.unitReminders || []).length;
            const paintNote = info.battleReadyPct ? ` · 🎨 ${info.battleReadyPct}% Battle Ready` : '';
            this._pushLog(`Loaded "${p.name}" (${p.faction} · ${FORCE_DISPOSITIONS.find((d) => d.id === p.forceDisposition).name}${paintNote}${remCnt ? ` · ${remCnt} reminders` : ''}) into Player ${pi + 1}`);
            this._save();
            this.render();
            this.onToast(`🛡️ Loaded "${p.name}" + ${remCnt} Unit Phase/Once-Per-Battle Reminders into Player ${pi + 1}!`);
          }
          return;
        }
        const remToggleBtn = e.target.closest('[data-sb-rem-toggle]');
        if (remToggleBtn) {
          const pi = parseInt(remToggleBtn.dataset.sbP, 10);
          if (!this._canEditSeat(pi)) return;
          const rid = remToggleBtn.dataset.sbRemToggle;
          const p = g.players[pi];
          const rem = p && (p.unitReminders || []).find((r) => r.id === rid);
          if (rem) {
            this._pushUndo();
            rem.used = !rem.used;
            this._pushLog(`${p.name}: ${rem.used ? '✓ Used' : '↺ Reset'} ${rem.unit} — ${rem.title}${rem.cadence === 'battle' ? ' [Once/Battle]' : ''}`);
            this._save();
            this.render();
          }
          return;
        }
        const remInspBtn = e.target.closest('[data-sb-rem-inspect]');
        if (remInspBtn) {
          const pi = parseInt(remInspBtn.dataset.sbP, 10);
          const rid = remInspBtn.dataset.sbRemInspect;
          if (pi === 0 || pi === 1) {
            this._inspectedReminder[pi] = this._inspectedReminder[pi] === rid ? null : rid;
            this.render();
          }
          return;
        }
        const remResetTurnBtn = e.target.closest('[data-sb-rem-reset-turn]');
        if (remResetTurnBtn) {
          const pi = parseInt(remResetTurnBtn.dataset.sbRemResetTurn, 10);
          if (!this._canEditSeat(pi)) return;
          const p = g.players[pi];
          if (p && Array.isArray(p.unitReminders)) {
            this._pushUndo();
            for (const r of p.unitReminders) {
              if (r && r.cadence !== 'battle') r.used = false;
            }
            this._save();
            this.render();
            this.onToast(`↺ Reset per-turn ability reminders for ${p.name} (Once-Per-Battle states preserved).`);
          }
          return;
        }
        const remDrawerSum = e.target.closest('[data-sb-rem-drawer] > summary');
        if (remDrawerSum) {
          const detEl = remDrawerSum.parentElement;
          const pi = parseInt(detEl.dataset.sbRemDrawer, 10);
          setTimeout(() => {
            if (detEl.open) this._openRemDrawers.add(pi);
            else this._openRemDrawers.delete(pi);
          }, 0);
        }
        const addBsBtn = e.target.closest('[data-sb-add-bs]');
        if (addBsBtn) {
          const pi = parseInt(addBsBtn.dataset.sbAddBs, 10);
          if (!this._canEditSeat(pi)) return;
          const inp = this.container.querySelector(`#inpSbBs${pi}`);
          const val = inp ? inp.value.trim() : '';
          if (val && g.players[pi]) {
            this._pushUndo();
            if (!Array.isArray(g.players[pi].battleShockedUnits)) g.players[pi].battleShockedUnits = [];
            g.players[pi].battleShockedUnits.push(val);
            this._pushLog(`${g.players[pi].name}: 😱 ${val} is Battle-shocked`);
            this._save();
            this.render();
          }
          return;
        }
        const rmBsBtn = e.target.closest('[data-sb-rm-bs]');
        if (rmBsBtn) {
          const pi = parseInt(rmBsBtn.dataset.sbP, 10);
          if (!this._canEditSeat(pi)) return;
          const idx = parseInt(rmBsBtn.dataset.sbRmBs, 10);
          if (g.players[pi] && Array.isArray(g.players[pi].battleShockedUnits)) {
            this._pushUndo();
            g.players[pi].battleShockedUnits.splice(idx, 1);
            this._save();
            this.render();
          }
          return;
        }
        if (e.target.closest('#btnSbCreateTournament')) {
          const nmInp = this.container.querySelector('#inpSbTourName');
          const fmtSel = this.container.querySelector('#selSbTourFormat');
          const fmtId = (fmtSel && fmtSel.value) || 'rtt3';
          const p1 = g.players[0] || {};
          const run = createTournamentRun({
            name: (nmInp && nmInp.value.trim()) || '',
            formatId: fmtId,
            faction: p1.faction || 'Space Marines',
            detachment: p1.detachment || ''
          });
          this.tournaments.unshift(run);
          this.activeTournamentId = run.id;
          this._saveTournaments();
          this.render();
          this.onToast(`🏆 Started ${run.name} (${run.formatLabel})!`);
          return;
        }
        if (e.target.closest('#btnSbDeleteTournament')) {
          const run = this._getActiveTournament();
          if (run) {
            this.tournaments = this.tournaments.filter((t) => t.id !== run.id);
            this.activeTournamentId = this.tournaments[0] ? this.tournaments[0].id : null;
            this._saveTournaments();
            this.render();
            this.onToast(`🗑 Deleted event "${run.name}".`);
          }
          return;
        }
        if (e.target.closest('#btnSbCopyTourRecap')) {
          const run = this._getActiveTournament();
          if (run) {
            const txt = formatTournamentRecapText(run);
            this._copyTextWithFallback(txt, '📋 Copied Discord / BCP Tournament Recap to clipboard!');
          }
          return;
        }
        if (e.target.closest('#btnSbImportNextRound')) {
          const run = this._getActiveTournament();
          if (run && run.rounds) {
            const nextIdx = run.rounds.findIndex((r) => !r.played);
            this._importScoreboardIntoTournamentRound(nextIdx >= 0 ? nextIdx : run.rounds.length - 1);
          }
          return;
        }
        const impSlotBtn = e.target.closest('[data-sb-tour-import-rd]');
        if (impSlotBtn) {
          const rIdx = parseInt(impSlotBtn.dataset.sbTourImportRd, 10);
          if (!Number.isNaN(rIdx)) this._importScoreboardIntoTournamentRound(rIdx);
          return;
        }
        const togPlayedBtn = e.target.closest('[data-sb-tour-played-rd]');
        if (togPlayedBtn) {
          const rIdx = parseInt(togPlayedBtn.dataset.sbTourPlayedRd, 10);
          const run = this._getActiveTournament();
          if (run && run.rounds && run.rounds[rIdx]) {
            run.rounds[rIdx].played = !run.rounds[rIdx].played;
            this._saveTournaments();
            this.render();
          }
          return;
        }
        if (e.target.closest('#btnSbCopyReport')) {
          const txt = formatMatchReportText(g);
          this._copyTextWithFallback(txt, '📋 Copied 11th Ed Match Report to clipboard!');
          return;
        }
        if (e.target.closest('#btnSbResetGame')) {
          if (!this._canEditGlobal(false)) return;
          this._pushUndo();
          if (this.timerRunning) this._stopClockTicker();
          this.giantClockOpen = false;
          this.game = createDefaultGameState();
          this._clockBaseElapsed = [0, 0];
          this._clockAnchorMs = 0;
          this._save();
          this.render();
          this.onToast('↺ Started a fresh 5-Round Chapter Approved 2026–27 Game!');
        }
      });

      this.container.addEventListener('change', (e) => {
        const g = this.game;
        if (e.target.form?.id === 'sbGameDayForm') {
          this.gameDayDraft = Object.fromEntries(new FormData(e.target.form));
          this._previewGameDayMissions(e.target.form);
          return;
        }
        if (e.target.id === 'selSbActiveTournament') {
          this.activeTournamentId = e.target.value;
          this.render();
          return;
        }
        const tourField = e.target.closest('[data-sb-tour-field]');
        if (tourField) {
          const run = this._getActiveTournament();
          const rIdx = parseInt(tourField.dataset.sbTourRd, 10);
          const field = tourField.dataset.sbTourField;
          if (run && run.rounds && run.rounds[rIdx]) {
            const slot = run.rounds[rIdx];
            if (field === 'myVp' || field === 'oppVp') {
              slot[field] = Math.max(0, Math.min(MAX_TOTAL_VP, parseInt(tourField.value, 10) || 0));
              slot.played = true;
            } else {
              slot[field] = String(tourField.value || '').trim();
              if (field === 'oppFaction' && slot[field]) slot.played = true;
            }
            this._saveTournaments();
            this.render();
          }
          return;
        }
        if (e.target.id === 'selSbSecretFd') {
          this._secret.myDraftFd = normalizeDispositionId(e.target.value);
          return;
        }
        if (e.target.id === 'selSbSecretMode') {
          this._secret.myDraftMode = e.target.value === 'fixed' ? 'fixed' : 'tactical';
          return;
        }
        if (e.target.id === 'selSbDeployment') {
          if (!this._canEditGlobal(false)) { this.render(); return; }
          this._pushUndo();
          this._setDeployment(e.target.value);
          this._save();
          this.render();
          return;
        }
        if (e.target.id === 'selSbClockPreset') {
          if (!this._canEditGlobal(false)) { this.render(); return; }
          this._pushUndo();
          g.clockBudgetSec = Math.max(0, parseInt(e.target.value, 10) || 0);
          const preset = CLOCK_PRESETS.find((c) => c.sec === g.clockBudgetSec) || CLOCK_PRESETS[0];
          this._pushLog(`Chess Clock Mode set to: ${preset.label}`);
          this._save();
          this.render();
          this.onToast(`⏰ Clock set to ${preset.label}${g.clockBudgetSec > 0 ? ' (15m & 5m audio chimes active!)' : ''}`);
          return;
        }
        if (e.target.id === 'selSbMirroredPrim') {
          if (!this._canEditGlobal(false)) { this.render(); return; }
          this._pushUndo();
          g.mirroredPrimaryId = e.target.value || MIRRORED_PRIMARY_IDS[0];
          const pm = PRIMARY_MISSIONS.find((m) => m.id === g.mirroredPrimaryId) || PRIMARY_MISSIONS[0];
          this._pushLog(`Mirrored World Primary set to: ${pm.name}`);
          this._save();
          this.render();
          return;
        }
        if (e.target.id === 'selSbTwist') {
          if (!this._canEditGlobal(false)) { this.render(); return; }
          this._pushUndo();
          g.twistId = e.target.value || 'none';
          if (g.twistId === 'mirrored-world' && !MIRRORED_PRIMARY_IDS.includes(g.mirroredPrimaryId)) {
            g.mirroredPrimaryId = MIRRORED_PRIMARY_IDS[0];
          }
          const tw = TWIST_DECK.find((t) => t.id === g.twistId) || TWIST_DECK[0];
          this._pushLog(`Twist Card set to: ${tw.name}`);
          this._save();
          this.render();
          return;
        }
        const pickTacSel = e.target.closest('[data-sb-pick-tac]');
        if (pickTacSel) {
          const pi = parseInt(pickTacSel.dataset.sbPickTac, 10);
          if (!this._canEditSeat(pi)) { this.render(); return; }
          const cid = pickTacSel.value;
          const p = g.players[pi];
          if (p && cid && VALID_SEC_IDS.has(cid) && !p.activeSecondaries.includes(cid) && p.activeSecondaries.length < 2) {
            this._pushUndo();
            p.activeSecondaries.push(cid);
            const card = SECONDARY_DECK.find((c) => c.id === cid);
            if (card) {
              this._pushLog(`${p.name} logged physical Tactical card: ${card.name}`);
              this.onToast(`🃏 Logged physical Tactical card "${card.name}"!`);
            }
            this._save();
            this.render();
          }
          return;
        }
        const fdSel = e.target.closest('[data-sb-fd]');
        if (fdSel) {
          const pi = parseInt(fdSel.dataset.sbFd, 10);
          if (!this._canEditSeat(pi)) { this.render(); return; }
          if (g.players[pi]) {
            this._pushUndo();
            g.players[pi].forceDisposition = normalizeDispositionId(fdSel.value);
            const pm1 = resolvePrimaryMission(g.players[0].forceDisposition, g.players[1].forceDisposition);
            g.primaryMissionId = pm1.id;
            const myPm = resolvePrimaryMission(g.players[pi].forceDisposition, g.players[1 - pi].forceDisposition);
            this._pushLog(`${g.players[pi].name} selected Force Disposition → Primary Mission: ${myPm.name}`);
            this._save();
            this.render();
          }
          return;
        }
        if (e.target.id === 'inpSbMission') {
          if (!this._canEditGlobal(false)) { this.render(); return; }
          g.missionName = e.target.value;
          this._save();
          return;
        }
        const addFixedSel = e.target.closest('[data-sb-add-fixed]');
        if (addFixedSel) {
          const pi = parseInt(addFixedSel.dataset.sbAddFixed, 10);
          if (!this._canEditSeat(pi)) { this.render(); return; }
          const cid = addFixedSel.value;
          const p = g.players[pi];
          if (p && cid && FIXED_SEC_IDS.has(cid) && !p.activeSecondaries.includes(cid) && p.activeSecondaries.length < 2) {
            this._pushUndo();
            p.activeSecondaries.push(cid);
            const card = SECONDARY_DECK.find((c) => c.id === cid);
            if (card) this._pushLog(`${p.name} locked Fixed Secondary: ${card.name}`);
            this._save();
            this.render();
          }
          return;
        }
        const fSel = e.target.closest('[data-sb-faction]');
        if (fSel) {
          const pi = parseInt(fSel.dataset.sbFaction, 10);
          if (!this._canEditSeat(pi)) { this.render(); return; }
          if (g.players[pi]) {
            g.players[pi].faction = fSel.value;
            const facDets = this.getDetachmentsForFaction(fSel.value) || [];
            const curDetLow = String(g.players[pi].detachment || '').trim().toLowerCase();
            if (!facDets.some((dn) => dn.toLowerCase() === curDetLow)) {
              g.players[pi].detachment = facDets[0] || '';
            }
            g.players[pi].detachmentStratagems = null;
            g.players[pi].unitReminders = [];
            this._inspectedReminder[pi] = null;
            for (const k of [...this._expandedDetStrats]) {
              if (k.startsWith(`${pi}::`)) this._expandedDetStrats.delete(k);
            }
            this._save();
            this.render();
          }
          return;
        }
        const nInp = e.target.closest('[data-sb-pname]');
        if (nInp) {
          const pi = parseInt(nInp.dataset.sbPname, 10);
          if (!this._canEditSeat(pi)) { this.render(); return; }
          if (g.players[pi]) {
            g.players[pi].name = nInp.value.trim() || `Player ${pi + 1}`;
            this._save();
          }
          return;
        }
        const dInp = e.target.closest('[data-sb-det]');
        if (dInp) {
          const pi = parseInt(dInp.dataset.sbDet, 10);
          if (!this._canEditSeat(pi)) { this.render(); return; }
          if (g.players[pi]) {
            g.players[pi].detachment = dInp.value.trim();
            g.players[pi].detachmentStratagems = null;
            g.players[pi].unitReminders = [];
            this._inspectedReminder[pi] = null;
            for (const k of [...this._expandedDetStrats]) {
              if (k.startsWith(`${pi}::`)) this._expandedDetStrats.delete(k);
            }
            this._save();
            this.render();
          }
        }
      });
    }

    render() {
      if (!this.container) return;
      const g = this.game;
      const savedBfArmies = this.getBattleForgeArmies() || [];
      const s0 = computePlayerScore(g.players[0]);
      const s1 = computePlayerScore(g.players[1]);
      const curPhase = PHASES[g.phaseIdx] || PHASES[0];
      const curDep = DEPLOYMENTS.find((d) => d.id === g.deploymentId) || DEPLOYMENTS[0];
      const curTwist = TWIST_DECK.find((t) => t.id === g.twistId) || TWIST_DECK[0];
      const factions = this.getFactions();
      this._syncBadge();

      const renderSecondaryDeckBox = (p, pi) => {
        const isFixed = p.secondaryMode === 'fixed';
        const cards = (p.activeSecondaries || []).map((id) => SECONDARY_DECK.find((c) => c.id === id)).filter(Boolean);
        const fixedChoices = SECONDARY_DECK.filter((c) => c.fixedOk && !p.activeSecondaries.includes(c.id));
        const usedSet = new Set([...(p.activeSecondaries || []), ...(p.usedSecondaries || [])]);
        const tacChoices = SECONDARY_DECK.filter((c) => !usedSet.has(c.id));
        const remDeck = SECONDARY_DECK.length - (p.usedSecondaries || []).length - cards.length;
        return `
          <div class="sb-sec-deck">
            <div class="sb-sec-head">
              <span class="sb-mini-lbl">🃏 11th Ed Secondary Deck (${isFixed ? '4 Official Fixed' : `${Math.max(0, remDeck)}/${SECONDARY_DECK.length} Left`})</span>
              <div class="sb-sec-mode-group">
                <button type="button" class="preset-pill ${!isFixed ? 'active-pill' : ''}" data-sb-p="${pi}" data-sb-sec-mode="tactical">Tactical (18)</button>
                <button type="button" class="preset-pill ${isFixed ? 'active-pill' : ''}" data-sb-p="${pi}" data-sb-sec-mode="fixed">Fixed (4)</button>
              </div>
              ${!isFixed
                ? `<button type="button" class="btn btn-xs btn-primary" data-sb-draw-sec="${pi}" ${cards.length >= 2 ? 'disabled' : ''}>🃏 Draw Card (${cards.length}/2)</button>
                   ${cards.length < 2 && tacChoices.length ? `
                     <select class="sb-fixed-sel sb-tac-pick-sel" data-sb-pick-tac="${pi}" aria-label="Pick Physical Tactical Card">
                       <option value="">＋ Pick Physical Card…</option>
                       ${tacChoices.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
                     </select>
                   ` : ''}`
                : (cards.length < 2
                  ? `<select class="sb-fixed-sel" data-sb-add-fixed="${pi}" aria-label="Pick Fixed Secondary">
                       <option value="">＋ Pick Fixed Secondary (${cards.length}/2)…</option>
                       ${fixedChoices.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${(c.fixedOpts || []).map((o) => o.vp).join('/')} VP · Max 20)</option>`).join('')}
                     </select>`
                  : `<span class="sb-mini-lbl" style="color:var(--success);">2/2 Fixed Locked</span>`)}
            </div>
            ${cards.length ? `
              <div class="sb-sec-cards">
                ${cards.map((c) => {
                  const opts = isFixed ? (c.fixedOpts || [{ vp: c.vpLow, label: `+${c.vpLow} VP` }]) : (c.tacticalOpts || [{ vp: c.vpHigh, label: `+${c.vpHigh} VP` }]);
                  const fixedEarned = isFixed ? (Number((p.fixedCardVp || {})[c.id]) || 0) : 0;
                  const canFreeRedraw = !isFixed && (
                    (g.round === 1 && (c.rd1OptionalRedraw || c.rd1AutoRedraw)) ||
                    Boolean(c.redrawable) ||
                    (c.conflictCardId && p.activeSecondaries.includes(c.conflictCardId))
                  );
                  const freeShuffleBack = Boolean((g.round === 1 && (c.rd1OptionalRedraw || c.rd1AutoRedraw)) || c.conflictCardId);
                  return `
                    <div class="sb-sec-card">
                      <div class="sb-sec-card-top">
                        <div class="sb-sec-title-wrap">
                          <strong>${esc(c.name)}</strong>
                          <span class="sb-sec-badge ${c.fixedOk ? 'dual' : 'tac'}">${c.fixedOk ? 'FIXED / TACTICAL' : 'TACTICAL'}</span>
                          ${isFixed ? `<span class="sb-fixed-cap-pill ${fixedEarned >= FIXED_CARD_CAP ? 'capped' : ''}">${fixedEarned}/${FIXED_CARD_CAP} VP</span>` : ''}
                        </div>
                        <div class="sb-sec-card-btns">
                          ${opts.map((o) => `<button type="button" class="btn btn-xs btn-primary" data-sb-p="${pi}" data-sb-score-sec="${esc(c.id)}" data-sb-vp-val="${o.vp}" ${isFixed && fixedEarned >= FIXED_CARD_CAP ? 'disabled' : ''}>✓ ${esc(o.label)}</button>`).join('')}
                          ${canFreeRedraw ? `<button type="button" class="btn btn-xs" data-sb-p="${pi}" data-sb-redraw-sec="${esc(c.id)}" data-sb-shuffle="${freeShuffleBack ? '1' : '0'}" title="${esc(c.whenDrawn || 'Official When Drawn redraw rule')}">🔄 Free Redraw</button>` : ''}
                          ${!isFixed && !p.newOrdersUsed ? `<button type="button" class="btn btn-xs" data-sb-p="${pi}" data-sb-new-orders="${esc(c.id)}" title="Once per battle (End of Command Phase): spend 1 CP to discard & draw a new Tactical card">⚡ New Orders (-1 CP)</button>` : ''}
                          ${!isFixed
                            ? `<button type="button" class="btn btn-xs" data-sb-p="${pi}" data-sb-disc-sec="${esc(c.id)}" data-sb-gain-cp="1" title="Discard at end of your turn for +1 CP">♻ +1 CP</button>`
                            : `<button type="button" class="btn btn-xs" data-sb-p="${pi}" data-sb-disc-sec="${esc(c.id)}" data-sb-gain-cp="0" title="Remove Fixed card">✕</button>`}
                        </div>
                      </div>
                      <div class="sb-sec-card-hint"><em>${esc(c.timing)}:</em> ${esc(c.hint)}</div>
                      ${c.whenDrawn ? `<div class="sb-sec-when-drawn"><strong>When Drawn:</strong> ${esc(c.whenDrawn)}</div>` : ''}
                    </div>
                  `;
                }).join('')}
              </div>
            ` : `<div class="sb-sec-empty">${isFixed ? 'Select 2 of the <strong>4 official Fixed Secondary missions</strong> above (max 20 VP each · 45 VP Secondary total).' : 'Tap <strong>Draw Card</strong> to draw up to 2 cards from the <strong>18-card Chapter Approved 2026–27</strong> Tactical deck (score into Rd ' + g.round + ' or discard for +1 CP).'}</div>`}
          </div>
        `;
      };

      const renderPlayerCard = (p, pi, sc, oppSc) => {
        const opp = g.players[1 - pi];
        const isActive = g.activePlayer === pi;
        const isLeading = sc.total > oppSc.total;
        const fCol = this.getFactionColor(p.faction);
        const myFd = FORCE_DISPOSITIONS.find((d) => d.id === p.forceDisposition) || FORCE_DISPOSITIONS[0];
        const oppFd = FORCE_DISPOSITIONS.find((d) => d.id === opp.forceDisposition) || FORCE_DISPOSITIONS[0];
        const rawMyPrim = resolvePrimaryMission(p.forceDisposition, opp.forceDisposition);
        const rawOppPrim = resolvePrimaryMission(opp.forceDisposition, p.forceDisposition);
        const mirroredPrim = curTwist.mirrorsPrimary
          ? (PRIMARY_MISSIONS.find((m) => m.id === g.mirroredPrimaryId) || PRIMARY_MISSIONS[0])
          : null;
        const myPrim = mirroredPrim || (curTwist.swapsPrimary ? rawOppPrim : rawMyPrim);
        const hasRichSavedStrats = Array.isArray(p.detachmentStratagems) && p.detachmentStratagems.length > 0 && p.detachmentStratagems.some((s) => s && (s.effect || s.when || s.description));
        const detStrats = hasRichSavedStrats
          ? p.detachmentStratagems
          : (this.getStratagemsForDetachment(p.faction, p.detachment) || []);
        this._lastDetStrats[pi] = detStrats;
        const inspectedCore = this._inspectedCoreStrat[pi]
          ? QUICK_STRATS.find((s) => s.id === this._inspectedCoreStrat[pi])
          : null;
        const usableCoreNow = QUICK_STRATS.filter((st) => isStratUsableInPhase(st, curPhase.id, isActive, g.round));
        const usableDetNow = detStrats.filter((st) => isStratUsableInPhase(st, curPhase.id, isActive, g.round));
        const unitReminders = Array.isArray(p.unitReminders) ? p.unitReminders : [];
        const usableRemNow = unitReminders.filter((rm) => isReminderUsableInPhase(rm, curPhase.id, isActive));
        const onceBattleRems = unitReminders.filter((rm) => rm.cadence === 'battle');
        const inspectedRem = this._inspectedReminder[pi]
          ? unitReminders.find((rm) => rm.id === this._inspectedReminder[pi])
          : null;
        const phaseActions = getPhaseActionsForPlayer(p, curPhase.id, isActive, g.round, myPrim);
        const cardLocked = !this._canEditSeat(pi, true);
        return `
          <article class="sb-player-card ${isActive ? 'is-turn' : ''} ${cardLocked ? 'sb-card-locked' : ''}" style="--sb-col:${fCol};">
            ${cardLocked ? `<div class="sb-card-lock-ribbon">${this.liveSync && this.liveSync.role === 'spectator' ? '👁️ Spectator View (Read-Only)' : `🔒 Controlled by Player ${pi + 1}'s Phone`}</div>` : ''}
            <div class="sb-card-top">
              <div class="sb-player-id">
                <input type="text" class="sb-name-inp" data-sb-pname="${pi}" value="${esc(p.name)}" aria-label="Player ${pi + 1} Name" />
                <div class="sb-fac-row">
                  <select data-sb-faction="${pi}" aria-label="Player ${pi + 1} Faction">
                    ${factions.map((f) => `<option value="${esc(f)}" ${f === p.faction ? 'selected' : ''}>${esc(f)}</option>`).join('')}
                  </select>
                  ${(() => {
                    const facDets = this.getDetachmentsForFaction(p.faction) || [];
                    const curDet = String(p.detachment || '').trim();
                    if (facDets.length) {
                      const hasCur = curDet && facDets.some((dn) => dn.toLowerCase() === curDet.toLowerCase());
                      const opts = hasCur ? facDets : (curDet ? [curDet, ...facDets] : facDets);
                      const selVal = curDet || facDets[0];
                      return `
                        <select class="sb-det-sel" data-sb-det="${pi}" aria-label="Player ${pi + 1} Detachment">
                          ${opts.map((dn) => `<option value="${esc(dn)}" ${dn.toLowerCase() === selVal.toLowerCase() ? 'selected' : ''}>${esc(dn)}</option>`).join('')}
                        </select>
                      `;
                    }
                    return `<input type="text" class="sb-det-inp" data-sb-det="${pi}" value="${esc(curDet)}" placeholder="Detachment…" aria-label="Player ${pi + 1} Detachment" />`;
                  })()}
                  ${!g.gameDay && savedBfArmies.length > 1 ? `
                    <select class="sb-bf-pick-sel" data-sb-bf-pick="${pi}" aria-label="Pick Battle Forge Army for Player ${pi + 1}">
                      ${savedBfArmies.map((a) => `<option value="${esc(a.id)}">${esc(a.name)} (${esc(a.faction)})</option>`).join('')}
                    </select>
                  ` : ''}
                  ${!g.gameDay ? `<button type="button" class="btn btn-xs" data-sb-load-bf="${pi}" title="Import faction, detachment, Force Disposition, Stratagems &amp; Per-Unit Phase/Once-Per-Battle Reminders from Battle Forge">🛡️ Load Army</button>` : ''}
                </div>
              </div>
              <div class="sb-total-box ${isLeading ? 'leading' : ''}">
                <div class="sb-total-num">${sc.total}</div>
                <div class="sb-total-lbl">TOTAL VP</div>
              </div>
            </div>

            <!-- Official 11th Ed Asymmetric Force Disposition & Auto-Resolved Primary Mission -->
            <div class="sb-primary-card">
              <div class="sb-fd-row">
                <span class="sb-mini-lbl">🎯 Force Disposition:</span>
                <select class="sb-fd-sel" data-sb-fd="${pi}" aria-label="Player ${pi + 1} Force Disposition">
                  ${FORCE_DISPOSITIONS.map((d) => `<option value="${esc(d.id)}" ${d.id === myFd.id ? 'selected' : ''}>${d.icon} ${esc(d.name)}</option>`).join('')}
                </select>
                <span class="sb-prim-arrow">vs ${oppFd.icon} ${esc(oppFd.name)} →</span>
                <strong class="sb-prim-name">${esc(myPrim.name)}${curTwist.mirrorsPrimary ? ' 🪞 (Mirrored!)' : (curTwist.swapsPrimary ? ' 🔀 (Swapped!)' : '')}</strong>
              </div>
              <div class="sb-prim-summary">${esc(myPrim.summary)}</div>
            </div>

            <div class="sb-status-strip">
              <button type="button" class="btn btn-xs ${isActive ? 'btn-primary' : ''}" data-sb-active-p="${pi}">
                ${isActive ? '⚔️ Active Turn' : 'Set Active Turn'}
              </button>
              ${(() => {
                const clk = getPlayerClockDisplay(p, g.clockBudgetSec);
                const stCls = clk.status !== 'normal' ? `clock-${clk.status}` : '';
                return `<span class="sb-clock-pill ${stCls}" title="${clk.isCountdown ? 'Tournament Chess Clock (Countdown · chimes at 15:00, 5:00 & 0:00)' : 'Player turn elapsed clock'}">${clk.isCountdown ? '⏰' : '⏱'} <strong data-sb-clock="${pi}">${esc(clk.text)}</strong></span>`;
              })()}
              <div class="sb-cp-box">
                <span class="sb-cp-lbl">CP</span>
                <button type="button" class="btn btn-xs" data-sb-p="${pi}" data-sb-cp="-1" aria-label="Decrease ${esc(p.name)} Command Points">−</button>
                <strong class="sb-cp-val">${p.cp}</strong>
                <button type="button" class="btn btn-xs btn-primary" data-sb-p="${pi}" data-sb-cp="1" aria-label="Increase ${esc(p.name)} Command Points">+</button>
              </div>
              <button type="button" class="toggle-chip ${p.painted ? 'on' : ''}" data-sb-painted="${pi}" style="padding:3px 8px;font-size:11px;">
                <span class="dot"></span> 🎨 Battle Ready (+10)
              </button>
            </div>

            <!-- Live "Usable Right Now" Phase Assistant for This Player -->
            <div class="sb-phase-now-box ${isActive ? 'is-my-turn' : 'is-opp-turn'}">
              <div class="sb-phase-now-head">
                <strong>✨ Usable Now — ${esc(curPhase.label)} (${isActive ? 'Your Turn' : "Opponent's Turn"})</strong>
                <span class="sb-phase-now-count">${usableCoreNow.length} Core${usableDetNow.length ? ` · ${usableDetNow.length} Det` : ''}${usableRemNow.length ? ` · ${usableRemNow.length} Unit` : ''}</span>
              </div>
              ${usableRemNow.length ? `
                <div class="sb-rem-now-strip">
                  ${usableRemNow.slice(0, 6).map((rm) => `
                    <span class="sb-rem-now-chip ${rm.cadence === 'battle' ? 'is-once' : ''}">
                      <button type="button" class="sb-rem-chip-chk" data-sb-p="${pi}" data-sb-rem-toggle="${esc(rm.id)}" title="Mark ${esc(rm.title)} as Used">☐</button>
                      <button type="button" class="sb-rem-chip-lbl" data-sb-p="${pi}" data-sb-rem-inspect="${esc(rm.id)}" title="${esc(rm.text)}">
                        ${rm.cadence === 'battle' ? '🌟' : '⚡'} <b>${esc(rm.unit)}</b>: ${esc(rm.title)}${rm.cadence === 'battle' ? ' <em>[1×]</em>' : ''}
                      </button>
                    </span>
                  `).join('')}
                </div>
                ${inspectedRem ? `
                  <div class="sb-rem-inspect-card">
                    <div class="sb-rem-insp-top">
                      <strong>${inspectedRem.cadence === 'battle' ? '🌟' : '⚡'} ${esc(inspectedRem.unit)} — ${esc(inspectedRem.title)}</strong>
                      <div style="display:flex;gap:4px;">
                        <button type="button" class="btn btn-xs btn-primary" data-sb-p="${pi}" data-sb-rem-toggle="${esc(inspectedRem.id)}">${inspectedRem.used ? '↺ Uncheck' : '✓ Mark Used'}</button>
                        <button type="button" class="btn btn-xs" data-sb-p="${pi}" data-sb-rem-inspect="${esc(inspectedRem.id)}">✕</button>
                      </div>
                    </div>
                    <div class="sb-rem-insp-txt">${esc(inspectedRem.text)}</div>
                  </div>
                ` : ''}
              ` : ''}
              ${phaseActions.length ? `
                <div class="sb-phase-actions-list">
                  ${phaseActions.map((a) => `<span class="sb-phase-act-item">${a.icon} ${esc(a.label)}</span>`).join('')}
                </div>
              ` : ''}
              <div class="sb-phase-now-pills">
                ${usableCoreNow.map((st) => {
                  const isOpen = inspectedCore && inspectedCore.id === st.id;
                  return `
                    <button type="button" class="sb-now-pill is-core ${stratTurnClass(st.turn)} ${isOpen ? 'is-open' : ''}" data-sb-p="${pi}" data-sb-inspect-core="${esc(st.id)}" data-sb-core-id="${esc(st.id)}" data-sb-strat-tip="core" title="${esc(stratPlainTooltip(st))}">
                      ${st.icon} ${esc(st.name)} <b>${st.cp}CP</b>
                    </button>
                  `;
                }).join('')}
                ${usableDetNow.map((st) => {
                  const dKey = `${pi}::${st.name}`;
                  const isExp = this._expandedDetStrats.has(dKey);
                  return `
                    <button type="button" class="sb-now-pill is-det ${stratTurnClass(st.turn)} ${isExp ? 'is-open' : ''}" data-sb-p="${pi}" data-sb-jump-det-strat="${esc(st.name)}" data-sb-det-name="${esc(st.name)}" data-sb-strat-tip="det" title="${esc(stratPlainTooltip(st))}">
                      ⚡ ${esc(st.name)} <b>${st.cp}CP</b>
                    </button>
                  `;
                }).join('')}
              </div>
            </div>

            <!-- Core Stratagems Strip (Hover for Instant Preview · Tap to Read Full Rule & Spend CP) -->
            <div class="sb-strat-section">
              <div class="sb-strat-strip">
                <span class="sb-mini-lbl">All Core Stratagems <span class="sb-strat-hint-inline">(hover or tap)</span>:</span>
                ${QUICK_STRATS.map((st) => {
                  const isOpen = inspectedCore && inspectedCore.id === st.id;
                  const tCls = stratTurnClass(st.turn);
                  const usableNow = isStratUsableInPhase(st, curPhase.id, isActive, g.round);
                  return `
                    <button type="button" class="sb-strat-btn ${tCls} ${usableNow ? 'is-usable-now' : 'is-off-phase'} ${isOpen ? 'is-open' : ''}" data-sb-p="${pi}" data-sb-inspect-core="${esc(st.id)}" data-sb-core-id="${esc(st.id)}" data-sb-strat-tip="core" aria-expanded="${isOpen ? 'true' : 'false'}" title="${esc(stratPlainTooltip(st))}">
                      ${st.icon} ${esc(st.name)} <b>${st.cp}CP</b>${usableNow ? '<span class="sb-now-dot" title="Usable this phase">NOW</span>' : ''}
                    </button>
                  `;
                }).join('')}
              </div>

              ${inspectedCore ? `
                <div class="sb-strat-detail-card ${stratTurnClass(inspectedCore.turn)}">
                  <div class="sb-sdc-head">
                    <div class="sb-sdc-title-wrap">
                      <strong>${inspectedCore.icon} ${esc(inspectedCore.name)}</strong>
                      <span class="sb-sdc-meta">${esc(inspectedCore.turn)} · ${esc(inspectedCore.phase)}${isStratUsableInPhase(inspectedCore, curPhase.id, isActive, g.round) ? ' · ✨ USABLE NOW' : ' · (Different phase/turn)'}</span>
                    </div>
                    <div class="sb-sdc-actions">
                      <button type="button" class="btn btn-xs btn-primary" data-sb-p="${pi}" data-sb-strat="${esc(inspectedCore.name)}" data-sb-cost="${inspectedCore.cp}" ${p.cp < inspectedCore.cp ? `title="Not enough CP (${p.cp} CP available)"` : ''}>
                        ⚡ Use (${inspectedCore.cp} CP)
                      </button>
                      <button type="button" class="btn btn-xs" data-sb-close-core="${pi}" aria-label="Close stratagem rules">✕</button>
                    </div>
                  </div>
                  <div class="sb-sdc-body">
                    ${inspectedCore.when ? `<div><b>WHEN:</b> ${formatStratProse(inspectedCore.when)}</div>` : ''}
                    ${inspectedCore.target ? `<div><b>TARGET:</b> ${formatStratProse(inspectedCore.target)}</div>` : ''}
                    ${inspectedCore.effect ? `<div><b>EFFECT:</b> ${formatStratProse(inspectedCore.effect)}</div>` : ''}
                    ${inspectedCore.restrictions ? `<div class="sb-sdc-restr"><b>RESTRICTIONS:</b> ${formatStratProse(inspectedCore.restrictions)}</div>` : ''}
                  </div>
                </div>
              ` : ''}
            </div>

            ${detStrats.length ? `
              <details class="sb-det-strats-drawer" data-sb-det-drawer="${pi}" ${this._openDetDrawers.has(pi) ? 'open' : ''}>
                <summary>
                  <span>⚡ ${esc(p.detachment || p.faction)} Stratagems (${detStrats.length}${usableDetNow.length ? ` · <em class="sb-det-now-cnt">${usableDetNow.length} usable now</em>` : ''})</span>
                  <span class="w40k-drawer-meta">Hover or tap to read rules &amp; spend CP ▾</span>
                </summary>
                <div class="sb-det-strat-grid">
                  ${detStrats.map((st) => {
                    const dKey = `${pi}::${st.name}`;
                    const isExp = this._expandedDetStrats.has(dKey);
                    const tCls = stratTurnClass(st.turn);
                    const usableNow = isStratUsableInPhase(st, curPhase.id, isActive, g.round);
                    const effRaw = String(st.effect || st.description || '').replace(/\s+/g, ' ').trim();
                    const previewTxt = effRaw.length > 135 ? `${effRaw.slice(0, 134)}…` : effRaw;
                    const metaTxt = [st.turn, st.phase].filter(Boolean).join(' · ');
                    return `
                      <div class="sb-det-strat-row ${tCls} ${usableNow ? 'is-usable-now' : 'is-off-phase'} ${isExp ? 'is-expanded' : ''}" data-sb-p="${pi}" data-sb-det-name="${esc(st.name)}" data-sb-strat-tip="det" title="${esc(stratPlainTooltip(st))}">
                        <div class="sb-det-strat-top">
                          <button type="button" class="sb-det-strat-title-btn" data-sb-toggle-det-strat="${esc(dKey)}" aria-expanded="${isExp ? 'true' : 'false'}">
                            <span class="sb-det-strat-name">${esc(st.name)}</span>
                            ${usableNow ? '<span class="sb-now-dot">NOW</span>' : ''}
                            <span class="sb-det-strat-chev">${isExp ? '▴ Hide' : '▾ Rules'}</span>
                          </button>
                          <button type="button" class="sb-strat-btn sb-det-strat-use-btn" data-sb-p="${pi}" data-sb-strat="${esc(st.name)}" data-sb-cost="${st.cp}" title="Spend ${st.cp} CP on ${esc(st.name)}">
                            ⚡ −<b>${st.cp}CP</b>
                          </button>
                        </div>
                        ${metaTxt ? `<span class="sb-det-strat-phase">${esc(metaTxt)}</span>` : ''}
                        ${isExp ? `
                          <div class="sb-det-strat-full">
                            ${st.when ? `<div><b>WHEN:</b> ${formatStratProse(st.when)}</div>` : ''}
                            ${st.target ? `<div><b>TARGET:</b> ${formatStratProse(st.target)}</div>` : ''}
                            ${(st.effect || st.description) ? `<div><b>EFFECT:</b> ${formatStratProse(st.effect || st.description)}</div>` : ''}
                            ${st.restrictions ? `<div class="sb-sdc-restr"><b>RESTRICTIONS:</b> ${formatStratProse(st.restrictions)}</div>` : ''}
                          </div>
                        ` : (previewTxt ? `<div class="sb-det-strat-desc">${esc(previewTxt)}</div>` : '')}
                      </div>
                    `;
                  }).join('')}
                </div>
              </details>
            ` : ''}

            ${unitReminders.length ? `
              <details class="sb-det-strats-drawer sb-rem-drawer" data-sb-rem-drawer="${pi}" ${this._openRemDrawers.has(pi) ? 'open' : ''}>
                <summary>
                  <span>📋 Roster Abilities &amp; Once-Per-Battle (${unitReminders.filter((r) => !r.used).length}/${unitReminders.length} Ready${onceBattleRems.length ? ` · <em class="sb-det-now-cnt">${onceBattleRems.filter((r) => !r.used).length}/${onceBattleRems.length} 1× Battle</em>` : ''})</span>
                  <span class="w40k-drawer-meta">Tap to check off Used ✓ ▾</span>
                </summary>
                <div class="sb-rem-drawer-body">
                  <div class="sb-rem-drawer-bar">
                    <span style="font-size:11px;color:var(--muted);">Per-turn abilities auto-reset at your next Command Phase · Once-Per-Battle stays ticked all game.</span>
                    <button type="button" class="btn btn-xs" data-sb-rem-reset-turn="${pi}">↺ Reset Turn Ticks</button>
                  </div>
                  <div class="sb-rem-list">
                    ${unitReminders.map((rm) => {
                      const usableNow = isReminderUsableInPhase(rm, curPhase.id, isActive);
                      return `
                        <div class="sb-rem-row ${rm.used ? 'is-used' : ''} ${rm.cadence === 'battle' ? 'is-once' : ''} ${usableNow ? 'is-usable-now' : ''}">
                          <button type="button" class="sb-rem-chk-btn ${rm.used ? 'checked' : ''}" data-sb-p="${pi}" data-sb-rem-toggle="${esc(rm.id)}" aria-pressed="${rm.used ? 'true' : 'false'}">
                            ${rm.used ? '✓ Used' : '☐ Ready'}
                          </button>
                          <div class="sb-rem-info">
                            <div class="sb-rem-title">
                              <strong>${esc(rm.unit)}</strong> <span>${esc(rm.title)}</span>
                              ${rm.cadence === 'battle' ? '<span class="sb-rem-badge-once">1× BATTLE</span>' : `<span class="sb-rem-badge-ph">${esc(rm.phases.join('/').toUpperCase())}</span>`}
                              ${usableNow ? '<span class="sb-now-dot">NOW</span>' : ''}
                            </div>
                            <div class="sb-rem-desc">${esc(rm.text)}</div>
                          </div>
                        </div>
                      `;
                    }).join('')}
                  </div>
                </div>
              </details>
            ` : ''}

            <!-- Official 18-Card Chapter Approved 2026–27 Secondary Deck -->
            ${renderSecondaryDeckBox(p, pi)}

            <!-- Round-by-Round Primary (max 45, 15/rd) & Secondary (max 45, 15/rd) Grid -->
            <div class="sb-vp-table-wrap">
              <div class="sb-vp-mob-totals">
                <span>Primary: <b>${sc.primary}</b>/45</span>
                <span>Secondary: <b>${sc.secondary}</b>/45</span>
                <span>Total: <b>${sc.total}</b>/100</span>
              </div>
              <table class="sb-vp-table">
                <thead>
                  <tr>
                    <th>Rd</th>
                    <th>Primary (Max 45: <b>${sc.primary}</b>/45)</th>
                    <th>Secondary (Max 45: <b>${sc.secondary}</b>/45)</th>
                    <th>Rd Tot</th>
                  </tr>
                </thead>
                <tbody>
                  ${p.rounds.map((r, ri) => {
                    const isCur = (ri + 1) === g.round;
                    const rdSum = (Number(r.primary) || 0) + (Number(r.secondary) || 0);
                    return `
                      <tr class="${isCur ? 'cur-round' : ''}">
                        <td data-vp-col="rd"><strong>R${ri + 1}</strong>${isCur ? '<span class="sb-vp-cur-tag">NOW</span>' : ''}</td>
                        <td data-vp-col="primary">
                          <span class="sb-vp-mob-lbl">PRI</span>
                          <div class="sb-vp-step">
                            <button type="button" data-sb-p="${pi}" data-sb-ri="${ri}" data-sb-kind="primary" data-sb-vp="-5" aria-label="Subtract 5 Round ${ri + 1} Primary VP">−5</button>
                            <button type="button" data-sb-p="${pi}" data-sb-ri="${ri}" data-sb-kind="primary" data-sb-vp="-1" aria-label="Subtract 1 Round ${ri + 1} Primary VP">−</button>
                            <span>${r.primary}</span>
                            <button type="button" data-sb-p="${pi}" data-sb-ri="${ri}" data-sb-kind="primary" data-sb-vp="1" aria-label="Add 1 Round ${ri + 1} Primary VP">+</button>
                            <button type="button" data-sb-p="${pi}" data-sb-ri="${ri}" data-sb-kind="primary" data-sb-vp="5" aria-label="Add 5 Round ${ri + 1} Primary VP">+5</button>
                          </div>
                        </td>
                        <td data-vp-col="secondary">
                          <span class="sb-vp-mob-lbl">SEC</span>
                          <div class="sb-vp-step">
                            <button type="button" data-sb-p="${pi}" data-sb-ri="${ri}" data-sb-kind="secondary" data-sb-vp="-3" aria-label="Subtract 3 Round ${ri + 1} Secondary VP">−3</button>
                            <button type="button" data-sb-p="${pi}" data-sb-ri="${ri}" data-sb-kind="secondary" data-sb-vp="-1" aria-label="Subtract 1 Round ${ri + 1} Secondary VP">−</button>
                            <span>${r.secondary}</span>
                            <button type="button" data-sb-p="${pi}" data-sb-ri="${ri}" data-sb-kind="secondary" data-sb-vp="1" aria-label="Add 1 Round ${ri + 1} Secondary VP">+</button>
                            <button type="button" data-sb-p="${pi}" data-sb-ri="${ri}" data-sb-kind="secondary" data-sb-vp="3" aria-label="Add 3 Round ${ri + 1} Secondary VP">+3</button>
                          </div>
                        </td>
                        <td data-vp-col="total" class="mono"><strong>${rdSum}</strong><span class="sb-vp-tot-unit"> VP</span></td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>

            <!-- Battle-shocked Units Reminder -->
            <div class="sb-bs-box">
              <div class="sb-bs-row">
                <span class="sb-mini-lbl">😱 Battle-shocked Units (OC 0 · No Strats):</span>
                <input type="text" id="inpSbBs${pi}" class="sb-bs-inp" placeholder="e.g. Intercessors…" aria-label="Add Battle-shocked unit" />
                <button type="button" class="btn btn-xs" data-sb-add-bs="${pi}">＋ Flag</button>
              </div>
              ${(p.battleShockedUnits || []).length ? `
                <div class="sb-bs-tags">
                  ${p.battleShockedUnits.map((nm, idx) => `<button type="button" class="sb-bs-pill" data-sb-p="${pi}" data-sb-rm-bs="${idx}" title="Click to clear Battle-shock">😱 ${esc(nm)} ×</button>`).join('')}
                </div>
              ` : ''}
            </div>
          </article>
        `;
      };

      const renderHistoryHTML = () => {
        const activeTour = this._getActiveTournament();
        const tourHtml = (() => {
          const p1 = g.players[0] || {};
          const createBar = `
            <div class="sb-tour-create-row">
              <input type="text" id="inpSbTourName" class="sb-tour-inp" placeholder="Event name (e.g. Saturday 3-Round RTT)…" aria-label="Tournament Event Name" />
              <select id="selSbTourFormat" class="sb-clock-sel" aria-label="Tournament Format">
                ${TOURNAMENT_FORMATS.map((f) => `<option value="${esc(f.id)}">🏆 ${esc(f.label)}</option>`).join('')}
              </select>
              <button type="button" id="btnSbCreateTournament" class="btn btn-sm btn-primary">＋ Start Event Pack</button>
            </div>
          `;
          if (!activeTour) {
            return `
              <div class="sb-tour-box">
                <div class="sb-hist-top">
                  <strong>🏆 Weekend Tournament Pack (3-Round RTT / 5-Round GT)</strong>
                  <span class="bf-pts-badge">100% Offline</span>
                </div>
                <p class="army-io-desc" style="margin:4px 0 8px;">Group a weekend's games into a multi-round event run with running W–L–D record, total Battle Points, per-round opponent notes, and a 1-click <strong>Discord / BCP Recap</strong>.</p>
                ${createBar}
              </div>
            `;
          }
          const ts = computeTournamentStats(activeTour);
          const nextUnplayed = (activeTour.rounds || []).findIndex((r) => !r.played);
          return `
            <div class="sb-tour-box">
              <div class="sb-hist-top">
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <strong>🏆 Tournament Pack</strong>
                  <select id="selSbActiveTournament" class="sb-clock-sel" aria-label="Select Tournament Run">
                    ${this.tournaments.map((t) => `<option value="${esc(t.id)}" ${t.id === activeTour.id ? 'selected' : ''}>${esc(t.name)} (${esc(t.formatLabel || `${(t.rounds || []).length} Rd`)})</option>`).join('')}
                  </select>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <button type="button" id="btnSbImportNextRound" class="btn btn-xs btn-primary" title="${nextUnplayed >= 0 ? 'Pull current Live Scoreboard scores &amp; mission directly into the next open round' : `All rounds logged — click to overwrite Round ${activeTour.rounds.length} with the current Live Scoreboard`}">${nextUnplayed >= 0 ? `📥 Import Scoreboard → Rd ${nextUnplayed + 1}` : `📥 Update Rd ${activeTour.rounds.length} from Scoreboard`}</button>
                  <button type="button" id="btnSbCopyTourRecap" class="btn btn-xs">📋 Copy Discord/BCP Recap</button>
                  <button type="button" id="btnSbDeleteTournament" class="btn btn-xs bf-rm-btn" title="Delete this tournament run">🗑</button>
                </div>
              </div>

              <div class="ff-kpi-grid" style="margin:8px 0;">
                <div class="ff-kpi">
                  <span class="ff-kpi-lbl">Event Record</span>
                  <strong class="ff-kpi-val" style="color:var(--primary);">${ts.wins}W – ${ts.losses}L${ts.draws ? ` – ${ts.draws}D` : ''}</strong>
                  <span class="ff-kpi-sub">${ts.played}/${ts.totalRounds} rounds logged</span>
                </div>
                <div class="ff-kpi">
                  <span class="ff-kpi-lbl">Total Battle Points</span>
                  <strong class="ff-kpi-val">${ts.totalVp} <small>/ ${ts.maxPossibleVp}</small></strong>
                  <span class="ff-kpi-sub">${esc(activeTour.faction)}${activeTour.detachment ? ` · ${esc(activeTour.detachment)}` : ''}</span>
                </div>
                <div class="ff-kpi">
                  <span class="ff-kpi-lbl">Avg Score</span>
                  <strong class="ff-kpi-val">${ts.avgVp.toFixed(1)} <small>VP</small></strong>
                  <span class="ff-kpi-sub">Per completed round</span>
                </div>
                <div class="ff-kpi">
                  <span class="ff-kpi-lbl">Avg Differential</span>
                  <strong class="ff-kpi-val" style="color:${ts.avgDiff >= 0 ? 'var(--success)' : 'var(--danger)'};">${ts.avgDiff >= 0 ? '+' : ''}${ts.avgDiff.toFixed(1)}</strong>
                  <span class="ff-kpi-sub">${esc(activeTour.date || '')}</span>
                </div>
              </div>

              <div class="bench-table-wrap">
                <table class="bench-table sb-tour-table">
                  <thead>
                    <tr><th>Rd</th><th>Opponent Faction</th><th>My VP</th><th>Opp VP</th><th>Mission</th><th>Tactical Notes</th><th>Result</th><th></th></tr>
                  </thead>
                  <tbody>
                    ${(activeTour.rounds || []).map((r, rIdx) => {
                      const out = !r.played ? 'OPEN' : (r.myVp > r.oppVp ? 'WIN' : (r.myVp < r.oppVp ? 'LOSS' : 'DRAW'));
                      const cls = out === 'WIN' ? 'great' : (out === 'DRAW' ? 'ok' : (out === 'LOSS' ? 'low' : ''));
                      return `
                        <tr>
                          <td data-tour-col="rd" class="mono"><strong>R${r.round}</strong></td>
                          <td data-tour-col="opp"><span class="sb-tour-mob-lbl">Opponent</span><input type="text" class="sb-tour-cell-inp" value="${esc(r.oppFaction)}" placeholder="e.g. Orks" data-sb-tour-rd="${rIdx}" data-sb-tour-field="oppFaction" aria-label="Round ${r.round} Opponent Faction" /></td>
                          <td data-tour-col="myvp"><span class="sb-tour-mob-lbl">My VP</span><input type="number" class="sb-tour-num-inp" min="0" max="100" value="${r.myVp}" data-sb-tour-rd="${rIdx}" data-sb-tour-field="myVp" aria-label="Round ${r.round} My VP" /></td>
                          <td data-tour-col="oppvp"><span class="sb-tour-mob-lbl">Opp VP</span><input type="number" class="sb-tour-num-inp" min="0" max="100" value="${r.oppVp}" data-sb-tour-rd="${rIdx}" data-sb-tour-field="oppVp" aria-label="Round ${r.round} Opponent VP" /></td>
                          <td data-tour-col="mission"><span class="sb-tour-mob-lbl">Mission</span><input type="text" class="sb-tour-cell-inp" value="${esc(r.mission)}" placeholder="Mission / Layout" data-sb-tour-rd="${rIdx}" data-sb-tour-field="mission" aria-label="Round ${r.round} Mission" /></td>
                          <td data-tour-col="notes"><span class="sb-tour-mob-lbl">Notes</span><input type="text" class="sb-tour-cell-inp" value="${esc(r.notes)}" placeholder="Key swing / takeaway…" data-sb-tour-rd="${rIdx}" data-sb-tour-field="notes" aria-label="Round ${r.round} Notes" /></td>
                          <td data-tour-col="result"><button type="button" class="bench-eff-pill ${cls}" style="cursor:pointer;" data-sb-tour-played-rd="${rIdx}" title="Click to toggle played/unplayed">${out}</button></td>
                          <td data-tour-col="import"><button type="button" class="btn btn-xs" data-sb-tour-import-rd="${rIdx}" title="Pull Live Scoreboard into Round ${r.round}">📥<span class="sb-tour-mob-imp-txt"> Pull</span></button></td>
                        </tr>
                      `;
                    }).join('')}
                  </tbody>
                </table>
              </div>

              <details style="margin-top:8px;">
                <summary style="cursor:pointer;font-size:11.5px;color:var(--muted);font-weight:700;">＋ Start Another Weekend RTT / GT Run…</summary>
                <div style="margin-top:8px;">${createBar}</div>
              </details>
            </div>
          `;
        })();

        const st = computeMatchHistoryStats(this.history);
        if (!st.total) {
          return `
            <div class="sb-hist-wrap">
              ${tourHtml}
              <div class="sb-hist-empty">
                <strong>📈 No individual saved games yet!</strong>
                <p>Track a live match on the <strong>📊 Live Scoreboard</strong> tab and click <strong>💾 Save Match</strong> to build your personal 40K Win Rate, Faction/Detachment stats &amp; Opponent Matchup History (100% offline).</p>
              </div>
            </div>
          `;
        }
        const filter = this.historyFilter;
        const factions = Array.from(new Set(this.history.map((match) => match.p2Faction).filter(Boolean))).sort();
        const missions = Array.from(new Set(this.history.map(getRecordedPrimaryMission).filter(Boolean))).sort();
        const shownMatches = this.history.filter((match) => {
          if (filter.faction && match.p2Faction !== filter.faction) return false;
          if (filter.mission && getRecordedPrimaryMission(match) !== filter.mission) return false;
          const searchText = [match.p1Name, match.p2Name, match.p1Faction, match.p2Faction, match.mission, ...normalizeMatchNotes(match.notes)].join(' ').toLowerCase();
          return searchText.includes(filter.query.toLowerCase());
        });
        const openMatch = shownMatches.find((match) => match.id === this.openHistoryNotesId);
        const archivedNotes = normalizeMatchNotes(openMatch?.notes);
        return `
          <div class="sb-hist-wrap">
            ${tourHtml}
            <div class="sb-hist-top">
              <strong>📈 Personal 40K Tabletop Career Dashboard (${st.total} Game${st.total === 1 ? '' : 's'})</strong>
              <button type="button" id="btnSbExportHistory" class="btn btn-xs">📋 Export History JSON</button>
            </div>
            <div class="ff-kpi-grid">
              <div class="ff-kpi">
                <span class="ff-kpi-lbl">Overall Record</span>
                <strong class="ff-kpi-val" style="color:var(--primary);">${st.wins}W – ${st.losses}L${st.draws ? ` – ${st.draws}D` : ''}</strong>
                <span class="ff-kpi-sub">${st.winRate.toFixed(0)}% Win Rate</span>
              </div>
              <div class="ff-kpi">
                <span class="ff-kpi-lbl">Your Avg Score</span>
                <strong class="ff-kpi-val">${st.avgVp.toFixed(1)} <small>VP</small></strong>
                <span class="ff-kpi-sub">Opponent Avg: ${st.avgOppVp.toFixed(1)} VP</span>
              </div>
              <div class="ff-kpi">
                <span class="ff-kpi-lbl">Avg VP Differential</span>
                <strong class="ff-kpi-val" style="color:${st.avgDiff >= 0 ? 'var(--success)' : 'var(--danger)'};">${st.avgDiff >= 0 ? '+' : ''}${st.avgDiff.toFixed(1)}</strong>
                <span class="ff-kpi-sub">Across ${st.total} recorded match${st.total === 1 ? '' : 'es'}</span>
              </div>
              <div class="ff-kpi">
                <span class="ff-kpi-lbl">Armies Played</span>
                <strong class="ff-kpi-val">${st.byMyFaction.length}</strong>
                <span class="ff-kpi-sub">vs ${st.byOpponent.length} enemy faction${st.byOpponent.length === 1 ? '' : 's'}</span>
              </div>
            </div>

            <div class="sb-hist-splits">
              <div class="sb-hist-panel">
                <div class="sb-mini-lbl" style="margin-bottom:6px;">🛡️ Win Rate by Your Faction / Detachment</div>
                ${st.byMyFaction.map((r) => {
                  const wr = Math.round((r.wins / Math.max(1, r.games)) * 100);
                  return `<div class="sb-hist-bar-row"><span><strong>${esc(r.label)}</strong> (${r.wins}–${r.losses}${r.draws ? `–${r.draws}` : ''} · ${(r.sumVp / r.games).toFixed(0)} avg VP)</span><span class="mono"><strong>${wr}%</strong></span></div>`;
                }).join('')}
              </div>
              <div class="sb-hist-panel">
                <div class="sb-mini-lbl" style="margin-bottom:6px;">⚔️ Head-to-Head vs Opponent Factions</div>
                ${st.byOpponent.map((r) => {
                  const diff = r.sumDiff / Math.max(1, r.games);
                  return `<div class="sb-hist-bar-row"><span>vs <strong>${esc(r.faction)}</strong> (${r.wins}–${r.losses}${r.draws ? `–${r.draws}` : ''})</span><span class="mono" style="color:${diff >= 0 ? 'var(--success)' : 'var(--danger)'};">${diff >= 0 ? '+' : ''}${diff.toFixed(1)} VP</span></div>`;
                }).join('')}
              </div>
            </div>

            <form id="sbHistoryFilter" class="sb-history-filter">
              <label>Opponent faction <select name="faction">
                <option value="">All factions</option>
                ${factions.map((value) => `<option value="${esc(value)}" ${filter.faction === value ? 'selected' : ''}>${esc(value)}</option>`).join('')}
              </select></label>
              <label>Mission <select name="mission">
                <option value="">All missions</option>
                ${missions.map((value) => `<option value="${esc(value)}" ${filter.mission === value ? 'selected' : ''}>${esc(value)}</option>`).join('')}
              </select></label>
              <label>Search notes and matches <input type="search" name="query" value="${esc(filter.query)}" maxlength="120" /></label>
              <button type="submit" class="btn btn-sm">Filter History</button>
            </form>
            <p class="sb-history-count" role="status">${shownMatches.length} of ${st.total} matches</p>
            ${openMatch ? `<section id="sbArchiveNotes" class="sb-archive-notes" tabindex="-1" aria-labelledby="sbArchiveNotesTitle">
              <h3 id="sbArchiveNotesTitle">Match Notes · ${esc(openMatch.mission)} vs ${esc(openMatch.p2Faction)}</h3>
              ${archivedNotes.some(Boolean) ? archivedNotes.map((note, i) => note
                ? `<div class="sb-archive-round"><strong>Round ${i + 1}</strong><p>${esc(note)}</p></div>` : '').join('')
                : '<p>No notes were saved for this match.</p>'}
              ${(openMatch.armySnapshots || []).map((army, seat) => army ? `<details class="sb-archive-army">
                <summary>Player ${seat + 1} · ${esc(army.name)} · ${esc(army.faction)}</summary>
                <p>${esc(army.detachment || '')}</p>
                <ul>${army.units.map((unit) => `<li>${esc(unit.models)}× ${esc(unit.name)} · ${esc(unit.pts)} pts
                  ${(unit.weapons || []).length ? `<small>${esc(unit.weapons.join(', '))}</small>` : ''}</li>`).join('')}</ul>
              </details>` : '').join('')}
            </section>` : ''}
            <div class="bench-table-wrap">
              <table class="bench-table mob-hist-cards">
                <thead>
                  <tr><th>Date</th><th>Mission</th><th>Your Army</th><th>Opponent</th><th>Score</th><th>Result</th><th></th></tr>
                </thead>
                <tbody>
                  ${shownMatches.map((m) => {
                    const out = m.p1Total > m.p2Total ? 'WIN' : (m.p1Total < m.p2Total ? 'LOSS' : 'DRAW');
                    const cls = out === 'WIN' ? 'great' : (out === 'DRAW' ? 'ok' : 'low');
                    return `
                      <tr>
                        <td data-mh-col="date" class="mono">${esc(m.date)}</td>
                        <td data-mh-col="mission">${esc(m.mission)}</td>
                        <td data-mh-col="mine" data-mh-lbl="Your Army"><strong>${esc(m.p1Faction)}</strong>${m.p1Detachment ? ` <span class="bench-sub" style="display:inline;">(${esc(m.p1Detachment)})</span>` : ''}</td>
                        <td data-mh-col="opp" data-mh-lbl="Opponent">${esc(m.p2Faction)}${m.p2Detachment ? ` <span class="bench-sub" style="display:inline;">(${esc(m.p2Detachment)})</span>` : ''}</td>
                        <td data-mh-col="score" class="mono"><strong>${m.p1Total} – ${m.p2Total}</strong></td>
                        <td data-mh-col="res"><span class="bench-eff-pill ${cls}">${out}</span></td>
                        <td data-mh-col="del" style="white-space:nowrap;">
                          ${(m.armySnapshots || []).some(Boolean) || normalizeMatchNotes(m.notes).some(Boolean) ? `<button type="button" class="btn btn-xs" data-sb-hist-notes="${esc(m.id)}">Match Notes</button>` : ''}
                          <button type="button" class="btn btn-xs" data-sb-hist-png="${esc(m.id)}" title="Generate Shareable PNG Recap Card for Discord/group chat">🖼️</button>
                          <button type="button" class="btn btn-xs bf-rm-btn" data-sb-del-hist="${esc(m.id)}" title="Delete match">✕</button>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `;
      };

      const renderLiveUnitsHTML = () => {
        const status = evaluateGameDayArmyStatus(g.liveUnits || []);
        return `
          <div class="sb-lu-wrap">
            <div class="co-header">
              <div>
                <strong style="font-size:14px;">📋 Live Game-Day Army Command Sheet (Wounds, Half-Strength &amp; OC)</strong>
                <div style="font-size:12px;color:var(--muted);margin-top:2px;">${g.liveUnitsArmyName ? `Synced: <strong>${esc(g.liveUnitsArmyName)}</strong> · ` : ''}Track surviving models, wounds, Battle-shock, Reserves &amp; One-Shot weapons live during your match.</div>
              </div>
              <div class="co-controls">
                ${!g.gameDay ? '<button type="button" id="btnSbSyncUnits" class="btn btn-sm btn-primary">🛡️ Sync Active Battle Forge Army</button>' : ''}
                ${status.battleShockedCount > 0 ? `<button type="button" id="btnSbClearAllShock" class="btn btn-sm" title="Official 11th Ed: Clear all Battle-shock at the start of your Command Phase">✨ Clear Battle-shock (${status.battleShockedCount})</button>` : ''}
                <button type="button" id="btnSbResetUnits" class="btn btn-sm" ${status.totalUnits ? '' : 'disabled'}>↺ Reset Full HP</button>
              </div>
            </div>

            <div class="co-kpi-row">
              <div class="co-kpi-card accent-blue">
                <div class="co-kpi-lbl">🛡️ Units Alive</div>
                <div class="co-kpi-val">${status.aliveUnits} / ${status.totalUnits}</div>
                <div class="co-kpi-sub">${status.destroyedUnits} destroyed · ${status.reservesCount} in Reserves</div>
              </div>
              <div class="co-kpi-card accent-gold">
                <div class="co-kpi-lbl">💰 Remaining Army Pts</div>
                <div class="co-kpi-val">${status.alivePts.toLocaleString()} pts</div>
                <div class="co-kpi-sub">of ${status.startPts.toLocaleString()} starting pts</div>
              </div>
              <div class="co-kpi-card accent-green">
                <div class="co-kpi-lbl">🚩 Total Live OC</div>
                <div class="co-kpi-val">${status.totalLiveOc} OC</div>
                <div class="co-kpi-sub">${status.battleShockedCount} Battle-shocked (0 OC)</div>
              </div>
              <div class="co-kpi-card accent-red">
                <div class="co-kpi-lbl">⚠️ Below Half-Strength</div>
                <div class="co-kpi-val">${status.belowHalfUnits} unit${status.belowHalfUnits === 1 ? '' : 's'}</div>
                <div class="co-kpi-sub">${status.belowHalfUnits ? 'Roll Command Phase Battle-shock!' : 'All alive units ≥ Half-Strength'}</div>
              </div>
            </div>

            ${status.units.length ? `
              <div class="sb-lu-grid">
                ${status.units.map((u) => {
                  const hpPct = u.maxHp > 0 ? Math.round((u.curHp / u.maxHp) * 100) : 0;
                  return `
                    <div class="sb-lu-card ${u.destroyed ? 'is-dead' : ''} ${u.isBelowHalf ? 'is-half' : ''} ${u.battleShocked ? 'is-shock' : ''}">
                      <div class="sb-lu-head">
                        <div>
                          <strong>${esc(u.name)}</strong>
                          <div class="co-note">
                            ${Number.isInteger(u.seat) ? `Player ${u.seat + 1} · ` : ''}
                            ${u.destroyed ? '☠️ DESTROYED' : `${u.curModels}/${u.startModels} model${u.startModels === 1 ? '' : 's'} · ${u.curHp}/${u.maxHp}W`} · ${u.pts} pts
                          </div>
                        </div>
                        <div class="sb-lu-badges">
                          <span class="bm-mode-pill">OC ${u.liveOc}</span>
                          ${u.isBelowHalf ? '<span class="bm-mode-pill sb-lu-half-pill">⚠️ &lt;Half</span>' : ''}
                          ${u.battleShocked ? '<span class="bm-mode-pill sb-lu-shock-pill">😱 Shocked</span>' : ''}
                          ${u.inReserves ? '<span class="bm-mode-pill">🛰️ Res</span>' : ''}
                        </div>
                      </div>
                      <div class="sb-lu-hpbar"><div class="sb-lu-hpfill" style="width:${hpPct}%;"></div></div>
                      <div class="sb-lu-actions">
                        <button type="button" class="btn btn-xs" data-lu-uid="${esc(u.uid)}" data-lu-act="dmg" ${u.destroyed ? 'disabled' : ''}>−1W</button>
                        <button type="button" class="btn btn-xs" data-lu-uid="${esc(u.uid)}" data-lu-act="heal">＋1W</button>
                        ${u.startModels > 1 ? `<button type="button" class="btn btn-xs" data-lu-uid="${esc(u.uid)}" data-lu-act="kill" ${u.destroyed ? 'disabled' : ''}>−1M</button>` : ''}
                        <button type="button" class="btn btn-xs ${u.battleShocked ? 'bshock-on' : ''}" data-lu-uid="${esc(u.uid)}" data-lu-act="bshock" ${u.destroyed ? 'disabled' : ''}>😱 Shock</button>
                        <button type="button" class="btn btn-xs ${u.inReserves ? 'btn-primary' : ''}" data-lu-uid="${esc(u.uid)}" data-lu-act="res" ${u.destroyed ? 'disabled' : ''}>🛰️ Res</button>
                        ${u.hasOneShot ? `<button type="button" class="btn btn-xs ${u.oneShotUsed ? 'btn-primary' : ''}" data-lu-uid="${esc(u.uid)}" data-lu-act="oneshot">${u.oneShotUsed ? '✓ 1-Shot Used' : '⚡ 1-Shot'}</button>` : ''}
                        <button type="button" class="btn btn-xs bf-rm-btn" data-lu-uid="${esc(u.uid)}" data-lu-act="wipe">${u.destroyed ? '↺ Revive' : '☠️ Dead'}</button>
                        ${u.unitId && !u.destroyed ? `<button type="button" class="btn btn-xs btn-primary" data-lu-uid="${esc(u.uid)}" data-lu-act="arena" title="Open in Dice Arena at exact surviving model count">⚔️ Arena</button>` : ''}
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>`
            : '<div class="bm-empty" style="padding:14px;">Click <strong>🛡️ Sync Active Battle Forge Army</strong> to load your roster into the live tabletop wounds &amp; Battle-shock tracker.</div>'}
          </div>
        `;
      };

      this.container.innerHTML = `
        <section class="card sb-shell imperial-slate">
          <!-- Sub-View Switcher: Live Scoreboard · Live Units · 60x44 Map · Live Dice Roller · Match History -->
          <div class="sb-subtabs">
            <button type="button" class="tab-btn ${this.subView === 'score' ? 'active' : ''}" data-sb-subview="score">📊 Live Scoreboard</button>
            <button type="button" class="tab-btn ${this.subView === 'setup' ? 'active' : ''}" data-sb-subview="setup">Game Day Setup</button>
            <button type="button" class="tab-btn ${this.subView === 'units' ? 'active' : ''}" data-sb-subview="units">📋 Live Units${Array.isArray(g.liveUnits) && g.liveUnits.length ? ` (${g.liveUnits.filter((u) => !u.destroyed).length}/${g.liveUnits.length})` : ''}</button>
            <button type="button" class="tab-btn ${this.subView === 'map' ? 'active' : ''}" data-sb-subview="map">🗺️ 60"×44" Deployment Map &amp; 9" Screener</button>
            <button type="button" class="tab-btn ${this.subView === 'roller' ? 'active' : ''}" data-sb-subview="roller">🎲 Live Dice Roller (120 D6)</button>
            <button type="button" class="tab-btn ${this.subView === 'notes' ? 'active' : ''}" data-sb-subview="notes">Match Notes</button>
            <button type="button" class="tab-btn ${this.subView === 'history' ? 'active' : ''}" data-sb-subview="history">📈 Match History (${this.history.length})</button>
          </div>

          ${this.subView === 'setup' ? this._renderGameDaySetup(savedBfArmies) : this.subView === 'notes' ? this._renderMatchNotes() : this.subView === 'units' ? renderLiveUnitsHTML() : (this.subView === 'map' ? `<div id="sbTabletopMapRoot"></div>` : (this.subView === 'roller' ? `<div id="sbFastRollerRoot"></div>` : (this.subView === 'history' ? renderHistoryHTML() : `
          <div class="sb-header">
            <div class="sb-head-left">
              <h2 class="card-title" style="margin:0;">🏆 Live Game-Day Tabletop Scoreboard <span class="edition-pill">CA 2026–27 · 11th Ed</span></h2>
              <div class="sb-mission-row">
                <select id="selSbDeployment" class="sb-primary-sel" aria-label="Official 11th Ed Deployment">
                  ${DEPLOYMENTS.map((d) => `<option value="${esc(d.id)}" ${d.id === curDep.id ? 'selected' : ''}>🗺️ Deployment: ${esc(d.name)}</option>`).join('')}
                </select>
                <select id="selSbTwist" class="sb-twist-sel" aria-label="Official 11th Ed Twist Card (Optional)">
                  ${TWIST_DECK.map((t) => `<option value="${esc(t.id)}" ${t.id === curTwist.id ? 'selected' : ''}>🌀 Twist: ${esc(t.name)}</option>`).join('')}
                </select>
                ${curTwist.mirrorsPrimary ? `
                  <select id="selSbMirroredPrim" class="sb-twist-sel" aria-label="Mirrored World Shared Primary Mission">
                    ${MIRRORED_PRIMARY_IDS.map((pid, idx) => {
                      const pm = PRIMARY_MISSIONS.find((m) => m.id === pid);
                      return pm ? `<option value="${esc(pid)}" ${pid === (g.mirroredPrimaryId || MIRRORED_PRIMARY_IDS[0]) ? 'selected' : ''}>🪞 Shared (${idx + 1}): ${esc(pm.name)}</option>` : '';
                    }).join('')}
                  </select>
                  <button type="button" id="btnSbRollMirrored" class="btn btn-xs" title="Roll D6 (1–5; 6 rerolls) to pick the shared Mirrored World Primary Mission">🎲 Roll D6</button>
                ` : ''}
                <button type="button" id="btnSbRollMatch" class="btn btn-xs" title="Roll a random official 11th Ed Deployment (and Twist if enabled) and sync directly to the 60&quot;×44&quot; Map!">🎲 Roll Match</button>
                <input type="text" id="inpSbMission" class="sb-mission-inp" value="${esc(g.missionName || '')}" aria-label="Mission Name" />
              </div>
              <div class="sb-primary-note">
                <strong>Official 11th Ed Chapter Approved 2026–27:</strong> 45 Primary (max 15/rd) + 45 Secondary (max 15/rd · 20/Fixed card) + 10 Battle Ready = 100 VP.
                ${curTwist.id !== 'none' ? `<span class="sb-twist-active-note">🌀 <strong>${esc(curTwist.name)}:</strong> ${esc(curTwist.summary)}</span>` : 'Pick each player\'s <strong>Force Disposition</strong> below to auto-resolve both asymmetric Primary Missions!'}
              </div>
            </div>
            <div class="sb-head-actions">
              <button type="button" id="btnSbLiveSync" class="btn btn-sm ${this.isLiveSyncActive() ? 'btn-sync-live' : 'btn-primary'}" title="Connect two phones live via QR code or Room Code for real-time VP, CP, Clock &amp; Secret Force Disposition sync">
                ${this.isLiveSyncActive()
                  ? (() => {
                      const st = this.liveStatus || this.liveSync.getStatusSnapshot();
                      return `🟢 Live · ${esc(st.roomCode)} (${1 + (st.peerCount || 0)})`;
                    })()
                  : '📡 Link Phones'}
              </button>
              <select id="selSbClockPreset" class="sb-clock-sel" aria-label="Tournament Chess Clock Mode" title="Choose Casual Count-Up or Tournament Countdown with 15-min / 5-min low-time audio alerts">
                ${CLOCK_PRESETS.map((cp) => `<option value="${cp.sec}" ${(Number(g.clockBudgetSec) || 0) === cp.sec ? 'selected' : ''}>${esc(cp.label)}</option>`).join('')}
              </select>
              <button type="button" id="btnSbToggleClock" class="btn btn-sm ${this.timerRunning ? 'btn-primary' : ''}">
                ${this.timerRunning ? '⏸ Pause Clock' : '⏱ Start Clock'}
              </button>
              <button type="button" id="btnSbGiantClock" class="btn btn-sm" title="Full-screen Tap-Anywhere Tabletop Chess Clock with 180° Flipped Opponent Half">
                🕰️ Giant Clock
              </button>
              <button type="button" id="btnSbWakeLock" class="btn btn-sm ${this.wakeLockWanted ? 'btn-awake-on' : ''}" title="Keep your phone screen awake during tabletop games (Screen Wake Lock API)">
                ${this.wakeLockWanted ? '☀️ Awake ON' : '☀️ Keep Awake'}
              </button>
              <button type="button" id="btnSbVoiceCallouts" class="btn btn-sm ${this.voiceCallouts ? 'btn-voice-on' : ''}" title="Offline spoken phase transitions and 15m/5m/0m chess-clock voice callouts">
                ${this.voiceCallouts ? '🔊 Callouts ON' : '🔊 Callouts'}
              </button>
              <button type="button" id="btnSbVoiceCmds" class="btn btn-sm ${this.voiceListening ? 'btn-voice-live' : ''}" title="Hands-free voice scoring: say Next Phase, Player 1 plus 5 primary, P2 spend 1 CP, Pause clock">
                ${this.voiceListening ? '🎙️ Listening…' : '🎙️ Voice Cmds'}
              </button>
              <button type="button" id="btnSbGainBothCp" class="btn btn-sm" title="Grant +1 Command Point to both players (Command Phase)">⚡ +1 CP Both</button>
              <button type="button" id="btnSbUndo" class="btn btn-sm" ${this._undoStack.length ? '' : 'disabled'} title="Undo last Scoreboard action">↶ Undo${this._undoStack.length ? ` (${this._undoStack.length})` : ''}</button>
              <button type="button" id="btnSbSaveMatch" class="btn btn-sm btn-primary" title="Save final score to your offline Personal Match History &amp; Win-Rate Tracker">💾 Save Match</button>
              <button type="button" id="btnSbShareRecapPng" class="btn btn-sm" title="Generate a 1-click Discord-ready Match Recap PNG Scorecard">🖼️ Share PNG Card</button>
              <button type="button" id="btnSbCopyReport" class="btn btn-sm">📋 Copy Report</button>
              <button type="button" id="btnSbResetGame" class="btn btn-sm bf-rm-btn">↺ New Game</button>
            </div>
          </div>

          ${this.isLiveSyncActive() ? (() => {
            const st = this.liveStatus || this.liveSync.getStatusSnapshot();
            const totalDev = 1 + (st.peerCount || 0);
            const tLabel = st.transport === 'p2p' ? '⚡ Direct P2P'
              : (st.transport === 'mqtt' ? '📡 Live Relay'
                : (st.transport === 'https' ? '🔒 Port-443 Relay'
                  : (st.transport === 'local' ? '🖥️ Local Sync' : '🔄 Connecting…')));
            const roleLabel = st.role === 'spectator'
              ? '👁️ Spectator (Read-Only)'
              : (st.permMode === 'seats'
                ? (st.role === 'host' ? '🔒 Seat-Locked: You = P1' : '🔒 Seat-Locked: You = P2')
                : '🤝 Shared Control');
            const mySeat = this._getMySecretSeat();
            const myLock = this._secret[mySeat];
            const oppLock = this._secret[1 - mySeat];
            const draftFd = this._secret.myDraftFd || (g.players[mySeat] && g.players[mySeat].forceDisposition) || 'take-and-hold';
            const draftMode = this._secret.myDraftMode || (g.players[mySeat] && g.players[mySeat].secondaryMode) || 'tactical';
            const revBan = this._secret.lastRevealBanner;
            return `
              <div class="sb-sync-banner ${st.peerCount > 0 ? 'is-linked' : 'is-waiting'}" role="status" aria-live="polite">
                <div class="sb-sync-banner-left">
                  <span class="sb-sync-dot ${st.peerCount > 0 ? 'on' : ''}"></span>
                  <strong>Room <code>${esc(st.roomCode)}</code></strong>
                  <span class="sb-sync-chip">${tLabel}</span>
                  <span class="sb-sync-chip">${totalDev} ${totalDev === 1 ? 'Phone (Waiting…)' : 'Phones Linked'}</span>
                  <span class="sb-sync-chip">${roleLabel}</span>
                </div>
                <div class="sb-sync-banner-actions">
                  ${st.role !== 'spectator' ? `<button type="button" id="btnSbBannerToggleSecret" class="btn btn-xs ${this._secretOpen || myLock.committed || oppLock.committed ? 'btn-primary' : ''}">🕵️ Secret Reveal${(myLock.committed || oppLock.committed) ? ' (Active)' : ''}</button>` : ''}
                  <button type="button" class="btn btn-xs" data-sb-open-sync="1">📱 QR &amp; Settings</button>
                  <button type="button" id="btnSbBannerLeave" class="btn btn-xs bf-rm-btn">✕ Leave</button>
                </div>
              </div>
              ${revBan ? `
                <div class="sb-secret-reveal-banner">
                  <div>
                    <strong>🕵️ Simultaneous 11th Ed Force Disposition Reveal!</strong>
                    <span><strong>${esc(revBan.p0Name)}:</strong> ${esc(revBan.p0Fd)} (${esc(revBan.p0Mode)}) → <b>${esc(revBan.p0Prim)}</b></span>
                    <span><strong>${esc(revBan.p1Name)}:</strong> ${esc(revBan.p1Fd)} (${esc(revBan.p1Mode)}) → <b>${esc(revBan.p1Prim)}</b></span>
                  </div>
                  <button type="button" id="btnSbDismissRevealBanner" class="btn btn-xs" aria-label="Dismiss reveal banner">✕</button>
                </div>
              ` : ''}
              ${this._secretOpen && st.role !== 'spectator' ? `
                <div class="sb-secret-box">
                  <div class="sb-secret-head">
                    <strong>🕵️ Secret Pre-Game Lock-In — Player ${mySeat + 1} (${esc(g.players[mySeat].name)})</strong>
                    <span class="sb-secret-status">
                      P1: ${this._secret[0].committed ? '🔒 Locked' : '⏳ Choosing'} · P2: ${this._secret[1].committed ? '🔒 Locked' : '⏳ Choosing'}
                    </span>
                  </div>
                  <p class="sb-sync-sub" style="margin:2px 0 8px;">Pick your Force Disposition &amp; Secondary Mode privately. Nothing is shown to your opponent until <strong>both phones</strong> tap Lock In — then both reveal simultaneously and auto-resolve Primary Missions!</p>
                  <div class="sb-secret-controls">
                    <select id="selSbSecretFd" class="sb-fd-sel" ${myLock.committed ? 'disabled' : ''} aria-label="Secret Force Disposition">
                      ${FORCE_DISPOSITIONS.map((d) => `<option value="${esc(d.id)}" ${d.id === draftFd ? 'selected' : ''}>${d.icon} ${esc(d.name)}</option>`).join('')}
                    </select>
                    <select id="selSbSecretMode" class="sb-clock-sel" ${myLock.committed ? 'disabled' : ''} aria-label="Secret Secondary Mode">
                      <option value="tactical" ${draftMode !== 'fixed' ? 'selected' : ''}>🃏 Tactical Secondaries (18)</option>
                      <option value="fixed" ${draftMode === 'fixed' ? 'selected' : ''}>📌 Fixed Secondaries (4)</option>
                    </select>
                    <button type="button" id="btnSbSecretLockIn" class="btn btn-sm btn-primary" ${myLock.committed ? 'disabled' : ''}>
                      ${myLock.committed ? '🔒 Locked In — Waiting for Opponent…' : '🔒 Lock In Secret Choice'}
                    </button>
                    <button type="button" id="btnSbSecretReset" class="btn btn-xs">↺ Reset</button>
                  </div>
                </div>
              ` : ''}
            `;
          })() : ''}

          ${this.voiceListening ? `
            <div class="sb-voice-bar" role="status" aria-live="polite">
              <span><strong>🎙️ Hands-Free Voice Active:</strong> Say <em>"Next phase"</em>, <em>"Player 1 plus 5 primary"</em>, <em>"P2 spend 1 CP"</em>, <em>"Pause clock"</em>, or <em>"Undo"</em></span>
              ${this._lastVoiceHeard ? `<span class="sb-voice-heard">Last heard: "${esc(this._lastVoiceHeard)}"</span>` : ''}
            </div>
          ` : ''}

          <!-- Battle Round & Official 5-Phase Turn Bar -->
          <div class="sb-turn-bar">
            <div class="sb-round-pills">
              <span class="sb-mini-lbl">BATTLE ROUND:</span>
              ${[1, 2, 3, 4, 5].map((r) => `<button type="button" class="preset-pill ${g.round === r ? 'active-pill' : ''}" data-sb-round="${r}">Rd ${r}</button>`).join('')}
            </div>
            <div class="sb-phase-pills">
              ${PHASES.map((ph, idx) => `<button type="button" class="preset-pill ${g.phaseIdx === idx ? 'active-pill' : ''}" data-sb-phase="${idx}" title="${esc(ph.tip)}">${esc(ph.label)}</button>`).join('')}
              <button type="button" id="btnSbNextPhase" class="btn btn-sm btn-primary">Next Phase →</button>
            </div>
          </div>
          <div class="sb-phase-tip">
            <div><strong>${esc(g.players[g.activePlayer].name)} · Round ${g.round} · ${esc(curPhase.label)} Phase:</strong> ${esc(curPhase.tip)}</div>
            ${(() => {
              const pAct = g.players[g.activePlayer];
              const pOpp = g.players[1 - g.activePlayer];
              const getDetFor = (pl) => (Array.isArray(pl.detachmentStratagems) && pl.detachmentStratagems.some((s) => s && (s.effect || s.when || s.description)))
                ? pl.detachmentStratagems
                : (this.getStratagemsForDetachment(pl.faction, pl.detachment) || []);
              const listNames = (pl, isMyTurn) => {
                const c = QUICK_STRATS.filter((s) => isStratUsableInPhase(s, curPhase.id, isMyTurn, g.round)).map((s) => s.name);
                const d = getDetFor(pl).filter((s) => isStratUsableInPhase(s, curPhase.id, isMyTurn, g.round)).map((s) => s.name);
                return [...c, ...d];
              };
              const actList = listNames(pAct, true);
              const oppList = listNames(pOpp, false);
              return `<div class="sb-phase-tip-strats"><span><strong>${esc(pAct.name)} (Active):</strong> ${esc(actList.join(', ') || 'None')}</span> · <span><strong>${esc(pOpp.name)} (Reactive):</strong> ${esc(oppList.join(', ') || 'None')}</span></div>`;
            })()}
          </div>

          <!-- Sticky One-Thumb Phone Scoreboard HUD + 1-Tap Player Focus Switcher (Mobile/Tablet) -->
          <div class="sb-mobile-hud" aria-label="Quick Mobile Scoreboard Controls">
            <div class="sb-mh-top">
              <div class="sb-mh-scores">
                <span class="sb-mh-score ${g.activePlayer === 0 ? 'is-act' : ''}">P1 <b>${s0.total}</b> <small>${g.players[0].cp}CP</small></span>
                <span class="sb-mh-sep">·</span>
                <span class="sb-mh-score ${g.activePlayer === 1 ? 'is-act' : ''}">P2 <b>${s1.total}</b> <small>${g.players[1].cp}CP</small></span>
              </div>
              <span class="sb-mh-phase">Rd ${g.round} · ${esc(curPhase.short)}</span>
              <button type="button" class="btn btn-xs" data-gc-open="1" aria-label="Open Giant Tabletop Chess Clock" title="Open Full-Screen Tap-Anywhere Chess Clock">🕰️</button>
              <button type="button" class="btn btn-xs sb-mh-sync-btn ${this.isLiveSyncActive() ? 'is-live' : ''}" data-sb-open-sync="1" aria-label="Link Phones Live Sync" title="Link two phones for live scoring">
                ${this.isLiveSyncActive() ? `🟢 ${1 + ((this.liveStatus && this.liveStatus.peerCount) || 0)}` : '📡'}
              </button>
              <button type="button" class="btn btn-xs btn-primary sb-mh-next" data-sb-quick-next="1">Next →</button>
            </div>
            <div class="sb-mh-focus-row" role="tablist" aria-label="Mobile Player Focus">
              <button type="button" class="sb-mh-tab ${this.mobileFocus === '0' ? 'active' : ''}" data-sb-mob-focus="0">👤 P1 (${s0.total})</button>
              <button type="button" class="sb-mh-tab ${this.mobileFocus === '1' ? 'active' : ''}" data-sb-mob-focus="1">👤 P2 (${s1.total})</button>
              <button type="button" class="sb-mh-tab ${this.mobileFocus === 'both' ? 'active' : ''}" data-sb-mob-focus="both">👥 Both</button>
            </div>
          </div>

          <!-- Player 1 vs Player 2 Scoreboard Grid -->
          <div class="sb-players-grid mob-focus-${esc(this.mobileFocus)} ${this.isLiveSyncActive() && this.liveSync.role === 'spectator' ? 'sb-is-spectator' : ''}">
            ${renderPlayerCard(g.players[0], 0, s0, s1)}
            ${renderPlayerCard(g.players[1], 1, s1, s0)}
          </div>

          <!-- v6.0.0 Live Round 1–5 VP Momentum Chart & Final Score Projection -->
          ${(() => {
            const traj = computeVpTrajectory(g);
            const isCb = typeof document !== 'undefined' && document.documentElement.dataset.cb === '1';
            const leadTxt = traj.currentLead === 0
              ? '⚖️ Tied'
              : (traj.currentLead > 0
                ? `🔵 ${esc(traj.p1Name)} +${traj.currentLead} VP`
                : `🔴 ${esc(traj.p2Name)} +${Math.abs(traj.currentLead)} VP`);
            const swingTxt = traj.biggestSwingRound && Math.abs(traj.biggestSwingRound.swing) > 0
              ? `Biggest Swing: Rd ${traj.biggestSwingRound.round} (${esc(traj.biggestSwingRound.leader)} ${traj.biggestSwingRound.swing > 0 ? '+' : ''}${traj.biggestSwingRound.swing})`
              : 'Score points to track momentum swings';
            return `
              <div class="sb-momentum-card">
                <div class="sb-momentum-head">
                  <div>
                    <strong>📈 Round 1–5 VP Momentum &amp; Pace Projection</strong>
                    <div class="sb-momentum-sub">${swingTxt}</div>
                  </div>
                  <div class="sb-momentum-badges">
                    <span class="sb-mom-pill">${leadTxt}</span>
                    <span class="sb-mom-pill">Proj Final: <strong>${traj.projP1}–${traj.projP2}</strong></span>
                  </div>
                </div>
                <div class="sb-momentum-legend">
                  <span><i class="sb-leg-dot p1"></i> ${esc(traj.p1Name)} (${s0.total} VP)</span>
                  <span><i class="sb-leg-dot p2"></i> ${esc(traj.p2Name)} (${s1.total} VP)</span>
                  ${traj.currentRound < 5 ? '<span style="color:var(--muted);">— Dashed = Projected R5 Pace</span>' : ''}
                </div>
                ${renderVpMomentumSvg(traj, { colorblind: isCb })}
              </div>
            `;
          })()}

          <!-- v6.0.0 Full-Screen Giant Tap-Anywhere Tabletop Chess Clock Overlay -->
          ${this.giantClockOpen ? (() => {
            const budget = Math.max(0, Number(g.clockBudgetSec) || 0);
            const clk0 = getPlayerClockDisplay(g.players[0], budget);
            const clk1 = getPlayerClockDisplay(g.players[1], budget);
            const act = g.activePlayer === 1 ? 1 : 0;
            const stCls = (c) => (c.status === 'expired' ? 'clock-expired' : (c.status === 'warn5' ? 'clock-warn5' : (c.status === 'warn15' ? 'clock-warn15' : '')));
            return `
              <div id="sbGiantClockOverlay" class="sb-giant-clock-overlay" role="dialog" aria-modal="true" aria-label="Giant Tabletop Chess Clock">
                <button type="button" class="sb-gc-half sb-gc-p2 ${this.giantClockFlipP2 ? 'is-flipped' : ''} ${act === 1 ? 'is-active' : ''} ${stCls(clk1)}" data-gc-tap="1">
                  <span class="sb-gc-meta">${esc(g.players[1].name)} · ${esc(g.players[1].faction || '')} · <strong>${s1.total} VP</strong> · ${g.players[1].cp} CP</span>
                  <span class="sb-gc-time" data-sb-giant-clock="1">${esc(clk1.text)}</span>
                  <span class="sb-gc-hint">${act === 1 ? (this.timerRunning ? '⚡ YOUR TURN — TAP ANYWHERE TO PASS CLOCK' : '⏸ PAUSED — TAP TO START OPPONENT CLOCK') : 'WAITING — TAP TO PASS TO P1'}</span>
                </button>
                <div class="sb-gc-bar">
                  <span class="sb-gc-round">RD ${g.round}/5 · ${esc(curPhase.short)}</span>
                  <button type="button" id="btnGcToggleTimer" class="btn btn-sm ${this.timerRunning ? 'btn-primary' : ''}">${this.timerRunning ? '⏸ Pause' : '▶ Start'}</button>
                  <button type="button" id="btnGcNextPhase" class="btn btn-sm">Next Phase →</button>
                  <button type="button" id="btnGcFlipP2" class="btn btn-sm">${this.giantClockFlipP2 ? '🔄 P2 Flipped 180°' : '🔄 Unflipped'}</button>
                  <button type="button" id="btnGcExit" class="btn btn-sm bf-rm-btn">✕ Exit</button>
                </div>
                <button type="button" class="sb-gc-half sb-gc-p1 ${act === 0 ? 'is-active' : ''} ${stCls(clk0)}" data-gc-tap="0">
                  <span class="sb-gc-meta">${esc(g.players[0].name)} · ${esc(g.players[0].faction || '')} · <strong>${s0.total} VP</strong> · ${g.players[0].cp} CP</span>
                  <span class="sb-gc-time" data-sb-giant-clock="0">${esc(clk0.text)}</span>
                  <span class="sb-gc-hint">${act === 0 ? (this.timerRunning ? '⚡ YOUR TURN — TAP ANYWHERE TO PASS CLOCK' : '⏸ PAUSED — TAP TO START OPPONENT CLOCK') : 'WAITING — TAP TO PASS TO P2'}</span>
                </button>
              </div>
            `;
          })() : ''}

          <!-- Compact Match Log -->
          ${(g.log || []).length ? `
            <details class="w40k-drawer" style="margin-top:10px;">
              <summary><span>📜 Live Match CP &amp; Turn Log (${g.log.length})</span><span class="w40k-drawer-meta">Expand ▾</span></summary>
              <div class="sb-log-list">${g.log.map((ln) => `<div class="sb-log-row">${esc(ln)}</div>`).join('')}</div>
            </details>
          ` : ''}
          `))) }
        </section>
      `;

      const gameDayForm = this.container.querySelector('#sbGameDayForm');
      if (gameDayForm && this.gameDayDraft) {
        for (const [name, value] of Object.entries(this.gameDayDraft)) gameDayForm.elements[name].value = value;
        this._previewGameDayMissions(gameDayForm);
      }

      if (this.subView === 'map' && typeof window !== 'undefined' && window.W40K_TABLETOP_MAP) {
        const mapRoot = this.container.querySelector('#sbTabletopMapRoot');
        if (mapRoot) {
          this.mapCtrl = new window.W40K_TABLETOP_MAP.TabletopMapController({
            container: mapRoot,
            initialDeploymentId: this.game.deploymentId,
            gameDay: this.game.gameDay,
            persistGameDayMap: this.game.gameDay ? (mapState) => {
              this.game.gameDay.mapState = JSON.parse(JSON.stringify(mapState));
              if (!this._save({ localOnly: true })) this.onToast('Could not save your map changes on this device.');
            } : null,
            onDeploymentChange: (depId) => {
              if (!this._canEditGlobal(false, true)) return;
              this.game.deploymentId = depId;
              this._save();
            },
            onStateChange: (mapState) => {
              this._latestRemoteMapState = null;
              if (this.isLiveSyncActive() && this.liveSync.role !== 'spectator') {
                this.liveSync.broadcastMapState(mapState);
              }
            },
            getArmyTokens: this.getArmyTokens,
            getScoreContext: () => {
              const p0 = this.game.players[0] || {};
              const p1 = this.game.players[1] || {};
              return {
                round: this.game.round || 1,
                p1Name: p0.name || 'P1',
                p2Name: p1.name || 'P2',
                p1Vp: computePlayerScore(p0).total,
                p2Vp: computePlayerScore(p1).total,
                p1Cp: Number(p0.cp) || 0,
                p2Cp: Number(p1.cp) || 0,
                twistId: this.game.twistId || 'none'
              };
            },
            onSendLosToArena: this.onSendLosToArena,
            onToast: this.onToast
          });
          if (this._latestRemoteMapState) {
            this.mapCtrl.applyRemoteState(this._latestRemoteMapState);
            this._latestRemoteMapState = null;
          }
        }
      }
      if (this.subView === 'roller' && typeof window !== 'undefined' && window.W40K_FAST_ROLLER) {
        const rollRoot = this.container.querySelector('#sbFastRollerRoot');
        if (rollRoot) {
          this.rollerCtrl = new window.W40K_FAST_ROLLER.FastRollerController({
            container: rollRoot,
            getArmyWeapons: this.getArmyWeapons,
            onRollBroadcast: (summary) => {
              if (this.isLiveSyncActive() && this.liveSync.role !== 'spectator') {
                this.liveSync.broadcastDiceRoll(summary);
              }
            },
            onSpendCp: (cost, label) => {
              if (!this._canEditSeat(this.game.activePlayer)) return false;
              const ap = this.game.players[this.game.activePlayer];
              if (!ap) return true;
              if ((Number(ap.cp) || 0) < cost) {
                this.onToast(`⚠️ ${ap.name} has 0 CP on Live Scoreboard (toggle Sync CP off to roll freely).`);
                return false;
              }
              this._pushUndo();
              ap.cp -= cost;
              this._pushLog(`${ap.name}: ${label || 'Command Re-roll'} (-${cost} CP → ${ap.cp} left)`);
              this._save();
              this._syncBadge();
              return true;
            },
            onToast: this.onToast
          });
          if (this._latestRemoteDiceRolls.length) {
            for (const rr of this._latestRemoteDiceRolls.slice().reverse()) {
              this.rollerCtrl.applyRemoteRoll(rr);
            }
          }
        }
      }
    }

    async _openRecapPngModal(payload) {
      if (typeof document === 'undefined') return;
      let backdrop = document.getElementById('sbRecapPngModal');
      if (!backdrop) {
        backdrop = document.createElement('div');
        backdrop.id = 'sbRecapPngModal';
        backdrop.className = 'modal-backdrop';
        backdrop.setAttribute('role', 'dialog');
        backdrop.setAttribute('aria-modal', 'true');
        backdrop.innerHTML = `
          <div class="modal-panel" style="max-width:860px;width:96vw;">
            <div class="modal-header">
              <h3>🖼️ Shareable Match Recap PNG Card</h3>
              <button type="button" class="btn btn-sm" data-close-recap="1">✕ Close</button>
            </div>
            <div class="modal-body" style="text-align:center;">
              <canvas id="sbRecapPngCanvas" width="1200" height="675" style="width:100%;height:auto;border-radius:10px;border:1px solid var(--border);box-shadow:0 8px 28px rgba(0,0,0,0.45);"></canvas>
              <div style="margin-top:8px;font-size:12px;color:var(--muted);">1200×675 HD Discord &amp; Group-Chat Scorecard — 100% rendered locally offline.</div>
            </div>
            <div class="modal-footer" style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;">
              <button type="button" class="btn btn-sm" id="btnSbRecapCopyImg">📋 Copy PNG to Clipboard</button>
              <button type="button" class="btn btn-sm" id="btnSbRecapNativeShare" hidden>📱 Share Image</button>
              <button type="button" class="btn btn-sm btn-primary" id="btnSbRecapDownload">📥 Download PNG</button>
            </div>
          </div>
        `;
        backdrop.addEventListener('click', (ev) => {
          if (ev.target === backdrop || ev.target.closest('[data-close-recap]')) {
            backdrop.classList.remove('open');
          }
        });
        document.addEventListener('keydown', (ev) => {
          if (ev.key === 'Escape' && backdrop.classList.contains('open')) {
            backdrop.classList.remove('open');
          }
        });
        document.body.appendChild(backdrop);
      }
      backdrop.classList.add('open');
      const canvas = backdrop.querySelector('#sbRecapPngCanvas');
      const btnDl = backdrop.querySelector('#btnSbRecapDownload');
      const btnCopy = backdrop.querySelector('#btnSbRecapCopyImg');
      const btnShare = backdrop.querySelector('#btnSbRecapNativeShare');
      if (btnDl) btnDl.disabled = true;
      if (btnCopy) btnCopy.disabled = true;
      if (btnShare) btnShare.disabled = true;
      await renderMatchRecapCanvas(payload, canvas);
      if (btnDl) btnDl.disabled = false;
      if (btnCopy) btnCopy.disabled = false;
      if (btnShare) btnShare.disabled = false;

      const safeSlug = (s) => String(s || 'army').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'army';
      const fileName = `w40k-recap-${safeSlug(payload.p1.faction)}-vs-${safeSlug(payload.p2.faction)}-${payload.date || 'match'}.png`;
      const toBlobAsync = () => new Promise((res) => canvas.toBlob((b) => res(b), 'image/png'));

      if (btnDl) {
        btnDl.onclick = () => {
          const url = canvas.toDataURL('image/png');
          const a = document.createElement('a');
          a.href = url;
          a.download = fileName;
          a.click();
          this.onToast(`📥 Downloaded ${fileName}!`);
        };
      }
      if (btnCopy) {
        btnCopy.onclick = async () => {
          try {
            const blob = await toBlobAsync();
            if (blob && navigator.clipboard && typeof navigator.clipboard.write === 'function' && typeof window.ClipboardItem === 'function') {
              await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
              this.onToast('📋 Copied HD Match Recap PNG to clipboard — paste straight into Discord!');
            } else if (btnDl) {
              btnDl.click();
            }
          } catch {
            if (btnDl) btnDl.click();
          }
        };
      }
      if (btnShare) {
        const canShareFiles = Boolean(navigator.share && navigator.canShare);
        btnShare.hidden = !canShareFiles;
        btnShare.onclick = async () => {
          try {
            const blob = await toBlobAsync();
            const file = new File([blob], fileName, { type: 'image/png' });
            if (navigator.canShare && navigator.canShare({ files: [file] })) {
              await navigator.share({
                title: `${payload.p1.faction} ${payload.p1.total} – ${payload.p2.total} ${payload.p2.faction}`,
                text: `Warhammer 40K 11th Ed Match Recap (${payload.mission})`,
                files: [file]
              });
            } else if (btnDl) {
              btnDl.click();
            }
          } catch { /* user cancelled share sheet */ }
        };
      }
    }
  }

  return {
    ScoreboardController,
    PRIMARY_CAP,
    SECONDARY_CAP,
    ROUND_VP_CAP,
    FIXED_CARD_CAP,
    PAINTED_BONUS,
    MAX_TOTAL_VP,
    PHASES,
    DEPLOYMENTS,
    TWIST_DECK,
    FORCE_DISPOSITIONS,
    PRIMARY_MISSIONS,
    SECONDARY_DECK,
    QUICK_STRATS,
    isStratUsableInPhase,
    getPhaseActionsForPlayer,
    extractArmyPhaseReminders,
    isReminderUsableInPhase,
    CLOCK_PRESETS,
    TOURNAMENT_FORMATS,
    getPlayerClockDisplay,
    createTournamentRun,
    computeTournamentStats,
    formatTournamentRecapText,
    buildRecapPayloadFromGame,
    buildRecapPayloadFromHistory,
    renderMatchRecapCanvas,
    parseVoiceCommand,
    normalizeDispositionId,
    resolvePrimaryMission,
    createPlayerState,
    createDefaultGameState,
    computePlayerScore,
    buildGameDayUnitsFromArmy,
    evaluateGameDayArmyStatus,
    computeVpTrajectory,
    renderVpMomentumSvg,
    computeMatchHistoryStats,
    formatClock,
    formatMatchReportText,
    triggerHaptic
  };
}));
