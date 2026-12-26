/**
 * Warhammer 40,000 — 11th Edition Live Game-Day Tabletop Scoreboard (v2.1.0)
 * Phone-first CP, Primary/Secondary VP (50/40/10 = 100 max), Official Primary Missions,
 * Tactical & Fixed Secondary Card Deck (Draw / Score / Discard for +1 CP),
 * 5-Round Phase Bar, Chess-Clock Turn Timers, Battle-shock Tracker, Undo & Match Report.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.W40K_SCOREBOARD = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {

  const STORAGE_KEY = 'w40k_11th_scoreboard_v1';
  const HISTORY_STORAGE_KEY = 'w40k_11th_match_history_v1';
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

  const PRIMARY_MISSIONS = [
    { id: 'take-and-hold', name: 'Take and Hold', summary: 'Rd 2–5 Command Phase: 5 VP per objective controlled (max 15 VP/round).' },
    { id: 'linchpin', name: 'Linchpin', summary: 'Control Home objective for bonus VP; 3–5 VP per other objective controlled (max 15 VP/round).' },
    { id: 'scorched-earth', name: 'Scorched Earth', summary: 'Hold objectives (5 VP each, max 10) + Raze/Burn No Man\'s Land or Enemy objectives for bonus VP.' },
    { id: 'terraform', name: 'Terraform', summary: 'Hold objectives (4 VP each, max 12) + Terraformed objectives score extra VP every round.' },
    { id: 'purge-the-foe', name: 'Purge the Foe', summary: '4 VP kill 1+ enemy unit, 4 VP kill more than opponent, 4 VP hold 1+, 4 VP hold more.' },
    { id: 'supply-drop', name: 'Supply Drop', summary: 'No Man\'s Land objectives vanish in Rd 4 & 5; final remaining objective is worth up to 15 VP!' },
    { id: 'burden-of-trust', name: 'Burden of Trust', summary: '4 VP per objective held + guard objectives with a unit at end of turn for +2 VP each.' },
    { id: 'hidden-supplies', name: 'Hidden Supplies', summary: 'Extra center objective in No Man\'s Land; 5 VP for 1+, 5 VP for 2+, 5 VP for more than opponent.' }
  ];

  const SECONDARY_DECK = [
    { id: 'assassination', name: 'Assassination', fixedOk: true, vpLow: 4, vpHigh: 5, hint: 'Destroy enemy CHARACTER models (4 VP each / 5 VP Tactical).' },
    { id: 'bring-it-down', name: 'Bring It Down', fixedOk: true, vpLow: 2, vpHigh: 4, hint: 'Destroy enemy MONSTER or VEHICLE units (2–6 VP by Wounds).' },
    { id: 'behind-enemy-lines', name: 'Behind Enemy Lines', fixedOk: true, vpLow: 3, vpHigh: 4, hint: '1 unit (3 VP) or 2+ units (4 VP) wholly within opponent\'s Deployment Zone.' },
    { id: 'cleanse', name: 'Cleanse', fixedOk: true, vpLow: 2, vpHigh: 4, hint: 'Complete Cleanse Action on 1 (2 VP) or 2+ (4 VP) No Man\'s Land / Enemy objectives.' },
    { id: 'engage-all-fronts', name: 'Engage on All Fronts', fixedOk: true, vpLow: 2, vpHigh: 4, hint: 'Units wholly within 3 (2 VP) or 4 (4 VP) table quarters >6" from center.' },
    { id: 'establish-locus', name: 'Establish Locus', fixedOk: true, vpLow: 2, vpHigh: 4, hint: 'Complete Action at table center (2 VP) or enemy Deployment Zone (4 VP).' },
    { id: 'recover-assets', name: 'Recover Assets', fixedOk: true, vpLow: 3, vpHigh: 6, hint: '2 units (3 VP) or 3 units (6 VP) complete Recover Assets in separate areas.' },
    { id: 'cull-the-horde', name: 'Cull the Horde', fixedOk: true, vpLow: 5, vpHigh: 5, hint: 'Destroy an enemy INFANTRY unit with Starting Strength 20+ (or 25+ Wounds).' },
    { id: 'extend-battle-lines', name: 'Extend Battle Lines', fixedOk: false, vpLow: 2, vpHigh: 5, hint: 'Control Home + 1 No Man\'s Land objective (5 VP), or 1 NML alone (2 VP).' },
    { id: 'no-prisoners', name: 'No Prisoners', fixedOk: false, vpLow: 2, vpHigh: 5, hint: '2 VP per enemy unit destroyed this turn (max 5 VP).' },
    { id: 'sabotage', name: 'Sabotage', fixedOk: false, vpLow: 3, vpHigh: 6, hint: 'Complete Action inside terrain outside your DZ (3 VP; 6 VP in enemy DZ).' },
    { id: 'defend-stronghold', name: 'Defend Stronghold', fixedOk: false, vpLow: 3, vpHigh: 3, hint: 'Control one or more objectives in your own Deployment Zone.' },
    { id: 'storm-hostile', name: 'Storm Hostile Objective', fixedOk: false, vpLow: 4, vpHigh: 4, hint: 'Capture an objective your opponent controlled at the start of the turn.' },
    { id: 'area-denial', name: 'Area Denial', fixedOk: false, vpLow: 2, vpHigh: 5, hint: 'Unit within 3" of center with no enemies within 3" (2 VP) or 6" (5 VP).' },
    { id: 'tempting-target', name: 'Tempting Target', fixedOk: false, vpLow: 5, vpHigh: 5, hint: 'Opponent picks a NML objective; control it at end of turn for 5 VP.' },
    { id: 'overwhelming-force', name: 'Overwhelming Force', fixedOk: false, vpLow: 3, vpHigh: 5, hint: '3 VP per enemy unit destroyed that started the turn in range of an objective (max 5).' }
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
      secondaryMode: 'tactical', // 'tactical' | 'fixed'
      activeSecondaries: [], // array of SECONDARY_DECK ids (max 2)
      usedSecondaries: [], // already drawn/scored tactical card ids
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

  function normalizePlayer(p, idx) {
    const def = createPlayerState(`Player ${idx + 1}`, idx === 0 ? 'Space Marines' : 'Orks', idx === 0 ? 'Gladius Task Force' : 'War Horde');
    const merged = { ...def, ...(p || {}) };
    if (merged.secondaryMode !== 'fixed') merged.secondaryMode = 'tactical';
    if (!Array.isArray(merged.activeSecondaries)) merged.activeSecondaries = [];
    if (!Array.isArray(merged.usedSecondaries)) merged.usedSecondaries = [];
    if (!Array.isArray(merged.battleShockedUnits)) merged.battleShockedUnits = [];
    if (!Array.isArray(merged.rounds) || merged.rounds.length !== 5) merged.rounds = def.rounds;
    return merged;
  }

  function createDefaultGameState() {
    return {
      round: 1,
      phaseIdx: 0,
      activePlayer: 0,
      primaryMissionId: 'take-and-hold',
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
    const pm = PRIMARY_MISSIONS.find((m) => m.id === game.primaryMissionId);
    const winner = s1.total > s2.total
      ? `${p1.name} Wins (+${s1.total - s2.total} VP)`
      : (s2.total > s1.total ? `${p2.name} Wins (+${s2.total - s1.total} VP)` : 'Draw');
    const lines = [
      `🏆 Warhammer 40,000 (11th Ed) — Match Scoreboard`,
      `${game.missionName || 'Matched Play'}${pm ? ` · Primary: ${pm.name}` : ''} · Round ${game.round}/5`,
      `Result: ${winner}`,
      '',
      `• ${p1.name} (${p1.faction}${p1.detachment ? ` — ${p1.detachment}` : ''}): ${s1.total} VP [Primary ${s1.primary}/50 · Secondary ${s1.secondary}/40 (${p1.secondaryMode === 'fixed' ? 'Fixed' : 'Tactical'}) · Painted ${s1.painted}/10] · ${p1.cp} CP · Clock ${formatClock(p1.elapsedSec)}`,
      `• ${p2.name} (${p2.faction}${p2.detachment ? ` — ${p2.detachment}` : ''}): ${s2.total} VP [Primary ${s2.primary}/50 · Secondary ${s2.secondary}/40 (${p2.secondaryMode === 'fixed' ? 'Fixed' : 'Tactical'}) · Painted ${s2.painted}/10] · ${p2.cp} CP · Clock ${formatClock(p2.elapsedSec)}`,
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

  class ScoreboardController {
    constructor(opts) {
      this.container = opts.container;
      this.badgeEl = opts.badgeEl || null;
      this.getActiveBattleForgeArmy = opts.getActiveBattleForgeArmy || (() => null);
      this.getArmyTokens = opts.getArmyTokens || (() => []);
      this.getArmyWeapons = opts.getArmyWeapons || (() => []);
      this.getFactions = opts.getFactions || (() => ['Space Marines', 'Orks']);
      this.getFactionColor = opts.getFactionColor || (() => '#d4a64a');
      this.onToast = opts.onToast || (() => {});
      this.game = this._load();
      this.history = this._loadHistory();
      this.subView = 'score'; // 'score' | 'map' | 'roller' | 'history'
      this.mapCtrl = null;
      this.rollerCtrl = null;
      this._undoStack = [];
      this.timerRunning = false;
      this._timerId = null;
      this._bindEvents();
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

    _saveHistory() {
      try { localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(this.history)); } catch { /* ignore */ }
    }

    _saveCurrentMatchToHistory() {
      const g = this.game;
      const p1 = g.players[0];
      const p2 = g.players[1];
      const s1 = computePlayerScore(p1);
      const s2 = computePlayerScore(p2);
      const pm = PRIMARY_MISSIONS.find((m) => m.id === g.primaryMissionId);
      const rec = {
        id: `m-${Date.now()}`,
        date: new Date().toISOString().slice(0, 10),
        mission: pm ? pm.name : (g.missionName || 'Matched Play'),
        round: g.round,
        p1Name: p1.name,
        p1Faction: p1.faction,
        p1Detachment: p1.detachment || '',
        p1Primary: s1.primary,
        p1Secondary: s1.secondary,
        p1Total: s1.total,
        p2Name: p2.name,
        p2Faction: p2.faction,
        p2Detachment: p2.detachment || '',
        p2Primary: s2.primary,
        p2Secondary: s2.secondary,
        p2Total: s2.total
      };
      this.history.unshift(rec);
      if (this.history.length > 200) this.history.length = 200;
      this._saveHistory();
      this.render();
      this.onToast(`💾 Saved match to Career History: ${p1.faction} ${s1.total} – ${s2.total} ${p2.faction}!`);
    }

    _pushUndo() {
      this._undoStack.push(JSON.parse(JSON.stringify(this.game)));
      if (this._undoStack.length > 15) this._undoStack.shift();
    }

    _undo() {
      if (!this._undoStack.length) {
        this.onToast('Nothing to undo yet.');
        return;
      }
      this.game = this._undoStack.pop();
      this._save();
      this.render();
      this.onToast('↶ Undid last Scoreboard action.');
    }

    _load() {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return createDefaultGameState();
        const parsed = JSON.parse(raw);
        if (!parsed || !Array.isArray(parsed.players) || parsed.players.length !== 2) return createDefaultGameState();
        return {
          ...createDefaultGameState(),
          ...parsed,
          players: [normalizePlayer(parsed.players[0], 0), normalizePlayer(parsed.players[1], 1)]
        };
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
      if (this.game.log.length > 50) this.game.log.length = 50;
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
      this._pushUndo();
      if (this.game.phaseIdx < PHASES.length - 1) {
        this.game.phaseIdx += 1;
      } else if (this.game.activePlayer === 0) {
        this.game.activePlayer = 1;
        this.game.phaseIdx = 0;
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
        this._undoStack.pop();
        this.onToast('🏆 Battle Round 5 Fight Phase complete — Final Score ready!');
        return;
      }
      this._save();
      this.render();
    }

    _drawTacticalCard(pi) {
      const p = this.game.players[pi];
      if (!p) return;
      if (p.activeSecondaries.length >= 2) {
        this.onToast(`🃏 ${p.name} already has 2 active Tactical Secondaries (Score or Discard one first).`);
        return;
      }
      const blocked = new Set([...p.activeSecondaries, ...p.usedSecondaries]);
      let pool = SECONDARY_DECK.filter((c) => !blocked.has(c.id));
      if (!pool.length) {
        p.usedSecondaries = [];
        pool = SECONDARY_DECK.filter((c) => !p.activeSecondaries.includes(c.id));
      }
      if (!pool.length) return;
      this._pushUndo();
      const picked = pool[Math.floor(Math.random() * pool.length)];
      p.activeSecondaries.push(picked.id);
      this._pushLog(`${p.name} drew Tactical Secondary: ${picked.name}`);
      this._save();
      this.render();
      this.onToast(`🃏 ${p.name} drew "${picked.name}"!`);
    }

    _scoreSecondaryCard(pi, cardId, vp) {
      const p = this.game.players[pi];
      const card = SECONDARY_DECK.find((c) => c.id === cardId);
      if (!p || !card) return;
      const ri = Math.max(0, Math.min(4, (this.game.round || 1) - 1));
      this._pushUndo();
      p.rounds[ri].secondary = Math.min(20, (Number(p.rounds[ri].secondary) || 0) + vp);
      if (p.secondaryMode === 'tactical') {
        p.activeSecondaries = p.activeSecondaries.filter((id) => id !== cardId);
        if (!p.usedSecondaries.includes(cardId)) p.usedSecondaries.push(cardId);
      }
      this._pushLog(`${p.name} scored ${card.name} (+${vp} Secondary VP in Rd ${ri + 1})`);
      this._save();
      this.render();
      this.onToast(`✓ ${p.name} scored "${card.name}" (+${vp} VP)!`);
    }

    _discardSecondaryForCp(pi, cardId, gainCp) {
      const p = this.game.players[pi];
      const card = SECONDARY_DECK.find((c) => c.id === cardId);
      if (!p || !card) return;
      this._pushUndo();
      p.activeSecondaries = p.activeSecondaries.filter((id) => id !== cardId);
      if (!p.usedSecondaries.includes(cardId)) p.usedSecondaries.push(cardId);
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

    _bindEvents() {
      if (!this.container) return;

      this.container.addEventListener('click', (e) => {
        const g = this.game;

        const svBtn = e.target.closest('[data-sb-subview]');
        if (svBtn) {
          this.subView = svBtn.dataset.sbSubview;
          this.render();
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
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(json).then(() => this.onToast('📋 Copied Match History JSON to clipboard!')).catch(() => {});
          }
          return;
        }
        if (e.target.closest('#btnSbUndo')) {
          this._undo();
          return;
        }
        const rdBtn = e.target.closest('[data-sb-round]');
        if (rdBtn) {
          this._pushUndo();
          g.round = Math.max(1, Math.min(5, parseInt(rdBtn.dataset.sbRound, 10) || 1));
          this._save();
          this.render();
          return;
        }
        const phBtn = e.target.closest('[data-sb-phase]');
        if (phBtn) {
          this._pushUndo();
          g.phaseIdx = Math.max(0, Math.min(PHASES.length - 1, parseInt(phBtn.dataset.sbPhase, 10) || 0));
          this._save();
          this.render();
          return;
        }
        const apBtn = e.target.closest('[data-sb-active-p]');
        if (apBtn) {
          this._pushUndo();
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
          const ri = parseInt(vpBtn.dataset.sbRi, 10);
          const kind = vpBtn.dataset.sbKind;
          const delta = parseInt(vpBtn.dataset.sbVp, 10) || 0;
          const p = g.players[pi];
          if (p && p.rounds[ri]) {
            this._pushUndo();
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
            this._pushUndo();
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
            this._pushUndo();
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
          const idx = parseInt(rmBsBtn.dataset.sbRmBs, 10);
          if (g.players[pi] && Array.isArray(g.players[pi].battleShockedUnits)) {
            this._pushUndo();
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
          this._pushUndo();
          if (this.timerRunning) this._toggleTimer();
          this.game = createDefaultGameState();
          this._save();
          this.render();
          this.onToast('↺ Started a fresh 5-Round 11th Edition Game!');
        }
      });

      this.container.addEventListener('change', (e) => {
        const g = this.game;
        if (e.target.id === 'selSbPrimaryMission') {
          this._pushUndo();
          g.primaryMissionId = e.target.value;
          this._save();
          this.render();
          return;
        }
        if (e.target.id === 'inpSbMission') {
          g.missionName = e.target.value;
          this._save();
          return;
        }
        const addFixedSel = e.target.closest('[data-sb-add-fixed]');
        if (addFixedSel) {
          const pi = parseInt(addFixedSel.dataset.sbAddFixed, 10);
          const cid = addFixedSel.value;
          const p = g.players[pi];
          if (p && cid && !p.activeSecondaries.includes(cid) && p.activeSecondaries.length < 2) {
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
      const curMission = PRIMARY_MISSIONS.find((m) => m.id === g.primaryMissionId) || PRIMARY_MISSIONS[0];
      const factions = this.getFactions();
      this._syncBadge();

      const renderSecondaryDeckBox = (p, pi) => {
        const isFixed = p.secondaryMode === 'fixed';
        const cards = (p.activeSecondaries || []).map((id) => SECONDARY_DECK.find((c) => c.id === id)).filter(Boolean);
        const fixedChoices = SECONDARY_DECK.filter((c) => c.fixedOk && !p.activeSecondaries.includes(c.id));
        return `
          <div class="sb-sec-deck">
            <div class="sb-sec-head">
              <span class="sb-mini-lbl">🃏 Secondary Mission Deck</span>
              <div class="sb-sec-mode-group">
                <button type="button" class="preset-pill ${!isFixed ? 'active-pill' : ''}" data-sb-p="${pi}" data-sb-sec-mode="tactical">Tactical</button>
                <button type="button" class="preset-pill ${isFixed ? 'active-pill' : ''}" data-sb-p="${pi}" data-sb-sec-mode="fixed">Fixed</button>
              </div>
              ${!isFixed
                ? `<button type="button" class="btn btn-xs btn-primary" data-sb-draw-sec="${pi}" ${cards.length >= 2 ? 'disabled' : ''}>🃏 Draw Card (${cards.length}/2)</button>`
                : (cards.length < 2
                  ? `<select class="sb-fixed-sel" data-sb-add-fixed="${pi}" aria-label="Pick Fixed Secondary">
                       <option value="">＋ Pick Fixed Secondary (${cards.length}/2)…</option>
                       ${fixedChoices.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${c.vpLow}${c.vpHigh !== c.vpLow ? `–${c.vpHigh}` : ''} VP)</option>`).join('')}
                     </select>`
                  : `<span class="sb-mini-lbl" style="color:var(--success);">2/2 Fixed Locked</span>`)}
            </div>
            ${cards.length ? `
              <div class="sb-sec-cards">
                ${cards.map((c) => `
                  <div class="sb-sec-card">
                    <div class="sb-sec-card-top">
                      <strong>${esc(c.name)}</strong>
                      <div class="sb-sec-card-btns">
                        <button type="button" class="btn btn-xs btn-primary" data-sb-p="${pi}" data-sb-score-sec="${esc(c.id)}" data-sb-vp-val="${c.vpLow}">✓ +${c.vpLow} VP</button>
                        ${c.vpHigh !== c.vpLow ? `<button type="button" class="btn btn-xs btn-primary" data-sb-p="${pi}" data-sb-score-sec="${esc(c.id)}" data-sb-vp-val="${c.vpHigh}">✓ +${c.vpHigh} VP</button>` : ''}
                        ${!isFixed
                          ? `<button type="button" class="btn btn-xs" data-sb-p="${pi}" data-sb-disc-sec="${esc(c.id)}" data-sb-gain-cp="1" title="Discard at end of turn for +1 CP">♻ +1 CP</button>`
                          : `<button type="button" class="btn btn-xs" data-sb-p="${pi}" data-sb-disc-sec="${esc(c.id)}" data-sb-gain-cp="0" title="Remove Fixed card">✕</button>`}
                      </div>
                    </div>
                    <div class="sb-sec-card-hint">${esc(c.hint)}</div>
                  </div>
                `).join('')}
              </div>
            ` : `<div class="sb-sec-empty">${isFixed ? 'Select up to 2 Fixed Secondary missions above to track all game.' : 'Tap <strong>Draw Card</strong> to draw up to 2 Tactical Secondary cards (score into Rd ' + g.round + ' or discard for +1 CP).'}</div>`}
          </div>
        `;
      };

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

            <!-- Tactical / Fixed Secondary Mission Deck -->
            ${renderSecondaryDeckBox(p, pi)}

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

      const renderHistoryHTML = () => {
        const st = computeMatchHistoryStats(this.history);
        if (!st.total) {
          return `
            <div class="sb-hist-empty">
              <strong>📈 No saved games yet!</strong>
              <p>Track a live match on the <strong>📊 Live Match</strong> tab and click <strong>💾 Save Match</strong> to build your personal 40K Win Rate, Faction/Detachment stats &amp; Opponent Matchup History (100% offline).</p>
            </div>
          `;
        }
        return `
          <div class="sb-hist-wrap">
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

            <div class="bench-table-wrap">
              <table class="bench-table">
                <thead>
                  <tr><th>Date</th><th>Mission</th><th>Your Army</th><th>Opponent</th><th>Score</th><th>Result</th><th></th></tr>
                </thead>
                <tbody>
                  ${this.history.map((m) => {
                    const out = m.p1Total > m.p2Total ? 'WIN' : (m.p1Total < m.p2Total ? 'LOSS' : 'DRAW');
                    const cls = out === 'WIN' ? 'great' : (out === 'DRAW' ? 'ok' : 'low');
                    return `
                      <tr>
                        <td class="mono">${esc(m.date)}</td>
                        <td>${esc(m.mission)}</td>
                        <td><strong>${esc(m.p1Faction)}</strong>${m.p1Detachment ? ` <span class="bench-sub" style="display:inline;">(${esc(m.p1Detachment)})</span>` : ''}</td>
                        <td>${esc(m.p2Faction)}${m.p2Detachment ? ` <span class="bench-sub" style="display:inline;">(${esc(m.p2Detachment)})</span>` : ''}</td>
                        <td class="mono"><strong>${m.p1Total} – ${m.p2Total}</strong></td>
                        <td><span class="bench-eff-pill ${cls}">${out}</span></td>
                        <td><button type="button" class="btn btn-xs bf-rm-btn" data-sb-del-hist="${esc(m.id)}" title="Delete match">✕</button></td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          </div>
        `;
      };

      this.container.innerHTML = `
        <section class="card sb-shell imperial-slate">
          <!-- Sub-View Switcher: Live Scoreboard · 60x44 Deployment Map · Live Dice Roller · Match History -->
          <div class="sb-subtabs">
            <button type="button" class="tab-btn ${this.subView === 'score' ? 'active' : ''}" data-sb-subview="score">📊 Live Scoreboard</button>
            <button type="button" class="tab-btn ${this.subView === 'map' ? 'active' : ''}" data-sb-subview="map">🗺️ 60"×44" Deployment Map &amp; 9" Screener</button>
            <button type="button" class="tab-btn ${this.subView === 'roller' ? 'active' : ''}" data-sb-subview="roller">🎲 Live Dice Roller (120 D6)</button>
            <button type="button" class="tab-btn ${this.subView === 'history' ? 'active' : ''}" data-sb-subview="history">📈 Match History (${this.history.length})</button>
          </div>

          ${this.subView === 'map' ? `<div id="sbTabletopMapRoot"></div>` : (this.subView === 'roller' ? `<div id="sbFastRollerRoot"></div>` : (this.subView === 'history' ? renderHistoryHTML() : `
          <div class="sb-header">
            <div class="sb-head-left">
              <h2 class="card-title" style="margin:0;">🏆 Live Game-Day Tabletop Scoreboard <span class="edition-pill">11th Ed</span></h2>
              <div class="sb-mission-row">
                <select id="selSbPrimaryMission" class="sb-primary-sel" aria-label="Primary Mission">
                  ${PRIMARY_MISSIONS.map((m) => `<option value="${esc(m.id)}" ${m.id === curMission.id ? 'selected' : ''}>🎯 Primary: ${esc(m.name)}</option>`).join('')}
                </select>
                <input type="text" id="inpSbMission" class="sb-mission-inp" value="${esc(g.missionName || '')}" aria-label="Mission Name" />
              </div>
              <div class="sb-primary-note"><strong>${esc(curMission.name)}:</strong> ${esc(curMission.summary)}</div>
            </div>
            <div class="sb-head-actions">
              <button type="button" id="btnSbToggleClock" class="btn btn-sm ${this.timerRunning ? 'btn-primary' : ''}">
                ${this.timerRunning ? '⏸ Pause Clock' : '⏱ Start Clock'}
              </button>
              <button type="button" id="btnSbGainBothCp" class="btn btn-sm" title="Grant +1 Command Point to both players (Command Phase)">⚡ +1 CP Both</button>
              <button type="button" id="btnSbUndo" class="btn btn-sm" ${this._undoStack.length ? '' : 'disabled'} title="Undo last Scoreboard action">↶ Undo${this._undoStack.length ? ` (${this._undoStack.length})` : ''}</button>
              <button type="button" id="btnSbSaveMatch" class="btn btn-sm btn-primary" title="Save final score to your offline Personal Match History &amp; Win-Rate Tracker">💾 Save Match</button>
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
          `))}
        </section>
      `;

      if (this.subView === 'map' && typeof window !== 'undefined' && window.W40K_TABLETOP_MAP) {
        const mapRoot = this.container.querySelector('#sbTabletopMapRoot');
        if (mapRoot) {
          this.mapCtrl = new window.W40K_TABLETOP_MAP.TabletopMapController({
            container: mapRoot,
            getArmyTokens: this.getArmyTokens,
            onToast: this.onToast
          });
        }
      }
      if (this.subView === 'roller' && typeof window !== 'undefined' && window.W40K_FAST_ROLLER) {
        const rollRoot = this.container.querySelector('#sbFastRollerRoot');
        if (rollRoot) {
          this.rollerCtrl = new window.W40K_FAST_ROLLER.FastRollerController({
            container: rollRoot,
            getArmyWeapons: this.getArmyWeapons,
            onSpendCp: (cost, label) => {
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
        }
      }
    }
  }

  return {
    ScoreboardController,
    PRIMARY_CAP,
    SECONDARY_CAP,
    PAINTED_BONUS,
    MAX_TOTAL_VP,
    PHASES,
    PRIMARY_MISSIONS,
    SECONDARY_DECK,
    QUICK_STRATS,
    createPlayerState,
    createDefaultGameState,
    computePlayerScore,
    computeMatchHistoryStats,
    formatClock,
    formatMatchReportText
  };
}));
