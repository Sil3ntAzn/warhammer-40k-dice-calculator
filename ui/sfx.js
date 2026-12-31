/**
 * Warhammer 40,000 — Dawn of War Procedural Web Audio SFX Engine
 * Zero external audio files required — synthesizes crisp, punchy, faction- & weapon-accurate
 * sound effects on the fly via the Web Audio API with master compression (zero clipping):
 *  - All 12+ ranged weapon archetypes (bolter, dakka/gatling, lasgun, lascannon, railgun,
 *    bright lance, plasma/ion, melta heat-roar, arc lightning, Necron gauss, flamer/warp/acid,
 *    psychic warp, parabolic missiles/artillery + delayed blast boom, shurikens, bio-barbs)
 *  - Charge rush (battle swell + running stomps + clash impact, or failed skid-halt)
 *  - All 8 melee archetypes (revving chainsword, thunder hammer slam, power fist/klaw crunch,
 *    reaping scythe whoosh, clashing power blade, feral claw rip, lash whip crack, vehicle ram)
 *  - Tabletop D6 dice rattle, deflected armor ricochet, damage crunch, faction-specific unit
 *    death sounds (vehicle explosion, monster roar, Necron phase-out, Ork groan, infantry fall),
 *    and Unit Eliminated warhorn fanfare.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.W40K_SFX = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  const STORAGE_ENABLED = 'w40k_sfx_enabled_v1';
  const STORAGE_VOL = 'w40k_sfx_volume_v1';

  class SoundEngine {
    constructor() {
      this.ctx = null;
      this.master = null;
      this.compressor = null;
      this.whiteNoiseBuf = null;
      this.pinkNoiseBuf = null;
      this.unlocked = false;
      this.reloadPreferences();
    }

    reloadPreferences() {
      // Persisted user preferences (enabled by default, 65% comfortable volume)
      let savedEnabled = true;
      let savedVol = 0.65;
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          const e = window.localStorage.getItem(STORAGE_ENABLED);
          if (e !== null) savedEnabled = e !== '0' && e !== 'false';
          const v = parseFloat(window.localStorage.getItem(STORAGE_VOL));
          if (!Number.isNaN(v)) savedVol = Math.max(0, Math.min(1, v));
        }
      } catch (_) {}

      this.enabled = savedEnabled;
      this.volume = savedVol;
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime, 0.02);
      }
    }

    isEnabled() { return this.enabled; }
    getVolume() { return this.volume; }

    setEnabled(val) {
      this.enabled = Boolean(val);
      try { if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(STORAGE_ENABLED, this.enabled ? '1' : '0'); } catch (_) {}
      if (this.master && this.ctx) {
        this.master.gain.setTargetAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime, 0.02);
      }
      if (this.enabled) this.unlock();
    }

    setVolume(val) {
      this.volume = Math.max(0, Math.min(1, Number(val) || 0));
      try { if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(STORAGE_VOL, String(this.volume)); } catch (_) {}
      if (this.master && this.ctx && this.enabled) {
        this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.02);
      }
    }

    _ensureContext() {
      if (typeof window === 'undefined') return null;
      if (!this.ctx && typeof navigator !== 'undefined' && navigator.userActivation && !navigator.userActivation.hasBeenActive) {
        return null;
      }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
        this.compressor = this.ctx.createDynamicsCompressor();
        this.compressor.threshold.value = -14;
        this.compressor.knee.value = 18;
        this.compressor.ratio.value = 6;
        this.compressor.attack.value = 0.003;
        this.compressor.release.value = 0.14;

        this.master = this.ctx.createGain();
        this.master.gain.value = this.enabled ? this.volume : 0;
        this.compressor.connect(this.master);
        this.master.connect(this.ctx.destination);

        this._buildNoiseBuffers();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    unlock() {
      this.unlocked = true;
      const ctx = this._ensureContext();
      if (ctx && ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
    }

    _ready() {
      if (!this.enabled || this.volume <= 0.005) return null;
      const ctx = this._ensureContext();
      if (!ctx || ctx.state === 'suspended') return null;
      return ctx;
    }

    _buildNoiseBuffers() {
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * 1.5);
      const wBuf = this.ctx.createBuffer(1, len, sr);
      const wData = wBuf.getChannelData(0);
      for (let i = 0; i < len; i++) wData[i] = Math.random() * 2 - 1;
      this.whiteNoiseBuf = wBuf;

      // Paul Kellet pink noise filter for warm explosions, flamers & battle rumble
      const pBuf = this.ctx.createBuffer(1, len, sr);
      const pData = pBuf.getChannelData(0);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        pData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
        b6 = white * 0.115926;
      }
      this.pinkNoiseBuf = pBuf;
    }

    // ---------- LOW-LEVEL SYNTH PRIMITIVES ----------
    _tone(ctx, t, opts) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = opts.type || 'sine';
      const f0 = Math.max(20, opts.f0 || 220);
      const f1 = Math.max(20, opts.f1 || f0);
      const dur = Math.max(0.02, opts.dur || 0.15);
      const atk = Math.min(dur * 0.4, opts.atk || 0.005);
      const gain = opts.gain !== undefined ? opts.gain : 0.25;

      osc.frequency.setValueAtTime(f0, t);
      if (f1 !== f0) {
        if (opts.linear) osc.frequency.linearRampToValueAtTime(f1, t + dur);
        else osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
      }

      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gain, t + atk);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      if (opts.filterFreq) {
        const filt = ctx.createBiquadFilter();
        filt.type = opts.filterType || 'lowpass';
        filt.frequency.setValueAtTime(opts.filterFreq, t);
        if (opts.filterFreqEnd) filt.frequency.exponentialRampToValueAtTime(Math.max(40, opts.filterFreqEnd), t + dur);
        filt.Q.value = opts.Q || 1.2;
        osc.connect(filt);
        filt.connect(g);
      } else {
        osc.connect(g);
      }

      g.connect(this.compressor);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    }

    _noise(ctx, t, opts) {
      const src = ctx.createBufferSource();
      src.buffer = opts.pink ? this.pinkNoiseBuf : this.whiteNoiseBuf;
      const filt = ctx.createBiquadFilter();
      filt.type = opts.filterType || 'bandpass';
      const f0 = Math.max(40, opts.f0 || 1000);
      const f1 = Math.max(40, opts.f1 || f0);
      const dur = Math.max(0.02, opts.dur || 0.15);
      const atk = Math.min(dur * 0.4, opts.atk || 0.006);
      const gain = opts.gain !== undefined ? opts.gain : 0.25;

      filt.frequency.setValueAtTime(f0, t);
      if (f1 !== f0) filt.frequency.exponentialRampToValueAtTime(f1, t + dur);
      filt.Q.value = opts.Q || 1.0;

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(gain, t + atk);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      src.connect(filt);
      filt.connect(g);
      g.connect(this.compressor);
      src.start(t, Math.random() * 0.35, dur + 0.03);
    }

    // ---------- 1. RANGED WEAPON SOUND EFFECTS ----------
    playRanged(style, weaponCount) {
      const ctx = this._ready();
      if (!ctx) return;
      const now = ctx.currentTime;
      const st = String(style || 'bolter');
      const qty = Math.max(1, Number(weaponCount) || 1);

      // Single continuous or heavy weapons play 1–2 layered blasts; squad guns play a crisp staggered volley!
      const isCone = ['flamer', 'warpflamer', 'acidflamer', 'spray', 'warpjet'].includes(st);
      const isHeavyBeam = st === 'lascannon' || st === 'railgun' || st === 'brightlance' || st === 'melta' || st === 'titanicbeam';
      const bursts = isCone ? 1
        : isHeavyBeam ? Math.min(2, qty)
          : st === 'gatling' || st === 'dakka' ? Math.min(6, Math.max(3, qty + 2))
            : st === 'missile' || st === 'artillery' ? Math.min(3, qty)
              : st === 'sniper' || st === 'sonic' ? Math.min(2, qty)
                : Math.min(4, Math.max(1, Math.min(qty, 3)));

      const stepGap = st === 'gatling' || st === 'dakka' ? 0.055 : (st === 'shuriken' ? 0.048 : 0.075);

      for (let i = 0; i < bursts; i++) {
        const t = now + i * stepGap + (Math.random() * 0.012);
        const detune = 0.94 + Math.random() * 0.12;

        switch (st) {
          case 'bolter':
            // Deep punchy gyrojet thump + crisp crack + brass click
            this._tone(ctx, t, { type: 'sine', f0: 210 * detune, f1: 48, dur: 0.13, gain: 0.36 });
            this._noise(ctx, t, { f0: 1500 * detune, f1: 420, Q: 1.4, dur: 0.09, gain: 0.28 });
            this._tone(ctx, t + 0.015, { type: 'triangle', f0: 920 * detune, f1: 240, dur: 0.045, gain: 0.12 });
            break;

          case 'gatling':
          case 'dakka':
            // Rapid-fire rotary cannon / dakka bark burst
            this._tone(ctx, t, { type: 'sawtooth', f0: 175 * detune, f1: 58, dur: 0.075, gain: 0.24, filterFreq: 900 });
            this._noise(ctx, t, { f0: 1900 * detune, f1: 600, Q: 1.8, dur: 0.06, gain: 0.24 });
            break;

          case 'lasgun':
            // Iconic crisp sci-fi lasgun laser whip-crack
            this._tone(ctx, t, { type: 'sawtooth', f0: 1850 * detune, f1: 280, dur: 0.095, gain: 0.18, filterFreq: 2600 });
            this._noise(ctx, t, { filterType: 'highpass', f0: 2400, dur: 0.045, gain: 0.12 });
            break;

          case 'lascannon':
          case 'titanicbeam':
            // Capacitor hum -> searing heavy/titanic lance blast + deep sub-bass boom
            this._tone(ctx, t, { type: 'sine', f0: st === 'titanicbeam' ? 180 : 280, f1: st === 'titanicbeam' ? 760 : 920, dur: 0.08, gain: st === 'titanicbeam' ? 0.20 : 0.14 });
            this._tone(ctx, t + 0.055, { type: 'sawtooth', f0: (st === 'titanicbeam' ? 920 : 1150) * detune, f1: 72, dur: st === 'titanicbeam' ? 0.48 : 0.34, gain: st === 'titanicbeam' ? 0.36 : 0.30, filterFreq: 2400, filterFreqEnd: 240 });
            this._tone(ctx, t + 0.055, { type: 'sine', f0: st === 'titanicbeam' ? 115 : 150, f1: 28, dur: st === 'titanicbeam' ? 0.50 : 0.36, gain: st === 'titanicbeam' ? 0.46 : 0.38 });
            this._noise(ctx, t + 0.055, { pink: true, filterType: 'bandpass', f0: 1400, f1: 240, dur: st === 'titanicbeam' ? 0.38 : 0.28, gain: 0.28 });
            break;

          case 'sniper':
            // Crisp laser lock ping -> supersonic rifle whip-crack!
            this._tone(ctx, t, { type: 'sine', f0: 2800, f1: 2200, dur: 0.03, gain: 0.09 });
            this._noise(ctx, t + 0.025, { filterType: 'highpass', f0: 2600, dur: 0.065, gain: 0.30 });
            this._tone(ctx, t + 0.025, { type: 'sawtooth', f0: 1900 * detune, f1: 110, dur: 0.12, gain: 0.24 });
            break;

          case 'sonic':
            // Warped harmonic resonant bass-wobble sonic blast!
            this._tone(ctx, t, { type: 'sawtooth', f0: 260 * detune, f1: 580 * detune, dur: 0.28, gain: 0.24, filterFreq: 1600, filterFreqEnd: 600 });
            this._tone(ctx, t + 0.02, { type: 'sine', f0: 130 * detune, f1: 290 * detune, dur: 0.32, gain: 0.28 });
            this._tone(ctx, t + 0.04, { type: 'triangle', f0: 840 * detune, f1: 310, dur: 0.24, gain: 0.16 });
            break;

          case 'artillery':
            // Heavy booming siege cannon firing thump + whistling descending shell!
            this._tone(ctx, t, { type: 'sine', f0: 140 * detune, f1: 28, dur: 0.38, gain: 0.44 });
            this._noise(ctx, t, { pink: true, filterType: 'lowpass', f0: 900, f1: 140, dur: 0.32, gain: 0.34 });
            this._tone(ctx, t + 0.09, { type: 'sine', f0: 760, f1: 260, dur: 0.24, gain: 0.09 });
            break;

          case 'shell':
            this._tone(ctx, t, { type: 'sine', f0: 135 * detune, f1: 37, dur: 0.23, gain: 0.37 });
            this._noise(ctx, t, { pink: true, filterType: 'lowpass', f0: 1700, f1: 185, dur: 0.19, gain: 0.29 });
            break;

          case 'railgun':
            // Electromagnetic charge ping -> hyper-velocity thunder crack!
            this._tone(ctx, t, { type: 'triangle', f0: 540, f1: 2600, dur: 0.065, gain: 0.18 });
            this._tone(ctx, t + 0.06, { type: 'sawtooth', f0: 2400, f1: 60, dur: 0.24, gain: 0.32 });
            this._noise(ctx, t + 0.06, { filterType: 'highpass', f0: 1200, f1: 220, dur: 0.26, gain: 0.34 });
            this._tone(ctx, t + 0.06, { type: 'sine', f0: 180, f1: 32, dur: 0.34, gain: 0.40 });
            break;

          case 'brightlance':
            // Crystalline Aeldari harmonic beam lance
            this._tone(ctx, t, { type: 'sine', f0: 1620 * detune, f1: 520, dur: 0.28, gain: 0.22 });
            this._tone(ctx, t, { type: 'triangle', f0: 2430 * detune, f1: 780, dur: 0.24, gain: 0.16 });
            this._noise(ctx, t + 0.02, { filterType: 'bandpass', f0: 2600, f1: 900, Q: 2.5, dur: 0.22, gain: 0.16 });
            break;

          case 'melta':
            // Superheated thermal microwave hiss-roar + sizzling core!
            this._noise(ctx, t, { pink: true, filterType: 'bandpass', f0: 1200, f1: 2600, Q: 1.6, dur: 0.36, gain: 0.36, atk: 0.02 });
            this._tone(ctx, t, { type: 'sawtooth', f0: 160 * detune, f1: 72, dur: 0.34, gain: 0.26, filterFreq: 650 });
            this._noise(ctx, t + 0.04, { filterType: 'highpass', f0: 3200, dur: 0.30, gain: 0.18 });
            break;

          case 'plasma':
          case 'violetplasma':
          case 'acidplasma': {
            const baseF = st === 'violetplasma' ? 640 : (st === 'acidplasma' ? 480 : 780);
            this._tone(ctx, t, { type: 'sawtooth', f0: baseF * detune, f1: 115, dur: 0.22, gain: 0.26, filterFreq: 1800, filterFreqEnd: 320 });
            this._tone(ctx, t, { type: 'sine', f0: baseF * 1.5 * detune, f1: 190, dur: 0.18, gain: 0.18 });
            this._noise(ctx, t, { filterType: 'bandpass', f0: 2200, f1: 500, Q: 2.0, dur: 0.15, gain: 0.18 });
            break;
          }

          case 'pulse':
            this._tone(ctx, t, { type: 'triangle', f0: 1720 * detune, f1: 410, dur: 0.15, gain: 0.24 });
            this._noise(ctx, t, { filterType: 'bandpass', f0: 3350, f1: 1100, Q: 2.2, dur: 0.09, gain: 0.13 });
            break;

          case 'arc':
            // Crackling high-voltage Tesla arc lightning snap!
            this._noise(ctx, t, { filterType: 'highpass', f0: 2600, dur: 0.055, gain: 0.26 });
            this._tone(ctx, t, { type: 'square', f0: 1400 * detune, f1: 240, dur: 0.12, gain: 0.18, filterFreq: 2200 });
            this._noise(ctx, t + 0.045, { filterType: 'bandpass', f0: 3400, Q: 3.0, dur: 0.08, gain: 0.22 });
            break;

          case 'gauss':
            // Eerie metallic alien Necron gauss molecular flaying buzz
            this._tone(ctx, t, { type: 'sawtooth', f0: 410 * detune, f1: 215, dur: 0.26, gain: 0.20, filterFreq: 1500 });
            this._tone(ctx, t, { type: 'sawtooth', f0: 424 * detune, f1: 222, dur: 0.26, gain: 0.20, filterFreq: 1500 });
            this._noise(ctx, t, { filterType: 'bandpass', f0: 2900, Q: 3.5, dur: 0.20, gain: 0.15 });
            break;

          case 'flamer':
          case 'warpflamer':
          case 'acidflamer':
            // Roaring billowing flamethrower / warpfire / acid spray jet!
            this._noise(ctx, t, { pink: true, filterType: 'bandpass', f0: 380, f1: 1450, Q: 0.8, dur: 0.52, gain: 0.42, atk: 0.06 });
            this._noise(ctx, t + 0.05, { filterType: 'lowpass', f0: 950, f1: 280, dur: 0.48, gain: 0.26, atk: 0.05 });
            if (st === 'warpflamer') {
              this._tone(ctx, t, { type: 'sine', f0: 520, f1: 1080, dur: 0.44, gain: 0.14, atk: 0.06 });
            } else if (st === 'acidflamer') {
              this._noise(ctx, t + 0.04, { filterType: 'highpass', f0: 3600, dur: 0.42, gain: 0.16, atk: 0.05 });
            }
            break;

          case 'spray':
            this._noise(ctx, t, { filterType: 'bandpass', f0: 920, f1: 2550, Q: 1.3, dur: 0.39, gain: 0.30, atk: 0.04 });
            break;

          case 'warpjet':
            this._tone(ctx, t, { type: 'triangle', f0: 950 * detune, f1: 330, dur: 0.34, gain: 0.23, atk: 0.04 });
            this._noise(ctx, t, { filterType: 'bandpass', f0: 1900, f1: 950, Q: 1.9, dur: 0.38, gain: 0.20, atk: 0.05 });
            break;

          case 'psychic':
          case 'acidpsychic':
            // Ethereal swirling warp resonance + arcane thunder crack
            this._tone(ctx, t, { type: 'sine', f0: 310 * detune, f1: 880, dur: 0.30, gain: 0.20, atk: 0.04 });
            this._tone(ctx, t, { type: 'triangle', f0: 465 * detune, f1: 1320, dur: 0.28, gain: 0.14, atk: 0.04 });
            this._noise(ctx, t + 0.08, { filterType: 'bandpass', f0: 2100, f1: 600, Q: 2.2, dur: 0.22, gain: 0.20 });
            break;

          case 'missile':
            // Rocket/mortar launch whoosh + delayed impact explosion!
            this._tone(ctx, t, { type: 'sine', f0: 145 * detune, f1: 52, dur: 0.16, gain: 0.30 });
            this._noise(ctx, t, { pink: true, filterType: 'bandpass', f0: 650, f1: 1800, Q: 1.1, dur: 0.28, gain: 0.24 });
            this.playExplosion(0.36 + i * stepGap, true);
            break;

          case 'shuriken':
            // Razor-sharp metallic spinning discs
            this._tone(ctx, t, { type: 'triangle', f0: 2600 * detune, f1: 1100, dur: 0.06, gain: 0.14 });
            this._noise(ctx, t, { filterType: 'highpass', f0: 4200, dur: 0.05, gain: 0.14 });
            break;

          case 'bio':
            // Organic Tyranid spit-hiss + chitin click
            this._noise(ctx, t, { filterType: 'bandpass', f0: 1700 * detune, f1: 580, Q: 2.4, dur: 0.09, gain: 0.22 });
            this._tone(ctx, t, { type: 'triangle', f0: 340 * detune, f1: 120, dur: 0.07, gain: 0.16 });
            break;

          default:
            this._tone(ctx, t, { type: 'sine', f0: 195 * detune, f1: 50, dur: 0.12, gain: 0.30 });
            this._noise(ctx, t, { f0: 1400, f1: 420, dur: 0.08, gain: 0.22 });
        }
      }
    }

    playExplosion(delaySec = 0, heavy = false) {
      const ctx = this._ready();
      if (!ctx) return;
      const t = ctx.currentTime + Math.max(0, delaySec);
      const dur = heavy ? 0.56 : 0.38;
      this._tone(ctx, t, { type: 'sine', f0: heavy ? 115 : 135, f1: 26, dur, gain: heavy ? 0.44 : 0.34 });
      this._noise(ctx, t, { pink: true, filterType: 'lowpass', f0: heavy ? 950 : 1200, f1: 110, dur, gain: heavy ? 0.42 : 0.32 });
    }

    // ---------- 2. CHARGE RUSH SOUND EFFECT ----------
    playCharge(succeeded) {
      const ctx = this._ready();
      if (!ctx) return;
      const now = ctx.currentTime;

      if (succeeded) {
        // Warhorn brass swell + thundering sprint footsteps + melee clash clang!
        this._tone(ctx, now, { type: 'sawtooth', f0: 110, f1: 146.8, dur: 0.42, gain: 0.16, atk: 0.05, filterFreq: 520, filterFreqEnd: 1100 });
        this._tone(ctx, now, { type: 'sawtooth', f0: 164.8, f1: 220, dur: 0.42, gain: 0.12, atk: 0.06, filterFreq: 680, filterFreqEnd: 1350 });
        // 4 rapid running stomps
        for (let s = 0; s < 4; s++) {
          const st = now + s * 0.085;
          this._tone(ctx, st, { type: 'sine', f0: 95, f1: 38, dur: 0.08, gain: 0.24 });
          this._noise(ctx, st, { pink: true, filterType: 'lowpass', f0: 420, dur: 0.06, gain: 0.15 });
        }
        // Impact clash at contact!
        this._tone(ctx, now + 0.34, { type: 'sine', f0: 140, f1: 40, dur: 0.22, gain: 0.34 });
        this._noise(ctx, now + 0.34, { filterType: 'bandpass', f0: 1800, f1: 700, Q: 2.0, dur: 0.16, gain: 0.22 });
      } else {
        // Brief charge sprint -> dusty skid halt + low fail thud
        for (let s = 0; s < 2; s++) {
          this._tone(ctx, now + s * 0.09, { type: 'sine', f0: 90, f1: 42, dur: 0.08, gain: 0.20 });
        }
        this._noise(ctx, now + 0.18, { pink: true, filterType: 'bandpass', f0: 900, f1: 260, dur: 0.26, gain: 0.24 });
        this._tone(ctx, now + 0.22, { type: 'sawtooth', f0: 185, f1: 92, dur: 0.28, gain: 0.18, filterFreq: 480 });
      }
    }

    // ---------- 3. MELEE FIGHTING SOUND EFFECTS ----------
    playMelee(style, weaponCount) {
      const ctx = this._ready();
      if (!ctx) return;
      const now = ctx.currentTime;
      const st = String(style || 'powerblade');
      const swings = Math.min(3, Math.max(1, Number(weaponCount) || 1));

      for (let i = 0; i < swings; i++) {
        const t = now + i * 0.095 + Math.random() * 0.015;
        const det = 0.94 + Math.random() * 0.12;

        switch (st) {
          case 'chainsaw':
            // Roaring revving chainsword teeth + grinding metallic tear!
            this._tone(ctx, t, { type: 'sawtooth', f0: 78 * det, f1: 185 * det, dur: 0.18, gain: 0.24, filterFreq: 1100, filterFreqEnd: 2400 });
            this._tone(ctx, t + 0.14, { type: 'sawtooth', f0: 185 * det, f1: 95, dur: 0.16, gain: 0.20, filterFreq: 1800, filterFreqEnd: 600 });
            this._noise(ctx, t + 0.06, { filterType: 'bandpass', f0: 2400, f1: 1100, Q: 2.2, dur: 0.20, gain: 0.22 });
            break;

          case 'hammer':
            // Heavy whoosh -> colossal thunderous anvil crater slam!
            this._noise(ctx, t, { pink: true, filterType: 'bandpass', f0: 420, f1: 900, dur: 0.10, gain: 0.18 });
            this._tone(ctx, t + 0.09, { type: 'sine', f0: 135 * det, f1: 28, dur: 0.42, gain: 0.44 });
            this._tone(ctx, t + 0.09, { type: 'triangle', f0: 620 * det, f1: 140, dur: 0.20, gain: 0.24 });
            this._noise(ctx, t + 0.09, { pink: true, filterType: 'lowpass', f0: 1400, f1: 180, dur: 0.32, gain: 0.34 });
            break;

          case 'fist':
            // Power-field hum + bone-crushing heavy crunch punch!
            this._tone(ctx, t, { type: 'sine', f0: 260 * det, f1: 540, dur: 0.09, gain: 0.14 });
            this._tone(ctx, t + 0.07, { type: 'sine', f0: 165 * det, f1: 36, dur: 0.30, gain: 0.42 });
            this._noise(ctx, t + 0.07, { pink: true, filterType: 'bandpass', f0: 1100, f1: 240, dur: 0.22, gain: 0.30 });
            break;

          case 'scythe':
            // Deep sweeping reaper whoosh + haunting steel ring
            this._noise(ctx, t, { pink: true, filterType: 'bandpass', f0: 340, f1: 1600, Q: 1.5, dur: 0.28, gain: 0.28 });
            this._tone(ctx, t + 0.06, { type: 'sine', f0: 980 * det, f1: 520, dur: 0.32, gain: 0.16 });
            this._tone(ctx, t + 0.06, { type: 'triangle', f0: 1470 * det, f1: 780, dur: 0.24, gain: 0.12 });
            break;

          case 'claws':
            // Feral ripping slash + sharp beast swipe
            this._noise(ctx, t, { filterType: 'bandpass', f0: 2600 * det, f1: 680, Q: 1.6, dur: 0.15, gain: 0.28 });
            this._tone(ctx, t, { type: 'sawtooth', f0: 320 * det, f1: 95, dur: 0.14, gain: 0.18, filterFreq: 950 });
            break;

          case 'whip':
            // Sharp supersonic whip snap crack!
            this._noise(ctx, t, { filterType: 'highpass', f0: 2200, dur: 0.055, gain: 0.30 });
            this._tone(ctx, t, { type: 'sawtooth', f0: 2400 * det, f1: 360, dur: 0.10, gain: 0.20 });
            break;

          case 'bite':
            // Primal beast roar + bone-crunching twin jaw snap!
            this._tone(ctx, t, { type: 'sawtooth', f0: 115 * det, f1: 52, dur: 0.22, gain: 0.28, filterFreq: 540 });
            this._noise(ctx, t + 0.05, { filterType: 'bandpass', f0: 1650 * det, f1: 420, Q: 2.0, dur: 0.12, gain: 0.32 });
            this._tone(ctx, t + 0.06, { type: 'sine', f0: 185 * det, f1: 44, dur: 0.18, gain: 0.36 });
            break;

          case 'thrust':
            // Piercing supersonic spear/lance lunge whoosh + bright metallic strike!
            this._noise(ctx, t, { filterType: 'highpass', f0: 1900, dur: 0.11, gain: 0.24 });
            this._tone(ctx, t + 0.02, { type: 'triangle', f0: 1680 * det, f1: 620 * det, dur: 0.18, gain: 0.20 });
            this._tone(ctx, t + 0.04, { type: 'sine', f0: 2150 * det, f1: 1180 * det, dur: 0.16, gain: 0.14 });
            break;

          case 'ram':
            // Heavy armored crunching collision slam + engine growl
            this._tone(ctx, t, { type: 'sawtooth', f0: 88, f1: 42, dur: 0.34, gain: 0.26, filterFreq: 420 });
            this._tone(ctx, t + 0.05, { type: 'sine', f0: 120, f1: 30, dur: 0.36, gain: 0.42 });
            this._noise(ctx, t + 0.05, { pink: true, filterType: 'lowpass', f0: 1100, f1: 160, dur: 0.30, gain: 0.32 });
            break;

          case 'powerblade':
          default:
            // Energized power-sword whoosh + metallic clash ring!
            this._noise(ctx, t, { filterType: 'bandpass', f0: 1800, f1: 650, Q: 1.8, dur: 0.14, gain: 0.22 });
            this._tone(ctx, t + 0.03, { type: 'sine', f0: 1380 * det, f1: 880 * det, dur: 0.22, gain: 0.16 });
            this._tone(ctx, t + 0.03, { type: 'triangle', f0: 2120 * det, f1: 1320 * det, dur: 0.16, gain: 0.13 });
            break;
        }
      }
    }

    // ---------- 4. DICE ROLL, DEFLECT, DAMAGE HIT & UNIT DEATH SFX ----------
    playDiceRoll(diceCount = 4) {
      const ctx = this._ready();
      if (!ctx) return;
      const now = ctx.currentTime;
      const clicks = Math.min(5, Math.max(2, Math.round(diceCount * 0.6)));
      for (let i = 0; i < clicks; i++) {
        const t = now + i * (0.026 + Math.random() * 0.014);
        const f = 1400 + Math.random() * 900;
        this._tone(ctx, t, { type: 'triangle', f0: f, f1: f * 0.55, dur: 0.024, gain: 0.09 });
        this._noise(ctx, t, { filterType: 'bandpass', f0: 2800 + Math.random() * 1200, Q: 3.5, dur: 0.02, gain: 0.08 });
      }
    }

    playDeflect() {
      const ctx = this._ready();
      if (!ctx) return;
      const now = ctx.currentTime;
      // Crisp metallic armor ricochet "ping-tink!"
      this._tone(ctx, now, { type: 'sine', f0: 2450, f1: 1680, dur: 0.18, gain: 0.18 });
      this._tone(ctx, now + 0.02, { type: 'triangle', f0: 3680, f1: 2400, dur: 0.12, gain: 0.12 });
    }

    playDamageHit(damage, isDev) {
      const ctx = this._ready();
      if (!ctx) return;
      const now = ctx.currentTime;
      const heavy = damage >= 4;
      this._tone(ctx, now, { type: 'sine', f0: heavy ? 130 : 165, f1: 38, dur: heavy ? 0.24 : 0.16, gain: heavy ? 0.34 : 0.24 });
      this._noise(ctx, now, { pink: true, filterType: 'bandpass', f0: 1100, f1: 300, dur: 0.15, gain: 0.22 });
      if (isDev) {
        // Crystalline warp-shatter ping for [DEVASTATING WOUNDS]
        this._tone(ctx, now, { type: 'sine', f0: 1960, f1: 980, dur: 0.26, gain: 0.16 });
        this._tone(ctx, now + 0.04, { type: 'triangle', f0: 2640, f1: 1320, dur: 0.22, gain: 0.12 });
      }
    }

    /**
     * Plays faction- & unit-type-accurate dying SFX whenever 1+ models are slain!
     */
    playModelDeath(unit, slainCount = 1) {
      const ctx = this._ready();
      if (!ctx) return;
      const now = ctx.currentTime;
      const faction = String((unit && unit.faction) || '').toUpperCase();
      const kws = ((unit && unit.keywords) || []).map((k) => String(k).toUpperCase());
      const isVehicle = kws.includes('VEHICLE') || kws.includes('TITANIC') || kws.includes('WALKER');
      const isMonster = kws.includes('MONSTER') || kws.includes('DAEMON') || faction.includes('TYRANID');
      const isNecron = faction.includes('NECRON');
      const isOrk = faction.includes('ORK');

      const cascades = Math.min(4, Math.max(1, Number(slainCount) || 1));

      if (isVehicle) {
        // Massive vehicle / Knight / Dreadnought reactor detonation + collapsing metal groan!
        this.playExplosion(0.02, true);
        this._tone(ctx, now + 0.06, { type: 'sawtooth', f0: 195, f1: 42, dur: 0.52, gain: 0.22, filterFreq: 680, filterFreqEnd: 160 });
        this._noise(ctx, now + 0.14, { filterType: 'bandpass', f0: 1400, f1: 280, dur: 0.42, gain: 0.22 });
        return;
      }

      for (let i = 0; i < cascades; i++) {
        const t = now + i * 0.11;
        const det = 0.90 + Math.random() * 0.20;

        if (isMonster) {
          // Monstrous / Tyranid / Daemon dying shriek-roar descending + heavy collapse thud!
          this._tone(ctx, t, { type: 'sawtooth', f0: 420 * det, f1: 72, dur: 0.48, gain: 0.24, filterFreq: 1400, filterFreqEnd: 260 });
          this._tone(ctx, t + 0.04, { type: 'triangle', f0: 290 * det, f1: 58, dur: 0.44, gain: 0.20 });
          this._tone(ctx, t + 0.24, { type: 'sine', f0: 95, f1: 30, dur: 0.22, gain: 0.30 });
        } else if (isNecron) {
          // Eerie electronic Necron phase-out teleport power-down!
          this._tone(ctx, t, { type: 'sawtooth', f0: 920 * det, f1: 110, dur: 0.34, gain: 0.18, filterFreq: 1600, filterFreqEnd: 240 });
          this._tone(ctx, t, { type: 'sine', f0: 1380 * det, f1: 165, dur: 0.30, gain: 0.15 });
          this._noise(ctx, t + 0.05, { filterType: 'bandpass', f0: 2200, f1: 420, Q: 3.0, dur: 0.24, gain: 0.12 });
        } else if (isOrk) {
          // Gruff gravelly descending Ork dying groan + armored body thud!
          this._tone(ctx, t, { type: 'sawtooth', f0: 165 * det, f1: 68, dur: 0.28, gain: 0.22, filterFreq: 520, filterFreqEnd: 180 });
          this._tone(ctx, t + 0.12, { type: 'sine', f0: 105, f1: 38, dur: 0.16, gain: 0.26 });
          this._noise(ctx, t + 0.12, { pink: true, filterType: 'lowpass', f0: 480, dur: 0.14, gain: 0.18 });
        } else {
          // Visceral Space Marine / Infantry dying collapse + heavy armor thud!
          this._tone(ctx, t, { type: 'sawtooth', f0: 235 * det, f1: 86, dur: 0.24, gain: 0.18, filterFreq: 680, filterFreqEnd: 220 });
          this._tone(ctx, t + 0.09, { type: 'sine', f0: 115, f1: 40, dur: 0.18, gain: 0.26 });
          this._noise(ctx, t + 0.09, { pink: true, filterType: 'bandpass', f0: 760, f1: 220, dur: 0.16, gain: 0.20 });
        }
      }
    }

    /**
     * Dramatic echoing warhorn + deep battle drum when a unit is completely ELIMINATED!
     */
    playEliminated() {
      const ctx = this._ready();
      if (!ctx) return;
      const now = ctx.currentTime;
      // Deep battle drum boom
      this._tone(ctx, now, { type: 'sine', f0: 105, f1: 26, dur: 0.65, gain: 0.44 });
      this._noise(ctx, now, { pink: true, filterType: 'lowpass', f0: 520, f1: 90, dur: 0.55, gain: 0.30 });
      // Grimdark brass warhorn fifth chord (D3 + A3)
      this._tone(ctx, now + 0.08, { type: 'sawtooth', f0: 146.8, f1: 144.0, dur: 0.85, gain: 0.17, atk: 0.08, filterFreq: 720, filterFreqEnd: 380 });
      this._tone(ctx, now + 0.10, { type: 'sawtooth', f0: 220.0, f1: 216.0, dur: 0.82, gain: 0.13, atk: 0.09, filterFreq: 960, filterFreqEnd: 460 });
    }

    /**
     * Soft, respectful tournament chess-clock warning chimes (15-min, 5-min, and Time Up).
     */
    playClockWarning(level) {
      const ctx = this._ready();
      if (!ctx) return;
      const now = ctx.currentTime;
      if (level === 'expired') {
        // Clear resonant tournament bell gong (A4 -> E4 -> A3)
        this._tone(ctx, now, { type: 'sine', f0: 440, f1: 438, dur: 0.55, gain: 0.24 });
        this._tone(ctx, now + 0.22, { type: 'sine', f0: 329.6, f1: 328, dur: 0.55, gain: 0.22 });
        this._tone(ctx, now + 0.44, { type: 'triangle', f0: 220, f1: 218, dur: 0.90, gain: 0.26 });
      } else if (level === 'warn5') {
        // Urgent soft 3-tone chime (5:00 remaining)
        [659.25, 659.25, 880].forEach((f, i) => {
          this._tone(ctx, now + i * 0.17, { type: 'sine', f0: f, f1: f, dur: 0.18, gain: 0.18 });
        });
      } else {
        // Gentle 2-tone tournament reminder (15:00 remaining)
        this._tone(ctx, now, { type: 'sine', f0: 523.25, f1: 523.25, dur: 0.22, gain: 0.16 });
        this._tone(ctx, now + 0.22, { type: 'sine', f0: 659.25, f1: 659.25, dur: 0.28, gain: 0.16 });
      }
    }
  }

  return new SoundEngine();
}));
