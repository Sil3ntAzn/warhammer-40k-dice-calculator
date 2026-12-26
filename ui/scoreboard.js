/**
 * Warhammer 40,000 — 11th Edition Live Game-Day Tabletop Scoreboard
 * Phone-first CP, Primary/Secondary VP (50/40/10 = 100 max), 5-Round Phase Bar,
 * Chess-Clock Turn Timers, Battle-shock Unit Tracker & Match Report Export.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.W40K_SCOREBOARD = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  const STORAGE_KEY = 'w40k_11th_scoreboard_v1';
  const PRIMARY_CAP = 50;
  const SECONDARY_CAP = 40;
  const PAINTED_BONUS = 10;
  const MAX_TOTAL_VP = 100;

  const PHASES = [
    { id: 'command', label: '1. Command', short: 'Cmd', tip: 'Gain +1 CP each, test Battle-shock for Below Half-Strength units, score Primary (Rd 2+).' },
    { id: 'movement', label: '2. Movement', short: 'Move', tip: 'Normal Move, Advance, Fall Back, and Reinforcements / Deep Strike (Rd 2+).' },
    { id: 'shooting', label: '3. Shooting', short: 'Shoot', tip: 'Select eligible units to fire ranged weapons (Explosives 1 CP / Fire Overwatch 1 CP).' },
    { id: 'charge', label: '4. Charge', short: 'Charge', tip: 'Declare charges within 12", roll 2D6 (Crushing Impact / Tank Shock 1 CP).' },
    { id: 'fight', label: '5. Fight', short: 'Fight', tip: 'Fights First (Chargers) then alternating remaining combats (Counter-Offensive 2 CP).' }
  ];

  const QUICK_STRATS = [
    { name: 'Command Re-roll', cp: 1, icon: '🎲' },
    { name: 'Fire Overwatch', cp: 1, icon: '🔥' },
    { name: 'Explosives', cp: 1, icon: '💣' },
    { name: 'Crushing Impact', cp: 1, icon: '🚜' },
    { name: 'Insane Bravery', cp: 1, icon: '🛡️' },
    { name: 'Smokescreen', cp: 1, icon: '💨' },
    { name: 'Counter-Offensive', cp: 2, icon: '⚔️' }
  ];

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function createPlayerState(name, faction, detachment) {
    return {
      name: name || 'Player',
      faction: faction || 'Space Marines',
      detachment: detachment || 'Gladius Task Force',
      cp: 1,
      painted: true,
      rounds: [
        { primary: 0, secondary: 0 },
        { primary: 0, secondary: 0 },
        { primary: 0, secondary: 0 },
        { primary: 0, secondary: 0 },
        { primary: 0, secondary: 0 }
      ],
      battleShockedUnits: [],
      elapsedSec: 0
    };
  }

  function createDefaultGameState() {
    return {
      round: 1,
      phaseIdx: 0,
      activePlayer: 0, // 0 = Player 1, 1 = Player 2
      missionName: '11th Ed Matched Play · Strike Force (2,000 pts)',
      players: [
        createPlayerState('Player 1 (Attacker)', 'Space Marines', 'Gladius Task Force'),
        createPlayerState('Player 2 (Defender)', 'Orks', 'War Horde')
      ],
      log: []
    };
  }

  function computePlayerScore(player) {
    const rounds = Array.isArray(player && player.rounds) ? player.rounds : [];
    const rawPrimary = rounds.reduce((s, r) => s + Math.max(0, Number(r && r.primary) || 0), 0);
    const rawSecondary = rounds.reduce((s, r) => s + Math.max(0, Number(r && r.secondary) || 0), 0);
    const primary = Math.min(PRIMARY_CAP, rawPrimary);
    const secondary = Math.min(SECONDARY_CAP, rawSecondary);
    const painted = player && player.painted ? PAINTED_BONUS : 0;
    const total = Math.min(MAX_TOTAL_VP, primary + secondary + painted);
    return { rawPrimary, rawSecondary, primary, secondary, painted, total };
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
    const winner = s1.total > s2.total
      ? `${p1.name} Wins (+${s1.total - s2.total} VP)`
      : (s2.total > s1.total ? `${p2.name} Wins (+${s2.total - s1.total} VP)` : 'Draw');
    const lines = [
      `🏆 Warhammer 40,000 (11th Ed) — Match Scoreboard`,
      `${game.missionName || 'Matched Play'} · Round ${game.round}/5`,
      `Result: ${winner}`,
      '',
      `• ${p1.name} (${p1.faction}${p1.detachment ? ` — ${p1.detachment}` : ''}): ${s1.total} VP [Primary ${s1.primary}/50 · Secondary ${s1.secondary}/40 · Painted ${s1.painted}/10] · ${p1.cp} CP · Clock ${formatClock(p1.elapsedSec)}`,
      `• ${p2.name} (${p2.faction}${p2.detachment ? ` — ${p2.detachment}` : ''}): ${s2.total} VP [Primary ${s2.primary}/50 · Secondary ${s2.secondary}/40 · Painted ${s2.painted}/10] · ${p2.cp} CP · Clock ${formatClock(p2.elapsedSec)}`,
      '',
      'Round-by-Round (Primary / Secondary):',
      ...Array.from({ length: 5 }, (_, i) => {
        const r1 = p1.rounds[i] || { primary: 0, secondary: 0 };
        const r2 = p2.rounds[i] || { primary: 0, secondary: 0 };
        return `  Rd ${i + 1}: ${p1.name} ${r1.primary}/${r1.secondary}  |  ${p2.name} ${r2.primary}/${r2.secondary}`;
      })
    ];
    return lines.join('\n');
  }

  class ScoreboardController {
    constructor(opts) {
      this.container = opts.container;
      this.badgeEl = opts.badgeEl || null;
      this.getActiveBattleForgeArmy = opts.getActiveBattleForgeArmy || (() => null);
      this.getFactions = opts.getFactions || (() => ['Space Marines', 'Orks']);
      this.getFactionColor = opts.getFactionColor || (() => '#d4a64a');
      this.onToast = opts.onToast || (() => {});
      this.game = this._load();
      this.timerRunning = false;
      this._timerId = null;
      this._bindEvents();
      this.render();
    }

    _load() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return createDefaultGameState();
        const parsed = JSON.parse(raw);
        if (!parsed || !Array.isArray(parsed.players) || parsed.players.length !== 2) return createDefaultGameState();
        return parsed;
      } catch {
        return createDefaultGameState();
      }
    }

    _save() {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.game));
      } catch {
        // ignore storage quota errors
      }
    }

    _pushLog(msg) {
      const ph = PHASES[this.game.phaseIdx] || PHASES[0];
      const pName = (this.game.players[this.game.activePlayer] || {}).name || 'P1';
      this.game.log.unshift(`Rd ${this.game.round} · ${ph.short} (${pName}): ${msg}`);
      if (this.game.log.length > 40) this.game.log.length = 40;
    }

    _syncBadge() {
      if (!this.badgeEl) return;
      const s1 = computePlayerScore(this.game.players[0]);
      const s2 = computePlayerScore(this.game.players[1]);
      this.badgeEl.textContent = `Rd ${this.game.round} · ${s1.total}–${s2.total}`;
    }

    _toggleTimer() {
      if (this.timerRunning) {
        clearInterval(this._timerId);
        this._timerId = null;
        this.timerRunning = false;
        this._save();
        this.render();
      } else {
        this.timerRunning = true;
        this._timerId = setInterval(() => {
          const ap = this.game.players[this.game.activePlayer];
          if (ap) ap.elapsedSec = (Number(ap.elapsedSec) || 0) + 1;
          const el = this.container && this.container.querySelector(`[data-sb-clock="${this.game.activePlayer}"]`);
          if (el && ap) el.textContent = formatClock(ap.elapsedSec);
          if (ap && ap.elapsedSec % 5 === 0) this._save();
        }, 1000);
        this.render();
      }
    }

    _advancePhase() {
      if (this.game.phaseIdx < PHASES.length - 1) {
        this.game.phaseIdx += 1;
      } else if (this.game.activePlayer === 0) {
        this.game.activePlayer = 1;
        this.game.phaseIdx = 0;
        // Official 11th Ed Command Phase: Both players gain +1 CP at start of each Command Phase!
        this.game.players[0].cp += 1;
        this.game.players[1].cp += 1;
        this.game.players[1].battleShockedUnits = [];
        this._pushLog(`Player 2 Command Phase (+1 CP to both players)`);
      } else if (this.game.round < 5) {
        this.game.round += 1;
        this.game.activePlayer = 0;
        this.game.phaseIdx = 0;
        this.game.players[0].cp += 1;
        this.game.players[1].cp += 1;
        this.game.players[0].battleShockedUnits = [];
        this._pushLog(`Battle Round ${this.game.round} begins (+1 CP to both players)`);
      } else {
        this.onToast('🏆 Battle Round 5 Fight Phase complete — Final Score ready!');
        return;
      }
      this._save();
      this.render();
    }

    _bindEvents() {
      if (!this.container) return;

      this.container.addEventListener('click', (e) => {
        const g = this.game;

        const rdBtn = e.target.closest('[data-sb-round]');
        if (rdBtn) {
          g.round = Math.max(1, Math.min(5, parseInt(rdBtn.dataset.sbRound, 10) || 1));
          this._save();
          this.render();
          return;
        }
        const phBtn = e.target.closest('[data-sb-phase]');
        if (phBtn) {
          g.phaseIdx = Math.max(0, Math.min(PHASES.length - 1, parseInt(phBtn.dataset.sbPhase, 10) || 0));
          this._save();
          this.render();
          return;
        }
        const apBtn = e.target.closest('[data-sb-active-p]');
        if (apBtn) {
          g.activePlayer = parseInt(apBtn.dataset.sbActiveP, 10) === 1 ? 1 : 0;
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
        if (e.target.closest('#btnSbGainBothCp')) {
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
          const delta = parseInt(cpBtn.dataset.sbCp, 10) || 0;
          const p = g.players[pi];
          if (p) {
            p.cp = Math.max(0, Math.min(20, (Number(p.cp) || 0) + delta));
            this._pushLog(`${p.name} ${delta > 0 ? `+${delta}` : delta} CP (now ${p.cp} CP)`);
            this._save();
            this.render();
          }
          return;
        }
        const stBtn = e.target.closest('[data-sb-strat]');
        if (stBtn) {
          const pi = parseInt(stBtn.dataset.sbP, 10);
          const cost = parseInt(stBtn.dataset.sbCost, 10) || 1;
          const nm = stBtn.dataset.sbStrat;
          const p = g.players[pi];
          if (p) {
            if (p.cp < cost) {
              this.onToast(`⚠️ ${p.name} only has ${p.cp} CP (needs ${cost} CP for ${nm}).`);
              return;
            }
            p.cp -= cost;
            this._pushLog(`${p.name} used ${nm} (-${cost} CP → ${p.cp} left)`);
            this._save();
            this.render();
            this.onToast(`⚡ ${p.name}: ${nm} (-${cost} CP)`);
          }
          return;
        }
        const vpBtn = e.target.closest('[data-sb-vp]');
        if (vpBtn) {
          const pi = parseInt(vpBtn.dataset.sbP, 10);
          const ri = parseInt(vpBtn.dataset.sbRi, 10);
          const kind = vpBtn.dataset.sbKind;
          const delta = parseInt(vpBtn.dataset.sbVp, 10) || 0;
          const p = g.players[pi];
          if (p && p.rounds[ri]) {
            const maxRound = kind === 'primary' ? 15 : 20;
            p.rounds[ri][kind] = Math.max(0, Math.min(maxRound, (Number(p.rounds[ri][kind]) || 0) + delta));
            this._save();
            this.render();
          }
          return;
        }
        const paintBtn = e.target.closest('[data-sb-painted]');
        if (paintBtn) {
          const pi = parseInt(paintBtn.dataset.sbPainted, 10);
          if (g.players[pi]) {
            g.players[pi].painted = !g.players[pi].painted;
            this._save();
            this.render();
          }
          return;
        }
        const loadBfBtn = e.target.closest('[data-sb-load-bf]');
        if (loadBfBtn) {
          const pi = parseInt(loadBfBtn.dataset.sbLoadBf, 10);
          const info = this.getActiveBattleForgeArmy();
          if (!info) {
            this.onToast('Build an army in 🛡️ Army Builder first to load it here!');
            return;
          }
          const p = g.players[pi];
          if (p) {
            p.name = info.name || p.name;
            p.faction = info.faction || p.faction;
            p.detachment = info.detachment || '';
            this._pushLog(`Loaded "${p.name}" (${p.faction}) into Player ${pi + 1}`);
            this._save();
            this.render();
            this.onToast(`🛡️ Loaded "${p.name}" into Player ${pi + 1}!`);
          }
          return;
        }
        const addBsBtn = e.target.closest('[data-sb-add-bs]');
        if (addBsBtn) {
          const pi = parseInt(addBsBtn.dataset.sbAddBs, 10);
          const inp = this.container.querySelector(`#inpSbBs${pi}`);
          const val = inp ? inp.value.trim() : '';
          if (val && g.players[pi]) {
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
          const idx = parseInt(rmBsBtn.dataset.sbRmBs, 10);
          if (g.players[pi] && Array.isArray(g.players[pi].battleShockedUnits)) {
            g.players[pi].battleShockedUnits.splice(idx, 1);
            this._save();
            this.render();
          }
          return;
        }
        if (e.target.closest('#btnSbCopyReport')) {
          const txt = formatMatchReportText(g);
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(txt).then(() => this.onToast('📋 Copied 40K Match Report to clipboard!')).catch(() => {});
          } else {
            this.onToast('Match report generated.');
          }
          return;
        }
        if (e.target.closest('#btnSbResetGame')) {
          if (this.timerRunning) this._toggleTimer();
          this.game = createDefaultGameState();
          this._save();
          this.render();
          this.onToast('↺ Started a fresh 5-Round 11th Edition Game!');
        }
      });

      this.container.addEventListener('change', (e) => {
        const g = this.game;
        if (e.target.id === 'inpSbMission') {
          g.missionName = e.target.value;
          this._save();
          return;
        }
        const fSel = e.target.closest('[data-sb-faction]');
        if (fSel) {
          const pi = parseInt(fSel.dataset.sbFaction, 10);
          if (g.players[pi]) {
            g.players[pi].faction = fSel.value;
            this._save();
            this.render();
          }
          return;
        }
        const nInp = e.target.closest('[data-sb-pname]');
        if (nInp) {
          const pi = parseInt(nInp.dataset.sbPname, 10);
          if (g.players[pi]) {
            g.players[pi].name = nInp.value.trim() || `Player ${pi + 1}`;
            this._save();
          }
          return;
        }
        const dInp = e.target.closest('[data-sb-det]');
        if (dInp) {
          const pi = parseInt(dInp.dataset.sbDet, 10);
          if (g.players[pi]) {
            g.players[pi].detachment = dInp.value.trim();
            this._save();
          }
        }
      });
    }

    render() {
      if (!this.container) return;
      const g = this.game;
      const s0 = computePlayerScore(g.players[0]);
      const s1 = computePlayerScore(g.players[1]);
      const curPhase = PHASES[g.phaseIdx] || PHASES[0];
      const factions = this.getFactions();
      this._syncBadge();

      const renderPlayerCard = (p, pi, sc, oppSc) => {
        const isActive = g.activePlayer === pi;
        const isLeading = sc.total > oppSc.total;
        const fCol = this.getFactionColor(p.faction);
        return `
          <article class="sb-player-card ${isActive ? 'is-turn' : ''}" style="--sb-col:${fCol};">
            <div class="sb-card-top">
              <div class="sb-player-id">
                <input type="text" class="sb-name-inp" data-sb-pname="${pi}" value="${esc(p.name)}" aria-label="Player ${pi + 1} Name" />
                <div class="sb-fac-row">
                  <select data-sb-faction="${pi}" aria-label="Player ${pi + 1} Faction">
                    ${factions.map((f) => `<option value="${esc(f)}" ${f === p.faction ? 'selected' : ''}>${esc(f)}</option>`).join('')}
                  </select>
                  <input type="text" class="sb-det-inp" data-sb-det="${pi}" value="${esc(p.detachment || '')}" placeholder="Detachment…" aria-label="Player ${pi + 1} Detachment" />
                  <button type="button" class="btn btn-xs" data-sb-load-bf="${pi}" title="Fill from your active Battle Forge army">🛡️ Load Army</button>
                </div>
              </div>
              <div class="sb-total-box ${isLeading ? 'leading' : ''}">
                <div class="sb-total-num">${sc.total}</div>
                <div class="sb-total-lbl">TOTAL VP</div>
              </div>
            </div>

            <div class="sb-status-strip">
              <button type="button" class="btn btn-xs ${isActive ? 'btn-primary' : ''}" data-sb-active-p="${pi}">
                ${isActive ? '⚔️ Active Turn' : 'Set Active Turn'}
              </button>
              <span class="sb-clock-pill" title="Player turn chess clock">⏱ <strong data-sb-clock="${pi}">${formatClock(p.elapsedSec)}</strong></span>
              <div class="sb-cp-box">
                <span class="sb-cp-lbl">CP</span>
                <button type="button" class="btn btn-xs" data-sb-p="${pi}" data-sb-cp="-1">−</button>
                <strong class="sb-cp-val">${p.cp}</strong>
                <button type="button" class="btn btn-xs btn-primary" data-sb-p="${pi}" data-sb-cp="1">+</button>
              </div>
              <button type="button" class="toggle-chip ${p.painted ? 'on' : ''}" data-sb-painted="${pi}" style="padding:3px 8px;font-size:11px;">
                <span class="dot"></span> 🎨 Painted (+10)
              </button>
            </div>

            <!-- Quick Core Stratagem Spend Strip -->
            <div class="sb-strat-strip">
              <span class="sb-mini-lbl">Quick Spend CP:</span>
              ${QUICK_STRATS.map((st) => `
                <button type="button" class="sb-strat-btn" data-sb-p="${pi}" data-sb-strat="${esc(st.name)}" data-sb-cost="${st.cp}" title="Spend ${st.cp} CP on ${esc(st.name)}">
                  ${st.icon} ${esc(st.name)} <b>${st.cp}CP</b>
                </button>
              `).join('')}
            </div>

            <!-- Round-by-Round Primary (max 50) & Secondary (max 40) Grid -->
            <div class="sb-vp-table-wrap">
              <table class="sb-vp-table">
                <thead>
                  <tr>
                    <th>Rd</th>
                    <th>Primary (Max 50: <b>${sc.primary}</b>/50)</th>
                    <th>Secondary (Max 40: <b>${sc.secondary}</b>/40)</th>
                    <th>Rd Tot</th>
                  </tr>
                </thead>
                <tbody>
                  ${p.rounds.map((r, ri) => {
                    const isCur = (ri + 1) === g.round;
                    const rdSum = (Number(r.primary) || 0) + (Number(r.secondary) || 0);
                    return `
                      <tr class="${isCur ? 'cur-round' : ''}">
                        <td><strong>R${ri + 1}</strong></td>
                        <td>
                          <div class="sb-vp-step">
                            <button type="button" data-sb-p="${pi}" data-sb-ri="${ri}" data-sb-kind="primary" data-sb-vp="-5">−5</button>
                            <button type="button" data-sb-p="${pi}" data-sb-ri="${ri}" data-sb-kind="primary" data-sb-vp="-1">−</button>
                            <span>${r.primary}</span>
                            <button type="button" data-sb-p="${pi}" data-sb-ri="${ri}" data-sb-kind="primary" data-sb-vp="1">+</button>
                            <button type="button" data-sb-p="${pi}" data-sb-ri="${ri}" data-sb-kind="primary" data-sb-vp="5">+5</button>
                          </div>
                        </td>
                        <td>
                          <div class="sb-vp-step">
                            <button type="button" data-sb-p="${pi}" data-sb-ri="${ri}" data-sb-kind="secondary" data-sb-vp="-3">−3</button>
                            <button type="button" data-sb-p="${pi}" data-sb-ri="${ri}" data-sb-kind="secondary" data-sb-vp="-1">−</button>
                            <span>${r.secondary}</span>
                            <button type="button" data-sb-p="${pi}" data-sb-ri="${ri}" data-sb-kind="secondary" data-sb-vp="1">+</button>
                            <button type="button" data-sb-p="${pi}" data-sb-ri="${ri}" data-sb-kind="secondary" data-sb-vp="3">+3</button>
                          </div>
                        </td>
                        <td class="mono"><strong>${rdSum}</strong></td>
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

      this.container.innerHTML = `
        <section class="card sb-shell imperial-slate">
          <div class="sb-header">
            <div class="sb-head-left">
              <h2 class="card-title" style="margin:0;">🏆 Live Game-Day Tabletop Scoreboard <span class="edition-pill">11th Ed</span></h2>
              <input type="text" id="inpSbMission" class="sb-mission-inp" value="${esc(g.missionName || '')}" aria-label="Mission Name" />
            </div>
            <div class="sb-head-actions">
              <button type="button" id="btnSbToggleClock" class="btn btn-sm ${this.timerRunning ? 'btn-primary' : ''}">
                ${this.timerRunning ? '⏸ Pause Clock' : '⏱ Start Clock'}
              </button>
              <button type="button" id="btnSbGainBothCp" class="btn btn-sm" title="Grant +1 Command Point to both players (Command Phase)">⚡ +1 CP Both</button>
              <button type="button" id="btnSbCopyReport" class="btn btn-sm">📋 Copy Report</button>
              <button type="button" id="btnSbResetGame" class="btn btn-sm bf-rm-btn">↺ New Game</button>
            </div>
          </div>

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
            <strong>${esc(g.players[g.activePlayer].name)} · Round ${g.round} · ${esc(curPhase.label)} Phase:</strong> ${esc(curPhase.tip)}
          </div>

          <!-- Player 1 vs Player 2 Scoreboard Grid -->
          <div class="sb-players-grid">
            ${renderPlayerCard(g.players[0], 0, s0, s1)}
            ${renderPlayerCard(g.players[1], 1, s1, s0)}
          </div>

          <!-- Compact Match Log -->
          ${(g.log || []).length ? `
            <details class="w40k-drawer" style="margin-top:10px;">
              <summary><span>📜 Live Match CP &amp; Turn Log (${g.log.length})</span><span class="w40k-drawer-meta">Expand ▾</span></summary>
              <div class="sb-log-list">${g.log.map((ln) => `<div class="sb-log-row">${esc(ln)}</div>`).join('')}</div>
            </details>
          ` : ''}
        </section>
      `;
    }
  }

  return {
    ScoreboardController,
    PRIMARY_CAP,
    SECONDARY_CAP,
    PAINTED_BONUS,
    MAX_TOTAL_VP,
    PHASES,
    QUICK_STRATS,
    createPlayerState,
    createDefaultGameState,
    computePlayerScore,
    formatClock,
    formatMatchReportText
  };
}));
