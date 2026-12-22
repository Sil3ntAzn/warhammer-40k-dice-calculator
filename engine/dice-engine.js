/**
 * Warhammer 40,000 — 11th Edition Official Combat Math & Dice Simulation Engine
 *
 * Implements 11th Edition Core Rules (June 2026) + Dec 2026 Balance Dataslate:
 *  - Benefit of Cover (Sec 13.08): worsens attacker BS characteristic by 1 (NOT +1 Save)
 *  - Stealth & Ignores Cover (Sec 24.18): Stealth grants Cover and blocks [IGNORES COVER]
 *  - Optional [LETHAL HITS] (Auto-Optimal / Always / Decline) + Conditional Keywords
 *  - [DEVASTATING WOUNDS]: Mortal Wounds equal to D, strictly capped at 1 model max (FNP applies)
 *  - [BLAST X] & [CLEAVE X]: +X attacks per full 5 target models (Cleave dynamically recalculates
 *    from surviving models after Shooting in Shooting → Fighting mode!)
 *  - [HEAVY] (+1 Hit if moved <= 3"), [INDIRECT FIRE] (Cover, no Hit rerolls, 1-5 fail or 1-3 if Spotted+Stationary)
 *  - [HAZARDOUS] (fails on 1-2 in 11th Edition)
 *  - Official Damage Modifier Order: Half Damage (round up) → -1 Damage (min 1) → +Melta X
 *  - Shooting Only | Fighting Only | Shooting → Fighting (with model/HP carry-over & optional 2D6 Charge)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.W40K_ENGINE = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  // =========================================================================
  // 1. DICE EXPRESSION PARSER & ROLLER (e.g. "3", "D6", "D3+3", "2D6+2")
  // =========================================================================
  function parseDiceExpr(expr) {
    if (typeof expr === 'number') {
      return { count: 0, sides: 0, flat: expr, raw: String(expr), isRandom: false };
    }
    const clean = String(expr || '0').trim().toUpperCase().replace(/\s+/g, '');
    if (/^-?\d+$/.test(clean)) {
      const n = parseInt(clean, 10);
      return { count: 0, sides: 0, flat: n, raw: String(n), isRandom: false };
    }
    const m = clean.match(/^(\d*)D(\d+)([+-]\d+)?$/);
    if (!m) {
      const fallback = parseFloat(clean);
      const val = Number.isFinite(fallback) ? Math.round(fallback) : 1;
      return { count: 0, sides: 0, flat: val, raw: String(val), isRandom: false };
    }
    const count = m[1] ? parseInt(m[1], 10) : 1;
    const sides = parseInt(m[2], 10);
    const flat = m[3] ? parseInt(m[3], 10) : 0;
    return { count, sides, flat, raw: clean, isRandom: count > 0 && sides > 1 };
  }

  function avgDiceExpr(expr) {
    const p = typeof expr === 'object' ? expr : parseDiceExpr(expr);
    if (!p.isRandom) return p.flat;
    return p.count * ((p.sides + 1) / 2) + p.flat;
  }

  function minDiceExpr(expr) {
    const p = typeof expr === 'object' ? expr : parseDiceExpr(expr);
    if (!p.isRandom) return p.flat;
    return p.count + p.flat;
  }

  function maxDiceExpr(expr) {
    const p = typeof expr === 'object' ? expr : parseDiceExpr(expr);
    if (!p.isRandom) return p.flat;
    return p.count * p.sides + p.flat;
  }

  function rollD(sides, rng) {
    return Math.floor((rng ? rng() : Math.random()) * sides) + 1;
  }

  function rollDiceExpr(expr, rng) {
    const p = typeof expr === 'object' ? expr : parseDiceExpr(expr);
    let total = p.flat;
    for (let i = 0; i < p.count; i++) {
      total += rollD(p.sides, rng);
    }
    return Math.max(0, total);
  }

  function formatDiceExprWithFlatAdd(expr, extraFlat) {
    if (!extraFlat) return String(expr);
    const p = parseDiceExpr(expr);
    if (!p.isRandom) return String(p.flat + extraFlat);
    const newFlat = p.flat + extraFlat;
    const prefix = p.count > 1 ? `${p.count}D${p.sides}` : `D${p.sides}`;
    if (newFlat === 0) return prefix;
    return newFlat > 0 ? `${prefix}+${newFlat}` : `${prefix}${newFlat}`;
  }

  // Fast seedable PRNG (Mulberry32) for deterministic testing & blazing speed
  function createRng(seed) {
    if (seed === undefined || seed === null) return Math.random;
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // =========================================================================
  // 2. KEYWORD & CONDITIONAL ABILITY EVALUATION
  // =========================================================================
  function normalizeKeywords(arr) {
    return (arr || []).map((k) => String(k).trim().toUpperCase());
  }

  function checkKeywordCondition(condition, targetKeywords) {
    if (!condition) return true;
    const kw = normalizeKeywords(targetKeywords);
    const cond = String(condition).trim().toUpperCase();
    if (cond === 'NON-MONSTER/VEHICLE' || cond === 'NON-MONSTER/NON-VEHICLE') {
      return !kw.includes('MONSTER') && !kw.includes('VEHICLE');
    }
    if (cond.startsWith('NON-')) {
      const forbidden = cond.slice(4).split('/').map((s) => s.trim());
      return !forbidden.some((f) => kw.includes(f));
    }
    const allowed = cond.split('/').map((s) => s.trim());
    return allowed.some((a) => kw.includes(a));
  }

  function checkTargetKeywordsAny(requiredArr, targetKeywords) {
    if (!requiredArr || !requiredArr.length) return true;
    const kw = normalizeKeywords(targetKeywords);
    return requiredArr.some((r) => kw.includes(String(r).trim().toUpperCase()));
  }

  // Official Warhammer 40K Wound Roll table (Strength vs Toughness)
  function woundTargetNeeded(S, T) {
    if (S >= 2 * T) return 2;
    if (S > T) return 3;
    if (S === T) return 4;
    if (S * 2 <= T) return 6;
    return 5;
  }

  // =========================================================================
  // 3. EFFECTIVE DEFENDER PROFILE (LIVE BASE → EFFECTIVE DIFFS)
  // =========================================================================
  function computeEffectiveDefender(defender, phase, defOpts) {
    const o = defOpts || {};
    const baseT = Math.max(1, Number(defender.stats.T) || 4);
    let enhTMod = 0;
    let enhWMod = 0;
    let enhSetSv = null;
    let enhInv = null;
    let enhFnp = null;
    let enhStealth = false;
    let enhAoC = false;
    let enhDmgMod = null;
    let enhSaveReroll = 'none';

    const defEnhancements = (o.enhancements || []).filter((en) =>
      en && (en.role === 'defender' || en.role === 'both') && (en.phase === 'both' || en.phase === phase)
    );
    for (const en of defEnhancements) {
      const e = en.effect || {};
      if (e.toughnessMod) enhTMod += Number(e.toughnessMod);
      if (e.woundsMod) enhWMod += Number(e.woundsMod);
      if (e.setSv) enhSetSv = enhSetSv ? Math.min(enhSetSv, Number(e.setSv)) : Number(e.setSv);
      if (e.grantInv) enhInv = enhInv ? Math.min(enhInv, Number(e.grantInv)) : Number(e.grantInv);
      if (e.grantFnp) enhFnp = enhFnp ? Math.min(enhFnp, Number(e.grantFnp)) : Number(e.grantFnp);
      if (e.grantStealth) enhStealth = true;
      if (e.armorOfContempt) enhAoC = true;
      if (e.defDamageMod === 'half') enhDmgMod = 'half';
      else if (e.defDamageMod === 'minus1' && enhDmgMod !== 'half') enhDmgMod = 'minus1';
      if (e.saveReroll) enhSaveReroll = bestReroll(enhSaveReroll, e.saveReroll);
    }

    const effT = Math.max(1, baseT + (Number(o.toughnessMod) || 0) + enhTMod);

    const baseSv = Math.max(2, Math.min(7, Number(defender.stats.Sv) || 4));
    const effSv = enhSetSv ? Math.min(baseSv, enhSetSv) : baseSv;
    const baseInv = defender.stats.Inv ? Number(defender.stats.Inv) : null;
    const invRangedOnly = Boolean(defender.stats.invRangedOnly);

    let effInv = baseInv;
    const invNotes = [];
    if (baseInv && invRangedOnly && phase === 'fighting') {
      effInv = null;
      invNotes.push(`Base ${baseInv}+ Inv is Ranged-only (Ion Shield)`);
    }
    if (enhInv) {
      effInv = effInv ? Math.min(effInv, enhInv) : enhInv;
      invNotes.push(`Enhancement: ${enhInv}+ Inv`);
    }

    // Active defender unit abilities
    const activeAbilities = (defender.abilities || []).filter((ab) => {
      if (ab.role !== 'defender' && ab.role !== 'both') return false;
      if (ab.phase !== 'both' && ab.phase !== phase) return false;
      const toggled = o.activeAbilities && ab.id in o.activeAbilities
        ? o.activeAbilities[ab.id]
        : ab.defaultActive;
      return Boolean(toggled);
    });

    let dutyEternalActive = false;
    for (const ab of activeAbilities) {
      const e = ab.effect || {};
      if (e.grantInv) {
        effInv = effInv ? Math.min(effInv, e.grantInv) : e.grantInv;
        invNotes.push(`${ab.name}: ${e.grantInv}+ Inv`);
      }
      if (e.invRangedOnly && phase === 'shooting') {
        effInv = effInv ? Math.min(effInv, e.invRangedOnly) : e.invRangedOnly;
      }
      if (e.woundModIfSGtT) {
        dutyEternalActive = true;
      }
    }

    if (o.invOverride) {
      const ov = Number(o.invOverride);
      if (ov >= 2 && ov <= 6) {
        effInv = effInv ? Math.min(effInv, ov) : ov;
        invNotes.push(`Override ${ov}+ Inv`);
      }
    }

    const baseFnp = o.fnp ? Number(o.fnp) : (defender.stats.Fnp ? Number(defender.stats.Fnp) : null);
    const fnp = enhFnp ? (baseFnp ? Math.min(baseFnp, enhFnp) : enhFnp) : baseFnp;
    const stealth = Boolean(o.stealth) || enhStealth;
    const inCover = Boolean(o.inCover);
    const armorOfContempt = Boolean(o.armorOfContempt) || enhAoC;
    const damageMod = (o.damageMod && o.damageMod !== 'none') ? o.damageMod : (enhDmgMod || 'none');
    const saveReroll = bestReroll(o.saveReroll || 'none', enhSaveReroll);
    const models = Math.max(1, Number(o.models !== undefined ? o.models : defender.models) || 1);
    const baseW = Math.max(1, Number(defender.stats.W) || 1);
    const W = Math.max(1, baseW + enhWMod);
    const woundedFirstModelHp = o.woundedFirstModelHp && o.woundedFirstModelHp < W
      ? Math.max(1, Number(o.woundedFirstModelHp))
      : W;

    return {
      baseT,
      effT,
      baseSv,
      effSv,
      baseInv,
      effInv,
      invRangedOnly,
      invNotes,
      baseW,
      W,
      models,
      woundedFirstModelHp,
      fnp,
      stealth,
      inCover,
      armorOfContempt,
      damageMod,
      saveReroll,
      dutyEternalActive,
      keywords: normalizeKeywords(defender.keywords),
      activeAbilities,
      defEnhancements
    };
  }

  // =========================================================================
  // 4. EFFECTIVE WEAPON PROFILE & EXACT D6 DIE-FACE OUTCOME TABLES
  // =========================================================================
  function mergeAbilityList(baseList, extraList) {
    const merged = (baseList || []).map((a) => ({ ...a }));
    for (const ex of (extraList || [])) {
      const existing = merged.find((a) => a.id === ex.id && (a.keyword || '') === (ex.keyword || ''));
      if (!existing) {
        merged.push({ ...ex, granted: true });
      } else if (ex.value && !existing.value) {
        existing.value = ex.value;
      }
    }
    return merged;
  }

  function rerollRank(mode) {
    if (mode === 'fish') return 3;
    if (mode === 'failed') return 2;
    if (mode === 'ones') return 1;
    return 0;
  }

  function bestReroll(a, b) {
    return rerollRank(a) >= rerollRank(b) ? a : b;
  }

  function computeEffectiveWeapon(weapon, attacker, defender, phase, targetModelCount, opts) {
    const atkOpts = (opts && opts.attacker) || {};
    const defOpts = (opts && opts.defender) || {};
    const effDef = computeEffectiveDefender(defender, phase, defOpts);

    // Collect active attacker datasheet abilities applicable to this phase
    const activeAtkAbilities = (attacker.abilities || []).filter((ab) => {
      if (ab.role !== 'attacker' && ab.role !== 'both') return false;
      if (ab.phase !== 'both' && ab.phase !== phase) return false;
      if (ab.requiresCharge && !atkOpts.charged) return false;
      const toggled = atkOpts.activeAbilities && ab.id in atkOpts.activeAbilities
        ? atkOpts.activeAbilities[ab.id]
        : ab.defaultActive;
      if (!toggled) return false;
      if (ab.effect && ab.effect.targetKeyword) {
        if (!checkTargetKeywordsAny(ab.effect.targetKeyword, effDef.keywords)) return false;
      }
      return true;
    });

    // Merge granted weapon abilities from unit abilities
    const grantedAbilities = [];
    let abilityHitMod = 0;
    let abilityWoundMod = 0;
    let abilityStrengthMod = 0;
    let abilityApMod = 0;
    let abilityAttacksMod = 0;
    let abilityDamageMod = 0;
    let abilityBsImprove = 0;
    let abilityCritHitOn = 6;
    let abilityCritWoundOn = 6;
    let abilityHitReroll = 'none';
    let abilityWoundReroll = 'none';
    let damageReroll = false;

    for (const ab of activeAtkAbilities) {
      const e = ab.effect || {};
      if (e.grantAbility) grantedAbilities.push(e.grantAbility);
      if (e.grantShootingAbility && phase === 'shooting') grantedAbilities.push(e.grantShootingAbility);
      if (e.hitMod) abilityHitMod += e.hitMod;
      if (e.woundMod) abilityWoundMod += e.woundMod;
      if (e.strengthMod) abilityStrengthMod += e.strengthMod;
      if (e.apMod) abilityApMod += e.apMod;
      if (e.attacksMod) abilityAttacksMod += e.attacksMod;
      if (e.damageMod) abilityDamageMod += e.damageMod;
      if (e.bsImprove && phase === 'shooting') abilityBsImprove += e.bsImprove;
      if (e.hitReroll) abilityHitReroll = bestReroll(abilityHitReroll, e.hitReroll);
      if (e.woundReroll) abilityWoundReroll = bestReroll(abilityWoundReroll, e.woundReroll);
      if (e.damageReroll) damageReroll = true;
    }

    // Apply equipped Attacker Enhancements for this phase
    const atkEnhancements = (atkOpts.enhancements || []).filter((en) =>
      en && (en.role === 'attacker' || en.role === 'both') && (en.phase === 'both' || en.phase === phase)
    );
    for (const en of atkEnhancements) {
      const e = en.effect || {};
      if (e.grantAbility) grantedAbilities.push({ ...e.grantAbility, fromEnhancement: en.name });
      if (e.hitMod) abilityHitMod += Number(e.hitMod);
      if (e.woundMod) abilityWoundMod += Number(e.woundMod);
      if (e.strengthMod) abilityStrengthMod += Number(e.strengthMod);
      if (e.apMod) abilityApMod += Number(e.apMod);
      if (e.attacksMod) abilityAttacksMod += Number(e.attacksMod);
      if (e.damageMod) abilityDamageMod += Number(e.damageMod);
      if (e.bsImprove && phase === 'shooting') abilityBsImprove += Number(e.bsImprove);
      if (e.critHitOn) abilityCritHitOn = Math.min(abilityCritHitOn, Number(e.critHitOn));
      if (e.critWoundOn) abilityCritWoundOn = Math.min(abilityCritWoundOn, Number(e.critWoundOn));
      if (e.hitReroll) abilityHitReroll = bestReroll(abilityHitReroll, e.hitReroll);
      if (e.woundReroll) abilityWoundReroll = bestReroll(abilityWoundReroll, e.woundReroll);
    }

    const allAbilities = mergeAbilityList(weapon.abilities, grantedAbilities);

    // Evaluate each weapon ability against target keywords & tactical state
    const abilityStatus = allAbilities.map((ab) => {
      const condOk = checkKeywordCondition(ab.condition, effDef.keywords);
      let active = condOk;
      let reason = condOk ? 'Active' : `Requires ${ab.condition}`;

      if (ab.id === 'ANTI') {
        active = checkKeywordCondition(ab.keyword, effDef.keywords);
        reason = active ? `Active vs ${ab.keyword}` : `Target lacks ${ab.keyword}`;
      } else if (ab.id === 'RAPID FIRE') {
        active = phase === 'shooting' && Boolean(atkOpts.withinHalfRange);
        reason = active ? 'Active (within half range)' : 'Requires half range';
      } else if (ab.id === 'MELTA') {
        active = phase === 'shooting' && Boolean(atkOpts.withinHalfRange);
        reason = active ? `Active (+${ab.value || 1} Dmg at half range)` : 'Requires half range';
      } else if (ab.id === 'BLAST') {
        const bonus = Math.floor(targetModelCount / 5) * (Number(ab.value) || 1);
        active = phase === 'shooting' && bonus > 0;
        reason = bonus > 0 ? `+${bonus} A (${targetModelCount} target models)` : 'Need 5+ target models';
      } else if (ab.id === 'CLEAVE') {
        const bonus = Math.floor(targetModelCount / 5) * (Number(ab.value) || 1);
        active = phase === 'fighting' && bonus > 0;
        reason = bonus > 0 ? `+${bonus} A (${targetModelCount} target models)` : 'Need 5+ target models';
      } else if (ab.id === 'HEAVY') {
        active = phase === 'shooting' && Boolean(atkOpts.movedLe3) && !Boolean(atkOpts.engaged);
        reason = Boolean(atkOpts.engaged)
          ? 'Disabled while Engaged (11th Ed Sec. 24.16)'
          : (active ? '+1 Hit (moved ≤ 3")' : 'Requires moving ≤ 3"');
      } else if (ab.id === 'LANCE') {
        active = phase === 'fighting' && Boolean(atkOpts.charged);
        reason = active ? '+1 Wound (Charged)' : 'Requires Charge move';
      } else if (ab.id === 'IGNORES COVER') {
        if (effDef.stealth) {
          active = false;
          reason = 'Blocked by Target [STEALTH] (11th Ed Sec. 24.18)';
        } else if (effDef.inCover || (atkOpts.indirectFire && allAbilities.some((x) => x.id === 'INDIRECT FIRE'))) {
          active = true;
          reason = 'Negates Benefit of Cover';
        } else {
          active = false;
          reason = 'Target has no Cover';
        }
      } else if (ab.id === 'INDIRECT FIRE') {
        active = phase === 'shooting' && Boolean(atkOpts.indirectFire);
        reason = active
          ? (atkOpts.indirectSpotted ? 'Indirect (Spotted+Stationary: 1–3 fail)' : 'Indirect (Unspotted: 1–5 fail)')
          : 'Direct LOS';
      }

      return { ...ab, active, reason };
    });

    const hasActive = (id) => abilityStatus.find((a) => a.id === id && a.active);
    const hasAny = (id) => abilityStatus.find((a) => a.id === id);

    const isTorrent = Boolean(hasAny('TORRENT'));
    const isExtraAttacks = Boolean(hasAny('EXTRA ATTACKS'));
    const isTwinLinked = Boolean(hasActive('TWIN-LINKED'));
    const isHazardous = Boolean(hasAny('HAZARDOUS'));
    const isIndirect = Boolean(hasActive('INDIRECT FIRE'));
    const hasIgnoresCoverEffective = Boolean(hasActive('IGNORES COVER'));

    // --- 1. EFFECTIVE ATTACKS PER WEAPON ---
    const baseA = parseDiceExpr(weapon.A);
    let bonusFlatA = 0;
    let bonusDiceExprs = [];
    const aReasons = [];

    if (!isExtraAttacks && abilityAttacksMod !== 0) {
      bonusFlatA += abilityAttacksMod;
      aReasons.push(`${abilityAttacksMod > 0 ? '+' : ''}${abilityAttacksMod} Ability`);
    }
    const rf = hasActive('RAPID FIRE');
    if (rf) {
      const rfParsed = parseDiceExpr(rf.value || 1);
      if (rfParsed.isRandom) {
        bonusDiceExprs.push(rfParsed);
      } else {
        bonusFlatA += rfParsed.flat;
      }
      aReasons.push(`+${rf.value || 1} Rapid Fire`);
    }
    const blast = hasActive('BLAST');
    if (blast) {
      const bVal = Math.floor(targetModelCount / 5) * (Number(blast.value) || 1);
      bonusFlatA += bVal;
      aReasons.push(`+${bVal} Blast`);
    }
    const cleave = hasActive('CLEAVE');
    if (cleave) {
      const cVal = Math.floor(targetModelCount / 5) * (Number(cleave.value) || 1);
      bonusFlatA += cVal;
      aReasons.push(`+${cVal} Cleave`);
    }

    const avgAttacksPerWeapon = Math.max(0,
      avgDiceExpr(baseA) + bonusFlatA + bonusDiceExprs.reduce((s, d) => s + avgDiceExpr(d), 0)
    );
    const weaponCount = Math.max(0, Number(weapon.count) || 0);
    const effectiveADisplay = bonusDiceExprs.length > 0
      ? `${formatDiceExprWithFlatAdd(weapon.A, bonusFlatA)}+${bonusDiceExprs.map((d) => d.raw).join('+')}`
      : formatDiceExprWithFlatAdd(weapon.A, bonusFlatA);

    // --- 2. EFFECTIVE SKILL (BS/WS), BENEFIT OF COVER (11th Ed: BS -1), & HIT ROLL ---
    const baseSkill = isTorrent ? null : Math.max(2, Math.min(6, Number(weapon.skill) || 4));
    let effSkill = baseSkill;
    const skillReasons = [];

    // Benefit of Cover in 11th Edition (Sec 13.08): Worsens BS by 1 for ranged attacks
    const targetHasCover = phase === 'shooting' && (effDef.inCover || effDef.stealth || isIndirect);
    const coverApplies = !isTorrent && targetHasCover && !hasIgnoresCoverEffective;

    if (!isTorrent && abilityBsImprove) {
      effSkill = Math.max(2, effSkill - abilityBsImprove);
      skillReasons.push(`-${abilityBsImprove} BS (Guided/Ability)`);
    }
    if (coverApplies) {
      // Official 11th Ed Sec. 03.05: BS/WS cannot be worsened past 6+ (or improved past 2+)
      effSkill = Math.min(6, effSkill + 1);
      if (effDef.stealth && hasAny('IGNORES COVER')) {
        skillReasons.push('BS+1 Cover (Stealth blocks Ignores Cover!)');
      } else if (effDef.stealth) {
        skillReasons.push('BS+1 Cover (Stealth)');
      } else if (isIndirect) {
        skillReasons.push('BS+1 Cover (Indirect Fire)');
      } else {
        skillReasons.push('BS+1 Benefit of Cover');
      }
    }

    // Hit roll modifiers (clamped to [-1, +1] per Core Rules)
    let rawHitMod = (Number(atkOpts.hitMod) || 0) + abilityHitMod;
    if (hasActive('HEAVY')) rawHitMod += 1;
    // Official 11th Ed Close-Quarters Shooting (10.06): Engaged Monsters/Vehicles suffer -1 Hit on non-[CLOSE-QUARTERS] ranged guns
    const isCloseQuarters = Boolean(hasAny('CLOSE-QUARTERS') || hasAny('PISTOL'));
    if (phase === 'shooting' && Boolean(atkOpts.engaged) && !isCloseQuarters && !isTorrent) {
      rawHitMod -= 1;
      skillReasons.push('-1 Hit (Engaged Shooting)');
    }
    const netHitMod = Math.max(-1, Math.min(1, rawHitMod));

    // Critical Hit threshold
    let critHitThreshold = Math.min(
      Math.max(2, Math.min(6, Number(atkOpts.critHitOn) || 6)),
      abilityCritHitOn
    );
    if (hasActive('CONVERSION')) critHitThreshold = Math.min(critHitThreshold, 4);

    // Hit Re-rolls (forbidden under Indirect Fire Sec 10.07!)
    let hitReroll = bestReroll(atkOpts.hitReroll || 'none', abilityHitReroll);
    if (isIndirect) hitReroll = 'none';

    // Sustained Hits & Lethal Hits
    const sustainedAb = hasActive('SUSTAINED HITS');
    const sustainedExpr = sustainedAb ? parseDiceExpr(sustainedAb.value || 1) : null;
    const lethalAb = hasActive('LETHAL HITS');
    const hasLethalAbility = Boolean(lethalAb);

    // Indirect Fire unmodified fail floor (11th Ed Sec 10.07)
    const indirectMinUnmod = isIndirect ? (atkOpts.indirectSpotted ? 4 : 6) : 2;

    // --- 3. EFFECTIVE STRENGTH, AP, & WOUND ROLL ---
    const baseS = Math.max(1, Number(weapon.S) || 4);
    const effS = Math.max(1, baseS + abilityStrengthMod + (Number(atkOpts.strengthMod) || 0));

    const baseAP = Number(weapon.AP) || 0; // negative e.g. -2
    let effAP = Math.min(0, baseAP + abilityApMod + (Number(atkOpts.apMod) || 0));
    const apReasons = [];
    if (abilityApMod) apReasons.push(`${abilityApMod} Ability`);
    if (effDef.armorOfContempt && effAP < 0) {
      effAP = Math.min(0, effAP + 1); // Worsen AP by 1 (e.g. -2 -> -1)
      apReasons.push('+1 Armour of Contempt');
    }

    const baseWoundNeeded = woundTargetNeeded(effS, effDef.effT);
    let rawWoundMod = (Number(atkOpts.woundMod) || 0) + abilityWoundMod;
    if (hasActive('LANCE')) rawWoundMod += 1;
    if (effDef.dutyEternalActive && effS > effDef.effT) rawWoundMod -= 1;
    const netWoundMod = Math.max(-1, Math.min(1, rawWoundMod));

    // Critical Wound threshold (Anti-Keyword Y+ & Enhancements)
    let critWoundThreshold = Math.min(
      Math.max(2, Math.min(6, Number(atkOpts.critWoundOn) || 6)),
      abilityCritWoundOn
    );
    let antiTriggered = null;
    for (const ab of abilityStatus) {
      if (ab.id === 'ANTI' && ab.active && ab.value) {
        const y = Number(ab.value);
        if (y < critWoundThreshold) {
          critWoundThreshold = y;
          antiTriggered = `Anti-${ab.keyword} ${y}+`;
        }
      }
    }

    const hasDevastating = Boolean(hasActive('DEVASTATING WOUNDS'));
    let woundReroll = bestReroll(atkOpts.woundReroll || 'none', abilityWoundReroll);
    if (isTwinLinked) woundReroll = bestReroll(woundReroll, 'failed');

    // --- 4. SAVING THROW (NO COVER BONUS TO SAVE IN 11th ED!) ---
    const armorSaveNeeded = effDef.effSv - effAP; // e.g. 2 - (-2) = 4+
    const bestSaveNeeded = effDef.effInv ? Math.min(armorSaveNeeded, effDef.effInv) : armorSaveNeeded;
    const usingInvuln = Boolean(effDef.effInv && effDef.effInv < armorSaveNeeded);

    // --- 5. DAMAGE & MELTA (Official Modifier Order: +Enhancement D -> Half -> -1 -> +Melta) ---
    const baseD = parseDiceExpr(weapon.D);
    const meltaAb = hasActive('MELTA');
    const meltaBonus = meltaAb ? (Number(meltaAb.value) || 1) : 0;
    const enhDamageBonus = abilityDamageMod;

    function resolveSingleDamageValue(rawRoll) {
      let d = rawRoll + enhDamageBonus;
      if (effDef.damageMod === 'half') d = Math.ceil(d / 2);
      else if (effDef.damageMod === 'minus1') d = Math.max(1, d - 1);
      d += meltaBonus;
      return Math.max(1, d);
    }

    // Exact expected single-hit damage (accounting for damage reroll if Eradicator Total Obliteration)
    function expectedSingleDamageBeforeFnp() {
      if (!baseD.isRandom) {
        return resolveSingleDamageValue(baseD.flat);
      }
      // Compute exact distribution of baseD (supports 1D3, 1D6, 2D6, etc.)
      let dist = [{ val: baseD.flat, prob: 1 }];
      for (let i = 0; i < baseD.count; i++) {
        const next = [];
        const map = new Map();
        for (const item of dist) {
          for (let f = 1; f <= baseD.sides; f++) {
            const v = item.val + f;
            map.set(v, (map.get(v) || 0) + item.prob / baseD.sides);
          }
        }
        for (const [val, prob] of map.entries()) next.push({ val, prob });
        dist = next;
      }
      const baseMean = dist.reduce((s, x) => s + resolveSingleDamageValue(x.val) * x.prob, 0);
      if (!damageReroll) return baseMean;
      // Optimal reroll: reroll any raw outcome whose resolved dmg < baseMean
      return dist.reduce((s, x) => {
        const rd = resolveSingleDamageValue(x.val);
        return s + (rd < baseMean ? baseMean : rd) * x.prob;
      }, 0);
    }

    const avgDmgBeforeFnp = expectedSingleDamageBeforeFnp();
    const fnpPassProb = effDef.fnp ? (7 - effDef.fnp) / 6 : 0;
    const avgDmgAfterFnp = avgDmgBeforeFnp * (1 - fnpPassProb);

    // --- 6. BUILD EXACT D6 DIE-FACE MAPS (1..6) FOR VISUAL PROBABILITY STRIPS ---
    // Wound faces first (needed to decide Optional Lethal Hits Auto-Optimal!)
    const woundFaces = {};
    for (let f = 1; f <= 6; f++) {
      if (f === 1) {
        woundFaces[f] = { result: 'fail', label: 'Fail' };
      } else if (f >= critWoundThreshold) {
        woundFaces[f] = {
          result: hasDevastating ? 'dev' : 'crit',
          label: hasDevastating ? 'Devastating' : (antiTriggered ? 'Anti-Crit' : 'Crit Wound')
        };
      } else if (f + netWoundMod >= baseWoundNeeded) {
        woundFaces[f] = { result: 'success', label: 'Wound' };
      } else {
        woundFaces[f] = { result: 'fail', label: 'Fail' };
      }
    }

    // Save faces (1..6)
    const saveFaces = {};
    for (let f = 1; f <= 6; f++) {
      if (f === 1 || bestSaveNeeded >= 7) {
        saveFaces[f] = { result: 'fail', label: 'Unsaved' };
      } else if (f >= bestSaveNeeded) {
        saveFaces[f] = { result: 'saved', label: usingInvuln ? 'Inv Saved' : 'Saved' };
      } else {
        saveFaces[f] = { result: 'fail', label: 'Unsaved' };
      }
    }

    // FNP faces (1..6)
    const fnpFaces = {};
    for (let f = 1; f <= 6; f++) {
      if (effDef.fnp && f >= effDef.fnp) {
        fnpFaces[f] = { result: 'saved', label: 'Ignored' };
      } else {
        fnpFaces[f] = { result: 'fail', label: 'Wound Lost' };
      }
    }

    // Compute exact Wound & Save probabilities (including rerolls)
    function computeStageProbs(faces, rerollMode, successTypes, critTypes) {
      let pSucc = 0, pCrit = 0, pRerollTrigger = 0;
      for (let f = 1; f <= 6; f++) {
        const r = faces[f].result;
        const isCrit = critTypes.includes(r);
        const isSucc = successTypes.includes(r);
        const triggersReroll =
          (rerollMode === 'ones' && f === 1) ||
          (rerollMode === 'failed' && !isSucc) ||
          (rerollMode === 'fish' && !isCrit);
        if (triggersReroll) {
          pRerollTrigger += 1 / 6;
        } else {
          if (isSucc) pSucc += 1 / 6;
          if (isCrit) pCrit += 1 / 6;
        }
      }
      // Second roll adds base probabilities scaled by pRerollTrigger
      let baseSucc = 0, baseCrit = 0;
      for (let f = 1; f <= 6; f++) {
        if (successTypes.includes(faces[f].result)) baseSucc += 1 / 6;
        if (critTypes.includes(faces[f].result)) baseCrit += 1 / 6;
      }
      return {
        pSuccess: pSucc + pRerollTrigger * baseSucc,
        pCrit: pCrit + pRerollTrigger * baseCrit,
        pNormal: (pSucc - pCrit) + pRerollTrigger * (baseSucc - baseCrit),
        baseSuccess: baseSucc,
        baseCrit: baseCrit
      };
    }

    const woundProbs = computeStageProbs(woundFaces, woundReroll, ['success', 'crit', 'dev'], ['crit', 'dev']);
    const pDevOnWoundRoll = hasDevastating ? woundProbs.pCrit : 0;
    const pNormalWoundOnWoundRoll = hasDevastating ? woundProbs.pNormal : woundProbs.pSuccess;

    const saveStage = computeStageProbs(saveFaces, effDef.saveReroll, ['saved'], []);
    const pSavePass = saveStage.pSuccess;
    const pSaveFail = 1 - pSavePass;

    // 11th Edition Optional Lethal Hits decision!
    const lethalMode = atkOpts.lethalMode || 'optimal'; // 'optimal' | 'always' | 'off'
    let useLethalHits = false;
    let lethalReason = '';
    if (hasLethalAbility && !isTorrent) {
      if (lethalMode === 'always') {
        useLethalHits = true;
        lethalReason = 'Using Lethal Hits (Forced Always)';
      } else if (lethalMode === 'off') {
        useLethalHits = false;
        lethalReason = 'Declined Lethal Hits (Manual Off)';
      } else {
        // Auto-Optimal: Compare E[unsaved] of auto-wound (pSaveFail) vs rolling to wound (pNormalWound*pSaveFail + pDev*1.0)
        const evAutoWound = pSaveFail;
        const evRollWound = pNormalWoundOnWoundRoll * pSaveFail + pDevOnWoundRoll;
        useLethalHits = evAutoWound >= evRollWound - 1e-9;
        lethalReason = useLethalHits
          ? 'Auto-Optimal: Taking Lethal Auto-Wound'
          : 'Auto-Optimal: Declining Lethal to chase Devastating Wounds!';
      }
    }

    // Hit faces (1..6)
    const hitFaces = {};
    for (let f = 1; f <= 6; f++) {
      if (isTorrent) {
        hitFaces[f] = { result: 'success', label: 'Auto-Hit' };
      } else if (f === 1 || f < indirectMinUnmod) {
        hitFaces[f] = { result: 'fail', label: isIndirect ? `Indirect Fail (1–${indirectMinUnmod - 1})` : 'Fail' };
      } else if (f >= critHitThreshold) {
        hitFaces[f] = {
          result: 'crit',
          label: useLethalHits && sustainedExpr ? 'Lethal+Sust' : useLethalHits ? 'Lethal Crit' : sustainedExpr ? 'Sust Crit' : 'Crit Hit'
        };
      } else if (f + netHitMod >= effSkill) {
        hitFaces[f] = { result: 'success', label: 'Hit' };
      } else {
        hitFaces[f] = { result: 'fail', label: 'Fail' };
      }
    }

    const hitProbs = isTorrent
      ? { pSuccess: 1, pCrit: 0, pNormal: 1, baseSuccess: 1, baseCrit: 0 }
      : computeStageProbs(hitFaces, hitReroll, ['success', 'crit'], ['crit']);

    // Expected funnel numbers across all `weaponCount` copies of this weapon
    const expTotalAttacks = avgAttacksPerWeapon * weaponCount;
    const expCritHits = expTotalAttacks * hitProbs.pCrit;
    const expSustainedBonusHits = sustainedExpr ? expCritHits * avgDiceExpr(sustainedExpr) : 0;
    const expAutoWounds = useLethalHits ? expCritHits : 0;
    const expHitsNeedingWoundRoll = expTotalAttacks * (useLethalHits ? hitProbs.pNormal : hitProbs.pSuccess) + expSustainedBonusHits;
    const expTotalHits = expHitsNeedingWoundRoll + expAutoWounds;

    const expRolledNormalWounds = expHitsNeedingWoundRoll * pNormalWoundOnWoundRoll;
    const expDevWounds = expHitsNeedingWoundRoll * pDevOnWoundRoll;
    const expNormalWoundsTotal = expRolledNormalWounds + expAutoWounds;

    const expUnsavedNormal = expNormalWoundsTotal * pSaveFail;
    const expTotalUnsaved = expUnsavedNormal + expDevWounds;
    const expRawDamage = expTotalUnsaved * avgDmgAfterFnp;

    // 11th Ed Hazardous: fails on unmodified 1–2 (2/6 = 33.33% per Hazardous weapon used)
    const expHazardFails = isHazardous ? weaponCount * (2 / 6) : 0;

    return {
      weapon,
      phase,
      weaponCount,
      effDef,
      abilityStatus,
      activeAtkAbilities,
      // Effective characteristics
      baseA: weapon.A,
      effectiveA: effectiveADisplay,
      aReasons,
      bonusFlatA,
      bonusDiceExprs,
      baseSkill,
      effSkill,
      skillReasons,
      coverApplies,
      netHitMod,
      critHitThreshold,
      hitReroll,
      isTorrent,
      isIndirect,
      indirectMinUnmod,
      isHazardous,
      isExtraAttacks,
      sustainedExpr,
      hasLethalAbility,
      useLethalHits,
      lethalReason,
      baseS,
      effS,
      baseAP,
      effAP,
      apReasons,
      baseWoundNeeded,
      netWoundMod,
      critWoundThreshold,
      antiTriggered,
      woundReroll,
      hasDevastating,
      armorSaveNeeded,
      bestSaveNeeded,
      usingInvuln,
      baseD: weapon.D,
      effectiveD: formatDiceExprWithFlatAdd(weapon.D, enhDamageBonus + meltaBonus),
      enhDamageBonus,
      meltaBonus,
      damageReroll,
      resolveSingleDamageValue,
      avgDmgBeforeFnp,
      avgDmgAfterFnp,
      // Die face maps (1..6) for visual probability strips
      hitFaces,
      woundFaces,
      saveFaces,
      fnpFaces,
      // Exact stage probabilities
      hitProbs,
      woundProbs,
      pDevOnWoundRoll,
      pNormalWoundOnWoundRoll,
      pSavePass,
      pSaveFail,
      fnpPassProb,
      // Analytical expected pipeline totals
      analytical: {
        attacks: expTotalAttacks,
        hits: expTotalHits,
        critHits: expCritHits,
        sustainedHits: expSustainedBonusHits,
        autoWounds: expAutoWounds,
        normalWounds: expNormalWoundsTotal,
        devWounds: expDevWounds,
        totalWounds: expNormalWoundsTotal + expDevWounds,
        unsavedNormal: expUnsavedNormal,
        unsavedTotal: expTotalUnsaved,
        rawDamage: expRawDamage,
        hazardFails: expHazardFails
      }
    };
  }

  // =========================================================================
  // 5. SINGLE-TRIAL & LIVE PHYSICAL DICE RESOLVER (WITH MODEL WOUND TRACKING)
  // =========================================================================
  function shouldRerollDie(face, faceMap, rerollMode, successTypes, critTypes) {
    const r = faceMap[face].result;
    if (rerollMode === 'ones') return face === 1;
    if (rerollMode === 'failed') return !successTypes.includes(r);
    if (rerollMode === 'fish') return !critTypes.includes(r);
    return false;
  }

  function applyDamageToSquad(dmgPool, state, effDef, rng, recordDice) {
    // Applies an array of damage instances (each { amount, isDevastating })
    // enforcing 11th Ed no-spillover AND Devastating Wounds 1-model cap + Feel No Pain
    const fnpLog = [];
    let totalDamageApplied = 0;
    let modelsSlainNow = 0;

    for (let i = 0; i < dmgPool.length; i++) {
      if (state.survivingModels <= 0) break;
      const hit = dmgPool[i];
      let finalDmg = hit.amount;

      if (effDef.fnp) {
        let kept = 0;
        for (let w = 0; w < hit.amount; w++) {
          const fRoll = rollD(6, rng);
          const ignored = fRoll >= effDef.fnp;
          if (!ignored) kept++;
          if (recordDice) fnpLog.push({ face: fRoll, ignored, isDev: hit.isDevastating });
        }
        finalDmg = kept;
      }

      if (finalDmg <= 0) continue;

      const applied = Math.min(finalDmg, state.woundedModelHp);
      totalDamageApplied += applied;
      state.woundedModelHp -= finalDmg;

      if (state.woundedModelHp <= 0) {
        state.survivingModels -= 1;
        modelsSlainNow += 1;
        state.woundedModelHp = state.survivingModels > 0 ? effDef.W : 0;
      }
    }

    return { totalDamageApplied, modelsSlainNow, fnpLog };
  }

  function resolveWeaponInstance(eff, state, rng, recordDice) {
    const w = eff.weapon;
    const effDef = eff.effDef;
    const baseA = parseDiceExpr(w.A);
    const baseD = parseDiceExpr(w.D);

    let attacks = 0;
    const attackRolls = [];
    for (let c = 0; c < eff.weaponCount; c++) {
      let a = rollDiceExpr(baseA, rng) + eff.bonusFlatA;
      for (const bd of eff.bonusDiceExprs) a += rollDiceExpr(bd, rng);
      a = Math.max(0, a);
      attacks += a;
      if (recordDice) attackRolls.push(a);
    }

    const hitDice = [];
    let hitsToWound = 0;
    let autoWounds = 0;
    let critHits = 0;
    let sustainedBonus = 0;

    if (eff.isTorrent) {
      hitsToWound = attacks;
      if (recordDice) {
        for (let i = 0; i < attacks; i++) hitDice.push({ face: null, torrent: true, outcome: 'hit', badges: ['TORRENT'] });
      }
    } else {
      for (let i = 0; i < attacks; i++) {
        let f = rollD(6, rng);
        let orig = null;
        if (eff.hitReroll !== 'none' && shouldRerollDie(f, eff.hitFaces, eff.hitReroll, ['success', 'crit'], ['crit'])) {
          orig = f;
          f = rollD(6, rng);
        }
        const res = eff.hitFaces[f].result;
        const badges = [];
        if (orig !== null) badges.push('REROLL');

        if (res === 'crit') {
          critHits++;
          badges.push('CRIT');
          if (eff.sustainedExpr) {
            const extra = rollDiceExpr(eff.sustainedExpr, rng);
            sustainedBonus += extra;
            hitsToWound += extra;
            badges.push(`+SUST ${extra}`);
          }
          if (eff.useLethalHits) {
            autoWounds++;
            badges.push('LETHAL');
          } else {
            hitsToWound++;
          }
        } else if (res === 'success') {
          hitsToWound++;
        }

        if (recordDice) {
          hitDice.push({ face: f, orig, outcome: res, badges });
        }
      }
    }

    // Wound rolls
    const woundDice = [];
    let normalWounds = autoWounds;
    let devWounds = 0;

    for (let i = 0; i < hitsToWound; i++) {
      let f = rollD(6, rng);
      let orig = null;
      if (eff.woundReroll !== 'none' && shouldRerollDie(f, eff.woundFaces, eff.woundReroll, ['success', 'crit', 'dev'], ['crit', 'dev'])) {
        orig = f;
        f = rollD(6, rng);
      }
      const res = eff.woundFaces[f].result;
      const badges = [];
      if (orig !== null) badges.push('REROLL');

      if (res === 'dev') {
        devWounds++;
        badges.push('DEV');
        if (eff.antiTriggered) badges.push('ANTI');
      } else if (res === 'crit') {
        normalWounds++;
        badges.push(eff.antiTriggered ? 'ANTI' : 'CRIT');
      } else if (res === 'success') {
        normalWounds++;
      }

      if (recordDice) {
        woundDice.push({ face: f, orig, outcome: res, badges });
      }
    }

    // Save rolls (only for normalWounds; Devastating Wounds bypass saves!)
    const saveDice = [];
    let unsavedNormal = 0;
    for (let i = 0; i < normalWounds; i++) {
      if (eff.bestSaveNeeded >= 7) {
        unsavedNormal++;
        if (recordDice) saveDice.push({ face: null, noSave: true, outcome: 'fail', badges: ['NO SAVE'] });
        continue;
      }
      let f = rollD(6, rng);
      let orig = null;
      if (effDef.saveReroll !== 'none' && shouldRerollDie(f, eff.saveFaces, effDef.saveReroll, ['saved'], [])) {
        orig = f;
        f = rollD(6, rng);
      }
      const res = eff.saveFaces[f].result;
      if (res === 'fail') unsavedNormal++;
      if (recordDice) {
        const badges = [];
        if (orig !== null) badges.push('REROLL');
        if (res === 'saved' && eff.usingInvuln) badges.push('INV');
        saveDice.push({ face: f, orig, outcome: res, badges });
      }
    }

    // Damage rolls (normal unsaved first, then Devastating Wounds mortal wounds)
    const dmgPool = [];
    const damageDice = [];
    const rollOneDmg = (isDev) => {
      let raw = rollDiceExpr(baseD, rng);
      let resolved = eff.resolveSingleDamageValue(raw);
      let origRaw = null;
      if (eff.damageReroll && baseD.isRandom && resolved < eff.avgDmgBeforeFnp) {
        origRaw = raw;
        raw = rollDiceExpr(baseD, rng);
        resolved = eff.resolveSingleDamageValue(raw);
      }
      dmgPool.push({ amount: resolved, isDevastating: isDev });
      if (recordDice) {
        damageDice.push({
          raw,
          origRaw,
          resolved,
          isDev,
          melta: eff.meltaBonus > 0
        });
      }
    };

    for (let i = 0; i < unsavedNormal; i++) rollOneDmg(false);
    for (let i = 0; i < devWounds; i++) rollOneDmg(true);

    const applied = applyDamageToSquad(dmgPool, state, effDef, rng, recordDice);

    // 11th Edition Hazardous roll: 1D6 per Hazardous weapon, fails on 1–2
    let hazardFails = 0;
    const hazardDice = [];
    if (eff.isHazardous) {
      for (let c = 0; c < eff.weaponCount; c++) {
        const hf = rollD(6, rng);
        const fail = hf <= 2;
        if (fail) hazardFails++;
        if (recordDice) hazardDice.push({ face: hf, fail });
      }
    }

    return {
      weaponName: w.name,
      attacks,
      attackRolls,
      totalHits: hitsToWound + autoWounds,
      critHits,
      sustainedBonus,
      autoWounds,
      normalWounds,
      devWounds,
      unsavedNormal,
      unsavedTotal: unsavedNormal + devWounds,
      damageDealt: applied.totalDamageApplied,
      modelsSlain: applied.modelsSlainNow,
      hazardFails,
      dice: recordDice ? { hitDice, woundDice, saveDice, damageDice, fnpLog: applied.fnpLog, hazardDice } : null
    };
  }

  // =========================================================================
  // 6. FULL COMBAT SIMULATOR (SHOOTING / FIGHTING / SHOOTING → FIGHTING)
  // =========================================================================
  function getActiveWeaponsForPhase(attacker, phase) {
    return (attacker.weapons || []).filter((w) => w.active && w.phase === phase && Number(w.count) > 0);
  }

  function simulateCombat(config) {
    const {
      attacker,
      defender,
      mode = 'shooting', // 'shooting' | 'fighting' | 'both'
      options = {},
      trials = 20000,
      seed = null
    } = config;

    const rng = createRng(seed);
    const defOpts = options.defender || {};
    const atkOpts = options.attacker || {};
    const chargeOpts = options.charge || { enabled: false, distance: 7, reroll: false };

    const effDefShoot = computeEffectiveDefender(defender, 'shooting', defOpts);
    const effDefFight = computeEffectiveDefender(defender, 'fighting', defOpts);

    const startModels = effDefShoot.models;
    const startW = effDefShoot.W;
    const startHpFirst = effDefShoot.woundedFirstModelHp;
    const maxTotalHp = (startModels - 1) * startW + startHpFirst;

    const shootWeapons = (mode === 'shooting' || mode === 'both') ? getActiveWeaponsForPhase(attacker, 'shooting') : [];
    const fightWeapons = (mode === 'fighting' || mode === 'both') ? getActiveWeaponsForPhase(attacker, 'fighting') : [];

    // Precompute analytical effective weapons for Shooting (at starting model count)
    const shootEffList = shootWeapons.map((w) =>
      computeEffectiveWeapon(w, attacker, defender, 'shooting', startModels, options)
    );

    // Precompute analytical effective weapons for Fighting (will refine Cleave using expected surviving models if 'both')
    let fightEffList = fightWeapons.map((w) =>
      computeEffectiveWeapon(w, attacker, defender, 'fighting', startModels, options)
    );

    // Cache Fight effective weapons by surviving model count (0..startModels) so [CLEAVE X] dynamically updates per trial!
    const fightEffByModels = new Map();
    if (fightWeapons.length > 0) {
      for (let m = 1; m <= startModels; m++) {
        // Group by Math.floor(m / 5) since only Blast/Cleave depend on model count
        const bucket = Math.floor(m / 5);
        if (!fightEffByModels.has(bucket)) {
          fightEffByModels.set(bucket, fightWeapons.map((w) =>
            computeEffectiveWeapon(w, attacker, defender, 'fighting', m, options)
          ));
        }
      }
    }

    // Exact 2D6 charge success probability if charge check enabled in 'both' mode
    let chargeSuccessCount = 0;
    const useChargeCheck = mode === 'both' && Boolean(chargeOpts.enabled);
    const chargeTarget = Math.max(2, Math.min(12, Number(chargeOpts.distance) || 7));

    // Histograms
    const slainCounts = new Int32Array(startModels + 1);
    const shootSlainCounts = new Int32Array(startModels + 1);
    const fightSlainCounts = new Int32Array(startModels + 1);
    const dmgCounts = new Int32Array(maxTotalHp + 1);
    const shootDmgCounts = new Int32Array(maxTotalHp + 1);
    const fightDmgCounts = new Int32Array(maxTotalHp + 1);

    let sumSlain = 0, sumSlainSq = 0;
    let sumDmg = 0, sumDmgSq = 0;
    let sumShootSlain = 0, sumFightSlain = 0;
    let sumShootDmg = 0, sumFightDmg = 0;
    let sumHazardFails = 0;
    let wipedInShootCount = 0;
    let halfStrengthCount = 0;
    const halfThreshold = Math.floor(startModels / 2); // Below half-strength if surviving < startModels / 2

    for (let t = 0; t < trials; t++) {
      const state = { survivingModels: startModels, woundedModelHp: startHpFirst };
      let tShootDmg = 0, tShootSlain = 0;
      let tFightDmg = 0, tFightSlain = 0;
      let tHazard = 0;

      // Phase 1: Shooting
      if (shootEffList.length > 0) {
        for (let i = 0; i < shootEffList.length; i++) {
          const r = resolveWeaponInstance(shootEffList[i], state, rng, false);
          tShootDmg += r.damageDealt;
          tShootSlain += r.modelsSlain;
          tHazard += r.hazardFails;
        }
      }

      if (state.survivingModels <= 0) {
        wipedInShootCount++;
      }

      // Optional Charge Roll between Shooting & Fighting
      let chargeSucceeded = true;
      if (useChargeCheck && state.survivingModels > 0) {
        let roll = rollD(6, rng) + rollD(6, rng);
        if (roll < chargeTarget && chargeOpts.reroll) {
          roll = rollD(6, rng) + rollD(6, rng);
        }
        chargeSucceeded = roll >= chargeTarget;
      }
      if (chargeSucceeded) chargeSuccessCount++;

      // Phase 2: Fighting (only if target models survive & charge succeeded!)
      if (fightWeapons.length > 0 && state.survivingModels > 0 && chargeSucceeded) {
        const bucket = Math.floor(state.survivingModels / 5);
        const list = fightEffByModels.get(bucket) || fightEffList;
        for (let i = 0; i < list.length; i++) {
          const r = resolveWeaponInstance(list[i], state, rng, false);
          tFightDmg += r.damageDealt;
          tFightSlain += r.modelsSlain;
          tHazard += r.hazardFails;
        }
      }

      const totalSlain = tShootSlain + tFightSlain;
      const totalDmg = tShootDmg + tFightDmg;

      slainCounts[Math.min(startModels, totalSlain)]++;
      shootSlainCounts[Math.min(startModels, tShootSlain)]++;
      fightSlainCounts[Math.min(startModels, tFightSlain)]++;
      dmgCounts[Math.min(maxTotalHp, totalDmg)]++;
      shootDmgCounts[Math.min(maxTotalHp, tShootDmg)]++;
      fightDmgCounts[Math.min(maxTotalHp, tFightDmg)]++;

      sumSlain += totalSlain;
      sumSlainSq += totalSlain * totalSlain;
      sumDmg += totalDmg;
      sumDmgSq += totalDmg * totalDmg;
      sumShootSlain += tShootSlain;
      sumFightSlain += tFightSlain;
      sumShootDmg += tShootDmg;
      sumFightDmg += tFightDmg;
      sumHazardFails += tHazard;

      // Below half-strength check (11th Ed: if startModels === 1, below half wounds; else surviving < startModels / 2)
      const isBelowHalf = startModels === 1
        ? (state.survivingModels === 0 || state.woundedModelHp < startW / 2)
        : (state.survivingModels < startModels / 2);
      if (isBelowHalf) halfStrengthCount++;
    }

    // Build PMF & CDF arrays
    function buildDist(counts) {
      const pmf = [];
      const cdfAtLeast = [];
      let cumGE = 1;
      for (let k = 0; k < counts.length; k++) {
        const p = counts[k] / trials;
        pmf.push(p);
        cdfAtLeast.push(Math.max(0, Math.min(1, cumGE)));
        cumGE -= p;
      }
      return { pmf, cdfAtLeast };
    }

    function percentileFromPmf(pmf, targetP) {
      let acc = 0;
      for (let k = 0; k < pmf.length; k++) {
        acc += pmf[k];
        if (acc >= targetP - 1e-12) return k;
      }
      return pmf.length - 1;
    }

    const slainDist = buildDist(slainCounts);
    const dmgDist = buildDist(dmgCounts);
    const shootSlainDist = buildDist(shootSlainCounts);
    const fightSlainDist = buildDist(fightSlainCounts);

    const meanSlain = sumSlain / trials;
    const meanDmg = sumDmg / trials;
    const meanShootSlain = sumShootSlain / trials;
    const meanFightSlain = sumFightSlain / trials;
    const meanShootDmg = sumShootDmg / trials;
    const meanFightDmg = sumFightDmg / trials;

    // Update Fight analytical effective list using expected surviving models after shooting in 'both' mode
    const expectedSurvivingAfterShoot = Math.max(1, Math.round(startModels - meanShootSlain));
    if (mode === 'both' && fightWeapons.length > 0) {
      fightEffList = fightWeapons.map((w) =>
        computeEffectiveWeapon(w, attacker, defender, 'fighting', expectedSurvivingAfterShoot, options)
      );
    }

    function sumAnalytical(list) {
      return list.reduce((acc, e) => {
        acc.attacks += e.analytical.attacks;
        acc.hits += e.analytical.hits;
        acc.critHits += e.analytical.critHits;
        acc.sustainedHits += e.analytical.sustainedHits;
        acc.autoWounds += e.analytical.autoWounds;
        acc.normalWounds += e.analytical.normalWounds;
        acc.devWounds += e.analytical.devWounds;
        acc.totalWounds += e.analytical.totalWounds;
        acc.unsavedNormal += e.analytical.unsavedNormal;
        acc.unsavedTotal += e.analytical.unsavedTotal;
        acc.rawDamage += e.analytical.rawDamage;
        acc.hazardFails += e.analytical.hazardFails;
        return acc;
      }, {
        attacks: 0, hits: 0, critHits: 0, sustainedHits: 0, autoWounds: 0,
        normalWounds: 0, devWounds: 0, totalWounds: 0, unsavedNormal: 0,
        unsavedTotal: 0, rawDamage: 0, hazardFails: 0
      });
    }

    const stdSlain = Math.sqrt(Math.max(0, sumSlainSq / trials - meanSlain * meanSlain));
    const stdDmg = Math.sqrt(Math.max(0, sumDmgSq / trials - meanDmg * meanDmg));

    return {
      mode,
      trials,
      startModels,
      startW,
      maxTotalHp,
      effDefShoot,
      effDefFight,
      shootEffList,
      fightEffList,
      expectedSurvivingAfterShoot,
      useChargeCheck,
      chargeTarget,
      chargeSuccessProb: chargeSuccessCount / trials,
      summary: {
        meanSlain,
        stdSlain,
        medianSlain: percentileFromPmf(slainDist.pmf, 0.5),
        p25Slain: percentileFromPmf(slainDist.pmf, 0.25),
        p75Slain: percentileFromPmf(slainDist.pmf, 0.75),
        p90Slain: percentileFromPmf(slainDist.pmf, 0.90),
        meanDmg,
        stdDmg,
        medianDmg: percentileFromPmf(dmgDist.pmf, 0.5),
        meanShootSlain,
        meanFightSlain,
        meanShootDmg,
        meanFightDmg,
        wipeProb: slainCounts[startModels] / trials,
        wipedInShootProb: wipedInShootCount / trials,
        halfStrengthProb: halfStrengthCount / trials,
        meanHazardFails: sumHazardFails / trials
      },
      distributions: {
        slain: slainDist,
        damage: dmgDist,
        shootSlain: shootSlainDist,
        fightSlain: fightSlainDist
      },
      pipeline: {
        shooting: sumAnalytical(shootEffList),
        fighting: sumAnalytical(fightEffList)
      }
    };
  }

  // =========================================================================
  // 7. LIVE PHYSICAL D6 ROLL SIMULATOR + LUCK PERCENTILE VERDICT
  // =========================================================================
  function rollLiveCombat(config, simResults) {
    const { attacker, defender, mode = 'shooting', options = {} } = config;
    const rng = Math.random;
    const defOpts = options.defender || {};
    const chargeOpts = options.charge || { enabled: false, distance: 7, reroll: false };

    const effDefShoot = computeEffectiveDefender(defender, 'shooting', defOpts);
    const startModels = effDefShoot.models;
    const startW = effDefShoot.W;
    const startHpFirst = effDefShoot.woundedFirstModelHp;

    const state = { survivingModels: startModels, woundedModelHp: startHpFirst };
    const shootWeapons = (mode === 'shooting' || mode === 'both') ? getActiveWeaponsForPhase(attacker, 'shooting') : [];
    const fightWeapons = (mode === 'fighting' || mode === 'both') ? getActiveWeaponsForPhase(attacker, 'fighting') : [];

    const shootingLogs = [];
    let shootSlain = 0, shootDmg = 0;

    for (const w of shootWeapons) {
      const eff = computeEffectiveWeapon(w, attacker, defender, 'shooting', startModels, options);
      const res = resolveWeaponInstance(eff, state, rng, true);
      shootSlain += res.modelsSlain;
      shootDmg += res.damageDealt;
      shootingLogs.push({ eff, res });
    }

    const survivingAfterShoot = state.survivingModels;
    let chargeRoll = null;
    let chargeSucceeded = true;

    if (mode === 'both' && chargeOpts.enabled && state.survivingModels > 0) {
      const d1 = rollD(6, rng), d2 = rollD(6, rng);
      let total = d1 + d2;
      let rerolled = null;
      const target = Math.max(2, Math.min(12, Number(chargeOpts.distance) || 7));
      if (total < target && chargeOpts.reroll) {
        const r1 = rollD(6, rng), r2 = rollD(6, rng);
        rerolled = { d1: r1, d2: r2, total: r1 + r2 };
        total = r1 + r2;
      }
      chargeSucceeded = total >= target;
      chargeRoll = { d1, d2, origTotal: d1 + d2, rerolled, finalTotal: total, target, succeeded: chargeSucceeded };
    }

    const fightingLogs = [];
    let fightSlain = 0, fightDmg = 0;

    if (fightWeapons.length > 0 && state.survivingModels > 0 && chargeSucceeded) {
      const modelsAtFightStart = state.survivingModels;
      for (const w of fightWeapons) {
        const eff = computeEffectiveWeapon(w, attacker, defender, 'fighting', modelsAtFightStart, options);
        const res = resolveWeaponInstance(eff, state, rng, true);
        fightSlain += res.modelsSlain;
        fightDmg += res.damageDealt;
        fightingLogs.push({ eff, res });
      }
    }

    const totalSlain = shootSlain + fightSlain;
    const totalDmg = shootDmg + fightDmg;

    // Build per-model visual status array for the Target Squad Model Grid
    const modelStatuses = [];
    for (let i = 0; i < startModels; i++) {
      if (i < shootSlain) {
        modelStatuses.push({ index: i + 1, status: 'slain-shooting', hp: 0, maxHp: startW });
      } else if (i < shootSlain + fightSlain) {
        modelStatuses.push({ index: i + 1, status: 'slain-fighting', hp: 0, maxHp: startW });
      } else if (i === shootSlain + fightSlain && state.woundedModelHp < startW && state.survivingModels > 0) {
        modelStatuses.push({ index: i + 1, status: 'wounded', hp: state.woundedModelHp, maxHp: startW });
      } else {
        modelStatuses.push({ index: i + 1, status: 'intact', hp: startW, maxHp: startW });
      }
    }

    // Compute exact Roll Luck Percentile from simResults!
    const metricDist = startModels === 1 ? simResults.distributions.damage : simResults.distributions.slain;
    const rolledVal = startModels === 1 ? totalDmg : totalSlain;
    const expectedVal = startModels === 1 ? simResults.summary.meanDmg : simResults.summary.meanSlain;
    const clampedIdx = Math.max(0, Math.min(metricDist.pmf.length - 1, rolledVal));
    const exactProb = metricDist.pmf[clampedIdx] || 0;
    const probAtLeast = metricDist.cdfAtLeast[clampedIdx] || 0;

    let luckTier = 'Average Roll';
    let luckColor = 'neutral';
    if (rolledVal > expectedVal + 0.01 && probAtLeast <= 0.15) {
      luckTier = 'Emperor-Blessed Hot Dice!';
      luckColor = 'hot';
    } else if (rolledVal > expectedVal + 0.01 && probAtLeast <= 0.40) {
      luckTier = 'Above Average';
      luckColor = 'good';
    } else if (rolledVal < expectedVal - 0.01 && probAtLeast >= 0.85) {
      luckTier = 'Cursed Cold Dice!';
      luckColor = 'cold';
    } else if (rolledVal < expectedVal - 0.01 && probAtLeast >= 0.65) {
      luckTier = 'Below Average';
      luckColor = 'low';
    }

    return {
      mode,
      shootingLogs,
      fightingLogs,
      chargeRoll,
      survivingAfterShoot,
      survivingModels: state.survivingModels,
      woundedModelHp: state.woundedModelHp,
      shootSlain,
      fightSlain,
      totalSlain,
      shootDmg,
      fightDmg,
      totalDmg,
      modelStatuses,
      luck: {
        metric: startModels === 1 ? 'damage' : 'models',
        rolledVal,
        expectedVal,
        exactProb,
        probAtLeast,
        luckTier,
        luckColor
      }
    };
  }

  // =========================================================================
  // 8. MULTI-ROUND FULL DUEL ENGINE (HIVEMIND DICE 20,000-DUEL SIMULATOR)
  //    & SYNCHRONIZED TIMELINE GENERATOR FOR HD-2D DAWN OF WAR ARENA PLAYBACK
  // =========================================================================
  function scaleWeaponCountForSurvivors(weapon, baseUnitModels, survivingModels) {
    const baseCount = Math.max(0, Number(weapon.count) || 0);
    if (baseCount <= 0 || survivingModels <= 0) return 0;
    const baseM = Math.max(1, Number(baseUnitModels) || 1);
    if (survivingModels === baseM) return baseCount;
    // Exact per-model multiple (e.g. 6 Burst Cannons on 3 Crisis Suits -> 2 per surviving model, or 5 Bolt Rifles on 5 Marines -> 1 per model)
    if (baseCount % baseM === 0) {
      return (baseCount / baseM) * survivingModels;
    }
    // Leader / single-platform weapons stay at 1 while the unit has at least 1 survivor
    const isLeader = /\((Sergeant|Sgt|Boss Nob|Klaivex|Aspiring Sorcerer|Sorcerer|Weapon Platform)\)/i.test(weapon.name || '');
    if (isLeader && baseM > 1 && baseCount === 1) {
      return 1;
    }
    // Primary squad weapon paired with a 1-model leader (e.g. 9 Choppas + 1 Boss Nob in 10-man squad)
    if (baseM > 1 && baseCount === baseM - 1) {
      return Math.max(0, survivingModels - 1);
    }
    // When scaling DOWN due to casualties, never invent extra weapons beyond surviving models
    if (survivingModels < baseM) {
      return Math.min(survivingModels, Math.floor(baseCount * (survivingModels / baseM)));
    }
    return Math.max(1, Math.round(baseCount * (survivingModels / baseM)));
  }

  /**
   * Allocates exact weapon counts across a phase's active weapons for `survivingModels` alive models.
   * Guarantees dead models NEVER roll attacks:
   *  - 0 surviving models => 0 weapons.
   *  - Mixed 1-weapon-per-model squads (e.g. 3 Boltguns + 1 Plasma + 1 Lascannon) remove casualties
   *    from basic expendable models first and NEVER exceed `survivingModels` total weapons!
   *  - Multi-mount models (e.g. 3 Crisis Suits x 2 Burst Cannons = 6, or 1 Wraithlord x 2 Bright Lances)
   *    drop the exact weapon mounts belonging to each dead model.
   */
  function allocateWeaponsForSurvivors(weaponList, baseUnitModels, startModels, survivingModels) {
    if (!weaponList || !weaponList.length || survivingModels <= 0) return [];
    const baseM = Math.max(1, Number(baseUnitModels) || 1);
    const startM = Math.max(1, Number(startModels) || baseM);
    const alive = Math.max(0, Math.min(startM, Math.round(survivingModels)));
    if (alive <= 0) return [];

    // 1. Compute full starting loadout at `startM` models
    const entries = weaponList.map((w, idx) => ({
      w,
      idx,
      isExtra: (w.abilities || []).some((a) => a.id === 'EXTRA ATTACKS'),
      isLeader: /\((Sergeant|Sgt|Boss Nob|Klaivex|Aspiring Sorcerer|Sorcerer|Weapon Platform)\)/i.test(w.name || ''),
      startCount: scaleWeaponCountForSurvivors(w, baseM, startM),
      count: 0
    })).filter((e) => e.startCount > 0);

    if (!entries.length) return [];

    // Full strength (no casualties) or single-model unit still alive -> return exact starting loadout
    if (alive >= startM || startM === 1) {
      return entries.map((e) => ({ weapon: e.w, count: e.startCount }));
    }

    // 2. Casualties occurred (alive < startM on a multi-model unit): strictly exclude dead models!
    const dead = startM - alive;
    const regular = entries.filter((e) => !e.isExtra);
    const extras = entries.filter((e) => e.isExtra);

    // Extra-attack weapons scale cleanly per surviving carrier (never > alive if 1 per model)
    for (const ex of extras) {
      if (ex.startCount % startM === 0) {
        ex.count = (ex.startCount / startM) * alive;
      } else if (ex.isLeader && ex.startCount === 1) {
        ex.count = 1;
      } else {
        ex.count = Math.min(alive, Math.max(0, ex.startCount - dead));
      }
    }

    const sumReg = regular.reduce((acc, e) => acc + e.startCount, 0);
    if (sumReg <= startM) {
      // One-weapon-per-model squad: pull dead models from expendable basic weapons first (largest count),
      // keeping special/heavy/leader weapons alive last, and strictly enforcing total <= alive!
      for (const r of regular) r.count = r.startCount;
      let toRemove = dead;
      // Order expendable -> prized: non-leader with largest startCount first; leader last!
      const removalOrder = [...regular].sort((a, b) => {
        if (a.isLeader !== b.isLeader) return a.isLeader ? 1 : -1;
        return b.startCount - a.startCount;
      });
      for (const r of removalOrder) {
        if (toRemove <= 0) break;
        const drop = Math.min(r.count, toRemove);
        r.count -= drop;
        toRemove -= drop;
      }
      // Hard invariant: total primary weapons can NEVER exceed survivingModels!
      let currentSum = regular.reduce((acc, e) => acc + e.count, 0);
      if (currentSum > alive) {
        let excess = currentSum - alive;
        for (const r of removalOrder) {
          if (excess <= 0) break;
          const drop = Math.min(r.count, excess);
          r.count -= drop;
          excess -= drop;
        }
      }
    } else {
      // Multi-mount or primary + auxiliary loadout (e.g. 5 Bolt Rifles + 1 Grenade Launcher, or 3 Suits x 2 Guns)
      for (const r of regular) {
        if (r.startCount % startM === 0) {
          r.count = (r.startCount / startM) * alive;
        } else if (r.isLeader && r.startCount === 1) {
          r.count = 1;
        } else {
          // Auxiliary / special mount: capped at surviving models and scaled down proportionally
          r.count = Math.min(alive, Math.min(r.startCount, Math.max(1, Math.round(r.startCount * (alive / startM)))));
        }
      }
    }

    return entries
      .filter((e) => e.count > 0)
      .map((e) => ({ weapon: e.w, count: e.count }));
  }

  /**
   * Applies official verbatim 11th Edition [HAZARDOUS] self-casualties (Sec. 06.03 & 24.15):
   *  - Fail on unmodified 1–2.
   *  - Unit suffers 1 Mortal Wound per failed roll, OR 3 Mortal Wounds if MONSTER / VEHICLE.
   *  - Allocated via Mortal Wounds rules (06.02: spills over across models; FNP applies).
   * Ensures any models killed by their own Hazardous weapons are immediately excluded from later rolls!
   */
  function applyHazardousSelfCasualties(atkUnit, atkState, effAtkDef, hazardFails, rng) {
    if (!hazardFails || hazardFails <= 0 || atkState.survivingModels <= 0) return 0;
    const kw = normalizeKeywords(atkUnit.keywords);
    const isMonsterOrVehicle = kw.includes('MONSTER') || kw.includes('VEHICLE');
    const mwPerFail = isMonsterOrVehicle ? 3 : 1;
    const totalRawMw = hazardFails * mwPerFail;
    let slain = 0;

    for (let m = 0; m < totalRawMw; m++) {
      if (atkState.survivingModels <= 0) break;
      if (effAtkDef && effAtkDef.fnp && rollD(6, rng) >= effAtkDef.fnp) continue;
      atkState.woundedModelHp -= 1;
      if (atkState.woundedModelHp <= 0) {
        atkState.survivingModels -= 1;
        slain += 1;
        atkState.woundedModelHp = atkState.survivingModels > 0 ? atkState.maxW : 0;
      }
    }
    return slain;
  }

  function unitHasFightsFirst(unit, atkOpts, defOpts) {
    const activeMap = Object.assign(
      {},
      (atkOpts && atkOpts.activeAbilities) || {},
      (defOpts && defOpts.activeAbilities) || {}
    );
    for (const ab of (unit.abilities || [])) {
      if (!ab || !ab.effect || !ab.effect.fightsFirst) continue;
      const isOn = ab.id in activeMap ? Boolean(activeMap[ab.id]) : Boolean(ab.defaultActive);
      if (isOn) return true;
    }
    const allEnh = [
      ...((atkOpts && atkOpts.enhancements) || []),
      ...((defOpts && defOpts.enhancements) || [])
    ];
    for (const en of allEnh) {
      if (en && en.effect && en.effect.fightsFirst) return true;
    }
    return false;
  }

  /**
   * Filters a unit's shooting weapons when Engaged in Melee per official 11th Edition Sec. 10.06 & 24.07:
   *  - Non-MONSTER/Non-VEHICLE units can ONLY shoot [CLOSE-QUARTERS] (or legacy [PISTOL]) weapons while engaged.
   *  - MONSTER/VEHICLE units can shoot non-[BLAST] ranged weapons while engaged (-1 Hit on non-[CLOSE-QUARTERS]).
   */
  function filterEngagedShootingWeapons(unit, shootWeapons) {
    const kw = normalizeKeywords(unit.keywords);
    const isMonsterOrVehicle = kw.includes('MONSTER') || kw.includes('VEHICLE');
    return shootWeapons.filter((w) => {
      const abs = w.abilities || [];
      const hasBlast = abs.some((a) => a.id === 'BLAST');
      const hasCQ = abs.some((a) => a.id === 'CLOSE-QUARTERS' || a.id === 'PISTOL');
      if (hasBlast) return false;
      if (isMonsterOrVehicle) return true;
      return hasCQ;
    });
  }

  /**
   * Resolves whether a unit has an active Fight-on-Death or Shoot-on-Death ability
   * (either built into its official datasheet like Wraithblades/Mortifiers/Hellblasters,
   * granted by an enhancement, or enabled via manual Stratagem toggle).
   * Returns D6 trigger threshold (1 = automatic, 2..6 = roll D6 >= X) or null if none.
   */
  function getOnDeathThreshold(unit, atkOpts, defOpts, kind, rootOptions) {
    const key = kind === 'shoot' ? 'shootOnDeathOn' : 'fightOnDeathOn';
    let best = null;
    const consider = (v) => {
      const n = Number(v);
      if (n >= 1 && n <= 6) best = best === null ? n : Math.min(best, n);
    };

    if (atkOpts && atkOpts[key]) consider(atkOpts[key]);
    if (defOpts && defOpts[key]) consider(defOpts[key]);
    if (kind === 'fight' && rootOptions && rootOptions.battleFrenzy === true) consider(1);

    const activeMap = Object.assign(
      {},
      (atkOpts && atkOpts.activeAbilities) || {},
      (defOpts && defOpts.activeAbilities) || {}
    );
    for (const ab of (unit.abilities || [])) {
      const eff = ab && ab.effect;
      if (!eff || !eff[key]) continue;
      const isOn = ab.id in activeMap ? Boolean(activeMap[ab.id]) : Boolean(ab.defaultActive);
      if (isOn) consider(eff[key]);
    }
    const allEnh = [
      ...((atkOpts && atkOpts.enhancements) || []),
      ...((defOpts && defOpts.enhancements) || [])
    ];
    for (const en of allEnh) {
      if (en && en.effect && en.effect[key]) consider(en.effect[key]);
    }
    return best;
  }

  function rollOnDeathSurvivors(slainCount, threshold, rng) {
    if (slainCount <= 0 || !threshold) return 0;
    if (threshold <= 1) return slainCount;
    let passed = 0;
    for (let i = 0; i < slainCount; i++) {
      if (rollD(6, rng) >= threshold) passed++;
    }
    return passed;
  }

  function makeLiveWeaponEvent(round, phase, side, attackerUnit, defenderUnit, eff, res, stateA, stateB, maxHpA, maxHpB, startModelsA, startModelsB) {
    const d = res.dice;
    const steps = [];

    // Attacks step (if random dice expression like D6 or D3+3)
    const baseAParsed = parseDiceExpr(eff.weapon.A);
    if (baseAParsed.isRandom || eff.bonusDiceExprs.length > 0) {
      steps.push({
        label: `ATTACKS ${eff.effectiveA}`,
        kind: 'attacks',
        dice: res.attackRolls.map((val) => ({ face: Math.min(6, Math.max(1, val)), displayVal: val, outcome: 'neutral' })),
        summary: `${res.attacks} attacks`
      });
    }

    // Hit step (+ separate Hit RR step if any rerolls occurred!)
    if (eff.isTorrent) {
      steps.push({
        label: 'TORRENT AUTO-HIT',
        kind: 'hit',
        dice: d.hitDice.slice(0, 24).map(() => ({ face: null, torrent: true, outcome: 'success', badges: ['AUTO'] })),
        totalDice: res.attacks,
        passed: res.totalHits
      });
    } else if (d.hitDice.length > 0) {
      const hitThreshold = eff.effSkill >= 7 ? '6+' : `${Math.max(2, Math.min(6, eff.effSkill - eff.netHitMod))}+`;
      steps.push({
        label: `HIT ${hitThreshold}`,
        kind: 'hit',
        dice: d.hitDice.slice(0, 24).map((x) => ({
          face: x.orig !== null ? x.orig : x.face,
          outcome: x.orig !== null ? 'fail' : x.outcome,
          badges: x.orig !== null ? [] : x.badges
        })),
        totalDice: d.hitDice.length,
        passed: res.totalHits
      });
      const rerolledHits = d.hitDice.filter((x) => x.orig !== null);
      if (rerolledHits.length > 0) {
        steps.push({
          label: `HIT RR ${hitThreshold}`,
          kind: 'hit-rr',
          dice: rerolledHits.slice(0, 24).map((x) => ({ face: x.face, outcome: x.outcome, badges: x.badges.filter((b) => b !== 'REROLL') })),
          totalDice: rerolledHits.length
        });
      }
    }

    // Wound step (+ separate Wound RR step if Twin-Linked / Reroll occurred!)
    if (d.woundDice.length > 0) {
      const wThresh = `${Math.max(2, Math.min(6, eff.baseWoundNeeded - eff.netWoundMod))}+`;
      steps.push({
        label: `WOUND ${wThresh}`,
        kind: 'wound',
        dice: d.woundDice.slice(0, 24).map((x) => ({
          face: x.orig !== null ? x.orig : x.face,
          outcome: x.orig !== null ? 'fail' : x.outcome,
          badges: x.orig !== null ? [] : x.badges
        })),
        totalDice: d.woundDice.length,
        passed: res.normalWounds + res.devWounds
      });
      const rerolledWounds = d.woundDice.filter((x) => x.orig !== null);
      if (rerolledWounds.length > 0) {
        steps.push({
          label: `WND RR ${wThresh}`,
          kind: 'wound-rr',
          dice: rerolledWounds.slice(0, 24).map((x) => ({ face: x.face, outcome: x.outcome, badges: x.badges.filter((b) => b !== 'REROLL') })),
          totalDice: rerolledWounds.length
        });
      }
    }

    // Save step
    if (d.saveDice.length > 0) {
      const svLbl = eff.bestSaveNeeded >= 7 ? 'NO SAVE' : `SAVE ${eff.bestSaveNeeded}+${eff.usingInvuln ? ' INV' : ''}`;
      steps.push({
        label: svLbl,
        kind: 'save',
        dice: d.saveDice.slice(0, 24).map((x) => ({
          face: x.face,
          noSave: x.noSave,
          outcome: x.outcome,
          badges: x.badges
        })),
        totalDice: d.saveDice.length,
        failed: res.unsavedNormal
      });
    }

    // Damage step
    if (d.damageDice.length > 0) {
      const baseDParsed = parseDiceExpr(eff.weapon.D);
      steps.push({
        label: `DAMAGE ${eff.effectiveD}`,
        kind: 'damage',
        dice: d.damageDice.slice(0, 24).map((dm) => ({
          face: baseDParsed.isRandom ? Math.min(6, Math.max(1, dm.raw)) : null,
          displayVal: dm.resolved,
          outcome: dm.isDev ? 'dev' : 'unsaved',
          badges: dm.isDev ? ['DEV'] : (dm.melta ? ['MELTA'] : [])
        })),
        totalDamage: res.damageDealt
      });
    }

    // FNP step
    if (d.fnpLog.length > 0) {
      steps.push({
        label: `FNP ${eff.effDef.fnp}+`,
        kind: 'fnp',
        dice: d.fnpLog.slice(0, 24).map((f) => ({
          face: f.face,
          outcome: f.ignored ? 'saved' : 'fail',
          badges: []
        })),
        ignored: d.fnpLog.filter((x) => x.ignored).length
      });
    }

    // Hazard step
    if (d.hazardDice.length > 0) {
      steps.push({
        label: 'HAZARD 1–2 FAIL',
        kind: 'hazard',
        dice: d.hazardDice.map((h) => ({ face: h.face, outcome: h.fail ? 'fail' : 'success', badges: h.fail ? ['FAIL'] : [] }))
      });
    }

    const modifiers = [];
    if (eff.coverApplies) modifiers.push('COVER BS-1');
    if (eff.meltaBonus) modifiers.push(`MELTA +${eff.meltaBonus}`);
    if (eff.hasDevastating && res.devWounds > 0) modifiers.push(`${res.devWounds} DEV MW`);
    if (eff.useLethalHits && res.autoWounds > 0) modifiers.push(`${res.autoWounds} LETHAL`);
    if (res.sustainedBonus > 0) modifiers.push(`+${res.sustainedBonus} SUST`);
    if (eff.netHitMod < 0) modifiers.push('HIT -1');
    if (eff.netHitMod > 0) modifiers.push('HIT +1');

    const totalHpA = stateA.survivingModels > 0 ? (stateA.survivingModels - 1) * stateA.maxW + stateA.woundedModelHp : 0;
    const totalHpB = stateB.survivingModels > 0 ? (stateB.survivingModels - 1) * stateB.maxW + stateB.woundedModelHp : 0;

    return {
      round,
      phase,
      side, // 'A' (left attacking right) or 'B' (right attacking left)
      attackerName: attackerUnit.name,
      defenderName: defenderUnit.name,
      weaponName: `${eff.weaponCount > 1 ? eff.weaponCount + '× ' : ''}${eff.weapon.name}`,
      rawWeaponName: eff.weapon.name,
      weaponCount: eff.weaponCount,
      isTorrent: eff.isTorrent,
      abilities: (eff.weapon.abilities || []).map((a) => a.id),
      weaponS: eff.effS,
      weaponAP: eff.effAP,
      modifiers,
      steps,
      attacks: res.attacks,
      totalHits: res.totalHits,
      normalWounds: res.normalWounds,
      devWounds: res.devWounds,
      unsavedTotal: res.unsavedTotal,
      damageDealt: res.damageDealt,
      modelsSlain: res.modelsSlain,
      hazardFails: res.hazardFails,
      snapshotA: { hp: totalHpA, maxHp: maxHpA, models: stateA.survivingModels, maxModels: startModelsA, woundedHp: stateA.woundedModelHp, unitW: stateA.maxW },
      snapshotB: { hp: totalHpB, maxHp: maxHpB, models: stateB.survivingModels, maxModels: startModelsB, woundedHp: stateB.woundedModelHp, unitW: stateB.maxW }
    };
  }

  function buildSideOptions(unit, baseOpts, isDamaged, isFirstRound, isEngaged) {
    const atk = {
      withinHalfRange: baseOpts.withinHalfRange !== undefined ? baseOpts.withinHalfRange : true,
      movedLe3: Boolean(baseOpts.movedLe3) && !Boolean(isEngaged),
      engaged: Boolean(isEngaged),
      charged: isFirstRound ? (baseOpts.charged !== undefined ? baseOpts.charged : true) : false,
      indirectFire: Boolean(baseOpts.indirectFire),
      indirectSpotted: baseOpts.indirectSpotted !== undefined ? baseOpts.indirectSpotted : true,
      lethalMode: baseOpts.lethalMode || 'optimal',
      hitMod: (Number(baseOpts.hitMod) || 0) + (isDamaged ? -1 : 0),
      woundMod: Number(baseOpts.woundMod) || 0,
      strengthMod: Number(baseOpts.strengthMod) || 0,
      apMod: Number(baseOpts.apMod) || 0,
      hitReroll: baseOpts.hitReroll || 'none',
      woundReroll: baseOpts.woundReroll || 'none',
      critHitOn: Number(baseOpts.critHitOn) || 6,
      critWoundOn: Number(baseOpts.critWoundOn) || 6,
      activeAbilities: baseOpts.activeAbilities || {},
      enhancements: baseOpts.enhancements || []
    };
    return atk;
  }

  function runSingleDuel(unitA, unitB, options, rng, recordTimeline) {
    const defOptsB = options.defender || {};
    const atkOptsA = options.attacker || {};
    const meleeOnly = Boolean(options.meleeOnly);
    const statPhase = meleeOnly ? 'fighting' : 'shooting';

    // Compute starting pools for both units (A = Attacker on Left, B = Defender on Right)
    // Unit A now supports Benefit of Cover (BS -1) & Stealth when Unit B returns fire!
    const effDefA = computeEffectiveDefender(unitA, statPhase, {
      models: atkOptsA.models !== undefined ? atkOptsA.models : unitA.models,
      inCover: Boolean(atkOptsA.inCover),
      stealth: Boolean(atkOptsA.stealth),
      fnp: atkOptsA.fnp || null,
      armorOfContempt: Boolean(atkOptsA.armorOfContempt),
      activeAbilities: atkOptsA.activeAbilities || {},
      enhancements: (atkOptsA.enhancements || []).filter((e) => e.role === 'defender' || e.role === 'both')
    });
    const effDefB = computeEffectiveDefender(unitB, statPhase, defOptsB);

    const startModelsA = effDefA.models;
    const startModelsB = effDefB.models;
    const maxHpA = startModelsA * effDefA.W;
    const maxHpB = (startModelsB - 1) * effDefB.W + effDefB.woundedFirstModelHp;

    const stateA = { survivingModels: startModelsA, woundedModelHp: effDefA.W, maxW: effDefA.W };
    const stateB = { survivingModels: startModelsB, woundedModelHp: effDefB.woundedFirstModelHp, maxW: effDefB.W };

    const events = [];
    let rounds = 0;
    const maxRounds = 5;

    const shootA = getActiveWeaponsForPhase(unitA, 'shooting');
    const fightA = getActiveWeaponsForPhase(unitA, 'fighting');
    const shootB = getActiveWeaponsForPhase(unitB, 'shooting');
    const fightB = getActiveWeaponsForPhase(unitB, 'fighting');

    const fireSide = (round, phase, side, atkUnit, defUnit, atkState, defState, weaponList, startAtkModels, atkBaseOpts, defBaseOpts, effAtkDef, isEngaged, extraTag) => {
      if (atkState.survivingModels <= 0 || defState.survivingModels <= 0) return;
      const effectiveList = (phase === 'shooting' && isEngaged)
        ? filterEngagedShootingWeapons(atkUnit, weaponList)
        : weaponList;
      if (!effectiveList.length) return;
      const isDamaged = Boolean(atkUnit.damagedAt && startAtkModels === 1 && atkState.woundedModelHp <= atkUnit.damagedAt);
      const localOpts = {
        attacker: buildSideOptions(atkUnit, atkBaseOpts, isDamaged, round === 1, isEngaged),
        defender: defBaseOpts
      };
      const baseModelsForWeapons = Math.max(1, Number(atkUnit.models) || startAtkModels || 1);
      // Strictly allocate weapons ONLY to currently alive models — dead models NEVER roll!
      const allocated = allocateWeaponsForSurvivors(effectiveList, baseModelsForWeapons, startAtkModels, atkState.survivingModels);
      for (const { weapon: w, count: scaledCount } of allocated) {
        if (defState.survivingModels <= 0 || atkState.survivingModels <= 0) break;
        const scaledW = scaledCount === w.count ? w : { ...w, count: scaledCount };
        const eff = computeEffectiveWeapon(scaledW, atkUnit, defUnit, phase, defState.survivingModels, localOpts);
        const res = resolveWeaponInstance(eff, defState, rng, recordTimeline);
        // Apply 11th Ed [HAZARDOUS] self-casualties immediately (06.03: 1 MW, or 3 MW Monster/Vehicle)
        const hazardSlain = res.hazardFails > 0
          ? applyHazardousSelfCasualties(atkUnit, atkState, effAtkDef, res.hazardFails, rng)
          : 0;
        if (recordTimeline) {
          const ev = makeLiveWeaponEvent(round, phase, side, atkUnit, defUnit, eff, res, stateA, stateB, maxHpA, maxHpB, startModelsA, startModelsB);
          if (isDamaged) ev.modifiers.unshift('DAMAGED -1 HIT');
          if (phase === 'shooting' && isEngaged) {
            const isCQ = (w.abilities || []).some((a) => a.id === 'CLOSE-QUARTERS' || a.id === 'PISTOL');
            ev.modifiers.unshift(isCQ ? 'CLOSE-QUARTERS' : 'ENGAGED -1 HIT');
          }
          if (extraTag) ev.modifiers.unshift(extraTag);
          if (hazardSlain > 0) ev.modifiers.push(`⚠ ${hazardSlain} HAZARD SLAIN`);
          events.push(ev);
        }
      }
    };

    const defOptsForA = {
      models: startModelsA,
      inCover: Boolean(atkOptsA.inCover),
      stealth: Boolean(atkOptsA.stealth),
      fnp: atkOptsA.fnp || null,
      armorOfContempt: Boolean(atkOptsA.armorOfContempt),
      activeAbilities: atkOptsA.activeAbilities || {},
      enhancements: (atkOptsA.enhancements || []).filter((e) => e.role === 'defender' || e.role === 'both')
    };
    const atkOptsForB = {
      withinHalfRange: true,
      charged: true,
      lethalMode: 'optimal',
      activeAbilities: defOptsB.activeAbilities || {},
      enhancements: (defOptsB.enhancements || []).filter((e) => e.role === 'attacker' || e.role === 'both')
    };

    const firstSide = options.firstSide === 'B' ? 'B' : 'A';
    const sideConfigs = {
      A: { side: 'A', unit: unitA, state: stateA, shoot: shootA, fight: fightA, startModels: startModelsA, atkOpts: atkOptsA, defOpts: defOptsForA, effDef: effDefA, maxW: effDefA.W },
      B: { side: 'B', unit: unitB, state: stateB, shoot: shootB, fight: fightB, startModels: startModelsB, atkOpts: atkOptsForB, defOpts: defOptsB, effDef: effDefB, maxW: effDefB.W }
    };
    const first = sideConfigs[firstSide];
    const second = sideConfigs[firstSide === 'A' ? 'B' : 'A'];
    let isEngaged = meleeOnly;

    while (rounds < maxRounds && stateA.survivingModels > 0 && stateB.survivingModels > 0) {
      rounds++;
      // Shooting Phase (Round 1: unengaged normal shooting; Round 2+: official 11th Ed 10.06 Engaged Close-Quarters Shooting!)
      if (!meleeOnly) {
        const secBeforeShoot1 = second.state.survivingModels;
        fireSide(rounds, 'shooting', first.side, first.unit, second.unit, first.state, second.state, first.shoot, first.startModels, first.atkOpts, second.defOpts, first.effDef, isEngaged, null);
        const secSlainShoot = secBeforeShoot1 - second.state.survivingModels;
        // Shoot-on-Death (e.g. Hellblasters "For the Chapter! 3+", Leman Russ Commander "2+")
        if (secSlainShoot > 0 && first.state.survivingModels > 0) {
          const sodT = getOnDeathThreshold(second.unit, second.atkOpts, second.defOpts, 'shoot', options);
          const sodPassed = rollOnDeathSurvivors(secSlainShoot, sodT, rng);
          if (sodPassed > 0 && second.shoot.length > 0) {
            const tempSod = { survivingModels: sodPassed, woundedModelHp: 1, maxW: second.maxW };
            const beforeLen = events.length;
            fireSide(rounds, 'shooting', second.side, second.unit, first.unit, tempSod, first.state, second.shoot, second.startModels, second.atkOpts, first.defOpts, second.effDef, isEngaged, null);
            if (recordTimeline) {
              const lbl = sodT === 1 ? `SHOOT ON DEATH (${sodPassed})` : `SHOOT ON DEATH ${sodT}+ (${sodPassed}/${secSlainShoot})`;
              for (let k = beforeLen; k < events.length; k++) events[k].modifiers.unshift(lbl);
            }
          }
        }
        if (second.state.survivingModels <= 0 || first.state.survivingModels <= 0) break;

        const firstBeforeShoot2 = first.state.survivingModels;
        fireSide(rounds, 'shooting', second.side, second.unit, first.unit, second.state, first.state, second.shoot, second.startModels, second.atkOpts, first.defOpts, second.effDef, isEngaged, null);
        const firstSlainShoot = firstBeforeShoot2 - first.state.survivingModels;
        if (firstSlainShoot > 0 && second.state.survivingModels > 0) {
          const sodT = getOnDeathThreshold(first.unit, first.atkOpts, first.defOpts, 'shoot', options);
          const sodPassed = rollOnDeathSurvivors(firstSlainShoot, sodT, rng);
          if (sodPassed > 0 && first.shoot.length > 0) {
            const tempSod = { survivingModels: sodPassed, woundedModelHp: 1, maxW: first.maxW };
            const beforeLen = events.length;
            fireSide(rounds, 'shooting', first.side, first.unit, second.unit, tempSod, second.state, first.shoot, first.startModels, first.atkOpts, second.defOpts, first.effDef, isEngaged, null);
            if (recordTimeline) {
              const lbl = sodT === 1 ? `SHOOT ON DEATH (${sodPassed})` : `SHOOT ON DEATH ${sodT}+ (${sodPassed}/${firstSlainShoot})`;
              for (let k = beforeLen; k < events.length; k++) events[k].modifiers.unshift(lbl);
            }
          }
        }
        if (first.state.survivingModels <= 0 || second.state.survivingModels <= 0) break;
      }

      // Fight Phase (units are now Engaged in Melee for this Fight Phase and subsequent rounds!)
      isEngaged = true;

      // Official 11th Ed Fight Order (Sec. 24.13 Fights First vs Charge Bonus):
      // Round 1: `first` charged (has Fights First from Charge Bonus).
      // Round 2+ (ongoing melee, neither charged): if ONLY `second` has Fights First, `second` strikes first!
      const firstHasFF = unitHasFightsFirst(first.unit, first.atkOpts, first.defOpts);
      const secondHasFF = unitHasFightsFirst(second.unit, second.atkOpts, second.defOpts);
      const fightFirst = (rounds > 1 && secondHasFF && !firstHasFF) ? second : first;
      const fightSecond = fightFirst === first ? second : first;
      const ffTag = (rounds > 1 && fightFirst === second && secondHasFF) ? 'FIGHTS FIRST' : null;

      const secondAliveBeforeMelee = fightSecond.state.survivingModels;
      fireSide(rounds, 'fighting', fightFirst.side, fightFirst.unit, fightSecond.unit, fightFirst.state, fightSecond.state, fightFirst.fight, fightFirst.startModels, fightFirst.atkOpts, fightSecond.defOpts, fightFirst.effDef, true, ffTag);
      const secondSlainInMelee = secondAliveBeforeMelee - fightSecond.state.survivingModels;

      let fodPassed = 0;
      let fodThresh = null;
      if (secondSlainInMelee > 0 && fightFirst.state.survivingModels > 0) {
        fodThresh = getOnDeathThreshold(fightSecond.unit, fightSecond.atkOpts, fightSecond.defOpts, 'fight', options);
        fodPassed = rollOnDeathSurvivors(secondSlainInMelee, fodThresh, rng);
      }

      const totalFightBackModels = fightSecond.state.survivingModels + fodPassed;
      if (totalFightBackModels > 0 && fightFirst.state.survivingModels > 0) {
        if (fodPassed > 0) {
          // Surviving models + ONLY the dying models that passed their Fight-on-Death roll strike back!
          const tempFightState = {
            survivingModels: totalFightBackModels,
            woundedModelHp: fightSecond.state.survivingModels > 0 ? fightSecond.state.woundedModelHp : 1,
            maxW: fightSecond.maxW
          };
          const beforeLen = events.length;
          fireSide(rounds, 'fighting', fightSecond.side, fightSecond.unit, fightFirst.unit, tempFightState, fightFirst.state, fightSecond.fight, fightSecond.startModels, fightSecond.atkOpts, fightFirst.defOpts, fightSecond.effDef, true, null);
          if (recordTimeline) {
            const lbl = fodThresh === 1
              ? `FIGHT ON DEATH (${fodPassed})`
              : `FIGHT ON DEATH ${fodThresh}+ (${fodPassed}/${secondSlainInMelee})`;
            for (let k = beforeLen; k < events.length; k++) events[k].modifiers.unshift(lbl);
          }
        } else {
          fireSide(rounds, 'fighting', fightSecond.side, fightSecond.unit, fightFirst.unit, fightSecond.state, fightFirst.state, fightSecond.fight, fightSecond.startModels, fightSecond.atkOpts, fightFirst.defOpts, fightSecond.effDef, true, null);
        }
      }
    }

    const remHpA = stateA.survivingModels > 0 ? (stateA.survivingModels - 1) * effDefA.W + stateA.woundedModelHp : 0;
    const remHpB = stateB.survivingModels > 0 ? (stateB.survivingModels - 1) * effDefB.W + stateB.woundedModelHp : 0;

    let winner = 'draw';
    if (remHpA > 0 && remHpB === 0) winner = 'A';
    else if (remHpB > 0 && remHpA === 0) winner = 'B';
    else if (remHpA > 0 && remHpB > 0) {
      const pctA = remHpA / maxHpA, pctB = remHpB / maxHpB;
      if (Math.abs(pctA - pctB) < 0.001) winner = 'draw';
      else winner = pctA > pctB ? 'A' : 'B';
    }

    return {
      winner,
      firstSide,
      meleeOnly,
      rounds,
      remHpA,
      maxHpA,
      remModelsA: stateA.survivingModels,
      startModelsA,
      unitWA: effDefA.W,
      remHpB,
      maxHpB,
      remModelsB: stateB.survivingModels,
      startModelsB,
      unitWB: effDefB.W,
      events
    };
  }

  function simulateDuel(config) {
    const { attacker, defender, mode = 'duel', options = {}, trials = 12000, seed = null } = config;
    const duelOpts = (mode === 'melee-duel' || options.meleeOnly) ? { ...options, meleeOnly: true } : options;
    const rng = createRng(seed);
    let winA = 0, winB = 0, draw = 0, sumRounds = 0, sumRemA = 0, sumRemB = 0;

    for (let t = 0; t < trials; t++) {
      const res = runSingleDuel(attacker, defender, duelOpts, rng, false);
      if (res.winner === 'A') winA++;
      else if (res.winner === 'B') winB++;
      else draw++;
      sumRounds += res.rounds;
      sumRemA += res.remHpA;
      sumRemB += res.remHpB;
    }

    return {
      trials,
      firstSide: duelOpts.firstSide === 'B' ? 'B' : 'A',
      meleeOnly: Boolean(duelOpts.meleeOnly),
      winAProb: winA / trials,
      winBProb: winB / trials,
      drawProb: draw / trials,
      avgRounds: sumRounds / trials,
      avgRemHpA: sumRemA / trials,
      avgRemHpB: sumRemB / trials
    };
  }

  function rollLiveTimeline(config) {
    const { attacker, defender, mode = 'both', options = {} } = config;
    const rng = Math.random;

    if (mode === 'duel' || mode === 'melee-duel') {
      const duelOpts = mode === 'melee-duel' ? { ...options, meleeOnly: true } : options;
      return runSingleDuel(attacker, defender, duelOpts, rng, true);
    }

    // One-way volley timeline (Shooting, Fighting, or Shoot -> Fight) with identical event schema!
    const atkOpts = options.attacker || {};
    const defOpts = options.defender || {};
    const effDefA = computeEffectiveDefender(attacker, 'shooting', {
      models: atkOpts.models !== undefined ? atkOpts.models : attacker.models,
      inCover: Boolean(atkOpts.inCover),
      stealth: Boolean(atkOpts.stealth),
      fnp: atkOpts.fnp || null,
      armorOfContempt: Boolean(atkOpts.armorOfContempt),
      activeAbilities: atkOpts.activeAbilities || {},
      enhancements: (atkOpts.enhancements || []).filter((e) => e.role === 'defender' || e.role === 'both')
    });
    const effDefB = computeEffectiveDefender(defender, 'shooting', defOpts);

    const startModelsA = effDefA.models;
    const startModelsB = effDefB.models;
    const maxHpA = startModelsA * effDefA.W;
    const maxHpB = (startModelsB - 1) * effDefB.W + effDefB.woundedFirstModelHp;

    const stateA = { survivingModels: startModelsA, woundedModelHp: effDefA.W, maxW: effDefA.W };
    const stateB = { survivingModels: startModelsB, woundedModelHp: effDefB.woundedFirstModelHp, maxW: effDefB.W };
    const events = [];

    const shootWeapons = (mode === 'shooting' || mode === 'both') ? getActiveWeaponsForPhase(attacker, 'shooting') : [];
    const fightWeapons = (mode === 'fighting' || mode === 'both') ? getActiveWeaponsForPhase(attacker, 'fighting') : [];

    for (const w of shootWeapons) {
      if (stateB.survivingModels <= 0 || stateA.survivingModels <= 0) break;
      const eff = computeEffectiveWeapon(w, attacker, defender, 'shooting', startModelsB, options);
      const res = resolveWeaponInstance(eff, stateB, rng, true);
      const hazardSlain = res.hazardFails > 0
        ? applyHazardousSelfCasualties(attacker, stateA, effDefA, res.hazardFails, rng)
        : 0;
      const ev = makeLiveWeaponEvent(1, 'shooting', 'A', attacker, defender, eff, res, stateA, stateB, maxHpA, maxHpB, startModelsA, startModelsB);
      if (hazardSlain > 0) ev.modifiers.push(`⚠ ${hazardSlain} HAZARD SLAIN`);
      events.push(ev);
    }

    // Optional Charge event in Shoot -> Fight (only if BOTH attacker & defender still have surviving models!)
    let chargeSucceeded = true;
    const chargeOpts = options.charge || { enabled: false, distance: 7, reroll: false };
    if (mode === 'both' && chargeOpts.enabled && stateB.survivingModels > 0 && stateA.survivingModels > 0) {
      const d1 = rollD(6, rng), d2 = rollD(6, rng);
      let finalTotal = d1 + d2;
      const target = Math.max(2, Math.min(12, Number(chargeOpts.distance) || 7));
      let rerolled = null;
      if (finalTotal < target && chargeOpts.reroll) {
        const r1 = rollD(6, rng), r2 = rollD(6, rng);
        rerolled = { d1: r1, d2: r2, total: r1 + r2 };
        finalTotal = r1 + r2;
      }
      chargeSucceeded = finalTotal >= target;
      const totalHpA = stateA.survivingModels > 0 ? (stateA.survivingModels - 1) * stateA.maxW + stateA.woundedModelHp : 0;
      const totalHpB = (stateB.survivingModels - 1) * stateB.maxW + stateB.woundedModelHp;
      events.push({
        round: 1, phase: 'charge', side: 'A',
        attackerName: attacker.name, defenderName: defender.name,
        weaponName: `Charge Roll (Need ${target}")`,
        modifiers: chargeSucceeded ? ['CHARGE SUCCEEDED'] : ['CHARGE FAILED'],
        steps: [{
          label: `CHARGE ${target}+`,
          kind: 'hit',
          dice: [
            { face: d1, outcome: chargeSucceeded ? 'success' : 'fail', badges: [] },
            { face: d2, outcome: chargeSucceeded ? 'success' : 'fail', badges: [] }
          ]
        }],
        chargeSucceeded,
        damageDealt: 0, modelsSlain: 0, hazardFails: 0,
        snapshotA: { hp: totalHpA, maxHp: maxHpA, models: stateA.survivingModels, maxModels: startModelsA, woundedHp: stateA.woundedModelHp, unitW: stateA.maxW },
        snapshotB: { hp: totalHpB, maxHp: maxHpB, models: stateB.survivingModels, maxModels: startModelsB, woundedHp: stateB.woundedModelHp, unitW: stateB.maxW }
      });
    }

    if (fightWeapons.length > 0 && stateB.survivingModels > 0 && stateA.survivingModels > 0 && chargeSucceeded) {
      const survivingAtFight = stateB.survivingModels;
      // Only surviving attacking models fight (any self-slain [HAZARDOUS] models are excluded!)
      const allocatedFight = allocateWeaponsForSurvivors(fightWeapons, attacker.models, startModelsA, stateA.survivingModels);
      for (const { weapon: w, count: scaledCount } of allocatedFight) {
        if (stateB.survivingModels <= 0 || stateA.survivingModels <= 0) break;
        const scaledW = scaledCount === w.count ? w : { ...w, count: scaledCount };
        const eff = computeEffectiveWeapon(scaledW, attacker, defender, 'fighting', survivingAtFight, options);
        const res = resolveWeaponInstance(eff, stateB, rng, true);
        const hazardSlain = res.hazardFails > 0
          ? applyHazardousSelfCasualties(attacker, stateA, effDefA, res.hazardFails, rng)
          : 0;
        const ev = makeLiveWeaponEvent(1, 'fighting', 'A', attacker, defender, eff, res, stateA, stateB, maxHpA, maxHpB, startModelsA, startModelsB);
        if (hazardSlain > 0) ev.modifiers.push(`⚠ ${hazardSlain} HAZARD SLAIN`);
        events.push(ev);
      }
    }

    const remHpA = stateA.survivingModels > 0 ? (stateA.survivingModels - 1) * effDefA.W + stateA.woundedModelHp : 0;
    const remHpB = stateB.survivingModels > 0 ? (stateB.survivingModels - 1) * effDefB.W + stateB.woundedModelHp : 0;
    return {
      winner: remHpB === 0 ? 'A' : 'ongoing',
      firstSide: 'A',
      rounds: 1,
      remHpA, maxHpA, remModelsA: stateA.survivingModels, startModelsA, unitWA: effDefA.W,
      remHpB, maxHpB, remModelsB: stateB.survivingModels, startModelsB, unitWB: effDefB.W,
      events
    };
  }

  return {
    parseDiceExpr,
    avgDiceExpr,
    minDiceExpr,
    maxDiceExpr,
    rollDiceExpr,
    createRng,
    checkKeywordCondition,
    woundTargetNeeded,
    computeEffectiveDefender,
    computeEffectiveWeapon,
    simulateCombat,
    rollLiveCombat,
    simulateDuel,
    rollLiveTimeline,
    scaleWeaponCountForSurvivors,
    allocateWeaponsForSurvivors,
    filterEngagedShootingWeapons
  };
}));
