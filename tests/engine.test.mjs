import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');

const require = createRequire(import.meta.url);
const RULES = require('../data/rules-11th.js');
const DATA = require('../data/datasheets-11th.js');
const ENH = require('../data/enhancements-11th.js');
const MODELS = require('../data/unit-models.js');
const ENGINE = require('../engine/dice-engine.js');

let passed = 0;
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

console.log(`\nSummary: ${passed} test suites passed.`);
