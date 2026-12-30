/**
 * Warhammer 40,000 — 11th Edition Live Tabletop Fast-Roll Dice Tray (v5.10.0)
 * Phone-first physical game-day dice roller for rolling 20–120 D6 quickly:
 * Step-by-step Hits -> Wounds -> Saves -> Damage (with 11th Ed Cover/Stealth,
 * -1D/Half D + Melta order, Rapid Fire, Blast, and clickable 1-CP Command Re-roll
 * on ANY failed die), plus 1-click Battle Forge Army weapon presets!
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.W40K_FAST_ROLLER = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  function rollD6(rng) {
    return 1 + Math.floor((rng ? rng() : Math.random()) * 6);
  }

  function resolveDamageExpr(expr, rng) {
    const clean = String(expr == null ? '1' : expr).trim().toUpperCase();
    if (/^\d+$/.test(clean)) return Math.max(1, parseInt(clean, 10));
    const m = clean.match(/^(\d*)D(\d+)([+-]\d+)?$/);
    if (!m) return Math.max(1, parseInt(clean, 10) || 1);
    const n = m[1] ? parseInt(m[1], 10) : 1;
    const sides = parseInt(m[2], 10) || 6;
    const flat = m[3] ? parseInt(m[3], 10) : 0;
    let sum = flat;
    for (let i = 0; i < n; i++) sum += 1 + Math.floor((rng ? rng() : Math.random()) * sides);
    return Math.max(1, sum);
  }

  function woundNeeded(S, T) {
    if (S >= T * 2) return 2;
    if (S > T) return 3;
    if (S === T) return 4;
    if (S * 2 <= T) return 6;
    return 5;
  }

  function resolveAttackCount(expr, rng) {
    const raw = String(expr == null ? '10' : expr).trim().toUpperCase().replace(/\s+/g, '');
    if (/^\d+$/.test(raw)) {
      const n = Math.max(1, Math.min(120, parseInt(raw, 10)));
      return { count: n, isRandom: false, expr: String(n) };
    }
    const m = raw.match(/^(\d*)D(\d+)([+-]\d+)?$/);
    if (m) {
      const nDice = Math.max(1, Math.min(30, m[1] ? parseInt(m[1], 10) : 1));
      const sides = Math.max(2, Math.min(12, parseInt(m[2], 10) || 6));
      const flat = m[3] ? parseInt(m[3], 10) : 0;
      let sum = flat;
      for (let i = 0; i < nDice; i++) sum += 1 + Math.floor((rng ? rng() : Math.random()) * sides);
      return { count: Math.max(1, Math.min(120, sum)), isRandom: true, expr: raw };
    }
    const fallback = Math.max(1, Math.min(120, parseInt(raw, 10) || 10));
    return { count: fallback, isRandom: false, expr: String(fallback) };
  }

  function computeEffectiveHitTarget(cfg) {
    const c = cfg || {};
    const baseSkill = Math.max(2, Math.min(6, Math.round(Number(c.skill) || 3)));
    const stealthOn = Boolean(c.stealth);
    // Dec 2026 Errata: Stealth blocks [IGNORES COVER]!
    const coverBlockedByIgnores = Boolean(c.ignoresCover) && !stealthOn;
    const effectiveCover = Boolean(c.inCover) && !coverBlockedByIgnores;
    // 11th Ed Sec. 13.08: Cover worsens BS by 1 (characteristic mod, clamped [2,6]);
    // Stealth applies -1 to Hit roll (roll mod, stacks with BS modification, clamped [2,6]).
    const afterCoverBs = Math.max(2, Math.min(6, baseSkill + (effectiveCover ? 1 : 0)));
    const hitTarget = Math.max(2, Math.min(6, afterCoverBs + (stealthOn ? 1 : 0)));
    return { baseSkill, effectiveCover, stealthOn, coverBlockedByIgnores, hitTarget };
  }

  function applyEffectiveDamage(rawDmg, damageMod, meltaBonus) {
    let d = Math.max(1, Number(rawDmg) || 1);
    // Official 11th Ed Modifier Order: Halve (round up) or -1 (min 1) BEFORE adding [MELTA X]!
    if (damageMod === 'half') d = Math.max(1, Math.ceil(d / 2));
    else if (damageMod === 'minus1') d = Math.max(1, d - 1);
    const melta = Math.max(0, Math.round(Number(meltaBonus) || 0));
    if (melta > 0) d += melta;
    return d;
  }

  function rollHitStep(cfg, rng) {
    const c = cfg || {};
    const atkRolled = resolveAttackCount(c.attacks, rng);
    const rfExtra = c.rapidFireOn ? Math.max(0, Math.round(Number(c.rapidFire) || 0)) : 0;
    const blastExtra = Math.max(0, Math.round(Number(c.blastBonus) || 0));
    const bonusAtk = rfExtra + blastExtra;
    const count = Math.max(1, Math.min(120, atkRolled.count + bonusAtk));
    const hitInfo = computeEffectiveHitTarget(c);
    const target = hitInfo.hitTarget;
    const critOn = Math.max(2, Math.min(6, Math.round(Number(c.critHitOn) || 6)));
    const torrent = Boolean(c.torrent);
    const lethal = Boolean(c.lethal);
    const sustained = Math.max(0, Math.min(3, Math.round(Number(c.sustained) || 0)));
    const reroll = c.hitReroll || 'none'; // 'none' | 'ones' | 'all'
    const rolledLabel = (atkRolled.isRandom || bonusAtk > 0)
      ? `${atkRolled.expr}${rfExtra ? `+${rfExtra} RF` : ''}${blastExtra ? `+${blastExtra} Blast` : ''} = ${count}`
      : null;

    if (torrent) {
      const dice = Array.from({ length: count }, () => ({ face: 6, status: 'auto', rerolled: false }));
      return { dice, normalHits: count, autoWounds: 0, extraHits: 0, totalHits: count, misses: 0, target, critOn, rolledAttackExpr: rolledLabel };
    }

    const dice = [];
    for (let i = 0; i < count; i++) {
      let face = rollD6(rng);
      let rerolled = false;
      const failFirst = face === 1 || (face < target && face < critOn);
      if (failFirst && ((reroll === 'ones' && face === 1) || reroll === 'all')) {
        face = rollD6(rng);
        rerolled = true;
      }
      const isCrit = face >= critOn;
      const isHit = isCrit || (face > 1 && face >= target);
      dice.push({ face, status: isCrit ? 'crit' : (isHit ? 'hit' : 'fail'), rerolled });
    }
    const res = summarizeHitDice(dice, { target, critOn, lethal, sustained });
    res.rolledAttackExpr = rolledLabel;
    return res;
  }

  function summarizeHitDice(dice, opts) {
    const lethal = Boolean(opts && opts.lethal);
    const sustained = Math.max(0, Number(opts && opts.sustained) || 0);
    let normalHits = 0, autoWounds = 0, extraHits = 0, misses = 0;
    for (const d of dice) {
      if (d.status === 'auto') {
        normalHits++;
      } else if (d.status === 'crit') {
        if (lethal) autoWounds++; else normalHits++;
        if (sustained > 0) {
          extraHits += sustained;
          normalHits += sustained;
        }
      } else if (d.status === 'hit') {
        normalHits++;
      } else {
        misses++;
      }
    }
    return {
      dice,
      normalHits,
      autoWounds,
      extraHits,
      totalHits: normalHits + autoWounds,
      misses,
      target: (opts && opts.target) || 3,
      critOn: (opts && opts.critOn) || 6
    };
  }

  function rollWoundStep(normalHits, autoWounds, cfg, rng) {
    const c = cfg || {};
    const S = Math.max(1, Number(c.S) || 4);
    const T = Math.max(1, Number(c.T) || 4);
    const mod = Math.max(-1, Math.min(1, Math.round(Number(c.woundMod) || 0)));
    const baseNeed = woundNeeded(S, T);
    const target = Math.max(2, Math.min(6, baseNeed - mod));
    const critOn = Math.max(2, Math.min(6, Math.round(Number(c.antiOn) || 6)));
    const devastating = Boolean(c.devastating);
    const reroll = c.woundReroll || 'none';

    const dice = [];
    const n = Math.max(0, Math.min(160, Math.round(Number(normalHits) || 0)));
    for (let i = 0; i < n; i++) {
      let face = rollD6(rng);
      let rerolled = false;
      const failFirst = face === 1 || (face < target && face < critOn);
      if (failFirst && ((reroll === 'ones' && face === 1) || reroll === 'all')) {
        face = rollD6(rng);
        rerolled = true;
      }
      const isCrit = face >= critOn;
      const isWound = isCrit || (face > 1 && face >= target);
      dice.push({ face, status: isCrit ? (devastating ? 'dev' : 'crit') : (isWound ? 'wound' : 'fail'), rerolled });
    }
    return summarizeWoundDice(dice, autoWounds, { target, critOn, devastating });
  }

  function summarizeWoundDice(dice, autoWounds, opts) {
    const autoW = Math.max(0, Number(autoWounds) || 0);
    let normalWounds = autoW;
    let devWounds = 0;
    let fails = 0;
    for (const d of dice) {
      if (d.status === 'dev') devWounds++;
      else if (d.status === 'crit' || d.status === 'wound') normalWounds++;
      else fails++;
    }
    return {
      dice,
      autoWounds: autoW,
      normalWounds,
      devWounds,
      totalWounds: normalWounds + devWounds,
      fails,
      target: (opts && opts.target) || 4,
      critOn: (opts && opts.critOn) || 6
    };
  }

  function rollSaveStep(normalWounds, devWounds, cfg, rng) {
    const c = cfg || {};
    const sv = Math.max(2, Math.min(7, Number(c.sv) || 3));
    const ap = Math.abs(Number(c.ap) || 0);
    const inv = c.inv ? Math.max(2, Math.min(6, Number(c.inv))) : null;
    const armorNeed = sv + ap;
    const target = inv ? Math.min(armorNeed, inv) : armorNeed;
    const fnp = c.fnp ? Math.max(2, Math.min(6, Number(c.fnp))) : null;
    const targetW = Math.max(1, Number(c.targetW) || 2);
    const dmgExpr = c.damage || '1';
    const damageMod = c.damageMod === 'half' ? 'half' : (c.damageMod === 'minus1' ? 'minus1' : 'none');
    const melta = (c.meltaOn === false) ? 0 : Math.max(0, Math.round(Number(c.melta) || 0));

    const n = Math.max(0, Math.min(160, Math.round(Number(normalWounds) || 0)));
    const dice = [];
    for (let i = 0; i < n; i++) {
      const face = rollD6(rng);
      const saved = target <= 6 && face >= target;
      dice.push({ face, status: saved ? 'saved' : 'fail', rerolled: false });
    }
    return summarizeSaveDice(dice, devWounds, { target, fnp, targetW, dmgExpr, damageMod, melta }, rng);
  }

  function summarizeSaveDice(dice, devWounds, opts, rng) {
    const devW = Math.max(0, Number(devWounds) || 0);
    const fnp = opts && opts.fnp ? Number(opts.fnp) : null;
    const targetW = Math.max(1, Number(opts && opts.targetW) || 2);
    const dmgExpr = (opts && opts.dmgExpr) || '1';
    const damageMod = (opts && opts.damageMod) || 'none';
    const melta = Math.max(0, Math.round(Number(opts && opts.melta) || 0));
    let savedCount = 0;
    let failedSaves = 0;
    for (const d of dice) {
      if (d.status === 'saved') savedCount++; else failedSaves++;
    }
    const unsavedHits = failedSaves + devW;
    let totalDamage = 0;
    let modelsSlain = 0;
    let curHp = targetW;

    for (let i = 0; i < unsavedHits; i++) {
      let dmg = applyEffectiveDamage(resolveDamageExpr(dmgExpr, rng), damageMod, melta);
      if (fnp) {
        let afterFnp = 0;
        for (let k = 0; k < dmg; k++) if (rollD6(rng) < fnp) afterFnp++;
        dmg = afterFnp;
      }
      if (dmg <= 0) continue;
      // 11th Ed rule: excess damage from a single attack (including Devastating Wounds!) does NOT spill over
      const applied = Math.min(curHp, dmg);
      totalDamage += applied;
      curHp -= applied;
      if (curHp <= 0) {
        modelsSlain++;
        curHp = targetW;
      }
    }
    return {
      dice,
      savedCount,
      failedSaves,
      devWounds: devW,
      unsavedHits,
      totalDamage,
      modelsSlain,
      target: (opts && opts.target) || 4
    };
  }

  function commandRerollDie(stepKind, resultObj, dieIdx, cfg, rng) {
    if (!resultObj || !Array.isArray(resultObj.dice) || !resultObj.dice[dieIdx]) return resultObj;
    const origDie = resultObj.dice[dieIdx];
    // Official Warhammer 40K Core Rule: A die can NEVER be re-rolled more than once, and Torrent auto-hits are not rolled dice!
    if (origDie.rerolled || origDie.status === 'auto') return resultObj;
    const dice = resultObj.dice.map((d) => ({ ...d }));
    const nextFace = rollD6(rng);
    if (stepKind === 'hit') {
      const target = resultObj.target || 3;
      const critOn = resultObj.critOn || 6;
      const isCrit = nextFace >= critOn;
      const isHit = isCrit || (nextFace > 1 && nextFace >= target);
      dice[dieIdx] = { face: nextFace, status: isCrit ? 'crit' : (isHit ? 'hit' : 'fail'), rerolled: true };
      const out = summarizeHitDice(dice, { target, critOn, lethal: cfg.lethal, sustained: cfg.sustained });
      out.rolledAttackExpr = resultObj.rolledAttackExpr || null;
      return out;
    }
    if (stepKind === 'wound') {
      const target = resultObj.target || 4;
      const critOn = resultObj.critOn || 6;
      const isCrit = nextFace >= critOn;
      const isWound = isCrit || (nextFace > 1 && nextFace >= target);
      dice[dieIdx] = { face: nextFace, status: isCrit ? (cfg.devastating ? 'dev' : 'crit') : (isWound ? 'wound' : 'fail'), rerolled: true };
      return summarizeWoundDice(dice, resultObj.autoWounds, { target, critOn, devastating: cfg.devastating });
    }
    if (stepKind === 'save') {
      const target = resultObj.target || 4;
      const saved = target <= 6 && nextFace >= target;
      dice[dieIdx] = { face: nextFace, status: saved ? 'saved' : 'fail', rerolled: true };
      const damageMod = cfg.damageMod === 'half' ? 'half' : (cfg.damageMod === 'minus1' ? 'minus1' : 'none');
      const melta = (cfg.meltaOn === false) ? 0 : Math.max(0, Math.round(Number(cfg.melta) || 0));
      return summarizeSaveDice(dice, resultObj.devWounds, { target, fnp: cfg.fnp, targetW: cfg.targetW, dmgExpr: cfg.damage, damageMod, melta }, rng);
    }
    return resultObj;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  class FastRollerController {
    constructor(opts) {
      this.container = opts.container;
      this.getArmyWeapons = opts.getArmyWeapons || (() => []);
      this.onSpendCp = typeof opts.onSpendCp === 'function' ? opts.onSpendCp : null;
      this.onRollBroadcast = typeof opts.onRollBroadcast === 'function' ? opts.onRollBroadcast : null;
      this.onToast = opts.onToast || (() => {});
      this.remoteRolls = [];
      this.syncCpWithScoreboard = Boolean(this.onSpendCp);
      this.cfg = {
        label: 'Custom Volley',
        attacks: '20',
        skill: 3,
        S: 4,
        T: 4,
        ap: 1,
        damage: '1',
        sv: 3,
        inv: '',
        fnp: '',
        targetW: 2,
        critHitOn: 6,
        antiOn: 6,
        woundMod: 0,
        hitReroll: 'none',
        woundReroll: 'none',
        torrent: false,
        lethal: false,
        sustained: 0,
        devastating: false,
        inCover: false,
        stealth: false,
        ignoresCover: false,
        damageMod: 'none',
        melta: 0,
        meltaVal: 0,
        meltaOn: false,
        rapidFire: 0,
        rapidFireOn: false,
        blastWeapons: 1,
        blastBonus: 0
      };
      this.hitRes = null;
      this.woundRes = null;
      this.saveRes = null;
      this.cpSpent = 0;
      this.sessionSlain = 0;
      this._bindEvents();
      this.render();
    }

    _emitRoll(stepLabel, summaryText) {
      if (typeof this.onRollBroadcast !== 'function') return;
      try {
        this.onRollBroadcast({
          label: this.cfg.label || 'Custom Volley',
          step: stepLabel,
          summary: summaryText,
          ts: Date.now()
        });
      } catch { /* ignore */ }
    }

    applyRemoteRoll(payload) {
      if (!payload || !payload.roll) return;
      const r = payload.roll;
      const entry = {
        who: payload.senderName || 'Opponent',
        label: String(r.label || 'Volley').slice(0, 36),
        step: String(r.step || 'Roll'),
        summary: String(r.summary || ''),
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
      };
      this.remoteRolls.unshift(entry);
      if (this.remoteRolls.length > 5) this.remoteRolls.length = 5;
      this.render();
    }

    _playSfx(n, isBurst) {
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          if (!navigator.userActivation || navigator.userActivation.hasBeenActive) {
            navigator.vibrate(isBurst ? [12, 22, 14] : 10);
          }
        }
      } catch { /* ignore */ }
      if (typeof window !== 'undefined' && window.W40K_SFX) {
        window.W40K_SFX.unlock();
        window.W40K_SFX.playDiceRoll(Math.min(10, Math.max(3, n)));
      }
    }

    _bindEvents() {
      if (!this.container) return;
      this.container.addEventListener('input', (e) => {
        const k = e.target.dataset && e.target.dataset.frField;
        if (k === 'attacks' || k === 'damage') {
          this.cfg[k] = e.target.value;
          const btnHits = this.container.querySelector('#btnFrRollHits');
          if (btnHits && k === 'attacks') {
            const needHit = this.cfg.torrent ? 'Auto' : `${computeEffectiveHitTarget(this.cfg).hitTarget}+`;
            const rfExtra = this.cfg.rapidFireOn ? Math.max(0, Number(this.cfg.rapidFire) || 0) : 0;
            const blExtra = Math.max(0, Number(this.cfg.blastBonus) || 0);
            const atkDisp = `${this.cfg.attacks || '1'}${rfExtra ? `+${rfExtra}RF` : ''}${blExtra ? `+${blExtra}B` : ''}`;
            btnHits.textContent = `🎲 1. Roll ${atkDisp} Hits (${needHit})`;
          }
        }
      });

      this.container.addEventListener('change', (e) => {
        if (e.target.id === 'selFrWeaponPreset') {
          const idx = parseInt(e.target.value, 10);
          const list = this.getArmyWeapons() || [];
          const p = list[idx];
          if (p) {
            Object.assign(this.cfg, {
              hitReroll: 'none',
              woundReroll: 'none',
              critHitOn: 6,
              antiOn: 6,
              woundMod: 0,
              torrent: false,
              lethal: false,
              sustained: 0,
              devastating: false,
              ignoresCover: false,
              melta: 0,
              meltaVal: 0,
              meltaOn: false,
              rapidFire: 0,
              rapidFireOn: false,
              blastWeapons: 1,
              blastBonus: 0
            }, p);
            this.hitRes = null;
            this.woundRes = null;
            this.saveRes = null;
            this.render();
            this.onToast(`🎲 Loaded ${p.label} into Tabletop Dice Tray!`);
          }
          return;
        }
        const k = e.target.dataset && e.target.dataset.frField;
        if (k) {
          if (k === 'attacks' || k === 'damage' || k === 'hitReroll' || k === 'woundReroll' || k === 'inv' || k === 'fnp' || k === 'damageMod') {
            this.cfg[k] = e.target.value;
          } else if (k === 'S') {
            this.cfg.S = Math.max(1, Math.min(36, Math.round(Number(e.target.value) || 4)));
          } else if (k === 'T') {
            this.cfg.T = Math.max(1, Math.min(20, Math.round(Number(e.target.value) || 4)));
          } else if (k === 'targetW') {
            this.cfg.targetW = Math.max(1, Math.min(120, Math.round(Number(e.target.value) || 1)));
          } else {
            this.cfg[k] = Number(e.target.value);
          }
          this.render();
        }
      });

      this.container.addEventListener('click', (e) => {
        const tog = e.target.closest('[data-fr-toggle]');
        if (tog) {
          const k = tog.dataset.frToggle;
          if (k === 'syncCp') this.syncCpWithScoreboard = !this.syncCpWithScoreboard;
          else if (k === 'sustained') this.cfg.sustained = (this.cfg.sustained + 1) % 4;
          else if (k === 'critHit') this.cfg.critHitOn = this.cfg.critHitOn === 6 ? 5 : (this.cfg.critHitOn === 5 ? 4 : 6);
          else if (k === 'anti') this.cfg.antiOn = this.cfg.antiOn === 6 ? 4 : (this.cfg.antiOn === 4 ? 3 : (this.cfg.antiOn === 3 ? 2 : (this.cfg.antiOn === 2 ? 5 : 6)));
          else if (k === 'lance') this.cfg.woundMod = this.cfg.woundMod > 0 ? 0 : 1;
          else if (k === 'damageMod') this.cfg.damageMod = this.cfg.damageMod === 'none' ? 'minus1' : (this.cfg.damageMod === 'minus1' ? 'half' : 'none');
          else if (k === 'melta') {
            if (this.cfg.meltaVal > 0) {
              this.cfg.meltaOn = !this.cfg.meltaOn;
              this.cfg.melta = this.cfg.meltaOn ? this.cfg.meltaVal : 0;
            } else {
              const steps = [0, 2, 3, 4, 6];
              const idx = steps.indexOf(Number(this.cfg.melta) || 0);
              const next = steps[(idx + 1) % steps.length];
              this.cfg.melta = next;
              this.cfg.meltaOn = next > 0;
            }
          } else if (k === 'rapidFire') {
            if (this.cfg.rapidFire > 0) {
              this.cfg.rapidFireOn = !this.cfg.rapidFireOn;
            } else {
              this.cfg.rapidFire = 5;
              this.cfg.rapidFireOn = true;
            }
          } else if (k === 'blast') {
            const bw = Math.max(1, Number(this.cfg.blastWeapons) || 1);
            const curSteps = Math.round((Number(this.cfg.blastBonus) || 0) / bw);
            const nextSteps = (curSteps + 1) % 5; // 0, +1, +2, +3, +4 per weapon (5/10/15/20 target models)
            this.cfg.blastBonus = nextSteps * bw;
          } else this.cfg[k] = !this.cfg[k];
          this.render();
          return;
        }
        if (e.target.closest('#btnFrRollHits')) {
          this.hitRes = rollHitStep(this.cfg);
          this.woundRes = null;
          this.saveRes = null;
          this._playSfx(this.hitRes.dice.length);
          this._emitRoll('Hits', `${this.hitRes.totalHits}/${this.hitRes.dice.length} Hits (need ${this.cfg.torrent ? 'Auto' : `${this.hitRes.target}+`})`);
          this.render();
          return;
        }
        if (e.target.closest('#btnFrRollWounds')) {
          if (!this.hitRes) this.hitRes = rollHitStep(this.cfg);
          if (this.saveRes) this.sessionSlain = Math.max(0, this.sessionSlain - (Number(this.saveRes.modelsSlain) || 0));
          this.woundRes = rollWoundStep(this.hitRes.normalHits, this.hitRes.autoWounds, this.cfg);
          this.saveRes = null;
          this._playSfx(this.hitRes.normalHits);
          this._emitRoll('Wounds', `${this.woundRes.totalWounds} Wounds${this.woundRes.devWounds ? ` (${this.woundRes.devWounds} Dev)` : ''} (need ${this.woundRes.target}+)`);
          this.render();
          return;
        }
        if (e.target.closest('#btnFrRollSaves')) {
          if (!this.hitRes) this.hitRes = rollHitStep(this.cfg);
          if (!this.woundRes) this.woundRes = rollWoundStep(this.hitRes.normalHits, this.hitRes.autoWounds, this.cfg);
          const prevSlain = this.saveRes ? (Number(this.saveRes.modelsSlain) || 0) : 0;
          this.saveRes = rollSaveStep(this.woundRes.normalWounds, this.woundRes.devWounds, this.cfg);
          this.sessionSlain = Math.max(0, this.sessionSlain - prevSlain + this.saveRes.modelsSlain);
          this._playSfx(this.woundRes.normalWounds);
          this._emitRoll('Saves', `${this.saveRes.unsavedHits} Unsaved → ${this.saveRes.totalDamage} Dmg · ${this.saveRes.modelsSlain} Slain`);
          this.render();
          return;
        }
        if (e.target.closest('#btnFrRollAll')) {
          this.hitRes = rollHitStep(this.cfg);
          this.woundRes = rollWoundStep(this.hitRes.normalHits, this.hitRes.autoWounds, this.cfg);
          this.saveRes = rollSaveStep(this.woundRes.normalWounds, this.woundRes.devWounds, this.cfg);
          this.sessionSlain += this.saveRes.modelsSlain;
          this._playSfx(this.hitRes.dice.length, true);
          this._emitRoll('Full Volley', `${this.hitRes.totalHits}H → ${this.woundRes.totalWounds}W → ${this.saveRes.totalDamage} Dmg (${this.saveRes.modelsSlain} Slain)`);
          this.render();
          return;
        }
        const rrDie = e.target.closest('[data-fr-rr-step]');
        if (rrDie) {
          const st = rrDie.dataset.frRrStep;
          const idx = parseInt(rrDie.dataset.frRrIdx, 10);
          const stepRes = st === 'hit' ? this.hitRes : (st === 'wound' ? this.woundRes : this.saveRes);
          const dieObj = stepRes && Array.isArray(stepRes.dice) ? stepRes.dice[idx] : null;
          if (!dieObj) return;
          if (dieObj.status === 'auto') {
            this.onToast('🔥 [TORRENT] auto-hits do not roll Hit dice — no Command Re-roll needed!');
            return;
          }
          if (dieObj.rerolled) {
            this.onToast('⚖️ 40K Core Rule: A die can NEVER be re-rolled more than once!');
            return;
          }
          if (this.syncCpWithScoreboard && this.onSpendCp) {
            const ok = this.onSpendCp(1, `Fast-Roller Command Re-roll (${st})`);
            if (ok === false) return;
          }
          if (st === 'hit' && this.hitRes) {
            if (this.saveRes) this.sessionSlain = Math.max(0, this.sessionSlain - (Number(this.saveRes.modelsSlain) || 0));
            this.hitRes = commandRerollDie('hit', this.hitRes, idx, this.cfg);
            this.woundRes = null;
            this.saveRes = null;
          } else if (st === 'wound' && this.woundRes) {
            if (this.saveRes) this.sessionSlain = Math.max(0, this.sessionSlain - (Number(this.saveRes.modelsSlain) || 0));
            this.woundRes = commandRerollDie('wound', this.woundRes, idx, this.cfg);
            this.saveRes = null;
          } else if (st === 'save' && this.saveRes) {
            const prevSlain = this.saveRes.modelsSlain;
            this.saveRes = commandRerollDie('save', this.saveRes, idx, this.cfg);
            this.sessionSlain = Math.max(0, this.sessionSlain + (this.saveRes.modelsSlain - prevSlain));
          }
          this.cpSpent += 1;
          this._playSfx(2);
          this._emitRoll('Command Re-roll', `1 CP Re-roll (${st})${this.saveRes ? ` → ${this.saveRes.totalDamage} Dmg (${this.saveRes.modelsSlain} Slain)` : ''}`);
          this.render();
          this.onToast(this.syncCpWithScoreboard && this.onSpendCp
            ? '🎲 Spent 1 CP Command Re-roll (deducted from Live Scoreboard)!'
            : '🎲 Spent 1 CP Command Re-roll on that die!');
          return;
        }
        if (e.target.closest('#btnFrClear')) {
          this.hitRes = null;
          this.woundRes = null;
          this.saveRes = null;
          this.sessionSlain = 0;
          this.cpSpent = 0;
          this.render();
        }
      });
    }

    render() {
      if (!this.container) return;
      const c = this.cfg;
      const presets = this.getArmyWeapons() || [];
      const renderDiceChips = (step, dice) => dice.map((d, i) => {
        const locked = Boolean(d.rerolled || d.status === 'auto');
        const tip = d.status === 'auto'
          ? 'Torrent Auto-Hit (no roll)'
          : (d.rerolled
            ? `Rolled ${d.face} (Already re-rolled — 40K rule forbids re-rolling twice)`
            : (d.status === 'fail' ? 'Tap to spend 1 CP Command Re-roll on this die!' : `Rolled ${d.face} — tap to spend 1 CP Command Re-roll`));
        return `
        <button type="button" class="fr-die fr-die-${d.status} ${d.rerolled ? 'is-rr' : ''}" data-fr-rr-step="${step}" data-fr-rr-idx="${i}" ${locked ? 'aria-disabled="true"' : ''} title="${tip}">
          ${d.status === 'auto' ? 'A' : d.face}${d.rerolled ? '<sup>↺</sup>' : ''}
        </button>
      `;
      }).join('');

      this.container.innerHTML = `
        <div class="fr-shell">
          <div class="fr-top">
            <div>
              <strong>🎲 Live Tabletop Fast-Roll Dice Tray (Up to 120 D6!)</strong>
              <span class="bf-audit-sub">Roll physical tabletop volleys fast on your phone. Tap any failed die to spend a <strong>1 CP Command Re-roll</strong>!</span>
            </div>
            <div class="fr-session-pills">
              <span class="sb-clock-pill">☠️ Session Slain: <strong>${this.sessionSlain}</strong></span>
              <span class="sb-clock-pill">🎲 CP Re-rolls: <strong>${this.cpSpent}</strong></span>
              <button type="button" id="btnFrClear" class="btn btn-xs">↺ Clear</button>
            </div>
          </div>

          ${this.remoteRolls.length ? `
            <div class="fr-remote-feed">
              <strong>📡 Live Opponent Dice Feed:</strong>
              ${this.remoteRolls.map((rr) => `<div class="fr-remote-row"><span><strong>${esc(rr.who)}</strong> (${esc(rr.label)} · ${esc(rr.step)}):</span> <strong style="color:var(--primary);">${esc(rr.summary)}</strong> <span style="color:var(--muted);font-size:10.5px;">${esc(rr.time)}</span></div>`).join('')}
            </div>
          ` : ''}

          ${presets.length ? `
            <div class="fr-preset-row">
              <span class="sb-mini-lbl">🛡️ Load Weapon from Active Battle Forge Army:</span>
              <select id="selFrWeaponPreset" class="ff-select ff-select-wide" aria-label="Load Weapon from Active Battle Forge Army">
                <option value="">Choose a configured squad weapon…</option>
                ${presets.map((p, idx) => `<option value="${idx}">${esc(p.label)} (${p.attacks}A · ${p.torrent ? 'Auto' : `${p.skill}+`} · S${p.S} · AP-${p.ap} · D${p.damage})</option>`).join('')}
              </select>
            </div>
          ` : ''}

          <div class="fr-inputs-grid">
            <label title="Enter a flat number (20) or dice formula (2D6+3, D6+2, 3D3)"><span>Attacks / 2D6</span><input type="text" value="${esc(c.attacks)}" placeholder="20 or 2D6+3" data-fr-field="attacks" /></label>
            <label><span>BS / WS</span><select data-fr-field="skill">${[2,3,4,5,6].map((v) => `<option value="${v}" ${c.skill===v?'selected':''}>${v}+</option>`).join('')}</select></label>
            <label><span>Strength (S)</span><input type="number" min="1" max="36" value="${c.S}" data-fr-field="S" /></label>
            <label><span>Target T</span><input type="number" min="1" max="20" value="${c.T}" data-fr-field="T" /></label>
            <label><span>AP</span><select data-fr-field="ap">${[0,1,2,3,4,5,6].map((v) => `<option value="${v}" ${c.ap===v?'selected':''}>-${v}</option>`).join('')}</select></label>
            <label><span>Damage</span><select data-fr-field="damage">${(() => {
              const baseDmgOpts = ['1','2','3','4','5','6','D3','D3+1','D3+2','D3+3','D6','D6+1','D6+2','D6+3','D6+4','2D6'];
              const curD = String(c.damage || '1').trim().toUpperCase();
              const opts = baseDmgOpts.includes(curD) ? baseDmgOpts : [curD, ...baseDmgOpts];
              return opts.map((v) => `<option value="${esc(v)}" ${curD===v?'selected':''}>${esc(v)}</option>`).join('');
            })()}</select></label>
            <label><span>Target Sv</span><select data-fr-field="sv">${[2,3,4,5,6,7].map((v) => `<option value="${v}" ${c.sv===v?'selected':''}>${v===7?'None':`${v}+`}</option>`).join('')}</select></label>
            <label><span>Invuln</span><select data-fr-field="inv"><option value="" ${!c.inv?'selected':''}>None</option>${[2,3,4,5,6].map((v) => `<option value="${v}" ${String(c.inv)===String(v)?'selected':''}>${v}++</option>`).join('')}</select></label>
            <label><span>Target W</span><input type="number" min="1" max="120" value="${c.targetW}" data-fr-field="targetW" /></label>
            <label><span>FNP</span><select data-fr-field="fnp"><option value="" ${!c.fnp?'selected':''}>None</option>${[3,4,5,6].map((v) => `<option value="${v}" ${String(c.fnp)===String(v)?'selected':''}>${v}+++</option>`).join('')}</select></label>
            <label><span>Hit RR</span><select data-fr-field="hitReroll"><option value="none" ${c.hitReroll==='none'?'selected':''}>None</option><option value="ones" ${c.hitReroll==='ones'?'selected':''}>RR 1s</option><option value="all" ${c.hitReroll==='all'?'selected':''}>RR All</option></select></label>
            <label><span>Wound RR</span><select data-fr-field="woundReroll"><option value="none" ${c.woundReroll==='none'?'selected':''}>None</option><option value="ones" ${c.woundReroll==='ones'?'selected':''}>RR 1s</option><option value="all" ${c.woundReroll==='all'?'selected':''}>Twin-Linked</option></select></label>
          </div>

          <div class="fr-abilities-row">
            <button type="button" class="toggle-chip ${c.torrent ? 'on' : ''}" data-fr-toggle="torrent"><span class="dot"></span> [TORRENT]</button>
            <button type="button" class="toggle-chip ${c.lethal ? 'on' : ''}" data-fr-toggle="lethal"><span class="dot"></span> [LETHAL HITS]</button>
            <button type="button" class="toggle-chip ${c.sustained > 0 ? 'on' : ''}" data-fr-toggle="sustained"><span class="dot"></span> ${c.sustained > 0 ? `[SUSTAINED HITS ${c.sustained}]` : '[SUSTAINED HITS: Off]'}</button>
            <button type="button" class="toggle-chip ${c.devastating ? 'on' : ''}" data-fr-toggle="devastating"><span class="dot"></span> [DEVASTATING WOUNDS]</button>
            <button type="button" class="toggle-chip ${c.woundMod > 0 ? 'on' : ''}" data-fr-toggle="lance" title="[LANCE] / +1 to Wound rolls"><span class="dot"></span> ${c.woundMod > 0 ? '[LANCE] +1 W' : '+1 Wound / Lance'}</button>
            <button type="button" class="toggle-chip ${c.critHitOn < 6 ? 'on' : ''}" data-fr-toggle="critHit" title="Cycle Critical Hit threshold (6+ → 5+ → 4+ Conversion)"><span class="dot"></span> Crit Hit ${c.critHitOn}+</button>
            <button type="button" class="toggle-chip ${c.antiOn < 6 ? 'on' : ''}" data-fr-toggle="anti" title="Cycle [ANTI-X] Critical Wound threshold (Off → 4+ → 3+ → 2+ → 5+)"><span class="dot"></span> ${c.antiOn < 6 ? `[ANTI ${c.antiOn}+]` : '[ANTI-X: Off]'}</button>
            <button type="button" class="toggle-chip ${c.inCover ? 'on' : ''}" data-fr-toggle="inCover" title="11th Ed Benefit of Cover (Sec. 13.08): Worsens BS by 1 (blocked by Ignores Cover unless target has Stealth)"><span class="dot"></span> 🧱 Cover (-1 BS)</button>
            <button type="button" class="toggle-chip ${c.stealth ? 'on' : ''}" data-fr-toggle="stealth" title="11th Ed Stealth (Sec. 24.18 &amp; Dec 2026 Errata): -1 to Hit &amp; blocks [IGNORES COVER]"><span class="dot"></span> 🌫️ Stealth (-1 Hit)</button>
            <button type="button" class="toggle-chip ${c.ignoresCover ? 'on' : ''}" data-fr-toggle="ignoresCover" title="[IGNORES COVER]: Cancels Cover (-1 BS) unless target has Stealth"><span class="dot"></span> [IGNORES COVER]</button>
            <button type="button" class="toggle-chip ${c.damageMod && c.damageMod !== 'none' ? 'on' : ''}" data-fr-toggle="damageMod" title="Cycle Defender Damage Reduction: None → -1 Damage (min 1) → Half Damage (round up, applied BEFORE Melta)"><span class="dot"></span> ${c.damageMod === 'half' ? '🛡️ Half Dmg' : (c.damageMod === 'minus1' ? '🛡️ -1 Dmg' : '🛡️ Dmg Mod: Off')}</button>
            <button type="button" class="toggle-chip ${c.melta > 0 && c.meltaOn !== false ? 'on' : ''}" data-fr-toggle="melta" title="[MELTA X] at Half Range: Added AFTER Halving / -1 Damage (Official 11th Ed order)"><span class="dot"></span> ${c.melta > 0 && c.meltaOn !== false ? `🔥 [MELTA +${c.melta}]` : (c.meltaVal > 0 ? `[MELTA +${c.meltaVal}: Off]` : '[MELTA: Off]')}</button>
            <button type="button" class="toggle-chip ${c.rapidFireOn && c.rapidFire > 0 ? 'on' : ''}" data-fr-toggle="rapidFire" title="[RAPID FIRE X] at Half Range: Adds extra volley attacks"><span class="dot"></span> ${c.rapidFireOn && c.rapidFire > 0 ? `[RAPID FIRE +${c.rapidFire}]` : (c.rapidFire > 0 ? `[RAPID FIRE +${c.rapidFire}: Off]` : '[RAPID FIRE: Off]')}</button>
            <button type="button" class="toggle-chip ${c.blastBonus > 0 ? 'on' : ''}" data-fr-toggle="blast" title="[BLAST]: Cycle +1/+2/+3/+4 shots per weapon (for 5/10/15/20 target models)"><span class="dot"></span> ${c.blastBonus > 0 ? `💥 [BLAST +${c.blastBonus}]` : '[BLAST: Off]'}</button>
            ${this.onSpendCp ? `<button type="button" class="toggle-chip ${this.syncCpWithScoreboard ? 'on' : ''}" data-fr-toggle="syncCp" title="Automatically deduct -1 CP from the Active Player on the Live Scoreboard when tapping a die to Command Re-roll"><span class="dot"></span> ⚡ Sync CP w/ Scoreboard</button>` : ''}
          </div>

          <div class="fr-action-row">
            <button type="button" id="btnFrRollHits" class="btn btn-sm">🎲 1. Roll ${esc(c.attacks)}${c.rapidFireOn && c.rapidFire > 0 ? `+${c.rapidFire}RF` : ''}${c.blastBonus > 0 ? `+${c.blastBonus}B` : ''} Hits (${c.torrent ? 'Auto' : `${computeEffectiveHitTarget(c).hitTarget}+`})</button>
            <button type="button" id="btnFrRollWounds" class="btn btn-sm ${this.hitRes && !this.woundRes ? 'btn-primary' : ''}">🩸 2. Roll ${this.hitRes ? `${this.hitRes.normalHits} ` : ''}Wounds (${(() => { const wn = Math.max(2, Math.min(6, woundNeeded(c.S, c.T) - (Number(c.woundMod) || 0))); return c.antiOn < wn ? `${c.antiOn}+ Anti` : `${wn}+`; })()})</button>
            <button type="button" id="btnFrRollSaves" class="btn btn-sm ${this.woundRes && !this.saveRes ? 'btn-primary' : ''}">🛡️ 3. Roll ${this.woundRes ? `${this.woundRes.normalWounds} ` : ''}Saves &amp; Damage</button>
            <button type="button" id="btnFrRollAll" class="btn btn-sm btn-primary">⚡ Fast-Roll Entire Volley</button>
          </div>

          ${this.hitRes ? `
            <div class="fr-stage-card">
              <div class="fr-stage-head">
                <strong>Step 1 · Hit Roll (${this.hitRes.rolledAttackExpr ? `Rolled ${esc(this.hitRes.rolledAttackExpr)} D6` : `${this.hitRes.dice.length} D6`} · Need ${c.torrent ? 'Auto' : (this.hitRes.critOn < this.hitRes.target ? `${this.hitRes.critOn}+ Crit` : `${this.hitRes.target}+`)})</strong>
                <span class="mono"><strong>${this.hitRes.totalHits} Hits</strong>${this.hitRes.autoWounds ? ` (${this.hitRes.autoWounds} Auto-Wounds)` : ''}${this.hitRes.extraHits ? ` (+${this.hitRes.extraHits} Sustained)` : ''} · ${this.hitRes.misses} Miss</span>
              </div>
              <div class="fr-dice-tray">${renderDiceChips('hit', this.hitRes.dice)}</div>
              ${!this.woundRes ? `<div class="bf-audit-sub" style="margin-top:6px;">✓ Ready for Step 2 — tap <strong>🩸 2. Roll ${this.hitRes.normalHits} Wounds</strong> above to continue this volley!</div>` : ''}
            </div>
          ` : ''}

          ${this.woundRes ? `
            <div class="fr-stage-card">
              <div class="fr-stage-head">
                <strong>Step 2 · Wound Roll (${this.woundRes.dice.length} D6 · Need ${this.woundRes.critOn < this.woundRes.target ? `${this.woundRes.critOn}+ Anti` : `${this.woundRes.target}+`})</strong>
                <span class="mono"><strong>${this.woundRes.totalWounds} Wounds</strong>${this.woundRes.devWounds ? ` (${this.woundRes.devWounds} Devastating!)` : ''}${this.woundRes.autoWounds ? ` (+${this.woundRes.autoWounds} Lethal)` : ''} · ${this.woundRes.fails} Fail</span>
              </div>
              <div class="fr-dice-tray">${renderDiceChips('wound', this.woundRes.dice)}</div>
              ${!this.saveRes ? `<div class="bf-audit-sub" style="margin-top:6px;">✓ Ready for Step 3 — tap <strong>🛡️ 3. Roll ${this.woundRes.normalWounds} Saves &amp; Damage</strong> above to finish!</div>` : ''}
            </div>
          ` : ''}

          ${this.saveRes ? `
            <div class="fr-stage-card fr-stage-result">
              <div class="fr-stage-head">
                <strong>Step 3 · Opponent Saves (${this.saveRes.dice.length} D6 · Need ${this.saveRes.target > 6 ? 'No Save' : `${this.saveRes.target}+`})</strong>
                <span class="mono" style="color:var(--primary);"><strong>${this.saveRes.unsavedHits} Unsaved → ${this.saveRes.totalDamage} Damage · ${this.saveRes.modelsSlain} Model${this.saveRes.modelsSlain === 1 ? '' : 's'} Slain!</strong></span>
              </div>
              <div class="fr-dice-tray">${renderDiceChips('save', this.saveRes.dice)}</div>
            </div>
          ` : ''}
        </div>
      `;
    }
  }

  return {
    resolveAttackCount,
    computeEffectiveHitTarget,
    applyEffectiveDamage,
    rollHitStep,
    rollWoundStep,
    rollSaveStep,
    commandRerollDie,
    woundNeeded,
    resolveDamageExpr,
    FastRollerController
  };
}));
