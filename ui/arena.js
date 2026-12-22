/**
 * Warhammer 40,000 — HD-2D Dawn of War Battlefield Arena & Hivemind Live Dice Console
 * Synchronizes 60 FPS 2.5D Dawn of War squad combat animations with real-time step-by-step
 * Hivemind-style 2D D6 dice rows and segmented wound bars for BOTH units.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.W40K_ARENA = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  const PIP_COORDS = {
    1: [[12, 12]],
    2: [[7, 7], [17, 17]],
    3: [[7, 7], [12, 12], [17, 17]],
    4: [[7, 7], [17, 7], [7, 17], [17, 17]],
    5: [[7, 7], [17, 7], [12, 12], [7, 17], [17, 17]],
    6: [[7, 6.5], [17, 6.5], [7, 12], [17, 12], [7, 17.5], [17, 17.5]]
  };

  function dieSvg(face) {
    const pips = PIP_COORDS[face] || PIP_COORDS[1];
    return `<svg viewBox="0 0 24 24" aria-hidden="true">${pips.map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="2.3" fill="#ffffff"/>`).join('')}</svg>`;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function guessProjectileStyle(weaponName, isTorrent, modelProj) {
    const n = String(weaponName || '').toLowerCase();
    if (isTorrent || n.includes('flamer') || n.includes('skorcha') || n.includes('spewer') || n.includes('incinerator') && n.includes('heavy') && isTorrent || n.includes('acid')) return 'flamer';
    if (n.includes('melta') || n.includes('thermal') || n.includes('fusion')) return 'melta';
    if (n.includes('bright lance') || n.includes('wraithcannon') || n.includes('prism')) return 'brightlance';
    if (n.includes('las') || n.includes('rail') || n.includes('laser') || n.includes('doomsday')) return 'lascannon';
    if (n.includes('plasma') || n.includes('ion') || n.includes('ecto') || n.includes('arc')) return 'plasma';
    if (n.includes('gauss')) return 'gauss';
    if (n.includes('psychic') || n.includes('gaze') || n.includes('malefic') || n.includes('rotwind') || n.includes('firestorm') || n.includes('psycannon')) return 'psychic';
    if (n.includes('cannon') || n.includes('missile') || n.includes('launcher') || n.includes('rokkit') || n.includes('grenade') || n.includes('mortar')) return 'artillery';
    return modelProj || 'bolter';
  }

  const PROJ_COLORS = {
    bolter:      { core: '#fef08a', glow: '#f59e0b' },
    dakka:       { core: '#fde047', glow: '#ea580c' },
    plasma:      { core: '#e0f2fe', glow: '#38bdf8' },
    melta:       { core: '#fff7ed', glow: '#f97316' },
    flamer:      { core: '#fef08a', glow: '#ef4444' },
    lascannon:   { core: '#fee2e2', glow: '#ef4444' },
    brightlance: { core: '#f0f9ff', glow: '#38bdf8' },
    gauss:       { core: '#d1fae5', glow: '#10b981' },
    psychic:     { core: '#f5d0fe', glow: '#c084fc' },
    artillery:   { core: '#fef08a', glow: '#f97316' }
  };

  class BattlefieldArena {
    constructor(opts) {
      this.canvas = opts.canvas;
      this.hudEl = opts.hudEl;
      this.consoleEl = opts.consoleEl;
      this.ctx = this.canvas.getContext('2d');
      this.MODELS = window.W40K_MODELS;
      this.DATA = window.W40K_DATASHEETS;

      this.unitA = null;
      this.unitB = null;
      this.options = null;
      this.mode = 'duel';
      this.timeline = null;
      this.duelSim = null;

      // Live playback cursor
      this.eventIndex = -1;
      this.stepIndex = -1;
      this.playing = false;
      this.finished = false;
      this.speed = 1; // 1 | 2 | 4
      this.stepTimer = null;
      this.inMeleeEngagement = false;

      // Displayed HP snapshots (updated smoothly as each weapon resolves!)
      this.dispA = { hp: 10, maxHp: 10, models: 1, maxModels: 1, unitW: 10 };
      this.dispB = { hp: 14, maxHp: 14, models: 1, maxModels: 1, unitW: 14 };

      // 60 FPS HD-2D Visual Effects Particles
      this.projectiles = [];
      this.slashes = [];
      this.reticles = [];
      this.floatTexts = [];
      this.sparks = [];
      this.embers = [];
      this.shakeTime = 0;
      this.recoilA = 0;
      this.recoilB = 0;
      this.lungeA = 0;
      this.lungeB = 0;
      this.hitFlashA = 0;
      this.hitFlashB = 0;

      // Seed ambient drifting battlefield embers
      for (let i = 0; i < 36; i++) {
        this.embers.push({
          x: Math.random(),
          y: Math.random(),
          vx: (Math.random() - 0.35) * 0.00045,
          vy: -0.00035 - Math.random() * 0.0007,
          r: 1 + Math.random() * 2.2,
          alpha: 0.25 + Math.random() * 0.65,
          phase: Math.random() * Math.PI * 2
        });
      }

      this._raf = null;
      this._lastTs = 0;
      this.startRenderLoop();
    }

    setMatchup({ unitA, unitB, options, mode, timeline, duelSim, autoPlay }) {
      this.stopPlayback();
      this.unitA = unitA;
      this.unitB = unitB;
      this.options = options || {};
      this.mode = mode || 'duel';
      this.timeline = timeline;
      this.duelSim = duelSim || null;

      // Preload HD-2D sprite bitmaps
      this.MODELS.getModelSprite(unitA.modelKey, unitA.customPhotoUrl);
      this.MODELS.getModelSprite(unitB.modelKey, unitB.customPhotoUrl);

      this.resetToStart();
      if (autoPlay && timeline && timeline.events.length > 0) {
        this.play();
      }
    }

    resetToStart() {
      this.stopPlayback();
      this.eventIndex = -1;
      this.stepIndex = -1;
      this.finished = false;
      this.inMeleeEngagement = (this.mode === 'fighting');
      this.projectiles = [];
      this.slashes = [];
      this.reticles = [];
      this.floatTexts = [];
      this.sparks = [];

      if (this.timeline) {
        this.dispA = {
          hp: this.timeline.maxHpA, maxHp: this.timeline.maxHpA,
          models: this.timeline.startModelsA, maxModels: this.timeline.startModelsA,
          unitW: this.timeline.unitWA
        };
        this.dispB = {
          hp: this.timeline.maxHpB, maxHp: this.timeline.maxHpB,
          models: this.timeline.startModelsB, maxModels: this.timeline.startModelsB,
          unitW: this.timeline.unitWB
        };
      }
      this.renderWoundsHUD();
      this.renderDiceConsole();
    }

    stopPlayback() {
      this.playing = false;
      if (this.stepTimer) {
        clearTimeout(this.stepTimer);
        this.stepTimer = null;
      }
    }

    setSpeed(mult) {
      this.speed = mult;
    }

    play() {
      if (!this.timeline || !this.timeline.events.length) return;
      if (this.finished) this.resetToStart();
      this.playing = true;
      this.advanceStep();
    }

    stepOnce() {
      this.stopPlayback();
      if (!this.timeline || !this.timeline.events.length) return;
      if (this.finished) this.resetToStart();
      this._doAdvance(false);
    }

    skipToEnd() {
      this.stopPlayback();
      if (!this.timeline || !this.timeline.events.length) return;
      this.eventIndex = this.timeline.events.length - 1;
      const lastEv = this.timeline.events[this.eventIndex];
      this.stepIndex = lastEv ? lastEv.steps.length : 0;
      this.finished = true;
      this.projectiles = [];
      this.slashes = [];
      if (this.timeline.events.some((e) => e.phase === 'fighting')) {
        this.inMeleeEngagement = true;
      }
      this.dispA = {
        hp: this.timeline.remHpA, maxHp: this.timeline.maxHpA,
        models: this.timeline.remModelsA, maxModels: this.timeline.startModelsA,
        unitW: this.timeline.unitWA
      };
      this.dispB = {
        hp: this.timeline.remHpB, maxHp: this.timeline.maxHpB,
        models: this.timeline.remModelsB, maxModels: this.timeline.startModelsB,
        unitW: this.timeline.unitWB
      };
      this.renderWoundsHUD();
      this.renderDiceConsole();
    }

    advanceStep() {
      if (!this.playing) return;
      this._doAdvance(true);
    }

    _doAdvance(scheduleNext) {
      const events = this.timeline.events;
      if (!events.length) {
        this.finished = true;
        this.playing = false;
        this.renderDiceConsole();
        return;
      }

      if (this.eventIndex < 0) {
        this.eventIndex = 0;
        this.stepIndex = 0;
      } else {
        const curEv = events[this.eventIndex];
        if (this.stepIndex < curEv.steps.length) {
          this.stepIndex++;
        } else {
          this.eventIndex++;
          this.stepIndex = 0;
        }
      }

      if (this.eventIndex >= events.length) {
        this.eventIndex = events.length - 1;
        this.finished = true;
        this.playing = false;
        this.renderWoundsHUD();
        this.renderDiceConsole();
        return;
      }

      const ev = events[this.eventIndex];
      if (ev.phase === 'fighting') this.inMeleeEngagement = true;

      // Trigger HD-2D Dawn of War Animations at exact key dice steps!
      if (this.stepIndex === 0) {
        this.triggerAttackVFX(ev);
      }
      // When reaching final step (damage callout / event completion), apply live wound bar update + impact burst!
      if (this.stepIndex >= ev.steps.length) {
        this.applyEventImpact(ev);
      }

      this.renderWoundsHUD();
      this.renderDiceConsole();

      if (scheduleNext && this.playing) {
        const isDamagePause = this.stepIndex >= ev.steps.length;
        const baseDelay = isDamagePause ? 920 : 540;
        this.stepTimer = setTimeout(() => this.advanceStep(), Math.max(120, Math.round(baseDelay / this.speed)));
      }
    }

    // ---------- DAWN OF WAR HD-2D COMBAT VFX TRIGGERS ----------
    triggerAttackVFX(ev) {
      const fromA = ev.side === 'A';
      if (ev.phase === 'charge') {
        this.lungeA = 1;
        this.spawnFloatText(0.5, 0.34, ev.chargeSucceeded ? 'CHARGE!' : 'CHARGE FAILED', ev.chargeSucceeded ? '#22c55e' : '#ef4444');
        return;
      }
      if (ev.phase === 'fighting') {
        if (fromA) this.lungeA = 1.0; else this.lungeB = 1.0;
        const count = Math.min(4, Math.max(1, ev.weaponCount || 1));
        for (let i = 0; i < count; i++) {
          this.slashes.push({
            x: fromA ? 0.57 + (Math.random() - 0.5) * 0.08 : 0.43 + (Math.random() - 0.5) * 0.08,
            y: 0.54 + (Math.random() - 0.5) * 0.14,
            angle: (fromA ? -0.6 : 0.6) + (Math.random() - 0.5) * 0.8,
            life: 0,
            maxLife: 0.42,
            color: ev.devWounds > 0 ? '#c084fc' : (fromA ? '#38bdf8' : '#fb7185')
          });
        }
        return;
      }

      // Shooting projectiles!
      if (fromA) this.recoilA = 1.0; else this.recoilB = 1.0;
      const modelMeta = this.MODELS.MODEL_CATALOG[fromA ? this.unitA.modelKey : this.unitB.modelKey] || {};
      const style = guessProjectileStyle(ev.rawWeaponName, ev.isTorrent, modelMeta.proj);
      const colors = PROJ_COLORS[style] || PROJ_COLORS.bolter;
      const shots = style === 'flamer' ? 1 : Math.min(10, Math.max(2, ev.attacks || 2));

      for (let i = 0; i < shots; i++) {
        this.projectiles.push({
          style,
          fromA,
          startX: fromA ? 0.29 + (Math.random() - 0.5) * 0.06 : 0.71 + (Math.random() - 0.5) * 0.06,
          startY: 0.46 + (Math.random() - 0.5) * 0.16,
          endX: fromA ? 0.73 + (Math.random() - 0.5) * 0.09 : 0.27 + (Math.random() - 0.5) * 0.09,
          endY: 0.50 + (Math.random() - 0.5) * 0.16,
          delay: i * 0.045,
          t: 0,
          duration: style === 'lascannon' || style === 'brightlance' || style === 'melta' ? 0.32 : (style === 'flamer' ? 0.52 : 0.38),
          core: colors.core,
          glow: colors.glow
        });
      }
    }

    applyEventImpact(ev) {
      this.dispA = { ...ev.snapshotA };
      this.dispB = { ...ev.snapshotB };

      const targetX = ev.side === 'A' ? 0.74 : 0.26;
      const targetY = 0.52;

      if (ev.damageDealt > 0) {
        if (ev.side === 'A') this.hitFlashB = 1.0; else this.hitFlashA = 1.0;
        if (ev.damageDealt >= 3) this.shakeTime = 0.28;

        // Hivemind-style targeting reticle + shockwave ring!
        this.reticles.push({ x: targetX, y: targetY, life: 0, maxLife: 0.65, color: ev.devWounds > 0 ? '#c084fc' : '#ef4444' });

        // Floating damage popup
        const txt = ev.modelsSlain > 0 && (ev.side === 'A' ? this.dispB.maxModels > 1 : this.dispA.maxModels > 1)
          ? `-${ev.damageDealt}W (${ev.modelsSlain} SLAIN!)`
          : `-${ev.damageDealt} DAMAGE`;
        this.spawnFloatText(targetX, targetY - 0.14, txt, ev.devWounds > 0 ? '#e879f9' : '#f87171');

        // Burst hit sparks
        for (let i = 0; i < 18; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 0.08 + Math.random() * 0.22;
          this.sparks.push({
            x: targetX, y: targetY,
            vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 0.08,
            life: 0, maxLife: 0.45 + Math.random() * 0.25,
            color: ev.devWounds > 0 ? '#c084fc' : (i % 2 === 0 ? '#fbbf24' : '#ef4444')
          });
        }
      } else if (ev.totalHits > 0) {
        // Saved / deflected shield flash!
        this.reticles.push({ x: targetX, y: targetY, life: 0, maxLife: 0.45, color: '#38bdf8' });
        this.spawnFloatText(targetX, targetY - 0.12, 'DEFLECTED!', '#38bdf8');
      }
    }

    spawnFloatText(x, y, text, color) {
      this.floatTexts.push({ x, y, text, color, life: 0, maxLife: 1.25 });
    }

    // ---------- 60 FPS HD-2D DAWN OF WAR RENDER LOOP ----------
    startRenderLoop() {
      const tick = (ts) => {
        const dt = Math.min(0.05, (ts - (this._lastTs || ts)) / 1000);
        this._lastTs = ts;
        this.updateVFX(dt);
        this.drawArena(ts / 1000);
        this._raf = requestAnimationFrame(tick);
      };
      this._raf = requestAnimationFrame(tick);
    }

    updateVFX(dt) {
      this.recoilA = Math.max(0, this.recoilA - dt * 4.5);
      this.recoilB = Math.max(0, this.recoilB - dt * 4.5);
      this.lungeA = Math.max(0, this.lungeA - dt * 2.4);
      this.lungeB = Math.max(0, this.lungeB - dt * 2.4);
      this.hitFlashA = Math.max(0, this.hitFlashA - dt * 2.8);
      this.hitFlashB = Math.max(0, this.hitFlashB - dt * 2.8);
      this.shakeTime = Math.max(0, this.shakeTime - dt);

      for (const e of this.embers) {
        e.x += e.vx; e.y += e.vy;
        if (e.y < -0.05) { e.y = 1.05; e.x = Math.random(); }
        if (e.x < -0.05) e.x = 1.05;
        if (e.x > 1.05) e.x = -0.05;
      }

      this.projectiles = this.projectiles.filter((p) => {
        if (p.delay > 0) { p.delay -= dt; return true; }
        p.t += dt / p.duration;
        return p.t < 1;
      });
      this.slashes = this.slashes.filter((s) => { s.life += dt; return s.life < s.maxLife; });
      this.reticles = this.reticles.filter((r) => { r.life += dt; return r.life < r.maxLife; });
      this.floatTexts = this.floatTexts.filter((f) => { f.life += dt; f.y -= dt * 0.08; return f.life < f.maxLife; });
      this.sparks = this.sparks.filter((s) => {
        s.life += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 0.45 * dt;
        return s.life < s.maxLife;
      });
    }

    drawArena(time) {
      if (!this.canvas || !this.unitA || !this.unitB) return;
      const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      const rect = this.canvas.parentElement.getBoundingClientRect();
      const W = Math.max(320, Math.floor(rect.width));
      const H = Math.max(250, Math.floor(rect.height));
      if (this.canvas.width !== W * dpr || this.canvas.height !== H * dpr) {
        this.canvas.width = W * dpr;
        this.canvas.height = H * dpr;
      }

      const ctx = this.ctx;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const shakeX = this.shakeTime > 0 ? (Math.random() - 0.5) * 9 : 0;
      const shakeY = this.shakeTime > 0 ? (Math.random() - 0.5) * 6 : 0;
      ctx.save();
      ctx.translate(shakeX, shakeY);

      const fColA = (this.DATA.FACTION_META[this.unitA.faction] && this.DATA.FACTION_META[this.unitA.faction].color) || '#38bdf8';
      const fColB = (this.DATA.FACTION_META[this.unitB.faction] && this.DATA.FACTION_META[this.unitB.faction].color) || '#f59e0b';

      // 1. HD-2D Split-Faction Grimdark Battlefield Sky
      const sky = ctx.createLinearGradient(0, 0, W, 0);
      sky.addColorStop(0, fColA + '38');
      sky.addColorStop(0.42, '#0b101d');
      sky.addColorStop(0.58, '#0b101d');
      sky.addColorStop(1, fColB + '38');
      ctx.fillStyle = '#070b14';
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W, H);

      // Warm Distant Horizon Fires (Dawn of War battle glow)
      const glow = ctx.createRadialGradient(W * 0.5, H * 0.58, 10, W * 0.5, H * 0.58, W * 0.52);
      glow.addColorStop(0, 'rgba(245, 158, 11, 0.16)');
      glow.addColorStop(0.55, 'rgba(185, 28, 28, 0.06)');
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      // 2. Parallax Gothic Imperial Basilica Ruins Silhouette
      const horizonY = H * 0.54;
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.moveTo(0, horizonY);
      const skyline = [
        [0.04, 0.24], [0.09, 0.24], [0.11, 0.36], [0.16, 0.36], [0.18, 0.16], [0.22, 0.26],
        [0.27, 0.42], [0.38, 0.46], [0.45, 0.33], [0.48, 0.44], [0.56, 0.46], [0.64, 0.38],
        [0.72, 0.22], [0.76, 0.14], [0.80, 0.28], [0.87, 0.36], [0.92, 0.25], [0.97, 0.34], [1, 0.42]
      ];
      for (const [sx, sy] of skyline) ctx.lineTo(W * sx, H * sy);
      ctx.lineTo(W, horizonY);
      ctx.closePath();
      ctx.fill();

      // Gothic arched windows glow in ruins
      ctx.fillStyle = 'rgba(245, 158, 11, 0.22)';
      [0.195, 0.755].forEach((rx) => {
        ctx.beginPath();
        ctx.ellipse(W * rx, H * 0.28, 4, 11, 0, 0, Math.PI * 2);
        ctx.fill();
      });

      // 3. 2.5D Perspective Cratered Ash Battlefield Ground Plane
      const groundGrad = ctx.createLinearGradient(0, horizonY, 0, H);
      groundGrad.addColorStop(0, '#111827');
      groundGrad.addColorStop(0.35, '#172033');
      groundGrad.addColorStop(1, '#0a0f1c');
      ctx.fillStyle = groundGrad;
      ctx.fillRect(0, horizonY, W, H - horizonY);

      // Subtle tactical perspective grid lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
      ctx.lineWidth = 1;
      for (let i = 1; i <= 4; i++) {
        const gy = horizonY + ((H - horizonY) * (i * i)) / 18;
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
      }
      for (let i = -4; i <= 4; i++) {
        ctx.beginPath();
        ctx.moveTo(W * 0.5 + i * W * 0.09, horizonY);
        ctx.lineTo(W * 0.5 + i * W * 0.22, H);
        ctx.stroke();
      }

      // Center Battlefield Objective Ring
      ctx.save();
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.22)';
      ctx.setLineDash([6, 5]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(W * 0.5, H * 0.74, W * 0.09, H * 0.065, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Ruined Cover Wall around Defender if Benefit of Cover or Stealth active!
      const defHasCover = this.options && this.options.defender && (this.options.defender.inCover || this.options.defender.stealth);
      if (defHasCover) {
        ctx.save();
        ctx.fillStyle = 'rgba(51, 65, 85, 0.85)';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(W * 0.59, H * 0.78);
        ctx.lineTo(W * 0.61, H * 0.61);
        ctx.lineTo(W * 0.64, H * 0.65);
        ctx.lineTo(W * 0.66, H * 0.59);
        ctx.lineTo(W * 0.67, H * 0.78);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#38bdf8';
        ctx.font = '700 10px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(this.options.defender.stealth ? 'STEALTH COVER' : 'COVER (BS -1)', W * 0.63, H * 0.84);
        ctx.restore();
      }

      // 4. Draw Squad Formations (HD-2D Dawn of War Combat Miniatures!)
      this.drawSquadSide(ctx, W, H, time, 'A', this.unitA, this.dispA, fColA);
      this.drawSquadSide(ctx, W, H, time, 'B', this.unitB, this.dispB, fColB);

      // 5. Draw Active Shooting Projectiles & Flamer Cones
      for (const p of this.projectiles) {
        if (p.delay > 0) continue;
        const sx = p.startX * W, sy = p.startY * H;
        const ex = p.endX * W, ey = p.endY * H;
        const cx = sx + (ex - sx) * p.t;
        const cy = sy + (ey - sy) * p.t;

        ctx.save();
        if (p.style === 'flamer') {
          const grad = ctx.createLinearGradient(sx, sy, ex, ey);
          grad.addColorStop(0, 'rgba(254, 240, 138, 0.92)');
          grad.addColorStop(0.55, 'rgba(249, 115, 22, 0.75)');
          grad.addColorStop(1, 'rgba(220, 38, 38, 0.08)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(cx, cy - 26 * p.t);
          ctx.lineTo(cx, cy + 26 * p.t);
          ctx.closePath();
          ctx.fill();
        } else if (p.style === 'lascannon' || p.style === 'brightlance' || p.style === 'melta') {
          const alpha = 1 - p.t;
          ctx.strokeStyle = p.glow;
          ctx.globalAlpha = alpha * 0.65;
          ctx.lineWidth = p.style === 'melta' ? 11 : 8;
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();

          ctx.strokeStyle = p.core;
          ctx.globalAlpha = alpha;
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();
        } else {
          // Bolter / Plasma / Gauss / Artillery streak
          const tailT = Math.max(0, p.t - 0.18);
          const tx = sx + (ex - sx) * tailT;
          const ty = sy + (ey - sy) * tailT;
          ctx.strokeStyle = p.glow;
          ctx.lineWidth = p.style === 'plasma' || p.style === 'artillery' ? 7 : 4.5;
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(cx, cy); ctx.stroke();
          ctx.fillStyle = p.core;
          ctx.beginPath(); ctx.arc(cx, cy, p.style === 'plasma' ? 4.5 : 2.8, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }

      // 6. Draw Dawn of War Melee Slash Arcs
      for (const s of this.slashes) {
        const prog = s.life / s.maxLife;
        ctx.save();
        ctx.translate(s.x * W, s.y * H);
        ctx.rotate(s.angle);
        ctx.strokeStyle = s.color;
        ctx.globalAlpha = 1 - prog;
        ctx.lineWidth = 6 * (1 - prog * 0.5);
        ctx.beginPath();
        ctx.arc(0, 0, 32 + prog * 16, -1.1, 1.1);
        ctx.stroke();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, 32 + prog * 16, -0.9, 0.9);
        ctx.stroke();
        ctx.restore();
      }

      // 7. Draw Hivemind Targeting Reticles & Impact Shockwave Rings
      for (const r of this.reticles) {
        const prog = r.life / r.maxLife;
        const rx = r.x * W, ry = r.y * H;
        const rad = 18 + prog * 48;
        ctx.save();
        ctx.strokeStyle = r.color;
        ctx.globalAlpha = 1 - prog;
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(rx, ry, rad, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(rx, ry, rad * 0.55, 0, Math.PI * 2); ctx.stroke();
        // Reticle crosshairs
        ctx.beginPath();
        ctx.moveTo(rx - rad - 8, ry); ctx.lineTo(rx - rad + 6, ry);
        ctx.moveTo(rx + rad - 6, ry); ctx.lineTo(rx + rad + 8, ry);
        ctx.moveTo(rx, ry - rad - 8); ctx.lineTo(rx, ry - rad + 6);
        ctx.moveTo(rx, ry + rad - 6); ctx.lineTo(rx, ry + rad + 8);
        ctx.stroke();
        ctx.restore();
      }

      // 8. Draw Sparks & Ambient Drifting Embers
      for (const sp of this.sparks) {
        ctx.fillStyle = sp.color;
        ctx.globalAlpha = 1 - sp.life / sp.maxLife;
        ctx.fillRect(sp.x * W - 2, sp.y * H - 2, 4, 4);
      }
      ctx.globalAlpha = 1;
      for (const e of this.embers) {
        const flicker = 0.6 + 0.4 * Math.sin(time * 3.5 + e.phase);
        ctx.fillStyle = `rgba(251, 191, 36, ${(e.alpha * flicker).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(e.x * W, e.y * H, e.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 9. Floating Combat Damage Popups
      for (const f of this.floatTexts) {
        const alpha = Math.min(1, (1 - f.life / f.maxLife) * 1.6);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = '900 16px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(7, 11, 20, 0.9)';
        ctx.strokeText(f.text, f.x * W, f.y * H);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x * W, f.y * H);
        ctx.restore();
      }

      // 10. Top-Center Phase / Range Banner inside Arena
      const curEv = this.eventIndex >= 0 && this.timeline && this.timeline.events[this.eventIndex];
      const bannerTxt = this.finished
        ? (this.mode === 'duel'
          ? (this.timeline.winner === 'A' ? `🏆 ${this.unitA.name.toUpperCase()} WINS!`
            : this.timeline.winner === 'B' ? `🏆 ${this.unitB.name.toUpperCase()} WINS!`
              : '⚔️ DOUBLE KILL / DRAW!')
          : `VOLLEY COMPLETE · ${this.dispB.maxHp - this.dispB.hp} DAMAGE DEALT`)
        : curEv
          ? `ROUND 0${curEv.round} · ${curEv.phase.toUpperCase()} — ${curEv.attackerName.toUpperCase()}`
          : `${this.unitA.name.toUpperCase()}  vs  ${this.unitB.name.toUpperCase()}`;

      ctx.save();
      ctx.font = '800 12px ui-monospace, SFMono-Regular, monospace';
      const tw = ctx.measureText(bannerTxt).width + 26;
      ctx.fillStyle = 'rgba(11, 15, 23, 0.82)';
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.5)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(W / 2 - tw / 2, 10, tw, 24, 999) : ctx.rect(W / 2 - tw / 2, 10, tw, 24);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.fillText(bannerTxt, W / 2, 26);
      ctx.restore();

      ctx.restore();
    }

    drawSquadSide(ctx, W, H, time, side, unit, disp, factionColor) {
      const isA = side === 'A';
      const sprite = this.MODELS.getModelSprite(unit.modelKey, unit.customPhotoUrl);
      const meta = this.MODELS.MODEL_CATALOG[unit.modelKey] || { heightMm: 39 };
      const otherUnit = isA ? this.unitB : this.unitA;
      const otherMeta = this.MODELS.MODEL_CATALOG[otherUnit.modelKey] || { heightMm: 39 };

      const maxShown = Math.min(disp.maxModels, 10);
      const aliveShown = Math.min(disp.models, maxShown);
      const isEliminated = disp.hp <= 0;

      // TRUE PROPORTIONAL TABLETOP SIZING using authentic miniature height in mm!
      // Sprites are height-normalized (body spans y=8..248 of 256px) with natural aspect ratio,
      // so a 30mm Guardsman vs 175mm Knight Paladin or 86mm Leman Russ Tank displays genuine
      // tabletop height AND width hierarchy on the Battlefield Arena!
      const hA = meta.heightMm || 39;
      const hOther = otherMeta.heightMm || 39;
      const maxPairMm = Math.max(hA, hOther, 58);
      const maxPixelHeight = Math.min(H * 0.72, 206);
      // Gentle perceptual exponent (0.78) keeps 28mm Termagants readable alongside a 175mm Titanic Knight while preserving authentic scale hierarchy!
      const relRatio = Math.pow(hA / maxPairMm, 0.78);
      const squadCrowdFactor = maxShown > 6 ? 0.84 : (maxShown > 3 ? 0.92 : 1.0);
      const spriteH = Math.max(44, Math.min(maxPixelHeight, maxPixelHeight * relRatio * squadCrowdFactor));
      const aspect = (sprite && sprite.naturalWidth && sprite.naturalHeight)
        ? (sprite.naturalWidth / sprite.naturalHeight)
        : 1.0;
      const spriteW = Math.min(spriteH * aspect, W * 0.36);

      const meleeShift = this.inMeleeEngagement ? (isA ? W * 0.12 : -W * 0.12) : 0;
      const lungePx = isA ? this.lungeA * 46 : -this.lungeB * 46;
      const recoilPx = isA ? -this.recoilA * 10 : this.recoilB * 10;
      const hitFlash = isA ? this.hitFlashA : this.hitFlashB;

      const baseCenterX = (isA ? W * 0.24 : W * 0.76) + meleeShift + lungePx + recoilPx;
      // Anchor feet/treads directly on the shared battlefield ground plane so tall models genuinely tower upwards!
      const groundLineY = H * 0.87;

      const slots = [];
      if (maxShown === 1) {
        slots.push({ x: baseCenterX, groundY: groundLineY, idx: 0 });
      } else {
        const cols = maxShown <= 3 ? maxShown : (maxShown <= 6 ? 3 : 5);
        const rows = Math.ceil(maxShown / cols);
        const maxSpanX = W * 0.34;
        const stepX = Math.min(spriteW * 0.72, cols > 1 ? maxSpanX / (cols - 1) : 0);
        const stepY = Math.min(28, spriteH * 0.24);
        for (let i = 0; i < maxShown; i++) {
          const r = Math.floor(i / cols);
          const c = i % cols;
          const offsetX = (c - (cols - 1) / 2) * stepX;
          // Back row sits higher (smaller Y) and front row sits on groundLineY
          const offsetY = (r - (rows - 1)) * stepY;
          slots.push({ x: baseCenterX + offsetX, groundY: groundLineY + offsetY, idx: i });
        }
      }

      // Draw back-to-front by groundY for authentic HD-2D depth sorting!
      slots.sort((a, b) => a.groundY - b.groundY);

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      for (const sl of slots) {
        const alive = sl.idx < aliveShown && !isEliminated;
        const bob = alive ? Math.sin(time * 3.2 + sl.idx * 0.9) * 1.8 : 0;
        const ringRx = Math.max(spriteW * 0.39, spriteH * 0.27);
        const ringRy = Math.max(4.5, Math.min(18, spriteH * 0.088));

        // Tactical Dawn of War Ground Selection Ring directly beneath feet/treads
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(sl.x, sl.groundY, ringRx, ringRy, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(2, 6, 23, 0.58)';
        ctx.fill();
        ctx.strokeStyle = alive ? factionColor : 'rgba(239, 68, 68, 0.35)';
        ctx.lineWidth = maxShown === 1 ? 2.4 : 1.5;
        ctx.stroke();
        ctx.restore();

        if (sprite) {
          ctx.save();
          ctx.translate(sl.x, sl.groundY + bob);
          if (!isA) ctx.scale(-1, 1);
          if (!alive) {
            ctx.filter = 'grayscale(100%) brightness(0.58)';
            ctx.globalAlpha = 0.42;
          } else if (hitFlash > 0.1) {
            ctx.filter = `brightness(${1 + hitFlash * 0.95}) drop-shadow(0 0 10px #ef4444)`;
          } else {
            ctx.filter = 'drop-shadow(0 5px 6px rgba(0, 0, 0, 0.55))';
          }
          // Feet sit at 96.8% of the normalized PNG height -> flush inside the base ellipse!
          ctx.drawImage(sprite, -spriteW / 2, -spriteH * 0.965, spriteW, spriteH);
          ctx.restore();
        }
      }

      // Hivemind Dice "ELIMINATED" stamp across defeated unit!
      if (isEliminated) {
        ctx.save();
        const bx = isA ? W * 0.25 : W * 0.75;
        const by = H * 0.67;
        ctx.fillStyle = 'rgba(127, 29, 29, 0.92)';
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(bx - 66, by - 14, 132, 28, 6) : ctx.rect(bx - 66, by - 14, 132, 28);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#fecaca';
        ctx.font = '900 13px ui-monospace, SFMono-Regular, monospace';
        ctx.textAlign = 'center';
        ctx.fillText('ELIMINATED', bx, by + 5);
        ctx.restore();
      }
    }

    // ---------- HIVEMIND-STYLE SEGMENTED WOUNDS HUD ON BOTH UNITS ----------
    renderWoundsHUD() {
      if (!this.hudEl || !this.unitA || !this.unitB) return;

      const buildUnitHud = (unit, disp, side) => {
        const fCol = (this.DATA.FACTION_META[unit.faction] && this.DATA.FACTION_META[unit.faction].accent) || '#38bdf8';
        const isDead = disp.hp <= 0;
        const maxSegs = Math.min(disp.maxHp, 22);
        const filledSegs = disp.maxHp <= 22 ? disp.hp : Math.round((disp.hp / disp.maxHp) * maxSegs);

        let segs = '';
        for (let i = 0; i < maxSegs; i++) {
          const on = i < filledSegs;
          segs += `<span class="arena-wp-seg ${on ? 'on' : ''}" style="${on ? `background:${fCol};box-shadow:0 0 6px ${fCol}66;` : ''}"></span>`;
        }

        const defLine = `T${unit.stats.T} / ${unit.stats.Sv}+${unit.stats.Inv ? ` / ${unit.stats.Inv}++${unit.stats.invRangedOnly ? ' RANGED' : ''}` : ''}`;
        return `
          <div class="arena-unit-hud ${isDead ? 'dead' : ''}" style="border-color:${isDead ? 'var(--danger)' : fCol + '55'}">
            <div class="arena-hud-top">
              <div>
                <div class="arena-hud-faction" style="color:${fCol}">${esc(unit.faction)} · ${unit.pts ? unit.pts + ' PTS' : '11TH ED'}</div>
                <div class="arena-hud-name">${esc(unit.name)}</div>
              </div>
              <div class="arena-hud-def">${esc(defLine)}</div>
            </div>
            <div class="arena-wp-bar">${segs}</div>
            <div class="arena-hud-bottom">
              <span class="arena-wp-lbl">WOUNDS${disp.maxModels > 1 ? ` · MODELS ${disp.models}/${disp.maxModels}` : ''}</span>
              <span class="arena-wp-num" style="color:${isDead ? 'var(--danger)' : fCol}">${disp.hp} / ${disp.maxHp}</span>
            </div>
          </div>
        `;
      };

      this.hudEl.innerHTML = buildUnitHud(this.unitA, this.dispA, 'A') + buildUnitHud(this.unitB, this.dispB, 'B');
    }

    // ---------- HIVEMIND-STYLE STEP-BY-STEP DICE CONSOLE ----------
    renderDiceConsole() {
      if (!this.consoleEl) return;
      if (!this.timeline || !this.timeline.events.length) {
        this.consoleEl.innerHTML = `<div class="empty-note">Select active weapons and click <strong>▶ Watch Battle</strong> to roll live dice in the arena.</div>`;
        return;
      }

      const ev = this.eventIndex >= 0 ? this.timeline.events[this.eventIndex] : null;
      const showSummaryBar = this.mode === 'duel' && this.duelSim;

      let consoleHtml = '';

      if (ev) {
        const visibleSteps = ev.steps.slice(0, this.stepIndex + 1);
        const showDamageFooter = this.stepIndex >= ev.steps.length;

        consoleHtml += `
          <div class="hm-card">
            <div class="hm-card-head">
              <div>
                <span class="hm-round-tag">ROUND 0${ev.round} / ${ev.phase.toUpperCase()}</span>
                <strong class="hm-weapon-title">${esc(ev.attackerName)} — ${esc(ev.weaponName)}</strong>
              </div>
              <div class="hm-mods">
                ${ev.modifiers.map((m) => `<span class="hm-mod-pill">${esc(m)}</span>`).join('')}
                <span class="hm-step-counter">Event ${this.eventIndex + 1}/${this.timeline.events.length}</span>
              </div>
            </div>

            <div class="hm-rows">
              ${visibleSteps.map((st, sIdx) => {
                const isLatest = sIdx === this.stepIndex && !showDamageFooter;
                return `
                  <div class="hm-row ${isLatest ? 'hm-row-new' : ''}">
                    <div class="hm-row-label">${esc(st.label)}</div>
                    <div class="hm-dice-line">
                      ${st.dice.map((d) => {
                        if (d.torrent) return `<span class="hm-die hm-success">AUTO</span>`;
                        if (d.noSave) return `<span class="hm-die hm-fail">NO SV</span>`;
                        let cls = 'hm-neutral';
                        if (st.kind === 'save' || st.kind === 'fnp') {
                          cls = d.outcome === 'saved' ? 'hm-success' : 'hm-fail';
                        } else if (st.kind === 'damage') {
                          cls = d.outcome === 'dev' ? 'hm-dev' : 'hm-damage';
                        } else if (st.kind === 'attacks') {
                          cls = 'hm-neutral';
                        } else {
                          if (d.outcome === 'dev') cls = 'hm-dev';
                          else if (d.outcome === 'crit') cls = 'hm-crit';
                          else if (d.outcome === 'success') cls = 'hm-success';
                          else cls = 'hm-fail';
                        }
                        const badge = d.badges && d.badges.length ? `<span class="hm-die-tag">${esc(d.badges[0])}</span>` : '';
                        const inner = d.face ? dieSvg(d.face) : `<span>${esc(d.displayVal)}</span>`;
                        return `<span class="hm-die ${cls} ${isLatest ? 'hm-spin' : ''}" title="${d.displayVal ? d.displayVal + 'W' : 'Rolled ' + d.face}">
                          ${inner}${badge}
                        </span>`;
                      }).join('')}
                      ${st.totalDice && st.totalDice > st.dice.length ? `<span class="hm-more">+${st.totalDice - st.dice.length} more</span>` : ''}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>

            ${showDamageFooter ? `
              <div class="hm-damage-banner ${ev.damageDealt > 0 ? 'hit' : 'miss'}">
                ${ev.phase === 'charge'
                  ? (ev.chargeSucceeded ? '⚡ CHARGE SUCCEEDED — ENGAGED IN MELEE!' : '✕ CHARGE FAILED')
                  : ev.damageDealt > 0
                    ? `💥 ${ev.damageDealt} DAMAGE${ev.modelsSlain > 0 ? ` · ${ev.modelsSlain} MODEL${ev.modelsSlain > 1 ? 'S' : ''} SLAIN` : ''}`
                    : '🛡️ 0 DAMAGE (ALL SAVED OR MISSED)'}
              </div>
            ` : ''}
          </div>
        `;
      } else {
        consoleHtml += `
          <div class="hm-card" style="text-align:center;padding:18px;">
            <div style="font-size:13.5px;font-weight:800;margin-bottom:4px;">Ready in the Battlefield Arena</div>
            <div style="font-size:12.5px;color:var(--muted);">
              Click <strong>▶ Watch Battle</strong> to watch the HD-2D units shoot, charge &amp; clash while every D6 dice roll resolves step-by-step.
            </div>
          </div>
        `;
      }

      // Hivemind Dice "SIMULATED DUELS" Win-Rate Probability Card (in Full Duel mode!)
      if (showSummaryBar) {
        const ds = this.duelSim;
        const fColA = (this.DATA.FACTION_META[this.unitA.faction] && this.DATA.FACTION_META[this.unitA.faction].accent) || '#fb7185';
        const fColB = (this.DATA.FACTION_META[this.unitB.faction] && this.DATA.FACTION_META[this.unitB.faction].accent) || '#fbbf24';
        consoleHtml += `
          <div class="hm-duel-summary">
            <div class="hm-duel-title">${ds.trials.toLocaleString()} SIMULATED DUELS (AVG ${ds.avgRounds.toFixed(1)} ROUNDS)</div>
            <div class="hm-bar-row">
              <div class="hm-bar-head"><span>${esc(this.unitA.name.toUpperCase())}</span><strong style="color:${fColA}">${(ds.winAProb * 100).toFixed(2)}%</strong></div>
              <div class="hm-bar-track"><div class="hm-bar-fill" style="width:${(ds.winAProb * 100).toFixed(1)}%;background:${fColA};"></div></div>
            </div>
            <div class="hm-bar-row">
              <div class="hm-bar-head"><span>${esc(this.unitB.name.toUpperCase())}</span><strong style="color:${fColB}">${(ds.winBProb * 100).toFixed(2)}%</strong></div>
              <div class="hm-bar-track"><div class="hm-bar-fill" style="width:${(ds.winBProb * 100).toFixed(1)}%;background:${fColB};"></div></div>
            </div>
            <div class="hm-bar-row">
              <div class="hm-bar-head"><span>DOUBLE KILL / DRAW</span><strong style="color:var(--muted)">${(ds.drawProb * 100).toFixed(2)}%</strong></div>
              <div class="hm-bar-track"><div class="hm-bar-fill" style="width:${(ds.drawProb * 100).toFixed(1)}%;background:#64748b;"></div></div>
            </div>
          </div>
        `;
      }

      this.consoleEl.innerHTML = consoleHtml;
    }
  }

  return { BattlefieldArena };
}));
