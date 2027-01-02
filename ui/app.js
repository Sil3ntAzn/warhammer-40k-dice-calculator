/**
 * Warhammer 40,000 — 11th Edition Visual Dice Calculator UI Controller
 */
(function () {
  'use strict';

  const RULES = window.W40K_RULES;
  const LIVE_ERRATA = window.W40K_LIVE_ERRATA || null;
  const DATA = window.W40K_DATASHEETS;
  const ENH = window.W40K_ENHANCEMENTS;
  const PRICES = window.W40K_PRICES || null;
  const appScriptUrl = new URL(document.currentScript.src);
  const APP_VERSION = appScriptUrl.searchParams.get('v') || '7.15.0';
  const ARENA_REPLAY = window.W40K_ARENA_REPLAY;
  const arenaReplayVersions = new WeakMap();
  const importedArenaTimelines = new WeakSet();
  const simulationWorkerUrl = new URL('../engine/simulation-worker.js', appScriptUrl);
  simulationWorkerUrl.search = appScriptUrl.search;
  const mobileArenaMedia = window.matchMedia('(max-width: 680px)');

  function resolveSideFightOnDeathInfo(unit, opts) {
    let best = null;
    let source = null;
    const consider = (val, src) => {
      const n = Number(val);
      if (n >= 1 && n <= 6 && (best === null || n < best)) {
        best = n;
        source = src;
      }
    };
    if (opts && opts.fightOnDeathOn) {
      consider(opts.fightOnDeathOn, 'Manual / Stratagem');
    }
    const activeMap = (opts && opts.activeAbilities) || {};
    for (const ab of ((unit && unit.abilities) || [])) {
      const eff = ab && ab.effect;
      if (!eff || !eff.fightOnDeathOn) continue;
      const isOn = ab.id in activeMap ? Boolean(activeMap[ab.id]) : Boolean(ab.defaultActive);
      if (isOn) consider(eff.fightOnDeathOn, ab.name || 'Ability');
    }
    for (const srcList of [
      (opts && opts.enhancements) || [],
      (opts && opts.detachmentRules) || [],
      (opts && opts.stratagems) || []
    ]) {
      for (const item of srcList) {
        const eff = item && (item.combatEffect || item.effect);
        if (eff && eff.fightOnDeathOn) consider(eff.fightOnDeathOn, item.name || 'Stratagem');
      }
    }
    return { threshold: best, source };
  }

  function renderFightOnDeathControlHTML(side, unit, opts) {
    const attr = side === 'attacker' ? 'data-atk-select="fightOnDeathOn"' : 'data-def-select="fightOnDeathOn"';
    const info = resolveSideFightOnDeathInfo(unit, opts);
    const active = info.threshold !== null;
    const manualVal = opts && opts.fightOnDeathOn ? Number(opts.fightOnDeathOn) : 0;
    const autoLabel = !manualVal && info.threshold
      ? `Auto: ${info.threshold === 1 ? 'Always' : `${info.threshold}+`} (${info.source})`
      : 'Off (Auto if Ability/Strat)';
    const badgeTxt = active ? (info.threshold === 1 ? 'ALWAYS' : `${info.threshold}+`) : '';
    return `
      <label class="field-inline fod-control ${active ? 'fod-active' : ''}" title="11th Ed Fight on Death: Dead models that have not fought yet strike back in melee when enabled by an Ability, Stratagem, or this override (Full Duel / Fight Duel).">
        <span>☠️ Fight on Death${badgeTxt ? ` <strong class="fod-live-pill">${esc(badgeTxt)}</strong>` : ''}</span>
        <select ${attr}>
          <option value="" ${!manualVal ? 'selected' : ''}>${esc(autoLabel)}</option>
          <option value="4" ${manualVal === 4 ? 'selected' : ''}>4+ (Ability / Stratagem)</option>
          <option value="3" ${manualVal === 3 ? 'selected' : ''}>3+ (Ability / Stratagem)</option>
          <option value="2" ${manualVal === 2 ? 'selected' : ''}>2+ (Ability / Stratagem)</option>
          <option value="1" ${manualVal === 1 ? 'selected' : ''}>Always (Auto Fight on Death)</option>
        </select>
      </label>
    `;
  }

  function renderCoreTacticsControlHTML(side, unit, opts) {
    const isAtk = side === 'attacker';
    const togAttr = isAtk ? 'data-atk-toggle' : 'data-def-toggle';
    const selAttr = isAtk ? 'data-atk-select' : 'data-def-select';
    const onCls = isAtk ? 'on' : 'def-on';
    const kws = (unit && unit.keywords || []).map((k) => String(k).toUpperCase());
    const hasGrenadesKw = kws.includes('GRENADES') || kws.includes('EXPLOSIVES');
    const hasVehicleOrMonsterKw = kws.includes('VEHICLE') || kws.includes('MONSTER');
    const ddExpr = ENGINE && ENGINE.getDeadlyDemiseExpr ? ENGINE.getDeadlyDemiseExpr(unit) : null;
    const regenAuto = ENGINE && ENGINE.getBetweenRoundRegenInfo ? ENGINE.getBetweenRoundRegenInfo(unit, { regenMode: 'auto' }) : null;
    const isDuel = isDuelMode(state.mode);
    const showAll = state.uiMode === 'full';
    const chips = [];

    const hasStratEffectOn = (fxKey) => !opts.battleShocked && (opts.stratagems || []).some((s) => s && (s.combatEffect || s.effect) && (s.combatEffect || s.effect)[fxKey]);
    const grenOn = Boolean(!opts.battleShocked && (opts.useGrenades || hasStratEffectOn('useGrenades')));
    const tsOn = Boolean(!opts.battleShocked && (opts.useTankShock || hasStratEffectOn('useTankShock')));
    const owOn = Boolean(!opts.battleShocked && (opts.useOverwatch || hasStratEffectOn('useOverwatch')));
    const cpRrOn = Boolean(!opts.battleShocked && (opts.useCommandReroll || hasStratEffectOn('commandReroll')));
    const bsOn = Boolean(opts.battleShocked);

    if (isAtk) {
      const distVal = state.options.combatDistance != null ? String(state.options.combatDistance) : '';
      const defLo = (ENGINE && ENGINE.computeEffectiveDefender && state.defender)
        ? (ENGINE.computeEffectiveDefender(state.defender, 'shooting', state.options.defender || {}).loneOperativeRange || 0)
        : (ENGINE && ENGINE.getLoneOperativeRange ? ENGINE.getLoneOperativeRange(state.defender) : 0);
      const atkLo = (ENGINE && ENGINE.computeEffectiveDefender && state.attacker)
        ? (ENGINE.computeEffectiveDefender(state.attacker, 'shooting', state.options.attacker || {}).loneOperativeRange || 0)
        : (ENGINE && ENGINE.getLoneOperativeRange ? ENGINE.getLoneOperativeRange(state.attacker) : 0);
      const loActive = Math.max(defLo, atkLo);
      const loHint = loActive ? ` · Lone Op (${loActive}") active` : '';
      const loBlocks15 = loActive > 0 ? (15 > loActive) : true;
      const loBlocks18 = loActive > 0 ? (18 > loActive) : true;
      const loBlocks24 = loActive > 0 ? (24 > loActive) : true;
      chips.push(`
        <label class="field-inline fod-control ${distVal ? 'regen-active' : ''}" title="Optional Engagement Distance (inches): Auto-checks Engagement Range (≤1&quot; blocks [BLAST] unless special ability), weapon Max Range, Half-Range (Rapid Fire / Melta), and Lone Operative (12&quot;/15&quot;/18&quot;)!">
          <span>📏 Range</span>
          <select data-global-select="combatDistance">
            <option value="" ${!distVal ? 'selected' : ''}>Auto (Classic${esc(loHint)})</option>
            <option value="1" ${distVal === '1' ? 'selected' : ''}>1" (Engagement Range — No [BLAST])</option>
            <option value="6" ${distVal === '6' ? 'selected' : ''}>6" (Point-Blank / Melta)</option>
            <option value="9" ${distVal === '9' ? 'selected' : ''}>9" (Deep Strike / Close)</option>
            <option value="12" ${distVal === '12' ? 'selected' : ''}>12" (Rapid Fire / Lone Op)</option>
            <option value="15" ${distVal === '15' ? 'selected' : ''}>15" (${loBlocks15 ? 'Conversion >12" — 12" Lone Op Blocks!' : 'Mid-Close — Inside 15"/18" Untargetable'})</option>
            <option value="18" ${distVal === '18' ? 'selected' : ''}>18" (${loBlocks18 ? 'Mid Range — Lone Op Blocks!' : 'Mid Range — Inside 18" Untargetable'})</option>
            <option value="24" ${distVal === '24' ? 'selected' : ''}>24" (${loBlocks24 ? 'Long — Lone Op Blocks!' : 'Long Range'})</option>
            <option value="36" ${distVal === '36' ? 'selected' : ''}>36" (Heavy Weapons Only)</option>
            <option value="48" ${distVal === '48' ? 'selected' : ''}>48" (Extreme Range)</option>
          </select>
        </label>
      `);
    }

    chips.push(`
      <button type="button" class="toggle-chip ${bsOn ? 'bshock-on' : ''}" ${togAttr}="battleShocked" title="11th Ed Battle-shocked: Sets Objective Control (OC) to 0 and forbids ALL Stratagems (Grenades, Tank Shock, Overwatch, Command Re-roll, Detachment Stratagems) until cleared!">
        <span class="dot"></span> ${bsOn ? '😱 Battle-shocked (No Strats · OC 0)' : '😱 Battle-shocked'}
      </button>
    `);
    if (bsOn) {
      chips.push(`
        <button type="button" class="toggle-chip on" ${togAttr}="battleShocked" title="Core Stratagem — Insane Bravery (1 CP): Pass Battle-shock test and clear Battle-shocked immediately!">
          🛡️ Insane Bravery (1 CP — Clear)
        </button>
      `);
    }

    if (hasGrenadesKw || grenOn || showAll) {
      chips.push(`
        <button type="button" class="toggle-chip ${grenOn ? onCls : ''}" ${togAttr}="useGrenades" ${bsOn ? 'disabled' : ''} title="${bsOn ? 'Blocked while Battle-shocked!' : '11th Ed Core Stratagem — Explosives / Grenades (1 CP): Roll 6D6 in the Shooting Phase; each 4+ inflicts 1 Mortal Wound!'}">
          <span class="dot"></span> 💣 Explosives / Grenades (6D6 4+ MW)
        </button>
      `);
    }
    if (hasVehicleOrMonsterKw || tsOn || showAll) {
      const tVal = Number(unit && unit.stats && unit.stats.T) || 8;
      chips.push(`
        <button type="button" class="toggle-chip ${tsOn ? onCls : ''}" ${togAttr}="useTankShock" ${bsOn ? 'disabled' : ''} title="${bsOn ? 'Blocked while Battle-shocked!' : `11th Ed Core Stratagem — Crushing Impact / Tank Shock (1 CP): On Charge, roll ${tVal}D6 (Toughness); each 5+ deals 1 Mortal Wound (max 6)!`}">
          <span class="dot"></span> 🚜 Crushing Impact (${tVal}D6 5+ MW)
        </button>
      `);
    }
    if (isDuel && state.mode !== 'melee-duel' && state.mode !== 'shoot-duel') {
      chips.push(`
        <button type="button" class="toggle-chip ${owOn ? onCls : ''}" ${togAttr}="useOverwatch" ${bsOn ? 'disabled' : ''} title="${bsOn ? 'Blocked while Battle-shocked!' : 'Core Stratagem (1 CP): Fire Overwatch before an enemy Charge! Hits only on unmodified 6+ ([TORRENT] weapons still auto-hit!).'}">
          <span class="dot"></span> 🔥 Fire Overwatch (6+)
        </button>
      `);
    }
    chips.push(`
      <button type="button" class="toggle-chip ${cpRrOn ? onCls : ''}" ${togAttr}="useCommandReroll" ${bsOn ? 'disabled' : ''} title="${bsOn ? 'Blocked while Battle-shocked!' : 'Core Stratagem — Command Re-roll (1 CP): Re-roll 1 failed Save, Wound, Charge, or low random Damage die per phase!'}">
        <span class="dot"></span> 🎲 Command Re-roll (1 CP)
      </button>
    `);
    if (ddExpr) {
      const ddOn = state.options.deadlyDemise !== false;
      chips.push(`
        <button type="button" class="toggle-chip ${ddOn ? 'on' : ''}" data-global-toggle="deadlyDemise" title="Deadly Demise ${esc(ddExpr)}: On death, roll a D6 — on a 6 this model explodes, dealing ${esc(ddExpr)} Mortal Wounds to the enemy unit!">
          <span class="dot"></span> 💥 Deadly Demise ${esc(ddExpr)}
        </button>
      `);
    }
    if (isDuel && (regenAuto || (opts.regenMode && opts.regenMode !== 'off' && opts.regenMode !== 'auto') || showAll)) {
      const rm = opts.regenMode || 'auto';
      const autoLbl = regenAuto ? `Auto (${regenAuto.label})` : 'Auto (None on Unit)';
      chips.push(`
        <label class="field-inline fod-control ${regenAuto || (rm !== 'off' && rm !== 'auto') ? 'regen-active' : ''}" title="Between-Round Regeneration (Round 2+): Automatically applies Necrons Reanimation Protocols (D3 W) or attached Apothecary Narthecium (+1 Bodyguard model)!">
          <span>💚 Regen</span>
          <select ${selAttr}="regenMode">
            <option value="auto" ${rm === 'auto' ? 'selected' : ''}>${esc(autoLbl)}</option>
            <option value="off" ${rm === 'off' ? 'selected' : ''}>Off</option>
            <option value="d3" ${rm === 'd3' ? 'selected' : ''}>Reanimation (D3 Wounds/Rd)</option>
            <option value="model" ${rm === 'model' ? 'selected' : ''}>Narthecium (+1 Bodyguard/Rd)</option>
          </select>
        </label>
      `);
    }
    return chips.join('');
  }

  function renderUnitErrataBadgeHTML(unit) {
    if (!LIVE_ERRATA || !LIVE_ERRATA.UNIT_ERRATA_MAP || !unit || !unit.id) return '';
    const rec = LIVE_ERRATA.UNIT_ERRATA_MAP[unit.id];
    if (!rec) return '';
    return `<button type="button" class="unit-errata-pill" data-open-unit-errata="${esc(unit.id)}" title="Updated ${esc(rec.date || '')}: ${esc(rec.summary || 'Errata updated')} — Click to inspect diff">📡 Errata</button>`;
  }

  function renderUnitPriceBadgeHTML(unit, modelsOverride) {
    if (!PRICES || !unit) return '';
    const info = PRICES.getUnitPrice(unit, modelsOverride || unit.models || 1);
    const attached = (Array.isArray(unit.attachedLeaders) && unit.attachedLeaders.length)
      ? unit.attachedLeaders
      : (unit.attachedLeader ? [unit.attachedLeader] : []);
    let ldrPriceSum = 0;
    const ldrNames = [];
    for (const ch of attached) {
      const ci = PRICES.getUnitPrice(ch, ch.models || 1);
      if (ci) {
        ldrPriceSum += ci.totalPrice;
        ldrNames.push(`${ch.name} ${PRICES.formatUsd(ci.totalPrice)}`);
      }
    }
    if (info) {
      const boxTxt = info.boxes > 1 ? ` · ${info.boxes} boxes` : '';
      const discTxt = info.pctOff > 0 ? ` · -${info.pctOff}%` : '';
      const comboTip = ldrPriceSum > 0
        ? ` | With attached ${ldrNames.join(' + ')}: ${PRICES.formatUsd(info.totalPrice + ldrPriceSum)}`
        : '';
      const tip = `ThriftHammer Live Best Price: ${PRICES.formatUsd(info.totalPrice)} (GW MSRP ${PRICES.formatUsd(info.totalMsrp)}${discTxt}${boxTxt}) — ${info.boxName}. Click to view live US deals on ThriftHammer.com${comboTip}`;
      return `<a href="${esc(info.url)}" target="_blank" rel="noopener noreferrer" class="th-price-pill" title="${esc(tip)}">💵 ${PRICES.formatUsd(info.totalPrice)}${info.pctOff > 0 ? ` <span class="th-pill-off">-${info.pctOff}%</span>` : ''}${info.boxes > 1 ? ` <span class="th-pill-box">${info.boxes}×</span>` : ''} ↗</a>`;
    }
    return `<a href="${esc(PRICES.getSearchUrl(unit.baseName || unit.name))}" target="_blank" rel="noopener noreferrer" class="th-price-pill th-price-search" title="Forge World / GW Direct-Only or not yet listed in ThriftHammer US retailer feed — click to search ${esc(unit.baseName || unit.name)} on ThriftHammer.com">💵 Check Price ↗</a>`;
  }
  const CODEX = window.W40K_CODEX;
  const MODELS = window.W40K_MODELS;
  const ENGINE = window.W40K_ENGINE;
  const SM_CHAPTER_NAMES = new Set(['Blood Angels', 'Dark Angels', 'Space Wolves', 'Black Templars', 'Deathwatch']);

  const STORAGE_KEY = 'w40k_11th_datasheets_v1';
  const ENH_STORAGE_KEY = 'w40k_11th_custom_enhancements_v1';
  const ERRATA_OVERRIDES_KEY = 'w40k_11th_errata_overrides_v1';
  const THEME_KEY = 'w40k_11th_theme';
  const CB_MODE_KEY = 'w40k_11th_colorblind_v1';
  const UI_MODE_KEY = 'w40k_11th_ui_mode';

  function loadAndApplySavedRuleOverrides() {
    if (!ENGINE || typeof ENGINE.setCoreRuleOverrides !== 'function') return {};
    let saved = {};
    try {
      const raw = localStorage.getItem(ERRATA_OVERRIDES_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') saved = parsed;
      }
    } catch { /* ignore */ }
    ENGINE.setCoreRuleOverrides(saved);
    return saved;
  }

  function saveCoreRuleOverrides(nextObj) {
    const clean = (nextObj && typeof nextObj === 'object') ? nextObj : {};
    try {
      if (Object.keys(clean).length === 0) localStorage.removeItem(ERRATA_OVERRIDES_KEY);
      else localStorage.setItem(ERRATA_OVERRIDES_KEY, JSON.stringify(clean));
    } catch { /* ignore */ }
    if (ENGINE && typeof ENGINE.setCoreRuleOverrides === 'function') {
      ENGINE.setCoreRuleOverrides(clean);
    }
    syncRulesOverrideButtonBadge();
  }

  function syncRulesOverrideButtonBadge() {
    const btn = document.getElementById('btnRulesGlossary');
    if (!btn) return;
    const cnt = (ENGINE && typeof ENGINE.countActiveRuleOverrides === 'function') ? ENGINE.countActiveRuleOverrides() : 0;
    btn.innerHTML = cnt > 0
      ? `📖 Rules <span class="rules-override-badge" title="${cnt} custom Day-0 Core Rule errata override(s) active">⚡${cnt}</span>`
      : '📖 Rules';
  }

  loadAndApplySavedRuleOverrides();

  const LEGACY_UNIT_ID_MAP = {
    'orks-boyz': 'ork-boyz',
    'adeptu-custodian-guard-sodality': 'custodes-guard',
    'grey-k-brotherhood-terminator-squad': 'gk-terminators',
    'space--eradicator-squad-with-melta-rifles': 'sm-eradicator-squad'
  };

  function migrateUnitId(id) {
    return (id && LEGACY_UNIT_ID_MAP[id]) || id;
  }

  // =========================================================================
  // 1. STATE & LIVE DATASHEET STORE
  // =========================================================================
  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function loadEnhancementCatalog() {
    const rawBase = deepClone((ENH && ENH.OFFICIAL_ENHANCEMENTS) || []);
    const enhNormKey = (e) => `${String(e.faction || '').toLowerCase()}|${String(e.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '')}`;
    const seenKeys = new Set();
    const seenIds = new Set();
    const base = [];
    for (const e of rawBase) {
      if (!e || !e.id || !e.name) continue;
      const k = enhNormKey(e);
      if (seenIds.has(e.id) || seenKeys.has(k)) continue;
      seenIds.add(e.id);
      seenKeys.add(k);
      base.push(e);
    }
    try {
      const raw = localStorage.getItem(ENH_STORAGE_KEY);
      if (!raw) return base;
      const custom = JSON.parse(raw);
      if (!Array.isArray(custom)) return base;
      const map = new Map(base.map((e) => [e.id, e]));
      for (const item of custom) {
        if (item && item.id && item.name) map.set(item.id, item);
      }
      return Array.from(map.values());
    } catch {
      return base;
    }
  }

  function saveCustomEnhancements() {
    try {
      const custom = state.enhancementCatalog.filter((e) => e.isCustom);
      localStorage.setItem(ENH_STORAGE_KEY, JSON.stringify(custom));
    } catch {
      // ignore storage errors
    }
  }

  function loadDatasheetCatalog() {
    const baseline = deepClone(DATA.OFFICIAL_DATASHEETS);
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return baseline;
      const saved = JSON.parse(raw);
      if (!Array.isArray(saved)) return baseline;
      const map = new Map(baseline.map((u) => [u.id, u]));
      for (const item of saved) {
        if (item && item.id && item.name && item.stats) {
          map.set(item.id, item);
        }
      }
      return Array.from(map.values());
    } catch {
      return baseline;
    }
  }

  function saveCustomOverrides() {
    try {
      const baselineMap = new Map(DATA.OFFICIAL_DATASHEETS.map((u) => [u.id, JSON.stringify(u)]));
      const changed = state.catalog.filter((u) => {
        const baseStr = baselineMap.get(u.id);
        return !baseStr || baseStr !== JSON.stringify(u);
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(changed));
    } catch {
      // ignore storage quota errors
    }
  }

  const state = {
    catalog: loadDatasheetCatalog(),
    enhancementCatalog: loadEnhancementCatalog(),
    mode: 'duel', // 'duel' | 'shoot-duel' | 'melee-duel' | 'both' | 'shooting' | 'shoot-wipe' | 'fighting'
    attackerId: 'ael-wraithlord',
    defenderId: 'ik-armiger-warglaive',
    attackerLeaderId: null,
    attackerSupportId: null,
    defenderLeaderId: null,
    defenderSupportId: null,
    defenderTempKeywords: [],
    attackerFilter: { faction: 'ALL', query: '' },
    defenderFilter: { faction: 'ALL', query: '' },
    attacker: null, // live working copy synced from catalog
    defender: null,
    options: {
      battleFrenzy: false,
      deadlyDemise: true,
      combatDistance: null,
      firstSide: 'A',
      attacker: {
        withinHalfRange: true,
        movedLe3: false,
        engaged: false,
        charged: true,
        inCover: false,
        stealth: false,
        battleShocked: false,
        fnp: null,
        armorOfContempt: false,
        damageMod: 'none',
        saveReroll: 'none',
        toughnessMod: 0,
        invOverride: null,
        indirectFire: false,
        indirectSpotted: true,
        lethalMode: 'optimal', // 'optimal' | 'always' | 'off'
        hitMod: 0,
        woundMod: 0,
        strengthMod: 0,
        apMod: 0,
        hitReroll: 'none',
        woundReroll: 'none',
        critHitOn: 6,
        critWoundOn: 6,
        fightOnDeathOn: null,
        useGrenades: false,
        useTankShock: false,
        useOverwatch: false,
        useCommandReroll: false,
        regenMode: 'auto',
        activeAbilities: {},
        abilityChoices: {},
        enhancements: [],
        enhancementChoices: {},
        detachmentId: null,
        detachmentRuleOn: true,
        detachmentRuleChoices: {},
        detachmentRules: [],
        activeStratagemIds: [],
        stratagemChoices: {},
        stratagems: []
      },
      defender: {
        models: 1,
        woundedFirstModelHp: null,
        withinHalfRange: true,
        movedLe3: false,
        engaged: false,
        charged: true,
        indirectFire: false,
        indirectSpotted: true,
        lethalMode: 'optimal',
        hitMod: 0,
        woundMod: 0,
        strengthMod: 0,
        apMod: 0,
        hitReroll: 'none',
        woundReroll: 'none',
        critHitOn: 6,
        critWoundOn: 6,
        inCover: false,
        stealth: false,
        battleShocked: false,
        armorOfContempt: false,
        fnp: null,
        damageMod: 'none',
        saveReroll: 'none',
        toughnessMod: 0,
        invOverride: null,
        fightOnDeathOn: null,
        useGrenades: false,
        useTankShock: false,
        useOverwatch: false,
        useCommandReroll: false,
        regenMode: 'auto',
        activeAbilities: {},
        abilityChoices: {},
        enhancements: [],
        enhancementChoices: {},
        detachmentId: null,
        detachmentRuleOn: true,
        detachmentRuleChoices: {},
        detachmentRules: [],
        activeStratagemIds: [],
        stratagemChoices: {},
        stratagems: []
      },
      charge: {
        enabled: false,
        distance: 7,
        reroll: false
      }
    },
    activeDeck: 'd6', // 'd6' | 'chart' | 'squad' | 'benchmark' | 'focusfire'
    benchmarkDefCover: false,
    benchmarkDefAoc: false,
    focusFireUnit2Id: 'sm-hellblasters',
    focusFireUnit2Faction: 'ALL',
    focusFireUnit2Models: null,
    focusFireUnit2CustomUnit: null,
    focusFireUnit2Opts: null,
    focusFireUnit3Enabled: false,
    focusFireUnit3Id: 'sm-eradicator-squad',
    focusFireUnit3Faction: 'ALL',
    focusFireUnit3Models: null,
    focusFireUnit3CustomUnit: null,
    focusFireUnit3Opts: null,
    focusFireMode: 'shooting',
    alphaStrike: {
      mode: 'shooting',
      autoTarget: true,
      defenderCover: false,
      counterPunch: true,
      atkFaction: 'Space Marines',
      defFaction: 'Orks',
      attackers: [
        { unitId: 'sm-hellblasters', models: 10, targetIdx: 'auto' },
        { unitId: 'sm-eradicator-squad', models: 3, targetIdx: 'auto' },
        { unitId: 'sm-ballistus-dreadnought', models: 1, targetIdx: 'auto' }
      ],
      defenders: [
        { unitId: 'ork-deff-dread', models: 1 },
        { unitId: 'ork-meganobz', models: 5 },
        { unitId: 'ork-boyz', models: 10 }
      ],
      metaListId: ''
    },
    counterOpt: {
      mode: 'shooting',
      armyId: '',
      fallbackFaction: 'Space Marines',
      sameFactionLeadersOnly: true
    },
    popTransport: {
      mode: 'shooting',
      wave2Mode: 'shooting',
      transportId: '',
      transportFaction: 'ALL',
      passengerId: '',
      passengerModels: 5,
      showAllPassengers: false,
      emergencyDisembark: false,
      transportCover: false,
      passengerCover: false,
      wave2Id: 'sm-hellblasters',
      wave2Faction: 'ALL',
      wave2Models: null
    },
    savedMatchups: [],
    bookmarksOpen: false,
    overwatchTrap: {
      chargeEnabled: true,
      chargeDistance: 7,
      chargeReroll: false,
      reverseSides: false
    },
    killMap: {
      mode: 'shooting',
      defenderCover: false,
      defenderAoc: false
    },
    chargeOddsMod: 0,
    chargeOddsReroll: false,
    chargeOdds3d6: false,
    compareSnapshot: null,
    compareChallenger: null,
    compareSetup: null,
    compareTargets: [],
    compareTargetIndex: -1,
    scoreboard: null,
    chartMetric: 'slain', // 'slain' | 'damage' | 'phases'
    squadView: 'expected', // 'expected' | 'rolled'
    simResults: null,
    duelSim: null,
    timeline: null,
    lastRoll: null,
    arena: null,
    chartMeta: null,
    attackerEmbarked: [], // [{ slotKey, unitId, models, weaponId, fdModels }]
    defenderEmbarked: [],
    editingSide: null, // 'attacker' | 'defender'
    editorDraft: null,
    strictWargear: true,
    uiMode: (() => {
      try { return localStorage.getItem(UI_MODE_KEY) === 'full' ? 'full' : 'beginner'; } catch { return 'beginner'; }
    })(),
    atkWargearOpen: false,
    defWargearOpen: false,
    atkWargearChoices: {},
    defWargearChoices: {}
  };

  function getCatalogUnit(id) {
    const resolved = migrateUnitId(id);
    return state.catalog.find((u) => u.id === resolved) || state.catalog.find((u) => u.id === id) || state.catalog[0];
  }

  function initAbilityMap(unit) {
    const map = {};
    const hasAttachedLeader = Boolean(unit && (unit.attachedLeader || (Array.isArray(unit.attachedLeaders) && unit.attachedLeaders.length > 0)));
    const list = (ENGINE && ENGINE.getEnrichedUnitAbilities)
      ? ENGINE.getEnrichedUnitAbilities(unit)
      : ((unit && unit.abilities) || []);
    for (const ab of list) {
      if (!ab || !ab.id) continue;
      if ((ab.effect && Object.keys(ab.effect).length > 0) || (Array.isArray(ab.choices) && ab.choices.length >= 2)) {
        map[ab.id] = ab.requiresAttachedLeader ? (hasAttachedLeader && Boolean(ab.defaultActive)) : Boolean(ab.defaultActive);
      }
    }
    return map;
  }

  function loadAttacker(id, preserveOptions) {
    const prevFaction = state.attacker ? state.attacker.faction : null;
    const unit = deepClone(getCatalogUnit(id));
    unit._baseModels = Math.max(1, Number(unit.models) || 1);
    (unit.weapons || []).forEach((w) => {
      w._baseCount = Math.max(0, Number(w.count) || 0);
    });
    state.attackerId = unit.id;
    state.attackerLeaderId = null;
    state.attackerSupportId = null;
    state.attacker = unit;
    state.atkWargearChoices = {};
    state.attackerEmbarked = [];
    state.options.attacker.models = unit._baseModels;
    if (!preserveOptions) {
      state.options.attacker.activeAbilities = initAbilityMap(unit, 'attacker');
      state.options.attacker.abilityChoices = {};
      state.options.attacker.enhancements = [];
      state.options.attacker.enhancementChoices = {};
      if (prevFaction && prevFaction !== unit.faction) {
        state.options.attacker.detachmentId = null;
        state.options.attacker.detachmentRuleOn = true;
        state.options.attacker.detachmentRuleChoices = {};
        state.options.attacker.detachmentRules = [];
        state.options.attacker.activeStratagemIds = (state.options.attacker.activeStratagemIds || []).filter((sid) => String(sid).startsWith('core-st-'));
        state.options.attacker.stratagemChoices = {};
      }
    }
  }

  function pruneIllegalArenaEnhancements(side, silent) {
    const unit = side === 'attacker' ? state.attacker : state.defender;
    const opts = side === 'attacker' ? state.options.attacker : state.options.defender;
    if (!unit || !opts || !Array.isArray(opts.enhancements) || !opts.enhancements.length) return;
    const removed = [];
    const kept = [];
    for (const en of opts.enhancements) {
      const chk = ENGINE.canUnitTakeEnhancement(unit, en, CODEX);
      if (!chk.eligible) {
        removed.push(en.name);
        continue;
      }
      const capCheck = ENGINE.validateUnitEnhancements(unit, [...kept, en], CODEX);
      if (!capCheck.valid) {
        removed.push(en.name);
        continue;
      }
      kept.push(en);
    }
    opts.enhancements = kept;
    if (removed.length && !silent) {
      showToast(`🚫 Removed ineligible/excess enhancement${removed.length > 1 ? 's' : ''}: ${removed.join(', ')}`);
    }
  }

  function attachAttackerLeader(leaderId, supportId) {
    const curModels = state.attacker ? state.attacker.models : 1;
    const loadout = captureArenaLoadout('attacker', true);
    const base = deepClone(getCatalogUnit(state.attackerId));
    base._baseModels = Math.max(1, Number(base.models) || 1);
    (base.weapons || []).forEach((w) => {
      w._baseCount = Math.max(0, Number(w.count) || 0);
    });
    const nextLdrId = leaderId === undefined ? state.attackerLeaderId : (leaderId || null);
    let nextSupId = supportId === undefined ? state.attackerSupportId : (supportId || null);
    if (nextLdrId && nextSupId && nextLdrId === nextSupId) nextSupId = null;
    state.attackerLeaderId = nextLdrId;
    state.attackerSupportId = nextSupId;

    const chosenIds = [nextLdrId, nextSupId].filter(Boolean);
    if (!chosenIds.length) {
      state.attacker = base;
      setAttackerModelCount(curModels);
      if (state.attackerEmbarked.length) rebuildSideWithFiringDeck('attacker');
      restoreArenaLoadout('attacker', loadout);
      state.options.attacker.activeAbilities = initAbilityMap(state.attacker, 'attacker');
      pruneIllegalArenaEnhancements('attacker');
      return;
    }
    const leaders = chosenIds.map((id) => getCatalogUnit(id)).filter(Boolean);
    const rules = leaders.map((l) => ENGINE.findLeaderRule(CODEX, l));
    const merged = ENGINE.buildAttachedUnit(base, leaders, rules);
    merged._baseModels = base._baseModels;
    (merged.weapons || []).forEach((w) => {
      if (!w.isLeaderWeapon) w._baseCount = Math.max(0, Number(w.count) || 0);
    });
    state.attacker = merged;
    setAttackerModelCount(curModels);
    if (state.attackerEmbarked.length) rebuildSideWithFiringDeck('attacker');
    restoreArenaLoadout('attacker', loadout);
    const mergedMap = initAbilityMap(merged, 'attacker');
    state.options.attacker.activeAbilities = Object.assign(mergedMap, state.options.attacker.activeAbilities || {});
    const mergedEnrichedA = (ENGINE && ENGINE.getEnrichedUnitAbilities) ? ENGINE.getEnrichedUnitAbilities(merged) : (merged.abilities || []);
    for (const ab of mergedEnrichedA) {
      if (ab.fromLeader || ab.requiresAttachedLeader) state.options.attacker.activeAbilities[ab.id] = Boolean(ab.defaultActive);
    }
    pruneIllegalArenaEnhancements('attacker');
  }

  function setAttackerModelCount(newCount) {
    const u = state.attacker;
    if (!u) return;
    const clamped = Math.max(1, Math.min(30, Math.round(newCount || 1)));
    if (Array.isArray(u.unprofiledWargear) && ENGINE.getUnitWargearRules(CODEX, u)) {
      state.options.attacker.models = clamped;
      if (u.models !== clamped) applyArenaWargear('attacker', state.atkWargearChoices);
      return;
    }
    const baseM = Math.max(1, Number(u._baseModels || u.models) || 1);
    u.models = clamped;
    state.options.attacker.models = clamped;
    // Scale ONLY Bodyguard weapons (leave attached Leader's weapons untouched!)
    const byPhase = { shooting: [], fighting: [] };
    (u.weapons || []).forEach((w) => {
      if (w.isLeaderWeapon) return;
      const baseC = w._baseCount !== undefined ? w._baseCount : (Number(w.count) || 0);
      byPhase[w.phase === 'fighting' ? 'fighting' : 'shooting'].push({ w, baseC });
    });
    for (const ph of ['shooting', 'fighting']) {
      const list = byPhase[ph];
      const activeList = list.filter((x) => x.w.active).map((x) => ({ ...x.w, count: x.baseC }));
      const inactiveList = list.filter((x) => !x.w.active);
      const allocMap = new Map();
      if (clamped < baseM && activeList.length) {
        const allocated = ENGINE.allocateWeaponsForSurvivors(activeList, baseM, baseM, clamped);
        for (const a of allocated) allocMap.set(a.weapon.id, a.count);
        for (const x of list.filter((item) => item.w.active)) {
          x.w.count = allocMap.get(x.w.id) || 0;
        }
      } else {
        for (const x of list.filter((item) => item.w.active)) {
          x.w.count = ENGINE.scaleWeaponCountForSurvivors({ ...x.w, count: x.baseC }, baseM, clamped);
        }
      }
      for (const x of inactiveList) {
        x.w.count = ENGINE.scaleWeaponCountForSurvivors({ ...x.w, count: x.baseC }, baseM, clamped);
      }
    }
  }

  function loadDefender(id, preserveOptions) {
    const prevFaction = state.defender ? state.defender.faction : null;
    const unit = deepClone(getCatalogUnit(id));
    unit._baseModels = Math.max(1, Number(unit.models) || 1);
    state.defenderId = unit.id;
    state.defenderLeaderId = null;
    state.defenderSupportId = null;
    state.defenderTempKeywords = [];
    state.defender = unit;
    state.defWargearChoices = {};
    state.defenderEmbarked = [];
    if (!preserveOptions) {
      state.options.defender.models = unit.models;
      state.options.defender.woundedFirstModelHp = unit.stats.W;
      state.options.defender.activeAbilities = initAbilityMap(unit, 'defender');
      state.options.defender.abilityChoices = {};
      state.options.defender.enhancements = [];
      state.options.defender.enhancementChoices = {};
      if (prevFaction && prevFaction !== unit.faction) {
        state.options.defender.detachmentId = null;
        state.options.defender.detachmentRuleOn = true;
        state.options.defender.detachmentRuleChoices = {};
        state.options.defender.detachmentRules = [];
        state.options.defender.activeStratagemIds = (state.options.defender.activeStratagemIds || []).filter((sid) => String(sid).startsWith('core-st-'));
        state.options.defender.stratagemChoices = {};
      }
    } else {
      state.options.defender.models = Math.max(1, Number(unit.models) || 1);
      state.options.defender.woundedFirstModelHp = unit.stats.W;
    }
  }

  function attachDefenderLeader(leaderId, supportId) {
    const curModels = state.options.defender.models || 1;
    const loadout = captureArenaLoadout('defender', true);
    const base = deepClone(getCatalogUnit(state.defenderId));
    base._baseModels = Math.max(1, Number(base.models) || 1);
    const nextLdrId = leaderId === undefined ? state.defenderLeaderId : (leaderId || null);
    let nextSupId = supportId === undefined ? state.defenderSupportId : (supportId || null);
    if (nextLdrId && nextSupId && nextLdrId === nextSupId) nextSupId = null;
    state.defenderLeaderId = nextLdrId;
    state.defenderSupportId = nextSupId;

    const chosenIds = [nextLdrId, nextSupId].filter(Boolean);
    if (!chosenIds.length) {
      state.defender = base;
      state.options.defender.models = curModels;
      if (state.defenderEmbarked.length) rebuildSideWithFiringDeck('defender');
      restoreArenaLoadout('defender', loadout);
      state.options.defender.activeAbilities = initAbilityMap(base, 'defender');
      pruneIllegalArenaEnhancements('defender');
      return;
    }
    const leaders = chosenIds.map((id) => getCatalogUnit(id)).filter(Boolean);
    const rules = leaders.map((l) => ENGINE.findLeaderRule(CODEX, l));
    const merged = ENGINE.buildAttachedUnit(base, leaders, rules);
    state.defender = merged;
    state.options.defender.models = curModels;
    if (state.defenderEmbarked.length) rebuildSideWithFiringDeck('defender');
    restoreArenaLoadout('defender', loadout);
    const mergedMap = initAbilityMap(merged, 'defender');
    state.options.defender.activeAbilities = Object.assign(mergedMap, state.options.defender.activeAbilities || {});
    const mergedEnrichedD = (ENGINE && ENGINE.getEnrichedUnitAbilities) ? ENGINE.getEnrichedUnitAbilities(merged) : (merged.abilities || []);
    for (const ab of mergedEnrichedD) {
      if (ab.fromLeader || ab.requiresAttachedLeader) state.options.defender.activeAbilities[ab.id] = Boolean(ab.defaultActive);
    }
    pruneIllegalArenaEnhancements('defender');
  }

  function buildLeaderOptionsHTML(bodyguardUnit, selectedLeaderId, slotRole) {
    if (!bodyguardUnit) return '<option value="">None (Standalone)</option>';
    const isChar = (u) => (u.keywords || []).some((k) => String(k).toUpperCase() === 'CHARACTER');
    const sameFac = (u) => {
      if (u.faction === bodyguardUnit.faction) return true;
      if (SM_CHAPTER_NAMES.has(bodyguardUnit.faction) && u.faction === 'Space Marines') return true;
      if (bodyguardUnit.faction === 'Space Marines' && SM_CHAPTER_NAMES.has(u.faction)) return true;
      return false;
    };
    const elig = ENGINE.getEligibleAttachmentsForBodyguard(CODEX, state.catalog, bodyguardUnit);
    if (slotRole === 'support') {
      const supports = elig.supports || [];
      let html = `<option value="" ${!selectedLeaderId ? 'selected' : ''}>None — No 2nd Support Character</option>`;
      if (supports.length) {
        html += `<optgroup label="✚ Official Support / Co-Leaders (${supports.length}) — Can join alongside a 👑 Leader">`;
        for (const { unit: l, rule } of supports) {
          const buffSum = rule && rule.leadBuffs && rule.leadBuffs.length ? ` · ${rule.leadBuffs[0].summary}` : '';
          html += `<option value="${esc(l.id)}" ${l.id === selectedLeaderId ? 'selected' : ''}>✚ ${esc(l.name)}${l.pts ? ` (${l.pts} pts)` : ''}${esc(buffSum)}</option>`;
        }
        html += `</optgroup>`;
      }
      return html;
    }

    const officialLeaders = elig.leaders || [];
    const officialSupports = elig.supports || [];
    const officialIds = new Set([...officialLeaders, ...officialSupports].map((x) => x.unit.id));
    const customChars = [];
    for (const cand of state.catalog) {
      if (cand.id === bodyguardUnit.id || officialIds.has(cand.id)) continue;
      if (sameFac(cand) && isChar(cand)) customChars.push(cand);
    }
    customChars.sort((a, b) => a.name.localeCompare(b.name));

    let html = `<option value="" ${!selectedLeaderId ? 'selected' : ''}>None — Standalone Unit</option>`;
    if (officialLeaders.length) {
      html += `<optgroup label="👑 Official Primary Leaders for ${esc(bodyguardUnit.baseName || bodyguardUnit.name)} (${officialLeaders.length})">`;
      for (const { unit: l, rule } of officialLeaders) {
        const buffSum = rule && rule.leadBuffs && rule.leadBuffs.length ? ` · ${rule.leadBuffs[0].summary}` : '';
        html += `<option value="${esc(l.id)}" ${l.id === selectedLeaderId ? 'selected' : ''}>👑 ${esc(l.name)}${l.pts ? ` (${l.pts} pts)` : ''}${esc(buffSum)}</option>`;
      }
      html += `</optgroup>`;
    }
    if (officialSupports.length) {
      html += `<optgroup label="✚ Official Support / Co-Leaders (${officialSupports.length}) — Can also attach in 2nd slot">`;
      for (const { unit: l, rule } of officialSupports) {
        const buffSum = rule && rule.leadBuffs && rule.leadBuffs.length ? ` · ${rule.leadBuffs[0].summary}` : '';
        html += `<option value="${esc(l.id)}" ${l.id === selectedLeaderId ? 'selected' : ''}>✚ ${esc(l.name)}${l.pts ? ` (${l.pts} pts)` : ''}${esc(buffSum)}</option>`;
      }
      html += `</optgroup>`;
    }
    if (customChars.length) {
      html += `<optgroup label="Other ${esc(bodyguardUnit.faction)} Characters (${customChars.length})">`;
      for (const l of customChars) {
        html += `<option value="${esc(l.id)}" ${l.id === selectedLeaderId ? 'selected' : ''}>${esc(l.name)}${l.pts ? ` (${l.pts} pts)` : ''}</option>`;
      }
      html += `</optgroup>`;
    }
    return html;
  }

  function renderCharacterAbilitiesGuideHTML(abilities) {
    const list = (abilities || []).filter((a) => a && a.name && a.description);
    if (!list.length) return '';
    return `
      <div class="leader-abilities-list">
        ${list.slice(0, 4).map((ab) => `
          <div class="leader-ability-item">
            <div class="leader-ab-head">
              <strong>★ ${esc(ab.name)}</strong>
              ${ab.summary && ab.summary !== 'Leader Ability' ? `<span class="leader-buff-tag">${esc(ab.summary)}</span>` : ''}
            </div>
            <div class="leader-ab-desc">${esc(ab.description)}</div>
            ${ab.beginnerTip ? `<div class="leader-ab-tip"><strong>Beginner Guide:</strong> ${esc(ab.beginnerTip)}</div>` : ''}
          </div>
        `).join('')}
      </div>
    `;
  }

  function renderAttachedLeaderBoxHTML(side, unit, selectedLeaderId, selectedSupportId) {
    const selLdrId = side === 'A' ? 'selAtkLeader' : 'selDefLeader';
    const selSupId = side === 'A' ? 'selAtkSupport' : 'selDefSupport';
    const attachedChars = (Array.isArray(unit.attachedLeaders) && unit.attachedLeaders.length)
      ? unit.attachedLeaders
      : (unit.attachedLeader ? [unit.attachedLeader] : []);

    // Case 1: The currently selected unit ITSELF is an official Leader or Support Character -> show Who It Can Attach To (clickable!) + Full Abilities & Beginner Guide!
    const selfRule = !attachedChars.length ? ENGINE.findLeaderRule(CODEX, unit) : null;
    if (selfRule && selfRule.canLead && selfRule.canLead.length) {
      const isSup = Boolean(selfRule.isSupport || selfRule.canCoLead || selfRule.role === 'support');
      const eligibleUnits = state.catalog.filter((cand) => {
        if (cand.id === unit.id) return false;
        const sameFac = cand.faction === unit.faction
          || (SM_CHAPTER_NAMES.has(unit.faction) && cand.faction === 'Space Marines')
          || (unit.faction === 'Space Marines' && SM_CHAPTER_NAMES.has(cand.faction));
        return sameFac && ENGINE.canLeaderLeadUnit(CODEX, unit, cand);
      }).sort((a, b) => a.name.localeCompare(b.name));

      return `
        <div class="leader-attach-bar has-leader ${isSup ? 'is-support-box' : ''}">
          <div class="leader-role-banner">
            <span class="leader-role-pill ${isSup ? 'support' : 'primary'}">${isSup ? '✚ 11TH ED SUPPORT (CO-LEADER)' : '👑 11TH ED LEADER'}</span>
            <span class="leader-role-note">${esc(selfRule.coLeadNote || '')}</span>
          </div>
          <div class="leader-canlead-wrap">
            <div class="leader-canlead-lbl">🔗 Can Attach To (${selfRule.canLead.length} Official Bodyguard Unit${selfRule.canLead.length === 1 ? '' : 's'}) — <em>Click any unit to combine immediately:</em></div>
            <div class="leader-canlead-chips">
              ${eligibleUnits.length
                ? eligibleUnits.map((bg) => `<button type="button" class="leader-bg-chip" data-quick-attach-side="${side}" data-quick-attach-bg="${esc(bg.id)}" data-quick-attach-char="${esc(unit.id)}" data-quick-attach-role="${isSup ? 'support' : 'leader'}" title="Load ${esc(bg.name)} with ${esc(unit.name)} attached">＋ ${esc(bg.name)}</button>`).join('')
                : selfRule.canLead.map((nm) => `<span class="leader-bg-chip static">${esc(nm)}</span>`).join('')}
            </div>
          </div>
          ${renderCharacterAbilitiesGuideHTML(selfRule.abilities || selfRule.leadBuffs)}
        </div>
      `;
    }

    // Case 2: Standard Bodyguard unit -> show Primary Leader + 2nd Support Character pickers, Eligible Attachments summary, and attached character cards with full Abilities & Beginner Guides!
    const elig = ENGINE.getEligibleAttachmentsForBodyguard(CODEX, state.catalog, unit);
    const hasOfficialSupports = (elig.supports || []).length > 0;
    const hasAnyOfficial = (elig.leaders || []).length > 0 || hasOfficialSupports;

    const eligPreviewHtml = (!attachedChars.length && hasAnyOfficial) ? `
      <div class="leader-elig-summary">
        ${elig.leaders.length ? `<div><strong style="color:var(--primary);">👑 Can be led by (${elig.leaders.length}):</strong> ${elig.leaders.slice(0, 6).map((x) => esc(x.unit.name)).join(', ')}${elig.leaders.length > 6 ? ` <em>+${elig.leaders.length - 6} more</em>` : ''}</div>` : ''}
        ${elig.supports.length ? `<div><strong style="color:#34d399;">✚ Support / 2nd Character (${elig.supports.length}):</strong> ${elig.supports.slice(0, 6).map((x) => esc(x.unit.name)).join(', ')}${elig.supports.length > 6 ? ` <em>+${elig.supports.length - 6} more</em>` : ''} <span class="leader-beginner-inline">(11th Ed Rule 24.34: can join even if a 👑 Leader is already attached!)</span></div>` : ''}
      </div>
    ` : '';

    return `
      <div class="leader-attach-bar ${attachedChars.length ? 'has-leader' : ''}">
        <div class="leader-attach-row">
          <label class="field-inline" style="flex:1;min-width:190px;">
            <span style="color:var(--primary);font-weight:800;">👑 Leader:</span>
            <select id="${selLdrId}" style="flex:1;min-width:0;" aria-label="Attach Primary Leader to Unit ${side}">
              ${buildLeaderOptionsHTML(unit, selectedLeaderId, 'leader')}
            </select>
          </label>
          ${hasOfficialSupports ? `
            <label class="field-inline" style="flex:1;min-width:190px;">
              <span style="color:#34d399;font-weight:800;">✚ Support (2nd):</span>
              <select id="${selSupId}" style="flex:1;min-width:0;" aria-label="Attach 2nd Support Character to Unit ${side}">
                ${buildLeaderOptionsHTML(unit, selectedSupportId, 'support')}
              </select>
            </label>
          ` : ''}
        </div>
        ${eligPreviewHtml}
        ${attachedChars.map((c) => {
          const isSup = Boolean(c.isSupport || c.role === 'support');
          const cSprite = MODELS.getSpriteUrl(c.modelKey, c.customPhotoUrl);
          const detachSlot = c.id === selectedSupportId ? 'support' : 'leader';
          const abils = (c.abilities && c.abilities.length) ? c.abilities : (c.leadBuffs || []);
          return `
            <div class="leader-attached-card ${isSup ? 'is-support' : ''}">
              <div class="leader-thumb ${isSup ? 'support' : ''}">${cSprite ? `<img src="${esc(cSprite)}" alt="${esc(c.name)}" />` : ''}</div>
              <div class="leader-card-info">
                <div class="leader-card-title">
                  <span class="leader-role-pill ${isSup ? 'support' : 'primary'}">${isSup ? '✚ SUPPORT' : '👑 LEADER'}</span>
                  <strong>${esc(c.name)}</strong>
                  <span class="leader-stat-pill">T${c.stats.T} · ${c.stats.Sv}+${c.stats.Inv ? `/${c.stats.Inv}++` : ''} · ${c.stats.W}W</span>
                  ${c.pts ? `<span class="leader-stat-pill">+${c.pts} pts</span>` : ''}
                  <button type="button" class="btn btn-xs" data-detach-side="${side}" data-detach-slot="${detachSlot}" style="color:var(--danger);margin-left:auto;" title="Detach ${esc(c.name)}">✕ Detach</button>
                </div>
                ${c.coLeadNote ? `<div class="leader-role-note-sm">${esc(c.coLeadNote)}</div>` : ''}
                ${renderCharacterAbilitiesGuideHTML(abils)}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  // =========================================================================
  // 2. HELPERS: FORMATTING, D6 SVG PIPS, TOAST
  // =========================================================================
  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function pct(v, digits = 1) {
    return `${(v * 100).toFixed(digits)}%`;
  }

  function fmt(v, digits = 2) {
    return Number(v || 0).toFixed(digits);
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove('show'), 3200);
  }

  function formatAbilityLabel(ab) {
    if (ab.id === 'ANTI') return `ANTI-${ab.keyword || 'KEYWORD'} ${ab.value || 4}+`;
    let out = ab.id;
    if (ab.value !== undefined && ab.value !== null && ab.value !== '') {
      out += ` ${ab.value}`;
    }
    if (ab.condition) {
      out += ` (${ab.condition})`;
    }
    return out;
  }

  /**
   * Renders a crisp SVG D6 die face (1–6) with authentic pips.
   */
  const PIP_COORDS = {
    1: [[12, 12]],
    2: [[7, 7], [17, 17]],
    3: [[7, 7], [12, 12], [17, 17]],
    4: [[7, 7], [17, 7], [7, 17], [17, 17]],
    5: [[7, 7], [17, 7], [12, 12], [7, 17], [17, 17]],
    6: [[7, 6.5], [17, 6.5], [7, 12], [17, 12], [7, 17.5], [17, 17.5]]
  };

  function renderDieSVG(face, pipColor) {
    const pips = PIP_COORDS[face] || [];
    const fill = pipColor || 'currentColor';
    return `<svg viewBox="0 0 24 24" aria-label="D6 ${face}">
      ${pips.map(([cx, cy]) => `<circle cx="${cx}" cy="${cy}" r="2.2" fill="${fill}"/>`).join('')}
    </svg>`;
  }

  function factionColor(faction) {
    return (DATA.FACTION_META[faction] && DATA.FACTION_META[faction].color) || '#64748b';
  }

  // Exact 2D6 >= target probability for UI display
  function charge2D6Prob(target, reroll) {
    let succ = 0;
    for (let a = 1; a <= 6; a++) {
      for (let b = 1; b <= 6; b++) {
        if (a + b >= target) succ++;
      }
    }
    const p = succ / 36;
    return reroll ? 1 - (1 - p) * (1 - p) : p;
  }

  // =========================================================================
  // 3. CORE RECOMPUTE + RENDER ORCHESTRATOR
  // =========================================================================
  function isDuelMode(mode) {
    return mode === 'duel' || mode === 'melee-duel' || mode === 'shoot-duel';
  }

  function isMultiRoundMode(mode) {
    return isDuelMode(mode) || mode === 'shoot-wipe';
  }

  function getVolleyMode(mode) {
    if (mode === 'duel') return 'both';
    if (mode === 'melee-duel') return 'fighting';
    if (mode === 'shoot-duel' || mode === 'shoot-wipe') return 'shooting';
    return mode;
  }

  let pendingSimulation = null;
  let pendingReplayBenchmarks = [];
  let simulationWorker = null;
  let simulationFallbackTimer = null;
  let simulationWorkerUnavailable = typeof Worker !== 'function' || location.protocol === 'file:';

  function recordReplayBenchmark(timeline, simulation, duel) {
    if (!timeline?.events.length) return;
    const stamp = arenaReplayVersions.get(timeline);
    if (!stamp) return;
    if (isMultiRoundMode(state.mode)) {
      if (!duel?.damageCounts || !Number.isFinite(timeline.totalDmgToB) || timeline.maxHpB !== duel.maxHpB) return;
      let less = 0, more = 0;
      for (const [damage, count] of duel.damageCounts) {
        if (damage < timeline.totalDmgToB) less += count;
        else if (damage > timeline.totalDmgToB) more += count;
      }
      stamp.benchmark = { total: true, trials: duel.trials, mean: duel.avgTotalDmgToB, less, more };
      return;
    }
    if (!simulation || timeline.maxHpB !== simulation.maxTotalHp) return;
    const damage = timeline.maxHpB - timeline.remHpB;
    const { trials } = simulation;
    stamp.benchmark = {
      trials, mean: Math.min(timeline.maxHpB, simulation.summary.meanDmg),
      less: trials - Math.round(trials * ENGINE.calculateTargetOdds(simulation, 'damage', damage)),
      more: Math.round(trials * ENGINE.calculateTargetOdds(simulation, 'damage', damage + 1))
    };
  }

  function renderReplayBenchmark() {
    const root = document.getElementById('arenaReplayExpected');
    if (!root.open || !state.arena) return;
    const timeline = state.arena.timeline;
    const benchmark = arenaReplayVersions.get(timeline)?.benchmark;
    const result = document.getElementById('arenaReplayExpectedResult');
    const text = benchmark
      ? `<p><strong>${benchmark.total ? timeline.totalDmgToB + ' total' : timeline.maxHpB - timeline.remHpB} damage dealt</strong> · ${benchmark.mean.toLocaleString(undefined, { maximumFractionDigits: 2 })} simulated average</p>
        <p>${targetPercent.format(benchmark.less / benchmark.trials)} dealt less · ${targetPercent.format((benchmark.trials - benchmark.less - benchmark.more) / benchmark.trials)} tied · ${targetPercent.format(benchmark.more / benchmark.trials)} dealt more</p>
        <small>Damage to Unit B across ${benchmark.trials.toLocaleString()} simulations of the recorded matchup.</small>`
      : timeline?.clipStart ? 'The damage comparison applies to the full recording.'
      : pendingReplayBenchmarks.includes(timeline) ? 'Waiting for the matchup simulation…'
      : 'This recording has no saved damage comparison.';
    const report = text + replayPhaseMarkup(replayPhaseTotals(timeline), 'Unit A attacks and Unit B saves vs expected');
    if (result.dataset.report !== report) { result.dataset.report = report; result.innerHTML = report; }
  }

  function makeArenaRoll(autoPlayArena) {
    const matchup = {
      attacker: state.attacker,
      defender: state.defender,
      mode: state.mode,
      options: state.options
    };
    state.timeline = ENGINE.rollLiveTimeline(matchup);
    arenaReplayVersions.set(state.timeline, {
      appVersion: APP_VERSION,
      recordedAt: new Date().toISOString(),
      rulesVersion: `${RULES.RULES_VERSION.edition} · ${RULES.RULES_VERSION.dataslate}`,
      dataVersion: (LIVE_ERRATA && LIVE_ERRATA.WAHAPEDIA_TIMESTAMP) || (DATA && DATA.ROSTER_LAST_UPDATED) || '',
      customRules: ENGINE.countActiveRuleOverrides() > 0
    });
    if (pendingSimulation) pendingReplayBenchmarks.push(state.timeline);
    else recordReplayBenchmark(state.timeline, state.simResults, state.duelSim);
    state.lastRoll = state.simResults
      ? arenaRollBreakdown({ ...matchup, mode: getVolleyMode(state.mode) })
      : null;
    if (state.arena) {
      state.arena.setMatchup({
        unitA: state.attacker,
        unitB: state.defender,
        options: state.options,
        mode: state.mode,
        timeline: state.timeline,
        duelSim: state.duelSim,
        autoPlay: Boolean(autoPlayArena)
      });
    }
  }

  function arenaRollBreakdown(volley) {
    return isMultiRoundMode(state.mode)
      ? ENGINE.rollLiveCombat(volley, state.simResults)
      : ENGINE.summarizeTimelineVolley(state.timeline, state.simResults);
  }

  function applyArenaSimulation(request, { volley, duel }) {
    if (pendingSimulation !== request) return;
    pendingSimulation = null;
    state.simResults = volley;
    state.duelSim = duel;
    state.lastRoll = arenaRollBreakdown(request.volley);
    for (const timeline of pendingReplayBenchmarks) recordReplayBenchmark(timeline, volley, duel);
    pendingReplayBenchmarks = [];
    renderReplayBenchmark();
    if (state.arena && state.arena.timeline === state.timeline) {
      state.arena.updateDuelOdds(duel);
    }
    document.getElementById('arenaWorkspace').removeAttribute('data-sim-pending');
    renderArenaResults();
    // Avoid replacing the focused input when results arrive during an edit.
    if (!document.getElementById('attackerPanel').contains(document.activeElement)) renderAttackerPanel();
    if (!document.getElementById('defenderPanel').contains(document.activeElement)) renderDefenderPanel();
  }

  function recomputeAndRender(autoPlayArena) {
    syncSideDetachmentAndStratagems('attacker');
    syncSideDetachmentAndStratagems('defender');
    const matchup = {
      attacker: state.attacker,
      defender: state.defender,
      options: state.options
    };
    const request = {
      volley: { ...matchup, mode: getVolleyMode(state.mode), trials: 16000 },
      duel: isMultiRoundMode(state.mode) ? { ...matchup, mode: state.mode, trials: 10000, trackDamage: true, options: {
        ...state.options,
        oneWayShoot: state.mode === 'shoot-wipe',
        meleeOnly: state.mode === 'melee-duel',
        shootOnly: state.mode === 'shoot-duel' || state.mode === 'shoot-wipe'
      } } : null,
      ruleOverrides: ENGINE.getActiveCoreRuleOverrides()
    };
    if (simulationWorker) simulationWorker.terminate();
    clearTimeout(simulationFallbackTimer);
    pendingSimulation = request;
    pendingReplayBenchmarks = [];
    state.simResults = null;
    state.duelSim = null;
    document.getElementById('arenaWorkspace').setAttribute('data-sim-pending', '');
    makeArenaRoll(autoPlayArena);
    renderAll();

    const simulateOnMainThread = () => {
      simulationWorkerUnavailable = true;
      simulationFallbackTimer = setTimeout(() => {
        if (pendingSimulation !== request) return;
        applyArenaSimulation(request, {
          volley: ENGINE.simulateCombat(request.volley),
          duel: request.duel ? ENGINE.simulateDuel(request.duel) : null
        });
      }, 0);
    };
    if (simulationWorkerUnavailable) {
      simulateOnMainThread();
      return;
    }
    let worker;
    try {
      worker = new Worker(simulationWorkerUrl);
      simulationWorker = worker;
      worker.onmessage = ({ data }) => {
        worker.terminate();
        if (simulationWorker !== worker) return;
        simulationWorker = null;
        applyArenaSimulation(request, data);
      };
      worker.onerror = (event) => {
        event.preventDefault();
        worker.terminate();
        if (simulationWorker !== worker) return;
        simulationWorker = null;
        simulateOnMainThread();
      };
      worker.postMessage(request);
    } catch {
      if (worker) worker.terminate();
      simulationWorker = null;
      simulateOnMainThread();
    }
  }

  function triggerLiveRoll(playArenaAnimation) {
    const isDuel = isDuelMode(state.mode);
    syncSideDetachmentAndStratagems('attacker');
    syncSideDetachmentAndStratagems('defender');
    makeArenaRoll(playArenaAnimation !== false);
    state.squadView = 'rolled';
    if (state.simResults) {
      renderTargetSquadAndFunnel();
      renderLiveDiceTray();
      renderChart();
    }
    const duelLabel = state.mode === 'melee-duel' ? 'melee duel' : (state.mode === 'shoot-duel' ? 'shoot duel' : 'duel');
    if (state.mode === 'shoot-wipe') {
      const tl = state.timeline;
      const dmg = tl && tl.totalDmgToB != null ? tl.totalDmgToB : (tl ? (tl.maxHpB - tl.remHpB) : 0);
      showToast(tl && tl.eliminatedB
        ? `🎯☠️ ${state.attacker.name} eliminated ${state.defender.name} in ${tl.rounds} volley${tl.rounds === 1 ? '' : 's'} (${dmg} total DMG)!`
        : `🎯 ${state.attacker.name} dealt ${dmg} DMG across ${tl ? tl.rounds : 1} volley${(tl && tl.rounds === 1) ? '' : 's'} (${tl ? tl.remHpB : 0}W left)`);
    } else {
      showToast(isDuel
        ? `${state.mode === 'shoot-duel' ? '🎯' : '⚔️'} Rolling live ${duelLabel}: ${state.attacker.name} vs ${state.defender.name}!`
        : (state.lastRoll
          ? `🎲 Rolled: ${state.lastRoll.totalSlain} slain (${state.lastRoll.totalDmg} W) — ${state.lastRoll.luck.luckTier}`
          : '🎲 Rolling a fresh volley while odds calculate.'));
    }
  }

  function syncFirstStrikeButton() {
    const pill = document.getElementById('catalogCountPill');
    if (pill) {
      const fCount = new Set(state.catalog.map((u) => u.faction || 'Custom')).size;
      pill.textContent = `${state.catalog.length.toLocaleString()} Units · ${fCount} Armies`;
    }
    const btn = document.getElementById('btnReverseFirst');
    if (!btn || !state.attacker || !state.defender) return;
    const isDuel = isDuelMode(state.mode);
    const isRev = isDuel && state.options.firstSide === 'B';
    const firstUnit = isRev ? state.defender : state.attacker;
    const shortName = firstUnit.name.length > 18 ? firstUnit.name.slice(0, 17) + '…' : firstUnit.name;
    const lblPrefix = isDuel ? '1st' : ((state.mode === 'shooting' || state.mode === 'shoot-wipe') ? 'Shooter' : 'Attacker');
    btn.textContent = `⇄ ${lblPrefix}: ${shortName}`;
    btn.classList.toggle('reversed', isRev);
  }

  function renderArenaResults() {
    renderTargetOdds();
    const kpiStrip = document.getElementById('kpiStrip');
    const mobileResult = document.getElementById('mobileArenaSummary');
    if (!state.simResults) {
      mobileResult.textContent = 'Calculating matchup…';
      document.getElementById('beginnerMatchupBanner').hidden = true;
      kpiStrip.innerHTML = '';
      return;
    }
    const duel = state.duelSim;
    const summary = state.simResults.summary;
    mobileResult.textContent = duel && isDuelMode(state.mode)
      ? `Unit A wins ${pct(duel.winAProb)} · Unit B wins ${pct(duel.winBProb)}${duel.drawProb > 0 ? ` · Draw ${pct(duel.drawProb)}` : ''}`
      : `Wipe chance ${pct(duel?.wipeProb ?? summary.wipeProb)} · Avg. ${fmt(duel?.avgTotalDmgToB ?? summary.meanDmg, 1)} damage`;
    document.getElementById('beginnerMatchupBanner').hidden = false;
    renderBeginnerMatchupBanner();
    renderKPIStrip();
    renderD6ProbStrips();
    renderTargetSquadAndFunnel();
    renderChart();
    renderLiveDiceTray();
  }

  const targetOddsAmounts = { damage: '8', slain: '3', remaining: '1' };
  const targetPercent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 2 });
  const targetDelta = new Intl.NumberFormat(undefined, { signDisplay: 'exceptZero', maximumFractionDigits: 2 });
  const sharedAttackConditions = ['withinHalfRange', 'movedLe3', 'engaged', 'charged', 'indirectFire', 'indirectSpotted'];
  const COMPARE_TRIALS = 16000;
  const PRECISE_COMPARE_TRIALS = 64000;
  const SWEEP_TRIALS = 4000;
  const MAX_ARENA_DISTANCE = 240;
  let quickCompareJob = null;
  let quickCompareContext = '';
  let preciseCompareContext = '';
  let sweepJob = null;
  let targetsJob = null;
  let benchmarkDefender = null;
  const defenderBenchmarks = new WeakMap();
  let scenariosJob = null;
  let scenarioContext = '';
  let preciseScenarioContext = '';
  let comparisonCard = null;
  const openComparisonDetails = new Set();

  function stopQuickComparison() {
    quickCompareJob?.worker?.terminate();
    quickCompareJob = null;
  }

  function compareWeaponSummary(unit, mode) {
    const names = (unit.weapons || [])
      .filter((w) => w.active && w.count > 0 && (mode === 'both' || mode === w.phase))
      .map((w) => `${w.count}× ${w.name}`);
    return names.length > 3 ? `${names.slice(0, 3).join(', ')} +${names.length - 3}` : (names.join(', ') || 'No active weapons');
  }

  function comparisonRangeBreakpoints(pin, mode) {
    const breaks = new Map();
    const limits = [];
    const add = (range, hint, change) => {
      if (!(range > 0 && range <= MAX_ARENA_DISTANCE)) return;
      if (!breaks.has(range)) breaks.set(range, { hints: new Set(), changes: new Set() });
      breaks.get(range).hints.add(hint);
      if (change) breaks.get(range).changes.add(change);
    };
    const limitAt = (range, hint, change) => {
      if (range >= MAX_ARENA_DISTANCE) return;
      limits.push({ range, change });
      add(Math.floor(range) + 1, hint, change);
    };
    const second = state.compareChallenger;
    for (const [label, unit] of pin ? [['Pinned', pin.unit], [second ? 'Second' : 'Current', second?.unit ?? state.attacker]] : []) {
      for (const weapon of unit.weapons || []) {
        if (weapon.phase !== 'shooting' || !weapon.active || weapon.count <= 0) continue;
        const limit = ENGINE.parseWeaponRangeInches(weapon.range);
        if (limit > 0 && Number.isFinite(limit)) {
          add(limit, 'Weapon limit');
          limitAt(limit, `Past ${limit}″ weapon limit`, `${label} · ${weapon.name} out of range past ${limit}″`);
        }
        const abilities = (weapon.abilities || []).filter((ability) => ['MELTA', 'RAPID FIRE'].includes(ability.id));
        const half = limit / 2;
        if (abilities.length && half > 0 && Number.isFinite(half)) {
          add(half, 'Half range');
          limitAt(half, `Past ${half}″ half range`,
            `${label} · ${weapon.name} loses ${abilities.map((ability) => ability.id === 'MELTA' ? 'Melta' : 'Rapid Fire').join(' and ')} past ${half}″`);
        }
      }
    }
    if (mode === 'both') {
      limitAt(1, 'Past Engagement Range', 'Outside Engagement Range. Fighting requires a successful charge.');
      add(12, 'Charge limit');
      limitAt(12, 'Past charge limit', 'Outside charge range in this preview');
    }
    return { breaks, limits };
  }

  function comparisonBase() {
    return state.compareSetup?.matchup ?? { mode: state.mode, options: state.options, defender: state.defender };
  }

  const defaultComparisonWhatIf = { cover: 'matchup', reroll: 'matchup', wounds: null };

  function readComparisonWhatIf() {
    const input = document.getElementById('quickCompareWounds');
    const raw = Number(input.value);
    return {
      cover: document.getElementById('quickCompareCover').value,
      reroll: document.getElementById('quickCompareReroll').value,
      wounds: input.validity.valid && Number.isSafeInteger(raw) && raw > 0 ? raw : null
    };
  }

  function setComparisonWhatIf(conditions = defaultComparisonWhatIf) {
    document.getElementById('quickCompareCover').value = conditions.cover;
    document.getElementById('quickCompareReroll').value = conditions.reroll;
    document.getElementById('quickCompareWounds').value = conditions.wounds ?? '';
  }

  function comparisonMatchup(target = state.compareTargets[state.compareTargetIndex], conditions = readComparisonWhatIf()) {
    const matchup = comparisonBase();
    const unit = target?.unit ?? matchup.defender;
    const defender = target?.options ?? matchup.options.defender;
    const { cover, reroll, wounds } = conditions;
    return {
      ...matchup, defender: unit, options: {
        ...matchup.options,
        defender: {
          ...defender,
          ...(cover !== 'matchup' ? { inCover: cover === 'on', coverOverride: cover === 'on' } : {}),
          ...(wounds !== null ? { woundedFirstModelHp: wounds } : {})
        },
        ...(reroll !== 'matchup' && getVolleyMode(matchup.mode) === 'both'
          ? { charge: { ...matchup.options.charge, reroll: reroll === 'on' } } : {})
      }
    };
  }

  function comparisonThreshold() {
    const input = document.getElementById('quickCompareThreshold');
    return input.value !== '' && input.validity.valid ? Number(input.value) : null;
  }

  function comparisonReliableChance() {
    const input = document.getElementById('quickCompareReliableChance');
    return input.value !== '' && input.validity.valid ? Number(input.value) / 100 : null;
  }

  function paintReliableDamage(baseline, current, secondLabel) {
    const panel = document.getElementById('quickCompareReliable');
    if (!panel.open) return;
    const result = document.getElementById('quickCompareReliableResult');
    const chance = comparisonReliableChance();
    const markup = chance === null ? '<p>Enter a whole percentage from 1 to 100.</p>'
      : !document.getElementById('quickCompareWounds').validity.valid ? '<p>Correct the starting wounds to estimate reliable outcomes.</p>'
      : !baseline || !current ? '<p>Waiting for the comparison…</p>'
      : `<table aria-label="Reliable outcomes"><caption>Estimated minimum at ${targetPercent.format(chance)} odds</caption>
          <thead><tr><th scope="col">Outcome</th><th scope="col">Pinned</th><th scope="col">${secondLabel}</th></tr></thead>
          <tbody>${[['damage', 'Damage'], ['slain', 'Models slain']].map(([metric, label]) =>
            `<tr><th scope="row">${label}</th>${[baseline, current].map((simulation) => {
              const outcome = ENGINE.reliableOutcome(simulation, metric, chance);
              const [lower] = ENGINE.simulationOddsInterval(outcome.probability, simulation.trials);
              return `<td><strong>${outcome.amount}</strong> <small>${targetPercent.format(outcome.probability)}</small>
                ${outcome.amount > 0 && lower < chance ? `<small class="range-borderline-note">95% lower bound · ${targetPercent.format(lower)}</small>` : ''}</td>`;
            }).join('')}</tr>`).join('')}</tbody></table>`;
    if (result.dataset.markup !== markup) { result.dataset.markup = markup; result.innerHTML = markup; }
  }

  function updateComparisonExportControls() {
    const wounds = document.getElementById('quickCompareWounds');
    const threshold = document.getElementById('quickCompareThreshold');
    const validWounds = wounds.validity.valid;
    const validThreshold = threshold.closest('details').hidden || threshold.validity.valid;
    wounds.setAttribute('aria-invalid', String(!validWounds));
    threshold.setAttribute('aria-invalid', String(!validThreshold));
    document.getElementById('quickCompareReliableChance').setAttribute('aria-invalid', String(comparisonReliableChance() === null));
    document.getElementById('quickCompareWoundsError').hidden = validWounds;
    document.getElementById('quickCompareThresholdError').hidden = validThreshold;
    const valid = validWounds && validThreshold;
    document.getElementById('btnDownloadComparison').disabled = !valid || !comparisonScenarioInputsValid() || comparisonReliableChance() === null;
    document.getElementById('btnDownloadComparisonCard').disabled = !valid || !comparisonCard;
  }

  function comparisonGoal() {
    const ids = state.compareSetup ? ['quickCompareGoal', 'quickCompareAmount'] : ['targetOddsMetric', 'targetOddsAmount'];
    const [goal, amount] = ids.map((id) => document.getElementById(id).value);
    return { goal, amount, validGoal: amount !== '' && Number.isSafeInteger(Number(amount)) && Number(amount) >= 0 };
  }

  function comparisonGoalLabel(goal, amount) {
    const n = Number(amount);
    return {
      damage: `At least ${n} damage`,
      slain: `At least ${n} model${n === 1 ? '' : 's'} slain`,
      remaining: `At most ${n} wound${n === 1 ? '' : 's'} left`
    }[goal];
  }

  function comparisonRuleOverrides() {
    return state.compareSetup?.ruleOverrides ?? ENGINE.getActiveCoreRuleOverrides();
  }

  function comparisonModelCount(unit, options) {
    const models = options?.models ?? unit.models;
    const count = typeof models === 'string' ? Number(models) : models;
    return Number.isSafeInteger(count) && count > 0 ? count : 1;
  }

  function setComparisonRange(range) {
    const select = document.getElementById('quickCompareRange');
    const value = range === null ? '' : String(range);
    if (value && ![...select.options].some((option) => option.value === value)) select.add(new Option(`${range}″`, value));
    select.value = value;
  }

  function syncCompareRange(pin, mode, breaks, currentRange) {
    const field = document.getElementById('quickCompareRangeField');
    const note = document.getElementById('quickCompareRangeNote');
    const select = document.getElementById('quickCompareRange');
    const reset = document.getElementById('btnQuickCompareRangeReset');
    field.hidden = !pin || mode === 'fighting';
    note.hidden = field.hidden;
    if (field.hidden) {
      if (!pin) select.value = '';
      return null;
    }

    const chosen = select.value;
    const presets = [1, 6, 9, 12, 18, 24, 36, 48];
    const choices = new Map(presets.map((range) => [range, `${range}″`]));
    for (const [range, { hints }] of breaks) choices.set(range, `${range}″ · ${[...hints].join(' / ')}`);
    if (Number.isFinite(currentRange) && currentRange > 0) {
      choices.set(currentRange, `${choices.get(currentRange) || `${currentRange}″`} · Matchup distance`);
    }
    if (chosen && !choices.has(Number(chosen))) choices.set(Number(chosen), `${chosen}″`);
    const ranges = [...choices].sort(([a], [b]) => a - b);
    const config = JSON.stringify([currentRange, ranges]);
    if (select.dataset.ranges !== config) {
      select.dataset.ranges = config;
      select.replaceChildren(new Option(currentRange ? `Matchup range (${currentRange}″)` : 'Matchup range', ''));
      for (const [range, label] of ranges) {
        select.add(new Option(label, String(range)));
      }
      select.value = chosen;
    }
    reset.hidden = select.value === '';
    return select.value === '' ? null : Number(select.value);
  }

  function describeRangePreview(mode, distance, baseOptions) {
    if (distance === null) return { mode, options: baseOptions, detail: 'Both builds use the matchup conditions.' };
    const engaged = distance <= 1;
    const canCharge = mode === 'both' && !engaged && distance <= 12;
    const chargeTarget = Math.max(2, Math.ceil(distance - 1));
    const previewMode = mode === 'both' && !engaged && !canCharge ? 'shooting' : mode;
    const options = {
      ...baseOptions,
      combatDistance: distance,
      attacker: { ...baseOptions.attacker, engaged, charged: canCharge },
      defender: { ...baseOptions.defender, engaged },
      charge: { ...baseOptions.charge, enabled: canCharge, distance: chargeTarget }
    };
    let detail = `${distance}″ · Shooting only`;
    if (engaged) detail = `${distance}″ · Starts engaged`;
    else if (canCharge) detail = `${distance}″ · ${chargeTarget}+ charge before fighting`;
    else if (mode === 'both') detail = `${distance}″ · Too far to charge. Shooting only.`;
    return { mode: previewMode, options, detail };
  }

  function buildComparisonRequest(pin, liveMode, range, trials, matchup) {
    const { mode, options: scene, detail } = describeRangePreview(liveMode, range, matchup.options);
    const pinnedOptions = { ...pin.options.attacker };
    const currentUnit = state.compareChallenger?.unit ?? state.attacker;
    const currentOptions = { ...(state.compareChallenger?.options.attacker ?? state.options.attacker) };
    for (const condition of sharedAttackConditions) {
      pinnedOptions[condition] = currentOptions[condition] = scene.attacker[condition];
    }
    const identical = JSON.stringify([pin.unit, pinnedOptions]) === JSON.stringify([currentUnit, currentOptions]);
    const volley = { attacker: pin.unit, defender: matchup.defender, mode, trials, options: { ...scene, attacker: pinnedOptions } };
    const comparisonVolley = !identical
      ? { ...volley, attacker: currentUnit, options: { ...scene, attacker: currentOptions } } : null;
    return { mode, detail, identical, volley, comparisonVolley, currentUnit, currentOptions };
  }

  function stopRangeSweep() {
    stopComparisonRows(sweepJob);
    stopComparisonRows(sweepJob?.refining);
    sweepJob = null;
  }

  function stopComparisonRows(job) {
    if (!job) return;
    job.cancelled = true;
    job.worker?.terminate();
  }

  function runComparisonRows(job, requests, ruleOverrides, paint) {
    const finish = (failed = false) => {
      if (job.cancelled) return;
      job.done = true;
      job.failed = failed;
      paint(job);
    };
    const receive = (row) => {
      if (job.cancelled) return;
      job.rows[row.index] = row;
      paint(job);
    };
    const simulateNext = (indices, position) => {
      if (job.cancelled) return;
      if (position === indices.length) {
        finish();
        return;
      }
      try {
        const index = indices[position];
        const { volley, comparisonVolley } = requests[index];
        const pinned = ENGINE.simulateCombatWithRules(volley, ruleOverrides);
        receive({ index, pinned, current: comparisonVolley ? ENGINE.simulateCombatWithRules(comparisonVolley, ruleOverrides) : pinned });
        setTimeout(() => simulateNext(indices, position + 1), 0);
      } catch {
        finish(true);
      }
    };
    const fallback = () => {
      if (job.cancelled) return;
      job.worker?.terminate();
      job.worker = null;
      const missing = requests.flatMap((_, index) => job.rows[index] ? [] : [index]);
      setTimeout(() => simulateNext(missing, 0), 0);
    };
    if (simulationWorkerUnavailable) {
      fallback();
      return;
    }
    try {
      const worker = new Worker(simulationWorkerUrl);
      job.worker = worker;
      worker.onmessage = ({ data }) => {
        if (job.worker !== worker || job.cancelled) return;
        if (data.sweepRow) receive(data.sweepRow);
        else if (data.sweepDone && job.rows.filter(Boolean).length === requests.length) {
          worker.terminate();
          job.worker = null;
          finish();
        } else fallback();
      };
      worker.onerror = (event) => {
        event.preventDefault();
        if (job.worker === worker) fallback();
      };
      worker.postMessage({ sweep: requests, ruleOverrides });
    } catch {
      fallback();
    }
  }

  function comparisonRowOdds(row, goal, amount) {
    return row ? {
      pinned: ENGINE.calculateTargetOdds(row.pinned, goal, amount),
      current: ENGINE.calculateTargetOdds(row.current, goal, amount)
    } : null;
  }

  function readComparisonScenario() {
    const range = document.getElementById('scenarioRange');
    const wounds = document.getElementById('scenarioWounds');
    const distance = Number(range.value);
    return {
      range: distance >= 1 && distance <= MAX_ARENA_DISTANCE ? distance : null,
      cover: document.getElementById('scenarioCover').value,
      reroll: document.getElementById('scenarioReroll').value,
      wounds: wounds.value !== '' && wounds.validity.valid ? Number(wounds.value) : null
    };
  }

  function comparisonScenarioInputsValid(mode = getVolleyMode(comparisonBase().mode)) {
    return document.getElementById('scenarioWounds').validity.valid &&
      (mode === 'fighting' || document.getElementById('scenarioRange').validity.valid);
  }

  const scenarioPresetStore = 'w40k_11th_scenario_presets_v1';

  function validScenarioSettings(scenario) {
    const choices = ['same', 'on', 'off'];
    return scenario && choices.includes(scenario.cover) && choices.includes(scenario.reroll) &&
      (scenario.range === null || (Number.isFinite(scenario.range) && scenario.range >= 1 && scenario.range <= MAX_ARENA_DISTANCE)) &&
      (scenario.wounds === null || (Number.isSafeInteger(scenario.wounds) && scenario.wounds > 0));
  }

  function validScenarioPresets(items) {
    return Array.isArray(items) && items.length <= 50 &&
      items.every((item) => typeof item?.name === 'string' && item.name && item.name === item.name.trim() &&
        item.name.length <= 60 && validScenarioSettings(item.scenario)) &&
      new Set(items.map(({ name }) => name.toLocaleLowerCase())).size === items.length;
  }

  function bindScenarioPresets() {
    const panel = document.getElementById('scenarioPresets');
    const picker = document.getElementById('scenarioPresetPicker');
    const name = document.getElementById('scenarioPresetName');
    const status = document.getElementById('scenarioPresetStatus');
    const details = document.getElementById('scenarioPresetDetails');
    const apply = document.getElementById('btnApplyScenarioPreset');
    const remove = document.getElementById('btnDeleteScenarioPreset');
    const read = () => {
      try {
        const values = JSON.parse(localStorage.getItem(scenarioPresetStore) ?? '[]');
        if (validScenarioPresets(values)) return values;
      } catch { /* The panel can still be used to create a new preset. */ }
      return [];
    };
    const select = () => {
      const selected = read().find((entry) => entry.name === picker.value)?.scenario;
      apply.disabled = remove.disabled = details.hidden = !selected;
      if (selected) {
        const { range, cover, reroll, wounds } = selected;
        details.textContent = [
          range === null ? 'Distance from A' : `${range}″`,
          { same: 'Cover from A', on: 'In cover', off: 'Out of cover' }[cover],
          { same: 'Charge reroll from A', on: 'Reroll failed charge', off: 'No charge reroll' }[reroll],
          wounds === null ? 'Wounds from A' : `${wounds} W on first model`
        ].join(' · ');
      }
    };
    const refresh = (selected = picker.value) => {
      const entries = read();
      picker.replaceChildren(new Option(entries.length ? 'Choose a preset' : 'No presets saved', ''));
      for (const entry of entries) picker.add(new Option(entry.name, entry.name));
      picker.value = entries.some((entry) => entry.name === selected) ? selected : '';
      select();
    };
    const save = (entries, message, selected = '') => {
      try {
        localStorage.setItem(scenarioPresetStore, JSON.stringify(entries));
        refresh(selected);
        status.textContent = message;
        return true;
      } catch {
        status.textContent = 'Preset storage is unavailable on this device.';
        return false;
      }
    };
    panel.addEventListener('toggle', () => { if (panel.open) refresh(); });
    window.addEventListener('storage', (event) => {
      if (panel.open && (event.key === scenarioPresetStore || event.key === null)) refresh();
    });
    window.addEventListener('scenario-presets-restored', () => { if (panel.open) refresh(); });
    picker.addEventListener('change', select);
    apply.addEventListener('click', () => {
      const item = read().find((entry) => entry.name === picker.value);
      if (!item) { refresh(); return; }
      setComparisonScenario(item.scenario);
      renderQuickComparison();
      status.textContent = `Applied ${item.name} to Scenario B.`;
    });
    document.getElementById('btnSaveScenarioPreset').addEventListener('click', () => {
      const label = name.value.trim();
      const entries = read();
      if (!label || entries.some((item) => item.name.toLocaleLowerCase() === label.toLocaleLowerCase())) {
        status.textContent = 'Enter a new preset name.';
        name.focus();
        return;
      }
      if (!comparisonScenarioInputsValid()) { status.textContent = 'Correct Scenario B before saving the preset.'; return; }
      if (entries.length >= 50) { status.textContent = 'Delete a preset before saving another.'; return; }
      if (save([...entries, { name: label, scenario: readComparisonScenario() }], `Saved ${label}.`, label)) name.value = '';
    });
    remove.addEventListener('click', () => {
      const selected = picker.value;
      if (selected && window.confirm(`Delete preset “${selected}”?`)) {
        save(read().filter((item) => item.name !== selected), `Deleted ${selected}.`);
        picker.focus();
      }
    });
    refresh();
  }

  function setComparisonScenario(scenario) {
    document.getElementById('scenarioRange').value = scenario?.range ?? '';
    document.getElementById('scenarioCover').value = scenario?.cover ?? 'same';
    document.getElementById('scenarioReroll').value = scenario?.reroll ?? 'same';
    document.getElementById('scenarioWounds').value = scenario?.wounds ?? '';
  }

  function stopComparisonScenarios() {
    stopComparisonRows(scenariosJob);
    scenariosJob = null;
  }

  function renderComparisonScenarios(pin, liveMode, previewRange, matchup, conditions) {
    const panel = document.getElementById('quickCompareScenarios');
    panel.hidden = !pin;
    if (!pin || !panel.open) {
      if (!pin || !scenariosJob?.done || scenariosJob.failed) stopComparisonScenarios();
      return;
    }
    const status = document.getElementById('quickCompareScenariosStatus');
    const output = document.getElementById('quickCompareScenariosResult');
    const precision = document.getElementById('btnScenarioPrecision');
    const distance = document.getElementById('scenarioRange');
    const wounds = document.getElementById('scenarioWounds');
    distance.disabled = liveMode === 'fighting';
    document.getElementById('scenarioRangeField').hidden = distance.disabled;
    document.getElementById('scenarioReroll').disabled = liveMode !== 'both';
    const { goal, amount, validGoal } = comparisonGoal();
    const validScenario = comparisonScenarioInputsValid(liveMode);
    const validBaseline = document.getElementById('quickCompareWounds').validity.valid;
    wounds.setAttribute('aria-invalid', String(!wounds.validity.valid));
    distance.setAttribute('aria-invalid', String(!distance.disabled && !distance.validity.valid));
    if (!validScenario || !validBaseline || !validGoal) {
      stopComparisonScenarios();
      precision.hidden = true;
      status.textContent = !validGoal ? 'Enter a goal amount to compare scenarios.'
        : !validBaseline ? 'Correct the starting wounds in Scenario A.'
        : 'Use a distance from 1 to 240 inches and a positive whole number of wounds, or clear the field.';
      output.replaceChildren();
      return;
    }
    const alternate = readComparisonScenario();
    const alternateMatchup = comparisonMatchup(undefined, {
      cover: alternate.cover === 'same' ? conditions.cover : alternate.cover,
      reroll: alternate.reroll === 'same' ? conditions.reroll : alternate.reroll,
      wounds: alternate.wounds ?? conditions.wounds
    });
    const otherRange = distance.disabled ? null : alternate.range ?? previewRange;
    const first = buildComparisonRequest(pin, liveMode, previewRange, SWEEP_TRIALS, matchup);
    const second = buildComparisonRequest(pin, liveMode, otherRange, SWEEP_TRIALS, alternateMatchup);
    const activeOptions = (request) => {
      if (!request || (request.mode === 'both' && request.options.charge?.enabled)) return request;
      const { charge, ...options } = request.options;
      return { ...request, options };
    };
    const configs = [first, second].map(({ volley, comparisonVolley }) => ({
      volley: activeOptions(volley), comparisonVolley: activeOptions(comparisonVolley)
    }));
    const identical = JSON.stringify(configs[0]) === JSON.stringify(configs[1]);
    const rules = comparisonRuleOverrides();
    const context = JSON.stringify([configs, rules]);
    if (scenarioContext !== context) preciseScenarioContext = '';
    scenarioContext = context;
    const precise = preciseScenarioContext === context;
    const trials = precise ? COMPARE_TRIALS : SWEEP_TRIALS;
    const requests = (identical ? configs.slice(0, 1) : configs).map(({ volley, comparisonVolley }, index) => {
      const seed = index === 0 ? 52711 : 81373;
      return { volley: { ...volley, trials, seed }, comparisonVolley: comparisonVolley && { ...comparisonVolley, trials, seed } };
    });
    const key = `${context}|${trials}`;
    precision.hidden = identical;
    precision.setAttribute('aria-pressed', String(precise));
    precision.textContent = precise ? 'Use standard scenario trials' : 'Run more scenario trials';
    const describe = ({ volley }) => {
      const { options, defender, mode } = volley;
      const effective = ENGINE.computeEffectiveDefender(defender, 'shooting', options.defender);
      return [
        mode === 'fighting' ? 'Fighting' : options.combatDistance ? `${options.combatDistance}″` : 'Matchup range',
        mode !== 'fighting' ? (effective.inCover ? 'In cover' : 'Out of cover') : '',
        `${effective.woundedFirstModelHp} W on first model`,
        mode === 'both' && options.charge?.enabled
          ? `${options.charge.distance}+ charge${options.charge.reroll ? ' with reroll' : ''}`
          : liveMode === 'both' && mode === 'shooting' ? 'Shooting only' : ''
      ].filter(Boolean).join(' · ');
    };
    const paint = (job) => {
      const a = comparisonRowOdds(job.rows[0], goal, amount);
      const b = identical ? a : comparisonRowOdds(job.rows[1], goal, amount);
      const message = job.failed ? 'Could not calculate both scenarios. Reopen the panel to retry.'
        : !a || !b ? 'Calculating both scenarios…' : identical ? 'Both scenarios use the same conditions.'
        : `${trials.toLocaleString()} trials per build and scenario.`;
      if (status.textContent !== message) status.textContent = message;
      if (!a || !b) { job.tableMarkup = ''; output.replaceChildren(); return; }
      const row = (label, from, to) => {
        const estimate = identical ? { difference: 0 } : ENGINE.compareSimulationOdds(from, to, trials, trials);
        const pp = (value) => targetDelta.format(value * 100);
        return `<tr><th scope="row">${esc(label)}</th><td>${targetPercent.format(from)}</td><td>${targetPercent.format(to)}</td>
          <td>${pp(estimate.difference)} pp${identical ? '' :
            `<small>95% interval: ${pp(estimate.low)} to ${pp(estimate.high)} pp</small>${estimate.withinNoise ? '<small>Within simulation noise</small>' : ''}`}</td></tr>`;
      };
      const table = `<dl class="comparison-scenario-details"><div><dt>Scenario A</dt><dd>${esc(describe(first))}</dd></div>
        <div><dt>Scenario B</dt><dd>${esc(describe(second))}</dd></div></dl>
        <table aria-label="What-if scenario odds"><caption>${esc(comparisonGoalLabel(goal, amount))}</caption>
          <thead><tr><th scope="col">Build</th><th scope="col">A</th><th scope="col">B</th><th scope="col">B − A</th></tr></thead>
          <tbody>${row(`Pinned · ${pin.savedName || pin.unit.name}`, a.pinned, b.pinned)}
            ${row(`${state.compareChallenger ? 'Second' : 'Current'} · ${state.compareChallenger?.savedName || (state.compareChallenger?.unit ?? state.attacker).name}`, a.current, b.current)}</tbody>
        </table>`;
      if (job.tableMarkup !== table) { job.tableMarkup = table; output.innerHTML = table; }
    };
    if (scenariosJob?.key !== key) {
      stopComparisonScenarios();
      scenariosJob = { key, rows: [], done: false, paint };
      runComparisonRows(scenariosJob, requests, rules, (job) => job.paint(job));
    }
    scenariosJob.paint = paint;
    paint(scenariosJob);
  }

  const rangeChartFrame = { left: 68, right: 618, top: 18, bottom: 160 };

  function comparisonGoalIsExact(simulation, goal, amount) {
    const result = goal === 'remaining' ? simulation.maxTotalHp - Number(amount) : Number(amount);
    const tail = simulation.distributions[goal === 'slain' ? 'slain' : 'damage'].cdfAtLeast;
    return result <= 0 || result >= tail.length;
  }

  function rangeOddsTrials(job, index) {
    return job.refined.has(index) ? COMPARE_TRIALS : SWEEP_TRIALS;
  }

  function rangeOddsInterval(sample, build, trials) {
    const odds = sample[build];
    return sample.exact[build] ? [odds, odds] : ENGINE.simulationOddsInterval(odds, trials);
  }

  function rangeThresholdBorderline(sample, build, threshold, trials) {
    if (threshold === null || threshold === 0 || !sample) return false;
    const [low, high] = rangeOddsInterval(sample, build, trials);
    return low < threshold && high >= threshold;
  }

  function formatRangeBound(bound, threshold) {
    const shown = targetPercent.format(bound);
    if (bound >= threshold || shown !== targetPercent.format(threshold)) return shown;
    return bound.toLocaleString(undefined, { style: 'percent', maximumFractionDigits: 5 });
  }

  function rangeChartX(range, ranges) {
    const { left, right } = rangeChartFrame;
    return left + (range - ranges[0]) / Math.max(1, ranges.at(-1) - ranges[0]) * (right - left);
  }

  function paintComparisonRangeChart(job, samples, selectedRange, threshold) {
    const figure = document.getElementById('quickCompareRangeFigure');
    const canvas = document.getElementById('quickCompareRangeChart');
    const ctx = canvas.getContext('2d');
    figure.hidden = !ctx || !samples?.some(Boolean);
    if (figure.hidden) return;
    const { left, right, top, bottom } = rangeChartFrame;
    const colors = getComputedStyle(canvas);
    const pinned = colors.getPropertyValue('--brass').trim();
    const second = colors.getPropertyValue('--shoot').trim();
    const muted = colors.getPropertyValue('--muted').trim();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = '21px system-ui';
    ctx.fillStyle = muted;
    ctx.strokeStyle = colors.getPropertyValue('--border-strong').trim();
    ctx.lineWidth = 1.5;
    for (const probability of [0, 0.5, 1]) {
      const y = bottom - probability * (bottom - top);
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
      ctx.textAlign = 'right';
      ctx.fillText(targetPercent.format(probability), left - 8, y + 6);
    }
    ctx.textAlign = 'left';
    ctx.fillText(`${job.ranges[0]}″`, left, bottom + 30);
    ctx.textAlign = 'right';
    ctx.fillText(`${job.ranges.at(-1)}″`, right, bottom + 30);
    if (threshold !== null) {
      const y = bottom - threshold * (bottom - top);
      ctx.strokeStyle = colors.getPropertyValue('--fg').trim();
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(left, y);
      ctx.lineTo(right, y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const selected = job.ranges.indexOf(Number(selectedRange));
    if (selected >= 0) {
      const x = rangeChartX(job.ranges[selected], job.ranges);
      ctx.strokeStyle = muted;
      ctx.beginPath();
      ctx.moveTo(x, top);
      ctx.lineTo(x, bottom);
      ctx.stroke();
    }
    for (const [build, color, dash] of [['pinned', pinned, []], ['current', second, [10, 7]]]) {
      ctx.strokeStyle = ctx.fillStyle = color;
      ctx.lineWidth = 3;
      ctx.setLineDash(dash);
      ctx.beginPath();
      let started = false;
      for (const [index, range] of job.ranges.entries()) {
        const point = samples[index];
        if (!point) { started = false; continue; }
        const x = rangeChartX(range, job.ranges);
        const y = bottom - point[build] * (bottom - top);
        if (started) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        started = true;
      }
      ctx.stroke();
      ctx.setLineDash([]);
      samples.forEach((point, index) => {
        if (!point) return;
        ctx.beginPath();
        ctx.arc(rangeChartX(job.ranges[index], job.ranges), bottom - point[build] * (bottom - top), index === selected ? 6 : 4, 0, Math.PI * 2);
        ctx.fill();
        if (threshold !== null && point[build] >= threshold) {
          ctx.beginPath();
          ctx.arc(rangeChartX(job.ranges[index], job.ranges), bottom - point[build] * (bottom - top), build === 'pinned' ? 10 : 8, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (rangeThresholdBorderline(point, build, threshold, rangeOddsTrials(job, index))) {
          const x = rangeChartX(job.ranges[index], job.ranges);
          const y = bottom - point[build] * (bottom - top);
          ctx.beginPath();
          ctx.moveTo(x, y - 11);
          ctx.lineTo(x + 11, y);
          ctx.lineTo(x, y + 11);
          ctx.lineTo(x - 11, y);
          ctx.closePath();
          ctx.stroke();
        }
      });
    }
    document.getElementById('quickCompareChartSecond').textContent = job.secondLabel;
    const choice = document.getElementById('quickCompareChartSelection');
    const point = samples[selected];
    const text = point ? `${selectedRange}″ · Pinned ${targetPercent.format(point.pinned)} · ${job.secondLabel} ${targetPercent.format(point.current)}`
      : selected >= 0 && !job.done ? `${selectedRange}″ · Calculating range odds…` : 'Tap a sample to preview its distance.';
    if (choice.textContent !== text) choice.textContent = text;
    const thresholdSummary = document.getElementById('quickCompareThresholdSummary');
    thresholdSummary.hidden = threshold === null;
    document.getElementById('quickCompareBorderlineLegend').hidden = !samples.some((sample, index) =>
      ['pinned', 'current'].some((slot) => rangeThresholdBorderline(sample, slot, threshold, rangeOddsTrials(job, index))));
    if (threshold !== null) {
      const pinnedHits = samples.filter((sample) => sample?.pinned >= threshold).length;
      const currentHits = samples.filter((sample) => sample?.current >= threshold).length;
      const measured = samples.filter(Boolean).length;
      const summary = `${targetPercent.format(threshold)} threshold · Pinned ${pinnedHits}/${measured} · ${job.secondLabel} ${currentHits}/${measured} sampled distances`;
      if (thresholdSummary.textContent !== summary) thresholdSummary.textContent = summary;
    }
  }

  function paintThresholdReach(job, samples, threshold) {
    const output = document.getElementById('quickCompareThresholdReach');
    output.hidden = !samples?.length || !job.done || job.failed;
    if (output.hidden) return;
    const rows = [['pinned', 'Pinned'], ['current', job.secondLabel]].map(([slot, label]) => {
      const best = samples.reduce((highest, sample, index) => sample[slot] >= samples[highest][slot] ? index : highest, 0);
      const tiedBest = samples.filter((sample) => sample[slot] === samples[best][slot]).length;
      const bestNote = samples[best][slot] === 0 ? '<small>No successes observed at any sample</small>'
        : tiedBest > 1 ? `<small>${tiedBest} samples tie for best odds</small>` : '';
      const bestChoice = `<strong>${label}</strong><button type="button" class="btn btn-sm"
        data-sweep-range="${job.ranges[best]}" aria-label="Preview ${label.toLowerCase()} best sample">
        Best · ${job.ranges[best]}″ · ${targetPercent.format(samples[best][slot])}</button>`;
      if (threshold === null) return `<div>${bestChoice}${bestNote}</div>`;
      const hits = samples.flatMap((sample, index) => sample[slot] >= threshold ? [index] : []);
      const last = hits.at(-1);
      const confirmed = samples.findLastIndex((sample, index) =>
        rangeOddsInterval(sample, slot, rangeOddsTrials(job, index))[0] >= threshold);
      const borderline = job.ranges.findLastIndex((_, index) => index > (last ?? -1) &&
        rangeThresholdBorderline(samples[index], slot, threshold, rangeOddsTrials(job, index)));
      const borderlineChoice = borderline < 0 ? '' : `<button type="button" class="btn btn-sm" data-sweep-range="${job.ranges[borderline]}"
        aria-label="Preview ${label.toLowerCase()} farthest borderline range">Borderline · ${job.ranges[borderline]}″ · ${targetPercent.format(samples[borderline][slot])}</button>
        <small class="range-borderline-note">Estimate below threshold</small>`;
      if (!hits.length) {
        return `<div>${bestChoice}${bestNote}<span>No sampled distance qualifies</span>${borderlineChoice}</div>`;
      }
      const gaps = [];
      for (let i = 1; i < hits.length; i++) {
        const start = hits[i - 1] + 1;
        const end = hits[i] - 1;
        if (start <= end) gaps.push(start === end ? `${job.ranges[start]}″` : `${job.ranges[start]}–${job.ranges[end]}″`);
      }
      return `<div>${best === last ? `<strong>${label}</strong>` : bestChoice}
        <button type="button" class="btn btn-sm" data-sweep-range="${job.ranges[last]}"
        aria-label="Preview ${label.toLowerCase()} farthest qualifying range">${best === last ? 'Best and farthest' : 'Farthest'} · ${job.ranges[last]}″ · ${targetPercent.format(samples[last][slot])}</button>
        ${confirmed < 0 ? '<small>No sample meets the threshold at its lower bound</small>' : confirmed === last
          ? `<small>Lower bound also qualifies · ${formatRangeBound(rangeOddsInterval(samples[last], slot, rangeOddsTrials(job, last))[0], threshold)}</small>`
          : `<button type="button" class="btn btn-sm" data-sweep-range="${job.ranges[confirmed]}"
            aria-label="Preview ${label.toLowerCase()} farthest range by lower bound">Lower bound · ${job.ranges[confirmed]}″ ·
              ${targetPercent.format(rangeOddsInterval(samples[confirmed], slot, rangeOddsTrials(job, confirmed))[0])}</button>`}
        ${rangeThresholdBorderline(samples[last], slot, threshold, rangeOddsTrials(job, last)) ? '<small class="range-borderline-note">Borderline · lower bound below threshold</small>' : ''}
        ${bestNote}${gaps.length ? `<small>Below threshold at samples ${gaps.join(', ')}</small>` : ''}${borderlineChoice}</div>`;
    }).join('');
    const markup = `<h4>Range finder</h4><p>${threshold === null ? 'Set an odds threshold to find the farthest qualifying sample.'
      : `Farthest sample at or above ${targetPercent.format(threshold)}. Lower bounds use a separate 95% interval at each distance.`}</p><div class="range-threshold-reach">${rows}</div>`;
    if (output.dataset.markup !== markup) {
      const active = output.contains(document.activeElement) ? document.activeElement : null;
      const focusLabel = active?.getAttribute('aria-label');
      output.dataset.markup = markup;
      output.innerHTML = markup;
      if (active) {
        const buttons = [...output.querySelectorAll('button')];
        const replacement = buttons.find((button) => button.getAttribute('aria-label') === focusLabel)
          ?? buttons.find((button) => button.dataset.sweepRange === active.dataset.sweepRange) ?? output;
        replacement.focus({ preventScroll: true });
      }
    }
  }

  function paintRangeSweep(job) {
    const { goal, amount, validGoal } = comparisonGoal();
    const validWounds = document.getElementById('quickCompareWounds').validity.valid;
    const showResults = validGoal && validWounds;
    const selectedRange = document.getElementById('quickCompareRange').value;
    const completed = job.rows.filter(Boolean).length;
    const message = !validWounds ? 'Correct the starting wounds to view qualifying ranges.'
      : job.failed ? 'Some ranges could not be calculated. Reopen the sweep to retry.'
      : job.done ? `${SWEEP_TRIALS.toLocaleString()} trials per build and distance${job.refined.size ? ` · ${job.refined.size} refined with ${COMPARE_TRIALS.toLocaleString()} trials` : ''}. Uses the goal above.`
        : `Checking ranges · ${completed} / ${job.cells.length}`;
    if (job.status.textContent !== message) job.status.textContent = message;
    job.invalidGoal.hidden = validGoal;
    job.table.hidden = !showResults;
    const samples = showResults ? job.rows.map((row) => ({
      ...comparisonRowOdds(row, goal, amount),
      exact: { pinned: comparisonGoalIsExact(row.pinned, goal, amount), current: comparisonGoalIsExact(row.current, goal, amount) }
    })) : null;
    const thresholdAmount = comparisonThreshold();
    const threshold = thresholdAmount === null ? null : thresholdAmount / 100;
    paintComparisonRangeChart(job, samples, selectedRange, threshold);
    paintThresholdReach(job, samples, threshold);
    const batch = document.getElementById('quickCompareBatchRefinement');
    const batchButton = document.getElementById('btnRefineBorderlineRanges');
    const batchStatus = document.getElementById('quickCompareBatchStatus');
    const stopBatch = document.getElementById('btnStopRangeBatch');
    const refining = job.refining;
    job.borderline = job.done && !job.failed && threshold !== null && samples
      ? samples.flatMap((sample, index) => !job.refined.has(index) &&
        ['pinned', 'current'].some((slot) => rangeThresholdBorderline(sample, slot, threshold, SWEEP_TRIALS)) ? [index] : [])
      : [];
    const recommendation = job.borderline.length ? ['pinned', 'current'].map((slot) => samples.findLastIndex((sample, index) =>
      rangeOddsInterval(sample, slot, rangeOddsTrials(job, index))[0] >= threshold)) : [];
    job.recommendationRanges = job.borderline.filter((index) => ['pinned', 'current'].some((slot, build) =>
      index > recommendation[build] && rangeThresholdBorderline(samples[index], slot, threshold, SWEEP_TRIALS)));
    const priority = document.getElementById('quickComparePriorityOption');
    priority.hidden = job.borderline.length < 2 || !job.recommendationRanges.length || Boolean(refining) || Boolean(job.unfinishedBatch);
    batch.hidden = !job.borderline.length && !refining?.batch && !job.batchStatus && !job.unfinishedBatch;
    batchButton.hidden = Boolean(job.unfinishedBatch) || (!job.borderline.length && !refining?.batch);
    batchButton.disabled = Boolean(refining);
    batchButton.textContent = refining?.batch ? 'Refining borderline ranges…'
      : `Refine ${job.borderline.length} borderline ${job.borderline.length === 1 ? 'range' : 'ranges'}`;
    stopBatch.hidden = !refining?.batch && !job.unfinishedBatch;
    stopBatch.disabled = Boolean(refining && !refining.batch);
    stopBatch.textContent = refining?.batch ? 'Stop batch'
      : job.unfinishedBatch?.indices.length === 1 ? 'Resume 1 unfinished range'
        : `Resume ${job.unfinishedBatch?.indices.length ?? 0} unfinished ranges`;
    const nextRange = refining?.indices.find((index) => !job.refined.has(index));
    const progress = refining?.batch ? `Refining borderline samples · ${refining.completed} of ${refining.indices.length} distances complete
      ${nextRange == null ? '' : `· Now checking ${job.ranges[nextRange]}″ `}· ${refining.goal}.` : job.batchStatus || '';
    if (batchStatus.textContent !== progress) batchStatus.textContent = progress;
    const explain = document.getElementById('quickCompareRangeExplanation');
    const selected = job.ranges.indexOf(Number(selectedRange));
    const confidence = document.getElementById('quickCompareRangeConfidence');
    const confidenceStatus = document.getElementById('quickCompareRangeConfidenceStatus');
    const refine = document.getElementById('btnRefineComparisonRange');
    const activeSample = samples?.[selected];
    confidence.hidden = threshold === null || !activeSample || !job.done || job.failed;
    if (!confidence.hidden) {
      const trials = rangeOddsTrials(job, selected);
      const describe = (label, slot) => {
        const [low, high] = rangeOddsInterval(activeSample, slot, trials);
        return `${label} ${low === high ? targetPercent.format(low) : `${formatRangeBound(low, threshold)}–${targetPercent.format(high)}`}`;
      };
      const summary = `${job.ranges[selected]}″ · 95% intervals · ${describe('Pinned', 'pinned')} · ${describe(job.secondLabel, 'current')} · ${trials.toLocaleString()} trials per build.`;
      const detail = refining?.batch ? ' Batch refinement in progress.'
        : refining ? ` Running more trials at ${job.ranges[refining.indices[0]]}″…`
          : job.refineFailed === selected ? ' The extra trials failed. Try again.' : '';
      if (confidenceStatus.textContent !== summary + detail) confidenceStatus.textContent = summary + detail;
      const exact = activeSample.exact.pinned && activeSample.exact.current;
      refine.disabled = Boolean(job.refining) || job.refined.has(selected) || exact;
      refine.textContent = exact ? 'Exact outcome for this goal' : job.refined.has(selected)
        ? 'Higher precision applied at this range' : 'Run more trials at selected range';
    }
    explain.hidden = !showResults || selected < 0;
    if (!explain.hidden) {
      const range = job.ranges[selected];
      const previous = job.ranges[selected - 1] ?? 0;
      const changed = job.limits.filter((limit) => previous <= limit.range && range > limit.range)
        .sort((a, b) => a.range - b.range).map(({ change }) => change);
      const { detail } = describeRangePreview(job.liveMode, range, job.matchup.options);
      const explanation = `<strong>${range}″ range conditions</strong><p>${esc(detail)}</p>${changed.length
        ? `<ul aria-label="Changes since the previous sample">${[...new Set(changed)].map((item) => `<li>${esc(item)}</li>`).join('')}</ul>`
        : selected > 0 ? `<p>No weapon or charge breakpoint since ${previous}″.</p>` : ''}`;
      if (explain.dataset.content !== explanation) {
        explain.dataset.content = explanation;
        explain.innerHTML = explanation;
      }
    }
    document.getElementById('btnDownloadRangeChart').disabled = !validGoal || !job.done || job.failed ||
      !document.getElementById('quickCompareThreshold').validity.valid ||
      !document.getElementById('quickCompareWounds').validity.valid;
    const leaderKey = showResults && job.done && !job.failed ? `${goal}|${amount}|${job.refined.size}` : '';
    if (job.leaderKey !== leaderKey) {
      job.leaderKey = leaderKey;
      const switches = [];
      let leader;
      if (leaderKey) {
        samples.forEach(({ pinned, current }, index) => {
          const trials = rangeOddsTrials(job, index);
          const { difference, withinNoise } = ENGINE.compareSimulationOdds(pinned, current, trials, trials);
          if (withinNoise) return;
          const next = difference > 0 ? job.secondLabel : 'Pinned';
          if (leader && next !== leader) {
            const range = job.cells[index].button.dataset.sweepRange;
            switches.push(`<li><button type="button" class="btn btn-sm" data-sweep-range="${range}">${range}″ · ${next} leads</button></li>`);
          }
          leader = next;
        });
      }
      job.leads.innerHTML = switches.length
        ? `<p>Lead changes at sampled distances</p><ul>${switches.join('')}</ul>` : '';
    }
    for (const button of job.panel.querySelectorAll('[data-sweep-range]')) {
      const pressed = String(button.dataset.sweepRange === selectedRange);
      if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
    }
    if (!showResults) return;
    for (const [index, { pinned, current }] of job.cells.entries()) {
      const result = samples[index];
      const pinnedText = result ? targetPercent.format(result.pinned) : '—';
      const currentText = result ? targetPercent.format(result.current) : '—';
      if (pinned.textContent !== pinnedText) pinned.textContent = pinnedText;
      if (current.textContent !== currentText) current.textContent = currentText;
      for (const [cell, slot] of [[pinned, 'pinned'], [current, 'current']]) {
        const probability = result?.[slot];
        const meets = threshold !== null && probability >= threshold;
        const borderline = rangeThresholdBorderline(result, slot, threshold, rangeOddsTrials(job, index));
        cell.classList.toggle('range-threshold-met', meets);
        cell.classList.toggle('range-threshold-borderline', borderline);
        if (meets || borderline) cell.setAttribute('aria-label', `${cell.textContent}, ${meets ? 'meets' : 'below'} ${thresholdAmount}% threshold${borderline ? ', borderline' : ''}`);
        else cell.removeAttribute('aria-label');
      }
    }
  }

  function refineComparisonRange(batch, resume = false) {
    const job = sweepJob;
    if (!job?.done || job.failed || job.refining) return;
    const button = document.getElementById(resume ? 'btnStopRangeBatch' : batch ? 'btnRefineBorderlineRanges' : 'btnRefineComparisonRange');
    const panel = document.getElementById(batch ? 'quickCompareBatchRefinement' : 'quickCompareRangeConfidence');
    if (panel.hidden || button.hidden || button.disabled) return;
    const selected = job.ranges.indexOf(Number(document.getElementById('quickCompareRange').value));
    const indices = (resume ? job.unfinishedBatch.indices : batch ? job.borderline : [selected])
      .filter((index) => index >= 0 && !job.refined.has(index));
    if (!indices.length) return;
    if (batch && !resume && !document.getElementById('quickComparePriorityOption').hidden &&
        document.getElementById('quickComparePrioritizeRanges').checked) {
      const priority = new Set(job.recommendationRanges);
      indices.sort((a, b) => Number(priority.has(b)) - Number(priority.has(a)) || (priority.has(a) ? b - a : a - b));
    }
    const { goal, amount } = comparisonGoal();
    const label = resume ? job.unfinishedBatch.goal : batch ? `${comparisonGoalLabel(goal, amount)} at ${comparisonThreshold()}% odds` : '';
    const refining = { indices, batch, goal: label, completed: 0, rows: [], done: false };
    job.refineFailed = null;
    if (batch) {
      job.batchStatus = '';
      job.unfinishedBatch = null;
    }
    job.refining = refining;
    if (document.activeElement === button) panel.focus({ preventScroll: true });
    paintRangeSweep(job);
    const extraTrials = COMPARE_TRIALS - SWEEP_TRIALS;
    const requests = indices.map((index) => job.requests[index]).map(({ volley, comparisonVolley }) => ({
      volley: { ...volley, trials: extraTrials },
      comparisonVolley: comparisonVolley && { ...comparisonVolley, trials: extraTrials }
    }));
    const combine = (first, second) => ({
      maxTotalHp: first.maxTotalHp,
      distributions: Object.fromEntries(['damage', 'slain'].map((metric) => {
        const original = first.distributions[metric].cdfAtLeast;
        const added = second.distributions[metric].cdfAtLeast;
        const cdfAtLeast = Array.from({ length: Math.max(original.length, added.length) }, (_, i) =>
          (Math.round((original[i] ?? 0) * SWEEP_TRIALS) + Math.round((added[i] ?? 0) * extraTrials)) / COMPARE_TRIALS);
        return [metric, { cdfAtLeast }];
      }))
    });
    runComparisonRows(refining, requests, job.rules, (run) => {
      if (sweepJob !== job || job.refining !== run) return;
      for (const extra of run.rows) {
        const index = indices[extra?.index];
        if (index == null || job.refined.has(index)) continue;
        const base = job.rows[index];
        job.refined.add(index);
        job.rows[index] = { index, pinned: combine(base.pinned, extra.pinned), current: combine(base.current, extra.current) };
        refining.completed++;
      }
      if (run.done) {
        job.refining = null;
        if (batch) {
          job.batchStatus = run.failed
            ? `${refining.completed} of ${indices.length} distances refined. Extra trials failed for the remaining distances.`
            : `Refined ${indices.length} ${indices.length === 1 ? 'distance' : 'distances'} · ${COMPARE_TRIALS.toLocaleString()} trials per build at each.`;
          if (run.failed) job.unfinishedBatch = { indices: indices.filter((index) => !job.refined.has(index)), goal: label };
        } else if (run.failed && !refining.completed) job.refineFailed = indices[0];
        if (job.unfinishedBatch) {
          job.unfinishedBatch.indices = job.unfinishedBatch.indices.filter((index) => !job.refined.has(index));
          if (!job.unfinishedBatch.indices.length) job.unfinishedBatch = null;
        }
      }
      if (job.panel.open && !job.panel.hidden) paintRangeSweep(job);
    });
  }

  function stopOrResumeRangeBatch() {
    const job = sweepJob;
    if (!job?.refining?.batch) {
      if (job?.unfinishedBatch) refineComparisonRange(true, true);
      return;
    }
    const run = job.refining;
    stopComparisonRows(run);
    job.refining = null;
    const remaining = run.indices.filter((index) => !job.refined.has(index));
    job.unfinishedBatch = remaining.length ? { indices: remaining, goal: run.goal } : null;
    job.batchStatus = `Stopped after ${run.completed} of ${run.indices.length} distances. Completed results are kept.`;
    paintRangeSweep(job);
    if (!job.unfinishedBatch) document.getElementById('quickCompareBatchRefinement').focus({ preventScroll: true });
  }

  function renderRangeSweep(pin, liveMode, { breaks, limits }, matchup) {
    const panel = document.getElementById('quickCompareSweep');
    const status = document.getElementById('quickCompareSweepStatus');
    const output = document.getElementById('quickCompareSweepResult');
    panel.hidden = !pin || liveMode === 'fighting';
    if (panel.hidden || !panel.open) {
      if (sweepJob && (!sweepJob.done || sweepJob.failed)) stopRangeSweep();
      return;
    }

    const select = document.getElementById('quickCompareRange');
    const options = [...select.options].filter((option) => option.value);
    const ranges = options.map((option) => Number(option.value));
    const ruleOverrides = comparisonRuleOverrides();
    const second = state.compareChallenger;
    const secondLabel = second ? 'Second' : 'Current';
    const key = JSON.stringify([pin.unit, pin.options.attacker, secondLabel, second?.unit ?? state.attacker,
      second?.options.attacker ?? state.options.attacker, matchup, liveMode, ranges, ruleOverrides]);
    if (sweepJob?.key !== key) {
      stopRangeSweep();
      const sweep = ranges.map((range) => buildComparisonRequest(pin, liveMode, range, SWEEP_TRIALS, matchup));
      const breakpointPanel = document.getElementById('quickCompareBreakpoints');
      const breakpointList = document.getElementById('quickCompareBreakpointList');
      breakpointList.innerHTML = ranges.filter((range) => breaks.get(range)?.changes.size).map((range) =>
        `<li><button type="button" class="btn btn-sm" data-sweep-range="${range}" aria-label="Preview breakpoint at ${range} inches">${range}″</button>
          <ul>${[...breaks.get(range).changes].map((line) => `<li>${esc(line)}</li>`).join('')}</ul></li>`).join('');
      breakpointPanel.hidden = !breakpointList.children.length;
      output.innerHTML = `<p hidden>Enter a target amount above to see range odds.</p>
        <table aria-label="Range sweep target odds">
          <thead><tr><th scope="col">Distance</th><th scope="col">Pinned</th><th scope="col">${secondLabel}</th></tr></thead>
          <tbody>${ranges.map((range, index) => {
            const label = options[index].text.split(' · ').slice(1).join(' · ');
            return `<tr><th scope="row"><button type="button" class="btn btn-sm" data-sweep-range="${range}" aria-label="Preview ${range} inches">${range}″</button>
              ${label ? `<small>${esc(label)}</small>` : ''}</th><td>—</td><td>—</td></tr>`;
          }).join('')}</tbody>
        </table>`;
      const table = output.querySelector('table');
      const cells = [...table.tBodies[0].rows].map((row) => ({
        button: row.querySelector('button'), pinned: row.cells[1], current: row.cells[2]
      }));
      const job = {
        key, panel, status, table, cells, ranges, secondLabel, limits, liveMode, matchup, leads: document.getElementById('quickCompareLeadChanges'),
        invalidGoal: output.querySelector('p'), rows: [], worker: null, done: false, failed: false,
        refined: new Set(), requests: sweep, rules: ruleOverrides
      };
      sweepJob = job;
      runComparisonRows(job, sweep, ruleOverrides, paintRangeSweep);
    }

    paintRangeSweep(sweepJob);
  }

  function paintComparisonTargets(job) {
    const { goal, amount, validGoal } = comparisonGoal();
    const validWounds = document.getElementById('quickCompareWounds').validity.valid;
    const chance = comparisonReliableChance();
    const ranking = document.getElementById('quickCompareTargetRanking');
    const rankedOdds = validGoal && validWounds && job.done && !job.failed && chance !== null
      ? job.rows.map((row) => comparisonRowOdds(row, goal, amount)) : null;
    ranking.hidden = !rankedOdds?.length;
    if (!ranking.hidden) {
      const results = [['pinned', 'Pinned'], ['current', job.secondLabel]].map(([slot, label]) => {
        let weakest = 0;
        let qualifies = 0;
        rankedOdds.forEach((odds, index) => {
          if (odds[slot] >= chance) qualifies++;
          if (odds[slot] < rankedOdds[weakest][slot]) weakest = index;
        });
        const low = rankedOdds[weakest][slot];
        return { label, qualifies, weakest, low, tiedWeakest: rankedOdds.filter((odds) => odds[slot] === low).length };
      }).sort((a, b) => b.qualifies - a.qualifies || b.low - a.low);
      const tied = results[0].qualifies === results[1].qualifies && results[0].low === results[1].low;
      const listTag = tied ? 'ul' : 'ol';
      const markup = `<p>Ranked by defenders meeting the goal at ${targetPercent.format(chance)} odds${tied ? ' · Both builds tied' : ''}</p>
        <${listTag} class="comparison-rank-list">${results.map(({ label, qualifies, weakest, low, tiedWeakest }) =>
          `<li><strong>${label} · ${qualifies}/${rankedOdds.length} defenders</strong>
            <button type="button" class="btn btn-sm" data-comparison-target="${weakest}">${label} weakest · ${esc(job.cells[weakest].button.textContent)} · ${targetPercent.format(low)}</button>
            ${tiedWeakest > 1 ? `<small>${tiedWeakest} defenders tied for weakest</small>` : ''}</li>`).join('')}</${listTag}>`;
      if (ranking.dataset.markup !== markup) { ranking.dataset.markup = markup; ranking.innerHTML = markup; }
    }
    const count = job.rows.filter(Boolean).length;
    const message = !validWounds ? 'Correct the starting wounds to compare defenders.'
      : job.failed ? 'Some defenders could not be calculated. Reopen the shortlist to retry.'
      : !validGoal ? 'Enter a goal amount to compare these defenders.'
        : job.done ? `${job.rangeLabel} · ${SWEEP_TRIALS.toLocaleString()} trials per build and defender.${chance === null ? ' Enter a valid minimum chance to rank the builds.' : ''}`
          : `Checking defenders · ${count} / ${job.cells.length}`;
    if (job.status.textContent !== message) job.status.textContent = message;
    const caption = `${job.rangeLabel} · ${validGoal ? comparisonGoalLabel(goal, amount) : 'Set a goal amount'}. Close results are within simulation noise. Gap is ${job.secondLabel.toLowerCase()} minus pinned.`;
    if (job.caption.textContent !== caption) job.caption.textContent = caption;
    for (const [index, cell] of job.cells.entries()) {
      const odds = validGoal && validWounds ? comparisonRowOdds(job.rows[index], goal, amount) : null;
      const active = String(index === state.compareTargetIndex);
      if (cell.button.getAttribute('aria-pressed') !== active) cell.button.setAttribute('aria-pressed', active);
      cell.button.closest('tr').toggleAttribute('data-selected-defender', active === 'true');
      const pinnedText = odds ? targetPercent.format(odds.pinned) : '—';
      const currentText = odds ? targetPercent.format(odds.current) : '—';
      if (cell.pinned.textContent !== pinnedText) cell.pinned.textContent = pinnedText;
      if (cell.current.textContent !== currentText) cell.current.textContent = currentText;
      let lead = '—';
      let gap = '';
      let tone = '';
      if (odds) {
        const { difference, withinNoise } = ENGINE.compareSimulationOdds(odds.pinned, odds.current, SWEEP_TRIALS, SWEEP_TRIALS);
        const row = job.rows[index];
        const exact = comparisonGoalIsExact(row.pinned, goal, amount) && comparisonGoalIsExact(row.current, goal, amount);
        lead = job.requests[index].identical ? 'Same build' : difference === 0 ? (exact ? 'Tied' : 'Same odds')
          : withinNoise ? 'Close' : difference > 0 ? job.secondLabel : 'Pinned';
        gap = difference === 0 ? '' : `${targetDelta.format(difference * 100)} pp`;
        tone = difference === 0 || withinNoise ? 'close' : difference > 0 ? 'other' : 'pinned';
      }
      if (cell.lead.textContent !== lead) cell.lead.textContent = lead;
      if (cell.gap.textContent !== gap) cell.gap.textContent = gap;
      cell.lead.parentElement.dataset.leadTone = tone;
      cell.lead.title = lead === 'Close' ? 'Within simulation noise' : '';
    }
    paintDefenderDetail(job);
  }

  function paintDefenderDetail(job) {
    const index = state.compareTargetIndex;
    const target = state.compareTargets[index];
    const detail = document.getElementById('quickCompareDefenderDetail');
    detail.hidden = !job || !target;
    if (detail.hidden) return;
    const title = document.getElementById('quickCompareDefenderTitle');
    const request = job.requests[index];
    const options = request.volley.options.defender;
    title.textContent = `${comparisonModelCount(target.unit, options)}× ${target.unit.name} · ${job.rangeLabel}${options.inCover ? ' · In cover' : ''}`;
    const { goal, amount, validGoal } = comparisonGoal();
    const row = job.rows[index];
    const results = document.getElementById('quickCompareDefenderOdds');
    const entries = [['damage', 'shortlistDamageBenchmark'], ['slain', 'shortlistSlainBenchmark']].map(([metric, id]) => {
      const input = document.getElementById(id);
      if (benchmarkDefender !== target) input.value = defenderBenchmarks.get(target)?.[metric] ?? '';
      input.placeholder = String(goal === metric && validGoal ? amount : 1);
      input.setAttribute('aria-invalid', String(!input.validity.valid));
      return { metric, input };
    });
    benchmarkDefender = target;
    const markup = !document.getElementById('quickCompareWounds').validity.valid ? '<p>Correct the starting wounds to compare this defender.</p>'
      : !row ? `<p>${job.failed ? 'Could not calculate this defender.' : 'Calculating defender odds…'}</p>`
      : `<table aria-label="Selected defender odds"><thead><tr><th scope="col">Benchmark</th><th scope="col">Pinned</th>
        <th scope="col">${job.secondLabel}</th><th scope="col">Gap</th></tr></thead><tbody>${entries.map(({ metric, input }) => {
          if (!input.validity.valid) return `<tr><th scope="row">${metric === 'damage' ? 'Damage' : 'Models slain'}</th>
            <td colspan="3">Enter a nonnegative whole number.</td></tr>`;
          const minimum = input.value || input.placeholder;
          const { pinned, current } = comparisonRowOdds(row, metric, minimum);
          const { difference, withinNoise } = ENGINE.compareSimulationOdds(pinned, current, SWEEP_TRIALS, SWEEP_TRIALS);
          const exact = comparisonGoalIsExact(row.pinned, metric, minimum) && comparisonGoalIsExact(row.current, metric, minimum);
          const note = exact && difference === 0 ? (pinned === 1 ? 'Both meet the benchmark' : 'Neither can meet the benchmark')
            : request.identical ? 'Identical builds' : withinNoise ? 'Within simulation noise'
            : difference > 0 ? `${job.secondLabel} leads` : 'Pinned leads';
          return `<tr><th scope="row">${comparisonGoalLabel(metric, minimum)}</th><td>${targetPercent.format(pinned)}</td>
            <td>${targetPercent.format(current)}</td><td>${targetDelta.format(difference * 100)} pp<small>${note}</small></td></tr>`;
        }).join('')}</tbody></table><p class="target-compare-method">${SWEEP_TRIALS.toLocaleString()} trials per build. Gap is ${job.secondLabel.toLowerCase()} minus pinned in percentage points.</p>`;
    if (results.dataset.markup !== markup) {
      results.dataset.markup = markup;
      results.innerHTML = markup;
    }
  }

  function stopComparisonTargets() {
    stopComparisonRows(targetsJob);
    targetsJob = null;
  }

  function renderComparisonTargets(pin, liveMode, range) {
    const panel = document.getElementById('quickCompareTargets');
    const output = document.getElementById('quickCompareTargetsResult');
    const status = document.getElementById('quickCompareTargetsStatus');
    panel.hidden = !pin;
    document.getElementById('btnResetComparisonTarget').hidden = state.compareTargetIndex < 0;
    if (!pin || !panel.open) {
      if (targetsJob && (!targetsJob.done || targetsJob.failed)) stopComparisonTargets();
      return;
    }
    const targets = state.compareTargets;
    if (!targets.length) {
      stopComparisonTargets();
      paintDefenderDetail(null);
      document.getElementById('quickCompareTargetRanking').hidden = true;
      output.textContent = '';
      status.textContent = 'Add a defender to compare both builds at the selected range and goal.';
      return;
    }
    const secondLabel = state.compareChallenger ? 'Second' : 'Current';
    const ruleOverrides = comparisonRuleOverrides();
    const requests = targets.map((target) => buildComparisonRequest(pin, liveMode, range, SWEEP_TRIALS, comparisonMatchup(target)));
    const key = JSON.stringify([secondLabel, targets.map((target) => target.source), requests, ruleOverrides]);
    if (targetsJob?.key !== key) {
      stopComparisonTargets();
      output.innerHTML = `<table aria-label="Defender shortlist odds">
        <caption></caption>
        <thead><tr><th scope="col">Defender</th><th scope="col">Pinned</th><th scope="col">${secondLabel}</th><th scope="col">Lead</th></tr></thead>
        <tbody>${targets.map(({ unit, options, source }, index) => `<tr><th scope="row">
          <button type="button" class="btn btn-sm" data-comparison-target="${index}">${comparisonModelCount(unit, options)}× ${esc(unit.name)}</button>
          <small>${source === 'catalog' ? 'Catalog' : source === 'unit-b' ? 'Unit B snapshot' : 'Saved defender'}${requests[index].volley.options.defender.inCover ? ' · In cover' : ''}</small>
          <button type="button" class="btn btn-sm" data-remove-comparison-target="${index}" aria-label="Remove ${esc(unit.name)} from shortlist">Remove</button>
        </th><td>—</td><td>—</td><td><span data-target-lead>—</span><small data-target-gap></small></td></tr>`).join('')}</tbody>
      </table>`;
      const cells = [...output.querySelector('tbody').rows].map((row) => ({
        button: row.querySelector('[data-comparison-target]'), lead: row.querySelector('[data-target-lead]'), gap: row.querySelector('[data-target-gap]'),
        pinned: row.cells[1], current: row.cells[2]
      }));
      const distance = range ?? comparisonBase().options.combatDistance;
      const rangeLabel = liveMode === 'fighting' ? 'Fighting' : distance > 0 ? `${distance}″` : 'Matchup range';
      targetsJob = { key, status, caption: output.querySelector('caption'), cells, requests, secondLabel, rangeLabel, rows: [], worker: null, done: false, failed: false };
      runComparisonRows(targetsJob, requests, ruleOverrides, paintComparisonTargets);
    }
    paintComparisonTargets(targetsJob);
  }

  function quickComparePoints(unit, loadout, options) {
    const price = window.W40K_ARMY_BUILDER?.computeEntryPoints;
    if (!price || !loadout) return null;
    const units = new Map(state.catalog.map((item) => [item.id, item]));
    const entryPoints = (id, models, wargearChoices) => {
      const entry = units.get(migrateUnitId(id));
      return entry ? price({ models: models || entry.models, wargearChoices }, entry, CODEX) : null;
    };
    const costs = [
      entryPoints(loadout.unitId, unit.models, loadout.weapons.choices),
      ...[loadout.leaderId, loadout.supportId].filter(Boolean).map((id) => entryPoints(id)),
      ...loadout.embarked.map((item) => entryPoints(item.unitId, item.models))
    ];
    if (costs.some((cost) => !Number.isFinite(cost) || cost < 0)) return null;
    return costs.reduce((sum, cost) => sum + cost, 0)
      + (options.enhancements || []).reduce((sum, item) => sum + (Number(item.pts) || 0), 0);
  }

  function compareBuildChanges(pin, current, currentOptions) {
    const changes = [];
    if (pin.unit.models !== current.models) changes.push(`Models ${pin.unit.models} → ${current.models}`);
    const weapons = (unit) => {
      const counts = new Map();
      for (const weapon of unit.weapons || []) {
        if (weapon.active && weapon.count > 0) counts.set(weapon.name, (counts.get(weapon.name) || 0) + weapon.count);
      }
      return counts;
    };
    const pinnedWeapons = weapons(pin.unit);
    const currentWeapons = weapons(current);
    for (const name of new Set([...pinnedWeapons.keys(), ...currentWeapons.keys()])) {
      const before = pinnedWeapons.get(name) || 0;
      const after = currentWeapons.get(name) || 0;
      if (before !== after) changes.push(`${name} ${before} → ${after}`);
    }
    const names = (items) => (items || []).map((item) => item.name).filter(Boolean);
    const features = (unit, opts) => [
      ...names(unit.attachedLeaders),
      ...names(opts.enhancements),
      ...names(opts.detachmentRules),
      ...names(opts.stratagems),
      ...names(ENGINE.getEnrichedUnitAbilities(unit).filter((ability) => opts.activeAbilities?.[ability.id] ?? ability.defaultActive))
    ];
    const oldFeatures = new Set(features(pin.unit, pin.options.attacker));
    const newFeatures = new Set(features(current, currentOptions));
    for (const name of oldFeatures) if (!newFeatures.has(name)) changes.push(`Removed ${name}`);
    for (const name of newFeatures) if (!oldFeatures.has(name)) changes.push(`Added ${name}`);
    return changes;
  }

  function renderQuickComparison() {
    comparisonCard = null;
    document.getElementById('btnDownloadComparisonCard').disabled = true;
    const panel = document.getElementById('quickCompare');
    const pin = state.compareSnapshot;
    if (!panel.open || state.appView !== 'arena') {
      if (quickCompareJob && !quickCompareJob.result) stopQuickComparison();
      if (sweepJob && !sweepJob.done) stopRangeSweep();
      if (targetsJob && !targetsJob.done) stopComparisonTargets();
      if (scenariosJob && !scenariosJob.done) stopComparisonScenarios();
      return;
    }
    document.getElementById('btnQuickComparePin').textContent = pin ? 'Pin current' : 'Pin Unit A';
    document.getElementById('btnQuickCompareClear').hidden = !pin;
    if (pin) document.getElementById('btnResumeComparisonView').hidden = true;
    const second = state.compareChallenger;
    const setup = state.compareSetup;
    const matchup = comparisonMatchup();
    document.getElementById('quickCompareSetup').hidden = !setup;
    document.getElementById('quickCompareSetupName').textContent = setup?.name || '';
    const liveRules = ENGINE.getActiveCoreRuleOverrides();
    document.getElementById('quickCompareSavedRules').hidden = !setup?.ruleOverrides ||
      !Object.entries(setup.ruleOverrides).some(([rule, value]) => liveRules[rule] !== value);
    const targetName = document.getElementById('quickCompareTargetName');
    targetName.textContent = pin ? `Defender · ${comparisonModelCount(matchup.defender, matchup.options.defender)}× ${matchup.defender.name}` : '';
    const contextBar = document.getElementById('quickCompareContext');
    contextBar.hidden = !pin;
    document.getElementById('btnQuickCompareLive').hidden = !second;
    const help = document.getElementById('quickCompareHelp');
    help.hidden = Boolean(pin);
    help.textContent = second
      ? `Second build: ${second.savedName || second.unit.name}. Pin Unit A or choose another saved build as the pin.`
      : 'Pin Unit A, then change its loadout, or choose two saved builds.';
    const status = document.getElementById('quickCompareStatus');
    const output = document.getElementById('quickCompareResult');
    for (const detail of output.querySelectorAll('details[data-compare-detail]')) {
      if (detail.open) openComparisonDetails.add(detail.dataset.compareDetail);
      else openComparisonDetails.delete(detail.dataset.compareDetail);
    }
    const liveMode = getVolleyMode(matchup.mode);
    const conditions = readComparisonWhatIf();
    const varied = conditions.cover !== 'matchup' || conditions.wounds !== null ||
      (liveMode === 'both' && conditions.reroll !== 'matchup');
    document.getElementById('quickCompareWhatIf').hidden = !pin;
    document.getElementById('quickCompareReroll').disabled = liveMode !== 'both';
    const breakpoints = comparisonRangeBreakpoints(pin, liveMode);
    const previewRange = syncCompareRange(pin, liveMode, breakpoints.breaks, matchup.options.combatDistance);
    if (pin) {
      const { goal, amount, validGoal } = comparisonGoal();
      const distance = previewRange ?? matchup.options.combatDistance;
      const range = liveMode === 'fighting' ? 'Fighting' : distance > 0 ? `${distance}″` : 'Matchup range';
      contextBar.lastElementChild.textContent = `${range} · ${validGoal ? comparisonGoalLabel(goal, amount) : 'Set a goal amount'}`;
    }
    const tools = document.getElementById('quickCompareTools');
    tools.hidden = !pin;
    document.getElementById('quickCompareReliable').hidden = !pin;
    renderRangeSweep(pin, liveMode, breakpoints, matchup);
    renderComparisonTargets(pin, liveMode, previewRange);
    renderComparisonScenarios(pin, liveMode, previewRange, matchup, conditions);
    updateComparisonExportControls();
    if (!pin) {
      stopQuickComparison();
      stopRangeSweep();
      stopComparisonTargets();
      quickCompareContext = preciseCompareContext = '';
      openComparisonDetails.clear();
      status.textContent = '';
      output.textContent = '';
      return;
    }
    const scenario = buildComparisonRequest(pin, liveMode, previewRange, COMPARE_TRIALS, matchup);
    const rerollChanged = conditions.reroll !== 'matchup' && liveMode === 'both';
    const chargeActive = scenario.mode === 'both' && scenario.volley.options.charge?.enabled;
    const effectiveWounds = conditions.wounds === null ? null
      : ENGINE.computeEffectiveDefender(matchup.defender, 'shooting', matchup.options.defender).woundedFirstModelHp;
    const conditionSummary = [
      conditions.cover !== 'matchup' ? (matchup.options.defender.inCover ? 'Defender in cover' : 'Defender out of cover') : '',
      rerollChanged && chargeActive ? (matchup.options.charge.reroll ? 'Charge reroll on' : 'Charge reroll off') : '',
      effectiveWounds !== null ? `${effectiveWounds} ${effectiveWounds === 1 ? 'wound' : 'wounds'} on first model` : ''
    ].filter(Boolean);
    document.getElementById('quickCompareWhatIfStatus').textContent = [
      ...conditionSummary,
      effectiveWounds < conditions.wounds ? 'Limited to the defender’s wounds per model.' : '',
      rerollChanged && !chargeActive ? 'Select a range with a charge roll to apply the reroll setting.' : ''
    ].filter(Boolean).join(' · ');
    const ruleOverrides = comparisonRuleOverrides();
    const useLiveMatchup = !setup && state.compareTargetIndex < 0;
    const liveSample = useLiveMatchup && !varied;
    const context = JSON.stringify([Boolean(second), liveSample, scenario.volley, scenario.comparisonVolley, previewRange, ruleOverrides]);
    if (quickCompareContext !== context) preciseCompareContext = '';
    quickCompareContext = context;
    const precise = preciseCompareContext === context;
    const trials = precise ? PRECISE_COMPARE_TRIALS : COMPARE_TRIALS;
    const { mode, detail: previewDetail, identical, currentUnit, currentOptions } = scenario;
    const secondLabel = second ? 'Second' : 'Current';
    document.getElementById('quickCompareRangeNote').textContent = previewDetail;
    const reuseLive = liveSample && !second && previewRange === null && !precise;
    const request = {
      volley: { ...scenario.volley, trials },
      ruleOverrides
    };
    if (!reuseLive && scenario.comparisonVolley) {
      request.comparisonVolley = { ...scenario.comparisonVolley, trials };
    }
    const key = `${context}|${trials}`;
    if (identical && reuseLive) {
      stopQuickComparison();
      if (state.simResults) quickCompareJob = { key, result: { volley: state.simResults } };
    } else if (quickCompareJob?.key !== key) {
      stopQuickComparison();
      const job = { key, worker: null, result: null, failed: false };
      quickCompareJob = job;
      const finish = (result) => {
        if (job !== quickCompareJob) return;
        job.result = result || null;
        job.failed = !result;
        renderQuickComparison();
      };
      const simulate = () => setTimeout(() => {
        if (job !== quickCompareJob) return;
        try {
          finish({
            volley: ENGINE.simulateCombatWithRules(request.volley, ruleOverrides),
            comparison: request.comparisonVolley ? ENGINE.simulateCombatWithRules(request.comparisonVolley, ruleOverrides) : null
          });
        } catch {
          finish(null);
        }
      }, 0);
      if (simulationWorkerUnavailable) simulate();
      else {
        try {
          const worker = new Worker(simulationWorkerUrl);
          job.worker = worker;
          worker.onmessage = ({ data }) => {
            worker.terminate();
            job.worker = null;
            if (data?.volley && (!request.comparisonVolley || data.comparison)) finish(data);
            else simulate();
          };
          worker.onerror = (event) => {
            event.preventDefault();
            worker.terminate();
            job.worker = null;
            simulate();
          };
          worker.postMessage(request);
        } catch {
          job.worker?.terminate();
          simulate();
        }
      }
    }
    const baseline = quickCompareJob?.result?.volley;
    const current = reuseLive ? state.simResults : (identical ? baseline : quickCompareJob?.result?.comparison);
    paintReliableDamage(baseline, current, secondLabel);
    document.getElementById('btnQuickComparePrecision').hidden = precise;
    document.getElementById('btnQuickCompareStandard').hidden = !precise;
    if (!baseline || !current) {
      status.textContent = quickCompareJob?.failed
        ? 'Could not calculate the pinned build. Reopen Compare loadouts to retry.'
        : (precise ? `Running ${trials.toLocaleString()} trials per build…` : 'Calculating comparison…');
      output.textContent = '';
      return;
    }
    status.textContent = [identical ? 'Both columns use the same build.' : '',
      precise ? `Higher precision · ${trials.toLocaleString()} trials per build.` : ''].filter(Boolean).join(' ');
    const { goal, amount, validGoal } = comparisonGoal();
    const goalLabel = comparisonGoalLabel(goal, amount);
    const p1 = ENGINE.calculateTargetOdds(baseline, goal, amount);
    const p2 = ENGINE.calculateTargetOdds(current, goal, amount);
    if (validGoal && p1 !== null && p2 !== null) {
      const distance = previewRange ?? matchup.options.combatDistance;
      const phase = { shooting: 'Shooting', both: 'Shoot and fight', fighting: 'Fighting' }[mode];
      const effective = baseline.effDefShoot;
      const describeBuild = (label, unit, name, sim, odds) => ({
        label, name: name || unit.name, odds, wipe: sim.summary.wipeProb, trials: sim.trials,
        loadout: `${comparisonModelCount(unit)}× · ${compareWeaponSummary(unit, mode)}`
      });
      comparisonCard = {
        name: state.compareSetup?.name || 'Loadout comparison',
        defender: `${comparisonModelCount(matchup.defender, matchup.options.defender)}× ${matchup.defender.name}`,
        distance: mode !== 'fighting' && distance > 0 ? `${distance}″ · ${phase}` : phase,
        goal: goalLabel,
        conditions: [
          mode !== 'fighting' ? (effective.inCover ? 'In cover' : 'Out of cover') : '',
          `${effective.woundedFirstModelHp}/${effective.W} wounds on first model`,
          baseline.useChargeCheck ? `${baseline.chargeTarget}+ charge${scenario.volley.options.charge?.reroll ? ' with reroll' : ''}` : ''
        ].filter(Boolean).join(' · '),
        builds: [
          describeBuild('Pinned', pin.unit, pin.savedName, baseline, p1),
          describeBuild(secondLabel, currentUnit, second?.savedName, current, p2)
        ]
      };
      updateComparisonExportControls();
    }
    const detailAttrs = (id) => `data-compare-detail="${id}" ${openComparisonDetails.has(id) ? 'open' : ''}`;
    const row = (label, a, b) => {
      const { difference, withinNoise } = ENGINE.compareSimulationOdds(a, b, baseline.trials, current.trials);
      const delta = targetDelta.format(difference * 100);
      return `<tr><th scope="row">${esc(label)}</th><td>${targetPercent.format(a)}</td><td>${targetPercent.format(b)}</td>
        <td>${delta} pp${!identical && withinNoise ? '<small>Within noise</small>' : ''}</td></tr>`;
    };
    const build = (label, unit, sim, savedName) => {
      const blocked = sim.shootEffList.filter((profile) => profile.outOfRange);
      const halfRange = previewRange === null ? [] : sim.shootEffList.filter((profile) => !profile.outOfRange)
        .flatMap((profile) => profile.abilityStatus.filter((ability) => ['MELTA', 'RAPID FIRE'].includes(ability.id))
          .map((ability) => `${profile.weapon.name} · ${ability.id} · ${ability.reason || (ability.active ? 'Active' : 'Inactive')}`));
      return `<div><strong>${label}</strong><span>${comparisonModelCount(unit)}× ${esc(unit.name)}</span>
        ${savedName ? `<small>${esc(savedName)}</small>` : ''}
        <small>${esc(compareWeaponSummary(unit, mode))}</small>
        ${halfRange.length ? `<details ${detailAttrs(label + '-half')}><summary>Half-range bonuses</summary><ul>${halfRange.map((line) => `<li>${esc(line)}</li>`).join('')}</ul></details>` : ''}
        ${blocked.length ? `<details ${detailAttrs(label + '-blocked')}><summary>${blocked.length} blocked</summary><ul>${blocked.map((profile) =>
          `<li>${esc(profile.weapon.name)} · ${esc(profile.outOfRangeReason)}</li>`).join('')}</ul></details>` : ''}</div>`;
    };
    const changes = compareBuildChanges(pin, currentUnit, currentOptions);
    const pinPoints = pin.arenaPoints > 0 && Number.isFinite(pin.arenaPoints) ? pin.arenaPoints : quickComparePoints(pin.unit, pin.loadout, pin.options.attacker);
    const currentPoints = second?.arenaPoints > 0 && Number.isFinite(second.arenaPoints) ? second.arenaPoints
      : quickComparePoints(currentUnit, second?.loadout ?? {
      unitId: state.attackerId, leaderId: state.attackerLeaderId, supportId: state.attackerSupportId,
      embarked: state.attackerEmbarked, weapons: { choices: state.atkWargearChoices }
    }, currentOptions);
    if (pinPoints != null && currentPoints != null && pinPoints !== currentPoints) changes.push(`Points ${pinPoints} → ${currentPoints}`);
    const metric = (label, pinned, live) => `<dt>${label}</dt><dd>${pinned}</dd><dd>${live}</dd>`;
    const efficiency = (average, points) => points > 0 ? fmt(average * 100 / points, 2) : '—';
    const points = (value) => value > 0 ? value.toLocaleString() : '—';
    const efficiencyDistance = previewRange ?? matchup.options.combatDistance;
    const efficiencyContext = [
      `${baseline.startModels}× ${matchup.defender.name}`,
      previewRange !== null ? previewDetail : mode !== 'fighting' && efficiencyDistance > 0 ? `${efficiencyDistance}″` : '',
      mode === 'fighting' ? 'Fighting' : baseline.effDefShoot.inCover ? 'In cover' : 'Out of cover'
    ].filter(Boolean).join(' · ');
    const outcome = (sim) => {
      const zero = sim.distributions.damage.pmf[0];
      const wipe = sim.summary.wipeProb;
      return [zero, Math.max(0, 1 - zero - wipe), wipe];
    };
    const baselineOutcome = outcome(baseline);
    const currentOutcome = outcome(current);
    const chanceBar = (p) => `<span class="target-compare-probability"><span aria-hidden="true" style="width:${Math.min(100, Math.max(0, p * 100))}%"></span>${targetPercent.format(p)}</span>`;
    const closeGoal = !identical && p1 !== null && p2 !== null &&
      ENGINE.compareSimulationOdds(p1, p2, baseline.trials, current.trials).withinNoise;
    output.innerHTML = `
      ${changes.length ? `<details class="target-compare-changes" ${detailAttrs('changes')}>
        <summary>What changed (${changes.length})</summary><ul>${changes.map((change) => `<li>${esc(change)}</li>`).join('')}</ul></details>` : ''}
      <div class="target-compare-loadouts">${build('Pinned', pin.unit, baseline, pin.savedName)}${build(secondLabel, currentUnit, current, second?.savedName)}</div>
      <table aria-label="${useLiveMatchup ? 'Builds against current Unit B' : `Builds against ${esc(matchup.defender.name)}`}">
        <thead><tr><th scope="col">Target odds</th><th scope="col">Pinned</th><th scope="col">${secondLabel}</th><th scope="col">Change</th></tr></thead>
        <tbody>
          ${p1 !== null && p2 !== null ? row(goalLabel, p1, p2) : ''}
          ${row('Wipe', baseline.summary.wipeProb, current.summary.wipeProb)}
          ${row('Survives', 1 - baseline.summary.wipeProb, 1 - current.summary.wipeProb)}
        </tbody>
      </table>
      <details class="target-compare-metrics" ${detailAttrs('metrics')}>
        <summary>Damage and efficiency</summary>
        <p class="target-compare-method">${esc(efficiencyContext)}</p>
        <dl><dt class="target-compare-metrics-heading">Averages</dt><dd>Pinned</dd><dd>${secondLabel}</dd>
          ${metric('Damage dealt', fmt(baseline.summary.meanDmg), fmt(current.summary.meanDmg))}
          ${metric('Models slain', fmt(baseline.summary.meanSlain), fmt(current.summary.meanSlain))}
          ${metric('Build points', points(pinPoints), points(currentPoints))}
          ${metric('Damage / 100 pts', efficiency(baseline.summary.meanDmg, pinPoints), efficiency(current.summary.meanDmg, currentPoints))}
          ${metric('Models slain / 100 pts', efficiency(baseline.summary.meanSlain, pinPoints), efficiency(current.summary.meanSlain, currentPoints))}
        </dl>
        ${!(pinPoints > 0 && currentPoints > 0) ? '<p class="target-compare-method">Per-100-point averages need a points cost for the build.</p>' : ''}
      </details>
      <details class="target-compare-metrics" ${detailAttrs('distribution')}>
        <summary>Damage distribution</summary>
        <table aria-label="Damage distribution by outcome">
          <thead><tr><th scope="col">Outcome</th><th scope="col">Pinned</th><th scope="col">${secondLabel}</th></tr></thead>
          <tbody>${['Zero damage', 'Damaged, survives', 'Wiped'].map((label, index) =>
            `<tr><th scope="row">${label}</th><td>${chanceBar(baselineOutcome[index])}</td><td>${chanceBar(currentOutcome[index])}</td></tr>`).join('')}</tbody>
        </table>
      </details>
      ${!identical ? '<p class="target-compare-method">Change is in percentage points (pp). Within noise means the 95% interval includes zero.</p>' : ''}
      ${closeGoal && !precise ? '<p class="target-compare-method">The selected goal is close. More trials can narrow the uncertainty.</p>' : ''}`;
  }

  function renderTargetOdds() {
    const goal = document.getElementById('targetOddsMetric').value;
    const amount = document.getElementById('targetOddsAmount').value;
    const result = document.getElementById('targetOddsResult');
    const context = document.getElementById('targetOddsContext');
    const phase = { shooting: 'one shooting volley', fighting: 'one Fight phase', both: 'one shooting and fighting sequence' }[getVolleyMode(state.mode)];
    const replay = importedArenaTimelines.has(state.arena?.timeline);
    context.textContent = `${replay ? 'Live matchup · ' : ''}${state.attacker.name} → ${state.defender.name} · ${phase}`;
    renderQuickComparison();
    if (!state.simResults) {
      result.textContent = 'Calculating odds…';
      return;
    }
    const chance = ENGINE.calculateTargetOdds(state.simResults, goal, amount);
    if (chance === null) {
      result.textContent = 'Enter a whole number of 0 or more.';
      return;
    }
    const detail = goal === 'remaining' ? ' · includes a wipe' : '';
    const percent = targetPercent.format(chance);
    result.innerHTML = `<strong>${percent}</strong> <span>${state.simResults.trials.toLocaleString()} simulated trials${detail}</span>`;
  }

  let mobileCatalogLabels = '';
  function syncMobileArenaControls() {
    const selectA = document.getElementById('mobileArenaAttacker');
    const selectB = document.getElementById('mobileArenaDefender');
    const labels = state.catalog.map(({ id, name, faction }) => `${id}:${name}:${faction}`).join('\n');
    if (labels !== mobileCatalogLabels) {
      const options = buildUnitOptionsHTML(null, { faction: 'ALL', query: '' }, true);
      selectA.innerHTML = options;
      selectB.innerHTML = options;
      mobileCatalogLabels = labels;
    }
    selectA.value = state.attackerId;
    selectB.value = state.defenderId;
    document.getElementById('arenaQuickUnitA').textContent = selectA.selectedOptions[0]?.textContent || state.attacker.name;
    document.getElementById('arenaQuickUnitB').textContent = selectB.selectedOptions[0]?.textContent || state.defender.name;
    document.getElementById('mobileArenaMode').value = state.mode;
  }

  function renderAll() {
    syncPhaseButtons();
    syncFirstStrikeButton();
    syncMobileArenaControls();
    renderAttackerPanel();
    renderDefenderPanel();
    renderArenaResults();
    if (state.activeDeck === 'benchmark') renderTargetBenchmarkMatrix();
    if (state.activeDeck === 'durability') renderDurabilityMatrix();
    if (state.activeDeck === 'focusfire') renderFocusFirePanel();
    if (state.activeDeck === 'splitfire') renderSplitFirePanel();
    if (state.activeDeck === 'alphastrike') renderAlphaStrikePanel();
    if (state.activeDeck === 'counters') renderCounterOptimizerPanel();
    if (state.activeDeck === 'poptransport') renderPopTransportPanel();
    if (state.activeDeck === 'overwatch') renderOverwatchTrapPanel();
    if (state.activeDeck === 'killmap') renderKillHeatmapPanel();
    if (state.activeDeck === 'compare') renderBuildComparePanel();
    if (state.activeDeck === 'attrition') renderAttritionPanel();
    if (state.activeDeck === 'roi') renderBuffRoiPanel();
  }

  function renderSavedArmyUnitPickerHTML(side) {
    if (!state.armyBuilder || !Array.isArray(state.armyBuilder.armies)) return '';
    const armiesWithUnits = state.armyBuilder.armies.filter((a) => a && Array.isArray(a.entries) && a.entries.length > 0);
    if (!armiesWithUnits.length) return '';
    const selId = side === 'attacker' ? 'selAtkSavedArmyUnit' : 'selDefSavedArmyUnit';
    const catMap = new Map(state.catalog.map((u) => [u.id, u]));
    const optGroups = armiesWithUnits.map((army) => {
      const opts = army.entries.map((entry) => {
        const u = catMap.get(entry.unitId);
        if (!u) return '';
        const attached = army.entries.filter((x) => x.attachedToEntryId === entry.entryId).map((x) => catMap.get(x.unitId)).filter(Boolean);
        const ldrTxt = attached.length ? ` + ${attached.map((c) => c.name).join(' + ')}` : '';
        return `<option value="${esc(army.id)}::${esc(entry.entryId)}">${entry.models}× ${esc(u.name)}${esc(ldrTxt)}</option>`;
      }).filter(Boolean).join('');
      if (!opts) return '';
      return `<optgroup label="🛡️ ${esc(army.name || 'Saved Army')} (${esc(army.faction)})">${opts}</optgroup>`;
    }).filter(Boolean).join('');
    if (!optGroups) return '';
    return `
      <div class="saved-army-pick-row">
        <select id="${selId}" aria-label="Load Unit ${side === 'attacker' ? 'A' : 'B'} from Saved Battle Forge Army" title="Load a configured unit (with custom wargear, enhancements, Leaders &amp; Detachment) straight from your Battle Forge armies">
          <option value="">🛡️ Load from Saved Army…</option>
          ${optGroups}
        </select>
      </div>
    `;
  }

  function loadSavedArmyEntryIntoArena(side, armyId, entryId) {
    if (!state.armyBuilder || !window.W40K_ARMY_BUILDER) return;
    const AB = window.W40K_ARMY_BUILDER;
    const army = (state.armyBuilder.armies || []).find((a) => a.id === armyId);
    if (!army) return;
    const entry = (army.entries || []).find((e) => e.entryId === entryId);
    if (!entry) return;
    const catMap = new Map(state.catalog.map((u) => [u.id, u]));
    const u = catMap.get(entry.unitId);
    if (!u) return;
    const cfg = AB.buildConfiguredUnitForEntry(entry, u, CODEX);
    const sendUnit = cfg.unit || u;
    const selectedDets = AB.getSelectedDetachments(army, CODEX);
    const allEnh = AB.getAllSelectedEnhancements(selectedDets);
    const activeDet = selectedDets[0] || null;
    const attachedEntries = (army.entries || []).filter((x) => x.attachedToEntryId === entry.entryId);
    const attachedUnits = attachedEntries.map((x) => catMap.get(x.unitId)).filter(Boolean);
    const embarkedEntries = (army.entries || []).filter((x) => x.embarkedInEntryId === entry.entryId);
    const embarkedList = embarkedEntries.map((x) => {
      const pu = catMap.get(x.unitId);
      return pu ? { unit: pu, models: x.models || pu.models || 1 } : null;
    }).filter(Boolean);
    const enhIds = [entry.enhancementId, ...attachedEntries.map((x) => x.enhancementId)].filter(Boolean);
    const enhObjs = enhIds.map((eid) => {
      const detEn = allEnh.find((x) => x.id === eid);
      return state.enhancementCatalog.find((x) => x.id === eid) || (detEn ? resolveCatalogEnhancementForDet(detEn, u.faction) : null);
    }).filter(Boolean);
    if (typeof state.armyBuilder.onSendToArena === 'function') {
      state.armyBuilder.onSendToArena(side === 'attacker' ? 'A' : 'B', sendUnit, entry.models, enhObjs, activeDet, attachedUnits, embarkedList);
    }
  }

  function renderTargetBenchmarkMatrix() {
    const root = document.getElementById('targetBenchmarkRoot');
    if (!root || !state.attacker || !ENGINE.runTargetBenchmark) return;
    const volleyMode = getVolleyMode(state.mode);
    const modeLbl = volleyMode === 'shooting' ? 'Shooting' : (volleyMode === 'fighting' ? 'Fighting' : 'Shoot → Fight');
    const rows = ENGINE.runTargetBenchmark({
      attacker: state.attacker,
      mode: volleyMode,
      options: state.options,
      trials: 2500,
      seed: 40900,
      defenderConditions: {
        inCover: state.benchmarkDefCover,
        armorOfContempt: state.benchmarkDefAoc
      }
    });
    const atkPts = Math.max(1, Number(state.attacker.pts) || 100);
    const benchUnitMap = {
      'bench-geq': 'am-cadian-shock',
      'bench-meq': 'sm-intercessor-squad',
      'bench-teq': 'sm-terminator-squad',
      'bench-cust': 'custodes-guard',
      'bench-light-veh': 'space--impulsor',
      'bench-tank': 'am-leman-russ',
      'bench-knight': 'ik-knight-paladin'
    };

    root.innerHTML = `
      <div class="bench-head">
        <div class="bench-title-wrap">
          <strong>🎯 ${esc(state.attacker.models)}× ${esc(state.attacker.name)} (${atkPts} pts) vs 7 Standard 40K Target Profiles · ${esc(modeLbl)}</strong>
          <span>Includes your active Leaders, Enhancements, Detachment, Stratagems, Firing Deck${state.options.combatDistance ? `, Range (${state.options.combatDistance}")` : ''}${(state.options.attacker.engaged || (state.options.combatDistance != null && Number(state.options.combatDistance) <= 1)) ? ' · ⚔️ In Engagement Range (No [BLAST])' : ''}.</span>
        </div>
        <div class="bench-controls">
          <button type="button" class="toggle-chip ${state.benchmarkDefCover ? 'def-on' : ''}" id="btnBenchCover">
            <span class="dot"></span> Targets in Cover (BS -1)
          </button>
          <button type="button" class="toggle-chip ${state.benchmarkDefAoc ? 'def-on' : ''}" id="btnBenchAoc">
            <span class="dot"></span> Targets w/ AoC (-1 AP)
          </button>
        </div>
      </div>
      <div class="bench-table-wrap">
        <table class="bench-table mob-bench-cards">
          <thead>
            <tr>
              <th>Target Profile</th>
              <th>Avg Damage</th>
              <th>Avg Slain</th>
              <th>Wipe %</th>
              <th>Pts Value Killed</th>
              <th>Pts Efficiency</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((r) => {
              const effCls = r.efficiency >= 0.85 ? 'great' : (r.efficiency >= 0.45 ? 'ok' : 'low');
              const barCol = r.wipeProb >= 0.65 ? 'var(--success)' : (r.dmgPct >= 50 ? 'var(--primary)' : 'var(--shoot)');
              const testId = benchUnitMap[r.target.id] || '';
              return `
                <tr>
                  <td data-mb-col="profile">
                    <div><span class="bench-code">${esc(r.target.code)}</span><strong>${esc(r.target.label)}</strong></div>
                    <div class="bench-sub">${esc(r.target.subtitle)} · ${r.target.pts} pts</div>
                  </td>
                  <td data-mb-col="dmg" class="mono">
                    <strong>${fmt(r.meanDmg, 1)}</strong> / ${r.totalHp} W <span style="color:var(--muted);">(${Math.round(r.dmgPct)}%)</span>
                    <div class="bench-bar-track"><div class="bench-bar-fill" style="width:${Math.round(r.dmgPct)}%;background:${barCol};"></div></div>
                  </td>
                  <td data-mb-col="stat" data-mb-lbl="Slain" class="mono"><span><strong>${fmt(r.meanSlain, 1)}</strong>/${r.target.models}</span></td>
                  <td data-mb-col="stat" data-mb-lbl="Wipe" class="mono"><strong>${pct(r.wipeProb, 0)}</strong></td>
                  <td data-mb-col="stat" data-mb-lbl="Value" class="mono">~${Math.round(r.ptsValue)} pts</td>
                  <td data-mb-col="stat" data-mb-lbl="Eff."><span class="bench-eff-pill ${effCls}">${r.efficiency.toFixed(2)}×</span></td>
                  <td data-mb-col="act">
                    ${testId ? `<button type="button" class="btn btn-xs" data-bench-test="${esc(testId)}" data-bench-models="${r.target.models}" title="Load a real matching ${esc(r.target.label)} datasheet as Unit B">⚔️ Test</button>` : ''}
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;

    const cBtn = root.querySelector('#btnBenchCover');
    if (cBtn) cBtn.addEventListener('click', () => { state.benchmarkDefCover = !state.benchmarkDefCover; renderTargetBenchmarkMatrix(); });
    const aBtn = root.querySelector('#btnBenchAoc');
    if (aBtn) aBtn.addEventListener('click', () => { state.benchmarkDefAoc = !state.benchmarkDefAoc; renderTargetBenchmarkMatrix(); });
    root.querySelectorAll('[data-bench-test]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = btn.dataset.benchTest;
        const m = parseInt(btn.dataset.benchModels, 10) || 1;
        const found = state.catalog.find((x) => x.id === uid) || state.catalog.find((x) => x.id.includes(uid.split('-').slice(-1)[0]));
        if (found) {
          state.defenderFilter = { faction: 'ALL', query: '' };
          loadDefender(found.id, false);
          state.options.defender.models = Math.max(1, Math.min(30, m));
          state.options.defender.inCover = state.benchmarkDefCover;
          state.options.defender.armorOfContempt = state.benchmarkDefAoc;
          recomputeAndRender(true);
          showToast(`⚔️ Loaded ${m}× ${found.name} as Unit B for live battle!`);
        }
      });
    });
  }

  function renderDurabilityMatrix() {
    const root = document.getElementById('durabilityMatrixRoot');
    if (!root || !ENGINE.runDurabilityMatrix) return;
    if (!state.durabilitySide) state.durabilitySide = 'defender';
    const isUnitA = state.durabilitySide === 'attacker';
    const unit = isUnitA ? state.attacker : state.defender;
    if (!unit) return;
    const rawOpts = isUnitA ? (state.options.attacker || {}) : (state.options.defender || {});
    const defOpts = {
      ...rawOpts,
      models: isUnitA ? (unit.models || 1) : (rawOpts.models || unit.models || 1)
    };
    const res = ENGINE.runDurabilityMatrix({
      defender: unit,
      defenderOptions: defOpts,
      trials: 1400,
      seed: 41500
    });
    const activeBuffs = [
      defOpts.inCover ? 'Cover (BS -1)' : '',
      defOpts.stealth ? 'Stealth' : '',
      defOpts.armorOfContempt ? 'AoC (-1 AP)' : '',
      defOpts.fnp ? `FNP ${defOpts.fnp}+` : '',
      defOpts.damageMod === 'half' ? 'Half Dmg' : (defOpts.damageMod === 'minus1' ? '-1 Dmg' : '')
    ].filter(Boolean);

    const shortNm = (nm, fb) => {
      const s = String(nm || fb || '').trim();
      return s.length > 18 ? `${s.slice(0, 17).trimEnd()}…` : s;
    };

    root.innerHTML = `
      <div class="bench-head">
        <div class="bench-title-wrap">
          <strong>🛡️ ${esc(res.startModels)}× ${esc(unit.name)} (${Math.round(res.defenderPts)} pts · ${res.totalHp} W · ${res.startOc} OC) vs 12 Competitive Meta Threats</strong>
          <span>Includes attached Leaders, Enhancements, Detachment &amp; active defensive buffs${activeBuffs.length ? ` (${esc(activeBuffs.join(' · '))})` : ' (none active — see Best 1-CP Strat column)'}.</span>
        </div>
        <div class="bench-controls">
          <div class="tab-strip">
            <button type="button" class="tab-btn ${!isUnitA ? 'active' : ''}" data-dur-side="defender">🛡️ Test Unit B (${esc(shortNm(state.defender && state.defender.name, 'Def'))})</button>
            <button type="button" class="tab-btn ${isUnitA ? 'active' : ''}" data-dur-side="attacker">⚔️ Test Unit A (${esc(shortNm(state.attacker && state.attacker.name, 'Atk'))})</button>
          </div>
        </div>
      </div>

      <div class="ff-kpi-grid" style="margin:10px 0;">
        <div class="ff-kpi">
          <span class="ff-kpi-lbl">Avg Survival Rate (12 Threats)</span>
          <strong class="ff-kpi-val" style="color:${res.avgSurvivalProb >= 0.7 ? 'var(--success)' : (res.avgSurvivalProb >= 0.4 ? 'var(--primary)' : 'var(--danger)')};">${pct(res.avgSurvivalProb, 0)}</strong>
          <span class="ff-kpi-sub">${res.threatsWiping} / ${res.rows.length} threats have ≥50% wipe odds</span>
        </div>
        <div class="ff-kpi">
          <span class="ff-kpi-lbl">Avg Remaining OC After Volley</span>
          <strong class="ff-kpi-val">${fmt(res.avgRemOc, 1)} <small>/ ${res.startOc} OC</small></strong>
          <span class="ff-kpi-sub">${res.startOc > 0 ? `${Math.round((res.avgRemOc / res.startOc) * 100)}% OC retained` : '0 OC unit'}</span>
        </div>
        <div class="ff-kpi">
          <span class="ff-kpi-lbl">Toughest Matchup</span>
          ${(() => {
            const worst = res.rows.slice().sort((a, b) => b.ptsLost - a.ptsLost)[0];
            return worst
              ? `<strong class="ff-kpi-val" style="font-size:15px;color:var(--danger);">${esc(worst.threat.label)}</strong><span class="ff-kpi-sub">${pct(worst.wipeProb, 0)} wipe · ~${Math.round(worst.ptsLost)} pts lost</span>`
              : `<strong class="ff-kpi-val">—</strong>`;
          })()}
        </div>
        <div class="ff-kpi">
          <span class="ff-kpi-lbl">Best Overall 1-CP Save</span>
          ${(() => {
            const byStrat = new Map();
            for (const r of res.rows) {
              if (!r.bestStrat || r.bestStrat.ptsSaved < 2) continue;
              const cur = byStrat.get(r.bestStrat.label) || { label: r.bestStrat.label, wins: 0, totalSaved: 0 };
              cur.wins += 1;
              cur.totalSaved += r.bestStrat.ptsSaved;
              byStrat.set(r.bestStrat.label, cur);
            }
            const top = [...byStrat.values()].sort((a, b) => (b.totalSaved - a.totalSaved) || (b.wins - a.wins))[0];
            return top
              ? `<strong class="ff-kpi-val" style="font-size:15px;color:var(--primary);">${esc(top.label)}</strong><span class="ff-kpi-sub">Best vs ${top.wins} threat${top.wins === 1 ? '' : 's'} (avg ~${Math.round(top.totalSaved / top.wins)} pts saved)</span>`
              : `<strong class="ff-kpi-val" style="font-size:15px;">Already Maxed</strong><span class="ff-kpi-sub">Core defensive buffs active</span>`;
          })()}
        </div>
      </div>

      <div class="bench-table-wrap">
        <table class="bench-table mob-bench-cards">
          <thead>
            <tr>
              <th>Incoming Meta Threat</th>
              <th>Avg Damage Taken</th>
              <th>Surviving</th>
              <th>Survival %</th>
              <th>Rem OC</th>
              <th>Best 1-CP Save</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            ${res.rows.map((r) => {
              const survCls = r.survivalProb >= 0.75 ? 'great' : (r.survivalProb >= 0.35 ? 'ok' : 'low');
              const barCol = r.survivalProb >= 0.75 ? 'var(--success)' : (r.survivalProb >= 0.35 ? 'var(--primary)' : 'var(--danger)');
              const survPct = Math.round(r.survivalProb * 100);
              return `
                <tr>
                  <td data-mb-col="profile">
                    <div><span class="bench-code">${esc(r.threat.code)}</span><strong>${esc(r.threat.label)}</strong></div>
                    <div class="bench-sub">${r.simMode === 'fighting' ? '🗡️ Melee' : '🔫 Ranged'} · ${esc(r.threat.subtitle)} · ${r.threat.pts} pts</div>
                  </td>
                  <td data-mb-col="dmg" class="mono">
                    <strong>${fmt(r.meanDmg, 1)}</strong> / ${r.totalHp} W <span style="color:var(--muted);">(${Math.round(r.dmgPct)}%)</span>
                    <div class="bench-bar-track"><div class="bench-bar-fill" style="width:${Math.max(4, 100 - Math.round(r.dmgPct))}%;background:${barCol};"></div></div>
                  </td>
                  <td data-mb-col="stat" data-mb-lbl="Alive" class="mono"><span style="white-space:nowrap;"><strong>${fmt(r.survModels, 1)}</strong>/${res.startModels}</span></td>
                  <td data-mb-col="stat" data-mb-lbl="Survive"><span class="bench-eff-pill ${survCls}">${survPct}%</span></td>
                  <td data-mb-col="stat" data-mb-lbl="Rem OC" class="mono">${fmt(r.remOc, 1)} OC</td>
                  <td data-mb-col="stat" data-mb-lbl="Best CP" class="mono">
                    ${r.bestStrat && r.bestStrat.ptsSaved >= 2
                      ? `<strong>${esc(r.bestStrat.label)}</strong> <span class="bench-sub">(saves ~${Math.round(r.bestStrat.ptsSaved)} pts)</span>`
                      : `<span class="bench-sub">${esc((r.bestStrat && r.bestStrat.label) || '—')}</span>`}
                  </td>
                  <td data-mb-col="act">
                    ${r.threat.testUnitId ? `<button type="button" class="btn btn-xs" data-dur-duel="${esc(r.threat.testUnitId)}" data-dur-models="${r.threat.models}" data-dur-phase="${r.simMode}" title="Load ${esc(r.threat.label)} as Unit A against your unit">⚔️ Duel</button>` : ''}
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    `;

    root.querySelectorAll('[data-dur-side]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.durabilitySide = btn.dataset.durSide === 'attacker' ? 'attacker' : 'defender';
        renderDurabilityMatrix();
      });
    });
    root.querySelectorAll('[data-dur-duel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const uid = btn.dataset.durDuel;
        const m = parseInt(btn.dataset.durModels, 10) || 1;
        const ph = btn.dataset.durPhase === 'fighting' ? 'fighting' : 'shooting';
        const found = state.catalog.find((x) => x.id === uid) || state.catalog.find((x) => x.id.includes(uid.split('-').slice(-1)[0]));
        if (found) {
          if (state.durabilitySide === 'attacker' && state.attacker) {
            // Move tested Unit A into Defender slot so the threat fires AT it!
            const testedId = state.attackerId;
            const testedM = state.attacker.models || 1;
            loadDefender(testedId, false);
            state.options.defender.models = testedM;
          }
          state.attackerFilter = { faction: 'ALL', query: '' };
          loadAttacker(found.id, false);
          setAttackerModelCount(Math.max(1, Math.min(30, m)));
          state.mode = ph;
          recomputeAndRender(true);
          showToast(`🛡️ Testing ${state.defender.name} vs ${m}× ${found.name} (${ph})!`);
        }
      });
    });
  }

  function buildScaledFocusFireUnit(slot) {
    const customU = slot === 3 ? state.focusFireUnit3CustomUnit : state.focusFireUnit2CustomUnit;
    const unitId = slot === 3 ? state.focusFireUnit3Id : state.focusFireUnit2Id;
    const modelsPref = slot === 3 ? state.focusFireUnit3Models : state.focusFireUnit2Models;
    if (customU) {
      const cu = deepClone(customU);
      const targetModels = Math.max(1, Math.min(30, Number(modelsPref) || cu.models || 1));
      if (targetModels !== cu.models) {
        const baseM = Math.max(1, Number(cu._baseModels || cu.models) || 1);
        const ratio = targetModels / baseM;
        cu.models = targetModels;
        if (cu.pts) cu.pts = Math.max(10, Math.round((Number(cu._basePts || cu.pts) || 0) * ratio));
        (cu.weapons || []).forEach((w) => {
          const bc = w._baseCount != null ? w._baseCount : (Number(w.count) || 0);
          if (bc <= 0) return;
          w.count = bc === baseM ? targetModels : Math.max(1, Math.round(bc * ratio));
        });
      }
      return cu;
    }
    const base = deepClone(getCatalogUnit(unitId));
    const baseM = Math.max(1, Number(base.models) || 1);
    const basePts = Number(base.pts) || 0;
    base._baseModels = baseM;
    base._basePts = basePts;
    (base.weapons || []).forEach((w) => { w._baseCount = Math.max(0, Number(w.count) || 0); });
    const targetModels = modelsPref != null
      ? Math.max(1, Math.min(30, Number(modelsPref) || baseM))
      : baseM;
    if (targetModels !== baseM) {
      const ratio = targetModels / baseM;
      base.models = targetModels;
      if (basePts) base.pts = Math.max(10, Math.round(basePts * ratio));
      (base.weapons || []).forEach((w) => {
        if (w._baseCount <= 0) return;
        w.count = w._baseCount === baseM ? targetModels : Math.max(1, Math.round(w._baseCount * ratio));
      });
    }
    return base;
  }

  function renderFocusFirePanel() {
    const root = document.getElementById('focusFireRoot');
    if (!root || !state.attacker || !state.defender || !ENGINE.simulateFocusFire) return;

    const unit2 = buildScaledFocusFireUnit(2);
    const unit2Opts = state.focusFireUnit2Opts
      ? deepClone(state.focusFireUnit2Opts)
      : { activeAbilities: initAbilityMap(unit2) };
    const use3 = Boolean(state.focusFireUnit3Enabled);
    const unit3 = use3 ? buildScaledFocusFireUnit(3) : null;
    const unit3Opts = use3
      ? (state.focusFireUnit3Opts ? deepClone(state.focusFireUnit3Opts) : { activeAbilities: initAbilityMap(unit3) })
      : null;
    const ffMode = state.focusFireMode || 'shooting';

    const attackersArr = use3 ? [state.attacker, unit2, unit3] : [state.attacker, unit2];
    const optsArr = use3 ? [state.options.attacker, unit2Opts, unit3Opts] : [state.options.attacker, unit2Opts];

    const res = ENGINE.simulateFocusFire({
      attackers: attackersArr,
      attackerOptions: optsArr,
      defender: state.defender,
      defenderOptions: state.options.defender,
      mode: ffMode,
      combatDistance: state.options.combatDistance,
      trials: 4000,
      seed: 40200
    });
    if (!res) return;

    const u1 = res.attackers[0];
    const u2 = res.attackers[1];
    const u3 = res.attackers[2] || null;
    const comb = res.combined;
    const maxHp = Math.max(1, res.maxTotalHp);
    const p1Pct = Math.min(100, (u1.meanDmg / maxHp) * 100);
    const p2Pct = Math.min(100 - p1Pct, (u2.meanDmg / maxHp) * 100);
    const p3Pct = u3 ? Math.min(100 - p1Pct - p2Pct, (u3.meanDmg / maxHp) * 100) : 0;
    const wipeLift = Math.max(0, (comb.wipeProb - u1.soloWipeProb) * 100);

    const allFactions = Object.keys(DATA.FACTION_META || {}).sort();
    const listForFac = (fac) => {
      const f = fac === 'ALL' ? state.catalog : state.catalog.filter((u) => u.faction === fac);
      return f.length ? f : state.catalog;
    };
    const safeList2 = listForFac(state.focusFireUnit2Faction);
    const safeList3 = listForFac(state.focusFireUnit3Faction);

    const buildSavedArmySelect = (idAttr, slotNum) => {
      if (!state.armyBuilder || !Array.isArray(state.armyBuilder.armies)) return '';
      const armiesWithUnits = state.armyBuilder.armies.filter((a) => a && Array.isArray(a.entries) && a.entries.length > 0);
      if (!armiesWithUnits.length) return '';
      const catMap = new Map(state.catalog.map((u) => [u.id, u]));
      const groups = armiesWithUnits.map((army) => {
        const opts = army.entries.map((entry) => {
          const u = catMap.get(entry.unitId);
          return u ? `<option value="${esc(army.id)}::${esc(entry.entryId)}">${entry.models}× ${esc(u.name)}</option>` : '';
        }).filter(Boolean).join('');
        return opts ? `<optgroup label="🛡️ ${esc(army.name || 'Saved Army')} (${esc(army.faction)})">${opts}</optgroup>` : '';
      }).filter(Boolean).join('');
      if (!groups) return '';
      return `
        <select id="${idAttr}" class="ff-select" aria-label="Load Attacker ${slotNum} from Saved Battle Forge Army">
          <option value="">🛡️ Load #${slotNum} from Saved Army…</option>
          ${groups}
        </select>
      `;
    };

    root.innerHTML = `
      <div class="ff-panel">
        <div class="ff-head">
          <div class="bench-title-wrap">
            <strong>🔥 Focus Fire (${use3 ? '3-vs-1' : '2-vs-1'} Combined Volley) → ${esc(state.options.defender.models)}× ${esc(state.defender.name)} (${res.maxTotalHp} W)</strong>
            <span>Sequential 40K damage carry-over: <strong>Unit A</strong> hits first, then <strong>${use3 ? 'Attackers #2 → #3' : 'Attacker #2'}</strong> ${use3 ? 'finish' : 'finishes'} off survivors with live <code>[BLAST]</code> &amp; <code>[CLEAVE]</code> recalculation.</span>
          </div>
          <div class="ff-mode-pills">
            <button type="button" class="preset-pill ${ffMode === 'shooting' ? 'active-pill' : ''}" data-ff-mode="shooting">🎯 Shooting</button>
            <button type="button" class="preset-pill ${ffMode === 'fighting' ? 'active-pill' : ''}" data-ff-mode="fighting">⚔️ Fighting</button>
            <button type="button" class="preset-pill ${ffMode === 'both' ? 'active-pill' : ''}" data-ff-mode="both">💥 Shoot → Fight</button>
            <button type="button" class="btn btn-xs ${use3 ? 'bf-rm-btn' : 'btn-primary'}" id="btnFfToggleUnit3">
              ${use3 ? '✕ Remove #3' : '＋ Add 3rd Unit (3v1)'}
            </button>
          </div>
        </div>

        <div class="ff-controls">
          <span class="ff-lbl">Attacker #2:</span>
          <select id="selFfFaction" class="ff-select" aria-label="Filter Attacker 2 Faction">
            <option value="ALL" ${state.focusFireUnit2Faction === 'ALL' ? 'selected' : ''}>All 29 Factions</option>
            ${allFactions.map((f) => `<option value="${esc(f)}" ${state.focusFireUnit2Faction === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}
          </select>
          <select id="selFfUnit2" class="ff-select ff-select-wide" aria-label="Choose Attacker 2 Unit">
            ${safeList2.map((u) => `<option value="${esc(u.id)}" ${u.id === unit2.id ? 'selected' : ''}>${esc(u.name)} (${esc(u.faction)} · ${u.pts || 0} pts)</option>`).join('')}
          </select>
          <div class="ff-model-step">
            <button type="button" class="btn btn-xs" data-ff-m-step="-1" data-ff-slot="2" aria-label="Decrease Attacker 2 models">−</button>
            <span><strong>${unit2.models}</strong>×</span>
            <button type="button" class="btn btn-xs" data-ff-m-step="1" data-ff-slot="2" aria-label="Increase Attacker 2 models">+</button>
          </div>
          ${buildSavedArmySelect('selFfSavedArmy', 2)}
        </div>

        ${use3 && unit3 ? `
          <div class="ff-controls ff-controls-3">
            <span class="ff-lbl" style="color:#c084fc;">Attacker #3:</span>
            <select id="selFfFaction3" class="ff-select" aria-label="Filter Attacker 3 Faction">
              <option value="ALL" ${state.focusFireUnit3Faction === 'ALL' ? 'selected' : ''}>All 29 Factions</option>
              ${allFactions.map((f) => `<option value="${esc(f)}" ${state.focusFireUnit3Faction === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}
            </select>
            <select id="selFfUnit3" class="ff-select ff-select-wide" aria-label="Choose Attacker 3 Unit">
              ${safeList3.map((u) => `<option value="${esc(u.id)}" ${u.id === unit3.id ? 'selected' : ''}>${esc(u.name)} (${esc(u.faction)} · ${u.pts || 0} pts)</option>`).join('')}
            </select>
            <div class="ff-model-step">
              <button type="button" class="btn btn-xs" data-ff-m-step="-1" data-ff-slot="3" aria-label="Decrease Attacker 3 models">−</button>
              <span><strong>${unit3.models}</strong>×</span>
              <button type="button" class="btn btn-xs" data-ff-m-step="1" data-ff-slot="3" aria-label="Increase Attacker 3 models">+</button>
            </div>
            ${buildSavedArmySelect('selFfSavedArmy3', 3)}
          </div>
        ` : ''}

        <div class="ff-kpi-grid">
          <div class="ff-kpi">
            <span class="ff-kpi-lbl">Combined Wipe %</span>
            <strong class="ff-kpi-val" style="color:${comb.wipeProb >= 0.5 ? 'var(--success)' : 'var(--primary)'};">${pct(comb.wipeProb, 1)}</strong>
            <span class="ff-kpi-sub">+${wipeLift.toFixed(1)}% vs Unit A solo (${pct(u1.soloWipeProb, 1)})</span>
          </div>
          <div class="ff-kpi">
            <span class="ff-kpi-lbl">Combined Damage</span>
            <strong class="ff-kpi-val">${fmt(comb.meanDmg, 1)} <small>/ ${res.maxTotalHp} W</small></strong>
            <span class="ff-kpi-sub">${Math.round(comb.dmgPct)}% of target total HP</span>
          </div>
          <div class="ff-kpi">
            <span class="ff-kpi-lbl">Combined Slain</span>
            <strong class="ff-kpi-val">${fmt(comb.meanSlain, 1)} <small>/ ${res.startModels}</small></strong>
            <span class="ff-kpi-sub">Below Half-Strength: ${pct(comb.belowHalfProb, 0)}</span>
          </div>
          <div class="ff-kpi">
            <span class="ff-kpi-lbl">Points Trade</span>
            <strong class="ff-kpi-val">~${Math.round(comb.ptsKilled)} pts</strong>
            <span class="ff-kpi-sub">Invested: ${res.totalAtkPts} pts vs ${res.defPts} pts target</span>
          </div>
        </div>

        <div class="ff-contrib-wrap">
          <div class="ff-contrib-legend">
            <span><i class="ff-dot ff-dot-1"></i> #1 ${esc(u1.models)}× ${esc(u1.name)}: <strong>${fmt(u1.meanDmg, 1)} W</strong> (${Math.round(p1Pct)}%)</span>
            <span><i class="ff-dot ff-dot-2"></i> #2 ${esc(u2.models)}× ${esc(u2.name)}: <strong>${fmt(u2.meanDmg, 1)} W</strong> (${Math.round(p2Pct)}%)</span>
            ${u3 ? `<span><i class="ff-dot ff-dot-3"></i> #3 ${esc(u3.models)}× ${esc(u3.name)}: <strong>${fmt(u3.meanDmg, 1)} W</strong> (${Math.round(p3Pct)}%)</span>` : ''}
            <span><i class="ff-dot ff-dot-rem"></i> Target Left: <strong>${fmt(Math.max(0, res.maxTotalHp - comb.meanDmg), 1)} W</strong></span>
          </div>
          <div class="ff-bar-track" role="img" aria-label="Combined damage breakdown bar">
            <div class="ff-bar-seg ff-bar-1" style="width:${p1Pct.toFixed(1)}%;"></div>
            <div class="ff-bar-seg ff-bar-2" style="width:${p2Pct.toFixed(1)}%;"></div>
            ${u3 ? `<div class="ff-bar-seg ff-bar-3" style="width:${p3Pct.toFixed(1)}%;"></div>` : ''}
          </div>
        </div>

        <div class="bench-table-wrap">
          <table class="bench-table ff-table">
            <thead>
              <tr>
                <th>Wave / Attacker</th>
                <th>Pts</th>
                <th>Avg Dmg</th>
                <th>Slain</th>
                <th>Wipe</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><span class="bench-code">#1</span><strong>${esc(u1.models)}× ${esc(u1.name)}</strong> <span class="bench-sub" style="display:inline;">(${esc(u1.faction)})</span></td>
                <td class="mono">${u1.pts} pts</td>
                <td class="mono"><strong>${fmt(u1.meanDmg, 1)} W</strong></td>
                <td class="mono"><strong>${fmt(u1.meanSlain, 1)}</strong></td>
                <td class="mono">Solo: <strong>${pct(u1.soloWipeProb, 1)}</strong></td>
              </tr>
              <tr>
                <td><span class="bench-code" style="border-color:rgba(249,115,22,0.55);color:#fb923c;background:rgba(249,115,22,0.14);">#2</span><strong>${esc(u2.models)}× ${esc(u2.name)}</strong> <span class="bench-sub" style="display:inline;">(${esc(u2.faction)})</span></td>
                <td class="mono">${u2.pts} pts</td>
                <td class="mono"><strong>${fmt(u2.meanDmg, 1)} W</strong></td>
                <td class="mono"><strong>${fmt(u2.meanSlain, 1)}</strong></td>
                <td class="mono"><strong>+${pct(u2.finishWipeProb, 1)}</strong></td>
              </tr>
              ${u3 ? `
                <tr>
                  <td><span class="bench-code" style="border-color:rgba(168,85,247,0.55);color:#c084fc;background:rgba(168,85,247,0.14);">#3</span><strong>${esc(u3.models)}× ${esc(u3.name)}</strong> <span class="bench-sub" style="display:inline;">(${esc(u3.faction)})</span></td>
                  <td class="mono">${u3.pts} pts</td>
                  <td class="mono"><strong>${fmt(u3.meanDmg, 1)} W</strong></td>
                  <td class="mono"><strong>${fmt(u3.meanSlain, 1)}</strong></td>
                  <td class="mono"><strong>+${pct(u3.finishWipeProb, 1)}</strong></td>
                </tr>
              ` : ''}
              <tr class="ff-total-row">
                <td><strong>🔥 Combined Total (${use3 ? '3v1' : '2v1'})</strong></td>
                <td class="mono"><strong>${res.totalAtkPts} pts</strong></td>
                <td class="mono"><strong>${fmt(comb.meanDmg, 1)} / ${res.maxTotalHp} W</strong></td>
                <td class="mono"><strong>${fmt(comb.meanSlain, 1)} / ${res.startModels}</strong></td>
                <td class="mono"><strong style="color:${comb.wipeProb >= 0.5 ? 'var(--success)' : 'var(--primary)'};">${pct(comb.wipeProb, 1)}</strong></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    `;

    const bindSlotHandlers = (slot, facId, unitSelId, savedId) => {
      const fKey = slot === 3 ? 'focusFireUnit3Faction' : 'focusFireUnit2Faction';
      const uKey = slot === 3 ? 'focusFireUnit3Id' : 'focusFireUnit2Id';
      const mKey = slot === 3 ? 'focusFireUnit3Models' : 'focusFireUnit2Models';
      const cKey = slot === 3 ? 'focusFireUnit3CustomUnit' : 'focusFireUnit2CustomUnit';
      const oKey = slot === 3 ? 'focusFireUnit3Opts' : 'focusFireUnit2Opts';
      const facSel = root.querySelector(`#${facId}`);
      if (facSel) {
        facSel.addEventListener('change', () => {
          state[fKey] = facSel.value;
          state[cKey] = null;
          state[oKey] = null;
          const nextList = listForFac(facSel.value);
          if (nextList.length && !nextList.some((u) => u.id === state[uKey])) {
            state[uKey] = nextList[0].id;
            state[mKey] = null;
          }
          renderFocusFirePanel();
        });
      }
      const uSel = root.querySelector(`#${unitSelId}`);
      if (uSel) {
        uSel.addEventListener('change', () => {
          state[uKey] = uSel.value;
          state[mKey] = null;
          state[cKey] = null;
          state[oKey] = null;
          renderFocusFirePanel();
        });
      }
      const savedSel = root.querySelector(`#${savedId}`);
      if (savedSel) {
        savedSel.addEventListener('change', () => {
          const val = savedSel.value;
          if (!val || !state.armyBuilder || !window.W40K_ARMY_BUILDER) return;
          const [aid, eid] = val.split('::');
          const army = (state.armyBuilder.armies || []).find((a) => a.id === aid);
          const entry = army && (army.entries || []).find((e) => e.entryId === eid);
          const baseU = entry && getCatalogUnit(entry.unitId);
          if (!baseU) return;
          const AB = window.W40K_ARMY_BUILDER;
          const cfg = AB.buildConfiguredUnitForEntry(entry, baseU, CODEX);
          const customU = deepClone(cfg.unit || baseU);
          customU._baseModels = Math.max(1, Number(customU.models) || 1);
          customU._basePts = Number(customU.pts) || 0;
          (customU.weapons || []).forEach((w) => { w._baseCount = Math.max(0, Number(w.count) || 0); });
          state[fKey] = 'ALL';
          state[uKey] = customU.id;
          state[mKey] = entry.models || customU.models || 1;
          state[cKey] = customU;
          state[oKey] = { activeAbilities: initAbilityMap(customU) };
          renderFocusFirePanel();
          showToast(`🔥 Loaded ${state[mKey]}× ${customU.name} from "${army.name}" as Focus Fire Attacker #${slot}!`);
        });
      }
    };

    root.querySelectorAll('[data-ff-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.focusFireMode = btn.dataset.ffMode;
        renderFocusFirePanel();
      });
    });
    const tog3 = root.querySelector('#btnFfToggleUnit3');
    if (tog3) {
      tog3.addEventListener('click', () => {
        state.focusFireUnit3Enabled = !state.focusFireUnit3Enabled;
        renderFocusFirePanel();
      });
    }
    root.querySelectorAll('[data-ff-m-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const d = parseInt(btn.dataset.ffMStep, 10) || 0;
        const sl = parseInt(btn.dataset.ffSlot, 10) === 3 ? 3 : 2;
        const cur = sl === 3 ? Number(unit3 && unit3.models) || 1 : Number(unit2.models) || 1;
        if (sl === 3) state.focusFireUnit3Models = Math.max(1, Math.min(30, cur + d));
        else state.focusFireUnit2Models = Math.max(1, Math.min(30, cur + d));
        renderFocusFirePanel();
      });
    });
    bindSlotHandlers(2, 'selFfFaction', 'selFfUnit2', 'selFfSavedArmy');
    if (use3) bindSlotHandlers(3, 'selFfFaction3', 'selFfUnit3', 'selFfSavedArmy3');
  }

  function makeBuildSnapshotFromUnitA() {
    if (!state.attacker) return null;
    const u = deepClone(state.attacker);
    const opts = deepClone(state.options);
    const activeW = (u.weapons || []).filter((w) => w.active && w.count > 0).map((w) => `${w.count}× ${w.name}`);
    const ldrs = (u.attachedLeaders || []).map((l) => l.name);
    const enhs = (opts.attacker && opts.attacker.enhancements || []).map((e) => e.name);
    const loadout = {
      unitId: state.attackerId,
      leaderId: state.attackerLeaderId,
      supportId: state.attackerSupportId,
      embarked: deepClone(state.attackerEmbarked),
      weapons: captureArenaLoadout('attacker')
    };
    return {
      unit: u,
      options: opts,
      loadout,
      arenaPoints: quickComparePoints(u, loadout, opts.attacker),
      pts: Math.max(1, Number(u.pts) || 100),
      summary: `${u.models}× ${u.name}${ldrs.length ? ` + ${ldrs.join(' + ')}` : ''}${enhs.length ? ` [★ ${enhs.join(', ')}]` : ''}`,
      weaponsBrief: activeW.slice(0, 3).join(', ') + (activeW.length > 3 ? ` +${activeW.length - 3}` : '')
    };
  }

  function captureComparisonSetup() {
    const matchup = comparisonBase();
    const ruleOverrides = comparisonRuleOverrides();
    const range = document.getElementById('quickCompareRange').value;
    const { goal, amount } = comparisonGoal();
    return deepClone({
      first: state.compareSnapshot,
      second: state.compareChallenger ?? makeBuildSnapshotFromUnitA(),
      matchup,
      ruleOverrides: Object.fromEntries(Object.keys(ENGINE.DEFAULT_CORE_RULE_OVERRIDES)
        .map((key) => [key, ruleOverrides[key]])),
      range: range === '' || getVolleyMode(matchup.mode) === 'fighting' ? null : Number(range),
      whatIf: readComparisonWhatIf(),
      scenario: readComparisonScenario(),
      threshold: getVolleyMode(matchup.mode) === 'fighting' ? null : comparisonThreshold(),
      reliableChance: Math.round((comparisonReliableChance() ?? 0.8) * 100),
      goal, amount,
      targets: state.compareTargets,
      targetIndex: state.compareTargetIndex
    });
  }

  function openComparisonSetup(saved, name, { liveMatchup = false, liveSecond = false } = {}) {
    state.compareSnapshot = saved.first;
    state.compareChallenger = liveSecond ? null : saved.second;
    state.compareSetup = liveMatchup ? null : { name, matchup: saved.matchup, ruleOverrides: saved.ruleOverrides, whatIf: saved.whatIf };
    state.compareTargets = saved.targets;
    state.compareTargetIndex = saved.targetIndex;
    document.getElementById('quickCompareGoal').value = saved.goal;
    document.getElementById('quickCompareAmount').value = saved.amount;
    setComparisonRange(saved.range);
    setComparisonWhatIf(saved.whatIf);
    setComparisonScenario(saved.scenario);
    document.getElementById('quickCompareThreshold').value = saved.threshold ?? '';
    document.getElementById('quickCompareReliableChance').value = saved.reliableChance ?? 80;
    if (liveMatchup) {
      document.getElementById('targetOddsMetric').value = saved.goal;
      document.getElementById('targetOddsAmount').value = targetOddsAmounts[saved.goal] = saved.amount;
      renderTargetOdds();
    } else renderQuickComparison();
  }

  const comparisonDraftKey = 'w40k_comparison_view_v1';
  const comparisonPanels = ['quickCompareWhatIf', 'quickCompareReliable', 'quickCompareScenarios',
    'quickCompareTargets', 'quickCompareSweep', 'quickCompareBreakpoints'];

  function rememberComparisonView() {
    if (!state.compareSnapshot || location.hash.startsWith('#replay=')) return;
    try {
      const panel = document.getElementById('quickCompare');
      const setup = captureComparisonSetup();
      const view = { route: location.pathname + location.search, name: state.compareSetup?.name || 'Resumed comparison',
        opened: panel.open, setup, priority: document.getElementById('quickComparePrioritizeRanges').checked,
        liveMatchup: !state.compareSetup, liveSecond: !state.compareChallenger,
        panels: comparisonPanels.filter((id) => document.getElementById(id).open),
        details: [...panel.querySelectorAll('details[data-compare-detail][open]')].map((detail) => detail.dataset.compareDetail),
        benchmarks: state.compareTargets.map((target) => defenderBenchmarks.get(target) ?? null) };
      localStorage.setItem(comparisonDraftKey, JSON.stringify(view));
    } catch { /* Comparison remains usable without local view storage. */ }
  }

  function readComparisonView() {
    let view;
    try { view = JSON.parse(localStorage.getItem(comparisonDraftKey)); } catch { return null; }
    return view?.route === location.pathname + location.search && validComparisonSetup(view.setup) ? view : null;
  }

  function restoreComparisonView(view, forceOpen = false) {
    if (!view) return;
    const panel = document.getElementById('quickCompare');
    panel.open = forceOpen || view.opened === true;
    for (const id of comparisonPanels) document.getElementById(id).open = Array.isArray(view.panels) && view.panels.includes(id);
    for (const id of Array.isArray(view.details) ? view.details : []) {
      if (typeof id === 'string' && id.length < 50) openComparisonDetails.add(id);
    }
    for (const [index, target] of view.setup.targets.entries()) {
      const benchmark = view.benchmarks?.[index];
      if (typeof benchmark?.damage === 'string' && typeof benchmark?.slain === 'string') {
        defenderBenchmarks.set(target, { damage: benchmark.damage, slain: benchmark.slain });
      }
    }
    document.getElementById('quickComparePrioritizeRanges').checked = view.priority === true;
    const matches = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const liveMatchup = view.liveMatchup === true && matches(view.setup.matchup, comparisonBase()) &&
      matches(view.setup.ruleOverrides, ENGINE.getActiveCoreRuleOverrides());
    const liveSecond = view.liveSecond === true && liveMatchup && matches(view.setup.second.unit, state.attacker) &&
      matches(view.setup.second.options.attacker, makeBuildSnapshotFromUnitA().options.attacker);
    openComparisonSetup(view.setup, typeof view.name === 'string' ? view.name.slice(0, 80) : 'Resumed comparison', { liveMatchup, liveSecond });
    document.getElementById('btnResumeComparisonView').hidden = true;
  }

  function downloadComparisonCard(card) {
    const canvas = document.createElement('canvas');
    canvas.width = 880;
    canvas.height = 540;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#101415';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const line = (text, x, y, max, font, color = '#f6f0df') => {
      ctx.font = font + ' system-ui';
      ctx.fillStyle = color;
      ctx.fillText(text, x, y, max);
    };
    line(card.name, 38, 67, 804, 'bold 39px', '#edc773');
    line(`Defender · ${card.defender} · ${card.distance}`, 38, 118, 804, '26px');
    line(card.goal, 38, 162, 804, 'bold 28px');
    if (card.conditions) line(card.conditions, 38, 200, 804, '22px', '#c0c8c0');
    card.builds.forEach(({ label, name, odds, wipe, trials, loadout }, index) => {
      const x = 38 + 410 * index;
      const color = index === 0 ? '#edc773' : '#a0ddc0';
      ctx.fillStyle = '#202829';
      ctx.fillRect(x, 225, 394, 247);
      line(label, x + 21, 257, 352, 'bold 22px', color);
      line(name, x + 21, 290, 352, 'bold 26px');
      line(loadout, x + 21, 319, 352, '19px', '#c0c8c0');
      line(targetPercent.format(odds), x + 21, 386, 352, 'bold 55px', color);
      line(`Wipe chance ${targetPercent.format(wipe)}`, x + 21, 427, 352, '22px', '#c0c8c0');
      line(`${trials.toLocaleString()} trials`, x + 21, 453, 352, '18px', '#c0c8c0');
    });
    line('40K Dice Arena', 38, 502, 804, '22px', '#c0c8c0');
    downloadFromUrl('warhammer-40k-comparison.png', canvas.toDataURL('image/png'));
  }

  function downloadComparisonRangeChart() {
    if (!sweepJob?.done || sweepJob.failed) return;
    const { goal, amount, validGoal } = comparisonGoal();
    if (!validGoal || document.getElementById('btnDownloadRangeChart').disabled) return;
    const source = document.getElementById('quickCompareRangeChart');
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 560;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const colors = getComputedStyle(source);
    const color = (name) => colors.getPropertyValue(name).trim();
    const line = (value, x, y, font, fill = color('--fg'), width = 640) => {
      ctx.font = `${font} system-ui`;
      ctx.fillStyle = fill;
      ctx.fillText(value, x, y, width);
    };
    ctx.fillStyle = color('--card');
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    line('Range sweep', 40, 58, 'bold 38px', color('--brass'));
    const { defender, options } = sweepJob.matchup;
    line(`Defender · ${comparisonModelCount(defender, options.defender)}× ${defender.name}`, 40, 98, '24px');
    line(comparisonGoalLabel(goal, amount), 40, 131, 'bold 22px');
    const effective = ENGINE.computeEffectiveDefender(defender, 'shooting', options.defender);
    const context = [effective.inCover ? 'In cover' : 'Out of cover',
      `${effective.woundedFirstModelHp}/${effective.W} W on first model`,
      sweepJob.liveMode === 'both' ? (options.charge?.reroll ? 'Charge reroll enabled' : 'No charge reroll') : 'Shooting only'];
    line(context.join(' · '), 40, 163, '20px', color('--muted'));
    ctx.drawImage(source, 38, 174);
    const pin = state.compareSnapshot;
    const second = state.compareChallenger;
    for (const [label, name, stroke, dash, y] of [
      ['Pinned', pin.savedName || pin.unit.name, color('--brass'), [], 401],
      [sweepJob.secondLabel, second?.savedName || second?.unit.name || state.attacker.name, color('--shoot'), [8, 5], 429]
    ]) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 3;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(40, y - 7);
      ctx.lineTo(68, y - 7);
      ctx.stroke();
      line(`${label} · ${name}`, 80, y, '22px', color('--fg'), 600);
    }
    ctx.setLineDash([]);
    const threshold = comparisonThreshold();
    if (threshold !== null) line(document.getElementById('quickCompareThresholdSummary').textContent, 40, 463, '21px');
    const selected = document.getElementById('quickCompareRange').value;
    if (selected) line(document.getElementById('quickCompareChartSelection').textContent, 40, 492, '19px');
    if (threshold !== null) line('Diamond · 95% interval crosses threshold', 40, 520, '17px', color('--muted'));
    const trialNote = sweepJob.refined.size ? ` · ${sweepJob.refined.size} samples refined to ${COMPARE_TRIALS.toLocaleString()}` : '';
    line(`40K Dice Arena · ${SWEEP_TRIALS.toLocaleString()} trials per build and sample${trialNote}`, 40, 547, '17px', color('--muted'));
    downloadFromUrl('warhammer-40k-range-chart.png', canvas.toDataURL('image/png'));
  }

  function loadPinnedArenaBuild(build) {
    const saved = build.loadout;
    const units = [saved.unitId, saved.leaderId, saved.supportId, ...saved.embarked.map((item) => item.unitId)].filter(Boolean);
    if (units.some((id) => !state.catalog.some((unit) => unit.id === migrateUnitId(id)))) {
      throw new Error('A datasheet in this build is unavailable in the current catalog.');
    }
    const conditions = Object.fromEntries(sharedAttackConditions.map((key) => [key, state.options.attacker[key]]));
    state.attackerFilter = { faction: 'ALL', query: '' };
    loadAttacker(saved.unitId, false);
    setAttackerModelCount(saved.weapons.models);
    if (saved.leaderId || saved.supportId) attachAttackerLeader(saved.leaderId, saved.supportId);
    state.attackerEmbarked = deepClone(saved.embarked);
    if (state.attackerEmbarked.length) rebuildSideWithFiringDeck('attacker');
    restoreArenaLoadout('attacker', saved.weapons);
    state.options.attacker = { ...deepClone(build.options.attacker), ...conditions };
    recomputeAndRender(false);
  }

  function renderBuildComparePanel() {
    const root = document.getElementById('buildCompareRoot');
    if (!root || !state.attacker || !ENGINE.runTargetBenchmark) return;
    const volleyMode = getVolleyMode(state.mode);
    const modeLbl = volleyMode === 'shooting' ? 'Shooting' : (volleyMode === 'fighting' ? 'Fighting' : 'Shoot → Fight');
    const liveBuild = makeBuildSnapshotFromUnitA();
    const snap = state.compareSnapshot;

    if (!snap) {
      root.innerHTML = `
        <div class="cmp-shell">
          <div class="cmp-empty-box">
            <strong>⚖️ Side-by-Side Loadout, Weapon &amp; Leader Comparator (Build 1 vs Build 2)</strong>
            <p>Wondering whether <em>Thunder Hammers beat Power Fists</em>, or if attaching a <em>Lieutenant</em> beats a <em>Librarian</em>? Pin your current <strong>Unit A</strong> as <strong>Build 1</strong>, then tweak weapons, Leaders, Enhancements, or pick a competing squad above to see exact damage &amp; points-efficiency deltas across all 7 40K profiles!</p>
            <div class="cmp-empty-actions">
              <button type="button" id="btnCmpPinNow" class="btn btn-primary">📌 Pin "${esc(liveBuild.summary)}" (${liveBuild.pts} pts) as Build 1</button>
            </div>
          </div>
        </div>
      `;
      const pinBtn = root.querySelector('#btnCmpPinNow');
      if (pinBtn) {
        pinBtn.addEventListener('click', () => {
          state.compareSnapshot = liveBuild;
          renderQuickComparison();
          renderBuildComparePanel();
          showToast(`📌 Pinned "${liveBuild.summary}" as Build 1 — now tweak Unit A above to compare!`);
        });
      }
      return;
    }

    const rows1 = ENGINE.runTargetBenchmark({ attacker: snap.unit, mode: volleyMode, options: snap.options, trials: 1500, seed: 60100 });
    const rows2 = ENGINE.runTargetBenchmark({ attacker: liveBuild.unit, mode: volleyMode, options: liveBuild.options, trials: 1500, seed: 60100 });
    const avgEff1 = rows1.reduce((s, r) => s + r.efficiency, 0) / Math.max(1, rows1.length);
    const avgEff2 = rows2.reduce((s, r) => s + r.efficiency, 0) / Math.max(1, rows2.length);
    const avgDmg1 = rows1.reduce((s, r) => s + r.meanDmg, 0) / Math.max(1, rows1.length);
    const avgDmg2 = rows2.reduce((s, r) => s + r.meanDmg, 0) / Math.max(1, rows2.length);
    const wins2 = rows2.filter((r, i) => r.meanDmg > rows1[i].meanDmg + 0.15).length;
    const wins1 = rows1.filter((r, i) => r.meanDmg > rows2[i].meanDmg + 0.15).length;
    const effWins2 = rows2.filter((r, i) => r.efficiency > rows1[i].efficiency + 0.02).length;

    const verdict = Math.abs(avgEff2 - avgEff1) < 0.02 && Math.abs(avgDmg2 - avgDmg1) < 0.2
      ? 'Builds are currently identical — swap weapons, attach a Leader, or pick a different Unit A above to see live deltas!'
      : (avgEff2 >= avgEff1
        ? `Build 2 (Live Unit A) wins points-efficiency across ${effWins2}/7 targets (${avgEff2.toFixed(2)}× vs ${avgEff1.toFixed(2)}× avg efficiency)!`
        : `Build 1 (Pinned) wins points-efficiency (${avgEff1.toFixed(2)}× vs ${avgEff2.toFixed(2)}× avg efficiency)!`);

    root.innerHTML = `
      <div class="cmp-shell">
        <div class="ff-head">
          <div class="bench-title-wrap">
            <strong>⚖️ Side-by-Side Build Comparator · ${esc(modeLbl)}</strong>
            <span>${esc(verdict)}</span>
          </div>
          <div class="ff-mode-pills">
            <button type="button" id="btnCmpRepin" class="btn btn-xs btn-primary">📌 Re-Pin Live Unit A as Build 1</button>
            <button type="button" id="btnCmpClear" class="btn btn-xs bf-rm-btn">✕ Clear Snapshot</button>
          </div>
        </div>

        <div class="cmp-cards-row">
          <div class="cmp-card cmp-card-1">
            <div class="cmp-card-tag">📌 BUILD 1 (PINNED)</div>
            <strong>${esc(snap.summary)}</strong>
            <div class="cmp-card-meta">${snap.pts} pts · Avg Efficiency <b>${avgEff1.toFixed(2)}×</b> · Wins raw dmg on ${wins1}/7</div>
            <div class="cmp-card-wpns">${esc(snap.weaponsBrief || 'Active weapons')}</div>
          </div>
          <div class="cmp-card cmp-card-2">
            <div class="cmp-card-tag">⚡ BUILD 2 (LIVE UNIT A)</div>
            <strong>${esc(liveBuild.summary)}</strong>
            <div class="cmp-card-meta">${liveBuild.pts} pts (${liveBuild.pts - snap.pts >= 0 ? `+${liveBuild.pts - snap.pts}` : liveBuild.pts - snap.pts} pts) · Avg Efficiency <b>${avgEff2.toFixed(2)}×</b> · Wins raw dmg on ${wins2}/7</div>
            <div class="cmp-card-wpns">${esc(liveBuild.weaponsBrief || 'Active weapons')}</div>
          </div>
        </div>

        <div class="bench-table-wrap">
          <table class="bench-table mob-cmp-cards">
            <thead>
              <tr>
                <th>Target Profile</th>
                <th>Build 1 Avg Dmg (Wipe %)</th>
                <th>Build 2 Avg Dmg (Wipe %)</th>
                <th>Δ Damage</th>
                <th>Δ Pts Efficiency</th>
                <th>Winner (Eff.)</th>
              </tr>
            </thead>
            <tbody>
              ${rows1.map((r1, i) => {
                const r2 = rows2[i];
                const dDmg = r2.meanDmg - r1.meanDmg;
                const dEff = r2.efficiency - r1.efficiency;
                const dmgCls = dDmg > 0.15 ? 'cmp-delta-pos' : (dDmg < -0.15 ? 'cmp-delta-neg' : '');
                const effCls = dEff > 0.02 ? 'cmp-delta-pos' : (dEff < -0.02 ? 'cmp-delta-neg' : '');
                const winLbl = dEff > 0.02 ? '⚡ Build 2' : (dEff < -0.02 ? '📌 Build 1' : 'Tie');
                const winCls = dEff > 0.02 ? 'great' : (dEff < -0.02 ? 'ok' : 'low');
                return `
                  <tr>
                    <td data-mc-col="profile"><span class="bench-code">${esc(r1.target.code)}</span><strong>${esc(r1.target.label)}</strong></td>
                    <td data-mc-col="stat" data-mc-lbl="Build 1" class="mono"><span>${fmt(r1.meanDmg, 1)} W <span style="color:var(--muted);">(${pct(r1.wipeProb, 0)})</span></span></td>
                    <td data-mc-col="stat" data-mc-lbl="Build 2" class="mono"><span><strong>${fmt(r2.meanDmg, 1)} W</strong> <span style="color:var(--muted);">(${pct(r2.wipeProb, 0)})</span></span></td>
                    <td data-mc-col="stat" data-mc-lbl="Δ Dmg" class="mono ${dmgCls}"><strong>${dDmg >= 0 ? '+' : ''}${fmt(dDmg, 1)} W</strong></td>
                    <td data-mc-col="stat" data-mc-lbl="Δ Eff." class="mono ${effCls}"><strong>${dEff >= 0 ? '+' : ''}${dEff.toFixed(2)}×</strong></td>
                    <td data-mc-col="win"><span class="bench-eff-pill ${winCls}">${winLbl}</span></td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    const repin = root.querySelector('#btnCmpRepin');
    if (repin) repin.addEventListener('click', () => { state.compareSnapshot = makeBuildSnapshotFromUnitA(); renderBuildComparePanel(); renderQuickComparison(); showToast('📌 Updated Build 1 snapshot!'); });
    const clr = root.querySelector('#btnCmpClear');
    if (clr) clr.addEventListener('click', () => { state.compareSnapshot = null; renderBuildComparePanel(); renderQuickComparison(); });
  }

  function renderAttritionPanel() {
    const root = document.getElementById('attritionRoot');
    if (!root || !state.attacker || !state.defender || !ENGINE.simulateMultiRoundAttrition) return;
    syncSideDetachmentAndStratagems('attacker');
    syncSideDetachmentAndStratagems('defender');
    const att = ENGINE.simulateMultiRoundAttrition({
      attacker: state.attacker,
      defender: state.defender,
      mode: state.mode,
      options: state.options,
      maxRounds: 3,
      trials: 1800,
      seed: 40400 + (state.attacker.models || 1) * 17 + (state.options.defender.models || 1) * 31
    });
    const modeLbl = att.mode === 'shoot-wipe' ? 'One-Way Shoot to Wipe' : (att.mode === 'melee-duel' ? 'Fight Duel' : (att.mode === 'shoot-duel' ? 'Shoot Duel' : 'Full Shoot + Fight Duel'));
    const ruleBadges = [];
    if (att.regenInfoA && att.regenInfoA.active) ruleBadges.push(`💚 Unit A Regen: ${att.regenInfoA.label} (+${att.avgRegenA.toFixed(1)}W avg)`);
    if (att.regenInfoB && att.regenInfoB.active) ruleBadges.push(`💚 Unit B Regen: ${att.regenInfoB.label} (+${att.avgRegenB.toFixed(1)}W avg)`);
    if (att.oneShotCountA > 0) ruleBadges.push(`🚀 Unit A One-Shot (${att.oneShotCountA} weapon${att.oneShotCountA > 1 ? 's' : ''} · Rd 1 only)`);
    if (att.oneShotCountB > 0) ruleBadges.push(`🚀 Unit B One-Shot (${att.oneShotCountB} weapon${att.oneShotCountB > 1 ? 's' : ''} · Rd 1 only)`);

    root.innerHTML = `
      <div class="attr-wrap">
        <div class="bench-head">
          <div>
            <strong>🔁 3-Round Multi-Turn Attrition Forecast (${esc(modeLbl)} · ${att.trials.toLocaleString()} Trials)</strong>
            <div style="font-size:12px;color:var(--muted);margin-top:2px;">
              Simulates <strong>Battle Rounds 1 → 2 → 3</strong> with surviving models carry-over, Between-Round Regeneration, Engaged Close-Quarters shooting (Rd 2+), and <code>[ONE SHOT]</code> weapon depletion.
            </div>
          </div>
          <span class="edition-pill">Rd 1 → Rd 3</span>
        </div>

        <div class="attr-verdict">${esc(att.verdict)}</div>

        ${ruleBadges.length ? `<div class="attr-rule-pills">${ruleBadges.map((b) => `<span class="attr-rule-pill">${esc(b)}</span>`).join('')}</div>` : ''}

        <div class="bench-table-wrap">
          <table class="bench-table attr-table">
            <thead>
              <tr>
                <th>Rd</th>
                <th>Unit A (${esc(state.attacker.name)})</th>
                <th>Unit B (${esc(state.defender.name)})</th>
                <th>B Wiped</th>
              </tr>
            </thead>
            <tbody>
              ${att.rounds.map((r) => {
                const pA = Math.round(r.surviveProbA * 100);
                const pB = Math.round(r.surviveProbB * 100);
                const wB = Math.round(r.wipeProbB * 100);
                const wCls = wB >= 75 ? 'great' : (wB >= 40 ? 'ok' : 'low');
                return `
                  <tr>
                    <td><strong>Rd ${r.round}</strong></td>
                    <td>
                      <div class="attr-bar-cell">
                        <div class="attr-bar-track"><div class="attr-bar-fill side-a" style="width:${pA}%;"></div></div>
                        <span class="mono"><strong>${pA}%</strong></span>
                      </div>
                      <div class="attr-avg-sub mono">${r.meanModelsA.toFixed(1)}/${att.startModelsA}m · ${r.meanHpA.toFixed(1)}/${att.maxHpA}W</div>
                    </td>
                    <td>
                      <div class="attr-bar-cell">
                        <div class="attr-bar-track"><div class="attr-bar-fill side-b" style="width:${pB}%;"></div></div>
                        <span class="mono"><strong>${pB}%</strong></span>
                      </div>
                      <div class="attr-avg-sub mono">${r.meanModelsB.toFixed(1)}/${att.startModelsB}m · ${r.meanHpB.toFixed(1)}/${att.maxHpB}W</div>
                    </td>
                    <td><span class="bench-eff-pill ${wCls}">${wB}%</span></td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderBuffRoiPanel() {
    const root = document.getElementById('roiRoot');
    if (!root || !state.attacker || !state.defender || !ENGINE.computeBuffRoiSensitivity) return;
    syncSideDetachmentAndStratagems('attacker');
    syncSideDetachmentAndStratagems('defender');
    const res = ENGINE.computeBuffRoiSensitivity({
      attacker: state.attacker,
      defender: state.defender,
      mode: state.mode,
      options: state.options,
      trials: 1400,
      seed: 62000 + (state.attacker.models || 1) * 13 + (state.options.defender.models || 1) * 29
    });
    const modeLbl = res.evalMode === 'fighting' ? 'Fight Phase' : (res.evalMode === 'shooting' ? 'Shooting Phase' : 'Shoot → Fight');
    const maxOff = Math.max(0.5, ...res.offense.map((x) => x.deltaDmg));
    const maxDef = Math.max(0.5, ...res.defense.map((x) => x.deltaDmg));
    const badgeFor = (r) => r === 'high'
      ? '<span class="bench-eff-pill great">Worth 1 CP</span>'
      : (r === 'med' ? '<span class="bench-eff-pill ok">Situational</span>' : (r === 'none' ? '<span class="bench-eff-pill">No Effect / Active</span>' : '<span class="bench-eff-pill low">Save CP</span>'));

    const renderList = (rows, maxVal, isDef) => rows.map((row) => {
      const barPct = Math.min(100, Math.round((row.deltaDmg / maxVal) * 100));
      const sign = isDef ? '−' : '+';
      const wipeStr = Math.abs(row.deltaWipePct) >= 1
        ? `${row.deltaWipePct >= 0 ? (isDef ? '−' : '+') : (isDef ? '+' : '−')}${Math.abs(row.deltaWipePct).toFixed(0)}% wipe`
        : '—';
      return `
        <div class="roi-row">
          <div class="roi-row-head">
            <div>
              <strong>${esc(row.label)}</strong>
              <span class="roi-hint">${esc(row.hint)}</span>
            </div>
            <div class="roi-row-metrics">
              <span class="mono"><strong>${row.deltaDmg >= 0.05 ? `${sign}${row.deltaDmg.toFixed(1)} W` : '0.0 W'}</strong>${row.deltaSlain >= 0.05 ? ` (${sign}${row.deltaSlain.toFixed(1)}m)` : ''}</span>
              <span class="roi-wipe-sub">${wipeStr}</span>
              ${badgeFor(row.rating)}
            </div>
          </div>
          <div class="attr-bar-track"><div class="attr-bar-fill ${isDef ? 'side-b' : 'side-a'}" style="width:${barPct}%;"></div></div>
        </div>
      `;
    }).join('');

    root.innerHTML = `
      <div class="roi-wrap">
        <div class="bench-head">
          <div>
            <strong>⚡ Stratagem &amp; Buff ROI — "Is It Worth 1 CP?" (${esc(modeLbl)} · Baseline: ${res.baseDmg.toFixed(1)} W / ${res.baseSlain.toFixed(1)} slain)</strong>
            <div style="font-size:12px;color:var(--muted);margin-top:2px;">
              Ranks every offensive &amp; defensive 11th Edition modifier by exact marginal damage added or prevented on top of your current matchup (${res.trials.toLocaleString()} paired trials).
            </div>
          </div>
          <span class="edition-pill">CP Value Ranker</span>
        </div>

        <div class="attr-verdict">${esc(res.verdict)}</div>

        <div class="roi-split-grid">
          <div class="roi-col">
            <div class="roi-col-title">⚔️ Attacker Boosts — ${esc(state.attacker.name)}</div>
            <div class="roi-list">${renderList(res.offense, maxOff, false)}</div>
          </div>
          <div class="roi-col">
            <div class="roi-col-title">🛡️ Defender Saves — ${esc(state.defender.name)}</div>
            <div class="roi-list">${renderList(res.defense, maxDef, true)}</div>
          </div>
        </div>
      </div>
    `;
  }

  // =========================================================================
  // 3A-4. SPLIT-FIRE OPTIMIZER (1 MULTI-WEAPON UNIT -> TARGET 1 + TARGET 2)
  // =========================================================================
  function ensureSplitFireState() {
    if (!state.splitFire) {
      state.splitFire = {
        target2Id: null,
        target2Faction: 'ALL',
        target2Models: null,
        assignments: {},
        lastAttackerId: null
      };
    }
    const sf = state.splitFire;
    // Reset weapon assignments cleanly when attacker unit changes
    if (state.attacker && sf.lastAttackerId !== state.attacker.id) {
      sf.lastAttackerId = state.attacker.id;
      sf.assignments = {};
    }
    if (!sf.target2Id || !state.catalog.some((u) => u.id === sf.target2Id)) {
      const defIsHard = state.defender && (Number(state.defender.stats && state.defender.stats.T) >= 8 || (state.defender.keywords || []).some((k) => /VEHICLE|MONSTER/i.test(k)));
      const pick = defIsHard
        ? (state.catalog.find((u) => u.id === 'ork-boyz') || state.catalog.find((u) => u.id === 'intercessor-squad') || state.catalog[0])
        : (state.catalog.find((u) => u.id === 'armiger-warglaive') || state.catalog.find((u) => u.id === 'redemptor-dreadnought') || state.catalog[0]);
      if (pick) {
        sf.target2Id = pick.id;
        sf.target2Models = pick.models || 1;
      }
    }
    return sf;
  }

  function renderSplitFirePanel() {
    const root = document.getElementById('splitFireRoot');
    if (!root || !state.attacker || !state.defender || typeof ENGINE.simulateSplitFire !== 'function') return;
    const sf = ensureSplitFireState();
    const baseT2 = state.catalog.find((u) => u.id === sf.target2Id) || state.catalog[0];
    if (!baseT2) return;
    const target2 = JSON.parse(JSON.stringify(baseT2));
    if (sf.target2Models && sf.target2Models > 0) {
      target2.models = sf.target2Models;
      if (baseT2.pts > 0) {
        target2.pts = Math.round(baseT2.pts * (target2.models / Math.max(1, Number(baseT2.models) || 1)));
      }
    }

    const evalMode = (state.mode === 'fighting' || state.mode === 'melee-duel') ? 'fighting' : (state.mode === 'both' || state.mode === 'duel' ? 'both' : 'shooting');
    const activeWpns = (state.attacker.weapons || []).filter((w) => w && w.active && (evalMode === 'both' || w.phase === evalMode));

    // Auto-populate smart initial split if user hasn't picked yet & unit has >=2 active weapons
    if (Object.keys(sf.assignments).length === 0 && activeWpns.length >= 2 && typeof ENGINE.autoOptimizeSplitFire === 'function') {
      const opt = ENGINE.autoOptimizeSplitFire({
        attacker: state.attacker,
        target1: state.defender,
        target2,
        mode: evalMode,
        options: state.options
      });
      sf.assignments = opt.assignments || {};
    }

    const res = ENGINE.simulateSplitFire({
      attacker: state.attacker,
      target1: state.defender,
      target2,
      assignments: sf.assignments,
      mode: evalMode,
      options: state.options,
      trials: 2500,
      seed: 4401
    });

    const allFactions = Object.keys(DATA.FACTION_META || {}).sort();
    const t2List = sf.target2Faction === 'ALL'
      ? state.catalog
      : state.catalog.filter((u) => u.faction === sf.target2Faction);
    const t1 = res.target1;
    const t2 = res.target2;
    const modeLbl = evalMode === 'fighting' ? 'Melee Split' : (evalMode === 'both' ? 'Shoot + Fight Split' : 'Shooting Split');

    root.innerHTML = `
      <div class="sf-wrap">
        <div class="bench-head">
          <div>
            <strong>🔀 Split-Fire Target Optimizer — ${esc(state.attacker.name)} (${esc(modeLbl)})</strong>
            <div style="font-size:12px;color:var(--muted);margin-top:2px;">
              Assign each weapon profile to <strong>Target 1 (${esc(t1.unit.name)})</strong> or <strong>Target 2 (${esc(t2.unit.name)})</strong> to maximize combined damage &amp; avoid wasted anti-tank shots on infantry!
            </div>
          </div>
          <div class="sf-head-btns">
            <button type="button" id="btnSfAutoOpt" class="btn btn-sm btn-primary">✨ Auto-Optimize Split</button>
            <button type="button" id="btnSfAllT1" class="btn btn-xs">All → Target 1</button>
            <button type="button" id="btnSfAllT2" class="btn btn-xs">All → Target 2</button>
          </div>
        </div>

        <div class="sf-picker-bar">
          <span class="sb-mini-lbl">🎯 Target 2 (Split Target):</span>
          <select id="selSfFac2" class="ff-select" aria-label="Target 2 Faction">
            <option value="ALL" ${sf.target2Faction === 'ALL' ? 'selected' : ''}>All 29 Armies</option>
            ${allFactions.map((f) => `<option value="${esc(f)}" ${sf.target2Faction === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}
          </select>
          <select id="selSfUnit2" class="ff-select ff-select-wide" aria-label="Target 2 Unit">
            ${t2List.map((u) => `<option value="${esc(u.id)}" ${u.id === target2.id ? 'selected' : ''}>${esc(u.name)} (T${u.stats.T} · ${u.stats.Sv}+ · ${u.models}×${u.stats.W}W · ${u.pts || 0} pts)</option>`).join('')}
          </select>
          <label class="field-inline" style="font-size:11.5px;">Models
            <input type="number" id="inpSfModels2" min="1" max="30" value="${target2.models}" style="width:54px;" />
          </label>
        </div>

        <div class="sf-kpi-grid">
          <div class="sf-target-card t1">
            <div class="sf-tc-head">
              <span class="sf-t-badge t1">TARGET 1</span>
              <strong>${esc(t1.unit.models)}× ${esc(t1.unit.name)}</strong>
              <span class="mono sf-tc-stats">T${t1.unit.stats.T} · ${t1.unit.stats.Sv}+${t1.unit.stats.Inv ? `/${t1.unit.stats.Inv}++` : ''} · ${t1.maxTotalHp}W</span>
            </div>
            <div class="sf-tc-nums">
              <div><span>Weapons</span><strong class="mono">${t1.weaponCount}</strong></div>
              <div><span>Avg Wounds</span><strong class="mono">${t1.meanDmg.toFixed(1)} W</strong></div>
              <div><span>Avg Slain</span><strong class="mono">${t1.meanSlain.toFixed(1)} / ${t1.startModels}</strong></div>
              <div><span>Wipe Odds</span><strong class="mono" style="color:${t1.wipeProb >= 0.5 ? 'var(--success)' : 'var(--primary)'};">${pct(t1.wipeProb, 1)}</strong></div>
            </div>
          </div>

          <div class="sf-target-card t2">
            <div class="sf-tc-head">
              <span class="sf-t-badge t2">TARGET 2</span>
              <strong>${esc(t2.unit.models)}× ${esc(t2.unit.name)}</strong>
              <span class="mono sf-tc-stats">T${t2.unit.stats.T} · ${t2.unit.stats.Sv}+${t2.unit.stats.Inv ? `/${t2.unit.stats.Inv}++` : ''} · ${t2.maxTotalHp}W</span>
            </div>
            <div class="sf-tc-nums">
              <div><span>Weapons</span><strong class="mono">${t2.weaponCount}</strong></div>
              <div><span>Avg Wounds</span><strong class="mono">${t2.meanDmg.toFixed(1)} W</strong></div>
              <div><span>Avg Slain</span><strong class="mono">${t2.meanSlain.toFixed(1)} / ${t2.startModels}</strong></div>
              <div><span>Wipe Odds</span><strong class="mono" style="color:${t2.wipeProb >= 0.5 ? 'var(--success)' : 'var(--info)'};">${pct(t2.wipeProb, 1)}</strong></div>
            </div>
          </div>
        </div>

        <div class="sf-joint-bar">
          <span>🔥 Combined Output: <strong class="mono">${res.totalMeanDmg.toFixed(1)} W</strong> across both targets</span>
          <span>🏆 Both Targets Wiped: <strong class="mono" style="color:${res.jointWipeProb >= 0.35 ? 'var(--success)' : 'var(--primary)'};">${pct(res.jointWipeProb, 1)}</strong></span>
          ${res.totalPtsKilled > 0 ? `<span>💰 Est. Value Destroyed: <strong class="mono">~${Math.round(res.totalPtsKilled)} pts</strong></span>` : ''}
        </div>

        ${activeWpns.length ? `
          <div class="sf-wpn-list">
            ${activeWpns.map((w) => {
              const slot = Number(sf.assignments[w.id]) === 2 ? 2 : 1;
              const tgtObj = slot === 2 ? target2 : state.defender;
              const tgtModels = slot === 2 ? target2.models : (state.options.defender.models || state.defender.models || 1);
              const wEff = ENGINE.computeEffectiveWeapon(w, state.attacker, tgtObj, w.phase, tgtModels, state.options);
              return `
                <div class="sf-wpn-row${wEff.outOfRange ? ' w-out-of-range' : ''}">
                  <div class="sf-wpn-info">
                    <span class="phase-tag ${w.phase === 'fighting' ? 'fight' : 'shoot'}">${w.phase === 'fighting' ? 'MELEE' : 'SHOOT'}</span>
                    <strong>${w.count || 1}× ${esc(w.name)}</strong>
                    <span class="mono sf-wpn-prof">A:${esc(w.A)} · ${w.skill ? `${w.skill}+` : 'Auto'} · S${w.S} · AP${w.AP} · D:${esc(w.D)}</span>
                    ${wEff.outOfRange ? `<div class="w-oor-tag">${wEff.blockedByEngaged ? '🚫 ' : (wEff.blockedByLoneOp ? '👁️ ' : '📏 ')}${esc(wEff.outOfRangeReason)}</div>` : (wEff.blastOverrideSource ? `<div class="w-blast-ok-tag">💥 ${esc(wEff.blastOverrideSource)}: [BLAST] OK</div>` : '')}
                  </div>
                  <div class="sf-wpn-toggle">
                    <button type="button" class="btn btn-xs ${slot === 1 ? 'sf-pick-t1' : ''}" data-sf-wpn="${esc(w.id)}" data-sf-slot="1">→ Target 1</button>
                    <button type="button" class="btn btn-xs ${slot === 2 ? 'sf-pick-t2' : ''}" data-sf-wpn="${esc(w.id)}" data-sf-slot="2">→ Target 2</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        ` : `<div class="empty-note">No active weapons in ${esc(modeLbl)} — equip weapons on Unit A or switch Combat Mode.</div>`}
      </div>
    `;

    const autoBtn = root.querySelector('#btnSfAutoOpt');
    if (autoBtn) autoBtn.addEventListener('click', () => {
      const opt = ENGINE.autoOptimizeSplitFire({
        attacker: state.attacker,
        target1: state.defender,
        target2,
        mode: evalMode,
        options: state.options
      });
      sf.assignments = opt.assignments || {};
      renderSplitFirePanel();
      showToast('✨ Auto-optimized weapon split across Target 1 & Target 2!');
    });
    const all1 = root.querySelector('#btnSfAllT1');
    if (all1) all1.addEventListener('click', () => {
      for (const w of activeWpns) sf.assignments[w.id] = 1;
      renderSplitFirePanel();
    });
    const all2 = root.querySelector('#btnSfAllT2');
    if (all2) all2.addEventListener('click', () => {
      for (const w of activeWpns) sf.assignments[w.id] = 2;
      renderSplitFirePanel();
    });
    const facSel = root.querySelector('#selSfFac2');
    if (facSel) facSel.addEventListener('change', () => {
      sf.target2Faction = facSel.value;
      const filt = sf.target2Faction === 'ALL' ? state.catalog : state.catalog.filter((u) => u.faction === sf.target2Faction);
      if (filt.length && !filt.some((u) => u.id === sf.target2Id)) {
        sf.target2Id = filt[0].id;
        sf.target2Models = filt[0].models || 1;
      }
      renderSplitFirePanel();
    });
    const unitSel = root.querySelector('#selSfUnit2');
    if (unitSel) unitSel.addEventListener('change', () => {
      sf.target2Id = unitSel.value;
      const found = state.catalog.find((u) => u.id === sf.target2Id);
      if (found) sf.target2Models = found.models || 1;
      sf.assignments = {};
      renderSplitFirePanel();
    });
    const modInp = root.querySelector('#inpSfModels2');
    if (modInp) modInp.addEventListener('change', () => {
      sf.target2Models = Math.max(1, Math.min(30, parseInt(modInp.value, 10) || 1));
      renderSplitFirePanel();
    });
    root.querySelectorAll('[data-sf-wpn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sf.assignments[btn.dataset.sfWpn] = Number(btn.dataset.sfSlot) === 2 ? 2 : 1;
        renderSplitFirePanel();
      });
    });
  }

  function renderAlphaStrikePanel() {
    const root = document.getElementById('alphaStrikeRoot');
    if (!root || !ENGINE || typeof ENGINE.simulateAlphaStrike !== 'function') return;
    const as = state.alphaStrike;
    const catMap = new Map(state.catalog.map((u) => [u.id, u]));
    const fallbackId = state.catalog[0] ? state.catalog[0].id : 'sm-hellblasters';

    const resolveSlotUnit = (slot) => {
      const u = catMap.get(slot.unitId) || catMap.get(fallbackId) || state.attacker;
      return u || null;
    };

    const AB = window.W40K_ARMY_BUILDER;
    const buildSideMfmInputs = (slots, sideFac, includeTargets) => {
      const seenCopies = new Map();
      return (slots || []).map((s, idx) => {
        const u = resolveSlotUnit(s);
        if (!u) return null;
        const m = Math.max(1, Math.min(30, Number(s.models) || u.models || 1));
        const copyKey = u.ruleOfThreeGroup || u.id;
        const copyIndex = (seenCopies.get(copyKey) || 0) + 1;
        seenCopies.set(copyKey, copyIndex);
        let pts = 0;
        if (AB && typeof AB.computeEntryPoints === 'function') {
          pts = AB.computeEntryPoints(
            { entryId: `as-${idx}`, unitId: u.id, models: m },
            u,
            CODEX,
            [],
            { copyIndex, armyFaction: (sideFac && sideFac !== 'ALL') ? sideFac : u.faction }
          );
        }
        if (!(pts > 0)) {
          pts = Math.max(10, Math.round((Number(u.pts) || 100) * (m / Math.max(1, Number(u.models) || 1))));
        }
        return includeTargets
          ? { unit: u, models: m, pts, targetIdx: s.targetIdx === 'auto' ? 'auto' : Number(s.targetIdx) }
          : { unit: u, models: m, pts };
      }).filter(Boolean);
    };

    const atkInput = buildSideMfmInputs(as.attackers, as.atkFaction, true);
    const defInput = buildSideMfmInputs(as.defenders, as.defFaction, false);

    const sim = ENGINE.simulateAlphaStrike({
      attackers: atkInput,
      defenders: defInput,
      mode: as.mode,
      autoTarget: true,
      defenderCover: Boolean(as.defenderCover),
      counterPunch: Boolean(as.counterPunch),
      trials: 1400,
      seed: 53001
    });

    // Build sorted catalog grouped by faction (filtered by side faction for 16x smaller DOM on phones, ALWAYS preserving current slot unit + Legends!)
    const byFac = new Map();
    const allFactions = [];
    for (const u of state.catalog) {
      if (!byFac.has(u.faction)) byFac.set(u.faction, []);
      byFac.get(u.faction).push(u);
    }
    for (const f of [...byFac.keys()].sort()) {
      allFactions.push(f);
      byFac.get(f).sort((a, b) => (Boolean(a.isLegends) - Boolean(b.isLegends)) || a.name.localeCompare(b.name));
    }
    const buildUnitOptionsHtml = (selectedId, filterFac) => {
      const selU = catMap.get(selectedId);
      const out = [];
      const facKeys = (filterFac && filterFac !== 'ALL' && byFac.has(filterFac)) ? [filterFac] : allFactions;
      let includedSel = false;
      for (const fac of facKeys) {
        const list = byFac.get(fac).filter((u) => !u.isLegends || (filterFac && filterFac !== 'ALL') || u.id === selectedId);
        if (!list.length) continue;
        if (list.some((u) => u.id === selectedId)) includedSel = true;
        out.push(`<optgroup label="${esc(fac)}">${list.map((u) => `<option value="${esc(u.id)}" ${u.id === selectedId ? 'selected' : ''}>${u.isLegends ? '📜 ' : ''}${esc(u.name)} (${u.models}m · ${u.pts} pts)</option>`).join('')}</optgroup>`);
      }
      if (selU && !includedSel) {
        out.unshift(`<optgroup label="Selected (${esc(selU.faction)})"><option value="${esc(selU.id)}" selected>${selU.isLegends ? '📜 ' : ''}${esc(selU.name)} (${selU.models}m · ${selU.pts} pts)</option></optgroup>`);
      }
      return out.join('');
    };

    // Optional GT Meta Lists dropdown for 1-click Enemy List loading
    const ML = window.W40K_META_LISTS;
    const rawMetaLists = ML ? (Array.isArray(ML) ? ML : (Array.isArray(ML.LISTS) ? ML.LISTS : (ML.LISTS && typeof ML.LISTS === 'object' ? Object.entries(ML.LISTS).map(([id, obj]) => ({ id, ...obj })) : []))) : [];
    const topMetaLists = rawMetaLists.filter((x) => x && x.text && x.faction).slice(0, 60);

    const getSpriteImg = (modelKey) => {
      const M = window.W40K_MODELS;
      const url = M && typeof M.getSpriteUrl === 'function' ? M.getSpriteUrl(modelKey) : null;
      return url ? `<img src="${esc(url)}" alt="" class="as-mini-sprite" loading="lazy" />` : '';
    };

    const cp = sim.counterPunch;
    const effColor = sim.tradeEfficiency >= 1.15 ? 'var(--success)' : (sim.tradeEfficiency >= 0.85 ? 'var(--primary)' : 'var(--danger)');
    const netColor = cp ? (cp.netPtsTrade >= 25 ? 'var(--success)' : (cp.netPtsTrade >= -25 ? 'var(--primary)' : 'var(--danger)')) : 'var(--muted)';

    root.innerHTML = `
      <div class="as-shell">
        <div class="as-header-bar">
          <div>
            <strong style="font-size:13.5px;">⚔️ Multi-Unit Alpha-Strike &amp; Turn-1/Turn-2 Trade Simulator</strong>
            <div style="font-size:11.5px;color:var(--muted);">Pit 1–5 friendly units against 1–5 enemy units to compute anti-overkill target priority, combined wipe odds, remaining OC, and net points traded!</div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
            <button type="button" id="btnAsLoadBattleForge" class="btn btn-xs btn-primary" title="Load up to 5 units from your active Battle Forge roster as Attackers">🛡️ Pull My Army</button>
            ${topMetaLists.length ? `
              <select id="selAsLoadMetaDef" class="ff-select" style="max-width:210px;" aria-label="Load Enemy Defenders from GT Meta List">
                <option value="">🏆 Load Enemy from GT List…</option>
                ${topMetaLists.map((l) => `<option value="${esc(l.id)}" ${as.metaListId === l.id ? 'selected' : ''}>${esc(l.faction)} — ${esc(l.player || l.detachment || 'GT')} (${esc(l.date || '')})</option>`).join('')}
              </select>
            ` : ''}
            <select id="selAsMode" class="ff-select" aria-label="Alpha Strike Phase Mode">
              <option value="shooting" ${as.mode === 'shooting' ? 'selected' : ''}>🔫 Shooting Alpha-Strike</option>
              <option value="both" ${as.mode === 'both' ? 'selected' : ''}>⚔️ Shoot + Charge Exchange</option>
              <option value="fighting" ${as.mode === 'fighting' ? 'selected' : ''}>🗡️ Melee Multi-Charge</option>
            </select>
            <button type="button" id="btnAsToggleCover" class="toggle-chip ${as.defenderCover ? 'on' : ''}" style="padding:4px 8px;font-size:11.5px;"><span class="dot"></span> 🛡️ Defenders in Cover</button>
            <button type="button" id="btnAsToggleCounter" class="toggle-chip ${as.counterPunch ? 'on' : ''}" style="padding:4px 8px;font-size:11.5px;"><span class="dot"></span> 🔁 Enemy Counter-Punch</button>
          </div>
        </div>

        <!-- KPI Summary Strip -->
        <div class="ff-kpi-grid" style="margin:10px 0;">
          <div class="ff-kpi">
            <span class="ff-kpi-lbl">Expected Enemy Pts Destroyed</span>
            <strong class="ff-kpi-val" style="color:${effColor};">${Math.round(sim.expectedPtsDestroyed)} <small>/ ${sim.totalEnemyPts} pts</small></strong>
            <span class="ff-kpi-sub">Committed ${sim.totalCommittedPts} pts · Efficiency <strong>${sim.tradeEfficiency.toFixed(2)}×</strong></span>
          </div>
          <div class="ff-kpi">
            <span class="ff-kpi-lbl">Expected Targets Wiped</span>
            <strong class="ff-kpi-val">${sim.expectedTargetsWiped.toFixed(2)} <small>/ ${sim.defenders.length}</small></strong>
            <span class="ff-kpi-sub">Overkill Waste: <strong>${sim.overkillPct.toFixed(0)}%</strong></span>
          </div>
          <div class="ff-kpi">
            <span class="ff-kpi-lbl">Enemy OC Remaining</span>
            <strong class="ff-kpi-val">${sim.remainingEnemyOc.toFixed(1)} <small>/ ${sim.startEnemyOc} OC</small></strong>
            <span class="ff-kpi-sub">OC Stripped: <strong>${Math.max(0, sim.startEnemyOc - sim.remainingEnemyOc).toFixed(1)} OC</strong></span>
          </div>
          <div class="ff-kpi">
            <span class="ff-kpi-lbl">${cp ? 'Net Points Trade (After Counter-Punch)' : 'Counter-Punch Disabled'}</span>
            <strong class="ff-kpi-val" style="color:${netColor};">${cp ? `${cp.netPtsTrade >= 0 ? '+' : ''}${Math.round(cp.netPtsTrade)} pts` : '—'}</strong>
            <span class="ff-kpi-sub">${cp ? `${esc(cp.verdict)} (−${Math.round(cp.friendlyPtsLost)} friendly pts)` : 'Enable Counter-Punch for net trade'}</span>
          </div>
        </div>

        <!-- Side-by-Side Squad Pickers (1–5 Attackers vs 1–5 Defenders) -->
        <div class="as-roster-grid">
          <div class="as-col">
            <div class="as-col-head">
              <strong>🔵 Attacking Strike Force (${as.attackers.length}/5 · ${sim.totalCommittedPts} pts)</strong>
              <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                <select id="selAsAtkFac" class="ff-select" style="max-width:145px;" aria-label="Filter Attacker Units by Faction">
                  <option value="ALL" ${as.atkFaction === 'ALL' ? 'selected' : ''}>All 29 Armies</option>
                  ${allFactions.map((f) => `<option value="${esc(f)}" ${as.atkFaction === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}
                </select>
                <button type="button" id="btnAsAddAtk" class="btn btn-xs btn-primary" ${as.attackers.length >= 5 ? 'disabled' : ''}>＋ Add</button>
              </div>
            </div>
            <div class="as-slots">
              ${as.attackers.map((slot, idx) => {
                const aRes = sim.attackers[idx];
                const tgtIdx = aRes ? aRes.assignedTarget : 0;
                return `
                  <div class="as-slot-row">
                    <span class="as-idx-badge atk">A${idx + 1}</span>
                    <select class="ff-select as-unit-sel" data-as-side="atk" data-as-idx="${idx}" aria-label="Attacker ${idx + 1} Unit">
                      ${buildUnitOptionsHtml(slot.unitId, as.atkFaction)}
                    </select>
                    <input type="number" class="as-mod-inp" min="1" max="30" value="${slot.models}" data-as-mod-side="atk" data-as-idx="${idx}" title="Models in unit" aria-label="Attacker ${idx + 1} models" />
                    <select class="ff-select as-tgt-sel" data-as-tgt-idx="${idx}" title="Target Priority Assignment">
                      <option value="auto" ${slot.targetIdx === 'auto' ? 'selected' : ''}>🤖 Auto (→ D${tgtIdx + 1})</option>
                      ${sim.defenders.map((d, di) => `<option value="${di}" ${String(slot.targetIdx) === String(di) ? 'selected' : ''}>→ D${di + 1}: ${esc(d.unit.name.slice(0, 18))}</option>`).join('')}
                    </select>
                    <button type="button" class="btn btn-xs bf-rm-btn" data-as-rm-side="atk" data-as-idx="${idx}" ${as.attackers.length <= 1 ? 'disabled' : ''} aria-label="Remove attacker">✕</button>
                  </div>
                `;
              }).join('')}
            </div>
          </div>

          <div class="as-col">
            <div class="as-col-head">
              <strong>🔴 Enemy Target Group (${as.defenders.length}/5 · ${sim.totalEnemyPts} pts)</strong>
              <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                <select id="selAsDefFac" class="ff-select" style="max-width:145px;" aria-label="Filter Defender Units by Faction">
                  <option value="ALL" ${as.defFaction === 'ALL' ? 'selected' : ''}>All 29 Armies</option>
                  ${allFactions.map((f) => `<option value="${esc(f)}" ${as.defFaction === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}
                </select>
                <button type="button" id="btnAsAddDef" class="btn btn-xs" ${as.defenders.length >= 5 ? 'disabled' : ''}>＋ Add</button>
              </div>
            </div>
            <div class="as-slots">
              ${as.defenders.map((slot, idx) => `
                <div class="as-slot-row">
                  <span class="as-idx-badge def">D${idx + 1}</span>
                  <select class="ff-select as-unit-sel" data-as-side="def" data-as-idx="${idx}" aria-label="Defender ${idx + 1} Unit">
                    ${buildUnitOptionsHtml(slot.unitId, as.defFaction)}
                  </select>
                  <input type="number" class="as-mod-inp" min="1" max="30" value="${slot.models}" data-as-mod-side="def" data-as-idx="${idx}" title="Models in unit" aria-label="Defender ${idx + 1} models" />
                  <button type="button" class="btn btn-xs bf-rm-btn" data-as-rm-side="def" data-as-idx="${idx}" ${as.defenders.length <= 1 ? 'disabled' : ''} aria-label="Remove defender">✕</button>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <!-- Per-Target Combined Volley Results -->
        <div class="as-results-grid">
          ${sim.defenders.map((dr, di) => {
            const wipePct = Math.round(dr.wipeProb * 100);
            const hpPct = Math.max(0, Math.min(100, Math.round(((dr.maxHp - dr.meanDmg) / Math.max(1, dr.maxHp)) * 100)));
            const wCls = wipePct >= 75 ? 'great' : (wipePct >= 40 ? 'ok' : 'low');
            const shooters = dr.assignedAttackers.map((ai) => `A${ai + 1}: ${sim.attackers[ai].name}`).join(' + ') || 'Uncontested (0 units assigned)';
            return `
              <div class="as-target-card">
                <div class="as-target-top">
                  <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                    ${getSpriteImg(dr.unit.modelKey)}
                    <div style="min-width:0;">
                      <div class="as-target-name"><span class="as-idx-badge def">D${di + 1}</span> ${dr.models}× ${esc(dr.unit.name)}</div>
                      <div class="as-target-sub">${dr.pts} pts · Assigned: <strong>${esc(shooters)}</strong></div>
                    </div>
                  </div>
                  <span class="bench-eff-pill ${wCls}">${wipePct}% Wipe</span>
                </div>
                <div class="as-hp-bar"><div class="as-hp-rem" style="width:${hpPct}%;"></div></div>
                <div class="as-target-metrics">
                  <span>Avg Slain: <strong>${dr.meanSlain.toFixed(1)}/${dr.models}</strong></span>
                  <span>Rem OC: <strong>${dr.remainingOc.toFixed(1)}/${dr.startOc}</strong></span>
                  <span>Value Killed: <strong>${Math.round(dr.ptsKilled)} pts</strong></span>
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <!-- Pairwise N×M Target Priority Heatmap -->
        <details class="w40k-drawer" style="margin-top:10px;" open>
          <summary><span>🎯 Optimal Target Priority Matrix (Points Destroyed &amp; Solo Wipe % per Pairing)</span><span class="w40k-drawer-meta">Click any cell to pin target ▾</span></summary>
          <div class="bench-table-wrap" style="margin-top:8px;">
            <table class="bench-table">
              <thead>
                <tr>
                  <th>Attacker</th>
                  ${sim.defenders.map((dr, di) => `<th>D${di + 1}: ${esc(dr.unit.name.slice(0, 18))} <span class="bench-sub">(${dr.pts} pts)</span></th>`).join('')}
                </tr>
              </thead>
              <tbody>
                ${sim.attackers.map((ar, ai) => `
                  <tr>
                    <td><strong>A${ai + 1}: ${esc(ar.name)}</strong> <span class="bench-sub">${ar.models}m · ${ar.pts} pts</span></td>
                    ${sim.pairMatrix[ai].map((cell, di) => {
                      const isAssigned = sim.assignments[ai] === di;
                      const wp = Math.round(cell.wipeProb * 100);
                      return `
                        <td class="as-hm-cell ${isAssigned ? 'is-assigned' : ''}" data-as-pin-a="${ai}" data-as-pin-d="${di}" style="cursor:pointer;" title="Click to assign ${esc(ar.name)} → ${esc(sim.defenders[di].unit.name)}">
                          <strong>${Math.round(cell.ptsKilled)} pts</strong>
                          <span class="bench-sub">${wp}% wipe · ${cell.meanDmg.toFixed(1)} dmg${isAssigned ? ' ★' : ''}</span>
                        </td>
                      `;
                    }).join('')}
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    `;

    // Bind interactive controls
    const bind = (sel, evt, fn) => { const el = root.querySelector(sel); if (el) el.addEventListener(evt, fn); };
    bind('#selAsMode', 'change', (e) => { as.mode = e.target.value; renderAlphaStrikePanel(); });
    bind('#selAsAtkFac', 'change', (e) => { as.atkFaction = e.target.value || 'ALL'; renderAlphaStrikePanel(); });
    bind('#selAsDefFac', 'change', (e) => { as.defFaction = e.target.value || 'ALL'; renderAlphaStrikePanel(); });
    bind('#btnAsToggleCover', 'click', () => { as.defenderCover = !as.defenderCover; renderAlphaStrikePanel(); });
    bind('#btnAsToggleCounter', 'click', () => { as.counterPunch = !as.counterPunch; renderAlphaStrikePanel(); });
    bind('#btnAsAddAtk', 'click', () => {
      if (as.attackers.length >= 5) return;
      const pool = (as.atkFaction && as.atkFaction !== 'ALL' && byFac.get(as.atkFaction)) || [];
      const pick = pool[0] || state.attacker || catMap.get(fallbackId);
      as.attackers.push({ unitId: pick ? pick.id : fallbackId, models: (pick && pick.models) || 5, targetIdx: 'auto' });
      renderAlphaStrikePanel();
    });
    bind('#btnAsAddDef', 'click', () => {
      if (as.defenders.length >= 5) return;
      const pool = (as.defFaction && as.defFaction !== 'ALL' && byFac.get(as.defFaction)) || [];
      const pick = pool[0] || state.defender || catMap.get(fallbackId);
      as.defenders.push({ unitId: pick ? pick.id : fallbackId, models: (pick && pick.models) || 5 });
      renderAlphaStrikePanel();
    });
    bind('#btnAsLoadBattleForge', 'click', () => {
      const army = state.armyBuilder && typeof state.armyBuilder.getActiveArmy === 'function' ? state.armyBuilder.getActiveArmy() : null;
      if (!army || !army.entries || !army.entries.length) {
        showToast('Add units to your 🛡️ Army Builder roster first!');
        return;
      }
      const AB = window.W40K_ARMY_BUILDER;
      const dets = AB && AB.getSelectedDetachments ? AB.getSelectedDetachments(army, CODEX) : [];
      const copyMap = (AB && typeof AB.buildEntryCopyIndexMap === 'function') ? AB.buildEntryCopyIndexMap(army, catMap) : new Map();
      const ranked = army.entries
        .map((e) => {
          const u = catMap.get(e.unitId);
          if (!u || !(u.weapons || []).some((w) => w.active)) return null;
          const pts = AB && AB.computeEntryPoints
            ? AB.computeEntryPoints(e, u, CODEX, dets, { copyIndex: copyMap.get(e.entryId) || 1, armyFaction: army.faction })
            : (u.pts || 100);
          return { unitId: u.id, models: e.models || u.models || 1, pts };
        })
        .filter(Boolean)
        .sort((a, b) => b.pts - a.pts)
        .slice(0, 5);
      if (!ranked.length) {
        showToast('No armed units found in your active Battle Forge army.');
        return;
      }
      as.atkFaction = army.faction || 'ALL';
      as.attackers = ranked.map((r) => ({ unitId: r.unitId, models: r.models, targetIdx: 'auto' }));
      renderAlphaStrikePanel();
      showToast(`🛡️ Loaded top ${ranked.length} strike units from "${army.name}"!`);
    });
    bind('#selAsLoadMetaDef', 'change', (e) => {
      const gid = e.target.value;
      as.metaListId = gid;
      if (!gid) return;
      const gt = topMetaLists.find((l) => l.id === gid);
      const AB = window.W40K_ARMY_BUILDER;
      if (!gt || !AB || typeof AB.parseArmyFromText !== 'function') return;
      try {
        const parsed = AB.parseArmyFromText(gt.text, state.catalog, CODEX, { faction: gt.faction, detachmentHint: gt.detachment });
        const loaded = parsed && ((parsed.armies && parsed.armies[0]) || parsed.army);
        if (loaded && loaded.entries && loaded.entries.length) {
          const gtDets = AB.getSelectedDetachments ? AB.getSelectedDetachments(loaded, CODEX) : [];
          const gtCopyMap = AB.buildEntryCopyIndexMap ? AB.buildEntryCopyIndexMap(loaded, catMap) : new Map();
          const topDef = loaded.entries
            .map((en) => {
              const u = catMap.get(en.unitId);
              if (!u) return null;
              const pts = AB.computeEntryPoints
                ? AB.computeEntryPoints(en, u, CODEX, gtDets, { copyIndex: gtCopyMap.get(en.entryId) || 1, armyFaction: loaded.faction || gt.faction })
                : (u.pts || 100);
              return { unitId: u.id, models: en.models || u.models || 1, pts };
            })
            .filter(Boolean)
            .sort((a, b) => b.pts - a.pts)
            .slice(0, 5);
          if (topDef.length) {
            as.defFaction = gt.faction || 'ALL';
            as.defenders = topDef.map((x) => ({ unitId: x.unitId, models: x.models }));
            as.attackers.forEach((a) => { a.targetIdx = 'auto'; });
            renderAlphaStrikePanel();
            showToast(`🏆 Loaded top ${topDef.length} enemy units from ${gt.faction} GT list!`);
          }
        }
      } catch {
        showToast('Could not parse selected GT list.');
      }
    });
    root.querySelectorAll('[data-as-side]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const list = sel.dataset.asSide === 'atk' ? as.attackers : as.defenders;
        const idx = Number(sel.dataset.asIdx);
        const u = catMap.get(sel.value);
        if (list[idx] && u) {
          list[idx].unitId = u.id;
          list[idx].models = u.models || 1;
          renderAlphaStrikePanel();
        }
      });
    });
    root.querySelectorAll('[data-as-mod-side]').forEach((inp) => {
      inp.addEventListener('change', () => {
        const list = inp.dataset.asModSide === 'atk' ? as.attackers : as.defenders;
        const idx = Number(inp.dataset.asIdx);
        if (list[idx]) {
          list[idx].models = Math.max(1, Math.min(30, parseInt(inp.value, 10) || 1));
          renderAlphaStrikePanel();
        }
      });
    });
    root.querySelectorAll('[data-as-tgt-idx]').forEach((sel) => {
      sel.addEventListener('change', () => {
        const idx = Number(sel.dataset.asTgtIdx);
        if (as.attackers[idx]) {
          as.attackers[idx].targetIdx = sel.value === 'auto' ? 'auto' : Number(sel.value);
          renderAlphaStrikePanel();
        }
      });
    });
    root.querySelectorAll('[data-as-rm-side]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const isAtk = btn.dataset.asRmSide === 'atk';
        const list = isAtk ? as.attackers : as.defenders;
        const idx = Number(btn.dataset.asIdx);
        if (list.length > 1) {
          list.splice(idx, 1);
          if (!isAtk) {
            as.attackers.forEach((a) => {
              if (a.targetIdx === 'auto') return;
              const ti = Number(a.targetIdx);
              if (ti === idx) a.targetIdx = 'auto';
              else if (ti > idx) a.targetIdx = ti - 1;
            });
          }
          renderAlphaStrikePanel();
        }
      });
    });
    root.querySelectorAll('[data-as-pin-a]').forEach((td) => {
      td.addEventListener('click', () => {
        const ai = Number(td.dataset.asPinA);
        const di = Number(td.dataset.asPinD);
        if (as.attackers[ai]) {
          as.attackers[ai].targetIdx = as.attackers[ai].targetIdx === di ? 'auto' : di;
          renderAlphaStrikePanel();
        }
      });
    });
  }

  // =========================================================================
  // 3A-4. v6.0.0 BEST COUNTER IN MY ARMY + ELIGIBLE LEADER / WEAPON OPTIMIZER
  // =========================================================================
  function getActiveArmyEntriesForCounters() {
    const armies = (state.armyBuilder && Array.isArray(state.armyBuilder.armies))
      ? state.armyBuilder.armies.filter((a) => a && Array.isArray(a.entries) && a.entries.length > 0)
      : [];
    const catMap = new Map(state.catalog.map((u) => [u.id, u]));
    const co = state.counterOpt;
    if (armies.length) {
      let chosen = armies.find((a) => a.id === co.armyId);
      if (!chosen) {
        chosen = armies.find((a) => a.id === (state.armyBuilder && state.armyBuilder.activeArmyId)) || armies[0];
        co.armyId = chosen.id;
      }
      const AB = window.W40K_ARMY_BUILDER || null;
      const enhById = new Map((state.enhancementCatalog || []).map((e) => [e.id, e]));
      const chosenDets = (AB && typeof AB.getSelectedDetachments === 'function') ? (AB.getSelectedDetachments(chosen, CODEX) || []) : [];
      const copyIdxMap = (AB && typeof AB.buildEntryCopyIndexMap === 'function') ? AB.buildEntryCopyIndexMap(chosen, catMap) : new Map();
      const items = [];
      for (const entry of chosen.entries) {
        if (entry.attachedToEntryId) continue;
        const base = catMap.get(entry.unitId);
        if (!base) continue;
        let unit = (AB && typeof AB.buildConfiguredUnitForEntry === 'function')
          ? deepClone(AB.buildConfiguredUnitForEntry(entry, base, CODEX).unit || base)
          : deepClone(base);
        const attachedEntries = chosen.entries.filter((x) => x.attachedToEntryId === entry.entryId);
        const attachedChars = attachedEntries
          .map((x) => {
            const cu = catMap.get(x.unitId);
            if (!cu) return null;
            return (AB && typeof AB.buildConfiguredUnitForEntry === 'function')
              ? deepClone(AB.buildConfiguredUnitForEntry(x, cu, CODEX).unit || cu)
              : deepClone(cu);
          })
          .filter(Boolean);
        let totalPts = (AB && typeof AB.computeEntryPoints === 'function')
          ? AB.computeEntryPoints(entry, base, CODEX, chosenDets, { copyIndex: copyIdxMap.get(entry.entryId) || 1, armyFaction: chosen.faction })
          : (Number(entry.ptsOverride) || Math.round((Number(base.pts) || 100) * ((Number(entry.models) || base.models || 1) / Math.max(1, Number(base.models) || 1))));
        const itemEnhs = [];
        if (entry.enhancementId && enhById.has(entry.enhancementId)) itemEnhs.push(deepClone(enhById.get(entry.enhancementId)));
        for (const ae of attachedEntries) {
          const au = catMap.get(ae.unitId);
          if (au) {
            totalPts += (AB && typeof AB.computeEntryPoints === 'function')
              ? AB.computeEntryPoints(ae, au, CODEX, chosenDets, { copyIndex: copyIdxMap.get(ae.entryId) || 1, armyFaction: chosen.faction })
              : (Number(au.pts) || 0);
          }
          if (ae.enhancementId && enhById.has(ae.enhancementId)) itemEnhs.push(deepClone(enhById.get(ae.enhancementId)));
        }
        if (attachedChars.length && ENGINE.buildAttachedUnit) {
          const rulesList = attachedChars.map((c) => ENGINE.findLeaderRule ? ENGINE.findLeaderRule(CODEX, c) : null);
          unit = ENGINE.buildAttachedUnit(unit, attachedChars, rulesList);
        }
        const ldrTxt = attachedChars.length ? ` + ${attachedChars.map((c) => c.name).join(' + ')}` : '';
        items.push({
          id: base.id,
          entryId: entry.entryId,
          armyId: chosen.id,
          label: `${entry.models || base.models}× ${base.name}${ldrTxt}`,
          unit,
          models: Math.max(1, Number(entry.models) || Number(base.models) || 1),
          pts: Math.max(1, totalPts),
          leaderIds: attachedChars.map((c) => c.id),
          options: itemEnhs.length ? { enhancements: itemEnhs } : undefined
        });
      }
      return { source: 'army', armies, selectedArmy: chosen, items };
    }

    // No saved Battle Forge army yet — benchmark up to 12 representative units from the chosen faction
    const fac = co.fallbackFaction || (state.attacker && state.attacker.faction) || 'Space Marines';
    co.fallbackFaction = fac;
    const facUnits = state.catalog
      .filter((u) => u && u.faction === fac && !u.isLegends && (u.weapons || []).length > 0)
      .slice(0, 12);
    return {
      source: 'faction',
      armies: [],
      selectedArmy: null,
      items: facUnits.map((u) => ({
        id: u.id,
        label: `${u.models}× ${u.name}`,
        unit: u,
        models: Math.max(1, Number(u.models) || 1),
        pts: Math.max(1, Number(u.pts) || 100),
        leaderIds: []
      }))
    };
  }

  function renderCounterOptimizerPanel() {
    const root = document.getElementById('counterOptRoot');
    if (!root || !state.attacker || !state.defender || !ENGINE.rankArmyCounters || !ENGINE.rankLeaderAndLoadoutOptions) return;

    const co = state.counterOpt;
    const mode = co.mode || 'shooting';
    syncSideDetachmentAndStratagems('attacker');
    syncSideDetachmentAndStratagems('defender');
    const defOpts = { ...(state.options.defender || {}) };
    const atkOpts = { ...(state.options.attacker || {}) };
    const combatDistance = state.options.combatDistance != null ? Number(state.options.combatDistance) : undefined;

    const armyCtx = getActiveArmyEntriesForCounters();
    const counterRes = ENGINE.rankArmyCounters({
      armyItems: armyCtx.items,
      defender: state.defender,
      defenderOptions: defOpts,
      mode,
      combatDistance,
      trials: 800,
      seed: 60101
    });

    const ldrRes = ENGINE.rankLeaderAndLoadoutOptions({
      attacker: state.attacker,
      attackerOptions: atkOpts,
      defender: state.defender,
      defenderOptions: defOpts,
      codex: CODEX,
      catalog: state.catalog,
      mode,
      combatDistance,
      trials: 700,
      seed: 61101
    });

    const baseFac = (state.attacker && state.attacker.faction) || '';
    const hasCrossFacLeaders = (ldrRes.leaders || []).some((l) => l.faction && l.faction !== baseFac);
    const visibleLeaders = (ldrRes.leaders || []).filter((l) => !co.sameFactionLeadersOnly || !hasCrossFacLeaders || l.faction === baseFac);

    const allFactions = [...new Set(state.catalog.map((u) => u.faction))].sort();
    const sourcePickerHtml = armyCtx.source === 'army'
      ? `
        <label class="field-inline">
          <span>🛡️ Battle Forge Army</span>
          <select id="selCoArmy">
            ${armyCtx.armies.map((a) => `<option value="${esc(a.id)}" ${a.id === armyCtx.selectedArmy.id ? 'selected' : ''}>${esc(a.name)} (${a.entries.length} units)</option>`).join('')}
          </select>
        </label>`
      : `
        <label class="field-inline">
          <span>Faction Roster (Sample)</span>
          <select id="selCoFallbackFac">
            ${allFactions.map((f) => `<option value="${esc(f)}" ${f === co.fallbackFaction ? 'selected' : ''}>${esc(f)}</option>`).join('')}
          </select>
        </label>
        <button type="button" id="btnCoGoArmy" class="btn btn-sm">🛡️ Build My Army</button>`;

    const topC = counterRes.bestCounter;
    const topW = counterRes.highestWipe;
    const topE = counterRes.mostEfficient;
    const tgtSum = counterRes.targetSummary;

    root.innerHTML = `
      <div class="co-wrap">
        <div class="co-header">
          <div>
            <strong style="font-size:14px;">🏆 Best Counter in My Army &amp; Leader / Weapon Optimizer</strong>
            <div style="font-size:12px;color:var(--muted);margin-top:2px;">
              Target: <strong>${esc(state.defender.name)}</strong> (${tgtSum ? `${tgtSum.models} model${tgtSum.models === 1 ? '' : 's'} · ${tgtSum.maxHp}W · ${tgtSum.pts} pts` : ''}) · Live buffs &amp; distance synced.
            </div>
          </div>
          <div class="co-controls">
            <div class="tab-strip" id="coModeTabs">
              <button type="button" class="tab-btn ${mode === 'shooting' ? 'active' : ''}" data-co-mode="shooting">🎯 Shooting</button>
              <button type="button" class="tab-btn ${mode === 'fighting' ? 'active' : ''}" data-co-mode="fighting">🗡️ Fighting</button>
              <button type="button" class="tab-btn ${mode === 'both' ? 'active' : ''}" data-co-mode="both">⚔️ Both</button>
            </div>
            ${sourcePickerHtml}
          </div>
        </div>

        <div class="co-kpi-row">
          <div class="co-kpi-card accent-gold">
            <div class="co-kpi-lbl">🏆 #1 Best Counter</div>
            <div class="co-kpi-val">${topC ? esc(topC.label) : '—'}</div>
            <div class="co-kpi-sub">${topC ? `${topC.meanDmg.toFixed(1)} dmg · ${(topC.wipeProb * 100).toFixed(0)}% wipe · ${topC.verdict}` : 'Add units to Battle Forge'}</div>
          </div>
          <div class="co-kpi-card accent-red">
            <div class="co-kpi-lbl">💀 Highest One-Phase Wipe %</div>
            <div class="co-kpi-val">${topW ? `${(topW.wipeProb * 100).toFixed(1)}%` : '—'}</div>
            <div class="co-kpi-sub">${topW ? `${esc(topW.label)} (${topW.meanSlain.toFixed(1)} models slain)` : '—'}</div>
          </div>
          <div class="co-kpi-card accent-green">
            <div class="co-kpi-lbl">⚡ Best Points Efficiency</div>
            <div class="co-kpi-val">${topE ? `${topE.efficiencyRatio.toFixed(2)}×` : '—'}</div>
            <div class="co-kpi-sub">${topE ? `${esc(topE.label)} (${topE.ptsDestroyed.toFixed(0)} / ${topE.pts} pts)` : '—'}</div>
          </div>
        </div>

        <div class="co-section">
          <div class="co-section-head">
            <strong>📋 ${armyCtx.source === 'army' ? `My Army Rankings vs ${esc(state.defender.name)}` : `${esc(co.fallbackFaction)} Sample Rankings vs ${esc(state.defender.name)}`}</strong>
            <span class="co-note">Click <strong>Load Unit A</strong> to test any unit live with full animations</span>
          </div>
          <div class="co-table-wrap">
            <table class="co-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Unit</th>
                  <th>Pts</th>
                  <th>Avg Dmg</th>
                  <th>Slain</th>
                  <th>Wipe %</th>
                  <th>Pts Eff.</th>
                  <th>Verdict</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                ${(counterRes.rankings || []).map((r, i) => `
                  <tr class="${i === 0 ? 'co-row-top' : ''}">
                    <td><strong>#${i + 1}</strong></td>
                    <td><strong>${esc(r.label)}</strong></td>
                    <td class="mono">${r.pts}</td>
                    <td class="mono">${r.meanDmg.toFixed(1)}</td>
                    <td class="mono">${r.meanSlain.toFixed(1)}</td>
                    <td class="mono" style="color:${r.wipeProb >= 0.65 ? 'var(--success)' : (r.wipeProb >= 0.3 ? 'var(--primary)' : 'var(--muted)')};font-weight:800;">${(r.wipeProb * 100).toFixed(0)}%</td>
                    <td class="mono">${r.efficiencyRatio.toFixed(2)}×</td>
                    <td><span class="co-verdict-pill">${esc(r.verdict)}</span></td>
                    <td><button type="button" class="btn btn-sm" data-co-load-idx="${i}">⚔️ Load A</button></td>
                  </tr>
                `).join('') || '<tr><td colspan="9" style="text-align:center;color:var(--muted);padding:14px;">No units available to rank.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>

        <div class="co-split-grid">
          <div class="co-section">
            <div class="co-section-head">
              <strong>👑 Eligible Leader Ranker for ${esc(ldrRes.baseline ? ldrRes.baseline.name : state.attacker.name)}</strong>
              ${hasCrossFacLeaders ? `
                <label class="co-chk-inline">
                  <input type="checkbox" id="chkCoSameFacLdr" ${co.sameFactionLeadersOnly ? 'checked' : ''} />
                  <span>Same Faction Only</span>
                </label>` : ''}
            </div>
            <div class="co-base-strip">
              Unattached Baseline (${ldrRes.baseline ? ldrRes.baseline.pts : 0} pts):
              <strong>${ldrRes.baseline ? ldrRes.baseline.meanDmg.toFixed(2) : '0.00'} avg dmg</strong> ·
              <strong>${ldrRes.baseline ? (ldrRes.baseline.wipeProb * 100).toFixed(1) : '0.0'}% wipe</strong>
            </div>
            <div class="co-table-wrap">
              <table class="co-table">
                <thead>
                  <tr>
                    <th>Leader</th>
                    <th>Pts</th>
                    <th>Dmg Lift</th>
                    <th>Wipe %</th>
                    <th>Lift/100p</th>
                    <th>Attach</th>
                  </tr>
                </thead>
                <tbody>
                  ${visibleLeaders.slice(0, 12).map((l) => {
                    const isCur = state.attackerLeaderId === l.id || state.attackerSupportId === l.id;
                    const liftColor = l.dmgLift > 0.25 ? 'var(--success)' : (l.dmgLift < -0.1 ? 'var(--danger)' : 'var(--muted)');
                    const facTag = l.faction && l.faction !== baseFac ? ` <span class="co-fac-tag">${esc(l.faction)}</span>` : '';
                    return `
                      <tr class="${isCur ? 'co-row-top' : ''}">
                        <td>
                          <strong>${esc(l.name)}</strong>${facTag}
                          ${l.role === 'support' ? '<span class="co-fac-tag">✚ Co-Lead</span>' : ''}
                        </td>
                        <td class="mono">+${l.leaderPts}</td>
                        <td class="mono" style="color:${liftColor};font-weight:800;">${l.dmgLift >= 0 ? '+' : ''}${l.dmgLift.toFixed(2)} (${l.dmgLiftPct >= 0 ? '+' : ''}${l.dmgLiftPct.toFixed(0)}%)</td>
                        <td class="mono">${(l.wipeProb * 100).toFixed(0)}%</td>
                        <td class="mono">${l.liftPer100Pts >= 0 ? '+' : ''}${l.liftPer100Pts.toFixed(1)}</td>
                        <td>
                          <button type="button" class="btn btn-sm ${isCur ? 'btn-primary' : ''}" data-co-attach-id="${esc(l.id)}" data-co-attach-role="${esc(l.role)}">
                            ${isCur ? '✓ Attached' : '👑 Attach'}
                          </button>
                        </td>
                      </tr>`;
                  }).join('') || '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:12px;">No eligible Leaders can attach to this unit.</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>

          <div class="co-section">
            <div class="co-section-head">
              <strong>🔫 Weapon Profile A/B Comparison (${esc(state.attacker.name)})</strong>
              <span class="co-note">Solo output per weapon option vs ${esc(state.defender.name)}</span>
            </div>
            <div class="co-table-wrap">
              <table class="co-table">
                <thead>
                  <tr>
                    <th>Weapon</th>
                    <th>Profile</th>
                    <th>Avg Dmg</th>
                    <th>/Model</th>
                    <th>Wipe %</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  ${(ldrRes.weaponComparisons || []).map((w) => `
                    <tr>
                      <td><strong>${esc(w.name)}</strong> <span class="co-note">(×${w.testedCount})</span></td>
                      <td class="mono" style="font-size:11px;">${esc(w.profile)}</td>
                      <td class="mono" style="font-weight:800;">${w.meanDmg.toFixed(2)}</td>
                      <td class="mono">${w.dmgPerWeapon.toFixed(2)}</td>
                      <td class="mono">${(w.wipeProb * 100).toFixed(0)}%</td>
                      <td>
                        <button type="button" class="btn btn-sm ${w.active ? 'btn-primary' : ''}" data-co-toggle-wpn="${esc(w.id)}">
                          ${w.active ? '✓ On' : 'Off'}
                        </button>
                      </td>
                    </tr>
                  `).join('') || '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:12px;">No weapons in this phase.</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    `;

    root.querySelectorAll('[data-co-mode]').forEach((b) => {
      b.addEventListener('click', () => {
        co.mode = b.dataset.coMode;
        renderCounterOptimizerPanel();
      });
    });
    const selArmy = root.querySelector('#selCoArmy');
    if (selArmy) selArmy.addEventListener('change', (e) => { co.armyId = e.target.value; renderCounterOptimizerPanel(); });
    const selFac = root.querySelector('#selCoFallbackFac');
    if (selFac) selFac.addEventListener('change', (e) => { co.fallbackFaction = e.target.value; renderCounterOptimizerPanel(); });
    const btnGoArmy = root.querySelector('#btnCoGoArmy');
    if (btnGoArmy) btnGoArmy.addEventListener('click', () => switchAppView('army'));
    const chkSame = root.querySelector('#chkCoSameFacLdr');
    if (chkSame) chkSame.addEventListener('change', (e) => { co.sameFactionLeadersOnly = Boolean(e.target.checked); renderCounterOptimizerPanel(); });

    root.querySelectorAll('[data-co-load-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rankRow = counterRes.rankings[Number(btn.dataset.coLoadIdx)];
        if (!rankRow) return;
        const srcItem = armyCtx.items.find((it) => it.id === rankRow.id && it.label === rankRow.label);
        state.attackerFilter = { faction: 'ALL', query: '' };
        loadAttacker(rankRow.id, false);
        setAttackerModelCount(rankRow.models);
        if (srcItem && srcItem.leaderIds && srcItem.leaderIds.length) {
          attachAttackerLeader(srcItem.leaderIds[0] || null, srcItem.leaderIds[1] || null);
        }
        if (srcItem && srcItem.options && Array.isArray(srcItem.options.enhancements) && srcItem.options.enhancements.length) {
          state.options.attacker.enhancements = deepClone(srcItem.options.enhancements);
        }
        if (srcItem && srcItem.unit && Array.isArray(srcItem.unit.weapons) && state.attacker && Array.isArray(state.attacker.weapons)) {
          const srcById = new Map(srcItem.unit.weapons.map((w) => [w.id, w]));
          for (const w of state.attacker.weapons) {
            const sw = srcById.get(w.id);
            if (sw) {
              w.active = Boolean(sw.active);
              w.count = Math.max(0, Number(sw.count) || 0);
            }
          }
        }
        recomputeAndRender(true);
        showToast(`⚔️ Loaded ${rankRow.label} into Unit A!`);
      });
    });

    root.querySelectorAll('[data-co-attach-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lid = btn.dataset.coAttachId;
        const role = btn.dataset.coAttachRole;
        if (role === 'support') {
          attachAttackerLeader(undefined, state.attackerSupportId === lid ? null : lid);
        } else {
          attachAttackerLeader(state.attackerLeaderId === lid ? null : lid, undefined);
        }
        recomputeAndRender(true);
        showToast(`👑 Updated Leader attachment on ${state.attacker.baseName || state.attacker.name}!`);
      });
    });

    root.querySelectorAll('[data-co-toggle-wpn]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const wid = btn.dataset.coToggleWpn;
        const w = (state.attacker.weapons || []).find((x) => x.id === wid);
        if (w) {
          w.active = !w.active;
          if (w.active && (!w.count || w.count < 1)) w.count = 1;
          recomputeAndRender(true);
        }
      });
    });
  }

  // =========================================================================
  // 3A-5. v6.0.0 "POP THE TRANSPORT" SIMULATOR PANEL
  // =========================================================================
  function renderPopTransportPanel() {
    const root = document.getElementById('popTransportRoot');
    if (!root || !state.attacker || !ENGINE.simulatePopTheTransport) return;

    const pt = state.popTransport;
    const allTransports = state.catalog.filter((u) =>
      u && (u.keywords || []).some((k) => String(k).toUpperCase() === 'TRANSPORT')
    );
    const defIsTransport = state.defender && (state.defender.keywords || []).some((k) => String(k).toUpperCase() === 'TRANSPORT');

    let transport = allTransports.find((u) => u.id === pt.transportId)
      || (defIsTransport ? state.defender : null)
      || allTransports.find((u) => /impulsor|rhino|trukk/i.test(u.name))
      || allTransports[0];
    if (!transport) {
      root.innerHTML = '<div style="padding:14px;color:var(--muted);">No Transport datasheets loaded.</div>';
      return;
    }
    pt.transportId = transport.id;

    const transFactions = [...new Set(allTransports.map((u) => u.faction))].sort();
    const filteredTransports = pt.transportFaction === 'ALL'
      ? allTransports
      : allTransports.filter((u) => u.faction === pt.transportFaction);
    if (!filteredTransports.some((u) => u.id === transport.id) && filteredTransports.length) {
      transport = filteredTransports[0];
      pt.transportId = transport.id;
    }

    const tProfile = ENGINE.getTransportProfile ? ENGINE.getTransportProfile(CODEX, transport) : { capacity: 12 };
    const maxCap = Math.max(1, Number(tProfile && tProfile.capacity) || 12);
    const legalRaw = (!pt.showAllPassengers && ENGINE.getEligiblePassengersForTransport)
      ? ENGINE.getEligiblePassengersForTransport(CODEX, state.catalog, transport)
      : [];
    const spacesById = new Map(legalRaw.map((x) => [x && x.unit && x.unit.id, Math.max(1, Number(x && x.spacesPerModel) || 1)]));
    const legalPassengers = legalRaw.map((x) => (x && x.unit ? x.unit : x)).filter((u) => u && u.id && u.stats);
    const fallbackInf = state.catalog.filter((u) =>
      u && u.stats && u.faction === transport.faction && u.id !== transport.id &&
      (u.keywords || []).some((k) => String(k).toUpperCase() === 'INFANTRY')
    );
    const passChoices = legalPassengers.length ? legalPassengers : (fallbackInf.length ? fallbackInf : state.catalog.filter((u) => u && u.stats && u.id !== transport.id).slice(0, 30));

    const preferredDefaultPass = passChoices.find((u) => !(u.keywords || []).some((k) => String(k).toUpperCase() === 'CHARACTER') && (Number(u.models) || 1) >= 5) || passChoices[0];
    let passenger = passChoices.find((u) => u.id === pt.passengerId) || preferredDefaultPass;
    const spacesPerModel = (passenger && spacesById.get(passenger.id)) || 1;
    const effectiveMaxModels = Math.max(1, Math.floor(maxCap / spacesPerModel));
    if (passenger && pt.passengerId !== passenger.id) {
      pt.passengerId = passenger.id;
      pt.passengerModels = Math.min(effectiveMaxModels, Math.max(1, Number(passenger.models) || 5));
    }
    pt.passengerModels = Math.max(1, Math.min(effectiveMaxModels, Number(pt.passengerModels) || 5));

    // Wave #2 unit
    const wave2Factions = [...new Set(state.catalog.map((u) => u.faction))].sort();
    const wave2Pool = pt.wave2Faction === 'ALL' ? state.catalog : state.catalog.filter((u) => u.faction === pt.wave2Faction);
    let wave2Unit = pt.wave2Id === 'NONE'
      ? null
      : (state.catalog.find((u) => u.id === pt.wave2Id) || wave2Pool[0] || null);
    if (wave2Unit && pt.wave2Models) {
      const bm = Math.max(1, Number(wave2Unit.models) || 1);
      const wm = Math.max(1, Math.min(30, Number(pt.wave2Models) || bm));
      if (wm !== bm) {
        wave2Unit = {
          ...wave2Unit,
          models: wm,
          weapons: (wave2Unit.weapons || []).map((w) => ({
            ...w,
            count: w.isLeaderWeapon ? w.count : ENGINE.scaleWeaponCountForSurvivors(w, bm, wm)
          }))
        };
      }
    }

    syncSideDetachmentAndStratagems('attacker');
    syncSideDetachmentAndStratagems('defender');
    const w1Opts = { ...(state.options.attacker || {}) };
    const tOpts = transport.id === state.defenderId
      ? { ...(state.options.defender || {}), inCover: Boolean(state.options.defender.inCover || pt.transportCover) }
      : { inCover: Boolean(pt.transportCover) };
    const combatDistance = state.options.combatDistance != null ? Number(state.options.combatDistance) : undefined;

    const sim = ENGINE.simulatePopTheTransport({
      wave1Attacker: state.attacker,
      wave1Options: w1Opts,
      transport,
      transportOptions: tOpts,
      passengers: passenger,
      passengerModels: pt.passengerModels,
      passengerOptions: { inCover: Boolean(pt.passengerCover) },
      wave2Attacker: wave2Unit,
      wave2Options: { withinHalfRange: true, charged: pt.wave2Mode !== 'shooting' },
      mode: pt.mode,
      wave2Mode: pt.wave2Mode,
      emergencyDisembark: Boolean(pt.emergencyDisembark),
      combatDistance,
      trials: 2500,
      seed: 62101
    });

    const popPct = (sim.popProb * 100).toFixed(1);
    const fullWipePct = (sim.fullComboWipeProb * 100).toFixed(1);
    const passWipeCondPct = (sim.passengerWipeProbWhenPopped * 100).toFixed(1);
    const ddTxt = sim.deadlyDemiseExpr
      ? `Deadly Demise ${sim.deadlyDemiseExpr} (${(sim.deadlyDemiseProb * 100).toFixed(1)}% · ${sim.deadlyDemiseMeanMwWhenPopped.toFixed(2)} avg splash MW on nearby units)`
      : 'No Deadly Demise';

    root.innerHTML = `
      <div class="pop-wrap">
        <div class="co-header">
          <div>
            <strong style="font-size:14px;">💥 "Pop the Transport" Full-Chain Simulator</strong>
            <div style="font-size:12px;color:var(--muted);margin-top:2px;">
              Simulates 2,500 trials of <strong>Wave #1 → Transport Wreck → Deadly Demise &amp; Crash MWs (Cargo Battle-shocked!) → Wave #2 Volley</strong>.
            </div>
          </div>
          <button type="button" id="btnPopLoadTransportB" class="btn btn-sm">🛡️ Load Transport as Unit B</button>
        </div>

        <div class="pop-stage-grid">
          <div class="pop-stage-card">
            <div class="pop-stage-title">1️⃣ Wave #1 → Target Transport</div>
            <div class="pop-stage-sub">Wave #1: <strong>${esc(state.attacker.name)}</strong> (Live Unit A buffs active)</div>
            <div class="pop-fields">
              <label class="field-inline">
                <span>Wave #1 Phase</span>
                <select id="selPopW1Mode">
                  <option value="shooting" ${pt.mode === 'shooting' ? 'selected' : ''}>🎯 Shooting</option>
                  <option value="fighting" ${pt.mode === 'fighting' ? 'selected' : ''}>🗡️ Fighting</option>
                  <option value="both" ${pt.mode === 'both' ? 'selected' : ''}>⚔️ Shoot + Fight</option>
                </select>
              </label>
              <label class="field-inline">
                <span>Transport Faction</span>
                <select id="selPopTransFac">
                  <option value="ALL" ${pt.transportFaction === 'ALL' ? 'selected' : ''}>All Factions (${allTransports.length})</option>
                  ${transFactions.map((f) => `<option value="${esc(f)}" ${pt.transportFaction === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}
                </select>
              </label>
              <label class="field-inline">
                <span>Transport (${transport.stats.T}T · ${transport.stats.W}W · ${transport.stats.Sv}+)</span>
                <select id="selPopTransport">
                  ${filteredTransports.map((u) => `<option value="${esc(u.id)}" ${u.id === transport.id ? 'selected' : ''}>${esc(u.name)} (${u.pts} pts)</option>`).join('')}
                </select>
              </label>
              <button type="button" id="btnPopTransCover" class="toggle-chip ${pt.transportCover ? 'def-on' : ''}">
                <span class="dot"></span> 🧱 Transport in Cover
              </button>
            </div>
          </div>

          <div class="pop-stage-card">
            <div class="pop-stage-title">2️⃣ Embarked Cargo &amp; Crash Roll</div>
            <div class="pop-stage-sub">Capacity: <strong>${maxCap}</strong> · Disembarking units are <strong>😱 Battle-shocked</strong> (OC 0, No Strats)</div>
            <div class="pop-fields">
              <label class="field-inline">
                <span>Passengers (${legalPassengers.length && !pt.showAllPassengers ? 'Legal Cargo' : 'Faction Infantry'})</span>
                <select id="selPopPassenger">
                  ${passChoices.map((u) => `<option value="${esc(u.id)}" ${u.id === passenger.id ? 'selected' : ''}>${esc(u.name)} (${u.stats.T}T ${u.stats.W}W ${u.stats.Sv}+)</option>`).join('')}
                </select>
              </label>
              <div class="pop-inline-row">
                <label class="field-inline" style="flex:1;">
                  <span>Models</span>
                  <input type="number" id="inpPopPassModels" min="1" max="${effectiveMaxModels}" value="${pt.passengerModels}" />
                </label>
                <button type="button" id="btnPopEmergency" class="toggle-chip ${pt.emergencyDisembark ? 'bshock-on' : ''}" title="11th Ed Emergency Disembarkation (when surrounded / cannot fit within 3&quot;): models take 1 Mortal Wound on rolls of 1–3 instead of 1!">
                  <span class="dot"></span> ${pt.emergencyDisembark ? '🚨 Emergency (1–3 Fail)' : 'Normal Crash (1s Fail)'}
                </button>
              </div>
              <div class="pop-inline-row">
                <button type="button" id="btnPopPassCover" class="toggle-chip ${pt.passengerCover ? 'def-on' : ''}">
                  <span class="dot"></span> 🧱 Cargo Lands in Cover
                </button>
                <label class="co-chk-inline">
                  <input type="checkbox" id="chkPopAllPass" ${pt.showAllPassengers ? 'checked' : ''} />
                  <span>All Infantry</span>
                </label>
              </div>
            </div>
          </div>

          <div class="pop-stage-card">
            <div class="pop-stage-title">3️⃣ Wave #2 Follow-Up Volley</div>
            <div class="pop-stage-sub">Fires/Charges into surviving Battle-shocked passengers when Transport pops</div>
            <div class="pop-fields">
              <label class="field-inline">
                <span>Wave #2 Faction</span>
                <select id="selPopW2Fac">
                  <option value="ALL" ${pt.wave2Faction === 'ALL' ? 'selected' : ''}>All Factions</option>
                  ${wave2Factions.map((f) => `<option value="${esc(f)}" ${pt.wave2Faction === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}
                </select>
              </label>
              <label class="field-inline">
                <span>Wave #2 Unit</span>
                <select id="selPopW2Unit">
                  <option value="NONE" ${pt.wave2Id === 'NONE' ? 'selected' : ''}>— None (Pop + Crash Only) —</option>
                  ${wave2Pool.map((u) => `<option value="${esc(u.id)}" ${u.id === pt.wave2Id ? 'selected' : ''}>${esc(u.name)} (${u.pts} pts)</option>`).join('')}
                </select>
              </label>
              <div class="pop-inline-row">
                <label class="field-inline" style="flex:1;">
                  <span>Wave #2 Phase</span>
                  <select id="selPopW2Mode" ${pt.wave2Id === 'NONE' ? 'disabled' : ''}>
                    <option value="shooting" ${pt.wave2Mode === 'shooting' ? 'selected' : ''}>🎯 Shooting</option>
                    <option value="fighting" ${pt.wave2Mode === 'fighting' ? 'selected' : ''}>🗡️ Fighting</option>
                    <option value="both" ${pt.wave2Mode === 'both' ? 'selected' : ''}>⚔️ Shoot + Fight</option>
                  </select>
                </label>
                <label class="field-inline" style="width:92px;">
                  <span>Models</span>
                  <input type="number" id="inpPopW2Models" min="1" max="30" value="${wave2Unit ? wave2Unit.models : 5}" ${pt.wave2Id === 'NONE' ? 'disabled' : ''} />
                </label>
              </div>
            </div>
          </div>
        </div>

        <div class="pop-kpi-row">
          <div class="co-kpi-card accent-gold">
            <div class="co-kpi-lbl">💥 Transport Pop %</div>
            <div class="co-kpi-val">${popPct}%</div>
            <div class="co-kpi-sub">${sim.transportMeanDmg.toFixed(1)} / ${sim.transportMaxHp}W avg dmg</div>
          </div>
          <div class="co-kpi-card accent-red">
            <div class="co-kpi-lbl">🚨 Crash MWs (${pt.emergencyDisembark ? '1–3' : '1s'})</div>
            <div class="co-kpi-val">${sim.crashMeanMwWhenPopped.toFixed(2)} MW</div>
            <div class="co-kpi-sub">${sim.crashMeanSlainWhenPopped.toFixed(2)} slain when popped (${sim.crashMeanSlain.toFixed(2)} overall)</div>
          </div>
          <div class="co-kpi-card accent-blue">
            <div class="co-kpi-lbl">🎯 Wave #2 Follow-Up</div>
            <div class="co-kpi-val">${wave2Unit ? `${sim.wave2MeanSlainWhenPopped.toFixed(1)} slain` : 'Off'}</div>
            <div class="co-kpi-sub">${wave2Unit ? `${sim.wave2MeanDmgWhenPopped.toFixed(1)} avg dmg when popped` : 'Select a Wave #2 unit'}</div>
          </div>
          <div class="co-kpi-card accent-green">
            <div class="co-kpi-lbl">☠️ Full Transport + Cargo Wipe</div>
            <div class="co-kpi-val">${fullWipePct}%</div>
            <div class="co-kpi-sub">${passWipeCondPct}% cargo wipe once popped · ~${sim.totalPtsDestroyed.toFixed(0)} pts killed</div>
          </div>
        </div>

        <div class="pop-summary-bar">
          <span>💣 <strong>${esc(ddTxt)}</strong> (per 11th Ed Core Rules, Deadly Demise resolves before disembarkation — cargo is unaffected by its own transport's explosion).</span>
          <span>👥 Expected surviving <strong>${esc(sim.passengerName)}</strong>: <strong>${sim.passengerSurvivingModels.toFixed(1)} / ${sim.passengerModels}</strong> (Battle-shocked if popped).</span>
        </div>
      </div>
    `;

    const bind = (sel, ev, fn) => { const el = root.querySelector(sel); if (el) el.addEventListener(ev, fn); };
    bind('#selPopW1Mode', 'change', (e) => { pt.mode = e.target.value; renderPopTransportPanel(); });
    bind('#selPopTransFac', 'change', (e) => { pt.transportFaction = e.target.value; renderPopTransportPanel(); });
    bind('#selPopTransport', 'change', (e) => { pt.transportId = e.target.value; pt.passengerId = ''; renderPopTransportPanel(); });
    bind('#btnPopTransCover', 'click', () => { pt.transportCover = !pt.transportCover; renderPopTransportPanel(); });
    bind('#selPopPassenger', 'change', (e) => {
      pt.passengerId = e.target.value;
      const p = state.catalog.find((u) => u.id === pt.passengerId);
      const spm = (p && spacesById.get(p.id)) || 1;
      const capLim = Math.max(1, Math.floor(maxCap / spm));
      if (p) pt.passengerModels = Math.min(capLim, Math.max(1, Number(p.models) || 5));
      renderPopTransportPanel();
    });
    bind('#inpPopPassModels', 'change', (e) => {
      pt.passengerModels = Math.max(1, Math.min(effectiveMaxModels, parseInt(e.target.value, 10) || 1));
      renderPopTransportPanel();
    });
    bind('#btnPopEmergency', 'click', () => { pt.emergencyDisembark = !pt.emergencyDisembark; renderPopTransportPanel(); });
    bind('#btnPopPassCover', 'click', () => { pt.passengerCover = !pt.passengerCover; renderPopTransportPanel(); });
    bind('#chkPopAllPass', 'change', (e) => { pt.showAllPassengers = Boolean(e.target.checked); renderPopTransportPanel(); });
    bind('#selPopW2Fac', 'change', (e) => { pt.wave2Faction = e.target.value; renderPopTransportPanel(); });
    bind('#selPopW2Unit', 'change', (e) => { pt.wave2Id = e.target.value; pt.wave2Models = null; renderPopTransportPanel(); });
    bind('#selPopW2Mode', 'change', (e) => { pt.wave2Mode = e.target.value; renderPopTransportPanel(); });
    bind('#inpPopW2Models', 'change', (e) => {
      pt.wave2Models = Math.max(1, Math.min(30, parseInt(e.target.value, 10) || 1));
      renderPopTransportPanel();
    });
    bind('#btnPopLoadTransportB', 'click', () => {
      state.defenderFilter = { faction: 'ALL', query: '' };
      loadDefender(transport.id, false);
      recomputeAndRender(true);
      showToast(`🛡️ Loaded ${transport.name} into Unit B!`);
    });
  }

  // =========================================================================
  // 3A-5B. v7.0.0 FIRE OVERWATCH TRAP & POST-OVERWATCH CHARGE SIMULATOR
  // =========================================================================
  function renderOverwatchTrapPanel() {
    const root = document.getElementById('overwatchTrapRoot');
    if (!root || !state.attacker || !state.defender || !ENGINE.simulateOverwatchTrap) return;
    const ow = state.overwatchTrap;
    syncSideDetachmentAndStratagems('attacker');
    syncSideDetachmentAndStratagems('defender');

    const charger = ow.reverseSides ? state.defender : state.attacker;
    const overwatcher = ow.reverseSides ? state.attacker : state.defender;
    const chgOpts = ow.reverseSides
      ? { ...(state.options.defender || {}), models: Number(state.options.defender && state.options.defender.models) || state.defender.models }
      : { ...(state.options.attacker || {}), models: state.attacker.models };
    const owOpts = ow.reverseSides
      ? { ...(state.options.attacker || {}), models: state.attacker.models }
      : { ...(state.options.defender || {}), models: Number(state.options.defender && state.options.defender.models) || state.defender.models };
    const combatDistance = Number(ow.chargeDistance) || 7;

    const sim = ENGINE.simulateOverwatchTrap({
      charger,
      chargerOptions: chgOpts,
      overwatcher,
      overwatcherOptions: owOpts,
      chargeEnabled: Boolean(ow.chargeEnabled),
      chargeDistance: Number(ow.chargeDistance) || 7,
      chargeReroll: Boolean(ow.chargeReroll),
      combatDistance,
      trials: 2500,
      seed: 70101
    });

    const owBadge = sim.owBlockedByTitanic
      ? '🚫 TITANIC Cannot Fire Overwatch'
      : (sim.owBlockedByBattleShock
        ? '😱 Battle-shocked — Cannot Fire Overwatch'
        : (sim.owBlockedByEngaged
          ? '⚔️ Engaged — Cannot Fire Overwatch (BGNT In-Phase Only)'
          : (sim.owOutOfRange24
            ? '📏 Beyond 24" Overwatch Limit'
            : (sim.owActiveWeaponCount === 0
              ? `⚔️ No Ranged Weapons in ${sim.combatDistance}" Range`
              : (sim.hasTorrent
                ? `🔥 [TORRENT] Auto-Hit + ${sim.overwatchHitOn}+ Other Guns at ${sim.combatDistance}"`
                : `🎯 Unmodified ${sim.overwatchHitOn}+ to Hit at ${sim.combatDistance}"`)))));
    const fdNote = sim.owSkippedFiringDeckCount > 0
      ? ` · 🚫 ${sim.owSkippedFiringDeckCount} Firing Deck gun${sim.owSkippedFiringDeckCount === 1 ? '' : 's'} excluded (Shooting phase only)`
      : '';

    root.innerHTML = `
      <div class="pop-wrap">
        <div class="co-header">
          <div>
            <strong style="font-size:14px;">🎯 Fire Overwatch Trap &amp; Post-Overwatch Charge Simulator</strong>
            <div style="font-size:12px;color:var(--muted);margin-top:2px;">
              <strong>${esc(sim.overwatcherName)}</strong> fires Overwatch (${esc(owBadge)}${esc(fdNote)}) into charging <strong>${esc(sim.chargerName)}</strong>, then surviving chargers roll 2D6 &amp; strike in melee!
            </div>
          </div>
          <div class="co-controls">
            <button type="button" id="btnOwSwapRoles" class="btn btn-sm">⇄ Swap Charger / Overwatcher</button>
          </div>
        </div>

        <div class="ow-ctrl-bar">
          <label class="field-inline">
            <span>Charge Distance</span>
            <select id="selOwChargeDist">
              ${[3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((d) => `<option value="${d}" ${Number(ow.chargeDistance) === d ? 'selected' : ''}>${d}" Charge</option>`).join('')}
            </select>
          </label>
          <button type="button" id="btnOwChargeOn" class="toggle-chip ${ow.chargeEnabled ? 'on' : ''}">
            <span class="dot"></span> 🎲 Roll 2D6 Charge
          </button>
          <button type="button" id="btnOwChargeRr" class="toggle-chip ${ow.chargeReroll ? 'on' : ''}" ${ow.chargeEnabled ? '' : 'disabled'}>
            <span class="dot"></span> 🔄 1-CP Charge Re-roll
          </button>
          <span class="ow-verdict-pill">${esc(sim.verdict)}</span>
        </div>

        <div class="pop-kpi-row">
          <div class="co-kpi-card accent-red">
            <div class="co-kpi-lbl">🔥 Overwatch Casualties</div>
            <div class="co-kpi-val">${sim.owMeanSlain.toFixed(1)} / ${sim.chargerStartModels} slain</div>
            <div class="co-kpi-sub">${sim.owMeanDmg.toFixed(1)} avg dmg · ${(sim.owWipeProb * 100).toFixed(1)}% wiped before charge</div>
          </div>
          <div class="co-kpi-card accent-gold">
            <div class="co-kpi-lbl">🏃 Survive &amp; Connect %</div>
            <div class="co-kpi-val">${(sim.chargeAndSurviveProb * 100).toFixed(1)}%</div>
            <div class="co-kpi-sub">${(sim.chargerSurvivalProb * 100).toFixed(0)}% survive OW · ${sim.chargerSurvivingModels.toFixed(1)} avg survivors</div>
          </div>
          <div class="co-kpi-card accent-blue">
            <div class="co-kpi-lbl">⚔️ Post-OW Melee Output</div>
            <div class="co-kpi-val">${sim.postOwMeleeMeanDmgWhenConnected.toFixed(1)} dmg</div>
            <div class="co-kpi-sub">Untouched baseline: ${sim.baseMeleeMeanDmg.toFixed(1)} dmg (−${sim.meleeDmgLostPct.toFixed(0)}% lost to OW)</div>
          </div>
          <div class="co-kpi-card accent-green">
            <div class="co-kpi-lbl">💀 Post-OW Target Wipe %</div>
            <div class="co-kpi-val">${(sim.postOwTargetWipeProb * 100).toFixed(1)}%</div>
            <div class="co-kpi-sub">${(sim.postOwTargetWipeWhenConnected * 100).toFixed(0)}% if charge connects (vs ${(sim.baseTargetWipeProb * 100).toFixed(0)}% no-OW)</div>
          </div>
        </div>
      </div>
    `;

    const bind = (sel, ev, fn) => { const el = root.querySelector(sel); if (el) el.addEventListener(ev, fn); };
    bind('#btnOwSwapRoles', 'click', () => { ow.reverseSides = !ow.reverseSides; renderOverwatchTrapPanel(); });
    bind('#selOwChargeDist', 'change', (e) => { ow.chargeDistance = parseInt(e.target.value, 10) || 7; renderOverwatchTrapPanel(); });
    bind('#btnOwChargeOn', 'click', () => { ow.chargeEnabled = !ow.chargeEnabled; renderOverwatchTrapPanel(); });
    bind('#btnOwChargeRr', 'click', () => { ow.chargeReroll = !ow.chargeReroll; renderOverwatchTrapPanel(); });
  }

  // =========================================================================
  // 3A-5C. v7.0.0 2D TOUGHNESS × SAVE KILL-PROFILE HEATMAP
  // =========================================================================
  function renderKillHeatmapPanel() {
    const root = document.getElementById('killHeatmapRoot');
    if (!root || !state.attacker || !ENGINE.computeKillProfileHeatmap) return;
    const km = state.killMap;
    syncSideDetachmentAndStratagems('attacker');

    // Auto-select Fighting for melee-only units (and Shooting for ranged-only units) when Unit A changes so users never land on an all-0.0 matrix!
    const atkUnitSig = `${state.attacker.id || ''}:${state.attackerLeaderId || ''}`;
    if (km.autoUnitSig !== atkUnitSig) {
      km.autoUnitSig = atkUnitSig;
      const wpns = Array.isArray(state.attacker.weapons) ? state.attacker.weapons : [];
      const hasShoot = wpns.some((w) => w && w.active && w.phase === 'shooting' && Number(w.count) > 0);
      const hasFight = wpns.some((w) => w && w.active && w.phase === 'fighting' && Number(w.count) > 0);
      if (km.mode === 'shooting' && !hasShoot && hasFight) km.mode = 'fighting';
      else if (km.mode === 'fighting' && !hasFight && hasShoot) km.mode = 'shooting';
    }

    const res = ENGINE.computeKillProfileHeatmap({
      attacker: state.attacker,
      attackerOptions: { ...(state.options.attacker || {}), models: state.attacker.models },
      mode: km.mode || 'shooting',
      combatDistance: state.options.combatDistance != null ? Number(state.options.combatDistance) : undefined,
      defenderCover: Boolean(km.defenderCover),
      defenderAoc: Boolean(km.defenderAoc)
    });

    const isCb = document.documentElement.dataset.cb === '1';
    const cellStyle = (cell) => {
      const r = cell.heatRatio;
      if (res.maxDmg <= 0.01) return '';
      if (isCb) {
        // Okabe-Ito colorblind-safe ramp: blue -> amber -> bright gold
        const alpha = (0.12 + r * 0.56).toFixed(2);
        return r >= 0.65
          ? `background:rgba(0,114,178,${alpha});font-weight:800;`
          : (r >= 0.30 ? `background:rgba(230,159,0,${(0.12 + r * 0.40).toFixed(2)});` : `background:rgba(213,94,0,${(0.08 + (1 - r) * 0.16).toFixed(2)});`);
      }
      if (r >= 0.65) return `background:rgba(34,197,94,${(0.16 + r * 0.44).toFixed(2)});font-weight:800;`;
      if (r >= 0.30) return `background:rgba(245,158,11,${(0.12 + r * 0.34).toFixed(2)});`;
      return `background:rgba(239,68,68,${(0.08 + (1 - r) * 0.18).toFixed(2)});`;
    };

    root.innerHTML = `
      <div class="co-wrap">
        <div class="co-header">
          <div>
            <strong style="font-size:14px;">🔥 Unit A Kill-Profile Heatmap (Toughness T3–T14 × Save 6+ to 2+/4++)</strong>
            <div style="font-size:12px;color:var(--muted);margin-top:2px;">
              <strong>${esc(state.attacker.name)}</strong> (${state.attacker.models} model${state.attacker.models === 1 ? '' : 's'}) · ${esc(res.sweetSpotSummary)}
            </div>
          </div>
          <div class="co-controls">
            <div class="tab-strip">
              <button type="button" class="tab-btn ${km.mode === 'shooting' ? 'active' : ''}" data-km-mode="shooting">🎯 Shooting</button>
              <button type="button" class="tab-btn ${km.mode === 'fighting' ? 'active' : ''}" data-km-mode="fighting">🗡️ Fighting</button>
              <button type="button" class="tab-btn ${km.mode === 'both' ? 'active' : ''}" data-km-mode="both">⚔️ Both</button>
            </div>
            <button type="button" id="btnKmCover" class="toggle-chip ${km.defenderCover ? 'def-on' : ''}">
              <span class="dot"></span> 🧱 Target Cover
            </button>
            <button type="button" id="btnKmAoc" class="toggle-chip ${km.defenderAoc ? 'def-on' : ''}">
              <span class="dot"></span> 🛡️ Target AoC (-1 AP)
            </button>
          </div>
        </div>

        <div class="co-table-wrap">
          <table class="co-table km-table">
            <thead>
              <tr>
                <th>Toughness</th>
                ${res.saveProfiles.map((sp) => `<th>${esc(sp.label)}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${res.rows.map((row) => `
                <tr>
                  <td class="mono"><strong>T${row.T}</strong> <span class="co-note">${row.isVehicleBand ? 'Veh' : 'Inf'}</span></td>
                  ${row.cells.map((cell) => `
                    <td class="mono km-cell" style="${cellStyle(cell)}" title="${esc(state.attacker.name)} vs T${cell.T} ${esc(cell.saveLabel)} (${cell.isVehicle ? 'VEHICLE' : 'INFANTRY'}): ${cell.meanDmg.toFixed(2)} avg raw damage">
                      ${cell.meanDmg.toFixed(1)}
                    </td>
                  `).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
        <div class="co-note">
          Values show exact analytical expected raw damage (including all live Unit A Leaders, Detachment Rules, Enhancements, Stratagems &amp; [ANTI-INFANTRY]/[ANTI-VEHICLE] breakpoints). T3–T8 rows evaluate <code>INFANTRY</code> targets; T9–T14 &amp; final column evaluate <code>VEHICLE</code> targets.
        </div>
      </div>
    `;

    root.querySelectorAll('[data-km-mode]').forEach((b) => {
      b.addEventListener('click', () => { km.mode = b.dataset.kmMode; renderKillHeatmapPanel(); });
    });
    const btnCov = root.querySelector('#btnKmCover');
    if (btnCov) btnCov.addEventListener('click', () => { km.defenderCover = !km.defenderCover; renderKillHeatmapPanel(); });
    const btnAoc = root.querySelector('#btnKmAoc');
    if (btnAoc) btnAoc.addEventListener('click', () => { km.defenderAoc = !km.defenderAoc; renderKillHeatmapPanel(); });
  }

  // =========================================================================
  // 3A-6. v6.0.0 SAVED CUSTOM MATCHUP BOOKMARKS LIBRARY
  // =========================================================================
  const SAVED_MATCHUPS_KEY = 'w40k_11th_saved_matchups_v1';

  function loadSavedMatchups() {
    try {
      const raw = localStorage.getItem(SAVED_MATCHUPS_KEY);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }

  function saveSavedMatchups() {
    try {
      localStorage.setItem(SAVED_MATCHUPS_KEY, JSON.stringify(state.savedMatchups || []));
    } catch { /* ignore quota */ }
    syncBookmarksBadge();
  }

  function syncBookmarksBadge() {
    const badge = document.getElementById('bookmarksCountBadge');
    if (badge) badge.textContent = String((state.savedMatchups || []).length);
  }

  function snapshotFullSideOptsForBookmark(o) {
    return {
      woundedFirstModelHp: o.woundedFirstModelHp ?? null,
      inCover: Boolean(o.inCover),
      stealth: Boolean(o.stealth),
      battleShocked: Boolean(o.battleShocked),
      fnp: o.fnp || null,
      armorOfContempt: Boolean(o.armorOfContempt),
      damageMod: o.damageMod || 'none',
      saveReroll: o.saveReroll || 'none',
      toughnessMod: Number(o.toughnessMod) || 0,
      invOverride: o.invOverride || null,
      fightOnDeathOn: o.fightOnDeathOn || null,
      withinHalfRange: Boolean(o.withinHalfRange),
      movedLe3: Boolean(o.movedLe3),
      engaged: Boolean(o.engaged),
      charged: Boolean(o.charged),
      indirectFire: Boolean(o.indirectFire),
      indirectSpotted: o.indirectSpotted !== false,
      lethalMode: o.lethalMode || 'optimal',
      hitMod: Number(o.hitMod) || 0,
      woundMod: Number(o.woundMod) || 0,
      strengthMod: Number(o.strengthMod) || 0,
      apMod: Number(o.apMod) || 0,
      hitReroll: o.hitReroll || 'none',
      woundReroll: o.woundReroll || 'none',
      critHitOn: Number(o.critHitOn) || 6,
      critWoundOn: Number(o.critWoundOn) || 6,
      useGrenades: Boolean(o.useGrenades),
      useTankShock: Boolean(o.useTankShock),
      useOverwatch: Boolean(o.useOverwatch),
      useCommandReroll: Boolean(o.useCommandReroll),
      regenMode: o.regenMode || 'auto',
      activeAbilities: { ...(o.activeAbilities || {}) },
      abilityChoices: { ...(o.abilityChoices || {}) },
      enhancements: deepClone(o.enhancements || []),
      enhancementChoices: { ...(o.enhancementChoices || {}) },
      detachmentId: o.detachmentId || null,
      detachmentRuleOn: o.detachmentRuleOn !== false,
      detachmentRuleChoices: { ...(o.detachmentRuleChoices || {}) },
      activeStratagemIds: [...(o.activeStratagemIds || [])],
      stratagemChoices: { ...(o.stratagemChoices || {}) }
    };
  }

  function captureArenaLoadout(side, omitLeaders = false) {
    const isAttacker = side === 'attacker';
    const unit = isAttacker ? state.attacker : state.defender;
    return {
      models: unit.models,
      choices: deepClone(isAttacker ? state.atkWargearChoices : state.defWargearChoices),
      configured: Array.isArray(unit.unprofiledWargear),
      weapons: (unit.weapons || []).filter((weapon) => !omitLeaders || !weapon.isLeaderWeapon).map((weapon) => ({
        id: weapon.id,
        active: Boolean(weapon.active),
        count: Number(weapon.count) || 0,
        baseCount: weapon._baseCount
      }))
    };
  }

  function applyArenaWargear(side, choices) {
    const unit = side === 'attacker' ? state.attacker : state.defender;
    const models = state.options[side].models || unit.models;
    const rule = ENGINE.getUnitWargearRules(CODEX, unit);
    if (!rule) return;
    for (const [index, selected] of Object.entries(choices || {})) {
      if (rule.o?.[index]?.s?.t !== 'all' || !selected || typeof selected !== 'object') continue;
      for (const choice of Object.keys(selected)) {
        if (Number(selected[choice]) > 0) selected[choice] = models;
      }
    }
    if (ENGINE.applyWargearChoicesToUnit(unit, models, CODEX, choices).weaponsUpdated) unit.models = models;
  }

  function setDefenderModelCount(count) {
    const models = Math.max(1, Math.min(30, Math.round(count || 1)));
    if (models === state.options.defender.models) return;
    state.options.defender.models = models;
    if (Array.isArray(state.defender.unprofiledWargear)) applyArenaWargear('defender', state.defWargearChoices);
  }

  function restoreArenaLoadout(side, saved) {
    if (!saved) return;
    const isAttacker = side === 'attacker';
    const unit = isAttacker ? state.attacker : state.defender;
    const options = state.options[side];
    const models = Number.isInteger(saved.models) && saved.models >= 1 && saved.models <= 30
      ? saved.models
      : unit.models;
    const choices = Object.fromEntries(Object.entries(saved.choices || {})
      .filter(([index, picks]) => /^\d+$/.test(index) && picks && typeof picks === 'object' && !Array.isArray(picks))
      .map(([index, picks]) => [index, Object.fromEntries(Object.entries(picks).filter(([choice, count]) =>
        /^\d+$/.test(choice) && Number.isInteger(count) && count > 0 && count <= 30
      ))]));
    if (isAttacker) state.atkWargearChoices = choices;
    else state.defWargearChoices = choices;
    if (saved.configured || Object.keys(choices).length) {
      ENGINE.applyWargearChoicesToUnit(unit, models, CODEX, choices);
    }
    if (!isAttacker) unit.models = models;
    if (!Array.isArray(saved.weapons)) return;
    const byId = new Map(saved.weapons.filter((weapon) => weapon && typeof weapon.id === 'string')
      .map((weapon) => [weapon.id, weapon]));
    for (const weapon of unit.weapons || []) {
      const prior = byId.get(weapon.id);
      if (!prior || !Number.isInteger(prior.count) || prior.count < 0 || prior.count > 300) continue;
      const fixedModelCount = weapon.isLeaderWeapon || weapon.isFiringDeckWeapon;
      weapon.count = isAttacker && models !== options.models && !fixedModelCount
        ? ENGINE.scaleWeaponCountForSurvivors({ ...weapon, count: prior.count }, models, options.models)
        : prior.count;
      weapon.active = Boolean(prior.active);
      if (Number.isInteger(prior.baseCount) && prior.baseCount >= 0 && prior.baseCount <= 300) {
        weapon._baseCount = prior.baseCount;
      }
    }
  }

  function captureCurrentMatchupSnapshot(customName) {
    const aName = state.attacker ? (state.attacker.baseName || state.attacker.name) : 'Unit A';
    const bName = state.defender ? (state.defender.baseName || state.defender.name) : 'Unit B';
    const cleanName = String(customName || '').trim() || `${aName} vs ${bName}`;
    const bm = {
      id: `bm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: cleanName.slice(0, 80),
      savedUtc: new Date().toISOString(),
      mode: state.mode,
      firstSide: state.options.firstSide || 'A',
      combatDistance: state.options.combatDistance != null ? Number(state.options.combatDistance) : null,
      attackerId: state.attackerId,
      attackerName: aName,
      attackerModels: state.attacker ? Number(state.attacker.models) || 1 : 1,
      attackerLeaderId: state.attackerLeaderId || null,
      attackerSupportId: state.attackerSupportId || null,
      attackerEmbarked: deepClone(state.attackerEmbarked || []),
      attackerLoadout: captureArenaLoadout('attacker'),
      attackerOpts: snapshotFullSideOptsForBookmark(state.options.attacker),
      defenderId: state.defenderId,
      defenderName: bName,
      defenderModels: Number(state.options.defender.models) || (state.defender ? Number(state.defender.models) || 1 : 1),
      defenderLeaderId: state.defenderLeaderId || null,
      defenderSupportId: state.defenderSupportId || null,
      defenderEmbarked: deepClone(state.defenderEmbarked || []),
      defenderLoadout: captureArenaLoadout('defender'),
      defenderOpts: snapshotFullSideOptsForBookmark(state.options.defender)
    };
    state.savedMatchups = [bm, ...(state.savedMatchups || [])].slice(0, 40);
    saveSavedMatchups();
    return bm;
  }

  function applySavedMatchupBookmark(id) {
    const bm = (state.savedMatchups || []).find((x) => x.id === id);
    if (!bm) return false;
    state.mode = bm.mode || 'duel';
    state.options.firstSide = bm.firstSide === 'B' ? 'B' : 'A';
    state.options.combatDistance = bm.combatDistance != null ? Number(bm.combatDistance) : null;
    if (bm.attackerId && state.catalog.some((u) => u.id === bm.attackerId)) {
      state.attackerFilter = { faction: 'ALL', query: '' };
      loadAttacker(bm.attackerId, false);
      if (bm.attackerModels >= 1) setAttackerModelCount(bm.attackerModels);
      if (bm.attackerLeaderId || bm.attackerSupportId) {
        attachAttackerLeader(bm.attackerLeaderId || null, bm.attackerSupportId || null);
      }
      state.attackerEmbarked = deepClone(bm.attackerEmbarked || []);
      if (state.attackerEmbarked.length) rebuildSideWithFiringDeck('attacker');
      restoreArenaLoadout('attacker', bm.attackerLoadout || { weapons: bm.attackerWeapons });
      if (bm.attackerOpts) Object.assign(state.options.attacker, deepClone(bm.attackerOpts));
    }
    if (bm.defenderId && state.catalog.some((u) => u.id === bm.defenderId)) {
      state.defenderFilter = { faction: 'ALL', query: '' };
      loadDefender(bm.defenderId, false);
      if (bm.defenderModels >= 1) state.options.defender.models = bm.defenderModels;
      if (bm.defenderLeaderId || bm.defenderSupportId) {
        attachDefenderLeader(bm.defenderLeaderId || null, bm.defenderSupportId || null);
      }
      state.defenderEmbarked = deepClone(bm.defenderEmbarked || []);
      if (state.defenderEmbarked.length) rebuildSideWithFiringDeck('defender');
      restoreArenaLoadout('defender', bm.defenderLoadout || { weapons: bm.defenderWeapons });
      if (bm.defenderOpts) Object.assign(state.options.defender, deepClone(bm.defenderOpts));
    }
    recomputeAndRender(true);
    showToast(`🔖 Loaded bookmark "${bm.name}"!`);
    return true;
  }

  function deleteSavedMatchupBookmark(id) {
    state.savedMatchups = (state.savedMatchups || []).filter((x) => x.id !== id);
    saveSavedMatchups();
    renderSavedMatchupsDrawer();
  }

  function renderSavedMatchupsDrawer() {
    const drawer = document.getElementById('savedMatchupsDrawer');
    const toggleBtn = document.getElementById('btnToggleBookmarks');
    if (!drawer) return;
    drawer.hidden = !state.bookmarksOpen;
    if (toggleBtn) toggleBtn.setAttribute('aria-expanded', String(Boolean(state.bookmarksOpen)));
    if (!state.bookmarksOpen) return;

    const aName = state.attacker ? (state.attacker.baseName || state.attacker.name) : 'Unit A';
    const bName = state.defender ? (state.defender.baseName || state.defender.name) : 'Unit B';
    const placeholder = `${aName} vs ${bName}`;
    const list = state.savedMatchups || [];

    drawer.innerHTML = `
      <div class="bm-bar-head">
        <div class="bm-save-row">
          <strong style="font-size:12.5px;">🔖 Saved Custom Matchups (${list.length}/40)</strong>
          <input type="text" id="inpBookmarkName" class="bm-input" maxlength="80" placeholder="${esc(placeholder)}" aria-label="Custom matchup bookmark name" />
          <button type="button" id="btnSaveCurrentMatchup" class="btn btn-primary btn-sm">💾 Save Current</button>
          <button type="button" id="btnCloseBookmarksDrawer" class="btn btn-sm" aria-label="Close Bookmarks">✕</button>
        </div>
      </div>
      ${list.length ? `
        <div class="bm-list">
          ${list.map((bm) => `
            <div class="bm-card">
              <div class="bm-card-main">
                <div class="bm-card-title">${esc(bm.name)}</div>
                <div class="bm-card-meta">
                  <span>${esc(bm.attackerModels)}× ${esc(bm.attackerName || bm.attackerId)}</span>
                  <span>vs</span>
                  <span>${esc(bm.defenderModels)}× ${esc(bm.defenderName || bm.defenderId)}</span>
                  <span class="bm-mode-pill">${esc(bm.mode)}</span>
                  ${bm.attackerLeaderId || bm.defenderLeaderId ? '<span class="bm-mode-pill">👑 Led</span>' : ''}
                  ${bm.combatDistance ? `<span class="bm-mode-pill">${bm.combatDistance}"</span>` : ''}
                </div>
              </div>
              <div class="bm-card-actions">
                <button type="button" class="btn btn-primary btn-sm" data-bm-load="${esc(bm.id)}">▶ Load</button>
                <button type="button" class="btn btn-sm" data-bm-del="${esc(bm.id)}" title="Delete bookmark" aria-label="Delete ${esc(bm.name)}">🗑️</button>
              </div>
            </div>
          `).join('')}
        </div>`
      : '<div class="bm-empty">No saved matchups yet. Configure Unit A, Unit B, Leaders, Detachments &amp; Stratagems, then click <strong>💾 Save Current</strong> to bookmark for instant 1-tap recall (included in Profile Backups).</div>'}
    `;

    const btnSave = drawer.querySelector('#btnSaveCurrentMatchup');
    const inp = drawer.querySelector('#inpBookmarkName');
    if (btnSave) {
      btnSave.addEventListener('click', () => {
        const bm = captureCurrentMatchupSnapshot(inp ? inp.value : '');
        renderSavedMatchupsDrawer();
        showToast(`🔖 Saved "${bm.name}" to Bookmarks!`);
      });
    }
    const btnClose = drawer.querySelector('#btnCloseBookmarksDrawer');
    if (btnClose) {
      btnClose.addEventListener('click', () => {
        state.bookmarksOpen = false;
        renderSavedMatchupsDrawer();
      });
    }
    drawer.querySelectorAll('[data-bm-load]').forEach((b) => {
      b.addEventListener('click', () => {
        applySavedMatchupBookmark(b.dataset.bmLoad);
        state.bookmarksOpen = false;
        renderSavedMatchupsDrawer();
      });
    });
    drawer.querySelectorAll('[data-bm-del]').forEach((b) => {
      b.addEventListener('click', () => {
        deleteSavedMatchupBookmark(b.dataset.bmDel);
        showToast('🗑️ Deleted saved matchup bookmark.');
      });
    });
  }

  // =========================================================================
  // 3B. BEGINNER-FRIENDLY LIVE TACTICAL INSIGHT BAR & INTERACTIVE 40K GUIDE
  // =========================================================================
  const GUIDE_HIDDEN_KEY = 'w40k_11th_hide_beginner_bar';
  let beginnerBarCollapsed = false;
  try { beginnerBarCollapsed = localStorage.getItem(GUIDE_HIDDEN_KEY) === '1'; } catch { /* ignore */ }

  function formatActiveCoreRuleOverridesHTML() {
    if (!ENGINE || typeof ENGINE.countActiveRuleOverrides !== 'function') return '';
    const cnt = ENGINE.countActiveRuleOverrides();
    if (cnt <= 0) return '';
    const cur = ENGINE.getActiveCoreRuleOverrides();
    const def = ENGINE.DEFAULT_CORE_RULE_OVERRIDES || {};
    const labels = [];
    if (cur.coverMode !== def.coverMode) labels.push('Cover: +1 Save');
    if (cur.stealthBlocksIgnoresCover !== def.stealthBlocksIgnoresCover) labels.push('Ignores Cover Bypasses Stealth');
    if (cur.devWoundsSpillover !== def.devWoundsSpillover) labels.push('Dev Wounds Spillover');
    if (cur.hazardousFailMax !== def.hazardousFailMax) labels.push('Hazardous Fails on 1 Only');
    if (cur.hazardousNonVehMw !== def.hazardousNonVehMw) labels.push('Hazardous 3 MW All');
    if (cur.overwatchHitOn !== def.overwatchHitOn) labels.push('Overwatch 5+');
    if (cur.indirectUnspottedMin !== def.indirectUnspottedMin) labels.push('Indirect 4+ Floor');
    return `
      <div class="arena-errata-override-bar" role="status">
        <div class="arena-errata-override-text">
          <strong>⚡ ${cnt} Day-0 Core Rule Override${cnt > 1 ? 's' : ''} Active:</strong>
          <span>${esc(labels.join(' · '))}</span>
        </div>
        <div class="arena-errata-override-actions">
          <button type="button" class="btn btn-xs" data-open-live-errata="1">⚙️ Edit</button>
          <button type="button" class="btn btn-xs btn-primary" id="btnArenaResetRuleOverrides">↺ Reset to 11th Ed</button>
        </div>
      </div>
    `;
  }

  function renderBeginnerMatchupBanner() {
    const el = document.getElementById('beginnerMatchupBanner');
    if (!el || !state.attacker || !state.defender || !state.simResults) return;
    const overrideBarHtml = formatActiveCoreRuleOverridesHTML();
    const bindResetOverrideBtn = () => {
      const rBtn = el.querySelector('#btnArenaResetRuleOverrides');
      if (rBtn) rBtn.addEventListener('click', () => {
        saveCoreRuleOverrides({});
        recomputeAndRender(false);
        showToast('↺ Restored all Core Rules to Official 11th Edition baseline');
      });
    };
    if (beginnerBarCollapsed) {
      el.classList.add('is-collapsed');
      el.innerHTML = `
        ${overrideBarHtml}
        <div class="bib-collapsed-row">
          <span>💡 <strong>Beginner Tips Hidden</strong> — Click anytime for plain-English matchup takeaways &amp; 40K dice help.</span>
          <div class="bib-actions">
            <button type="button" class="btn btn-xs" data-open-guide="dice">🎓 Open 40K Guide</button>
            <button type="button" class="btn btn-xs" id="btnToggleBeginnerBar">Show Tips</button>
          </div>
        </div>
      `;
      bindResetOverrideBtn();
      const tBtn = el.querySelector('#btnToggleBeginnerBar');
      if (tBtn) tBtn.addEventListener('click', () => {
        beginnerBarCollapsed = false;
        try { localStorage.setItem(GUIDE_HIDDEN_KEY, '0'); } catch { /* ignore */ }
        renderBeginnerMatchupBanner();
      });
      return;
    }

    el.classList.remove('is-collapsed');
    const a = state.attacker;
    const b = state.defender;
    const sim = state.simResults;
    const ds = state.duelSim;
    const isDuel = isDuelMode(state.mode);
    const modeTitle = state.mode === 'shoot-wipe' ? 'Shoot to Wipe (One-Way)' : (state.mode === 'melee-duel' ? 'Fight Duel' : (state.mode === 'shoot-duel' ? 'Shoot Duel' : (state.mode === 'duel' ? 'Full Duel' : (state.mode === 'both' ? 'Shoot → Fight' : (state.mode === 'shooting' ? 'Shooting' : 'Melee')))));
    const coverHint = (ENGINE && ENGINE.getActiveCoreRuleOverrides && ENGINE.getActiveCoreRuleOverrides().coverMode === 'save+1')
      ? 'Cover (+1 Save)'
      : 'Cover (BS -1)';

    let takeawayHtml = '';
    if (state.mode === 'shoot-wipe' && ds) {
      const avgVol = ds.avgRoundsToWipe != null ? `<strong>${ds.avgRoundsToWipe.toFixed(1)} shooting volleys</strong>` : `<strong>over ${ds.maxRounds || 20} volleys</strong>`;
      const medTxt = ds.medianRoundsToWipe != null ? ` (median <strong>${ds.medianRoundsToWipe}</strong>${ds.p90RoundsToWipe != null ? ` · 90% wiped by Volley <strong>${ds.p90RoundsToWipe}</strong>` : ''})` : '';
      const regenTxt = ds.avgRegenB > 0.05 ? ` including <strong>+${ds.avgRegenB.toFixed(1)} W</strong> regenerated` : '';
      takeawayHtml = `
        <strong>Plain-English Takeaway (${esc(modeTitle)}):</strong> Firing alone with zero return fire, <strong>${esc(a.name)}</strong> needs ${avgVol}${medTxt} and <strong>${fmt(ds.avgTotalDmgToB, 1)} total wounds</strong>${regenTxt} to eliminate <strong>${esc(b.name)}</strong> (${pct(sim.summary.wipeProb)} 1-volley wipe · ${pct(ds.wipeProb)} wiped within ${ds.maxRounds || 20} volleys).
        <span class="bib-hint">Click <strong>▶ Play</strong> above to watch every volley play out until elimination, or click <strong>⇄ Swap</strong> to test the other side shooting!</span>
      `;
    } else if (isDuel && ds) {
      const aPct = (ds.winAProb * 100).toFixed(1);
      const bPct = (ds.winBProb * 100).toFixed(1);
      const fav = ds.winAProb >= ds.winBProb ? a.name : b.name;
      const favPct = Math.max(ds.winAProb, ds.winBProb) * 100;
      const closeness = Math.abs(ds.winAProb - ds.winBProb) < 0.12
        ? 'This is a razor-close clash!'
        : (favPct >= 75 ? `<strong>${esc(fav)}</strong> heavily dominates (${favPct.toFixed(0)}% win rate).` : `<strong>${esc(fav)}</strong> holds the advantage (${favPct.toFixed(0)}% win rate).`);
      const firstNm = ds.firstSide === 'B' ? b.name : a.name;
      takeawayHtml = `
        <strong>Plain-English Takeaway (${esc(modeTitle)}):</strong> ${closeness}
        Expected length: <strong>~${ds.avgRounds.toFixed(1)} rounds</strong> with <strong>${esc(firstNm)}</strong> acting first (${esc(a.name)} ${aPct}% vs ${esc(b.name)} ${bPct}%).
        <span class="bib-hint">Try toggling <strong>${coverHint}</strong>, attaching a <strong>👑 Leader</strong>, or clicking <strong>⇄ 1st</strong> above to see how the odds swing!</span>
      `;
    } else {
      const s = sim.summary;
      const bp = typeof ENGINE.computeKillBreakpoints === 'function' ? ENGINE.computeKillBreakpoints(sim, 6) : null;
      const bpCallout = bp && bp.summaryText && s.wipeProb < 0.95 ? ` <span class="bib-bp-pill" title="Exact discrete convolution of how many copies of Unit A are needed to wipe Unit B">🎯 ${esc(bp.summaryText)}</span>` : '';
      const wipeTxt = s.wipeProb >= 0.7 ? 'very likely to wipe the target' : (s.wipeProb >= 0.35 ? 'a solid coin-flip to wipe the target' : 'unlikely to wipe the full unit in one go');
      takeawayHtml = `
        <strong>Plain-English Takeaway (${esc(modeTitle)}):</strong>
        <strong>${esc(a.name)}</strong> averages <strong>${fmt(s.meanSlain, 1)} / ${sim.startModels} slain</strong> (${fmt(s.meanDmg, 1)} Wounds after Saves &amp; FNP) — ${wipeTxt} (<strong>${pct(s.wipeProb)}</strong> wipe chance).${bpCallout}
        <span class="bib-hint">Click <strong>▶ Play</strong> above to watch every Hit → Wound → Save → Damage die roll step-by-step!</span>
      `;
    }

    el.innerHTML = `
      ${overrideBarHtml}
      <div class="bib-main">
        <div class="bib-icon" aria-hidden="true">💡</div>
        <div class="bib-text">${takeawayHtml}</div>
      </div>
      <div class="bib-pills">
        <button type="button" class="bib-chip bib-chip-tour" data-start-tour="1">🧭 New to 40K? Live Tour</button>
        <button type="button" class="bib-chip" data-open-guide="newcomer">📖 How 40K Works</button>
        <button type="button" class="bib-chip" data-open-guide="dice">🎲 Dice Sequence</button>
        <button type="button" class="bib-chip" data-open-guide="leaders">👑 Leaders &amp; Wounds</button>
        <button type="button" class="bib-chip" data-open-guide="army">🛡️ Army Builder</button>
        <button type="button" class="bib-hide-btn" id="btnToggleBeginnerBar" title="Hide beginner tips (re-open anytime via 🎓 Guide)">Hide</button>
      </div>
    `;
    bindResetOverrideBtn();
    const tBtn = el.querySelector('#btnToggleBeginnerBar');
    if (tBtn) tBtn.addEventListener('click', () => {
      beginnerBarCollapsed = true;
      try { localStorage.setItem(GUIDE_HIDDEN_KEY, '1'); } catch { /* ignore */ }
      renderBeginnerMatchupBanner();
    });
  }

  function openBeginnerGuideModal(initialTab) {
    const body = document.getElementById('guideModalBody');
    if (!body) return;
    let activeTab = initialTab || 'newcomer';

    const renderGuide = () => {
      const tabs = [
        ['newcomer', '🧭 New to Warhammer 40K?'],
        ['dice', '🎲 4-Step Dice Sequence'],
        ['modes', '⚔️ 7 Combat Modes'],
        ['leaders', '👑 Leaders & Separate Wounds'],
        ['army', '🛡️ Armies & Meta Stats']
      ];
      let content = '';
      if (activeTab === 'newcomer') {
        content = `
          <div class="newcomer-hero-banner">
            <div>
              <h4>Welcome to Warhammer 40,000 (11th Edition)!</h4>
              <p>Never played Warhammer before? No problem! Here is everything you need in 60 seconds — plus a live interactive tour that walks you through every part of this website.</p>
            </div>
            <button type="button" class="btn btn-primary newcomer-tour-cta" id="btnLaunchTourFromModal">
              🧭 Start Live Guided Tour of This Website →
            </button>
          </div>

          <div class="guide-section-title">1. What Is Warhammer 40,000?</div>
          <div class="guide-flow-grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr));margin-bottom:14px;">
            <div class="guide-step-card step-hit">
              <div class="gsc-num">THE GAME</div>
              <h4>⚔️ Sci-Fi Tabletop Strategy</h4>
              <p>Two players command armies of painted sci-fi miniatures (Space Marines, Orks, Tyranids, Necrons &amp; 25 more) across a tabletop battlefield for <strong>5 Battle Rounds</strong>.</p>
            </div>
            <div class="guide-step-card step-wound">
              <div class="gsc-num">POINTS BUDGET</div>
              <h4>⚖️ Fair Armies (e.g. 2,000 pts)</h4>
              <p>Every unit has a <strong>Points (PTS)</strong> cost so armies stay balanced — e.g., 10 basic soldiers might cost 80 pts while a giant Knight walker costs 400+ pts.</p>
            </div>
            <div class="guide-step-card step-save">
              <div class="gsc-num">HOW YOU WIN</div>
              <h4>🏆 Hold Objectives &amp; Outfight</h4>
              <p>Score <strong>Victory Points</strong> by capturing battlefield objectives with your units' <strong>OC</strong> (Objective Control) while shooting and charging enemies off them using 6-sided dice (<strong>D6</strong>).</p>
            </div>
          </div>

          <div class="guide-section-title">2. How Every Turn Works (The 5 Phases)</div>
          <div class="newcomer-phases-strip">
            <div class="np-card"><span class="np-num">1</span><strong>Command</strong><span>Gain +1 Command Point (CP) for Stratagems &amp; test Battle-Shock.</span></div>
            <div class="np-card"><span class="np-num">2</span><strong>Movement</strong><span>Move models up to their <b>M</b> inches, deploy reserves, or take Cover.</span></div>
            <div class="np-card"><span class="np-num">3</span><strong>Shooting</strong><span>Fire ranged weapons: Roll <b>Hit → Wound → Save → Damage</b>!</span></div>
            <div class="np-card"><span class="np-num">4</span><strong>Charge</strong><span>Roll <b>2D6</b> to rush into melee combat (enemies can Fire Overwatch on 6+!).</span></div>
            <div class="np-card"><span class="np-num">5</span><strong>Fight</strong><span>Clash in close combat with chainswords, power fists &amp; claws!</span></div>
          </div>

          <div class="guide-section-title">3. What Can You Do On This Website?</div>
          <div class="guide-flow-grid" style="grid-template-columns:repeat(auto-fit,minmax(220px,1fr));">
            <div class="guide-step-card step-hit">
              <div class="gsc-num">TAB 1 · DICE ARENA</div>
              <h4>⚔️ Test Any Matchup Live</h4>
              <p>Pick any 2 of <strong>${state.catalog.length.toLocaleString()} units</strong>, attach <strong>👑 Leaders &amp; ✚ Supports</strong> (with separate wound bars!), hit <strong>▶ Watch Battle</strong>, and see exact 10,000-duel win odds + live dice rolls.</p>
            </div>
            <div class="guide-step-card step-wound">
              <div class="gsc-num">TAB 2 · ARMY BUILDER</div>
              <h4>🛡️ Build Your Dream Army</h4>
              <p>Pick any of <strong>29 factions</strong>, spend 3 Detachment Points, verify 11th Ed rules automatically, see the <strong>real dollar cost</strong> to buy the models via ThriftHammer, and duel any squad in 1 click!</p>
            </div>
            <div class="guide-step-card step-dmg">
              <div class="gsc-num">TAB 3 · META STATS</div>
              <h4>📊 Explore Pro Lists</h4>
              <p>See which armies are winning real Grand Tournaments right now and import any of <strong>226 winning lists</strong> into Battle Forge to study or test in the Arena.</p>
            </div>
          </div>

          <div class="guide-callout" style="margin-top:12px;">
            <strong>📖 Quick Dice &amp; Stat Cheatsheet:</strong>
            <span><b>D3</b> = Roll 1–3 randomly (NOT flat 3!)</span> · <span><b>D6</b> = 1–6 randomly</span> · <span><b>T</b> = Toughness</span> · <span><b>Sv / InSv</b> = Armor / Invuln Save</span> · <span><b>W</b> = Health (Wounds)</span> · <span><b>Hover or click any [ABILITY]</b> for plain-English help!</span>
          </div>
        `;
      } else if (activeTab === 'dice') {
        content = `
          <div class="guide-lead">Every Warhammer 40,000 attack follows the exact same <strong>4-step dice funnel</strong> using standard 6-sided dice (D6). Roll equal to or higher than the target number to succeed!</div>
          <div class="guide-flow-grid">
            <div class="guide-step-card step-hit">
              <div class="gsc-num">STEP 1</div>
              <h4>🎯 Roll to Hit (BS / WS)</h4>
              <p>Roll one D6 per Attack (<strong>A</strong>). Compare against <strong>BS</strong> (shooting) or <strong>WS</strong> (melee). A natural <strong>1</strong> always misses; a natural <strong>6</strong> is a <strong>Critical Hit</strong>.</p>
              <div class="gsc-tip"><strong>11th Ed Cover:</strong> Benefit of Cover worsens enemy ranged <strong>BS by 1</strong> (e.g. 3+ → 4+), making shots miss more often!</div>
            </div>
            <div class="guide-step-card step-wound">
              <div class="gsc-num">STEP 2</div>
              <h4>💥 Roll to Wound (S vs T)</h4>
              <p>Compare weapon <strong>Strength (S)</strong> against target <strong>Toughness (T)</strong> using the chart below. A natural <strong>6</strong> is a <strong>Critical Wound</strong> (triggers [DEVASTATING WOUNDS]).</p>
              <div class="guide-wound-mini">
                <span><strong>S ≥ 2×T</strong> → 2+</span>
                <span><strong>S &gt; T</strong> → 3+</span>
                <span><strong>S = T</strong> → 4+</span>
                <span><strong>S &lt; T</strong> → 5+</span>
                <span><strong>S ≤ ½T</strong> → 6+</span>
              </div>
            </div>
            <div class="guide-step-card step-save">
              <div class="gsc-num">STEP 3</div>
              <h4>🛡️ Saving Throw (Sv / InSv)</h4>
              <p>The defender rolls 1 D6 per wound. Weapon <strong>AP</strong> worsens Armor Save (e.g. 3+ vs AP -2 becomes 5+). <strong>Invulnerable Saves (InSv)</strong> ignore AP completely!</p>
              <div class="gsc-tip"><strong>Example:</strong> A Terminator (2+ / 4++) hit by AP -3 rolls its <strong>4++ Invuln</strong> instead of 5+.</div>
            </div>
            <div class="guide-step-card step-dmg">
              <div class="gsc-num">STEP 4</div>
              <h4>❤️ Damage &amp; Feel No Pain</h4>
              <p>Each failed save inflicts the weapon's <strong>Damage (D)</strong>. If the defender has <strong>Feel No Pain (e.g. 5+)</strong>, roll 1 D6 per point of damage to ignore it!</p>
              <div class="gsc-tip"><strong>11th Ed Key Rule:</strong> Excess normal damage does NOT spill onto the next model — AND [DEVASTATING WOUNDS] are capped at 1 model per crit!</div>
            </div>
          </div>
          <div class="guide-callout">
            <strong>📖 Quick Statline Decoder:</strong>
            <span><b>M</b> Move speed</span> · <span><b>T</b> Toughness</span> · <span><b>Sv</b> Armor Save</span> · <span><b>InSv</b> Invuln Save</span> · <span><b>W</b> Wounds (HP)</span> · <span><b>Ld</b> Morale</span> · <span><b>OC</b> Objective Control</span>
          </div>
        `;
      } else if (activeTab === 'modes') {
        content = `
          <div class="guide-lead">Pick how you want Unit A and Unit B to clash using the <strong>7 mode pills</strong> in the command bar:</div>
          <div class="guide-mode-grid">
            <div class="guide-mode-card"><strong>⚔️ Full Duel</strong><p>Both units shoot and charge into melee round-by-round (up to 5 rounds) until one side is eliminated. Shows 10,000-duel win odds!</p></div>
            <div class="guide-mode-card"><strong>🎯⚔️ Shoot Duel</strong><p>Pure ranged firefight! Both units stay at shooting distance and trade volleys round-by-round with zero melee (Cover &amp; [BLAST] stay active every round).</p></div>
            <div class="guide-mode-card"><strong>🗡️⚔️ Fight Duel</strong><p>Pure melee brawl! Both units start locked in close combat and trade melee swings round-by-round (no shooting).</p></div>
            <div class="guide-mode-card"><strong>🎯→🗡️ Shoot → Fight</strong><p>One-way full turn test: Unit A shoots Unit B, surviving target models carry over, then Unit A charges and fights in melee.</p></div>
            <div class="guide-mode-card"><strong>🎯 Shooting</strong><p>One-way ranged mathhammer: How much damage does Unit A deal to Unit B in one Shooting phase?</p></div>
            <div class="guide-mode-card"><strong>🎯☠️ Shoot to Wipe</strong><p>One-way shooting until elimination! Only Unit A shoots round-by-round (no return fire) to show exact volleys &amp; total damage needed to wipe Unit B.</p></div>
            <div class="guide-mode-card"><strong>🗡️ Fighting</strong><p>One-way melee mathhammer: How much damage does Unit A deal to Unit B in one Fight phase?</p></div>
          </div>
          <div class="guide-callout">
            <strong>⚡ Pro Tip:</strong> Use <strong>⇄ 1st</strong> in any Duel mode to test who wins when Unit B gets to shoot or swing first, or swap shooter/target in one-way modes!
          </div>
        `;
      } else if (activeTab === 'leaders') {
        content = `
          <div class="guide-lead">In <strong>11th Edition</strong>, Characters join Bodyguard squads to share powerful buffs AND stay protected until the Bodyguard falls:</div>
          <div class="guide-flow-grid" style="grid-template-columns:repeat(auto-fit,minmax(240px,1fr));">
            <div class="guide-step-card step-hit">
              <div class="gsc-num">RULE 24.22 &amp; 24.34</div>
              <h4>👑 1 Leader + ✚ 1 Support</h4>
              <p>Each Bodyguard squad can attach <strong>1 Primary Leader</strong> (like a <em>Captain</em> or <em>Warboss</em>) <strong>PLUS 1 Support Character</strong> (like an <em>Apothecary</em>, <em>Lieutenant</em>, or <em>Painboy</em>) at the same time!</p>
              <div class="gsc-tip">Look for the green <strong>Beginner Guide</strong> tips right under every Leader/Support card to see what their abilities do in plain English.</div>
            </div>
            <div class="guide-step-card step-wound">
              <div class="gsc-num">SEPARATE WOUND POOLS</div>
              <h4>🛡️ Bodyguard vs 👑 Leader vs ✚ Support</h4>
              <p>In simulations and in the Arena HUD, <strong>Bodyguard</strong>, <strong>Primary Leader (👑)</strong>, and <strong>Attached Support (✚)</strong> each have their <strong>own separate wound bars &amp; exact HP</strong> (never averaged together!). Normal attacks hit the Bodyguard first until wiped; only <strong>[PRECISION]</strong> attacks snipe directly into a Character's separate pool.</p>
            </div>
            <div class="guide-step-card step-dmg">
              <div class="gsc-num">ENHANCEMENTS</div>
              <h4>★ Who Can Take Enhancements?</h4>
              <p>Only <strong>non-Epic Hero Characters</strong> (or special 11th Ed <strong>Unit Upgrades</strong> like Custodes Dreadnoughts / Armigers) can take Enhancements — and each Enhancement enforces its exact official model/keyword rule (e.g. <em>Terminator model only</em>).</p>
              <div class="gsc-tip">In the Arena, attach a non-Epic Hero Character to a squad first to unlock Character Enhancements!</div>
            </div>
          </div>
        `;
      } else {
        content = `
          <div class="guide-lead">Everything you need to build a legal <strong>11th Edition Army</strong> and explore live <strong>Tournament Meta Stats</strong>:</div>
          <div class="guide-flow-grid" style="grid-template-columns:repeat(auto-fit,minmax(250px,1fr));">
            <div class="guide-step-card step-hit">
              <div class="gsc-num">BATTLE FORGE</div>
              <h4>🛡️ Build an Army in 3 Steps</h4>
              <p><strong>1. Pick any of 29 Armies</strong> and spend up to <strong>3 Detachment Points (DP)</strong> (you can mix 1-DP + 2-DP Detachments in 11th Edition!).<br/><strong>2. Add Units &amp; assign 1 Warlord (👑)</strong>.<br/><strong>3. Click ⚔️ Send to Arena</strong> on any squad (or Combined Leader + Bodyguard!) to test them live.</p>
            </div>
            <div class="guide-step-card step-save">
              <div class="gsc-num">META STATS</div>
              <h4>📊 Reading Competitive Stats</h4>
              <p><strong>• Real Win %:</strong> Win rate with mirror matches removed.<br/><strong>• Goldilocks 45%–55%:</strong> Games Workshop's healthy balance zone.<br/><strong>• Over-Rep ×:</strong> Above 1.0× means an army makes Top 4 more often than its player share.<br/><strong>• 227 Playable GT Lists:</strong> Click <strong>🛡️ Play in Battle Forge</strong> on any tournament-winning list across 202 different detachments to import &amp; tweak it instantly!</p>
            </div>
          </div>
        `;
      }

      body.innerHTML = `
        <div class="guide-tabs" role="tablist">
          ${tabs.map(([id, lbl]) => `
            <button type="button" class="guide-tab-btn ${activeTab === id ? 'active' : ''}" data-guide-tab="${id}">${lbl}</button>
          `).join('')}
        </div>
        <div class="guide-content">${content}</div>
      `;
      body.querySelectorAll('[data-guide-tab]').forEach((btn) => {
        btn.addEventListener('click', () => {
          activeTab = btn.dataset.guideTab;
          renderGuide();
        });
      });
      const tourCta = body.querySelector('#btnLaunchTourFromModal');
      if (tourCta) {
        tourCta.addEventListener('click', () => {
          closeModal('guideModal');
          startNewcomerTour(0);
        });
      }
    };

    renderGuide();
    openModal('guideModal');
  }

  // =========================================================================
  // 3C. INTERACTIVE "NEW TO WARHAMMER?" LIVE 7-STEP GUIDED WEBSITE TOUR
  // =========================================================================
  const TOUR_STEPS = [
    {
      view: 'arena',
      selector: '#arenaSection',
      badge: 'STEP 1 OF 7 · LIVE BATTLEFIELD',
      title: '⚔️ Watch Warhammer 40K Battles Play Out Live',
      body: 'This HD-2D Arena shows both squads fighting with accurate model counts, proportional miniature sizes, and weapon animations. Look right under the battlefield to see <strong>live segmented Wound bars</strong> — when you attach a 👑 Leader or ✚ Support, their wounds track in <strong>completely separate bars</strong> from the Bodyguard squad!',
      tryTip: 'Click ▶ Play or ⏭ Step in the top-right bar to watch every Hit → Wound → Save → Damage die roll one step at a time.'
    },
    {
      view: 'arena',
      selector: '#mobileArenaSetup',
      badge: 'STEP 2 OF 7 · MODES & VIEW',
      title: '🎯 Pick a Combat Mode (Full Duel, Shoot Duel, Shoot to Wipe)',
      body: 'Choose how the two units fight: <strong>Full Duel</strong> (both shoot &amp; charge until elimination), <strong>Shoot Duel</strong> (pure gunfight), <strong>Fight Duel</strong> (pure melee), <strong>🎯☠️ Shoot to Wipe</strong> (one-way shooting to see how many volleys to eliminate Unit B), or 1-turn checks. Use <strong>✨ Beginner</strong> for a clean layout or <strong>⚙️ Full</strong> for every matrix.',
      tryTip: 'On phones, open Matchup options for Beginner, Full, and Swap. Quick duels and playback contains the first-strike control.'
    },
    {
      view: 'arena',
      selector: '#kpiStrip',
      badge: 'STEP 3 OF 7 · READING THE ODDS',
      title: '📊 Plain-English Takeaway & 10,000-Trial Odds',
      body: 'Every time you change a unit, weapon, or rule, the engine runs thousands of official 11th Edition dice simulations instantly. You see expected models slain, wipe probability, and — whenever a Leader or Support is attached — a <strong>separate Bodyguard vs 👑 Leader vs ✚ Support survival breakdown</strong>.',
      tryTip: 'Hover or click any purple/gold [ABILITY] chip anywhere on the page for an instant beginner explanation.'
    },
    {
      view: 'arena',
      selector: '#attackerCard',
      badge: 'STEP 4 OF 7 · UNIT DATASHEETS',
      title: `🧬 Pick From All Official Units, Attach Leaders & Check Prices`,
      body: 'Filter by any of <strong>29 Armies</strong> or type a unit name to search. Adjust squad size, switch <strong>➤ Strike / Sweep</strong> weapon profiles (note: dice chips like <strong>D3</strong> roll 1–3 randomly!), attach a <strong>👑 Leader + ✚ Support</strong>, and click the green <strong>💵 price badge</strong> for live ThriftHammer US retail deals.',
      tryTip: 'Try searching "Intercessor Squad" and attaching both a Captain (👑) and an Apothecary (✚) to see 3 separate wound pools!'
    },
    {
      view: 'arena',
      selector: '#defenderCard',
      badge: 'STEP 5 OF 7 · 11TH ED RULES & TACTICS',
      title: '🛡️ Toggle Cover, Overwatch, Grenades & Fight on Death',
      body: 'Test real tabletop situations in 1 click: <strong>Benefit of Cover</strong> (worsens enemy BS by 1 in 11th Ed!), <strong>Stealth</strong>, <strong>☠️ Fight on Death</strong>, <strong>🔥 Fire Overwatch (6+)</strong>, <strong>💣 Grenades</strong>, <strong>🚜 Tank Shock</strong>, <strong>💥 Deadly Demise</strong>, and <strong>💚 Reanimation / Narthecium</strong>.',
      tryTip: 'Click any Core Ability pill (like Deep Strike or Feel No Pain) to read how it works in plain English.'
    },
    {
      view: 'army',
      selector: '#navBtnArmy',
      badge: 'STEP 6 OF 7 · BATTLE FORGE ARMY BUILDER',
      title: '🛡️ Build Legal 11th Edition Armies Across All 29 Codexes',
      body: 'Welcome to <strong>Battle Forge</strong>! Pick any faction, spend up to <strong>3 Detachment Points (DP)</strong> (including Max-6 Battleline &amp; Allied Detachments!), add units &amp; Enhancements with live legality checks, view the <strong>Entire Army Buy Cost</strong> in USD, and click <strong>⚔️ Send to Arena</strong> on any squad to test it immediately!',
      tryTip: 'You can share your army with a single phone-friendly link or import/export standard 40K list text.'
    },
    {
      view: 'meta',
      selector: '#navBtnMeta',
      badge: 'STEP 7 OF 7 · META STATS & LIVE TWO-PHONE SCOREBOARD',
      title: '🏆 Tournament Meta, 226 GT Lists & 📡 Live Phone Scoreboard',
      body: 'Explore real Grand Tournament win rates &amp; <strong>226 playable GT lists</strong> right here — and whenever you play on the tabletop, tap <strong>🏆 Scoreboard → 📡 Link Phones</strong> to sync VP, CP, Chess Clocks &amp; Secret 11th Ed Force Dispositions live between two phones via QR code!',
      tryTip: 'You are all set! Re-open 🧭 New to 40K? or 🎓 Guide in the top-right bar anytime you want a refresher.'
    }
  ];

  let tourActive = false;
  let tourStepIdx = 0;

  function stopNewcomerTour(returnToArena) {
    tourActive = false;
    const ov = document.getElementById('tourOverlay');
    if (ov) {
      ov.hidden = true;
      ov.innerHTML = '';
    }
    document.querySelectorAll('.tour-target-active').forEach((el) => el.classList.remove('tour-target-active'));
    if (returnToArena && state.appView !== 'arena') {
      switchAppView('arena');
    }
  }

  function positionTourSpotlight() {
    if (!tourActive) return;
    const ov = document.getElementById('tourOverlay');
    if (!ov || ov.hidden) return;
    const step = TOUR_STEPS[tourStepIdx];
    const target = step ? document.querySelector(step.selector) : null;
    const spot = ov.querySelector('.tour-spotlight');
    const pop = ov.querySelector('.tour-popover');
    if (!spot || !pop) return;

    const vw = window.innerWidth || 1200;
    const vh = window.innerHeight || 800;

    const r = target ? target.getBoundingClientRect() : null;
    if (target && r && r.width > 0 && r.height > 0) {
      const pad = 8;
      const sx = Math.max(4, r.left - pad);
      const sy = Math.max(4, r.top - pad);
      const sw = Math.min(vw - 8 - sx, r.width + pad * 2);
      const sh = Math.min(vh - 8 - sy, Math.min(r.height + pad * 2, vh * 0.65));
      spot.style.display = 'block';
      spot.style.left = `${Math.round(sx)}px`;
      spot.style.top = `${Math.round(sy)}px`;
      spot.style.width = `${Math.max(40, Math.round(sw))}px`;
      spot.style.height = `${Math.max(36, Math.round(sh))}px`;

      const popRect = pop.getBoundingClientRect();
      const pw = popRect.width || Math.min(420, vw - 24);
      const ph = popRect.height || 260;

      let left = sx + (sw - pw) / 2;
      left = Math.max(12, Math.min(vw - pw - 12, left));
      let top = sy + sh + 14;
      if (top + ph > vh - 12) {
        top = sy - ph - 14;
      }
      if (top < 12) {
        top = Math.max(12, Math.min(vh - ph - 12, vh - ph - 18));
      }
      pop.style.left = `${Math.round(left)}px`;
      pop.style.top = `${Math.round(top)}px`;
    } else {
      spot.style.display = 'none';
      const popRect = pop.getBoundingClientRect();
      pop.style.left = `${Math.max(12, Math.round((vw - (popRect.width || 400)) / 2))}px`;
      pop.style.top = `${Math.max(24, Math.round((vh - (popRect.height || 260)) / 2))}px`;
    }
  }

  function renderTourStep() {
    const ov = document.getElementById('tourOverlay');
    if (!ov) return;
    const step = TOUR_STEPS[tourStepIdx];
    if (!step) {
      stopNewcomerTour(true);
      return;
    }

    if (step.view && state.appView !== step.view) {
      switchAppView(step.view);
    }

    document.querySelectorAll('.tour-target-active').forEach((el) => el.classList.remove('tour-target-active'));
    const target = document.querySelector(step.selector);
    if (target) {
      target.classList.add('tour-target-active');
      try {
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      } catch {
        target.scrollIntoView();
      }
    }

    const isFirst = tourStepIdx === 0;
    const isLast = tourStepIdx === TOUR_STEPS.length - 1;
    ov.hidden = false;
    ov.innerHTML = `
      <div class="tour-spotlight" aria-hidden="true"></div>
      <div class="tour-popover" role="document">
        <div class="tour-pop-top">
          <span class="tour-step-badge">${esc(step.badge)}</span>
          <button type="button" class="tour-close-btn" id="btnTourSkipTop" title="Exit Guided Tour (Esc)">✕ Skip</button>
        </div>
        <h4 class="tour-pop-title">${step.title}</h4>
        <p class="tour-pop-body">${step.body}</p>
        <div class="tour-try-tip"><strong>💡 Try This:</strong> ${step.tryTip}</div>
        <div class="tour-pop-footer">
          <div class="tour-dots" aria-label="Tour progress">
            ${TOUR_STEPS.map((_, idx) => `<button type="button" class="tour-dot ${idx === tourStepIdx ? 'active' : ''}" data-tour-jump="${idx}" aria-label="Go to step ${idx + 1}"></button>`).join('')}
          </div>
          <div class="tour-nav-btns">
            <button type="button" class="btn btn-sm" id="btnTourLearnRules" title="Open plain-English How Warhammer 40K Works primer">📖 40K Basics</button>
            ${!isFirst ? `<button type="button" class="btn btn-sm" id="btnTourPrev">← Back</button>` : ''}
            <button type="button" class="btn btn-sm btn-primary" id="btnTourNext">${isLast ? '🎉 Finish Tour' : 'Next →'}</button>
          </div>
        </div>
      </div>
    `;

    ov.querySelector('#btnTourSkipTop').addEventListener('click', () => stopNewcomerTour(false));
    const prevBtn = ov.querySelector('#btnTourPrev');
    if (prevBtn) prevBtn.addEventListener('click', () => { tourStepIdx = Math.max(0, tourStepIdx - 1); renderTourStep(); });
    ov.querySelector('#btnTourNext').addEventListener('click', () => {
      if (isLast) {
        stopNewcomerTour(true);
        showToast('🎉 Guided Tour complete! Click ▶ Watch Battle or pick any 2 units to try it yourself!');
      } else {
        tourStepIdx++;
        renderTourStep();
      }
    });
    ov.querySelector('#btnTourLearnRules').addEventListener('click', () => {
      stopNewcomerTour(false);
      openBeginnerGuideModal('newcomer');
    });
    ov.querySelectorAll('[data-tour-jump]').forEach((dot) => {
      dot.addEventListener('click', () => {
        tourStepIdx = parseInt(dot.dataset.tourJump, 10) || 0;
        renderTourStep();
      });
    });

    // Position synchronously on Frame 0 (zero flash) AND re-settle after smooth scroll completes
    positionTourSpotlight();
    requestAnimationFrame(positionTourSpotlight);
    setTimeout(positionTourSpotlight, 260);
    setTimeout(positionTourSpotlight, 520);
  }

  function startNewcomerTour(startIdx) {
    tourActive = true;
    tourStepIdx = Math.max(0, Math.min(TOUR_STEPS.length - 1, Number(startIdx) || 0));
    renderTourStep();
  }

  window.addEventListener('resize', positionTourSpotlight);
  window.addEventListener('scroll', positionTourSpotlight, true);

  function syncPhaseButtons() {
    document.querySelectorAll('.phase-btn').forEach((btn) => {
      const active = btn.dataset.mode === state.mode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
  }

  // =========================================================================
  // 4. KPI SUMMARY STRIP
  // =========================================================================
  function rebuildSideWithFiringDeck(side) {
    const isAtk = side === 'attacker';
    const curUnit = isAtk ? state.attacker : state.defender;
    const embarkedCfg = isAtk ? state.attackerEmbarked : state.defenderEmbarked;
    if (!curUnit || !ENGINE || !ENGINE.buildFiringDeckUnit) return;
    const resolved = (embarkedCfg || []).map((it) => {
      const pu = getCatalogUnit(it.unitId);
      if (!pu) return null;
      return {
        slotKey: it.slotKey,
        unit: pu,
        models: it.models,
        weaponId: it.weaponId || null,
        fdModels: it.fdModels
      };
    }).filter(Boolean);
    const merged = ENGINE.buildFiringDeckUnit(curUnit, resolved, CODEX);
    if (merged) {
      merged._baseModels = curUnit._baseModels || curUnit.models || 1;
      if (isAtk) state.attacker = merged;
      else state.defender = merged;
    }
  }

  function renderFiringDeckPanelHTML(side, unit) {
    if (!unit || !ENGINE || !ENGINE.getTransportProfile) return '';
    const prof = ENGINE.getTransportProfile(CODEX, unit);
    if (!prof || !(prof.fd > 0)) return '';
    const embarkedCfg = side === 'attacker' ? state.attackerEmbarked : state.defenderEmbarked;
    const summary = unit.firingDeckSummary || {
      fd: prof.fd, cap: prof.cap, usedSpaces: 0, usedFdSlots: 0,
      totalEmbarkedModels: 0, transportPts: Number(unit.pts) || 0,
      passengersPts: 0, combinedPts: Number(unit.pts) || 0,
      valid: true, issues: [], passengers: []
    };
    const eligible = ENGINE.getEligiblePassengersForTransport(CODEX, state.catalog, unit);
    const capPct = prof.cap > 0 ? Math.min(100, Math.round((summary.usedSpaces / prof.cap) * 100)) : 0;
    const fdPct = prof.fd > 0 ? Math.min(100, Math.round((summary.usedFdSlots / prof.fd) * 100)) : 0;
    const remCap = Math.max(0, prof.cap - summary.usedSpaces);
    const remFd = Math.max(0, prof.fd - summary.usedFdSlots);
    const simDmg = (side === 'attacker' && state.simResults && state.simResults.summary) ? state.simResults.summary.meanDmg : null;
    const dmgPer100 = (simDmg != null && summary.combinedPts > 0) ? (simDmg / (summary.combinedPts / 100)) : null;

    return `
      <div class="fd-panel ${!summary.valid ? 'is-invalid' : ''}">
        <div class="fd-head">
          <div class="fd-title-row">
            <span class="fd-badge">🔥 FIRING DECK ${prof.fd}</span>
            <span class="fd-cap-badge">🚛 CAP ${prof.cap}</span>
            <strong style="font-size:12.5px;">Mix &amp; Match Embarked Shooters (Rule 24.14)</strong>
          </div>
          <div class="fd-combo-pts">
            ${summary.passengers.length
              ? `<span>💰 Combo: <strong>${summary.combinedPts} pts</strong> (${summary.transportPts} + ${summary.passengersPts})</span>${dmgPer100 != null ? ` · <span class="fd-eff">⚡ ${dmgPer100.toFixed(1)} W / 100 pts</span>` : ''}`
              : `<span style="color:var(--muted);">Add 1 or more units below to shoot through Firing Deck ${prof.fd}</span>`}
          </div>
        </div>

        <div class="fd-rule-text">
          ${esc(prof.t || `Transport capacity ${prof.cap} models. Up to ${prof.fd} embarked models shoot 1 ranged weapon each.`)}
          <span class="fd-rule-hint"> · Rule 24.14: Excludes [ONE SHOT]; Hazardous hits the Transport; mixes multiple units freely unless specified.</span>
        </div>

        <div class="fd-meters">
          <div class="fd-meter">
            <div class="fd-meter-lbl"><span>📦 Capacity</span><strong class="${summary.usedSpaces > prof.cap ? 'over' : ''}">${summary.usedSpaces} / ${prof.cap} spaces</strong></div>
            <div class="fd-bar-track"><div class="fd-bar-fill cap ${summary.usedSpaces > prof.cap ? 'over' : ''}" style="width:${capPct}%;"></div></div>
          </div>
          <div class="fd-meter">
            <div class="fd-meter-lbl"><span>🔥 Firing Ports</span><strong class="${summary.usedFdSlots > prof.fd ? 'over' : ''}">${summary.usedFdSlots} / ${prof.fd} used</strong></div>
            <div class="fd-bar-track"><div class="fd-bar-fill fd ${summary.usedFdSlots > prof.fd ? 'over' : ''}" style="width:${fdPct}%;"></div></div>
          </div>
        </div>

        ${!summary.valid ? `
          <div class="bf-wg-issues">
            ${summary.issues.map((m) => `<div>⚠️ ${esc(m)}</div>`).join('')}
          </div>
        ` : ''}

        <div class="fd-add-row">
          <select class="fd-add-select" data-fd-add-select="${side}" aria-label="Choose eligible unit to embark">
            <option value="">＋ Pick eligible unit to embark (${eligible.length} available · ${remCap} space${remCap === 1 ? '' : 's'} left)…</option>
            ${eligible.map((item) => {
              const pu = item.unit;
              const spTag = item.spacesPerModel > 1 ? ` · ${item.spacesPerModel}sp/m` : '';
              const fdTag = item.fdSlotsPerWeapon > 1 ? ` · ${item.fdSlotsPerWeapon} FD/gun` : '';
              const gunTag = item.hasRanged ? '' : ' [No Ranged]';
              return `<option value="${esc(pu.id)}">${esc(pu.name)} (${pu.models || 1}m · ${pu.pts || 0}pts${spTag}${fdTag})${gunTag}</option>`;
            }).join('')}
          </select>
          <button type="button" class="btn btn-sm btn-primary" data-fd-add-btn="${side}" ${remCap <= 0 ? 'disabled title="Transport Capacity full"' : ''}>＋ Embark</button>
          ${embarkedCfg.length ? `<button type="button" class="btn btn-sm" data-fd-clear="${side}" style="color:var(--danger);">✕ Clear All</button>` : ''}
        </div>

        ${summary.passengers.length ? `
          <div class="fd-passenger-list">
            ${summary.passengers.map((p, idx) => {
              const spr = MODELS ? MODELS.getSpriteUrl(p.unit.modelKey, p.unit.customPhotoUrl) : null;
              const fdGuns = ENGINE.getEligibleFiringDeckWeapons(p.unit);
              const cfgItem = embarkedCfg[idx] || {};
              const maxMoreModels = Math.floor(remCap / Math.max(1, p.spacesPerModel));
              const maxFireForThis = Math.min(p.models, p.firingModels + Math.floor(remFd / Math.max(1, p.fdSlotsPerWeapon)));
              return `
                <div class="fd-passenger-row ${!p.eligible ? 'is-invalid' : ''}">
                  <div class="fd-p-top">
                    <div class="bf-thumb" style="width:34px;height:34px;">${spr ? `<img src="${esc(spr)}" alt="${esc(p.unit.name)}" />` : ''}</div>
                    <div class="fd-p-info">
                      <div class="fd-p-name">
                        <strong>${esc(p.unit.name)}</strong>
                        <span class="fd-p-meta">${p.pts} pts · ${p.spacesUsed} space${p.spacesUsed === 1 ? '' : 's'}${p.spacesPerModel > 1 ? ` (${p.spacesPerModel}/m)` : ''}</span>
                      </div>
                      ${fdGuns.length ? `
                        <select class="fd-gun-select" data-fd-gun="${side}" data-fd-idx="${idx}" aria-label="Firing Deck weapon for ${esc(p.unit.name)}">
                          ${fdGuns.map((w) => `<option value="${esc(w.id)}" ${p.weaponId === w.id ? 'selected' : ''}>${esc(w.name)} (${esc(w.range)} · A${esc(w.A)} · ${w.skill ? w.skill + '+' : 'Auto'} · S${w.S} AP${w.AP} D${esc(w.D)})</option>`).join('')}
                        </select>
                      ` : `<div style="font-size:11px;color:var(--muted);font-style:italic;">No eligible non-[ONE SHOT] ranged weapons (rides along without using Firing Deck ports)</div>`}
                    </div>
                    <button type="button" class="btn btn-xs" data-fd-rm="${side}" data-fd-idx="${idx}" style="color:var(--danger);" title="Disembark ${esc(p.unit.name)}">✕</button>
                  </div>
                  <div class="fd-p-controls">
                    <span class="fd-ctrl-grp">Models:
                      <span class="stepper" style="transform:scale(0.88);">
                        <button type="button" data-fd-mstep="-1" data-fd-side="${side}" data-fd-idx="${idx}" aria-label="Decrease embarked ${esc(p.unit.name)} models" ${p.models <= 1 ? 'disabled' : ''}>−</button>
                        <span>${p.models}</span>
                        <button type="button" data-fd-mstep="1" data-fd-side="${side}" data-fd-idx="${idx}" aria-label="Increase embarked ${esc(p.unit.name)} models" ${maxMoreModels <= 0 ? 'disabled' : ''}>+</button>
                      </span>
                    </span>
                    ${fdGuns.length ? `
                      <span class="fd-ctrl-grp">🔥 Firing Ports (${p.slotsConsumed} used):
                        <span class="stepper" style="transform:scale(0.88);">
                          <button type="button" data-fd-fstep="-1" data-fd-side="${side}" data-fd-idx="${idx}" aria-label="Decrease firing ports for ${esc(p.unit.name)}" ${p.firingModels <= 0 ? 'disabled' : ''}>−</button>
                          <span>${p.firingModels}</span>
                          <button type="button" data-fd-fstep="1" data-fd-side="${side}" data-fd-idx="${idx}" aria-label="Increase firing ports for ${esc(p.unit.name)}" ${p.firingModels >= maxFireForThis ? 'disabled' : ''}>+</button>
                        </span>
                      </span>
                    ` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        ` : ''}
      </div>
    `;
  }

  function bindFiringDeckEvents(panel, side) {
    const isAtk = side === 'attacker';
    const unit = isAtk ? state.attacker : state.defender;
    const prof = unit && ENGINE.getTransportProfile ? ENGINE.getTransportProfile(CODEX, unit) : null;
    if (!prof || !(prof.fd > 0)) return;
    const getList = () => (isAtk ? state.attackerEmbarked : state.defenderEmbarked);

    const addBtn = panel.querySelector(`[data-fd-add-btn="${side}"]`);
    const addSel = panel.querySelector(`[data-fd-add-select="${side}"]`);
    const doEmbark = () => {
      const uid = addSel && addSel.value;
      if (!uid) {
        showToast('Pick an eligible unit from the dropdown to embark!');
        return;
      }
      const pUnit = getCatalogUnit(uid);
      if (!pUnit) return;
      const chk = ENGINE.canUnitEmbarkInTransport(unit, pUnit, CODEX);
      if (!chk.eligible) {
        showToast(`🚫 ${pUnit.name} cannot embark: ${chk.reason}`);
        return;
      }
      const curSum = unit.firingDeckSummary || { usedSpaces: 0, usedFdSlots: 0 };
      const remCap = Math.max(0, prof.cap - (curSum.usedSpaces || 0));
      const maxFit = Math.floor(remCap / Math.max(1, chk.spacesPerModel));
      if (maxFit <= 0) {
        showToast(`🚫 Not enough Transport Capacity left (${remCap} space${remCap === 1 ? '' : 's'} remaining, needs ${chk.spacesPerModel}/model).`);
        return;
      }
      const addModels = Math.min(Math.max(1, Number(pUnit.models) || 1), maxFit);
      const defW = ENGINE.pickDefaultFiringDeckWeapon(pUnit);
      const remPorts = Math.max(0, prof.fd - (curSum.usedFdSlots || 0));
      const autoFire = defW ? Math.min(addModels, Math.floor(remPorts / Math.max(1, chk.fdSlotsPerWeapon))) : 0;
      getList().push({
        slotKey: 'emb-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
        unitId: pUnit.id,
        models: addModels,
        weaponId: defW ? defW.id : null,
        fdModels: autoFire
      });
      rebuildSideWithFiringDeck(side);
      recomputeAndRender(false);
      showToast(`🚛 Embarked ${addModels}× ${pUnit.name} into ${unit.baseName || unit.name} (${autoFire} firing via Firing Deck ${prof.fd})!`);
    };
    if (addBtn) addBtn.addEventListener('click', doEmbark);

    const clearBtn = panel.querySelector(`[data-fd-clear="${side}"]`);
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (isAtk) state.attackerEmbarked = [];
        else state.defenderEmbarked = [];
        rebuildSideWithFiringDeck(side);
        recomputeAndRender(false);
        showToast(`Disembarked all passengers from ${unit.baseName || unit.name}.`);
      });
    }

    panel.querySelectorAll(`[data-fd-rm="${side}"]`).forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.fdIdx, 10);
        const list = getList();
        const removed = list.splice(idx, 1)[0];
        rebuildSideWithFiringDeck(side);
        recomputeAndRender(false);
        if (removed) {
          const pu = getCatalogUnit(removed.unitId);
          showToast(`Disembarked ${pu ? pu.name : 'unit'}.`);
        }
      });
    });

    panel.querySelectorAll(`[data-fd-gun="${side}"]`).forEach((sel) => {
      sel.addEventListener('change', () => {
        const idx = parseInt(sel.dataset.fdIdx, 10);
        const item = getList()[idx];
        if (!item) return;
        item.weaponId = sel.value || null;
        rebuildSideWithFiringDeck(side);
        recomputeAndRender(false);
      });
    });

    panel.querySelectorAll(`[data-fd-mstep][data-fd-side="${side}"]`).forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.fdIdx, 10);
        const delta = parseInt(btn.dataset.fdMstep, 10) || 0;
        const item = getList()[idx];
        if (!item) return;
        const nextM = Math.max(1, Math.min(30, (Number(item.models) || 1) + delta));
        item.models = nextM;
        if (delta > 0 && item.fdModels !== undefined) {
          item.fdModels = Math.min(nextM, (Number(item.fdModels) || 0) + delta);
        } else if (item.fdModels !== undefined && item.fdModels > nextM) {
          item.fdModels = nextM;
        }
        rebuildSideWithFiringDeck(side);
        recomputeAndRender(false);
      });
    });

    panel.querySelectorAll(`[data-fd-fstep][data-fd-side="${side}"]`).forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.fdIdx, 10);
        const delta = parseInt(btn.dataset.fdFstep, 10) || 0;
        const item = getList()[idx];
        if (!item) return;
        const curF = Number(item.fdModels) || 0;
        item.fdModels = Math.max(0, Math.min(Number(item.models) || 1, curF + delta));
        rebuildSideWithFiringDeck(side);
        recomputeAndRender(false);
      });
    });
  }

  function renderKPIStrip() {
    const sim = state.simResults;
    const s = sim.summary;
    const cards = [];

    cards.push(`
      <div class="kpi-box accent-primary">
        <div class="kpi-label">Expected Models Slain</div>
        <div class="kpi-value">${fmt(s.meanSlain)} <span style="font-size:14px;color:var(--muted)">/ ${sim.startModels}</span></div>
        <div class="kpi-sub">Median: <strong>${s.medianSlain}</strong> · IQR: ${s.p25Slain}–${s.p75Slain} · σ ${fmt(s.stdSlain)}</div>
      </div>
    `);

    const bp = typeof ENGINE.computeKillBreakpoints === 'function' ? ENGINE.computeKillBreakpoints(sim, 6) : null;
    const bpLine = bp && bp.summaryText
      ? `<div class="kpi-sub kpi-bp-sub" title="Exact number of identical activations of Unit A needed to reliably clear Unit B">🎯 <strong>${esc(bp.summaryText)}</strong></div>`
      : '';
    cards.push(`
      <div class="kpi-box accent-success">
        <div class="kpi-label">Unit Wipe Probability</div>
        <div class="kpi-value" style="color:${s.wipeProb >= 0.5 ? 'var(--success)' : 'var(--fg)'}">${pct(s.wipeProb)}</div>
        <div class="kpi-sub">Below Half-Strength: <strong>${pct(s.halfStrengthProb)}</strong></div>
        ${bpLine}
      </div>
    `);

    const atkFdSum = state.attacker && state.attacker.firingDeckSummary && state.attacker.firingDeckSummary.passengers.length
      ? state.attacker.firingDeckSummary
      : null;
    const fdEffSub = atkFdSum && atkFdSum.combinedPts > 0
      ? ` · 🔥 FD Combo: <strong>${(s.meanDmg / (atkFdSum.combinedPts / 100)).toFixed(1)} W / 100 pts</strong> (${atkFdSum.combinedPts} pts)`
      : '';
    cards.push(`
      <div class="kpi-box accent-shoot">
        <div class="kpi-label">Expected Wounds Inflicted</div>
        <div class="kpi-value">${fmt(s.meanDmg)} <span style="font-size:14px;color:var(--muted)">/ ${sim.maxTotalHp} W</span></div>
        <div class="kpi-sub">Median: <strong>${s.medianDmg} W</strong> · After Saves &amp; FNP${fdEffSub}</div>
      </div>
    `);

    if (state.mode === 'shoot-wipe' && state.duelSim) {
      const ds = state.duelSim;
      const volVal = ds.avgRoundsToWipe != null ? `${fmt(ds.avgRoundsToWipe, 2)} <span style="font-size:13px;color:var(--muted)">volleys</span>` : `>${ds.maxRounds || 20} <span style="font-size:13px;color:var(--muted)">volleys</span>`;
      const medBit = ds.medianRoundsToWipe != null ? `Median: <strong>${ds.medianRoundsToWipe}</strong>${ds.p90RoundsToWipe != null ? ` · 90% by V${ds.p90RoundsToWipe}` : ''}` : `Wiped in ${ds.maxRounds || 20} rds: <strong>${pct(ds.wipeProb)}</strong>`;
      const regBit = ds.avgRegenB > 0.05 ? ` (+${fmt(ds.avgRegenB, 1)}W regen)` : '';
      cards.push(`
        <div class="kpi-box accent-shoot">
          <div class="kpi-label">🎯☠️ Volleys to Eliminate (One-Way)</div>
          <div class="kpi-value" style="color:var(--shoot)">${volVal}</div>
          <div class="kpi-sub">${medBit} · Total DMG: <strong>${fmt(ds.avgTotalDmgToB, 1)} W</strong>${regBit}</div>
        </div>
      `);
    }

    if (state.mode === 'both') {
      cards.push(`
        <div class="kpi-box accent-fight">
          <div class="kpi-label">Shoot → Fight Split</div>
          <div class="kpi-value" style="font-size:19px;">
            <span style="color:var(--shoot)">${fmt(s.meanShootSlain)}</span>
            <span style="color:var(--muted)"> + </span>
            <span style="color:var(--fight)">${fmt(s.meanFightSlain)}</span>
          </div>
          <div class="kpi-sub">
            Wiped in Shooting: <strong>${pct(s.wipedInShootProb)}</strong>
            ${sim.useChargeCheck ? ` · Charge (${sim.chargeTarget}+): <strong>${pct(sim.chargeSuccessProb)}</strong>` : ''}
          </div>
        </div>
      `);
    }

    if (s.meanHazardFails > 0) {
      cards.push(`
        <div class="kpi-box accent-danger">
          <div class="kpi-label">⚠ 11th Ed Hazardous Risk</div>
          <div class="kpi-value" style="color:var(--danger)">${fmt(s.meanHazardFails)} <span style="font-size:13px">fails</span></div>
          <div class="kpi-sub">Fails on 1–2 (33.3% / weapon) · 1 MW (3 MW Monster/Vehicle)</div>
        </div>
      `);
    }

    // Separate Bodyguard / Primary Leader / Attached Support Wound Pools Simulation Breakdown!
    const isDuelNow = isDuelMode(state.mode);
    const ds = state.duelSim;
    const hasAttachedA = Boolean(isDuelNow && ds && ds.attachedCharsA && ds.attachedCharsA.length);
    const hasAttachedB = Boolean(
      (isDuelNow && ds && ds.attachedCharsB && ds.attachedCharsB.length) ||
      (!isDuelNow && sim.attachedBreakdown && sim.attachedBreakdown.hasAttached)
    );
    if (hasAttachedA || hasAttachedB) {
      const renderSidePoolLines = (sideTag, unitObj, bodyRem, bodyMax, bodyWipeProb, charsArr, isOneWay) => {
        const rows = [];
        const bName = (unitObj && (unitObj.baseName || unitObj.name)) || 'Bodyguard';
        rows.push(`
          <div class="akpi-row">
            <span class="akpi-role body">🛡️ Bodyguard</span>
            <span class="akpi-name">${esc(bName)}</span>
            <span class="akpi-val">${fmt(bodyRem, 1)} / ${bodyMax} W rem · <strong>${pct(bodyWipeProb, 0)} wiped</strong></span>
          </div>
        `);
        for (const ch of charsArr) {
          const isSup = Boolean(ch.isSupport || ch.role === 'support');
          const remHp = isOneWay ? ch.meanRemHp : ch.avgRemHp;
          const maxHp = isOneWay ? ch.startHp : ch.maxHp;
          const survP = ch.surviveProb !== undefined ? ch.surviveProb : (1 - (ch.slainProb || 0));
          rows.push(`
            <div class="akpi-row">
              <span class="akpi-role ${isSup ? 'sup' : 'ldr'}">${isSup ? '✚ Support' : '👑 Leader'}</span>
              <span class="akpi-name">${esc(ch.name)}</span>
              <span class="akpi-val">${fmt(remHp, 1)} / ${maxHp} W rem · <strong>${pct(survP, 0)} survives</strong></span>
            </div>
          `);
        }
        return `
          <div class="akpi-side-block">
            <div class="akpi-side-head">${sideTag} · Separate Wound Pools (${isOneWay ? 'Expected After Volley' : 'Expected After Duel'})</div>
            ${rows.join('')}
          </div>
        `;
      };

      const blocks = [];
      if (isDuelNow && ds) {
        if (hasAttachedA) {
          blocks.push(renderSidePoolLines('Unit A', state.attacker, ds.avgRemBodyHpA, ds.bodyMaxHpA, ds.bodyguardWipeProbA, ds.attachedCharsA, false));
        }
        if (hasAttachedB) {
          blocks.push(renderSidePoolLines('Unit B', state.defender, ds.avgRemBodyHpB, ds.bodyMaxHpB, ds.bodyguardWipeProbB, ds.attachedCharsB, false));
        }
      } else if (sim.attachedBreakdown && sim.attachedBreakdown.hasAttached) {
        const ab = sim.attachedBreakdown;
        blocks.push(renderSidePoolLines('Unit B (Target)', state.defender, ab.bodyguard.meanRemHp, ab.bodyguard.startHp, ab.bodyguard.wipeProb, ab.characters, true));
      }
      if (blocks.length > 0) {
        cards.push(`
          <div class="kpi-box kpi-attached-breakdown accent-primary">
            <div class="kpi-label">🛡️ Separate Bodyguard / 👑 Leader / ✚ Support Wounds</div>
            <div class="akpi-grid">${blocks.join('')}</div>
          </div>
        `);
      }
    }

    document.getElementById('kpiStrip').innerHTML = cards.join('');
  }

  // =========================================================================
  // 5. UNIT SELECTOR OPTIONS HELPER (SEARCHABLE + FACTION FILTERED)
  // =========================================================================
  function buildFactionFilterOptions(selectedFaction) {
    const factions = Array.from(new Set(state.catalog.map((u) => u.faction || 'Custom'))).sort();
    return `<option value="ALL" ${selectedFaction === 'ALL' ? 'selected' : ''}>All ${factions.length} Armies (${state.catalog.length.toLocaleString()})</option>` +
      factions.map((f) => {
        const cnt = state.catalog.filter((u) => u.faction === f).length;
        return `<option value="${esc(f)}" ${selectedFaction === f ? 'selected' : ''}>${esc(f)} (${cnt})</option>`;
      }).join('');
  }

  function matchesUnitSearchQuery(u, rawQuery) {
    const q = String(rawQuery || '').trim().toLowerCase();
    if (!q) return true;
    const stopWords = new Set(['with', 'and', 'of', 'the', 'in', 'on', 'for', 'a', 'an', 'to']);
    const normTok = (t) => {
      const s = t.replace(/[^a-z0-9]+/g, '');
      return s.length > 3 && s.endsWith('s') && !s.endsWith('ss') && !s.endsWith('us') && !s.endsWith('is') ? s.slice(0, -1) : s;
    };
    const tokens = q.split(/\s+/).map(normTok).filter((t) => t && !stopWords.has(t));
    if (!tokens.length) return true;
    const hayParts = [
      u.name || '',
      u.faction || '',
      ...(u.keywords || []),
      ...(u.searchAliases || []),
      ...((u.weapons || []).map((w) => (w && w.name) || ''))
    ];
    const hayRaw = hayParts.join(' ').toLowerCase();
    const hayNorm = hayRaw.replace(/[^a-z0-9]+/g, ' ');
    return tokens.every((tok) => hayNorm.includes(tok) || hayRaw.includes(tok));
  }

  function buildUnitOptionsHTML(selectedId, filterObj, compact = false) {
    const f = filterObj || { faction: 'ALL', query: '' };
    const q = (f.query || '').trim().toLowerCase();
    const filtered = state.catalog.filter((u) => {
      if (u.id === selectedId) return true; // always keep current selected unit visible
      if (f.faction && f.faction !== 'ALL' && u.faction !== f.faction) return false;
      if (q) return matchesUnitSearchQuery(u, q);
      return true;
    });

    const groups = new Map();
    for (const u of filtered) {
      const fac = u.faction || 'Custom';
      if (!groups.has(fac)) groups.set(fac, []);
      groups.get(fac).push(u);
    }
    let html = '';
    for (const [faction, units] of groups.entries()) {
      html += `<optgroup label="${esc(faction)}">`;
      for (const u of units) {
        const mark = u.isCustomUpdated ? ' ★' : '';
        const legTag = u.isLegends ? ' [Legends]' : '';
        const fdTxt = u.firingDeck ? ` · FD ${u.firingDeck}` : '';
        const ptsTxt = compact ? '' : (u.pts ? ` (${u.pts} pts${fdTxt})` : (fdTxt ? ` (FD ${u.firingDeck})` : ''));
        html += `<option value="${esc(u.id)}" ${u.id === selectedId ? 'selected' : ''}>${esc(u.name)}${ptsTxt}${legTag}${mark}</option>`;
      }
      html += `</optgroup>`;
    }
    return html;
  }

  // =========================================================================
  // 5B. OFFICIAL 11TH ED WARGEAR OPTIONS & LEGALITY BAR FOR DICE ARENA
  // =========================================================================
  function renderArenaWargearBarHTML(side, unit, modelCount) {
    if (!unit || !ENGINE || !ENGINE.validateUnitLoadout) return '';
    const choices = side === 'attacker' ? state.atkWargearChoices : state.defWargearChoices;
    const isOpen = side === 'attacker' ? state.atkWargearOpen : state.defWargearOpen;
    const val = ENGINE.validateUnitLoadout(unit, modelCount, CODEX, choices);
    const rule = ENGINE.getUnitWargearRules ? ENGINE.getUnitWargearRules(CODEX, unit) : null;
    const opts = (rule && rule.o) || [];
    const actionOptCount = opts.filter((o) => o && o.k !== 'note').length;
    const visualOnly = window.W40K_WEAPON_SPRITES?.getUnprofiledMountedWargear?.(unit) || [];

    const costTagForChoice = (ch) => {
      if (!rule || !rule.p) return '';
      let pts = 0;
      for (const it of (ch.i || [])) {
        for (const [pk, pv] of Object.entries(rule.p)) {
          if (ENGINE.wargearNamesMatch(it.n, pk)) pts += (Number(pv) || 0) * (Number(it.q) || 1);
        }
      }
      return pts > 0 ? ` (+${pts} pts)` : '';
    };

    return `
      <div class="arena-wg-box ${val.valid ? 'ok' : 'invalid'}">
        <div class="arena-wg-bar">
          <div class="arena-wg-left">
            <span class="bf-wg-pill ${val.valid ? 'ok' : 'invalid'}">
              ${val.valid ? '✓ Legal 11th Ed Loadout' : `⚠️ Illegal Loadout (${val.issues.length})`}
            </span>
            ${val.wargearPts > 0 ? `<span class="bf-wg-pill pts">+${val.wargearPts} pts wargear</span>` : ''}
            ${rule ? `
              <button type="button" class="btn btn-xs" data-arena-wg-toggle="${side}">
                ${isOpen ? '▴ Hide' : '⚙ Wargear Options'}${actionOptCount ? ` (${actionOptCount})` : ''}
              </button>
            ` : ''}
          </div>
          <div class="arena-wg-right">
            <button type="button" class="btn btn-xs ${state.strictWargear ? 'btn-strict-on' : ''}" data-arena-strict-toggle="1" title="When ON, checking a replacement weapon automatically swaps out the replaced weapon per official 40K rules">
              ${state.strictWargear ? '🔒 Legal Swaps: ON' : '🔓 Sandbox: Free Edit'}
            </button>
            ${!val.valid ? `<button type="button" class="btn btn-xs btn-primary" data-arena-wg-autofix="${side}">✨ Auto-Fix</button>` : ''}
            ${rule ? `<button type="button" class="btn btn-xs" data-arena-wg-reset="${side}" title="Restore official default loadout">↺ Default</button>` : ''}
          </div>
        </div>

        ${visualOnly.length ? `
          <p class="arena-wg-profile-note">Artwork only for ${esc(visualOnly.map(({ name }) => name).join(', '))}. The catalog has no attack profile for this gear.</p>
        ` : ''}

        ${!val.valid ? `
          <div class="bf-wg-issues" style="margin-top:6px;">
            ${val.issues.map((iss) => `<div>⚠️ ${esc(iss.message || iss)}</div>`).join('')}
          </div>
        ` : ''}

        ${rule && isOpen ? `
          <div class="arena-wg-drawer">
            ${rule.c && rule.c.length ? `<div class="bf-wg-comp"><strong>Unit Composition:</strong> ${esc(rule.c.join(' · '))}</div>` : ''}
            ${rule.l ? `<div class="bf-wg-loadout"><strong>Official Default Loadout:</strong> ${esc(rule.l)}</div>` : ''}
            ${opts.length ? `
              <div class="bf-wg-opts" style="margin-top:6px;">
                ${opts.map((opt, oi) => {
                  if (opt.k === 'note') return `<div class="bf-wg-note">ⓘ ${esc(opt.t)}</div>`;
                  const maxT = ENGINE.getOptionMaxTimes(opt, modelCount, rule);
                  const pickMax = Math.max(1, Number(opt.pm) || 1);
                  const limit = opt.s && opt.s.t === 'all' ? modelCount : (maxT * pickMax);
                  const sel = (choices && (choices[oi] || choices[String(oi)])) || {};
                  const used = Object.values(sel).reduce((s, v) => s + Math.max(0, Math.floor(Number(v) || 0)), 0);
                  const repLabel = (opt.k === 'replace' && opt.r && opt.r.length)
                    ? opt.r.map((r) => `${r.q > 1 ? r.q + '× ' : ''}${r.n}`).join(' + ')
                    : '';
                  const singlePick = limit === 1 && (opt.c || []).length >= 1;
                  const allOrNothing = opt.s && opt.s.t === 'all' && (opt.c || []).length >= 1;
                  const selectedSingleCi = Object.keys(sel).find((k) => Number(sel[k]) > 0);
                  return `
                    <div class="bf-wg-opt-row ${limit === 0 ? 'is-locked' : ''}">
                      <div class="bf-wg-opt-meta">
                        <span class="bf-wg-kind ${opt.k === 'replace' ? 'replace' : 'equip'}">
                          ${opt.k === 'replace' ? `🔄 REPLACES ${esc(repLabel)}` : '＋ OPTIONAL ADD-ON'}
                        </span>
                        <span class="bf-wg-scope">${esc((opt.s && opt.s.l) || '1 model')}${limit > 1 ? ` · <strong>${used}/${limit} used</strong>` : (limit === 0 ? ' · 🔒 Needs larger squad' : '')}</span>
                      </div>
                      <div class="bf-wg-opt-desc">${esc(opt.t)}</div>
                      ${limit === 0 ? '' : (singlePick || allOrNothing ? `
                        <div class="bf-wg-opt-ctrl">
                          <select data-arena-wg-select="${oi}" data-arena-wg-side="${side}" data-arena-wg-qty="${allOrNothing ? modelCount : 1}">
                            <option value="default" ${selectedSingleCi === undefined ? 'selected' : ''}>${opt.k === 'replace' ? `Keep Default (${esc(repLabel)})` : 'None (Do Not Equip)'}</option>
                            ${(opt.c || []).map((ch, ci) => `
                              <option value="${ci}" ${String(selectedSingleCi) === String(ci) ? 'selected' : ''}>
                                ${allOrNothing ? `All ${modelCount}× ` : ''}${esc(ch.l)}${esc(costTagForChoice(ch))}${ch.n ? ` — ${esc(ch.n)}` : ''}
                              </option>
                            `).join('')}
                          </select>
                        </div>
                      ` : `
                        <div class="bf-wg-step-list">
                          ${(opt.c || []).map((ch, ci) => {
                            const q = Math.max(0, Math.floor(Number(sel[ci] != null ? sel[ci] : sel[String(ci)]) || 0));
                            const canInc = used < limit && (!opt.nd || q < modelCount);
                            return `
                              <div class="bf-wg-step-item ${q > 0 ? 'is-chosen' : ''}">
                                <span class="bf-wg-step-lbl">${esc(ch.l)}<strong>${esc(costTagForChoice(ch))}</strong>${ch.n ? ` <em style="color:var(--muted);">(${esc(ch.n)})</em>` : ''}</span>
                                <div class="stepper" style="transform:scale(0.9);">
                                  <button type="button" data-arena-wg-step="-1" data-arena-wg-side="${side}" data-arena-wg-opt="${oi}" data-arena-wg-choice="${ci}" aria-label="Decrease ${esc(ch.l)}" ${q <= 0 ? 'disabled' : ''}>−</button>
                                  <span>${q}</span>
                                  <button type="button" data-arena-wg-step="1" data-arena-wg-side="${side}" data-arena-wg-opt="${oi}" data-arena-wg-choice="${ci}" aria-label="Increase ${esc(ch.l)}" ${!canInc ? 'disabled' : ''}>+</button>
                                </div>
                              </div>
                            `;
                          }).join('')}
                        </div>
                      `)}
                    </div>
                  `;
                }).join('')}
              </div>
            ` : `<div class="bf-wg-none">✓ Fixed Official Loadout — no optional swaps available for this unit.</div>`}
          </div>
        ` : ''}
      </div>
    `;
  }

  function bindArenaWargearEvents(panel, side) {
    const unit = side === 'attacker' ? state.attacker : state.defender;
    const modelCount = side === 'attacker' ? unit.models : state.options.defender.models;
    const getChoices = () => (side === 'attacker' ? state.atkWargearChoices : state.defWargearChoices);
    const setChoices = (v) => { if (side === 'attacker') state.atkWargearChoices = v; else state.defWargearChoices = v; };

    const togBtn = panel.querySelector(`[data-arena-wg-toggle="${side}"]`);
    if (togBtn) {
      togBtn.addEventListener('click', () => {
        if (side === 'attacker') state.atkWargearOpen = !state.atkWargearOpen;
        else state.defWargearOpen = !state.defWargearOpen;
        recomputeAndRender(false);
      });
    }
    const strictBtn = panel.querySelector('[data-arena-strict-toggle]');
    if (strictBtn) {
      strictBtn.addEventListener('click', () => {
        state.strictWargear = !state.strictWargear;
        showToast(state.strictWargear
          ? '🔒 Legal Swaps ON — checking a replacement weapon automatically swaps out the replaced weapon!'
          : '🔓 Sandbox Mode — free weapon editing (legality banner still checks rules!)');
        recomputeAndRender(false);
      });
    }
    const fixBtn = panel.querySelector(`[data-arena-wg-autofix="${side}"]`);
    if (fixBtn) {
      fixBtn.addEventListener('click', () => {
        const res = ENGINE.autoFixUnitLoadout(unit, modelCount, CODEX);
        showToast(res.fixed ? `✨ Auto-fixed ${unit.name}: ${res.changes[0]}` : 'Loadout is already legal!');
        recomputeAndRender(false);
      });
    }
    const resetBtn = panel.querySelector(`[data-arena-wg-reset="${side}"]`);
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        setChoices({});
        applyArenaWargear(side, {});
        showToast(`↺ Reset ${unit.name} to official default loadout.`);
        recomputeAndRender(false);
      });
    }
    panel.querySelectorAll(`[data-arena-wg-select][data-arena-wg-side="${side}"]`).forEach((selEl) => {
      selEl.addEventListener('change', () => {
        const oi = parseInt(selEl.dataset.arenaWgSelect, 10);
        const val = selEl.value;
        const choices = getChoices();
        if (val === 'default' || val === '') {
          delete choices[oi];
        } else {
          const ci = parseInt(val, 10);
          const qty = parseInt(selEl.dataset.arenaWgQty || '1', 10) || 1;
          choices[oi] = { [ci]: qty };
        }
        applyArenaWargear(side, choices);
        recomputeAndRender(false);
      });
    });
    panel.querySelectorAll(`[data-arena-wg-step][data-arena-wg-side="${side}"]`).forEach((btn) => {
      btn.addEventListener('click', () => {
        const oi = parseInt(btn.dataset.arenaWgOpt, 10);
        const ci = parseInt(btn.dataset.arenaWgChoice, 10);
        const delta = parseInt(btn.dataset.arenaWgStep, 10) || 0;
        const rule = ENGINE.getUnitWargearRules(CODEX, unit);
        const opt = rule && rule.o && rule.o[oi];
        if (!opt) return;
        const maxT = ENGINE.getOptionMaxTimes(opt, modelCount, rule);
        const pickMax = Math.max(1, Number(opt.pm) || 1);
        const limit = opt.s && opt.s.t === 'all' ? modelCount : (maxT * pickMax);
        const choices = getChoices();
        if (!choices[oi]) choices[oi] = {};
        const sel = choices[oi];
        const cur = Math.max(0, Math.floor(Number(sel[ci]) || 0));
        const usedOther = Object.entries(sel).reduce((s, [k, v]) => (Number(k) === ci ? s : s + Math.max(0, Math.floor(Number(v) || 0))), 0);
        const stepAmt = (opt.s && opt.s.t === 'all') ? modelCount : 1;
        const maxForThis = opt.nd ? Math.min(modelCount, Math.max(0, limit - usedOther)) : Math.max(0, limit - usedOther);
        const next = Math.max(0, Math.min(maxForThis, cur + (delta > 0 ? stepAmt : -stepAmt)));
        if (next === 0) delete sel[ci];
        else sel[ci] = next;
        if (!Object.keys(sel).length) delete choices[oi];
        applyArenaWargear(side, choices);
        recomputeAndRender(false);
      });
    });
  }

  // =========================================================================
  // 5C. NEEDED (BUILT-IN) VS OPTIONAL ABILITIES RENDERER FOR DICE ARENA
  // =========================================================================
  function hasCombatEffect(obj) {
    if (!obj) return false;
    if (obj.effect && Object.keys(obj.effect).length > 0) return true;
    if (Array.isArray(obj.choices) && obj.choices.length >= 2) return true;
    return false;
  }

  const ARMY_RULE_ID_PREFIXES = [
    'oath-', 'dark-pacts-', 'waaagh-', 'katah-', 'khorne-', 'nurgles-gift',
    'tyranid-synapse', 'tau-ftgg', 'adm-protector', 'adm-conqueror', 'am-order-',
    'dru-pfp', 'lov-', 'ik-lay-low', 'sm-devastator', 'ts-', 'ck-'
  ];

  function isArmyRuleAbility(ab) {
    if (!ab) return false;
    if (ab.isArmyRule) return true;
    const id = String(ab.id || '').toLowerCase();
    const desc = String(ab.description || '').toLowerCase();
    if (ARMY_RULE_ID_PREFIXES.some((p) => id.startsWith(p))) return true;
    return desc.startsWith('faction ability:') || desc.startsWith('codex: space marines bonus:') || desc.includes('army rule:');
  }

  function classifyUnitAbility(ab) {
    if (!hasCombatEffect(ab)) return 'reference';
    if (ab.category === 'required') return 'required';
    if (ab.category === 'optional' || isArmyRuleAbility(ab)) return 'optional';
    if (ab.defaultActive === true) return 'required';
    return 'optional';
  }

  function formatAbilityEffectPill(ab) {
    if (!ab) return '';
    if (ab.summary) return ab.summary;
    const e = ab.effect || {};
    const parts = [];
    const av = e.attacksMod || e.addA;
    const sv = e.strengthMod || e.addS;
    const dv = e.damageMod || e.addD;
    if (e.setAttacks) parts.push(`A = ${e.setAttacks}`);
    if (av) parts.push(`${av > 0 ? '+' : ''}${av} A`);
    if (sv) parts.push(`${sv > 0 ? '+' : ''}${sv} S`);
    if (e.apMod) parts.push(`AP ${e.apMod}`);
    if (dv) parts.push(`+${dv} D`);
    if (e.bsImprove) parts.push(`+${e.bsImprove} BS`);
    if (e.wsImprove) parts.push(`+${e.wsImprove} WS`);
    if (e.hitMod) parts.push(`${e.hitMod > 0 ? '+' : ''}${e.hitMod} Hit`);
    if (e.woundMod) parts.push(`${e.woundMod > 0 ? '+' : ''}${e.woundMod} Wound`);
    if (e.targetToughnessMod) parts.push(`${e.targetToughnessMod} Target T`);
    if (e.critHitOn) parts.push(`Crit ${e.critHitOn}+`);
    if (e.critWoundOn) parts.push(`Crit Wnd ${e.critWoundOn}+`);
    if (e.hitReroll === 'ones') parts.push('RR Hit 1s');
    else if (e.hitReroll === 'failed') parts.push('RR Hits');
    if (e.woundReroll === 'ones') parts.push('RR Wnd 1s');
    else if (e.woundReroll === 'failed') parts.push('RR Wounds');
    if (e.damageReroll) parts.push('RR Dmg');
    const grants = [];
    if (e.grantAbility) grants.push(e.grantAbility);
    if (Array.isArray(e.grantAbilities)) grants.push(...e.grantAbilities);
    if (e.grantShootingAbility) grants.push(e.grantShootingAbility);
    if (e.grantLethalHits) grants.push({ id: 'LETHAL HITS', condition: e.lethalCondition });
    if (e.grantSustainedHits) grants.push({ id: 'SUSTAINED HITS', value: e.grantSustainedHits });
    if (e.grantDevastatingWounds) grants.push({ id: 'DEVASTATING WOUNDS' });
    if (e.grantIgnoresCover) grants.push({ id: 'IGNORES COVER' });
    if (e.grantLance) grants.push({ id: 'LANCE' });
    if (e.grantPrecision) grants.push({ id: 'PRECISION' });
    if (e.grantTwinLinked) grants.push({ id: 'TWIN-LINKED' });
    for (const g of grants) {
      if (!g || !g.id) continue;
      if (g.id === 'ANTI') parts.push(`[ANTI-${g.keyword || ''} ${g.value || 4}+]`);
      else if (g.value) parts.push(`[${g.id} ${g.value}]`);
      else parts.push(`[${g.id}]`);
    }
    if (e.targetKeyword && e.targetKeyword.length) parts.push(`vs ${e.targetKeyword.join('/')}`);
    if (e.excludeTargetKeyword && e.excludeTargetKeyword.length) parts.push(`excl. ${e.excludeTargetKeyword.join('/')}`);
    if (e.toughnessMod) parts.push(`+${e.toughnessMod} T`);
    if (e.woundsMod) parts.push(`+${e.woundsMod} W`);
    if (e.setSv) parts.push(`${e.setSv}+ Sv`);
    if (e.saveMod) parts.push(`+${e.saveMod} Save`);
    if (e.grantInv) parts.push(`${e.grantInv}++ Inv`);
    if (e.invRangedOnly) parts.push(`${e.invRangedOnly}++ Ranged Inv`);
    if (e.grantFnp) parts.push(`FNP ${e.grantFnp}+`);
    if (e.grantLeaderFnp) parts.push(`Leader FNP ${e.grantLeaderFnp}+ (vs Precision)`);
    if (e.grantFnpMortal && e.grantFnpPsychic && e.grantFnpMortal === e.grantFnpPsychic) {
      parts.push(`FNP ${e.grantFnpMortal}+ vs Psychic/MW`);
    } else {
      if (e.grantFnpMortal) parts.push(`FNP ${e.grantFnpMortal}+ vs MW`);
      if (e.grantFnpPsychic) parts.push(`FNP ${e.grantFnpPsychic}+ vs Psychic`);
    }
    if (e.grantStealth) parts.push('Stealth');
    if (e.grantCover) parts.push('Cover');
    if (e.armorOfContempt) parts.push('Worsen AP 1');
    if (e.defDamageMod === 'half') parts.push('Half Dmg');
    else if (e.defDamageMod === 'minus1') parts.push('-1 Dmg');
    if (e.defHitPenalty) parts.push('-1 Hit (Def)');
    if (e.defHitPenaltyMelee) parts.push('-1 Hit (Melee)');
    if (e.minusOneToWound) parts.push('-1 Wound (Def)');
    if (e.woundModIfSGtT || e.defMinus1WoundIfSGreaterT) parts.push('-1 Wound if S>T');
    if (e.saveReroll === 'ones') parts.push('RR Save 1s');
    else if (e.saveReroll === 'failed') parts.push('RR Saves');
    if (e.fightsFirst) parts.push('Fights First');
    if (e.ignoreEngagementForShooting) parts.push('Shoot / [BLAST] in Engagement');
    else if (e.allowBlastInEngagement) parts.push(e.blastInEngagementWeapon ? `${e.blastInEngagementWeapon} [BLAST] OK in Engagement` : '[BLAST] OK in Engagement');
    if (e.ignoreEngagedHitPenalty) parts.push('No Engaged -1 Hit');
    if (e.blastSelfMwOn1) parts.push('Hit 1 = 1 Self MW');
    if (e.fightOnDeathOn) parts.push(e.fightOnDeathOn === 1 ? 'Fight on Death' : `Fight on Death ${e.fightOnDeathOn}+`);
    if (e.shootOnDeathOn) parts.push(e.shootOnDeathOn === 1 ? 'Shoot on Death' : `Shoot on Death ${e.shootOnDeathOn}+`);
    if (e.useTankShock) parts.push('Crushing Impact (0 CP · T D6 5+ MW)');
    if (e.useGrenades) parts.push('Explosives (0 CP · 6D6 4+ MW)');
    if (e.useOverwatch) parts.push(`Fire Overwatch (${e.overwatchOn || 6}+)`);
    if (e.chargeMortals) parts.push(e.chargeMortals.summary || 'Charge Mortal Wounds');
    if (Array.isArray(e.condEffects) && e.condEffects.length) {
      for (const ce of e.condEffects) {
        const sub = formatAbilityEffectPill({ effect: ce });
        if (sub) parts.push(`(+ ${sub})`);
      }
    }
    if (e.psychicOnly && parts.length && !parts.some((p) => /psychic/i.test(p))) {
      return `${parts.join(', ')} (Psychic)`;
    }
    return parts.join(', ');
  }

  function renderUnitAbilitiesSectionHTML(side, unit, opts) {
    const allAbs = (ENGINE && ENGINE.getEnrichedUnitAbilities)
      ? ENGINE.getEnrichedUnitAbilities(unit)
      : ((unit && unit.abilities) || []);
    const coreTags = (unit && unit.coreAbilities) || [];
    const facTags = (unit && unit.factionAbilities) || [];
    if (!allAbs.length && !coreTags.length && !facTags.length) return '';
    const isAtk = side === 'attacker';
    const isDuel = isDuelMode(state.mode);
    const dataAttr = isAtk ? 'data-atk-ab' : 'data-def-ab';
    const activeMap = (opts && opts.activeAbilities) || {};
    const choiceMap = (opts && opts.abilityChoices) || {};

    const requiredList = [];
    const optionalList = [];
    const refList = [];
    for (const ab of allAbs) {
      const cat = classifyUnitAbility(ab);
      if (cat === 'required') requiredList.push(ab);
      else if (cat === 'optional') optionalList.push(ab);
      else refList.push(ab);
    }
    // Sort optional abilities so unit-specific optional rules appear before Army Rule toggles
    optionalList.sort((a, b) => Number(isArmyRuleAbility(a)) - Number(isArmyRuleAbility(b)));

    const renderChip = (ab, kind) => {
      const on = ab.id in activeMap ? Boolean(activeMap[ab.id]) : Boolean(ab.defaultActive);
      const choices = Array.isArray(ab.choices) && ab.choices.length >= 2 ? ab.choices : null;
      const selChoiceId = choices ? (choiceMap[ab.id] || choices[0].id) : null;
      const pickedChoice = choices ? (choices.find((c) => c.id === selChoiceId) || choices[0]) : null;
      const role = (on && pickedChoice && pickedChoice.role) || ab.role || 'both';
      const isDefRole = role === 'defender';
      const isOffRole = role === 'attacker';
      const duelOnlyInOneWay = !isDuel && ((isAtk && isDefRole) || (!isAtk && isOffRole));
      const chargedState = opts && opts.charged !== undefined ? Boolean(opts.charged) : true;
      const disabledByCharge = Boolean(ab.requiresCharge && !chargedState);
      const effPill = choices
        ? (on && pickedChoice
          ? pickedChoice.label
          : (choices.length <= 2 ? choices.map((c) => c.label).join(' or ') : `${choices[0].label} / ${choices[1].label} +${choices.length - 2}`))
        : formatAbilityEffectPill(ab);
      const showPill = effPill && !ab.name.toLowerCase().includes(effPill.toLowerCase().slice(0, 12));
      const roleIcon = isDefRole ? '🛡️' : (isOffRole ? '⚔️' : '⚔️🛡️');
      const isArmy = isArmyRuleAbility(ab);
      const trigTag = isArmy
        ? 'ARMY RULE'
        : (choices ? '🔀 CHOOSE 1' : (ab.requiresCharge ? 'ON CHARGE' : (ab.optionalReason || '')));
      const onCls = (on && !disabledByCharge)
        ? (isDefRole || (!isAtk && !isOffRole) ? 'def-on' : 'on')
        : '';
      const tipParts = [ab.description || ab.name];
      if (effPill) tipParts.push(`Live Dice Effect: ${effPill}`);
      if (ab.exclusiveGroup) tipParts.push('Mutually exclusive stance — activating automatically turns off sibling options.');
      if (duelOnlyInOneWay) {
        tipParts.push(isAtk
          ? 'Defensive rule — applies automatically in Duel modes (and FNP protects against Hazardous).'
          : 'Offensive rule — applies automatically in Duel modes when Unit B strikes back.');
      }
      const btnHtml = `
        <button type="button" class="toggle-chip ab-chip-rich ${onCls} ${kind === 'required' ? 'ab-required' : 'ab-optional'} ${duelOnlyInOneWay ? 'ab-duel-tag' : ''}" ${dataAttr}="${esc(ab.id)}" title="${esc(tipParts.join(' · '))}">
          <span class="dot"></span>
          <span class="ab-role-ico" aria-hidden="true">${roleIcon}</span>
          <span class="ab-chip-name">${esc(ab.name)}${disabledByCharge ? ' (Needs Charge)' : ''}</span>
          ${showPill ? `<span class="ab-eff-pill">${esc(effPill)}</span>` : ''}
          ${trigTag && kind === 'optional' ? `<span class="ab-trig-pill ${isArmy ? 'army' : (choices ? 'choice-tag' : '')}">${esc(trigTag)}</span>` : ''}
          ${duelOnlyInOneWay ? `<span class="ab-duel-mini">Duel</span>` : ''}
        </button>
      `;
      if (choices && on && !disabledByCharge) {
        return `
          <div class="choice-chip-group ${isDefRole || (!isAtk && !isOffRole) ? 'def-accent' : ''}">
            ${btnHtml}
            <div class="choice-pill-bar" role="radiogroup" aria-label="Choose option for ${esc(ab.name)}">
              <span class="choice-pill-lbl">Pick 1:</span>
              ${choices.map((c) => `
                <button type="button" class="choice-pill-btn ${c.id === selChoiceId ? 'active' : ''}" role="radio" aria-checked="${c.id === selChoiceId ? 'true' : 'false'}" data-arena-ab-choice="${esc(ab.id)}" data-choice-id="${esc(c.id)}" data-arena-side="${side}" title="${esc(c.summary || c.label)}">
                  ${c.id === selChoiceId ? '● ' : '○ '}${esc(c.label)}
                </button>
              `).join('')}
            </div>
          </div>
        `;
      }
      return btnHtml;
    };

    const reqActiveCount = requiredList.filter((ab) => (ab.id in activeMap ? Boolean(activeMap[ab.id]) : Boolean(ab.defaultActive))).length;
    const optActiveCount = optionalList.filter((ab) => (ab.id in activeMap ? Boolean(activeMap[ab.id]) : Boolean(ab.defaultActive))).length;

    const isFullUi = state.uiMode === 'full';
    const shownChipNames = new Set(
      [...requiredList, ...optionalList].map((ab) => String(ab && ab.name || '').toLowerCase().trim()).filter(Boolean)
    );

    // Build deduplicated 40K App Datasheet Abilities lists:
    // - passiveSheetAbilities: unit abilities NOT already shown as toggle chips above (always shown cleanly, zero duplication!)
    // - unitSheetAbilities: ALL unit-specific official 11th Ed abilities with full prose (open in Full mode, 1-click expandable in Beginner mode)
    const unitSheetAbilities = [];
    const passiveSheetAbilities = [];
    const seenSheetAb = new Set();
    for (const ab of [...requiredList, ...optionalList, ...refList]) {
      if (!ab || !ab.name || isArmyRuleAbility(ab)) continue;
      const key = String(ab.name).toLowerCase().trim();
      if (seenSheetAb.has(key)) continue;
      seenSheetAb.add(key);
      unitSheetAbilities.push(ab);
      if (!shownChipNames.has(key)) passiveSheetAbilities.push(ab);
    }

    const renderAbilityRows = (list) => list.map((ab) => {
      const effPill = formatAbilityEffectPill(ab);
      return `
        <div class="w40k-ab-row">
          <div class="w40k-ab-row-title">
            <strong>${esc(ab.name)}</strong>
            ${effPill ? `<span class="ab-eff-pill">${esc(effPill)}</span>` : ''}
            ${ab.fromLeader ? `<span class="ab-trig-pill">LEADER</span>` : ''}
          </div>
          ${ab.description ? `<div class="w40k-ab-row-desc">${esc(ab.description)}</div>` : ''}
        </div>
      `;
    }).join('');

    return `
      <div class="arena-abilities-wrap">
        ${(coreTags.length || facTags.length) ? `
          <div class="w40k-core-strip">
            ${coreTags.length ? `<div class="w40k-core-line"><span class="w40k-core-lbl">CORE</span>${coreTags.map((t) => {
              const ex = RULES.explainUnitRuleTag ? RULES.explainUnitRuleTag(t, 'core', CODEX) : null;
              return `<button type="button" class="w40k-core-pill" data-unit-rule="${esc(t)}" data-unit-rule-kind="core" title="${esc(ex ? `${ex.title}: ${ex.summary} (Click for full rule)` : t)}">${esc(t)}</button>`;
            }).join('')}<span class="w40k-core-hint">Hover or click for rule</span></div>` : ''}
            ${facTags.length ? `<div class="w40k-core-line"><span class="w40k-core-lbl fac">FACTION</span>${facTags.map((t) => {
              const ex = RULES.explainUnitRuleTag ? RULES.explainUnitRuleTag(t, 'faction', CODEX) : null;
              return `<button type="button" class="w40k-core-pill fac" data-unit-rule="${esc(t)}" data-unit-rule-kind="faction" title="${esc(ex ? `${ex.title}: ${ex.summary} (Click for full rule)` : t)}">${esc(t)}</button>`;
            }).join('')}${!coreTags.length ? '<span class="w40k-core-hint">Hover or click for rule</span>' : ''}</div>` : ''}
          </div>
        ` : ''}

        ${requiredList.length ? `
          <div class="section-subhead ab-band-head">
            <span>🔒 Built-In Combat Abilities (${reqActiveCount}/${requiredList.length} on)</span>
            <span class="ab-band-hint">Always-on · click to toggle</span>
          </div>
          <div class="toggle-group ab-toggle-group">
            ${requiredList.map((ab) => renderChip(ab, 'required')).join('')}
          </div>
        ` : ''}

        ${optionalList.length ? `
          <div class="section-subhead ab-band-head">
            <span>⚡ Optional &amp; Army Rules (${optActiveCount}/${optionalList.length} active)</span>
            <span class="ab-band-hint">Situational &amp; Faction buffs</span>
          </div>
          <div class="toggle-group ab-toggle-group">
            ${optionalList.map((ab) => renderChip(ab, 'optional')).join('')}
          </div>
        ` : ''}

        ${(!isFullUi && passiveSheetAbilities.length) ? `
          <div class="w40k-ab-card">
            <div class="w40k-ab-card-head">
              <span>📜 PASSIVE DATASHEET ABILITIES (${passiveSheetAbilities.length})</span>
              <span class="w40k-ab-card-sub">Official 11th Edition</span>
            </div>
            <div class="w40k-ab-card-list">
              ${renderAbilityRows(passiveSheetAbilities)}
            </div>
          </div>
        ` : ''}

        ${unitSheetAbilities.length && (isFullUi || unitSheetAbilities.length > passiveSheetAbilities.length) ? `
          <details class="w40k-drawer w40k-ab-drawer" ${isFullUi ? 'open' : ''}>
            <summary>
              <span>📖 Full Official Ability Wording (${unitSheetAbilities.length})</span>
              <span class="w40k-drawer-meta">${isFullUi ? 'Official 11th Ed text' : 'Read full rules ▾'}</span>
            </summary>
            <div class="w40k-ab-card-list">
              ${renderAbilityRows(unitSheetAbilities)}
            </div>
          </details>
        ` : ''}
      </div>
    `;
  }

  // =========================================================================
  // 5C-2. OFFICIAL WARHAMMER 40K APP WEAPON TABLES (RANGED / MELEE + ➤ STRIKE/SWEEP + D3 VS 3)
  // =========================================================================
  function isDiceNotation(val) {
    return /\d*D\d+/i.test(String(val == null ? '' : val));
  }

  function describeDiceTooltip(val, statKind) {
    const s = String(val == null ? '' : val).trim().toUpperCase();
    const m = s.match(/^(\d*)D(\d+)([+-]\d+)?$/);
    if (!m) return statKind === 'D' ? `Flat ${s} Damage (fixed)` : (statKind === 'A' ? `Flat ${s} Attacks (fixed)` : '');
    const cnt = m[1] ? parseInt(m[1], 10) : 1;
    const sides = parseInt(m[2], 10);
    const flat = m[3] ? parseInt(m[3], 10) : 0;
    const lo = cnt + flat;
    const hi = cnt * sides + flat;
    const avg = (cnt * (sides + 1) / 2 + flat).toFixed(1).replace(/\.0$/, '');
    const kindLbl = statKind === 'D' ? 'Damage' : 'Attacks';
    return `Roll ${s} ${kindLbl} (${lo}–${hi}, avg ${avg}) — random dice roll, NOT flat ${sides}!`;
  }

  function format40kStatValueHTML(valStr, statKind, extraTip) {
    const s = String(valStr == null ? '' : valStr);
    if (isDiceNotation(s)) {
      const tip = [describeDiceTooltip(s, statKind), extraTip].filter(Boolean).join(' · ');
      return `<span class="w40k-dice-chip" title="${esc(tip)}">${esc(s)}</span>`;
    }
    const baseTip = (statKind === 'D' && /^\d+$/.test(s))
      ? `Flat ${s} Damage (fixed value)`
      : ((statKind === 'A' && /^\d+$/.test(s)) ? `Flat ${s} Attacks` : '');
    const tip = [baseTip, extraTip].filter(Boolean).join(' · ');
    return `<span class="w40k-flat-num" ${tip ? `title="${esc(tip)}"` : ''}>${esc(s)}</span>`;
  }

  function splitWeaponProfileName(name) {
    const raw = String(name || '').trim();
    const m = raw.match(/^(.+?)\s+[—–-]\s+(.+)$/);
    if (!m || m[1].trim().length < 3) return { base: raw, profile: null };
    return { base: m[1].trim(), profile: m[2].trim() };
  }

  function groupWeaponsBy40kProfile(weapons) {
    const out = [];
    const seenIdx = new Set();
    const parsed = weapons.map((w) => ({ w, ...splitWeaponProfileName(w.name) }));

    for (let i = 0; i < parsed.length; i++) {
      if (seenIdx.has(i)) continue;
      const cur = parsed[i];
      if (cur.profile) {
        const baseKey = cur.base.toLowerCase();
        const siblings = [cur];
        seenIdx.add(i);
        for (let j = i + 1; j < parsed.length; j++) {
          if (seenIdx.has(j)) continue;
          const cand = parsed[j];
          if (cand.profile && cand.base.toLowerCase() === baseKey && cand.w.phase === cur.w.phase) {
            siblings.push(cand);
            seenIdx.add(j);
          }
        }
        if (siblings.length >= 2) {
          out.push({ isGroup: true, groupTitle: cur.base, phase: cur.w.phase, items: siblings });
          continue;
        }
      }
      seenIdx.add(i);
      out.push({ isGroup: false, item: cur });
    }
    return out;
  }

  function render40kAppWeaponTablesHTML(side, unit, effMap, modelCount, badNames) {
    const isAtk = side === 'attacker';
    const toggleAttr = isAtk ? 'data-w-toggle' : 'data-def-w-toggle';
    const qtyAttr = isAtk ? 'data-w-qty' : 'data-def-w-qty';
    const pickAttr = isAtk ? 'data-w-profile-pick' : 'data-def-w-profile-pick';
    const grpQtyAttr = isAtk ? 'data-w-group-qty' : 'data-def-w-group-qty';

    const rangedList = (unit.weapons || []).filter((w) => w.phase === 'shooting');
    const meleeList = (unit.weapons || []).filter((w) => w.phase === 'fighting');

    const renderStatCell = (baseStr, effStr, dirClass, statKind, tip) => {
      if (String(baseStr) === String(effStr)) {
        return format40kStatValueHTML(effStr, statKind, tip);
      }
      return `<span class="stat-changed" title="${esc(tip || '')}">
        <span class="base-strike">${esc(baseStr)}</span>
        <span class="${dirClass}">${format40kStatValueHTML(effStr, statKind, '')}</span>
      </span>`;
    };

    const renderAbilityPills = (eff) => {
      if (!eff || !eff.abilityStatus || !eff.abilityStatus.length) return '';
      return `
        <div class="ability-pills">
          ${eff.abilityStatus.map((ab) => {
            let pCls = 'ab-pill';
            if (ab.id === 'HAZARDOUS') pCls += ' warn-pill';
            else if (ab.id === 'IGNORES COVER' && !ab.active && eff.effDef.stealth) pCls += ' blocked-pill';
            else if (ab.id === 'DEVASTATING WOUNDS' && ab.active) pCls += ' dev-pill';
            else if (ab.active) pCls += ' active';
            return `<button type="button" class="${pCls}" data-rule-id="${esc(ab.id)}" title="${esc(ab.reason)} — Click for official 11th Ed rule">
              [${esc(formatAbilityLabel(ab))}]
            </button>`;
          }).join('')}
        </div>
      `;
    };

    const renderPhaseTable = (phase, list) => {
      if (!list.length) return '';
      const isRanged = phase === 'shooting';
      const phaseActive = isAtk
        ? (state.mode === 'both' || state.mode === 'duel' || (state.mode === 'melee-duel' && !isRanged) || ((state.mode === 'shoot-duel' || state.mode === 'shoot-wipe') && isRanged) || state.mode === phase)
        : (state.mode === 'duel' || (state.mode === 'melee-duel' && !isRanged) || (state.mode === 'shoot-duel' && isRanged));
      const grouped = groupWeaponsBy40kProfile(list);

      return `
        <div class="w40k-sheet-section ${!phaseActive ? 'phase-muted' : ''}">
          <div class="w40k-sheet-bar ${isRanged ? 'ranged' : 'melee'}">
            <span class="w40k-sheet-bar-title">${isRanged ? '🎯 RANGED WEAPONS' : '⚔️ MELEE WEAPONS'}</span>
            <span class="w40k-sheet-bar-hint">${list.filter((w) => w.active).length} active · Flat <strong>3</strong> ≠ Dice <span class="w40k-dice-chip mini">D3</span></span>
          </div>
          <div class="weapon-table-wrap w40k-table-wrap">
            <table class="weapon-table w40k-weapon-table">
              <thead>
                <tr>
                  <th style="width:28px;">Use</th>
                  <th>Weapon</th>
                  <th class="num">Range</th>
                  <th class="num">Qty</th>
                  <th class="num">A</th>
                  <th class="num">${isRanged ? 'BS' : 'WS'}</th>
                  <th class="num">S</th>
                  <th class="num">AP</th>
                  <th class="num">D</th>
                </tr>
              </thead>
              <tbody>
                ${grouped.map((entry) => {
                  if (entry.isGroup) {
                    const activeItem = entry.items.find((x) => x.w.active) || entry.items[0];
                    const anyActive = entry.items.some((x) => x.w.active);
                    const grpQty = Math.max(0, Number(activeItem.w.count) || 0);
                    const grpIds = entry.items.map((x) => x.w.id).join(',');
                    const w0 = activeItem.w;
                    const wLegalInfo = (!w0.isLeaderWeapon && !w0.isFiringDeckWeapon && ENGINE.getWeaponLegalInfo) ? ENGINE.getWeaponLegalInfo(unit, w0, CODEX, modelCount) : null;
                    const isGrpBad = anyActive && !w0.isFiringDeckWeapon && badNames && badNames.has(ENGINE.normWargearName(w0.name));

                    const headerRow = `
                      <tr class="w40k-pg-header ${anyActive ? 'is-equipped' : 'is-unequipped'} ${isGrpBad ? 'weapon-illegal-row' : ''}">
                        <td class="w40k-col-use" style="text-align:center;">
                          <input type="checkbox" ${toggleAttr}="${esc(activeItem.w.id)}" ${anyActive ? 'checked' : ''} aria-label="Toggle ${esc(entry.groupTitle)}" title="${anyActive ? 'Uncheck to disable weapon' : 'Check to equip weapon'}" />
                        </td>
                        <td class="w40k-col-name" colspan="2">
                          <div class="w40k-pg-title-row">
                            <strong class="w40k-pg-name">${esc(entry.groupTitle)}</strong>
                            <span class="w40k-pg-pill">MULTI-PROFILE · SELECT 1</span>
                            ${wLegalInfo && wLegalInfo.ptsEach > 0 ? `<span class="wg-pts-mini">+${wLegalInfo.ptsEach}pts</span>` : ''}
                          </div>
                          ${w0.isFiringDeckWeapon ? `<div class="weapon-rule-tag tag-fd">🔥 Embarked via Firing Deck (Rule 24.14)</div>` : (wLegalInfo && wLegalInfo.badge ? `<div class="weapon-rule-tag tag-${wLegalInfo.status}" title="${esc(wLegalInfo.rulesText)}">${wLegalInfo.status === 'replace' ? '🔄 ' : (wLegalInfo.status === 'addon' ? '＋ ' : '')}${esc(wLegalInfo.badge)}</div>` : '')}
                        </td>
                        <td class="num w40k-col-qty">
                          <div class="stepper" style="transform:scale(0.9);">
                            <button type="button" ${grpQtyAttr}="${esc(grpIds)}" data-delta="-1" aria-label="Decrease ${esc(entry.groupTitle)} count">−</button>
                            <span>${grpQty}</span>
                            <button type="button" ${grpQtyAttr}="${esc(grpIds)}" data-delta="1" aria-label="Increase ${esc(entry.groupTitle)} count">+</button>
                          </div>
                        </td>
                        <td colspan="5" class="w40k-pg-hint-cell">Click any <strong>➤ profile</strong> below to switch</td>
                      </tr>
                    `;

                    const subRows = entry.items.map(({ w, profile }) => {
                      const eff = effMap.get(w.id);
                      const baseSkillStr = eff.isTorrent ? 'N/A' : `${eff.baseSkill}+`;
                      const effSkillStr = eff.isTorrent ? 'Auto' : (eff.effSkill >= 7 ? '6+*' : `${eff.effSkill}+`);
                      const skillDir = eff.effSkill > eff.baseSkill ? 'eff-worse' : 'eff-better';
                      const apStr = (v) => (v === 0 ? '0' : String(v));
                      const apDir = eff.effAP < eff.baseAP ? 'eff-better' : 'eff-worse';
                      const sDir = eff.effS > eff.baseS ? 'eff-better' : 'eff-worse';
                      return `
                        <tr class="w40k-pg-subrow ${w.active ? 'is-selected' : 'is-alt'} ${!anyActive ? 'is-group-off' : ''}${eff.outOfRange ? ' w-out-of-range' : ''}">
                          <td class="w40k-col-use" style="text-align:center;">
                            <button type="button" class="w40k-profile-radio ${w.active ? 'active' : ''}" ${pickAttr}="${esc(w.id)}" data-group-ids="${esc(grpIds)}" aria-label="Select ${esc(w.name)}" title="Switch to ${esc(profile)} profile">${w.active ? '●' : '○'}</button>
                          </td>
                          <td class="w40k-col-name">
                            <div class="weapon-name-cell">
                              <button type="button" class="w40k-profile-btn ${w.active ? 'active' : ''}" ${pickAttr}="${esc(w.id)}" data-group-ids="${esc(grpIds)}">
                                <span class="w40k-arrow">➤</span>
                                <span class="w40k-prof-lbl">${esc(profile)}</span>
                                ${w.active ? '<span class="w40k-active-tag">ACTIVE</span>' : '<span class="w40k-switch-tag">Switch</span>'}
                              </button>
                              ${eff.outOfRange ? `<div class="w-oor-tag">${eff.blockedByEngaged ? '🚫 ' : (eff.blockedByLoneOp ? '👁️ ' : '📏 ')}${esc(eff.outOfRangeReason)}</div>` : ''}
                              ${!eff.outOfRange && eff.blastOverrideSource ? `<div class="w-blast-ok-tag">💥 ${esc(eff.blastOverrideSource)}: [BLAST] OK in Engagement${eff.ignoreEngagedHitPenalty ? ' (No -1 Hit)' : ''}</div>` : (!eff.outOfRange && eff.ignoreEngagedHitPenalty && eff.ignoreEngagedHitPenaltySource && eff.ignoreEngagedHitPenaltySource !== 'Close-Quarters' ? `<div class="w-blast-ok-tag">🎯 ${esc(eff.ignoreEngagedHitPenaltySource)}: No Engaged -1 Hit</div>` : '')}
                              ${renderAbilityPills(eff)}
                            </div>
                          </td>
                          <td class="num w40k-rng-cell w40k-col-stat" data-lbl="RNG">${esc(w.range)}</td>
                          <td class="num w40k-qty-mirror w40k-col-qty-mirror">${w.active ? `×${w.count}` : '—'}</td>
                          <td class="num w40k-col-stat" data-lbl="A">${renderStatCell(eff.baseA, eff.effectiveA, 'eff-better', 'A', eff.aReasons.join(', '))}</td>
                          <td class="num w40k-col-stat" data-lbl="${isRanged ? 'BS' : 'WS'}">${renderStatCell(baseSkillStr, effSkillStr, skillDir, 'SK', eff.skillReasons.join(', '))}</td>
                          <td class="num w40k-col-stat" data-lbl="S">${renderStatCell(eff.baseS, eff.effS, sDir, 'S', eff.effS !== eff.baseS ? 'Modified Strength' : '')}</td>
                          <td class="num w40k-col-stat" data-lbl="AP">${renderStatCell(apStr(eff.baseAP), apStr(eff.effAP), apDir, 'AP', eff.apReasons.join(', '))}</td>
                          <td class="num w40k-col-stat" data-lbl="D">${renderStatCell(eff.baseD, eff.effectiveD, 'eff-better', 'D', eff.meltaBonus ? `+${eff.meltaBonus} Melta at ½ range` : '')}</td>
                        </tr>
                      `;
                    }).join('');

                    return headerRow + subRows;
                  }

                  const w = entry.item.w;
                  const eff = effMap.get(w.id);
                  const isRowBad = w.active && !w.isFiringDeckWeapon && badNames && badNames.has(ENGINE.normWargearName(w.name));
                  const wLegalInfo = (!w.isLeaderWeapon && !w.isFiringDeckWeapon && ENGINE.getWeaponLegalInfo) ? ENGINE.getWeaponLegalInfo(unit, w, CODEX, modelCount) : null;
                  const rowCls = `w40k-single-row ${!w.active ? 'inactive-row' : ''} ${isRowBad ? 'weapon-illegal-row' : ''} ${w.isFiringDeckWeapon ? 'weapon-fd-row' : ''}`;
                  const baseSkillStr = eff.isTorrent ? 'N/A' : `${eff.baseSkill}+`;
                  const effSkillStr = eff.isTorrent ? 'Auto' : (eff.effSkill >= 7 ? '6+*' : `${eff.effSkill}+`);
                  const skillDir = eff.effSkill > eff.baseSkill ? 'eff-worse' : 'eff-better';
                  const apStr = (v) => (v === 0 ? '0' : String(v));
                  const apDir = eff.effAP < eff.baseAP ? 'eff-better' : 'eff-worse';
                  const sDir = eff.effS > eff.baseS ? 'eff-better' : 'eff-worse';

                  return `
                    <tr class="${rowCls}${eff.outOfRange ? ' w-out-of-range' : ''}">
                      <td class="w40k-col-use" style="text-align:center;">
                        <input type="checkbox" ${toggleAttr}="${esc(w.id)}" ${w.active ? 'checked' : ''} aria-label="Toggle ${esc(w.name)}" />
                      </td>
                      <td class="w40k-col-name">
                        <div class="weapon-name-cell">
                          <div class="weapon-title-line">
                            ${w.isFiringDeckWeapon ? '<span class="phase-tag fd">🔥 FD</span>' : ''}
                            <span>${esc(w.name)}</span>
                            ${wLegalInfo && wLegalInfo.ptsEach > 0 ? `<span class="wg-pts-mini">+${wLegalInfo.ptsEach}pts</span>` : ''}
                          </div>
                          ${eff.outOfRange ? `<div class="w-oor-tag">${eff.blockedByEngaged ? '🚫 ' : (eff.blockedByLoneOp ? '👁️ ' : '📏 ')}${esc(eff.outOfRangeReason)}</div>` : ''}
                          ${!eff.outOfRange && eff.blastOverrideSource ? `<div class="w-blast-ok-tag">💥 ${esc(eff.blastOverrideSource)}: [BLAST] OK in Engagement${eff.ignoreEngagedHitPenalty ? ' (No -1 Hit)' : ''}</div>` : (!eff.outOfRange && eff.ignoreEngagedHitPenalty && eff.ignoreEngagedHitPenaltySource && eff.ignoreEngagedHitPenaltySource !== 'Close-Quarters' ? `<div class="w-blast-ok-tag">🎯 ${esc(eff.ignoreEngagedHitPenaltySource)}: No Engaged -1 Hit</div>` : '')}
                          ${w.isFiringDeckWeapon ? `<div class="weapon-rule-tag tag-fd">🔥 Embarked via Firing Deck (Rule 24.14 · Shooting Only)</div>` : (wLegalInfo && wLegalInfo.badge ? `<div class="weapon-rule-tag tag-${wLegalInfo.status}" title="${esc(wLegalInfo.rulesText)}">${wLegalInfo.status === 'replace' ? '🔄 ' : (wLegalInfo.status === 'addon' ? '＋ ' : '')}${esc(wLegalInfo.badge)}</div>` : '')}
                          ${renderAbilityPills(eff)}
                        </div>
                      </td>
                      <td class="num w40k-rng-cell w40k-col-stat" data-lbl="RNG">${esc(w.range)}</td>
                      <td class="num w40k-col-qty">
                        <div class="stepper" style="transform:scale(0.9);">
                          <button type="button" ${qtyAttr}="${esc(w.id)}" data-delta="-1" aria-label="Decrease ${esc(w.name)} count">−</button>
                          <span>${w.count}</span>
                          <button type="button" ${qtyAttr}="${esc(w.id)}" data-delta="1" aria-label="Increase ${esc(w.name)} count">+</button>
                        </div>
                      </td>
                      <td class="num w40k-col-stat" data-lbl="A">${renderStatCell(eff.baseA, eff.effectiveA, 'eff-better', 'A', eff.aReasons.join(', '))}</td>
                      <td class="num w40k-col-stat" data-lbl="${isRanged ? 'BS' : 'WS'}">${renderStatCell(baseSkillStr, effSkillStr, skillDir, 'SK', eff.skillReasons.join(', '))}</td>
                      <td class="num w40k-col-stat" data-lbl="S">${renderStatCell(eff.baseS, eff.effS, sDir, 'S', eff.effS !== eff.baseS ? 'Modified Strength' : '')}</td>
                      <td class="num w40k-col-stat" data-lbl="AP">${renderStatCell(apStr(eff.baseAP), apStr(eff.effAP), apDir, 'AP', eff.apReasons.join(', '))}</td>
                      <td class="num w40k-col-stat" data-lbl="D">${renderStatCell(eff.baseD, eff.effectiveD, 'eff-better', 'D', eff.meltaBonus ? `+${eff.meltaBonus} Melta at ½ range` : '')}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    };

    if (!rangedList.length && !meleeList.length) {
      return `<div class="unarmed-unit-note">🛡️ <strong>Unarmed Support / Fortification / Detonation Unit</strong> — this datasheet has no direct attack weapons in 11th Edition. Check its Datasheet Abilities below (e.g., Floating Death, Demolition Charge, or Fortification Cover).</div>`;
    }
    return `${renderPhaseTable('shooting', rangedList)}${renderPhaseTable('fighting', meleeList)}`;
  }

  function bind40kProfileSwitchEvents(panel, side) {
    const isAtk = side === 'attacker';
    const u = isAtk ? state.attacker : state.defender;
    const modelCount = isAtk ? u.models : state.options.defender.models;
    const pickAttr = isAtk ? 'data-w-profile-pick' : 'data-def-w-profile-pick';
    const grpQtyAttr = isAtk ? 'data-w-group-qty' : 'data-def-w-group-qty';

    panel.querySelectorAll(`[${pickAttr}]`).forEach((btn) => {
      btn.addEventListener('click', () => {
        const wid = btn.getAttribute(pickAttr);
        const grpIds = (btn.dataset.groupIds || '').split(',').filter(Boolean);
        const target = (u.weapons || []).find((x) => x.id === wid);
        if (!target) return;
        const siblings = (u.weapons || []).filter((x) => grpIds.includes(x.id) || (target.profileGroup && x.profileGroup === target.profileGroup));
        const activeSib = siblings.find((x) => x.active);
        const sharedCount = Math.max(1, (activeSib && activeSib.count) || target.count || 1);
        if (state.strictWargear && ENGINE.applySmartWeaponEdit && !activeSib) {
          const res = ENGINE.applySmartWeaponEdit(u, target.id, 'toggle', true, CODEX, modelCount);
          if (res && res.note) showToast(res.note);
        }
        siblings.forEach((x) => {
          x.active = x.id === target.id;
          if (x.id === target.id && (!x.count || x.count <= 0)) x.count = sharedCount;
          else if (x.id === target.id && activeSib && activeSib.count > 0) x.count = activeSib.count;
        });
        recomputeAndRender(false);
      });
    });

    panel.querySelectorAll(`[${grpQtyAttr}]`).forEach((btn) => {
      btn.addEventListener('click', () => {
        const grpIds = (btn.getAttribute(grpQtyAttr) || '').split(',').filter(Boolean);
        const delta = Number(btn.dataset.delta) || 0;
        const siblings = (u.weapons || []).filter((x) => grpIds.includes(x.id));
        if (!siblings.length) return;
        const activeSib = siblings.find((x) => x.active) || siblings[0];
        if (state.strictWargear && ENGINE.applySmartWeaponEdit) {
          const res = ENGINE.applySmartWeaponEdit(u, activeSib.id, 'qty', delta, CODEX, modelCount);
          if (res && res.note) showToast(res.note);
        } else {
          activeSib.count = Math.max(0, Math.min(30, (Number(activeSib.count) || 0) + delta));
          if (activeSib.count > 0 && !activeSib.active) activeSib.active = true;
          else if (activeSib.count === 0) activeSib.active = false;
        }
        siblings.forEach((x) => {
          if (x.id !== activeSib.id) x.count = activeSib.count;
        });
        recomputeAndRender(false);
      });
    });
  }

  // =========================================================================
  // 5D. DETACHMENT RULES & COMBAT STRATAGEMS FOR DICE ARENA
  // =========================================================================
  function getArenaDetachmentsForFaction(faction) {
    const all = (CODEX && CODEX.DETACHMENTS) || [];
    const isSmCh = SM_CHAPTER_NAMES.has(faction);
    const isSmOrCh = faction === 'Space Marines' || isSmCh;
    const matching = all.filter((d) => d && (d.faction === faction || (isSmCh && d.isSpaceMarineCodex) || (isSmOrCh && d.id === 'det-deathw-deathwatch-support')));
    matching.sort((a, b) => {
      const ownA = a.faction === faction ? 0 : 1;
      const ownB = b.faction === faction ? 0 : 1;
      if (ownA !== ownB) return ownA - ownB;
      const liveA = ((a.rules || []).some((r) => r && r.combatEffect) ? 0 : 1);
      const liveB = ((b.rules || []).some((r) => r && r.combatEffect) ? 0 : 1);
      if (liveA !== liveB) return liveA - liveB;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
    return matching;
  }

  function stratHasCombatOrChoices(s) {
    if (!s) return false;
    if (s.combatEffect && Object.keys(s.combatEffect).length > 0) return true;
    if (ENGINE && ENGINE.getStratagemChoices && ENGINE.getStratagemChoices(s).length >= 2) return true;
    return false;
  }

  function getArenaCoreCombatStratagems() {
    return ((CODEX && CODEX.CORE_STRATAGEMS) || []).filter((s) => stratHasCombatOrChoices(s));
  }

  function syncSideDetachmentAndStratagems(side) {
    const unit = side === 'attacker' ? state.attacker : state.defender;
    const opts = side === 'attacker' ? state.options.attacker : state.options.defender;
    if (!unit || !opts) return;

    const dets = getArenaDetachmentsForFaction(unit.faction);
    const det = opts.detachmentId ? dets.find((d) => d.id === opts.detachmentId) : null;
    if (!det) {
      opts.detachmentId = null;
      opts.detachmentRules = [];
    } else if (opts.detachmentRuleOn === false) {
      opts.detachmentRules = [];
    } else {
      const detRuleChoices = opts.detachmentRuleChoices || {};
      opts.detachmentRules = (det.rules || [])
        .filter((r) => r && ((r.combatEffect && Object.keys(r.combatEffect).length > 0) || (ENGINE && ENGINE.getDetachmentRuleChoices && ENGINE.getDetachmentRuleChoices(r).length >= 2)))
        .map((r) => (ENGINE && ENGINE.resolveDetachmentRuleWithChoice ? ENGINE.resolveDetachmentRuleWithChoice(r, detRuleChoices[r.name]) : r));
    }

    const coreLive = getArenaCoreCombatStratagems();
    const detLive = det ? (det.stratagems || []).filter((s) => stratHasCombatOrChoices(s)) : [];
    const stratById = new Map([...detLive, ...coreLive].map((s) => [s.id, s]));
    const stratChoices = opts.stratagemChoices || {};
    const keptIds = [];
    const activeStrats = [];
    for (const sid of (opts.activeStratagemIds || [])) {
      const found = stratById.get(sid);
      if (found && !keptIds.includes(sid)) {
        keptIds.push(sid);
        const resolved = (ENGINE && ENGINE.resolveStratagemWithChoice)
          ? ENGINE.resolveStratagemWithChoice(found, stratChoices[sid])
          : found;
        activeStrats.push(resolved || found);
      }
    }
    opts.activeStratagemIds = keptIds;
    opts.stratagems = activeStrats;
  }

  function formatStratagemLabel(name) {
    const s = String(name || '').trim();
    if (!s) return 'Stratagem';
    if (s === s.toUpperCase() && s.length > 4) {
      return s.toLowerCase().replace(/(^|[\s\-/])([a-z])/g, (_, sep, ch) => sep + ch.toUpperCase());
    }
    return s;
  }

  function resolveCatalogEnhancementForDet(detEnh, faction) {
    if (!detEnh) return null;
    const byId = state.enhancementCatalog.find((e) => e.id === detEnh.id);
    if (byId) return byId;
    const nm = String(detEnh.name || '').toLowerCase();
    const byNm = state.enhancementCatalog.find((e) => String(e.name || '').toLowerCase() === nm && (e.faction === faction || e.faction === 'Space Marines'));
    if (byNm) return byNm;
    return {
      id: detEnh.id,
      name: detEnh.name,
      faction: detEnh.faction || faction,
      detachment: detEnh.detachment || '',
      pts: detEnh.pts || 0,
      role: 'both',
      phase: 'both',
      summary: detEnh.summary || 'Detachment Enhancement',
      description: detEnh.description || '',
      restriction: detEnh.restriction || '',
      isUpgrade: Boolean(detEnh.isUpgrade),
      effect: detEnh.effect || {}
    };
  }

  function toggleArenaEnhancement(side, enhObj) {
    if (!enhObj) return false;
    const unit = side === 'attacker' ? state.attacker : state.defender;
    const opts = side === 'attacker' ? state.options.attacker : state.options.defender;
    const equippedList = opts.enhancements;
    const idx = equippedList.findIndex((e) => e.id === enhObj.id);
    if (idx >= 0) {
      equippedList.splice(idx, 1);
      if (side === 'defender') state.options.defender.woundedFirstModelHp = null;
      recomputeAndRender(false);
      showToast(`Removed ★ ${enhObj.name}`);
      return true;
    }
    const chk = ENGINE.canUnitTakeEnhancement(unit, enhObj, CODEX);
    if (!chk.eligible) {
      showToast(`🚫 ${unit.name} cannot take ${enhObj.name}: ${chk.reason}`);
      return false;
    }
    if (ENGINE.validateUnitEnhancements) {
      const capChk = ENGINE.validateUnitEnhancements(unit, [...equippedList, enhObj], CODEX);
      if (!capChk.valid) {
        if (!chk.isUpgrade && equippedList.length === 1 && capChk.maxCharBearers === 1) {
          const prevName = equippedList[0].name;
          equippedList.splice(0, 1, deepClone(enhObj));
          if (side === 'defender') state.options.defender.woundedFirstModelHp = null;
          recomputeAndRender(false);
          showToast(`🔄 Swapped ★ ${prevName} → ★ ${enhObj.name} (max 1 Enhancement per Character)`);
          return true;
        }
        showToast(`🚫 ${capChk.issues[0]}`);
        return false;
      }
      equippedList.push(deepClone(enhObj));
      const assigned = capChk.assignments.find((a) => a.enh.id === enhObj.id);
      if (side === 'defender') state.options.defender.woundedFirstModelHp = null;
      recomputeAndRender(false);
      showToast(`Equipped ★ ${enhObj.name}${assigned && assigned.bearerName ? ` on ${assigned.bearerName}` : ''}`);
      return true;
    }
    equippedList.push(deepClone(enhObj));
    if (side === 'defender') state.options.defender.woundedFirstModelHp = null;
    recomputeAndRender(false);
    showToast(`Equipped ★ ${enhObj.name}${chk.bearerName ? ` on ${chk.bearerName}` : ''}`);
    return true;
  }

  function renderUnitEnhancementsBoxHTML(side, u, o) {
    const isAtk = side === 'attacker';
    const btnAddId = isAtk ? 'btnAddAtkEnh' : 'btnAddDefEnh';
    const btnClearId = isAtk ? 'btnClearAtkEnh' : 'btnClearDefEnh';
    const rmAttr = isAtk ? 'data-rm-atk-enh' : 'data-rm-def-enh';
    const elig = ENGINE.getUnitEnhancementEligibility(u, CODEX, state.enhancementCatalog);
    const equippedIds = new Set((o.enhancements || []).map((e) => e.id));

    // Build sorted eligible enhancements list for 1-click inline dropdown!
    let quickSelectHtml = '';
    if (elig.canTakeAny) {
      const activeDet = o.detachmentId
        ? ((CODEX && CODEX.DETACHMENTS) || []).find((d) => d.id === o.detachmentId)
        : null;
      const activeDetLc = activeDet ? String(activeDet.name || '').toLowerCase() : '';
      const eligList = state.enhancementCatalog.filter((en) => ENGINE.canUnitTakeEnhancement(u, en, CODEX).eligible);
      const detGroup = [];
      const liveGroup = [];
      const utilGroup = [];
      for (const en of eligList) {
        if (activeDetLc && String(en.detachment || '').toLowerCase() === activeDetLc) detGroup.push(en);
        else if (hasCombatEffect(en)) liveGroup.push(en);
        else utilGroup.push(en);
      }
      const sortByNm = (a, b) => a.name.localeCompare(b.name);
      detGroup.sort(sortByNm);
      liveGroup.sort(sortByNm);
      utilGroup.sort(sortByNm);
      const fmtOpt = (en) => {
        const eq = equippedIds.has(en.id);
        const fxTag = hasCombatEffect(en) && en.summary ? ` · ${en.summary}` : '';
        const detTag = en.detachment ? ` [${en.detachment}]` : '';
        return `<option value="${esc(en.id)}">${eq ? '✓ ' : '★ '}${esc(en.name)}${en.pts ? ` (+${en.pts}pts)` : ''}${esc(fxTag)}${!activeDetLc || String(en.detachment || '').toLowerCase() !== activeDetLc ? esc(detTag) : ''}</option>`;
      };
      quickSelectHtml = `
        <select class="enh-quick-select" data-arena-quick-enh="${side}" aria-label="Attach Enhancement to ${esc(u.name)}">
          <option value="">＋ Quick Attach Enhancement (${eligList.length} eligible)…</option>
          ${detGroup.length ? `<optgroup label="🏛️ Active Detachment: ${esc(activeDet.name)} (${detGroup.length})">${detGroup.map(fmtOpt).join('')}</optgroup>` : ''}
          ${liveGroup.length ? `<optgroup label="⚡ Live Dice Combat Enhancements (${liveGroup.length})">${liveGroup.map(fmtOpt).join('')}</optgroup>` : ''}
          ${utilGroup.length ? `<optgroup label="📖 Tactical &amp; Utility Enhancements (${utilGroup.length})">${utilGroup.map(fmtOpt).join('')}</optgroup>` : ''}
        </select>
      `;
    }

    if (o.enhancements.length) {
      return `
        <div class="enh-active-box">
          <div class="section-subhead" style="margin-top:0;">
            <span>★ Detachment Enhancements (${o.enhancements.length})${elig.canTakeAny && elig.charBearerNames.length ? ` <span class="enh-elig-pill">★ ${esc(elig.charBearerNames.join(' / '))}</span>` : ''}</span>
            <div style="display:flex;gap:6px;align-items:center;">
              <button type="button" class="btn btn-sm" id="${btnClearId}" style="color:var(--danger);padding:2px 7px;">Clear</button>
              <button type="button" class="btn btn-sm" id="${btnAddId}" ${elig.canTakeAny ? 'style="border-color:var(--both);color:var(--both);"' : 'disabled title="' + esc(elig.reason) + '" style="opacity:0.55;cursor:not-allowed;"'}>★ Browse / Custom</button>
            </div>
          </div>
          <div class="enh-bar">
            ${o.enhancements.map((en) => {
              const enhCh = (ENGINE && ENGINE.getEnhancementChoices) ? ENGINE.getEnhancementChoices(en) : [];
              const selId = enhCh.length >= 2 ? ((o.enhancementChoices && o.enhancementChoices[en.id]) || enhCh[0].id) : null;
              const resEn = selId && ENGINE.resolveEnhancementWithChoice ? (ENGINE.resolveEnhancementWithChoice(en, selId) || en) : en;
              return `
              <span class="enh-chip ${hasCombatEffect(resEn) ? 'has-fx' : ''}" title="${esc(en.description)}">
                <span>★ ${esc(en.name)}</span>
                <span style="font-size:11px;color:${hasCombatEffect(resEn) ? 'var(--primary)' : 'var(--muted)'};font-weight:700;">(${esc(resEn.summary)})</span>
                ${en.pts ? `<span class="enh-pts">${en.pts}pts</span>` : ''}
                <button type="button" class="enh-rm" ${rmAttr}="${esc(en.id)}" title="Remove ${esc(en.name)}" aria-label="Remove ${esc(en.name)}">×</button>
              </span>
            `;
            }).join('')}
          </div>
          <div class="enh-equipped-details">
            ${o.enhancements.map((en) => {
              const enhCh = (ENGINE && ENGINE.getEnhancementChoices) ? ENGINE.getEnhancementChoices(en) : [];
              const selId = enhCh.length >= 2 ? ((o.enhancementChoices && o.enhancementChoices[en.id]) || enhCh[0].id) : null;
              const resEn = selId && ENGINE.resolveEnhancementWithChoice ? (ENGINE.resolveEnhancementWithChoice(en, selId) || en) : en;
              return `
              <div class="enh-equipped-rule">
                <div class="enh-equipped-rule-head">
                  <strong>★ ${esc(en.name)}</strong>
                  ${en.pts ? `<span class="enh-pts">+${en.pts} pts</span>` : ''}
                  ${en.detachment ? `<span class="enh-det-tag">${esc(en.detachment)}</span>` : ''}
                  ${hasCombatEffect(resEn) ? `<span class="enh-fx-mini">⚡ ${esc(resEn.summary)}</span>` : ''}
                </div>
                ${enhCh.length >= 2 ? `
                  <div class="choice-pill-bar" role="radiogroup" aria-label="Choose option for ${esc(en.name)}" style="margin:4px 0;">
                    <span class="choice-pill-lbl">Pick 1:</span>
                    ${enhCh.map((c) => `
                      <button type="button" class="choice-pill-btn ${c.id === selId ? 'active' : ''}" role="radio" aria-checked="${c.id === selId ? 'true' : 'false'}" data-arena-enh-choice="${esc(en.id)}" data-choice-id="${esc(c.id)}" data-arena-side="${side}" title="${esc(c.summary || c.label)}">
                        ${c.id === selId ? '● ' : '○ '}${esc(c.label)}
                      </button>
                    `).join('')}
                  </div>
                ` : ''}
                ${en.description ? `<div class="enh-equipped-rule-desc">${esc(en.description)}</div>` : ''}
              </div>
            `;
            }).join('')}
          </div>
          ${quickSelectHtml ? `<div class="enh-quick-row">${quickSelectHtml}</div>` : ''}
        </div>
      `;
    }

    if (elig.canTakeAny) {
      return `
        <div class="enh-compact-bar has-quick">
          <div class="enh-compact-info">
            <strong>★ Enhancements</strong>
            <span>${elig.eligibleCount} eligible${elig.charBearerNames.length ? ` · <strong style="color:var(--primary);text-transform:none;">${esc(elig.charBearerNames.join(' / '))}</strong>` : (elig.upgradeCount ? ' · <strong style="color:var(--info);text-transform:none;">11th Ed Unit Upgrade</strong>' : '')}</span>
          </div>
          <div class="enh-quick-controls">
            ${quickSelectHtml}
            <button type="button" class="btn btn-sm" id="${btnAddId}" style="border-color:var(--both);color:var(--both);">★ Browse / Custom</button>
          </div>
        </div>
      `;
    }

    // Check if this non-Character unit CAN be led by a Character Leader to unlock Enhancements!
    const canBeLed = !elig.isEpicHero && !elig.isCharacter && ENGINE.getEligibleAttachmentsForBodyguard
      && (() => {
        const att = ENGINE.getEligibleAttachmentsForBodyguard(CODEX, state.catalog, u);
        return (att.leaders && att.leaders.length > 0) || (att.supports && att.supports.length > 0);
      })();

    return `
      <div class="enh-inelig-inline" title="${esc(elig.reason)}">
        <span>🚫 <strong>Enhancements:</strong> ${esc(elig.reason)}</span>
        ${canBeLed
          ? `<button type="button" class="btn btn-xs enh-attach-ldr-btn" data-focus-leader="${side}">👑 Attach Leader</button>`
          : `<button type="button" class="btn btn-xs" id="${btnAddId}" disabled title="${esc(elig.reason)}" style="opacity:0.5;cursor:not-allowed;">Ineligible</button>`}
      </div>
    `;
  }

  function renderDetachmentAndStratagemsHTML(side, unit, opts) {
    if (!unit || !opts) return '';
    const isAtk = side === 'attacker';
    const isDuel = isDuelMode(state.mode);
    const dets = getArenaDetachmentsForFaction(unit.faction);
    const activeDet = opts.detachmentId ? dets.find((d) => d.id === opts.detachmentId) : null;
    const ownDets = dets.filter((d) => d.faction === unit.faction);
    const sharedSmDets = dets.filter((d) => d.faction !== unit.faction);

    const coreLive = getArenaCoreCombatStratagems();
    const detAllStrats = activeDet ? (activeDet.stratagems || []) : [];
    const detLiveStrats = detAllStrats.filter((s) => stratHasCombatOrChoices(s));
    const detRefStrats = detAllStrats.filter((s) => s && !stratHasCombatOrChoices(s));
    const activeSet = new Set(opts.activeStratagemIds || []);
    const stratChoiceMap = opts.stratagemChoices || {};
    const activeCpTotal = (opts.stratagems || []).reduce((sum, s) => sum + (Number(s.cp) || 1), 0);

    const buildOptText = (d) => {
      const liveRule = (d.rules || []).find((r) => r && ((r.combatSummary) || (ENGINE && ENGINE.getDetachmentRuleChoices && ENGINE.getDetachmentRuleChoices(r).length >= 2)));
      const liveRuleChoices = liveRule && ENGINE && ENGINE.getDetachmentRuleChoices ? ENGINE.getDetachmentRuleChoices(liveRule) : [];
      const liveStratCnt = (d.stratagems || []).filter((s) => stratHasCombatOrChoices(s)).length;
      const tail = liveRuleChoices.length >= 2
        ? ` · 🔀 Pick 1 (${liveRuleChoices.length} options)`
        : (liveRule && liveRule.combatSummary
          ? ` · ⚡ ${liveRule.combatSummary}`
          : (liveStratCnt ? ` · ${liveStratCnt} combat strat${liveStratCnt === 1 ? '' : 's'}` : ''));
      return `${d.name} (${d.dp || 1} DP)${tail}`;
    };

    const renderStratChip = (s, isCore) => {
      const on = activeSet.has(s.id);
      const choices = (ENGINE && ENGINE.getStratagemChoices) ? ENGINE.getStratagemChoices(s) : [];
      const hasChoices = choices.length >= 2;
      const selChoiceId = hasChoices ? (stratChoiceMap[s.id] || choices[0].id) : null;
      const resolved = hasChoices && ENGINE.resolveStratagemWithChoice
        ? (ENGINE.resolveStratagemWithChoice(s, selChoiceId) || s)
        : s;
      const effStrat = on ? resolved : s;
      const role = effStrat.combatRole || resolved.combatRole || 'both';
      const isDefRole = role === 'defender';
      const isOffRole = role === 'attacker';
      const duelOnlyInOneWay = !isDuel && ((isAtk && isDefRole) || (!isAtk && isOffRole));
      const roleIcon = isDefRole ? '🛡️' : (isOffRole ? '⚔️' : '⚔️🛡️');
      const onCls = on ? (isDefRole || (!isAtk && !isOffRole) ? 'def-on' : 'on') : '';
      const displayCp = Number(effStrat.cp) || 1;
      const displaySummary = hasChoices
        ? (on ? resolved.combatSummary : (choices.length <= 2 ? choices.map((c) => c.label).join(' or ') : `${choices[0].label} / ${choices[1].label} +${choices.length - 2}`))
        : s.combatSummary;
      const tipParts = [
        `${s.name} (${displayCp} CP · ${s.type || 'Stratagem'})`,
        s.when ? `WHEN: ${s.when}` : '',
        s.target ? `TARGET: ${s.target}` : '',
        s.effect ? `EFFECT: ${s.effect}` : '',
        displaySummary ? `Live Dice Effect: ${displaySummary}` : ''
      ].filter(Boolean);
      const btnHtml = `
        <button type="button" class="toggle-chip ab-chip-rich strat-chip ${onCls} ${duelOnlyInOneWay ? 'ab-duel-tag' : ''}" data-arena-strat="${esc(s.id)}" data-arena-side="${side}" title="${esc(tipParts.join(' · '))}">
          <span class="dot"></span>
          <span class="strat-cp-badge">${displayCp}CP</span>
          <span class="ab-role-ico" aria-hidden="true">${roleIcon}</span>
          <span class="ab-chip-name">${esc(formatStratagemLabel(s.name))}</span>
          ${displaySummary ? `<span class="ab-eff-pill">${esc(displaySummary)}</span>` : ''}
          ${hasChoices ? `<span class="ab-trig-pill choice-tag">🔀 CHOOSE</span>` : ''}
          <span class="ab-trig-pill ${isCore ? 'core-st' : 'det-st'}">${isCore ? 'CORE' : 'DET'}</span>
          ${duelOnlyInOneWay ? `<span class="ab-duel-mini">Duel</span>` : ''}
        </button>
      `;
      if (hasChoices && on) {
        return `
          <div class="choice-chip-group ${isDefRole || (!isAtk && !isOffRole) ? 'def-accent' : ''}">
            ${btnHtml}
            <div class="choice-pill-bar" role="radiogroup" aria-label="Choose option for ${esc(formatStratagemLabel(s.name))}">
              <span class="choice-pill-lbl">Pick 1:</span>
              ${choices.map((c) => `
                <button type="button" class="choice-pill-btn ${c.id === selChoiceId ? 'active' : ''}" role="radio" aria-checked="${c.id === selChoiceId ? 'true' : 'false'}" data-arena-strat-choice="${esc(s.id)}" data-choice-id="${esc(c.id)}" data-arena-side="${side}" title="${esc(c.summary || c.label)}">
                  ${c.id === selChoiceId ? '● ' : '○ '}${esc(c.label)}
                </button>
              `).join('')}
            </div>
          </div>
        `;
      }
      return btnHtml;
    };

    const liveRules = activeDet ? (activeDet.rules || []).filter((r) => r && ((r.combatEffect && Object.keys(r.combatEffect).length > 0) || (ENGINE && ENGINE.getDetachmentRuleChoices && ENGINE.getDetachmentRuleChoices(r).length >= 2))) : [];
    const refRules = activeDet ? (activeDet.rules || []).filter((r) => r && (!r.combatEffect || !Object.keys(r.combatEffect).length) && !(ENGINE && ENGINE.getDetachmentRuleChoices && ENGINE.getDetachmentRuleChoices(r).length >= 2)) : [];
    const detOpen = Boolean(activeDet || activeCpTotal > 0 || state.uiMode === 'full');

    return `
      <details class="w40k-drawer arena-det-drawer ${activeDet || activeCpTotal > 0 ? 'has-active' : ''}" ${detOpen ? 'open' : ''}>
        <summary>
          <span>🏛️ Detachment &amp; Stratagems${activeDet ? ` · <strong style="color:var(--primary);">${esc(activeDet.name)}</strong>` : ''}</span>
          <span class="w40k-drawer-meta">
            ${activeCpTotal > 0 ? `<span class="strat-cp-total">⚡ ${activeCpTotal} CP</span>` : `${dets.length} detachments · ${coreLive.length} Core ▾`}
          </span>
        </summary>
        <div class="arena-det-box ${activeDet || activeCpTotal > 0 ? 'has-active' : ''}">
          ${(activeDet || activeCpTotal > 0) ? `
            <div class="arena-det-clear-row">
              <span class="ab-band-hint">11th Ed Detachment Rule + Combat Stratagems</span>
              <button type="button" class="btn btn-xs" data-arena-det-clear="${side}" style="color:var(--danger);">Clear All</button>
            </div>
          ` : ''}

          <div class="arena-det-select-row">
            <select class="arena-det-select" data-arena-det-select="${side}" aria-label="Select ${esc(unit.faction)} Detachment for ${isAtk ? 'Unit A' : 'Unit B'}">
              <option value="">None (Core Stratagems Only)</option>
              ${ownDets.length ? `
                <optgroup label="★ ${esc(unit.faction)} Detachments (${ownDets.length})">
                  ${ownDets.map((d) => `<option value="${esc(d.id)}" ${d.id === opts.detachmentId ? 'selected' : ''}>${esc(buildOptText(d))}</option>`).join('')}
                </optgroup>
              ` : ''}
              ${sharedSmDets.length ? `
                <optgroup label="Codex: Space Marines Detachments (${sharedSmDets.length})">
                  ${sharedSmDets.map((d) => `<option value="${esc(d.id)}" ${d.id === opts.detachmentId ? 'selected' : ''}>${esc(buildOptText(d))}</option>`).join('')}
                </optgroup>
              ` : ''}
            </select>
          </div>

          ${activeDet ? `
            <div class="arena-det-rules-row">
              ${liveRules.map((r) => {
                const on = opts.detachmentRuleOn !== false;
                const choices = (ENGINE && ENGINE.getDetachmentRuleChoices) ? ENGINE.getDetachmentRuleChoices(r) : [];
                const hasChoices = choices.length >= 2;
                const selChoiceId = hasChoices ? ((opts.detachmentRuleChoices && opts.detachmentRuleChoices[r.name]) || choices[0].id) : null;
                const resolved = hasChoices && ENGINE.resolveDetachmentRuleWithChoice ? (ENGINE.resolveDetachmentRuleWithChoice(r, selChoiceId) || r) : r;
                const effRule = on ? resolved : r;
                const role = effRule.combatRole || resolved.combatRole || 'both';
                const isDefRole = role === 'defender';
                const isOffRole = role === 'attacker';
                const roleIcon = isDefRole ? '🛡️' : (isOffRole ? '⚔️' : '⚔️🛡️');
                const onCls = on ? (isDefRole || (!isAtk && !isOffRole) ? 'def-on' : 'on') : '';
                const dispSummary = hasChoices
                  ? (on ? resolved.combatSummary : (choices.length <= 2 ? choices.map((c) => c.label).join(' or ') : `${choices[0].label} +${choices.length - 1} more`))
                  : r.combatSummary;
                const btnHtml = `
                  <button type="button" class="toggle-chip ab-chip-rich det-rule-chip ${onCls}" data-arena-det-rule-toggle="${side}" title="${esc(`${r.name}: ${r.text || r.description || ''}${dispSummary ? ` · Live Dice Effect: ${dispSummary}` : ''}`)}">
                    <span class="dot"></span>
                    <span class="ab-role-ico" aria-hidden="true">${roleIcon}</span>
                    <span class="ab-chip-name">${esc(r.name)}</span>
                    ${dispSummary ? `<span class="ab-eff-pill">${esc(dispSummary)}</span>` : ''}
                    ${hasChoices ? `<span class="ab-trig-pill choice-tag">🔀 CHOOSE 1</span>` : ''}
                    <span class="ab-trig-pill army">DETACHMENT RULE</span>
                  </button>
                `;
                if (hasChoices && on) {
                  return `
                    <div class="choice-chip-group ${isDefRole || (!isAtk && !isOffRole) ? 'def-accent' : ''}">
                      ${btnHtml}
                      <div class="choice-pill-bar" role="radiogroup" aria-label="Choose option for ${esc(r.name)}">
                        <span class="choice-pill-lbl">Pick 1:</span>
                        ${choices.map((c) => `
                          <button type="button" class="choice-pill-btn ${c.id === selChoiceId ? 'active' : ''}" role="radio" aria-checked="${c.id === selChoiceId ? 'true' : 'false'}" data-arena-det-rule-choice="${esc(r.name)}" data-choice-id="${esc(c.id)}" data-arena-side="${side}" title="${esc(c.summary || c.label)}">
                            ${c.id === selChoiceId ? '● ' : '○ '}${esc(c.label)}
                          </button>
                        `).join('')}
                      </div>
                    </div>
                  `;
                }
                return btnHtml;
              }).join('')}
              ${refRules.map((r) => `
                <div class="det-ref-pill" title="${esc(r.text || r.description || '')}">
                  📖 <strong>${esc(r.name)}:</strong> <span>${esc(r.text || r.description || '')}</span>
                </div>
              `).join('')}
            </div>
          ` : ''}

          ${activeDet && (activeDet.enhancements || []).length ? `
            <div class="enh-det-strip">
              <div class="enh-det-strip-head">
                <span>★ ${esc(activeDet.name)} Enhancements (${activeDet.enhancements.length})</span>
                <span class="ab-band-hint">Click any eligible Enhancement to attach/remove</span>
              </div>
              <div class="toggle-group ab-toggle-group">
                ${activeDet.enhancements.map((detEn) => {
                  const fullEn = resolveCatalogEnhancementForDet(detEn, unit.faction);
                  const chk = ENGINE.canUnitTakeEnhancement(unit, fullEn, CODEX);
                  const eq = (opts.enhancements || []).some((x) => x.id === fullEn.id);
                  const hasFx = hasCombatEffect(fullEn);
                  const cleanRestr = chk.restriction
                    ? chk.restriction.replace(/\s+models?\s+only$/i, '').replace(/\s+only$/i, '').trim()
                    : '';
                  const restrLabel = cleanRestr
                    ? (cleanRestr.length > 34 ? `${cleanRestr.slice(0, 33).trimEnd()}…` : cleanRestr)
                    : 'Ineligible';
                  const tip = `${fullEn.name} (${fullEn.pts || 0} pts)${chk.restriction ? ` · ${chk.restriction}` : ''}${hasFx ? ` · Live Dice: ${fullEn.summary}` : ''} · ${fullEn.description || ''}${!chk.eligible ? ` [Ineligible: ${chk.reason}]` : ''}`;
                  return `
                    <button type="button" class="toggle-chip ab-chip-rich enh-det-chip ${eq ? 'on' : ''} ${!chk.eligible && !eq ? 'enh-det-locked' : ''}" data-arena-det-enh="${esc(fullEn.id)}" data-arena-side="${side}" ${!chk.eligible && !eq ? 'disabled' : ''} title="${esc(tip)}">
                      <span class="dot"></span>
                      <span class="ab-chip-name">${chk.eligible || eq ? '★' : '🚫'} ${esc(fullEn.name)}</span>
                      ${fullEn.pts ? `<span class="strat-cp-badge">${fullEn.pts}pts</span>` : ''}
                      ${hasFx ? `<span class="ab-eff-pill">${esc(fullEn.summary)}</span>` : ''}
                      ${!chk.eligible && !eq ? `<span class="ab-trig-pill" style="opacity:0.75;">${esc(restrLabel)}</span>` : ''}
                    </button>
                  `;
                }).join('')}
              </div>
            </div>
          ` : ''}

          <div class="toggle-group ab-toggle-group strat-chip-group">
            ${detLiveStrats.map((s) => renderStratChip(s, false)).join('')}
            ${coreLive.map((s) => renderStratChip(s, true)).join('')}
          </div>

          ${detRefStrats.length ? `
            <details class="ab-ref-drawer" style="margin-top:4px;">
              <summary>
                <span>📖 Other ${esc(activeDet.name)} Stratagems (${detRefStrats.length})</span>
                <span class="ab-band-hint">Movement, Deep Strike &amp; tactical utility</span>
              </summary>
              <div class="ab-ref-list">
                ${detRefStrats.map((s) => `
                  <div class="ab-ref-item">
                    <strong>${esc(formatStratagemLabel(s.name))} (${Number(s.cp) || 1} CP)</strong>
                    <span>${esc(s.effect || s.when || '')}</span>
                  </div>
                `).join('')}
              </div>
            </details>
          ` : ''}
        </div>
      </details>
    `;
  }

  function bindDetachmentAndStratagemsEvents(panel, side) {
    const opts = side === 'attacker' ? state.options.attacker : state.options.defender;
    const unit = side === 'attacker' ? state.attacker : state.defender;
    const sel = panel.querySelector(`[data-arena-det-select="${side}"]`);
    if (sel) {
      sel.addEventListener('change', (e) => {
        const nextId = e.target.value || null;
        opts.detachmentId = nextId;
        opts.detachmentRuleOn = true;
        opts.detachmentRuleChoices = {};
        opts.activeStratagemIds = (opts.activeStratagemIds || []).filter((sid) => String(sid).startsWith('core-st-'));
        opts.stratagemChoices = {};
        syncSideDetachmentAndStratagems(side);
        recomputeAndRender(false);
        if (nextId) {
          const det = getArenaDetachmentsForFaction(unit.faction).find((d) => d.id === nextId);
          if (det) showToast(`🏛️ Active Detachment (${side === 'attacker' ? 'Unit A' : 'Unit B'}): ${det.name}`);
        }
      });
    }
    panel.querySelectorAll(`[data-arena-det-rule-toggle="${side}"]`).forEach((btn) => {
      btn.addEventListener('click', () => {
        opts.detachmentRuleOn = opts.detachmentRuleOn === false;
        recomputeAndRender(false);
      });
    });
    panel.querySelectorAll(`[data-arena-det-rule-choice][data-arena-side="${side}"]`).forEach((btn) => {
      btn.addEventListener('click', () => {
        const rName = btn.dataset.arenaDetRuleChoice;
        const cid = btn.dataset.choiceId;
        if (!rName || !cid) return;
        opts.detachmentRuleChoices = opts.detachmentRuleChoices || {};
        opts.detachmentRuleChoices[rName] = cid;
        opts.detachmentRuleOn = true;
        recomputeAndRender(false);
      });
    });
    panel.querySelectorAll(`[data-arena-strat][data-arena-side="${side}"]`).forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.dataset.arenaStrat;
        const cur = Array.isArray(opts.activeStratagemIds) ? opts.activeStratagemIds : [];
        if (cur.includes(sid)) {
          opts.activeStratagemIds = cur.filter((x) => x !== sid);
        } else {
          opts.activeStratagemIds = [...cur, sid];
        }
        recomputeAndRender(false);
      });
    });
    panel.querySelectorAll(`[data-arena-strat-choice][data-arena-side="${side}"]`).forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.dataset.arenaStratChoice;
        const cid = btn.dataset.choiceId;
        if (!sid || !cid) return;
        opts.stratagemChoices = opts.stratagemChoices || {};
        opts.stratagemChoices[sid] = cid;
        const cur = Array.isArray(opts.activeStratagemIds) ? opts.activeStratagemIds : [];
        if (!cur.includes(sid)) opts.activeStratagemIds = [...cur, sid];
        recomputeAndRender(false);
      });
    });
    panel.querySelectorAll(`[data-arena-det-enh][data-arena-side="${side}"]`).forEach((btn) => {
      btn.addEventListener('click', () => {
        const enhId = btn.dataset.arenaDetEnh;
        const activeDet = opts.detachmentId ? getArenaDetachmentsForFaction(unit.faction).find((d) => d.id === opts.detachmentId) : null;
        const detEn = activeDet && (activeDet.enhancements || []).find((x) => x.id === enhId);
        const fullEn = state.enhancementCatalog.find((x) => x.id === enhId) || (detEn ? resolveCatalogEnhancementForDet(detEn, unit.faction) : null);
        if (fullEn) toggleArenaEnhancement(side, fullEn);
      });
    });
    panel.querySelectorAll(`[data-arena-enh-choice][data-arena-side="${side}"]`).forEach((btn) => {
      btn.addEventListener('click', () => {
        const enhId = btn.dataset.arenaEnhChoice;
        const cid = btn.dataset.choiceId;
        if (!enhId || !cid) return;
        opts.enhancementChoices = opts.enhancementChoices || {};
        opts.enhancementChoices[enhId] = cid;
        recomputeAndRender(false);
      });
    });
    const quickEnhSel = panel.querySelector(`[data-arena-quick-enh="${side}"]`);
    if (quickEnhSel) {
      quickEnhSel.addEventListener('change', (e) => {
        const enhId = e.target.value;
        if (!enhId) return;
        const fullEn = state.enhancementCatalog.find((x) => x.id === enhId);
        e.target.value = '';
        if (fullEn) toggleArenaEnhancement(side, fullEn);
      });
    }
    const focusLdrBtn = panel.querySelector(`[data-focus-leader="${side}"]`);
    if (focusLdrBtn) {
      focusLdrBtn.addEventListener('click', () => {
        const selId = side === 'attacker' ? '#selAtkLeader' : '#selDefLeader';
        const ldrEl = panel.querySelector(selId);
        if (ldrEl) {
          ldrEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
          ldrEl.focus();
          showToast('👑 Pick a non-Epic Hero Leader above to unlock Detachment Enhancements!');
        }
      });
    }
    const clearBtn = panel.querySelector(`[data-arena-det-clear="${side}"]`);
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        opts.detachmentId = null;
        opts.detachmentRuleOn = true;
        opts.detachmentRuleChoices = {};
        opts.detachmentRules = [];
        opts.activeStratagemIds = [];
        opts.stratagemChoices = {};
        opts.stratagems = [];
        recomputeAndRender(false);
        showToast(`Cleared Detachment & Stratagems on ${side === 'attacker' ? 'Unit A' : 'Unit B'}`);
      });
    }
  }

  // =========================================================================
  // 6. ATTACKER DATASHEET PANEL (LIVE MODEL + LIVE WEAPON PROFILE DIFFS)
  // =========================================================================
  function renderAttackerPanel() {
    const u = state.attacker;
    const o = state.options.attacker;
    const sim = state.simResults;
    const fCol = factionColor(u.faction);
    const isDuel = isDuelMode(state.mode);
    const statPhaseA = (state.mode === 'fighting' || state.mode === 'melee-duel') ? 'fighting' : 'shooting';
    const effDefA = ENGINE.computeEffectiveDefender(u, statPhaseA, {
      models: u.models,
      inCover: Boolean(o.inCover),
      stealth: Boolean(o.stealth),
      battleShocked: Boolean(o.battleShocked),
      fnp: o.fnp || null,
      armorOfContempt: Boolean(o.armorOfContempt),
      activeAbilities: o.activeAbilities || {},
      abilityChoices: o.abilityChoices || {},
      enhancements: o.enhancements || [],
      enhancementChoices: o.enhancementChoices || {},
      detachmentRules: o.detachmentRules || [],
      stratagems: o.stratagems || []
    });
    const aTChg = effDefA.effT !== effDefA.baseT;
    const aSvChg = effDefA.effSv !== effDefA.baseSv;
    const aWChg = effDefA.W !== effDefA.baseW;
    const aInvChg = effDefA.effInv !== effDefA.baseInv;
    const aInvDisp = effDefA.effInv ? `${effDefA.effInv}+` : '—';
    const aBaseInvDisp = effDefA.baseInv ? `${effDefA.baseInv}+` : '—';

    // Map active effective weapon snapshots by weapon id
    const effMap = new Map();
    if (sim) {
      for (const e of [...sim.shootEffList, ...sim.fightEffList]) {
        effMap.set(e.weapon.id, e);
      }
    }
    const previewTarget = sim ? null : ENGINE.computeEffectiveDefender(state.defender, 'shooting', state.options.defender);
    // Also compute effective snapshots for inactive weapons so toggling or inspecting shows accurate live diffs!
    for (const w of u.weapons) {
      if (!effMap.has(w.id)) {
        const tCount = sim
          ? (w.phase === 'fighting' && state.mode === 'both' ? sim.expectedSurvivingAfterShoot : sim.startModels)
          : previewTarget.models + (previewTarget.leaderModels || 0);
        effMap.set(w.id, ENGINE.computeEffectiveWeapon(w, u, state.defender, w.phase, tCount, state.options));
      }
    }

    const atkEnhElig = ENGINE.getUnitEnhancementEligibility(u, CODEX, state.enhancementCatalog);
    const chargeProb = charge2D6Prob(state.options.charge.distance, state.options.charge.reroll);

    const advAtkOpen = o.hitMod !== 0 || o.woundMod !== 0 || o.hitReroll !== 'none' || o.woundReroll !== 'none' || o.critHitOn !== 6 || o.indirectFire || o.lethalMode !== 'optimal' || Boolean(o.fightOnDeathOn) || Boolean(o.fnp) || Boolean(o.armorOfContempt);

    const html = `
      <!-- Hero Model + Searchable Unit Selector -->
      <div class="unit-hero">
        <div class="model-stage" style="border-color:${fCol}55">
          <span class="model-count-badge" title="${u.models} model${u.models > 1 ? 's' : ''}${(u.attachedLeaders || []).map((c) => ` + ${c.name}`).join('')}">${u.models}${(u.attachedLeaders || (u.attachedLeader ? [u.attachedLeader] : [])).length ? `×${(u.attachedLeaders || (u.attachedLeader ? [u.attachedLeader] : [])).map((c) => (c.isSupport ? '+✚1' : '+👑1')).join('')}` : (u.models === 1 ? ' MODEL' : ' MODELS')}</span>
          ${MODELS.renderUnitModelSVG(u.modelKey, { status: 'intact', facing: 'right', customPhotoUrl: u.customPhotoUrl, unitId: u.id })}
          <label class="mini-snap-btn" title="Snap or upload a photo of your real painted miniature (saved offline!)">📸<input type="file" accept="image/*" data-snap-photo-side="attacker" hidden /></label>
          ${(u.customPhotoUrl || (MODELS.getCustomPhoto && MODELS.getCustomPhoto(u.id))) ? `<button type="button" class="mini-snap-clear" data-clear-snap-side="attacker" title="Revert to Official HD-2D Sprite">✕</button>` : ''}
          <span class="model-base-tag">${esc(u.baseSize || '32mm')} · ~${u.heightMm || (MODELS.MODEL_CATALOG[u.modelKey] && MODELS.MODEL_CATALOG[u.modelKey].heightMm) || 39}mm</span>
        </div>
        <div class="unit-meta">
          <div class="picker-search-row">
            <select id="selAtkFaction" aria-label="Filter Attacker Faction">${buildFactionFilterOptions(state.attackerFilter.faction)}</select>
            <input type="text" id="inpAtkSearch" value="${esc(state.attackerFilter.query)}" placeholder="Search ${state.catalog.length.toLocaleString()} units or weapons…" aria-label="Search Attacker Units" />
          </div>
          <div class="selector-row">
            <select id="selAttacker" class="unit-select" aria-label="Select Attacker Unit">
              ${buildUnitOptionsHTML(u.id, state.attackerFilter)}
            </select>
          </div>
          ${renderSavedArmyUnitPickerHTML('attacker')}
          <div class="faction-strip">
            <span class="faction-badge" style="background:${fCol}">${esc(u.faction)}</span>
            ${u.isLegends ? `<span class="legends-pill" title="Official Warhammer Legends 11th Edition datasheet — legal in casual & Crusade games; check TO rules for GT Matched Play">📜 LEGENDS</span>` : ''}
            ${u.pts ? `<span class="edition-pill" style="font-size:10.5px;">${u.pts} PTS</span>` : ''}
            ${renderUnitPriceBadgeHTML(u, u.models)}
            ${renderUnitErrataBadgeHTML(u)}
            <span class="source-tag">${esc(u.editionTag || '11th Ed')}</span>
            ${u.isCustomUpdated ? `<span class="updated-badge">Updated ${esc(u.lastUpdated || '')}</span>` : ''}
          </div>
          <div class="statline-grid">
            <div class="stat-cell" title="Movement — inches moved per turn"><div class="stat-label">M</div><div class="stat-val">${esc(u.stats.M)}</div></div>
            <div class="stat-cell ${aTChg ? 'modified' : ''}" title="${aTChg ? `Base T${effDefA.baseT} → Effective T${effDefA.effT}` : 'Toughness — compared against attacker Strength to wound'}">
              <div class="stat-label">T</div><div class="stat-val">${effDefA.effT}</div>
              ${aTChg ? `<div class="stat-diff">base ${effDefA.baseT}</div>` : ''}
            </div>
            <div class="stat-cell ${aSvChg ? 'modified' : ''}" title="${aSvChg ? `Base Sv ${effDefA.baseSv}+ → Effective Sv ${effDefA.effSv}+` : 'Armor Save — modified by weapon AP'}">
              <div class="stat-label">Sv</div><div class="stat-val">${effDefA.effSv}+</div>
              ${aSvChg ? `<div class="stat-diff">base ${effDefA.baseSv}+</div>` : ''}
            </div>
            <div class="stat-cell ${aInvChg ? 'modified' : ''}" title="${esc(effDefA.invNotes.join(' · ') || 'Invulnerable Save — ignores AP')}">
              <div class="stat-label">InSv</div><div class="stat-val">${aInvDisp}</div>
              ${aInvChg ? `<div class="stat-diff">base ${aBaseInvDisp}</div>` : (effDefA.invRangedOnly ? `<div class="stat-diff">Ranged</div>` : '')}
            </div>
            <div class="stat-cell ${aWChg ? 'modified' : ''}" title="${aWChg ? `Base W ${effDefA.baseW} → Effective W ${effDefA.W}` : 'Wounds per model'}">
              <div class="stat-label">W</div><div class="stat-val">${effDefA.W}</div>
              ${aWChg ? `<div class="stat-diff">base ${effDefA.baseW}</div>` : ''}
            </div>
            <div class="stat-cell" title="Leadership (Battle-Shock test)"><div class="stat-label">Ld</div><div class="stat-val">${esc(u.stats.Ld)}</div></div>
            <div class="stat-cell ${effDefA.battleShocked ? 'modified' : ''}" title="${effDefA.battleShocked ? 'Battle-shocked: Objective Control reduced to 0!' : 'Objective Control per model'}">
              <div class="stat-label">OC</div><div class="stat-val">${effDefA.effOC}</div>
              ${effDefA.battleShocked ? `<div class="stat-diff">base ${u.stats.OC}</div>` : ''}
            </div>
          </div>
        </div>
      </div>

      <!-- Keywords -->
      <div class="keywords-row">
        ${(u.keywords || []).map((k) => `<span class="kw-chip">${esc(k)}</span>`).join('')}
      </div>

      <!-- Attacker Squad Size (Syncs Battlefield Models & Weapon Quantities!) -->
      <div class="control-bar">
        <span class="field-inline">Models in Unit:
          <span class="stepper">
            <button type="button" id="btnAtkModDec" aria-label="Decrease attacker models">−</button>
            <span>${u.models}</span>
            <button type="button" id="btnAtkModInc" aria-label="Increase attacker models">+</button>
          </span>
        </span>
        ${(u._baseModels || 1) > 1 ? `
          <span style="display:inline-flex;gap:4px;">
            <button type="button" class="size-quick-btn ${u.models === u._baseModels ? 'active' : ''}" data-atk-size="${u._baseModels}">${u._baseModels}</button>
            <button type="button" class="size-quick-btn ${u.models === Math.min(30, u._baseModels * 2) ? 'active' : ''}" data-atk-size="${Math.min(30, u._baseModels * 2)}">${Math.min(30, u._baseModels * 2)}</button>
          </span>
        ` : ''}
        <span style="font-size:12px;color:var(--muted);font-family:var(--font-mono);">
          ${(effDefA.attachedCharDefs && effDefA.attachedCharDefs.length)
            ? `Bodyguard: <strong>${u.models * effDefA.W} W</strong> (${u.models}×${effDefA.W}W)${effDefA.attachedCharDefs.map((c) => ` · ${c.isSupport ? '✚' : '👑'} ${esc(c.name)}: <strong>${c.maxHp} W</strong>`).join('')} · Total <strong>${u.models * effDefA.W + (effDefA.leaderTotalHp || 0)} W</strong>`
            : `Unit Pool: <strong>${u.models * effDefA.W} W</strong> (${u.models}×${effDefA.W}W)`}${effDefA.fnp ? ` · <strong>${effDefA.fnp}+++ FNP</strong>` : ''}${effDefA.damageMod === 'half' ? ' · <strong>Half Dmg</strong>' : (effDefA.damageMod === 'minus1' ? ' · <strong>-1 Dmg</strong>' : '')}
        </span>
      </div>

      <!-- Optional Attached Character Leader & 2nd Support Character (Combines Weapons, Keywords, Buffs & Wound Pool!) -->
      ${renderAttachedLeaderBoxHTML('A', u, state.attackerLeaderId, state.attackerSupportId)}

      <!-- Official 11th Ed Firing Deck X Mix-and-Match Embarked Passengers (Rule 24.14) -->
      ${renderFiringDeckPanelHTML('attacker', u)}

      <!-- Needed (Built-In) & Optional Unit / Faction Abilities -->
      ${renderUnitAbilitiesSectionHTML('attacker', u, o)}

      <!-- Enhancements (Official 11th Ed Eligibility Enforced — 1-Click Quick Attach + Full Modal!) -->
      ${renderUnitEnhancementsBoxHTML('attacker', u, o)}

      <!-- 11th Edition Detachment Rule & Combat Stratagems (Unit A) -->
      ${renderDetachmentAndStratagemsHTML('attacker', u, o)}

      <!-- Tactical Conditions Bar (Clean Beginner-Friendly Essentials + Dual-Unit 11th Ed Cover!) -->
      <div class="section-subhead">
        <span>Battlefield Conditions &amp; Unit A Cover</span>
        <span style="font-size:11px;color:var(--info);font-weight:700;">Cover worsens return fire BS by 1</span>
      </div>
      <div class="toggle-group">
        <button type="button" class="toggle-chip ${o.withinHalfRange ? 'on' : ''}" data-atk-toggle="withinHalfRange" title="Triggers [RAPID FIRE X] (+Attacks) and [MELTA X] (+Damage)">
          <span class="dot"></span> Within ½ Range (Rapid Fire / Melta)
        </button>
        <button type="button" class="toggle-chip ${o.movedLe3 ? 'on' : ''}" data-atk-toggle="movedLe3" title="11th Ed [HEAVY] (Sec 24.16): +1 to Hit if unengaged &amp; moved ≤ 3&quot;">
          <span class="dot"></span> Moved ≤ 3" (Heavy +1 Hit)
        </button>
        <button type="button" class="toggle-chip ${(o.engaged || (state.options.combatDistance != null && Number(state.options.combatDistance) <= 1)) ? 'bshock-on' : ''}" data-atk-toggle="engaged" title="11th Ed Sec 10.06 &amp; 24.04 (Engagement Range): Blocks [BLAST] weapons unless a special ability overrides it (e.g. Line-breaker, Siege Shield, Point-Blank Barrage); non-MONSTER/VEHICLE units may only fire [CLOSE-QUARTERS]/[PISTOL]; MONSTER/VEHICLE suffer -1 Hit on non-CQ guns.">
          <span class="dot"></span> ⚔️ In Engagement Range (No [BLAST])
        </button>
        <button type="button" class="toggle-chip ${o.charged ? 'on' : ''}" data-atk-toggle="charged" title="Triggers [LANCE] (+1 Wound) and Charge abilities">
          <span class="dot"></span> Charged This Turn (Lance)
        </button>
        <button type="button" class="toggle-chip ${o.inCover ? 'def-on' : ''}" data-atk-toggle="inCover" title="11th Ed Core Rules (Sec 13.08): Unit A has Benefit of Cover — worsens Unit B's ranged BS by 1 on return fire!">
          <span class="dot"></span> Unit A in Cover (BS -1)
        </button>
        <button type="button" class="toggle-chip ${o.stealth ? 'def-on' : ''}" data-atk-toggle="stealth" title="11th Ed Sec 24.18 &amp; Dec 2026 Errata: Grants Unit A Benefit of Cover AND blocks Unit B's [IGNORES COVER]!">
          <span class="dot"></span> Unit A Stealth (Blocks Ignores Cover)
        </button>
        ${renderFightOnDeathControlHTML('attacker', u, o)}
        ${renderCoreTacticsControlHTML('attacker', u, o)}
      </div>

      <details class="adv-drawer" ${advAtkOpen ? 'open' : ''}>
        <summary>
          <span>⚙ Advanced Hit / Wound Modifiers, Re-rolls, FNP, AoC &amp; Indirect Fire</span>
          <span style="font-size:11px;">${advAtkOpen ? 'Active overrides' : 'Optional'}</span>
        </summary>
        <div class="adv-inner">
          <div class="toggle-group" style="margin-bottom:8px;">
            <button type="button" class="toggle-chip ${o.indirectFire ? 'on' : ''}" data-atk-toggle="indirectFire" title="11th Ed Sec 10.07: Non-visible target gets Cover, no Hit rerolls, hits only on 6+ (4+ if Spotted & Stationary)">
              <span class="dot"></span> Indirect Fire
            </button>
            ${o.indirectFire ? `
              <button type="button" class="toggle-chip ${o.indirectSpotted ? 'on' : ''}" data-atk-toggle="indirectSpotted">
                <span class="dot"></span> Spotted &amp; Stationary (4+)
              </button>
            ` : ''}
            <button type="button" class="toggle-chip ${o.armorOfContempt ? 'def-on' : ''}" data-atk-toggle="armorOfContempt" title="Worsens incoming AP against Unit A by 1 in Full Duel / Fight Duel">
              <span class="dot"></span> Armour of Contempt (Worsen AP 1)
            </button>
          </div>
          <div class="control-bar" style="margin-bottom:0;">
            <label class="field-inline">Hit Mod
              <select data-atk-select="hitMod">
                <option value="-1" ${o.hitMod === -1 ? 'selected' : ''}>-1</option>
                <option value="0" ${o.hitMod === 0 ? 'selected' : ''}>0</option>
                <option value="1" ${o.hitMod === 1 ? 'selected' : ''}>+1</option>
              </select>
            </label>
            <label class="field-inline">Wound Mod
              <select data-atk-select="woundMod">
                <option value="-1" ${o.woundMod === -1 ? 'selected' : ''}>-1</option>
                <option value="0" ${o.woundMod === 0 ? 'selected' : ''}>0</option>
                <option value="1" ${o.woundMod === 1 ? 'selected' : ''}>+1</option>
              </select>
            </label>
            <label class="field-inline">Hit RR
              <select data-atk-select="hitReroll">
                <option value="none" ${o.hitReroll === 'none' ? 'selected' : ''}>None</option>
                <option value="ones" ${o.hitReroll === 'ones' ? 'selected' : ''}>RR 1s</option>
                <option value="failed" ${o.hitReroll === 'failed' ? 'selected' : ''}>RR Failed</option>
                <option value="fish" ${o.hitReroll === 'fish' ? 'selected' : ''}>Fish Crits</option>
              </select>
            </label>
            <label class="field-inline">Wound RR
              <select data-atk-select="woundReroll">
                <option value="none" ${o.woundReroll === 'none' ? 'selected' : ''}>None</option>
                <option value="ones" ${o.woundReroll === 'ones' ? 'selected' : ''}>RR 1s</option>
                <option value="failed" ${o.woundReroll === 'failed' ? 'selected' : ''}>RR Failed</option>
                <option value="fish" ${o.woundReroll === 'fish' ? 'selected' : ''}>Fish Crits</option>
              </select>
            </label>
            <label class="field-inline">Crit Hit
              <select data-atk-select="critHitOn">
                <option value="6" ${o.critHitOn === 6 ? 'selected' : ''}>6+</option>
                <option value="5" ${o.critHitOn === 5 ? 'selected' : ''}>5+</option>
              </select>
            </label>
            <label class="field-inline" title="11th Ed Optional Lethal Hits">Lethal Hits
              <select data-atk-select="lethalMode">
                <option value="optimal" ${o.lethalMode === 'optimal' ? 'selected' : ''}>Auto-Optimal</option>
                <option value="always" ${o.lethalMode === 'always' ? 'selected' : ''}>Always Use</option>
                <option value="off" ${o.lethalMode === 'off' ? 'selected' : ''}>Decline (Off)</option>
              </select>
            </label>
            <label class="field-inline" title="Unit A Feel No Pain vs return fire &amp; Hazardous Mortal Wounds">Unit A FNP
              <select data-atk-select="fnp">
                <option value="" ${!o.fnp ? 'selected' : ''}>None</option>
                <option value="6" ${o.fnp === 6 ? 'selected' : ''}>6+</option>
                <option value="5" ${o.fnp === 5 ? 'selected' : ''}>5+</option>
                <option value="4" ${o.fnp === 4 ? 'selected' : ''}>4+</option>
              </select>
            </label>
          </div>
        </div>
      </details>

      <!-- Optional Charge Check Bar (only in Shoot → Fight mode) -->
      ${state.mode === 'both' ? `
        <div class="control-bar" style="border-color:rgba(167,139,250,0.45);background:var(--both-soft);">
          <button type="button" class="toggle-chip ${state.options.charge.enabled ? 'on' : ''}" id="btnToggleCharge" title="Factor exact 2D6 Charge Roll probability between Shooting and Fighting">
            <span class="dot"></span> Roll 2D6 Charge Between Phases
          </button>
          ${state.options.charge.enabled ? `
            <label class="field-inline">Need
              <input type="number" id="inpChargeDist" min="2" max="12" value="${state.options.charge.distance}" style="width:52px;" />"
            </label>
            <button type="button" class="toggle-chip ${state.options.charge.reroll ? 'on' : ''}" id="btnToggleChargeRR">
              <span class="dot"></span> CP Re-roll
            </button>
            <span style="font-family:var(--font-mono);font-size:12px;font-weight:800;color:var(--both);">
              Odds: ${pct(chargeProb)}
            </span>
          ` : `<span style="font-size:12px;color:var(--muted);">Assuming Charge succeeds (100%)</span>`}
        </div>
      ` : ''}

      <!-- Live Official 40K App Weapon Profiles (Ranged / Melee + ➤ Multi-Profile Switcher) -->
      <div class="section-subhead">
        <span>Weapon Profiles (40K Datasheet · Base → Effective Live)</span>
        <span style="font-size:11px;font-weight:600;color:var(--muted);white-space:nowrap;">Click [ABILITY] for rule</span>
      </div>
      ${renderArenaWargearBarHTML('attacker', u, u.models)}
      ${(() => {
        const atkWgVal = ENGINE.validateUnitLoadout ? ENGINE.validateUnitLoadout(u, u.models, CODEX, state.atkWargearChoices) : { valid: true, issues: [] };
        const badNames = new Set((atkWgVal.issues || []).map((x) => ENGINE.normWargearName(x.weaponName || '')).filter(Boolean));
        return render40kAppWeaponTablesHTML('attacker', u, effMap, u.models, badNames);
      })()}
    `;

    const panel = document.getElementById('attackerPanel');
    panel.innerHTML = html;

    // Bind Attacker panel events
    panel.querySelector('#selAtkFaction').addEventListener('change', (e) => {
      state.attackerFilter.faction = e.target.value;
      panel.querySelector('#selAttacker').innerHTML = buildUnitOptionsHTML(u.id, state.attackerFilter);
    });
    panel.querySelector('#inpAtkSearch').addEventListener('input', (e) => {
      state.attackerFilter.query = e.target.value;
      panel.querySelector('#selAttacker').innerHTML = buildUnitOptionsHTML(u.id, state.attackerFilter);
    });
    panel.querySelector('#selAttacker').addEventListener('change', (e) => {
      loadAttacker(e.target.value, false);
      recomputeAndRender(false);
    });
    const selAtkSaved = panel.querySelector('#selAtkSavedArmyUnit');
    if (selAtkSaved) {
      selAtkSaved.addEventListener('change', (e) => {
        if (!e.target.value) return;
        const [aId, eId] = e.target.value.split('::');
        e.target.value = '';
        loadSavedArmyEntryIntoArena('attacker', aId, eId);
      });
    }

    panel.querySelector('#btnAtkModDec').addEventListener('click', () => {
      setAttackerModelCount(u.models - 1);
      recomputeAndRender(false);
    });
    panel.querySelector('#btnAtkModInc').addEventListener('click', () => {
      setAttackerModelCount(u.models + 1);
      recomputeAndRender(false);
    });
    panel.querySelectorAll('[data-atk-size]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setAttackerModelCount(parseInt(btn.dataset.atkSize, 10));
        recomputeAndRender(false);
      });
    });

    const selAtkLdr = panel.querySelector('#selAtkLeader');
    if (selAtkLdr) {
      selAtkLdr.addEventListener('change', (e) => {
        attachAttackerLeader(e.target.value || null, undefined);
        recomputeAndRender(true);
        if (state.attackerLeaderId) {
          const picked = getCatalogUnit(state.attackerLeaderId);
          showToast(`👑 Attached ${picked ? picked.name : 'Leader'} to lead ${state.attacker.baseName || state.attacker.name}!`);
        } else {
          showToast(`Detached Primary Leader from ${state.attacker.baseName || state.attacker.name}`);
        }
      });
    }
    const selAtkSup = panel.querySelector('#selAtkSupport');
    if (selAtkSup) {
      selAtkSup.addEventListener('change', (e) => {
        attachAttackerLeader(undefined, e.target.value || null);
        recomputeAndRender(true);
        if (state.attackerSupportId) {
          const picked = getCatalogUnit(state.attackerSupportId);
          showToast(`✚ Attached Support ${picked ? picked.name : ''} to ${state.attacker.baseName || state.attacker.name}!`);
        } else {
          showToast(`Detached Support Character from ${state.attacker.baseName || state.attacker.name}`);
        }
      });
    }
    panel.querySelectorAll('[data-detach-side="A"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.detachSlot === 'support') attachAttackerLeader(undefined, null);
        else attachAttackerLeader(null, undefined);
        recomputeAndRender(true);
        showToast(`Detached character from ${state.attacker.baseName || state.attacker.name}`);
      });
    });
    panel.querySelectorAll('[data-quick-attach-side="A"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bgId = btn.dataset.quickAttachBg;
        const charId = btn.dataset.quickAttachChar;
        const role = btn.dataset.quickAttachRole;
        loadAttacker(bgId, false);
        if (role === 'support') attachAttackerLeader(null, charId);
        else attachAttackerLeader(charId, null);
        recomputeAndRender(true);
        showToast(`🔗 Attached ${getCatalogUnit(charId).name} to ${state.attacker.baseName}!`);
      });
    });

    panel.querySelectorAll('[data-atk-ab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.atkAb;
        const enrichedList = (ENGINE && ENGINE.getEnrichedUnitAbilities) ? ENGINE.getEnrichedUnitAbilities(u) : (u.abilities || []);
        const ab = enrichedList.find((x) => x.id === id);
        if (!ab) return;
        const cur = id in o.activeAbilities ? o.activeAbilities[id] : Boolean(ab.defaultActive);
        const next = !cur;
        o.activeAbilities[id] = next;
        if (next && ab.exclusiveGroup) {
          let switchedFrom = null;
          for (const sib of enrichedList) {
            if (sib.id !== id && sib.exclusiveGroup === ab.exclusiveGroup && o.activeAbilities[sib.id]) {
              o.activeAbilities[sib.id] = false;
              switchedFrom = sib.name;
            }
          }
          if (switchedFrom) showToast(`🔄 Switched stance → ${ab.name}`);
        }
        if (next && Array.isArray(ab.choices) && ab.choices.length >= 2) {
          o.abilityChoices = o.abilityChoices || {};
          if (!o.abilityChoices[id]) o.abilityChoices[id] = ab.choices[0].id;
        }
        recomputeAndRender(false);
      });
    });
    panel.querySelectorAll('[data-arena-ab-choice][data-arena-side="attacker"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const abId = btn.dataset.arenaAbChoice;
        const cid = btn.dataset.choiceId;
        if (!abId || !cid) return;
        o.abilityChoices = o.abilityChoices || {};
        o.abilityChoices[abId] = cid;
        o.activeAbilities[abId] = true;
        recomputeAndRender(false);
      });
    });

    panel.querySelectorAll('[data-atk-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.atkToggle;
        if (key === 'engaged') {
          const curEng = Boolean(o.engaged || (state.options.combatDistance != null && Number(state.options.combatDistance) <= 1));
          o.engaged = !curEng;
          if (curEng && state.options.combatDistance != null && Number(state.options.combatDistance) <= 1) {
            state.options.combatDistance = null;
          }
        } else {
          o[key] = !o[key];
        }
        recomputeAndRender(false);
      });
    });
    panel.querySelectorAll('[data-global-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.globalToggle;
        state.options[key] = !(state.options[key] !== false);
        recomputeAndRender(false);
      });
    });
    panel.querySelectorAll('[data-global-select]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        const key = sel.dataset.globalSelect;
        if (key === 'combatDistance') {
          state.options.combatDistance = e.target.value ? Number(e.target.value) : null;
          if (state.options.combatDistance != null && state.options.combatDistance > 1) {
            state.options.attacker.engaged = false;
            state.options.defender.engaged = false;
          }
        } else {
          state.options[key] = e.target.value || null;
        }
        recomputeAndRender(false);
      });
    });

    panel.querySelectorAll('[data-atk-select]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        const key = sel.dataset.atkSelect;
        const val = e.target.value;
        if (key === 'fightOnDeathOn' || key === 'fnp') {
          o[key] = val ? Number(val) : null;
        } else {
          o[key] = (key === 'hitMod' || key === 'woundMod' || key === 'critHitOn' || key === 'critWoundOn')
            ? Number(val)
            : val;
        }
        recomputeAndRender(false);
      });
    });

    const btnCharge = panel.querySelector('#btnToggleCharge');
    if (btnCharge) {
      btnCharge.addEventListener('click', () => {
        state.options.charge.enabled = !state.options.charge.enabled;
        recomputeAndRender(false);
      });
    }
    const inpCharge = panel.querySelector('#inpChargeDist');
    if (inpCharge) {
      inpCharge.addEventListener('change', (e) => {
        state.options.charge.distance = Math.max(2, Math.min(12, parseInt(e.target.value, 10) || 7));
        recomputeAndRender(false);
      });
    }
    const btnChargeRR = panel.querySelector('#btnToggleChargeRR');
    if (btnChargeRR) {
      btnChargeRR.addEventListener('click', () => {
        state.options.charge.reroll = !state.options.charge.reroll;
        recomputeAndRender(false);
      });
    }

    bindArenaWargearEvents(panel, 'attacker');
    bindFiringDeckEvents(panel, 'attacker');
    bindDetachmentAndStratagemsEvents(panel, 'attacker');
    bind40kProfileSwitchEvents(panel, 'attacker');

    panel.querySelectorAll('[data-w-toggle]').forEach((cb) => {
      cb.addEventListener('change', () => {
        const w = u.weapons.find((x) => x.id === cb.dataset.wToggle);
        if (!w) return;
        if (state.strictWargear && ENGINE.applySmartWeaponEdit) {
          const res = ENGINE.applySmartWeaponEdit(u, w.id, 'toggle', cb.checked, CODEX, u.models);
          if (res && res.note) showToast(res.note);
        } else {
          w.active = cb.checked;
          if (w.active && (!w.count || w.count <= 0)) {
            w.count = Math.max(1, Number(w._baseCount) || 1);
          }
          if (w.active && w.profileGroup) {
            u.weapons.forEach((other) => {
              if (other.id !== w.id && other.profileGroup === w.profileGroup) other.active = false;
            });
          }
        }
        recomputeAndRender(false);
      });
    });

    panel.querySelectorAll('[data-w-qty]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const w = u.weapons.find((x) => x.id === btn.dataset.wQty);
        if (!w) return;
        if (state.strictWargear && ENGINE.applySmartWeaponEdit) {
          const res = ENGINE.applySmartWeaponEdit(u, w.id, 'qty', Number(btn.dataset.delta), CODEX, u.models);
          if (res && res.note) showToast(res.note);
        } else {
          w.count = Math.max(0, Math.min(30, (Number(w.count) || 0) + Number(btn.dataset.delta)));
          if (w.count > 0 && !w.active) w.active = true;
          else if (w.count === 0) w.active = false;
        }
        recomputeAndRender(false);
      });
    });

    panel.querySelectorAll('[data-rule-id]').forEach((btn) => {
      btn.addEventListener('click', () => openRulesModal(btn.dataset.ruleId));
    });

    const btnAddAtkEnh = panel.querySelector('#btnAddAtkEnh');
    if (btnAddAtkEnh) btnAddAtkEnh.addEventListener('click', () => openEnhancementsModal('attacker'));
    const btnClearAtkEnh = panel.querySelector('#btnClearAtkEnh');
    if (btnClearAtkEnh) {
      btnClearAtkEnh.addEventListener('click', () => {
        o.enhancements = [];
        recomputeAndRender(false);
        showToast('Removed all Attacker enhancements');
      });
    }
    panel.querySelectorAll('[data-rm-atk-enh]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.rmAtkEnh;
        const removed = o.enhancements.find((x) => x.id === id);
        o.enhancements = o.enhancements.filter((x) => x.id !== id);
        recomputeAndRender(false);
        if (removed) showToast(`Removed enhancement: ${removed.name}`);
      });
    });
  }

  // =========================================================================
  // 7. DEFENDER DATASHEET PANEL (LIVE MODEL + 11TH ED DEFENSIVE CONDITIONS)
  // =========================================================================
  function renderDefenderPanel() {
    const u = state.defender;
    const o = state.options.defender;
    const sim = state.simResults;
    const fighting = state.mode === 'fighting' || state.mode === 'melee-duel';
    const effDef = sim ? (fighting ? sim.effDefFight : sim.effDefShoot)
      : ENGINE.computeEffectiveDefender(u, fighting ? 'fighting' : 'shooting', o);
    const totalHp = sim ? sim.maxTotalHp : (effDef.models - 1) * effDef.W + effDef.woundedFirstModelHp + (effDef.leaderTotalHp || 0);
    const fCol = factionColor(u.faction);

    const tChanged = effDef.effT !== effDef.baseT;
    const svChanged = effDef.effSv !== effDef.baseSv;
    const wChanged = effDef.W !== effDef.baseW;
    const invChanged = effDef.effInv !== effDef.baseInv;
    const invDisplay = effDef.effInv ? `${effDef.effInv}+` : '—';
    const baseInvDisplay = effDef.baseInv ? `${effDef.baseInv}+` : '—';

    const quickKeywords = ['INFANTRY', 'VEHICLE', 'MONSTER', 'CHARACTER', 'PSYKER'];

    const advDefOpen = o.armorOfContempt || o.damageMod !== 'none' || o.invOverride || o.saveReroll !== 'none' || o.toughnessMod !== 0 || Boolean(o.fightOnDeathOn);

    const html = `
      <!-- Hero Model + Searchable Unit Selector -->
      <div class="unit-hero">
        <div class="model-stage" style="border-color:${fCol}55">
          <span class="model-count-badge" title="${o.models} model${o.models > 1 ? 's' : ''}${(u.attachedLeaders || []).map((c) => ` + ${c.name}`).join('')}">${o.models}${(u.attachedLeaders || (u.attachedLeader ? [u.attachedLeader] : [])).length ? `×${(u.attachedLeaders || (u.attachedLeader ? [u.attachedLeader] : [])).map((c) => (c.isSupport ? '+✚1' : '+👑1')).join('')}` : (o.models === 1 ? ' MODEL' : ' MODELS')}</span>
          ${MODELS.renderUnitModelSVG(u.modelKey, { status: 'intact', facing: 'left', customPhotoUrl: u.customPhotoUrl, unitId: u.id })}
          <label class="mini-snap-btn" title="Snap or upload a photo of your real painted miniature (saved offline!)">📸<input type="file" accept="image/*" data-snap-photo-side="defender" hidden /></label>
          ${(u.customPhotoUrl || (MODELS.getCustomPhoto && MODELS.getCustomPhoto(u.id))) ? `<button type="button" class="mini-snap-clear" data-clear-snap-side="defender" title="Revert to Official HD-2D Sprite">✕</button>` : ''}
          <span class="model-base-tag">${esc(u.baseSize || '32mm')} · ~${u.heightMm || (MODELS.MODEL_CATALOG[u.modelKey] && MODELS.MODEL_CATALOG[u.modelKey].heightMm) || 39}mm</span>
        </div>
        <div class="unit-meta">
          <div class="picker-search-row">
            <select id="selDefFaction" aria-label="Filter Defender Faction">${buildFactionFilterOptions(state.defenderFilter.faction)}</select>
            <input type="text" id="inpDefSearch" value="${esc(state.defenderFilter.query)}" placeholder="Search ${state.catalog.length.toLocaleString()} units or weapons…" aria-label="Search Defender Units" />
          </div>
          <div class="selector-row">
            <select id="selDefender" class="unit-select" aria-label="Select Defender Unit">
              ${buildUnitOptionsHTML(u.id, state.defenderFilter)}
            </select>
          </div>
          ${renderSavedArmyUnitPickerHTML('defender')}
          <div class="faction-strip">
            <span class="faction-badge" style="background:${fCol}">${esc(u.faction)}</span>
            ${u.isLegends ? `<span class="legends-pill" title="Official Warhammer Legends 11th Edition datasheet — legal in casual & Crusade games; check TO rules for GT Matched Play">📜 LEGENDS</span>` : ''}
            ${u.pts ? `<span class="edition-pill" style="font-size:10.5px;">${u.pts} PTS</span>` : ''}
            ${renderUnitPriceBadgeHTML(u, o.models)}
            ${renderUnitErrataBadgeHTML(u)}
            <span class="source-tag">${esc(u.editionTag || '11th Ed')}</span>
            ${u.isCustomUpdated ? `<span class="updated-badge">Updated ${esc(u.lastUpdated || '')}</span>` : ''}
          </div>
          <div class="statline-grid">
            <div class="stat-cell"><div class="stat-label">M</div><div class="stat-val">${esc(u.stats.M)}</div></div>
            <div class="stat-cell ${tChanged ? 'modified' : ''}" title="${tChanged ? `Base T${effDef.baseT} → Effective T${effDef.effT}` : ''}">
              <div class="stat-label">T</div>
              <div class="stat-val">${effDef.effT}</div>
              ${tChanged ? `<div class="stat-diff">base ${effDef.baseT}</div>` : ''}
            </div>
            <div class="stat-cell ${svChanged ? 'modified' : ''}" title="${svChanged ? `Base Sv ${effDef.baseSv}+ → Effective Sv ${effDef.effSv}+` : ''}">
              <div class="stat-label">Sv</div>
              <div class="stat-val">${effDef.effSv}+</div>
              ${svChanged ? `<div class="stat-diff">base ${effDef.baseSv}+</div>` : ''}
            </div>
            <div class="stat-cell ${invChanged ? 'modified' : ''}" title="${esc(effDef.invNotes.join(' · '))}">
              <div class="stat-label">InSv</div>
              <div class="stat-val">${invDisplay}</div>
              ${invChanged ? `<div class="stat-diff">base ${baseInvDisplay}</div>` : (effDef.invRangedOnly ? `<div class="stat-diff">Ranged</div>` : '')}
            </div>
            <div class="stat-cell ${wChanged ? 'modified' : ''}" title="${wChanged ? `Base W ${effDef.baseW} → Effective W ${effDef.W}` : ''}">
              <div class="stat-label">W</div>
              <div class="stat-val">${effDef.W}</div>
              ${wChanged ? `<div class="stat-diff">base ${effDef.baseW}</div>` : ''}
            </div>
            <div class="stat-cell"><div class="stat-label">Ld</div><div class="stat-val">${esc(u.stats.Ld)}</div></div>
            <div class="stat-cell ${effDef.battleShocked ? 'modified' : ''}" title="${effDef.battleShocked ? 'Battle-shocked: Objective Control reduced to 0!' : 'Objective Control per model'}">
              <div class="stat-label">OC</div><div class="stat-val">${effDef.effOC}</div>
              ${effDef.battleShocked ? `<div class="stat-diff">base ${u.stats.OC}</div>` : ''}
            </div>
          </div>
        </div>
      </div>

      <!-- Target Keywords (Clean in Beginner View; full [ANTI-X] test tags expandable or shown in Full View!) -->
      <div class="keywords-row">
        ${(u.keywords || []).map((k) => {
          const isTemp = (state.defenderTempKeywords || []).includes(k);
          return isTemp
            ? `<button type="button" class="kw-chip key-highlight clickable" data-rm-def-kw="${esc(k)}" title="Click to remove temporary ${esc(k)} keyword">${esc(k)} ×</button>`
            : `<span class="kw-chip key-highlight">${esc(k)}</span>`;
        }).join('')}
        ${(() => {
          const missingKws = quickKeywords.filter((k) => !(u.keywords || []).map((x) => x.toUpperCase()).includes(k));
          if (!missingKws.length) return '';
          if (state.uiMode === 'full') {
            return missingKws.map((k) => `<button type="button" class="kw-chip clickable" data-add-def-kw="${esc(k)}" title="Temporarily add ${k} keyword to test [ANTI-X]">+ ${esc(k)}</button>`).join('');
          }
          return `
            <details class="kw-test-drawer">
              <summary class="kw-chip clickable" title="Add temporary target keywords to test [ANTI-INFANTRY], [ANTI-VEHICLE], etc.">+ Test Tag</summary>
              <div class="kw-test-pop">
                ${missingKws.map((k) => `<button type="button" class="kw-chip clickable" data-add-def-kw="${esc(k)}">+ ${esc(k)}</button>`).join('')}
              </div>
            </details>
          `;
        })()}
      </div>

      <!-- Squad Size & Starting HP -->
      <div class="control-bar">
        <span class="field-inline">Models in Target Unit:
          <span class="stepper">
            <button type="button" id="btnDefModDec" aria-label="Decrease defender models">−</button>
            <span>${o.models}</span>
            <button type="button" id="btnDefModInc" aria-label="Increase defender models">+</button>
          </span>
        </span>
        ${u.models > 1 ? `
          <span style="display:inline-flex;gap:4px;">
            <button type="button" class="size-quick-btn ${o.models === (u._baseModels || u.models) ? 'active' : ''}" data-def-size="${u._baseModels || u.models}">${u._baseModels || u.models}</button>
            <button type="button" class="size-quick-btn ${o.models === Math.min(30, (u._baseModels || u.models) * 2) ? 'active' : ''}" data-def-size="${Math.min(30, (u._baseModels || u.models) * 2)}">${Math.min(30, (u._baseModels || u.models) * 2)}</button>
          </span>
        ` : ''}
        <span style="font-size:12px;color:var(--muted);font-family:var(--font-mono);">
          ${(effDef.attachedCharDefs && effDef.attachedCharDefs.length)
            ? `Bodyguard: <strong>${effDef.models * effDef.W} W</strong> (${effDef.models}×${effDef.W}W)${effDef.attachedCharDefs.map((c) => ` · ${c.isSupport ? '✚' : '👑'} ${esc(c.name)}: <strong>${c.maxHp} W</strong>`).join('')} · Total <strong>${totalHp} W</strong> (Blast: +${Math.floor((effDef.models + (effDef.leaderModels || 0)) / 5)}×X)`
            : `Total Pool: <strong>${totalHp} W</strong> (Blast/Cleave: +${Math.floor(o.models / 5)}×X)`}
        </span>
        ${effDef.W > 1 ? `
          <label class="field-inline">Lead Model HP:
            <input type="number" id="inpLeadHp" min="1" max="${effDef.W}" value="${o.woundedFirstModelHp || effDef.W}" style="width:52px;" /> / ${effDef.W}
          </label>
        ` : ''}
      </div>

      <!-- Optional Attached Character Leader & 2nd Support Character (Bodyguard absorbs wounds first; [PRECISION] targets Characters!) -->
      ${renderAttachedLeaderBoxHTML('B', u, state.defenderLeaderId, state.defenderSupportId)}

      <!-- Official 11th Ed Firing Deck X Mix-and-Match Embarked Passengers (Rule 24.14) -->
      ${renderFiringDeckPanelHTML('defender', u)}

      <!-- Needed (Built-In) & Optional Defender / Unit B Abilities -->
      ${renderUnitAbilitiesSectionHTML('defender', u, o)}

      <!-- Unit B / Defender Enhancements (1-Click Quick Attach + Full Modal!) -->
      ${renderUnitEnhancementsBoxHTML('defender', u, o)}

      <!-- 11th Edition Detachment Rule & Combat Stratagems (Unit B) -->
      ${renderDetachmentAndStratagemsHTML('defender', u, o)}

      <!-- 11th Edition Defensive Rules & Modifiers -->
      <div class="section-subhead">
        <span>11th Edition Defensive Rules</span>
        <span style="font-size:11px;color:var(--primary);font-weight:700;">Cover = BS -1 (NOT +1 Save!)</span>
      </div>
      <div class="toggle-group">
        <button type="button" class="toggle-chip ${o.inCover ? 'def-on' : ''}" data-def-toggle="inCover" title="11th Ed Core Rules (Sec 13.08): Worsens incoming ranged attacker BS characteristic by 1">
          <span class="dot"></span> Benefit of Cover (BS -1)
        </button>
        <button type="button" class="toggle-chip ${o.stealth ? 'def-on' : ''}" data-def-toggle="stealth" title="11th Ed Sec 24.18 & Dec 2026 Errata: Grants Benefit of Cover AND blocks [IGNORES COVER]!">
          <span class="dot"></span> Stealth (Blocks Ignores Cover)
        </button>
        <label class="field-inline" style="margin-left:4px;">FNP
          <select data-def-select="fnp">
            <option value="" ${!o.fnp ? 'selected' : ''}>None</option>
            <option value="6" ${o.fnp === 6 ? 'selected' : ''}>6+</option>
            <option value="5" ${o.fnp === 5 ? 'selected' : ''}>5+</option>
            <option value="4" ${o.fnp === 4 ? 'selected' : ''}>4+</option>
          </select>
        </label>
        ${renderFightOnDeathControlHTML('defender', u, o)}
        ${renderCoreTacticsControlHTML('defender', u, o)}
      </div>

      <details class="adv-drawer" ${advDefOpen ? 'open' : ''}>
        <summary>
          <span>⚙ Advanced Defensive Rules (AoC, Half/-1 Dmg, Invuln, T Mod)</span>
          <span style="font-size:11px;">${advDefOpen ? 'Active overrides' : 'Optional'}</span>
        </summary>
        <div class="adv-inner">
          <div class="toggle-group" style="margin-bottom:8px;">
            <button type="button" class="toggle-chip ${o.armorOfContempt ? 'def-on' : ''}" data-def-toggle="armorOfContempt" title="Worsens incoming Attack AP characteristic by 1">
              <span class="dot"></span> Armour of Contempt (Worsen AP 1)
            </button>
          </div>
          <div class="control-bar" style="margin-bottom:0;">
            <label class="field-inline">Damage Mod
              <select data-def-select="damageMod">
                <option value="none" ${o.damageMod === 'none' ? 'selected' : ''}>None</option>
                <option value="minus1" ${o.damageMod === 'minus1' ? 'selected' : ''}>-1 Dmg (min 1)</option>
                <option value="half" ${o.damageMod === 'half' ? 'selected' : ''}>Half Dmg (round up)</option>
              </select>
            </label>
            <label class="field-inline">Inv Override
              <select data-def-select="invOverride">
                <option value="" ${!o.invOverride ? 'selected' : ''}>Datasheet (${effDef.baseInv ? effDef.baseInv + '+' : 'None'})</option>
                <option value="6" ${o.invOverride === 6 ? 'selected' : ''}>6++</option>
                <option value="5" ${o.invOverride === 5 ? 'selected' : ''}>5++</option>
                <option value="4" ${o.invOverride === 4 ? 'selected' : ''}>4++</option>
                <option value="3" ${o.invOverride === 3 ? 'selected' : ''}>3++</option>
              </select>
            </label>
            <label class="field-inline">Save RR
              <select data-def-select="saveReroll">
                <option value="none" ${o.saveReroll === 'none' ? 'selected' : ''}>None</option>
                <option value="ones" ${o.saveReroll === 'ones' ? 'selected' : ''}>RR 1s</option>
                <option value="failed" ${o.saveReroll === 'failed' ? 'selected' : ''}>RR Failed</option>
              </select>
            </label>
            <label class="field-inline">T Mod
              <select data-def-select="toughnessMod">
                <option value="-2" ${o.toughnessMod === -2 ? 'selected' : ''}>-2</option>
                <option value="-1" ${o.toughnessMod === -1 ? 'selected' : ''}>-1</option>
                <option value="0" ${o.toughnessMod === 0 ? 'selected' : ''}>0</option>
                <option value="1" ${o.toughnessMod === 1 ? 'selected' : ''}>+1</option>
                <option value="2" ${o.toughnessMod === 2 ? 'selected' : ''}>+2</option>
              </select>
            </label>
          </div>
        </div>
      </details>

      <!-- Quick Defender Wargear & Profile Note + Collapsible Live Wound / Save Reference Matrices -->
      <div class="def-summary-strip">
        <strong style="color:var(--fg)">11th Ed Defense:</strong>
        T<strong>${effDef.effT}</strong> · Sv <strong>${effDef.effSv}+</strong>${effDef.effInv ? ` / <strong>${effDef.effInv}++</strong>` : ''} · W <strong>${effDef.W}</strong>
        ${effDef.fnp ? ` · <strong>${effDef.fnp}+++ FNP</strong>` : ''}
        ${effDef.fnpMortalOnly && effDef.fnpPsychicOnly && effDef.fnpMortalOnly === effDef.fnpPsychicOnly
          ? ` · <span style="color:var(--both)"><strong>${effDef.fnpMortalOnly}+ FNP vs Psychic/MW</strong></span>`
          : `${effDef.fnpMortalOnly ? ` · <span style="color:var(--both)"><strong>${effDef.fnpMortalOnly}+ FNP vs MW</strong></span>` : ''}${effDef.fnpPsychicOnly ? ` · <span style="color:var(--both)"><strong>${effDef.fnpPsychicOnly}+ FNP vs Psychic</strong></span>` : ''}`}
        ${effDef.stealth ? ' · <span style="color:var(--info)">Stealth (Cover BS-1, immune to Ignores Cover)</span>' : (effDef.inCover ? ' · <span style="color:var(--info)">Benefit of Cover (BS-1 vs Ranged)</span>' : '')}
        ${effDef.dutyEternalActive ? ' · <span style="color:var(--primary)">-1 Wound if S &gt; T</span>' : ''}
        ${effDef.minusOneToWound ? ' · <span style="color:var(--primary)">-1 Wound (Def)</span>' : ''}
        ${effDef.defHitPenalty ? ' · <span style="color:var(--primary)">-1 Hit (Def)</span>' : ''}
        ${effDef.armorOfContempt ? ' · <span style="color:var(--primary)">Worsen AP 1</span>' : ''}
        ${effDef.damageMod === 'half' ? ' · <span style="color:var(--both)">Half Dmg</span>' : effDef.damageMod === 'minus1' ? ' · <span style="color:var(--both)">-1 Dmg</span>' : ''}
      </div>

      <details class="w40k-drawer def-math-drawer" ${state.uiMode === 'full' ? 'open' : ''}>
        <summary>
          <span>📊 Quick Table: Wound Roll vs T${effDef.effT} &amp; Save vs AP</span>
          <span class="w40k-drawer-meta">${state.uiMode === 'full' ? 'Live math matrix' : 'Click to inspect ▾'}</span>
        </summary>
        <div class="w40k-drawer-body">
          <div class="section-subhead" style="margin-top:0;">
            <span>Live Wound Thresholds vs T${effDef.effT}</span>
            <span style="font-size:11px;font-weight:600;color:var(--muted);">${effDef.dutyEternalActive ? 'Duty Eternal: -1 Wound if S > T' : 'Official S vs T Table'}</span>
          </div>
          <div class="ref-mini-grid">
            <div class="ref-mini-cell"><div class="ref-mini-top">S ≥ ${effDef.effT * 2}</div><div class="ref-mini-val" style="color:var(--success)">2+</div></div>
            <div class="ref-mini-cell"><div class="ref-mini-top">S ${effDef.effT + 1}–${effDef.effT * 2 - 1}</div><div class="ref-mini-val" style="color:var(--primary)">3+</div></div>
            <div class="ref-mini-cell"><div class="ref-mini-top">S = ${effDef.effT}</div><div class="ref-mini-val">4+</div></div>
            <div class="ref-mini-cell"><div class="ref-mini-top">S ${Math.floor(effDef.effT / 2) + 1}–${Math.max(1, effDef.effT - 1)}</div><div class="ref-mini-val" style="color:var(--warning)">5+</div></div>
            <div class="ref-mini-cell"><div class="ref-mini-top">S ≤ ${Math.floor(effDef.effT / 2)}</div><div class="ref-mini-val" style="color:var(--danger)">6+</div></div>
          </div>

          <div class="section-subhead">
            <span>Live Save Roll vs Incoming AP</span>
            <span style="font-size:11px;font-weight:600;color:var(--muted);">${effDef.armorOfContempt ? 'Includes Armour of Contempt' : 'Auto-picks Best of Sv / Inv'}</span>
          </div>
          <div class="ref-mini-grid">
            ${[0, -1, -2, -3, -4].map((ap) => {
              const effAp = effDef.armorOfContempt && ap < 0 ? ap + 1 : ap;
              const arm = effDef.effSv - effAp;
              const useInv = effDef.effInv && effDef.effInv < arm;
              const best = useInv ? effDef.effInv : arm;
              const cls = best >= 7 ? 'no-sv' : (useInv ? 'inv-hit' : '');
              const txt = best >= 7 ? 'None' : (useInv ? `${best}++` : `${best}+`);
              return `<div class="ref-mini-cell"><div class="ref-mini-top">AP ${ap}</div><div class="ref-mini-val ${cls}">${txt}</div></div>`;
            }).join('')}
          </div>
        </div>
      </details>

      ${isDuelMode(state.mode) ? (() => {
        const showShootCond = state.mode !== 'melee-duel';
        const showMeleeCond = state.mode !== 'shoot-duel';
        const advDefOffOpen = o.hitMod !== 0 || o.woundMod !== 0 || o.hitReroll !== 'none' || o.woundReroll !== 'none' || o.critHitOn !== 6 || o.lethalMode !== 'optimal';
        const duelOffDrawerOpen = state.uiMode === 'full' || advDefOffOpen;
        const activeCondBadges = [
          showShootCond && o.withinHalfRange ? '½ Range' : '',
          showShootCond && o.movedLe3 ? 'Heavy' : '',
          showShootCond && o.engaged ? 'Engaged' : '',
          showMeleeCond && o.charged ? 'Charged' : ''
        ].filter(Boolean).join(' · ') || 'Default';
        return `
        <details class="w40k-drawer arena-duel-off-drawer" ${duelOffDrawerOpen ? 'open' : ''}>
          <summary>
            <span>⚔️ Unit B Attack Conditions (${esc(state.mode === 'shoot-duel' ? 'Shoot Duel' : (state.mode === 'melee-duel' ? 'Fight Duel' : 'Full Duel'))})</span>
            <span class="w40k-drawer-meta">${esc(activeCondBadges)} ▾</span>
          </summary>
          <div class="arena-duel-off-box" style="border:none;margin:0;border-radius:0;">
            <div class="toggle-group">
              ${showShootCond ? `
                <button type="button" class="toggle-chip ${o.withinHalfRange ? 'def-on' : ''}" data-def-toggle="withinHalfRange" title="Triggers Unit B [RAPID FIRE X] (+Attacks) and [MELTA X] (+Damage)">
                  <span class="dot"></span> Within ½ Range (Rapid Fire / Melta)
                </button>
                <button type="button" class="toggle-chip ${o.movedLe3 ? 'def-on' : ''}" data-def-toggle="movedLe3" title="11th Ed [HEAVY] (Sec 24.16): +1 to Hit if unengaged &amp; moved ≤ 3&quot;">
                  <span class="dot"></span> Moved ≤ 3" (Heavy +1 Hit)
                </button>
                <button type="button" class="toggle-chip ${(o.engaged || (state.options.combatDistance != null && Number(state.options.combatDistance) <= 1)) ? 'bshock-on' : ''}" data-def-toggle="engaged" title="11th Ed Sec 10.06 &amp; 24.04 (Engagement Range): Blocks [BLAST] weapons unless a special ability overrides it; non-MONSTER/VEHICLE limited to [CLOSE-QUARTERS]/[PISTOL].">
                  <span class="dot"></span> ⚔️ In Engagement Range (No [BLAST])
                </button>
              ` : ''}
              ${showMeleeCond ? `
                <button type="button" class="toggle-chip ${o.charged ? 'def-on' : ''}" data-def-toggle="charged" title="Triggers Unit B [LANCE] (+1 Wound) and On-Charge abilities/enhancements">
                  <span class="dot"></span> Charged This Turn (Lance)
                </button>
              ` : ''}
            </div>
            <details class="adv-drawer" style="margin-top:6px;margin-bottom:0;" ${advDefOffOpen ? 'open' : ''}>
              <summary>
                <span>⚙ Unit B Offensive Modifiers (Hit/Wound Mod, Re-rolls, Crit 5+)</span>
                <span style="font-size:11px;">${advDefOffOpen ? 'Active overrides' : 'Optional'}</span>
              </summary>
              <div class="adv-inner">
                <div class="control-bar" style="margin-bottom:0;">
                  <label class="field-inline">Hit Mod
                    <select data-def-select="hitMod">
                      <option value="-1" ${o.hitMod === -1 ? 'selected' : ''}>-1</option>
                      <option value="0" ${o.hitMod === 0 ? 'selected' : ''}>0</option>
                      <option value="1" ${o.hitMod === 1 ? 'selected' : ''}>+1</option>
                    </select>
                  </label>
                  <label class="field-inline">Wound Mod
                    <select data-def-select="woundMod">
                      <option value="-1" ${o.woundMod === -1 ? 'selected' : ''}>-1</option>
                      <option value="0" ${o.woundMod === 0 ? 'selected' : ''}>0</option>
                      <option value="1" ${o.woundMod === 1 ? 'selected' : ''}>+1</option>
                    </select>
                  </label>
                  <label class="field-inline">Hit RR
                    <select data-def-select="hitReroll">
                      <option value="none" ${o.hitReroll === 'none' ? 'selected' : ''}>None</option>
                      <option value="ones" ${o.hitReroll === 'ones' ? 'selected' : ''}>RR 1s</option>
                      <option value="failed" ${o.hitReroll === 'failed' ? 'selected' : ''}>RR Failed</option>
                      <option value="fish" ${o.hitReroll === 'fish' ? 'selected' : ''}>Fish Crits</option>
                    </select>
                  </label>
                  <label class="field-inline">Wound RR
                    <select data-def-select="woundReroll">
                      <option value="none" ${o.woundReroll === 'none' ? 'selected' : ''}>None</option>
                      <option value="ones" ${o.woundReroll === 'ones' ? 'selected' : ''}>RR 1s</option>
                      <option value="failed" ${o.woundReroll === 'failed' ? 'selected' : ''}>RR Failed</option>
                      <option value="fish" ${o.woundReroll === 'fish' ? 'selected' : ''}>Fish Crits</option>
                    </select>
                  </label>
                  <label class="field-inline">Crit Hit
                    <select data-def-select="critHitOn">
                      <option value="6" ${o.critHitOn === 6 ? 'selected' : ''}>6+</option>
                      <option value="5" ${o.critHitOn === 5 ? 'selected' : ''}>5+</option>
                    </select>
                  </label>
                  <label class="field-inline" title="11th Ed Optional Lethal Hits">Lethal Hits
                    <select data-def-select="lethalMode">
                      <option value="optimal" ${o.lethalMode === 'optimal' ? 'selected' : ''}>Auto-Optimal</option>
                      <option value="always" ${o.lethalMode === 'always' ? 'selected' : ''}>Always Use</option>
                      <option value="off" ${o.lethalMode === 'off' ? 'selected' : ''}>Decline (Off)</option>
                    </select>
                  </label>
                </div>
              </div>
            </details>
          </div>
        </details>
        `;
      })() : ''}

      ${isDuelMode(state.mode) && (u.weapons || []).length ? `
        <div class="section-subhead" style="margin-top:10px;">
          <span>Unit B Weapons (40K Datasheet · Base → Effective Live)</span>
          <span style="font-size:11px;font-weight:600;color:var(--muted);">${u.weapons.filter((w) => w.active).length} active · Click [ABILITY] for rule</span>
        </div>
        ${renderArenaWargearBarHTML('defender', u, o.models)}
        ${(() => {
          const defAsAtkOpts = {
            combatDistance: state.options.combatDistance,
            attacker: o,
            defender: {
              models: state.attacker.models,
              inCover: Boolean(state.options.attacker.inCover),
              stealth: Boolean(state.options.attacker.stealth),
              battleShocked: Boolean(state.options.attacker.battleShocked),
              fnp: state.options.attacker.fnp || null,
              armorOfContempt: Boolean(state.options.attacker.armorOfContempt),
              activeAbilities: state.options.attacker.activeAbilities || {},
              enhancements: state.options.attacker.enhancements || [],
              detachmentRules: state.options.attacker.detachmentRules || [],
              stratagems: state.options.attacker.stratagems || []
            }
          };
          const defEffMap = new Map();
          for (const w of u.weapons) {
            defEffMap.set(w.id, ENGINE.computeEffectiveWeapon(w, u, state.attacker, w.phase, state.attacker.models, defAsAtkOpts));
          }
          const defWgVal = ENGINE.validateUnitLoadout ? ENGINE.validateUnitLoadout(u, o.models, CODEX, state.defWargearChoices) : { valid: true, issues: [] };
          const defBadNames = new Set((defWgVal.issues || []).map((x) => ENGINE.normWargearName(x.weaponName || '')).filter(Boolean));
          return render40kAppWeaponTablesHTML('defender', u, defEffMap, o.models, defBadNames);
        })()}
      ` : ''}
    `;

    const panel = document.getElementById('defenderPanel');
    panel.innerHTML = html;

    bindFiringDeckEvents(panel, 'defender');
    bindDetachmentAndStratagemsEvents(panel, 'defender');
    panel.querySelectorAll('[data-rule-id]').forEach((btn) => {
      btn.addEventListener('click', () => openRulesModal(btn.dataset.ruleId));
    });
    if (isDuelMode(state.mode) && (u.weapons || []).length) {
      bindArenaWargearEvents(panel, 'defender');
      bind40kProfileSwitchEvents(panel, 'defender');
      panel.querySelectorAll('[data-def-w-toggle]').forEach((cb) => {
        cb.addEventListener('change', () => {
          const w = u.weapons.find((x) => x.id === cb.dataset.defWToggle);
          if (!w) return;
          if (state.strictWargear && ENGINE.applySmartWeaponEdit) {
            const res = ENGINE.applySmartWeaponEdit(u, w.id, 'toggle', cb.checked, CODEX, o.models);
            if (res && res.note) showToast(res.note);
          } else {
            w.active = cb.checked;
            if (w.active && (!w.count || w.count <= 0)) {
              w.count = Math.max(1, Number(w._baseCount) || 1);
            }
            if (w.active && w.profileGroup) {
              u.weapons.forEach((other) => {
                if (other.id !== w.id && other.profileGroup === w.profileGroup) other.active = false;
              });
            }
          }
          recomputeAndRender(false);
        });
      });
      panel.querySelectorAll('[data-def-w-qty]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const w = u.weapons.find((x) => x.id === btn.dataset.defWQty);
          if (!w) return;
          if (state.strictWargear && ENGINE.applySmartWeaponEdit) {
            const res = ENGINE.applySmartWeaponEdit(u, w.id, 'qty', Number(btn.dataset.delta), CODEX, o.models);
            if (res && res.note) showToast(res.note);
          } else {
            w.count = Math.max(0, Math.min(30, (Number(w.count) || 0) + Number(btn.dataset.delta)));
            if (w.count > 0 && !w.active) w.active = true;
            else if (w.count === 0) w.active = false;
          }
          recomputeAndRender(false);
        });
      });
    }

    // Bind Defender events
    panel.querySelector('#selDefFaction').addEventListener('change', (e) => {
      state.defenderFilter.faction = e.target.value;
      panel.querySelector('#selDefender').innerHTML = buildUnitOptionsHTML(u.id, state.defenderFilter);
    });
    panel.querySelector('#inpDefSearch').addEventListener('input', (e) => {
      state.defenderFilter.query = e.target.value;
      panel.querySelector('#selDefender').innerHTML = buildUnitOptionsHTML(u.id, state.defenderFilter);
    });
    panel.querySelector('#selDefender').addEventListener('change', (e) => {
      loadDefender(e.target.value, false);
      recomputeAndRender(false);
    });
    const selDefSaved = panel.querySelector('#selDefSavedArmyUnit');
    if (selDefSaved) {
      selDefSaved.addEventListener('change', (e) => {
        if (!e.target.value) return;
        const [aId, eId] = e.target.value.split('::');
        e.target.value = '';
        loadSavedArmyEntryIntoArena('defender', aId, eId);
      });
    }

    panel.querySelector('#btnDefModDec').addEventListener('click', () => {
      setDefenderModelCount(o.models - 1);
      recomputeAndRender(false);
    });
    panel.querySelector('#btnDefModInc').addEventListener('click', () => {
      setDefenderModelCount(o.models + 1);
      recomputeAndRender(false);
    });
    panel.querySelectorAll('[data-def-size]').forEach((btn) => {
      btn.addEventListener('click', () => {
        setDefenderModelCount(parseInt(btn.dataset.defSize, 10));
        recomputeAndRender(false);
      });
    });

    const leadHp = panel.querySelector('#inpLeadHp');
    if (leadHp) {
      leadHp.addEventListener('change', (e) => {
        o.woundedFirstModelHp = Math.max(1, Math.min(effDef.W, parseInt(e.target.value, 10) || effDef.W));
        recomputeAndRender(false);
      });
    }

    const selDefLdr = panel.querySelector('#selDefLeader');
    if (selDefLdr) {
      selDefLdr.addEventListener('change', (e) => {
        attachDefenderLeader(e.target.value || null, undefined);
        recomputeAndRender(true);
        if (state.defenderLeaderId) {
          const picked = getCatalogUnit(state.defenderLeaderId);
          showToast(`👑 Attached ${picked ? picked.name : 'Leader'} to lead ${state.defender.baseName || state.defender.name}!`);
        } else {
          showToast(`Detached Primary Leader from ${state.defender.baseName || state.defender.name}`);
        }
      });
    }
    const selDefSup = panel.querySelector('#selDefSupport');
    if (selDefSup) {
      selDefSup.addEventListener('change', (e) => {
        attachDefenderLeader(undefined, e.target.value || null);
        recomputeAndRender(true);
        if (state.defenderSupportId) {
          const picked = getCatalogUnit(state.defenderSupportId);
          showToast(`✚ Attached Support ${picked ? picked.name : ''} to ${state.defender.baseName || state.defender.name}!`);
        } else {
          showToast(`Detached Support Character from ${state.defender.baseName || state.defender.name}`);
        }
      });
    }
    panel.querySelectorAll('[data-detach-side="B"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.detachSlot === 'support') attachDefenderLeader(undefined, null);
        else attachDefenderLeader(null, undefined);
        recomputeAndRender(true);
        showToast(`Detached character from ${state.defender.baseName || state.defender.name}`);
      });
    });
    panel.querySelectorAll('[data-quick-attach-side="B"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const bgId = btn.dataset.quickAttachBg;
        const charId = btn.dataset.quickAttachChar;
        const role = btn.dataset.quickAttachRole;
        loadDefender(bgId, false);
        if (role === 'support') attachDefenderLeader(null, charId);
        else attachDefenderLeader(charId, null);
        recomputeAndRender(true);
        showToast(`🔗 Attached ${getCatalogUnit(charId).name} to ${state.defender.baseName}!`);
      });
    });

    panel.querySelectorAll('[data-def-ab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.defAb;
        const enrichedList = (ENGINE && ENGINE.getEnrichedUnitAbilities) ? ENGINE.getEnrichedUnitAbilities(u) : (u.abilities || []);
        const ab = enrichedList.find((x) => x.id === id);
        if (!ab) return;
        const cur = id in o.activeAbilities ? o.activeAbilities[id] : Boolean(ab.defaultActive);
        const next = !cur;
        o.activeAbilities[id] = next;
        if (next && ab.exclusiveGroup) {
          let switchedFrom = null;
          for (const sib of enrichedList) {
            if (sib.id !== id && sib.exclusiveGroup === ab.exclusiveGroup && o.activeAbilities[sib.id]) {
              o.activeAbilities[sib.id] = false;
              switchedFrom = sib.name;
            }
          }
          if (switchedFrom) showToast(`🔄 Switched stance → ${ab.name}`);
        }
        if (next && Array.isArray(ab.choices) && ab.choices.length >= 2) {
          o.abilityChoices = o.abilityChoices || {};
          if (!o.abilityChoices[id]) o.abilityChoices[id] = ab.choices[0].id;
        }
        recomputeAndRender(false);
      });
    });
    panel.querySelectorAll('[data-arena-ab-choice][data-arena-side="defender"]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const abId = btn.dataset.arenaAbChoice;
        const cid = btn.dataset.choiceId;
        if (!abId || !cid) return;
        o.abilityChoices = o.abilityChoices || {};
        o.abilityChoices[abId] = cid;
        o.activeAbilities[abId] = true;
        recomputeAndRender(false);
      });
    });

    panel.querySelectorAll('[data-def-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.defToggle;
        if (key === 'engaged') {
          const curEng = Boolean(o.engaged || (state.options.combatDistance != null && Number(state.options.combatDistance) <= 1));
          o.engaged = !curEng;
          if (curEng && state.options.combatDistance != null && Number(state.options.combatDistance) <= 1) {
            state.options.combatDistance = null;
          }
        } else {
          o[key] = !o[key];
        }
        recomputeAndRender(false);
      });
    });
    panel.querySelectorAll('[data-global-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.globalToggle;
        state.options[key] = !(state.options[key] !== false);
        recomputeAndRender(false);
      });
    });
    panel.querySelectorAll('[data-global-select]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        const key = sel.dataset.globalSelect;
        if (key === 'combatDistance') {
          state.options.combatDistance = e.target.value ? Number(e.target.value) : null;
        } else {
          state.options[key] = e.target.value || null;
        }
        recomputeAndRender(false);
      });
    });

    panel.querySelectorAll('[data-def-select]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        const key = sel.dataset.defSelect;
        const val = e.target.value;
        if (key === 'fnp' || key === 'invOverride' || key === 'fightOnDeathOn') {
          o[key] = val ? Number(val) : null;
        } else if (key === 'toughnessMod' || key === 'hitMod' || key === 'woundMod' || key === 'critHitOn' || key === 'critWoundOn') {
          o[key] = Number(val);
        } else {
          o[key] = val;
        }
        recomputeAndRender(false);
      });
    });

    panel.querySelectorAll('[data-add-def-kw]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kw = btn.dataset.addDefKw;
        if (!u.keywords.includes(kw)) {
          u.keywords.push(kw);
          if (!state.defenderTempKeywords.includes(kw)) state.defenderTempKeywords.push(kw);
        }
        recomputeAndRender(false);
      });
    });
    panel.querySelectorAll('[data-rm-def-kw]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kw = btn.dataset.rmDefKw;
        u.keywords = (u.keywords || []).filter((k) => k !== kw);
        state.defenderTempKeywords = (state.defenderTempKeywords || []).filter((k) => k !== kw);
        recomputeAndRender(false);
      });
    });

    const btnAddDefEnh = panel.querySelector('#btnAddDefEnh');
    if (btnAddDefEnh) btnAddDefEnh.addEventListener('click', () => openEnhancementsModal('defender'));
    const btnClearDefEnh = panel.querySelector('#btnClearDefEnh');
    if (btnClearDefEnh) {
      btnClearDefEnh.addEventListener('click', () => {
        o.enhancements = [];
        o.woundedFirstModelHp = state.defender.stats.W;
        recomputeAndRender(false);
        showToast('Removed all Defender enhancements');
      });
    }
    panel.querySelectorAll('[data-rm-def-enh]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.rmDefEnh;
        const removed = o.enhancements.find((x) => x.id === id);
        o.enhancements = o.enhancements.filter((x) => x.id !== id);
        o.woundedFirstModelHp = null;
        recomputeAndRender(false);
        if (removed) showToast(`Removed enhancement: ${removed.name}`);
      });
    });
  }

  // =========================================================================
  // 8. VISUAL D6 DIE-FACE PROBABILITY STRIPS (HIT / WOUND / SAVE / FNP)
  // =========================================================================
  function renderD6FaceStrip(faces, rerollMode, stageKind) {
    let html = '<div class="d6-face-row">';
    for (let f = 1; f <= 6; f++) {
      const info = faces[f];
      let cls = 'face-fail';
      let pipColor = 'var(--danger)';

      if (stageKind === 'save' || stageKind === 'fnp') {
        if (info.result === 'saved') {
          cls = 'face-saved';
          pipColor = 'var(--info)';
        } else {
          cls = 'face-unsaved';
          pipColor = 'var(--danger)';
        }
      } else {
        if (info.result === 'dev') { cls = 'face-dev'; pipColor = 'var(--dev)'; }
        else if (info.result === 'crit') { cls = 'face-crit'; pipColor = 'var(--primary)'; }
        else if (info.result === 'success') { cls = 'face-success'; pipColor = 'var(--success)'; }
        else { cls = 'face-fail'; pipColor = 'var(--muted)'; }
      }

      const isSucc = stageKind === 'save'
        ? info.result === 'saved'
        : (info.result === 'success' || info.result === 'crit' || info.result === 'dev');
      const isCrit = info.result === 'crit' || info.result === 'dev';
      const rerolled =
        (rerollMode === 'ones' && f === 1) ||
        (rerollMode === 'failed' && !isSucc) ||
        (rerollMode === 'fish' && !isCrit);

      html += `<div class="d6-mini ${cls}" title="Roll ${f}: ${esc(info.label)}${rerolled ? ' (Re-rolled!)' : ''}">
        ${renderDieSVG(f, pipColor)}
        ${rerolled ? '<span class="reroll-pip" title="Re-rolled">↻</span>' : ''}
      </div>`;
    }
    html += '</div>';
    return html;
  }

  function renderD6ProbStrips() {
    const sim = state.simResults;
    const allEff = [...sim.shootEffList, ...sim.fightEffList];
    const container = document.getElementById('d6ProbStrips');

    if (!allEff.length) {
      container.innerHTML = `<div class="empty-note">Enable at least one active weapon in the Attacker panel for the selected phase (${state.mode}).</div>`;
      return;
    }

    container.innerHTML = allEff.map((eff) => {
      const w = eff.weapon;
      const a = eff.analytical;
      const effDef = eff.effDef;

      const hitSubtitle = eff.isTorrent
        ? 'Auto-Hits ([TORRENT], bypasses Cover & Stealth)'
        : `${eff.phase === 'shooting' ? 'BS' : 'WS'} ${eff.effSkill >= 7 ? '6+*' : eff.effSkill + '+'}${eff.netHitMod ? ` (${eff.netHitMod > 0 ? '+' : ''}${eff.netHitMod} mod)` : ''}${eff.hitReroll !== 'none' ? ` · RR ${eff.hitReroll}` : ''}${eff.hasLethalAbility ? ` · ${eff.useLethalHits ? 'Lethal ON' : 'Lethal Declined'}` : ''}`;

      const woundSubtitle = `S${eff.effS} vs T${effDef.effT} → ${eff.baseWoundNeeded}+${eff.netWoundMod ? ` (${eff.netWoundMod > 0 ? '+' : ''}${eff.netWoundMod} mod)` : ''}${eff.antiTriggered ? ` · ${eff.antiTriggered}` : ''}${eff.woundReroll !== 'none' ? ` · RR ${eff.woundReroll}` : ''}`;

      const saveSubtitle = eff.bestSaveNeeded >= 7
        ? `Sv ${effDef.effSv}+ vs AP ${eff.effAP} → No Save!`
        : `${eff.usingInvuln ? `${effDef.effInv}+ Invuln` : `Sv ${effDef.effSv}+ vs AP ${eff.effAP} → ${eff.armorSaveNeeded}+`}${effDef.saveReroll !== 'none' ? ` · RR ${effDef.saveReroll}` : ''}${eff.hasDevastating ? ' · Dev bypasses!' : ''}`;

      const shownFnpVal = eff.effFnpNormal || (eff.hasDevastating ? eff.effFnpDev : null);
      const shownFnpScope = !effDef.fnp && eff.isPsychic && effDef.fnpPsychic
        ? ' (vs Psychic)'
        : (!effDef.fnp && eff.hasDevastating && eff.effFnpDev ? ' (vs Dev MW)' : '');
      const fnpSubtitle = eff.effFnpNormal
        ? `FNP ${eff.effFnpNormal}+${shownFnpScope} ignores ${pct(eff.fnpPassProb)} · Eff Dmg ${fmt(eff.avgDmgAfterFnp)}/unsaved`
        : (eff.hasDevastating && eff.effFnpDev
          ? `Dmg ${eff.effectiveD} (Avg ${fmt(eff.avgDmgBeforeFnp)}) · FNP ${eff.effFnpDev}+ vs Dev MW ONLY`
          : `Dmg ${eff.effectiveD} (Avg ${fmt(eff.avgDmgBeforeFnp)}) · No FNP${effDef.fnpMortalOnly || effDef.fnpPsychicOnly ? ' (MW/Psychic FNP does not apply)' : ''}`);

      return `
        <div class="weapon-prob-card">
          <div class="weapon-prob-header">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span class="phase-tag ${eff.phase === 'shooting' ? 'shoot' : 'fight'}">${eff.phase === 'shooting' ? 'PHASE 1 · SHOOT' : 'PHASE 2 · MELEE'}</span>
              <strong>${eff.weaponCount}× ${esc(w.name)}</strong>
              <span style="font-size:12px;color:var(--muted);font-family:var(--font-mono)">
                (${fmt(a.attacks, 1)} Attacks → ${fmt(a.rawDamage)} Avg Raw Dmg)
              </span>
            </div>
            ${eff.lethalReason ? `<span style="font-size:11.5px;color:var(--primary);font-weight:700;">⚡ ${esc(eff.lethalReason)}</span>` : ''}
          </div>
          <div class="stages-grid">
            <!-- HIT -->
            <div class="stage-box">
              <div class="stage-top">
                <span class="stage-name">1. Hit Roll</span>
                <span class="stage-pct" style="color:var(--success)">${pct(eff.hitProbs.pSuccess)}</span>
              </div>
              ${renderD6FaceStrip(eff.hitFaces, eff.hitReroll, 'hit')}
              <div class="stage-note">${esc(hitSubtitle)}${eff.hitProbs.pCrit > 0 ? `<br/>Crit: <strong>${pct(eff.hitProbs.pCrit)}</strong>` : ''}</div>
            </div>

            <!-- WOUND -->
            <div class="stage-box">
              <div class="stage-top">
                <span class="stage-name">2. Wound Roll</span>
                <span class="stage-pct" style="color:var(--primary)">${pct(eff.woundProbs.pSuccess)}</span>
              </div>
              ${renderD6FaceStrip(eff.woundFaces, eff.woundReroll, 'wound')}
              <div class="stage-note">${esc(woundSubtitle)}${eff.hasDevastating ? `<br/><span style="color:var(--dev)">Devastating: <strong>${pct(eff.pDevOnWoundRoll)}</strong></span>` : ''}</div>
            </div>

            <!-- SAVE FAIL -->
            <div class="stage-box">
              <div class="stage-top">
                <span class="stage-name">3. Fail Save</span>
                <span class="stage-pct" style="color:var(--danger)">${pct(eff.pSaveFail)}</span>
              </div>
              ${renderD6FaceStrip(eff.saveFaces, effDef.saveReroll, 'save')}
              <div class="stage-note">${esc(saveSubtitle)}<br/>Saved: <strong>${pct(eff.pSavePass)}</strong></div>
            </div>

            <!-- DAMAGE & FNP -->
            <div class="stage-box">
              <div class="stage-top">
                <span class="stage-name">4. Damage ${shownFnpVal ? '& FNP' : ''}</span>
                <span class="stage-pct" style="color:var(--shoot)">${fmt(eff.avgDmgAfterFnp)} W</span>
              </div>
              ${shownFnpVal
                ? renderD6FaceStrip(eff.fnpFaces, 'none', 'fnp')
                : `<div style="display:flex;align-items:center;justify-content:space-between;padding:7px 8px;border-radius:6px;background:var(--bg);border:1px solid var(--border);font-family:var(--font-mono);font-size:12px;">
                    <span>D: <strong>${esc(eff.effectiveD)}</strong></span>
                    <span>Unsaved: <strong>${fmt(a.unsavedTotal)}</strong></span>
                  </div>`}
              <div class="stage-note">${esc(fnpSubtitle)}</div>
            </div>
          </div>
        </div>
      `;
    }).join('') + renderChargeOddsCardHTML();

    const chModSel = container.querySelector('#selChargeOddsMod');
    if (chModSel) chModSel.addEventListener('change', () => { state.chargeOddsMod = parseInt(chModSel.value, 10) || 0; renderD6ProbStrips(); });
    const chRrBtn = container.querySelector('#btnChargeOddsRr');
    if (chRrBtn) chRrBtn.addEventListener('click', () => { state.chargeOddsReroll = !state.chargeOddsReroll; renderD6ProbStrips(); });
    const ch3dBtn = container.querySelector('#btnChargeOdds3d6');
    if (ch3dBtn) ch3dBtn.addEventListener('click', () => { state.chargeOdds3d6 = !state.chargeOdds3d6; renderD6ProbStrips(); });
  }

  function renderChargeOddsCardHTML() {
    if (!ENGINE || !ENGINE.computeChargeOddsTable) return '';
    const tbl = ENGINE.computeChargeOddsTable({
      modifier: state.chargeOddsMod,
      reroll: state.chargeOddsReroll,
      roll3DropLowest: state.chargeOdds3d6
    });
    return `
      <div class="charge-odds-card">
        <div class="charge-odds-head">
          <div>
            <strong>🎲 2D6 Charge &amp; 9" Deep Strike Odds (Exact Tabletop Math)</strong>
            <span class="charge-odds-sub">Chance to roll ≥ Distance on ${tbl.roll3DropLowest ? '3D6 (drop lowest)' : '2D6'}${tbl.modifier ? ` with ${tbl.modifier > 0 ? `+${tbl.modifier}` : tbl.modifier} Charge mod` : ''}${tbl.reroll ? ' + Re-roll' : ''}.</span>
          </div>
          <div class="charge-odds-ctrls">
            <select id="selChargeOddsMod" class="ff-select" aria-label="Charge Roll Modifier">
              <option value="-1" ${state.chargeOddsMod === -1 ? 'selected' : ''}>−1" Charge</option>
              <option value="0" ${state.chargeOddsMod === 0 ? 'selected' : ''}>+0" (Base)</option>
              <option value="1" ${state.chargeOddsMod === 1 ? 'selected' : ''}>+1" Charge</option>
              <option value="2" ${state.chargeOddsMod === 2 ? 'selected' : ''}>+2" Charge</option>
            </select>
            <button type="button" id="btnChargeOddsRr" class="toggle-chip ${state.chargeOddsReroll ? 'on' : ''}" style="padding:3px 8px;font-size:11px;">
              <span class="dot"></span> 🎲 Charge Re-roll
            </button>
            <button type="button" id="btnChargeOdds3d6" class="toggle-chip ${state.chargeOdds3d6 ? 'on' : ''}" style="padding:3px 8px;font-size:11px;">
              <span class="dot"></span> 3D6 Drop Low
            </button>
          </div>
        </div>
        <div class="charge-odds-grid">
          ${tbl.rows.map((r) => {
            const pctVal = (r.probActive * 100).toFixed(1);
            const cls = r.probActive >= 0.72 ? 'good' : (r.probActive >= 0.45 ? 'mid' : 'hard');
            return `
              <div class="charge-odds-cell ${r.isDeepStrike ? 'is-ds' : ''}" title="${r.distance}&quot; Charge: Base ${(r.probBase * 100).toFixed(1)}% · With Re-roll ${(r.probReroll * 100).toFixed(1)}%">
                <div class="co-dist">${r.distance}"${r.isDeepStrike ? ' <em>DS</em>' : ''}</div>
                <div class="co-pct ${cls}">${pctVal}%</div>
                <div class="co-rr">RR ${(r.probReroll * 100).toFixed(0)}%</div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
  }

  // =========================================================================
  // 9. VISUAL ATTACK FUNNEL + ACCURATE TARGET MODEL SQUAD TRACKER
  // =========================================================================
  function renderFunnelBlock(title, phaseCls, p, slainMean, colorVar) {
    const base = Math.max(1, p.attacks);
    const barW = (v) => `${Math.max(4, Math.min(100, (v / base) * 100)).toFixed(0)}%`;
    return `
      <div style="margin-bottom:8px;">
        <div class="section-subhead" style="margin-top:0;">
          <span><span class="phase-tag ${phaseCls}">${esc(title)}</span></span>
          <span style="font-family:var(--font-mono);font-size:12px;color:${colorVar}">Expected Slain: <strong>${fmt(slainMean)}</strong> models</span>
        </div>
        <div class="funnel-row">
          <div class="funnel-node">
            <div class="funnel-step">Attacks</div>
            <div class="funnel-val">${fmt(p.attacks, 1)}</div>
            <div class="funnel-sub">Attack Dice Pool</div>
            <div class="funnel-bar"><div style="width:100%;background:${colorVar}"></div></div>
          </div>
          <div class="funnel-node">
            <div class="funnel-step">Hits</div>
            <div class="funnel-val">${fmt(p.hits, 1)}</div>
            <div class="funnel-sub">${p.sustainedHits > 0 ? `+${fmt(p.sustainedHits, 1)} Sust · ` : ''}${p.autoWounds > 0 ? `${fmt(p.autoWounds, 1)} Lethal` : `${fmt(p.critHits, 1)} Crits`}</div>
            <div class="funnel-bar"><div style="width:${barW(p.hits)};background:var(--success)"></div></div>
          </div>
          <div class="funnel-node">
            <div class="funnel-step">Wounds</div>
            <div class="funnel-val">${fmt(p.totalWounds, 1)}</div>
            <div class="funnel-sub">${p.devWounds > 0 ? `<span style="color:var(--dev)">${fmt(p.devWounds, 2)} Dev MW</span>` : `${fmt(p.normalWounds, 1)} Normal`}</div>
            <div class="funnel-bar"><div style="width:${barW(p.totalWounds)};background:var(--primary)"></div></div>
          </div>
          <div class="funnel-node">
            <div class="funnel-step">Unsaved</div>
            <div class="funnel-val">${fmt(p.unsavedTotal, 2)}</div>
            <div class="funnel-sub">${p.devWounds > 0 ? `${fmt(p.unsavedNormal, 2)} + ${fmt(p.devWounds, 2)} Dev` : 'Failed Saves'}</div>
            <div class="funnel-bar"><div style="width:${barW(p.unsavedTotal)};background:var(--danger)"></div></div>
          </div>
          <div class="funnel-node">
            <div class="funnel-step">Raw Dmg</div>
            <div class="funnel-val">${fmt(p.rawDamage, 1)}</div>
            <div class="funnel-sub">After FNP &amp; Melta</div>
            <div class="funnel-bar"><div style="width:${barW(p.rawDamage)};background:var(--shoot)"></div></div>
          </div>
          <div class="funnel-node" style="border-color:${colorVar}66">
            <div class="funnel-step">Models Slain</div>
            <div class="funnel-val" style="color:${colorVar}">${fmt(slainMean)}</div>
            <div class="funnel-sub">No-Spillover Model HP</div>
            <div class="funnel-bar"><div style="width:100%;background:${colorVar}"></div></div>
          </div>
        </div>
      </div>
    `;
  }

  function renderTargetSquadAndFunnel() {
    const sim = state.simResults;
    if (!sim) return;
    const funnelEl = document.getElementById('attackFunnel');
    let funnelHtml = '';

    if (state.mode === 'shooting' || state.mode === 'shoot-wipe' || state.mode === 'both' || state.mode === 'duel' || state.mode === 'shoot-duel') {
      funnelHtml += renderFunnelBlock(
        (state.mode === 'both' || state.mode === 'duel')
          ? 'Phase 1 · Shooting Sequence'
          : (state.mode === 'shoot-wipe' ? 'Shooting Sequence (Per Volley)' : 'Shooting Sequence'),
        'shoot',
        sim.pipeline.shooting,
        sim.summary.meanShootSlain,
        'var(--shoot)'
      );
    }
    if (state.mode === 'both' || state.mode === 'duel') {
      funnelHtml += `
        <div class="carryover-bridge">
          <div>
            <strong>⚡ Live Phase Carry-Over:</strong>
            Avg <strong>${fmt(sim.startModels - sim.summary.meanShootSlain, 1)} / ${sim.startModels}</strong> target models survive Shooting into Melee
            ${sim.useChargeCheck ? ` · 2D6 Charge (${sim.chargeTarget}+): <strong>${pct(sim.chargeSuccessProb)}</strong>` : ''}
          </div>
          <span style="font-size:11.5px;color:var(--muted);">[CLEAVE X] dynamically recalculates per trial from surviving models!</span>
        </div>
      `;
    }
    if (state.mode === 'fighting' || state.mode === 'both' || state.mode === 'duel' || state.mode === 'melee-duel') {
      funnelHtml += renderFunnelBlock(
        (state.mode === 'both' || state.mode === 'duel') ? 'Phase 2 · Fight Sequence' : 'Fight Sequence',
        'fight',
        sim.pipeline.fighting,
        sim.summary.meanFightSlain,
        'var(--fight)'
      );
    }
    funnelEl.innerHTML = funnelHtml;

    // Sync view tabs
    document.querySelectorAll('#squadViewToggle .tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === state.squadView);
      if (btn.dataset.view === 'rolled') btn.textContent = isMultiRoundMode(state.mode) ? 'Sample Volley' : 'Last Arena Roll';
    });

    // Build model status tokens (either Expected Average OR Last Live Roll)
    let statuses = [];
    const maxW = sim.startW;
    if (state.squadView === 'rolled' && state.lastRoll) {
      statuses = state.lastRoll.modelStatuses;
    } else if (sim.attachedBreakdown && sim.attachedBreakdown.hasAttached) {
      const bg = sim.attachedBreakdown.bodyguard;
      const bgSlain = Math.min(bg.startModels, Math.round(bg.meanSlain));
      const bgRemHpTotal = Math.max(0, Math.round(bg.meanRemHp));
      const bgWoundedRem = bgSlain < bg.startModels ? (bgRemHpTotal - Math.max(0, bg.startModels - bgSlain - 1) * maxW) : 0;
      for (let i = 0; i < bg.startModels; i++) {
        if (i < bgSlain) {
          statuses.push({ index: i + 1, status: 'slain-shooting', hp: 0, maxHp: maxW, isLeader: false });
        } else if (i === bgSlain && maxW > 1 && bgWoundedRem > 0 && bgWoundedRem < maxW) {
          statuses.push({ index: i + 1, status: 'wounded', hp: bgWoundedRem, maxHp: maxW, isLeader: false });
        } else {
          statuses.push({ index: i + 1, status: 'intact', hp: maxW, maxHp: maxW, isLeader: false });
        }
      }
      let nextIdx = bg.startModels + 1;
      for (const ch of sim.attachedBreakdown.characters) {
        const remHp = Math.max(0, Math.min(ch.maxW, Math.round(ch.meanRemHp)));
        const st = remHp <= 0 ? 'slain-shooting' : (remHp < ch.maxW ? 'wounded' : 'intact');
        statuses.push({
          index: nextIdx++,
          status: st,
          hp: remHp,
          maxHp: ch.maxW,
          isLeader: true,
          isSupport: Boolean(ch.isSupport),
          charName: ch.name
        });
      }
    } else {
      const shootSlainRound = Math.round(sim.summary.meanShootSlain);
      const totalSlainRound = Math.min(sim.startModels, Math.round(sim.summary.meanSlain));
      const leftoverDmg = Math.max(0, Math.round(sim.summary.meanDmg - totalSlainRound * maxW));
      for (let i = 0; i < sim.startModels; i++) {
        if (i < shootSlainRound) {
          statuses.push({ index: i + 1, status: 'slain-shooting', hp: 0, maxHp: maxW });
        } else if (i < totalSlainRound) {
          statuses.push({ index: i + 1, status: 'slain-fighting', hp: 0, maxHp: maxW });
        } else if (i === totalSlainRound && leftoverDmg > 0 && maxW > 1) {
          const rem = Math.max(1, maxW - leftoverDmg);
          statuses.push({ index: i + 1, status: 'wounded', hp: rem, maxHp: maxW });
        } else {
          statuses.push({ index: i + 1, status: 'intact', hp: maxW, maxHp: maxW });
        }
      }
    }

    const aliveCount = statuses.filter((m) => m.status === 'intact' || m.status === 'wounded').length;
    const badgeEl = document.getElementById('squadStatusBadge');
    let unitStateLabel = `${aliveCount}/${sim.startModels} Surviving`;
    let unitStateColor = 'var(--success)';
    if (aliveCount === 0) {
      unitStateLabel = '☠ UNIT WIPED!';
      unitStateColor = 'var(--danger)';
    } else if (sim.startModels === 1 ? statuses[0].hp < maxW / 2 : aliveCount < sim.startModels / 2) {
      unitStateLabel += ' · ⚠ BELOW HALF-STRENGTH (Battle-Shock!)';
      unitStateColor = 'var(--warning)';
    }
    badgeEl.innerHTML = `<span style="color:${unitStateColor};font-weight:800;">${unitStateLabel}</span>`;
    document.getElementById('squadGridTitle').textContent =
      `${state.defender.name} — ${state.squadView === 'rolled' ? 'Last Live Roll Outcome' : 'Expected Average Outcome'}`;

    const gridEl = document.getElementById('targetSquadGrid');
    const defChars = (Array.isArray(state.defender.attachedLeaders) && state.defender.attachedLeaders.length)
      ? state.defender.attachedLeaders
      : (state.defender.attachedLeader ? [state.defender.attachedLeader] : []);
    let leaderTokenCursor = 0;
    gridEl.innerHTML = statuses.map((m) => {
      const pipCount = Math.min(m.maxHp, 12);
      let pipsHtml = '';
      if (m.maxHp <= 12) {
        for (let w = 0; w < m.maxHp; w++) {
          const filled = w < m.hp;
          const low = filled && m.hp <= Math.ceil(m.maxHp / 2) && m.hp < m.maxHp;
          pipsHtml += `<span class="hp-pip ${filled ? 'filled' : ''} ${low ? 'low' : ''}"></span>`;
        }
      } else {
        // High-wound monster/vehicle (e.g. Knight 22W, Ghaz 16W): proportional bar
        const wPct = Math.round((m.hp / m.maxHp) * 100);
        pipsHtml = `<div style="width:100%;height:7px;border-radius:4px;background:var(--border);overflow:hidden;">
          <div style="width:${wPct}%;height:100%;background:${wPct <= 50 ? 'var(--warning)' : 'var(--success)'};"></div>
        </div>`;
      }

      const ldrObj = m.isLeader ? (defChars[leaderTokenCursor++] || defChars[0] || null) : null;
      const isSupTok = Boolean(ldrObj && (ldrObj.isSupport || ldrObj.role === 'support'));
      const tokPrefix = ldrObj ? `${isSupTok ? '✚' : '👑'} ${ldrObj.name.slice(0, 12)}` : `#${m.index}`;
      const tokModelKey = ldrObj ? ldrObj.modelKey : state.defender.modelKey;
      const tokPhoto = ldrObj ? ldrObj.customPhotoUrl : state.defender.customPhotoUrl;

      let lbl = `${tokPrefix} · ${m.hp}/${m.maxHp}W`;
      let lblCls = '';
      if (m.status === 'slain-shooting') { lbl = `${tokPrefix} · SHOT`; lblCls = 'slain'; }
      else if (m.status === 'slain-fighting') { lbl = `${tokPrefix} · SLAIN`; lblCls = 'slain'; }
      else if (m.status === 'wounded') { lbl = `${tokPrefix} · ${m.hp}/${m.maxHp}W`; lblCls = 'wounded'; }

      return `<div class="model-token tok-${m.status} ${ldrObj ? (isSupTok ? 'tok-support' : 'tok-leader') : ''}">
        ${MODELS.renderUnitModelSVG(tokModelKey, { status: m.status, facing: 'left', customPhotoUrl: tokPhoto })}
        <div class="hp-pips">${pipsHtml}</div>
        <div class="tok-label ${lblCls}">${esc(lbl)}</div>
      </div>`;
    }).join('');
  }

  // =========================================================================
  // 10. HIGH-DPI CANVAS PROBABILITY DISTRIBUTION CHART (PMF + CDF + ROLL PIN)
  // =========================================================================
  function getCssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#94a3b8';
  }

  function renderChart() {
    document.querySelectorAll('#chartMetricTabs .tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.metric === state.chartMetric);
    });

    const sim = state.simResults;
    const canvas = document.getElementById('probChartCanvas');
    if (!canvas || !sim) return;

    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    const rect = canvas.parentElement.getBoundingClientRect();
    const W = Math.max(300, Math.floor(rect.width));
    const H = Math.max(240, Math.floor(rect.height));
    canvas.width = W * dpr;
    canvas.height = H * dpr;

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    const fg = getCssVar('--fg');
    const muted = getCssVar('--muted');
    const border = getCssVar('--border');
    const primary = getCssVar('--primary');
    const shootCol = getCssVar('--shoot');
    const fightCol = getCssVar('--fight');
    const successCol = getCssVar('--success');

    const pad = { top: 28, right: 44, bottom: 40, left: 46 };
    const plotW = W - pad.left - pad.right;
    const plotH = H - pad.top - pad.bottom;

    // Select series based on chartMetric
    let pmf = sim.distributions.slain.pmf;
    let cdf = sim.distributions.slain.cdfAtLeast;
    let meanVal = sim.summary.meanSlain;
    let rolledPin = state.lastRoll ? state.lastRoll.totalSlain : null;
    let xTitle = 'Models Slain';
    let barColor = primary;
    let secondaryPmf = null;

    if (state.chartMetric === 'damage') {
      pmf = sim.distributions.damage.pmf;
      cdf = sim.distributions.damage.cdfAtLeast;
      meanVal = sim.summary.meanDmg;
      rolledPin = state.lastRoll ? state.lastRoll.totalDmg : null;
      xTitle = 'Total Wounds Inflicted';
      barColor = shootCol;
    } else if (state.chartMetric === 'phases') {
      pmf = sim.distributions.shootSlain.pmf;
      secondaryPmf = sim.distributions.fightSlain.pmf;
      cdf = sim.distributions.slain.cdfAtLeast;
      meanVal = sim.summary.meanSlain;
      rolledPin = state.lastRoll ? state.lastRoll.totalSlain : null;
      xTitle = 'Models Slain (Blue: Shooting · Rose: Fighting · Gold Line: Combined P ≥ k)';
      barColor = shootCol;
    }

    // Trim long near-zero tail on high-HP units so bars remain crisp & readable
    let maxIdx = pmf.length - 1;
    while (maxIdx > 10 && pmf[maxIdx] < 0.0008 && (!secondaryPmf || secondaryPmf[maxIdx] < 0.0008)) {
      maxIdx--;
    }
    const nBins = maxIdx + 1;
    let maxPmf = 0.05;
    for (let i = 0; i < nBins; i++) {
      if (pmf[i] > maxPmf) maxPmf = pmf[i];
      if (secondaryPmf && secondaryPmf[i] > maxPmf) maxPmf = secondaryPmf[i];
    }
    const yMax = Math.min(1, Math.ceil((maxPmf * 1.18) * 20) / 20);

    // Gridlines (Left Y-axis = Exact PMF %, Right Y-axis = Cumulative P >= k %)
    ctx.font = '12px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const frac = g / 4;
      const y = pad.top + plotH * (1 - frac);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(pad.left + plotW, y);
      ctx.stroke();

      ctx.fillStyle = muted;
      ctx.textAlign = 'right';
      ctx.fillText(`${Math.round(yMax * frac * 100)}%`, pad.left - 6, y + 4);

      ctx.textAlign = 'left';
      ctx.fillText(`${Math.round(frac * 100)}%`, pad.left + plotW + 6, y + 4);
    }

    const stepX = plotW / nBins;
    const barW = Math.max(3, Math.min(34, stepX * (secondaryPmf ? 0.38 : 0.68)));

    // Bars
    for (let i = 0; i < nBins; i++) {
      const cx = pad.left + (i + 0.5) * stepX;
      const h1 = (pmf[i] / yMax) * plotH;
      const y1 = pad.top + plotH - h1;

      if (secondaryPmf) {
        const h2 = (secondaryPmf[i] / yMax) * plotH;
        const y2 = pad.top + plotH - h2;
        ctx.fillStyle = shootCol + 'cc';
        ctx.fillRect(cx - barW - 1, y1, barW, h1);
        ctx.fillStyle = fightCol + 'cc';
        ctx.fillRect(cx + 1, y2, barW, h2);
      } else {
        const isRolled = rolledPin === i;
        ctx.fillStyle = isRolled ? successCol : (barColor + 'bb');
        ctx.beginPath();
        const r = Math.min(4, barW / 2);
        const bx = cx - barW / 2;
        ctx.roundRect ? ctx.roundRect(bx, y1, barW, h1, [r, r, 0, 0]) : ctx.rect(bx, y1, barW, h1);
        ctx.fill();
        if (isRolled) {
          ctx.strokeStyle = fg;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
      }

      // X-axis labels (avoid crowding)
      const labelStep = nBins > 22 ? Math.ceil(nBins / 12) : (nBins > 13 ? 2 : 1);
      if (i % labelStep === 0 || i === nBins - 1) {
        ctx.fillStyle = rolledPin === i ? successCol : muted;
        ctx.textAlign = 'center';
        ctx.fillText(String(i), cx, pad.top + plotH + 17);
      }
    }

    // Cumulative P(>= k) Curve
    ctx.beginPath();
    ctx.strokeStyle = primary;
    ctx.lineWidth = 2.4;
    for (let i = 0; i < nBins; i++) {
      const cx = pad.left + (i + 0.5) * stepX;
      const cy = pad.top + plotH * (1 - (cdf[i] || 0));
      if (i === 0) ctx.moveTo(cx, cy);
      else ctx.lineTo(cx, cy);
    }
    ctx.stroke();

    // CDF dots
    if (nBins <= 25) {
      ctx.fillStyle = primary;
      for (let i = 0; i < nBins; i++) {
        const cx = pad.left + (i + 0.5) * stepX;
        const cy = pad.top + plotH * (1 - (cdf[i] || 0));
        ctx.beginPath();
        ctx.arc(cx, cy, 3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Vertical Mean Marker
    const meanX = pad.left + (Math.min(nBins - 0.5, meanVal) + 0.5) * stepX;
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = fg;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(meanX, pad.top);
    ctx.lineTo(meanX, pad.top + plotH);
    ctx.stroke();
    ctx.restore();
    ctx.fillStyle = fg;
    ctx.textAlign = 'center';
    ctx.fillText(`Avg ${fmt(meanVal, 1)}`, Math.max(pad.left + 32, Math.min(W - pad.right - 32, meanX)), pad.top - 9);

    // Rolled Pin Marker
    if (rolledPin !== null && rolledPin < nBins) {
      const rx = pad.left + (rolledPin + 0.5) * stepX;
      ctx.fillStyle = successCol;
      ctx.beginPath();
      ctx.arc(rx, pad.top + 6, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.textAlign = 'left';
      ctx.fillText(`🎲 ${rolledPin}`, Math.min(W - pad.right - 36, rx + 7), pad.top + 10);
    }

    // X-axis caption
    ctx.fillStyle = muted;
    ctx.textAlign = 'center';
    ctx.fillText(xTitle, pad.left + plotW / 2, H - 6);

    // Save chart geometry for hover tooltip
    state.chartMeta = { pad, plotW, plotH, nBins, stepX, pmf, cdf, secondaryPmf };

    // Threshold quick pills
    const threshEl = document.getElementById('thresholdPills');
    const unitLbl = state.chartMetric === 'damage' ? 'W' : 'models';
    const d = state.chartMetric === 'damage' ? sim.distributions.damage : sim.distributions.slain;
    const pAtLeast = (k) => (k < d.cdfAtLeast.length ? pct(d.cdfAtLeast[k]) : '0.0%');
    const maxK = state.chartMetric === 'damage' ? sim.maxTotalHp : sim.startModels;
    const halfK = Math.ceil(maxK / 2);

    threshEl.innerHTML = `
      <div class="thresh-pill">≥ 1 ${unitLbl}: <strong>${pAtLeast(1)}</strong></div>
      <div class="thresh-pill">≥ ${halfK} (Half+): <strong>${pAtLeast(halfK)}</strong></div>
      <div class="thresh-pill">All ${maxK} (Wipe): <strong>${pAtLeast(maxK)}</strong></div>
      <div class="thresh-pill" style="border-color:var(--primary)55;">Gold Line: <strong>P(≥ k) Cumulative</strong></div>
      <div class="thresh-pill" style="border-color:var(--success)55;">Green Pin: <strong>Last Live Roll</strong></div>
    `;
  }

  // Interactive chart tooltip hover & mobile touch scrubbing
  function bindChartTooltip() {
    const canvas = document.getElementById('probChartCanvas');
    const tip = document.getElementById('chartTooltip');
    const showAtClientX = (clientX) => {
      const m = state.chartMeta;
      if (!m) return;
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const idx = Math.floor((x - m.pad.left) / m.stepX);
      if (idx < 0 || idx >= m.nBins) {
        tip.style.display = 'none';
        return;
      }
      const lbl = state.chartMetric === 'damage' ? `${idx} Wounds` : `${idx} Models Slain`;
      tip.innerHTML = `
        <div style="font-weight:800;margin-bottom:4px;color:var(--primary);">${lbl}</div>
        <div>Exact P(= ${idx}): <strong>${pct(m.pmf[idx] || 0)}</strong></div>
        ${m.secondaryPmf ? `<div>Fight P(= ${idx}): <strong>${pct(m.secondaryPmf[idx] || 0)}</strong></div>` : ''}
        <div>At Least P(≥ ${idx}): <strong style="color:var(--success)">${pct(m.cdf[idx] || 0)}</strong></div>
      `;
      tip.style.display = 'block';
      const left = Math.min(rect.width - 170, Math.max(8, x + 12));
      tip.style.left = `${left}px`;
      tip.style.top = '12px';
    };
    canvas.addEventListener('mousemove', (e) => showAtClientX(e.clientX));
    canvas.addEventListener('mouseleave', () => { tip.style.display = 'none'; });
    canvas.addEventListener('touchstart', (e) => {
      if (e.touches && e.touches[0]) showAtClientX(e.touches[0].clientX);
    }, { passive: true });
    canvas.addEventListener('touchmove', (e) => {
      if (e.touches && e.touches[0]) showAtClientX(e.touches[0].clientX);
    }, { passive: true });
    canvas.addEventListener('touchend', () => {
      setTimeout(() => { tip.style.display = 'none'; }, 1800);
    }, { passive: true });
  }

  // =========================================================================
  // 11. LIVE PHYSICAL VISUAL D6 DICE TRAY + ROLL LUCK PROBABILITY BANNER
  // =========================================================================
  function renderRolledDieChip(d, kind) {
    if (d.torrent) {
      return `<span class="die-chip die-success"><span class="die-tag">AUTO</span></span>`;
    }
    if (d.noSave) {
      return `<span class="die-chip die-unsaved"><span class="die-tag">NO SV</span></span>`;
    }
    let cls = 'die-fail';
    let pipCol = 'var(--muted)';
    if (kind === 'save' || kind === 'fnp') {
      if (d.outcome === 'saved' || d.ignored) { cls = 'die-saved'; pipCol = 'var(--info)'; }
      else { cls = 'die-unsaved'; pipCol = 'var(--danger)'; }
    } else if (kind === 'hazard') {
      if (d.fail || d.outcome === 'fail') { cls = 'die-unsaved'; pipCol = 'var(--danger)'; }
      else { cls = 'die-success'; pipCol = 'var(--success)'; }
    } else {
      if (d.outcome === 'dev') { cls = 'die-dev'; pipCol = 'var(--dev)'; }
      else if (d.outcome === 'crit') { cls = 'die-crit'; pipCol = 'var(--primary)'; }
      else if (d.outcome === 'success') { cls = 'die-success'; pipCol = 'var(--success)'; }
    }
    const tags = (d.badges || []).filter((b) => b !== 'REROLL').map((b) => `<span class="die-tag">${esc(b)}</span>`).join('');
    return `<span class="die-chip ${cls}" title="Rolled ${d.face}${d.orig ? ` (re-rolled from ${d.orig})` : ''}">
      ${d.orig ? `<span class="die-orig">${d.orig}</span>→` : ''}
      ${renderDieSVG(d.face, pipCol)}
      ${tags}
    </span>`;
  }

  function renderWeaponRollLog(entry, phaseLabel, phaseCls) {
    const { eff, res } = entry;
    const d = res.dice;
    const cap = 48; // keep DOM snappy for huge horde 60-dice volleys
    const renderPool = (arr, kind) => {
      const shown = arr.slice(0, cap).map((x) => renderRolledDieChip(x, kind)).join('');
      const extra = arr.length > cap ? `<span style="font-size:11px;color:var(--muted);">+${arr.length - cap} more dice</span>` : '';
      return shown + extra;
    };

    const hitActualRate = res.attacks > 0 ? res.totalHits / res.attacks : 0;
    const hitExpRate = eff.hitProbs.pSuccess + (eff.sustainedExpr ? eff.hitProbs.pCrit * ENGINE.avgDiceExpr(eff.sustainedExpr) : 0);

    return `
      <div class="dice-tray-group">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;">
          <div>
            <span class="phase-tag ${phaseCls}">${phaseLabel}</span>
            <strong style="margin-left:4px;">${esc(res.weaponName)}</strong>
          </div>
          <span style="font-family:var(--font-mono);font-size:12px;">
            <strong>${res.modelsSlain}</strong> slain · <strong>${res.damageDealt} W</strong>
          </span>
        </div>

        ${eff.outOfRange ? `
          <div class="dice-stage-row">
            <div class="w-oor-tag">${eff.blockedByEngaged ? '🚫 ' : (eff.blockedByLoneOp ? '👁️ ' : '📏 ')}${esc(eff.outOfRangeReason)}</div>
          </div>
        ` : `
        <div class="dice-stage-row">
          <div class="dice-stage-label">
            <span>Hits: <strong>${res.totalHits}</strong> / ${res.attacks} Attacks ${res.autoWounds ? `(${res.autoWounds} Lethal)` : ''}${res.sustainedBonus ? ` (+${res.sustainedBonus} Sust)` : ''}${res.pointBlankSelfMw ? ` · <span style="color:var(--danger);">💥 ${res.pointBlankSelfMw} Self MW</span>` : ''}</span>
            <span style="font-family:var(--font-mono);">${pct(hitActualRate, 0)} vs ${pct(hitExpRate, 0)} exp</span>
          </div>
          <div class="rolled-dice-flex">${renderPool(d.hitDice, 'hit')}</div>
        </div>
        `}

        ${d.woundDice.length ? `
          <div class="dice-stage-row">
            <div class="dice-stage-label">
              <span>Wounds: <strong>${res.normalWounds + res.devWounds}</strong>${res.devWounds ? ` (<span style="color:var(--dev)">${res.devWounds} Devastating MW</span>)` : ''}</span>
              <span style="font-family:var(--font-mono);">Need ${eff.baseWoundNeeded}+</span>
            </div>
            <div class="rolled-dice-flex">${renderPool(d.woundDice, 'wound')}</div>
          </div>
        ` : ''}

        ${d.saveDice.length ? `
          <div class="dice-stage-row">
            <div class="dice-stage-label">
              <span>Saves Failed: <strong style="color:var(--danger)">${res.unsavedNormal}</strong> / ${d.saveDice.length}</span>
              <span style="font-family:var(--font-mono);">${eff.bestSaveNeeded >= 7 ? 'No Save' : `${eff.bestSaveNeeded}+${eff.usingInvuln ? ' Inv' : ''}`}</span>
            </div>
            <div class="rolled-dice-flex">${renderPool(d.saveDice, 'save')}</div>
          </div>
        ` : ''}

        ${d.damageDice.length ? `
          <div class="dice-stage-row">
            <div class="dice-stage-label">
              <span>Damage Rolls (${d.damageDice.length} unsaved hits → ${res.damageDealt} W applied)</span>
            </div>
            <div class="rolled-dice-flex">
              ${d.damageDice.slice(0, cap).map((dm) => `
                <span class="die-chip ${dm.isDev ? 'die-dev' : 'die-unsaved'}">
                  ${dm.origRaw ? `<span class="die-orig">${dm.origRaw}</span>→` : ''}
                  ${dm.resolved}W${dm.isDev ? '<span class="die-tag">DEV</span>' : ''}${dm.melta ? '<span class="die-tag">MELTA</span>' : ''}
                </span>
              `).join('')}
            </div>
          </div>
        ` : ''}

        ${d.fnpLog.length ? (() => {
          const logFnpVal = eff.effFnpNormal || eff.effFnpDev || eff.effDef.fnp;
          const logFnpScope = !eff.effDef.fnp && eff.isPsychic && eff.effDef.fnpPsychic
            ? ' vs Psychic'
            : (!eff.effDef.fnp && eff.effDef.fnpMortal ? ' vs MW' : '');
          return `
          <div class="dice-stage-row">
            <div class="dice-stage-label">
              <span>Feel No Pain (${logFnpVal}+${logFnpScope}): Ignored ${d.fnpLog.filter((x) => x.ignored).length} / ${d.fnpLog.length}</span>
            </div>
            <div class="rolled-dice-flex">${renderPool(d.fnpLog, 'fnp')}</div>
          </div>
        `;
        })() : ''}

        ${d.hazardDice.length ? `
          <div class="dice-stage-row">
            <div class="dice-stage-label">
              <span style="color:var(--danger)">⚠ 11th Ed Hazard Test (Fail 1–2): <strong>${res.hazardFails}</strong> failed</span>
            </div>
            <div class="rolled-dice-flex">${renderPool(d.hazardDice, 'hazard')}</div>
          </div>
        ` : ''}
      </div>
    `;
  }

  function renderTimelineRollEvents(events) {
    return events.map((event) => {
      const phaseLabel = { shooting: 'SHOOT', fighting: 'FIGHT', charge: 'CHARGE' }[event.phase] || event.phase;
      return `<div class="dice-tray-group">
        <div class="dice-stage-label">
          <strong>${esc(phaseLabel)} · ${esc(event.weaponName)}</strong>
          <span>${event.modelsSlain} slain · ${event.damageDealt} W</span>
        </div>
        ${event.modifiers?.length ? `<div class="dice-stage-label">${esc(event.modifiers.join(' · '))}</div>` : ''}
        ${event.steps.map((step) => {
          const dice = step.dice || [];
          const shown = step.totalDice > dice.length ? `${dice.length} of ${step.totalDice} shown` : '';
          const outcome = step.summary || (step.failed != null ? `${step.failed} failed`
            : (step.ignored != null ? `${step.ignored} ignored` : (step.passed != null ? `${step.passed} passed` : '')));
          return `<div class="dice-stage-row">
            <div class="dice-stage-label"><span>${esc(step.label)}</span>
              <span>${esc([outcome, shown].filter(Boolean).join(' · '))}</span>
            </div>
            <div class="rolled-dice-flex">${dice.map((die) => typeof die.displayVal === 'number'
              ? `<span class="die-chip ${die.outcome === 'dev' ? 'die-dev' : 'die-unsaved'}">${die.displayVal}${step.kind === 'damage' ? ' W' : ''}
                  ${(die.badges || []).map((tag) => `<span class="die-tag">${esc(tag)}</span>`).join('')}</span>`
              : renderRolledDieChip(die, step.kind)).join('')}</div>
          </div>`;
        }).join('')}
      </div>`;
    }).join('');
  }

  function renderLiveDiceTray() {
    const r = state.lastRoll;
    const container = document.getElementById('liveDiceTray');
    const sample = isMultiRoundMode(state.mode);
    document.getElementById('liveDiceTrayTitle').textContent = sample ? 'Sample Volley (Unit A)' : 'Latest Arena Roll';
    if (!r) {
      container.innerHTML = `<div class="empty-note">Click <strong>🎲 Roll Live Dice</strong> to simulate physical D6 dice and see your roll luck probability.</div>`;
      return;
    }

    const lk = r.luck;
    const unitWord = lk.metric === 'damage' ? 'Wounds' : 'Models Slain';

    let html = `
      <div class="luck-banner luck-${lk.luckColor}">
        <div>
          <div style="font-size:14px;font-weight:900;">
            ${r.totalSlain} Slain · ${r.totalDmg} Wounds — <span style="color:var(--primary)">${esc(lk.luckTier)}</span>
          </div>
          <div style="font-size:12px;color:var(--muted);">
            Expected: <strong>${fmt(lk.expectedVal)} ${unitWord}</strong> ·
            Estimated P(= ${lk.rolledVal}): <strong>${pct(lk.exactProb)}</strong> ·
            P(≥ ${lk.rolledVal}): <strong>${pct(lk.probAtLeast)}</strong>
          </div>
        </div>
        <div style="font-family:var(--font-mono);font-size:12px;text-align:right;">
          ${state.mode === 'both'
            ? `<span style="color:var(--shoot)">Shoot: ${r.shootSlain}</span> · <span style="color:var(--fight)">Fight: ${r.fightSlain}</span>`
            : `Surviving: <strong>${r.survivingModels}</strong>`}
        </div>
      </div>
    `;

    if (r.events) {
      container.innerHTML = html + (r.events.length
        ? renderTimelineRollEvents(r.events)
        : '<p class="empty-note">No attacks were rolled.</p>');
      return;
    }
    if (sample) html = '<p class="empty-note">This volley is rolled separately from the multi-round Arena battle.</p>' + html;

    if (r.shootingLogs.length) {
      html += r.shootingLogs.map((e) => renderWeaponRollLog(e, 'SHOOT', 'shoot')).join('');
    }

    if (r.chargeRoll) {
      const c = r.chargeRoll;
      html += `
        <div class="dice-tray-group" style="border-color:${c.succeeded ? 'var(--success)' : 'var(--danger)'}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong>⚡ 2D6 Charge Roll (Need ${c.target}+)</strong>
            <span style="font-weight:800;color:${c.succeeded ? 'var(--success)' : 'var(--danger)'}">
              Rolled ${c.finalTotal} — ${c.succeeded ? 'CHARGE SUCCEEDED!' : 'CHARGE FAILED (No Melee)'}
            </span>
          </div>
          <div class="rolled-dice-flex" style="margin-top:6px;">
            <span class="die-chip ${c.rerolled ? 'die-fail' : (c.succeeded ? 'die-success' : 'die-unsaved')}">
              ${renderDieSVG(c.d1, 'currentColor')} ${renderDieSVG(c.d2, 'currentColor')} = ${c.origTotal}
            </span>
            ${c.rerolled ? `
              <span>→ CP RR →</span>
              <span class="die-chip ${c.succeeded ? 'die-success' : 'die-unsaved'}">
                ${renderDieSVG(c.rerolled.d1, 'currentColor')} ${renderDieSVG(c.rerolled.d2, 'currentColor')} = ${c.rerolled.total}
              </span>
            ` : ''}
          </div>
        </div>
      `;
    }

    if (r.fightingLogs.length) {
      html += r.fightingLogs.map((e) => renderWeaponRollLog(e, 'MELEE', 'fight')).join('');
    } else if (state.mode === 'both' && r.survivingAfterShoot === 0) {
      html += `<div class="empty-note" style="padding:10px;border-color:var(--success);">Target unit was completely wiped in Shooting — Fight Phase skipped!</div>`;
    }

    container.innerHTML = html;
  }

  // =========================================================================
  // 12. INLINE LIVE DATASHEET EDITOR MODAL
  // =========================================================================
  function openModal(id) {
    if (tourActive) stopNewcomerTour(false);
    document.getElementById(id).classList.add('open');
  }
  function closeModal(id) {
    document.getElementById(id).classList.remove('open');
  }

  function openDatasheetEditor(side) {
    state.editingSide = side;
    // Always edit the clean base catalog datasheet (never bake attached Leader weapons/name into the catalog!)
    const baseId = side === 'attacker' ? state.attackerId : state.defenderId;
    state.editorDraft = deepClone(getCatalogUnit(baseId));
    const hasLdr = side === 'attacker' ? Boolean(state.attackerLeaderId) : Boolean(state.defenderLeaderId);
    document.getElementById('editorModalTitle').textContent =
      `Edit ${side === 'attacker' ? 'Attacker' : 'Defender'} Datasheet — ${state.editorDraft.name}${hasLdr ? ' (Base Unit)' : ''}`;
    renderEditorBody();
    openModal('editorModal');
  }

  function renderEditorBody() {
    const d = state.editorDraft;
    const modelKeys = Object.keys(MODELS.MODEL_CATALOG).sort((a, b) =>
      String((MODELS.MODEL_CATALOG[a] && MODELS.MODEL_CATALOG[a].label) || a)
        .localeCompare(String((MODELS.MODEL_CATALOG[b] && MODELS.MODEL_CATALOG[b].label) || b))
    );
    const factionList = Object.keys(DATA.FACTION_META).sort();
    const abKeys = Object.keys(RULES.WEAPON_ABILITIES);

    const html = `
      <div style="display:flex;gap:14px;align-items:center;margin-bottom:14px;flex-wrap:wrap;">
        <div class="model-stage" id="editorModelPreview">
          ${MODELS.renderUnitModelSVG(d.modelKey, { customPhotoUrl: d.customPhotoUrl })}
          <span class="model-base-tag">${esc(d.baseSize || '32mm')}</span>
        </div>
        <div style="flex:1;min-width:240px;">
          <div class="editor-grid" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr));">
            <div class="editor-field">
              <label>Unit Name</label>
              <input type="text" id="edName" value="${esc(d.name)}" />
            </div>
            <div class="editor-field">
              <label>Faction</label>
              <select id="edFaction">
                ${factionList.map((f) => `<option value="${esc(f)}" ${d.faction === f ? 'selected' : ''}>${esc(f)}</option>`).join('')}
              </select>
            </div>
            <div class="editor-field">
              <label>Visual Model Art <span id="edModelCount" style="font-weight:600;opacity:0.75;">(${modelKeys.length})</span></label>
              <input type="search" id="edModelSearch" placeholder="🔍 Search ${modelKeys.length} sprites…" autocomplete="off" style="margin-bottom:5px;font-size:12px;padding:4px 8px;" />
              <select id="edModelKey">
                ${modelKeys.map((k) => `<option value="${esc(k)}" ${d.modelKey === k ? 'selected' : ''}>${esc(MODELS.MODEL_CATALOG[k].label)}</option>`).join('')}
              </select>
            </div>
            <div class="editor-field">
              <label>Base Size</label>
              <input type="text" id="edBaseSize" value="${esc(d.baseSize || '32mm')}" />
            </div>
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-top:4px;">
            <label class="btn btn-sm" style="cursor:pointer;">
              📷 Upload Painted Model Photo (PNG/WebP)
              <input type="file" id="fileModelPhoto" accept="image/*" style="display:none;" />
            </label>
            ${d.customPhotoUrl ? `<button type="button" class="btn btn-sm" id="btnClearPhoto" style="color:var(--danger);">✕ Use Official HD-2D Sprite</button>` : `<span style="font-size:11.5px;color:var(--muted);">Optional: drop your own miniature photo for the Arena</span>`}
          </div>
        </div>
      </div>

      <div class="section-subhead"><span>Unit Characteristics (Live Official Statline)</span></div>
      <div class="editor-grid">
        <div class="editor-field"><label>M</label><input type="text" id="edM" value="${esc(d.stats.M)}" /></div>
        <div class="editor-field"><label>T</label><input type="number" id="edT" min="1" max="20" value="${d.stats.T}" /></div>
        <div class="editor-field"><label>Sv (+)</label><input type="number" id="edSv" min="2" max="7" value="${d.stats.Sv}" /></div>
        <div class="editor-field"><label>Inv (+)</label><input type="number" id="edInv" min="2" max="6" value="${d.stats.Inv || ''}" placeholder="None" /></div>
        <div class="editor-field"><label>W</label><input type="number" id="edW" min="1" max="50" value="${d.stats.W}" /></div>
        <div class="editor-field"><label>Ld</label><input type="text" id="edLd" value="${esc(d.stats.Ld)}" /></div>
        <div class="editor-field"><label>OC</label><input type="number" id="edOC" min="0" max="20" value="${d.stats.OC}" /></div>
        <div class="editor-field"><label>Default Models</label><input type="number" id="edModels" min="1" max="30" value="${d.models}" /></div>
      </div>

      <div class="editor-field" style="margin-bottom:14px;">
        <label>Keywords (Comma-Separated)</label>
        <input type="text" id="edKeywords" value="${esc((d.keywords || []).join(', '))}" />
      </div>

      <div class="section-subhead">
        <span>Weapon Profiles (${d.weapons.length})</span>
        <div style="display:flex;gap:6px;">
          <button type="button" class="btn btn-sm" id="btnAddShootWeapon">+ Add Ranged Weapon</button>
          <button type="button" class="btn btn-sm" id="btnAddMeleeWeapon">+ Add Melee Weapon</button>
        </div>
      </div>

      <div id="edWeaponsList">
        ${d.weapons.map((w, idx) => `
          <div class="weapon-edit-card" data-w-idx="${idx}">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px;">
              <span class="phase-tag ${w.phase === 'shooting' ? 'shoot' : 'fight'}">${w.phase === 'shooting' ? 'RANGED' : 'MELEE'}</span>
              <input type="text" data-wf="name" value="${esc(w.name)}" style="flex:1;font-weight:700;" />
              <button type="button" class="btn btn-sm" data-w-del="${idx}" style="color:var(--danger)">🗑 Remove</button>
            </div>
            <div class="editor-grid" style="grid-template-columns:repeat(auto-fit,minmax(76px,1fr));margin-bottom:8px;">
              <div class="editor-field"><label>Range</label><input type="text" data-wf="range" value="${esc(w.range)}" /></div>
              <div class="editor-field"><label>Attacks (A)</label><input type="text" data-wf="A" value="${esc(w.A)}" placeholder="e.g. 2 or D6+3" /></div>
              <div class="editor-field"><label>BS/WS</label><input type="number" data-wf="skill" min="2" max="6" value="${w.skill || ''}" placeholder="N/A" /></div>
              <div class="editor-field"><label>S</label><input type="number" data-wf="S" min="1" max="24" value="${w.S}" /></div>
              <div class="editor-field"><label>AP</label><input type="number" data-wf="AP" min="-6" max="0" value="${w.AP}" /></div>
              <div class="editor-field"><label>Damage (D)</label><input type="text" data-wf="D" value="${esc(w.D)}" placeholder="e.g. 2 or D6+1" /></div>
              <div class="editor-field"><label>Qty</label><input type="number" data-wf="count" min="0" max="30" value="${w.count}" /></div>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center;">
              <span style="font-size:11px;font-weight:800;color:var(--muted);">Abilities:</span>
              ${(w.abilities || []).map((ab, aIdx) => `
                <span class="ab-pill active" style="display:inline-flex;align-items:center;gap:4px;">
                  [${esc(formatAbilityLabel(ab))}]
                  <button type="button" data-ab-rm="${idx}:${aIdx}" style="border:none;background:none;color:inherit;cursor:pointer;padding:0;font-weight:900;">×</button>
                </span>
              `).join('')}
              <select data-ab-add="${idx}" style="font-size:11.5px;padding:3px 6px;">
                <option value="">+ Add 11th Ed Ability…</option>
                ${abKeys.map((k) => `<option value="${esc(k)}">${esc(RULES.WEAPON_ABILITIES[k].label)}</option>`).join('')}
              </select>
            </div>
          </div>
        `).join('')}
      </div>
    `;

    const body = document.getElementById('editorModalBody');
    body.innerHTML = html;

    // Live sync form fields into state.editorDraft
    const syncTopFields = () => {
      d.name = body.querySelector('#edName').value.trim() || d.name;
      d.faction = body.querySelector('#edFaction').value;
      d.modelKey = body.querySelector('#edModelKey').value;
      d.baseSize = body.querySelector('#edBaseSize').value.trim() || '32mm';
      d.stats.M = body.querySelector('#edM').value.trim() || '6"';
      d.stats.T = Math.max(1, parseInt(body.querySelector('#edT').value, 10) || 4);
      d.stats.Sv = Math.max(2, Math.min(7, parseInt(body.querySelector('#edSv').value, 10) || 4));
      const invVal = body.querySelector('#edInv').value.trim();
      d.stats.Inv = invVal ? Math.max(2, Math.min(6, parseInt(invVal, 10))) : null;
      d.stats.W = Math.max(1, parseInt(body.querySelector('#edW').value, 10) || 1);
      d.stats.Ld = body.querySelector('#edLd').value.trim() || '6+';
      d.stats.OC = Math.max(0, parseInt(body.querySelector('#edOC').value, 10) || 1);
      d.models = Math.max(1, parseInt(body.querySelector('#edModels').value, 10) || 1);
      d.keywords = body.querySelector('#edKeywords').value.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
    };

    body.querySelector('#edModelKey').addEventListener('change', (e) => {
      d.modelKey = e.target.value;
      const catMeta = MODELS.MODEL_CATALOG[d.modelKey];
      if (catMeta && catMeta.heightMm) d.heightMm = catMeta.heightMm;
      body.querySelector('#editorModelPreview').innerHTML =
        `${MODELS.renderUnitModelSVG(d.modelKey, { customPhotoUrl: d.customPhotoUrl })}<span class="model-base-tag">${esc(d.baseSize)}</span>`;
    });

    const modelSearchEl = body.querySelector('#edModelSearch');
    if (modelSearchEl) {
      modelSearchEl.addEventListener('input', () => {
        const q = modelSearchEl.value.trim().toLowerCase();
        const selEl = body.querySelector('#edModelKey');
        const cntEl = body.querySelector('#edModelCount');
        const filtered = q
          ? modelKeys.filter((k) => {
              const lbl = String((MODELS.MODEL_CATALOG[k] && MODELS.MODEL_CATALOG[k].label) || k).toLowerCase();
              return lbl.includes(q) || k.includes(q);
            })
          : modelKeys;
        const shown = filtered.includes(d.modelKey) ? filtered : [d.modelKey, ...filtered];
        selEl.innerHTML = shown.map((k) => `<option value="${esc(k)}" ${d.modelKey === k ? 'selected' : ''}>${esc((MODELS.MODEL_CATALOG[k] && MODELS.MODEL_CATALOG[k].label) || k)}</option>`).join('');
        if (cntEl) cntEl.textContent = q ? `(${filtered.length}/${modelKeys.length})` : `(${modelKeys.length})`;
      });
    }

    const compressImageFileToDataUrl = (file, cb) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 320;
          const sc = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.width * sc));
          c.height = Math.max(1, Math.round(img.height * sc));
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, c.width, c.height);
          try { cb(c.toDataURL('image/webp', 0.86)); }
          catch { cb(c.toDataURL('image/jpeg', 0.85)); }
        };
        img.onerror = () => cb(reader.result);
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    };

    const filePhoto = body.querySelector('#fileModelPhoto');
    if (filePhoto) {
      filePhoto.addEventListener('change', (e) => {
        const f = e.target.files[0];
        if (!f) return;
        compressImageFileToDataUrl(f, (dataUrl) => {
          d.customPhotoUrl = dataUrl;
          if (MODELS && MODELS.setCustomPhoto) MODELS.setCustomPhoto(d.id, dataUrl);
          renderEditorBody();
        });
      });
    }
    const btnClearPhoto = body.querySelector('#btnClearPhoto');
    if (btnClearPhoto) {
      btnClearPhoto.addEventListener('click', () => {
        delete d.customPhotoUrl;
        if (MODELS && MODELS.clearCustomPhoto) MODELS.clearCustomPhoto(d.id);
        renderEditorBody();
      });
    }

    const syncWeaponCards = () => {
      body.querySelectorAll('.weapon-edit-card').forEach((card) => {
        const idx = Number(card.dataset.wIdx);
        const w = d.weapons[idx];
        if (!w) return;
        w.name = card.querySelector('[data-wf="name"]').value.trim() || w.name;
        w.range = card.querySelector('[data-wf="range"]').value.trim() || (w.phase === 'shooting' ? '24"' : 'Melee');
        w.A = card.querySelector('[data-wf="A"]').value.trim().toUpperCase() || '1';
        const sk = card.querySelector('[data-wf="skill"]').value.trim();
        w.skill = sk ? Math.max(2, Math.min(6, parseInt(sk, 10))) : null;
        w.S = Math.max(1, parseInt(card.querySelector('[data-wf="S"]').value, 10) || 4);
        w.AP = Math.min(0, parseInt(card.querySelector('[data-wf="AP"]').value, 10) || 0);
        w.D = card.querySelector('[data-wf="D"]').value.trim().toUpperCase() || '1';
        w.count = Math.max(0, parseInt(card.querySelector('[data-wf="count"]').value, 10) || 1);
      });
    };

    body.querySelector('#btnAddShootWeapon').addEventListener('click', () => {
      syncTopFields(); syncWeaponCards();
      d.weapons.push({
        id: 'w-' + Date.now(), name: 'New Ranged Weapon', phase: 'shooting', range: '24"',
        A: '2', skill: 3, S: 5, AP: -1, D: '1', count: d.models, active: true, abilities: []
      });
      renderEditorBody();
    });

    body.querySelector('#btnAddMeleeWeapon').addEventListener('click', () => {
      syncTopFields(); syncWeaponCards();
      d.weapons.push({
        id: 'w-' + Date.now(), name: 'New Melee Weapon', phase: 'fighting', range: 'Melee',
        A: '3', skill: 3, S: 5, AP: -1, D: '1', count: d.models, active: true, abilities: []
      });
      renderEditorBody();
    });

    body.querySelectorAll('[data-w-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncTopFields(); syncWeaponCards();
        d.weapons.splice(Number(btn.dataset.wDel), 1);
        renderEditorBody();
      });
    });

    body.querySelectorAll('[data-ab-rm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        syncTopFields(); syncWeaponCards();
        const [wIdx, aIdx] = btn.dataset.abRm.split(':').map(Number);
        d.weapons[wIdx].abilities.splice(aIdx, 1);
        renderEditorBody();
      });
    });

    body.querySelectorAll('[data-ab-add]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        const abId = e.target.value;
        if (!abId) return;
        syncTopFields(); syncWeaponCards();
        const wIdx = Number(sel.dataset.abAdd);
        const obj = { id: abId };
        if (['BLAST', 'CLEAVE', 'RAPID FIRE', 'MELTA', 'SUSTAINED HITS'].includes(abId)) {
          const val = window.prompt(`Enter value X for [${abId} X] (e.g. 1, 2, D3):`, '1');
          if (val === null) { e.target.value = ''; return; }
          obj.value = /^\d+$/.test(val.trim()) ? Number(val.trim()) : val.trim().toUpperCase();
        } else if (abId === 'ANTI') {
          const kw = window.prompt('Enter Target Keyword (e.g. INFANTRY, VEHICLE, MONSTER):', 'VEHICLE');
          if (!kw) { e.target.value = ''; return; }
          const y = window.prompt(`Enter Critical Wound roll Y+ for [ANTI-${kw.toUpperCase()} Y+] (e.g. 4):`, '4');
          obj.keyword = kw.trim().toUpperCase();
          obj.value = Math.max(2, Math.min(6, parseInt(y, 10) || 4));
        }
        d.weapons[wIdx].abilities.push(obj);
        renderEditorBody();
      });
    });

    // Save hook stored for modal button
    state._syncEditorDraft = () => { syncTopFields(); syncWeaponCards(); };
  }

  function saveEditorChanges() {
    if (!state.editorDraft || !state._syncEditorDraft) return;
    state._syncEditorDraft();
    const d = state.editorDraft;
    d.isCustomUpdated = true;
    d.lastUpdated = new Date().toISOString().slice(0, 10);
    d.editionTag = 'Live Updated Profile';

    const idx = state.catalog.findIndex((u) => u.id === d.id);
    if (idx >= 0) state.catalog[idx] = deepClone(d);
    else state.catalog.push(deepClone(d));

    // Synchronize BOTH sides if the edited unit is selected on Attacker and/or Defender, preserving Attached Leaders, Support & Enhancements!
    if (state.attackerId === d.id) {
      const prevLdrA = state.attackerLeaderId;
      const prevSupA = state.attackerSupportId;
      const prevEnhA = deepClone(state.options.attacker.enhancements || []);
      loadAttacker(d.id, true);
      state.options.attacker.enhancements = prevEnhA;
      if (prevLdrA || prevSupA) attachAttackerLeader(prevLdrA, prevSupA);
    }
    if (state.defenderId === d.id) {
      const prevLdrB = state.defenderLeaderId;
      const prevSupB = state.defenderSupportId;
      const prevEnhB = deepClone(state.options.defender.enhancements || []);
      loadDefender(d.id, true);
      state.options.defender.enhancements = prevEnhB;
      state.options.defender.woundedFirstModelHp = d.stats.W;
      if (prevLdrB || prevSupB) attachDefenderLeader(prevLdrB, prevSupB);
    }

    saveCustomOverrides();
    closeModal('editorModal');
    recomputeAndRender(true);
    showToast(`✓ Saved & synced live datasheet: ${d.name}`);
  }

  function resetEditedUnitToOfficial() {
    if (!state.editorDraft) return;
    const orig = DATA.OFFICIAL_DATASHEETS.find((u) => u.id === state.editorDraft.id);
    if (!orig) {
      showToast('This is a custom unit without an official baseline.');
      return;
    }
    const fresh = deepClone(orig);
    const idx = state.catalog.findIndex((u) => u.id === fresh.id);
    if (idx >= 0) state.catalog[idx] = fresh;
    if (state.attackerId === fresh.id) loadAttacker(fresh.id, false);
    if (state.defenderId === fresh.id) loadDefender(fresh.id, false);
    saveCustomOverrides();
    closeModal('editorModal');
    recomputeAndRender(true);
    showToast(`↺ Reset ${fresh.name} to Official 11th Ed Baseline`);
  }

  // =========================================================================
  // 13. DATASHEET MANAGER & LIVE JSON PROFILE UPDATER MODAL
  // =========================================================================
  function openManagerModal() {
    const customCount = state.catalog.filter((u) => u.isCustomUpdated).length;
    const loadedDate = (LIVE_ERRATA && LIVE_ERRATA.WAHAPEDIA_DATE) || (DATA && DATA.ROSTER_LAST_UPDATED) || (CODEX && CODEX.LAST_UPDATED) || '2026-12-28';
    const loadedTs = (LIVE_ERRATA && LIVE_ERRATA.WAHAPEDIA_TIMESTAMP) || (DATA && DATA.WAHAPEDIA_TIMESTAMP) || loadedDate;
    const detCount = (CODEX && CODEX.DETACHMENTS && CODEX.DETACHMENTS.length) || 0;
    const stratCount = (CODEX && CODEX.TOTAL_STRATAGEMS) || 0;
    const gwCount = (LIVE_ERRATA && Array.isArray(LIVE_ERRATA.OFFICIAL_DOWNLOADS)) ? LIVE_ERRATA.OFFICIAL_DOWNLOADS.length : 0;
    const gwDate = (LIVE_ERRATA && LIVE_ERRATA.LATEST_GW_DATE) || loadedDate;
    const latestChange = (LIVE_ERRATA && Array.isArray(LIVE_ERRATA.CHANGELOG) && LIVE_ERRATA.CHANGELOG[0]) ? LIVE_ERRATA.CHANGELOG[0].summary : '';
    const body = document.getElementById('managerModalBody');
    body.innerHTML = `
      <div style="margin-bottom:12px;padding:12px;border-radius:9px;background:var(--bg);border:1px solid var(--brass-dim);border-left:3px solid var(--success);">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:5px;">
          <strong style="color:var(--fg);">🟢 Live 11th Ed Rules, GW Errata &amp; Wahapedia Auto-Sync Active</strong>
          <span class="bf-pts-badge" style="background:var(--success-soft);color:var(--success);border:1px solid rgba(34,197,94,0.4);">Synced: ${esc(loadedDate)}</span>
        </div>
        <div style="font-size:12px;color:var(--muted);line-height:1.45;margin-bottom:9px;">
          GitHub Actions automatically checks <strong>Official GW 40k-rules.warhammer-community.com</strong> (Live MFM &amp; Core Rules Errata), <strong>Warhammer Community Downloads API</strong>, &amp; <strong>wahapedia.ru/wh40k11ed</strong> <strong>every 6 hours</strong>, compiles new Balance Dataslates, statline &amp; weapon erratas, MFM points (including progressive copy pricing &amp; Assigned Agents allied costs), detachments (1–3 DP), stratagems, enhancements &amp; leaders, runs all 65 verification suites, and publishes live to phone &amp; desktop.
          <div style="margin-top:4px;font-family:var(--font-mono);font-size:11px;color:var(--fg);">
            Loaded: <strong>${state.catalog.length.toLocaleString()}</strong> units · <strong>${detCount}</strong> detachments · <strong>${stratCount.toLocaleString()}</strong> stratagems · <strong>${gwCount}</strong> GW PDFs · GW MFM <strong>${esc((LIVE_ERRATA && LIVE_ERRATA.MFM_VERSION) || 'v1.7')}</strong> (${esc(gwDate)}) · Stamp: ${esc(loadedTs)}
          </div>
          ${latestChange ? `<div style="margin-top:4px;font-size:11.5px;color:var(--primary);font-weight:700;">📡 Latest Sync Diff: ${esc(latestChange)}</div>` : ''}
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;">
          <button type="button" class="btn btn-sm btn-primary" id="btnCheckWahaUpdate">🔄 Check Live Updates Now</button>
          <button type="button" class="btn btn-sm" id="btnJumpLiveErrata">📡 View Errata Feed &amp; Day-0 Rules</button>
          <a class="btn btn-sm" href="https://github.com/Sil3ntAzn/warhammer-40k-dice-calculator/actions/workflows/sync-wahapedia.yml" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">⚙️ 6-Hourly Auto-Sync Log</a>
          <span id="wahaCheckStatus" style="font-size:11.5px;color:var(--muted);"></span>
        </div>
      </div>

      <div style="margin-bottom:14px;padding:12px;border-radius:9px;background:var(--bg);border:1px solid var(--border);">
        <div style="font-weight:800;margin-bottom:4px;">Ruleset Baseline: ${esc(RULES.RULES_VERSION.edition)} · ${esc(RULES.RULES_VERSION.dataslate)}</div>
        <div style="font-size:12.5px;color:var(--muted);">
          <strong>${state.catalog.length}</strong> datasheets loaded (<strong>${customCount}</strong> locally modified/custom).
          Edit any datasheet inline or import an updated JSON pack below—changes persist in your browser immediately.
        </div>
      </div>

      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
        <button type="button" class="btn btn-primary" id="btnCreateNewUnit">＋ Create Custom Unit</button>
        <button type="button" class="btn" id="btnExportAllJson">⬇ Export All Datasheets (.json)</button>
        <button type="button" class="btn" id="btnCopyCurrentJson">📋 Copy Current Attacker JSON</button>
        <button type="button" class="btn" id="btnResetAllOfficial" style="color:var(--danger)">↺ Reset All to Official 11th Ed</button>
      </div>

      <div class="section-subhead"><span>Import / Sync Updated Datasheet JSON</span></div>
      <p style="font-size:12.5px;color:var(--muted);margin:0 0 8px;">
        Paste a single datasheet JSON object or an array of datasheets (matching IDs will update live profiles in-place; new IDs are added automatically):
      </p>
      <textarea id="txtImportJson" rows="9" style="width:100%;font-family:var(--font-mono);font-size:12px;" placeholder='[{"id": "sm-intercessor-squad", "name": "Intercessor Squad", ...}]'></textarea>
      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px;align-items:center;">
        <button type="button" class="btn btn-primary" id="btnImportJsonApply">📥 Apply &amp; Sync JSON Profiles</button>
        <label class="btn" style="cursor:pointer;">
          📂 Load .json File
          <input type="file" id="fileImportJson" accept=".json,application/json" style="display:none;" />
        </label>
      </div>
    `;

    const btnCheckWaha = body.querySelector('#btnCheckWahaUpdate');
    if (btnCheckWaha) {
      btnCheckWaha.addEventListener('click', () => {
        const statusEl = body.querySelector('#wahaCheckStatus');
        if (statusEl) statusEl.textContent = 'Checking live GW Errata & Wahapedia manifest…';
        checkForWahapediaUpdates(true, statusEl);
      });
    }
    const btnJumpErrata = body.querySelector('#btnJumpLiveErrata');
    if (btnJumpErrata) {
      btnJumpErrata.addEventListener('click', () => {
        closeModal('managerModal');
        openRulesModal(null, { tab: 'live' });
      });
    }

    body.querySelector('#btnCreateNewUnit').addEventListener('click', () => {
      const newUnit = {
        id: 'custom-' + Date.now(),
        name: 'Custom Unit',
        faction: 'Space Marines',
        modelKey: 'intercessor',
        baseSize: '32mm',
        editionTag: 'Custom Unit',
        lastUpdated: new Date().toISOString().slice(0, 10),
        isCustomUpdated: true,
        models: 5,
        stats: { M: '6"', T: 5, Sv: 3, Inv: null, W: 2, Ld: '6+', OC: 2 },
        keywords: ['INFANTRY'],
        abilities: [],
        weapons: [{
          id: 'cw-' + Date.now(), name: 'Custom Rifle', phase: 'shooting', range: '24"',
          A: '2', skill: 3, S: 5, AP: -1, D: '1', count: 5, active: true, abilities: []
        }]
      };
      state.catalog.push(newUnit);
      loadAttacker(newUnit.id, false);
      saveCustomOverrides();
      closeModal('managerModal');
      openDatasheetEditor('attacker');
    });

    body.querySelector('#btnExportAllJson').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state.catalog, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `warhammer-40k-11th-datasheets-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1200);
      showToast('⬇ Exported official + updated datasheets JSON');
    });

    body.querySelector('#btnCopyCurrentJson').addEventListener('click', async () => {
      const jsonStr = JSON.stringify(state.attacker, null, 2);
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(jsonStr);
          showToast(`📋 Copied ${state.attacker.name} JSON to clipboard`);
          return;
        }
        const ta = document.createElement('textarea');
        ta.value = jsonStr;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;opacity:0;left:-9999px;top:0;';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand && document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) {
          showToast(`📋 Copied ${state.attacker.name} JSON to clipboard`);
          return;
        }
      } catch { /* fall through */ }
      body.querySelector('#txtImportJson').value = jsonStr;
      showToast('Placed Attacker JSON in text box below');
    });

    body.querySelector('#btnResetAllOfficial').addEventListener('click', () => {
      if (!window.confirm('Reset all datasheets to the Official 11th Edition (Dec 2026) baseline?')) return;
      try { localStorage.removeItem(STORAGE_KEY); } catch { /* ignore private mode */ }
      state.catalog = loadDatasheetCatalog();
      loadAttacker('sm-intercessor-squad', false);
      loadDefender('ork-boyz', false);
      if (state.armyBuilder && typeof state.armyBuilder.render === 'function') state.armyBuilder.render();
      closeModal('managerModal');
      recomputeAndRender(true);
      showToast('↺ Restored Official 11th Edition Baseline Datasheets');
    });

    const applyJsonText = (text) => {
      try {
        const parsed = JSON.parse(text);
        const list = Array.isArray(parsed) ? parsed : [parsed];
        let count = 0;
        const today = new Date().toISOString().slice(0, 10);
        for (const item of list) {
          if (!item || !item.id || !item.name || !item.stats) continue;
          item.isCustomUpdated = true;
          item.lastUpdated = item.lastUpdated || today;
          const idx = state.catalog.findIndex((u) => u.id === item.id);
          if (idx >= 0) state.catalog[idx] = item;
          else state.catalog.push(item);
          if (state.attackerId === item.id) state.attacker = deepClone(item);
          if (state.defenderId === item.id) loadDefender(item.id, true);
          count++;
        }
        if (count === 0) throw new Error('No valid datasheet objects found (requires id, name, stats).');
        saveCustomOverrides();
        if (state.armyBuilder && typeof state.armyBuilder.render === 'function') state.armyBuilder.render();
        closeModal('managerModal');
        recomputeAndRender(true);
        showToast(`✓ Synced ${count} datasheet profile${count > 1 ? 's' : ''} live!`);
      } catch (err) {
        window.alert('JSON Import Error: ' + err.message);
      }
    };

    body.querySelector('#btnImportJsonApply').addEventListener('click', () => {
      applyJsonText(body.querySelector('#txtImportJson').value);
    });

    body.querySelector('#fileImportJson').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        body.querySelector('#txtImportJson').value = reader.result;
        applyJsonText(reader.result);
      };
      reader.readAsText(file);
    });

    openModal('managerModal');
  }

  // =========================================================================
  // 14. OFFICIAL 11TH EDITION RULES, LIVE GW ERRATA FEED & DAY-0 OVERRIDES
  // =========================================================================
  let errataFaqFaction = 'ALL';
  let errataFaqKind = 'all';

  function renderGwFactionFaqsListHTML(query, selectedFac, kindFilter, opts) {
    const gwFaqs = window.W40K_GW_FAQS || {};
    const byFac = gwFaqs.BY_FACTION || {};
    const q = (query || '').trim().toLowerCase();
    const fac = selectedFac || 'ALL';
    const kind = kindFilter || 'all';
    const maxItems = (opts && opts.maxItems) || (fac === 'ALL' && !q ? 18 : 80);
    const items = [];
    const facNames = fac === 'ALL' ? Object.keys(byFac).sort() : (byFac[fac] ? [fac] : []);
    for (const f of facNames) {
      for (const entry of (byFac[f] || [])) {
        if (kind !== 'all' && entry.kind !== kind) continue;
        if (q && !(`${f} ${entry.book || ''} ${entry.title || ''} ${entry.text || ''} ${entry.version || ''}`).toLowerCase().includes(q)) continue;
        items.push({ faction: f, ...entry });
      }
    }
    if (!items.length) {
      return `<div class="empty-note" style="font-size:12px;">No Official GW Errata or FAQs match ${q ? `"${esc(query.trim())}"` : 'this filter'}.</div>`;
    }
    const shown = items.slice(0, maxItems);
    return `
      <div class="gw-faq-list">
        ${shown.map((it) => `
          <div class="gw-faq-card kind-${it.kind === 'faq' ? 'faq' : 'errata'}">
            <div class="gw-faq-head">
              <div class="gw-faq-badges">
                <span class="gw-faq-kind-pill ${it.kind === 'faq' ? 'is-faq' : 'is-errata'}">${it.kind === 'faq' ? '❓ FAQ' : '📜 ERRATA'}</span>
                <span class="gw-faq-ver-pill">${esc(it.version || gwFaqs.VERSION || 'v1.7')}</span>
                ${fac === 'ALL' ? `<span class="gw-faq-fac-pill">${esc(it.faction)}</span>` : ''}
                ${it.date ? `<span class="gw-faq-date">${esc(it.date)}</span>` : ''}
              </div>
              ${it.url ? `<a class="gw-faq-link" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer" title="Open official GW ruling on warhammer-community.com">GW ↗</a>` : ''}
            </div>
            <div class="gw-faq-title">${esc(it.title)}</div>
            <div class="gw-faq-body">${esc(it.text).replace(/\n/g, '<br>')}</div>
          </div>
        `).join('')}
      </div>
      ${items.length > shown.length ? `<div style="font-size:11.5px;color:var(--muted);margin-top:6px;">Showing ${shown.length} of ${items.length} rulings — pick a specific faction or refine your search to view more.</div>` : ''}
    `;
  }

  function renderLiveErrataTabHTML(query, focusUnitId) {
    const q = (query || '').trim().toLowerCase();
    const le = LIVE_ERRATA || {};
    const gwDocs = Array.isArray(le.OFFICIAL_DOWNLOADS) ? le.OFFICIAL_DOWNLOADS : [];
    const changelog = Array.isArray(le.CHANGELOG) ? le.CHANGELOG : [];
    const wahaDate = le.WAHAPEDIA_DATE || (DATA && DATA.ROSTER_LAST_UPDATED) || '2026-12-28';
    const wahaTs = le.WAHAPEDIA_TIMESTAMP || (DATA && DATA.WAHAPEDIA_TIMESTAMP) || wahaDate;
    const gwDate = le.LATEST_GW_DATE || wahaDate;
    const gwLive = le.GW_LIVE_RULES || {};
    const mfmVer = le.MFM_VERSION || gwLive.version || 'v1.7';
    const gwRulesDate = le.GW_RULES_DATE || gwLive.date || gwDate;
    const progCount = gwLive.progressiveCostsCount || (CODEX && CODEX.PROGRESSIVE_COSTS ? Object.keys(CODEX.PROGRESSIVE_COSTS).length : 0);
    const alliedCount = gwLive.alliedCostsCount || (CODEX && CODEX.ALLIED_COST_TIERS ? Object.keys(CODEX.ALLIED_COST_TIERS).length : 0);
    const gwCoreErrata = Array.isArray(gwLive.coreErrata) ? gwLive.coreErrata : [];
    const gwFacUpdates = gwLive.factionUpdates && typeof gwLive.factionUpdates === 'object' ? gwLive.factionUpdates : {};
    const mdInfo = le.MISSION_DECK || {};
    const metaInfo = window.W40K_META_STATS || {};
    const metaDate = metaInfo.LATEST_EVENT_DATE || metaInfo.LAST_GAME_DATE || 'Synced Daily';
    const priceDate = (PRICES && PRICES.LAST_UPDATED_DATE) || 'Synced Daily';
    const activeRules = (ENGINE && ENGINE.getActiveCoreRuleOverrides) ? ENGINE.getActiveCoreRuleOverrides() : {};
    const defRules = (ENGINE && ENGINE.DEFAULT_CORE_RULE_OVERRIDES) || {};
    const overrideCnt = (ENGINE && ENGINE.countActiveRuleOverrides) ? ENGINE.countActiveRuleOverrides() : 0;
    const focusRec = (focusUnitId && le.UNIT_ERRATA_MAP) ? le.UNIT_ERRATA_MAP[focusUnitId] : null;

    const filteredDocs = gwDocs.filter((d) => !q || (d.title || '').toLowerCase().includes(q) || (d.category || '').toLowerCase().includes(q) || (d.version || '').toLowerCase().includes(q));

    const matchText = (...parts) => !q || parts.some((p) => String(p || '').toLowerCase().includes(q));

    const renderDiffEntry = (entry) => {
      const chips = [];
      if (entry.missionDeckUpdate && matchText(entry.missionDeckUpdate.name, 'mission deck', 'chapter approved')) {
        const md = entry.missionDeckUpdate;
        chips.push(`<a class="errata-chip gw" href="${esc(md.url)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">🃏 ${esc(md.name)} Updated (${md.secondaryCards} cards · ${esc(md.newHash)}) ↗</a>`);
      }
      for (const gd of (entry.gwDocUpdates || []).filter((x) => matchText(x.title, x.newDate)).slice(0, 8)) {
        chips.push(`<a class="errata-chip gw" href="${esc(gd.url)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">📄 ${esc(gd.title)} (${esc(gd.newDate)}) ↗</a>`);
      }
      for (const pc of (entry.pointsChanges || []).filter((x) => matchText(x.name, x.faction, 'points')).slice(0, q ? 30 : 12)) {
        const cls = pc.delta < 0 ? 'buff' : 'nerf';
        const sign = pc.delta > 0 ? `+${pc.delta}` : `${pc.delta}`;
        chips.push(`<span class="errata-chip ${cls}" title="${esc(pc.faction)}">${esc(pc.name)}: ${pc.from}→${pc.to} (${sign} pts)</span>`);
      }
      for (const sc of (entry.statChanges || []).filter((x) => matchText(x.name, x.faction, (x.changes || []).join(' '))).slice(0, q ? 30 : 12)) {
        chips.push(`<span class="errata-chip stat" title="${esc(sc.faction)}">${esc(sc.name)}: ${esc((sc.changes || []).join(', '))}</span>`);
      }
      for (const wc of (entry.weaponChanges || []).filter((x) => matchText(x.name, x.faction, (x.changes || []).join(' '))).slice(0, q ? 30 : 12)) {
        const detail = (wc.changes && wc.changes.length) ? wc.changes.join(' · ') : 'Weapon profile updated';
        chips.push(`<span class="errata-chip stat" title="${esc(wc.faction)}">🔫 ${esc(wc.name)} — ${esc(detail)}</span>`);
      }
      for (const au of (entry.addedUnits || []).filter((x) => matchText(x.name, x.faction)).slice(0, 8)) {
        chips.push(`<span class="errata-chip buff">+ Unit: ${esc(au.name)} (${au.pts} pts)</span>`);
      }
      for (const ad of (entry.addedDetachments || []).filter((x) => matchText(x.name, x.faction)).slice(0, 6)) {
        chips.push(`<span class="errata-chip gw">+ Detachment: ${esc(ad.name)}</span>`);
      }
      for (const us of (entry.updatedStratagems || []).filter((x) => matchText(x.name, x.faction, x.det)).slice(0, q ? 20 : 6)) {
        chips.push(`<span class="errata-chip stat">⚡ Strat: ${esc(us.name)} (${esc(us.faction)})</span>`);
      }
      if (q && !chips.length) return '';
      return `
        <div class="errata-diff-entry">
          <div class="errata-diff-top">
            <strong>📅 ${esc(entry.date || 'Synced')} · ${esc(entry.summary || 'Compendium Verified')}</strong>
            <span style="font-family:var(--font-mono);font-size:10.5px;color:var(--muted);">Stamp: ${esc(entry.wahapediaTimestamp || '')}</span>
          </div>
          ${chips.length ? `<div class="errata-diff-chips">${chips.join('')}</div>` : `<div style="font-size:11.5px;color:var(--muted);">All ${state.catalog.length.toLocaleString()} datasheets, points, weapons, stratagems &amp; official GW PDFs verified against latest upstream release.</div>`}
        </div>
      `;
    };

    const spotlightHtml = focusRec ? `
      <div class="errata-spotlight-card">
        <div class="errata-section-head">
          <strong>📡 Unit Errata Spotlight: ${esc(focusRec.name)} <span style="font-weight:600;color:var(--muted);">(${esc(focusRec.faction)})</span></strong>
          <div style="display:flex;align-items:center;gap:6px;">
            <span class="edition-pill" style="font-size:10px;">Synced ${esc(focusRec.date || wahaDate)}</span>
            <button type="button" class="btn btn-xs" id="btnClearErrataSpotlight" aria-label="Clear Unit Spotlight">✕ Clear</button>
          </div>
        </div>
        <div class="errata-diff-chips">
          ${focusRec.ptsDelta ? `<span class="errata-chip ${focusRec.ptsDelta < 0 ? 'buff' : 'nerf'}">Pts: ${focusRec.ptsFrom}→${focusRec.ptsTo} (${focusRec.ptsDelta > 0 ? `+${focusRec.ptsDelta}` : focusRec.ptsDelta})</span>` : ''}
          ${(focusRec.statChanges || []).map((c) => `<span class="errata-chip stat">📊 ${esc(c)}</span>`).join('')}
          ${(focusRec.weaponChanges || []).map((w) => `<span class="errata-chip stat">🔫 ${esc(w)}</span>`).join('')}
        </div>
      </div>
    ` : '';

    const dialRow = (key, title, hint, options) => {
      const curVal = String(activeRules[key]);
      const isCustom = activeRules[key] !== defRules[key];
      return `
        <div class="errata-dial-card ${isCustom ? 'is-custom' : ''}">
          <label for="errDial-${esc(key)}">
            <span>${esc(title)}</span>
            ${isCustom ? '<span class="edition-pill" style="font-size:9px;">CUSTOM</span>' : '<span style="font-size:10px;color:var(--success);font-weight:750;">11th Official</span>'}
          </label>
          <select id="errDial-${esc(key)}" data-errata-dial="${esc(key)}">
            ${options.map((o) => `<option value="${esc(o.v)}" ${curVal === String(o.v) ? 'selected' : ''}>${esc(o.lbl)}</option>`).join('')}
          </select>
          <div class="errata-dial-hint">${esc(hint)}</div>
        </div>
      `;
    };

    return `
      <div class="errata-live-wrap">
        ${spotlightHtml}
        <div class="errata-status-grid">
          <div class="errata-stat-card accent-gold">
            <span class="errata-stat-label">🟢 Official GW Live Rules</span>
            <span class="errata-stat-val">MFM ${esc(mfmVer)} · ${esc(gwRulesDate)}</span>
            <span class="errata-stat-sub">${gwDocs.length} GW PDFs · ${progCount} progressive-cost &amp; ${alliedCount} allied MFM tables</span>
          </div>
          <div class="errata-stat-card">
            <span class="errata-stat-label">🟢 Wahapedia 11th Ed</span>
            <span class="errata-stat-val">${esc(wahaDate)}</span>
            <span class="errata-stat-sub">${state.catalog.length.toLocaleString()} units (58/58 flagships + 253 Legends) · ${(CODEX && CODEX.DETACHMENTS ? CODEX.DETACHMENTS.length : 0)} dets</span>
          </div>
          <div class="errata-stat-card accent-sky">
            <span class="errata-stat-label">🃏 Mission Deck 26–27</span>
            <span class="errata-stat-val">${mdInfo.secondaryCards || 18} Sec · ${mdInfo.primaryMissions || 25} Prim</span>
            <span class="errata-stat-sub">Hash: ${esc(mdInfo.contentHash || 'verified')} · Auto-monitored</span>
          </div>
          <div class="errata-stat-card accent-sky">
            <span class="errata-stat-label">📊 Meta &amp; 💵 Prices</span>
            <span class="errata-stat-val">${esc(metaDate)}</span>
            <span class="errata-stat-sub">40kstats GT · ThriftHammer (${esc(priceDate)})</span>
          </div>
        </div>

        <div class="errata-action-bar">
          <div style="flex:1;min-width:220px;font-size:12px;color:var(--fg);line-height:1.4;">
            <strong>Auto-Sync Every 6 Hours:</strong> Directly polls <strong>Official GW <code>40k-rules.warhammer-community.com</code> (${esc(mfmVer)})</strong>, <strong>Warhammer Community Downloads API (${gwDocs.length} PDFs)</strong> &amp; <strong>Wahapedia 11th Ed</strong> (<code>${esc(wahaTs)}</code>). Official GW MFM unit points, progressive copy pricing, Assigned Agents allied pricing, statline/weapon erratas, detachments &amp; stratagems deploy live automatically — plus your phone checks silently on reopen.
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
            <button type="button" class="btn btn-sm btn-primary" id="btnRulesCheckLiveNow">🔄 Check Live Updates Now</button>
            <a class="btn btn-sm" href="${esc(gwLive.portalUrl || 'https://40k-rules.warhammer-community.com/')}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">🏛️ GW 40K Rules (${esc(mfmVer)}) ↗</a>
            <a class="btn btn-sm" href="${esc(gwLive.updateLogUrl || 'https://40k-rules.warhammer-community.com/en/update-log')}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">📜 GW Update Log ↗</a>
            <a class="btn btn-sm" href="https://www.warhammer-community.com/en-gb/downloads/warhammer-40000/" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">🌐 GW PDFs ↗</a>
            <button type="button" class="btn btn-sm" id="btnRulesOpenJsonMgr">📦 Custom JSON / Units</button>
          </div>
          <div id="rulesLiveCheckStatus" style="flex:1 1 100%;font-size:11.5px;color:var(--muted);"></div>
        </div>

        ${renderOfflineTournamentPackCardHTML('errata')}

        ${gwCoreErrata.length ? `
          <div class="errata-section-box">
            <div class="errata-section-head">
              <strong>🏛️ Official GW ${esc(mfmVer)} Core Rules &amp; Mission Deck Errata (${esc(gwRulesDate)})</strong>
              <a href="${esc(gwLive.updateLogUrl || 'https://40k-rules.warhammer-community.com/en/update-log')}" target="_blank" rel="noopener noreferrer" style="font-size:11px;color:var(--primary);text-decoration:none;font-weight:700;">Full GW Update Log ↗</a>
            </div>
            <div class="errata-diff-chips">
              ${gwCoreErrata.filter((ce) => matchText(ce.section, ce.title, ce.summary)).slice(0, q ? 16 : 8).map((ce) => `
                <span class="errata-chip gw" title="${esc(ce.summary || ce.title)}"><strong>${esc(ce.section)}:</strong> ${esc(ce.title)}</span>
              `).join('') || `<span style="font-size:11.5px;color:var(--muted);">No GW ${esc(mfmVer)} core errata match "${esc(query.trim())}".</span>`}
            </div>
          </div>
        ` : ''}

        <div class="errata-section-box">
          <div class="errata-section-head">
            <strong>📋 Auto-Detected Errata &amp; Balance Dataslate Diff Log</strong>
            <span style="font-size:11px;color:var(--muted);">${q ? `Filtered by "${esc(query.trim())}"` : 'Tracked automatically across every 6-hourly sync'}</span>
          </div>
          ${(() => {
            const renderedDiffs = changelog.slice(0, 6).map(renderDiffEntry).filter(Boolean).join('');
            return renderedDiffs || `<div style="font-size:12px;color:var(--muted);">${q ? `No recent errata diffs match "${esc(query.trim())}".` : 'No changelog entries recorded yet.'}</div>`;
          })()}
        </div>

        <div class="errata-section-box">
          <div class="errata-section-head">
            <strong>⚡ Day-0 Core Rules Errata Overrides ${overrideCnt > 0 ? `<span class="edition-pill">${overrideCnt} Active</span>` : ''}</strong>
            <button type="button" class="btn btn-xs" id="btnResetErrataDials" ${overrideCnt === 0 ? 'disabled' : ''}>↺ Reset to Official 11th Ed</button>
          </div>
          <div style="font-size:11.8px;color:var(--muted);line-height:1.4;">
            GW just drop a surprise Core Rules Errata or Balance Dataslate mid-tournament? Flip any live Dice Engine rule below immediately (persists in your browser &amp; Full Profile Backup):
          </div>
          <div class="errata-dials-grid">
            ${dialRow('coverMode', 'Benefit of Cover (Sec. 13.08)', 'Official 11th Ed worsens attacker BS by 1. Switch to +1 Save if an errata or narrative event reverts Cover.', [
              { v: 'bs-1', lbl: 'BS -1 (Official 11th Ed)' },
              { v: 'save+1', lbl: '+1 Armour Save (Errata / Legacy)' }
            ])}
            ${dialRow('stealthBlocksIgnoresCover', 'Stealth vs [IGNORES COVER] (Sec. 24.18)', 'Official 11th Ed: [IGNORES COVER] has NO EFFECT against targets with [STEALTH].', [
              { v: 'true', lbl: 'Stealth Blocks Ignores Cover (Official 11th Ed)' },
              { v: 'false', lbl: 'Ignores Cover Bypasses Stealth (Errata)' }
            ])}
            ${dialRow('devWoundsSpillover', '[DEVASTATING WOUNDS] Spillover (Sec. 24.10)', 'Official 11th Ed caps each Devastating Wound at 1 destroyed model (no spillover).', [
              { v: 'false', lbl: 'Max 1 Model — No Spillover (Official 11th Ed)' },
              { v: 'true', lbl: 'Mortal Wounds Spill Over (Errata)' }
            ])}
            ${dialRow('hazardousFailMax', '[HAZARDOUS] Fail Threshold (Sec. 06.03)', 'Official 11th Ed fails Hazard rolls on unmodified 1–2 (33.3%).', [
              { v: '2', lbl: 'Fails on 1–2 (Official 11th Ed)' },
              { v: '1', lbl: 'Fails on 1 Only (Errata / Legacy)' }
            ])}
            ${dialRow('hazardousNonVehMw', '[HAZARDOUS] Infantry Damage (Sec. 06.03)', 'Official 11th Ed deals 1 MW on non-Monster/Vehicle units (3 MW on Monster/Vehicle).', [
              { v: '1', lbl: '1 MW Infantry / 3 MW Mon-Veh (Official 11th Ed)' },
              { v: '3', lbl: '3 MW on All Units (Errata / Legacy)' }
            ])}
            ${dialRow('overwatchHitOn', 'Fire Overwatch Hit Roll', 'Official 11th Ed Fire Overwatch hits only on unmodified 6+ (Torrent still auto-hits).', [
              { v: '6', lbl: 'Unmodified 6+ Only (Official 11th Ed)' },
              { v: '5', lbl: 'Unmodified 5+ (Faction / Errata Override)' }
            ])}
            ${dialRow('indirectUnspottedMin', '[INDIRECT FIRE] Unspotted Hit Floor (Sec. 10.07)', 'Official 11th Ed fails unmodified 1–5 when shooting unspotted indirect (1–3 if Stationary & Spotted).', [
              { v: '6', lbl: 'Unspotted 6+ / Spotted 4+ (Official 11th Ed)' },
              { v: '4', lbl: 'Always 4+ Floor (Errata / Legacy)' }
            ])}
          </div>
        </div>

        ${(() => {
          const gwFaqs = window.W40K_GW_FAQS || {};
          const byFac = gwFaqs.BY_FACTION || {};
          const facList = Object.keys(byFac).sort();
          if (!facList.length && !Object.keys(gwFacUpdates).length) return '';
          const activeList = errataFaqFaction === 'ALL'
            ? facList.flatMap((f) => byFac[f] || [])
            : (byFac[errataFaqFaction] || []);
          const eCnt = activeList.filter((x) => x.kind === 'errata').length;
          const fCnt = activeList.filter((x) => x.kind === 'faq').length;
          const selInfo = errataFaqFaction !== 'ALL' ? gwFacUpdates[errataFaqFaction] : null;
          return `
            <div class="errata-section-box" id="gwOfflineFaqBox">
              <div class="errata-section-head">
                <strong>🏛️ Official GW Faction Rules Updates &amp; FAQs — Offline (${(gwFaqs.TOTAL_ERRATA || 0) + (gwFaqs.TOTAL_FAQS || 0)} Rulings · ${facList.length} Armies)</strong>
                ${selInfo ? `<a href="${esc(selInfo.updatesUrl || selInfo.pointsUrl)}" target="_blank" rel="noopener noreferrer" style="font-size:11px;color:var(--primary);text-decoration:none;font-weight:700;">Open ${esc(errataFaqFaction)} on GW ↗</a>` : `<span style="font-size:11px;color:var(--muted);">Cached offline from 40k-rules.warhammer-community.com (${esc(gwFaqs.VERSION || mfmVer)})</span>`}
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin-bottom:8px;">
                <select id="selErrataFaqFaction" style="min-width:190px;max-width:260px;" aria-label="Filter Official GW FAQs by Faction">
                  <option value="ALL" ${errataFaqFaction === 'ALL' ? 'selected' : ''}>All ${facList.length} Factions (${(gwFaqs.TOTAL_ERRATA || 0) + (gwFaqs.TOTAL_FAQS || 0)})</option>
                  ${facList.map((f) => {
                    const cnt = (byFac[f] || []).length;
                    return `<option value="${esc(f)}" ${errataFaqFaction === f ? 'selected' : ''}>${esc(f)} (${cnt})</option>`;
                  }).join('')}
                </select>
                <div class="bf-pill-group">
                  <button type="button" class="preset-pill ${errataFaqKind === 'all' ? 'active-pill' : ''}" data-errata-faq-kind="all">All (${eCnt + fCnt})</button>
                  <button type="button" class="preset-pill ${errataFaqKind === 'errata' ? 'active-pill' : ''}" data-errata-faq-kind="errata">📜 Errata (${eCnt})</button>
                  <button type="button" class="preset-pill ${errataFaqKind === 'faq' ? 'active-pill' : ''}" data-errata-faq-kind="faq">❓ FAQs (${fCnt})</button>
                </div>
              </div>
              ${renderGwFactionFaqsListHTML(query, errataFaqFaction, errataFaqKind)}
            </div>
          `;
        })()}

        <div class="errata-section-box">
          <div class="errata-section-head">
            <strong>📄 Official Warhammer Community 40K Downloads (${filteredDocs.length} / ${gwDocs.length})</strong>
            <span style="font-size:11px;color:var(--muted);">Direct GW Core Rules, Event Companions, all 21 Faction Packs &amp; Legends PDFs</span>
          </div>
          <div class="errata-docs-grid">
            ${filteredDocs.map((d) => {
              const catCls = d.category === 'core' ? 'cat-core' : (d.category === 'event' ? 'cat-event' : 'cat-faction');
              return `
                <a class="errata-doc-card ${catCls}" href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">
                  <div class="errata-doc-info">
                    <div class="errata-doc-title">${d.category === 'legends' ? '📜 ' : ''}${esc(d.title)}</div>
                    <div class="errata-doc-meta">
                      ${d.version ? `<span class="errata-doc-ver">${esc(d.version)}</span>` : ''}
                      ${esc(d.updated || '')}${d.fileSize ? ` · ${esc(d.fileSize)}` : ''}
                    </div>
                  </div>
                  <span style="font-size:11px;font-weight:800;color:var(--primary);white-space:nowrap;">PDF ↗</span>
                </a>
              `;
            }).join('') || '<div style="font-size:12px;color:var(--muted);">No official GW documents match that filter.</div>'}
          </div>
        </div>
      </div>
    `;
  }

  function openRulesModal(highlightAbilityId, unitRuleInfo) {
    const body = document.getElementById('rulesModalBody');
    const allWeaponAb = Object.values(RULES.WEAPON_ABILITIES);
    const allCoreAb = Object.values(RULES.CORE_UNIT_ABILITIES || {});
    const featuredRule = (unitRuleInfo && unitRuleInfo.tag && RULES.explainUnitRuleTag)
      ? RULES.explainUnitRuleTag(unitRuleInfo.tag, unitRuleInfo.kind || 'core', CODEX)
      : null;

    let focusUnitId = (unitRuleInfo && unitRuleInfo.focusUnitId) || null;

    const renderList = (query, filter) => {
      if (filter === 'live') {
        return renderLiveErrataTabHTML(query, focusUnitId);
      }
      const q = (query || '').trim().toLowerCase();
      if (filter === 'core') {
        const filteredCore = allCoreAb.filter((a) => !q || a.label.toLowerCase().includes(q) || a.description.toLowerCase().includes(q) || (a.beginnerTip || '').toLowerCase().includes(q));
        return filteredCore.map((a) => `
          <div class="rule-card ${a.changedIn11th ? 'changed-11th' : ''}" id="rule-core-${esc(a.id)}" style="${featuredRule && featuredRule.id === a.id ? 'border-color:var(--info);box-shadow:0 0 0 2px rgba(56,189,248,0.28);' : ''}">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
              <strong style="font-size:13px;color:var(--fg);">${esc(a.label)}</strong>
              <span style="font-size:10.5px;font-family:var(--font-mono);color:var(--info);">CORE · Sec. ${esc(a.section)}</span>
            </div>
            <p style="margin:0 0 5px;font-size:12.5px;color:var(--muted);">${esc(a.description)}</p>
            ${a.beginnerTip ? `<div style="font-size:11.5px;color:var(--fg);background:rgba(234,179,8,0.09);border-left:2.5px solid var(--primary);padding:4px 7px;border-radius:4px;margin-bottom:4px;"><strong>💡 Beginner Tip:</strong> ${esc(a.beginnerTip)}</div>` : ''}
            ${a.changedIn11th && a.changeNote ? `<div style="font-size:11.5px;color:var(--primary);font-weight:700;">★ 11th Ed: ${esc(a.changeNote)}</div>` : ''}
          </div>
        `).join('');
      }
      const filtered = allWeaponAb.filter((a) => {
        if (filter === 'changed' && !a.changedIn11th) return false;
        if (filter === 'shooting' && a.phase !== 'shooting' && a.phase !== 'both') return false;
        if (filter === 'fighting' && a.phase !== 'fighting' && a.phase !== 'both') return false;
        if (!q) return true;
        return a.label.toLowerCase().includes(q) || a.description.toLowerCase().includes(q) || (a.changeNote || '').toLowerCase().includes(q);
      });

      return filtered.map((a) => `
        <div class="rule-card ${a.changedIn11th ? 'changed-11th' : ''}" id="rule-item-${esc(a.id)}" style="${a.id === highlightAbilityId ? 'border-color:var(--primary);box-shadow:0 0 0 2px var(--primary-soft);' : ''}">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:4px;">
            <strong style="font-size:13px;color:var(--fg);">[${esc(a.label)}]</strong>
            <span style="font-size:10.5px;font-family:var(--font-mono);color:var(--muted);">Sec. ${esc(a.section)}</span>
          </div>
          <p style="margin:0 0 5px;font-size:12.5px;color:var(--muted);">${esc(a.description)}</p>
          ${a.changedIn11th ? `<div style="font-size:11.5px;color:var(--primary);font-weight:700;">★ 11th Ed: ${esc(a.changeNote)}</div>` : ''}
        </div>
      `).join('');
    };

    const initialFilter = (unitRuleInfo && unitRuleInfo.tab === 'live')
      ? 'live'
      : ((featuredRule && featuredRule.kind === 'core') ? 'core' : 'all');

    body.innerHTML = `
      ${featuredRule ? `
        <div class="w40k-featured-rule-card ${featuredRule.kind === 'core' ? 'core' : 'faction'}">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
            <strong style="font-size:15px;color:var(--fg);">${featuredRule.kind === 'core' ? '📘' : '🏛️'} ${esc(featuredRule.title)}</strong>
            <span class="edition-pill" style="font-size:10px;">${featuredRule.kind === 'core' ? `CORE ABILITY · Sec. ${esc(featuredRule.section)}` : esc(featuredRule.section)}</span>
          </div>
          <div style="font-size:13px;font-weight:700;color:var(--fg);margin-bottom:5px;">${esc(featuredRule.summary)}</div>
          <p style="margin:0 0 8px;font-size:12.5px;color:var(--muted);line-height:1.48;white-space:pre-line;">${esc(featuredRule.description)}</p>
          ${featuredRule.beginnerTip ? `<div style="font-size:12px;color:var(--fg);background:rgba(234,179,8,0.12);border-left:3px solid var(--primary);padding:6px 9px;border-radius:6px;"><strong>💡 Beginner Guide:</strong> ${esc(featuredRule.beginnerTip)}</div>` : ''}
        </div>
      ` : ''}

      <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;justify-content:space-between;margin-bottom:10px;">
        <input type="text" id="inpRuleSearch" placeholder="Search 11th Ed Core, Weapon abilities, or GW Errata PDFs…" style="flex:1;min-width:220px;" />
        <div class="tab-strip" id="ruleFilterTabs">
          <button type="button" class="tab-btn ${initialFilter === 'live' ? 'active' : ''}" data-rf="live">📡 Live Errata</button>
          <button type="button" class="tab-btn ${initialFilter === 'core' ? 'active' : ''}" data-rf="core">Core Unit (${allCoreAb.length})</button>
          <button type="button" class="tab-btn ${initialFilter === 'all' ? 'active' : ''}" data-rf="all">Weapons (${allWeaponAb.length})</button>
          <button type="button" class="tab-btn" data-rf="changed">11th Ed Changes</button>
          <button type="button" class="tab-btn" data-rf="shooting">Shooting</button>
          <button type="button" class="tab-btn" data-rf="fighting">Fighting</button>
        </div>
      </div>

      <div class="${initialFilter === 'live' ? '' : 'rules-grid'}" id="rulesCardsGrid" style="margin-bottom:16px;">${renderList('', initialFilter)}</div>

      <div id="rulesCoreUpdatesSection" ${initialFilter === 'live' ? 'hidden' : ''}>
        <div class="section-subhead" style="margin-top:0;"><span>Key 11th Edition Core Rules Updates (${esc(RULES.RULES_VERSION.dataslate)})</span></div>
        <div class="rules-grid">
          ${RULES.CORE_RULES_11TH.map((c) => `
            <div class="rule-card changed-11th">
              <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;margin-bottom:6px;">
                <strong>${esc(c.title)}</strong>
                <span class="edition-pill" style="font-size:9.5px;">${esc(c.badge)}</span>
              </div>
              <div style="font-size:12px;font-weight:700;margin-bottom:3px;">${esc(c.summary)}</div>
              <div style="font-size:12px;color:var(--muted);">${esc(c.detail)}</div>
            </div>
          `).join('')}
        </div>
      </div>
    `;

    let curFilter = initialFilter;
    const inp = body.querySelector('#inpRuleSearch');
    const grid = body.querySelector('#rulesCardsGrid');
    const coreSec = body.querySelector('#rulesCoreUpdatesSection');

    const bindLiveErrataHandlers = () => {
      if (curFilter !== 'live') return;
      const btnClrSpot = grid.querySelector('#btnClearErrataSpotlight');
      if (btnClrSpot) {
        btnClrSpot.addEventListener('click', () => {
          focusUnitId = null;
          update();
        });
      }
      const btnChk = grid.querySelector('#btnRulesCheckLiveNow');
      if (btnChk) {
        btnChk.addEventListener('click', () => {
          const st = grid.querySelector('#rulesLiveCheckStatus');
          if (st) st.textContent = 'Checking live GW Downloads & Wahapedia manifest…';
          checkForWahapediaUpdates(true, st);
        });
      }
      const selFaqFac = grid.querySelector('#selErrataFaqFaction');
      if (selFaqFac) {
        selFaqFac.addEventListener('change', () => {
          errataFaqFaction = selFaqFac.value || 'ALL';
          update();
        });
      }
      grid.querySelectorAll('[data-errata-faq-kind]').forEach((btn) => {
        btn.addEventListener('click', () => {
          errataFaqKind = btn.dataset.errataFaqKind || 'all';
          update();
        });
      });
      bindOfflineTournamentPackHandlers(grid, 'errata');
      const btnMgr = grid.querySelector('#btnRulesOpenJsonMgr');
      if (btnMgr) {
        btnMgr.addEventListener('click', () => {
          closeModal('rulesModal');
          openManagerModal();
        });
      }
      const btnResetDials = grid.querySelector('#btnResetErrataDials');
      if (btnResetDials) {
        btnResetDials.addEventListener('click', () => {
          saveCoreRuleOverrides({});
          recomputeAndRender(false);
          update();
          showToast('↺ Restored all Core Rules to Official 11th Edition baseline');
        });
      }
      grid.querySelectorAll('[data-errata-dial]').forEach((sel) => {
        sel.addEventListener('change', () => {
          const key = sel.dataset.errataDial;
          const raw = sel.value;
          const defVal = ENGINE && ENGINE.DEFAULT_CORE_RULE_OVERRIDES ? ENGINE.DEFAULT_CORE_RULE_OVERRIDES[key] : undefined;
          let parsed = raw;
          if (typeof defVal === 'boolean') parsed = raw === 'true';
          else if (typeof defVal === 'number') parsed = Number(raw);
          const cur = (ENGINE && ENGINE.getActiveCoreRuleOverrides) ? { ...ENGINE.getActiveCoreRuleOverrides() } : {};
          cur[key] = parsed;
          const customOnly = {};
          for (const k of Object.keys(ENGINE.DEFAULT_CORE_RULE_OVERRIDES || {})) {
            if (cur[k] !== ENGINE.DEFAULT_CORE_RULE_OVERRIDES[k]) customOnly[k] = cur[k];
          }
          saveCoreRuleOverrides(customOnly);
          recomputeAndRender(false);
          update();
          showToast(Object.keys(customOnly).length > 0
            ? `⚡ Live Core Rule updated (${Object.keys(customOnly).length} Day-0 override${Object.keys(customOnly).length > 1 ? 's' : ''} active)`
            : '✓ Back to Official 11th Edition Core Rules');
        });
      });
    };

    const update = () => {
      grid.className = curFilter === 'live' ? '' : 'rules-grid';
      if (coreSec) coreSec.hidden = curFilter === 'live';
      grid.innerHTML = renderList(inp.value, curFilter);
      bindLiveErrataHandlers();
    };
    bindLiveErrataHandlers();

    inp.addEventListener('input', update);
    body.querySelectorAll('#ruleFilterTabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        curFilter = btn.dataset.rf;
        body.querySelectorAll('#ruleFilterTabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        update();
      });
    });

    openModal('rulesModal');
    if (highlightAbilityId) {
      setTimeout(() => {
        const target = document.getElementById(`rule-item-${highlightAbilityId}`);
        if (target) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
    } else if (featuredRule) {
      body.scrollTop = 0;
    }
  }

  // =========================================================================
  // 14B. ENHANCEMENTS PICKER & CUSTOM ENHANCEMENT BUILDER MODAL
  // =========================================================================
  function openEnhancementsModal(side) {
    const unit = side === 'attacker' ? state.attacker : state.defender;
    const equippedList = side === 'attacker' ? state.options.attacker.enhancements : state.options.defender.enhancements;
    const isDuel = isDuelMode(state.mode);
    document.getElementById('enhancementsModalTitle').textContent =
      `Add or Remove Enhancements — ${side === 'attacker' ? 'Unit A' : 'Unit B'}: ${unit.name}`;

    const body = document.getElementById('enhancementsModalBody');
    let activeTab = 'library'; // 'library' | 'custom'
    let filterMode = 'eligible'; // 'eligible' | 'faction' | 'custom'
    let roleFilter = isDuel ? 'all' : 'all'; // 'all' | 'attacker' | 'defender'
    let customRole = side; // 'attacker' | 'defender' | 'both'
    let searchText = '';

    const unitEnhStatus = ENGINE.getUnitEnhancementEligibility(unit, CODEX, state.enhancementCatalog);
    const isEquipped = (id) => equippedList.some((e) => e.id === id);

    const toggleEquip = (enhObj) => {
      const idx = equippedList.findIndex((e) => e.id === enhObj.id);
      if (idx >= 0) {
        equippedList.splice(idx, 1);
        showToast(`Removed ${enhObj.name}`);
      } else {
        const chk = ENGINE.canUnitTakeEnhancement(unit, enhObj, CODEX);
        if (!chk.eligible) {
          showToast(`🚫 ${unit.name} cannot take ${enhObj.name}: ${chk.reason}`);
          return;
        }
        // Enforce Official 11th Ed Core Rules: Max 1 Character Enhancement per eligible Character bearer!
        if (ENGINE.validateUnitEnhancements) {
          const capChk = ENGINE.validateUnitEnhancements(unit, [...equippedList, enhObj], CODEX);
          if (!capChk.valid) {
            if (!chk.isUpgrade && equippedList.length === 1 && capChk.maxCharBearers === 1) {
              const prevName = equippedList[0].name;
              equippedList.splice(0, 1, deepClone(enhObj));
              showToast(`🔄 Replaced ★ ${prevName} → ★ ${enhObj.name} (Official 40K Rule: max 1 Enhancement per Character)`);
            } else {
              showToast(`🚫 ${capChk.issues[0]}`);
              return;
            }
          } else {
            equippedList.push(deepClone(enhObj));
            const assigned = capChk.assignments.find((a) => a.enh.id === enhObj.id);
            showToast(`Equipped ★ ${enhObj.name}${assigned && assigned.bearerName ? ` on ${assigned.bearerName}` : ''}`);
          }
        } else {
          equippedList.push(deepClone(enhObj));
          showToast(`Equipped ★ ${enhObj.name}${chk.bearerName ? ` on ${chk.bearerName}` : ''}`);
        }
      }
      if (side === 'defender') state.options.defender.woundedFirstModelHp = null;
      recomputeAndRender(false);
      renderModal();
    };

    const renderModal = () => {
      const smChapters = new Set(['Blood Angels', 'Dark Angels', 'Space Wolves', 'Black Templars', 'Deathwatch']);
      const matchingCatalog = state.enhancementCatalog.filter((en) => {
        const eRole = en.role || 'both';
        if (roleFilter === 'attacker' && eRole !== 'attacker' && eRole !== 'both') return false;
        if (roleFilter === 'defender' && eRole !== 'defender' && eRole !== 'both') return false;
        const chk = ENGINE.canUnitTakeEnhancement(unit, en, CODEX);
        if (filterMode === 'eligible' && !chk.eligible) return false;
        if (filterMode === 'faction') {
          const sameFac = en.faction === unit.faction || en.faction === 'Universal'
            || (smChapters.has(unit.faction) && en.faction === 'Space Marines');
          if (!sameFac) return false;
        }
        if (filterMode === 'universal' && en.faction !== 'Universal') return false;
        if (filterMode === 'custom' && !en.isCustom) return false;
        if (searchText) {
          const q = searchText.toLowerCase();
          return en.name.toLowerCase().includes(q) ||
            (en.faction || '').toLowerCase().includes(q) ||
            (en.detachment || '').toLowerCase().includes(q) ||
            (en.summary || '').toLowerCase().includes(q) ||
            (en.description || '').toLowerCase().includes(q);
        }
        return true;
      });
      // Sort: 1) Eligible first, 2) Active Detachment first, 3) Live Dice Combat Effect first, 4) Matching side role first, 5) Name
      const sideOpts = side === 'attacker' ? state.options.attacker : state.options.defender;
      const activeDetObj = sideOpts && sideOpts.detachmentId
        ? ((CODEX && CODEX.DETACHMENTS) || []).find((d) => d.id === sideOpts.detachmentId)
        : null;
      const activeDetNameLc = activeDetObj ? String(activeDetObj.name || '').toLowerCase() : '';
      matchingCatalog.sort((a, b) => {
        const ea = ENGINE.canUnitTakeEnhancement(unit, a, CODEX).eligible ? 0 : 1;
        const eb = ENGINE.canUnitTakeEnhancement(unit, b, CODEX).eligible ? 0 : 1;
        if (ea !== eb) return ea - eb;
        if (activeDetNameLc) {
          const da = String(a.detachment || '').toLowerCase() === activeDetNameLc ? 0 : 1;
          const db = String(b.detachment || '').toLowerCase() === activeDetNameLc ? 0 : 1;
          if (da !== db) return da - db;
        }
        const fa = hasCombatEffect(a) ? 0 : 1;
        const fb = hasCombatEffect(b) ? 0 : 1;
        if (fa !== fb) return fa - fb;
        if (!isDuel) {
          const ra = (a.role === side || a.role === 'both') ? 0 : 1;
          const rb = (b.role === side || b.role === 'both') ? 0 : 1;
          if (ra !== rb) return ra - rb;
        }
        return a.name.localeCompare(b.name);
      });
      const shownCatalog = matchingCatalog.slice(0, 90);
      const liveFxCount = matchingCatalog.filter((en) => hasCombatEffect(en)).length;

      const enhValidation = ENGINE.validateUnitEnhancements ? ENGINE.validateUnitEnhancements(unit, equippedList, CODEX) : { valid: true, issues: [], maxCharBearers: unitEnhStatus.charBearerNames.length, assignments: [] };
      const capText = unitEnhStatus.charBearerNames.length
        ? `Max ${unitEnhStatus.charBearerNames.length} Character Enhancement${unitEnhStatus.charBearerNames.length > 1 ? 's' : ''} (1 per Character: ${unitEnhStatus.charBearerNames.join(', ')})`
        : (unitEnhStatus.upgradeCount > 0 ? 'Eligible for 11th Ed Unit Upgrades' : '0 Character bearers');

      body.innerHTML = `
        <div class="enh-elig-banner ${unitEnhStatus.canTakeAny ? 'ok' : 'blocked'}">
          <strong>${unitEnhStatus.canTakeAny ? '✓ Official 11th Ed Enhancement Rules:' : '🚫 Not Eligible for Standard Enhancements:'}</strong>
          <span>${esc(unitEnhStatus.reason)} · <strong>${esc(capText)}</strong></span>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
          <div class="tab-strip">
            <button type="button" class="tab-btn ${activeTab === 'library' ? 'active' : ''}" data-enh-tab="library">
              ★ Official &amp; Saved (${unitEnhStatus.eligibleCount} Eligible)
            </button>
            <button type="button" class="tab-btn ${activeTab === 'custom' ? 'active' : ''}" data-enh-tab="custom" ${unitEnhStatus.charBearerNames.length ? '' : 'disabled title="Only non-Epic Hero Characters can take custom Enhancements"'}>
              ＋ Create Custom Enhancement
            </button>
          </div>
          <span style="font-size:12px;color:var(--muted);">
            Currently equipped: <strong style="color:var(--both)">${equippedList.length}</strong> · Live dice effects: <strong style="color:var(--success)">${liveFxCount}</strong>
          </span>
        </div>

        ${equippedList.length ? `
          <div class="enh-bar" style="padding:8px 10px;background:var(--bg);border:1px solid var(--border);border-radius:8px;margin-bottom:12px;">
            <span style="font-size:11px;font-weight:800;color:var(--muted);text-transform:uppercase;">Equipped:</span>
            ${equippedList.map((en) => `
              <span class="enh-chip ${hasCombatEffect(en) ? 'has-fx' : ''}">
                <span>★ ${esc(en.name)}</span>
                <span style="font-size:11px;color:var(--primary);font-weight:700;">(${esc(en.summary)})</span>
                <button type="button" class="enh-rm" data-modal-rm-enh="${esc(en.id)}">×</button>
              </span>
            `).join('')}
          </div>
        ` : ''}

        ${activeTab === 'library' ? `
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px;">
            <input type="text" id="inpEnhSearch" value="${esc(searchText)}" placeholder="Search enhancements (e.g. Fire Discipline, Artificer, Memento, FNP, Stealth)…" style="flex:1;min-width:200px;" />
            <div class="tab-strip">
              <button type="button" class="tab-btn ${filterMode === 'eligible' ? 'active' : ''}" data-enh-filter="eligible">✓ Eligible (${unitEnhStatus.eligibleCount})</button>
              <button type="button" class="tab-btn ${filterMode === 'faction' ? 'active' : ''}" data-enh-filter="faction">${esc(unit.faction)} (All)</button>
              <button type="button" class="tab-btn ${filterMode === 'custom' ? 'active' : ''}" data-enh-filter="custom">Custom</button>
            </div>
            <div class="tab-strip">
              <button type="button" class="tab-btn ${roleFilter === 'all' ? 'active' : ''}" data-enh-role="all">All Roles</button>
              <button type="button" class="tab-btn ${roleFilter === 'attacker' ? 'active' : ''}" data-enh-role="attacker">⚔️ Offensive</button>
              <button type="button" class="tab-btn ${roleFilter === 'defender' ? 'active' : ''}" data-enh-role="defender">🛡️ Defensive</button>
            </div>
          </div>

          ${matchingCatalog.length ? `
            ${matchingCatalog.length > shownCatalog.length ? `<div style="font-size:11.5px;color:var(--muted);margin-bottom:8px;">Showing first ${shownCatalog.length} of ${matchingCatalog.length} enhancements — type in search to narrow down.</div>` : ''}
            <div class="rules-grid">
              ${shownCatalog.map((en) => {
                const eq = isEquipped(en.id);
                const chk = ENGINE.canUnitTakeEnhancement(unit, en, CODEX);
                const who = ENGINE.getEnhancementWhoCanTake ? ENGINE.getEnhancementWhoCanTake(en, CODEX, state.catalog) : null;
                const willSwap = !eq && chk.eligible && !chk.isUpgrade && equippedList.length === 1 && enhValidation.maxCharBearers === 1;
                const slotFull = !eq && chk.eligible && !willSwap && ENGINE.validateUnitEnhancements && !ENGINE.validateUnitEnhancements(unit, [...equippedList, en], CODEX).valid;
                const hasFx = hasCombatEffect(en);
                const roleBadge = en.role === 'defender' ? '🛡️ DEF' : (en.role === 'attacker' ? '⚔️ OFF' : '⚔️🛡️ BOTH');
                return `
                  <div class="enh-card ${eq ? 'equipped' : ''} ${!chk.eligible && !eq ? 'ineligible' : ''} ${hasFx ? 'has-live-fx' : ''}">
                    <div>
                      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px;margin-bottom:4px;">
                        <strong style="font-size:13px;">${esc(en.name)}</strong>
                        <span class="edition-pill" style="font-size:10px;">${en.pts ? en.pts + ' pts' : 'Custom'}</span>
                      </div>
                      <div style="font-size:11px;color:var(--muted);margin-bottom:4px;">
                        ${roleBadge} · ${esc(en.faction)} · ${esc(en.detachment || 'Detachment')} · ${esc((en.phase || 'both').toUpperCase())}
                        ${activeDetNameLc && String(en.detachment || '').toLowerCase() === activeDetNameLc ? ' · <strong style="color:var(--success);">★ ACTIVE DET</strong>' : ''}
                        ${chk.isUpgrade ? ' · <strong style="color:#38bdf8;">11TH ED UPGRADE</strong>' : ''}
                      </div>
                      ${chk.restriction ? `<div class="enh-card-restr ${chk.eligible ? 'ok' : 'no'}">${chk.eligible ? '✓' : '🚫'} ${esc(chk.restriction)}</div>` : ''}
                      ${who && who.eligibleUnits.length ? `<div class="enh-card-who"><strong>Can take:</strong> ${esc(who.eligibleUnits.slice(0, 4).join(', '))}${who.eligibleUnits.length > 4 ? ` +${who.eligibleUnits.length - 4} more` : ''}</div>` : ''}
                      ${hasFx
                        ? `<div class="enh-fx-badge live">⚡ Live Dice: ${esc(en.summary)}${en.requiresCharge ? ' (On Charge)' : ''}</div>`
                        : `<div class="enh-fx-badge util">📖 Tactical / Tabletop Utility (no direct dice stat mod)</div>`}
                      <div style="font-size:12px;color:var(--muted);">${esc(en.description)}</div>
                    </div>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-top:6px;">
                      <button type="button" class="btn btn-sm ${eq ? '' : (chk.eligible && !slotFull ? 'btn-primary' : '')}" data-toggle-enh="${esc(en.id)}" ${(!chk.eligible && !eq) || slotFull ? 'disabled title="' + esc(slotFull ? 'All eligible Character bearers already hold 1 Enhancement — remove one first' : chk.reason) + '"' : ''} style="${eq ? 'border-color:var(--danger);color:var(--danger);' : ((!chk.eligible || slotFull) ? 'opacity:0.55;cursor:not-allowed;' : '')}">
                        ${eq ? '✕ Remove' : (!chk.eligible ? '🚫 Ineligible' : (slotFull ? '🔒 Max 1 / Character' : (willSwap ? '⇄ Swap Enhancement' : `＋ Equip${chk.bearerName && chk.bearerName !== (unit.baseName || unit.name) ? ' (' + esc(chk.bearerName) + ')' : ''}`)))}
                      </button>
                      ${en.isCustom ? `<button type="button" class="btn btn-sm" data-del-custom-enh="${esc(en.id)}" style="color:var(--danger);">🗑</button>` : ''}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          ` : `<div class="empty-note">No eligible enhancements match for <strong>${esc(unit.name)}</strong>. ${!unitEnhStatus.canTakeAny ? esc(unitEnhStatus.reason) : 'Clear search or switch filters above to preview detachment restrictions.'}</div>`}
        ` : `
          <div style="background:var(--bg);border:1px solid var(--border);border-radius:10px;padding:14px;">
            <div class="editor-grid" style="grid-template-columns:repeat(auto-fit,minmax(160px,1fr));">
              <div class="editor-field">
                <label>Enhancement Name</label>
                <input type="text" id="ceName" placeholder="e.g. Relic Power Blade" />
              </div>
              <div class="editor-field">
                <label>Points Cost</label>
                <input type="number" id="cePts" min="0" max="100" value="20" />
              </div>
              <div class="editor-field">
                <label>Role</label>
                <select id="ceRole">
                  <option value="attacker" ${customRole === 'attacker' ? 'selected' : ''}>⚔️ Offensive</option>
                  <option value="defender" ${customRole === 'defender' ? 'selected' : ''}>🛡️ Defensive</option>
                  <option value="both" ${customRole === 'both' ? 'selected' : ''}>⚔️🛡️ Both (Hybrid)</option>
                </select>
              </div>
              <div class="editor-field">
                <label>Phase</label>
                <select id="cePhase">
                  <option value="both">Both Shooting &amp; Fighting</option>
                  <option value="shooting">Shooting Only</option>
                  <option value="fighting">Fighting Only</option>
                </select>
              </div>
            </div>

            ${customRole === 'attacker' || customRole === 'both' ? `
              <div class="section-subhead"><span>⚔️ Offensive Bonuses</span></div>
              <div class="editor-grid">
                <div class="editor-field"><label>Attacks (+A)</label><input type="number" id="ceAtk" min="-5" max="10" value="0" /></div>
                <div class="editor-field"><label>Strength (+S)</label><input type="number" id="ceStr" min="-5" max="10" value="0" /></div>
                <div class="editor-field"><label>AP Mod (e.g. -1)</label><input type="number" id="ceAp" min="-4" max="0" value="0" /></div>
                <div class="editor-field"><label>Damage (+D)</label><input type="number" id="ceDmg" min="0" max="6" value="0" /></div>
                <div class="editor-field"><label>Hit Mod</label><input type="number" id="ceHit" min="-1" max="1" value="0" /></div>
                <div class="editor-field"><label>Wound Mod</label><input type="number" id="ceWnd" min="-1" max="1" value="0" /></div>
                <div class="editor-field">
                  <label>Crit Hit On</label>
                  <select id="ceCritHit"><option value="">Normal (6+)</option><option value="5">5+</option></select>
                </div>
                <div class="editor-field">
                  <label>Grant Ability</label>
                  <select id="ceGrantAb">
                    <option value="">None</option>
                    <option value="SUSTAINED HITS:1">[SUSTAINED HITS 1]</option>
                    <option value="SUSTAINED HITS:2">[SUSTAINED HITS 2]</option>
                    <option value="LETHAL HITS">[LETHAL HITS]</option>
                    <option value="DEVASTATING WOUNDS">[DEVASTATING WOUNDS]</option>
                    <option value="LANCE">[LANCE]</option>
                    <option value="IGNORES COVER">[IGNORES COVER]</option>
                    <option value="TWIN-LINKED">[TWIN-LINKED]</option>
                    <option value="PRECISION">[PRECISION]</option>
                  </select>
                </div>
              </div>
            ` : ''}

            ${customRole === 'defender' || customRole === 'both' ? `
              <div class="section-subhead"><span>🛡️ Defensive Bonuses</span></div>
              <div class="editor-grid">
                <div class="editor-field"><label>Toughness (+T)</label><input type="number" id="ceT" min="-2" max="6" value="0" /></div>
                <div class="editor-field"><label>Wounds (+W)</label><input type="number" id="ceW" min="0" max="10" value="0" /></div>
                <div class="editor-field">
                  <label>Set Armor Save</label>
                  <select id="ceSv"><option value="">Unchanged</option><option value="2">2+ Save</option><option value="3">3+ Save</option></select>
                </div>
                <div class="editor-field">
                  <label>Grant Invuln</label>
                  <select id="ceInv"><option value="">None</option><option value="4">4++ Inv</option><option value="5">5++ Inv</option><option value="6">6++ Inv</option></select>
                </div>
                <div class="editor-field">
                  <label>Feel No Pain</label>
                  <select id="ceFnp"><option value="">None</option><option value="4">4+ FNP</option><option value="5">5+ FNP</option><option value="6">6+ FNP</option></select>
                </div>
                <div class="editor-field">
                  <label>Damage Reduction</label>
                  <select id="ceDefDmg"><option value="">None</option><option value="minus1">-1 Damage</option><option value="half">Half Damage</option></select>
                </div>
                <div class="editor-field">
                  <label>Extra Def Rules</label>
                  <select id="ceExtraDef">
                    <option value="">None</option>
                    <option value="stealth">Grant [STEALTH]</option>
                    <option value="aoc">Worsen AP by 1 (AoC)</option>
                  </select>
                </div>
              </div>
            ` : ''}

            <div class="editor-field" style="margin-bottom:12px;">
              <label>Description</label>
              <input type="text" id="ceDesc" placeholder="Official or custom rule text for this enhancement…" />
            </div>

            <button type="button" class="btn btn-primary" id="btnSaveCustomEnh">★ Save &amp; Equip Enhancement</button>
          </div>
        `}
      `;

      // Bind modal tabs & controls
      body.querySelectorAll('[data-enh-tab]').forEach((btn) => {
        btn.addEventListener('click', () => { activeTab = btn.dataset.enhTab; renderModal(); });
      });
      body.querySelectorAll('[data-enh-filter]').forEach((btn) => {
        btn.addEventListener('click', () => { filterMode = btn.dataset.enhFilter; renderModal(); });
      });
      body.querySelectorAll('[data-enh-role]').forEach((btn) => {
        btn.addEventListener('click', () => { roleFilter = btn.dataset.enhRole; renderModal(); });
      });
      const selCeRole = body.querySelector('#ceRole');
      if (selCeRole) {
        selCeRole.addEventListener('change', (e) => { customRole = e.target.value; renderModal(); });
      }
      const inpSearch = body.querySelector('#inpEnhSearch');
      if (inpSearch) {
        inpSearch.addEventListener('input', (e) => {
          searchText = e.target.value;
          const pos = e.target.selectionStart;
          renderModal();
          const refreshed = body.querySelector('#inpEnhSearch');
          if (refreshed) { refreshed.focus(); refreshed.setSelectionRange(pos, pos); }
        });
      }
      body.querySelectorAll('[data-toggle-enh]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const en = state.enhancementCatalog.find((x) => x.id === btn.dataset.toggleEnh);
          if (en) toggleEquip(en);
        });
      });
      body.querySelectorAll('[data-modal-rm-enh]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const en = equippedList.find((x) => x.id === btn.dataset.modalRmEnh);
          if (en) toggleEquip(en);
        });
      });
      body.querySelectorAll('[data-del-custom-enh]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.delCustomEnh;
          state.enhancementCatalog = state.enhancementCatalog.filter((x) => x.id !== id);
          state.options.attacker.enhancements = state.options.attacker.enhancements.filter((x) => x.id !== id);
          state.options.defender.enhancements = state.options.defender.enhancements.filter((x) => x.id !== id);
          saveCustomEnhancements();
          recomputeAndRender(false);
          renderModal();
          showToast('Deleted custom enhancement');
        });
      });

      const btnSaveCustom = body.querySelector('#btnSaveCustomEnh');
      if (btnSaveCustom) {
        btnSaveCustom.addEventListener('click', () => {
          const name = body.querySelector('#ceName').value.trim() || 'Custom Enhancement';
          const pts = Math.max(0, parseInt(body.querySelector('#cePts').value, 10) || 0);
          const phase = body.querySelector('#cePhase').value;
          const desc = body.querySelector('#ceDesc').value.trim();
          const effect = {};
          const parts = [];

          if (customRole === 'attacker' || customRole === 'both') {
            const a = parseInt(body.querySelector('#ceAtk').value, 10) || 0;
            const s = parseInt(body.querySelector('#ceStr').value, 10) || 0;
            const ap = parseInt(body.querySelector('#ceAp').value, 10) || 0;
            const d = parseInt(body.querySelector('#ceDmg').value, 10) || 0;
            const h = parseInt(body.querySelector('#ceHit').value, 10) || 0;
            const w = parseInt(body.querySelector('#ceWnd').value, 10) || 0;
            const ch = body.querySelector('#ceCritHit').value;
            const ab = body.querySelector('#ceGrantAb').value;
            if (a) { effect.attacksMod = a; parts.push(`${a > 0 ? '+' : ''}${a} A`); }
            if (s) { effect.strengthMod = s; parts.push(`${s > 0 ? '+' : ''}${s} S`); }
            if (ap) { effect.apMod = ap; parts.push(`${ap} AP`); }
            if (d) { effect.damageMod = d; parts.push(`+${d} D`); }
            if (h) { effect.hitMod = h; parts.push(`${h > 0 ? '+' : ''}${h} Hit`); }
            if (w) { effect.woundMod = w; parts.push(`${w > 0 ? '+' : ''}${w} Wound`); }
            if (ch) { effect.critHitOn = Number(ch); parts.push(`Crit ${ch}+`); }
            if (ab) {
              const [abId, abVal] = ab.split(':');
              effect.grantAbility = abVal ? { id: abId, value: Number(abVal) } : { id: abId };
              parts.push(`[${abId}${abVal ? ' ' + abVal : ''}]`);
            }
          }
          if (customRole === 'defender' || customRole === 'both') {
            const t = parseInt(body.querySelector('#ceT').value, 10) || 0;
            const w = parseInt(body.querySelector('#ceW').value, 10) || 0;
            const sv = body.querySelector('#ceSv').value;
            const inv = body.querySelector('#ceInv').value;
            const fnp = body.querySelector('#ceFnp').value;
            const dmg = body.querySelector('#ceDefDmg').value;
            const ex = body.querySelector('#ceExtraDef').value;
            if (t) { effect.toughnessMod = t; parts.push(`${t > 0 ? '+' : ''}${t} T`); }
            if (w) { effect.woundsMod = w; parts.push(`+${w} W`); }
            if (sv) { effect.setSv = Number(sv); parts.push(`Sv ${sv}+`); }
            if (inv) { effect.grantInv = Number(inv); parts.push(`${inv}++ Inv`); }
            if (fnp) { effect.grantFnp = Number(fnp); parts.push(`${fnp}+ FNP`); }
            if (dmg) { effect.defDamageMod = dmg; parts.push(dmg === 'half' ? 'Half Dmg' : '-1 Dmg'); }
            if (ex === 'stealth') { effect.grantStealth = true; parts.push('[STEALTH]'); }
            if (ex === 'aoc') { effect.armorOfContempt = true; parts.push('Worsen AP 1'); }
          }

          const summary = parts.length ? parts.join(', ') : 'Custom Effect';
          const newEnh = {
            id: 'custom-enh-' + Date.now(),
            name,
            faction: unit.faction,
            detachment: 'Custom Enhancement',
            pts,
            role: customRole,
            phase,
            summary,
            description: desc || summary,
            effect,
            isCustom: true
          };
          state.enhancementCatalog.unshift(newEnh);
          saveCustomEnhancements();
          toggleEquip(newEnh);
          activeTab = 'library';
          filterMode = 'custom';
          renderModal();
        });
      }
    };

    renderModal();
    openModal('enhancementsModal');
  }

  // =========================================================================
  // 14B. MOBILE PHONE SHARING, SHAREABLE URLS, ARMY IMPORT/EXPORT & PWA
  // =========================================================================
  const PUBLIC_SHARE_BASE_URL = 'https://sil3ntazn.github.io/warhammer-40k-dice-calculator/';

  function getShareBaseUrl() {
    if (
      window.location &&
      /^https?:$/i.test(window.location.protocol) &&
      window.location.hostname !== '127.0.0.1' &&
      window.location.hostname !== 'localhost'
    ) {
      return `${window.location.origin}${window.location.pathname}`;
    }
    return PUBLIC_SHARE_BASE_URL;
  }

  function copyTextToClipboard(text, successMsg) {
    const fallback = () => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch { /* ignore */ }
      document.body.removeChild(ta);
      if (successMsg) showToast(successMsg);
    };
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text)
        .then(() => { if (successMsg) showToast(successMsg); })
        .catch(fallback);
    } else {
      fallback();
    }
  }

  let arenaReplayLoadId = 0;
  let activeReplayHash = '';
  const importedReplayHashes = new WeakMap();
  const arenaReplayLibraryIds = new WeakMap();
  const replayProgressKey = (id) => `w40k_arena_progress:${id}`;
  const replayInspectorKey = (id) => `w40k_arena_inspector:${id}`;
  const activeInspectorKey = 'w40k_active_inspector_v1';
  const replayInspectorViews = new WeakMap();
  let openReplayInspector;

  function readReplayInspector(id) {
    try {
      const value = JSON.parse(localStorage.getItem(replayInspectorKey(id)));
      return Number.isSafeInteger(value?.eventIndex) && value.eventIndex >= 0 &&
        (value.step === null || (Number.isSafeInteger(value.step) && value.step >= 0)) &&
        typeof value.filter === 'string' ? value : null;
    } catch { return null; }
  }

  function saveReplayInspector(timeline, view) {
    replayInspectorViews.set(timeline, view);
    const id = arenaReplayLibraryIds.get(timeline);
    if (!id) return;
    try { localStorage.setItem(replayInspectorKey(id), JSON.stringify(view)); } catch { /* Optional local view. */ }
  }

  function replayInspectorPosition(timeline, view) {
    if (!Number.isSafeInteger(view?.eventIndex)) return null;
    const event = timeline.events[view.eventIndex];
    if (!event) return null;
    const indices = Array.isArray(view.indices) && view.indices.length <= timeline.events.length
      ? [...new Set(view.indices.filter((index) => Number.isSafeInteger(index) && timeline.events[index]))] : [];
    if (!indices.includes(view.eventIndex)) indices.push(view.eventIndex);
    indices.sort((a, b) => a - b);
    const step = Number.isSafeInteger(view.step) && event.steps[view.step]?.dice.length ? view.step : null;
    const roll = step !== null && Number.isSafeInteger(view.roll) && event.steps[step].dice[view.roll] ? view.roll : null;
    return { indices, position: indices.indexOf(view.eventIndex), step, roll };
  }

  function rememberActiveInspector() {
    try {
      const dialog = document.getElementById('arenaDiceInspector');
      const timeline = state.arena.timeline;
      const view = replayInspectorViews.get(timeline);
      if (!dialog.open || document.getElementById('btnInspectJump').hidden || !view || location.hash.startsWith('#replay=')) {
        sessionStorage.removeItem(activeInspectorKey);
        return;
      }
      const libraryId = arenaReplayLibraryIds.get(timeline);
      const source = arenaReplayVersions.get(timeline);
      const replay = libraryId ? null : ARENA_REPLAY.serialize(captureDisplayedReplay(source?.startAt, source?.bookmarks));
      sessionStorage.setItem(activeInspectorKey, JSON.stringify({ route: location.pathname + location.search, view, libraryId, replay }));
    } catch { /* Replays can still be resumed from the library. */ }
  }

  async function restoreActiveInspector() {
    try {
      const draft = JSON.parse(sessionStorage.getItem(activeInspectorKey));
      if (draft?.route !== location.pathname + location.search) return;
      const before = state.arena.timeline;
      const load = arenaReplayLoadId;
      const raw = draft.libraryId ? await window.W40K_ARENA_LIBRARY.read('replay', draft.libraryId) : draft.replay;
      if (!raw || load !== arenaReplayLoadId || before !== state.arena.timeline) return;
      const replay = ARENA_REPLAY.parse(raw);
      const view = replayInspectorPosition(replay.timeline, draft.view);
      if (!view || document.querySelector('dialog[open]')) return;
      const { eventIndex, filter } = draft.view;
      if (draft.libraryId) arenaReplayLibraryIds.set(replay.timeline, draft.libraryId);
      showArenaReplay(replay, '', { eventIndex, stepIndex: view.step ?? replay.timeline.events[eventIndex].steps.length });
      openReplayInspector(replay.timeline, view.indices, view.position, document.getElementById('arenaTitle'), false, view.step, filter, view.roll);
    } catch { /* An expired local view does not prevent the Arena from opening. */ }
  }

  function readReplayProgress(id) {
    try {
      const value = JSON.parse(localStorage.getItem(replayProgressKey(id)));
      return Number.isInteger(value?.eventIndex) && value.eventIndex >= 0 &&
        Number.isInteger(value?.stepIndex) && value.stepIndex >= 0 && typeof value.label === 'string' ? value : null;
    } catch {
      return null;
    }
  }

  function clearReplayProgress(id) {
    try { localStorage.removeItem(replayProgressKey(id)); } catch { /* Storage may be unavailable. */ }
  }

  function rememberReplayProgress(arena, id = arenaReplayLibraryIds.get(arena.timeline)) {
    const { timeline, eventIndex, stepIndex } = arena;
    if (!id) return;
    const event = timeline?.events[eventIndex];
    if (!event || stepIndex < 0) {
      clearReplayProgress(id);
      return;
    }
    const progress = { eventIndex, stepIndex, label: `Event ${(timeline.clipStart ?? 1) + eventIndex} · ${event.steps[stepIndex]?.label || 'Result'}` };
    try {
      const key = replayProgressKey(id);
      const serialized = JSON.stringify(progress);
      if (localStorage.getItem(key) !== serialized) localStorage.setItem(key, serialized);
    } catch { /* Replay playback works when local storage is unavailable. */ }
  }

  const replayChecks = new WeakMap();
  const replayNumber = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

  function replayPhaseTotals(timeline, oneEvent) {
    if (!timeline) return [];
    if (!oneEvent && replayChecks.has(timeline)) return replayChecks.get(timeline);
    const totals = Object.fromEntries(['Hit rolls', 'Wound rolls', 'Save rolls passed', 'Damage before FNP and caps'].map((label) =>
      [label, { label, actual: 0, expected: 0, recorded: 0 }]));
    for (const event of oneEvent ? [oneEvent] : timeline.events) {
      if (!oneEvent && event.side !== 'A') continue;
      for (const step of event.steps) {
        if (step.kind === 'damage' && step.expectedValue != null) {
          const row = totals['Damage before FNP and caps'];
          row.actual += step.dice.reduce((sum, die) => sum + (Number(die.displayVal) || 0), 0);
          row.expected += step.expectedValue;
          row.recorded += step.dice.length;
          continue;
        }
        if (!step.rollFaces) continue;
        const row = totals[{ hit: 'Hit rolls', wound: 'Wound rolls', save: 'Save rolls passed' }[step.kind.replace(/-rr$/, '')]];
        if (!row) continue;
        const chance = Array.from(step.rollFaces).filter((face) => face !== 'f').length / 6;
        for (const die of step.dice) {
          if (!die.face || die.noSave || die.torrent) continue;
          const faces = step.kind === 'save' && die.rerolledFrom != null ? [die.rerolledFrom, die.face] : [die.face];
          for (const face of faces) {
            const check = step.rollFaces[face - 1];
            if (!check) continue;
            row.actual += Number(check !== 'f');
            row.expected += chance;
            row.recorded++;
          }
        }
      }
    }
    const rows = Object.values(totals).filter((row) => row.recorded);
    if (!oneEvent) replayChecks.set(timeline, rows);
    return rows;
  }

  function replayPhaseMarkup(rows, heading = 'Rolls vs expected by phase') {
    if (!rows.length) return '';
    const departure = (row) => row.expected > 0 ? Math.abs(row.actual - row.expected) / row.expected : 0;
    const furthest = rows.reduce((largest, row) => departure(row) > departure(largest) ? row : largest, rows[0]);
    return `<details class="arena-phase-odds"><summary>${heading}</summary>
      <dl>${rows.map(({ label, actual, expected, recorded }) =>
        `<div><dt>${label} <small>· ${recorded} recorded</small></dt><dd>${replayNumber.format(actual)} rolled · ${replayNumber.format(expected)} expected</dd></div>`).join('')}</dl>
      ${departure(furthest) > 1e-9 ? `<p>Largest relative difference · ${furthest.label}</p>` : ''}
      <small>Expected values use the rolls and rerolls reached in the recording. Automatic hits and unavailable saves are excluded. Damage is counted before Feel No Pain and wound limits.</small></details>`;
  }

  function replayEventImpact(timeline, index) {
    const event = timeline.events[index];
    if (event.phase === 'charge') return event.chargeSucceeded ? 'Charge succeeded' : 'Charge failed';
    const restored = ['A', 'B'].reduce((sum, side) => sum + Math.max(0,
      event['snapshot' + side].hp - ARENA_REPLAY.snapshotBefore(timeline, index, side).hp), 0);
    return [
      event.damageDealt || !restored ? `${event.damageDealt || 0} damage dealt` : '',
      restored ? `${restored} wounds restored` : '',
      event.hazardFails ? `${event.hazardFails} failed Hazardous` : ''
    ].filter(Boolean).join(' · ');
  }

  function replayRollValue(step, die) {
    if (die.noSave) return 'No save';
    if (die.torrent) return 'Auto';
    if (step.kind === 'attacks' && die.outcome === 'neutral') return die.displayVal ?? die.face ?? '—';
    if (die.rerolledFrom != null) return `${die.rerolledFrom} → ${die.face}`;
    if (die.priorTotal != null) return `${die.priorTotal} → ${die.rawTotal}`;
    return die.rawTotal ?? die.face ?? die.displayVal ?? '—';
  }

  function replayAttackPhases(event) {
    if (!event || event.phase === 'charge' || !(event.attacks > 0 || event.weaponId)) return [];
    const wounds = Number.isFinite(event.normalWounds) ? event.normalWounds + (event.devWounds ?? 0) : null;
    const woundRolls = event.steps.find((step) => step.kind === 'wound');
    const saves = event.steps.find((step) => step.kind === 'save');
    const fnp = event.steps.find((step) => step.kind === 'fnp');
    const lastStep = (...kinds) => event.steps.findLastIndex((step) => step.dice.length && kinds.includes(step.kind));
    const attackStep = lastStep('attacks');
    const firstHit = event.steps.findIndex((step) => step.kind === 'hit');
    const hitStep = lastStep('hit', 'hit-rr');
    const woundStep = lastStep('wound', 'wound-rr');
    const saveStep = lastStep('save');
    const damageStep = lastStep('damage');
    const fnpStep = lastStep('fnp');
    const at = (...steps) => steps.find((step) => step >= 0) ?? event.steps.length;
    const saveAttempts = saves?.dice.filter((die) => die.face != null && !die.noSave) ?? [];
    const saved = saveAttempts.filter((die) => die.outcome === 'saved').length;
    const ignored = fnp?.ignored ?? fnp?.dice.filter((die) => die.outcome === 'saved').length;
    const rows = [
      { label: 'Attacks', value: event.attacks, step: attackStep, ready: at(attackStep, firstHit) },
      { label: 'Hits', value: event.totalHits, step: hitStep, ready: at(hitStep, woundStep, saveStep, damageStep),
        checked: event.isTorrent ? 0 : event.attacks,
        lost: Number.isFinite(event.attackHits) ? Math.max(0, event.attacks - event.attackHits) : null, lossLabel: 'missed attacks' },
      { label: 'Wounds', value: wounds, step: woundStep, ready: at(woundStep, saveStep, damageStep),
        checked: woundRolls?.totalDice ?? woundRolls?.dice.length,
        lost: wounds == null ? null : Math.max(0, event.totalHits - wounds), lossLabel: 'hits that failed to wound' },
      { label: 'Saves made', value: saved, step: saveStep, ready: at(saveStep, damageStep), checked: saveAttempts.length,
        lost: saved, lossLabel: 'wounds saved' },
      { label: 'Unsaved wounds', value: event.unsavedTotal, step: saveStep, ready: at(saveStep, damageStep) },
      { label: 'Damage dealt', value: event.damageDealt, step: damageStep, ready: event.steps.length },
      { label: 'Feel No Pain', value: ignored, step: fnpStep, ready: at(fnpStep), checked: fnp?.totalDice ?? fnp?.dice.length,
        lost: ignored, lossLabel: 'damage points ignored' }
    ];
    return rows.filter(({ value }) => Number.isFinite(value));
  }

  function replayAttackBottleneck(phases) {
    const checks = phases.filter(({ checked, lost }) => checked > 0 && Number.isFinite(lost) && lost <= checked);
    if (!checks.length) return '';
    const strongest = Math.max(...checks.map(({ checked, lost }) => lost / checked));
    const biggest = checks.filter(({ checked, lost }) => strongest > 0 && lost / checked === strongest);
    return `<details class="arena-attack-bottleneck"><summary>Attack bottleneck</summary>
      <p>${biggest.length ? `Largest loss rate · ${biggest.map(({ lossLabel }) => lossLabel).join(' and ')}
        · ${targetPercent.format(strongest)}` : 'No losses at the recorded checks.'}</p>
      <ul>${checks.map(({ checked, lost, lossLabel, step }) => {
        const label = `${lost} of ${checked} · ${lossLabel} · ${targetPercent.format(lost / checked)}`;
        return `<li>${step < 0 ? `<span>${label}</span>`
          : `<button type="button" class="btn btn-sm" data-inspector-focus-step="${step}" aria-label="Inspect ${lossLabel}">${label}</button>`}</li>`;
      }).join('')}</ul>
      <small>Uses final rolls after rerolls. Automatic hits and wounds bypass their checks. Wounds with no save and Devastating Wounds are excluded from save rolls. Feel No Pain counts damage points.</small>
    </details>`;
  }

  function downloadReplayEventCard(timeline, index, unitA, unitB, selectedRoll) {
    const event = timeline.events[index];
    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 620;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#111618';
    ctx.fillRect(0, 0, 720, 620);
    const line = (value, y, font = '22px', color = '#f4efdc') => {
      ctx.font = `${font} system-ui`;
      ctx.fillStyle = color;
      ctx.fillText(value, 38, y, 644);
    };
    const wrapped = (value, y, font, color, maxLines = 2) => {
      ctx.font = `${font} system-ui`;
      const chars = Array.from(value);
      for (let row = 0; row < maxLines && chars.length; row++) {
        let end = 1;
        while (end < chars.length && ctx.measureText(chars.slice(0, end + 1).join('') +
          (row === maxLines - 1 && end + 1 < chars.length ? '…' : '')).width <= 644) end++;
        const truncated = row === maxLines - 1 && end < chars.length;
        if (!truncated && end < chars.length) {
          const space = chars.lastIndexOf(' ', end);
          if (space > 0) end = space;
        }
        line(chars.splice(0, end).join('') + (truncated ? '…' : ''), y + row * 27, font, color);
        if (chars[0] === ' ') chars.shift();
      }
    };
    const number = (timeline.clipStart ?? 1) + index;
    line(`Event ${number} · Round ${event.round}`, 54, 'bold 36px', '#edc773');
    wrapped(`${unitA.name} vs ${unitB.name}`, 91, '22px');
    wrapped(`Unit ${event.side} · ${event.weaponName}`, 152, 'bold 24px');
    line(replayEventImpact(timeline, index), 211);
    ['A', 'B'].forEach((side, offset) => {
      const before = ARENA_REPLAY.snapshotBefore(timeline, index, side);
      const after = event['snapshot' + side];
      line(`Unit ${side} · ${before.hp} → ${after.hp} wounds · ${before.models} → ${after.models} models`, 244 + offset * 28);
    });
    const rows = replayPhaseTotals(timeline, event);
    rows.forEach(({ label, actual, expected }, offset) => {
      line(`${label} · ${replayNumber.format(actual)} rolled · ${replayNumber.format(expected)} expected`, 313 + offset * 28, '20px', '#c2d8cb');
    });
    if (selectedRoll) {
      wrapped(selectedRoll.label, 437, 'bold 22px', '#edc773', 1);
      wrapped(selectedRoll.text, 468, '21px');
    }
    const priority = ['hazard', 'damage', 'save'];
    const order = (step) => priority.includes(step.kind) ? priority.indexOf(step.kind) : priority.length;
    const rollSteps = event.steps.filter((step) => step.dice.length).sort((a, b) => order(a) - order(b)).slice(0, selectedRoll ? 1 : 3);
    rollSteps.forEach((step, offset) => {
      const sample = step.dice.slice(0, 6).map((die) => replayRollValue(step, die));
      const total = Math.max(step.dice.length, step.totalDice || 0);
      wrapped(`${step.label} · ${sample.join(', ')}${total > sample.length ? ` · +${total - sample.length} more` : ''}`, (selectedRoll ? 542 : 449) + offset * 31, '20px', undefined, 1);
    });
    line('40K Dice Arena · Recorded event', 587, '19px', '#c0c8c0');
    downloadFromUrl(`warhammer-40k-event-${number}.png`, canvas.toDataURL('image/png'));
  }

  function bindDiceInspector() {
    const dialog = document.getElementById('arenaDiceInspector');
    const title = document.getElementById('arenaInspectorTitle');
    const segment = document.getElementById('arenaInspectorSegment');
    const body = document.getElementById('arenaInspectorBody');
    const previous = document.getElementById('btnInspectPrevious');
    const next = document.getElementById('btnInspectNext');
    const play = document.getElementById('btnInspectPlay');
    const jump = document.getElementById('btnInspectJump');
    const share = document.getElementById('btnInspectShare');
    const filter = document.getElementById('arenaInspectorFilter');
    const filterField = document.getElementById('arenaInspectorFilterField');
    const context = document.getElementById('arenaInspectorPosition');
    let session;
    let timer;
    const sides = ['A', 'B'];
    const outcomeLabel = new Map([['success', 'passed'], ['fail', 'failed'], ['crit', 'critical'],
      ['dev', 'devastating'], ['saved', 'saved'], ['unsaved', 'unsaved']]);
    const outcome = (step, die) => {
      if (step.kind === 'fnp') return die.outcome === 'saved' ? 'ignored' : 'taken';
      if (step.kind === 'save' && die.outcome === 'fail') return 'unsaved';
      return outcomeLabel.get(die.outcome);
    };
    function rememberInspector() {
      if (!session.preview) saveReplayInspector(session.timeline, {
        eventIndex: session.indices[session.position], indices: session.indices, step: session.focusedStep,
        roll: session.focusedRoll, filter: filter.value
      });
    }

    function traceMarkup(event, damageDie, damageIndex) {
      const { trace } = damageDie;
      if (!trace || !Number.isFinite(damageDie.displayVal)) return '<p>This recording has no links for this damage roll.</p>';
      const link = (kind, index, label) => {
        const reroll = event.steps.findIndex((step) => step.kind === `${kind}-rr` &&
          step.dice.some((die) => die.replaces === index));
        const at = reroll >= 0 ? reroll : event.steps.findIndex((step) => step.kind === kind);
        const step = event.steps[at];
        const roll = reroll >= 0 ? step.dice.findIndex((die) => die.replaces === index) : index;
        const die = step?.dice[roll];
        return !die ? `<span>${label} roll unavailable</span>` : `<button type="button" class="btn btn-sm"
          data-trace-step="${at}" data-trace-roll="${roll}">${label} · ${esc(replayRollValue(step, die))}</button>`;
      };
      const fnp = event.steps.findIndex((step) => step.kind === 'fnp');
      const fnpDice = event.steps[fnp]?.dice ?? [];
      const associated = fnpDice.filter((die) => die.damageIndex === damageIndex);
      const ignored = associated.filter((die) => die.outcome === 'saved').length;
      const unused = Math.max(0, damageDie.displayVal - ignored - trace.applied);
      return `<strong>Attack trace · ${trace.applied} damage applied</strong>
        <ol><li>${link('hit', trace.hit, trace.bonus ? 'Hit that generated the bonus hit' : 'Hit')}</li>
          <li>${trace.wound === undefined ? 'Automatic wound from Lethal Hits' : link('wound', trace.wound, 'Wound')}</li>
          <li>${trace.save === undefined ? 'Devastating Wounds bypassed the save' : link('save', trace.save, 'Saving throw')}</li>
          <li>${esc(replayNumber.format(damageDie.displayVal))} damage before Feel No Pain and wound limits</li>
          ${associated.length ? `<li><button class="btn btn-sm" type="button" data-trace-step="${fnp}"
            data-trace-roll="${fnpDice.indexOf(associated[0])}">Feel No Pain · ${ignored} of ${associated.length} ignored</button>
              <small>Rolls for this damage · ${associated.slice(0, 8).map((die) => die.face).join(', ')}${associated.length > 8 ? ` + ${associated.length - 8} more` : ''}</small></li>` : ''}
          ${trace.skipped ? '<li>The target was already destroyed.</li>'
            : unused ? `<li>${unused} excess damage could not be applied.</li>` : ''}</ol>`;
    }
    function filteredDice(step) {
      switch (filter.value) {
        case 'criticals': return ['hit', 'hit-rr', 'wound', 'wound-rr'].includes(step.kind)
          ? step.dice.filter((die) => !die.replaced && ['crit', 'dev'].includes(die.outcome)) : [];
        case 'failed-saves': return step.kind === 'save' ? step.dice.filter((die) => !die.noSave && (die.outcome === 'fail' || die.outcome === 'unsaved')) : [];
        case 'rerolls': return /-rr$/i.test(step.kind) || /^CP RE-?ROLL\b/i.test(step.label)
          ? step.dice : step.dice.filter((die) => die.rerolledFrom != null || die.priorTotal != null ||
            step.kind === 'save' && die.badges?.some((badge) => /^(REROLL|CP RR)$/i.test(badge)));
        case 'hazardous': return step.kind === 'hazard' ? step.dice.filter((die) => die.outcome === 'fail') : [];
        default: return step.dice;
      }
    }
    const diceMarkup = (step, entries) => entries.map((die) => {
      const value = replayRollValue(step, die);
      const resolved = die.displayVal != null && (die.displayVal !== value || step.kind === 'damage')
        ? step.kind === 'damage' ? `${die.displayVal} damage` : `${die.displayVal}` : '';
      const label = [resolved && (die.face != null || die.rawTotal != null) ? resolved : '', outcome(step, die), die.replaced ? 'Replaced by reroll' : '',
        ...new Set(die.badges ?? [])].filter(Boolean).join(' · ');
      return `<li><button type="button" class="arena-inspector-die" aria-label="Explain ${esc(step.label)} roll ${esc(value)}" aria-pressed="false">
        <strong>${esc(value)}</strong>${label ? `<small>${esc(label)}</small>` : ''}</button></li>`;
    }).join('');

    function explainDie(step, die, event) {
      const reason = [];
      if (die.noSave) reason.push('No save was available against this attack.');
      else if (die.torrent) reason.push('Torrent hits automatically.');
      else if (step.kind === 'attacks' && die.outcome === 'neutral' && die.displayVal != null) {
        reason.push(`${die.displayVal} attacks came from this attack expression.`);
      }
      else if (step.sumTarget != null) {
        const sum = step.dice.reduce((total, item) => total + (item.face || 0), 0);
        reason.push(`The two dice total ${sum}. The charge needed ${step.sumTarget}+, so it ${sum >= step.sumTarget ? 'passed' : 'failed'}.`);
      } else if (die.passAt != null) {
        reason.push(`Feel No Pain needed ${die.passAt}+. A ${die.face} ${die.face >= die.passAt ? 'ignored the wound' : 'failed to ignore the wound'}.`);
      } else if (step.rollFaces && die.face != null) {
        const faces = Array.from(step.rollFaces).flatMap((mark, index) => mark === 'f' ? [] : [index + 1]);
        const mark = step.rollFaces[die.face - 1];
        const result = { f: 'failed', p: step.kind === 'save' ? 'saved the wound' : 'passed',
          c: 'was critical', d: 'triggered Devastating Wounds' }[mark];
        reason.push(faces.length ? `Passing faces after rules and modifiers: ${faces.join(', ')}.` : 'No face could pass this check.');
        if (mark === 'f' && die.face === 1 && /^(hit|wound|save)/.test(step.kind)) reason.push('A natural 1 always fails this check.');
        else if (result) reason.push(`A ${die.face} ${result}.`);
        if (mark === 'd') reason.push('This wound bypasses a saving throw.');
      } else if (step.kind === 'damage' && die.displayVal != null) {
        reason.push(`${die.rawTotal != null ? `The recorded roll total was ${die.rawTotal}. ` : ''}${die.displayVal} damage after damage modifiers, before Feel No Pain and wound limits.`);
      } else {
        const recorded = outcome(step, die);
        reason.push(recorded ? `Recorded as ${recorded} in ${step.label}.` : `Recorded in ${step.label}.`);
      }
      if (die.rerolledFrom != null || die.priorTotal != null) reason.push(`The reroll replaced ${die.rerolledFrom ?? die.priorTotal}.`);
      if (die.replaced) reason.push('A later reroll replaced this result.');
      if (event.modifiers?.length) reason.push(`Recorded modifiers: ${[...new Set(event.modifiers)].join(', ')}.`);
      return reason.join(' ');
    }

    function pause() {
      clearInterval(timer);
      timer = null;
      play.textContent = 'Play preview';
    }

    function wounds(timeline, from, through) {
      return sides.map((side) => {
        const before = ARENA_REPLAY.snapshotBefore(timeline, from, side);
        const after = timeline.events[through]['snapshot' + side];
        return `<span>Unit ${side} · <strong>${before.hp} → ${after.hp} wounds</strong> · ${before.models} → ${after.models} models</span>`;
      }).join('');
    }

    function render() {
      const { timeline, indices, position, preview } = session;
      session.selectedRoll = null;
      session.focusedStep = null;
      session.focusedRoll = null;
      session.traceOrigin = null;
      const index = indices[position];
      const event = timeline.events[index];
      const eventNumber = (timeline.clipStart ?? 1) + index;
      previous.disabled = position === 0;
      next.disabled = position === indices.length - 1;
      play.hidden = !preview || indices.length < 2;
      share.hidden = !preview;
      jump.hidden = preview;
      const phases = replayAttackPhases(event);
      const counts = phases.filter(({ label }) => label !== 'Feel No Pain' && label !== 'Saves made');
      const filtered = filter.value !== 'all';
      const recorded = event.steps.reduce((sum, step) => sum + step.dice.length, 0);
      const rolled = event.steps.reduce((sum, step) => sum + Math.max(step.totalDice || 0, step.dice.length), 0);
      const matching = filtered ? event.steps.reduce((sum, step) => sum + filteredDice(step).length, 0) : recorded;
      context.textContent = `Event ${eventNumber} · ${position + 1} of ${indices.length} · ${event.weaponName}`;
      body.innerHTML = `<h4 tabindex="-1">Event ${eventNumber} · Round ${event.round} · Unit ${event.side} · ${esc(event.weaponName)}</h4>
        <div class="arena-event-impact">${wounds(timeline, index, index)}</div>
        <p><strong>${replayEventImpact(timeline, index)}</strong></p>
        ${counts.length ? `<dl class="arena-inspector-totals" aria-label="Resolved attack totals">${counts.map(({ label, value }) =>
          `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>` : ''}
        ${replayAttackBottleneck(phases)}
        ${preview ? '' : replayPhaseMarkup(replayPhaseTotals(timeline, event))}
        ${filtered ? `<p role="status">${matching} of ${recorded} recorded dice match${rolled > recorded ? ` · ${rolled} total rolls counted` : ''}</p>` : ''}
        ${event.steps.length && (!filtered || matching) ? `<ol class="arena-inspector-flow">${event.steps.map((step, stepIndex) => {
          const shown = filteredDice(step);
          if (filtered && !shown.length) return '';
          const outcomes = new Map();
          for (const die of step.dice) {
            const label = outcome(step, die);
            if (label) outcomes.set(label, (outcomes.get(label) || 0) + 1);
          }
          const counts = [...outcomes].map(([label, count]) => `${count} ${label}`);
          const total = Math.max(step.totalDice || 0, step.dice.length);
          if (!counts.length && total) counts.push(`${total} recorded`);
          const initial = event.steps[stepIndex + 1]?.kind === `${step.kind}-rr` ||
            (event.phase === 'charge' && stepIndex === 0 && event.steps.length > 1);
          const summary = [initial ? 'Before reroll' : '', step.summary, ...counts].filter(Boolean).join(' · ');
          return `<li>${step.dice.length ? `<details data-inspector-step="${stepIndex}"><summary>${esc(step.label)}${summary ? `<small>${esc(summary)}</small>` : ''}</summary>
            <p class="arena-inspector-reason" role="status" hidden></p>
            <button type="button" class="btn btn-sm" data-back-to-trace hidden>Back to damage trace</button>
            ${step.kind === 'damage' ? '<div class="arena-attack-trace" role="region" aria-label="Attack trace" hidden></div>' : ''}
            <ul class="arena-inspector-dice" aria-label="${esc(step.label)} dice" data-roll-offset="0">${diceMarkup(step, shown.slice(0, 24))}</ul>
            ${shown.length > 24 ? `<details data-extra-step="${stepIndex}"><summary>Show ${shown.length - 24} more dice</summary><ul class="arena-inspector-dice" data-roll-offset="24"></ul></details>` : ''}
            ${total > step.dice.length ? `<small>${total - step.dice.length} additional rolls in the count</small>` : ''}
          </details>` : `<strong>${esc(step.label)}</strong><small>${esc(summary)}</small>`}</li>`;
        }).join('')}</ol>` : filtered ? '' : '<p>No dice were recorded for this event.</p>'}`;
      body.querySelector('.arena-inspector-flow > li > details')?.setAttribute('open', '');
      body.scrollTop = 0;
    }
    function focusRolls(step) {
      const detail = body.querySelector(`[data-inspector-step="${step}"]`);
      if (!detail) return;
      session.focusedStep = step;
      session.focusedRoll = null;
      rememberInspector();
      detail.open = true;
      detail.querySelector('summary').focus({ preventScroll: true });
      body.scrollTop += detail.getBoundingClientRect().top - body.getBoundingClientRect().top;
      return detail;
    }
    function focusRecordedRoll(stepIndex, sourceIndex) {
      const event = session.timeline.events[session.indices[session.position]];
      const step = event.steps[stepIndex];
      const shown = step && filteredDice(step);
      const index = shown?.indexOf(step.dice[sourceIndex]) ?? -1;
      if (index < 0) return false;
      const detail = focusRolls(stepIndex);
      const extra = detail?.querySelector('[data-extra-step]');
      if (index >= 24 && extra) {
        extra.open = true;
        const list = extra.querySelector('ul');
        if (!list.children.length) list.innerHTML = diceMarkup(step, shown.slice(24));
      }
      const target = detail?.querySelectorAll('.arena-inspector-die')[index];
      if (!target) return false;
      target.click();
      target.focus({ preventScroll: true });
      body.scrollTop += target.getBoundingClientRect().top - body.getBoundingClientRect().top;
      return true;
    }
    body.addEventListener('toggle', (event) => {
      const detail = event.target;
      if (!detail.open || !detail.hasAttribute('data-extra-step')) return;
      const list = detail.querySelector('ul');
      if (list.children.length || !body.contains(detail)) return;
      const recorded = session.timeline.events[session.indices[session.position]];
      const step = recorded.steps[Number(detail.dataset.extraStep)];
      list.innerHTML = diceMarkup(step, filteredDice(step).slice(24));
    }, true);
    body.addEventListener('click', (click) => {
      const traceLink = click.target.closest('[data-trace-step]');
      if (traceLink) {
        pause();
        session.traceOrigin = { step: session.focusedStep, roll: session.focusedRoll };
        if (!focusRecordedRoll(Number(traceLink.dataset.traceStep), Number(traceLink.dataset.traceRoll))) session.traceOrigin = null;
        return;
      }
      if (click.target.closest('[data-back-to-trace]') && session.traceOrigin) {
        const { step, roll } = session.traceOrigin;
        session.traceOrigin = null;
        focusRecordedRoll(step, roll);
        return;
      }
      const phase = click.target.closest('[data-inspector-focus-step]');
      if (phase) {
        pause();
        if (filter.value !== 'all') {
          filter.value = 'all';
          render();
        }
        focusRolls(Number(phase.dataset.inspectorFocusStep));
        return;
      }
      const button = click.target.closest('.arena-inspector-die');
      if (!button) return;
      if (session.preview) pause();
      const detail = button.closest('[data-inspector-step]');
      const list = button.closest('[data-roll-offset]');
      const event = session.timeline.events[session.indices[session.position]];
      const step = event.steps[Number(detail.dataset.inspectorStep)];
      const die = filteredDice(step)[Number(list.dataset.rollOffset) + Array.from(list.children).indexOf(button.parentElement)];
      if (!die) return;
      session.focusedStep = Number(detail.dataset.inspectorStep);
      session.focusedRoll = step.dice.indexOf(die);
      rememberInspector();
      const why = detail.querySelector('.arena-inspector-reason');
      body.querySelector('.arena-inspector-die[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
      const priorReason = body.querySelector('.arena-inspector-reason:not([hidden])');
      if (priorReason) priorReason.hidden = true;
      button.setAttribute('aria-pressed', 'true');
      why.textContent = explainDie(step, die, event);
      session.selectedRoll = { label: `${step.label} · ${replayRollValue(step, die)}`, text: why.textContent };
      why.hidden = false;
      const priorTrace = body.querySelector('.arena-attack-trace:not([hidden])');
      if (priorTrace) priorTrace.hidden = true;
      const back = body.querySelector('[data-back-to-trace]:not([hidden])');
      if (back) back.hidden = true;
      const trace = detail.querySelector('.arena-attack-trace');
      if (trace) {
        session.traceOrigin = null;
        trace.innerHTML = traceMarkup(event, die, session.focusedRoll);
        trace.hidden = false;
      } else if (session.traceOrigin) {
        detail.querySelector('[data-back-to-trace]').hidden = false;
      }
      if (why.getBoundingClientRect().top < body.getBoundingClientRect().top) {
        body.scrollTop += why.getBoundingClientRect().top - body.getBoundingClientRect().top;
      }
    });
    document.getElementById('btnDownloadReplayCard').addEventListener('click', () => {
      const { timeline, indices, position, selectedRoll } = session;
      downloadReplayEventCard(timeline, indices[position], state.arena.unitA, state.arena.unitB, selectedRoll);
    });

    function move(delta) {
      if (!dialog.open || session.timeline !== state.arena.timeline) { pause(); return; }
      const active = document.activeElement;
      session.position = Math.max(0, Math.min(session.indices.length - 1, session.position + delta));
      render();
      rememberInspector();
      if ((active === previous && previous.disabled) || (active === next && next.disabled)) {
        body.querySelector('h4').focus({ preventScroll: true });
      }
      if (next.disabled) pause();
    }
    previous.addEventListener('click', () => { pause(); move(-1); });
    next.addEventListener('click', () => { pause(); move(1); });
    filter.addEventListener('change', () => {
      const { focusedStep: step, focusedRoll: roll } = session;
      render();
      if (step !== null) {
        body.querySelector(`[data-inspector-step="${step}"]`)?.setAttribute('open', '');
        session.focusedStep = step;
        session.focusedRoll = roll;
      }
      rememberInspector();
    });
    play.addEventListener('click', () => {
      if (timer) { pause(); return; }
      if (next.disabled) { session.position = 0; render(); }
      if (next.disabled) return;
      play.textContent = 'Pause preview';
      timer = setInterval(() => move(1), 1400);
    });
    dialog.addEventListener('close', () => {
      if (dialog.open) return;
      pause();
      if (session.returnFocus && session.timeline === state.arena.timeline) session.opener?.focus({ preventScroll: true });
    });
    jump.addEventListener('click', () => {
      const index = session.indices[session.position];
      const steps = session.timeline.events[index].steps;
      const roll = session.focusedStep ?? steps.findLastIndex((step) => step.dice.length);
      session.returnFocus = false;
      dialog.close();
      if (session.timeline !== state.arena.timeline) return;
      state.arena.jumpToEvent(index, roll < 0 ? null : roll, { revealDice: roll >= 0 });
      const console = document.getElementById('arenaDiceConsole');
      const target = console.querySelector('.hm-row-new .hm-step-dice > summary') ?? console;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: target === console ? 'start' : 'center' });
    });
    share.addEventListener('click', () => {
      session.returnFocus = false;
      dialog.close();
      if (session.timeline !== state.arena.timeline) return;
      document.getElementById('arenaReplayClipStart').value = session.indices[0];
      document.getElementById('arenaReplayClipEnd').value = session.indices.at(-1);
      document.getElementById('arenaReplayClipForm').requestSubmit();
    });

    return (timeline, indices, position, opener, preview = false, step = null, savedFilter = 'all', roll = null) => {
      state.arena.stopPlayback();
      session = { timeline, indices, position, preview, opener, returnFocus: true };
      filter.value = Array.from(filter.options).some((option) => option.value === savedFilter) && !preview ? savedFilter : 'all';
      filterField.hidden = preview;
      title.textContent = preview ? 'Segment preview' : 'Dice inspector';
      segment.hidden = !preview;
      segment.innerHTML = preview ? `<strong>Segment start → end</strong>${wounds(timeline, indices[0], indices.at(-1))}` : '';
      render();
      dialog.showModal();
      if (step === null || (!(roll !== null && focusRecordedRoll(step, roll)) && !focusRolls(step))) title.focus();
      session.focusedStep = step;
      session.focusedRoll = roll;
      rememberInspector();
    };
  }

  function bindReplayMomentComparison(inspectDice) {
    const panel = document.getElementById('arenaReplayMoments');
    const earlier = document.getElementById('arenaMomentEarlier');
    const later = document.getElementById('arenaMomentLater');
    const result = document.getElementById('arenaMomentDifference');
    const phases = document.getElementById('arenaMomentPhases');
    const swap = document.getElementById('btnSwapReplayMoments');
    const empty = [];
    const moments = new Map();
    let displayed;
    let displayedBookmarks;

    function showDifference() {
      if (!panel.open || !displayed?.events.length) return;
      const from = moments.get(earlier.value);
      const to = moments.get(later.value);
      if (!from || !to) return;
      const reversed = from.index > to.index || (from.index === to.index && from.step > to.step);
      swap.hidden = !reversed;
      if (reversed) {
        result.textContent = 'Choose an earlier moment before the later moment.';
        phases.hidden = true;
        return;
      }
      const cutoff = ({ index, step }) => index >= 0 && step < displayed.events[index].steps.length ? index - 1 : index;
      const first = cutoff(from);
      const last = cutoff(to);
      const summary = (lost, gained, unit) => [
        lost ? `${lost} ${unit} lost` : '', gained ? `${gained} ${unit} recovered` : ''
      ].filter(Boolean).join(' · ');
      result.innerHTML = ['A', 'B'].map((side) => {
        const before = ARENA_REPLAY.snapshotBefore(displayed, first + 1, side);
        const after = ARENA_REPLAY.snapshotBefore(displayed, last + 1, side);
        let previous = before;
        let lostHp = 0, recoveredHp = 0, lostModels = 0, recoveredModels = 0;
        for (let index = first + 1; index <= last; index++) {
          const snapshot = displayed.events[index]['snapshot' + side];
          lostHp += Math.max(0, previous.hp - snapshot.hp);
          recoveredHp += Math.max(0, snapshot.hp - previous.hp);
          lostModels += Math.max(0, previous.models - snapshot.models);
          recoveredModels += Math.max(0, snapshot.models - previous.models);
          previous = snapshot;
        }
        const changes = [summary(lostHp, recoveredHp, 'W'), summary(lostModels, recoveredModels, 'models')].filter(Boolean);
        return `<div><strong>Unit ${side}</strong><span>${before.hp} → ${after.hp} wounds · ${before.models} → ${after.models} models</span>
          <small>${changes.join(' · ') || 'No change recorded'}</small></div>`;
      }).join('');
      const maps = [from, to].map(({ index, step }) => {
        const event = displayed.events[index];
        return new Map(replayAttackPhases(event).filter((phase) => phase.ready <= step)
          .map((phase) => [phase.label, { ...phase, index }]));
      });
      const labels = ['Attacks', 'Hits', 'Wounds', 'Saves made', 'Unsaved wounds', 'Damage dealt', 'Feel No Pain'];
      const rows = labels.map((label) => ({ label, before: maps[0].get(label), after: maps[1].get(label) }))
        .filter(({ before, after }) => before || after);
      phases.hidden = false;
      if (!rows.length) {
        phases.textContent = 'No attack phases are resolved at the selected moments.';
        return;
      }
      const change = ({ before, after }) => before && after ? Math.abs(after.value - before.value) : 0;
      const largest = Math.max(...rows.map(change));
      const cell = (phase, moment) => {
        if (!phase) return '<td>—</td>';
        return phase.step < 0 ? `<td>${phase.value}</td>` : `<td><button type="button" class="btn btn-sm"
          data-moment-event="${phase.index}" data-moment-step="${phase.step}"
          aria-label="Inspect ${moment} ${phase.label.toLowerCase()} rolls">${phase.value}</button></td>`;
      };
      phases.innerHTML = `<table aria-label="Replay phase comparison"><caption>Attack phases at selected moments</caption>
        <thead><tr><th scope="col">Phase</th><th scope="col">Earlier</th><th scope="col">Later</th></tr></thead>
        <tbody>${rows.map((row) => `<tr><th scope="row">${row.label}
          ${row.before && row.after && row.before.value !== row.after.value
            ? `<small>${targetDelta.format(row.after.value - row.before.value)}${change(row) === largest ? ' · Largest count change' : ''}</small>` : ''}</th>
          ${cell(row.before, 'earlier')}${cell(row.after, 'later')}</tr>`).join('')}</tbody></table>
        <p>Choose a count to inspect its rolls. A dash means the phase has no result at that moment.</p>`;
    }

    function refresh() {
      const timeline = state.arena.timeline;
      const bookmarks = arenaReplayVersions.get(timeline)?.bookmarks ?? empty;
      if (!panel.open || !timeline?.events.length || (displayed === timeline && displayedBookmarks === bookmarks)) return;
      const sameTimeline = displayed === timeline;
      const firstValue = earlier.value;
      const lastValue = later.value;
      displayed = timeline;
      displayedBookmarks = bookmarks;
      moments.clear();
      const choices = new DocumentFragment();
      const add = (key, label, index, step) => {
        moments.set(key, { index, step });
        choices.append(new Option(label, key));
      };
      add('start', timeline.clipStart ? 'Start of segment' : 'Start of battle', -1, -1);
      const eventNumber = (index) => (timeline.clipStart ?? 1) + index;
      for (const bookmark of bookmarks) {
        const event = timeline.events[bookmark.eventIndex];
        const step = event.steps[bookmark.stepIndex]?.label;
        const position = step ? `Event ${eventNumber(bookmark.eventIndex)} · ${step}` : `After event ${eventNumber(bookmark.eventIndex)}`;
        add(`bookmark-${bookmark.id}`, `Bookmark · ${bookmark.name} · ${position}`, bookmark.eventIndex, bookmark.stepIndex);
      }
      timeline.events.forEach((event, index) => {
        add(`event-${index}`, `After event ${eventNumber(index)} · ${event.weaponName}`, index, event.steps.length);
      });
      earlier.replaceChildren(choices.cloneNode(true));
      later.replaceChildren(choices);
      earlier.value = sameTimeline && moments.has(firstValue) ? firstValue : 'start';
      later.value = sameTimeline && moments.has(lastValue) ? lastValue : `event-${timeline.events.length - 1}`;
      showDifference();
    }
    panel.addEventListener('toggle', refresh);
    earlier.addEventListener('change', showDifference);
    later.addEventListener('change', showDifference);
    phases.addEventListener('click', (event) => {
      const button = event.target.closest('[data-moment-event]');
      if (!button || displayed !== state.arena.timeline) return;
      inspectDice(displayed, [Number(button.dataset.momentEvent)], 0, button, false, Number(button.dataset.momentStep));
    });
    swap.addEventListener('click', () => {
      [earlier.value, later.value] = [later.value, earlier.value];
      showDifference();
      earlier.focus({ preventScroll: true });
    });
    return refresh;
  }

  function bindReplayStretchComparison(inspectDice) {
    const panel = document.getElementById('arenaReplayStretches');
    const inputs = ['arenaStretchAFirst', 'arenaStretchALast', 'arenaStretchBFirst', 'arenaStretchBLast'].map((id) => document.getElementById(id));
    const side = document.getElementById('arenaStretchSide');
    const result = document.getElementById('arenaStretchResults');
    const evidence = document.getElementById('arenaStretchEvidence');
    const evidenceStatus = document.getElementById('arenaStretchEvidenceStatus');
    const chooser = document.getElementById('arenaStretchEvent');
    const inspect = document.getElementById('btnInspectStretchEvent');
    let timeline;
    let contributions;
    let chosenSteps;
    const eventLabel = (index) => {
      const event = timeline.events[index];
      return `Event ${(timeline.clipStart ?? 1) + index} · Round ${event.round} · ${event.phase} · Unit ${event.side} · ${event.weaponName}`;
    };

    function summarize(first, last) {
      const totals = [0, 0, 0];
      const sources = [[], [], [], []];
      const checks = new Map();
      let events = 0;
      for (let index = first; index <= last; index++) {
        const event = timeline.events[index];
        if (side.value && event.side !== side.value) continue;
        events++;
        const values = [event.damageDealt || 0, ...['A', 'B'].map((unit) =>
          Math.max(0, ARENA_REPLAY.snapshotBefore(timeline, index, unit).models - event[`snapshot${unit}`].models))];
        values.forEach((value, metric) => {
          totals[metric] += value;
          if (value > 0) sources[metric].push(index);
        });
        for (const { lost, checked, lossLabel, step } of replayAttackPhases(event)) {
          if (!(checked > 0) || !Number.isFinite(lost) || lost > checked) continue;
          if (!checks.has(lossLabel)) checks.set(lossLabel, { lost: 0, checked: 0, sources: [], steps: new Map(), label: lossLabel });
          const phase = checks.get(lossLabel);
          phase.lost += lost;
          phase.checked += checked;
          if (lost > 0) {
            phase.sources.push(index);
            if (step >= 0) phase.steps.set(index, step);
          }
        }
      }
      const bottleneck = [...checks.values()].sort((a, b) => b.lost / b.checked - a.lost / a.checked)[0];
      const tied = bottleneck?.lost > 0 ? [...checks.values()].filter((phase) =>
        phase.lost * bottleneck.checked === bottleneck.lost * phase.checked) : [];
      const bottleneckLabel = bottleneck?.lost > 0
        ? `${bottleneck.label} · ${targetPercent.format(bottleneck.lost / bottleneck.checked)}${tied.length > 1 ? ' · tied' : ''}`
        : bottleneck ? 'No losses at recorded checks' : 'No recorded checks';
      sources[3] = [...new Set(tied.flatMap((phase) => phase.sources))].sort((a, b) => a - b);
      const steps = new Map(tied.flatMap((phase) => Array.from(phase.steps)));
      return { values: [...totals, bottleneckLabel], sources, steps, events };
    }

    function paint() {
      evidence.hidden = true;
      contributions = null;
      chosenSteps = null;
      if (!timeline?.events.length) return;
      const [a, b, c, d] = inputs.map((input) => Number(input.value));
      if (a > b || c > d) {
        result.textContent = 'Choose each last event at or after its first event.';
        return;
      }
      contributions = [summarize(a, b), summarize(c, d)];
      result.innerHTML = `<table aria-label="Replay stretch comparison">
        <thead><tr><th scope="col">Outcome</th><th scope="col">Stretch A</th><th scope="col">Stretch B</th></tr></thead><tbody>
        <tr><th scope="row">Events included</th>${contributions.map(({ events }) => `<td>${events || 'None match'}</td>`).join('')}</tr>
        ${['Damage dealt', 'Unit A models lost', 'Unit B models lost', 'Attack bottleneck'].map((label, metric) =>
          `<tr><th scope="row">${label}</th>${contributions.map(({ values, sources, events }, block) => `<td>${sources[metric].length
            ? `<button type="button" class="btn btn-sm" data-stretch-block="${block}" data-stretch-metric="${metric}" aria-expanded="false" aria-controls="arenaStretchEvidence"
              aria-label="Show stretch ${block ? 'B' : 'A'} ${label.toLowerCase()} events">${values[metric]}</button>` : events ? values[metric] : '—'}</td>`).join('')}</tr>`).join('')}
        </tbody></table>`;
    }

    function refresh() {
      const recording = state.arena.timeline;
      if (!panel.open || timeline === recording || !recording?.events.length) return;
      timeline = recording;
      inputs.forEach((input, index) => {
        input.replaceChildren(...timeline.events.map((_, event) => new Option(eventLabel(event), event)));
        input.value = index < 2 ? '0' : String(timeline.events.length - 1);
      });
      paint();
    }

    panel.addEventListener('toggle', refresh);
    for (const input of [...inputs, side]) input.addEventListener('change', paint);
    result.addEventListener('click', (event) => {
      const button = event.target.closest('[data-stretch-metric]');
      if (!button || !contributions) return;
      const { stretchBlock, stretchMetric } = button.dataset;
      const stretch = contributions[Number(stretchBlock)];
      const indices = stretch.sources[Number(stretchMetric)];
      const active = result.querySelector('[aria-expanded="true"]');
      active?.setAttribute('aria-expanded', 'false');
      if (active === button) {
        evidence.hidden = true;
        return;
      }
      button.setAttribute('aria-expanded', 'true');
      chosenSteps = stretchMetric === '3' ? stretch.steps : null;
      chooser.replaceChildren(...indices.map((index) => new Option(eventLabel(index), index)));
      evidence.hidden = false;
      evidenceStatus.textContent = `${indices.length} contributing ${indices.length === 1 ? 'event' : 'events'}`;
      chooser.focus({ preventScroll: true });
      evidence.scrollIntoView({ block: 'nearest' });
    });
    inspect.addEventListener('click', () => {
      if (timeline !== state.arena.timeline || !chooser.options.length) return;
      const indices = [...chooser.options].map((option) => Number(option.value));
      inspectDice(timeline, indices, chooser.selectedIndex, inspect, false, chosenSteps?.get(Number(chooser.value)) ?? null);
    });
    return refresh;
  }

  function bindArenaTimeline() {
    const panel = document.getElementById('arenaTimeline');
    const round = document.getElementById('arenaTimelineRound');
    const filter = document.getElementById('arenaTimelineFilter');
    const side = document.getElementById('arenaTimelineSide');
    const weapon = document.getElementById('arenaTimelineWeapon');
    const eventSelect = document.getElementById('arenaTimelineEvent');
    const seek = document.getElementById('arenaTimelineSeek');
    const position = document.getElementById('arenaTimelinePosition');
    const previous = document.getElementById('btnArenaBackStep');
    const dockPrevious = document.querySelector('[data-playback="back"]');
    const moment = document.getElementById('btnShareReplayMoment');
    const recap = document.getElementById('arenaReplayRecap');
    const recapBody = document.getElementById('arenaReplayRecapBody');
    const previousMatch = document.getElementById('btnPrevReplayMatch');
    const nextMatch = document.getElementById('btnNextReplayMatch');
    const resetFilters = document.getElementById('btnResetReplayFilters');
    const results = document.getElementById('arenaEventResults');
    const resultList = document.getElementById('arenaEventResultList');
    const moreResults = document.getElementById('btnMoreEventResults');
    const clip = document.getElementById('arenaReplayClip');
    const clipFirst = document.getElementById('arenaReplayClipStart');
    const clipLast = document.getElementById('arenaReplayClipEnd');
    const inspectDice = openReplayInspector = bindDiceInspector();
    const refreshMoments = bindReplayMomentComparison(inspectDice);
    const refreshStretches = bindReplayStretchComparison(inspectDice);
    document.getElementById('arenaReplayExpected').addEventListener('toggle', renderReplayBenchmark);
    let timeline;
    let recapTimeline;
    let clipTimeline;
    let resultLimit = 12;
    let matchingEvents = [];
    const matchingSteps = new Map();
    const weaponKey = (event) => event.phase === 'charge' ? '' : event.weaponId || event.rawWeaponName || event.weaponName;

    function rebuildWeapons() {
      const selected = weapon.value;
      const selectedLabel = weapon.selectedOptions[0]?.text.replace(/ · Other side$/, '');
      const weapons = new Map();
      for (const event of timeline?.events || []) {
        if (side.value && event.side !== side.value) continue;
        const key = weaponKey(event);
        if (key) weapons.set(key, event.rawWeaponName || event.weaponName);
      }
      weapon.replaceChildren(new Option('All weapons', ''));
      for (const [key, name] of weapons) weapon.add(new Option(name, key));
      if (selected && !weapons.has(selected)) weapon.add(new Option(`${selectedLabel} · Other side`, selected));
      weapon.value = selected;
      weapon.disabled = weapon.options.length <= 1;
    }

    function matchAfter(index, arena) {
      return index > arena.eventIndex || (index === arena.eventIndex && matchingSteps.get(index) > arena.stepIndex);
    }

    function matchBefore(index, arena) {
      return index < arena.eventIndex || (index === arena.eventIndex && matchingSteps.get(index) < arena.stepIndex);
    }

    function jumpToMatch(index) {
      if (index != null) state.arena.jumpToEvent(index, matchingSteps.get(index));
    }

    function eventLabel(event, index) {
      return `Event ${(timeline.clipStart ?? 1) + index} · R${event.round} · Unit ${event.side} · ${event.weaponName}`;
    }

    function updateClipSelection() {
      const count = Number(clipLast.value) - Number(clipFirst.value) + 1;
      document.getElementById('arenaReplayClipCount').textContent = count > 0
        ? `${count} ${count === 1 ? 'event' : 'events'} selected` : '';
      document.getElementById('arenaReplayClipStatus').textContent = '';
    }

    function renderClipOptions() {
      if (!clip.open || !timeline?.events.length || clipTimeline === timeline) return;
      clipTimeline = timeline;
      const choices = timeline.events.map((event, index) => new Option(eventLabel(event, index), String(index)));
      clipFirst.replaceChildren(...choices);
      clipLast.replaceChildren(...choices.map((option) => option.cloneNode(true)));
      clipLast.value = String(choices.length - 1);
      updateClipSelection();
    }

    function renderEventResults() {
      if (!results.open || !timeline?.events.length) return;
      resultList.innerHTML = matchingEvents.slice(0, resultLimit).map((index) => {
        const event = timeline.events[index];
        const impact = ['A', 'B'].map((unitSide) => {
          const before = ARENA_REPLAY.snapshotBefore(timeline, index, unitSide);
          const after = event['snapshot' + unitSide];
          return `<span>${unitSide} · ${before.hp} → ${after.hp} wounds · ${before.models} → ${after.models} models</span>`;
        }).join('');
        const restored = ['A', 'B'].reduce((total, unitSide) => total + Math.max(0,
          event['snapshot' + unitSide].hp - ARENA_REPLAY.snapshotBefore(timeline, index, unitSide).hp), 0);
        const summary = event.phase === 'charge' ? (event.chargeSucceeded ? 'Charge succeeded' : 'Charge failed')
          : restored > 0 ? `${restored} ${restored === 1 ? 'wound' : 'wounds'} restored`
          : [`${event.damageDealt || 0} damage dealt`, event.hazardFails && `${event.hazardFails} Hazardous failed`].filter(Boolean).join(' · ');
        const action = event.steps.some((step) => step.dice.length) ? 'Inspect dice' : 'View result';
        return `<li><strong>${esc(eventLabel(event, index))}</strong><small>${esc(summary)}</small>
          <div class="arena-event-impact">${impact}</div>
          <button type="button" class="btn btn-sm" data-event-dice="${index}" aria-label="${action} for event ${(timeline.clipStart ?? 1) + index}">${action}</button></li>`;
      }).join('') || '<li>No events match the selected filters.</li>';
      moreResults.hidden = matchingEvents.length <= resultLimit;
    }

    function renderRecap() {
      if (!recap.open || !timeline?.events.length || recapTimeline === timeline) return;
      recapTimeline = timeline;
      const { unitA, unitB } = state.arena;
      const { rounds, firstCasualty, biggestHit, firstCharge } = ARENA_REPLAY.battleRecap(timeline);
      const jump = (label, index) => `<button type="button" class="btn btn-sm" data-recap-event="${index}">${esc(label)}</button>`;
      const moments = new Map();
      if (firstCasualty >= 0) moments.set(firstCasualty, 'First casualties');
      if (biggestHit >= 0) moments.set(biggestHit, [moments.get(biggestHit), 'Biggest hit'].filter(Boolean).join(' · '));
      if (firstCharge >= 0) moments.set(firstCharge, [moments.get(firstCharge), 'First successful charge'].filter(Boolean).join(' · '));
      recapBody.innerHTML = `
        <div class="arena-recap-units">
          <div><strong>A · ${esc(unitA.name)}</strong><span>${ARENA_REPLAY.snapshotBefore(timeline, 0, 'A').hp} → ${timeline.remHpA} wounds</span></div>
          <div><strong>B · ${esc(unitB.name)}</strong><span>${ARENA_REPLAY.snapshotBefore(timeline, 0, 'B').hp} → ${timeline.remHpB} wounds</span></div>
        </div>
        ${moments.size ? `<div class="arena-controls arena-recap-jumps">${[...moments].map(([index, label]) => {
          const event = timeline.events[index];
          return jump(`${label} · R${event.round} · ${event.weaponName}`, index);
        }).join('')}</div>` : ''}
        <table aria-label="Casualties by round">
          <thead><tr><th scope="col">Round</th><th scope="col">A slain</th><th scope="col">B slain</th></tr></thead>
          <tbody>${rounds.map((round) => `<tr><th scope="row">${jump(`Round ${round.round}`, round.first)}</th>
            <td>${round.slainA}</td><td>${round.slainB}</td></tr>`).join('')}</tbody>
        </table>`;
    }
    function rebuildEvents() {
      const choices = document.createDocumentFragment();
      matchingEvents = [];
      matchingSteps.clear();
      timeline?.events.forEach((event, index) => {
        if (round.value && Number(round.value) !== event.round) return;
        if (side.value && side.value !== event.side) return;
        if (weapon.value && weapon.value !== weaponKey(event)) return;
        const step = ARENA_REPLAY.highlightStep(timeline, index, filter.value);
        if (step === null) return;
        const slain = ARENA_REPLAY.eventCasualties(timeline, index);
        const detail = event.steps[step]?.label || (slain ? `${slain} slain` : '');
        const label = `R${event.round} · ${event.side} · ${event.weaponName}${detail ? ` · ${detail}` : ''}`;
        choices.append(new Option(label, String(index)));
        matchingEvents.push(index);
        matchingSteps.set(index, step);
      });
      const hasMatches = choices.childNodes.length > 0;
      eventSelect.replaceChildren(new Option(hasMatches ? 'Select an event' : 'No matching events', ''), choices);
      eventSelect.disabled = !hasMatches;
      resetFilters.hidden = !round.value && !side.value && !weapon.value && filter.value === 'all';
      resultLimit = 12;
      renderEventResults();
    }

    function render(arena) {
      if (timeline !== arena.timeline) {
        const inspector = document.getElementById('arenaDiceInspector');
        if (inspector.open) inspector.close();
        timeline = arena.timeline;
        recapTimeline = null;
        recapBody.textContent = '';
        panel.hidden = !timeline?.events.length;
        const rounds = new Set(timeline?.events.map((event) => event.round));
        round.replaceChildren(new Option('All rounds', ''));
        for (const num of rounds) round.add(new Option(`Round ${num}`, String(num)));
        round.disabled = rounds.size <= 1;
        filter.value = 'all';
        side.replaceChildren(new Option('Both sides', ''),
          new Option(`A · ${arena.unitA?.name || 'Unit A'}`, 'A'),
          new Option(`B · ${arena.unitB?.name || 'Unit B'}`, 'B'));
        weapon.value = '';
        rebuildWeapons();
        seek.max = timeline?.events.length || 1;
        seek.disabled = panel.hidden;
        rebuildEvents();
        renderRecap();
        renderClipOptions();
      }
      const noEvent = arena.eventIndex < 0 || panel.hidden;
      previous.disabled = dockPrevious.disabled = moment.disabled = noEvent;
      if (panel.hidden) return;
      const index = arena.eventIndex;
      previousMatch.disabled = !matchingEvents.some((match) => matchBefore(match, arena));
      nextMatch.disabled = !matchingEvents.some((match) => matchAfter(match, arena));
      position.textContent = `${index + 1} / ${timeline.events.length}`;
      eventSelect.value = matchingSteps.get(index) === arena.stepIndex ? String(index) : '';
      seek.value = index + 1;
      setSeekLabel(index, arena.stepIndex);
    }

    function setSeekLabel(index, stepIndex) {
      const event = timeline?.events[index];
      const step = event && stepIndex >= 0
        ? (event.steps[stepIndex]?.label || 'Resolved') : '';
      const suffix = step ? ` · ${step}` : '';
      const label = event ? `Event ${(timeline.clipStart ?? 1) + index}, round ${event.round}, ${event.weaponName}${suffix}`
        : timeline.clipStart ? 'Start of segment' : 'Start of battle';
      seek.setAttribute('aria-valuetext', label);
      document.getElementById('arenaTimelineCurrent').textContent = label;
    }

    round.addEventListener('change', () => {
      state.arena.stopPlayback();
      rebuildEvents();
      const firstMatch = eventSelect.options[1];
      if (round.value && firstMatch) jumpToMatch(Number(firstMatch.value));
      else render(state.arena);
    });
    filter.addEventListener('change', () => {
      state.arena.stopPlayback();
      rebuildEvents();
      render(state.arena);
    });
    side.addEventListener('change', () => {
      state.arena.stopPlayback();
      rebuildWeapons();
      rebuildEvents();
      render(state.arena);
    });
    weapon.addEventListener('change', () => {
      state.arena.stopPlayback();
      rebuildEvents();
      render(state.arena);
    });
    resetFilters.addEventListener('click', () => {
      state.arena.stopPlayback();
      round.value = side.value = weapon.value = '';
      filter.value = 'all';
      rebuildWeapons();
      rebuildEvents();
      render(state.arena);
      filter.focus({ preventScroll: true });
    });
    eventSelect.addEventListener('change', () => {
      if (eventSelect.value !== '') jumpToMatch(Number(eventSelect.value));
    });
    previousMatch.addEventListener('click', () => jumpToMatch(matchingEvents.findLast((index) => matchBefore(index, state.arena))));
    nextMatch.addEventListener('click', () => jumpToMatch(matchingEvents.find((index) => matchAfter(index, state.arena))));
    seek.addEventListener('input', () => {
      state.arena.stopPlayback();
      setSeekLabel(Number(seek.value) - 1);
    });
    seek.addEventListener('change', () => {
      const index = Number(seek.value) - 1;
      if (index < 0) state.arena.resetToStart();
      else state.arena.jumpToEvent(index);
    });
    recap.addEventListener('toggle', renderRecap);
    clip.addEventListener('toggle', renderClipOptions);
    clipFirst.addEventListener('change', updateClipSelection);
    clipLast.addEventListener('change', updateClipSelection);
    document.getElementById('btnPreviewReplaySegment').addEventListener('click', (event) => {
      const from = Number(clipFirst.value);
      const through = Number(clipLast.value);
      if (from > through) {
        document.getElementById('arenaReplayClipStatus').textContent = 'Choose a last event at or after the first event.';
        return;
      }
      inspectDice(timeline, Array.from({ length: through - from + 1 }, (_, index) => from + index), 0, event.currentTarget, true);
    });
    results.addEventListener('toggle', renderEventResults);
    moreResults.addEventListener('click', () => {
      const firstNew = matchingEvents[resultLimit];
      resultLimit += 12;
      renderEventResults();
      resultList.querySelector(`[data-event-dice="${firstNew}"]`)?.focus({ preventScroll: true });
    });
    resultList.addEventListener('click', (event) => {
      const button = event.target.closest('[data-event-dice]');
      if (!button) return;
      inspectDice(timeline, matchingEvents, matchingEvents.indexOf(Number(button.dataset.eventDice)), button);
    });
    recapBody.addEventListener('click', (event) => {
      const button = event.target.closest('[data-recap-event]');
      if (button) state.arena.jumpToEvent(Number(button.dataset.recapEvent));
    });
    const renderBookmarks = bindArenaBookmarks(refreshMoments);
    return (arena) => {
      render(arena);
      renderBookmarks(arena);
      refreshMoments();
      refreshStretches();
      renderReplayBenchmark();
      rememberReplayProgress(arena);
    };
  }

  function bindArenaPlaybackDock() {
    const dock = document.getElementById('arenaPlaybackDock');
    const controls = document.getElementById('arenaPlaybackControls');
    const timeline = document.getElementById('arenaTimeline');
    const console = document.getElementById('arenaDiceConsole');
    const mobile = window.matchMedia('(max-width: 680px), (max-height: 500px) and (pointer: coarse)');
    const visible = new Map();
    const refresh = () => {
      const hide = !mobile.matches || state.appView !== 'arena' || !state.arena.timeline?.events.length
        || Boolean(visible.get(controls)) || !(visible.get(timeline) || visible.get(console));
      if (dock.hidden !== hide) dock.hidden = hide;
    };
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) visible.set(entry.target, entry.isIntersecting);
      refresh();
    }, { rootMargin: '-84px 0px -45px 0px' });
    for (const element of [controls, timeline, console]) observer.observe(element);
    mobile.addEventListener('change', refresh);
    dock.addEventListener('click', (event) => {
      const command = event.target.closest('[data-playback]')?.dataset.playback;
      if (command === 'timeline') {
        timeline.open = true;
        timeline.querySelector('summary').focus({ preventScroll: true });
        timeline.scrollIntoView({ block: 'start' });
        return;
      }
      const id = { play: 'btnArenaPlay', back: 'btnArenaBackStep', step: 'btnArenaStep', result: 'btnArenaSkip' }[command];
      if (id) document.getElementById(id).click();
    });
    return refresh;
  }

  function captureDisplayedReplay(startAt, bookmarks, segment) {
    const { mode, unitA, unitB, options, timeline } = state.arena;
    const recording = { ...arenaReplayVersions.get(timeline), mode, unitA, unitB, options, timeline, startAt, bookmarks };
    return segment ? ARENA_REPLAY.clip(recording, segment.from, segment.through) : ARENA_REPLAY.capture(recording);
  }

  function saveArenaReplay(replay, name) {
    const { unitA, unitB, mode, timeline } = replay;
    const winner = timeline.winner === 'A' ? unitA.name : unitB.name;
    const outcome = timeline.clipStart ? `Segment · Events ${timeline.clipStart}–${timeline.clipStart + timeline.events.length - 1}` : isDuelMode(mode)
      ? (timeline.winner === 'draw' ? 'Draw' : `${winner} wins`)
      : `${timeline.remHpB} target wounds left`;
    return window.W40K_ARENA_LIBRARY.save('replay', name, {
      summary: `${unitA.name} vs ${unitB.name} · ${outcome}`,
      battleDate: replay.recordedAt,
      bookmarkedStart: Boolean(replay.startAt),
      ...(replay.bookmarks?.length ? { bookmarksUpdatedAt: Date.now() } : {})
    }, ARENA_REPLAY.serialize(replay));
  }

  function bindArenaBookmarks(refreshMoments) {
    const panel = document.getElementById('arenaReplayBookmarks');
    const form = document.getElementById('arenaBookmarkForm');
    const controls = form.querySelector('fieldset');
    const count = document.getElementById('arenaBookmarkCount');
    const position = document.getElementById('arenaBookmarkPosition');
    const status = document.getElementById('arenaBookmarkStatus');
    const list = document.getElementById('arenaBookmarkList');
    const order = document.getElementById('arenaBookmarkOrder');
    const orderField = document.getElementById('arenaBookmarkOrderField');
    const submit = form.querySelector('button[type="submit"]');
    const cancel = document.getElementById('btnCancelBookmarkEdit');
    const empty = [];
    let shownTimeline;
    let shownBookmarks;
    let shownOrder;
    let editing;
    let busy = false;

    function resetForm() {
      editing = null;
      form.reset();
    }

    function sameBookmark(a, b) {
      return a.id === b.id && a.eventIndex === b.eventIndex && a.stepIndex === b.stepIndex && a.name === b.name && a.note === b.note;
    }

    function focusBookmark(id) {
      const index = shownBookmarks.findIndex((item) => item.id === id);
      const action = list.querySelector(`[data-edit-bookmark="${index}"]`);
      (action ?? panel.querySelector('summary')).focus({ preventScroll: true });
    }

    function render(arena) {
      if (shownTimeline !== arena.timeline) {
        shownTimeline = arena.timeline;
        resetForm();
        status.textContent = '';
      }
      const bookmarks = arenaReplayVersions.get(shownTimeline)?.bookmarks ?? empty;
      const point = editing ?? arena;
      const event = shownTimeline?.events[point.eventIndex];
      const moment = event
        ? `Event ${(shownTimeline.clipStart ?? 1) + point.eventIndex} · ${event.steps[point.stepIndex]?.label || 'Result'}`
        : 'Choose a roll to bookmark.';
      if (position.textContent !== moment) position.textContent = moment;
      controls.disabled = busy || (!editing && arena.eventIndex < 0);
      cancel.hidden = !editing;
      submit.textContent = editing ? 'Save changes' : 'Save current moment';
      list.inert = busy;
      orderField.hidden = bookmarks.length < 2;
      if (shownBookmarks === bookmarks && shownOrder === order.value) return;
      shownBookmarks = bookmarks;
      shownOrder = order.value;
      count.textContent = bookmarks.length ? `(${bookmarks.length})` : '';
      const ordered = bookmarks.map((bookmark, index) => ({ ...bookmark, index }));
      if (order.value === 'battle') ordered.sort((a, b) => a.eventIndex - b.eventIndex || a.stepIndex - b.stepIndex);
      list.innerHTML = ordered.map(({ name, note, eventIndex, stepIndex, index }) => {
        const event = shownTimeline.events[eventIndex];
        return `<li><strong>${esc(name)}</strong><small>R${event.round} · ${esc(event.weaponName)} · ${esc(event.steps[stepIndex]?.label || 'Result')}</small>
          ${note ? `<p>${esc(note)}</p>` : ''}
          <div class="arena-controls">
            <button type="button" class="btn btn-sm" data-jump-bookmark="${index}">Jump</button>
            <button type="button" class="btn btn-sm" data-share-bookmark="${index}">Share moment</button>
            <button type="button" class="btn btn-sm" data-edit-bookmark="${index}" aria-label="Edit bookmark ${esc(name)}">Edit</button>
            <button type="button" class="btn btn-sm" data-delete-bookmark="${index}" aria-label="Delete bookmark ${esc(name)}">Delete</button>
          </div></li>`;
      }).join('');
    }

    async function saveChange(change, feedback, { resetDraft = false, focusId } = {}) {
      if (busy) return;
      const { timeline, eventIndex, stepIndex } = state.arena;
      const version = arenaReplayVersions.get(timeline);
      const store = window.W40K_ARENA_LIBRARY;
      const id = arenaReplayLibraryIds.get(timeline);
      busy = true;
      render(state.arena);
      let saved = false;
      try {
        let bookmarks;
        if (id) {
          const updated = await store.updateReplay(id, (json) => {
            const replay = ARENA_REPLAY.parse(json);
            bookmarks = change(replay.bookmarks ?? empty);
            return ARENA_REPLAY.serialize(ARENA_REPLAY.capture({ ...replay, bookmarks }));
          });
          if (!updated) throw new Error('This replay was removed from the library. Save a new copy to keep its bookmarks.');
        } else {
          bookmarks = change(version.bookmarks ?? empty);
          const replay = captureDisplayedReplay(version.startAt, bookmarks);
          const name = `${replay.unitA.name} vs ${replay.unitB.name}`.slice(0, 80);
          const libraryId = await saveArenaReplay(replay, name);
          arenaReplayLibraryIds.set(timeline, libraryId);
          if (replayInspectorViews.has(timeline)) saveReplayInspector(timeline, replayInspectorViews.get(timeline));
          rememberReplayProgress(state.arena.timeline === timeline ? state.arena : { timeline, eventIndex, stepIndex }, libraryId);
        }
        version.bookmarks = bookmarks;
        if (state.arena.timeline === timeline) refreshMoments();
        saved = true;
        if (shownTimeline === timeline) {
          if (resetDraft) resetForm();
          status.textContent = feedback;
        }
      } catch (error) {
        if (shownTimeline === timeline) status.textContent = error.message || 'Could not update these bookmarks.';
      } finally {
        busy = false;
        render(state.arena);
        if (saved && focusId !== undefined && shownTimeline === timeline && panel.open) focusBookmark(focusId);
      }
    }

    panel.addEventListener('toggle', () => {
      if (panel.open) state.arena.stopPlayback();
    });
    form.addEventListener('focusin', () => state.arena.stopPlayback());
    order.addEventListener('change', () => render(state.arena));
    cancel.addEventListener('click', () => {
      const focusId = editing?.id;
      resetForm();
      status.textContent = '';
      render(state.arena);
      focusBookmark(focusId);
    });
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const target = editing;
      const { eventIndex, stepIndex } = target ?? state.arena;
      if (eventIndex < 0) return;
      state.arena.stopPlayback();
      const fields = new FormData(form);
      const name = String(fields.get('name')).trim();
      const note = String(fields.get('note')).trim();
      if (!name) {
        status.textContent = 'Enter a bookmark name.';
        return;
      }
      const id = target?.id || Array.from(crypto.getRandomValues(new Uint32Array(4)), (value) => value.toString(36)).join('-');
      const bookmark = { eventIndex, stepIndex, name, note, id };
      saveChange((bookmarks) => {
        if (!target) return [...bookmarks, bookmark];
        const index = bookmarks.findIndex((item) => sameBookmark(item, target));
        if (index < 0) throw new Error('This bookmark changed in another tab. Reopen the replay to edit it.');
        return bookmarks.map((item, position) => position === index ? bookmark : item);
      }, target ? 'Bookmark updated.' : 'Bookmark saved to the Replay library.', { resetDraft: true, focusId: target?.id });
    });
    list.addEventListener('click', (event) => {
      const jump = event.target.closest('[data-jump-bookmark]');
      const remove = event.target.closest('[data-delete-bookmark]');
      const edit = event.target.closest('[data-edit-bookmark]');
      if (edit) {
        editing = shownBookmarks[Number(edit.dataset.editBookmark)];
        form.elements.name.value = editing.name;
        form.elements.note.value = editing.note;
        status.textContent = '';
        render(state.arena);
        form.elements.name.focus();
      }
      if (jump) {
        const { eventIndex, stepIndex } = shownBookmarks[Number(jump.dataset.jumpBookmark)];
        state.arena.jumpToEvent(eventIndex, stepIndex);
        const dice = document.getElementById('arenaDiceConsole');
        dice.focus({ preventScroll: true });
        dice.scrollIntoView({ block: 'start' });
      }
      if (remove) {
        const target = shownBookmarks[Number(remove.dataset.deleteBookmark)];
        const row = remove.closest('li');
        const adjacent = row.nextElementSibling ?? row.previousElementSibling;
        const adjacentIndex = adjacent?.querySelector('[data-edit-bookmark]')?.dataset.editBookmark;
        saveChange((bookmarks) => {
          const index = bookmarks.findIndex((item) => sameBookmark(item, target));
          if (index < 0) throw new Error('This bookmark changed in another tab. Reopen the replay to see the latest version.');
          return bookmarks.filter((_, position) => index !== position);
        }, 'Bookmark deleted.', { resetDraft: editing === target, focusId: shownBookmarks[adjacentIndex]?.id ?? '' });
      }
    });
    return render;
  }

  function bindArenaLibrary() {
    const store = window.W40K_ARENA_LIBRARY;
    const dialog = document.getElementById('arenaLibraryDialog');
    const title = document.getElementById('arenaLibraryTitle');
    const form = document.getElementById('arenaLibrarySave');
    const save = form.querySelector('button');
    const close = dialog.querySelector('form[method="dialog"] button');
    const name = document.getElementById('arenaLibraryName');
    const status = document.getElementById('arenaLibraryStatus');
    const list = document.getElementById('arenaLibraryEntries');
    const date = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
    let session;

    async function render(active) {
      try {
        const entries = await store.list(active.kind);
        if (session !== active || !dialog.open) return;
        list.innerHTML = entries.length ? entries.map((entry) => {
          const utcDate = Number.isFinite(Date.parse(entry.battleDate)) ? entry.battleDate : entry.savedAt;
          const pinned = active.kind === 'build' && state.compareSnapshot?.savedId === entry.id;
          const second = active.kind === 'build' && state.compareChallenger?.savedId === entry.id;
          const progress = active.kind === 'replay' && readReplayProgress(entry.id);
          const inspector = active.kind === 'replay' && readReplayInspector(entry.id);
          return `<li>
          <div class="arena-library-entry-title"><strong>${esc(entry.name)}</strong>
            ${pinned ? '<small>Pinned</small>' : ''}${second ? '<small>Second build</small>' : ''}
          </div>
          <small>${esc(entry.summary)} · <time datetime="${esc(utcDate)}">${date.format(new Date(utcDate))}</time></small>
          ${progress ? `<small>${esc(progress.label)}</small>` : ''}
          <div class="arena-controls">
            ${!progress || entry.bookmarkedStart !== false ? `
              <button type="button" class="btn btn-sm" data-library-action="open" data-library-id="${esc(entry.id)}" ${active.kind === 'build' ? `aria-pressed="${pinned}"` : ''}>${active.kind === 'build' ? 'Use as pin' : 'Open'}</button>` : ''}
            ${progress ? `
              <button type="button" class="btn btn-sm" data-library-action="resume" data-library-id="${esc(entry.id)}">Resume</button>
              <button type="button" class="btn btn-sm" data-library-action="restart" data-library-id="${esc(entry.id)}">Start over</button>` : ''}
            ${inspector ? `<button type="button" class="btn btn-sm" data-library-action="inspect" data-library-id="${esc(entry.id)}">Resume dice inspector</button>` : ''}
            ${active.kind === 'build' ? `
              <button type="button" class="btn btn-sm" data-library-action="compare" data-library-id="${esc(entry.id)}" aria-pressed="${second}">Use as second build</button>
              <button type="button" class="btn btn-sm" data-library-action="load" data-library-id="${esc(entry.id)}">Load Unit A</button>` : ''}
            <button type="button" class="btn btn-sm" data-library-action="delete" data-library-id="${esc(entry.id)}" aria-label="Delete ${esc(entry.name)}">Delete</button>
          </div>
        </li>`;
        }).join('') : `<li>No saved ${({ replay: 'replays', build: 'builds', comparison: 'comparisons' })[active.kind]} yet.</li>`;
      } catch {
        if (session === active) status.textContent = 'Saved items are unavailable on this device.';
      }
    }

    function open(kind) {
      const replay = kind === 'replay';
      const comparison = kind === 'comparison';
      title.textContent = replay ? 'Replay library' : comparison ? 'Saved comparisons' : 'Saved builds';
      save.textContent = `Save ${kind}`;
      save.disabled = close.disabled = false;
      list.removeAttribute('aria-busy');
      const canSave = replay ? state.arena.timeline?.events.length > 0 : Boolean(state.compareSnapshot);
      form.hidden = !canSave;
      name.value = (replay ? `${state.arena.unitA.name} vs ${state.arena.unitB.name}`
        : comparison && canSave ? `${state.compareSnapshot.unit.name} vs ${(state.compareChallenger?.unit ?? state.attacker).name}`
          : state.compareSnapshot?.unit.name || '').slice(0, 80);
      const bookmark = replay && arenaReplayVersions.get(state.arena.timeline)?.startAt;
      status.textContent = bookmark ? 'This replay will open at its bookmarked moment.'
        : !canSave ? (replay ? 'Roll a battle to save a replay.' : `Pin Unit A to save a ${kind}.`)
          : kind === 'build' ? 'Save build adds a copy of the pinned build.' : '';
      list.textContent = '';
      session = { kind, busy: false };
      if (replay) state.arena.stopPlayback();
      dialog.showModal();
      render(session);
    }

    async function run(active, message, writing, action) {
      if (active.busy) return;
      active.busy = true;
      save.disabled = true;
      close.disabled = writing;
      list.setAttribute('aria-busy', 'true');
      status.textContent = message;
      try {
        await action();
      } catch (err) {
        if (session === active) status.textContent = err.name === 'QuotaExceededError'
          ? 'This device is out of space for new saves.' : (err.message || 'Could not update the library.');
      } finally {
        active.busy = false;
        if (session === active) {
          list.removeAttribute('aria-busy');
          save.disabled = close.disabled = false;
        }
      }
    }

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const active = session;
      const label = name.value.trim();
      if (!label) {
        status.textContent = 'Enter a name for this save.';
        return;
      }
      run(active, 'Saving on this device…', true, async () => {
        if (active.kind === 'replay') {
          const timeline = state.arena.timeline;
          const { startAt, bookmarks } = arenaReplayVersions.get(timeline);
          const replay = captureDisplayedReplay(startAt, bookmarks);
          arenaReplayLibraryIds.set(timeline, await saveArenaReplay(replay, label));
          if (replayInspectorViews.has(timeline)) saveReplayInspector(timeline, replayInspectorViews.get(timeline));
          if (state.arena.timeline === timeline) rememberReplayProgress(state.arena);
        } else if (active.kind === 'comparison') {
          if (!comparisonScenarioInputsValid()) throw new Error('Correct Scenario B distance or wounds before saving.');
          if (!document.getElementById('quickCompareWounds').validity.valid) throw new Error('Correct Scenario A wounds before saving.');
          if (comparisonReliableChance() === null) throw new Error('Set a valid minimum chance before saving.');
          const setup = captureComparisonSetup();
          const summary = `${setup.first.unit.name} vs ${setup.second.unit.name} · Defender ${setup.matchup.defender.name}`;
          await store.save('comparison', label, { summary }, setup);
        } else {
          const { savedId, savedName, ...build } = state.compareSnapshot;
          await store.save('build', label, { summary: build.summary }, build);
        }
        if (session === active) status.textContent = 'Saved on this device.';
        await render(active);
      });
    });

    list.addEventListener('click', (event) => {
      const button = event.target.closest('[data-library-action]');
      const active = session;
      if (!button || !active || active.busy) return;
      const { libraryAction, libraryId } = button.dataset;
      if (libraryAction === 'delete' && !window.confirm('Delete this saved item?')) return;
      run(active, libraryAction === 'delete' ? 'Deleting…' : 'Opening…', libraryAction === 'delete', async () => {
        if (libraryAction === 'delete') {
          await store.remove(active.kind, libraryId);
          if (active.kind === 'replay') {
            clearReplayProgress(libraryId);
            try { localStorage.removeItem(replayInspectorKey(libraryId)); } catch { /* Optional local view. */ }
          }
          if (session === active) status.textContent = 'Saved item deleted.';
          await render(active);
          return;
        }
        const value = await store.read(active.kind, libraryId);
        if (!value) throw new Error('This saved item is incomplete. You can delete it from the library.');
        if (session !== active || !dialog.open) return;
        if (active.kind === 'replay') {
          const replay = await ARENA_REPLAY.readFile(new Blob([value]));
          if (session !== active || !dialog.open) return;
          let position = replay.startAt;
          if (libraryAction === 'restart') {
            clearReplayProgress(libraryId);
            position = null;
          }
          if (libraryAction === 'resume') {
            const progress = readReplayProgress(libraryId);
            const event = progress && replay.timeline.events[progress.eventIndex];
            if (event && progress.stepIndex <= event.steps.length) position = progress;
          }
          dialog.close();
          showArenaReplay(replay, '', position);
          arenaReplayLibraryIds.set(replay.timeline, libraryId);
          rememberReplayProgress(state.arena);
          if (libraryAction === 'inspect') {
            const restored = readReplayInspector(libraryId);
            const view = replayInspectorPosition(replay.timeline, restored);
            if (view) {
              openReplayInspector(replay.timeline, view.indices, view.position, document.getElementById('btnReplayLibrary'), false, view.step, restored.filter, view.roll);
            }
          }
        } else if (active.kind === 'comparison') {
          if (!validComparisonSetup(value)) throw new Error('This comparison cannot be opened.');
          openComparisonSetup(value, button.closest('li').querySelector('strong').textContent);
          dialog.close();
        } else {
          const savedName = button.closest('li').querySelector('strong').textContent;
          if (libraryAction === 'load') {
            loadPinnedArenaBuild(value);
            showToast(`Loaded ${savedName} into Unit A.`);
          } else if (libraryAction === 'compare') {
            state.compareChallenger = { ...value, savedId: libraryId, savedName };
            renderQuickComparison();
          } else {
            state.compareSnapshot = { ...value, savedId: libraryId, savedName };
            renderQuickComparison();
            if (state.activeDeck === 'compare') renderBuildComparePanel();
          }
          dialog.close();
        }
      });
    });

    document.getElementById('btnReplayLibrary').addEventListener('click', () => open('replay'));
    document.getElementById('btnBuildLibrary').addEventListener('click', () => open('build'));
    document.getElementById('btnComparisonLibrary').addEventListener('click', () => open('comparison'));
    dialog.addEventListener('cancel', (event) => { if (close.disabled) event.preventDefault(); });
    dialog.addEventListener('close', () => { if (!dialog.open) session = null; });
  }

  function clearReplayHash() {
    if (location.hash.startsWith('#replay=')) {
      history.replaceState(history.state, '', location.pathname + location.search);
    }
  }

  function updateArenaReplayBanner(timeline) {
    arenaReplayLoadId++;
    const recorded = importedArenaTimelines.has(timeline);
    const banner = document.getElementById('arenaReplayBanner');
    const wasRecorded = !banner.hidden;
    banner.hidden = !recorded;
    const stamp = recorded ? arenaReplayVersions.get(timeline) : null;
    document.getElementById('btnJumpToReplayMoment').hidden = !stamp?.startAt;
    document.getElementById('arenaReplayMatchup').textContent = recorded
      ? `${state.arena.unitA.name} vs ${state.arena.unitB.name}` : '';
    document.getElementById('arenaReplayVersion').textContent = stamp
      ? [timeline.clipStart && `Segment · Events ${timeline.clipStart}–${timeline.clipStart + timeline.events.length - 1}`,
        stamp.rulesVersion, stamp.dataVersion && `Data ${stamp.dataVersion}`, `App ${stamp.appVersion}`, stamp.customRules && 'Core rules overrides'].filter(Boolean).join(' · ')
      : '';
    const replayHash = importedReplayHashes.get(timeline);
    if (activeReplayHash && location.hash !== replayHash) {
      clearReplayHash();
    }
    activeReplayHash = replayHash && replayHash === location.hash ? replayHash : '';
    if (recorded !== wasRecorded) renderTargetOdds();
  }

  function focusArenaTitle() {
    document.getElementById('arenaTitle').focus({ preventScroll: true });
    document.getElementById('arenaSection').scrollIntoView({ block: 'start' });
  }

  function jumpToBookmarkedMoment() {
    const startAt = arenaReplayVersions.get(state.arena.timeline)?.startAt;
    if (!startAt) return;
    state.arena.jumpToEvent(startAt.eventIndex, startAt.stepIndex);
    focusReplayWounds();
  }

  function focusReplayWounds() {
    const hud = document.getElementById('arenaWoundsHud');
    hud.focus({ preventScroll: true });
    hud.scrollIntoView({ block: 'start' });
  }

  function showArenaReplay(replay, hash = '', position = replay.startAt) {
    const { appVersion, rulesVersion, dataVersion, customRules, recordedAt, timeline, startAt, bookmarks, benchmark } = replay;
    arenaReplayVersions.set(timeline, { appVersion, rulesVersion, dataVersion, customRules, recordedAt, startAt, bookmarks, benchmark });
    importedArenaTimelines.add(timeline);
    if (hash) importedReplayHashes.set(timeline, hash);
    if (!hash) clearReplayHash();
    if (state.appView !== 'arena') switchAppView('arena');
    state.arena.setMatchup({ ...replay, autoPlay: false });
    if (position) {
      document.getElementById('arenaTimeline').open = false;
      state.arena.jumpToEvent(position.eventIndex, position.stepIndex);
      focusReplayWounds();
    } else {
      focusArenaTitle();
    }
  }

  function restoreArenaMatchup() {
    state.arena.setMatchup({
      unitA: state.attacker, unitB: state.defender, options: state.options, mode: state.mode,
      timeline: state.timeline, duelSim: state.duelSim, autoPlay: false, recordHistory: false
    });
  }

  async function openIncomingArenaReplay() {
    const hash = location.hash;
    const loadId = ++arenaReplayLoadId;
    if (!hash.startsWith('#replay=')) {
      if (activeReplayHash) restoreArenaMatchup();
      return;
    }
    try {
      const replay = await ARENA_REPLAY.decode(hash.slice('#replay='.length));
      if (loadId === arenaReplayLoadId && location.hash === hash) showArenaReplay(replay, hash);
    } catch (err) {
      if (loadId !== arenaReplayLoadId || location.hash !== hash) return;
      if (activeReplayHash) history.replaceState(history.state, '', activeReplayHash);
      else clearReplayHash();
      showToast(err.message || 'Could not open this Arena replay link.');
    }
  }

  function bindArenaReplay() {
    const dialog = document.getElementById('arenaReplayDialog');
    const note = document.getElementById('arenaReplayShareNote');
    const link = document.getElementById('arenaReplayLink');
    const copy = document.getElementById('btnCopyArenaReplay');
    const share = document.getElementById('btnNativeShareArenaReplay');
    const download = document.getElementById('btnDownloadArenaReplay');
    const diceOnly = document.getElementById('btnDiceOnly');
    const battlefield = document.getElementById('arenaBattlefieldVisual');
    const diceOnlyKey = 'w40k_11th_dice_only';
    const setDiceOnly = (enabled) => {
      diceOnly.setAttribute('aria-pressed', String(enabled));
      battlefield.hidden = enabled;
      document.getElementById('selArenaBiome').hidden = enabled;
      state.arena.clearCombatEffects();
    };
    try { setDiceOnly(localStorage.getItem(diceOnlyKey) === '1'); } catch { /* Storage may be unavailable. */ }
    diceOnly.addEventListener('click', () => {
      const enabled = diceOnly.getAttribute('aria-pressed') !== 'true';
      setDiceOnly(enabled);
      try { localStorage.setItem(diceOnlyKey, enabled ? '1' : '0'); } catch { /* Storage may be unavailable. */ }
    });
    let prepared = null;

    const shareReplay = async (startAt, segment) => {
      const { timeline } = state.arena;
      if (!timeline?.events.length) {
        showToast('Roll a battle before sharing a replay.');
        return;
      }
      try {
        const replay = captureDisplayedReplay(startAt, undefined, segment);
        const json = ARENA_REPLAY.serialize(replay);
        const shareSession = { json };
        prepared = shareSession;
        state.arena.stopPlayback();
        link.hidden = copy.hidden = share.hidden = true;
        link.value = '';
        note.textContent = 'Preparing the replay link…';
        dialog.showModal();
        const token = await ARENA_REPLAY.encode(replay).catch(() => null);
        if (!dialog.open || prepared !== shareSession) return;
        const moment = startAt && `event ${(replay.timeline.clipStart ?? 1) + startAt.eventIndex}, ${replay.timeline.events[startAt.eventIndex].steps[startAt.stepIndex]?.label || 'result'}`;
        const clipLabel = segment && `events ${replay.timeline.clipStart}–${replay.timeline.clipStart + replay.timeline.events.length - 1}`;
        if (token) {
          link.value = `${getShareBaseUrl()}#replay=${token}`;
          link.hidden = copy.hidden = false;
          share.hidden = typeof navigator.share !== 'function';
          note.textContent = clipLabel ? `The link opens only ${clipLabel}.` : moment
            ? `The link opens at ${moment}.`
            : 'The link opens this battle with its recorded dice and casualties.';
        } else {
          note.textContent = clipLabel ? `Download the replay file to share ${clipLabel}.` : moment
            ? `Download and send the replay file. Open replay in the Battlefield controls will resume at ${moment}.`
            : 'Send the replay file. It can be loaded with Open replay in the Battlefield controls.';
        }
      } catch (err) {
        showToast(err.message || 'Could not export this Arena battle.');
      }
    };
    document.getElementById('btnShareArenaReplay').addEventListener('click', () => shareReplay());
    document.getElementById('arenaReplayClipForm').addEventListener('submit', (event) => {
      event.preventDefault();
      const from = Number(document.getElementById('arenaReplayClipStart').value);
      const through = Number(document.getElementById('arenaReplayClipEnd').value);
      const feedback = document.getElementById('arenaReplayClipStatus');
      if (from > through) {
        feedback.textContent = 'Choose a last event at or after the first event.';
        return;
      }
      feedback.textContent = '';
      shareReplay(undefined, { from, through });
    });
    document.getElementById('btnShareReplayMoment').addEventListener('click', () => {
      const { eventIndex, stepIndex } = state.arena;
      if (eventIndex >= 0) shareReplay({ eventIndex, stepIndex });
    });
    document.getElementById('arenaBookmarkList').addEventListener('click', (event) => {
      const button = event.target.closest('[data-share-bookmark]');
      if (!button) return;
      const bookmark = arenaReplayVersions.get(state.arena.timeline)?.bookmarks?.[Number(button.dataset.shareBookmark)];
      if (bookmark) shareReplay(bookmark);
    });
    document.getElementById('btnJumpToReplayMoment').addEventListener('click', jumpToBookmarkedMoment);
    dialog.addEventListener('close', () => {
      if (!dialog.open) prepared = null;
    });
    copy.addEventListener('click', async () => {
      const session = prepared;
      try {
        await navigator.clipboard.writeText(link.value);
        if (session === prepared) note.textContent = 'Replay link copied.';
      } catch {
        if (session !== prepared || !dialog.open) return;
        link.focus();
        link.select();
        link.setSelectionRange(0, link.value.length);
        note.textContent = 'Replay link selected. Use your browser’s Copy command.';
      }
    });
    share.addEventListener('click', async () => {
      const session = prepared;
      try {
        await navigator.share({ title: 'Warhammer 40K battle replay', url: link.value });
      } catch (err) {
        if (err.name !== 'AbortError' && session === prepared) note.textContent = 'Sharing is unavailable. Copy the link or download the replay.';
      }
    });
    download.addEventListener('click', () => {
      if (!prepared) return;
      const file = new Blob([prepared.json], { type: 'application/json' });
      const url = URL.createObjectURL(file);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'warhammer-40k-arena-replay.json';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    const input = document.getElementById('inpArenaReplayFile');
    document.getElementById('btnOpenArenaReplay').addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const file = input.files[0];
      input.value = '';
      if (!file) return;
      const loadId = ++arenaReplayLoadId;
      try {
        const replay = await ARENA_REPLAY.readFile(file);
        if (loadId === arenaReplayLoadId) showArenaReplay(replay);
      } catch (err) {
        if (loadId === arenaReplayLoadId) showToast(err.message || 'Could not open this Arena replay file.');
      }
    });
    document.getElementById('btnLeaveArenaReplay').addEventListener('click', () => {
      restoreArenaMatchup();
      focusArenaTitle();
    });
    document.querySelector('.matchup-odds-link').addEventListener('click', (event) => {
      if (!activeReplayHash) return;
      event.preventDefault();
      document.getElementById('targetOddsTitle').focus({ preventScroll: true });
      document.getElementById('targetOddsCard').scrollIntoView({ block: 'start' });
    });
    window.addEventListener('hashchange', openIncomingArenaReplay);
  }

  const FULL_BACKUP_STORES = {
    [scenarioPresetStore]: ['scenario presets', 'array'],
    w40k_11th_battle_forge_armies_v1: ['Battle Forge armies', 'array'],
    w40k_11th_team_pairing_v1: ['team pairings', 'object'],
    w40k_11th_match_history_v1: ['match history', 'array'],
    w40k_11th_tournaments_v1: ['tournaments', 'array'],
    w40k_11th_scoreboard_v2: ['scoreboard', 'object'],
    w40k_11th_tabletop_map_v1: ['tabletop map', 'object'],
    w40k_11th_custom_photos_v1: ['mini photos', 'object'],
    w40k_11th_saved_matchups_v1: ['saved matchups', 'array'],
    w40k_11th_datasheets_v1: ['custom datasheets', 'array'],
    w40k_11th_custom_enhancements_v1: ['custom enhancements', 'array'],
    w40k_11th_errata_overrides_v1: ['rules overrides', 'object'],
    w40k_11th_errata_ack_v1: ['errata acknowledgements', 'object'],
    w40k_11th_arena_biome_v1: ['Arena scenery'],
    w40k_11th_theme: ['theme'],
    w40k_11th_colorblind_v1: ['colorblind settings'],
    w40k_11th_ui_mode: ['interface settings'],
    w40k_11th_hide_beginner_bar: ['beginner guide settings'],
    w40k_sfx_enabled_v1: ['sound settings'],
    w40k_sfx_volume_v1: ['sound volume']
  };

  function formatBackupSummary(sum) {
    const s = sum || {};
    const p = (n, sing, plur) => `${n} ${n === 1 ? sing : plur}`;
    const bmPart = s.bookmarks ? ` · ${p(s.bookmarks, 'Bookmark', 'Bookmarks')}` : '';
    const replayPart = s.replays ? ` · ${p(s.replays, 'Replay', 'Replays')}` : '';
    const buildPart = s.builds ? ` · ${p(s.builds, 'Build', 'Builds')}` : '';
    const comparisonPart = s.comparisons ? ` · ${p(s.comparisons, 'Comparison', 'Comparisons')}` : '';
    return `${p(s.armies || 0, 'Army', 'Armies')} · ${p(s.matches || 0, 'Match', 'Matches')} · ${p(s.tournaments || 0, 'Event', 'Events')} · ${p(s.customPhotos || 0, 'Photo', 'Photos')}${bmPart}${replayPart}${buildPart}${comparisonPart}`;
  }

  function formatArenaBackupCounts(replays, builds, separator, comparisons = 0) {
    const setups = comparisons ? `${separator}${comparisons} comparison${comparisons === 1 ? '' : 's'}` : '';
    return `${replays} replay${replays === 1 ? '' : 's'}${separator}${builds} build${builds === 1 ? '' : 's'}${setups}`;
  }

  function captureLocalProfileBackup() {
    const stores = {};
    for (const k of Object.keys(FULL_BACKUP_STORES)) {
      try {
        const raw = localStorage.getItem(k);
        if (raw !== null) stores[k] = raw;
      } catch { /* ignore */ }
    }
    if (!stores.w40k_11th_battle_forge_armies_v1 && state.armyBuilder && Array.isArray(state.armyBuilder.armies) && state.armyBuilder.armies.length > 0) {
      try {
        stores.w40k_11th_battle_forge_armies_v1 = JSON.stringify(state.armyBuilder.armies);
      } catch { /* ignore */ }
    }
    const armiesArr = (() => { try { return JSON.parse(stores.w40k_11th_battle_forge_armies_v1 || '[]'); } catch { return []; } })();
    const histArr = (() => { try { return JSON.parse(stores.w40k_11th_match_history_v1 || '[]'); } catch { return []; } })();
    const tourArr = (() => { try { return JSON.parse(stores.w40k_11th_tournaments_v1 || '[]'); } catch { return []; } })();
    const photosObj = (() => { try { return JSON.parse(stores.w40k_11th_custom_photos_v1 || '{}'); } catch { return {}; } })();
    const bmArr = (() => { try { return JSON.parse(stores.w40k_11th_saved_matchups_v1 || '[]'); } catch { return []; } })();
    return {
      format: 'w40k-dice-arena-full-backup-v1',
      appVersion: '7.15.0',
      exportedUtc: new Date().toISOString(),
      summary: {
        armies: Array.isArray(armiesArr) ? armiesArr.length : 0,
        matches: Array.isArray(histArr) ? histArr.length : 0,
        tournaments: Array.isArray(tourArr) ? tourArr.length : 0,
        customPhotos: photosObj && typeof photosObj === 'object' ? Object.keys(photosObj).length : 0,
        bookmarks: Array.isArray(bmArr) ? bmArr.length : 0
      },
      stores
    };
  }

  async function exportFullProfileBackup() {
    const backup = captureLocalProfileBackup();
    const { records, missing, unavailable } = await window.W40K_ARENA_LIBRARY.snapshot()
      .catch(() => ({ records: [], missing: 0, unavailable: true }));
    if (!unavailable) {
      backup.arenaLibrary = records.filter((entry) => entry.kind !== 'comparison');
      backup.arenaComparisons = records.filter((entry) => entry.kind === 'comparison');
    }
    backup.summary.replays = records.filter((entry) => entry.kind === 'replay').length;
    backup.summary.builds = records.filter((entry) => entry.kind === 'build').length;
    backup.summary.comparisons = backup.arenaComparisons?.length || 0;
    if (missing) backup.summary.incompleteArenaSaves = missing;
    if (unavailable) backup.summary.arenaLibraryUnavailable = true;
    return backup;
  }

  function validComparisonUnit(unit) {
    return Boolean(unit?.stats && typeof unit.stats === 'object' && !Array.isArray(unit.stats) &&
      typeof unit.name === 'string' && unit.name.trim() && Array.isArray(unit.weapons) &&
      unit.weapons.every((weapon) => typeof weapon?.name === 'string' &&
        (weapon.abilities == null || Array.isArray(weapon.abilities))));
  }

  function validComparisonOptions(options) {
    return Boolean(options && typeof options === 'object' && !Array.isArray(options) &&
      ['enhancements', 'detachmentRules', 'stratagems'].every((key) =>
        options[key] == null || (Array.isArray(options[key]) && options[key].every((rule) => rule && typeof rule === 'object'))));
  }

  function validArenaBuild(value) {
    return validComparisonUnit(value?.unit) && validComparisonOptions(value.options?.attacker) &&
      validComparisonOptions(value.options.defender) &&
      Number.isFinite(value.pts) && typeof value.summary === 'string' &&
      typeof value.loadout?.unitId === 'string' && Array.isArray(value.loadout.embarked) &&
      value.loadout.embarked.every((item) => typeof item?.unitId === 'string') &&
      Array.isArray(value.loadout.weapons?.weapons);
  }

  function validComparisonSetup(value) {
    const matchup = value?.matchup;
    const optionsObject = (options) => options && typeof options === 'object' && !Array.isArray(options);
    const conditions = value?.whatIf;
    const scenario = value?.scenario;
    const toggles = ['matchup', 'on', 'off'];
    return Boolean(validComparisonOptions(matchup?.options?.attacker) && validComparisonOptions(matchup.options.defender) &&
      (matchup.options.charge == null || optionsObject(matchup.options.charge)) &&
      ['shooting', 'fighting', 'both'].includes(getVolleyMode(matchup.mode)) && validComparisonUnit(matchup.defender) &&
      validArenaBuild(value.first) && validArenaBuild(value.second) &&
      (value.range === null || (Number.isFinite(value.range) && value.range > 0 && value.range <= MAX_ARENA_DISTANCE)) &&
      ['damage', 'slain', 'remaining'].includes(value.goal) && typeof value.amount === 'string' &&
      (value.threshold == null || (Number.isInteger(value.threshold) && value.threshold >= 0 && value.threshold <= 100)) &&
      (value.reliableChance === undefined || (Number.isInteger(value.reliableChance) && value.reliableChance >= 1 && value.reliableChance <= 100)) &&
      (conditions === undefined || (optionsObject(conditions) && toggles.includes(conditions.cover) && toggles.includes(conditions.reroll) &&
        (conditions.wounds === null || (Number.isSafeInteger(conditions.wounds) && conditions.wounds > 0)))) &&
      (scenario === undefined || validScenarioSettings(scenario)) &&
      Array.isArray(value.targets) && value.targets.every((target) => validComparisonUnit(target?.unit) && validComparisonOptions(target.options)) &&
      (value.ruleOverrides === undefined || (optionsObject(value.ruleOverrides) &&
        Object.keys(value.ruleOverrides).length === Object.keys(ENGINE.DEFAULT_CORE_RULE_OVERRIDES).length &&
        Object.entries(ENGINE.DEFAULT_CORE_RULE_OVERRIDES)
          .every(([key, fallback]) => typeof value.ruleOverrides[key] === typeof fallback))) &&
      Number.isInteger(value.targetIndex) && value.targetIndex >= -1 && value.targetIndex < value.targets.length);
  }

  async function prepareFullProfileBackup(payload) {
    let parsed;
    try {
      parsed = typeof payload === 'string' ? JSON.parse(payload) : payload;
    } catch {
      throw new Error('The backup file could not be read as JSON.');
    }
    if (!parsed || parsed.format !== 'w40k-dice-arena-full-backup-v1' || !parsed.stores ||
        typeof parsed.stores !== 'object' || Array.isArray(parsed.stores)) {
      throw new Error('Not a valid 40K Dice Arena Full Profile Backup (.json) file.');
    }
    const stores = {};
    for (const [key, [label, shape]] of Object.entries(FULL_BACKUP_STORES)) {
      if (!Object.hasOwn(parsed.stores, key)) continue;
      const value = parsed.stores[key];
      const invalid = () => new Error(`The backup has invalid data for ${label}.`);
      if (typeof value !== 'string') throw invalid();
      if (shape) {
        let data;
        try { data = JSON.parse(value); } catch { throw invalid(); }
        const isObject = (item) => item !== null && typeof item === 'object' && !Array.isArray(item);
        const valid = shape === 'array' ? Array.isArray(data) && data.every(isObject) : isObject(data);
        if (!valid || (key === scenarioPresetStore && !validScenarioPresets(data))) throw invalid();
      }
      stores[key] = value;
    }
    const library = Object.hasOwn(parsed, 'arenaLibrary') ? parsed.arenaLibrary : [];
    const comparisons = Object.hasOwn(parsed, 'arenaComparisons') ? parsed.arenaComparisons : [];
    if (!Array.isArray(library) || library.some((entry) => !['replay', 'build'].includes(entry?.kind)) ||
        !Array.isArray(comparisons) || comparisons.some((entry) => entry?.kind !== 'comparison')) {
      throw new Error('The backup has an invalid Arena library.');
    }
    const records = [];
    const seen = new Set();
    for (const item of [...library, ...comparisons]) {
      if (typeof item.id !== 'string' || !/^[a-z0-9_-]{1,100}$/i.test(item.id) ||
          typeof item.name !== 'string' || !item.name.trim() || item.name.length > 80 ||
          !Number.isFinite(Date.parse(item.savedAt)) || typeof item.summary !== 'string') {
        throw new Error('The backup has an invalid saved Arena item.');
      }
      const key = `${item.kind}:${item.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const value = item.value;
      if (item.kind === 'replay') {
        if (typeof value !== 'string') throw new Error('The backup has an invalid replay.');
        await ARENA_REPLAY.readFile(new Blob([value]));
      } else if (item.kind === 'comparison' && !validComparisonSetup(value)) {
        throw new Error('The backup has an invalid saved comparison.');
      } else if (item.kind === 'build' && !validArenaBuild(value)) {
        throw new Error('The backup has an invalid saved build.');
      }
      records.push({
        kind: item.kind, id: item.id, name: item.name, summary: item.summary,
        savedAt: new Date(item.savedAt).toISOString(),
        battleDate: Number.isFinite(Date.parse(item.battleDate)) ? new Date(item.battleDate).toISOString() : undefined,
        ...(item.kind === 'replay' && typeof item.bookmarkedStart === 'boolean' ? { bookmarkedStart: item.bookmarkedStart } : {}),
        ...(item.kind === 'replay' && Number.isSafeInteger(item.bookmarksUpdatedAt) && item.bookmarksUpdatedAt > 0
          ? { bookmarksUpdatedAt: item.bookmarksUpdatedAt } : {}),
        value
      });
    }
    return { stores, records };
  }

  async function restoreFullProfileBackup(payload) {
    return applyFullProfileBackup(await prepareFullProfileBackup(payload));
  }

  function syncArenaSoundControls() {
    const sfx = window.W40K_SFX;
    const toggle = document.getElementById('btnArenaSfxToggle');
    const volume = document.getElementById('rngArenaSfxVol');
    if (!sfx || !toggle || !volume) return;
    const active = sfx.isEnabled() && sfx.getVolume() > 0.01;
    const percent = Math.round(sfx.getVolume() * 100);
    volume.value = String(percent);
    toggle.textContent = !active ? '🔇 Muted' : (percent < 40 ? '🔉 SFX' : '🔊 SFX');
    toggle.classList.toggle('sfx-muted', !active);
  }

  async function applyFullProfileBackup(prepared) {
    const arena = prepared.records.length
      ? await window.W40K_ARENA_LIBRARY.merge(prepared.records)
      : { added: 0, repaired: 0, updatedBookmarks: 0, skipped: 0, counts: { replay: 0, build: 0, comparison: 0 } };
    let restoredKeys = 0;
    let failedKeys = 0;
    for (const [key, value] of Object.entries(prepared.stores)) {
      try {
        localStorage.setItem(key, value);
        if (key === scenarioPresetStore) window.dispatchEvent(new Event('scenario-presets-restored'));
        restoredKeys++;
      } catch {
        failedKeys++;
      }
    }
    // Live-reload all controllers & preferences cleanly without needing a hard browser reload!
    try {
      const savedTheme = localStorage.getItem(THEME_KEY);
      if (savedTheme === 'light' || savedTheme === 'dark' || savedTheme === 'oled') {
        document.documentElement.setAttribute('data-theme', savedTheme);
      }
      const savedCb = localStorage.getItem(CB_MODE_KEY) === '1';
      document.documentElement.dataset.cb = savedCb ? '1' : '0';
      window.dispatchEvent(new Event('themechange'));
      const savedBiome = localStorage.getItem('w40k_11th_arena_biome_v1');
      if (savedBiome && state.arena && typeof state.arena.setBiome === 'function') {
        state.arena.setBiome(savedBiome);
        const biomeSel = document.getElementById('selArenaBiome');
        if (biomeSel) biomeSel.value = savedBiome;
      }
      const savedUiMode = localStorage.getItem(UI_MODE_KEY);
      if (savedUiMode === 'full' || savedUiMode === 'beginner') {
        state.uiMode = savedUiMode;
        document.documentElement.dataset.uiViewMode = savedUiMode;
        document.querySelectorAll('[data-ui-mode]').forEach((b) => {
          const on = b.dataset.uiMode === savedUiMode;
          b.classList.toggle('active', on);
          b.setAttribute('aria-pressed', String(on));
        });
      }
      beginnerBarCollapsed = localStorage.getItem(GUIDE_HIDDEN_KEY) === '1';
      window.W40K_SFX?.reloadPreferences();
      syncArenaSoundControls();
    } catch { /* ignore */ }
    state.catalog = loadDatasheetCatalog();
    state.enhancementCatalog = loadEnhancementCatalog();
    if (state.catalog.some((u) => u.id === state.attackerId)) loadAttacker(state.attackerId, false);
    if (state.catalog.some((u) => u.id === state.defenderId)) loadDefender(state.defenderId, false);
    if (state.armyBuilder) {
      state.armyBuilder.armies = state.armyBuilder._loadArmies();
      state.armyBuilder.activeArmyId = state.armyBuilder.armies[0] ? state.armyBuilder.armies[0].id : null;
      state.armyBuilder.teamPairState = state.armyBuilder._loadTeamPairState();
      state.armyBuilder.render();
    }
    if (state.scoreboard) {
      if (state.scoreboard.timerRunning && typeof state.scoreboard._stopClockTicker === 'function') {
        state.scoreboard._stopClockTicker();
      }
      state.scoreboard.game = state.scoreboard._load();
      if (typeof state.scoreboard._reanchorClock === 'function') state.scoreboard._reanchorClock();
      state.scoreboard.history = state.scoreboard._loadHistory();
      if (typeof state.scoreboard._loadTournaments === 'function') {
        state.scoreboard.tournaments = state.scoreboard._loadTournaments();
        state.scoreboard.activeTournamentId = state.scoreboard.tournaments[0] ? state.scoreboard.tournaments[0].id : null;
      }
      state.scoreboard.mapCtrl = null;
      state.scoreboard.render();
    }
    const badgeEl = document.getElementById('qrBackupSummaryBadge');
    if (badgeEl) {
      refreshBackupSummary(badgeEl, captureLocalProfileBackup().summary);
    }
    loadAndApplySavedRuleOverrides();
    syncRulesOverrideButtonBadge();
    state.savedMatchups = loadSavedMatchups();
    syncBookmarksBadge();
    if (state.bookmarksOpen) renderSavedMatchupsDrawer();
    renderAttackerPanel();
    renderDefenderPanel();
    recomputeAndRender(false);
    return {
      restoredKeys,
      failedKeys,
      arena,
      armies: (state.armyBuilder && state.armyBuilder.armies.length) || 0,
      matches: (state.scoreboard && state.scoreboard.history.length) || 0
    };
  }

  async function refreshBackupSummary(badge, summary) {
    try {
      const [replays, builds, comparisons] = await Promise.all(['replay', 'build', 'comparison'].map((kind) => window.W40K_ARENA_LIBRARY.list(kind)));
      badge.textContent = formatBackupSummary({ ...summary, replays: replays.length, builds: builds.length, comparisons: comparisons.length });
    } catch {
      badge.textContent = formatBackupSummary(summary);
    }
  }

  // =========================================================================
  // OFFLINE TOURNAMENT PACK — PWA SPRITE PRE-CACHER (v5.3.0)
  // =========================================================================
  const OFFLINE_SPRITE_CACHE = 'w40k-arena-sprites-v350';
  let offlinePackAbort = false;
  let offlinePackRunning = false;
  let lastOfflineCacheStats = null;
  let lastOfflineCacheCheckedAt = 0;

  function getAllSpriteUrlsForOfflinePack(scope) {
    const M = window.W40K_MODELS;
    if (!M || !M.MODEL_CATALOG) return [];
    const seen = new Set();
    const out = [];
    const addKey = (mk) => {
      const rec = M.MODEL_CATALOG[mk];
      if (rec && rec.sprite && !seen.has(rec.sprite)) {
        seen.add(rec.sprite);
        out.push(rec.sprite);
      }
    };
    if (scope === 'armies') {
      const catMap = new Map(state.catalog.map((u) => [u.id, u]));
      const armies = (state.armyBuilder && Array.isArray(state.armyBuilder.armies)) ? state.armyBuilder.armies : [];
      for (const a of armies) {
        for (const e of (a.entries || [])) {
          const u = catMap.get(e.unitId);
          if (u && u.modelKey) addKey(u.modelKey);
        }
      }
      if (state.attacker && state.attacker.modelKey) addKey(state.attacker.modelKey);
      if (state.defender && state.defender.modelKey) addKey(state.defender.modelKey);
      return out;
    }
    for (const mk of Object.keys(M.MODEL_CATALOG)) addKey(mk);
    return out;
  }

  async function inspectOfflineSpriteCacheStats(forceRefresh) {
    const now = Date.now();
    if (!forceRefresh && lastOfflineCacheStats && (now - lastOfflineCacheCheckedAt) < 4000) {
      return lastOfflineCacheStats;
    }
    const allUrls = getAllSpriteUrlsForOfflinePack('all');
    const armyUrls = getAllSpriteUrlsForOfflinePack('armies');
    const isFileProto = typeof location !== 'undefined' && location.protocol === 'file:';
    if (isFileProto || typeof caches === 'undefined') {
      lastOfflineCacheStats = { supported: false, isLocalFile: isFileProto, cachedCount: isFileProto ? allUrls.length : 0, totalCount: allUrls.length, armyCount: armyUrls.length };
      lastOfflineCacheCheckedAt = now;
      return lastOfflineCacheStats;
    }
    try {
      const cache = await caches.open(OFFLINE_SPRITE_CACHE);
      const keys = await cache.keys();
      const cachedCount = keys.filter((k) => k.url && k.url.includes('/assets/sprites/')).length;
      lastOfflineCacheStats = { supported: true, isLocalFile: false, cachedCount, totalCount: allUrls.length, armyCount: armyUrls.length };
      lastOfflineCacheCheckedAt = now;
      return lastOfflineCacheStats;
    } catch {
      lastOfflineCacheStats = { supported: false, isLocalFile: false, cachedCount: 0, totalCount: allUrls.length, armyCount: armyUrls.length };
      lastOfflineCacheCheckedAt = now;
      return lastOfflineCacheStats;
    }
  }

  async function runOfflineSpritePreCache(scope, onProgress) {
    if (offlinePackRunning) return { cancelled: false, alreadyRunning: true };
    const urls = getAllSpriteUrlsForOfflinePack(scope);
    if (typeof location !== 'undefined' && location.protocol === 'file:') {
      return { total: urls.length, done: urls.length, newlyCached: 0, skipped: urls.length, isLocalFile: true };
    }
    if (typeof caches === 'undefined') throw new Error('Cache Storage is unavailable');
    offlinePackRunning = true;
    offlinePackAbort = false;
    try {
      const cache = await caches.open(OFFLINE_SPRITE_CACHE);
      const existingKeys = new Set((await cache.keys()).map((k) => new URL(k.url).pathname));
      let done = 0;
      let newlyCached = 0;
      let failed = 0;
      const concurrency = 8;
      let cursor = 0;

      const worker = async () => {
        while (cursor < urls.length && !offlinePackAbort) {
          const absUrl = new URL(urls[cursor++], location.href);
          const pathKey = absUrl.pathname;
          if (!existingKeys.has(pathKey)) {
            try {
              const resp = await fetch(absUrl.href, { cache: 'force-cache' });
              if (resp && resp.ok) {
                await cache.put(absUrl.origin + pathKey, resp.clone());
                existingKeys.add(pathKey);
                newlyCached++;
              } else {
                failed++;
              }
            } catch {
              failed++;
            }
          }
          done++;
          if (typeof onProgress === 'function') onProgress({ done, total: urls.length, newlyCached, failed });
        }
      };

      await Promise.all(Array.from({ length: Math.min(concurrency, urls.length || 1) }, () => worker()));
      return { total: urls.length, done, newlyCached, failed, cancelled: offlinePackAbort };
    } finally {
      offlinePackRunning = false;
    }
  }

  function renderOfflineTournamentPackCardHTML(prefix) {
    const allCount = getAllSpriteUrlsForOfflinePack('all').length;
    const armyCount = getAllSpriteUrlsForOfflinePack('armies').length;
    const isLocalFile = typeof location !== 'undefined' && location.protocol === 'file:';
    return `
      <section class="offline-pack-box" id="${prefix}OfflinePackBox">
        <div class="army-io-head">
          <strong>📥 Basement-Tournament Offline Sprite Pack</strong>
          <span id="${prefix}OfflineCountBadge" class="bf-pts-badge">${isLocalFile ? `✓ ${allCount}/${allCount} Local Disk` : `Checking cache…`}</span>
        </div>
        <p class="army-io-desc" style="margin:4px 0 8px;">
          All 1,272 datasheets, 256 detachments, 1,213 stratagems &amp; 869 Official GW FAQs already run <strong>100% offline</strong>. Pre-cache HD-2D unit sprites below so zero images fail inside zero-signal basement tournament halls!
        </p>
        <div class="army-io-actions">
          <button type="button" id="${prefix}BtnCacheArmies" class="btn btn-sm btn-primary" ${isLocalFile ? 'disabled' : ''}>🛡️ Cache My Saved Armies (${armyCount} sprites)</button>
          <button type="button" id="${prefix}BtnCacheAll" class="btn btn-sm" ${isLocalFile ? 'disabled' : ''}>📥 Download All ${allCount} Sprites (~74 MB)</button>
          <button type="button" id="${prefix}BtnCancelCache" class="btn btn-xs bf-rm-btn" hidden>⏹ Cancel</button>
          <button type="button" id="${prefix}BtnClearCache" class="btn btn-xs" ${isLocalFile ? 'disabled' : ''}>🗑 Clear Cache</button>
        </div>
        <div id="${prefix}OfflineProgressWrap" class="offline-pack-prog-wrap" hidden>
          <div class="offline-pack-prog-bar"><div id="${prefix}OfflineProgressFill" class="offline-pack-prog-fill" style="width:0%;"></div></div>
          <div id="${prefix}OfflineProgressText" class="offline-pack-prog-txt"></div>
        </div>
      </section>
    `;
  }

  function bindOfflineTournamentPackHandlers(rootEl, prefix) {
    if (!rootEl) return;
    const badge = rootEl.querySelector(`#${prefix}OfflineCountBadge`);
    const btnArmies = rootEl.querySelector(`#${prefix}BtnCacheArmies`);
    const btnAll = rootEl.querySelector(`#${prefix}BtnCacheAll`);
    const btnCancel = rootEl.querySelector(`#${prefix}BtnCancelCache`);
    const btnClear = rootEl.querySelector(`#${prefix}BtnClearCache`);
    const progWrap = rootEl.querySelector(`#${prefix}OfflineProgressWrap`);
    const progFill = rootEl.querySelector(`#${prefix}OfflineProgressFill`);
    const progTxt = rootEl.querySelector(`#${prefix}OfflineProgressText`);

    const refreshBadge = async (force) => {
      const st = await inspectOfflineSpriteCacheStats(Boolean(force));
      if (!badge) return;
      if (st.isLocalFile) {
        badge.textContent = `✓ ${st.totalCount}/${st.totalCount} Local Disk`;
      } else if (!st.supported) {
        badge.textContent = 'Cache API unavailable';
      } else {
        badge.textContent = `${st.cachedCount} / ${st.totalCount} Cached`;
      }
      if (offlinePackRunning) {
        if (btnArmies) btnArmies.disabled = true;
        if (btnAll) btnAll.disabled = true;
        if (btnClear) btnClear.disabled = true;
        if (btnCancel) btnCancel.hidden = false;
        if (progWrap) progWrap.hidden = false;
        if (progTxt && !progTxt.textContent) progTxt.textContent = 'Offline sprite pack download already running in background…';
      }
    };
    refreshBadge(false);

    const startJob = async (scope) => {
      if (offlinePackRunning) {
        showToast('⏳ An offline sprite download is already in progress!');
        return;
      }
      if (progWrap) progWrap.hidden = false;
      if (btnCancel) btnCancel.hidden = false;
      if (btnArmies) btnArmies.disabled = true;
      if (btnAll) btnAll.disabled = true;
      if (btnClear) btnClear.disabled = true;
      if (progFill) progFill.style.width = '0%';
      if (progTxt) progTxt.textContent = scope === 'armies' ? 'Caching your Battle Forge army sprites…' : 'Downloading full HD-2D sprite library for offline play…';
      let res;
      try {
        res = await runOfflineSpritePreCache(scope, ({ done, total, failed }) => {
          const pct = Math.round((done / Math.max(1, total)) * 100);
          if (progFill) progFill.style.width = `${pct}%`;
          if (progTxt) progTxt.textContent = `Cached ${done - failed} / ${total} HD-2D sprites (${pct}%)${failed ? ` · ${failed} failed` : ''}…`;
        });
      } catch {
        const message = 'Offline storage is unavailable. Try downloading the sprites again.';
        if (progTxt) progTxt.textContent = message;
        showToast(message);
        return;
      } finally {
        if (btnCancel) btnCancel.hidden = true;
        if (btnArmies) btnArmies.disabled = false;
        if (btnAll) btnAll.disabled = false;
        if (btnClear) btnClear.disabled = false;
        await refreshBadge(true);
      }
      const cachedOk = Math.max(0, (res.done || 0) - (res.failed || 0));
      if (res.cancelled) {
        if (progTxt) progTxt.textContent = `Paused at ${cachedOk}/${res.total} sprites (progress kept in offline cache).`;
        showToast(`⏹ Paused offline download (${cachedOk}/${res.total} sprites cached).`);
      } else if (res.failed > 0) {
        const pctOk = Math.round((cachedOk / Math.max(1, res.total)) * 100);
        if (progFill) progFill.style.width = `${pctOk}%`;
        if (progTxt) progTxt.textContent = `⚠️ ${cachedOk}/${res.total} sprites cached — ${res.failed} failed to download (check connection & retry).`;
        showToast(`⚠️ Offline Pack incomplete: ${cachedOk}/${res.total} cached (${res.failed} failed).`);
      } else {
        if (progFill) progFill.style.width = '100%';
        if (progTxt) progTxt.textContent = `✓ Ready for basement tournaments! ${cachedOk}/${res.total} sprites cached offline${res.newlyCached ? ` (+${res.newlyCached} new)` : ' (already up to date)'}.`;
        showToast(`📥 Offline Tournament Pack ready (${cachedOk} HD-2D sprites cached)!`);
      }
    };

    if (btnArmies) btnArmies.addEventListener('click', () => startJob('armies'));
    if (btnAll) btnAll.addEventListener('click', () => startJob('all'));
    if (btnCancel) btnCancel.addEventListener('click', () => { offlinePackAbort = true; });
    if (btnClear) {
      btnClear.addEventListener('click', async () => {
        if (offlinePackRunning) {
          showToast('⚠️ Cancel the active download before clearing the cache.');
          return;
        }
        if (typeof caches !== 'undefined') {
          await caches.delete(OFFLINE_SPRITE_CACHE).catch(() => {});
          await refreshBadge(true);
          if (progWrap) progWrap.hidden = true;
          showToast('🗑 Cleared offline sprite cache.');
        }
      });
    }
  }

  function openQrShareModal(opts) {
    const modal = document.getElementById('qrShareModal');
    const body = document.getElementById('qrShareModalBody');
    const titleEl = document.getElementById('qrShareModalTitle');
    if (!modal || !body) return;
    const o = opts || {};
    const url = o.url || buildArenaShareUrl();
    const label = o.title || 'Warhammer 40K Dice Arena Link';
    const desc = o.subtitle || 'Hold your screen up for your opponent to scan directly with their phone camera — works 100% offline!';
    if (titleEl) titleEl.textContent = '📱 Tabletop QR Share & Full Profile Backup';

    const qrRes = (window.W40K_QR && typeof window.W40K_QR.renderQRSvg === 'function')
      ? window.W40K_QR.renderQRSvg(url, { size: 224 })
      : null;
    const backupPreview = captureLocalProfileBackup();
    const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

    body.innerHTML = `
      <div class="qr-share-layout">
        <section class="qr-share-card">
          <div class="qr-share-head">
            <strong>📱 Scan Across the Table — ${esc(label)}</strong>
            <p class="army-io-desc" style="margin:4px 0 0;">${esc(desc)}</p>
          </div>
          <div class="qr-stage">
            ${qrRes
              ? `<div class="qr-card-frame">${qrRes.svg}</div><div class="qr-meta-pill">Offline ISO QR · Version ${qrRes.version} (${qrRes.byteLength} bytes)</div>`
              : `<div class="qr-too-long-note">This link is ${url.length} chars (exceeds 1,270-byte QR scan density). Use <strong>Copy Link</strong> below or download a <code>.json</code> army file!</div>`}
          </div>
          <div class="army-io-url-row" style="margin-top:8px;">
            <input type="text" id="inpQrShareUrl" readonly value="${esc(url)}" aria-label="Shareable URL" />
            <button type="button" id="btnQrCopyUrl" class="btn btn-primary btn-sm">📋 Copy Link</button>
            ${canNativeShare ? `<button type="button" id="btnQrNativeShare" class="btn btn-sm">📤 Share Sheet</button>` : ''}
          </div>
        </section>

        <section class="qr-backup-box">
          <div class="army-io-head">
            <strong>📦 Full Profile Backup &amp; Restore</strong>
            <span id="qrBackupSummaryBadge" class="bf-pts-badge">${formatBackupSummary(backupPreview.summary)}</span>
          </div>
          <p class="army-io-desc">
            Move your Arena replays, saved builds and comparisons, armies, match history, scoreboard, map, settings, and mini photos between devices in one <code>.json</code> file.
          </p>
          <div class="army-io-actions">
            <button type="button" id="btnDownloadFullBackup" class="btn btn-primary btn-sm">💾 Download Full Backup (.json)</button>
            <button type="button" id="btnChooseFullBackup" class="btn btn-sm">Choose backup file</button>
            <input type="file" id="inpRestoreFullBackup" accept=".json,application/json" hidden />
          </div>
          <p id="qrBackupFileName" hidden></p>
          <div id="qrBackupStatus" class="army-io-feedback" role="status"></div>
          <div id="qrBackupReviewActions" class="army-io-actions" hidden>
            <button type="button" id="btnApplyFullBackup" class="btn btn-primary btn-sm" hidden>Apply backup</button>
            <button type="button" id="btnDiscardFullBackup" class="btn btn-sm">Discard selection</button>
          </div>
        </section>

        ${renderOfflineTournamentPackCardHTML('qr')}
      </div>
    `;

    bindOfflineTournamentPackHandlers(body, 'qr');

    const copyBtn = body.querySelector('#btnQrCopyUrl');
    if (copyBtn) copyBtn.addEventListener('click', () => copyTextToClipboard(url, '🔗 Copied shareable phone link!'));
    const natBtn = body.querySelector('#btnQrNativeShare');
    if (natBtn) natBtn.addEventListener('click', () => {
      navigator.share({ title: label, text: o.text || desc, url }).catch(() => {});
    });
    const dlBtn = body.querySelector('#btnDownloadFullBackup');
    const chooseBtn = body.querySelector('#btnChooseFullBackup');
    const restInp = body.querySelector('#inpRestoreFullBackup');
    const applyBtn = body.querySelector('#btnApplyFullBackup');
    const discardBtn = body.querySelector('#btnDiscardFullBackup');
    const reviewActions = body.querySelector('#qrBackupReviewActions');
    const fileName = body.querySelector('#qrBackupFileName');
    const statusEl = body.querySelector('#qrBackupStatus');
    let prepared = null;
    let selection = 0;
    const showStatus = (message, kind = '') => {
      statusEl.className = `army-io-feedback ${kind}`;
      statusEl.textContent = message;
    };
    const updateBackupActions = (busy = false) => {
      const hasFile = !fileName.hidden;
      dlBtn.disabled = busy || hasFile;
      chooseBtn.disabled = restInp.disabled = applyBtn.disabled = discardBtn.disabled = busy;
      reviewActions.hidden = !hasFile;
      applyBtn.hidden = !prepared;
    };
    const clearBackupSelection = () => {
      selection++;
      prepared = null;
      fileName.textContent = '';
      fileName.hidden = true;
      updateBackupActions();
      if (chooseBtn.closest('#qrShareModal.open')) chooseBtn.focus({ preventScroll: true });
    };
    chooseBtn.addEventListener('click', () => restInp.click());
    discardBtn.addEventListener('click', () => {
      clearBackupSelection();
      showStatus('');
    });
    refreshBackupSummary(body.querySelector('#qrBackupSummaryBadge'), backupPreview.summary);
    dlBtn.addEventListener('click', async () => {
      updateBackupActions(true);
      showStatus('Preparing the profile backup…');
      try {
        const snap = await exportFullProfileBackup();
        const dt = snap.exportedUtc.slice(0, 10);
        downloadJsonFile(`warhammer-40k-full-profile-backup-${dt}.json`, snap, 0);
        let message = `Backup downloaded. ${formatBackupSummary(snap.summary)}.`;
        if (snap.summary.arenaLibraryUnavailable) message += ' The Arena library could not be read.';
        else if (snap.summary.incompleteArenaSaves) message += ` Incomplete Arena saves excluded: ${snap.summary.incompleteArenaSaves}.`;
        showStatus(message, snap.summary.arenaLibraryUnavailable || snap.summary.incompleteArenaSaves ? 'err' : 'ok');
      } catch (error) {
        showStatus(error.message || 'Could not download the backup.', 'err');
      } finally {
        updateBackupActions();
      }
    });
    restInp.addEventListener('change', async () => {
      const file = restInp.files[0];
      restInp.value = '';
      if (!file) return;
      const request = ++selection;
      prepared = null;
      fileName.textContent = file.name;
      fileName.hidden = false;
      updateBackupActions();
      showStatus('Checking the backup…');
      try {
        const preview = await prepareFullProfileBackup(await file.text());
        if (request !== selection) return;
        prepared = preview;
        const replays = preview.records.filter((item) => item.kind === 'replay').length;
        const builds = preview.records.filter((item) => item.kind === 'build').length;
        const counts = formatArenaBackupCounts(replays, builds, ' · ', preview.records.length - replays - builds);
        showStatus(`${Object.keys(preview.stores).length} profile stores · ${counts}. Profile stores in the file will be restored. Newer bookmark changes also apply to matching replays.`);
        updateBackupActions();
      } catch (err) {
        if (request === selection) showStatus(err.message || 'Could not read the backup.', 'err');
      }
    });
    applyBtn.addEventListener('click', async () => {
      if (!prepared) return;
      updateBackupActions(true);
      showStatus('Restoring the profile backup…');
      try {
        const res = await applyFullProfileBackup(prepared);
        clearBackupSelection();
        const library = formatArenaBackupCounts(res.arena.counts.replay, res.arena.counts.build, ' and ', res.arena.counts.comparison) + ' added';
        const duplicates = res.arena.skipped ? ` · ${res.arena.skipped} existing Arena saves kept` : '';
        const repairs = res.arena.repaired ? ` · ${res.arena.repaired} incomplete Arena save${res.arena.repaired === 1 ? '' : 's'} repaired` : '';
        const bookmarks = res.arena.updatedBookmarks
          ? ` · Updated bookmarks in ${res.arena.updatedBookmarks} saved replay${res.arena.updatedBookmarks === 1 ? '' : 's'}` : '';
        const errors = res.failedKeys ? ` · ${res.failedKeys} profile stores could not be written` : '';
        showStatus(`Restored ${res.restoredKeys} data stores (${res.armies} armies, ${res.matches} matches). ${library}${duplicates}${repairs}${bookmarks}${errors}.`, res.failedKeys ? 'err' : 'ok');
      } catch (error) {
        showStatus(error.message || 'Could not restore the backup.', 'err');
      } finally {
        updateBackupActions();
      }
    });

    openModal('qrShareModal');
  }

  function shareUrlOrCopy(url, title, text, fallbackToast) {
    copyTextToClipboard(url, fallbackToast);
    const cleanSubtitle = String(text || '').trim().replace(/:\s*$/, '');
    openQrShareModal({
      url,
      title,
      text,
      subtitle: cleanSubtitle ? `${cleanSubtitle}. Scan with any phone camera — works 100% offline!` : undefined
    });
  }

  function downloadJsonFile(filename, dataObj, indent = 2) {
    const blob = new Blob([JSON.stringify(dataObj, null, indent)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    downloadFromUrl(filename, url);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function downloadFromUrl(filename, url) {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function encodeArenaLoadout(side) {
    const loadout = captureArenaLoadout(side);
    const unitId = side === 'attacker' ? state.attackerId : state.defenderId;
    const stock = new Map((getCatalogUnit(unitId).weapons || []).map((weapon) => [weapon.id, weapon]));
    const edited = loadout.weapons.some(({ id, count, active }) => {
      const base = stock.get(id);
      return !base || base.count !== count || Boolean(base.active) !== active;
    });
    if (!loadout.configured && !edited && !Object.keys(loadout.choices).length) return '';
    return JSON.stringify([
      loadout.models, Number(loadout.configured), loadout.choices,
      loadout.weapons.map(({ id, count, active, baseCount }) => [id, count, Number(active), baseCount])
    ]);
  }

  function decodeArenaLoadout(raw) {
    if (!raw || raw.length > 16000) return null;
    try {
      const data = JSON.parse(raw);
      if (!Array.isArray(data) || data.length !== 4 || !Array.isArray(data[3])) return null;
      const [models, configured, choices, weapons] = data;
      return {
        models, configured: configured === 1, choices,
        weapons: weapons.filter(Array.isArray).map(([id, count, active, baseCount]) => ({
          id, count, active: active === 1, baseCount
        }))
      };
    } catch {
      return null;
    }
  }

  function buildArenaShareUrl() {
    const params = new URLSearchParams();
    params.set('v', 'arena');
    params.set('a', state.attackerId);
    params.set('b', state.defenderId);
    params.set('ma', String(state.attacker ? state.attacker.models : 1));
    params.set('mb', String(state.options.defender.models || 1));
    params.set('m', state.mode || 'duel');
    const loadoutA = encodeArenaLoadout('attacker');
    const loadoutB = encodeArenaLoadout('defender');
    if (loadoutA) params.set('wa', loadoutA);
    if (loadoutB) params.set('wb', loadoutB);
    if (state.options.firstSide === 'B') params.set('fs', 'B');
    if (state.attackerLeaderId) params.set('la', state.attackerLeaderId);
    if (state.attackerSupportId) params.set('spa', state.attackerSupportId);
    if (state.defenderLeaderId) params.set('lb', state.defenderLeaderId);
    if (state.defenderSupportId) params.set('spb', state.defenderSupportId);
    const oa = state.options.attacker || {};
    const ob = state.options.defender || {};
    if (oa.inCover) params.set('ca', '1');
    if (ob.inCover) params.set('cb', '1');
    if (oa.stealth) params.set('sa', '1');
    if (ob.stealth) params.set('sb', '1');
    if (oa.enhancements && oa.enhancements.length) params.set('ea', oa.enhancements.map((x) => x.id).join(','));
    if (ob.enhancements && ob.enhancements.length) params.set('eb', ob.enhancements.map((x) => x.id).join(','));
    if (oa.detachmentId) {
      params.set('da', oa.detachmentId);
      if (oa.detachmentRuleOn === false) params.set('droa', '0');
    }
    if (ob.detachmentId) {
      params.set('db', ob.detachmentId);
      if (ob.detachmentRuleOn === false) params.set('drob', '0');
    }
    if (oa.activeStratagemIds && oa.activeStratagemIds.length) params.set('sta', oa.activeStratagemIds.join(','));
    if (ob.activeStratagemIds && ob.activeStratagemIds.length) params.set('stb', ob.activeStratagemIds.join(','));
    const encodeChoiceMap = (m, allowedIds) => Object.entries(m || {})
      .filter(([k, v]) => k && v && (!allowedIds || allowedIds.includes(k)))
      .map(([k, v]) => `${k}:${v}`).join(',');
    const stca = encodeChoiceMap(oa.stratagemChoices, oa.activeStratagemIds || []);
    const stcb = encodeChoiceMap(ob.stratagemChoices, ob.activeStratagemIds || []);
    if (stca) params.set('stca', stca);
    if (stcb) params.set('stcb', stcb);
    const encodeAbOverrides = (unit, o) => {
      const list = (ENGINE && ENGINE.getEnrichedUnitAbilities) ? ENGINE.getEnrichedUnitAbilities(unit) : ((unit && unit.abilities) || []);
      const am = (o && o.activeAbilities) || {};
      const diffs = [];
      for (const ab of list) {
        if (!ab || !ab.id) continue;
        const cur = ab.id in am ? Boolean(am[ab.id]) : Boolean(ab.defaultActive);
        if (cur !== Boolean(ab.defaultActive)) diffs.push(`${cur ? '+' : '-'}${ab.id}`);
      }
      return diffs.join(',');
    };
    const aba = encodeAbOverrides(state.attacker, oa);
    const abb = encodeAbOverrides(state.defender, ob);
    if (aba) params.set('aba', aba);
    if (abb) params.set('abb', abb);
    const abca = encodeChoiceMap(oa.abilityChoices);
    const abcb = encodeChoiceMap(ob.abilityChoices);
    if (abca) params.set('abca', abca);
    if (abcb) params.set('abcb', abcb);
    const enca = encodeChoiceMap(oa.enhancementChoices, (oa.enhancements || []).map((x) => x.id));
    const encb = encodeChoiceMap(ob.enhancementChoices, (ob.enhancements || []).map((x) => x.id));
    if (enca) params.set('enca', enca);
    if (encb) params.set('encb', encb);
    const drca = oa.detachmentId ? encodeChoiceMap(oa.detachmentRuleChoices) : '';
    const drcb = ob.detachmentId ? encodeChoiceMap(ob.detachmentRuleChoices) : '';
    if (drca) params.set('drca', drca);
    if (drcb) params.set('drcb', drcb);
    if (oa.fightOnDeathOn) params.set('foda', String(oa.fightOnDeathOn));
    if (ob.fightOnDeathOn) params.set('fodb', String(ob.fightOnDeathOn));
    const encodeTactics = (o) => [o.useGrenades ? 'g' : '', o.useTankShock ? 't' : '', o.useOverwatch ? 'o' : '', o.useCommandReroll ? 'c' : ''].join('');
    const ta = encodeTactics(oa);
    const tb = encodeTactics(ob);
    if (ta) params.set('ta', ta);
    if (tb) params.set('tb', tb);
    if (oa.regenMode && oa.regenMode !== 'auto') params.set('ra', oa.regenMode);
    if (ob.regenMode && ob.regenMode !== 'auto') params.set('rb', ob.regenMode);
    if (state.options.deadlyDemise === false) params.set('dd', '0');
    if (state.options.combatDistance != null && Number(state.options.combatDistance) > 0) params.set('dist', String(state.options.combatDistance));
    if (oa.engaged) params.set('enga', '1');
    if (ob.engaged) params.set('engb', '1');
    if (oa.battleShocked) params.set('bsa', '1');
    if (ob.battleShocked) params.set('bsb', '1');
    if (oa.indirectFire) params.set('ifa', '1');
    if (oa.indirectFire && oa.indirectSpotted) params.set('ifs', '1');
    if (ob.indirectFire) params.set('ifb', '1');
    if (ob.indirectFire && ob.indirectSpotted) params.set('ifsb', '1');
    if (oa.armorOfContempt) params.set('aoca', '1');
    if (ob.armorOfContempt) params.set('aocb', '1');
    if (oa.fnp) params.set('fnpa', String(oa.fnp));
    if (ob.fnp) params.set('fnpb', String(ob.fnp));
    const encodeFd = (list) => (list || []).map((x) => {
      const base = `${x.unitId}:${x.models || 1}:${x.fdModels !== undefined ? x.fdModels : ''}`;
      return x.weaponId ? `${base}:${encodeURIComponent(x.weaponId)}` : base;
    }).join('|');
    const fda = encodeFd(state.attackerEmbarked);
    const fdb = encodeFd(state.defenderEmbarked);
    if (fda) params.set('fda', fda);
    if (fdb) params.set('fdb', fdb);
    if (state.activeDeck && state.activeDeck !== 'd6') {
      params.set('deck', state.activeDeck);
      if (state.activeDeck === 'focusfire') {
        if (state.focusFireMode && state.focusFireMode !== 'shooting') params.set('ffm', state.focusFireMode);
        if (state.focusFireUnit2Id) params.set('ff2', state.focusFireUnit2Id);
        if (state.focusFireUnit2Models) params.set('ff2m', String(state.focusFireUnit2Models));
        if (state.focusFireUnit3Enabled && state.focusFireUnit3Id) {
          params.set('ff3', state.focusFireUnit3Id);
          if (state.focusFireUnit3Models) params.set('ff3m', String(state.focusFireUnit3Models));
        }
      }
    }
    return `${getShareBaseUrl()}?${params.toString()}`;
  }

  function encodeHomebrewUnitToken(unit) {
    if (!unit || !unit.name) return '';
    const encAb = (ab) => {
      if (!ab) return '';
      if (typeof ab === 'string') return ab;
      let s = String(ab.id || '');
      if (ab.keyword) s += `:${ab.keyword}`;
      if (ab.value !== undefined && ab.value !== null && ab.value !== '') s += `=${ab.value}`;
      if (ab.condition) s += `@${ab.condition}`;
      return s;
    };
    const buildPayload = (descCap, maxWeps, maxAbs, maxKw) => {
      const weps = (unit.weapons || []).filter((w) => w && w.name);
      const picked = weps.length > maxWeps
        ? [...weps.filter((w) => w.active !== false), ...weps.filter((w) => w.active === false)].slice(0, maxWeps)
        : weps;
      const st = unit.stats || {};
      const compact = {
        v: 2,
        id: String(unit.id || `hb-${Date.now().toString(36)}`).slice(0, 32),
        n: String(unit.name).slice(0, 56),
        f: String(unit.faction || 'Space Marines').slice(0, 32),
        p: Math.max(0, Math.round(Number(unit.pts) || 100)),
        m: Math.max(1, Math.min(30, Math.round(Number(unit.models) || 1))),
        mk: String(unit.modelKey || 'space-marine').slice(0, 36),
        st: [st.M || '6"', Number(st.T) || 4, Number(st.Sv) || 3, st.Inv != null && st.Inv !== '' ? Number(st.Inv) : 0, Number(st.W) || 2, st.Ld || '6+', Number(st.OC) || 1],
        w: picked.map((w) => {
          const abs = Array.isArray(w.abilities) ? w.abilities.map(encAb).filter(Boolean) : [];
          const row = [
            String(w.name).slice(0, 34),
            w.phase === 'fighting' ? 'f' : 's',
            w.phase === 'fighting' ? 'M' : String(w.range || '24"').replace(/"$/, ''),
            w.A, w.skill, w.S, w.AP, w.D
          ];
          const flags = (w.active === false ? 1 : 0) | (w.perModel === false ? 2 : 0);
          const cnt = Number(w.count) > 1 ? Number(w.count) : 0;
          if (abs.length || flags || cnt) row.push(abs);
          if (flags || cnt) row.push(flags);
          if (cnt) row.push(cnt);
          return row;
        })
      };
      if (maxKw > 0 && Array.isArray(unit.keywords) && unit.keywords.length) compact.kw = unit.keywords.slice(0, maxKw);
      if (Array.isArray(unit.coreAbilities) && unit.coreAbilities.length) compact.ca = unit.coreAbilities.slice(0, 6);
      if (maxAbs > 0 && Array.isArray(unit.abilities) && unit.abilities.length) {
        compact.ab = unit.abilities.slice(0, maxAbs).map((a) => (
          descCap > 0 ? [String(a.name || '').slice(0, 32), String(a.description || '').slice(0, descCap)] : [String(a.name || '').slice(0, 32)]
        ));
      }
      const bytes = new TextEncoder().encode(JSON.stringify(compact));
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    };
    // Target <= 760-char token so full URL (~820 bytes) scans cleanly via Offline ISO QR Code!
    let tok = buildPayload(90, 7, 4, 8);
    if (tok.length > 760) tok = buildPayload(0, 6, 3, 6);
    if (tok.length > 760) tok = buildPayload(0, 5, 2, 4);
    if (tok.length > 760) tok = buildPayload(0, 4, 0, 3);
    return tok;
  }

  function decodeHomebrewUnitToken(token) {
    const clean = String(token || '').trim().replace(/-/g, '+').replace(/_/g, '/');
    if (!clean) return null;
    const pad = clean.length % 4 ? '='.repeat(4 - (clean.length % 4)) : '';
    const bin = atob(clean + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const obj = JSON.parse(new TextDecoder().decode(bytes));
    if (!obj || !obj.n) return null;
    const id = String(obj.id || `hb-${Date.now().toString(36)}`);
    const clampNum = (v, lo, hi, fb) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : fb;
    };
    const decAb = (ab) => {
      if (ab && typeof ab === 'object') return ab;
      const raw = String(ab || '').trim();
      if (!raw) return null;
      const [mainAndVal, cond] = raw.split('@');
      const [idAndKw, valPart] = mainAndVal.split('=');
      const [abId, kw] = idAndKw.split(':');
      const out = { id: abId };
      if (kw) out.keyword = kw;
      if (valPart !== undefined && valPart !== '') out.value = /^\d+$/.test(valPart) ? Number(valPart) : valPart;
      if (cond) out.condition = cond;
      return out;
    };
    const stArr = Array.isArray(obj.st) ? obj.st : null;
    const rawSt = stArr
      ? { M: stArr[0], T: stArr[1], Sv: stArr[2], Inv: stArr[3] || null, W: stArr[4], Ld: stArr[5], OC: stArr[6] }
      : ((obj.st && typeof obj.st === 'object') ? obj.st : {});
    const invRaw = rawSt.Inv != null && rawSt.Inv !== '' && Number(rawSt.Inv) > 0 ? clampNum(rawSt.Inv, 2, 6, null) : null;
    const rawWeps = Array.isArray(obj.w) ? obj.w : [];
    const weapons = rawWeps.map((w, wi) => {
      if (Array.isArray(w)) {
        const phase = w[1] === 'f' ? 'fighting' : 'shooting';
        const rng = phase === 'fighting' ? 'Melee' : (String(w[2] || '24').endsWith('"') ? String(w[2]) : `${w[2]}"`);
        const flags = Number(w[9]) || 0;
        const cnt = Number(w[10]) || 1;
        return {
          id: `hb-w-${wi + 1}`,
          name: String(w[0] || `Weapon ${wi + 1}`),
          phase,
          range: rng,
          A: w[3] != null ? w[3] : 1,
          skill: w[4] != null ? w[4] : 3,
          S: w[5] != null ? w[5] : 4,
          AP: w[6] != null ? w[6] : 0,
          D: w[7] != null ? w[7] : 1,
          abilities: Array.isArray(w[8]) ? w[8].map(decAb).filter(Boolean) : [],
          active: (flags & 1) === 0,
          perModel: (flags & 2) === 0,
          count: cnt
        };
      }
      if (!w || !w.name) return null;
      return {
        id: w.id || `hb-w-${wi + 1}`,
        name: w.name, phase: w.phase || 'shooting', range: w.range || '24"',
        A: w.A != null ? w.A : 1, skill: w.skill != null ? w.skill : 3,
        S: w.S != null ? w.S : 4, AP: w.AP != null ? w.AP : 0, D: w.D != null ? w.D : 1,
        abilities: Array.isArray(w.abilities) ? w.abilities.map(decAb).filter(Boolean) : [],
        active: w.active !== false,
        perModel: w.perModel !== false,
        count: Number(w.count) || 1
      };
    }).filter(Boolean);
    const abilities = (Array.isArray(obj.ab) ? obj.ab : []).map((a) => {
      if (Array.isArray(a)) return a[0] ? { name: String(a[0]), description: String(a[1] || '') } : null;
      return (a && a.name) ? { name: String(a.name), description: String(a.description || '') } : null;
    }).filter(Boolean);
    return {
      id: id.startsWith('hb-') ? id : `hb-${id}`,
      name: String(obj.n).slice(0, 64),
      faction: String(obj.f || 'Space Marines').slice(0, 40),
      pts: clampNum(obj.p, 0, 5000, 100),
      models: clampNum(obj.m, 1, 30, 1),
      modelKey: String(obj.mk || 'space-marine'),
      stats: {
        M: String(rawSt.M || '6"').slice(0, 10),
        T: clampNum(rawSt.T, 1, 20, 4),
        Sv: clampNum(rawSt.Sv, 2, 7, 3),
        Inv: invRaw,
        W: clampNum(rawSt.W, 1, 40, 2),
        Ld: String(rawSt.Ld || '6+').slice(0, 6),
        OC: clampNum(rawSt.OC, 0, 16, 1)
      },
      keywords: Array.isArray(obj.kw) ? obj.kw.map((k) => String(k).slice(0, 32)) : [],
      coreAbilities: Array.isArray(obj.ca) ? obj.ca.map((c) => String(c).slice(0, 32)) : [],
      weapons,
      abilities,
      isCustomUpdated: true,
      editionTag: 'Shared Homebrew Profile',
      lastUpdated: new Date().toISOString().slice(0, 10)
    };
  }
  window.W40K_HOMEBREW_SHARE = { encodeHomebrewUnitToken, decodeHomebrewUnitToken };

  function shareEditedUnitLink() {
    if (!state.editorDraft || !state._syncEditorDraft) return;
    state._syncEditorDraft();
    const d = deepClone(state.editorDraft);
    const token = encodeHomebrewUnitToken(d);
    if (!token) { showToast('Could not encode custom datasheet.'); return; }
    const base = getShareBaseUrl();
    const url = `${base}?hb=${encodeURIComponent(token)}`;
    shareUrlOrCopy(url, `🔗 Share Custom Datasheet: ${d.name}`, `Scan or tap to import "${d.name}" (${d.faction}, ${d.pts} pts) directly into the 40K Dice Arena`, `🔗 Copied shareable URL for custom datasheet "${d.name}"!`);
  }

  function applyIncomingShareUrl(onlyArena = false) {
    if (!window.location || !window.location.search) return false;
    const params = new URLSearchParams(window.location.search);

    // 0. Incoming Shared Custom / Homebrew Datasheet (?hb=<token>)
    const hbToken = params.get('hb');
    if (hbToken && !onlyArena) {
      try {
        const unit = decodeHomebrewUnitToken(hbToken);
        if (unit) {
          const idx = state.catalog.findIndex((u) => u.id === unit.id);
          if (idx >= 0) state.catalog[idx] = unit;
          else state.catalog.unshift(unit);
          saveCustomOverrides();
          state.attackerFilter = { faction: 'ALL', query: '' };
          loadAttacker(unit.id, false);
          switchAppView('arena');
          recomputeAndRender(true);
          showToast(`🧬 Imported Shared Custom Unit "${unit.name}" (${unit.faction} · ${unit.pts} pts) into Unit A!`);
          return true;
        }
      } catch (err) {
        showToast(`Could not import shared custom unit: ${err.message}`);
      }
    }

    // 1. Incoming Shared Army Roster (?v=army&army=<token>)
    const armyToken = params.get('army');
    if (armyToken && state.armyBuilder && !onlyArena) {
      try {
        const res = state.armyBuilder.importSharedToken(armyToken);
        switchAppView('army');
        const msg = res.deduplicated
          ? `🛡️ Opened shared army "${res.army.name}" (${res.army.entries.length} units)!`
          : `📥 Imported shared army "${res.army.name}" (${res.army.entries.length} units)!`;
        showToast(msg);
        return true;
      } catch (err) {
        showToast(`Could not load shared army link: ${err.message}`);
      }
    }

    // 2. Incoming Shared Arena Matchup (?v=arena&a=...&b=... or ?v=arena&m=...)
    const unitAId = migrateUnitId(params.get('a'));
    const unitBId = migrateUnitId(params.get('b'));
    const validModes = new Set(['duel', 'shoot-duel', 'melee-duel', 'both', 'shooting', 'shoot-wipe', 'fighting']);
    const modeParam = params.get('m');
    if (unitAId || unitBId || (modeParam && validModes.has(modeParam))) {
      if (modeParam && validModes.has(modeParam)) state.mode = modeParam;
      if (params.get('fs') === 'B') state.options.firstSide = 'B';
      else if (params.get('fs') === 'A') state.options.firstSide = 'A';

      if (unitAId && state.catalog.some((u) => u.id === unitAId)) {
        state.attackerFilter = { faction: 'ALL', query: '' };
        loadAttacker(unitAId, false);
        const ma = parseInt(params.get('ma'), 10);
        if (ma >= 1 && ma <= 30) setAttackerModelCount(ma);
        const la = migrateUnitId(params.get('la'));
        const spa = migrateUnitId(params.get('spa'));
        const validLa = la && state.catalog.some((u) => u.id === la) ? la : null;
        const validSpa = spa && state.catalog.some((u) => u.id === spa) ? spa : null;
        if (validLa || validSpa) attachAttackerLeader(validLa, validSpa);
      }
      if (unitBId && state.catalog.some((u) => u.id === unitBId)) {
        state.defenderFilter = { faction: 'ALL', query: '' };
        loadDefender(unitBId, false);
        const mb = parseInt(params.get('mb'), 10);
        if (mb >= 1 && mb <= 30) state.options.defender.models = mb;
        const lb = migrateUnitId(params.get('lb'));
        const spb = migrateUnitId(params.get('spb'));
        const validLb = lb && state.catalog.some((u) => u.id === lb) ? lb : null;
        const validSpb = spb && state.catalog.some((u) => u.id === spb) ? spb : null;
        if (validLb || validSpb) attachDefenderLeader(validLb, validSpb);
      }

      const oa = state.options.attacker;
      const ob = state.options.defender;
      if (params.get('ca') === '1') oa.inCover = true;
      if (params.get('cb') === '1') ob.inCover = true;
      if (params.get('sa') === '1') oa.stealth = true;
      if (params.get('sb') === '1') ob.stealth = true;

      // Restore Enhancements, Detachment, Active Stratagems, Fight-on-Death, Core Tactics, Regen & Firing Deck!
      const parseEnhList = (raw) => (raw || '').split(',').filter(Boolean).map((eid) => {
        const found = state.enhancementCatalog.find((x) => x.id === eid);
        return found ? deepClone(found) : null;
      }).filter(Boolean);
      if (params.get('ea') && params.get('ea') !== '1') oa.enhancements = parseEnhList(params.get('ea'));
      if (params.get('eb') && params.get('eb') !== '1') ob.enhancements = parseEnhList(params.get('eb'));
      if (params.get('da')) { oa.detachmentId = params.get('da'); oa.detachmentRuleOn = params.get('droa') !== '0'; }
      if (params.get('db')) { ob.detachmentId = params.get('db'); ob.detachmentRuleOn = params.get('drob') !== '0'; }
      if (params.get('sta')) oa.activeStratagemIds = params.get('sta').split(',').filter(Boolean);
      if (params.get('stb')) ob.activeStratagemIds = params.get('stb').split(',').filter(Boolean);
      const parseChoiceMap = (raw) => {
        const out = {};
        for (const pair of (raw || '').split(',').filter(Boolean)) {
          const ci = pair.lastIndexOf(':');
          if (ci > 0) out[pair.slice(0, ci)] = pair.slice(ci + 1);
        }
        return out;
      };
      if (params.get('stca')) oa.stratagemChoices = parseChoiceMap(params.get('stca'));
      if (params.get('stcb')) ob.stratagemChoices = parseChoiceMap(params.get('stcb'));
      const applyAbOverrides = (o, raw) => {
        if (!raw) return;
        o.activeAbilities = o.activeAbilities || {};
        for (const tok of raw.split(',').filter(Boolean)) {
          if (tok.startsWith('+')) o.activeAbilities[tok.slice(1)] = true;
          else if (tok.startsWith('-')) o.activeAbilities[tok.slice(1)] = false;
        }
      };
      applyAbOverrides(oa, params.get('aba'));
      applyAbOverrides(ob, params.get('abb'));
      if (params.get('abca')) oa.abilityChoices = parseChoiceMap(params.get('abca'));
      if (params.get('abcb')) ob.abilityChoices = parseChoiceMap(params.get('abcb'));
      if (params.get('enca')) oa.enhancementChoices = parseChoiceMap(params.get('enca'));
      if (params.get('encb')) ob.enhancementChoices = parseChoiceMap(params.get('encb'));
      if (params.get('drca')) oa.detachmentRuleChoices = parseChoiceMap(params.get('drca'));
      if (params.get('drcb')) ob.detachmentRuleChoices = parseChoiceMap(params.get('drcb'));
      const foda = parseInt(params.get('foda'), 10);
      const fodb = parseInt(params.get('fodb'), 10);
      if (foda >= 1 && foda <= 6) oa.fightOnDeathOn = foda;
      if (fodb >= 1 && fodb <= 6) ob.fightOnDeathOn = fodb;
      const applyTactics = (o, raw) => {
        if (!raw) return;
        if (raw.includes('g')) o.useGrenades = true;
        if (raw.includes('t')) o.useTankShock = true;
        if (raw.includes('o')) o.useOverwatch = true;
        if (raw.includes('c')) o.useCommandReroll = true;
      };
      applyTactics(oa, params.get('ta'));
      applyTactics(ob, params.get('tb'));
      const validRegen = new Set(['off', 'auto', 'd3', 'model']);
      if (params.get('ra') && validRegen.has(params.get('ra'))) oa.regenMode = params.get('ra');
      if (params.get('rb') && validRegen.has(params.get('rb'))) ob.regenMode = params.get('rb');
      if (params.get('dd') === '0') state.options.deadlyDemise = false;
      const distP = Number(params.get('dist'));
      if (Number.isFinite(distP) && distP > 0 && distP <= MAX_ARENA_DISTANCE) state.options.combatDistance = distP;
      if (params.get('enga') === '1' || params.get('ea') === '1') oa.engaged = true;
      if (params.get('engb') === '1' || params.get('eb') === '1') ob.engaged = true;
      if (params.get('bsa') === '1') oa.battleShocked = true;
      if (params.get('bsb') === '1') ob.battleShocked = true;
      if (params.get('ifa') === '1') oa.indirectFire = true;
      if (params.get('ifs') === '1') oa.indirectSpotted = true;
      if (params.get('ifb') === '1') ob.indirectFire = true;
      if (params.get('ifsb') === '1') ob.indirectSpotted = true;
      if (params.get('aoca') === '1') oa.armorOfContempt = true;
      if (params.get('aocb') === '1') ob.armorOfContempt = true;
      const fnpa = parseInt(params.get('fnpa'), 10);
      const fnpb = parseInt(params.get('fnpb'), 10);
      if (fnpa >= 2 && fnpa <= 6) oa.fnp = fnpa;
      if (fnpb >= 2 && fnpb <= 6) ob.fnp = fnpb;

      const parseFd = (raw) => (raw || '').split('|').filter(Boolean).map((seg, i) => {
        const parts = seg.split(':');
        const pid = migrateUnitId(parts[0]);
        const pu = getCatalogUnit(pid);
        if (!pu) return null;
        const m = Math.max(1, Math.min(30, parseInt(parts[1], 10) || pu.models || 1));
        const fdM = parts[2] !== undefined && parts[2] !== '' ? Math.max(0, Math.min(m, parseInt(parts[2], 10) || 0)) : undefined;
        let wid = null;
        if (parts[3]) {
          try { wid = decodeURIComponent(parts.slice(3).join(':')); } catch { wid = parts[3]; }
        }
        const eligW = ENGINE.getEligibleFiringDeckWeapons ? ENGINE.getEligibleFiringDeckWeapons(pu) : [];
        const matchedW = wid ? eligW.find((w) => w.id === wid) : null;
        const defW = matchedW || (ENGINE.pickDefaultFiringDeckWeapon ? ENGINE.pickDefaultFiringDeckWeapon(pu) : null);
        return { slotKey: `sh-fd-${i}`, unitId: pu.id, models: m, weaponId: defW ? defW.id : null, fdModels: fdM };
      }).filter(Boolean);
      if (params.get('fda')) {
        state.attackerEmbarked = parseFd(params.get('fda'));
        rebuildSideWithFiringDeck('attacker');
      }
      if (params.get('fdb')) {
        state.defenderEmbarked = parseFd(params.get('fdb'));
        rebuildSideWithFiringDeck('defender');
      }
      if (unitAId === state.attackerId) restoreArenaLoadout('attacker', decodeArenaLoadout(params.get('wa')));
      if (unitBId === state.defenderId) restoreArenaLoadout('defender', decodeArenaLoadout(params.get('wb')));

      const deckParam = params.get('deck');
      if (deckParam && new Set(['d6', 'chart', 'squad', 'benchmark', 'durability', 'focusfire', 'alphastrike', 'counters', 'poptransport', 'overwatch', 'killmap', 'compare', 'attrition', 'roi', 'splitfire']).has(deckParam)) {
        state.activeDeck = deckParam;
        document.getElementById('arenaAdvancedAnalysis').open = true;
        document.querySelectorAll('#analyticsDeckTabs .tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.deck === deckParam));
        document.querySelectorAll('.deck-pane').forEach((p) => p.classList.toggle('active', p.id === `deck-${deckParam}`));
      }
      const ffm = params.get('ffm');
      if (ffm && new Set(['shooting', 'fighting', 'both']).has(ffm)) state.focusFireMode = ffm;
      const ff2 = migrateUnitId(params.get('ff2'));
      if (ff2 && state.catalog.some((u) => u.id === ff2)) {
        state.focusFireUnit2Id = ff2;
        state.focusFireUnit2CustomUnit = null;
        state.focusFireUnit2Opts = null;
        const ff2m = parseInt(params.get('ff2m'), 10);
        if (ff2m >= 1 && ff2m <= 30) state.focusFireUnit2Models = ff2m;
      }
      const ff3 = migrateUnitId(params.get('ff3'));
      if (ff3 && state.catalog.some((u) => u.id === ff3)) {
        state.focusFireUnit3Enabled = true;
        state.focusFireUnit3Id = ff3;
        state.focusFireUnit3CustomUnit = null;
        state.focusFireUnit3Opts = null;
        const ff3m = parseInt(params.get('ff3m'), 10);
        if (ff3m >= 1 && ff3m <= 30) state.focusFireUnit3Models = ff3m;
      }
      switchAppView('arena');
      recomputeAndRender(!onlyArena);
      if (!onlyArena) showToast(`🔗 Loaded shared duel: ${state.attacker.name} vs ${state.defender.name}!`);
      return true;
    }

    if (onlyArena) return false;
    if (params.get('v') === 'army') {
      const bfPanel = params.get('bf');
      if (state.armyBuilder && bfPanel) {
        state.armyBuilder.subTab = 'roster';
        state.armyBuilder.auditOpen = bfPanel === 'audit';
        state.armyBuilder.briefingOpen = bfPanel === 'briefing';
        state.armyBuilder.matchupOpen = bfPanel === 'matchup';
        state.armyBuilder.metaCompareOpen = bfPanel === 'meta';
        state.armyBuilder.teamPairOpen = bfPanel === 'teampair';
      }
      switchAppView('army');
      return true;
    }
    if (params.get('v') === 'meta') {
      switchAppView('meta');
      return true;
    }
    if (params.get('room') || params.get('sbs') || params.get('v') === 'scoreboard' || params.get('v') === 'map' || params.get('v') === 'roller' || params.get('v') === 'history') {
      if (state.scoreboard) {
        const vv = params.get('v');
        const roomParam = params.get('room');
        const snapParam = params.get('sbs');
        if (roomParam || snapParam) {
          state.scoreboard.subView = 'score';
        } else {
          state.scoreboard.subView = vv === 'map' ? 'map' : (vv === 'roller' ? 'roller' : (vv === 'history' ? 'history' : 'score'));
        }
        if (snapParam && typeof state.scoreboard.importSnapshotEncoded === 'function') {
          state.scoreboard.importSnapshotEncoded(snapParam);
        }
        if (roomParam && typeof state.scoreboard.joinLiveRoom === 'function') {
          const role = params.get('role') === 'spectator' ? 'spectator' : 'guest';
          state.scoreboard.joinLiveRoom(roomParam, { role });
        }
      }
      switchAppView('scoreboard');
      return true;
    }
    return false;
  }

  function openArmyImportExportModal(activeArmy, allArmies) {
    const AB = window.W40K_ARMY_BUILDER;
    if (!AB || !state.armyBuilder) return;
    const catMap = new Map(state.catalog.map((u) => [u.id, u]));
    const validation = AB.validateArmy(activeArmy, catMap, CODEX);
    const shareUrl = state.armyBuilder.getShareUrl();
    const body = document.getElementById('armyIoModalBody');
    const title = document.getElementById('armyIoModalTitle');
    if (title) title.textContent = `Import, Export & Share Armies — ${activeArmy.name || 'Untitled Army'}`;

    body.innerHTML = `
      <div class="army-io-grid">
        <section class="army-io-card">
          <div class="army-io-head">
            <strong>📤 Export &amp; Share Active Army</strong>
            <span class="bf-pts-badge">${validation.totalPts.toLocaleString()} / ${validation.limit.toLocaleString()} PTS</span>
          </div>
          <p class="army-io-desc">
            Move your army rosters between PC and phone, share a live phone-ready link with friends, or export in official Warhammer 40,000 App format.
          </p>
          <div class="army-io-actions">
            <button type="button" id="btnIoShareLink" class="btn btn-primary">🔗 Share Phone Link</button>
            <button type="button" id="btnIoCopyBcpWtc" class="btn">🏆 Copy BCP / WTC Format</button>
            <button type="button" id="btnIoCopyText" class="btn">📋 Copy 40K App Text</button>
            <button type="button" id="btnIoDownloadJson" class="btn">💾 Download Army (.json)</button>
            <button type="button" id="btnIoDownloadAll" class="btn">📦 ${allArmies.length === 1 ? 'Backup 1 Army (.json)' : `Backup All ${allArmies.length} Armies (.json)`}</button>
          </div>
          <label class="bf-field-lbl" style="margin-top:10px;">Direct Shareable Phone URL
            <div class="army-io-url-row">
              <input type="text" id="inpIoShareUrl" readonly value="${esc(shareUrl)}" aria-label="Direct shareable army URL" />
              <button type="button" id="btnIoCopyUrl" class="btn btn-sm">Copy URL</button>
            </div>
          </label>
        </section>

        <section class="army-io-card">
          <div class="army-io-head">
            <strong>📥 Import Army Roster</strong>
            <span style="font-size:11px;color:var(--muted);">NewRecruit .json · BattleScribe .ros/.rosz · 40K App · BCP</span>
          </div>
          <p class="army-io-desc">
            Drop or choose a <strong>NewRecruit <code>.json</code></strong>, <strong>BattleScribe <code>.ros</code> / <code>.rosz</code></strong>, or 40K App <code>.txt</code> file — or paste any list or shared link below.
          </p>
          <div id="ioDropZone" class="army-io-dropzone">
            <div class="army-io-file-row" style="margin:0;">
              <label class="btn btn-sm btn-primary" style="cursor:pointer;">
                📂 Choose .rosz / .ros / .json / .txt
                <input type="file" id="inpIoFile" accept=".rosz,.ros,.xml,.json,.txt,application/json,application/xml,text/xml,text/plain,application/zip" style="display:none;" />
              </label>
              <span id="ioFileStatus" style="font-size:12px;color:var(--muted);">or drag &amp; drop a file here (native .rosz unzip works 100% offline!)</span>
            </div>
          </div>
          <textarea id="txtIoPaste" class="army-io-textarea" rows="7" placeholder="Paste NewRecruit JSON, BattleScribe .ros XML, Battle Forge JSON, a Shared Army URL (?v=army&army=...), or 40K App / BCP / WTC text list here..."></textarea>
          <div id="ioImportFeedback" class="army-io-feedback" style="display:none;"></div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px;">
            <button type="button" id="btnIoClearPaste" class="btn btn-sm">Clear</button>
            <button type="button" id="btnIoRunImport" class="btn btn-primary">📥 Import Army Now</button>
          </div>
        </section>
      </div>
    `;

    const feedbackEl = body.querySelector('#ioImportFeedback');
    const showFeedback = (msg, isError) => {
      feedbackEl.style.display = 'block';
      feedbackEl.className = `army-io-feedback ${isError ? 'err' : 'ok'}`;
      feedbackEl.innerHTML = msg;
    };

    const runImport = (rawText) => {
      try {
        const res = state.armyBuilder.importArmiesFromInput(rawText);
        const names = res.armies.map((a) => `${esc(a.name)} (${a.entries.length} units)`).join(', ');
        const warnHtml = res.warnings && res.warnings.length
          ? `<div style="margin-top:4px;font-size:11.5px;opacity:0.9;">Notes: ${res.warnings.slice(0, 4).map(esc).join(' · ')}</div>`
          : '';
        showFeedback(`✓ Imported ${res.armies.length} ${res.armies.length === 1 ? 'army' : 'armies'} (${esc(res.formatDetected)}): <strong>${names}</strong>${warnHtml}`, false);
        showToast(`📥 Imported ${res.armies[0].name} (${res.armies[0].entries.length} units)!`);
        setTimeout(() => closeModal('armyIoModal'), 850);
      } catch (err) {
        showFeedback(`⚠ ${esc(err.message || 'Could not import army data.')}`, true);
      }
    };

    body.querySelector('#btnIoShareLink').addEventListener('click', () => {
      shareUrlOrCopy(
        shareUrl,
        `${activeArmy.name} — Warhammer 40K (11th Ed) Army Roster`,
        `Check out my ${activeArmy.faction} (${validation.totalPts} pts) army in 40K Dice Arena:`,
        `🔗 Copied phone-ready link for "${activeArmy.name}"!`
      );
    });
    body.querySelector('#btnIoCopyUrl').addEventListener('click', () => {
      copyTextToClipboard(shareUrl, `🔗 Copied shareable URL for "${activeArmy.name}"!`);
    });
    body.querySelector('#inpIoShareUrl').addEventListener('focus', (e) => e.target.select());

    body.querySelector('#btnIoDownloadJson').addEventListener('click', () => {
      const payload = AB.exportArmyToJson(activeArmy, catMap, CODEX);
      const fname = `${AB.slugifyFilename(activeArmy.name)}.w40k.json`;
      downloadJsonFile(fname, payload);
      showToast(`💾 Downloaded ${fname}`);
    });

    body.querySelector('#btnIoDownloadAll').addEventListener('click', () => {
      const payload = AB.exportAllArmiesToJson(allArmies, catMap, CODEX);
      const fname = `w40k-armies-backup-${new Date().toISOString().slice(0, 10)}.w40k.json`;
      downloadJsonFile(fname, payload);
      showToast(`📦 Backed up all ${allArmies.length} armies to ${fname}`);
    });

    body.querySelector('#btnIoCopyText').addEventListener('click', () => {
      const txt = AB.formatArmyExportText(activeArmy, catMap, CODEX);
      copyTextToClipboard(txt, `📋 Copied "${activeArmy.name}" in Warhammer 40K App text format!`);
    });

    body.querySelector('#btnIoCopyBcpWtc').addEventListener('click', () => {
      const txt = AB.formatArmyExportBcpWtc(activeArmy, catMap, CODEX);
      copyTextToClipboard(txt, `🏆 Copied "${activeArmy.name}" in BCP / WTC Tournament Submission format!`);
    });

    const handleImportedFile = async (file) => {
      if (!file) return;
      const statusEl = body.querySelector('#ioFileStatus');
      statusEl.textContent = `Loading: ${file.name}…`;
      try {
        if (/\.rosz$/i.test(file.name) || file.type === 'application/zip') {
          const buf = await file.arrayBuffer();
          const extracted = await AB.extractRoszBuffer(buf);
          statusEl.textContent = `Extracted ${file.name} (${Math.round(extracted.length / 1024)} KB XML)`;
          body.querySelector('#txtIoPaste').value = extracted.slice(0, 60000);
          runImport(extracted);
        } else {
          const text = await file.text();
          statusEl.textContent = `Loaded: ${file.name}`;
          body.querySelector('#txtIoPaste').value = text.slice(0, 60000);
          runImport(text);
        }
      } catch (err) {
        statusEl.textContent = `Failed to read ${file.name}`;
        showFeedback(`⚠ ${esc(err.message || 'Could not read file.')}`, true);
      }
    };

    body.querySelector('#inpIoFile').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      handleImportedFile(file);
    });

    const dropZone = body.querySelector('#ioDropZone');
    if (dropZone) {
      dropZone.addEventListener('dragover', (ev) => { ev.preventDefault(); dropZone.classList.add('drag-over'); });
      dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
      dropZone.addEventListener('drop', (ev) => {
        ev.preventDefault();
        dropZone.classList.remove('drag-over');
        const file = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
        if (file) handleImportedFile(file);
      });
    }

    body.querySelector('#btnIoClearPaste').addEventListener('click', () => {
      body.querySelector('#txtIoPaste').value = '';
      feedbackEl.style.display = 'none';
    });

    body.querySelector('#btnIoRunImport').addEventListener('click', () => {
      runImport(body.querySelector('#txtIoPaste').value);
    });

    openModal('armyIoModal');
  }

  function showPwaUpdateBanner(message) {
    const banner = document.getElementById('pwaUpdateBanner');
    const txt = document.getElementById('pwaUpdateText');
    if (!banner) return;
    if (txt && message) txt.textContent = message;
    banner.hidden = false;
    const btnReload = document.getElementById('btnPwaReloadNow');
    const btnDismiss = document.getElementById('btnPwaDismiss');
    if (btnReload && !btnReload._bound) {
      btnReload._bound = true;
      btnReload.addEventListener('click', () => window.location.reload());
    }
    if (btnDismiss && !btnDismiss._bound) {
      btnDismiss._bound = true;
      btnDismiss.addEventListener('click', () => { banner.hidden = true; });
    }
  }

  function initPwaAndMobileSupport() {
    // 1. Register Offline-First Service Worker on HTTPS / localhost + Live Update Toast!
    if (
      'serviceWorker' in navigator &&
      window.location &&
      (window.location.protocol === 'https:' || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (hadController) {
          showPwaUpdateBanner('✨ App & 11th Edition data updated — tap to reload!');
        }
      });
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => { /* ignore */ });
      });
    }

    // 2. First-tap Web Audio unlock for iPhone Safari & Android Chrome
    const unlockOnce = () => {
      if (window.W40K_SFX) window.W40K_SFX.unlock();
      document.removeEventListener('touchstart', unlockOnce);
      document.removeEventListener('pointerdown', unlockOnce);
    };
    document.addEventListener('touchstart', unlockOnce, { passive: true, once: true });
    document.addEventListener('pointerdown', unlockOnce, { passive: true, once: true });

    // 3. Install to Phone / Home Screen Prompt (Android/Chrome native + iOS Safari helper)
    const btnInstall = document.getElementById('btnInstallPwa');
    let deferredInstallPrompt = null;
    const isStandalone = Boolean(
      (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) ||
      window.navigator.standalone === true
    );
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent || '');

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (btnInstall && !isStandalone) btnInstall.style.display = '';
    });

    if (isIos && !isStandalone && btnInstall) {
      btnInstall.style.display = '';
      btnInstall.textContent = '📲 Add to Phone';
    }

    if (btnInstall) {
      btnInstall.addEventListener('click', () => {
        if (deferredInstallPrompt) {
          deferredInstallPrompt.prompt();
          deferredInstallPrompt.userChoice.then((choice) => {
            if (choice && choice.outcome === 'accepted') {
              btnInstall.style.display = 'none';
              showToast('📲 Installed 40K Dice Arena to your home screen!');
            }
            deferredInstallPrompt = null;
          }).catch(() => {});
        } else if (isIos) {
          showToast('📲 On iPhone: tap Safari Share (□↑) → "Add to Home Screen" for full-screen offline play!');
        }
      });
    }

    window.addEventListener('appinstalled', () => {
      if (btnInstall) btnInstall.style.display = 'none';
    });

    // 4. Live Wahapedia & Official GW Errata update check on boot + whenever the phone/tab returns from background!
    if (window.location && /^https?:$/i.test(window.location.protocol)) {
      let lastLiveCheckMs = 0;
      const runLivePoll = () => {
        const now = Date.now();
        if (now - lastLiveCheckMs < 15 * 60 * 1000) return;
        lastLiveCheckMs = now;
        checkForWahapediaUpdates(false, null);
        if ('serviceWorker' in navigator && navigator.serviceWorker.getRegistration) {
          navigator.serviceWorker.getRegistration().then((reg) => { if (reg && reg.update) reg.update().catch(() => {}); }).catch(() => {});
        }
      };
      setTimeout(runLivePoll, 2200);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) runLivePoll();
      });
    }
  }

  function checkForWahapediaUpdates(interactive, statusEl) {
    if (!window.location || !/^https?:$/i.test(window.location.protocol)) {
      const msg = 'Run Sync-Wahapedia-Now.bat locally, or open the hosted GitHub Pages link for automatic 6-hourly cloud sync.';
      if (statusEl) statusEl.textContent = msg;
      if (interactive) showToast('ℹ️ ' + msg);
      return;
    }
    const loadedTs = (LIVE_ERRATA && LIVE_ERRATA.WAHAPEDIA_TIMESTAMP) || (DATA && DATA.WAHAPEDIA_TIMESTAMP) || (DATA && DATA.ROSTER_LAST_UPDATED) || (CODEX && CODEX.LAST_UPDATED) || '';
    const loadedGwHash = (LIVE_ERRATA && LIVE_ERRATA.GW_DOWNLOADS_HASH) || '';
    const loadedGwRulesHash = (LIVE_ERRATA && (LIVE_ERRATA.GW_RULES_HASH || (LIVE_ERRATA.GW_LIVE_RULES && LIVE_ERRATA.GW_LIVE_RULES.hash))) || '';
    const loadedMdHash = (LIVE_ERRATA && LIVE_ERRATA.MISSION_DECK && LIVE_ERRATA.MISSION_DECK.contentHash) || '';
    const loadedSyncUtc = (LIVE_ERRATA && LIVE_ERRATA.LAST_SYNCED_UTC) || '';
    fetch(`./data/sync-meta.json?t=${Date.now()}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((meta) => {
        if (!meta || !meta.wahapediaTimestamp) {
          if (statusEl) statusEl.textContent = 'Sync manifest unavailable.';
          return;
        }
        state.syncMeta = meta;
        const wahaNewer = Boolean(loadedTs && meta.wahapediaTimestamp > loadedTs);
        const gwNewer = Boolean(loadedGwHash && meta.gwDownloadsHash && meta.gwDownloadsHash !== loadedGwHash);
        const gwRulesNewer = Boolean(loadedGwRulesHash && meta.gwRulesHash && meta.gwRulesHash !== loadedGwRulesHash);
        const mdNewer = Boolean(loadedMdHash && meta.missionDeck && meta.missionDeck.contentHash && meta.missionDeck.contentHash !== loadedMdHash);
        const utcNewer = Boolean(loadedSyncUtc && meta.lastSyncedUtc && meta.lastSyncedUtc > loadedSyncUtc && (wahaNewer || gwNewer || gwRulesNewer || mdNewer));
        if (wahaNewer || gwNewer || gwRulesNewer || mdNewer || utcNewer) {
          const diffBit = meta.latestChangelogSummary ? ` (${meta.latestChangelogSummary})` : '';
          const msg = `New 11th Ed Official GW (${meta.mfmVersion || 'v1.7'}) & Wahapedia data (${meta.wahapediaDate})${diffBit} — tap Refresh!`;
          if (statusEl) statusEl.textContent = '✓ ' + msg;
          showPwaUpdateBanner(`✨ ${msg}`);
          if ('serviceWorker' in navigator && navigator.serviceWorker.getRegistration) {
            navigator.serviceWorker.getRegistration().then((reg) => { if (reg && reg.update) reg.update().catch(() => {}); }).catch(() => {});
          }
          if (interactive) window.location.reload();
        } else {
          const gwTxt = meta.officialDocsCount ? ` · ${meta.officialDocsCount} GW PDFs` : '';
          const okMsg = `✓ Live & up to date (Wahapedia ${meta.wahapediaDate}${gwTxt} · ${meta.totalUnits.toLocaleString()} units)`;
          if (statusEl) statusEl.textContent = okMsg;
          if (interactive) showToast(okMsg);
        }
      })
      .catch(() => {
        if (statusEl) statusEl.textContent = 'Offline — using cached 11th Ed GW Errata & Wahapedia data.';
        if (interactive) showToast('Offline — using cached 11th Ed GW Errata & Wahapedia data.');
      });
  }

  // =========================================================================
  // 15. INITIALIZATION & GLOBAL EVENT BINDINGS
  // =========================================================================
  function initTheme() {
    const validThemes = new Set(['dark', 'oled', 'light']);
    try {
      const qs = (window.location && window.location.search) ? new URLSearchParams(window.location.search) : null;
      const urlTheme = qs ? qs.get('theme') : null;
      const saved = localStorage.getItem(THEME_KEY);
      const chosen = validThemes.has(urlTheme) ? urlTheme : (validThemes.has(saved) ? saved : 'dark');
      document.documentElement.setAttribute('data-theme', chosen);
      const urlCb = qs ? qs.get('colorblind') : null;
      const savedCb = urlCb === '1' || (urlCb !== '0' && localStorage.getItem(CB_MODE_KEY) === '1');
      document.documentElement.dataset.cb = savedCb ? '1' : '0';
    } catch { /* ignore */ }
    const syncIcon = () => {
      const cur = document.documentElement.getAttribute('data-theme') || 'dark';
      const btn = document.getElementById('btnThemeToggle');
      if (btn) {
        const icon = cur === 'dark' ? '🔋' : (cur === 'oled' ? '☀️' : '🌙');
        const nextLbl = cur === 'dark' ? 'OLED' : (cur === 'oled' ? 'Light' : 'Dark');
        btn.innerHTML = `${icon}<span class="util-mob-lbl"> ${nextLbl}</span>`;
        btn.title = cur === 'dark'
          ? 'Current: Dark Obsidian · Tap for OLED True-Black (AMOLED Battery Saver)'
          : (cur === 'oled' ? 'Current: OLED True-Black · Tap for Light Parchment' : 'Current: Light Parchment · Tap for Dark Obsidian');
      }
      const metaTheme = document.getElementById('metaThemeColor');
      if (metaTheme) metaTheme.setAttribute('content', cur === 'light' ? '#f3ede0' : (cur === 'oled' ? '#000000' : '#11120f'));
      const cbBtn = document.getElementById('btnColorblindToggle');
      const cbOn = document.documentElement.dataset.cb === '1';
      if (cbBtn) {
        cbBtn.innerHTML = `👁️<span class="util-mob-lbl"> ${cbOn ? 'CB On' : 'CB'}</span>`;
        cbBtn.classList.toggle('cb-on', cbOn);
        cbBtn.setAttribute('aria-pressed', String(cbOn));
        cbBtn.title = cbOn ? 'Colorblind-Safe Palette (Okabe-Ito): ON — Tap to disable' : 'Toggle Colorblind-Safe High-Contrast Palette (Okabe-Ito)';
      }
    };
    syncIcon();
    const themeBtn = document.getElementById('btnThemeToggle');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        const cur = document.documentElement.getAttribute('data-theme') || 'dark';
        const next = cur === 'dark' ? 'oled' : (cur === 'oled' ? 'light' : 'dark');
        document.documentElement.setAttribute('data-theme', next);
        try { localStorage.setItem(THEME_KEY, next); } catch { /* ignore */ }
        syncIcon();
        renderChart();
        if (state.metaStats && state.appView === 'meta') state.metaStats.drawMatrixChart();
        if (state.scoreboard && state.scoreboard.mapCtrl) state.scoreboard.mapCtrl.draw();
        showToast(next === 'oled' ? '🔋 OLED True-Black GT Battery-Saver Theme enabled!' : (next === 'light' ? '☀️ Imperial Parchment Light Theme enabled!' : '🌙 Dark Obsidian Theme enabled!'));
      });
    }
    const cbBtn = document.getElementById('btnColorblindToggle');
    if (cbBtn) {
      cbBtn.addEventListener('click', () => {
        const next = document.documentElement.dataset.cb === '1' ? '0' : '1';
        document.documentElement.dataset.cb = next;
        try { localStorage.setItem(CB_MODE_KEY, next); } catch { /* ignore */ }
        syncIcon();
        renderChart();
        if (state.activeDeck === 'killmap') renderKillHeatmapPanel();
        if (state.metaStats && state.appView === 'meta') state.metaStats.drawMatrixChart();
        if (state.scoreboard && state.scoreboard.mapCtrl) state.scoreboard.mapCtrl.render();
        showToast(next === '1' ? '👁️ Colorblind-Safe Palette (Okabe-Ito) enabled!' : '👁️ Standard color palette restored.');
      });
    }
    window.addEventListener('themechange', () => {
      syncIcon();
      renderChart();
      if (state.metaStats && state.appView === 'meta') state.metaStats.drawMatrixChart();
      if (state.scoreboard && state.scoreboard.mapCtrl) state.scoreboard.mapCtrl.draw();
    });
  }

  function bindGlobalEvents() {
    // Phase switcher
    document.querySelectorAll('.phase-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.mode = btn.dataset.mode;
        recomputeAndRender(true);
      });
    });

    // Quick Duel Showcase Pills
    document.querySelectorAll('.preset-pill[data-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (window.W40K_SFX) window.W40K_SFX.unlock();
        const [idA, idB, mode] = btn.dataset.preset.split('|');
        state.mode = mode || 'duel';
        state.attackerFilter = { faction: 'ALL', query: '' };
        state.defenderFilter = { faction: 'ALL', query: '' };
        loadAttacker(idA, false);
        loadDefender(idB, false);
        recomputeAndRender(true);
        showToast(`⚔️ Loaded ${state.attacker.name} vs ${state.defender.name}`);
      });
    });

    // Random Duel QoL Generator (picks a balanced matchup from all 1,006 official units!)
    const btnRandom = document.getElementById('btnRandomDuel');
    if (btnRandom) {
      btnRandom.addEventListener('click', () => {
        if (window.W40K_SFX) {
          window.W40K_SFX.unlock();
          window.W40K_SFX.playDiceRoll(4);
        }
        const pool = state.catalog;
        if (pool.length < 2) return;
        let pickA = pool[Math.floor(Math.random() * pool.length)];
        let pickB = null;
        for (let tries = 0; tries < 18; tries++) {
          const cand = pool[Math.floor(Math.random() * pool.length)];
          if (cand.id === pickA.id) continue;
          const pA = Number(pickA.pts) || 120;
          const pB = Number(cand.pts) || 120;
          const ratio = Math.max(pA, pB) / Math.max(1, Math.min(pA, pB));
          if (ratio <= 2.1 || tries === 17) {
            pickB = cand;
            break;
          }
        }
        if (!pickB) pickB = pool[(pool.indexOf(pickA) + 1) % pool.length];
        if (!isMultiRoundMode(state.mode)) state.mode = 'duel';
        // If already in Shoot Duel or Shoot to Wipe, prefer units that actually carry ranged weapons!
        if (state.mode === 'shoot-duel' || state.mode === 'shoot-wipe') {
          const shooters = pool.filter((u) => (u.weapons || []).some((w) => w.phase === 'shooting' && w.active && Number(w.count) > 0));
          if (shooters.length >= 2) {
            pickA = shooters[Math.floor(Math.random() * shooters.length)];
            pickB = null;
            for (let tries = 0; tries < 18; tries++) {
              const cand = shooters[Math.floor(Math.random() * shooters.length)];
              if (cand.id === pickA.id) continue;
              const pA = Number(pickA.pts) || 120;
              const pB = Number(cand.pts) || 120;
              const ratio = Math.max(pA, pB) / Math.max(1, Math.min(pA, pB));
              if (ratio <= 2.1 || tries === 17) {
                pickB = cand;
                break;
              }
            }
            if (!pickB) pickB = shooters[(shooters.indexOf(pickA) + 1) % shooters.length];
          }
        }
        state.attackerFilter = { faction: 'ALL', query: '' };
        state.defenderFilter = { faction: 'ALL', query: '' };
        loadAttacker(pickA.id, false);
        loadDefender(pickB.id, false);
        recomputeAndRender(true);
        showToast(`🎲 Random Clash: ${state.attacker.name} (${state.attacker.faction}) vs ${state.defender.name} (${state.defender.faction})!`);
      });
    }

    // Copy Battle Summary QoL Button
    function buildBattleSummaryText() {
      const a = state.attacker;
      const b = state.defender;
      const oA = state.options.attacker;
      const oB = state.options.defender;
      const sim = state.simResults;
      const modeNames = { duel: 'Full Duel', 'shoot-duel': 'Shoot Duel (Shooting Only)', 'melee-duel': 'Fight Duel (Melee Only)', both: 'Shoot → Fight', shooting: 'Shooting', 'shoot-wipe': 'Shoot to Wipe (One-Way Shooting Until Elimination)', fighting: 'Fighting' };
      const tagsA = [oA.stealth ? 'Stealth' : (oA.inCover ? 'Cover (BS-1)' : null), oA.fnp ? `FNP ${oA.fnp}+` : null, oA.armorOfContempt ? 'AoC' : null].filter(Boolean);
      const tagsB = [oB.stealth ? 'Stealth' : (oB.inCover ? 'Cover (BS-1)' : null), oB.fnp ? `FNP ${oB.fnp}+` : null, oB.armorOfContempt ? 'AoC' : null].filter(Boolean);
      const lines = [
        `⚔️ Warhammer 40,000 (11th Ed) — ${modeNames[state.mode] || state.mode}`,
        `• Unit A: ${a.models}× ${a.name} (${a.faction}${a.pts ? `, ${a.pts} pts` : ''})${tagsA.length ? ` [${tagsA.join(', ')}]` : ''}`,
        `• Unit B: ${oB.models}× ${b.name} (${b.faction}${b.pts ? `, ${b.pts} pts` : ''})${tagsB.length ? ` [${tagsB.join(', ')}]` : ''}`
      ];
      if (state.duelSim && state.mode === 'shoot-wipe') {
        const ds = state.duelSim;
        const avgV = ds.avgRoundsToWipe != null ? `${fmt(ds.avgRoundsToWipe, 2)} volleys` : `>${ds.maxRounds || 20} volleys`;
        lines.push(`• One-Way Shoot to Wipe (10,000 runs): Avg ${avgV}${ds.medianRoundsToWipe != null ? ` (Median ${ds.medianRoundsToWipe}${ds.p90RoundsToWipe != null ? `, 90% by Volley ${ds.p90RoundsToWipe}` : ''})` : ''} · Total DMG: ${fmt(ds.avgTotalDmgToB, 1)} / ${ds.maxHpB} W · Wipe Rate: ${pct(ds.wipeProb)}`);
      } else if (state.duelSim) {
        const firstUnit = state.options.firstSide === 'B' ? b.name : a.name;
        lines.push(`• 1st Striker: ${firstUnit}`);
        lines.push(`• 10,000-Duel Win Odds: ${a.name} ${pct(state.duelSim.winAProb)} | ${b.name} ${pct(state.duelSim.winBProb)}${state.duelSim.drawProb > 0.001 ? ` | Draw ${pct(state.duelSim.drawProb)}` : ''} (Avg ${fmt(state.duelSim.avgRounds, 1)} rds)`);
      }
      if (sim && sim.summary) {
        lines.push(`• Volley Expected (${a.name} → ${b.name}): ${fmt(sim.summary.meanSlain)} / ${sim.startModels} slain (${pct(sim.summary.wipeProb)} wipe) · ${fmt(sim.summary.meanDmg)} / ${sim.maxTotalHp} W`);
      }
      if (state.timeline) {
        const tl = state.timeline;
        if (state.mode === 'shoot-wipe') {
          const dmg = tl.totalDmgToB != null ? tl.totalDmgToB : (tl.maxHpB - tl.remHpB);
          lines.push(tl.eliminatedB
            ? `• Live Roll Result: ${b.name} eliminated in ${tl.rounds} volley${tl.rounds === 1 ? '' : 's'} (${dmg} total DMG)`
            : `• Live Roll Result: ${b.name} survived with ${tl.remHpB}/${tl.maxHpB}W left after ${tl.rounds} volley${tl.rounds === 1 ? '' : 's'} (${dmg} DMG)`);
        } else {
          const winLabel = tl.winner === 'A' ? `${a.name} Victory` : (tl.winner === 'B' ? `${b.name} Victory` : 'Ongoing / Draw');
          lines.push(`• Live Roll Result: ${winLabel} (${a.name}: ${tl.remHpA}/${tl.maxHpA}W, ${b.name}: ${tl.remHpB}/${tl.maxHpB}W in ${tl.rounds} rd${tl.rounds > 1 ? 's' : ''})`);
        }
      }
      return lines.join('\n');
    }

    const btnCopy = document.getElementById('btnCopySummary');
    if (btnCopy) {
      btnCopy.addEventListener('click', () => {
        const text = buildBattleSummaryText();
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(text)
            .then(() => showToast('📋 Copied 40K battle & odds summary to clipboard!'))
            .catch(() => {
              const ta = document.createElement('textarea');
              ta.value = text;
              ta.style.position = 'fixed';
              ta.style.opacity = '0';
              document.body.appendChild(ta);
              ta.select();
              try { document.execCommand('copy'); } catch { /* ignore */ }
              document.body.removeChild(ta);
              showToast('📋 Copied 40K battle & odds summary to clipboard!');
            });
        } else {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          try { document.execCommand('copy'); } catch { /* ignore */ }
          document.body.removeChild(ta);
          showToast('📋 Copied 40K battle & odds summary to clipboard!');
        }
      });
    }

    // Arena Playback Controls (Play / Pause Toggle)
    const btnArenaPlay = document.getElementById('btnArenaPlay');
    const toggleArenaPlayPause = () => {
      if (window.W40K_SFX) window.W40K_SFX.unlock();
      if (!state.arena) return;
      if (state.arena.playing) {
        state.arena.stopPlayback();
        btnArenaPlay.textContent = '▶ Play';
      } else if (state.arena.finished && state.arena.timeline === state.timeline && !state.arena.timelineInspected) {
        triggerLiveRoll(true);
        btnArenaPlay.textContent = '⏸ Pause';
      } else {
        state.arena.play();
        btnArenaPlay.textContent = '⏸ Pause';
      }
    };
    btnArenaPlay.addEventListener('click', toggleArenaPlayPause);
    bindArenaReplay();
    bindArenaLibrary();
    const refreshPlaybackDock = bindArenaPlaybackDock();
    setInterval(() => {
      if (!state.arena || !btnArenaPlay) return;
      const finishedReplay = state.arena.finished && (state.arena.timeline !== state.timeline || state.arena.timelineInspected);
      const want = state.arena.playing ? '⏸ Pause' : (finishedReplay ? '↺ Replay' : '▶ Play');
      if (btnArenaPlay.textContent !== want) btnArenaPlay.textContent = want;
      const dockPlay = document.querySelector('#arenaPlaybackDock [data-playback="play"]');
      if (dockPlay.textContent !== want) dockPlay.textContent = want;
      refreshPlaybackDock();
    }, 250);
    document.getElementById('btnArenaStep').addEventListener('click', () => {
      if (window.W40K_SFX) window.W40K_SFX.unlock();
      if (state.arena) state.arena.stepOnce();
    });
    document.getElementById('btnArenaBackStep').addEventListener('click', () => state.arena.stepBackward());
    document.getElementById('btnArenaReplay').addEventListener('click', () => {
      if (window.W40K_SFX) window.W40K_SFX.unlock();
      if (state.arena) { state.arena.resetToStart(); state.arena.play(); }
    });
    document.getElementById('btnArenaSkip').addEventListener('click', () => {
      if (state.arena) state.arena.skipToEnd();
    });
    document.getElementById('btnReverseFirst').addEventListener('click', () => {
      if (window.W40K_SFX) window.W40K_SFX.unlock();
      if (isDuelMode(state.mode)) {
        state.options.firstSide = state.options.firstSide === 'B' ? 'A' : 'B';
        const firstUnit = state.options.firstSide === 'B' ? state.defender : state.attacker;
        recomputeAndRender(true);
        const actionTxt = state.mode === 'melee-duel' ? 'strikes' : (state.mode === 'shoot-duel' ? 'shoots' : 'shoots & strikes');
        showToast(`⚡ First Strike Reversed: ${firstUnit.name} ${actionTxt} first!`);
      } else {
        // In one-way volley modes (Shooting / Fighting / Shoot -> Fight), swap sides preserving 100% of unit state!
        const res = swapArenaSides();
        showToast(`⚡ Reversed First Shooter: ${state.attacker.name} (${res.newAModels}) now attacks ${state.defender.name} (${res.newBModels})!`);
      }
    });
    document.querySelectorAll('#arenaSpeedTabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sp = Number(btn.dataset.speed) || 1;
        document.querySelectorAll('#arenaSpeedTabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        if (state.arena) state.arena.setSpeed(sp);
      });
    });

    // Battlefield Sound Effects Controls (Mute Toggle + Volume Slider)
    const btnSfx = document.getElementById('btnArenaSfxToggle');
    const rngSfx = document.getElementById('rngArenaSfxVol');
    if (btnSfx && rngSfx && window.W40K_SFX) {
      const SFX = window.W40K_SFX;
      syncArenaSoundControls();
      btnSfx.addEventListener('click', () => {
        const next = !SFX.isEnabled();
        SFX.setEnabled(next);
        if (next && SFX.getVolume() < 0.05) SFX.setVolume(0.65);
        syncArenaSoundControls();
        if (next) SFX.playDiceRoll(3);
      });
      rngSfx.addEventListener('input', (e) => {
        const v = Math.max(0, Math.min(100, parseInt(e.target.value, 10) || 0)) / 100;
        SFX.unlock();
        if (v > 0 && !SFX.isEnabled()) SFX.setEnabled(true);
        SFX.setVolume(v);
        syncArenaSoundControls();
      });
    }

    // Analytics Deck Tabs
    document.querySelectorAll('#analyticsDeckTabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeDeck = btn.dataset.deck;
        document.querySelectorAll('#analyticsDeckTabs .tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        document.querySelectorAll('.deck-pane').forEach((p) => p.classList.toggle('active', p.id === `deck-${state.activeDeck}`));
        if (state.activeDeck === 'chart') renderChart();
        if (state.activeDeck === 'benchmark') renderTargetBenchmarkMatrix();
        if (state.activeDeck === 'durability') renderDurabilityMatrix();
        if (state.activeDeck === 'focusfire') renderFocusFirePanel();
        if (state.activeDeck === 'splitfire') renderSplitFirePanel();
        if (state.activeDeck === 'alphastrike') renderAlphaStrikePanel();
        if (state.activeDeck === 'counters') renderCounterOptimizerPanel();
        if (state.activeDeck === 'poptransport') renderPopTransportPanel();
        if (state.activeDeck === 'overwatch') renderOverwatchTrapPanel();
        if (state.activeDeck === 'killmap') renderKillHeatmapPanel();
        if (state.activeDeck === 'compare') renderBuildComparePanel();
        if (state.activeDeck === 'attrition') renderAttritionPanel();
        if (state.activeDeck === 'roi') renderBuffRoiPanel();
      });
    });

    // Quick Painted Miniature Camera / File Upload right on Unit A & Unit B Cards (v3.5.0)
    document.addEventListener('change', (e) => {
      const inp = e.target && e.target.matches && e.target.matches('[data-snap-photo-side]') ? e.target : null;
      if (!inp || !inp.files || !inp.files[0]) return;
      const side = inp.dataset.snapPhotoSide;
      const u = side === 'attacker' ? state.attacker : state.defender;
      if (!u) return;
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 320;
          const sc = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.width * sc));
          c.height = Math.max(1, Math.round(img.height * sc));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          let dataUrl;
          try { dataUrl = c.toDataURL('image/webp', 0.86); } catch { dataUrl = c.toDataURL('image/jpeg', 0.85); }
          u.customPhotoUrl = dataUrl;
          const catU = state.catalog.find((x) => x.id === u.id);
          if (catU) catU.customPhotoUrl = dataUrl;
          if (MODELS && MODELS.setCustomPhoto) MODELS.setCustomPhoto(u.id, dataUrl);
          recomputeAndRender(false);
          if (state.arena) state.arena.drawArena(performance.now() / 1000);
          showToast(`📸 Saved your painted ${u.name} photo offline — now live in the Arena & Battle Forge!`);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(inp.files[0]);
    });
    document.addEventListener('click', (e) => {
      const clr = e.target && e.target.closest && e.target.closest('[data-clear-snap-side]');
      if (!clr) return;
      const side = clr.dataset.clearSnapSide;
      const u = side === 'attacker' ? state.attacker : state.defender;
      if (!u) return;
      delete u.customPhotoUrl;
      const catU = state.catalog.find((x) => x.id === u.id);
      if (catU) delete catU.customPhotoUrl;
      if (MODELS && MODELS.clearCustomPhoto) MODELS.clearCustomPhoto(u.id);
      recomputeAndRender(false);
      if (state.arena) state.arena.drawArena(performance.now() / 1000);
      showToast(`↺ Restored official HD-2D sprite for ${u.name}.`);
    });

    // Arena Battlefield Biome Theme Selector (v3.0.0)
    const biomeSel = document.getElementById('selArenaBiome');
    if (biomeSel && state.arena) {
      biomeSel.value = state.arena.biome || 'hive';
      biomeSel.addEventListener('change', () => {
        state.arena.setBiome(biomeSel.value);
        const bInfo = window.W40K_ARENA && window.W40K_ARENA.BIOMES && window.W40K_ARENA.BIOMES[biomeSel.value];
        if (bInfo) showToast(`${bInfo.icon} Switched Battlefield Biome to ${bInfo.name}!`);
      });
    }

    // Roll buttons
    const rollWithAudio = () => {
      if (window.W40K_SFX) {
        window.W40K_SFX.unlock();
        window.W40K_SFX.playDiceRoll(5);
      }
      triggerLiveRoll(true);
    };
    document.getElementById('btnRollDice').addEventListener('click', () => {
      rollWithAudio();
      if (mobileArenaMedia.matches) document.getElementById('arenaSection').scrollIntoView({ block: 'start' });
    });
    document.getElementById('btnRollDiceSecondary').addEventListener('click', rollWithAudio);
    document.getElementById('mobileArenaMode').addEventListener('change', (event) => {
      document.querySelector(`.phase-btn[data-mode="${event.target.value}"]`).click();
    });
    document.getElementById('mobileArenaAttacker').addEventListener('change', (event) => {
      state.attackerFilter = { faction: 'ALL', query: '' };
      loadAttacker(event.target.value, false);
      recomputeAndRender(false);
    });
    document.getElementById('mobileArenaDefender').addEventListener('change', (event) => {
      state.defenderFilter = { faction: 'ALL', query: '' };
      loadDefender(event.target.value, false);
      recomputeAndRender(false);
    });
    const advancedAnalysis = document.getElementById('arenaAdvancedAnalysis');
    const desktopArenaActions = document.querySelector('#arenaCommandRow .top-actions');
    const mobileArenaExtras = document.getElementById('mobileArenaExtras');
    const viewModes = desktopArenaActions.querySelector('.view-mode-switcher');
    const swapUnits = document.getElementById('btnSwapUnits');
    const datasheets = document.getElementById('btnManageDatasheets');
    const updateArenaLayout = () => {
      advancedAnalysis.open = !mobileArenaMedia.matches;
      if (mobileArenaMedia.matches) {
        mobileArenaExtras.append(viewModes, swapUnits, datasheets);
      } else {
        desktopArenaActions.prepend(viewModes);
        desktopArenaActions.append(swapUnits, datasheets);
      }
      syncMobileArenaControls();
    };
    updateArenaLayout();
    mobileArenaMedia.addEventListener('change', updateArenaLayout);
    const commandTools = document.getElementById('commandTools');
    commandTools.querySelector('.command-tool-list').addEventListener('click', (event) => {
      if (event.target.closest('button')) {
        commandTools.open = false;
        if (commandTools.contains(document.activeElement)) commandTools.querySelector('summary').focus();
      }
    });
    document.addEventListener('click', (event) => {
      if (commandTools.open && !commandTools.contains(event.target)) commandTools.open = false;
    });
    commandTools.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && commandTools.open) {
        commandTools.open = false;
        commandTools.querySelector('summary').focus();
        event.stopPropagation();
      }
    });
    advancedAnalysis.addEventListener('toggle', () => {
      if (advancedAnalysis.open && state.activeDeck === 'chart') renderChart();
    });
    const targetGoal = document.getElementById('targetOddsMetric');
    const comparisonFile = document.getElementById('inpComparisonFile');
    const comparisonFileStatus = document.getElementById('comparisonFileStatus');
    const importComparison = document.getElementById('btnImportComparison');
    importComparison.addEventListener('click', () => comparisonFile.click());
    comparisonFile.addEventListener('change', async () => {
      const file = comparisonFile.files[0];
      comparisonFile.value = '';
      if (!file) return;
      comparisonFileStatus.textContent = 'Opening comparison…';
      importComparison.disabled = comparisonFile.disabled = true;
      try {
        const data = JSON.parse(await file.text());
        const name = typeof data?.name === 'string' ? data.name.trim() : '';
        if (data?.format !== 'w40k-arena-comparison' || data.schema !== 1 || !name || name.length > 80 ||
            !validComparisonSetup(data.setup)) {
          throw new Error('Choose a valid 40K Dice Arena comparison file.');
        }
        const { setup } = data;
        const defender = setup.targets[setup.targetIndex]?.unit ?? setup.matchup.defender;
        const summary = `${setup.first.unit.name} vs ${setup.second.unit.name} · Defender ${defender.name}`;
        await window.W40K_ARENA_LIBRARY.save('comparison', name, { summary }, setup);
        openComparisonSetup(setup, name);
        comparisonFileStatus.textContent = `${name} added to Saved comparisons.`;
      } catch (error) {
        comparisonFileStatus.textContent = error instanceof SyntaxError ? 'This file could not be read as JSON.' :
          (error.message || 'Could not open this comparison.');
      } finally {
        importComparison.disabled = comparisonFile.disabled = false;
      }
    });
    document.getElementById('btnDownloadComparison').addEventListener('click', () => {
      if (!state.compareSnapshot) return;
      const setup = captureComparisonSetup();
      const name = (state.compareSetup?.name || `${setup.first.unit.name} vs ${setup.second.unit.name}`).slice(0, 80);
      downloadJsonFile('warhammer-40k-comparison.json', { format: 'w40k-arena-comparison', schema: 1, name, setup }, 0);
    });
    document.getElementById('btnDownloadComparisonCard').addEventListener('click', () => {
      if (comparisonCard) downloadComparisonCard(comparisonCard);
    });
    document.getElementById('quickCompareCover').addEventListener('change', renderQuickComparison);
    document.getElementById('quickCompareReroll').addEventListener('change', renderQuickComparison);
    document.getElementById('quickCompareWounds').addEventListener('input', renderQuickComparison);
    document.getElementById('btnResetComparisonWhatIf').addEventListener('click', () => {
      setComparisonWhatIf(state.compareSetup?.whatIf);
      renderQuickComparison();
    });
    document.getElementById('quickCompareThreshold').addEventListener('input', () => {
      updateComparisonExportControls();
      if (sweepJob) paintRangeSweep(sweepJob);
    });
    document.getElementById('quickCompare').addEventListener('toggle', renderQuickComparison);
    document.getElementById('quickCompareRange').addEventListener('change', renderQuickComparison);
    document.getElementById('quickCompareReliable').addEventListener('toggle', renderQuickComparison);
    document.getElementById('quickCompareReliableChance').addEventListener('input', renderQuickComparison);
    document.getElementById('quickCompareGoal').addEventListener('change', renderQuickComparison);
    document.getElementById('quickCompareAmount').addEventListener('input', renderQuickComparison);
    const scenarios = document.getElementById('quickCompareScenarios');
    scenarios.addEventListener('toggle', renderQuickComparison);
    scenarios.addEventListener('input', (event) => {
      if (event.target.matches('#scenarioRange, #scenarioCover, #scenarioReroll, #scenarioWounds')) renderQuickComparison();
    });
    document.getElementById('btnScenarioPrecision').addEventListener('click', () => {
      preciseScenarioContext = preciseScenarioContext === scenarioContext ? '' : scenarioContext;
      renderQuickComparison();
    });
    bindScenarioPresets();
    document.getElementById('btnQuickCompareLiveMatchup').addEventListener('click', () => {
      state.compareSetup = null;
      state.compareTargetIndex = -1;
      setComparisonRange(null);
      setComparisonWhatIf();
      setComparisonScenario();
      renderQuickComparison();
      document.getElementById('btnComparisonLibrary').focus({ preventScroll: true });
    });
    document.getElementById('btnQuickComparePrecision').addEventListener('click', () => {
      preciseCompareContext = quickCompareContext;
      renderQuickComparison();
      document.getElementById('btnQuickCompareStandard').focus();
    });
    document.getElementById('btnQuickCompareStandard').addEventListener('click', () => {
      preciseCompareContext = '';
      renderQuickComparison();
      document.getElementById('btnQuickComparePrecision').focus();
    });
    document.getElementById('quickCompareSweep').addEventListener('toggle', renderQuickComparison);
    document.getElementById('btnDownloadRangeChart').addEventListener('click', downloadComparisonRangeChart);
    document.getElementById('btnRefineComparisonRange').addEventListener('click', () => refineComparisonRange(false));
    document.getElementById('btnRefineBorderlineRanges').addEventListener('click', () => refineComparisonRange(true));
    document.getElementById('btnStopRangeBatch').addEventListener('click', stopOrResumeRangeBatch);
    document.getElementById('quickCompareRangeChart').addEventListener('click', (event) => {
      if (!sweepJob) return;
      const chart = event.currentTarget;
      const bounds = chart.getBoundingClientRect();
      if (!bounds.width) return;
      const x = (event.clientX - bounds.left) / bounds.width * chart.width;
      let nearest = null;
      let distance = Infinity;
      const { left, right } = rangeChartFrame;
      if (x < left - 8 || x > right + 8) return;
      for (const range of sweepJob.ranges) {
        const gap = Math.abs(x - rangeChartX(range, sweepJob.ranges));
        if (gap < distance) {
          distance = gap;
          nearest = range;
        }
      }
      if (nearest === null) return;
      setComparisonRange(nearest);
      renderQuickComparison();
    });
    window.addEventListener('themechange', () => {
      if (sweepJob && sweepJob.panel.open && !sweepJob.panel.hidden) paintRangeSweep(sweepJob);
    });
    document.getElementById('quickCompareSweep').addEventListener('click', (event) => {
      const button = event.target.closest('[data-sweep-range]');
      if (!button) return;
      const fromReach = Boolean(button.closest('#quickCompareThresholdReach'));
      const range = document.getElementById('quickCompareRange');
      setComparisonRange(button.dataset.sweepRange);
      renderQuickComparison();
      const confidence = document.getElementById('quickCompareRangeConfidence');
      const explanation = document.getElementById('quickCompareRangeExplanation');
      const destination = fromReach ? (confidence.hidden ? explanation : confidence) : range;
      destination.focus({ preventScroll: true });
      (destination === range ? document.getElementById('quickCompareRangeField') : destination).scrollIntoView({ block: 'center' });
    });
    const shortlist = document.getElementById('quickCompareTargets');
    const search = document.getElementById('quickCompareTargetSearch');
    const picker = document.getElementById('quickCompareTargetPicker');
    const addDefender = document.getElementById('btnAddComparisonTarget');
    const fillTargetPicker = () => {
      picker.innerHTML = '<option value="">Choose a datasheet</option>' + buildUnitOptionsHTML('', { query: search.value }, true);
      addDefender.disabled = true;
    };
    shortlist.addEventListener('toggle', () => {
      if (shortlist.open) fillTargetPicker();
      renderQuickComparison();
    });
    search.addEventListener('input', fillTargetPicker);
    for (const id of ['shortlistDamageBenchmark', 'shortlistSlainBenchmark']) {
      document.getElementById(id).addEventListener('input', () => {
        const target = state.compareTargets[state.compareTargetIndex];
        if (!target) return;
        defenderBenchmarks.set(target, { damage: document.getElementById('shortlistDamageBenchmark').value,
          slain: document.getElementById('shortlistSlainBenchmark').value });
        paintDefenderDetail(targetsJob);
      });
    }
    picker.addEventListener('change', () => { addDefender.disabled = !picker.value; });
    const addTarget = (unit, options, source) => {
      const snapshot = deepClone({ unit, options, source });
      const serialized = JSON.stringify([unit, options]);
      if (state.compareTargets.some((target) => JSON.stringify([target.unit, target.options]) === serialized)) {
        showToast('That defender is already on the shortlist.');
        return;
      }
      state.compareTargets.push(snapshot);
      renderQuickComparison();
    };
    addDefender.addEventListener('click', () => {
      const unit = state.catalog.find((item) => item.id === picker.value);
      if (!unit) return;
      const { inCover, engaged } = comparisonBase().options.defender;
      addTarget(unit, { inCover, engaged, models: unit.models, woundedFirstModelHp: unit.stats.W,
        activeAbilities: initAbilityMap(unit, 'defender') }, 'catalog');
      picker.value = '';
      addDefender.disabled = true;
    });
    document.getElementById('btnAddComparisonUnitB').addEventListener('click', () => addTarget(state.defender, state.options.defender, 'unit-b'));
    document.getElementById('btnResetComparisonTarget').addEventListener('click', () => {
      state.compareTargetIndex = -1;
      renderQuickComparison();
      shortlist.querySelector('summary').focus({ preventScroll: true });
    });
    shortlist.addEventListener('click', (event) => {
      const select = event.target.closest('[data-comparison-target]');
      const remove = event.target.closest('[data-remove-comparison-target]');
      if (select) {
        state.compareTargetIndex = Number(select.dataset.comparisonTarget);
        renderQuickComparison();
        const detail = document.getElementById('quickCompareDefenderDetail');
        if (!detail.hidden) {
          detail.focus({ preventScroll: true });
          detail.scrollIntoView({ block: 'center' });
        }
      }
      if (remove) {
        const index = Number(remove.dataset.removeComparisonTarget);
        state.compareTargets.splice(index, 1);
        if (state.compareTargetIndex === index) state.compareTargetIndex = -1;
        else if (state.compareTargetIndex > index) state.compareTargetIndex--;
        renderQuickComparison();
        shortlist.querySelector('summary').focus({ preventScroll: true });
      }
    });
    document.getElementById('btnQuickCompareLive').addEventListener('click', () => {
      state.compareChallenger = null;
      renderQuickComparison();
      document.getElementById('btnBuildLibrary').focus({ preventScroll: true });
    });
    document.getElementById('btnQuickCompareRangeReset').addEventListener('click', () => {
      const range = document.getElementById('quickCompareRange');
      range.value = '';
      range.focus();
      renderQuickComparison();
    });
    document.getElementById('btnQuickComparePin').addEventListener('click', () => {
      state.compareSnapshot = makeBuildSnapshotFromUnitA();
      renderQuickComparison();
      if (state.activeDeck === 'compare') renderBuildComparePanel();
    });
    document.getElementById('btnQuickCompareClear').addEventListener('click', () => {
      state.compareSnapshot = null;
      try {
        if (readComparisonView()) localStorage.removeItem(comparisonDraftKey);
      } catch { /* Optional local view. */ }
      document.getElementById('quickCompareRange').value = '';
      renderQuickComparison();
      document.getElementById('btnQuickComparePin').focus();
      if (state.activeDeck === 'compare') renderBuildComparePanel();
    });
    const targetAmount = document.getElementById('targetOddsAmount');
    targetGoal.addEventListener('change', () => {
      targetAmount.value = targetOddsAmounts[targetGoal.value];
      renderTargetOdds();
    });
    targetAmount.addEventListener('input', () => {
      targetOddsAmounts[targetGoal.value] = targetAmount.value;
      renderTargetOdds();
    });

    // Shared full-fidelity side swap helper: preserves ALL combat options, unit ability toggles,
    // choices, Core Tactics, Regen, Firing Deck passengers, Leaders, Enhancements & model counts!
    function swapArenaSides() {
      const prevA = state.attackerId;
      const prevD = state.defenderId;
      const prevLdrA = state.attackerLeaderId;
      const prevSupA = state.attackerSupportId;
      const prevLdrD = state.defenderLeaderId;
      const prevSupD = state.defenderSupportId;
      const prevAModels = state.attacker.models;
      const prevDModels = state.options.defender.models;
      const prevEmbA = deepClone(state.attackerEmbarked || []);
      const prevEmbB = deepClone(state.defenderEmbarked || []);
      const prevOptA = snapshotFullSideOptsForBookmark(state.options.attacker);
      const prevOptB = snapshotFullSideOptsForBookmark(state.options.defender);
      const prevLoadoutA = captureArenaLoadout('attacker');
      const prevLoadoutB = captureArenaLoadout('defender');
      const prevFilterA = state.attackerFilter;
      state.attackerFilter = state.defenderFilter;
      state.defenderFilter = prevFilterA;

      loadAttacker(prevD, false);
      setAttackerModelCount(prevDModels);
      if (prevLdrD || prevSupD) attachAttackerLeader(prevLdrD, prevSupD);
      state.attackerEmbarked = prevEmbB;
      if (state.attackerEmbarked.length) rebuildSideWithFiringDeck('attacker');
      restoreArenaLoadout('attacker', prevLoadoutB);
      Object.assign(state.options.attacker, prevOptB);

      loadDefender(prevA, false);
      state.options.defender.models = prevAModels;
      if (prevLdrA || prevSupA) attachDefenderLeader(prevLdrA, prevSupA);
      state.defenderEmbarked = prevEmbA;
      if (state.defenderEmbarked.length) rebuildSideWithFiringDeck('defender');
      restoreArenaLoadout('defender', prevLoadoutA);
      Object.assign(state.options.defender, prevOptA);

      recomputeAndRender(true);
      return { newAModels: prevDModels, newBModels: prevAModels };
    }

    // Swap units (preserves 100% of unit state, toggles, choices, tactics, Firing Deck, Leaders & Enhancements!)
    document.getElementById('btnSwapUnits').addEventListener('click', () => {
      swapArenaSides();
      showToast(`⇄ Swapped: ${state.attacker.name} now attacking ${state.defender.name}`);
    });

    // Saved Custom Matchups Bookmarks Toggle (v6.0.0)
    const btnToggleBm = document.getElementById('btnToggleBookmarks');
    if (btnToggleBm) {
      btnToggleBm.addEventListener('click', () => {
        state.bookmarksOpen = !state.bookmarksOpen;
        renderSavedMatchupsDrawer();
      });
    }

    // Squad view toggle
    document.querySelectorAll('#squadViewToggle .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.squadView = btn.dataset.view;
        renderTargetSquadAndFunnel();
      });
    });

    // Chart metric tabs
    document.querySelectorAll('#chartMetricTabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.chartMetric = btn.dataset.metric;
        renderChart();
      });
    });

    // Top-bar Share button (shares live Arena matchup, active Army Builder roster, OR Meta Stats hub!)
    const btnShareApp = document.getElementById('btnShareApp');
    if (btnShareApp) {
      btnShareApp.addEventListener('click', () => {
        if (state.appView === 'scoreboard') {
          const sb = state.scoreboard;
          if (sb && typeof sb.isLiveSyncActive === 'function' && sb.isLiveSyncActive()) {
            const url = sb.getLiveJoinUrl('guest');
            const code = sb.liveSync ? sb.liveSync.roomCode : '';
            shareUrlOrCopy(
              url,
              `📡 Join Live 40K Scoreboard — Room ${code}`,
              'Scan this QR code or open the link on your opponent\'s phone to sync VP, CP, Phases & Chess Clock live:',
              `📡 Copied Live Scoreboard Room ${code} join link!`
            );
          } else {
            const url = (sb && typeof sb.getSnapshotUrl === 'function') ? sb.getSnapshotUrl() : `${getShareBaseUrl()}?v=scoreboard`;
            shareUrlOrCopy(
              url,
              '40K Live Game-Day Tabletop Scoreboard Snapshot — 11th Edition',
              'Scan to transfer this exact Scoreboard match (VP, CP, Force Dispositions & active cards) offline — or tap "📡 Link Phones" inside the Scoreboard for real-time two-phone sync:',
              '🔗 Copied phone-ready Live 40K Scoreboard snapshot link!'
            );
          }
        } else if (state.appView === 'meta') {
          const url = `${getShareBaseUrl()}?v=meta`;
          shareUrlOrCopy(
            url,
            '40K Competitive Meta Stats & Top Finish Lists — 11th Edition',
            'Explore live 11th Ed GT win rates, Goldilocks balance chart, and playable Top-4 tournament army lists:',
            '🔗 Copied phone-ready link to 40K Meta Stats & Top Finish Lists!'
          );
        } else if (state.appView === 'army' && state.armyBuilder) {
          const army = state.armyBuilder.getActiveArmy();
          const url = state.armyBuilder.getShareUrl();
          shareUrlOrCopy(
            url,
            `${army.name} — 40K Battle Forge Army`,
            `Open my ${army.faction} army in 40K Dice Arena (works right on your phone):`,
            `🔗 Copied phone-ready link for "${army.name}"!`
          );
        } else {
          const url = buildArenaShareUrl();
          shareUrlOrCopy(
            url,
            `${state.attacker.name} vs ${state.defender.name} — 40K Visual Dice Arena`,
            `Watch ${state.attacker.models}× ${state.attacker.name} vs ${state.options.defender.models}× ${state.defender.name} in 40K Dice Arena:`,
            `🔗 Copied phone-ready battle link (${state.attacker.name} vs ${state.defender.name})!`
          );
        }
      });
    }

    // Modal launchers
    document.getElementById('btnEditAttacker').addEventListener('click', () => openDatasheetEditor('attacker'));
    document.getElementById('btnEditDefender').addEventListener('click', () => openDatasheetEditor('defender'));
    document.getElementById('btnEditorSave').addEventListener('click', saveEditorChanges);
    document.getElementById('btnEditorResetUnit').addEventListener('click', resetEditedUnitToOfficial);
    const btnEdShare = document.getElementById('btnEditorShareUnit');
    if (btnEdShare) btnEdShare.addEventListener('click', shareEditedUnitLink);
    document.getElementById('btnManageDatasheets').addEventListener('click', openManagerModal);
    const btnRules = document.getElementById('btnRulesGlossary');
    if (btnRules) btnRules.addEventListener('click', () => openRulesModal(null));

    const btnNewcomer = document.getElementById('btnNewcomerTour');
    if (btnNewcomer) btnNewcomer.addEventListener('click', () => openBeginnerGuideModal('newcomer'));
    const btnGuide = document.getElementById('btnBeginnerGuide');
    if (btnGuide) btnGuide.addEventListener('click', () => openBeginnerGuideModal('dice'));
    document.addEventListener('click', (e) => {
      const unitErrBtn = e.target.closest('[data-open-unit-errata]');
      if (unitErrBtn) {
        openRulesModal(null, { tab: 'live', focusUnitId: unitErrBtn.dataset.openUnitErrata });
        return;
      }
      if (e.target.closest('[data-open-live-errata]')) {
        openRulesModal(null, { tab: 'live' });
        return;
      }
      const tourBtn = e.target.closest('[data-start-tour]');
      if (tourBtn) {
        startNewcomerTour(0);
        return;
      }
      const gBtn = e.target.closest('[data-open-guide]');
      if (gBtn) openBeginnerGuideModal(gBtn.dataset.openGuide || 'dice');
    });

    // Beginner View vs Full Tabletop View switcher
    const applyUiMode = (mode, announce) => {
      const next = mode === 'full' ? 'full' : 'beginner';
      state.uiMode = next;
      document.documentElement.dataset.uiViewMode = next;
      try { localStorage.setItem(UI_MODE_KEY, next); } catch { /* ignore */ }
      document.querySelectorAll('[data-ui-mode]').forEach((b) => {
        const on = b.dataset.uiMode === next;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
      });
      if (announce) {
        renderAttackerPanel();
        renderDefenderPanel();
        showToast(next === 'full'
          ? '⚙️ Full Tabletop View — All detachments, full rules & reference tables expanded'
          : '✨ Beginner View — Streamlined cards (advanced panels 1 click away)');
      }
    };
    applyUiMode(state.uiMode, false);
    document.querySelectorAll('[data-ui-mode]').forEach((btn) => {
      btn.addEventListener('click', () => applyUiMode(btn.dataset.uiMode, true));
    });

    // Global Hover Tooltip & Click Modal for ALL Core & Faction Ability Pills (Dice Arena + Battle Forge!)
    let ruleTipEl = document.getElementById('w40kRuleTooltip');
    if (!ruleTipEl) {
      ruleTipEl = document.createElement('div');
      ruleTipEl.id = 'w40kRuleTooltip';
      ruleTipEl.className = 'w40k-rule-tooltip';
      ruleTipEl.setAttribute('role', 'tooltip');
      document.body.appendChild(ruleTipEl);
    }
    const hideRuleTip = () => {
      ruleTipEl.classList.remove('visible');
    };
    const showRuleTipFor = (el) => {
      if (!el || !RULES.explainUnitRuleTag) return;
      const tag = el.dataset.unitRule;
      const kind = el.dataset.unitRuleKind || 'core';
      if (!tag) return;
      const info = RULES.explainUnitRuleTag(tag, kind, CODEX);
      ruleTipEl.innerHTML = `
        <div class="w40k-rt-head">
          <span class="w40k-rt-title">${esc(info.title)}</span>
          <span class="w40k-rt-sec ${info.kind === 'faction' ? 'fac' : ''}">${info.kind === 'core' ? `CORE · Sec. ${esc(info.section)}` : esc(info.section)}</span>
        </div>
        <div class="w40k-rt-summary">${esc(info.summary)}</div>
        ${info.beginnerTip ? `<div class="w40k-rt-tip"><strong>💡 Tip:</strong> ${esc(info.beginnerTip)}</div>` : ''}
        <div class="w40k-rt-foot">Click / tap for full official 11th Ed rule</div>
      `;
      ruleTipEl.style.left = '-9999px';
      ruleTipEl.style.top = '-9999px';
      ruleTipEl.classList.add('visible');
      const rect = el.getBoundingClientRect();
      const tipRect = ruleTipEl.getBoundingClientRect();
      const vw = window.innerWidth || 1200;
      const vh = window.innerHeight || 800;
      let left = rect.left + (rect.width / 2) - (tipRect.width / 2);
      left = Math.max(10, Math.min(vw - tipRect.width - 10, left));
      let top = rect.top - tipRect.height - 8;
      if (top < 10) top = rect.bottom + 8;
      if (top + tipRect.height > vh - 10) top = Math.max(10, vh - tipRect.height - 10);
      ruleTipEl.style.left = `${Math.round(left)}px`;
      ruleTipEl.style.top = `${Math.round(top)}px`;
    };
    document.addEventListener('mouseover', (e) => {
      const pill = e.target.closest && e.target.closest('[data-unit-rule]');
      if (pill) showRuleTipFor(pill);
    });
    document.addEventListener('mouseout', (e) => {
      const pill = e.target.closest && e.target.closest('[data-unit-rule]');
      if (pill && (!e.relatedTarget || !pill.contains(e.relatedTarget))) hideRuleTip();
    });
    document.addEventListener('focusin', (e) => {
      const pill = e.target.closest && e.target.closest('[data-unit-rule]');
      if (pill) showRuleTipFor(pill);
    });
    document.addEventListener('focusout', (e) => {
      const pill = e.target.closest && e.target.closest('[data-unit-rule]');
      if (pill) hideRuleTip();
    });
    window.addEventListener('scroll', hideRuleTip, true);
    document.addEventListener('click', (e) => {
      const pill = e.target.closest && e.target.closest('[data-unit-rule]');
      if (pill) {
        e.preventDefault();
        hideRuleTip();
        openRulesModal(null, { tag: pill.dataset.unitRule, kind: pill.dataset.unitRuleKind || 'core' });
      }
    });

    // Modal close buttons & backdrop click
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });
    document.querySelectorAll('.modal-backdrop').forEach((bd) => {
      bd.addEventListener('click', (e) => {
        if (e.target === bd) bd.classList.remove('open');
      });
    });
    document.addEventListener('keydown', (e) => {
      if (document.querySelector(':is(#arenaReplayDialog, #arenaLibraryDialog, #arenaDiceInspector)[open]')) return;
      if (e.key === 'Escape') {
        if (tourActive) {
          stopNewcomerTour(false);
          return;
        }
        if (state.bookmarksOpen) {
          state.bookmarksOpen = false;
          renderSavedMatchupsDrawer();
          return;
        }
        document.querySelectorAll('.modal-backdrop.open').forEach((m) => m.classList.remove('open'));
        return;
      }
      // Guard keyboard shortcuts while typing, inside a modal, or while on the Army Builder tab
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target?.closest?.('button, summary, a[href], input, textarea, select') || e.target?.isContentEditable) return;
      if (document.querySelector('.modal-backdrop.open')) return;
      if (state.appView !== 'arena') return;

      if (e.code === 'Space') {
        e.preventDefault();
        toggleArenaPlayPause();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (state.arena) state.arena.stepBackward();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (window.W40K_SFX) window.W40K_SFX.unlock();
        if (state.arena) state.arena.stepOnce();
      } else if (e.key === 'r' || e.key === 'R') {
        rollWithAudio();
      } else if (e.key === 's' || e.key === 'S') {
        const revBtn = document.getElementById('btnReverseFirst');
        if (revBtn) revBtn.click();
      } else if (e.key === 'm' || e.key === 'M') {
        const sfxBtn = document.getElementById('btnArenaSfxToggle');
        if (sfxBtn) sfxBtn.click();
      }
    });

    // Responsive canvas redraw on window resize
    let resizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        renderChart();
        if (state.metaStats && state.appView === 'meta') state.metaStats.drawMatrixChart();
      }, 80);
    });

    bindChartTooltip();
  }

  // Primary Workspace View Switcher (Dice Arena · Battle Forge & Codex · Live Scoreboard · Competitive Meta Stats)
  const workspaceTabs = Array.from(document.querySelectorAll('.app-view-tab'));
  state.appView = 'arena';
  function switchAppView(view) {
    const nextView = (view === 'army' || view === 'meta' || view === 'scoreboard') ? view : 'arena';
    state.appView = nextView;
    const isArena = nextView === 'arena';
    const isArmy = nextView === 'army';
    const isMeta = nextView === 'meta';
    const isScore = nextView === 'scoreboard';
    workspaceTabs.forEach((btn) => {
      const on = btn.dataset.appView === nextView;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', String(on));
      btn.tabIndex = on ? 0 : -1;
    });
    const arenaWs = document.getElementById('arenaWorkspace');
    const armyWs = document.getElementById('armyWorkspace');
    const metaWs = document.getElementById('metaWorkspace');
    const scoreWs = document.getElementById('scoreboardWorkspace');
    if (arenaWs) arenaWs.classList.toggle('active', isArena);
    if (armyWs) armyWs.classList.toggle('active', isArmy);
    if (metaWs) metaWs.classList.toggle('active', isMeta);
    if (scoreWs) scoreWs.classList.toggle('active', isScore);
    const cmdRow = document.getElementById('arenaCommandRow');
    if (cmdRow) cmdRow.style.display = isArena ? '' : 'none';
    const phaseBar = document.getElementById('arenaPhaseSwitcher');
    if (phaseBar) phaseBar.style.display = isArena ? '' : 'none';
    if (!isScore && state.scoreboard && typeof state.scoreboard._hideStratTooltip === 'function') {
      state.scoreboard._hideStratTooltip();
    }
    if (!isArena && state.arena && state.arena.playing) {
      // Pause Arena playback & SFX cleanly when switching tabs so battle audio doesn't play invisibly!
      state.arena.stopPlayback();
    }
    renderQuickComparison();
    if (isArena) {
      renderAttackerPanel();
      renderDefenderPanel();
      setTimeout(() => {
        renderChart();
        if (state.arena) state.arena.drawArena(performance.now() / 1000);
      }, 40);
    } else if (isArmy && state.armyBuilder) {
      state.armyBuilder.render();
    } else if (isMeta && state.metaStats) {
      state.metaStats.render();
    } else if (isScore && state.scoreboard) {
      state.scoreboard.render();
    }
  }

  workspaceTabs.forEach((btn, index) => {
    btn.addEventListener('click', () => {
      if (tourActive) stopNewcomerTour(false);
      switchAppView(btn.dataset.appView);
    });
    btn.addEventListener('keydown', (event) => {
      const last = workspaceTabs.length - 1;
      let nextIndex;
      switch (event.key) {
        case 'ArrowLeft': nextIndex = index === 0 ? last : index - 1; break;
        case 'ArrowRight': nextIndex = index === last ? 0 : index + 1; break;
        case 'Home': nextIndex = 0; break;
        case 'End': nextIndex = last; break;
        default: return;
      }
      event.preventDefault();
      const nextTab = workspaceTabs[nextIndex];
      nextTab.click();
      nextTab.focus();
    });
  });

  // Clicking "Watch Battle" while in Army Builder switches smoothly back to the Arena!
  document.getElementById('btnRollDice').addEventListener('click', () => {
    if (state.appView !== 'arena') switchAppView('arena');
  });

  // Boot HD-2D Dawn of War Arena + App!
  state.arena = new window.W40K_ARENA.BattlefieldArena({
    canvas: document.getElementById('arenaCanvas'),
    hudEl: document.getElementById('arenaWoundsHud'),
    fieldEl: document.getElementById('arenaFieldStatus'),
    consoleEl: document.getElementById('arenaDiceConsole'),
    onTimelineChange: updateArenaReplayBanner,
    onPlaybackChange: bindArenaTimeline()
  });
  loadAttacker(state.attackerId, false);
  loadDefender(state.defenderId, false);
  initTheme();
  bindGlobalEvents();
  recomputeAndRender(true);

  // Boot Warhammer 40K App-Style Battle Forge Army Builder & Codex Command Hub!
  if (window.W40K_ARMY_BUILDER) {
    state.armyBuilder = new window.W40K_ARMY_BUILDER.ArmyBuilderController({
      container: document.getElementById('armyBuilderRoot'),
      badgeEl: document.getElementById('armyTabPtsBadge'),
      getCatalog: () => state.catalog,
      getEnhancementCatalog: () => state.enhancementCatalog,
      onToast: showToast,
      onOpenImportExport: (army, allArmies) => openArmyImportExportModal(army, allArmies),
      onLaunchMatchupDuel: (uA, mA, uB, mB) => {
        state.attackerFilter = { faction: 'ALL', query: '' };
        state.defenderFilter = { faction: 'ALL', query: '' };
        loadAttacker(uA.id, false);
        setAttackerModelCount(Math.max(1, Math.min(30, Number(mA) || uA.models || 1)));
        loadDefender(uB.id, false);
        state.options.defender.models = Math.max(1, Math.min(30, Number(mB) || uB.models || 1));
        switchAppView('arena');
        recomputeAndRender(true);
        showToast(`⚔️ Matchup Heatmap Duel: ${state.attacker.models}× ${uA.name} vs ${state.options.defender.models}× ${uB.name}!`);
      },
      onShareArmy: (army, url) => {
        shareUrlOrCopy(
          url,
          `${army.name} — 40K Battle Forge Army`,
          `Open my ${army.faction} army in 40K Dice Arena (works right on your phone):`,
          `🔗 Copied phone-ready link for "${army.name}"!`
        );
      },
      onSendToArena: (side, unit, models, enhObj, activeDet, attachedLeaderOrList, embarkedPassengersList) => {
        const ldrList = Array.isArray(attachedLeaderOrList)
          ? attachedLeaderOrList.filter(Boolean)
          : (attachedLeaderOrList ? [attachedLeaderOrList] : []);
        const embList = Array.isArray(embarkedPassengersList) ? embarkedPassengersList.filter((x) => x && x.unit) : [];
        const primaryLdr = ldrList.find((c) => {
          const r = ENGINE.findLeaderRule(CODEX, c);
          return !(r && (r.isSupport || r.canCoLead || r.role === 'support'));
        }) || ldrList[0] || null;
        const supLdr = ldrList.find((c) => c !== primaryLdr) || null;
        if (side === 'B') {
          state.defenderFilter = { faction: 'ALL', query: '' };
          loadDefender(unit.id, false);
          state.options.defender.models = Math.max(1, Math.min(30, Number(models) || unit.models || 1));
          if (unit.wargearChoices && ENGINE.applyWargearChoicesToUnit) {
            state.defWargearChoices = deepClone(unit.wargearChoices);
            applyArenaWargear('defender', state.defWargearChoices);
          }
          if (primaryLdr || supLdr) attachDefenderLeader(primaryLdr ? primaryLdr.id : null, supLdr ? supLdr.id : null);
          if (embList.length) {
            state.defenderEmbarked = embList.map((p, i) => {
              const defW = ENGINE.pickDefaultFiringDeckWeapon(p.unit);
              return { slotKey: `bf-emb-${i}`, unitId: p.unit.id, models: p.models || p.unit.models || 1, weaponId: defW ? defW.id : null };
            });
            rebuildSideWithFiringDeck('defender');
          }
          const enhArrB = Array.isArray(enhObj) ? enhObj.filter(Boolean) : (enhObj ? [enhObj] : []);
          if (enhArrB.length) state.options.defender.enhancements = enhArrB.map((x) => deepClone(x));
          if (activeDet && activeDet.id) {
            state.options.defender.detachmentId = activeDet.id;
            state.options.defender.detachmentRuleOn = true;
          }
        } else {
          state.attackerFilter = { faction: 'ALL', query: '' };
          loadAttacker(unit.id, false);
          setAttackerModelCount(Math.max(1, Math.min(30, Number(models) || unit.models || 1)));
          if (unit.wargearChoices && ENGINE.applyWargearChoicesToUnit) {
            state.atkWargearChoices = deepClone(unit.wargearChoices);
            applyArenaWargear('attacker', state.atkWargearChoices);
          }
          if (primaryLdr || supLdr) attachAttackerLeader(primaryLdr ? primaryLdr.id : null, supLdr ? supLdr.id : null);
          if (embList.length) {
            state.attackerEmbarked = embList.map((p, i) => {
              const defW = ENGINE.pickDefaultFiringDeckWeapon(p.unit);
              return { slotKey: `bf-emb-${i}`, unitId: p.unit.id, models: p.models || p.unit.models || 1, weaponId: defW ? defW.id : null };
            });
            rebuildSideWithFiringDeck('attacker');
          }
          const enhArrA = Array.isArray(enhObj) ? enhObj.filter(Boolean) : (enhObj ? [enhObj] : []);
          if (enhArrA.length) state.options.attacker.enhancements = enhArrA.map((x) => deepClone(x));
          if (activeDet && activeDet.id) {
            state.options.attacker.detachmentId = activeDet.id;
            state.options.attacker.detachmentRuleOn = true;
          }
        }
        switchAppView('arena');
        recomputeAndRender(true);
        const ldrMsg = ldrList.length ? ` + ${ldrList.map((c) => {
          const r = ENGINE.findLeaderRule(CODEX, c);
          const isSup = Boolean(r && (r.isSupport || r.canCoLead || r.role === 'support'));
          return `${isSup ? '✚' : '👑'} ${c.name}`;
        }).join(' + ')}` : '';
        const embMsg = embList.length ? ` [🔥 Firing Deck: ${embList.map((p) => `${p.models}× ${p.unit.name}`).join(' + ')}]` : '';
        const sentEnhs = Array.isArray(enhObj) ? enhObj.filter(Boolean) : (enhObj ? [enhObj] : []);
        const enhMsg = sentEnhs.length ? ` + ★ ${sentEnhs.map((x) => x.name).join(' + ')}` : '';
        const detMsg = activeDet ? ` (${activeDet.name})` : '';
        showToast(`⚔️ Loaded ${models}× ${unit.name}${ldrMsg}${embMsg}${enhMsg}${detMsg} as Unit ${side} in the Arena!`);
      }
    });
  }

  // Boot 40K Competitive Meta Stats & Playable Top-Finish Army Lists Hub!
  if (window.W40K_META_UI) {
    state.metaStats = new window.W40K_META_UI.MetaStatsController({
      container: document.getElementById('metaStatsRoot'),
      modalEl: document.getElementById('metaListModal'),
      modalTitleEl: document.getElementById('metaListModalTitle'),
      modalBodyEl: document.getElementById('metaListModalBody'),
      modalFooterEl: document.getElementById('metaListModalFooter'),
      getCatalog: () => state.catalog,
      onToast: showToast,
      onOpenFactionCodex: (faction) => {
        if (state.armyBuilder) {
          state.armyBuilder.openFactionCodex(faction, 'detachment');
          switchAppView('army');
          showToast(`🛡️ Opened ${faction} 11th Edition Codex, Detachments & Stratagems!`);
        }
      },
      onSendFactionToArena: (faction) => {
        // Pick an iconic flagship datasheet for this faction (prefer official flagship catalog, else strong non-titan unit)
        const flagships = (DATA && DATA.OFFICIAL_DATASHEETS || []).filter((u) => u.faction === faction && Number(u.pts) <= 550);
        const allFac = state.catalog.filter((u) => u.faction === faction);
        const chosen = flagships[0]
          || allFac.slice().sort((a, b) => (Number(b.pts) || 0) - (Number(a.pts) || 0)).find((u) => Number(u.pts) <= 450)
          || allFac[0];
        if (!chosen) {
          showToast(`No datasheets found for ${faction}.`);
          return;
        }
        state.attackerFilter = { faction, query: '' };
        loadAttacker(chosen.id, false);
        switchAppView('arena');
        recomputeAndRender(true);
        showToast(`⚔️ Loaded ${chosen.name} (${faction}) into Unit A in the HD-2D Arena!`);
      },
      onImportTournamentList: (listObj) => {
        if (!state.armyBuilder) return;
        try {
          const res = state.armyBuilder.importTournamentList(listObj);
          switchAppView('army');
          const detCnt = (res.army.detachmentIds || []).length;
          const ldrCnt = (res.army.entries || []).filter((e) => e.attachedToEntryId).length;
          const details = `${res.army.entries.length} units`
            + (detCnt ? ` · ${detCnt} detachment${detCnt > 1 ? 's' : ''}` : '')
            + (ldrCnt ? ` · ${ldrCnt} attached leader${ldrCnt > 1 ? 's' : ''}` : '');
          showToast(`🛡️ Loaded "${res.army.name}" into Battle Forge (${details}) — tweak, export, or duel any unit!`);
        } catch (err) {
          showToast(`⚠️ Could not import tournament list: ${err.message}`);
        }
      }
    });
    // Keep top tab badge crisp with live bundled list count
    const metaBadge = document.getElementById('metaTabBadge');
    if (metaBadge && window.W40K_META_STATS) {
      const cnt = window.W40K_META_STATS.BUNDLED_LIST_COUNT || 0;
      metaBadge.textContent = cnt ? `${cnt} GT Lists` : 'GT Live';
    }
  }

  // Helper: forward complete verbatim 11th Ed stratagem rules (when/target/effect/restrictions) to Scoreboard!
  function formatStratagemForScoreboard(st, detName) {
    const clean = (v) => String(v || '').replace(/<[^>]+>/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    const when = clean(st && st.when);
    const target = clean(st && st.target);
    const effect = clean(st && st.effect);
    const restrictions = clean(st && st.restrictions);
    const desc = clean(st && st.description) || effect || [when, target, effect].filter(Boolean).join(' ');
    return {
      name: String(st && st.name || '').trim(),
      cp: Math.max(1, parseInt(st && st.cp, 10) || 1),
      phase: st && st.phase || '',
      turn: st && st.turn || '',
      type: st && st.type || '',
      detachment: detName || '',
      when,
      target,
      effect,
      restrictions,
      description: desc
    };
  }

  // Boot 11th Edition Live Game-Day Tabletop Scoreboard!
  if (window.W40K_SCOREBOARD) {
    state.scoreboard = new window.W40K_SCOREBOARD.ScoreboardController({
      container: document.getElementById('scoreboardRoot'),
      badgeEl: document.getElementById('scoreTabBadge'),
      getBattleForgeArmies: () => {
        if (!state.armyBuilder || !Array.isArray(state.armyBuilder.armies)) return [];
        const activeId = state.armyBuilder.activeArmyId;
        return state.armyBuilder.armies
          .filter((a) => a && a.id)
          .slice()
          .sort((a, b) => (a.id === activeId ? -1 : (b.id === activeId ? 1 : 0)))
          .map((a) => {
            const detachments = window.W40K_ARMY_BUILDER.getSelectedDetachments(a, CODEX);
            return {
              id: a.id,
              name: a.name || 'My Army',
              faction: a.faction || 'Space Marines',
              unitCount: (a.entries || []).length,
              forceDisposition: detachments.find((d) => d.forceDisposition)?.forceDisposition || ''
            };
          });
      },
      getActiveBattleForgeArmy: (armyId) => {
        if (!state.armyBuilder || typeof state.armyBuilder.getActiveArmy !== 'function') return null;
        const army = (armyId && Array.isArray(state.armyBuilder.armies))
          ? state.armyBuilder.armies.find((a) => a && a.id === armyId)
          : state.armyBuilder.getActiveArmy();
        if (!army) return null;
        let detName = '';
        let forceDisposition = '';
        let detachmentStratagems = [];
        let selectedDets = [];
        const AB = window.W40K_ARMY_BUILDER;
        if (AB && typeof AB.getSelectedDetachments === 'function') {
          selectedDets = AB.getSelectedDetachments(army, CODEX) || [];
          detName = selectedDets.map((d) => d.name).join(' + ');
          const firstWithFd = selectedDets.find((d) => d && d.forceDisposition);
          if (firstWithFd) forceDisposition = firstWithFd.forceDisposition;
          const seenS = new Set();
          for (const d of selectedDets) {
            for (const st of (d.stratagems || [])) {
              const nm = String(st && st.name || '').trim();
              if (!nm || seenS.has(nm.toLowerCase())) continue;
              seenS.add(nm.toLowerCase());
              detachmentStratagems.push(formatStratagemForScoreboard(st, d.name));
            }
          }
        }
        const entries = Array.isArray(army.entries) ? army.entries : [];
        const catMap = new Map(state.catalog.map((u) => [u.id, u]));
        const allEnh = selectedDets.flatMap((d) => d.enhancements || []);
        const copyIdxMap = (AB && typeof AB.buildEntryCopyIndexMap === 'function') ? AB.buildEntryCopyIndexMap(army, catMap) : new Map();
        const configuredUnits = entries.map((e) => {
          const baseU = catMap.get(e.unitId);
          if (!baseU) return null;
          const cfg = (AB && AB.buildConfiguredUnitForEntry) ? AB.buildConfiguredUnitForEntry(e, baseU, CODEX).unit : baseU;
          const enhObj = e.enhancementId ? allEnh.find((x) => x.id === e.enhancementId) : null;
          const entryPts = (AB && AB.computeEntryPoints)
            ? AB.computeEntryPoints(e, baseU, CODEX, selectedDets, { copyIndex: copyIdxMap.get(e.entryId) || 1, armyFaction: army.faction })
            : (Number(baseU.pts) || 100);
          return {
            entryId: e.entryId,
            unitId: baseU.id,
            name: cfg.name,
            faction: baseU.faction || army.faction,
            models: e.models || cfg.models || 1,
            W: Math.max(1, Number(baseU.stats && baseU.stats.W) || 1),
            OC: Math.max(0, Number(baseU.stats && baseU.stats.OC) || 0),
            pts: entryPts,
            wargearChoices: e.wargearChoices || null,
            attachedToEntryId: e.attachedToEntryId || null,
            abilities: cfg.abilities || [],
            weapons: cfg.weapons || [],
            enhancements: enhObj ? [enhObj] : []
          };
        }).filter(Boolean);
        const unitReminders = (window.W40K_SCOREBOARD && window.W40K_SCOREBOARD.extractArmyPhaseReminders)
          ? window.W40K_SCOREBOARD.extractArmyPhaseReminders({
            faction: army.faction,
            detachments: selectedDets,
            units: configuredUnits,
            codex: CODEX
          })
          : [];
        const paintedCount = entries.filter((e) => e.paintStatus === 'battle-ready').length;
        const hasPaintTracking = entries.some((e) => e.paintStatus && e.paintStatus !== 'unbuilt');
        const allBattleReady = entries.length > 0 ? (hasPaintTracking ? paintedCount === entries.length : true) : true;
        return {
          id: army.id,
          name: army.name,
          faction: army.faction,
          detachment: detName,
          forceDisposition,
          detachmentStratagems,
          unitReminders,
          configuredUnits,
          battleReadyPct: entries.length ? Math.round((paintedCount / entries.length) * 100) : 0,
          allBattleReady
        };
      },
      onSendLiveUnitToArena: (unitId, curModels, battleShocked, entryUid, armySnapshot) => {
        if (!unitId || !state.catalog.some((u) => u.id === unitId)) return;
        const modelsNow = Math.max(1, Math.min(30, Number(curModels) || 1));
        state.attackerFilter = { faction: 'ALL', query: '' };
        loadAttacker(unitId, false);
        // Preserve Battle Forge custom wargear & enhancements when unit matches an active Battle Forge roster entry!
        const bfArmy = (state.armyBuilder && typeof state.armyBuilder.getActiveArmy === 'function') ? state.armyBuilder.getActiveArmy() : null;
        const bfEntry = armySnapshot ? armySnapshot.units.find((entry) => entry.entryId === entryUid)
          : (bfArmy && Array.isArray(bfArmy.entries) && entryUid)
          ? bfArmy.entries.find((e) => e && e.entryId === entryUid && e.unitId === unitId)
          : null;
        setAttackerModelCount(modelsNow);
        if (bfEntry) {
          if (bfEntry.wargearChoices && ENGINE.applyWargearChoicesToUnit) {
            state.atkWargearChoices = deepClone(bfEntry.wargearChoices);
            applyArenaWargear('attacker', state.atkWargearChoices);
          }
          if (bfEntry.enhancementId) {
            const enhObj = (state.enhancementCatalog || []).find((x) => x && x.id === bfEntry.enhancementId);
            if (enhObj) state.options.attacker.enhancements = [deepClone(enhObj)];
          }
        }
        state.options.attacker.battleShocked = Boolean(battleShocked);
        switchAppView('arena');
        recomputeAndRender(true);
        showToast(`⚔️ Loaded ${state.attacker.name} (${state.attacker.models} surviving model${state.attacker.models === 1 ? '' : 's'}) into Dice Arena!`);
      },
      getDetachmentsForFaction: (faction) => {
        if (!CODEX || !Array.isArray(CODEX.DETACHMENTS) || !faction) return [];
        const smChapters = new Set(['Blood Angels', 'Dark Angels', 'Space Wolves', 'Black Templars', 'Deathwatch', 'Imperial Fists', 'Iron Hands', 'Raven Guard', 'Salamanders', 'Ultramarines', 'White Scars']);
        const isSmOrCh = faction === 'Space Marines' || smChapters.has(faction);
        const own = CODEX.DETACHMENTS.filter((d) => d.faction === faction).map((d) => d.name);
        const shared = smChapters.has(faction)
          ? CODEX.DETACHMENTS.filter((d) => d.faction === 'Space Marines').map((d) => d.name)
          : [];
        const extra = (isSmOrCh && faction !== 'Deathwatch')
          ? CODEX.DETACHMENTS.filter((d) => d.id === 'det-deathw-deathwatch-support').map((d) => d.name)
          : [];
        const seen = new Set();
        return [...own, ...shared, ...extra].filter((nm) => {
          const k = String(nm || '').toLowerCase();
          if (!k || seen.has(k)) return false;
          seen.add(k);
          return true;
        });
      },
      getStratagemsForDetachment: (faction, detNameStr) => {
        if (!CODEX || !Array.isArray(CODEX.DETACHMENTS)) return [];
        const smChapters = new Set(['Space Marines', 'Blood Angels', 'Dark Angels', 'Space Wolves', 'Black Templars', 'Deathwatch', 'Imperial Fists', 'Iron Hands', 'Raven Guard', 'Salamanders', 'Ultramarines', 'White Scars']);
        const names = String(detNameStr || '').split(/\s*[+,]\s*/).map((s) => s.trim().toLowerCase()).filter(Boolean);
        let dets = [];
        if (names.length) {
          dets = CODEX.DETACHMENTS.filter((d) => names.includes(String(d.name || '').toLowerCase()) && (!faction || d.faction === faction || d.faction === 'Space Marines' || (smChapters.has(faction) && d.id === 'det-deathw-deathwatch-support')));
        }
        if (!dets.length && faction) {
          const first = CODEX.DETACHMENTS.find((d) => d.faction === faction);
          if (first) dets = [first];
        }
        const seen = new Set();
        const out = [];
        for (const d of dets) {
          for (const st of (d.stratagems || [])) {
            const nm = String(st && st.name || '').trim();
            if (!nm || seen.has(nm.toLowerCase())) continue;
            seen.add(nm.toLowerCase());
            out.push(formatStratagemForScoreboard(st, d.name));
          }
        }
        return out;
      },
      getArmyTokens: (armyId) => {
        if (!state.armyBuilder || typeof state.armyBuilder.getActiveArmy !== 'function') return [];
        const army = armyId
          ? state.armyBuilder.armies.find((item) => item.id === armyId)
          : state.armyBuilder.getActiveArmy();
        if (!army || !Array.isArray(army.entries)) return [];
        const catMap = new Map(state.catalog.map((u) => [u.id, u]));
        const AB = window.W40K_ARMY_BUILDER;
        const selectedDets = (AB && AB.getSelectedDetachments) ? AB.getSelectedDetachments(army, CODEX) : [];
        const copyIdxMap = (AB && AB.buildEntryCopyIndexMap) ? AB.buildEntryCopyIndexMap(army, catMap) : new Map();
        const attachedByBg = new Map();
        const attachedIds = new Set();
        for (const en of army.entries) {
          if (en && en.attachedToEntryId) {
            attachedIds.add(en.entryId);
            if (!attachedByBg.has(en.attachedToEntryId)) attachedByBg.set(en.attachedToEntryId, []);
            attachedByBg.get(en.attachedToEntryId).push(en);
          }
        }
        const entryPts = (en, u) => {
          if (AB && AB.computeEntryPoints) {
            return AB.computeEntryPoints(en, u, CODEX, selectedDets, { copyIndex: copyIdxMap.get(en.entryId) || 1, armyFaction: army.faction });
          }
          return Number(u && u.pts) || 100;
        };
        const has12ScreenText = (txt) => /12["'″]/.test(txt)
          && /(?:cannot be set up|can't be set up|not be set up|from reserves|as reinforcements|reinforcements)/i.test(txt);

        return army.entries.filter((e) => !attachedIds.has(e.entryId)).map((e) => {
          const baseU = catMap.get(e.unitId);
          if (!baseU) return null;
          const cfg = (AB && AB.buildConfiguredUnitForEntry) ? AB.buildConfiguredUnitForEntry(e, baseU, CODEX) : null;
          const u = (cfg && cfg.unit) || baseU;
          const ldrEntries = attachedByBg.get(e.entryId) || [];
          const allUnitObjs = [u];
          let totalPts = entryPts(e, baseU);
          const bgModels = Math.max(1, Number(e.models) || baseU.models || 1);
          let totalModels = bgModels;
          for (const le of ldrEntries) {
            const lu = catMap.get(le.unitId);
            if (!lu) continue;
            const lCfg = (AB && AB.buildConfiguredUnitForEntry) ? AB.buildConfiguredUnitForEntry(le, lu, CODEX) : null;
            allUnitObjs.push((lCfg && lCfg.unit) || lu);
            totalPts += entryPts(le, lu);
            totalModels += Math.max(1, Number(le.models) || lu.models || 1);
          }
          const kws = allUnitObjs.flatMap((x) => (x.keywords || []).map((k) => String(k).toUpperCase()));
          const absText = allUnitObjs.flatMap((x) => (x.abilities || []).map((a) => `${a.name || ''} ${a.description || ''}`)).join(' ').toLowerCase();
          const maxR = allUnitObjs.flatMap((x) => (x.weapons || []).filter((w) => w.phase === 'shooting' && w.active !== false && (w.count == null || w.count > 0)))
            .reduce((mx, w) => Math.max(mx, ENGINE.parseWeaponRangeInches ? ENGINE.parseWeaponRangeInches(w.range) : 24), 0);
          const rawM = String((baseU.stats && baseU.stats.M) || '6').trim();
          const isImmobile = rawM === '-' || rawM === '0' || rawM === '0"';
          const parsedM = parseInt(rawM, 10);
          const ldrSuffix = ldrEntries.length ? ` + ${ldrEntries.map((le) => (catMap.get(le.unitId) || {}).name).filter(Boolean).join(' + ')}` : '';
          let unitForLo = u;
          if (ldrEntries.length && ENGINE.buildAttachedUnit && ENGINE.findLeaderRule) {
            const ldrObjs = allUnitObjs.slice(1);
            const ldrRules = ldrObjs.map((lu) => ENGINE.findLeaderRule(CODEX, lu));
            unitForLo = ENGINE.buildAttachedUnit(u, ldrObjs, ldrRules);
          }
          const loneOpIn = ENGINE.computeEffectiveDefender
            ? (ENGINE.computeEffectiveDefender(unitForLo, 'shooting', {}).loneOperativeRange || 0)
            : (ENGINE.getLoneOperativeRange ? ENGINE.getLoneOperativeRange(unitForLo) : 0);
          return {
            unitId: baseU.id,
            label: `${baseU.name}${ldrSuffix}`,
            rangeIn: maxR,
            moveIn: isImmobile ? 0 : (Number.isFinite(parsedM) && parsedM > 0 ? parsedM : 6),
            models: totalModels,
            oc: Math.max(0, Number(baseU.stats && baseU.stats.OC) || 0),
            pts: Math.max(0, Math.round(totalPts)),
            isVehicle: kws.includes('VEHICLE') || kws.includes('MONSTER'),
            hasOmni12: has12ScreenText(absText),
            loneOpIn
          };
        }).filter(Boolean);
      },
      getArmyWeapons: () => {
        if (!state.armyBuilder || typeof state.armyBuilder.getActiveArmy !== 'function') return [];
        const army = state.armyBuilder.getActiveArmy();
        if (!army || !Array.isArray(army.entries)) return [];
        const catMap = new Map(state.catalog.map((u) => [u.id, u]));
        const AB = window.W40K_ARMY_BUILDER;
        const out = [];
        for (const entry of army.entries) {
          const baseU = catMap.get(entry.unitId);
          if (!baseU) continue;
          const cfg = AB && AB.buildConfiguredUnitForEntry ? AB.buildConfiguredUnitForEntry(entry, baseU, CODEX) : { unit: baseU };
          const u = cfg.unit || baseU;
          for (const w of (u.weapons || [])) {
            if (!w || !w.active || !(Number(w.count) > 0)) continue;
            const abIds = (w.abilities || []).map((a) => String(a.id || a).toUpperCase());
            const susAb = (w.abilities || []).find((a) => String(a.id || a).toUpperCase() === 'SUSTAINED HITS');
            const meltaAb = (w.abilities || []).find((a) => String(a.id || a).toUpperCase() === 'MELTA');
            const rfAb = (w.abilities || []).find((a) => String(a.id || a).toUpperCase() === 'RAPID FIRE');
            const antiAb = (w.abilities || []).find((a) => String(a.id || a).toUpperCase() === 'ANTI');
            const wCount = Math.max(1, Number(w.count) || 1);
            const rawA = String(w.A || '1').trim().toUpperCase();
            let atkExpr;
            const dm = rawA.match(/^(\d*)D(\d+)([+-]\d+)?$/);
            if (dm) {
              const nd = (dm[1] ? parseInt(dm[1], 10) : 1) * wCount;
              const fl = (dm[3] ? parseInt(dm[3], 10) : 0) * wCount;
              atkExpr = `${nd}D${dm[2]}${fl > 0 ? `+${fl}` : (fl < 0 ? `${fl}` : '')}`;
            } else {
              const aPer = ENGINE.avgDiceExpr ? Math.round(ENGINE.avgDiceExpr(rawA)) : (parseInt(rawA, 10) || 1);
              atkExpr = String(Math.max(1, Math.min(120, Math.round(aPer * wCount))));
            }
            const meltaNum = meltaAb ? (parseInt(meltaAb.value, 10) || 2) : 0;
            const rfPer = rfAb ? (ENGINE.avgDiceExpr ? Math.round(ENGINE.avgDiceExpr(String(rfAb.value || '1'))) : (parseInt(rfAb.value, 10) || 1)) : 0;
            out.push({
              label: `${entry.models}× ${u.name} — ${w.name}`,
              attacks: atkExpr,
              skill: Math.max(2, Math.min(6, Number(w.skill) || 3)),
              S: Number(w.S) || 4,
              ap: Math.abs(Number(w.AP) || 0),
              damage: String(w.D || '1'),
              torrent: abIds.includes('TORRENT'),
              lethal: abIds.includes('LETHAL HITS'),
              sustained: susAb ? Math.max(1, Math.min(3, Math.round(ENGINE.avgDiceExpr ? ENGINE.avgDiceExpr(String(susAb.value || '1')) : (Number(susAb.value) || 1)))) : 0,
              devastating: abIds.includes('DEVASTATING WOUNDS'),
              ignoresCover: abIds.includes('IGNORES COVER'),
              woundReroll: abIds.includes('TWIN-LINKED') ? 'all' : 'none',
              critHitOn: abIds.includes('CONVERSION') ? 4 : 6,
              antiOn: antiAb ? Math.max(2, Math.min(6, parseInt(antiAb.value, 10) || 6)) : 6,
              woundMod: abIds.includes('LANCE') ? 1 : 0,
              meltaVal: meltaNum,
              melta: 0,
              meltaOn: false,
              rapidFire: Math.min(60, rfPer * wCount),
              rapidFireOn: false,
              blastWeapons: (abIds.includes('BLAST') || abIds.includes('CLEAVE')) ? wCount : 1,
              blastBonus: 0
            });
          }
        }
        return out;
      },
      getFactions: () => Object.keys(DATA.FACTION_META || {}).sort(),
      getFactionColor: (f) => factionColor(f),
      getShareBaseUrl: () => getShareBaseUrl(),
      onSendLosToArena: (losInfo) => {
        if (!losInfo || !losInfo.result) return;
        const r = losInfo.result;
        const catMap = new Map(state.catalog.map((u) => [u.id, u]));
        if (losInfo.from && losInfo.from.unitId && catMap.has(losInfo.from.unitId)) {
          loadAttacker(losInfo.from.unitId, false);
          const fm = parseInt(losInfo.from.models, 10);
          if (fm >= 1 && fm <= 30) setAttackerModelCount(fm);
        }
        if (losInfo.to && losInfo.to.unitId && catMap.has(losInfo.to.unitId)) {
          loadDefender(losInfo.to.unitId, false);
          const tm = parseInt(losInfo.to.models, 10);
          if (tm >= 1 && tm <= 30) state.options.defender.models = tm;
        }
        state.mode = r.withinEngagement ? 'fighting' : 'shooting';
        const dIn = Math.max(1, Math.ceil(Number(r.edgeDistIn) || 18));
        // Round UP to the smallest UI range step >= measured distance so shots never falsely cross 12"/15"/18" Lone Op or [CONVERSION] boundaries!
        const steps = [1, 6, 9, 12, 15, 18, 24, 36, 48];
        state.options.combatDistance = steps.find((s) => s >= dIn) || 48;
        state.options.defender.inCover = Boolean(r.benefitOfCover);
        state.options.attacker.engaged = Boolean(r.withinEngagement);
        state.options.attacker.withinHalfRange = Boolean(r.halfRange);
        state.options.attacker.indirectFire = Boolean(r.blocked);
        if (r.blocked) state.options.attacker.indirectSpotted = false;
        switchAppView('arena');
        recomputeAndRender(true);
        showToast(`👁️ Loaded ${r.edgeDistIn}" shot from Map (${r.blocked ? 'Obscuring Blocked → Indirect Fire' : (r.benefitOfCover ? 'Benefit of Cover ON (BS -1)' : 'Clear Shot — No Cover')})!`);
      },
      onToast: showToast
    });
  }

  initPwaAndMobileSupport();
  syncRulesOverrideButtonBadge();
  state.savedMatchups = loadSavedMatchups();
  syncBookmarksBadge();
  if (state.armyBuilder) {
    renderAttackerPanel();
    renderDefenderPanel();
  }
  const incomingReplay = location.hash.startsWith('#replay=');
  applyIncomingShareUrl(incomingReplay);
  if (incomingReplay) openIncomingArenaReplay();
  else {
    const comparison = readComparisonView();
    const navigation = performance.getEntriesByType('navigation')[0]?.type;
    if (navigation === 'reload' || navigation === 'back_forward') {
      restoreComparisonView(comparison);
      restoreActiveInspector();
    } else if (comparison) {
      const resume = document.getElementById('btnResumeComparisonView');
      resume.hidden = false;
      resume.addEventListener('click', () => {
        restoreComparisonView(readComparisonView(), true);
        document.getElementById(state.compareSetup ? 'quickCompareGoal' : 'btnQuickComparePin').focus({ preventScroll: true });
      });
    }
  }
  window.addEventListener('pagehide', rememberComparisonView);
  window.addEventListener('pagehide', rememberActiveInspector);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      rememberComparisonView();
      rememberActiveInspector();
    }
  });
  window.W40K_APP_SHARE = {
    buildArenaShareUrl,
    applyIncomingShareUrl,
    openQrShareModal,
    exportFullProfileBackup,
    restoreFullProfileBackup,
    captureCurrentMatchupSnapshot,
    applySavedMatchupBookmark,
    getSavedMatchups: () => state.savedMatchups || []
  };
  window.W40K_APP_TOUR = {
    start: startNewcomerTour,
    stop: stopNewcomerTour,
    openPrimer: () => openBeginnerGuideModal('newcomer')
  };
})();
