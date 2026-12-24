/**
 * Warhammer 40,000 — HD-2D Dawn of War Battlefield Arena & Hivemind Live Dice Console
 * Synchronizes 60 FPS 2.5D Dawn of War squad combat animations with real-time step-by-step
 * Hivemind-style 2D D6 dice rows and segmented wound bars for BOTH units.
 *
 * Visual Accuracy Features:
 *  - Exact 1-to-1 unit model counts (1 to 30+ models, zero artificial cap) in centered staggered
 *    battlefield formations with live per-model casualty tracking.
 *  - Weapon-accurate ranged animations across all 114 weapons (bolters, dakka/gatling hail,
 *    lasguns, lascannons, hypersonic railguns, bright lances, plasma/ion orbs, melta heat lances,
 *    arc lightning bolts, Necron gauss flayers, flamers/warpflamers/acid sprays, psychic warp,
 *    parabolic arcing missiles/grenades/artillery with blast shockwaves, shuriken discs, bio-barbs)
 *    firing directly from alive attacking models with muzzle flashes.
 *  - Weapon-accurate melee & charge animations across all 69 weapons (chainsaw saw-tooth tears,
 *    leaping overhead hammer/axe slams with crater shockwaves, power fist/klaw haymakers, sweeping
 *    reaper scythe arcs, feral claw rakes/lash whip, tank/monster rams, and faction-colored energy
 *    blades) + smooth Charge Rush sprints with dust clouds, speed-lines, and failed-charge skids.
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

  /**
   * Computes balanced, centered battlefield formation row counts summing to EXACTLY `n` models.
   * Examples: 1->[1], 3->[3], 5->[3,2], 10->[5,5], 15->[5,5,5], 20->[7,7,6], 30->[8,8,7,7].
   */
  function buildFormationRows(n) {
    const count = Math.max(1, Math.round(n || 1));
    if (count <= 3) return [count];
    const numRows = count <= 10 ? 2 : (count <= 21 ? 3 : 4);
    const base = Math.floor(count / numRows);
    const rem = count % numRows;
    const rows = [];
    for (let r = 0; r < numRows; r++) {
      rows.push(base + (r < rem ? 1 : 0));
    }
    return rows;
  }

  /**
   * Classifies every ranged weapon across all 58 datasheets into its exact HD-2D animation profile.
   */
  function classifyRangedWeapon(weaponName, isTorrent, modelProj, abilities) {
    const n = String(weaponName || '').toLowerCase();
    const abs = Array.isArray(abilities) ? abilities : [];

    // 1. Torrent / Flamers / Sprays
    if (n.includes('warpflamer')) return 'warpflamer';
    if (n.includes('plague spewer') || n.includes('acid spray')) return 'acidflamer';
    if (n.includes('d-scythe')) return 'brightlance';
    if (isTorrent || n.includes('flamer') || n.includes('skorcha') || n.includes('heavy incinerator')) return 'flamer';

    // 2. Melta / Thermal / Fusion superheated beams
    if (n.includes('melta') || n.includes('thermal') || n.includes('fusion') || n.includes('daemonbreath') || n.includes('wailing doom')) return 'melta';

    // 3. Electric Arc Lightning (AdMech Arc Rifles)
    if (n.includes('arc rifle')) return 'arc';

    // 4. Necron Gauss & Doomsday emerald beams
    if (n.includes('gauss') || n.includes('doomsday') || n.includes('gaze of death')) return 'gauss';

    // 5. Hypersonic Railgun & High-Powered Beam Lances
    if (n.includes('rail rifle')) return 'railgun';
    if (n.includes('bright lance') || n.includes('wraithcannon') || n.includes('volkanite')) return 'brightlance';
    if (n.includes('lascannon') || n.includes('laser destroyer') || n.includes('rupture cannon') || n.includes('arquebus') || n.includes('the lantern')) return 'lascannon';
    if (n.includes('lasgun') || n.includes('galvanic')) return 'lasgun';

    // 6. Psychic / Warp / Nurgle Miasma
    if (n.includes('rotwind')) return 'acidpsychic';
    if (n.includes('gaze of magnus') || n.includes('firestorm') || n.includes('malefic') || n.includes('psycannon') || n.includes('inferno boltgun') || abs.includes('PSYCHIC')) return 'psychic';

    // 7. Plasma / Ion / Ectoplasma / Bio-Plasmic / Venom Cannon orbs
    if (n.includes('heavy venom')) return 'acidplasma';
    if (n.includes('ectoplasma') || n.includes('bio-plasmic')) return 'violetplasma';
    if (n.includes('plasma') || n.includes('ion accelerator') || n.includes('mega-blasta')) return 'plasma';

    // 8. Parabolic Arcing Ordnance: Missiles, Rokkits, Grenades, Battle Cannons, Blight Launchers
    if (n.includes('missile') || n.includes('rokkit') || n.includes('grenade') || n.includes('blight launcher') ||
        n.includes('battle cannon') || n.includes('oppressor') || n.includes('pulveriser') || n.includes('multi-launcher')) return 'missile';

    // 9. Shuriken Discs & Tyranid Organic Bio-Barbs
    if (n.includes('shuriken')) return 'shuriken';
    if (n.includes('fleshborer') || n.includes('spinefist') || n.includes('strangleweb')) return 'bio';

    // 10. Rapid-Fire Gatling / Autocannon / Dakka / Storm Bolter hails
    if (n.includes('gatling') || n.includes('assault cannon') || n.includes('chaincannon') || n.includes('burst cannon') ||
        n.includes('soulreaper') || n.includes('autocannon') || n.includes('snazzgun') || n.includes("mork's roar") ||
        n.includes('storm bolter') || n.includes('shoota') || n.includes('slugga') || n.includes('stubber') || n.includes('defensive array')) return 'gatling';

    // 11. Classic Bolter / Gyrojet shells
    if (n.includes('bolt') || n.includes('combi') || n.includes('kombi') || n.includes('guardian spear') || n.includes('talon of horus')) return 'bolter';

    return modelProj || 'bolter';
  }

  /**
   * Classifies every melee weapon across all 58 datasheets into its exact Dawn of War
   * animation archetype (visual slash/shockwave + unit body motion + faction color).
   */
  function classifyMeleeWeapon(weaponName, isDevastating) {
    const n = String(weaponName || '').toLowerCase();

    // 1. Chainsaw / Chainblade / Chain-Cleaver / Eviscerator / Killsaw
    if (n.includes('chainsword') || n.includes('chainblade') || n.includes('chain-cleaver') ||
        n.includes('chainfist') || n.includes('eviscerator') || n.includes('killsaw') || n.includes('spinegrinder')) {
      return { style: 'chainsaw', color: n.includes('spinegrinder') ? '#ef4444' : '#f97316', core: '#fef08a' };
    }

    // 2. Scythes & Wide Sweep Profiles
    if (n.includes('silence')) return { style: 'scythe', color: '#84cc16', core: '#ecfccb' };
    if (n.includes('scythe of the nightbringer')) return { style: 'scythe', color: '#10b981', core: '#d1fae5' };
    if (n.includes('— sweep') || n.includes('sweep')) {
      const col = n.includes('wailing doom') ? '#f97316'
        : (n.includes('magnus') || n.includes('ghostglaive') || n.includes('nemesis')) ? '#38bdf8'
          : '#fb7185';
      return { style: 'scythe', color: col, core: '#ffffff' };
    }

    // 3. Heavy Overhead Leaping Slam (Hammers, Maces, Great Axes, Big Choppas, Heavy Plague Weapons)
    if (n.includes('hammer') || n.includes('mace') || n.includes('castellan axe') ||
        n.includes('heavy plague') || n.includes('big choppa') || n.includes('kustom choppa') || n.includes('heavy melee')) {
      const col = n.includes('plague') ? '#84cc16'
        : (n.includes('nemesis') || n.includes('castellan')) ? '#38bdf8'
          : (n.includes('mace') ? '#f59e0b' : '#f97316');
      return { style: 'hammer', color: col, core: '#fef08a' };
    }

    // 4. Power Fist / Power Klaw / Dread Klaw / Talon / Hydraulic Claw / Gauntlet
    if (n.includes('fist') || n.includes('klaw') || n.includes('talon of horus') ||
        n.includes('hydraulic claw') || n.includes('gauntlet')) {
      const col = n.includes('klaw') ? '#f59e0b'
        : (n.includes('talon') ? '#ef4444' : '#38bdf8');
      return { style: 'fist', color: col, core: '#e0f2fe' };
    }

    // 5. Vehicle / Monster Ram & Stomp ('Eadbutt, Tracks, Hull, Bulk, Armoured Feet)
    if (n.includes('tracks') || n.includes('hull') || n.includes('bulk') || n.includes('feet') || n.includes('eadbutt')) {
      return { style: 'ram', color: '#f59e0b', core: '#fef3c7' };
    }

    // 6. Feral Claws / Talons / Teeth / Lash Whip / Limbs / Ork Choppa
    if (n.includes('lash whip')) return { style: 'whip', color: '#e879f9', core: '#fdf4ff' };
    if (n.includes('claw') || n.includes('talon') || n.includes('teeth') || n.includes('limbs') || n.includes('choppa')) {
      const col = n.includes('choppa') ? '#fb923c' : '#f43f5e';
      return { style: 'claws', color: col, core: '#ffe4e6' };
    }

    // 7. Energy Blades / Force Weapons / Spears / Hyperphase / Daemon Swords / Close Combat
    let col = '#38bdf8';
    let core = '#e0f2fe';
    if (n.includes('hyperphase')) { col = '#10b981'; core = '#d1fae5'; }
    else if (n.includes('wailing doom')) { col = '#f97316'; core = '#fef08a'; }
    else if (n.includes("drach'nyen") || n.includes('klaive') || n.includes('accursed')) { col = '#c084fc'; core = '#f5d0fe'; }
    else if (n.includes('bubotic')) { col = '#84cc16'; core = '#ecfccb'; }
    else if (n.includes('paragon war blade')) { col = '#fbbf24'; core = '#fef9c3'; }
    else if (n.includes('knives') || n.includes('close combat')) { col = '#cbd5e1'; core = '#ffffff'; }
    if (isDevastating) { col = '#c084fc'; }
    return { style: 'powerblade', color: col, core };
  }

  const PROJ_COLORS = {
    bolter:       { core: '#fef08a', glow: '#f59e0b' },
    gatling:      { core: '#fef9c3', glow: '#f97316' },
    dakka:        { core: '#fde047', glow: '#ea580c' },
    lasgun:       { core: '#fecaca', glow: '#ef4444' },
    lascannon:    { core: '#fff1f2', glow: '#ef4444' },
    railgun:      { core: '#ffffff', glow: '#38bdf8' },
    brightlance:  { core: '#f0f9ff', glow: '#38bdf8' },
    plasma:       { core: '#e0f2fe', glow: '#38bdf8' },
    violetplasma: { core: '#f3e8ff', glow: '#a855f7' },
    acidplasma:   { core: '#ecfccb', glow: '#84cc16' },
    melta:        { core: '#fff7ed', glow: '#f97316' },
    arc:          { core: '#ffffff', glow: '#38bdf8' },
    flamer:       { core: '#fef08a', glow: '#ef4444' },
    warpflamer:   { core: '#e0f2fe', glow: '#a855f7' },
    acidflamer:   { core: '#ecfccb', glow: '#22c55e' },
    gauss:        { core: '#d1fae5', glow: '#10b981' },
    psychic:      { core: '#f5d0fe', glow: '#c084fc' },
    acidpsychic:  { core: '#ecfccb', glow: '#84cc16' },
    missile:      { core: '#fef08a', glow: '#f97316' },
    shuriken:     { core: '#f8fafc', glow: '#38bdf8' },
    bio:          { core: '#fbcfe8', glow: '#a855f7' }
  };

  class BattlefieldArena {
    constructor(opts) {
      this.canvas = opts.canvas;
      this.hudEl = opts.hudEl;
      this.consoleEl = opts.consoleEl;
      this.ctx = this.canvas.getContext('2d');
      this.MODELS = window.W40K_MODELS;
      this.DATA = window.W40K_DATASHEETS;
      this.SFX = window.W40K_SFX || null;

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

      // Smooth engagement & charge animation state (0 = ranged lines, 1 = locked in melee!)
      this.engageTarget = 0;
      this.engageLerp = 0;
      this.chargeAnim = null; // { side, succeeded, t, duration }
      this.meleeAnim = null;  // { side, style, t, duration, jump, heavy }

      // Displayed HP & Model snapshots (exact 1-to-1 sync with unit size!)
      this.dispA = { hp: 10, maxHp: 10, models: 1, maxModels: 1, unitW: 10 };
      this.dispB = { hp: 14, maxHp: 14, models: 1, maxModels: 1, unitW: 14 };

      // Last rendered exact model screen positions (normalized 0..1) so weapons fire from & hit real models!
      this.lastSlotsA = [];
      this.lastSlotsB = [];
      this.lastCanvasW = 900;
      this.lastCanvasH = 300;

      // 60 FPS HD-2D Visual Effects Particles
      this.projectiles = [];
      this.muzzleFlashes = [];
      this.slashes = [];
      this.shockwaves = [];
      this.dustClouds = [];
      this.speedLines = [];
      this.reticles = [];
      this.floatTexts = [];
      this.sparks = [];
      this.embers = [];
      this.pendingMeleeStrike = null;

      // Chronological Battle Dice Log & Persistent Session Roll History
      this.history = [];
      this.historySeq = 0;
      this.historyTab = 'battle'; // 'battle' | 'sessions'
      this.historyExpanded = false; // Compact 1-line bar by default so Plain-English Takeaway sits above the fold!
      this.expandedHistoryIds = new Set();

      this.shakeTime = 0;
      this.shakeIntensity = 7;
      this.recoilA = 0;
      this.recoilB = 0;
      this.knockbackA = 0;
      this.knockbackB = 0;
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

      this._bindConsoleEvents();

      this._raf = null;
      this._lastTs = 0;
      this.startRenderLoop();
    }

    _bindConsoleEvents() {
      if (!this.consoleEl || typeof this.consoleEl.addEventListener !== 'function') return;
      this.consoleEl.addEventListener('click', (e) => {
        const panelToggle = e.target.closest('[data-toggle-history-panel]');
        if (panelToggle) {
          this.historyExpanded = !this.historyExpanded;
          this.renderDiceConsole();
          return;
        }
        const tabBtn = e.target.closest('[data-hist-tab]');
        if (tabBtn) {
          const nextTab = tabBtn.dataset.histTab;
          if (this.historyTab === nextTab && this.historyExpanded) {
            this.historyExpanded = false;
          } else {
            this.historyTab = nextTab;
            this.historyExpanded = true;
          }
          this.renderDiceConsole();
          return;
        }
        const jumpBtn = e.target.closest('[data-jump-ev]');
        if (jumpBtn && this.timeline && this.timeline.events) {
          const idx = parseInt(jumpBtn.dataset.jumpEv, 10);
          if (!Number.isNaN(idx) && idx >= 0 && idx < this.timeline.events.length) {
            this.jumpToEvent(idx);
          }
          return;
        }
        const toggleHist = e.target.closest('[data-toggle-hist]');
        if (toggleHist) {
          const id = Number(toggleHist.dataset.toggleHist);
          if (this.expandedHistoryIds.has(id)) this.expandedHistoryIds.delete(id);
          else this.expandedHistoryIds.add(id);
          this.renderDiceConsole();
          return;
        }
        const replayBtn = e.target.closest('[data-replay-hist]');
        if (replayBtn) {
          const id = Number(replayBtn.dataset.replayHist);
          this.replayHistoryEntry(id);
          return;
        }
        const clearBtn = e.target.closest('[data-clear-hist]');
        if (clearBtn) {
          this.history = [];
          this.expandedHistoryIds.clear();
          this.renderDiceConsole();
        }
      });
    }

    jumpToEvent(idx) {
      if (!this.timeline || !this.timeline.events.length) return;
      this.stopPlayback();
      const clamped = Math.max(0, Math.min(this.timeline.events.length - 1, idx));
      this.eventIndex = clamped;
      const ev = this.timeline.events[clamped];
      this.stepIndex = ev.steps.length;
      this.finished = clamped === this.timeline.events.length - 1;
      const hadFight = this.timeline.events.slice(0, clamped + 1).some((x) => x.phase === 'fighting');
      this.engageTarget = (this.mode === 'fighting' || hadFight) ? 1 : 0;
      this.engageLerp = this.engageTarget;
      if (ev.snapshotA) this.dispA = { ...ev.snapshotA };
      if (ev.snapshotB) this.dispB = { ...ev.snapshotB };
      this.renderWoundsHUD();
      this.renderDiceConsole();
    }

    replayHistoryEntry(id) {
      const entry = this.history.find((h) => h.id === id);
      if (!entry) return;
      if (this.SFX) this.SFX.unlock();
      this.historyTab = 'battle';
      this.setMatchup({
        unitA: entry.unitA,
        unitB: entry.unitB,
        options: entry.options,
        mode: entry.mode,
        timeline: entry.timeline,
        duelSim: entry.duelSim,
        autoPlay: true,
        recordHistory: false
      });
    }

    _recordHistoryEntry() {
      if (!this.timeline || !this.timeline.events.length || !this.unitA || !this.unitB) return;
      const firstSide = this.timeline.firstSide === 'B' ? 'B' : 'A';
      const firstName = firstSide === 'B' ? this.unitB.name : this.unitA.name;
      let outcomeText = '';
      if (this.mode === 'duel' || this.mode === 'melee-duel' || this.mode === 'shoot-duel') {
        const tag = this.mode === 'melee-duel' ? 'Melee · ' : (this.mode === 'shoot-duel' ? 'Shoot · ' : '');
        if (this.timeline.winner === 'A') outcomeText = `🏆 ${tag}${this.unitA.name} Wins (R${this.timeline.rounds})`;
        else if (this.timeline.winner === 'B') outcomeText = `🏆 ${tag}${this.unitB.name} Wins (R${this.timeline.rounds})`;
        else outcomeText = `⚔️ ${tag}Draw (R${this.timeline.rounds})`;
      } else {
        const dmg = this.timeline.maxHpB - this.timeline.remHpB;
        const slain = this.timeline.startModelsB - this.timeline.remModelsB;
        outcomeText = `${dmg} DMG${this.timeline.startModelsB > 1 ? ` · ${slain}/${this.timeline.startModelsB} Slain` : ''}`;
      }
      const now = new Date();
      const ts = [now.getHours(), now.getMinutes(), now.getSeconds()].map((v) => String(v).padStart(2, '0')).join(':');
      const entry = {
        id: ++this.historySeq,
        timestamp: ts,
        unitA: JSON.parse(JSON.stringify(this.unitA)),
        unitB: JSON.parse(JSON.stringify(this.unitB)),
        options: JSON.parse(JSON.stringify(this.options || {})),
        mode: this.mode,
        firstSide,
        firstName,
        outcomeText,
        timeline: this.timeline,
        duelSim: this.duelSim
      };
      this.history.unshift(entry);
      if (this.history.length > 25) this.history.length = 25;
    }

    setMatchup({ unitA, unitB, options, mode, timeline, duelSim, autoPlay, recordHistory = true }) {
      this.stopPlayback();
      this.unitA = unitA;
      this.unitB = unitB;
      this.options = options || {};
      this.mode = mode || 'duel';
      this.timeline = timeline;
      this.duelSim = duelSim || null;

      if (recordHistory) {
        this._recordHistoryEntry();
      }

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
      this.engageTarget = (this.mode === 'fighting') ? 1 : 0;
      this.engageLerp = this.engageTarget;
      this.chargeAnim = null;
      this.meleeAnim = null;
      this.pendingMeleeStrike = null;
      this.projectiles = [];
      this.muzzleFlashes = [];
      this.slashes = [];
      this.shockwaves = [];
      this.dustClouds = [];
      this.speedLines = [];
      this.reticles = [];
      this.floatTexts = [];
      this.sparks = [];

      if (this.timeline) {
        const ldrsA = (this.unitA && Array.isArray(this.unitA.attachedLeaders) && this.unitA.attachedLeaders.length)
          ? this.unitA.attachedLeaders
          : (this.unitA && this.unitA.attachedLeader ? [this.unitA.attachedLeader] : []);
        const ldrsB = (this.unitB && Array.isArray(this.unitB.attachedLeaders) && this.unitB.attachedLeaders.length)
          ? this.unitB.attachedLeaders
          : (this.unitB && this.unitB.attachedLeader ? [this.unitB.attachedLeader] : []);
        const ldrMaxHpA = ldrsA.reduce((s, c) => s + (Number(c.models) || 1) * (Number(c.stats && c.stats.W) || 4), 0);
        const ldrMaxHpB = ldrsB.reduce((s, c) => s + (Number(c.models) || 1) * (Number(c.stats && c.stats.W) || 4), 0);
        this.dispA = {
          hp: this.timeline.maxHpA, maxHp: this.timeline.maxHpA,
          models: this.timeline.startModelsA, maxModels: this.timeline.startModelsA,
          bodyguardModels: this.timeline.startBodyA !== undefined ? this.timeline.startBodyA : this.timeline.startModelsA,
          maxBodyguardModels: this.timeline.startBodyA !== undefined ? this.timeline.startBodyA : this.timeline.startModelsA,
          leaderModels: this.timeline.startLeaderA || 0,
          maxLeaderModels: this.timeline.startLeaderA || 0,
          leaderHp: ldrMaxHpA,
          leaderMaxHp: ldrMaxHpA,
          unitW: this.timeline.unitWA
        };
        this.dispB = {
          hp: this.timeline.maxHpB, maxHp: this.timeline.maxHpB,
          models: this.timeline.startModelsB, maxModels: this.timeline.startModelsB,
          bodyguardModels: this.timeline.startBodyB !== undefined ? this.timeline.startBodyB : this.timeline.startModelsB,
          maxBodyguardModels: this.timeline.startBodyB !== undefined ? this.timeline.startBodyB : this.timeline.startModelsB,
          leaderModels: this.timeline.startLeaderB || 0,
          maxLeaderModels: this.timeline.startLeaderB || 0,
          leaderHp: ldrMaxHpB,
          leaderMaxHp: ldrMaxHpB,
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
      if (this.SFX) this.SFX.unlock();
      if (!this.timeline || !this.timeline.events.length) return;
      if (this.finished) this.resetToStart();
      this.playing = true;
      this.advanceStep();
    }

    stepOnce() {
      if (this.SFX) this.SFX.unlock();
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
      this.muzzleFlashes = [];
      this.slashes = [];
      this.shockwaves = [];
      this.chargeAnim = null;
      this.meleeAnim = null;
      this.pendingMeleeStrike = null;
      if (this.timeline.events.some((e) => e.phase === 'fighting')) {
        this.engageTarget = 1;
        this.engageLerp = 1;
      }
      const lastSnapA = lastEv && lastEv.snapshotA;
      const lastSnapB = lastEv && lastEv.snapshotB;
      this.dispA = lastSnapA ? { ...lastSnapA } : {
        hp: this.timeline.remHpA, maxHp: this.timeline.maxHpA,
        models: this.timeline.remModelsA, maxModels: this.timeline.startModelsA,
        bodyguardModels: this.timeline.remBodyA !== undefined ? this.timeline.remBodyA : this.timeline.remModelsA,
        maxBodyguardModels: this.timeline.startBodyA !== undefined ? this.timeline.startBodyA : this.timeline.startModelsA,
        leaderModels: this.timeline.remLeaderA || 0,
        maxLeaderModels: this.timeline.startLeaderA || 0,
        unitW: this.timeline.unitWA
      };
      this.dispB = lastSnapB ? { ...lastSnapB } : {
        hp: this.timeline.remHpB, maxHp: this.timeline.maxHpB,
        models: this.timeline.remModelsB, maxModels: this.timeline.startModelsB,
        bodyguardModels: this.timeline.remBodyB !== undefined ? this.timeline.remBodyB : this.timeline.remModelsB,
        maxBodyguardModels: this.timeline.startBodyB !== undefined ? this.timeline.startBodyB : this.timeline.startModelsB,
        leaderModels: this.timeline.remLeaderB || 0,
        maxLeaderModels: this.timeline.startLeaderB || 0,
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

      // Trigger Dawn of War HD-2D Weapon / Charge / Melee Animations & SFX at exact dice steps!
      if (this.stepIndex === 0) {
        this.triggerAttackVFX(ev);
      }
      if (this.stepIndex >= 0 && this.stepIndex < ev.steps.length) {
        const curStep = ev.steps[this.stepIndex];
        if (this.SFX && curStep && curStep.dice && curStep.dice.length > 0) {
          this.SFX.playDiceRoll(curStep.dice.length);
        }
      }
      // When reaching final step (damage callout / event completion), apply live wound bar update + impact burst!
      if (this.stepIndex >= ev.steps.length) {
        this.applyEventImpact(ev);
      }

      this.renderWoundsHUD();
      this.renderDiceConsole();

      if (scheduleNext && this.playing) {
        const isDamagePause = this.stepIndex >= ev.steps.length;
        const baseDelay = ev.phase === 'charge' ? 760 : (isDamagePause ? 920 : 540);
        this.stepTimer = setTimeout(() => this.advanceStep(), Math.max(120, Math.round(baseDelay / this.speed)));
      }
    }

    // ---------- LIVE MODEL POSITION HELPERS ----------
    getAliveSlots(side) {
      const arr = side === 'A' ? this.lastSlotsA : this.lastSlotsB;
      const alive = arr.filter((s) => s.alive);
      if (alive.length > 0) return alive;
      if (arr.length > 0) return arr;
      // Fallback before first frame
      return [{
        nx: side === 'A' ? 0.24 : 0.76,
        ny: 0.62,
        nGroundY: 0.86,
        nW: 0.10,
        nH: 0.36,
        alive: true
      }];
    }

    getSideCentroid(side) {
      const alive = this.getAliveSlots(side);
      let sx = 0, sy = 0, sgy = 0;
      for (const s of alive) {
        sx += s.nx;
        sy += s.ny;
        sgy += s.nGroundY;
      }
      return {
        x: sx / alive.length,
        y: sy / alive.length,
        groundY: sgy / alive.length
      };
    }

    // ---------- CHARGE RUSH CHOREOGRAPHY ----------
    triggerChargeRush(side, succeeded) {
      const fromA = side === 'A';
      if (this.SFX) this.SFX.playCharge(succeeded);
      this.chargeAnim = {
        side,
        succeeded,
        t: 0,
        duration: succeeded ? 0.52 : 0.62
      };
      if (succeeded) {
        this.engageTarget = 1;
      }

      // Kick up dust puffs behind every alive charging model's boots/treads!
      const slots = this.getAliveSlots(side);
      const dustSlots = slots.slice(0, Math.min(slots.length, 16));
      for (const sl of dustSlots) {
        for (let k = 0; k < 3; k++) {
          this.dustClouds.push({
            x: sl.nx + (fromA ? -0.015 : 0.015) + (Math.random() - 0.5) * 0.02,
            y: sl.nGroundY - 0.01 + (Math.random() - 0.5) * 0.02,
            vx: (fromA ? -0.07 : 0.07) * (0.6 + Math.random() * 0.8),
            vy: -0.03 - Math.random() * 0.04,
            r: 5 + Math.random() * 8,
            life: k * 0.06,
            maxLife: 0.55 + Math.random() * 0.22
          });
        }
      }

      // Dynamic Dawn of War horizontal speed-lines behind the charging squad
      for (let i = 0; i < 10; i++) {
        this.speedLines.push({
          x: fromA ? 0.12 + Math.random() * 0.28 : 0.60 + Math.random() * 0.28,
          y: 0.42 + Math.random() * 0.40,
          len: 0.07 + Math.random() * 0.10,
          dir: fromA ? 1 : -1,
          life: 0,
          maxLife: 0.42 + Math.random() * 0.15,
          color: succeeded ? '#fbbf24' : '#f87171'
        });
      }

      this.spawnFloatText(
        0.5,
        0.30,
        succeeded ? '⚡ CHARGE!' : '✕ CHARGE FAILED!',
        succeeded ? '#22c55e' : '#ef4444'
      );

      if (succeeded) {
        this.shakeTime = Math.max(this.shakeTime, 0.20);
        this.shakeIntensity = 6;
        this.shockwaves.push({
          x: 0.50,
          y: 0.72,
          life: 0,
          maxLife: 0.45,
          maxRx: 0.11,
          color: '#fbbf24',
          ground: true
        });
      }
    }

    // ---------- WEAPON-ACCURATE MELEE STRIKE VFX ----------
    launchMeleeStrike(ev) {
      const fromA = ev.side === 'A';
      const meleeInfo = classifyMeleeWeapon(ev.rawWeaponName, ev.devWounds > 0);
      const style = meleeInfo.style;
      if (this.SFX) this.SFX.playMelee(style, ev.weaponCount || 1);

      this.meleeAnim = {
        side: ev.side,
        style,
        t: 0,
        duration: style === 'hammer' || style === 'ram' ? 0.56 : 0.46,
        jump: style === 'hammer' || style === 'claws',
        heavy: style === 'hammer' || style === 'fist' || style === 'ram'
      };

      const targets = this.getAliveSlots(fromA ? 'B' : 'A');
      const targetCenter = this.getSideCentroid(fromA ? 'B' : 'A');
      const strikeCount = Math.min(Math.max(1, ev.weaponCount || 1), style === 'scythe' ? 2 : (style === 'claws' ? 3 : 5));

      for (let i = 0; i < strikeCount; i++) {
        const tgt = targets[i % targets.length];
        const tx = tgt.nx + (Math.random() - 0.5) * 0.04;
        const ty = tgt.ny + (Math.random() - 0.5) * 0.08;
        this.slashes.push({
          style,
          fromA,
          x: tx,
          y: ty,
          groundY: tgt.nGroundY,
          angle: (fromA ? -0.55 : 0.55) + (Math.random() - 0.5) * 0.55,
          delay: i * 0.055,
          life: 0,
          maxLife: style === 'hammer' || style === 'scythe' ? 0.52 : 0.42,
          color: meleeInfo.color,
          core: meleeInfo.core,
          scale: Math.max(0.85, Math.min(1.55, tgt.nH * 2.6))
        });
      }

      // Weapon-specific secondary impact choreography (hammer crater, fist shockwave, chainsaw sparks, ram dust)
      if (style === 'hammer' || style === 'fist' || style === 'ram') {
        this.shockwaves.push({
          x: targetCenter.x,
          y: style === 'fist' ? targetCenter.y : targetCenter.groundY,
          life: 0,
          maxLife: 0.50,
          maxRx: style === 'hammer' || style === 'ram' ? 0.13 : 0.09,
          color: meleeInfo.color,
          ground: style !== 'fist'
        });
        this.shakeTime = Math.max(this.shakeTime, 0.24);
        this.shakeIntensity = style === 'hammer' || style === 'ram' ? 9 : 7;
      }

      if (style === 'chainsaw' || style === 'ram') {
        for (let i = 0; i < 14; i++) {
          const ang = (fromA ? -0.8 : Math.PI + 0.8) + (Math.random() - 0.5) * 1.4;
          const spd = 0.10 + Math.random() * 0.22;
          this.sparks.push({
            x: targetCenter.x,
            y: targetCenter.y,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd - 0.08,
            life: 0,
            maxLife: 0.38 + Math.random() * 0.20,
            color: i % 2 === 0 ? '#fef08a' : '#f97316'
          });
        }
      }

      // Target flinches back on clash
      if (fromA) this.knockbackB = Math.max(this.knockbackB, 0.75);
      else this.knockbackA = Math.max(this.knockbackA, 0.75);
    }

    // ---------- DAWN OF WAR HD-2D COMBAT VFX TRIGGERS ----------
    triggerAttackVFX(ev) {
      const fromA = ev.side === 'A';
      if (ev.phase === 'charge') {
        this.triggerChargeRush(ev.side, ev.chargeSucceeded);
        return;
      }

      if (ev.phase === 'fighting') {
        // If units are still at ranged distance, execute a real Charge Rush into melee first!
        if (this.engageTarget < 1) {
          this.triggerChargeRush(ev.side, true);
          this.pendingMeleeStrike = { ev, delay: 0.28 };
        } else {
          this.launchMeleeStrike(ev);
        }
        return;
      }

      // RANGED SHOOTING — Weapon-accurate projectiles fired from LIVE attacking models!
      if (fromA) this.recoilA = 1.0; else this.recoilB = 1.0;
      const modelMeta = this.MODELS.MODEL_CATALOG[fromA ? this.unitA.modelKey : this.unitB.modelKey] || {};
      const style = classifyRangedWeapon(ev.rawWeaponName, ev.isTorrent, modelMeta.proj, ev.abilities);
      const colors = PROJ_COLORS[style] || PROJ_COLORS.bolter;

      const shooters = this.getAliveSlots(ev.side);
      const targets = this.getAliveSlots(fromA ? 'B' : 'A');
      const activeGuns = Math.max(1, Math.min(shooters.length, ev.weaponCount || 1));
      if (this.SFX) this.SFX.playRanged(style, activeGuns);

      const isCone = style === 'flamer' || style === 'warpflamer' || style === 'acidflamer';
      const isBeam = style === 'lascannon' || style === 'railgun' || style === 'brightlance' || style === 'melta' || style === 'gauss' || style === 'arc';
      const shotCount = isCone
        ? Math.min(3, activeGuns)
        : isBeam
          ? Math.min(6, Math.max(1, Math.min(ev.attacks || 1, activeGuns * 2)))
          : style === 'gatling'
            ? Math.min(18, Math.max(5, ev.attacks || 6))
            : style === 'missile'
              ? Math.min(6, Math.max(1, ev.weaponCount || 1))
              : Math.min(14, Math.max(activeGuns, Math.min(12, ev.attacks || 2)));

      for (let i = 0; i < shotCount; i++) {
        const sh = shooters[i % activeGuns];
        const tg = targets[i % targets.length];
        const muzzleX = sh.nx + (fromA ? sh.nW * 0.34 : -sh.nW * 0.34);
        const muzzleY = sh.ny - sh.nH * 0.06 + (Math.random() - 0.5) * 0.03;
        const aimX = tg.nx + (Math.random() - 0.5) * Math.max(0.03, tg.nW * 0.5);
        const aimY = tg.ny + (Math.random() - 0.5) * Math.max(0.04, tg.nH * 0.4);
        const delay = i * (style === 'gatling' ? 0.028 : (isBeam ? 0.06 : 0.042));

        // Muzzle flash directly on the firing model!
        if (i < Math.max(activeGuns, 6)) {
          this.muzzleFlashes.push({
            x: muzzleX,
            y: muzzleY,
            fromA,
            delay,
            life: 0,
            maxLife: isBeam ? 0.24 : 0.16,
            r: isBeam || style === 'missile' ? 14 : (style === 'gatling' ? 10 : 8),
            core: colors.core,
            glow: colors.glow
          });
        }

        // Pre-generate jagged lightning segments for Arc / Gauss / Psychic weapons
        const jitterSeed = Math.random() * 100;
        this.projectiles.push({
          style,
          fromA,
          startX: muzzleX,
          startY: muzzleY,
          endX: aimX,
          endY: aimY,
          arcHeight: style === 'missile' ? (0.14 + Math.random() * 0.09) : 0,
          delay,
          t: 0,
          duration: isCone ? 0.55 : (isBeam ? 0.36 : (style === 'missile' ? 0.48 : (style === 'gatling' ? 0.28 : 0.38))),
          core: colors.core,
          glow: colors.glow,
          seed: jitterSeed,
          exploded: false
        });
      }
    }

    applyEventImpact(ev) {
      const prevHpTarget = ev.side === 'A' ? this.dispB.hp : this.dispA.hp;
      this.dispA = { ...ev.snapshotA };
      this.dispB = { ...ev.snapshotB };
      const newHpTarget = ev.side === 'A' ? this.dispB.hp : this.dispA.hp;
      const targetUnit = ev.side === 'A' ? this.unitB : this.unitA;

      const targetSide = ev.side === 'A' ? 'B' : 'A';
      const tc = this.getSideCentroid(targetSide);
      const targetX = tc.x;
      const targetY = tc.y;

      if (ev.damageDealt > 0) {
        if (this.SFX) {
          this.SFX.playDamageHit(ev.damageDealt, ev.devWounds > 0);
          if (ev.modelsSlain > 0) {
            this.SFX.playModelDeath(targetUnit, ev.modelsSlain);
          }
          if (prevHpTarget > 0 && newHpTarget <= 0) {
            this.SFX.playEliminated();
          }
        }
        if (ev.side === 'A') {
          this.hitFlashB = 1.0;
          this.knockbackB = Math.max(this.knockbackB, 1.0);
        } else {
          this.hitFlashA = 1.0;
          this.knockbackA = Math.max(this.knockbackA, 1.0);
        }
        if (ev.damageDealt >= 3 || ev.modelsSlain >= 2) {
          this.shakeTime = Math.max(this.shakeTime, 0.28);
          this.shakeIntensity = Math.min(11, 6 + ev.damageDealt * 0.4);
        }

        // Hivemind-style targeting reticle + shockwave ring!
        this.reticles.push({ x: targetX, y: targetY, life: 0, maxLife: 0.65, color: ev.devWounds > 0 ? '#c084fc' : '#ef4444' });

        // Floating damage popup
        const txt = ev.modelsSlain > 0 && (ev.side === 'A' ? this.dispB.maxModels > 1 : this.dispA.maxModels > 1)
          ? `-${ev.damageDealt}W (${ev.modelsSlain} SLAIN!)`
          : `-${ev.damageDealt} DAMAGE`;
        this.spawnFloatText(targetX, Math.max(0.20, targetY - 0.16), txt, ev.devWounds > 0 ? '#e879f9' : '#f87171');

        // Burst hit sparks
        const sparkCount = Math.min(28, 14 + ev.damageDealt * 2);
        for (let i = 0; i < sparkCount; i++) {
          const ang = Math.random() * Math.PI * 2;
          const spd = 0.08 + Math.random() * 0.24;
          this.sparks.push({
            x: targetX + (Math.random() - 0.5) * 0.05,
            y: targetY + (Math.random() - 0.5) * 0.05,
            vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 0.09,
            life: 0, maxLife: 0.45 + Math.random() * 0.25,
            color: ev.devWounds > 0 ? '#c084fc' : (i % 2 === 0 ? '#fbbf24' : '#ef4444')
          });
        }
      } else if (ev.totalHits > 0) {
        if (this.SFX) this.SFX.playDeflect();
        // Saved / deflected shield flash!
        this.reticles.push({ x: targetX, y: targetY, life: 0, maxLife: 0.45, color: '#38bdf8' });
        this.spawnFloatText(targetX, Math.max(0.20, targetY - 0.14), 'DEFLECTED!', '#38bdf8');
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
      this.knockbackA = Math.max(0, this.knockbackA - dt * 3.8);
      this.knockbackB = Math.max(0, this.knockbackB - dt * 3.8);
      this.hitFlashA = Math.max(0, this.hitFlashA - dt * 2.8);
      this.hitFlashB = Math.max(0, this.hitFlashB - dt * 2.8);
      this.shakeTime = Math.max(0, this.shakeTime - dt);

      // Smooth melee engagement sprint interpolation
      const lerpSpeed = 3.6;
      if (this.engageLerp < this.engageTarget) {
        this.engageLerp = Math.min(this.engageTarget, this.engageLerp + dt * lerpSpeed);
      } else if (this.engageLerp > this.engageTarget) {
        this.engageLerp = Math.max(this.engageTarget, this.engageLerp - dt * lerpSpeed);
      }

      if (this.chargeAnim) {
        this.chargeAnim.t += dt / this.chargeAnim.duration;
        if (this.chargeAnim.t >= 1) this.chargeAnim = null;
      }

      if (this.pendingMeleeStrike) {
        this.pendingMeleeStrike.delay -= dt;
        if (this.pendingMeleeStrike.delay <= 0) {
          const ev = this.pendingMeleeStrike.ev;
          this.pendingMeleeStrike = null;
          this.launchMeleeStrike(ev);
        }
      }

      if (this.meleeAnim) {
        this.meleeAnim.t += dt / this.meleeAnim.duration;
        if (this.meleeAnim.t >= 1) this.meleeAnim = null;
      }

      for (const e of this.embers) {
        e.x += e.vx; e.y += e.vy;
        if (e.y < -0.05) { e.y = 1.05; e.x = Math.random(); }
        if (e.x < -0.05) e.x = 1.05;
        if (e.x > 1.05) e.x = -0.05;
      }

      this.muzzleFlashes = this.muzzleFlashes.filter((m) => {
        if (m.delay > 0) { m.delay -= dt; return true; }
        m.life += dt;
        return m.life < m.maxLife;
      });

      this.projectiles = this.projectiles.filter((p) => {
        if (p.delay > 0) { p.delay -= dt; return true; }
        p.t += dt / p.duration;
        // Trigger blast shockwave + fiery sparks when parabolic missiles/artillery land!
        if (p.t >= 1 && p.style === 'missile' && !p.exploded) {
          p.exploded = true;
          this.shockwaves.push({ x: p.endX, y: p.endY, life: 0, maxLife: 0.42, maxRx: 0.085, color: '#f97316', ground: false });
          for (let k = 0; k < 10; k++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 0.06 + Math.random() * 0.16;
            this.sparks.push({
              x: p.endX, y: p.endY,
              vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 0.06,
              life: 0, maxLife: 0.36 + Math.random() * 0.18,
              color: k % 2 === 0 ? '#fef08a' : '#ef4444'
            });
          }
        }
        return p.t < 1;
      });

      this.slashes = this.slashes.filter((s) => {
        if (s.delay > 0) { s.delay -= dt; return true; }
        s.life += dt;
        return s.life < s.maxLife;
      });

      this.shockwaves = this.shockwaves.filter((sw) => { sw.life += dt; return sw.life < sw.maxLife; });
      this.dustClouds = this.dustClouds.filter((d) => {
        d.life += dt; d.x += d.vx * dt; d.y += d.vy * dt; d.r += dt * 14;
        return d.life < d.maxLife;
      });
      this.speedLines = this.speedLines.filter((sl) => {
        sl.life += dt; sl.x += sl.dir * dt * 0.45;
        return sl.life < sl.maxLife;
      });
      this.reticles = this.reticles.filter((r) => { r.life += dt; return r.life < r.maxLife; });
      this.floatTexts = this.floatTexts.filter((f) => { f.life += dt; f.y -= dt * 0.075; return f.life < f.maxLife; });
      this.sparks = this.sparks.filter((s) => {
        s.life += dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += 0.45 * dt;
        return s.life < s.maxLife;
      });
    }

    drawArena(time) {
      if (!this.canvas || !this.unitA || !this.unitB) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
      const rect = this.canvas.parentElement.getBoundingClientRect();
      // Skip invisible offscreen frames (e.g. while Battle Forge tab is open) to save mobile battery & GPU
      if (rect.width < 20 || rect.height < 20) return;
      const W = Math.max(280, Math.floor(rect.width));
      const H = Math.max(200, Math.floor(rect.height));
      this.lastCanvasW = W;
      this.lastCanvasH = H;
      if (this.canvas.width !== W * dpr || this.canvas.height !== H * dpr) {
        this.canvas.width = W * dpr;
        this.canvas.height = H * dpr;
      }

      const ctx = this.ctx;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);

      const shakeX = this.shakeTime > 0 ? (Math.random() - 0.5) * this.shakeIntensity : 0;
      const shakeY = this.shakeTime > 0 ? (Math.random() - 0.5) * (this.shakeIntensity * 0.7) : 0;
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

      // Sweeping Grimdark Imperial Bastion Searchlight Beams across the night sky
      ctx.save();
      const beam1Angle = -0.35 + Math.sin(time * 0.42) * 0.24;
      const beam2Angle = 0.32 + Math.cos(time * 0.35 + 1.1) * 0.22;
      const drawSearchlight = (ox, ang) => {
        ctx.save();
        ctx.translate(ox, H * 0.54);
        ctx.rotate(ang);
        const bg = ctx.createLinearGradient(0, 0, 0, -H * 0.68);
        bg.addColorStop(0, 'rgba(251, 191, 36, 0.10)');
        bg.addColorStop(1, 'rgba(251, 191, 36, 0)');
        ctx.fillStyle = bg;
        ctx.beginPath();
        ctx.moveTo(-4, 0);
        ctx.lineTo(-42, -H * 0.68);
        ctx.lineTo(42, -H * 0.68);
        ctx.lineTo(4, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };
      drawSearchlight(W * 0.19, beam1Angle);
      drawSearchlight(W * 0.81, beam2Angle);
      ctx.restore();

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

      // Ruined Gothic Cover Walls on EITHER or BOTH sides if Unit A / Unit B has Benefit of Cover or Stealth!
      const drawCoverWall = (isLeft, isStealth) => {
        ctx.save();
        // Full clarity during ranged firefights; subtly recedes once squads lock into melee
        ctx.globalAlpha = 1 - this.engageLerp * 0.55;
        ctx.fillStyle = 'rgba(30, 41, 59, 0.88)';
        ctx.strokeStyle = isStealth ? '#a78bfa' : '#38bdf8';
        ctx.lineWidth = 1.6;
        const xBase = isLeft ? W * 0.33 : W * 0.604;
        ctx.beginPath();
        ctx.moveTo(xBase, H * 0.78);
        ctx.lineTo(xBase + W * 0.014, H * 0.61);
        ctx.lineTo(xBase + W * 0.036, H * 0.65);
        ctx.lineTo(xBase + W * 0.052, H * 0.59);
        ctx.lineTo(xBase + W * 0.066, H * 0.78);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      };
      const atkHasCover = this.options && this.options.attacker && (this.options.attacker.inCover || this.options.attacker.stealth);
      const defHasCover = this.options && this.options.defender && (this.options.defender.inCover || this.options.defender.stealth);
      if (atkHasCover) drawCoverWall(true, Boolean(this.options.attacker.stealth));
      if (defHasCover) drawCoverWall(false, Boolean(this.options.defender.stealth));

      // 3b. Ground Shockwaves & Charge Dust Clouds behind/beneath squads
      this.drawShockwaves(ctx, W, H, true);
      this.drawDustAndSpeedLines(ctx, W, H);

      // 4. Draw Squad Formations (EXACT 1-to-1 Model Counts + Charge/Melee Body Motion!)
      this.drawSquadSide(ctx, W, H, time, 'A', this.unitA, this.dispA, fColA);
      this.drawSquadSide(ctx, W, H, time, 'B', this.unitB, this.dispB, fColB);

      // 5. Draw Muzzle Flashes & Weapon-Accurate Projectiles
      this.drawMuzzleFlashes(ctx, W, H);
      this.drawProjectiles(ctx, W, H, time);

      // 6. Draw Weapon-Accurate Dawn of War Melee Slashes & Aerial Shockwaves
      this.drawMeleeSlashes(ctx, W, H);
      this.drawShockwaves(ctx, W, H, false);

      // 7. Draw Hivemind Targeting Reticles & Impact Rings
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

      // 9. Floating Combat Damage & Charge Popups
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

      // 10. Top-Center Phase / Weapon Banner + Bottom Corner Exact Model-Count Badges
      const curEv = this.eventIndex >= 0 && this.timeline && this.timeline.events[this.eventIndex];
      const bannerTxt = this.finished
        ? ((this.mode === 'duel' || this.mode === 'melee-duel' || this.mode === 'shoot-duel')
          ? (this.timeline.winner === 'A' ? `🏆 ${this.unitA.name.toUpperCase()} WINS!`
            : this.timeline.winner === 'B' ? `🏆 ${this.unitB.name.toUpperCase()} WINS!`
              : '⚔️ DOUBLE KILL / DRAW!')
          : `VOLLEY COMPLETE · ${this.dispB.maxHp - this.dispB.hp} DAMAGE DEALT`)
        : curEv
          ? `ROUND 0${curEv.round} · ${curEv.phase.toUpperCase()} — ${curEv.attackerName.toUpperCase()}`
          : `${this.unitA.name.toUpperCase()}  vs  ${this.unitB.name.toUpperCase()}`;

      ctx.save();
      ctx.font = W < 460 ? '800 10.5px ui-monospace, SFMono-Regular, monospace' : '800 12px ui-monospace, SFMono-Regular, monospace';
      const maxBannerW = Math.max(180, W - 16);
      const tw = Math.min(maxBannerW, ctx.measureText(bannerTxt).width + 24);
      ctx.fillStyle = 'rgba(11, 15, 23, 0.84)';
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.5)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(W / 2 - tw / 2, 10, tw, 24, 999) : ctx.rect(W / 2 - tw / 2, 10, tw, 24);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.fillText(bannerTxt, W / 2, 26, tw - 16);

      // Corner Exact Model-Count Pills (instant confirmation of unit size!)
      const drawCountPill = (xLeft, alignRight, disp, col) => {
        const lbl = disp.maxModels === 1
          ? (disp.models > 0 ? '1 MODEL' : '0 / 1 MODEL')
          : `${disp.models} / ${disp.maxModels} MODELS`;
        ctx.font = '800 10.5px ui-monospace, SFMono-Regular, monospace';
        const pw = ctx.measureText(lbl).width + 16;
        const px = alignRight ? (xLeft - pw) : xLeft;
        const py = H - 24;
        ctx.fillStyle = 'rgba(7, 11, 20, 0.80)';
        ctx.strokeStyle = disp.models > 0 ? col + '99' : 'rgba(239, 68, 68, 0.7)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(px, py, pw, 18, 999) : ctx.rect(px, py, pw, 18);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = disp.models > 0 ? '#e2e8f0' : '#fca5a5';
        ctx.textAlign = 'center';
        ctx.fillText(lbl, px + pw / 2, py + 12.5);
      };
      drawCountPill(10, false, this.dispA, fColA);
      drawCountPill(W - 10, true, this.dispB, fColB);

      // Foreground Cover / Stealth HUD Badges (drawn ABOVE squads in upper corners so never obscured by sprites on mobile or desktop!)
      const drawCoverBadge = (isLeft, isStealth) => {
        const lbl = isStealth ? 'STEALTH COVER' : 'COVER (BS -1)';
        ctx.save();
        ctx.globalAlpha = 1 - this.engageLerp * 0.40;
        ctx.font = W < 460 ? '800 9px ui-monospace, SFMono-Regular, monospace' : '800 10px ui-monospace, SFMono-Regular, monospace';
        const bw = ctx.measureText(lbl).width + 14;
        const bx = isLeft ? 10 : (W - 10 - bw);
        const by = 40;
        ctx.fillStyle = 'rgba(7, 11, 20, 0.84)';
        ctx.strokeStyle = isStealth ? 'rgba(167, 139, 250, 0.75)' : 'rgba(56, 189, 248, 0.75)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(bx, by, bw, 17, 999) : ctx.rect(bx, by, bw, 17);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = isStealth ? '#c4b5fd' : '#38bdf8';
        ctx.textAlign = 'center';
        ctx.fillText(lbl, bx + bw / 2, by + 11.5);
        ctx.restore();
      };
      if (atkHasCover) drawCoverBadge(true, Boolean(this.options.attacker.stealth));
      if (defHasCover) drawCoverBadge(false, Boolean(this.options.defender.stealth));
      ctx.restore();

      ctx.restore();
    }

    drawDustAndSpeedLines(ctx, W, H) {
      for (const d of this.dustClouds) {
        if (d.life < 0) continue;
        const prog = d.life / d.maxLife;
        ctx.save();
        ctx.globalAlpha = (1 - prog) * 0.45;
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.arc(d.x * W, d.y * H, d.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      for (const sl of this.speedLines) {
        const prog = sl.life / sl.maxLife;
        ctx.save();
        ctx.globalAlpha = (1 - prog) * 0.65;
        ctx.strokeStyle = sl.color;
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sl.x * W, sl.y * H);
        ctx.lineTo((sl.x - sl.dir * sl.len) * W, sl.y * H);
        ctx.stroke();
        ctx.restore();
      }
    }

    drawMuzzleFlashes(ctx, W, H) {
      for (const m of this.muzzleFlashes) {
        if (m.delay > 0) continue;
        const prog = m.life / m.maxLife;
        const alpha = 1 - prog;
        const mx = m.x * W, my = m.y * H;
        const rad = m.r * (0.7 + (1 - prog) * 0.6);
        ctx.save();
        ctx.globalAlpha = alpha;
        const g = ctx.createRadialGradient(mx, my, 1, mx, my, rad * 1.6);
        g.addColorStop(0, m.core);
        g.addColorStop(0.45, m.glow);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(mx, my, rad * 1.6, 0, Math.PI * 2);
        ctx.fill();

        // Crisp 4-point starburst flash
        ctx.strokeStyle = m.core;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(mx - rad, my); ctx.lineTo(mx + rad, my);
        ctx.moveTo(mx, my - rad * 0.75); ctx.lineTo(mx, my + rad * 0.75);
        ctx.stroke();
        ctx.restore();
      }
    }

    drawProjectiles(ctx, W, H, time) {
      for (const p of this.projectiles) {
        if (p.delay > 0) continue;
        const sx = p.startX * W, sy = p.startY * H;
        const ex = p.endX * W, ey = p.endY * H;
        const cx = sx + (ex - sx) * p.t;
        const cy = sy + (ey - sy) * p.t;

        ctx.save();
        if (p.style === 'flamer' || p.style === 'warpflamer' || p.style === 'acidflamer') {
          // Billowing weapon-colored flame/warp/acid cone + rolling puffs
          const grad = ctx.createLinearGradient(sx, sy, cx, cy);
          if (p.style === 'warpflamer') {
            grad.addColorStop(0, 'rgba(224, 242, 254, 0.94)');
            grad.addColorStop(0.45, 'rgba(56, 189, 248, 0.78)');
            grad.addColorStop(0.8, 'rgba(168, 85, 247, 0.55)');
            grad.addColorStop(1, 'rgba(168, 85, 247, 0.05)');
          } else if (p.style === 'acidflamer') {
            grad.addColorStop(0, 'rgba(236, 252, 203, 0.94)');
            grad.addColorStop(0.5, 'rgba(132, 204, 22, 0.78)');
            grad.addColorStop(1, 'rgba(22, 163, 74, 0.06)');
          } else {
            grad.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
            grad.addColorStop(0.5, 'rgba(249, 115, 22, 0.78)');
            grad.addColorStop(1, 'rgba(220, 38, 38, 0.06)');
          }
          const spread = 28 * Math.min(1, p.t * 1.35);
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(cx, cy - spread);
          ctx.lineTo(cx, cy + spread);
          ctx.closePath();
          ctx.fill();

          // Billowing flame puffs along stream
          for (let k = 1; k <= 4; k++) {
            const ft = (k / 4) * p.t;
            const px = sx + (ex - sx) * ft;
            const py = sy + (ey - sy) * ft + Math.sin(time * 24 + k + p.seed) * 6;
            ctx.globalAlpha = (1 - p.t) * 0.65;
            ctx.fillStyle = k % 2 === 0 ? p.core : p.glow;
            ctx.beginPath();
            ctx.arc(px, py, 6 + ft * 12, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (p.style === 'arc' || p.style === 'gauss' || p.style === 'psychic' || p.style === 'acidpsychic') {
          // Jagged crackling lightning / Necron gauss flayer / warp energy arcs!
          const alpha = 1 - p.t * 0.85;
          const segs = 8;
          const jitter = p.style === 'arc' ? 14 : (p.style === 'gauss' ? 7 : 11);
          const drawBolt = (width, color, op, phaseShift) => {
            ctx.strokeStyle = color;
            ctx.globalAlpha = alpha * op;
            ctx.lineWidth = width;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            for (let s = 1; s < segs; s++) {
              const f = s / segs;
              const bx = sx + (ex - sx) * f;
              const by = sy + (ey - sy) * f + Math.sin(f * 18 + time * 40 + p.seed + phaseShift) * jitter;
              ctx.lineTo(bx, by);
            }
            ctx.lineTo(ex, ey);
            ctx.stroke();
          };
          drawBolt(p.style === 'gauss' ? 8 : 7, p.glow, 0.58, 0);
          drawBolt(2.6, p.core, 1.0, 0.3);
          if (p.style === 'gauss' || p.style === 'psychic') {
            drawBolt(1.8, p.glow, 0.7, 2.2);
          }
        } else if (p.style === 'lascannon' || p.style === 'railgun' || p.style === 'brightlance' || p.style === 'melta') {
          // High-energy beam weapons (Lascannon, Hypersonic Railgun, Bright Lance, Superheated Melta)
          const alpha = 1 - p.t;
          ctx.lineCap = 'round';
          // Outer thermal/energy bloom
          ctx.strokeStyle = p.glow;
          ctx.globalAlpha = alpha * 0.65;
          ctx.lineWidth = p.style === 'melta' ? 14 : (p.style === 'railgun' ? 12 : 9);
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();

          // White-hot core beam
          ctx.strokeStyle = p.core;
          ctx.globalAlpha = alpha;
          ctx.lineWidth = p.style === 'melta' ? 4.5 : 3.2;
          ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.stroke();

          // Hypersonic shock-cones along Railgun beam / rippling heat rings on Melta!
          if (p.style === 'railgun' || p.style === 'melta') {
            ctx.strokeStyle = p.style === 'railgun' ? '#e0f2fe' : '#fed7aa';
            ctx.lineWidth = 1.6;
            ctx.globalAlpha = alpha * 0.85;
            for (let k = 1; k <= 3; k++) {
              const f = k * 0.25;
              const rx = sx + (ex - sx) * f;
              const ry = sy + (ey - sy) * f;
              ctx.beginPath();
              ctx.ellipse(rx, ry, 4, 11 + p.t * 6, 0, 0, Math.PI * 2);
              ctx.stroke();
            }
          }
        } else if (p.style === 'missile') {
          // Parabolic arcing shell / rocket with billowing smoke trail!
          const arcY = (t) => (sy + (ey - sy) * t) - Math.sin(t * Math.PI) * (p.arcHeight * H);
          const curY = arcY(p.t);
          // Smoke trail
          ctx.strokeStyle = 'rgba(203, 213, 225, 0.55)';
          ctx.lineWidth = 3.5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          const trailStart = Math.max(0, p.t - 0.32);
          for (let s = 0; s <= 6; s++) {
            const ft = trailStart + (p.t - trailStart) * (s / 6);
            const fx = sx + (ex - sx) * ft;
            const fy = arcY(ft);
            if (s === 0) ctx.moveTo(fx, fy); else ctx.lineTo(fx, fy);
          }
          ctx.stroke();
          // Glowing rocket warhead
          ctx.fillStyle = p.glow;
          ctx.beginPath(); ctx.arc(cx, curY, 6, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = p.core;
          ctx.beginPath(); ctx.arc(cx, curY, 3, 0, Math.PI * 2); ctx.fill();
        } else if (p.style === 'plasma' || p.style === 'violetplasma' || p.style === 'acidplasma') {
          // Pulsing ionized plasma orb + energy wake
          const tailT = Math.max(0, p.t - 0.20);
          const tx = sx + (ex - sx) * tailT;
          const ty = sy + (ey - sy) * tailT;
          ctx.strokeStyle = p.glow;
          ctx.globalAlpha = 0.72;
          ctx.lineWidth = 7.5;
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(cx, cy); ctx.stroke();
          ctx.globalAlpha = 1;
          ctx.fillStyle = p.glow;
          ctx.beginPath(); ctx.arc(cx, cy, 7.5, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = p.core;
          ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
        } else if (p.style === 'shuriken') {
          // Spinning razor-sharp Aeldari shuriken star discs!
          ctx.translate(cx, cy);
          ctx.rotate(time * 28 + p.seed);
          ctx.fillStyle = p.core;
          ctx.strokeStyle = p.glow;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          for (let k = 0; k < 8; k++) {
            const r = k % 2 === 0 ? 6.5 : 2.2;
            const a = (k * Math.PI) / 4;
            if (k === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
            else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
          }
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        } else if (p.style === 'bio') {
          // Swarming Tyranid bio-barbs / fleshborer beetles
          const tailT = Math.max(0, p.t - 0.14);
          const tx = sx + (ex - sx) * tailT;
          const ty = sy + (ey - sy) * tailT;
          ctx.strokeStyle = p.glow;
          ctx.lineWidth = 4;
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(cx, cy); ctx.stroke();
          ctx.fillStyle = p.core;
          ctx.beginPath(); ctx.ellipse(cx, cy, 5, 2.5, 0, 0, Math.PI * 2); ctx.fill();
        } else {
          // Bolter / Gatling / Dakka / Lasgun streaks
          const isThin = p.style === 'lasgun' || p.style === 'gatling';
          const tailT = Math.max(0, p.t - (p.style === 'lasgun' ? 0.24 : 0.16));
          const tx = sx + (ex - sx) * tailT;
          const ty = sy + (ey - sy) * tailT;
          ctx.strokeStyle = p.glow;
          ctx.lineWidth = isThin ? 3.2 : 5;
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(cx, cy); ctx.stroke();
          ctx.fillStyle = p.core;
          ctx.beginPath(); ctx.arc(cx, cy, isThin ? 2.2 : 3.1, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }
    }

    drawMeleeSlashes(ctx, W, H) {
      for (const s of this.slashes) {
        if (s.delay > 0) continue;
        const prog = s.life / s.maxLife;
        const sx = s.x * W, sy = s.y * H;
        const sc = s.scale || 1;
        ctx.save();
        ctx.globalAlpha = 1 - prog;

        if (s.style === 'chainsaw') {
          // Jagged roaring saw-tooth chain-tear arc!
          ctx.translate(sx, sy);
          ctx.rotate(s.angle);
          const rad = (28 + prog * 18) * sc;
          ctx.strokeStyle = s.color;
          ctx.lineWidth = 6 * (1 - prog * 0.4);
          ctx.beginPath();
          for (let i = 0; i <= 10; i++) {
            const a = -1.1 + (2.2 * i) / 10;
            const r = rad + (i % 2 === 0 ? 5 : -4);
            const px = Math.cos(a) * r, py = Math.sin(a) * r;
            if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.strokeStyle = s.core;
          ctx.lineWidth = 2;
          ctx.stroke();
        } else if (s.style === 'hammer') {
          // Heavy vertical overhead cleave flash down to ground + crater crack burst
          const topY = sy - 58 * sc;
          const botY = s.groundY * H;
          ctx.strokeStyle = s.color;
          ctx.lineWidth = 10 * (1 - prog * 0.5);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(sx + (s.fromA ? -22 : 22), topY);
          ctx.quadraticCurveTo(sx + (s.fromA ? 26 : -26), sy - 10, sx, botY);
          ctx.stroke();
          ctx.strokeStyle = s.core;
          ctx.lineWidth = 3.5;
          ctx.stroke();
        } else if (s.style === 'fist' || s.style === 'ram') {
          // Blistering blunt impact star burst + shock rings!
          const rad = (14 + prog * 36) * sc;
          ctx.strokeStyle = s.color;
          ctx.lineWidth = 4 * (1 - prog * 0.5);
          ctx.beginPath(); ctx.arc(sx, sy, rad, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = s.core;
          ctx.lineWidth = 2.5;
          for (let k = 0; k < 6; k++) {
            const a = (k * Math.PI) / 3 + prog * 0.4;
            ctx.beginPath();
            ctx.moveTo(sx + Math.cos(a) * rad * 0.35, sy + Math.sin(a) * rad * 0.35);
            ctx.lineTo(sx + Math.cos(a) * rad * 1.25, sy + Math.sin(a) * rad * 1.25);
            ctx.stroke();
          }
        } else if (s.style === 'scythe') {
          // Huge wide twin-arc sweeping reaper crescent!
          ctx.translate(sx, sy);
          ctx.rotate(s.angle * 0.5);
          const rad = (44 + prog * 28) * sc;
          ctx.strokeStyle = s.color;
          ctx.lineWidth = 9 * (1 - prog * 0.45);
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.arc(0, 0, rad, -1.35, 1.35); ctx.stroke();
          ctx.strokeStyle = s.core;
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(0, 0, rad * 0.86, -1.15, 1.15); ctx.stroke();
        } else if (s.style === 'claws') {
          // Three parallel feral claw rake marks!
          ctx.translate(sx, sy);
          ctx.rotate(s.fromA ? -0.65 : 0.65);
          const len = (30 + prog * 22) * sc;
          for (let c = -1; c <= 1; c++) {
            ctx.strokeStyle = s.color;
            ctx.lineWidth = 4.2 * (1 - prog * 0.4);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(-len * 0.5, c * 10);
            ctx.lineTo(len * 0.5, c * 10);
            ctx.stroke();
            ctx.strokeStyle = s.core;
            ctx.lineWidth = 1.5;
            ctx.stroke();
          }
        } else if (s.style === 'whip') {
          // Coiling glowing lash-whip S-curve snap!
          ctx.translate(sx, sy);
          const span = (40 + prog * 20) * sc;
          ctx.strokeStyle = s.color;
          ctx.lineWidth = 5 * (1 - prog * 0.4);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(s.fromA ? -span : span, 14);
          ctx.bezierCurveTo(s.fromA ? -span * 0.3 : span * 0.3, -28, s.fromA ? span * 0.2 : -span * 0.2, 26, s.fromA ? span * 0.5 : -span * 0.5, -10);
          ctx.stroke();
          ctx.strokeStyle = s.core;
          ctx.lineWidth = 2;
          ctx.stroke();
        } else {
          // Luminous energy power-blade crescent arc!
          ctx.translate(sx, sy);
          ctx.rotate(s.angle);
          const rad = (32 + prog * 18) * sc;
          ctx.strokeStyle = s.color;
          ctx.lineWidth = 7 * (1 - prog * 0.45);
          ctx.lineCap = 'round';
          ctx.beginPath(); ctx.arc(0, 0, rad, -1.15, 1.15); ctx.stroke();
          ctx.strokeStyle = s.core;
          ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.arc(0, 0, rad, -0.95, 0.95); ctx.stroke();
        }
        ctx.restore();
      }
    }

    drawShockwaves(ctx, W, H, groundOnly) {
      for (const sw of this.shockwaves) {
        if (Boolean(sw.ground) !== groundOnly) continue;
        const prog = sw.life / sw.maxLife;
        const rx = (0.015 + prog * sw.maxRx) * W;
        const ry = sw.ground ? rx * 0.28 : rx;
        ctx.save();
        ctx.globalAlpha = (1 - prog) * 0.85;
        ctx.strokeStyle = sw.color;
        ctx.lineWidth = 3.5 * (1 - prog * 0.5);
        ctx.beginPath();
        ctx.ellipse(sw.x * W, sw.y * H, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    drawSquadSide(ctx, W, H, time, side, unit, disp, factionColor) {
      const isA = side === 'A';
      const sprite = this.MODELS.getModelSprite(unit.modelKey, unit.customPhotoUrl);
      const meta = this.MODELS.MODEL_CATALOG[unit.modelKey] || { heightMm: 39 };
      const otherUnit = isA ? this.unitB : this.unitA;
      const otherMeta = this.MODELS.MODEL_CATALOG[otherUnit.modelKey] || { heightMm: 39 };

      // EXACT 1-to-1 MODEL COUNT (Bodyguard models + optional 11th Ed Attached Leader & Support Characters!)
      const attachedChars = (Array.isArray(unit.attachedLeaders) && unit.attachedLeaders.length)
        ? unit.attachedLeaders
        : (unit.attachedLeader ? [unit.attachedLeader] : []);
      const attachedLdr = attachedChars[0] || null;
      const totalLdrModels = attachedChars.reduce((s, c) => s + Math.max(1, Number(c.models) || 1), 0);
      const totalModels = Math.max(1, Math.round(disp.maxModels || unit.models || 1));
      const aliveModels = Math.max(0, Math.min(totalModels, Math.round(disp.models || 0)));
      const bodyTotal = disp.maxBodyguardModels !== undefined
        ? Math.max(1, Math.round(disp.maxBodyguardModels))
        : (attachedLdr ? Math.max(1, totalModels - totalLdrModels) : totalModels);
      const bodyAlive = disp.bodyguardModels !== undefined
        ? Math.max(0, Math.min(bodyTotal, Math.round(disp.bodyguardModels)))
        : Math.min(bodyTotal, aliveModels);
      const aliveLeaderCount = disp.leaderModels !== undefined
        ? Math.max(0, Math.round(disp.leaderModels))
        : (attachedLdr && disp.hp > 0 ? totalLdrModels : 0);
      const isEliminated = disp.hp <= 0;

      // Preload every attached Leader / Support character's dedicated HD-2D sprite & proportional size!
      const charRenderList = attachedChars.map((c) => {
        const spr = this.MODELS.getModelSprite(c.modelKey, c.customPhotoUrl);
        const cMeta = this.MODELS.MODEL_CATALOG[c.modelKey] || { heightMm: 42 };
        return { char: c, sprite: spr, heightMm: c.heightMm || cMeta.heightMm || 44 };
      });

      // TRUE PROPORTIONAL TABLETOP SIZING using authentic miniature height in mm!
      const hA = unit.heightMm || meta.heightMm || 39;
      const hOther = otherUnit.heightMm || otherMeta.heightMm || 39;
      const hLdrMax = charRenderList.reduce((mx, x) => Math.max(mx, x.heightMm), 0);
      const maxPairMm = Math.max(hA, hOther, hLdrMax, 58);
      const maxPixelHeight = Math.min(H * 0.72, 206);
      const relRatio = Math.pow(hA / maxPairMm, 0.78);
      const squadCrowdFactor = totalModels === 1 ? 1.0
        : totalModels <= 3 ? 0.93
          : totalModels <= 6 ? 0.85
            : totalModels <= 10 ? 0.75
              : totalModels <= 15 ? 0.65
                : totalModels <= 21 ? 0.56
                  : 0.48;
      const minH = totalModels > 15 ? 32 : (totalModels > 10 ? 36 : 44);
      const spriteH = Math.max(minH, Math.min(maxPixelHeight, maxPixelHeight * relRatio * squadCrowdFactor));
      const aspect = (sprite && sprite.naturalWidth && sprite.naturalHeight)
        ? (sprite.naturalWidth / sprite.naturalHeight)
        : 1.0;
      const spriteW = Math.min(spriteH * aspect, W * 0.36);

      for (const cr of charRenderList) {
        const cRatio = Math.pow(cr.heightMm / maxPairMm, 0.78);
        cr.h = Math.max(minH + 5, Math.min(maxPixelHeight, maxPixelHeight * cRatio * Math.min(1, squadCrowdFactor + 0.08)));
        const cAsp = (cr.sprite && cr.sprite.naturalWidth && cr.sprite.naturalHeight)
          ? (cr.sprite.naturalWidth / cr.sprite.naturalHeight)
          : 1.0;
        cr.w = Math.min(cr.h * cAsp, W * 0.30);
      }

      // Compute dynamic Charge Rush, Melee Lunge, Vertical Slam Hop, Recoil & Knockback offsets!
      const engageSpan = totalModels >= 10 ? 0.095 : (totalModels >= 4 ? 0.115 : 0.13);
      let engageOffset = this.engageLerp * (isA ? W * engageSpan : -W * engageSpan);
      let chargeBounceX = 0;
      let chargeHop = 0;
      let leanAngle = 0;

      if (this.chargeAnim && this.chargeAnim.side === side) {
        const t = this.chargeAnim.t;
        if (!this.chargeAnim.succeeded) {
          // Failed charge: sprint partway out then skid/stumble back!
          const rush = Math.sin(t * Math.PI);
          chargeBounceX = (isA ? 1 : -1) * rush * W * 0.11;
          leanAngle = (isA ? 1 : -1) * (t < 0.55 ? 0.16 : -0.10) * rush;
          chargeHop = Math.abs(Math.sin(t * Math.PI * 5)) * 7 * (1 - t);
        } else {
          // Successful charge: leaning forward sprint with running footsteps!
          leanAngle = (isA ? 1 : -1) * 0.16 * (1 - t);
          chargeHop = Math.abs(Math.sin(t * Math.PI * 6)) * 8 * (1 - t);
        }
      }

      let meleeX = 0;
      let meleeY = 0;
      if (this.meleeAnim && this.meleeAnim.side === side) {
        const t = this.meleeAnim.t;
        const dir = isA ? 1 : -1;
        if (t < 0.22) {
          // Wind-up pullback
          const p = t / 0.22;
          meleeX = -dir * 12 * p;
          leanAngle += -dir * 0.10 * p;
        } else if (t < 0.55) {
          // Explosive forward strike lunge (with vertical leaping arc for hammers/axes/claws!)
          const p = (t - 0.22) / 0.33;
          const swing = Math.sin(p * Math.PI * 0.5);
          meleeX = dir * (this.meleeAnim.heavy ? 50 : 38) * swing;
          leanAngle += dir * (this.meleeAnim.heavy ? 0.20 : 0.14) * swing;
          if (this.meleeAnim.jump) {
            meleeY = -Math.sin(p * Math.PI) * 26;
          }
        } else {
          // Recovery back into combat stance
          const p = 1 - (t - 0.55) / 0.45;
          meleeX = dir * (this.meleeAnim.heavy ? 50 : 38) * p;
          leanAngle += dir * 0.12 * p;
        }
      }

      const recoilPx = isA ? -this.recoilA * 10 : this.recoilB * 10;
      const knockPx = isA ? -this.knockbackA * 14 : this.knockbackB * 14;
      const hitFlash = isA ? this.hitFlashA : this.hitFlashB;
      if (hitFlash > 0.15) {
        leanAngle += (isA ? -0.10 : 0.10) * hitFlash;
      }

      const baseCenterX = (isA ? W * 0.23 : W * 0.77) + engageOffset + chargeBounceX + meleeX + recoilPx + knockPx;
      const groundLineY = H * 0.87;

      // Build centered, balanced, staggered formation rows for Bodyguard + ZERO-OVERLAP Commander Vanguard slots for Attached Leader & Support!
      const leadDir = isA ? 1 : -1;
      // When Leader/Support characters are attached, shift the Bodyguard block slightly rearwards to open a clean vanguard lane!
      const bodyShiftBack = charRenderList.length
        ? Math.min(W * 0.055, (charRenderList[0].w * 0.42) + (charRenderList.length > 1 ? 10 : 0))
        : 0;
      const bodyCenterX = baseCenterX - leadDir * bodyShiftBack;

      const slots = [];
      if (bodyTotal === 1) {
        slots.push({ x: bodyCenterX, groundY: groundLineY, idx: 0, isLeaderSlot: false });
      } else {
        const rowCounts = buildFormationRows(bodyTotal);
        const numRows = rowCounts.length;
        const maxCols = Math.max(...rowCounts);
        const maxSpanRatio = charRenderList.length ? (bodyTotal > 12 ? 0.30 : 0.27) : (bodyTotal > 12 ? 0.38 : 0.34);
        const maxSpanX = Math.max(36, W * maxSpanRatio - spriteW * 0.65);
        const stepX = Math.min(spriteW * 0.74, maxCols > 1 ? maxSpanX / (maxCols - 1) : 0);
        const maxDepthY = Math.min(H * 0.30, 84);
        const stepY = numRows > 1 ? Math.min(Math.max(16, spriteH * 0.28), maxDepthY / (numRows - 1)) : 0;

        let idx = 0;
        for (let r = 0; r < numRows; r++) {
          const colsInRow = rowCounts[r];
          const stagger = (numRows > 1 && colsInRow === rowCounts[0]) ? ((r % 2 === 0 ? -0.11 : 0.11) * stepX) : 0;
          const rowGroundY = groundLineY - (numRows - 1 - r) * stepY;
          for (let c = 0; c < colsInRow; c++) {
            const offsetX = (c - (colsInRow - 1) / 2) * stepX + stagger;
            slots.push({
              x: bodyCenterX + offsetX,
              groundY: rowGroundY,
              idx: idx++,
              isLeaderSlot: false
            });
          }
        }
      }

      if (charRenderList.length) {
        // Compute exact vanguard edge of the Bodyguard formation so Leaders NEVER collide or ghost-overlap a Bodyguard model!
        const frontBodyX = isA
          ? Math.max(...slots.map((s) => s.x))
          : Math.min(...slots.map((s) => s.x));
        const laneLimitX = isA ? (W * 0.445) : (W * 0.555);
        const clampLaneX = (val) => (isA ? Math.min(laneLimitX, val) : Math.max(laneLimitX, val));

        // Slot 0 (Primary Leader or Solo Support): Heroic front vanguard clearly separated from front-most Bodyguard
        const cr0 = charRenderList[0];
        const clearGap0 = Math.max(34, (spriteW * 0.52) + (cr0.w * 0.46));
        const ldr0X = clampLaneX(frontBodyX + leadDir * clearGap0);
        slots.push({
          x: ldr0X,
          groundY: groundLineY + 6,
          idx: bodyTotal,
          isLeaderSlot: true,
          leaderIdx: 0,
          charRender: cr0
        });

        // Slot 1 (2nd Co-Leader / Support Character like Apothecary or Painboy): Dedicated upper-flank slot clearly separated from BOTH Bodyguard & Leader 0!
        if (charRenderList.length > 1) {
          const cr1 = charRenderList[1];
          const flankY = Math.max(H * 0.56, groundLineY - Math.max(24, cr0.h * 0.34));
          const flankX = clampLaneX(frontBodyX + leadDir * Math.max(30, (spriteW * 0.48) + (cr1.w * 0.38)));
          slots.push({
            x: flankX,
            groundY: flankY,
            idx: bodyTotal + 1,
            isLeaderSlot: true,
            leaderIdx: 1,
            charRender: cr1
          });
        }
      }

      // Draw back-to-front by groundY for authentic HD-2D depth sorting!
      slots.sort((a, b) => a.groundY - b.groundY);

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';

      const recordedSlots = [];
      for (const sl of slots) {
        const isLdr = Boolean(sl.isLeaderSlot);
        const cr = sl.charRender || null;
        const isSupChar = Boolean(cr && cr.char && (cr.char.isSupport || cr.char.role === 'support'));
        const alive = isLdr
          ? (!isEliminated && aliveLeaderCount > (sl.leaderIdx || 0))
          : (sl.idx < bodyAlive && !isEliminated);
        const curSpr = isLdr ? ((cr && cr.sprite) || sprite) : sprite;
        const curW = isLdr ? (cr ? cr.w : spriteW) : spriteW;
        const curH = isLdr ? (cr ? cr.h : spriteH) : spriteH;
        const bob = alive ? Math.sin(time * 3.2 + sl.idx * 0.9) * 1.6 : 0;
        const modelHop = alive ? (chargeHop > 0 ? Math.abs(Math.sin(time * 22 + sl.idx * 1.1)) * chargeHop : 0) : 0;
        const modelMeleeY = alive ? meleeY : 0;
        const ringRx = Math.max(curW * 0.38, curH * 0.26);
        const ringRy = Math.max(4, Math.min(18, curH * 0.085));

        recordedSlots.push({
          nx: sl.x / W,
          ny: (sl.groundY - curH * 0.50) / H,
          nGroundY: sl.groundY / H,
          nW: curW / W,
          nH: curH / H,
          alive,
          isLeaderSlot: isLdr
        });

        // Tactical Dawn of War Ground Selection Ring (Gold for Leader, Emerald/Teal for Support!)
        const ringCol = isLdr ? (isSupChar ? '#10b981' : '#eab308') : factionColor;
        ctx.save();
        ctx.beginPath();
        ctx.ellipse(sl.x, sl.groundY, ringRx, ringRy, 0, 0, Math.PI * 2);
        ctx.fillStyle = isLdr && alive
          ? (isSupChar ? 'rgba(16, 185, 129, 0.22)' : 'rgba(234, 179, 8, 0.22)')
          : 'rgba(2, 6, 23, 0.58)';
        ctx.fill();
        ctx.strokeStyle = alive ? ringCol : 'rgba(239, 68, 68, 0.38)';
        ctx.lineWidth = isLdr ? 2.4 : (totalModels === 1 ? 2.4 : (totalModels > 12 ? 1.1 : 1.5));
        ctx.stroke();
        ctx.restore();

        if (curSpr) {
          ctx.save();
          ctx.translate(sl.x, sl.groundY + bob - modelHop + modelMeleeY);
          if (alive && leanAngle !== 0) {
            ctx.rotate(leanAngle);
          }
          if (!isA) ctx.scale(-1, 1);
          if (!alive) {
            ctx.filter = 'grayscale(100%) brightness(0.55)';
            ctx.globalAlpha = 0.36;
          } else if (hitFlash > 0.1) {
            ctx.filter = `brightness(${1 + hitFlash * 0.95}) drop-shadow(0 0 10px #ef4444)`;
          } else if (isLdr) {
            const glowRgba = isSupChar ? 'rgba(16, 185, 129, 0.52)' : 'rgba(234, 179, 8, 0.52)';
            ctx.filter = `drop-shadow(0 0 6px ${glowRgba}) drop-shadow(0 4px 5px rgba(0, 0, 0, 0.55))`;
          } else {
            ctx.filter = 'drop-shadow(0 4px 5px rgba(0, 0, 0, 0.55))';
          }
          ctx.drawImage(curSpr, -curW / 2, -curH * 0.965, curW, curH);
          ctx.restore();
        }

        // Crisp overhead commander marker pill for attached Leader (👑) / Support (✚) so players spot them instantly!
        if (isLdr && alive) {
          ctx.save();
          const tagY = Math.max(18, sl.groundY - curH - 7 + bob - modelHop + modelMeleeY);
          const tagTxt = isSupChar ? '✚ SUPPORT' : '👑 LEADER';
          ctx.font = '800 9px ui-monospace, SFMono-Regular, monospace';
          const tw = ctx.measureText(tagTxt).width + 10;
          ctx.fillStyle = isSupChar ? 'rgba(6, 78, 59, 0.88)' : 'rgba(69, 44, 6, 0.88)';
          ctx.strokeStyle = ringCol;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.roundRect ? ctx.roundRect(sl.x - tw / 2, tagY - 8, tw, 14, 4) : ctx.rect(sl.x - tw / 2, tagY - 8, tw, 14);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = isSupChar ? '#a7f3d0' : '#fef08a';
          ctx.textAlign = 'center';
          ctx.fillText(tagTxt, sl.x, tagY + 2);
          ctx.restore();
        }
      }

      if (isA) this.lastSlotsA = recordedSlots;
      else this.lastSlotsB = recordedSlots;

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
      const firstSide = (this.timeline && this.timeline.firstSide) || (this.options && this.options.firstSide) || 'A';

      const buildUnitHud = (unit, disp, side) => {
        const fCol = (this.DATA.FACTION_META[unit.faction] && this.DATA.FACTION_META[unit.faction].accent) || '#38bdf8';
        const isDead = disp.hp <= 0;
        const ldrs = (Array.isArray(unit.attachedLeaders) && unit.attachedLeaders.length)
          ? unit.attachedLeaders
          : (unit.attachedLeader ? [unit.attachedLeader] : []);
        const ldr = ldrs[0] || null;
        const maxSegs = Math.min(disp.maxHp, 22);
        const ldrMaxHp = ldrs.length
          ? (disp.leaderMaxHp || ldrs.reduce((s, c) => s + ((c.models || 1) * ((c.stats && c.stats.W) || 4)), 0))
          : 0;
        const ldrHp = ldrs.length ? (disp.leaderHp !== undefined ? disp.leaderHp : (disp.leaderModels > 0 ? ldrMaxHp : 0)) : 0;
        const bodyMaxHp = Math.max(0, disp.maxHp - ldrMaxHp);
        const bodyHp = Math.max(0, disp.hp - ldrHp);

        let segs = '';
        if (ldr && ldrMaxHp > 0 && disp.maxHp > 0) {
          const ldrSegsTotal = Math.max(2, Math.min(8, Math.round((ldrMaxHp / disp.maxHp) * maxSegs)));
          const bodySegsTotal = Math.max(1, maxSegs - ldrSegsTotal);
          const bodyFilled = bodyMaxHp > 0 ? Math.round((bodyHp / bodyMaxHp) * bodySegsTotal) : 0;
          const ldrFilled = Math.round((ldrHp / ldrMaxHp) * ldrSegsTotal);
          for (let i = 0; i < bodySegsTotal; i++) {
            const on = i < bodyFilled;
            segs += `<span class="arena-wp-seg ${on ? 'on' : ''}" style="${on ? `background:${fCol};box-shadow:0 0 6px ${fCol}66;` : ''}"></span>`;
          }
          for (let i = 0; i < ldrSegsTotal; i++) {
            const on = i < ldrFilled;
            segs += `<span class="arena-wp-seg ${on ? 'on' : ''}" style="${on ? 'background:#eab308;box-shadow:0 0 6px rgba(234,179,8,0.65);' : ''}" title="Attached Leader Wounds"></span>`;
          }
        } else {
          const filledSegs = disp.maxHp <= 22 ? disp.hp : Math.round((disp.hp / disp.maxHp) * maxSegs);
          for (let i = 0; i < maxSegs; i++) {
            const on = i < filledSegs;
            segs += `<span class="arena-wp-seg ${on ? 'on' : ''}" style="${on ? `background:${fCol};box-shadow:0 0 6px ${fCol}66;` : ''}"></span>`;
          }
        }

        const defLine = `T${unit.stats.T} / ${unit.stats.Sv}+${unit.stats.Inv ? ` / ${unit.stats.Inv}++${unit.stats.invRangedOnly ? ' RANGED' : ''}` : ''}`;
        const modelSummary = ldr
          ? `BODYGUARD ${disp.bodyguardModels !== undefined ? disp.bodyguardModels : Math.max(0, disp.models - (disp.leaderModels || 0))}/${disp.maxBodyguardModels || Math.max(1, disp.maxModels - (ldr.models || 1))} · 👑 LEADER ${ldrHp}/${ldrMaxHp}W`
          : (disp.maxModels > 1 ? `MODELS ${disp.models}/${disp.maxModels}` : `${disp.models > 0 ? '1' : '0'}/1 MODEL`);
        const firstBadge = side === firstSide
          ? `<span class="first-strike-pill" title="Shoots &amp; strikes first">⚡ 1ST</span>`
          : '';
        const leaderBadge = ldrs.map((c) => {
          const isSup = Boolean(c.isSupport || c.role === 'support');
          return `<span class="leader-hud-pill ${isSup ? 'support-pill' : ''}" title="${isSup ? 'Attached Support Character (11th Ed Rule 24.34)' : 'Attached Leader (11th Ed Rule 24.22)'}">${isSup ? '✚' : '👑'} +${esc(c.name)}</span>`;
        }).join('');
        const sideOpts = side === 'A'
          ? ((this.options && this.options.attacker) || {})
          : ((this.options && this.options.defender) || {});
        const coverBadge = sideOpts.stealth
          ? `<span class="cover-hud-pill stealth" title="11th Ed Stealth: Benefit of Cover (BS -1) &amp; blocks [IGNORES COVER]">👁 STEALTH</span>`
          : (sideOpts.inCover
            ? `<span class="cover-hud-pill" title="11th Ed Benefit of Cover (Sec. 13.08): Worsens incoming ranged BS by 1">🛡️ COVER</span>`
            : '');

        return `
          <div class="arena-unit-hud ${isDead ? 'dead' : ''}" style="border-color:${isDead ? 'var(--danger)' : fCol + '55'}">
            <div class="arena-hud-top">
              <div>
                <div class="arena-hud-faction" style="color:${fCol}">${esc(unit.faction)} · ${unit.pts ? unit.pts + ' PTS' : '11TH ED'}</div>
                <div class="arena-hud-name">${esc(unit.baseName || unit.name)}${leaderBadge}${firstBadge}${coverBadge}</div>
              </div>
              <div class="arena-hud-def">${esc(defLine)}</div>
            </div>
            <div class="arena-wp-bar">${segs}</div>
            <div class="arena-hud-bottom">
              <span class="arena-wp-lbl">WOUNDS · ${modelSummary}</span>
              <span class="arena-wp-num" style="color:${isDead ? 'var(--danger)' : fCol}">${disp.hp} / ${disp.maxHp}</span>
            </div>
          </div>
        `;
      };

      this.hudEl.innerHTML = buildUnitHud(this.unitA, this.dispA, 'A') + buildUnitHud(this.unitB, this.dispB, 'B');
    }

    _renderCompactEventRow(ev, idx, isCurrent, clickable) {
      const outcomeCls = ev.phase === 'charge'
        ? (ev.chargeSucceeded ? 'charge-ok' : 'hit')
        : (ev.damageDealt > 0 ? 'hit' : 'miss');
      const outcomeTxt = ev.phase === 'charge'
        ? (ev.chargeSucceeded ? '⚡ CHARGED' : '✕ FAILED')
        : (ev.damageDealt > 0
          ? `💥 ${ev.damageDealt} DMG${ev.modelsSlain > 0 ? ` · ${ev.modelsSlain} SLAIN` : ''}`
          : '🛡️ 0 DMG');

      const stepsHtml = (ev.steps || []).map((st) => {
        const diceChips = (st.dice || []).slice(0, 14).map((d) => {
          if (d.torrent) return `<span class="hm-mini-die hm-success">AUTO</span>`;
          if (d.noSave) return `<span class="hm-mini-die hm-fail">NO SV</span>`;
          let cls = 'hm-neutral';
          if (st.kind === 'save' || st.kind === 'fnp') cls = d.outcome === 'saved' ? 'hm-success' : 'hm-fail';
          else if (st.kind === 'damage') cls = d.outcome === 'dev' ? 'hm-dev' : 'hm-damage';
          else if (st.kind !== 'attacks') {
            if (d.outcome === 'dev') cls = 'hm-dev';
            else if (d.outcome === 'crit') cls = 'hm-crit';
            else if (d.outcome === 'success') cls = 'hm-success';
            else cls = 'hm-fail';
          }
          const txt = d.displayVal !== undefined && d.displayVal !== null ? String(d.displayVal) : String(d.face || '?');
          return `<span class="hm-mini-die ${cls}">${esc(txt)}</span>`;
        }).join('');
        const extra = st.totalDice && st.totalDice > 14 ? `<span>+${st.totalDice - 14}</span>` : '';
        return `<span class="hm-mini-step"><span>${esc(st.label)}:</span>${diceChips}${extra}</span>`;
      }).join('');

      return `
        <div class="hm-log-entry ${isCurrent ? 'is-current' : ''}" ${clickable ? `data-jump-ev="${idx}" style="cursor:pointer;" title="Click to inspect this roll"` : ''}>
          <div class="hm-log-top">
            <div class="hm-log-meta">
              <span class="hm-round-tag">R${ev.round} ${ev.phase.toUpperCase()}</span>
              <strong>${esc(ev.attackerName)}</strong>
              <span style="color:var(--muted);">— ${esc(ev.weaponName)}</span>
            </div>
            <span class="hm-log-outcome ${outcomeCls}">${outcomeTxt}</span>
          </div>
          <div class="hm-log-steps">${stepsHtml}</div>
        </div>
      `;
    }

    // ---------- HIVEMIND-STYLE STEP-BY-STEP DICE CONSOLE + FULL ROLL HISTORY ----------
    renderDiceConsole() {
      if (!this.consoleEl) return;
      if (!this.timeline || !this.timeline.events.length) {
        this.consoleEl.innerHTML = this.mode === 'shoot-duel'
          ? `<div class="empty-note">Neither unit currently has an active <strong>SHOOT</strong> weapon enabled for Shoot Duel. Enable a ranged weapon or switch to <strong>Full Duel</strong> / <strong>Fight Duel</strong>.</div>`
          : `<div class="empty-note">Select active weapons and click <strong>▶ Watch Battle</strong> to roll live dice in the arena.</div>`;
        return;
      }

      const ev = this.eventIndex >= 0 ? this.timeline.events[this.eventIndex] : null;
      const showSummaryBar = (this.mode === 'duel' || this.mode === 'melee-duel' || this.mode === 'shoot-duel') && this.duelSim;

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
              Click <strong>▶ Play</strong> to watch the HD-2D units shoot, charge &amp; clash while every D6 dice roll resolves step-by-step.
            </div>
          </div>
        `;
      }

      // Hivemind Dice "SIMULATED DUELS" Win-Rate Probability Card (in Full Duel mode!)
      if (showSummaryBar) {
        const ds = this.duelSim;
        const fColA = (this.DATA.FACTION_META[this.unitA.faction] && this.DATA.FACTION_META[this.unitA.faction].accent) || '#fb7185';
        const fColB = (this.DATA.FACTION_META[this.unitB.faction] && this.DATA.FACTION_META[this.unitB.faction].accent) || '#fbbf24';
        const firstUnitLabel = ds.firstSide === 'B' ? this.unitB.name.toUpperCase() : this.unitA.name.toUpperCase();
        const duelKindLabel = ds.meleeOnly ? 'SIMULATED MELEE DUELS' : (ds.shootOnly ? 'SIMULATED SHOOT DUELS' : 'SIMULATED DUELS');
        consoleHtml += `
          <div class="hm-duel-summary">
            <div class="hm-duel-title">${ds.trials.toLocaleString()} ${duelKindLabel} (AVG ${ds.avgRounds.toFixed(1)} ROUNDS · FIRST: ${esc(firstUnitLabel)})</div>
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

      // Chronological Battle Dice Log + Persistent Session Roll History
      const resolvedCount = this.finished
        ? this.timeline.events.length
        : Math.max(0, this.eventIndex + 1);
      const battleLogEvents = this.timeline.events.slice(0, resolvedCount);

      let historyBodyHtml = '';
      if (this.historyTab === 'battle') {
        if (!battleLogEvents.length) {
          historyBodyHtml = `<div style="font-size:12px;color:var(--dim);padding:6px 2px;">Dice roll history for this battle will log here step-by-step as weapons fire and clash.</div>`;
        } else {
          // Show newest resolved roll at the top for immediate visibility, with original index clickable!
          historyBodyHtml = `<div class="hm-log-list">${battleLogEvents
            .map((eObj, idx) => ({ eObj, idx }))
            .reverse()
            .map(({ eObj, idx }) => this._renderCompactEventRow(eObj, idx, idx === this.eventIndex, true))
            .join('')}</div>`;
        }
      } else {
        if (!this.history.length) {
          historyBodyHtml = `<div style="font-size:12px;color:var(--dim);padding:6px 2px;">No past battles recorded yet.</div>`;
        } else {
          historyBodyHtml = `<div class="hm-log-list">${this.history.map((h) => {
            const isOpen = this.expandedHistoryIds.has(h.id);
            const evCount = (h.timeline && h.timeline.events) ? h.timeline.events.length : 0;
            return `
              <div class="hm-past-card">
                <div class="hm-past-head">
                  <div class="hm-log-meta">
                    <span style="font-family:var(--font-mono);font-size:10.5px;color:var(--dim);">${esc(h.timestamp)}</span>
                    <strong>${esc(h.unitA.name)} vs ${esc(h.unitB.name)}</strong>
                    <span class="hm-mod-pill">⚡ 1st: ${esc(h.firstName)}</span>
                    <span class="hm-log-outcome hit">${esc(h.outcomeText)}</span>
                  </div>
                  <div class="hm-past-actions">
                    <button type="button" class="btn btn-sm" data-toggle-hist="${h.id}">${isOpen ? 'Hide Dice' : `Show Dice (${evCount})`}</button>
                    <button type="button" class="btn btn-sm" data-replay-hist="${h.id}" title="Replay this exact historical roll in the Arena">↺ Replay</button>
                  </div>
                </div>
                ${isOpen ? `
                  <div class="hm-past-details">
                    ${(h.timeline.events || []).map((pe, pIdx) => this._renderCompactEventRow(pe, pIdx, false, false)).join('')}
                  </div>
                ` : ''}
              </div>
            `;
          }).join('')}</div>`;
        }
      }

      consoleHtml += `
        <div class="hm-history-panel ${this.historyExpanded ? 'is-expanded' : 'is-collapsed'}">
          <div class="hm-history-head">
            <div class="tab-strip">
              <button type="button" class="tab-btn ${this.historyTab === 'battle' && this.historyExpanded ? 'active' : ''}" data-hist-tab="battle">📜 Battle Dice Log (${battleLogEvents.length}/${this.timeline.events.length})</button>
              <button type="button" class="tab-btn ${this.historyTab === 'sessions' && this.historyExpanded ? 'active' : ''}" data-hist-tab="sessions">🗂️ Past Battles (${this.history.length})</button>
            </div>
            <div class="hm-history-head-right">
              ${this.historyExpanded && this.historyTab === 'sessions' && this.history.length ? `<button type="button" class="btn btn-sm" data-clear-hist="1" style="color:var(--danger);">🗑 Clear History</button>` : `<span class="hm-history-hint">${this.historyExpanded ? 'Click any roll to inspect board state' : 'Click to expand step-by-step roll log'}</span>`}
              <button type="button" class="btn btn-sm hm-history-toggle-btn" data-toggle-history-panel="1" aria-expanded="${this.historyExpanded ? 'true' : 'false'}">${this.historyExpanded ? '▴ Hide Log' : '▾ Show Log'}</button>
            </div>
          </div>
          ${this.historyExpanded ? historyBodyHtml : ''}
        </div>
      `;

      this.consoleEl.innerHTML = consoleHtml;
    }
  }

  return {
    BattlefieldArena,
    buildFormationRows,
    classifyRangedWeapon,
    classifyMeleeWeapon
  };
}));
