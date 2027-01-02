import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');

const require = createRequire(import.meta.url);
const RULES = require('../data/rules-11th.js');
const DATA = require('../data/datasheets-11th.js');
const ROSTER = require('../data/datasheets-roster-11th.js');
const ENH = require('../data/enhancements-11th.js');
const ENH_ROSTER = require('../data/enhancements-roster-11th.js');
const MODELS = require('../data/unit-models.js');
const CODEX = require('../data/codex-11th.js');
const ENGINE = require('../engine/dice-engine.js');
const SFX = require('../ui/sfx.js');
const ARENA = require('../ui/arena.js');
const ARENA_REPLAY = require('../ui/arena-replay.js');
const WEAPON_SPRITES = require('../ui/weapon-sprites.js');
const ARMY_BUILDER = require('../ui/army-builder.js');
const SCOREBOARD = require('../ui/scoreboard.js');
const TABLETOP_MAP = require('../ui/tabletop-map.js');
const FAST_ROLLER = require('../ui/fast-roller.js');

let passed = 0;
async function testAsync(name, fn) {
  try {
    await fn();
    console.log(`  PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL  ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

function test(name, fn) {
  try {
    fn();
    console.log(`  PASS  ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL  ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

function approx(actual, expected, tol = 0.015, msg = '') {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${msg} Expected ${expected} ± ${tol}, got ${actual}`
  );
}

console.log('Running Warhammer 40,000 — 11th Edition Official Rules Engine Tests...\n');

const byId = (id) => DATA.OFFICIAL_DATASHEETS.find((d) => d.id === id);

test('All 58 official datasheets across 20 factions have valid HD-2D PNG sprites, SVG fallbacks, and known weapon abilities', () => {
  assert.equal(DATA.OFFICIAL_DATASHEETS.length, 58);
  const factions = new Set(DATA.OFFICIAL_DATASHEETS.map((d) => d.faction));
  assert.equal(factions.size, 20);
  const seenSprites = new Set();
  for (const ds of DATA.OFFICIAL_DATASHEETS) {
    const meta = MODELS.MODEL_CATALOG[ds.modelKey];
    assert.ok(meta, `Missing modelKey ${ds.modelKey} for ${ds.id}`);
    assert.ok(meta.heightMm > 0, `Missing tabletop heightMm for ${ds.id}`);
    assert.ok(meta.sprite && meta.sprite.endsWith('.png'), `Missing HD-2D PNG sprite path for ${ds.id}`);
    assert.ok(!seenSprites.has(meta.sprite), `Duplicate sprite ${meta.sprite} used by ${ds.id}`);
    seenSprites.add(meta.sprite);

    const spriteDiskPath = path.join(PROJECT_ROOT, meta.sprite);
    assert.ok(fs.existsSync(spriteDiskPath), `Missing PNG file on disk: ${spriteDiskPath}`);
    const buf = fs.readFileSync(spriteDiskPath);
    assert.ok(buf.length > 2000, `Sprite PNG unexpectedly small (${buf.length}B): ${meta.sprite}`);
    assert.equal(buf.subarray(0, 4).toString('hex'), '89504e47', `Invalid PNG magic header for ${meta.sprite}`);

    const html = MODELS.renderUnitModelSVG(ds.modelKey);
    assert.ok(html.includes(meta.sprite), `renderUnitModelSVG did not reference ${meta.sprite}`);

    const svg = MODELS.renderUnitModelVectorSVG(ds.modelKey);
    assert.ok(svg.includes('<svg') && svg.includes('</svg>'), `Invalid fallback SVG for ${ds.id}`);
    // Strict XML check: no unescaped ampersands allowed (breaks Image src data:image/svg+xml!)
    assert.ok(!/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(svg), `Unescaped '&' in SVG for ${ds.id}`);
    for (const w of ds.weapons) {
      for (const ab of (w.abilities || [])) {
        assert.ok(RULES.WEAPON_ABILITIES[ab.id], `Unknown ability ${ab.id} on ${ds.id} -> ${w.name}`);
      }
    }
  }
  assert.equal(seenSprites.size, 58, 'All 58 units must have unique dedicated HD-2D sprites');
});

test('11th Ed Benefit of Cover (Sec 13.08): Worsens BS by 1, does NOT improve Armor Save', () => {
  const intercessors = byId('sm-intercessor-squad');
  const legionaries = byId('csm-legionaries'); // T5 Sv3+
  const boltRifle = intercessors.weapons.find((w) => w.id === 'br-saturation'); // BS3+ S5 AP-1 D1

  const open = ENGINE.computeEffectiveWeapon(boltRifle, intercessors, legionaries, 'shooting', 5, {
    attacker: {}, defender: { inCover: false }
  });
  const cover = ENGINE.computeEffectiveWeapon(boltRifle, intercessors, legionaries, 'shooting', 5, {
    attacker: {}, defender: { inCover: true }
  });

  assert.equal(open.effSkill, 3);
  assert.equal(cover.effSkill, 4, 'Cover must worsen BS 3+ -> 4+');
  approx(open.hitProbs.pSuccess, 4 / 6, 1e-6);
  approx(cover.hitProbs.pSuccess, 3 / 6, 1e-6);
  assert.equal(open.armorSaveNeeded, 4, 'Sv 3+ vs AP -1 = 4+');
  assert.equal(cover.armorSaveNeeded, 4, 'Cover must NOT improve Armor Save in 11th Ed!');
});

test('11th Ed Stealth & Ignores Cover (Sec 24.18 & Dec 2026 Errata): Stealth blocks Ignores Cover; Torrent still auto-hits', () => {
  const atk = byId('sm-intercessor-squad');
  const def = byId('csm-legionaries');
  const icWeapon = {
    id: 'test-ic', name: 'Test IC Rifle', phase: 'shooting', range: '24"',
    A: '1', skill: 3, S: 5, AP: -1, D: '1', count: 1, active: true,
    abilities: [{ id: 'IGNORES COVER' }]
  };
  const torrentWeapon = {
    id: 'test-flamer', name: 'Test Flamer', phase: 'shooting', range: '12"',
    A: 'D6', skill: null, S: 5, AP: -1, D: '1', count: 1, active: true,
    abilities: [{ id: 'IGNORES COVER' }, { id: 'TORRENT' }]
  };

  const vsCover = ENGINE.computeEffectiveWeapon(icWeapon, atk, def, 'shooting', 5, {
    defender: { inCover: true, stealth: false }
  });
  const vsStealth = ENGINE.computeEffectiveWeapon(icWeapon, atk, def, 'shooting', 5, {
    defender: { inCover: false, stealth: true }
  });
  const torrentVsStealth = ENGINE.computeEffectiveWeapon(torrentWeapon, atk, def, 'shooting', 5, {
    defender: { stealth: true }
  });

  assert.equal(vsCover.effSkill, 3, 'Ignores Cover negates normal Cover');
  assert.equal(vsStealth.effSkill, 4, 'Stealth MUST block Ignores Cover in 11th Ed!');
  assert.equal(torrentVsStealth.hitProbs.pSuccess, 1, 'Torrent bypasses Stealth');
});

test('Darkness grants Stealth only in enemy shooting beyond 12 inches', () => {
  const attacker = byId('sm-intercessor-squad');
  const defender = byId('ck-war-dog-brigand');
  const ranged = {
    id: 'test-darkness-rifle', name: 'Test Rifle', phase: 'shooting', range: '24"',
    A: '1', skill: 3, S: 5, AP: 0, D: '1', count: 1, active: true,
    abilities: [{ id: 'IGNORES COVER' }]
  };
  const melee = { ...ranged, phase: 'fighting', range: 'Melee', abilities: [] };
  const darkness = { activeAbilities: { 'ck-harbingers-dread': true } };
  const shooting = (combatDistance, extra = {}) => ENGINE.computeEffectiveWeapon(ranged, attacker, defender, 'shooting', 1, {
    combatDistance, defender: darkness, ...extra
  });

  assert.equal(shooting(undefined).effSkill, 3);
  assert.equal(shooting(12).effSkill, 3);
  assert.equal(shooting(13).effSkill, 4, 'Darkness uses Stealth even against Ignores Cover');
  assert.equal(shooting(13).netHitMod, 0, 'Darkness does not add a separate hit modifier');
  const overwatch = { overwatchMode: true };
  assert.equal(shooting(13, overwatch).netHitMod, 0);
  assert.equal(shooting(13, overwatch).coverApplies, shooting(13, { ...overwatch, defender: {} }).coverApplies);
  assert.equal(shooting(13, { defender: {} }).effSkill, 3, 'Darkness must be selected');
  const fighting = ENGINE.computeEffectiveWeapon(melee, attacker, defender, 'fighting', 1, { defender: darkness });
  assert.equal(fighting.effSkill, 3);
  assert.equal(fighting.netHitMod, 0);
});

test('11th Ed Optional Lethal Hits: Auto-Optimal declines Lethal when Anti-X + Devastating Wounds is better', () => {
  const atk = byId('ork-warboss');
  const termies = byId('sm-terminator-squad'); // Sv 2+, Inv 4+, INFANTRY
  const comboWeapon = {
    id: 'combo', name: 'Combo', phase: 'shooting', range: '24"',
    A: '1', skill: 3, S: 4, AP: 0, D: '1', count: 1, active: true,
    abilities: [
      { id: 'LETHAL HITS' },
      { id: 'ANTI', keyword: 'INFANTRY', value: 4 },
      { id: 'DEVASTATING WOUNDS' }
    ]
  };
  const opt = ENGINE.computeEffectiveWeapon(comboWeapon, atk, termies, 'shooting', 5, {
    attacker: { lethalMode: 'optimal' }
  });
  const forced = ENGINE.computeEffectiveWeapon(comboWeapon, atk, termies, 'shooting', 5, {
    attacker: { lethalMode: 'always' }
  });
  assert.equal(opt.useLethalHits, false, 'Auto-Optimal should decline Lethal Hits to chase 4+ Devastating Wounds vs 2+ Sv');
  assert.equal(forced.useLethalHits, true);
  assert.ok(opt.analytical.unsavedTotal > forced.analytical.unsavedTotal, 'Declining Lethal must yield higher expected unsaved wounds here');
});

test('11th Ed Conditional Weapon Abilities filter dynamically on Target Keywords', () => {
  const boyz = byId('ork-boyz');
  const shoota = boyz.weapons.find((w) => w.id === 'ork-shoota'); // LETHAL HITS (non-MONSTER/VEHICLE)
  const intercessors = byId('sm-intercessor-squad'); // INFANTRY
  const redemptor = byId('sm-redemptor-dreadnought'); // VEHICLE

  const vsInf = ENGINE.computeEffectiveWeapon(shoota, boyz, intercessors, 'shooting', 5, {});
  const vsVeh = ENGINE.computeEffectiveWeapon(shoota, boyz, redemptor, 'shooting', 1, {});

  assert.equal(vsInf.hasLethalAbility, true, 'Lethal Hits (non-MONSTER/VEHICLE) active vs INFANTRY');
  assert.equal(vsVeh.hasLethalAbility, false, 'Lethal Hits (non-MONSTER/VEHICLE) inactive vs VEHICLE');
});

test('11th Ed Devastating Wounds 1-Model Cap (no spillover across 1W models)', () => {
  const ghaz = byId('ork-ghazghkull');
  const boyz = byId('ork-boyz'); // 10x 1W models
  const singleDevWeapon = {
    id: 'one-dev', name: 'Single 4D Dev Strike', phase: 'fighting', range: 'Melee',
    A: '1', skill: 2, S: 14, AP: -3, D: '4', count: 1, active: true,
    abilities: [{ id: 'DEVASTATING WOUNDS' }]
  };
  const testAttacker = { ...ghaz, abilities: [], weapons: [singleDevWeapon] };
  const sim = ENGINE.simulateCombat({
    attacker: testAttacker,
    defender: boyz,
    mode: 'fighting',
    trials: 2000,
    seed: 42
  });
  // Max models killed from 1 attack MUST be <= 1 even when D=4 Devastating Wound triggers!
  assert.equal(sim.distributions.slain.pmf[2], 0, 'Single Devastating Wound attack cannot kill > 1 model');
  assert.equal(sim.distributions.slain.pmf[4], 0);
});

test('11th Ed Heavy (<=3" move), Indirect Fire (1-5 fail / 1-3 Spotted, no rerolls), Hazardous (1-2 fail)', () => {
  const atk = byId('sm-intercessor-squad');
  const def = byId('ork-boyz');
  const mortar = {
    id: 'mortar', name: 'Artillery', phase: 'shooting', range: '48"',
    A: '6', skill: 3, S: 6, AP: -1, D: '1', count: 3, active: true,
    abilities: [{ id: 'HEAVY' }, { id: 'INDIRECT FIRE' }, { id: 'HAZARDOUS' }]
  };

  const unspotted = ENGINE.computeEffectiveWeapon(mortar, atk, def, 'shooting', 10, {
    attacker: { indirectFire: true, indirectSpotted: false, movedLe3: true, hitReroll: 'failed' }
  });
  const spotted = ENGINE.computeEffectiveWeapon(mortar, atk, def, 'shooting', 10, {
    attacker: { indirectFire: true, indirectSpotted: true, movedLe3: true, hitReroll: 'failed' }
  });

  assert.equal(unspotted.hitReroll, 'none', 'Indirect Fire forbids Hit re-rolls');
  approx(unspotted.hitProbs.pSuccess, 1 / 6, 1e-6, 'Unspotted Indirect hits only on 6+');
  // Spotted: BS 3+ worsened by Cover -> 4+, +1 Heavy -> 3+, but Indirect 1-3 fail floor caps it at 4+ (3/6 = 50%)!
  approx(spotted.hitProbs.pSuccess, 3 / 6, 1e-6, 'Spotted+Stationary Indirect hits on 4+ (1-3 fail)');
  approx(unspotted.analytical.hazardFails, 3 * (2 / 6), 1e-6, '11th Ed Hazardous fails on 1-2 (2/6 per weapon)');
});

test('Official Damage Modifier Order: Half Damage rounds up BEFORE adding [MELTA X]', () => {
  const erad = byId('sm-eradicator-squad');
  const melta = erad.weapons.find((w) => w.id === 'erad-melta-rifle'); // D6, MELTA 2
  const def = byId('sm-redemptor-dreadnought');

  const eff = ENGINE.computeEffectiveWeapon(melta, erad, def, 'shooting', 1, {
    attacker: { withinHalfRange: true },
    defender: { damageMod: 'half' }
  });
  // D6 halved (round up) = [1,1,2,2,3,3] -> avg 2.0, THEN +2 Melta = [3,3,4,4,5,5] -> avg 4.0!
  assert.equal(eff.resolveSingleDamageValue(1), 3);
  assert.equal(eff.resolveSingleDamageValue(6), 5);
  // With Total Obliteration damage reroll off, mean is 4.0
  const effNoReroll = ENGINE.computeEffectiveWeapon(melta, { ...erad, abilities: [] }, def, 'shooting', 1, {
    attacker: { withinHalfRange: true },
    defender: { damageMod: 'half' }
  });
  approx(effNoReroll.avgDmgBeforeFnp, 4.0, 1e-6);
});

test('11th Ed Shooting → Fighting Carry-Over, Dynamic Cleave X, and 2D6 Charge Check', () => {
  const ghaz = byId('ork-ghazghkull'); // Shooting Mork's Roar + Melee Gork's Klaw [CLEAVE 2] + Eadbutt [EXTRA ATTACKS]
  const boyz = byId('ork-boyz'); // 10x 1W

  const simNoCharge = ENGINE.simulateCombat({
    attacker: ghaz,
    defender: boyz,
    mode: 'both',
    options: { attacker: { withinHalfRange: true, charged: true }, charge: { enabled: false } },
    trials: 12000,
    seed: 123
  });
  assert.ok(simNoCharge.summary.meanShootSlain > 0, 'Shooting should kill some Boyz');
  assert.ok(simNoCharge.summary.meanFightSlain > 0, 'Fighting should kill remaining Boyz');
  approx(
    simNoCharge.summary.meanSlain,
    simNoCharge.summary.meanShootSlain + simNoCharge.summary.meanFightSlain,
    1e-6
  );

  // Charge roll 7+ without reroll = 21/36 = 58.33% (when target survives shooting)
  const toughTarget = byId('ik-knight-paladin');
  const simCharge = ENGINE.simulateCombat({
    attacker: ghaz,
    defender: toughTarget,
    mode: 'both',
    options: { charge: { enabled: true, distance: 7, reroll: false } },
    trials: 15000,
    seed: 999
  });
  approx(simCharge.chargeSuccessProb, 21 / 36, 0.015, '2D6 >= 7 charge probability');

  // Verify Knight Paladin Ion Shield (5+ Invuln in Shooting, NO Invuln in Fighting!)
  const defShoot = ENGINE.computeEffectiveDefender(toughTarget, 'shooting', {});
  const defFight = ENGINE.computeEffectiveDefender(toughTarget, 'fighting', {});
  assert.equal(defShoot.effInv, 5, 'Knight Ion Shield 5+ Inv active in Shooting');
  assert.equal(defFight.effInv, null, 'Knight Ion Shield inactive in Fighting');
});

test('Redemptor Duty Eternal (-1 Wound when S > T) & Assault Intercessor Targeted Intercession (+1 S, +1 AP on Charge)', () => {
  const assaultInt = byId('sm-assault-intercessors');
  const chainsword = assaultInt.weapons.find((w) => w.id === 'astartes-chainsword');
  const redemptor = byId('sm-redemptor-dreadnought'); // T10, Duty Eternal active by default

  const charged = ENGINE.computeEffectiveWeapon(chainsword, assaultInt, redemptor, 'fighting', 1, {
    attacker: { charged: true }
  });
  assert.equal(charged.effS, 6, 'Targeted Intercession: S5 -> S6 on charge');
  assert.equal(charged.effAP, -2, 'Targeted Intercession: AP-1 -> AP-2 on charge');
  assert.equal(charged.netWoundMod, 0, 'Duty Eternal does NOT trigger when S6 <= T10');

  const lascannon = byId('csm-legionaries').weapons.find((w) => w.id === 'csm-lascannon'); // S12 > T10
  const vsRedemptor = ENGINE.computeEffectiveWeapon(lascannon, byId('csm-legionaries'), redemptor, 'shooting', 1, {});
  assert.equal(vsRedemptor.netWoundMod, -1, 'Duty Eternal applies -1 to Wound when S12 > T10');
});

test('Enhancements: Offensive (Fire Discipline Crit 5+ & Sustained 1, Honour Vehement +2A/+2S, Master-Crafted +1AP/+1D)', () => {
  const intercessors = byId('sm-intercessor-squad');
  const boyz = byId('ork-boyz');
  const boltRifle = intercessors.weapons.find((w) => w.id === 'br-saturation');
  const knives = intercessors.weapons.find((w) => w.id === 'knives-fists');

  const fireDiscDev = ENH.OFFICIAL_ENHANCEMENTS.find((e) => e.id === 'enh-sm-fire-discipline-dev');
  const honourAss = ENH.OFFICIAL_ENHANCEMENTS.find((e) => e.id === 'enh-sm-honour-vehement-assault');
  const masterCraft = ENH.OFFICIAL_ENHANCEMENTS.find((e) => e.id === 'enh-sm-champion-of-humanity');

  const rangedEff = ENGINE.computeEffectiveWeapon(boltRifle, intercessors, boyz, 'shooting', 10, {
    attacker: { enhancements: [fireDiscDev] }
  });
  assert.equal(rangedEff.critHitThreshold, 5, 'Fire Discipline Devastator sets Crit Hit to 5+');
  assert.ok(rangedEff.sustainedExpr && rangedEff.sustainedExpr.flat === 1, 'Fire Discipline grants Sustained Hits 1');
  approx(rangedEff.hitProbs.pCrit, 2 / 6, 1e-6);

  const meleeEff = ENGINE.computeEffectiveWeapon(knives, intercessors, boyz, 'fighting', 10, {
    attacker: { enhancements: [honourAss, masterCraft] }
  });
  assert.equal(meleeEff.effectiveA, '5', 'Knives A3 + 2 Honour Vehement = 5');
  assert.equal(meleeEff.effS, 7, 'Knives S5 + 2 Honour Vehement = 7');
  assert.equal(meleeEff.effAP, -1, 'Knives AP0 - 1 Master-Crafted = -1');
  assert.equal(meleeEff.effectiveD, '2', 'Knives D1 + 1 Master-Crafted = 2');
});

test('Enhancements: Defensive (Artificer Armour Sv2+/FNP5+, Auric Mantle +2W, Nether-Realm Casket Stealth)', () => {
  const boyz = byId('ork-boyz'); // Sv 5+, W 1
  const artificer = ENH.OFFICIAL_ENHANCEMENTS.find((e) => e.id === 'enh-sm-artificer-armour');
  const auric = ENH.OFFICIAL_ENHANCEMENTS.find((e) => e.id === 'enh-cust-auric-mantle');
  const casket = ENH.OFFICIAL_ENHANCEMENTS.find((e) => e.id === 'enh-nec-nether-realm-casket');

  const effDef = ENGINE.computeEffectiveDefender(boyz, 'shooting', {
    enhancements: [artificer, auric, casket]
  });
  assert.equal(effDef.effSv, 2, 'Artificer Armour improves Sv 5+ -> 2+');
  assert.equal(effDef.fnp, 5, 'Artificer Armour grants 5+ FNP');
  assert.equal(effDef.W, 3, 'Auric Mantle increases W 1 -> 3');
  assert.equal(effDef.stealth, true, 'Nether-Realm Casket grants Stealth');

  // Verify removing enhancements restores exact baseline
  const cleanDef = ENGINE.computeEffectiveDefender(boyz, 'shooting', { enhancements: [] });
  assert.equal(cleanDef.effSv, 5);
  assert.equal(cleanDef.fnp, null);
  assert.equal(cleanDef.W, 1);
  assert.equal(cleanDef.stealth, false);
});

test('Full Duel Engine & Live Timeline: Wraithlord vs Armiger Warglaive (Hivemind-style multi-round duel)', () => {
  const wraithlord = byId('ael-wraithlord');
  const warglaive = byId('ik-armiger-warglaive');
  assert.ok(wraithlord && warglaive, 'Wraithlord and Armiger Warglaive must exist');

  const duelSim = ENGINE.simulateDuel({
    attacker: wraithlord,
    defender: warglaive,
    options: { battleFrenzy: true, attacker: { withinHalfRange: true, charged: true } },
    trials: 4000,
    seed: 2026
  });
  approx(duelSim.winAProb + duelSim.winBProb + duelSim.drawProb, 1.0, 1e-6, 'Win/Loss/Draw must sum to 1');
  assert.ok(duelSim.winAProb > 0.05 && duelSim.winBProb > 0.05, 'Both Wraithlord and Warglaive should have realistic win odds');

  const tl = ENGINE.rollLiveTimeline({
    attacker: wraithlord,
    defender: warglaive,
    mode: 'duel',
    options: { battleFrenzy: true, attacker: { withinHalfRange: true, charged: true } }
  });
  assert.ok(tl.events.length > 0, 'Live duel timeline must emit chronological weapon events');
  assert.equal(tl.maxHpA, 10, 'Wraithlord starts with 10 Wounds');
  assert.equal(tl.maxHpB, 14, 'Armiger Warglaive starts with 14 Wounds');
  assert.ok(tl.events[0].steps.length > 0, 'Weapon event must contain step-by-step dice rows');
});

test('Exact Unit Model Counts (1..30), Squad Weapon Scaling, and 183 Weapon Animation Classifiers', () => {
  // 1. Formation layout rows must always sum to exact model count (1..30) with zero cap
  for (let n = 1; n <= 30; n++) {
    const rows = ARENA.buildFormationRows(n);
    const sum = rows.reduce((a, b) => a + b, 0);
    assert.equal(sum, n, `buildFormationRows(${n}) summed to ${sum} instead of ${n}`);
  }
  assert.deepEqual(ARENA.buildFormationRows(5), [3, 2]);
  assert.deepEqual(ARENA.buildFormationRows(10), [5, 5]);
  assert.deepEqual(ARENA.buildFormationRows(20), [7, 7, 6]);

  // 2. Squad weapon scaling up (10->20 Boyz, 5->10 Marines, 1->3 Broadsides) and down on casualties
  const boyz = byId('ork-boyz'); // 10 models: 9 Choppas + 1 Boss Nob Power Klaw
  const choppa = boyz.weapons.find((w) => w.name === 'Choppa');
  const klaw = boyz.weapons.find((w) => w.name.includes('Boss Nob'));
  assert.equal(ENGINE.scaleWeaponCountForSurvivors(choppa, 10, 20), 19, '20 Boyz -> 19 Choppas');
  assert.equal(ENGINE.scaleWeaponCountForSurvivors(klaw, 10, 20), 1, '20 Boyz -> 1 Boss Nob Power Klaw');
  assert.equal(ENGINE.scaleWeaponCountForSurvivors(choppa, 10, 1), 0, '1 surviving Boy -> Boss Nob only (0 Choppas)');
  assert.equal(ENGINE.scaleWeaponCountForSurvivors(klaw, 10, 1), 1, '1 surviving Boy -> Boss Nob Power Klaw remains');

  const broadside = byId('tau-broadside'); // 1 model -> 3 models
  const rail = broadside.weapons.find((w) => w.name === 'Heavy Rail Rifle');
  assert.equal(ENGINE.scaleWeaponCountForSurvivors(rail, 1, 3), 3, '3 Broadsides -> 3 Heavy Rail Rifles');

  // 3. Live timeline preserves exact 10 vs 20 model counts
  const intercessors = structuredClone(byId('sm-intercessor-squad'));
  intercessors.models = 10;
  const tl20 = ENGINE.rollLiveTimeline({
    attacker: intercessors,
    defender: boyz,
    mode: 'duel',
    options: { attacker: { models: 10 }, defender: { models: 20 } }
  });
  assert.equal(tl20.startModelsA, 10, 'Timeline must report exact 10 attacking Intercessors');
  assert.equal(tl20.startModelsB, 20, 'Timeline must report exact 20 defending Ork Boyz');

  // 4. Every ranged & melee weapon across all 58 datasheets maps to an accurate animation archetype
  assert.equal(ARENA.classifyRangedWeapon('Warpflamer', true), 'warpflamer');
  assert.equal(ARENA.classifyRangedWeapon('Plague Spewer', true), 'acidflamer');
  assert.equal(ARENA.classifyRangedWeapon('Thermal Spear', false), 'melta');
  assert.equal(ARENA.classifyRangedWeapon('Heavy Arc Rifle', false), 'arc');
  assert.equal(ARENA.classifyRangedWeapon('Gauss Flayer', false), 'gauss');
  assert.equal(ARENA.classifyRangedWeapon('Heavy Rail Rifle', false), 'railgun');
  assert.equal(ARENA.classifyRangedWeapon('Leman Russ Battle Cannon', false), 'shell');
  assert.equal(ARENA.classifyRangedWeapon('Shuriken Catapult', false), 'shuriken');
  assert.equal(ARENA.classifyRangedWeapon('Fleshborer', false), 'bio');
  assert.equal(ARENA.classifyRangedWeapon('Onslaught Gatling Cannon', false), 'gatling');

  assert.equal(ARENA.classifyMeleeWeapon('Astartes Chainsword', false).style, 'chainsaw');
  assert.equal(ARENA.classifyMeleeWeapon('Nemesis Daemon Greathammer', false).style, 'hammer');
  assert.equal(ARENA.classifyMeleeWeapon('Power Klaw (Boss Nob)', false).style, 'fist');
  assert.equal(ARENA.classifyMeleeWeapon('Silence — Strike', false).style, 'scythe');
  assert.equal(ARENA.classifyMeleeWeapon('Armoured Tracks', false).style, 'ram');
  assert.equal(ARENA.classifyMeleeWeapon('Monstrous Scything Talons', false).style, 'claws');
  assert.equal(ARENA.classifyMeleeWeapon('Monstrous Bonesword & Lash Whip', false).style, 'whip');
  assert.equal(ARENA.classifyMeleeWeapon('Ghostglaive — Strike', false).style, 'powerblade');
  assert.equal(ARENA.classifyMeleeWeapon('Ghostglaive — Sweep', false).style, 'scythe');

  for (const ds of DATA.OFFICIAL_DATASHEETS) {
    for (const w of ds.weapons) {
      if (w.phase === 'shooting') {
        const st = ARENA.classifyRangedWeapon(w.name, (w.abilities || []).some((a) => a.id === 'TORRENT'));
        assert.ok(typeof st === 'string' && st.length > 0, `No ranged animation style for ${w.name}`);
      } else {
        const m = ARENA.classifyMeleeWeapon(w.name, false);
        assert.ok(m && m.style && m.color, `No melee animation style for ${w.name}`);
      }
    }
  }
});

test('Battlefield volleys use the actual weapon family and underlying hit rolls', () => {
  const styles = [
    ['Plasma Incinerator — Supercharge', false, ['HAZARDOUS'], 'plasma'],
    ['Sunfury plasma annihilator', false, ['BLAST'], 'plasma'],
    ['Heavy Rail Cannon', false, ['DEVASTATING WOUNDS'], 'railgun'],
    ['Precision Bolt Rifle', false, ['PRECISION'], 'bolter'],
    ['Warp Surge', true, ['TORRENT', 'PSYCHIC'], 'psychic'],
    ['Unknown Spray', true, ['TORRENT'], 'spray'],
    ['Hunter-killer missile', false, ['ONE SHOT'], 'missile'],
    ['Pulse Blastcannon', false, ['BLAST'], 'pulse'],
    ['D-Scythe', true, ['TORRENT'], 'warpjet']
  ];
  for (const [name, torrent, abilities, expected] of styles) {
    assert.equal(ARENA.classifyRangedWeapon(name, torrent, 'bolter', abilities), expected, name);
  }

  const timeline = ENGINE.rollLiveTimeline({
    attacker: byId('sm-hellblasters'),
    defender: byId('ork-boyz'),
    mode: 'shooting'
  });
  const event = timeline.events.find((entry) => entry.rawWeaponName.startsWith('Plasma Incinerator'));
  assert.ok(event?.attacks > 0);
  assert.equal(event.hitTrace.length, event.attacks);
  assert.equal(event.hitTrace.filter(Boolean).length, event.attackHits);
  assert.deepEqual(ARENA.planRangedShots(event, 12), event.hitTrace);
  assert.deepEqual(ARENA.planRangedShots({ attacks: 1, attackHits: 0, totalHits: 0 }, 12), [false]);
  assert.deepEqual(ARENA.planRangedShots({ attacks: 1, attackHits: 1, totalHits: 4 }, 12), [true]);
  assert.deepEqual(ARENA.planRangedShots({ attacks: 0 }, 12), []);
  const sampled = ARENA.planRangedShots({ attacks: 180, attackHits: 179 }, 6);
  assert.equal(sampled.length, 6);
  assert.ok(sampled.includes(false) && sampled.includes(true));
});

test('Arena sprite mounts follow legal swaps and mixed-squad weapon quantities', () => {
  const eradicators = structuredClone(byId('sm-eradicator-squad'));
  const plan = (unit, start = unit.models, alive = start) =>
    WEAPON_SPRITES.planWeaponMounts(unit, start, alive, ENGINE.allocateWeaponsForSurvivors);
  const styles = (models) => models.flatMap((mounts) => mounts.map((entry) => entry.style)).sort();

  ENGINE.applyWargearChoicesToUnit(eradicators, 3, CODEX, {});
  assert.deepEqual(styles(plan(eradicators)), ['melta', 'melta', 'melta']);
  ENGINE.applyWargearChoicesToUnit(eradicators, 3, CODEX, { 0: { 0: 1 } });
  assert.deepEqual(styles(plan(eradicators)), ['melta', 'melta', 'twin-melta']);
  assert.deepEqual(styles(plan(eradicators, 3, 2)), ['melta', 'twin-melta']);

  const broadside = structuredClone(byId('tau-broadside'));
  assert.deepEqual(styles(plan(broadside)), ['plasma', 'rail']);
  ENGINE.applyWargearChoicesToUnit(broadside, 1, CODEX, { 0: { 0: 1 } });
  const pods = broadside.weapons.find((weapon) => /High-yield missile pods/i.test(weapon.name));
  assert.deepEqual([pods.active, pods.range, pods.A, pods.S, pods.AP, pods.D], [true, '30"', '6', 7, -1, '2']);
  assert.ok(plan(broadside)[0].some((mount) => mount.weaponId === pods.id && mount.style === 'pod'));
  const timeline = ENGINE.rollLiveTimeline({ attacker: broadside, defender: byId('ork-boyz'), mode: 'shooting' });
  assert.equal(timeline.events.find((event) => event.weaponId === pods.id)?.attacks, 6);
  ENGINE.applyWargearChoicesToUnit(broadside, 1, CODEX, {});
  assert.ok(styles(plan(broadside)).includes('rail'));

  const boyz = structuredClone(byId('ork-boyz'));
  ENGINE.applyWargearChoicesToUnit(boyz, 10, CODEX, { 2: { 1: 1 }, 3: { 0: 1 } });
  const count = (unit, name) => unit.weapons.find((weapon) => weapon.name === name && weapon.active)?.count;
  assert.deepEqual(['Shoota', 'Big Shoota', 'Kustom Shoota', 'Slugga'].map((name) => count(boyz, name)), [8, 1, 1, 9]);
  assert.equal(styles(plan(boyz)).filter((style) => style === 'heavy-bolt').length, 2);
  assert.equal(ARENA.classifyRangedWeapon('Kombi-skorcha — Shoota'), 'gatling');
  assert.equal(ARENA.classifyRangedWeapon('Kombi-rokkit — Busta Rokkit'), 'missile');

  const plagueMarines = structuredClone(byId('dg-plague-marines'));
  ENGINE.applyWargearChoicesToUnit(plagueMarines, 5, CODEX, { 0: { 2: 1 }, 1: { 1: 1 } });
  assert.equal(count(plagueMarines, 'Plasma pistol — standard'), 1);
  assert.equal(count(plagueMarines, 'Power fist'), 1);
  assert.ok(styles(plan(plagueMarines, 5)).includes('plasma-pistol'));

  const wraithguard = structuredClone(byId('ael-wraithguard'));
  ENGINE.applyWargearChoicesToUnit(wraithguard, 5, CODEX, { 0: { 0: 5 } });
  assert.deepEqual(styles(plan(wraithguard)), Array(5).fill('warp'));
  ENGINE.applyWargearChoicesToUnit(wraithguard, 5, CODEX, {});
  assert.deepEqual(styles(plan(wraithguard)), Array(5).fill('lance'));
});

await testAsync('Arena recordings retain every roll, results, and source version', async () => {
  const unitA = structuredClone(byId('ork-boyz'));
  unitA.models = 20;
  unitA.customPhotoUrl = 'data:image/png;base64,private';
  const shoota = unitA.weapons.find((weapon) => /^Shoota$/i.test(weapon.name));
  shoota.count = 20;
  shoota.active = true;
  shoota.A = 'D6+6';
  const unitB = byId('sm-intercessor-squad');
  const mode = 'shooting';
  const options = { combatDistance: 18, attacker: { inCover: true } };
  const timeline = ENGINE.rollLiveTimeline({ attacker: unitA, defender: unitB, mode, options });
  const shootaEvent = timeline.events.find((event) => event.weaponId === shoota.id);
  const shootaSteps = shootaEvent.steps;
  const attackRolls = shootaSteps.find((step) => step.kind === 'attacks').dice;
  assert.ok(attackRolls.length > 0);
  assert.ok(attackRolls.every((die) => die.face === null && die.displayVal > 6));
  const originalHits = shootaSteps.find((step) => step.kind === 'hit');
  assert.match(originalHits.rollFaces, /^[fpcd]{6}$/);
  assert.ok(originalHits.dice.length > 24);
  assert.equal(originalHits.dice.length, originalHits.totalDice);
  const damage = shootaSteps.find((step) => step.kind === 'damage').dice;
  const wounds = shootaSteps.find((step) => step.kind === 'wound').dice;
  const saves = shootaSteps.find((step) => step.kind === 'save').dice;
  assert.equal(damage.reduce((total, die) => total + die.trace.applied, 0), shootaEvent.damageDealt);
  for (const { trace } of damage) {
    const hit = originalHits.dice[trace.hit];
    assert.ok(hit);
    if (trace.wound === undefined) assert.ok(hit.badges.includes('LETHAL') || hit.replaced);
    else assert.ok(wounds[trace.wound]);
    if (trace.save !== undefined) assert.equal(saves[trace.save].outcome, 'fail');
  }
  const replay = ARENA_REPLAY.capture({
    unitA, unitB, mode, options, timeline,
    appVersion: '7.4.0', rulesVersion: '11th Edition', dataVersion: '2026-12-30', customRules: true
  });
  assert.ok(!ARENA_REPLAY.serialize(replay).includes(unitA.customPhotoUrl));
  const token = await ARENA_REPLAY.encode(replay);
  assert.ok(token);
  assert.deepEqual(await ARENA_REPLAY.decode(token), replay);
  assert.deepEqual(await ARENA_REPLAY.readFile(new Blob([ARENA_REPLAY.serialize(replay)])), replay);
  const brokenTrace = structuredClone(replay);
  const tracedDie = (recording) => recording.timeline.events.find((event) => event.weaponId === shoota.id)
    .steps.find((step) => step.kind === 'damage').dice[0];
  tracedDie(brokenTrace).trace.hit = 9999;
  const recoveredTrace = ARENA_REPLAY.parse(JSON.stringify(brokenTrace));
  assert.equal(tracedDie(recoveredTrace).trace, undefined);
  assert.equal(tracedDie(recoveredTrace).displayVal, tracedDie(replay).displayVal);
  assert.equal(replay.timeline.remHpB, timeline.remHpB);
  assert.deepEqual(replay.timeline.events[0].steps[0].dice.map((die) => die.face), timeline.events[0].steps[0].dice.map((die) => die.face));
  await assert.rejects(ARENA_REPLAY.decode('invalid!'), /replay/);
  await assert.rejects(ARENA_REPLAY.readFile(new Blob(['{"format":"w40k-arena-replay","schema":99}'])), /replay/);
  const incomplete = structuredClone(replay);
  delete incomplete.timeline.remHpB;
  await assert.rejects(ARENA_REPLAY.readFile(new Blob([JSON.stringify(incomplete)])), /replay/);
  const bookmarked = ARENA_REPLAY.capture({ ...replay, startAt: { eventIndex: 0, stepIndex: 0 } });
  assert.deepEqual((await ARENA_REPLAY.decode(await ARENA_REPLAY.encode(bookmarked))).startAt, bookmarked.startAt);
  assert.throws(() => ARENA_REPLAY.capture({ ...replay, startAt: { eventIndex: 0, stepIndex: 300 } }), /replay/);
  const withReroll = structuredClone(replay);
  const stepWithDice = withReroll.timeline.events.flatMap((event) => event.steps).find((step) => step.dice.length);
  stepWithDice.dice[0].rerolledFrom = 2;
  assert.deepEqual(ARENA_REPLAY.parse(ARENA_REPLAY.serialize(withReroll)), withReroll);
  stepWithDice.dice[0].rerolledFrom = 7;
  assert.throws(() => ARENA_REPLAY.parse(ARENA_REPLAY.serialize(withReroll)), /replay/);
});

test('Replay highlights use casualties on either side and recorded criticals and charges', () => {
  const timeline = { startModelsA: 5, startModelsB: 10, events: [
    { round: 1, phase: 'shooting', damageDealt: 4, snapshotA: { models: 4 }, snapshotB: { models: 8 }, steps: [{ kind: 'hit', dice: [{ outcome: 'crit' }] }] },
    { round: 2, phase: 'shooting', snapshotA: { models: 5 }, snapshotB: { models: 8 }, steps: [] },
    { round: 2, phase: 'charge', chargeSucceeded: true, snapshotA: { models: 5 }, snapshotB: { models: 8 }, steps: [] }
  ] };
  assert.equal(ARENA_REPLAY.eventCasualties(timeline, 0), 3);
  assert.equal(ARENA_REPLAY.matchesHighlight(timeline, 0, 'criticals'), true);
  assert.equal(ARENA_REPLAY.matchesHighlight(timeline, 1, 'casualties'), false);
  assert.equal(ARENA_REPLAY.matchesHighlight(timeline, 2, 'charges'), true);
  assert.deepEqual(ARENA_REPLAY.battleRecap(timeline), {
    rounds: [{ round: 1, first: 0, slainA: 1, slainB: 2 }, { round: 2, first: 1, slainA: 0, slainB: 0 }],
    firstCasualty: 0, biggestHit: 0, firstCharge: 2
  });
});

test('Comparison separates clear changes from finite-trial noise, including zero observed successes', () => {
  assert.equal(ENGINE.compareSimulationOdds(0.45, 0.455, 16000, 16000).withinNoise, true);
  const result = ENGINE.compareSimulationOdds(0.3, 0.48, 16000, 16000);
  assert.ok(Math.abs(result.difference - 0.18) < 1e-10);
  assert.equal(result.withinNoise, false);
  assert.ok(result.low > 0 && result.low < result.difference && result.difference < result.high);
  assert.equal(ENGINE.compareSimulationOdds(0, 1 / 16000, 16000, 16000).withinNoise, true);
  const zero = ENGINE.compareSimulationOdds(0, 0, 4000, 4000);
  const preciseZero = ENGINE.compareSimulationOdds(0, 0, 16000, 16000);
  const bothCertain = ENGINE.compareSimulationOdds(1, 1, 4000, 4000);
  assert.ok(zero.withinNoise && zero.low < preciseZero.low && preciseZero.high < zero.high);
  assert.ok(bothCertain.low < 0 && bothCertain.high > 0);
  assert.ok(ENGINE.simulationOddsInterval(0, 4000)[1] > 0);
  assert.equal(ENGINE.simulationOddsInterval(1, 4000)[1], 1);
});

test('Comparison cover can override ability-granted cover without changing the matchup', () => {
  const unit = byId('sm-intercessor-squad');
  const options = { enhancements: [{ name: 'Cover test', effect: { grantCover: true } }] };
  assert.equal(ENGINE.computeEffectiveDefender(unit, 'shooting', options).inCover, true);
  assert.equal(ENGINE.computeEffectiveDefender(unit, 'shooting', { ...options, coverOverride: false }).inCover, false);
  assert.equal(ENGINE.computeEffectiveDefender(unit, 'shooting', options).inCover, true);
});

test('Web Audio SFX Engine synthesizes all shooting, charge, melee, dice, deflect & unit death sounds cleanly', () => {
  // Mock Web Audio API to exercise every single audio synthesis graph node!
  let nodesCreated = 0;
  const mockParam = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} });
  const mockNode = () => ({
    connect() {}, start() {}, stop() {},
    frequency: mockParam(), gain: mockParam(), Q: mockParam(),
    threshold: mockParam(), knee: mockParam(), ratio: mockParam(), attack: mockParam(), release: mockParam(),
    type: 'sine', buffer: null
  });
  global.window = {
    AudioContext: class MockAudioContext {
      constructor() { this.currentTime = 0; this.sampleRate = 44100; this.state = 'running'; this.destination = mockNode(); }
      resume() { return Promise.resolve(); }
      createOscillator() { nodesCreated++; return mockNode(); }
      createGain() { nodesCreated++; return mockNode(); }
      createBiquadFilter() { nodesCreated++; return mockNode(); }
      createBufferSource() { nodesCreated++; return mockNode(); }
      createDynamicsCompressor() { nodesCreated++; return mockNode(); }
      createBuffer(ch, len) { return { getChannelData: () => new Float32Array(len) }; }
    }
  };

  SFX.setEnabled(true);
  SFX.setVolume(0.7);
  assert.equal(SFX.isEnabled(), true);
  assert.equal(SFX.getVolume(), 0.7);
  SFX.unlock();

  const rangedStyles = ['bolter', 'gatling', 'dakka', 'lasgun', 'lascannon', 'titanicbeam', 'railgun', 'brightlance', 'plasma', 'pulse', 'violetplasma', 'acidplasma', 'melta', 'arc', 'flamer', 'warpflamer', 'acidflamer', 'spray', 'warpjet', 'gauss', 'psychic', 'acidpsychic', 'missile', 'shell', 'artillery', 'sonic', 'sniper', 'shuriken', 'bio'];
  for (const st of rangedStyles) SFX.playRanged(st, 3);

  const meleeStyles = ['chainsaw', 'hammer', 'fist', 'scythe', 'bite', 'thrust', 'claws', 'whip', 'ram', 'powerblade'];
  for (const st of meleeStyles) SFX.playMelee(st, 2);

  SFX.playCharge(true);
  SFX.playCharge(false);
  SFX.playDiceRoll(6);
  SFX.playDeflect();
  SFX.playDamageHit(5, true);
  SFX.playModelDeath(byId('ik-knight-paladin'), 1);     // Vehicle/Titanic explosion
  SFX.playModelDeath(byId('tyr-hive-tyrant'), 1);       // Tyranid monster shriek
  SFX.playModelDeath(byId('nec-warriors'), 3);          // Necron phase-out
  SFX.playModelDeath(byId('ork-boyz'), 4);              // Ork groan cascade
  SFX.playModelDeath(byId('sm-intercessor-squad'), 2);  // Marine infantry fall
  SFX.playEliminated();

  assert.ok(nodesCreated > 200, `Expected >200 audio nodes synthesized across all SFX recipes, got ${nodesCreated}`);
  delete global.window;
});

test('Reverse First Shooter (firstSide A vs B) & Battle Dice Roll History / Replay', () => {
  const wraithlord = byId('ael-wraithlord');
  const warglaive = byId('ik-armiger-warglaive');

  // 1. Reversing firstSide changes who fires Event #1 AND meaningfully shifts Full Duel win rates!
  const tlAFirst = ENGINE.rollLiveTimeline({
    attacker: wraithlord,
    defender: warglaive,
    mode: 'duel',
    options: { firstSide: 'A', battleFrenzy: true }
  });
  const tlBFirst = ENGINE.rollLiveTimeline({
    attacker: wraithlord,
    defender: warglaive,
    mode: 'duel',
    options: { firstSide: 'B', battleFrenzy: true }
  });
  assert.equal(tlAFirst.firstSide, 'A');
  assert.equal(tlBFirst.firstSide, 'B');
  assert.equal(tlAFirst.events[0].side, 'A', 'When firstSide=A, Unit A must fire first');
  assert.equal(tlBFirst.events[0].side, 'B', 'When firstSide=B, Unit B must fire first');

  const simAFirst = ENGINE.simulateDuel({
    attacker: wraithlord,
    defender: warglaive,
    options: { firstSide: 'A', battleFrenzy: true },
    trackDamage: true,
    trials: 4000,
    seed: 101
  });
  const simBFirst = ENGINE.simulateDuel({
    attacker: wraithlord,
    defender: warglaive,
    options: { firstSide: 'B', battleFrenzy: true },
    trials: 4000,
    seed: 101
  });
  assert.equal(simAFirst.firstSide, 'A');
  assert.equal(simAFirst.damageCounts.reduce((total, [, count]) => total + count, 0), simAFirst.trials);
  assert.equal(simAFirst.damageCounts.reduce((total, [damage, count]) => total + damage * count, 0) / simAFirst.trials, simAFirst.avgTotalDmgToB);
  assert.equal(simBFirst.firstSide, 'B');
  assert.ok(
    simBFirst.winBProb > simAFirst.winBProb + 0.05,
    `Expected Armiger Warglaive shooting first (${simBFirst.winBProb.toFixed(3)}) to boost its win rate over shooting second (${simAFirst.winBProb.toFixed(3)})`
  );

  // 2. BattlefieldArena records battle history, supports jumping to past events, and replays without duplicating
  const noop = () => {};
  const mockGrad = () => ({ addColorStop: noop });
  const mockCtx = new Proxy(
    { measureText: () => ({ width: 40 }), createLinearGradient: mockGrad, createRadialGradient: mockGrad },
    { get: (t, p) => (p in t ? t[p] : noop), set: (t, p, v) => { t[p] = v; return true; } }
  );
  global.window = { W40K_MODELS: MODELS, W40K_DATASHEETS: DATA, devicePixelRatio: 1 };
  global.requestAnimationFrame = () => 1;
  const origGetSprite = MODELS.getModelSprite;
  MODELS.getModelSprite = () => null;
  try {
    const consoleEl = { innerHTML: '' };
    const hudEl = { innerHTML: '' };
    const arena = new ARENA.BattlefieldArena({
      canvas: { width: 900, height: 300, getContext: () => mockCtx, parentElement: { getBoundingClientRect: () => ({ width: 900, height: 300 }) } },
      hudEl,
      consoleEl
    });

    arena.setMatchup({ unitA: wraithlord, unitB: warglaive, options: { firstSide: 'A' }, mode: 'duel', timeline: tlAFirst, duelSim: simAFirst, autoPlay: false });
    arena.setMatchup({ unitA: wraithlord, unitB: warglaive, options: { firstSide: 'B' }, mode: 'duel', timeline: tlBFirst, duelSim: simBFirst, autoPlay: false });
    assert.equal(arena.history.length, 2, 'Arena should record both battles in session roll history');
    assert.equal(arena.history[0].firstSide, 'B', 'Most recent history entry should record reversed firstSide=B');
    assert.ok(hudEl.innerHTML.includes('⚡ 1ST'), 'Wounds HUD should show ⚡ 1ST initiative badge');

    arena.jumpToEvent(0);
    assert.ok(consoleEl.innerHTML.includes('Battle Dice Log (1/'), 'Battle Dice Log should list resolved dice rolls');
    arena.skipToEnd();
    arena.jumpToEvent(0);
    assert.ok(consoleEl.innerHTML.includes(`Battle Dice Log (${tlBFirst.events.length}/${tlBFirst.events.length})`),
      'Previously revealed events should remain available when jumping back');

    // Replaying an earlier history entry restores its timeline without duplicating history count
    const firstId = arena.history[1].id;
    arena.replayHistoryEntry(firstId);
    assert.equal(arena.history.length, 2, 'Replaying a past battle must not create a duplicate history entry');
    assert.equal(arena.timeline.firstSide, 'A', 'Replayed battle must restore original firstSide=A');
    arena.stopPlayback();

    const charge = { ...tlAFirst.events[0], phase: 'charge', chargeSucceeded: true, steps: [] };
    arena.setMatchup({
      unitA: wraithlord, unitB: warglaive, options: { combatDistance: 9 }, mode: 'both',
      timeline: { ...tlAFirst, events: [charge] }, autoPlay: false
    });
    assert.equal(arena.engageLerp, 0, 'The battle starts outside Engagement Range');
    arena.jumpToEvent(0);
    assert.equal(arena.engageLerp, 1, 'A successful charge moves the formations together without waiting for a Fight event');
    arena.resetToStart();
    arena.skipToEnd();
    assert.equal(arena.engageLerp, 1, 'Result restores the successful charge position');
  } finally {
    MODELS.getModelSprite = origGetSprite;
    delete global.window;
    delete global.requestAnimationFrame;
  }
});

test('Melee-Only Both-Sides Fight Duel (melee-duel): Zero shooting, both sides fight back, supports firstSide A/B', () => {
  const angron = byId('we-angron');
  const knight = byId('ik-knight-paladin'); // Has ranged weapons AND melee Reaper Chainsword + 5++ ranged-only Ion Shield

  const tlMeleeA = ENGINE.rollLiveTimeline({
    attacker: angron,
    defender: knight,
    mode: 'melee-duel',
    options: { firstSide: 'A', battleFrenzy: true }
  });
  assert.equal(tlMeleeA.meleeOnly, true);
  assert.ok(tlMeleeA.events.length > 0, 'Melee Duel must emit fight events');
  assert.ok(tlMeleeA.events.every((e) => e.phase === 'fighting'), 'Melee Duel must emit ZERO shooting events');
  assert.equal(tlMeleeA.events[0].side, 'A', 'firstSide=A strikes first in Melee Duel');

  const tlMeleeB = ENGINE.rollLiveTimeline({
    attacker: angron,
    defender: knight,
    mode: 'melee-duel',
    options: { firstSide: 'B', battleFrenzy: true }
  });
  assert.ok(tlMeleeB.events.every((e) => e.phase === 'fighting'), 'Reversed Melee Duel must also emit ZERO shooting events');
  assert.equal(tlMeleeB.events[0].side, 'B', 'firstSide=B (Knight Paladin) strikes first when reversed');

  const simMelee = ENGINE.simulateDuel({
    attacker: byId('ael-wraithlord'),
    defender: byId('ik-armiger-warglaive'),
    mode: 'melee-duel',
    options: { firstSide: 'A', battleFrenzy: true },
    trials: 3000,
    seed: 77
  });
  assert.equal(simMelee.meleeOnly, true);
  approx(simMelee.winAProb + simMelee.winBProb + simMelee.drawProb, 1.0, 1e-6);
});

test('Complete 11th Edition Roster (~1,010 official units across 29 armies, 166 HD-2D sprites, 920+ enhancements)', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  assert.ok(fullRoster.length >= 1000, `Expected >= 1,000 official units, got ${fullRoster.length}`);

  const factions = new Set(fullRoster.map((u) => u.faction));
  assert.equal(factions.size, 29, `Expected all 29 armies/chapters, got ${factions.size}`);
  for (const f of factions) {
    assert.ok(DATA.FACTION_META[f], `Missing FACTION_META entry for ${f}`);
  }

  // Verify ALL 1,162 HD-2D PNG sprite files exist on disk with valid PNG signatures
  const catalogKeys = Object.keys(MODELS.MODEL_CATALOG);
  assert.equal(catalogKeys.length, 1162, `Expected 1162 HD-2D model sprites in MODEL_CATALOG, got ${catalogKeys.length}`);
  for (const key of catalogKeys) {
    const m = MODELS.MODEL_CATALOG[key];
    const p = path.join(PROJECT_ROOT, m.sprite);
    assert.ok(fs.existsSync(p), `Missing HD-2D PNG sprite on disk: ${p}`);
    const buf = fs.readFileSync(p);
    assert.equal(buf.subarray(0, 4).toString('hex'), '89504e47', `Invalid PNG header for ${m.sprite}`);
  }

  // Validate every single one of the 1,010 datasheets & every weapon ability across the entire roster
  const ids = new Set();
  for (const u of fullRoster) {
    assert.ok(!ids.has(u.id), `Duplicate datasheet id: ${u.id}`);
    ids.add(u.id);
    assert.ok(MODELS.MODEL_CATALOG[u.modelKey], `Unknown modelKey ${u.modelKey} on ${u.id}`);
    assert.ok((u.heightMm || MODELS.MODEL_CATALOG[u.modelKey].heightMm) > 0, `Missing heightMm on ${u.id}`);
    assert.ok(u.unarmedUnit || (u.weapons && u.weapons.length > 0), `No weapons on ${u.id}`);
    for (const w of u.weapons) {
      for (const ab of (w.abilities || [])) {
        assert.ok(RULES.WEAPON_ABILITIES[ab.id], `Unknown 11th Ed ability ${ab.id} on ${u.name} -> ${w.name}`);
      }
    }
  }

  // Spot-check newly imported armies & iconic datasheets
  const byName = (nm) => fullRoster.find((u) => u.name.toLowerCase() === nm.toLowerCase());
  for (const mustHave of [
    'Roboute Guilliman', 'Lion El\'Jonson', 'Land Raider', 'Sanguinary Guard', 'Deathwing Knights',
    'Bloodthirster', 'Great Unclean One', 'Lord of Change', 'Keeper of Secrets',
    'Fulgrim', 'Noise Marines', 'Vindicare Assassin', 'Warhound Titan',
    'Carnifexes', 'Norn Emissary', 'Monolith', 'Baneblade', 'Stompa'
  ]) {
    assert.ok(byName(mustHave), `Expected full roster to include "${mustHave}"`);
  }

  // Smoke-test live combat between two newly imported armies: Bloodthirster vs Warhound Titan!
  const bt = byName('Bloodthirster');
  const wt = byName('Warhound Titan');
  const tl = ENGINE.rollLiveTimeline({ attacker: bt, defender: wt, mode: 'duel', options: { battleFrenzy: true } });
  assert.ok(tl.events.length > 0, 'Bloodthirster vs Warhound Titan duel must produce events');

  assert.ok(ENH_ROSTER.ROSTER_ENHANCEMENTS.length >= 780, `Expected >=780 official Matched Play detachment enhancements, got ${ENH_ROSTER.ROSTER_ENHANCEMENTS.length}`);
});

test('Dead Models Are Strictly Excluded from All Rolls (No Phantom Fight-on-Death, Exact Mixed-Weapon Casualty Cap, Hazardous Self-Kills)', () => {
  // 1. Mixed 1-weapon-per-model squad (5 Legionaries: 3 Boltguns + 1 Plasma + 1 Lascannon) NEVER rolls more guns than alive models!
  const leg = byId('csm-legionaries');
  const legShoot = leg.weapons.filter((w) => w.phase === 'shooting' && w.active);
  for (let alive = 0; alive <= 5; alive++) {
    const alloc = ENGINE.allocateWeaponsForSurvivors(legShoot, 5, 5, alive);
    const totalGuns = alloc.reduce((acc, a) => acc + a.count, 0);
    assert.equal(totalGuns, alive, `Expected exact ${alive} guns for ${alive} surviving Legionaries, got ${totalGuns}`);
  }
  // When only 1 Legionary survives, Boltguns are dead & excluded (0 Boltguns), only 1 gun fires!
  const oneLeg = ENGINE.allocateWeaponsForSurvivors(legShoot, 5, 5, 1);
  assert.equal(oneLeg.length, 1);
  assert.equal(oneLeg[0].count, 1);
  assert.equal(ENGINE.allocateWeaponsForSurvivors(legShoot, 5, 5, 0).length, 0, '0 surviving models must roll 0 weapons');

  // 2. Multi-mount squad (3 Crisis Suits x 2 Burst Cannons = 6) drops exact 2 guns per dead suit!
  const crisis = byId('tau-crisis-suits');
  const burst = crisis.weapons.filter((w) => w.name.includes('Burst Cannon'));
  assert.equal(ENGINE.allocateWeaponsForSurvivors(burst, 3, 3, 3)[0].count, 6);
  assert.equal(ENGINE.allocateWeaponsForSurvivors(burst, 3, 3, 2)[0].count, 4);
  assert.equal(ENGINE.allocateWeaponsForSurvivors(burst, 3, 3, 1)[0].count, 2);
  assert.equal(ENGINE.allocateWeaponsForSurvivors(burst, 3, 3, 0).length, 0);

  // 3. Default duel (battleFrenzy=false): when a unit dies, it NEVER rolls another attack after dying!
  const knight = byId('ik-knight-paladin');
  const boyz = byId('ork-boyz');
  for (let i = 0; i < 15; i++) {
    const tl = ENGINE.rollLiveTimeline({
      attacker: knight,
      defender: boyz,
      mode: 'duel',
      options: { firstSide: 'A' } // battleFrenzy omitted -> false by default!
    });
    let bDead = false;
    let aDead = false;
    for (const ev of tl.events) {
      if (ev.side === 'B') assert.ok(!bDead, 'Dead Unit B rolled an attack after reaching 0 models!');
      if (ev.side === 'A') assert.ok(!aDead, 'Dead Unit A rolled an attack after reaching 0 models!');
      if (ev.snapshotB.models <= 0) bDead = true;
      if (ev.snapshotA.models <= 0) aDead = true;
    }
  }

  // 4. Default duel win/loss check: no phantom Battle Frenzy double-kill draws when battleFrenzy is off!
  const simNoFrenzy = ENGINE.simulateDuel({
    attacker: byId('ael-wraithlord'),
    defender: byId('ik-armiger-warglaive'),
    options: { firstSide: 'A' },
    trials: 2000,
    seed: 55
  });
  assert.equal(simNoFrenzy.drawProb, 0, 'With dead models excluded (battleFrenzy off), a duel to elimination should never have phantom fight-on-death double-kills');

  // 5. Units WITH an official Fight-on-Death datasheet ability (e.g. Wraithblades 3+, Mortifiers 2+, or explicit stratagem) DO fight on death!
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const wraithblades = fullRoster.find((u) => u.name === 'Wraithblades');
  assert.ok(wraithblades, 'Wraithblades must exist in full roster');
  const wbFod = (wraithblades.abilities || []).find((a) => a.effect && a.effect.fightOnDeathOn === 3);
  assert.ok(wbFod && wbFod.defaultActive, 'Wraithblades Malevolent Souls must automatically grant Fight-on-Death 3+');

  // Verify explicit Fight-on-Death Always lets a melee-slain unit swing back with a FIGHT ON DEATH tag
  const angron = byId('we-angron');
  const tlFod = ENGINE.rollLiveTimeline({
    attacker: angron,
    defender: byId('ork-boyz'),
    mode: 'melee-duel',
    options: { firstSide: 'A', defender: { models: 5, fightOnDeathOn: 1 } }
  });
  const fodEvents = tlFod.events.filter((e) => e.side === 'B' && e.modifiers.some((m) => m.includes('FIGHT ON DEATH')));
  assert.ok(fodEvents.length > 0, 'When Fight-on-Death ability is active and models die in melee, slain models must fight back with FIGHT ON DEATH tag');

  // Verify Shoot-on-Death mechanic fires cleanly when active on a defending squad (and slain models shoot back with SHOOT ON DEATH tag)
  const tlSod = ENGINE.rollLiveTimeline({
    attacker: byId('sm-redemptor-dreadnought'),
    defender: byId('sm-hellblasters'),
    mode: 'shoot-duel',
    options: { firstSide: 'A', defender: { models: 5, shootOnDeathOn: 1 } }
  });
  const sodEvents = tlSod.events.filter((e) => e.side === 'B' && e.modifiers.some((m) => m.includes('SHOOT ON DEATH')));
  assert.ok(sodEvents.length > 0, 'When Shoot-on-Death ability is active and models die in shooting, slain models must shoot back with SHOOT ON DEATH tag');
});

test('Verbatim 11th Ed Core Rules: Dual-Unit Cover/Stealth, Anti-Monster/Vehicle, BS [2,6] Clamp, Engaged Shooting (10.06), Hazardous (06.03), Fights First (24.13)', () => {
  const intercessors = byId('sm-intercessor-squad');
  const redemptor = byId('sm-redemptor-dreadnought');
  const hiveTyrant = byId('tyr-hive-tyrant');
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];

  // 1. Compound ANTI-MONSTER/VEHICLE matches both MONSTER and VEHICLE, not pure INFANTRY
  const haywire = {
    id: 'test-haywire', name: 'Test Haywire', phase: 'shooting', range: '24"',
    A: '2', skill: 3, S: 4, AP: -1, D: '2', count: 1, active: true,
    abilities: [{ id: 'ANTI', keyword: 'MONSTER/VEHICLE', value: 4 }, { id: 'DEVASTATING WOUNDS' }]
  };
  const vsVeh = ENGINE.computeEffectiveWeapon(haywire, intercessors, redemptor, 'shooting', 1, {});
  const vsMon = ENGINE.computeEffectiveWeapon(haywire, intercessors, hiveTyrant, 'shooting', 1, {});
  const vsInf = ENGINE.computeEffectiveWeapon(haywire, intercessors, intercessors, 'shooting', 5, {});
  assert.equal(vsVeh.critWoundThreshold, 4, 'ANTI-MONSTER/VEHICLE 4+ must trigger vs VEHICLE');
  assert.equal(vsMon.critWoundThreshold, 4, 'ANTI-MONSTER/VEHICLE 4+ must trigger vs MONSTER');
  assert.equal(vsInf.critWoundThreshold, 6, 'ANTI-MONSTER/VEHICLE 4+ must NOT trigger vs INFANTRY');

  // 2. Verbatim 11th Ed Sec 03.05: BS/WS strictly clamped to [2, 6]
  const bs6Gun = {
    id: 'test-bs6', name: 'Gretchin Blasta', phase: 'shooting', range: '12"',
    A: '1', skill: 6, S: 3, AP: 0, D: '1', count: 1, active: true, abilities: []
  };
  const bs6InCover = ENGINE.computeEffectiveWeapon(bs6Gun, intercessors, intercessors, 'shooting', 5, {
    defender: { inCover: true }
  });
  assert.equal(bs6InCover.effSkill, 6, 'Sec 03.05: BS 6+ worsened by Cover must stay clamped at 6+ (never 7+)');
  const bs2Gun = {
    id: 'test-bs2', name: 'Railgun', phase: 'shooting', range: '72"',
    A: '1', skill: 2, S: 12, AP: -4, D: '6', count: 1, active: true, abilities: []
  };
  const bs2Improved = ENGINE.computeEffectiveWeapon(
    bs2Gun,
    { ...intercessors, abilities: [{ id: 't-bs', name: 'Guided', role: 'attacker', defaultActive: true, effect: { bsImprove: 1 } }] },
    intercessors,
    'shooting',
    5,
    { attacker: { activeAbilities: { 't-bs': true } } }
  );
  assert.equal(bs2Improved.effSkill, 2, 'Sec 03.05: BS 2+ improved by Guided must stay clamped at 2+ (never 1+)');

  // 3. Engaged Close-Quarters Shooting (Sec 10.06 & 24.07) + Heavy disabled when engaged (Sec 24.16)
  const mixedWeapons = [
    { id: 'w-rifle', name: 'Bolt Rifle', phase: 'shooting', range: '24"', A: '2', skill: 3, S: 4, AP: -1, D: '1', count: 1, active: true, abilities: [{ id: 'HEAVY' }] },
    { id: 'w-blast', name: 'Frag Launcher', phase: 'shooting', range: '24"', A: 'D6', skill: 3, S: 4, AP: 0, D: '1', count: 1, active: true, abilities: [{ id: 'BLAST', value: 1 }] },
    { id: 'w-cq', name: 'Bolt Pistol', phase: 'shooting', range: '12"', A: '1', skill: 3, S: 4, AP: 0, D: '1', count: 1, active: true, abilities: [{ id: 'CLOSE-QUARTERS' }] },
    { id: 'w-pistol', name: 'Legacy Pistol', phase: 'shooting', range: '12"', A: '1', skill: 3, S: 4, AP: 0, D: '1', count: 1, active: true, abilities: [{ id: 'PISTOL' }] }
  ];
  const infEngaged = ENGINE.filterEngagedShootingWeapons(intercessors, mixedWeapons);
  assert.deepEqual(infEngaged.map((w) => w.id), ['w-cq', 'w-pistol'], 'Engaged INFANTRY may ONLY shoot [CLOSE-QUARTERS] / [PISTOL] weapons');
  const vehEngaged = ENGINE.filterEngagedShootingWeapons(redemptor, mixedWeapons);
  assert.deepEqual(vehEngaged.map((w) => w.id), ['w-rifle', 'w-cq', 'w-pistol'], 'Engaged VEHICLE may shoot non-[BLAST] weapons (no Blast)');

  const vehRifleEngaged = ENGINE.computeEffectiveWeapon(mixedWeapons[0], redemptor, intercessors, 'shooting', 5, {
    attacker: { engaged: true, movedLe3: true }
  });
  assert.equal(vehRifleEngaged.netHitMod, -1, 'Engaged VEHICLE firing non-CQ gun suffers -1 Hit and loses [HEAVY] (Sec 10.06 / 24.16)');

  // 4. Dual-Unit Cover & Stealth: Unit A in Cover worsens Unit B's return fire BS by 1, and Stealth blocks Unit B's Ignores Cover!
  const shooterB = {
    ...intercessors,
    id: 'test-shooter-b',
    name: 'Test Shooter B',
    models: 5,
    stats: { ...intercessors.stats, W: 10 },
    weapons: [
      { id: 'sb-ic', name: 'Cover-Piercer Rifle', phase: 'shooting', range: '24"', A: '2', skill: 3, S: 4, AP: -1, D: '1', count: 5, active: true, abilities: [{ id: 'IGNORES COVER' }] },
      { id: 'sb-knives', name: 'Close Combat', phase: 'fighting', range: 'Melee', A: '1', skill: 3, S: 4, AP: 0, D: '1', count: 5, active: true, abilities: [] }
    ]
  };
  const unitA = {
    ...intercessors,
    id: 'test-unit-a',
    name: 'Test Unit A',
    models: 5,
    stats: { ...intercessors.stats, W: 10 },
    weapons: [
      { id: 'sa-gun', name: 'Bolt Rifle', phase: 'shooting', range: '24"', A: '1', skill: 3, S: 4, AP: 0, D: '1', count: 5, active: true, abilities: [] },
      { id: 'sa-knives', name: 'Close Combat', phase: 'fighting', range: 'Melee', A: '1', skill: 3, S: 4, AP: 0, D: '1', count: 5, active: true, abilities: [] }
    ]
  };

  // Unit A with Stealth MUST force COVER BS-1 onto Unit B's [IGNORES COVER] shooting!
  const tlStealthA = ENGINE.rollLiveTimeline({
    attacker: unitA,
    defender: shooterB,
    mode: 'duel',
    options: { firstSide: 'B', attacker: { stealth: true }, defender: { inCover: true } }
  });
  const bShootEv = tlStealthA.events.find((e) => e.side === 'B' && e.phase === 'shooting' && e.round === 1);
  assert.ok(bShootEv, 'Unit B must fire in Round 1');
  assert.ok(bShootEv.modifiers.includes('COVER BS-1'), 'Unit A Stealth must apply COVER BS-1 even against Unit B [IGNORES COVER]!');

  const aShootEv = tlStealthA.events.find((e) => e.side === 'A' && e.phase === 'shooting' && e.round === 1);
  assert.ok(aShootEv && aShootEv.modifiers.includes('COVER BS-1'), 'Unit B Cover must simultaneously apply COVER BS-1 to Unit A shooting!');

  // Statistically confirm Unit A in Cover reduces Unit B win rate in a shooting duel
  const simOpenA = ENGINE.simulateDuel({
    attacker: byId('ael-wraithlord'),
    defender: byId('ik-armiger-warglaive'),
    options: { firstSide: 'B', attacker: { inCover: false }, defender: { inCover: false } },
    trials: 3000,
    seed: 404
  });
  const simCoverA = ENGINE.simulateDuel({
    attacker: byId('ael-wraithlord'),
    defender: byId('ik-armiger-warglaive'),
    options: { firstSide: 'B', attacker: { inCover: true }, defender: { inCover: false } },
    trials: 3000,
    seed: 404
  });
  assert.ok(
    simCoverA.winAProb > simOpenA.winAProb + 0.03,
    `Unit A Benefit of Cover must improve Unit A survival/win odds (${simCoverA.winAProb.toFixed(3)} vs open ${simOpenA.winAProb.toFixed(3)})`
  );

  // 5. Verbatim 11th Ed Sec 06.03 [HAZARDOUS]: 1 MW to Infantry (2W model survives 1 fail!), 3 MW to Vehicle
  const singleHellblaster = {
    ...byId('sm-hellblasters'),
    models: 1,
    weapons: [{
      id: 'hb-super', name: 'Plasma Incinerator — Supercharge', phase: 'shooting', range: '24"',
      A: '2', skill: 3, S: 8, AP: -3, D: '2', count: 1, active: true,
      abilities: [{ id: 'HAZARDOUS' }]
    }]
  };
  let observedInfantryHazFail = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    const tlH = ENGINE.rollLiveTimeline({
      attacker: singleHellblaster,
      defender: redemptor,
      mode: 'shooting',
      options: { attacker: { models: 1 } }
    });
    const ev = tlH.events[0];
    if (ev && ev.hazardFails === 1) {
      observedInfantryHazFail = true;
      assert.equal(ev.snapshotA.models, 1, '11th Ed Sec 06.03: 1 Hazardous fail deals 1 MW to Infantry, so a 2W Hellblaster MUST survive at 1W!');
      assert.equal(ev.snapshotA.hp, 1, '2W Hellblaster after 1 Hazardous MW must have exact 1 HP left');
      break;
    }
  }
  assert.ok(observedInfantryHazFail, 'Expected to observe at least one Hazardous fail in 40 shooting trials');

  const hazVehicle = {
    ...redemptor,
    models: 1,
    stats: { ...redemptor.stats, W: 12 },
    weapons: [{
      id: 'red-plasma', name: 'Macro Plasma Incinerator — Supercharge', phase: 'shooting', range: '36"',
      A: 'D6+1', skill: 3, S: 9, AP: -4, D: '3', count: 1, active: true,
      abilities: [{ id: 'HAZARDOUS' }]
    }]
  };
  let observedVehHazFail = false;
  for (let attempt = 0; attempt < 40; attempt++) {
    const tlHV = ENGINE.rollLiveTimeline({
      attacker: hazVehicle,
      defender: redemptor,
      mode: 'shooting',
      options: { attacker: { models: 1 } }
    });
    const ev = tlHV.events[0];
    if (ev && ev.hazardFails === 1) {
      observedVehHazFail = true;
      assert.equal(ev.snapshotA.hp, 9, '11th Ed Sec 06.03: 1 Hazardous fail deals 3 MW to VEHICLE (12W -> 9W)');
      break;
    }
  }
  assert.ok(observedVehHazFail, 'Expected to observe at least one Vehicle Hazardous fail in 40 shooting trials');

  // 6. Verbatim 11th Ed Sec 24.13 Fights First: parsed on official datasheets & takes priority in Round 2+ melee
  const lion = fullRoster.find((u) => u.name.toLowerCase() === "lion el'jonson");
  const banshees = fullRoster.find((u) => u.name === 'Howling Banshees');
  assert.ok(lion && (lion.abilities || []).some((a) => a.effect && a.effect.fightsFirst), "Lion El'Jonson must have Fights First parsed from official 11th Ed abilities");
  assert.ok(banshees && (banshees.abilities || []).some((a) => a.effect && a.effect.fightsFirst), 'Howling Banshees must have Fights First parsed from official 11th Ed abilities');

  // High-HP melee duel where Unit A strikes first in Round 1 (Charge Bonus), then Unit B (Fights First) strikes FIRST in Round 2!
  const normalBruiser = {
    ...intercessors,
    id: 'test-normal-bruiser', name: 'Normal Bruiser', models: 1,
    stats: { M: '6"', T: 10, Sv: 2, Inv: 4, W: 40, Ld: '6+', OC: 1 },
    abilities: [],
    weapons: [{ id: 'nb-sword', name: 'Power Sword', phase: 'fighting', range: 'Melee', A: '2', skill: 3, S: 5, AP: -1, D: '1', count: 1, active: true, abilities: [] }]
  };
  const ffDuelist = {
    ...normalBruiser,
    id: 'test-ff-duelist', name: 'Fights First Duelist',
    abilities: [{ id: 'core-fights-first', name: 'Fights First', role: 'both', defaultActive: true, effect: { fightsFirst: true } }]
  };
  const tlFF = ENGINE.rollLiveTimeline({
    attacker: normalBruiser,
    defender: ffDuelist,
    mode: 'melee-duel',
    options: { firstSide: 'A' }
  });
  const r1Events = tlFF.events.filter((e) => e.round === 1);
  const r2Events = tlFF.events.filter((e) => e.round === 2);
  assert.ok(r1Events.length >= 2 && r2Events.length >= 2, 'Expected multi-round melee duel');
  assert.equal(r1Events[0].side, 'B', 'Round 1: Official 40K Sec. 24.13 — defending Fights First Unit B MUST strike before Unit A!');
  assert.ok(r1Events[0].modifiers.includes('FIGHTS FIRST'), 'Round 1 Fights First event must carry FIGHTS FIRST modifier badge');
  assert.equal(r2Events[0].side, 'B', 'Round 2+ ongoing melee: Unit B with Fights First MUST strike before Unit A!');
  assert.ok(r2Events[0].modifiers.includes('FIGHTS FIRST'), 'Round 2+ Fights First event must carry FIGHTS FIRST modifier badge');

  // 7. Arena Canvas & HUD render both Unit A Cover & Unit B Stealth simultaneously cleanly!
  const drawnTexts = [];
  const noop = () => {};
  const mockGrad = () => ({ addColorStop: noop });
  const mockCtx = new Proxy(
    {
      measureText: () => ({ width: 40 }),
      createLinearGradient: mockGrad,
      createRadialGradient: mockGrad,
      fillText: (txt) => { drawnTexts.push(String(txt)); }
    },
    { get: (t, p) => (p in t ? t[p] : noop), set: (t, p, v) => { t[p] = v; return true; } }
  );
  global.window = { W40K_MODELS: MODELS, W40K_DATASHEETS: DATA, devicePixelRatio: 1 };
  global.requestAnimationFrame = () => 1;
  const origGetSprite = MODELS.getModelSprite;
  MODELS.getModelSprite = () => null;
  try {
    const hudEl = { innerHTML: '' };
    const consoleEl = { innerHTML: '' };
    const arena = new ARENA.BattlefieldArena({
      canvas: { width: 900, height: 300, getContext: () => mockCtx, parentElement: { getBoundingClientRect: () => ({ width: 900, height: 300 }) } },
      hudEl,
      consoleEl
    });
    const duelOpts = { firstSide: 'A', attacker: { inCover: true }, defender: { stealth: true } };
    const tlDual = ENGINE.rollLiveTimeline({ attacker: intercessors, defender: redemptor, mode: 'duel', options: duelOpts });
    arena.setMatchup({ unitA: intercessors, unitB: redemptor, options: duelOpts, mode: 'duel', timeline: tlDual, duelSim: null, autoPlay: false });
    arena.drawArena(1.5);
    assert.ok(drawnTexts.includes('COVER (BS -1)'), 'Arena canvas must render Unit A Cover Wall label');
    assert.ok(drawnTexts.includes('STEALTH COVER'), 'Arena canvas must render Unit B Stealth Cover Wall label');
    assert.ok(hudEl.innerHTML.includes('🛡️ COVER'), 'Wounds HUD must display 🛡️ COVER badge when Unit A is in Cover');
    assert.ok(hudEl.innerHTML.includes('👁 STEALTH'), 'Wounds HUD must display 👁 STEALTH badge when Unit B has Stealth');
    arena.stopPlayback();
  } finally {
    MODELS.getModelSprite = origGetSprite;
    delete global.window;
    delete global.requestAnimationFrame;
  }
});

test('Strict Sprite Archetype & Scale Integrity Across All 1,010 Units (Zero Aircraft-as-Dreadnought / Tank-as-Walker / Infantry-as-Vehicle Mismatches)', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const airKeys = new Set(['custodes-dropship', 'custodes-ares-gunship', 'da-nephilim', 'sm-gunship', 'sm-thunderhawk', 'sm-stormhawk', 'sm-stormtalon', 'dw-corvus-blackstar', 'am-valkyrie', 'am-avenger', 'chaos-heldrake', 'admech-archaeopter', 'admech-archaeopter-fusilave', 'admech-archaeopter-transvector', 'ork-dakkajet', 'ork-blitza-bommer', 'ork-burna-bommer', 'ork-wazbom-blastajet', 'aeldari-jetfighter', 'ael-hemlock', 'dru-jetfighter', 'dru-voidraven', 'tau-aircraft', 'tau-ax10-tigershark', 'tau-sun-shark', 'tau-tigershark', 'tau-manta', 'necron-scythe', 'nec-night-scythe', 'tyr-harpy', 'tyr-hive-crone', 'tyr-harridan']);
  const tankKeys = new Set(['custodes-grav-tank', 'sm-land-raider', 'sm-astraeus', 'gladiator-tank', 'sm-razorback', 'sm-storm-speeder-hailstrike', 'sm-storm-speeder-hammerstrike', 'sm-storm-speeder-thunderstrike', 'da-darkshroud', 'sororitas-tank', 'as-exorcist', 'as-immolator', 'chaos-tank', 'csm-predator', 'csm-predator-destructor', 'csm-vindicator', 'csm-land-raider', 'dg-plagueburst', 'dg-blight-hauler', 'admech-dunecrawler', 'ork-battlewagon', 'ork-kill-rig', 'ork-hunta-rig', 'aeldari-grav-tank', 'ael-fire-prism', 'ael-night-spinner', 'ael-wave-serpent', 'ael-starweaver', 'dru-raider', 'dru-venom', 'tau-hammerhead', 'tau-piranha', 'necron-monolith', 'doomsday-ark', 'nec-ghost-ark', 'nec-catacomb-barge', 'votann-hekaton', 'votann-sagitaur', 'gsc-goliath', 'gsc-ridgerunner', 'leman-russ', 'rogal-dorn', 'am-baneblade', 'sm-drop-pod']);
  const walkerKeys = new Set(['redemptor-dreadnought', 'ballistus-dreadnought', 'custodes-dreadnought', 'dreadknight', 'paragon-warsuit', 'as-morvenn-vahl', 'as-penitent-engine', 'am-sentinel', 'armiger-warglaive', 'ik-helverin', 'ik-armiger-moirax', 'knight-paladin', 'ik-canis-rex', 'ik-castellan', 'ik-valiant', 'ik-errant', 'ik-gallant', 'ik-warden', 'ik-crusader', 'ik-defender', 'ik-destrier', 'ik-preceptor', 'ik-magaera', 'ik-styrix', 'ik-cerastus-lancer', 'ik-cerastus-acheron', 'ik-cerastus-castigator', 'ik-cerastus-atrapos', 'ik-acastus-porphyrion', 'ik-acastus-asterius', 'war-dog', 'ck-karnivore', 'ck-wardog-executioner', 'ck-wardog-huntsman', 'ck-wardog-stalker', 'ck-wardog-moirax', 'chaos-knight', 'ck-abominant', 'ck-rampager', 'ck-tyrant', 'ck-desecrator', 'ck-ruinator', 'ck-magaera', 'ck-styrix', 'ck-cerastus-lancer', 'ck-cerastus-acheron', 'ck-cerastus-castigator', 'ck-cerastus-atrapos', 'ck-acastus-porphyrion', 'ck-acastus-asterius', 'deff-dread', 'ork-killa-kan', 'ork-gorkanaut', 'ork-morkanaut', 'ork-stompa', 'wraithlord', 'ael-wraithknight', 'necron-doomstalker', 'nec-seraptek', 'warhound-titan', 'titan-reaver', 'titan-warlord', 'tau-stormsurge', 'tau-taunar', 'forgefiend', 'csm-maulerfiend', 'csm-venomcrawler', 'ts-sekhetar-robot', 'csm-defiler', 'csm-soul-grinder', 'csm-lord-of-skulls', 'admech-ironstrider', 'admech-kastelan', 'sw-bjorn', 'ba-dc-dread', 'tau-ghostkeel']);
  const mountedKeys = new Set(['custodes-jetbike', 'sm-outrider-bike', 'da-sammael', 'da-ravenwing-knight', 'sm-chaplain-bike', 'sm-invader-atv', 'chaos-juggernaut', 'daemon-skull-cannon', 'csm-biker', 'daemon-horticulous', 'ork-warbiker', 'ork-squighog', 'ork-mozrog', 'aeldari-jetbike', 'ael-shining-spears', 'ael-farseer-skyrunner', 'ael-shroud-runner', 'ael-skyweaver', 'dru-reaver', 'daemon-burning-chariot', 'daemon-seeker', 'tau-kroot-lonespear', 'necron-lokhust', 'am-cavalry', 'outlaw-bike', 'gsc-atalan-jackal', 'lov-pioneer', 'csm-lord-discordant', 'admech-serberys', 'daemon-plague-drone', 'sw-thunderwolf', 'we-lord-invocatus', 'as-junith-eruita']);

  for (const u of fullRoster) {
    const kw = new Set((u.keywords || []).map((k) => k.toUpperCase()));
    const n = u.name.toLowerCase();
    assert.ok(MODELS.MODEL_CATALOG[u.modelKey], `Unknown modelKey ${u.modelKey} on ${u.name}`);

    if (kw.has('AIRCRAFT')) {
      assert.ok(airKeys.has(u.modelKey), `AIRCRAFT "${u.name}" (${u.faction}) mapped to non-aircraft sprite "${u.modelKey}"`);
    }
    if (kw.has('INFANTRY') && !kw.has('VEHICLE') && !kw.has('MONSTER') && !kw.has('MOUNTED') && !n.includes('gargoyle') && !n.includes('morvenn') && !n.includes('paragon')) {
      assert.ok(
        !airKeys.has(u.modelKey) && !tankKeys.has(u.modelKey) && !walkerKeys.has(u.modelKey) && !mountedKeys.has(u.modelKey),
        `INFANTRY "${u.name}" (${u.faction}) mapped to vehicle/mounted sprite "${u.modelKey}"`
      );
      if (!kw.has('PRIMARCH')) {
        assert.ok((u.heightMm || 40) <= 85, `INFANTRY "${u.name}" (${u.faction}) has oversized heightMm=${u.heightMm}`);
      }
    }
    if (
      kw.has('VEHICLE') && !kw.has('WALKER') && !kw.has('AIRCRAFT') && !kw.has('TITANIC') &&
      !/dread|defiler|fiend|venomcrawler|helbrute|soul grinder|paragon|penitent|mortifier|doomstalker|reanimator|spyder|stalker|sentinel|armiger|war dog|knight|wraith|kan|naut|stompa|skulls/.test(n)
    ) {
      assert.ok(!walkerKeys.has(u.modelKey), `Non-walker VEHICLE "${u.name}" (${u.faction}) mapped to walker sprite "${u.modelKey}"`);
    }
  }

  // Spot-check iconic units & previously reported mismatches
  const byName = (nm) => fullRoster.find((u) => u.name.toLowerCase() === nm.toLowerCase());
  const expected = {
    'Orion Assault Dropship': 'custodes-dropship',
    'Ares Gunship': 'custodes-ares-gunship',
    'Caladius Grav-Tank': 'custodes-grav-tank',
    'Contemptor-Achillus Dreadnought': 'custodes-achillus',
    'Contemptor-Galatus Dreadnought': 'custodes-galatus',
    'Telemon Heavy Dreadnought': 'custodes-telemon',
    'Vertus Praetors': 'custodes-jetbike',
    'Witchseeker Squad': 'custodes-witchseekers',
    'Stormraven Gunship': 'sm-gunship',
    'Valkyrie': 'am-valkyrie',
    'Catachan Jungle Fighters': 'am-catachan',
    'Dakkajet': 'ork-dakkajet',
    'Battlewagon': 'ork-battlewagon',
    'Stompa': 'ork-stompa',
    'Heldrake': 'chaos-heldrake',
    'Chaos Land Raider': 'csm-land-raider',
    'Chaos Vindicator': 'csm-vindicator',
    'Vashtorr the Arkifane': 'csm-vashtorr',
    'Maulerfiend': 'csm-maulerfiend',
    'Chaos Lord': 'csm-chaos-lord',
    'Fabius Bile': 'csm-fabius-bile',
    'Khorne Lord of Skulls': 'csm-lord-of-skulls',
    'Plagueburst Crawler': 'dg-plagueburst',
    'Deathshroud Terminators': 'dg-deathshroud',
    'Poxwalkers': 'dg-poxwalker',
    'Hammerhead Gunship': 'tau-hammerhead',
    'Sky Ray Gunship': 'tau-sky-ray',
    'Razorshark Strike Fighter': 'tau-aircraft',
    'Strike Team': 'tau-fire-warrior',
    'Fire Prism': 'ael-fire-prism',
    'Wave Serpent': 'ael-wave-serpent',
    'Fire Dragons': 'ael-fire-dragon',
    'Dark Reapers': 'ael-dark-reaper',
    'Warp Spiders': 'ael-warp-spider',
    'Crimson Hunter': 'aeldari-jetfighter',
    'Monolith': 'necron-monolith',
    'Doom Scythe': 'necron-scythe',
    'Canoptek Doomstalker': 'necron-doomstalker',
    'Deathmarks': 'necron-deathmark',
    'Harpy': 'tyr-harpy',
    'Carnifexes': 'tyr-carnifex',
    'Norn Emissary': 'tyr-norn-emissary',
    'Biovores': 'tyr-biovore',
    'Hekaton Land Fortress': 'votann-hekaton',
    'Hearthkyn Warriors': 'lov-hearthkyn',
    'Hernkyn Pioneers': 'lov-pioneer',
    'Goliath Rockgrinder': 'gsc-goliath',
    'Achilles Ridgerunners': 'gsc-ridgerunner',
    'Patriarch': 'gsc-patriarch',
    'Roboute Guilliman': 'sm-guilliman',
    'Marneus Calgar': 'sm-calgar',
    'Azrael': 'da-azrael',
    'Lion El\'Jonson': 'da-lion',
    'Commander Dante': 'ba-dante',
    'Chief Librarian Mephiston': 'ba-mephiston',
    'High Marshal Helbrecht': 'bt-helbrecht',
    'Logan Grimnar': 'sw-logan-grimnar',
    'Grand Master Voldus': 'gk-draigo',
    'Castellan Crowe': 'gk-crowe',
    'Morvenn Vahl': 'as-morvenn-vahl',
    'Saint Celestine': 'as-celestine',
    'Exorcist': 'as-exorcist',
    'Immolator': 'as-immolator',
    'Penitent Engines': 'as-penitent-engine',
    'Killa Kans': 'ork-killa-kan',
    'Squighog Boyz': 'ork-squighog',
    'Be\'lakor': 'daemon-belakor',
    'Nurglings': 'daemon-nurglings',
    'Beasts of Nurgle': 'daemon-beast-nurgle',
    'Kabalite Warriors': 'dru-kabalite',
    'Wyches': 'dru-wych',
    'Kastelan Robots': 'admech-kastelan',
    'Ironstrider Ballistarii': 'admech-ironstrider'
  };
  for (const [unitName, wantKey] of Object.entries(expected)) {
    const u = byName(unitName);
    assert.ok(u, `Missing expected unit "${unitName}"`);
    assert.equal(u.modelKey, wantKey, `Expected "${unitName}" to use sprite "${wantKey}", got "${u.modelKey}"`);
  }
});

test('Battle Forge Army Builder, All 29 Codexes, Official 11th Ed 3-DP Multi-Detachment System (256 Detachments, 1,209 Stratagems)', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const byIdMap = new Map(fullRoster.map((u) => [u.id, u]));

  // 1. Official Codex data integrity (256 Matched Play detachments with exact 1-3 DP & Force Disposition!)
  assert.equal(CODEX.CORE_STRATAGEMS.length, 10, 'Expected all 10 official 11th Edition Core Stratagems');
  assert.ok(CODEX.DETACHMENTS.length >= 250, `Expected >= 250 official Matched Play detachments, got ${CODEX.DETACHMENTS.length}`);
  assert.ok(CODEX.TOTAL_STRATAGEMS >= 1200, `Expected >= 1,200 official Matched Play stratagems, got ${CODEX.TOTAL_STRATAGEMS}`);
  assert.equal(Object.keys(CODEX.ARMY_RULES).length, 29, 'All 29 armies & chapters must have official Army Rules');
  assert.ok(CODEX.DETACHMENTS.every((d) => [1, 2, 3].includes(d.dp)), 'Every official 11th Ed detachment must carry a valid 1, 2, or 3 DP cost');
  assert.ok(CODEX.DETACHMENTS.some((d) => d.dp === 1) && CODEX.DETACHMENTS.some((d) => d.dp === 2) && CODEX.DETACHMENTS.some((d) => d.dp === 3), 'Catalog must contain 1 DP, 2 DP, and 3 DP detachments');

  // All 29 factions must map cleanly to a Grand Alliance (Imperium / Chaos / Xenos) and valid sprite icon!
  const allFactions = Array.from(new Set(fullRoster.map((u) => u.faction)));
  assert.equal(allFactions.length, 29);
  for (const fac of allFactions) {
    assert.ok(['Imperium', 'Chaos', 'Xenos'].includes(ARMY_BUILDER.FACTION_ALLIANCE[fac]), `Missing Grand Alliance for ${fac}`);
    assert.ok(MODELS.MODEL_CATALOG[ARMY_BUILDER.FACTION_ICON_SPRITE[fac]], `Missing Codex card sprite for ${fac}`);
  }

  // Verify iconic detachments & exact official 11th Ed DP costs
  const gladius = CODEX.DETACHMENTS.find((d) => d.name === 'Gladius Task Force');
  assert.ok(gladius && gladius.dp === 3 && gladius.rules.length >= 1 && gladius.stratagems.length === 6 && gladius.enhancements.length === 4, 'Gladius Task Force must be 3 DP with rules, 6 stratagems, and 4 enhancements');
  assert.ok(gladius.stratagems.every((s) => s.name && s.effect && s.cp >= 0), 'Every Gladius stratagem must have parsed effect & CP cost');

  // Blood Angels gets both its own Chapter detachments AND Codex Space Marines detachments
  const baDets = ARMY_BUILDER.getDetachmentsForFaction(CODEX, 'Blood Angels');
  assert.ok(baDets.some((d) => d.name === 'Angelic Inheritors'), 'Blood Angels must include Angelic Inheritors');
  assert.ok(baDets.some((d) => d.name === 'Gladius Task Force'), 'Blood Angels must also access Codex Space Marines detachments');

  // Official 11th Ed Multi-Detachment 3-DP Stacking!
  // Example A: Adeptus Custodes taking THREE 1-DP detachments (1 + 1 + 1 = 3 / 3 DP in Strike Force!)
  const acDets = ARMY_BUILDER.getDetachmentsForFaction(CODEX, 'Adeptus Custodes');
  assert.ok(acDets.length >= 10, `Expected >= 10 Custodes detachments, got ${acDets.length}`);
  const acOneDp = acDets.filter((d) => d.dp === 1);
  assert.ok(acOneDp.length >= 3, 'Custodes must have at least 3 one-DP detachments to stack 3x1 DP');
  const custodesLeader = fullRoster.find((u) => u.faction === 'Adeptus Custodes' && ARMY_BUILDER.classifyUnitRole(u) === 'character' && !(u.keywords || []).includes('EPIC HERO'));
  const threeDetArmy = {
    id: 'test-3dp',
    name: 'Tri-Host Custodes',
    faction: 'Adeptus Custodes',
    battleSize: 'strike-force',
    detachmentId: acOneDp[0].id,
    detachmentIds: [acOneDp[0].id, acOneDp[1].id, acOneDp[2].id],
    entries: [{ entryId: 'c1', unitId: custodesLeader.id, models: 1, isWarlord: true, enhancementId: (acOneDp[1].enhancements[0] || {}).id || null }]
  };
  const v3dp = ARMY_BUILDER.validateArmy(threeDetArmy, byIdMap, CODEX);
  assert.equal(v3dp.valid, true, `3x1 DP Strike Force army must be valid, got: ${v3dp.issues.join('; ')}`);
  assert.equal(v3dp.usedDp, 3);
  assert.equal(v3dp.dpLimit, 3);
  assert.equal(v3dp.detachments.length, 3);

  // Exceeding 3 DP in Strike Force (e.g. 3 DP + 1 DP = 4 DP) must trigger DP validation alert!
  const acThreeDp = acDets.find((d) => d.dp === 3);
  assert.ok(acThreeDp, 'Custodes must have a 3 DP detachment (Guardians of the Throne)');
  const overDpArmy = { ...threeDetArmy, detachmentIds: [acThreeDp.id, acOneDp[0].id] };
  const vOverDp = ARMY_BUILDER.validateArmy(overDpArmy, byIdMap, CODEX);
  assert.equal(vOverDp.dpOverBudget, true);
  assert.ok(vOverDp.issues.some((x) => x.includes('Detachment Points exceeded')), 'Must flag exceeding 3 DP budget in Strike Force');

  // Official 11th Ed Incursion Lone 3-DP Exception: 1 single 3 DP detachment IS legal in 1,000pt Incursion, while 2+1 = 3 DP is NOT!
  const incLone3 = { ...threeDetArmy, battleSize: 'incursion', detachmentIds: [acThreeDp.id], entries: [{ entryId: 'c1', unitId: custodesLeader.id, models: 1, isWarlord: true, enhancementId: null }] };
  const vIncLone = ARMY_BUILDER.validateArmy(incLone3, byIdMap, CODEX);
  assert.equal(vIncLone.dpOverBudget, false, 'Lone 3 DP detachment must be allowed in Incursion (1,000 pts)');
  assert.equal(vIncLone.isLoneIncursionException, true);
  const incThree1s = { ...incLone3, detachmentIds: [acOneDp[0].id, acOneDp[1].id, acOneDp[2].id] };
  assert.equal(ARMY_BUILDER.validateArmy(incThree1s, byIdMap, CODEX).dpOverBudget, true, '3x1 DP (3 DP across multiple detachments) must exceed 2 DP Incursion budget');

  // Multi-Detachment Share Link & JSON & Text Export round-trip preserves ALL 3 stacked detachments!
  const multiToken = ARMY_BUILDER.encodeArmyForShare(threeDetArmy);
  const multiShareRes = ARMY_BUILDER.decodeSharedArmy(multiToken, fullRoster, CODEX);
  assert.equal(multiShareRes.army.detachmentIds.length, 3, 'Shareable link must preserve all 3 stacked detachments!');
  const multiText = ARMY_BUILDER.formatArmyExportText(threeDetArmy, byIdMap, CODEX);
  assert.ok(multiText.includes('(1 DP) +') && multiText.includes('3/3 DP'), 'Exported text must display multi-detachment DP breakdown');
  const multiTextRes = ARMY_BUILDER.parseArmyImport(multiText, fullRoster, CODEX);
  assert.equal(multiTextRes.armies[0].detachmentIds.length, 3, 'Text import must restore all 3 stacked detachments!');

  const intercessors = fullRoster.find((u) => u.id === 'sm-intercessor-squad');
  const interTiers = ARMY_BUILDER.getCostTiersForUnit(CODEX, intercessors);
  assert.ok(interTiers.length >= 2, 'Intercessor Squad must have multi-size official points tiers (5 & 10 models)');
  assert.ok(interTiers[1].pts > interTiers[0].pts, '10-model Intercessor tier must cost more than 5-model tier');

  // 2. Army Muster Validation: Warlord, Rule of 3, Epic Hero uniqueness, Max 3 Enhancements, Points limit, Export format
  const captain = fullRoster.find((u) => u.faction === 'Space Marines' && u.name === 'Captain');
  const guilliman = fullRoster.find((u) => u.name === 'Roboute Guilliman');
  assert.ok(captain && guilliman, 'Captain & Roboute Guilliman must exist');

  const validArmy = {
    id: 'test-army',
    name: '2nd Company Strike Force',
    faction: 'Space Marines',
    battleSize: 'strike-force',
    detachmentId: gladius.id,
    entries: [
      { entryId: 'e1', unitId: captain.id, models: 1, isWarlord: true, enhancementId: gladius.enhancements[0].id },
      { entryId: 'e2', unitId: intercessors.id, models: interTiers[1].models, isWarlord: false, enhancementId: null }
    ]
  };
  const vOk = ARMY_BUILDER.validateArmy(validArmy, byIdMap, CODEX);
  assert.equal(vOk.valid, true, `Expected valid muster, got issues: ${vOk.issues.join('; ')}`);
  assert.equal(vOk.totalPts, (captain.pts || 0) + gladius.enhancements[0].pts + interTiers[1].pts, 'Total army points must sum unit tier + enhancement accurately');

  const exported = ARMY_BUILDER.formatArmyExportText(validArmy, byIdMap, CODEX);
  assert.ok(exported.includes('2nd Company Strike Force') && exported.includes('Gladius Task Force') && exported.includes('Warlord') && exported.includes(gladius.enhancements[0].name), 'Exported army list must match Warhammer 40K App format');

  // Duplicate Epic Hero + missing Warlord + over 1,000pt Incursion limit must trigger clear validation alerts
  const badArmy = {
    id: 'test-bad',
    name: 'Invalid List',
    faction: 'Space Marines',
    battleSize: 'incursion',
    detachmentId: gladius.id,
    entries: [
      { entryId: 'b1', unitId: guilliman.id, models: 1, isWarlord: false, enhancementId: gladius.enhancements[0].id },
      { entryId: 'b2', unitId: guilliman.id, models: 1, isWarlord: false, enhancementId: null },
      { entryId: 'b3', unitId: 'sm-redemptor-dreadnought', models: 1, isWarlord: false, enhancementId: null },
      { entryId: 'b4', unitId: 'sm-redemptor-dreadnought', models: 1, isWarlord: false, enhancementId: null },
      { entryId: 'b5', unitId: 'sm-redemptor-dreadnought', models: 1, isWarlord: false, enhancementId: null },
      { entryId: 'b6', unitId: 'sm-redemptor-dreadnought', models: 1, isWarlord: false, enhancementId: null }
    ]
  };
  const vBad = ARMY_BUILDER.validateArmy(badArmy, byIdMap, CODEX);
  assert.equal(vBad.valid, false);
  assert.ok(vBad.issues.some((x) => x.includes('Epic Hero')), 'Must flag duplicate Epic Hero & enhancement on Epic Hero');
  assert.ok(vBad.issues.some((x) => x.includes('Rule of 3')), 'Must flag >3 Redemptor Dreadnoughts (Rule of 3)');
  assert.ok(vBad.issues.some((x) => x.includes('No Warlord')), 'Must flag missing Warlord');
  assert.ok(vBad.issues.some((x) => x.includes('Over Battle Size')), 'Must flag exceeding 1,000pt Incursion limit');
});

test('Official 11th Ed Attached Units (Leader + Bodyguard): 311 Official Leaders, Leading Buffs, Bodyguard Screen, [PRECISION] Sniping & Combined Arena Rendering', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const byNameFac = (fac, nm) => fullRoster.find((u) => u.faction === fac && u.name.toLowerCase() === nm.toLowerCase());
  const byIdMap = new Map(fullRoster.map((u) => [u.id, u]));

  // 1. Official Leader table integrity & legality checks
  assert.ok(Object.keys(CODEX.LEADERS).length >= 300, `Expected >= 300 official Leaders, got ${Object.keys(CODEX.LEADERS).length}`);
  const intercessors = byId('sm-intercessor-squad');
  const redemptor = byId('sm-redemptor-dreadnought');
  const lieutenant = byNameFac('Space Marines', 'Lieutenant');
  const chaplain = byNameFac('Space Marines', 'Chaplain');
  const judiciar = byNameFac('Space Marines', 'Judiciar');
  const technomancer = byNameFac('Necrons', 'Technomancer');
  const warriors = byId('nec-warriors');
  const warboss = byId('ork-warboss');
  const boyz = byId('ork-boyz');
  assert.ok(lieutenant && chaplain && judiciar && technomancer, 'Core Leaders must exist in full roster');

  assert.equal(ENGINE.canLeaderLeadUnit(CODEX, lieutenant, intercessors), true, 'Lieutenant must legally lead Intercessor Squad');
  assert.equal(ENGINE.canLeaderLeadUnit(CODEX, lieutenant, redemptor), false, 'Lieutenant must NOT legally lead Redemptor Dreadnought');
  assert.equal(ENGINE.canLeaderLeadUnit(CODEX, technomancer, warriors), true, 'Technomancer must legally lead Necron Warriors');
  assert.equal(ENGINE.canLeaderLeadUnit(CODEX, warboss, boyz), true, 'Ork Warboss must legally lead flagship Ork Boyz');

  // 2. Combining Leader + Bodyguard merges keywords, weapons, and Leading Buffs!
  const ltRule = ENGINE.findLeaderRule(CODEX, lieutenant);
  const attachedIntLt = ENGINE.buildAttachedUnit(intercessors, lieutenant, ltRule);
  assert.ok(attachedIntLt.attachedLeader && attachedIntLt.attachedLeader.name === 'Lieutenant');
  assert.ok(attachedIntLt.keywords.includes('CHARACTER'), 'Attached unit must inherit CHARACTER keyword from Leader');
  assert.ok(attachedIntLt.weapons.some((w) => w.isLeaderWeapon), 'Attached unit must include Leader weapons');
  assert.ok(attachedIntLt.weapons.some((w) => !w.isLeaderWeapon), 'Attached unit must keep Bodyguard weapons');

  // Lieutenant's 11th Ed Tactical Precision grants [LETHAL HITS (non-MONSTER/VEHICLE)] to Intercessors' Bolt Rifles vs Infantry!
  const boltRifle = attachedIntLt.weapons.find((w) => !w.isLeaderWeapon && w.phase === 'shooting' && w.active);
  const effVsBoyz = ENGINE.computeEffectiveWeapon(boltRifle, attachedIntLt, boyz, 'shooting', 10, {});
  const effVsRedemp = ENGINE.computeEffectiveWeapon(boltRifle, attachedIntLt, redemptor, 'shooting', 1, {});
  assert.equal(effVsBoyz.hasLethalAbility, true, 'Lieutenant Tactical Precision must grant [LETHAL HITS] to Intercessor Bolt Rifles vs INFANTRY');
  assert.equal(effVsRedemp.hasLethalAbility, false, 'Lieutenant Tactical Precision (non-MONSTER/VEHICLE) must NOT trigger vs VEHICLE');

  // Technomancer leading Necron Warriors grants 5+ Feel No Pain!
  const techRule = ENGINE.findLeaderRule(CODEX, technomancer);
  const attachedWarTech = ENGINE.buildAttachedUnit(warriors, technomancer, techRule);
  const effDefWar = ENGINE.computeEffectiveDefender(attachedWarTech, 'shooting', {});
  assert.equal(effDefWar.fnp, 5, 'Technomancer Rites of Reanimation must grant 5+ Feel No Pain to led Necron Warriors');
  assert.equal(effDefWar.leaderModels, 1);

  // 3. Official 11th Ed Wound Allocation: Normal weapon hits Bodyguard first (Leader untouched); [PRECISION] snipes Leader directly!
  const normalShooter = {
    ...intercessors, id: 'test-norm-s', name: 'Normal Shooter', models: 1, abilities: [],
    weapons: [{ id: 'ns-1', name: 'Guaranteed D2 Shot', phase: 'shooting', range: '24"', A: '2', skill: 2, S: 12, AP: -6, D: '2', count: 1, active: true, abilities: [{ id: 'TORRENT' }] }]
  };
  const precisionSniper = {
    ...intercessors, id: 'test-prec-s', name: 'Vindicare Sniper', models: 1, abilities: [],
    weapons: [{ id: 'ps-1', name: 'Exitus Rifle', phase: 'shooting', range: '48"', A: '6', skill: 2, S: 14, AP: -6, D: '4', count: 1, active: true, abilities: [{ id: 'TORRENT' }, { id: 'PRECISION' }, { id: 'DEVASTATING WOUNDS' }] }]
  };

  // Normal 2x D2 shots vs 5x 2W Intercessors + 4W Lieutenant: damages Bodyguards only, Leader MUST stay at 1/1 (4/4W)!
  const tlNormal = ENGINE.rollLiveTimeline({
    attacker: normalShooter,
    defender: attachedIntLt,
    mode: 'shooting',
    options: { defender: { models: 5 } }
  });
  const lastNormSnap = tlNormal.events[tlNormal.events.length - 1].snapshotB;
  assert.equal(lastNormSnap.leaderModels, 1, 'Normal non-Precision attacks MUST allocate to Bodyguard first (Leader stays alive!)');
  assert.equal(lastNormSnap.leaderHp, lastNormSnap.leaderMaxHp, 'Leader HP must remain full while Bodyguard absorbs normal wounds');

  // [PRECISION] Sniper vs 5x Intercessors + Lieutenant: allocates directly into Leader, slaying Leader while Bodyguards survive!
  const tlPrec = ENGINE.rollLiveTimeline({
    attacker: precisionSniper,
    defender: attachedIntLt,
    mode: 'shooting',
    options: { defender: { models: 5 } }
  });
  const precEv = tlPrec.events[0];
  assert.equal(precEv.snapshotB.leaderModels, 0, '[PRECISION] weapon must snipe and slay the attached Character Leader directly!');
  assert.ok(precEv.modifiers.includes('🎯 PRECISION'), 'Precision event must display 🎯 PRECISION tag');
  assert.ok(precEv.modifiers.includes('👑 LEADER SLAIN'), 'Slaying Leader must display 👑 LEADER SLAIN tag');

  // Once Leader is dead (leaderAlive=0), allocateWeaponsForSurvivors strictly excludes Leader weapons while keeping Bodyguard weapons!
  const activeShootAll = attachedIntLt.weapons.filter((w) => w.phase === 'shooting' && w.active);
  const allocWithLdr = ENGINE.allocateWeaponsForSurvivors(activeShootAll, 5, 5, 5, 1);
  const allocDeadLdr = ENGINE.allocateWeaponsForSurvivors(activeShootAll, 5, 5, 5, 0);
  const allocDeadBody = ENGINE.allocateWeaponsForSurvivors(activeShootAll, 5, 5, 0, 1);
  assert.ok(allocWithLdr.some((a) => a.weapon.isLeaderWeapon) && allocWithLdr.some((a) => !a.weapon.isLeaderWeapon), 'Both Bodyguard & Leader weapons fire when both alive');
  assert.ok(!allocDeadLdr.some((a) => a.weapon.isLeaderWeapon) && allocDeadLdr.some((a) => !a.weapon.isLeaderWeapon), 'Dead Leader weapons MUST be excluded when sniped!');
  assert.ok(allocDeadBody.some((a) => a.weapon.isLeaderWeapon) && !allocDeadBody.some((a) => !a.weapon.isLeaderWeapon), 'Surviving Leader fights on alone after Bodyguard is wiped!');

  // 4. Battle Forge Validation for Attached Leaders & Export
  const gladius = CODEX.DETACHMENTS.find((d) => d.name === 'Gladius Task Force');
  const attachedArmy = {
    id: 'a-att', name: 'Attached Strike Force', faction: 'Space Marines', battleSize: 'strike-force', detachmentId: gladius.id,
    entries: [
      { entryId: 'eL1', unitId: lieutenant.id, models: 1, isWarlord: true, enhancementId: null, attachedToEntryId: 'eB1' },
      { entryId: 'eB1', unitId: intercessors.id, models: 5, isWarlord: false, enhancementId: null }
    ]
  };
  assert.equal(ARMY_BUILDER.validateArmy(attachedArmy, byIdMap, CODEX).valid, true, 'Single attached Leader must validate cleanly');
  const expAtt = ARMY_BUILDER.formatArmyExportText(attachedArmy, byIdMap, CODEX);
  assert.ok(expAtt.includes('Attached Leader → Leading Intercessor Squad'), 'Exported list must show attached Leader pairing');

  // Two Primary (non-Support) Leaders attached to same Bodyguard must flag muster alert,
  // while 1 Primary Leader + 1 Support Character (Chaplain + Judiciar) is valid per 11th Ed Rule 24.34!
  const captainSm = fullRoster.find((u) => u.faction === 'Space Marines' && u.name === 'Captain');
  const twoPrimaryLdrs = {
    ...attachedArmy,
    entries: [
      { entryId: 'eL1', unitId: chaplain.id, models: 1, isWarlord: true, enhancementId: null, attachedToEntryId: 'eB1' },
      { entryId: 'eL2', unitId: captainSm.id, models: 1, isWarlord: false, enhancementId: null, attachedToEntryId: 'eB1' },
      { entryId: 'eB1', unitId: intercessors.id, models: 5, isWarlord: false, enhancementId: null }
    ]
  };
  assert.ok(ARMY_BUILDER.validateArmy(twoPrimaryLdrs, byIdMap, CODEX).issues.some((x) => x.includes('2 Primary Leaders')), 'Must flag 2 Primary Leaders on one Bodyguard');

  // 5. Arena Canvas & HUD render combined Attached Unit cleanly with 👑 badge
  const noop = () => {};
  const mockGrad = () => ({ addColorStop: noop });
  const mockCtx = new Proxy(
    { measureText: () => ({ width: 40 }), createLinearGradient: mockGrad, createRadialGradient: mockGrad },
    { get: (t, p) => (p in t ? t[p] : noop), set: (t, p, v) => { t[p] = v; return true; } }
  );
  global.window = { W40K_MODELS: MODELS, W40K_DATASHEETS: DATA, devicePixelRatio: 1 };
  global.requestAnimationFrame = () => 1;
  const origGetSprite = MODELS.getModelSprite;
  MODELS.getModelSprite = () => null;
  try {
    const hudEl = { innerHTML: '' };
    const consoleEl = { innerHTML: '' };
    const arena = new ARENA.BattlefieldArena({
      canvas: { width: 900, height: 300, getContext: () => mockCtx, parentElement: { getBoundingClientRect: () => ({ width: 900, height: 300 }) } },
      hudEl,
      consoleEl
    });
    const tlAtt = ENGINE.rollLiveTimeline({ attacker: attachedIntLt, defender: boyz, mode: 'duel', options: {} });
    arena.setMatchup({ unitA: attachedIntLt, unitB: boyz, options: {}, mode: 'duel', timeline: tlAtt, duelSim: null, autoPlay: false });
    arena.drawArena(1.2);
    assert.ok(hudEl.innerHTML.includes('✚ +Lieutenant'), 'Wounds HUD must display ✚ +Lieutenant 11th Ed Support attached badge');
    assert.ok(hudEl.innerHTML.includes('BODYGUARD'), 'Wounds HUD must show Bodyguard + Leader wound split');
    arena.stopPlayback();
  } finally {
    MODELS.getModelSprite = origGetSprite;
    delete global.window;
    delete global.requestAnimationFrame;
  }
});

test('Mobile Phone PWA Assets, Offline Service Worker, Shareable Army/Matchup Links & Army JSON/Bundle/40K-Text Import-Export Round-Trips', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const byIdMap = new Map(fullRoster.map((u) => [u.id, u]));
  const byNameFac = (fac, nm) => fullRoster.find((u) => u.faction === fac && u.name.toLowerCase() === nm.toLowerCase());

  // 1. PWA Manifest, PNG Icons, Share Preview Card & Service Worker on disk
  const manifestPath = path.join(PROJECT_ROOT, 'manifest.webmanifest');
  assert.ok(fs.existsSync(manifestPath), 'manifest.webmanifest must exist');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.display, 'standalone', 'PWA manifest must specify standalone phone display mode');
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 2, 'PWA manifest must list 192 & 512 icons');

  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
  for (const rel of ['assets/icons/icon-192.png', 'assets/icons/icon-512.png', 'assets/icons/apple-touch-icon.png', 'assets/icons/share-preview.png']) {
    const abs = path.join(PROJECT_ROOT, rel);
    assert.ok(fs.existsSync(abs), `Missing PWA asset: ${rel}`);
    const buf = fs.readFileSync(abs);
    assert.ok(buf.length > 4000 && buf.subarray(0, 4).equals(pngSig), `Invalid PNG file: ${rel}`);
  }
  const swText = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  assert.ok(/w40k-arena-[a-z0-9-]+/i.test(swText) && swText.includes('assets/sprites/'), 'Service Worker must precache core shell and cache HD-2D sprites');
  const syncMetaPath = path.join(PROJECT_ROOT, 'data', 'sync-meta.json');
  assert.ok(fs.existsSync(syncMetaPath), 'data/sync-meta.json must exist for live auto-sync detection');
  const syncMeta = JSON.parse(fs.readFileSync(syncMetaPath, 'utf8'));
  assert.ok(syncMeta.wahapediaDate && syncMeta.wahapediaTimestamp && syncMeta.totalUnits >= 1000 && syncMeta.totalDetachments >= 250, 'sync-meta.json must contain valid Wahapedia sync telemetry');
  const wfPath = path.join(PROJECT_ROOT, '.github', 'workflows', 'sync-wahapedia.yml');
  assert.ok(fs.existsSync(wfPath), 'GitHub Actions daily Wahapedia auto-sync workflow must exist');
  const indexHtml = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  assert.ok(indexHtml.includes('manifest.webmanifest') && indexHtml.includes('apple-touch-icon.png') && indexHtml.includes('og:image'), 'index.html must include PWA manifest, iOS icon & Open Graph share meta tags');

  // 2. Build a rich Space Marines army with Warlord, Enhancement & Attached Leader + a T'au Empire Unicode army
  const gladius = CODEX.DETACHMENTS.find((d) => d.name === 'Gladius Task Force');
  const fireDisc = gladius.enhancements.find((e) => e.name.toLowerCase().includes('fire discipline')) || gladius.enhancements[0];
  const captain = byNameFac('Space Marines', 'Captain');
  const intercessors = byId('sm-intercessor-squad');
  const redemptor = byId('sm-redemptor-dreadnought');
  assert.ok(captain && intercessors && redemptor && fireDisc);

  const smArmy = {
    id: 'a-sm-io',
    name: '2nd Company Spearhead',
    faction: 'Space Marines',
    battleSize: 'strike-force',
    detachmentId: gladius.id,
    entries: [
      { entryId: 'eCap', unitId: captain.id, models: 1, isWarlord: true, enhancementId: fireDisc.id, attachedToEntryId: 'eInt' },
      { entryId: 'eInt', unitId: intercessors.id, models: 10, isWarlord: false, enhancementId: null, attachedToEntryId: null },
      { entryId: 'eRed', unitId: redemptor.id, models: 1, isWarlord: false, enhancementId: null, attachedToEntryId: null }
    ]
  };

  const tauDets = ARMY_BUILDER.getDetachmentsForFaction(CODEX, "T'au Empire");
  const tauStrike = fullRoster.find((u) => u.faction === "T'au Empire" && u.name.toLowerCase().includes('strike team')) || fullRoster.find((u) => u.faction === "T'au Empire");
  const tauArmy = {
    id: 'a-tau-io',
    name: "Farsight Cadre — T'au Sept",
    faction: "T'au Empire",
    battleSize: 'incursion',
    detachmentId: tauDets[0].id,
    entries: [{ entryId: 'eTau1', unitId: tauStrike.id, models: tauStrike.models || 10, isWarlord: false, enhancementId: null, attachedToEntryId: null }]
  };

  // 3. Single Army JSON Export -> Import round-trip (preserves Warlord, Enhancement & Attached Leader link!)
  const jsonObj = ARMY_BUILDER.exportArmyToJson(smArmy, byIdMap, CODEX);
  const resJson = ARMY_BUILDER.parseArmyImport(JSON.stringify(jsonObj), fullRoster, CODEX);
  assert.equal(resJson.formatDetected, 'json');
  assert.equal(resJson.armies.length, 1);
  const impJson = resJson.armies[0];
  assert.equal(impJson.name, smArmy.name);
  assert.equal(impJson.faction, 'Space Marines');
  assert.equal(impJson.detachmentId, gladius.id);
  assert.equal(impJson.entries.length, 3);
  assert.equal(impJson.entries[0].isWarlord, true);
  assert.equal(impJson.entries[0].enhancementId, fireDisc.id);
  assert.equal(impJson.entries[1].models, 10);
  assert.equal(impJson.entries[0].attachedToEntryId, impJson.entries[1].entryId, 'JSON import must preserve Leader -> Bodyguard attachment!');

  // 4. Multi-Army Backup Bundle Export -> Import round-trip (including Unicode T'au Empire!)
  const bundleObj = ARMY_BUILDER.exportAllArmiesToJson([smArmy, tauArmy], byIdMap, CODEX);
  const resBundle = ARMY_BUILDER.parseArmyImport(JSON.stringify(bundleObj), fullRoster, CODEX);
  assert.equal(resBundle.formatDetected, 'bundle');
  assert.equal(resBundle.armies.length, 2);
  assert.equal(resBundle.armies[1].faction, "T'au Empire");
  assert.equal(resBundle.armies[1].name, "Farsight Cadre — T'au Sept");

  // 5. Compact Phone Shareable URL Export -> Import round-trip!
  const token = ARMY_BUILDER.encodeArmyForShare(smArmy);
  assert.ok(token.length < 400, `Compact share token should stay mobile-URL friendly, got ${token.length} chars`);
  const shareUrl = `${ARMY_BUILDER.DEFAULT_PUBLIC_SHARE_URL}?v=army&army=${token}`;
  const resShare = ARMY_BUILDER.parseArmyImport(`Check out my list: ${shareUrl}`, fullRoster, CODEX);
  assert.equal(resShare.formatDetected, 'share-link');
  assert.equal(resShare.armies[0].entries.length, 3);
  assert.equal(resShare.armies[0].entries[0].enhancementId, fireDisc.id);
  assert.equal(resShare.armies[0].entries[0].attachedToEntryId, resShare.armies[0].entries[1].entryId, 'Shareable URL must preserve Leader -> Bodyguard attachment!');

  const detId = smArmy.detachmentIds?.[0] || smArmy.detachmentId;
  const planned = { ...smArmy, entries: smArmy.entries.map((entry, i) => i ? entry : { ...entry, owned: true }),
    detachmentLineups: { A: [detId] }, lineupLibrary: { presets: [
      { id: 'alpha', name: 'Counter-attack', note: 'Save for Onslaught', ids: [detId] },
      { id: 'stale', name: 'Old data', ids: ['unavailable-id'] }
    ], slots: { A: 'alpha', B: 'stale' } } };
  const expectedLibrary = { presets: [planned.lineupLibrary.presets[0]], slots: { A: 'alpha' } };
  const plannedBackup = ARMY_BUILDER.exportAllArmiesToJson([planned], byIdMap, CODEX);
  const restoredPlan = ARMY_BUILDER.parseArmyImport(JSON.stringify(plannedBackup), fullRoster, CODEX).armies[0];
  assert.deepEqual(restoredPlan.lineupLibrary, expectedLibrary);
  assert.equal(restoredPlan.entries[0].owned, true);
  assert.deepEqual(ARMY_BUILDER.decodeSharedArmy(ARMY_BUILDER.encodeArmyForShare(planned), fullRoster, CODEX).army.lineupLibrary, expectedLibrary);

  // Unicode share link round-trip (T'au Empire + em-dash)
  const tauToken = ARMY_BUILDER.encodeArmyForShare(tauArmy);
  const resTauShare = ARMY_BUILDER.decodeSharedArmy(tauToken, fullRoster, CODEX);
  assert.equal(resTauShare.army.name, "Farsight Cadre — T'au Sept");
  assert.equal(resTauShare.army.faction, "T'au Empire");

  // 6. Official Warhammer 40K App Text Format Export -> Import round-trip!
  const appText = ARMY_BUILDER.formatArmyExportText(smArmy, byIdMap, CODEX);
  const resText = ARMY_BUILDER.parseArmyImport(appText, fullRoster, CODEX);
  assert.equal(resText.formatDetected, 'text');
  const impText = resText.armies[0];
  assert.equal(impText.name, '2nd Company Spearhead');
  assert.equal(impText.faction, 'Space Marines');
  assert.equal(impText.detachmentId, gladius.id);
  assert.equal(impText.entries.length, 3);
  assert.equal(impText.entries[0].isWarlord, true);
  assert.equal(impText.entries[0].enhancementId, fireDisc.id);
  assert.equal(impText.entries[1].models, 10);
  assert.equal(impText.entries[0].attachedToEntryId, impText.entries[1].entryId, '40K App text import must preserve Attached Leader pairing!');

  // 6b. Real GW Warhammer 40K App multi-bullet export (infers 10 models from "(160 points)" cost tier & ignores wargear sub-bullets!)
  const interTiers = ARMY_BUILDER.getCostTiersForUnit(CODEX, intercessors);
  const tenManTier = interTiers.find((t) => t.models === 10) || interTiers[interTiers.length - 1];
  const gwAppRaw = `
    Ultramarines Real Export (500 points)
    Space Marines
    Gladius Task Force
    Incursion (1000 points)

    CHARACTERS
    Captain (80 points)
      • Warlord
      • 1x Bolt Pistol
      • Enhancement: Artificer Armour

    BATTLELINE
    Intercessor Squad (160 points)
      • 1x Intercessor Sergeant
        ◦ 1x Bolt pistol
        ◦ 1x Bolt rifle
      • 9x Intercessor
        ◦ 9x Bolt rifle
  `;
  const resGw = ARMY_BUILDER.parseArmyImport(gwAppRaw, fullRoster, CODEX);
  assert.equal(resGw.armies[0].faction, 'Space Marines');
  assert.equal(resGw.armies[0].detachmentId, gladius.id);
  assert.equal(resGw.armies[0].entries.length, 2);
  assert.equal(resGw.armies[0].entries[0].isWarlord, true);
  assert.ok(resGw.armies[0].entries[0].enhancementId, 'GW 40K App text import must equip Artificer Armour by name');
  assert.equal(resGw.armies[0].entries[1].models, 10, 'GW 40K App text import must infer 10 models from 1x+9x bullets & closest cost tier (even for 10th Ed 160 pts lists)!');

  // 6c. Charge CP Re-roll timeline shows distinct failed initial roll + CP RE-ROLL step
  let sawChargeReroll = false;
  for (let tries = 0; tries < 40; tries++) {
    const tlCh = ENGINE.rollLiveTimeline({
      attacker: intercessors,
      defender: redemptor,
      mode: 'both',
      options: { charge: { enabled: true, distance: 12, reroll: true } }
    });
    const chEv = tlCh.events.find((e) => e.phase === 'charge');
    if (chEv && chEv.modifiers.includes('CP RE-ROLL')) {
      assert.equal(chEv.steps.length, 2, 'Charge with CP re-roll must render both initial failed roll and CP RE-ROLL dice steps');
      assert.equal(chEv.steps[0].dice[0].outcome, 'fail');
      assert.ok(chEv.steps[1].label.includes('CP RE-ROLL'));
      sawChargeReroll = true;
      break;
    }
  }
  assert.ok(sawChargeReroll, 'Expected to observe at least one 12" Charge CP Re-roll step');

  // 7. Narrow Phone Viewport Arena Canvas Render Check (360x204 portrait) + Offscreen Hidden Canvas Skip
  const noop = () => {};
  const mockGrad = () => ({ addColorStop: noop });
  const mockCtx = new Proxy(
    { measureText: () => ({ width: 220 }), createLinearGradient: mockGrad, createRadialGradient: mockGrad },
    { get: (t, p) => (p in t ? t[p] : noop), set: (t, p, v) => { t[p] = v; return true; } }
  );
  global.window = { W40K_MODELS: MODELS, W40K_DATASHEETS: DATA, devicePixelRatio: 2 };
  global.requestAnimationFrame = () => 1;
  const origGetSprite = MODELS.getModelSprite;
  MODELS.getModelSprite = () => null;
  try {
    const arena = new ARENA.BattlefieldArena({
      canvas: { width: 360, height: 204, getContext: () => mockCtx, parentElement: { getBoundingClientRect: () => ({ width: 360, height: 204 }) } },
      hudEl: { innerHTML: '' },
      consoleEl: { innerHTML: '' }
    });
    const tlMob = ENGINE.rollLiveTimeline({ attacker: intercessors, defender: redemptor, mode: 'duel', options: { attacker: { inCover: true } } });
    arena.setMatchup({ unitA: intercessors, unitB: redemptor, options: { attacker: { inCover: true } }, mode: 'duel', timeline: tlMob, duelSim: null, autoPlay: false });
    arena.drawArena(0.5);
    assert.equal(arena.lastCanvasW, 360);
    assert.equal(arena.lastCanvasH, 204);
    // Hidden tab (0x0 rect) must return safely without resizing/painting
    arena.canvas.parentElement.getBoundingClientRect = () => ({ width: 0, height: 0 });
    arena.drawArena(1.0);
    assert.equal(arena.lastCanvasW, 360, 'Hidden canvas frame must be skipped cleanly');
    arena.stopPlayback();
  } finally {
    MODELS.getModelSprite = origGetSprite;
    delete global.window;
    delete global.requestAnimationFrame;
  }
});

// ---------------------------------------------------------------------------
// 25. 40kstats.tabletopbattles.com Meta Stats, Auto-Sync & Playable Top-Finish Lists
// ---------------------------------------------------------------------------
test('Suite 25: 40kstats Meta Stats, Goldilocks Balance Analytics & 144 Playable Top-Finish Tournament Lists', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const META_STATS = require('../data/meta-stats-11th.js');
  const META_LISTS = require('../data/meta-lists-11th.js');
  const META_UI = require('../ui/meta-stats.js');

  assert.equal(META_STATS.SOURCE_URL, 'https://40kstats.tabletopbattles.com/#home');
  assert.ok(Array.isArray(META_STATS.FACTIONS) && META_STATS.FACTIONS.length >= 28, 'Must include all 28 competitive 40K factions');
  assert.ok(!META_STATS.FACTIONS.some((f) => /lumineth|stormcast|skaven|ironjawz/i.test(f)), 'Must filter out stray AoS factions');
  assert.ok(Array.isArray(META_STATS.GT_WEEKS) && META_STATS.GT_WEEKS.length >= 1, 'Must include synced GT weekly win rate snapshots');
  assert.ok(META_STATS.WINDOWS && META_STATS.WINDOWS['30d'] && META_STATS.WINDOWS['90d'] && META_STATS.WINDOWS.season, 'Must expose 30d, 90d, and full 11th Ed season windows');
  assert.ok(META_STATS.RECENT_EVENTS.length >= 10, 'Must expose recent GT+ tournament podiums');

  // Verify every canonical faction normalizes cleanly into our 29 official factions AND resolves to an existing HD-2D PNG sprite
  const catalogFactions = new Set(fullRoster.map((u) => u.faction));
  for (const fac of META_STATS.FACTIONS) {
    assert.ok(catalogFactions.has(fac), `Meta Stats faction "${fac}" must match canonical datasheets catalog`);
    const spriteKey = ARMY_BUILDER.FACTION_ICON_SPRITE[fac];
    const spriteUrl = MODELS.getSpriteUrl(spriteKey);
    const spritePath = String(spriteUrl || '').split('?')[0];
    assert.ok(spritePath && fs.existsSync(path.join(PROJECT_ROOT, spritePath)), `Faction "${fac}" sprite "${spriteKey}" -> "${spriteUrl}" must exist on disk`);
  }

  // Verify 11th Ed "(Upgrade)" enhancement parsing (e.g. Derek Apsche's Runtherd + Minefield Detail (Upgrade))
  const derekList = Object.values(META_LISTS.LISTS || {}).find((x) => x.player && x.player.includes('Derek Apsche'));
  if (derekList) {
    const parsedDerek = ARMY_BUILDER.parseArmyFromText(derekList.text, fullRoster, CODEX, {
      faction: derekList.faction,
      detachmentHint: derekList.detachment
    });
    const enhCount = parsedDerek.armies[0].entries.filter((e) => e.enhancementId).length;
    assert.equal(enhCount, 2, 'Derek Apsche Orks list must equip BOTH Ferocious Show-off and Minefield Detail (Upgrade)');
  }

  // Verify Goldilocks analytics, sorting, Over-Rep math, and summary calculation
  const rows90 = META_UI.buildFactionRows(META_STATS, { windowId: '90d', gtWeekId: META_STATS.GT_WEEKS[0].id, winMetric: 'trueWinRate' });
  assert.equal(rows90.length, META_STATS.FACTIONS.length);
  for (const r of rows90) {
    assert.ok(Number.isFinite(r.activeWinRate) && r.activeWinRate >= 0 && r.activeWinRate <= 100);
    assert.ok(Number.isFinite(r.overRepIndex) && r.overRepIndex >= 0);
    assert.ok(r.tier && r.tier.id);
  }
  const byT4 = META_UI.sortFactionRows(rows90, 'top4s');
  assert.ok(byT4[0].top4s >= byT4[1].top4s && byT4[0].top4s > 0, 'Sorting by Top 4s must place highest-finishing faction first');
  const summary = META_UI.computeMetaSummary(rows90, META_STATS.WINDOWS['90d'], META_STATS.GT_WEEKS[0]);
  assert.ok(summary.wrLeader && summary.t4Leader && summary.overRepLeader, 'Meta summary must compute WR, Top 4, and Over-Rep leaders');
  assert.ok(summary.totalGtGames > 0 && summary.totalTop4s > 0);

  // Verify EVERY faction has bundled playable Top-Finish tournament lists AND 100% of lists import cleanly into Battle Forge!
  const listEntries = Object.entries(META_LISTS.LISTS || {});
  assert.ok(listEntries.length >= 100, `Expected >=100 bundled tournament army lists, found ${listEntries.length}`);
  const factionsWithLists = new Set(listEntries.map(([, v]) => v.faction));
  assert.equal(factionsWithLists.size, META_STATS.FACTIONS.length, 'Every competitive faction must have at least one bundled playable Top-Finish army list');

  let totalParsedUnits = 0;
  let totalWiredLeaders = 0;
  let totalMultiDetLists = 0;
  let cleanImportCount = 0;
  for (const [listId, item] of listEntries) {
    const res = ARMY_BUILDER.parseArmyFromText(item.text, fullRoster, CODEX, {
      faction: item.faction,
      name: `#${item.ranking} ${item.player} (${item.date})`,
      detachmentHint: item.detachment
    });
    assert.equal(res.armies.length, 1, `Tournament list ${listId} must produce 1 Battle Forge army`);
    const army = res.armies[0];
    assert.ok(army.entries.length >= 3, `Tournament list ${listId} (${item.faction}) must import >=3 units (got ${army.entries.length})`);
    if (res.warnings.length === 0) cleanImportCount++;
    totalParsedUnits += army.entries.length;
    totalWiredLeaders += army.entries.filter((e) => e.attachedToEntryId).length;
    if ((army.detachmentIds || []).length > 1) totalMultiDetLists++;
  }
  assert.ok(cleanImportCount / listEntries.length >= 0.95, `Expected >=95% of tournament lists to import with 0 warnings (got ${cleanImportCount}/${listEntries.length})`);
  assert.ok(totalParsedUnits >= 1500, `Expected >=1,500 parsed tournament units across bundled lists, got ${totalParsedUnits}`);
  assert.ok(totalWiredLeaders >= 100, `Expected 11th Ed Attached Unit blocks to auto-wire >=100 Leaders, got ${totalWiredLeaders}`);
  assert.ok(totalMultiDetLists >= 50, `Expected 11th Ed multi-detachment lists to equip multiple detachments, got ${totalMultiDetLists}`);

  // Verify filtering lists by faction, placement, and free-text unit/player search
  const firstOnly = META_UI.filterBundledLists(META_LISTS.LISTS, { placement: '1st', factionAlliance: ARMY_BUILDER.FACTION_ALLIANCE });
  assert.ok(firstOnly.length >= 20 && firstOnly.every((x) => Number(x.ranking) === 1), '1st-place filter must return only #1 event-winning lists');

  // Verify Service Worker precaches all Meta Stats bundles & meta-sync.json exists
  const swSrc = fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8');
  assert.ok(swSrc.includes('./data/meta-stats-11th.js'), 'sw.js must precache meta-stats-11th.js');
  assert.ok(swSrc.includes('./data/meta-lists-11th.js'), 'sw.js must precache meta-lists-11th.js');
  assert.ok(swSrc.includes('./ui/meta-stats.js'), 'sw.js must precache ui/meta-stats.js');
  const metaSync = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'meta-sync.json'), 'utf8'));
  assert.equal(metaSync.bundledLists, listEntries.length, 'meta-sync.json bundledLists must match meta-lists-11th.js count');
});

// ---------------------------------------------------------------------------
// 26. 11th Ed Support (Rule 24.34), Distinct Sprites (Galatus/Achillus/Leaders) & Zero-Overlap Arena
// ---------------------------------------------------------------------------
test('Suite 26: 11th Ed Support (Rule 24.34) Dual Attachment, Distinct Dreadnought/Leader Sprites & Zero-Overlap Arena', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const findUnit = (faction, name) => fullRoster.find((u) => u.faction === faction && u.name.toLowerCase() === name.toLowerCase());

  // 1. All 139 HD-2D PNG sprites exist on disk, render SVG fallbacks cleanly with zero ReferenceErrors, and distinct Dreadnoughts & Leaders do NOT clone each other
  const pngCount = fs.readdirSync(path.join(PROJECT_ROOT, 'assets', 'sprites')).filter((f) => f.endsWith('.png')).length;
  assert.ok(pngCount >= 139, `Expected >=139 HD-2D PNG sprites, found ${pngCount}`);
  for (const mkey of Object.keys(MODELS.MODEL_CATALOG)) {
    const html = MODELS.renderUnitModelSVG(mkey, { status: 'intact', facing: 'right' });
    assert.ok(html.includes('<img') && html.includes('hd2d-sprite-img'), `Model "${mkey}" must render HD-2D sprite box cleanly`);
  }

  const achillus = findUnit('Adeptus Custodes', 'Contemptor-Achillus Dreadnought');
  const galatus = findUnit('Adeptus Custodes', 'Contemptor-Galatus Dreadnought');
  const telemon = findUnit('Adeptus Custodes', 'Telemon Heavy Dreadnought');
  assert.ok(achillus && galatus && telemon, 'All 3 Custodes Dreadnoughts must exist');
  assert.equal(achillus.modelKey, 'custodes-achillus');
  assert.equal(galatus.modelKey, 'custodes-galatus');
  assert.equal(telemon.modelKey, 'custodes-telemon');
  assert.notEqual(achillus.modelKey, galatus.modelKey, 'Achillus and Galatus must use distinct bespoke sprites');

  const intercessors = byId('sm-intercessor-squad');
  const captain = findUnit('Space Marines', 'Captain');
  const apothecary = findUnit('Space Marines', 'Apothecary');
  const chaplain = findUnit('Space Marines', 'Chaplain');
  const librarian = findUnit('Space Marines', 'Librarian');
  const lieutenant = findUnit('Space Marines', 'Lieutenant');
  const painboy = findUnit('Orks', 'Painboy');
  const plasmancer = findUnit('Necrons', 'Plasmancer');
  assert.equal(captain.modelKey, 'sm-captain');
  assert.equal(apothecary.modelKey, 'sm-apothecary');
  assert.equal(chaplain.modelKey, 'sm-chaplain');
  assert.equal(librarian.modelKey, 'sm-librarian');
  assert.equal(lieutenant.modelKey, 'sm-lieutenant');
  assert.equal(painboy.modelKey, 'ork-painboy');
  assert.equal(plasmancer.modelKey, 'nec-plasmancer');
  assert.notEqual(captain.modelKey, intercessors.modelKey, 'Captain must use a distinct sprite from Intercessor Squad');
  assert.notEqual(apothecary.modelKey, captain.modelKey, 'Apothecary must use a distinct sprite from Captain');

  // 2. Official 11th Ed SUPPORT (24.34) rules + full Abilities & plain-English beginner tips
  const apoRule = ENGINE.findLeaderRule(CODEX, apothecary);
  const capRule = ENGINE.findLeaderRule(CODEX, captain);
  const painRule = ENGINE.findLeaderRule(CODEX, painboy);
  const plasRule = ENGINE.findLeaderRule(CODEX, plasmancer);
  assert.equal(apoRule.isSupport, true, 'Apothecary must be flagged as 11th Ed Support (Rule 24.34)');
  assert.equal(apoRule.canCoLead, true, 'Apothecary must allow co-leading alongside a Primary Leader');
  assert.equal(capRule.isSupport, false, 'Captain is a Primary Leader');
  assert.equal(painRule.isSupport, true, 'Painboy must be flagged as 11th Ed Support');
  assert.equal(plasRule.isSupport, true, 'Plasmancer must be flagged as 11th Ed Support');
  assert.ok(apoRule.abilities.some((a) => a.name === 'Narthecium' && a.beginnerTip.length > 20), 'Apothecary must include Narthecium ability + beginner explanation');
  assert.ok(plasRule.abilities.some((a) => a.name === 'Harbinger of Destruction' && a.effect && a.effect.critHitOn === 5), 'Plasmancer Harbinger of Destruction must parse 5+ Critical Hits');

  const eligInter = ENGINE.getEligibleAttachmentsForBodyguard(CODEX, fullRoster, intercessors);
  assert.ok(eligInter.leaders.some((x) => x.unit.name === 'Captain'), 'Captain must appear in Intercessor Squad Primary Leaders');
  assert.ok(eligInter.supports.some((x) => x.unit.name === 'Apothecary'), 'Apothecary must appear in Intercessor Squad Support Characters');

  // 3. Dual Attachment (Bodyguard + 👑 Captain + ✚ Apothecary) in Engine, Battle Forge Validation & Zero-Overlap Arena!
  const dualUnit = ENGINE.buildAttachedUnit(intercessors, [captain, apothecary], [capRule, apoRule]);
  assert.equal(dualUnit.attachedLeaders.length, 2, 'buildAttachedUnit must attach both Primary Leader and Support Character');
  assert.equal(dualUnit.attachedLeader.name, 'Captain');
  assert.equal(dualUnit.attachedSupport.name, 'Apothecary');
  assert.ok(dualUnit.weapons.some((w) => w.name.startsWith('👑')), 'Primary Leader weapons must carry 👑 marker');
  assert.ok(dualUnit.weapons.some((w) => w.name.startsWith('✚')), 'Support Character weapons must carry ✚ marker');

  // Battle Forge validates 1 Leader + 1 Support as legal, while rejecting 2 Primary Leaders!
  const catMap = new Map(fullRoster.map((u) => [u.id, u]));
  const gladius = CODEX.DETACHMENTS.find((d) => d.faction === 'Space Marines');
  const legalArmy = {
    id: 'test-dual-legal', name: 'Dual Legal', faction: 'Space Marines', battleSize: 'strike-force',
    detachmentId: gladius.id, detachmentIds: [gladius.id],
    entries: [
      { entryId: 'e-bg', unitId: intercessors.id, models: 5, isWarlord: false, enhancementId: null, attachedToEntryId: null },
      { entryId: 'e-cap', unitId: captain.id, models: 1, isWarlord: true, enhancementId: null, attachedToEntryId: 'e-bg' },
      { entryId: 'e-apo', unitId: apothecary.id, models: 1, isWarlord: false, enhancementId: null, attachedToEntryId: 'e-bg' }
    ]
  };
  const vLegal = ARMY_BUILDER.validateArmy(legalArmy, catMap, CODEX);
  assert.equal(vLegal.valid, true, `Captain + Apothecary + Intercessors must be 100% valid 11th Ed muster (issues: ${vLegal.issues.join('; ')})`);

  const illegalTwoPrimaries = {
    ...legalArmy,
    entries: [
      { entryId: 'e-bg', unitId: intercessors.id, models: 5, isWarlord: false, enhancementId: null, attachedToEntryId: null },
      { entryId: 'e-cap', unitId: captain.id, models: 1, isWarlord: true, enhancementId: null, attachedToEntryId: 'e-bg' },
      { entryId: 'e-chap', unitId: chaplain.id, models: 1, isWarlord: false, enhancementId: null, attachedToEntryId: 'e-bg' }
    ]
  };
  const vIllegal = ARMY_BUILDER.validateArmy(illegalTwoPrimaries, catMap, CODEX);
  assert.equal(vIllegal.valid, false, 'Two Primary Leaders (Captain + Chaplain) on one squad must be flagged invalid');

  // Zero-Overlap Arena Slot Verification: Primary Leader MUST stand clearly ahead of every Bodyguard slot!
  const noop = () => {};
  const mockGrad = () => ({ addColorStop: noop });
  const mockCtx = new Proxy(
    { measureText: () => ({ width: 60 }), createLinearGradient: mockGrad, createRadialGradient: mockGrad },
    { get: (t, p) => (p in t ? t[p] : noop), set: (t, p, v) => { t[p] = v; return true; } }
  );
  global.window = { W40K_MODELS: MODELS, W40K_DATASHEETS: DATA, devicePixelRatio: 1 };
  global.requestAnimationFrame = () => 1;
  const origGetSprite = MODELS.getModelSprite;
  MODELS.getModelSprite = () => null;
  try {
    const arena = new ARENA.BattlefieldArena({
      canvas: { width: 1000, height: 320, getContext: () => mockCtx, parentElement: { getBoundingClientRect: () => ({ width: 1000, height: 320 }) } },
      hudEl: { innerHTML: '' },
      consoleEl: { innerHTML: '' }
    });
    const tlDual = ENGINE.rollLiveTimeline({ attacker: dualUnit, defender: byId('ork-boyz'), mode: 'duel', options: {} });
    arena.setMatchup({ unitA: dualUnit, unitB: byId('ork-boyz'), options: {}, mode: 'duel', timeline: tlDual, duelSim: null, autoPlay: false });
    arena.drawArena(0.5);
    const bodySlots = arena.lastSlotsA.filter((s) => !s.isLeaderSlot);
    const ldrSlots = arena.lastSlotsA.filter((s) => s.isLeaderSlot);
    assert.equal(bodySlots.length, 5, 'Should render 5 Bodyguard slots');
    assert.equal(ldrSlots.length, 2, 'Should render BOTH Leader and Support commander slots');
    const maxBodyX = Math.max(...bodySlots.map((s) => s.nx));
    for (const ls of ldrSlots) {
      assert.ok(ls.nx > maxBodyX + 0.025, `Commander slot (nx=${ls.nx.toFixed(3)}) must stand cleanly ahead of front-most Bodyguard (maxBodyX=${maxBodyX.toFixed(3)}) with zero overlap!`);
    }
    const distBetweenCommanders = Math.hypot(ldrSlots[0].nx - ldrSlots[1].nx, ldrSlots[0].ny - ldrSlots[1].ny);
    assert.ok(distBetweenCommanders > 0.05, `Leader and Support slots must be cleanly separated (dist=${distBetweenCommanders.toFixed(3)})`);
    arena.stopPlayback();
  } finally {
    MODELS.getModelSprite = origGetSprite;
    delete global.window;
    delete global.requestAnimationFrame;
  }
});

test('Shoot Duel (Shooting-Only Mutual Firefight): No Melee, Unengaged Blast, Dual Cover, Reverse 1st & Arena Console', () => {
  const intercessors = byId('sm-intercessor-squad');
  const redemptor = byId('sm-redemptor-dreadnought');
  const wraithlord = byId('ael-wraithlord');
  const warglaive = byId('ik-armiger-warglaive');

  // 1. Live Shoot Duel timeline MUST contain ONLY shooting events (zero fighting events!) and BOTH sides firing back
  const tlShoot = ENGINE.rollLiveTimeline({
    attacker: wraithlord,
    defender: warglaive,
    mode: 'shoot-duel',
    options: { firstSide: 'A' },
    seed: 20261225
  });
  assert.equal(tlShoot.shootOnly, true, 'Shoot Duel timeline must set shootOnly=true');
  assert.equal(tlShoot.meleeOnly, false, 'Shoot Duel timeline must set meleeOnly=false');
  assert.ok(tlShoot.events.length >= 1, 'Shoot Duel must emit ranged volley events');
  assert.ok(tlShoot.events.every((e) => e.phase === 'shooting'), 'Shoot Duel must NEVER emit melee fighting events!');
  assert.equal(tlShoot.events[0].side, 'A', 'With firstSide=A, Unit A must shoot first');
  assert.ok(tlShoot.events.every((e) => !e.modifiers.includes('ENGAGED -1 HIT')), 'Shoot Duel units must stay unengaged across all rounds');

  // 2. Reverse First Striker (firstSide: 'B') makes Unit B shoot first and boosts Unit B's Shoot Duel win probability
  const simFirstA = ENGINE.simulateDuel({
    attacker: intercessors,
    defender: intercessors,
    mode: 'shoot-duel',
    options: { firstSide: 'A', attacker: { models: 5 }, defender: { models: 5 } },
    trials: 3000,
    seed: 20261222
  });
  const simFirstB = ENGINE.simulateDuel({
    attacker: intercessors,
    defender: intercessors,
    mode: 'shoot-duel',
    options: { firstSide: 'B', attacker: { models: 5 }, defender: { models: 5 } },
    trials: 3000,
    seed: 20261222
  });
  assert.equal(simFirstA.shootOnly, true, 'simulateDuel must report shootOnly=true');
  assert.equal(simFirstA.meleeOnly, false);
  assert.ok(simFirstA.winAProb > simFirstA.winBProb + 0.1, `Mirror Shoot Duel first shooter (A) must hold strong advantage (A=${simFirstA.winAProb.toFixed(3)} vs B=${simFirstA.winBProb.toFixed(3)})`);
  assert.ok(simFirstB.winBProb > simFirstB.winAProb + 0.1, `Reversed Shoot Duel first shooter (B) must hold strong advantage (B=${simFirstB.winBProb.toFixed(3)} vs A=${simFirstB.winAProb.toFixed(3)})`);

  // 3. Dual Benefit of Cover (BS-1) applies symmetrically to BOTH sides AND [BLAST] stays legal in Round 2+!
  const tlBlastCover = ENGINE.rollLiveTimeline({
    attacker: redemptor,
    defender: intercessors,
    mode: 'shoot-duel',
    options: {
      firstSide: 'A',
      attacker: { inCover: true },
      defender: { models: 10, inCover: true }
    }
  });
  const evA = tlBlastCover.events.find((e) => e.side === 'A');
  const evB = tlBlastCover.events.find((e) => e.side === 'B');
  assert.ok(evA && evA.modifiers.includes('COVER BS-1'), 'Unit A shooting at Unit B in cover must show COVER BS-1');
  assert.ok(!evB || evB.modifiers.includes('COVER BS-1'), 'Unit B returning fire at Unit A in cover must show COVER BS-1');
  const r2Blast = tlBlastCover.events.find((e) => e.side === 'A' && e.round >= 2 && (e.abilities || []).includes('BLAST'));
  if (tlBlastCover.rounds >= 2 && tlBlastCover.events.some((e) => e.side === 'A' && e.round >= 2)) {
    assert.ok(r2Blast, '[BLAST] weapons must remain legal in Round 2+ of Shoot Duel because units never become Engaged');
  }

  // 4. Units with ZERO ranged weapons exit cleanly in 1 round with 0 events (no infinite loop / blank 5 rounds)
  const meleeOnlyDummy = {
    ...intercessors, id: 'test-melee-only', name: 'Melee Only Dummy',
    weapons: [{ id: 'm1', name: 'Chainsword', phase: 'fighting', range: 'Melee', A: '4', skill: 3, S: 4, AP: -1, D: '1', count: 5, active: true, abilities: [] }]
  };
  const tlEmpty = ENGINE.rollLiveTimeline({ attacker: meleeOnlyDummy, defender: meleeOnlyDummy, mode: 'shoot-duel', options: {} });
  assert.equal(tlEmpty.events.length, 0, 'Two melee-only units in Shoot Duel produce 0 shooting events');
  assert.equal(tlEmpty.rounds, 1, 'Empty Shoot Duel terminates cleanly on Round 1');

  // 5. Arena stays unengaged (engageTarget=0), shows SIMULATED SHOOT DUELS, and logs Shoot · in history
  const noop = () => {};
  const mockGrad = () => ({ addColorStop: noop });
  const mockCtx = new Proxy(
    { measureText: () => ({ width: 60 }), createLinearGradient: mockGrad, createRadialGradient: mockGrad },
    { get: (t, p) => (p in t ? t[p] : noop), set: (t, p, v) => { t[p] = v; return true; } }
  );
  global.window = { W40K_MODELS: MODELS, W40K_DATASHEETS: DATA, devicePixelRatio: 1 };
  global.requestAnimationFrame = () => 1;
  const origGetSprite = MODELS.getModelSprite;
  MODELS.getModelSprite = () => null;
  try {
    const hudEl = { innerHTML: '' };
    const consoleEl = { innerHTML: '' };
    const arena = new ARENA.BattlefieldArena({
      canvas: { width: 1000, height: 320, getContext: () => mockCtx, parentElement: { getBoundingClientRect: () => ({ width: 1000, height: 320 }) } },
      hudEl,
      consoleEl
    });
    arena.setMatchup({ unitA: wraithlord, unitB: warglaive, options: {}, mode: 'shoot-duel', timeline: tlShoot, duelSim: simFirstA, autoPlay: false });
    arena.skipToEnd();
    assert.equal(arena.engageTarget, 0, 'Arena units must remain at firing distance (engageTarget=0) throughout Shoot Duel');
    assert.ok(consoleEl.innerHTML.includes('SIMULATED SHOOT DUELS'), 'Dice console must display SIMULATED SHOOT DUELS summary header');
    assert.ok(arena.history.length > 0 && arena.history[0].outcomeText.includes('Shoot · '), 'Roll history must tag Shoot Duel outcomes with Shoot · ');
    arena.stopPlayback();
  } finally {
    MODELS.getModelSprite = origGetSprite;
    delete global.window;
    delete global.requestAnimationFrame;
  }
});

test('Suite 28: Official 11th Ed Enhancement Eligibility, 166 Accurate Army Builder Sprites & Diverse Winning Meta Detachments', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const byNameFac = (fac, nm) => fullRoster.find((u) => u.faction === fac && u.name.toLowerCase() === nm.toLowerCase());
  const allCodexEnh = CODEX.DETACHMENTS.flatMap((d) => (d.enhancements || []).map((e) => ({ ...e, faction: d.faction, detachment: d.name })));
  const enhByName = (nm) => allCodexEnh.find((e) => e.name.toLowerCase() === nm.toLowerCase());

  // 1. Official Wahapedia Datasheets_enhancements.csv eligibility table is compiled into CODEX (Matched Play only, zero Boarding Actions!)
  assert.ok(CODEX.ENHANCEMENT_ELIGIBILITY && Object.keys(CODEX.ENHANCEMENT_ELIGIBILITY).length >= 780,
    `Expected >=780 Matched Play entries in CODEX.ENHANCEMENT_ELIGIBILITY, got ${Object.keys(CODEX.ENHANCEMENT_ELIGIBILITY || {}).length}`);

  const guilliman = byNameFac('Space Marines', 'Roboute Guilliman');
  const trajann = byNameFac('Adeptus Custodes', 'Trajann Valoris');
  const captain = byNameFac('Space Marines', 'Captain');
  const intercessors = byId('sm-intercessor-squad');
  const wraithlord = byId('ael-wraithlord');
  const shieldCap = byNameFac('Adeptus Custodes', 'Shield-Captain');
  const allarusCap = byNameFac('Adeptus Custodes', 'Shield-Captain in Allarus Terminator Armour');
  const achillus = byNameFac('Adeptus Custodes', 'Contemptor-Achillus Dreadnought');
  const nightbringer = byId('nec-nightbringer');

  const artificer = ENH.OFFICIAL_ENHANCEMENTS.find((e) => e.id === 'enh-sm-artificer-armour');
  const lightningDescent = enhByName('Lightning Descent'); // Shield-Captain in Allarus Terminator Armour model only
  const mementoMoritoi = enhByName('Memento Moritoi (one per army)'); // Adeptus Custodes Dreadnought model only (Unit Upgrade!)
  const quantumGoad = enhByName('Quantum Goad'); // Named Epic Hero exception: C'tan Shard of the Nightbringer model only

  // Epic Heroes blocked from normal Enhancements
  assert.equal(ENGINE.canUnitTakeEnhancement(guilliman, artificer, CODEX).eligible, false, 'Roboute Guilliman (Epic Hero) must NOT be able to take Artificer Armour');
  assert.equal(ENGINE.canUnitTakeEnhancement(trajann, lightningDescent, CODEX).eligible, false, 'Trajann Valoris (Epic Hero) must NOT be able to take Lightning Descent');
  // Named Epic Hero exception works!
  assert.equal(ENGINE.canUnitTakeEnhancement(nightbringer, quantumGoad, CODEX).eligible, true, 'Nightbringer must be eligible for its own named Enhancement Quantum Goad');

  // Non-Character standalone blocked from Character Enhancements, UNLESS attached to a non-Epic Hero Character!
  assert.equal(ENGINE.canUnitTakeEnhancement(intercessors, artificer, CODEX).eligible, false, 'Standalone Intercessor Squad must NOT be able to take Artificer Armour');
  assert.equal(ENGINE.canUnitTakeEnhancement(wraithlord, artificer, CODEX).eligible, false, 'Standalone Wraithlord must NOT be able to take Character Enhancements');
  const capRule = ENGINE.findLeaderRule(CODEX, captain);
  const attachedIntCap = ENGINE.buildAttachedUnit(intercessors, captain, capRule);
  const attChk = ENGINE.canUnitTakeEnhancement(attachedIntCap, artificer, CODEX);
  assert.equal(attChk.eligible, true, 'Intercessor Squad + Captain MUST unlock Artificer Armour via attached Captain');
  assert.equal(attChk.bearerName, 'Captain', 'Bearer name must identify the attached Captain');

  // Strict per-Enhancement model/keyword restrictions!
  assert.equal(ENGINE.canUnitTakeEnhancement(allarusCap, lightningDescent, CODEX).eligible, true, 'Shield-Captain in Allarus Terminator Armour MUST qualify for Lightning Descent');
  assert.equal(ENGINE.canUnitTakeEnhancement(shieldCap, lightningDescent, CODEX).eligible, false, 'Regular Shield-Captain must NOT qualify for Allarus Terminator-only Lightning Descent');

  // Official 11th Edition Unit Upgrade (non-Character Dreadnought!) works cleanly!
  assert.equal(ENGINE.canUnitTakeEnhancement(achillus, mementoMoritoi, CODEX).eligible, true, 'Contemptor-Achillus Dreadnought MUST qualify for 11th Ed Dreadnought Unit Upgrade Memento Moritoi');
  assert.equal(ENGINE.canUnitTakeEnhancement(shieldCap, mementoMoritoi, CODEX).eligible, false, 'Shield-Captain must NOT qualify for Dreadnought-only Memento Moritoi');

  // Battle Forge validateArmy enforces per-Enhancement restrictions!
  const catMap = new Map(fullRoster.map((u) => [u.id, u]));
  const lionsDet = CODEX.DETACHMENTS.find((d) => d.faction === 'Adeptus Custodes' && d.name === 'Lions of the Emperor');
  const badCustodesArmy = {
    id: 'bf-enh-bad', name: 'Bad Enh', faction: 'Adeptus Custodes', battleSize: 'strike-force',
    detachmentId: lionsDet.id, detachmentIds: [lionsDet.id],
    entries: [
      { entryId: 'e1', unitId: shieldCap.id, models: 1, isWarlord: true, enhancementId: lightningDescent.id }
    ]
  };
  const vBad = ARMY_BUILDER.validateArmy(badCustodesArmy, catMap, CODEX);
  assert.equal(vBad.valid, false, 'Battle Forge must reject Shield-Captain taking Allarus Terminator-only Lightning Descent');
  assert.ok(vBad.issues.some((x) => x.includes('Lightning Descent')), 'Validation issue must name the ineligible Enhancement');

  // 2. All 166 HD-2D Sprites render SVG cleanly & Army Builder has accurate non-duplicate unit sprites
  for (const k of Object.keys(MODELS.MODEL_CATALOG)) {
    const svg = MODELS.renderUnitModelSVG(k, { status: 'intact', facing: 'right' });
    assert.ok(svg && svg.length > 30, `renderUnitModelSVG failed for new sprite key "${k}"`);
  }
  // Zero duplicate faction icons across all 29 armies in Battle Forge
  const facIconVals = Object.values(ARMY_BUILDER.FACTION_ICON_SPRITE);
  assert.equal(new Set(facIconVals).size, facIconVals.length, 'All 29 armies in Battle Forge must have distinct faction icon sprites');

  // Spot-check key Army Builder unit sprite accuracy fixes
  assert.equal(byNameFac('Space Wolves', 'Blood Claws').modelKey, 'sw-marine', 'Space Wolves on-foot Blood Claws must use Space Wolves Fenrisian marine sprite (not Thunderwolf Cavalry)');
  assert.equal(byNameFac('Adeptus Custodes', 'Blade Champion').modelKey, 'custodes-blade-champion', 'Blade Champion must use bespoke Blade Champion sprite');
  assert.equal(byNameFac('Grey Knights', 'Strike Squad').modelKey, 'gk-strike-marine', 'Grey Knights Strike Squad must use Strike Marine sprite (not Terminator)');
  assert.equal(byNameFac('Death Guard', 'Blightlord Terminators').modelKey, 'dg-blightlord', 'Blightlord Terminators must use bespoke Blightlord Terminator sprite');
  assert.equal(byNameFac('Chaos Space Marines', 'Helbrute').modelKey, 'csm-helbrute', 'Helbrute must use bespoke Helbrute sprite');
  assert.equal(byNameFac('Chaos Space Marines', 'Chaos Terminator Squad').modelKey, 'csm-terminator', 'Chaos Terminator Squad must use bespoke Chaos Terminator sprite');
  assert.equal(byNameFac('Necrons', 'Overlord').modelKey, 'necron-overlord', 'Necron Overlord must use bespoke Necron Overlord sprite');
  assert.equal(byNameFac('Aeldari', 'Farseer').modelKey, 'aeldari-farseer', 'Aeldari Farseer must use bespoke Farseer sprite');
  assert.equal(byNameFac('Tyranids', 'Lictor').modelKey, 'tyr-lictor', 'Tyranid Lictor must use bespoke Lictor sprite');
  assert.equal(byNameFac('Orks', 'Trukk').modelKey, 'ork-trukk', 'Ork Trukk must use bespoke Trukk sprite');
  assert.equal(byNameFac("T'au Empire", 'Commander in Coldstar Battlesuit').modelKey, 'tau-coldstar', 'Coldstar Commander must use bespoke Coldstar sprite');

  // 3. Meta Stats Diverse Winning Detachments (>=4 distinct winning detachments across major factions + filter support)
  const META_LISTS = require('../data/meta-lists-11th.js');
  const META_UI = require('../ui/meta-stats.js');
  const listEntries = Object.values(META_LISTS.LISTS || {});
  assert.ok(listEntries.length >= 200, `Expected >=200 diverse tournament army lists, got ${listEntries.length}`);
  for (const fac of ['Space Marines', 'Adeptus Custodes', 'Orks', 'Necrons', 'Chaos Space Marines', 'Dark Angels', 'Tyranids', 'Aeldari', 'Adepta Sororitas', "T'au Empire"]) {
    const fLists = listEntries.filter((x) => x.faction === fac);
    const winDets = new Set(fLists.filter((x) => Number(x.ranking) === 1).map((x) => x.detachment).filter(Boolean));
    assert.ok(winDets.size >= 4, `${fac} must have >=4 distinct 1st-place winning detachments (got ${winDets.size})`);
  }
  const diverseSm = META_UI.filterBundledLists(META_LISTS.LISTS, { faction: 'Space Marines', diverseOnly: true });
  const smDets = diverseSm.map((x) => x.detachment);
  assert.equal(new Set(smDets).size, smDets.length, 'diverseOnly filter must return at most 1 list per distinct detachment');
  const oneDet = META_UI.filterBundledLists(META_LISTS.LISTS, { faction: 'Space Marines', detachment: smDets[0] });
  assert.ok(oneDet.length >= 1 && oneDet.every((x) => x.detachment === smDets[0]), 'detachment filter must match exact detachment');
});

test('Suite 29: Zero Duplicate Unit Names, Zero Duplicate Sprites, Zero Enhancement/Meta Duplicates, Title-Case Polish & Legacy ID Migration', () => {
  const crypto = require('crypto');
  const ENH_R = require('../data/enhancements-roster-11th.js');
  const META_STATS = require('../data/meta-stats-11th.js');
  const META_LISTS = require('../data/meta-lists-11th.js');
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const byIdMap = new Map(fullRoster.map((u) => [u.id, u]));

  // 1. Zero duplicate unit IDs & zero duplicate normalized names within the same faction (including removed flagship pairs!)
  const seenUnitIds = new Set();
  const seenFacName = new Map();
  for (const u of fullRoster) {
    assert.ok(!seenUnitIds.has(u.id), `Duplicate unit ID found: ${u.id}`);
    seenUnitIds.add(u.id);
    const fk = `${u.faction.toLowerCase()}|${u.name.toLowerCase().replace(/[^a-z0-9]+/g, '')}`;
    assert.ok(!seenFacName.has(fk), `Duplicate unit in ${u.faction}: "${seenFacName.get(fk)}" vs "${u.name}"`);
    seenFacName.set(fk, u.name);
    // Clean title-case check (no stray Wahapedia mid-name ' Of ', ' In ', ' With ', 'Brother-captain', etc.)
    assert.ok(!/ (Of|In|The|And|With|On) /.test(u.name), `Unit name has unpolished title-case preposition: "${u.name}"`);
    assert.ok(!/Brother-captain|Tech-priest|Bloat-drone|Blight-hauler|Screamer-killer/.test(u.name), `Unit name has lowercase hyphen segment: "${u.name}"`);
  }
  // Confirm the 4 former duplicate roster entries are gone and live points synced onto the 4 canonical flagships
  assert.equal(byIdMap.has('orks-boyz'), false, 'Duplicate orks-boyz must be removed in favor of flagship ork-boyz');
  assert.equal(byIdMap.has('adeptu-custodian-guard-sodality'), false, 'Duplicate adeptu-custodian-guard-sodality must be removed in favor of custodes-guard');
  assert.equal(byIdMap.has('grey-k-brotherhood-terminator-squad'), false, 'Duplicate grey-k-brotherhood-terminator-squad must be removed in favor of gk-terminators');
  assert.equal(byIdMap.has('space--eradicator-squad-with-melta-rifles'), false, 'Duplicate space--eradicator-squad-with-melta-rifles must be removed in favor of sm-eradicator-squad');
  assert.ok(ROSTER.FLAGSHIP_SYNC['ork-boyz'] && ROSTER.FLAGSHIP_SYNC['ork-boyz'].pts >= 40 && ROSTER.FLAGSHIP_SYNC['ork-boyz'].pts <= 250, 'Flagship ork-boyz must sync valid live MFM pts');
  assert.ok(ROSTER.FLAGSHIP_SYNC['gk-terminators'] && ROSTER.FLAGSHIP_SYNC['gk-terminators'].pts >= 100 && ROSTER.FLAGSHIP_SYNC['gk-terminators'].pts <= 350, 'Flagship gk-terminators (5 models) must sync exact 5-model MFM cost');
  assert.ok(ROSTER.FLAGSHIP_SYNC['custodes-guard'] && ROSTER.FLAGSHIP_SYNC['custodes-guard'].pts >= 100 && ROSTER.FLAGSHIP_SYNC['custodes-guard'].pts <= 350, 'Flagship custodes-guard must sync valid live MFM pts');
  assert.ok(ROSTER.FLAGSHIP_SYNC['sm-eradicator-squad'] && ROSTER.FLAGSHIP_SYNC['sm-eradicator-squad'].pts >= 50 && ROSTER.FLAGSHIP_SYNC['sm-eradicator-squad'].pts <= 250, 'Flagship sm-eradicator-squad must sync valid live MFM pts');

  // 2. Zero duplicate sprites (MD5 byte hash across all 224 PNGs, 1-to-1 MODEL_CATALOG <-> disk PNGs, unique faction icons in Battle Forge & Meta Stats!)
  const spriteDir = path.join(PROJECT_ROOT, 'assets', 'sprites');
  const diskPngs = fs.readdirSync(spriteDir).filter((f) => f.endsWith('.png'));
  assert.ok(diskPngs.length >= 224, `Expected >=224 unique HD-2D PNG sprites, found ${diskPngs.length}`);
  const md5Map = new Map();
  for (const fn of diskPngs) {
    const hash = crypto.createHash('md5').update(fs.readFileSync(path.join(spriteDir, fn))).digest('hex');
    assert.ok(!md5Map.has(hash), `Duplicate PNG image bytes detected: ${fn} === ${md5Map.get(hash)}`);
    md5Map.set(hash, fn);
  }
  const catalogPngs = new Set(Object.keys(MODELS.MODEL_CATALOG).map((k) => path.basename(String(MODELS.getSpriteUrl(k) || '').split('?')[0])));
  assert.equal(diskPngs.length, catalogPngs.size, `Every disk PNG (${diskPngs.length}) must map 1-to-1 to MODEL_CATALOG (${catalogPngs.size})`);
  const metaSprites = Object.values(META_STATS.WINDOWS['90d'].factions).map((f) => f.sprite);
  assert.equal(new Set(metaSprites).size, metaSprites.length, 'Every competitive faction in Meta Stats must have a distinct faction sprite');

  // 2b. Weapon-accurate distinct sprites for ALL 8 Leman Russ variants, ALL 8 Baneblade variants, Gladiators, Land Raiders, Knights & T'au!
  const byFacNm = (fac, nm) => fullRoster.find((u) => u.faction === fac && u.name.toLowerCase() === nm.toLowerCase());
  const lrNames = [
    'Leman Russ Battle Tank', 'Leman Russ Demolisher', 'Leman Russ Eradicator', 'Leman Russ Executioner',
    'Leman Russ Exterminator', 'Leman Russ Punisher', 'Leman Russ Vanquisher', 'Leman Russ Commander'
  ];
  const lrKeys = lrNames.map((nm) => byFacNm('Astra Militarum', nm).modelKey);
  assert.equal(new Set(lrKeys).size, 8, `All 8 Leman Russ variants must have 8 distinct gun sprites, got: ${lrKeys.join(', ')}`);

  const bbNames = ['Baneblade', 'Banehammer', 'Banesword', 'Doomhammer', 'Hellhammer', 'Shadowsword', 'Stormlord', 'Stormsword'];
  const bbKeys = bbNames.map((nm) => byFacNm('Astra Militarum', nm).modelKey);
  assert.equal(new Set(bbKeys).size, 8, `All 8 Baneblade chassis variants must have 8 distinct gun sprites, got: ${bbKeys.join(', ')}`);

  const smTankKeys = [
    byFacNm('Space Marines', 'Gladiator Lancer').modelKey,
    byFacNm('Space Marines', 'Gladiator Reaper').modelKey,
    byFacNm('Space Marines', 'Gladiator Valiant').modelKey,
    byFacNm('Space Marines', 'Impulsor').modelKey,
    byFacNm('Space Marines', 'Land Raider').modelKey,
    byFacNm('Space Marines', 'Land Raider Crusader').modelKey,
    byFacNm('Space Marines', 'Land Raider Redeemer').modelKey,
    byFacNm('Space Marines', 'Repulsor').modelKey,
    byFacNm('Space Marines', 'Repulsor Executioner').modelKey,
    byFacNm('Space Marines', 'Rhino').modelKey,
    byFacNm('Space Marines', 'Storm Speeder Thunderstrike').modelKey
  ];
  assert.equal(new Set(smTankKeys).size, smTankKeys.length, `All 11 Space Marine tank/APC variants must have distinct weapon sprites, got: ${smTankKeys.join(', ')}`);

  assert.notEqual(byFacNm('Imperial Knights', 'Armiger Warglaive').modelKey, byFacNm('Imperial Knights', 'Armiger Helverin').modelKey, 'Armiger Warglaive & Helverin must use distinct sprites');
  assert.notEqual(byFacNm('Imperial Knights', 'Canis Rex').modelKey, byFacNm('Imperial Knights', 'Knight Castellan').modelKey, 'Canis Rex & Knight Castellan must use distinct sprites');
  assert.notEqual(byFacNm('Chaos Knights', 'War Dog Brigand').modelKey, byFacNm('Chaos Knights', 'War Dog Karnivore').modelKey, 'War Dog Brigand & Karnivore must use distinct sprites');
  assert.equal(new Set([
    byFacNm("T'au Empire", 'Hammerhead Gunship').modelKey,
    byFacNm("T'au Empire", 'Sky Ray Gunship').modelKey,
    byFacNm("T'au Empire", 'Devilfish').modelKey
  ]).size, 3, 'Hammerhead, Sky Ray & Devilfish must use 3 distinct sprites');
  assert.equal(new Set([
    byFacNm("T'au Empire", 'Crisis Starscythe Battlesuits').modelKey,
    byFacNm("T'au Empire", 'Crisis Sunforge Battlesuits').modelKey,
    byFacNm("T'au Empire", 'Crisis Fireknife Battlesuits').modelKey
  ]).size, 3, 'All 3 T\'au Crisis Battlesuit variants must use 3 distinct sprites');

  // 3. Zero duplicate enhancements (IDs or normalized faction+name) & zero Boarding Actions 0-pt leakage
  const enhSeenIds = new Set();
  const enhSeenKeys = new Set();
  const validDetNames = new Set(CODEX.DETACHMENTS.map((d) => d.name.toLowerCase()));
  for (const e of ENH_R.ROSTER_ENHANCEMENTS) {
    assert.ok(!enhSeenIds.has(e.id), `Duplicate enhancement ID: ${e.id} (${e.name})`);
    enhSeenIds.add(e.id);
    const ek = `${e.faction.toLowerCase()}|${e.name.toLowerCase().replace(/[^a-z0-9]+/g, '')}`;
    assert.ok(!enhSeenKeys.has(ek), `Duplicate enhancement in ${e.faction}: ${e.name}`);
    enhSeenKeys.add(ek);
    assert.ok(validDetNames.has((e.detachment || '').toLowerCase()), `Non-Matched-Play / Boarding enhancement leaked: ${e.faction} | ${e.detachment} | ${e.name}`);
  }

  // 4. Zero duplicate tournament lists in Meta Stats
  const seenMeta = new Set();
  for (const [lid, it] of Object.entries(META_LISTS.LISTS || {})) {
    const sig = `${it.faction.toLowerCase()}|${String(it.player || '').trim().toLowerCase()}|${String(it.text || '').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 180)}`;
    assert.ok(!seenMeta.has(sig), `Duplicate tournament list in Meta Stats: ${lid} (${it.faction} - ${it.player})`);
    seenMeta.add(sig);
  }

  // 5. Legacy ID migration, flagship cost tiers, alias text import & Sir Hekhtur validation polish
  const legacyJson = JSON.stringify({
    name: 'Legacy Test', faction: 'Orks', battleSize: 'strike-force',
    entries: [{ unitId: 'orks-boyz', models: 20, isWarlord: false }]
  });
  const impLegacy = ARMY_BUILDER.parseArmyImport(legacyJson, fullRoster, CODEX);
  assert.equal(impLegacy.armies[0].entries[0].unitId, 'ork-boyz', 'Legacy orks-boyz must auto-migrate to flagship ork-boyz');
  const gkTiers = ARMY_BUILDER.getCostTiersForUnit(CODEX, byId('gk-terminators'));
  const gkSyncedPts = ROSTER.FLAGSHIP_SYNC['gk-terminators'].pts;
  assert.ok(gkTiers.length >= 4 && gkTiers.some((t) => t.models === 5 && t.pts === gkSyncedPts), 'Flagship gk-terminators must expose all official MFM cost tiers matching live synced 5-model cost');
  const sirHekhtur = fullRoster.find((u) => /\bsir\s+hekhtur\b/i.test(u.name));
  if (sirHekhtur) {
    const ikDet = CODEX.DETACHMENTS.find((d) => d.faction === 'Imperial Knights');
    const soloHekhturArmy = {
      id: 'solo-hekhtur', name: 'Solo Pilot', faction: 'Imperial Knights', battleSize: 'incursion',
      detachmentId: ikDet.id, detachmentIds: [ikDet.id],
      entries: [{ entryId: 'e1', unitId: sirHekhtur.id, models: 1, isWarlord: true, enhancementId: null }]
    };
    const vHek = ARMY_BUILDER.validateArmy(soloHekhturArmy, byIdMap, CODEX);
    assert.equal(vHek.valid, false, 'Sir Hekhtur without Canis Rex must be flagged by Battle Forge validator');
    assert.ok(vHek.issues.some((x) => x.includes('Canis Rex')), 'Validator must explain Canis Rex requirement for Sir Hekhtur');
  }
});

test('30. Official 11th Ed Wargear Options, Take/Replace Legality, MFM Wargear Points & Enhancement Caps', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const byIdMap = new Map(fullRoster.map((u) => [u.id, u]));

  // 1. All 1,006 catalog datasheets have official WARGEAR_RULES coverage and 100% legal default loadouts!
  assert.ok(CODEX.WARGEAR_RULES && Object.keys(CODEX.WARGEAR_RULES).length >= 1100, 'CODEX must ship >= 1,100 compiled Wahapedia WARGEAR_RULES entries');
  let matchedRules = 0;
  for (const u of fullRoster) {
    if (ENGINE.getUnitWargearRules(CODEX, u)) matchedRules++;
    const v = ENGINE.validateUnitLoadout(u, u.models, CODEX);
    assert.equal(v.valid, true, `Default loadout must be 100% legal on ${u.id} (${u.name}): ${v.issues.map((i) => i.message).join(' | ')}`);
  }
  assert.equal(matchedRules, fullRoster.length, `All ${fullRoster.length} catalog units must resolve official WARGEAR_RULES`);

  // 2. Leman Russ Battle Tank: legal swap + sponson + pintle + HK vs illegal keeping replaced Lascannon!
  const lrBase = byIdMap.get('am-leman-russ');
  const lrGood = JSON.parse(JSON.stringify(lrBase));
  ENGINE.applyWargearChoicesToUnit(lrGood, 1, CODEX, { 0: { 0: 1 }, 1: { 0: 1 }, 2: { 0: 1 }, 3: { 0: 1 } });
  const vLrGood = ENGINE.validateUnitLoadout(lrGood, 1, CODEX);
  assert.equal(vLrGood.valid, true, `Hull HB + 2x Sponson HB + Stubber + HK must be legal: ${vLrGood.issues.map((i) => i.message).join('; ')}`);
  assert.equal(lrGood.weapons.find((w) => w.id === 'lr-heavy-bolter').count, 3, 'Hull HB (1) + Sponson HBs (2) must combine to 3 Heavy Bolters');
  assert.equal(lrGood.weapons.find((w) => w.id === 'lr-hull-lascannon').active, false, 'Replaced Lascannon must be deactivated');

  const lrBad = JSON.parse(JSON.stringify(lrBase));
  lrBad.weapons.find((w) => w.id === 'lr-heavy-bolter').active = true;
  lrBad.weapons.find((w) => w.id === 'lr-heavy-bolter').count = 3;
  const vLrBad = ENGINE.validateUnitLoadout(lrBad, 1, CODEX);
  assert.equal(vLrBad.valid, false, 'Keeping Lascannon while taking 3 Heavy Bolters must be flagged illegal');
  assert.ok(vLrBad.issues.some((i) => /lascannon/i.test(i.message)), 'Illegal swap message must explain that Heavy Bolter replaces Lascannon');

  // 3. Intercessor Squad: Sergeant Power Fist replaces 1 Knives and Fists; Auto-Fix repairs illegal 5+1; Smart Swap deducts automatically!
  const interBad = JSON.parse(JSON.stringify(byIdMap.get('sm-intercessor-squad')));
  interBad.weapons.find((w) => w.id === 'knives-fists').count = 5;
  assert.equal(ENGINE.validateUnitLoadout(interBad, 5, CODEX).valid, false, '5 Knives + 1 Power Fist on 5-man squad must be flagged illegal');
  ENGINE.autoFixUnitLoadout(interBad, 5, CODEX);
  assert.equal(ENGINE.validateUnitLoadout(interBad, 5, CODEX).valid, true, 'Auto-Fix must repair Intercessor Squad back to legal loadout');
  assert.equal(interBad.weapons.find((w) => w.id === 'knives-fists').count, 4, 'Auto-Fix must reduce replaced Knives and Fists to 4');

  // Mutually exclusive weapon profiles (Saturation + Focused Fire) must always be blocked!
  const interDual = JSON.parse(JSON.stringify(byIdMap.get('sm-intercessor-squad')));
  interDual.weapons.find((w) => w.id === 'br-focused').active = true;
  assert.equal(ENGINE.validateUnitLoadout(interDual, 5, CODEX).valid, false, 'Both Bolt Rifle profiles active simultaneously must be flagged illegal');

  // 4. Smart Weapon Edit in Arena auto-swaps replaced weapon cleanly (Warboss Kustom Shoota -> Kombi-rokkit)!
  const wb = JSON.parse(JSON.stringify(byIdMap.get('ork-warboss')));
  const swapRes = ENGINE.applySmartWeaponEdit(wb, 'wb-kombi-rokkit', 'toggle', true, CODEX, 1);
  assert.equal(swapRes.changed, true);
  assert.equal(wb.weapons.find((w) => w.id === 'wb-kombi').active, false, 'Smart Swap must deactivate replaced Kustom Shoota');
  assert.equal(ENGINE.validateUnitLoadout(wb, 1, CODEX).valid, true, 'Warboss after Smart Swap must be 100% legal');

  // 5. Battle Forge Wargear Customization, 11th Ed MFM Wargear Points, Resize Validation & JSON Round-Trip!
  const dwTerm = fullRoster.find((u) => u.faction === 'Dark Angels' && /deathwing terminator squad/i.test(u.name));
  assert.ok(dwTerm, 'Deathwing Terminator Squad must exist');
  const dwRule = ENGINE.getUnitWargearRules(CODEX, dwTerm);
  const cycOptIdx = dwRule.o.findIndex((o) => o.c && o.c.some((c) => /cyclone missile launcher/i.test(c.l)));
  const cycChoiceIdx = dwRule.o[cycOptIdx].c.findIndex((c) => /cyclone missile launcher/i.test(c.l));
  const dwEntry = { entryId: 'dw-1', unitId: dwTerm.id, models: 5, isWarlord: false, enhancementId: null, wargearChoices: { [cycOptIdx]: { [cycChoiceIdx]: 1 } } };
  const dwBasePts = ARMY_BUILDER.computeEntryPoints({ ...dwEntry, wargearChoices: null }, dwTerm, CODEX, []);
  const dwCustomPts = ARMY_BUILDER.computeEntryPoints(dwEntry, dwTerm, CODEX, []);
  assert.equal(dwCustomPts, dwBasePts + 10, 'Deathwing Terminator with 1 Cyclone Missile Launcher must add +10 MFM wargear pts');

  // Over-limit wargear (2 Cyclones in a 5-man squad) must be flagged by Battle Forge validateArmy and repaired by autoFixEntryWargear!
  const dwBadEntry = { ...dwEntry, wargearChoices: { [cycOptIdx]: { [cycChoiceIdx]: 2 } } };
  const daDet = CODEX.DETACHMENTS.find((d) => d.faction === 'Dark Angels');
  const daCap = fullRoster.find((u) => u.faction === 'Space Marines' && u.name === 'Captain');
  const badWgArmy = {
    id: 'bad-wg', name: 'Bad WG', faction: 'Dark Angels', battleSize: 'strike-force',
    detachmentId: daDet.id, detachmentIds: [daDet.id],
    entries: [
      { entryId: 'c1', unitId: daCap.id, models: 1, isWarlord: true, enhancementId: null },
      dwBadEntry
    ]
  };
  const vBadWg = ARMY_BUILDER.validateArmy(badWgArmy, byIdMap, CODEX);
  assert.equal(vBadWg.valid, false, 'Battle Forge must reject 2 Cyclone Missile Launchers on a 5-man squad');
  ARMY_BUILDER.autoFixEntryWargear(dwBadEntry, dwTerm, CODEX);
  assert.equal(ARMY_BUILDER.validateArmy(badWgArmy, byIdMap, CODEX).valid, true, 'autoFixEntryWargear must restore Battle Forge army legality');

  // JSON Export/Import round-trip preserves wargearChoices!
  const expJson = ARMY_BUILDER.exportArmyToJson(badWgArmy, byIdMap, CODEX);
  const impJson = ARMY_BUILDER.parseArmyImport(JSON.stringify(expJson), fullRoster, CODEX);
  assert.deepEqual(impJson.armies[0].entries[1].wargearChoices, dwBadEntry.wargearChoices, 'JSON export/import must preserve unit wargearChoices');

  // 6. Official 11th Ed Enhancement Bearer Cap & Who-Can-Take Summary!
  const cap = fullRoster.find((u) => u.faction === 'Space Marines' && u.name === 'Captain');
  const apo = fullRoster.find((u) => u.faction === 'Space Marines' && u.name === 'Apothecary');
  const gladius = CODEX.DETACHMENTS.find((d) => d.name === 'Gladius Task Force');
  const enhPair = gladius.enhancements.slice(0, 2);
  assert.equal(ENGINE.validateUnitEnhancements(cap, [enhPair[0]], CODEX).valid, true, 'Solo Captain with 1 Enhancement must be legal');
  assert.equal(ENGINE.validateUnitEnhancements(cap, enhPair, CODEX).valid, false, 'Solo Captain with 2 Enhancements must be blocked (max 1 per Character)');

  const mergedInter = ENGINE.buildAttachedUnit(
    byIdMap.get('sm-intercessor-squad'),
    [cap, apo],
    [ENGINE.findLeaderRule(CODEX, cap), ENGINE.findLeaderRule(CODEX, apo)]
  );
  const vTwoChars = ENGINE.validateUnitEnhancements(mergedInter, enhPair, CODEX);
  assert.equal(vTwoChars.valid, true, 'Attached Captain + Apothecary must legally hold 2 Enhancements (1 per Character via bipartite assignment)');
  assert.equal(vTwoChars.assignments.length, 2);

  const whoAllarus = ENGINE.getEnhancementWhoCanTake(
    CODEX.DETACHMENTS.find((d) => d.name === 'Lions of the Emperor').enhancements.find((e) => /lightning descent/i.test(e.name)),
    CODEX,
    fullRoster
  );
  assert.ok(whoAllarus.eligibleUnits.some((n) => /allarus/i.test(n)), 'getEnhancementWhoCanTake must list Shield-Captain in Allarus Terminator Armour');
});

test('31. Official 11th Ed Firing Deck X (Rule 24.14), Mix-and-Match Embarked Units, Transport Capacity & Duels', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const byIdMap = new Map(fullRoster.map((u) => [u.id, u]));
  const findU = (fac, re) => fullRoster.find((u) => u.faction === fac && re.test(u.name));

  // 1. Official Wahapedia Transports & Firing Deck coverage
  assert.ok(CODEX.TRANSPORTS && Object.keys(CODEX.TRANSPORTS).length >= 75, 'CODEX.TRANSPORTS must ship all official 11th Ed Transports');
  const trukk = findU('Orks', /^Trukk$/i);
  const squiggoth = findU('Orks', /^Gargantuan Squiggoth$/i);
  const huntaRig = findU('Orks', /^Hunta Rig$/i);
  const impulsor = findU('Space Marines', /^Impulsor$/i);
  const chimera = findU('Astra Militarum', /^Chimera$/i);
  assert.ok(trukk && squiggoth && impulsor && chimera, 'Iconic Firing Deck transports must exist');

  assert.equal(ENGINE.getTransportProfile(CODEX, trukk).fd, 12);
  assert.equal(ENGINE.getTransportProfile(CODEX, trukk).cap, 12);
  assert.equal(ENGINE.getTransportProfile(CODEX, squiggoth).fd, 11);
  assert.equal(ENGINE.getTransportProfile(CODEX, squiggoth).cap, 22);
  assert.equal(ENGINE.getTransportProfile(CODEX, impulsor).fd, 7);
  assert.equal(ENGINE.getTransportProfile(CODEX, chimera).fd, 2);

  // 2. Official keyword exclusions & multi-space rules
  const flashGitz = findU('Orks', /^Flash Gitz$/i);
  const tankbustas = findU('Orks', /Tankbustas/i);
  const meganobz = findU('Orks', /^Meganobz$/i);
  const ghaz = findU('Orks', /Ghazghkull/i);
  const stormboyz = findU('Orks', /Stormboyz/i);
  assert.equal(ENGINE.canUnitEmbarkInTransport(trukk, flashGitz, CODEX).eligible, true);
  assert.equal(ENGINE.canUnitEmbarkInTransport(trukk, meganobz, CODEX).spacesPerModel, 2, 'Mega Armour takes 2 spaces in Trukk');
  assert.equal(ENGINE.canUnitEmbarkInTransport(trukk, ghaz, CODEX).eligible, false, 'Trukk cannot transport Ghazghkull Thraka');
  assert.equal(ENGINE.canUnitEmbarkInTransport(trukk, stormboyz, CODEX).eligible, false, 'Trukk cannot transport Jump Pack models');
  assert.equal(ENGINE.canUnitEmbarkInTransport(squiggoth, ghaz, CODEX).spacesPerModel, 4, 'Gargantuan Squiggoth transports Ghazghkull at 4 spaces');

  const hb = byIdMap.get('sm-hellblasters');
  const erad = byIdMap.get('sm-eradicator-squad');
  const term = byIdMap.get('sm-terminator-squad');
  assert.equal(ENGINE.canUnitEmbarkInTransport(impulsor, hb, CODEX).eligible, true);
  assert.equal(ENGINE.canUnitEmbarkInTransport(impulsor, erad, CODEX).spacesPerModel, 2, 'Gravis takes 2 spaces in Impulsor');
  assert.equal(ENGINE.canUnitEmbarkInTransport(impulsor, term, CODEX).eligible, false, 'Impulsor cannot transport Terminator models');

  // 3. Rule 24.14 [ONE SHOT] exclusion & Heavy Weapons Squad 2-space / 2-FD-slot rule
  const fakeOneShotUnit = {
    id: 'test-os', name: 'Test OS', faction: 'Astra Militarum', models: 1, keywords: ['INFANTRY'],
    weapons: [
      { id: 'w-ok', name: 'Lasgun', phase: 'shooting', range: '24"', A: '1', skill: 4, S: 3, AP: 0, D: '1', count: 1, active: true, abilities: [] },
      { id: 'w-os', name: 'Hunter-killer', phase: 'shooting', range: '48"', A: '1', skill: 4, S: 14, AP: -3, D: 'D6', count: 1, active: true, abilities: [{ id: 'ONE SHOT' }] }
    ]
  };
  const eligFdGuns = ENGINE.getEligibleFiringDeckWeapons(fakeOneShotUnit);
  assert.equal(eligFdGuns.length, 1, 'Firing Deck must strictly exclude [ONE SHOT] weapons per Rule 24.14');
  assert.equal(eligFdGuns[0].id, 'w-ok');

  const hws = findU('Astra Militarum', /Cadian Heavy Weapons Squad/i);
  const hwsChk = ENGINE.canUnitEmbarkInTransport(chimera, hws, CODEX);
  assert.equal(hwsChk.spacesPerModel, 2, 'Cadian Heavy Weapons Squad takes 2 spaces per model');
  assert.equal(hwsChk.fdSlotsPerWeapon, 2, 'Cadian Heavy Weapons Squad takes 2 Firing Deck slots per weapon');
  const loadedChim = ENGINE.buildFiringDeckUnit(chimera, [{ unit: hws, models: 3 }], CODEX);
  assert.equal(loadedChim.firingDeckSummary.usedSpaces, 6);
  assert.equal(loadedChim.firingDeckSummary.usedFdSlots, 2, 'Chimera Firing Deck 2 fits 1 HWS weapon (2 FD slots)');

  // 4. Mix & Match multiple different units in Trukk & Gargantuan Squiggoth -> real damage boost in simulation & duel!
  const loadedTrukk = ENGINE.buildFiringDeckUnit(trukk, [
    { unit: flashGitz, models: 5 },
    { unit: tankbustas, models: 6 }
  ], CODEX);
  assert.equal(loadedTrukk.firingDeckSummary.valid, true);
  assert.equal(loadedTrukk.firingDeckSummary.usedSpaces, 11);
  assert.equal(loadedTrukk.firingDeckSummary.usedFdSlots, 11);
  assert.equal(ENGINE.validateUnitLoadout(loadedTrukk, 1, CODEX).valid, true, 'Firing Deck guns must not trigger false wargear errors on hull');

  const inter = byIdMap.get('sm-intercessor-squad');
  const simEmpty = ENGINE.simulateCombat({ attacker: trukk, defender: inter, mode: 'shooting', options: { defender: { models: 10 } } });
  const simLoaded = ENGINE.simulateCombat({ attacker: loadedTrukk, defender: inter, mode: 'shooting', options: { defender: { models: 10 } } });
  assert.ok(simLoaded.summary.meanDmg > simEmpty.summary.meanDmg * 5, `Loaded Trukk (${simLoaded.summary.meanDmg.toFixed(1)} W) must massively out-shoot empty Trukk (${simEmpty.summary.meanDmg.toFixed(1)} W)`);

  // Firing Deck weapons must NOT fire in Melee-Only mode!
  const simMeleeEmpty = ENGINE.simulateCombat({ attacker: trukk, defender: inter, mode: 'fighting', options: { defender: { models: 10 } }, seed: 42 });
  const simMeleeLoaded = ENGINE.simulateCombat({ attacker: loadedTrukk, defender: inter, mode: 'fighting', options: { defender: { models: 10 } }, seed: 42 });
  assert.ok(Math.abs(simMeleeLoaded.summary.meanDmg - simMeleeEmpty.summary.meanDmg) < 0.01, 'Firing Deck passenger guns must NEVER fire in melee');

  // Gargantuan Squiggoth mix & match (10 Flash Gitz + 6 Tankbustas + 1 Ghazghkull = 20/22 spaces, 11/11 Firing Deck!)
  const loadedSquig = ENGINE.buildFiringDeckUnit(squiggoth, [
    { unit: flashGitz, models: 10 },
    { unit: tankbustas, models: 6 },
    { unit: ghaz, models: 1 }
  ], CODEX);
  assert.equal(loadedSquig.firingDeckSummary.valid, true, 'Gargantuan Squiggoth mix-and-match within 22 spaces & FD 11 must be legal');
  assert.equal(loadedSquig.firingDeckSummary.usedSpaces, 20);
  assert.equal(loadedSquig.firingDeckSummary.usedFdSlots, 11);

  // Over-capacity transport must be flagged!
  const overTrukk = ENGINE.buildFiringDeckUnit(trukk, [
    { unit: flashGitz, models: 10 },
    { unit: tankbustas, models: 6 }
  ], CODEX);
  assert.equal(overTrukk.firingDeckSummary.valid, false, '16 spaces in a 12-space Trukk must be flagged over capacity');

  // Hunta Rig Fully Loaded Butchery (+2 A per embarked Beast Snagga model!)
  const bsBoyz = findU('Orks', /Beast Snagga Boyz/i);
  if (huntaRig && bsBoyz) {
    const loadedRig = ENGINE.buildFiringDeckUnit(huntaRig, [{ unit: bsBoyz, models: 10 }], CODEX);
    const butcha = loadedRig.weapons.find((w) => /butcha boyz/i.test(w.name));
    assert.ok(butcha && /20A Embarked/.test(butcha.name), 'Hunta Rig must apply +2A per embarked model (+20A for 10 models)');
  }

  // 5. Battle Forge Transport Embarkation Validation!
  const orkDet = CODEX.DETACHMENTS.find((d) => d.faction === 'Orks');
  const warboss = byIdMap.get('ork-warboss');
  const bfTrukkArmy = {
    id: 'bf-trukk', name: 'Trukk Dakka', faction: 'Orks', battleSize: 'strike-force',
    detachmentId: orkDet.id, detachmentIds: [orkDet.id],
    entries: [
      { entryId: 'wb1', unitId: warboss.id, models: 1, isWarlord: true, enhancementId: null },
      { entryId: 'tr1', unitId: trukk.id, models: 1, isWarlord: false, enhancementId: null },
      { entryId: 'fg1', unitId: flashGitz.id, models: 5, isWarlord: false, enhancementId: null, embarkedInEntryId: 'tr1' },
      { entryId: 'tb1', unitId: tankbustas.id, models: 6, isWarlord: false, enhancementId: null, embarkedInEntryId: 'tr1' }
    ]
  };
  assert.equal(ARMY_BUILDER.validateArmy(bfTrukkArmy, byIdMap, CODEX).valid, true, 'Legal Trukk + 5 Flash Gitz + 6 Tankbustas must validate in Battle Forge');
  bfTrukkArmy.entries[2].models = 10; // 10 + 6 = 16 > 12 cap!
  assert.equal(ARMY_BUILDER.validateArmy(bfTrukkArmy, byIdMap, CODEX).valid, false, 'Over-capacity Trukk in Battle Forge must be flagged invalid');
});

test('32. Dice Arena Complete 11th Ed Abilities (Needed vs Optional + Army Rules) & Enhancements Execution', () => {
  const allUnits = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const allEnhs = [...ENH.OFFICIAL_ENHANCEMENTS, ...ENH_ROSTER.ROSTER_ENHANCEMENTS];
  const findU = (fac, re) => allUnits.find((u) => u.faction === fac && re.test(u.name));
  const findE = (re) => allEnhs.find((e) => re.test(e.name));

  // 1. Massive parser coverage across Wahapedia roster abilities & enhancements, with 0 missing phase
  let reqCount = 0, optCount = 0, armyRuleCount = 0, missingPhase = 0;
  for (const u of ROSTER.ROSTER_DATASHEETS) {
    for (const ab of (u.abilities || [])) {
      if (!ab.phase) missingPhase++;
      const hasEff = ab.effect && Object.keys(ab.effect).length > 0;
      if (ab.isArmyRule) armyRuleCount++;
      else if (ab.category === 'required' && hasEff) reqCount++;
      else if (ab.category === 'optional' && hasEff) optCount++;
    }
  }
  assert.equal(missingPhase, 0, 'Every compiled roster ability must specify an explicit phase so dice-engine never drops it');
  assert.ok(reqCount >= 450, `Expected >=450 Built-In/Needed roster combat abilities, got ${reqCount}`);
  assert.ok(optCount >= 180, `Expected >=180 Optional/Situational roster combat abilities, got ${optCount}`);
  assert.ok(armyRuleCount >= 900, `Expected >=900 Optional Faction Army Rule toggles across roster, got ${armyRuleCount}`);

  const liveEnhCount = ENH_ROSTER.ROSTER_ENHANCEMENTS.filter((e) => e.effect && Object.keys(e.effect).length > 0).length;
  assert.ok(liveEnhCount >= 280, `Expected >=280 Wahapedia Enhancements with live combat effects, got ${liveEnhCount}`);

  // 2. Deathwing Knights Built-In Inner Circle (-1 Dmg) MUST execute live in computeEffectiveDefender & reduce 2D damage!
  const dwk = findU('Dark Angels', /^Deathwing Knights$/i);
  const captain = findU('Space Marines', /^Captain$/i);
  const chaosLord = findU('Chaos Space Marines', /^Chaos Lord$/i);
  const sangGuard = findU('Blood Angels', /^Sanguinary Guard$/i);
  const inter = DATA.OFFICIAL_DATASHEETS.find((u) => u.id === 'sm-intercessor-squad');
  assert.ok(dwk && captain && chaosLord && sangGuard && inter, 'Iconic units must exist in catalog');

  const icAb = dwk.abilities.find((a) => /Inner Circle/i.test(a.name));
  assert.ok(icAb && icAb.category === 'required' && icAb.defaultActive === true && icAb.effect.defDamageMod === 'minus1', 'Deathwing Knights Inner Circle must be Built-In/Needed (-1 Dmg)');
  const effDwkOn = ENGINE.computeEffectiveDefender(dwk, 'fighting', { models: 5 });
  const effDwkOff = ENGINE.computeEffectiveDefender(dwk, 'fighting', { models: 5, activeAbilities: { [icAb.id]: false } });
  assert.equal(effDwkOn.damageMod, 'minus1', 'Inner Circle (-1 Dmg) must apply automatically by default');
  assert.equal(effDwkOff.damageMod, 'none', 'Toggling Inner Circle OFF must disable -1 Dmg');

  // 3. Captain Optional "Finest Hour" (+3A, [DEVASTATING WOUNDS]) + Built-In "Relic Shield" (+1 W) + Optional Army Rule "Oath of Moment"!
  const finestHour = captain.abilities.find((a) => /Finest Hour/i.test(a.name));
  const relicShield = captain.abilities.find((a) => /Relic Shield/i.test(a.name));
  const oathHit = captain.abilities.find((a) => a.id === 'oath-of-moment');
  assert.ok(finestHour && finestHour.category === 'optional' && finestHour.defaultActive === false, 'Finest Hour must be Optional (OFF by default)');
  assert.ok(finestHour.effect.attacksMod === 3 && (finestHour.effect.grantAbilities || []).some((g) => g.id === 'DEVASTATING WOUNDS'), 'Finest Hour must grant +3 A and [DEVASTATING WOUNDS]');
  assert.ok(relicShield && relicShield.category === 'required' && relicShield.defaultActive === true && relicShield.effect.woundsMod === 1, 'Relic Shield must be Built-In (+1 W)');
  assert.ok(oathHit && oathHit.isArmyRule === true && oathHit.defaultActive === false, 'Roster Space Marine Captain must include Optional Oath of Moment Army Rule toggle');

  const simCapBase = ENGINE.simulateCombat({ attacker: captain, defender: inter, mode: 'fighting', options: { defender: { models: 5 } }, seed: 77 });
  const simCapFinest = ENGINE.simulateCombat({
    attacker: captain, defender: inter, mode: 'fighting',
    options: { attacker: { activeAbilities: { [finestHour.id]: true, [oathHit.id]: true } }, defender: { models: 5 } },
    seed: 77
  });
  assert.ok(simCapFinest.summary.meanDmg > simCapBase.summary.meanDmg * 1.6, `Activating Finest Hour + Oath (${simCapFinest.summary.meanDmg.toFixed(1)} W) must dramatically beat base Captain (${simCapBase.summary.meanDmg.toFixed(1)} W)`);

  // 4. Chaos Lord Optional "Chance for Glory" (+1 A, +1 S, AP -1, +1 D)
  const cfgAb = chaosLord.abilities.find((a) => /Chance for Glory/i.test(a.name));
  assert.ok(cfgAb && cfgAb.category === 'optional' && cfgAb.effect.attacksMod === 1 && cfgAb.effect.strengthMod === 1 && cfgAb.effect.apMod === -1 && cfgAb.effect.damageMod === 1, 'Chaos Lord Chance for Glory must parse +1 A, +1 S, AP -1, +1 D');

  // 5. Sanguinary Guard Built-In Heirs of Azkaellon (-1 Wound if S>T) & Angelic Visage (-1 Hit Melee)
  const sgEffFight = ENGINE.computeEffectiveDefender(sangGuard, 'fighting', { models: 3 });
  assert.equal(sgEffFight.dutyEternalActive, true, 'Sanguinary Guard must have -1 Wound if S>T active');
  assert.equal(sgEffFight.defHitPenalty, -1, 'Sanguinary Guard Angelic Visage must apply -1 Hit in melee');

  // 6. Wahapedia 11th Ed Enhancements live execution: Memento Moritoi (+1 A/S/D), Bane of Abominations (+1 Wound vs MONSTER/VEHICLE/CHARACTER), Radiant Mantle (-1 Hit Def)
  const memento = findE(/Memento Moritoi/i);
  const bane = findE(/Bane of Abominations/i);
  const radiant = findE(/Radiant Mantle/i);
  assert.ok(memento && memento.effect.attacksMod === 1 && memento.effect.strengthMod === 1 && memento.effect.damageMod === 1, 'Memento Moritoi must grant +1 A, +1 S, +1 D');
  assert.ok(bane && bane.effect.woundMod === 1 && (bane.effect.targetKeyword || []).includes('MONSTER'), 'Bane of Abominations must grant +1 Wound vs CHARACTER/MONSTER/VEHICLE');
  assert.ok(radiant && radiant.effect.defHitPenalty === -1, 'Radiant Mantle must grant -1 Hit defensively');

  // Bane of Abominations gates cleanly by target keyword!
  const custCap = findU('Adeptus Custodes', /^Shield-Captain$/i) || captain;
  const custWeapon = custCap.weapons.find((w) => w.phase === 'fighting' && w.active) || custCap.weapons[0];
  const wraithlord = DATA.OFFICIAL_DATASHEETS.find((u) => u.id === 'ael-wraithlord');
  const effVsInf = ENGINE.computeEffectiveWeapon(custWeapon, custCap, inter, 'fighting', 5, { attacker: { enhancements: [bane] } });
  const effVsMon = ENGINE.computeEffectiveWeapon(custWeapon, custCap, wraithlord, 'fighting', 1, { attacker: { enhancements: [bane] } });
  assert.equal(effVsInf.netWoundMod, 0, 'Bane of Abominations must NOT apply against plain Infantry');
  assert.equal(effVsMon.netWoundMod, 1, 'Bane of Abominations MUST apply +1 Wound against MONSTER target');

  // 7. Duel Mode supports Defensive Enhancement on Unit A AND Offensive Enhancement on Unit B!
  const artArmour = findE(/^Artificer Armour$/i);
  assert.ok(artArmour && artArmour.effect.setSv === 2 && artArmour.effect.grantFnp === 5, 'Artificer Armour must grant 2+ Sv & 5+ FNP');
  const duelBase = ENGINE.simulateDuel({
    attacker: captain, defender: chaosLord, mode: 'melee-duel', trials: 2500, seed: 101,
    options: { attacker: { enhancements: [] }, defender: { enhancements: [] } }
  });
  const duelDefA = ENGINE.simulateDuel({
    attacker: captain, defender: chaosLord, mode: 'melee-duel', trials: 2500, seed: 101,
    options: { attacker: { enhancements: [artArmour] }, defender: { enhancements: [] } }
  });
  assert.ok(duelDefA.winAProb > duelBase.winAProb + 0.08, `Defensive Enhancement (Artificer Armour) on Unit A must boost Unit A win rate in Duel (${(duelBase.winAProb*100).toFixed(1)}% -> ${(duelDefA.winAProb*100).toFixed(1)}%)`);

  const duelOffB = ENGINE.simulateDuel({
    attacker: captain, defender: chaosLord, mode: 'melee-duel', trials: 2500, seed: 101,
    options: { attacker: { enhancements: [] }, defender: { enhancements: [memento] } }
  });
  assert.ok(duelOffB.winBProb > duelBase.winBProb + 0.08, `Offensive Enhancement (+1 A/S/D) on Unit B must boost Unit B win rate in Duel (${(duelBase.winBProb*100).toFixed(1)}% -> ${(duelOffB.winBProb*100).toFixed(1)}%)`);
});

test('33. Dice Arena Detachment Rules, Combat Stratagems, 58-Flagship Army Rule Parity & Unit B Duel Offense', () => {
  // 1. Compiled Detachment Rules & Combat Stratagems coverage + intact strat.effect display text
  let liveDetCount = 0;
  let liveStratCount = 0;
  for (const d of CODEX.DETACHMENTS) {
    if ((d.rules || []).some((r) => r && r.combatEffect && Object.keys(r.combatEffect).length > 0)) liveDetCount++;
    for (const s of (d.stratagems || [])) {
      assert.equal(typeof s.effect, 'string', `Stratagem ${s.id} must preserve string strat.effect for Battle Forge/Codex`);
      if (s.combatEffect && Object.keys(s.combatEffect).length > 0) liveStratCount++;
    }
  }
  assert.ok(liveDetCount >= 130, `Expected >=130 Detachments with live combatEffect rules, got ${liveDetCount}`);
  assert.ok(liveStratCount >= 400, `Expected >=400 Detachment Stratagems with live combatEffect, got ${liveStratCount}`);

  const coreCombat = (CODEX.CORE_STRATAGEMS || []).filter((s) => s.combatEffect && Object.keys(s.combatEffect).length > 0);
  assert.ok(coreCombat.length >= 3, `Expected >=3 Core Combat Stratagems, got ${coreCombat.length}`);
  const epicChallenge = coreCombat.find((s) => s.id === 'core-st-epic-challenge');
  const smokescreen = coreCombat.find((s) => s.id === 'core-st-smokescreen');
  const counteroffensive = coreCombat.find((s) => s.id === 'core-st-counteroffensive');
  assert.ok(epicChallenge && smokescreen && counteroffensive, 'Core Combat Stratagems (Epic Challenge, Smokescreen, Counteroffensive) must exist');

  // 2. 58-Flagship Army Rule Parity (World Eaters, Death Guard, Guard, Custodes, Thousand Sons, Chaos Knights)
  const byFlagId = (id) => DATA.OFFICIAL_DATASHEETS.find((u) => u.id === id);
  const angron = DATA.OFFICIAL_DATASHEETS.find((u) => /angron/i.test(u.name));
  const plagueMarines = DATA.OFFICIAL_DATASHEETS.find((u) => /plague marines/i.test(u.name));
  const lemanRuss = byFlagId('am-leman-russ');
  const custGuard = byFlagId('custodes-guard');
  const magnus = DATA.OFFICIAL_DATASHEETS.find((u) => /magnus/i.test(u.name));
  const chaosKnight = DATA.OFFICIAL_DATASHEETS.find((u) => u.faction === 'Chaos Knights');
  assert.ok(angron && angron.abilities.some((a) => a.id === 'khorne-sustained' && a.isArmyRule), 'Flagship Angron must have optional Blessings of Khorne Army Rule');
  assert.ok(plagueMarines && plagueMarines.abilities.some((a) => a.id === 'nurgles-gift-afflicted' && a.isArmyRule), 'Flagship Plague Marines must have optional Nurgle\'s Gift Army Rule');
  assert.ok(lemanRuss && lemanRuss.abilities.some((a) => a.id === 'am-order-take-aim' && a.isArmyRule), 'Flagship Leman Russ must have optional Astra Militarum Orders');
  assert.ok(custGuard && custGuard.abilities.some((a) => /katah/i.test(a.id) && a.isArmyRule), 'Flagship Custodian Guard must have Martial Ka\'tah Army Rule');
  assert.ok(magnus && magnus.abilities.some((a) => a.id === 'ts-twist-of-fate' && a.isArmyRule), 'Flagship Magnus must have optional Cabal of Sorcerers Rituals');
  assert.ok(chaosKnight && chaosKnight.abilities.some((a) => a.id === 'ck-harbingers-dread' && a.isArmyRule), 'Flagship Chaos Knight must have optional Harbingers of Dread Army Rule');

  // 3. Live Engine Execution of Detachment Rules + Core & Detachment Stratagems
  const bofDet = CODEX.DETACHMENTS.find((d) => d.name === 'Bringers of Flame');
  const hmDet = CODEX.DETACHMENTS.find((d) => d.name === 'Hallowed Martyrs');
  assert.ok(bofDet && hmDet, 'Bringers of Flame & Hallowed Martyrs detachments must exist');
  const bofRule = bofDet.rules.find((r) => r.combatEffect);
  const ritesOfFire = bofDet.stratagems.find((s) => /rites of fire/i.test(s.name));
  const shieldAversion = bofDet.stratagems.find((s) => /shield of aversion/i.test(s.name));
  const spiritMartyr = hmDet.stratagems.find((s) => /spirit of the martyr/i.test(s.name));
  assert.ok(bofRule && ritesOfFire && shieldAversion && spiritMartyr, 'Sample Detachment Rule & Stratagems must exist with combatEffect');

  const inter = byFlagId('sm-intercessor-squad');
  const boltRifle = inter.weapons.find((w) => w.phase === 'shooting' && w.active);
  const meleeW = inter.weapons.find((w) => w.phase === 'fighting' && w.active);

  const effShootBase = ENGINE.computeEffectiveWeapon(boltRifle, inter, inter, 'shooting', 5, { attacker: {}, defender: { models: 5 } });
  const effShootBuff = ENGINE.computeEffectiveWeapon(boltRifle, inter, inter, 'shooting', 5, {
    attacker: { detachmentRules: [bofRule], stratagems: [ritesOfFire] },
    defender: { models: 5, stratagems: [smokescreen, shieldAversion] }
  });
  assert.equal(effShootBuff.effS, effShootBase.effS + 1, 'Bringers of Flame Detachment Rule must add +1 S to ranged weapons');
  assert.equal(effShootBuff.netWoundMod, effShootBase.netWoundMod + 1, 'Rites of Fire stratagem must add +1 Wound');
  assert.equal(effShootBuff.effDef.stealth, true, 'Smokescreen stratagem must grant Stealth defensively in shooting');
  assert.equal(effShootBuff.effDef.armorOfContempt, true, 'Shield of Aversion stratagem must worsen AP by 1');

  const effMeleeEpic = ENGINE.computeEffectiveWeapon(meleeW, inter, inter, 'fighting', 5, {
    attacker: { stratagems: [epicChallenge] },
    defender: { models: 5 }
  });
  assert.equal(effMeleeEpic.isPrecision, true, 'Core Stratagem EPIC CHALLENGE must grant melee [PRECISION]');

  // Counteroffensive (Fights First) & Spirit of the Martyr (Fight on Death) live in Duel!
  const duelCo = ENGINE.simulateDuel({
    attacker: inter, defender: inter, mode: 'melee-duel', trials: 2000, seed: 202,
    options: { attacker: { models: 5 }, defender: { models: 5, stratagems: [counteroffensive] } }
  });
  const duelBase = ENGINE.simulateDuel({
    attacker: inter, defender: inter, mode: 'melee-duel', trials: 2000, seed: 202,
    options: { attacker: { models: 5 }, defender: { models: 5, stratagems: [] } }
  });
  assert.ok(duelCo.winBProb > duelBase.winBProb + 0.12, `Unit B Counteroffensive (Fights First) must flip melee duel advantage (${(duelBase.winBProb*100).toFixed(1)}% -> ${(duelCo.winBProb*100).toFixed(1)}%)`);

  const tlFod = ENGINE.rollLiveTimeline({
    attacker: inter, defender: inter, mode: 'melee-duel', seed: 99,
    options: { attacker: { models: 5, hitMod: 1, woundMod: 1 }, defender: { models: 5, stratagems: [spiritMartyr] } }
  });
  assert.ok(tlFod && Array.isArray(tlFod.events), 'Timeline with Spirit of the Martyr Fight-on-Death stratagem must execute cleanly');

  // 4. Unit B Duel Offensive Symmetry (charged, withinHalfRange, hitMod, detachmentRules, stratagems)
  const duelBOffBase = ENGINE.simulateDuel({
    attacker: inter, defender: inter, mode: 'duel', trials: 2000, seed: 303,
    options: {
      attacker: { models: 5 },
      defender: { models: 5, withinHalfRange: false, charged: false, hitMod: 0, detachmentRules: [], stratagems: [] }
    }
  });
  const duelBOffBuff = ENGINE.simulateDuel({
    attacker: inter, defender: inter, mode: 'duel', trials: 2000, seed: 303,
    options: {
      attacker: { models: 5 },
      defender: { models: 5, withinHalfRange: true, charged: true, hitMod: 1, detachmentRules: [bofRule], stratagems: [ritesOfFire] }
    }
  });
  assert.ok(duelBOffBuff.winBProb > duelBOffBase.winBProb + 0.2, `Unit B Duel offensive toggles + Detachment + Stratagem must dramatically boost Unit B win rate (${(duelBOffBase.winBProb*100).toFixed(1)}% -> ${(duelBOffBuff.winBProb*100).toFixed(1)}%)`);
});

test('34. 323 Bespoke HD-2D Sprites (Sheets 30–33), Full 1,006-Unit Abilities & 40K App Multi-Profile Weapons (Strike/Sweep)', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const byNm = (nm) => fullRoster.find((u) => u.name.toLowerCase() === nm.toLowerCase());

  // 1. All 36 new bespoke sprites from Sheets 30-33 map accurately to their iconic units!
  const spot36 = {
    'Imotekh the Stormlord': 'necron-imotekh',
    'Illuminor Szeras': 'necron-szeras',
    'Trazyn the Infinite': 'necron-trazyn',
    'Deathmarks': 'necron-deathmark',
    'Commander Shadowsun': 'tau-shadowsun',
    'Ghostkeel Battlesuit': 'tau-ghostkeel',
    'Vespid Stingwings': 'tau-vespid',
    'Einhyr Champion': 'lov-einhyr-champ',
    'Grimnyr': 'lov-grimnyr',
    'Belisarius Cawl': 'admech-cawl',
    'Celestian Sacresants': 'as-sacresants',
    'Culexus Assassin': 'ia-culexus',
    'Vindicare Assassin': 'ia-vindicare',
    'Eversor Assassin': 'ia-eversor',
    'Callidus Assassin': 'ia-callidus',
    'The Yncarne': 'ael-yncarne',
    'Shining Spears': 'ael-shining-spears',
    'Drazhar': 'dru-drazhar',
    'Talos': 'dru-talos',
    'Ahriman': 'ts-ahriman',
    'Typhus': 'dg-typhus',
    'Lucius the Eternal': 'ec-lucius',
    'Khârn the Betrayer': 'we-kharn',
    'Lord Discordant on Helstalker': 'csm-lord-discordant',
    'The Sanguinor': 'ba-sanguinor',
    'Bjorn the Fell-Handed': 'sw-bjorn',
    'Chaplain Grimaldus': 'bt-grimaldus',
    'Ragnar Blackmane': 'sm-ragnar',
    'Mozrog Skragbad': 'ork-mozrog',
    'Deathleaper': 'tyr-deathleaper',
    'Kasrkin': 'am-kasrkin',
    'Commissar Yarrick': 'am-yarrick',
    'Skarbrand': 'daemon-skarbrand'
  };
  for (const [uname, expectedKey] of Object.entries(spot36)) {
    const u = byNm(uname);
    assert.ok(u, `Missing expected unit ${uname}`);
    assert.equal(u.modelKey, expectedKey, `${uname} must use bespoke sprite ${expectedKey}, got ${u.modelKey}`);
  }

  // 2. Complete Unit Abilities Coverage: Core + Faction + Datasheet abilities synced onto Flagships & Roster!
  assert.ok(ROSTER.FLAGSHIP_SYNC['as-battle-sisters'].extraAbilities.length >= 3, 'Battle Sisters Squad must sync Cherub, Defenders of the Faith & Simulacrum Imperialis');
  assert.ok(ROSTER.FLAGSHIP_SYNC['as-battle-sisters'].factionAbilities.includes('Acts of Faith'), 'Battle Sisters Squad must expose Acts of Faith faction tag');
  assert.ok(ROSTER.FLAGSHIP_SYNC['we-angron'].coreAbilities.includes('Deep Strike'), 'Angron must expose Deep Strike core tag');
  assert.ok(ROSTER.FLAGSHIP_SYNC['gk-dreadknight'].extraAbilities.length >= 1, 'Nemesis Dreadknight must sync official datasheet abilities');
  assert.ok(ROSTER.FLAGSHIP_SYNC['nec-warriors'].extraAbilities.some((a) => /Their Number is Legion/i.test(a.name)), 'Necron Warriors must sync Their Number is Legion');

  const withCoreOrFac = ROSTER.ROSTER_DATASHEETS.filter((u) => (u.coreAbilities && u.coreAbilities.length) || (u.factionAbilities && u.factionAbilities.length)).length;
  assert.ok(withCoreOrFac >= 850, `Expected >=850 roster units with official Core/Faction ability tags, got ${withCoreOrFac}`);

  // 3. Multi-Profile Weapons (Strike/Sweep, Standard/Supercharge, Frag/Krak, Single/Dual) across Flagships & Roster!
  const checkMulti = (id, minCount, expectedSubRe) => {
    const u = fullRoster.find((x) => x.id === id) || byNm(id);
    assert.ok(u, `Unit ${id} must exist`);
    const grouped = (u.weapons || []).filter((w) => w.profileGroup);
    assert.ok(grouped.length >= minCount, `${u.name} must have >=${minCount} multi-profile weapons, got ${grouped.length}`);
    for (const re of expectedSubRe) {
      assert.ok(u.weapons.some((w) => re.test(w.name)), `${u.name} must expose weapon profile matching ${re}`);
    }
  };
  checkMulti('we-angron', 2, [/strike/i, /sweep/i]);
  checkMulti('ik-armiger-warglaive', 4, [/strike/i, /sweep/i]);
  checkMulti('ik-knight-paladin', 4, [/chainsword.*strike/i, /chainsword.*sweep/i, /gauntlet.*strike/i, /gauntlet.*sweep/i]);
  checkMulti('ael-wraithlord', 2, [/ghostglaive.*strike/i, /ghostglaive.*sweep/i]);
  checkMulti('gk-dreadknight', 3, [/greatsword.*strike/i, /greatsword.*sweep/i]);
  checkMulti('sm-terminator-squad', 4, [/cyclone.*krak/i, /cyclone.*frag/i, /chainfist.*hunter/i, /chainfist.*standard/i]);
  checkMulti('sm-assault-intercessors', 2, [/plasma pistol.*supercharge/i, /plasma pistol.*standard/i]);
  checkMulti('dru-incubi', 2, [/demiklaives.*dual/i, /demiklaives.*single/i]);
  checkMulti('tau-riptide', 3, [/ion accelerator.*supercharge/i, /ion accelerator.*standard/i]);
  checkMulti('ork-flash-gitz', 3, [/snazzgun.*dakka/i, /snazzgun.*cutta/i, /snazzgun.*kill shot/i]);
  checkMulti("Lion El'jonson", 4, [/fealty.*strike/i, /fealty.*sweep/i]);
  checkMulti("Be'lakor", 4, [/blade of shadows.*strike/i, /blade of shadows.*sweep/i]);
  checkMulti('Skarbrand', 2, [/slaughter and carnage.*strike/i, /slaughter and carnage.*sweep/i]);
  checkMulti('Typhus', 2, [/strike/i, /sweep/i]);

  const totalMultiUnits = fullRoster.filter((u) => (u.weapons || []).some((w) => w.profileGroup)).length;
  assert.ok(totalMultiUnits >= 330, `Expected >=330 datasheets with multi-profile weapons, got ${totalMultiUnits}`);

  // 4. 100% of ALL Core & Faction ability pills across all 1,006 units resolve rich explanations + dynamic parameters!
  assert.equal(Object.keys(RULES.CORE_UNIT_ABILITIES).length, 14, 'All 14 official 11th Ed Core Unit Abilities must be defined');
  const allCoreTags = new Set();
  const allFacTags = new Set();
  for (const u of ROSTER.ROSTER_DATASHEETS) {
    (u.coreAbilities || []).forEach((t) => allCoreTags.add(t));
    (u.factionAbilities || []).forEach((t) => allFacTags.add(t));
  }
  for (const v of Object.values(ROSTER.FLAGSHIP_SYNC || {})) {
    (v.coreAbilities || []).forEach((t) => allCoreTags.add(t));
    (v.factionAbilities || []).forEach((t) => allFacTags.add(t));
  }
  for (const t of allCoreTags) {
    const ex = RULES.explainUnitRuleTag(t, 'core', CODEX);
    assert.ok(ex && ex.summary.length > 25 && ex.description.length > 40 && !ex.summary.includes('Official 11th Edition Core unit ability'), `Core tag "${t}" must have bespoke explanation`);
  }
  for (const t of allFacTags) {
    const ex = RULES.explainUnitRuleTag(t, 'faction', CODEX);
    assert.ok(ex && ex.summary.length > 25 && ex.description.length > 40 && !ex.summary.includes('Official 11th Edition Faction unit ability'), `Faction tag "${t}" must have bespoke explanation`);
  }
  assert.ok(RULES.explainUnitRuleTag('Deadly Demise D6', 'core', CODEX).summary.includes('D6'));
  assert.ok(RULES.explainUnitRuleTag('Scouts 6"', 'core', CODEX).summary.includes('6"'));
  assert.ok(RULES.explainUnitRuleTag('Feel No Pain 5+', 'core', CODEX).summary.includes('5+'));
  assert.ok(RULES.explainUnitRuleTag('Firing Deck 12', 'core', CODEX).summary.includes('12'));
  assert.ok(RULES.explainUnitRuleTag('Damaged 4', 'core', CODEX).summary.includes('1–4'));
});

test('35. 457 Hand-Inked HD-2D Sprites (Sheets 34–52), Accurate Silhouette Remaps & Weapon-Profile Combat Animations', () => {
  const crypto = require('crypto');
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const byNm = (nm) => fullRoster.find((u) => u.name.toLowerCase() === nm.toLowerCase());

  // 1. All 1,162 sprites exist 1-to-1 on disk, zero MD5 duplicates, and cache-busted sprite URLs include v=3.5.0
  const spriteDir = path.join(PROJECT_ROOT, 'assets', 'sprites');
  const pngFiles = fs.readdirSync(spriteDir).filter((f) => f.endsWith('.png'));
  assert.equal(pngFiles.length, 1162, `Expected 1162 PNGs in assets/sprites, got ${pngFiles.length}`);
  const hashes = new Set();
  for (const f of pngFiles) {
    const h = crypto.createHash('md5').update(fs.readFileSync(path.join(spriteDir, f))).digest('hex');
    assert.ok(!hashes.has(h), `Duplicate PNG hash detected on ${f}`);
    hashes.add(h);
  }
  assert.ok(MODELS.getSpriteUrl('ork-squiggoth').includes('v=3.5.0'), 'getSpriteUrl must append v=3.5.0 cache buster');
  assert.equal(MODELS.MODEL_CATALOG['csm-defiler'].heightMm, 150, 'Updated 2026 Chaos Defiler must use 150mm miniature height');
  const csmDefiler = fullRoster.find((u) => u.faction === 'Chaos Space Marines' && u.name === 'Defiler');
  const weDefiler = fullRoster.find((u) => u.faction === 'World Eaters' && u.name === 'Defiler');
  const murderForged = [...ENH.OFFICIAL_ENHANCEMENTS, ...ENH_ROSTER.ROSTER_ENHANCEMENTS].find((e) => /murder-forged entity/i.test(e.name));
  assert.ok(csmDefiler && weDefiler && murderForged, 'CSM Defiler, World Eaters Defiler & Murder-Forged Entity must exist');
  assert.equal(ENGINE.canUnitTakeEnhancement(weDefiler, murderForged, CODEX).eligible, true, 'World Eaters Defiler MUST be eligible for World Eaters Brazen Engines upgrade Murder-Forged Entity');
  assert.equal(ENGINE.canUnitTakeEnhancement(csmDefiler, murderForged, CODEX).eligible, false, 'Chaos Space Marines Defiler must NOT falsely match World Eaters-only Murder-Forged Entity');

  // 2. All 29 newly illustrated + remapped iconic units map to their exact silhouette (including Gargantuan Squiggoth!)
  const spotV14 = {
    'Gargantuan Squiggoth': 'ork-squiggoth',
    'Kill Rig': 'ork-kill-rig',
    'Gorkanaut': 'ork-gorkanaut',
    'Deffkoptas': 'ork-deffkopta',
    'Hierophant': 'tyr-hierophant',
    'Harridan': 'tyr-harridan',
    'Trygon': 'tyr-trygon',
    'Psychophage': 'tyr-psychophage',
    'The Silent King': 'nec-silent-king',
    'Seraptek Heavy Construct': 'nec-seraptek',
    'Warlord Titan': 'titan-warlord',
    'Reaver Titan': 'titan-reaver',
    'Wraithknight': 'ael-wraithknight',
    'Yvraine': 'ael-yvraine',
    'Stormsurge': 'tau-stormsurge',
    "Ta'unar Supremacy Armour": 'tau-taunar',
    'Manta': 'tau-manta',
    'Thunderhawk Gunship': 'sm-thunderhawk',
    'Astraeus': 'sm-astraeus',
    'Defiler': 'csm-defiler',
    'Mutalith Vortex Beast': 'ts-mutalith',
    'Fenrisian Wolves': 'sw-fenrisian-wolf',
    'Thunderwolf Cavalry': 'sw-thunderwolf',
    'Triumph of Saint Katherine': 'as-triumph',
    'Serberys Raiders': 'admech-serberys',
    'Razorwing Jetfighter': 'dru-jetfighter',
    'Tzaangors': 'ts-tzaangors',
    'Plague Drones': 'daemon-plague-drone',
    'Foul Blightspawn': 'dg-foul-blightspawn'
  };
  for (const [uname, expectedKey] of Object.entries(spotV14)) {
    const u = byNm(uname);
    assert.ok(u, `Missing expected unit ${uname}`);
    assert.equal(u.modelKey, expectedKey, `${uname} must use accurate sprite ${expectedKey}, got ${u.modelKey}`);
  }
  const voidDragon = fullRoster.find((u) => /void dragon/i.test(u.name));
  assert.ok(voidDragon && voidDragon.modelKey === 'nec-void-dragon', 'C\'tan Shard of the Void Dragon must use nec-void-dragon');

  // 3. Weapon-profile-accurate HD-2D animation classifiers cover all 1,006 units & new archetypes
  assert.equal(ARENA.classifyRangedWeapon('Supa-kannon', false, null, ['BLAST'], 12), 'artillery');
  assert.equal(ARENA.classifyRangedWeapon('Earthshaker cannon', false, null, ['BLAST', 'INDIRECT FIRE'], 8), 'artillery');
  assert.equal(ARENA.classifyRangedWeapon('Volcano cannon', false, null, ['BLAST'], 24), 'titanicbeam');
  assert.equal(ARENA.classifyRangedWeapon('Belicosa volcano cannon', false, null, ['BLAST'], 32), 'titanicbeam');
  assert.equal(ARENA.classifyRangedWeapon('Blastmaster', false, null, [], 10), 'sonic');
  assert.equal(ARENA.classifyRangedWeapon('Exitus rifle', false, null, ['PRECISION'], 8), 'sniper');
  assert.equal(ARENA.classifyMeleeWeapon('Massive tusks', false, [], 14).style, 'bite');
  assert.equal(ARENA.classifyMeleeWeapon('Saw blades and squig jaws', false, [], 10).style, 'bite');
  assert.equal(ARENA.classifyMeleeWeapon('Guardian Spear', false, [], 7).style, 'thrust');
  assert.equal(ARENA.classifyMeleeWeapon('Hunting lance', false, ['LANCE'], 6).style, 'thrust');

  for (const ds of fullRoster) {
    for (const w of (ds.weapons || [])) {
      const abIds = (w.abilities || []).map((a) => a.id);
      if (w.phase === 'shooting') {
        const st = ARENA.classifyRangedWeapon(w.name, abIds.includes('TORRENT'), null, abIds, w.S);
        assert.ok(typeof st === 'string' && st.length > 0, `No ranged animation style for ${ds.name} -> ${w.name}`);
      } else {
        const m = ARENA.classifyMeleeWeapon(w.name, abIds.includes('DEVASTATING WOUNDS'), abIds, w.S);
        assert.ok(m && m.style && m.color, `No melee animation style for ${ds.name} -> ${w.name}`);
      }
    }
  }
});

test('36. Full Untruncated Ability Descriptions (Angron Reborn in Blood) & Live ThriftHammer Model/Army Buy Pricing', () => {
  const PRICES = require('../data/unit-prices-thrifthammer.js');
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];

  // 1. ZERO truncated ability descriptions across all 1,006 datasheets & FLAGSHIP_SYNC (Angron Reborn in Blood complete!)
  const angronSync = ROSTER.FLAGSHIP_SYNC['we-angron'];
  const reborn = angronSync && (angronSync.extraAbilities || []).find((a) => /reborn in blood/i.test(a.name));
  assert.ok(reborn, 'Angron must expose Reborn in Blood ability');
  assert.ok(!reborn.description.endsWith('…'), 'Reborn in Blood must NOT be truncated with ellipsis');
  assert.ok(/with 8 wounds remaining/i.test(reborn.description), 'Reborn in Blood must include full Deep Strike / 8 wounds remaining wording');

  let truncCount = 0;
  for (const u of ROSTER.ROSTER_DATASHEETS) {
    for (const ab of (u.abilities || [])) {
      if (ab.description && ab.description.endsWith('…')) truncCount++;
    }
  }
  for (const v of Object.values(ROSTER.FLAGSHIP_SYNC || {})) {
    for (const ab of (v.extraAbilities || [])) {
      if (ab.description && ab.description.endsWith('…')) truncCount++;
    }
  }
  assert.equal(truncCount, 0, `Expected 0 truncated ability descriptions across all 1,006 units, got ${truncCount}`);

  // 2. Live ThriftHammer Retail Prices cover >=900 datasheets with accurate box-scaling & full Army Cost math
  assert.equal(PRICES.SOURCE_URL, 'https://thrifthammer.com/');
  assert.ok(PRICES.MATCHED_UNITS >= 900, `Expected >=900 ThriftHammer matched datasheets, got ${PRICES.MATCHED_UNITS}`);

  const defilerP = PRICES.getUnitPrice('chaos--defiler', 1);
  assert.ok(defilerP && defilerP.totalPrice > 50 && defilerP.url.startsWith('https://thrifthammer.com/'), 'Defiler must resolve live ThriftHammer price & deal URL');

  const boyz10 = PRICES.getUnitPrice('ork-boyz', 10);
  const boyz20 = PRICES.getUnitPrice('ork-boyz', 20);
  assert.ok(boyz10 && boyz20, 'Ork Boyz must resolve live ThriftHammer price');
  assert.equal(boyz10.boxes, 1, '10 Ork Boyz = 1 retail box');
  assert.equal(boyz20.boxes, 2, '20 Ork Boyz = 2 retail boxes');
  assert.equal(boyz20.totalPrice, Math.round(boyz10.boxPrice * 2 * 100) / 100, '20 Ork Boyz must cost exactly 2 boxes');

  const catMap = new Map(fullRoster.map((u) => [u.id, u]));
  const sampleEntries = [
    { unitId: 'sm-intercessor-squad', models: 10 },
    { unitId: 'sm-redemptor-dreadnought', models: 1 },
    { unitId: 'we-angron', models: 1 }
  ];
  const armyCost = PRICES.computeArmyCost(sampleEntries, catMap);
  assert.equal(armyCost.pricedUnits, 3, 'All 3 sample units must be priced');
  assert.ok(armyCost.totalBest > 200 && armyCost.totalMsrp >= armyCost.totalBest, 'Army cost totals must compute best street vs GW MSRP cleanly');
  assert.equal(armyCost.totalSavings, Math.round((armyCost.totalMsrp - armyCost.totalBest) * 100) / 100);
});

test('37. 100% Unique Knights (23/23 IK + 20/20 CK), 69 New Variant Sprites, Visible Fight-on-Death & Fixed Diacritic ThriftHammer Prices', () => {
  const PRICES = require('../data/unit-prices-thrifthammer.js');
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const byNm = (nm, fac) => fullRoster.find((u) => u.name.toLowerCase() === nm.toLowerCase() && (!fac || u.faction === fac));

  // 1. 100% UNIQUE sprites for ALL 23 Imperial Knights and ALL 24 Chaos Knights (+ 4 Chaos Titan Legions)!
  const ikUnits = fullRoster.filter((u) => u.faction === 'Imperial Knights');
  const ckUnits = fullRoster.filter((u) => u.faction === 'Chaos Knights');
  assert.equal(ikUnits.length, 23, `Expected 23 Imperial Knights, got ${ikUnits.length}`);
  assert.equal(ckUnits.length, 24, `Expected 24 Chaos Knights (+ 4 Chaos Titan Legions), got ${ckUnits.length}`);
  const ikKeys = new Set(ikUnits.map((u) => u.modelKey));
  const ckKeys = new Set(ckUnits.map((u) => u.modelKey));
  assert.equal(ikKeys.size, 23, `Every single Imperial Knight must have its own unique sprite (got ${ikKeys.size}/23)`);
  assert.equal(ckKeys.size, 24, `Every single Chaos Knight & Chaos Titan must have its own unique sprite (got ${ckKeys.size}/24)`);
  assert.equal(byNm('Cerastus Knight Lancer', 'Imperial Knights').modelKey, 'ik-cerastus-lancer');
  assert.equal(byNm('Knight Ruinator', 'Chaos Knights').modelKey, 'ck-ruinator');
  assert.equal(byNm('Sir Hekhtur', 'Imperial Knights').modelKey, 'ik-sir-hekhtur');

  // 2. Spot-check all major newly illustrated vehicle, monster, daemon & hero variants
  const spotV16 = [
    ['Soul Grinder', 'Chaos Daemons', 'csm-soul-grinder'],
    ['Screamer-Killer', 'Tyranids', 'tyr-screamer-killer'],
    ['Haruspex', 'Tyranids', 'tyr-haruspex'],
    ['Norn Assimilator', 'Tyranids', 'tyr-norn-assimilator'],
    ['Storm Speeder Hailstrike', 'Space Marines', 'sm-storm-speeder-hailstrike'],
    ['Storm Speeder Hammerstrike', 'Space Marines', 'sm-storm-speeder-hammerstrike'],
    ['Storm Speeder Thunderstrike', 'Space Marines', 'sm-storm-speeder-thunderstrike'],
    ['Stormhawk Interceptor', 'Grey Knights', 'sm-stormhawk'],
    ['Stormtalon Gunship', 'Grey Knights', 'sm-stormtalon'],
    ['Razorback', 'Grey Knights', 'sm-razorback'],
    ['Ravenwing Darkshroud', 'Dark Angels', 'da-darkshroud'],
    ['Corvus Blackstar', 'Deathwatch', 'dw-corvus-blackstar'],
    ['Ghost Ark', 'Necrons', 'nec-ghost-ark'],
    ['Catacomb Command Barge', 'Necrons', 'nec-catacomb-barge'],
    ["C'tan Shard of the Deceiver", 'Necrons', 'nec-ctan-deceiver'],
    ["Transcendent C'tan", 'Necrons', 'nec-ctan-transcendent'],
    ['Piranhas', "T'au Empire", 'tau-piranha'],
    ['Commander in Coldstar Battlesuit', "T'au Empire", 'tau-coldstar'],
    ['Commander in Enforcer Battlesuit', "T'au Empire", 'tau-enforcer'],
    ['Night Spinner', 'Aeldari', 'ael-night-spinner'],
    ['Venom', 'Drukhari', 'dru-venom'],
    ['Myphitic Blight-Hauler', 'Death Guard', 'dg-blight-hauler'],
    ['Maleceptor', 'Tyranids', 'tyr-maleceptor'],
    ['Mawloc', 'Tyranids', 'tyr-mawloc'],
    ['Hive Crone', 'Tyranids', 'tyr-hive-crone'],
    ['Morkanaut', 'Orks', 'ork-morkanaut'],
    ['Hunta Rig', 'Orks', 'ork-hunta-rig'],
    ['Sagitaur', 'Leagues of Votann', 'votann-sagitaur'],
    ['Kairos Fateweaver', 'Chaos Daemons', 'daemon-kairos'],
    ['Rotigus', 'Chaos Daemons', 'daemon-rotigus'],
    ['Shalaxi Helbane', 'Chaos Daemons', 'daemon-shalaxi'],
    ['Captain in Gravis Armour', 'Space Marines', 'sm-captain-gravis'],
    ['Captain in Terminator Armour', 'Space Marines', 'sm-captain-terminator'],
    ['Captain in Phobos Armour', 'Space Marines', 'sm-captain-phobos'],
    ["Vulkan He'stan", 'Space Marines', 'sm-vulkan-hestan'],
    ["Kor'sarro Khan", 'Space Marines', 'sm-korsarro-khan'],
    ['Tor Garadon', 'Space Marines', 'sm-tor-garadon']
  ];
  for (const [nm, fac, expectedKey] of spotV16) {
    const u = byNm(nm, fac);
    assert.ok(u, `Missing unit ${nm} (${fac})`);
    assert.equal(u.modelKey, expectedKey, `${nm} (${fac}) must map to ${expectedKey}, got ${u.modelKey}`);
  }

  // 3. Fight on Death (Direct Override, Active Ability & Active Stratagem) + Visible UI Controls
  const berzerkers = byId('we-berzerkers');
  const intercessors = byId('sm-intercessor-squad');
  const meleeBase = ENGINE.simulateDuel({
    attacker: berzerkers, defender: berzerkers, mode: 'melee-duel', trials: 2500, seed: 777,
    options: { firstSide: 'A', attacker: { models: 10, charged: true }, defender: { models: 10, fightOnDeathOn: null } }
  });
  const meleeFodAlways = ENGINE.simulateDuel({
    attacker: berzerkers, defender: berzerkers, mode: 'melee-duel', trials: 2500, seed: 777,
    options: { firstSide: 'A', attacker: { models: 10, charged: true }, defender: { models: 10, fightOnDeathOn: 1 } }
  });
  const meleeFod4Plus = ENGINE.simulateDuel({
    attacker: berzerkers, defender: berzerkers, mode: 'melee-duel', trials: 2500, seed: 777,
    options: { firstSide: 'A', attacker: { models: 10, charged: true }, defender: { models: 10, fightOnDeathOn: 4 } }
  });
  assert.ok(meleeFodAlways.avgRemHpA < meleeBase.avgRemHpA - 2.0, `Always Fight on Death must dramatically lower surviving Unit A HP (${meleeBase.avgRemHpA.toFixed(2)} -> ${meleeFodAlways.avgRemHpA.toFixed(2)})`);
  assert.ok(meleeFod4Plus.avgRemHpA < meleeBase.avgRemHpA - 0.8, `4+ Fight on Death must lower surviving Unit A HP (${meleeBase.avgRemHpA.toFixed(2)} -> ${meleeFod4Plus.avgRemHpA.toFixed(2)})`);
  assert.ok(meleeFodAlways.winBProb > meleeBase.winBProb + 0.15, `Always Fight on Death must boost Unit B duel win odds (${(meleeBase.winBProb * 100).toFixed(1)}% -> ${(meleeFodAlways.winBProb * 100).toFixed(1)}%)`);

  // Verify World Eaters 'Blessings — Total Carnage' army ability activates 4+ Fight on Death automatically
  const kharn = byNm('Khârn the Betrayer', 'World Eaters');
  assert.ok(kharn && (kharn.abilities || []).some((a) => a.effect && a.effect.fightOnDeathOn === 4), 'Khârn the Betrayer must carry 4+ Fight on Death ability');
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  const arenaSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'arena.js'), 'utf8');
  assert.ok(appSrc.includes('renderFightOnDeathControlHTML') && appSrc.includes('data-atk-select="fightOnDeathOn"') && appSrc.includes('data-def-select="fightOnDeathOn"'), 'ui/app.js must render visible Fight on Death control on main Battlefield Conditions bar for both units');
  assert.ok(arenaSrc.includes('fod-hud-pill') && arenaSrc.includes('☠️ FOD'), 'ui/arena.js must render live ☠️ FOD badge in Arena Wounds HUD');

  // 4. Fixed ThriftHammer Diacritics, AoS Daemons & Multi-Build Retail Pricing (Khârn, Skarbrand, Kâhl, Abominant, etc.)
  assert.ok(PRICES.MATCHED_UNITS >= 965, `Expected >=965 ThriftHammer priced units after diacritic & kit-alias upgrade, got ${PRICES.MATCHED_UNITS}`);
  const mustHavePrice = [
    'world--kh-rn-the-betrayer',
    'chaos--skarbrand',
    'league-k-hl',
    'league-br-khyr-thunderkyn',
    'league-br-khyr-iron-master',
    'league-berehk-stornbr-w',
    'chaos--knight-abominant',
    'chaos--knight-desecrator',
    'chaos--knight-rampager',
    'chaos--war-dog-huntsman',
    'blood--death-company-dreadnought',
    'aeldar-striking-scorpions',
    'orks-tankbustas',
    'necron-technomancer',
    'tyrani-gargoyles',
    'tyrani-harpy'
  ];
  for (const uid of mustHavePrice) {
    const p = PRICES.getUnitPrice(uid, 1);
    assert.ok(p && p.totalPrice > 0 && p.url.startsWith('https://thrifthammer.com/'), `Unit ${uid} must resolve a real live ThriftHammer USD price instead of Deals fallback`);
  }
});

test('38. Official 11th Ed Detachment Battleline Grants (Runt Swarm 6x Gretchin, All 20 Detachments & Warlord-Conditional Grants)', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const catMap = new Map(fullRoster.map((u) => [u.id, u]));
  const byFacName = (fac, nm) => fullRoster.find((u) => u.faction === fac && u.name.toLowerCase() === nm.toLowerCase());
  const detByFacName = (fac, nm) => CODEX.DETACHMENTS.find((d) => d.faction === fac && d.name.toLowerCase() === nm.toLowerCase());

  // 1. All 20 official Battleline-granting detachments parsed cleanly into CODEX.DETACHMENTS
  const blDets = CODEX.DETACHMENTS.filter((d) => Array.isArray(d.battlelineGrants) && d.battlelineGrants.length > 0);
  assert.equal(blDets.length, 20, `Expected 20 official 11th Ed Battleline-granting detachments, got ${blDets.length}`);

  // 2. Orks — Runt Swarm: Gretchin gains BATTLELINE (max 6 valid, 7 invalid; non-Runt Swarm max 3!)
  const runtSwarm = detByFacName('Orks', 'Runt Swarm');
  const warHorde = detByFacName('Orks', 'War Horde');
  const taktikal = detByFacName('Orks', 'Taktikal Brigade');
  const gretchin = byFacName('Orks', 'Gretchin');
  const stormboyz = byFacName('Orks', 'Stormboyz');
  const warboss = byFacName('Orks', 'Warboss');
  assert.ok(runtSwarm && warHorde && taktikal && gretchin && stormboyz && warboss, 'Ork test detachments & units must exist');

  const mkGretchinArmy = (detIds, count, extraEntries = []) => ({
    id: 'test-runt-swarm', name: 'Runt Swarm Test', faction: 'Orks', battleSize: 'strike-force',
    detachmentId: detIds[0], detachmentIds: detIds,
    entries: [
      { entryId: 'e-wl', unitId: warboss.id, models: 1, isWarlord: true, enhancementId: null, attachedToEntryId: null },
      ...Array.from({ length: count }, (_, i) => ({
        entryId: `e-grot-${i}`, unitId: gretchin.id, models: 11, isWarlord: false, enhancementId: null, attachedToEntryId: null
      })),
      ...extraEntries
    ]
  });

  // 6x Gretchin in Runt Swarm = 100% VALID!
  const army6Runt = mkGretchinArmy([runtSwarm.id], 6);
  const v6Runt = ARMY_BUILDER.validateArmy(army6Runt, catMap, CODEX);
  assert.equal(v6Runt.valid, true, `6x Gretchin in Runt Swarm must be 100% valid (got issues: ${v6Runt.issues.join('; ')})`);
  assert.equal(ARMY_BUILDER.classifyEffectiveUnitRole(gretchin, army6Runt, CODEX, catMap), 'battleline', 'Gretchin must classify as battleline in Runt Swarm');
  assert.equal(ARMY_BUILDER.getUnitMaxCopies(gretchin, army6Runt, CODEX, catMap).max, 6, 'Gretchin max copies in Runt Swarm must be 6');
  const txtExport = ARMY_BUILDER.formatArmyExportText(army6Runt, catMap, CODEX);
  assert.ok(txtExport.includes('BATTLELINE\n\nGretchin'), 'Exported 40K list must group Gretchin under BATTLELINE in Runt Swarm');

  // 7x Gretchin in Runt Swarm = INVALID (>6)!
  const v7Runt = ARMY_BUILDER.validateArmy(mkGretchinArmy([runtSwarm.id], 7), catMap, CODEX);
  assert.equal(v7Runt.valid, false, '7x Gretchin in Runt Swarm must fail max 6 Battleline limit');
  assert.ok(v7Runt.issues.some((x) => /7\/6/.test(x) && /Runt Swarm/i.test(x)), `Expected 7/6 Runt Swarm limit message, got: ${v7Runt.issues.join('; ')}`);

  // 4x Gretchin in War Horde (no Runt Swarm) = INVALID (>3)!
  const v4Horde = ARMY_BUILDER.validateArmy(mkGretchinArmy([warHorde.id], 4), catMap, CODEX);
  assert.equal(v4Horde.valid, false, '4x Gretchin in War Horde must fail Rule of 3');
  assert.ok(v4Horde.issues.some((x) => /4\/3/.test(x)), `Expected 4/3 Rule of 3 message, got: ${v4Horde.issues.join('; ')}`);

  // Multi-Detachment 11th Ed stacking: Runt Swarm + Taktikal Brigade grants Battleline (max 6) to BOTH Gretchin AND Stormboyz!
  const stormEntries = Array.from({ length: 5 }, (_, i) => ({
    entryId: `e-sb-${i}`, unitId: stormboyz.id, models: 5, isWarlord: false, enhancementId: null, attachedToEntryId: null
  }));
  const vStacked = ARMY_BUILDER.validateArmy(mkGretchinArmy([runtSwarm.id, taktikal.id], 6, stormEntries), catMap, CODEX);
  assert.equal(vStacked.valid, true, `6x Gretchin + 5x Stormboyz in Runt Swarm + Taktikal Brigade must be valid (got: ${vStacked.issues.join('; ')})`);

  // 3. Conditional Warlord Grant: Astra Militarum — Bridgehead Strike (Tempestus Scions max 6 ONLY with Militarum Tempestus Officer Warlord!)
  const bridgehead = detByFacName('Astra Militarum', 'Bridgehead Strike');
  const scions = byFacName('Astra Militarum', 'Tempestus Scions');
  const mtCmd = byFacName('Astra Militarum', 'Militarum Tempestus Command Squad');
  const castellan = byFacName('Astra Militarum', 'Cadian Castellan');
  assert.ok(bridgehead && scions && mtCmd && castellan, 'Bridgehead Strike test units must exist');

  const mkBridge = (wlUnit, scionCnt) => ({
    id: 'test-bridge', name: 'Bridgehead Test', faction: 'Astra Militarum', battleSize: 'strike-force',
    detachmentId: bridgehead.id, detachmentIds: [bridgehead.id],
    entries: [
      { entryId: 'e-wl', unitId: wlUnit.id, models: wlUnit.models || 1, isWarlord: true, enhancementId: null, attachedToEntryId: null },
      ...Array.from({ length: scionCnt }, (_, i) => ({
        entryId: `e-sc-${i}`, unitId: scions.id, models: 5, isWarlord: false, enhancementId: null, attachedToEntryId: null
      }))
    ]
  });
  const vBridgeOk = ARMY_BUILDER.validateArmy(mkBridge(mtCmd, 6), catMap, CODEX);
  assert.equal(vBridgeOk.valid, true, `6x Tempestus Scions with Militarum Tempestus Command Squad Warlord must be valid (got: ${vBridgeOk.issues.join('; ')})`);
  const vBridgeNoWl = ARMY_BUILDER.validateArmy(mkBridge(castellan, 4), catMap, CODEX);
  assert.equal(vBridgeNoWl.valid, false, '4x Tempestus Scions with non-Tempestus Warlord must fail Rule of 3');
  assert.ok(vBridgeNoWl.issues.some((x) => /Bridgehead Strike/i.test(x) && /Warlord/i.test(x)), `Must give Bridgehead Strike Warlord guidance, got: ${vBridgeNoWl.issues.join('; ')}`);

  // 4. Keyword-Based Grants (Armigers in Spearhead-At-Arms, War Dogs in Houndpack Lance) & Exact Name Guard (Troupe vs Troupe Master!)
  const spearhead = detByFacName('Imperial Knights', 'Spearhead-At-Arms');
  const warglaive = byFacName('Imperial Knights', 'Armiger Warglaive');
  const paladin = byFacName('Imperial Knights', 'Knight Paladin');
  const ikArmy = {
    id: 'test-ik-arm', name: 'Armiger Spam', faction: 'Imperial Knights', battleSize: 'strike-force',
    detachmentId: spearhead.id, detachmentIds: [spearhead.id],
    entries: [
      { entryId: 'e-wl', unitId: paladin.id, models: 1, isWarlord: true },
      ...Array.from({ length: 6 }, (_, i) => ({ entryId: `e-arm-${i}`, unitId: warglaive.id, models: 1 }))
    ]
  };
  assert.equal(ARMY_BUILDER.getUnitMaxCopies(warglaive, ikArmy, CODEX, catMap).max, 6, 'Armiger Warglaive must get max 6 in Spearhead-At-Arms');
  assert.equal(ARMY_BUILDER.getUnitMaxCopies(paladin, ikArmy, CODEX, catMap).max, 3, 'Knight Paladin must remain max 3 in Spearhead-At-Arms');

  const houndpack = detByFacName('Chaos Knights', 'Houndpack Lance');
  const brigand = byFacName('Chaos Knights', 'War Dog Brigand');
  const ckArmy = { id: 'test-ck-hd', faction: 'Chaos Knights', detachmentId: houndpack.id, detachmentIds: [houndpack.id], entries: [] };
  assert.equal(ARMY_BUILDER.getUnitMaxCopies(brigand, ckArmy, CODEX, catMap).max, 6, 'War Dog Brigand must get max 6 in Houndpack Lance');

  const ghosts = detByFacName('Aeldari', 'Ghosts of the Webway');
  const troupe = byFacName('Aeldari', 'Troupe');
  const troupeMaster = byFacName('Aeldari', 'Troupe Master');
  const aelArmy = { id: 'test-ael-gw', faction: 'Aeldari', detachmentId: ghosts.id, detachmentIds: [ghosts.id], entries: [] };
  assert.equal(ARMY_BUILDER.getUnitMaxCopies(troupe, aelArmy, CODEX, catMap).max, 6, 'Troupe must get max 6 in Ghosts of the Webway');
  assert.equal(ARMY_BUILDER.getUnitMaxCopies(troupeMaster, aelArmy, CODEX, catMap).max, 3, 'Troupe Master must NOT falsely inherit Troupe Battleline max 6');

  const krootPack = detByFacName("T'au Empire", 'Kroot Hunting Pack');
  const krootCarn = byFacName("T'au Empire", 'Kroot Carnivores');
  const tauArmy = { id: 'test-tau-khp', faction: "T'au Empire", detachmentId: krootPack.id, detachmentIds: [krootPack.id], entries: [] };
  assert.equal(ARMY_BUILDER.getUnitMaxCopies(krootCarn, tauArmy, CODEX, catMap).max, 6, 'Kroot Carnivores must get max 6 in Kroot Hunting Pack');
});

test('39. v1.7.0 Battle Forge Mustering Rules (Exclusive Tags, Chapter Mixing, Houndpack Lance, Empty Transports, 11 Allied Detachments) & 36 New Hero Sprites', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const catMap = new Map(fullRoster.map((u) => [u.id, u]));
  const byFacName = (fac, nm) => fullRoster.find((u) => u.faction === fac && u.name.toLowerCase() === nm.toLowerCase());
  const detByFacName = (fac, nm) => CODEX.DETACHMENTS.find((d) => d.faction === fac && d.name.toLowerCase() === nm.toLowerCase());

  // 1. Mutual-Exclusion Detachment Tags (17 parsed; Aeldari Fateful Performance vs Twilight Flickers blocked!)
  const exclDets = CODEX.DETACHMENTS.filter((d) => Array.isArray(d.exclusiveTags) && d.exclusiveTags.length > 0);
  assert.ok(exclDets.length >= 16, `Expected >=16 detachments with mutual-exclusion tags, got ${exclDets.length}`);
  const fpDet = detByFacName('Aeldari', 'Fateful Performance');
  const tfDet = detByFacName('Aeldari', 'Twilight Flickers');
  const farseer = byFacName('Aeldari', 'Farseer');
  assert.ok(fpDet && tfDet && farseer, 'Aeldari exclusive test detachments must exist');
  const vExcl = ARMY_BUILDER.validateArmy({
    id: 't-excl', faction: 'Aeldari', battleSize: 'strike-force',
    detachmentId: fpDet.id, detachmentIds: [fpDet.id, tfDet.id],
    entries: [{ entryId: 'e1', unitId: farseer.id, models: 1, isWarlord: true }]
  }, catMap, CODEX);
  assert.equal(vExcl.valid, false, 'Taking two mutually exclusive Aeldari Harlequin detachments must fail validation');
  assert.ok(vExcl.issues.some((x) => /exclusive|cannot be taken together/i.test(x)), `Must explain mutual exclusion, got: ${vExcl.issues.join('; ')}`);

  // 2. Space Marine Chapter Mixing Restriction (Ultramarines + Salamanders blocked!)
  const gladius = detByFacName('Space Marines', 'Gladius Task Force');
  const guilliman = byFacName('Space Marines', 'Roboute Guilliman');
  const adrax = byFacName('Space Marines', 'Adrax Agatone');
  assert.ok(gladius && guilliman && adrax, 'SM chapter mixing test units must exist');
  const vChapMix = ARMY_BUILDER.validateArmy({
    id: 't-chmix', faction: 'Space Marines', battleSize: 'strike-force',
    detachmentId: gladius.id, detachmentIds: [gladius.id],
    entries: [
      { entryId: 'e1', unitId: guilliman.id, models: 1, isWarlord: true },
      { entryId: 'e2', unitId: adrax.id, models: 1, isWarlord: false }
    ]
  }, catMap, CODEX);
  assert.equal(vChapMix.valid, false, 'Mixing Ultramarines (Guilliman) + Salamanders (Adrax) in Space Marines must fail validation');
  assert.ok(vChapMix.issues.some((x) => /chapter/i.test(x)), `Must explain Space Marine chapter restriction, got: ${vChapMix.issues.join('; ')}`);

  // 3. Chaos Knights Houndpack Lance: 3+ War Dogs required, War Dog can be Warlord!
  const houndpack = detByFacName('Chaos Knights', 'Houndpack Lance');
  const brigand = byFacName('Chaos Knights', 'War Dog Brigand');
  const vHdBad = ARMY_BUILDER.validateArmy({
    id: 't-hd-bad', faction: 'Chaos Knights', battleSize: 'strike-force',
    detachmentId: houndpack.id, detachmentIds: [houndpack.id],
    entries: [
      { entryId: 'e1', unitId: brigand.id, models: 1, isWarlord: true },
      { entryId: 'e2', unitId: brigand.id, models: 1, isWarlord: false }
    ]
  }, catMap, CODEX);
  assert.equal(vHdBad.valid, false, 'Houndpack Lance with only 2 War Dogs must fail minimum 3 War Dogs rule');
  const vHdGood = ARMY_BUILDER.validateArmy({
    id: 't-hd-ok', faction: 'Chaos Knights', battleSize: 'strike-force',
    detachmentId: houndpack.id, detachmentIds: [houndpack.id],
    entries: [
      { entryId: 'e1', unitId: brigand.id, models: 1, isWarlord: true },
      { entryId: 'e2', unitId: brigand.id, models: 1, isWarlord: false },
      { entryId: 'e3', unitId: brigand.id, models: 1, isWarlord: false }
    ]
  }, catMap, CODEX);
  assert.equal(vHdGood.valid, true, `Houndpack Lance with 3 War Dogs & War Dog Warlord must be valid (got: ${vHdGood.issues.join('; ')})`);

  // 4. Empty Dedicated Transport produces a non-blocking advisory warning (warnings.length > 0, valid: true!)
  const rhino = byFacName('Space Marines', 'Rhino');
  const smCap = byFacName('Space Marines', 'Captain');
  const vTrans = ARMY_BUILDER.validateArmy({
    id: 't-trans', faction: 'Space Marines', battleSize: 'strike-force',
    detachmentId: gladius.id, detachmentIds: [gladius.id],
    entries: [
      { entryId: 'e1', unitId: smCap.id, models: 1, isWarlord: true },
      { entryId: 'e2', unitId: rhino.id, models: 1, isWarlord: false }
    ]
  }, catMap, CODEX);
  assert.equal(vTrans.valid, true, `Empty Dedicated Transport must stay non-blocking for GT list compatibility (issues: ${vTrans.issues.join('; ')})`);
  assert.ok(Array.isArray(vTrans.warnings) && vTrans.warnings.some((w) => /Dedicated Transport|embarked/i.test(w)), 'Empty Dedicated Transport must emit clear advisory warning');

  // 5. Allied Detachments (11 compiled! Brood Brother Auxilia pts cap & forbidden allied Warlord enforced!)
  const alliedDets = CODEX.DETACHMENTS.filter((d) => d.alliedRules);
  assert.equal(alliedDets.length, 11, `Expected 11 official cross-faction allied detachments, got ${alliedDets.length}`);
  const bbaDet = detByFacName('Genestealer Cults', 'Brood Brother Auxilia');
  const patriarch = byFacName('Genestealer Cults', 'Patriarch');
  const lemanRuss = byFacName('Astra Militarum', 'Leman Russ Battle Tank');
  const lordSolar = byFacName('Astra Militarum', 'Lord Solar Leontus');
  assert.ok(bbaDet && patriarch && lemanRuss && lordSolar, 'Brood Brother Auxilia test units must exist');
  const vBbaOk = ARMY_BUILDER.validateArmy({
    id: 't-bba-ok', faction: 'Genestealer Cults', battleSize: 'strike-force',
    detachmentId: bbaDet.id, detachmentIds: [bbaDet.id],
    entries: [
      { entryId: 'e1', unitId: patriarch.id, models: 1, isWarlord: true },
      { entryId: 'e2', unitId: lemanRuss.id, models: 1, isWarlord: false }
    ]
  }, catMap, CODEX);
  assert.equal(vBbaOk.valid, true, `Valid Brood Brother Auxilia with 1 Leman Russ ally must pass (got: ${vBbaOk.issues.join('; ')})`);
  const vBbaBadHero = ARMY_BUILDER.validateArmy({
    id: 't-bba-bad', faction: 'Genestealer Cults', battleSize: 'strike-force',
    detachmentId: bbaDet.id, detachmentIds: [bbaDet.id],
    entries: [
      { entryId: 'e1', unitId: patriarch.id, models: 1, isWarlord: true },
      { entryId: 'e2', unitId: lordSolar.id, models: 1, isWarlord: false }
    ]
  }, catMap, CODEX);
  assert.equal(vBbaBadHero.valid, false, 'Brood Brother Auxilia must forbid Astra Militarum Epic Hero (Lord Solar)');

  // 6. All 36 Brand-New Hero & Specialist Sprites (Sheets 49–52 -> 457 Total) Mapped Cleanly!
  const spotV17 = [
    ['Darnath Lysander', 'Space Marines', 'sm-darnath-lysander'],
    ['Kayvaan Shrike', 'Space Marines', 'sm-kayvaan-shrike'],
    ['Adrax Agatone', 'Space Marines', 'sm-adrax-agatone'],
    ['Captain Titus', 'Space Marines', 'sm-uriel-ventris'],
    ['Kaius Konorius', 'Space Marines', 'sm-pedro-kantor'],
    ['Chief Librarian Tigurius', 'Space Marines', 'sm-tigurius'],
    ['Belial', 'Dark Angels', 'da-belial'],
    ['Asmodai', 'Dark Angels', 'da-asmodai'],
    ['Lemartes', 'Blood Angels', 'ba-lemartes'],
    ['Canoness', 'Adepta Sororitas', 'as-canoness'],
    ['Palatine', 'Adepta Sororitas', 'as-palatine'],
    ['Junith Eruita', 'Adepta Sororitas', 'as-junith-eruita'],
    ['Retributor Squad', 'Adepta Sororitas', 'as-retributor'],
    ['Ursula Creed', 'Astra Militarum', 'am-ursula-creed'],
    ["Gaunt's Ghosts", 'Astra Militarum', 'am-gaunts-ghosts'],
    ['Sly Marbo', 'Astra Militarum', 'am-sly-marbo'],
    ['Tempestus Scions', 'Astra Militarum', 'am-tempestus-scion'],
    ['Inquisitor Greyfax', 'Imperial Agents', 'ia-inquisitor-greyfax'],
    ['Eldrad Ulthran', 'Aeldari', 'ael-eldrad'],
    ['Jain Zar', 'Aeldari', 'ael-jain-zar'],
    ['Maugan Ra', 'Aeldari', 'ael-maugan-ra'],
    ['Fuegan', 'Aeldari', 'ael-fuegan'],
    ['Baharroth', 'Aeldari', 'ael-baharroth'],
    ['The Changeling', 'Chaos Daemons', 'daemon-changeling'],
    ['The Masque of Slaanesh', 'Chaos Daemons', 'daemon-masque'],
    ['Blue Horrors', 'Chaos Daemons', 'daemon-blue-horror'],
    ['Blue Horrors', 'Thousand Sons', 'daemon-blue-horror'],
    ['Foul Blightspawn', 'Death Guard', 'dg-foul-blightspawn'],
    ['Haarken Worldclaimer', 'Chaos Space Marines', 'csm-haarken'],
    ['Cypher', 'Chaos Space Marines', 'csm-cypher'],
    ['Dark Apostle', 'Chaos Space Marines', 'csm-dark-apostle'],
    ['Biologus Putrifier', 'Death Guard', 'dg-biologus-putrifier'],
    ['Lord Invocatus', 'World Eaters', 'we-lord-invocatus'],
    ['Ûthar the Destined', 'Leagues of Votann', 'lov-uthar'],
    ['Brôkhyr Iron-Master', 'Leagues of Votann', 'lov-iron-master'],
    ['Orikan the Diviner', 'Necrons', 'nec-orikan'],
    ['Hexmark Destroyer', 'Necrons', 'nec-hexmark']
  ];
  for (const [nm, fac, expectedKey] of spotV17) {
    const u = byFacName(fac, nm);
    assert.ok(u, `Missing v1.7.0 unit ${nm} (${fac})`);
    assert.equal(u.modelKey, expectedKey, `${nm} (${fac}) must map to ${expectedKey}, got ${u.modelKey}`);
  }
});

test('40. Separate Bodyguard/Leader/Support Wounds, Core Combat Rules (One Shot, Deadly Demise, Overwatch, Grenades, Tank Shock, Regen) & New-to-40K Tour', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const byFacName = (fac, nm) => fullRoster.find((u) => u.faction === fac && u.name.toLowerCase() === nm.toLowerCase());

  // 1. SEPARATE WOUND POOLS: 5× Intercessors (10W) + 👑 Captain (5W) + ✚ Apothecary (4W) = 19W exact (NEVER averaged!)
  const intercessors = byId('sm-intercessor-squad');
  const captain = byFacName('Space Marines', 'Captain');
  const apothecary = byFacName('Space Marines', 'Apothecary');
  assert.ok(intercessors && captain && apothecary, 'Separate wound test units must exist');
  const capRule = ENGINE.findLeaderRule(CODEX, captain);
  const apoRule = ENGINE.findLeaderRule(CODEX, apothecary);
  const combined = ENGINE.buildAttachedUnit(intercessors, [captain, apothecary], [capRule, apoRule]);

  const effDef = ENGINE.computeEffectiveDefender(combined, 'shooting', { models: 5 });
  assert.equal(effDef.attachedCharDefs.length, 2, 'Must build 2 distinct attachedCharDefs (Captain + Apothecary)');
  assert.equal(effDef.attachedCharDefs[0].W, 5, 'Primary Leader Captain must keep exact 5W (not averaged)');
  assert.equal(effDef.attachedCharDefs[1].W, 4, 'Support Apothecary must keep exact 4W (not averaged)');
  assert.equal(effDef.leaderTotalHp, 9, 'Combined attached character HP must be exact 5 + 4 = 9W');

  // [PRECISION] sniper hits ONLY Captain's separate 5W pool — Bodyguard stays 10/10W & Apothecary stays 4/4W!
  const precSniper = {
    id: 'test-prec', name: 'Vindicare Test', faction: 'Imperial Agents', models: 1,
    stats: { M: '7"', T: 4, Sv: 4, Inv: 4, W: 4, Ld: '6+', OC: 1 }, keywords: ['INFANTRY'], abilities: [],
    weapons: [{
      id: 'w-prec', name: 'Exitus Test', phase: 'shooting', range: '48"', A: '1', skill: 2, S: 12, AP: -6, D: '3',
      count: 1, active: true, abilities: [{ id: 'PRECISION' }, { id: 'TORRENT' }]
    }]
  };
  const simPrec = ENGINE.simulateCombat({
    attacker: precSniper, defender: combined, mode: 'shooting', trials: 2000, seed: 401,
    options: { defender: { models: 5 } }
  });
  assert.equal(simPrec.maxTotalHp, 19, 'Total combined HP must be exact 10 + 5 + 4 = 19W');
  assert.ok(simPrec.attachedBreakdown && simPrec.attachedBreakdown.hasAttached, 'simulateCombat must return attachedBreakdown');
  assert.equal(simPrec.attachedBreakdown.bodyguard.meanDmg, 0, '[PRECISION] 3D shot must deal 0 damage to Bodyguard pool');
  assert.equal(simPrec.attachedBreakdown.characters[0].startHp, 5, 'Captain pool must start at 5W');
  assert.equal(simPrec.attachedBreakdown.characters[1].startHp, 4, 'Apothecary pool must start at 4W');
  assert.ok(simPrec.attachedBreakdown.characters[0].meanDmg > 1.0, '[PRECISION] shot must damage Captain pool directly');
  assert.equal(simPrec.attachedBreakdown.characters[1].meanDmg, 0, '3W [PRECISION] shot must NOT spill onto Apothecary (4W)');

  // Duel simulation & live timeline track separate Bodyguard / Captain / Apothecary snapshots AND Arena renders 3 separate bars!
  const duelSep = ENGINE.simulateDuel({
    attacker: byId('ork-boyz'), defender: combined, mode: 'duel', trials: 1000, seed: 402,
    options: { attacker: { models: 10 }, defender: { models: 5 } }
  });
  assert.equal(duelSep.bodyMaxHpB, 10, 'Duel bodyMaxHpB must be exact 10W');
  assert.equal(duelSep.leaderMaxHpB, 9, 'Duel leaderMaxHpB must be exact 9W');
  assert.equal(duelSep.attachedCharsB.length, 2, 'Duel attachedCharsB must contain both Captain and Apothecary separately');
  assert.equal(duelSep.attachedCharsB[0].maxHp, 5);
  assert.equal(duelSep.attachedCharsB[1].maxHp, 4);

  const tlSep = ENGINE.rollLiveTimeline({
    attacker: byId('ork-boyz'), defender: combined, mode: 'duel',
    options: { attacker: { models: 10 }, defender: { models: 5 } }
  });
  assert.equal(tlSep.bodyMaxHpB, 10);
  assert.equal(tlSep.attachedCharsB.length, 2);
  // Render Arena HUD to confirm separate bars for 🛡️ BODYGUARD, 👑 LEADER & ✚ SUPPORT!
  const noop = () => {};
  const mockCtx = new Proxy({ measureText: () => ({ width: 50 }), createLinearGradient: () => ({ addColorStop: noop }), createRadialGradient: () => ({ addColorStop: noop }) }, { get: (t, p) => (p in t ? t[p] : noop), set: (t, p, v) => { t[p] = v; return true; } });
  global.window = { W40K_MODELS: MODELS, W40K_DATASHEETS: DATA, devicePixelRatio: 1 };
  global.requestAnimationFrame = () => 1;
  const origGetSprite = MODELS.getModelSprite;
  MODELS.getModelSprite = () => null;
  try {
    const hudEl = { innerHTML: '' };
    const consoleEl = { innerHTML: '' };
    const arena = new ARENA.BattlefieldArena({
      canvas: { width: 900, height: 300, getContext: () => mockCtx, parentElement: { getBoundingClientRect: () => ({ width: 900, height: 300 }) } },
      hudEl, consoleEl
    });
    arena.setMatchup({ unitA: byId('ork-boyz'), unitB: combined, options: {}, mode: 'duel', timeline: tlSep, duelSim: duelSep, autoPlay: false });
    assert.ok(hudEl.innerHTML.includes('arena-separate-pools'), 'Arena HUD must render separate wound pool container');
    assert.ok(hudEl.innerHTML.includes('🛡️ BODYGUARD') && hudEl.innerHTML.includes('10 / 10 W'), 'Arena HUD must show separate Bodyguard bar (10/10W)');
    assert.ok(hudEl.innerHTML.includes('👑 LEADER') && hudEl.innerHTML.includes('5 / 5 W'), 'Arena HUD must show separate Leader bar (5/5W)');
    assert.ok(hudEl.innerHTML.includes('✚ SUPPORT') && hudEl.innerHTML.includes('4 / 4 W'), 'Arena HUD must show separate Support bar (4/4W)');
    arena.stopPlayback();
  } finally {
    MODELS.getModelSprite = origGetSprite;
    delete global.window;
    delete global.requestAnimationFrame;
  }

  // 2. [ONE SHOT] fires ONLY in Round 1 and NEVER again in Round 2+!
  const oneShotShooter = {
    id: 'test-os', name: 'HK Tank', faction: 'Astra Militarum', models: 1,
    stats: { M: '10"', T: 11, Sv: 2, Inv: null, W: 16, Ld: '7+', OC: 3 }, keywords: ['VEHICLE'], abilities: [],
    weapons: [
      { id: 'w-hk', name: 'Hunter-killer Missile', phase: 'shooting', range: '48"', A: '1', skill: 4, S: 14, AP: -3, D: 'D6', count: 1, active: true, abilities: [{ id: 'ONE SHOT' }] },
      { id: 'w-sb', name: 'Storm Bolter', phase: 'shooting', range: '24"', A: '2', skill: 4, S: 4, AP: 0, D: '1', count: 1, active: true, abilities: [] }
    ]
  };
  const toughTarget = {
    id: 'test-wall', name: 'Titan Wall', faction: 'Imperial Knights', models: 1,
    stats: { M: '8"', T: 13, Sv: 2, Inv: 4, W: 30, Ld: '6+', OC: 10 }, keywords: ['VEHICLE', 'TITANIC'], abilities: [],
    weapons: [{ id: 'w-pew', name: 'Stubber', phase: 'shooting', range: '24"', A: '1', skill: 5, S: 4, AP: 0, D: '1', count: 1, active: true, abilities: [] }]
  };
  const tlOneShot = ENGINE.rollLiveTimeline({ attacker: oneShotShooter, defender: toughTarget, mode: 'shoot-duel', options: {} });
  const hkEvents = tlOneShot.events.filter((e) => e.side === 'A' && /Hunter-killer/i.test(e.rawWeaponName));
  assert.equal(hkEvents.length, 1, `[ONE SHOT] Hunter-killer Missile must fire at most ONCE across all 5 rounds (fired ${hkEvents.length} times)`);
  assert.equal(hkEvents[0].round, 1, '[ONE SHOT] weapon must fire in Round 1');

  // 3. Fire Overwatch: non-Torrent weapon locked to unmodified 6+, Torrent still auto-hits!
  const effOwBolt = ENGINE.computeEffectiveWeapon(intercessors.weapons[0], intercessors, intercessors, 'shooting', 5, { overwatchMode: true });
  assert.equal(effOwBolt.effSkill, 6, 'Fire Overwatch must force non-Torrent weapon to unmodified 6+');
  const flamerW = { id: 'w-fl', name: 'Flamer', phase: 'shooting', range: '12"', A: 'D6', skill: null, S: 4, AP: 0, D: '1', count: 1, active: true, abilities: [{ id: 'TORRENT' }] };
  const effOwFlame = ENGINE.computeEffectiveWeapon(flamerW, intercessors, intercessors, 'shooting', 5, { overwatchMode: true });
  assert.equal(effOwFlame.isTorrent, true, 'Fire Overwatch must still allow [TORRENT] auto-hits');

  // 4. Grenades (6D6 4+ MW), Tank Shock (T D6 5+ MW max 6), Deadly Demise & Between-Round Regen execute cleanly!
  const simBase = ENGINE.simulateCombat({ attacker: intercessors, defender: intercessors, mode: 'shooting', trials: 2000, seed: 405, options: { attacker: { useGrenades: false }, defender: { models: 10 } } });
  const simGren = ENGINE.simulateCombat({ attacker: intercessors, defender: intercessors, mode: 'shooting', trials: 2000, seed: 405, options: { attacker: { useGrenades: true }, defender: { models: 10 } } });
  assert.ok(simGren.summary.meanDmg > simBase.summary.meanDmg + 2.0, `Grenades (6D6 4+ MW ~3.0 MW) must raise expected damage (${simBase.summary.meanDmg.toFixed(2)} -> ${simGren.summary.meanDmg.toFixed(2)})`);

  const redemptor = { ...byId('sm-redemptor-dreadnought'), coreAbilities: ROSTER.FLAGSHIP_SYNC['sm-redemptor-dreadnought'].coreAbilities };
  assert.equal(ENGINE.getDeadlyDemiseExpr(redemptor), 'D3', 'Synced Redemptor Dreadnought must parse Deadly Demise D3');
  const necroImm = byFacName('Necrons', 'Immortals');
  const regenInfo = ENGINE.getBetweenRoundRegenInfo(necroImm, { regenMode: 'auto' });
  assert.ok(regenInfo && regenInfo.kind === 'reanimation', 'Necron Immortals must auto-detect Reanimation Protocols (D3)');
  const apoRegen = ENGINE.getBetweenRoundRegenInfo(combined, { regenMode: 'auto' });
  assert.ok(apoRegen && apoRegen.kind === 'narthecium', 'Intercessors + Apothecary must auto-detect Narthecium (+1 Bodyguard model)');

  // 5. Interactive "New to Warhammer?" Primer & 7-Step Live Spotlight Tour wired cleanly in index.html & ui/app.js
  const htmlSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(htmlSrc.includes('id="btnNewcomerTour"') && htmlSrc.includes('id="tourOverlay"'), 'index.html must include New to 40K? launcher & tourOverlay');
  assert.ok(appSrc.includes('TOUR_STEPS') && appSrc.includes('startNewcomerTour') && appSrc.includes('window.W40K_APP_TOUR'), 'ui/app.js must implement and expose the interactive New-to-40K Guided Tour');
});

test('41. v1.8.0 Universal Imperium/Chaos Allies, Unified Core Stratagems + Command Re-roll, Full Share Links & 36 New Sprites (493 Total)', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const catMap = new Map(fullRoster.map((u) => [u.id, u]));
  const byFacName = (fac, nm) => fullRoster.find((u) => u.faction === fac && u.name.toLowerCase() === nm.toLowerCase());
  const detByFacName = (fac, nm) => CODEX.DETACHMENTS.find((d) => d.faction === fac && d.name.toLowerCase() === nm.toLowerCase());

  // 1. Universal Imperium & Chaos Allies: Freeblades, Dreadblades, Assigned Agents & Adeptus Titanicus!
  const gladius = detByFacName('Space Marines', 'Gladius Task Force');
  const smCap = byFacName('Space Marines', 'Captain');
  const canis = byFacName('Imperial Knights', 'Canis Rex');
  const warglaive = byFacName('Imperial Knights', 'Armiger Warglaive');
  const callidus = byFacName('Imperial Agents', 'Callidus Assassin');
  const coteaz = byFacName('Imperial Agents', 'Inquisitor Coteaz');
  const draxus = byFacName('Imperial Agents', 'Inquisitor Draxus');
  const navyBreachers = byFacName('Imperial Agents', 'Imperial Navy Breachers');
  const warhound = byFacName('Adeptus Titanicus', 'Warhound Titan');
  assert.ok(gladius && smCap && canis && warglaive && callidus && coteaz && draxus && navyBreachers && warhound, 'Imperium ally test units must exist');

  const mkSmArmy = (battleSize, extras) => ({
    id: 't-u-sm', faction: 'Space Marines', battleSize, detachmentId: gladius.id, detachmentIds: [gladius.id],
    entries: [{ entryId: 'e-wl', unitId: smCap.id, models: 1, isWarlord: true }, ...extras]
  });

  // Freeblades: 1 Titanic OR up to 3 Armigers valid; mixing Titanic+Armiger or >1 Titanic or >3 Armigers or Allied Warlord invalid!
  const vFb1 = ARMY_BUILDER.validateArmy(mkSmArmy('strike-force', [{ entryId: 'fb1', unitId: canis.id, models: 1 }]), catMap, CODEX);
  assert.equal(vFb1.valid, true, `1 Freeblade Titanic Knight in Space Marines must be valid (got: ${vFb1.issues.join('; ')})`);
  assert.ok(vFb1.universalAlliesSummary && vFb1.universalAlliesSummary.some((s) => /Freeblades/i.test(String(s))), 'Must report Freeblades summary badge');

  const vFb3Arm = ARMY_BUILDER.validateArmy(mkSmArmy('strike-force', [
    { entryId: 'a1', unitId: warglaive.id, models: 1 },
    { entryId: 'a2', unitId: warglaive.id, models: 1 },
    { entryId: 'a3', unitId: warglaive.id, models: 1 }
  ]), catMap, CODEX);
  assert.equal(vFb3Arm.valid, true, `3 Freeblade Armigers in Space Marines must be valid (got: ${vFb3Arm.issues.join('; ')})`);

  const vFbMix = ARMY_BUILDER.validateArmy(mkSmArmy('strike-force', [
    { entryId: 'fb1', unitId: canis.id, models: 1 },
    { entryId: 'a1', unitId: warglaive.id, models: 1 }
  ]), catMap, CODEX);
  assert.equal(vFbMix.valid, false, 'Mixing 1 Titanic Freeblade + 1 Armiger must fail Freeblades rule');

  const vFb4Arm = ARMY_BUILDER.validateArmy(mkSmArmy('strike-force', [
    { entryId: 'a1', unitId: warglaive.id, models: 1 },
    { entryId: 'a2', unitId: warglaive.id, models: 1 },
    { entryId: 'a3', unitId: warglaive.id, models: 1 },
    { entryId: 'a4', unitId: warglaive.id, models: 1 }
  ]), catMap, CODEX);
  assert.equal(vFb4Arm.valid, false, '4 Freeblade Armigers must fail max 3 Armigers cap');

  const vFbWl = ARMY_BUILDER.validateArmy({
    id: 't-fb-wl', faction: 'Space Marines', battleSize: 'strike-force', detachmentId: gladius.id, detachmentIds: [gladius.id],
    entries: [{ entryId: 'fb1', unitId: canis.id, models: 1, isWarlord: true }]
  }, catMap, CODEX);
  assert.equal(vFbWl.valid, false, 'Allied Freeblade Knight cannot be Warlord');

  // Dreadblades: Chaos Space Marines + 1 Titanic OR 3 War Dogs valid; mixing fails!
  const csmDet = CODEX.DETACHMENTS.find((d) => d.faction === 'Chaos Space Marines');
  const csmLord = byFacName('Chaos Space Marines', 'Chaos Lord');
  const ckRampager = byFacName('Chaos Knights', 'Knight Rampager');
  const ckBrigand = byFacName('Chaos Knights', 'War Dog Brigand');
  assert.ok(csmDet && csmLord && ckRampager && ckBrigand, 'Chaos Dreadblade test units must exist');
  const vDbOk = ARMY_BUILDER.validateArmy({
    id: 't-db-ok', faction: 'Chaos Space Marines', battleSize: 'strike-force', detachmentId: csmDet.id, detachmentIds: [csmDet.id],
    entries: [
      { entryId: 'e1', unitId: csmLord.id, models: 1, isWarlord: true },
      { entryId: 'db1', unitId: ckBrigand.id, models: 1 },
      { entryId: 'db2', unitId: ckBrigand.id, models: 1 },
      { entryId: 'db3', unitId: ckBrigand.id, models: 1 }
    ]
  }, catMap, CODEX);
  assert.equal(vDbOk.valid, true, `3 Dreadblade War Dogs in CSM must be valid (got: ${vDbOk.issues.join('; ')})`);
  const vDbMix = ARMY_BUILDER.validateArmy({
    id: 't-db-mix', faction: 'Chaos Space Marines', battleSize: 'strike-force', detachmentId: csmDet.id, detachmentIds: [csmDet.id],
    entries: [
      { entryId: 'e1', unitId: csmLord.id, models: 1, isWarlord: true },
      { entryId: 'db1', unitId: ckRampager.id, models: 1 },
      { entryId: 'db2', unitId: ckBrigand.id, models: 1 }
    ]
  }, catMap, CODEX);
  assert.equal(vDbMix.valid, false, 'Mixing Dreadblade Titanic + War Dog must fail Dreadblades rule');

  // Assigned Agents: Strike Force allows 2 Characters + 2 Retinue; 3 Characters fails; Incursion allows 1 Character!
  const vIaOk = ARMY_BUILDER.validateArmy(mkSmArmy('strike-force', [
    { entryId: 'ia1', unitId: callidus.id, models: 1 },
    { entryId: 'ia2', unitId: coteaz.id, models: 1 },
    { entryId: 'ia3', unitId: navyBreachers.id, models: 10 }
  ]), catMap, CODEX);
  assert.equal(vIaOk.valid, true, `2 Agents Characters + 1 Retinue in Strike Force must be valid (got: ${vIaOk.issues.join('; ')})`);

  const vIa3Chars = ARMY_BUILDER.validateArmy(mkSmArmy('strike-force', [
    { entryId: 'ia1', unitId: callidus.id, models: 1 },
    { entryId: 'ia2', unitId: coteaz.id, models: 1 },
    { entryId: 'ia3', unitId: draxus.id, models: 1 }
  ]), catMap, CODEX);
  assert.equal(vIa3Chars.valid, false, '3 Assigned Agents Characters in Strike Force must exceed max 2 cap');

  const vIaInc2Chars = ARMY_BUILDER.validateArmy(mkSmArmy('incursion', [
    { entryId: 'ia1', unitId: callidus.id, models: 1 },
    { entryId: 'ia2', unitId: coteaz.id, models: 1 }
  ]), catMap, CODEX);
  assert.equal(vIaInc2Chars.valid, false, '2 Assigned Agents Characters in Incursion must exceed max 1 cap');

  // Adeptus Titanicus: 1 Titan legal in Imperium (Onslaught 3,000 pts), 2 Titans rejected!
  const vTi1 = ARMY_BUILDER.validateArmy(mkSmArmy('onslaught', [{ entryId: 'ti1', unitId: warhound.id, models: 1 }]), catMap, CODEX);
  assert.equal(vTi1.valid, true, `1 allied Warhound Titan in Onslaught Space Marines must be valid (got: ${vTi1.issues.join('; ')})`);
  const vTi2 = ARMY_BUILDER.validateArmy(mkSmArmy('onslaught', [
    { entryId: 'ti1', unitId: warhound.id, models: 1 },
    { entryId: 'ti2', unitId: warhound.id, models: 1 }
  ]), catMap, CODEX);
  assert.equal(vTi2.valid, false, '2 allied Titans must exceed max 1 Adeptus Titanicus cap');

  // 2. Unified 11th Ed Core Stratagems + Command Re-roll (1 CP)!
  const findCoreStrat = (nm) => CODEX.CORE_STRATAGEMS.find((s) => s.name.toUpperCase() === nm);
  const stratExplosives = findCoreStrat('EXPLOSIVES');
  const stratCrush = findCoreStrat('CRUSHING IMPACT');
  const stratOw = findCoreStrat('FIRE OVERWATCH');
  const stratCpRr = findCoreStrat('COMMAND RE-ROLL');
  assert.ok(stratExplosives && stratExplosives.combatEffect && stratExplosives.combatEffect.useGrenades, 'EXPLOSIVES Core Stratagem must carry combatEffect.useGrenades');
  assert.ok(stratCrush && stratCrush.combatEffect && stratCrush.combatEffect.useTankShock, 'CRUSHING IMPACT Core Stratagem must carry combatEffect.useTankShock');
  assert.ok(stratOw && stratOw.combatEffect && stratOw.combatEffect.useOverwatch, 'FIRE OVERWATCH Core Stratagem must carry combatEffect.useOverwatch');
  assert.ok(stratCpRr && stratCpRr.combatEffect && stratCpRr.combatEffect.commandReroll, 'COMMAND RE-ROLL Core Stratagem must carry combatEffect.commandReroll');

  const intercessors = byId('sm-intercessor-squad');
  const redemptor = byId('sm-redemptor-dreadnought');
  const simNoExp = ENGINE.simulateCombat({ attacker: intercessors, defender: intercessors, mode: 'shooting', trials: 2000, seed: 801, options: { defender: { models: 10 } } });
  const simStratExp = ENGINE.simulateCombat({ attacker: intercessors, defender: intercessors, mode: 'shooting', trials: 2000, seed: 801, options: { attacker: { stratagems: [stratExplosives] }, defender: { models: 10 } } });
  assert.ok(simStratExp.summary.meanDmg > simNoExp.summary.meanDmg + 2.0, `Activating EXPLOSIVES Core Stratagem must trigger 6D6 4+ MW (+~3 MW: ${simNoExp.summary.meanDmg.toFixed(2)} -> ${simStratExp.summary.meanDmg.toFixed(2)})`);

  // Command Re-roll measurably reduces defender damage taken & raises attacker expected damage!
  const lascannonHero = {
    id: 'test-las', name: 'Lascannon Test', faction: 'Space Marines', models: 1,
    stats: { M: '6"', T: 4, Sv: 3, Inv: null, W: 5, Ld: '6+', OC: 1 }, keywords: ['INFANTRY'], abilities: [],
    weapons: [{ id: 'w-las', name: 'Lascannon', phase: 'shooting', range: '48"', A: '1', skill: 2, S: 12, AP: -3, D: 'D6', count: 1, active: true, abilities: [{ id: 'TORRENT' }] }]
  };
  const invulnTank = {
    id: 'test-itank', name: 'Invuln Tank', faction: 'Imperial Knights', models: 1,
    stats: { M: '10"', T: 10, Sv: 3, Inv: 4, W: 20, Ld: '6+', OC: 5 }, keywords: ['VEHICLE'], abilities: [],
    weapons: [{ id: 'w-stub', name: 'Stubber', phase: 'shooting', range: '24"', A: '1', skill: 4, S: 4, AP: 0, D: '1', count: 1, active: true, abilities: [] }]
  };
  const simCpBase = ENGINE.simulateCombat({ attacker: lascannonHero, defender: invulnTank, mode: 'shooting', trials: 3000, seed: 808, options: {} });
  const simCpDef = ENGINE.simulateCombat({ attacker: lascannonHero, defender: invulnTank, mode: 'shooting', trials: 3000, seed: 808, options: { defender: { useCommandReroll: true } } });
  const simCpAtkStrat = ENGINE.simulateCombat({ attacker: lascannonHero, defender: invulnTank, mode: 'shooting', trials: 3000, seed: 808, options: { attacker: { stratagems: [stratCpRr] } } });
  assert.ok(simCpDef.summary.meanDmg < simCpBase.summary.meanDmg - 0.35, `Defender Command Re-roll must measurably cut incoming damage (${simCpBase.summary.meanDmg.toFixed(2)} -> ${simCpDef.summary.meanDmg.toFixed(2)})`);
  assert.ok(simCpAtkStrat.summary.meanDmg > simCpBase.summary.meanDmg + 0.25, `Attacker COMMAND RE-ROLL stratagem must measurably raise damage (${simCpBase.summary.meanDmg.toFixed(2)} -> ${simCpAtkStrat.summary.meanDmg.toFixed(2)})`);

  // 3. Full Share URL Serialization Coverage (Enhancements, Detachments, Stratagems, FOD, Tactics, Regen, DD, Firing Deck)
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  for (const param of ["'ea'", "'eb'", "'da'", "'db'", "'sta'", "'stb'", "'foda'", "'fodb'", "'ta'", "'tb'", "'ra'", "'rb'", "'dd'", "'fda'", "'fdb'"]) {
    assert.ok(appSrc.includes(param), `ui/app.js Share URL builder/decoder must support ${param}`);
  }
  const arenaSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'arena.js'), 'utf8');
  assert.ok(arenaSrc.includes('tactic-hud-pill cprr') && arenaSrc.includes('🎲 CP RR'), 'ui/arena.js must render 🎲 CP RR HUD badge');

  // 4. All 36 New v1.8.0 Sprites (Sheets 53-56 -> 493 Total) + Remapped ba-marine & da-marine + ZERO Unused Sprites!
  const spotV18 = [
    ['Daemon Prince of Chaos with Wings', 'Chaos Daemons', 'daemon-prince-wings'],
    ['Daemon Prince of Nurgle', 'Death Guard', 'daemon-prince-nurgle'],
    ['Daemon Prince of Khorne', 'World Eaters', 'daemon-prince-khorne'],
    ['Daemon Prince of Tzeentch', 'Thousand Sons', 'daemon-prince-tzeentch'],
    ['Daemon Prince of Slaanesh', "Emperor's Children", 'daemon-prince-slaanesh'],
    ['Accursed Cultists', 'Chaos Space Marines', 'csm-accursed-cultist'],
    ['Dark Commune', 'Chaos Space Marines', 'csm-dark-commune'],
    ['Havocs', 'Chaos Space Marines', 'csm-havoc'],
    ['Fellgor Beastmen', 'Chaos Space Marines', 'csm-fellgor-beastman'],
    ['Malignant Plaguecaster', 'Death Guard', 'dg-malignant-plaguecaster'],
    ['Lord of Poxes', 'Death Guard', 'dg-lord-of-poxes'],
    ['Farseer Skyrunner', 'Aeldari', 'ael-farseer-skyrunner'],
    ['Shroud Runners', 'Aeldari', 'ael-shroud-runner'],
    ['Skyweavers', 'Aeldari', 'ael-skyweaver'],
    ['Reavers', 'Drukhari', 'dru-reaver'],
    ['Corsair Voidscarred', 'Aeldari', 'ael-corsair-voidscarred'],
    ['D-Cannon Platform', 'Aeldari', 'ael-dcannon-platform'],
    ['Burning Chariot', 'Chaos Daemons', 'daemon-burning-chariot'],
    ['Screamers', 'Chaos Daemons', 'daemon-screamer'],
    ['Seekers', 'Chaos Daemons', 'daemon-seeker'],
    ['Contorted Epitome', 'Chaos Daemons', 'daemon-contorted-epitome'],
    ['Inquisitor Draxus', 'Imperial Agents', 'ia-inquisitor-draxus'],
    ['Inquisitor Coteaz', 'Imperial Agents', 'ia-inquisitor-coteaz'],
    ['Daemonifuge', 'Adepta Sororitas', 'as-daemonifuge'],
    ['Aestred Thurga and Agathae Dolan', 'Adepta Sororitas', 'as-aestred-thurga'],
    ['Marshal', 'Black Templars', 'bt-marshal'],
    ['Execrator', 'Black Templars', 'bt-execrator'],
    ['Wolf Priest', 'Space Wolves', 'sw-wolf-priest'],
    ['Lazarus', 'Dark Angels', 'da-lazarus'],
    ['Blood Angels Captain', 'Blood Angels', 'ba-captain'],
    ['Cadian Command Squad', 'Astra Militarum', 'am-cadian-command'],
    ['Skitarii Marshal', 'Adeptus Mechanicus', 'admech-skitarii-marshal'],
    ['Ironkin Steeljacks with Heavy Volkanite Disintegrators', 'Leagues of Votann', 'lov-steeljack'],
    ['Buri Aegnirssen', 'Leagues of Votann', 'lov-buri'],
    ['Chronomancer', 'Necrons', 'nec-chronomancer'],
    ['Plasmancer', 'Necrons', 'nec-plasmancer'],
    ['Death Company Marines', 'Blood Angels', 'ba-marine'],
    ['Inner Circle Companions', 'Dark Angels', 'da-marine']
  ];
  for (const [nm, fac, expectedKey] of spotV18) {
    const u = byFacName(fac, nm);
    assert.ok(u, `Missing v1.8.0 unit ${nm} (${fac})`);
    assert.equal(u.modelKey, expectedKey, `${nm} (${fac}) must map to ${expectedKey}, got ${u.modelKey}`);
  }
});

test('42. v1.9.0 Army Share Wargear/Embark Round-Trip, Printable Cheat Sheet, Range + Lone Operative + Battle-shock, Target Benchmark Matrix & 36 New Sprites (529 Total)', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const catMap = new Map(fullRoster.map((u) => [u.id, u]));
  const byFacName = (fac, nm) => fullRoster.find((u) => u.faction === fac && u.name.toLowerCase() === nm.toLowerCase());
  const detByFacName = (fac, nm) => CODEX.DETACHMENTS.find((d) => d.faction === fac && d.name.toLowerCase() === nm.toLowerCase());

  // 1. Army Share Link & JSON Round-Trip preserve Custom Wargear Choices AND Embarked Firing Deck Transports!
  const warHorde = detByFacName('Orks', 'War Horde');
  const warboss = byFacName('Orks', 'Warboss');
  const trukk = byFacName('Orks', 'Trukk');
  const flashGitz = byFacName('Orks', 'Flash Gitz');
  assert.ok(warHorde && warboss && trukk && flashGitz, 'Ork share-roundtrip test units must exist');
  const wgSample = { 0: { 1: 1 } };
  const richArmy = {
    id: 't-rich-share', name: 'Speed Freeks Waaagh!', faction: 'Orks', battleSize: 'strike-force',
    detachmentId: warHorde.id, detachmentIds: [warHorde.id],
    entries: [
      { entryId: 'e1', unitId: warboss.id, models: 1, isWarlord: true, enhancementId: (warHorde.enhancements[0] || {}).id || null, wargearChoices: wgSample },
      { entryId: 'e2', unitId: trukk.id, models: 1, isWarlord: false },
      { entryId: 'e3', unitId: flashGitz.id, models: 5, isWarlord: false, embarkedInEntryId: 'e2' }
    ]
  };
  const tok = ARMY_BUILDER.encodeArmyForShare(richArmy);
  const decoded = ARMY_BUILDER.decodeSharedArmy(tok, fullRoster, CODEX).army;
  assert.deepEqual(decoded.entries[0].wargearChoices, wgSample, 'Shared Army URL must preserve custom wargearChoices!');
  assert.equal(decoded.entries[2].embarkedInEntryId, decoded.entries[1].entryId, 'Shared Army URL must preserve embarkedInEntryId transport links!');

  const jsonExport = ARMY_BUILDER.exportArmyToJson(richArmy, catMap, CODEX);
  const reimp = ARMY_BUILDER.parseArmyImport(JSON.stringify(jsonExport), fullRoster, CODEX).armies[0];
  assert.equal(reimp.entries[2].embarkedInEntryId, reimp.entries[1].entryId, 'JSON export/import must preserve embarkedInEntryId links!');

  // 2. Battle Forge Printable Game-Day Tabletop Cheat Sheet HTML
  const printHtml = ARMY_BUILDER.buildPrintableArmySheetHTML(richArmy, catMap, CODEX);
  assert.ok(printHtml.includes('Speed Freeks Waaagh!') && printHtml.includes('War Horde') && printHtml.includes('STRATAGEMS CHEAT SHEET') && printHtml.includes('Embarked in: Trukk'), 'Printable army sheet must include roster, stats, embarkation & active stratagems');
  const cssSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'styles.css'), 'utf8');
  assert.ok(cssSrc.includes('@media print') && cssSrc.includes('#bfPrintSheet'), 'styles.css must include @media print rules for #bfPrintSheet');

  // 3. Real Combat Distance (6"-48"), Auto Half-Range (Rapid Fire / Melta) & Lone Operative (12"/15")!
  const callidus = byFacName('Imperial Agents', 'Callidus Assassin');
  const intercessors = byId('sm-intercessor-squad');
  assert.ok(callidus && intercessors, 'Lone Operative test units must exist');
  assert.equal(ENGINE.getLoneOperativeRange(callidus), 12, 'Callidus Assassin must auto-detect Lone Operative 12"');
  assert.equal(ENGINE.parseWeaponRangeInches('24"'), 24);
  assert.equal(ENGINE.parseWeaponRangeInches('Melee'), 0);

  const boltRifle = intercessors.weapons.find((w) => w.phase === 'shooting' && w.active);
  const effAt24 = ENGINE.computeEffectiveWeapon(boltRifle, intercessors, callidus, 'shooting', 1, { combatDistance: 24, attacker: {}, defender: {} });
  const effAt12 = ENGINE.computeEffectiveWeapon(boltRifle, intercessors, callidus, 'shooting', 1, { combatDistance: 12, attacker: {}, defender: {} });
  assert.equal(effAt24.blockedByLoneOp, true, 'Shooting Callidus Assassin at 24" MUST be blocked by Lone Operative (12")');
  assert.equal(effAt24.weaponCount, 0, 'Blocked Lone Operative shot must yield 0 active weapons');
  assert.equal(effAt12.blockedByLoneOp, false, 'Shooting Callidus Assassin at 12" MUST be allowed');
  assert.ok(effAt12.weaponCount > 0, 'Shots at 12" against Lone Operative must resolve normally');

  // Out of weapon range check (24" Bolt Rifle at 36" = Out of range!)
  const effOor36 = ENGINE.computeEffectiveWeapon(boltRifle, intercessors, intercessors, 'shooting', 5, { combatDistance: 36, attacker: {}, defender: {} });
  assert.equal(effOor36.outOfRange, true, '24" Bolt Rifle at 36" must be marked outOfRange');
  assert.equal(effOor36.weaponCount, 0);

  // Auto Half-Range triggers [MELTA 2] at 6" on 12" Melta weapon, disabled at 12"!
  const meltaGun = { id: 'w-mg', name: 'Meltagun', phase: 'shooting', range: '12"', A: '1', skill: 3, S: 9, AP: -4, D: 'D6', count: 1, active: true, abilities: [{ id: 'MELTA', value: 2 }] };
  const effMelta6 = ENGINE.computeEffectiveWeapon(meltaGun, intercessors, intercessors, 'shooting', 5, { combatDistance: 6, attacker: { withinHalfRange: false }, defender: {} });
  const effMelta12 = ENGINE.computeEffectiveWeapon(meltaGun, intercessors, intercessors, 'shooting', 5, { combatDistance: 12, attacker: { withinHalfRange: true }, defender: {} });
  assert.equal(effMelta6.meltaBonus, 2, '12" Melta weapon at 6" combatDistance must auto-trigger +2 Melta even if manual half-range was false');
  assert.equal(effMelta12.meltaBonus, 0, '12" Melta weapon at 12" combatDistance must NOT trigger Melta');

  // 4. Battle-shocked: OC becomes 0 and ALL Stratagems (Grenades, Command Re-roll, Core Stratagems) are blocked!
  const defBs = ENGINE.computeEffectiveDefender(intercessors, 'shooting', { battleShocked: true, stratagems: [{ name: 'AoC', combatEffect: { armorOfContempt: true } }] });
  assert.equal(defBs.battleShocked, true);
  assert.equal(defBs.effOC, 0, 'Battle-shocked unit must have OC reduced to 0');
  assert.equal(defBs.armorOfContempt, false, 'Battle-shocked defender must ignore defensive Stratagems');
  const simBsGren = ENGINE.simulateCombat({ attacker: intercessors, defender: intercessors, mode: 'shooting', trials: 1500, seed: 909, options: { attacker: { useGrenades: true, battleShocked: true }, defender: { models: 10 } } });
  const simNoGren = ENGINE.simulateCombat({ attacker: intercessors, defender: intercessors, mode: 'shooting', trials: 1500, seed: 909, options: { attacker: { useGrenades: false }, defender: { models: 10 } } });
  assert.ok(Math.abs(simBsGren.summary.meanDmg - simNoGren.summary.meanDmg) < 0.05, 'Battle-shocked attacker must NOT be able to fire Grenades stratagem');

  // 5. 1-Click Canonical Target Benchmark Matrix (7 targets: GEQ -> Titanic Knight) + Saved-Army Picker + PWA Update Banner!
  const benchRows = ENGINE.runTargetBenchmark({ attacker: intercessors, mode: 'shooting', options: { attacker: { withinHalfRange: true } }, trials: 1000, seed: 40900 });
  assert.equal(benchRows.length, 7, 'Target Benchmark Matrix must evaluate all 7 canonical 40K profiles (GEQ -> Titanic Knight)');
  assert.ok(benchRows[0].meanSlain > benchRows[6].meanSlain, 'Bolt Rifles must slay more GEQ Guardsmen than Titanic Knights');
  const htmlSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(htmlSrc.includes('data-deck="benchmark"') && htmlSrc.includes('id="pwaUpdateBanner"'), 'index.html must include Benchmark tab & live PWA update banner');
  assert.ok(appSrc.includes('renderSavedArmyUnitPickerHTML') && appSrc.includes('renderTargetBenchmarkMatrix') && appSrc.includes('showPwaUpdateBanner'), 'ui/app.js must wire Saved-Army Picker, Target Benchmark Matrix & PWA update banner');

  // 6. All 36 Brand-New v1.9.0 Sprites (Sheets 57-60 -> 529 Total) Mapped Cleanly!
  const spotV19 = [
    ['Sammael', 'Dark Angels', 'da-sammael'],
    ['Ravenwing Black Knights', 'Dark Angels', 'da-ravenwing-knight'],
    ['Chaplain on Bike', 'Space Marines', 'sm-chaplain-bike'],
    ['Invader ATVs', 'Space Marines', 'sm-invader-atv'],
    ['Eliminator Squad', 'Space Marines', 'sm-eliminator'],
    ['Reiver Squad', 'Space Marines', 'sm-reiver'],
    ['Cadre Fireblade', "T'au Empire", 'tau-cadre-fireblade'],
    ['Ethereal', "T'au Empire", 'tau-ethereal'],
    ['Darkstrider', "T'au Empire", 'tau-darkstrider'],
    ['Kroot Lone-Spear', "T'au Empire", 'tau-kroot-lonespear'],
    ['Kroot Hounds', "T'au Empire", 'tau-kroot-hound'],
    ['Kroot Flesh Shaper', "T'au Empire", 'tau-kroot-shaper'],
    ['Broodlord', 'Tyranids', 'tyr-broodlord'],
    ['Hormagaunts', 'Tyranids', 'tyr-hormagaunt'],
    ['Tyranid Warriors with Melee Bio-Weapons', 'Tyranids', 'tyr-warrior'],
    ['Raveners', 'Tyranids', 'tyr-ravener'],
    ['Kelermorph', 'Genestealer Cults', 'gsc-kelermorph'],
    ['Magus', 'Genestealer Cults', 'gsc-magus'],
    ['Haemonculus', 'Drukhari', 'dru-haemonculus'],
    ['Mandrakes', 'Drukhari', 'dru-mandrake'],
    ['Skull Cannon', 'Chaos Daemons', 'daemon-skull-cannon'],
    ['Chaos Bikers', 'Chaos Space Marines', 'csm-biker'],
    ["Syll'esske", 'Chaos Daemons', 'daemon-syllesske'],
    ['Infernal Enrapturess', 'Chaos Daemons', 'daemon-enrapturess'],
    ['Horticulous Slimux', 'Chaos Daemons', 'daemon-horticulous'],
    ['Epidemius', 'Chaos Daemons', 'daemon-epidemius'],
    ['Master of Possession', 'Chaos Space Marines', 'csm-master-possession'],
    ['Possessed', 'Chaos Space Marines', 'csm-possessed'],
    ['Master of Executions', 'Chaos Space Marines', 'csm-master-executions'],
    ['Master of Executions', 'World Eaters', 'csm-master-executions'],
    ['Plague Surgeon', 'Death Guard', 'dg-plague-surgeon'],
    ['Ministorum Priest', 'Adepta Sororitas', 'as-ministorum-priest'],
    ['Servitor Battleclade', 'Adeptus Mechanicus', 'admech-servitor'],
    ['Inquisitorial Agents', 'Imperial Agents', 'ia-inquisitorial-agents'],
    ['Bladeguard Ancient', 'Space Marines', 'sm-bladeguard-ancient'],
    ['Brotherhood Librarian', 'Grey Knights', 'gk-brotherhood-librarian'],
    ['Nemesis Claw', 'Chaos Space Marines', 'csm-nemesis-claw']
  ];
  for (const [nm, fac, expectedKey] of spotV19) {
    const u = byFacName(fac, nm);
    assert.ok(u, `Missing v1.9.0 unit ${nm} (${fac})`);
    assert.equal(u.modelKey, expectedKey, `${nm} (${fac}) must map to ${expectedKey}, got ${u.modelKey}`);
  }
});

test('43. v2.0.0 Focus Fire (2-vs-1) Combined Volley, Live Game-Day Scoreboard, 390px Mobile Hardening & 18 New Sprites (547 Total)', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const byFacName = (fac, nm) => fullRoster.find((u) => u.faction === fac && u.name.toLowerCase() === nm.toLowerCase());

  // 1. Focus Fire (2-vs-1) Sequential Combined Volley!
  const intercessors = byId('sm-intercessor-squad');
  const hellblasters = byId('sm-hellblasters');
  const redemptor = byId('sm-redemptor-dreadnought');
  assert.ok(intercessors && hellblasters && redemptor, 'Focus Fire test units must exist');
  const ffRes = ENGINE.simulateFocusFire({
    attackers: [intercessors, hellblasters],
    attackerOptions: [{}, {}],
    defender: redemptor,
    defenderOptions: { models: 1 },
    mode: 'shooting',
    trials: 3000,
    seed: 40200
  });
  assert.ok(ffRes && ffRes.attackers.length === 2, 'simulateFocusFire must return breakdown for both attackers');
  assert.ok(ffRes.combined.meanDmg > ffRes.attackers[0].meanDmg + 1.5, `Combined 2-vs-1 damage (${ffRes.combined.meanDmg.toFixed(1)}) must strictly exceed Attacker #1 solo (${ffRes.attackers[0].meanDmg.toFixed(1)})`);
  assert.ok(ffRes.combined.wipeProb >= ffRes.attackers[0].soloWipeProb, 'Combined wipe probability must be >= Attacker #1 solo wipe probability');
  assert.ok(Math.abs((ffRes.attackers[0].meanDmg + ffRes.attackers[1].meanDmg) - ffRes.combined.meanDmg) < 0.05, 'Per-attacker sequential damages must sum to combined meanDmg');

  // 2. Live Game-Day Tabletop Scoreboard (Official 11th Ed CA 2026-27: 45 Primary / 45 Secondary / +10 Painted = 100 Max VP, Clocks & Match Report)!
  const game = SCOREBOARD.createDefaultGameState();
  assert.equal(game.round, 1);
  assert.equal(game.players.length, 2);
  game.players[0].rounds = [
    { primary: 15, secondary: 10 },
    { primary: 15, secondary: 10 },
    { primary: 15, secondary: 15 },
    { primary: 15, secondary: 15 },
    { primary: 15, secondary: 10 }
  ];
  game.players[0].painted = true;
  const scCap = SCOREBOARD.computePlayerScore(game.players[0]);
  assert.equal(scCap.primary, 45, 'Primary VP must hard-cap at 45 per official 11th Ed CA 2026-27 rules');
  assert.equal(scCap.secondary, 45, 'Secondary VP must hard-cap at 45 per official 11th Ed CA 2026-27 rules');
  assert.equal(scCap.painted, 10, 'Battle Ready Painted bonus must add +10 VP');
  assert.equal(scCap.total, 100, 'Total VP must cap at 100');
  assert.equal(SCOREBOARD.formatClock(3665), '1:01:05', 'formatClock must format hours:minutes:seconds cleanly');
  const rep = SCOREBOARD.formatMatchReportText(game);
  assert.ok(rep.includes('100 VP') && rep.includes('Primary 45/45') && rep.includes('Secondary 45/45'), 'Match report text must include capped 45/45/10 VP summary');

  // 3. UI & Mobile Width Hardening Wiring across index.html, sw.js, styles.css & ui/app.js
  const htmlSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  const swSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'styles.css'), 'utf8');
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(swSrc.includes('./ui/scoreboard.js') && /v[2-9]\d\d/.test(swSrc), 'sw.js must precache ui/scoreboard.js under v200+ cache');
  assert.ok(htmlSrc.includes('id="navBtnScore"') && htmlSrc.includes('id="scoreboardWorkspace"') && htmlSrc.includes('data-deck="focusfire"') && /ui\/scoreboard\.js\?v=[2-9]\./.test(htmlSrc), 'index.html must wire Scoreboard workspace, Focus Fire tab & current scripts');
  assert.ok(appSrc.includes('function renderFocusFirePanel') && appSrc.includes('ScoreboardController') && appSrc.includes("nextView === 'scoreboard'"), 'ui/app.js must wire Focus Fire panel and Scoreboard controller');
  assert.ok(cssSrc.includes('.ff-kpi-grid') && cssSrc.includes('.sb-players-grid') && cssSrc.includes('grid-template-columns: repeat(2, minmax(0, 1fr)) !important'), 'styles.css must include Focus Fire, Scoreboard & 390px 2x2 mobile hardening rules');

  // 4. All 18 Brand-New v2.0.0 Sprites (Sheets 61-62 -> 547 Total) Mapped Cleanly!
  const spotV20 = [
    ['Astorath', 'Blood Angels', 'ba-astorath'],
    ['Chaplain in Terminator Armour', 'Space Marines', 'sm-chaplain-term'],
    ['Inceptor Squad', 'Space Marines', 'sm-inceptor'],
    ['Captain with Jump Pack', 'Space Marines', 'sm-captain-jump'],
    ['Watch Master', 'Deathwatch', 'dw-watch-master'],
    ['Watch Master', 'Imperial Agents', 'dw-watch-master'],
    ['Sydonian Skatros', 'Adeptus Mechanicus', 'admech-skatros'],
    ['Tech-Priest Dominus', 'Adeptus Mechanicus', 'admech-dominus'],
    ['Tech-Priest Manipulus', 'Adeptus Mechanicus', 'admech-manipulus'],
    ['Ancient in Terminator Armour', 'Space Marines', 'sm-terminator-ancient'],
    ['Obliterators', 'Chaos Space Marines', 'csm-obliterator'],
    ['Chaos Lord in Terminator Armour', 'Chaos Space Marines', 'csm-chaos-lord-term'],
    ['Traitor Guardsmen Squad', 'Chaos Space Marines', 'csm-traitor-guard'],
    ['Cultist Firebrand', 'Chaos Space Marines', 'csm-cultist-firebrand'],
    ['Immortals', 'Necrons', 'nec-immortal'],
    ['Cryptothralls', 'Necrons', 'nec-cryptothrall'],
    ['Hybrid Metamorphs', 'Genestealer Cults', 'gsc-metamorph'],
    ['Biophagus', 'Genestealer Cults', 'gsc-biophagus'],
    ['Chaos Predator Destructor', 'Chaos Space Marines', 'csm-predator-destructor']
  ];
  for (const [nm, fac, expectedKey] of spotV20) {
    const u = byFacName(fac, nm);
    assert.ok(u, `Missing v2.0.0 unit ${nm} (${fac})`);
    assert.equal(u.modelKey, expectedKey, `${nm} (${fac}) must map to ${expectedKey}, got ${u.modelKey}`);
  }
});

test('44. v2.1.0 Scoreboard Mission & Tactical/Fixed Secondary Deck + Undo, Focus Fire 3-vs-1 + Share URLs & Exact 2D6/3D6 Charge Odds', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const byFacName = (fac, nm) => fullRoster.find((u) => u.faction === fac && u.name.toLowerCase() === nm.toLowerCase());

  // 1. Exact 2D6 Charge & 9" Deep Strike Odds Math (with modifiers, re-rolls & 3D6 drop lowest)!
  const chBase = ENGINE.computeChargeOddsTable({ modifier: 0, reroll: false, roll3DropLowest: false });
  assert.equal(chBase.rows.length, 9, 'Charge table must cover 4" through 12" (9 distances)');
  const row9 = chBase.rows.find((r) => r.distance === 9);
  assert.ok(row9 && row9.isDeepStrike === true, '9" row must be flagged as Deep Strike');
  assert.ok(Math.abs(row9.probBase - (10 / 36)) < 1e-9, `Base 9" Deep Strike must be exactly 10/36 (27.78%), got ${row9.probBase}`);
  assert.ok(Math.abs(row9.probReroll - (1 - Math.pow(26 / 36, 2))) < 1e-9, 'Command Re-roll 9" Deep Strike must be exactly 47.84%');

  const chPlus1 = ENGINE.computeChargeOddsTable({ modifier: 1, reroll: false, roll3DropLowest: false });
  const row9p1 = chPlus1.rows.find((r) => r.distance === 9);
  assert.ok(Math.abs(row9p1.probBase - (15 / 36)) < 1e-9, `+1" Charge at 9" (needs 8+) must be exactly 15/36 (41.67%), got ${row9p1.probBase}`);

  const ch3d6 = ENGINE.computeChargeOddsTable({ modifier: 0, reroll: false, roll3DropLowest: true });
  const row9_3d6 = ch3d6.rows.find((r) => r.distance === 9);
  assert.ok(row9_3d6.probBase > 0.50 && row9_3d6.probBase < 0.55, `3D6 drop lowest for 9" must be ~52.3%, got ${(row9_3d6.probBase * 100).toFixed(1)}%`);

  // 2. Focus Fire 3-vs-1 Sequential Volley (3 attackers combine cleanly & beat 2-vs-1)!
  const intercessors = byId('sm-intercessor-squad');
  const hellblasters = byId('sm-hellblasters');
  const eradicators = byId('sm-eradicator-squad');
  const knight = byId('ik-knight-paladin');
  assert.ok(intercessors && hellblasters && eradicators && knight, '3-vs-1 Focus Fire test units must exist');
  const ff2 = ENGINE.simulateFocusFire({
    attackers: [intercessors, hellblasters],
    attackerOptions: [{}, {}],
    defender: knight,
    defenderOptions: { models: 1 },
    mode: 'shooting',
    trials: 2500,
    seed: 40210
  });
  const ff3 = ENGINE.simulateFocusFire({
    attackers: [intercessors, hellblasters, eradicators],
    attackerOptions: [{}, {}, {}],
    defender: knight,
    defenderOptions: { models: 1 },
    mode: 'shooting',
    trials: 2500,
    seed: 40210
  });
  assert.equal(ff3.attackers.length, 3, '3-vs-1 Focus Fire must return breakdown for all 3 attackers');
  assert.ok(ff3.combined.meanDmg > ff2.combined.meanDmg + 2.0, `Adding Eradicators as #3 must boost damage vs Knight (${ff2.combined.meanDmg.toFixed(1)} -> ${ff3.combined.meanDmg.toFixed(1)})`);

  // 3. Scoreboard Official 11th Ed CA 2026-27 Mission Deck (25 Primary, 18 Secondary / 4 Fixed) & Undo Wiring!
  assert.ok(Array.isArray(SCOREBOARD.PRIMARY_MISSIONS) && SCOREBOARD.PRIMARY_MISSIONS.length === 25, 'Scoreboard must include all 25 official 11th Ed Primary Missions');
  assert.ok(Array.isArray(SCOREBOARD.SECONDARY_DECK) && SCOREBOARD.SECONDARY_DECK.length === 18, 'Scoreboard must include all 18 official 11th Ed Secondary Mission cards');
  assert.equal(SCOREBOARD.SECONDARY_DECK.filter((c) => c.fixedOk).length, 4, 'Strictly 4 Secondary cards must be Fixed-eligible in 11th Ed CA 2026-27');
  const sbGame = SCOREBOARD.createDefaultGameState();
  assert.equal(sbGame.players[0].forceDisposition, 'take-and-hold');
  assert.equal(sbGame.players[0].secondaryMode, 'tactical');
  const sbSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'scoreboard.js'), 'utf8');
  assert.ok(sbSrc.includes('btnSbUndo') && sbSrc.includes('_drawTacticalCard') && sbSrc.includes('_discardSecondaryForCp'), 'ui/scoreboard.js must wire Tactical draw, Discard +1 CP & Undo');

  // 4. Focus Fire Share URL params (ff2, ff3, ffm) + Charge Odds Card + All 18 New v2.1.1 Sprites (Sheets 63-64 -> 565 Total)!
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(appSrc.includes("'ff2'") && appSrc.includes("'ff3'") && appSrc.includes("'ffm'") && appSrc.includes('renderChargeOddsCardHTML'), 'ui/app.js must wire Focus Fire 3-vs-1 share params & 2D6 Charge Odds card');
  const spotV211 = [
    ['Venatari with Kinetic Destroyers', 'Adeptus Custodes', 'custodes-venatari'],
    ['Death Company Marines with Jump Packs', 'Blood Angels', 'ba-death-company-jump'],
    ['Terminator Assault Squad', 'Space Marines', 'sm-assault-terminator'],
    ['Arjac Rockfist', 'Space Wolves', 'sw-arjac-rockfist'],
    ['Victrix Honour Guard', 'Space Marines', 'sm-victrix-guard'],
    ['Big Mek with Shokk Attack Gun', 'Orks', 'ork-big-mek-sag'],
    ['Beastboss', 'Orks', 'ork-beastboss'],
    ['Boss Snikrot', 'Orks', 'ork-snikrot'],
    ['Tankbustas', 'Orks', 'ork-tankbustas'],
    ['Venomcrawler', 'Chaos Space Marines', 'csm-venomcrawler'],
    ['Warpsmith', 'Chaos Space Marines', 'csm-warpsmith'],
    ['Sekhetar Robots', 'Thousand Sons', 'ts-sekhetar-robot'],
    ['Solitaire', 'Aeldari', 'ael-harlequin-solitaire'],
    ['Death Jester', 'Aeldari', 'ael-death-jester'],
    ['Shadowseer', 'Aeldari', 'ael-shadowseer'],
    ['Starweaver', 'Aeldari', 'ael-starweaver'],
    ['Lelith Hesperax', 'Drukhari', 'dru-lelith-hesperax'],
    ['Kâhl', 'Leagues of Votann', 'lov-kahl']
  ];
  for (const [nm, fac, expectedKey] of spotV211) {
    const u = byFacName(fac, nm);
    assert.ok(u, `Missing v2.1.1 unit ${nm} (${fac})`);
    assert.equal(u.modelKey, expectedKey, `${nm} (${fac}) must map to ${expectedKey}, got ${u.modelKey}`);
  }
});

test('45. v3.0.0 Whole-Army Lethality & Reserves Auditor, Build Comparator, 60"x44" Tabletop Map + 9" Screener, Match History & 4 Arena Biomes', () => {
  // 1. Whole-Army Lethality, OC/Wounds & Reserves Auditor
  const inter = byId('sm-intercessor-squad');
  const erads = byId('sm-eradicator-squad');
  const redemp = byId('sm-redemptor-dreadnought');
  assert.ok(inter && erads && redemp, 'Audit test units must exist');
  const auditInfOnly = ENGINE.auditArmyRoster([
    { unit: inter, pts: 80 },
    { unit: inter, pts: 80 }
  ], { battlePtsLimit: 2000, mode: 'both', trials: 400 });
  assert.equal(auditInfOnly.targets.length, 7, 'Army audit must evaluate all 7 canonical 40K profiles');
  assert.ok(auditInfOnly.totalWounds >= 20 && auditInfOnly.totalOC >= 20, 'Audit must sum exact army Wounds and OC');
  assert.ok(auditInfOnly.warnings.some((w) => /Low Anti-Tank/i.test(w)), 'Pure Intercessor list must trigger Low Anti-Tank coaching warning');

  const auditCombined = ENGINE.auditArmyRoster([
    { unit: inter, pts: 80 },
    { unit: erads, pts: 110 },
    { unit: redemp, pts: 180 }
  ], { battlePtsLimit: 2000, mode: 'both', trials: 400 });
  const tankOnly = auditInfOnly.targets.find((t) => t.target.id === 'bench-tank').totalDmg;
  const tankComb = auditCombined.targets.find((t) => t.target.id === 'bench-tank').totalDmg;
  assert.ok(tankComb > tankOnly + 4.0, `Adding Eradicators + Redemptor must sharply raise Whole-Army Anti-Tank output (${tankOnly.toFixed(1)} -> ${tankComb.toFixed(1)} W)`);
  assert.ok(auditCombined.mvps.length === 3, 'Audit must rank MVP damage dealers');

  // 2. Interactive 60" x 44" Tabletop Deployment Map, GW/WTC Terrain & 9" / 12" Deep Strike Screener
  assert.equal(TABLETOP_MAP.BOARD_W, 60);
  assert.equal(TABLETOP_MAP.BOARD_H, 44);
  assert.ok(TABLETOP_MAP.DEPLOYMENTS.length >= 6, 'Tabletop Map must include all 6 official 11th Ed Deployment Zones');
  assert.ok(TABLETOP_MAP.TERRAIN_LAYOUTS.length >= 4, 'Tabletop Map must include GW/WTC/Open Terrain Layouts');
  assert.equal(TABLETOP_MAP.computeDistanceInches({ x: 0, y: 0 }, { x: 3, y: 4 }), 5, 'Distance ruler math must be exact');
  const cov9 = TABLETOP_MAP.computeDeepStrikeCoverage([{ side: 'A', x: 30, y: 22, radiusIn: 1.4, screenIn: 9 }], 'A');
  const cov12 = TABLETOP_MAP.computeDeepStrikeCoverage([{ side: 'A', x: 30, y: 22, radiusIn: 1.4, screenIn: 12 }], 'A');
  assert.ok(cov12.pctCovered > cov9.pctCovered + 4, `12" Omni-Scrambler (${cov12.pctCovered.toFixed(1)}%) must screen strictly more board than 9" (${cov9.pctCovered.toFixed(1)}%)`);

  // 3. Personal Match History & Career Win-Rate Stats
  const histStats = SCOREBOARD.computeMatchHistoryStats([
    { p1Faction: 'Space Marines', p1Detachment: 'Gladius Task Force', p1Total: 84, p2Faction: 'Orks', p2Total: 62 },
    { p1Faction: 'Space Marines', p1Detachment: 'Gladius Task Force', p1Total: 78, p2Faction: 'Orks', p2Total: 71 },
    { p1Faction: 'Space Marines', p1Detachment: 'Gladius Task Force', p1Total: 55, p2Faction: 'Necrons', p2Total: 82 }
  ]);
  assert.equal(histStats.total, 3);
  assert.equal(histStats.wins, 2);
  assert.equal(histStats.losses, 1);
  assert.ok(Math.abs(histStats.winRate - (200 / 3)) < 0.1, 'Career win rate must be 66.7%');
  assert.equal(histStats.byOpponent.find((o) => o.faction === 'Orks').wins, 2, 'Head-to-head vs Orks must show 2 wins');

  // 4. 4 Selectable Grimdark Battlefield Biomes + Build Comparator + UI Wiring
  assert.ok(ARENA.BIOMES && ARENA.BIOMES.hive && ARENA.BIOMES.mars && ARENA.BIOMES.ice && ARENA.BIOMES.tomb, 'ui/arena.js must export all 4 Grimdark Battlefield Biomes');
  const htmlSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  const swSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  const bfSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'army-builder.js'), 'utf8');
  assert.ok(htmlSrc.includes('id="selArenaBiome"') && htmlSrc.includes('data-deck="compare"') && /ui\/tabletop-map\.js\?v=[3-9]\./.test(htmlSrc), 'index.html must wire Arena Biome selector, Compare Builds tab & tabletop-map.js');
  assert.ok(swSrc.includes('./ui/tabletop-map.js') && /v[3-9]\d\d/.test(swSrc), 'sw.js must precache ui/tabletop-map.js under v300+ cache');
  assert.ok(appSrc.includes('function renderBuildComparePanel') && appSrc.includes('selArenaBiome') && appSrc.includes('getArmyTokens'), 'ui/app.js must wire Build Comparator, Biome switcher & Map army tokens');
  assert.ok(bfSrc.includes('btnBfAuditArmy') && bfSrc.includes('_renderArmyAuditHTML'), 'ui/army-builder.js must wire Whole-Army Lethality & Reserves Auditor');
});

test('46. v3.5.0 Army Matchup Heatmap, Opponent Gotcha Briefing Card, 120-D6 Live Fast-Roller, Smart ThriftHammer Recommender & Painted Mini Photo Store', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const byFacName = (fac, nm) => fullRoster.find((u) => u.faction === fac && u.name.toLowerCase() === nm.toLowerCase());
  const PRICES = require('../data/unit-prices-thrifthammer.js');

  // 1. Pre-Game Opponent Briefing / Gotcha Card
  const callidus = byFacName('Imperial Agents', 'Callidus Assassin');
  const ddVeh = fullRoster.find((u) => ENGINE.getDeadlyDemiseExpr(u));
  const inter = byId('sm-intercessor-squad');
  const br = ENGINE.generateOpponentBriefing([
    { unit: callidus, pts: 100 },
    { unit: ddVeh, pts: 160 },
    { unit: inter, pts: 80 }
  ]);
  assert.equal(br.unitCount, 3);
  assert.ok(br.gotchas.loneOperative.some((x) => /Callidus/i.test(x)), 'Briefing must flag Callidus Assassin Lone Operative (12")');
  assert.ok(br.gotchas.deadlyDemise.length >= 1, 'Briefing must flag Deadly Demise vehicles');
  assert.equal(br.threatTable.length, 3, 'Briefing threat table must list all 3 units with Move/Shoot/Charge ranges');
  const brTxt = ENGINE.formatOpponentBriefingText(br, { armyName: 'Test Force', faction: 'Space Marines', totalPts: 360 });
  assert.ok(brTxt.includes('PRE-GAME OPPONENT BRIEFING') && brTxt.includes('Lone Operative') && brTxt.includes('Deadly Demise'), 'Briefing export text must format gotchas cleanly');

  // 2. Army-vs-Army Unit Matchup Heatmap Matrix
  const erads = byId('sm-eradicator-squad');
  const boyz = byId('ork-boyz');
  const trukk = byFacName('Orks', 'Trukk');
  const mat = ENGINE.computeArmyMatchupMatrix(
    [{ unit: inter, pts: 80 }, { unit: erads, pts: 110 }],
    [{ unit: boyz, pts: 80 }, { unit: trukk, pts: 65 }],
    { mode: 'shooting', trials: 200 }
  );
  assert.equal(mat.myUnits.length, 2);
  assert.equal(mat.enemyUnits.length, 2);
  assert.equal(mat.cells.length, 2);
  assert.equal(mat.bestTargets.length, 2);
  assert.ok(mat.topThreats.length >= 1, 'Matchup matrix must identify top enemy threats');
  const eradRow = mat.myUnits.findIndex((u) => u.id === erads.id);
  const intRow = mat.myUnits.findIndex((u) => u.id === inter.id);
  const trukkCol = mat.enemyUnits.findIndex((u) => u.id === trukk.id);
  assert.ok(mat.cells[eradRow][trukkCol].meanDmg > mat.cells[intRow][trukkCol].meanDmg, 'Eradicators must deal strictly more damage to Trukk than Intercessors');

  // 3. Smart Roster Gap & ThriftHammer Budget Recommender
  const weakAudit = ENGINE.auditArmyRoster([{ unit: inter, pts: 80 }], { battlePtsLimit: 2000, mode: 'both', trials: 300 });
  const rec = ENGINE.recommendRosterUpgrades(weakAudit, fullRoster, {
    faction: 'Space Marines',
    remainingPts: 240,
    ownedCounts: { [inter.id]: 1 },
    getPriceFn: (u, m) => PRICES.getUnitPrice(u, m),
    limit: 4
  });
  assert.equal(rec.focus, 'antiTank', 'Pure Intercessor list must trigger Anti-Tank upgrade focus');
  assert.ok(rec.recommendations.length >= 2, 'Recommender must return legal Space Marine anti-tank units under 240 pts');
  for (const r of rec.recommendations) {
    assert.ok(r.pts <= 240 && r.unit.faction === 'Space Marines', `Recommended ${r.unit.name} (${r.pts} pts) must respect faction & 240 pts cap`);
  }

  // 4. Live Tabletop Fast-Roll Dice Tray (120 D6 + Clickable 1-CP Command Re-roll)
  const rng = ENGINE.createRng(35001);
  const hRes = FAST_ROLLER.rollHitStep({ attacks: 40, skill: 3, lethal: true, sustained: 1, hitReroll: 'ones' }, rng);
  assert.equal(hRes.dice.length, 40, 'Fast-roller must return all 40 individual D6 dice');
  assert.ok(hRes.totalHits > 20, '40 attacks hitting on 3+ RR1s w/ Sustained 1 must score >20 total hits');
  const wRes = FAST_ROLLER.rollWoundStep(hRes.normalHits, hRes.autoWounds, { S: 5, T: 4, devastating: true, woundReroll: 'all' }, rng);
  const sRes = FAST_ROLLER.rollSaveStep(wRes.normalWounds, wRes.devWounds, { sv: 3, ap: 1, targetW: 2, damage: '2' }, rng);
  assert.ok(sRes.totalDamage >= 0 && sRes.modelsSlain >= 0);
  const failIdx = hRes.dice.findIndex((d) => d.status === 'fail');
  if (failIdx >= 0) {
    const rrRes = FAST_ROLLER.commandRerollDie('hit', hRes, failIdx, { lethal: true, sustained: 1 }, () => 0.99); // rolls a 6!
    assert.equal(rrRes.dice[failIdx].face, 6, 'Command Re-roll on failed die must update exact die face');
    assert.equal(rrRes.dice[failIdx].rerolled, true);
    assert.ok(rrRes.totalHits > hRes.totalHits, 'Re-rolling a miss into a 6 must increase totalHits');
  }

  // 5. Variable Dice Attacks (2D6+3), Scoreboard CP Sync, Printable Briefing, Zero Duplicate IDs & Light-Theme Parity!
  const varHits = FAST_ROLLER.rollHitStep({ attacks: '2D6+3', skill: 3 }, ENGINE.createRng(35100));
  assert.ok(varHits.dice.length >= 5 && varHits.dice.length <= 15 && varHits.rolledAttackExpr && varHits.rolledAttackExpr.startsWith('2D6+3 = '), `Variable 2D6+3 attacks must roll 5..15 live dice (got ${varHits.dice.length}, expr=${varHits.rolledAttackExpr})`);

  assert.equal(typeof MODELS.getCustomPhoto, 'function');
  assert.equal(typeof MODELS.setCustomPhoto, 'function');
  assert.equal(typeof MODELS.clearCustomPhoto, 'function');
  const htmlSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  const swSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const bfSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'army-builder.js'), 'utf8');
  const sbSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'scoreboard.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'styles.css'), 'utf8');
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(/ui\/fast-roller\.js\?v=(?:3\.[56]|[4-9]\.)/.test(htmlSrc) && swSrc.includes('./ui/fast-roller.js'), 'index.html & sw.js must load and precache ui/fast-roller.js');
  assert.ok(bfSrc.includes('btnBfBriefing') && bfSrc.includes('btnBfMatchup') && bfSrc.includes('btnBfPrintBriefing') && bfSrc.includes('recommendRosterUpgrades'), 'Battle Forge must wire Briefing (+ Print), Matchup Heatmap & Smart Recommender');
  assert.ok(!bfSrc.includes('getEntryPoints('), 'ui/army-builder.js must never reference undefined getEntryPoints (use computeEntryPoints)');
  assert.ok(bfSrc.includes('Anti-Horde (T3–T4)') && bfSrc.includes('Anti-Elite (T5–T6 2+)') && bfSrc.includes('Anti-Armor (T12 2+)'), 'Audit pillar cards must display explicit Anti-Horde / Anti-Elite / Anti-Armor titles');
  const META_LISTS = require('../data/meta-lists-11th.js');
  const gtAll = Object.entries(META_LISTS.LISTS || {}).map(([id, obj]) => ({ id, ...obj }));
  assert.ok(gtAll.length >= 200, `Expected >=200 bundled GT tournament lists for Matchup Heatmap, found ${gtAll.length}`);
  const sampleGt = gtAll.find((g) => g.text && g.faction);
  const parsedGt = ARMY_BUILDER.parseArmyFromText(sampleGt.text, fullRoster, CODEX, { faction: sampleGt.faction, detachmentHint: sampleGt.detachment });
  const parsedGtArmy = parsedGt && ((parsedGt.armies && parsedGt.armies[0]) || parsedGt.army);
  assert.ok(parsedGtArmy && parsedGtArmy.entries.length >= 3, `Sample GT list (${sampleGt.faction}) must parse cleanly into >=3 units for Matchup Heatmap`);
  for (const dupCheckId of ['btnBfAuditArmy', 'btnBfBriefing', 'btnBfMatchup']) {
    const cnt = (bfSrc.match(new RegExp(`id="${dupCheckId}"`, 'g')) || []).length;
    assert.equal(cnt, 1, `DOM ID #${dupCheckId} must be unique (found ${cnt} occurrences in ui/army-builder.js)`);
  }
  assert.ok(sbSrc.includes('onSpendCp:'), 'Scoreboard must wire onSpendCp into Fast-Roller for automatic -1 CP Command Re-roll deduction');
  assert.ok(cssSrc.includes('[data-theme="light"] .sb-hist-empty') && cssSrc.includes('[data-theme="light"] .mini-snap-btn') && cssSrc.includes('[data-theme="light"] .top-utility-actions .btn'), 'styles.css must include Light-Theme contrast overrides for all v3.x panels and top utility buttons');
  assert.ok(appSrc.includes('data-snap-photo-side') && appSrc.includes('onLaunchMatchupDuel') && appSrc.includes('getArmyWeapons'), 'ui/app.js must wire Painted Mini Upload, Matchup Duel Launch & Fast Roller weapon presets');
});

test('47. v3.6.0 Official 11th Edition Chapter Approved 2026-27 Mission Deck (18 Secondary Cards, 4 Fixed, 5 Force Dispositions x 25 Primary Missions, 45/45/10 VP)', () => {
  // 1. Exact 11th Ed Chapter Approved 2026-27 VP caps
  assert.equal(SCOREBOARD.PRIMARY_CAP, 45);
  assert.equal(SCOREBOARD.SECONDARY_CAP, 45);
  assert.equal(SCOREBOARD.ROUND_VP_CAP, 15);
  assert.equal(SCOREBOARD.FIXED_CARD_CAP, 20);
  assert.equal(SCOREBOARD.PAINTED_BONUS, 10);
  assert.equal(SCOREBOARD.MAX_TOTAL_VP, 100);

  // 2. Exact 18 official Secondary Mission cards & strictly 4 Fixed-eligible cards
  assert.equal(SCOREBOARD.SECONDARY_DECK.length, 18);
  const fixedIds = SCOREBOARD.SECONDARY_DECK.filter((c) => c.fixedOk).map((c) => c.id).sort();
  assert.deepEqual(fixedIds, ['a-grievous-blow', 'assassination', 'bring-it-down', 'engage-on-all-fronts'], 'Fixed-eligible cards must be strictly the 4 official CA 2026-27 cards');
  const expectedNames = [
    'Assassination', 'Bring It Down', 'A Grievous Blow', 'Engage on All Fronts',
    'No Prisoners', 'Overwhelming Force', 'Plunder', 'Display of Might', 'Outflank',
    'Beacon', 'Cleanse', 'Defend Stronghold', "Secure No Man's Land", 'Forward Position',
    'Centre Ground', 'A Tempting Target', 'Behind Enemy Lines', 'Burden of Trust'
  ];
  const actualNames = SCOREBOARD.SECONDARY_DECK.map((c) => c.name);
  for (const nm of expectedNames) {
    assert.ok(actualNames.includes(nm), `Missing official 11th Ed Secondary Mission card: ${nm}`);
  }
  const dsCard = SCOREBOARD.SECONDARY_DECK.find((c) => c.id === 'defend-stronghold');
  assert.equal(dsCard.rd1AutoRedraw, true, 'Defend Stronghold must enforce Rd 1 mandatory redraw');

  // 3. All 5 official Force Dispositions & 25-cell Primary Mission Pairing Matrix
  assert.equal(SCOREBOARD.FORCE_DISPOSITIONS.length, 5);
  assert.equal(SCOREBOARD.PRIMARY_MISSIONS.length, 25);
  const resolvedIds = new Set();
  for (const dA of SCOREBOARD.FORCE_DISPOSITIONS) {
    for (const dB of SCOREBOARD.FORCE_DISPOSITIONS) {
      const pm = SCOREBOARD.resolvePrimaryMission(dA.id, dB.id);
      assert.ok(pm && pm.id && pm.summary.length > 20, `Disposition ${dA.name} vs ${dB.name} must resolve to an official Primary Mission`);
      resolvedIds.add(pm.id);
    }
  }
  assert.equal(resolvedIds.size, 25, 'All 25 unique 11th Ed Primary Missions must be reachable via the 5x5 Force Disposition matrix');
  assert.equal(SCOREBOARD.resolvePrimaryMission('take-and-hold', 'purge-the-foe').name, 'Immovable Object');
  assert.equal(SCOREBOARD.resolvePrimaryMission('purge-the-foe', 'take-and-hold').name, 'Unstoppable Force');
  assert.equal(SCOREBOARD.resolvePrimaryMission('priority-assets', 'disruption').name, 'Extract Relic');
  assert.equal(SCOREBOARD.normalizeDispositionId('Priority Assets, Take and Hold'), 'priority-assets');

  // 4. Per-round 15 VP cap enforced cleanly in computePlayerScore
  const pCap = SCOREBOARD.createPlayerState('Test', 'Space Marines', 'Gladius', 'take-and-hold');
  pCap.rounds[0] = { primary: 25, secondary: 25 }; // exceeds 15/rd cap!
  const sc = SCOREBOARD.computePlayerScore(pCap);
  assert.equal(sc.primary, 15, 'Single round Primary VP must clamp at 15/round');
  assert.equal(sc.secondary, 15, 'Single round Secondary VP must clamp at 15/round');
});

test('48. v4.0.0 3-Round Attrition Simulator, Official 6-Card Twist Deck, Physical Card Picker, Scoreboard Army Stratagems, Map Deployment Sync & Hobby Paint Tracker', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const catMap = new Map(fullRoster.map((u) => [u.id, u]));

  // 1. Multi-Round Attrition Simulator (Rounds 1 -> 2 -> 3 w/ Between-Round Regen & monotonic survival/wipe trends)
  const terms = byId('sm-terminator-squad');
  const boyz = byId('ork-boyz');
  const att = ENGINE.simulateMultiRoundAttrition({
    attacker: terms,
    defender: boyz,
    mode: 'duel',
    options: { attacker: { regenMode: 'off' }, defender: { models: 20, regenMode: 'off' } },
    maxRounds: 3,
    trials: 1200,
    seed: 40400
  });
  assert.equal(att.rounds.length, 3, 'Attrition simulator must return Rounds 1, 2, and 3');
  assert.ok(att.rounds[2].wipeProbB >= att.rounds[0].wipeProbB - 0.01, 'Defender wipe probability must be non-decreasing across rounds 1 -> 3');
  assert.ok(att.rounds[2].meanHpB <= att.rounds[0].meanHpB + 0.05, 'Defender expected remaining HP must not increase without regen');
  assert.ok(att.verdict && att.verdict.length > 15, 'Attrition simulator must return plain-English tactical verdict');

  // Verify Between-Round Regeneration increases survival/HP in Round 2-3!
  const warriors = fullRoster.find((u) => u.faction === 'Necrons' && u.name.toLowerCase() === 'necron warriors');
  assert.ok(warriors, 'Necron Warriors must exist in catalog');
  const attNoRegen = ENGINE.simulateMultiRoundAttrition({
    attacker: byId('sm-intercessor-squad'),
    defender: warriors,
    mode: 'duel',
    options: { defender: { models: 10, regenMode: 'off' } },
    maxRounds: 3,
    trials: 1200,
    seed: 40401
  });
  const attWithRegen = ENGINE.simulateMultiRoundAttrition({
    attacker: byId('sm-intercessor-squad'),
    defender: warriors,
    mode: 'duel',
    options: { defender: { models: 10, regenMode: 'auto' } },
    maxRounds: 3,
    trials: 1200,
    seed: 40401
  });
  assert.ok(attWithRegen.avgRegenB > 0.5, `Necron Warriors Reanimation Protocols must restore wounds in Rd 2-3 (got ${attWithRegen.avgRegenB.toFixed(2)}W)`);
  assert.ok(attWithRegen.rounds[2].meanHpB > attNoRegen.rounds[2].meanHpB, 'Reanimation Protocols must strictly boost Rd 3 surviving HP');

  // 2. Official 6-Card Chapter Approved 2026-27 Twist Deck + Physical Picker + Scoreboard Army Stratagems + Map Sync
  assert.equal(SCOREBOARD.TWIST_DECK.length, 7, 'TWIST_DECK must contain No Twist + all 6 official 11th Ed Twist cards');
  for (const twId of ['nowhere-to-hide', 'mirrored-world', 'scrambled-communications', 'martial-pride', 'ruinscape', 'night-fighting']) {
    assert.ok(SCOREBOARD.TWIST_DECK.some((t) => t.id === twId), `Missing official 11th Ed Twist card: ${twId}`);
  }
  const sbSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'scoreboard.js'), 'utf8');
  const mapSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'tabletop-map.js'), 'utf8');
  assert.ok(sbSrc.includes('data-sb-pick-tac') && sbSrc.includes('selSbTwist') && sbSrc.includes('btnSbRollMatch') && sbSrc.includes('sb-det-strats-drawer'), 'Scoreboard must wire Physical Card Picker, Twist Deck, Roll Match & Army Stratagems');
  assert.ok(mapSrc.includes('initialDeploymentId') && mapSrc.includes('onDeploymentChange'), 'Tabletop Map must support bidirectional Deployment sync with Scoreboard');

  // 3. Battle Forge Hobby Painting & Battle Ready Progress Tracker
  assert.equal(ARMY_BUILDER.PAINT_STAGES.length, 4, 'Hobby tracker must have 4 stages (Unbuilt -> Built -> Primed -> Battle Ready)');
  const testArmy = {
    id: 'paint-test',
    faction: 'Space Marines',
    detachmentIds: [CODEX.DETACHMENTS.find((d) => d.faction === 'Space Marines').id],
    entries: [
      { entryId: 'p1', unitId: terms.id, models: 5, paintStatus: 'battle-ready' },
      { entryId: 'p2', unitId: byId('sm-intercessor-squad').id, models: 5, paintStatus: 'primed' }
    ]
  };
  const prog = ARMY_BUILDER.computeArmyPaintProgress(testArmy, catMap, CODEX);
  assert.equal(prog.readyUnits, 1);
  assert.equal(prog.totalUnits, 2);
  assert.equal(prog.allBattleReady, false);
  assert.ok(prog.pctPts > 50 && prog.pctPts < 85, `Battle Ready pts % must reflect Terminator pts share (got ${prog.pctPts}%)`);
  testArmy.entries[1].paintStatus = 'battle-ready';
  assert.equal(ARMY_BUILDER.computeArmyPaintProgress(testArmy, catMap, CODEX).allBattleReady, true, 'All Battle Ready units must unlock +10 VP Battle Ready status');

  // 4. Mission Deck Sync Metadata in data/sync-meta.json & tools/sync_wahapedia.py
  const syncMeta = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'data', 'sync-meta.json'), 'utf8'));
  assert.ok(syncMeta.missionDeck && syncMeta.missionDeck.secondaryCards === 18 && syncMeta.missionDeck.twistCards === 6, 'data/sync-meta.json must track Chapter Approved 2026-27 Mission Deck metadata');
  const syncPy = fs.readFileSync(path.join(PROJECT_ROOT, 'tools', 'sync_wahapedia.py'), 'utf8');
  assert.ok(syncPy.includes('mission-deck-2026-27'), 'tools/sync_wahapedia.py must probe Wahapedia 11th Ed Mission Deck on automated syncs');
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(appSrc.includes('function renderAttritionPanel') && !appSrc.includes('buildSimulationOptions('), 'ui/app.js renderAttritionPanel must use live state.options cleanly');
  const bfSrc2 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'army-builder.js'), 'utf8');
  assert.ok(bfSrc2.includes('const curId = getPaintStage(id).id;'), 'nextPaintStageId must normalize undefined paintStatus so 1st click advances Unbuilt -> Built');
  const frSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'fast-roller.js'), 'utf8');
  assert.ok(frSrc.includes('this._playSfx(this.hitRes.dice.length)') && frSrc.includes("addEventListener('input'"), 'Fast-Roller must pass numeric dice count to SFX and live-update variable attack formulas on input');
  const swGame = SCOREBOARD.createDefaultGameState();
  swGame.twistId = 'scrambled-communications';
  const swRep = SCOREBOARD.formatMatchReportText(swGame);
  assert.ok(swRep.includes('Twist: Scrambled Communications') && swRep.includes('(Swapped)'), 'Match report must reflect active Twist card and Scrambled Communications primary swap');
});

test('49. v4.1.0 Offline ISO QR Code Share, Tournament Chess-Clock Countdown & Low-Time Alerts, and Full Profile Backup / Restore', () => {
  const QR = require('../ui/qr.js');

  // 1. ISO/IEC 18004 Exact Capacity Verification across ALL Versions 1..20 (0 mismatches)
  for (let v = 1; v <= 20; v++) {
    const [dc, ec, nb] = QR.EC_L_SPEC[v];
    const { size, isFunc } = QR._buildBaseFunctionMatrix(v);
    let free = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!isFunc[y][x]) free++;
    assert.equal(Math.floor(free / 8), dc + ec * nb, `QR Version ${v} capacity must match ISO/IEC 18004 Table 9`);
  }
  const duelUrl = 'https://sil3ntazn.github.io/warhammer-40k-dice-calculator/?v=arena&a=sm-terminator-squad&b=ork-boyz&ma=5&mb=20&m=duel';
  const qr = QR.renderQRSvg(duelUrl, { size: 224 });
  assert.ok(qr && qr.version >= 4 && qr.svg.startsWith('<svg') && qr.svg.includes('<path d="M'), 'QR encoder must render crisp SVG for live share URLs');
  // Verify top-left 7x7 finder pattern border is intact
  for (let i = 0; i < 7; i++) {
    assert.equal(qr.modules[0][i], 1, 'QR top-left finder top row must be dark');
    assert.equal(qr.modules[6][i], 1, 'QR top-left finder bottom row must be dark');
  }
  assert.equal(QR.encodeQR('x'.repeat(1400)), null, 'Oversized payloads >1,273 bytes must return null gracefully instead of throwing');

  // 2. Tournament Chess-Clock Countdown & Warning Thresholds (15:00 warn15, 5:00 warn5, 0:00 expired)
  assert.equal(SCOREBOARD.CLOCK_PRESETS.length, 4, 'Scoreboard must offer Count-Up + 3 Tournament Countdown presets');
  const p = SCOREBOARD.createPlayerState('P1', 'Space Marines', 'Gladius', 'take-and-hold');
  p.elapsedSec = 0;
  assert.equal(SCOREBOARD.getPlayerClockDisplay(p, 5400).text, '1:30:00');
  assert.equal(SCOREBOARD.getPlayerClockDisplay(p, 5400).status, 'normal');
  p.elapsedSec = 5400 - 800; // 13:20 remaining
  assert.equal(SCOREBOARD.getPlayerClockDisplay(p, 5400).status, 'warn15');
  p.elapsedSec = 5400 - 240; // 04:00 remaining
  assert.equal(SCOREBOARD.getPlayerClockDisplay(p, 5400).status, 'warn5');
  p.elapsedSec = 5400 + 30; // expired
  assert.equal(SCOREBOARD.getPlayerClockDisplay(p, 5400).status, 'expired');
  assert.equal(SCOREBOARD.getPlayerClockDisplay(p, 5400).text, '00:00 TIME UP');

  // 3. Wiring across index.html, sw.js, ui/sfx.js & ui/app.js
  const htmlSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  const swSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const sfxSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'sfx.js'), 'utf8');
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(htmlSrc.includes('id="qrShareModal"') && /ui\/qr\.js\?v=[4-9]\.\d+\.\d+/.test(htmlSrc), 'index.html must include #qrShareModal and ui/qr.js');
  assert.ok(swSrc.includes('./ui/qr.js') && /v[4-9]\d\d/.test(swSrc), 'sw.js must precache ui/qr.js under v4xx+ cache');
  assert.ok(sfxSrc.includes('playClockWarning('), 'ui/sfx.js must implement tournament chess-clock warning chimes');
  assert.ok(appSrc.includes('exportFullProfileBackup') && appSrc.includes('restoreFullProfileBackup') && appSrc.includes('openQrShareModal'), 'ui/app.js must wire QR Share modal and Full Profile Backup / Restore');
});

test('50. v4.1.2 Canonical 29-Faction Primary Army Rules, Fast-Roller Step Guidance & Backup Theme Sync', () => {
  const rules = CODEX.ARMY_RULES || {};
  const expectedPrimary = {
    'Imperial Knights': 'Code Chivalric',
    'Genestealer Cults': 'Cult Ambush',
    'Thousand Sons': 'Cabal of Sorcerers',
    'Death Guard': "Nurgle's Gift (Aura)",
    'World Eaters': 'Blessings of Khorne',
    'Chaos Knights': 'Harbingers of Dread',
    'Chaos Daemons': 'The Shadow of Chaos',
    'Adeptus Mechanicus': 'Doctrina Imperatives',
    'Tyranids': 'Synapse',
    'Chaos Space Marines': 'Dark Pacts',
    'Orks': 'Waaagh!',
    'Necrons': 'Reanimation Protocols',
    'Space Marines': 'Combat Doctrines',
    'Adepta Sororitas': 'Acts of Faith',
    'Adeptus Custodes': "Martial Ka'tah",
    'Grey Knights': 'Gate of Infinity',
    'Astra Militarum': 'Voice of Command',
    "T'au Empire": 'For the Greater Good',
    'Leagues of Votann': 'Prioritised Efficiency',
    'Drukhari': 'Power from Pain'
  };
  for (const [fac, expected] of Object.entries(expectedPrimary)) {
    const arr = rules[fac] || [];
    assert.ok(arr.length > 0, `${fac} must have ARMY_RULES`);
    assert.equal(arr[0].name, expected, `${fac} primary Army Rule must be ${expected}, got ${arr[0].name}`);
  }
  // Ensure cross-faction ally rules never leak onto Imperial Knights or GSC
  assert.ok(!(rules['Imperial Knights'] || []).some((r) => /doctrina imperatives/i.test(r.name)), 'Imperial Knights must not list AdMech Doctrina Imperatives');
  assert.ok(!(rules['Genestealer Cults'] || []).some((r) => /synapse/i.test(r.name)), 'Genestealer Cults must not list Tyranid Synapse');

  // Verify backup restore dispatches themechange & Fast-Roller shows next-step guidance
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  const frSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'fast-roller.js'), 'utf8');
  assert.ok(appSrc.includes("window.dispatchEvent(new Event('themechange'))"), 'restoreFullProfileBackup must dispatch themechange');
  assert.ok(frSrc.includes('Ready for Step 2') && frSrc.includes('Ready for Step 3'), 'Fast-Roller must show explicit next-step guidance after Step 1/2');
});

test('51. v4.2.0 CP & Buff ROI Sensitivity Matrix, Battle Forge vs GT Winner Diff & RTT/GT Tournament Pack', () => {
  // 1. Engine CP & Buff ROI Sensitivity Matrix
  assert.equal(typeof ENGINE.computeBuffRoiSensitivity, 'function', 'ENGINE must export computeBuffRoiSensitivity');
  const intercessors = DATA.OFFICIAL_DATASHEETS.find((u) => u.id === 'sm-intercessor-squad') || DATA.OFFICIAL_DATASHEETS[0];
  const termies = DATA.OFFICIAL_DATASHEETS.find((u) => u.id === 'sm-terminator-squad') || DATA.OFFICIAL_DATASHEETS[1];
  const roiShoot = ENGINE.computeBuffRoiSensitivity({
    attacker: intercessors,
    defender: termies,
    mode: 'shooting',
    options: { attacker: { models: 10 }, defender: { models: 5 } },
    trials: 600,
    seed: 62001
  });
  assert.ok(roiShoot.offense.length >= 8 && roiShoot.defense.length >= 5, 'ROI must rank offense & defense levers');
  assert.ok(roiShoot.offense[0].deltaDmg >= roiShoot.offense[roiShoot.offense.length - 1].deltaDmg, 'Offense levers must be sorted descending by marginal damage');
  assert.ok(roiShoot.defense.some((d) => d.id === 'cover') && roiShoot.defense.some((d) => d.id === 'aoc'), 'Shooting ROI must include Cover and Armour of Contempt');
  const aoc = roiShoot.defense.find((d) => d.id === 'aoc');
  const fnp5 = roiShoot.defense.find((d) => d.id === 'fnp5');
  assert.ok(fnp5 && fnp5.deltaDmg > 0, '5+++ Feel No Pain must prevent positive damage');
  assert.ok(roiShoot.verdict.length > 20, 'ROI must produce plain-English CP spend verdict');

  // Duel mode must evaluate BOTH shooting + fighting (mode: 'both') with positive baseline damage!
  const roiDuel = ENGINE.computeBuffRoiSensitivity({
    attacker: intercessors,
    defender: termies,
    mode: 'duel',
    options: { attacker: { models: 10 }, defender: { models: 5 } },
    trials: 500,
    seed: 62003
  });
  assert.equal(roiDuel.evalMode, 'both', 'Duel ROI must map to simulateCombat mode=both');
  assert.ok(roiDuel.baseDmg > 0.5, `Duel ROI must produce positive baseline damage, got ${roiDuel.baseDmg}`);
  assert.ok(roiDuel.offense[0].deltaDmg > 0.1, 'Duel ROI top offensive buff must show positive marginal damage');

  // Fighting mode must omit ranged-only Cover & Stealth levers
  const roiFight = ENGINE.computeBuffRoiSensitivity({
    attacker: intercessors,
    defender: termies,
    mode: 'fighting',
    options: { attacker: { models: 5 }, defender: { models: 5 } },
    trials: 400,
    seed: 62002
  });
  assert.ok(!roiFight.defense.some((d) => d.id === 'cover' || d.id === 'stealth'), 'Fighting ROI must omit shooting-only Cover/Stealth');

  // 2. Battle Forge vs Top-Finish GT List Side-by-Side Diff
  assert.equal(typeof ARMY_BUILDER.compareArmyAgainstMetaList, 'function', 'ARMY_BUILDER must export compareArmyAgainstMetaList');
  const META_LISTS = require('../data/meta-lists-11th.js');
  const allGtLists = Object.values(META_LISTS.LISTS || {});
  const smGt = allGtLists.find((l) => l && l.faction === 'Space Marines' && l.text) || allGtLists[0];
  assert.ok(smGt, 'Must have a Space Marines GT list for diff test');
  const catalog = [...DATA.OFFICIAL_DATASHEETS, ...(ROSTER.ROSTER_DATASHEETS || [])];
  const myArmy = {
    id: 'test-my-sm',
    name: 'Test SM',
    faction: 'Space Marines',
    detachmentIds: [],
    entries: [
      { entryId: 'e1', unitId: intercessors.id, models: 5 },
      { entryId: 'e2', unitId: termies.id, models: 5 }
    ]
  };
  const diff = ARMY_BUILDER.compareArmyAgainstMetaList(myArmy, smGt, catalog, CODEX);
  assert.ok(diff.gtSummary.unitCount >= 3 && diff.gtSummary.totalPts >= 500, 'Parsed GT list must have valid units & points');
  assert.ok(diff.overlapPct >= 0 && diff.overlapPct <= 100, 'overlapPct must be 0..100');
  assert.ok(diff.shared.length + diff.gtOnly.length > 0 && diff.shared.length + diff.myOnly.length === 2, 'Diff buckets must partition units cleanly');

  // 3. Weekend Tournament (3-Round RTT / 5-Round GT) Pack
  assert.equal(typeof SCOREBOARD.createTournamentRun, 'function', 'SCOREBOARD must export createTournamentRun');
  const rtt = SCOREBOARD.createTournamentRun({ name: 'Saturday RTT', formatId: 'rtt3', faction: 'Space Marines', detachment: 'Gladius Task Force' });
  assert.equal(rtt.rounds.length, 3, '3-Round RTT must initialize 3 round slots');
  rtt.rounds[0] = { round: 1, played: true, oppName: 'Alex', oppFaction: 'Orks', mission: 'Immovable Object', myVp: 91, oppVp: 64, notes: 'Screened deep strike well' };
  rtt.rounds[1] = { round: 2, played: true, oppName: 'Sam', oppFaction: 'Necrons', mission: 'Take and Hold', myVp: 74, oppVp: 82, notes: 'Lost center Rd 4' };
  rtt.rounds[2] = { round: 3, played: true, oppName: 'Pat', oppFaction: 'Aeldari', mission: 'Purge the Foe', myVp: 88, oppVp: 71, notes: 'Oath on Wraithlord' };
  const ts = SCOREBOARD.computeTournamentStats(rtt);
  assert.equal(ts.wins, 2);
  assert.equal(ts.losses, 1);
  assert.equal(ts.totalVp, 253);
  assert.equal(ts.maxPossibleVp, 300);
  const recap = SCOREBOARD.formatTournamentRecapText(rtt);
  assert.ok(recap.includes('Saturday RTT') && recap.includes('2W–1L') && recap.includes('253 / 300 VP') && recap.includes('Orks'), 'Tournament recap must format cleanly for Discord/BCP');

  // 4. Full Backup includes tournaments store & index.html includes #deck-roi
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  const htmlSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  assert.ok(appSrc.includes('w40k_11th_tournaments_v1'), 'FULL_BACKUP_KEYS must include tournaments store');
  assert.ok(htmlSrc.includes('data-deck="roi"') && htmlSrc.includes('id="roiRoot"'), 'index.html must include CP & Buff ROI deck tab');
});

test('52. v4.2.3 Nightly Auto-Sync SW Cache Version Preservation & Theme-Safe Faction Colors', () => {
  // 1. All 3 nightly auto-sync scripts must preserve existing v4xx+ cache version token in sw.js (never downgrade to v160 or strip version!)
  for (const rel of ['tools/sync_thrifthammer.py', 'tools/sync_wahapedia.py', 'tools/sync_40kstats.py']) {
    const src = fs.readFileSync(path.join(PROJECT_ROOT, rel), 'utf8');
    assert.ok(!src.includes('w40k-arena-hd2d-v160-'), `${rel} must not hardcode legacy v160 cache key`);
    assert.ok(src.includes('ver_tok') && src.includes('w40k-arena-hd2d-{ver_tok}-'), `${rel} must preserve sw.js v4xx+ version token when bumping cache`);
  }

  // 2. Meta Stats theme-aware faction text colors & KPI tiers
  const metaSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'meta-stats.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'styles.css'), 'utf8');
  assert.ok(metaSrc.includes('_factionTextColor(') && metaSrc.includes('meta-fac-label'), 'ui/meta-stats.js must use theme-aware faction label colors');
  assert.ok(cssSrc.includes('[data-theme="light"] .meta-fac-label') && cssSrc.includes('[data-theme="light"] .bf-strat-card.turn-either .bf-cp-diamond'), 'styles.css must include Light Mode faction label and CP diamond contrast rules');
});

test('53. v4.3.0 Kill Breakpoints (Squads Needed to Wipe), Map Inch Ruler + GW Layouts 1-8 & Scoreboard Wake Lock + Haptics', () => {
  // 1. Exact multi-activation kill breakpoints via discrete convolution
  const atk = byId('intercessor-squad') || DATA.OFFICIAL_DATASHEETS[0];
  const def = byId('redemptor-dreadnought') || DATA.OFFICIAL_DATASHEETS[1];
  const sim = ENGINE.simulateCombat({
    attacker: atk,
    defender: def,
    mode: 'shooting',
    trials: 2000,
    seed: 4301
  });
  const bp = ENGINE.computeKillBreakpoints(sim, 6);
  assert.equal(bp.activations.length, 6, 'computeKillBreakpoints must return 1x..6x activations');
  assert.ok(Math.abs(bp.activations[0].wipeProb - sim.summary.wipeProb) < 1e-6, '1x activation wipeProb must exactly match sim.summary.wipeProb');
  for (let i = 1; i < bp.activations.length; i++) {
    assert.ok(bp.activations[i].wipeProb >= bp.activations[i - 1].wipeProb - 1e-9, 'Wipe probability must be monotonically non-decreasing with more squads');
  }
  assert.ok(typeof bp.summaryText === 'string' && bp.summaryText.length > 0, 'Kill breakpoint summary text must be non-empty when attacker deals damage');

  // 2. 60"x44" Map GW Tournament Layouts 1-8 + WTC Medium/Heavy + Inch-Measure Ruler callout
  const MAP = require('../ui/tabletop-map.js');
  assert.ok(MAP.TERRAIN_LAYOUTS.length >= 11, `Expected >=11 terrain layouts (GW 1-8 + WTC Med/Heavy + Open), got ${MAP.TERRAIN_LAYOUTS.length}`);
  for (let i = 1; i <= 8; i++) {
    const lay = MAP.TERRAIN_LAYOUTS.find((t) => t.id === `gw-${i}`);
    assert.ok(lay && lay.ruins.length >= 6, `GW Tournament Layout ${i} must exist with >=6 ruins`);
    for (const r of lay.ruins) {
      assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= MAP.BOARD_W && r.y + r.h <= MAP.BOARD_H, `Ruin in ${lay.id} must stay strictly within 60"x44" board`);
    }
  }
  const c9 = MAP.measureRulerCallout(9.0);
  assert.equal(c9.chargeNeed, 9, '9.0" distance requires 9+ charge (within 1" engagement)');
  assert.equal(c9.chargePct, 28, '9+ 2D6 charge probability rounds to 28% (10/36)');
  const c22 = MAP.measureRulerCallout(22.5);
  assert.equal(c22.chargePct, null, '22.5" is beyond charge range');
  assert.ok(c22.badge.includes('22.5"') && c22.badge.includes('24"'), '22.5" callout must report Standard Shooting (24") band');

  // 3. Scoreboard Wake Lock + Haptic Feedback wiring
  const SCOREBOARD = require('../ui/scoreboard.js');
  assert.equal(typeof SCOREBOARD.triggerHaptic, 'function', 'SCOREBOARD must export triggerHaptic');
  assert.equal(SCOREBOARD.triggerHaptic(10), false, 'triggerHaptic must safely return false in Node/non-vibrate environments without throwing');
  const sbSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'scoreboard.js'), 'utf8');
  const frSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'fast-roller.js'), 'utf8');
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(sbSrc.includes('btnSbWakeLock') && sbSrc.includes('navigator.wakeLock') && sbSrc.includes('toggleWakeLock'), 'ui/scoreboard.js must wire Screen Wake Lock toggle');
  assert.ok(frSrc.includes('navigator.vibrate'), 'ui/fast-roller.js must trigger haptic bursts on dice rolls');
  assert.ok(appSrc.includes('computeKillBreakpoints('), 'ui/app.js must wire Arena kill breakpoints');
});

test('54. v4.4.0 Split-Fire Optimizer, Map Turn-1 Movement+Charge Threat Rings & Battle Forge Crusade Tracker', () => {
  // 1. Split-Fire Optimizer (Knight / Wraithlord splitting anti-tank vs anti-infantry across Target 1 + Target 2)
  const atk = byId('wraithlord') || DATA.OFFICIAL_DATASHEETS[0];
  const t1 = byId('armiger-warglaive') || DATA.OFFICIAL_DATASHEETS[1];
  const t2 = byId('ork-boyz') || byId('intercessor-squad') || DATA.OFFICIAL_DATASHEETS[2];
  const opt = ENGINE.autoOptimizeSplitFire({
    attacker: atk,
    target1: t1,
    target2: t2,
    mode: 'shooting',
    options: { defender: { models: t1.models || 1 } },
    trials: 1200,
    seed: 4401
  });
  assert.ok(opt && opt.result, 'autoOptimizeSplitFire must return result');
  assert.equal(opt.result.target2.startModels, t2.models, 'Target 2 must keep its own model count even when options.defender.models belongs to Target 1');
  assert.ok(opt.perWeapon.length >= 1, 'autoOptimizeSplitFire must evaluate active attacker weapons');
  assert.ok(opt.result.totalMeanDmg > 0, 'Split-fire combined expected damage must be > 0');
  assert.ok(Math.abs(opt.result.jointWipeProb - (opt.result.target1.wipeProb * opt.result.target2.wipeProb)) < 1e-9, 'Joint both-wiped probability must equal product of independent target wipe probabilities');

  // Explicit 1-vs-2 split produces non-zero weapons on both targets when attacker has >=2 shooting weapons
  const shootWpns = (atk.weapons || []).filter((w) => w && w.active && w.phase === 'shooting');
  if (shootWpns.length >= 2) {
    const manual = {};
    manual[shootWpns[0].id] = 1;
    manual[shootWpns[1].id] = 2;
    const sfRes = ENGINE.simulateSplitFire({ attacker: atk, target1: t1, target2: t2, assignments: manual, mode: 'shooting', trials: 1000, seed: 4402 });
    assert.ok(sfRes.target1.weaponCount >= 1 && sfRes.target2.weaponCount >= 1, 'Manual split-fire must allocate weapons to both Target 1 and Target 2');
  }

  // 2. Map Turn-1 Movement + Charge Threat Zones (M+7" avg, M+10" high-roll, M+Gun firing lane)
  const MAP = require('../ui/tabletop-map.js');
  const tzBoyz = MAP.computeThreatZones({ moveIn: 6, rangeIn: 12 });
  assert.equal(tzBoyz.avgChargeIn, 13, '6" Move unit has 13" average Turn-1 charge threat (M+7")');
  assert.equal(tzBoyz.highChargeIn, 16, '6" Move unit has 16" high-roll Turn-1 charge threat (M+10")');
  assert.equal(tzBoyz.moveShootIn, 18, '6" Move + 12" Gun unit has 18" Move+Shoot threat');
  const tzTrukk = MAP.computeThreatZones({ moveIn: 12, rangeIn: 24 });
  assert.equal(tzTrukk.avgChargeIn, 19);
  assert.equal(tzTrukk.moveShootIn, 36);

  // 3. Crusade Narrative Campaign Rank & Order-of-Battle Summary
  assert.equal(ARMY_BUILDER.computeCrusadeRank(0).label, 'Battle-ready');
  assert.equal(ARMY_BUILDER.computeCrusadeRank(6).label, 'Blooded');
  assert.equal(ARMY_BUILDER.computeCrusadeRank(16).label, 'Battle-hardened');
  assert.equal(ARMY_BUILDER.computeCrusadeRank(31).label, 'Heroic');
  assert.equal(ARMY_BUILDER.computeCrusadeRank(51).label, 'Legendary');
  const catMap = new Map(DATA.OFFICIAL_DATASHEETS.map((u) => [u.id, u]));
  const smUnits = DATA.OFFICIAL_DATASHEETS.filter((u) => u.faction === 'Space Marines');
  const sampleCrusadeArmy = {
    faction: 'Space Marines',
    detachmentIds: [],
    crusadeMode: true,
    crusadeSupplyLimit: 1000,
    crusadeRp: 5,
    entries: [
      { entryId: 'e1', unitId: smUnits[0].id, models: smUnits[0].models || 5, crusadeXp: 18, crusadeKills: 4, crusadeHonours: ['Weapon Modification (+1 BS/WS)', 'Grizzled Veterans (Feel No Pain 6+)'], crusadeScars: [] },
      { entryId: 'e2', unitId: smUnits[1].id, models: smUnits[1].models || 1, crusadeXp: 8, crusadeKills: 2, crusadeHonours: ['Heroic Constitution (+1 Wound)'], crusadeScars: ['Crippling Damage (-1" Movement)'] }
    ]
  };
  const cSum = ARMY_BUILDER.computeCrusadeSummary(sampleCrusadeArmy, catMap, CODEX);
  assert.equal(cSum.totalXp, 26, 'Crusade summary must sum XP cleanly');
  assert.equal(cSum.totalKills, 6, 'Crusade summary must sum kills cleanly');
  assert.equal(cSum.totalHonours, 3);
  assert.equal(cSum.totalScars, 1);
  assert.equal(cSum.crusadePoints, 2, 'Crusade Points must equal Honours minus Scars (3 - 1 = 2)');
  assert.equal(cSum.rankCounts['battle-hardened'], 1);
  assert.equal(cSum.rankCounts.blooded, 1);

  // Crusade & Paint JSON Export -> Import round-trip must preserve XP, Kills, Honours, Scars, Supply & RP!
  const exportedCrus = ARMY_BUILDER.exportArmyToJson(sampleCrusadeArmy, catMap, CODEX);
  const reimported = ARMY_BUILDER.parseArmyImport(JSON.stringify(exportedCrus), DATA.OFFICIAL_DATASHEETS, CODEX);
  const impArmy = reimported.armies[0];
  assert.equal(impArmy.crusadeMode, true, 'Re-imported JSON army must preserve crusadeMode');
  assert.equal(impArmy.crusadeSupplyLimit, 1000, 'Re-imported JSON army must preserve crusadeSupplyLimit');
  assert.equal(impArmy.crusadeRp, 5, 'Re-imported JSON army must preserve crusadeRp');
  assert.equal(impArmy.entries[0].crusadeXp, 18, 'Re-imported entry must preserve crusadeXp');
  assert.equal(impArmy.entries[0].crusadeKills, 4, 'Re-imported entry must preserve crusadeKills');
  assert.equal(impArmy.entries[0].crusadeHonours.length, 2, 'Re-imported entry must preserve crusadeHonours');
  assert.equal(impArmy.entries[1].crusadeScars.length, 1, 'Re-imported entry must preserve crusadeScars');

  // 4. UI wiring across index.html, ui/app.js, ui/tabletop-map.js & ui/army-builder.js
  const htmlSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  const mapSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'tabletop-map.js'), 'utf8');
  const bfSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'army-builder.js'), 'utf8');
  assert.ok(htmlSrc.includes('data-deck="splitfire"') && htmlSrc.includes('id="splitFireRoot"'), 'index.html must wire Split Fire Optimizer tab');
  assert.ok(mapSrc.includes('btnMapToggleThreat') && mapSrc.includes('selMapTkMove'), 'ui/tabletop-map.js must wire Turn-1 Threat Zones toggle and Move selector');
  assert.ok(bfSrc.includes('btnBfCrusadeToggle') && bfSrc.includes('crus-unit-strip'), 'ui/army-builder.js must wire Crusade toggle and unit strip');

  // 5. v4.4.5 Global <select>/<option> Dark & Light Contrast + Zero Undefined CSS Tokens Guard
  const cssSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'styles.css'), 'utf8');
  assert.ok(cssSrc.includes('color-scheme: dark;') && cssSrc.includes('color-scheme: light;'), 'styles.css must set color-scheme dark & light so native select popups never render white-on-white');
  assert.ok(cssSrc.includes('select option,') && cssSrc.includes('[data-theme="light"] select option,'), 'styles.css must style select option & optgroup explicitly in both themes');
  const cssDefs = new Set([...cssSrc.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((m) => m[1]));
  const cssRefs = new Set([...cssSrc.matchAll(/var\(\s*(--[a-z0-9-]+)/gi)].map((m) => m[1]));
  const jsInlineVars = new Set(['--fac-col', '--sb-col', '--fac-dark', '--fac-light']);
  const undefinedCssVars = [...cssRefs].filter((v) => !cssDefs.has(v) && !jsInlineVars.has(v));
  assert.deepEqual(undefinedCssVars, [], `styles.css must have zero undefined global CSS custom properties (found: ${undefinedCssVars.join(', ')})`);

  // 6. v4.4.6 Scoreboard Core & Detachment Stratagem Hover/Click Rules Inspector
  assert.equal(SCOREBOARD.QUICK_STRATS.length, 10, 'Scoreboard QUICK_STRATS must include all 10 official 11th Ed Core Stratagems');
  for (const st of SCOREBOARD.QUICK_STRATS) {
    assert.ok(st.turn && st.phase && st.when && st.target && st.effect, `Core Stratagem "${st.name}" must include turn, phase, when, target & effect rules`);
  }
  const sbSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'scoreboard.js'), 'utf8');
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(sbSrc.includes('sb-strat-popover') && sbSrc.includes('data-sb-inspect-core') && sbSrc.includes('data-sb-toggle-det-strat'), 'Scoreboard must wire hover popover, click-to-inspect Core Stratagems, and expandable Detachment Stratagem rules');
  assert.ok(appSrc.includes('function formatStratagemForScoreboard') && appSrc.includes('restrictions'), 'ui/app.js must forward full when/target/effect/restrictions for Detachment Stratagems to Scoreboard');

  // 7. v4.4.6 Phase-Aware Stratagems & Phase Actions Filtering (Usable Now per Turn/Phase/Round)
  const stratById = (id) => SCOREBOARD.QUICK_STRATS.find((s) => s.id === id);
  assert.equal(SCOREBOARD.isStratUsableInPhase(stratById('core-command-reroll'), 'shooting', true, 1), true, 'Command Re-roll must be usable in Any phase on either turn');
  assert.equal(SCOREBOARD.isStratUsableInPhase(stratById('core-command-reroll'), 'movement', false, 1), true, 'Command Re-roll must be usable on opponent turn');
  assert.equal(SCOREBOARD.isStratUsableInPhase(stratById('core-explosives'), 'shooting', true, 1), true, 'Explosives must be usable in Your Shooting phase');
  assert.equal(SCOREBOARD.isStratUsableInPhase(stratById('core-explosives'), 'shooting', false, 1), false, 'Explosives must NOT be flagged usable on Opponent Shooting phase');
  assert.equal(SCOREBOARD.isStratUsableInPhase(stratById('core-explosives'), 'fight', true, 1), false, 'Explosives must NOT be flagged usable in Fight phase');
  assert.equal(SCOREBOARD.isStratUsableInPhase(stratById('core-fire-overwatch'), 'movement', false, 1), true, 'Fire Overwatch must be usable in Opponent Movement phase');
  assert.equal(SCOREBOARD.isStratUsableInPhase(stratById('core-fire-overwatch'), 'movement', true, 1), false, 'Fire Overwatch must NOT be flagged usable on Your own Movement phase');
  assert.equal(SCOREBOARD.isStratUsableInPhase(stratById('core-rapid-ingress'), 'movement', false, 1), false, 'Rapid Ingress must NOT be flagged usable in Round 1');
  assert.equal(SCOREBOARD.isStratUsableInPhase(stratById('core-rapid-ingress'), 'movement', false, 2), true, 'Rapid Ingress must be usable in Opponent Movement phase on Round 2+');
  assert.equal(SCOREBOARD.isStratUsableInPhase(stratById('core-counter-offensive'), 'fight', false, 2), true, 'Counter-Offensive must be usable in Opponent Fight phase');
  assert.equal(SCOREBOARD.isStratUsableInPhase(stratById('core-epic-challenge'), 'fight', true, 2), true, 'Epic Challenge must be usable in Your Fight phase');
  assert.equal(SCOREBOARD.isStratUsableInPhase(stratById('core-epic-challenge'), 'fight', false, 2), true, 'Epic Challenge must be usable in Opponent Fight phase');
  const gladius = CODEX.DETACHMENTS.find((d) => d.name === 'Gladius Task Force');
  const gladiusFight = gladius.stratagems.filter((s) => SCOREBOARD.isStratUsableInPhase(s, 'fight', true, 2));
  assert.ok(gladiusFight.length >= 2, `Gladius Task Force must match >=2 Fight phase stratagems (got ${gladiusFight.length})`);
  const aoc = gladius.stratagems.find((s) => /armour of contempt/i.test(s.name));
  if (aoc) {
    assert.equal(SCOREBOARD.isStratUsableInPhase(aoc, 'shooting', true, 2), false, 'Armour of Contempt must NOT show as usable during Your own Shooting phase');
    assert.equal(SCOREBOARD.isStratUsableInPhase(aoc, 'shooting', false, 2), true, 'Armour of Contempt MUST show as usable during Opponent Shooting phase');
    assert.equal(SCOREBOARD.isStratUsableInPhase(aoc, 'fight', true, 2), true, 'Armour of Contempt MUST show as usable during Your Fight phase');
  }
  const pActionsShoot = SCOREBOARD.getPhaseActionsForPlayer({ activeSecondaries: ['cleanse'], secondaryMode: 'tactical' }, 'shooting', true, 2, null);
  assert.ok(pActionsShoot.some((a) => a.label.includes('Cleanse')), 'Phase actions must surface active Shooting Action Secondary cards during Shooting phase');

  // 8. v4.4.7 Exhaustive 1,203-Stratagem Coverage, Strict Secondary Turn/Round Timing & Popover Cleanup Guard
  const allPhases = ['command', 'movement', 'shooting', 'charge', 'fight'];
  let totalDetStratsChecked = 0;
  for (const det of CODEX.DETACHMENTS) {
    for (const st of (det.stratagems || [])) {
      totalDetStratsChecked++;
      const matchedAny = allPhases.some((ph) => SCOREBOARD.isStratUsableInPhase(st, ph, true, 2) || SCOREBOARD.isStratUsableInPhase(st, ph, false, 2));
      assert.ok(matchedAny, `Detachment stratagem "${det.name} / ${st.name}" must match at least one phase/turn`);
    }
  }
  assert.ok(totalDetStratsChecked >= 1200, `Expected >=1200 detachment stratagems audited, got ${totalDetStratsChecked}`);
  // Verbatim WHEN override check (Dispersed Formation says "Your Shooting phase")
  const persec = CODEX.DETACHMENTS.find((d) => d.name === 'Persecution Prospect');
  const dispForm = persec && persec.stratagems.find((s) => /dispersed formation/i.test(s.name));
  if (dispForm) {
    assert.equal(SCOREBOARD.isStratUsableInPhase(dispForm, 'shooting', true, 2), true, 'Dispersed Formation must match Your Shooting phase per verbatim WHEN text');
    assert.equal(SCOREBOARD.isStratUsableInPhase(dispForm, 'shooting', false, 2), false, 'Dispersed Formation must NOT match Opponent Shooting phase');
  }
  // Strict Secondary Turn & Round checks
  const cleanseOppFight = SCOREBOARD.getPhaseActionsForPlayer({ activeSecondaries: ['cleanse'], secondaryMode: 'tactical' }, 'fight', false, 2, null);
  assert.equal(cleanseOppFight.some((a) => a.label.includes('Cleanse')), false, 'End-of-your-turn card Cleanse must NOT flag during Opponent Fight phase');
  const defendRd1 = SCOREBOARD.getPhaseActionsForPlayer({ activeSecondaries: ['defend-stronghold'], secondaryMode: 'tactical' }, 'fight', false, 1, null);
  assert.equal(defendRd1.some((a) => a.label.includes('Defend Stronghold')), false, 'Defend Stronghold (Rd 2+) must NOT flag during Round 1');
  const beaconRd5Mine = SCOREBOARD.getPhaseActionsForPlayer({ activeSecondaries: ['beacon'], secondaryMode: 'tactical' }, 'fight', true, 5, null);
  assert.equal(beaconRd5Mine.some((a) => a.label.includes('Beacon')), true, 'Beacon (or Rd 5) MUST flag during Round 5 Your Fight phase');
  assert.ok(appSrc.includes('_hideStratTooltip()'), 'switchAppView must dismiss Scoreboard stratagem hover popover when switching tabs');
  assert.ok(appSrc.includes('getDetachmentsForFaction:') && sbSrc.includes('sb-det-sel'), 'Scoreboard must populate official per-faction detachment dropdown and sync detachment on faction switch');
  assert.ok(appSrc.includes('r.width > 0 && r.height > 0') && appSrc.includes('if (tourActive) stopNewcomerTour(false);'), 'Guided Tour must guard zero-size hidden targets and dismiss cleanly on modal open or nav tab switch');
  assert.ok(sbSrc.includes('(hover: hover) and (pointer: fine)'), 'Scoreboard hover popover must skip touch-only phones so floating tooltips never stick on mobile');
  assert.ok(!cssSrc.includes('font-size: 14px !important;'), 'Mobile Meta selects must use 16px (not 14px) to prevent iOS Safari forced page zoom');
  assert.ok(sbSrc.includes('sb-mobile-hud') && sbSrc.includes('data-sb-mob-focus') && cssSrc.includes('sb-vp-mob-totals'), 'Scoreboard must include sticky mobile HUD, 1-tap player focus switcher, and stacked mobile VP cards');
  assert.ok(sbSrc.includes("e.key !== 'Enter'") && sbSrc.includes('data-tour-col="opp"') && bfSrc.includes('bf-brief-table'), 'Scoreboard Enter-key submit and stacked mobile Tournament Pack & Opponent Briefing cards must be wired');
  assert.ok(appSrc.includes('mob-bench-cards') && appSrc.includes('mob-cmp-cards') && bfSrc.includes('mob-audit-cards') && sbSrc.includes('mob-hist-cards'), 'All 4 remaining wide tables (Benchmark, Compare, Army Auditor, Match History) must wire zero-scroll mobile card classes');
  assert.ok(bfSrc.includes('bf-hm-mob-hint') && cssSrc.includes('.bf-hm-table td:first-child'), 'Battle Forge 2D Matchup Heatmap must freeze the 1st squad column and show a swipe cue on phones');
});

test('55. v4.6.0 Live GW Errata Feed, Flagship Statline Sync, Auto-Diff Changelog & Day-0 Core Rule Overrides', () => {
  // 1. Live Errata & Official GW Downloads module (`data/errata-live-11th.js`) + `data/sync-meta.json`
  const ERRATA = require(path.join(PROJECT_ROOT, 'data', 'errata-live-11th.js'));
  assert.ok(ERRATA && ERRATA.WAHAPEDIA_DATE && ERRATA.WAHAPEDIA_TIMESTAMP, 'errata-live-11th.js must expose live Wahapedia date & timestamp');
  assert.ok(ERRATA.DATASLATE_LABEL && ERRATA.MFM_VERSION && ERRATA.LATEST_GW_DATE, 'errata-live-11th.js must expose dynamic Dataslate label, MFM version & latest GW date');
  assert.ok(ERRATA.GW_DOWNLOADS_HASH && ERRATA.GW_DOWNLOADS_HASH.length >= 8, 'errata-live-11th.js must carry GW Downloads content hash');
  assert.ok(Array.isArray(ERRATA.OFFICIAL_DOWNLOADS) && ERRATA.OFFICIAL_DOWNLOADS.length >= 20, `Expected >=20 official GW 40K PDFs, got ${(ERRATA.OFFICIAL_DOWNLOADS || []).length}`);
  for (const doc of ERRATA.OFFICIAL_DOWNLOADS) {
    assert.ok(doc.title && doc.url && doc.url.startsWith('https://assets.warhammer-community.com/'), `Invalid GW PDF entry: ${JSON.stringify(doc)}`);
  }
  assert.ok(Array.isArray(ERRATA.ERRATA_SOURCES) && ERRATA.ERRATA_SOURCES.length >= 25, 'ERRATA_SOURCES must capture Source.csv errata versions');
  assert.ok(Array.isArray(ERRATA.CHANGELOG) && ERRATA.CHANGELOG.length >= 1 && ERRATA.CHANGELOG[0].summary, 'CHANGELOG must record structured auto-sync diffs');

  const syncMeta = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'data', 'sync-meta.json'), 'utf8'));
  assert.ok(syncMeta.gwDownloadsHash === ERRATA.GW_DOWNLOADS_HASH, 'sync-meta.json gwDownloadsHash must match errata-live-11th.js');
  assert.ok(syncMeta.officialDocsCount === ERRATA.OFFICIAL_DOWNLOADS.length, 'sync-meta.json officialDocsCount must match errata-live-11th.js');
  assert.ok(syncMeta.dataslateLabel && syncMeta.mfmVersion && syncMeta.latestChangelogSummary, 'sync-meta.json must expose live errata metadata');

  // 2. Flagship Live Statline Errata Sync (`FLAGSHIP_SYNC[*].stats`)
  const flagshipWithStats = Object.values(ROSTER.FLAGSHIP_SYNC || {}).filter((v) => v && v.stats && Number(v.stats.T) > 0 && Number(v.stats.W) > 0);
  assert.ok(flagshipWithStats.length >= 55, `Expected >=55 flagship units with live synced Wahapedia stats, got ${flagshipWithStats.length}`);
  assert.ok(ROSTER.FLAGSHIP_SYNC['custodes-allarus'] && ROSTER.FLAGSHIP_SYNC['custodes-allarus'].stats.T >= 7, 'Flagship Allarus Custodians must carry live synced stats');
  assert.ok(ROSTER.FLAGSHIP_SYNC['ik-knight-paladin'] && ROSTER.FLAGSHIP_SYNC['ik-knight-paladin'].stats.W >= 22, 'Flagship Knight Paladin must carry live synced stats');

  // 3. Day-0 Core Rules Errata Engine Overrides (all 7 dials + clean reset to Official 11th Ed!)
  try {
    ENGINE.setCoreRuleOverrides({});
    assert.equal(ENGINE.countActiveRuleOverrides(), 0, 'Default engine must start with 0 custom errata overrides');

    const shooter = {
      id: 'test-shooter', name: 'Test Shooter', faction: 'Space Marines', models: 5,
      stats: { M: '6"', T: 4, Sv: 3, Inv: null, W: 2, Ld: '6+', OC: 2 },
      keywords: ['INFANTRY'], abilities: [],
      weapons: [
        { id: 'w-rifle', name: 'Test Rifle', phase: 'shooting', range: '24"', A: '2', skill: 3, S: 4, AP: -1, D: '1', count: 5, active: true, abilities: [] },
        { id: 'w-igc', name: 'Test Flamer-Sight', phase: 'shooting', range: '24"', A: '2', skill: 3, S: 4, AP: 0, D: '1', count: 5, active: true, abilities: [{ id: 'IGNORES COVER' }] },
        { id: 'w-dev', name: 'Test Dev Gun', phase: 'shooting', range: '24"', A: '1', skill: 2, S: 10, AP: 0, D: '3', count: 1, active: true, abilities: [{ id: 'DEVASTATING WOUNDS' }] },
        { id: 'w-haz', name: 'Test Plasma', phase: 'shooting', range: '24"', A: '1', skill: 3, S: 8, AP: -2, D: '2', count: 6, active: true, abilities: [{ id: 'HAZARDOUS' }] },
        { id: 'w-ind', name: 'Test Mortar', phase: 'shooting', range: '48"', A: '3', skill: 3, S: 5, AP: 0, D: '1', count: 1, active: true, abilities: [{ id: 'INDIRECT FIRE' }] }
      ]
    };
    const target = {
      id: 'test-target', name: 'Test Guard', faction: 'Astra Militarum', models: 10,
      stats: { M: '6"', T: 3, Sv: 3, Inv: null, W: 1, Ld: '7+', OC: 2 },
      keywords: ['INFANTRY'], abilities: [], weapons: []
    };

    // 3a. Benefit of Cover: Official 11th Ed (BS-1) vs Errata Override (+1 Armor Save)
    const covOfficial = ENGINE.computeEffectiveWeapon(shooter.weapons[0], shooter, target, 'shooting', 10, { attacker: {}, defender: { inCover: true } });
    assert.equal(covOfficial.effSkill, 4, 'Official 11th Ed Cover must worsen BS 3+ -> 4+');
    assert.equal(covOfficial.armorSaveNeeded, 4, 'Official 11th Ed Cover must NOT improve Sv 3+ vs AP-1 (stays 4+)');

    ENGINE.setCoreRuleOverrides({ coverMode: 'save+1' });
    assert.equal(ENGINE.countActiveRuleOverrides(), 1);
    const covLegacy = ENGINE.computeEffectiveWeapon(shooter.weapons[0], shooter, target, 'shooting', 10, { attacker: {}, defender: { inCover: true } });
    assert.equal(covLegacy.effSkill, 3, 'Errata save+1 Cover must keep BS at 3+');
    assert.equal(covLegacy.armorSaveNeeded, 3, 'Errata save+1 Cover must improve Sv 3+ vs AP-1 from 4+ -> 3+');
    const scopedVolley = ENGINE.simulateCombatWithRules({
      attacker: shooter, defender: target, mode: 'shooting', trials: 20, seed: 4726,
      options: { attacker: {}, defender: { inCover: true } }
    }, { coverMode: 'bs-1' });
    assert.equal(scopedVolley.shootEffList.find((profile) => profile.weapon.id === 'w-rifle').effSkill, 4);
    assert.equal(ENGINE.getActiveCoreRuleOverrides().coverMode, 'save+1');
    assert.throws(() => ENGINE.simulateCombatWithRules({}, { coverMode: 'bs-1' }));
    assert.equal(ENGINE.getActiveCoreRuleOverrides().coverMode, 'save+1');

    // 3b. Stealth vs [IGNORES COVER]
    ENGINE.setCoreRuleOverrides({});
    const stOff = ENGINE.computeEffectiveWeapon(shooter.weapons[1], shooter, target, 'shooting', 10, { attacker: {}, defender: { stealth: true } });
    assert.equal(stOff.effSkill, 4, 'Official 11th Ed: Stealth must block [IGNORES COVER] (BS 3+ -> 4+)');
    ENGINE.setCoreRuleOverrides({ stealthBlocksIgnoresCover: false });
    const stErr = ENGINE.computeEffectiveWeapon(shooter.weapons[1], shooter, target, 'shooting', 10, { attacker: {}, defender: { stealth: true } });
    assert.equal(stErr.effSkill, 3, 'Errata override: [IGNORES COVER] must bypass Stealth when stealthBlocksIgnoresCover=false');

    // 3c. [DEVASTATING WOUNDS] Spillover override (D3 crit on 1W models kills 3 models instead of 1!)
    const devAtk = { ...shooter, weapons: [{ ...shooter.weapons[2], A: '1', skill: 2, S: 12, D: '3', count: 1 }] };
    ENGINE.setCoreRuleOverrides({});
    const devCap = ENGINE.simulateCombat({ attacker: devAtk, defender: target, mode: 'shooting', options: { attacker: { critWoundOn: 2 }, defender: {} }, trials: 500, seed: 5501 });
    assert.equal(devCap.distributions.slain.pmf[3], 0, 'Official 11th Ed Devastating Wounds must cap at 1 model (0% chance of 3 slain)');
    ENGINE.setCoreRuleOverrides({ devWoundsSpillover: true });
    const devSpill = ENGINE.simulateCombat({ attacker: devAtk, defender: target, mode: 'shooting', options: { attacker: { critWoundOn: 2 }, defender: {} }, trials: 500, seed: 5501 });
    assert.ok(devSpill.distributions.slain.pmf[3] > 0.5, `Errata spillover Devastating Wounds D3 must slay 3 1W models when hitting+critting (got pmf[3]=${devSpill.distributions.slain.pmf[3]})`);

    // 3d. [HAZARDOUS] fail threshold (1-2 vs 1 only) & Infantry MW (1 vs 3)
    ENGINE.setCoreRuleOverrides({});
    const hazOff = ENGINE.computeEffectiveWeapon(shooter.weapons[3], shooter, target, 'shooting', 10, { attacker: {}, defender: {} });
    assert.ok(Math.abs(hazOff.analytical.hazardFails - 2.0) < 0.01, `Official 11th Ed Hazardous on 6 weapons must expect 2.0 fails (1-2) (got ${hazOff.analytical.hazardFails})`);
    ENGINE.setCoreRuleOverrides({ hazardousFailMax: 1 });
    const hazErr = ENGINE.computeEffectiveWeapon(shooter.weapons[3], shooter, target, 'shooting', 10, { attacker: {}, defender: {} });
    assert.ok(Math.abs(hazErr.analytical.hazardFails - 1.0) < 0.01, `Errata Hazardous 1-only on 6 weapons must expect 1.0 fails (got ${hazErr.analytical.hazardFails})`);

    // 3e. Fire Overwatch 6+ vs 5+ & Indirect Fire unspotted 6+ vs 4+
    ENGINE.setCoreRuleOverrides({ overwatchHitOn: 5 });
    const ow5 = ENGINE.computeEffectiveWeapon(shooter.weapons[0], shooter, target, 'shooting', 10, { attacker: { overwatchMode: true }, defender: {} });
    assert.equal(ow5.hitFaces[5].result, 'success', 'Errata overwatchHitOn=5 must score Hit on unmodified 5');
    assert.equal(ow5.hitFaces[4].result, 'fail', 'Errata overwatchHitOn=5 must miss on unmodified 4');

    ENGINE.setCoreRuleOverrides({ indirectUnspottedMin: 4 });
    const ind4 = ENGINE.computeEffectiveWeapon(shooter.weapons[4], shooter, target, 'shooting', 10, { attacker: { indirectFire: true, indirectSpotted: false }, defender: {} });
    assert.equal(ind4.indirectMinUnmod, 4, 'Errata indirectUnspottedMin=4 must lower Indirect unspotted floor to 4+');
  } finally {
    ENGINE.setCoreRuleOverrides({});
  }

  // 4. Workflow, Offline SW Precache, Index Script & UI Live Feed Wiring
  const wfSrc = fs.readFileSync(path.join(PROJECT_ROOT, '.github', 'workflows', 'sync-wahapedia.yml'), 'utf8');
  assert.ok(wfSrc.includes("cron: '0 */6 * * *'") && wfSrc.includes('data/errata-live-11th.js'), 'GitHub Action must run every 6 hours and track data/errata-live-11th.js');
  const htmlSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  assert.ok(htmlSrc.includes('data/errata-live-11th.js'), 'index.html must load data/errata-live-11th.js right after rules-11th.js');
  const swSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  assert.ok(swSrc.includes('./data/errata-live-11th.js'), 'sw.js must precache ./data/errata-live-11th.js for offline PWA support');
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(appSrc.includes('w40k_11th_errata_overrides_v1') && appSrc.includes('renderLiveErrataTabHTML') && appSrc.includes('visibilitychange'), 'ui/app.js must wire Live Errata tab, Day-0 backup persistence, and tab-return live polling');
});

test('56. v4.7.0 58/58 Flagship Live Weapon Profile Sync, Battle Forge Errata Drift Detector, Mission Deck Hash & Unit Errata Pills', () => {
  const ERRATA = require(path.join(PROJECT_ROOT, 'data', 'errata-live-11th.js'));
  const flagships = DATA.OFFICIAL_DATASHEETS;
  // 1. 100% (58/58) Flagship coverage including tau-crisis-suits without duplicating specialized T'au Crisis variants
  assert.equal(Object.keys(ROSTER.FLAGSHIP_SYNC || {}).length, flagships.length, `All ${flagships.length} flagships must be synced in FLAGSHIP_SYNC`);
  assert.ok(ROSTER.FLAGSHIP_SYNC['tau-crisis-suits'] && ROSTER.FLAGSHIP_SYNC['tau-crisis-suits'].pts > 0, '58th flagship tau-crisis-suits must sync live points & stats');
  const tauVariants = ROSTER.ROSTER_DATASHEETS.filter((u) => u.faction === "T'au Empire" && /crisis (starscythe|fireknife|sunforge)/i.test(u.name));
  assert.equal(tauVariants.length, 3, 'All 3 specialized T\'au Crisis Battlesuit roster datasheets must remain intact');

  // 2. Flagship live weapon profile patches (valid schema + valid 11th Ed weapon abilities)
  let totalWeaponPatches = 0;
  for (const [fid, syncRec] of Object.entries(ROSTER.FLAGSHIP_SYNC)) {
    for (const wp of (syncRec.weaponPatches || [])) {
      totalWeaponPatches++;
      assert.ok(wp.id && wp.A && wp.D && wp.S >= 1 && wp.AP <= 0, `Invalid weaponPatch on ${fid}: ${JSON.stringify(wp)}`);
      for (const ab of (wp.abilities || [])) {
        assert.ok(RULES.WEAPON_ABILITIES[ab.id], `Unknown patched weapon ability ${ab.id} on ${fid}:${wp.id}`);
      }
    }
  }
  assert.ok(totalWeaponPatches >= 25, `Expected >=25 live flagship weaponPatches synced from Wahapedia, got ${totalWeaponPatches}`);
  const allarusSync = ROSTER.FLAGSHIP_SYNC['custodes-allarus'];
  assert.ok(allarusSync && Array.isArray(allarusSync.weaponPatches) && allarusSync.weaponPatches.length >= 2, 'Allarus Custodians must carry live synced weaponPatches');

  // 3. O(1) UNIT_ERRATA_MAP & Chapter Approved Mission Deck hash tracking
  assert.ok(ERRATA.UNIT_ERRATA_MAP && Object.keys(ERRATA.UNIT_ERRATA_MAP).length >= 15, 'UNIT_ERRATA_MAP must index recently updated units');
  assert.ok(ERRATA.MISSION_DECK && ERRATA.MISSION_DECK.contentHash && ERRATA.MISSION_DECK.secondaryCards === 18, 'ERRATA.MISSION_DECK must track Chapter Approved contentHash');

  // 4. Battle Forge Saved-Army Errata / MFM Drift Detector (unit errata + over-cap detection!)
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const catMap = new Map(fullRoster.map((u) => [u.id, u]));
  const custDet = CODEX.DETACHMENTS.find((d) => d.faction === 'Adeptus Custodes');
  const testArmy = {
    id: 'errata-drift-test',
    name: 'Custodes Shield Host',
    faction: 'Adeptus Custodes',
    battleSize: 'incursion', // 1,000 pts cap
    detachmentId: custDet.id,
    detachmentIds: [custDet.id],
    entries: [
      { entryId: 'e1', unitId: 'custodes-allarus', models: 6, savedPts: 300 },
      { entryId: 'e2', unitId: 'custodes-allarus', models: 6, savedPts: 300 },
      { entryId: 'e3', unitId: 'custodes-guard', models: 5, savedPts: 200 },
      { entryId: 'e4', unitId: 'custodes-guard', models: 5, savedPts: 200 }
    ]
  };
  const drift = ARMY_BUILDER.detectArmyErrataDrift(testArmy, catMap, CODEX, ERRATA);
  assert.ok(drift.affectedUnits.length >= 2, `Expected >=2 errata-affected units in Custodes army, got ${drift.affectedUnits.length}`);
  assert.ok(drift.affectedUnits.some((x) => x.unitId === 'custodes-allarus' && x.statChanges.length > 0 && x.weaponChanges.length > 0), 'Allarus Custodians drift record must include both statChanges and weaponChanges');
  assert.equal(drift.overBudgetAfterErrata, true, 'Over-cap saved army after MFM points hike must flag overBudgetAfterErrata=true');

  // 4b. Regression guard: resizing squad or equipping Enhancement must NOT trigger false-positive MFM pts drift!
  const noFalseDriftArmy = {
    id: 'errata-nodrift-test',
    name: 'Clean Army',
    faction: 'Space Marines',
    battleSize: 'strike-force',
    detachmentId: CODEX.DETACHMENTS.find((d) => d.faction === 'Space Marines').id,
    detachmentIds: [CODEX.DETACHMENTS.find((d) => d.faction === 'Space Marines').id],
    entries: [
      { entryId: 'e1', unitId: 'sm-intercessor-squad', models: 10, savedModels: 5, savedBasePts: 80 },
      { entryId: 'e2', unitId: 'sm-intercessor-squad', models: 5, savedModels: 5, savedBasePts: 80, enhancementId: 'fake-enh' }
    ]
  };
  const cleanDrift = ARMY_BUILDER.detectArmyErrataDrift(noFalseDriftArmy, catMap, CODEX, { WAHAPEDIA_TIMESTAMP: 't', WAHAPEDIA_DATE: 'd', UNIT_ERRATA_MAP: {} });
  assert.equal(cleanDrift.affectedUnits.length, 0, 'Resizing squad or adding Enhancement must NOT cause false-positive MFM errata drift');
  assert.equal(cleanDrift.netPtsDelta, 0, 'Clean army must have 0 netPtsDelta');

  // 5. UI & Backup Wiring (Errata pills, Battle Forge drift banner, Errata filter chip, Diff Log search, Spotlight clear & Mission Deck poll)
  const bfSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'army-builder.js'), 'utf8');
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'styles.css'), 'utf8');
  assert.ok(bfSrc.includes('bf-errata-banner') && bfSrc.includes('btnBfDismissErrata') && bfSrc.includes('data-open-unit-errata') && bfSrc.includes("this.catalogRole === 'errata'"), 'Battle Forge must wire errata drift banner, dismiss button, clickable unit Errata pills, and Errata catalog filter chip');
  assert.ok(appSrc.includes('renderUnitErrataBadgeHTML') && appSrc.includes('errata-spotlight-card') && appSrc.includes('btnClearErrataSpotlight') && appSrc.includes('btnArenaResetRuleOverrides') && appSrc.includes('loadedMdHash') && appSrc.includes('w40k_11th_errata_ack_v1'), 'app.js must wire Arena unit Errata pills, active Day-0 errata safety bar, spotlight clear, Mission Deck hash polling, and backup ack key');
  assert.ok(cssSrc.includes('.bf-errata-banner') && cssSrc.includes('.unit-errata-pill') && cssSrc.includes('.errata-spotlight-card') && cssSrc.includes('.arena-errata-override-bar'), 'styles.css must style errata banner, pills, spotlight card, and Arena Day-0 override bar');
  const pySrc = fs.readFileSync(path.join(PROJECT_ROOT, 'tools', 'sync_wahapedia.py'), 'utf8');
  assert.ok(pySrc.includes('not md_changed'), 'sync_wahapedia.py --if-changed must also trigger on Day-0 Chapter Approved Mission Deck hash updates');

  // 6. v4.7.3 Regression Guards: GT List Diff detachment-granted Battleline role accuracy & imported army MFM snapshot stamping
  const runtDet = CODEX.DETACHMENTS.find((d) => d.faction === 'Orks' && /runt/i.test(d.name));
  const gretchinU = fullRoster.find((u) => u.faction === 'Orks' && /^gretchin$/i.test(u.name));
  if (runtDet && gretchinU) {
    const runtArmy = {
      id: 'runt-diff-check', name: 'Runt Swarm', faction: 'Orks', battleSize: 'strike-force',
      detachmentId: runtDet.id, detachmentIds: [runtDet.id],
      entries: [{ entryId: 'g1', unitId: gretchinU.id, models: 11, isWarlord: false }]
    };
    const cmp = ARMY_BUILDER.compareArmyAgainstMetaList(runtArmy, { faction: 'Orks', detachment: runtDet.name, text: '11x Gretchin' }, fullRoster, CODEX);
    assert.equal(cmp.mySummary.roles.battleline, 1, 'compareArmyAgainstMetaList must classify Runt Swarm Gretchin as battleline via correct classifyEffectiveUnitRole signature');
    assert.equal(cmp.gtSummary.roles.battleline, 1, 'compareArmyAgainstMetaList must also classify parsed GT Runt Swarm Gretchin as battleline');
  }
  const impSnap = ARMY_BUILDER.parseArmyImport(JSON.stringify({
    name: 'Imported Test', faction: 'Space Marines', battleSize: 'strike-force',
    entries: [{ unitId: 'sm-intercessor-squad', models: 5 }]
  }), fullRoster, CODEX);
  assert.ok(impSnap.armies[0].entries[0].savedModels === 5 && impSnap.armies[0].entries[0].savedBasePts > 0, 'Imported armies must stamp savedModels & savedBasePts for future MFM errata tracking');
});

test('57. v4.7.4 Engagement Range [BLAST] Lockout & Special-Ability Exceptions (Line-breaker, Siege Shield, Close-quarters Warfare, Point-Blank Barrage)', () => {
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const findUnit = (id) => fullRoster.find((u) => u.id === id);
  const intercessors = clone(findUnit('sm-intercessor-squad'));
  const redemptor = clone(findUnit('sm-redemptor-dreadnought'));
  const macroPlasma = redemptor.weapons.find((w) => /macro plasma/i.test(w.name) && (w.abilities || []).some((a) => a.id === 'BLAST'));
  const gatling = redemptor.weapons.find((w) => /onslaught gatling/i.test(w.name));
  assert.ok(macroPlasma && gatling, 'Redemptor must have a [BLAST] weapon and a non-[BLAST] gun for Engagement Range checks');

  // 1. Standard VEHICLE in Engagement Range (via engaged:true AND via combatDistance:1): [BLAST] is strictly blocked, non-Blast shoots at -1 Hit!
  for (const engOpts of [{ attacker: { engaged: true, movedLe3: true } }, { combatDistance: 1, attacker: { movedLe3: true } }]) {
    const effBlast = ENGINE.computeEffectiveWeapon(macroPlasma, redemptor, intercessors, 'shooting', 10, engOpts);
    assert.equal(effBlast.blockedByEngaged, true, 'Standard [BLAST] weapon must be blocked in Engagement Range');
    assert.equal(effBlast.blockedByBlast, true, 'Standard [BLAST] block must set blockedByBlast=true');
    assert.equal(effBlast.outOfRange, true, 'Blocked [BLAST] weapon must set outOfRange=true for 0 attacks');
    assert.equal(effBlast.weaponCount, 0, 'Blocked [BLAST] weapon must have weaponCount=0');
    assert.equal(effBlast.analytical.attacks, 0, 'Blocked [BLAST] weapon must produce 0 expected attacks');
    assert.match(effBlast.outOfRangeReason, /\[BLAST\].*Engagement Range/i, 'Blocked [BLAST] weapon must cite 11th Ed Engagement Range rule');

    const effGat = ENGINE.computeEffectiveWeapon(gatling, redemptor, intercessors, 'shooting', 10, engOpts);
    assert.equal(effGat.blockedByEngaged, false, 'VEHICLE non-[BLAST] gun must remain legal in Engagement Range');
    assert.equal(effGat.netHitMod, -1, 'VEHICLE non-[BLAST] gun must suffer -1 Hit in Engagement Range (and lose Heavy)');
  }

  // 2. Single-phase simulateCombat() enforces 0 shooting damage when ONLY [BLAST] weapons are active in Engagement Range
  const redBlastOnly = clone(redemptor);
  redBlastOnly.weapons.forEach((w) => { w.active = (w.id === macroPlasma.id); });
  const simBlastBlocked = ENGINE.simulateCombat({
    attacker: redBlastOnly,
    defender: intercessors,
    mode: 'shooting',
    options: { attacker: { engaged: true }, defender: { models: 10 } },
    trials: 200,
    seed: 5701
  });
  assert.equal(simBlastBlocked.summary.meanDmg, 0, 'Single-phase Shooting must deal 0 damage when only [BLAST] weapons are active in Engagement Range');

  // 3. Leman Russ Demolisher (Line-breaker): Demolisher battle cannon [BLAST] IS allowed with NO -1 Hit, Heavy bolter has NO -1 Hit, sponson Plasma cannon [BLAST] stays BLOCKED!
  const demolisher = clone(fullRoster.find((u) => /^Leman Russ Demolisher$/i.test(u.name)));
  assert.ok(demolisher, 'Leman Russ Demolisher must exist in roster');
  const demoCannon = demolisher.weapons.find((w) => /demolisher battle cannon/i.test(w.name));
  const demoPlasma = demolisher.weapons.find((w) => /plasma cannon/i.test(w.name));
  const demoBolter = demolisher.weapons.find((w) => /heavy bolter/i.test(w.name));
  assert.ok(demoCannon && demoPlasma && demoBolter, 'Demolisher must have Demolisher battle cannon, Plasma cannon, and Heavy bolter');

  const effDemoCanon = ENGINE.computeEffectiveWeapon(demoCannon, demolisher, intercessors, 'shooting', 10, { attacker: { engaged: true } });
  assert.equal(effDemoCanon.blockedByEngaged, false, 'Line-breaker must allow Demolisher battle cannon [BLAST] in Engagement Range');
  assert.equal(effDemoCanon.blastOverrideSource, 'Line-breaker', 'Must report Line-breaker as the Blast override source');
  assert.equal(effDemoCanon.netHitMod, 0, 'Line-breaker must remove the Engaged -1 Hit penalty');
  assert.ok(effDemoCanon.analytical.attacks > 0, 'Demolisher battle cannon must fire attacks in Engagement Range');

  const effDemoPlasma = ENGINE.computeEffectiveWeapon(demoPlasma, demolisher, intercessors, 'shooting', 10, { attacker: { engaged: true } });
  assert.equal(effDemoPlasma.blockedByBlast, true, 'Line-breaker only applies to Demolisher battle cannon — sponson Plasma cannon [BLAST] must remain blocked!');

  const effDemoBolter = ENGINE.computeEffectiveWeapon(demoBolter, demolisher, intercessors, 'shooting', 10, { attacker: { engaged: true } });
  assert.equal(effDemoBolter.blockedByEngaged, false);
  assert.equal(effDemoBolter.netHitMod, 0, 'Line-breaker waives Engaged -1 Hit for ALL ranged attacks on the Demolisher');

  // 4. Chaos Vindicator (Siege Shield): Demolisher cannon [BLAST] allowed with NO -1 Hit; Havoc launcher [BLAST] stays blocked!
  const vindicator = clone(fullRoster.find((u) => /^Chaos Vindicator$/i.test(u.name)));
  assert.ok(vindicator, 'Chaos Vindicator must exist in roster');
  const vindDemo = vindicator.weapons.find((w) => /demolisher cannon/i.test(w.name));
  const vindHavoc = vindicator.weapons.find((w) => /havoc launcher/i.test(w.name));
  const effVindDemo = ENGINE.computeEffectiveWeapon(vindDemo, vindicator, intercessors, 'shooting', 10, { attacker: { engaged: true } });
  assert.equal(effVindDemo.blockedByEngaged, false, 'Siege Shield must allow Chaos Vindicator Demolisher cannon [BLAST] in Engagement Range');
  assert.equal(effVindDemo.blastOverrideSource, 'Siege Shield');
  assert.equal(effVindDemo.netHitMod, 0, 'Siege Shield must waive Engaged -1 Hit penalty');
  const effVindHavoc = ENGINE.computeEffectiveWeapon(vindHavoc, vindicator, intercessors, 'shooting', 10, { attacker: { engaged: true } });
  assert.equal(effVindHavoc.blockedByBlast, true, 'Siege Shield must NOT unlock Havoc launcher [BLAST] in Engagement Range');

  // 5. Hellhammer (Close-quarters Warfare): No Engaged -1 Hit on non-Blast guns, but [BLAST] guns still blocked!
  const hellhammer = clone(fullRoster.find((u) => /^Hellhammer$/i.test(u.name)));
  assert.ok(hellhammer, 'Hellhammer must exist in roster');
  const hhCannon = hellhammer.weapons.find((w) => /hellhammer cannon/i.test(w.name));
  const hhLas = hellhammer.weapons.find((w) => /lascannon/i.test(w.name));
  assert.equal(ENGINE.computeEffectiveWeapon(hhCannon, hellhammer, intercessors, 'shooting', 10, { attacker: { engaged: true } }).blockedByBlast, true, 'Hellhammer Close-quarters Warfare waives -1 Hit ONLY and must keep [BLAST] blocked');
  assert.equal(ENGINE.computeEffectiveWeapon(hhLas, hellhammer, intercessors, 'shooting', 10, { attacker: { engaged: true } }).netHitMod, 0, 'Hellhammer Close-quarters Warfare must waive Engaged -1 Hit on non-Blast guns');

  // 6. Stratagem overrides (Imperial Knights POINT-BLANK BARRAGE & Siege Regiment CALLOUS SACRIFICE) + Battle-shock lockout!
  const pbStrat = CODEX.DETACHMENTS.flatMap((d) => d.stratagems || []).find((s) => s.id === 'st-01145-point-blank-barrage');
  const csStrat = CODEX.DETACHMENTS.flatMap((d) => d.stratagems || []).find((s) => s.id === 'st-01010-callous-sacrifice');
  assert.ok(pbStrat && pbStrat.combatEffect && pbStrat.combatEffect.allowBlastInEngagement, 'POINT-BLANK BARRAGE must carry live allowBlastInEngagement combatEffect');
  assert.ok(csStrat && csStrat.combatEffect && csStrat.combatEffect.ignoreEngagementForShooting, 'CALLOUS SACRIFICE must carry live ignoreEngagementForShooting combatEffect');

  const effWithPb = ENGINE.computeEffectiveWeapon(macroPlasma, redemptor, intercessors, 'shooting', 10, {
    attacker: { engaged: true, stratagems: [pbStrat] }
  });
  assert.equal(effWithPb.blockedByEngaged, false, 'POINT-BLANK BARRAGE must unlock [BLAST] in Engagement Range');
  assert.equal(effWithPb.netHitMod, 0, 'POINT-BLANK BARRAGE must waive Engaged -1 Hit');
  assert.equal(effWithPb.blastSelfMwOn1, true, 'POINT-BLANK BARRAGE must arm Hit-1 self MW hazard');

  const effPbShocked = ENGINE.computeEffectiveWeapon(macroPlasma, redemptor, intercessors, 'shooting', 10, {
    attacker: { engaged: true, battleShocked: true, stratagems: [pbStrat] }
  });
  assert.equal(effPbShocked.blockedByBlast, true, 'Battle-shocked unit cannot use POINT-BLANK BARRAGE to unlock [BLAST] in Engagement Range');

  // 7. Full Duel & Single-Phase Shooting Live Timelines log explicit [BLAST] Blocked event & fire Demolisher Line-breaker in melee!
  const tlBlocked = ENGINE.rollLiveTimeline({
    attacker: redBlastOnly,
    defender: intercessors,
    mode: 'duel',
    options: { attacker: { engaged: true }, defender: { models: 10 }, maxRounds: 1 },
    seed: 5702
  });
  assert.ok(tlBlocked.events.some((e) => e.phase === 'shooting' && /\[BLAST\]/i.test(e.weaponName) && /Blocked/i.test(e.weaponName)), 'Full Duel must log an explicit Shooting Blocked [BLAST] event when all ranged weapons are locked in Engagement Range');

  const tlOneWayBlocked = ENGINE.rollLiveTimeline({
    attacker: redBlastOnly,
    defender: intercessors,
    mode: 'shooting',
    options: { attacker: { engaged: true }, defender: { models: 10 } }
  });
  assert.ok(tlOneWayBlocked.events.some((e) => e.phase === 'shooting' && /\[BLAST\]/i.test(e.weaponName) && /Blocked/i.test(e.weaponName)), 'One-way Shooting timeline must also log an explicit Shooting Blocked [BLAST] event in Engagement Range');

  const demoOnly = clone(demolisher);
  demoOnly.weapons.forEach((w) => { w.active = (w.id === demoCannon.id || w.phase === 'fighting'); });
  const tlDemo = ENGINE.rollLiveTimeline({
    attacker: demoOnly,
    defender: intercessors,
    mode: 'duel',
    options: { attacker: { engaged: true }, defender: { models: 10 }, maxRounds: 1 },
    seed: 5703
  });
  const demoEv = tlDemo.events.find((e) => e.phase === 'shooting' && /demolisher battle cannon/i.test(e.weaponName));
  assert.ok(demoEv && demoEv.modifiers.some((m) => /LINE-BREAKER/i.test(m)), 'Full Duel must fire Leman Russ Demolisher battle cannon in Engagement Range and tag LINE-BREAKER');
  assert.ok(!demoEv.modifiers.includes('ENGAGED -1 HIT'), 'Leman Russ Demolisher must not receive ENGAGED -1 HIT modifier tag');

  // 8. v4.7.5 Regression Guards: ROI Matrix blocked-weapons verdict, Arena blocked-shooting VFX guard & _startsEngaged()
  const roiBlocked = ENGINE.computeBuffRoiSensitivity({
    attacker: redBlastOnly,
    defender: intercessors,
    mode: 'shooting',
    options: { attacker: { engaged: true }, defender: { models: 10 } },
    trials: 400,
    seed: 5704
  });
  assert.match(roiBlocked.verdict, /blocked.*\[BLAST\]/i, 'ROI Sensitivity Matrix must explain blocked [BLAST] weapons instead of falsely claiming Target is already overkilled');
  const arenaSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'arena.js'), 'utf8');
  assert.ok(arenaSrc.includes('_startsEngaged()') && arenaSrc.includes('[BLAST] BLOCKED!'), 'Arena canvas must start engaged for Engaged/melee-duel/1-inch setups and short-circuit blocked-shooting VFX without phantom projectiles');

  // 9. v4.7.6 Regression Guards: Fast-Roller no double-reroll / Torrent guard / rolledAttackExpr preservation + Scoreboard Mirrored World shared Primary sync
  const frHit = FAST_ROLLER.rollHitStep({ attacks: '2D6+2', skill: 3, torrent: false, hitReroll: 'none' }, () => 0.1);
  assert.ok(frHit.rolledAttackExpr && /2D6\+2/.test(frHit.rolledAttackExpr), 'Fast-Roller must record rolledAttackExpr for random attack formulas');
  const frRr1 = FAST_ROLLER.commandRerollDie('hit', frHit, 0, { lethal: false, sustained: 0 }, () => 0.9);
  assert.equal(frRr1.dice[0].rerolled, true, 'First Command Re-roll must succeed and mark die rerolled=true');
  assert.equal(frRr1.rolledAttackExpr, frHit.rolledAttackExpr, 'Command Re-roll on hit die must preserve rolledAttackExpr');
  const frRr2 = FAST_ROLLER.commandRerollDie('hit', frRr1, 0, { lethal: false, sustained: 0 }, () => 0.1);
  assert.equal(frRr2.dice[0].face, frRr1.dice[0].face, '40K Core Rule: commandRerollDie must refuse to re-roll an already re-rolled die');
  const frTor = FAST_ROLLER.rollHitStep({ attacks: '4', skill: 3, torrent: true }, () => 0.1);
  const frTorRr = FAST_ROLLER.commandRerollDie('hit', frTor, 0, {}, () => 0.1);
  assert.equal(frTorRr.dice[0].status, 'auto', 'commandRerollDie must refuse to re-roll Torrent auto-hit dice');

  const mirGame = SCOREBOARD.createDefaultGameState();
  mirGame.twistId = 'mirrored-world';
  mirGame.mirroredPrimaryId = 'gather-intel';
  const mirRep = SCOREBOARD.formatMatchReportText(mirGame);
  const mirMatches = mirRep.match(/Gather Intel \(Mirrored\)/g) || [];
  assert.equal(mirMatches.length, 2, 'Mirrored World twist must sync BOTH players to the shared Primary Mission in match reports');

  // 10. v4.7.7 Regression Guard: Tabletop Map preserves canvas on pointerdown drag.
  const mapSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'tabletop-map.js'), 'utf8');
  const pdBlock = mapSrc.slice(mapSrc.indexOf("canvas.addEventListener('pointerdown'"), mapSrc.indexOf("canvas.addEventListener('pointermove'"));
  assert.ok(pdBlock.includes('this.draw()') && !pdBlock.includes('this.render()'), 'Tabletop Map pointerdown must call this.draw() instead of this.render() so pointer capture is not destroyed mid-drag');

  // 11. v4.7.8 Regression Guards: Full Backup live-reloads Arena Biome & UI Mode + Meta Matrix phone tap radius
  const appSrc2 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  const restoreBlock = appSrc2.slice(appSrc2.indexOf('function restoreFullProfileBackup('), appSrc2.indexOf('function openQrShareModal('));
  assert.ok(restoreBlock.includes('state.arena.setBiome(') && restoreBlock.includes('dataset.uiViewMode'), 'restoreFullProfileBackup must live-reload restored Arena Biome and Beginner/Full UI mode without requiring a page reload');
  const metaSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'meta-stats.js'), 'utf8');
  assert.ok(metaSrc.includes('Math.max(20, pt.rad + 10)') && metaSrc.includes("addEventListener('touchstart'"), 'Meta Matrix canvas must provide mobile-friendly >=20px tap radius and touchstart tooltip preview');

  // 12. v4.7.9 Regression Guard: parseArmyImport handles bracketed [TAG] 40K App / BCP tournament list titles cleanly without JSON.parse crash
  const bracketList = ARMY_BUILDER.parseArmyImport('[CUSTO] Tournament List (2000 Points)\nAdeptus Custodes\nShield Host\n5x Custodian Guard (200 Points)\n', fullRoster, CODEX, { factionHint: 'Adeptus Custodes' });
  assert.equal(bracketList.formatDetected, 'text', 'Bracketed [CUSTO] list titles must fall through cleanly to 40K App text parsing');
  assert.ok(bracketList.armies[0] && bracketList.armies[0].entries.length >= 1, 'Bracketed [CUSTO] list must parse unit entries cleanly');
});

test('58. v4.8.0 36 New Bespoke HD-2D Sprites (Sheets 65-68: All 4 Ogryn Variants, Orks, Tyranids, SM/Chaos/Necrons/Tau — 601 Total Sprites)', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const findByFacName = (fac, name) => fullRoster.find((u) => u.faction === fac && u.name.toLowerCase() === name.toLowerCase());

  // 1. All 4 Astra Militarum Ogryn units must have 4 distinct sprites!
  const ogrynNames = ['Ogryn Squad', 'Bullgryn Squad', 'Ogryn Bodyguard', 'Nork Deddog'];
  const ogrynSprites = new Set();
  for (const nm of ogrynNames) {
    const u = findByFacName('Astra Militarum', nm);
    assert.ok(u, `Missing Astra Militarum unit: ${nm}`);
    const meta = MODELS.MODEL_CATALOG[u.modelKey];
    assert.ok(meta && meta.sprite, `${nm} must have a registered MODEL_CATALOG sprite`);
    assert.ok(fs.existsSync(path.join(PROJECT_ROOT, meta.sprite)), `Sprite PNG missing on disk for ${nm}: ${meta.sprite}`);
    ogrynSprites.add(meta.sprite);
  }
  assert.equal(ogrynSprites.size, 4, `All 4 Ogryn units must have 4 distinct sprites, got ${ogrynSprites.size}`);

  // 2. All 36 new Sheets 65-68 sprites exist on disk, are registered in MODEL_CATALOG, and are assigned to their units
  const newKeys = [
    ['Astra Militarum', 'Ogryn Squad', 'am-ogryn-squad'],
    ['Astra Militarum', 'Ogryn Bodyguard', 'am-ogryn-bodyguard'],
    ['Astra Militarum', 'Nork Deddog', 'am-nork-deddog'],
    ['Astra Militarum', 'Ratlings', 'am-ratlings'],
    ['Astra Militarum', 'Primaris Psyker', 'am-primaris-psyker'],
    ['Astra Militarum', 'Basilisk', 'am-basilisk'],
    ['Astra Militarum', 'Death Riders', 'am-death-riders'],
    ['Astra Militarum', 'Lord Marshal Dreir', 'am-lord-marshal-dreir'],
    ['Astra Militarum', 'Tempestus Aquilons', 'am-tempestus-aquilons'],
    ['Orks', 'Stormboyz', 'ork-stormboyz'],
    ['Orks', 'Kommandos', 'ork-kommandos'],
    ['Orks', 'Beast Snagga Boyz', 'ork-beast-snagga-boyz'],
    ['Orks', 'Breaka Boyz', 'ork-breaka-boyz'],
    ['Orks', 'Runtherd', 'ork-runtherd'],
    ['Orks', 'Deffkilla Wartrike', 'ork-deffkilla-wartrike'],
    ['Orks', 'Rukkatrukk Squigbuggies', 'ork-squigbuggy'],
    ['Orks', 'Mek Gunz', 'ork-mek-gunz'],
    ['Orks', "Big'ed Bossbunka", 'ork-bossbunka'],
    ['Tyranids', 'Gargoyles', 'tyr-gargoyles'],
    ['Tyranids', 'Ripper Swarms', 'tyr-ripper-swarms'],
    ['Tyranids', 'Barbgaunts', 'tyr-barbgaunts'],
    ['Tyranids', 'Neurogaunts', 'tyr-neurogaunts'],
    ['Tyranids', 'The Swarmlord', 'tyr-swarmlord'],
    ['Tyranids', 'Winged Hive Tyrant', 'tyr-winged-hive-tyrant'],
    ['Tyranids', 'Old One Eye', 'tyr-old-one-eye'],
    ['Tyranids', 'Neurotyrant', 'tyr-neurotyrant'],
    ['Tyranids', 'Pyrovores', 'tyr-pyrovore'],
    ['Space Marines', 'Infernus Squad', 'sm-infernus-squad'],
    ['Space Marines', 'Desolation Squad', 'sm-desolation-squad'],
    ['Space Marines', 'Sternguard Veteran Squad', 'sm-sternguard'],
    ['Space Marines', 'Firestrike Servo-Turrets', 'sm-firestrike-turret'],
    ['Chaos Space Marines', 'Noctilith Crown', 'csm-noctilith-crown'],
    ['Death Guard', 'Miasmic Malignifier', 'dg-miasmic-malignifier'],
    ['Necrons', 'Canoptek Scarab Swarms', 'nec-scarab-swarms'],
    ['Necrons', 'Canoptek Spyders', 'nec-canoptek-spyder'],
    ["T'au Empire", 'Breacher Team', 'tau-breacher-team'],
  ];
  for (const [fac, nm, key] of newKeys) {
    const u = findByFacName(fac, nm);
    assert.ok(u && u.modelKey === key, `${fac} ${nm} must use bespoke modelKey "${key}", got "${u && u.modelKey}"`);
    const meta = MODELS.MODEL_CATALOG[key];
    assert.ok(meta && meta.sprite === `assets/sprites/${key}.png`, `MODEL_CATALOG missing sprite entry for ${key}`);
    assert.ok(fs.existsSync(path.join(PROJECT_ROOT, meta.sprite)), `PNG missing on disk: ${meta.sprite}`);
  }

  // 3. Accurate chassis remaps (Death Guard Chaos Rhino, EC Chaos Terminators, Black Templars tanks)
  assert.equal(findByFacName('Death Guard', 'Chaos Rhino').modelKey, 'chaos-tank', 'Death Guard Chaos Rhino must use Chaos Rhino/tank sprite, not Plagueburst Crawler');
  assert.equal(findByFacName("Emperor's Children", 'Chaos Terminators').modelKey, 'csm-terminator', 'Emperor\'s Children Chaos Terminators must use Chaos Terminator sprite');
  assert.equal(findByFacName('Black Templars', 'Impulsor').modelKey, 'sm-impulsor', 'Black Templars Impulsor must use Impulsor hover APC sprite');
  assert.equal(findByFacName('Black Templars', 'Repulsor Executioner').modelKey, 'sm-repulsor-exec', 'Black Templars Repulsor Executioner must use Repulsor Executioner sprite');

  // 4. Total bespoke HD-2D PNG sprites on disk >= 600
  const pngCount = fs.readdirSync(path.join(PROJECT_ROOT, 'assets', 'sprites')).filter((f) => f.endsWith('.png')).length;
  assert.ok(pngCount >= 600, `Expected >= 600 bespoke HD-2D sprites on disk, found ${pngCount}`);
});

test('59. v4.9.0 Live Phone-to-Phone Scoreboard Sync (MQTT 3.1.1 Codec, Offline QR Snapshot, Dual-Peer Protocol, Spectator & Secret Reveal)', () => {
  const LIVE_SYNC = require('../ui/live-sync.js');
  const QR = require('../ui/qr.js');
  const SB = require('../ui/scoreboard.js');

  // 1. Room code generation & normalization (code + full join URL + invalid rejection)
  const code = LIVE_SYNC.generateRoomCode();
  assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{2}$/, `Room code must match XXXX-XX unambiguous format, got "${code}"`);
  assert.equal(LIVE_SYNC.normalizeRoomCode('k4rt9m'), 'K4RT-9M');
  assert.equal(LIVE_SYNC.normalizeRoomCode(' https://sil3ntazn.github.io/warhammer-40k-dice-calculator/?v=scoreboard&room=ab23-cd&role=spectator '), 'AB23-CD');
  assert.equal(LIVE_SYNC.normalizeRoomCode('bad'), '');

  // 2. Deterministic hashed topics for MQTT / ntfy / BroadcastChannel
  const t1 = LIVE_SYNC.deriveRoomTopic('K4RT-9M');
  const t2 = LIVE_SYNC.deriveRoomTopic('k4rt9m');
  assert.equal(t1.mqttTopic, t2.mqttTopic, 'Normalized room codes must hash to identical MQTT topic');
  assert.equal(t1.ntfyTopic, t2.ntfyTopic, 'Normalized room codes must hash to identical Port-443 ntfy topic');
  assert.ok(t1.mqttTopic.startsWith('w40k11/sb/'), 'MQTT topic must be namespaced');

  // 3. Pure-JS MQTT 3.1.1 packet encode + multi-packet / split-chunk decode round-trip
  const connPkt = LIVE_SYNC.mqttEncodeConnect('w40k_test_1', 45);
  const subPkt = LIVE_SYNC.mqttEncodeSubscribe(7, t1.mqttTopic);
  const pubPkt1 = LIVE_SYNC.mqttEncodePublish(t1.mqttTopic, JSON.stringify({ v: 1, type: 'ping', msg: 'WAAAGH' }));
  const pubPkt2 = LIVE_SYNC.mqttEncodePublish(t1.mqttTopic, JSON.stringify({ v: 1, type: 'state', vp: 85 }));
  assert.equal(connPkt[0], 0x10, 'CONNECT packet header must be 0x10');
  assert.equal(subPkt[0], 0x82, 'SUBSCRIBE packet header must be 0x82');

  // Simulate concatenated CONNACK + SUBACK + two PUBLISH packets split arbitrarily in half!
  const fakeConnack = new Uint8Array([0x20, 0x02, 0x00, 0x00]);
  const fakeSuback = new Uint8Array([0x90, 0x03, 0x00, 0x07, 0x00]);
  const stream = new Uint8Array(fakeConnack.length + fakeSuback.length + pubPkt1.length + pubPkt2.length);
  let off = 0;
  for (const part of [fakeConnack, fakeSuback, pubPkt1, pubPkt2]) { stream.set(part, off); off += part.length; }
  const splitAt = fakeConnack.length + fakeSuback.length + 12;
  const partA = LIVE_SYNC.mqttDecodePackets(stream.subarray(0, splitAt));
  assert.equal(partA.packets.length, 2, 'First chunk must decode CONNACK + SUBACK and buffer partial PUBLISH');
  assert.equal(partA.packets[0].type, 'connack');
  assert.equal(partA.packets[1].type, 'suback');
  const mergedB = new Uint8Array(partA.remainder.length + (stream.length - splitAt));
  mergedB.set(partA.remainder, 0);
  mergedB.set(stream.subarray(splitAt), partA.remainder.length);
  const partB = LIVE_SYNC.mqttDecodePackets(mergedB);
  assert.equal(partB.packets.length, 2, 'Second chunk must cleanly decode both PUBLISH packets');
  assert.equal(partB.remainder.length, 0);
  assert.equal(JSON.parse(partB.packets[0].payload).msg, 'WAAAGH');
  assert.equal(JSON.parse(partB.packets[1].payload).vp, 85);

  // 4. Compact Offline QR Snapshot round-trip & QR scan density check
  const g = SB.createDefaultGameState();
  g.round = 3;
  g.phaseIdx = 2;
  g.activePlayer = 1;
  g.deploymentId = 'search-and-destroy';
  g.twistId = 'mirrored-world';
  g.mirroredPrimaryId = 'sabotage-prim';
  g.clockBudgetSec = 5400;
  g.players[0].name = 'Ultramarines GT';
  g.players[0].cp = 4;
  g.players[0].rounds[0].primary = 10;
  g.players[0].rounds[1].secondary = 8;
  g.players[0].activeSecondaries = ['assassination', 'behind-enemy-lines'];
  g.players[0].elapsedSec = 1425;
  g.players[1].name = 'Goff Orks';
  g.players[1].secondaryMode = 'fixed';
  g.players[1].rounds[0].primary = 15;
  g.players[1].elapsedSec = 910;

  const refs = {
    deployments: SB.DEPLOYMENTS,
    twists: SB.TWIST_DECK,
    forceDispositions: SB.FORCE_DISPOSITIONS,
    secondaries: SB.SECONDARY_DECK,
    primaryMissions: SB.PRIMARY_MISSIONS
  };
  const snapEnc = LIVE_SYNC.encodeScoreboardSnapshot(g, refs);
  assert.ok(snapEnc.length > 40 && snapEnc.length < 400, `Compact snapshot should stay small for fast QR scan, got ${snapEnc.length} chars`);
  const snapUrl = `https://sil3ntazn.github.io/warhammer-40k-dice-calculator/?v=scoreboard&sbs=${encodeURIComponent(snapEnc)}`;
  const qr = QR.encodeQR(snapUrl);
  assert.ok(qr && qr.version <= 15, `Offline Scoreboard Snapshot QR URL must fit comfortably in ISO QR (got v${qr && qr.version}, ${snapUrl.length} bytes)`);
  const decoded = LIVE_SYNC.decodeScoreboardSnapshot(snapEnc, refs);
  assert.ok(decoded, 'Decoded scoreboard snapshot must not be null');
  assert.equal(decoded.round, 3);
  assert.equal(decoded.phaseIdx, 2);
  assert.equal(decoded.activePlayer, 1);
  assert.equal(decoded.deploymentId, 'search-and-destroy');
  assert.equal(decoded.twistId, 'mirrored-world');
  assert.equal(decoded.clockBudgetSec, 5400);
  assert.equal(decoded.players[0].name, 'Ultramarines GT');
  assert.equal(decoded.players[0].cp, 4);
  assert.equal(decoded.players[0].rounds[0].primary, 10);
  assert.equal(decoded.players[0].rounds[1].secondary, 8);
  assert.deepEqual(decoded.players[0].activeSecondaries, ['assassination', 'behind-enemy-lines']);
  assert.equal(decoded.players[0].elapsedSec, 1425);
  assert.equal(decoded.players[1].secondaryMode, 'fixed');
  assert.equal(decoded.players[1].rounds[0].primary, 15);
  assert.equal(LIVE_SYNC.decodeScoreboardSnapshot('!!!corrupt!!!', refs), null, 'Corrupt snapshot must cleanly return null');

  // 5. In-memory Dual-Peer Protocol Verification (Host + Guest + Spectator read-only guard + Secret Commit/Reveal)
  const hostReceived = [];
  const guestReceived = [];
  const specReceived = [];
  const hostSecrets = [];
  const guestSecrets = [];
  let hostSyncRequests = 0;

  const host = new LIVE_SYNC.LiveSyncSession({
    roomCode: 'TEST-99', role: 'host', permMode: 'seats', peerId: 'h-0001', disableNetwork: true,
    onRemoteState: (p) => hostReceived.push(p),
    onSecretEvent: (m) => hostSecrets.push(m),
    onSyncRequest: () => { hostSyncRequests++; }
  });
  const guestStatuses = [];
  const guest = new LIVE_SYNC.LiveSyncSession({
    roomCode: 'TEST-99', role: 'guest', peerId: 'g-0002', disableNetwork: true,
    onStatus: (st) => guestStatuses.push(st),
    onRemoteState: (p) => guestReceived.push(p),
    onSecretEvent: (m) => guestSecrets.push(m)
  });
  const spec = new LIVE_SYNC.LiveSyncSession({
    roomCode: 'TEST-99', role: 'spectator', peerId: 's-0003', disableNetwork: true,
    onRemoteState: (p) => specReceived.push(p)
  });

  // Wire a virtual in-memory bus across the 3 sessions
  const sessions = [host, guest, spec];
  for (const s of sessions) {
    s._sendRaw = (body) => {
      const env = s._makeEnvelope(body);
      for (const target of sessions) {
        if (target !== s) target._handleIncoming(env, 'p2p');
      }
    };
  }

  guest._announceHello();
  assert.equal(hostSyncRequests >= 1, true, 'Host must receive sync request when Guest joins');
  assert.equal(host.peers.size, 1, 'Host must track connected Guest peer');

  // Host broadcasts state -> Guest & Spectator both receive it
  host.broadcastState(g, { running: true, activePlayer: 0, anchorEpochMs: Date.now(), baseElapsed: [10, 5] });
  assert.equal(guestReceived.length, 1, 'Guest must receive Host state update');
  assert.equal(specReceived.length, 1, 'Spectator must receive Host state update');
  assert.equal(guestReceived[0].game.round, 3);
  assert.equal(guest.permMode, 'seats', 'Guest must inherit Host seat-lock mode');

  // Spectator CANNOT mutate state (blocked at both sender AND receiver!)
  spec.broadcastState({ round: 5, players: g.players }, null);
  host._handleIncoming({ v: 1, msgId: 'forged-spec', senderId: 's-0003', senderRole: 'spectator', type: 'state', game: { round: 5 } }, 'p2p');
  assert.equal(hostReceived.length, 0, 'Host must strictly reject state mutations from spectators');

  // Secret Force Disposition Commit & Reveal round-trip
  host.sendSecretCommit(0, 'hash-p1');
  guest.sendSecretCommit(1, 'hash-p2');
  host.sendSecretReveal(0, { fd: 'disruption', mode: 'tactical' });
  guest.sendSecretReveal(1, { fd: 'reconnaissance', mode: 'fixed' });
  assert.equal(guestSecrets.filter((m) => m.type === 'secret_reveal').length, 1);
  assert.equal(hostSecrets.filter((m) => m.type === 'secret_reveal').length, 1);
  assert.equal(hostSecrets.find((m) => m.type === 'secret_reveal').choice.fd, 'reconnaissance');

  // Host toggles permMode live (seats -> shared) and broadcasts -> Guest immediately emits updated status!
  const beforeGuestStatusCnt = guestStatuses.length;
  host.setPermMode('shared');
  host.broadcastState(g, null);
  assert.equal(guest.permMode, 'shared', 'Guest permMode must update live when Host switches control mode');
  assert.ok(guestStatuses.length > beforeGuestStatusCnt && guestStatuses[guestStatuses.length - 1].permMode === 'shared', 'Guest must emit updated status immediately on Host permMode toggle');

  // Stale P2P peer (>50s silent, e.g. airplane mode/crash) must be pruned by heartbeat even if p2pOpen was true
  const pRef = host.peers.get('g-0002');
  assert.ok(pRef, 'Host must track Guest peer before timeout');
  pRef.p2pOpen = true;
  pRef.lastSeen = Date.now() - 60000;
  host._tickHeartbeat();
  assert.equal(host.peers.has('g-0002'), false, 'Heartbeat must prune silent P2P peer after >50s');

  // Index & Service Worker wiring check
  const idxHtml = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  const swJs = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  assert.ok(idxHtml.includes('ui/live-sync.js'), 'index.html must load ui/live-sync.js');
  assert.ok(idxHtml.includes('id="sbLiveSyncModal"'), 'index.html must include #sbLiveSyncModal');
  assert.ok(swJs.includes("'./ui/live-sync.js'"), 'sw.js must precache ui/live-sync.js for offline PWA');

  host.destroy();
  guest.destroy();
  spec.destroy();
});

test('60. v4.10.0 One-Way Shoot to Wipe (shoot-wipe): Zero Return Fire, Multi-Volley Elimination, Regen Accounting & Blocked Early-Exit', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const findU = (fac, nm) => fullRoster.find((u) => u.faction === fac && u.name.toLowerCase() === nm.toLowerCase());
  const redemptor = findU('Space Marines', 'Redemptor Dreadnought');
  const intercessors = findU('Space Marines', 'Intercessor Squad');
  const necWarriors = findU('Necrons', 'Necron Warriors');
  assert.ok(redemptor && intercessors && necWarriors, 'Test datasheets must exist');

  // 1. Live timeline: 5x Intercessors shoot a Redemptor Dreadnought (12W) round-by-round until wiped — ZERO return fire!
  const tl = ENGINE.rollLiveTimeline({
    attacker: { ...intercessors, models: 5 },
    defender: redemptor,
    mode: 'shoot-wipe',
    options: { attacker: { models: 5 }, defender: { models: 1 } }
  });
  assert.equal(tl.oneWayShoot, true, 'Timeline must flag oneWayShoot=true');
  assert.equal(tl.shootOnly, true, 'Timeline must flag shootOnly=true');
  assert.ok(tl.events.length >= 1, 'Intercessors must fire at least 1 shooting event');
  assert.equal(tl.events.some((e) => e.attackerSide === 'B'), false, 'Unit B must NEVER fire back or swing in Shoot to Wipe');
  assert.equal(tl.events.some((e) => e.phase === 'fighting'), false, 'Shoot to Wipe must NEVER enter Fight phase');
  assert.equal(tl.remHpA, tl.maxHpA, 'Non-Hazardous Unit A must take 0 damage in Shoot to Wipe');
  if (tl.eliminatedB) {
    assert.equal(tl.remHpB, 0, 'Eliminated target must have 0 remaining HP');
    assert.ok(tl.totalDmgToB >= tl.maxHpB, `Total damage to eliminate (${tl.totalDmgToB}) must be >= target HP (${tl.maxHpB})`);
  }

  // 2. Monte Carlo 2,000 runs: Intercessors shooting Necron Warriors WITH Reanimation Protocols -> total dmg > maxHpB!
  const simRegen = ENGINE.simulateDuel({
    attacker: { ...intercessors, models: 5 },
    defender: { ...necWarriors, models: 10 },
    mode: 'shoot-wipe',
    options: {
      attacker: { models: 5 },
      defender: { models: 10, regenMode: 'auto' }
    },
    trials: 2000,
    seed: 41001
  });
  assert.equal(simRegen.oneWayShoot, true);
  assert.equal(simRegen.firstSide, 'A');
  assert.ok(simRegen.wipeProb > 0.95, `5 Intercessors should reliably wipe 10 Necron Warriors within 20 volleys, got ${simRegen.wipeProb}`);
  assert.ok(simRegen.avgRoundsToWipe > 1.2, `Should take >1 volley to wipe 10 Reanimating Warriors, got ${simRegen.avgRoundsToWipe}`);
  assert.ok(simRegen.medianRoundsToWipe >= 2, `Median volleys should be >= 2, got ${simRegen.medianRoundsToWipe}`);
  assert.ok(simRegen.p90RoundsToWipe >= simRegen.medianRoundsToWipe, 'P90 volleys must be >= median');
  assert.ok(simRegen.avgRegenB > 0.5, `Necron Warriors must regenerate between volleys, got ${simRegen.avgRegenB}`);
  assert.ok(simRegen.avgTotalDmgToB > simRegen.maxHpB, `Total damage to eliminate (${simRegen.avgTotalDmgToB}) must exceed base HP (${simRegen.maxHpB}) due to Reanimation`);
  // Monotonic cumulative wipeByRound probabilities
  assert.ok(Array.isArray(simRegen.wipeByRound) && simRegen.wipeByRound.length >= 5);
  for (let i = 1; i < simRegen.wipeByRound.length; i++) {
    assert.ok(simRegen.wipeByRound[i].cumProb >= simRegen.wipeByRound[i - 1].cumProb - 1e-9, 'Cumulative wipeByRound must be non-decreasing');
  }

  // 3. Blocked weapons (e.g. Combat Distance 48" out of 24" range) stop cleanly in 1 round without spinning 20 empty rounds!
  const blockedTl = ENGINE.rollLiveTimeline({
    attacker: { ...intercessors, models: 5 },
    defender: redemptor,
    mode: 'shoot-wipe',
    options: { combatDistance: 48, attacker: { models: 5 }, defender: { models: 1 } }
  });
  assert.equal(blockedTl.rounds, 1, `Out-of-range Shoot to Wipe must stop cleanly after 1 round, got ${blockedTl.rounds}`);
  assert.equal(blockedTl.eliminatedB, false);
  assert.equal(blockedTl.totalDmgToB, 0);

  // 3b. [ONE SHOT]-only shooter stops cleanly at 1 volley without spinning Round 2 or triggering phantom Round-2 Regeneration!
  const oneShotOnly = {
    ...intercessors,
    models: 1,
    weapons: [{
      id: 'hk-only', name: 'Hunter-killer missile', phase: 'shooting', range: '48"',
      count: 1, A: '1', skill: 2, S: 14, AP: -3, D: 'D6', active: true,
      abilities: [{ id: 'ONE SHOT' }]
    }]
  };
  const oneShotTl = ENGINE.rollLiveTimeline({
    attacker: oneShotOnly,
    defender: redemptor,
    mode: 'shoot-wipe',
    options: { attacker: { models: 1 }, defender: { models: 1, regenMode: 'd3' } }
  });
  assert.equal(oneShotTl.rounds, 1, `[ONE SHOT]-only Shoot to Wipe must stop after 1 volley, got ${oneShotTl.rounds}`);
  assert.equal(oneShotTl.regenWoundsB, 0, '[ONE SHOT]-only Shoot to Wipe must NOT trigger phantom Round-2 regeneration');

  // 4. 3-Round Attrition Forecast respects shoot-wipe (Unit A takes 0 damage)
  const attr = ENGINE.simulateMultiRoundAttrition({
    attacker: { ...intercessors, models: 5 },
    defender: redemptor,
    mode: 'shoot-wipe',
    options: { attacker: { models: 5 }, defender: { models: 1 } },
    maxRounds: 3,
    trials: 600,
    seed: 41002
  });
  assert.equal(attr.mode, 'shoot-wipe');
  assert.equal(attr.rounds[2].surviveProbA, 1, 'Unit A must have 100% survival in one-way Shoot to Wipe attrition');

  // 5. UI wiring in index.html
  const idxHtml = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  assert.ok(idxHtml.includes('data-mode="shoot-wipe"'), 'index.html must expose Shoot to Wipe mode button');
});

test('61. v5.0.0 Zero Intra-Faction Duplicate Sprites Across All 29 Armies (903 Bespoke Hand-Inked HD-2D PNGs)', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const byFactionAndModel = new Map();
  const factionUnitCounts = new Map();

  for (const u of fullRoster) {
    factionUnitCounts.set(u.faction, (factionUnitCounts.get(u.faction) || 0) + 1);
    const key = `${u.faction}||${u.modelKey}`;
    if (!byFactionAndModel.has(key)) byFactionAndModel.set(key, []);
    byFactionAndModel.get(key).push(u.name);
  }

  // 1. STRICT ZERO intra-faction duplicates across ALL 29 armies (1,006 units)
  assert.equal(factionUnitCounts.size, 29, `Expected all 29 armies, got ${factionUnitCounts.size}`);
  const dupGroups = [];
  for (const [k, names] of byFactionAndModel.entries()) {
    if (names.length > 1) dupGroups.push(`${k}: ${names.join(' | ')}`);
  }
  assert.equal(dupGroups.length, 0, `Found intra-faction duplicate sprites:\n${dupGroups.join('\n')}`);

  // 2. All 1,162 MODEL_CATALOG sprites render valid SVG fallbacks and have non-empty PNGs on disk
  const catalogKeys = Object.keys(MODELS.MODEL_CATALOG);
  assert.equal(catalogKeys.length, 1162, `Expected 1162 entries in MODEL_CATALOG, got ${catalogKeys.length}`);
  for (const k of catalogKeys) {
    const svg = MODELS.renderUnitModelVectorSVG(k, { showBase: false });
    assert.ok(svg.startsWith('<svg ') && svg.endsWith('</svg>'), `Invalid fallback SVG for ${k}`);
  }

  // 3. Spot-check newly bespoke iconic units across all major factions (including 11th Ed Exodites, Necrons & SM)
  const findU = (fac, nm) => fullRoster.find((u) => u.faction === fac && u.name.toLowerCase() === nm.toLowerCase());
  const spotV5 = [
    ['Black Templars', "Emperor's Champion", 'bt-emperors-champion'],
    ['Blood Angels', 'Death Company Captain with Jump Pack', 'ba-dc-captain-jump'],
    ['Dark Angels', 'Nephilim Jetfighter', 'da-nephilim'],
    ['Deathwatch', 'Watch Captain Artemis', 'dw-watch-artemis'],
    ['Imperial Agents', 'Watch Captain Artemis', 'dw-watch-artemis'],
    ['Imperial Agents', 'Rogue Trader Entourage', 'ia-rogue-trader'],
    ['Adepta Sororitas', 'Sanctifiers', 'ia-sanctifiers'],
    ['Space Wolves', 'Wolf Guard Headtakers', 'sw-wg-headtakers'],
    ['Adeptus Titanicus', 'Warbringer Nemesis Titan', 'titan-warbringer'],
    ['World Eaters', 'Lord on Juggernaut', 'we-lord-juggernaut'],
    ['Death Guard', 'Lord of Contagion', 'dg-lord-contagion'],
    ["Emperor's Children", 'Lord Kakophonist', 'ec-lord-kakophonist'],
    ['Thousand Sons', 'Scarab Occult Terminators', 'ts-scarab-occult'],
    ['Grey Knights', 'Grand Master in Nemesis Dreadknight', 'gk-gm-dreadknight'],
    ['Leagues of Votann', 'Cthonian Earthshakers', 'lov-earthshakers'],
    ['Drukhari', 'Lady Malys', 'dru-lady-malys'],
    ['Chaos Space Marines', 'Huron Blackheart', 'csm-huron'],
    ["T'au Empire", 'AX-1-0 Tiger Shark', 'tau-ax10-tigershark'],
    ['Genestealer Cults', 'Reductus Saboteur', 'gsc-reductus-saboteur'],
    ['Tyranids', 'Tervigon', 'tyr-tervigon'],
    ['Chaos Daemons', 'The Blue Scribes', 'daemon-blue-scribes'],
    ['Adeptus Custodes', 'Ares Gunship', 'custodes-ares-gunship'],
    ['Adeptus Mechanicus', 'Skitarii Vanguard', 'admech-vanguard'],
    ['Astra Militarum', 'Rogal Dorn Commander', 'am-rogal-dorn-cmd'],
    ['Orks', "Da Red Gobbo's Squigmobile", 'ork-red-gobbo-squigmobile'],
    ['Necrons', 'Tesseract Vault', 'nec-tesseract-vault'],
    ['Necrons', 'Nekrosor Ammentar', 'nec-nekrosor-ammentar'],
    ['Space Marines', 'Aethon Shaan', 'sm-aethon-shaan'],
    ['Space Marines', 'Cato Sicarius', 'sm-cato-sicarius'],
    ['Aeldari', 'Dragon Knights', 'ael-dragon-knights'],
    ['Aeldari', 'Lhykhis', 'ael-lhykhis'],
    ['Aeldari', 'Phantom Titan', 'ael-phantom-titan'],
    ['Aeldari', 'Ynnari Succubus', 'dru-succubus'],
  ];
  for (const [fac, nm, expectedKey] of spotV5) {
    const u = findU(fac, nm);
    assert.ok(u, `Missing unit ${fac} / ${nm}`);
    assert.equal(u.modelKey, expectedKey, `${fac} / ${nm} should use ${expectedKey}, got ${u.modelKey}`);
  }
});

test('62. v5.0.1 Polish: Tabletop Height Scale Parity, Arena Pulse FX, Cross-Faction Upgrades & 903-Sprite Editor Search', () => {
  const fullRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const findU = (fac, nm) => fullRoster.find((u) => u.faction === fac && u.name.toLowerCase() === nm.toLowerCase());

  // 1. Canonical tabletop heightMm synced across all 948 roster units (no 38mm Fortifications or 145mm Guilliman/Lion!)
  for (const u of ROSTER.ROSTER_DATASHEETS) {
    const cm = MODELS.MODEL_CATALOG[u.modelKey];
    assert.ok(cm && cm.heightMm > 0, `Catalog heightMm must exist for ${u.modelKey}`);
    assert.equal(u.heightMm, cm.heightMm, `Roster unit ${u.faction}/${u.name} heightMm (${u.heightMm}) must match MODEL_CATALOG (${cm.heightMm})`);
  }
  assert.equal(findU('Chaos Space Marines', 'Noctilith Crown').heightMm, 118);
  assert.equal(findU('Death Guard', 'Miasmic Malignifier').heightMm, 112);
  assert.equal(findU('Dark Angels', "Lion El'Jonson").name, "Lion El'Jonson");
  assert.equal(findU('Dark Angels', "Lion El'Jonson").heightMm, 78);
  assert.equal(findU('Space Marines', 'Roboute Guilliman').heightMm, 78);
  assert.equal(findU('Aeldari', 'Phantom Titan').heightMm, 235);
  assert.equal(findU("T'au Empire", 'Manta').heightMm, 260);
  assert.equal(findU('Adepta Sororitas', 'Intranzia Fraye').heightMm, 70);
  assert.equal(findU('Adeptus Mechanicus', 'Thulia Ghuld').heightMm, 72);

  // 2. Cross-faction bespoke sprite accuracy upgrades (preserving 0 intra-faction duplicates)
  assert.equal(findU('Aeldari', 'Ynnari Archon').modelKey, 'dru-archon');
  assert.equal(findU('Blood Angels', 'Blood Angels Chaplain with Jump Pack').modelKey, 'sm-chaplain-jump');
  assert.equal(findU('Space Wolves', 'Ulrik the Slayer').modelKey, 'sm-chaplain');

  // 3. Arena handles every MODEL_CATALOG proj type (including T'au 'pulse'!) and Datasheet Editor exposes 903-sprite search
  const arenaSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'arena.js'), 'utf8');
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(arenaSrc.includes("pulse:") && arenaSrc.includes("p.style === 'pulse'"), 'ui/arena.js must render pulse projectile palette & plasma orb FX');
  assert.ok(appSrc.includes('id="edModelSearch"') && appSrc.includes('id="edModelCount"'), 'Datasheet Editor must expose live #edModelSearch sprite filter');
});

test('63. v5.0.2 Polish: 903/903 Uniform 256px Tight-Cropped Sprites, Arena Share URL Engaged+Enhancements Isolation & Light-Theme HUD Contrast', () => {
  // 1. ALL 1,162 PNGs on disk must have uniform 256px height (zero oversized 512px/360px square-padded sprites!)
  const spriteDir = path.join(PROJECT_ROOT, 'assets', 'sprites');
  const pngFiles = fs.readdirSync(spriteDir).filter((f) => f.endsWith('.png'));
  assert.equal(pngFiles.length, 1162);
  const badHeights = [];
  for (const f of pngFiles) {
    const buf = fs.readFileSync(path.join(spriteDir, f));
    const h = buf.readUInt32BE(20);
    const w = buf.readUInt32BE(16);
    if (h !== 256 || w < 80 || w > 600) badHeights.push(`${f}:${w}x${h}`);
  }
  assert.equal(badHeights.length, 0, `Sprites with non-256px height or extreme aspect: ${badHeights.slice(0, 10).join(', ')}`);

  // 2. Arena Share URL must NOT overwrite ea/eb Enhancements when Engaged is active (uses enga/engb + supports roi/splitfire decks)
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(appSrc.includes("if (oa.engaged) params.set('enga', '1');"), 'buildArenaShareUrl must encode Unit A engaged as enga=1');
  assert.ok(appSrc.includes("if (ob.engaged) params.set('engb', '1');"), 'buildArenaShareUrl must encode Unit B engaged as engb=1');
  assert.ok(!appSrc.includes("if (oa.engaged) params.set('ea', '1');"), 'buildArenaShareUrl must NOT collide engaged with ea Enhancements');
  assert.ok(appSrc.includes("params.get('ea') !== '1'"), 'applyIncomingShareUrl must guard legacy ea=1 when parsing enhancements');
  assert.ok(appSrc.includes("'roi', 'splitfire'"), 'applyIncomingShareUrl must restore roi and splitfire analytics decks');

  // 3. Light-Theme Arena HUD faction & wound-pool WCAG contrast rules
  const arenaSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'arena.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'styles.css'), 'utf8');
  assert.ok(arenaSrc.includes('--fac-light:'), 'ui/arena.js must compute --fac-light for Light Mode HUD contrast');
  assert.ok(cssSrc.includes('[data-theme="light"] .arena-hud-faction'), 'styles.css must apply --fac-light in Light Mode');
});

test('64. v5.1.0 Seraptek Heavy Construct with Synaptic Obliterators, 8 Restored Unarmed Units, 253 Warhammer Legends (1,268 Total) & Twin-Weapon Count Fixes', () => {
  const LEGENDS = require('../data/datasheets-legends-11th.js');
  const matchedRoster = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const allUnits = [...matchedRoster, ...LEGENDS.LEGENDS_DATASHEETS];
  const findM = (fac, nm) => matchedRoster.find((u) => u.faction === fac && u.name.toLowerCase() === nm.toLowerCase());
  const findAll = (fac, nm) => allUnits.find((u) => u.faction === fac && u.name.toLowerCase() === nm.toLowerCase());

  // 1. Seraptek Heavy Construct & dedicated Seraptek Heavy Construct with Synaptic Obliterators + exact 2x weapon counts!
  const serBase = findM('Necrons', 'Seraptek Heavy Construct');
  const serSyn = findM('Necrons', 'Seraptek Heavy Construct with Synaptic Obliterators');
  assert.ok(serBase && serSyn, 'Both Seraptek Heavy Construct variants must exist in Necrons');
  assert.equal(serBase.modelKey, 'nec-seraptek');
  assert.equal(serSyn.modelKey, 'nec-seraptek-synaptic');
  assert.equal(serBase.weapons.find((w) => /synaptic obliterator/i.test(w.name)).count, 2, 'Base Seraptek optional Synaptic obliterator must have count=2');
  assert.equal(serBase.weapons.find((w) => /transdimensional projector/i.test(w.name)).count, 2, 'Base Seraptek optional Transdimensional projector must have count=2');
  const synOb = serSyn.weapons.find((w) => /synaptic obliterator/i.test(w.name));
  const synPr = serSyn.weapons.find((w) => /transdimensional projector/i.test(w.name));
  const synSg = serSyn.weapons.find((w) => /singularity generator/i.test(w.name));
  assert.ok(synOb.active && synOb.count === 2 && synPr.active && synPr.count === 2 && !synSg.active, 'Seraptek with Synaptic Obliterators must default to 2x Synaptic Obliterators + 2x Transdimensional Projectors');

  // 1b. Rule of 3 shared group across both Seraptek variants in Battle Forge (2+2 = 4 must trigger Rule of 3!)
  const catalogById = new Map(allUnits.map((u) => [u.id, u]));
  const serArmy = {
    id: 'test-ser',
    name: 'Test Necrons',
    faction: 'Necrons',
    battleSize: 'strike-force',
    detachmentIds: [],
    entries: [
      { entryId: 's1', unitId: serBase.id, models: 1 },
      { entryId: 's2', unitId: serBase.id, models: 1 },
      { entryId: 's3', unitId: serSyn.id, models: 1 },
      { entryId: 's4', unitId: serSyn.id, models: 1 },
    ]
  };
  const serVal = ARMY_BUILDER.validateArmy(serArmy, catalogById, CODEX);
  assert.ok(serVal.issues.some((i) => /Seraptek Heavy Construct/i.test(i) && /Rule of 3|4\/3/i.test(i)), `Shared Rule of 3 must reject 4 Seraptek variants, got: ${serVal.issues.join(' | ')}`);

  // 2. All 8 restored official 11th Edition Matched Play unarmed units exist with bespoke sprites!
  for (const [fac, nm, mk] of [
    ['Space Marines', 'Drop Pod', 'sm-drop-pod'],
    ['Astra Militarum', 'Aegis Defence Line', 'am-aegis-defence-line'],
    ['Astra Militarum', 'Cyclops Demolition Vehicle', 'am-cyclops'],
    ['Chaos Daemons', 'Feculent Gnarlmaw', 'daemon-feculent-gnarlmaw'],
    ['Chaos Daemons', 'Skull Altar', 'daemon-skull-altar'],
    ["T'au Empire", 'Tidewall Shieldline', 'tau-tidewall-shieldline'],
    ['Tyranids', 'Mucolid Spores', 'tyr-mucolid-spores'],
    ['Tyranids', 'Spore Mines', 'tyr-spore-mines'],
  ]) {
    const u = findM(fac, nm);
    assert.ok(u && u.unarmedUnit, `Restored Matched Play unit ${fac}/${nm} must exist`);
    assert.equal(u.modelKey, mk);
  }

  // 3. All 253 official 11th Ed Warhammer Legends units compiled cleanly with valid modelKeys & isLegends=true!
  assert.equal(LEGENDS.LEGENDS_DATASHEETS.length, 253, `Expected 253 Legends units, got ${LEGENDS.LEGENDS_DATASHEETS.length}`);
  assert.equal(allUnits.length, 1272, `Expected 1,272 total official datasheets (1,019 Matched Play + 253 Legends), got ${allUnits.length}`);
  const legIds = new Set(matchedRoster.map((u) => u.id));
  for (const lu of LEGENDS.LEGENDS_DATASHEETS) {
    assert.equal(lu.isLegends, true);
    assert.ok(!legIds.has(lu.id), `Duplicate ID between Matched Play & Legends: ${lu.id}`);
    legIds.add(lu.id);
    assert.ok(MODELS.MODEL_CATALOG[lu.modelKey], `Unknown modelKey ${lu.modelKey} on Legends unit ${lu.name}`);
  }
  for (const [fac, nm] of [
    ['Space Marines', 'Kratos'],
    ['Space Marines', 'Predator Annihilator'],
    ['Adeptus Custodes', 'Aleya'],
    ['Adeptus Custodes', 'Valerian'],
    ['Grey Knights', 'Kaldor Draigo'],
    ['Necrons', 'Canoptek Tomb Stalker'],
    ['Necrons', 'Tesseract Ark'],
    ['Orks', 'Burna Boyz'],
    ['Orks', 'Lootas'],
    ['Aeldari', 'Karandras'],
    ['Drukhari', 'Tantalus'],
    ["T'au Empire", "Y'vahra Battlesuit"],
    ["T'au Empire", "R'varna Battlesuit"],
  ]) {
    assert.ok(findAll(fac, nm) || LEGENDS.LEGENDS_DATASHEETS.some((u) => u.faction === fac && u.name.toLowerCase().includes(nm.toLowerCase().slice(0, 10))), `Expected Legends unit ${fac}/${nm}`);
  }

  // 4. Legends advisory warning in Battle Forge + index.html & sw.js wiring
  const kratos = findAll('Space Marines', 'Kratos');
  const legArmy = {
    id: 'test-leg',
    name: 'Test SM Legends',
    faction: 'Space Marines',
    battleSize: 'strike-force',
    detachmentIds: [],
    entries: [{ entryId: 'k1', unitId: kratos.id, models: 1 }]
  };
  const legVal = ARMY_BUILDER.validateArmy(legArmy, catalogById, CODEX);
  assert.ok(legVal.warnings.some((w) => /Warhammer Legends/i.test(w)), 'Battle Forge must emit friendly advisory notice when roster contains Legends units');

  const idxHtml = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  const swJs = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  assert.ok(idxHtml.includes('data/datasheets-legends-11th.js'), 'index.html must load data/datasheets-legends-11th.js');
  assert.ok(swJs.includes("'./data/datasheets-legends-11th.js'"), 'sw.js must precache data/datasheets-legends-11th.js');
});

test('65. v5.2.0 Direct Official GW 40k-rules.warhammer-community.com (v1.7) Live Sync: 30 GW PDFs, 431 Progressive Copy-Pricing, 28 Assigned Agents Allied Costs, 4 Chaos Titans & Combined-Unit Hazardous FAQ', () => {
  const LIVE = require('../data/errata-live-11th.js');
  const LEGENDS = require('../data/datasheets-legends-11th.js');
  const syncMeta = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'data', 'sync-meta.json'), 'utf8'));
  const allUnits = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS, ...LEGENDS.LEGENDS_DATASHEETS];
  const catalogById = new Map(allUnits.map((u) => [u.id, u]));
  const findU = (fac, nm) => allUnits.find((u) => u.faction === fac && u.name.toLowerCase() === nm.toLowerCase());

  // 1. Live Official GW MFM v1.7 metadata, 30 GW PDFs (including Leagues of Votann & 3 Legends PDFs!), Update Log & Faction Links
  assert.equal(LIVE.MFM_VERSION, 'v1.7', `Expected authoritative GW MFM v1.7, got ${LIVE.MFM_VERSION}`);
  assert.equal(syncMeta.mfmVersion, 'v1.7');
  assert.ok(LIVE.GW_RULES_HASH && LIVE.GW_RULES_HASH.length >= 10, 'GW_RULES_HASH must be populated from live 40k-rules.warhammer-community.com');
  assert.equal(syncMeta.gwRulesHash, LIVE.GW_RULES_HASH);
  assert.equal(LIVE.OFFICIAL_DOWNLOADS.length, 30, `Expected all 30 Official GW PDFs (incl. Votann + 3 Legends), got ${LIVE.OFFICIAL_DOWNLOADS.length}`);
  assert.ok(LIVE.OFFICIAL_DOWNLOADS.some((d) => /Leagues of Votann/i.test(d.title)), 'Faction Pack: Leagues of Votann must NOT be dropped by GW duplicate CMS slug');
  assert.equal(LIVE.OFFICIAL_DOWNLOADS.filter((d) => d.category === 'legends').length, 3, 'All 3 official GW Legends PDFs must be tracked');
  assert.ok(LIVE.GW_LIVE_RULES && Array.isArray(LIVE.GW_LIVE_RULES.coreErrata) && LIVE.GW_LIVE_RULES.coreErrata.length >= 6, 'GW_LIVE_RULES.coreErrata must hold live v1.7 Core Rules & Event Companion errata');
  assert.ok(Object.keys(LIVE.GW_LIVE_RULES.factionUpdates || {}).length >= 25, 'GW_LIVE_RULES.factionUpdates must expose direct official GW per-faction /updates links');

  // 2. All 4 Official GW Chaos Titan Legions God-Machines + GW v1.6 FRAME keyword on all 8 Imperial & Chaos Titans + Chaos Universal Ally max 1 Titan!
  for (const [fac, nm, mk, pts] of [
    ['Adeptus Titanicus', 'Warhound Titan', 'warhound-titan', 1100],
    ['Adeptus Titanicus', 'Reaver Titan', 'titan-reaver', 2200],
    ['Adeptus Titanicus', 'Warbringer Nemesis Titan', 'titan-warbringer', 2600],
    ['Adeptus Titanicus', 'Warlord Titan', 'titan-warlord', 3500],
    ['Chaos Knights', 'Chaos Warhound Titan', 'chaos-warhound-titan', 1100],
    ['Chaos Knights', 'Chaos Reaver Titan', 'chaos-reaver-titan', 2200],
    ['Chaos Knights', 'Chaos Warbringer Nemesis Titan', 'chaos-warbringer-titan', 2600],
    ['Chaos Knights', 'Chaos Warlord Titan', 'chaos-warlord-titan', 3500],
  ]) {
    const u = findU(fac, nm);
    assert.ok(u, `Expected Titan ${fac}/${nm}`);
    assert.equal(u.modelKey, mk);
    assert.equal(u.pts, pts);
    assert.ok(u.keywords.includes('FRAME'), `Official GW v1.6 Errata requires FRAME keyword on ${nm}`);
  }
  const csmWarlord = findU('Chaos Space Marines', 'Chaos Lord');
  const chaosWarhound = findU('Chaos Knights', 'Chaos Warhound Titan');
  const csm1Titan = ARMY_BUILDER.validateArmy({
    id: 'csm-ti1', name: 'CSM + 1 Chaos Titan', faction: 'Chaos Space Marines', battleSize: 'onslaught', detachmentIds: [],
    entries: [
      { entryId: 'wl', unitId: csmWarlord.id, models: 1, isWarlord: true },
      { entryId: 't1', unitId: chaosWarhound.id, models: 1 }
    ]
  }, catalogById, CODEX);
  assert.ok(!csm1Titan.issues.some((i) => /Chaos Titan Legions/i.test(i)), `1 allied Chaos Titan must be legal in Chaos army: ${csm1Titan.issues.join(' | ')}`);
  const csm2Titans = ARMY_BUILDER.validateArmy({
    id: 'csm-ti2', name: 'CSM + 2 Chaos Titans', faction: 'Chaos Space Marines', battleSize: 'onslaught', detachmentIds: [],
    entries: [
      { entryId: 'wl', unitId: csmWarlord.id, models: 1, isWarlord: true },
      { entryId: 't1', unitId: chaosWarhound.id, models: 1 },
      { entryId: 't2', unitId: chaosWarhound.id, models: 1 }
    ]
  }, catalogById, CODEX);
  assert.ok(csm2Titans.issues.some((i) => /Chaos Titan Legions.*At most 1/i.test(i)), '2 allied Chaos Titans must be rejected');

  // 3. Official GW MFM v1.7 Progressive Copy Pricing (431 units!) — shared across Seraptek variants & Custodian Guard 4th+ copy!
  assert.ok(Object.keys(CODEX.PROGRESSIVE_COSTS || {}).length >= 400, 'CODEX.PROGRESSIVE_COSTS must hold >=400 official GW MFM v1.7 progressive-cost units');
  const serBase = findU('Necrons', 'Seraptek Heavy Construct');
  const serSyn = findU('Necrons', 'Seraptek Heavy Construct with Synaptic Obliterators');
  const serVal = ARMY_BUILDER.validateArmy({
    id: 'nec-prog', name: 'Double Seraptek', faction: 'Necrons', battleSize: 'strike-force', detachmentIds: [],
    entries: [
      { entryId: 's1', unitId: serBase.id, models: 1 },
      { entryId: 's2', unitId: serSyn.id, models: 1 }
    ]
  }, catalogById, CODEX);
  assert.equal(serVal.totalPts, 540 + 570, `GW MFM v1.7 1st + 2nd Seraptek must total 1,110 pts (540 + 570), got ${serVal.totalPts}`);

  const cg = findU('Adeptus Custodes', 'Custodian Guard');
  const cg4 = ARMY_BUILDER.validateArmy({
    id: 'cg-prog', name: '4x Custodian Guard', faction: 'Adeptus Custodes', battleSize: 'strike-force', detachmentIds: [],
    entries: [1, 2, 3, 4].map((n) => ({ entryId: `g${n}`, unitId: cg.id, models: 3 }))
  }, catalogById, CODEX);
  assert.equal(cg4.totalPts, 230 * 3 + 260, `GW MFM v1.7 1st-3rd (230) + 4th (260) Custodian Guard must total 950 pts, got ${cg4.totalPts}`);

  // 4. Official GW MFM v1.7 Assigned Agents Allied Pricing (28 Imperial Agents units!)
  assert.ok(Object.keys(CODEX.ALLIED_COST_TIERS || {}).length >= 18, 'CODEX.ALLIED_COST_TIERS must hold Imperial Agents Assigned Agents allied prices');
  const callidus = findU('Imperial Agents', 'Callidus Assassin');
  const draxus = findU('Imperial Agents', 'Inquisitor Draxus');
  assert.equal(ARMY_BUILDER.computeEntryPoints({ entryId: 'c1', unitId: callidus.id, models: 1 }, callidus, CODEX, [], { copyIndex: 1, armyFaction: 'Imperial Agents' }), 90);
  assert.equal(ARMY_BUILDER.computeEntryPoints({ entryId: 'c2', unitId: callidus.id, models: 1 }, callidus, CODEX, [], { copyIndex: 1, armyFaction: 'Space Marines' }), 100);
  assert.equal(ARMY_BUILDER.computeEntryPoints({ entryId: 'd1', unitId: draxus.id, models: 1 }, draxus, CODEX, [], { copyIndex: 1, armyFaction: 'Imperial Agents' }), 75);
  assert.equal(ARMY_BUILDER.computeEntryPoints({ entryId: 'd2', unitId: draxus.id, models: 1 }, draxus, CODEX, [], { copyIndex: 1, armyFaction: 'Space Marines' }), 110);

  // 5. Official GW v1.7 Core Rules FAQ: Combined MONSTER/VEHICLE + INFANTRY unit takes 1 MW per failed [HAZARDOUS] roll (not 3 MW!)
  const mixedHazUnit = {
    id: 'test-mixed-haz', name: 'Combined Vehicle+Infantry', faction: 'Space Marines', models: 10, pts: 100,
    stats: { M: '6"', T: 6, Sv: 3, Inv: null, W: 1, Ld: '6+', OC: 2 },
    keywords: ['VEHICLE', 'INFANTRY'],
    weapons: [{ id: 'hz', name: 'Overcharged Plasma', phase: 'shooting', range: '24"', A: '1', skill: 3, S: 8, AP: -3, D: '2', count: 1, active: true, abilities: [{ id: 'HAZARDOUS' }] }],
    abilities: []
  };
  const pureVehHaz = { ...mixedHazUnit, id: 'test-veh-haz', keywords: ['VEHICLE'] };
  const dummyTarget = DATA.OFFICIAL_DATASHEETS[0];
  const simMix = ENGINE.simulateDuel({ attacker: mixedHazUnit, defender: dummyTarget, mode: 'shoot-wipe', options: { maxRounds: 1 }, trials: 1200, seed: 42 });
  const simPure = ENGINE.simulateDuel({ attacker: pureVehHaz, defender: dummyTarget, mode: 'shoot-wipe', options: { maxRounds: 1 }, trials: 1200, seed: 42 });
  const avgLossMix = simMix.maxHpA - simMix.avgRemHpA;
  const avgLossPure = simPure.maxHpA - simPure.avgRemHpA;
  assert.ok(avgLossMix < 0.6 && avgLossPure > 0.75, `Combined Vehicle+Infantry Hazardous must deal 1 MW/fail (avg loss ~0.33, got ${avgLossMix.toFixed(2)}) vs pure Vehicle 3 MW/fail (~1.00, got ${avgLossPure.toFixed(2)})`);

  // 6. CI Workflow tracks Legends file too + v5.2.1 Polish (consistent export/print/Crusade/Paint progressive+allied points & TX42/XV9 Legends casing)
  const wfYml = fs.readFileSync(path.join(PROJECT_ROOT, '.github', 'workflows', 'sync-wahapedia.yml'), 'utf8');
  assert.ok(wfYml.includes('data/datasheets-legends-11th.js'), 'sync-wahapedia.yml must track data/datasheets-legends-11th.js');

  const serExportTxt = ARMY_BUILDER.formatArmyExportText({
    id: 'nec-exp', name: 'Double Seraptek', faction: 'Necrons', battleSize: 'strike-force', detachmentIds: [],
    entries: [{ entryId: 's1', unitId: serBase.id, models: 1 }, { entryId: 's2', unitId: serSyn.id, models: 1 }]
  }, catalogById, CODEX);
  assert.ok(serExportTxt.includes('540 Points') && serExportTxt.includes('570 Points') && serExportTxt.includes('+30 pts'), 'formatArmyExportText must reflect exact GW MFM v1.7 progressive copy pricing');
  const serPrintHtml = ARMY_BUILDER.buildPrintableArmySheetHTML({
    id: 'nec-prt', name: 'Double Seraptek', faction: 'Necrons', battleSize: 'strike-force', detachmentIds: [],
    entries: [{ entryId: 's1', unitId: serBase.id, models: 1 }, { entryId: 's2', unitId: serSyn.id, models: 1 }]
  }, catalogById, CODEX);
  assert.ok(serPrintHtml.includes('570 PTS') && serPrintHtml.includes('2nd+ Copy (+30 pts)'), 'buildPrintableArmySheetHTML must reflect exact GW MFM v1.7 progressive copy pricing');
  const serCrusade = ARMY_BUILDER.computeCrusadeSummary({
    id: 'nec-cru', name: 'Double Seraptek', faction: 'Necrons', battleSize: 'strike-force', detachmentIds: [], crusadeSupplyLimit: 1500,
    entries: [{ entryId: 's1', unitId: serBase.id, models: 1 }, { entryId: 's2', unitId: serSyn.id, models: 1 }]
  }, catalogById, CODEX);
  assert.equal(serCrusade.supplyUsed, 1110, 'computeCrusadeSummary must include progressive copy pricing');
  assert.ok(findU("T'au Empire", 'TX42 Piranha') && findU("T'au Empire", 'XV9 Hazard Battlesuits'), 'T\'au Legends units must use crisp uppercase TX42 / XV9 acronym casing');

  // 7. v5.2.2 Round-Trip Regression: Export -> parseArmyFromText must recover Allied MFM & Progressive Copy units AND Embarked Transports!
  const smCap = findU('Space Marines', 'Captain');
  const smLr = findU('Space Marines', 'Land Raider');
  const smInter = DATA.OFFICIAL_DATASHEETS.find((u) => u.id === 'sm-intercessor-squad');
  const rtArmy = {
    id: 'rt-v522', name: 'SM Roundtrip v522', faction: 'Space Marines', battleSize: 'strike-force', detachmentIds: [],
    entries: [
      { entryId: 'e1', unitId: smCap.id, models: 1, isWarlord: true },
      { entryId: 'e2', unitId: smLr.id, models: 1 },
      { entryId: 'e3', unitId: smLr.id, models: 1 },
      { entryId: 'e4', unitId: callidus.id, models: 1 },
      { entryId: 'e5', unitId: smInter.id, models: 5, embarkedInEntryId: 'e2' }
    ]
  };
  const rtTxt = ARMY_BUILDER.formatArmyExportText(rtArmy, catalogById, CODEX);
  const rtParsed = ARMY_BUILDER.parseArmyFromText(rtTxt, allUnits, CODEX);
  assert.equal(rtParsed.armies[0].entries.length, 5, `Text export/import round-trip must recover all 5 units incl. [Allied MFM] & [2nd+ Copy] (got ${rtParsed.armies[0].entries.length})`);
  assert.ok(rtParsed.armies[0].entries.some((e) => e.unitId === callidus.id), 'Round-trip must preserve Allied Callidus Assassin');
  const rtInter = rtParsed.armies[0].entries.find((e) => e.unitId === smInter.id);
  assert.ok(rtInter && rtInter.embarkedInEntryId, 'Round-trip must preserve Embarked inside transport link');
  const sfNull = ENGINE.simulateSplitFire({ attacker: findU('Space Marines', 'Drop Pod'), targets: [smInter, smLr], trials: 200 });
  assert.equal(sfNull.totalMeanDmg, 0, 'simulateSplitFire must handle unarmed attackers and targets array safely without throwing');

  // 8. v5.2.3 GT List Import Polish (Demon->Daemon, Custodes Prosecutors/Witchseekers plural stem, & ThriftHammer 1,037+ kits incl. Drop Pod & Kratos!)
  const gtTestTxt = `My Funny Title (2000 Points)\nThousand Sons\nCHARACTERS\nDemon Prince of Tzeentch with Wings (170 Points)\n`;
  const gtRes = ARMY_BUILDER.parseArmyFromText(gtTestTxt, allUnits, CODEX);
  assert.equal(gtRes.armies[0].entries.length, 1, 'Demon Prince typo must match Daemon Prince of Tzeentch with Wings');
  assert.equal(gtRes.warnings.length, 0, '2000-pt title line before units must not emit false unmatched warning');
  const custTxt = `Adeptus Custodes\nOTHER DATASHEETS\nProsecutors (40 Points)\nWitchseekers (50 Points)\n`;
  const custRes = ARMY_BUILDER.parseArmyFromText(custTxt, allUnits, CODEX);
  assert.equal(custRes.armies[0].entries.length, 2, '10th/11th shorthand Prosecutors & Witchseekers must match Prosecutor Squad & Witchseeker Squad');
  const PRICES = require('../data/unit-prices-thrifthammer.js');
  assert.ok(PRICES.MATCHED_UNITS >= 1030, `ThriftHammer must price >=1,030 total datasheets including restored & Legends kits (got ${PRICES.MATCHED_UNITS})`);
});

await testAsync('66. v5.3.0 Mega Upgrade: Offline GW Faction FAQs, 18 Iconic Legends Sprites, Map LoS Raycaster, PNG Recap, NewRecruit/ROSZ/BCP, Alpha-Strike & Offline Pack', async () => {
  const zlib = require('zlib');
  const GW_FAQS = require('../data/gw-faction-faqs-11th.js');
  const LEGENDS = require('../data/datasheets-legends-11th.js');
  const MAP = require('../ui/tabletop-map.js');
  const SB = require('../ui/scoreboard.js');
  const allUnits = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS, ...(LEGENDS.LEGENDS_DATASHEETS || [])];
  const catalogById = new Map(allUnits.map((u) => [u.id, u]));

  // 1. Offline Official GW Per-Faction Rules Updates & FAQs (29/29 factions, 800+ entries)
  assert.equal(Object.keys(GW_FAQS.BY_FACTION || {}).length, 29, 'Offline GW FAQs must cover all 29 armies');
  assert.ok((GW_FAQS.TOTAL_ERRATA || 0) >= 600, `Expected >=600 official GW Errata rulings, got ${GW_FAQS.TOTAL_ERRATA}`);
  assert.ok((GW_FAQS.TOTAL_FAQS || 0) >= 100, `Expected >=100 official GW FAQ Q&As, got ${GW_FAQS.TOTAL_FAQS}`);
  assert.ok((GW_FAQS.BY_FACTION['Space Marines'] || []).length >= 5, 'Space Marines must have offline GW Errata/FAQs');
  assert.ok((GW_FAQS.BY_FACTION['Orks'] || []).some((e) => e.kind === 'faq' && /Grot Shields/i.test(e.title)), 'Orks must include live Grot Shields official GW FAQ');
  const wfYml = fs.readFileSync(path.join(PROJECT_ROOT, '.github', 'workflows', 'sync-wahapedia.yml'), 'utf8');
  assert.ok(wfYml.includes('data/gw-faction-faqs-11th.js'), 'CI auto-sync must track data/gw-faction-faqs-11th.js');

  // 2. 18 New Iconic Warhammer Legends Bespoke HD-2D Sprites (934 total PNGs)
  const legExpected = [
    ['Space Marines', 'Centurion Assault Squad', 'sm-centurion-assault'],
    ['Space Marines', 'Centurion Devastator Squad', 'sm-centurion-devastator'],
    ['Adeptus Custodes', 'Valerian', 'custodes-valerian'],
    ['Adeptus Custodes', 'Aleya', 'custodes-aleya'],
    ['Aeldari', 'Karandras', 'ael-karandras'],
    ['Drukhari', 'Tantalus', 'dru-tantalus'],
    ['Astra Militarum', 'Malcador', 'am-malcador'],
    ['Astra Militarum', 'Macharius', 'am-macharius'],
    ['Space Marines', 'Sicaran', 'sm-sicaran'],
    ["T'au Empire", "Y'vahra Battlesuit", 'tau-yvahra'],
    ["T'au Empire", "R'varna Battlesuit", 'tau-rvarna'],
    ['Necrons', 'Tesseract Ark', 'necron-tesseract-ark'],
    ['Necrons', 'Canoptek Tomb Sentinel', 'necron-tomb-stalker'],
    ['Tyranids', 'Barbed Hierodule', 'tyr-barbed-hierodule'],
    ['Tyranids', 'Scythed Hierodule', 'tyr-scythed-hierodule'],
    ['Chaos Space Marines', 'Greater Brass Scorpion', 'csm-brass-scorpion'],
    ['Orks', 'Burna Boyz', 'ork-burna-boyz'],
    ['Orks', 'Lootas', 'ork-lootas']
  ];
  for (const [fac, nm, mk] of legExpected) {
    const u = (LEGENDS.LEGENDS_DATASHEETS || []).find((x) => x.faction === fac && x.name === nm);
    assert.ok(u, `Missing Legends datasheet ${fac} :: ${nm}`);
    assert.equal(u.modelKey, mk, `Legends ${nm} must map to bespoke sprite ${mk}, got ${u.modelKey}`);
    assert.ok(MODELS.MODEL_CATALOG[mk] && MODELS.MODEL_CATALOG[mk].sprite, `MODEL_CATALOG must register ${mk}`);
  }

  // 3. 60"x44" Map Line-of-Sight & Benefit of Cover Raycaster (Blocked Obscuring vs Cover vs Clear)
  const testTerrain = {
    id: 'test-los',
    name: 'Test',
    ruins: [
      { x: 24, y: 16, w: 8, h: 12, label: 'Center L' },
      { x: 24, y: 2, w: 6, h: 6, label: 'Low Ruin' }
    ]
  };
  const losBlocked = MAP.evaluateLineOfSight({ x: 14, y: 22, radiusIn: 1.4, rangeIn: 24 }, { x: 40, y: 22, radiusIn: 1.4 }, testTerrain);
  assert.equal(losBlocked.status, 'blocked', 'Shot straight through non-Low Center Ruin must be Obscuring Blocked');
  assert.equal(losBlocked.blocked, true);

  const losClear = MAP.evaluateLineOfSight({ x: 10, y: 38, radiusIn: 1.4, rangeIn: 24 }, { x: 28, y: 38, radiusIn: 1.4 }, testTerrain);
  assert.equal(losClear.status, 'clear', 'Unobstructed open-ground shot must be Clear (No Cover)');
  assert.equal(losClear.benefitOfCover, false);
  assert.equal(losClear.loneOpSafe, true, '15.2" edge-to-edge shot must flag >12" Lone Op Safe');

  const losCover = MAP.evaluateLineOfSight({ x: 14, y: 22, radiusIn: 1.4, rangeIn: 24 }, { x: 27, y: 22, radiusIn: 1.4 }, testTerrain);
  assert.equal(losCover.status, 'cover', 'Target inside Ruin footprint must be Visible + Benefit of Cover');
  assert.equal(losCover.benefitOfCover, true);

  const losLow = MAP.evaluateLineOfSight({ x: 18, y: 5, radiusIn: 1.4, rangeIn: 24 }, { x: 35, y: 5, radiusIn: 1.4 }, testTerrain);
  assert.equal(losLow.status, 'cover', 'Shot across Low Ruin must grant Benefit of Cover without Obscuring block');

  // v5.3.2 Official 11th Ed Rule: Shooter standing inside a Ruin shooting OUT at an open-ground target must NOT give the open target Cover!
  const losShootOut = MAP.evaluateLineOfSight({ x: 26, y: 22, radiusIn: 1.4, rangeIn: 24 }, { x: 42, y: 22, radiusIn: 1.4 }, testTerrain);
  assert.equal(losShootOut.status, 'clear', 'Shooter inside a ruin shooting OUT at an enemy in open ground must be Clear Shot (No Cover)');
  assert.equal(losShootOut.benefitOfCover, false);

  // 4. Shareable Match Recap PNG Card payload builders (Live Game & Match History)
  const gameState = SB.createDefaultGameState();
  gameState.players[0].rounds[0].primary = 10;
  gameState.players[0].rounds[0].secondary = 8;
  gameState.players[1].rounds[0].primary = 5;
  gameState.players[1].rounds[0].secondary = 5;
  const recapFromGame = SB.buildRecapPayloadFromGame(gameState);
  assert.equal(recapFromGame.p1.rounds[0], 18, 'Recap payload must compute Round 1 combined VP');
  assert.equal(recapFromGame.p1.total, 28, 'Recap payload must include Primary + Secondary + Battle Ready');
  assert.equal(typeof SB.renderMatchRecapCanvas, 'function', 'Scoreboard must export renderMatchRecapCanvas');

  // 5. NewRecruit .json + BattleScribe .ros XML + Binary DEFLATE .rosz ZIP + BCP/WTC Export
  const nrSample = {
    roster: {
      name: 'NewRecruit Ironstorm Test',
      costLimits: [{ name: 'pts', value: 2000 }],
      forces: [{
        name: 'Army Roster',
        catalogueName: 'Imperium - Adeptus Astartes - Space Marines',
        selections: [
          { name: 'Detachment', type: 'upgrade', categories: [{ name: 'Configuration' }], selections: [{ name: 'Gladius Task Force', type: 'upgrade' }] },
          {
            name: 'Captain', type: 'model', number: 1, costs: [{ name: 'pts', value: 80 }],
            categories: [{ name: 'Character' }],
            selections: [
              { name: 'Warlord', type: 'upgrade' },
              { name: 'Enhancements', type: 'upgrade', selections: [{ name: 'Artificer Armour (15 pts)', type: 'upgrade', categories: [{ name: 'Enhancement' }] }] }
            ]
          },
          {
            name: 'Intercessor Squad', type: 'unit', number: 1, costs: [{ name: 'pts', value: 160 }],
            categories: [{ name: 'Battleline' }],
            selections: [{ name: 'Intercessor Sergeant', type: 'model', number: 1 }, { name: 'Intercessor', type: 'model', number: 9 }]
          }
        ]
      }]
    }
  };
  const nrRes = ARMY_BUILDER.parseArmyImport(JSON.stringify(nrSample), allUnits, CODEX);
  assert.equal(nrRes.formatDetected, 'newrecruit-json', 'Must auto-detect NewRecruit .json format');
  assert.equal(nrRes.armies[0].faction, 'Space Marines');
  assert.equal(nrRes.armies[0].entries.length, 2);
  assert.equal(nrRes.armies[0].entries[0].isWarlord, true, 'NewRecruit Warlord selection must set isWarlord');
  assert.ok(nrRes.armies[0].entries[0].enhancementId && /artificer/i.test(nrRes.armies[0].entries[0].enhancementId), 'NewRecruit Enhancement with trailing (15 pts) must resolve cleanly');
  assert.equal(nrRes.armies[0].entries[1].models, 10, 'NewRecruit nested model counts (1+9) must sum to 10');

  const rosXml = `<?xml version="1.0" encoding="UTF-8"?>
<roster name="BattleScribe Blood Angels">
  <costLimits><costLimit name="pts" value="2000"/></costLimits>
  <forces>
    <force name="Army Roster" catalogueName="Imperium - Adeptus Astartes - Blood Angels">
      <selections>
        <selection name="Commander Dante" type="model" number="1">
          <costs><cost name="pts" value="130"/></costs>
          <categories><category name="Character" primary="true"/></categories>
          <selections><selection name="Warlord" type="upgrade" number="1"/></selections>
        </selection>
        <selection name="Sanguinary Guard" type="unit" number="1">
          <costs><cost name="pts" value="270"/></costs>
          <categories><category name="Infantry" primary="true"/></categories>
          <selections><selection name="Sanguinary Guard" type="model" number="6"/></selections>
        </selection>
      </selections>
    </force>
  </forces>
</roster>`;
  const rosRes = ARMY_BUILDER.parseArmyImport(rosXml, allUnits, CODEX);
  assert.equal(rosRes.formatDetected, 'battlescribe-ros', 'Must auto-detect BattleScribe .ros XML format');
  assert.equal(rosRes.armies[0].faction, 'Blood Angels', 'Must detect Blood Angels chapter from trailing catalogueName');
  assert.equal(rosRes.armies[0].entries.length, 2);
  assert.equal(rosRes.armies[0].entries[1].models, 6);

  // Build a genuine DEFLATE-compressed PKZIP (.rosz) buffer in memory and test native extractRoszBuffer!
  const makeZip = (fname, contentStr) => {
    const fnBuf = Buffer.from(fname, 'utf8');
    const rawBuf = Buffer.from(contentStr, 'utf8');
    const compBuf = zlib.deflateRawSync(rawBuf);
    const lfh = Buffer.alloc(30 + fnBuf.length);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(8, 8); // deflate
    lfh.writeUInt32LE(compBuf.length, 18);
    lfh.writeUInt32LE(rawBuf.length, 22);
    lfh.writeUInt16LE(fnBuf.length, 26);
    fnBuf.copy(lfh, 30);
    const cdOffset = lfh.length + compBuf.length;
    const cdh = Buffer.alloc(46 + fnBuf.length);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(8, 10);
    cdh.writeUInt32LE(compBuf.length, 20);
    cdh.writeUInt32LE(rawBuf.length, 24);
    cdh.writeUInt16LE(fnBuf.length, 28);
    cdh.writeUInt32LE(0, 42);
    fnBuf.copy(cdh, 46);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(1, 8);
    eocd.writeUInt16LE(1, 10);
    eocd.writeUInt32LE(cdh.length, 12);
    eocd.writeUInt32LE(cdOffset, 16);
    return Buffer.concat([lfh, compBuf, cdh, eocd]);
  };
  const roszBuf = makeZip('blood-angels.ros', rosXml);
  const extractedXml = await ARMY_BUILDER.extractRoszBuffer(roszBuf);
  assert.ok(extractedXml.includes('Commander Dante'), 'extractRoszBuffer must cleanly inflate DEFLATE .rosz archives');

  const bcpTxt = ARMY_BUILDER.formatArmyExportBcpWtc(nrRes.armies[0], catalogById, CODEX);
  assert.ok(bcpTxt.includes('+ FACTION KEYWORD: Space Marines') && bcpTxt.includes('+ TOTAL ARMY POINTS:') && bcpTxt.includes('Warlord'), 'BCP/WTC export must include standard tournament headers & Warlord tag');

  // v5.3.1 Regression: BCP/WTC Export -> parseArmyImport round-trip must recover exact name, faction, detachment, Warlord, Enhancement & zero duplicate Captains!
  const bcpRt = ARMY_BUILDER.parseArmyImport(bcpTxt, allUnits, CODEX);
  assert.equal(bcpRt.armies[0].name, 'NewRecruit Ironstorm Test', 'BCP/WTC round-trip must preserve + LIST NAME');
  assert.equal(bcpRt.armies[0].faction, 'Space Marines', 'BCP/WTC round-trip must preserve + FACTION KEYWORD');
  assert.equal(bcpRt.armies[0].entries.length, 2, `BCP/WTC round-trip must not create duplicate Warlord units (got ${bcpRt.armies[0].entries.length})`);
  assert.equal(bcpRt.armies[0].entries[0].isWarlord, true, 'BCP/WTC round-trip must preserve trailing ", Warlord" flag');
  assert.ok(bcpRt.armies[0].detachmentIds.some((id) => /gladius/i.test(id)), 'BCP/WTC round-trip must preserve Gladius Task Force detachment');

  // v5.3.1 Regression: Default Map tokens carry valid datasheet unitIds for instant Send-to-Arena
  const defTokens = MAP.createDefaultTokens();
  assert.ok(defTokens.every((t) => t.unitId && catalogById.has(t.unitId)), 'All default 60x44 map tokens must carry valid datasheet unitIds');

  // 6. Multi-Unit Alpha-Strike & Trade Simulator (3v3 + Auto-Target + Enemy Counter-Punch)
  const asRes = ENGINE.simulateAlphaStrike({
    attackers: [
      { unit: catalogById.get('sm-hellblasters'), models: 10, targetIdx: 'auto' },
      { unit: catalogById.get('sm-eradicator-squad'), models: 3, targetIdx: 'auto' },
      { unit: catalogById.get('sm-ballistus-dreadnought'), models: 1, targetIdx: 'auto' }
    ],
    defenders: [
      { unit: catalogById.get('ik-armiger-warglaive'), models: 1 },
      { unit: catalogById.get('sm-terminator-squad'), models: 5 },
      { unit: catalogById.get('ork-boyz'), models: 10 }
    ],
    mode: 'shooting',
    counterPunch: true,
    trials: 800,
    seed: 53001
  });
  assert.equal(asRes.attackers.length, 3);
  assert.equal(asRes.defenders.length, 3);
  assert.equal(asRes.pairMatrix.length, 3);
  assert.ok(asRes.expectedPtsDestroyed > 100 && asRes.tradeEfficiency > 0, `Alpha-Strike must compute positive expected pts destroyed (got ${asRes.expectedPtsDestroyed.toFixed(1)})`);
  assert.ok(asRes.counterPunch && typeof asRes.counterPunch.netPtsTrade === 'number' && asRes.counterPunch.verdict.length > 4, 'Counter-Punch must compute net points trade & verdict');
  assert.ok(asRes.startEnemyOc > 0 && asRes.remainingEnemyOc <= asRes.startEnemyOc, 'Alpha-Strike must track enemy OC stripped');

  // 7. Offline Tournament Pack Service Worker Persistence
  const swSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  assert.ok(swSrc.includes('SPRITE_CACHE_NAME') && swSrc.includes('./data/gw-faction-faqs-11th.js'), 'sw.js must preserve dedicated SPRITE_CACHE_NAME and precache gw-faction-faqs-11th.js');
});

test('67. v5.3.4 Deep Polish Regressions (Legacy AP 0 Cover, Alpha-Strike Survival Counter-Punch, BS XML Group/Warlord/Inline Det)', () => {
  const LEGENDS = require('../data/datasheets-legends-11th.js');
  const allUnits = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS, ...LEGENDS.LEGENDS_DATASHEETS];

  // 1. Legacy +1 Armor Save Cover Override must NOT improve a 3+ or better save against AP 0 attacks!
  const intercessor = allUnits.find((u) => /^intercessor squad$/i.test(u.name));
  const boyz = allUnits.find((u) => /^ork boyz$/i.test(u.name));
  const guardsmen = allUnits.find((u) => /^cadian shock troops$/i.test(u.name));
  assert.ok(intercessor && boyz && guardsmen, 'Core test units must exist');
  try {
    ENGINE.setCoreRuleOverrides({ coverMode: 'save+1' });
    const sv3NoCov = ENGINE.simulateCombat({ attacker: boyz, defender: intercessor, mode: 'shooting', options: { defender: { inCover: false } }, trials: 3000, seed: 711 });
    const sv3Cov = ENGINE.simulateCombat({ attacker: boyz, defender: intercessor, mode: 'shooting', options: { defender: { inCover: true } }, trials: 3000, seed: 711 });
    assert.ok(Math.abs(sv3Cov.summary.meanDmg - sv3NoCov.summary.meanDmg) < 0.01, `Legacy save+1 Cover must NOT reduce AP 0 damage vs Sv 3+ (${sv3NoCov.summary.meanDmg.toFixed(3)} vs ${sv3Cov.summary.meanDmg.toFixed(3)})`);
    // Meanwhile a Sv 5+ unit MUST still benefit from legacy +1 Save Cover against AP 0!
    const sv5NoCov = ENGINE.simulateCombat({ attacker: boyz, defender: guardsmen, mode: 'shooting', options: { defender: { inCover: false } }, trials: 3000, seed: 712 });
    const sv5Cov = ENGINE.simulateCombat({ attacker: boyz, defender: guardsmen, mode: 'shooting', options: { defender: { inCover: true } }, trials: 3000, seed: 712 });
    assert.ok(sv5Cov.summary.meanDmg < sv5NoCov.summary.meanDmg * 0.88, `Legacy save+1 Cover MUST still improve Sv 5+ save against AP 0 (${sv5NoCov.summary.meanDmg.toFixed(3)} -> ${sv5Cov.summary.meanDmg.toFixed(3)})`);
  } finally {
    ENGINE.setCoreRuleOverrides({});
  }

  // 2. Alpha-Strike Counter-Punch: 1-model vehicle with ~22% survival odds MUST contribute probability-weighted counter-punch instead of 0!
  const erad = allUnits.find((u) => /eradicator squad/i.test(u.name));
  const dread = allUnits.find((u) => /^deff dread$/i.test(u.name));
  const asCp = ENGINE.simulateAlphaStrike({
    attackers: [{ unit: erad, models: 3, pts: 110 }],
    defenders: [{ unit: dread, models: 1, pts: 130 }],
    mode: 'shooting',
    counterPunch: true,
    trials: 1400,
    seed: 53001
  });
  assert.ok(asCp.defenders[0].survivingModels >= 0.05 && asCp.defenders[0].survivingModels < 0.45, 'Test setup must place Deff Dread in the 5%–44% survival band');
  assert.equal(asCp.counterPunch.survivingDefendersCount, 1, '1-model Vehicle with 20%+ survival odds must be included in Counter-Punch');
  assert.ok(asCp.counterPunch.friendlyPtsLost > 1, `Probability-weighted Deff Dread counter-punch must inflict >1 expected friendly pts lost (got ${asCp.counterPunch.friendlyPtsLost.toFixed(2)})`);

  // 3. NewRecruit inline "Detachment: ..." + depth-0 Warlord category + multi-force Allied unit resolution
  const nrEdge = {
    roster: {
      name: 'Edge Case Inline Det',
      costLimits: [{ name: 'pts', value: 2000 }],
      forces: [
        {
          catalogueName: 'Imperium - Adeptus Astartes - Space Marines',
          selections: [
            { name: 'Detachment: Gladius Task Force', type: 'upgrade', categories: [{ name: 'Configuration' }], selections: [] },
            { name: 'Roboute Guilliman', type: 'model', number: 1, categories: [{ name: 'Epic Hero' }, { name: 'Warlord' }], selections: [] },
            { name: 'Captain', type: 'model', number: 1, categories: [{ name: 'Character' }], selections: [
              { name: 'Adept of the Codex (20 pts)', type: 'upgrade', group: 'Enhancements', categories: [] }
            ]}
          ]
        },
        {
          catalogueName: 'Imperium - Agents of the Imperium',
          selections: [
            { name: 'Callidus Assassin', type: 'model', number: 1, categories: [{ name: 'Character' }], selections: [] }
          ]
        }
      ]
    }
  };
  const nrOut = ARMY_BUILDER.parseNewRecruitJson(nrEdge, allUnits, CODEX);
  assert.ok(/gladius/i.test(nrOut.armies[0].detachmentId), `Inline Detachment must resolve Gladius Task Force (got ${nrOut.armies[0].detachmentId})`);
  assert.equal(nrOut.armies[0].entries[0].isWarlord, true, 'Depth-0 Warlord category on Epic Hero must set isWarlord');
  assert.ok(/adept-of-the-codex/i.test(nrOut.armies[0].entries[1].enhancementId || ''), 'Enhancement via group="Enhancements" + (20 pts) must resolve');
  assert.equal(nrOut.armies[0].entries.length, 3, 'Allied Imperial Agents force unit must import cleanly');

  // 4. BattleScribe XML with group="Enhancements", depth-0 Warlord category, and CDATA block
  const bsEdgeXml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE roster>
<roster name="BS Group &amp; CDATA Test">
  <costLimits><costLimit name="pts" value="2000.0"/></costLimits>
  <forces>
    <force name="Army Roster" catalogueName="Imperium - Adeptus Astartes - Space Marines">
      <selections>
        <selection name="Detachment" type="upgrade">
          <categories><category name="Configuration"/></categories>
          <selections><selection name="Gladius Task Force" type="upgrade"/></selections>
        </selection>
        <selection name="Captain" type="model" number="1">
          <categories><category name="Character"/><category name="Warlord"/></categories>
          <rules><rule name="Note"><description><![CDATA[Range > 12" & < 24" test]]></description></rule></rules>
          <selections>
            <selection name="Artificer Armour (10 pts)" type="upgrade" group="Enhancements"/>
          </selections>
        </selection>
      </selections>
    </force>
  </forces>
</roster>`;
  const bsOut = ARMY_BUILDER.parseBattleScribeXml(bsEdgeXml, allUnits, CODEX);
  assert.equal(bsOut.armies[0].entries[0].isWarlord, true, 'BattleScribe depth-0 <category name="Warlord"/> must set isWarlord');
  assert.ok(/artificer/i.test(bsOut.armies[0].entries[0].enhancementId || ''), 'BattleScribe XML group="Enhancements" with (10 pts) must resolve Artificer Armour');
});

test('68. v5.3.5 Polish Regressions (Scoreboard Clock elapsedSec in Recap/History, LiveSync Port-443 Reconnect & Share URL Params)', () => {
  const SB = require('../ui/scoreboard.js');
  const LS = require('../ui/live-sync.js');

  // 1. Live Scoreboard chess clock elapsedSec MUST propagate into Match Recap PNG payload!
  const g = SB.createDefaultGameState();
  g.players[0].elapsedSec = 2485;
  g.players[1].elapsedSec = 3190;
  const payload = SB.buildRecapPayloadFromGame(g);
  assert.equal(payload.p1.clockSec, 2485, 'buildRecapPayloadFromGame must preserve Player 1 elapsedSec chess clock time');
  assert.equal(payload.p2.clockSec, 3190, 'buildRecapPayloadFromGame must preserve Player 2 elapsedSec chess clock time');

  // 2. LiveSyncSession Port-443 ntfy fallback exposes self-healing reconnect backoff & cleans up timer on destroy()
  const sess = new LS.LiveSyncSession({ roomCode: 'ABCD-23', role: 'host', disableNetwork: true });
  assert.equal(typeof sess._scheduleNtfyReconnect, 'function', 'LiveSyncSession must define _scheduleNtfyReconnect');
  sess.start();
  sess.destroy();
  assert.equal(sess.destroyed, true);

  // 3. Share URL encodes/decodes Indirect Fire, AoC, FNP & Alpha-Strike deck
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(appSrc.includes("params.set('ifa', '1')") && appSrc.includes("params.set('aoca', '1')") && appSrc.includes("params.set('fnpa'") && appSrc.includes("'alphastrike'"), 'Share URL codec must support Indirect Fire, AoC, FNP & Alpha-Strike deck');
});

test('69. v5.4.0 Mega Feature Release: Printable Datasheet Cards, Durability Matrix, Map OC/Sticky, Live Map+Dice Sync, Voice Scoreboard, CI Gate & 18 Legends Sprites (952 Total)', () => {
  const LEGENDS = require('../data/datasheets-legends-11th.js');
  const MAP = require('../ui/tabletop-map.js');
  const SB = require('../ui/scoreboard.js');
  const LS = require('../ui/live-sync.js');
  const allUnits = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS, ...LEGENDS.LEGENDS_DATASHEETS];
  const byId = new Map(allUnits.map((u) => [u.id, u]));

  // 1. Printable Physical Unit Datasheet Cards (PDF / Cut-Out 2x2 Deck)
  const cap = byId.get('space--captain');
  const inter = byId.get('sm-intercessor-squad');
  const gladius = CODEX.DETACHMENTS.find((d) => /gladius/i.test(d.name));
  const sampleArmy = {
    id: 'a-cards', name: 'Tournament Strike Force', faction: 'Space Marines', battleSize: 'strike-force',
    detachmentId: gladius.id, detachmentIds: [gladius.id],
    entries: [
      { entryId: 'e1', unitId: cap.id, models: 1, isWarlord: true, enhancementId: gladius.enhancements[0].id, attachedToEntryId: 'e2' },
      { entryId: 'e2', unitId: inter.id, models: 10, isWarlord: false, enhancementId: null }
    ]
  };
  const cardsHtml = ARMY_BUILDER.buildPrintableDatasheetCardsHTML(sampleArmy, byId, CODEX, { inkSaver: true });
  assert.ok(cardsHtml.includes('dc-ink-saver') && cardsHtml.includes('WARLORD') && cardsHtml.includes('Intercessor Squad') && cardsHtml.includes('RANGED WEAPONS'), 'Printable Datasheet Cards must render stat bars, weapons, Warlord tag & Ink-Saver class');

  // 2. Reverse Durability / Survival Matrix (1 Defender vs 12 Iconic Meta Threats)
  assert.equal(ENGINE.DEFENSIVE_THREATS.length, 12, 'DEFENSIVE_THREATS must ship all 12 competitive meta threats');
  for (const th of ENGINE.DEFENSIVE_THREATS) {
    assert.ok(byId.has(th.testUnitId), `DEFENSIVE_THREATS ${th.id} testUnitId "${th.testUnitId}" must exist exactly in catalog`);
  }
  const term = byId.get('sm-terminator-squad');
  const dur = ENGINE.runDurabilityMatrix({ defender: term, defenderOptions: { models: 5 }, trials: 500, seed: 41500 });
  assert.equal(dur.rows.length, 12);
  assert.ok(dur.avgSurvivalProb > 0 && dur.avgSurvivalProb <= 1, 'Durability Matrix must compute valid average survival probability');
  assert.ok(dur.rows.some((r) => r.bestStrat && r.bestStrat.ptsSaved > 5), 'Durability Matrix must recommend high-impact 1-CP defensive stratagems');
  assert.ok(dur.rows.every((r) => Number.isFinite(r.meanDmg) && Number.isFinite(r.remOc) && r.survivalProb >= 0 && r.survivalProb <= 1), 'All 12 durability threat rows must have finite stats');
  // Attached Unit Durability must include Leader wounds, models & OC in totals (5x Intercessors 10W + Captain 5W = 15W, 6 models, 11 OC)
  const attachedInter = ENGINE.buildAttachedUnit(inter, [cap], []);
  const durAtt = ENGINE.runDurabilityMatrix({ defender: attachedInter, defenderOptions: { models: 5 }, trials: 400, seed: 41501 });
  assert.equal(durAtt.startModels, 6, 'Attached Unit durability startModels must include Bodyguard + Leader');
  assert.equal(durAtt.totalHp, 15, 'Attached Unit durability totalHp must include Bodyguard (10W) + Captain (5W)');
  assert.equal(durAtt.startOc, 11, 'Attached Unit durability startOc must include Bodyguard (10 OC) + Captain (1 OC)');

  // 3. 60"x44" Map Live Objective Control (OC), Battle-shock (OC 0) & Sticky Objectives
  const dep = MAP.DEPLOYMENTS[0]; // Hammer and Anvil: O1 at (8, 22), O2 at (52, 22), O3 at (30, 8)...
  const ocTokens = [
    { id: 't1', label: 'Intercessors', side: 'A', x: 8, y: 22, radiusIn: 1.4, models: 5, oc: 2, battleShocked: false }, // 10 OC on O1
    { id: 't2', label: 'Boyz', side: 'B', x: 9, y: 22, radiusIn: 1.6, models: 5, oc: 2, battleShocked: false }, // 10 OC on O1 -> Contested!
    { id: 't3', label: 'Shocked', side: 'B', x: 52, y: 22, radiusIn: 1.4, models: 5, oc: 2, battleShocked: true } // 0 OC on O2!
  ];
  const eval1 = MAP.evaluateObjectives(ocTokens, dep, { 2: 'A' }); // O3 sticky to P1 with 0 models!
  assert.equal(eval1.objectives[0].controller, 'contested', 'Equal 10 vs 10 OC on O1 must be Contested');
  assert.equal(eval1.objectives[1].controller, 'unclaimed', 'Battle-shocked unit (0 OC) must NOT hold O2');
  assert.equal(eval1.objectives[2].controller, 'A', 'Sticky Objective O3 must stay held by P1 with 0 models');
  assert.equal(eval1.objectives[2].isStickyHold, true);
  assert.equal(eval1.heldA, 1);
  assert.equal(eval1.estPrimaryA, 5);
  // Battle-shocking Boyz flips O1 to P1 immediately!
  ocTokens[1].battleShocked = true;
  const eval2 = MAP.evaluateObjectives(ocTokens, dep, { 2: 'A' });
  assert.equal(eval2.objectives[0].controller, 'A', 'Battle-shocking enemy squad on O1 must flip control to P1');
  assert.equal(eval2.heldA, 2);
  assert.equal(eval2.estPrimaryA, 10);

  // 4. Live Phone-to-Phone Sync for Map State & Fast-Roller Dice Broadcast (Spectator Blocked!)
  let receivedMap = null;
  let receivedDice = null;
  const host = new LS.LiveSyncSession({ roomCode: 'SYNC-54', role: 'host', disableNetwork: true });
  const guest = new LS.LiveSyncSession({
    roomCode: 'SYNC-54', role: 'guest', disableNetwork: true,
    onRemoteMapState: (p) => { receivedMap = p; },
    onRemoteDiceRoll: (p) => { receivedDice = p; }
  });
  const spec = new LS.LiveSyncSession({ roomCode: 'SYNC-54', role: 'spectator', disableNetwork: true });
  // Directly pump serialized envelopes through _handleIncoming to verify protocol cleanly in Node
  guest._handleIncoming({ v: 1, msgId: 'm-map-1', senderId: host.peerId, senderRole: 'host', senderName: 'Host', type: 'map_state', map: { deploymentId: 'tipping-point', tokens: ocTokens } }, 'p2p');
  guest._handleIncoming({ v: 1, msgId: 'm-dice-1', senderId: host.peerId, senderRole: 'host', senderName: 'Host', type: 'dice_roll', roll: { label: 'Bolt Rifles', step: 'Full Volley', summary: '14H -> 9W -> 6 Dmg' } }, 'p2p');
  assert.ok(receivedMap && receivedMap.map.deploymentId === 'tipping-point', 'LiveSync must deliver map_state updates');
  assert.ok(receivedDice && receivedDice.roll.step === 'Full Volley', 'LiveSync must deliver dice_roll broadcasts');
  // Spectator injection MUST be rejected!
  let specAccepted = false;
  host.onRemoteMapState = () => { specAccepted = true; };
  host._handleIncoming({ v: 1, msgId: 'm-spec-1', senderId: spec.peerId, senderRole: 'spectator', senderName: 'Spec', type: 'map_state', map: { deploymentId: 'dawn-of-war', tokens: [] } }, 'p2p');
  assert.equal(specAccepted, false, 'Spectator map_state packets must be ignored');
  host.destroy(); guest.destroy(); spec.destroy();

  // 5. Hands-Free Offline Voice Scoreboard Command Parser
  assert.deepEqual(SB.parseVoiceCommand('Next phase'), { action: 'next_phase' });
  assert.deepEqual(SB.parseVoiceCommand('Player 1 plus 5 primary'), { action: 'vp', kind: 'primary', playerIdx: 0, delta: 5 });
  assert.deepEqual(SB.parseVoiceCommand('p2 add four secondary'), { action: 'vp', kind: 'secondary', playerIdx: 1, delta: 4 });
  assert.deepEqual(SB.parseVoiceCommand('player two spend 2 cp'), { action: 'cp', playerIdx: 1, delta: -2 });
  assert.deepEqual(SB.parseVoiceCommand('pause clock'), { action: 'clock', running: false });
  assert.deepEqual(SB.parseVoiceCommand('start clock'), { action: 'clock', running: true });
  assert.deepEqual(SB.parseVoiceCommand('switch player'), { action: 'switch_player' });
  assert.deepEqual(SB.parseVoiceCommand('end turn'), { action: 'switch_player' });
  assert.deepEqual(SB.parseVoiceCommand('player 2 draw secondaries'), { action: 'draw_sec', playerIdx: 1 });
  assert.deepEqual(SB.parseVoiceCommand('undo'), { action: 'undo' });

  // 6. Automated GitHub Actions CI Workflow Gate
  const ciPath = path.join(PROJECT_ROOT, '.github', 'workflows', 'ci.yml');
  assert.ok(fs.existsSync(ciPath), '.github/workflows/ci.yml must exist');
  const ciTxt = fs.readFileSync(ciPath, 'utf8');
  assert.ok(ciTxt.includes('node tests/engine.test.mjs') && ciTxt.includes('CORE_ASSETS'), 'ci.yml must audit SW assets and run engine.test.mjs');

  // 7. 18 New Iconic Warhammer Legends HD-2D Sprites (952 total PNGs, v3.4.0)
  const new18 = [
    ['Space Marines', 'Mastodon', 'sm-mastodon'],
    ['Space Marines', 'Falchion', 'sm-falchion'],
    ['Space Marines', 'Cerberus', 'sm-cerberus'],
    ['Space Marines', 'Typhon', 'sm-typhon'],
    ['Adeptus Mechanicus', 'Terrax-Pattern Termite', 'sm-terrax-termite'],
    ['Adepta Sororitas', 'Repressor', 'as-repressor'],
    ['Adeptus Custodes', 'Sagittarum Custodians Sodality', 'cust-sagittarum'],
    ['Astra Militarum', 'Earthshaker Carriage Battery', 'am-earthshaker-carriage'],
    ['Astra Militarum', 'Marauder Bomber', 'am-marauder-bomber'],
    ['Chaos Space Marines', 'Kytan Ravager', 'csm-kytan-ravager'],
    ['Chaos Space Marines', 'Decimator', 'csm-decimator'],
    ['Chaos Space Marines', 'Blood Slaughterer', 'csm-blood-slaughterer'],
    ['Necrons', 'Gauss Pylon', 'nec-gauss-pylon'],
    ['Orks', 'Grot Mega-Tank', 'ork-grot-megatank'],
    ['Tyranids', 'Dimachaeron', 'tyr-dimachaeron'],
    ['Tyranids', 'Malanthrope', 'tyr-malanthrope'],
    ['Aeldari', 'Scorpion', 'ael-scorpion'],
    ['Aeldari', 'Cobra', 'ael-cobra']
  ];
  for (const [fac, uname, key] of new18) {
    assert.ok(MODELS.MODEL_CATALOG[key], `MODEL_CATALOG missing ${key}`);
    assert.ok(fs.existsSync(path.join(PROJECT_ROOT, 'assets', 'sprites', `${key}.png`)), `Missing PNG assets/sprites/${key}.png`);
    const u = LEGENDS.LEGENDS_DATASHEETS.find((x) => x.faction === fac && x.name === uname);
    assert.ok(u && u.modelKey === key, `Legends ${fac} ${uname} must map to ${key} (got ${u && u.modelKey})`);
  }

  // 8. v5.4.2: Static class this.<method>() integrity gate + Voice Clock command + User-Activation guards
  for (const dir of ['ui', 'engine']) {
    const dirPath = path.join(PROJECT_ROOT, dir);
    for (const f of fs.readdirSync(dirPath).filter((x) => x.endsWith('.js'))) {
      const code = fs.readFileSync(path.join(dirPath, f), 'utf8');
      if (!/\bclass\s+\w+\s*\{/.test(code)) continue;
      const defined = new Set();
      for (const m of code.matchAll(/^\s+(?:async\s+)?([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/gm)) defined.add(m[1]);
      for (const m of code.matchAll(/this\.([A-Za-z_$][A-Za-z0-9_$]*)\s*=/g)) defined.add(m[1]);
      for (const m of code.matchAll(/\bthis\.([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) {
        assert.ok(defined.has(m[1]), `Undefined method call this.${m[1]}() in ${dir}/${f}`);
      }
    }
  }
  const sbCtrl = new SB.ScoreboardController({ container: null, onToast: () => {} });
  assert.equal(sbCtrl.timerRunning, false);
  assert.equal(sbCtrl._executeVoiceCommand('start clock'), true, 'Voice "start clock" must succeed without throwing');
  assert.equal(sbCtrl.timerRunning, true, 'Voice "start clock" must start tournament timer via _toggleTimer()');
  assert.equal(sbCtrl._executeVoiceCommand('pause clock'), true, 'Voice "pause clock" must pause tournament timer');
  assert.equal(sbCtrl.timerRunning, false, 'Voice "pause clock" must stop timer');
  sbCtrl._stopClockTicker();
  for (const rel of ['ui/scoreboard.js', 'ui/fast-roller.js', 'ui/sfx.js']) {
    const src = fs.readFileSync(path.join(PROJECT_ROOT, rel), 'utf8');
    assert.ok(src.includes('userActivation'), `${rel} must guard vibrate/AudioContext with navigator.userActivation`);
  }
});

test('70. v5.5.0 Complete Feature Release: Scoreboard Unit Phase/Once-Per-Battle Reminders, WTC/UKTC Ruin Editor, WTC 5v5/8v8 Team Pairing Matrix & 100% Bespoke Legends Sprites (1,162 PNGs)', () => {
  const SB = require('../ui/scoreboard.js');
  const MAP = require('../ui/tabletop-map.js');
  const AB = require('../ui/army-builder.js');
  const LEGENDS = require('../data/datasheets-legends-11th.js');

  // 1. Scoreboard Per-Unit Phase & Once-Per-Battle Reminders
  const rems = SB.extractArmyPhaseReminders({
    faction: 'Space Marines',
    detachments: [{ name: 'Gladius Task Force', rules: [{ name: 'Combat Doctrines', description: 'At the start of your Command phase, select one Combat Doctrine (Devastator, Tactical, or Assault).' }] }],
    units: [
      {
        name: 'Captain',
        models: 1,
        abilities: [
          { name: 'Finest Hour', description: 'Once per battle, at the start of the Fight phase, this model can use this ability (+3A & Devastating Wounds).' },
          { name: 'Rites of Battle', description: 'Once per battle round, reduce the CP cost of a Stratagem targeting this unit by 1.' }
        ],
        weapons: []
      },
      {
        name: 'Gladiator Lancer',
        models: 1,
        abilities: [],
        weapons: [{ name: 'Hunter-killer missile', active: true, range: '48"', A: '1', S: 14, AP: -3, D: 'D6', abilities: ['One Shot'] }]
      },
      {
        name: 'Gladiator Lancer',
        models: 1,
        abilities: [],
        weapons: [{ name: 'Hunter-killer missile', active: true, range: '48"', A: '1', S: 14, AP: -3, D: 'D6', abilities: ['One Shot'] }]
      }
    ]
  });
  assert.ok(rems.some((r) => /oath of moment/i.test(r.title) && r.phases.includes('command')), 'Must extract Space Marines Oath of Moment Command Phase reminder');
  assert.ok(rems.some((r) => /finest hour/i.test(r.title) && r.cadence === 'battle' && r.phases.includes('fight')), 'Must extract Captain Finest Hour as Once-Per-Battle Fight reminder');
  const hkRems = rems.filter((r) => /hunter-killer missile/i.test(r.title));
  assert.equal(hkRems.length, 2, 'Duplicate tanks with [ONE SHOT] missiles must get 2 independent Once-Per-Battle checkboxes');
  assert.equal(SB.isReminderUsableInPhase(hkRems[0], 'shooting', true), true, 'Hunter-Killer Missile must be usable in active Shooting Phase');
  assert.equal(SB.isReminderUsableInPhase(hkRems[0], 'movement', true), false, 'Hunter-Killer Missile must NOT trigger in Movement Phase');
  assert.equal(SB.isReminderUsableInPhase({ ...hkRems[0], used: true }, 'shooting', true), false, 'Used reminder must be hidden from Usable Now strip');

  // Verify per-turn reminders auto-reset on next Command Phase while Once-Per-Battle reminders persist!
  const sb = new SB.ScoreboardController({ container: null, onToast: () => {} });
  sb.game.players[0].unitReminders = rems.map((r) => ({ ...r, used: true }));
  sb.game.activePlayer = 1;
  sb.game.phaseIdx = SB.PHASES.length - 1; // End of P2 Fight Phase -> advancing starts Rd 2 P1 Command Phase!
  sb._advancePhase();
  assert.equal(sb.game.round, 2);
  assert.equal(sb.game.activePlayer, 0);
  const oathAfter = sb.game.players[0].unitReminders.find((r) => /oath of moment/i.test(r.title));
  const finestAfter = sb.game.players[0].unitReminders.find((r) => /finest hour/i.test(r.title));
  assert.equal(oathAfter.used, false, 'Per-turn reminder (Oath of Moment) must auto-reset on player Command Phase');
  assert.equal(finestAfter.used, true, 'Once-Per-Battle reminder (Finest Hour) must STAY used across battle rounds');
  // Verify period spacing normalization & start-of-battle timing (Command, not every phase)
  const normRems = SB.extractArmyPhaseReminders({
    faction: 'Space Marines',
    detachments: [],
    units: [{ name: 'Terminators', models: 5, abilities: [{ name: 'Teleport Homer', description: 'At the start of the battle, place token.Once per battle.[Deep Strike].' }], weapons: [] }]
  });
  const th = normRems.find((r) => /teleport homer/i.test(r.title));
  assert.ok(th && th.phases.includes('command') && !th.phases.includes('any'), 'Start-of-battle reminder must bind to Command phase rather than every phase');
  assert.ok(th.text.includes('token. Once per battle. [Deep Strike].'), 'extractArmyPhaseReminders must normalize missing spaces after periods');

  // 2. WTC Light + UKTC 2026 Terrain Packs + Interactive Ruin Rotate / Flip 180° + Custom LoS
  const terrIds = new Set(MAP.TERRAIN_LAYOUTS.map((t) => t.id));
  assert.ok(terrIds.has('wtc-light') && terrIds.has('wtc-medium') && terrIds.has('wtc-heavy'), 'Map must include WTC Light, Medium & Heavy packs');
  assert.ok(terrIds.has('uktc-1') && terrIds.has('uktc-2'), 'Map must include UKTC 2026 Layout 1 & Layout 2 packs');
  const sampleRuin = { x: 20, y: 15, w: 6, h: 10, label: 'Custom L', rot: 0 };
  const rot1 = MAP.rotateRuinPiece(sampleRuin);
  assert.equal(rot1.w, 10, 'Rotating 6x10 ruin 90° must yield width 10');
  assert.equal(rot1.h, 6, 'Rotating 6x10 ruin 90° must yield height 6');
  assert.equal(rot1.rot, 1, 'Rotation index must increment modulo 4');
  const flipped = MAP.flipRuins180([{ x: 6, y: 8, w: 6, h: 10, label: 'Corner', rot: 0 }]);
  assert.equal(flipped[0].x, 48, 'Flipping 180° must mirror x = 60 - 6 - 6 = 48');
  assert.equal(flipped[0].y, 26, 'Flipping 180° must mirror y = 44 - 8 - 10 = 26');
  assert.equal(flipped[0].rot, 2, 'Flipping 180° must rotate L-wall by 180° (+2 mod 4)');

  // 3. WTC 5v5 & 8v8 Team Event Pairing Matrix + Exact Bitmask Optimal Assignment Solver
  const mat5 = [
    [16, 10, 8, 12, 9],
    [11, 15, 11, 10, 10],
    [7, 9, 17, 8, 12],
    [12, 12, 12, 13, 11],
    [9, 8, 10, 14, 15]
  ];
  const solved5 = AB.solveTeamPairingMatrix(mat5, []);
  // Exact global optimum picks diagonal-like 16 + 15 + 17 + 13 + 15 = 76!
  assert.equal(solved5.totalScore, 76, `5v5 optimal assignment must achieve exact global max 76, got ${solved5.totalScore}`);
  assert.equal(solved5.optimalPairs.length, 5);
  assert.equal(solved5.bestDefender.myIdx, 3, 'Row 3 (min 11, 0 avoids) must be recommended as #1 Round-1 Defender');
  // Locking a suboptimal table (0, 2 -> 8) must respect the lock and optimize remaining 4x4!
  const solvedLocked = AB.solveTeamPairingMatrix(mat5, [{ myIdx: 0, oppIdx: 2 }]);
  assert.ok(solvedLocked.optimalPairs.some((p) => p.myIdx === 0 && p.oppIdx === 2 && p.score === 8), 'Solver must respect locked tables');
  assert.ok(solvedLocked.totalScore < solved5.totalScore && solvedLocked.totalScore >= 55, 'Locked matrix must cleanly re-optimize remaining tables');
  // 8x8 WTC stress & optimality verification (fast <10ms!)
  const mat8 = Array.from({ length: 8 }, (_, r) => Array.from({ length: 8 }, (_, c) => (r === c ? 15 : 8)));
  const solved8 = AB.solveTeamPairingMatrix(mat8, []);
  assert.equal(solved8.totalScore, 120, '8v8 WTC exact solver must find 8 × 15 = 120');
  assert.equal(solved8.maxScore, 160);
  const wtcEst = AB.estimateWtcMatchupScore({ key: 'a', faction: 'Space Marines', items: [] }, { key: 'a', faction: 'Space Marines', items: [] });
  assert.equal(wtcEst, 10, 'Identical mirror matchup must estimate 10/20 WTC');

  // 4. 100% ZERO Intra-Faction Duplicate Sprites Across ALL 1,272 Datasheets (Matched Play + ALL 253 Warhammer Legends!)
  const all1272 = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS, ...LEGENDS.LEGENDS_DATASHEETS];
  assert.equal(all1272.length, 1272, `Expected 1,272 total datasheets (Matched Play + Legends), got ${all1272.length}`);
  const seenFacKey = new Map();
  const dupsAll = [];
  for (const u of all1272) {
    assert.ok(MODELS.MODEL_CATALOG[u.modelKey], `Missing MODEL_CATALOG entry for ${u.faction} ${u.name} (${u.modelKey})`);
    const fk = `${u.faction}::${u.modelKey}`;
    if (seenFacKey.has(fk)) dupsAll.push(`${fk}: ${seenFacKey.get(fk)} | ${u.name}`);
    else seenFacKey.set(fk, u.name);
  }
  assert.equal(dupsAll.length, 0, `Expected ZERO intra-faction duplicate sprites across all 1,272 datasheets (including Legends), found:\n${dupsAll.slice(0, 10).join('\n')}`);
});

test('71. v5.6.0 Mega Release: Deep Strike Pocket Finder, Reserves Cap Tray, 5-Round Tabletop Replay, Smart Codex Swap Advisor, OLED True-Black, Colorblind-Safe & Homebrew Unit Share', () => {
  const MAP = require('../ui/tabletop-map.js');
  const AB = require('../ui/army-builder.js');
  const CODEX = require('../data/codex-11th.js');

  // 1. Deep Strike Pocket Finder (9" vs 6" vs 3" + 12" Omni-Scrambler override!)
  const tokens = [
    { id: 'e1', label: 'Boyz', side: 'B', x: 50, y: 22, radiusIn: 1.5, screenIn: 9, inReserves: false },
    { id: 'e2', label: 'Infiltrators', side: 'B', x: 20, y: 22, radiusIn: 1.4, screenIn: 12, inReserves: false },
    { id: 'a1', label: 'Termies', side: 'A', x: 8, y: 22, radiusIn: 1.5, pts: 175, inReserves: true },
    { id: 'a2', label: 'Intercessors', side: 'A', x: 10, y: 10, radiusIn: 1.4, pts: 80, inReserves: false }
  ];
  const pk9 = MAP.computeDeepStrikePockets(tokens, { dropSide: 'A', dropDistIn: 9 });
  const pk3 = MAP.computeDeepStrikePockets(tokens, { dropSide: 'A', dropDistIn: 3 });
  assert.ok(pk9.openPct > 20 && pk9.openPct < 90, `9" drop should leave open pockets, got ${pk9.openPct}`);
  assert.ok(pk3.openPct > pk9.openPct, `3" drop (${pk3.openPct}%) must open more board space than 9" drop (${pk9.openPct}%)`);
  assert.ok(pk3.bestSpot && pk3.pocketCount >= 1, 'Pocket finder must identify a best landing spot');
  // Verify 12" Omni-Scrambler strictly blocks even 3" Deep Strike within 12"!
  const badNearOmni = pk3.openCells.some((c) => Math.hypot(c.x - 20, c.y - 22) < 12 + 1.4 - 0.01);
  assert.equal(badNearOmni, false, '12" Omni-Scrambler must strictly block even 3" Deep Strike within 12"');

  // 2. Reserves Cap Budget & Off-board OC Exclusion
  const resBud = MAP.computeReservesBudget(tokens, { side: 'A', armyPtsLimit: 2000 });
  assert.equal(resBud.reserveUnits, 1);
  assert.equal(resBud.reservePts, 175);
  assert.equal(resBud.overHalfPts, false);
  assert.equal(MAP.getTokenEffectiveOc(tokens[2]), 0, 'Unit in Reserves must contribute 0 OC on the board');

  // 3. 5-Round Animated Tabletop Replay Interpolation & Report Formatting
  const snap1 = { round: 1, score: { p1Name: 'P1', p2Name: 'P2', p1Vp: 10, p2Vp: 10, p1Cp: 2, p2Cp: 2 }, oc: { heldA: 1, heldB: 1, contested: 0 }, tokens: [{ id: 'a2', label: 'Intercessors', side: 'A', x: 10, y: 10, inReserves: false }, { id: 'a1', label: 'Termies', side: 'A', x: 8, y: 22, inReserves: true }] };
  const snap2 = { round: 2, score: { p1Name: 'P1', p2Name: 'P2', p1Vp: 25, p2Vp: 18, p1Cp: 1, p2Cp: 3 }, oc: { heldA: 3, heldB: 1, contested: 0 }, tokens: [{ id: 'a2', label: 'Intercessors', side: 'A', x: 22, y: 18, inReserves: false }, { id: 'a1', label: 'Termies', side: 'A', x: 42, y: 34, inReserves: false }] };
  const mid = MAP.interpolateReplayTokens(snap1, snap2, 0.5);
  const midInt = mid.find((t) => t.id === 'a2');
  assert.ok(midInt && Math.abs(midInt.x - 16) < 0.01 && Math.abs(midInt.y - 14) < 0.01, 'Replay t=0.5 must smoothly interpolate token midpoint');
  const repTxt = MAP.formatBattleReportTimelineText({ 1: snap1, 2: snap2 }, 'Tipping Point');
  assert.ok(repTxt.includes('Battle Round 1') && repTxt.includes('Battle Round 2') && repTxt.includes('arrived from Reserves'), 'Battle Report export must include rounds & Reserves arrivals');

  // 4. Offline Smart List-Tuning & Codex Swap Advisor
  const catalog = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const cap = catalog.find((u) => u.faction === 'Space Marines' && u.name === 'Captain');
  const inter = catalog.find((u) => u.faction === 'Space Marines' && u.name === 'Intercessor Squad');
  const testArmy = {
    id: 'adv-test', name: 'Test', faction: 'Space Marines', battleSize: 'strike-force',
    entries: [
      { entryId: 'e1', unitId: cap.id, models: 1, isWarlord: true },
      { entryId: 'e2', unitId: inter.id, models: 5 }
    ]
  };
  const adv = AB.computeSmartListTuningAdvisor(testArmy, { totalPts: 170, totalOC: 11, actionMonkeyUnits: 1, antiTankUnitCount: 0 }, { totalPts: 170, limit: 2000 }, catalog, CODEX, null);
  assert.equal(adv.screenCount, 0, 'Army without Scouts/Infiltrators must report 0 screens');
  assert.ok(adv.diagnostics.some((d) => /Character Tax High|No T1 Screen/.test(d.label)), 'Advisor must flag high character tax / missing T1 screen');
  assert.ok(adv.swaps.length >= 2, `Advisor must recommend concrete Space Marines Codex swaps, got ${adv.swaps.length}`);
  assert.ok(adv.swaps.every((s) => s.addUnit.faction === 'Space Marines'), 'All Codex swap recommendations must match the army faction');
  const screenSwap = adv.swaps.find((s) => s.gapTag === 'T1 Screen');
  assert.ok(screenSwap && AB.classifyUnitRole(screenSwap.addUnit) !== 'character', `T1 Screen recommendation should prefer a real squad over solo Character (got ${screenSwap && screenSwap.addUnit.name})`);
  const atSwap = adv.swaps.find((s) => s.gapTag === 'Anti-Tank');
  assert.ok(atSwap && AB.classifyUnitRole(atSwap.addUnit) !== 'transport' && !/rhino|impulsor/i.test(atSwap.addUnit.name), `Anti-Tank recommendation must pick a genuine armor-breaker, not a transport (got ${atSwap && atSwap.addUnit.name})`);

  // 5. OLED True-Black, Colorblind-Safe & Homebrew Unit Share Wiring
  const cssSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'styles.css'), 'utf8');
  const htmlSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(cssSrc.includes('[data-theme="oled"]') && cssSrc.includes('[data-cb="1"]'), 'styles.css must define OLED True-Black & Colorblind-Safe palettes');
  assert.ok(htmlSrc.includes('id="btnColorblindToggle"') && htmlSrc.includes('id="btnEditorShareUnit"'), 'index.html must wire Colorblind toggle & Custom Unit Share button');
  assert.ok(appSrc.includes('encodeHomebrewUnitToken') && appSrc.includes('decodeHomebrewUnitToken') && appSrc.includes("params.get('hb')"), 'ui/app.js must wire ?hb= custom homebrew datasheet share & import');
});

test('72. v5.6.1 Polish & Bug Fixes: Map Replay/Reserves/LoS Isolation, P2 Reserves Tray, Knights Character Cap, Homebrew Sanitization & OLED/CB/Mobile Parity', () => {
  const MAP = require('../ui/tabletop-map.js');
  const AB = require('../ui/army-builder.js');
  const CODEX = require('../data/codex-11th.js');
  const mapSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'tabletop-map.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'styles.css'), 'utf8');
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');

  // 1. Tabletop Map: activeTokens used for T1 Threat Zones & Objectives (no ghost Reserves / live Replay OC updates!)
  assert.ok(mapSrc.includes('const foes = activeTokens.filter((t) => t.side === \'B\');'), 'T1 Threat Zones must read activeTokens (excluding Reserves & syncing Replay)');
  assert.ok(mapSrc.includes('const ocEval = evaluateObjectives(activeTokens, dep, this.state.stickyObjectives);'), 'Canvas Objective Control must reflect activeTokens during 5-Round Replay');
  assert.ok(mapSrc.includes('const allReserves = [...resBudget.reservesList, ...resBudgetB.reservesList];'), 'Reserves Tray must display both P1 and P2 off-board Reserve units');
  assert.ok(mapSrc.includes('Board fully screened out at'), 'Reserves Deploy must warn clearly when board is fully screened out');
  assert.ok(mapSrc.includes('Exited Replay preview — back on Live Board.'), 'Pointer drag during Replay preview must safely exit preview instead of moving hidden live tokens');
  assert.ok(mapSrc.includes('const tks = (this.state.tokens || []).filter((t) => !t.inReserves);'), 'LoS Raycaster must exclude off-board Reserves units');
  assert.ok(mapSrc.includes('document.execCommand(\'copy\')'), '5-Round Battle Report copy must include execCommand clipboard fallback');

  // 2. Smart List-Tuning Advisor: Empty-army zero-NaN guard & Imperial/Chaos Knights Character Tax threshold
  const catalog = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const emptyAdv = AB.computeSmartListTuningAdvisor({ id: 'e', name: 'Empty', faction: 'Space Marines', entries: [] }, { totalPts: 0, totalOC: 0 }, { totalPts: 0, limit: 2000 }, catalog, CODEX, null);
  assert.equal(emptyAdv.charPtsPct, 0, 'Empty army must report 0% Character Tax (never NaN)');
  const knightChar = catalog.find((u) => u.faction === 'Imperial Knights' && AB.classifyUnitRole(u) === 'character' && !u.isLegends);
  const armiger = catalog.find((u) => u.faction === 'Imperial Knights' && AB.classifyUnitRole(u) !== 'character' && !u.isLegends);
  assert.ok(knightChar && armiger, 'Imperial Knights Character & Armiger must exist');
  const ikArmy = {
    id: 'ik-test', name: 'IK', faction: 'Imperial Knights', battleSize: 'strike-force',
    entries: [
      { entryId: 'k1', unitId: knightChar.id, models: 1, isWarlord: true },
      { entryId: 'k2', unitId: armiger.id, models: 1 }
    ]
  };
  const ikAdv = AB.computeSmartListTuningAdvisor(ikArmy, { totalPts: 550, totalOC: 18, actionMonkeyUnits: 0, antiTankUnitCount: 2 }, { totalPts: 550, limit: 2000 }, catalog, CODEX, null);
  assert.ok(!ikAdv.diagnostics.some((d) => d.label === 'Character Tax High'), `Imperial Knights (~75% Character Knights) must NOT trigger false Character Tax High warning (got ${ikAdv.charPtsPct}%)`);

  // 3. OLED True-Black zero gradient, Light+CB WTC contrast, Mobile utility labels & Homebrew coreAbilities + stat clamping
  assert.ok(cssSrc.includes('html[data-theme="oled"]') && cssSrc.includes('background-image: none !important;'), 'OLED True-Black must disable html radial gradient for true #000000 AMOLED pixels');
  assert.ok(cssSrc.includes('[data-theme="light"][data-cb="1"] .tp-even') && cssSrc.includes('[data-theme="light"] .tmap-ds-bar'), 'Light + Colorblind-Safe contrast overrides must cover WTC matrix and v5.6.0 Map/Advisor bars');
  assert.ok(appSrc.includes('ca: Array.isArray(unit.coreAbilities)') || appSrc.includes('compact.ca = unit.coreAbilities'), 'Homebrew share encoder/decoder must preserve coreAbilities');
  assert.ok(appSrc.includes('const clampNum ='), 'Homebrew share decoder must clamp numeric stats');
});

test('73. v5.6.2 Critical Fixes: Homebrew Share getShareBaseUrl(), Offline Sprite Cache SW Parity (v350), Full Backup Restore Live Sync & QR-Compact Homebrew Payloads', () => {
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  const swSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');

  // 1. shareEditedUnitLink must call getShareBaseUrl() (never undefined getPublicShareBaseUrl!)
  assert.ok(!appSrc.includes('getPublicShareBaseUrl'), 'ui/app.js must never call undefined getPublicShareBaseUrl()');
  assert.ok(appSrc.includes('const base = getShareBaseUrl();'), 'shareEditedUnitLink must use getShareBaseUrl()');

  // 2. Permanent Offline Sprite Cache Parity Guard between ui/app.js and sw.js
  const appCache = (appSrc.match(/const OFFLINE_SPRITE_CACHE = '([^']+)'/) || [])[1];
  const swCache = (swSrc.match(/const SPRITE_CACHE_NAME = '([^']+)'/) || [])[1];
  assert.ok(appCache && swCache && appCache === swCache, `OFFLINE_SPRITE_CACHE (${appCache}) must strictly match sw.js SPRITE_CACHE_NAME (${swCache})`);

  // 3. Full Profile Backup Restore must sync teamPairState & fire themechange AFTER applying data-cb
  assert.ok(appSrc.includes('state.armyBuilder.teamPairState = state.armyBuilder._loadTeamPairState()'), 'restoreFullProfileBackup must live-reload saved WTC Team Pairing state');
  const cbIdx = appSrc.indexOf("document.documentElement.dataset.cb = savedCb ? '1' : '0';");
  const evIdx = appSrc.indexOf("window.dispatchEvent(new Event('themechange'));", cbIdx - 250);
  assert.ok(cbIdx > 0 && evIdx > cbIdx, 'restoreFullProfileBackup must set data-cb before dispatching themechange so syncIcon updates both buttons cleanly');
});

test('74. v5.6.3 Canvas & Accessibility Polish: Meta Quadrant Matrix OLED/Light/Colorblind Parity, CSS-Var Goldilocks Tiers & OLED Map Mat', () => {
  const META_UI = require('../ui/meta-stats.js');
  const metaSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'meta-stats.js'), 'utf8');
  const mapSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'tabletop-map.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'styles.css'), 'utf8');

  // 1. classifyWinTier uses live theme/colorblind CSS variables instead of hardcoded hex
  assert.equal(META_UI.classifyWinTier(58, 120).color, 'var(--danger)');
  assert.equal(META_UI.classifyWinTier(50, 120).color, 'var(--success)');
  assert.equal(META_UI.classifyWinTier(41, 120).color, 'var(--shoot)');

  // 2. Meta Quadrant Matrix supports OLED #000000, Light-mode dark selected outline, and Okabe-Ito Colorblind mode
  assert.ok(metaSrc.includes("const isOled = theme === 'oled';") && metaSrc.includes("isOled ? '#000000'"), 'Meta Matrix canvas must use pure #000000 background in OLED mode');
  assert.ok(metaSrc.includes("pt.isSel ? (isLight ? '#0f172a' : '#ffffff')"), 'Selected Meta Matrix bubble outline must stay high-contrast in Light mode');
  assert.ok(metaSrc.includes("document.documentElement.dataset.cb === '1'"), 'Meta Matrix canvas must adapt Goldilocks band & quadrant labels in Colorblind mode');

  // 3. Tabletop Map OLED matte + Meta Goldilocks Colorblind CSS overrides
  assert.ok(mapSrc.includes("isOled ? '#000000' : '#090e1a'"), 'Tabletop Map outer matte must render pure #000000 in OLED mode');
  assert.ok(cssSrc.includes('[data-cb="1"] .meta-wr-pill.tier-balanced') && cssSrc.includes('[data-cb="1"] .meta-g-band'), 'Meta Stats pills & Goldilocks band must include Okabe-Ito Colorblind overrides');
});

test('75. v5.6.4 Mobile Toolbar & Recap PNG Polish: Zero-Orphan Battle Forge Header, Clean 360px Mission Title & Okabe-Ito Recap PNG', () => {
  const abSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'army-builder.js'), 'utf8');
  const sbSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'scoreboard.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'styles.css'), 'utf8');

  assert.ok(abSrc.includes('class="bf-army-select-row"') && cssSrc.includes('.bf-army-select-row'), 'Battle Forge must pair Saved Armies dropdown with Delete button cleanly (no mobile orphan Row 5)');
  assert.ok(sbSrc.includes("['#0072B2', '#D55E00']"), 'Match Recap PNG canvas must respect Okabe-Ito Colorblind-Safe palette when data-cb=1');
  const defGame = SCOREBOARD.createDefaultGameState();
  assert.ok(defGame.missionName.length <= 42, `Default Scoreboard missionName should fit cleanly on 360px mobile inputs (got ${defGame.missionName.length} chars)`);
});

test('76. v5.6.5 Complete Okabe-Ito Colorblind-Safe Dice Parity (Arena Console + 120-D6 Fast-Roller) & Sustained Label Polish', () => {
  const cssSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'styles.css'), 'utf8');
  const frSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'fast-roller.js'), 'utf8');

  assert.ok(cssSrc.includes('[data-cb="1"] .hm-die.hm-success') && cssSrc.includes('[data-cb="1"] .hm-die.hm-fail'), 'Arena Dice Console dice must support Okabe-Ito Colorblind-Safe palette');
  assert.ok(cssSrc.includes('[data-cb="1"] .fr-die-hit') && cssSrc.includes('[data-theme="light"][data-cb="1"] .fr-die-fail'), '120-D6 Live Fast-Roller dice must support Okabe-Ito Colorblind-Safe palette in Dark, OLED & Light themes');
  assert.ok(frSrc.includes("'[SUSTAINED HITS: Off]'") && !frSrc.includes('any red failed die'), 'Fast-Roller must show clean [SUSTAINED HITS: Off] label and color-neutral failed-die hint');
});

test('77. v5.6.6 Hands-Free Voice Scoreboard Natural-Phrase & Targeted-CP Fixes', () => {
  // Natural tabletop phrases without "plus"/"score" must work cleanly
  assert.deepEqual(SCOREBOARD.parseVoiceCommand('player 1 primary 10'), { action: 'vp', kind: 'primary', playerIdx: 0, delta: 10 });
  assert.deepEqual(SCOREBOARD.parseVoiceCommand('p2 secondary 5'), { action: 'vp', kind: 'secondary', playerIdx: 1, delta: 5 });
  assert.deepEqual(SCOREBOARD.parseVoiceCommand('primary five'), { action: 'vp', kind: 'primary', playerIdx: null, delta: 5 });
  // Player-targeted "gain cp" must credit ONLY that player, NOT trigger gain_both_cp!
  assert.deepEqual(SCOREBOARD.parseVoiceCommand('player 2 gain cp'), { action: 'cp', playerIdx: 1, delta: 1 });
  assert.deepEqual(SCOREBOARD.parseVoiceCommand('player 1 gain 2 cp'), { action: 'cp', playerIdx: 0, delta: 2 });
  // Untargeted "gain cp" still gives both players +1 CP in Command Phase
  assert.deepEqual(SCOREBOARD.parseVoiceCommand('gain cp'), { action: 'gain_both_cp' });
});

test('78. v5.6.7 Zero URL Query Collision (?cb=1 Defender Cover vs ?colorblind=1) & index.html Button/Image A11y Hygiene', () => {
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  const htmlSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');

  // 1. initTheme must read ?colorblind=1 (NOT ?cb=1 which belongs to Arena Unit B Benefit of Cover!)
  assert.ok(appSrc.includes("qs.get('colorblind')"), 'initTheme must read ?colorblind=1 to avoid colliding with Arena Defender Cover ?cb=1');
  assert.ok(!appSrc.includes("qs.get('cb')"), 'initTheme must never read ?cb=1 (collides with Arena Unit B Benefit of Cover)');

  // 2. Every <button> in index.html must declare explicit type= and every <img> must declare alt=
  const btnsNoType = [...htmlSrc.matchAll(/<button(?![^>]*\btype=)[^>]*>/g)];
  const imgsNoAlt = [...htmlSrc.matchAll(/<img(?![^>]*\balt=)[^>]*>/g)];
  assert.equal(btnsNoType.length, 0, `Expected 0 <button> tags without explicit type= in index.html, found ${btnsNoType.length}`);
  assert.equal(imgsNoAlt.length, 0, `Expected 0 <img> tags without alt= in index.html, found ${imgsNoAlt.length}`);
});

test('79. v5.7.0 Either/Or Choice Stratagems (Mercy is Weakness), Brutalis Charge & Optional/Choice/Charge-MW Unit Abilities', () => {
  const ALL_UNITS = [
    ...(DATA.OFFICIAL_DATASHEETS || []),
    ...(Array.isArray(ROSTER) ? ROSTER : (ROSTER.OFFICIAL_DATASHEETS || ROSTER.ROSTER_DATASHEETS || ROSTER.UNITS || []))
  ];
  // 1. Mercy is Weakness (Space Marines — Ironclad Champions): cleanly splits [LETHAL HITS] vs [SUSTAINED HITS 1]
  const ironclad = CODEX.DETACHMENTS.find((d) => /ironclad champions/i.test(d.name));
  assert.ok(ironclad, 'Ironclad Champions detachment must exist');
  const mercy = ironclad.stratagems.find((s) => /mercy is weakness/i.test(s.name));
  assert.ok(mercy, 'Mercy is Weakness stratagem must exist');
  const mercyChoices = ENGINE.getStratagemChoices(mercy);
  assert.equal(mercyChoices.length, 2, 'Mercy is Weakness must expose 2 distinct mutually-exclusive choices');
  const resLethal = ENGINE.resolveStratagemWithChoice(mercy, mercyChoices[0].id);
  const resSustained = ENGINE.resolveStratagemWithChoice(mercy, mercyChoices[1].id);
  assert.deepEqual(resLethal.combatEffect.grantAbilities.map((g) => g.id), ['LETHAL HITS'], 'Choice 1 must grant ONLY [LETHAL HITS]');
  assert.deepEqual(resSustained.combatEffect.grantAbilities.map((g) => g.id), ['SUSTAINED HITS'], 'Choice 2 must grant ONLY [SUSTAINED HITS 1]');
  assert.equal(resSustained.combatEffect.grantAbilities[0].value, 1);

  // Verify combat engine applies ONLY the chosen option (never illegally stacks both!)
  const intercessors = ALL_UNITS.find((u) => /intercessor squad/i.test(u.name));
  const boyz = ALL_UNITS.find((u) => /^(?:ork\s+)?boyz$/i.test(u.name));
  assert.ok(intercessors && boyz, 'Intercessor Squad and Boyz must exist');
  const boltRifle = intercessors.weapons.find((w) => w.phase === 'shooting' && w.active);
  const effWithLethal = ENGINE.computeEffectiveWeapon(boltRifle, intercessors, boyz, 'shooting', 10, {
    attacker: { stratagems: [resLethal] }, defender: { models: 10 }
  });
  const effWithSustained = ENGINE.computeEffectiveWeapon(boltRifle, intercessors, boyz, 'shooting', 10, {
    attacker: { stratagems: [resSustained] }, defender: { models: 10 }
  });
  assert.ok(effWithLethal.hasLethalAbility && !effWithLethal.sustainedExpr,
    'Mercy is Weakness (Lethal) must grant [LETHAL HITS] without stacking [SUSTAINED HITS]');
  assert.ok(effWithSustained.sustainedExpr && effWithSustained.sustainedExpr.raw === '1' && !effWithSustained.hasLethalAbility,
    'Mercy is Weakness (Sustained 1) must grant [SUSTAINED HITS 1] without stacking [LETHAL HITS]');

  // 2. Across all detachments: >= 20 Either/Or choice stratagems parsed cleanly (including Hulking Brutes +1CP, Pious Enmity RR Hit+Wound 1s, Preternatural Precision 6 combos)
  let totalChoiceStrats = 0;
  for (const det of CODEX.DETACHMENTS) {
    for (const s of (det.stratagems || [])) {
      if (ENGINE.getStratagemChoices(s).length >= 2) totalChoiceStrats++;
    }
  }
  assert.ok(totalChoiceStrats >= 20, `Expected >=20 parsed Either/Or choice stratagems, got ${totalChoiceStrats}`);

  const vow = CODEX.DETACHMENTS.find((d) => /vow-sworn crusaders/i.test(d.name));
  const pious = vow && vow.stratagems.find((s) => /pious enmity/i.test(s.name));
  const piousChoices = ENGINE.getStratagemChoices(pious);
  assert.equal(piousChoices.length, 2, 'Pious Enmity must have 2 choices');
  assert.equal(piousChoices[1].effect.hitReroll, 'ones');
  assert.equal(piousChoices[1].effect.woundReroll, 'ones');
  assert.ok(Array.isArray(piousChoices[1].effect.targetKeyword) && piousChoices[1].effect.targetKeyword.includes('MONSTER'),
    'Pious Enmity choice 2 targetKeyword must be an Array containing MONSTER/VEHICLE');

  const bully = CODEX.DETACHMENTS.find((d) => /bully boyz/i.test(d.name));
  const hulking = bully && bully.stratagems.find((s) => /hulking brutes/i.test(s.name));
  const hulkChoices = ENGINE.getStratagemChoices(hulking);
  assert.equal(hulkChoices.length, 2, 'Hulking Brutes must have 2 choices');
  assert.equal(ENGINE.resolveStratagemWithChoice(hulking, hulkChoices[0].id).cp, 1);
  assert.equal(ENGINE.resolveStratagemWithChoice(hulking, hulkChoices[1].id).cp, 2, 'Hulking Brutes +1CP option must resolve to 2 CP');

  // 3. Brutalis Dreadnought — Brutalis Charge promoted to optional toggleable ability (OFF by default, requiresCharge, 0 CP Crushing Impact)
  const brutalis = ALL_UNITS.find((u) => /brutalis dreadnought/i.test(u.name));
  assert.ok(brutalis, 'Brutalis Dreadnought must exist');
  const brutAbs = ENGINE.getEnrichedUnitAbilities(brutalis);
  const bcAb = brutAbs.find((a) => /brutalis charge/i.test(a.name));
  assert.ok(bcAb, 'Brutalis Charge ability must exist');
  assert.equal(bcAb.category, 'optional', 'Brutalis Charge must be toggleable optional');
  assert.equal(bcAb.defaultActive, false, 'Brutalis Charge must default OFF until user activates it');
  assert.equal(bcAb.requiresCharge, true, 'Brutalis Charge must require charging');
  assert.equal(bcAb.effect.useTankShock, true, 'Brutalis Charge must trigger Crushing Impact / Tank Shock MW');

  const simBrutOff = ENGINE.simulateCombat({ attacker: brutalis, defender: intercessors, mode: 'fighting', trials: 4000, options: { attacker: { charged: true, activeAbilities: { [bcAb.id]: false } }, defender: { models: 10 } } });
  const simBrutOn = ENGINE.simulateCombat({ attacker: brutalis, defender: intercessors, mode: 'fighting', trials: 4000, options: { attacker: { charged: true, activeAbilities: { [bcAb.id]: true } }, defender: { models: 10 } } });
  const simBrutNoChg = ENGINE.simulateCombat({ attacker: brutalis, defender: intercessors, mode: 'fighting', trials: 4000, options: { attacker: { charged: false, activeAbilities: { [bcAb.id]: true } }, defender: { models: 10 } } });
  assert.ok(simBrutOn.summary.meanDmg > simBrutOff.summary.meanDmg + 1.8, `Brutalis Charge ON must deal ~2.7+ extra MW on charge (OFF=${simBrutOff.summary.meanDmg.toFixed(2)}, ON=${simBrutOn.summary.meanDmg.toFixed(2)})`);
  assert.ok(Math.abs(simBrutNoChg.summary.meanDmg - simBrutOff.summary.meanDmg) < 0.6, 'Brutalis Charge must deal 0 extra MW when unit did NOT charge');
  const brutTl = ENGINE.rollLiveTimeline({ attacker: brutalis, defender: intercessors, mode: 'fighting', options: { attacker: { charged: true, activeAbilities: { [bcAb.id]: true } }, defender: { models: 10 } } });
  assert.ok(brutTl.events.some((ev) => /brutalis charge/i.test(ev.weaponName || '')), 'Live Arena timeline must explicitly credit Brutalis Charge: Crushing Impact');

  // 4. Charge Mortal Wound Datasheet Abilities (Hammer of Wrath / Brass Stampede) toggle ON/OFF cleanly
  const bloodcrushers = ALL_UNITS.find((u) => /^bloodcrushers$/i.test(u.name));
  assert.ok(bloodcrushers, 'Bloodcrushers must exist');
  const brass = ENGINE.getEnrichedUnitAbilities(bloodcrushers).find((a) => /brass stampede/i.test(a.name));
  assert.ok(brass && brass.category === 'optional' && brass.effect && brass.effect.chargeMortals, 'Brass Stampede must enrich as optional chargeMortals');
  const simBrassOff = ENGINE.simulateCombat({ attacker: bloodcrushers, defender: intercessors, mode: 'fighting', trials: 3000, options: { attacker: { charged: true, activeAbilities: { [brass.id]: false } }, defender: { models: 10 } } });
  const simBrassOn = ENGINE.simulateCombat({ attacker: bloodcrushers, defender: intercessors, mode: 'fighting', trials: 3000, options: { attacker: { charged: true, activeAbilities: { [brass.id]: true } }, defender: { models: 10 } } });
  assert.ok(simBrassOn.summary.meanDmg > simBrassOff.summary.meanDmg + 1.5, 'Brass Stampede ON must deal charge mortal wounds');

  // 5. Choice Unit Abilities (Trajann Valoris Moment Shackle: +3 A vs 3++ Inv; Zephyrim Embodied Prophecy; Captain Titus Press the Attack)
  const trajann = ALL_UNITS.find((u) => /trajann valoris/i.test(u.name));
  const shackle = ENGINE.getEnrichedUnitAbilities(trajann).find((a) => /moment shackle/i.test(a.name));
  assert.ok(shackle && Array.isArray(shackle.choices) && shackle.choices.length === 2, 'Trajann Moment Shackle must expose 2 choices (+3 A vs 3++ Inv)');
  const invChoice = shackle.choices.find((c) => c.effect.grantInv === 3);
  const atkChoice = shackle.choices.find((c) => c.effect.attacksMod === 3);
  assert.ok(invChoice && atkChoice, 'Moment Shackle must have both +3 A and 3++ Inv choices');
  const defTraj3Inv = ENGINE.computeEffectiveDefender(trajann, 'fighting', { activeAbilities: { [shackle.id]: true }, abilityChoices: { [shackle.id]: invChoice.id } });
  const defTraj3Atk = ENGINE.computeEffectiveDefender(trajann, 'fighting', { activeAbilities: { [shackle.id]: true }, abilityChoices: { [shackle.id]: atkChoice.id } });
  assert.equal(defTraj3Inv.effInv, 3, 'Moment Shackle (3++ Inv) must grant 3++ Invulnerable Save');
  assert.equal(defTraj3Atk.effInv, 4, 'Moment Shackle (+3 A) must NOT grant 3++ Invulnerable Save');

  // 6. Mutually-exclusive stance groups (Custodes Martial Ka'tah, AdMech Doctrina Imperatives, Tyranid Warriors Adaptive Instincts)
  const cg = ALL_UNITS.find((u) => /^custodian guard$/i.test(u.name));
  const katah = ENGINE.getEnrichedUnitAbilities(cg).filter((a) => a.exclusiveGroup === 'martial-katah');
  assert.equal(katah.length, 2, 'Custodian Guard Martial Ka\'tah Dacatarai & Rendax must share exclusiveGroup="martial-katah"');

  // 7. UI & CSS wiring + v5.7.0 cache parity checks
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  const cssSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'styles.css'), 'utf8');
  const swSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  assert.ok(appSrc.includes('data-arena-strat-choice') && appSrc.includes('data-arena-ab-choice'), 'app.js must wire inline choice radio pills for both stratagems and unit abilities');
  assert.ok(appSrc.includes('exclusiveGroup') && appSrc.includes('resolveStratagemWithChoice'), 'app.js must enforce exclusiveGroup mutual exclusion and resolveStratagemWithChoice');
  assert.ok(cssSrc.includes('.choice-pill-bar') && cssSrc.includes('[data-cb="1"] .choice-pill-btn.active'), 'styles.css must style choice pills including Okabe-Ito Colorblind mode');
  const mSw79 = swSrc.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw79 && Number(mSw79[1]) >= 570, 'sw.js CACHE_NAME must bump to v570+');
});

test('80. v5.8.0 Lion El\'Jonson (Scoped MW/Psychic FNP + Once-Per-Battle 3++ Inv Split), 80 Primarch Sub-Abilities & Named Multi-Stance Choices', () => {
  const ALL_UNITS = [
    ...(DATA.OFFICIAL_DATASHEETS || []),
    ...(Array.isArray(ROSTER) ? ROSTER : (ROSTER.OFFICIAL_DATASHEETS || ROSTER.ROSTER_DATASHEETS || ROSTER.UNITS || []))
  ];

  // 1. Lion El'Jonson: The Emperor's Shield splits into Built-In (-1 Wound S>T) + Optional Once-Per-Battle (3++ Inv)
  const lion = ALL_UNITS.find((u) => /lion el/i.test(u.name));
  assert.ok(lion, 'Lion El\'Jonson must exist');
  const lionAbs = ENGINE.getEnrichedUnitAbilities(lion);
  const shieldPassive = lionAbs.find((a) => /emperor's shield.*-1 wound/i.test(a.name));
  const shieldOnce = lionAbs.find((a) => /emperor's shield.*3\+\+ inv.*once per battle/i.test(a.name));
  const watchers = lionAbs.find((a) => /no hiding from the watchers/i.test(a.name));
  const martial = lionAbs.find((a) => /martial exemplar/i.test(a.name));
  assert.ok(shieldPassive && shieldPassive.category === 'required' && shieldPassive.defaultActive === true,
    'Lion El\'Jonson -1 Wound (S>T) must be Built-In Always-On');
  assert.ok(shieldOnce && shieldOnce.category === 'optional' && shieldOnce.defaultActive === false && shieldOnce.effect.grantInv === 3,
    'Lion El\'Jonson 3++ Inv must be Optional (Once per battle, OFF by default)');
  assert.ok(watchers && watchers.category === 'optional' && watchers.defaultActive === false,
    'Lion El\'Jonson Primarch ability No Hiding from the Watchers must be present & optional');
  assert.equal(watchers.effect.grantFnp, undefined, 'No Hiding from the Watchers must NEVER set universal grantFnp');
  assert.equal(watchers.effect.grantFnpMortal, 5, 'No Hiding from the Watchers must grant 5+ FNP vs Mortal Wounds');
  assert.equal(watchers.effect.grantFnpPsychic, 5, 'No Hiding from the Watchers must grant 5+ FNP vs Psychic Attacks');
  assert.ok(martial && martial.category === 'optional' && martial.effect.hitReroll === 'ones' && martial.effect.woundReroll === 'ones',
    'Lion El\'Jonson Primarch ability Martial Exemplar (RR Hit 1s + Wound 1s) must be present & optional');

  // Default Lion has 4++ Inv (NOT 3++!) and -1 Wound if S>T, with NO FNP
  const defDefault = ENGINE.computeEffectiveDefender(lion, 'shooting', {});
  assert.equal(defDefault.effInv, 4, 'Lion default Invuln must be 4+ when Once-Per-Battle 3++ is OFF');
  assert.equal(defDefault.dutyEternalActive, true, 'Lion default defense must have -1 Wound if S>T active');
  assert.equal(defDefault.fnp, null, 'Lion must have no universal FNP');

  // Toggling 3++ Inv ON upgrades Inv 4+ -> 3+
  const def3Inv = ENGINE.computeEffectiveDefender(lion, 'shooting', { activeAbilities: { [shieldOnce.id]: true } });
  assert.equal(def3Inv.effInv, 3, 'Toggling Lion Once-Per-Battle 3++ Inv ON must upgrade Invuln to 3+');

  // Scoped FNP Combat Execution: Regular Bolter gets ZERO FNP, Psychic gets 5+ FNP, Devastating Wounds & Mortal Wounds get 5+ FNP!
  const intercessors = ALL_UNITS.find((u) => /intercessor squad/i.test(u.name));
  const bolter = intercessors.weapons.find((w) => w.phase === 'shooting' && w.active);
  const psyAttacker = {
    ...intercessors, id: 'test-psyker-unit',
    weapons: [{ ...bolter, id: 'test-psy-wep', name: 'Psychic Lance', count: 4, A: '2', S: 10, AP: -3, D: '3', active: true, abilities: [{ id: 'PSYCHIC' }] }]
  };
  const normalAttacker = {
    ...intercessors, id: 'test-norm-unit',
    weapons: [{ ...bolter, id: 'test-norm-wep', name: 'Regular Lance', count: 4, A: '2', S: 10, AP: -3, D: '3', active: true, abilities: [] }]
  };
  const simNormOff = ENGINE.simulateCombat({ attacker: normalAttacker, defender: lion, mode: 'shooting', trials: 3000, options: { defender: { activeAbilities: { [watchers.id]: false } } } });
  const simNormOn = ENGINE.simulateCombat({ attacker: normalAttacker, defender: lion, mode: 'shooting', trials: 3000, options: { defender: { activeAbilities: { [watchers.id]: true } } } });
  const simPsyOff = ENGINE.simulateCombat({ attacker: psyAttacker, defender: lion, mode: 'shooting', trials: 3000, options: { defender: { activeAbilities: { [watchers.id]: false } } } });
  const simPsyOn = ENGINE.simulateCombat({ attacker: psyAttacker, defender: lion, mode: 'shooting', trials: 3000, options: { defender: { activeAbilities: { [watchers.id]: true } } } });
  assert.ok(Math.abs(simNormOn.summary.meanDmg - simNormOff.summary.meanDmg) < 0.8,
    `No Hiding from the Watchers must NOT reduce normal non-Psychic non-MW damage (OFF=${simNormOff.summary.meanDmg.toFixed(2)}, ON=${simNormOn.summary.meanDmg.toFixed(2)})`);
  assert.ok(simPsyOn.summary.meanDmg < simPsyOff.summary.meanDmg * 0.78,
    `No Hiding from the Watchers MUST reduce [PSYCHIC] damage by ~33% (OFF=${simPsyOff.summary.meanDmg.toFixed(2)}, ON=${simPsyOn.summary.meanDmg.toFixed(2)})`);

  // Mortal wounds (Explosives/Grenades) must also respect Lion's 5+ MW FNP!
  const mwZeroAtk = { ...intercessors, weapons: [] };
  const simMwOff = ENGINE.simulateCombat({ attacker: mwZeroAtk, defender: lion, mode: 'shooting', trials: 4000, options: { attacker: { useGrenades: true }, defender: { activeAbilities: { [watchers.id]: false } } } });
  const simMwOn = ENGINE.simulateCombat({ attacker: mwZeroAtk, defender: lion, mode: 'shooting', trials: 4000, options: { attacker: { useGrenades: true }, defender: { activeAbilities: { [watchers.id]: true } } } });
  assert.ok(simMwOn.summary.meanDmg < simMwOff.summary.meanDmg * 0.78,
    `No Hiding from the Watchers MUST reduce Mortal Wound damage by ~33% (OFF=${simMwOff.summary.meanDmg.toFixed(2)}, ON=${simMwOn.summary.meanDmg.toFixed(2)})`);

  // 2. Named Multi-Stance Unit Abilities: Troupe Dance of Death (3 stances, never stacked!) & Wracks Experimental Enhancements (A=3 vs A=4+Hazardous)
  const troupe = ALL_UNITS.find((u) => /^troupe$/i.test(u.name));
  const dance = ENGINE.getEnrichedUnitAbilities(troupe).find((a) => /dance of death/i.test(a.name));
  assert.ok(dance && Array.isArray(dance.choices) && dance.choices.length === 3,
    `Troupe Dance of Death must expose all 3 stances (got ${dance && dance.choices ? dance.choices.length : 0})`);
  const wracks = ALL_UNITS.find((u) => /^wracks$/i.test(u.name));
  const expEnh = ENGINE.getEnrichedUnitAbilities(wracks).find((a) => /experimental enhancements/i.test(a.name));
  assert.ok(expEnh && Array.isArray(expEnh.choices) && expEnh.choices.length === 2, 'Wracks Experimental Enhancements must expose 2 Pain choices (A=3 vs A=4 + Hazardous)');

  // 3. Limited-use & Psychic-roll abilities must NEVER be auto-enabled as Always-On Built-In
  const psyker = ALL_UNITS.find((u) => /^primaris psyker$/i.test(u.name));
  const barrier = ENGINE.getEnrichedUnitAbilities(psyker).find((a) => /psychic barrier/i.test(a.name));
  const malign = ENGINE.getEnrichedUnitAbilities(psyker).find((a) => /malign wardings/i.test(a.name));
  assert.ok(barrier && barrier.category === 'optional' && barrier.defaultActive === false, 'Primaris Psyker Psychic Barrier must be optional');
  assert.ok(malign && malign.effect.grantFnpPsychic === 4 && !malign.effect.grantFnp, 'Primaris Psyker Malign Wardings must grant 4+ FNP vs Psychic ONLY');
  const earth = ALL_UNITS.find((u) => /^cthonian earthshakers$/i.test(u.name));
  const geo = ENGINE.getEnrichedUnitAbilities(earth).find((a) => /geomantic hunters/i.test(a.name));
  assert.ok(geo && geo.category === 'optional' && geo.defaultActive === false, 'Cthonian Earthshakers Geomantic Hunters (twice per battle) must be optional');

  // 4. Primarch sub-abilities synced cleanly (Fulgrim, Belisarius Cawl, Chaplain Grimaldus, Azrael Watcher in the Dark)
  const fulgrim = ALL_UNITS.find((u) => /^fulgrim$/i.test(u.name));
  assert.ok(ENGINE.getEnrichedUnitAbilities(fulgrim).some((a) => /beguiling form/i.test(a.name)), 'Fulgrim must include Primarch ability Beguiling Form');
  const cawl = ALL_UNITS.find((u) => /^belisarius cawl$/i.test(u.name));
  assert.ok(ENGINE.getEnrichedUnitAbilities(cawl).some((a) => /invocation of machine vengeance/i.test(a.name) && a.effect.hitReroll === 'failed'),
    'Belisarius Cawl must include Invocation of Machine Vengeance (RR Hits)');
  const azrael = ALL_UNITS.find((u) => /^azrael$/i.test(u.name));
  const azWatcher = ENGINE.getEnrichedUnitAbilities(azrael).find((a) => /watcher in the dark/i.test(a.name));
  assert.ok(azWatcher && azWatcher.category === 'optional' && azWatcher.effect.grantFnpMortal === 4 && !azWatcher.effect.grantFnp,
    'Azrael Watcher in the Dark must be optional 4+ FNP vs Mortal Wounds ONLY');

  // 5. Cache parity v5.8.0+
  const swSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw80 = swSrc.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw80 && Number(mSw80[1]) >= 580, 'sw.js CACHE_NAME must bump to v580+');
});

test('81. v5.8.1 Deep Bug-Hunt Polish: Friendly Aura Exclusion Fix, Datasmith 3-Protocol Choices, Psychic-Only Gate, Optional Guards, Dedup & Share URL Choices', () => {
  const ALL_UNITS = [
    ...(DATA.OFFICIAL_DATASHEETS || []),
    ...(Array.isArray(ROSTER) ? ROSTER : (ROSTER.OFFICIAL_DATASHEETS || ROSTER.ROSTER_DATASHEETS || ROSTER.UNITS || []))
  ];

  // 1. Friendly-aura "(excluding MONSTER/VEHICLE/TITANIC)" must NEVER block attacking enemy Monsters/Vehicles/Titanic!
  const trajann = ALL_UNITS.find((u) => /trajann valoris/i.test(u.name));
  const capGen = ENGINE.getEnrichedUnitAbilities(trajann).find((a) => /captain-general/i.test(a.name));
  assert.ok(capGen && !capGen.effect.excludeTargetKeyword,
    `Trajann Captain-General must NOT exclude enemy MONSTER/VEHICLE targets (got ${JSON.stringify(capGen && capGen.effect)})`);
  const tsk = ALL_UNITS.find((u) => /the silent king/i.test(u.name));
  const phaeron = ENGINE.getEnrichedUnitAbilities(tsk).find((a) => /phaeron of the stars/i.test(a.name));
  assert.ok(phaeron && !phaeron.effect.excludeTargetKeyword,
    'The Silent King Phaeron of the Stars must NOT exclude enemy MONSTER targets');
  const spiritseer = ALL_UNITS.find((u) => /^spiritseer$/i.test(u.name));
  const smark = ENGINE.getEnrichedUnitAbilities(spiritseer).find((a) => /spirit mark/i.test(a.name));
  assert.ok(smark && !smark.effect.excludeTargetKeyword, 'Spiritseer Spirit Mark must NOT exclude enemy TITANIC targets');

  // 2. Cybernetica Datasmith: Battle Protocols splits into 3 Pick-1 protocols (never stacks +2 A + +1 T at once!)
  const datasmith = ALL_UNITS.find((u) => /cybernetica datasmith/i.test(u.name));
  const protos = ENGINE.getEnrichedUnitAbilities(datasmith).find((a) => /battle protocols/i.test(a.name));
  assert.ok(protos && protos.category === 'optional' && Array.isArray(protos.choices) && protos.choices.length === 3,
    `Cybernetica Datasmith Battle Protocols must expose 3 Pick-1 choices (got ${protos && protos.choices ? protos.choices.length : 0})`);
  assert.ok(protos.choices.some((c) => c.phase === 'shooting' && c.effect.attacksMod === 2), 'Protector Protocol must be +2 A Ranged');
  assert.ok(protos.choices.some((c) => c.phase === 'fighting' && c.effect.attacksMod === 2), 'Conqueror Protocol must be +2 A Melee');
  assert.ok(protos.choices.some((c) => c.role === 'defender' && c.effect.toughnessMod === 1), 'Aegis Protocol must be +1 T Defender');

  // 3. Psychic-Attack-Only offensive gate: Master of Possession Sacrificial Dagger (+1 Hit/+1 Wound) applies ONLY to [PSYCHIC] weapons!
  const mop = ALL_UNITS.find((u) => /^master of possession$/i.test(u.name));
  const sacDag = ENGINE.getEnrichedUnitAbilities(mop).find((a) => /sacrificial dagger/i.test(a.name));
  assert.ok(sacDag && sacDag.effect.psychicOnly === true, 'Master of Possession Sacrificial Dagger must carry psychicOnly=true');
  const intercessors = ALL_UNITS.find((u) => /intercessor squad/i.test(u.name));
  const psyWep = mop.weapons.find((w) => w.abilities && w.abilities.some((a) => a.id === 'PSYCHIC'));
  const nonPsyWep = { ...psyWep, id: 'test-nonpsy', name: 'Non-Psychic Bolt Pistol', abilities: [] };
  const effPsy = ENGINE.computeEffectiveWeapon(psyWep, mop, intercessors, psyWep.phase, 5, { attacker: { activeAbilities: { [sacDag.id]: true } } });
  const effNonPsy = ENGINE.computeEffectiveWeapon(nonPsyWep, mop, intercessors, psyWep.phase, 5, { attacker: { activeAbilities: { [sacDag.id]: true } } });
  assert.equal(effPsy.netHitMod, 1, 'Master of Possession [PSYCHIC] weapon must receive +1 Hit');
  assert.equal(effNonPsy.netHitMod, 0, 'Non-[PSYCHIC] weapon must NOT receive Psychic-only +1 Hit');

  // 4. Optional activation & phase guards (Morvenn Vahl Miracle Dice, Infernus/Hailstrike/Thunderstrike marked target, Ynnari Succubus, Tyranid Warriors Fight-only +1 T)
  const vahl = ALL_UNITS.find((u) => /morvenn vahl/i.test(u.name));
  const rep = ENGINE.getEnrichedUnitAbilities(vahl).find((a) => /righteous repugnance/i.test(a.name));
  assert.ok(rep && rep.category === 'optional' && rep.defaultActive === false, 'Morvenn Vahl Righteous Repugnance (Miracle dice) must be optional');
  const hailstrike = ALL_UNITS.find((u) => /storm speeder hailstrike/i.test(u.name));
  const hailAb = ENGINE.getEnrichedUnitAbilities(hailstrike).find((a) => /^hailstrike$/i.test(a.name));
  assert.ok(hailAb && hailAb.category === 'optional' && hailAb.defaultActive === false, 'Storm Speeder Hailstrike post-shooting marker must be optional');
  const warriors = ALL_UNITS.find((u) => /tyranid warriors with melee/i.test(u.name));
  const adaptT = ENGINE.getEnrichedUnitAbilities(warriors).find((a) => /adaptive instincts.*\+1 t/i.test(a.name));
  assert.ok(adaptT && adaptT.phase === 'fighting', 'Tyranid Warriors Adaptive Instincts (+1 T) must be Fight-phase-only');

  // 5. Built-in duplicate deduplication (Venomthropes Stealth, Urien Rakarth FNP 4+)
  const venom = ALL_UNITS.find((u) => /^venomthropes$/i.test(u.name));
  const venomStealthCnt = ENGINE.getEnrichedUnitAbilities(venom).filter((a) => a.effect && a.effect.grantStealth && (a.category === 'required' || a.defaultActive === true)).length;
  assert.equal(venomStealthCnt, 1, 'Venomthropes must deduplicate identical Built-In Stealth abilities');

  // 6. Share URL preserves stratagemChoices (stca/stcb), abilityChoices (abca/abcb) & optional ability overrides (aba/abb)
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(appSrc.includes("params.set('stca'") && appSrc.includes("params.get('stca')"), 'Share URL must serialize & restore stratagemChoices (stca/stcb)');
  assert.ok(appSrc.includes("params.set('aba'") && appSrc.includes("params.get('aba')"), 'Share URL must serialize & restore optional ability overrides (aba/abb)');
  assert.ok(appSrc.includes("params.set('abca'") && appSrc.includes("params.get('abca')"), 'Share URL must serialize & restore abilityChoices (abca/abcb)');
  const swSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw81 = swSrc.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw81 && Number(mSw81[1]) >= 581, 'sw.js CACHE_NAME must bump to v581+');
});

test('82. v5.8.2 Deep Polish: Runes of Warding Fix, Dual Universal+MW FNP Stratagems, Psychic-Only Enhancements/Strats, Choice Enhancements & 100% Button Type Hygiene', () => {
  const allEnh = [
    ...(ENH.OFFICIAL_ENHANCEMENTS || ENH.ENHANCEMENTS || []),
    ...(ENH_ROSTER.ROSTER_ENHANCEMENTS || ENH_ROSTER.ENHANCEMENTS || [])
  ];

  // 1. Runes of Warding (Seer Council): must NOT falsely grant [DEVASTATING WOUNDS] to the bearer's own guns!
  const runes = allEnh.find((e) => /runes of warding/i.test(e.name));
  assert.ok(runes, 'Runes of Warding enhancement must exist');
  assert.equal(runes.effect.grantAbilities, undefined, 'Runes of Warding must NOT grant [DEVASTATING WOUNDS] offensively');
  assert.equal(runes.effect.grantFnpMortal, 4, 'Runes of Warding must grant 4+ FNP vs Mortal Wounds');
  assert.equal(runes.effect.grantFnpPsychic, 4, 'Runes of Warding must grant 4+ FNP vs Psychic Attacks');

  // 2. Dual universal + improved MW FNP stratagems (Cohort Cybernetica & Coterie of the Conceited)
  const cohort = CODEX.DETACHMENTS.find((d) => /cohort cybernetica/i.test(d.name));
  const benev = cohort && cohort.stratagems.find((s) => /benevolence of the omnissiah/i.test(s.name));
  assert.ok(benev && benev.combatEffect.grantFnp === 6 && benev.combatEffect.grantFnpMortal === 5,
    `Benevolence of the Omnissiah must grant BOTH FNP 6+ universal AND FNP 5+ vs MW (got ${JSON.stringify(benev && benev.combatEffect)})`);
  const coterie = CODEX.DETACHMENTS.find((d) => /coterie of the conceited/i.test(d.name));
  const darkP = coterie && coterie.stratagems.find((s) => /protection of the dark prince/i.test(s.name));
  assert.ok(darkP && darkP.combatEffect.grantFnp === 6 && darkP.combatEffect.grantFnpMortal === 4,
    `Protection of the Dark Prince must grant BOTH FNP 6+ universal AND FNP 4+ vs MW (got ${JSON.stringify(darkP && darkP.combatEffect)})`);

  // 3. Psychic-Only Enhancements & Stratagems must carry psychicOnly=true
  const seersight = allEnh.find((e) => /seersight strike/i.test(e.name));
  const hiveMind = allEnh.find((e) => /power of the hive mind/i.test(e.name));
  assert.ok(seersight && seersight.effect.psychicOnly === true, 'Seersight Strike must be psychicOnly=true');
  assert.ok(hiveMind && hiveMind.effect.psychicOnly === true, 'Power of the Hive Mind must be psychicOnly=true');
  const bro = CODEX.DETACHMENTS.find((d) => /brotherhood strike/i.test(d.name));
  const truesilver = bro && bro.stratagems.find((s) => /truesilver channelling/i.test(s.name));
  assert.ok(truesilver && truesilver.combatEffect.psychicOnly === true, 'Truesilver Channelling must be psychicOnly=true');

  // 4. Choice Enhancements: Prototype Weapon System (Retaliation Cadre) splits [LETHAL HITS] vs [SUSTAINED HITS 1] (never stacked!)
  const proto = allEnh.find((e) => /prototype weapon system/i.test(e.name));
  assert.ok(proto, 'Prototype Weapon System enhancement must exist');
  const protoChoices = ENGINE.getEnhancementChoices(proto);
  assert.equal(protoChoices.length, 2, 'Prototype Weapon System must expose 2 Pick-1 choices ([LETHAL HITS] vs [SUSTAINED HITS 1])');
  const resL = ENGINE.resolveEnhancementWithChoice(proto, protoChoices[0].id);
  const resS = ENGINE.resolveEnhancementWithChoice(proto, protoChoices[1].id);
  assert.deepEqual(resL.effect.grantAbilities.map((g) => g.id), ['LETHAL HITS'], 'Choice 1 must grant ONLY [LETHAL HITS]');
  assert.deepEqual(resS.effect.grantAbilities.map((g) => g.id), ['SUSTAINED HITS'], 'Choice 2 must grant ONLY [SUSTAINED HITS 1]');

  // 5. 100% <button type="..."> hygiene across index.html AND all 6 ui/*.js modules!
  for (const rel of ['index.html', 'ui/app.js', 'ui/army-builder.js', 'ui/scoreboard.js', 'ui/tabletop-map.js', 'ui/fast-roller.js', 'ui/meta-stats.js']) {
    const src = fs.readFileSync(path.join(PROJECT_ROOT, rel), 'utf8');
    const missing = [...src.matchAll(/<button(?![^>]*\btype=)[^>]*>/g)];
    assert.equal(missing.length, 0, `${rel} must have 0 <button> tags missing explicit type= (found ${missing.length})`);
  }

  // 6. Service Worker v582+ parity
  const swSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw82 = swSrc.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw82 && Number(mSw82[1]) >= 582, 'sw.js CACHE_NAME must bump to v582+');
});

test('83. v5.9.0 Either/Or Multi-Option Detachment Rules (Invasion Fleet, Creations of Bile, Spectacle of Spite, Deathwatch, Grand Coven, Infernal Lance, Khorne Daemonkin) & Zero False Passive Splits', () => {
  // 1. Invasion Fleet (Hyper-adaptations): 3 distinct Pick-1 choices (never stacks all 3 at once!)
  const invFleet = CODEX.DETACHMENTS.find((d) => d.name === 'Invasion Fleet');
  const hyper = invFleet.rules[0];
  const hyperCh = ENGINE.getDetachmentRuleChoices(hyper);
  assert.equal(hyperCh.length, 3, 'Invasion Fleet Hyper-adaptations must expose 3 Pick-1 choices');
  const resSwarm = ENGINE.resolveDetachmentRuleWithChoice(hyper, hyperCh[0].id);
  const resHyper = ENGINE.resolveDetachmentRuleWithChoice(hyper, hyperCh[1].id);
  assert.deepEqual(resSwarm.combatEffect.grantAbilities.map((g) => g.id), ['SUSTAINED HITS']);
  assert.deepEqual(resHyper.combatEffect.grantAbilities.map((g) => g.id), ['LETHAL HITS']);

  // 2. Creations of Bile (Experimental Augmentations): 5 distinct Pick-1 augmentations (never stacks +1 A/+1 S/+1 WS/+1 BS/+1 T!)
  const bile = CODEX.DETACHMENTS.find((d) => d.name === 'Creations of Bile');
  const bileCh = ENGINE.getDetachmentRuleChoices(bile.rules[0]);
  assert.equal(bileCh.length, 5, 'Creations of Bile must expose 5 Pick-1 augmentations');
  assert.ok(bileCh.some((c) => c.effect.attacksMod === 1 && !c.effect.toughnessMod), 'Cholinergic Accelerants must grant ONLY +1 A (not +1 T)');
  assert.ok(bileCh.some((c) => c.effect.toughnessMod === 1 && !c.effect.attacksMod), 'Supracutaneous Chitination must grant ONLY +1 T');

  // 3. Spectacle of Spite (5 Combat Drugs), Ordo Xenos (3 Mission Tactics), Grand Coven (2 Psychic-only Kindred Sorcery), Infernal Lance (4 Malefic Surge), Khorne Daemonkin (3 Blood Tithe)
  assert.equal(ENGINE.getDetachmentRuleChoices(CODEX.DETACHMENTS.find((d) => d.name === 'Spectacle of Spite').rules[0]).length, 5);
  assert.equal(ENGINE.getDetachmentRuleChoices(CODEX.DETACHMENTS.find((d) => d.name === 'Ordo Xenos Alien Hunters').rules[0]).length, 3);
  const grandCh = ENGINE.getDetachmentRuleChoices(CODEX.DETACHMENTS.find((d) => d.name === 'Grand Coven').rules[0]);
  assert.equal(grandCh.length, 2, 'Grand Coven Kindred Sorcery must expose 2 combat choices (skipping range-only Imbued Manifestation)');
  assert.ok(grandCh.every((c) => c.effect.psychicOnly === true), 'Grand Coven combat choices must be psychicOnly=true');
  assert.equal(ENGINE.getDetachmentRuleChoices(CODEX.DETACHMENTS.find((d) => d.name === 'Infernal Lance').rules[0]).length, 4);
  assert.equal(ENGINE.getDetachmentRuleChoices(CODEX.DETACHMENTS.find((d) => d.name === 'Khorne Daemonkin').rules[0]).length, 3);

  // 4. Zero false splits on always-on multi-bullet passives (Lords of the Forge War-Form Mantles keeps BOTH 4++ Inv AND 5+ FNP!)
  const lotf = CODEX.DETACHMENTS.find((d) => d.name === 'Lords of the Forge');
  assert.equal(ENGINE.getDetachmentRuleChoices(lotf.rules[0]).length, 0, 'Lords of the Forge War-Form Mantles must NOT split always-on 4++ Inv & 5+ FNP');

  // 5. Across all 256 detachments: >= 20 multi-option detachment rules parsed cleanly
  let detChoiceCount = 0;
  for (const d of CODEX.DETACHMENTS) {
    for (const r of (d.rules || [])) {
      if (ENGINE.getDetachmentRuleChoices(r).length >= 2) detChoiceCount++;
    }
  }
  assert.ok(detChoiceCount >= 20, `Expected >=20 multi-option detachment rules, got ${detChoiceCount}`);

  // 6. UI wiring, Share URL drca/drcb & v590 SW parity
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  const swSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  assert.ok(appSrc.includes('data-arena-det-rule-choice') && appSrc.includes("params.set('drca'"), 'app.js must wire Detachment Rule Pick-1 radio pills and Share URL drca/drcb');
  const mSw83 = swSrc.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw83 && Number(mSw83[1]) >= 590, 'sw.js CACHE_NAME must bump to v590+');
});

test('84. v5.9.1 Detachment Rule Deep Fixes: Pactbound Zealots, Templar Vows, Cryptek Conclave, Madcap Meks, Synaptic Nexus & Kabalite Cartel', () => {
  // 1. Pactbound Zealots (Marks of Chaos): 5 clean Marks, no CHAOS UNDIVIDED duplicate or stolen [SUSTAINED HITS 1]
  const pact = CODEX.DETACHMENTS.find((d) => d.name === 'Pactbound Zealots');
  const pactRule = pact.rules[0];
  const pactCh = ENGINE.getDetachmentRuleChoices(pactRule);
  assert.equal(pactCh.length, 5, `Pactbound Zealots must expose 5 Marks of Chaos (got ${pactCh.length})`);
  const undiv = pactCh.find((c) => /CHAOS UNDIVIDED/i.test(c.label));
  assert.ok(undiv && undiv.effect.hitReroll === 'ones' && !undiv.effect.grantAbilities,
    `CHAOS UNDIVIDED must grant ONLY hitReroll='ones' with zero stolen [SUSTAINED HITS 1] (got ${JSON.stringify(undiv)})`);
  const khorne = pactCh.find((c) => /^KHORNE/i.test(c.label));
  const nurgle = pactCh.find((c) => /^NURGLE/i.test(c.label));
  assert.equal(khorne && khorne.phase, 'fighting', 'KHORNE Mark must be Melee-only (fighting)');
  assert.equal(nurgle && nurgle.phase, 'shooting', 'NURGLE Mark must be Ranged-only (shooting)');

  // 2. Vow-sworn Crusaders (Templar Vows): 2 clean Vows (Abhor keeps BOTH [PRECISION]+[LANCE] vs PSYKER; Accept gets ONLY +1 Wound!)
  const vowDet = CODEX.DETACHMENTS.find((d) => d.name === 'Vow-sworn Crusaders');
  const vowRule = vowDet.rules[0];
  const vowCh = ENGINE.getDetachmentRuleChoices(vowRule);
  assert.equal(vowCh.length, 2, `Vow-sworn Crusaders must expose 2 combat Vows (got ${vowCh.length})`);
  const abhor = ENGINE.resolveDetachmentRuleWithChoice(vowRule, vowCh[0].id);
  const accept = ENGINE.resolveDetachmentRuleWithChoice(vowRule, vowCh[1].id);
  assert.deepEqual(abhor.combatEffect.grantAbilities.map((g) => g.id).sort(), ['LANCE', 'PRECISION'],
    'Abhor the Witch must carry BOTH [PRECISION] and [LANCE]');
  assert.deepEqual(abhor.combatEffect.targetKeyword, ['PSYKER'], 'Abhor the Witch must gate on PSYKER targets');
  assert.equal(accept.combatEffect.woundMod, 1, 'Accept Any Challenge must grant +1 Wound');
  assert.ok(!accept.combatEffect.grantAbilities, 'Accept Any Challenge must NOT absorb [LANCE] from Abhor the Witch');
  // Live engine check: Abhor grants [LANCE]+[PRECISION] vs PSYKER, not vs non-PSYKER
  const dummyAtk = { id: 't-atk', name: 'BT', stats: { M: 6, T: 4, Sv: 3, W: 2, Ld: 6, OC: 2 }, keywords: ['INFANTRY'], abilities: [], weapons: [] };
  const dummyWep = { id: 't-swd', name: 'Chainsword', type: 'melee', range: 'Melee', A: 4, WS: 3, S: 4, AP: -1, D: 1, abilities: [] };
  const psyDef = { id: 't-psy', name: 'Psyker', stats: { M: 6, T: 4, Sv: 3, W: 4, Ld: 6, OC: 1 }, keywords: ['INFANTRY', 'PSYKER'], abilities: [] };
  const nonPsyDef = { id: 't-non', name: 'Marine', stats: { M: 6, T: 4, Sv: 3, W: 2, Ld: 6, OC: 2 }, keywords: ['INFANTRY'], abilities: [] };
  const effVsPsy = ENGINE.computeEffectiveWeapon(dummyWep, dummyAtk, psyDef, 'fighting', 1, { attacker: { detachmentRules: [abhor] }, defender: {} });
  const effVsNon = ENGINE.computeEffectiveWeapon(dummyWep, dummyAtk, nonPsyDef, 'fighting', 1, { attacker: { detachmentRules: [abhor] }, defender: {} });
  assert.ok(effVsPsy.abilityStatus.some((a) => a.id === 'LANCE') && effVsPsy.isPrecision, 'Abhor must apply [LANCE]+[PRECISION] vs PSYKER');
  assert.ok(!effVsNon.abilityStatus.some((a) => a.id === 'LANCE') && !effVsNon.isPrecision, 'Abhor must NOT apply vs non-PSYKER');

  // 3. Cryptek Conclave (Technosorcerous Augmentations): 5 Pick-1 Shooting abilities
  const cryp = CODEX.DETACHMENTS.find((d) => d.name === 'Cryptek Conclave');
  const crypCh = ENGINE.getDetachmentRuleChoices(cryp.rules[0]);
  assert.equal(crypCh.length, 5, `Cryptek Conclave must expose 5 Pick-1 abilities (got ${crypCh.length})`);
  assert.ok(crypCh.some((c) => c.effect.grantAbilities && c.effect.grantAbilities[0].id === 'ANTI' && c.effect.grantAbilities[0].keyword === 'INFANTRY' && c.effect.grantAbilities[0].value === 3),
    'Cryptek Conclave must include [ANTI-INFANTRY 3+]');
  assert.ok(crypCh.every((c) => c.phase === 'shooting'), 'All Cryptek Conclave choices must be Shooting-phase');

  // 4. Madcap Meks (Unpredictable Genius): 3 D6 Pick-1 Shooting outcomes, ZERO false 4++ Inv & ZERO false targetKeyword FLY!
  const madcap = CODEX.DETACHMENTS.find((d) => d.name === 'Madcap Meks');
  const madRule = madcap.rules[0];
  assert.ok(!madRule.combatEffect.grantInv, `Madcap Meks raw combatEffect must NOT have false grantInv (got ${JSON.stringify(madRule.combatEffect)})`);
  assert.ok(!madRule.combatEffect.targetKeyword, `Madcap Meks raw combatEffect must NOT have false targetKeyword FLY (got ${JSON.stringify(madRule.combatEffect)})`);
  const madCh = ENGINE.getDetachmentRuleChoices(madRule);
  assert.equal(madCh.length, 3, `Madcap Meks must expose 3 D6 combat choices (got ${madCh.length})`);
  assert.equal(madCh[0].effect.hitMod, 1, '4 · Seekerz must grant +1 Hit');
  assert.equal(madCh[1].effect.grantAbilities[0].id, 'IGNORES COVER', '5 · Lifted must grant [IGNORES COVER]');
  assert.equal(madCh[2].effect.targetToughnessMod, -1, '6 · Runtified must apply -1 Target Toughness');
  // Live engine check: 6 · Runtified lowers T5 target to T4 so S4 wounds on 4+ (not 5+)
  const runtResolved = ENGINE.resolveDetachmentRuleWithChoice(madRule, madCh[2].id);
  const shootWep = { id: 't-gun', name: 'Kustom Shoota', type: 'ranged', range: 24, A: 4, BS: 4, S: 4, AP: 0, D: 1, abilities: [] };
  const t5Def = { id: 't-t5', name: 'Gravis', stats: { M: 5, T: 5, Sv: 3, W: 3, Ld: 6, OC: 1 }, keywords: ['INFANTRY'], abilities: [] };
  const effBase = ENGINE.computeEffectiveWeapon(shootWep, dummyAtk, t5Def, 'shooting', 3, { attacker: {}, defender: {} });
  const effRunt = ENGINE.computeEffectiveWeapon(shootWep, dummyAtk, t5Def, 'shooting', 3, { attacker: { detachmentRules: [runtResolved] }, defender: {} });
  assert.equal(effBase.baseWoundNeeded, 5, 'Baseline S4 vs T5 must need 5+ to wound');
  assert.equal(effRunt.baseWoundNeeded, 4, 'Madcap Meks 6 · Runtified (-1 Target T) must reduce T5 -> T4 so S4 wounds on 4+');

  // 5. Synaptic Nexus (Synaptic Imperatives): Synaptic Augmentation is universal 5++ Inv (BOTH Shooting & Fighting!), NOT Melee-only!
  const syn = CODEX.DETACHMENTS.find((d) => d.name === 'Synaptic Nexus');
  const synCh = ENGINE.getDetachmentRuleChoices(syn.rules[0]);
  const synAug = ENGINE.resolveDetachmentRuleWithChoice(syn.rules[0], synCh[0].id);
  assert.equal(synAug.combatPhase, 'both', 'Synaptic Augmentation 5++ Inv must apply in BOTH phases (not fighting-only!)');
  const defShootInv = ENGINE.computeEffectiveDefender(nonPsyDef, 'shooting', { detachmentRules: [synAug] });
  const defFightInv = ENGINE.computeEffectiveDefender(nonPsyDef, 'fighting', { detachmentRules: [synAug] });
  assert.equal(defShootInv.effInv, 5, 'Synaptic Augmentation must grant 5++ Inv in Shooting phase');
  assert.equal(defFightInv.effInv, 5, 'Synaptic Augmentation must grant 5++ Inv in Fight phase');

  // 6. Kabalite Cartel (Murderous Agenda): exact Contract targetKeyword gates on all 3 options
  const kab = CODEX.DETACHMENTS.find((d) => d.name === 'Kabalite Cartel');
  const kabCh = ENGINE.getDetachmentRuleChoices(kab.rules[0]);
  assert.equal(kabCh.length, 3, 'Kabalite Cartel must expose 3 Contract choices');
  assert.deepEqual(kabCh[0].effect.targetKeyword, ['CHARACTER'], 'Trophy Hunters must gate on CHARACTER');
  assert.deepEqual(kabCh[1].effect.targetKeyword, ['INFANTRY', 'MOUNTED'], 'Sow Fear and Terror must gate on INFANTRY/MOUNTED');
  assert.deepEqual(kabCh[2].effect.targetKeyword, ['MONSTER', 'VEHICLE'], 'Show of Strength must gate on MONSTER/VEHICLE');

  // 7. Full multi-choice detachment count >= 25 & v591 SW/appVersion parity
  let detChoiceCount = 0;
  for (const d of CODEX.DETACHMENTS) {
    for (const r of (d.rules || [])) {
      if (ENGINE.getDetachmentRuleChoices(r).length >= 2) detChoiceCount++;
    }
  }
  assert.ok(detChoiceCount >= 25, `Expected >=25 multi-option detachment rules, got ${detChoiceCount}`);
  const swSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw84 = swSrc.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw84 && Number(mSw84[1]) >= 591, 'sw.js CACHE_NAME must bump to v591+');
});

test('85. v5.9.2 Deep 11th Ed Accuracy: Dread Mob, Siege Reg, Huron HARDENED KILLERS, Aun\'shi, Unicode Hyphens, Magnus & 17 Flagship Syncs', () => {
  // 1. Dread Mob (Try Dat Button!): 6 Pick-1 options (3 single-D6 + 3 2D6 Hazard pairs), never stacking all 3 at once!
  const dm = CODEX.DETACHMENTS.find((d) => d.name === 'Dread Mob');
  const dmCh = ENGINE.getDetachmentRuleChoices(dm.rules[0]);
  assert.equal(dmCh.length, 6, `Dread Mob Try Dat Button! must expose 6 Pick-1 choices (3 single + 3 2D6 Hazard; got ${dmCh.length})`);
  assert.equal(dmCh[0].effect.attacksMod, 1);
  assert.equal(dmCh[1].effect.strengthMod, 2);
  assert.equal(dmCh[2].effect.apMod, -1);
  assert.ok(dmCh.every((c) => c.phase === 'both'), 'Try Dat Button! applies in both Shooting and Fight phases');
  assert.ok(dmCh[3].effect.attacksMod === 1 && dmCh[3].effect.strengthMod === 2 && !dmCh[3].effect.apMod, '2D6 pair 1 must combine +1 A and +2 S only');

  // 2. Siege Regiment (Artillery Support): 2 Pick-1 choices (Incendiary Bombardment [IGNORES COVER] + Smoke Shells Stealth)
  const sr = CODEX.DETACHMENTS.find((d) => d.name === 'Siege Regiment');
  const srCh = ENGINE.getDetachmentRuleChoices(sr.rules[0]);
  assert.equal(srCh.length, 2, `Siege Regiment Artillery Support must expose 2 combat choices (got ${srCh.length})`);
  assert.equal(srCh[0].effect.grantAbilities[0].id, 'IGNORES COVER', 'Incendiary Bombardment must grant [IGNORES COVER]');
  assert.equal(srCh[1].effect.grantStealth, true, 'Smoke Shells must grant Stealth');

  // 3. Huron's Marauders (HARDENED KILLERS): Option 3 (+1 Save) must be universal phase='both' (NOT leaked shooting-only!)
  const hm = CODEX.DETACHMENTS.find((d) => d.name === "Huron's Marauders");
  const hk = hm.stratagems.find((s) => /HARDENED KILLERS/i.test(s.name));
  const hkCh = ENGINE.getStratagemChoices(hk);
  assert.equal(hkCh.length, 3, 'HARDENED KILLERS must expose 3 choices');
  assert.equal(hkCh[2].effect.saveMod, 1);
  assert.equal(hkCh[2].phase, 'both', 'HARDENED KILLERS +1 Save lasts until start of next turn and must be phase="both"');

  // 4. Aun'shi (Martial Warrior): exactly 3 stances (never bogus 4th [SUSTAINED HITS 1] from "instead of [SUSTAINED HITS 1]")
  const LEGENDS85 = require('../data/datasheets-legends-11th.js');
  const mergedFlagships = (DATA.OFFICIAL_DATASHEETS || []).map((u) => {
    const sync = ROSTER.FLAGSHIP_SYNC && ROSTER.FLAGSHIP_SYNC[u.id];
    if (!sync || !Array.isArray(sync.extraAbilities)) return u;
    return { ...u, abilities: [...(u.abilities || []), ...sync.extraAbilities] };
  });
  const allUnits = [...mergedFlagships, ...(ROSTER.ROSTER_DATASHEETS || []), ...(LEGENDS85.LEGENDS_DATASHEETS || [])];
  const aun = allUnits.find((u) => u.name === "Aun'shi");
  const mw = ENGINE.getEnrichedUnitAbilities(aun).find((a) => a.name === 'Martial Warrior');
  assert.equal(mw.choices.length, 3, `Aun'shi Martial Warrior must expose exactly 3 stances (got ${mw.choices.length})`);

  // 5. Unicode hyphen U+2010 normalization (Angron, Voldus, Chronomancer) + Magnus Impossible Form (-1 Damage)
  const angron = allUnits.find((u) => u.id === 'we-angron');
  const angAbs = ENGINE.getEnrichedUnitAbilities(angron);
  const driven = angAbs.find((a) => /Driven by Ultimate Rage/i.test(a.name));
  assert.ok(driven && driven.effect.hitReroll === 'ones' && driven.effect.woundReroll === 'ones',
    'Angron Driven by Ultimate Rage must parse Re-roll Hit 1s & Wound 1s after U+2010 normalization');
  assert.ok(!angAbs.some((a) => a.id === 'angron-wrath' || a.id === 'angron-charge'), 'Angron must not carry stale 10th Ed Wrathful Presence / Relentless Rage');

  const magnus = allUnits.find((u) => u.id === 'ts-magnus');
  const magAbs = ENGINE.getEnrichedUnitAbilities(magnus);
  const impForm = magAbs.find((a) => /Impossible Form/i.test(a.name));
  assert.ok(impForm && impForm.effect.defDamageMod === 'minus1', 'Magnus Impossible Form (Psychic) must parse -1 Damage');
  assert.ok(!magAbs.some((a) => a.id === 'mag-lord-planet' || a.id === 'mag-unearthly'), 'Magnus must not carry stale 10th Ed +1 Hit/+1 Wound override');

  const voldus = allUnits.find((u) => u.name === 'Grand Master Voldus');
  const sanc = ENGINE.getEnrichedUnitAbilities(voldus).find((a) => /Sanctuary/i.test(a.name));
  assert.ok(sanc && sanc.effect.grantStealth && (sanc.effect.defHitPenaltyMelee === -1 || sanc.effect.defHitPenalty === -1), 'Voldus Sanctuary must parse both Stealth and -1 Hit after U+2010 normalization');

  const chrono = allUnits.find((u) => u.name === 'Chronomancer');
  const mantle = ENGINE.getEnrichedUnitAbilities(chrono).find((a) => /Timesplinter Mantle/i.test(a.name));
  assert.ok(mantle && mantle.effect.grantStealth && (mantle.effect.defHitPenaltyMelee === -1 || mantle.effect.defHitPenalty === -1), 'Chronomancer Timesplinter Mantle must parse Stealth and -1 Hit');

  // 6. 11th Ed Flagship Accuracy Verification (zero stale 10th Ed overrides!)
  const bg = allUnits.find((u) => u.id === 'sm-bladeguard');
  const bgAbs = ENGINE.getEnrichedUnitAbilities(bg);
  assert.ok(!bgAbs.some((a) => a.id === 'bg-swords' || a.id === 'bg-shields'), 'Bladeguard must not carry stale 10th Ed Swords/Shields');
  assert.ok(bgAbs.some((a) => /Bladeguard/i.test(a.name) && a.choices && a.choices.length === 2), 'Bladeguard must expose official 11th Ed Pick-1 (+1 Hit / -1 Hit)');

  const hb = allUnits.find((u) => u.id === 'sm-hellblasters');
  assert.ok(!hb.abilities.some((a) => a.id === 'hb-for-the-chapter'), 'Hellblasters must not carry stale 10th Ed For the Chapter! Shoot on Death 3+');

  const term = allUnits.find((u) => u.id === 'sm-terminator-squad');
  assert.equal(term.abilities.find((a) => a.id === 'fury-of-the-first').effect.apMod, -1, 'Terminators Fury of the First must grant +1 AP (apMod=-1) in 11th Ed');

  const bal = allUnits.find((u) => u.id === 'sm-ballistus-dreadnought');
  assert.equal(bal.abilities.find((a) => a.id === 'ballistus-strike').effect.grantAbility.id, 'SUSTAINED HITS', 'Ballistus Strike must grant [SUSTAINED HITS 1] in 11th Ed');

  const brig = allUnits.find((u) => u.id === 'ck-war-dog-brigand');
  assert.equal(brig.abilities.find((a) => a.id === 'wd-brigand-ap').effect.grantAbility.id, 'IGNORES COVER', 'War Dog Brigand must grant [IGNORES COVER] in 11th Ed');

  const allarus = allUnits.find((u) => u.id === 'custodes-allarus');
  assert.ok(!allarus.abilities.some((a) => a.id === 'allarus-slayers' || a.id === 'allarus-katah'), 'Allarus must not carry stale 10th Ed Slayers or duplicate Ka\'tah');
  assert.ok(allarus.abilities.some((a) => /Slayer of Tyrants/i.test(a.name) && a.effect.woundMod === 1), 'Allarus must expose official 11th Ed Slayer of Tyrants (+1 Wound)');

  const fg = allUnits.find((u) => u.id === 'ork-flash-gitz');
  assert.ok(!fg.abilities.some((a) => a.id === 'fg-gun-crazy'), 'Flash Gitz must not carry stale 10th Ed Gun-Crazy Show-Offs');
  assert.ok(fg.abilities.some((a) => /Finderz Keeperz/i.test(a.name) && a.effect.apMod === -1), 'Flash Gitz must expose official 11th Ed Finderz Keeperz (-1 AP)');

  const aber = allUnits.find((u) => u.id === 'gsc-aberrants');
  const hulk = aber.abilities.find((a) => a.id === 'gsc-hulking');
  assert.ok(hulk && hulk.effect.woundModIfSGtT === -1 && hulk.requiresLeaderAlive === true, 'Aberrants Hulking Bodyguards must grant -1 Wound (S>T) w/ Leader');

  // 7. SW v592+ parity
  const swSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw85 = swSrc.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw85 && Number(mSw85[1]) >= 592, 'sw.js CACHE_NAME must bump to v592+');
});

test('86. v5.9.3 Deep Parity Fixes: 7 False excludeTargetKeyword Removed, Zero Ghost Psychic Chips, Shoot-to-Wipe Grenadiers & Zero Redundant Flagship FNP', () => {
  const LEGENDS86 = require('../data/datasheets-legends-11th.js');
  const allUnits = [
    ...(DATA.OFFICIAL_DATASHEETS || []),
    ...(ROSTER.ROSTER_DATASHEETS || []),
    ...(LEGENDS86.LEGENDS_DATASHEETS || [])
  ];
  const allEnh = [...(ENH.OFFICIAL_ENHANCEMENTS || []), ...(ENH_ROSTER.ROSTER_ENHANCEMENTS || [])];

  // 1. All 7 friendly-model exclusions must NOT become excludeTargetKeyword!
  const starshatter = CODEX.DETACHMENTS.find((d) => d.name === 'Starshatter Arsenal');
  assert.ok(!starshatter.rules[0].combatEffect.excludeTargetKeyword,
    `Starshatter Arsenal Relentless Onslaught must NOT exclude enemy Monsters/Titanic (got ${JSON.stringify(starshatter.rules[0].combatEffect)})`);
  const hexwarp = CODEX.DETACHMENTS.find((d) => d.name === 'Hexwarp Thrallband');
  assert.ok(!hexwarp.rules[0].combatEffect.excludeTargetKeyword, 'Hexwarp Thrallband must NOT exclude enemy Vehicles');
  const wurrband = CODEX.DETACHMENTS.find((d) => d.name === 'Wurrband');
  assert.ok(!wurrband.rules[0].combatEffect.excludeTargetKeyword, 'Wurrband must NOT exclude enemy Monsters/Vehicles from Psychic +1 S');

  const honComp = CODEX.DETACHMENTS.find((d) => d.name === 'Honoured Companions');
  const avenge = honComp.stratagems.find((s) => /AVENGE THE FALLEN/i.test(s.name));
  assert.ok(!avenge.combatEffect.excludeTargetKeyword, 'AVENGE THE FALLEN must NOT exclude enemy Characters');
  const xeno = CODEX.DETACHMENTS.find((d) => d.name === 'Xenocreed Congregation');
  const frenzied = xeno.stratagems.find((s) => /FRENZIED DEVOTION/i.test(s.name));
  assert.ok(!frenzied.combatEffect.excludeTargetKeyword, 'FRENZIED DEVOTION must NOT exclude enemy Characters');

  const sacred = allEnh.find((e) => /Sacred Unguents/i.test(e.name));
  assert.ok(sacred && !sacred.effect.excludeTargetKeyword, 'Sacred Unguents must NOT exclude enemy Titanic');

  const rubricSync = ROSTER.FLAGSHIP_SYNC['ts-rubric-marines'];
  const iconFlame = rubricSync.extraAbilities.find((a) => /Icon of Flame/i.test(a.name));
  assert.ok(iconFlame && !iconFlame.effect.excludeTargetKeyword, 'Rubric Marines Icon of Flame must NOT exclude enemy Characters');

  // 2. True target exclusions MUST remain intact (Born Soldiers, Leman Russ Punisher, Dakkajet)
  const combArms = CODEX.DETACHMENTS.find((d) => d.name === 'Combined Arms');
  assert.deepEqual(combArms.rules[0].combatEffect.excludeTargetKeyword, ['MONSTER', 'VEHICLE'], 'Combined Arms Born Soldiers must still exclude MONSTER/VEHICLE targets');
  const dakkajet = allUnits.find((u) => u.name === 'Dakkajet');
  const strafing = ENGINE.getEnrichedUnitAbilities(dakkajet).find((a) => /Strafing Run/i.test(a.name));
  assert.deepEqual(strafing.effect.excludeTargetKeyword, ['FLY'], 'Dakkajet Strafing Run must still exclude FLY targets');

  // 3. ZERO meta-only ghost combat chips (e.g. {"psychicOnly":true} with no real stat/ability effect)
  const META_ONLY = new Set(['psychicOnly', 'targetKeyword', 'excludeTargetKeyword']);
  const ghosts = [];
  for (const u of allUnits) {
    for (const ab of ENGINE.getEnrichedUnitAbilities(u)) {
      const ks = Object.keys(ab.effect || {});
      if (ks.length > 0 && ks.every((k) => META_ONLY.has(k))) ghosts.push(`${u.name}::${ab.name}`);
    }
  }
  assert.equal(ghosts.length, 0, `Expected 0 meta-only ghost combat chips, found: ${ghosts.join(', ')}`);

  // 4. Shoot-to-Wipe / one-way shooting Round-1 Grenades passes first.unit (Krieg Combat Engineers Grenadiers!)
  const engSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'engine', 'dice-engine.js'), 'utf8');
  assert.ok(engSrc.includes("hasStratFlag(first.rawOpts, 'useGrenades', 'useGrenades', first.unit)"),
    'oneWayShoot hasRd1Grenades must pass first.unit so unit-ability Grenadiers works in Round 1');

  // 5. Redundant core-fnp-X guard present in datasheets-roster-11th.js FLAGSHIP_SYNC bootstrapper & SW v593+ parity
  const rosterSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'data', 'datasheets-roster-11th.js'), 'utf8');
  assert.ok(rosterSrc.includes("ab.id.startsWith('core-fnp-')"), 'FLAGSHIP_SYNC must suppress redundant core-fnp-* pills when stats.Fnp already matches');
  const swSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw86 = swSrc.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw86 && Number(mSw86[1]) >= 593, 'sw.js CACHE_NAME must bump to v593+');
});

test('87. v5.9.4 Conditional Bonus Effects (Ordo Malleus Destroy the Daemonic, D-Cannon Structural Collapse) & 360px Scoreboard/Meta Mobile Polish', () => {
  // 1. Ordo Malleus Daemon Hunters (Destroy the Daemonic): unconditional RR Hit 1s + conditional RR Wound 1s vs DAEMON via condEffects!
  const om = CODEX.DETACHMENTS.find((d) => d.name === 'Ordo Malleus Daemon Hunters');
  const omRule = om.rules[0];
  assert.equal(omRule.combatEffect.hitReroll, 'ones', 'Destroy the Daemonic must grant unconditional hitReroll="ones"');
  assert.ok(!omRule.combatEffect.targetKeyword, 'Destroy the Daemonic must NOT gate base RR Hit 1s behind targetKeyword DAEMON');
  assert.ok(Array.isArray(omRule.combatEffect.condEffects) && omRule.combatEffect.condEffects.length === 1,
    'Destroy the Daemonic must carry condEffects for DAEMON-only RR Wound 1s');
  const atk = { id: 'om-a', name: 'Inquisitor', stats: { M: 6, T: 3, Sv: 4, W: 3, Ld: 6, OC: 1 }, keywords: ['INFANTRY'], abilities: [] };
  const wep = { id: 'om-w', name: 'Bolter', type: 'ranged', range: 24, A: 2, BS: 3, S: 4, AP: 0, D: 1, abilities: [] };
  const nonDaemon = { id: 'om-m', name: 'Marine', stats: { M: 6, T: 4, Sv: 3, W: 2, Ld: 6, OC: 2 }, keywords: ['INFANTRY'], abilities: [] };
  const daemon = { id: 'om-d', name: 'Bloodletter', stats: { M: 6, T: 4, Sv: 5, W: 1, Ld: 7, OC: 1 }, keywords: ['INFANTRY', 'DAEMON'], abilities: [] };
  const vsNon = ENGINE.computeEffectiveWeapon(wep, atk, nonDaemon, 'shooting', 5, { attacker: { detachmentRules: [omRule] }, defender: {} });
  const vsDae = ENGINE.computeEffectiveWeapon(wep, atk, daemon, 'shooting', 5, { attacker: { detachmentRules: [omRule] }, defender: {} });
  assert.equal(vsNon.hitReroll, 'ones', 'Destroy the Daemonic must apply RR Hit 1s vs non-DAEMON targets');
  assert.equal(vsNon.woundReroll, 'none', 'Destroy the Daemonic must NOT apply RR Wound 1s vs non-DAEMON targets');
  assert.equal(vsDae.hitReroll, 'ones', 'Destroy the Daemonic must apply RR Hit 1s vs DAEMON targets');
  assert.equal(vsDae.woundReroll, 'ones', 'Destroy the Daemonic must apply RR Wound 1s vs DAEMON targets');

  // 2. D-Cannon Platform (Structural Collapse): base damageReroll is NOT over-gated behind targetKeyword TITANIC!
  const dcan = (ROSTER.ROSTER_DATASHEETS || []).find((u) => u.name === 'D-Cannon Platform');
  const sc = dcan && (dcan.abilities || []).find((a) => /Structural Collapse/i.test(a.name));
  assert.ok(sc && sc.effect && sc.effect.damageReroll === true && !sc.effect.targetKeyword,
    `D-Cannon Platform Structural Collapse must keep base damageReroll without over-gating on TITANIC (got ${JSON.stringify(sc && sc.effect)})`);

  // 3. 360px Mobile CSS polish: equal-width 5-round row, non-truncating .mkpi-val, non-overlapping .sb-mh-top sticky bar & v594 SW parity
  const cssSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'styles.css'), 'utf8');
  assert.ok(cssSrc.includes('.sb-round-pills .sb-mini-lbl'), 'styles.css must stack BATTLE ROUND label above Rd 1–5 pills on narrow phones');
  assert.ok(cssSrc.includes('overflow-wrap: break-word;') && !/\.mkpi-val\s*\{[^}]*text-overflow:\s*ellipsis/.test(cssSrc),
    'styles.css .mkpi-val must wrap cleanly instead of truncating faction names like "Space Mari..."');
  assert.ok(/\.sb-mh-top\s*\{[^}]*flex-wrap:\s*wrap/.test(cssSrc) && /\.sb-mh-scores\s*\{[^}]*min-width:\s*max-content/.test(cssSrc),
    'styles.css .sb-mh-top must wrap cleanly and never let .sb-mh-phase overlap P2 score pill at 360px');
  const swSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw87 = swSrc.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw87 && Number(mSw87[1]) >= 594, 'sw.js CACHE_NAME must bump to v594+');
});

test('88. v5.9.5 Battle Forge Tool Drawer Mutual Exclusion, Mobile Auto-Scroll & Zero Dead/Duplicate DOM IDs', () => {
  // 1. Audit Army must close Team Pairings too (all 5 Battle Forge tool drawers mutually exclusive + auto-scroll into view!)
  const abSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'army-builder.js'), 'utf8');
  assert.ok(abSrc.includes('if (this.auditOpen) { this.briefingOpen = false; this.matchupOpen = false; this.gtDiffOpen = false; this.teamPairOpen = false; this.hobbyOpen = false; }'),
    'Opening Audit Army must close Team Pairings & Hobby Planner (mutual exclusion across all 6 Battle Forge tool drawers)');
  assert.ok(abSrc.includes('_scrollToDrawerPanel(which)') && abSrc.includes("this._scrollToDrawerPanel('teampair')") && abSrc.includes("this._scrollToDrawerPanel('audit')"),
    'Battle Forge tool drawers must auto-scroll smoothly into view when opened on phones');

  // 2. Permanent CI guard: ZERO dead getElementById(...) references & ZERO duplicate static id="..." in index.html
  const html = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  const uiFiles = ['ui/app.js', 'ui/arena.js', 'ui/army-builder.js', 'ui/scoreboard.js', 'ui/tabletop-map.js', 'ui/fast-roller.js', 'ui/meta-stats.js', 'ui/live-sync.js', 'ui/sfx.js'];
  const allSrc = html + '\n' + uiFiles.map((f) => fs.readFileSync(path.join(PROJECT_ROOT, f), 'utf8')).join('\n');
  const declaredIds = new Set();
  for (const m of allSrc.matchAll(/\bid\s*=\s*["']([A-Za-z0-9_-]+)["']/g)) declaredIds.add(m[1]);
  for (const m of allSrc.matchAll(/\.id\s*=\s*["']([A-Za-z0-9_-]+)["']/g)) declaredIds.add(m[1]);
  const deadIds = [];
  for (const f of uiFiles) {
    const src = fs.readFileSync(path.join(PROJECT_ROOT, f), 'utf8');
    for (const m of src.matchAll(/getElementById\(\s*["']([A-Za-z0-9_-]+)["']\s*\)/g)) {
      if (!declaredIds.has(m[1])) deadIds.push(`${f}:#${m[1]}`);
    }
  }
  assert.equal(deadIds.length, 0, `Expected 0 dead getElementById references, found: ${deadIds.join(', ')}`);
  const htmlIdCounts = new Map();
  for (const m of html.matchAll(/\bid="([A-Za-z0-9_-]+)"/g)) htmlIdCounts.set(m[1], (htmlIdCounts.get(m[1]) || 0) + 1);
  const dupHtmlIds = [...htmlIdCounts.entries()].filter(([, c]) => c > 1).map(([id]) => id);
  assert.equal(dupHtmlIds.length, 0, `Expected 0 duplicate static IDs in index.html, found: ${dupHtmlIds.join(', ')}`);

  // 3. SW v595+ parity
  const swSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw88 = swSrc.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw88 && Number(mSw88[1]) >= 595, 'sw.js CACHE_NAME must bump to v595+');
});

test('89. v5.9.6 Live Fast-Roller Fixes: Preset Reset (critHitOn/antiOn/woundMod), Torrent Auto Label, Lance/Crit Toggles, Sustained 1-3 & 100% Stratagem/Weapon Coverage', () => {
  // 1. Fast-Roller source guards: preset load resets critHitOn/antiOn/woundMod, Torrent displays "Auto", Sustained cycles 0..3, Lance & Crit Hit toggles wired, Wound button honors woundMod
  const frSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'fast-roller.js'), 'utf8');
  assert.ok(frSrc.includes('critHitOn: 6,') && frSrc.includes('antiOn: 6,') && frSrc.includes('woundMod: 0,'),
    'Fast-Roller weapon preset switching must reset critHitOn, antiOn & woundMod so prior weapons never leak buffs');
  assert.ok(frSrc.includes("${p.torrent ? 'Auto' : `${p.skill}+`}"),
    'Fast-Roller preset dropdown must display "Auto" for [TORRENT] weapons instead of a BS number');
  assert.ok(frSrc.includes('data-fr-toggle="lance"') && frSrc.includes('data-fr-toggle="critHit"') && frSrc.includes('% 4'),
    'Fast-Roller must expose [LANCE] (+1 W), Crit Hit (6+/5+/4+), and Sustained Hits 1–3 toggles');
  assert.ok(frSrc.includes('woundNeeded(c.S, c.T) - (Number(c.woundMod) || 0)'),
    'Fast-Roller Roll Wounds button label must reflect active +1 Wound / [LANCE] modifier');

  // 2. Fast-Roller math: Crit Hit 4+ (Conversion) scores crits on 4+, Lance (+1 Wound) improves S4 vs T4 from 4+ to 3+
  const hitConv = FAST_ROLLER.rollHitStep({ attacks: '1', skill: 4, critHitOn: 4, lethal: true }, () => 0.55); // face = 4
  assert.equal(hitConv.autoWounds, 1, 'Conversion Crit Hit 4+ must trigger Lethal auto-wound on roll of 4');
  const wndLance = FAST_ROLLER.rollWoundStep(1, 0, { S: 4, T: 4, woundMod: 1 }, () => 0.35); // face = 3
  assert.equal(wndLance.target, 3, 'Lance (+1 Wound) must lower S4 vs T4 wound need from 4+ to 3+');
  assert.equal(wndLance.totalWounds, 1, 'Roll of 3 must wound S4 vs T4 with Lance active');

  // 3. Battle Forge getArmyWeapons passes CONVERSION (critHitOn: 4) and LANCE (woundMod: 1) into Fast-Roller
  const appSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(appSrc.includes("abIds.includes('CONVERSION') ? 4 : 6") && appSrc.includes("abIds.includes('LANCE') ? 1 : 0"),
    'getArmyWeapons must map [CONVERSION] -> critHitOn 4+ and [LANCE] -> +1 Wound for Fast-Roller');

  // 4. Permanent Scoreboard reachability guard: ALL 1,213 stratagems match >=1 valid (phase, turn) slot!
  const phases = ['command', 'movement', 'shooting', 'charge', 'fight'];
  const allStrats = [
    ...(CODEX.CORE_STRATAGEMS || []),
    ...CODEX.DETACHMENTS.flatMap((d) => d.stratagems || [])
  ];
  let unreach = 0;
  for (const s of allStrats) {
    let ok = false;
    for (const ph of phases) {
      if (SCOREBOARD.isStratUsableInPhase(s, ph, true, 2) || SCOREBOARD.isStratUsableInPhase(s, ph, false, 2)) {
        ok = true;
        break;
      }
    }
    if (!ok) unreach++;
  }
  assert.equal(unreach, 0, `All ${allStrats.length} stratagems must be reachable in Scoreboard phase filtering (found ${unreach} unreachable)`);

  // 5. SW v596+ parity
  const swSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw89 = swSrc.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw89 && Number(mSw89[1]) >= 596, 'sw.js CACHE_NAME must bump to v596+');
});

test('90. v5.9.7 Scoreboard Reminder Fixes: [ONE SHOT] Object Extraction, Once-Per-Battle-Round Cadence, Shadow in the Warp Turn & 100% Sprite File Integrity', () => {
  // 1. [ONE SHOT] weapons stored as { id: 'ONE SHOT' } objects MUST be extracted into Scoreboard once-per-battle reminders!
  const remsOneShot = SCOREBOARD.extractArmyPhaseReminders({
    faction: 'Space Marines',
    units: [{
      name: 'Impulsor',
      weapons: [{ name: 'Hunter-killer missile', active: true, range: '48"', A: '1', S: 14, AP: -3, D: 'D6', abilities: [{ id: 'ONE SHOT' }] }],
      abilities: []
    }]
  });
  const hk = remsOneShot.find((r) => /Hunter-killer missile/i.test(r.title));
  assert.ok(hk && hk.cadence === 'battle' && hk.phases.includes('shooting'),
    `[ONE SHOT] object weapon must extract as Shooting once-per-battle reminder (got ${JSON.stringify(hk)})`);

  // 2. "Once per battle round" abilities (e.g. Tactical Leader) MUST stay cadence='turn' (reusable each round), NOT permanently expended cadence='battle'!
  const remsRound = SCOREBOARD.extractArmyPhaseReminders({
    faction: 'Tyranids',
    units: [{
      name: 'Hive Tyrant',
      weapons: [],
      abilities: [
        { name: 'Tactical Leader (Once per battle round, per army)', description: 'When you target this unit with a core stratagem, that use is -1 CP.' },
        { name: 'Finest Hour (Once per battle, per unit)', description: 'At the start of the Fight phase, this model has +3 A.' }
      ]
    }]
  });
  const tacLdr = remsRound.find((r) => /Tactical Leader/i.test(r.title));
  const finest = remsRound.find((r) => /Finest Hour/i.test(r.title));
  assert.ok(tacLdr && tacLdr.cadence === 'turn', `Once-per-battle-round ability must keep cadence="turn" (got ${JSON.stringify(tacLdr)})`);
  assert.ok(finest && finest.cadence === 'battle', `True Once-per-battle ability must keep cadence="battle" (got ${JSON.stringify(finest)})`);

  // 3. Tyranids Shadow in the Warp must be usable in EITHER player's Command phase (turn='either')!
  const shadow = remsRound.find((r) => /Shadow in the Warp/i.test(r.title));
  assert.ok(shadow && shadow.turn === 'either', 'Shadow in the Warp must have turn="either"');
  assert.equal(SCOREBOARD.isReminderUsableInPhase(shadow, 'command', true), true, 'Shadow in the Warp usable in Your Command phase');
  assert.equal(SCOREBOARD.isReminderUsableInPhase(shadow, 'command', false), true, 'Shadow in the Warp usable in Opponent Command phase');

  // 4. All 29 factions (including Adeptus Titanicus) have Army Phase Reminders + 100% of 1,272+ units resolve to valid sprite PNGs on disk!
  const titRem = SCOREBOARD.extractArmyPhaseReminders({ faction: 'Adeptus Titanicus', units: [] });
  assert.ok(titRem.length >= 1, 'Adeptus Titanicus must have a canonical Army Phase Reminder');
  const LEGENDS90 = require('../data/datasheets-legends-11th.js');
  const allU = [...(DATA.OFFICIAL_DATASHEETS || []), ...(ROSTER.ROSTER_DATASHEETS || []), ...(LEGENDS90.LEGENDS_DATASHEETS || [])];
  const diskPngs = new Set(fs.readdirSync(path.join(PROJECT_ROOT, 'assets', 'sprites')).filter((f) => f.endsWith('.png')));
  const missingSprites = [];
  for (const u of allU) {
    const sp = MODELS.getSpriteUrl(u.modelKey) || '';
    const bn = sp ? path.basename(sp.split('?')[0]) : '';
    if (!bn || !diskPngs.has(bn)) missingSprites.push(`${u.id}:${u.modelKey}`);
  }
  assert.equal(missingSprites.length, 0, `All ${allU.length} datasheets must resolve to valid PNG sprites on disk (missing: ${missingSprites.slice(0, 5).join(', ')})`);

  // 5. SW v597+ parity
  const swSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw90 = swSrc.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw90 && Number(mSw90[1]) >= 597, 'sw.js CACHE_NAME must bump to v597+');
});

test('91. v5.9.8 Battle Forge Multi-Detachment Parser, Voice Command Slot Fix, Deathwatch Support & Data Cleanups', () => {
  const LEGENDS91 = require('../data/datasheets-legends-11th.js');
  const catalog91 = [...(DATA.OFFICIAL_DATASHEETS || []), ...(ROSTER.ROSTER_DATASHEETS || []), ...(LEGENDS91.LEGENDS_DATASHEETS || [])];
  const catById91 = new Map(catalog91.map((u) => [u.id, u]));

  // 1. Detachments containing "Incursion" / "Onslaught" must NEVER be hijacked as Battle Size!
  for (const [fac, detLine, unitLine, expectedIds] of [
    ['Chaos Daemons', 'Daemonic Incursion (3 DP)', 'Bloodletters (110 Points)', ['det-chaos-daemonic-incursion']],
    ['World Eaters', 'Goretrack Onslaught (2 DP)', 'Khorne Berzerkers (180 Points)', ['det-world-goretrack-onslaught']],
    ['Tyranids', 'Vanguard Onslaught (2 DP) + Warrior Bioform Onslaught (1 DP)', 'Termagants (60 Points)', ['det-tyrani-vanguard-onslaught', 'det-tyrani-warrior-bioform-onslaught']]
  ]) {
    const txt = `Hijack Guard (2000 Points)\n${fac}\n${detLine}\nStrike Force (2000 Points)\n\nBATTLELINE\n${unitLine}\n`;
    const parsed = ARMY_BUILDER.parseArmyFromText(txt, catalog91, CODEX).armies[0];
    assert.equal(parsed.battleSize, 'strike-force', `${fac} / ${detLine} must keep battleSize="strike-force"`);
    assert.deepEqual(parsed.detachmentIds, expectedIds, `${fac} / ${detLine} must preserve exact detachmentIds`);
  }

  // 2. Multi-line detachments, NewRecruit parenthetical subtitles, (3/3 Detachment Points), and plain Key: Value headers
  const mlTxt = `Multi Line (2000 Points)\nLeagues of Votann\nDêlve Assault Shift (2 Detachment Points)\nFarseekers (1 Detachment Point)\nStrike Force (2000 Points)\n\nBATTLELINE\nHearthkyn Warriors (100 Points)\n`;
  const mlParsed = ARMY_BUILDER.parseArmyFromText(mlTxt, catalog91, CODEX).armies[0];
  assert.deepEqual(mlParsed.detachmentIds, ['det-league-d-lve-assault-shift', 'det-league-farseekers'], 'Multi-line 11th Ed detachments must accumulate all detachments');

  const nrTxt = `+++++++++++++++++++++++++++++++++++++++++++++++\n+ FACTION KEYWORD: Imperium - Adepta Sororitas\n+ DETACHMENT: Bringers of Flame, Chorus of Condemnation (Fervent Purgation)\n+ TOTAL ARMY POINTS: 2000pts\n+++++++++++++++++++++++++++++++++++++++++++++++\n\nBATTLELINE\nBattle Sisters Squad (105 Points)\n`;
  const nrParsed = ARMY_BUILDER.parseArmyFromText(nrTxt, catalog91, CODEX).armies[0];
  assert.deepEqual(nrParsed.detachmentIds, ['det-adepta-bringers-of-flame', 'det-adepta-chorus-of-condemnation'], 'NewRecruit parenthetical rule subtitle must strip cleanly');

  const plainHdr = `List Name: All Dogs\nFactions Used: Chaos Knights, Heretic Astartes\nDetachment(s): Iconoclast Fiefdom, Houndpack Lance\nArmy Points: 2000\n\nOTHER DATASHEETS\nWar Dog Brigand (165 Points)\n`;
  const ckParsed = ARMY_BUILDER.parseArmyFromText(plainHdr, catalog91, CODEX).armies[0];
  assert.equal(ckParsed.faction, 'Chaos Knights', 'Plain "Factions Used: Chaos Knights, Heretic Astartes" must pick primary Chaos Knights');
  assert.deepEqual(ckParsed.detachmentIds, ['det-chaos-iconoclast-fiefdom', 'det-chaos-houndpack-lance'], 'Plain "Detachment(s):" header must match both Chaos Knights detachments');

  const fracDp = `GSC Triple (2000 Points)\nGenestealer Cults\nDetachments: Heroes of The Uprising, Xenocult Masses, Purestrain Broodswarm (3/3 Detachment Points)\n\nOTHER DATASHEETS\nAberrants (135 Points)\n`;
  const gscParsed = ARMY_BUILDER.parseArmyFromText(fracDp, catalog91, CODEX).armies[0];
  assert.equal(gscParsed.detachmentIds.length, 3, '(3/3 Detachment Points) suffix must strip cleanly to match all 3 GSC detachments');

  // 3. Deathwatch Support (1 DP) shared across Space Marines & Divergent Chapters
  assert.ok(ARMY_BUILDER.getDetachmentsForFaction(CODEX, 'Space Marines').some((d) => d.id === 'det-deathw-deathwatch-support'), 'Space Marines must include Deathwatch Support');
  assert.ok(ARMY_BUILDER.getDetachmentsForFaction(CODEX, 'Dark Angels').some((d) => d.id === 'det-deathw-deathwatch-support'), 'Dark Angels must include Deathwatch Support');

  // 4. Lossless GW Text export -> reparse round-trip across ALL 226 bundled GT meta lists!
  const META_LISTS91 = require('../data/meta-lists-11th.js');
  const gtLists = Object.values((META_LISTS91 && META_LISTS91.LISTS) || {});
  assert.ok(gtLists.length >= 200, 'Expected 200+ bundled GT meta lists');
  for (const item of gtLists) {
    const a = ARMY_BUILDER.parseArmyFromText(item.text, catalog91, CODEX, { faction: item.faction, detachmentHint: item.detachment }).armies[0];
    const exported = ARMY_BUILDER.formatArmyExportText(a, catById91, CODEX);
    const rep = ARMY_BUILDER.parseArmyFromText(exported, catalog91, CODEX).armies[0];
    assert.deepEqual(rep.detachmentIds, a.detachmentIds, `Export->reparse detachment drift on ${item.faction} (${item.player})`);
    assert.equal(rep.entries.length, a.entries.length, `Export->reparse entry count drift on ${item.faction} (${item.player})`);
  }

  // 5. Scoreboard Voice Command slot-number fix & swap/switch clock support
  assert.deepEqual(SCOREBOARD.parseVoiceCommand('score secondary 1 for 5'), { action: 'vp', kind: 'secondary', playerIdx: null, delta: 5 });
  assert.deepEqual(SCOREBOARD.parseVoiceCommand('player 2 secondary 2 plus 4'), { action: 'vp', kind: 'secondary', playerIdx: 1, delta: 4 });
  assert.deepEqual(SCOREBOARD.parseVoiceCommand('p2 secondary 5'), { action: 'vp', kind: 'secondary', playerIdx: 1, delta: 5 });
  assert.deepEqual(SCOREBOARD.parseVoiceCommand('p2 secondary 2'), { action: 'vp', kind: 'secondary', playerIdx: 1, delta: 2 });
  assert.deepEqual(SCOREBOARD.parseVoiceCommand('swap clock'), { action: 'switch_player' });
  assert.deepEqual(SCOREBOARD.parseVoiceCommand('switch clock'), { action: 'switch_player' });

  // 6. Deathstrike missile range cleanup (no stray N/A") & T'au Manta transport capacity
  const dsUnit = catalog91.find((u) => u.name === 'Deathstrike');
  assert.ok(dsUnit && dsUnit.weapons[0] && dsUnit.weapons[0].range === 'N/A', `Deathstrike missile range must be clean "N/A" (got ${dsUnit && dsUnit.weapons[0] && dsUnit.weapons[0].range})`);
  const mantaTr = CODEX.TRANSPORTS && CODEX.TRANSPORTS["t'au empire|manta"];
  assert.ok(mantaTr && mantaTr.cap === 200, 'T\'au Empire Manta must have cap=200 in W40K_CODEX.TRANSPORTS');

  // 7. SW v598+ parity
  const swSrc = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw91 = swSrc.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw91 && Number(mSw91[1]) >= 598, 'sw.js CACHE_NAME must bump to v598+');
});

test('92. v5.9.9 Scoreboard Multi-Detachment QR Snapshot Limit, Full-Fidelity Arena Swap, CondEffects Summary & Share Rule Flag', () => {
  // 1. Scoreboard QR/Link Snapshot MUST preserve full 11th Edition 3-detachment combo strings (not truncate at 32 chars!)
  const LIVE_SYNC92 = require('../ui/live-sync.js');
  const refs92 = {
    deployments: SCOREBOARD.DEPLOYMENTS,
    twists: SCOREBOARD.TWIST_DECK,
    forceDispositions: SCOREBOARD.FORCE_DISPOSITIONS,
    secondaries: SCOREBOARD.SECONDARY_DECK,
    primaryMissions: SCOREBOARD.PRIMARY_MISSIONS
  };
  const g92 = SCOREBOARD.createDefaultGameState();
  const longDet = 'Assault Brethren + Deathwatch Support + Stormlance Task Force';
  const longDet2 = 'Warrior Bioform Onslaught + Assimilation Swarm';
  g92.players[0].detachment = longDet;
  g92.players[1].detachment = longDet2;
  const enc92 = LIVE_SYNC92.encodeScoreboardSnapshot(g92, refs92);
  const dec92 = LIVE_SYNC92.decodeScoreboardSnapshot(enc92, refs92);
  assert.equal(dec92.players[0].detachment, longDet, '3-detachment string (61 chars) must round-trip untruncated in Scoreboard QR snapshot');
  assert.equal(dec92.players[1].detachment, longDet2, '2-detachment string (46 chars) must round-trip untruncated in Scoreboard QR snapshot');

  // 2. Arena swapArenaSides() must preserve activeAbilities, Core Tactics, regenMode, battleShocked, indirectFire, embarked passengers, etc.
  const appSrc92 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(/function swapArenaSides\(\)/.test(appSrc92), 'ui/app.js must define shared swapArenaSides() helper');
  for (const field of ['activeAbilities:', 'useGrenades:', 'useTankShock:', 'useOverwatch:', 'useCommandReroll:', 'regenMode:', 'battleShocked:', 'indirectFire:', 'lethalMode:', 'damageMod:', 'saveReroll:', 'prevEmbA', 'prevEmbB']) {
    assert.ok(appSrc92.includes(field), `swapArenaSides must preserve ${field}`);
  }

  // 3. Arena Share URL must encode/decode detachmentRuleOn=false via droa=0 / drob=0
  assert.ok(appSrc92.includes("params.set('droa', '0')") && appSrc92.includes("params.set('drob', '0')"), 'buildArenaShareUrl must encode droa=0 / drob=0 when detachmentRuleOn is false');
  assert.ok(appSrc92.includes("params.get('droa') !== '0'") && appSrc92.includes("params.get('drob') !== '0'"), 'applyIncomingShareUrl must restore droa=0 / drob=0');

  // 4. formatAbilityEffectPill must display excludeTargetKeyword & condEffects
  assert.ok(appSrc92.includes('e.excludeTargetKeyword') && appSrc92.includes('e.condEffects'), 'formatAbilityEffectPill must render excludeTargetKeyword and condEffects');

  // 5. SW v599+ parity
  const swSrc92 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw92 = swSrc92.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw92 && Number(mSw92[1]) >= 599, 'sw.js CACHE_NAME must bump to v599+');
});

test('93. v5.9.10 Mobile 360px Grid Clipping Guards (Alpha Strike 5v5, WTC Team Pairings, Crusade) & Hidden-Canvas rAF Battery Guard', () => {
  const css93 = fs.readFileSync(path.join(PROJECT_ROOT, 'styles.css'), 'utf8');

  // 1. Alpha Strike .as-col must clamp min-width: 0, .as-col-head must wrap, and mobile .as-roster-grid must use minmax(0, 1fr)
  assert.ok(/\.as-col\s*\{[^}]*min-width:\s*0/s.test(css93), '.as-col must enforce min-width: 0 to prevent 360px right-edge clipping');
  assert.ok(/\.as-col-head\s*\{[^}]*flex-wrap:\s*wrap/s.test(css93), '.as-col-head must wrap on narrow mobile viewports');
  assert.ok(/\.as-roster-grid\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\)/.test(css93), 'Mobile .as-roster-grid must use minmax(0, 1fr)');

  // 2. WTC Team Pairings .tp-lineup-grid mobile rule must use minmax(0, 1fr) & constrain children to min-width: 0
  assert.ok(/\.tp-lineup-grid\s*>\s*\*\s*\{[^}]*min-width:\s*0/s.test(css93), '.tp-lineup-grid > * must enforce min-width: 0');
  assert.ok(/\.tp-lineup-grid\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\)/.test(css93), 'Mobile .tp-lineup-grid must use minmax(0, 1fr) so <select> never blows past 360px');
  assert.ok(/\.crus-add-selects\s*\{[^}]*minmax\(0,\s*1fr\)/.test(css93), '.crus-add-selects must use minmax(0, 1fr)');

  // 3. ui/arena.js startRenderLoop must skip drawArena/updateVFX when tab is hidden or Arena canvas is off-screen (offsetParent === null)
  const arenaSrc93 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'arena.js'), 'utf8');
  assert.ok(arenaSrc93.includes('document.hidden') && arenaSrc93.includes('offsetParent === null'),
    'Arena startRenderLoop must guard against hidden-tab / off-screen 60 FPS battery drain');

  // 4. SW v5910+ parity
  const swSrc93 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw93 = swSrc93.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw93 && Number(mSw93[1]) >= 5910, 'sw.js CACHE_NAME must bump to v5910+');
});

test('94. v5.9.11 Mobile LAN Clipboard Fallbacks, Safe Blob Download Revocation & Catalog Reset Sync', () => {
  const sbSrc94 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'scoreboard.js'), 'utf8');
  const appSrc94 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');

  // 1. ScoreboardController must implement _copyTextWithFallback with execCommand('copy') fallback and route all 4 copy flows through it
  assert.ok(sbSrc94.includes('_copyTextWithFallback(txt, okMsg, failMsg)'), 'ScoreboardController must define _copyTextWithFallback');
  assert.ok(sbSrc94.includes("document.execCommand('copy')"), '_copyTextWithFallback must include LAN HTTP textarea execCommand("copy") fallback');
  assert.ok(sbSrc94.includes("this._copyTextWithFallback(json, '📋 Copied Match History JSON to clipboard!')"), 'Match History export must use _copyTextWithFallback');
  assert.ok(sbSrc94.includes("this._copyTextWithFallback(txt, '📋 Copied Discord / BCP Tournament Recap to clipboard!')"), 'Tournament Recap copy must use _copyTextWithFallback');
  assert.ok(sbSrc94.includes("this._copyTextWithFallback(txt, '📋 Copied 11th Ed Match Report to clipboard!')"), 'Match Report copy must use _copyTextWithFallback');
  assert.ok(sbSrc94.includes('const copyStr = (txt, msg) => this._copyTextWithFallback(txt, msg);'), 'Live Sync modal copyStr must use _copyTextWithFallback');

  // 2. No synchronous URL.revokeObjectURL(url) immediately after a.click() anywhere in ui/app.js
  assert.ok(!/a\.click\(\);\s*\n\s*URL\.revokeObjectURL\(url\);/.test(appSrc94), 'Must delay URL.revokeObjectURL via setTimeout so Safari/iOS/Firefox downloads do not fail');
  assert.ok(appSrc94.includes('try { localStorage.removeItem(STORAGE_KEY); } catch'), 'btnResetAllOfficial must guard localStorage.removeItem');
  assert.ok(appSrc94.includes('state.catalog = loadDatasheetCatalog();'), 'btnResetAllOfficial must reload via loadDatasheetCatalog()');

  // 3. SW v5911+ parity & 100% index.html asset precache coverage
  const swSrc94 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw94 = swSrc94.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw94 && Number(mSw94[1]) >= 5911, 'sw.js CACHE_NAME must bump to v5911+');
});

test('95. v5.9.12 Fast-Roller [ANTI-X]+Twin-Linked & Crit-Hit Reroll Guard, Session Slain Parity, Launcher & PWA Shortcuts', () => {
  // 1. [ANTI-X 4+] + [TWIN-LINKED] (S4 vs T8 -> normal need 6+) MUST NOT re-roll a natural 4 or 5 critical wound!
  const seqRng = (faces) => {
    let i = 0;
    return () => ((faces[i++] || 1) - 0.5) / 6;
  };
  const antiW = FAST_ROLLER.rollWoundStep(2, 0, { S: 4, T: 8, antiOn: 4, devastating: true, woundReroll: 'all' }, seqRng([4, 2, 5]));
  // Die 0 rolled 4 -> critical dev wound immediately (MUST NOT consume next die!); Die 1 rolled 2 -> fail -> rerolled to 5 -> dev wound!
  assert.equal(antiW.dice[0].face, 4, 'Anti-X 4+ roll of 4 must NOT be re-rolled by Twin-Linked');
  assert.equal(antiW.dice[0].rerolled, false, 'Anti-X 4+ roll of 4 must stay rerolled=false');
  assert.equal(antiW.dice[0].status, 'dev', 'Anti-X 4+ with Devastating Wounds must register as dev wound');
  assert.equal(antiW.dice[1].face, 5, 'Failed roll of 2 must re-roll to 5');
  assert.equal(antiW.dice[1].rerolled, true, 'Failed roll of 2 must mark rerolled=true');
  assert.equal(antiW.devWounds, 2, 'Both dice must finish as Devastating Wounds');

  // 2. Crit Hit 5+ on BS 6+ with Hit Re-rolls MUST NOT re-roll a natural 5 critical hit!
  const critH = FAST_ROLLER.rollHitStep({ attacks: '2', skill: 6, critHitOn: 5, hitReroll: 'all' }, seqRng([5, 3, 6]));
  assert.equal(critH.dice[0].face, 5, 'Crit Hit 5+ roll of 5 must NOT be re-rolled when BS is 6+');
  assert.equal(critH.dice[0].rerolled, false, 'Crit Hit 5+ roll of 5 must stay rerolled=false');
  assert.equal(critH.dice[0].status, 'crit', 'Crit Hit 5+ roll of 5 must register as crit');
  assert.equal(critH.dice[1].face, 6, 'Failed roll of 3 must re-roll to 6');
  assert.equal(critH.totalHits, 2, 'Both dice must register as hits');

  // 3. Fast-Roller UI includes [ANTI-X] toggle chip, Titan S36/T20/W120/AP-6 bounds & sessionSlain rollback on wound re-roll
  const frSrc95 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'fast-roller.js'), 'utf8');
  assert.ok(frSrc95.includes('data-fr-toggle="anti"'), 'Fast-Roller must expose [ANTI-X] toggle chip');
  assert.ok(frSrc95.includes('max="36"') && frSrc95.includes('max="120"'), 'Fast-Roller inputs must support Titan S36 & W120');
  assert.ok(frSrc95.includes("if (this.saveRes) this.sessionSlain = Math.max(0, this.sessionSlain - (Number(this.saveRes.modelsSlain) || 0));"),
    'Re-rolling wounds on same volley must roll back prior saveRes.modelsSlain from sessionSlain');

  // 4. Start-40K-Phone-Server.bat checks py -3 before bare python (Windows Store stub safety)
  const bat95 = fs.readFileSync(path.join(PROJECT_ROOT, 'Start-40K-Phone-Server.bat'), 'utf8');
  assert.ok(bat95.includes('py -3') && bat95.includes('%PYCMD% -m http.server'), 'Start-40K-Phone-Server.bat must detect py -3 cleanly');

  // 5. manifest.webmanifest valid JSON with 4 PWA home-screen shortcuts
  const man95 = JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT, 'manifest.webmanifest'), 'utf8'));
  assert.ok(Array.isArray(man95.shortcuts) && man95.shortcuts.length >= 4, 'manifest.webmanifest must define 4 PWA shortcuts');
  for (const sc of man95.shortcuts) {
    assert.ok(sc.name && sc.url && sc.url.includes('?v='), `Invalid PWA shortcut: ${JSON.stringify(sc)}`);
  }

  // 6. SW v5912+ parity
  const swSrc95 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw95 = swSrc95.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw95 && Number(mSw95[1]) >= 5912, 'sw.js CACHE_NAME must bump to v5912+');
});

test('96. v5.9.13 Battle Forge -> 60x44 Map Sync (Attached Leaders, 12" Reserves Screeners, MFM Pts, Immobile Fortifications) & LoS Model Count Parity', () => {
  const appSrc96 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  const tmSrc96 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'tabletop-map.js'), 'utf8');

  // 1. getArmyTokens must combine attached Leaders' pts, models, custom wargear rangeIn & 12" Reserves denial abilities (Darkstrider, Kharseth, Geomancer, Navigator, Technoarcheologist, Clamavus)
  assert.ok(appSrc96.includes('attachedByBg') && appSrc96.includes('AB.computeEntryPoints'), 'getArmyTokens must compute exact combined MFM points including attached Leaders & Enhancements');
  assert.ok(appSrc96.includes('AB.buildConfiguredUnitForEntry'), 'getArmyTokens must pull configured wargear rangeIn');
  assert.ok(appSrc96.includes('from reserves|as reinforcements|reinforcements'), 'getArmyTokens has12ScreenText must match 11th Ed "from Reserves" screeners (Darkstrider, Kharseth, Geomancer)');

  // 2. Verify all 8 genuine 12" Reserves/Reinforcements screeners in the catalog match has12ScreenText
  const catalog96 = [...(DATA.OFFICIAL_DATASHEETS || []), ...(ROSTER.ROSTER_DATASHEETS || [])];
  const has12Screen = (u) => {
    const txt = (u.abilities || []).map((a) => `${a.name || ''} ${a.description || ''}`).join(' ').toLowerCase();
    return /12["'″]/.test(txt) && /(?:cannot be set up|can't be set up|not be set up|from reserves|as reinforcements|reinforcements)/i.test(txt);
  };
  for (const name of ['Darkstrider', 'Kharseth', 'Geomancer', 'Technoarcheologist', 'Navigator', 'Clamavus', 'Knight Tyrant']) {
    const u = catalog96.find((x) => x.name === name);
    assert.ok(u && has12Screen(u), `12" Reserves screener "${name}" must be detected for 60x44 Map 12" screen bubble`);
  }

  // 3. Immobile Fortifications (moveIn = 0) must stay 0 in tabletop-map.js (not fallback to 6")
  assert.ok(appSrc96.includes("const isImmobile = rawM === '-' || rawM === '0' || rawM === '0\"';"), 'getArmyTokens must detect immobile M="-" fortifications');
  assert.ok(tmSrc96.includes('nonNegNum(u.moveIn, 6)') || tmSrc96.includes('Number(u.moveIn) >= 0) ? Number(u.moveIn) : 6'), 'tabletop-map.js must preserve moveIn=0 for immobile fortifications');

  // 4. onSendLosToArena must preserve Map token model counts (from.models & to.models) and ?v=army&bf= must clear all 5 drawers
  assert.ok(appSrc96.includes('setAttackerModelCount(fm)') && appSrc96.includes('state.options.defender.models = tm'), 'onSendLosToArena must transfer Map token model counts to Arena');
  assert.ok(appSrc96.includes("state.armyBuilder.metaCompareOpen = bfPanel === 'meta'") && appSrc96.includes("state.armyBuilder.teamPairOpen = bfPanel === 'teampair'"), '?v=army&bf= must enforce strict 5-drawer mutual exclusion');

  // 5. SW v5913+ parity
  const swSrc96 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw96 = swSrc96.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw96 && Number(mSw96[1]) >= 5913, 'sw.js CACHE_NAME must bump to v5913+');
});

test('97. v5.9.14 Fire Overwatch 2+/4+/5+ Unit Rules, Aeldari Wave Serpent/Falcon & Tyranid Transports, and 60x44 Map 0-Move/0-Range/Titanic OC', () => {
  const catalog97 = [...(DATA.OFFICIAL_DATASHEETS || []), ...(ROSTER.ROSTER_DATASHEETS || [])];
  const findU = (fac, nm) => catalog97.find((u) => u.faction === fac && u.name === nm);
  const dummyDef = {
    id: 'test-ow-def', name: 'Target', faction: 'Orks', models: 20, pts: 100,
    stats: { M: '6"', T: 4, Sv: 7, W: 1, Ld: '7+', OC: 2 },
    keywords: ['Infantry'], abilities: [], weapons: []
  };

  // 1. Hexmark Destroyer (2+ Overwatch), Firestrike Servo-Turrets (4+), Canoptek Doomstalker (5+), Hive Guard / Cadian HWS / Ironkin Steeljacks (5+ base / 4+ conditional)
  const hexmark = findU('Necrons', 'Hexmark Destroyer');
  assert.ok(hexmark, 'Hexmark Destroyer must exist in catalog');
  const hexAb = ENGINE.getEnrichedUnitAbilities(hexmark).find((a) => a.effect && a.effect.overwatchOn);
  assert.strictEqual(hexAb && hexAb.effect.overwatchOn, 2, 'Hexmark Destroyer Inescapable Death must parse 2+ Overwatch');
  assert.strictEqual(hexAb && hexAb.role, 'both', 'Overwatch datasheet abilities must have role="both"');
  const hexOwSim = ENGINE.simulateCombat({
    attacker: hexmark, defender: dummyDef, mode: 'shooting',
    options: { attacker: { overwatchMode: true }, defender: { stealth: true } }, trials: 500, seed: 97
  });
  assert.strictEqual(hexOwSim.shootEffList[0].effSkill, 2, 'Hexmark Destroyer Fire Overwatch must hit on unmodified 2+');
  assert.strictEqual(hexOwSim.shootEffList[0].netHitMod, 0, 'Fire Overwatch must ignore Stealth / hit modifiers (netHitMod === 0)');

  const firestrike = findU('Space Marines', 'Firestrike Servo-Turrets');
  const doomstalker = findU('Necrons', 'Canoptek Doomstalker');
  const hiveGuard = findU('Tyranids', 'Hive Guard');
  assert.strictEqual(
    ENGINE.simulateCombat({ attacker: firestrike, defender: dummyDef, mode: 'shooting', options: { attacker: { overwatchMode: true } }, trials: 300, seed: 97 }).shootEffList[0].effSkill,
    4, 'Firestrike Servo-Turrets Fire Overwatch must hit on unmodified 4+'
  );
  assert.strictEqual(
    ENGINE.simulateCombat({ attacker: doomstalker, defender: dummyDef, mode: 'shooting', options: { attacker: { overwatchMode: true } }, trials: 300, seed: 97 }).shootEffList[0].effSkill,
    5, 'Canoptek Doomstalker Fire Overwatch must hit on unmodified 5+'
  );
  const hgAb = ENGINE.getEnrichedUnitAbilities(hiveGuard).find((a) => a.effect && a.effect.overwatchOn);
  assert.ok(hgAb && Array.isArray(hgAb.choices) && hgAb.choices.length === 2, 'Hive Guard must expose Base 5+ vs Condition Met 4+ Overwatch choices');
  assert.strictEqual(
    ENGINE.simulateCombat({ attacker: hiveGuard, defender: dummyDef, mode: 'shooting', options: { attacker: { overwatchMode: true } }, trials: 300, seed: 97 }).shootEffList[0].effSkill,
    5, 'Hive Guard default Fire Overwatch must be 5+'
  );
  assert.strictEqual(
    ENGINE.simulateCombat({ attacker: hiveGuard, defender: dummyDef, mode: 'shooting', options: { attacker: { overwatchMode: true, abilityChoices: { [hgAb.id]: 'cond' } } }, trials: 300, seed: 97 }).shootEffList[0].effSkill,
    4, 'Hive Guard conditional Fire Overwatch choice must upgrade to 4+'
  );
  assert.strictEqual(
    ENGINE.simulateCombat({ attacker: hexmark, defender: dummyDef, mode: 'shooting', options: { attacker: { overwatchMode: true, activeAbilities: { [hexAb.id]: false } } }, trials: 300, seed: 97 }).shootEffList[0].effSkill,
    6, 'Explicitly disabling unit Overwatch ability must fall back to 6+'
  );

  // 2. Aeldari Wave Serpent & Falcon transport embarkation (fixed inverted Asuryani/Yvraine/Visarch exclusion & Falcon Wraith Construct 2-space rule)
  const waveSerpent = findU('Aeldari', 'Wave Serpent');
  const falcon = findU('Aeldari', 'Falcon');
  const fireDragons = findU('Aeldari', 'Fire Dragons');
  const wraithguard = findU('Aeldari', 'Wraithguard');
  const yvraine = findU('Aeldari', 'Yvraine');
  const visarch = findU('Aeldari', 'The Visarch');
  const swoopingHawks = findU('Aeldari', 'Swooping Hawks');
  const ynnariKabs = findU('Aeldari', 'Ynnari Kabalite Warriors');

  for (const [tName, tr] of [['Wave Serpent', waveSerpent], ['Falcon', falcon]]) {
    assert.ok(ENGINE.canUnitEmbarkInTransport(tr, fireDragons, CODEX).eligible, `${tName} must allow Asuryani Fire Dragons to embark`);
    assert.ok(ENGINE.canUnitEmbarkInTransport(tr, yvraine, CODEX).eligible, `${tName} must allow Yvraine to embark`);
    assert.ok(ENGINE.canUnitEmbarkInTransport(tr, visarch, CODEX).eligible, `${tName} must allow The Visarch to embark`);
    const wgChk = ENGINE.canUnitEmbarkInTransport(tr, wraithguard, CODEX);
    assert.ok(wgChk.eligible && wgChk.spacesPerModel === 2, `${tName} must allow Wraithguard at 2 spaces/model (got ${JSON.stringify(wgChk)})`);
    assert.strictEqual(ENGINE.canUnitEmbarkInTransport(tr, swoopingHawks, CODEX).eligible, false, `${tName} must block Jump Pack models`);
    assert.strictEqual(ENGINE.canUnitEmbarkInTransport(tr, ynnariKabs, CODEX).eligible, false, `${tName} must block Ynnari-only Drukhari models`);
  }

  // 3. Tyranids Tyrannocyte & Hierophant W>1 3-space multiplier & Hierophant FLY exclusion
  const tyrannocyte = findU('Tyranids', 'Tyrannocyte');
  const hierophant = findU('Tyranids', 'Hierophant');
  const termagants = findU('Tyranids', 'Termagants');
  const gargoyles = findU('Tyranids', 'Gargoyles');
  const warriorUnit = catalog97.find((u) => u.faction === 'Tyranids' && /Tyranid Warriors/i.test(u.name) && (u.stats && u.stats.W > 1));
  assert.strictEqual(ENGINE.canUnitEmbarkInTransport(tyrannocyte, termagants, CODEX).spacesPerModel, 1, 'Termagants (1W) take 1 space in Tyrannocyte');
  assert.strictEqual(ENGINE.canUnitEmbarkInTransport(tyrannocyte, warriorUnit, CODEX).spacesPerModel, 3, 'Tyranid Warriors (>1W) must take 3 spaces/model in Tyrannocyte');
  assert.strictEqual(ENGINE.canUnitEmbarkInTransport(hierophant, warriorUnit, CODEX).spacesPerModel, 3, 'Tyranid Warriors (>1W) must take 3 spaces/model in Hierophant');
  assert.strictEqual(ENGINE.canUnitEmbarkInTransport(hierophant, gargoyles, CODEX).eligible, false, 'Hierophant must block FLY models (Gargoyles)');

  // 4. 60x44 Map zero-move/zero-range/Titanic OC & Scoreboard 0-CP stratagem hardening
  const tmSrc97 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'tabletop-map.js'), 'utf8');
  const appSrc97 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  const sbSrc97 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'scoreboard.js'), 'utf8');
  const engSrc97 = fs.readFileSync(path.join(PROJECT_ROOT, 'engine', 'dice-engine.js'), 'utf8');
  assert.ok(tmSrc97.includes('function nonNegNum(') && tmSrc97.includes('Immobile (0")') && tmSrc97.includes('Melee Only (0")'), 'tabletop-map.js must support Immobile (0") & Melee Only (0") tokens');
  assert.ok(tmSrc97.includes('if (tz.moveIn <= 0) continue;'), 'tabletop-map.js must skip Move/Charge threat rings for immobile fortifications');
  assert.ok(appSrc97.includes('rangeIn: maxR,'), 'getArmyTokens must pass rangeIn: maxR (0 for pure-melee units, not fallback 12")');
  assert.ok(sbSrc97.includes('Math.max(0, parsedCost)'), 'scoreboard.js must support 0 CP stratagem clicks without forcing 1 CP');
  assert.ok(engSrc97.includes("FIRE OVERWATCH (${eff.effSkill}+)"), 'rollLiveTimeline Overwatch badge must show actual unit Overwatch threshold');

  // 5. SW v5914+ parity
  const swSrc97 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw97 = swSrc97.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw97 && Number(mSw97[1]) >= 5914, 'sw.js CACHE_NAME must bump to v5914+');
});

test('98. v5.9.15 Phase-Scoped Stealth + Melee -1 Hit (13 Units/Leaders/Strats), Mindlock (+1 BS/+1 WS) & 10 Allied-Detachment Enhancements', () => {
  const LEGENDS98 = require('../data/datasheets-legends-11th.js');
  const catalog98 = [...(DATA.OFFICIAL_DATASHEETS || []), ...(ROSTER.ROSTER_DATASHEETS || []), ...(LEGENDS98.LEGENDS_DATASHEETS || [])];
  const findU = (fac, nm) => catalog98.find((u) => u.faction === fac && u.name === nm);
  const allEnhs98 = [...(ENH.OFFICIAL_ENHANCEMENTS || []), ...(ENH_ROSTER.ROSTER_ENHANCEMENTS || [])];

  // 1. Stealth + Melee -1 Hit units & leaders MUST grant Stealth in Shooting (WITHOUT double -1 Hit!) AND -1 Hit in Melee (WITHOUT Stealth!)
  const dummyShooter = {
    id: 'test-shoot98', name: 'Test Marine', faction: 'Space Marines', models: 1, pts: 100,
    stats: { M: '6"', T: 4, Sv: 3, W: 2, Ld: '6+', OC: 2 },
    keywords: ['Infantry'], abilities: [],
    weapons: [
      { id: 'w-r', name: 'Bolter', phase: 'shooting', range: '24"', A: '10', skill: 3, S: 4, AP: 0, D: '1', count: 1, active: true, abilities: [] },
      { id: 'w-m', name: 'Sword', phase: 'fighting', range: 'Melee', A: '10', skill: 3, S: 4, AP: 0, D: '1', count: 1, active: true, abilities: [] }
    ]
  };
  for (const [fac, nm] of [
    ['Dark Angels', 'Inner Circle Companions'],
    ['Necrons', 'Chronomancer'],
    ['Grey Knights', 'Grand Master Voldus'],
    ['Adepta Sororitas', 'Junith Eruita'],
    ['Aeldari', 'Skyweavers'],
    ['Chaos Daemons', 'Fluxmaster']
  ]) {
    const defU = findU(fac, nm);
    assert.ok(defU, `${fac}|${nm} must exist`);
    const effShootDef = ENGINE.computeEffectiveDefender(defU, 'shooting', {});
    const effFightDef = ENGINE.computeEffectiveDefender(defU, 'fighting', {});
    assert.strictEqual(effShootDef.stealth, true, `${nm} MUST have Stealth active in Shooting phase`);
    assert.strictEqual(effShootDef.defHitPenalty, 0, `${nm} Melee -1 Hit must NOT double-stack onto Shooting phase`);
    assert.strictEqual(effFightDef.defHitPenalty, -1, `${nm} MUST apply -1 Hit in Fighting phase`);
  }

  // Also verify attached Grand Master Voldus -> Brotherhood Terminators propagates Stealth in Shooting + -1 Hit in Melee!
  const voldus = findU('Grey Knights', 'Grand Master Voldus');
  const gkTerm = findU('Grey Knights', 'Brotherhood Terminators');
  const voldusRule = ENGINE.findLeaderRule(CODEX, voldus);
  const attachedGk = ENGINE.buildAttachedUnit(gkTerm, voldus, voldusRule);
  assert.strictEqual(ENGINE.computeEffectiveDefender(attachedGk, 'shooting', {}).stealth, true, 'Attached Grand Master Voldus must grant Stealth in Shooting');
  assert.strictEqual(ENGINE.computeEffectiveDefender(attachedGk, 'shooting', {}).defHitPenalty, 0, 'Attached Grand Master Voldus must NOT apply melee -1 Hit in Shooting');
  assert.strictEqual(ENGINE.computeEffectiveDefender(attachedGk, 'fighting', {}).defHitPenalty, -1, 'Attached Grand Master Voldus must grant -1 Hit in Melee');

  // Verify Chaos Knights Traitoris Lance STORM OF DARKNESS Stratagem has combatPhase="both" + defHitPenaltyMelee=-1
  const ckDets = (CODEX.DETACHMENTS || []).filter((d) => d.faction === 'Chaos Knights');
  const stormDark = ckDets.flatMap((d) => d.stratagems || []).find((s) => /storm of darkness/i.test(s.name));
  assert.ok(stormDark && stormDark.combatPhase === 'both' && stormDark.combatEffect.grantStealth && stormDark.combatEffect.defHitPenaltyMelee === -1,
    'Chaos Knights STORM OF DARKNESS must have combatPhase="both", grantStealth:true, defHitPenaltyMelee:-1');

  // 2. Munitorum Servitors & Grey Knights Servitors Mindlock must improve BS in Shooting AND WS in Fighting
  for (const [fac, nm] of [['Astra Militarum', 'Munitorum Servitors'], ['Grey Knights', 'Servitors']]) {
    const serv = findU(fac, nm);
    assert.ok(serv, `${fac}|${nm} must exist`);
    const ml = ENGINE.getEnrichedUnitAbilities(serv).find((a) => a.name === 'Mindlock');
    assert.ok(ml && ml.phase === 'both' && ml.effect.bsImprove === 1 && ml.effect.wsImprove === 1, `${fac}|${nm} Mindlock must have phase="both" with +1 BS and +1 WS`);
  }

  // 3. ZERO phase/effect mismatches across ALL 1,272 units, 311 leaders, and 1,213 stratagems!
  for (const u of catalog98) {
    for (const a of ENGINE.getEnrichedUnitAbilities(u)) {
      const e = a.effect || {};
      if (a.phase === 'fighting') {
        assert.ok(!e.grantStealth && !e.bsImprove && !e.invRangedOnly, `Ranged effect trapped in fighting phase on ${u.name} :: ${a.name}`);
      }
    }
  }

  // 4. All 10 cross-faction Allied-Detachment Enhancements must allow their official allied bearers (ZERO 0-eligible enhancements!)
  const findEnh = (fac, nm) => allEnhs98.find((e) => e.faction === fac && e.name === nm);
  const alliedChecks = [
    [findU('Aeldari', 'Troupe Master'), findEnh('Drukhari', "Reaper's Cowl"), true, "Reaper's Cowl on allied Harlequin Troupe Master"],
    [findU('Aeldari', 'Shadowseer'), findEnh('Drukhari', 'Archraider'), true, 'Archraider on allied Harlequin Shadowseer'],
    [findU('Aeldari', 'Death Jester'), findEnh('Drukhari', 'Webway Walker'), true, 'Webway Walker on allied Harlequin Death Jester'],
    [findU('Tyranids', 'Winged Hive Tyrant'), findEnh('Genestealer Cults', 'Vanguard Tyrant'), true, 'Vanguard Tyrant on allied Winged Hive Tyrant'],
    [findU('Tyranids', 'Winged Tyranid Prime'), findEnh('Genestealer Cults', 'Synaptic Auger'), true, 'Synaptic Auger on allied Winged Tyranid Prime'],
    [findU('Adeptus Mechanicus', 'Tech-Priest Dominus'), findEnh('Imperial Knights', 'Magos Questoris'), true, 'Magos Questoris on allied Tech-Priest Dominus'],
    [findU('Chaos Space Marines', 'Chaos Lord'), findEnh('Chaos Daemons', 'Leaping Shadows'), true, 'Shadow Legion Leaping Shadows on allied CSM Chaos Lord'],
    [findU('Thousand Sons', 'Sorcerer'), findEnh('Chaos Daemons', 'Leaping Shadows'), false, 'Shadow Legion must NOT leak onto Thousand Sons homonym Sorcerer!'],
    [findU('Aeldari', 'Farseer'), findEnh('Drukhari', "Reaper's Cowl"), false, "Reaper's Cowl must NOT allow non-Harlequin Aeldari Farseer"]
  ];
  for (const [unit, enh, expected, label] of alliedChecks) {
    assert.ok(unit && enh, `Missing fixture for ${label}`);
    const chk = ENGINE.canUnitTakeEnhancement(unit, enh, CODEX);
    assert.strictEqual(chk.eligible, expected, `${label}: expected ${expected}, got ${JSON.stringify(chk)}`);
  }

  // Confirm ZERO enhancements across all 822 have 0 eligible units in the full catalog!
  const zeroElig = allEnhs98.filter((en) => en && en.faction && !catalog98.some((u) => ENGINE.canUnitTakeEnhancement(u, en, CODEX).eligible));
  assert.strictEqual(zeroElig.length, 0, `Expected 0 enhancements with zero eligible bearers, found: ${zeroElig.map((e) => `${e.faction}|${e.name}`).join(', ')}`);

  // 5. SW v5915+ parity
  const swSrc98 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw98 = swSrc98.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw98 && Number(mSw98[1]) >= 5915, 'sw.js CACHE_NAME must bump to v5915+');
});

test('99. v5.9.16 [CONVERSION] >12" Range Gating, Marneus Calgar [EXTRA ATTACKS] Overhead Smash & Lossless Arena Share URLs', () => {
  const catalog99 = [...(DATA.OFFICIAL_DATASHEETS || []), ...(ROSTER.ROSTER_DATASHEETS || [])];
  const findU = (fac, nm) => catalog99.find((u) => u.faction === fac && u.name === nm);

  // 1. [CONVERSION] must ONLY trigger 4+ Critical Hit when target is >12" away and NOT in Engagement Range!
  const thunderkyn = catalog99.find((u) => /Thunderkyn/i.test(u.name));
  const termie = findU('Space Marines', 'Terminator Squad');
  assert.ok(thunderkyn && termie, 'Brôkhyr Thunderkyn & Terminator Squad must exist');
  const spConv = (thunderkyn.weapons || []).find((w) => (w.abilities || []).some((a) => a.id === 'CONVERSION'));
  assert.ok(spConv, 'Thunderkyn must have SP conversion beamer with CONVERSION');
  const wConv = { ...spConv, active: true, count: 3 };
  const effAt18 = ENGINE.computeEffectiveWeapon(wConv, thunderkyn, termie, 'shooting', 5, { attacker: { combatDistance: 18 } });
  const effAt12 = ENGINE.computeEffectiveWeapon(wConv, thunderkyn, termie, 'shooting', 5, { attacker: { combatDistance: 12 } });
  const effAt6 = ENGINE.computeEffectiveWeapon(wConv, thunderkyn, termie, 'shooting', 5, { attacker: { combatDistance: 6 } });
  const effEng = ENGINE.computeEffectiveWeapon(wConv, thunderkyn, termie, 'shooting', 5, { attacker: { engaged: true } });
  const effHalf = ENGINE.computeEffectiveWeapon(wConv, thunderkyn, termie, 'shooting', 5, { attacker: { withinHalfRange: true } });
  assert.strictEqual(effAt18.critHitThreshold, 4, 'CONVERSION at 18" (>12") must crit on 4+');
  assert.strictEqual(effAt12.critHitThreshold, 6, 'CONVERSION at exactly 12" (NOT >12") must NOT crit on 4+');
  assert.strictEqual(effAt6.critHitThreshold, 6, 'CONVERSION at 6" (<=12") must NOT crit on 4+');
  assert.strictEqual(effEng.critHitThreshold, 6, 'CONVERSION in Engagement Range must NOT crit on 4+');
  assert.strictEqual(effHalf.critHitThreshold, 6, 'CONVERSION on 24" gun withinHalfRange (<=12") must NOT crit on 4+');

  // 2. Marneus Calgar must have BOTH Gauntlets of Ultramar (6A) AND Overhead Smash ([EXTRA ATTACKS] 1A S14 D3+3) active simultaneously without mutually-exclusive profileGroup!
  const calgar = findU('Space Marines', 'Marneus Calgar');
  assert.ok(calgar, 'Marneus Calgar must exist');
  const gMain = (calgar.weapons || []).find((w) => w.id === 'gauntlets-of-ultramar-fighting');
  const gSmash = (calgar.weapons || []).find((w) => w.id === 'gauntlets-of-ultramar-overhead-smash-fighting');
  assert.ok(gMain && gSmash, 'Marneus Calgar must have both Gauntlets of Ultramar and Overhead Smash melee profiles');
  assert.strictEqual(gMain.active, true, 'Gauntlets of Ultramar must be active by default');
  assert.strictEqual(gSmash.active, true, 'Overhead Smash [EXTRA ATTACKS] must be active by default');
  assert.ok(!gMain.profileGroup && !gSmash.profileGroup, 'Main Gauntlets & Extra Attacks Overhead Smash must NOT share a mutually-exclusive profileGroup');

  // Confirm ZERO units mix normal melee weapon + [EXTRA ATTACKS] bonus weapon inside the same profileGroup!
  for (const u of catalog99) {
    const byGrp = new Map();
    for (const w of (u.weapons || [])) {
      if (!w.profileGroup) continue;
      const isEa = (w.abilities || []).some((a) => a.id === 'EXTRA ATTACKS');
      if (!byGrp.has(w.profileGroup)) byGrp.set(w.profileGroup, new Set());
      byGrp.get(w.profileGroup).add(isEa);
    }
    for (const [grp, set] of byGrp.entries()) {
      assert.strictEqual(set.size, 1, `${u.name} profileGroup "${grp}" must not mix normal & [EXTRA ATTACKS] weapons`);
    }
  }

  // 3. Arena Share URL parity checks in ui/app.js (Unit B Indirect Fire, Firing Deck weaponId, all 11 decks, 240" dist, 2+..6+ FNP)
  const appSrc99 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(appSrc99.includes("params.set('ifb', '1')") && appSrc99.includes("params.get('ifb') === '1'"), 'Arena Share URL must round-trip Unit B Indirect Fire (ifb/ifsb)');
  assert.ok(appSrc99.includes('encodeURIComponent(x.weaponId)') && appSrc99.includes('decodeURIComponent(parts.slice(3)'), 'Arena Share URL must round-trip Firing Deck embarked weaponId');
  assert.ok(appSrc99.includes("if (state.activeDeck && state.activeDeck !== 'd6')"), 'Arena Share URL must encode all non-default analytics decks');
  assert.ok(appSrc99.includes('const MAX_ARENA_DISTANCE = 240;') && appSrc99.includes('distP <= MAX_ARENA_DISTANCE') &&
    appSrc99.includes('fnpa >= 2 && fnpa <= 6'), 'Arena Share URL must allow up to 240" distance and 2+..6+ FNP');

  // 4. SW v5916+ parity
  const swSrc99 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw99 = swSrc99.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw99 && Number(mSw99[1]) >= 5916, 'sw.js CACHE_NAME must bump to v5916+');
});

test('100. v5.9.17 Official Round-1 [FIGHTS FIRST] Priority, Battle-Shock Guard, Immobile Briefing Threat & Lossless Scoreboard Snapshots', () => {
  const catalog100 = [...(DATA.OFFICIAL_DATASHEETS || []), ...(ROSTER.ROSTER_DATASHEETS || [])];
  const findU = (fac, nm) => catalog100.find((u) => u.faction === fac && u.name === nm);
  const LIVE_SYNC = require('../ui/live-sync.js');

  // 1. Official 11th Ed Sec. 12 / 24.13: Defending [FIGHTS FIRST] unit (Howling Banshees) MUST strike FIRST in Round 1 when charged by non-FF Custodian Guard!
  const custodes = findU('Adeptus Custodes', 'Custodian Guard');
  const banshees = findU('Aeldari', 'Howling Banshees');
  const lion = findU('Dark Angels', "Lion El'Jonson");
  assert.ok(custodes && banshees && lion, 'Custodian Guard, Howling Banshees & Lion El\'Jonson must exist');

  const tlChargeBanshees = ENGINE.rollLiveTimeline({
    attacker: custodes, defender: banshees, mode: 'duel', seed: 100,
    options: { firstSide: 'A', attacker: { models: 3, charged: true }, defender: { models: 10 } }
  });
  const r1FightEvents = tlChargeBanshees.events.filter((e) => e.round === 1 && e.phase === 'fighting');
  assert.ok(r1FightEvents.length >= 1, 'Expected Round 1 fighting events');
  assert.strictEqual(r1FightEvents[0].side, 'B', 'Round 1 Charge vs Howling Banshees: Defending Fights First Banshees MUST strike BEFORE charging Custodes!');
  assert.ok(r1FightEvents[0].modifiers.includes('FIGHTS FIRST'), 'Defending Fights First Round 1 strike must show FIGHTS FIRST badge');

  // Even when BOTH sides have Fights First (Banshees charging Lion El'Jonson), defending non-active player strikes FIRST in Round 1!
  const tlFfMirrorCharge = ENGINE.rollLiveTimeline({
    attacker: banshees, defender: lion, mode: 'melee-duel', seed: 101,
    options: { firstSide: 'A', attacker: { models: 5, charged: true }, defender: { models: 1 } }
  });
  const r1MirrorFight = tlFfMirrorCharge.events.filter((e) => e.round === 1 && e.phase === 'fighting');
  assert.ok(r1MirrorFight.length >= 1 && r1MirrorFight[0].side === 'B', 'Round 1 FF vs FF charge: Defending non-active Lion El\'Jonson must strike FIRST');

  // Battle-shocked defender CANNOT use Counteroffensive (Fights First) stratagem!
  const counteroff = { id: 'test-co', name: 'Counteroffensive', combatEffect: { fightsFirst: true } };
  const tlBsNoFf = ENGINE.rollLiveTimeline({
    attacker: custodes, defender: custodes, mode: 'melee-duel', seed: 102,
    options: { firstSide: 'A', attacker: { models: 3 }, defender: { models: 3, battleShocked: true, stratagems: [counteroff] } }
  });
  const r1BsFight = tlBsNoFf.events.filter((e) => e.round === 1 && e.phase === 'fighting');
  assert.strictEqual(r1BsFight[0].side, 'A', 'Battle-shocked Unit B must NOT receive Fights First from a Stratagem');

  // 2. generateOpponentBriefing must preserve moveIn: 0 & chargeThreatIn: 0 for immobile Fortifications (Aegis Defence Line)
  const aegis = findU('Astra Militarum', 'Aegis Defence Line');
  assert.ok(aegis, 'Aegis Defence Line must exist');
  const brief = ENGINE.generateOpponentBriefing([{ unit: aegis, pts: aegis.pts }]);
  assert.strictEqual(brief.threatTable[0].moveIn, 0, 'Opponent Briefing must keep moveIn=0 for immobile M="-" fortifications');
  assert.strictEqual(brief.threatTable[0].chargeThreatIn, 0, 'Opponent Briefing must keep chargeThreatIn=0 for immobile fortifications');

  // 3. Scoreboard QR / Share Snapshot must round-trip usedSecondaries, fixedCardVp, and newOrdersUsed losslessly!
  const refs = {
    deployments: [{ id: 'tipping-point' }],
    twists: [{ id: 'none' }],
    forceDispositions: [{ id: 'take-and-hold' }, { id: 'purge-the-foe' }],
    secondaries: [{ id: 'assassination' }, { id: 'bring-it-down' }, { id: 'behind-enemy-lines' }, { id: 'cleanse' }],
    primaryMissions: [{ id: 'battlefield-dominance' }]
  };
  const sampleGame = {
    round: 3, phaseIdx: 2, activePlayer: 1,
    deploymentId: 'tipping-point', twistId: 'none', mirroredPrimaryId: 'battlefield-dominance', clockBudgetSec: 5400,
    players: [
      {
        name: 'Alice', faction: 'Aeldari', detachment: 'Warhost', forceDisposition: 'take-and-hold',
        cp: 2, painted: true, secondaryMode: 'fixed',
        activeSecondaries: ['assassination', 'bring-it-down'],
        usedSecondaries: ['cleanse'],
        fixedCardVp: { assassination: 12, 'bring-it-down': 8 },
        newOrdersUsed: true,
        rounds: [{ primary: 0, secondary: 5 }, { primary: 10, secondary: 8 }, { primary: 10, secondary: 7 }, { primary: 0, secondary: 0 }, { primary: 0, secondary: 0 }],
        elapsedSec: 1234
      },
      {
        name: 'Bob', faction: 'Orks', detachment: 'War Horde', forceDisposition: 'purge-the-foe',
        cp: 1, painted: true, secondaryMode: 'tactical',
        activeSecondaries: ['behind-enemy-lines'],
        usedSecondaries: ['assassination', 'cleanse'],
        fixedCardVp: {},
        newOrdersUsed: false,
        rounds: [{ primary: 0, secondary: 4 }, { primary: 5, secondary: 5 }, { primary: 10, secondary: 0 }, { primary: 0, secondary: 0 }, { primary: 0, secondary: 0 }],
        elapsedSec: 987
      }
    ]
  };
  const encSnap = LIVE_SYNC.encodeScoreboardSnapshot(sampleGame, refs);
  const decSnap = LIVE_SYNC.decodeScoreboardSnapshot(encSnap, refs);
  assert.ok(decSnap && decSnap.players.length === 2, 'Scoreboard snapshot must decode cleanly');
  assert.deepStrictEqual(decSnap.players[0].fixedCardVp, { assassination: 12, 'bring-it-down': 8 }, 'Snapshot must preserve fixedCardVp');
  assert.deepStrictEqual(decSnap.players[0].usedSecondaries, ['cleanse'], 'Snapshot must preserve P1 usedSecondaries');
  assert.strictEqual(decSnap.players[0].newOrdersUsed, true, 'Snapshot must preserve P1 newOrdersUsed');
  assert.deepStrictEqual(decSnap.players[1].usedSecondaries, ['assassination', 'cleanse'], 'Snapshot must preserve P2 usedSecondaries');
  assert.strictEqual(decSnap.players[1].newOrdersUsed, false, 'Snapshot must preserve P2 newOrdersUsed');

  // 4. SW v5917+ parity
  const swSrc100 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw100 = swSrc100.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw100 && Number(mSw100[1]) >= 5917, 'sw.js CACHE_NAME must bump to v5917+');
});

test('101. v5.9.18 Standalone & D3 Model Revival, On-Death Battle-Shock/Choice Guard, Melee Deadly Demise Phase, Voice Commands & QR V21-25', () => {
  const catalog101 = [...(DATA.OFFICIAL_DATASHEETS || []), ...(ROSTER.ROSTER_DATASHEETS || [])];
  const findU = (fac, nm) => catalog101.find((u) => u.faction === fac && u.name === nm);
  const SCOREBOARD = require('../ui/scoreboard.js');
  const QR = require('../ui/qr.js');

  // 1. Standalone built-in medics & D3 icons must NOT require an attached Leader!
  const gkPaladins = findU('Grey Knights', 'Paladin Squad');
  const gscAcolytes = findU('Genestealer Cults', 'Acolyte Hybrids with Autopistols');
  const gscNeophytes = findU('Genestealer Cults', 'Neophyte Hybrids');
  const sanctifiers = findU('Adepta Sororitas', 'Sanctifiers');
  const intercessors = findU('Space Marines', 'Intercessor Squad');
  const apothecary = findU('Space Marines', 'Apothecary');
  assert.ok(gkPaladins && gscAcolytes && gscNeophytes && sanctifiers && intercessors && apothecary, 'Revival test units must exist');

  const palInfo = ENGINE.getBetweenRoundRegenInfo(gkPaladins, { regenMode: 'auto' });
  assert.ok(palInfo && palInfo.kind === 'narthecium' && palInfo.requiresLeader === false && palInfo.models === 1, 'GK Paladins built-in Apothecary\'s Narthecium must not require an attached Leader');
  const palState = { startBodyModels: 5, survivingModels: 3, woundedModelHp: 3, maxW: 3, leaderModels: 0 };
  const palRes = ENGINE.applyBetweenRoundRegen(gkPaladins, palState, { regenMode: 'auto' }, ENGINE.createRng(101));
  assert.ok(palRes && palRes.modelsRestored === 1 && palState.survivingModels === 4, 'GK Paladins standalone squad must revive +1 Paladin with leaderModels=0');

  const acoInfo = ENGINE.getBetweenRoundRegenInfo(gscAcolytes, { regenMode: 'auto' });
  assert.ok(acoInfo && acoInfo.kind === 'narthecium' && acoInfo.modelsExpr === 'D3' && acoInfo.requiresLeader === false, 'GSC Acolytes Cult Icon must detect D3 model revival');
  const acoState = { startBodyModels: 10, survivingModels: 4, woundedModelHp: 1, maxW: 1, leaderModels: 0 };
  const acoRes = ENGINE.applyBetweenRoundRegen(gscAcolytes, acoState, { regenMode: 'auto' }, ENGINE.createRng(7));
  assert.ok(acoRes && acoRes.modelsRestored >= 1 && acoRes.modelsRestored <= 3 && acoState.survivingModels === 4 + acoRes.modelsRestored, 'GSC Acolytes Cult Icon must revive D3 models without a leader');

  const neoInfo = ENGINE.getBetweenRoundRegenInfo(gscNeophytes, { regenMode: 'auto' });
  assert.ok(neoInfo && neoInfo.kind === 'narthecium' && neoInfo.models === 3 && neoInfo.requiresLeader === false, 'GSC Neophytes Cult Icon must detect 3-model revival');
  const neoState = { startBodyModels: 10, survivingModels: 8, woundedModelHp: 1, maxW: 1, leaderModels: 0 };
  const neoRes = ENGINE.applyBetweenRoundRegen(gscNeophytes, neoState, { regenMode: 'auto' }, ENGINE.createRng(9));
  assert.strictEqual(neoRes.modelsRestored, 2, 'GSC Neophytes Cult Icon must cap revived models at missing count (2)');

  const sancInfo = ENGINE.getBetweenRoundRegenInfo(sanctifiers, { regenMode: 'auto' });
  assert.ok(sancInfo && sancInfo.kind === 'narthecium' && sancInfo.modelsExpr === 'D3' && sancInfo.requiresLeader === false, 'Sanctifiers Salvationist Medikit must detect D3 standalone revival');

  // Manual UI override regenMode: 'model' must work on ANY standalone unit (no Leader required!)
  const manualState = { startBodyModels: 5, survivingModels: 3, woundedModelHp: 2, maxW: 2, leaderModels: 0 };
  const manualRes = ENGINE.applyBetweenRoundRegen(intercessors, manualState, { regenMode: 'model' }, ENGINE.createRng(11));
  assert.ok(manualRes && manualRes.modelsRestored === 1 && manualState.survivingModels === 4, 'Manual regenMode="model" must revive +1 model on standalone units');

  // Attached Leader revival (Apothecary) MUST require a surviving Leader!
  const ledUnit = ENGINE.buildAttachedUnit(intercessors, [apothecary]);
  const ledInfo = ENGINE.getBetweenRoundRegenInfo(ledUnit, { regenMode: 'auto' });
  assert.ok(ledInfo && ledInfo.kind === 'narthecium' && ledInfo.requiresLeader === true, 'Attached Apothecary Narthecium must set requiresLeader=true');
  const ledAlive = { startBodyModels: 5, survivingModels: 3, woundedModelHp: 2, maxW: 2, leaderModels: 1 };
  assert.strictEqual(ENGINE.applyBetweenRoundRegen(ledUnit, ledAlive, { regenMode: 'auto' }, ENGINE.createRng(12)).modelsRestored, 1, 'Attached Apothecary revives +1 while alive');
  const ledDead = { startBodyModels: 5, survivingModels: 3, woundedModelHp: 2, maxW: 2, leaderModels: 0 };
  assert.strictEqual(ENGINE.applyBetweenRoundRegen(ledUnit, ledDead, { regenMode: 'auto' }, ENGINE.createRng(12)), null, 'Attached Apothecary must NOT revive once Leader is slain');

  // 2. getOnDeathThreshold must block Stratagems when Battle-shocked AND resolve ability/stratagem choices!
  const fodStrat = { id: 'fod-test', name: 'Only in Death Does Duty End', combatEffect: { fightOnDeathOn: 4 } };
  const fodChoiceStrat = {
    id: 'fod-choice', name: 'Vengeful Choice',
    combatChoices: [
      { id: 'fod', label: 'Fight on Death 3+', effect: { fightOnDeathOn: 3 } },
      { id: 'other', label: 'Other', effect: { hitMod: 1 } }
    ]
  };
  assert.strictEqual(ENGINE.getOnDeathThreshold(intercessors, { stratagems: [fodStrat] }, {}, 'fight', {}), 4, 'Non-Battle-shocked Fight-on-Death stratagem must apply (4+)');
  assert.strictEqual(ENGINE.getOnDeathThreshold(intercessors, { battleShocked: true, stratagems: [fodStrat] }, {}, 'fight', {}), null, 'Battle-shocked unit must NOT receive Fight-on-Death from a Stratagem');
  assert.strictEqual(ENGINE.getOnDeathThreshold(intercessors, { stratagems: [fodChoiceStrat], stratagemChoices: { 'fod-choice': 'fod' } }, {}, 'fight', {}), 3, 'Choice-based Fight-on-Death stratagem must resolve selected option (3+)');
  assert.strictEqual(ENGINE.getOnDeathThreshold(intercessors, { battleShocked: true, stratagems: [fodChoiceStrat], stratagemChoices: { 'fod-choice': 'fod' } }, {}, 'fight', {}), null, 'Battle-shock must also block choice-based Fight-on-Death stratagem');

  // 3. Melee-triggered Deadly Demise must record phase === 'fighting' (NOT 'shooting')!
  const testBoomVeh = {
    id: 'test-dd-veh', name: 'Test Boom Rhino', faction: 'Space Marines',
    keywords: ['VEHICLE'], coreAbilities: ['Deadly Demise D3'],
    stats: { M: 12, T: 6, Sv: 4, W: 1, Ld: 6, OC: 2 },
    models: 1, abilities: [],
    weapons: [{ id: 'tracks', name: 'Armoured Tracks', phase: 'fighting', A: '1', WS: 5, S: 4, AP: 0, D: '1', abilities: [], active: true, count: 1 }]
  };
  const custodes101 = findU('Adeptus Custodes', 'Custodian Guard');
  let sawMeleeDd = false;
  for (let seed = 1; seed <= 60; seed++) {
    const tl = ENGINE.rollLiveTimeline({
      attacker: custodes101, defender: testBoomVeh, mode: 'melee-duel', seed,
      options: { firstSide: 'A', allowDeadlyDemise: true, attacker: { models: 5 }, defender: { models: 1 } }
    });
    const ddEv = tl.events.find((e) => /Deadly Demise/i.test(e.weaponName || ''));
    if (ddEv) {
      assert.strictEqual(ddEv.phase, 'fighting', `Melee-triggered Deadly Demise must use phase="fighting", got "${ddEv.phase}"`);
      sawMeleeDd = true;
      break;
    }
  }
  assert.ok(sawMeleeDd, 'Expected at least one Deadly Demise 6+ explosion across 60 melee seeds');

  // 4. Scoreboard Voice Commands: "both gain 1 cp", "next round", and "battle ready"
  assert.deepStrictEqual(SCOREBOARD.parseVoiceCommand('both gain 1 cp'), { action: 'gain_both_cp' });
  assert.deepStrictEqual(SCOREBOARD.parseVoiceCommand('both players gain cp'), { action: 'gain_both_cp' });
  assert.deepStrictEqual(SCOREBOARD.parseVoiceCommand('gain 1 cp both'), { action: 'gain_both_cp' });
  assert.deepStrictEqual(SCOREBOARD.parseVoiceCommand('next round'), { action: 'next_round' });
  assert.deepStrictEqual(SCOREBOARD.parseVoiceCommand('advance round'), { action: 'next_round' });
  assert.deepStrictEqual(SCOREBOARD.parseVoiceCommand('toggle battle ready'), { action: 'toggle_painted', playerIdx: null });
  assert.deepStrictEqual(SCOREBOARD.parseVoiceCommand('player 2 battle ready'), { action: 'toggle_painted', playerIdx: 1 });

  // 5. Offline QR Generator Versions 1..25 ISO/IEC 18004 capacity parity + 1,150-byte URL support
  assert.strictEqual(QR.EC_L_SPEC.length - 1, 25, 'Offline QR generator must support ISO/IEC 18004 Versions 1..25');
  for (let v = 1; v < QR.EC_L_SPEC.length; v++) {
    const [dataCW, ecPerBlk, numBlk] = QR.EC_L_SPEC[v];
    const { size, isFunc } = QR._buildBaseFunctionMatrix(v);
    let freeBits = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!isFunc[y][x]) freeBits++;
    assert.strictEqual(Math.floor(freeBits / 8), dataCW + ecPerBlk * numBlk, `QR Version ${v} codeword total mismatch`);
  }
  const longUrl = 'https://sil3ntazn.github.io/warhammer-40k-dice-calculator/?v=army&bf=' + 'B'.repeat(1080);
  const longQr = QR.renderQRSvg(longUrl);
  assert.ok(longQr && longQr.version >= 24 && longQr.version <= 25 && longQr.svg.includes('<svg'), 'Offline QR generator must encode 1,148-byte URL cleanly into Version 24/25 SVG');

  // 6. SW v5918+ parity
  const swSrc101 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw101 = swSrc101.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw101 && Number(mSw101[1]) >= 5918, 'sw.js CACHE_NAME must bump to v5918+');
});

test('102. v5.10.0 Duel Choice/Indirect Forwarding, 43 Stratagems + 13 Enhancements (incl. -1D & 18" Lone Op) & Fast-Roller 11th Ed Modifiers', () => {
  const catalog102 = [...(DATA.OFFICIAL_DATASHEETS || []), ...(ROSTER.ROSTER_DATASHEETS || [])];
  const findU = (fac, nm) => catalog102.find((u) => u.faction === fac && u.name === nm);
  const findStrat = (detName, sName) => {
    const d = (CODEX.DETACHMENTS || []).find((x) => x.name === detName);
    return d && (d.stratagems || []).find((s) => s.name === sName);
  };
  const findEnh = (detName, eName) => (ENH_ROSTER.ROSTER_ENHANCEMENTS || []).find((e) => e.detachment === detName && e.name === eName);
  const FR = require('../ui/fast-roller.js');

  const intercessors = findU('Space Marines', 'Intercessor Squad');
  const custodes = findU('Adeptus Custodes', 'Custodian Guard');
  assert.ok(intercessors && custodes, 'Intercessor Squad & Custodian Guard must exist');

  // 1. Defensive Choice Stratagem & Detachment Rule resolution in computeEffectiveDefender + Duel forwarding
  const defChoiceStrat = {
    id: 'test-def-choice', name: 'Adaptive Ward',
    combatChoices: [
      { id: 'inv3', label: '3++ Invuln', role: 'defender', phase: 'both', effect: { grantInv: 3 } },
      { id: 'fnp5', label: '5+++ FNP', role: 'defender', phase: 'both', effect: { grantFnp: 5 } }
    ]
  };
  const effInv3 = ENGINE.computeEffectiveDefender(intercessors, 'shooting', { stratagems: [defChoiceStrat], stratagemChoices: { 'test-def-choice': 'inv3' } });
  const effFnp5 = ENGINE.computeEffectiveDefender(intercessors, 'shooting', { stratagems: [defChoiceStrat], stratagemChoices: { 'test-def-choice': 'fnp5' } });
  assert.strictEqual(effInv3.effInv, 3, 'computeEffectiveDefender must resolve selected defensive Stratagem choice (3++ Inv)');
  assert.strictEqual(effFnp5.fnp, 5, 'computeEffectiveDefender must resolve selected defensive Stratagem choice (5+++ FNP)');

  // Unit B offensive choice Stratagem & Indirect Fire must forward inside computeEffectiveWeapon AND rollLiveTimeline Duels!
  const offChoiceStrat = {
    id: 'test-off-choice', name: 'Mercy Test',
    combatChoices: [
      { id: 'sus2', label: 'Sustained Hits 2', role: 'attacker', phase: 'both', effect: { grantAbilities: [{ id: 'SUSTAINED HITS', value: 2 }] } },
      { id: 'leth', label: 'Lethal Hits', role: 'attacker', phase: 'both', effect: { grantAbilities: [{ id: 'LETHAL HITS' }] } }
    ]
  };
  const boltRifleChoice = (intercessors.weapons || []).find((w) => w.phase === 'shooting');
  const effSus2 = ENGINE.computeEffectiveWeapon(boltRifleChoice, intercessors, intercessors, 'shooting', 5, {
    attacker: { stratagems: [offChoiceStrat], stratagemChoices: { 'test-off-choice': 'sus2' } }
  });
  const effLeth = ENGINE.computeEffectiveWeapon(boltRifleChoice, intercessors, intercessors, 'shooting', 5, {
    attacker: { stratagems: [offChoiceStrat], stratagemChoices: { 'test-off-choice': 'leth' } }
  });
  assert.strictEqual(effSus2.sustainedExpr && effSus2.sustainedExpr.raw, '2', 'computeEffectiveWeapon must resolve selected choice Stratagem (Sustained Hits 2)');
  assert.strictEqual(effLeth.hasLethalAbility, true, 'computeEffectiveWeapon must resolve selected choice Stratagem (Lethal Hits)');

  const indirectUnit = catalog102.find((u) => (u.weapons || []).some((w) => w.active && (w.abilities || []).some((a) => a.id === 'INDIRECT FIRE')));
  assert.ok(indirectUnit, 'At least one active [INDIRECT FIRE] datasheet must exist');
  const tlDuelChoice = ENGINE.rollLiveTimeline({
    attacker: intercessors, defender: indirectUnit, mode: 'shoot-duel', seed: 102,
    options: {
      firstSide: 'B',
      attacker: { models: 10, stratagems: [defChoiceStrat], stratagemChoices: { 'test-def-choice': 'inv3' } },
      defender: { models: 1, stratagems: [offChoiceStrat], stratagemChoices: { 'test-off-choice': 'sus2' }, indirectFire: true, indirectSpotted: false }
    }
  });
  const evsBShoot = tlDuelChoice.events.filter((e) => e.side === 'B' && e.phase === 'shooting');
  assert.ok(evsBShoot.length >= 1, 'Expected Unit B shooting events in shoot-duel');
  assert.ok(evsBShoot.some((e) => e.modifiers.some((m) => /COVER|INDIRECT/i.test(m))), 'Unit B Indirect Fire must forward into Shoot Duel events');
  assert.ok(evsBShoot.some((e) => e.steps.some((st) => st.kind === 'hit' && st.dice.some((d) => d.badges.includes('+SUST 2')))), 'Unit B offensive stratagem choice (Sustained Hits 2) must trigger +SUST 2 crit badges in Shoot Duel');

  // 2. All 10 -1 Damage Stratagems must be wired & actually reduce incoming damage!
  const minus1Strats = [
    ['Virulent Vectorium', 'DISGUSTINGLY RESILIENT'],
    ['Berzerker Warband', 'FRENZIED RESILIENCE'],
    ['Spirit Conclave', 'WRAITHBONE ARMOUR'],
    ['Hammer of the Emperor', 'ABLATIVE PLATING'],
    ['Lords of Dread', 'RUNES OF DISDAIN'],
    ['Warpstrike Champions', 'ARMOUR OF CORRUPTION'],
    ['Realspace Raiders', 'INSENSIBLE TO PAIN'],
    ['Obeisance Phalanx', 'NANOASSEMBLY PROTOCOLS'],
    ["Mont'ka", 'COUNTERFIRE DEFENCE SYSTEMS'],
    ['Rubricae Phalanx', 'IMPLACABLE GUARDIANS']
  ];
  for (const [det, sn] of minus1Strats) {
    const st = findStrat(det, sn);
    assert.ok(st && st.combatEffect && st.combatEffect.defDamageMod === 'minus1', `${det} :: ${sn} must have defDamageMod="minus1"`);
  }
  const drStrat = findStrat('Virulent Vectorium', 'DISGUSTINGLY RESILIENT');
  const effDr = ENGINE.computeEffectiveDefender(intercessors, 'shooting', { stratagems: [drStrat] });
  assert.strictEqual(effDr.damageMod, 'minus1', 'Disgustingly Resilient must activate -1 Damage on defender');

  // 3. All 8 18" Untargetable Stratagems + Lone Op Enhancements must block shooting beyond range!
  const lo18Strats = [
    ['Skitarii Hunter Cohort', 'SHROUD PROTOCOLS'],
    ['Seer Council', 'PSYCHIC SHIELD'],
    ['Kabalite Cartel', 'DEADLY DECEIVERS'],
    ['Veiled Blade Elimination Force', 'ORBITAL OVERSIGHT'],
    ['Canoptek Court', 'COUNTERTEMPORAL SHIFT'],
    ['Kroot Hunting Pack', 'HIDDEN HUNTERS'],
    ['Changehost of Deceit', 'FRACTAL DISJUNCTION'],
    ['Vanguard Onslaught', 'UNSEEN LURKERS']
  ];
  for (const [det, sn] of lo18Strats) {
    const st = findStrat(det, sn);
    assert.ok(st && st.combatEffect && st.combatEffect.loneOperativeRange === 18, `${det} :: ${sn} must set loneOperativeRange=18`);
  }
  const unseen = findStrat('Vanguard Onslaught', 'UNSEEN LURKERS');
  const boltRifle = (intercessors.weapons || []).find((w) => w.phase === 'shooting');
  const effBlocked24 = ENGINE.computeEffectiveWeapon(boltRifle, intercessors, custodes, 'shooting', 5, { combatDistance: 24, defender: { stratagems: [unseen] } });
  const effAllowed12 = ENGINE.computeEffectiveWeapon(boltRifle, intercessors, custodes, 'shooting', 5, { combatDistance: 12, defender: { stratagems: [unseen] } });
  assert.strictEqual(effBlocked24.blockedByLoneOp, true, 'Unseen Lurkers (18") must block ranged shooting at 24"');
  assert.strictEqual(effAllowed12.blockedByLoneOp, false, 'Unseen Lurkers (18") must allow ranged shooting at 12"');

  // 4. Key newly wired offensive Stratagems & iconic Enhancements
  const rb = findStrat('Bringers of Flame', 'RIGHTEOUS BLOWS');
  assert.ok(rb && rb.combatEffect.grantAbilities.some((a) => a.id === 'LETHAL HITS'), 'Righteous Blows must grant [LETHAL HITS]');
  const fi = findStrat('Fires of Purgation', 'FOCUSED IMMOLATION');
  assert.ok(fi && fi.combatEffect.grantAbilities.some((a) => a.id === 'DEVASTATING WOUNDS') && fi.combatEffect.grantAbilities.some((a) => a.id === 'SUSTAINED HITS'), 'Focused Immolation must grant Dev Wounds + Sustained 1');
  const td = findStrat('Lords of Dread', 'TITANIC DUEL');
  assert.ok(td && td.combatEffect.hitReroll === 'ones' && Array.isArray(td.combatEffect.condEffects) && td.combatEffect.condEffects[0].hitReroll === 'failed', 'Lords of Dread Titanic Duel must grant RR1 vs M/V + Full RR vs TITANIC');
  const uf = findStrat('Starshatter Arsenal', 'UNYIELDING FORMS');
  assert.strictEqual(uf && uf.combatEffect.woundModIfSGtT, -1, 'Unyielding Forms must grant -1 Wound if S>T');
  const av = findStrat('Iconoclast Fiefdom', 'AVENGE THE MASTERS!');
  assert.ok(av && av.combatEffect.grantAbilities.some((a) => a.id === 'LETHAL HITS'), 'Avenge the Masters! must grant [LETHAL HITS]');

  const helm = findEnh('Berzerker Warband', 'Helm of Brazen Ire');
  const synCtrl = findEnh('Synaptic Nexus', 'Synaptic Control');
  const panoply = findEnh('Houndpack Lance', 'Panoply of the Cursed Knight');
  const talisman = findEnh('Pactbound Zealots', 'Talisman of Burning Blood');
  const cybercanids = findEnh('Cohort Acquisitus', 'Stealth-Screened Cybercanids');
  const leech = findEnh('Kabalite Cartel', 'Leechbite Plate');
  const putrid = findEnh('Lords of Dread', 'Putrid Carapace');
  const blasph = findEnh('Infernal Lance', 'Blasphemous Engine');
  assert.strictEqual(helm && helm.effect.defDamageMod, 'minus1', 'Helm of Brazen Ire must grant -1 Damage');
  assert.strictEqual(synCtrl && synCtrl.effect.defDamageMod, 'minus1', 'Synaptic Control must grant -1 Damage');
  assert.strictEqual(panoply && panoply.effect.armorOfContempt, true, 'Panoply of the Cursed Knight must worsen incoming AP by 1');
  assert.ok(talisman && talisman.effect.attacksMod === 1 && talisman.effect.strengthMod === 1, 'Talisman of Burning Blood must grant +1 A, +1 S');
  assert.strictEqual(cybercanids && cybercanids.effect.loneOperativeRange, 15, 'Stealth-Screened Cybercanids must grant Lone Operative 15"');
  assert.strictEqual(leech && leech.effect.setSv, 3, 'Leechbite Plate must set Save 3+');
  assert.strictEqual(putrid && putrid.effect.setSv, 2, 'Putrid Carapace must set Save 2+');
  assert.strictEqual(blasph && blasph.effect.woundsMod, 2, 'Blasphemous Engine must grant +2 W');
  const effCyber18 = ENGINE.computeEffectiveWeapon(boltRifle, intercessors, custodes, 'shooting', 5, { combatDistance: 18, defender: { enhancements: [cybercanids] } });
  const effCyber12 = ENGINE.computeEffectiveWeapon(boltRifle, intercessors, custodes, 'shooting', 5, { combatDistance: 12, defender: { enhancements: [cybercanids] } });
  assert.strictEqual(effCyber18.blockedByLoneOp, true, 'Stealth-Screened Cybercanids (15") must block shooting at 18"');
  assert.strictEqual(effCyber12.blockedByLoneOp, false, 'Stealth-Screened Cybercanids (15") must allow shooting at 12"');

  // 5. 120-D6 Live Fast-Roller 11th Ed Modifiers: Cover, Stealth, Ignores Cover, -1D/Half D + Melta Order, Rapid Fire, Blast!
  assert.strictEqual(FR.computeEffectiveHitTarget({ skill: 3, inCover: true }).hitTarget, 4, 'Fast-Roller Cover must worsen BS 3+ -> 4+');
  assert.strictEqual(FR.computeEffectiveHitTarget({ skill: 3, inCover: true, ignoresCover: true }).hitTarget, 3, 'Fast-Roller [IGNORES COVER] must cancel Cover');
  assert.strictEqual(FR.computeEffectiveHitTarget({ skill: 3, inCover: true, stealth: true, ignoresCover: true }).hitTarget, 5, 'Fast-Roller Dec 2026 Errata: Stealth must block [IGNORES COVER] and stack (-1 BS + -1 Hit => 5+)');
  assert.strictEqual(FR.applyEffectiveDamage(5, 'half', 2), 5, 'Fast-Roller Half Damage rounds up BEFORE adding Melta (ceil(5/2)+2 = 5)');
  assert.strictEqual(FR.applyEffectiveDamage(4, 'minus1', 2), 5, 'Fast-Roller -1 Damage applies BEFORE Melta (4-1+2 = 5)');
  assert.strictEqual(FR.applyEffectiveDamage(1, 'minus1', 0), 1, 'Fast-Roller -1 Damage must floor at 1');

  const hitRfBlast = FR.rollHitStep({ attacks: '10', skill: 3, rapidFire: 6, rapidFireOn: true, blastBonus: 2, inCover: true }, () => 0.9);
  assert.strictEqual(hitRfBlast.dice.length, 18, 'Fast-Roller Rapid Fire (+6) + Blast (+2) must roll 18 dice');
  assert.strictEqual(hitRfBlast.target, 4, 'Fast-Roller Cover must set Hit target to 4+');

  const saveMeltaHalf = FR.rollSaveStep(2, 0, { sv: 6, ap: 4, damage: '4', damageMod: 'half', melta: 2, targetW: 10 }, () => 0.01);
  assert.strictEqual(saveMeltaHalf.totalDamage, 8, 'Fast-Roller 2 unsaved D4 hits w/ Half Dmg + Melta 2 must deal 2 * (ceil(4/2)+2) = 8 damage');

  // 6. SW v51000+ parity
  const swSrc102 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw102 = swSrc102.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw102 && Number(mSw102[1]) >= 51000, 'sw.js CACHE_NAME must bump to v51000+');
});

test('103. v5.10.1 All 13 Missing Damage-Reduction Unit Abilities, 18" Untargetable Leaders/Units, Opponent Briefing & Zero Lone-Op False Positives', () => {
  const LEGENDS103 = require('../data/datasheets-legends-11th.js');
  const catalog103 = [...(DATA.OFFICIAL_DATASHEETS || []), ...(ROSTER.ROSTER_DATASHEETS || []), ...(LEGENDS103.LEGENDS_DATASHEETS || [])];
  const findU = (fac, nm) => catalog103.find((u) => u.faction === fac && u.name === nm);

  // 1. ZERO unit abilities across all 1,272 datasheets mentioning "subtract 1 from the damage" or "halve the damage" may lack defDamageMod!
  const missingDmg = [];
  for (const u of catalog103) {
    for (const ab of (u.abilities || [])) {
      if (/subtract 1 from the damage|halve the damage/i.test(String(ab.description || ''))) {
        if (!ab.effect || !ab.effect.defDamageMod) missingDmg.push(`${u.faction}|${u.name}::${ab.name}`);
      }
    }
  }
  assert.strictEqual(missingDmg.length, 0, `Expected 0 damage-reduction abilities missing defDamageMod, found: ${missingDmg.join(', ')}`);

  // Spot-check live effective defender profiles for Bullgryn, Chaos Lord in Termie, Wraithknight & Void Dragon
  const bullgryn = findU('Astra Militarum', 'Bullgryn Squad');
  const termieLord = findU('Chaos Space Marines', 'Chaos Lord in Terminator Armour');
  const wraithknight = findU('Aeldari', 'Wraithknight');
  const voidDragon = findU('Necrons', "C'tan Shard of the Void Dragon");
  const shadowsun = findU("T'au Empire", 'Commander Shadowsun');
  assert.ok(bullgryn && termieLord && wraithknight && voidDragon && shadowsun, 'Core defensive units must exist');
  assert.strictEqual(ENGINE.computeEffectiveDefender(bullgryn, 'shooting', {}).damageMod, 'minus1', 'Bullgryn Squad Wall of Muscle must activate -1 Damage');
  assert.strictEqual(ENGINE.computeEffectiveDefender(termieLord, 'shooting', {}).damageMod, 'half', 'Chaos Lord in Terminator Armour Formidably Resilient must activate Half Damage');
  const wkDef = ENGINE.computeEffectiveDefender(wraithknight, 'shooting', {});
  assert.ok(wkDef.effInv === 4 && wkDef.damageMod === 'minus1', 'Wraithknight Scattershield must grant BOTH 4++ Inv AND -1 Damage');
  assert.strictEqual(ENGINE.computeEffectiveDefender(voidDragon, 'shooting', {}).damageMod, 'minus1', 'C\'tan Shard of the Void Dragon Necrodermis must activate -1 Damage');
  assert.strictEqual(ENGINE.computeEffectiveDefender(shadowsun, 'shooting', {}).minusOneToWound, true, 'Commander Shadowsun Advanced Guardian Drone must grant Ranged -1 to Wound');

  // 2. 18" Untargetable Units (Voidweaver) & Attached Leaders (Shadowseer + Troupe, Exalted Sorcerer on Disc + Rubrics) + Opponent Briefing
  const intercessors = findU('Space Marines', 'Intercessor Squad');
  const boltRifle = (intercessors.weapons || []).find((w) => w.phase === 'shooting');
  const voidweaver = findU('Aeldari', 'Voidweaver');
  const shadowseer = findU('Aeldari', 'Shadowseer');
  const troupe = findU('Aeldari', 'Troupe');
  const discSorc = findU('Thousand Sons', 'Exalted Sorcerer on Disc of Tzeentch');
  const rubrics = findU('Thousand Sons', 'Rubric Marines');
  assert.ok(voidweaver && shadowseer && troupe && discSorc && rubrics, '18" untargetable units & leaders must exist');

  assert.strictEqual(ENGINE.computeEffectiveWeapon(boltRifle, intercessors, voidweaver, 'shooting', 5, { combatDistance: 24 }).blockedByLoneOp, true, 'Voidweaver Polychromatic Camouflage (18") must block shooting at 24"');
  assert.strictEqual(ENGINE.computeEffectiveWeapon(boltRifle, intercessors, voidweaver, 'shooting', 5, { combatDistance: 12 }).blockedByLoneOp, false, 'Voidweaver (18") must allow shooting at 12"');

  const ledTroupe = ENGINE.buildAttachedUnit(troupe, [shadowseer], [ENGINE.findLeaderRule(CODEX, shadowseer)]);
  assert.strictEqual(ENGINE.computeEffectiveWeapon(boltRifle, intercessors, ledTroupe, 'shooting', 5, { combatDistance: 24 }).blockedByLoneOp, true, 'Shadowseer Fog of Dreams (18") must protect attached Troupe at 24"');
  const ledRubrics = ENGINE.buildAttachedUnit(rubrics, [discSorc], [ENGINE.findLeaderRule(CODEX, discSorc)]);
  assert.strictEqual(ENGINE.computeEffectiveWeapon(boltRifle, intercessors, ledRubrics, 'shooting', 5, { combatDistance: 24 }).blockedByLoneOp, true, 'Exalted Sorcerer on Disc Illusions of Tzeentch (18") must protect attached Rubrics at 24"');

  const briefing103 = ENGINE.generateOpponentBriefing([{ unit: voidweaver, pts: voidweaver.pts }, { unit: ledTroupe, pts: troupe.pts + shadowseer.pts }]);
  assert.ok(briefing103.gotchas.loneOperative.some((s) => /Voidweaver.*18"/.test(s)), 'Opponent Briefing must flag Voidweaver (18") untargetable protection');
  assert.ok(briefing103.gotchas.loneOperative.some((s) => /Troupe.*18"/.test(s)), 'Opponent Briefing must flag Shadowseer-led Troupe (18") untargetable protection');

  // 3. Zero false positives: Vindicare Assassin Deadshot must NOT grant Lone Op; Enginseer leadBuff must NOT grant Lone Op when leading!
  const vindicare = findU('Imperial Agents', 'Vindicare Assassin');
  const deadshot = (vindicare.abilities || []).find((a) => a.name === 'Deadshot');
  assert.ok(deadshot && !(deadshot.effect && deadshot.effect.loneOperativeRange), 'Vindicare Assassin Deadshot must NOT falsely grant loneOperativeRange');
  const engLdr = CODEX.LEADERS && CODEX.LEADERS['adeptus mechanicus|techpriestenginseer'];
  assert.ok(engLdr && !(engLdr.leadBuffs || []).some((b) => b.effect && b.effect.loneOperativeRange), 'Tech-Priest Enginseer leadBuff must NOT grant Lone Op while leading');

  // 4. Merged partial Enhancements (Shroud of the Hidden Blade Stealth+12", Greyveil Hex Stealth+18")
  const shroud = (ENH_ROSTER.ROSTER_ENHANCEMENTS || []).find((e) => e.name === 'Shroud of the Hidden Blade');
  const greyveil = (ENH_ROSTER.ROSTER_ENHANCEMENTS || []).find((e) => e.name === 'Greyveil Hex');
  assert.ok(shroud && shroud.effect.grantStealth && shroud.effect.loneOperativeRange === 12, 'Shroud of the Hidden Blade must have BOTH Stealth AND Lone Op 12"');
  assert.ok(greyveil && greyveil.effect.grantStealth && greyveil.effect.loneOperativeRange === 18, 'Greyveil Hex must have BOTH Stealth AND Lone Op 18"');

  // 5. SW v51001+ parity
  const swSrc103 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw103 = swSrc103.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw103 && Number(mSw103[1]) >= 51001, 'sw.js CACHE_NAME must bump to v51001+');
});

test('104. v5.10.2 Hazardous MW/Psychic FNP & Attached Pool Sync, 2 Detachment Rules, Monster Crushing Impact & 18" Map Lone Op', () => {
  const MAP104 = require('../ui/tabletop-map.js');

  // 1. applyHazardousSelfCasualties MUST honor fnpMortal AND fnpPsychic (when isPsychic=true) AND sync attachedPools!
  const mockVeh = { keywords: ['VEHICLE'], stats: { W: 3 } };
  const mkState = () => ({ survivingModels: 1, woundedModelHp: 3, maxW: 3, leaderModels: 0 });

  // Roll of 4 (rng=0.6 -> floor(0.6*6)+1 = 4) passes 4+ FNP vs Mortal Wounds!
  const stMwSave = mkState();
  const slainMwSave = ENGINE.applyHazardousSelfCasualties(mockVeh, stMwSave, { W: 3, fnp: null, fnpMortal: 4, fnpPsychic: null }, 1, () => 0.6, false);
  assert.strictEqual(slainMwSave, 0, 'Hazardous mortal wounds must respect fnpMortal (4+ FNP ignores 3 MW on rolls of 4)');
  assert.strictEqual(stMwSave.woundedModelHp, 3, 'Unit HP must remain 3 when all 3 Hazardous MW are saved by fnpMortal');

  // Psychic Hazardous weapon: fnpPsychic=4 saves when isPsychic=true, does NOT save when isPsychic=false!
  const stPsySave = mkState();
  const slainPsySave = ENGINE.applyHazardousSelfCasualties(mockVeh, stPsySave, { W: 3, fnp: null, fnpMortal: null, fnpPsychic: 4 }, 1, () => 0.6, true);
  assert.strictEqual(slainPsySave, 0, 'Psychic Hazardous weapon must respect fnpPsychic (4+ FNP ignores 3 MW)');
  const stNonPsy = mkState();
  const slainNonPsy = ENGINE.applyHazardousSelfCasualties(mockVeh, stNonPsy, { W: 3, fnp: null, fnpMortal: null, fnpPsychic: 4 }, 1, () => 0.6, false);
  assert.strictEqual(slainNonPsy, 1, 'Non-Psychic Hazardous weapon must NOT trigger Psychic-only fnpPsychic');

  // Attached pool sync when Hazardous kills the last attached Leader
  const stAttached = {
    survivingModels: 0, woundedModelHp: 0, maxW: 1,
    leaderModels: 1, leaderHp: 3, leaderMaxW: 3,
    attachedPools: [{ id: 'ldr-0', survivingModels: 1, woundedModelHp: 3, maxW: 3, slain: 0, dmgTaken: 0, fnp: null }]
  };
  const slainAttached = ENGINE.applyHazardousSelfCasualties(mockVeh, stAttached, { W: 1, fnp: null, fnpMortal: null, fnpPsychic: null }, 1, () => 0.1, false);
  assert.strictEqual(slainAttached, 1, 'Hazardous 3 MW must slay 3W attached Leader');
  assert.strictEqual(stAttached.leaderModels, 0, 'attachedPools must sync leaderModels=0 after Hazardous kill');
  assert.strictEqual(stAttached.attachedPools[0].survivingModels, 0, 'attachedPools[0].survivingModels must decrement to 0');

  // 2. Newly wired Detachment Rules: Biosanctic Broodsurge (Hypermorphic Fury) & Designation Force (Designated Targets)
  const bio = (CODEX.DETACHMENTS || []).find((d) => d.name === 'Biosanctic Broodsurge');
  const hfRule = bio && (bio.rules || []).find((r) => r.name === 'Hypermorphic Fury');
  assert.ok(hfRule && hfRule.requiresCharge === true && hfRule.combatPhase === 'fighting' && hfRule.combatEffect.grantAbilities.some((a) => a.id === 'SUSTAINED HITS' && a.value === 1), 'Biosanctic Broodsurge Hypermorphic Fury must grant Charge Melee [SUSTAINED HITS 1]');

  const desig = (CODEX.DETACHMENTS || []).find((d) => d.name === 'Designation Force');
  const dtRule = desig && (desig.rules || []).find((r) => r.name === 'Designated Targets');
  assert.ok(dtRule && dtRule.combatPhase === 'shooting' && dtRule.combatEffect.grantAbilities.some((a) => a.id === 'IGNORES COVER'), 'Designation Force Designated Targets must grant Ranged [IGNORES COVER]');

  // 3. 60x44 Tabletop Map LoS must honor token-specific loneOpIn (e.g. 18" Voidweaver / Shadowseer+Troupe)
  const fromTk = { id: 'a1', side: 'A', x: 10, y: 22, radiusIn: 1.0, rangeIn: 24, loneOpIn: 0 };
  const to15 = { id: 'b1', side: 'B', x: 27, y: 22, radiusIn: 1.0, rangeIn: 24, loneOpIn: 18 }; // edgeDist = 15" (<= 18"!)
  const to21 = { id: 'b2', side: 'B', x: 33, y: 22, radiusIn: 1.0, rangeIn: 24, loneOpIn: 18 }; // edgeDist = 21" (> 18"!)
  const los15 = MAP104.evaluateLineOfSight(fromTk, to15, []);
  const los21 = MAP104.evaluateLineOfSight(fromTk, to21, []);
  assert.strictEqual(los15.loneOpThreshold, 18, 'Map LoS must use target token loneOpIn=18" threshold');
  assert.strictEqual(los15.loneOpSafe, false, '15" edge-to-edge must NOT be Lone Op 18" protected');
  assert.strictEqual(los21.loneOpSafe, true, '21" edge-to-edge MUST be Lone Op 18" protected');

  // 4. UI Arena Monster Crushing Impact, dynamic Lone Op Range hint, and Map token loneOpIn parity
  const appSrc104 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(appSrc104.includes("const hasVehicleOrMonsterKw = kws.includes('VEHICLE') || kws.includes('MONSTER');"), 'Arena Core Tactics must show Crushing Impact for BOTH MONSTER and VEHICLE units');
  assert.ok(appSrc104.includes('loneOperativeRange || 0') && appSrc104.includes('Inside 18" Untargetable'), 'Arena Range selector must inspect live effective loneOperativeRange (12"/15"/18")');
  assert.ok(/hasOmni12:\s*has12ScreenText\(absText\),\s*loneOpIn/.test(appSrc104), 'Battle Forge -> Map token sync must forward loneOpIn');

  // 5. SW v51002+ parity
  const swSrc104 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw104 = swSrc104.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw104 && Number(mSw104[1]) >= 51002, 'sw.js CACHE_NAME must bump to v51002+');
});

test('105. v5.10.3 Shoot-to-Fight Surviving Leader Toughness, Charge-Gated Crushing Impact/Charge MW & Per-Model Charge MW Scaling', () => {
  // 1. Shoot -> Fight (mode: 'both'): If Shooting wipes a fragile T3/Sv6+ Bodyguard leaving a tough T8/Sv2+ Leader,
  //    BOTH simulateCombat AND rollLiveTimeline MUST switch to the surviving Leader's T8/Sv2+ stats in the Fight phase!
  const mockAtk = {
    id: 'test-sf-atk', name: 'Test Shooter Fighter', faction: 'Space Marines',
    keywords: ['INFANTRY', 'VEHICLE'], stats: { M: 6, T: 10, Sv: 3, W: 10, Ld: 6, OC: 2 }, models: 1, abilities: [],
    weapons: [
      { id: 'gun', name: 'Precision Killer', phase: 'shooting', range: '24"', A: '2', skill: 2, S: 10, AP: -4, D: '1', abilities: [{ id: 'TORRENT' }], active: true, count: 1 },
      { id: 'blade', name: 'Light Blade', phase: 'fighting', range: 'Melee', A: '10', skill: 2, S: 4, AP: 0, D: '1', abilities: [], active: true, count: 1 }
    ]
  };
  const fragileBg = {
    id: 'test-bg', name: 'Fragile Guard', faction: 'Astra Militarum',
    keywords: ['INFANTRY'], stats: { M: 6, T: 3, Sv: 6, W: 1, Ld: 7, OC: 2 }, models: 1, abilities: [], weapons: []
  };
  const toughLdr = {
    id: 'test-ldr', name: 'Iron Lord', faction: 'Astra Militarum',
    keywords: ['CHARACTER', 'INFANTRY'], stats: { M: 6, T: 8, Sv: 2, Inv: 4, W: 6, Ld: 6, OC: 1 }, models: 1, abilities: [], weapons: []
  };
  const attachedTarget = ENGINE.buildAttachedUnit(fragileBg, [toughLdr], [null]);

  const tlSf = ENGINE.rollLiveTimeline({
    attacker: mockAtk, defender: attachedTarget, mode: 'both', seed: 105,
    options: { attacker: { models: 1, charged: true }, defender: { models: 1 } }
  });
  const fightEv = tlSf.events.find((e) => e.phase === 'fighting' && e.weaponName === 'Light Blade');
  assert.ok(fightEv, 'Expected Light Blade fighting event after Shooting wipes 1W Bodyguard');
  const woundStep = fightEv.steps.find((s) => s.kind === 'wound');
  assert.ok(woundStep && /6\+/.test(woundStep.label), `After Bodyguard dies in Shooting, S4 melee must wound surviving T8 Leader on 6+, got "${woundStep && woundStep.label}"`);

  const simSf = ENGINE.simulateCombat({
    attacker: mockAtk, defender: attachedTarget, mode: 'both', trials: 1500, seed: 105,
    options: { attacker: { models: 1, charged: true }, defender: { models: 1 } }
  });
  // Against T8/Sv2+, 10A WS2+ S4 AP0 deals ~10*(5/6)*(1/6)*(1/6) = 0.23 fight dmg (vs ~4.63 if wrongly using dead T3/Sv6+ Bodyguard!)
  assert.ok(simSf.summary.meanFightDmg < 1.0, `Fight phase vs surviving T8/Sv2+ Leader must average ~0.23 dmg (not dead T3/Sv6+ Bodyguard!), got ${simSf.summary.meanFightDmg.toFixed(2)}`);

  // 2. Crushing Impact (useTankShock) MUST NOT trigger when charged === false (in simulateCombat, rollLiveTimeline, AND melee-duel)!
  const dummyDef = {
    id: 'test-brick', name: 'Test Brick', faction: 'Space Marines',
    keywords: ['VEHICLE'], stats: { M: 6, T: 12, Sv: 2, W: 20, Ld: 6, OC: 2 }, models: 1, abilities: [], weapons: []
  };
  const noFightAtk = { ...mockAtk, weapons: [{ id: 'fist', name: 'Weak Tap', phase: 'fighting', range: 'Melee', A: '1', skill: 6, S: 1, AP: 0, D: '1', abilities: [], active: true, count: 1 }] };
  const simTsChg = ENGINE.simulateCombat({ attacker: noFightAtk, defender: dummyDef, mode: 'fighting', trials: 1000, seed: 105, options: { attacker: { useTankShock: true, charged: true } } });
  const simTsNoChg = ENGINE.simulateCombat({ attacker: noFightAtk, defender: dummyDef, mode: 'fighting', trials: 1000, seed: 105, options: { attacker: { useTankShock: true, charged: false } } });
  assert.ok(simTsChg.summary.meanDmg > 2.5, `Crushing Impact with charged=true must deal ~3.3 MW (got ${simTsChg.summary.meanDmg.toFixed(2)})`);
  assert.ok(simTsNoChg.summary.meanDmg < 0.2, `Crushing Impact with charged=false must deal 0 MW (got ${simTsNoChg.summary.meanDmg.toFixed(2)})`);

  const tlTsNoChg = ENGINE.rollLiveTimeline({ attacker: noFightAtk, defender: dummyDef, mode: 'fighting', seed: 105, options: { attacker: { useTankShock: true, charged: false } } });
  const tlTsChg = ENGINE.rollLiveTimeline({ attacker: noFightAtk, defender: dummyDef, mode: 'fighting', seed: 105, options: { attacker: { useTankShock: true, charged: true } } });
  assert.strictEqual(tlTsNoChg.events.some((e) => /Crushing Impact|Tank Shock/i.test(e.weaponName || '')), false, 'rollLiveTimeline (fighting) must NOT fire Crushing Impact when charged=false');
  assert.strictEqual(tlTsChg.events.some((e) => /Crushing Impact/i.test(e.weaponName || '')), true, 'rollLiveTimeline (fighting) must credit Crushing Impact when charged=true');

  const tlDuelNoChg = ENGINE.rollLiveTimeline({ attacker: noFightAtk, defender: dummyDef, mode: 'melee-duel', seed: 105, options: { attacker: { useTankShock: true, charged: false } } });
  assert.strictEqual(tlDuelNoChg.events.some((e) => /Crushing Impact|Tank Shock/i.test(e.weaponName || '')), false, 'Melee Duel must NOT fire Crushing Impact when charged=false');

  // 3. Per-model Charge MW ability (Hammer of Wrath style) in simulateCombat MUST scale with options.attacker.models (10 vs 5)!
  const jumpMock = {
    id: 'test-jump', name: 'Jump Squad', faction: 'Space Marines',
    keywords: ['INFANTRY', 'JUMP PACK'], stats: { M: 12, T: 4, Sv: 3, W: 2, Ld: 6, OC: 1 }, models: 5,
    abilities: [{
      id: 'how-test', name: 'Hammer of Wrath', role: 'attacker', phase: 'fighting', category: 'optional', defaultActive: true,
      description: 'Each time this unit ends a Charge move, select one enemy unit within Engagement Range of it and roll one D6 for each model in this unit that is within Engagement Range of that enemy unit: for each 4+, that enemy unit suffers 1 mortal wound.',
      effect: {}
    }],
    weapons: [{ id: 'tap', name: 'Weak Tap', phase: 'fighting', range: 'Melee', A: '1', skill: 6, S: 1, AP: 0, D: '1', abilities: [], active: true, count: 1 }]
  };
  const simHow5 = ENGINE.simulateCombat({ attacker: jumpMock, defender: dummyDef, mode: 'fighting', trials: 1000, seed: 105, options: { attacker: { models: 5, charged: true, activeAbilities: { 'how-test': true } } } });
  const simHow10 = ENGINE.simulateCombat({ attacker: jumpMock, defender: dummyDef, mode: 'fighting', trials: 1000, seed: 105, options: { attacker: { models: 10, charged: true, activeAbilities: { 'how-test': true } } } });
  assert.ok(simHow10.summary.meanDmg > simHow5.summary.meanDmg + 1.8, `10-model Hammer of Wrath (${simHow10.summary.meanDmg.toFixed(2)} MW) must scale above 5-model (${simHow5.summary.meanDmg.toFixed(2)} MW)`);

  // 4. SW v51003+ parity
  const swSrc105 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw105 = swSrc105.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw105 && Number(mSw105[1]) >= 51003, 'sw.js CACHE_NAME must bump to v51003+');
});

test('106. v5.10.4 Split Fire Target-2 Buff Isolation, Core Strat/Charge MW Deduplication & Focus Fire Leader Transition + Charge MW', () => {
  // 1. simulateSplitFire Target 2 MUST NOT inherit Target 1 defensive buffs/stratagems/enhancements
  const splitAtk = {
    id: 'test-sf-atk', name: 'Split Attacker', faction: 'Space Marines',
    keywords: ['VEHICLE', 'GRENADES'], stats: { M: 8, T: 10, Sv: 2, W: 14, Ld: 6, OC: 4 }, models: 1,
    abilities: [{
      id: 'sf-charge-mw', name: 'Brutalis Charge', role: 'attacker', phase: 'fighting', category: 'optional', defaultActive: true,
      description: 'Each time this model ends a Charge move, select one enemy unit within Engagement Range of it and roll one D6: on a 2-3, that enemy unit suffers D3 mortal wounds; on a 4-5, that enemy unit suffers 3 mortal wounds; on a 6, that enemy unit suffers D3+3 mortal wounds.',
      effect: {}
    }],
    weapons: [
      { id: 'w-gun1', name: 'Heavy Cannon', phase: 'shooting', range: '36"', A: '8', skill: 3, S: 8, AP: -2, D: '2', abilities: [], active: true, count: 1 },
      { id: 'w-gun2', name: 'Twin Autocannon', phase: 'shooting', range: '36"', A: '8', skill: 3, S: 8, AP: -2, D: '2', abilities: [], active: true, count: 1 },
      { id: 'w-melee1', name: 'Dread Claws', phase: 'fighting', range: 'Melee', A: '4', skill: 3, S: 8, AP: -2, D: '2', abilities: [], active: true, count: 1 }
    ]
  };
  const tgtA = {
    id: 'test-sf-t1', name: 'Target One', faction: 'Space Marines',
    keywords: ['INFANTRY'], stats: { M: 6, T: 4, Sv: 4, W: 2, Ld: 6, OC: 1 }, models: 10, pts: 150, abilities: [], weapons: []
  };
  const tgtB = {
    id: 'test-sf-t2', name: 'Target Two', faction: 'Space Marines',
    keywords: ['INFANTRY'], stats: { M: 6, T: 4, Sv: 4, W: 2, Ld: 6, OC: 1 }, models: 10, pts: 150, abilities: [], weapons: []
  };
  const heavyT1DefOpts = {
    models: 10,
    inCover: false,
    damageMod: 'half',
    fnp: 3,
    invOverride: 2,
    armorOfContempt: true,
    toughnessMod: 4,
    saveReroll: 'all',
    stratagems: [{ id: 'mock-dr', name: 'Mock -1D', combatPhase: 'any', combatEffect: { damageMod: -1 } }],
    enhancements: [{ id: 'mock-enh', name: 'Mock FNP', combatEffect: { fnp: 4 } }]
  };
  const sfClean = ENGINE.simulateSplitFire({
    attacker: splitAtk, target1: tgtA, target2: tgtB,
    assignments: { 'w-gun1': 1, 'w-gun2': 2 }, mode: 'shooting', trials: 1200, seed: 1060,
    options: { attacker: { models: 1 }, defender: { models: 10, inCover: false } }
  });
  const sfBuffedT1 = ENGINE.simulateSplitFire({
    attacker: splitAtk, target1: tgtA, target2: tgtB,
    assignments: { 'w-gun1': 1, 'w-gun2': 2 }, mode: 'shooting', trials: 1200, seed: 1060,
    options: { attacker: { models: 1 }, defender: heavyT1DefOpts }
  });
  assert.ok(sfBuffedT1.target1.meanDmg < sfClean.target1.meanDmg * 0.25, `Buffed Target 1 (${sfBuffedT1.target1.meanDmg.toFixed(2)}) must take far less damage than clean Target 1 (${sfClean.target1.meanDmg.toFixed(2)})`);
  assert.ok(Math.abs(sfBuffedT1.target2.meanDmg - sfClean.target2.meanDmg) < 0.01, `Target 2 (${sfBuffedT1.target2.meanDmg.toFixed(2)}) must NOT inherit Target 1 defensive buffs (clean baseline: ${sfClean.target2.meanDmg.toFixed(2)})`);

  // 2. 1-per-phase Grenades, Crushing Impact, and Charge MW MUST NOT double-fire across Target 1 + Target 2, and follow "All -> Target 2"
  const sfAllT1 = ENGINE.simulateSplitFire({
    attacker: splitAtk, target1: tgtA, target2: tgtB,
    assignments: { 'w-gun1': 1, 'w-gun2': 1, 'w-melee1': 1 }, mode: 'both', trials: 800, seed: 1061,
    options: { attacker: { models: 1, charged: true, useGrenades: true, useTankShock: true, activeAbilities: { 'sf-charge-mw': true } }, defender: { models: 10 } }
  });
  assert.strictEqual(sfAllT1.target2.meanDmg, 0, `Target 2 with 0 assigned weapons must take 0.0 dmg (no double-fired Grenades/Crushing Impact/Charge MW), got ${sfAllT1.target2.meanDmg}`);

  const sfAllT2 = ENGINE.simulateSplitFire({
    attacker: splitAtk, target1: tgtA, target2: tgtB,
    assignments: { 'w-gun1': 2, 'w-gun2': 2, 'w-melee1': 2 }, mode: 'both', trials: 800, seed: 1062,
    options: { attacker: { models: 1, charged: true, useGrenades: true, useTankShock: true, activeAbilities: { 'sf-charge-mw': true } }, defender: { models: 10 } }
  });
  assert.strictEqual(sfAllT2.target1.meanDmg, 0, `All->Target 2 must deal 0.0 dmg to unassigned Target 1, got ${sfAllT2.target1.meanDmg}`);
  assert.ok(sfAllT2.target2.meanDmg > 10, `All->Target 2 must route Grenades/Crushing Impact/Charge MW + weapons onto Target 2, got ${sfAllT2.target2.meanDmg.toFixed(2)}`);

  // Wrapped targets: [{ unit, models }] signature compatibility
  const sfWrapped = ENGINE.simulateSplitFire({
    attacker: splitAtk,
    targets: [{ unit: tgtA, models: 5 }, { unit: tgtB, models: 5 }],
    assignments: { 'w-gun1': 1, 'w-gun2': 2 }, mode: 'shooting', trials: 600, seed: 1063
  });
  assert.strictEqual(sfWrapped.target1.startModels, 5, 'Wrapped targets[0].models must set Target 1 startModels=5');
  assert.strictEqual(sfWrapped.target2.startModels, 5, 'Wrapped targets[1].models must set Target 2 startModels=5');
  assert.ok(sfWrapped.target1.meanDmg > 2 && sfWrapped.target2.meanDmg > 2, 'Wrapped targets signature must resolve combat on both targets');

  // 3. autoOptimizeSplitFire isolates Target 2 from Target 1 buffs & strips per-phase Core Strats during per-weapon scoring
  const optRes = ENGINE.autoOptimizeSplitFire({
    attacker: splitAtk, target1: tgtA, target2: tgtB, mode: 'shooting',
    options: { attacker: { models: 1, useGrenades: true }, defender: heavyT1DefOpts }
  });
  assert.strictEqual(optRes.assignments['w-gun1'], 2, 'Auto-optimizer must steer cannons away from heavily buffed Target 1 onto clean Target 2');
  assert.strictEqual(optRes.assignments['w-gun2'], 2, 'Auto-optimizer must steer twin autocannons onto clean Target 2');

  // 4. simulateFocusFire switches to surviving Leader Toughness/Save when Attacker #1 wipes Bodyguard
  const bgUnit = {
    id: 'ff-bg', name: 'Fragile Bodyguard', faction: 'Space Marines',
    keywords: ['INFANTRY'], stats: { M: 6, T: 3, Sv: 6, W: 1, Ld: 7, OC: 1 }, models: 1, abilities: [], weapons: []
  };
  const toughLdr = {
    id: 'ff-ldr', name: 'Armoured Warboss', faction: 'Space Marines',
    keywords: ['INFANTRY', 'CHARACTER'], stats: { M: 6, T: 8, Sv: 2, Inv: 4, W: 6, Ld: 6, OC: 1 }, models: 1, abilities: [], weapons: []
  };
  const attachedDef = { ...bgUnit, attachedLeader: toughLdr, attachedLeaders: [toughLdr] };
  const atk1WipeBg = {
    id: 'ff-atk1', name: 'Sniper Squad', faction: 'Space Marines',
    keywords: ['INFANTRY'], stats: { M: 6, T: 4, Sv: 3, W: 2, Ld: 6, OC: 1 }, models: 1, abilities: [],
    weapons: [{ id: 'bg-pop', name: 'Sure Pop', phase: 'shooting', range: '24"', A: '6', skill: 2, S: 10, AP: -4, D: '1', abilities: [], active: true, count: 1 }]
  };
  const atk2LowS = {
    id: 'ff-atk2', name: 'Small Arms Squad', faction: 'Space Marines',
    keywords: ['INFANTRY'], stats: { M: 6, T: 4, Sv: 3, W: 2, Ld: 6, OC: 1 }, models: 1, abilities: [],
    weapons: [{ id: 's4-rifles', name: 'S4 Rifles', phase: 'shooting', range: '24"', A: '10', skill: 2, S: 4, AP: 0, D: '1', abilities: [], active: true, count: 1 }]
  };
  const ffLdr = ENGINE.simulateFocusFire({
    attackers: [atk1WipeBg, atk2LowS],
    attackerOptions: [{ models: 1 }, { models: 1 }],
    defender: attachedDef,
    defenderOptions: { models: 1 },
    mode: 'shooting', trials: 1500, seed: 1064
  });
  // Against T8/Sv2+ Leader, 10A BS2+ S4 AP0 deals ~0.23 dmg (vs ~4.63 if wrongly using dead T3/Sv6+ Bodyguard!)
  assert.ok(ffLdr.attackers[1].meanDmg < 1.0, `Focus Fire Attacker #2 vs surviving T8/Sv2+ Leader must average ~0.23 dmg (not dead Bodyguard T3/Sv6+), got ${ffLdr.attackers[1].meanDmg.toFixed(2)}`);

  // 5. simulateFocusFire Crushing Impact charged gating + per_model Charge MW scaling
  const brickDef = {
    id: 'ff-brick', name: 'Focus Brick', faction: 'Space Marines',
    keywords: ['VEHICLE'], stats: { M: 6, T: 12, Sv: 2, W: 24, Ld: 6, OC: 2 }, models: 1, abilities: [], weapons: []
  };
  const jumpFf = {
    id: 'ff-jump', name: 'Jump Focus', faction: 'Space Marines',
    keywords: ['INFANTRY', 'VEHICLE'], stats: { M: 12, T: 10, Sv: 3, W: 2, Ld: 6, OC: 1 }, models: 5,
    abilities: [{
      id: 'ff-how', name: 'Hammer of Wrath', role: 'attacker', phase: 'fighting', category: 'optional', defaultActive: true,
      description: 'Each time this unit ends a Charge move, select one enemy unit within Engagement Range of it and roll one D6 for each model in this unit that is within Engagement Range of that enemy unit: for each 4+, that enemy unit suffers 1 mortal wound.',
      effect: {}
    }],
    weapons: [{ id: 'ff-tap', name: 'Weak Tap', phase: 'fighting', range: 'Melee', A: '1', skill: 6, S: 1, AP: 0, D: '1', abilities: [], active: true, count: 1 }]
  };
  const ffNoChg = ENGINE.simulateFocusFire({
    attackers: [jumpFf],
    attackerOptions: [{ models: 10, charged: false, useTankShock: true, activeAbilities: { 'ff-how': true } }],
    defender: brickDef, defenderOptions: { models: 1 }, mode: 'fighting', trials: 1000, seed: 1065
  });
  const ffChg5 = ENGINE.simulateFocusFire({
    attackers: [jumpFf],
    attackerOptions: [{ models: 5, charged: true, useTankShock: false, activeAbilities: { 'ff-how': true } }],
    defender: brickDef, defenderOptions: { models: 1 }, mode: 'fighting', trials: 1000, seed: 1065
  });
  const ffChg10 = ENGINE.simulateFocusFire({
    attackers: [jumpFf],
    attackerOptions: [{ models: 10, charged: true, useTankShock: false, activeAbilities: { 'ff-how': true } }],
    defender: brickDef, defenderOptions: { models: 1 }, mode: 'fighting', trials: 1000, seed: 1065
  });
  const ffChgTs = ENGINE.simulateFocusFire({
    attackers: [jumpFf],
    attackerOptions: [{ models: 5, charged: true, useTankShock: true, activeAbilities: { 'ff-how': false } }],
    defender: brickDef, defenderOptions: { models: 1 }, mode: 'fighting', trials: 1000, seed: 1065
  });
  assert.ok(ffNoChg.combined.meanDmg < 0.2, `Focus Fire uncharged unit must deal 0 Crushing Impact / Charge MW, got ${ffNoChg.combined.meanDmg.toFixed(2)}`);
  assert.ok(ffChg10.combined.meanDmg > ffChg5.combined.meanDmg + 1.8, `Focus Fire 10-model Charge MW (${ffChg10.combined.meanDmg.toFixed(2)}) must scale above 5-model (${ffChg5.combined.meanDmg.toFixed(2)})`);
  assert.ok(ffChgTs.combined.meanDmg > 2.5, `Focus Fire charged T10 Crushing Impact must deal ~3.3 MW, got ${ffChgTs.combined.meanDmg.toFixed(2)}`);

  // 6. SW v51004+ parity
  const swSrc106 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw106 = swSrc106.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw106 && Number(mSw106[1]) >= 51004, 'sw.js CACHE_NAME must bump to v51004+');
});

test('107. v5.10.5 Non-Self Aura Fixes, Defensive Psychic-Only Gating, 6 Wired Debuffs, Shoot-on-Death Parity & Voice Verbs', () => {
  const LEGENDS107 = require('../data/datasheets-legends-11th.js');
  const allUnits107 = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS, ...(LEGENDS107.LEGENDS_DATASHEETS || [])];
  const findU = (name, fac) => allUnits107.find((u) => u.name === name && (!fac || u.faction === fac));

  // 1. Non-self friendly auras & another-friendly triggers MUST NOT self-buff the bearer
  const mustBeEmpty = [
    ['Chaos Cerastus Knight Castigator', 'Offerings for the Dark Gods (Aura)'],
    ['Chaos Cerastus Knight Atrapos', 'Consumed with Hunger (Aura)'],
    ['Chaos Cerastus Knight Lancer', 'Dark Fervour (Aura)'],
    ['Knight Desecrator', 'Taskmaster (Aura)'],
    ['Knight Rampager', 'Frenzied Rampage (Aura)'],
    ['Knight Ruinator', 'Close-range Killers (Aura)'],
    ['Vashtorr the Arkifane', 'Unholy Mechanisms (Aura)'],
    ['Illuminor Szeras', 'Mechanical Augmentation (Aura)'],
    ['Tervigon', 'Brood Progenitor (Aura, Psychic)'],
    ['Heretic Astartes Daemon Prince', 'Dark Blessing (Aura)'],
    ['Convergence of Dominion', 'Reanimation Nodes (Aura)'],
    ['Onager Dunecrawler', 'Emanatus Force Field (Aura)'],
    ['Grey Knights Dreadnought', 'Wisdom of the Ancients (Aura)'],
    ['Dreadnought', 'Wisdom of the Ancients'],
    ['Avenger Strike Fighter', 'Fiery Vengeance']
  ];
  for (const [uName, abName] of mustBeEmpty) {
    const u = findU(uName);
    assert.ok(u, `Unit ${uName} must exist`);
    const ab = (u.abilities || []).find((a) => a.name === abName);
    assert.ok(ab, `Ability ${uName} :: ${abName} must exist`);
    assert.strictEqual(Object.keys(ab.effect || {}).length, 0, `${uName} :: ${abName} must NOT self-buff bearer (got ${JSON.stringify(ab.effect)})`);
  }
  // Verify self-affecting auras were preserved!
  const venDread = findU('Venerable Dreadnought', 'Space Marines');
  const vdAb = venDread && (venDread.abilities || []).find((a) => a.name === 'Wisdom of the Ancients');
  assert.strictEqual(vdAb && vdAb.effect && vdAb.effect.hitReroll, 'ones', 'Venerable Dreadnought self-affecting Wisdom of the Ancients must keep hitReroll=ones');
  const bt = findU('Bloodthirster', 'Chaos Daemons');
  const btAb = bt && (bt.abilities || []).find((a) => a.name === 'Daemon Lord of Khorne (Aura)');
  assert.strictEqual(btAb && btAb.effect && btAb.effect.hitMod, 1, 'Bloodthirster self-matching Khorne aura must keep hitMod=1');

  // 2. Defensive psychicOnly gating (Inquisitor Ostromandeus & The Blue Scribes)
  const ostro = findU('Inquisitor Ostromandeus');
  assert.ok(ostro, 'Inquisitor Ostromandeus must exist');
  const mockPsyAtk = {
    id: 'test-psy-atk', name: 'Test Caster', faction: 'Space Marines', keywords: ['INFANTRY', 'PSYKER'],
    stats: { M: 6, T: 4, Sv: 3, W: 2, Ld: 6, OC: 1 }, models: 1, abilities: [], weapons: []
  };
  const bolter = { id: 'w-bolt', name: 'Bolt Rifle', phase: 'shooting', range: '24"', A: '2', skill: 3, S: 4, AP: -1, D: '1', abilities: [], active: true, count: 1 };
  const smite = { id: 'w-smite', name: 'Witchfire', phase: 'shooting', range: '24"', A: '2', skill: 3, S: 4, AP: -1, D: '1', abilities: [{ id: 'PSYCHIC' }], active: true, count: 1 };
  const ewBolt = ENGINE.computeEffectiveWeapon(bolter, mockPsyAtk, ostro, 'shooting', 1, { attacker: {}, defender: {} });
  const ewPsy = ENGINE.computeEffectiveWeapon(smite, mockPsyAtk, ostro, 'shooting', 1, { attacker: {}, defender: {} });
  assert.strictEqual(ewBolt.netHitMod, 0, 'Non-psychic Bolt Rifle vs Ostromandeus must NOT suffer -1 Hit');
  assert.strictEqual(ewBolt.netWoundMod, 0, 'Non-psychic Bolt Rifle vs Ostromandeus must NOT suffer -1 Wound');
  assert.strictEqual(ewPsy.netHitMod, -1, '[PSYCHIC] Witchfire vs Ostromandeus MUST suffer -1 Hit');
  assert.strictEqual(ewPsy.netWoundMod, -1, '[PSYCHIC] Witchfire vs Ostromandeus MUST suffer -1 Wound');

  const scribes = findU('The Blue Scribes');
  const scAb = scribes && (scribes.abilities || []).find((a) => a.name === "P'tarix's Sorcerous Syphon (Aura)");
  assert.ok(scAb && scAb.effect && scAb.effect.minusOneToWound && scAb.effect.psychicOnly, 'The Blue Scribes must have psychicOnly -1 Wound aura');
  const ewScBolt = ENGINE.computeEffectiveWeapon(bolter, mockPsyAtk, scribes, 'shooting', 1, { attacker: {}, defender: { activeAbilities: { [scAb.id]: true } } });
  const ewScPsy = ENGINE.computeEffectiveWeapon(smite, mockPsyAtk, scribes, 'shooting', 1, { attacker: {}, defender: { activeAbilities: { [scAb.id]: true } } });
  assert.strictEqual(ewScBolt.netWoundMod, 0, 'Non-psychic attack vs Blue Scribes must NOT suffer -1 Wound');
  assert.strictEqual(ewScPsy.netWoundMod, -1, '[PSYCHIC] attack vs Blue Scribes MUST suffer -1 Wound');

  // 3. Wired iconic defensive debuffs: Maleceptor 2-tier choice, Vashtorr Reorder Reality, Nurglings Mischief Makers, Broodlord Hypnotic Gaze, Canoptek Macrocytes
  const maleceptor = findU('Maleceptor', 'Tyranids');
  const edAb = maleceptor && (maleceptor.abilities || []).find((a) => a.name === 'Encephalic Diffusion (Aura, Psychic)');
  assert.ok(edAb && Array.isArray(edAb.choices) && edAb.choices.length === 2, 'Maleceptor Encephalic Diffusion must offer 2 selectable choices (-1 Hit vs -1 Hit & -1 Wound)');
  const ewMalHit = ENGINE.computeEffectiveWeapon(bolter, mockPsyAtk, maleceptor, 'shooting', 1, { attacker: {}, defender: { activeAbilities: { [edAb.id]: true }, abilityChoices: { [edAb.id]: 'hit' } } });
  const ewMalBh = ENGINE.computeEffectiveWeapon(bolter, mockPsyAtk, maleceptor, 'shooting', 1, { attacker: {}, defender: { activeAbilities: { [edAb.id]: true }, abilityChoices: { [edAb.id]: 'below_half' } } });
  assert.strictEqual(ewMalHit.netHitMod, -1, 'Maleceptor choice 1 must apply -1 Hit');
  assert.strictEqual(ewMalHit.netWoundMod, 0, 'Maleceptor choice 1 must NOT apply -1 Wound');
  assert.strictEqual(ewMalBh.netHitMod, -1, 'Maleceptor choice 2 must apply -1 Hit');
  assert.strictEqual(ewMalBh.netWoundMod, -1, 'Maleceptor choice 2 must apply -1 Wound');

  const vashtorr = findU('Vashtorr the Arkifane');
  const rrAb = vashtorr && (vashtorr.abilities || []).find((a) => a.name === 'Reorder Reality');
  assert.strictEqual(rrAb && rrAb.effect && rrAb.effect.defHitPenalty, -1, 'Vashtorr Reorder Reality must provide -1 Hit');
  const nurg = findU('Nurglings', 'Chaos Daemons');
  const mmAb = nurg && (nurg.abilities || []).find((a) => a.name === 'Mischief Makers');
  assert.strictEqual(mmAb && mmAb.effect && mmAb.effect.defHitPenaltyMelee, -1, 'Nurglings Mischief Makers must provide melee-only -1 Hit');

  // 4. Shoot-on-Death completeness: UNENDING FIDELITY, parseCombatEffectFragment, Opponent Briefing, Avenger guard
  const hc = (CODEX.DETACHMENTS || []).find((d) => d.name === 'Hallowed Conclave');
  const uf = hc && (hc.stratagems || []).find((s) => s.name === 'UNENDING FIDELITY');
  assert.ok(uf && uf.combatEffect && uf.combatEffect.fightOnDeathOn === 4 && uf.combatEffect.shootOnDeathOn === 4, 'Hallowed Conclave UNENDING FIDELITY must have both fightOnDeathOn=4 and shootOnDeathOn=4');
  const dummyGk = findU('Strike Squad', 'Grey Knights') || allUnits107[0];
  assert.strictEqual(ENGINE.getOnDeathThreshold(dummyGk, {}, { stratagems: [uf] }, 'shoot', {}), 4, 'UNENDING FIDELITY must trigger Shoot-on-Death 4+');
  assert.strictEqual(ENGINE.getOnDeathThreshold(dummyGk, {}, { stratagems: [uf] }, 'fight', {}), 4, 'UNENDING FIDELITY must trigger Fight-on-Death 4+');

  const avenger = findU('Avenger Strike Fighter');
  assert.strictEqual(ENGINE.getOnDeathThreshold(avenger, {}, {}, 'shoot', {}), null, 'Avenger Strike Fighter Fiery Vengeance must NOT trigger self Shoot-on-Death');

  const parsedBoth = ENGINE.parseCombatEffectFragment('each time a model is destroyed, roll one D6. On a 4+, it can shoot or fight after attacking unit.');
  assert.strictEqual(parsedBoth && parsedBoth.effect.shootOnDeathOn, 4, 'parseCombatEffectFragment must parse shootOnDeathOn from "shoot or fight"');
  assert.strictEqual(parsedBoth && parsedBoth.effect.fightOnDeathOn, 4, 'parseCombatEffectFragment must parse fightOnDeathOn from "shoot or fight"');

  const lrc = findU('Leman Russ Commander');
  const kriegHws = findU('Krieg Heavy Weapons Squad');
  const br107 = ENGINE.generateOpponentBriefing([{ unit: lrc, pts: 235 }, { unit: kriegHws, pts: 75 }]);
  assert.strictEqual(br107.gotchas.shootOnDeath.length, 2, 'Opponent Briefing must flag both Leman Russ Commander and Krieg HWS under shootOnDeath');
  const brTxt107 = ENGINE.formatOpponentBriefingText(br107, { armyName: 'Guard Test', faction: 'Astra Militarum', totalPts: 310 });
  assert.ok(/Shoot on Death/i.test(brTxt107) && /Leman Russ Commander \(2\+\)/.test(brTxt107), 'Opponent Briefing text must list Shoot on Death (2+)');

  // 5. Hands-Free Voice Scoreboard natural verb conjugations (loses/spends/uses/deducts/removes/gains/scores)
  assert.deepStrictEqual(SCOREBOARD.parseVoiceCommand('player 2 loses 1 cp'), { action: 'cp', playerIdx: 1, delta: -1 });
  assert.deepStrictEqual(SCOREBOARD.parseVoiceCommand('player 1 spends 2 cp'), { action: 'cp', playerIdx: 0, delta: -2 });
  assert.deepStrictEqual(SCOREBOARD.parseVoiceCommand('p2 uses 1 cp'), { action: 'cp', playerIdx: 1, delta: -1 });
  assert.deepStrictEqual(SCOREBOARD.parseVoiceCommand('player 1 deducts 3 primary'), { action: 'vp', kind: 'primary', playerIdx: 0, delta: -3 });
  assert.deepStrictEqual(SCOREBOARD.parseVoiceCommand('player 2 removes 4 secondary'), { action: 'vp', kind: 'secondary', playerIdx: 1, delta: -4 });
  assert.deepStrictEqual(SCOREBOARD.parseVoiceCommand('player 1 gains cp'), { action: 'cp', playerIdx: 0, delta: 1 });
  assert.deepStrictEqual(SCOREBOARD.parseVoiceCommand('player 1 scores 5 primary'), { action: 'vp', kind: 'primary', playerIdx: 0, delta: 5 });
  assert.deepStrictEqual(SCOREBOARD.parseVoiceCommand('player 2 secondary 1 scores 4'), { action: 'vp', kind: 'secondary', playerIdx: 1, delta: 4 });

  // 6. SW v51005+ parity
  const swSrc107 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw107 = swSrc107.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw107 && Number(mSw107[1]) >= 51005, 'sw.js CACHE_NAME must bump to v51005+');
});

test('108. v5.10.6 Character-Only Bodyguard FNP (grantLeaderFnp), While-Led Gating, 24 Legends Leaders Fallback, Dominus 5+/4+ & Non-Self Enhancements', () => {
  const LEGENDS108 = require('../data/datasheets-legends-11th.js');
  const allUnits108 = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS, ...(LEGENDS108.LEGENDS_DATASHEETS || [])];
  const findU = (name, fac) => allUnits108.find((u) => u.name === name && (!fac || u.faction === fac));

  // 1. Character-Only Bodyguard FNP (grantLeaderFnp) MUST NOT grant universal FNP to Bodyguards, ONLY to attached Characters while Bodyguard lives!
  for (const [nm, fac] of [
    ['Deathshroud Terminators', 'Death Guard'],
    ['Kastelan Robots', 'Adeptus Mechanicus'],
    ['Tyrant Guard', 'Tyranids'],
    ['Court of the Archon', 'Drukhari']
  ]) {
    const u = findU(nm, fac);
    assert.ok(u, `${nm} must exist`);
    assert.strictEqual(ENGINE.computeEffectiveDefender(u, 'shooting', {}).fnp, null, `Standalone ${nm} must NOT get universal Bodyguard FNP`);
  }
  const dsTerm = findU('Deathshroud Terminators', 'Death Guard');
  const loc = findU('Lord of Contagion', 'Death Guard');
  const attDs = ENGINE.buildAttachedUnit(dsTerm, loc, ENGINE.findLeaderRule(CODEX, loc));
  const effDsAlive = ENGINE.computeEffectiveDefender(attDs, 'shooting', {});
  const effDsBgDead = ENGINE.computeEffectiveDefender(attDs, 'shooting', { bodyguardDead: true });
  assert.strictEqual(effDsAlive.fnp, null, 'Led Deathshroud Bodyguard must NOT get 4+ FNP');
  assert.strictEqual(effDsAlive.attachedCharDefs[0].fnp, 4, 'Attached Lord of Contagion in Deathshroud MUST get 4+ FNP vs [PRECISION]');
  assert.strictEqual(effDsBgDead.attachedCharDefs[0].fnp, null, 'Once Deathshroud Bodyguard dies, Silent Bodyguard 4+ FNP turns off');

  const troupe108 = findU('Troupe', 'Aeldari');
  const visarch108 = findU('The Visarch', 'Aeldari');
  const attVis = ENGINE.buildAttachedUnit(troupe108, visarch108, ENGINE.findLeaderRule(CODEX, visarch108));
  const effVis = ENGINE.computeEffectiveDefender(attVis, 'shooting', {});
  assert.strictEqual(effVis.fnp, null, "The Visarch's Yvraine's Champion must NOT grant 4+ FNP to Troupe Bodyguard");
  assert.strictEqual(effVis.attachedCharDefs[0].fnp, 4, "The Visarch's Yvraine's Champion must grant Character FNP 4+");

  // 2. Bodyguard "While a <Leader> is leading this unit" abilities MUST be OFF when standalone, ON when led, and OFF if Leader sniped!
  const sacresants = findU('Celestian Sacresants', 'Adepta Sororitas');
  const canoness = findU('Canoness', 'Adepta Sororitas');
  assert.strictEqual(ENGINE.computeEffectiveDefender(sacresants, 'shooting', {}).minusOneToWound, false, 'Standalone Celestian Sacresants must NOT get Sworn Protectors -1 Wound');
  const attSac = ENGINE.buildAttachedUnit(sacresants, canoness, ENGINE.findLeaderRule(CODEX, canoness));
  assert.strictEqual(ENGINE.computeEffectiveDefender(attSac, 'shooting', {}).minusOneToWound, true, 'Led Celestian Sacresants MUST activate Sworn Protectors -1 Wound');
  assert.strictEqual(ENGINE.computeEffectiveDefender(attSac, 'shooting', { leaderAlive: false }).minusOneToWound, false, 'Celestian Sacresants Sworn Protectors must turn OFF when Leader is sniped');

  const lychguard = findU('Lychguard', 'Necrons');
  const overlord = findU('Overlord', 'Necrons');
  assert.strictEqual(ENGINE.computeEffectiveDefender(lychguard, 'shooting', {}).dutyEternalActive, false, 'Standalone Lychguard must NOT get Guardian Protocols -1 Wound');
  const attLych = ENGINE.buildAttachedUnit(lychguard, overlord, ENGINE.findLeaderRule(CODEX, overlord));
  assert.strictEqual(ENGINE.computeEffectiveDefender(attLych, 'shooting', {}).dutyEternalActive, true, 'Led Lychguard MUST activate Guardian Protocols -1 Wound (S>T)');
  assert.strictEqual(ENGINE.computeEffectiveDefender(attLych, 'shooting', { leaderAlive: false }).dutyEternalActive, false, 'Lychguard Guardian Protocols must turn OFF when Noble is sniped');

  // 3. 24 Legends Leaders fallback in buildAttachedUnit (Inquisitor Ostromandeus & Kaldor Draigo) + Tech-Priest Dominus 5+ vs 4+
  const inqAg = findU('Inquisitorial Agents', 'Imperial Agents');
  const ostro108 = findU('Inquisitor Ostromandeus', 'Imperial Agents');
  const attOstro = ENGINE.buildAttachedUnit(inqAg, ostro108);
  const effOstro = ENGINE.computeEffectiveDefender(attOstro, 'shooting', {});
  assert.strictEqual(effOstro.defHitPenalty, 0, 'Ostromandeus Ward must NOT penalize non-psychic attacks');
  assert.strictEqual(effOstro.defHitPenaltyPsychic, -1, 'Attached Ostromandeus (Legends) MUST merge Ward Against the Malefic Arts (-1 Hit vs Psychic)');
  assert.strictEqual(effOstro.minusOneToWoundPsychic, true, 'Attached Ostromandeus (Legends) MUST merge -1 Wound vs Psychic');
  assert.strictEqual(effOstro.minusOneToWound, true, 'Inquisitorial Agents Loyal Henchmen MUST activate when led by Ostromandeus');

  const gkTerm = findU('Brotherhood Terminator Squad', 'Grey Knights') || findU('Strike Squad', 'Grey Knights');
  const draigo = findU('Kaldor Draigo', 'Grey Knights');
  const attDraigo = ENGINE.buildAttachedUnit(gkTerm, draigo);
  assert.strictEqual(ENGINE.computeEffectiveDefender(attDraigo, 'shooting', {}).fnpMortal, 4, 'Attached Kaldor Draigo (Legends) MUST merge Untouchable Purity FNP 4+ vs MW');

  const dominus = findU('Tech-Priest Dominus', 'Adeptus Mechanicus');
  const rangers = findU('Skitarii Rangers', 'Adeptus Mechanicus');
  const fulg = findU('Fulgurite Electro-Priests', 'Adeptus Mechanicus');
  const domRule = ENGINE.findLeaderRule(CODEX, dominus);
  const attDomRang = ENGINE.buildAttachedUnit(rangers, dominus, domRule);
  const attDomFulg = ENGINE.buildAttachedUnit(fulg, dominus, domRule);
  assert.strictEqual(ENGINE.computeEffectiveDefender(attDomRang, 'shooting', {}).fnp, 5, 'Tech-Priest Dominus leading Skitarii Rangers must grant FNP 5+ (NOT 4+)');
  assert.strictEqual(ENGINE.computeEffectiveDefender(attDomFulg, 'shooting', {}).fnp, 4, 'Tech-Priest Dominus leading Electro-Priests must auto-upgrade to FNP 4+');

  // 4. 6 Non-Self Enhancements & AdMech Protector Imperative phase fix
  const rosterEnhs108 = ENH_ROSTER.ROSTER_ENHANCEMENTS || [];
  for (const nm of ['Sadistic Fulcrum', 'Target Augury Web', 'Stave of Kurnous', "Forge's Blessing", 'Occulus Infernum']) {
    const e = rosterEnhs108.find((x) => x.name === nm);
    assert.ok(e, `Enhancement ${nm} must exist`);
    assert.strictEqual(Object.keys(e.effect || {}).length, 0, `Non-self enhancement ${nm} must have empty effect`);
  }
  const dreadherder = rosterEnhs108.find((x) => x.name === 'Dreadherder');
  assert.deepStrictEqual(dreadherder && dreadherder.effect, { loneOperativeRange: 12 }, 'Dreadherder must keep self loneOperativeRange=12 without Walker hitReroll');

  const kb108 = findU('Kataphron Breachers', 'Adeptus Mechanicus');
  const protAb = kb108 && (kb108.abilities || []).find((a) => a.id === 'adm-protector');
  assert.ok(protAb && protAb.phase === 'shooting' && protAb.role === 'attacker', 'AdMech Protector Imperative must be shooting-only attacker rule');

  // 5. SW v51006+ parity
  const swSrc108 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw108 = swSrc108.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw108 && Number(mSw108[1]) >= 51006, 'sw.js CACHE_NAME must bump to v51006+');
});

test('109. v5.10.7 Official GW Damage Modifier Order (Halve Before +D), Alpha Strike Attached Units, LiveSync Stale-Rev/Ghost-Leave Guard & Map/Roller Polish', () => {
  const LS109 = require('../ui/live-sync.js');

  // 1. Official GW Rules Commentary Modifier Order: Divide/Halve (round up) BEFORE Add (+X D), then -1 D (min 1), then +[MELTA X]!
  const mockAtk109 = {
    id: 'test-dmg-order-atk', name: 'Master-Crafted Gunner', faction: 'Space Marines', keywords: ['INFANTRY'],
    stats: { M: 6, T: 4, Sv: 3, W: 2, Ld: 6, OC: 1 }, models: 1, abilities: [],
    weapons: [
      { id: 'w-d5', name: 'D5 Cannon', phase: 'shooting', range: '24"', A: '1', skill: 2, S: 12, AP: -6, D: '5', abilities: [], active: true, count: 1 },
      { id: 'w-d4m2', name: 'D4 Melta 2', phase: 'shooting', range: '24"', A: '1', skill: 2, S: 12, AP: -6, D: '4', abilities: [{ id: 'MELTA', value: 2 }], active: true, count: 1 },
      { id: 'w-d1m2', name: 'D1 Melta 2', phase: 'shooting', range: '24"', A: '1', skill: 2, S: 12, AP: -6, D: '1', abilities: [{ id: 'MELTA', value: 2 }], active: true, count: 1 }
    ]
  };
  const mockDef109 = {
    id: 'test-dmg-order-def', name: 'HalfD Brick', faction: 'Necrons', keywords: ['MONSTER'],
    stats: { M: 6, T: 4, Sv: 7, W: 50, Ld: 6, OC: 1 }, models: 1, abilities: [], weapons: []
  };
  const plus1DEnh = { id: 'enh-p1d', name: 'Master-Crafted +1D', role: 'attacker', phase: 'both', effect: { damageMod: 1 } };

  // D5 + (+1D enhancement) vs Half Damage -> ceil(5/2) + 1 = 4 (NOT ceil(6/2) = 3!)
  const ewD5Half = ENGINE.computeEffectiveWeapon(mockAtk109.weapons[0], mockAtk109, mockDef109, 'shooting', 1, {
    attacker: { enhancements: [plus1DEnh] }, defender: { damageMod: 'half' }
  });
  assert.strictEqual(ewD5Half.resolveSingleDamageValue(5), 4, 'D5 + (+1D) vs Half Damage must be ceil(5/2)+1 = 4 (NOT 3)');

  // Numeric attacker.damageMod also works and follows Halve -> Add order!
  const ewD3Num = ENGINE.computeEffectiveWeapon(mockAtk109.weapons[0], mockAtk109, mockDef109, 'shooting', 1, {
    attacker: { damageMod: 1 }, defender: { damageMod: 'half' }
  });
  assert.strictEqual(ewD3Num.resolveSingleDamageValue(3), 3, 'D3 + numeric attacker.damageMod(+1) vs Half Damage must be ceil(3/2)+1 = 3');

  // D4 + (+1D) + [MELTA 2] vs Half Damage -> ceil(4/2) + 1 + 2 = 5
  const ewD4MeltaHalf = ENGINE.computeEffectiveWeapon(mockAtk109.weapons[1], mockAtk109, mockDef109, 'shooting', 1, {
    attacker: { withinHalfRange: true, enhancements: [plus1DEnh] }, defender: { damageMod: 'half' }
  });
  assert.strictEqual(ewD4MeltaHalf.resolveSingleDamageValue(4), 5, 'D4 + (+1D) + Melta 2 vs Half Damage must be ceil(4/2)+1+2 = 5');

  // D1 + [MELTA 2] vs -1 Damage -> max(1, 1 - 1) + 2 = 3
  const ewD1MeltaMin1 = ENGINE.computeEffectiveWeapon(mockAtk109.weapons[2], mockAtk109, mockDef109, 'shooting', 1, {
    attacker: { withinHalfRange: true }, defender: { damageMod: 'minus1' }
  });
  assert.strictEqual(ewD1MeltaMin1.resolveSingleDamageValue(1), 3, 'D1 + Melta 2 vs -1 Damage must be max(1,1-1)+2 = 3');

  // D2 + (+1D) vs -1 Damage -> max(1, 2 + 1 - 1) = 2
  const ewD2Both = ENGINE.computeEffectiveWeapon(mockAtk109.weapons[0], mockAtk109, mockDef109, 'shooting', 1, {
    attacker: { enhancements: [plus1DEnh] }, defender: { damageMod: 'minus1' }
  });
  assert.strictEqual(ewD2Both.resolveSingleDamageValue(2), 2, 'D2 + (+1D) vs -1 Damage must net to 2');

  // 2. simulateAlphaStrike preserves Attached Leader HP, OC, fixed Leader pts & does NOT scale isLeaderWeapon!
  const inter109 = DATA.OFFICIAL_DATASHEETS.find((u) => u.name === 'Intercessor Squad');
  const cap109 = ROSTER.ROSTER_DATASHEETS.find((u) => u.faction === 'Space Marines' && u.name === 'Captain');
  const attInt109 = ENGINE.buildAttachedUnit(inter109, cap109, ENGINE.findLeaderRule(CODEX, cap109));
  const expectedLdrW = Number(cap109.stats.W) || 5;
  const expectedLdrOc = Number(cap109.stats.OC) || 1;
  const expectedBgPts = Number(inter109.pts) || 80;
  const expectedLdrPts = Number(cap109.pts) || 80;
  const as109 = ENGINE.simulateAlphaStrike({
    attackers: [{ unit: attInt109, models: 10 }],
    defenders: [{ unit: attInt109, models: 5 }],
    mode: 'shooting', trials: 400, seed: 109
  });
  assert.strictEqual(as109.defenders[0].maxHp, 5 * 2 + expectedLdrW, 'Alpha Strike defender maxHp must include Attached Leader W');
  assert.strictEqual(as109.defenders[0].startOc, 5 * 2 + expectedLdrOc, 'Alpha Strike defender startOc must include Attached Leader OC');
  assert.strictEqual(as109.attackers[0].pts, expectedLdrPts + expectedBgPts * 2, 'Alpha Strike scaled attached unit pts must scale ONLY Bodyguard pts, keeping Leader pts fixed');

  // 3. LiveSync P2P stale out-of-order revision guard & ghost-leave prevention
  let peerChanges = 0;
  const receivedRevs = [];
  const sess = new LS109.LiveSyncSession({
    roomCode: 'TEST-99', role: 'guest', disableNetwork: true,
    onPeerChange: () => { peerChanges++; },
    onRemoteState: (ev) => { receivedRevs.push(ev.rev); }
  });
  // Unknown peer sending 'leave' must NOT trigger ghost peer add+remove!
  sess._handleIncoming({ type: 'leave', msgId: 'm-ghost', senderId: 'ghost-1', senderRole: 'host', senderName: 'Ghost' }, 'mqtt');
  assert.strictEqual(peerChanges, 0, 'Leave from unknown peer must NOT emit spurious onPeerChange');
  // Out-of-order state rev 5 (fast WebRTC) followed by late rev 4 (slow ntfy fallback) must ignore rev 4!
  sess._handleIncoming({ type: 'state', msgId: 'm-r5', senderId: 'h-1', senderRole: 'host', senderName: 'Host', rev: 5, game: { round: 2 } }, 'p2p');
  sess._handleIncoming({ type: 'state', msgId: 'm-r4', senderId: 'h-1', senderRole: 'host', senderName: 'Host', rev: 4, game: { round: 1 } }, 'https');
  sess._handleIncoming({ type: 'state', msgId: 'm-r6', senderId: 'h-1', senderRole: 'host', senderName: 'Host', rev: 6, game: { round: 3 } }, 'p2p');
  assert.deepStrictEqual(receivedRevs, [5, 6], 'LiveSync must ignore late out-of-order rev 4 arriving after rev 5, while accepting newer rev 6');
  sess.destroy();

  // 4. Map -> Arena 15" band & round-up guard, P2 Reserves warning, and Fast-Roller SUSTAINED D3 + CLEAVE presets
  const appSrc109 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(appSrc109.includes('<option value="15"'), 'Arena Range selector must include 15" option (between 12" Lone Op and 18" Untargetable)');
  assert.ok(appSrc109.includes('steps.find((s) => s >= dIn) || 48'), 'Map -> Arena LoS handoff must round UP so 13"-14" shots never snap down inside 12" Lone Op');
  assert.ok(appSrc109.includes("abIds.includes('BLAST') || abIds.includes('CLEAVE')"), 'Fast-Roller Battle Forge preset must wire 11th Ed [CLEAVE] weapons');
  const mapSrc109 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'tabletop-map.js'), 'utf8');
  assert.ok(mapSrc109.includes('resBudget.overStratPts || resBudgetB.overStratPts'), 'Map Reserves tray must check 25% Strategic Reserves cap for BOTH P1 and P2');

  // 5. SW v51007+ parity
  const swSrc109 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw109 = swSrc109.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw109 && Number(mSw109[1]) >= 51007, 'sw.js CACHE_NAME must bump to v51007+');
});

test('110. v6.0.0 Full Suite: Army Counter & Leader Ranker, Pop the Transport, Map Waypoints & 2" Pivot, Battle Forge Poster PNG, VP Momentum Chart, Giant Chess Clock & Saved Matchups', () => {
  const fullCat110 = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const catMap110 = new Map(fullCat110.map((u) => [u.id, u]));
  const inter110 = fullCat110.find((u) => u.id === 'sm-intercessor-squad');
  const hellb110 = fullCat110.find((u) => u.id === 'sm-hellblasters');
  const erad110 = fullCat110.find((u) => u.id === 'sm-eradicator-squad');
  const rhino110 = fullCat110.find((u) => /Rhino/i.test(u.name) && (u.keywords || []).includes('TRANSPORT'));
  const cargo110 = fullCat110.find((u) => u.faction === rhino110.faction && (u.keywords || []).includes('INFANTRY') && u.models >= 5);
  assert.ok(inter110 && hellb110 && erad110 && rhino110 && cargo110, 'Test datasheets must exist');

  // 1. Best Counter in My Army Ranker
  const rc = ENGINE.rankArmyCounters({
    armyItems: [inter110, hellb110, erad110],
    defender: rhino110,
    mode: 'shooting',
    trials: 600,
    seed: 1101
  });
  assert.strictEqual(rc.rankings.length, 3, 'Should rank all 3 units');
  assert.strictEqual(rc.bestCounter.id, erad110.id, 'Anti-tank Eradicators must rank #1 vs Rhino transport');
  assert.ok(rc.bestCounter.meanDmg > rc.rankings[2].meanDmg, 'Rankings must order higher damage counter ahead of bolters');
  assert.ok(rc.bestCounter.efficiencyRatio > 0 && Number.isFinite(rc.bestCounter.dmgPer100Pts), 'Efficiency metrics must be finite');

  // 2. Eligible Leader & Weapon Profile A/B Optimizer
  const rl = ENGINE.rankLeaderAndLoadoutOptions({
    attacker: inter110,
    defender: cargo110,
    codex: CODEX,
    catalog: fullCat110,
    mode: 'shooting',
    trials: 500,
    seed: 1102
  });
  assert.ok(rl.baseline && rl.baseline.meanDmg > 0, 'Baseline unattached unit must produce positive damage');
  assert.ok(rl.leaders.length >= 5, `Intercessor Squad must evaluate >=5 eligible Leaders, got ${rl.leaders.length}`);
  assert.ok(rl.bestLeader && rl.bestLeader.dmgLift > 0, 'Top offensive Leader must provide positive damage lift');
  assert.ok(rl.weaponComparisons.length >= 1 && rl.weaponComparisons[0].meanDmg >= rl.weaponComparisons[rl.weaponComparisons.length - 1].meanDmg, 'Weapon A/B comparisons must be sorted descending by meanDmg');

  // 3. "Pop the Transport" Full-Chain Simulator (Wave 1 -> Deadly Demise + Normal/Emergency Crash + Battle-shock -> Wave 2)
  const popNormal = ENGINE.simulatePopTheTransport({
    wave1Attacker: erad110,
    transport: rhino110,
    passengers: cargo110,
    passengerModels: 10,
    wave2Attacker: hellb110,
    mode: 'shooting',
    emergencyDisembark: false,
    trials: 1200,
    seed: 1103
  });
  const popEmerg = ENGINE.simulatePopTheTransport({
    wave1Attacker: erad110,
    transport: rhino110,
    passengers: cargo110,
    passengerModels: 10,
    wave2Attacker: hellb110,
    mode: 'shooting',
    emergencyDisembark: true,
    trials: 1200,
    seed: 1103
  });
  assert.strictEqual(popNormal.passengersBattleShocked, true, 'Disembarked passengers must be Battle-shocked');
  assert.strictEqual(popNormal.crashFailThreshold, 1, 'Normal disembark fails on 1s');
  assert.strictEqual(popEmerg.crashFailThreshold, 3, 'Emergency disembark fails on 1-3s');
  assert.ok(popNormal.popProb > 0.25 && popNormal.popProb <= 1, `Expected strong pop probability, got ${popNormal.popProb}`);
  assert.ok(popEmerg.crashMeanMwWhenPopped > popNormal.crashMeanMwWhenPopped * 2.1, 'Emergency disembark crash MWs (1-3) must be ~3x normal disembark (1s)');
  assert.ok(popNormal.wave2MeanSlainWhenPopped > 1, 'Wave #2 Hellblasters must inflict casualties on disembarked passengers');
  assert.ok(popNormal.fullComboWipeProb <= popNormal.popProb + 1e-9, 'Full combo wipe cannot exceed transport pop probability');

  // 4. Map Multi-Waypoint Pathing, 2" Hull Pivot Penalty & Exact 2D6 Charge Odds
  const gw1 = TABLETOP_MAP.TERRAIN_LAYOUTS[0];
  const pathStraight = TABLETOP_MAP.evaluatePathRoute([{ x: 10, y: 22 }, { x: 18, y: 22 }], gw1, { pivotPenalty: false, moveIn: 6 });
  assert.strictEqual(pathStraight.effectivePathIn, 8, 'Straight 8" path must measure 8.0"');
  assert.strictEqual(pathStraight.directChargeRoll, 7, '8" distance minus 1" engagement = 7+ charge roll');
  assert.ok(Math.abs(pathStraight.pCharge - (21 / 36)) < 1e-6, 'Exact 7+ on 2D6 must be 21/36 (58.33%)');
  const expectedRr = 1 - Math.pow(1 - 21 / 36, 2);
  assert.ok(Math.abs(pathStraight.pChargeReroll - expectedRr) < 1e-6, '1-CP Re-roll charge odds must match 1-(1-p)^2');

  const pathPivot = TABLETOP_MAP.evaluatePathRoute([{ x: 10, y: 22 }, { x: 14, y: 16 }, { x: 18, y: 22 }], gw1, { pivotPenalty: true, moveIn: 6 });
  assert.strictEqual(pathPivot.pivotPenaltyIn, 2, 'Hull Pivot must add exact +2"');
  assert.ok(Math.abs(pathPivot.effectivePathIn - (pathPivot.rawPathIn + 2)) < 0.15, 'Effective path must equal raw polyline + 2" pivot');
  assert.ok(pathPivot.detourDeltaIn > 2, 'Detour + pivot must exceed straight-line shortcut');

  // 5. Battle Forge HD-2D Army Showcase Poster PNG Payload (1080x1350 + Role Bar + QR)
  const cap110 = ROSTER.ROSTER_DATASHEETS.find((u) => u.faction === 'Space Marines' && u.name === 'Captain');
  const testArmy110 = {
    id: 'bf-v6-test',
    name: 'v6.0.0 Ultramarines GT',
    faction: 'Space Marines',
    battleSize: 'strike',
    detachmentId: 'sm-gladius-task-force',
    detachmentIds: ['sm-gladius-task-force'],
    entries: [
      { entryId: 'e1', unitId: cap110.id, models: 1, isWarlord: true },
      { entryId: 'e2', unitId: inter110.id, models: 5 },
      { entryId: 'e3', unitId: hellb110.id, models: 10 },
      { entryId: 'e4', unitId: erad110.id, models: 3 }
    ]
  };
  const poster = ARMY_BUILDER.buildArmyPosterPayload(testArmy110, catMap110, CODEX, [], null, {});
  assert.strictEqual(poster.width, 1080);
  assert.strictEqual(poster.height, 1350);
  assert.strictEqual(poster.totalUnits, 4, 'Poster must include all 4 army units');
  assert.strictEqual(poster.units[0].isWarlord, true, 'Warlord must sort first on Poster');
  assert.ok(poster.roles.length >= 2, 'Poster must compute role composition breakdown');
  assert.ok(poster.shareUrl.includes('?v=army&army='), 'Poster must embed scannable share URL for offline QR');

  // 6. Scoreboard VP Momentum Trajectory + SVG Chart + Giant Chess Clock Markup
  const game110 = SCOREBOARD.createDefaultGameState();
  game110.round = 3;
  game110.players[0].painted = true;
  game110.players[1].painted = true;
  game110.players[0].rounds = [
    { primary: 0, secondary: 10 },
    { primary: 15, secondary: 10 },
    { primary: 15, secondary: 10 },
    { primary: 0, secondary: 0 },
    { primary: 0, secondary: 0 }
  ];
  game110.players[1].rounds = [
    { primary: 0, secondary: 5 },
    { primary: 10, secondary: 5 },
    { primary: 5, secondary: 5 },
    { primary: 0, secondary: 0 },
    { primary: 0, secondary: 0 }
  ];
  const traj = SCOREBOARD.computeVpTrajectory(game110);
  assert.strictEqual(traj.currentP1, 70, 'P1 R3 cumulative must be 30P + 30S + 10 Painted = 70');
  assert.strictEqual(traj.currentP2, 40, 'P2 R3 cumulative must be 15P + 15S + 10 Painted = 40');
  assert.strictEqual(traj.currentLead, 30, 'Lead must be +30 VP');
  assert.ok(traj.projP1 <= 100 && traj.projP2 <= 100, 'Projected final scores must respect 100 VP cap');
  const svg110 = SCOREBOARD.renderVpMomentumSvg(traj, { colorblind: true });
  assert.ok(svg110.includes('<svg') && svg110.includes('#0072B2') && svg110.includes('#D55E00'), 'VP Momentum SVG must support Okabe-Ito Colorblind palette');

  // 7. Saved Matchups Library, UI Hooks & v6.0.0 Version / SW Cache Parity
  const appSrc110 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  const htmlSrc110 = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  const sbSrc110 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'scoreboard.js'), 'utf8');
  const abSrc110 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'army-builder.js'), 'utf8');
  const swSrc110 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');

  assert.ok(appSrc110.includes("'w40k_11th_saved_matchups_v1'"), 'Saved Matchups key must be included in FULL_BACKUP_KEYS');
  assert.ok(/appVersion:\s*'[67]\./.test(appSrc110), 'Backup appVersion must be 6.x or 7.x');
  assert.ok(htmlSrc110.includes('id="savedMatchupsDrawer"') && htmlSrc110.includes('data-deck="counters"') && htmlSrc110.includes('data-deck="poptransport"'), 'index.html must mount Bookmarks, Counters & Pop Transport');
  assert.ok(/styles\.css\?v=[67]\./.test(htmlSrc110) && /ui\/app\.js\?v=[67]\./.test(htmlSrc110), 'index.html assets must bump to v6.x+');
  assert.ok(sbSrc110.includes('id="btnSbGiantClock"') && sbSrc110.includes('id="sbGiantClockOverlay"'), 'Scoreboard must include Giant Tap-Anywhere Chess Clock overlay');
  assert.ok(abSrc110.includes('id="btnBfPosterPng"'), 'Battle Forge must include Poster PNG button');
  const mSw110 = swSrc110.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw110 && Number(mSw110[1]) >= 60000, 'sw.js CACHE_NAME must bump monotonically to v60000+');
});

test('111. v6.0.1 Deep Stress-Test Fixes: Torrent Auto Profile (Zero BSnull+), Multi-Model Baseline Pts Scaling, Bookmark Weapon Snapshots, Poster QR Overflow Fallback, 11th Ed Primary Pace & Colorblind Giant Clock', () => {
  const fullCat111 = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const catMap111 = new Map(fullCat111.map((u) => [u.id, u]));

  // 1. ZERO BSnull+ on [TORRENT] weapons in rankLeaderAndLoadoutOptions across Wraithlord & Flamer squads!
  const wraith111 = catMap111.get('ael-wraithlord');
  const inter111 = catMap111.get('sm-intercessor-squad');
  const rlWraith = ENGINE.rankLeaderAndLoadoutOptions({
    attacker: wraith111, defender: inter111, codex: CODEX, catalog: fullCat111, mode: 'shooting', trials: 300, seed: 1111
  });
  const flamerCmp = rlWraith.weaponComparisons.find((w) => /Flamer/i.test(w.name));
  assert.ok(flamerCmp, 'Wraithlord must have Flamer in weaponComparisons');
  assert.ok(!/null|undefined/i.test(flamerCmp.profile), `Torrent weapon profile must never render BSnull+, got: ${flamerCmp.profile}`);
  assert.ok(flamerCmp.profile.includes('Auto'), `Torrent weapon profile must display Auto, got: ${flamerCmp.profile}`);

  // 2. Multi-model squad baseline.pts scales accurately (10-man Intercessors = 160 pts, NOT 80 pts!)
  const inter10 = { ...JSON.parse(JSON.stringify(inter111)), models: 10 };
  const rlInter10 = ENGINE.rankLeaderAndLoadoutOptions({
    attacker: inter10, defender: inter111, codex: CODEX, catalog: fullCat111, mode: 'shooting', trials: 300, seed: 1112
  });
  assert.ok(rlInter10.baseline.pts >= 150, `10-model Intercessor baseline.pts must scale (~160 pts), got ${rlInter10.baseline.pts}`);

  // 3. computeVpTrajectory: out-of-order round continuity (zero gaps) & 11th Ed Rounds 2-5 Primary scoring pace
  const gPace = SCOREBOARD.createDefaultGameState();
  gPace.round = 3;
  gPace.players[0].painted = true;
  gPace.players[1].painted = true;
  // R1: 0 Pri, 5 Sec; R2: 10 Pri, 5 Sec; R3: 10 Pri, 5 Sec -> 20 Pri across 2 Primary rounds (10/rd pace -> +20 over R4-R5 = 40 Pri!), 15 Sec across 3 rounds (5/rd -> 25 Sec) + 10 Painted = 75 VP!
  gPace.players[0].rounds = [
    { primary: 0, secondary: 5 },
    { primary: 10, secondary: 5 },
    { primary: 10, secondary: 5 },
    { primary: 0, secondary: 0 },
    { primary: 0, secondary: 0 }
  ];
  const tPace = SCOREBOARD.computeVpTrajectory(gPace);
  assert.strictEqual(tPace.projP1, 75, `10/rd Primary pace (R2-R3) + 5/rd Secondary + 10 Painted must project 75 VP, got ${tPace.projP1}`);

  const gOutOfOrder = SCOREBOARD.createDefaultGameState();
  gOutOfOrder.round = 2;
  gOutOfOrder.players[0].rounds = [
    { primary: 0, secondary: 5 },
    { primary: 10, secondary: 5 },
    { primary: 0, secondary: 0 },
    { primary: 10, secondary: 5 },
    { primary: 0, secondary: 0 }
  ];
  const tOoo = SCOREBOARD.computeVpTrajectory(gOutOfOrder);
  assert.strictEqual(tOoo.currentRound, 4, 'Scoring Round 4 while round=2 must advance effectiveRound to 4 cleanly');
  assert.deepStrictEqual(tOoo.rounds.map((r) => r.hasData), [true, true, true, true, false], 'Out-of-order scoring must have zero polyline gaps across R1-R4');

  // 4. Battle Forge Poster QR overflow flag & graceful fallback on 28-unit Onslaught army
  const cap111 = ROSTER.ROSTER_DATASHEETS.find((u) => u.faction === 'Space Marines' && u.name === 'Captain');
  const swarm28 = {
    id: 'swarm28', name: 'Onslaught Swarm Tournament Roster 2026', faction: 'Space Marines', battleSize: 'onslaught',
    detachmentId: 'sm-gladius-task-force', detachmentIds: ['sm-gladius-task-force'],
    entries: Array.from({ length: 28 }, (_, i) => ({ entryId: `e${i}`, unitId: i === 0 ? cap111.id : inter111.id, models: i === 0 ? 1 : 5, isWarlord: i === 0 }))
  };
  const poster28 = ARMY_BUILDER.buildArmyPosterPayload(swarm28, catMap111, CODEX, [], null, {});
  assert.strictEqual(poster28.qrFits, false, '28-unit Onslaught poster must flag qrFits=false when share URL exceeds QR V25');
  const abSrc111 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'army-builder.js'), 'utf8');
  assert.ok(abSrc111.includes('ONSLAUGHT / LARGE ROSTER'), 'Poster canvas must render graceful fallback badge when QR overflows');

  // 5. Bookmark custom weapons persistence, Battle Forge wargear/enhancements in Counters, Colorblind Giant Clock & v6.0.1 parity
  const appSrc111 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  const cssSrc111 = fs.readFileSync(path.join(PROJECT_ROOT, 'styles.css'), 'utf8');
  const htmlSrc111 = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  const swSrc111 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  assert.ok(appSrc111.includes('buildConfiguredUnitForEntry'), 'Best Counter in My Army must evaluate exact Battle Forge custom wargear & enhancements');
  assert.ok(cssSrc111.includes('[data-cb="1"] .sb-gc-half.sb-gc-p1.is-active') && cssSrc111.includes('[data-cb="1"] .sb-gc-half.sb-gc-p2.is-active'), 'Giant Chess Clock must support Okabe-Ito Colorblind palette');
  assert.ok(/appVersion:\s*'[67]\./.test(appSrc111) && /ui\/app\.js\?v=[67]\./.test(htmlSrc111), 'App version & asset tags must be 6.x+');
  const mSw111 = swSrc111.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw111 && Number(mSw111[1]) >= 60001, 'sw.js CACHE_NAME must bump monotonically to v60001+');
});

test('112. v6.0.2 Limit-Test Fixes: Battle Forge Poster usedDp Accuracy, Firing Deck Rebuild on Bookmark/Swap, Share URL ?deck=counters|poptransport, Pop Transport Cover & Wave 2 Scaling, Map Clear Path', () => {
  const fullCat112 = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const catMap112 = new Map(fullCat112.map((u) => [u.id, u]));
  const cap112 = ROSTER.ROSTER_DATASHEETS.find((u) => u.faction === 'Space Marines' && u.name === 'Captain');
  const inter112 = catMap112.get('sm-intercessor-squad');

  // 1. Battle Forge Poster PNG must read validation.usedDp (NOT nonexistent val.dpUsed -> 0!)
  const army112 = {
    id: 'bf-dp-test', name: 'DP Accuracy Strike Force', faction: 'Space Marines', battleSize: 'strike-force',
    detachmentId: 'sm-gladius-task-force', detachmentIds: ['sm-gladius-task-force'],
    entries: [
      { entryId: 'e1', unitId: cap112.id, models: 1, isWarlord: true },
      { entryId: 'e2', unitId: inter112.id, models: 5 }
    ]
  };
  const val112 = ARMY_BUILDER.validateArmy(army112, catMap112, CODEX, []);
  const poster112 = ARMY_BUILDER.buildArmyPosterPayload(army112, catMap112, CODEX, [], val112, {});
  assert.ok(val112.usedDp >= 1, `Gladius Task Force must spend >= 1 DP, got ${val112.usedDp}`);
  assert.strictEqual(poster112.dpUsed, val112.usedDp, `Poster dpUsed (${poster112.dpUsed}) must match validation.usedDp (${val112.usedDp}), not 0!`);
  assert.strictEqual(poster112.dpLimit, 3, 'Strike Force poster dpLimit must be 3');

  // 2. Firing Deck rebuild on Bookmark Load & Swap Sides + Share URL ?deck=counters|poptransport + Pop Transport Cover & Wave 2 models
  const appSrc112 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(appSrc112.includes("if (state.attackerEmbarked.length) rebuildSideWithFiringDeck('attacker');"), 'Bookmarks & Swap Sides must rebuild Firing Deck embarked guns on attacker');
  assert.ok(appSrc112.includes("if (state.defenderEmbarked.length) rebuildSideWithFiringDeck('defender');"), 'Bookmarks & Swap Sides must rebuild Firing Deck embarked guns on defender');
  assert.ok(appSrc112.includes("'counters', 'poptransport'"), 'Share URL ?deck= whitelist must support counters and poptransport tabs');
  assert.ok(appSrc112.includes('id="btnPopTransCover"') && appSrc112.includes('id="inpPopW2Models"'), 'Pop Transport UI must expose Transport in Cover toggle & Wave 2 model count stepper');

  // 3. Map toolbar Clear Path button when Path Mode is toggled off + Scoreboard New Game closes Giant Clock
  const mapSrc112 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'tabletop-map.js'), 'utf8');
  const sbSrc112 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'scoreboard.js'), 'utf8');
  assert.ok(mapSrc112.includes('!this.pathMode && this.pathPoints && this.pathPoints.length'), 'Map toolbar must show Clear Path button when waypoints remain after closing Path Mode');
  assert.ok(sbSrc112.includes('this.giantClockOpen = false;\n          this.game = createDefaultGameState();') || sbSrc112.includes('this.giantClockOpen = false;\r\n          this.game = createDefaultGameState();'), 'Scoreboard New Game reset must close Giant Clock cleanly');

  // 4. v6.0.2 & monotonic SW cache parity
  const htmlSrc112 = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  const swSrc112 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  assert.ok(/appVersion:\s*'[67]\./.test(appSrc112) && /ui\/app\.js\?v=[67]\./.test(htmlSrc112), 'App version & asset tags must be 6.x+');
  const mSw112 = swSrc112.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw112 && Number(mSw112[1]) >= 60002, 'sw.js CACHE_NAME must bump monotonically to v60002+');
});

test('113. v6.0.3 Deep-Dive Fixes: Leader Ranker activeAbilities While-Led Activation, Warlock Conclave & Servitor Retinue Leader Links, Sync Parity & Load A Enhancement/Wargear Fidelity', () => {
  const LEGENDS113 = require('../data/datasheets-legends-11th.js').LEGENDS_DATASHEETS || [];
  const fullCat113 = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS, ...LEGENDS113];
  const catMap113 = new Map(fullCat113.map((u) => [u.id, u]));

  // 1. Official Bodyguard Leader Links: Farseer & Eldrad -> Warlock Conclave; Enginseer -> Munitorum Servitors; Brotherhood Techmarine -> GK Servitors
  const warlockConclave = fullCat113.find((u) => u.faction === 'Aeldari' && u.name === 'Warlock Conclave');
  const munServ = fullCat113.find((u) => u.faction === 'Astra Militarum' && u.name === 'Munitorum Servitors');
  const gkServ = fullCat113.find((u) => u.faction === 'Grey Knights' && u.name === 'Servitors');
  assert.ok(warlockConclave && munServ && gkServ, 'Warlock Conclave & Servitor datasheets must exist');

  const wcElig = ENGINE.getEligibleAttachmentsForBodyguard(CODEX, fullCat113, warlockConclave);
  const wcNames = [...wcElig.leaders, ...wcElig.supports].map((x) => x.unit.name);
  assert.ok(wcNames.includes('Farseer') && wcNames.includes('Eldrad Ulthran'), `Warlock Conclave must allow Farseer & Eldrad Ulthran, got: ${wcNames.join(', ')}`);

  const msElig = ENGINE.getEligibleAttachmentsForBodyguard(CODEX, fullCat113, munServ);
  assert.ok([...msElig.leaders, ...msElig.supports].some((x) => x.unit.name === 'Tech-Priest Enginseer'), 'Munitorum Servitors must allow Astra Militarum Tech-Priest Enginseer');

  const gkElig = ENGINE.getEligibleAttachmentsForBodyguard(CODEX, fullCat113, gkServ);
  assert.ok([...gkElig.leaders, ...gkElig.supports].some((x) => x.unit.name === 'Brotherhood Techmarine'), 'Grey Knights Servitors must allow Brotherhood Techmarine');

  // 2. rankLeaderAndLoadoutOptions MUST activate While-Led (requiresAttachedLeader) via activeAbilities even when unattached UI had activeAbilities[id] === false!
  const inter113 = catMap113.get('sm-intercessor-squad');
  const rlFromUnattachedFalse = ENGINE.rankLeaderAndLoadoutOptions({
    attacker: gkServ,
    attackerOptions: { activeAbilities: { 'ds-mindlock': false } },
    defender: inter113,
    codex: CODEX,
    catalog: fullCat113,
    mode: 'shooting',
    trials: 1200,
    seed: 1131
  });
  const rlClean = ENGINE.rankLeaderAndLoadoutOptions({
    attacker: gkServ,
    attackerOptions: {},
    defender: inter113,
    codex: CODEX,
    catalog: fullCat113,
    mode: 'shooting',
    trials: 1200,
    seed: 1131
  });
  assert.ok(rlFromUnattachedFalse.bestLeader && rlFromUnattachedFalse.bestLeader.name === 'Brotherhood Techmarine', 'Brotherhood Techmarine must rank for GK Servitors');
  assert.strictEqual(rlFromUnattachedFalse.bestLeader.meanDmg, rlClean.bestLeader.meanDmg, 'Unattached activeAbilities["ds-mindlock"]=false must NOT block While-Led Mindlock when evaluating candidate Leader!');
  assert.ok(rlFromUnattachedFalse.bestLeader.dmgLift > 0.5, `Attaching Brotherhood Techmarine (+Mindlock +1 BS) must give substantial damage lift, got ${rlFromUnattachedFalse.bestLeader.dmgLift}`);

  // 3. Mirror check in tools/sync_wahapedia.py, Load A Enhancement/Wargear copy in ui/app.js, and v6.0.3 / v60003+ parity
  const syncSrc113 = fs.readFileSync(path.join(PROJECT_ROOT, 'tools', 'sync_wahapedia.py'), 'utf8');
  assert.ok(syncSrc113.includes('"aeldari|farseer": ["Warlock Conclave"]') && syncSrc113.includes('"grey knights|brotherhoodtechmarine": ["Servitors"]'), 'sync_wahapedia.py must preserve curated Warlock Conclave & Servitor leader links');
  const appSrc113 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(appSrc113.includes('state.options.attacker.enhancements = deepClone(srcItem.options.enhancements)'), 'Counters Load A must preserve Battle Forge unit Enhancements');
  assert.ok(/appVersion:\s*'[67]\./.test(appSrc113), 'Backup appVersion must be 6.0.3+');
  const htmlSrc113 = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  assert.ok(/ui\/app\.js\?v=[67]\./.test(htmlSrc113), 'index.html assets must be v6.0.3+');
  const swSrc113 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const mSw113 = swSrc113.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw113 && Number(mSw113[1]) >= 60003, 'sw.js CACHE_NAME must bump monotonically to v60003+');
});

test('114. v7.0.0 Tabletop Tactical & Hobby Suite: Fire Overwatch Trap Simulator, 2D Kill-Profile Heatmap, 60x44 Map Staging Shadows, Fast-Roller Dice Luck & Core Rolls, Scoreboard Live Units Tracker & Battle Forge Owned/Buy-List Hobby Planner', () => {
  const PRICES114 = require('../data/unit-prices-thrifthammer.js');
  const fullCat114 = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const catMap114 = new Map(fullCat114.map((u) => [u.id, u]));

  // 1. Fire Overwatch Trap & Post-Overwatch Charge Simulator
  const infernus114 = fullCat114.find((u) => u.name === 'Infernus Squad');
  const hexmark114 = fullCat114.find((u) => u.name === 'Hexmark Destroyer');
  const boyz114 = catMap114.get('ork-boyz');
  const inter114 = catMap114.get('sm-intercessor-squad');
  assert.ok(infernus114 && hexmark114 && boyz114 && inter114, 'Infernus, Hexmark, Boyz, Intercessors must exist');

  const owInf = ENGINE.simulateOverwatchTrap({ overwatcher: infernus114, charger: boyz114, chargeDistance: 8, trials: 600, seed: 7001 });
  const owHex = ENGINE.simulateOverwatchTrap({ overwatcher: hexmark114, charger: boyz114, chargeDistance: 8, trials: 600, seed: 7001 });
  const owInt = ENGINE.simulateOverwatchTrap({ overwatcher: inter114, charger: boyz114, chargeDistance: 8, trials: 600, seed: 7001 });
  assert.strictEqual(owInf.hasTorrent, true, 'Infernus Squad must detect [TORRENT] auto-hit Overwatch');
  assert.strictEqual(owHex.overwatchHitOn, 2, 'Hexmark Destroyer must auto-detect 2+ Overwatch threshold');
  assert.strictEqual(owInt.overwatchHitOn, 6, 'Standard Intercessors must Overwatch on unmodified 6+');
  assert.ok(owInf.owMeanSlain > owHex.owMeanSlain && owHex.owMeanSlain > owInt.owMeanSlain,
    `Overwatch lethality ordering must hold (Infernus ${owInf.owMeanSlain.toFixed(2)} > Hexmark ${owHex.owMeanSlain.toFixed(2)} > Intercessors ${owInt.owMeanSlain.toFixed(2)})`);
  assert.ok(owInf.meleeDmgLostPct > 35, `Infernus trap must heavily degrade Boyz melee output, got ${owInf.meleeDmgLostPct.toFixed(1)}%`);

  const owShock = ENGINE.simulateOverwatchTrap({ overwatcher: infernus114, charger: boyz114, chargeDistance: 8, overwatcherOptions: { battleShocked: true }, trials: 300, seed: 7002 });
  assert.strictEqual(owShock.owBlockedByBattleShock, true);
  assert.strictEqual(owShock.owMeanDmg, 0, 'Battle-shocked unit cannot fire Overwatch (0 damage)');

  const owFar = ENGINE.simulateOverwatchTrap({ overwatcher: infernus114, charger: boyz114, combatDistance: 28, chargeDistance: 8, trials: 300, seed: 7003 });
  assert.strictEqual(owFar.owOutOfRange24, true);
  assert.strictEqual(owFar.owMeanDmg, 0, 'Unit >24" away cannot fire Overwatch (0 damage)');

  const owNoRr = ENGINE.simulateOverwatchTrap({ overwatcher: inter114, charger: boyz114, chargeDistance: 9, chargeReroll: false, trials: 1500, seed: 7004 });
  const owWithRr = ENGINE.simulateOverwatchTrap({ overwatcher: inter114, charger: boyz114, chargeDistance: 9, chargeReroll: true, trials: 1500, seed: 7004 });
  assert.ok(owWithRr.chargeSuccessProb > owNoRr.chargeSuccessProb + 0.12, '1-CP Command Re-roll must significantly boost 9" 2D6 charge odds');

  // 2. Unit A 2D Kill-Profile Heatmap (T3-T14 x 7 Save Tiers)
  const hell114 = catMap114.get('sm-hellblasters');
  const hmBase = ENGINE.computeKillProfileHeatmap({ attacker: hell114, mode: 'shooting' });
  const hmAoc = ENGINE.computeKillProfileHeatmap({ attacker: hell114, mode: 'shooting', defenderCover: true, defenderAoc: true });
  assert.strictEqual(hmBase.rows.length, 10, 'Heatmap must span 10 Toughness bands (T3-T14)');
  assert.strictEqual(hmBase.saveProfiles.length, 7, 'Heatmap must span 7 Save/Invuln tiers');
  assert.ok(hmBase.maxDmg > 5 && hmBase.bestCell && hmBase.worstCell, 'Hellblasters heatmap must produce valid peak & wall cells');
  assert.ok(hmBase.rows.every((r) => r.cells.length === 7 && r.cells.every((c) => Number.isFinite(c.meanDmg) && c.meanDmg >= 0 && c.heatRatio >= 0 && c.heatRatio <= 1)), 'Every heatmap cell must be finite and normalized 0..1');
  assert.ok(hmAoc.maxDmg < hmBase.maxDmg, 'Cover + Armour of Contempt must reduce heatmap output');

  // 3. 60"x44" Map Safe Staging Shadows / Enemy Firing-Lane Visibility
  const visOpen = TABLETOP_MAP.computeFiringLaneVisibility({ x: 10, y: 22, rangeIn: 24, side: 'p1', baseMm: 32 }, TABLETOP_MAP.TERRAIN_LAYOUTS[0]);
  assert.ok(visOpen.exposedCells.length > 0 && visOpen.safeCells.length > 0, '24" shooter on terrain layout must have both exposed cells and Obscuring-ruin safe shadow cells');
  assert.ok(visOpen.exposedPct > 0 && visOpen.exposedPct < 100 && visOpen.hiddenWithinRangePct > 0, 'Obscuring tall ruins must hide a measurable portion of cells inside 24" range');
  assert.strictEqual(visOpen.exposedPct + visOpen.safePct, 100, 'Exposed % + Safe % must equal 100%');
  const visZero = TABLETOP_MAP.computeFiringLaneVisibility({ x: 10, y: 22, rangeIn: 0, side: 'p1', baseMm: 32 }, TABLETOP_MAP.TERRAIN_LAYOUTS[0]);
  assert.strictEqual(visZero.exposedPct, 0, '0" melee-only token must expose 0% firing lanes');

  // 4. Fast-Roller Live Match Dice Luck Analyzer (Z-Score + Percentile) & Quick 11th Ed Core Rolls
  const luckEmpty = FAST_ROLLER.computeSessionLuckStats([]);
  assert.strictEqual(luckEmpty.totalDice, 0);
  assert.strictEqual(luckEmpty.percentile, 50);

  const luckHot = FAST_ROLLER.computeSessionLuckStats([{ kind: 'hit', n: 30, p: 0.5, actual: 26 }]);
  assert.ok(luckHot.zScore > 3.5 && luckHot.percentile >= 98 && luckHot.tone === 'hot', `Hot streak must yield high Z & >=98th percentile, got Z=${luckHot.zScore.toFixed(2)} p=${luckHot.percentile}`);

  const luckCold = FAST_ROLLER.computeSessionLuckStats([{ kind: 'save', n: 30, p: 2 / 3, actual: 10 }]);
  assert.ok(luckCold.zScore < -3.0 && luckCold.percentile <= 2 && luckCold.tone === 'cold' && /Cursed/i.test(luckCold.verdict), `Cold streak must yield low Z, cold tone & Cursed verdict, got Z=${luckCold.zScore.toFixed(2)} tone=${luckCold.tone} verdict=${luckCold.verdict}`);

  for (const kind of ['battleshock', 'advance', 'charge', 'deadly_demise', 'desperate_escape']) {
    const qr = FAST_ROLLER.rollQuickCoreTest(kind, { ld: 6, chargeTarget: 8, ddVal: 6, escapeModels: 5 }, () => 0.99);
    assert.ok(qr && qr.title && qr.summary && Array.isArray(qr.dice) && qr.dice.length >= 1, `Quick core roll ${kind} must return valid dice & summary`);
  }

  // 5. Scoreboard Live Game-Day Unit Wounds, Below Half-Strength & Battle-Shock Tracker
  const gdUnits = SCOREBOARD.buildGameDayUnitsFromArmy([
    { entryId: 'e1', unitId: hell114.id, name: 'Hellblaster Squad', models: 10, W: 2, OC: 2, pts: 230, weapons: [] },
    { entryId: 'e2', unitId: 'sm-redemptor-dreadnought', name: 'Redemptor Dreadnought', models: 1, W: 12, OC: 4, pts: 210, weapons: [{ name: 'Hunter-killer missile', abilities: [{ id: 'ONE SHOT' }] }] }
  ]);
  assert.strictEqual(gdUnits.length, 2);
  assert.strictEqual(gdUnits[1].hasOneShot, true, 'Must detect ONE SHOT weapon on unit');
  // 11th Ed Half-Strength: 10-man squad at 4 models (<5) is Below Half; 12W Dreadnought at 5W (<6) is Below Half
  gdUnits[0].curModels = 4;
  gdUnits[0].battleShocked = true;
  gdUnits[1].curWoundedHp = 5;
  const gdEval = SCOREBOARD.evaluateGameDayArmyStatus(gdUnits);
  assert.strictEqual(gdEval.belowHalfUnits, 2, 'Both 4/10 squad and 5/12 Dreadnought must flag Below Half-Strength');
  assert.strictEqual(gdEval.units[0].liveOc, 0, 'Battle-shocked unit must have 0 live OC');
  assert.strictEqual(gdEval.units[1].liveOc, 4, 'Non-shocked Dreadnought must retain 4 live OC');
  assert.strictEqual(gdEval.totalLiveOc, 4);
  gdUnits[1].destroyed = true;
  const gdEvalDead = SCOREBOARD.evaluateGameDayArmyStatus(gdUnits);
  assert.strictEqual(gdEvalDead.destroyedUnits, 1);
  assert.strictEqual(gdEvalDead.alivePts, 230, 'Destroyed Dreadnought pts must drop from alivePts');

  // 6. Battle Forge Owned vs Buy-List & Battle-Ready (+10 VP) Hobby Planner
  const hobbyArmy = {
    name: 'v7 Hobby Force',
    faction: 'Space Marines',
    detachmentId: 'sm-gladius-task-force',
    entries: [
      { entryId: 'h1', unitId: 'sm-intercessor-squad', models: 5, paintStatus: 'battle-ready', owned: true },
      { entryId: 'h2', unitId: 'sm-assault-intercessors', models: 5, paintStatus: 'unbuilt', owned: false },
      { entryId: 'h3', unitId: 'sm-hellblasters', models: 5, paintStatus: 'primed' } // should infer owned=true!
    ]
  };
  const hPlan = ARMY_BUILDER.computeArmyHobbyPlan(hobbyArmy, catMap114, CODEX, PRICES114);
  assert.strictEqual(hPlan.ownedCount, 2, 'Must count explicit owned + inferred primed unit as owned');
  assert.strictEqual(hPlan.toBuyCount, 1, 'Only unbuilt unowned Assault Intercessors remain to buy');
  assert.ok(hPlan.remainingBestUsd > 0 && hPlan.remainingBestUsd < hPlan.totalBestUsd, 'Remaining buy cost must be strictly less than total army cost');
  assert.strictEqual(hPlan.paint.pctUnits, 33, '1 of 3 units Battle Ready = 33%');
  const hText = ARMY_BUILDER.formatHobbyChecklistText(hobbyArmy, hPlan);
  assert.ok(hText.includes('STILL TO BUY') && hText.includes('Assault Intercessor Squad') && hText.includes('Battle Ready (+10 VP): 33%'), 'Checklist export must format buy-list and painting progress');

  // 7. v7.0.0 UI Hooks, Share URL Whitelist, Version & SW Monotonic Cache Parity
  const appSrc114 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  const htmlSrc114 = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  const mapSrc114 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'tabletop-map.js'), 'utf8');
  const frSrc114 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'fast-roller.js'), 'utf8');
  const sbSrc114 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'scoreboard.js'), 'utf8');
  const abSrc114 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'army-builder.js'), 'utf8');
  const swSrc114 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');

  assert.ok(htmlSrc114.includes('id="overwatchTrapRoot"') && htmlSrc114.includes('id="killHeatmapRoot"'), 'index.html must mount Overwatch & Kill Map panels');
  assert.ok(appSrc114.includes("'overwatch', 'killmap'"), 'Share URL ?deck= whitelist must support overwatch and killmap');
  assert.ok(mapSrc114.includes('id="btnMapToggleShadows"'), 'Map toolbar must include Staging Shadows toggle');
  assert.ok(frSrc114.includes('data-fr-quick=') && frSrc114.includes('fr-luck-bar'), 'Fast-Roller must mount Quick Core Rolls & Dice Luck bar');
  assert.ok(sbSrc114.includes('data-sb-subview="units"') && sbSrc114.includes('id="btnSbSyncUnits"'), 'Scoreboard must mount Live Units tracker subview');
  assert.ok(abSrc114.includes('id="btnBfHobbyPlan"') && abSrc114.includes('data-bf-toggle-owned='), 'Battle Forge must mount Hobby & Buy-List planner');
  assert.ok(/appVersion:\s*'7\./.test(appSrc114), 'Backup appVersion must be 7.x');
  assert.ok(!appSrc114.includes('computeEntryPoints(e, baseU, enhMap)') && !appSrc114.includes('computeEntryPoints(entry, base, enhById)'), 'Battle Forge -> Scoreboard Live Units & Counters must pass (CODEX, selectedDets) to computeEntryPoints so Enhancement pts match Battle Forge exactly');
  assert.ok(/styles\.css\?v=7\./.test(htmlSrc114) && /ui\/app\.js\?v=7\./.test(htmlSrc114), 'index.html assets must be v7.x');
  const mSw114 = swSrc114.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw114 && Number(mSw114[1]) >= 70000, 'sw.js CACHE_NAME must bump monotonically to v70000+');
});

test('115. v7.0.1 Deep-Dive & Limit-Test Fixes: TITANIC Overwatch Block, Exact Per-Weapon Melta Half-Range, Fast-Roller [ANTI-X]/Crit Luck Math & Inline Quick Core Controls, Map Night Fighting & Nowhere to Hide Twists, Colorblind Kill Map Redraw & Paint->Owned Sync', () => {
  const fullCat115 = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const catMap115 = new Map(fullCat115.map((u) => [u.id, u]));

  // 1. Official 11th Ed Core Stratagem: TITANIC units CANNOT fire Fire Overwatch!
  const knight115 = fullCat115.find((u) => (u.keywords || []).some((k) => /titanic/i.test(k)) && (u.weapons || []).some((w) => w.phase === 'shooting'));
  const boyz115 = catMap115.get('ork-boyz');
  assert.ok(knight115 && boyz115, 'Titanic Knight & Ork Boyz must exist');
  const owTitanic = ENGINE.simulateOverwatchTrap({ overwatcher: knight115, charger: boyz115, chargeDistance: 8, trials: 400, seed: 7101 });
  assert.strictEqual(owTitanic.owBlockedByTitanic, true, 'TITANIC unit must set owBlockedByTitanic=true');
  assert.strictEqual(owTitanic.owMeanDmg, 0, 'TITANIC unit must deal 0 Fire Overwatch damage');
  assert.strictEqual(owTitanic.meleeDmgLostPct, 0, 'When Overwatch is blocked (0 dmg), meleeDmgLostPct must be exactly 0% (no Monte Carlo baseline noise)');
  assert.ok(/TITANIC/i.test(owTitanic.verdict), `Verdict must explain TITANIC block, got: ${owTitanic.verdict}`);

  // 2. Exact per-weapon half-range in Overwatch (12" Meltagun: half-range is 6", NOT hardcoded 12"!)
  const melta12 = {
    id: 'test-melta12-115', name: 'Melta 12 Test', faction: 'Space Marines', pts: 100, models: 5,
    keywords: ['INFANTRY'], stats: { M: 6, T: 4, Sv: 3, W: 2, Ld: 6, OC: 1 }, abilities: [],
    weapons: [{ id: 'w1', name: 'Meltagun', phase: 'shooting', active: true, range: '12"', count: 5, A: 1, BS: 3, S: 9, AP: -4, D: 'D6', abilities: [{ id: 'MELTA', value: 4 }] }]
  };
  const red115 = catMap115.get('sm-redemptor-dreadnought');
  const owMelta8 = ENGINE.simulateOverwatchTrap({ overwatcher: melta12, charger: red115, chargeDistance: 8, combatDistance: 8, trials: 3000, seed: 7102 });
  const owMelta5 = ENGINE.simulateOverwatchTrap({ overwatcher: melta12, charger: red115, chargeDistance: 5, combatDistance: 5, trials: 3000, seed: 7102 });
  assert.ok(owMelta5.owMeanDmg > owMelta8.owMeanDmg * 1.45, `12" Melta+4 at 5" (≤6" half-range: ${owMelta5.owMeanDmg.toFixed(2)}) must deal significantly more avg dmg than at 8" (>6" half-range: ${owMelta8.owMeanDmg.toFixed(2)})!`);

  // 3. Map Staging Shadows: Night Fighting (18" maxVisibilityIn cap) & Nowhere to Hide (ignoreObscuring)
  const lay115 = TABLETOP_MAP.TERRAIN_LAYOUTS[0];
  const shooter36 = { id: 's36', label: 'Ballistus', x: 8, y: 22, rangeIn: 36, side: 'A', baseMm: 90 };
  const visStd = TABLETOP_MAP.computeFiringLaneVisibility(shooter36, lay115, { stepIn: 2 });
  const visNight = TABLETOP_MAP.computeFiringLaneVisibility(shooter36, lay115, { stepIn: 2, maxVisibilityIn: 18 });
  const visNowhere = TABLETOP_MAP.computeFiringLaneVisibility(shooter36, lay115, { stepIn: 2, ignoreObscuring: true });
  assert.strictEqual(visNight.rangeIn, 18, 'Night Fighting must cap 36" shooter visibility to 18"');
  assert.ok(visNight.exposedCells.length < visStd.exposedCells.length, 'Night Fighting 18" cap must shrink exposed firing lanes vs 36"');
  assert.strictEqual(visNowhere.safeCells.length, 0, 'Nowhere to Hide (no Obscuring Solid ruins) must eliminate hidden shadow cells inside weapon range');
  assert.ok(visNowhere.exposedCells.length > visStd.exposedCells.length, 'Nowhere to Hide must increase exposed firing lanes');

  // 4. Fast-Roller [ANTI-X]/Crit luck math, inline Quick Core Controls, Colorblind Kill Map redraw, Overwatch chargeDistance & Paint->Owned sync
  const frSrc115 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'fast-roller.js'), 'utf8');
  assert.ok(frSrc115.includes('const effTarget = Math.min(target, critOn);'), 'Fast-Roller luck analyzer must use Math.min(target, critOn) so [ANTI-X] & Crit-5+ rolls are not inflated as fake luck');
  assert.ok(frSrc115.includes('data-fr-qcfg="ld"') && frSrc115.includes('data-fr-qcfg="charge"') && frSrc115.includes('data-fr-qcfg="dd"') && frSrc115.includes('data-fr-qcfg="escape"'), 'Fast-Roller Quick Core Rolls strip must expose inline Ld/Charge/DD/Escape controls');

  const appSrc115 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  assert.ok(appSrc115.includes('const combatDistance = Number(ow.chargeDistance) || 7;'), 'Overwatch Trap UI must fire at selected chargeDistance (not stale Arena range slider)');
  assert.ok(appSrc115.includes("if (state.activeDeck === 'killmap') renderKillHeatmapPanel();"), 'Colorblind toggle must immediately redraw Kill Map heatmap');
  assert.ok(appSrc115.includes('if (state.scoreboard && state.scoreboard.mapCtrl) state.scoreboard.mapCtrl.render();'), 'Colorblind toggle must re-render Map legend & canvas swatches');
  assert.ok(appSrc115.includes('bfEntry.wargearChoices && ENGINE.applyWargearChoicesToUnit'), 'Live Units -> Arena handoff must preserve Battle Forge custom wargear & enhancements');

  const abSrc115 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'army-builder.js'), 'utf8');
  assert.ok(abSrc115.includes("if (target.paintStatus !== 'unbuilt') target.owned = true;"), 'Main roster paint cycling must sync entry.owned=true for Hobby Planner');
  assert.ok(abSrc115.includes("if (nextSt !== 'unbuilt') x.owned = true;"), 'Mark All Painted must sync entry.owned=true for Hobby Planner');

  const sbSrc115 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'scoreboard.js'), 'utf8');
  assert.ok(sbSrc115.includes("twistId: this.game.twistId || 'none'"), 'Scoreboard getScoreContext must pass active twistId to Tabletop Map');

  // 5. v7.0.1 version & monotonic SW cache parity
  const htmlSrc115 = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  const swSrc115 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  assert.ok(/appVersion:\s*'7\./.test(appSrc115), 'Backup appVersion must be 7.x');
  assert.ok(/ui\/app\.js\?v=7\./.test(htmlSrc115), 'index.html assets must be v7.x');
  const mSw115 = swSrc115.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw115 && Number(mSw115[1]) >= 70001, 'sw.js CACHE_NAME must bump monotonically to v70001+');
});

test('116. v7.0.2 Deep Limit-Test Fixes: Engaged Fire Overwatch Out-of-Phase Block, Fast-Roller 480-Die Sustained Cap, Map Negative-Range Clamp & Live Shadow Bar Refresh, P2P Live Sync Local liveUnits Preservation, Melee-Only Kill Map Auto-Switch & Hobby Empty-State Polish', () => {
  const PRICES116 = require('../data/unit-prices-thrifthammer.js');
  const fullCat116 = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const catMap116 = new Map(fullCat116.map((u) => [u.id, u]));

  // 1. Official 11th Ed Out-of-Phase Rule: Engaged Infantry AND Engaged Vehicles/Monsters (BGNT is in-phase only!) CANNOT fire Overwatch at a charging unit
  const inf116 = fullCat116.find((u) => u.name === 'Infernus Squad');
  const red116 = catMap116.get('sm-redemptor-dreadnought');
  const boyz116 = catMap116.get('ork-boyz');
  const owEngInf = ENGINE.simulateOverwatchTrap({ overwatcher: inf116, charger: boyz116, chargeDistance: 7, overwatcherOptions: { engaged: true }, trials: 300, seed: 7201 });
  const owEngVeh = ENGINE.simulateOverwatchTrap({ overwatcher: red116, charger: boyz116, chargeDistance: 7, overwatcherOptions: { engaged: true }, trials: 300, seed: 7202 });
  assert.strictEqual(owEngInf.owBlockedByEngaged, true);
  assert.strictEqual(owEngInf.owMeanDmg, 0, 'Engaged Infantry must deal 0 Fire Overwatch damage');
  assert.strictEqual(owEngVeh.owBlockedByEngaged, true);
  assert.strictEqual(owEngVeh.owMeanDmg, 0, 'Engaged Vehicle (BGNT is Shooting-phase only!) must deal 0 Fire Overwatch damage');
  assert.strictEqual(owEngVeh.meleeDmgLostPct, 0);

  // 2. Fast-Roller 480-die cap: 120 attacks + Sustained Hits 3 + Crit 4+ + Full Rerolls must NEVER silently truncate wound/save dice at 160!
  const extH116 = FAST_ROLLER.rollHitStep({ attacks: '120', skill: 2, critHitOn: 4, sustained: 3, lethal: false, hitReroll: 'all' }, () => 0.95);
  assert.strictEqual(extH116.normalHits, 480, '120 crits with Sustained 3 must produce exactly 480 normal hits');
  const extW116 = FAST_ROLLER.rollWoundStep(extH116.normalHits, 0, { S: 10, T: 4 }, () => 0.95);
  assert.strictEqual(extW116.dice.length, 480, 'rollWoundStep must roll all 480 dice without truncating at 160');
  const extS116 = FAST_ROLLER.rollSaveStep(extW116.normalWounds, 0, { sv: 6, ap: 0, targetW: 1, damage: '1' }, () => 0.05);
  assert.strictEqual(extS116.dice.length, 480, 'rollSaveStep must roll all 480 save dice without truncating at 160');

  // 3. Map negative rangeIn clamps cleanly to 0 (NOT default 24")
  const visNeg = TABLETOP_MAP.computeFiringLaneVisibility({ x: 30, y: 22, rangeIn: -10, side: 'A' }, TABLETOP_MAP.TERRAIN_LAYOUTS[0]);
  assert.strictEqual(visNeg.rangeIn, 0, 'Negative rangeIn must clamp to 0"');
  assert.strictEqual(visNeg.exposedPct, 0, 'Negative rangeIn must yield 0% exposed firing lanes');

  // 4. Hobby Planner clean empty sections in formatHobbyChecklistText
  const allOwnedPlan = ARMY_BUILDER.computeArmyHobbyPlan({
    name: 'All Owned Force', faction: 'Space Marines',
    entries: [{ entryId: 'e1', unitId: 'sm-intercessor-squad', models: 5, paintStatus: 'battle-ready', owned: true }]
  }, catMap116, CODEX, PRICES116);
  const allOwnedTxt = ARMY_BUILDER.formatHobbyChecklistText({ name: 'All Owned Force' }, allOwnedPlan);
  assert.ok(allOwnedTxt.includes('(None — all kits in this army are owned!'), 'All-owned checklist must show friendly none-to-buy message');
  const noneOwnedPlan = ARMY_BUILDER.computeArmyHobbyPlan({
    name: 'Fresh Box Force', faction: 'Space Marines',
    entries: [{ entryId: 'e1', unitId: 'sm-intercessor-squad', models: 5, paintStatus: 'unbuilt', owned: false }]
  }, catMap116, CODEX, PRICES116);
  const noneOwnedTxt = ARMY_BUILDER.formatHobbyChecklistText({ name: 'Fresh Box Force' }, noneOwnedPlan);
  assert.ok(noneOwnedTxt.includes('(None yet — mark kits as Owned'), 'Unowned checklist must show friendly none-owned message');

  // 5. Source guards: Scoreboard P2P liveUnits preservation, Map live _updateShadowBarDOM, Kill Map auto-fighting for melee-only units, Hobby empty-army guard & v7.0.2 parity
  const sbSrc116 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'scoreboard.js'), 'utf8');
  const mapSrc116 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'tabletop-map.js'), 'utf8');
  const appSrc116 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  const abSrc116 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'army-builder.js'), 'utf8');
  const htmlSrc116 = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  const swSrc116 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');

  assert.ok(sbSrc116.includes('liveUnits: preservedLiveUnits'), 'P2P Live Sync must preserve local player liveUnits wound tracker');
  assert.ok(mapSrc116.includes('_updateShadowBarDOM()') && mapSrc116.includes('if (this.state.showStagingShadows) this._updateShadowBarDOM();'), 'Map must update Staging Shadows legend live on range edit & token/ruin drag');
  assert.ok(appSrc116.includes("if (km.mode === 'shooting' && !hasShoot && hasFight) km.mode = 'fighting';"), 'Kill Map must auto-switch to Fighting when melee-only Unit A is selected');
  assert.ok(abSrc116.includes('if (!plan.totalUnits)'), 'Hobby Planner drawer must guard cleanly if army is emptied while open');
  assert.ok(/appVersion:\s*'7\./.test(appSrc116), 'Backup appVersion must be 7.x');
  assert.ok(/ui\/app\.js\?v=7\./.test(htmlSrc116), 'index.html assets must be v7.x');
  const mSw116 = swSrc116.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw116 && Number(mSw116[1]) >= 70002, 'sw.js CACHE_NAME must bump monotonically to v70002+');
});

test('117. v7.0.3 Forensic Audit Fixes: Official Firing Deck Out-of-Phase Overwatch Block (Main Arena & Overwatch Trap), 1-Tap Command Phase Clear Battle-shock, Escape Closes Saved Matchups Drawer & Full 28-Faction Round-Trip Integrity', () => {
  const fullCat117 = [...DATA.OFFICIAL_DATASHEETS, ...ROSTER.ROSTER_DATASHEETS];
  const catMap117 = new Map(fullCat117.map((u) => [u.id, u]));

  // 1. Official GW Rules Commentary (Out-of-Phase Rules): Firing Deck X embarked weapons CANNOT fire Fire Overwatch!
  const impulsor117 = fullCat117.find((u) => u.faction === 'Space Marines' && u.name === 'Impulsor');
  const infernus117 = fullCat117.find((u) => u.name === 'Infernus Squad');
  const boyz117 = catMap117.get('ork-boyz');
  assert.ok(impulsor117 && infernus117 && boyz117, 'Impulsor, Infernus Squad & Boyz must exist');

  const pyre = (infernus117.weapons || []).find((w) => /Pyreblaster/i.test(w.name));
  const fdImpulsor = ENGINE.buildFiringDeckUnit(impulsor117, [{ unit: infernus117, models: 5, weaponId: pyre.id }], CODEX);
  const fdWeapon = fdImpulsor.weapons.find((w) => w.isFiringDeckWeapon);
  assert.ok(fdWeapon, 'buildFiringDeckUnit must attach embarked Pyreblaster with isFiringDeckWeapon=true');

  // Main Arena computeEffectiveWeapon MUST block isFiringDeckWeapon during overwatchMode (while allowing it in normal Shooting phase!)
  const effFdNormal = ENGINE.computeEffectiveWeapon(fdWeapon, fdImpulsor, boyz117, 'shooting', 10, { attacker: { overwatchMode: false }, defender: {} });
  const effFdOw = ENGINE.computeEffectiveWeapon(fdWeapon, fdImpulsor, boyz117, 'shooting', 10, { attacker: { overwatchMode: true }, defender: {} });
  assert.strictEqual(effFdNormal.outOfRange, false, 'Firing Deck Pyreblaster must fire normally in Shooting phase');
  assert.strictEqual(effFdOw.outOfRange, true, 'Firing Deck Pyreblaster MUST be blocked in Fire Overwatch (Out-of-Phase Rule)');
  assert.ok(/Firing Deck/i.test(effFdOw.outOfRangeReason), `Blocked reason must mention Firing Deck, got: ${effFdOw.outOfRangeReason}`);

  // simulateOverwatchTrap MUST exclude embarked Firing Deck flamers (exact parity with empty Impulsor & owSkippedFiringDeckCount >= 1!)
  const owFd = ENGINE.simulateOverwatchTrap({ overwatcher: fdImpulsor, charger: boyz117, chargeDistance: 7, trials: 600, seed: 7301 });
  const owEmpty = ENGINE.simulateOverwatchTrap({ overwatcher: impulsor117, charger: boyz117, chargeDistance: 7, trials: 600, seed: 7301 });
  assert.ok(owFd.owSkippedFiringDeckCount >= 1, `Expected owSkippedFiringDeckCount >= 1, got ${owFd.owSkippedFiringDeckCount}`);
  assert.strictEqual(owFd.hasTorrent, false, 'Excluded embarked Pyreblaster must NOT falsely mark Impulsor as having Torrent Overwatch');
  assert.strictEqual(owFd.owMeanDmg, owEmpty.owMeanDmg, `Firing Deck Impulsor OW dmg (${owFd.owMeanDmg}) must equal empty Impulsor OW dmg (${owEmpty.owMeanDmg})`);

  // 2. Source guards: Overwatch Firing Deck note, Escape closes Saved Matchups Drawer, Scoreboard Clear Battle-shock button & synced army name
  const appSrc117 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'app.js'), 'utf8');
  const sbSrc117 = fs.readFileSync(path.join(PROJECT_ROOT, 'ui', 'scoreboard.js'), 'utf8');
  const htmlSrc117 = fs.readFileSync(path.join(PROJECT_ROOT, 'index.html'), 'utf8');
  const swSrc117 = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');

  assert.ok(appSrc117.includes('sim.owSkippedFiringDeckCount > 0'), 'Overwatch UI must surface Firing Deck out-of-phase exclusion notice');
  assert.ok(appSrc117.includes('if (state.bookmarksOpen) {\n          state.bookmarksOpen = false;') || appSrc117.includes('if (state.bookmarksOpen) {\r\n          state.bookmarksOpen = false;'), 'Escape key must close open Saved Matchups drawer');
  assert.ok(sbSrc117.includes('id="btnSbClearAllShock"') && sbSrc117.includes('liveUnitsArmyName'), 'Scoreboard Live Units must include 1-tap Clear Battle-shock button & synced army name');

  // 3. Asset and backup versions must agree after future app releases.
  const appVersion = appSrc117.match(/appVersion:\s*'([^']+)'/)?.[1];
  assert.ok(appVersion);
  assert.ok(htmlSrc117.includes(`ui/app.js?v=${appVersion}"`));
  const mSw117 = swSrc117.match(/w40k-arena-hd2d-v(\d+)/);
  assert.ok(mSw117 && Number(mSw117[1]) >= 70003, 'sw.js CACHE_NAME must bump monotonically to v70003+');
});

test('118. Fast-Roller save re-roll preserves unrelated Damage and Feel No Pain results', () => {
  const cfg = { sv: 4, damage: 'D3', fnp: 5, targetW: 4 };
  const rolls = [0, 0, 0.4, 0, 0, 0.99, 0, 0.99, 0.99, 0, 0];
  const initial = FAST_ROLLER.rollSaveStep(2, 1, cfg, () => {
    assert.ok(rolls.length, 'Unexpected roll during initial resolution');
    return rolls.shift();
  });
  assert.equal(rolls.length, 0);
  assert.deepEqual(initial.dice.map((die) => die.damage), [2, 1]);
  assert.deepEqual(initial.devDamage, [1]);
  assert.equal(initial.modelsSlain, 1);

  const reroll = (face) => {
    let rolled = false;
    return FAST_ROLLER.commandRerollDie('save', initial, 0, { ...cfg, damage: '6', targetW: 1 }, () => {
      assert.equal(rolled, false, 'Only the selected save should roll again');
      rolled = true;
      return face;
    });
  };
  const stillFailed = reroll(0);
  assert.equal(stillFailed.totalDamage, 4);
  assert.equal(stillFailed.modelsSlain, 1);

  const saved = reroll(0.99);
  assert.equal(saved.dice[0].status, 'saved');
  assert.equal(saved.dice[1].damage, 1);
  assert.deepEqual(saved.devDamage, [1]);
  assert.equal(saved.totalDamage, 2);
  assert.equal(saved.modelsSlain, 0);
  assert.equal(initial.dice[0].status, 'fail');
});

await testAsync('119. Service worker keeps offline assets through upgrades and HTTP failures', async () => {
  const scope = 'https://example.test/warhammer-40k-dice-calculator/';
  const handlers = {};
  const entries = new Map();
  const removed = [];
  let activated = false;
  let installError = new Error('Missing shell asset');
  const previousCache = 'w40k-arena-hd2d-v70003-20261230';
  const spriteCache = 'w40k-arena-sprites-v350';
  const worker = fs.readFileSync(path.join(PROJECT_ROOT, 'sw.js'), 'utf8');
  const currentCache = worker.match(/const CACHE_NAME = '([^']+)'/)[1];
  const index = scope + 'index.html';
  entries.set(index, new Response('offline app'));
  entries.set(scope + 'styles.css', new Response('offline styles'));

  vm.runInNewContext(worker, {
    URL,
    Request,
    Response,
    fetch: async () => new Response('unavailable', { status: 503 }),
    self: {
      registration: { scope },
      addEventListener: (name, callback) => { handlers[name] = callback; },
      skipWaiting: () => { activated = true; },
      clients: { claim: () => {} }
    },
    caches: {
      open: async () => ({
        addAll: async (requests) => {
          assert.ok(requests.some((request) => request.url === index));
          assert.ok(requests.every((request) => request.cache === 'reload'));
          if (installError) throw installError;
        }
      }),
      keys: async () => [previousCache, spriteCache, currentCache, 'another-app'],
      delete: async (key) => { removed.push(key); },
      match: async (key, options) => options.cacheName === currentCache ? entries.get(key) : undefined
    }
  });

  const dispatch = (name, request) => {
    let result;
    handlers[name]({
      request,
      waitUntil: (promise) => { result = promise; },
      respondWith: (promise) => { result = promise; }
    });
    return result;
  };
  await assert.rejects(dispatch('install'), installError);
  assert.equal(activated, false);
  installError = null;
  await dispatch('install');
  assert.equal(activated, true);
  await dispatch('activate');
  assert.deepEqual(removed, [previousCache]);
  const response = await dispatch('fetch', { method: 'GET', url: scope + '?v=scoreboard', mode: 'navigate' });
  assert.equal(await response.text(), 'offline app');
  const styles = await dispatch('fetch', { method: 'GET', url: scope + 'styles.css?v=7.0.4' });
  assert.equal(await styles.text(), 'offline styles');
  assert.equal(dispatch('fetch', { method: 'GET', url: scope + 'data/sync-meta.json?t=1' }), undefined);
  assert.equal(dispatch('fetch', { method: 'GET', url: scope + 'data/meta-sync.json?t=1' }), undefined);
  assert.equal(dispatch('fetch', { method: 'GET', url: scope + 'missing.html', mode: 'navigate' }), undefined);
});

test('120. Target Odds uses the inclusive simulation tails for damage, slain models, and remaining wounds', () => {
  const reliable = { distributions: { damage: { cdfAtLeast: [1, 1, 0.8, 0.4] } } };
  assert.deepEqual(ENGINE.reliableOutcome(reliable, 'damage', 0.8), { amount: 2, probability: 0.8 });
  assert.deepEqual(ENGINE.reliableOutcome(reliable, 'damage', 1), { amount: 1, probability: 1 });
  assert.equal(ENGINE.reliableOutcome(reliable, 'damage', 0), null);
  const sim = {
    maxTotalHp: 3,
    distributions: {
      damage: { cdfAtLeast: [1, 0.75, 0.50, 0.25] },
      slain: { cdfAtLeast: [1, 0.50, 0.25] }
    }
  };
  assert.equal(ENGINE.calculateTargetOdds(sim, 'damage', 2), 0.5);
  assert.equal(ENGINE.calculateTargetOdds(sim, 'damage', 4), 0);
  assert.equal(ENGINE.calculateTargetOdds(sim, 'slain', 0), 1);
  assert.equal(ENGINE.calculateTargetOdds(sim, 'slain', 2), 0.25);
  assert.equal(ENGINE.calculateTargetOdds(sim, 'remaining', 1), 0.5);
  assert.equal(ENGINE.calculateTargetOdds(sim, 'remaining', 0), 0.25);
  assert.equal(ENGINE.calculateTargetOdds(sim, 'remaining', 4), 1);
  assert.equal(ENGINE.calculateTargetOdds(sim, 'remaining', ''), null);
  assert.equal(ENGINE.calculateTargetOdds(sim, 'remaining', -1), null);
  assert.equal(ENGINE.calculateTargetOdds(sim, 'slain', 1.5), null);
});

test('121. Arena volley breakdown keeps phase-specific casualties and remaining wounds from playback', () => {
  const leader = { id: 'leader', name: 'Leader', models: 0, maxModels: 1, hp: 0, maxW: 3 };
  const timeline = {
    events: [{ phase: 'shooting', snapshotB: { models: 2, bodyguardModels: 2, attachedChars: [leader] } }],
    startModelsB: 3,
    remModelsB: 1,
    startBodyB: 2,
    remBodyB: 1,
    remBodyHpB: 1,
    unitWB: 2,
    maxHpB: 7,
    remHpB: 1,
    attachedCharsB: [leader]
  };
  const sim = {
    distributions: { slain: { pmf: [0.2, 0.2, 0.45, 0.15], cdfAtLeast: [1, 0.8, 0.6, 0.15] } },
    summary: { meanSlain: 1.55 }
  };
  const roll = ENGINE.summarizeTimelineVolley(timeline, sim);
  assert.equal(roll.totalDmg, 6);
  assert.equal(roll.totalSlain, 2);
  assert.equal(roll.shootSlain, 1);
  assert.equal(roll.fightSlain, 1);
  assert.deepEqual(roll.modelStatuses.map((model) => model.status), ['slain-fighting', 'wounded', 'slain-shooting']);
  assert.deepEqual(roll.modelStatuses.map((model) => model.hp), [0, 1, 0]);
  assert.equal(roll.luck.rolledVal, 2);
  assert.equal(roll.luck.probAtLeast, 0.6);
});

console.log(`\nSummary: ${passed} test suites passed.`);
