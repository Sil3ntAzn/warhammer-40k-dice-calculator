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
  // 0. LIVE CORE RULES / DAY-0 ERRATA OVERRIDES (Default = Official 11th Ed)
  // =========================================================================
  const DEFAULT_CORE_RULE_OVERRIDES = {
    coverMode: 'bs-1',               // 'bs-1' (11th Ed Sec. 13.08) | 'save+1' (Errata/Legacy +1 Armor Save)
    stealthBlocksIgnoresCover: true, // true (11th Ed Sec. 24.18) | false
    devWoundsSpillover: false,       // false (11th Ed Sec. 24.10: max 1 model) | true (spill over)
    hazardousFailMax: 2,             // 2 (11th Ed Sec. 06.03: fails on 1-2) | 1 (fails on 1 only)
    hazardousNonVehMw: 1,            // 1 (11th Ed: 1 MW Infantry / 3 MW Monster/Vehicle) | 3 (3 MW all)
    overwatchHitOn: 6,               // 6 (11th Ed: Unmodified 6+) | 5 (Unmodified 5+)
    indirectUnspottedMin: 6          // 6 (11th Ed Sec. 10.07: 1-5 fail unspotted) | 4 (1-3 fail)
  };
  let _runtimeRuleOverrides = {};

  function getActiveCoreRuleOverrides(optOverrides) {
    const remote = (typeof self !== 'undefined' && self.W40K_LIVE_ERRATA && self.W40K_LIVE_ERRATA.CORE_RULE_OVERRIDES)
      ? self.W40K_LIVE_ERRATA.CORE_RULE_OVERRIDES
      : null;
    return Object.assign({}, DEFAULT_CORE_RULE_OVERRIDES, remote || {}, _runtimeRuleOverrides || {}, optOverrides || {});
  }

  function setCoreRuleOverrides(next) {
    _runtimeRuleOverrides = (next && typeof next === 'object') ? Object.assign({}, next) : {};
    return getActiveCoreRuleOverrides();
  }

  function simulateCombatWithRules(config, ruleOverrides) {
    const previous = _runtimeRuleOverrides;
    try {
      _runtimeRuleOverrides = ruleOverrides;
      return simulateCombat(config);
    } finally {
      _runtimeRuleOverrides = previous;
    }
  }

  function countActiveRuleOverrides(optOverrides) {
    const cur = getActiveCoreRuleOverrides(optOverrides);
    let n = 0;
    for (const k of Object.keys(DEFAULT_CORE_RULE_OVERRIDES)) {
      if (cur[k] !== DEFAULT_CORE_RULE_OVERRIDES[k]) n++;
    }
    return n;
  }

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
    const arr = Array.isArray(requiredArr) ? requiredArr : String(requiredArr).split(/[|/,]+/).filter(Boolean);
    if (!arr.length) return true;
    const kw = normalizeKeywords(targetKeywords);
    return arr.some((r) => kw.includes(String(r).trim().toUpperCase()));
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
  // 2B. EITHER/OR CHOICE STRATAGEMS & OPTIONAL / CHARGE-MW UNIT ABILITIES (v5.7.0)
  // =========================================================================
  function parseCombatEffectFragment(rawText, defaultPhase) {
    const txt = String(rawText || '').replace(/\s+/g, ' ').trim();
    if (!txt) return null;
    const effect = {};
    const grantAbilities = [];
    const seenGrant = new Set();
    let role = 'attacker';
    let phase = defaultPhase || 'both';
    let extraCp = 0;

    if (/\+\s*1\s*cp\b/i.test(txt)) extraCp = 1;
    if (/\bmelee\s+(?:weapons?|attacks?)\b/i.test(txt) && !/\branged\s+(?:weapons?|attacks?)\b/i.test(txt)) phase = 'fighting';
    else if (/\branged\s+(?:weapons?|attacks?)\b/i.test(txt) && !/\bmelee\s+(?:weapons?|attacks?)\b/i.test(txt)) phase = 'shooting';

    const pushGrant = (id, val, cond) => {
      const k = `${id}|${val || ''}|${cond || ''}`;
      if (seenGrant.has(k)) return;
      seenGrant.add(k);
      const o = { id };
      if (val !== undefined && val !== null && val !== '') o.value = val;
      if (cond) o.condition = cond;
      grantAbilities.push(o);
    };

    // Bracketed weapon abilities (including optional ": Monster/Vehicle" conditions!)
    for (const m of txt.matchAll(/\[([^\]]+)\]/g)) {
      const inner = m[1].trim();
      const [mainRaw, condRaw] = inner.split(':').map((s) => s.trim());
      const up = mainRaw.toUpperCase();
      const cond = condRaw || undefined;
      if (/^LETHAL\s+HITS?$/.test(up)) pushGrant('LETHAL HITS', undefined, cond);
      else if (/^SUSTAIN(?:ED|DED)\s+HITS?(?:\s+(D3|D6|\d+))?$/.test(up)) {
        const vm = up.match(/(D3|D6|\d+)$/);
        pushGrant('SUSTAINED HITS', vm ? (/^\d+$/.test(vm[1]) ? Number(vm[1]) : vm[1]) : 1, cond);
      } else if (/^DEVASTATING\s+WOUNDS?$/.test(up)) pushGrant('DEVASTATING WOUNDS', undefined, cond);
      else if (/^IGNORES?\s+COVER$/.test(up)) pushGrant('IGNORES COVER', undefined, cond);
      else if (/^LANCE$/.test(up)) pushGrant('LANCE', undefined, cond);
      else if (/^PRECISION$/.test(up)) pushGrant('PRECISION', undefined, cond);
      else if (/^TWIN[- ]LINKED$/.test(up)) pushGrant('TWIN-LINKED', undefined, cond);
      else if (/^HAZARDOUS$/.test(up)) pushGrant('HAZARDOUS', undefined, cond);
      else if (/^ASSAULT$/.test(up)) pushGrant('ASSAULT', undefined, cond);
      else if (/^HEAVY$/.test(up)) pushGrant('HEAVY', undefined, cond);
      else if (/^RAPID\s+FIRE(?:\s+(\d+|D\d+))?$/.test(up)) {
        const vm = up.match(/(\d+|D\d+)$/);
        pushGrant('RAPID FIRE', vm ? (/^\d+$/.test(vm[1]) ? Number(vm[1]) : vm[1]) : 1, cond);
      } else if (/^CLEAVE(?:\s+(\d+|D\d+))?$/.test(up)) {
        const vm = up.match(/(\d+|D\d+)$/);
        pushGrant('CLEAVE', vm ? (/^\d+$/.test(vm[1]) ? Number(vm[1]) : vm[1]) : 1, cond);
      } else if (/^ANTI-(.+?)\s+(\d)\+?$/.test(up)) {
        const am = up.match(/^ANTI-(.+?)\s+(\d)\+?$/);
        const k = `ANTI|${am[1].trim()}|${am[2]}`;
        if (!seenGrant.has(k)) {
          seenGrant.add(k);
          grantAbilities.push({ id: 'ANTI', keyword: am[1].trim(), value: Number(am[2]) });
        }
      }
    }
    if (grantAbilities.length) effect.grantAbilities = grantAbilities;

    // Target keyword conditions on the clause itself
    if (/\b(?:target|targeting|targets)\s+(?:a|an)\s+(?:enemy\s+)?monster\s*(?:\/|\bor\b)\s*vehicle\b|\bmonster\s*\/\s*vehicle\s+unit\b/i.test(txt)) {
      if (!grantAbilities.some((g) => g.condition)) effect.targetKeyword = ['MONSTER', 'VEHICLE'];
    } else if (/\b(?:target|targeting|targets)\s+(?:a|an)\s+(?:enemy\s+)?infantry\s*(?:\/|\bor\b)\s*swarm\b/i.test(txt)) {
      if (!grantAbilities.some((g) => g.condition)) effect.targetKeyword = ['INFANTRY', 'SWARM'];
    } else if (/\b(?:target|targeting|targets)\s+(?:a|an)\s+(?:enemy\s+)?infantry\s*(?:\/|\bor\b)\s*mounted\b/i.test(txt)) {
      if (!grantAbilities.some((g) => g.condition)) effect.targetKeyword = ['INFANTRY', 'MOUNTED'];
    } else if (/\b(?:target|targeting|targets)\s+(?:a|an)\s+(?:enemy\s+)?character\s+unit\b|\bcontract:\s*one\s+character\s+unit\b/i.test(txt)) {
      if (!grantAbilities.some((g) => g.condition)) effect.targetKeyword = ['CHARACTER'];
    } else if (/\b(?:target|targeting|targets)\s+(?:a|an)\s+(?:enemy\s+)?psyker\s+unit\b/i.test(txt)) {
      if (!grantAbilities.some((g) => g.condition)) effect.targetKeyword = ['PSYKER'];
    } else if (/\bnon-monster\s*\/\s*vehicle\b/i.test(txt)) {
      if (!grantAbilities.some((g) => g.condition)) effect.excludeTargetKeyword = ['MONSTER', 'VEHICLE'];
    }

    // Target-unit debuffs (e.g. Madcap Meks / Siege Regiment Incendiary Bombardment "cannot have the benefit of cover", Madcap Meks "has -1 T")
    if (/\b(?:the\s+target\s+unit|enemy\s+units?|scattered|that\s+unit)\b[^.]{0,80}\bcannot\s+have\s+the\s+benefit\s+of\s+cover\b/i.test(txt)) {
      pushGrant('IGNORES COVER', undefined, null);
      effect.grantAbilities = grantAbilities;
      phase = 'shooting';
    }
    const mTgtT = txt.match(/\bthe\s+target\s+unit\s+has\s+-(\d+)\s*T\b/i);
    if (mTgtT) {
      effect.targetToughnessMod = -Number(mTgtT[1]);
    }

    // Attacks / Strength / AP / Damage / BS / WS modifiers
    const mSetA = txt.match(/attacks\s+characteristic\s+of\s+(\d+)\b/i);
    if (mSetA) effect.setAttacks = Number(mSetA[1]);
    const mAddAS = txt.match(/add\s+(\d+)\s+to\s+the\s+(?:attacks\s+and\s+strength|strength\s+and\s+attacks)\s+characteristics?/i);
    if (mAddAS) {
      effect.attacksMod = Number(mAddAS[1]);
      effect.strengthMod = Number(mAddAS[1]);
    }
    const mAddA = txt.match(/(?:\+\s*(\d+)\s*A\b|improve\s+the\s+attacks\s+characteristic[^.]{0,60}\bby\s+(\d+)|add\s+(\d+)\s+to\s+the\s+attacks\s+characteristic)/i);
    if (mAddA && !effect.attacksMod) effect.attacksMod = Number(mAddA[1] || mAddA[2] || mAddA[3]);
    const mAddS = txt.match(/(?:\+\s*(\d+)\s*S\b|improve\s+the\s+strength\s+characteristic[^.]{0,50}\bby\s+(\d+)|add\s+(\d+)\s+to\s+the\s+strength\s+characteristic)/i);
    if (mAddS && !effect.strengthMod) effect.strengthMod = Number(mAddS[1] || mAddS[2] || mAddS[3]);
    if (/(?:\+\s*1\s*AP\b|\+\s*1\s*S\s*,\s*AP\b|improve\s+the\s+(?:armour\s+penetration|ap)\s+characteristic[^.]{0,50}\bby\s+1)/i.test(txt)) {
      effect.apMod = -1;
    } else if (/(?:\+\s*2\s*AP\b|improve\s+the\s+(?:armour\s+penetration|ap)\s+characteristic[^.]{0,50}\bby\s+2)/i.test(txt)) {
      effect.apMod = -2;
    }
    const mAddD = txt.match(/(?:\+\s*(\d+)\s*D\b|add\s+(\d+)\s+to\s+the\s+damage\s+characteristic)/i);
    if (mAddD) effect.damageMod = Number(mAddD[1] || mAddD[2]);

    if (/improve\s+the\s+ballistic\s+skill\s+characteristic[^.]{0,95}\bby\s+1/i.test(txt)) {
      effect.bsImprove = 1;
      phase = 'shooting';
    }
    if (/improve\s+the\s+weapon\s+skill\s+characteristic[^.]{0,95}\bby\s+1/i.test(txt)) {
      effect.wsImprove = 1;
      phase = 'fighting';
    }

    // Defensive effects (exact property names matched by applyDefEffect!)
    const isDefTarget = /\b(?:attacks?\s+(?:that\s+)?targets?|targeting)\s+(?:this|your)\s+(?:unit|model)\b/i.test(txt);
    if (isDefTarget && /(?:-1\s+to\s+wound|subtract\s+1\s+from\s+the\s+wound\s+roll)/i.test(txt)) {
      role = 'defender';
      if (/s\s+greater\s+than|strength\s+characteristic\s+is\s+greater\s+than/i.test(txt)) effect.defMinus1WoundIfSGreaterT = true;
      else effect.minusOneToWound = true;
    } else if (isDefTarget && /(?:-1\s+to\s+hit|subtract\s+1\s+from\s+the\s+hit\s+roll)/i.test(txt)) {
      role = 'defender';
      effect.defHitPenalty = -1;
    } else {
      if (/(?:\+1\s+to\s+hit|add\s+1\s+to\s+the\s+hit\s+roll)/i.test(txt)) effect.hitMod = 1;
      if (/(?:\+1\s+to\s+wound|add\s+1\s+to\s+the\s+wound\s+roll)/i.test(txt)) effect.woundMod = 1;
    }

    if (/improve\s+the\s+save\s+characteristic[^.]{0,50}\bby\s+1/i.test(txt)) {
      role = 'defender';
      effect.saveMod = 1;
    }
    const mInv = txt.match(/\b([2-6])\+?\s*(?:insv|invulnerable\s+save)\b/i);
    if (mInv && !/\bthe\s+target\s+unit\s+has\s+[2-6]\+/i.test(txt)) {
      role = 'defender';
      effect.grantInv = Number(mInv[1]);
    }
    const mAddT = txt.match(/(?:\+\s*(\d+)\s*T\b|(?:add|improve)\s+(?:(\d+)\s+to\s+the\s+toughness\s+characteristic|the\s+toughness\s+characteristic[^.]{0,60}\bby\s+(\d+)))/i);
    if (mAddT) {
      role = 'defender';
      effect.toughnessMod = Number(mAddT[1] || mAddT[2] || mAddT[3]);
    }
    const mFnp = txt.match(/\bfeel\s+no\s+pain\s+([2-6])\+/i);
    if (mFnp) {
      role = 'defender';
      const fv = Number(mFnp[1]);
      const hasMwScope = /\bagainst\b[^.]{0,60}\bmortal\s+wounds?\b|\bmortal\s+wounds?\b[^.]{0,40}\bfeel\s+no\s+pain\b/i.test(txt);
      const hasPsyScope = /\bagainst\b[^.]{0,60}\bpsychic\s+attacks?\b|\bpsychic\s+attacks?\b[^.]{0,40}\bfeel\s+no\s+pain\b/i.test(txt);
      if (hasMwScope || hasPsyScope) {
        if (hasMwScope) effect.grantFnpMortal = fv;
        if (hasPsyScope) effect.grantFnpPsychic = fv;
      } else {
        effect.grantFnp = fv;
      }
    }
    if (/\bstealth\b/i.test(txt) && !/\b(?:loses?|cannot|ignore|excluding)\s+(?:the\s+)?stealth\b/i.test(txt)) {
      role = 'defender';
      effect.grantStealth = true;
    }
    const mOnDeath = txt.match(/destroyed[^.]{0,80}?roll\s+one\s+d6[:.;]?\s*on\s+a\s+([2-6])\+,[^.]{0,140}?(shoot\s+or\s+fight|fight\s+or\s+shoot|fight|shoot)/i);
    if (mOnDeath && !/another\s+friendly/i.test(txt)) {
      const thresh = Number(mOnDeath[1]);
      const kind = mOnDeath[2].toLowerCase();
      role = 'defender';
      if (kind.includes('shoot') && kind.includes('fight')) {
        phase = 'both';
        effect.shootOnDeathOn = thresh;
        effect.fightOnDeathOn = thresh;
      } else if (kind.includes('shoot')) {
        phase = 'shooting';
        effect.shootOnDeathOn = thresh;
      } else {
        phase = 'fighting';
        effect.fightOnDeathOn = thresh;
      }
    }
    if (Object.keys(effect).length > 0 && role === 'attacker' && /\b(?:with\s+a\s+psychic\s+weapon|psychic\s+weapons?\s+equipped\s+by|for\s+psychic\s+attacks?)\b/i.test(txt) && !effect.grantFnpPsychic) {
      effect.psychicOnly = true;
    }

    // Re-rolls (handles combined phrasing like "re-roll hit rolls of 1 and wound rolls of 1" AND "re-roll a Hit roll of 1")
    if (/re-roll\s+(?:the\s+|a\s+|an\s+)?hit\s+rolls?\s+of\s+1/i.test(txt)) effect.hitReroll = 'ones';
    else if (/re-roll\s+(?:the\s+|a\s+|an\s+)?hit\s+rolls?/i.test(txt)) effect.hitReroll = 'failed';
    if (/re-roll[^.]{0,40}\bwound\s+rolls?\s+of\s+1/i.test(txt)) effect.woundReroll = 'ones';
    else if (/re-roll[^.]{0,40}\bwound\s+rolls?/i.test(txt)) effect.woundReroll = 'failed';

    // Crit hit threshold
    const mCrit = txt.match(/unmodified\s+hit\s+roll\s+of\s+([45])\+/i);
    if (mCrit) effect.critHitOn = Number(mCrit[1]);

    // Rapid Fire +1 / Cleave +1 upgrade wording ("already has [RAPID FIRE], +1 to the value")
    if (/already\s+has\s+\[rapid\s+fire\][^.]*\+1/i.test(txt)) {
      effect.grantAbilities = [{ id: 'RAPID FIRE', value: 2 }];
      phase = 'shooting';
    } else if (/already\s+has\s+\[cleave\][^.]*\+1/i.test(txt)) {
      effect.grantAbilities = [{ id: 'CLEAVE', value: 2 }];
      phase = 'fighting';
    }

    if (!Object.keys(effect).length) return null;

    // Build crisp human-readable summary pill
    const parts = [];
    for (const ga of (effect.grantAbilities || [])) {
      if (ga.id === 'ANTI') {
        parts.push(`[ANTI-${ga.keyword || ''} ${ga.value || 4}+]`);
        continue;
      }
      let s = ga.id;
      if (ga.value !== undefined) s += ` ${ga.value}`;
      if (ga.condition) s += `: ${ga.condition}`;
      parts.push(`[${s}]`);
    }
    if (effect.setAttacks) parts.push(`A = ${effect.setAttacks}`);
    if (effect.attacksMod) parts.push(`+${effect.attacksMod} A`);
    if (effect.strengthMod) parts.push(`+${effect.strengthMod} S`);
    if (effect.apMod) parts.push(`${effect.apMod} AP`);
    if (effect.damageMod) parts.push(`+${effect.damageMod} D`);
    if (effect.targetToughnessMod) parts.push(`${effect.targetToughnessMod} Target T`);
    if (effect.bsImprove) parts.push(`+${effect.bsImprove} BS`);
    if (effect.wsImprove) parts.push(`+${effect.wsImprove} WS`);
    if (effect.hitMod) parts.push(`+${effect.hitMod} Hit`);
    if (effect.woundMod) parts.push(`+${effect.woundMod} Wound`);
    if (effect.hitReroll === 'ones') parts.push('RR Hit 1s');
    else if (effect.hitReroll) parts.push('RR Hits');
    if (effect.woundReroll === 'ones') parts.push('RR Wound 1s');
    else if (effect.woundReroll) parts.push('RR Wounds');
    if (effect.critHitOn) parts.push(`Crit ${effect.critHitOn}+`);
    if (effect.saveMod) parts.push(`+${effect.saveMod} Save`);
    if (effect.grantInv) parts.push(`${effect.grantInv}++ Inv`);
    if (effect.toughnessMod) parts.push(`+${effect.toughnessMod} T`);
    if (effect.grantFnp) parts.push(`FNP ${effect.grantFnp}+`);
    if (effect.grantFnpMortal && effect.grantFnpPsychic && effect.grantFnpMortal === effect.grantFnpPsychic) {
      parts.push(`FNP ${effect.grantFnpMortal}+ vs Psychic/MW`);
    } else {
      if (effect.grantFnpMortal) parts.push(`FNP ${effect.grantFnpMortal}+ vs MW`);
      if (effect.grantFnpPsychic) parts.push(`FNP ${effect.grantFnpPsychic}+ vs Psychic`);
    }
    if (effect.grantStealth) parts.push('Stealth');
    if (effect.shootOnDeathOn && effect.fightOnDeathOn && effect.shootOnDeathOn === effect.fightOnDeathOn) {
      parts.push(`Shoot/Fight on Death ${effect.fightOnDeathOn}+`);
    } else {
      if (effect.shootOnDeathOn) parts.push(`Shoot on Death ${effect.shootOnDeathOn}+`);
      if (effect.fightOnDeathOn) parts.push(`Fight on Death ${effect.fightOnDeathOn}+`);
    }
    if (effect.defMinus1WoundIfSGreaterT) parts.push('-1 Wound (S>T)');
    else if (effect.minusOneToWound) parts.push('-1 Wound (All)');
    if (effect.defHitPenalty) parts.push('-1 Hit');
    if (effect.defHitPenaltyMelee) parts.push('-1 Hit (Melee)');
    if (effect.psychicOnly && parts.length && !parts.some((p) => /psychic/i.test(p))) parts.push('(Psychic)');

    let prefix = '';
    if (/\bif\s+(?:your\s+unit\s+is\s+)?entrenched\b/i.test(txt)) prefix = 'Entrenched: ';
    else if (/\bif\s+(?:the\s+)?assault\s+doctrine\b/i.test(txt)) prefix = 'Assault Doc: ';
    else if (/\bif\s+(?:the\s+)?devastator\s+doctrine\b/i.test(txt)) prefix = 'Devastator Doc: ';
    else if (/\bif\s+(?:your\s+unit\s+is\s+a\s+)?character\b/i.test(txt)) prefix = 'Character: ';
    else if (/\bif\s+(?:your\s+unit\s+has\s+)?mounted\b/i.test(txt)) prefix = 'Mounted: ';
    else if (/\bpsyker\s*\/\s*battle-shocked\b/i.test(txt)) prefix = 'vs Psyker/Shocked: ';
    else if (Array.isArray(effect.targetKeyword) && effect.targetKeyword.includes('PSYKER')) prefix = 'vs Psyker: ';
    else if (Array.isArray(effect.targetKeyword) && effect.targetKeyword.includes('MONSTER')) prefix = 'vs Mon/Veh: ';
    else if (Array.isArray(effect.targetKeyword) && effect.targetKeyword.includes('INFANTRY') && effect.targetKeyword.includes('MOUNTED')) prefix = 'vs Inf/Mtd: ';
    else if (Array.isArray(effect.targetKeyword) && effect.targetKeyword.includes('INFANTRY') && effect.targetKeyword.includes('SWARM')) prefix = 'vs Inf/Swarm: ';
    else if (Array.isArray(effect.targetKeyword) && effect.targetKeyword.includes('CHARACTER')) prefix = 'vs Char: ';
    else if (/\brapid\s+fire\s+weapons?\b/i.test(txt)) prefix = 'Rapid Fire: ';
    else if (/already\s+has\s+\[(?:rapid\s+fire|cleave)\]/i.test(txt)) prefix = 'Upgrade: ';

    const summary = `${prefix}${parts.join(', ')}${extraCp ? ' (+1CP)' : ''}`;
    return { effect, role, phase, summary, extraCp };
  }

  function extractChoicesFromProse(rawText, defaultPhase) {
    const text = String(rawText || '').trim();
    if (!text) return [];
    const out = [];
    const seenSig = new Set();
    const addChoice = (parsed, customLabel) => {
      if (!parsed || !parsed.effect || !Object.keys(parsed.effect).length) return;
      const sig = `${JSON.stringify(parsed.effect)}|${parsed.phase || 'both'}|${parsed.role || 'both'}|${parsed.extraCp || 0}`;
      if (seenSig.has(sig)) return;
      seenSig.add(sig);
      out.push({
        id: `opt-${out.length + 1}`,
        label: customLabel || parsed.summary,
        summary: parsed.summary,
        effect: parsed.effect,
        role: parsed.role,
        phase: parsed.phase,
        extraCp: parsed.extraCp || 0
      });
    };

    let basePhase = defaultPhase || 'both';
    const intro = text.split(/•|\n/)[0] || text;
    if (/\bmelee\s+(?:weapons?|attacks?)\b/i.test(intro) && !/\branged\s+(?:weapons?|attacks?)\b/i.test(intro)) basePhase = 'fighting';
    else if (/\branged\s+(?:weapons?|attacks?)\b/i.test(intro) && !/\bmelee\s+(?:weapons?|attacks?)\b/i.test(intro)) basePhase = 'shooting';

    // Pattern 1: Bulleted options ("• [lethal hits]. • Or: [Sustained Hits 1].")
    if (text.includes('•')) {
      const segs = text.split('•').slice(1).map((s) => s.trim()).filter(Boolean);
      const hasChoiceCue = /(?:^|\s)or:|select\s+(?:one|either)|choose\s+(?:one|either)|one\s+of\s+the\s+following/i.test(text);
      const introHasShoot = /\b(?:shooting\s+phase|ranged\s+(?:weapons?|attacks?))\b/i.test(intro);
      const introHasFight = /\b(?:fight\s+phase|selected\s+to\s+fight|melee\s+(?:weapons?|attacks?))\b/i.test(intro);
      const bulletIntroPhase = (introHasShoot && !introHasFight)
        ? 'shooting'
        : ((introHasFight && !introHasShoot) ? 'fighting' : (/until\s+the\s+start\s+of\s+your\s+next\s+turn|until\s+the\s+end\s+of\s+the\s+battle\s+round/i.test(text) ? 'both' : basePhase));
      if (hasChoiceCue && segs.length >= 2) {
        for (const seg of segs) {
          const segPhase = /\b(?:ranged\s+(?:weapons?|attacks?)|ballistic\s+skill|rapid\s+fire)\b/i.test(seg) && !/\bmelee\b/i.test(seg)
            ? 'shooting'
            : (/\b(?:melee\s+(?:weapons?|attacks?)|weapon\s+skill)\b/i.test(seg) && !/\branged\b/i.test(seg) ? 'fighting' : bulletIntroPhase);
          const parsed = parseCombatEffectFragment(seg, segPhase);
          if (parsed) addChoice(parsed);
        }
        if (out.length >= 2) return out;
        out.length = 0;
        seenSig.clear();
      }
    }

    // Pattern 2: Inline "+1CP | Or:" or "Or:" split without bullets (Hulking Brutes, Adaptive Instincts, etc.)
    if (/(?:\n|\.\s*|\+\s*1\s*cp\s*)or:/i.test(text)) {
      const segs = text.split(/(?:\n\s*(?:\+\s*1\s*cp\s*\n\s*)?|\.\s*)or:/i).map((s) => s.trim()).filter(Boolean);
      const hadPlus1Cp = /\+\s*1\s*cp\s*(?:\n|\s)*or:/i.test(text);
      if (segs.length >= 2) {
        segs.forEach((seg, idx) => {
          let cleanSeg = seg;
          if (idx === 0) {
            const brIdx = seg.indexOf('[');
            const searchSlice = brIdx >= 0 ? seg.slice(0, brIdx) : seg;
            const colIdx = searchSlice.lastIndexOf(':');
            if (colIdx >= 0) cleanSeg = seg.slice(colIdx + 1).trim() || seg;
          }
          const parsed = parseCombatEffectFragment((idx > 0 && hadPlus1Cp ? '+1CP ' : '') + cleanSeg, basePhase);
          if (parsed) addChoice(parsed);
        });
        if (out.length >= 2) return out;
        out.length = 0;
        seenSig.clear();
      }
    }

    // Pattern 3: "Select either the [A] or [B]" OR "select one of the following: ..." OR "select one protocol from those listed below"
    if (/(?:select\s+either|choose\s+(?:one|either)|select\s+one\s+of\s+the\s+following|select\s+one\s+protocol\s+from\s+those\s+listed\s+below)/i.test(text)) {
      const cleanForBrackets = text.replace(/\binstead\s+of\s+\[[^\]]+\]/gi, '');
      const brackets = [...cleanForBrackets.matchAll(/\[([^\]]+)\]/g)].map((m) => `[${m[1].trim()}]`);
      const uniqueBrackets = [...new Set(brackets.map((b) => b.toUpperCase()))];
      if (uniqueBrackets.length >= 2) {
        const allowTwoShrine = /select\s+two\s+of\s+the\s+following/i.test(text);
        for (const b of brackets) {
          const parsed = parseCombatEffectFragment(b, basePhase);
          if (parsed) addChoice(parsed);
        }
        if (allowTwoShrine && out.length >= 2 && out.length <= 4) {
          const baseList = out.slice();
          for (let i = 0; i < baseList.length; i++) {
            for (let j = i + 1; j < baseList.length; j++) {
              const merged = {
                effect: { grantAbilities: [...(baseList[i].effect.grantAbilities || []), ...(baseList[j].effect.grantAbilities || [])] },
                role: baseList[i].role,
                phase: baseList[i].phase,
                summary: `Shrine Token: ${baseList[i].summary} + ${baseList[j].summary}`,
                extraCp: 0
              };
              addChoice(merged);
            }
          }
        }
        if (out.length >= 2) return out;
        out.length = 0;
        seenSig.clear();
      }

      // Pattern 4A: Named stances ("Protector Protocol: ... Conqueror Protocol: ... Aegis Protocol: ..." or "Hero's Prowess: ... Villain's Doom: ...")
      const namedAll = [...text.matchAll(/(?:(?<=^)|(?<=[.:]\s*))([A-Z][A-Za-z'\- ]{2,28}):\s*([^:]+?\.)(?=\s*(?:[A-Z][A-Za-z'\- ]{2,28}:|$))/g)];
      const filteredNamed = namedAll.filter((m) => !/^(?:or|note|designer's note|when|target|effect|restrictions)$/i.test(m[1].trim()));
      if (filteredNamed.length >= 2) {
        for (const m of filteredNamed) {
          const stanceTitle = m[1].trim();
          const stanceBody = m[2].trim();
          const bodyPhase = /\branged\s+(?:weapons?|attacks?)\b/i.test(stanceBody) && !/\bmelee\b/i.test(stanceBody)
            ? 'shooting'
            : (/\bmelee\s+(?:weapons?|attacks?)\b/i.test(stanceBody) && !/\branged\b/i.test(stanceBody) ? 'fighting' : basePhase);
          const parsed = parseCombatEffectFragment(stanceBody, bodyPhase);
          if (parsed) {
            const phPrefix = (parsed.phase === 'shooting' && !/ranged/i.test(parsed.summary))
              ? 'Ranged '
              : ((parsed.phase === 'fighting' && !/melee/i.test(parsed.summary)) ? 'Melee ' : '');
            addChoice(parsed, `${stanceTitle}: ${phPrefix}${parsed.summary}`);
          }
        }
        if (out.length >= 2) return out;
        out.length = 0;
        seenSig.clear();
      }

      // Pattern 4B: Sentence-split choices after "select one of the following:" (tolerates missing space after period like "3.Melee")
      const afterColon = text.includes(':') ? text.slice(text.indexOf(':') + 1).trim() : '';
      if (afterColon) {
        const sentences = afterColon.split(/\.\s*(?=[A-Z0-9+])|;\s*/).map((s) => s.trim()).filter((s) => s.length >= 4);
        if (sentences.length >= 2) {
          for (const sen of sentences) {
            const parsed = parseCombatEffectFragment(sen, basePhase);
            if (parsed) addChoice(parsed);
          }
          if (out.length >= 2) return out;
        }
      }
    }

    return [];
  }

  function getStratagemChoices(strat) {
    if (!strat) return [];
    if (Array.isArray(strat.combatChoices) && strat.combatChoices.length >= 2) return strat.combatChoices;
    if (Array.isArray(strat._parsedChoices)) return strat._parsedChoices;
    const choices = extractChoicesFromProse(strat.effect || strat.description || '', strat.combatPhase || 'both');
    try { Object.defineProperty(strat, '_parsedChoices', { value: choices, enumerable: false, configurable: true }); } catch { /* ignore */ }
    return choices;
  }

  function resolveStratagemWithChoice(strat, selectedChoiceId) {
    if (!strat) return null;
    const choices = getStratagemChoices(strat);
    if (!choices.length) return strat;
    const effectiveId = selectedChoiceId || strat.selectedChoiceId;
    const picked = choices.find((c) => c.id === effectiveId) || choices[0];
    return {
      ...strat,
      cp: (Number(strat.cp) || 1) + (Number(picked.extraCp) || 0),
      combatEffect: picked.effect,
      combatRole: picked.role || strat.combatRole || 'both',
      combatPhase: picked.phase || strat.combatPhase || 'both',
      combatSummary: picked.summary,
      selectedChoiceId: picked.id,
      selectedChoiceLabel: picked.label
    };
  }

  function getEnhancementChoices(enh) {
    if (!enh) return [];
    if (Array.isArray(enh.choices) && enh.choices.length >= 2) return enh.choices;
    if (Array.isArray(enh._parsedChoices)) return enh._parsedChoices;
    const choices = extractChoicesFromProse(enh.description || '', enh.phase || 'both');
    try { Object.defineProperty(enh, '_parsedChoices', { value: choices, enumerable: false, configurable: true }); } catch { /* ignore */ }
    return choices;
  }

  function resolveEnhancementWithChoice(enh, selectedChoiceId) {
    if (!enh) return null;
    const choices = getEnhancementChoices(enh);
    if (!choices.length) return enh;
    const effectiveId = selectedChoiceId || enh.selectedChoiceId;
    const picked = choices.find((c) => c.id === effectiveId) || choices[0];
    return {
      ...enh,
      effect: picked.effect,
      role: picked.role || enh.role || 'both',
      phase: picked.phase || enh.phase || 'both',
      summary: picked.summary,
      selectedChoiceId: picked.id,
      selectedChoiceLabel: picked.label
    };
  }

  function extractDetachmentRuleChoices(rawText, defaultPhase) {
    const text = String(rawText || '').trim();
    if (!text) return [];
    // Must contain a genuine stance/ability selection cue BEFORE the first option list (excludes always-on passives like Lords of the Forge War-Form Mantles!)
    if (/^friendly\s+[A-Z\-\s]+\s+models\s+have:\s*\n+\s*•\s*\d\+\s*insv/i.test(text)) return [];
    const preBullet = text.startsWith('•') ? text.slice(0, 480) : text.split('•')[0].slice(0, 480);
    const hasTopCue = /(?:select\s+(?:one\s+(?!enemy)|either|which)|choose\s+(?:one\s+(?!enemy)|either)|one\s+of\s+the\s+following|abilities\s+below|listed\s+below|list\s+below|use\s+one\s+of\s+the|spend\s+\d+\s+blood\s+tithe|d6\s*result)/i.test(preBullet)
      || /(?:^|\n)\s*•\s*or:/i.test(text);
    if (!hasTopCue) return [];

    const out = [];
    const seenSig = new Set();
    const addDetChoice = (parsed, customLabel, uniqueKey) => {
      if (!parsed || !parsed.effect || !Object.keys(parsed.effect).length) return;
      const sig = uniqueKey || `${JSON.stringify(parsed.effect)}|${parsed.phase || 'both'}|${parsed.role || 'both'}`;
      if (seenSig.has(sig)) return;
      seenSig.add(sig);
      out.push({
        id: `opt-${out.length + 1}`,
        label: customLabel || parsed.summary,
        summary: parsed.summary,
        effect: parsed.effect,
        role: parsed.role,
        phase: parsed.phase
      });
    };

    // Pattern 0: D6 Result tables (e.g. Madcap Meks: Unpredictable Genius & Dread Mob: Try Dat Button!)
    if (/\bd6\s*result\b/i.test(text)) {
      const d6IntroPhase = /\bin\s+your\s+shooting\s+phase\s+or\s+the\s+fight\s+phase\b/i.test(preBullet)
        ? 'both'
        : (/\bshooting\s+phase\b/i.test(preBullet) && !/\bfight\s+phase\b/i.test(preBullet) ? 'shooting' : (defaultPhase || 'both'));
      const tableLines = text.split(/\n/).map((l) => l.trim()).filter((l) => /^[1-6](?:\s*[-–]\s*[1-6])?\s*(?:[A-Z]|[+-]\d)/.test(l));
      for (const ln of tableLines) {
        const mNamed = ln.match(/^([1-6](?:\s*[-–]\s*[1-6])?)\s*([A-Za-z' \-]{2,26}):\s*(.+)$/);
        const mCompact = !mNamed ? ln.match(/^([1-6](?:\s*[-–]\s*[1-6])?)\s*([+-]\d.+)$/) : null;
        if (!mNamed && !mCompact) continue;
        const rollLbl = (mNamed ? mNamed[1] : mCompact[1]).replace(/\s+/g, '');
        const title = mNamed ? mNamed[2].trim() : '';
        const body = (mNamed ? mNamed[3] : mCompact[2]).trim();
        const parsed = parseCombatEffectFragment(body, d6IntroPhase);
        if (parsed) {
          const phPrefix = (parsed.phase === 'shooting' && !/ranged/i.test(parsed.summary)) ? 'Ranged ' : '';
          const lbl = title ? `${rollLbl} · ${title}: ${phPrefix}${parsed.summary}` : `${rollLbl}: ${phPrefix}${parsed.summary}`;
          addDetChoice(parsed, lbl);
        }
      }
      // If table explicitly allows rolling 2D6 (Dread Mob: "roll either one D6 or two D6"), also expose the 2D6 Push-It! pairs
      if (out.length === 3 && /\broll\s+either\s+one\s+d6\s+or\s+two\s+d6\b/i.test(text)) {
        const singles = out.slice();
        for (let i = 0; i < singles.length; i++) {
          for (let j = i + 1; j < singles.length; j++) {
            const mergedEff = { ...singles[i].effect, ...singles[j].effect };
            const mergedSum = `${singles[i].summary}, ${singles[j].summary}`;
            addDetChoice({ effect: mergedEff, role: singles[i].role, phase: singles[i].phase, summary: mergedSum }, `2D6 (Hazard): ${mergedSum}`);
          }
        }
      }
      if (out.length >= 2) return out;
      out.length = 0;
      seenSig.clear();
    }

    // Pattern 0B: Bracket-list inside bulleted selector (e.g. Cryptek Conclave: "select one of the following abilities: [ANTI-INFANTRY 3+], [ANTI-MOUNTED 4+], ...")
    if (/select\s+one\s+of\s+the\s+following\s+abilities\s*:\s*\[/i.test(text)) {
      const secMatch = text.match(/select\s+one\s+of\s+the\s+following\s+abilities\s*:\s*([^\n]+)/i);
      if (secMatch) {
        const bPhase = /\bin\s+your\s+shooting\s+phase\b/i.test(text) && !/\bmelee\b/i.test(text) ? 'shooting' : (defaultPhase || 'both');
        const brackets = [...secMatch[1].matchAll(/\[([^\]]+)\]/g)].map((m) => `[${m[1].trim()}]`);
        for (const b of brackets) {
          const parsed = parseCombatEffectFragment(b, bPhase);
          if (parsed) addDetChoice(parsed);
        }
        if (out.length >= 2) return out;
        out.length = 0;
        seenSig.clear();
      }
    }

    // Pattern A: Double-newline titled blocks (also recovers block 1 attached to intro by single \n AND merges nested • sub-bullets like Templar Vows!)
    const rawBlocks = text.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
    const blocks = [];
    rawBlocks.forEach((blk, idx) => {
      if (idx === 0 && blk.includes('\n')) {
        const bLines = blk.split(/\n/).map((l) => l.trim()).filter(Boolean);
        if (bLines.length >= 3) {
          blocks.push(bLines[0]);
          blocks.push(bLines.slice(1).join('\n'));
          return;
        }
      }
      if (idx > 0 && blk.startsWith('•') && blocks.length >= 2 && !blocks[blocks.length - 1].startsWith('•')) {
        blocks[blocks.length - 1] += '\n' + blk;
        return;
      }
      blocks.push(blk);
    });
    if (blocks.length >= 3) {
      for (let i = 1; i < blocks.length; i++) {
        const blk = blocks[i];
        if (/^(?:KEYWORDS|DESIGNER'S NOTE|RESTRICTIONS|INCURSION|STRIKE FORCE|ONSLAUGHT|UNITS THAT GAINED)/i.test(blk)) continue;
        const lines = blk.split(/\n/).map((l) => l.trim()).filter(Boolean);
        if (lines.length < 2) continue;
        const rawTitle = lines[0].replace(/^[•\-*\d.]+\s*/, '').replace(/\s*\(Aura\)\s*$/i, '').trim();
        if (rawTitle.length < 3 || rawTitle.length > 48 || /[.!?]$/.test(rawTitle)) continue;
        const body = lines.slice(1).join(' ');
        const bodyPhase = /\branged\s+(?:weapons?|attacks?)\b/i.test(body) && !/\bmelee\b/i.test(body)
          ? 'shooting'
          : (/\bmelee\s+(?:weapons?|attacks?|attack)\b/i.test(body) && !/\branged\b/i.test(body) ? 'fighting' : 'both');
        const parsed = parseCombatEffectFragment(body, bodyPhase);
        if (parsed) {
          const phPrefix = (parsed.phase === 'shooting' && !/ranged/i.test(parsed.summary))
            ? 'Ranged '
            : ((parsed.phase === 'fighting' && !/melee|fight/i.test(parsed.summary)) ? 'Melee ' : '');
          addDetChoice(parsed, `${rawTitle}: ${phPrefix}${parsed.summary}`);
        }
      }
      if (out.length >= 2) return out;
      out.length = 0;
      seenSig.clear();
    }

    // Pattern A2: Single-newline "Title: rule body" list inside a block (e.g. Creations of Bile Experimental Augmentations!)
    const colonLines = text.split(/\n/).map((l) => l.trim()).filter((l) => /^[A-Z][A-Za-z'\- ]{2,36}:\s+.{10,}/.test(l));
    if (colonLines.length >= 2) {
      for (const ln of colonLines) {
        const ci = ln.indexOf(':');
        const rawTitle = ln.slice(0, ci).trim();
        const body = ln.slice(ci + 1).trim();
        if (/^(?:KEYWORDS|DESIGNER'S NOTE|RESTRICTIONS|INCURSION|STRIKE FORCE|ONSLAUGHT)/i.test(rawTitle)) continue;
        const bodyPhase = /\branged\s+(?:weapons?|attacks?)\b/i.test(body) && !/\bmelee\b/i.test(body)
          ? 'shooting'
          : (/\bmelee\s+(?:weapons?|attacks?|attack)\b/i.test(body) && !/\branged\b/i.test(body) ? 'fighting' : 'both');
        const parsed = parseCombatEffectFragment(body, bodyPhase);
        if (parsed) {
          const phPrefix = (parsed.phase === 'shooting' && !/ranged/i.test(parsed.summary))
            ? 'Ranged '
            : ((parsed.phase === 'fighting' && !/melee|fight/i.test(parsed.summary)) ? 'Melee ' : '');
          addDetChoice(parsed, `${rawTitle}: ${phPrefix}${parsed.summary}`);
        }
      }
      if (out.length >= 2) return out;
      out.length = 0;
      seenSig.clear();
    }

    // Pattern B: Bulleted sub-abilities (strips trailing ALL-CAPS section headers like Pactbound Zealots "UNITS THAT GAINED [...]" & "RESTRICTIONS"!)
    // Derive intro-only default phase from preBullet so sibling melee/ranged bullets never leak phase onto universal bullets (e.g. Synaptic Augmentation 5++ Inv)!
    const introPhase = (/\b(?:shooting\s+phase|ranged\s+(?:weapons?|attacks?))\b/i.test(preBullet) && !/\b(?:fight\s+phase|selected\s+to\s+fight|melee)\b/i.test(preBullet))
      ? 'shooting'
      : ((/\b(?:fight\s+phase|selected\s+to\s+fight|melee\s+(?:weapons?|attacks?))\b/i.test(preBullet) && !/\b(?:shooting|ranged)\b/i.test(preBullet)) ? 'fighting' : 'both');
    if (text.includes('•')) {
      let curHeader = '';
      const rawLines = text.split(/\n{2,}/).map((s) => s.trim()).filter(Boolean);
      const bulletItems = [];
      for (const seg of rawLines) {
        if (/^UNITS\s+THAT\s+GAINED\s+\[([^\]]+)\]/i.test(seg)) {
          curHeader = seg.match(/\[([^\]]+)\]/)[1].trim();
          continue;
        }
        if (/^RESTRICTIONS\b/i.test(seg)) break;
        if (seg.startsWith('•')) {
          bulletItems.push({ seg: seg.replace(/^•\s*/, '').trim(), header: curHeader });
        }
      }
      if (bulletItems.length >= 2) {
        for (const item of bulletItems) {
          const seg = item.seg;
          const subChoices = extractChoicesFromProse(seg, introPhase);
          if (subChoices.length >= 2) {
            const titleM = seg.match(/^([A-Z][A-Za-z'\- ]{2,26}):/);
            const pref = titleM ? `${titleM[1].trim()}: ` : '';
            for (const sc of subChoices) addDetChoice(sc, `${pref}${sc.label}`);
          } else {
            const titleM = seg.match(/^([A-Z][A-Za-z'\- ]{2,26}):\s*([\s\S]+)$/);
            const rawTitle = titleM ? titleM[1].trim() : '';
            const body = titleM ? titleM[2] : seg;
            const bodyPhase = /\branged\s+(?:weapons?|attacks?|attack)\b/i.test(body) && !/\bmelee\b/i.test(body)
              ? 'shooting'
              : (/\bmelee\s+(?:weapons?|attacks?|attack)\b/i.test(body) && !/\branged\b/i.test(body) ? 'fighting' : introPhase);
            const parsed = parseCombatEffectFragment(body, bodyPhase);
            if (parsed) {
              const phPrefix = (parsed.phase === 'shooting' && !/ranged/i.test(parsed.summary))
                ? 'Ranged '
                : ((parsed.phase === 'fighting' && !/melee|fight/i.test(parsed.summary)) ? 'Melee ' : '');
              const headerTag = item.header && !/undivided/i.test(rawTitle) ? ` (${item.header})` : '';
              const label = rawTitle ? `${rawTitle}${headerTag}: ${phPrefix}${parsed.summary}` : parsed.summary;
              const uKey = item.header && rawTitle && !/undivided/i.test(rawTitle)
                ? `${rawTitle}|${item.header}|${JSON.stringify(parsed.effect)}`
                : undefined;
              addDetChoice(parsed, label, uKey);
            }
          }
        }
        if (out.length >= 2) return out;
        out.length = 0;
        seenSig.clear();
      }
    }

    // Pattern C: General prose choice fallback
    return extractChoicesFromProse(text, defaultPhase || 'both');
  }

  function getDetachmentRuleChoices(rule) {
    if (!rule) return [];
    if (Array.isArray(rule.combatChoices) && rule.combatChoices.length >= 2) return rule.combatChoices;
    if (Array.isArray(rule._parsedChoices)) return rule._parsedChoices;
    const choices = extractDetachmentRuleChoices(rule.text || rule.description || '', rule.combatPhase || 'both');
    try { Object.defineProperty(rule, '_parsedChoices', { value: choices, enumerable: false, configurable: true }); } catch { /* ignore */ }
    return choices;
  }

  function resolveDetachmentRuleWithChoice(rule, selectedChoiceId) {
    if (!rule) return null;
    const choices = getDetachmentRuleChoices(rule);
    if (!choices.length) return rule;
    const effectiveId = selectedChoiceId || rule.selectedChoiceId;
    const picked = choices.find((c) => c.id === effectiveId) || choices[0];
    return {
      ...rule,
      combatEffect: picked.effect,
      combatRole: picked.role || rule.combatRole || 'both',
      combatPhase: picked.phase || rule.combatPhase || 'both',
      combatSummary: picked.summary,
      selectedChoiceId: picked.id,
      selectedChoiceLabel: picked.label
    };
  }

  function parseChargeMortalsFromText(text) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!/mortal\s+wounds?/i.test(t) || !/charge\s+move/i.test(t)) return null;

    if (/remaining\s+wounds/i.test(t)) {
      const mOn = t.match(/for\s+each\s+(\d)\+/i);
      const mCap = t.match(/maximum\s+of\s+(\d+)/i);
      return {
        mode: 'rem_wounds',
        on: mOn ? Number(mOn[1]) : 4,
        dmg: '1',
        cap: mCap ? Number(mCap[1]) : 6,
        summary: `Charge MW: 1D6/rem W (${mOn ? mOn[1] : 4}+ → 1 MW, max ${mCap ? mCap[1] : 6})`
      };
    }

    if (/for\s+each\s+model\s+in\s+this/i.test(t)) {
      const mOn = t.match(/(?:for\s+each|on\s+a)\s+(\d)\+[^.]*suffers?\s+(D3\+\d+|D3|D6|\d+)\s+mortal/i);
      const mCap = t.match(/maximum\s+of\s+(\d+)/i);
      const onVal = mOn ? Number(mOn[1]) : 4;
      const dmgVal = mOn ? mOn[2].toUpperCase() : '1';
      return {
        mode: 'per_model',
        on: onVal,
        dmg: dmgVal,
        cap: mCap ? Number(mCap[1]) : 0,
        summary: `Charge MW: 1D6/model ${onVal}+ → ${dmgVal} MW${mCap ? ` (max ${mCap[1]})` : ''}`
      };
    }

    const table = [];
    for (const m of t.matchAll(/on\s+a\s+(\d)(?:\s*[-–]\s*(\d)|\+)?\s*,?\s*(?:that\s+(?:enemy\s+)?unit\s+)?suffers?\s+(D3\+\d+|D6\+\d+|D3|D6|\d+)\s+mortal/gi)) {
      const lo = Number(m[1]);
      const hi = m[2] ? Number(m[2]) : (m[0].includes('+') ? 6 : lo);
      table.push({ min: lo, max: hi, dmg: m[3].toUpperCase() });
    }
    if (table.length) {
      const desc = table.map((b) => `${b.min === b.max ? b.min : `${b.min}–${b.max}`}:${b.dmg}`).join(' / ');
      return {
        mode: 'd6_table',
        table,
        summary: `Charge MW (D6): ${desc}`
      };
    }
    return null;
  }

  function enrichUnitAbility(ab) {
    if (!ab || typeof ab !== 'object') return ab;
    if (ab._enrichedV570) return ab;
    const desc = String(ab.description || '');
    const hasCurEff = Boolean(ab.effect && Object.keys(ab.effect).length > 0);
    let out = ab;

    // A) Free / -1 CP Core Combat Stratagems (Brutalis Charge -> Crushing Impact, Shock Charge, Grenadiers, Fire Overwatch!)
    if (!hasCurEff && /stratagem/i.test(desc)) {
      if (/(crushing\s+impact|tank\s+shock)/i.test(desc) && !/cannot\s+be\s+targeted/i.test(desc)) {
        out = {
          ...ab,
          category: 'optional',
          defaultActive: false,
          requiresCharge: true,
          optionalReason: '0 CP Charge',
          role: 'attacker',
          phase: 'fighting',
          summary: 'Crushing Impact (0 CP · T D6 5+ MW)',
          effect: { useTankShock: true, freeCoreStratagem: 'Crushing Impact' }
        };
      } else if (/(explosives|grenades)\s+stratagem/i.test(desc) && /(0\s*cp|-1\s*cp|regardless\s+of\s+any\s+other\s+uses)/i.test(desc)) {
        out = {
          ...ab,
          category: 'optional',
          defaultActive: false,
          optionalReason: '0 CP Shoot',
          role: 'attacker',
          phase: 'shooting',
          summary: 'Explosives (0 CP · 6D6 4+ MW)',
          effect: { useGrenades: true, freeCoreStratagem: 'Explosives' }
        };
      } else if (/fire\s+overwatch/i.test(desc) && !/cannot\s+be\s+targeted/i.test(desc)) {
        const owMatches = [...desc.matchAll(/unmodified\s+hit\s+rolls?\s+of\s+([2-5])\+/gi)].map((m) => Number(m[1]));
        const owOn = owMatches.length ? owMatches[0] : 6;
        const condOwOn = owMatches.length > 1 ? Math.min(...owMatches) : null;
        const hasCondUpgrade = Boolean(condOwOn && condOwOn < owOn);
        const isFree = /(0\s*cp|-1\s*cp)/i.test(desc);
        const baseEff = { useOverwatch: true, overwatchOn: owOn, freeCoreStratagem: isFree ? 'Fire Overwatch' : undefined };
        out = {
          ...ab,
          category: 'optional',
          defaultActive: false,
          optionalReason: isFree ? `0 CP Overwatch (${owOn}+)` : `Overwatch ${owOn}+`,
          role: 'both',
          phase: 'shooting',
          summary: hasCondUpgrade
            ? `Fire Overwatch (${isFree ? '0 CP · ' : ''}${owOn}+ / ${condOwOn}+ Cond.)`
            : `Fire Overwatch (${isFree ? '0 CP · ' : ''}${owOn}+ to Hit)`,
          effect: baseEff,
          ...(hasCondUpgrade ? {
            choices: [
              { id: 'base', label: `Overwatch ${owOn}+ (Base)`, effect: baseEff },
              { id: 'cond', label: `Overwatch ${condOwOn}+ (Condition Met)`, effect: { ...baseEff, overwatchOn: condOwOn } }
            ]
          } : {})
        };
      }
    }

    // B) Charge Mortal Wound Datasheet Abilities (Hammer of Wrath, Crimson Harvest, Brass Stampede, Daemonic Destruction, etc.)
    if ((!out.effect || !Object.keys(out.effect).length)) {
      const cmw = parseChargeMortalsFromText(desc);
      if (cmw) {
        out = {
          ...out,
          category: 'optional',
          defaultActive: false,
          requiresCharge: true,
          optionalReason: 'On Charge',
          role: 'attacker',
          phase: 'fighting',
          summary: cmw.summary,
          effect: { chargeMortals: cmw }
        };
      }
    }

    // C) Either/Or Choice Datasheet Abilities (Embodied Prophecy, Moment Shackle, Dance of Death, Experimental Enhancements, etc.)
    const isAlreadySplitVariant = /\(\[(?:LETHAL|SUSTAINED|IGNORES)|\(\+\d\s*[ATSD]|\(Melee:|\(Ranged:/.test(String(out.name || ''));
    if (!isAlreadySplitVariant && (!Array.isArray(out.choices) || !out.choices.length)) {
      const choices = extractChoicesFromProse(desc, out.phase || 'both');
      if (choices.length >= 2) {
        const roles = new Set(choices.map((c) => c.role));
        const phases = new Set(choices.map((c) => c.phase));
        out = {
          ...out,
          category: 'optional',
          defaultActive: false,
          optionalReason: 'Choose 1',
          role: roles.size === 1 ? [...roles][0] : 'both',
          phase: phases.size === 1 ? [...phases][0] : 'both',
          choices,
          summary: choices.map((c) => c.summary).slice(0, 2).join(' or '),
          effect: choices[0].effect
        };
      }
    }

    // D) Scoped Feel No Pain (against Mortal Wounds and/or Psychic Attacks — Lion El'Jonson, Watchers in the Dark, Broadside, Norn Emissary, Flesh Hounds, Librarians, etc.)
    const mScopedFnp = desc.match(/\bfeel\s+no\s+pain\s+([2-6])\+/i);
    if (mScopedFnp && !Array.isArray(out.choices)) {
      const hasMwScope = /\bagainst\b[^.]{0,65}\bmortal\s+wounds?\b|\bmortal\s+wounds?\b[^.]{0,40}\bfeel\s+no\s+pain\b/i.test(desc);
      const hasPsyScope = /\bagainst\b[^.]{0,65}\bpsychic\s+attacks?\b|\bpsychic\s+attacks?\b[^.]{0,40}\bfeel\s+no\s+pain\b/i.test(desc);
      if (hasMwScope || hasPsyScope) {
        const fv = Number(mScopedFnp[1]);
        const nextEff = { ...(out.effect || {}) };
        // NEVER leave a scoped FNP as universal grantFnp (blocks normal bolters/melee falsely!)
        delete nextEff.grantFnp;
        if (hasMwScope) nextEff.grantFnpMortal = fv;
        if (hasPsyScope) nextEff.grantFnpPsychic = fv;
        const scopeLabel = (hasMwScope && hasPsyScope)
          ? `FNP ${fv}+ vs Psychic/MW`
          : (hasMwScope ? `FNP ${fv}+ vs MW` : `FNP ${fv}+ vs Psychic`);
        const isOptFnp = /once\s+per\s+battle|summon|select\s+up\s+to|primarch|aura|\(aura\)|within\s+\d+"/i.test(desc + ' ' + String(out.name || ''));
        const optReason = /once\s+per\s+battle|summon/i.test(desc + ' ' + String(out.name || ''))
          ? 'Once per battle'
          : (/aura|\(aura\)|within\s+\d+"/i.test(desc + ' ' + String(out.name || '')) ? 'Primarch / Aura' : (out.optionalReason || ''));
        out = {
          ...out,
          role: 'defender',
          phase: (hasPsyScope && !hasMwScope) ? 'both' : 'both',
          category: isOptFnp ? 'optional' : 'required',
          defaultActive: !isOptFnp,
          optionalReason: isOptFnp ? (optReason || 'Optional') : undefined,
          summary: scopeLabel,
          effect: nextEff
        };
      }
    }

    // D3) Phase-scoping guard for Stealth + Melee-only -1 Hit (Inner Circle Companions, Chronomancer, Voldus, Junith, Skyweavers, Fluxmaster)
    // and Dual BS/WS Mindlock (Munitorum Servitors, Grey Knights Servitors) so Ranged Stealth / +1 BS never get trapped in phase="fighting"!
    if (out.effect && out.effect.grantStealth && out.effect.defHitPenalty && /melee\s+attacks?\s+that\s+target\s+this\s+unit\s+have\s+-1\s+to\s+hit/i.test(desc)) {
      const nextEff = { ...out.effect, defHitPenaltyMelee: Number(out.effect.defHitPenalty) || -1 };
      delete nextEff.defHitPenalty;
      out = {
        ...out,
        phase: 'both',
        summary: 'Stealth, -1 Hit (Melee)',
        effect: nextEff
      };
    } else if (out.effect && out.effect.bsImprove && out.effect.wsImprove && out.phase !== 'both') {
      out = {
        ...out,
        phase: 'both',
        summary: `+${out.effect.bsImprove} BS, +${out.effect.wsImprove} WS`
      };
    }

    // D2) Primarch / Machine Vengeance aura hit re-roll recovery (e.g. Belisarius Cawl Invocation of Machine Vengeance)
    if ((!out.effect || !Object.keys(out.effect).length) && /machine\s+vengeance\s+target[^.]{0,60}re-roll\s+the\s+hit\s+roll/i.test(desc)) {
      out = {
        ...out,
        role: 'attacker',
        phase: 'both',
        category: 'optional',
        defaultActive: false,
        optionalReason: 'Primarch / Pick',
        summary: 'RR Hits (vs Vengeance Target)',
        effect: { hitReroll: 'failed' }
      };
    }

    // E) Once/Twice-Per-Battle, Miracle Dice, Marked-Target, Quarry & Psychic-Roll Guard:
    // Never auto-enable situational/limited activations as Always-On Built-In!
    if ((out.category === 'required' || out.defaultActive === true) && !out._compoundPassivePart && !out.isArmyRule) {
      const fullTxt = `${out.name || ''} ${desc}`;
      if (/\b(?:once\s+per\s+battle|twice\s+per\s+battle|can\s+only\s+be\s+selected\s+for\s+this\s+ability\s+once\s+per\s+battle|roll\s+one\s+d6:\s*on\s+a\s+1)\b/i.test(fullTxt)) {
        out = {
          ...out,
          category: 'optional',
          defaultActive: false,
          optionalReason: /roll\s+one\s+d6:\s*on\s+a\s+1/i.test(desc) ? 'Psychic Roll (2+)' : 'Once per battle'
        };
      } else if (/\bdiscard\s+\d+\s+miracle\s+dice\b/i.test(desc)) {
        out = { ...out, category: 'optional', defaultActive: false, optionalReason: 'Miracle Dice' };
      } else if (/\bbelow\s+its\s+starting\s+strength\b/i.test(desc)) {
        out = { ...out, category: 'optional', defaultActive: false, optionalReason: 'Below Strength' };
      } else if (/\b(?:when|after)\s+this\s+unit\s+has\s+shot,\s*(?:you\s+can\s+)?select\s+one\s+enemy\s+unit\s+hit\b/i.test(desc)) {
        out = { ...out, category: 'optional', defaultActive: false, optionalReason: 'Target Marked' };
      } else if (/\bat\s+the\s+start\s+of\s+the\s+battle,\s*select\s+one\s+unit[^.]{0,50}(?:hated\s+foe|quarry)\b/i.test(desc)) {
        out = { ...out, category: 'optional', defaultActive: false, optionalReason: 'vs Quarry' };
      }
    }

    // F1) Strip false excludeTargetKeyword when "(excluding ...)" restricted FRIENDLY aura recipients (Trajann, Silent King, Spiritseer, Mek)!
    if (out.effect && out.effect.excludeTargetKeyword && /friendly[^.]{0,85}\(excluding\s+/i.test(desc) && !/target[^.]{0,40}(?:non-|excluding)/i.test(desc)) {
      const cleanEff = { ...out.effect };
      delete cleanEff.excludeTargetKeyword;
      out = {
        ...out,
        effect: cleanEff,
        summary: out.summary ? String(out.summary).replace(/,?\s*vs\s+non-[A-Z/]+/i, '').trim() : out.summary
      };
    }

    // F2) Psychic-Attack-Only offensive & defensive buff gate
    // Must require at least one real combat effect key so empty/enemy-debuff auras never become {"psychicOnly":true} ghost chips!
    if (out.effect && Object.keys(out.effect).length > 0 && !out.effect.psychicOnly && !out.effect.grantFnpPsychic && !out.effect.grantFnpMortal) {
      const isOffPsy = (out.role === 'attacker' || out.role === 'both') && /\b(?:for\s+psychic\s+attacks?|makes?\s+a\s+psychic\s+attack|psychic\s+weapons?\s+equipped\s+by)\b/i.test(desc);
      const isDefPsy = (out.role === 'defender' || out.role === 'both') && (out.effect.defHitPenalty || out.effect.defHitPenaltyMelee || out.effect.minusOneToWound) && /\b(?:each\s+time\s+a\s+psychic\s+attack\s+targets|makes?\s+a\s+psychic\s+attack)\b/i.test(desc);
      if (isOffPsy || isDefPsy) {
        out = {
          ...out,
          effect: { ...out.effect, psychicOnly: true },
          summary: out.summary && !/psychic/i.test(out.summary) ? `${out.summary} (Psychic)` : out.summary
        };
      }
    }

    // F3) Defensive Fight-phase-only clamp (e.g. Tyranid Warriors Adaptive Instincts +1 T in Fight phase)
    if (out.role === 'defender' && out.phase === 'both' && /\bin\s+the\s+fight\s+phase\b/i.test(desc) && !/\bshooting|ranged\b/i.test(desc)) {
      out = { ...out, phase: 'fighting' };
    }

    // F4) Bodyguard "While a <Character/Leader/Noble/Inquisitor> is leading this unit" gate:
    // Auto-active when an Attached Leader is present & alive; inactive by default when standalone!
    if (out.effect && Object.keys(out.effect).length > 0 && !out.fromLeader && /^while\s+(?:a|an|one\s+or\s+more)\s+(?:friendly\s+)?[^.]{1,60}?\bis\s+leading\s+this\s+unit/i.test(desc)) {
      out = {
        ...out,
        requiresAttachedLeader: true,
        category: 'optional',
        optionalReason: out.optionalReason || 'While Led'
      };
    }

    try { Object.defineProperty(out, '_enrichedV570', { value: true, enumerable: false, configurable: true }); } catch { /* ignore */ }
    return out;
  }

  function getEnrichedUnitAbilities(unit) {
    if (!unit || !Array.isArray(unit.abilities)) return [];

    // Pre-pass: count split-variant names so single orphan split variants (e.g. Bladeguard Veteran Squad)
    // can safely expand into full Pick-1 choices, while true multi-variant siblings get exclusiveGroup.
    const rawBaseCounts = new Map();
    for (const ab of unit.abilities) {
      if (!ab || !ab.name || ab.isArmyRule) continue;
      const base = String(ab.name).split(/\s*\(/)[0].trim().toLowerCase();
      if (base.length >= 4) rawBaseCounts.set(base, (rawBaseCounts.get(base) || 0) + 1);
    }

    const enriched = [];
    for (const rawAb of unit.abilities) {
      if (!rawAb) continue;
      const desc = String(rawAb.description || '');

      // F) Compound Always-On + "(Once per battle...)" splitter (e.g. Lion El'Jonson: The Emperor's Shield!)
      // Passive clause BEFORE "(Once per battle" stays Built-In Required (ON); Once-per-battle clause AFTER becomes Optional (OFF)!
      const opbMatch = desc.match(/\(?\s*once\s+per\s+battle[^)]*\)?/i);
      if (opbMatch && opbMatch.index > 25 && !rawAb.isArmyRule) {
        const beforeTxt = desc.slice(0, opbMatch.index).trim();
        const afterTxt = desc.slice(opbMatch.index).trim();
        const pBefore = parseCombatEffectFragment(beforeTxt, rawAb.phase || 'both');
        const pAfter = parseCombatEffectFragment(afterTxt, rawAb.phase || 'both');
        if (pBefore && pAfter && JSON.stringify(pBefore.effect) !== JSON.stringify(pAfter.effect)) {
          enriched.push(enrichUnitAbility({
            ...rawAb,
            id: `${rawAb.id}-passive`,
            name: `${rawAb.name} (${pBefore.summary})`,
            role: pBefore.role,
            phase: pBefore.phase,
            category: 'required',
            defaultActive: true,
            optionalReason: undefined,
            summary: pBefore.summary,
            description: beforeTxt,
            effect: pBefore.effect,
            _compoundPassivePart: true
          }));
          enriched.push(enrichUnitAbility({
            ...rawAb,
            id: `${rawAb.id}-once`,
            name: `${rawAb.name} — ${pAfter.summary} (Once per battle)`,
            role: pAfter.role,
            phase: pAfter.phase,
            category: 'optional',
            defaultActive: false,
            optionalReason: 'Once per battle',
            summary: pAfter.summary,
            description: afterTxt,
            effect: pAfter.effect
          }));
          continue;
        }
      }

      // Single-variant split remnant recovery (e.g. Bladeguard "(Melee: +1 Hit)" missing its "-1 Hit Def" Or: option)
      const baseKey = String(rawAb.name || '').split(/\s*\(/)[0].trim().toLowerCase();
      if ((rawBaseCounts.get(baseKey) || 0) === 1 && /\((?:Melee|Ranged):/i.test(String(rawAb.name || '')) && /\bor:/i.test(desc)) {
        const choices = extractChoicesFromProse(desc, rawAb.phase || 'both');
        if (choices.length >= 2) {
          const cleanName = String(rawAb.name).replace(/\s*\((?:Melee|Ranged):[^)]*\)\s*$/i, '').trim();
          const roles = new Set(choices.map((c) => c.role));
          const phases = new Set(choices.map((c) => c.phase));
          enriched.push({
            ...rawAb,
            name: cleanName,
            category: 'optional',
            defaultActive: false,
            optionalReason: 'Choose 1',
            role: roles.size === 1 ? [...roles][0] : 'both',
            phase: phases.size === 1 ? [...phases][0] : 'both',
            choices,
            summary: choices.map((c) => c.summary).slice(0, 2).join(' or '),
            effect: choices[0].effect
          });
          continue;
        }
      }

      enriched.push(enrichUnitAbility(rawAb));
    }

    const groupCounts = new Map();
    for (const ab of enriched) {
      if (!ab || !ab.name || ab.isArmyRule) continue;
      const desc = String(ab.description || '');
      if (!/(?:select\s+one\s+of\s+the\s+following|select\s+either|choose\s+one|\bor:)/i.test(desc)) continue;
      const base = String(ab.name).split(/\s*\(/)[0].trim().toLowerCase();
      if (base.length >= 4) groupCounts.set(base, (groupCounts.get(base) || 0) + 1);
    }
    const tagged = enriched.map((ab) => {
      if (!ab || !ab.name) return ab;
      const idLc = String(ab.id || '').toLowerCase();
      if (!ab.exclusiveGroup) {
        if (/^(?:martial-)?katah-(?:sustained|lethal|dacatarai|rendax)/.test(idLc)) {
          return { ...ab, exclusiveGroup: 'martial-katah' };
        }
        if (/^(?:admech|adm)-(?:protector|conqueror)/.test(idLc)) {
          return { ...ab, exclusiveGroup: 'doctrina-imperatives' };
        }
        if (/^dark-pacts-(?:lethal|sustained)/.test(idLc)) {
          return { ...ab, exclusiveGroup: 'dark-pacts' };
        }
      }
      if (ab.isArmyRule) return ab;
      const base = String(ab.name).split(/\s*\(/)[0].trim().toLowerCase();
      if ((groupCounts.get(base) || 0) >= 2 && !ab.exclusiveGroup) {
        return { ...ab, exclusiveGroup: base };
      }
      return ab;
    });

    // Deduplicate identical Built-In / passive combat abilities (e.g. Mortarion duplicate 5+ FNP, Urien Rakarth duplicate 4+ FNP, Venomthropes duplicate Stealth)
    const seenBuiltinEff = new Set();
    return tagged.filter((ab) => {
      if (!ab || ab.isArmyRule || ab.exclusiveGroup || (Array.isArray(ab.choices) && ab.choices.length >= 2)) return true;
      const eff = ab.effect || {};
      if (!Object.keys(eff).length) return true;
      if (ab.category !== 'required' && ab.defaultActive !== true) return true;
      const sig = `${ab.role || 'both'}|${ab.phase || 'both'}|${JSON.stringify(eff)}`;
      if (seenBuiltinEff.has(sig)) return false;
      seenBuiltinEff.add(sig);
      return true;
    });
  }

  function resolveUnitAbilityForOpts(ab, optsObj) {
    const eAb = enrichUnitAbility(ab);
    if (!eAb) return null;
    if (Array.isArray(eAb.choices) && eAb.choices.length) {
      const selId = optsObj && optsObj.abilityChoices && optsObj.abilityChoices[eAb.id];
      const picked = eAb.choices.find((c) => c.id === selId) || eAb.choices[0];
      return {
        ab: eAb,
        effect: picked.effect || {},
        role: picked.role || eAb.role || 'both',
        phase: picked.phase || eAb.phase || 'both',
        label: `${eAb.name} (${picked.label})`
      };
    }
    return {
      ab: eAb,
      effect: eAb.effect || {},
      role: eAb.role || 'both',
      phase: eAb.phase || 'both',
      label: eAb.name || 'Ability'
    };
  }

  function getActiveUnitOverwatchThreshold(unit, optsObj, isOverwatchActive) {
    let best = 6;
    const abs = getEnrichedUnitAbilities(unit);
    for (const ab of abs) {
      if (!ab) continue;
      const res = resolveUnitAbilityForOpts(ab, optsObj);
      const fx = (res && res.effect) || ab.effect || {};
      const owVal = Number(fx.overwatchOn);
      if (!(owVal >= 2 && owVal < 6)) continue;
      const explicitMap = optsObj && optsObj.activeAbilities;
      const isOn = explicitMap && ab.id in explicitMap
        ? Boolean(explicitMap[ab.id])
        : (isOverwatchActive ? true : Boolean(ab.defaultActive));
      if (!isOn) continue;
      if (owVal < best) best = owVal;
    }
    return best;
  }

  function getActiveChargeMortalAbilities(unit, optsObj) {
    if (!unit || (optsObj && optsObj.skipChargeMortals)) return [];
    const charged = optsObj && optsObj.charged !== undefined ? Boolean(optsObj.charged) : true;
    const out = [];
    for (const ab of getEnrichedUnitAbilities(unit)) {
      if (!ab || !ab.effect || !ab.effect.chargeMortals) continue;
      if (ab.requiresCharge && !charged) continue;
      const isOn = optsObj && optsObj.activeAbilities && ab.id in optsObj.activeAbilities
        ? Boolean(optsObj.activeAbilities[ab.id])
        : Boolean(ab.defaultActive);
      if (isOn) out.push({ ab, spec: ab.effect.chargeMortals });
    }
    return out;
  }

  function rollSingleChargeMortalSpec(spec, unit, stateSelf, rng) {
    const dice = [];
    let mw = 0;
    if (spec.mode === 'per_model') {
      const nModels = stateSelf
        ? Math.max(1, (stateSelf.survivingModels || 0) + (stateSelf.leaderModels || 0))
        : Math.max(1, Number(unit && unit.models) || 1);
      const dmgExpr = parseDiceExpr(spec.dmg || '1');
      for (let i = 0; i < nModels; i++) {
        const f = rollD(6, rng);
        const hit = f >= (spec.on || 4);
        if (hit) mw += rollDiceExpr(dmgExpr, rng);
        dice.push({ face: f, outcome: hit ? 'crit' : 'fail', badges: hit ? ['MW'] : [] });
      }
      if (spec.cap > 0) mw = Math.min(spec.cap, mw);
    } else if (spec.mode === 'rem_wounds') {
      const remW = stateSelf
        ? Math.max(1, getStateHpSummary(stateSelf).totalHp)
        : Math.max(1, Number(unit && unit.stats && unit.stats.W) || 10);
      for (let i = 0; i < remW; i++) {
        const f = rollD(6, rng);
        const hit = f >= (spec.on || 4);
        if (hit) mw += 1;
        dice.push({ face: f, outcome: hit ? 'crit' : 'fail', badges: hit ? ['MW'] : [] });
      }
      if (spec.cap > 0) mw = Math.min(spec.cap, mw);
    } else if (spec.mode === 'd6_table') {
      const f = rollD(6, rng);
      const bracket = (spec.table || []).find((b) => f >= b.min && f <= b.max);
      if (bracket) mw = rollDiceExpr(parseDiceExpr(bracket.dmg), rng);
      dice.push({ face: f, outcome: mw > 0 ? 'crit' : 'fail', badges: mw > 0 ? [`${mw} MW`] : [] });
    }
    return { mw, dice };
  }

  // =========================================================================
  // 3. EFFECTIVE DEFENDER PROFILE (LIVE BASE → EFFECTIVE DIFFS)
  // =========================================================================
  function computeEffectiveDefender(defender, phase, defOpts) {
    const o = defOpts || {};
    // Official 11th Ed Attached Unit rule: if Bodyguard is already dead, defend with Leader's own stats!
    const useLeaderStats = Boolean(defender.attachedLeader && o.bodyguardDead);
    const activeStats = useLeaderStats ? (defender.attachedLeader.stats || defender.stats) : defender.stats;
    const baseT = Math.max(1, Number(activeStats.T) || 4);
    let modT = 0;
    let modW = 0;
    let modSetSv = null;
    let modSaveImprove = 0;
    let modInv = null;
    let modFnp = null;
    let modFnpMortal = null;
    let modFnpPsychic = null;
    let modLeaderFnp = null;
    let modStealth = false;
    let stealthBeyond = null;
    let modCover = false;
    let modAoC = false;
    let modDmgMod = null;
    let modSaveReroll = 'none';
    let dutyEternalActive = false;
    let defHitPenalty = 0;
    let defHitPenaltyPsychic = 0;
    let minusOneToWound = false;
    let minusOneToWoundPsychic = false;
    let modLoneOp = 0;
    const invNotes = [];

    const baseSv = Math.max(2, Math.min(7, Number(activeStats.Sv) || 4));
    const baseInv = activeStats.Inv ? Number(activeStats.Inv) : null;
    const invRangedOnly = Boolean(activeStats.invRangedOnly);

    let effInv = baseInv;
    if (baseInv && invRangedOnly && phase === 'fighting') {
      effInv = null;
      invNotes.push(`Base ${baseInv}+ Inv is Ranged-only (Ion Shield)`);
    }

    const applyDefEffect = (e, label) => {
      if (!e) return;
      if (e.toughnessMod) modT += Number(e.toughnessMod);
      if (e.woundsMod) modW += Number(e.woundsMod);
      if (e.setSv) modSetSv = modSetSv ? Math.min(modSetSv, Number(e.setSv)) : Number(e.setSv);
      if (e.saveMod) modSaveImprove += Number(e.saveMod);
      if (e.grantInv) {
        const iv = Number(e.grantInv);
        modInv = modInv ? Math.min(modInv, iv) : iv;
        invNotes.push(`${label}: ${iv}+ Inv`);
      }
      if (e.invRangedOnly && phase === 'shooting') {
        const iv = Number(e.invRangedOnly);
        modInv = modInv ? Math.min(modInv, iv) : iv;
        invNotes.push(`${label}: ${iv}+ Ranged Inv`);
      }
      if (e.grantFnp) {
        const fv = Number(e.grantFnp);
        modFnp = modFnp ? Math.min(modFnp, fv) : fv;
      }
      if (e.grantFnpMortal) {
        const fv = Number(e.grantFnpMortal);
        modFnpMortal = modFnpMortal ? Math.min(modFnpMortal, fv) : fv;
      }
      if (e.grantFnpPsychic) {
        const fv = Number(e.grantFnpPsychic);
        modFnpPsychic = modFnpPsychic ? Math.min(modFnpPsychic, fv) : fv;
      }
      if (e.grantLeaderFnp) {
        const fv = Number(e.grantLeaderFnp);
        modLeaderFnp = modLeaderFnp ? Math.min(modLeaderFnp, fv) : fv;
      }
      if (e.grantStealth) modStealth = true;
      if (Number.isFinite(e.stealthBeyond)) {
        stealthBeyond = stealthBeyond === null ? e.stealthBeyond : Math.min(stealthBeyond, e.stealthBeyond);
      }
      if (e.grantCover) modCover = true;
      if (e.armorOfContempt) modAoC = true;
      if (e.defDamageMod === 'half') modDmgMod = 'half';
      else if (e.defDamageMod === 'minus1' && modDmgMod !== 'half') modDmgMod = 'minus1';
      if (e.saveReroll) modSaveReroll = bestReroll(modSaveReroll, e.saveReroll);
      if (e.psychicOnly) {
        if (e.defHitPenalty) defHitPenaltyPsychic = Math.min(defHitPenaltyPsychic, Number(e.defHitPenalty));
        if (e.defHitPenaltyMelee && phase === 'fighting') defHitPenaltyPsychic = Math.min(defHitPenaltyPsychic, Number(e.defHitPenaltyMelee));
        if (e.minusOneToWound) minusOneToWoundPsychic = true;
      } else {
        if (e.defHitPenalty) defHitPenalty = Math.min(defHitPenalty, Number(e.defHitPenalty));
        if (e.defHitPenaltyMelee && phase === 'fighting') defHitPenalty = Math.min(defHitPenalty, Number(e.defHitPenaltyMelee));
        if (e.minusOneToWound) minusOneToWound = true;
      }
      if (e.woundModIfSGtT || e.defMinus1WoundIfSGreaterT) dutyEternalActive = true;
      if (e.loneOperativeRange) modLoneOp = Math.max(modLoneOp, Number(e.loneOperativeRange) || 0);
      else if (e.grantLoneOperative) modLoneOp = Math.max(modLoneOp, 12);
    };

    const defEnhancements = (o.enhancements || []).map((en) => resolveEnhancementWithChoice(en, o.enhancementChoices && o.enhancementChoices[en && en.id])).filter((en) => {
      if (!en) return false;
      const enRole = en.role || 'both';
      const enPhase = en.phase || 'both';
      return (enRole === 'defender' || enRole === 'both') && (enPhase === 'both' || enPhase === phase);
    });
    for (const en of defEnhancements) {
      applyDefEffect(en.effect || {}, en.name || 'Enhancement');
    }

    // Active Detachment Rules & Combat Stratagems (defensive or hybrid, with choice resolution)
    // Official 11th Ed Core Rules: Battle-shocked units CANNOT be targeted by Stratagems!
    const battleShocked = Boolean(o.battleShocked);
    const detChoiceMap = o.detachmentRuleChoices || {};
    const stratChoiceMap = o.stratagemChoices || {};
    const defExtras = [
      ...((o.detachmentRules || []).map((r) => {
        const res = resolveDetachmentRuleWithChoice(r, r && detChoiceMap[r.id]);
        return res ? { ...res, _kind: 'Detachment' } : null;
      }).filter(Boolean)),
      ...(battleShocked ? [] : (o.stratagems || []).map((s) => {
        const res = resolveStratagemWithChoice(s, s && stratChoiceMap[s.id]);
        return res ? { ...res, _kind: 'Stratagem' } : null;
      }).filter(Boolean))
    ];
    for (const item of defExtras) {
      const eff = item && (item.combatEffect || item.effect);
      if (!eff || !Object.keys(eff).length) continue;
      const role = item.combatRole || item.role || 'both';
      const ph = item.combatPhase || item.phase || 'both';
      if (role !== 'defender' && role !== 'both') continue;
      if (ph !== 'both' && ph !== phase) continue;
      applyDefEffect(eff, item.name || item._kind);
    }

    // Active defender unit abilities (skip requiresLeaderAlive/requiresAttachedLeader buffs if attached Leader was sniped or unit is standalone!)
    const defHasLeader = Boolean(defender.attachedLeader || (Array.isArray(defender.attachedLeaders) && defender.attachedLeaders.length > 0));
    const activeAbilities = getEnrichedUnitAbilities(defender).filter((ab) => {
      if (!ab) return false;
      const resolved = resolveUnitAbilityForOpts(ab, o);
      if (!resolved) return false;
      const abRole = resolved.role;
      const abPhase = resolved.phase;
      if (abRole !== 'defender' && abRole !== 'both') return false;
      if (abPhase !== 'both' && abPhase !== phase) return false;
      if ((ab.requiresLeaderAlive || ab.requiresAttachedLeader) && o.leaderAlive === false) return false;
      const effDefault = ab.requiresAttachedLeader ? (defHasLeader && Boolean(ab.defaultActive)) : Boolean(ab.defaultActive);
      const toggled = o.activeAbilities && ab.id in o.activeAbilities
        ? o.activeAbilities[ab.id]
        : effDefault;
      return Boolean(toggled);
    });
    for (const ab of activeAbilities) {
      const resolved = resolveUnitAbilityForOpts(ab, o);
      applyDefEffect(resolved.effect || {}, resolved.label || 'Ability');
    }

    const effT = Math.max(1, baseT + (Number(o.toughnessMod) || 0) + modT);
    const svFromSet = modSetSv ? Math.min(baseSv, modSetSv) : baseSv;
    const effSv = Math.max(2, Math.min(7, svFromSet - modSaveImprove));

    if (modInv) {
      effInv = effInv ? Math.min(effInv, modInv) : modInv;
    }

    if (o.invOverride) {
      const ov = Number(o.invOverride);
      if (ov >= 2 && ov <= 6) {
        effInv = effInv ? Math.min(effInv, ov) : ov;
        invNotes.push(`Override ${ov}+ Inv`);
      }
    }

    const baseFnp = o.fnp ? Number(o.fnp) : (activeStats.Fnp ? Number(activeStats.Fnp) : null);
    const fnp = modFnp ? (baseFnp ? Math.min(baseFnp, modFnp) : modFnp) : baseFnp;
    const fnpMortal = modFnpMortal ? (fnp ? Math.min(fnp, modFnpMortal) : modFnpMortal) : fnp;
    const fnpPsychic = modFnpPsychic ? (fnp ? Math.min(fnp, modFnpPsychic) : modFnpPsychic) : fnp;
    const fnpMortalOnly = (modFnpMortal && (!fnp || modFnpMortal < fnp)) ? modFnpMortal : null;
    const fnpPsychicOnly = (modFnpPsychic && (!fnp || modFnpPsychic < fnp)) ? modFnpPsychic : null;
    const stealth = Boolean(o.stealth) || modStealth;
    const inCover = typeof o.coverOverride === 'boolean' ? o.coverOverride : Boolean(o.inCover) || modCover;
    const armorOfContempt = Boolean(o.armorOfContempt) || modAoC;
    const damageMod = (o.damageMod && o.damageMod !== 'none') ? o.damageMod : (modDmgMod || 'none');
    const saveReroll = bestReroll(o.saveReroll || 'none', modSaveReroll);
    const models = Math.max(1, Number(o.models !== undefined ? o.models : defender.models) || 1);
    const baseW = Math.max(1, Number(defender.stats.W) || 1);
    const W = Math.max(1, baseW + (defender.attachedLeader ? 0 : modW));
    const woundedFirstModelHp = o.woundedFirstModelHp && o.woundedFirstModelHp < W
      ? Math.max(1, Number(o.woundedFirstModelHp))
      : W;

    const ldrs = Array.isArray(defender.attachedLeaders) && defender.attachedLeaders.length
      ? defender.attachedLeaders
      : (defender.attachedLeader ? [defender.attachedLeader] : []);
    const ldr = ldrs[0] || null;
    const attachedCharDefs = ldrs.map((c, idx) => {
      const cModels = Math.max(1, Number(c.models) || 1);
      const cBaseW = Math.max(1, Number(c.stats && c.stats.W) || 4);
      const cW = Math.max(1, cBaseW + (idx === 0 ? modW : 0));
      const isSup = Boolean(c.isSupport || c.role === 'support');
      const cBaseFnp = (c.stats && c.stats.Fnp) ? Number(c.stats.Fnp) : null;
      const cFnpCand = [cBaseFnp, fnp, (!o.bodyguardDead ? modLeaderFnp : null)].filter(Boolean);
      return {
        id: c.id || `char-${idx}`,
        name: c.name || (isSup ? 'Support Character' : 'Leader'),
        role: isSup ? 'support' : 'leader',
        isSupport: isSup,
        models: cModels,
        W: cW,
        maxHp: cModels * cW,
        Sv: Math.max(2, Math.min(7, Number(c.stats && c.stats.Sv) || effSv)),
        Inv: (c.stats && c.stats.Inv) ? Number(c.stats.Inv) : null,
        fnp: cFnpCand.length ? Math.min(...cFnpCand) : null
      };
    });
    const leaderModels = attachedCharDefs.reduce((s, c) => s + c.models, 0);
    const leaderTotalHp = attachedCharDefs.reduce((s, c) => s + c.maxHp, 0);
    const leaderW = attachedCharDefs.length > 0 ? attachedCharDefs[0].W : 0;

    const baseOC = Number(defender.stats && defender.stats.OC) || 0;
    const effOC = battleShocked ? 0 : baseOC;
    const baseLoneOp = getLoneOperativeRange(defender);
    const effAutoLoneOp = Math.max(baseLoneOp, modLoneOp);
    const loneOperativeRange = o.loneOperative === false
      ? 0
      : (Number(o.loneOperativeRange) > 0
        ? Number(o.loneOperativeRange)
        : (o.loneOperative === true ? Math.max(12, effAutoLoneOp) : effAutoLoneOp));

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
      baseOC,
      effOC,
      battleShocked,
      loneOperativeRange,
      models,
      woundedFirstModelHp,
      hasLeader: Boolean(ldr),
      attachedLeader: ldr,
      attachedCharDefs,
      leaderModels,
      leaderW,
      leaderTotalHp,
      fnp,
      fnpMortal,
      fnpPsychic,
      fnpMortalOnly,
      fnpPsychicOnly,
      stealth,
      stealthBeyond,
      inCover,
      armorOfContempt,
      damageMod,
      saveReroll,
      dutyEternalActive,
      defHitPenalty,
      defHitPenaltyPsychic,
      minusOneToWound,
      minusOneToWoundPsychic,
      keywords: normalizeKeywords(defender.keywords),
      activeAbilities,
      defEnhancements
    };
  }

  function syncAttachedSummary(state) {
    if (!state || !Array.isArray(state.attachedPools)) return state;
    let totalModels = 0;
    let totalHp = 0;
    let firstLiving = null;
    for (const p of state.attachedPools) {
      totalModels += p.survivingModels;
      if (p.survivingModels > 0) {
        totalHp += (p.survivingModels - 1) * p.maxW + p.woundedModelHp;
        if (!firstLiving) firstLiving = p;
      }
    }
    state.leaderModels = totalModels;
    state.leaderTotalHp = totalHp;
    state.leaderHp = firstLiving ? firstLiving.woundedModelHp : 0;
    state.leaderMaxW = firstLiving ? firstLiving.maxW : (state.attachedPools[0] ? state.attachedPools[0].maxW : 0);
    return state;
  }

  function createUnitCombatState(effDef, useWoundedFirst) {
    const startBody = effDef.models;
    const firstHp = useWoundedFirst ? effDef.woundedFirstModelHp : effDef.W;
    const charDefs = Array.isArray(effDef.attachedCharDefs) ? effDef.attachedCharDefs : [];
    const attachedPools = charDefs.map((c) => ({
      id: c.id,
      name: c.name,
      role: c.role,
      isSupport: c.isSupport,
      survivingModels: c.models,
      startModels: c.models,
      woundedModelHp: c.W,
      maxW: c.W,
      maxHp: c.maxHp,
      fnp: c.fnp || null,
      dmgTaken: 0,
      slain: 0
    }));
    const startLdrModels = attachedPools.reduce((s, p) => s + p.startModels, 0);
    const leaderTotalMaxHp = attachedPools.reduce((s, p) => s + p.maxHp, 0);
    const state = {
      survivingModels: startBody,
      startBodyModels: startBody,
      woundedModelHp: firstHp,
      maxW: effDef.W,
      bodyMaxHp: (startBody - 1) * effDef.W + firstHp,
      bodyDmgTaken: 0,
      bodySlain: 0,
      attachedPools,
      leaderModels: startLdrModels,
      startLeaderModels: startLdrModels,
      leaderHp: attachedPools[0] ? attachedPools[0].woundedModelHp : 0,
      leaderMaxW: attachedPools[0] ? attachedPools[0].maxW : 0,
      leaderTotalHp: leaderTotalMaxHp,
      leaderTotalMaxHp
    };
    return syncAttachedSummary(state);
  }

  function getStateHpSummary(state) {
    const bodyHp = state.survivingModels > 0
      ? (state.survivingModels - 1) * state.maxW + state.woundedModelHp
      : 0;
    let ldrHp = 0;
    let ldrMaxHp = 0;
    const attachedChars = [];
    if (Array.isArray(state.attachedPools) && state.attachedPools.length > 0) {
      for (const p of state.attachedPools) {
        const pHp = p.survivingModels > 0 ? (p.survivingModels - 1) * p.maxW + p.woundedModelHp : 0;
        ldrHp += pHp;
        ldrMaxHp += p.maxHp;
        attachedChars.push({
          id: p.id,
          name: p.name,
          role: p.role,
          isSupport: p.isSupport,
          hp: pHp,
          maxHp: p.maxHp,
          models: p.survivingModels,
          maxModels: p.startModels,
          maxW: p.maxW
        });
      }
    } else if ((state.leaderModels || 0) > 0 || (state.startLeaderModels || 0) > 0) {
      ldrHp = (state.leaderModels || 0) > 0
        ? (state.leaderModels - 1) * (state.leaderMaxW || 0) + (state.leaderHp || 0)
        : 0;
      ldrMaxHp = state.leaderTotalMaxHp || (state.startLeaderModels || 0) * (state.leaderMaxW || 0);
    }
    return {
      bodyHp,
      bodyMaxHp: state.bodyMaxHp !== undefined ? state.bodyMaxHp : (state.startBodyModels || 1) * state.maxW,
      ldrHp,
      ldrMaxHp,
      totalHp: bodyHp + ldrHp,
      attachedChars
    };
  }

  function isOneShotWeapon(weapon) {
    return Boolean(weapon && Array.isArray(weapon.abilities) && weapon.abilities.some((a) => String(a.id || '').toUpperCase() === 'ONE SHOT'));
  }

  function parseWeaponRangeInches(rangeStr) {
    if (!rangeStr) return 0;
    const s = String(rangeStr).trim();
    if (/melee/i.test(s)) return 0;
    const m = s.match(/(\d+(?:\.\d+)?)/);
    return m ? Number(m[1]) : 0;
  }

  function getLoneOperativeRange(unit) {
    if (!unit) return 0;
    // Official 11th Ed Core Rules: Lone Operative applies only when NOT part of an Attached Unit
    if (unit.attachedLeader || (Array.isArray(unit.attachedLeaders) && unit.attachedLeaders.length > 0)) return 0;
    for (const tag of (unit.coreAbilities || [])) {
      const s = String(typeof tag === 'string' ? tag : (tag && tag.name) || '');
      const m = s.match(/lone\s+operative(?:\s+(\d+)"?)?/i);
      if (m) return m[1] ? Number(m[1]) : 12;
    }
    for (const ab of (unit.abilities || [])) {
      const s = String((ab && ab.name) || '');
      const m = s.match(/lone\s+operative(?:\s+(\d+)"?)?/i);
      if (m) return m[1] ? Number(m[1]) : 12;
    }
    return 0;
  }

  function getDeadlyDemiseExpr(unit) {
    if (!unit) return null;
    for (const tag of (unit.coreAbilities || [])) {
      const m = String(tag || '').match(/deadly\s+demise\s+([0-9d+]+)/i);
      if (m) return m[1].toUpperCase();
    }
    for (const ab of (unit.abilities || [])) {
      const m = String((ab && ab.name) || '').match(/deadly\s+demise\s+([0-9d+]+)/i);
      if (m) return m[1].toUpperCase();
    }
    return null;
  }

  function parseModelReviveAbility(ab) {
    if (!ab) return null;
    const name = String(ab.name || '').trim();
    const desc = String(ab.description || '').replace(/\s+/g, ' ').trim();
    if (!name && !desc) return null;
    // Exclude aura/target-other-unit abilities (e.g. Spiritseer targeting another Wraith unit within 6")
    if (/\bselect\s+one\s+friendly\b/i.test(desc)) return null;
    const isCmdOrMedic = /\bcommand\s+phase\b/i.test(desc) || /\b(?:narthecium|medikit|medi-kit|medi-pack|healing\s+serum|cult\s+icon|sacred\s+healing|harmonic\s+alignment|fleshcraft|rage\s+eternal|healing\s+tears|choice\s+samples)\b/i.test(name);
    if (!isCmdOrMedic) return null;
    const mRet = desc.match(/\breturn\s+(?:up\s+to\s+)?(d3\+1|d3|d6|one|two|three|[1-6])\s+destroyed\b/i);
    if (mRet) {
      const tok = mRet[1].toUpperCase();
      const wordMap = { ONE: 1, TWO: 2, THREE: 3 };
      if (/^D/.test(tok)) {
        return { name: name || 'Model Revival', models: null, modelsExpr: tok, healExpr: null };
      }
      const n = wordMap[tok] || parseInt(tok, 10) || 1;
      return { name: name || 'Model Revival', models: n, modelsExpr: null, healExpr: null };
    }
    if (/\bnarthecium\b/i.test(name)) {
      const mHeal = desc.match(/\bheals?\s+(d3\+1|d3|d6|\d+)\s+wounds?\b/i);
      if (mHeal) {
        return { name, models: null, modelsExpr: null, healExpr: mHeal[1].toUpperCase() };
      }
    }
    return null;
  }

  function getBetweenRoundRegenInfo(unit, sideOpts) {
    if (!unit) return null;
    const mode = sideOpts && sideOpts.regenMode ? String(sideOpts.regenMode) : 'off';
    if (mode === 'off') return null;
    if (mode === 'd3') return { kind: 'reanimation', expr: 'D3', label: 'Reanimation Protocols (D3)' };
    if (mode === 'model') {
      return { kind: 'narthecium', models: 1, modelsExpr: null, requiresLeader: false, label: 'Narthecium (+1 Model)' };
    }
    const fac = String(unit.faction || '');
    const facAbs = (unit.factionAbilities || []).map((x) => String(x || '').toLowerCase());
    if (fac === 'Necrons' || facAbs.some((x) => x.includes('reanimation protocols'))) {
      return { kind: 'reanimation', expr: 'D3', label: 'Reanimation Protocols (D3)' };
    }
    const ldrs = Array.isArray(unit.attachedLeaders) ? unit.attachedLeaders : (unit.attachedLeader ? [unit.attachedLeader] : []);
    // 1. Check attached Leader revival abilities (requires surviving attached Leader)
    for (const ldr of ldrs) {
      for (const ab of (ldr && ldr.abilities) || []) {
        const parsed = parseModelReviveAbility(ab);
        if (parsed && (parsed.modelsExpr || parsed.models)) {
          return {
            kind: 'narthecium',
            models: parsed.models || 1,
            modelsExpr: parsed.modelsExpr || null,
            requiresLeader: true,
            label: parsed.modelsExpr
              ? `${parsed.name} (+${parsed.modelsExpr} Models)`
              : `${parsed.name} (+${parsed.models} Bodyguard)`
          };
        }
      }
    }
    if (ldrs.some((c) => /apothecary|sanguinary priest/i.test(c.name || ''))) {
      return { kind: 'narthecium', models: 1, modelsExpr: null, requiresLeader: true, label: 'Narthecium (+1 Bodyguard)' };
    }
    // 2. Check standalone/built-in unit medic or icon abilities (no attached Leader required)
    for (const ab of (unit.abilities || [])) {
      const parsed = parseModelReviveAbility(ab);
      if (parsed && (parsed.modelsExpr || parsed.models)) {
        return {
          kind: 'narthecium',
          models: parsed.models || 1,
          modelsExpr: parsed.modelsExpr || null,
          requiresLeader: false,
          label: parsed.modelsExpr
            ? `${parsed.name} (+${parsed.modelsExpr} Models)`
            : `${parsed.name} (+${parsed.models} Model${parsed.models > 1 ? 's' : ''})`
        };
      }
      if (parsed && parsed.healExpr) {
        return { kind: 'reanimation', expr: parsed.healExpr, label: `${parsed.name} (${parsed.healExpr}W)` };
      }
    }
    const hasLegacyNarthecium = (unit.abilities || []).some((a) => /narthecium|return one destroyed bodyguard/i.test(`${a.name || ''} ${a.description || ''}`));
    if (hasLegacyNarthecium) {
      return { kind: 'narthecium', models: 1, modelsExpr: null, requiresLeader: false, label: 'Narthecium (+1 Model)' };
    }
    return null;
  }

  function applyMortalWoundsToState(mwCount, state, effDef, rng, recordDice, isPsychic) {
    const fnpLog = [];
    let totalDamageApplied = 0;
    let bodyguardDamage = 0;
    let bodyguardSlain = 0;
    let leaderDamage = 0;
    let leaderSlainNow = 0;
    let modelsSlainNow = 0;
    const d = effDef || {};

    for (let i = 0; i < mwCount; i++) {
      const hasBody = state.survivingModels > 0;
      const hasLeader = (state.leaderModels || 0) > 0;
      if (!hasBody && !hasLeader) break;

      let targetPool = null;
      if (!hasBody && Array.isArray(state.attachedPools)) {
        targetPool = state.attachedPools.find((p) => p.survivingModels > 0) || null;
      }
      const poolFnp = targetPool ? targetPool.fnp : null;
      const fnpCands = [poolFnp, d.fnp, d.fnpMortal, isPsychic ? d.fnpPsychic : null].filter(Boolean);
      const fnpVal = fnpCands.length ? Math.min(...fnpCands) : null;
      if (fnpVal) {
        const fRoll = rollD(6, rng);
        const ignored = fRoll >= fnpVal;
        if (recordDice) fnpLog.push({ face: fRoll, ignored, isDev: true, passAt: fnpVal });
        if (ignored) continue;
      }

      totalDamageApplied += 1;
      if (hasBody) {
        bodyguardDamage += 1;
        state.bodyDmgTaken = (state.bodyDmgTaken || 0) + 1;
        state.woundedModelHp -= 1;
        if (state.woundedModelHp <= 0) {
          state.survivingModels -= 1;
          modelsSlainNow += 1;
          bodyguardSlain += 1;
          state.bodySlain = (state.bodySlain || 0) + 1;
          state.woundedModelHp = state.survivingModels > 0 ? (d.W || state.maxW || 1) : 0;
        }
      } else if (targetPool) {
        leaderDamage += 1;
        targetPool.dmgTaken += 1;
        targetPool.woundedModelHp -= 1;
        if (targetPool.woundedModelHp <= 0) {
          targetPool.survivingModels -= 1;
          targetPool.slain += 1;
          modelsSlainNow += 1;
          leaderSlainNow += 1;
          targetPool.woundedModelHp = targetPool.survivingModels > 0 ? targetPool.maxW : 0;
        }
        syncAttachedSummary(state);
      } else if (hasLeader) {
        leaderDamage += 1;
        state.leaderHp -= 1;
        if (state.leaderHp <= 0) {
          state.leaderModels -= 1;
          modelsSlainNow += 1;
          leaderSlainNow += 1;
          state.leaderHp = state.leaderModels > 0 ? (state.leaderMaxW || d.leaderW || 4) : 0;
        }
      }
    }

    return { totalDamageApplied, bodyguardDamage, bodyguardSlain, leaderDamage, leaderSlainNow, modelsSlainNow, fnpLog };
  }

  function applyBetweenRoundRegen(unit, state, sideOpts, rng) {
    const info = getBetweenRoundRegenInfo(unit, sideOpts);
    if (!info) return null;
    const totalAliveNow = (state.survivingModels || 0) + (state.leaderModels || 0);
    if (totalAliveNow <= 0) return null;

    if (info.kind === 'narthecium') {
      const maxBody = state.startBodyModels || 0;
      const missing = maxBody - (state.survivingModels || 0);
      const canRevive = info.requiresLeader ? (state.leaderModels || 0) > 0 : (state.survivingModels || 0) > 0;
      if (missing > 0 && canRevive) {
        const rolled = info.modelsExpr ? rollDiceExpr(parseDiceExpr(info.modelsExpr), rng) : (Number(info.models) || 1);
        const revived = Math.max(0, Math.min(missing, rolled));
        if (revived > 0) {
          state.survivingModels += revived;
          if (state.woundedModelHp <= 0) state.woundedModelHp = state.maxW;
          return {
            label: info.label,
            woundsRestored: revived * state.maxW,
            modelsRestored: revived,
            roll: info.modelsExpr ? rolled : null,
            rollLabel: info.modelsExpr ? `REVIVE (${info.modelsExpr})` : null
          };
        }
      }
      return null;
    }

    const roll = rollDiceExpr(parseDiceExpr(info.expr || 'D3'), rng);
    let rem = roll;
    let woundsRestored = 0;
    let modelsRestored = 0;
    const maxBody = state.startBodyModels || state.survivingModels;
    if (state.survivingModels > 0 && state.woundedModelHp < state.maxW && rem > 0) {
      const heal = Math.min(rem, state.maxW - state.woundedModelHp);
      state.woundedModelHp += heal;
      rem -= heal;
      woundsRestored += heal;
    }
    while (rem > 0 && state.survivingModels < maxBody) {
      state.survivingModels += 1;
      modelsRestored += 1;
      const grantHp = Math.min(rem, state.maxW);
      state.woundedModelHp = grantHp;
      rem -= grantHp;
      woundsRestored += grantHp;
    }
    if (rem > 0 && Array.isArray(state.attachedPools)) {
      for (const p of state.attachedPools) {
        if (p.survivingModels > 0 && p.woundedModelHp < p.maxW && rem > 0) {
          const heal = Math.min(rem, p.maxW - p.woundedModelHp);
          p.woundedModelHp += heal;
          rem -= heal;
          woundsRestored += heal;
        }
      }
      syncAttachedSummary(state);
    }
    if (woundsRestored <= 0 && modelsRestored <= 0) return null;
    return { label: info.label, woundsRestored, modelsRestored, roll };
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

    const baseWeaponIsPsychic = Array.isArray(weapon.abilities) && weapon.abilities.some((a) => a && a.id === 'PSYCHIC');
    const passesTargetGate = (effObj) => {
      if (!effObj) return true;
      if (effObj.psychicOnly && !baseWeaponIsPsychic) return false;
      if (effObj.targetKeyword && !checkTargetKeywordsAny(effObj.targetKeyword, effDef.keywords)) return false;
      if (effObj.excludeTargetKeyword && checkTargetKeywordsAny(effObj.excludeTargetKeyword, effDef.keywords)) return false;
      return true;
    };

    // Collect active attacker datasheet abilities applicable to this phase
    const atkHasLeader = Boolean(attacker.attachedLeader || (Array.isArray(attacker.attachedLeaders) && attacker.attachedLeaders.length > 0));
    const activeAtkResolved = getEnrichedUnitAbilities(attacker).map((ab) => resolveUnitAbilityForOpts(ab, atkOpts)).filter((res) => {
      if (!res || !res.ab) return false;
      const ab = res.ab;
      const abRole = res.role;
      const abPhase = res.phase;
      if (abRole !== 'attacker' && abRole !== 'both') return false;
      if (abPhase !== 'both' && abPhase !== phase) return false;
      if (ab.requiresCharge && !atkOpts.charged) return false;
      if ((ab.requiresLeaderAlive || ab.requiresAttachedLeader) && atkOpts.leaderAlive === false) return false;
      const effDefault = ab.requiresAttachedLeader ? (atkHasLeader && Boolean(ab.defaultActive)) : Boolean(ab.defaultActive);
      const toggled = atkOpts.activeAbilities && ab.id in atkOpts.activeAbilities
        ? atkOpts.activeAbilities[ab.id]
        : effDefault;
      if (!toggled) return false;
      if (!passesTargetGate(res.effect)) return false;
      return true;
    });
    const activeAtkAbilities = activeAtkResolved.map((r) => r.ab);

    // Helper to merge standardized ability/enhancement/leader buff payloads
    const grantedAbilities = [];
    let abilityHitMod = 0;
    let abilityWoundMod = 0;
    let abilityStrengthMod = 0;
    let abilityApMod = 0;
    let abilityAttacksMod = 0;
    let abilitySetAttacks = null;
    let abilityDamageMod = 0;
    let abilityBsImprove = 0;
    let abilityWsImprove = 0;
    let abilityTargetToughnessMod = 0;
    let abilityCritHitOn = 6;
    let abilityCritWoundOn = 6;
    let abilityHitReroll = 'none';
    let abilityWoundReroll = 'none';
    let damageReroll = false;

    const RANGED_ONLY_GRANT_IDS = new Set(['ASSAULT', 'HEAVY', 'IGNORES COVER', 'RAPID FIRE', 'MELTA', 'BLAST', 'INDIRECT FIRE', 'CLOSE-QUARTERS']);
    const MELEE_ONLY_GRANT_IDS = new Set(['LANCE', 'CLEAVE', 'EXTRA ATTACKS']);

    const pushGrantedAb = (abObj, sourceLabel) => {
      if (!abObj || !abObj.id) return;
      if (phase === 'fighting' && RANGED_ONLY_GRANT_IDS.has(abObj.id)) return;
      if (phase === 'shooting' && MELEE_ONLY_GRANT_IDS.has(abObj.id)) return;
      grantedAbilities.push({ ...abObj, fromEnhancement: sourceLabel });
    };

    const applyOffEffect = (e, sourceLabel) => {
      if (!e) return;
      if (e.grantAbility) pushGrantedAb(e.grantAbility, sourceLabel);
      if (Array.isArray(e.grantAbilities)) {
        for (const ga of e.grantAbilities) pushGrantedAb(ga, sourceLabel);
      }
      if (e.grantShootingAbility && phase === 'shooting') pushGrantedAb(e.grantShootingAbility, sourceLabel);
      if (e.grantLethalHits) pushGrantedAb({ id: 'LETHAL HITS', condition: e.lethalCondition || undefined }, sourceLabel);
      if (e.grantSustainedHits) pushGrantedAb({ id: 'SUSTAINED HITS', value: Number(e.grantSustainedHits) || 1 }, sourceLabel);
      if (e.grantDevastatingWounds) pushGrantedAb({ id: 'DEVASTATING WOUNDS' }, sourceLabel);
      if (e.grantIgnoresCover && phase === 'shooting') pushGrantedAb({ id: 'IGNORES COVER' }, sourceLabel);
      if (e.grantLance && phase === 'fighting') pushGrantedAb({ id: 'LANCE' }, sourceLabel);
      if (e.grantPrecision) pushGrantedAb({ id: 'PRECISION' }, sourceLabel);
      if (e.grantTwinLinked) pushGrantedAb({ id: 'TWIN-LINKED' }, sourceLabel);
      if (e.hitMod) abilityHitMod += Number(e.hitMod);
      if (e.woundMod) abilityWoundMod += Number(e.woundMod);
      if (e.strengthMod) abilityStrengthMod += Number(e.strengthMod);
      if (e.addS) abilityStrengthMod += Number(e.addS);
      if (e.apMod) abilityApMod += Number(e.apMod);
      if (e.attacksMod) abilityAttacksMod += Number(e.attacksMod);
      if (e.addA) abilityAttacksMod += Number(e.addA);
      if (e.setAttacks) abilitySetAttacks = Math.max(abilitySetAttacks || 0, Number(e.setAttacks));
      if (e.damageMod) abilityDamageMod += Number(e.damageMod);
      if (e.addD) abilityDamageMod += Number(e.addD);
      if (e.bsImprove && phase === 'shooting') abilityBsImprove += Number(e.bsImprove);
      if (e.wsImprove && phase === 'fighting') abilityWsImprove += Number(e.wsImprove);
      if (e.targetToughnessMod) abilityTargetToughnessMod += Number(e.targetToughnessMod);
      if (e.critHitOn) abilityCritHitOn = Math.min(abilityCritHitOn, Number(e.critHitOn));
      if (e.critWoundOn) abilityCritWoundOn = Math.min(abilityCritWoundOn, Number(e.critWoundOn));
      if (e.hitReroll) abilityHitReroll = bestReroll(abilityHitReroll, e.hitReroll);
      if (e.woundReroll) abilityWoundReroll = bestReroll(abilityWoundReroll, e.woundReroll);
      if (e.damageReroll) damageReroll = true;
      if (Array.isArray(e.condEffects)) {
        for (const ce of e.condEffects) {
          if (ce && passesTargetGate(ce)) applyOffEffect(ce, sourceLabel);
        }
      }
    };

    for (const res of activeAtkResolved) {
      applyOffEffect(res.effect || {}, res.label);
    }

    // Apply equipped Attacker Enhancements for this phase (enforcing charge, choice & target keyword gates!)
    const atkEnhancements = (atkOpts.enhancements || []).map((en) => resolveEnhancementWithChoice(en, atkOpts.enhancementChoices && atkOpts.enhancementChoices[en && en.id])).filter((en) => {
      if (!en) return false;
      const enRole = en.role || 'both';
      const enPhase = en.phase || 'both';
      if (enRole !== 'attacker' && enRole !== 'both') return false;
      if (enPhase !== 'both' && enPhase !== phase) return false;
      if (en.requiresCharge && !atkOpts.charged) return false;
      if (!passesTargetGate(en.effect)) return false;
      return true;
    });
    for (const en of atkEnhancements) {
      applyOffEffect(en.effect || {}, en.name);
    }

    // Apply active Detachment Rules & Combat Stratagems (offensive or hybrid, gating charge, Battle-shock, choices & target keywords!)
    const atkBattleShocked = Boolean(atkOpts.battleShocked);
    const atkDetChoices = atkOpts.detachmentRuleChoices || {};
    const atkStratChoices = atkOpts.stratagemChoices || {};
    const atkExtras = [
      ...(atkOpts.detachmentRules || []).map((r) => resolveDetachmentRuleWithChoice(r, r && atkDetChoices[r.id])).filter(Boolean),
      ...(atkBattleShocked ? [] : (atkOpts.stratagems || []).map((s) => resolveStratagemWithChoice(s, s && atkStratChoices[s.id])).filter(Boolean))
    ];
    for (const item of atkExtras) {
      const eff = item && (item.combatEffect || item.effect);
      if (!eff || !Object.keys(eff).length) continue;
      const role = item.combatRole || item.role || 'both';
      const ph = item.combatPhase || item.phase || 'both';
      if (role !== 'attacker' && role !== 'both') continue;
      if (ph !== 'both' && ph !== phase) continue;
      if (item.requiresCharge && !atkOpts.charged) continue;
      if (!passesTargetGate(eff)) continue;
      applyOffEffect(eff, item.name || 'Detachment/Stratagem');
    }

    const allAbilities = mergeAbilityList(weapon.abilities, grantedAbilities);

    const rawDist = (opts && opts.combatDistance != null && opts.combatDistance !== '')
      ? Number(opts.combatDistance)
      : ((atkOpts.combatDistance != null && atkOpts.combatDistance !== '') ? Number(atkOpts.combatDistance) : null);
    const combatDistance = (Number.isFinite(rawDist) && rawDist > 0) ? rawDist : null;
    const weaponRange = phase === 'shooting' ? parseWeaponRangeInches(weapon.range) : 0;
    const effectiveWithinHalfRange = (phase === 'shooting' && combatDistance !== null && weaponRange > 0)
      ? (combatDistance <= (weaponRange / 2))
      : Boolean(atkOpts.withinHalfRange);
    const isOverwatchOpt = Boolean(atkOpts.overwatchMode || (opts && opts.overwatchMode));
    const targetHasStealth = effDef.stealth || (phase === 'shooting' && !isOverwatchOpt &&
      combatDistance !== null && effDef.stealthBeyond !== null && combatDistance > effDef.stealthBeyond);
    const effectiveEngaged = Boolean(atkOpts.engaged) || (combatDistance !== null && combatDistance <= 1);
    const isEngagedShooting = phase === 'shooting' && effectiveEngaged && !isOverwatchOpt;
    const engPerm = isEngagedShooting
      ? getEngagedShootingPermission(attacker, weapon, atkOpts, defender, allAbilities)
      : { allowed: true, blockedByEngaged: false, blockedByBlast: false, blockedReason: '', blastOverrideSource: '', ignoreHitPenalty: false, ignoreHitPenaltySource: '', blastSelfMwOn1: false };
    const blockedByFiringDeckOw = Boolean(phase === 'shooting' && isOverwatchOpt && weapon.isFiringDeckWeapon);
    const blockedByEngaged = Boolean(isEngagedShooting && !engPerm.allowed);
    const blockedByBlast = Boolean(isEngagedShooting && engPerm.blockedByBlast);
    const blockedByLoneOp = phase === 'shooting' && combatDistance !== null && effDef.loneOperativeRange > 0 && combatDistance > effDef.loneOperativeRange;
    const outOfWeaponRange = phase === 'shooting' && combatDistance !== null && weaponRange > 0 && combatDistance > weaponRange;
    const outOfRange = blockedByFiringDeckOw || blockedByEngaged || blockedByLoneOp || outOfWeaponRange;
    const outOfRangeReason = blockedByFiringDeckOw
      ? 'Firing Deck cannot fire in Overwatch (Shooting phase only)'
      : (blockedByEngaged
        ? engPerm.blockedReason
        : (blockedByLoneOp
          ? `Blocked by Lone Operative (${combatDistance}" > ${effDef.loneOperativeRange}")`
          : (outOfWeaponRange ? `Out of range (${combatDistance}" > ${weaponRange}")` : '')));

    // Evaluate each weapon ability against target keywords & tactical state
    const abilityStatus = allAbilities.map((ab) => {
      const condOk = checkKeywordCondition(ab.condition, effDef.keywords);
      let active = condOk;
      let reason = condOk ? 'Active' : `Requires ${ab.condition}`;

      if (ab.id === 'ANTI') {
        active = checkKeywordCondition(ab.keyword, effDef.keywords);
        reason = active ? `Active vs ${ab.keyword}` : `Target lacks ${ab.keyword}`;
      } else if (ab.id === 'RAPID FIRE') {
        active = phase === 'shooting' && effectiveWithinHalfRange && !outOfRange;
        reason = combatDistance !== null && weaponRange > 0
          ? (active ? `Active (${combatDistance}" ≤ ${weaponRange / 2}" half range)` : `Needs ≤ ${weaponRange / 2}" (at ${combatDistance}")`)
          : (active ? 'Active (within half range)' : 'Requires half range');
      } else if (ab.id === 'MELTA') {
        active = phase === 'shooting' && effectiveWithinHalfRange && !outOfRange;
        reason = combatDistance !== null && weaponRange > 0
          ? (active ? `Active (+${ab.value || 1} Dmg at ${combatDistance}" ≤ ${weaponRange / 2}")` : `Needs ≤ ${weaponRange / 2}" (at ${combatDistance}")`)
          : (active ? `Active (+${ab.value || 1} Dmg at half range)` : 'Requires half range');
      } else if (ab.id === 'CONVERSION') {
        if (combatDistance !== null) {
          active = phase === 'shooting' && combatDistance > 12 && !outOfRange && !effectiveEngaged;
          reason = active
            ? `Active (4+ Crit at ${combatDistance}" > 12")`
            : (effectiveEngaged ? 'Disabled in Engagement Range (≤1")' : `Needs > 12" (at ${combatDistance}")`);
        } else {
          const halfForcesClose = Boolean(atkOpts.withinHalfRange && weaponRange > 0 && (weaponRange / 2) <= 12);
          active = phase === 'shooting' && !outOfRange && !effectiveEngaged && !halfForcesClose;
          reason = effectiveEngaged
            ? 'Disabled in Engagement Range (≤1")'
            : (halfForcesClose ? `Needs > 12" (within ${weaponRange / 2}" half range)` : 'Active (4+ Crit when > 12")');
        }
      } else if (ab.id === 'BLAST') {
        const bonus = Math.floor(targetModelCount / 5) * (Number(ab.value) || 1);
        if (blockedByBlast) {
          active = false;
          reason = 'Blocked in Engagement Range (11th Ed Sec. 10.06 / 24.04)';
        } else {
          active = phase === 'shooting' && bonus > 0 && !outOfRange;
          const ovNote = (isEngagedShooting && engPerm.blastOverrideSource) ? ` · Allowed via ${engPerm.blastOverrideSource}` : '';
          reason = bonus > 0 ? `+${bonus} A (${targetModelCount} target models)${ovNote}` : `Need 5+ target models${ovNote}`;
        }
      } else if (ab.id === 'CLEAVE') {
        const bonus = Math.floor(targetModelCount / 5) * (Number(ab.value) || 1);
        active = phase === 'fighting' && bonus > 0;
        reason = bonus > 0 ? `+${bonus} A (${targetModelCount} target models)` : 'Need 5+ target models';
      } else if (ab.id === 'HEAVY') {
        active = phase === 'shooting' && Boolean(atkOpts.movedLe3) && !effectiveEngaged;
        reason = effectiveEngaged
          ? 'Disabled while Engaged (11th Ed Sec. 24.16)'
          : (active ? '+1 Hit (moved ≤ 3")' : 'Requires moving ≤ 3"');
      } else if (ab.id === 'LANCE') {
        active = phase === 'fighting' && Boolean(atkOpts.charged);
        reason = active ? '+1 Wound (Charged)' : 'Requires Charge move';
      } else if (ab.id === 'IGNORES COVER') {
        const coreRules = getActiveCoreRuleOverrides(opts && opts.ruleOverrides);
        if (targetHasStealth && coreRules.stealthBlocksIgnoresCover) {
          active = false;
          reason = 'Blocked by Target [STEALTH] (11th Ed Sec. 24.18)';
        } else if (effDef.inCover || targetHasStealth || (atkOpts.indirectFire && allAbilities.some((x) => x.id === 'INDIRECT FIRE'))) {
          active = true;
          reason = 'Negates Benefit of Cover';
        } else {
          active = false;
          reason = 'Target has no Cover';
        }
      } else if (ab.id === 'INDIRECT FIRE') {
        const coreRules = getActiveCoreRuleOverrides(opts && opts.ruleOverrides);
        const indUnspot = Number(coreRules.indirectUnspottedMin) === 4 ? 4 : 6;
        active = phase === 'shooting' && Boolean(atkOpts.indirectFire);
        reason = active
          ? (atkOpts.indirectSpotted ? 'Indirect (Spotted+Stationary: 1–3 fail)' : `Indirect (Unspotted: 1–${indUnspot - 1} fail)`)
          : 'Direct LOS';
      }

      return { ...ab, active, reason };
    });

    const hasActive = (id) => abilityStatus.find((a) => a.id === id && a.active);
    const hasAny = (id) => abilityStatus.find((a) => a.id === id);

    const isTorrent = Boolean(hasAny('TORRENT'));
    const isPsychic = Boolean(hasAny('PSYCHIC'));
    const isExtraAttacks = Boolean(hasAny('EXTRA ATTACKS'));
    const isTwinLinked = Boolean(hasActive('TWIN-LINKED'));
    const isHazardous = Boolean(hasAny('HAZARDOUS'));
    const isIndirect = Boolean(hasActive('INDIRECT FIRE'));
    const hasIgnoresCoverEffective = Boolean(hasActive('IGNORES COVER'));

    // --- 1. EFFECTIVE ATTACKS PER WEAPON ---
    const baseARaw = (!isExtraAttacks && abilitySetAttacks) ? String(abilitySetAttacks) : weapon.A;
    const baseA = parseDiceExpr(baseARaw);
    let bonusFlatA = 0;
    let bonusDiceExprs = [];
    const aReasons = [];

    if (!isExtraAttacks && abilitySetAttacks) {
      aReasons.push(`Set A = ${abilitySetAttacks}`);
    }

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
    const weaponCount = outOfRange ? 0 : Math.max(0, Number(weapon.count) || 0);
    const effectiveADisplay = bonusDiceExprs.length > 0
      ? `${formatDiceExprWithFlatAdd(baseARaw, bonusFlatA)}+${bonusDiceExprs.map((d) => d.raw).join('+')}`
      : formatDiceExprWithFlatAdd(baseARaw, bonusFlatA);

    // --- 2. EFFECTIVE SKILL (BS/WS), BENEFIT OF COVER (11th Ed: BS -1 or Errata Override), & HIT ROLL ---
    const coreRules = getActiveCoreRuleOverrides(opts && opts.ruleOverrides);
    const baseSkill = isTorrent ? null : Math.max(2, Math.min(6, Number(weapon.skill) || 4));
    let effSkill = baseSkill;
    const skillReasons = [];

    // Benefit of Cover in 11th Edition (Sec 13.08): Worsens BS by 1 for ranged attacks (or +1 Armor Save if errata override enabled)
    const targetHasCover = phase === 'shooting' && (effDef.inCover || targetHasStealth || isIndirect);
    const coverApplies = !isTorrent && targetHasCover && !hasIgnoresCoverEffective;
    const coverSaveMode = coverApplies && coreRules.coverMode === 'save+1';

    if (!isTorrent && abilityBsImprove) {
      effSkill = Math.max(2, effSkill - abilityBsImprove);
      skillReasons.push(`-${abilityBsImprove} BS (Guided/Order/Ability)`);
    }
    if (!isTorrent && abilityWsImprove) {
      effSkill = Math.max(2, effSkill - abilityWsImprove);
      skillReasons.push(`-${abilityWsImprove} WS (Order/Ability)`);
    }
    if (coverApplies && !coverSaveMode) {
      // Official 11th Ed Sec. 03.05: BS/WS cannot be worsened past 6+ (or improved past 2+)
      effSkill = Math.min(6, effSkill + 1);
      if (targetHasStealth && coreRules.stealthBlocksIgnoresCover && hasAny('IGNORES COVER')) {
        skillReasons.push('BS+1 Cover (Stealth blocks Ignores Cover!)');
      } else if (targetHasStealth) {
        skillReasons.push('BS+1 Cover (Stealth)');
      } else if (isIndirect) {
        skillReasons.push('BS+1 Cover (Indirect Fire)');
      } else {
        skillReasons.push('BS+1 Benefit of Cover');
      }
    }

    // Hit roll modifiers (clamped to [-1, +1] per Core Rules)
    const effDefHitPen = (Number(effDef.defHitPenalty) || 0) + (isPsychic ? (Number(effDef.defHitPenaltyPsychic) || 0) : 0);
    let rawHitMod = (Number(atkOpts.hitMod) || 0) + abilityHitMod + effDefHitPen;
    if (effDef.defHitPenalty) skillReasons.push('-1 Hit (Target Defensive Aura)');
    else if (isPsychic && effDef.defHitPenaltyPsychic) skillReasons.push('-1 Hit (vs Psychic)');
    if (hasActive('HEAVY')) rawHitMod += 1;
    // Official 11th Ed Close-Quarters Shooting (10.06): Engaged Monsters/Vehicles suffer -1 Hit on non-[CLOSE-QUARTERS] ranged guns
    // unless a special ability (e.g. Line-breaker, Siege Shield, Close-quarters Warfare, Point-Blank Barrage, Ficklefire) waives it.
    const isCloseQuarters = Boolean(hasAny('CLOSE-QUARTERS') || hasAny('PISTOL'));
    if (isEngagedShooting && !blockedByEngaged && !isCloseQuarters && !isTorrent) {
      if (engPerm.ignoreHitPenalty) {
        skillReasons.push(`No Engaged -1 Hit (${engPerm.ignoreHitPenaltySource || 'Special Ability'})`);
      } else {
        rawHitMod -= 1;
        skillReasons.push('-1 Hit (Engaged Shooting)');
      }
    }
    let netHitMod = Math.max(-1, Math.min(1, rawHitMod));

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

    // Indirect Fire unmodified fail floor (11th Ed Sec 10.07) & Fire Overwatch (unmodified 6+ only, or unit/errata override; Torrent still auto-hits!)
    const isOverwatch = phase === 'shooting' && Boolean(atkOpts.overwatchMode || (opts && opts.overwatchMode)) && !isTorrent;
    const unitOwMin = getActiveUnitOverwatchThreshold(attacker, atkOpts, isOverwatch);
    const owHitMin = Math.min(Number(coreRules.overwatchHitOn) === 5 ? 5 : 6, unitOwMin);
    const indUnspottedMin = Number(coreRules.indirectUnspottedMin) === 4 ? 4 : 6;
    const indirectMinUnmod = isOverwatch ? owHitMin : (isIndirect ? (atkOpts.indirectSpotted ? 4 : indUnspottedMin) : 2);
    if (isOverwatch) {
      effSkill = owHitMin;
      netHitMod = 0;
      critHitThreshold = 6;
      skillReasons.push(`Fire Overwatch (Unmodified ${owHitMin}+ only)`);
    }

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

    const effTargetT = Math.max(1, effDef.effT + abilityTargetToughnessMod);
    const baseWoundNeeded = woundTargetNeeded(effS, effTargetT);
    let rawWoundMod = (Number(atkOpts.woundMod) || 0) + abilityWoundMod;
    if (hasActive('LANCE')) rawWoundMod += 1;
    if (effDef.dutyEternalActive && effS > effTargetT) rawWoundMod -= 1;
    if (effDef.minusOneToWound || (isPsychic && effDef.minusOneToWoundPsychic)) rawWoundMod -= 1;
    const netWoundMod = Math.max(-1, Math.min(1, rawWoundMod));
    const isPrecision = Boolean(hasActive('PRECISION'));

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

    // --- 4. SAVING THROW (NO COVER BONUS TO SAVE IN 11th ED unless Errata Override save+1 active!) ---
    // Under +1 Save Cover rules, models with Save 3+ or better cannot improve their save against AP 0 attacks.
    const coverSaveBlockedByAp0 = coverSaveMode && effAP === 0 && effDef.effSv <= 3;
    const coverSaveBonus = (coverSaveMode && !coverSaveBlockedByAp0) ? 1 : 0;
    if (coverSaveMode) {
      skillReasons.push(coverSaveBlockedByAp0
        ? 'Cover ignored vs AP 0 on Sv 3+ or better (Errata Override)'
        : '+1 Armour Save Benefit of Cover (Errata Override)');
    }
    const armorSaveNeeded = Math.max(2, effDef.effSv - effAP - coverSaveBonus); // e.g. 2 - (-2) = 4+
    const bestSaveNeeded = effDef.effInv ? Math.min(armorSaveNeeded, effDef.effInv) : armorSaveNeeded;
    const usingInvuln = Boolean(effDef.effInv && effDef.effInv < armorSaveNeeded);

    // --- 5. DAMAGE & MELTA (Official GW Rules Commentary Modifier Order: Divide/Halve -> Add/Subtract -> +Melta) ---
    const baseD = parseDiceExpr(weapon.D);
    const meltaAb = hasActive('MELTA');
    const meltaBonus = meltaAb ? (Number(meltaAb.value) || 1) : 0;
    const atkOptDmgBonus = (typeof atkOpts.damageMod === 'number' && Number.isFinite(atkOpts.damageMod)) ? atkOpts.damageMod : 0;
    const enhDamageBonus = abilityDamageMod + atkOptDmgBonus;

    function resolveSingleDamageValue(rawRoll) {
      let d = Math.max(1, rawRoll);
      // 1. Divide/Halve (round up) BEFORE Add/Subtract (+X D, -1 D)
      if (effDef.damageMod === 'half') d = Math.ceil(d / 2);
      // 2. Add/Subtract characteristic modifiers (+X D from Enhancements/Abilities/Strats, -1 D min 1)
      d += enhDamageBonus;
      if (effDef.damageMod === 'minus1') d = Math.max(1, d - 1);
      // 3. Apply [MELTA X] AFTER characteristic modifiers & minimum-1 floor
      d += meltaBonus;
      return Math.max(1, d);
    }

    // Exact expected single-hit damage (accounting for damage reroll if Eradicator Total Obliteration)
    function damageRollExpectations() {
      if (!baseD.isRandom) {
        const fixed = resolveSingleDamageValue(baseD.flat);
        return { base: fixed, standard: fixed, rerolled: fixed };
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
      const averageWithReroll = (threshold) => dist.reduce((s, x) => {
        const rd = resolveSingleDamageValue(x.val);
        return s + (rd < threshold ? baseMean : rd) * x.prob;
      }, 0);
      const standard = damageReroll ? averageWithReroll(baseMean) : baseMean;
      return { base: baseMean, standard, rerolled: averageWithReroll(standard) };
    }

    const damageRoll = damageRollExpectations();
    const avgDmgBeforeFnp = damageRoll.standard;
    // Official 11th Ed Scoped Feel No Pain:
    //  - Normal wounds: universal FNP, plus Psychic FNP if weapon has [PSYCHIC]
    //  - Devastating Wounds: universal FNP, Mortal Wound FNP, plus Psychic FNP if weapon has [PSYCHIC]
    const effFnpNormal = isPsychic ? (effDef.fnpPsychic || effDef.fnp || null) : (effDef.fnp || null);
    const effFnpDevList = [effDef.fnp, effDef.fnpMortal, isPsychic ? effDef.fnpPsychic : null].filter(Boolean);
    const effFnpDev = effFnpDevList.length ? Math.min(...effFnpDevList) : null;
    const fnpPassProb = effFnpNormal ? (7 - effFnpNormal) / 6 : 0;
    const devFnpPassProb = effFnpDev ? (7 - effFnpDev) / 6 : 0;
    const avgDmgAfterFnp = avgDmgBeforeFnp * (1 - fnpPassProb);
    const avgDevDmgAfterFnp = avgDmgBeforeFnp * (1 - devFnpPassProb);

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

    // FNP faces (1..6) — reflects scoped Psychic / Mortal Wound FNP when applicable
    const displayFnpVal = effFnpNormal || (hasDevastating ? effFnpDev : null);
    const fnpFaces = {};
    for (let f = 1; f <= 6; f++) {
      if (displayFnpVal && f >= displayFnpVal) {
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
        hitFaces[f] = { result: 'fail', label: isOverwatch ? `Overwatch Miss (Need ${owHitMin}+)` : (isIndirect ? `Indirect Fail (1–${indirectMinUnmod - 1})` : 'Fail') };
      } else if (f >= critHitThreshold) {
        hitFaces[f] = {
          result: 'crit',
          label: useLethalHits && sustainedExpr ? 'Lethal+Sust' : useLethalHits ? 'Lethal Crit' : sustainedExpr ? 'Sust Crit' : 'Crit Hit'
        };
      } else if (isOverwatch && f >= owHitMin) {
        hitFaces[f] = { result: 'success', label: 'Overwatch Hit' };
      } else if (!isOverwatch && f + netHitMod >= effSkill) {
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
    const expRawDamage = expUnsavedNormal * avgDmgAfterFnp + expDevWounds * avgDevDmgAfterFnp;

    // 11th Ed Hazardous: fails on unmodified 1–2 (or 1 only if Errata Override set)
    const hazardousFailMax = Number(coreRules.hazardousFailMax) === 1 ? 1 : 2;
    const expHazardFails = isHazardous ? weaponCount * (hazardousFailMax / 6) : 0;

    return {
      weapon,
      phase,
      weaponCount,
      effDef,
      abilityStatus,
      activeAtkAbilities,
      // Effective characteristics
      baseA: weapon.A,
      effectiveBaseA: baseARaw,
      effectiveA: effectiveADisplay,
      isPsychic,
      effFnpNormal,
      effFnpDev,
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
      hazardousFailMax,
      devWoundsSpillover: Boolean(coreRules.devWoundsSpillover),
      isExtraAttacks,
      isPrecision,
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
      atkCommandReroll: hasStratFlag(atkOpts, 'useCommandReroll', 'commandReroll'),
      defCommandReroll: hasStratFlag(defOpts, 'useCommandReroll', 'commandReroll'),
      weaponRange,
      combatDistance,
      effectiveWithinHalfRange,
      outOfRange,
      blockedByLoneOp,
      blockedByEngaged,
      blockedByBlast,
      blastOverrideSource: (isEngagedShooting && engPerm.allowed && hasAny('BLAST') && engPerm.blastOverrideSource) ? engPerm.blastOverrideSource : '',
      ignoreEngagedHitPenalty: Boolean(isEngagedShooting && engPerm.ignoreHitPenalty),
      ignoreEngagedHitPenaltySource: (isEngagedShooting && engPerm.ignoreHitPenalty) ? (engPerm.ignoreHitPenaltySource || '') : '',
      blastSelfMwOn1: Boolean(isEngagedShooting && engPerm.allowed && hasAny('BLAST') && engPerm.blastSelfMwOn1),
      outOfRangeReason,
      resolveSingleDamageValue,
      damageRoll,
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

  function applyDamageToSquad(dmgPool, state, effDef, rng, recordDice, isPrecision, devSpillover, isPsychic) {
    // Applies an array of damage instances (each { amount, isDevastating })
    // enforcing 11th Ed no-spillover, Devastating Wounds 1-model cap (or optional Day-0 Errata spillover),
    // Feel No Pain, AND separate Bodyguard / Primary Leader / Support Character wound pools!
    const fnpLog = [];
    const damageApplied = recordDice ? [] : null;
    let totalDamageApplied = 0;
    let bodyguardDamage = 0;
    let bodyguardSlain = 0;
    let leaderDamage = 0;
    let modelsSlainNow = 0;
    let leaderSlainNow = 0;

    const applySingleUnitWound = (dmg, hitLeader, activeCharPool) => {
      if (hitLeader) {
        if (activeCharPool) {
          const applied = Math.min(dmg, activeCharPool.woundedModelHp);
          totalDamageApplied += applied;
          leaderDamage += applied;
          activeCharPool.dmgTaken += applied;
          activeCharPool.woundedModelHp -= dmg;
          if (activeCharPool.woundedModelHp <= 0) {
            activeCharPool.survivingModels -= 1;
            activeCharPool.slain += 1;
            modelsSlainNow += 1;
            leaderSlainNow += 1;
            activeCharPool.woundedModelHp = activeCharPool.survivingModels > 0 ? activeCharPool.maxW : 0;
          }
          syncAttachedSummary(state);
        } else {
          const applied = Math.min(dmg, state.leaderHp);
          totalDamageApplied += applied;
          leaderDamage += applied;
          state.leaderHp -= dmg;
          if (state.leaderHp <= 0) {
            state.leaderModels -= 1;
            modelsSlainNow += 1;
            leaderSlainNow += 1;
            state.leaderHp = state.leaderModels > 0 ? (state.leaderMaxW || effDef.leaderW || 4) : 0;
          }
        }
      } else {
        const applied = Math.min(dmg, state.woundedModelHp);
        totalDamageApplied += applied;
        bodyguardDamage += applied;
        state.bodyDmgTaken = (state.bodyDmgTaken || 0) + applied;
        state.woundedModelHp -= dmg;

        if (state.woundedModelHp <= 0) {
          state.survivingModels -= 1;
          modelsSlainNow += 1;
          bodyguardSlain += 1;
          state.bodySlain = (state.bodySlain || 0) + 1;
          state.woundedModelHp = state.survivingModels > 0 ? effDef.W : 0;
        }
      }
    };

    for (let i = 0; i < dmgPool.length; i++) {
      const hasBody = state.survivingModels > 0;
      const hasLeader = (state.leaderModels || 0) > 0;
      if (!hasBody && !hasLeader) break;
      const hit = dmgPool[i];
      const beforeDamage = totalDamageApplied;
      const hitLeader = (Boolean(isPrecision) && hasLeader) || (!hasBody && hasLeader);
      const activeCharPool = (hitLeader && Array.isArray(state.attachedPools))
        ? (state.attachedPools.find((p) => p.survivingModels > 0) || null)
        : null;
      const poolFnp = activeCharPool ? activeCharPool.fnp : null;
      const baseScopeFnp = hit.isDevastating
        ? ([effDef.fnp, effDef.fnpMortal, isPsychic ? effDef.fnpPsychic : null].filter(Boolean).sort((a, b) => a - b)[0] || null)
        : (isPsychic ? (effDef.fnpPsychic || effDef.fnp || null) : (effDef.fnp || null));
      const fnpVal = (poolFnp && baseScopeFnp) ? Math.min(poolFnp, baseScopeFnp) : (poolFnp || baseScopeFnp);
      let finalDmg = hit.amount;

      if (fnpVal) {
        let kept = 0;
        for (let w = 0; w < hit.amount; w++) {
          const fRoll = rollD(6, rng);
          const ignored = fRoll >= fnpVal;
          if (!ignored) kept++;
          if (recordDice) fnpLog.push({ face: fRoll, ignored, isDev: hit.isDevastating, passAt: fnpVal, damageIndex: i });
        }
        finalDmg = kept;
      }

      if (finalDmg <= 0) {
        if (recordDice) damageApplied.push(0);
        continue;
      }

      if (hit.isDevastating && devSpillover) {
        // Day-0 Errata Override: Devastating Wounds spill over 1 mortal wound at a time across models!
        for (let mw = 0; mw < finalDmg; mw++) {
          const hb = state.survivingModels > 0;
          const hl = (state.leaderModels || 0) > 0;
          if (!hb && !hl) break;
          const hlNow = (Boolean(isPrecision) && hl) || (!hb && hl);
          const poolNow = (hlNow && Array.isArray(state.attachedPools))
            ? (state.attachedPools.find((p) => p.survivingModels > 0) || null)
            : null;
          applySingleUnitWound(1, hlNow, poolNow);
        }
      } else {
        applySingleUnitWound(finalDmg, hitLeader, activeCharPool);
      }
      if (recordDice) damageApplied.push(totalDamageApplied - beforeDamage);
    }

    return { totalDamageApplied, bodyguardDamage, bodyguardSlain, leaderDamage, modelsSlainNow, leaderSlainNow, fnpLog, damageApplied };
  }

  function getStratFlagSource(optsObj, directKey, effectKey, unit) {
    if (!optsObj || optsObj.battleShocked) return null;
    if (optsObj[directKey]) return { source: 'Core Stratagem', free: false };
    const list = optsObj.stratagems || [];
    for (let i = 0; i < list.length; i++) {
      const fx = list[i] && (list[i].combatEffect || list[i].effect);
      if (fx && fx[effectKey]) return { source: list[i].name || 'Stratagem', free: false };
    }
    if (unit) {
      const charged = optsObj.charged !== undefined ? Boolean(optsObj.charged) : true;
      for (const ab of getEnrichedUnitAbilities(unit)) {
        if (!ab || !ab.effect || !ab.effect[effectKey]) continue;
        if (ab.requiresCharge && !charged) continue;
        const isOn = optsObj.activeAbilities && ab.id in optsObj.activeAbilities
          ? Boolean(optsObj.activeAbilities[ab.id])
          : Boolean(ab.defaultActive);
        if (isOn) return { source: ab.name || 'Unit Ability', free: Boolean(ab.effect.freeCoreStratagem) };
      }
    }
    return null;
  }

  function hasStratFlag(optsObj, directKey, effectKey, unit) {
    return Boolean(getStratFlagSource(optsObj, directKey, effectKey, unit));
  }

  function resolveWeaponInstance(eff, state, rng, recordDice, cpState) {
    const w = eff.weapon;
    const effDef = eff.effDef;
    const baseA = parseDiceExpr(eff.effectiveBaseA || w.A);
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
    const woundSources = recordDice ? [] : null;
    const normalSources = recordDice ? [] : null;
    const devastatingSources = recordDice ? [] : null;
    const unsavedSources = recordDice ? [] : null;
    let hitsToWound = 0;
    let autoWounds = 0;
    let critHits = 0;
    let sustainedBonus = 0;
    let pointBlankSelfMw = 0;

    if (eff.isTorrent) {
      hitsToWound = attacks;
      if (recordDice) {
        for (let i = 0; i < attacks; i++) {
          hitDice.push({ face: null, torrent: true, outcome: 'hit', badges: ['TORRENT'] });
          woundSources.push({ hit: i });
        }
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
        if (eff.blastSelfMwOn1 && f === 1) {
          pointBlankSelfMw++;
          badges.push('1 MW SELF');
        }

        if (res === 'crit') {
          critHits++;
          badges.push('CRIT');
          if (eff.sustainedExpr) {
            const extra = rollDiceExpr(eff.sustainedExpr, rng);
            sustainedBonus += extra;
            hitsToWound += extra;
            if (recordDice) {
              for (let bonus = 0; bonus < extra; bonus++) woundSources.push({ hit: i, bonus: true });
            }
            badges.push(`+SUST ${extra}`);
          }
          if (eff.useLethalHits) {
            autoWounds++;
            normalSources?.push({ hit: i });
            badges.push('LETHAL');
          } else {
            hitsToWound++;
            woundSources?.push({ hit: i });
          }
        } else if (res === 'success') {
          hitsToWound++;
          woundSources?.push({ hit: i });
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
      let cpUsedHere = false;
      if (eff.woundReroll !== 'none' && shouldRerollDie(f, eff.woundFaces, eff.woundReroll, ['success', 'crit', 'dev'], ['crit', 'dev'])) {
        orig = f;
        f = rollD(6, rng);
      } else if (eff.atkCommandReroll && cpState && !cpState.atkUsed && eff.woundFaces[f].result === 'fail') {
        orig = f;
        f = rollD(6, rng);
        cpState.atkUsed = true;
        cpUsedHere = true;
      }
      const res = eff.woundFaces[f].result;
      const badges = [];
      if (orig !== null) badges.push(cpUsedHere ? 'CP RR' : 'REROLL');

      if (res === 'dev') {
        devWounds++;
        devastatingSources?.push({ ...woundSources[i], wound: i });
        badges.push('DEV');
        if (eff.antiTriggered) badges.push('ANTI');
      } else if (res === 'crit') {
        normalWounds++;
        normalSources?.push({ ...woundSources[i], wound: i });
        badges.push(eff.antiTriggered ? 'ANTI' : 'CRIT');
      } else if (res === 'success') {
        normalWounds++;
        normalSources?.push({ ...woundSources[i], wound: i });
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
        unsavedSources?.push({ ...normalSources[i], save: i });
        if (recordDice) saveDice.push({ face: null, noSave: true, outcome: 'fail', badges: ['NO SAVE'] });
        continue;
      }
      let f = rollD(6, rng);
      let orig = null;
      let cpUsedHere = false;
      if (effDef.saveReroll !== 'none' && shouldRerollDie(f, eff.saveFaces, effDef.saveReroll, ['saved'], [])) {
        orig = f;
        f = rollD(6, rng);
      } else if (eff.defCommandReroll && cpState && !cpState.defUsed && eff.saveFaces[f].result === 'fail') {
        orig = f;
        f = rollD(6, rng);
        cpState.defUsed = true;
        cpUsedHere = true;
      }
      const res = eff.saveFaces[f].result;
      if (res === 'fail') {
        unsavedNormal++;
        unsavedSources?.push({ ...normalSources[i], save: i });
      }
      if (recordDice) {
        const badges = [];
        if (orig !== null) badges.push(cpUsedHere ? 'CP RR' : 'REROLL');
        if (res === 'saved' && eff.usingInvuln) badges.push('INV');
        saveDice.push({ face: f, orig, outcome: res, badges });
      }
    }

    // Damage rolls (normal unsaved first, then Devastating Wounds mortal wounds)
    const dmgPool = [];
    const damageDice = [];
    const rollOneDmg = (isDev, source) => {
      const canReroll = baseD.isRandom && (eff.damageReroll || (eff.atkCommandReroll && cpState && !cpState.atkUsed));
      let raw = rollDiceExpr(baseD, rng);
      let resolved = eff.resolveSingleDamageValue(raw);
      let origRaw = null;
      if (eff.damageReroll && baseD.isRandom && resolved < eff.avgDmgBeforeFnp) {
        origRaw = raw;
        raw = rollDiceExpr(baseD, rng);
        resolved = eff.resolveSingleDamageValue(raw);
      } else if (eff.atkCommandReroll && cpState && !cpState.atkUsed && baseD.isRandom && resolved < eff.avgDmgBeforeFnp) {
        origRaw = raw;
        raw = rollDiceExpr(baseD, rng);
        resolved = eff.resolveSingleDamageValue(raw);
        cpState.atkUsed = true;
      }
      dmgPool.push({ amount: resolved, isDevastating: isDev });
      if (recordDice) {
        damageDice.push({
          raw,
          origRaw,
          expected: canReroll ? eff.damageRoll.rerolled : eff.damageRoll.base,
          resolved,
          isDev,
          source,
          melta: eff.meltaBonus > 0
        });
      }
    };

    for (let i = 0; i < unsavedNormal; i++) rollOneDmg(false, unsavedSources?.[i]);
    for (let i = 0; i < devWounds; i++) rollOneDmg(true, devastatingSources?.[i]);

    const applied = applyDamageToSquad(dmgPool, state, effDef, rng, recordDice, eff.isPrecision, Boolean(eff.devWoundsSpillover), Boolean(eff.isPsychic));

    // 11th Edition Hazardous roll: 1D6 per Hazardous weapon, fails on 1–2 (or 1 if Errata Override)
    let hazardFails = 0;
    const hazardDice = [];
    if (eff.isHazardous) {
      const hazMax = eff.hazardousFailMax || 2;
      for (let c = 0; c < eff.weaponCount; c++) {
        const hf = rollD(6, rng);
        const fail = hf <= hazMax;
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
      leaderSlain: applied.leaderSlainNow || 0,
      hazardFails,
      pointBlankSelfMw,
      dice: recordDice ? { hitDice, woundDice, saveDice, damageDice, fnpLog: applied.fnpLog, damageApplied: applied.damageApplied, hazardDice } : null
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

    const startBodyModels = effDefShoot.models;
    const startLeaderModels = effDefShoot.leaderModels || 0;
    const startModels = startBodyModels + startLeaderModels;
    const startW = effDefShoot.W;
    const startLeaderW = effDefShoot.leaderW || 0;
    const startHpFirst = effDefShoot.woundedFirstModelHp;
    const bodyMaxHp = (startBodyModels - 1) * startW + startHpFirst;
    const leaderTotalMaxHp = effDefShoot.leaderTotalHp || (startLeaderModels * startLeaderW);
    const maxTotalHp = bodyMaxHp + leaderTotalMaxHp;
    const attachedCharDefs = effDefShoot.attachedCharDefs || [];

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
    // Also precompute bodyguardDead=true fight profiles when target is an Attached Unit so if Shooting wipes the Bodyguard,
    // the Fight phase rolls wounds against the surviving Leader's own Toughness / Save / Invuln (11th Ed Attached Unit rule)!
    const fightEffByModels = new Map();
    const fightEffBodyDeadByModels = effDefFight.hasLeader ? new Map() : null;
    if (fightWeapons.length > 0) {
      const deadBgOpts = effDefFight.hasLeader
        ? { ...options, defender: { ...defOpts, bodyguardDead: true, leaderAlive: true } }
        : null;
      for (let m = 1; m <= startModels; m++) {
        // Group by Math.floor(m / 5) since only Blast/Cleave depend on model count
        const bucket = Math.floor(m / 5);
        if (!fightEffByModels.has(bucket)) {
          fightEffByModels.set(bucket, fightWeapons.map((w) =>
            computeEffectiveWeapon(w, attacker, defender, 'fighting', m, options)
          ));
        }
        if (fightEffBodyDeadByModels && !fightEffBodyDeadByModels.has(bucket)) {
          fightEffBodyDeadByModels.set(bucket, fightWeapons.map((w) =>
            computeEffectiveWeapon(w, attacker, defender, 'fighting', m, deadBgOpts)
          ));
        }
      }
    }

    // Hoist trial-invariant Stratagem & Charge MW lookups outside the 20,000-trial loop for speed & accuracy!
    const atkGrenOn = hasStratFlag(atkOpts, 'useGrenades', 'useGrenades', attacker);
    const atkTsOn = hasStratFlag(atkOpts, 'useTankShock', 'useTankShock', attacker);
    const atkChargeMws = getActiveChargeMortalAbilities(attacker, atkOpts);
    const atkCpChargeRR = Boolean(chargeOpts.reroll || hasStratFlag(atkOpts, 'useCommandReroll', 'commandReroll', attacker));
    const atkChargedFlag = atkOpts.charged !== false;
    const atkBodyModelsForCharge = Math.max(1, Number(atkOpts.models !== undefined ? atkOpts.models : attacker.models) || 1);
    const atkLdrModelsForCharge = Array.isArray(attacker.attachedLeaders)
      ? attacker.attachedLeaders.reduce((s, c) => s + Math.max(1, Number(c && c.models) || 1), 0)
      : (attacker.attachedLeader ? Math.max(1, Number(attacker.attachedLeader.models) || 1) : 0);
    const atkMaxWForCharge = Math.max(1, Number(attacker.stats && attacker.stats.W) || 1);
    const atkChargeSelfState = {
      survivingModels: atkBodyModelsForCharge,
      leaderModels: atkLdrModelsForCharge,
      woundedModelHp: atkMaxWForCharge,
      maxW: atkMaxWForCharge
    };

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
    let sumBodyDmg = 0, sumBodySlain = 0, bodyWipeCount = 0;
    const charStatsAcc = attachedCharDefs.map(() => ({ sumDmg: 0, sumSlain: 0, slainAnyCount: 0, sumRemHp: 0 }));
    const halfThreshold = Math.floor(startModels / 2); // Below half-strength if surviving < startModels / 2

    for (let t = 0; t < trials; t++) {
      const state = createUnitCombatState(effDefShoot, true);
      let tShootDmg = 0, tShootSlain = 0;
      let tFightDmg = 0, tFightSlain = 0;
      let tHazard = 0;

      // Optional Round-1 Grenades / Explosives (1 CP or 0 CP via unit ability) before Shooting
      if ((mode === 'shooting' || mode === 'both') && atkGrenOn) {
        let gMw = 0;
        for (let g = 0; g < 6; g++) if (rollD(6, rng) >= 4) gMw++;
        if (gMw > 0) {
          const gr = applyMortalWoundsToState(gMw, state, effDefShoot, rng, false);
          tShootDmg += gr.totalDamageApplied;
          tShootSlain += gr.modelsSlainNow;
        }
      }

      // Phase 1: Shooting
      const cpShoot = { atkUsed: false, defUsed: false };
      if (shootEffList.length > 0) {
        for (let i = 0; i < shootEffList.length; i++) {
          const r = resolveWeaponInstance(shootEffList[i], state, rng, false, cpShoot);
          tShootDmg += r.damageDealt;
          tShootSlain += r.modelsSlain;
          tHazard += r.hazardFails;
        }
      }

      const aliveAfterShoot = state.survivingModels + state.leaderModels;
      if (aliveAfterShoot <= 0) {
        wipedInShootCount++;
      }

      // Optional Charge Roll between Shooting & Fighting
      let chargeSucceeded = true;
      if (useChargeCheck && aliveAfterShoot > 0) {
        let roll = rollD(6, rng) + rollD(6, rng);
        if (roll < chargeTarget && atkCpChargeRR) {
          roll = rollD(6, rng) + rollD(6, rng);
        }
        chargeSucceeded = roll >= chargeTarget;
      }
      if (chargeSucceeded) chargeSuccessCount++;

      // Optional Crushing Impact / Tank Shock (1 CP or 0 CP Brutalis Charge!) & Charge MW Abilities (strictly gated on actually charging!)
      const didCharge = atkChargedFlag && chargeSucceeded;
      if ((mode === 'fighting' || mode === 'both') && atkTsOn && aliveAfterShoot > 0 && didCharge) {
        const tsDice = Math.max(1, Number(attacker.stats && attacker.stats.T) || 8);
        let tsMw = 0;
        for (let g = 0; g < tsDice; g++) if (rollD(6, rng) >= 5) tsMw++;
        tsMw = Math.min(6, tsMw);
        if (tsMw > 0) {
          const tsr = applyMortalWoundsToState(tsMw, state, effDefFight, rng, false);
          tFightDmg += tsr.totalDamageApplied;
          tFightSlain += tsr.modelsSlainNow;
        }
      }
      if ((mode === 'fighting' || mode === 'both') && atkChargeMws.length > 0 && aliveAfterShoot > 0 && didCharge) {
        for (let ci = 0; ci < atkChargeMws.length; ci++) {
          if ((state.survivingModels + state.leaderModels) <= 0) break;
          const r = rollSingleChargeMortalSpec(atkChargeMws[ci].spec, attacker, atkChargeSelfState, rng);
          if (r.mw > 0) {
            const cmr = applyMortalWoundsToState(r.mw, state, effDefFight, rng, false);
            tFightDmg += cmr.totalDamageApplied;
            tFightSlain += cmr.modelsSlainNow;
          }
        }
      }

      // Phase 2: Fighting (only if target models survive & charge succeeded!)
      const cpFight = { atkUsed: false, defUsed: false };
      const aliveAtFight = state.survivingModels + state.leaderModels;
      if (fightWeapons.length > 0 && aliveAtFight > 0 && chargeSucceeded) {
        const bucket = Math.floor(aliveAtFight / 5);
        const useBodyDeadList = Boolean(fightEffBodyDeadByModels && state.survivingModels <= 0 && state.leaderModels > 0);
        const list = useBodyDeadList
          ? (fightEffBodyDeadByModels.get(bucket) || fightEffList)
          : (fightEffByModels.get(bucket) || fightEffList);
        for (let i = 0; i < list.length; i++) {
          const r = resolveWeaponInstance(list[i], state, rng, false, cpFight);
          tFightDmg += r.damageDealt;
          tFightSlain += r.modelsSlain;
          tHazard += r.hazardFails;
        }
      }

      sumBodyDmg += state.bodyDmgTaken || 0;
      sumBodySlain += state.bodySlain || 0;
      if (state.survivingModels <= 0) bodyWipeCount++;
      for (let ci = 0; ci < charStatsAcc.length; ci++) {
        const cp = state.attachedPools[ci];
        if (!cp) continue;
        charStatsAcc[ci].sumDmg += cp.dmgTaken;
        charStatsAcc[ci].sumSlain += cp.slain;
        if (cp.survivingModels <= 0) charStatsAcc[ci].slainAnyCount++;
        const remHp = cp.survivingModels > 0 ? (cp.survivingModels - 1) * cp.maxW + cp.woundedModelHp : 0;
        charStatsAcc[ci].sumRemHp += remHp;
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
      const totalAliveEnd = state.survivingModels + state.leaderModels;
      const isBelowHalf = startModels === 1
        ? (totalAliveEnd === 0 || state.woundedModelHp < startW / 2)
        : (totalAliveEnd < startModels / 2);
      if (isBelowHalf) halfStrengthCount++;
    }

    // Build PMF & CDF arrays
    function buildDist(counts) {
      const pmf = [];
      const cdfAtLeast = [];
      let remaining = trials;
      for (let k = 0; k < counts.length; k++) {
        const p = counts[k] / trials;
        pmf.push(p);
        cdfAtLeast.push(remaining / trials);
        remaining -= counts[k];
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
      attachedBreakdown: {
        hasAttached: attachedCharDefs.length > 0,
        bodyguard: {
          name: defender.baseName || defender.name,
          startModels: startBodyModels,
          startHp: bodyMaxHp,
          meanDmg: sumBodyDmg / trials,
          meanSlain: sumBodySlain / trials,
          wipeProb: bodyWipeCount / trials,
          meanRemHp: Math.max(0, bodyMaxHp - sumBodyDmg / trials)
        },
        characters: attachedCharDefs.map((cd, ci) => ({
          id: cd.id,
          name: cd.name,
          role: cd.role,
          isSupport: cd.isSupport,
          startModels: cd.models,
          startHp: cd.maxHp,
          maxW: cd.W,
          meanDmg: charStatsAcc[ci].sumDmg / trials,
          meanSlain: charStatsAcc[ci].sumSlain / trials,
          slainProb: charStatsAcc[ci].slainAnyCount / trials,
          surviveProb: 1 - charStatsAcc[ci].slainAnyCount / trials,
          meanRemHp: charStatsAcc[ci].sumRemHp / trials
        }))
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
  function simulationOddsInterval(p, trials) {
    // Wilson bounds keep finite-sample uncertainty visible at 0% and 100%.
    const z = 1.96;
    const adjust = z * z / trials;
    const center = (p + adjust / 2) / (1 + adjust);
    const margin = z * Math.sqrt(p * (1 - p) / trials + adjust / (4 * trials)) / (1 + adjust);
    return [p === 0 ? 0 : Math.max(0, center - margin), p === 1 ? 1 : Math.min(1, center + margin)];
  }

  function compareSimulationOdds(pinned, current, pinnedTrials, currentTrials) {
    // 95% confidence interval for the difference between two independent proportions.
    const [pinLow, pinHigh] = simulationOddsInterval(pinned, pinnedTrials);
    const [nowLow, nowHigh] = simulationOddsInterval(current, currentTrials);
    const difference = current - pinned;
    const low = difference - Math.hypot(current - nowLow, pinHigh - pinned);
    const high = difference + Math.hypot(nowHigh - current, pinned - pinLow);
    return { difference, low: Math.max(-1, low), high: Math.min(1, high), withinNoise: low <= 0 && high >= 0 };
  }

  function calculateTargetOdds(sim, metric, amount) {
    if (amount === '' || !Number.isSafeInteger(Number(amount)) || Number(amount) < 0) return null;
    let threshold = Number(amount);
    if (metric === 'remaining') threshold = sim.maxTotalHp - threshold;
    const { cdfAtLeast } = sim.distributions[metric === 'slain' ? 'slain' : 'damage'];
    if (threshold <= 0) return 1;
    if (threshold >= cdfAtLeast.length) return 0;
    const probability = cdfAtLeast[threshold];
    return probability < 1e-12 ? 0 : probability;
  }

  function reliableOutcome(sim, metric, probability) {
    if (!Number.isFinite(probability) || probability <= 0 || probability > 1) return null;
    const tail = sim.distributions[metric === 'slain' ? 'slain' : 'damage'].cdfAtLeast;
    let low = 0;
    let high = tail.length;
    while (high - low > 1) {
      const middle = Math.floor((high + low) / 2);
      if (tail[middle] >= probability) low = middle;
      else high = middle;
    }
    return { amount: low, probability: tail[low] };
  }

  function rollLiveCombat(config, simResults) {
    const { attacker, defender, mode = 'shooting', options = {} } = config;
    const rng = Math.random;
    const defOpts = options.defender || {};
    const chargeOpts = options.charge || { enabled: false, distance: 7, reroll: false };

    const effDefShoot = computeEffectiveDefender(defender, 'shooting', defOpts);
    const startBodyModels = effDefShoot.models;
    const startLeaderModels = effDefShoot.leaderModels || 0;
    const startModels = startBodyModels + startLeaderModels;
    const startW = effDefShoot.W;
    const startLeaderW = effDefShoot.leaderW || 0;
    const startHpFirst = effDefShoot.woundedFirstModelHp;

    const state = createUnitCombatState(effDefShoot, true);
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

    const survivingAfterShoot = state.survivingModels + state.leaderModels;
    let chargeRoll = null;
    let chargeSucceeded = true;

    if (mode === 'both' && chargeOpts.enabled && survivingAfterShoot > 0) {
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

    if (fightWeapons.length > 0 && survivingAfterShoot > 0 && chargeSucceeded) {
      const modelsAtFightStart = survivingAfterShoot;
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

    // Build per-model visual status array for the Target Squad Model Grid (Bodyguard + optional Attached Leader)
    const modelStatuses = [];
    const bodySlain = startBodyModels - state.survivingModels;
    const bodyShootSlain = Math.min(bodySlain, shootSlain);
    for (let i = 0; i < startBodyModels; i++) {
      if (i < bodyShootSlain) {
        modelStatuses.push({ index: i + 1, status: 'slain-shooting', hp: 0, maxHp: startW });
      } else if (i < bodySlain) {
        modelStatuses.push({ index: i + 1, status: 'slain-fighting', hp: 0, maxHp: startW });
      } else if (i === bodySlain && state.woundedModelHp < startW && state.survivingModels > 0) {
        modelStatuses.push({ index: i + 1, status: 'wounded', hp: state.woundedModelHp, maxHp: startW });
      } else {
        modelStatuses.push({ index: i + 1, status: 'intact', hp: startW, maxHp: startW });
      }
    }
    if (Array.isArray(state.attachedPools) && state.attachedPools.length > 0) {
      let charIdx = startBodyModels + 1;
      for (const cp of state.attachedPools) {
        const charHp = cp.survivingModels > 0 ? (cp.survivingModels - 1) * cp.maxW + cp.woundedModelHp : 0;
        const charDead = cp.survivingModels <= 0;
        const charWounded = !charDead && charHp < cp.maxHp;
        modelStatuses.push({
          index: charIdx++,
          isLeader: true,
          isSupport: cp.isSupport,
          role: cp.role,
          leaderName: cp.name,
          status: charDead ? (survivingAfterShoot <= 0 ? 'slain-shooting' : 'slain-fighting') : (charWounded ? 'wounded' : 'intact'),
          hp: charHp,
          maxHp: cp.maxHp
        });
      }
    } else if (startLeaderModels > 0) {
      const ldrDead = state.leaderModels <= 0;
      const ldrWounded = !ldrDead && state.leaderHp < startLeaderW;
      modelStatuses.push({
        index: startBodyModels + 1,
        isLeader: true,
        leaderName: effDefShoot.attachedLeader ? effDefShoot.attachedLeader.name : 'Leader',
        status: ldrDead ? (survivingAfterShoot <= 0 ? 'slain-shooting' : 'slain-fighting') : (ldrWounded ? 'wounded' : 'intact'),
        hp: ldrDead ? 0 : state.leaderHp,
        maxHp: startLeaderW
      });
    }

    return {
      mode,
      shootingLogs,
      fightingLogs,
      chargeRoll,
      survivingAfterShoot,
      survivingModels: state.survivingModels + state.leaderModels,
      bodyguardModels: state.survivingModels,
      leaderModels: state.leaderModels,
      woundedModelHp: state.woundedModelHp,
      shootSlain,
      fightSlain,
      totalSlain,
      shootDmg,
      fightDmg,
      totalDmg,
      modelStatuses,
      luck: getLiveRollLuck(simResults, startModels, totalDmg, totalSlain)
    };
  }

  function getLiveRollLuck(simResults, startModels, totalDmg, totalSlain) {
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
      metric: startModels === 1 ? 'damage' : 'models',
      rolledVal,
      expectedVal,
      exactProb,
      probAtLeast,
      luckTier,
      luckColor
    };
  }

  function summarizeTimelineVolley(timeline, simResults) {
    const afterShooting = timeline.events.findLast((event) => event.phase === 'shooting')?.snapshotB;
    const survivingAfterShoot = afterShooting?.models ?? timeline.startModelsB;
    const modelStatuses = [];
    const addPool = ({ models, maxModels, hp, maxW }, aliveAfterShoot, details = {}) => {
      const casualties = maxModels - models;
      const shootingCasualties = maxModels - aliveAfterShoot;
      const firstModelHp = hp - (models - 1) * maxW;
      for (let index = 0; index < maxModels; index++) {
        const slain = index < casualties;
        const wounded = index === casualties && models > 0 && firstModelHp < maxW;
        modelStatuses.push({
          ...details,
          index: modelStatuses.length + 1,
          status: slain ? (index < shootingCasualties ? 'slain-shooting' : 'slain-fighting') : (wounded ? 'wounded' : 'intact'),
          hp: slain ? 0 : (wounded ? firstModelHp : maxW),
          maxHp: maxW
        });
      }
    };
    addPool({
      models: timeline.remBodyB,
      maxModels: timeline.startBodyB,
      hp: timeline.remBodyHpB,
      maxW: timeline.unitWB
    }, afterShooting?.bodyguardModels ?? timeline.startBodyB);
    const leaders = timeline.attachedCharsB || [];
    leaders.forEach((leader, index) => {
      addPool(leader, afterShooting?.attachedChars?.[index]?.models ?? leader.maxModels, {
        isLeader: true,
        isSupport: leader.isSupport,
        role: leader.role,
        leaderName: leader.name
      });
    });
    if (!leaders.length && timeline.startLeaderB > 0) {
      addPool({
        models: timeline.remLeaderB,
        maxModels: timeline.startLeaderB,
        hp: timeline.remLeaderHpB,
        maxW: timeline.leaderMaxHpB / timeline.startLeaderB
      }, afterShooting?.leaderModels ?? timeline.startLeaderB, { isLeader: true, leaderName: 'Leader' });
    }
    const totalSlain = timeline.startModelsB - timeline.remModelsB;
    const totalDmg = timeline.maxHpB - timeline.remHpB;
    return {
      events: timeline.events,
      survivingAfterShoot,
      survivingModels: timeline.remModelsB,
      shootSlain: timeline.startModelsB - survivingAfterShoot,
      fightSlain: survivingAfterShoot - timeline.remModelsB,
      totalSlain,
      totalDmg,
      modelStatuses,
      luck: getLiveRollLuck(simResults, timeline.startModelsB, totalDmg, totalSlain)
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
  function allocateWeaponsForSurvivors(weaponList, baseUnitModels, startModels, survivingModels, leaderAlive) {
    if (!weaponList || !weaponList.length) return [];
    const leaderWeapons = weaponList.filter((w) => w.isLeaderWeapon);
    const bodyWeapons = weaponList.filter((w) => !w.isLeaderWeapon);
    const results = [];

    // 1. Bodyguard squad weapons scale strictly by surviving Bodyguard models
    if (bodyWeapons.length && survivingModels > 0) {
      const baseM = Math.max(1, Number(baseUnitModels) || 1);
      const startM = Math.max(1, Number(startModels) || baseM);
      const alive = Math.max(0, Math.min(startM, Math.round(survivingModels)));
      if (alive > 0) {
        const entries = bodyWeapons.map((w, idx) => ({
          w,
          idx,
          isExtra: (w.abilities || []).some((a) => a.id === 'EXTRA ATTACKS'),
          isLeader: /\((Sergeant|Sgt|Boss Nob|Klaivex|Aspiring Sorcerer|Sorcerer|Weapon Platform)\)/i.test(w.name || ''),
          startCount: scaleWeaponCountForSurvivors(w, baseM, startM),
          count: 0
        })).filter((e) => e.startCount > 0);

        if (entries.length) {
          if (alive >= startM || startM === 1) {
            for (const e of entries) results.push({ weapon: e.w, count: e.startCount });
          } else {
            const dead = startM - alive;
            const regular = entries.filter((e) => !e.isExtra);
            const extras = entries.filter((e) => e.isExtra);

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
              for (const r of regular) r.count = r.startCount;
              let toRemove = dead;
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
              for (const r of regular) {
                if (r.startCount % startM === 0) {
                  r.count = (r.startCount / startM) * alive;
                } else if (r.isLeader && r.startCount === 1) {
                  r.count = 1;
                } else {
                  r.count = Math.min(alive, Math.min(r.startCount, Math.max(1, Math.round(r.startCount * (alive / startM)))));
                }
              }
            }

            for (const e of entries) {
              if (e.count > 0) results.push({ weapon: e.w, count: e.count });
            }
          }
        }
      }
    }

    // 2. Attached Character Leader weapons fire ONLY while the attached Leader is alive!
    const ldrAlive = leaderAlive === undefined ? (survivingModels > 0) : (Number(leaderAlive) > 0);
    if (leaderWeapons.length && ldrAlive) {
      for (const lw of leaderWeapons) {
        const cnt = Math.max(1, Number(lw.count) || 1);
        results.push({ weapon: lw, count: cnt });
      }
    }

    return results;
  }

  /**
   * Applies official verbatim 11th Edition [HAZARDOUS] self-casualties (Sec. 06.03, 24.15 & GW v1.7 Core Rules FAQ):
   *  - Fail on unmodified 1–2.
   *  - Unit suffers 1 Mortal Wound per failed roll, OR 3 Mortal Wounds if MONSTER / VEHICLE (excluding combined MONSTER/VEHICLE + INFANTRY units, which take 1 MW per fail per GW v1.7 FAQ!).
   *  - Allocated via Mortal Wounds rules (06.02: spills over across models; FNP applies).
   * Ensures any models killed by their own Hazardous weapons are immediately excluded from later rolls!
   */
  function applyHazardousSelfCasualties(atkUnit, atkState, effAtkDef, hazardFails, rng, isPsychic) {
    if (!hazardFails || hazardFails <= 0 || ((atkState.survivingModels || 0) + (atkState.leaderModels || 0)) <= 0) return 0;
    const kw = normalizeKeywords(atkUnit.keywords);
    const hasInfantry = kw.includes('INFANTRY') || Boolean(atkUnit.attachedLeader && normalizeKeywords(atkUnit.attachedLeader.keywords).includes('INFANTRY'));
    const isMonsterOrVehicleOnly = (kw.includes('MONSTER') || kw.includes('VEHICLE')) && !hasInfantry;
    const coreRules = getActiveCoreRuleOverrides();
    const mwPerFail = (isMonsterOrVehicleOnly || Number(coreRules.hazardousNonVehMw) === 3) ? 3 : 1;
    const totalRawMw = hazardFails * mwPerFail;
    return applyMortalWoundsToState(totalRawMw, atkState, effAtkDef, rng, false, Boolean(isPsychic)).modelsSlainNow;
  }

  // =========================================================================
  // OFFICIAL 11TH EDITION ATTACHED UNIT (LEADER + BODYGUARD) MERGER HELPERS
  // =========================================================================
  const FLAGSHIP_NAME_ALIASES = {
    'orkboyz': 'boyz',
    'boyz': 'orkboyz',
    'chaosspacemarines': 'legionaries',
    'custodianguard': 'custodianguardsodality',
    'custodianguardsodality': 'custodianguard',
    'brotherhoodterminators': 'brotherhoodterminatorsquad',
    'brotherhoodterminatorsquad': 'brotherhoodterminators',
    'eradicatorsquad': 'eradicatorsquadwithmeltarifles',
    'crisisbattlesuits': 'crisisstarscythebattlesuits',
    'eradicatorsquadwithmeltarifles': 'eradicatorsquad',
    'allaruscutodians': 'allaruscustodians',
    'battlesisterssquad': 'battlesisterssquad'
  };

  function normLeaderLookup(faction, name) {
    return `${String(faction || '').toLowerCase()}|${String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '')}`;
  }

  function findLeaderRule(codex, leader) {
    if (!codex || !codex.LEADERS || !leader) return null;
    const exact = codex.LEADERS[normLeaderLookup(leader.faction, leader.name)];
    if (exact) return exact;
    const smShared = codex.LEADERS[normLeaderLookup('Space Marines', leader.name)];
    if (smShared) return smShared;
    const targetNorm = String(leader.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    for (const entry of Object.values(codex.LEADERS)) {
      const enNorm = String(entry.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
      if (enNorm === targetNorm) return entry;
    }
    return null;
  }

  function canLeaderLeadUnit(codex, leader, bodyguard) {
    if (!leader || !bodyguard || leader.id === bodyguard.id) return false;
    const rule = findLeaderRule(codex, leader);
    if (!rule || !Array.isArray(rule.canLead) || !rule.canLead.length) return false;
    const bgNorm = String(bodyguard.baseName || bodyguard.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    const bgAlias = FLAGSHIP_NAME_ALIASES[bgNorm] || null;
    return rule.canLead.some((nm) => {
      const n = String(nm || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
      return n === bgNorm || (bgAlias && n === bgAlias) || (n.length >= 6 && (bgNorm.includes(n) || n.includes(bgNorm)));
    });
  }

  function getEligibleAttachmentsForBodyguard(codex, catalog, bodyguardUnit) {
    const out = { leaders: [], supports: [] };
    if (!codex || !Array.isArray(catalog) || !bodyguardUnit) return out;
    const SM_CHAPTERS = new Set(['Blood Angels', 'Dark Angels', 'Space Wolves', 'Black Templars', 'Deathwatch']);
    const sameFac = (u) => {
      if (u.faction === bodyguardUnit.faction) return true;
      if (SM_CHAPTERS.has(bodyguardUnit.faction) && u.faction === 'Space Marines') return true;
      if (bodyguardUnit.faction === 'Space Marines' && SM_CHAPTERS.has(u.faction)) return true;
      return false;
    };
    const seen = new Set();
    for (const cand of catalog) {
      if (!cand || cand.id === bodyguardUnit.id || seen.has(cand.id)) continue;
      if (!sameFac(cand)) continue;
      if (!canLeaderLeadUnit(codex, cand, bodyguardUnit)) continue;
      seen.add(cand.id);
      const rule = findLeaderRule(codex, cand);
      const isSup = Boolean(rule && (rule.isSupport || rule.canCoLead || rule.role === 'support'));
      const entry = { unit: cand, rule };
      if (isSup) out.supports.push(entry);
      else out.leaders.push(entry);
    }
    out.leaders.sort((a, b) => a.unit.name.localeCompare(b.unit.name));
    out.supports.sort((a, b) => a.unit.name.localeCompare(b.unit.name));
    return out;
  }

  function buildAttachedUnit(bodyguard, leaderOrList, ruleOrList) {
    if (!bodyguard || !leaderOrList) return bodyguard;
    const leadersList = (Array.isArray(leaderOrList) ? leaderOrList : [leaderOrList]).filter(Boolean);
    if (!leadersList.length) return bodyguard;
    const rulesList = Array.isArray(ruleOrList) ? ruleOrList : [ruleOrList];

    const bgClone = JSON.parse(JSON.stringify(bodyguard));
    const origBgKeywords = [...(bgClone.keywords || [])];
    const kwSet = new Set(origBgKeywords.map((k) => String(k).toUpperCase()));
    const bodyWeapons = (bgClone.weapons || []).map((w) => ({ ...w, isLeaderWeapon: false }));
    const extraWeapons = [];
    const existingIds = new Set((bgClone.abilities || []).map((a) => a.id));
    const mergedAbilities = [...(bgClone.abilities || [])];
    const attachedEntries = [];
    let extraPts = 0;

    leadersList.forEach((leader, idx) => {
      const rule = rulesList[idx] || null;
      const isSup = Boolean(rule && (rule.isSupport || rule.canCoLead || rule.role === 'support'));
      const icon = isSup ? '✚' : '👑';
      const ldrModels = Math.max(1, Number(leader.models) || 1);
      const ldrW = Math.max(1, Number(leader.stats && leader.stats.W) || 4);
      extraPts += Number(leader.pts) || 0;

      for (const k of (leader.keywords || [])) kwSet.add(String(k).toUpperCase());

      for (const w of (leader.weapons || [])) {
        extraWeapons.push({
          ...JSON.parse(JSON.stringify(w)),
          id: `ldr${idx}-${w.id}`,
          name: `${icon} ${w.name}`,
          isLeaderWeapon: true,
          leaderIndex: idx,
          leaderRole: isSup ? 'support' : 'leader',
          leaderName: leader.name
        });
      }

      const leadBuffs = (rule && rule.leadBuffs) ? rule.leadBuffs : [];
      const fullAbilities = (rule && rule.abilities && rule.abilities.length) ? rule.abilities : leadBuffs;
      const mergedNormNames = new Set();
      const bgHasElectroPriests = origBgKeywords.some((k) => /electro-?priests/i.test(String(k)));
      for (const b of leadBuffs) {
        if (!b || !b.effect || !Object.keys(b.effect).length) continue;
        const aid = `ldr${idx}-${b.id}`;
        if (existingIds.has(aid)) continue;
        existingIds.add(aid);
        mergedNormNames.add(String(b.name || '').toLowerCase().replace(/[^a-z0-9]/g, ''));
        const effCopy = { ...b.effect };
        let summaryCopy = b.summary || '';
        // Tech-Priest Dominus Lord of the Machine Cult: auto-select FNP 4+ for Electro-Priests, 5+ for all other units
        if (/lord of the machine cult/i.test(String(b.name || '')) && (effCopy.grantFnp === 4 || effCopy.grantFnp === 5)) {
          effCopy.grantFnp = bgHasElectroPriests ? 4 : 5;
          summaryCopy = bgHasElectroPriests ? 'FNP 4+ (Electro-Priests)' : 'FNP 5+';
        }
        const mergedAb = {
          id: aid,
          name: `${icon} ${b.name}${summaryCopy ? ` (${summaryCopy})` : ''}`,
          role: b.role || 'both',
          phase: b.phase || 'both',
          category: b.category || 'required',
          defaultActive: b.defaultActive !== undefined ? Boolean(b.defaultActive) : true,
          requiresCharge: Boolean(b.requiresCharge),
          optionalReason: b.optionalReason || undefined,
          summary: summaryCopy,
          requiresLeaderAlive: true,
          fromLeader: leader.name,
          description: b.description || '',
          beginnerTip: b.beginnerTip || '',
          effect: effCopy
        };
        if (Array.isArray(b.choices) && b.choices.length) mergedAb.choices = JSON.parse(JSON.stringify(b.choices));
        if (Array.isArray(b.condEffects) && b.condEffects.length) mergedAb.condEffects = JSON.parse(JSON.stringify(b.condEffects));
        mergedAbilities.push(mergedAb);
      }
      // Fallback: merge any datasheet "While this model/unit is leading" abilities (covers all 24 Legends Leaders & no-rule calls!)
      for (const lab of (leader.abilities || [])) {
        if (!lab || !lab.effect || !Object.keys(lab.effect).length) continue;
        const normLab = String(lab.name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        const isFightsFirst = Boolean(lab.effect.fightsFirst);
        const isWhileLeading = /while\s+this\s+(?:model|unit)\s+is\s+leading/i.test(String(lab.description || ''));
        if (isFightsFirst && !mergedAbilities.some((x) => x.effect && x.effect.fightsFirst)) {
          const aid = `ldr${idx}-${lab.id}`;
          if (!existingIds.has(aid)) {
            existingIds.add(aid);
            mergedNormNames.add(normLab);
            mergedAbilities.push({
              ...JSON.parse(JSON.stringify(lab)),
              id: aid,
              name: `${icon} ${lab.name} (${leader.name})`,
              defaultActive: true,
              requiresLeaderAlive: true,
              fromLeader: leader.name
            });
          }
        } else if (isWhileLeading && !mergedNormNames.has(normLab)) {
          const aid = `ldr${idx}-${lab.id}`;
          if (!existingIds.has(aid)) {
            existingIds.add(aid);
            mergedNormNames.add(normLab);
            const cloneLab = JSON.parse(JSON.stringify(lab));
            if (/lord of the machine cult/i.test(String(cloneLab.name || '')) && (cloneLab.effect.grantFnp === 4 || cloneLab.effect.grantFnp === 5)) {
              cloneLab.effect.grantFnp = bgHasElectroPriests ? 4 : 5;
              cloneLab.summary = bgHasElectroPriests ? 'FNP 4+ (Electro-Priests)' : 'FNP 5+';
            }
            mergedAbilities.push({
              ...cloneLab,
              id: aid,
              name: `${icon} ${cloneLab.name}${cloneLab.summary ? ` (${cloneLab.summary})` : ''}`,
              requiresLeaderAlive: true,
              fromLeader: leader.name
            });
          }
        }
      }

      attachedEntries.push({
        id: leader.id,
        name: leader.name,
        faction: leader.faction,
        pts: Number(leader.pts) || 0,
        models: ldrModels,
        modelKey: leader.modelKey,
        heightMm: leader.heightMm || 42,
        baseSize: leader.baseSize || '40mm',
        customPhotoUrl: leader.customPhotoUrl || null,
        stats: { ...(leader.stats || {}), W: ldrW },
        keywords: [...(leader.keywords || [])],
        role: isSup ? 'support' : 'leader',
        isSupport: isSup,
        canCoLead: Boolean(rule && rule.canCoLead),
        coLeadNote: (rule && rule.coLeadNote) || '',
        leadBuffs,
        abilities: fullAbilities
      });
    });

    bgClone.baseKeywords = origBgKeywords;
    bgClone.keywords = Array.from(kwSet);
    bgClone.weapons = [...bodyWeapons, ...extraWeapons];
    bgClone.abilities = mergedAbilities;
    bgClone.baseName = bodyguard.baseName || bodyguard.name;
    bgClone.name = `${bgClone.baseName} + ${attachedEntries.map((x) => x.name).join(' + ')}`;
    bgClone.pts = (Number(bodyguard.pts) || 0) + extraPts;
    bgClone.attachedLeaders = attachedEntries;
    bgClone.attachedLeader = attachedEntries[0];
    bgClone.attachedSupport = attachedEntries[1] || null;
    return bgClone;
  }

  function unitHasFightsFirst(unit, atkOpts, defOpts) {
    if (!unit) return false;
    const activeMap = Object.assign(
      {},
      (atkOpts && atkOpts.activeAbilities) || {},
      (defOpts && defOpts.activeAbilities) || {}
    );
    const mergedChoices = Object.assign(
      {},
      (atkOpts && atkOpts.abilityChoices) || {},
      (defOpts && defOpts.abilityChoices) || {}
    );
    const mergedOpts = { activeAbilities: activeMap, abilityChoices: mergedChoices };
    for (const ab of getEnrichedUnitAbilities(unit)) {
      if (!ab) continue;
      const res = resolveUnitAbilityForOpts(ab, mergedOpts);
      const eff = (res && res.effect) || ab.effect;
      if (!eff || !eff.fightsFirst) continue;
      const isOn = ab.id in activeMap ? Boolean(activeMap[ab.id]) : Boolean(ab.defaultActive);
      if (isOn) return true;
    }
    const isBattleShocked = Boolean((atkOpts && atkOpts.battleShocked) || (defOpts && defOpts.battleShocked));
    const enhChoices = Object.assign({}, (atkOpts && atkOpts.enhancementChoices) || {}, (defOpts && defOpts.enhancementChoices) || {});
    const detChoices = Object.assign({}, (atkOpts && atkOpts.detachmentRuleChoices) || {}, (defOpts && defOpts.detachmentRuleChoices) || {});
    const stratChoices = Object.assign({}, (atkOpts && atkOpts.stratagemChoices) || {}, (defOpts && defOpts.stratagemChoices) || {});
    for (const en of [...((atkOpts && atkOpts.enhancements) || []), ...((defOpts && defOpts.enhancements) || [])]) {
      const r = resolveEnhancementWithChoice(en, en && enhChoices[en.id]);
      if (r && r.effect && r.effect.fightsFirst) return true;
    }
    for (const dr of [...((atkOpts && atkOpts.detachmentRules) || []), ...((defOpts && defOpts.detachmentRules) || [])]) {
      const r = resolveDetachmentRuleWithChoice(dr, dr && detChoices[dr.id]);
      if (r && r.effect && r.effect.fightsFirst) return true;
    }
    if (!isBattleShocked) {
      for (const st of [...((atkOpts && atkOpts.stratagems) || []), ...((defOpts && defOpts.stratagems) || [])]) {
        const r = resolveStratagemWithChoice(st, st && stratChoices[st.id]);
        const eff = r && (r.combatEffect || r.effect);
        if (eff && eff.fightsFirst) return true;
      }
    }
    return false;
  }

  /**
   * Detects official 11th Edition Engagement Range shooting exceptions on a unit ability,
   * enhancement, detachment rule, or stratagem (e.g. Leman Russ Demolisher 'Line-breaker',
   * Chaos Vindicator 'Siege Shield', Hellhammer 'Close-quarters Warfare', Imperial Knights
   * 'POINT-BLANK BARRAGE', Astra Militarum 'CALLOUS SACRIFICE', Chaos Daemons 'FICKLEFIRE',
   * Death Guard 'ALL IS ROT').
   */
  function extractEngagedShootingOverride(item) {
    if (!item) return null;
    const eff = item.combatEffect || item.effect || {};
    let allowBlast = Boolean(eff.allowBlastInEngagement || eff.ignoreEngagementForShooting);
    let blastWeapon = eff.blastInEngagementWeapon ? String(eff.blastInEngagementWeapon).trim().toLowerCase() : null;
    let ignoreHitPenalty = Boolean(eff.ignoreEngagedHitPenalty);
    let ignoreEngagement = Boolean(eff.ignoreEngagementForShooting);
    let blastSelfMwOn1 = Boolean(eff.blastSelfMwOn1);

    const txt = String(item.description || item.effectText || item.text || '').replace(/\s+/g, ' ');
    if (txt && /engagement range/i.test(txt)) {
      const mWep = txt.match(/when making ranged attacks with its ([^,.;]+?),\s*this model can target enemy units within engagement range/i);
      if (mWep) {
        allowBlast = true;
        blastWeapon = mWep[1].trim().toLowerCase();
      }
      if (/when making ranged attacks with blast weapons[^.]*can target enemy units within engagement range/i.test(txt)
        || /blast weapons[^.]*can target enemy units within engagement range/i.test(txt)) {
        allowBlast = true;
        blastWeapon = null;
      }
      if (/not considered to be within engagement range[^.]*(?:selecting targets|resolving attacks)[^.]*ranged weapons/i.test(txt)) {
        ignoreEngagement = true;
        allowBlast = true;
        blastWeapon = null;
        if (/and resolving attacks with/i.test(txt)) {
          ignoreHitPenalty = true;
        }
      }
      if (/does not suffer the penalty to (?:its|their) hit rolls for (?:making ranged attacks while|being within engagement range)/i.test(txt)) {
        ignoreHitPenalty = true;
      }
      if (/blast weapon[^.]*unmodified hit roll of 1[^.]*suffers 1 mortal wound/i.test(txt)) {
        blastSelfMwOn1 = true;
      }
    }

    if (!allowBlast && !ignoreHitPenalty && !ignoreEngagement && !blastSelfMwOn1) return null;
    return {
      source: item.name || 'Special Ability',
      allowBlast,
      blastWeapon,
      ignoreHitPenalty,
      ignoreEngagement,
      blastSelfMwOn1
    };
  }

  /**
   * Evaluates whether `unit` may shoot `weapon` while within Engagement Range per official
   * 11th Edition Core Rules Sec. 10.06 & 24.04 (Big Guns Never Tire / Close-Quarters / Blast),
   * factoring in active special unit abilities, enhancements, detachment rules, stratagems,
   * Battle-shock, and target FORTIFICATION rules.
   */
  function getEngagedShootingPermission(unit, weapon, atkOpts, defender, allAbilities) {
    const kw = normalizeKeywords(unit && unit.keywords);
    const isMonsterOrVehicle = kw.includes('MONSTER') || kw.includes('VEHICLE');
    const abs = Array.isArray(allAbilities) ? allAbilities : ((weapon && weapon.abilities) || []);
    const hasBlast = abs.some((a) => a && a.id === 'BLAST');
    const hasCQ = abs.some((a) => a && (a.id === 'CLOSE-QUARTERS' || a.id === 'PISTOL'));
    const wNameLow = String((weapon && weapon.name) || '').toLowerCase();

    const defKw = normalizeKeywords(defender && defender.keywords);
    const targetIsFortification = defKw.includes('FORTIFICATION')
      || Boolean(defender && (defender.abilities || []).some((a) => /^fortification$/i.test((a && a.name) || '')));

    const opts = atkOpts || {};
    const activeMap = opts.activeAbilities || {};
    const overrides = [];

    if (opts.allowBlastInEngagement) {
      overrides.push({ source: 'Special Ability Override', allowBlast: true, blastWeapon: null, ignoreHitPenalty: Boolean(opts.ignoreEngagedHitPenalty), ignoreEngagement: false, blastSelfMwOn1: false });
    } else if (opts.ignoreEngagedHitPenalty) {
      overrides.push({ source: 'Special Ability Override', allowBlast: false, blastWeapon: null, ignoreHitPenalty: true, ignoreEngagement: false, blastSelfMwOn1: false });
    }

    // 1. Unit datasheet abilities (respecting explicit user toggle off, while auto-enabling passive built-in traits like Line-breaker / Siege Shield / Close-quarters Warfare)
    for (const ab of ((unit && unit.abilities) || [])) {
      if (!ab) continue;
      if (ab.requiresLeaderAlive && opts.leaderAlive === false) continue;
      const ov = extractEngagedShootingOverride(ab);
      if (!ov) continue;
      const toggled = (ab.id && (ab.id in activeMap))
        ? Boolean(activeMap[ab.id])
        : (ab.category === 'optional' ? Boolean(ab.defaultActive) : true);
      if (toggled) overrides.push(ov);
    }

    // 2. Equipped Enhancements
    for (const en of (opts.enhancements || [])) {
      const ov = extractEngagedShootingOverride(en);
      if (ov) overrides.push(ov);
    }

    // 3. Active Detachment Rules & non-Battle-shocked Combat Stratagems
    for (const dr of (opts.detachmentRules || [])) {
      const ov = extractEngagedShootingOverride(dr);
      if (ov) overrides.push(ov);
    }
    if (!opts.battleShocked) {
      for (const st of (opts.stratagems || [])) {
        const ov = extractEngagedShootingOverride(st);
        if (ov) overrides.push(ov);
      }
    }

    let blastAllowed = false;
    let blastOverrideSource = '';
    let ignoreEngagement = false;
    let ignoreHitPenalty = false;
    let ignoreHitPenaltySource = '';
    let blastSelfMwOn1 = false;

    for (const ov of overrides) {
      if (ov.ignoreEngagement) ignoreEngagement = true;
      if (ov.ignoreHitPenalty && !ignoreHitPenalty) {
        ignoreHitPenalty = true;
        ignoreHitPenaltySource = ov.source;
      }
      if (ov.allowBlast) {
        const wepMatch = !ov.blastWeapon || wNameLow.includes(ov.blastWeapon);
        if (wepMatch) {
          blastAllowed = true;
          if (!blastOverrideSource) blastOverrideSource = ov.source;
          if (ov.blastSelfMwOn1) blastSelfMwOn1 = true;
        }
      }
    }

    if (hasBlast) {
      if (!blastAllowed) {
        return {
          allowed: false,
          blockedByEngaged: true,
          blockedByBlast: true,
          blockedReason: 'Blocked: [BLAST] cannot shoot into Engagement Range (Sec. 10.06 / 24.04)',
          blastOverrideSource: '',
          ignoreHitPenalty: false,
          ignoreHitPenaltySource: '',
          blastSelfMwOn1: false
        };
      }
      return {
        allowed: true,
        blockedByEngaged: false,
        blockedByBlast: false,
        blockedReason: '',
        blastOverrideSource,
        ignoreHitPenalty: ignoreHitPenalty || hasCQ,
        ignoreHitPenaltySource: ignoreHitPenalty ? ignoreHitPenaltySource : (hasCQ ? 'Close-Quarters' : ''),
        blastSelfMwOn1
      };
    }

    if (isMonsterOrVehicle || hasCQ || ignoreEngagement || targetIsFortification) {
      return {
        allowed: true,
        blockedByEngaged: false,
        blockedByBlast: false,
        blockedReason: '',
        blastOverrideSource: '',
        ignoreHitPenalty: ignoreHitPenalty || hasCQ,
        ignoreHitPenaltySource: ignoreHitPenalty ? ignoreHitPenaltySource : (hasCQ ? 'Close-Quarters' : ''),
        blastSelfMwOn1: false
      };
    }

    return {
      allowed: false,
      blockedByEngaged: true,
      blockedByBlast: false,
      blockedReason: 'Blocked: Engaged (Requires [CLOSE-QUARTERS] / [PISTOL] or MONSTER/VEHICLE)',
      blastOverrideSource: '',
      ignoreHitPenalty: false,
      ignoreHitPenaltySource: '',
      blastSelfMwOn1: false
    };
  }

  /**
   * Filters a unit's shooting weapons when Engaged in Melee per official 11th Edition Sec. 10.06 & 24.04:
   *  - [BLAST] weapons are strictly blocked unless an active special ability or stratagem explicitly allows them
   *    (e.g. Leman Russ Demolisher 'Line-breaker', Chaos Vindicator 'Siege Shield', 'POINT-BLANK BARRAGE', 'CALLOUS SACRIFICE').
   *  - Non-MONSTER/Non-VEHICLE units can ONLY shoot [CLOSE-QUARTERS] (or legacy [PISTOL]) weapons while engaged
   *    (unless overridden by a stratagem or targeting a FORTIFICATION).
   *  - MONSTER/VEHICLE units can shoot non-[BLAST] ranged weapons while engaged (-1 Hit unless [CLOSE-QUARTERS] or waived).
   */
  function filterEngagedShootingWeapons(unit, shootWeapons, atkOpts, defender) {
    return (shootWeapons || []).filter((w) => getEngagedShootingPermission(unit, w, atkOpts, defender).allowed);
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
    const mergedChoices = Object.assign(
      {},
      (atkOpts && atkOpts.abilityChoices) || {},
      (defOpts && defOpts.abilityChoices) || {}
    );
    const mergedOpts = { activeAbilities: activeMap, abilityChoices: mergedChoices };
    for (const ab of getEnrichedUnitAbilities(unit)) {
      if (!ab) continue;
      const res = resolveUnitAbilityForOpts(ab, mergedOpts);
      const eff = (res && res.effect) || ab.effect;
      if (!eff || !eff[key]) continue;
      const isOn = ab.id in activeMap ? Boolean(activeMap[ab.id]) : Boolean(ab.defaultActive);
      if (isOn) consider(eff[key]);
    }
    const isBattleShocked = Boolean((atkOpts && atkOpts.battleShocked) || (defOpts && defOpts.battleShocked));
    const enhChoices = Object.assign({}, (atkOpts && atkOpts.enhancementChoices) || {}, (defOpts && defOpts.enhancementChoices) || {});
    const detChoices = Object.assign({}, (atkOpts && atkOpts.detachmentRuleChoices) || {}, (defOpts && defOpts.detachmentRuleChoices) || {});
    const stratChoices = Object.assign({}, (atkOpts && atkOpts.stratagemChoices) || {}, (defOpts && defOpts.stratagemChoices) || {});
    for (const en of [...((atkOpts && atkOpts.enhancements) || []), ...((defOpts && defOpts.enhancements) || [])]) {
      const r = resolveEnhancementWithChoice(en, en && enhChoices[en.id]);
      const eff = r && (r.combatEffect || r.effect);
      if (eff && eff[key]) consider(eff[key]);
    }
    for (const dr of [...((atkOpts && atkOpts.detachmentRules) || []), ...((defOpts && defOpts.detachmentRules) || [])]) {
      const r = resolveDetachmentRuleWithChoice(dr, dr && detChoices[dr.id]);
      const eff = r && (r.combatEffect || r.effect);
      if (eff && eff[key]) consider(eff[key]);
    }
    // 11th Ed Core Rules Sec. 6.02: Battle-shocked units CANNOT be targeted by Stratagems (e.g. Fight-on-Death)!
    if (!isBattleShocked) {
      for (const st of [...((atkOpts && atkOpts.stratagems) || []), ...((defOpts && defOpts.stratagems) || [])]) {
        const r = resolveStratagemWithChoice(st, st && stratChoices[st.id]);
        const eff = r && (r.combatEffect || r.effect);
        if (eff && eff[key]) consider(eff[key]);
      }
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
    const faceRules = (faces) => [1, 2, 3, 4, 5, 6].map((face) => {
      const result = faces[face].result;
      return result === 'crit' ? 'c' : result === 'dev' ? 'd' : result === 'fail' ? 'f' : 'p';
    }).join('');

    // Attacks step (if random dice expression like D6 or D3+3)
    const baseAParsed = parseDiceExpr(eff.weapon.A);
    if (baseAParsed.isRandom || eff.bonusDiceExprs.length > 0) {
      steps.push({
        label: `ATTACKS ${eff.effectiveA}`,
        kind: 'attacks',
        dice: res.attackRolls.map((val) => ({ face: null, displayVal: val, outcome: 'neutral' })),
        summary: `${res.attacks} attacks`
      });
    }

    // Hit step (+ separate Hit RR step if any rerolls occurred!)
    if (eff.isTorrent) {
      steps.push({
        label: 'TORRENT AUTO-HIT',
        kind: 'hit',
        dice: d.hitDice.map(() => ({ face: null, torrent: true, outcome: 'success', badges: ['AUTO'] })),
        totalDice: res.attacks,
        passed: res.totalHits
      });
    } else if (d.hitDice.length > 0) {
      const hitThreshold = eff.effSkill >= 7 ? '6+' : `${Math.max(2, Math.min(6, eff.effSkill - eff.netHitMod))}+`;
      steps.push({
        label: `HIT ${hitThreshold}`,
        kind: 'hit',
        rollFaces: faceRules(eff.hitFaces),
        dice: d.hitDice.map((x) => ({
          face: x.orig !== null ? x.orig : x.face,
          outcome: x.orig !== null ? eff.hitFaces[x.orig].result : x.outcome,
          ...(x.orig !== null ? { replaced: true } : {}),
          badges: x.orig !== null ? [] : x.badges
        })),
        totalDice: d.hitDice.length,
        passed: res.totalHits
      });
      const rerolledHits = d.hitDice.flatMap((die, index) => die.orig !== null ? [{ die, index }] : []);
      if (rerolledHits.length > 0) {
        steps.push({
          label: `HIT RR ${hitThreshold}`,
          kind: 'hit-rr',
          rollFaces: faceRules(eff.hitFaces),
          dice: rerolledHits.map(({ die, index }) => ({ face: die.face, rerolledFrom: die.orig, outcome: die.outcome,
            badges: die.badges.filter((badge) => badge !== 'REROLL'), replaces: index })),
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
        rollFaces: faceRules(eff.woundFaces),
        dice: d.woundDice.map((x) => ({
          face: x.orig !== null ? x.orig : x.face,
          outcome: x.orig !== null ? eff.woundFaces[x.orig].result : x.outcome,
          ...(x.orig !== null ? { replaced: true } : {}),
          badges: x.orig !== null ? [] : x.badges
        })),
        totalDice: d.woundDice.length,
        passed: res.normalWounds + res.devWounds
      });
      const rerolledWounds = d.woundDice.flatMap((die, index) => die.orig !== null ? [{ die, index }] : []);
      if (rerolledWounds.length > 0) {
        steps.push({
          label: `WND RR ${wThresh}`,
          kind: 'wound-rr',
          rollFaces: faceRules(eff.woundFaces),
          dice: rerolledWounds.map(({ die, index }) => ({ face: die.face, rerolledFrom: die.orig, outcome: die.outcome,
            badges: die.badges.filter((badge) => badge !== 'REROLL'), replaces: index })),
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
        rollFaces: faceRules(eff.saveFaces),
        dice: d.saveDice.map((x) => ({
          face: x.face,
          noSave: x.noSave,
          ...(x.orig != null ? { rerolledFrom: x.orig } : {}),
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
        expectedValue: d.damageDice.reduce((sum, die) => sum + die.expected, 0),
        dice: d.damageDice.map((dm, index) => ({
          face: baseDParsed.isRandom && baseDParsed.count === 1 && baseDParsed.flat === 0 ? dm.raw : null,
          ...(baseDParsed.isRandom ? { rawTotal: dm.raw } : {}),
          ...(dm.origRaw != null ? { priorTotal: dm.origRaw } : {}),
          displayVal: dm.resolved,
          trace: { ...dm.source, applied: d.damageApplied[index] ?? 0, ...(index >= d.damageApplied.length ? { skipped: true } : {}) },
          outcome: dm.isDev ? 'dev' : 'unsaved',
          badges: dm.isDev ? ['DEV'] : (dm.melta ? ['MELTA'] : [])
        })),
        totalDamage: res.damageDealt
      });
    }

    // FNP step
    if (d.fnpLog.length > 0) {
      const fnpStepVal = eff.effFnpNormal || eff.effFnpDev || eff.effDef.fnp;
      const fnpTag = (!eff.effDef.fnp && eff.isPsychic && eff.effDef.fnpPsychic)
        ? `FNP ${fnpStepVal}+ (PSYCHIC)`
        : (!eff.effDef.fnp && eff.effDef.fnpMortal)
          ? `FNP ${fnpStepVal}+ (MW)`
          : `FNP ${fnpStepVal}+`;
      steps.push({
        label: fnpTag,
        kind: 'fnp',
        dice: d.fnpLog.map((f) => ({
          face: f.face,
          damageIndex: f.damageIndex,
          ...(Number.isFinite(f.passAt) ? { passAt: Math.ceil(f.passAt) } : {}),
          outcome: f.ignored ? 'saved' : 'fail',
          badges: []
        })),
        ignored: d.fnpLog.filter((x) => x.ignored).length
      });
    }

    // Hazard step
    if (d.hazardDice.length > 0) {
      steps.push({
        label: eff.hazardousFailMax === 1 ? 'HAZARD 1 FAIL' : 'HAZARD 1–2 FAIL',
        kind: 'hazard',
        rollFaces: eff.hazardousFailMax === 1 ? 'fppppp' : 'ffpppp',
        dice: d.hazardDice.map((h) => ({ face: h.face, outcome: h.fail ? 'fail' : 'success', badges: h.fail ? ['FAIL'] : [] }))
      });
    }

    const modifiers = [];
    if (eff.isPrecision && eff.effDef.hasLeader && res.damageDealt > 0) modifiers.push('🎯 PRECISION');
    if (res.leaderSlain > 0) modifiers.push('👑 LEADER SLAIN');
    if (eff.coverApplies) modifiers.push('COVER BS-1');
    if (eff.meltaBonus) modifiers.push(`MELTA +${eff.meltaBonus}`);
    if (eff.hasDevastating && res.devWounds > 0) modifiers.push(`${res.devWounds} DEV MW`);
    if (eff.useLethalHits && res.autoWounds > 0) modifiers.push(`${res.autoWounds} LETHAL`);
    if (res.sustainedBonus > 0) modifiers.push(`+${res.sustainedBonus} SUST`);
    if (eff.netHitMod < 0) modifiers.push('HIT -1');
    if (eff.netHitMod > 0) modifiers.push('HIT +1');

    const hpA = getStateHpSummary(stateA);
    const hpB = getStateHpSummary(stateB);
    const totalHpA = hpA.totalHp;
    const totalHpB = hpB.totalHp;
    const ldrHpA = hpA.ldrHp;
    const ldrHpB = hpB.ldrHp;

    return {
      round,
      phase,
      side, // 'A' (left attacking right) or 'B' (right attacking left)
      attackerName: attackerUnit.name,
      defenderName: defenderUnit.name,
      weaponName: `${eff.weaponCount > 1 ? eff.weaponCount + '× ' : ''}${eff.weapon.name}`,
      rawWeaponName: eff.weapon.name,
      weaponId: eff.weapon.id,
      weaponCount: eff.weaponCount,
      isTorrent: eff.isTorrent,
      isLeaderWeapon: Boolean(eff.weapon.isLeaderWeapon),
      leaderIndex: eff.weapon.leaderIndex ?? null,
      targetsLeader: Boolean(eff.isPrecision && eff.effDef.hasLeader),
      abilities: (eff.weapon.abilities || []).map((a) => a.id),
      weaponS: eff.effS,
      weaponAP: eff.effAP,
      modifiers,
      steps,
      attacks: res.attacks,
      attackHits: res.totalHits - res.sustainedBonus,
      hitTrace: phase === 'shooting' && d.hitDice.length <= 24
        ? d.hitDice.map((die) => die.torrent || die.outcome === 'success' || die.outcome === 'crit')
        : null,
      totalHits: res.totalHits,
      normalWounds: res.normalWounds,
      devWounds: res.devWounds,
      unsavedTotal: res.unsavedTotal,
      damageDealt: res.damageDealt,
      modelsSlain: res.modelsSlain,
      leaderSlain: res.leaderSlain || 0,
      hazardFails: res.hazardFails,
      snapshotA: {
        hp: totalHpA, maxHp: maxHpA,
        bodyHp: hpA.bodyHp, bodyMaxHp: hpA.bodyMaxHp,
        models: stateA.survivingModels + (stateA.leaderModels || 0),
        maxModels: startModelsA,
        bodyguardModels: stateA.survivingModels,
        maxBodyguardModels: stateA.startBodyModels || startModelsA,
        leaderModels: stateA.leaderModels || 0,
        maxLeaderModels: stateA.startLeaderModels || 0,
        leaderHp: ldrHpA,
        leaderMaxHp: hpA.ldrMaxHp,
        attachedChars: hpA.attachedChars,
        woundedHp: stateA.woundedModelHp,
        unitW: stateA.maxW
      },
      snapshotB: {
        hp: totalHpB, maxHp: maxHpB,
        bodyHp: hpB.bodyHp, bodyMaxHp: hpB.bodyMaxHp,
        models: stateB.survivingModels + (stateB.leaderModels || 0),
        maxModels: startModelsB,
        bodyguardModels: stateB.survivingModels,
        maxBodyguardModels: stateB.startBodyModels || startModelsB,
        leaderModels: stateB.leaderModels || 0,
        maxLeaderModels: stateB.startLeaderModels || 0,
        leaderHp: ldrHpB,
        leaderMaxHp: hpB.ldrMaxHp,
        attachedChars: hpB.attachedChars,
        woundedHp: stateB.woundedModelHp,
        unitW: stateB.maxW
      }
    };
  }

  function makeSpecialDuelEvent(round, phase, side, attackerUnit, defenderUnit, weaponName, modifiers, steps, damageDealt, modelsSlain, stateA, stateB, maxHpA, maxHpB, startModelsA, startModelsB) {
    const hpA = getStateHpSummary(stateA);
    const hpB = getStateHpSummary(stateB);
    return {
      round, phase, side,
      attackerName: attackerUnit.name,
      defenderName: defenderUnit.name,
      weaponName,
      rawWeaponName: weaponName,
      weaponCount: 1,
      isTorrent: false,
      isLeaderWeapon: false,
      abilities: [],
      weaponS: 8,
      weaponAP: 0,
      modifiers,
      steps,
      attacks: 0, totalHits: 0, normalWounds: 0, devWounds: 0, unsavedTotal: damageDealt,
      damageDealt, modelsSlain, leaderSlain: 0, hazardFails: 0,
      snapshotA: {
        hp: hpA.totalHp, maxHp: maxHpA, bodyHp: hpA.bodyHp, bodyMaxHp: hpA.bodyMaxHp,
        models: stateA.survivingModels + (stateA.leaderModels || 0), maxModels: startModelsA,
        bodyguardModels: stateA.survivingModels, maxBodyguardModels: stateA.startBodyModels || startModelsA,
        leaderModels: stateA.leaderModels || 0, maxLeaderModels: stateA.startLeaderModels || 0,
        leaderHp: hpA.ldrHp, leaderMaxHp: hpA.ldrMaxHp, attachedChars: hpA.attachedChars,
        woundedHp: stateA.woundedModelHp, unitW: stateA.maxW
      },
      snapshotB: {
        hp: hpB.totalHp, maxHp: maxHpB, bodyHp: hpB.bodyHp, bodyMaxHp: hpB.bodyMaxHp,
        models: stateB.survivingModels + (stateB.leaderModels || 0), maxModels: startModelsB,
        bodyguardModels: stateB.survivingModels, maxBodyguardModels: stateB.startBodyModels || startModelsB,
        leaderModels: stateB.leaderModels || 0, maxLeaderModels: stateB.startLeaderModels || 0,
        leaderHp: hpB.ldrHp, leaderMaxHp: hpB.ldrMaxHp, attachedChars: hpB.attachedChars,
        woundedHp: stateB.woundedModelHp, unitW: stateB.maxW
      }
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
      abilityChoices: baseOpts.abilityChoices || {},
      enhancements: baseOpts.enhancements || [],
      enhancementChoices: baseOpts.enhancementChoices || {},
      detachmentRules: baseOpts.detachmentRules || [],
      detachmentRuleChoices: baseOpts.detachmentRuleChoices || {},
      stratagems: baseOpts.stratagems || [],
      stratagemChoices: baseOpts.stratagemChoices || {},
      combatDistance: baseOpts.combatDistance,
      battleShocked: Boolean(baseOpts.battleShocked),
      allowBlastInEngagement: Boolean(baseOpts.allowBlastInEngagement),
      ignoreEngagedHitPenalty: Boolean(baseOpts.ignoreEngagedHitPenalty)
    };
    return atk;
  }

  function runSingleDuel(unitA, unitB, options, rng, recordTimeline) {
    const defOptsB = options.defender || {};
    const atkOptsA = options.attacker || {};
    const oneWayShoot = Boolean(options.oneWayShoot);
    const meleeOnly = !oneWayShoot && Boolean(options.meleeOnly);
    const shootOnly = oneWayShoot || (Boolean(options.shootOnly) && !meleeOnly);
    const statPhase = meleeOnly ? 'fighting' : 'shooting';

    // Compute starting pools for both units (A = Attacker on Left, B = Defender on Right)
    // Unit A now supports Benefit of Cover (BS -1) & Stealth when Unit B returns fire!
    const effDefA = computeEffectiveDefender(unitA, statPhase, {
      models: atkOptsA.models !== undefined ? atkOptsA.models : unitA.models,
      inCover: Boolean(atkOptsA.inCover),
      stealth: Boolean(atkOptsA.stealth),
      battleShocked: Boolean(atkOptsA.battleShocked),
      fnp: atkOptsA.fnp || null,
      armorOfContempt: Boolean(atkOptsA.armorOfContempt),
      damageMod: atkOptsA.damageMod || 'none',
      saveReroll: atkOptsA.saveReroll || 'none',
      toughnessMod: Number(atkOptsA.toughnessMod) || 0,
      invOverride: atkOptsA.invOverride || null,
      activeAbilities: atkOptsA.activeAbilities || {},
      abilityChoices: atkOptsA.abilityChoices || {},
      enhancements: atkOptsA.enhancements || [],
      enhancementChoices: atkOptsA.enhancementChoices || {},
      detachmentRules: atkOptsA.detachmentRules || [],
      detachmentRuleChoices: atkOptsA.detachmentRuleChoices || {},
      stratagems: atkOptsA.stratagems || [],
      stratagemChoices: atkOptsA.stratagemChoices || {}
    });
    const effDefB = computeEffectiveDefender(unitB, statPhase, defOptsB);

    const startBodyA = effDefA.models;
    const startLdrA = effDefA.leaderModels || 0;
    const startModelsA = startBodyA + startLdrA;
    const startBodyB = effDefB.models;
    const startLdrB = effDefB.leaderModels || 0;
    const startModelsB = startBodyB + startLdrB;

    const stateA = createUnitCombatState(effDefA, false);
    const stateB = createUnitCombatState(effDefB, true);
    const maxHpA = stateA.bodyMaxHp + stateA.leaderTotalMaxHp;
    const maxHpB = stateB.bodyMaxHp + stateB.leaderTotalMaxHp;

    const totalAlive = (st) => (st.survivingModels || 0) + (st.leaderModels || 0);
    const usedOneShot = { A: new Set(), B: new Set() };
    const allowDeadlyDemise = options.deadlyDemise !== false;

    const events = [];
    const captureSnap = Boolean(options.captureRoundSnapshots);
    const roundSnapshots = [];
    let regenWoundsA = 0, regenWoundsB = 0;
    let totalDmgToB = 0;
    let rounds = 0;
    const maxRounds = options.maxRounds || (oneWayShoot ? 20 : 5);

    const shootA = getActiveWeaponsForPhase(unitA, 'shooting');
    const fightA = getActiveWeaponsForPhase(unitA, 'fighting');
    const shootB = getActiveWeaponsForPhase(unitB, 'shooting');
    const fightB = getActiveWeaponsForPhase(unitB, 'fighting');

    const maybeTriggerDeadlyDemise = (round, slainCount, deadSide, deadUnit, enemyUnit, enemyState, enemyEffDef, ddPhase) => {
      if (!allowDeadlyDemise || slainCount <= 0 || totalAlive(enemyState) <= 0) return;
      const ddExpr = getDeadlyDemiseExpr(deadUnit);
      if (!ddExpr) return;
      const ddParsed = parseDiceExpr(ddExpr);
      const triggerRolls = [];
      let totalMw = 0;
      const mwDice = [];
      for (let i = 0; i < slainCount; i++) {
        const r = rollD(6, rng);
        const boom = r === 6;
        triggerRolls.push({ face: r, outcome: boom ? 'crit' : 'fail', badges: boom ? ['BOOM!'] : [] });
        if (boom) {
          const mw = rollDiceExpr(ddParsed, rng);
          totalMw += mw;
          mwDice.push({ face: Math.min(6, Math.max(1, mw)), displayVal: mw, outcome: 'crit', badges: ['MW'] });
        }
      }
      if (totalMw > 0) {
        const res = applyMortalWoundsToState(totalMw, enemyState, enemyEffDef, rng, recordTimeline);
        if (recordTimeline) {
          const steps = [
            { label: 'DEADLY DEMISE (6+)', kind: 'hit', dice: triggerRolls },
            { label: `MORTAL WOUNDS (${ddExpr})`, kind: 'damage', dice: mwDice, totalDamage: res.totalDamageApplied }
          ];
          events.push(makeSpecialDuelEvent(
            round, ddPhase === 'fighting' ? 'fighting' : 'shooting', deadSide, deadUnit, enemyUnit,
            `💥 Deadly Demise ${ddExpr}`,
            ['💥 DEADLY DEMISE', `${res.totalDamageApplied} MW`],
            steps, res.totalDamageApplied, res.modelsSlainNow,
            stateA, stateB, maxHpA, maxHpB, startModelsA, startModelsB
          ));
        }
      }
    };

    const fireSide = (round, phase, side, atkUnit, defUnit, atkState, defState, weaponList, startAtkBody, atkBaseOpts, defBaseOpts, effAtkDef, isEngaged, extraTag, overwatchMode) => {
      if (totalAlive(atkState) <= 0 || totalAlive(defState) <= 0) return { firedAny: false, dmgDealt: 0 };
      const baseFiltered = (phase === 'shooting' && isEngaged && !overwatchMode)
        ? filterEngagedShootingWeapons(atkUnit, weaponList, atkBaseOpts, defUnit)
        : weaponList;
      // Enforce 11th Ed [ONE SHOT] weapons: fire once per battle, skipped in subsequent rounds!
      const effectiveList = baseFiltered.filter((w) => {
        if (!isOneShotWeapon(w)) return true;
        const wk = w.id || w.name;
        return !usedOneShot[side].has(wk);
      });
      if (!effectiveList.length) {
        if (recordTimeline && phase === 'shooting' && isEngaged && !overwatchMode && weaponList.length > 0 && baseFiltered.length === 0) {
          const hadBlastBlocked = weaponList.some((w) => getEngagedShootingPermission(atkUnit, w, atkBaseOpts, defUnit).blockedByBlast);
          events.push(makeSpecialDuelEvent(
            round, 'shooting', side, atkUnit, defUnit,
            hadBlastBlocked
              ? '🚫 Shooting Blocked — [BLAST] cannot fire into Engagement Range (Sec. 10.06 / 24.04)'
              : '🚫 Shooting Blocked — Engaged (Requires [CLOSE-QUARTERS] / [PISTOL] or MONSTER/VEHICLE)',
            [hadBlastBlocked ? '🚫 [BLAST] BLOCKED' : '🚫 ENGAGED LOCK'],
            [], 0, 0,
            stateA, stateB, maxHpA, maxHpB, startModelsA, startModelsB
          ));
        }
        return { firedAny: false, dmgDealt: 0 };
      }
      const isDamaged = Boolean(atkUnit.damagedAt && startAtkBody === 1 && !atkUnit.attachedLeader && atkState.woundedModelHp <= atkUnit.damagedAt);
      const baseModelsForWeapons = Math.max(1, Number(atkUnit.models) || startAtkBody || 1);
      // Strictly allocate Bodyguard weapons to surviving Bodyguard models AND Leader weapons only if Leader is alive!
      const allocated = allocateWeaponsForSurvivors(effectiveList, baseModelsForWeapons, startAtkBody, atkState.survivingModels, atkState.leaderModels || 0);
      const phaseCp = { atkUsed: false, defUsed: false };
      let firedAny = false;
      let sideDmgDealt = 0;
      let blockedReason = '';
      for (const { weapon: w, count: scaledCount } of allocated) {
        if (totalAlive(defState) <= 0 || totalAlive(atkState) <= 0) break;
        const localOpts = {
          combatDistance: (phase === 'shooting' && !isEngaged && !overwatchMode && options.combatDistance != null && options.combatDistance !== '')
            ? Number(options.combatDistance)
            : null,
          attacker: {
            ...buildSideOptions(atkUnit, atkBaseOpts, isDamaged, round === 1, isEngaged),
            overwatchMode: Boolean(overwatchMode),
            useCommandReroll: hasStratFlag(atkBaseOpts, 'useCommandReroll', 'commandReroll', atkUnit),
            leaderAlive: (atkState.leaderModels || 0) > 0
          },
          defender: {
            ...defBaseOpts,
            useCommandReroll: hasStratFlag(defBaseOpts, 'useCommandReroll', 'commandReroll', defUnit),
            leaderAlive: (defState.leaderModels || 0) > 0,
            bodyguardDead: defState.survivingModels <= 0
          }
        };
        const scaledW = scaledCount === w.count ? w : { ...w, count: scaledCount };
        const eff = computeEffectiveWeapon(scaledW, atkUnit, defUnit, phase, totalAlive(defState), localOpts);
        if (eff.outOfRange) {
          if (!blockedReason) blockedReason = eff.outOfRangeReason || 'Out of range';
          continue;
        }
        firedAny = true;
        const isOneShot = isOneShotWeapon(w);
        if (isOneShot) usedOneShot[side].add(w.id || w.name);
        const res = resolveWeaponInstance(eff, defState, rng, recordTimeline, phaseCp);
        sideDmgDealt += Number(res.damageDealt) || 0;
        if (side === 'A') totalDmgToB += Number(res.damageDealt) || 0;
        // Apply 11th Ed [HAZARDOUS] self-casualties immediately (06.03: 1 MW, or 3 MW Monster/Vehicle; respects MW & Psychic FNP)
        const hazardSlain = res.hazardFails > 0
          ? applyHazardousSelfCasualties(atkUnit, atkState, effAtkDef, res.hazardFails, rng, eff.isPsychic)
          : 0;
        // Apply Point-Blank Barrage self mortal wounds on unmodified Hit rolls of 1 with [BLAST] in Engagement Range
        const pbSelfDmg = (res.pointBlankSelfMw > 0 && totalAlive(atkState) > 0)
          ? applyMortalWoundsToState(res.pointBlankSelfMw, atkState, effAtkDef, rng, false).totalDamageApplied
          : 0;
        if (recordTimeline) {
          const ev = makeLiveWeaponEvent(round, phase, side, atkUnit, defUnit, eff, res, stateA, stateB, maxHpA, maxHpB, startModelsA, startModelsB);
          if (isDamaged) ev.modifiers.unshift('DAMAGED -1 HIT');
          if (isOneShot) ev.modifiers.unshift('🚀 ONE SHOT');
          if (overwatchMode) ev.modifiers.unshift(eff.isTorrent ? '🔥 FIRE OVERWATCH (TORRENT)' : `🔥 FIRE OVERWATCH (${eff.effSkill}+)`);
          if (phase === 'shooting' && isEngaged && !overwatchMode) {
            const isCQ = (w.abilities || []).some((a) => a.id === 'CLOSE-QUARTERS' || a.id === 'PISTOL');
            if (eff.blastOverrideSource) {
              ev.modifiers.unshift(`💥 ${eff.blastOverrideSource.toUpperCase()} ([BLAST] OK)`);
            }
            if (isCQ) {
              ev.modifiers.unshift('CLOSE-QUARTERS');
            } else if (eff.ignoreEngagedHitPenalty) {
              ev.modifiers.unshift(`🎯 NO ENGAGED -1 HIT (${(eff.ignoreEngagedHitPenaltySource || 'ABILITY').toUpperCase()})`);
            } else {
              ev.modifiers.unshift('ENGAGED -1 HIT');
            }
          }
          if (extraTag) ev.modifiers.unshift(extraTag);
          if (hazardSlain > 0) ev.modifiers.push(`⚠ ${hazardSlain} HAZARD SLAIN`);
          if (pbSelfDmg > 0) ev.modifiers.push(`💥 ${pbSelfDmg} SELF MW`);
          events.push(ev);
        }
      }
      if (!firedAny && blockedReason && recordTimeline) {
        events.push(makeSpecialDuelEvent(
          round, 'shooting', side, atkUnit, defUnit,
          `🚫 No Valid Target — ${blockedReason}`,
          [/lone operative/i.test(blockedReason) ? '👁️ LONE OPERATIVE' : '📏 OUT OF RANGE'],
          [], 0, 0,
          stateA, stateB, maxHpA, maxHpB, startModelsA, startModelsB
        ));
      }
      return { firedAny, dmgDealt: sideDmgDealt };
    };

    const defOptsForA = {
      models: startBodyA,
      inCover: Boolean(atkOptsA.inCover),
      stealth: Boolean(atkOptsA.stealth),
      battleShocked: Boolean(atkOptsA.battleShocked),
      fnp: atkOptsA.fnp || null,
      armorOfContempt: Boolean(atkOptsA.armorOfContempt),
      damageMod: atkOptsA.damageMod || 'none',
      saveReroll: atkOptsA.saveReroll || 'none',
      toughnessMod: Number(atkOptsA.toughnessMod) || 0,
      invOverride: atkOptsA.invOverride || null,
      activeAbilities: atkOptsA.activeAbilities || {},
      abilityChoices: atkOptsA.abilityChoices || {},
      enhancements: atkOptsA.enhancements || [],
      enhancementChoices: atkOptsA.enhancementChoices || {},
      detachmentRules: atkOptsA.detachmentRules || [],
      detachmentRuleChoices: atkOptsA.detachmentRuleChoices || {},
      stratagems: atkOptsA.stratagems || [],
      stratagemChoices: atkOptsA.stratagemChoices || {},
      useCommandReroll: hasStratFlag(atkOptsA, 'useCommandReroll', 'commandReroll', unitA)
    };
    const atkOptsForB = {
      withinHalfRange: defOptsB.withinHalfRange !== undefined ? defOptsB.withinHalfRange : true,
      movedLe3: Boolean(defOptsB.movedLe3),
      charged: defOptsB.charged !== undefined ? defOptsB.charged : true,
      indirectFire: Boolean(defOptsB.indirectFire),
      indirectSpotted: defOptsB.indirectSpotted !== undefined ? defOptsB.indirectSpotted : true,
      combatDistance: defOptsB.combatDistance !== undefined ? defOptsB.combatDistance : options.combatDistance,
      battleShocked: Boolean(defOptsB.battleShocked),
      lethalMode: defOptsB.lethalMode || 'optimal',
      hitMod: Number(defOptsB.hitMod) || 0,
      woundMod: Number(defOptsB.woundMod) || 0,
      strengthMod: Number(defOptsB.strengthMod) || 0,
      apMod: Number(defOptsB.apMod) || 0,
      hitReroll: defOptsB.hitReroll || 'none',
      woundReroll: defOptsB.woundReroll || 'none',
      critHitOn: Number(defOptsB.critHitOn) || 6,
      critWoundOn: Number(defOptsB.critWoundOn) || 6,
      activeAbilities: defOptsB.activeAbilities || {},
      abilityChoices: defOptsB.abilityChoices || {},
      enhancements: defOptsB.enhancements || [],
      enhancementChoices: defOptsB.enhancementChoices || {},
      detachmentRules: defOptsB.detachmentRules || [],
      detachmentRuleChoices: defOptsB.detachmentRuleChoices || {},
      stratagems: defOptsB.stratagems || [],
      stratagemChoices: defOptsB.stratagemChoices || {},
      allowBlastInEngagement: Boolean(defOptsB.allowBlastInEngagement),
      ignoreEngagedHitPenalty: Boolean(defOptsB.ignoreEngagedHitPenalty),
      useGrenades: hasStratFlag(defOptsB, 'useGrenades', 'useGrenades', unitB),
      useTankShock: hasStratFlag(defOptsB, 'useTankShock', 'useTankShock', unitB),
      useOverwatch: hasStratFlag(defOptsB, 'useOverwatch', 'useOverwatch', unitB),
      useCommandReroll: hasStratFlag(defOptsB, 'useCommandReroll', 'commandReroll', unitB),
      regenMode: defOptsB.regenMode || 'off'
    };

    const firstSide = oneWayShoot ? 'A' : (options.firstSide === 'B' ? 'B' : 'A');
    const sideConfigs = {
      A: { side: 'A', unit: unitA, state: stateA, shoot: shootA, fight: fightA, startBody: startBodyA, atkOpts: atkOptsA, defOpts: defOptsForA, effDef: effDefA, maxW: effDefA.W, rawOpts: atkOptsA },
      B: { side: 'B', unit: unitB, state: stateB, shoot: shootB, fight: fightB, startBody: startBodyB, atkOpts: atkOptsForB, defOpts: defOptsB, effDef: effDefB, maxW: effDefB.W, rawOpts: defOptsB }
    };
    const first = sideConfigs[firstSide];
    const second = sideConfigs[firstSide === 'A' ? 'B' : 'A'];
    const startDist = (options.combatDistance != null && options.combatDistance !== '') ? Number(options.combatDistance) : null;
    let isEngaged = meleeOnly || Boolean(atkOptsA.engaged) || Boolean(defOptsB.engaged) || (Number.isFinite(startDist) && startDist > 0 && startDist <= 1);

    const runGrenadesFor = (round, actor, target) => {
      const grenSrc = round === 1 ? getStratFlagSource(actor.rawOpts, 'useGrenades', 'useGrenades', actor.unit) : null;
      if (!grenSrc || totalAlive(actor.state) <= 0 || totalAlive(target.state) <= 0) return;
      const gDice = [];
      let mw = 0;
      for (let i = 0; i < 6; i++) {
        const f = rollD(6, rng);
        const hit = f >= 4;
        if (hit) mw++;
        gDice.push({ face: f, outcome: hit ? 'crit' : 'fail', badges: hit ? ['MW'] : [] });
      }
      const res = mw > 0 ? applyMortalWoundsToState(mw, target.state, target.effDef, rng, recordTimeline) : { totalDamageApplied: 0, modelsSlainNow: 0 };
      if (target.side === 'B') totalDmgToB += Number(res.totalDamageApplied) || 0;
      if (recordTimeline) {
        const gTitle = grenSrc.free ? `💣 ${grenSrc.source}: Explosives (0 CP)` : '💣 Core Stratagem: Grenades (1 CP)';
        events.push(makeSpecialDuelEvent(
          round, 'shooting', actor.side, actor.unit, target.unit,
          gTitle,
          ['💣 EXPLOSIVES (4+)', `${res.totalDamageApplied} MW`],
          [{ label: 'EXPLOSIVES 6D6 (4+)', kind: 'wound', dice: gDice, totalDamage: res.totalDamageApplied }],
          res.totalDamageApplied, res.modelsSlainNow,
          stateA, stateB, maxHpA, maxHpB, startModelsA, startModelsB
        ));
      }
      if (!oneWayShoot && res.modelsSlainNow > 0) maybeTriggerDeadlyDemise(round, res.modelsSlainNow, target.side, target.unit, actor.unit, actor.state, actor.effDef);
    };

    const runTankShockFor = (round, actor, target) => {
      if (round !== 1 || totalAlive(actor.state) <= 0 || totalAlive(target.state) <= 0) return;
      if (actor.atkOpts && actor.atkOpts.charged === false) return;
      const tsSrc = getStratFlagSource(actor.rawOpts, 'useTankShock', 'useTankShock', actor.unit);
      if (tsSrc) {
        const nDice = Math.max(1, Number(actor.unit.stats && actor.unit.stats.T) || 8);
        const tDice = [];
        let mw = 0;
        for (let i = 0; i < nDice; i++) {
          const f = rollD(6, rng);
          const hit = f >= 5;
          if (hit) mw++;
          tDice.push({ face: f, outcome: hit ? 'crit' : 'fail', badges: hit ? ['MW'] : [] });
        }
        mw = Math.min(6, mw);
        const res = mw > 0 ? applyMortalWoundsToState(mw, target.state, target.effDef, rng, recordTimeline) : { totalDamageApplied: 0, modelsSlainNow: 0 };
        if (recordTimeline) {
          const tsTitle = tsSrc.free
            ? `🚜 ${tsSrc.source}: Crushing Impact (0 CP · ${nDice}D6)`
            : `🚜 Core Stratagem: Crushing Impact (1 CP · ${nDice}D6)`;
          events.push(makeSpecialDuelEvent(
            round, 'fighting', actor.side, actor.unit, target.unit,
            tsTitle,
            ['🚜 CRUSHING IMPACT (5+)', `${res.totalDamageApplied} MW`],
            [{ label: `CRUSHING IMPACT ${nDice}D6 (5+ · MAX 6)`, kind: 'wound', dice: tDice, totalDamage: res.totalDamageApplied }],
            res.totalDamageApplied, res.modelsSlainNow,
            stateA, stateB, maxHpA, maxHpB, startModelsA, startModelsB
          ));
        }
        if (res.modelsSlainNow > 0) maybeTriggerDeadlyDemise(round, res.modelsSlainNow, target.side, target.unit, actor.unit, actor.state, actor.effDef, 'fighting');
      }
      const cmws = getActiveChargeMortalAbilities(actor.unit, actor.rawOpts);
      for (const item of cmws) {
        if (totalAlive(actor.state) <= 0 || totalAlive(target.state) <= 0) break;
        const r = rollSingleChargeMortalSpec(item.spec, actor.unit, actor.state, rng);
        const res = r.mw > 0 ? applyMortalWoundsToState(r.mw, target.state, target.effDef, rng, recordTimeline) : { totalDamageApplied: 0, modelsSlainNow: 0 };
        if (recordTimeline) {
          events.push(makeSpecialDuelEvent(
            round, 'fighting', actor.side, actor.unit, target.unit,
            `⚡ ${item.ab.name}`,
            ['⚡ CHARGE MW', `${res.totalDamageApplied} MW`],
            [{ label: `${item.ab.name.toUpperCase()} (${r.dice.length}D6)`, kind: 'wound', dice: r.dice, totalDamage: res.totalDamageApplied }],
            res.totalDamageApplied, res.modelsSlainNow,
            stateA, stateB, maxHpA, maxHpB, startModelsA, startModelsB
          ));
        }
        if (res.modelsSlainNow > 0) maybeTriggerDeadlyDemise(round, res.modelsSlainNow, target.side, target.unit, actor.unit, actor.state, actor.effDef, 'fighting');
      }
    };

    while (rounds < maxRounds && totalAlive(stateA) > 0 && totalAlive(stateB) > 0) {
      if (oneWayShoot) {
        const hasRemainingShoot = first.shoot.some((w) => !isOneShotWeapon(w) || !usedOneShot.A.has(w.id || w.name));
        const hasRd1Grenades = rounds === 0 && hasStratFlag(first.rawOpts, 'useGrenades', 'useGrenades', first.unit);
        if (!hasRemainingShoot && !hasRd1Grenades) {
          if (rounds === 0) rounds = 1;
          break;
        }
      }
      if (!oneWayShoot && shootOnly && first.shoot.length === 0 && second.shoot.length === 0) {
        rounds = 1;
        break;
      }
      rounds++;
      // Between-Round Regeneration (Round 2+: Necrons Reanimation Protocols / Apothecary Narthecium)
      if (rounds > 1) {
        for (const [actor, other] of [[first, second], [second, first]]) {
          const regen = applyBetweenRoundRegen(actor.unit, actor.state, actor.rawOpts, rng);
          if (regen) {
            if (actor.side === 'A') regenWoundsA += Number(regen.woundsRestored) || 0;
            else regenWoundsB += Number(regen.woundsRestored) || 0;
          }
          if (regen && recordTimeline) {
            events.push(makeSpecialDuelEvent(
              rounds, 'shooting', actor.side, actor.unit, other.unit,
              `💚 ${regen.label}`,
              ['💚 REGENERATED', `+${regen.woundsRestored}W${regen.modelsRestored ? ` (+${regen.modelsRestored}m)` : ''}`],
              regen.roll ? [{ label: regen.rollLabel || 'REANIMATION (D3)', kind: 'attacks', dice: [{ face: Math.min(6, regen.roll), displayVal: regen.roll, outcome: 'success', badges: [`+${regen.woundsRestored}W`] }] }] : [],
              0, 0, stateA, stateB, maxHpA, maxHpB, startModelsA, startModelsB
            ));
          }
        }
      }

      // Shooting Phase (Round 1 & all Shoot Duel / One-Way Shoot-to-Wipe rounds: ranged shooting; Full Duel Round 2+: official 11th Ed 10.06 Engaged Close-Quarters Shooting!)
      if (!meleeOnly) {
        runGrenadesFor(rounds, first, second);
        if (totalAlive(second.state) <= 0 || totalAlive(first.state) <= 0) break;

        const secBeforeShoot1 = totalAlive(second.state);
        const fireRes1 = fireSide(rounds, 'shooting', first.side, first.unit, second.unit, first.state, second.state, first.shoot, first.startBody, first.atkOpts, second.defOpts, first.effDef, isEngaged, null, false);
        const secSlainShoot = secBeforeShoot1 - totalAlive(second.state);
        if (oneWayShoot) {
          if (captureSnap) {
            const sA = getStateHpSummary(stateA);
            const sB = getStateHpSummary(stateB);
            roundSnapshots.push({
              round: rounds,
              hpA: sA.totalHp,
              hpB: sB.totalHp,
              modelsA: totalAlive(stateA),
              modelsB: totalAlive(stateB),
              aliveA: totalAlive(stateA) > 0,
              aliveB: totalAlive(stateB) > 0
            });
          }
          // In One-Way Shoot to Wipe, Unit B never returns fire. Stop cleanly if Unit B is wiped OR Unit A had 0 fireable ranged weapons!
          if (totalAlive(second.state) <= 0 || totalAlive(first.state) <= 0 || !fireRes1.firedAny) break;
          continue;
        }
        if (secSlainShoot > 0 && totalAlive(first.state) > 0) {
          const sodT = getOnDeathThreshold(second.unit, second.atkOpts, second.defOpts, 'shoot', options);
          const sodPassed = rollOnDeathSurvivors(secSlainShoot, sodT, rng);
          if (sodPassed > 0 && second.shoot.length > 0) {
            const tempSod = { survivingModels: sodPassed, woundedModelHp: 1, maxW: second.maxW, leaderModels: 0 };
            const beforeLen = events.length;
            fireSide(rounds, 'shooting', second.side, second.unit, first.unit, tempSod, first.state, second.shoot, second.startBody, second.atkOpts, first.defOpts, second.effDef, isEngaged, null, false);
            if (recordTimeline) {
              const lbl = sodT === 1 ? `SHOOT ON DEATH (${sodPassed})` : `SHOOT ON DEATH ${sodT}+ (${sodPassed}/${secSlainShoot})`;
              for (let k = beforeLen; k < events.length; k++) events[k].modifiers.unshift(lbl);
            }
          }
        }
        if (secSlainShoot > 0) {
          maybeTriggerDeadlyDemise(rounds, secSlainShoot, second.side, second.unit, first.unit, first.state, first.effDef);
        }
        if (totalAlive(second.state) <= 0 || totalAlive(first.state) <= 0) break;

        runGrenadesFor(rounds, second, first);
        if (totalAlive(first.state) <= 0 || totalAlive(second.state) <= 0) break;

        const firstBeforeShoot2 = totalAlive(first.state);
        fireSide(rounds, 'shooting', second.side, second.unit, first.unit, second.state, first.state, second.shoot, second.startBody, second.atkOpts, first.defOpts, second.effDef, isEngaged, null, false);
        const firstSlainShoot = firstBeforeShoot2 - totalAlive(first.state);
        if (firstSlainShoot > 0 && totalAlive(second.state) > 0) {
          const sodT = getOnDeathThreshold(first.unit, first.atkOpts, first.defOpts, 'shoot', options);
          const sodPassed = rollOnDeathSurvivors(firstSlainShoot, sodT, rng);
          if (sodPassed > 0 && first.shoot.length > 0) {
            const tempSod = { survivingModels: sodPassed, woundedModelHp: 1, maxW: first.maxW, leaderModels: 0 };
            const beforeLen = events.length;
            fireSide(rounds, 'shooting', first.side, first.unit, second.unit, tempSod, second.state, first.shoot, first.startBody, first.atkOpts, second.defOpts, first.effDef, isEngaged, null, false);
            if (recordTimeline) {
              const lbl = sodT === 1 ? `SHOOT ON DEATH (${sodPassed})` : `SHOOT ON DEATH ${sodT}+ (${sodPassed}/${firstSlainShoot})`;
              for (let k = beforeLen; k < events.length; k++) events[k].modifiers.unshift(lbl);
            }
          }
        }
        if (firstSlainShoot > 0) {
          maybeTriggerDeadlyDemise(rounds, firstSlainShoot, first.side, first.unit, second.unit, second.state, second.effDef);
        }
        if (totalAlive(first.state) <= 0 || totalAlive(second.state) <= 0) break;
      }

      // Fight Phase (skipped completely in Shoot Duel so units stay at range and never become Engaged!)
      if (!shootOnly) {
        // Pre-Charge Fire Overwatch (Round 1 Full Duel: defender shoots on unmodified 6+ or unit 5+/4+ before incoming Charge!)
        if (!meleeOnly && rounds === 1 && hasStratFlag(second.rawOpts, 'useOverwatch', 'useOverwatch', second.unit) && second.shoot.length > 0 && totalAlive(second.state) > 0 && totalAlive(first.state) > 0) {
          const firstBeforeOw = totalAlive(first.state);
          fireSide(rounds, 'shooting', second.side, second.unit, first.unit, second.state, first.state, second.shoot, second.startBody, second.atkOpts, first.defOpts, second.effDef, false, null, true);
          const owSlain = firstBeforeOw - totalAlive(first.state);
          if (owSlain > 0) maybeTriggerDeadlyDemise(rounds, owSlain, first.side, first.unit, second.unit, second.state, second.effDef);
          if (totalAlive(first.state) <= 0 || totalAlive(second.state) <= 0) break;
        }

        // Round 1 Charge Tank Shock (1 CP)
        runTankShockFor(rounds, first, second);
        if (totalAlive(second.state) <= 0 || totalAlive(first.state) <= 0) break;

        isEngaged = true;

        // Official 11th Ed Core Rules (Sec. 12 & 24.13): In the Fights First step, the defending (non-active)
        // player selects the first unit to fight — so a [FIGHTS FIRST] defender ALWAYS strikes before an enemy
        // that charged them in Round 1, AND before a non-[FIGHTS FIRST] opponent in Round 2+ ongoing melee!
        const firstHasFF = unitHasFightsFirst(first.unit, first.atkOpts, first.defOpts);
        const secondHasFF = unitHasFightsFirst(second.unit, second.atkOpts, second.defOpts);
        const firstChargedR1 = rounds === 1 && (!meleeOnly || Boolean(first.atkOpts && first.atkOpts.charged));
        const secondStrikesFirst = Boolean(secondHasFF && (firstChargedR1 || !firstHasFF));
        const fightFirst = secondStrikesFirst ? second : first;
        const fightSecond = fightFirst === first ? second : first;
        const ffTag = secondStrikesFirst ? 'FIGHTS FIRST' : null;

        const secondAliveBeforeMelee = totalAlive(fightSecond.state);
        const secondLdrBeforeMelee = fightSecond.state.leaderModels || 0;
        fireSide(rounds, 'fighting', fightFirst.side, fightFirst.unit, fightSecond.unit, fightFirst.state, fightSecond.state, fightFirst.fight, fightFirst.startBody, fightFirst.atkOpts, fightSecond.defOpts, fightFirst.effDef, true, ffTag, false);
        const secondSlainInMelee = secondAliveBeforeMelee - totalAlive(fightSecond.state);
        const secondLdrSlainInMelee = secondLdrBeforeMelee - (fightSecond.state.leaderModels || 0);
        if (secondSlainInMelee > 0) {
          maybeTriggerDeadlyDemise(rounds, secondSlainInMelee, fightSecond.side, fightSecond.unit, fightFirst.unit, fightFirst.state, fightFirst.effDef, 'fighting');
        }

        let fodPassed = 0;
        let fodThresh = null;
        if (secondSlainInMelee > 0 && totalAlive(fightFirst.state) > 0) {
          fodThresh = getOnDeathThreshold(fightSecond.unit, fightSecond.atkOpts, fightSecond.defOpts, 'fight', options);
          fodPassed = rollOnDeathSurvivors(secondSlainInMelee, fodThresh, rng);
        }

        const totalFightBackModels = totalAlive(fightSecond.state) + fodPassed;
        if (totalFightBackModels > 0 && totalAlive(fightFirst.state) > 0) {
          const firstAliveBeforeBack = totalAlive(fightFirst.state);
          if (fodPassed > 0) {
            const tempFightState = {
              survivingModels: fightSecond.state.survivingModels + Math.max(0, fodPassed - secondLdrSlainInMelee),
              woundedModelHp: fightSecond.state.survivingModels > 0 ? fightSecond.state.woundedModelHp : 1,
              maxW: fightSecond.maxW,
              leaderModels: (fightSecond.state.leaderModels || 0) + Math.min(fodPassed, secondLdrSlainInMelee),
              leaderHp: 1,
              leaderMaxW: fightSecond.state.leaderMaxW || 0
            };
            const beforeLen = events.length;
            fireSide(rounds, 'fighting', fightSecond.side, fightSecond.unit, fightFirst.unit, tempFightState, fightFirst.state, fightSecond.fight, fightSecond.startBody, fightSecond.atkOpts, fightFirst.defOpts, fightSecond.effDef, true, null, false);
            if (recordTimeline) {
              const lbl = fodThresh === 1
                ? `FIGHT ON DEATH (${fodPassed})`
                : `FIGHT ON DEATH ${fodThresh}+ (${fodPassed}/${secondSlainInMelee})`;
              for (let k = beforeLen; k < events.length; k++) events[k].modifiers.unshift(lbl);
            }
          } else {
            fireSide(rounds, 'fighting', fightSecond.side, fightSecond.unit, fightFirst.unit, fightSecond.state, fightFirst.state, fightSecond.fight, fightSecond.startBody, fightSecond.atkOpts, fightFirst.defOpts, fightSecond.effDef, true, null, false);
          }
          const firstSlainBack = firstAliveBeforeBack - totalAlive(fightFirst.state);
          if (firstSlainBack > 0) {
            maybeTriggerDeadlyDemise(rounds, firstSlainBack, fightFirst.side, fightFirst.unit, fightSecond.unit, fightSecond.state, fightSecond.effDef, 'fighting');
          }
        }
      }
      if (captureSnap) {
        const sA = getStateHpSummary(stateA);
        const sB = getStateHpSummary(stateB);
        roundSnapshots.push({
          round: rounds,
          hpA: sA.totalHp,
          hpB: sB.totalHp,
          modelsA: totalAlive(stateA),
          modelsB: totalAlive(stateB),
          aliveA: totalAlive(stateA) > 0,
          aliveB: totalAlive(stateB) > 0
        });
      }
    }

    const finA = getStateHpSummary(stateA);
    const finB = getStateHpSummary(stateB);
    const remHpA = finA.totalHp;
    const remHpB = finB.totalHp;

    let winner = 'draw';
    if (remHpA > 0 && remHpB === 0) winner = 'A';
    else if (remHpB > 0 && remHpA === 0) winner = 'B';
    else if (remHpA > 0 && remHpB > 0) {
      const pctA = remHpA / maxHpA, pctB = remHpB / maxHpB;
      if (Math.abs(pctA - pctB) < 0.001) winner = 'draw';
      else winner = pctA > pctB ? 'A' : 'B';
    }

    const eliminatedB = totalAlive(stateB) === 0;
    return {
      winner,
      firstSide,
      meleeOnly,
      shootOnly,
      oneWayShoot,
      eliminatedB,
      roundsToWipe: eliminatedB ? rounds : null,
      totalDmgToB,
      rounds,
      remHpA,
      maxHpA,
      remBodyHpA: finA.bodyHp,
      bodyMaxHpA: finA.bodyMaxHp,
      remLeaderHpA: finA.ldrHp,
      leaderMaxHpA: finA.ldrMaxHp,
      attachedCharsA: finA.attachedChars,
      remModelsA: totalAlive(stateA),
      startModelsA,
      remBodyA: stateA.survivingModels,
      startBodyA,
      remLeaderA: stateA.leaderModels || 0,
      startLeaderA: startLdrA,
      unitWA: effDefA.W,
      remHpB,
      maxHpB,
      remBodyHpB: finB.bodyHp,
      bodyMaxHpB: finB.bodyMaxHp,
      remLeaderHpB: finB.ldrHp,
      leaderMaxHpB: finB.ldrMaxHp,
      attachedCharsB: finB.attachedChars,
      remModelsB: totalAlive(stateB),
      startModelsB,
      remBodyB: stateB.survivingModels,
      startBodyB,
      remLeaderB: stateB.leaderModels || 0,
      startLeaderB: startLdrB,
      unitWB: effDefB.W,
      regenWoundsA,
      regenWoundsB,
      oneShotFiredA: usedOneShot.A.size,
      oneShotFiredB: usedOneShot.B.size,
      roundSnapshots: captureSnap ? roundSnapshots : undefined,
      events
    };
  }

  function simulateMultiRoundAttrition(config) {
    const { attacker, defender, mode = 'duel', options = {}, maxRounds = 3, trials = 3500, seed = null } = config;
    const cappedRounds = Math.max(1, Math.min(5, Number(maxRounds) || 3));
    const baseOpts = (mode === 'shoot-wipe' || options.oneWayShoot)
      ? { ...options, oneWayShoot: true, shootOnly: true, meleeOnly: false }
      : ((mode === 'melee-duel' || mode === 'fighting' || options.meleeOnly)
        ? { ...options, meleeOnly: true, shootOnly: false, oneWayShoot: false }
        : ((mode === 'shoot-duel' || mode === 'shooting' || options.shootOnly)
          ? { ...options, shootOnly: true, meleeOnly: false, oneWayShoot: false }
          : { ...options, meleeOnly: false, shootOnly: false, oneWayShoot: false }));
    const duelOpts = { ...baseOpts, maxRounds: cappedRounds, captureRoundSnapshots: true };
    const rng = createRng(seed);

    const acc = Array.from({ length: cappedRounds }, (_, idx) => ({
      round: idx + 1,
      survA: 0, survB: 0,
      wipeA: 0, wipeB: 0,
      sumModelsA: 0, sumModelsB: 0,
      sumHpA: 0, sumHpB: 0
    }));

    let maxHpA = 1, maxHpB = 1, startModelsA = 1, startModelsB = 1;
    let sumRegenA = 0, sumRegenB = 0;
    let oneShotA = 0, oneShotB = 0;

    for (let t = 0; t < trials; t++) {
      const res = runSingleDuel(attacker, defender, duelOpts, rng, false);
      if (t === 0) {
        maxHpA = Math.max(1, res.maxHpA || 1);
        maxHpB = Math.max(1, res.maxHpB || 1);
        startModelsA = Math.max(1, res.startModelsA || 1);
        startModelsB = Math.max(1, res.startModelsB || 1);
      }
      sumRegenA += Number(res.regenWoundsA) || 0;
      sumRegenB += Number(res.regenWoundsB) || 0;
      if (res.oneShotFiredA > 0) oneShotA = Math.max(oneShotA, res.oneShotFiredA);
      if (res.oneShotFiredB > 0) oneShotB = Math.max(oneShotB, res.oneShotFiredB);

      const snaps = res.roundSnapshots || [];
      for (let r = 0; r < cappedRounds; r++) {
        const snap = snaps[r] || snaps[snaps.length - 1] || {
          hpA: res.remHpA, hpB: res.remHpB,
          modelsA: res.remModelsA, modelsB: res.remModelsB,
          aliveA: res.remModelsA > 0, aliveB: res.remModelsB > 0
        };
        const slot = acc[r];
        if (snap.aliveA) slot.survA++; else slot.wipeA++;
        if (snap.aliveB) slot.survB++; else slot.wipeB++;
        slot.sumModelsA += snap.modelsA;
        slot.sumModelsB += snap.modelsB;
        slot.sumHpA += snap.hpA;
        slot.sumHpB += snap.hpB;
      }
    }

    const roundsOut = acc.map((slot) => ({
      round: slot.round,
      surviveProbA: slot.survA / trials,
      surviveProbB: slot.survB / trials,
      wipeProbA: slot.wipeA / trials,
      wipeProbB: slot.wipeB / trials,
      meanModelsA: slot.sumModelsA / trials,
      meanModelsB: slot.sumModelsB / trials,
      meanHpA: slot.sumHpA / trials,
      meanHpB: slot.sumHpB / trials,
      hpPctA: (slot.sumHpA / trials) / maxHpA,
      hpPctB: (slot.sumHpB / trials) / maxHpB
    }));

    const atkOpts = options.attacker || {};
    const defOpts = options.defender || {};
    const regenInfoA = getBetweenRoundRegenInfo(attacker, atkOpts);
    const regenInfoB = getBetweenRoundRegenInfo(defender, defOpts);
    const lastR = roundsOut[roundsOut.length - 1];
    let verdict = 'Grinding standoff — both units still standing after 3 battle rounds!';
    if (lastR.wipeProbB >= 0.75 && lastR.surviveProbA >= 0.65) {
      verdict = `${attacker.name} cleanly wins the attrition grind (${Math.round(lastR.wipeProbB * 100)}% wipe by Rd ${cappedRounds}, ${lastR.meanModelsA.toFixed(1)}/${startModelsA} models left).`;
    } else if (lastR.wipeProbA >= 0.75 && lastR.surviveProbB >= 0.65) {
      verdict = `${defender.name} holds and breaks ${attacker.name} (${Math.round(lastR.surviveProbB * 100)}% holds through Rd ${cappedRounds}).`;
    } else if (lastR.surviveProbA >= 0.5 && lastR.surviveProbB >= 0.5) {
      verdict = `True tarpit / objective brawl! Both squads likely stay locked past Rd ${cappedRounds} (${Math.round(lastR.surviveProbA * 100)}% vs ${Math.round(lastR.surviveProbB * 100)}% survival).`;
    }

    return {
      trials,
      maxRounds: cappedRounds,
      mode: baseOpts.oneWayShoot ? 'shoot-wipe' : (baseOpts.meleeOnly ? 'melee-duel' : (baseOpts.shootOnly ? 'shoot-duel' : 'duel')),
      maxHpA,
      maxHpB,
      startModelsA,
      startModelsB,
      avgRegenA: sumRegenA / trials,
      avgRegenB: sumRegenB / trials,
      oneShotCountA: oneShotA || (attacker.weapons || []).filter((w) => w.active && isOneShotWeapon(w)).length,
      oneShotCountB: oneShotB || (defender.weapons || []).filter((w) => w.active && isOneShotWeapon(w)).length,
      regenInfoA,
      regenInfoB,
      rounds: roundsOut,
      verdict
    };
  }

  function simulateDuel(config) {
    const { attacker, defender, mode = 'duel', options = {}, trials = 12000, seed = null, trackDamage = false } = config;
    const isOneWayShoot = mode === 'shoot-wipe' || Boolean(options.oneWayShoot);
    const maxR = Number(options.maxRounds) || (isOneWayShoot ? 20 : 5);
    const duelOpts = isOneWayShoot
      ? { ...options, oneWayShoot: true, shootOnly: true, meleeOnly: false, maxRounds: maxR }
      : ((mode === 'melee-duel' || options.meleeOnly)
        ? { ...options, meleeOnly: true, shootOnly: false, oneWayShoot: false }
        : ((mode === 'shoot-duel' || options.shootOnly)
          ? { ...options, shootOnly: true, meleeOnly: false, oneWayShoot: false }
          : options));
    const rng = createRng(seed);
    let winA = 0, winB = 0, draw = 0, sumRounds = 0, sumRemA = 0, sumRemB = 0;
    let sumBodyA = 0, sumBodyB = 0, sumLdrA = 0, sumLdrB = 0;
    let bodyWipeA = 0, bodyWipeB = 0;
    let bodyMaxHpA = 0, bodyMaxHpB = 0, ldrMaxHpA = 0, ldrMaxHpB = 0;
    let maxHpA = 0, maxHpB = 0;
    let wipedBCount = 0, sumRoundsToWipe = 0, sumTotalDmgToB = 0, sumRegenB = 0;
    const wipeRoundCounts = new Array(maxR + 1).fill(0);
    const damageCounts = trackDamage ? new Map() : null;
    let charAccA = null, charAccB = null;

    for (let t = 0; t < trials; t++) {
      const res = runSingleDuel(attacker, defender, duelOpts, rng, false);
      if (t === 0) {
        maxHpA = res.maxHpA;
        maxHpB = res.maxHpB;
        bodyMaxHpA = res.bodyMaxHpA;
        bodyMaxHpB = res.bodyMaxHpB;
        ldrMaxHpA = res.leaderMaxHpA;
        ldrMaxHpB = res.leaderMaxHpB;
        charAccA = (res.attachedCharsA || []).map((c) => ({ ...c, sumRemHp: 0, aliveCount: 0 }));
        charAccB = (res.attachedCharsB || []).map((c) => ({ ...c, sumRemHp: 0, aliveCount: 0 }));
      }
      if (res.winner === 'A') winA++;
      else if (res.winner === 'B') winB++;
      else draw++;
      sumRounds += res.rounds;
      sumRemA += res.remHpA;
      sumRemB += res.remHpB;
      sumBodyA += res.remBodyHpA;
      sumBodyB += res.remBodyHpB;
      sumLdrA += res.remLeaderHpA;
      sumLdrB += res.remLeaderHpB;
      const damage = Number(res.totalDmgToB) || 0;
      sumTotalDmgToB += damage;
      if (damageCounts) damageCounts.set(damage, (damageCounts.get(damage) || 0) + 1);
      sumRegenB += Number(res.regenWoundsB) || 0;
      if (res.eliminatedB) {
        wipedBCount++;
        sumRoundsToWipe += res.rounds;
        if (res.rounds >= 1 && res.rounds <= maxR) wipeRoundCounts[res.rounds]++;
      }
      if (res.remBodyA <= 0) bodyWipeA++;
      if (res.remBodyB <= 0) bodyWipeB++;
      for (let i = 0; i < (charAccA || []).length; i++) {
        const c = res.attachedCharsA[i];
        if (!c) continue;
        charAccA[i].sumRemHp += c.hp;
        if (c.models > 0) charAccA[i].aliveCount++;
      }
      for (let i = 0; i < (charAccB || []).length; i++) {
        const c = res.attachedCharsB[i];
        if (!c) continue;
        charAccB[i].sumRemHp += c.hp;
        if (c.models > 0) charAccB[i].aliveCount++;
      }
    }

    let medianRoundsToWipe = null;
    let p90RoundsToWipe = null;
    let cumWipe = 0;
    const wipeByRound = [];
    for (let r = 1; r <= maxR; r++) {
      cumWipe += wipeRoundCounts[r];
      const cumProb = cumWipe / trials;
      if (medianRoundsToWipe === null && cumProb >= 0.5) medianRoundsToWipe = r;
      if (p90RoundsToWipe === null && cumProb >= 0.9) p90RoundsToWipe = r;
      if (r <= 5) {
        wipeByRound.push({ round: r, label: `Volley ${r}`, exactProb: wipeRoundCounts[r] / trials, cumProb });
      }
    }
    if (maxR > 5) {
      let lateCount = 0;
      for (let r = 6; r <= maxR; r++) lateCount += wipeRoundCounts[r];
      wipeByRound.push({ round: 6, label: `Volley 6–${maxR}`, exactProb: lateCount / trials, cumProb: wipedBCount / trials });
    }

    return {
      trials,
      maxRounds: maxR,
      firstSide: isOneWayShoot ? 'A' : (duelOpts.firstSide === 'B' ? 'B' : 'A'),
      meleeOnly: Boolean(duelOpts.meleeOnly),
      shootOnly: Boolean(duelOpts.shootOnly),
      oneWayShoot: isOneWayShoot,
      winAProb: winA / trials,
      winBProb: winB / trials,
      drawProb: draw / trials,
      wipeProb: wipedBCount / trials,
      avgRounds: sumRounds / trials,
      avgRoundsToWipe: wipedBCount > 0 ? sumRoundsToWipe / wipedBCount : null,
      medianRoundsToWipe,
      p90RoundsToWipe,
      wipeByRound,
      avgTotalDmgToB: sumTotalDmgToB / trials,
      ...(damageCounts ? { damageCounts: [...damageCounts] } : {}),
      avgRegenB: sumRegenB / trials,
      maxHpA,
      maxHpB,
      avgRemHpA: sumRemA / trials,
      avgRemHpB: sumRemB / trials,
      avgRemBodyHpA: sumBodyA / trials,
      avgRemBodyHpB: sumBodyB / trials,
      bodyMaxHpA,
      bodyMaxHpB,
      avgRemLeaderHpA: sumLdrA / trials,
      avgRemLeaderHpB: sumLdrB / trials,
      leaderMaxHpA: ldrMaxHpA,
      leaderMaxHpB: ldrMaxHpB,
      bodyguardWipeProbA: bodyWipeA / trials,
      bodyguardWipeProbB: bodyWipeB / trials,
      attachedCharsA: (charAccA || []).map((c) => ({
        name: c.name, role: c.role, isSupport: c.isSupport, maxHp: c.maxHp,
        avgRemHp: c.sumRemHp / trials, surviveProb: c.aliveCount / trials
      })),
      attachedCharsB: (charAccB || []).map((c) => ({
        name: c.name, role: c.role, isSupport: c.isSupport, maxHp: c.maxHp,
        avgRemHp: c.sumRemHp / trials, surviveProb: c.aliveCount / trials
      }))
    };
  }

  function rollLiveTimeline(config) {
    const { attacker, defender, mode = 'both', options = {} } = config;
    const rng = Math.random;

    if (mode === 'duel' || mode === 'melee-duel' || mode === 'shoot-duel' || mode === 'shoot-wipe') {
      const duelOpts = mode === 'shoot-wipe'
        ? { ...options, oneWayShoot: true, shootOnly: true, meleeOnly: false, maxRounds: options.maxRounds || 20 }
        : (mode === 'melee-duel'
          ? { ...options, meleeOnly: true, shootOnly: false, oneWayShoot: false }
          : (mode === 'shoot-duel' ? { ...options, shootOnly: true, meleeOnly: false, oneWayShoot: false } : options));
      return runSingleDuel(attacker, defender, duelOpts, rng, true);
    }

    // One-way volley timeline (Shooting, Fighting, or Shoot -> Fight) with identical event schema!
    const atkOpts = options.attacker || {};
    const defOpts = options.defender || {};
    const effDefA = computeEffectiveDefender(attacker, 'shooting', {
      models: atkOpts.models !== undefined ? atkOpts.models : attacker.models,
      inCover: Boolean(atkOpts.inCover),
      stealth: Boolean(atkOpts.stealth),
      battleShocked: Boolean(atkOpts.battleShocked),
      fnp: atkOpts.fnp || null,
      armorOfContempt: Boolean(atkOpts.armorOfContempt),
      activeAbilities: atkOpts.activeAbilities || {},
      abilityChoices: atkOpts.abilityChoices || {},
      enhancements: atkOpts.enhancements || [],
      enhancementChoices: atkOpts.enhancementChoices || {},
      detachmentRules: atkOpts.detachmentRules || [],
      detachmentRuleChoices: atkOpts.detachmentRuleChoices || {},
      stratagems: atkOpts.stratagems || [],
      stratagemChoices: atkOpts.stratagemChoices || {}
    });
    const effDefB = computeEffectiveDefender(defender, 'shooting', defOpts);

    const startBodyA = effDefA.models;
    const startLdrA = effDefA.leaderModels || 0;
    const startModelsA = startBodyA + startLdrA;
    const startBodyB = effDefB.models;
    const startLdrB = effDefB.leaderModels || 0;
    const startModelsB = startBodyB + startLdrB;
    const stateA = createUnitCombatState(effDefA, false);
    const stateB = createUnitCombatState(effDefB, true);
    const maxHpA = stateA.bodyMaxHp + stateA.leaderTotalMaxHp;
    const maxHpB = stateB.bodyMaxHp + stateB.leaderTotalMaxHp;
    const aliveB = () => stateB.survivingModels + (stateB.leaderModels || 0);
    const aliveA = () => stateA.survivingModels + (stateA.leaderModels || 0);
    const events = [];

    // Optional Grenades / Explosives (1 CP or 0 CP unit ability) before Shooting
    const tlGrenSrc = (mode === 'shooting' || mode === 'both') ? getStratFlagSource(atkOpts, 'useGrenades', 'useGrenades', attacker) : null;
    if (tlGrenSrc && aliveB() > 0 && aliveA() > 0) {
      const gDice = [];
      let mw = 0;
      for (let i = 0; i < 6; i++) {
        const f = rollD(6, rng);
        const hit = f >= 4;
        if (hit) mw++;
        gDice.push({ face: f, outcome: hit ? 'crit' : 'fail', badges: hit ? ['MW'] : [] });
      }
      const gr = mw > 0 ? applyMortalWoundsToState(mw, stateB, effDefB, rng, true) : { totalDamageApplied: 0, modelsSlainNow: 0 };
      events.push(makeSpecialDuelEvent(
        1, 'shooting', 'A', attacker, defender,
        tlGrenSrc.free ? `💣 ${tlGrenSrc.source}: Explosives (0 CP)` : '💣 Core Stratagem: Grenades (1 CP)',
        ['💣 GRENADES (4+)', `${gr.totalDamageApplied} MW`],
        [{ label: 'GRENADES 6D6 (4+)', kind: 'wound', dice: gDice, totalDamage: gr.totalDamageApplied }],
        gr.totalDamageApplied, gr.modelsSlainNow,
        stateA, stateB, maxHpA, maxHpB, startModelsA, startModelsB
      ));
    }

    const shootWeapons = (mode === 'shooting' || mode === 'both') ? getActiveWeaponsForPhase(attacker, 'shooting') : [];
    const fightWeapons = (mode === 'fighting' || mode === 'both') ? getActiveWeaponsForPhase(attacker, 'fighting') : [];

    let oneWayFiredAny = false;
    let oneWayBlockedReason = '';
    let oneWayBlockedByBlast = false;
    for (const w of shootWeapons) {
      if (aliveB() <= 0 || aliveA() <= 0) break;
      const eff = computeEffectiveWeapon(w, attacker, defender, 'shooting', startModelsB, options);
      if (eff.outOfRange) {
        if (!oneWayBlockedReason) oneWayBlockedReason = eff.outOfRangeReason || 'Out of range';
        if (eff.blockedByBlast) oneWayBlockedByBlast = true;
        continue;
      }
      oneWayFiredAny = true;
      const res = resolveWeaponInstance(eff, stateB, rng, true);
      const hazardSlain = res.hazardFails > 0
        ? applyHazardousSelfCasualties(attacker, stateA, effDefA, res.hazardFails, rng, eff.isPsychic)
        : 0;
      const pbSelfDmg = (res.pointBlankSelfMw > 0 && aliveA() > 0)
        ? applyMortalWoundsToState(res.pointBlankSelfMw, stateA, effDefA, rng, false).totalDamageApplied
        : 0;
      const ev = makeLiveWeaponEvent(1, 'shooting', 'A', attacker, defender, eff, res, stateA, stateB, maxHpA, maxHpB, startModelsA, startModelsB);
      if (eff.blastOverrideSource) ev.modifiers.unshift(`💥 ${eff.blastOverrideSource.toUpperCase()} ([BLAST] OK)`);
      if (eff.ignoreEngagedHitPenalty && eff.ignoreEngagedHitPenaltySource && eff.ignoreEngagedHitPenaltySource !== 'Close-Quarters') {
        ev.modifiers.unshift(`🎯 NO ENGAGED -1 HIT (${eff.ignoreEngagedHitPenaltySource.toUpperCase()})`);
      }
      if (hazardSlain > 0) ev.modifiers.push(`⚠ ${hazardSlain} HAZARD SLAIN`);
      if (pbSelfDmg > 0) ev.modifiers.push(`💥 ${pbSelfDmg} SELF MW`);
      events.push(ev);
    }
    if (!oneWayFiredAny && oneWayBlockedReason && shootWeapons.length > 0) {
      events.push(makeSpecialDuelEvent(
        1, 'shooting', 'A', attacker, defender,
        `🚫 Shooting Blocked — ${oneWayBlockedReason}`,
        [oneWayBlockedByBlast ? '🚫 [BLAST] BLOCKED' : (/lone operative/i.test(oneWayBlockedReason) ? '👁️ LONE OPERATIVE' : '🚫 BLOCKED')],
        [], 0, 0,
        stateA, stateB, maxHpA, maxHpB, startModelsA, startModelsB
      ));
    }

    // Optional Charge event in Shoot -> Fight (only if BOTH attacker & defender still have surviving models!)
    let chargeSucceeded = true;
    const chargeOpts = options.charge || { enabled: false, distance: 7, reroll: false };
    if (mode === 'both' && chargeOpts.enabled && aliveB() > 0 && aliveA() > 0) {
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
      const hpSnapA = getStateHpSummary(stateA);
      const hpSnapB = getStateHpSummary(stateB);
      const chargeSteps = rerolled
        ? [
            {
              label: `CHARGE ${target}+`,
              kind: 'hit',
              dice: [
                { face: d1, outcome: 'fail', badges: ['REROLL'] },
                { face: d2, outcome: 'fail', badges: ['REROLL'] }
              ]
            },
            {
              label: `CP RE-ROLL (${target}+)`,
              kind: 'hit',
              dice: [
                { face: rerolled.d1, rerolledFrom: d1, outcome: chargeSucceeded ? 'success' : 'fail', badges: [] },
                { face: rerolled.d2, rerolledFrom: d2, outcome: chargeSucceeded ? 'success' : 'fail', badges: [] }
              ]
            }
          ]
        : [{
            label: `CHARGE ${target}+`,
            kind: 'hit',
            dice: [
              { face: d1, outcome: chargeSucceeded ? 'success' : 'fail', badges: [] },
              { face: d2, outcome: chargeSucceeded ? 'success' : 'fail', badges: [] }
            ]
          }];
      events.push({
        round: 1, phase: 'charge', side: 'A',
        attackerName: attacker.name, defenderName: defender.name,
        weaponName: `Charge Roll (Need ${target}")`,
        modifiers: [
          ...(rerolled ? ['CP RE-ROLL'] : []),
          chargeSucceeded ? 'CHARGE SUCCEEDED' : 'CHARGE FAILED'
        ],
        steps: chargeSteps.map((step) => ({ ...step, sumTarget: Math.ceil(target) })),
        chargeSucceeded,
        damageDealt: 0, modelsSlain: 0, hazardFails: 0,
        snapshotA: { hp: hpSnapA.totalHp, maxHp: maxHpA, bodyHp: hpSnapA.bodyHp, bodyMaxHp: hpSnapA.bodyMaxHp, models: aliveA(), maxModels: startModelsA, bodyguardModels: stateA.survivingModels, maxBodyguardModels: startBodyA, leaderModels: stateA.leaderModels || 0, maxLeaderModels: startLdrA, leaderHp: hpSnapA.ldrHp, leaderMaxHp: hpSnapA.ldrMaxHp, attachedChars: hpSnapA.attachedChars, woundedHp: stateA.woundedModelHp, unitW: stateA.maxW },
        snapshotB: { hp: hpSnapB.totalHp, maxHp: maxHpB, bodyHp: hpSnapB.bodyHp, bodyMaxHp: hpSnapB.bodyMaxHp, models: aliveB(), maxModels: startModelsB, bodyguardModels: stateB.survivingModels, maxBodyguardModels: startBodyB, leaderModels: stateB.leaderModels || 0, maxLeaderModels: startLdrB, leaderHp: hpSnapB.ldrHp, leaderMaxHp: hpSnapB.ldrMaxHp, attachedChars: hpSnapB.attachedChars, woundedHp: stateB.woundedModelHp, unitW: stateB.maxW }
      });
    }

    // Optional Crushing Impact / Tank Shock (1 CP or 0 CP Brutalis Charge!) & Charge MW Abilities (strictly gated on charging!)
    const didChargeTl = (atkOpts.charged !== false) && chargeSucceeded;
    const tlTsSrc = (mode === 'fighting' || mode === 'both') ? getStratFlagSource(atkOpts, 'useTankShock', 'useTankShock', attacker) : null;
    if (tlTsSrc && aliveB() > 0 && aliveA() > 0 && didChargeTl) {
      const nDice = Math.max(1, Number(attacker.stats && attacker.stats.T) || 8);
      const tDice = [];
      let mw = 0;
      for (let i = 0; i < nDice; i++) {
        const f = rollD(6, rng);
        const hit = f >= 5;
        if (hit) mw++;
        tDice.push({ face: f, outcome: hit ? 'crit' : 'fail', badges: hit ? ['MW'] : [] });
      }
      mw = Math.min(6, mw);
      const tsr = mw > 0 ? applyMortalWoundsToState(mw, stateB, effDefB, rng, true) : { totalDamageApplied: 0, modelsSlainNow: 0 };
      events.push(makeSpecialDuelEvent(
        1, 'fighting', 'A', attacker, defender,
        tlTsSrc.free ? `🚜 ${tlTsSrc.source}: Crushing Impact (0 CP · ${nDice}D6)` : `🚜 Core Stratagem: Crushing Impact (1 CP · ${nDice}D6)`,
        ['🚜 CRUSHING IMPACT (5+)', `${tsr.totalDamageApplied} MW`],
        [{ label: `CRUSHING IMPACT ${nDice}D6 (5+ · MAX 6)`, kind: 'wound', dice: tDice, totalDamage: tsr.totalDamageApplied }],
        tsr.totalDamageApplied, tsr.modelsSlainNow,
        stateA, stateB, maxHpA, maxHpB, startModelsA, startModelsB
      ));
    }
    if ((mode === 'fighting' || mode === 'both') && aliveB() > 0 && aliveA() > 0 && didChargeTl) {
      for (const item of getActiveChargeMortalAbilities(attacker, atkOpts)) {
        if (aliveB() <= 0 || aliveA() <= 0) break;
        const r = rollSingleChargeMortalSpec(item.spec, attacker, stateA, rng);
        const cmr = r.mw > 0 ? applyMortalWoundsToState(r.mw, stateB, effDefB, rng, true) : { totalDamageApplied: 0, modelsSlainNow: 0 };
        events.push(makeSpecialDuelEvent(
          1, 'fighting', 'A', attacker, defender,
          `⚡ ${item.ab.name}`,
          ['⚡ CHARGE MW', `${cmr.totalDamageApplied} MW`],
          [{ label: `${item.ab.name.toUpperCase()} (${r.dice.length}D6)`, kind: 'wound', dice: r.dice, totalDamage: cmr.totalDamageApplied }],
          cmr.totalDamageApplied, cmr.modelsSlainNow,
          stateA, stateB, maxHpA, maxHpB, startModelsA, startModelsB
        ));
      }
    }

    if (fightWeapons.length > 0 && aliveB() > 0 && aliveA() > 0 && chargeSucceeded) {
      const survivingAtFight = aliveB();
      const allocatedFight = allocateWeaponsForSurvivors(fightWeapons, attacker.models, startBodyA, stateA.survivingModels, stateA.leaderModels || 0);
      for (const { weapon: w, count: scaledCount } of allocatedFight) {
        if (aliveB() <= 0 || aliveA() <= 0) break;
        const scaledW = scaledCount === w.count ? w : { ...w, count: scaledCount };
        const fightOpts = {
          ...options,
          attacker: { ...atkOpts, leaderAlive: (stateA.leaderModels || 0) > 0 },
          defender: { ...defOpts, bodyguardDead: stateB.survivingModels <= 0, leaderAlive: (stateB.leaderModels || 0) > 0 }
        };
        const eff = computeEffectiveWeapon(scaledW, attacker, defender, 'fighting', survivingAtFight, fightOpts);
        const res = resolveWeaponInstance(eff, stateB, rng, true);
        const hazardSlain = res.hazardFails > 0
          ? applyHazardousSelfCasualties(attacker, stateA, effDefA, res.hazardFails, rng, eff.isPsychic)
          : 0;
        const ev = makeLiveWeaponEvent(1, 'fighting', 'A', attacker, defender, eff, res, stateA, stateB, maxHpA, maxHpB, startModelsA, startModelsB);
        if (hazardSlain > 0) ev.modifiers.push(`⚠ ${hazardSlain} HAZARD SLAIN`);
        events.push(ev);
      }
    }

    const finSnapA = getStateHpSummary(stateA);
    const finSnapB = getStateHpSummary(stateB);
    const remHpA = finSnapA.totalHp;
    const remHpB = finSnapB.totalHp;
    return {
      winner: remHpB === 0 ? 'A' : 'ongoing',
      firstSide: 'A',
      rounds: 1,
      remHpA, maxHpA, remBodyHpA: finSnapA.bodyHp, bodyMaxHpA: finSnapA.bodyMaxHp, remLeaderHpA: finSnapA.ldrHp, leaderMaxHpA: finSnapA.ldrMaxHp, attachedCharsA: finSnapA.attachedChars,
      remModelsA: aliveA(), startModelsA, remBodyA: stateA.survivingModels, startBodyA, remLeaderA: stateA.leaderModels || 0, startLeaderA: startLdrA, unitWA: effDefA.W,
      remHpB, maxHpB, remBodyHpB: finSnapB.bodyHp, bodyMaxHpB: finSnapB.bodyMaxHp, remLeaderHpB: finSnapB.ldrHp, leaderMaxHpB: finSnapB.ldrMaxHp, attachedCharsB: finSnapB.attachedChars,
      remModelsB: aliveB(), startModelsB, remBodyB: stateB.survivingModels, startBodyB, remLeaderB: stateB.leaderModels || 0, startLeaderB: startLdrB, unitWB: effDefB.W,
      events
    };
  }

  // =========================================================================
  // OFFICIAL 11TH EDITION ENHANCEMENT ELIGIBILITY CHECKER
  // =========================================================================
  const ENH_SM_CHAPTERS = new Set(['Blood Angels', 'Dark Angels', 'Space Wolves', 'Black Templars', 'Deathwatch']);
  const ENH_ALLIED_DETACHMENT_FACTIONS = {
    'chaos daemons|shadow legion': ['Chaos Space Marines'],
    "drukhari|reaper's wager": ['Aeldari'],
    'genestealer cults|final day': ['Tyranids'],
    'imperial knights|questor forgepact': ['Adeptus Mechanicus']
  };

  function resolveEnhDetachmentMeta(enh, codex) {
    let fac = String((enh && enh.faction) || '');
    let detName = String((enh && enh.detachment) || '');
    if ((!fac || !detName) && enh && enh.id && codex && codex.DETACHMENTS) {
      const detEntries = Array.isArray(codex.DETACHMENTS)
        ? codex.DETACHMENTS
        : Object.values(codex.DETACHMENTS).flatMap((v) => (Array.isArray(v) ? v : Object.values(v || {})));
      for (const d of detEntries) {
        if (!d || !Array.isArray(d.enhancements)) continue;
        if (d.enhancements.some((x) => x && x.id === enh.id)) {
          if (!fac && d.faction) fac = String(d.faction);
          if (!detName && d.name) detName = String(d.name);
          break;
        }
      }
    }
    return { fac, detName };
  }

  function enhAllowsUnitFaction(enh, uFac, codex) {
    const { fac: enhFac, detName } = resolveEnhDetachmentMeta(enh, codex);
    if (!enhFac || enhFac === 'Universal' || (enh && enh.isCustom) || !uFac) return true;
    if (enhFac === uFac) return true;
    if (ENH_SM_CHAPTERS.has(uFac) && enhFac === 'Space Marines') return true;
    if (ENH_SM_CHAPTERS.has(enhFac) && uFac === 'Space Marines') return true;
    if (detName) {
      const alliedList = ENH_ALLIED_DETACHMENT_FACTIONS[`${enhFac.toLowerCase()}|${detName.toLowerCase()}`];
      if (Array.isArray(alliedList) && alliedList.includes(uFac)) return true;
    }
    return false;
  }

  function normEnhUnitName(name) {
    return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  }

  function lookupEnhancementRecord(enh, codex) {
    if (!enh || !codex || !codex.ENHANCEMENT_ELIGIBILITY) return null;
    const map = codex.ENHANCEMENT_ELIGIBILITY;
    if (enh.id && map[enh.id]) return map[enh.id];
    // Fallback: match curated enhancement by faction + normalized name against codex detachments
    if (enh.name && Array.isArray(codex.DETACHMENTS)) {
      const targetName = normEnhUnitName(enh.name);
      const targetFac = String(enh.faction || '').toLowerCase();
      for (const det of codex.DETACHMENTS) {
        if (targetFac && targetFac !== 'universal' && det.faction.toLowerCase() !== targetFac) {
          if (!(targetFac === 'space marines' && ENH_SM_CHAPTERS.has(det.faction))) continue;
        }
        for (const de of (det.enhancements || [])) {
          if (normEnhUnitName(de.name) === targetName && map[de.id]) {
            return map[de.id];
          }
        }
      }
    }
    return null;
  }

  function checkSingleBearerEnhancement(singleUnit, enh, codex) {
    if (!singleUnit || !enh) {
      return { eligible: false, reason: 'Invalid unit or enhancement.', restriction: '', isUpgrade: false };
    }
    const kws = normalizeKeywords(singleUnit.baseKeywords || singleUnit.keywords);
    const isEpic = kws.includes('EPIC HERO');
    const isChar = kws.includes('CHARACTER');
    const rawName = singleUnit.baseName || singleUnit.name || '';
    const normName = normEnhUnitName(rawName);
    const aliasName = FLAGSHIP_NAME_ALIASES[normName] || null;

    const rec = lookupEnhancementRecord(enh, codex);
    const isUpgrade = Boolean((rec && rec.up) || enh.isUpgrade);
    const restriction = (rec && rec.r) || enh.restriction || '';

    // Path A: Authoritative Wahapedia 11th Edition Datasheets_enhancements.csv table
    if (rec) {
      if (rec.blocked) {
        return { eligible: false, reason: 'This Detachment forbids Enhancements.', restriction: restriction || 'Cannot be given Enhancements', isUpgrade };
      }
      // Enforce faction match (including official 11th Ed allied detachments: Shadow Legion, Reaper's Wager, Final Day, Questor Forgepact)
      // so cross-faction homonyms (e.g. World Eaters vs CSM Defiler) never leak across armies!
      const enhFac = String(enh.faction || '');
      const uFac = String(singleUnit.faction || '');
      if (!enhAllowsUnitFaction(enh, uFac, codex)) {
        return {
          eligible: false,
          reason: `Requires a ${enhFac || 'matching faction'} unit${restriction ? ` (${restriction})` : ''}.`,
          restriction: restriction || `${enhFac || 'Faction'} only`,
          isUpgrade
        };
      }
      const allowedList = Array.isArray(rec.u) ? rec.u : [];
      if (allowedList.length > 0) {
        const matched = allowedList.some((nm) => {
          const n = normEnhUnitName(nm);
          return n === normName || (aliasName && n === aliasName);
        });
        if (matched) {
          return {
            eligible: true,
            reason: isUpgrade ? (restriction || 'Eligible 11th Ed Unit Upgrade') : (restriction || 'Eligible Character'),
            restriction,
            isUpgrade
          };
        }
        let why = restriction ? `Requires: ${restriction}` : 'Unit is not eligible for this Enhancement.';
        if (isEpic) why = `Epic Heroes cannot take this Enhancement${restriction ? ` (${restriction})` : ''}.`;
        else if (!isChar && !isUpgrade) why = `Requires a non-Epic Hero CHARACTER${restriction ? ` (${restriction})` : ''}.`;
        return { eligible: false, reason: why, restriction, isUpgrade };
      }
    }

    // Path B: Curated / Universal / Custom Enhancements (Official 11th Ed Core Rules)
    if (isEpic) {
      return { eligible: false, reason: 'Epic Heroes cannot be given Enhancements (11th Ed Core Rules).', restriction: restriction || 'Non-Epic Hero CHARACTER only', isUpgrade };
    }
    if (!isChar) {
      return { eligible: false, reason: 'Only non-Epic Hero CHARACTER units can take Enhancements.', restriction: restriction || 'Non-Epic Hero CHARACTER only', isUpgrade };
    }
    const enhFac = String(enh.faction || '');
    const uFac = String(singleUnit.faction || '');
    if (!enhAllowsUnitFaction(enh, uFac, codex)) {
      return { eligible: false, reason: `Requires a ${enhFac || 'matching faction'} Character.`, restriction: restriction || `${enhFac || 'Faction'} CHARACTER only`, isUpgrade };
    }
    return { eligible: true, reason: restriction || 'Eligible Character', restriction, isUpgrade };
  }

  /**
   * Checks whether `unit` (standalone OR an Attached Unit with Leader/Support) can legally equip `enh`
   * per official Warhammer 40,000 11th Edition rules & Wahapedia Datasheets_enhancements.csv.
   */
  function canUnitTakeEnhancement(unit, enh, codex) {
    if (!unit || !enh) {
      return { eligible: false, bearerName: null, reason: 'Missing unit or enhancement.', restriction: '', isUpgrade: false };
    }
    const attached = (Array.isArray(unit.attachedLeaders) && unit.attachedLeaders.length)
      ? unit.attachedLeaders
      : (unit.attachedLeader ? [unit.attachedLeader] : []);

    // Bodyguard view (using native pre-merge keywords so an attached Leader doesn't spoof the Bodyguard!)
    const baseView = {
      ...unit,
      name: unit.baseName || unit.name,
      keywords: unit.baseKeywords || unit.keywords
    };
    const baseRes = checkSingleBearerEnhancement(baseView, enh, codex);

    // If this is a Unit Upgrade for the Bodyguard itself (e.g. Assault Brethren / Dreadnought / Armiger), Bodyguard bears it!
    if (baseRes.eligible && baseRes.isUpgrade) {
      return { ...baseRes, bearerName: baseView.name };
    }

    // Check attached Characters (Leader & Support) — non-Epic-Hero attached Characters can bear Detachment Enhancements!
    for (const ch of attached) {
      const chRes = checkSingleBearerEnhancement(ch, enh, codex);
      if (chRes.eligible) {
        return { ...chRes, bearerName: ch.name };
      }
    }

    if (baseRes.eligible) {
      return { ...baseRes, bearerName: baseView.name };
    }

    // Build the clearest explanation for why neither Bodyguard nor any attached Character qualifies
    const baseKws = normalizeKeywords(baseView.keywords);
    const baseIsEpic = baseKws.includes('EPIC HERO');
    const baseIsChar = baseKws.includes('CHARACTER');
    let reason = baseRes.reason;
    if (!baseIsChar && !attached.length && !baseRes.isUpgrade) {
      reason = `Only non-Epic Hero CHARACTER units can take Enhancements${baseRes.restriction ? ` (${baseRes.restriction})` : ''} — attach a Character Leader/Support first.`;
    } else if (baseIsEpic && !attached.length) {
      reason = 'Epic Heroes cannot be given Enhancements (11th Ed Core Rules).';
    } else if (attached.length) {
      const charReasons = attached.map((c) => `${c.name}: ${checkSingleBearerEnhancement(c, enh, codex).reason}`);
      reason = baseRes.restriction ? `Requires: ${baseRes.restriction}` : charReasons[0];
    }
    return { eligible: false, bearerName: null, reason, restriction: baseRes.restriction, isUpgrade: baseRes.isUpgrade };
  }

  /**
   * Summarizes whether `unit` can legally take ANY enhancement from `availableEnhancements`
   * (plus its eligible bearers & human-readable status message for Battle Forge / Arena UI).
   */
  function getUnitEnhancementEligibility(unit, codex, availableEnhancements) {
    const empty = { canTakeAny: false, eligibleCount: 0, upgradeCount: 0, charBearerNames: [], isEpicHero: false, isCharacter: false, reason: 'No unit selected.' };
    if (!unit) return empty;

    const attached = (Array.isArray(unit.attachedLeaders) && unit.attachedLeaders.length)
      ? unit.attachedLeaders
      : (unit.attachedLeader ? [unit.attachedLeader] : []);
    const baseKws = normalizeKeywords(unit.baseKeywords || unit.keywords);
    const isEpicHero = baseKws.includes('EPIC HERO');
    const isCharacter = baseKws.includes('CHARACTER');

    const charBearerNames = [];
    if (isCharacter && !isEpicHero) charBearerNames.push(unit.baseName || unit.name);
    for (const ch of attached) {
      const ck = normalizeKeywords(ch.keywords);
      if (ck.includes('CHARACTER') && !ck.includes('EPIC HERO')) {
        charBearerNames.push(ch.name);
      }
    }

    const list = Array.isArray(availableEnhancements) ? availableEnhancements : [];
    let eligibleCount = 0;
    let upgradeCount = 0;
    for (const en of list) {
      const res = canUnitTakeEnhancement(unit, en, codex);
      if (res.eligible) {
        eligibleCount++;
        if (res.isUpgrade) upgradeCount++;
      }
    }

    const canTakeAny = eligibleCount > 0 || (list.length === 0 && charBearerNames.length > 0);
    let reason = '';
    if (charBearerNames.length > 0) {
      reason = `Eligible bearer: ${charBearerNames.join(' / ')}`;
    } else if (upgradeCount > 0) {
      reason = `11th Ed Unit Upgrade eligible (${upgradeCount} official upgrade${upgradeCount === 1 ? '' : 's'})`;
    } else if (eligibleCount > 0) {
      reason = `Eligible for ${eligibleCount} special Detachment Enhancement${eligibleCount === 1 ? '' : 's'}`;
    } else if (isEpicHero) {
      reason = 'Epic Heroes cannot take Enhancements (11th Ed Core Rules).';
    } else if (attached.length > 0) {
      reason = 'Attached Epic Hero cannot take Enhancements — attach a non-Epic Hero Character instead.';
    } else {
      reason = 'Non-Character unit — attach a non-Epic Hero Leader or Support Character to equip Enhancements.';
    }

    return {
      canTakeAny,
      eligibleCount,
      upgradeCount,
      charBearerNames,
      isEpicHero,
      isCharacter,
      reason
    };
  }

  /**
   * Returns a human-readable "Who Can Take This" summary for any Enhancement (official 40K App style).
   */
  function getEnhancementWhoCanTake(enh, codex, factionCatalog, rosterEntries) {
    if (!enh) {
      return { restriction: '', isUpgrade: false, eligibleUnits: [], rosterEligible: [], summary: '' };
    }
    const rec = lookupEnhancementRecord(enh, codex);
    const isUpgrade = Boolean((rec && rec.up) || enh.isUpgrade);
    const restriction = (rec && rec.r) || enh.restriction || (isUpgrade ? 'Eligible 11th Ed Unit Upgrade' : 'Non-Epic Hero CHARACTER only');
    let eligibleUnits = Array.isArray(rec && rec.u) ? rec.u.slice() : [];

    // Fallback: compute eligible units from factionCatalog if not in Wahapedia table (e.g., curated/custom enhancements)
    if (!eligibleUnits.length && Array.isArray(factionCatalog) && factionCatalog.length) {
      eligibleUnits = factionCatalog
        .filter((u) => checkSingleBearerEnhancement(u, enh, codex).eligible)
        .map((u) => u.name);
    }

    const rosterEligible = [];
    if (Array.isArray(rosterEntries) && rosterEntries.length && Array.isArray(factionCatalog)) {
      const byId = new Map(factionCatalog.map((u) => [u.id, u]));
      const seen = new Set();
      for (const e of rosterEntries) {
        const u = byId.get(e.unitId);
        if (u && !seen.has(u.name) && checkSingleBearerEnhancement(u, enh, codex).eligible) {
          seen.add(u.name);
          rosterEligible.push(u.name);
        }
      }
    }

    const preview = eligibleUnits.slice(0, 5).join(', ');
    const more = eligibleUnits.length > 5 ? ` (+${eligibleUnits.length - 5} more)` : '';
    const summary = eligibleUnits.length
      ? `${restriction} — e.g. ${preview}${more}`
      : restriction;

    return { restriction, isUpgrade, eligibleUnits, rosterEligible, summary };
  }

  /**
   * Validates ALL Enhancements equipped on a single unit or Attached Unit per Official 11th Ed Core Rules:
   *  - Every enhancement must be legal for the bearer (keyword/model restriction, no Epic Heroes unless explicitly named)
   *  - Max 1 Character Enhancement per eligible non-Epic Character bearer (a single Character can NEVER take 2!)
   *  - No duplicate Enhancements
   */
  function validateUnitEnhancements(unit, equippedEnhs, codex) {
    const list = Array.isArray(equippedEnhs) ? equippedEnhs.filter(Boolean) : [];
    const attached = (Array.isArray(unit && unit.attachedLeaders) && unit.attachedLeaders.length)
      ? unit.attachedLeaders
      : (unit && unit.attachedLeader ? [unit.attachedLeader] : []);

    const charBearers = [];
    if (unit) {
      const bk = normalizeKeywords(unit.baseKeywords || unit.keywords);
      if (bk.includes('CHARACTER') && !bk.includes('EPIC HERO')) {
        charBearers.push(unit.baseName || unit.name);
      }
    }
    for (const ch of attached) {
      const ck = normalizeKeywords(ch.keywords);
      if (ck.includes('CHARACTER') && !ck.includes('EPIC HERO')) {
        charBearers.push(ch.name);
      }
    }

    const issues = [];
    const seenIds = new Set();
    const bearerSlotsUsed = new Map();
    const assignments = [];
    let charEnhCount = 0;

    // Assign most-constrained Character Enhancements FIRST (bipartite greedy) so e.g. Captain-only + Any-Character
    // cleanly bind to Captain and Apothecary regardless of the order the user added them!
    const validCharItems = [];
    for (const en of list) {
      if (seenIds.has(en.id)) {
        issues.push(`Duplicate Enhancement "${en.name}" — each Enhancement can only be taken once.`);
        continue;
      }
      seenIds.add(en.id);

      const chk = canUnitTakeEnhancement(unit, en, codex);
      if (!chk.eligible) {
        issues.push(`"${en.name}" is illegal on ${unit ? unit.name : 'this unit'}: ${chk.reason}`);
        continue;
      }

      if (chk.isUpgrade) {
        assignments.push({ enh: en, bearerName: chk.bearerName || (unit && unit.name), isUpgrade: true });
        continue;
      }

      const candidateBearers = [];
      if (unit && checkSingleBearerEnhancement({ ...unit, name: unit.baseName || unit.name, keywords: unit.baseKeywords || unit.keywords }, en, codex).eligible) {
        candidateBearers.push(unit.baseName || unit.name);
      }
      for (const ch of attached) {
        if (checkSingleBearerEnhancement(ch, en, codex).eligible) {
          candidateBearers.push(ch.name);
        }
      }
      validCharItems.push({ en, candidateBearers });
    }

    validCharItems.sort((a, b) => a.candidateBearers.length - b.candidateBearers.length);
    for (const item of validCharItems) {
      const { en, candidateBearers } = item;
      charEnhCount++;
      const freeBearer = candidateBearers.find((bn) => !bearerSlotsUsed.has(bn));
      if (freeBearer) {
        bearerSlotsUsed.set(freeBearer, en.name);
        assignments.push({ enh: en, bearerName: freeBearer, isUpgrade: false });
      } else if (candidateBearers.length > 0) {
        const holder = candidateBearers[0];
        issues.push(`Official 40K Rule: ${holder} can only hold 1 Enhancement (already carries "${bearerSlotsUsed.get(holder)}"). Remove one before adding "${en.name}".`);
      } else if (charEnhCount > Math.max(1, charBearers.length)) {
        issues.push(`Too many Enhancements (${charEnhCount} / ${Math.max(1, charBearers.length)} max — 1 per eligible Character).`);
      }
    }

    return {
      valid: issues.length === 0,
      issues,
      maxCharBearers: charBearers.length,
      charBearerNames: charBearers,
      charEnhCount,
      assignments
    };
  }

  // =========================================================================
  // OFFICIAL 11TH EDITION WARGEAR OPTIONS & LOADOUT LEGALITY ENGINE
  // =========================================================================
  const WG_WEAPON_CLASSES = [
    'pistol', 'rifle', 'carbine', 'bolter', 'boltgun', 'cannon', 'flamer', 'melta',
    'gun', 'launcher', 'blaster', 'spear', 'blade', 'sword', 'chainsword', 'fist',
    'hammer', 'claw', 'klaw', 'choppa', 'axe', 'glaive', 'halberd', 'staff',
    'shield', 'missile', 'stubber', 'mortar', 'lascannon', 'autocannon', 'shoota', 'slugga'
  ];

  function stripWeaponProfileSuffix(name) {
    let s = String(name || '').trim();
    // Remove parenthetical bearer/multiplier hints like "(Sergeant)", "(Boss Nob)", "(×2)"
    s = s.replace(/\s*\([^)]*\)\s*$/g, '').trim();
    // Split profile separator " — " or " - " (preserve hyphenated weapon names like "Master-crafted" or "Heavy-flamer")
    const parts = s.split(/\s+[—–-]\s+/);
    return (parts[0] || s).trim();
  }

  function normWargearName(name) {
    let s = stripWeaponProfileSuffix(name).toLowerCase();
    s = s.replace(/&/g, ' and ').replace(/[’'`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    // Normalize common tabletop plural endings without corrupting words like "fists" in "knives and fists"
    if (s === 'knives and fists' || s === 'fists and knives') return 'knives and fists';
    const tokens = s.split(' ').map((tok) => {
      if (tok.length <= 3) return tok;
      if (tok === 'knives') return 'knife';
      if (tok === 'staves') return 'staff';
      if (tok === 'axes') return 'axe';
      if (tok.endsWith('ches') || tok.endsWith('shes')) return tok.slice(0, -2);
      if (tok.endsWith('s') && !tok.endsWith('ss') && !tok.endsWith('us') && !tok.endsWith('is')) {
        return tok.slice(0, -1);
      }
      return tok;
    });
    return tokens.join(' ');
  }

  function weaponClassOf(normStr) {
    const words = normStr.split(' ');
    for (let i = words.length - 1; i >= 0; i--) {
      if (WG_WEAPON_CLASSES.includes(words[i])) return words[i];
    }
    return null;
  }

  function wargearNamesMatch(a, b) {
    const na = normWargearName(a);
    const nb = normWargearName(b);
    if (!na || !nb) return false;
    if (na === nb) return true;
    // Compact match for compound spellings like "battlecannon" vs "battle cannon", "exoarmour" vs "exo armour", "coaxial" vs "co axial"
    const caCompact = na.replace(/\s+/g, '');
    const cbCompact = nb.replace(/\s+/g, '');
    if (caCompact === cbCompact) return true;

    // Strip leading faction/unit adjectives like "astartes ", "leman russ ", "kabalite ", "piranha "
    const stripAdj = (s) => s.replace(/^(?:astartes|leman russ|tau|ork|aeldari|drukhari|kabalite|piranha|imperial|chaos|heretic|deathwatch|tyranid|necron|custodes|votann|exarch)\s+/, '');
    const sa = stripAdj(na);
    const sb = stripAdj(nb);
    if (sa === sb || sa.replace(/\s+/g, '') === sb.replace(/\s+/g, '')) return true;

    // Distinct heavy/twin variants must NOT collapse into light/single variants (e.g. "onslaught gatling cannon" !== "heavy onslaught gatling cannon"!)
    const hasHeavyA = /\bheavy\b/.test(sa);
    const hasHeavyB = /\bheavy\b/.test(sb);
    if (hasHeavyA !== hasHeavyB) return false;
    const hasTwinA = /\btwin\b/.test(sa);
    const hasTwinB = /\btwin\b/.test(sb);
    if (hasTwinA !== hasTwinB) return false;

    // Prevent cross-class collisions like "boltgun" vs "bolt pistol", "plasma gun" vs "plasma pistol" vs "plasma cannon"
    const ca = weaponClassOf(sa);
    const cb = weaponClassOf(sb);
    if (ca && cb && ca !== cb) return false;

    // Match if one cleanly contains the other as whole word boundary (e.g. "grenade launcher" in "astartes grenade launcher")
    const shorter = sa.length <= sb.length ? sa : sb;
    const longer = sa.length <= sb.length ? sb : sa;
    if (shorter.length >= 5) {
      const re = new RegExp(`(?:^| )${shorter.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?: |$)`);
      if (re.test(longer)) return true;
    }
    return false;
  }

  function getUnitWargearRules(codex, unit) {
    if (!codex || !codex.WARGEAR_RULES || !unit) return null;
    const map = codex.WARGEAR_RULES;
    const fac = String(unit.faction || '').toLowerCase();
    const rawName = unit.baseName || unit.name || '';
    const normU = normEnhUnitName(rawName);
    const aliasU = FLAGSHIP_NAME_ALIASES[normU] || null;

    const tryKeys = [`${fac}|${normU}`];
    if (aliasU) tryKeys.push(`${fac}|${aliasU}`);
    if (ENH_SM_CHAPTERS.has(unit.faction)) {
      tryKeys.push(`space marines|${normU}`);
      if (aliasU) tryKeys.push(`space marines|${aliasU}`);
    }
    for (const k of tryKeys) {
      if (map[k]) return map[k];
    }
    return null;
  }

  function getUnitRoleBreakdown(rule, modelCount) {
    const m = Math.max(1, Number(modelCount) || 1);
    const comp = (rule && rule.c) || [];

    // Handle "OR"-separated composition branches (e.g. "1 Shock Trooper Sergeant and 9 Shock Troopers" OR "2 Shock Trooper Sergeants and 18 Shock Troopers")
    const branches = [[]];
    for (const line of comp) {
      if (/^or:?$/i.test(String(line || '').trim())) {
        branches.push([]);
      } else {
        branches[branches.length - 1].push(String(line || ''));
      }
    }
    const parseBranch = (lines) => {
      const roles = [];
      for (const rawLine of lines) {
        // Split inline "1 Jakhal Pack Leader, 1 Dishonoured and 8 Jakhals"
        const parts = rawLine.split(/\s*,\s*(?=\d+)|\s+and\s+(?=\d+)/i);
        for (const p of parts) {
          const mt = p.trim().match(/^(\d+)(?:\s*[-–—]\s*(\d+))?\s+(.+)$/);
          if (!mt) continue;
          const minC = parseInt(mt[1], 10);
          const maxC = mt[2] ? parseInt(mt[2], 10) : minC;
          const roleName = mt[3].replace(/\s*[—–-]\s*EPIC HERO$/i, '').replace(/\s+models?$/i, '').trim();
          roles.push({ role: roleName, roleLow: roleName.toLowerCase(), min: minC, max: maxC });
        }
      }
      return roles;
    };
    const parsedBranches = branches.map(parseBranch).filter((b) => b.length > 0);
    let roles = parsedBranches[0] || [];
    if (parsedBranches.length > 1) {
      let bestDist = Infinity;
      for (const b of parsedBranches) {
        const bMin = b.reduce((s, r) => s + r.min, 0);
        const bMax = b.reduce((s, r) => s + r.max, 0);
        const dist = (m >= bMin && m <= bMax) ? 0 : Math.min(Math.abs(m - bMin), Math.abs(m - bMax));
        if (dist < bestDist) { bestDist = dist; roles = b; }
      }
    }

    const counts = new Map();
    if (!roles.length) {
      counts.set('model', m);
      return { roles, counts };
    }
    if (roles.length === 1) {
      counts.set(roles[0].roleLow, m);
      return { roles, counts };
    }
    let remaining = m;
    const variableRoles = [];
    for (const r of roles) {
      if (r.min === r.max) {
        const take = Math.min(remaining, r.min);
        counts.set(r.roleLow, take);
        remaining -= take;
      } else {
        variableRoles.push(r);
      }
    }
    if (variableRoles.length === 1) {
      counts.set(variableRoles[0].roleLow, Math.max(0, remaining));
    } else if (variableRoles.length > 1) {
      const minSum = variableRoles.reduce((s, r) => s + r.min, 0) || 1;
      const scale = m / minSum;
      let used = 0;
      for (let i = 0; i < variableRoles.length; i++) {
        const r = variableRoles[i];
        const est = i === variableRoles.length - 1
          ? Math.max(0, remaining - used)
          : Math.max(r.min, Math.min(r.max, Math.round(r.min * scale)));
        counts.set(r.roleLow, est);
        used += est;
      }
    }
    return { roles, counts };
  }

  function resolveRoleCount(roleText, modelCount, rule) {
    const m = Math.max(1, Number(modelCount) || 1);
    const subs = String(roleText || '').trim().split(/\s+and\s+(?=(?:every|each|the|all|\d+)\s)/i);
    if (subs.length > 1) {
      return Math.min(m, subs.reduce((acc, sub) => acc + resolveRoleCount(sub, m, rule), 0));
    }
    const { roles, counts } = getUnitRoleBreakdown(rule, m);
    let rl = String(roleText || '').toLowerCase().replace(/^(?:every|each|the|all)\s+/, '').replace(/\s+models?$/, '').trim();
    const mLead = rl.match(/^(\d+)\s+(.+)$/);
    if (mLead) return Math.min(m, parseInt(mLead[1], 10));
    if (!rl || rl === 'model' || rl === 'models' || rl === 'this model' || rl === 'unit') {
      return m;
    }
    // If the datasheet only has ONE single "Every <X> is equipped with:" block, it applies to the entire unit!
    if (rule && Array.isArray(rule.d) && rule.d.length === 1 && /^every\s+/i.test(String(rule.d[0].w || ''))) {
      return m;
    }
    const stripS = (s) => s.replace(/s\b/g, '');
    if (counts.has(rl)) return counts.get(rl);
    const leadRe = /\b(?:sergeant|champion|nob|sybarite|exarch|shas'?vre|justicar|paragon|princeps|alpha|boss|leader|superior|aspiring|pack leader|sword brother|commander|underseer|miraculist|salvationist)\b/i;
    const rlIsLead = leadRe.test(rl);
    const rlS = stripS(rl);
    for (const [k, v] of counts.entries()) {
      const kS = stripS(k);
      if (leadRe.test(k) === rlIsLead && (kS === rlS || kS.includes(rlS) || rlS.includes(kS))) return v;
    }
    for (const [k, v] of counts.entries()) {
      const kS = stripS(k);
      if (kS === rlS || kS.includes(rlS) || rlS.includes(kS)) return v;
    }
    if (rlIsLead) return 1;
    return roles.length > 1 ? Math.max(1, m - 1) : m;
  }

  function getOptionMaxTimes(opt, modelCount, rule) {
    const m = Math.max(1, Number(modelCount) || 1);
    if (!opt || !opt.s) return 1;
    const sc = opt.s;
    if (sc.t === 'eachDefault') {
      const defMap = computeDefaultItemCounts(m, rule);
      if (Array.isArray(opt.r) && opt.r.length) {
        let tot = 0;
        for (const [dk, cnt] of defMap.entries()) {
          if (wargearNamesMatch(opt.r[0].n, dk)) tot += cnt;
        }
        return Math.max(1, tot);
      }
      return m;
    }
    if (sc.t === 'model') return Math.max(1, Number(sc.m) || 1);
    if (sc.t === 'upTo') return Math.max(1, Number(sc.m) || 1);
    if (sc.t === 'perN') {
      const per = Math.max(1, Number(sc.p) || 5);
      const cnt = Math.max(1, Number(sc.c) || 1);
      return Math.floor(m / per) * cnt;
    }
    if (sc.t === 'any') {
      if (sc.r && sc.r.toLowerCase() !== 'models') {
        return Math.max(0, resolveRoleCount(sc.r, m, rule));
      }
      return m;
    }
    if (sc.t === 'all') return m;
    return 1;
  }

  function computeDefaultItemCounts(modelCount, rule) {
    const m = Math.max(1, Number(modelCount) || 1);
    const byNorm = new Map();
    if (!rule || !Array.isArray(rule.d)) return byNorm;
    for (const blk of rule.d) {
      let mult = m;
      if (!blk.all) {
        const who = String(blk.w || '').replace(/^every\s+/i, '').replace(/^the\s+/i, '').trim();
        mult = resolveRoleCount(who, m, rule);
      }
      for (const it of (blk.i || [])) {
        const nk = normWargearName(it.n);
        if (!nk) continue;
        byNorm.set(nk, (byNorm.get(nk) || 0) + (Number(it.q) || 1) * mult);
      }
    }
    return byNorm;
  }

  function getWargearItemCost(itemName, rule) {
    if (!rule || !rule.p) return 0;
    for (const [k, pts] of Object.entries(rule.p)) {
      if (wargearNamesMatch(itemName, k)) return Number(pts) || 0;
    }
    return 0;
  }

  function findMatchingUnitWeapons(unit, itemName) {
    return (unit && unit.weapons || []).filter((w) => !w.isLeaderWeapon && !w.isFiringDeckWeapon && wargearNamesMatch(w.name, itemName));
  }

  /**
   * Computes physical weapon groups & counts for a unit (ignoring attached Leader & Firing Deck passenger weapons).
   * Dual-profile weapons (e.g. Standard/Supercharge, Frag/Krak) count once; dual-phase weapons (e.g. Guardian Spear) take max(shoot, fight).
   */
  function summarizePhysicalWeapons(unit) {
    const bodyWeapons = (unit && unit.weapons || []).filter((w) => !w.isLeaderWeapon && !w.isFiringDeckWeapon);
    const byPhaseGroup = new Map();
    const profileConflicts = [];

    for (const w of bodyWeapons) {
      const ph = w.phase === 'fighting' ? 'fighting' : 'shooting';
      const isEa = Array.isArray(w.abilities) && w.abilities.some((a) => a && a.id === 'EXTRA ATTACKS');
      const gKey = w.profileGroup ? `${ph}|pg:${w.profileGroup}` : `${ph}|nm:${normWargearName(w.name)}|ea:${isEa ? 1 : 0}`;
      if (!byPhaseGroup.has(gKey)) byPhaseGroup.set(gKey, []);
      byPhaseGroup.get(gKey).push(w);
    }

    const byPhysicalNorm = new Map();
    for (const list of byPhaseGroup.values()) {
      const activeItems = list.filter((w) => w.active && (Number(w.count) || 0) > 0);
      if (activeItems.length > 1) {
        profileConflicts.push({
          baseName: stripWeaponProfileSuffix(activeItems[0].name),
          profiles: activeItems.map((x) => x.name),
          weapons: activeItems
        });
      }
      const normName = normWargearName(list[0].name);
      const maxActive = activeItems.reduce((mx, w) => Math.max(mx, Number(w.count) || 0), 0);
      const cur = byPhysicalNorm.get(normName) || { normName, displayName: stripWeaponProfileSuffix(list[0].name), count: 0, weapons: [] };
      cur.count = Math.max(cur.count, maxActive);
      cur.weapons.push(...list);
      byPhysicalNorm.set(normName, cur);
    }
    return { byPhysicalNorm, profileConflicts, bodyWeapons };
  }

  /**
   * Applies official structured `wargearChoices` ({ [optIdx]: { [choiceIdx]: times } }) onto a cloned or live `unit`.
   * Returns { weaponsUpdated, nonWeaponWargear, wargearPts, summaryItems }.
   */
  function applyWargearChoicesToUnit(unit, modelCount, codex, wargearChoices) {
    const m = Math.max(1, Number(modelCount || (unit && unit.models)) || 1);
    const rule = getUnitWargearRules(codex, unit);
    if (!unit || !rule) {
      return { weaponsUpdated: false, nonWeaponWargear: [], wargearPts: 0, summaryItems: [] };
    }

    const itemCounts = computeDefaultItemCounts(m, rule);
    const choicesMap = (wargearChoices && typeof wargearChoices === 'object') ? wargearChoices : {};
    const opts = rule.o || [];

    for (let oi = 0; oi < opts.length; oi++) {
      const opt = opts[oi];
      if (!opt || opt.k === 'note') continue;
      const sel = choicesMap[oi] || choicesMap[String(oi)];
      if (!sel || typeof sel !== 'object') continue;
      const maxT = getOptionMaxTimes(opt, m, rule);
      const pickMax = Math.max(1, Number(opt.pm) || 1);
      let usedT = 0;

      for (let ci = 0; ci < (opt.c || []).length; ci++) {
        let times = Math.max(0, Math.floor(Number(sel[ci] != null ? sel[ci] : sel[String(ci)]) || 0));
        if (!times) continue;
        const limit = opt.s && opt.s.t === 'all' ? m : (maxT * pickMax);
        times = Math.min(times, Math.max(0, limit - usedT));
        if (opt.nd) times = Math.min(times, m);
        if (!times) continue;
        usedT += times;

        if (opt.k === 'replace' && Array.isArray(opt.r)) {
          for (const rep of opt.r) {
            const rk = normWargearName(rep.n);
            const cur = itemCounts.get(rk) || 0;
            itemCounts.set(rk, Math.max(0, cur - (Number(rep.q) || 1) * times));
          }
        }
        const ch = opt.c[ci];
        for (const it of (ch.i || [])) {
          const ik = normWargearName(it.n);
          itemCounts.set(ik, (itemCounts.get(ik) || 0) + (Number(it.q) || 1) * times);
        }
      }
    }

    // Apply computed legal itemCounts onto unit.weapons (leaving attached Leader & Firing Deck weapons untouched!)
    const bodyWeapons = (unit.weapons || []).filter((w) => !w.isLeaderWeapon && !w.isFiringDeckWeapon);
    const weaponNames = new Set(bodyWeapons.map((w) => normWargearName(w.name)));
    const weaponGroups = new Map();
    const matchedItemKeys = new Set();

    for (const w of bodyWeapons) {
      const weaponName = normWargearName(w.name);
      let qty = 0;
      for (const [ik, cnt] of itemCounts.entries()) {
        // Match a named item to its own profile before trying aliases like Shoota vs Big Shoota.
        if (weaponName === ik || (!weaponNames.has(ik) && wargearNamesMatch(w.name, ik))) {
          qty += cnt;
          matchedItemKeys.add(ik);
        }
      }
      const ph = w.phase === 'fighting' ? 'fighting' : 'shooting';
      const gKey = w.profileGroup ? `${ph}|pg:${w.profileGroup}` : `${ph}|nm:${weaponName}`;
      if (!weaponGroups.has(gKey)) weaponGroups.set(gKey, []);
      weaponGroups.get(gKey).push({ weapon: w, count: Math.min(30, qty) });
    }

    for (const profiles of weaponGroups.values()) {
      // Alternate profiles share a slot, but an unequipped profile can't keep it.
      const equipped = profiles.filter((profile) => profile.count > 0);
      const selected = equipped.find((profile) => profile.weapon.active) || equipped[0];
      for (const profile of profiles) {
        profile.weapon.count = profile.count;
        profile.weapon._baseCount = profile.count;
        profile.weapon.active = profile === selected;
      }
    }

    const nonWeaponWargear = [];
    let wargearPts = 0;
    const summaryItems = [];

    for (const [ik, cnt] of itemCounts.entries()) {
      if (cnt <= 0) continue;
      const costEach = getWargearItemCost(ik, rule);
      if (costEach > 0) wargearPts += costEach * cnt;
      summaryItems.push({ name: ik, count: cnt, ptsEach: costEach });
      if (!matchedItemKeys.has(ik)) {
        nonWeaponWargear.push({ name: ik, count: cnt, ptsEach: costEach });
      }
    }
    // A legal item can have art even if its datasheet has no attack profile in the catalog.
    unit.unprofiledWargear = nonWeaponWargear;

    return { weaponsUpdated: true, nonWeaponWargear, wargearPts, summaryItems };
  }

  /**
   * Computes human-readable legal role info for each weapon row in Arena / Battle Forge tables:
   *  - Default vs Replaces <X> vs Add-on (<scope>) + 11th Ed MFM wargear points cost.
   */
  function getWeaponLegalInfo(unit, weapon, codex, modelCount) {
    const m = Math.max(1, Number(modelCount || (unit && unit.models)) || 1);
    const rule = getUnitWargearRules(codex, unit);
    if (!weapon || !rule) {
      return { status: 'default', badge: '', defaultQty: weapon ? weapon.count : 0, maxLegal: m, ptsEach: 0, rulesText: '' };
    }
    const defMap = computeDefaultItemCounts(m, rule);
    let defaultQty = 0;
    for (const [dk, cnt] of defMap.entries()) {
      if (wargearNamesMatch(weapon.name, dk)) defaultQty += cnt;
    }
    const ptsEach = getWargearItemCost(weapon.name, rule);
    const grantOpts = [];
    const replaceTargets = new Set();
    let extraMax = 0;

    for (const opt of (rule.o || [])) {
      if (!opt || opt.k === 'note') continue;
      const optMax = getOptionMaxTimes(opt, m, rule);
      let maxItemQtyInOpt = 0;
      for (const ch of (opt.c || [])) {
        let qInChoice = 0;
        for (const it of (ch.i || [])) {
          if (wargearNamesMatch(weapon.name, it.n)) qInChoice += Number(it.q) || 1;
        }
        if (qInChoice > maxItemQtyInOpt) maxItemQtyInOpt = qInChoice;
      }
      if (maxItemQtyInOpt > 0) {
        grantOpts.push(opt);
        extraMax += maxItemQtyInOpt * optMax;
        if (opt.k === 'replace' && Array.isArray(opt.r)) {
          opt.r.forEach((r) => replaceTargets.add(r.n));
        }
      }
    }

    const maxLegal = Math.min(30, defaultQty + extraMax);
    let status = 'default';
    let badge = '';
    if (defaultQty > 0 && grantOpts.length === 0) {
      status = 'default';
      badge = `Default (${defaultQty})`;
    } else if (defaultQty > 0 && grantOpts.length > 0) {
      status = 'default';
      badge = `Default ${defaultQty} · Max ${maxLegal}`;
    } else if (replaceTargets.size > 0) {
      status = 'replace';
      const repList = Array.from(replaceTargets).slice(0, 2).join(' + ');
      const scopeHint = grantOpts[0] && grantOpts[0].s && grantOpts[0].s.t === 'perN'
        ? ` (${grantOpts[0].s.l})`
        : (maxLegal > 0 ? ` (max ${maxLegal})` : ' (needs larger squad)');
      badge = `Replaces ${repList}${scopeHint}`;
    } else if (grantOpts.length > 0) {
      status = 'addon';
      const sc = grantOpts[0].s || {};
      badge = sc.t === 'perN'
        ? `Add-on · ${sc.l}`
        : (maxLegal > 0 ? `Add-on · max ${maxLegal}` : 'Add-on (needs larger squad)');
    } else {
      status = 'fixed';
      badge = '';
    }

    return {
      status,
      badge,
      defaultQty,
      maxLegal: maxLegal > 0 ? maxLegal : defaultQty,
      ptsEach,
      rulesText: grantOpts.map((o) => o.t).join(' | ') || rule.l || ''
    };
  }

  /**
   * Validates whether a unit's LIVE weapon loadout is legal under official 11th Edition Wahapedia Wargear Options.
   * Returns { valid, issues, wargearPts, hasRules, hasOptions, loadoutText }.
   */
  function validateUnitLoadout(unit, modelCount, codex, wargearChoices) {
    const m = Math.max(1, Number(modelCount || (unit && unit.models)) || 1);
    const rule = getUnitWargearRules(codex, unit);
    const issues = [];
    if (!unit) {
      return { valid: true, issues, wargearPts: 0, hasRules: false, hasOptions: false, loadoutText: '' };
    }

    const { byPhysicalNorm, profileConflicts } = summarizePhysicalWeapons(unit);

    // 1. Mutually exclusive weapon profile check (ALWAYS runs, even for custom units!)
    for (const conf of profileConflicts) {
      issues.push({
        severity: 'error',
        weaponName: conf.baseName,
        message: `Cannot use multiple profiles of "${conf.baseName}" at once (${conf.profiles.join(' + ')}) — pick ONE profile.`
      });
    }

    if (!rule) {
      return { valid: issues.length === 0, issues, wargearPts: 0, hasRules: false, hasOptions: false, loadoutText: '' };
    }

    const opts = (rule.o || []).filter((o) => o && o.k !== 'note');
    const defMap = computeDefaultItemCounts(m, rule);

    // Compute wargear points cost (from live active weapons + any selected non-weapon wargear)
    let wargearPts = 0;
    for (const phW of byPhysicalNorm.values()) {
      if (phW.count > 0) {
        const c = getWargearItemCost(phW.displayName, rule);
        if (c > 0) wargearPts += c * phW.count;
      }
    }
    if (wargearChoices && typeof wargearChoices === 'object') {
      const allOpts = rule.o || [];
      for (let oi = 0; oi < allOpts.length; oi++) {
        const opt = allOpts[oi];
        if (!opt || opt.k === 'note') continue;
        const sel = wargearChoices[oi] || wargearChoices[String(oi)];
        if (!sel) continue;
        for (let ci = 0; ci < (opt.c || []).length; ci++) {
          const times = Math.max(0, Math.floor(Number(sel[ci] != null ? sel[ci] : sel[String(ci)]) || 0));
          if (!times) continue;
          for (const it of (opt.c[ci].i || [])) {
            // Only add non-weapon wargear cost here so we don't double-bill weapons already counted above
            if (!findMatchingUnitWeapons(unit, it.n).length) {
              const c = getWargearItemCost(it.n, rule);
              if (c > 0) wargearPts += c * (Number(it.q) || 1) * times;
            }
          }
        }
      }
    }

    // Helper: lookup current active count & default count for any weapon name present in unit.weapons
    const getCurCount = (itemName) => {
      let best = 0;
      for (const phW of byPhysicalNorm.values()) {
        if (wargearNamesMatch(phW.displayName, itemName)) best = Math.max(best, phW.count);
      }
      return best;
    };
    const getDefCount = (itemName) => {
      let total = 0;
      for (const [dk, cnt] of defMap.entries()) {
        if (wargearNamesMatch(itemName, dk)) total += cnt;
      }
      return total;
    };
    const hasWeaponOnDatasheet = (itemName) => findMatchingUnitWeapons(unit, itemName).length > 0;

    // 2. Track option usage & replacement weapon deficits across all active extra weapons
    // Process most-constrained weapons first (smallest total option capacity) so e.g. Heavy Melee Weapon claims
    // its dedicated Champion/Legionary slot before unlimited Any-number Chainswords!
    const optionUsage = opts.map(() => ({ timesUsed: 0, chosenLabels: new Set(), choiceTimes: new Map() }));
    const replacedDeficitNeeded = new Map(); // normReplacedName -> qty that MUST have been removed from default

    const extraWeaponsList = [];
    for (const phW of byPhysicalNorm.values()) {
      const defQty = getDefCount(phW.displayName);
      const extra = phW.count - defQty;
      if (extra <= 0) continue;
      let totalCap = 0;
      for (const opt of opts) {
        const mt = getOptionMaxTimes(opt, m, rule);
        if ((opt.c || []).some((ch) => (ch.i || []).some((it) => wargearNamesMatch(phW.displayName, it.n)))) {
          totalCap += mt;
        }
      }
      extraWeaponsList.push({ phW, defQty, extra, totalCap });
    }
    extraWeaponsList.sort((a, b) => a.totalCap - b.totalCap || a.extra - b.extra);

    for (const { phW, defQty, extra } of extraWeaponsList) {

      // Find all options that can grant this weapon
      const providers = [];
      for (let oi = 0; oi < opts.length; oi++) {
        const opt = opts[oi];
        const maxT = getOptionMaxTimes(opt, m, rule);
        for (let ci = 0; ci < (opt.c || []).length; ci++) {
          const ch = opt.c[ci];
          let qPerTime = 0;
          for (const it of (ch.i || [])) {
            if (wargearNamesMatch(phW.displayName, it.n)) qPerTime += Number(it.q) || 1;
          }
          if (qPerTime > 0) {
            const alreadyPaid = optionUsage[oi].choiceTimes.get(ci) || 0;
            // Priority: 0 = bundled item already paid for by this exact choice! 1 = replace w/ reduced default, 2 = equip add-on, 3 = replace
            let repReduced = true;
            if (opt.k === 'replace' && Array.isArray(opt.r)) {
              repReduced = opt.r.every((r) => {
                if (!hasWeaponOnDatasheet(r.n)) return true;
                return getCurCount(r.n) < getDefCount(r.n);
              });
            }
            const priority = alreadyPaid > 0 ? 0 : ((opt.k === 'replace' && repReduced) ? 1 : (opt.k === 'equip' ? 2 : 3));
            providers.push({ oi, ci, opt, ch, qPerTime, maxT, priority });
          }
        }
      }

      if (!providers.length) {
        issues.push({
          severity: 'error',
          weaponName: phW.displayName,
          message: defQty > 0
            ? `${phW.displayName} has ${phW.count} equipped (max legal is ${defQty} for ${m} model${m > 1 ? 's' : ''}).`
            : `${phW.displayName} (${phW.count}) is not part of ${unit.name}'s legal wargear for ${m} model${m > 1 ? 's' : ''}.`
        });
        continue;
      }

      providers.sort((a, b) => a.priority - b.priority || b.qPerTime - a.qPerTime);
      let remaining = extra;

      for (const prov of providers) {
        if (remaining <= 0) break;
        const alreadyPaid = optionUsage[prov.oi].choiceTimes.get(prov.ci) || 0;
        if (alreadyPaid > 0) {
          // This choice bundle was ALREADY taken (e.g. "1 oppressor cannon and 1 coaxial autocannon")!
          remaining = Math.max(0, remaining - alreadyPaid * prov.qPerTime);
          if (remaining <= 0) break;
        }
        const pickMax = Math.max(1, Number(prov.opt.pm) || 1);
        const capTimes = prov.maxT * pickMax;
        const availTimes = Math.max(0, capTimes - optionUsage[prov.oi].timesUsed);
        if (availTimes <= 0) continue;

        const neededTimes = Math.ceil(remaining / prov.qPerTime);
        const takeTimes = Math.min(availTimes, neededTimes);
        if (takeTimes <= 0) continue;

        optionUsage[prov.oi].timesUsed += takeTimes;
        optionUsage[prov.oi].chosenLabels.add(prov.ch.l);
        optionUsage[prov.oi].choiceTimes.set(prov.ci, alreadyPaid + takeTimes);
        remaining = Math.max(0, remaining - takeTimes * prov.qPerTime);

        if (prov.opt.k === 'replace' && Array.isArray(prov.opt.r)) {
          for (const rep of prov.opt.r) {
            if (!hasWeaponOnDatasheet(rep.n)) continue;
            // Net replacement: if the chosen bundle ALSO returns the replaced weapon (e.g. "1 Storm Bolter and 1 Cyclone Missile Launcher" replacing "Storm Bolter"), net removed is 0!
            let returnedQty = 0;
            for (const cit of (prov.ch.i || [])) {
              if (wargearNamesMatch(cit.n, rep.n)) returnedQty += Number(cit.q) || 1;
            }
            const netRemovedPerTime = Math.max(0, (Number(rep.q) || 1) - returnedQty);
            if (netRemovedPerTime <= 0) continue;
            const rk = normWargearName(rep.n);
            const curNeed = replacedDeficitNeeded.get(rk) || { name: rep.n, needed: 0, byWeapons: new Set() };
            curNeed.needed += netRemovedPerTime * takeTimes;
            curNeed.byWeapons.add(phW.displayName);
            replacedDeficitNeeded.set(rk, curNeed);
          }
        }
      }

      if (remaining > 0) {
        const bestOpt = providers[0].opt;
        const maxT = providers[0].maxT;
        const maxUnits = maxT * providers[0].qPerTime + defQty;
        const slotConflict = phW.count <= maxUnits && maxT > 0;
        issues.push({
          severity: 'error',
          weaponName: phW.displayName,
          message: maxT === 0
            ? `${phW.displayName} cannot be taken at ${m} model${m > 1 ? 's' : ''} (${bestOpt.s.l}).`
            : (slotConflict
              ? `Option slot already used — cannot take ${phW.displayName} alongside another choice from: ${bestOpt.t}`
              : `Too many ${phW.displayName} (${phW.count} equipped, max ${maxUnits} legal for ${m} model${m > 1 ? 's' : ''}): ${bestOpt.t}`)
        });
      }
    }

    // 3. Check mutually exclusive multi-choice options ("one of the following") & over-budget options
    for (let oi = 0; oi < opts.length; oi++) {
      const opt = opts[oi];
      const u = optionUsage[oi];
      const maxT = getOptionMaxTimes(opt, m, rule);
      const pickMax = Math.max(1, Number(opt.pm) || 1);
      if (u.timesUsed > maxT * pickMax) {
        issues.push({
          severity: 'error',
          message: `Exceeds option limit (${u.timesUsed}/${maxT * pickMax}): ${opt.t}`
        });
      } else if (u.chosenLabels.size > 1 && maxT === 1 && pickMax === 1) {
        issues.push({
          severity: 'error',
          message: `Mutually exclusive wargear — pick only ONE of (${Array.from(u.chosenLabels).join(', ')}): ${opt.t}`
        });
      }
    }

    // 4. Verify replaced default weapons were actually removed/reduced!
    for (const [, info] of replacedDeficitNeeded.entries()) {
      const defCnt = getDefCount(info.name);
      const curCnt = getCurCount(info.name);
      const maxAllowedKept = Math.max(0, defCnt - info.needed);
      if (curCnt > maxAllowedKept) {
        const takers = Array.from(info.byWeapons).join(' + ');
        issues.push({
          severity: 'error',
          weaponName: info.name,
          message: `${takers} must replace ${info.needed}× ${info.name} — reduce ${info.name} from ${curCnt} to ${maxAllowedKept} (or click ✨ Auto-Fix).`
        });
      }
    }

    return {
      valid: issues.length === 0,
      issues,
      wargearPts,
      hasRules: true,
      hasOptions: opts.length > 0,
      loadoutText: rule.l || ''
    };
  }

  /**
   * Smart 40K-App toggle/stepper helper for Dice Arena when Strict Legal Swaps is ON:
   * Automatically swaps out replaced weapons and clamps quantities to official limits!
   */
  function applySmartWeaponEdit(unit, weaponId, mode, value, codex, modelCount) {
    const m = Math.max(1, Number(modelCount || (unit && unit.models)) || 1);
    const w = (unit && unit.weapons || []).find((x) => x.id === weaponId);
    if (!w) return { changed: false, note: '' };
    const rule = getUnitWargearRules(codex, unit);

    if (mode === 'toggle') {
      const turningOn = Boolean(value);
      w.active = turningOn;
      if (turningOn) {
        // Deactivate mutually exclusive profileGroup / same-base sibling profiles
        const ph = w.phase === 'fighting' ? 'fighting' : 'shooting';
        const gKey = w.profileGroup ? `${ph}|pg:${w.profileGroup}` : `${ph}|nm:${normWargearName(w.name)}`;
        for (const other of (unit.weapons || [])) {
          if (other.id === w.id || other.isLeaderWeapon !== w.isLeaderWeapon) continue;
          const oph = other.phase === 'fighting' ? 'fighting' : 'shooting';
          const ogk = other.profileGroup ? `${oph}|pg:${other.profileGroup}` : `${oph}|nm:${normWargearName(other.name)}`;
          if (ogk === gKey) other.active = false;
        }
        if ((Number(w.count) || 0) <= 0) w.count = 1;
      }
      if (!rule || w.isLeaderWeapon) return { changed: true, note: '' };

      const info = getWeaponLegalInfo(unit, w, codex, m);
      if (turningOn) {
        if (info.maxLegal <= 0) {
          w.active = false;
          w.count = 0;
          return { changed: false, note: `🚫 ${w.name} cannot be taken at ${m} model${m > 1 ? 's' : ''} (${info.badge || 'unavailable'}).` };
        }
        // Find matching option to auto-set legal bundle quantity (e.g. 2 multi-meltas!) and auto-swap replaced weapon!
        const opts = (rule.o || []).filter((o) => o && o.k !== 'note');
        for (const opt of opts) {
          const maxT = getOptionMaxTimes(opt, m, rule);
          if (maxT <= 0) continue;
          const ch = (opt.c || []).find((c) => (c.i || []).some((it) => wargearNamesMatch(w.name, it.n)));
          if (!ch) continue;
          const itMatch = (ch.i || []).find((it) => wargearNamesMatch(w.name, it.n));
          const bundleQty = Number(itMatch && itMatch.q) || 1;
          w.count = Math.min(info.maxLegal, Math.max(bundleQty, Number(w.count) || bundleQty));

          // If mutually exclusive single-pick option, turn off sibling choices from the same option!
          if (maxT === 1 && (Number(opt.pm) || 1) === 1 && (opt.c || []).length > 1) {
            for (const sibCh of opt.c) {
              if (sibCh === ch) continue;
              for (const sit of (sibCh.i || [])) {
                for (const sw of findMatchingUnitWeapons(unit, sit.n)) {
                  if (sw.id !== w.id && sw.active) {
                    const sDef = getWeaponLegalInfo(unit, sw, codex, m).defaultQty;
                    if (sDef === 0) { sw.active = false; sw.count = 0; }
                  }
                }
              }
            }
          }
          // If replacement option, deduct NET replaced weapon(s) (skip if choice also returns that weapon, like Cyclone + Storm Bolter!)
          if (opt.k === 'replace' && Array.isArray(opt.r)) {
            const notes = [];
            for (const rep of opt.r) {
              let returnedQty = 0;
              for (const cit of (ch.i || [])) {
                if (wargearNamesMatch(cit.n, rep.n)) returnedQty += Number(cit.q) || 1;
              }
              const sub = Math.max(0, (Number(rep.q) || 1) - returnedQty);
              if (sub <= 0) continue;
              const repWs = findMatchingUnitWeapons(unit, rep.n);
              for (const rw of repWs) {
                const nextC = Math.max(0, (Number(rw.count) || 0) - sub);
                rw.count = nextC;
                if (nextC === 0) rw.active = false;
                notes.push(`${rw.name} → ${nextC}`);
              }
            }
            if (notes.length) {
              return { changed: true, note: `🔄 Official Swap: ${w.name} (${w.count}) replaced ${notes.join(', ')}` };
            }
          }
          break;
        }
      } else {
        // Turning OFF a replacement weapon: restore its replaced default weapon if currently below default!
        const opts = (rule.o || []).filter((o) => o && o.k === 'replace');
        for (const opt of opts) {
          const ch = (opt.c || []).find((c) => (c.i || []).some((it) => wargearNamesMatch(w.name, it.n)));
          if (!ch || !Array.isArray(opt.r)) continue;
          const prevCnt = Math.max(1, Number(w.count) || 1);
          for (const rep of opt.r) {
            const repWs = findMatchingUnitWeapons(unit, rep.n);
            const defMap = computeDefaultItemCounts(m, rule);
            let defC = 0;
            for (const [dk, cnt] of defMap.entries()) if (wargearNamesMatch(rep.n, dk)) defC += cnt;
            for (const rw of repWs) {
              if ((Number(rw.count) || 0) < defC) {
                rw.count = Math.min(defC, (Number(rw.count) || 0) + prevCnt);
                rw.active = rw.count > 0;
                break;
              }
            }
          }
          break;
        }
      }
      return { changed: true, note: '' };
    }

    if (mode === 'qty') {
      const delta = Number(value) || 0;
      const cur = Number(w.count) || 0;
      let next = Math.max(0, Math.min(30, cur + delta));
      if (rule && !w.isLeaderWeapon) {
        const info = getWeaponLegalInfo(unit, w, codex, m);
        if (delta > 0 && info.maxLegal > 0 && next > info.maxLegal) {
          return { changed: false, note: `🚫 Max legal ${w.name} for ${m} model${m > 1 ? 's' : ''} is ${info.maxLegal} (${info.badge}).` };
        }
        // Keep replacement balance synced when incrementing/decrementing!
        if (next !== cur) {
          const diff = next - cur;
          const repOpt = (rule.o || []).find((o) => o && o.k === 'replace' && (o.c || []).some((c) => (c.i || []).some((it) => wargearNamesMatch(w.name, it.n))));
          if (repOpt && Array.isArray(repOpt.r)) {
            for (const rep of repOpt.r) {
              const repWs = findMatchingUnitWeapons(unit, rep.n);
              const defMap = computeDefaultItemCounts(m, rule);
              let defC = 0;
              for (const [dk, cnt] of defMap.entries()) if (wargearNamesMatch(rep.n, dk)) defC += cnt;
              for (const rw of repWs) {
                const newRep = Math.max(0, Math.min(defC, (Number(rw.count) || 0) - diff));
                rw.count = newRep;
                rw.active = newRep > 0;
                break;
              }
            }
          }
        }
      }
      w.count = next;
      if (next === 0) w.active = false;
      else if (cur === 0 && next > 0) w.active = true;
      return { changed: true, note: '' };
    }

    return { changed: false, note: '' };
  }

  /**
   * Auto-fixes illegal weapon profiles on `unit` (resolves duplicate profiles, deducts replaced weapons, clamps over-caps).
   */
  function autoFixUnitLoadout(unit, modelCount, codex) {
    const m = Math.max(1, Number(modelCount || (unit && unit.models)) || 1);
    const rule = getUnitWargearRules(codex, unit);
    if (!unit) return { fixed: false, changes: [] };
    const changes = [];

    // 1. Resolve any duplicate active profileGroup weapons first
    const { profileConflicts } = summarizePhysicalWeapons(unit);
    for (const conf of profileConflicts) {
      for (let i = 1; i < conf.weapons.length; i++) {
        conf.weapons[i].active = false;
        changes.push(`Deactivated duplicate profile "${conf.weapons[i].name}"`);
      }
    }

    if (!rule) return { fixed: changes.length > 0, changes };

    // 2. Clamp every active weapon to its official maxLegal for this squad size
    for (const w of (unit.weapons || [])) {
      if (w.isLeaderWeapon || w.isFiringDeckWeapon || !w.active) continue;
      const info = getWeaponLegalInfo(unit, w, codex, m);
      if (info.maxLegal <= 0 && info.defaultQty === 0) {
        w.active = false;
        w.count = 0;
        changes.push(`Removed "${w.name}" (unavailable at ${m} models)`);
      } else if (w.count > info.maxLegal && info.maxLegal > 0) {
        w.count = info.maxLegal;
        changes.push(`Clamped "${w.name}" to max ${info.maxLegal}`);
      }
    }

    // 3. Re-validate and resolve remaining replacement/mutually-exclusive violations cleanly
    let check = validateUnitLoadout(unit, m, codex);
    if (!check.valid) {
      // Deduct replaced weapons where needed
      const defMap = computeDefaultItemCounts(m, rule);
      const opts = (rule.o || []).filter((o) => o && o.k !== 'note');
      for (const opt of opts) {
        const maxT = getOptionMaxTimes(opt, m, rule);
        const pickMax = Math.max(1, Number(opt.pm) || 1);
        let used = 0;
        for (const ch of (opt.c || [])) {
          for (const it of (ch.i || [])) {
            const ws = findMatchingUnitWeapons(unit, it.n).filter((w) => w.active && w.count > 0);
            if (!ws.length) continue;
            const w = ws[0];
            let defC = 0;
            for (const [dk, cnt] of defMap.entries()) if (wargearNamesMatch(w.name, dk)) defC += cnt;
            const extra = Math.max(0, w.count - defC);
            if (extra <= 0) continue;
            const qPer = Number(it.q) || 1;
            const times = Math.ceil(extra / qPer);
            const allow = Math.max(0, maxT * pickMax - used);
            if (times > allow) {
              const nextC = defC + allow * qPer;
              w.count = nextC;
              if (nextC === 0) w.active = false;
              changes.push(`Adjusted "${w.name}" to ${nextC}`);
              used += allow;
            } else {
              used += times;
            }
            if (opt.k === 'replace' && Array.isArray(opt.r) && allow > 0) {
              const effTimes = Math.min(times, allow);
              for (const rep of opt.r) {
                let rDef = 0;
                for (const [dk, cnt] of defMap.entries()) if (wargearNamesMatch(rep.n, dk)) rDef += cnt;
                const maxKept = Math.max(0, rDef - effTimes * (Number(rep.q) || 1));
                for (const rw of findMatchingUnitWeapons(unit, rep.n)) {
                  if (rw.active && rw.count > maxKept) {
                    rw.count = maxKept;
                    if (maxKept === 0) rw.active = false;
                    changes.push(`Reduced replaced "${rw.name}" to ${maxKept}`);
                  }
                }
              }
            }
          }
        }
      }
      // Final fallback if still invalid (complex overlapping swaps): reset cleanly to official default loadout!
      check = validateUnitLoadout(unit, m, codex);
      if (!check.valid) {
        applyWargearChoicesToUnit(unit, m, codex, {});
        changes.push('Reset to official default loadout');
      }
    }

    return { fixed: changes.length > 0, changes };
  }

  // =========================================================================
  // OFFICIAL 11TH EDITION TRANSPORT CAPACITY & FIRING DECK X (RULE 24.14)
  // =========================================================================
  function getTransportProfile(codex, unit) {
    if (!codex || !codex.TRANSPORTS || !unit) return null;
    const map = codex.TRANSPORTS;
    const fac = String(unit.faction || '').toLowerCase();
    const rawName = unit.baseName || unit.name || '';
    const normU = normEnhUnitName(rawName);
    const aliasU = FLAGSHIP_NAME_ALIASES[normU] || null;
    const tryKeys = [`${fac}|${normU}`];
    if (aliasU) tryKeys.push(`${fac}|${aliasU}`);
    if (ENH_SM_CHAPTERS.has(unit.faction)) {
      tryKeys.push(`space marines|${normU}`);
      if (aliasU) tryKeys.push(`space marines|${aliasU}`);
    }
    for (const k of tryKeys) {
      if (map[k]) return map[k];
    }
    return null;
  }

  function isHeavyEmbarkUnit(codex, passengerUnit) {
    if (!codex || !codex.TRANSPORTS || !Array.isArray(codex.TRANSPORTS._heavyEmbark) || !passengerUnit) return false;
    const k = `${String(passengerUnit.faction || '').toLowerCase()}|${normEnhUnitName(passengerUnit.baseName || passengerUnit.name || '')}`;
    return codex.TRANSPORTS._heavyEmbark.includes(k);
  }

  function unitMatchesTransportToken(unit, tokenUpper) {
    const t = String(tokenUpper || '').toUpperCase().trim();
    if (!t || !unit) return false;
    const kws = normalizeKeywords(unit.baseKeywords || unit.keywords);
    const nameUp = String(unit.baseName || unit.name || '').toUpperCase();
    const tSing = t.endsWith('S') && t.length > 4 ? t.slice(0, -1) : t;
    if (kws.includes(t) || kws.includes(tSing)) return true;
    if (kws.some((k) => k === t || k === tSing || k.includes(t) || (tSing.length >= 5 && k.includes(tSing)))) return true;
    if (nameUp.includes(t) || (tSing.length >= 5 && nameUp.includes(tSing))) return true;
    return false;
  }

  /**
   * Checks whether `passengerUnit` can legally embark inside `transportUnit` per official 11th Edition Transport rules.
   * Returns { eligible, reason, spacesPerModel, fdSlotsPerWeapon }.
   */
  function canUnitEmbarkInTransport(transportUnit, passengerUnit, codex) {
    const prof = getTransportProfile(codex, transportUnit);
    if (!prof || !passengerUnit) {
      return { eligible: false, reason: 'Not a Transport.', spacesPerModel: 1, fdSlotsPerWeapon: 1 };
    }
    if (passengerUnit.id === transportUnit.id) {
      return { eligible: false, reason: 'A Transport cannot embark inside itself.', spacesPerModel: 1, fdSlotsPerWeapon: 1 };
    }
    const pKws = normalizeKeywords(passengerUnit.baseKeywords || passengerUnit.keywords);
    if (pKws.includes('VEHICLE') || pKws.includes('MONSTER') || pKws.includes('TRANSPORT') || pKws.includes('AIRCRAFT') || pKws.includes('FORTIFICATION')) {
      return { eligible: false, reason: 'Vehicles, Monsters & Transports cannot embark.', spacesPerModel: 1, fdSlotsPerWeapon: 1 };
    }

    // Faction compatibility (Space Marine Chapters share Codex Space Marines infantry; Imperial Agents match keyword rules)
    const tFac = String(transportUnit.faction || '');
    const pFac = String(passengerUnit.faction || '');
    const facOk = tFac === pFac
      || (ENH_SM_CHAPTERS.has(tFac) && pFac === 'Space Marines')
      || (tFac === 'Space Marines' && ENH_SM_CHAPTERS.has(pFac))
      || (tFac === 'Drukhari' && pFac === 'Aeldari' && unitMatchesTransportToken(passengerUnit, 'HARLEQUINS'));
    if (!facOk) {
      return { eligible: false, reason: `Requires a ${tFac} unit.`, spacesPerModel: 1, fdSlotsPerWeapon: 1 };
    }

    // Explicit whitelist (e.g. Ynnari Raider / Ynnari Venom)
    if (Array.isArray(prof.allow) && prof.allow.length) {
      const pNorm = normEnhUnitName(passengerUnit.baseName || passengerUnit.name || '');
      const ok = prof.allow.some((nm) => normEnhUnitName(nm) === pNorm || pNorm.includes(normEnhUnitName(nm)));
      if (!ok) {
        return { eligible: false, reason: `Only allowed units: ${prof.allow.join(', ')}.`, spacesPerModel: 1, fdSlotsPerWeapon: 1 };
      }
    }

    // Required keywords (e.g. INFANTRY, BEAST SNAGGAS, HARLEQUINS, HERNKYN YAEGIR)
    if (Array.isArray(prof.req)) {
      for (const rk of prof.req) {
        if (!unitMatchesTransportToken(passengerUnit, rk)) {
          return { eligible: false, reason: `Requires ${rk} keyword.`, spacesPerModel: 1, fdSlotsPerWeapon: 1 };
        }
      }
    }
    if (Array.isArray(prof.reqAny) && prof.reqAny.length) {
      if (!prof.reqAny.some((rk) => unitMatchesTransportToken(passengerUnit, rk))) {
        return { eligible: false, reason: `Requires ${prof.reqAny.join(' or ')} keyword.`, spacesPerModel: 1, fdSlotsPerWeapon: 1 };
      }
    }

    // Excluded keywords / unit names (e.g. JUMP PACK, TERMINATOR, GHAZGHKULL THRAKA, ARTILLERY, BATTLESUIT)
    if (Array.isArray(prof.excl)) {
      for (const ex of prof.excl) {
        if (unitMatchesTransportToken(passengerUnit, ex)) {
          return { eligible: false, reason: `Cannot transport ${ex} models.`, spacesPerModel: 1, fdSlotsPerWeapon: 1 };
        }
      }
    }

    // Conditional exclusions (e.g. Wave Serpent / Falcon: "cannot transport YNNARI models (excluding ASURYANI/YVRAINE/THE VISARCH)")
    if (Array.isArray(prof.exclCond)) {
      for (const ec of prof.exclCond) {
        if (!ec || !ec.kw) continue;
        if (unitMatchesTransportToken(passengerUnit, ec.kw)) {
          const allowedException = Array.isArray(ec.unless) && ec.unless.some((uTok) => unitMatchesTransportToken(passengerUnit, uTok));
          if (!allowedException) {
            const exLabel = Array.isArray(ec.unless) && ec.unless.length ? ` (unless ${ec.unless.join('/')})` : '';
            return { eligible: false, reason: `Cannot transport ${ec.kw} models${exLabel}.`, spacesPerModel: 1, fdSlotsPerWeapon: 1 };
          }
        }
      }
    }

    // Multi-space model costs (e.g. Mega Armour = 2, Gravis = 2, Ogryn = 3, Ghazghkull = 4, Heavy Weapons Squad = 2)
    let spacesPerModel = 1;
    if (Array.isArray(prof.sc)) {
      for (const sc of prof.sc) {
        if (unitMatchesTransportToken(passengerUnit, sc.kw)) {
          spacesPerModel = Math.max(spacesPerModel, Number(sc.sp) || 1);
        }
      }
    }
    if (prof.scWoundsGt && Number(prof.scWoundsGt.sp) > 1) {
      const modelW = Number(passengerUnit.stats && passengerUnit.stats.W) || 1;
      if (modelW > (Number(prof.scWoundsGt.gt) || 1)) {
        spacesPerModel = Math.max(spacesPerModel, Number(prof.scWoundsGt.sp));
      }
    }
    const heavyEmbark = isHeavyEmbarkUnit(codex, passengerUnit);
    if (heavyEmbark) spacesPerModel = Math.max(spacesPerModel, 2);
    const fdSlotsPerWeapon = heavyEmbark ? 2 : 1;

    return {
      eligible: true,
      reason: spacesPerModel > 1
        ? `Eligible (${spacesPerModel} spaces/model${fdSlotsPerWeapon > 1 ? `, ${fdSlotsPerWeapon} Firing Deck slots/gun` : ''})`
        : 'Eligible passenger',
      spacesPerModel,
      fdSlotsPerWeapon
    };
  }

  /**
   * Official 11th Ed Rule 24.14: Returns all ranged weapons on `passengerUnit` eligible to fire through Firing Deck
   * (strictly excluding melee weapons AND [ONE SHOT] weapons).
   */
  function getEligibleFiringDeckWeapons(passengerUnit) {
    if (!passengerUnit || !Array.isArray(passengerUnit.weapons)) return [];
    return passengerUnit.weapons.filter((w) => {
      if (!w || w.phase !== 'shooting') return false;
      const isOneShot = (w.abilities || []).some((a) => String(a.id || '').toUpperCase() === 'ONE SHOT');
      return !isOneShot;
    });
  }

  /**
   * Lists all units from `catalog` eligible to embark in `transportUnit`, prioritizing strong ranged shooters for Firing Deck!
   */
  function getEligiblePassengersForTransport(codex, catalog, transportUnit) {
    const prof = getTransportProfile(codex, transportUnit);
    if (!prof || !Array.isArray(catalog)) return [];
    const out = [];
    for (const u of catalog) {
      const chk = canUnitEmbarkInTransport(transportUnit, u, codex);
      if (!chk.eligible) continue;
      const fdWeapons = getEligibleFiringDeckWeapons(u);
      out.push({
        unit: u,
        spacesPerModel: chk.spacesPerModel,
        fdSlotsPerWeapon: chk.fdSlotsPerWeapon,
        fdWeapons,
        hasRanged: fdWeapons.length > 0
      });
    }
    // Sort ranged shooters first (alphabetical within each group)
    out.sort((a, b) => {
      if (a.hasRanged !== b.hasRanged) return a.hasRanged ? -1 : 1;
      return a.unit.name.localeCompare(b.unit.name);
    });
    return out;
  }

  /**
   * Picks the best default Firing Deck ranged weapon for a passenger unit (preferring active non-pistol heavy/primary guns!).
   */
  function pickDefaultFiringDeckWeapon(passengerUnit) {
    const list = getEligibleFiringDeckWeapons(passengerUnit);
    if (!list.length) return null;
    const score = (w) => {
      let sc = 0;
      if (w.active) sc += 100;
      const isPistol = (w.abilities || []).some((a) => a.id === 'CLOSE-QUARTERS' || a.id === 'PISTOL');
      if (!isPistol) sc += 30;
      sc += (Number(w.S) || 0) * 3 + Math.abs(Number(w.AP) || 0) * 4 + avgDiceExpr(w.A) * 2 * avgDiceExpr(w.D);
      return sc;
    };
    return list.slice().sort((a, b) => score(b) - score(a))[0];
  }

  /**
   * Builds a live simulation-ready Transport unit with MIX-AND-MATCH embarked passenger units shooting via Official Rule 24.14 Firing Deck X!
   * `embarkedList`: [{ unit, models?, weaponId?, fdModels? }, ...]
   */
  function buildFiringDeckUnit(baseTransport, embarkedList, codex) {
    if (!baseTransport) return null;
    const clone = JSON.parse(JSON.stringify(baseTransport));
    // Strip any previously appended Firing Deck weapons first
    clone.weapons = (clone.weapons || []).filter((w) => !w.isFiringDeckWeapon);
    clone.baseName = clone.baseName || clone.name;

    const prof = getTransportProfile(codex, clone);
    const list = Array.isArray(embarkedList) ? embarkedList.filter((x) => x && x.unit) : [];
    const transportPts = Number(clone.pts) || 0;

    if (!prof || !list.length) {
      clone.embarkedPassengers = [];
      clone.firingDeckSummary = prof ? {
        fd: prof.fd || 0,
        cap: prof.cap || 0,
        usedSpaces: 0,
        usedFdSlots: 0,
        totalEmbarkedModels: 0,
        transportPts,
        passengersPts: 0,
        combinedPts: transportPts,
        valid: true,
        issues: [],
        passengers: []
      } : null;
      return clone;
    }

    const cap = Number(prof.cap) || 0;
    const fdMax = Number(prof.fd) || 0;
    let usedSpaces = 0;
    let usedFdSlots = 0;
    let totalEmbarkedModels = 0;
    let passengersPts = 0;
    const issues = [];
    const passengersOut = [];

    for (let idx = 0; idx < list.length; idx++) {
      const item = list[idx];
      const pUnit = item.unit;
      const chk = canUnitEmbarkInTransport(clone, pUnit, codex);
      const pModels = Math.max(1, Math.min(30, Math.round(Number(item.models) || pUnit.models || 1)));
      const spacesUsed = pModels * chk.spacesPerModel;
      usedSpaces += spacesUsed;
      totalEmbarkedModels += pModels;

      // Estimate passenger unit points proportionally if scaled from base size (or lookup cost tier!)
      let pPts = Number(pUnit.pts) || 0;
      if (codex && codex.COST_TIERS) {
        const tk = `${String(pUnit.faction || '').toLowerCase()}|${normEnhUnitName(pUnit.name)}`;
        const tiers = codex.COST_TIERS[tk] || (ENH_SM_CHAPTERS.has(pUnit.faction) ? codex.COST_TIERS[`space marines|${normEnhUnitName(pUnit.name)}`] : null);
        if (tiers && tiers.length) {
          const exactT = tiers.find((t) => t.models === pModels);
          if (exactT) pPts = exactT.pts;
          else pPts = Math.round((tiers[0].pts / Math.max(1, tiers[0].models)) * pModels);
        } else if (pUnit.models && pModels !== pUnit.models) {
          pPts = Math.round((pPts / Math.max(1, pUnit.models)) * pModels);
        }
      }
      passengersPts += pPts;

      if (!chk.eligible) {
        issues.push(`${pUnit.name} cannot legally embark in ${clone.baseName}: ${chk.reason}`);
      }

      const fdWeapons = getEligibleFiringDeckWeapons(pUnit);
      const chosenWeapon = (item.weaponId && fdWeapons.find((w) => w.id === item.weaponId))
        || pickDefaultFiringDeckWeapon(pUnit);

      // Compute how many models from this embarked unit fire through Firing Deck (1 ranged weapon per selected model!)
      const remPorts = Math.max(0, fdMax - usedFdSlots);
      const maxModelsByPorts = Math.floor(remPorts / chk.fdSlotsPerWeapon);
      const desiredModels = item.fdModels !== undefined && item.fdModels !== null
        ? Math.max(0, Math.min(pModels, Math.round(Number(item.fdModels))))
        : Math.min(pModels, maxModelsByPorts);
      const actualFiringModels = (fdMax > 0 && chosenWeapon)
        ? Math.min(desiredModels, maxModelsByPorts)
        : 0;
      const slotsConsumed = actualFiringModels * chk.fdSlotsPerWeapon;
      usedFdSlots += slotsConsumed;

      if (fdMax > 0 && chosenWeapon && desiredModels > maxModelsByPorts) {
        issues.push(`${pUnit.name}: Requested ${desiredModels} firing models, but only ${maxModelsByPorts} Firing Deck ${fdMax} slot(s) remain.`);
      }

      if (actualFiringModels > 0 && chosenWeapon) {
        const wCopy = JSON.parse(JSON.stringify(chosenWeapon));
        wCopy.id = `fd-${idx}-${pUnit.id}-${chosenWeapon.id}`;
        wCopy.name = `${chosenWeapon.name} [FD: ${pUnit.name}]`;
        wCopy.count = actualFiringModels;
        wCopy._baseCount = actualFiringModels;
        wCopy.active = true;
        wCopy.isFiringDeckWeapon = true;
        wCopy.fromPassengerId = pUnit.id;
        wCopy.fromPassengerName = pUnit.name;
        wCopy.fdSlotCost = chk.fdSlotsPerWeapon;
        delete wCopy.profileGroup; // Firing Deck selects one chosen weapon profile cleanly
        clone.weapons.push(wCopy);
      }

      passengersOut.push({
        slotKey: item.slotKey || `emb-${idx}`,
        unit: pUnit,
        models: pModels,
        spacesPerModel: chk.spacesPerModel,
        spacesUsed,
        fdSlotsPerWeapon: chk.fdSlotsPerWeapon,
        weaponId: chosenWeapon ? chosenWeapon.id : null,
        weaponName: chosenWeapon ? chosenWeapon.name : null,
        firingModels: actualFiringModels,
        slotsConsumed,
        pts: pPts,
        eligible: chk.eligible,
        reason: chk.reason
      });
    }

    if (cap > 0 && usedSpaces > cap) {
      issues.push(`Transport Capacity exceeded (${usedSpaces} / ${cap} spaces used) — reduce models or disembark a unit.`);
    }

    // Special Official 11th Ed Rule: Hunta Rig "Fully Loaded Butchery" (+2 A per embarked model, max +22 A, on Butcha Boyz!)
    if (prof.embarkAtkBonus && totalEmbarkedModels > 0) {
      const bonusA = Math.min(prof.embarkAtkBonus.max || 22, totalEmbarkedModels * (prof.embarkAtkBonus.perModel || 2));
      const targetW = clone.weapons.find((w) => !w.isFiringDeckWeapon && wargearNamesMatch(w.name, prof.embarkAtkBonus.weapon));
      if (targetW && bonusA > 0) {
        const baseA = parseInt(String(targetW.A), 10);
        if (Number.isFinite(baseA)) {
          targetW.A = String(baseA + bonusA);
          targetW.name = `${targetW.name} (+${bonusA}A Embarked)`;
        }
      }
    }

    clone.embarkedPassengers = passengersOut;
    clone.firingDeckSummary = {
      fd: fdMax,
      cap,
      usedSpaces,
      usedFdSlots,
      totalEmbarkedModels,
      transportPts,
      passengersPts,
      combinedPts: transportPts + passengersPts,
      valid: issues.length === 0,
      issues,
      passengers: passengersOut
    };
    return clone;
  }

  // =========================================================================
  // 13. 1-CLICK CANONICAL WARHAMMER 40K TARGET BENCHMARK MATRIX
  // =========================================================================
  const BENCHMARK_TARGETS = [
    {
      id: 'bench-geq', code: 'GEQ', label: 'Guardsmen / Horde',
      subtitle: '10× T3 · Sv 5+ · 1W', faction: 'Astra Militarum', pts: 65, models: 10,
      stats: { M: '6"', T: 3, Sv: 5, Inv: null, W: 1, Ld: '7+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE'], abilities: [], weapons: []
    },
    {
      id: 'bench-meq', code: 'MEQ', label: 'Space Marines',
      subtitle: '10× T4 · Sv 3+ · 2W', faction: 'Space Marines', pts: 160, models: 10,
      stats: { M: '6"', T: 4, Sv: 3, Inv: null, W: 2, Ld: '6+', OC: 2 },
      keywords: ['INFANTRY', 'BATTLELINE'], abilities: [], weapons: []
    },
    {
      id: 'bench-teq', code: 'TEQ', label: 'Terminators',
      subtitle: '5× T5 · Sv 2+/4++ · 3W', faction: 'Space Marines', pts: 170, models: 5,
      stats: { M: '5"', T: 5, Sv: 2, Inv: 4, W: 3, Ld: '6+', OC: 1 },
      keywords: ['INFANTRY', 'TERMINATOR'], abilities: [], weapons: []
    },
    {
      id: 'bench-cust', code: 'ELITE', label: 'Custodes / Gravis',
      subtitle: '5× T6 · Sv 2+/4++ · 3W', faction: 'Adeptus Custodes', pts: 225, models: 5,
      stats: { M: '6"', T: 6, Sv: 2, Inv: 4, W: 3, Ld: '6+', OC: 2 },
      keywords: ['INFANTRY'], abilities: [], weapons: []
    },
    {
      id: 'bench-light-veh', code: 'TRANS', label: 'Light Vehicle / Rhino',
      subtitle: '1× T9 · Sv 3+ · 11W', faction: 'Space Marines', pts: 100, models: 1,
      stats: { M: '12"', T: 9, Sv: 3, Inv: null, W: 11, Ld: '6+', OC: 2 },
      keywords: ['VEHICLE', 'TRANSPORT'], abilities: [], weapons: []
    },
    {
      id: 'bench-tank', code: 'TANK', label: 'Heavy Battle Tank',
      subtitle: '1× T11 · Sv 2+ · 16W', faction: 'Astra Militarum', pts: 200, models: 1,
      stats: { M: '10"', T: 11, Sv: 2, Inv: null, W: 16, Ld: '7+', OC: 3 },
      keywords: ['VEHICLE'], abilities: [], weapons: []
    },
    {
      id: 'bench-knight', code: 'KNIGHT', label: 'Titanic Knight',
      subtitle: '1× T12 · Sv 3+/5++ · 26W', faction: 'Imperial Knights', pts: 400, models: 1,
      stats: { M: '10"', T: 12, Sv: 3, Inv: 5, W: 26, Ld: '6+', OC: 10 },
      keywords: ['VEHICLE', 'TITANIC', 'WALKER'], abilities: [], weapons: []
    }
  ];

  function runTargetBenchmark(config) {
    const {
      attacker,
      mode = 'both', // 'shooting' | 'fighting' | 'both'
      options = {},
      trials = 2500,
      seed = 40900,
      defenderConditions = {}
    } = config || {};
    const simMode = (mode === 'shooting' || mode === 'fighting') ? mode : 'both';
    const atkPts = Math.max(1, Number(attacker && attacker.pts) || 100);
    return BENCHMARK_TARGETS.map((tgt, idx) => {
      const totalHp = tgt.models * tgt.stats.W;
      const localOpts = {
        combatDistance: options.combatDistance != null ? options.combatDistance : null,
        attacker: { ...(options.attacker || {}) },
        defender: {
          models: tgt.models,
          inCover: Boolean(defenderConditions.inCover),
          stealth: Boolean(defenderConditions.stealth),
          armorOfContempt: Boolean(defenderConditions.armorOfContempt),
          fnp: defenderConditions.fnp || null
        },
        charge: { enabled: false, distance: 7, reroll: false }
      };
      const sim = simulateCombat({
        attacker,
        defender: tgt,
        mode: simMode,
        options: localOpts,
        trials,
        seed: seed + idx * 131
      });
      const meanDmg = sim.summary.meanDmg || 0;
      const meanSlain = sim.summary.meanSlain || 0;
      const dmgPct = Math.min(100, (meanDmg / Math.max(1, totalHp)) * 100);
      const ptsValue = tgt.models > 1
        ? (meanSlain / tgt.models) * tgt.pts
        : (dmgPct / 100) * tgt.pts;
      return {
        target: tgt,
        totalHp,
        meanDmg,
        meanSlain,
        wipeProb: sim.summary.wipeProb || 0,
        halfProb: sim.summary.belowHalfProb || 0,
        dmgPct,
        ptsValue,
        efficiency: ptsValue / atkPts
      };
    });
  }

  // =========================================================================
  // 13B. REVERSE DURABILITY / SURVIVAL MATRIX (1 DEFENDER VS 12 META THREATS)
  // =========================================================================
  const DEFENSIVE_THREATS = [
    {
      id: 'threat-horde-shoot', code: 'HORDE', label: '20× Lasgun / Shoota Horde',
      subtitle: '40A · BS4+ · S3 · AP0 · D1', phase: 'shooting', faction: 'Astra Militarum', pts: 130, models: 20, testUnitId: 'am-cadian-shock',
      keywords: ['INFANTRY', 'BATTLELINE'], abilities: [],
      weapons: [{ id: 'th-las', name: 'Massed Lasfire', phase: 'shooting', range: '24"', A: '2', skill: 4, S: 3, AP: 0, D: '1', count: 20, active: true, abilities: [] }]
    },
    {
      id: 'threat-bolter', code: 'BOLTER', label: '10× Intercessors (Bolters)',
      subtitle: '20A · BS3+ · S4 · AP-1 · D1', phase: 'shooting', faction: 'Space Marines', pts: 160, models: 10, testUnitId: 'sm-intercessor-squad',
      keywords: ['INFANTRY', 'BATTLELINE'], abilities: [],
      weapons: [{ id: 'th-br', name: 'Bolt Rifle Volley', phase: 'shooting', range: '24"', A: '2', skill: 3, S: 4, AP: -1, D: '1', count: 10, active: true, abilities: [{ id: 'ASSAULT' }] }]
    },
    {
      id: 'threat-torrent', code: 'FLAMER', label: '10× Infernus Flamer Overwatch',
      subtitle: '10D6 · Torrent · S5 · AP0 · D1 [IC]', phase: 'shooting', faction: 'Space Marines', pts: 180, models: 10, testUnitId: 'space--infernus-squad',
      keywords: ['INFANTRY'], abilities: [],
      weapons: [{ id: 'th-flm', name: 'Pyreblasters', phase: 'shooting', range: '12"', A: 'D6', skill: null, S: 5, AP: 0, D: '1', count: 10, active: true, abilities: [{ id: 'TORRENT' }, { id: 'IGNORES COVER' }] }]
    },
    {
      id: 'threat-indirect', code: 'ARTY', label: 'Artillery / Indirect Barrage',
      subtitle: '2D6+6 · BS4+ · S8 · AP-1 · D2 [BLAST, IND]', phase: 'shooting', faction: 'Astra Militarum', pts: 160, models: 1, testUnitId: 'astra--basilisk',
      keywords: ['VEHICLE'], abilities: [],
      weapons: [{ id: 'th-art', name: 'Siege Earthshaker', phase: 'shooting', range: '120"', A: '2D6+6', skill: 4, S: 8, AP: -1, D: '2', count: 1, active: true, abilities: [{ id: 'BLAST', value: 1 }, { id: 'INDIRECT FIRE' }] }]
    },
    {
      id: 'threat-plasma', code: 'PLASMA', label: '10× Hellblasters (Overcharge)',
      subtitle: '20A · BS3+ · S8 · AP-3 · D2 [HAZ]', phase: 'shooting', faction: 'Space Marines', pts: 230, models: 10, testUnitId: 'sm-hellblasters',
      keywords: ['INFANTRY'], abilities: [],
      weapons: [{ id: 'th-pls', name: 'Plasma Incinerators', phase: 'shooting', range: '24"', A: '2', skill: 3, S: 8, AP: -3, D: '2', count: 10, active: true, abilities: [{ id: 'HAZARDOUS' }] }]
    },
    {
      id: 'threat-devwounds', code: 'DEV-W', label: '10× Sternguard Dev-Wounds Brick',
      subtitle: '30A · BS3+ · S4 · AP-1 · D1 [DEV, RF1]', phase: 'shooting', faction: 'Space Marines', pts: 200, models: 10, testUnitId: 'space--sternguard-veteran-squad',
      keywords: ['INFANTRY'], abilities: [],
      weapons: [{ id: 'th-stg', name: 'Sternguard Bolt Rifles', phase: 'shooting', range: '24"', A: '2', skill: 3, S: 4, AP: -1, D: '1', count: 10, active: true, abilities: [{ id: 'DEVASTATING WOUNDS' }, { id: 'RAPID FIRE', value: 1 }] }]
    },
    {
      id: 'threat-melta', code: 'MELTA', label: '6× Eradicators (Half-Range Melta)',
      subtitle: '8A · BS3+ · S9 · AP-4 · D6 [MELTA 2]', phase: 'shooting', faction: 'Space Marines', pts: 200, models: 6, testUnitId: 'sm-eradicator-squad',
      keywords: ['INFANTRY'], abilities: [],
      weapons: [{ id: 'th-mlt', name: 'Melta Rifles & Multi-Melta', phase: 'shooting', range: '18"', A: '8', skill: 3, S: 9, AP: -4, D: 'D6', count: 1, active: true, abilities: [{ id: 'MELTA', value: 2 }] }]
    },
    {
      id: 'threat-lascannon', code: 'AT-LAS', label: 'Heavy Anti-Tank Lascannons',
      subtitle: '4A · BS3+ · S12 · AP-3 · D6+1 [TWIN]', phase: 'shooting', faction: 'Space Marines', pts: 150, models: 1, testUnitId: 'sm-ballistus-dreadnought',
      keywords: ['VEHICLE', 'WALKER'], abilities: [],
      weapons: [{ id: 'th-las2', name: 'Godhammer Lascannons', phase: 'shooting', range: '48"', A: '4', skill: 3, S: 12, AP: -3, D: 'D6+1', count: 1, active: true, abilities: [{ id: 'TWIN-LINKED' }] }]
    },
    {
      id: 'threat-haywire', code: 'HAYWIRE', label: 'Anti-Vehicle Haywire Volley',
      subtitle: '12A · BS3+ · S4 · AP-1 · D3 [ANTI-VEH 4+, DEV]', phase: 'shooting', faction: 'Drukhari', pts: 140, models: 5, testUnitId: 'drukha-scourges-with-heavy-weapons',
      keywords: ['INFANTRY'], abilities: [],
      weapons: [{ id: 'th-hay', name: 'Haywire Blasters', phase: 'shooting', range: '24"', A: '12', skill: 3, S: 4, AP: -1, D: '3', count: 1, active: true, abilities: [{ id: 'ANTI', keyword: 'VEHICLE', value: 4 }, { id: 'DEVASTATING WOUNDS' }] }]
    },
    {
      id: 'threat-sniper', code: 'SNIPER', label: 'Precision Character Snipers',
      subtitle: '4A · BS2+ · S7 · AP-2 · D3 [PREC, DEV]', phase: 'shooting', faction: 'Space Marines', pts: 140, models: 3, testUnitId: 'space--eliminator-squad',
      keywords: ['INFANTRY'], abilities: [],
      weapons: [{ id: 'th-snp', name: 'Executioner Sniper Rifles', phase: 'shooting', range: '36"', A: '4', skill: 2, S: 7, AP: -2, D: '3', count: 1, active: true, abilities: [{ id: 'PRECISION' }, { id: 'DEVASTATING WOUNDS' }] }]
    },
    {
      id: 'threat-melee-elite', code: 'MELEE', label: '5× Elite Custodes Charge',
      subtitle: '25A · WS2+ · S7 · AP-2 · D2 [SUST 1]', phase: 'fighting', faction: 'Adeptus Custodes', pts: 225, models: 5, testUnitId: 'custodes-guard',
      keywords: ['INFANTRY'], abilities: [],
      weapons: [{ id: 'th-spr', name: 'Guardian Spears', phase: 'fighting', range: 'Melee', A: '5', skill: 2, S: 7, AP: -2, D: '2', count: 5, active: true, abilities: [{ id: 'SUSTAINED HITS', value: 1 }] }]
    },
    {
      id: 'threat-primarch', code: 'PRIMARCH', label: 'Primarch / Angron Melee Blender',
      subtitle: '8A · WS2+ · S16 · AP-4 · D6+2 [SUST 1]', phase: 'fighting', faction: 'World Eaters', pts: 415, models: 1, testUnitId: 'we-angron',
      keywords: ['MONSTER', 'CHARACTER', 'EPIC HERO'], abilities: [],
      weapons: [{ id: 'th-ang', name: 'Samni\'arius & Spinegrinder', phase: 'fighting', range: 'Melee', A: '8', skill: 2, S: 16, AP: -4, D: 'D6+2', count: 1, active: true, abilities: [{ id: 'SUSTAINED HITS', value: 1 }] }]
    }
  ];

  function runDurabilityMatrix(config) {
    const {
      defender,
      defenderOptions = {},
      trials = 1600,
      seed = 41500
    } = config || {};
    if (!defender) return { defenderPts: 0, startModels: 1, totalHp: 1, startOc: 0, avgSurvivalProb: 0, threatsWiping: 0, rows: [] };
    const bgModels = Math.max(1, Math.min(30, Number(defenderOptions.models || defender.models) || 1));
    const perW = Math.max(1, Number(defender.stats && defender.stats.W) || 1);
    const perOc = Math.max(0, Number(defender.stats && defender.stats.OC) || 0);
    const attLeaders = Array.isArray(defender.attachedLeaders) ? defender.attachedLeaders : [];
    const leaderModels = attLeaders.reduce((s, l) => s + Math.max(1, Number(l && l.models) || 1), 0);
    const leaderHp = attLeaders.reduce((s, l) => s + Math.max(1, Number(l && l.models) || 1) * Math.max(1, Number(l && l.stats && l.stats.W) || 1), 0);
    const leaderOc = attLeaders.reduce((s, l) => s + Math.max(1, Number(l && l.models) || 1) * Math.max(0, Number(l && l.stats && l.stats.OC) || 0), 0);
    const startModels = bgModels + leaderModels;
    const totalHp = bgModels * perW + leaderHp;
    const startOc = bgModels * perOc + leaderOc;
    const avgOcPerModel = startModels > 0 ? (startOc / startModels) : perOc;
    const defPts = Math.max(1, Number(defender.pts) || 100);

    const rows = DEFENSIVE_THREATS.map((threat, idx) => {
      const simMode = threat.phase === 'fighting' ? 'fighting' : 'shooting';
      const atkOpts = {
        withinHalfRange: threat.id === 'threat-melta' || threat.id === 'threat-devwounds',
        charged: simMode === 'fighting',
        indirectFire: threat.id === 'threat-indirect',
        indirectSpotted: threat.id === 'threat-indirect'
      };
      const baseDefOpts = { ...defenderOptions, models: bgModels };
      const sim = simulateCombat({
        attacker: threat,
        defender,
        mode: simMode,
        options: { attacker: atkOpts, defender: baseDefOpts, charge: { enabled: false, distance: 7, reroll: false } },
        trials,
        seed: seed + idx * 149
      });
      const meanDmg = Number(sim && sim.summary && sim.summary.meanDmg) || 0;
      const meanSlain = Number(sim && sim.summary && sim.summary.meanSlain) || 0;
      const wipeProb = Number(sim && sim.summary && sim.summary.wipeProb) || 0;
      const survivalProb = Math.max(0, 1 - wipeProb);
      const survModels = Math.max(0, startModels - meanSlain);
      const remOc = survModels * avgOcPerModel;
      const dmgPct = Math.min(100, (meanDmg / Math.max(1, totalHp)) * 100);
      const ptsLost = startModels > 1 ? (meanSlain / startModels) * defPts : (dmgPct / 100) * defPts;

      // Recommend best defensive 1-CP lever not already active on the defender
      const levers = [];
      if (simMode === 'shooting' && !baseDefOpts.inCover && !baseDefOpts.stealth) {
        levers.push({ label: 'Cover (BS -1)', patch: { inCover: true } });
      }
      if (simMode === 'shooting' && !baseDefOpts.stealth) {
        levers.push({ label: 'Smokescreen (Stealth)', patch: { stealth: true } });
      }
      if (!baseDefOpts.armorOfContempt) {
        levers.push({ label: 'AoC (-1 AP)', patch: { armorOfContempt: true } });
      }
      if (!baseDefOpts.minusOneToWound) {
        levers.push({ label: '-1 to Wound', patch: { minusOneToWound: true } });
      }
      if (!baseDefOpts.fnp || Number(baseDefOpts.fnp) > 5) {
        levers.push({ label: '5+++ FNP', patch: { fnp: 5 } });
      }
      if (baseDefOpts.damageMod !== 'minus1' && baseDefOpts.damageMod !== 'half') {
        levers.push({ label: '-1 Damage', patch: { damageMod: 'minus1' } });
      }

      let bestStrat = { label: 'Already Maxed', ptsSaved: 0, dmgSaved: 0 };
      if (meanDmg > 0.25 && levers.length) {
        for (let li = 0; li < levers.length; li++) {
          const lv = levers[li];
          const lvSim = simulateCombat({
            attacker: threat,
            defender,
            mode: simMode,
            options: { attacker: atkOpts, defender: { ...baseDefOpts, ...lv.patch }, charge: { enabled: false, distance: 7, reroll: false } },
            trials: Math.min(700, trials),
            seed: seed + idx * 149 // paired seed for low-variance delta!
          });
          const lvDmg = Number(lvSim && lvSim.summary && lvSim.summary.meanDmg) || 0;
          const lvSlain = Number(lvSim && lvSim.summary && lvSim.summary.meanSlain) || 0;
          const lvPtsLost = startModels > 1 ? (lvSlain / startModels) * defPts : (Math.min(1, lvDmg / Math.max(1, totalHp)) * defPts);
          const ptsSaved = Math.max(0, ptsLost - lvPtsLost);
          const dmgSaved = Math.max(0, meanDmg - lvDmg);
          if (ptsSaved > bestStrat.ptsSaved + 0.4) {
            bestStrat = { label: lv.label, ptsSaved, dmgSaved };
          }
        }
      }

      return {
        threat,
        simMode,
        totalHp,
        meanDmg,
        meanSlain,
        survModels,
        remOc,
        wipeProb,
        survivalProb,
        dmgPct,
        ptsLost,
        threatEff: ptsLost / Math.max(1, threat.pts),
        bestStrat
      };
    });

    const avgSurvivalProb = rows.reduce((s, r) => s + r.survivalProb, 0) / Math.max(1, rows.length);
    const threatsWiping = rows.filter((r) => r.wipeProb >= 0.5).length;
    const avgRemOc = rows.reduce((s, r) => s + r.remOc, 0) / Math.max(1, rows.length);
    return {
      defenderPts: defPts,
      startModels,
      totalHp,
      startOc,
      avgSurvivalProb,
      avgRemOc,
      threatsWiping,
      rows
    };
  }

  // =========================================================================
  // 14. FOCUS FIRE (MULTI-UNIT COMBINED VOLLEY INTO ONE TARGET)
  // =========================================================================
  function simulateFocusFire(config) {
    const {
      attackers = [],
      attackerOptions = [],
      defender,
      defenderOptions = {},
      mode = 'shooting', // 'shooting' | 'fighting' | 'both'
      combatDistance = null,
      trials = 10000,
      seed = 40200
    } = config || {};

    const validAttackers = (attackers || []).filter(Boolean);
    if (!validAttackers.length || !defender) return null;

    const simMode = (mode === 'shooting' || mode === 'fighting') ? mode : 'both';
    const rng = createRng(seed);
    const defOpts = { ...(defenderOptions || {}) };
    const effDefStart = computeEffectiveDefender(defender, simMode === 'fighting' ? 'fighting' : 'shooting', defOpts);
    const startBodyModels = effDefStart.models;
    const startLeaderModels = effDefStart.leaderModels || 0;
    const startModels = startBodyModels + startLeaderModels;
    const startW = effDefStart.W;
    const startHpFirst = effDefStart.woundedFirstModelHp;
    const bodyMaxHp = (startBodyModels - 1) * startW + startHpFirst;
    const leaderTotalMaxHp = effDefStart.leaderTotalHp || 0;
    const maxTotalHp = bodyMaxHp + leaderTotalMaxHp;
    const halfThreshold = Math.floor(startModels / 2);

    // Precompute per-attacker weapon lists & model-count bucket caches for [BLAST]/[CLEAVE]
    // Also precompute bodyguardDead=true caches when target is an Attached Unit so if Attacker #1 wipes
    // the Bodyguard, subsequent attackers roll against the surviving Leader's own Toughness / Save / Invuln!
    const deadBgDefOpts = effDefStart.hasLeader ? { ...defOpts, bodyguardDead: true, leaderAlive: true } : null;
    const prepared = validAttackers.map((atk, idx) => {
      const aOpts = { ...(attackerOptions[idx] || {}) };
      const shootW = (simMode === 'shooting' || simMode === 'both') ? getActiveWeaponsForPhase(atk, 'shooting') : [];
      const fightW = (simMode === 'fighting' || simMode === 'both') ? getActiveWeaponsForPhase(atk, 'fighting') : [];
      const shootCache = new Map();
      const fightCache = new Map();
      const shootDeadBgCache = deadBgDefOpts ? new Map() : null;
      const fightDeadBgCache = deadBgDefOpts ? new Map() : null;
      for (let m = 1; m <= startModels; m++) {
        const b = Math.floor(m / 5);
        if (shootW.length && !shootCache.has(b)) {
          shootCache.set(b, shootW.map((w) => computeEffectiveWeapon(w, atk, defender, 'shooting', m, {
            combatDistance,
            attacker: aOpts,
            defender: defOpts
          })));
          if (shootDeadBgCache) {
            shootDeadBgCache.set(b, shootW.map((w) => computeEffectiveWeapon(w, atk, defender, 'shooting', m, {
              combatDistance,
              attacker: aOpts,
              defender: deadBgDefOpts
            })));
          }
        }
        if (fightW.length && !fightCache.has(b)) {
          fightCache.set(b, fightW.map((w) => computeEffectiveWeapon(w, atk, defender, 'fighting', m, {
            combatDistance: null,
            attacker: aOpts,
            defender: defOpts
          })));
          if (fightDeadBgCache) {
            fightDeadBgCache.set(b, fightW.map((w) => computeEffectiveWeapon(w, atk, defender, 'fighting', m, {
              combatDistance: null,
              attacker: aOpts,
              defender: deadBgDefOpts
            })));
          }
        }
      }
      const atkModels = Math.max(1, Number(aOpts.models !== undefined ? aOpts.models : atk.models) || 1);
      const atkLdrModels = Array.isArray(atk.attachedLeaders)
        ? atk.attachedLeaders.reduce((s, c) => s + Math.max(1, Number(c && c.models) || 1), 0)
        : (atk.attachedLeader ? Math.max(1, Number(atk.attachedLeader.models) || 1) : 0);
      const atkMaxW = Math.max(1, Number(atk.stats && atk.stats.W) || 1);
      return {
        unit: atk,
        opts: aOpts,
        shootW,
        fightW,
        shootCache,
        fightCache,
        shootDeadBgCache,
        fightDeadBgCache,
        didCharge: aOpts.charged !== false,
        useGren: hasStratFlag(aOpts, 'useGrenades', 'useGrenades', atk),
        useTs: hasStratFlag(aOpts, 'useTankShock', 'useTankShock', atk),
        chargeMws: getActiveChargeMortalAbilities(atk, aOpts),
        chargeSelfState: { survivingModels: atkModels, leaderModels: atkLdrModels, woundedModelHp: atkMaxW, maxW: atkMaxW }
      };
    });

    const perUnitAcc = prepared.map(() => ({ sumDmg: 0, sumSlain: 0, soloWipeCount: 0, finishWipeCount: 0 }));
    let sumTotalDmg = 0;
    let sumTotalSlain = 0;
    let combinedWipeCount = 0;
    let belowHalfCount = 0;
    const dmgCounts = new Int32Array(maxTotalHp + 1);
    const slainCounts = new Int32Array(startModels + 1);

    for (let t = 0; t < trials; t++) {
      const state = createUnitCombatState(effDefStart, true);
      let trialDmg = 0;
      let trialSlain = 0;

      for (let ai = 0; ai < prepared.length; ai++) {
        const aliveBefore = state.survivingModels + (state.leaderModels || 0);
        if (aliveBefore <= 0) break;

        const p = prepared[ai];
        let uDmg = 0;
        let uSlain = 0;

        if ((simMode === 'shooting' || simMode === 'both') && p.useGren) {
          let gMw = 0;
          for (let g = 0; g < 6; g++) if (rollD(6, rng) >= 4) gMw++;
          if (gMw > 0) {
            const gr = applyMortalWoundsToState(gMw, state, effDefStart, rng, false);
            uDmg += gr.totalDamageApplied;
            uSlain += gr.modelsSlainNow;
          }
        }

        const cpShoot = { atkUsed: false, defUsed: false };
        if (p.shootW.length) {
          const aliveNow = state.survivingModels + (state.leaderModels || 0);
          if (aliveNow > 0) {
            const bgDead = Boolean(p.shootDeadBgCache && state.survivingModels <= 0 && (state.leaderModels || 0) > 0);
            const effList = (bgDead ? p.shootDeadBgCache : p.shootCache).get(Math.floor(aliveNow / 5)) || [];
            for (let wi = 0; wi < effList.length; wi++) {
              if (state.survivingModels + (state.leaderModels || 0) <= 0) break;
              const r = resolveWeaponInstance(effList[wi], state, rng, false, cpShoot);
              uDmg += r.damageDealt;
              uSlain += r.modelsSlain;
            }
          }
        }

        if ((simMode === 'fighting' || simMode === 'both') && p.didCharge && p.useTs && (state.survivingModels + (state.leaderModels || 0)) > 0) {
          const tsDice = Math.max(1, Number(p.unit.stats && p.unit.stats.T) || 8);
          let tsMw = 0;
          for (let g = 0; g < tsDice; g++) if (rollD(6, rng) >= 5) tsMw++;
          tsMw = Math.min(6, tsMw);
          if (tsMw > 0) {
            const tr = applyMortalWoundsToState(tsMw, state, effDefStart, rng, false);
            uDmg += tr.totalDamageApplied;
            uSlain += tr.modelsSlainNow;
          }
        }
        if ((simMode === 'fighting' || simMode === 'both') && p.didCharge && p.chargeMws.length > 0 && (state.survivingModels + (state.leaderModels || 0)) > 0) {
          for (let ci = 0; ci < p.chargeMws.length; ci++) {
            if (state.survivingModels + (state.leaderModels || 0) <= 0) break;
            const r = rollSingleChargeMortalSpec(p.chargeMws[ci].spec, p.unit, p.chargeSelfState, rng);
            if (r.mw > 0) {
              const cmr = applyMortalWoundsToState(r.mw, state, effDefStart, rng, false);
              uDmg += cmr.totalDamageApplied;
              uSlain += cmr.modelsSlainNow;
            }
          }
        }

        const cpFight = { atkUsed: false, defUsed: false };
        if (p.fightW.length) {
          const aliveNow = state.survivingModels + (state.leaderModels || 0);
          if (aliveNow > 0) {
            const bgDead = Boolean(p.fightDeadBgCache && state.survivingModels <= 0 && (state.leaderModels || 0) > 0);
            const effList = (bgDead ? p.fightDeadBgCache : p.fightCache).get(Math.floor(aliveNow / 5)) || [];
            for (let wi = 0; wi < effList.length; wi++) {
              if (state.survivingModels + (state.leaderModels || 0) <= 0) break;
              const r = resolveWeaponInstance(effList[wi], state, rng, false, cpFight);
              uDmg += r.damageDealt;
              uSlain += r.modelsSlain;
            }
          }
        }

        perUnitAcc[ai].sumDmg += uDmg;
        perUnitAcc[ai].sumSlain += uSlain;
        const aliveAfter = state.survivingModels + (state.leaderModels || 0);
        if (aliveBefore > 0 && aliveAfter <= 0) {
          if (ai === 0) perUnitAcc[ai].soloWipeCount++;
          perUnitAcc[ai].finishWipeCount++;
        }
        trialDmg += uDmg;
        trialSlain += uSlain;
      }

      const remModels = state.survivingModels + (state.leaderModels || 0);
      if (remModels <= 0) combinedWipeCount++;
      if (remModels < startModels / 2 || (startModels === 1 && state.woundedModelHp < startW / 2)) belowHalfCount++;
      sumTotalDmg += trialDmg;
      sumTotalSlain += trialSlain;
      dmgCounts[Math.min(maxTotalHp, trialDmg)]++;
      slainCounts[Math.min(startModels, trialSlain)]++;
    }

    const totalAtkPts = validAttackers.reduce((s, u) => s + (Number(u.pts) || 0), 0);
    const defPts = Number(defender.pts) || 0;
    const meanDmg = sumTotalDmg / trials;
    const meanSlain = sumTotalSlain / trials;
    const wipeProb = combinedWipeCount / trials;

    return {
      mode: simMode,
      trials,
      startModels,
      maxTotalHp,
      totalAtkPts,
      defPts,
      attackers: prepared.map((p, idx) => ({
        id: p.unit.id,
        name: p.unit.name,
        faction: p.unit.faction,
        models: p.unit.models,
        pts: Number(p.unit.pts) || 0,
        meanDmg: perUnitAcc[idx].sumDmg / trials,
        meanSlain: perUnitAcc[idx].sumSlain / trials,
        soloWipeProb: perUnitAcc[idx].soloWipeCount / trials,
        finishWipeProb: perUnitAcc[idx].finishWipeCount / trials
      })),
      combined: {
        meanDmg,
        meanSlain,
        dmgPct: Math.min(100, (meanDmg / Math.max(1, maxTotalHp)) * 100),
        wipeProb,
        belowHalfProb: belowHalfCount / trials,
        ptsKilled: startModels > 1 ? (meanSlain / startModels) * defPts : (Math.min(1, meanDmg / Math.max(1, maxTotalHp)) * defPts)
      },
      distributions: {
        damage: Array.from(dmgCounts, (c) => c / trials),
        slain: Array.from(slainCounts, (c) => c / trials)
      }
    };
  }

  // =========================================================================
  // EXACT 2D6 CHARGE & 9" DEEP STRIKE PROBABILITY TABLE (v2.1.0)
  // =========================================================================
  function computeChargeOddsTable(opts) {
    const mod = Math.max(-2, Math.min(3, Math.round(Number(opts && opts.modifier) || 0)));
    const reroll = Boolean(opts && opts.reroll);
    const roll3DropLowest = Boolean(opts && opts.roll3DropLowest);
    const rows = [];

    // Precompute exact PMF of raw dice sum (2..12)
    const pmf = new Array(13).fill(0);
    if (roll3DropLowest) {
      const total = 216;
      for (let a = 1; a <= 6; a++) {
        for (let b = 1; b <= 6; b++) {
          for (let c = 1; c <= 6; c++) {
            const sum = a + b + c - Math.min(a, b, c);
            pmf[sum] += 1 / total;
          }
        }
      }
    } else {
      const total = 36;
      for (let a = 1; a <= 6; a++) {
        for (let b = 1; b <= 6; b++) {
          pmf[a + b] += 1 / total;
        }
      }
    }

    for (let dist = 4; dist <= 12; dist++) {
      const neededRaw = dist - mod;
      let pBase = 0;
      if (neededRaw <= 2) pBase = 1;
      else if (neededRaw <= 12) {
        for (let s = neededRaw; s <= 12; s++) pBase += pmf[s];
      }
      const pReroll = 1 - Math.pow(1 - pBase, 2);
      rows.push({
        distance: dist,
        neededRaw,
        probBase: pBase,
        probReroll: pReroll,
        probActive: reroll ? pReroll : pBase,
        isDeepStrike: dist === 9
      });
    }
    return { modifier: mod, reroll, roll3DropLowest, rows };
  }

  // =========================================================================
  // WHOLE-ARMY LETHALITY, OC/WOUNDS & RESERVES AUDITOR (v3.0.0)
  // =========================================================================
  function auditArmyRoster(items, opts) {
    const o = opts || {};
    const battlePtsLimit = Math.max(500, Number(o.battlePtsLimit) || 2000);
    const mode = (o.mode === 'shooting' || o.mode === 'fighting') ? o.mode : 'both';
    const trials = Math.max(300, Math.min(2000, Number(o.trials) || 600));
    const list = (items || []).filter((it) => it && it.unit);

    let totalPts = 0;
    let totalModels = 0;
    let totalWounds = 0;
    let totalOC = 0;
    let deepStrikePts = 0;
    let deepStrikeUnits = 0;
    let actionMonkeyUnits = 0;
    let antiTankUnitCount = 0;

    // Accumulate whole-army mean damage across the 7 canonical targets
    const targetTotals = BENCHMARK_TARGETS.map((t) => ({
      target: t,
      shootDmg: 0,
      fightDmg: 0,
      totalDmg: 0,
      totalSlain: 0,
      avgWipeUnits: 0
    }));

    const unitBreakdowns = [];

    for (let idx = 0; idx < list.length; idx++) {
      const it = list[idx];
      const u = it.unit;
      const uPts = Math.max(0, Number(it.pts != null ? it.pts : u.pts) || 0);
      const uModels = Math.max(1, Number(u.models) || 1);
      const uW = Math.max(1, Number(u.stats && u.stats.W) || 1);
      const uOC = Math.max(0, Number(u.stats && u.stats.OC) || 0);
      const kws = new Set((u.keywords || []).map((k) => String(k).toUpperCase()));
      const coreAbs = (u.coreAbilities || []).map((a) => String(a).toLowerCase());

      totalPts += uPts;
      totalModels += uModels;
      totalWounds += uModels * uW + (u.attachedLeaders || []).reduce((s, l) => s + Math.max(1, Number(l && l.stats && l.stats.W) || 4), 0);
      totalOC += uModels * uOC;

      const hasDs = coreAbs.some((a) => a.includes('deep strike'));
      if (hasDs) {
        deepStrikePts += uPts;
        deepStrikeUnits += 1;
      }
      const isActionUnit = uPts > 0 && uPts <= 115 && (
        kws.has('INFANTRY') || kws.has('MOUNTED') || kws.has('BEASTS')
      ) && (
        coreAbs.some((a) => a.includes('infiltrators') || a.includes('scouts') || a.includes('deep strike') || a.includes('lone operative')) ||
        !kws.has('CHARACTER')
      );
      if (isActionUnit) actionMonkeyUnits += 1;

      const rowsBoth = runTargetBenchmark({
        attacker: u,
        mode,
        options: it.options || {},
        trials,
        seed: 51000 + idx * 31,
        defenderConditions: o.defenderConditions || {}
      });
      const rowsShoot = mode === 'both' ? runTargetBenchmark({
        attacker: u,
        mode: 'shooting',
        options: it.options || {},
        trials: Math.max(250, Math.floor(trials / 2)),
        seed: 52000 + idx * 31,
        defenderConditions: o.defenderConditions || {}
      }) : null;

      let bestEff = 0;
      let bestTargetCode = 'MEQ';
      let avgTankDmg = 0;
      let avgGeQMeqDmg = 0;

      for (let ti = 0; ti < rowsBoth.length; ti++) {
        const rb = rowsBoth[ti];
        const sDmg = mode === 'shooting' ? rb.meanDmg : (mode === 'fighting' ? 0 : (rowsShoot && rowsShoot[ti] ? rowsShoot[ti].meanDmg : 0));
        const fDmg = mode === 'fighting' ? rb.meanDmg : Math.max(0, rb.meanDmg - sDmg);
        targetTotals[ti].shootDmg += sDmg;
        targetTotals[ti].fightDmg += fDmg;
        targetTotals[ti].totalDmg += rb.meanDmg;
        targetTotals[ti].totalSlain += rb.meanSlain;
        targetTotals[ti].avgWipeUnits += rb.meanDmg / Math.max(1, rb.totalHp);
        if (rb.efficiency > bestEff) {
          bestEff = rb.efficiency;
          bestTargetCode = rb.target.code;
        }
        if (rb.target.id === 'bench-tank') avgTankDmg = rb.meanDmg;
        if (rb.target.id === 'bench-meq') avgGeQMeqDmg = rb.meanDmg;
      }

      if (avgTankDmg >= 4.5) antiTankUnitCount += 1;

      unitBreakdowns.push({
        id: u.id,
        name: u.name,
        models: uModels,
        pts: uPts,
        bestTargetCode,
        bestEfficiency: bestEff,
        tankDmg: avgTankDmg,
        meqDmg: avgGeQMeqDmg,
        hasDeepStrike: hasDs
      });
    }

    const scaleFactor = Math.max(0.5, battlePtsLimit / 2000);
    const byIdT = new Map(targetTotals.map((x) => [x.target.id, x]));
    const geqOut = (byIdT.get('bench-geq') || {}).totalDmg || 0;
    const meqOut = (byIdT.get('bench-meq') || {}).totalDmg || 0;
    const teqOut = (byIdT.get('bench-teq') || {}).totalDmg || 0;
    const custOut = (byIdT.get('bench-cust') || {}).totalDmg || 0;
    const tankOut = (byIdT.get('bench-tank') || {}).totalDmg || 0;
    const knightOut = (byIdT.get('bench-knight') || {}).totalDmg || 0;

    const gradeScore = (val, aThresh, bThresh, cThresh) => {
      if (val >= aThresh * scaleFactor) return { grade: 'A', status: 'strong', label: 'Strong' };
      if (val >= bThresh * scaleFactor) return { grade: 'B', status: 'good', label: 'Solid' };
      if (val >= cThresh * scaleFactor) return { grade: 'C', status: 'warn', label: 'Thin' };
      return { grade: 'D', status: 'weak', label: 'Gap' };
    };

    const pillars = {
      antiInfantry: { label: 'Anti-Horde / Infantry', scoreDmg: (geqOut + meqOut) / 2, ...gradeScore((geqOut + meqOut) / 2, 75, 48, 28) },
      antiElite: { label: 'Anti-Elite (TEQ / Custodes)', scoreDmg: (teqOut + custOut) / 2, ...gradeScore((teqOut + custOut) / 2, 42, 26, 15) },
      antiTank: { label: 'Anti-Armor (T12 Tank / Knight)', scoreDmg: (tankOut + knightOut) / 2, ...gradeScore((tankOut + knightOut) / 2, 28, 17, 10) }
    };

    const maxReservesPts = Math.floor(battlePtsLimit * 0.5);
    const maxStratReservesPts = Math.floor(battlePtsLimit * 0.25);
    const reservesOverCap = deepStrikePts > maxReservesPts;
    const warnings = [];
    const strengths = [];

    if (pillars.antiTank.status === 'weak' || pillars.antiTank.status === 'warn') {
      warnings.push(`Low Anti-Tank punch: your whole roster averages ${tankOut.toFixed(1)} W/turn into T12 2+ Tanks (${antiTankUnitCount} dedicated anti-tank unit${antiTankUnitCount === 1 ? '' : 's'}). Consider adding Lascannon / Melta / High-S melee threats.`);
    } else {
      strengths.push(`Strong Anti-Armor: ${tankOut.toFixed(1)} avg W/turn into T12 2+ Tanks (${knightOut.toFixed(1)} W/turn into Knights).`);
    }
    if (pillars.antiInfantry.status === 'weak') {
      warnings.push(`Low Anti-Horde volume: averages ${geqOut.toFixed(1)} W/turn vs T3 Infantry — swarms may bog you down.`);
    } else if (pillars.antiInfantry.status === 'strong') {
      strengths.push(`High Anti-Infantry volume: ${geqOut.toFixed(1)} W/turn into GEQ & ${meqOut.toFixed(1)} W/turn into MEQ.`);
    }
    if (pillars.antiElite.status === 'strong') {
      strengths.push(`Strong Anti-Elite output: ${teqOut.toFixed(1)} W/turn into 2+/4++ Terminators.`);
    }
    if (reservesOverCap) {
      warnings.push(`Deep Strike units total ${deepStrikePts} pts (> 50% Matched Play Reserves cap of ${maxReservesPts} pts) — start at least ${deepStrikePts - maxReservesPts} pts on the table.`);
    }
    if (list.length >= 4 && actionMonkeyUnits < 2) {
      warnings.push(`Only ${actionMonkeyUnits} cheap mission/action unit (≤115 pts). Adding 1–2 fast/infiltrating scoring squads makes Tactical Secondaries much easier.`);
    } else if (actionMonkeyUnits >= 3) {
      strengths.push(`Great mission play: ${actionMonkeyUnits} affordable scoring/action units + ${totalOC} total OC.`);
    }

    const mvps = unitBreakdowns.slice().sort((a, b) => b.bestEfficiency - a.bestEfficiency).slice(0, 5);

    return {
      battlePtsLimit,
      mode,
      unitCount: list.length,
      totalPts,
      totalModels,
      totalWounds,
      totalOC,
      deepStrikePts,
      deepStrikeUnits,
      maxReservesPts,
      maxStratReservesPts,
      reservesOverCap,
      actionMonkeyUnits,
      antiTankUnitCount,
      pillars,
      targets: targetTotals,
      mvps,
      warnings,
      strengths
    };
  }

  // =========================================================================
  // PRE-GAME OPPONENT BRIEFING / GOTCHA CARD GENERATOR (v3.5.0)
  // =========================================================================
  function generateOpponentBriefing(items) {
    const list = (items || []).filter((it) => it && it.unit);
    const gotchas = {
      fightsFirst: [],
      infiltrators: [],
      scouts: [],
      deepStrike: [],
      loneOperative: [],
      stealth: [],
      deadlyDemise: [],
      fightOnDeath: [],
      shootOnDeath: [],
      overwatchTorrent: [],
      feelNoPain: [],
      regeneration: []
    };
    const threatTable = [];

    for (const it of list) {
      const u = it.unit;
      const lbl = `${u.models || 1}× ${u.name}`;
      const coreAbs = (u.coreAbilities || []).map((a) => String(a));
      const coreLow = coreAbs.map((a) => a.toLowerCase());
      const allAbText = (u.abilities || []).map((a) => `${a.name || ''} ${a.description || ''}`).join(' ').toLowerCase();

      if (coreLow.some((a) => a.includes('fights first')) || allAbText.includes('fights first')) gotchas.fightsFirst.push(lbl);
      if (coreLow.some((a) => a.includes('infiltrators'))) gotchas.infiltrators.push(lbl);
      const scoutTag = coreAbs.find((a) => /scouts/i.test(a));
      if (scoutTag) gotchas.scouts.push(`${lbl} (${scoutTag})`);
      if (coreLow.some((a) => a.includes('deep strike'))) gotchas.deepStrike.push(lbl);
      let loRange = getLoneOperativeRange(u);
      for (const ab of (u.abilities || [])) {
        if (ab && ab.defaultActive !== false && ab.effect && Number(ab.effect.loneOperativeRange) > loRange) {
          loRange = Number(ab.effect.loneOperativeRange);
        }
      }
      if (loRange > 0) gotchas.loneOperative.push(`${lbl} (${loRange}")`);
      if (coreLow.some((a) => a.includes('stealth'))) gotchas.stealth.push(lbl);
      const ddExpr = getDeadlyDemiseExpr(u);
      if (ddExpr) gotchas.deadlyDemise.push(`${lbl} (DD ${ddExpr})`);
      const fnpTag = coreAbs.find((a) => /feel no pain/i.test(a));
      if (fnpTag) gotchas.feelNoPain.push(`${lbl} (${fnpTag})`);
      if ((u.abilities || []).some((a) => a && a.effect && a.effect.fightOnDeathOn) || /fight on death|not fought this phase.*do not remove/i.test(allAbText)) {
        gotchas.fightOnDeath.push(lbl);
      }
      const sodAb = (u.abilities || []).find((a) => a && a.effect && a.effect.shootOnDeathOn);
      if (sodAb) {
        gotchas.shootOnDeath.push(`${lbl} (${sodAb.effect.shootOnDeathOn}+)`);
      }
      const regen = getBetweenRoundRegenInfo(u, { regenMode: 'auto' });
      if (regen) gotchas.regeneration.push(`${lbl} (${regen.label})`);

      const activeWeapons = (u.weapons || []).filter((w) => w && w.active && (Number(w.count) || 0) > 0);
      const torrentW = activeWeapons.filter((w) => w.phase === 'shooting' && (w.abilities || []).some((a) => String(a.id || a).toUpperCase() === 'TORRENT'));
      if (torrentW.length) {
        gotchas.overwatchTorrent.push(`${lbl}: ${torrentW.map((w) => `${w.count}× ${w.name} (${w.A} auto-hits, ${w.range})`).join(', ')}`);
      }

      const rawMoveStr = String((u.stats && u.stats.M) || '6').trim();
      const isImmobileUnit = rawMoveStr === '-' || rawMoveStr === '0' || rawMoveStr === '0"';
      const parsedMoveIn = parseInt(rawMoveStr.replace(/[^0-9]/g, ''), 10);
      const moveIn = isImmobileUnit ? 0 : (Number.isFinite(parsedMoveIn) && parsedMoveIn > 0 ? parsedMoveIn : 6);
      const maxGunIn = activeWeapons.filter((w) => w.phase === 'shooting').reduce((mx, w) => Math.max(mx, parseWeaponRangeInches(w.range)), 0);
      const hasAssault = activeWeapons.some((w) => w.phase === 'shooting' && (w.abilities || []).some((a) => String(a.id || a).toUpperCase() === 'ASSAULT'));
      threatTable.push({
        id: u.id,
        name: u.name,
        models: u.models || 1,
        pts: Number(it.pts != null ? it.pts : u.pts) || 0,
        moveIn,
        maxGunIn,
        shootThreatIn: maxGunIn > 0 ? moveIn + maxGunIn : 0,
        chargeThreatIn: moveIn > 0 ? moveIn + 12 : 0,
        hasAssault,
        inv: u.stats && u.stats.Inv ? `${u.stats.Inv}++` : '—',
        sv: u.stats && u.stats.Sv ? `${u.stats.Sv}+` : '—',
        oc: (Number(u.stats && u.stats.OC) || 0) * (Number(u.models) || 1)
      });
    }

    threatTable.sort((a, b) => b.shootThreatIn - a.shootThreatIn);
    const totalGotchaFlags = Object.values(gotchas).reduce((s, arr) => s + arr.length, 0);
    return { unitCount: list.length, totalGotchaFlags, gotchas, threatTable };
  }

  function formatOpponentBriefingText(briefing, meta) {
    const m = meta || {};
    const g = (briefing && briefing.gotchas) || {};
    const lines = [
      `🤝 PRE-GAME OPPONENT BRIEFING & GOTCHA CARD (11th Edition)`,
      `Army: ${m.armyName || 'My Army'} (${m.faction || 'Warhammer 40K'}${m.detachment ? ` — ${m.detachment}` : ''}) · ${m.totalPts || 0} pts`,
      ''
    ];
    const addSec = (emoji, title, arr) => {
      if (arr && arr.length) lines.push(`${emoji} ${title}: ${arr.join(' · ')}`);
    };
    addSec('⚡', 'Fights First', g.fightsFirst);
    addSec('☠️', 'Fight on Death', g.fightOnDeath);
    addSec('🔫', 'Shoot on Death', g.shootOnDeath);
    addSec('🎯', 'Infiltrators', g.infiltrators);
    addSec('🏃', 'Scouts Pre-Game Move', g.scouts);
    addSec('🛰️', 'Deep Strike Reserves', g.deepStrike);
    addSec('👁️', 'Lone Operative', g.loneOperative);
    addSec('💨', 'Stealth', g.stealth);
    addSec('🔥', 'Overwatch Torrent Auto-Hits', g.overwatchTorrent);
    addSec('💥', 'Deadly Demise Explosions', g.deadlyDemise);
    addSec('💚', 'Feel No Pain', g.feelNoPain);
    addSec('🔄', 'Regeneration / Reanimation', g.regeneration);
    if (briefing && briefing.threatTable && briefing.threatTable.length) {
      lines.push('', '📏 Unit Threat Ranges (Move / Shoot Threat / Max Charge):');
      for (const r of briefing.threatTable) {
        lines.push(`  • ${r.models}× ${r.name}: M ${r.moveIn}" · Shoot ${r.shootThreatIn ? `${r.shootThreatIn}"` : 'Melee'} · Max Charge ${r.chargeThreatIn}" · Sv ${r.sv} / Inv ${r.inv} · OC ${r.oc}`);
      }
    }
    return lines.join('\n');
  }

  // =========================================================================
  // ARMY-VS-ARMY UNIT MATCHUP HEATMAP MATRIX (v3.5.0)
  // =========================================================================
  function computeArmyMatchupMatrix(myItems, enemyItems, opts) {
    const o = opts || {};
    const mode = (o.mode === 'shooting' || o.mode === 'fighting') ? o.mode : 'both';
    const trials = Math.max(150, Math.min(800, Number(o.trials) || 250));
    const maxUnits = Math.max(3, Math.min(10, Number(o.maxUnits) || 8));

    const prep = (arr) => (arr || [])
      .filter((it) => it && it.unit)
      .slice()
      .sort((a, b) => (Number(b.pts || b.unit.pts) || 0) - (Number(a.pts || a.unit.pts) || 0))
      .slice(0, maxUnits);

    const mine = prep(myItems);
    const foes = prep(enemyItems);
    if (!mine.length || !foes.length) return { myUnits: [], enemyUnits: [], cells: [], bestTargets: [], topThreats: [] };

    const cells = [];
    const bestTargets = [];
    const enemyDangerAcc = foes.map(() => 0);

    for (let r = 0; r < mine.length; r++) {
      const mIt = mine[r];
      const row = [];
      let bestCol = 0;
      let bestScore = -1;
      const myPts = Math.max(1, Number(mIt.pts != null ? mIt.pts : mIt.unit.pts) || 100);

      for (let c = 0; c < foes.length; c++) {
        const fIt = foes[c];
        const fPts = Math.max(1, Number(fIt.pts != null ? fIt.pts : fIt.unit.pts) || 100);
        const sim = simulateCombat({
          attacker: mIt.unit,
          defender: fIt.unit,
          mode,
          trials,
          seed: 70000 + r * 97 + c * 13,
          options: {
            attacker: (mIt.options && mIt.options.attacker) || {},
            defender: { models: fIt.unit.models || 1, ...((fIt.options && fIt.options.defender) || {}) }
          }
        });
        const meanDmg = sim.summary.meanDmg;
        const maxHp = Math.max(1, sim.maxTotalHp);
        const dmgPct = Math.min(100, (meanDmg / maxHp) * 100);
        const wipeProb = sim.summary.wipeProb;
        const ptsKilled = sim.startModels > 1 ? (sim.summary.meanSlain / sim.startModels) * fPts : (Math.min(1, meanDmg / maxHp) * fPts);
        const efficiency = ptsKilled / myPts;
        row.push({ meanDmg, maxHp, dmgPct, meanSlain: sim.summary.meanSlain, startModels: sim.startModels, wipeProb, ptsKilled, efficiency });
        if (efficiency > bestScore) {
          bestScore = efficiency;
          bestCol = c;
        }
      }
      cells.push(row);
      bestTargets.push({ myIdx: r, enemyIdx: bestCol, efficiency: bestScore, wipeProb: row[bestCol].wipeProb, dmgPct: row[bestCol].dmgPct });
    }

    // Estimate enemy top threats by checking each foe against our top 3 most expensive units
    const topMine = mine.slice(0, Math.min(3, mine.length));
    for (let c = 0; c < foes.length; c++) {
      const fIt = foes[c];
      let sumEff = 0;
      for (let r = 0; r < topMine.length; r++) {
        const mIt = topMine[r];
        const mPts = Math.max(1, Number(mIt.pts != null ? mIt.pts : mIt.unit.pts) || 100);
        const sim = simulateCombat({
          attacker: fIt.unit,
          defender: mIt.unit,
          mode,
          trials: 160,
          seed: 75000 + c * 53 + r * 7,
          options: { defender: { models: mIt.unit.models || 1 } }
        });
        const maxHp = Math.max(1, sim.maxTotalHp);
        const ptsKilled = sim.startModels > 1 ? (sim.summary.meanSlain / sim.startModels) * mPts : (Math.min(1, sim.summary.meanDmg / maxHp) * mPts);
        sumEff += ptsKilled;
      }
      enemyDangerAcc[c] = sumEff / Math.max(1, topMine.length);
    }

    const topThreats = foes
      .map((f, idx) => ({ enemyIdx: idx, unit: f.unit, pts: Number(f.pts != null ? f.pts : f.unit.pts) || 0, avgPtsThreat: enemyDangerAcc[idx] }))
      .sort((a, b) => b.avgPtsThreat - a.avgPtsThreat)
      .slice(0, 3);

    return {
      mode,
      myUnits: mine.map((m) => ({ id: m.unit.id, name: m.unit.name, models: m.unit.models || 1, pts: Number(m.pts != null ? m.pts : m.unit.pts) || 0 })),
      enemyUnits: foes.map((f) => ({ id: f.unit.id, name: f.unit.name, models: f.unit.models || 1, pts: Number(f.pts != null ? f.pts : f.unit.pts) || 0 })),
      cells,
      bestTargets,
      topThreats
    };
  }

  // =========================================================================
  // SMART ROSTER GAP & THRIFTHAMMER BUDGET RECOMMENDER (v3.5.0)
  // =========================================================================
  function recommendRosterUpgrades(audit, catalog, opts) {
    const o = opts || {};
    const faction = o.faction || 'Space Marines';
    const remainingPts = Math.max(0, Number(o.remainingPts != null ? o.remainingPts : 250));
    const ownedCounts = o.ownedCounts || {}; // { unitId: count }
    const getPriceFn = typeof o.getPriceFn === 'function' ? o.getPriceFn : (() => null);
    const limit = Math.max(1, Math.min(8, Number(o.limit) || 4));

    // Determine primary gap focus from audit pillars
    let focus = 'antiTank';
    let focusLabel = 'Anti-Armor (T12 Tanks & Knights)';
    let targetId = 'bench-tank';
    if (audit && audit.pillars) {
      const rank = { weak: 0, warn: 1, good: 2, strong: 3 };
      const pTank = rank[audit.pillars.antiTank.status] ?? 2;
      const pElite = rank[audit.pillars.antiElite.status] ?? 2;
      const pInf = rank[audit.pillars.antiInfantry.status] ?? 2;
      if (pTank <= pElite && pTank <= pInf && pTank <= 1) {
        focus = 'antiTank'; focusLabel = 'Anti-Armor (T12 Tanks & Knights)'; targetId = 'bench-tank';
      } else if (pElite <= pInf && pElite <= 1) {
        focus = 'antiElite'; focusLabel = 'Anti-Elite (Terminators & Custodes)'; targetId = 'bench-teq';
      } else if (pInf <= 1) {
        focus = 'antiInfantry'; focusLabel = 'Anti-Horde & Infantry Volume'; targetId = 'bench-geq';
      } else if ((audit.actionMonkeyUnits || 0) < 2) {
        focus = 'actionPlay'; focusLabel = 'Affordable Mission / Action Scoring'; targetId = 'bench-meq';
      }
    }

    const budgetCap = remainingPts >= 55 ? remainingPts : 220;
    const candidates = (catalog || []).filter((u) => {
      if (!u || u.faction !== faction) return false;
      const pts = Number(u.pts) || 0;
      if (pts <= 0 || pts > budgetCap) return false;
      const kws = new Set((u.keywords || []).map((k) => String(k).toUpperCase()));
      if (kws.has('FORTIFICATION') || kws.has('AIRCRAFT')) return false;
      const owned = Number(ownedCounts[u.id]) || 0;
      if (kws.has('EPIC HERO') && owned >= 1) return false;
      const cap = kws.has('BATTLELINE') || kws.has('DEDICATED TRANSPORT') ? 6 : 3;
      if (owned >= cap) return false;
      if (focus === 'actionPlay' && pts > 115) return false;
      return true;
    });

    // Quick heuristic pre-rank so we only run fast Monte Carlo on the top ~18 candidates (<20ms total!)
    const preScored = candidates.map((u) => {
      const ws = (u.weapons || []).filter((w) => w && w.active && (Number(w.count) || 0) > 0);
      let h = 0;
      for (const w of ws) {
        const aAvg = avgDiceExpr(w.A) * (Number(w.count) || 1);
        const dAvg = avgDiceExpr(w.D);
        const sVal = Number(w.S) || 4;
        const apVal = Math.abs(Number(w.AP) || 0);
        if (focus === 'antiTank') h += (sVal >= 9 ? 2.5 : (sVal >= 7 ? 1.0 : 0.2)) * aAvg * dAvg * (1 + apVal * 0.25);
        else if (focus === 'antiElite') h += (dAvg >= 2 ? 2.0 : 0.7) * aAvg * (1 + apVal * 0.3);
        else if (focus === 'actionPlay') {
          const core = (u.coreAbilities || []).join(' ').toLowerCase();
          h += (120 - (Number(u.pts) || 100)) * 2 + (core.includes('infiltrat') || core.includes('scout') || core.includes('deep strike') || core.includes('lone operative') ? 150 : 0);
        } else h += aAvg * (sVal >= 4 ? 1.2 : 0.8);
      }
      return { u, h: h / Math.max(40, Number(u.pts) || 100) };
    }).sort((a, b) => b.h - a.h).slice(0, 16);

    const benchTarget = BENCHMARK_TARGETS.find((t) => t.id === targetId) || BENCHMARK_TARGETS[5];
    const scored = preScored.map(({ u }, i) => {
      const sim = simulateCombat({
        attacker: u,
        defender: benchTarget,
        mode: 'both',
        trials: 300,
        seed: 81000 + i * 19,
        options: { defender: { models: benchTarget.models } }
      });
      const pts = Math.max(1, Number(u.pts) || 100);
      const meanDmg = sim.summary.meanDmg;
      const efficiency = (meanDmg / Math.max(1, sim.maxTotalHp)) * (benchTarget.pts / pts);
      const priceObj = getPriceFn(u, u.models || 1);
      const priceUsd = priceObj ? Number(priceObj.totalPrice) : null;
      const dmgPer10Usd = priceUsd && priceUsd > 0 ? (meanDmg / priceUsd) * 10 : null;
      const score = focus === 'actionPlay'
        ? ((120 - pts) / 20) + efficiency + ((u.coreAbilities || []).some((a) => /infiltrat|scout|deep strike|lone operative/i.test(a)) ? 4 : 0)
        : meanDmg * 0.55 + efficiency * 6.5;
      return {
        unit: u,
        pts,
        meanDmg,
        efficiency,
        targetCode: benchTarget.code,
        targetLabel: benchTarget.label,
        priceUsd,
        priceUrl: priceObj ? priceObj.url : null,
        dmgPer10Usd,
        score,
        reason: focus === 'actionPlay'
          ? `Affordable ${pts} pts scoring unit (OC ${(Number(u.stats && u.stats.OC) || 1) * (u.models || 1)})${(u.coreAbilities || []).length ? ` · ${u.coreAbilities.slice(0, 2).join(', ')}` : ''}`
          : `+${meanDmg.toFixed(1)} W/turn into ${benchTarget.code} (${efficiency.toFixed(2)}× pts eff.)`
      };
    }).sort((a, b) => b.score - a.score).slice(0, limit);

    return {
      focus,
      focusLabel,
      budgetCap,
      usingFallbackBudget: remainingPts < 55,
      recommendations: scored
    };
  }

  /**
   * Stratagem & Buff ROI Sensitivity Matrix ("Is It Worth 1 CP?") (v4.2.0)
   * Uses Common Random Numbers (identical PRNG seed across baseline & every lever)
   * to measure the exact marginal impact of each Offensive and Defensive 11th Ed buff.
   */
  function computeBuffRoiSensitivity(cfg) {
    const c = cfg || {};
    const attacker = c.attacker;
    const defender = c.defender;
    const rawMode = c.mode || 'both';
    const evalMode = (rawMode === 'fighting' || rawMode === 'melee-duel')
      ? 'fighting'
      : ((rawMode === 'shooting' || rawMode === 'shoot-duel' || rawMode === 'shoot-wipe') ? 'shooting' : 'both');
    const trials = Math.max(400, Math.min(4000, Number(c.trials) || 1400));
    const seed = Number(c.seed) || 62000;
    const baseOpts = c.options || {};

    const cloneOpts = (o) => ({
      ...o,
      attacker: {
        ...(o.attacker || {}),
        detachmentRules: Array.isArray(o.attacker && o.attacker.detachmentRules) ? o.attacker.detachmentRules.slice() : []
      },
      defender: {
        ...(o.defender || {}),
        detachmentRules: Array.isArray(o.defender && o.defender.detachmentRules) ? o.defender.detachmentRules.slice() : []
      }
    });

    const baseSim = simulateCombat({
      attacker,
      defender,
      mode: evalMode,
      options: cloneOpts(baseOpts),
      trials,
      seed
    });
    const baseDmg = baseSim.summary.meanDmg;
    const baseSlain = baseSim.summary.meanSlain;
    const baseWipeProb = baseSim.summary.wipeProb;
    const maxTotalHp = Math.max(1, baseSim.maxTotalHp || 1);
    const startModels = Math.max(1, baseSim.startModels || 1);

    const offLevers = [
      { id: 'hit_plus1', label: '+1 to Hit', hint: 'Heavy / Leader / Stratagem', effect: { hitMod: 1 } },
      { id: 'wound_plus1', label: '+1 to Wound', hint: 'Lance / Oath / Stratagem', effect: { woundMod: 1 } },
      { id: 'rr_hit_1', label: 'Re-roll Hit 1s', hint: 'Aura / Detachment buff', effect: { hitReroll: 'ones' } },
      { id: 'rr_hit_all', label: 'Full Hit Re-rolls', hint: 'Oath of Moment / Full RR', effect: { hitReroll: 'failed' } },
      { id: 'rr_wnd_1', label: 'Re-roll Wound 1s', hint: 'Aura / Lieutenant / Strat', effect: { woundReroll: 'ones' } },
      { id: 'rr_wnd_all', label: 'Full Wound Re-rolls', hint: 'Twin-Linked / Wound RR Strat', effect: { woundReroll: 'failed' } },
      { id: 'lethal', label: '[LETHAL HITS]', hint: 'Auto-wound on Critical Hit', effect: { grantLethalHits: true } },
      { id: 'sustained1', label: '[SUSTAINED HITS 1]', hint: '+1 hit on Critical Hit', effect: { grantSustainedHits: 1 } },
      { id: 'ap_improve1', label: 'Improve AP by 1', hint: 'Extra -1 AP Stratagem', effect: { apMod: -1 } },
      { id: 'crit5', label: 'Critical Hits on 5+', hint: '5+ Crits (synergy w/ Lethal/Sust)', effect: { critHitOn: 5 } }
    ];

    const defLevers = [
      { id: 'aoc', label: 'Armour of Contempt (-1 AP)', hint: '1 CP · Worsen enemy AP by 1', effect: { armorOfContempt: true } },
      ...(evalMode !== 'fighting' ? [
        { id: 'cover', label: 'Benefit of Cover (BS -1)', hint: 'Terrain / Go to Ground (11th Ed)', effect: { grantCover: true } },
        { id: 'stealth', label: 'Stealth (BS -1 · Blocks IC)', hint: 'Smokescreen 1 CP / Aura', effect: { grantStealth: true } }
      ] : []),
      { id: 'minus1_wound', label: '-1 to Wound', hint: '1 CP Defensive Stratagem', effect: { minusOneToWound: true } },
      { id: 'fnp5', label: '5+++ Feel No Pain', hint: '1 CP / Priest / Aura', effect: { grantFnp: 5 } },
      { id: 'minus1_dmg', label: '-1 Damage (min 1)', hint: '1–2 CP Damage Reduction', effect: { defDamageMod: 'minus1' } }
    ];

    const evalSide = (levers, sideKey) => levers.map((lv) => {
      const o = cloneOpts(baseOpts);
      o[sideKey].detachmentRules.push({
        id: `roi_${lv.id}`,
        name: lv.label,
        combatRole: sideKey === 'attacker' ? 'attacker' : 'defender',
        combatPhase: 'both',
        combatEffect: lv.effect
      });
      const sim = simulateCombat({ attacker, defender, mode: evalMode, options: o, trials, seed });
      const newDmg = sim.summary.meanDmg;
      const newSlain = sim.summary.meanSlain;
      const newWipeProb = sim.summary.wipeProb;
      const rawDeltaDmg = sideKey === 'attacker' ? (newDmg - baseDmg) : (baseDmg - newDmg);
      const rawDeltaSlain = sideKey === 'attacker' ? (newSlain - baseSlain) : (baseSlain - newSlain);
      const rawDeltaWipe = sideKey === 'attacker' ? (newWipeProb - baseWipeProb) : (baseWipeProb - newWipeProb);
      const deltaDmg = Math.max(0, rawDeltaDmg);
      const deltaSlain = Math.max(0, rawDeltaSlain);
      const deltaWipePct = rawDeltaWipe * 100;
      const pctGain = baseDmg > 0.05 ? (deltaDmg / baseDmg) * 100 : (deltaDmg > 0 ? 100 : 0);
      const rating = deltaDmg >= Math.max(2.0, baseDmg * 0.25) || Math.abs(deltaWipePct) >= 15
        ? 'high'
        : (deltaDmg >= Math.max(0.75, baseDmg * 0.10) || Math.abs(deltaWipePct) >= 6 ? 'med' : (deltaDmg < 0.08 ? 'none' : 'low'));
      return {
        id: lv.id,
        side: sideKey === 'attacker' ? 'offense' : 'defense',
        label: lv.label,
        hint: lv.hint,
        deltaDmg,
        deltaSlain,
        deltaWipePct,
        pctGain,
        newDmg,
        newSlain,
        newWipeProb,
        rating
      };
    }).sort((a, b) => (b.deltaDmg - a.deltaDmg) || (b.deltaSlain - a.deltaSlain));

    const offense = evalSide(offLevers, 'attacker');
    const defense = evalSide(defLevers, 'defender');
    const topOffense = offense[0] && offense[0].deltaDmg >= 0.08 ? offense[0] : null;
    const topDefense = defense[0] && defense[0].deltaDmg >= 0.08 ? defense[0] : null;

    let verdict = '';
    if (topOffense && topDefense) {
      verdict = `Best Offensive 1 CP: ${topOffense.label} (+${topOffense.deltaDmg.toFixed(1)} W / +${topOffense.deltaSlain.toFixed(1)} slain). Best Defensive 1 CP: ${topDefense.label} (saves ${topDefense.deltaDmg.toFixed(1)} W / ${topDefense.deltaSlain.toFixed(1)} models).`;
    } else if (topOffense) {
      verdict = `Best Offensive 1 CP: ${topOffense.label} (+${topOffense.deltaDmg.toFixed(1)} W · +${topOffense.pctGain.toFixed(0)}% output).`;
    } else if (topDefense) {
      verdict = `Best Defensive 1 CP: ${topDefense.label} (prevents ${topDefense.deltaDmg.toFixed(1)} W).`;
    } else if (baseDmg < 0.01 && baseSim.shootEffList && baseSim.shootEffList.length > 0 && baseSim.shootEffList.every((e) => e.outOfRange)) {
      const rsn = baseSim.shootEffList[0].outOfRangeReason || 'Out of Range / Blocked';
      verdict = `All active ranged weapons are currently blocked (${rsn}) — clear the restriction or switch weapons before spending CP!`;
    } else {
      verdict = 'Target is already overkilled or unaffected by standard modifiers — save your Command Points for another fight!';
    }

    return {
      evalMode,
      trials,
      baseDmg,
      baseSlain,
      baseWipeProb,
      maxTotalHp,
      startModels,
      offense,
      defense,
      topOffense,
      topDefense,
      verdict
    };
  }

  /**
   * Computes exact multi-activation kill breakpoints (1x..maxActivations copies of Unit A)
   * using discrete convolution of the empirical damage/slain distribution from simulateCombat().
   */
  function computeKillBreakpoints(sim, maxActivations) {
    const cap = Math.max(2, Math.min(8, Number(maxActivations) || 6));
    if (!sim || !sim.summary) {
      return { activations: [], for50: null, for80: null, for95: null, summaryText: '' };
    }
    const targetHp = Math.max(1, Number(sim.maxTotalHp) || 1);
    const startModels = Math.max(1, Number(sim.startModels) || 1);
    const wipe1 = Math.max(0, Math.min(1, Number(sim.summary.wipeProb) || 0));

    // Prefer exact wound PMF (handles multi-wound carryover across activations faithfully)
    let baseProbs = null;
    let targetVal = targetHp;
    const distObj = sim.distributions || {};
    const dmgPmf = (distObj.damage && Array.isArray(distObj.damage.pmf))
      ? distObj.damage.pmf
      : (sim.dmgDist && Array.isArray(sim.dmgDist.pmf) ? sim.dmgDist.pmf : null);
    const slainPmf = (distObj.slain && Array.isArray(distObj.slain.pmf))
      ? distObj.slain.pmf
      : (sim.slainDist && Array.isArray(sim.slainDist.pmf) ? sim.slainDist.pmf : null);
    if (dmgPmf && dmgPmf.length >= 2) {
      const arr = new Float64Array(targetHp + 1);
      for (let i = 0; i < dmgPmf.length; i++) {
        const k = Math.max(0, Math.min(targetHp, i));
        arr[k] += Math.max(0, Number(dmgPmf[i]) || 0);
      }
      baseProbs = arr;
      targetVal = targetHp;
    } else if (slainPmf && slainPmf.length >= 2) {
      const arr = new Float64Array(startModels + 1);
      for (let i = 0; i < slainPmf.length; i++) {
        const k = Math.max(0, Math.min(startModels, i));
        arr[k] += Math.max(0, Number(slainPmf[i]) || 0);
      }
      baseProbs = arr;
      targetVal = startModels;
    }

    if (!baseProbs) {
      return {
        activations: [{ count: 1, wipeProb: wipe1 }],
        for50: wipe1 >= 0.5 ? 1 : null,
        for80: wipe1 >= 0.8 ? 1 : null,
        for95: wipe1 >= 0.95 ? 1 : null,
        summaryText: ''
      };
    }

    // Normalize base distribution cleanly
    let sumP = 0;
    for (let i = 0; i <= targetVal; i++) sumP += baseProbs[i];
    if (sumP > 0) {
      for (let i = 0; i <= targetVal; i++) baseProbs[i] /= sumP;
    }

    const activations = [{ count: 1, wipeProb: wipe1 }];
    let cur = baseProbs;
    for (let n = 2; n <= cap; n++) {
      const next = new Float64Array(targetVal + 1);
      for (let a = 0; a <= targetVal; a++) {
        const pa = cur[a];
        if (pa <= 0) continue;
        for (let b = 0; b <= targetVal; b++) {
          const pb = baseProbs[b];
          if (pb <= 0) continue;
          const idx = a + b >= targetVal ? targetVal : a + b;
          next[idx] += pa * pb;
        }
      }
      cur = next;
      activations.push({ count: n, wipeProb: Math.max(0, Math.min(1, cur[targetVal])) });
    }

    const findThreshold = (th) => {
      const hit = activations.find((x) => x.wipeProb >= th);
      return hit ? hit.count : null;
    };
    const for50 = findThreshold(0.5);
    const for80 = findThreshold(0.8);
    const for95 = findThreshold(0.95);

    let summaryText = '';
    if (wipe1 >= 0.95) {
      summaryText = `1× unit reliably wipes (${Math.round(wipe1 * 100)}%)`;
    } else if (for80 && for80 > 1) {
      const p80 = Math.round(activations[for80 - 1].wipeProb * 100);
      if (for95 && for95 > for80) {
        const p95 = Math.round(activations[for95 - 1].wipeProb * 100);
        summaryText = `${for80}× units = ${p80}% wipe · ${for95}× = ${p95}%`;
      } else {
        summaryText = `${for80}× units = ${p80}% wipe`;
      }
    } else if (for80 === 1 && for95 && for95 > 1) {
      const p95 = Math.round(activations[for95 - 1].wipeProb * 100);
      summaryText = `1× = ${Math.round(wipe1 * 100)}% · ${for95}× = ${p95}% wipe`;
    } else if (for50 && for50 > 1) {
      const p50 = Math.round(activations[for50 - 1].wipeProb * 100);
      summaryText = `${for50}× units = ${p50}% wipe`;
    } else if ((sim.summary.meanDmg || 0) > 0.05) {
      const pLast = Math.round(activations[activations.length - 1].wipeProb * 100);
      summaryText = `${cap}× units = ${pLast}% wipe (needs heavier anti-target punch)`;
    }

    return { activations, for50, for80, for95, summaryText };
  }

  function cleanSplitFireTarget2DefOpts(baseDef, target2, explicitModels) {
    const bd = baseDef || {};
    return {
      inCover: Boolean(bd.inCover),
      stealth: false,
      models: Math.max(1, Number(explicitModels || (target2 && target2.models)) || 1),
      woundedFirstModelHp: null,
      armorOfContempt: false,
      damageMod: 'none',
      fnp: null,
      invOverride: null,
      toughnessMod: 0,
      saveReroll: 'none',
      battleShocked: false,
      activeAbilities: {},
      abilityChoices: {},
      enhancements: [],
      enhancementChoices: {},
      detachmentRules: [],
      detachmentRuleChoices: {},
      stratagems: [],
      stratagemChoices: {}
    };
  }

  function stripPerPhaseCoreStratsFromAtk(atkOpts) {
    const ao = atkOpts || {};
    const filteredStrats = (ao.stratagems || []).filter((s) => {
      const e = s && (s.combatEffect || s.effect);
      return !(e && (e.useGrenades || e.useTankShock));
    });
    return { ...ao, useGrenades: false, useTankShock: false, skipChargeMortals: true, stratagems: filteredStrats };
  }

  /**
   * Simulates splitting a single attacker unit's active weapons across TWO separate enemy targets
   * in the same activation (e.g., Lascannons into a Tank + Storm Bolters into Infantry).
   */
  function simulateSplitFire(cfg) {
    const c = cfg || {};
    const attacker = c.attacker;
    const rawT1 = c.target1 || (Array.isArray(c.targets) ? c.targets[0] : null);
    const rawT2 = c.target2 || (Array.isArray(c.targets) ? c.targets[1] : null);
    const target1 = rawT1 && rawT1.unit ? rawT1.unit : rawT1;
    const target2 = rawT2 && rawT2.unit ? rawT2.unit : rawT2;
    if (!attacker || !target1 || !target2) {
      return {
        evalMode: 'shooting',
        trials: 0,
        assignments: {},
        target1: { unit: target1, sim: null, weaponCount: 0, meanDmg: 0, meanSlain: 0, wipeProb: 0, ptsKilled: 0, maxTotalHp: 0, startModels: 0 },
        target2: { unit: target2, sim: null, weaponCount: 0, meanDmg: 0, meanSlain: 0, wipeProb: 0, ptsKilled: 0, maxTotalHp: 0, startModels: 0 },
        jointWipeProb: 0,
        totalMeanDmg: 0,
        totalPtsKilled: 0
      };
    }
    const assignments = c.assignments || {};
    const evalMode = (c.mode === 'fighting' || c.mode === 'melee-duel') ? 'fighting' : (c.mode === 'both' || c.mode === 'duel' ? 'both' : 'shooting');
    const trials = Math.max(400, Math.min(10000, Number(c.trials) || 2500));
    const baseOpts = c.options || {};
    const seedBase = Number(c.seed) || 4401;

    const filterWeapons = (slot) => (attacker.weapons || []).map((w) => {
      const assigned = Number(assignments[w.id]) === 2 ? 2 : 1;
      return { ...w, active: Boolean(w.active) && assigned === slot };
    });

    const atk1 = { ...attacker, weapons: filterWeapons(1) };
    const atk2 = { ...attacker, weapons: filterWeapons(2) };
    const w1Count = atk1.weapons.filter((w) => w.active && (evalMode === 'both' || w.phase === evalMode)).length;
    const w2Count = atk2.weapons.filter((w) => w.active && (evalMode === 'both' || w.phase === evalMode)).length;

    const t1Models = (rawT1 && rawT1.unit && rawT1.models) || (baseOpts.defender && baseOpts.defender.models) || target1.models;
    const t2Models = (rawT2 && rawT2.unit && rawT2.models) || target2.models;
    const stratsOnT2 = (w1Count === 0 && w2Count > 0);
    const opts1 = {
      ...baseOpts,
      attacker: stratsOnT2 ? stripPerPhaseCoreStratsFromAtk(baseOpts.attacker) : baseOpts.attacker,
      defender: { ...(baseOpts.defender || {}), models: Number(t1Models) || 1 }
    };
    const opts2 = {
      ...baseOpts,
      attacker: stratsOnT2 ? baseOpts.attacker : stripPerPhaseCoreStratsFromAtk(baseOpts.attacker),
      defender: cleanSplitFireTarget2DefOpts(baseOpts.defender, target2, t2Models)
    };

    const sim1 = simulateCombat({ attacker: atk1, defender: target1, mode: evalMode, options: opts1, trials, seed: seedBase });
    const sim2 = simulateCombat({ attacker: atk2, defender: target2, mode: evalMode, options: opts2, trials, seed: seedBase + 777 });

    const pts1 = Number(target1.pts) || 0;
    const pts2 = Number(target2.pts) || 0;
    const hp1 = Math.max(1, Number(sim1.maxTotalHp) || 1);
    const hp2 = Math.max(1, Number(sim2.maxTotalHp) || 1);
    const dmg1 = Number(sim1.summary && sim1.summary.meanDmg) || 0;
    const dmg2 = Number(sim2.summary && sim2.summary.meanDmg) || 0;
    const wipe1 = Number(sim1.summary && sim1.summary.wipeProb) || 0;
    const wipe2 = Number(sim2.summary && sim2.summary.wipeProb) || 0;
    const ptsKilled1 = pts1 > 0 ? Math.min(pts1, (dmg1 / hp1) * pts1) : 0;
    const ptsKilled2 = pts2 > 0 ? Math.min(pts2, (dmg2 / hp2) * pts2) : 0;

    return {
      evalMode,
      trials,
      assignments: { ...assignments },
      target1: { unit: target1, sim: sim1, weaponCount: w1Count, meanDmg: dmg1, meanSlain: sim1.summary.meanSlain || 0, wipeProb: wipe1, ptsKilled: ptsKilled1, maxTotalHp: hp1, startModels: sim1.startModels },
      target2: { unit: target2, sim: sim2, weaponCount: w2Count, meanDmg: dmg2, meanSlain: sim2.summary.meanSlain || 0, wipeProb: wipe2, ptsKilled: ptsKilled2, maxTotalHp: hp2, startModels: sim2.startModels },
      jointWipeProb: wipe1 * wipe2,
      totalMeanDmg: dmg1 + dmg2,
      totalPtsKilled: ptsKilled1 + ptsKilled2
    };
  }

  /**
   * Auto-assigns each active weapon of `attacker` to Target 1 vs Target 2 by comparing
   * expected points-weighted damage efficiency (with anti-overkill bias toward high-T targets for high-S guns).
   */
  function autoOptimizeSplitFire(cfg) {
    const c = cfg || {};
    const attacker = c.attacker;
    const target1 = c.target1;
    const target2 = c.target2;
    const evalMode = (c.mode === 'fighting' || c.mode === 'melee-duel') ? 'fighting' : (c.mode === 'both' || c.mode === 'duel' ? 'both' : 'shooting');
    const baseOpts = c.options || {};
    const activeWpns = (attacker.weapons || []).filter((w) => w && w.active && (evalMode === 'both' || w.phase === evalMode));

    const pts1 = Math.max(50, Number(target1.pts) || 100);
    const pts2 = Math.max(50, Number(target2.pts) || 100);
    const hp1 = Math.max(1, (Number(target1.models) || 1) * (Number(target1.stats && target1.stats.W) || 1));
    const hp2 = Math.max(1, (Number(target2.models) || 1) * (Number(target2.stats && target2.stats.W) || 1));

    const cleanAtk = stripPerPhaseCoreStratsFromAtk(baseOpts.attacker);
    const opts1 = {
      ...baseOpts,
      attacker: cleanAtk,
      defender: { ...(baseOpts.defender || {}), models: Number((baseOpts.defender && baseOpts.defender.models) || target1.models) || 1 }
    };
    const opts2 = {
      ...baseOpts,
      attacker: cleanAtk,
      defender: cleanSplitFireTarget2DefOpts(baseOpts.defender, target2, target2.models)
    };
    const assignments = {};
    const perWeapon = [];
    for (let i = 0; i < activeWpns.length; i++) {
      const w = activeWpns[i];
      const soloAtk = { ...attacker, weapons: [{ ...w, active: true }] };
      const s1 = simulateCombat({ attacker: soloAtk, defender: target1, mode: evalMode, options: opts1, trials: 400, seed: 4450 + i });
      const s2 = simulateCombat({ attacker: soloAtk, defender: target2, mode: evalMode, options: opts2, trials: 400, seed: 4550 + i });
      const d1 = Number(s1.summary.meanDmg) || 0;
      const d2 = Number(s2.summary.meanDmg) || 0;
      const val1 = (d1 / hp1) * pts1;
      const val2 = (d2 / hp2) * pts2;
      const pick = val2 > val1 * 1.02 ? 2 : 1;
      assignments[w.id] = pick;
      perWeapon.push({ id: w.id, name: w.name, phase: w.phase, dmg1: d1, dmg2: d2, val1, val2, pick });
    }
    return {
      assignments,
      perWeapon,
      result: simulateSplitFire({ ...c, assignments })
    };
  }

  /**
   * Multi-Unit Alpha-Strike & Turn-1/Turn-2 Trade Simulator (v5.3.0)
   * Simulates 1–5 attacking units vs 1–5 defending units with:
   * - Pairwise N×M Target Priority Matrix (expected dmg, wipe %, points destroyed)
   * - Anti-Overkill Smart Auto-Targeting (or manual per-attacker target assignments)
   * - Combined-Volley Monte Carlo Focus Fire per defender (exact Wipe %, Models Slain, Remaining OC, Overkill %)
   * - Optional Surviving-Defender Counter-Punch to compute Net Points Traded!
   */
  function simulateAlphaStrike(cfg) {
    const c = cfg || {};
    const rawAtk = (c.attackers || []).filter((a) => a && a.unit).slice(0, 5);
    const rawDef = (c.defenders || []).filter((d) => d && d.unit).slice(0, 5);
    const simMode = (c.mode === 'fighting' || c.mode === 'both') ? c.mode : 'shooting';
    const trials = Math.max(400, Math.min(6000, Number(c.trials) || 1500));
    const seedBase = Number(c.seed) || 53000;
    const defCover = Boolean(c.defenderCover);
    const counterPunch = Boolean(c.counterPunch);
    const autoTarget = c.autoTarget !== false;

    if (!rawAtk.length || !rawDef.length) {
      return {
        mode: simMode,
        trials: 0,
        attackers: [],
        defenders: [],
        pairMatrix: [],
        assignments: [],
        totalCommittedPts: 0,
        totalEnemyPts: 0,
        expectedPtsDestroyed: 0,
        tradeEfficiency: 0,
        expectedTargetsWiped: 0,
        startEnemyOc: 0,
        remainingEnemyOc: 0,
        overkillPct: 0,
        counterPunch: null
      };
    }

    const scaleUnit = (item) => {
      const baseU = item.unit;
      const baseM = Math.max(1, Number(baseU.models) || 1);
      const tgtM = Math.max(1, Math.min(30, Number(item.models) || baseM));
      const ldrs = (Array.isArray(baseU.attachedLeaders) && baseU.attachedLeaders.length)
        ? baseU.attachedLeaders
        : (baseU.attachedLeader ? [baseU.attachedLeader] : []);
      const ldrModels = ldrs.reduce((s, c) => s + Math.max(1, Number(c && c.models) || 1), 0);
      const ldrHp = ldrs.reduce((s, c) => s + Math.max(1, Number(c && c.models) || 1) * Math.max(1, Number(c && c.stats && c.stats.W) || 4), 0);
      const ldrOc = ldrs.reduce((s, c) => s + Math.max(1, Number(c && c.models) || 1) * Math.max(0, Number(c && c.stats && c.stats.OC) || 0), 0);
      const ldrPts = ldrs.reduce((s, c) => s + Math.max(0, Number(c && c.pts) || 0), 0);
      const scaled = tgtM === baseM ? baseU : {
        ...baseU,
        models: tgtM,
        weapons: (baseU.weapons || []).map((w) => ({
          ...w,
          count: w.isLeaderWeapon ? w.count : scaleWeaponCountForSurvivors(w, baseM, tgtM)
        }))
      };
      const baseTotalPts = Number(baseU.pts) || 100;
      const baseBodyPts = Math.max(0, baseTotalPts - ldrPts);
      const pts = Number(item.pts) > 0
        ? Number(item.pts)
        : Math.max(10, ldrPts + Math.round(baseBodyPts * (tgtM / baseM)));
      const perModelW = Math.max(1, Number(baseU.stats && baseU.stats.W) || 1);
      const perModelOc = Math.max(0, Number(baseU.stats && baseU.stats.OC) || 0);
      const totalModels = tgtM + ldrModels;
      return {
        unit: scaled,
        models: tgtM,
        totalModels,
        ldrModels,
        pts,
        maxHp: tgtM * perModelW + ldrHp,
        startOc: tgtM * perModelOc + ldrOc,
        perModelOc,
        targetIdx: item.targetIdx,
        options: item.options || {}
      };
    };

    const attackers = rawAtk.map(scaleUnit);
    const defenders = rawDef.map(scaleUnit);

    // Step 1: N×M Pairwise Target Priority Evaluation
    const pairMatrix = attackers.map((atk, ai) => defenders.map((def, di) => {
      const sim = simulateCombat({
        attacker: atk.unit,
        defender: def.unit,
        mode: simMode,
        options: {
          attacker: { withinHalfRange: true, charged: simMode !== 'shooting', ...(atk.options || {}) },
          defender: { models: def.models, inCover: defCover, ...(def.options || {}) }
        },
        trials: 350,
        seed: seedBase + ai * 97 + di * 13
      });
      const meanDmg = Number(sim && sim.summary && sim.summary.meanDmg) || 0;
      const meanSlain = Number(sim && sim.summary && sim.summary.meanSlain) || 0;
      const wipeProb = Number(sim && sim.summary && sim.summary.wipeProb) || 0;
      const rawPotential = Number(sim && sim.summary && sim.summary.meanRawDmg) || meanDmg;
      const hpFrac = Math.min(1, meanDmg / Math.max(1, def.maxHp));
      const ptsKilled = hpFrac * def.pts;
      return {
        attackerIdx: ai,
        defenderIdx: di,
        meanDmg,
        rawPotential,
        meanSlain,
        wipeProb,
        ptsKilled
      };
    }));

    // Step 2: Target Assignment (Greedy Anti-Overkill Optimization for 'auto' slots)
    const remHp = defenders.map((d) => d.maxHp);
    const assignments = new Array(attackers.length).fill(0);

    // First honor any explicitly pinned manual target slots so auto-slots fill remaining gaps cleanly
    for (let ai = 0; ai < attackers.length; ai++) {
      const pin = attackers[ai].targetIdx;
      if (!autoTarget && typeof pin === 'number' && pin >= 0 && pin < defenders.length) {
        assignments[ai] = pin;
        remHp[pin] = Math.max(0, remHp[pin] - pairMatrix[ai][pin].meanDmg);
      } else if (typeof pin === 'number' && pin >= 0 && pin < defenders.length) {
        assignments[ai] = pin;
        remHp[pin] = Math.max(0, remHp[pin] - pairMatrix[ai][pin].meanDmg);
      } else {
        assignments[ai] = -1;
      }
    }
    // Sort remaining auto attackers by highest peak points-kill potential first (heavy hitters pick optimal targets first)
    const autoIndices = [];
    for (let ai = 0; ai < attackers.length; ai++) {
      if (assignments[ai] === -1) autoIndices.push(ai);
    }
    autoIndices.sort((a, b) => {
      const bestA = Math.max(...pairMatrix[a].map((x) => x.ptsKilled));
      const bestB = Math.max(...pairMatrix[b].map((x) => x.ptsKilled));
      return bestB - bestA;
    });
    for (const ai of autoIndices) {
      let bestDi = 0;
      let bestScore = -1;
      for (let di = 0; di < defenders.length; di++) {
        const cell = pairMatrix[ai][di];
        const effectiveDmg = Math.min(remHp[di], cell.meanDmg);
        const marginalPts = (effectiveDmg / Math.max(1, defenders[di].maxHp)) * defenders[di].pts;
        // Slight finish-off bonus if this attacker pushes the target over a wipe threshold
        const finishBonus = remHp[di] > 0 && cell.meanDmg >= remHp[di] * 0.85 ? defenders[di].pts * 0.14 : 0;
        const score = marginalPts + finishBonus + cell.ptsKilled * 0.02;
        if (score > bestScore) {
          bestScore = score;
          bestDi = di;
        }
      }
      assignments[ai] = bestDi;
      remHp[bestDi] = Math.max(0, remHp[bestDi] - pairMatrix[ai][bestDi].meanDmg);
    }

    // Step 3: Combined-Volley Monte Carlo Focus Fire on each Defender
    let expectedPtsDestroyed = 0;
    let expectedTargetsWiped = 0;
    let totalEffectiveDmg = 0;
    let totalStandaloneDmg = 0;
    let startEnemyOc = 0;
    let remainingEnemyOc = 0;

    const defenderResults = defenders.map((def, di) => {
      startEnemyOc += def.startOc;
      const assignedIdx = [];
      for (let ai = 0; ai < attackers.length; ai++) {
        if (assignments[ai] === di) assignedIdx.push(ai);
      }
      if (!assignedIdx.length) {
        remainingEnemyOc += def.startOc;
        return {
          idx: di,
          unit: def.unit,
          models: def.models,
          totalModels: def.totalModels,
          pts: def.pts,
          maxHp: def.maxHp,
          startOc: def.startOc,
          assignedAttackers: [],
          meanDmg: 0,
          meanSlain: 0,
          survivingModels: def.totalModels,
          remainingOc: def.startOc,
          wipeProb: 0,
          ptsKilled: 0,
          overkillDmg: 0
        };
      }
      const ff = simulateFocusFire({
        attackers: assignedIdx.map((ai) => attackers[ai].unit),
        attackerOptions: assignedIdx.map((ai) => ({ withinHalfRange: true, charged: simMode !== 'shooting', ...(attackers[ai].options || {}) })),
        defender: def.unit,
        defenderOptions: { models: def.models, inCover: defCover, ...(def.options || {}) },
        mode: simMode,
        trials,
        seed: seedBase + 2000 + di * 131
      });
      const meanDmg = Number(ff && ff.combined && ff.combined.meanDmg) || 0;
      const meanSlain = Number(ff && ff.combined && ff.combined.meanSlain) || 0;
      const wipeProb = Number(ff && ff.combined && ff.combined.wipeProb) || 0;
      const survModels = Math.max(0, def.totalModels - meanSlain);
      const remOc = def.totalModels > 0 ? (survModels / def.totalModels) * def.startOc : 0;
      const hpFrac = Math.min(1, meanDmg / Math.max(1, def.maxHp));
      // Expected value destroyed blends wipe full-value + proportional chip value
      const ptsKilled = Math.min(def.pts, hpFrac * def.pts);
      const sumIndividual = assignedIdx.reduce((acc, ai) => acc + pairMatrix[ai][di].meanDmg, 0);
      const overkillDmg = Math.max(0, sumIndividual - meanDmg);

      expectedPtsDestroyed += ptsKilled;
      expectedTargetsWiped += wipeProb;
      totalEffectiveDmg += meanDmg;
      totalStandaloneDmg += sumIndividual;
      remainingEnemyOc += remOc;

      return {
        idx: di,
        unit: def.unit,
        models: def.models,
        pts: def.pts,
        maxHp: def.maxHp,
        startOc: def.startOc,
        assignedAttackers: assignedIdx,
        meanDmg,
        meanSlain,
        survivingModels: survModels,
        remainingOc: remOc,
        wipeProb,
        ptsKilled,
        overkillDmg
      };
    });

    const totalCommittedPts = attackers.reduce((s, a) => s + a.pts, 0);
    const totalEnemyPts = defenders.reduce((s, d) => s + d.pts, 0);
    const tradeEfficiency = totalCommittedPts > 0 ? expectedPtsDestroyed / totalCommittedPts : 0;
    const overkillPct = totalStandaloneDmg > 0 ? Math.max(0, Math.min(99, ((totalStandaloneDmg - totalEffectiveDmg) / totalStandaloneDmg) * 100)) : 0;

    // Step 4: Optional Enemy Counter-Punch from Surviving Defenders
    let counterResult = null;
    if (counterPunch) {
      // Include any defender with >=5% expected survival (so 1-model Vehicles/Monsters with e.g. 22% survival contribute exact expected return fire!)
      const survivors = defenderResults
        .filter((dr) => dr.survivingModels >= 0.05)
        .map((dr) => {
          const aliveM = Math.max(1, Math.min(dr.models, Math.round(dr.survivingModels)));
          const baseD = defenders[dr.idx].unit;
          const survUnit = aliveM === dr.models ? baseD : {
            ...baseD,
            models: aliveM,
            weapons: (baseD.weapons || []).map((w) => ({
              ...w,
              count: w.isLeaderWeapon ? w.count : scaleWeaponCountForSurvivors(w, dr.models, aliveM)
            }))
          };
          return {
            unit: survUnit,
            aliveModels: aliveM,
            origModels: dr.models,
            origPts: dr.pts,
            survivalWeight: Math.max(0, Math.min(1, dr.survivingModels / aliveM))
          };
        });

      let friendlyPtsLost = 0;
      const attackerLosses = attackers.map((atk, ai) => ({ idx: ai, name: atk.unit.name, pts: atk.pts, models: atk.models, meanSlain: 0, wipeProb: 0, ptsLost: 0 }));

      if (survivors.length) {
        // Enemy survivors focus-fire our attackers in descending order of points value (greedy counter-trade)
        const atkOrder = attackers.map((a, i) => i).sort((a, b) => attackers[b].pts - attackers[a].pts);
        const targetBuckets = new Map(atkOrder.map((i) => [i, []]));
        survivors.forEach((sv, si) => {
          const tgtAi = atkOrder[si % atkOrder.length];
          targetBuckets.get(tgtAi).push(sv);
        });
        for (const [ai, bucket] of targetBuckets.entries()) {
          if (!bucket.length) continue;
          const atk = attackers[ai];
          const ffBack = simulateFocusFire({
            attackers: bucket.map((b) => b.unit),
            attackerOptions: bucket.map(() => ({ withinHalfRange: true, charged: simMode !== 'shooting' })),
            defender: atk.unit,
            defenderOptions: { models: atk.models, inCover: false },
            mode: simMode,
            trials: Math.min(1200, trials),
            seed: seedBase + 5000 + ai * 71
          });
          // Damage-weighted survival scaling so a nearly-dead super-heavy sharing a bucket with a healthy chaff squad is weighted accurately
          const perAtk = (ffBack && Array.isArray(ffBack.attackers)) ? ffBack.attackers : [];
          let dmgSum = 0;
          let weightedDmgSum = 0;
          for (let bi = 0; bi < bucket.length; bi++) {
            const d = Math.max(0, Number(perAtk[bi] && perAtk[bi].meanDmg) || 0);
            dmgSum += d;
            weightedDmgSum += d * bucket[bi].survivalWeight;
          }
          const effWeight = dmgSum > 0
            ? (weightedDmgSum / dmgSum)
            : (bucket.reduce((s, b) => s + b.survivalWeight, 0) / bucket.length);
          const dmgBack = (Number(ffBack && ffBack.combined && ffBack.combined.meanDmg) || 0) * effWeight;
          const slainBack = Math.min(atk.models, (Number(ffBack && ffBack.combined && ffBack.combined.meanSlain) || 0) * effWeight);
          const wipeBack = Math.min(1, (Number(ffBack && ffBack.combined && ffBack.combined.wipeProb) || 0) * effWeight);
          const lostPts = Math.min(atk.pts, (dmgBack / Math.max(1, atk.maxHp)) * atk.pts);
          friendlyPtsLost += lostPts;
          attackerLosses[ai] = { idx: ai, name: atk.unit.name, pts: atk.pts, models: atk.models, meanSlain: slainBack, wipeProb: wipeBack, ptsLost: lostPts };
        }
      }
      const netPtsTrade = expectedPtsDestroyed - friendlyPtsLost;
      const verdict = netPtsTrade >= 120
        ? '🔥 Decisive Winning Trade'
        : (netPtsTrade >= 25
          ? '✅ Positive Trade'
          : (netPtsTrade >= -25 ? '⚖️ Even Trade' : '⚠️ Negative Trade (Over-Committed)'));
      counterResult = {
        survivingDefendersCount: survivors.length,
        friendlyPtsLost,
        netPtsTrade,
        verdict,
        attackerLosses
      };
    }

      return {
        mode: simMode,
        trials,
        autoTarget,
        attackers: attackers.map((a, idx) => ({ idx, name: a.unit.name, faction: a.unit.faction, modelKey: a.unit.modelKey, models: a.models, pts: a.pts, assignedTarget: assignments[idx] })),
        defenders: defenderResults,
        pairMatrix,
        assignments,
        totalCommittedPts,
        totalEnemyPts,
        expectedPtsDestroyed,
        tradeEfficiency,
        expectedTargetsWiped,
        startEnemyOc,
        remainingEnemyOc,
        overkillPct,
        counterPunch: counterResult
      };
    }

  // =========================================================================
  // 22. v6.0.0 BEST COUNTER IN MY ARMY + ELIGIBLE LEADER / WEAPON OPTIMIZER
  // =========================================================================
  function scaleUnitForRanker(unit, desiredModels) {
    if (!unit) return unit;
    const baseM = Math.max(1, Number(unit.models) || 1);
    const m = Math.max(1, Number(desiredModels) || baseM);
    if (m === baseM) return unit;
    return {
      ...unit,
      models: m,
      weapons: (unit.weapons || []).map((w) => ({
        ...w,
        count: w.isLeaderWeapon ? w.count : scaleWeaponCountForSurvivors(w, baseM, m)
      }))
    };
  }

  function rankArmyCounters(cfg) {
    const c = cfg || {};
    const rawItems = Array.isArray(c.armyItems) ? c.armyItems : [];
    const defender = c.defender || null;
    if (!defender || !rawItems.length) {
      return {
        mode: c.mode || 'shooting',
        trials: 0,
        targetSummary: null,
        rankings: [],
        bestCounter: null,
        highestWipe: null,
        mostEfficient: null
      };
    }

    const mode = (c.mode === 'fighting' || c.mode === 'both') ? c.mode : 'shooting';
    const defOpts = { ...(c.defenderOptions || {}) };
    const combatDistance = Number(c.combatDistance) > 0 ? Number(c.combatDistance) : undefined;
    const perUnitTrials = Math.max(250, Math.min(4000, Number(c.trials) || 1000));
    const seedBase = Number(c.seed) || 60001;

    const effDef = computeEffectiveDefender(defender, mode === 'fighting' ? 'fighting' : 'shooting', defOpts);
    const defModels = effDef.models + (effDef.leaderModels || 0);
    const defMaxHp = Math.max(1, ((effDef.models - 1) * effDef.W + effDef.woundedFirstModelHp) + (effDef.leaderTotalHp || 0));
    const defPts = Math.max(1, Number(c.defenderPts) || Number(defender.pts) || 100);

    const rankings = [];
    for (let i = 0; i < rawItems.length; i++) {
      const entry = rawItems[i];
      const baseUnit = entry && entry.unit ? entry.unit : entry;
      if (!baseUnit || !baseUnit.name) continue;

      const models = Math.max(1, Number(entry.models !== undefined ? entry.models : baseUnit.models) || 1);
      const pts = Math.max(1, Number(entry.pts !== undefined ? entry.pts : baseUnit.pts) || 100);
      const scaledUnit = scaleUnitForRanker(baseUnit, models);
      const atkOpts = {
        withinHalfRange: true,
        charged: mode !== 'shooting',
        ...(entry.options || {}),
        models
      };
      const simOpts = {
        attacker: atkOpts,
        defender: defOpts
      };
      if (combatDistance !== undefined) simOpts.combatDistance = combatDistance;

      const sim = simulateCombat({
        attacker: scaledUnit,
        defender,
        mode,
        options: simOpts,
        trials: perUnitTrials,
        seed: seedBase + i * 137
      });

      const meanDmg = Number(sim && sim.summary && sim.summary.meanDmg) || 0;
      const meanSlain = Number(sim && sim.summary && sim.summary.meanSlain) || 0;
      const wipeProb = Number(sim && sim.summary && sim.summary.wipeProb) || 0;
      const halfStrengthProb = Number(sim && sim.summary && sim.summary.halfStrengthProb) || 0;
      const ptsDestroyed = Math.min(defPts, (meanDmg / defMaxHp) * defPts);
      const dmgPer100Pts = (meanDmg / pts) * 100;
      const ptsDestroyedPer100Pts = (ptsDestroyed / pts) * 100;
      const efficiencyRatio = ptsDestroyed / pts;

      let verdict = '⚠️ Poor Matchup';
      if (wipeProb >= 0.70) verdict = '🔥 One-Phase Wipe';
      else if (wipeProb >= 0.35 || efficiencyRatio >= 1.15) verdict = '✅ Strong Counter';
      else if (efficiencyRatio >= 0.65 || meanDmg >= defMaxHp * 0.35) verdict = '⚖️ Solid Trade / Chip';

      const score = (wipeProb * 100) + ((meanDmg / defMaxHp) * 45) + (Math.min(2.5, efficiencyRatio) * 15);
      rankings.push({
        idx: entry.index !== undefined ? entry.index : i,
        id: entry.id || baseUnit.id,
        label: entry.label || baseUnit.name,
        unit: baseUnit,
        models,
        pts,
        meanDmg,
        meanSlain,
        wipeProb,
        halfStrengthProb,
        ptsDestroyed,
        dmgPer100Pts,
        ptsDestroyedPer100Pts,
        efficiencyRatio,
        verdict,
        score
      });
    }

    rankings.sort((a, b) => (b.score - a.score) || (b.meanDmg - a.meanDmg) || (a.pts - b.pts));
    const bestCounter = rankings[0] || null;
    const highestWipe = rankings.length
      ? [...rankings].sort((a, b) => (b.wipeProb - a.wipeProb) || (b.meanDmg - a.meanDmg))[0]
      : null;
    const mostEfficient = rankings.length
      ? [...rankings].sort((a, b) => (b.efficiencyRatio - a.efficiencyRatio) || (b.dmgPer100Pts - a.dmgPer100Pts))[0]
      : null;

    return {
      mode,
      trials: perUnitTrials,
      targetSummary: {
        id: defender.id,
        name: defender.name,
        faction: defender.faction,
        models: defModels,
        maxHp: defMaxHp,
        pts: defPts
      },
      rankings,
      bestCounter,
      highestWipe,
      mostEfficient
    };
  }

  function rankLeaderAndLoadoutOptions(cfg) {
    const c = cfg || {};
    const attacker = c.attacker || null;
    const defender = c.defender || null;
    if (!attacker || !defender) {
      return {
        mode: c.mode || 'shooting',
        trials: 0,
        baseline: null,
        leaders: [],
        bestLeader: null,
        weaponComparisons: []
      };
    }

    const mode = (c.mode === 'fighting' || c.mode === 'both') ? c.mode : 'shooting';
    const codex = c.codex || null;
    const catalog = Array.isArray(c.catalog) ? c.catalog : [];
    const atkOptsBase = { ...(c.attackerOptions || {}) };
    const defOpts = { ...(c.defenderOptions || {}) };
    const combatDistance = Number(c.combatDistance) > 0 ? Number(c.combatDistance) : undefined;
    const perTrials = Math.max(250, Math.min(4000, Number(c.trials) || 1000));
    const seedBase = Number(c.seed) || 61001;

    // Resolve unattached base bodyguard while preserving current model count & non-leader weapons
    const baseLookupId = attacker.baseId || attacker.id;
    const catBase = catalog.find((u) => u && u.id === baseLookupId) || null;
    const baseBodyguard = catBase
      ? {
          ...JSON.parse(JSON.stringify(catBase)),
          models: Math.max(1, Number(attacker.models) || Number(catBase.models) || 1),
          weapons: (attacker.weapons || []).filter((w) => !w.isLeaderWeapon).length
            ? JSON.parse(JSON.stringify((attacker.weapons || []).filter((w) => !w.isLeaderWeapon)))
            : JSON.parse(JSON.stringify(catBase.weapons || []))
        }
      : {
          ...JSON.parse(JSON.stringify(attacker)),
          attachedLeader: null,
          attachedLeaders: [],
          weapons: JSON.parse(JSON.stringify((attacker.weapons || []).filter((w) => !w.isLeaderWeapon)))
        };

    const catBaseModels = Math.max(1, Number(catBase ? catBase.models : attacker.models) || 1);
    const bgModels = Math.max(1, Number(baseBodyguard.models) || catBaseModels);
    let basePts = Math.max(1, Number(catBase ? catBase.pts : attacker.pts) || 100);
    if (catBase && Array.isArray(catBase.costTiers) && catBase.costTiers.length) {
      const sortedTiers = [...catBase.costTiers].sort((a, b) => Number(a.models) - Number(b.models));
      const matched = sortedTiers.find((t) => Number(t.models) >= bgModels) || sortedTiers[sortedTiers.length - 1];
      if (matched && Number(matched.pts) > 0) basePts = Number(matched.pts);
    } else if (catBase && bgModels !== catBaseModels) {
      basePts = Math.max(1, Math.round(basePts * (bgModels / catBaseModels)));
    }
    const baseActiveAbs = { ...((atkOptsBase && atkOptsBase.activeAbilities) || {}) };
    for (const ab of getEnrichedUnitAbilities(baseBodyguard)) {
      if (ab && (ab.fromLeader || ab.requiresAttachedLeader)) {
        baseActiveAbs[ab.id] = false;
      }
    }
    const baseSimOpts = { attacker: { ...atkOptsBase, models: bgModels, activeAbilities: baseActiveAbs }, defender: defOpts };
    if (combatDistance !== undefined) baseSimOpts.combatDistance = combatDistance;

    const baseSim = simulateCombat({
      attacker: baseBodyguard,
      defender,
      mode,
      options: baseSimOpts,
      trials: perTrials,
      seed: seedBase
    });
    const baseMeanDmg = Number(baseSim && baseSim.summary && baseSim.summary.meanDmg) || 0;
    const baseMeanSlain = Number(baseSim && baseSim.summary && baseSim.summary.meanSlain) || 0;
    const baseWipeProb = Number(baseSim && baseSim.summary && baseSim.summary.wipeProb) || 0;

    const baseline = {
      id: baseBodyguard.id,
      name: baseBodyguard.baseName || baseBodyguard.name,
      pts: basePts,
      meanDmg: baseMeanDmg,
      meanSlain: baseMeanSlain,
      wipeProb: baseWipeProb,
      dmgPer100Pts: (baseMeanDmg / basePts) * 100
    };

    // Evaluate all eligible Leaders & Supports for this bodyguard
    const elig = (codex && catalog.length)
      ? getEligibleAttachmentsForBodyguard(codex, catalog, baseBodyguard)
      : { leaders: [], supports: [] };
    const candidates = [
      ...(elig.leaders || []).map((x) => ({ ...x, role: 'leader' })),
      ...(elig.supports || []).map((x) => ({ ...x, role: 'support' }))
    ];

    const leaderRows = [];
    for (let i = 0; i < candidates.length; i++) {
      const cand = candidates[i];
      if (!cand || !cand.unit) continue;
      const attached = buildAttachedUnit(baseBodyguard, cand.unit, cand.rule);
      const leaderPts = Math.max(1, Number(cand.unit.pts) || 50);
      const totalPts = basePts + leaderPts;

      // Activate newly attached Leader abilities & Bodyguard "While Led" (requiresAttachedLeader) abilities via activeAbilities
      const candActiveAbs = { ...((atkOptsBase && atkOptsBase.activeAbilities) || {}) };
      for (const ab of getEnrichedUnitAbilities(attached)) {
        if (ab && (ab.fromLeader || ab.requiresAttachedLeader)) {
          candActiveAbs[ab.id] = ab.defaultActive !== false;
        }
      }
      const candSimOpts = {
        attacker: { ...atkOptsBase, models: bgModels, activeAbilities: candActiveAbs },
        defender: defOpts
      };
      if (combatDistance !== undefined) candSimOpts.combatDistance = combatDistance;

      const lSim = simulateCombat({
        attacker: attached,
        defender,
        mode,
        options: candSimOpts,
        trials: perTrials,
        seed: seedBase + (i + 1) * 101
      });
      const meanDmg = Number(lSim && lSim.summary && lSim.summary.meanDmg) || 0;
      const meanSlain = Number(lSim && lSim.summary && lSim.summary.meanSlain) || 0;
      const wipeProb = Number(lSim && lSim.summary && lSim.summary.wipeProb) || 0;
      const dmgLift = meanDmg - baseMeanDmg;
      const dmgLiftPct = baseMeanDmg > 0.01 ? (dmgLift / baseMeanDmg) * 100 : (dmgLift > 0 ? 100 : 0);
      const slainLift = meanSlain - baseMeanSlain;
      const wipeLift = wipeProb - baseWipeProb;

      leaderRows.push({
        id: cand.unit.id,
        name: cand.unit.name,
        faction: cand.unit.faction,
        modelKey: cand.unit.modelKey,
        role: cand.role,
        leaderPts,
        totalPts,
        meanDmg,
        dmgLift,
        dmgLiftPct,
        meanSlain,
        slainLift,
        wipeProb,
        wipeLift,
        dmgPer100Pts: (meanDmg / totalPts) * 100,
        liftPer100Pts: (dmgLift / leaderPts) * 100
      });
    }

    leaderRows.sort((a, b) => (b.dmgLift - a.dmgLift) || (b.wipeLift - a.wipeLift) || (b.liftPer100Pts - a.liftPer100Pts));

    // Evaluate individual Weapon Profiles A/B on the current attacker
    const weaponList = (attacker.weapons || []).filter((w) => {
      if (!w) return false;
      if (mode === 'both') return true;
      return w.phase === mode;
    });
    const weaponComparisons = [];
    for (let wi = 0; wi < weaponList.length; wi++) {
      const w = weaponList[wi];
      const testCount = Math.max(1, Number(w.count) || 1);
      const soloUnit = {
        ...attacker,
        weapons: [{ ...w, active: true, count: testCount }]
      };
      const wSimOpts = {
        attacker: { ...atkOptsBase, useGrenades: false, useTankShock: false },
        defender: defOpts
      };
      if (combatDistance !== undefined) wSimOpts.combatDistance = combatDistance;

      const wSim = simulateCombat({
        attacker: soloUnit,
        defender,
        mode: w.phase === 'fighting' ? 'fighting' : 'shooting',
        options: wSimOpts,
        trials: Math.min(800, perTrials),
        seed: seedBase + 5000 + wi * 53
      });
      const meanDmg = Number(wSim && wSim.summary && wSim.summary.meanDmg) || 0;
      const meanSlain = Number(wSim && wSim.summary && wSim.summary.meanSlain) || 0;
      const wipeProb = Number(wSim && wSim.summary && wSim.summary.wipeProb) || 0;
      const isTorrent = (w.abilities || []).some((a) => a && (a.id === 'TORRENT' || /torrent/i.test(String(a.name || a))));
      const skillTxt = (isTorrent || w.skill === null || w.skill === undefined)
        ? 'Auto'
        : `${w.phase === 'fighting' ? 'WS' : 'BS'}${w.skill}+`;
      weaponComparisons.push({
        id: w.id,
        name: w.name,
        phase: w.phase,
        count: Number(w.count) || 0,
        testedCount: testCount,
        active: Boolean(w.active),
        profile: `A ${w.A} · ${skillTxt} · S${w.S} · AP${w.AP} · D ${w.D}`,
        keywords: Array.isArray(w.keywords) ? [...w.keywords] : [],
        meanDmg,
        dmgPerWeapon: meanDmg / testCount,
        meanSlain,
        wipeProb
      });
    }
    weaponComparisons.sort((a, b) => (b.meanDmg - a.meanDmg) || (b.dmgPerWeapon - a.dmgPerWeapon));

    return {
      mode,
      trials: perTrials,
      baseline,
      leaders: leaderRows,
      bestLeader: leaderRows[0] || null,
      weaponComparisons
    };
  }

  // =========================================================================
  // 23. v6.0.0 "POP THE TRANSPORT" FULL-CHAIN SIMULATOR
  //     Stage 1: Wave #1 vs Transport → Stage 2: Deadly Demise + Normal/Emergency
  //     Disembarkation Crash MWs (Passengers become Battle-shocked!) →
  //     Stage 3: Optional Wave #2 Follow-Up Volley into Disembarked Passengers
  // =========================================================================
  function simulatePopTheTransport(cfg) {
    const c = cfg || {};
    const wave1Attacker = c.wave1Attacker || null;
    const transport = c.transport || null;
    const passengers = c.passengers || null;
    if (!wave1Attacker || !transport || !passengers) {
      throw new Error('simulatePopTheTransport requires wave1Attacker, transport, and passengers');
    }

    const mode = (c.mode === 'fighting' || c.mode === 'both') ? c.mode : 'shooting';
    const wave2Attacker = c.wave2Attacker || null;
    const wave2Mode = (c.wave2Mode === 'fighting' || c.wave2Mode === 'both')
      ? c.wave2Mode
      : (c.wave2Mode === 'shooting' ? 'shooting' : mode);
    const emergencyDisembark = Boolean(c.emergencyDisembark);
    const crashFailThreshold = emergencyDisembark ? 3 : 1; // 11th Ed: 1s normally, 1–3 on Emergency Disembarkation
    const trials = Math.max(200, Math.min(10000, Number(c.trials) || 2500));
    const rng = createRng(c.seed !== undefined ? c.seed : 62001);
    const combatDistance = Number(c.combatDistance) > 0 ? Number(c.combatDistance) : undefined;

    const w1Opts = { ...(c.wave1Options || {}) };
    const tOpts = { ...(c.transportOptions || {}), models: 1 };
    const passModels = Math.max(1, Number(c.passengerModels !== undefined ? c.passengerModels : passengers.models) || 1);
    // 11th Ed Core Rules: passengers disembarking from a destroyed Transport are ALWAYS Battle-shocked!
    const pOpts = { ...(c.passengerOptions || {}), models: passModels, battleShocked: true };
    const w2Opts = { ...(c.wave2Options || {}) };

    const transOptsWrap = { attacker: w1Opts, defender: tOpts };
    if (combatDistance !== undefined) transOptsWrap.combatDistance = combatDistance;

    const effTransShoot = computeEffectiveDefender(transport, 'shooting', tOpts);
    const effTransFight = computeEffectiveDefender(transport, 'fighting', tOpts);
    const transMaxHp = Math.max(1, ((effTransShoot.models - 1) * effTransShoot.W + effTransShoot.woundedFirstModelHp) + (effTransShoot.leaderTotalHp || 0));
    const transportPts = Math.max(1, Number(c.transportPts) || Number(transport.pts) || 85);

    const w1ShootWeapons = (mode === 'shooting' || mode === 'both') ? getActiveWeaponsForPhase(wave1Attacker, 'shooting') : [];
    const w1FightWeapons = (mode === 'fighting' || mode === 'both') ? getActiveWeaponsForPhase(wave1Attacker, 'fighting') : [];
    const w1ShootEff = w1ShootWeapons.map((w) => computeEffectiveWeapon(w, wave1Attacker, transport, 'shooting', 1, transOptsWrap));
    const w1FightEff = w1FightWeapons.map((w) => computeEffectiveWeapon(w, wave1Attacker, transport, 'fighting', 1, transOptsWrap));
    const w1GrenOn = hasStratFlag(w1Opts, 'useGrenades', 'useGrenades', wave1Attacker);
    const w1TsOn = hasStratFlag(w1Opts, 'useTankShock', 'useTankShock', wave1Attacker);
    const w1ChargeMws = getActiveChargeMortalAbilities(wave1Attacker, w1Opts);
    const w1Charged = w1Opts.charged !== false;
    const w1SelfState = {
      survivingModels: Math.max(1, Number(w1Opts.models !== undefined ? w1Opts.models : wave1Attacker.models) || 1),
      leaderModels: Array.isArray(wave1Attacker.attachedLeaders) ? wave1Attacker.attachedLeaders.length : (wave1Attacker.attachedLeader ? 1 : 0),
      woundedModelHp: Math.max(1, Number(wave1Attacker.stats && wave1Attacker.stats.W) || 1),
      maxW: Math.max(1, Number(wave1Attacker.stats && wave1Attacker.stats.W) || 1)
    };

    const ddExpr = getDeadlyDemiseExpr(transport);
    const ddParsed = ddExpr ? parseDiceExpr(ddExpr) : null;

    const effPassShoot = computeEffectiveDefender(passengers, 'shooting', pOpts);
    const effPassFight = computeEffectiveDefender(passengers, 'fighting', pOpts);
    const passStartTotalModels = effPassShoot.models + (effPassShoot.leaderModels || 0);
    const passMaxHp = Math.max(1, ((effPassShoot.models - 1) * effPassShoot.W + effPassShoot.woundedFirstModelHp) + (effPassShoot.leaderTotalHp || 0));
    const basePassModels = Math.max(1, Number(passengers.models) || 1);
    const passengerPts = Math.max(1, Number(c.passengerPts) || Math.round((Number(passengers.pts) || 100) * (passModels / basePassModels)));

    // Pre-cache Wave #2 effective weapons by surviving passenger model count bucket (for dynamic Blast / Cleave!)
    const w2OptsWrap = { attacker: w2Opts, defender: pOpts };
    if (combatDistance !== undefined) w2OptsWrap.combatDistance = combatDistance;
    const w2ShootWeapons = (wave2Attacker && (wave2Mode === 'shooting' || wave2Mode === 'both'))
      ? getActiveWeaponsForPhase(wave2Attacker, 'shooting')
      : [];
    const w2FightWeapons = (wave2Attacker && (wave2Mode === 'fighting' || wave2Mode === 'both'))
      ? getActiveWeaponsForPhase(wave2Attacker, 'fighting')
      : [];
    const w2ShootByBucket = new Map();
    const w2FightByBucket = new Map();
    if (wave2Attacker) {
      for (let m = 1; m <= passStartTotalModels; m++) {
        const b = Math.floor(m / 5);
        if (w2ShootWeapons.length && !w2ShootByBucket.has(b)) {
          w2ShootByBucket.set(b, w2ShootWeapons.map((w) => computeEffectiveWeapon(w, wave2Attacker, passengers, 'shooting', m, w2OptsWrap)));
        }
        if (w2FightWeapons.length && !w2FightByBucket.has(b)) {
          w2FightByBucket.set(b, w2FightWeapons.map((w) => computeEffectiveWeapon(w, wave2Attacker, passengers, 'fighting', m, w2OptsWrap)));
        }
      }
    }
    const w2GrenOn = wave2Attacker ? hasStratFlag(w2Opts, 'useGrenades', 'useGrenades', wave2Attacker) : false;
    const w2TsOn = wave2Attacker ? hasStratFlag(w2Opts, 'useTankShock', 'useTankShock', wave2Attacker) : false;
    const w2ChargeMws = wave2Attacker ? getActiveChargeMortalAbilities(wave2Attacker, w2Opts) : [];
    const w2Charged = w2Opts.charged !== false;
    const w2SelfState = wave2Attacker ? {
      survivingModels: Math.max(1, Number(w2Opts.models !== undefined ? w2Opts.models : wave2Attacker.models) || 1),
      leaderModels: Array.isArray(wave2Attacker.attachedLeaders) ? wave2Attacker.attachedLeaders.length : (wave2Attacker.attachedLeader ? 1 : 0),
      woundedModelHp: Math.max(1, Number(wave2Attacker.stats && wave2Attacker.stats.W) || 1),
      maxW: Math.max(1, Number(wave2Attacker.stats && wave2Attacker.stats.W) || 1)
    } : null;

    let poppedCount = 0;
    let sumTransDmg = 0;
    let ddTriggers = 0;
    let sumDdMw = 0;
    let sumCrashMw = 0;
    let sumCrashSlain = 0;
    let sumW2Dmg = 0;
    let sumW2Slain = 0;
    let sumPassTotalSlain = 0;
    let sumPassTotalDmg = 0;
    let passWipeCount = 0;

    for (let t = 0; t < trials; t++) {
      // STAGE 1: Wave #1 attacks Transport
      const tState = createUnitCombatState(effTransShoot);
      let tDmg = 0;
      const cp1 = { atkUsed: false, defUsed: false };

      if ((mode === 'shooting' || mode === 'both') && w1GrenOn && (tState.survivingModels + tState.leaderModels) > 0) {
        let gMw = 0;
        for (let g = 0; g < 6; g++) if (rollD(6, rng) >= 4) gMw++;
        if (gMw > 0) tDmg += applyMortalWoundsToState(gMw, tState, effTransShoot, rng, false).totalDamageApplied;
      }
      if (w1ShootEff.length && (tState.survivingModels + tState.leaderModels) > 0) {
        for (let i = 0; i < w1ShootEff.length; i++) {
          tDmg += resolveWeaponInstance(w1ShootEff[i], tState, rng, false, cp1).damageDealt;
        }
      }
      if ((mode === 'fighting' || mode === 'both') && w1TsOn && w1Charged && (tState.survivingModels + tState.leaderModels) > 0) {
        const tsDice = Math.max(1, Number(wave1Attacker.stats && wave1Attacker.stats.T) || 8);
        let tsMw = 0;
        for (let g = 0; g < tsDice; g++) if (rollD(6, rng) >= 5) tsMw++;
        tsMw = Math.min(6, tsMw);
        if (tsMw > 0) tDmg += applyMortalWoundsToState(tsMw, tState, effTransFight, rng, false).totalDamageApplied;
      }
      if ((mode === 'fighting' || mode === 'both') && w1ChargeMws.length && w1Charged && (tState.survivingModels + tState.leaderModels) > 0) {
        for (let ci = 0; ci < w1ChargeMws.length; ci++) {
          if ((tState.survivingModels + tState.leaderModels) <= 0) break;
          const cm = rollSingleChargeMortalSpec(w1ChargeMws[ci].spec, wave1Attacker, w1SelfState, rng);
          if (cm.mw > 0) tDmg += applyMortalWoundsToState(cm.mw, tState, effTransFight, rng, false).totalDamageApplied;
        }
      }
      if (w1FightEff.length && (tState.survivingModels + tState.leaderModels) > 0) {
        const cp1f = { atkUsed: false, defUsed: false };
        for (let i = 0; i < w1FightEff.length; i++) {
          tDmg += resolveWeaponInstance(w1FightEff[i], tState, rng, false, cp1f).damageDealt;
        }
      }
      sumTransDmg += Math.min(transMaxHp, tDmg);

      const popped = (tState.survivingModels + tState.leaderModels) <= 0;
      if (!popped) continue;
      poppedCount++;

      // STAGE 2A: Deadly Demise (resolved before disembarkation — nearby units splash MWs)
      if (ddParsed && rollD(6, rng) === 6) {
        ddTriggers++;
        sumDdMw += rollDiceExpr(ddParsed, rng);
      }

      // STAGE 2B: Disembarkation Crash Rolls (1D6 per passenger model: 1 = 1 MW; Emergency = 1-3 = 1 MW)
      const pState = createUnitCombatState(effPassShoot);
      let crashFails = 0;
      for (let m = 0; m < passStartTotalModels; m++) {
        if (rollD(6, rng) <= crashFailThreshold) crashFails++;
      }
      let trialCrashDmg = 0;
      let trialCrashSlain = 0;
      if (crashFails > 0) {
        const cr = applyMortalWoundsToState(crashFails, pState, effPassShoot, rng, false);
        trialCrashDmg = cr.totalDamageApplied;
        trialCrashSlain = cr.modelsSlainNow;
      }
      sumCrashMw += trialCrashDmg;
      sumCrashSlain += trialCrashSlain;

      // STAGE 3: Optional Wave #2 Follow-Up into Surviving Battle-shocked Passengers
      let trialW2Dmg = 0;
      let trialW2Slain = 0;
      const aliveAfterCrash = pState.survivingModels + pState.leaderModels;
      if (wave2Attacker && aliveAfterCrash > 0) {
        const cp2s = { atkUsed: false, defUsed: false };
        if ((wave2Mode === 'shooting' || wave2Mode === 'both') && w2GrenOn && (pState.survivingModels + pState.leaderModels) > 0) {
          let gMw = 0;
          for (let g = 0; g < 6; g++) if (rollD(6, rng) >= 4) gMw++;
          if (gMw > 0) {
            const gr = applyMortalWoundsToState(gMw, pState, effPassShoot, rng, false);
            trialW2Dmg += gr.totalDamageApplied;
            trialW2Slain += gr.modelsSlainNow;
          }
        }
        if (w2ShootWeapons.length && (pState.survivingModels + pState.leaderModels) > 0) {
          const b = Math.floor((pState.survivingModels + pState.leaderModels) / 5);
          const list = w2ShootByBucket.get(b) || w2ShootByBucket.get(0) || [];
          for (let i = 0; i < list.length; i++) {
            const r = resolveWeaponInstance(list[i], pState, rng, false, cp2s);
            trialW2Dmg += r.damageDealt;
            trialW2Slain += r.modelsSlain;
          }
        }
        if ((wave2Mode === 'fighting' || wave2Mode === 'both') && w2TsOn && w2Charged && (pState.survivingModels + pState.leaderModels) > 0) {
          const tsDice = Math.max(1, Number(wave2Attacker.stats && wave2Attacker.stats.T) || 8);
          let tsMw = 0;
          for (let g = 0; g < tsDice; g++) if (rollD(6, rng) >= 5) tsMw++;
          tsMw = Math.min(6, tsMw);
          if (tsMw > 0) {
            const tsr = applyMortalWoundsToState(tsMw, pState, effPassFight, rng, false);
            trialW2Dmg += tsr.totalDamageApplied;
            trialW2Slain += tsr.modelsSlainNow;
          }
        }
        if ((wave2Mode === 'fighting' || wave2Mode === 'both') && w2ChargeMws.length && w2Charged && (pState.survivingModels + pState.leaderModels) > 0) {
          for (let ci = 0; ci < w2ChargeMws.length; ci++) {
            if ((pState.survivingModels + pState.leaderModels) <= 0) break;
            const cm = rollSingleChargeMortalSpec(w2ChargeMws[ci].spec, wave2Attacker, w2SelfState, rng);
            if (cm.mw > 0) {
              const cr2 = applyMortalWoundsToState(cm.mw, pState, effPassFight, rng, false);
              trialW2Dmg += cr2.totalDamageApplied;
              trialW2Slain += cr2.modelsSlainNow;
            }
          }
        }
        if (w2FightWeapons.length && (pState.survivingModels + pState.leaderModels) > 0) {
          const cp2f = { atkUsed: false, defUsed: false };
          const b = Math.floor((pState.survivingModels + pState.leaderModels) / 5);
          const list = w2FightByBucket.get(b) || w2FightByBucket.get(0) || [];
          for (let i = 0; i < list.length; i++) {
            const r = resolveWeaponInstance(list[i], pState, rng, false, cp2f);
            trialW2Dmg += r.damageDealt;
            trialW2Slain += r.modelsSlain;
          }
        }
      }

      sumW2Dmg += trialW2Dmg;
      sumW2Slain += trialW2Slain;
      sumPassTotalDmg += Math.min(passMaxHp, trialCrashDmg + trialW2Dmg);
      sumPassTotalSlain += Math.min(passStartTotalModels, trialCrashSlain + trialW2Slain);
      if ((pState.survivingModels + pState.leaderModels) <= 0) {
        passWipeCount++;
      }
    }

    const popProb = poppedCount / trials;
    const denomPop = Math.max(1, poppedCount);
    const transportMeanDmg = sumTransDmg / trials;
    const deadlyDemiseProb = ddTriggers / trials;
    const deadlyDemiseMeanMw = sumDdMw / trials;
    const deadlyDemiseMeanMwWhenPopped = poppedCount > 0 ? sumDdMw / denomPop : 0;
    const crashMeanMw = sumCrashMw / trials;
    const crashMeanMwWhenPopped = poppedCount > 0 ? sumCrashMw / denomPop : 0;
    const crashMeanSlain = sumCrashSlain / trials;
    const crashMeanSlainWhenPopped = poppedCount > 0 ? sumCrashSlain / denomPop : 0;
    const wave2MeanDmg = sumW2Dmg / trials;
    const wave2MeanDmgWhenPopped = poppedCount > 0 ? sumW2Dmg / denomPop : 0;
    const wave2MeanSlain = sumW2Slain / trials;
    const wave2MeanSlainWhenPopped = poppedCount > 0 ? sumW2Slain / denomPop : 0;
    const passengerTotalSlain = sumPassTotalSlain / trials;
    const passengerTotalSlainWhenPopped = poppedCount > 0 ? sumPassTotalSlain / denomPop : 0;
    const passengerSurvivingModels = Math.max(0, passStartTotalModels - passengerTotalSlain);
    const passengerWipeProb = passWipeCount / trials;
    const passengerWipeProbWhenPopped = poppedCount > 0 ? passWipeCount / denomPop : 0;

    const expTransPts = Math.min(transportPts, (transportMeanDmg / transMaxHp) * transportPts);
    const expPassPts = Math.min(passengerPts, ((sumPassTotalDmg / trials) / passMaxHp) * passengerPts);

    return {
      trials,
      mode,
      wave2Mode,
      emergencyDisembark,
      crashFailThreshold,
      passengersBattleShocked: true,
      wave1Name: wave1Attacker.name,
      transportName: transport.name,
      transportPts,
      transportMaxHp: transMaxHp,
      transportMeanDmg,
      popProb,
      deadlyDemiseExpr: ddExpr,
      deadlyDemiseProb,
      deadlyDemiseMeanMw,
      deadlyDemiseMeanMwWhenPopped,
      passengerName: passengers.name,
      passengerModels: passStartTotalModels,
      passengerPts,
      passengerMaxHp: passMaxHp,
      crashMeanMw,
      crashMeanMwWhenPopped,
      crashMeanSlain,
      crashMeanSlainWhenPopped,
      wave2Name: wave2Attacker ? wave2Attacker.name : null,
      wave2MeanDmg,
      wave2MeanDmgWhenPopped,
      wave2MeanSlain,
      wave2MeanSlainWhenPopped,
      passengerTotalSlain,
      passengerTotalSlainWhenPopped,
      passengerSurvivingModels,
      passengerWipeProb,
      passengerWipeProbWhenPopped,
      fullComboWipeProb: passengerWipeProb,
      totalPtsDestroyed: expTransPts + expPassPts
    };
  }

  // =========================================================================
  // 24. v7.0.0 FIRE OVERWATCH TRAP & POST-OVERWATCH CHARGE SIMULATOR
  // =========================================================================
  function simulateOverwatchTrap(cfg) {
    const c = cfg || {};
    const charger = c.charger || null;
    const overwatcher = c.overwatcher || null;
    if (!charger || !overwatcher) {
      throw new Error('simulateOverwatchTrap requires charger and overwatcher units');
    }

    const trials = Math.max(200, Math.min(10000, Number(c.trials) || 2500));
    const rng = createRng(c.seed !== undefined ? c.seed : 70001);
    const chargeEnabled = c.chargeEnabled !== false;
    const chargeDistance = Math.max(2, Math.min(12, Number(c.chargeDistance) || 7));
    const chargeReroll = Boolean(c.chargeReroll);
    const combatDistance = Number(c.combatDistance) > 0 ? Number(c.combatDistance) : chargeDistance;
    const owOutOfRange24 = combatDistance > 24;

    const chgOpts = { ...(c.chargerOptions || {}) };
    const owOpts = { ...(c.overwatcherOptions || {}) };
    const chgStartModels = Math.max(1, Number(chgOpts.models !== undefined ? chgOpts.models : charger.models) || 1);
    const owStartModels = Math.max(1, Number(owOpts.models !== undefined ? owOpts.models : overwatcher.models) || 1);

    const effChgDef = computeEffectiveDefender(charger, 'shooting', { ...chgOpts, models: chgStartModels });
    const chgTotalStartModels = effChgDef.models + (effChgDef.leaderModels || 0);
    const chgMaxHp = Math.max(1, ((effChgDef.models - 1) * effChgDef.W + effChgDef.woundedFirstModelHp) + (effChgDef.leaderTotalHp || 0));

    const effOwDefFight = computeEffectiveDefender(overwatcher, 'fighting', { ...owOpts, models: owStartModels });
    const owTotalStartModels = effOwDefFight.models + (effOwDefFight.leaderModels || 0);
    const owMaxHp = Math.max(1, ((effOwDefFight.models - 1) * effOwDefFight.W + effOwDefFight.woundedFirstModelHp) + (effOwDefFight.leaderTotalHp || 0));

    const coreOwMin = Number(getActiveCoreRuleOverrides().overwatchHitOn) === 5 ? 5 : 6;
    const unitOwMin = getActiveUnitOverwatchThreshold(overwatcher, owOpts, true);
    const overwatchHitOn = Math.min(coreOwMin, unitOwMin);
    const owBlockedByTitanic = normalizeKeywords(overwatcher.keywords).includes('TITANIC');
    const owBlockedByBattleShock = Boolean(owOpts.battleShocked);
    // Official 11th Ed + GW Rules Commentary (Out-of-Phase Rules): Big Guns Never Tire applies only in your Shooting phase, and engaged Pistols can only target units already in Engagement Range — so an engaged unit cannot Fire Overwatch at a charging unit!
    const owBlockedByEngaged = Boolean(owOpts.engaged);
    // Official GW Rules Commentary (Out-of-Phase Rules): Firing Deck X only applies in your Shooting phase — embarked weapons CANNOT fire Fire Overwatch!
    const rawOwShootWeapons = (owOutOfRange24 || owBlockedByTitanic || owBlockedByBattleShock || owBlockedByEngaged) ? [] : getActiveWeaponsForPhase(overwatcher, 'shooting');
    const owSkippedFiringDeckCount = rawOwShootWeapons.filter((w) => Boolean(w && w.isFiringDeckWeapon)).length;
    const owShootWeapons = rawOwShootWeapons.filter((w) => !(w && w.isFiringDeckWeapon));
    const hasTorrent = owShootWeapons.some((w) => (w.abilities || []).some((a) => a && a.id === 'TORRENT'));

    const owOptionsWrap = {
      overwatchMode: true,
      combatDistance,
      attacker: { ...owOpts, models: owStartModels, overwatchMode: true },
      defender: { ...chgOpts, models: chgStartModels }
    };
    const owEffList = owShootWeapons.map((w) => computeEffectiveWeapon(w, overwatcher, charger, 'shooting', chgTotalStartModels, owOptionsWrap));
    const owActiveWeaponCount = owEffList.filter((ew) => ew && !ew.outOfRange).length;

    // Precompute surviving charger melee weapons for every (bodyModels, leaderAlive) combination
    const chgFightWeapons = getActiveWeaponsForPhase(charger, 'fighting');
    const fightCache = new Map();
    const chgFightOptsBase = {
      attacker: { ...chgOpts, charged: true },
      defender: { ...owOpts, models: owStartModels }
    };
    const getSurvivingMeleeEffList = (aliveBody, aliveLeader) => {
      const key = `${aliveBody}:${aliveLeader > 0 ? 1 : 0}`;
      if (fightCache.has(key)) return fightCache.get(key);
      const list = [];
      for (const w of chgFightWeapons) {
        let cnt = 0;
        if (w.isLeaderWeapon) {
          cnt = aliveLeader > 0 ? Number(w.count) || 1 : 0;
        } else {
          cnt = aliveBody > 0 ? scaleWeaponCountForSurvivors(w, chgStartModels, aliveBody) : 0;
        }
        if (cnt <= 0) continue;
        list.push(computeEffectiveWeapon({ ...w, count: cnt }, charger, overwatcher, 'fighting', owTotalStartModels, chgFightOptsBase));
      }
      fightCache.set(key, list);
      return list;
    };

    const chgTsOn = hasStratFlag(chgOpts, 'useTankShock', 'useTankShock', charger);
    const chgChargeMws = getActiveChargeMortalAbilities(charger, chgOpts);

    // Baseline melee output if charger arrives completely untouched
    const baseFightList = getSurvivingMeleeEffList(effChgDef.models, effChgDef.leaderModels || 0);
    let sumBaseMeleeDmg = 0;
    let baseWipeCount = 0;
    const baseTrials = Math.min(800, trials);
    for (let t = 0; t < baseTrials; t++) {
      const st = createUnitCombatState(effOwDefFight);
      let d = 0;
      const cp = { atkUsed: false, defUsed: false };
      if (chgTsOn && (st.survivingModels + st.leaderModels) > 0) {
        const tsDice = Math.max(1, Number(charger.stats && charger.stats.T) || 8);
        let mw = 0;
        for (let g = 0; g < tsDice; g++) if (rollD(6, rng) >= 5) mw++;
        mw = Math.min(6, mw);
        if (mw > 0) d += applyMortalWoundsToState(mw, st, effOwDefFight, rng, false).totalDamageApplied;
      }
      if (chgChargeMws.length && (st.survivingModels + st.leaderModels) > 0) {
        const fullSelf = { survivingModels: effChgDef.models, leaderModels: effChgDef.leaderModels || 0, woundedModelHp: effChgDef.W, maxW: effChgDef.W };
        for (let ci = 0; ci < chgChargeMws.length; ci++) {
          if ((st.survivingModels + st.leaderModels) <= 0) break;
          const cm = rollSingleChargeMortalSpec(chgChargeMws[ci].spec, charger, fullSelf, rng);
          if (cm.mw > 0) d += applyMortalWoundsToState(cm.mw, st, effOwDefFight, rng, false).totalDamageApplied;
        }
      }
      for (let i = 0; i < baseFightList.length; i++) {
        if ((st.survivingModels + st.leaderModels) <= 0) break;
        d += resolveWeaponInstance(baseFightList[i], st, rng, false, cp).damageDealt;
      }
      sumBaseMeleeDmg += Math.min(owMaxHp, d);
      if ((st.survivingModels + st.leaderModels) <= 0) baseWipeCount++;
    }
    const baseMeleeMeanDmg = sumBaseMeleeDmg / baseTrials;
    const baseTargetWipeProb = baseWipeCount / baseTrials;

    // Main Overwatch Trap Monte Carlo Loop
    let sumOwDmg = 0;
    let sumOwSlain = 0;
    let owWipeCount = 0;
    let chargeOkCount = 0;
    let connectedCount = 0;
    let sumPostDmg = 0;
    let sumPostSlain = 0;
    let postWipeCount = 0;

    for (let t = 0; t < trials; t++) {
      // Stage 1: Fire Overwatch
      const cState = createUnitCombatState(effChgDef);
      let owDmg = 0;
      let owSlain = 0;
      const cpOw = { atkUsed: false, defUsed: false };
      for (let i = 0; i < owEffList.length; i++) {
        if ((cState.survivingModels + cState.leaderModels) <= 0) break;
        const r = resolveWeaponInstance(owEffList[i], cState, rng, false, cpOw);
        owDmg += r.damageDealt;
        owSlain += r.modelsSlain;
      }
      sumOwDmg += Math.min(chgMaxHp, owDmg);
      sumOwSlain += Math.min(chgTotalStartModels, owSlain);

      const aliveAfterOw = cState.survivingModels + cState.leaderModels;
      if (aliveAfterOw <= 0) {
        owWipeCount++;
        continue;
      }

      // Stage 2: Charge Roll
      let madeCharge = true;
      if (chargeEnabled) {
        let roll = rollD(6, rng) + rollD(6, rng);
        if (roll < chargeDistance && chargeReroll) {
          roll = rollD(6, rng) + rollD(6, rng);
        }
        madeCharge = roll >= chargeDistance;
      }
      if (!madeCharge) continue;
      chargeOkCount++;
      connectedCount++;

      // Stage 3: Surviving Charger Melee Follow-Up
      const tState = createUnitCombatState(effOwDefFight);
      let mDmg = 0;
      let mSlain = 0;
      const cpM = { atkUsed: false, defUsed: false };
      if (chgTsOn && (tState.survivingModels + tState.leaderModels) > 0) {
        const tsDice = Math.max(1, Number(charger.stats && charger.stats.T) || 8);
        let mw = 0;
        for (let g = 0; g < tsDice; g++) if (rollD(6, rng) >= 5) mw++;
        mw = Math.min(6, mw);
        if (mw > 0) {
          const r = applyMortalWoundsToState(mw, tState, effOwDefFight, rng, false);
          mDmg += r.totalDamageApplied;
          mSlain += r.modelsSlainNow;
        }
      }
      if (chgChargeMws.length && (tState.survivingModels + tState.leaderModels) > 0) {
        for (let ci = 0; ci < chgChargeMws.length; ci++) {
          if ((tState.survivingModels + tState.leaderModels) <= 0) break;
          const cm = rollSingleChargeMortalSpec(chgChargeMws[ci].spec, charger, cState, rng);
          if (cm.mw > 0) {
            const r = applyMortalWoundsToState(cm.mw, tState, effOwDefFight, rng, false);
            mDmg += r.totalDamageApplied;
            mSlain += r.modelsSlainNow;
          }
        }
      }
      const survList = getSurvivingMeleeEffList(cState.survivingModels, cState.leaderModels);
      for (let i = 0; i < survList.length; i++) {
        if ((tState.survivingModels + tState.leaderModels) <= 0) break;
        const r = resolveWeaponInstance(survList[i], tState, rng, false, cpM);
        mDmg += r.damageDealt;
        mSlain += r.modelsSlain;
      }
      sumPostDmg += Math.min(owMaxHp, mDmg);
      sumPostSlain += Math.min(owTotalStartModels, mSlain);
      if ((tState.survivingModels + tState.leaderModels) <= 0) postWipeCount++;
    }

    const owMeanDmg = sumOwDmg / trials;
    const owMeanSlain = sumOwSlain / trials;
    const owWipeProb = owWipeCount / trials;
    const chargerSurvivalProb = 1 - owWipeProb;
    const chargerSurvivingModels = Math.max(0, chgTotalStartModels - owMeanSlain);
    const chargeAndSurviveProb = connectedCount / trials;
    const postOwMeleeMeanDmg = sumPostDmg / trials;
    const postOwMeleeMeanDmgWhenConnected = connectedCount > 0 ? sumPostDmg / connectedCount : 0;
    const postOwMeleeMeanSlain = sumPostSlain / trials;
    const postOwTargetWipeProb = postWipeCount / trials;
    const postOwTargetWipeWhenConnected = connectedCount > 0 ? postWipeCount / connectedCount : 0;
    // When Overwatch dealt 0 damage (blocked / out of range / 0 casualties on untouched models), eliminate Monte Carlo baseline noise so lost % is cleanly 0%!
    const effBaseMeleeMeanDmg = (sumOwDmg === 0 && connectedCount > 0) ? postOwMeleeMeanDmgWhenConnected : baseMeleeMeanDmg;
    const effBaseTargetWipeProb = (sumOwDmg === 0 && connectedCount > 0) ? postOwTargetWipeWhenConnected : baseTargetWipeProb;
    const meleeDmgLostPct = (sumOwDmg === 0 || effBaseMeleeMeanDmg <= 0.05)
      ? 0
      : Math.max(0, Math.min(100, ((effBaseMeleeMeanDmg - postOwMeleeMeanDmgWhenConnected) / effBaseMeleeMeanDmg) * 100));

    let verdict = '✅ Safe to Charge';
    if (owBlockedByTitanic) verdict = '✅ Overwatch Blocked (TITANIC Unit)';
    else if (owBlockedByBattleShock) verdict = '✅ Overwatch Blocked (Enemy Battle-shocked)';
    else if (owBlockedByEngaged) verdict = '✅ Overwatch Blocked (Engaged in Melee)';
    else if (owOutOfRange24) verdict = '✅ Out of 24" Overwatch Range';
    else if (owActiveWeaponCount === 0) verdict = '✅ No Ranged Weapons in Range';
    else if (owWipeProb >= 0.45 || owMeanSlain >= chgTotalStartModels * 0.55) verdict = '☠️ Lethal Overwatch Trap';
    else if (owMeanSlain >= chgTotalStartModels * 0.25 || owMeanDmg >= chgMaxHp * 0.30) verdict = '⚠️ Dangerous Overwatch';
    else if (owMeanDmg >= chgMaxHp * 0.12) verdict = '🟡 Moderate Chip Risk';

    return {
      trials,
      chargerName: charger.name,
      overwatcherName: overwatcher.name,
      chargerStartModels: chgTotalStartModels,
      chargerMaxHp: chgMaxHp,
      overwatcherStartModels: owTotalStartModels,
      overwatcherMaxHp: owMaxHp,
      overwatchHitOn,
      hasTorrent,
      owBlockedByTitanic,
      owBlockedByBattleShock,
      owBlockedByEngaged,
      owSkippedFiringDeckCount,
      owOutOfRange24,
      owActiveWeaponCount,
      combatDistance,
      chargeEnabled,
      chargeDistance,
      chargeReroll,
      owMeanDmg,
      owMeanSlain,
      owWipeProb,
      chargerSurvivalProb,
      chargerSurvivingModels,
      chargeSuccessProb: (trials - owWipeCount) > 0 ? chargeOkCount / (trials - owWipeCount) : 0,
      chargeAndSurviveProb,
      postOwMeleeMeanDmg,
      postOwMeleeMeanDmgWhenConnected,
      postOwMeleeMeanSlain,
      postOwTargetWipeProb,
      postOwTargetWipeWhenConnected,
      baseMeleeMeanDmg: effBaseMeleeMeanDmg,
      baseTargetWipeProb: effBaseTargetWipeProb,
      meleeDmgLostPct,
      verdict
    };
  }

  // =========================================================================
  // 25. v7.0.0 2D TOUGHNESS × SAVE KILL-PROFILE HEATMAP
  // =========================================================================
  function computeKillProfileHeatmap(cfg) {
    const c = cfg || {};
    const attacker = c.attacker || null;
    if (!attacker) {
      return { mode: c.mode || 'shooting', toughnessList: [], saveProfiles: [], rows: [], maxDmg: 0, bestCell: null, worstCell: null, sweetSpotSummary: '' };
    }
    const mode = (c.mode === 'fighting' || c.mode === 'both') ? c.mode : 'shooting';
    const atkOpts = { ...(c.attackerOptions || {}) };
    const combatDistance = Number(c.combatDistance) > 0 ? Number(c.combatDistance) : undefined;
    const defCover = Boolean(c.defenderCover);
    const defAoc = Boolean(c.defenderAoc);
    const toughnessList = Array.isArray(c.toughnessList) && c.toughnessList.length
      ? c.toughnessList
      : [3, 4, 5, 6, 7, 8, 9, 10, 12, 14];
    const saveProfiles = Array.isArray(c.saveProfiles) && c.saveProfiles.length
      ? c.saveProfiles
      : [
          { id: 'sv6', label: '6+', Sv: 6, Inv: null, W: 1, models: 20, forceVehicle: false },
          { id: 'sv5', label: '5+', Sv: 5, Inv: null, W: 1, models: 10, forceVehicle: false },
          { id: 'sv4', label: '4+', Sv: 4, Inv: null, W: 2, models: 10, forceVehicle: false },
          { id: 'sv3', label: '3+', Sv: 3, Inv: null, W: 2, models: 10, forceVehicle: false },
          { id: 'sv2', label: '2+', Sv: 2, Inv: null, W: 3, models: 5, forceVehicle: false },
          { id: 'sv2i4', label: '2+/4++', Sv: 2, Inv: 4, W: 3, models: 5, forceVehicle: false },
          { id: 'sv3i5v', label: '3+/5++ Veh', Sv: 3, Inv: 5, W: 12, models: 1, forceVehicle: true }
        ];

    const shootWpns = (mode === 'shooting' || mode === 'both') ? getActiveWeaponsForPhase(attacker, 'shooting') : [];
    const fightWpns = (mode === 'fighting' || mode === 'both') ? getActiveWeaponsForPhase(attacker, 'fighting') : [];

    const rows = [];
    let maxDmg = 0;
    let minDmg = Infinity;
    let bestCell = null;
    let worstCell = null;

    for (const T of toughnessList) {
      const cells = [];
      for (const sp of saveProfiles) {
        const isVeh = Boolean(sp.forceVehicle || T >= 9);
        const synDef = {
          id: `hm-t${T}-${sp.id}`,
          name: `T${T} ${sp.label}`,
          faction: 'Neutral',
          pts: 100,
          models: isVeh ? 1 : (sp.models || 5),
          keywords: isVeh ? ['VEHICLE'] : ['INFANTRY'],
          stats: { M: 6, T, Sv: sp.Sv, Inv: sp.Inv || null, W: isVeh ? 12 : (sp.W || 2), Ld: 7, OC: 1 },
          abilities: [],
          weapons: []
        };
        const optsWrap = {
          attacker: { ...atkOpts, charged: mode !== 'shooting' ? (atkOpts.charged !== false) : Boolean(atkOpts.charged) },
          defender: { models: synDef.models, inCover: defCover, armorOfContempt: defAoc }
        };
        if (combatDistance !== undefined) optsWrap.combatDistance = combatDistance;

        let dmg = 0;
        for (const w of shootWpns) {
          const ew = computeEffectiveWeapon(w, attacker, synDef, 'shooting', synDef.models, optsWrap);
          dmg += Number(ew && ew.analytical && ew.analytical.rawDamage) || 0;
        }
        for (const w of fightWpns) {
          const ew = computeEffectiveWeapon(w, attacker, synDef, 'fighting', synDef.models, optsWrap);
          dmg += Number(ew && ew.analytical && ew.analytical.rawDamage) || 0;
        }
        const cell = {
          T,
          saveId: sp.id,
          saveLabel: sp.label,
          isVehicle: isVeh,
          meanDmg: dmg,
          heatRatio: 0,
          tier: 'low'
        };
        if (dmg > maxDmg) { maxDmg = dmg; bestCell = cell; }
        if (dmg < minDmg) { minDmg = dmg; worstCell = cell; }
        cells.push(cell);
      }
      rows.push({ T, isVehicleBand: T >= 9, cells });
    }

    const denom = Math.max(0.01, maxDmg);
    for (const row of rows) {
      for (const cell of row.cells) {
        cell.heatRatio = Math.max(0, Math.min(1, cell.meanDmg / denom));
        cell.tier = cell.heatRatio >= 0.65 ? 'high' : (cell.heatRatio >= 0.30 ? 'med' : 'low');
      }
    }

    const sweetSpotSummary = bestCell && maxDmg > 0
      ? `Peak Output: ${bestCell.meanDmg.toFixed(1)} raw dmg vs T${bestCell.T} ${bestCell.saveLabel} · Toughest Wall: ${worstCell.meanDmg.toFixed(1)} vs T${worstCell.T} ${worstCell.saveLabel}`
      : 'No active weapons in this phase.';

    return {
      mode,
      attackerName: attacker.name,
      defenderCover: defCover,
      defenderAoc: defAoc,
      toughnessList,
      saveProfiles,
      rows,
      maxDmg,
      minDmg: Number.isFinite(minDmg) ? minDmg : 0,
      bestCell,
      worstCell,
      sweetSpotSummary
    };
  }

  return {
    DEFAULT_CORE_RULE_OVERRIDES,
    getActiveCoreRuleOverrides,
    simulateCombatWithRules,
    setCoreRuleOverrides,
    countActiveRuleOverrides,
    parseCombatEffectFragment,
    getStratagemChoices,
    resolveStratagemWithChoice,
    getEnhancementChoices,
    resolveEnhancementWithChoice,
    getDetachmentRuleChoices,
    resolveDetachmentRuleWithChoice,
    enrichUnitAbility,
    getEnrichedUnitAbilities,
    resolveUnitAbilityForOpts,
    parseChargeMortalsFromText,
    parseDiceExpr,
    avgDiceExpr,
    minDiceExpr,
    maxDiceExpr,
    rollDiceExpr,
    createRng,
    checkKeywordCondition,
    woundTargetNeeded,
    computeEffectiveDefender,
    createUnitCombatState,
    getStateHpSummary,
    isOneShotWeapon,
    parseWeaponRangeInches,
    getLoneOperativeRange,
    getDeadlyDemiseExpr,
    getBetweenRoundRegenInfo,
    applyBetweenRoundRegen,
    applyMortalWoundsToState,
    applyHazardousSelfCasualties,
    getOnDeathThreshold,
    BENCHMARK_TARGETS,
    runTargetBenchmark,
    DEFENSIVE_THREATS,
    runDurabilityMatrix,
    simulateFocusFire,
    computeChargeOddsTable,
    auditArmyRoster,
    generateOpponentBriefing,
    formatOpponentBriefingText,
    computeArmyMatchupMatrix,
    recommendRosterUpgrades,
    computeEffectiveWeapon,
    simulateCombat,
    rollLiveCombat,
    summarizeTimelineVolley,
    calculateTargetOdds,
    reliableOutcome,
    compareSimulationOdds,
    simulationOddsInterval,
    simulateDuel,
    simulateMultiRoundAttrition,
    computeBuffRoiSensitivity,
    computeKillBreakpoints,
    simulateSplitFire,
    autoOptimizeSplitFire,
    simulateAlphaStrike,
    rankArmyCounters,
    rankLeaderAndLoadoutOptions,
    simulatePopTheTransport,
    simulateOverwatchTrap,
    computeKillProfileHeatmap,
    rollLiveTimeline,
    scaleWeaponCountForSurvivors,
    allocateWeaponsForSurvivors,
    extractEngagedShootingOverride,
    getEngagedShootingPermission,
    filterEngagedShootingWeapons,
    findLeaderRule,
    canLeaderLeadUnit,
    getEligibleAttachmentsForBodyguard,
    buildAttachedUnit,
    canUnitTakeEnhancement,
    getUnitEnhancementEligibility,
    getEnhancementWhoCanTake,
    validateUnitEnhancements,
    normWargearName,
    wargearNamesMatch,
    getUnitWargearRules,
    getOptionMaxTimes,
    getWeaponLegalInfo,
    applyWargearChoicesToUnit,
    validateUnitLoadout,
    applySmartWeaponEdit,
    autoFixUnitLoadout,
    getTransportProfile,
    canUnitEmbarkInTransport,
    getEligibleFiringDeckWeapons,
    getEligiblePassengersForTransport,
    pickDefaultFiringDeckWeapon,
    buildFiringDeckUnit
  };
}));
