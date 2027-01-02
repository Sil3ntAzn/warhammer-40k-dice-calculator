/**
 * Warhammer 40,000 — 11th Edition Battle Forge Army Builder, All 29 Codexes,
 * Multi-Detachment 3-DP System & Stratagems Command Hub
 *
 * Official 11th Edition Features:
 *  - Browse ALL 29 Official Armies & Codexes grouped by Imperium (14), Chaos (7), and Xenos (8)
 *  - Official 11th Edition Detachment Points (DP) System:
 *      • Incursion (1,000 pts): 2 DP budget (plus 11th Ed Lone 3 DP Detachment exception)
 *      • Strike Force (2,000 pts): 3 DP budget (1×3 DP, or 2 DP + 1 DP, or 3×1 DP!)
 *      • Onslaught (3,000 pts): 4 DP budget
 *    Every official Matched Play Detachment displays its exact 1 DP / 2 DP / 3 DP cost & Force Disposition.
 *  - Multi-Detachment stacking automatically combines Detachment Rules, Enhancements & Stratagems!
 *  - Browse ALL 256 Matched Play Detachments & ALL 1,209 Official Stratagems across all 29 armies
 *  - Attach Character Leaders to Bodyguards, Import/Export JSON, Backup Bundles, Shareable Phone Links & GW 40K App Text
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.W40K_ARMY_BUILDER = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const ARMIES_STORAGE_KEY = 'w40k_11th_battle_forge_armies_v1';
  const ERRATA_ACK_KEY = 'w40k_11th_errata_ack_v1';
  const SM_CHAPTERS = new Set(['Blood Angels', 'Dark Angels', 'Space Wolves', 'Black Templars', 'Deathwatch']);
  const IMPERIUM_ALLIES = new Set(['Imperial Agents', 'Imperial Knights', 'Adeptus Titanicus']);
  const CHAOS_ALLIES = new Set(['Chaos Daemons', 'Chaos Knights']);

  function getUnitErrataEntry(unitId, liveErrata) {
    const le = liveErrata || (typeof window !== 'undefined' ? window.W40K_LIVE_ERRATA : null);
    if (!le || !le.UNIT_ERRATA_MAP || !unitId) return null;
    return le.UNIT_ERRATA_MAP[unitId] || null;
  }

  function computeBaseUnitPoints(entry, unit, codex) {
    if (!unit) return 0;
    const tiers = getCostTiersForUnit(codex, unit);
    const models = Math.max(1, Number(entry && entry.models) || unit.models || 1);
    const exact = tiers.find((t) => t.models === models);
    if (exact) return exact.pts;
    if (tiers.length) {
      const sorted = tiers.slice().sort((a, b) => a.models - b.models);
      const base = sorted[0];
      return Math.round((base.pts / Math.max(1, base.models)) * models);
    }
    const baseM = Math.max(1, Number(unit.models) || 1);
    return Math.round(((Number(unit.pts) || 0) / baseM) * models);
  }

  function detectArmyErrataDrift(army, catMap, codex, liveErrata) {
    const le = liveErrata || (typeof window !== 'undefined' ? window.W40K_LIVE_ERRATA : null);
    const entries = Array.isArray(army && army.entries) ? army.entries : [];
    const stamp = (le && (le.WAHAPEDIA_TIMESTAMP || le.WAHAPEDIA_DATE)) || '';
    const date = (le && le.WAHAPEDIA_DATE) || '';
    const selectedDets = getSelectedDetachments(army, codex);
    const copyIdxMap = buildEntryCopyIndexMap(army, catMap);
    const bs = BATTLE_SIZES.find((b) => b.id === (army && army.battleSize)) || BATTLE_SIZES[1];
    const affected = [];
    const seenUid = new Set();
    let totalPts = 0;
    let netPtsDelta = 0;
    for (const e of entries) {
      const u = catMap && catMap.get(e.unitId);
      if (!u) continue;
      const curPts = computeEntryPoints(e, u, codex, selectedDets, { copyIndex: copyIdxMap.get(e.entryId) || 1, armyFaction: army && army.faction });
      const curBasePts = computeBaseUnitPoints(e, u, codex);
      totalPts += curPts;
      const errRec = getUnitErrataEntry(u.id, le);
      const modelsNow = Math.max(1, Number(e.models) || u.models || 1);
      const hasSameModels = !e.savedModels || Number(e.savedModels) === modelsNow;
      const savedBase = Number(e.savedBasePts);
      const legacySaved = (!e.enhancementId && !e.wargearChoices) ? Number(e.savedPts) : NaN;
      const refBase = Number.isFinite(savedBase) && savedBase > 0 ? savedBase : legacySaved;
      const hasSavedDelta = hasSameModels && Number.isFinite(refBase) && refBase > 0 && refBase !== curBasePts;
      const ptsDelta = hasSavedDelta ? (curBasePts - refBase) : (errRec && errRec.ptsDelta ? errRec.ptsDelta : 0);
      if (ptsDelta) netPtsDelta += ptsDelta;
      if ((errRec || hasSavedDelta) && !seenUid.has(u.id)) {
        seenUid.add(u.id);
        affected.push({
          entryId: e.entryId,
          unitId: u.id,
          name: u.name,
          faction: u.faction,
          ptsFrom: hasSavedDelta ? refBase : (errRec && errRec.ptsFrom),
          ptsTo: hasSavedDelta ? curBasePts : (errRec && errRec.ptsTo),
          ptsDelta,
          statChanges: (errRec && errRec.statChanges) ? errRec.statChanges : [],
          weaponChanges: (errRec && errRec.weaponChanges) ? errRec.weaponChanges : [],
          summary: hasSavedDelta && !errRec
            ? `Pts ${refBase}→${curBasePts} (${ptsDelta > 0 ? '+' : ''}${ptsDelta})`
            : ((errRec && errRec.summary) || 'Updated in latest sync')
        });
      }
    }
    return {
      stamp,
      date,
      affectedUnits: affected,
      netPtsDelta,
      totalPts,
      limitPts: bs.limit,
      overBudgetAfterErrata: totalPts > bs.limit && affected.length > 0
    };
  }

  function isArmyErrataAcked(armyId, stamp) {
    if (!armyId || !stamp) return false;
    try {
      const map = JSON.parse(localStorage.getItem(ERRATA_ACK_KEY) || '{}');
      return map && map[armyId] === stamp;
    } catch {
      return false;
    }
  }

  function ackArmyErrata(armyId, stamp) {
    if (!armyId || !stamp) return;
    try {
      const map = JSON.parse(localStorage.getItem(ERRATA_ACK_KEY) || '{}');
      map[armyId] = stamp;
      localStorage.setItem(ERRATA_ACK_KEY, JSON.stringify(map));
    } catch { /* ignore */ }
  }

  const BATTLE_SIZES = [
    { id: 'incursion', label: 'Incursion', limit: 1000, dpLimit: 2, enhLimit: 3 },
    { id: 'strike-force', label: 'Strike Force', limit: 2000, dpLimit: 3, enhLimit: 3 },
    { id: 'onslaught', label: 'Onslaught', limit: 3000, dpLimit: 4, enhLimit: 4 }
  ];

  // Hobby Painting & 11th Ed +10 VP Battle Ready Progress Tracker
  const PAINT_STAGES = [
    { id: 'unbuilt', label: 'Unbuilt', icon: '📦' },
    { id: 'built', label: 'Built', icon: '🔧' },
    { id: 'primed', label: 'Primed', icon: '🩶' },
    { id: 'battle-ready', label: 'Battle Ready', icon: '🎨' }
  ];

  function getPaintStage(id) {
    return PAINT_STAGES.find((s) => s.id === id) || PAINT_STAGES[0];
  }

  function nextPaintStageId(id) {
    const curId = getPaintStage(id).id;
    const idx = PAINT_STAGES.findIndex((s) => s.id === curId);
    return PAINT_STAGES[(idx + 1) % PAINT_STAGES.length].id;
  }

  function computeArmyPaintProgress(army, catMap, codex) {
    const entries = Array.isArray(army && army.entries) ? army.entries : [];
    const selectedDets = getSelectedDetachments(army, codex);
    const copyIdxMap = buildEntryCopyIndexMap(army, catMap);
    const counts = { unbuilt: 0, built: 0, primed: 0, 'battle-ready': 0 };
    let totalModels = 0, readyModels = 0, totalPts = 0, readyPts = 0;
    for (const e of entries) {
      const st = getPaintStage(e.paintStatus).id;
      counts[st] = (counts[st] || 0) + 1;
      const m = Math.max(1, Number(e.models) || 1);
      const u = catMap && catMap.get(e.unitId);
      const pts = u ? computeEntryPoints(e, u, codex, selectedDets, { copyIndex: copyIdxMap.get(e.entryId) || 1, armyFaction: army && army.faction }) : 0;
      totalModels += m;
      totalPts += pts;
      if (st === 'battle-ready') {
        readyModels += m;
        readyPts += pts;
      }
    }
    const totalUnits = entries.length;
    const readyUnits = counts['battle-ready'];
    return {
      counts,
      totalUnits,
      readyUnits,
      totalModels,
      readyModels,
      totalPts,
      readyPts,
      pctUnits: totalUnits ? Math.round((readyUnits / totalUnits) * 100) : 0,
      pctPts: totalPts ? Math.round((readyPts / totalPts) * 100) : 0,
      allBattleReady: totalUnits > 0 && readyUnits === totalUnits
    };
  }

  // v7.0.0 Battle Forge Owned vs Buy-List & Battle-Ready +10 VP Hobby Planner
  function computeArmyHobbyPlan(army, catMap, codex, pricesApi) {
    const map = (catMap && typeof catMap.get === 'function') ? catMap : new Map(Object.entries(catMap || {}));
    const entries = Array.isArray(army && army.entries) ? army.entries : [];
    const paint = computeArmyPaintProgress(army, map, codex);
    const P = pricesApi || (typeof window !== 'undefined' ? window.W40K_PRICES : null);

    let ownedCount = 0;
    let toBuyCount = 0;
    let totalBestUsd = 0;
    let totalMsrpUsd = 0;
    let remainingBestUsd = 0;
    let remainingMsrpUsd = 0;
    let remainingSavingsUsd = 0;
    let totalBoxesToBuy = 0;

    const items = [];
    for (const e of entries) {
      const u = map.get(e.unitId);
      if (!u) continue;
      const stage = getPaintStage(e.paintStatus);
      // Infer owned=true automatically if user already built/primed/painted it unless explicitly marked unowned
      const owned = e.owned !== undefined ? Boolean(e.owned) : (stage.id !== 'unbuilt');
      const models = Math.max(1, Number(e.models) || Number(u.models) || 1);
      const pr = (P && typeof P.getUnitPrice === 'function') ? P.getUnitPrice(u, models) : null;
      const boxes = pr ? Math.max(1, Number(pr.boxes) || 1) : 1;
      const bestUsd = pr ? Math.max(0, Number(pr.totalPrice) || 0) : 0;
      const msrpUsd = pr ? Math.max(0, Number(pr.totalMsrp) || 0) : 0;
      const savingsUsd = Math.max(0, msrpUsd - bestUsd);

      totalBestUsd += bestUsd;
      totalMsrpUsd += msrpUsd;
      if (owned) {
        ownedCount++;
      } else {
        toBuyCount++;
        remainingBestUsd += bestUsd;
        remainingMsrpUsd += msrpUsd;
        remainingSavingsUsd += savingsUsd;
        totalBoxesToBuy += boxes;
      }

      items.push({
        entryId: e.entryId,
        unitId: u.id,
        name: u.name,
        models,
        owned,
        paintStage: stage,
        boxes,
        boxName: (pr && pr.boxName) || u.name,
        bestUsd,
        msrpUsd,
        savingsUsd,
        pctOff: pr ? (Number(pr.pctOff) || 0) : 0,
        buyUrl: (pr && pr.url) || ((P && typeof P.getSearchUrl === 'function') ? P.getSearchUrl(u.name) : '')
      });
    }

    return {
      paint,
      items,
      totalUnits: items.length,
      ownedCount,
      toBuyCount,
      totalBoxesToBuy,
      totalBestUsd: Math.round(totalBestUsd * 100) / 100,
      totalMsrpUsd: Math.round(totalMsrpUsd * 100) / 100,
      remainingBestUsd: Math.round(remainingBestUsd * 100) / 100,
      remainingMsrpUsd: Math.round(remainingMsrpUsd * 100) / 100,
      remainingSavingsUsd: Math.round(remainingSavingsUsd * 100) / 100
    };
  }

  function formatHobbyChecklistText(army, plan) {
    const p = plan || { items: [], paint: { pctUnits: 0, readyModels: 0, totalModels: 0 } };
    const fmtUsd = (n) => `$${(Number(n) || 0).toFixed(2)}`;
    const toBuyItems = p.items.filter((i) => !i.owned);
    const ownedItems = p.items.filter((i) => i.owned);
    const lines = [
      `🛒 Warhammer 40K Hobby & Buy Checklist — ${(army && army.name) || 'My Army'}`,
      `🎨 Battle Ready (+10 VP): ${p.paint.pctUnits}% (${p.paint.readyModels}/${p.paint.totalModels} models)`,
      `📦 Owned: ${p.ownedCount}/${p.totalUnits} units · Remaining Buy Cost: ${fmtUsd(p.remainingBestUsd)} (MSRP ${fmtUsd(p.remainingMsrpUsd)} · Save ${fmtUsd(p.remainingSavingsUsd)})`,
      '',
      '--- STILL TO BUY ---',
      ...(toBuyItems.length
        ? toBuyItems.map((i) => `[ ] ${i.models}× ${i.name} (${i.boxes} box${i.boxes === 1 ? '' : 'es'} · ${i.bestUsd > 0 ? fmtUsd(i.bestUsd) : 'Price N/A'})`)
        : ['(None — all kits in this army are owned! 🎉)']),
      '',
      '--- OWNED / PAINTING QUEUE ---',
      ...(ownedItems.length
        ? ownedItems.map((i) => `[${i.paintStage.id === 'battle-ready' ? 'x' : ' '}] ${i.models}× ${i.name} — ${i.paintStage.label}`)
        : ['(None yet — mark kits as Owned to track your painting queue!)'])
    ];
    return lines.join('\n');
  }

  // Official 11th Ed Crusade Narrative Ranks, Presets & Order-of-Battle Summary
  const CRUSADE_RANKS = [
    { id: 'battle-ready', label: 'Battle-ready', minXp: 0, maxHonours: 0, icon: '🔰' },
    { id: 'blooded', label: 'Blooded', minXp: 6, maxHonours: 1, icon: '⚔️' },
    { id: 'battle-hardened', label: 'Battle-hardened', minXp: 16, maxHonours: 2, icon: '🛡️' },
    { id: 'heroic', label: 'Heroic', minXp: 31, maxHonours: 3, icon: '👑' },
    { id: 'legendary', label: 'Legendary', minXp: 51, maxHonours: 4, icon: '🌟' }
  ];

  const CRUSADE_HONOUR_PRESETS = [
    'Weapon Modification (+1 BS/WS)',
    'Master-Crafted Weapon (+1 Damage)',
    'Fleet of Foot (+1" Move & Advance)',
    'Grizzled Veterans (Feel No Pain 6+)',
    'Headhunters (+1 Strength Melee)',
    'Heroic Constitution (+1 Wound)',
    'Steadfast Defenders (+1 OC)',
    'Deadeye Marksmen (Re-roll Hit 1s)'
  ];

  const CRUSADE_SCAR_PRESETS = [
    'Battle-weary (-1 Leadership)',
    'Crippling Damage (-1" Movement)',
    'Disgraced (-1 OC)',
    'Fatigued (No Reroll Charge)',
    'Shell-shocked (Auto-fail 1st Battle-shock)'
  ];

  function computeCrusadeRank(xp) {
    const val = Math.max(0, Number(xp) || 0);
    let rank = CRUSADE_RANKS[0];
    for (const r of CRUSADE_RANKS) {
      if (val >= r.minXp) rank = r;
    }
    const nextIdx = CRUSADE_RANKS.findIndex((r) => r.id === rank.id) + 1;
    const nextRank = CRUSADE_RANKS[nextIdx] || null;
    return {
      ...rank,
      xp: val,
      nextRankLabel: nextRank ? nextRank.label : null,
      xpToNext: nextRank ? Math.max(0, nextRank.minXp - val) : 0
    };
  }

  function computeCrusadeSummary(army, catMap, codex) {
    const entries = Array.isArray(army && army.entries) ? army.entries : [];
    const selectedDets = getSelectedDetachments(army, codex);
    const copyIdxMap = buildEntryCopyIndexMap(army, catMap);
    const supplyLimit = Math.max(500, Number(army && army.crusadeSupplyLimit) || 1000);
    const rp = Math.max(0, Math.min(10, Number(army && army.crusadeRp != null ? army.crusadeRp : 5)));
    let supplyUsed = 0;
    let totalXp = 0;
    let totalKills = 0;
    let totalHonours = 0;
    let totalScars = 0;
    let crusadePoints = 0;
    const rankCounts = { 'battle-ready': 0, blooded: 0, 'battle-hardened': 0, heroic: 0, legendary: 0 };
    for (const e of entries) {
      const u = catMap && catMap.get(e.unitId);
      if (u) supplyUsed += computeEntryPoints(e, u, codex, selectedDets, { copyIndex: copyIdxMap.get(e.entryId) || 1, armyFaction: army && army.faction });
      const xp = Math.max(0, Number(e.crusadeXp) || 0);
      const kills = Math.max(0, Number(e.crusadeKills) || 0);
      const honours = Array.isArray(e.crusadeHonours) ? e.crusadeHonours : [];
      const scars = Array.isArray(e.crusadeScars) ? e.crusadeScars : [];
      const rk = computeCrusadeRank(xp);
      rankCounts[rk.id] = (rankCounts[rk.id] || 0) + 1;
      totalXp += xp;
      totalKills += kills;
      totalHonours += honours.length;
      totalScars += scars.length;
      crusadePoints += honours.length - scars.length;
    }
    return {
      supplyUsed,
      supplyLimit,
      overSupply: supplyUsed > supplyLimit,
      rp,
      totalXp,
      totalKills,
      totalHonours,
      totalScars,
      crusadePoints,
      rankCounts
    };
  }

  const ALLIANCE_ORDER = [
    { id: 'Imperium', label: 'Imperium of Man', icon: '🦅' },
    { id: 'Chaos', label: 'Forces of Chaos', icon: '☠️' },
    { id: 'Xenos', label: 'Xenos Armies', icon: '👽' }
  ];

  const FACTION_ALLIANCE = {
    'Space Marines': 'Imperium',
    'Blood Angels': 'Imperium',
    'Dark Angels': 'Imperium',
    'Space Wolves': 'Imperium',
    'Black Templars': 'Imperium',
    'Deathwatch': 'Imperium',
    'Adeptus Custodes': 'Imperium',
    'Adepta Sororitas': 'Imperium',
    'Adeptus Mechanicus': 'Imperium',
    'Astra Militarum': 'Imperium',
    'Grey Knights': 'Imperium',
    'Imperial Agents': 'Imperium',
    'Imperial Knights': 'Imperium',
    'Adeptus Titanicus': 'Imperium',
    'Chaos Space Marines': 'Chaos',
    'Death Guard': 'Chaos',
    'Thousand Sons': 'Chaos',
    'World Eaters': 'Chaos',
    "Emperor's Children": 'Chaos',
    'Chaos Daemons': 'Chaos',
    'Chaos Knights': 'Chaos',
    'Aeldari': 'Xenos',
    'Drukhari': 'Xenos',
    'Tyranids': 'Xenos',
    'Necrons': 'Xenos',
    'Orks': 'Xenos',
    "T'au Empire": 'Xenos',
    'Leagues of Votann': 'Xenos',
    'Genestealer Cults': 'Xenos'
  };

  const FACTION_ICON_SPRITE = {
    'Space Marines': 'intercessor',
    'Blood Angels': 'ba-sanguinary-guard',
    'Dark Angels': 'da-deathwing-knight',
    'Space Wolves': 'sw-thunderwolf',
    'Black Templars': 'bt-crusader',
    'Deathwatch': 'dw-veteran',
    'Adeptus Custodes': 'custodian-guard',
    'Adepta Sororitas': 'sister-of-battle',
    'Adeptus Mechanicus': 'skitarii',
    'Astra Militarum': 'guardsman',
    'Grey Knights': 'grey-knight-term',
    'Imperial Agents': 'ia-inquisitor',
    'Imperial Knights': 'knight-paladin',
    'Adeptus Titanicus': 'warhound-titan',
    'Chaos Space Marines': 'csm-legionaries',
    'Death Guard': 'plague-marine',
    'Thousand Sons': 'rubric-marine',
    'World Eaters': 'berzerker',
    "Emperor's Children": 'ec-flawless-blade',
    'Chaos Daemons': 'daemon-bloodletter',
    'Chaos Knights': 'chaos-knight',
    'Aeldari': 'aeldari-guardian',
    'Drukhari': 'incubi',
    'Tyranids': 'hive-tyrant',
    'Necrons': 'necron-warriors',
    'Orks': 'ork-boyz',
    "T'au Empire": 'crisis-battlesuit',
    'Leagues of Votann': 'votann-hearthguard',
    'Genestealer Cults': 'aberrant'
  };

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  const LEGACY_UNIT_ID_MAP = {
    'orks-boyz': 'ork-boyz',
    'adeptu-custodian-guard-sodality': 'custodes-guard',
    'grey-k-brotherhood-terminator-squad': 'gk-terminators',
    'space--eradicator-squad-with-melta-rifles': 'sm-eradicator-squad'
  };

  const UNIT_NAME_ALIASES = {
    'orks|boyz': 'ork-boyz',
    'adeptus custodes|custodianguardsodality': 'custodes-guard',
    'grey knights|brotherhoodterminatorsquad': 'gk-terminators',
    'space marines|eradicatorsquadwithmeltarifles': 'sm-eradicator-squad',
    'space marines|eradicatorsquad': 'sm-eradicator-squad'
  };

  const COST_TIER_NAME_ALIASES = {
    'orkboyz': 'boyz',
    'custodianguard': 'custodianguardsodality',
    'brotherhoodterminators': 'brotherhoodterminatorsquad',
    'eradicatorsquad': 'eradicatorsquadwithmeltarifles'
  };

  function migrateLegacyUnitId(unitId) {
    return (unitId && LEGACY_UNIT_ID_MAP[unitId]) || unitId;
  }

  function normNameKey(faction, name) {
    return `${String(faction || '').toLowerCase()}|${String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '')}`;
  }

  function unitKeywords(unit) {
    const words = [unit.keywords, unit.factionKeywords].flat().filter((word) => typeof word === 'string');
    const unique = new Map();
    for (const word of words) {
      const label = word.trim().replace(/\s+/g, ' ');
      const key = label.toLowerCase();
      if (key && !unique.has(key)) unique.set(key, label);
    }
    return [...unique.values()];
  }

  function renderUnitKeywords(unit) {
    const keywords = unitKeywords(unit);
    return keywords.length ? `<div class="bf-unit-keywords"><strong>Keywords</strong>
      <ul aria-label="${esc(unit.name)} keywords">${keywords.map((word) => `<li>${esc(word)}</li>`).join('')}</ul></div>` : '';
  }

  function renderRuleChoices(choices) {
    return `<dl class="bf-rule-choices">${choices.map(({ name, dice, effect }) =>
      `<div><dt><strong>${esc(name)}</strong>${dice ? ` <span>${esc(dice)}</span>` : ''}</dt><dd>${esc(effect)}</dd></div>`).join('')}</dl>`;
  }

  function renderRuleReference({ intro, choices, note, diceLabel, source }) {
    return `<p>${esc(intro)}</p>${diceLabel ? `<strong class="bf-rule-dice-label">${esc(diceLabel)}</strong>` : ''}
      ${renderRuleChoices(choices)}
      ${note || source ? `<p class="bf-rule-choice-note">${esc(note || '')}
        ${source ? ` <a href="${esc(source)}" target="_blank" rel="noopener noreferrer">Games Workshop errata</a>` : ''}</p>` : ''}`;
  }

  const DAEMONIC_ALLEGIANCE = ['Daemonic Allegiance', ['Khorne', 'Tzeentch', 'Nurgle', 'Slaanesh']];
  const UNIT_ABILITY_GROUPS = {
    'chaos daemons|belakor': ['Shadow Form Abilities', ['Wreathed in Shadows (Aura, Psychic)', 'Pall of Despair (Aura, Psychic)', 'Shadow Lord (Aura, Psychic)']],
    'necrons|thesilentking': ['Triarch Abilities', ['Phaeron of the Stars (Aura)', 'Phaeron of the Blades (Aura)', 'Relentless March (Aura)']],
    'chaos space marines|hereticastartesdaemonprince': DAEMONIC_ALLEGIANCE,
    'chaos space marines|hereticastartesdaemonprincewithwings': DAEMONIC_ALLEGIANCE
  };

  function unitAbilityReferences(unit) {
    const abilities = (unit.abilities || []).filter((ability) => ability?.name && !ability.isArmyRule);
    const key = normNameKey(unit.faction, unit.name);
    const wrath = key === 'world eaters|angron' ? window.W40K_RULES?.ANGRON_WRATHFUL_PRESENCE : null;
    if (wrath) {
      const index = abilities.findIndex(({ name }) => name.toLowerCase() === wrath.name.toLowerCase());
      const reference = { ...wrath, choices: wrath.options };
      if (index < 0) abilities.unshift(reference);
      else abilities[index] = reference;
    }

    const group = UNIT_ABILITY_GROUPS[key];
    if (!group) return abilities;
    const [parentName, choiceNames] = group;
    const parent = abilities.find(({ name }) => name === parentName);
    const choices = choiceNames.map((choice) => abilities.find(({ name }) => name === choice));
    if (!parent || !choices.every((choice) => choice?.description)) return abilities;
    return abilities.filter((ability) => !choices.includes(ability)).map((ability) => {
      if (ability !== parent) return ability;
      return {
        ...parent,
        description: parent.description.replace(/ \(see (below|left)\)/gi, ''),
        choices: choices.map(({ name, description }) => ({ name, effect: description }))
      };
    });
  }

  function formatRichHtml(text) {
    if (!text) return '';
    const blocks = String(text).split(/\n\n+/);
    return blocks.map((blk) => {
      const lines = blk.split('\n').map((l) => l.trim()).filter(Boolean);
      const hasBullets = lines.some((l) => l.startsWith('• '));
      if (hasBullets) {
        let html = '';
        let inUl = false;
        for (const ln of lines) {
          if (ln.startsWith('• ')) {
            if (!inUl) { html += '<ul class="bf-rule-list">'; inUl = true; }
            html += `<li>${esc(ln.slice(2))}</li>`;
          } else {
            if (inUl) { html += '</ul>'; inUl = false; }
            html += `<p>${esc(ln)}</p>`;
          }
        }
        if (inUl) html += '</ul>';
        return html;
      }
      return `<p>${lines.map(esc).join('<br/>')}</p>`;
    }).join('');
  }

  function classifyUnitRole(unit) {
    const kw = new Set((unit.keywords || []).map((k) => String(k).toUpperCase()));
    if (kw.has('CHARACTER')) return 'character';
    if (kw.has('BATTLELINE')) return 'battleline';
    if (kw.has('DEDICATED TRANSPORT')) return 'transport';
    return 'other';
  }

  function unitMatchesBattlelineTarget(unit, target) {
    if (!unit || !target) return false;
    const t = String(target).toLowerCase().trim().replace(/\s+/g, ' ');
    if (!t) return false;
    const uName = String(unit.name || '').toLowerCase().trim().replace(/\s+/g, ' ');
    if (uName === t || uName === `${t}s` || `${uName}s` === t) return true;
    const kwSet = new Set(unitKeywords(unit).map((k) => k.toUpperCase()));
    const tUp = t.toUpperCase();
    if (kwSet.has(tUp)) return true;
    if (tUp.endsWith('S') && kwSet.has(tUp.slice(0, -1))) return true;
    if (!tUp.endsWith('S') && kwSet.has(`${tUp}S`)) return true;
    return false;
  }

  function getArmyWarlordUnit(army, catalogById) {
    if (!army || !catalogById) return null;
    for (const e of (army.entries || [])) {
      if (e.isWarlord) {
        return typeof catalogById.get === 'function' ? catalogById.get(e.unitId) : catalogById[e.unitId];
      }
    }
    return null;
  }

  function getUnitBattlelineGrant(unit, selectedDets, army, catalogById) {
    if (!unit || !Array.isArray(selectedDets) || !selectedDets.length) return null;
    let conditionalFallback = null;
    for (const det of selectedDets) {
      const grants = (det && Array.isArray(det.battlelineGrants)) ? det.battlelineGrants : [];
      for (const g of grants) {
        const matched = (g.targets || []).some((t) => unitMatchesBattlelineTarget(unit, t));
        if (!matched) continue;
        const reqs = Array.isArray(g.requiresWarlordKeywords) ? g.requiresWarlordKeywords : [];
        if (!reqs.length) {
          return {
            active: true,
            detachmentName: det.name,
            detachmentId: det.id,
            ruleName: g.ruleName || det.name,
            conditional: false,
            conditionMet: true
          };
        }
        const wlUnit = getArmyWarlordUnit(army, catalogById);
        const wlKw = new Set(((wlUnit && wlUnit.keywords) || []).map((k) => String(k).toUpperCase().trim()));
        const wlName = String((wlUnit && wlUnit.name) || '').toUpperCase();
        const met = Boolean(wlUnit) && reqs.every((rk) => wlKw.has(rk) || wlName.includes(rk));
        if (met) {
          return {
            active: true,
            detachmentName: det.name,
            detachmentId: det.id,
            ruleName: g.ruleName || det.name,
            conditional: true,
            conditionMet: true,
            requiresWarlordKeywords: reqs
          };
        }
        if (!conditionalFallback) {
          conditionalFallback = {
            active: false,
            detachmentName: det.name,
            detachmentId: det.id,
            ruleName: g.ruleName || det.name,
            conditional: true,
            conditionMet: false,
            requiresWarlordKeywords: reqs
          };
        }
      }
    }
    return conditionalFallback;
  }

  function classifyEffectiveUnitRole(unit, army, codex, catalogById, selectedDetsOverride) {
    const base = classifyUnitRole(unit);
    if (base !== 'other') return base;
    const dets = Array.isArray(selectedDetsOverride) ? selectedDetsOverride : getSelectedDetachments(army, codex);
    const grant = getUnitBattlelineGrant(unit, dets, army, catalogById);
    if (grant && grant.active) return 'battleline';
    return base;
  }

  function getUnitMaxCopies(unit, army, codex, catalogById, selectedDetsOverride) {
    if (!unit) return { max: 3, role: 'other', grant: null };
    if (isEpicHero(unit)) return { max: 1, role: classifyUnitRole(unit), grant: null };
    const base = classifyUnitRole(unit);
    const dets = Array.isArray(selectedDetsOverride) ? selectedDetsOverride : getSelectedDetachments(army, codex);
    const grant = getUnitBattlelineGrant(unit, dets, army, catalogById);
    if (base === 'battleline' || base === 'transport') {
      return { max: 6, role: base, grant: null };
    }
    if (grant && grant.active) {
      return { max: 6, role: base === 'character' ? 'character' : 'battleline', grant };
    }
    return { max: 3, role: base, grant };
  }

  function hasHoundpackLance(selectedDets) {
    return Array.isArray(selectedDets) && selectedDets.some((d) => d && d.specialMustering && d.specialMustering.maxCharWarDogs);
  }

  function isUnitWarDog(unit) {
    if (!unit) return false;
    return (unit.keywords || []).some((k) => String(k).toUpperCase() === 'WAR DOG') || /\bwar dog\b/i.test(unit.name || '');
  }

  function alliedRuleRestriction(unit, rule) {
    if (!unit || !rule) return 'No matching allied rule.';
    const fac = unit.faction || '';
    const srcFacs = Array.isArray(rule.sourceFactions) ? rule.sourceFactions : [];
    if (srcFacs.length && !srcFacs.includes(fac)) return `Allows units from ${srcFacs.join(' or ')}.`;
    const kwSet = new Set(unitKeywords(unit).map((k) => k.toUpperCase()));
    const uNameLow = String(unit.name || '').toLowerCase().trim();
    for (const ex of (rule.excludedKeywords || [])) {
      const exUp = String(ex).toUpperCase();
      if (kwSet.has(exUp) || uNameLow.includes(exUp.toLowerCase())) return `Excludes ${ex} units.`;
    }
    if (rule.allowAnyChapter && !kwSet.has('KILL TEAM') && !kwSet.has('CHARACTER')) return 'Requires a Kill Team or Character unit.';
    if (Array.isArray(rule.allowedNames) && rule.allowedNames.length) {
      const nameHit = rule.allowedNames.some((nm) => String(nm).toLowerCase() === uNameLow);
      const kwHit = (rule.allowedKeywords || []).some((k) => kwSet.has(String(k).toUpperCase()));
      if (nameHit || kwHit) return '';
      const allowedKeywords = rule.allowedKeywords?.length ? ` or units with ${rule.allowedKeywords.join(' or ')}` : '';
      return `Allows the units named in this detachment’s allied list${allowedKeywords}.`;
    }
    if (Array.isArray(rule.requiredKeywords) && rule.requiredKeywords.length) {
      const direct = rule.requiredKeywords.every((k) => kwSet.has(String(k).toUpperCase()));
      if (direct) return '';
      const required = rule.requiredKeywords.join(' and ');
      if (Array.isArray(rule.fallbackSourceKeywords) && rule.fallbackSourceKeywords.length) {
        if (rule.fallbackSourceKeywords.every((k) => kwSet.has(String(k).toUpperCase()))) return '';
        return `Requires ${required}, or ${rule.fallbackSourceKeywords.join(' and ')}.`;
      }
      return `Requires ${required}.`;
    }
    return '';
  }

  function unitMatchesAlliedRule(unit, rule) {
    return !alliedRuleRestriction(unit, rule);
  }

  function getActiveAlliedRules(selectedDets) {
    const out = [];
    for (const d of (selectedDets || [])) {
      if (d && d.alliedRules) {
        out.push({ det: d, rule: d.alliedRules });
      }
    }
    return out;
  }

  function getUnitChapterKey(unit) {
    if (!unit) return null;
    if (SM_CHAPTERS.has(unit.faction)) return unit.faction;
    if (unit.faction === 'Space Marines') {
      const kwSet = new Set(unitKeywords(unit).map((k) => k.toUpperCase()));
      const subChaps = ['ULTRAMARINES', 'IMPERIAL FISTS', 'SALAMANDERS', 'IRON HANDS', 'RAVEN GUARD', 'WHITE SCARS', 'CRIMSON FISTS'];
      for (const c of subChaps) {
        if (kwSet.has(c)) {
          return c.split(' ').map((w) => w[0] + w.slice(1).toLowerCase()).join(' ');
        }
      }
    }
    return null;
  }

  function isEpicHero(unit) {
    return (unit.keywords || []).some((k) => String(k).toUpperCase() === 'EPIC HERO');
  }

  function isDeathwatchSupportAlly(unit, alliedRules) {
    return getUnitChapterKey(unit) === 'Deathwatch' && alliedRules.some(({ rule }) =>
      rule.allowAnyChapter && unitMatchesAlliedRule(unit, rule));
  }

  const EMBEDDED_ALLY_KEYWORDS = new Set(['PLAGUE LEGIONS', 'LEGIONS OF EXCESS', 'SCINTILLATING LEGIONS', 'BLOOD LEGIONS']);

  function isNativeUnit(unit, faction) {
    return unit.faction === faction || (SM_CHAPTERS.has(faction) && unit.faction === 'Space Marines');
  }

  function matchesDetachmentAlly(unit, faction, rule) {
    if (isNativeUnit(unit, faction)) {
      const keywords = unitKeywords(unit).map((k) => k.toUpperCase());
      if (!rule.requiredKeywords?.some((k) => EMBEDDED_ALLY_KEYWORDS.has(k) && keywords.includes(k))) return false;
    }
    return unitMatchesAlliedRule(unit, rule);
  }

  function isUniversalAlly(unit, faction) {
    if (isNativeUnit(unit, faction)) return false;
    if (unit.faction === 'Chaos Daemons') return faction === 'Chaos Space Marines' || faction === 'Chaos Knights';
    const alliance = FACTION_ALLIANCE[faction];
    return (alliance === 'Imperium' && IMPERIUM_ALLIES.has(unit.faction)) ||
      (alliance === 'Chaos' && CHAOS_ALLIES.has(unit.faction));
  }

  function getUnitDetachmentIssue(unit, faction, detachments, alliedRules) {
    const chapter = getUnitChapterKey(unit);
    const chapterException = chapter === 'Deathwatch' && isDeathwatchSupportAlly(unit, alliedRules);
    const name = normNameKey('', unit.name);
    for (const det of detachments) {
      if (chapter && !chapterException && det.chapterRestriction && !det.alliedRules?.allowAnyChapter &&
          chapter !== det.chapterRestriction) {
        return `${det.name}: ${unit.name} is from ${chapter}. This detachment’s Chapter restriction allows only ${det.chapterRestriction} and shared Space Marine units.`;
      }
      const mustering = det.specialMustering;
      if (mustering?.forbidNames?.some((banned) => normNameKey('', banned) === name)) {
        return `${det.name}: Cannot include "${unit.name}" in this detachment.`;
      }
      if (mustering?.forbidEpicHeroesExcept && isEpicHero(unit) &&
          !mustering.forbidEpicHeroesExcept.some((allowed) => normNameKey('', allowed) === name)) {
        return `${det.name}: Cannot include Epic Hero "${unit.name}" (only ${mustering.forbidEpicHeroesExcept.join(', ')} allowed).`;
      }
      if (det.chapterRestriction === 'Deathwatch' && !det.alliedRules?.allowAnyChapter &&
          unit.faction === 'Imperial Agents' && unitKeywords(unit).some((word) => word.toUpperCase() === 'DEATHWATCH') &&
          name !== normNameKey('', 'Kill Team Cassius')) {
        return `${det.name}: ${unit.name} is an Imperial Agents Deathwatch unit. Only Kill Team Cassius is eligible.`;
      }
    }
    const sourceRules = alliedRules.filter(({ rule }) => unit.faction !== faction && rule.sourceFactions?.includes(unit.faction));
    if (sourceRules.length && !sourceRules.some(({ rule }) => unitMatchesAlliedRule(unit, rule))) {
      return sourceRules.map(({ det, rule }) => `${det.name}: ${alliedRuleRestriction(unit, rule)}`).join(' ');
    }
    if (alliedRules.some(({ rule }) => matchesDetachmentAlly(unit, faction, rule))) return '';
    if (isNativeUnit(unit, faction)) {
      return unitKeywords(unit).some((k) => EMBEDDED_ALLY_KEYWORDS.has(k.toUpperCase()))
        ? `${unit.name} requires an active detachment that allows its allied legion.` : '';
    }
    if (!isUniversalAlly(unit, faction)) return `${unit.name} requires an active detachment that allows ${unit.faction} allies.`;
    return '';
  }

  function canSetUnitWarlord(unit, faction, detachments, alliedRules) {
    if (classifyUnitRole(unit) !== 'character' && !(hasHoundpackLance(detachments) && isUnitWarDog(unit))) return false;
    return isNativeUnit(unit, faction) &&
      !alliedRules.some(({ rule }) => rule.forbidWarlord && matchesDetachmentAlly(unit, faction, rule)) &&
      !getUnitDetachmentIssue(unit, faction, detachments, alliedRules);
  }

  function getDetachmentDp(det) {
    if (!det) return 0;
    const raw = Number(det.dp);
    if (Number.isFinite(raw) && raw >= 1 && raw <= 3) return Math.round(raw);
    return 1;
  }

  function getDetachmentsForFaction(codex, faction) {
    const all = (codex && codex.DETACHMENTS) || [];
    if (!faction || faction === 'ALL') return all;
    const dwSupport = all.filter((d) => d.id === 'det-deathw-deathwatch-support');
    if (SM_CHAPTERS.has(faction)) {
      const own = all.filter((d) => d.faction === faction);
      const shared = all.filter((d) => d.faction === 'Space Marines' && d.isSpaceMarineCodex);
      const extra = faction === 'Deathwatch' ? [] : dwSupport;
      return [...own, ...shared, ...extra];
    }
    const direct = all.filter((d) => d.faction === faction);
    if (faction === 'Space Marines') return [...direct, ...dwSupport];
    return direct.length ? direct : all.filter((d) => d.faction === 'Space Marines').slice(0, 6);
  }

  function getSelectedDetachments(army, codex) {
    const dets = getDetachmentsForFaction(codex, army && army.faction);
    if (!dets.length) return [];
    const byId = new Map(dets.map((d) => [d.id, d]));
    const rawIds = Array.isArray(army && army.detachmentIds) && army.detachmentIds.length
      ? army.detachmentIds
      : (army && army.detachmentId ? [army.detachmentId] : []);
    const out = [];
    const seen = new Set();
    for (const id of rawIds) {
      if (id && byId.has(id) && !seen.has(id)) {
        seen.add(id);
        out.push(byId.get(id));
      }
    }
    if (!out.length && dets[0]) out.push(dets[0]);
    return out;
  }

  function normalizeDetachmentLineups(raw, detachments) {
    const validIds = detachments && new Set(detachments.map(({ id }) => id));
    const result = {};
    for (const slot of ['A', 'B']) {
      const ids = raw?.[slot];
      if (!Array.isArray(ids)) continue;
      const lineup = [...new Set(ids.filter((id) => typeof id === 'string' && id && (!validIds || validIds.has(id))))].slice(0, 4);
      if (lineup.length) result[slot] = lineup;
    }
    return result;
  }

  const MAX_LINEUP_PRESETS = 24;

  function normalizeLineupLibrary(raw, detachments, lineups) {
    const presets = [];
    const seen = new Set();
    for (const preset of (Array.isArray(raw?.presets) ? raw.presets : [])) {
      const id = typeof preset?.id === 'string' && preset.id.trim().slice(0, 64);
      const name = typeof preset?.name === 'string' && preset.name.trim().slice(0, 48);
      const ids = normalizeDetachmentLineups({ A: preset?.ids }, detachments).A;
      if (!id || !name || !ids || seen.has(id)) continue;
      seen.add(id);
      presets.push({ id, name, note: typeof preset.note === 'string' ? preset.note.trim().slice(0, 180) : '', ids });
      if (presets.length === MAX_LINEUP_PRESETS) break;
    }
    const slots = {};
    for (const key of ['A', 'B']) {
      const preset = presets.find(({ id }) => id === raw?.slots?.[key]);
      if (preset && preset.ids.join() === lineups[key]?.join()) slots[key] = preset.id;
    }
    return { presets, slots };
  }

  function getDetachmentBudget(army, codex) {
    const sizeObj = BATTLE_SIZES.find((b) => b.id === (army && army.battleSize)) || BATTLE_SIZES[1];
    const selected = getSelectedDetachments(army, codex);
    const usedDp = selected.reduce((sum, d) => sum + getDetachmentDp(d), 0);
    const dpLimit = sizeObj.dpLimit || 3;
    // Official 11th Edition Rule: Incursion (2 DP) explicitly allows taking ONE single lone 3 DP detachment!
    const isLoneIncursionException = sizeObj.id === 'incursion' && selected.length === 1 && getDetachmentDp(selected[0]) === 3;
    const effectiveLimit = isLoneIncursionException ? 3 : dpLimit;
    const remainingDp = Math.max(0, effectiveLimit - usedDp);
    const overBudget = usedDp > effectiveLimit;
    return {
      selected,
      usedDp,
      dpLimit,
      effectiveLimit,
      remainingDp,
      overBudget,
      isLoneIncursionException
    };
  }

  function getAllSelectedEnhancements(detachmentsOrDet) {
    if (!detachmentsOrDet) return [];
    const list = Array.isArray(detachmentsOrDet) ? detachmentsOrDet : [detachmentsOrDet];
    const out = [];
    const seen = new Set();
    for (const d of list) {
      for (const en of ((d && d.enhancements) || [])) {
        if (!seen.has(en.id)) {
          seen.add(en.id);
          out.push({ ...en, detachmentName: d.name, detachmentId: d.id });
        }
      }
    }
    return out;
  }

  function getCostTiersForUnit(codex, unit) {
    if (!unit) return [{ models: 1, pts: 0 }];
    const map = (codex && codex.COST_TIERS) || {};
    const exact = map[normNameKey(unit.faction, unit.name)];
    if (exact && exact.length) return exact;
    const normUnit = String(unit.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    const aliasName = COST_TIER_NAME_ALIASES[normUnit];
    if (aliasName) {
      const aliased = map[`${String(unit.faction || '').toLowerCase()}|${aliasName}`];
      if (aliased && aliased.length) return aliased;
    }
    if (SM_CHAPTERS.has(unit.faction)) {
      const smTiers = map[normNameKey('Space Marines', unit.name)];
      if (smTiers && smTiers.length) return smTiers;
      if (aliasName) {
        const smAliased = map[`space marines|${aliasName}`];
        if (smAliased && smAliased.length) return smAliased;
      }
    }
    const m = Math.max(1, Number(unit.models) || 1);
    const p = Math.max(0, Number(unit.pts) || 0);
    return [{ models: m, pts: p }];
  }

  function hasCustomWargearChoices(choices) {
    if (!choices || typeof choices !== 'object') return false;
    for (const sel of Object.values(choices)) {
      if (!sel || typeof sel !== 'object') continue;
      for (const v of Object.values(sel)) {
        if (Number(v) > 0) return true;
      }
    }
    return false;
  }

  function validateEntryWargearChoices(entry, unit, codex) {
    const issues = [];
    const eng = getEngine();
    if (!entry || !unit || !eng || !eng.getUnitWargearRules) return issues;
    const rule = eng.getUnitWargearRules(codex, unit);
    if (!rule || !entry.wargearChoices) return issues;
    const opts = rule.o || [];
    const m = Math.max(1, Number(entry.models) || 1);

    for (let oi = 0; oi < opts.length; oi++) {
      const opt = opts[oi];
      if (!opt || opt.k === 'note') continue;
      const sel = entry.wargearChoices[oi] || entry.wargearChoices[String(oi)];
      if (!sel || typeof sel !== 'object') continue;
      const maxT = eng.getOptionMaxTimes(opt, m, rule);
      const pickMax = Math.max(1, Number(opt.pm) || 1);
      const limit = opt.s && opt.s.t === 'all' ? m : (maxT * pickMax);
      let used = 0;
      const chosenKeys = [];
      for (let ci = 0; ci < (opt.c || []).length; ci++) {
        const q = Math.max(0, Math.floor(Number(sel[ci] != null ? sel[ci] : sel[String(ci)]) || 0));
        if (q > 0) {
          used += q;
          chosenKeys.push(opt.c[ci].l);
          if (opt.nd && q > m) {
            issues.push(`${unit.name}: "${opt.c[ci].l}" cannot take duplicates (${q} selected).`);
          }
        }
      }
      if (used > limit) {
        issues.push(`${unit.name}: Wargear option "${opt.t}" exceeds legal limit (${used} selected, max ${limit} for ${m} model${m > 1 ? 's' : ''}).`);
      }
    }
    return issues;
  }

  function buildConfiguredUnitForEntry(entry, unit, codex) {
    if (!unit) return { unit: null, validation: { valid: true, issues: [], wargearPts: 0 }, wargearPts: 0, nonWeaponWargear: [], summaryItems: [], hasCustomWargear: false };
    const clone = JSON.parse(JSON.stringify(unit));
    const m = Math.max(1, Number(entry && entry.models) || unit.models || 1);
    clone.models = m;
    const eng = getEngine();
    const hasCustom = hasCustomWargearChoices(entry && entry.wargearChoices);
    let nonWeaponWargear = [];
    let summaryItems = [];
    let wargearPts = 0;

    if (eng && eng.applyWargearChoicesToUnit && hasCustom) {
      const applied = eng.applyWargearChoicesToUnit(clone, m, codex, entry.wargearChoices);
      nonWeaponWargear = applied.nonWeaponWargear || [];
      summaryItems = applied.summaryItems || [];
      wargearPts = Number(applied.wargearPts) || 0;
      clone.wargearChoices = JSON.parse(JSON.stringify(entry.wargearChoices));
    } else if (eng && eng.scaleWeaponCountForSurvivors && m !== (unit.models || 1)) {
      const baseM = Math.max(1, Number(unit.models) || 1);
      for (const w of (clone.weapons || [])) {
        w.count = eng.scaleWeaponCountForSurvivors(w, baseM, m);
      }
    }

    const choiceIssues = validateEntryWargearChoices(entry, unit, codex);
    const val = (eng && eng.validateUnitLoadout)
      ? eng.validateUnitLoadout(clone, m, codex, entry && entry.wargearChoices)
      : { valid: true, issues: [], wargearPts: 0, hasRules: false, hasOptions: false, loadoutText: '' };

    if (!hasCustom && val && val.wargearPts > 0) {
      // Only bill optional/non-default wargear points when user customized wargear, preserving base tier pts on default entries
      wargearPts = 0;
    } else if (hasCustom && val && val.wargearPts > wargearPts) {
      wargearPts = val.wargearPts;
    }

    const mergedIssues = [
      ...choiceIssues.map((msg) => ({ severity: 'error', message: msg })),
      ...(val.issues || [])
    ];
    return {
      unit: clone,
      validation: { ...val, issues: mergedIssues, valid: mergedIssues.length === 0, wargearPts },
      wargearPts,
      nonWeaponWargear,
      summaryItems,
      hasCustomWargear: hasCustom
    };
  }

  function autoFixEntryWargear(entry, unit, codex) {
    const eng = getEngine();
    if (!entry || !unit || !eng || !eng.getUnitWargearRules) return;
    const rule = eng.getUnitWargearRules(codex, unit);
    if (!rule || !entry.wargearChoices) return;
    const opts = rule.o || [];
    const m = Math.max(1, Number(entry.models) || 1);
    const next = {};
    for (let oi = 0; oi < opts.length; oi++) {
      const opt = opts[oi];
      if (!opt || opt.k === 'note') continue;
      const sel = entry.wargearChoices[oi] || entry.wargearChoices[String(oi)];
      if (!sel || typeof sel !== 'object') continue;
      const maxT = eng.getOptionMaxTimes(opt, m, rule);
      const pickMax = Math.max(1, Number(opt.pm) || 1);
      let rem = opt.s && opt.s.t === 'all' ? m : (maxT * pickMax);
      const cleanSel = {};
      for (let ci = 0; ci < (opt.c || []).length; ci++) {
        let q = Math.max(0, Math.floor(Number(sel[ci] != null ? sel[ci] : sel[String(ci)]) || 0));
        if (opt.nd) q = Math.min(q, m);
        q = Math.min(q, rem);
        if (q > 0) {
          cleanSel[ci] = q;
          rem -= q;
        }
      }
      if (Object.keys(cleanSel).length) next[oi] = cleanSel;
    }
    entry.wargearChoices = Object.keys(next).length ? next : null;
  }

  function getUnitCopyKey(unit) {
    if (!unit) return '';
    return unit.ruleOfThreeGroup ? `grp:${unit.faction}:${unit.ruleOfThreeGroup}` : unit.id;
  }

  function buildEntryCopyIndexMap(army, catalogById) {
    const map = new Map();
    const seen = new Map();
    for (const e of ((army && army.entries) || [])) {
      const u = catalogById ? (typeof catalogById.get === 'function' ? catalogById.get(e.unitId) : catalogById[e.unitId]) : null;
      if (!u) continue;
      const ck = getUnitCopyKey(u);
      const nextIdx = (seen.get(ck) || 0) + 1;
      seen.set(ck, nextIdx);
      map.set(e.entryId, nextIdx);
    }
    return map;
  }

  function getUnitProgressiveBrackets(codex, unit) {
    if (!unit || !codex || !codex.PROGRESSIVE_COSTS) return null;
    const map = codex.PROGRESSIVE_COSTS;
    const exact = map[normNameKey(unit.faction, unit.name)];
    if (exact && exact.length > 1) return exact;
    const normUnit = String(unit.name || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    const aliasName = COST_TIER_NAME_ALIASES[normUnit];
    if (aliasName) {
      const aliased = map[`${String(unit.faction || '').toLowerCase()}|${aliasName}`];
      if (aliased && aliased.length > 1) return aliased;
    }
    if (unit.ruleOfThreeGroup) {
      const grp = map[normNameKey(unit.faction, unit.ruleOfThreeGroup)];
      if (grp && grp.length > 1) return grp;
    }
    if (SM_CHAPTERS.has(unit.faction)) {
      const smB = map[normNameKey('Space Marines', unit.name)];
      if (smB && smB.length > 1) return smB;
    }
    return null;
  }

  function getUnitAlliedCostTiers(codex, unit) {
    if (!unit || !codex || !codex.ALLIED_COST_TIERS) return null;
    const map = codex.ALLIED_COST_TIERS;
    const exact = map[normNameKey(unit.faction, unit.name)];
    if (exact && exact.length) return exact;
    return null;
  }

  function resolveTierPts(tiers, models, fallbackPts) {
    const matched = (tiers || []).find((t) => t.models === models);
    if (matched) return Number(matched.pts) || 0;
    if (tiers && tiers.length) {
      const base = tiers[0];
      return Math.round((base.pts / Math.max(1, base.models)) * Math.max(1, models));
    }
    return Number(fallbackPts) || 0;
  }

  function computeEntryPricingDetails(entry, unit, codex, detachmentOrList, opts) {
    if (!unit) {
      return { pts: 0, basePts: 0, enhPts: 0, wgPts: 0, progressiveDelta: 0, progressiveLabel: '', isAlliedPrice: false, alliedDelta: 0 };
    }
    const o = opts || {};
    const models = Math.max(1, Number(entry && entry.models) || Number(unit.models) || 1);
    const baseTiers = getCostTiersForUnit(codex, unit);
    const stdPts = resolveTierPts(baseTiers, models, unit.pts);
    let basePts = stdPts;
    let isAlliedPrice = false;
    let alliedDelta = 0;
    let progressiveDelta = 0;
    let progressiveLabel = '';

    // 1. Official GW MFM v1.7 Assigned Agents Allied Pricing (when Imperial Agents unit is allied into a non-IA Imperium army!)
    const isExternalAlly = Boolean(
      o.armyFaction && unit.faction && o.armyFaction !== unit.faction
      && !(SM_CHAPTERS.has(o.armyFaction) && unit.faction === 'Space Marines')
    );
    if (isExternalAlly) {
      const alliedTiers = getUnitAlliedCostTiers(codex, unit);
      if (alliedTiers && alliedTiers.length) {
        const aPts = resolveTierPts(alliedTiers, models, stdPts);
        if (aPts > 0 && aPts !== stdPts) {
          basePts = aPts;
          isAlliedPrice = true;
          alliedDelta = aPts - stdPts;
        }
      }
    }

    // 2. Official GW MFM v1.7 Progressive Copy Pricing ("Your 1st Unit / Your 2nd+ Unit / Your 3rd+ Unit" Spam Tax across 431 units!)
    const copyIndex = Math.max(1, Number(o.copyIndex) || 1);
    if (!isAlliedPrice && copyIndex > 1) {
      const brackets = getUnitProgressiveBrackets(codex, unit);
      if (brackets && brackets.length > 1) {
        const b = brackets.find((br) => copyIndex >= (br.minCopy || 1) && copyIndex <= (br.maxCopy || 99)) || brackets[brackets.length - 1];
        if (b && Array.isArray(b.tiers) && b.tiers.length) {
          const bPts = resolveTierPts(b.tiers, models, basePts);
          if (bPts > basePts) {
            progressiveDelta = bPts - basePts;
            basePts = bPts;
            const ord = b.minCopy === 2 ? '2nd+' : (b.minCopy === 3 ? '3rd+' : `${b.minCopy}th+`);
            progressiveLabel = `${ord} Copy`;
          }
        }
      }
    }

    let enhPts = 0;
    if (entry && entry.enhancementId && detachmentOrList) {
      const allEnh = getAllSelectedEnhancements(detachmentOrList);
      const en = allEnh.find((e) => e.id === entry.enhancementId);
      if (en) enhPts = Number(en.pts) || 0;
    }
    let wgPts = 0;
    if (hasCustomWargearChoices(entry && entry.wargearChoices)) {
      wgPts = buildConfiguredUnitForEntry(entry, unit, codex).wargearPts || 0;
    }
    return {
      pts: basePts + enhPts + wgPts,
      basePts,
      enhPts,
      wgPts,
      progressiveDelta,
      progressiveLabel,
      isAlliedPrice,
      alliedDelta
    };
  }

  function computeEntryPoints(entry, unit, codex, detachmentOrList, opts) {
    return computeEntryPricingDetails(entry, unit, codex, detachmentOrList, opts).pts;
  }

  const PACT_GODS = ['Khorne', 'Tzeentch', 'Nurgle', 'Slaanesh'];

  function buildAlliedPools(army, catalogById, codex, detachments) {
    const size = BATTLE_SIZES.find((b) => b.id === army.battleSize) || BATTLE_SIZES[1];
    const rules = getActiveAlliedRules(detachments);
    const sourceFactions = new Set(rules.flatMap(({ rule }) => rule.sourceFactions || []));
    const pools = rules.map(({ det, rule }) => ({
      key: det.id,
      label: rule.label || det.name,
      detachment: det.name,
      matches: (unit) => matchesDetachmentAlly(unit, army.faction, rule),
      pointsCap: rule.ptsCaps ? rule.ptsCaps[size.id] || rule.ptsCaps['strike-force'] || 1000 : null,
      caps: {
        ...(rule.maxCharacters ? { Character: rule.maxCharacters } : {}),
        ...(rule.maxKillTeams ? { 'Kill Team': rule.maxKillTeams } : {})
      },
      slot: (_, words) => words.has('CHARACTER') ? 'Character' : words.has('KILL TEAM') ? 'Kill Team' : '',
      forbidWarlord: rule.forbidWarlord
    }));
    const addUniversal = (faction, definition) => {
      if (faction === army.faction || sourceFactions.has(faction)) return;
      pools.push({ key: definition.label, caps: {}, forbidWarlord: true, ...definition,
        matches: (unit) => unit.faction === faction && isUniversalAlly(unit, army.faction) &&
          (!definition.includes || definition.includes(unit))
      });
    };
    const alliance = FACTION_ALLIANCE[army.faction];
    if (alliance === 'Imperium') {
      const agentSlots = size.id === 'incursion' ? 1 : size.id === 'onslaught' ? 3 : 2;
      addUniversal('Imperial Knights', {
        label: 'Freeblades', exclusive: true, caps: { 'Titanic Knight': 1, Armiger: 3 },
        slot: (unit, words) => /\bsir\s+hekhtur\b/i.test(unit.name) ? ''
          : words.has('ARMIGER') || /\barmiger\b/i.test(unit.name) ? 'Armiger' : 'Titanic Knight'
      });
      addUniversal('Imperial Agents', {
        label: 'Assigned Agents', caps: { Retinue: agentSlots, Character: agentSlots, Requisitioned: size.id === 'onslaught' ? 2 : 1 },
        slot: (_, words) => words.has('DEDICATED TRANSPORT') ? '' : words.has('REQUISITIONED') ? 'Requisitioned'
          : words.has('CHARACTER') ? 'Character' : 'Retinue'
      });
      addUniversal('Adeptus Titanicus', { label: 'Titanicus Allies', caps: { Titan: 1 }, slot: () => 'Titan' });
    }
    if (alliance === 'Chaos') {
      const isTitan = (unit) => unitKeywords(unit).some((word) => word.toUpperCase() === 'CHAOS TITAN LEGIONS');
      addUniversal('Chaos Knights', {
        label: 'Dreadblades', exclusive: true, caps: { 'Titanic Knight': 1, 'War Dog': 3 },
        includes: (unit) => !isTitan(unit), slot: (unit) => isUnitWarDog(unit) ? 'War Dog' : 'Titanic Knight'
      });
      addUniversal('Chaos Knights', { label: 'Chaos Titan Legions', includes: isTitan, caps: { Titan: 1 }, slot: () => 'Titan' });
      if (isUniversalAlly({ faction: 'Chaos Daemons' }, army.faction)) {
        addUniversal('Chaos Daemons', {
          label: 'Daemonic Pact', pointsCap: size.id === 'incursion' ? 250 : size.id === 'onslaught' ? 750 : 500,
          godCounts: Object.fromEntries(PACT_GODS.map((god) => [god, { battleline: 0, other: 0 }]))
        });
      }
    }
    const copyIndices = buildEntryCopyIndexMap(army, catalogById);
    for (const pool of pools) {
      pool.points = 0;
      pool.used = {};
      pool.entries = [];
      for (const entry of army.entries || []) {
        const unit = catalogById.get(entry.unitId);
        if (!unit || !pool.matches(unit)) continue;
        const points = computeEntryPoints(entry, unit, codex, detachments,
          { copyIndex: copyIndices.get(entry.entryId), armyFaction: army.faction });
        pool.points += points;
        const words = new Set(unitKeywords(unit).map((word) => word.toUpperCase()));
        const slot = pool.slot?.(unit, words);
        pool.entries.push({ unit, entry, points, slot });
        if (slot) pool.used[slot] = (pool.used[slot] || 0) + 1;
        if (pool.godCounts) {
          for (const god of PACT_GODS.filter((name) => words.has(name.toUpperCase()))) {
            pool.godCounts[god][words.has('BATTLELINE') ? 'battleline' : 'other']++;
          }
        }
      }
    }
    return pools;
  }

  function getAlliedAllowance(pools, unit, points) {
    const notes = [];
    const blockers = [];
    for (const pool of pools) {
      if (!pool.matches(unit)) continue;
      if (pool.pointsCap != null) {
        const remaining = pool.pointsCap - pool.points;
        notes.push(remaining >= 0 ? `${pool.label}: ${remaining} of ${pool.pointsCap} allied pts left`
          : `${pool.label}: ${-remaining} allied pts over the ${pool.pointsCap} pt cap`);
        if (points > remaining) blockers.push(remaining >= 0 ? `Needs ${points} pts. ${remaining} allied pts left.`
          : `Remove ${points - remaining} allied pts before adding this unit.`);
      }
      const words = new Set(unitKeywords(unit).map((word) => word.toUpperCase()));
      const slot = pool.slot?.(unit, words);
      if (slot && Object.hasOwn(pool.caps, slot)) {
        const other = pool.exclusive && Object.keys(pool.used).find((key) => key !== slot && pool.used[key] > 0);
        if (other) blockers.push(`${pool.label}: ${slot} cannot be mixed with ${other}.`);
        else {
          const remaining = pool.caps[slot] - (pool.used[slot] || 0);
          notes.push(remaining >= 0 ? `${remaining}/${pool.caps[slot]} ${slot} slots left` : `${-remaining} ${slot} slots over the limit`);
          if (remaining <= 0) blockers.push(`No ${slot} slots left under ${pool.label}.`);
        }
      }
      if (pool.godCounts && !words.has('BATTLELINE')) {
        for (const god of PACT_GODS.filter((name) => words.has(name.toUpperCase()))) {
          const { battleline, other } = pool.godCounts[god];
          if (other >= battleline) blockers.push(`Add a ${god} Battleline ally before adding this unit.`);
          else notes.push(`${battleline - other} ${god} non-Battleline slots left`);
        }
      }
    }
    return { notes, blockers };
  }

  function alliedPoolSummary(pool) {
    return [
      ...(pool.pointsCap != null ? [`${pool.points}/${pool.pointsCap} pts`] : []),
      ...Object.entries(pool.caps).map(([slot, limit]) => `${pool.used[slot] || 0}/${limit} ${slot}`),
      ...Object.entries(pool.godCounts || {}).filter(([, count]) => count.battleline || count.other)
        .map(([god, count]) => `${count.other}/${count.battleline} ${god} non-Battleline`)
    ].join(' · ');
  }

  function alliedOverages(pools) {
    const overages = [];
    for (const pool of pools) {
      const add = (id, excess, reason) => {
        if (excess > 0) overages.push({ id: `${pool.key}:${id}`, key: pool.key, excess, reason });
      };
      if (pool.pointsCap != null) add('points', pool.points - pool.pointsCap, `${pool.label} would exceed its points cap.`);
      for (const [slot, cap] of Object.entries(pool.caps)) {
        add(slot, (pool.used[slot] || 0) - cap, `${pool.label} would exceed its ${slot} slots.`);
      }
      if (pool.exclusive) add('exclusive', Object.keys(pool.used).length - 1, `${pool.label} would mix incompatible slots.`);
      for (const [god, { battleline, other }] of Object.entries(pool.godCounts || {})) {
        add(god, other - battleline, `Daemonic Pact would need more ${god} Battleline allies.`);
      }
    }
    return overages;
  }

  function getEngine() {
    if (typeof window !== 'undefined' && window.W40K_ENGINE) return window.W40K_ENGINE;
    if (typeof require === 'function') {
      try { return require('../engine/dice-engine.js'); } catch { return null; }
    }
    return null;
  }

  function findLeaderRule(codex, unit) {
    const eng = getEngine();
    if (eng && eng.findLeaderRule) return eng.findLeaderRule(codex, unit);
    return null;
  }

  function canLeaderLeadUnit(codex, leader, bodyguard) {
    const eng = getEngine();
    if (eng && eng.canLeaderLeadUnit) return eng.canLeaderLeadUnit(codex, leader, bodyguard);
    return false;
  }

  function getDetachmentConflicts(detachments) {
    const conflicts = [];
    const tagToDet = new Map();
    for (const det of detachments) {
      for (const tag of det.exclusiveTags || []) {
        if (tagToDet.has(tag)) {
          conflicts.push(`Detachment conflict: "${det.name}" and "${tagToDet.get(tag)}" both carry the exclusive [${tag}] tag and cannot be taken together.`);
        } else {
          tagToDet.set(tag, det.name);
        }
      }
    }
    return conflicts;
  }

  function validateArmy(army, catalogById, codex) {
    const warnings = [];
    const sizeObj = BATTLE_SIZES.find((b) => b.id === army.battleSize) || BATTLE_SIZES[1];
    const dpBudget = getDetachmentBudget(army, codex);
    const selectedDets = dpBudget.selected;
    const issues = getDetachmentConflicts(selectedDets);
    const detachment = selectedDets[0] || null;
    const allEnhancements = getAllSelectedEnhancements(selectedDets);
    const validEnhIds = new Set(allEnhancements.map((e) => e.id));
    const maxEnh = sizeObj.enhLimit || 3;
    const isHoundpack = hasHoundpackLance(selectedDets);
    const activeAlliedRules = getActiveAlliedRules(selectedDets);

    let totalPts = 0;
    let warlordCount = 0;
    let enhCount = 0;
    let warDogCount = 0;
    let warDogEnhCount = 0;
    let alliedPtsTotal = 0;
    let alliedPtsCap = 0;
    let alliedLabel = '';
    const seenEnh = new Set();
    const copyCounts = new Map();
    const copyGroupRep = new Map();

    // 2. Check Space Marine Chapter Restrictions (cannot mix units from 2 different Chapters unless Deathwatch Support ally exception applies!)
    const foundChapters = new Set();

    for (const entry of (army.entries || [])) {
      const unit = catalogById.get(entry.unitId);
      if (!unit) continue;
      const copyKey = getUnitCopyKey(unit);
      const curCopies = (copyCounts.get(copyKey) || 0) + 1;
      copyCounts.set(copyKey, curCopies);
      if (unit.ruleOfThreeGroup && !copyGroupRep.has(copyKey)) copyGroupRep.set(copyKey, unit);

      const entryPts = computeEntryPoints(entry, unit, codex, selectedDets, { copyIndex: curCopies, armyFaction: army.faction });
      totalPts += entryPts;
      if (entry.isWarlord) warlordCount++;
      if (entry.isWarlord && classifyUnitRole(unit) !== 'character' && !(isHoundpack && isUnitWarDog(unit))) {
        issues.push(`${unit.name} is no longer eligible to be your Warlord.`);
      }
      if (isUnitWarDog(unit)) warDogCount++;

      const unitChap = getUnitChapterKey(unit);
      if (unitChap && !isDeathwatchSupportAlly(unit, activeAlliedRules)) {
        foundChapters.add(unitChap);
      }
      const detachmentIssue = getUnitDetachmentIssue(unit, army.faction, selectedDets, activeAlliedRules);
      if (detachmentIssue && !issues.includes(detachmentIssue)) issues.push(detachmentIssue);

      if (entry.enhancementId) {
        enhCount++;
        const enhObj = allEnhancements.find((x) => x.id === entry.enhancementId) || null;
        if (seenEnh.has(entry.enhancementId)) {
          issues.push('Duplicate Enhancement equipped (each Enhancement can only be taken once).');
        }
        seenEnh.add(entry.enhancementId);
        if (selectedDets.length && !validEnhIds.has(entry.enhancementId)) {
          issues.push(`${unit.name} has an Enhancement not belonging to your active Detachment(s).`);
        } else if (enhObj) {
          const eng = getEngine();
          const houndpackWarDogBypass = isHoundpack && isUnitWarDog(unit);
          if (houndpackWarDogBypass) {
            warDogEnhCount++;
          } else if (eng && eng.canUnitTakeEnhancement) {
            const check = eng.canUnitTakeEnhancement(unit, enhObj, codex);
            if (!check.eligible) {
              issues.push(`${unit.name} cannot take "${enhObj.name}": ${check.reason}`);
            }
          } else {
            if (isEpicHero(unit)) issues.push(`${unit.name} is an Epic Hero and cannot take Enhancements.`);
            if (classifyUnitRole(unit) !== 'character') issues.push(`${unit.name} is not a Character and cannot take Enhancements.`);
          }
        } else if (!(isHoundpack && isUnitWarDog(unit))) {
          if (isEpicHero(unit)) issues.push(`${unit.name} is an Epic Hero and cannot take Enhancements.`);
          if (classifyUnitRole(unit) !== 'character') issues.push(`${unit.name} is not a Character and cannot take Enhancements.`);
        }
      }

      // Official 11th Ed Wargear Legality validation for customized unit loadouts!
      if (hasCustomWargearChoices(entry.wargearChoices)) {
        const cfg = buildConfiguredUnitForEntry(entry, unit, codex);
        if (!cfg.validation.valid) {
          for (const iss of cfg.validation.issues.slice(0, 2)) {
            const msg = iss.message || String(iss);
            issues.push(msg.startsWith(unit.name) ? msg : `${unit.name}: ${msg}`);
          }
        }
      }
    }

    // Validate Space Marine Chapter Mixing & Detachment Chapter Locks
    if (foundChapters.size > 1) {
      const chList = Array.from(foundChapters).join(' + ');
      issues.push(`Chapter restriction: Cannot mix Space Marine Chapter units (${chList}) in the same army.`);
    }

    // Validate Houndpack Lance special War Dog rules (min 3 War Dogs, max 3 War Dog Character Enhancement bearers)
    if (isHoundpack && (army.entries || []).length > 0) {
      if (warDogCount < 3) {
        issues.push(`Houndpack Lance requires at least 3 War Dog units in your army (currently ${warDogCount}/3).`);
      }
      if (warDogEnhCount > 3) {
        issues.push(`Houndpack Lance allows at most 3 War Dog units to become Characters and bear Enhancements (${warDogEnhCount}/3).`);
      }
    }

    // Validate Special Detachment Mustering Rules (Devoted of Ynnead Warlord, Shadow Legion banned units)
    for (const det of selectedDets) {
      const sm = det.specialMustering;
      if (!sm || !(army.entries || []).length) continue;
      if (Array.isArray(sm.requireOneOfWarlord) && sm.requireOneOfWarlord.length) {
        const wlUnit = getArmyWarlordUnit(army, catalogById);
        const wlOk = wlUnit && sm.requireOneOfWarlord.some((nm) => nm.toLowerCase() === (wlUnit.name || '').toLowerCase());
        if (!wlOk) {
          issues.push(`${det.name}: Your Warlord must be ${sm.requireOneOfWarlord.join(' or ')}.`);
        }
      }
    }

    const allyPools = buildAlliedPools(army, catalogById, codex, selectedDets);
    const universalAlliesSummary = [];
    for (const pool of allyPools) {
      for (const { entry, unit } of pool.entries) {
        if (pool.forbidWarlord && entry.isWarlord) {
          issues.push(`${pool.label}: Allied unit "${unit.name}" cannot be selected as your Warlord.`);
        }
      }
      if (pool.pointsCap != null && pool.detachment) {
        alliedPtsTotal += pool.points;
        alliedPtsCap = Math.max(alliedPtsCap, pool.pointsCap);
        alliedLabel = pool.label;
      }
      if (pool.points > pool.pointsCap && pool.pointsCap != null) {
        issues.push(`${pool.label} points cap exceeded (${pool.points} / ${pool.pointsCap} pts max for ${sizeObj.label}).`);
      }
      for (const [slot, cap] of Object.entries(pool.caps)) {
        if ((pool.used[slot] || 0) > cap) {
          const subject = pool.detachment === 'Deathwatch Support' ? `allied Deathwatch ${slot}` : slot;
          issues.push(`${pool.detachment || pool.label}: At most ${cap} ${subject} unit allowed (${pool.used[slot]}/${cap}).`);
        }
      }
      if (pool.exclusive && Object.keys(pool.used).length > 1) {
        issues.push(`${pool.label}: Cannot mix ${Object.keys(pool.used).join(' and ')} units.`);
      }
      for (const [god, { battleline, other }] of Object.entries(pool.godCounts || {})) {
        if (other > battleline) issues.push(`Daemonic Pact needs at least ${other} ${god} Battleline ${other === 1 ? 'ally' : 'allies'} (${battleline} in roster).`);
      }
      if (!pool.detachment && pool.entries.length) {
        universalAlliesSummary.push(`🤝 ${pool.label}: ${alliedPoolSummary(pool)}`);
      }
    }

    for (const [uid, cnt] of copyCounts.entries()) {
      const unit = copyGroupRep.get(uid) || catalogById.get(uid);
      if (!unit) continue;
      const copyInfo = getUnitMaxCopies(unit, army, codex, catalogById, selectedDets);
      const dispName = unit.ruleOfThreeGroup || unit.name;
      if (isEpicHero(unit) && cnt > 1) {
        issues.push(`Epic Hero "${dispName}" may only be included once (${cnt} in roster).`);
      } else if (copyInfo.max === 6) {
        if (cnt > 6) {
          const viaTxt = copyInfo.grant && copyInfo.grant.active ? ` (${copyInfo.grant.detachmentName} Battleline)` : '';
          issues.push(`"${unit.name}" exceeds the max 6 Battleline/Transport limit${viaTxt} (${cnt}/6).`);
        }
      } else if (cnt > 3) {
        const condHint = copyInfo.grant && copyInfo.grant.conditional && !copyInfo.grant.conditionMet
          ? ` — assign a ${(copyInfo.grant.requiresWarlordKeywords || []).join(' ')} Warlord (${copyInfo.grant.detachmentName}) to unlock Battleline (max 6).`
          : '';
        issues.push(`"${unit.name}" exceeds the Rule of 3 limit (${cnt}/3)${condHint}`);
      }
    }

    if (dpBudget.overBudget) {
      issues.push(`Detachment Points exceeded (${dpBudget.usedDp} / ${dpBudget.dpLimit} DP for ${sizeObj.label}) — remove a Detachment or choose a larger Battle Size.`);
    }
    if (totalPts > sizeObj.limit) {
      issues.push(`Over Battle Size limit by ${totalPts - sizeObj.limit} pts (${totalPts} / ${sizeObj.limit} pts).`);
    }
    if (enhCount > maxEnh) {
      issues.push(`Too many Enhancements equipped (${enhCount} / ${maxEnh} max per army).`);
    }
    if ((army.entries || []).length > 0 && warlordCount === 0) {
      issues.push('No Warlord selected — assign a Character as your Warlord (👑).');
    } else if (warlordCount > 1) {
      issues.push(`Only 1 Warlord allowed (${warlordCount} currently marked).`);
    }

    // Official 40K rule polish: Sir Hekhtur (0 pts) is Canis Rex's disembarkation pilot and cannot be fielded without Canis Rex
    const entryUnits = (army.entries || []).map((e) => catalogById.get(e.unitId)).filter(Boolean);
    const hasSirHekhtur = entryUnits.some((u) => /\bsir\s+hekhtur\b/i.test(u.name || ''));
    const hasCanisRex = entryUnits.some((u) => /\bcanis\s+rex\b/i.test(u.name || ''));
    if (hasSirHekhtur && !hasCanisRex) {
      issues.push('Sir Hekhtur (0 pts) is Canis Rex\'s pilot — include Canis Rex in your army to field him.');
    }

    // Validate Attached Leaders (Official 11th Ed: 1 Leader per Bodyguard unless Co-Leader rule applies)
    const entryById = new Map((army.entries || []).map((e) => [e.entryId, e]));
    const leadersByBody = new Map();
    for (const e of (army.entries || [])) {
      if (!e.attachedToEntryId) continue;
      const bg = entryById.get(e.attachedToEntryId);
      const uLdr = catalogById.get(e.unitId);
      const uBg = bg && catalogById.get(bg.unitId);
      if (!bg || !uBg) {
        issues.push(`${uLdr ? uLdr.name : 'Leader'} is attached to a missing Bodyguard unit.`);
        continue;
      }
      if (!leadersByBody.has(bg.entryId)) leadersByBody.set(bg.entryId, []);
      leadersByBody.get(bg.entryId).push({ entry: e, unit: uLdr, rule: findLeaderRule(codex, uLdr) });
    }
    for (const [bgId, list] of leadersByBody.entries()) {
      const bg = entryById.get(bgId);
      const uBg = bg && catalogById.get(bg.unitId);
      const primaryCount = list.filter((x) => !(x.rule && (x.rule.isSupport || x.rule.canCoLead || x.rule.role === 'support'))).length;
      const supportCount = list.length - primaryCount;
      if (list.length > 2) {
        issues.push(`${uBg ? uBg.name : 'Unit'} has ${list.length} characters attached (11th Ed max: 1 👑 Leader + 1 ✚ Support).`);
      } else if (list.length === 2 && primaryCount > 1) {
        issues.push(`${uBg ? uBg.name : 'Unit'} has 2 Primary Leaders attached — 11th Ed (Rule 24.34) allows max 1 👑 Leader + 1 ✚ Support (e.g. Apothecary, Lieutenant, Painboy).`);
      } else if (list.length === 2 && supportCount > 1 && !list.every((x) => x.rule && x.rule.footer && /even if/i.test(x.rule.footer))) {
        issues.push(`${uBg ? uBg.name : 'Unit'} has 2 Support characters attached — 11th Ed (Rule 24.34) allows max 1 👑 Leader + 1 ✚ Support per squad.`);
      }
    }

    // Validate Embarked Transport Passengers & Firing Deck Capacity!
    const engTr = getEngine();
    if (engTr && engTr.getTransportProfile && engTr.canUnitEmbarkInTransport) {
      const embarkedByTr = new Map();
      for (const e of (army.entries || [])) {
        if (!e.embarkedInEntryId) continue;
        const trE = entryById.get(e.embarkedInEntryId);
        const uPass = catalogById.get(e.unitId);
        const uTr = trE && catalogById.get(trE.unitId);
        if (!trE || !uTr || !uPass) {
          issues.push(`${uPass ? uPass.name : 'Unit'} is embarked in a missing Transport.`);
          continue;
        }
        const chk = engTr.canUnitEmbarkInTransport(uTr, uPass, codex);
        if (!chk.eligible) {
          issues.push(`${uPass.name} cannot embark inside ${uTr.name}: ${chk.reason}`);
        }
        const sp = (Number(e.models) || 1) * chk.spacesPerModel;
        embarkedByTr.set(trE.entryId, (embarkedByTr.get(trE.entryId) || 0) + sp);
      }
      for (const [trId, usedSp] of embarkedByTr.entries()) {
        const trE = entryById.get(trId);
        const uTr = trE && catalogById.get(trE.unitId);
        const prof = uTr && engTr.getTransportProfile(codex, uTr);
        if (prof && prof.cap > 0 && usedSp > prof.cap) {
          issues.push(`${uTr.name} Transport Capacity exceeded (${usedSp} / ${prof.cap} spaces) — disembark a unit or reduce squad size.`);
        }
      }
    }

    // Warhammer Legends friendly advisory (legal in casual & Crusade games; check TO rules for GT Matched Play)
    const legendsUnits = (army.entries || []).map((e) => catalogById.get(e.unitId)).filter((u) => u && u.isLegends);
    if (legendsUnits.length > 0) {
      warnings.push(`📜 Includes ${legendsUnits.length} Warhammer Legends unit${legendsUnits.length > 1 ? 's' : ''} (${Array.from(new Set(legendsUnits.map((u) => u.name))).slice(0, 3).join(', ')}${legendsUnits.length > 3 ? '…' : ''}) — legal in casual & Crusade games; check TO rules for GT Matched Play.`);
    }

    // 11th Ed Core Rules Reminder: Dedicated Transports start destroyed unless at least 1 unit begins embarked inside!
    const embarkedTrIds = new Set((army.entries || []).map((e) => e.embarkedInEntryId).filter(Boolean));
    for (const e of (army.entries || [])) {
      const u = catalogById.get(e.unitId);
      if (u && classifyUnitRole(u) === 'transport' && !embarkedTrIds.has(e.entryId)) {
        warnings.push(`Dedicated Transport "${u.name}" has no embarked unit yet — in 11th Ed Core Rules, an empty Dedicated Transport starts destroyed unless a unit begins embarked inside it.`);
      }
    }

    return {
      totalPts,
      limit: sizeObj.limit,
      sizeLabel: sizeObj.label,
      detachment,
      detachments: selectedDets,
      usedDp: dpBudget.usedDp,
      dpLimit: dpBudget.dpLimit,
      remainingDp: dpBudget.remainingDp,
      dpOverBudget: dpBudget.overBudget,
      isLoneIncursionException: dpBudget.isLoneIncursionException,
      enhCount,
      maxEnh,
      warlordCount,
      alliedPtsTotal,
      alliedPtsCap,
      alliedLabel,
      allyPools,
      universalAlliesSummary,
      issues,
      warnings,
      valid: issues.length === 0 && (army.entries || []).length > 0
    };
  }

  function classifyTurnClass(turnStr) {
    const t = String(turnStr || '').toLowerCase();
    if (t.includes('opponent')) return 'turn-opponent';
    if (t.includes('your')) return 'turn-yours';
    return 'turn-either';
  }

  function matchPhaseFilter(phaseStr, filterKey) {
    if (!filterKey || filterKey === 'all') return true;
    const p = String(phaseStr || '').toLowerCase();
    if (filterKey === 'any') return p.includes('any');
    return p.includes(filterKey);
  }

  function matchTurnFilter(turnStr, filterKey) {
    if (!filterKey || filterKey === 'all') return true;
    const cls = classifyTurnClass(turnStr);
    return cls === filterKey;
  }

  function formatArmyExportText(army, catalogById, codex) {
    const v = validateArmy(army, catalogById, codex);
    const detLine = v.detachments.length
      ? v.detachments.map((d) => `${d.name} (${getDetachmentDp(d)} DP)`).join(' + ')
      : 'No Detachment';
    const allEnh = getAllSelectedEnhancements(v.detachments);
    const lines = [
      `${army.name || 'Untitled Army'} (${v.totalPts} Points)`,
      `${army.faction}`,
      `${detLine}`,
      `${v.sizeLabel} (${v.limit} Points · ${v.usedDp}/${v.dpLimit} DP)`,
      ''
    ];
    const sections = [
      { key: 'character', title: 'CHARACTERS' },
      { key: 'battleline', title: 'BATTLELINE' },
      { key: 'transport', title: 'DEDICATED TRANSPORTS' },
      { key: 'other', title: 'OTHER DATASHEETS' }
    ];
    const exportCopyIdxMap = buildEntryCopyIndexMap(army, catalogById);
    for (const sec of sections) {
      const items = (army.entries || []).filter((e) => {
        const u = catalogById.get(e.unitId);
        return u && classifyEffectiveUnitRole(u, army, codex, catalogById, v.detachments) === sec.key;
      });
      if (!items.length) continue;
      lines.push(sec.title);
      lines.push('');
      for (const e of items) {
        const u = catalogById.get(e.unitId);
        const pInfo = computeEntryPricingDetails(e, u, codex, v.detachments, { copyIndex: exportCopyIdxMap.get(e.entryId) || 1, armyFaction: army.faction });
        const pts = pInfo.pts;
        const ptsNote = pInfo.progressiveDelta > 0
          ? ` [${pInfo.progressiveLabel} +${pInfo.progressiveDelta} pts]`
          : (pInfo.isAlliedPrice ? ` [Allied MFM ${pInfo.alliedDelta > 0 ? '+' : ''}${pInfo.alliedDelta} pts]` : '');
        lines.push(`${u.name} (${pts} Points)${ptsNote}`);
        lines.push(`  • ${e.models} model${e.models > 1 ? 's' : ''}`);
        if (e.isWarlord) lines.push('  • Warlord');
        if (e.enhancementId) {
          const en = allEnh.find((x) => x.id === e.enhancementId);
          if (en) lines.push(`  • Enhancement: ${en.name} (+${en.pts} pts)`);
        }
        if (hasCustomWargearChoices(e.wargearChoices)) {
          const cfg = buildConfiguredUnitForEntry(e, u, codex);
          const actW = (cfg.unit.weapons || []).filter((w) => w.active && w.count > 0);
          if (actW.length) {
            lines.push(`  • Wargear: ${actW.map((w) => `${w.count}× ${w.name}`).join(', ')}${cfg.nonWeaponWargear.length ? ', ' + cfg.nonWeaponWargear.map((x) => `${x.count}× ${x.name}`).join(', ') : ''}${cfg.wargearPts ? ` (+${cfg.wargearPts} pts)` : ''}`);
          }
        }
        if (e.attachedToEntryId) {
          const bgE = (army.entries || []).find((x) => x.entryId === e.attachedToEntryId);
          const bgU = bgE && catalogById.get(bgE.unitId);
          if (bgU) lines.push(`  • Attached Leader → Leading ${bgU.name}`);
        }
        if (e.embarkedInEntryId) {
          const trE = (army.entries || []).find((x) => x.entryId === e.embarkedInEntryId);
          const trU = trE && catalogById.get(trE.unitId);
          if (trU) lines.push(`  • Embarked inside → ${trU.name}`);
        }
        lines.push('');
      }
    }
    const P = (typeof window !== 'undefined' && window.W40K_PRICES) ? window.W40K_PRICES : null;
    if (P && (army.entries || []).length) {
      const cost = P.computeArmyCost(army.entries, catalogById);
      if (cost.pricedUnits > 0) {
        lines.push(`ESTIMATED BUY COST (ThriftHammer): ${P.formatUsd(cost.totalBest)} (GW MSRP ${P.formatUsd(cost.totalMsrp)} · Save ${P.formatUsd(cost.totalSavings)} / ${cost.avgPctOff}% · ${cost.totalBoxes} kits)`);
      }
    }
    return lines.join('\n').trim();
  }

  /**
   * Format an army in official Best Coast Pairings (BCP) / WTC Tournament Submission Format
   * with exact 11th Ed GW MFM v1.7 progressive & allied pricing, DP budget, Warlord & Enhancements summary.
   */
  function formatArmyExportBcpWtc(army, catalogById, codex) {
    const v = validateArmy(army, catalogById, codex);
    const detLine = v.detachments.length
      ? v.detachments.map((d) => `${d.name} (${getDetachmentDp(d)} DP)`).join(' + ')
      : 'No Detachment';
    const allEnh = getAllSelectedEnhancements(v.detachments);
    const entries = army.entries || [];
    const copyIdxMap = buildEntryCopyIndexMap(army, catalogById);

    const warlordEntry = entries.find((e) => e.isWarlord);
    const warlordUnit = warlordEntry && catalogById.get(warlordEntry.unitId);
    const enhList = entries
      .filter((e) => e.enhancementId)
      .map((e) => {
        const en = allEnh.find((x) => x.id === e.enhancementId);
        const u = catalogById.get(e.unitId);
        return en ? `${en.name} (${en.pts} pts${u ? ` on ${u.name}` : ''})` : null;
      })
      .filter(Boolean);

    const allyFactions = [...new Set(
      entries
        .map((e) => catalogById.get(e.unitId))
        .filter((u) => u && u.faction !== army.faction && !(SM_CHAPTERS.has(army.faction) && u.faction === 'Space Marines'))
        .map((u) => u.faction)
    )];

    const lines = [
      '+++++++++++++++++++++++++++++++++++++++++++++++',
      `+ LIST NAME: ${army.name || 'Untitled Army'}`,
      `+ FACTION KEYWORD: ${army.faction}${allyFactions.length ? ` (Allies: ${allyFactions.join(', ')})` : ''}`,
      `+ DETACHMENT: ${detLine} [${v.usedDp}/${v.dpLimit} DP]`,
      `+ TOTAL ARMY POINTS: ${v.totalPts}pts / ${v.limit}pts (${v.sizeLabel})`,
      `+ WARLORD: ${warlordUnit ? warlordUnit.name : 'Unassigned'}`,
      `+ ENHANCEMENTS: ${enhList.length ? enhList.join(', ') : 'None'}`,
      `+ NUMBER OF UNITS: ${entries.length}`,
      '+++++++++++++++++++++++++++++++++++++++++++++++',
      ''
    ];

    const isAlliedUnit = (u) => u && u.faction !== army.faction && !(SM_CHAPTERS.has(army.faction) && u.faction === 'Space Marines');
    const sections = [
      { key: 'character', title: 'CHAR1: CHARACTERS', filter: (u) => !isAlliedUnit(u) && classifyEffectiveUnitRole(u, army, codex, catalogById, v.detachments) === 'character' },
      { key: 'battleline', title: 'BATTLELINE', filter: (u) => !isAlliedUnit(u) && classifyEffectiveUnitRole(u, army, codex, catalogById, v.detachments) === 'battleline' },
      { key: 'transport', title: 'DEDICATED TRANSPORTS', filter: (u) => !isAlliedUnit(u) && classifyEffectiveUnitRole(u, army, codex, catalogById, v.detachments) === 'transport' },
      { key: 'other', title: 'OTHER DATASHEETS', filter: (u) => !isAlliedUnit(u) && classifyEffectiveUnitRole(u, army, codex, catalogById, v.detachments) === 'other' },
      { key: 'allied', title: 'ALLIED UNITS', filter: (u) => isAlliedUnit(u) }
    ];

    for (const sec of sections) {
      const items = entries.filter((e) => {
        const u = catalogById.get(e.unitId);
        return u && sec.filter(u);
      });
      if (!items.length) continue;
      lines.push(sec.title);
      lines.push('');
      for (const e of items) {
        const u = catalogById.get(e.unitId);
        const pInfo = computeEntryPricingDetails(e, u, codex, v.detachments, { copyIndex: copyIdxMap.get(e.entryId) || 1, armyFaction: army.faction });
        const modelStr = e.models > 1 ? `${e.models}x ` : '1x ';
        const wlTag = e.isWarlord ? ', Warlord' : '';
        lines.push(`${modelStr}${u.name} (${pInfo.pts} pts)${wlTag}`);
        if (e.enhancementId) {
          const en = allEnh.find((x) => x.id === e.enhancementId);
          if (en) lines.push(`  • Enhancement: ${en.name} (+${en.pts} pts)`);
        }
        const cfg = buildConfiguredUnitForEntry(e, u, codex);
        const actW = (cfg.unit.weapons || []).filter((w) => w.active && w.count > 0);
        if (actW.length) {
          lines.push(`  • Loadout: ${actW.map((w) => `${w.count}x ${w.name}`).join(', ')}`);
        }
        if (e.attachedToEntryId) {
          const bgE = entries.find((x) => x.entryId === e.attachedToEntryId);
          const bgU = bgE && catalogById.get(bgE.unitId);
          if (bgU) lines.push(`  • Leading: ${bgU.name}`);
        }
        if (e.embarkedInEntryId) {
          const trE = entries.find((x) => x.entryId === e.embarkedInEntryId);
          const trU = trE && catalogById.get(trE.unitId);
          if (trU) lines.push(`  • Embarked inside: ${trU.name}`);
        }
      }
      lines.push('');
    }
    return lines.join('\n').trim();
  }

  function buildPrintableArmySheetHTML(army, catalogById, codex) {
    const v = validateArmy(army, catalogById, codex);
    const allEnh = getAllSelectedEnhancements(v.detachments);
    const detLine = v.detachments.length
      ? v.detachments.map((d) => `${d.name} (${getDetachmentDp(d)} DP)`).join(' + ')
      : 'No Detachment';
    const armyRules = (codex && codex.ARMY_RULES && codex.ARMY_RULES[army.faction]) || [];
    const P = (typeof window !== 'undefined' && window.W40K_PRICES) ? window.W40K_PRICES : null;
    const cost = (P && (army.entries || []).length) ? P.computeArmyCost(army.entries, catalogById) : null;
    const sections = [
      { key: 'character', title: 'CHARACTERS' },
      { key: 'battleline', title: 'BATTLELINE' },
      { key: 'transport', title: 'DEDICATED TRANSPORTS' },
      { key: 'other', title: 'OTHER DATASHEETS' }
    ];

    const printCopyIdxMap = buildEntryCopyIndexMap(army, catalogById);
    const unitsHtml = sections.map((sec) => {
      const items = (army.entries || []).filter((e) => {
        const u = catalogById.get(e.unitId);
        return u && classifyEffectiveUnitRole(u, army, codex, catalogById, v.detachments) === sec.key;
      });
      if (!items.length) return '';
      const cards = items.map((e) => {
        const u = catalogById.get(e.unitId);
        const cfg = buildConfiguredUnitForEntry(e, u, codex);
        const du = cfg.unit || u;
        const pInfo = computeEntryPricingDetails(e, u, codex, v.detachments, { copyIndex: printCopyIdxMap.get(e.entryId) || 1, armyFaction: army.faction });
        const pts = pInfo.pts;
        const enh = e.enhancementId ? allEnh.find((x) => x.id === e.enhancementId) : null;
        const bgE = e.attachedToEntryId ? (army.entries || []).find((x) => x.entryId === e.attachedToEntryId) : null;
        const bgU = bgE && catalogById.get(bgE.unitId);
        const trE = e.embarkedInEntryId ? (army.entries || []).find((x) => x.entryId === e.embarkedInEntryId) : null;
        const trU = trE && catalogById.get(trE.unitId);
        const actWeapons = (du.weapons || []).filter((w) => w.active && w.count > 0);
        const st = du.stats || {};
        const coreAbs = (du.coreAbilities || []).map((a) => (typeof a === 'string' ? a : (a.name || ''))).filter(Boolean);
        return `
          <div class="ps-unit">
            <div class="ps-unit-head">
              <div>
                <strong>${esc(u.name)}</strong>
                <span class="ps-unit-meta">(${e.models} model${e.models > 1 ? 's' : ''}${u.faction !== army.faction ? ` · ${esc(u.faction)}` : ''})</span>
                ${e.isWarlord ? '<span class="ps-tag">WARLORD</span>' : ''}
                ${pInfo.progressiveDelta > 0 ? `<span class="ps-tag">${esc(pInfo.progressiveLabel)} (+${pInfo.progressiveDelta} pts)</span>` : ''}
                ${pInfo.isAlliedPrice ? `<span class="ps-tag">Allied MFM (${pInfo.alliedDelta > 0 ? '+' : ''}${pInfo.alliedDelta} pts)</span>` : ''}
                ${enh ? `<span class="ps-tag">★ ${esc(enh.name)} (+${enh.pts} pts)</span>` : ''}
                ${bgU ? `<span class="ps-tag">Leading: ${esc(bgU.name)}</span>` : ''}
                ${trU ? `<span class="ps-tag">Embarked in: ${esc(trU.name)}</span>` : ''}
              </div>
              <strong class="ps-pts">${pts} PTS</strong>
            </div>
            <div class="ps-stats">
              <span><b>M</b> ${esc(st.M || '6"')}</span>
              <span><b>T</b> ${st.T || 4}</span>
              <span><b>Sv</b> ${st.Sv || 3}+</span>
              ${st.Inv ? `<span><b>Inv</b> ${st.Inv}++</span>` : ''}
              <span><b>W</b> ${st.W || 1}</span>
              <span><b>Ld</b> ${esc(st.Ld || '6+')}</span>
              <span><b>OC</b> ${st.OC != null ? st.OC : 1}</span>
              ${coreAbs.length ? `<span class="ps-core"><b>Core:</b> ${esc(coreAbs.join(', '))}</span>` : ''}
            </div>
            ${enh && (enh.description || enh.summary) ? `<div class="ps-enh-note"><strong>★ ${esc(enh.name)}:</strong> ${esc(enh.description || enh.summary)}</div>` : ''}
            ${actWeapons.length ? `
              <table class="ps-wtable">
                <thead><tr><th>Weapon</th><th>Qty</th><th>Range</th><th>A</th><th>BS/WS</th><th>S</th><th>AP</th><th>D</th><th>Abilities</th></tr></thead>
                <tbody>
                  ${actWeapons.map((w) => `
                    <tr>
                      <td>${esc(w.name)}</td>
                      <td>${w.count}×</td>
                      <td>${esc(w.range || (w.phase === 'fighting' ? 'Melee' : '24"'))}</td>
                      <td>${esc(String(w.A))}</td>
                      <td>${w.skill ? `${w.skill}+` : 'N/A'}</td>
                      <td>${w.S}</td>
                      <td>${w.AP}</td>
                      <td>${esc(String(w.D))}</td>
                      <td>${esc((w.abilities || []).map((a) => a.value ? `${a.id} ${a.value}` : (a.keyword ? `${a.id} ${a.keyword}` : a.id)).join(', ') || '—')}</td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            ` : ''}
            ${cfg.nonWeaponWargear && cfg.nonWeaponWargear.length ? `<div class="ps-wg-extra"><strong>Additional Wargear:</strong> ${cfg.nonWeaponWargear.map((x) => `${x.count}× ${esc(x.name)}`).join(', ')}</div>` : ''}
          </div>
        `;
      }).join('');
      return `<section class="ps-section"><h3 class="ps-sec-title">${esc(sec.title)}</h3>${cards}</section>`;
    }).join('');

    const detRulesHtml = v.detachments.map((d) => `
      <div class="ps-det-rule">
        <strong>${esc(d.name)} (${getDetachmentDp(d)} DP)${d.forceDisposition ? ` · ${esc(d.forceDisposition)}` : ''}</strong>
        ${(d.rules || []).map((r) => `<div><b>${esc(r.name)}:</b> ${esc(r.description || '')}</div>`).join('')}
      </div>
    `).join('');

    const detStrats = v.detachments.flatMap((d) => (d.stratagems || []).map((s) => ({ ...s, detName: d.name })));
    const stratsHtml = detStrats.length ? `
      <section class="ps-section ps-strats">
        <h3 class="ps-sec-title">ACTIVE DETACHMENT STRATAGEMS CHEAT SHEET (${detStrats.length})</h3>
        <div class="ps-strat-grid">
          ${detStrats.map((s) => `
            <div class="ps-strat-item">
              <div class="ps-strat-top"><strong>${esc(s.name)}</strong> <span>${s.cp} CP · ${esc(s.phase || 'Any')} · ${esc(s.turn || 'Either')}</span></div>
              <div class="ps-strat-txt">${s.when ? `<b>When:</b> ${esc(s.when)} ` : ''}${s.effect ? `<b>Effect:</b> ${esc(s.effect)}` : ''}</div>
            </div>
          `).join('')}
        </div>
      </section>
    ` : '';

    return `
      <div class="ps-page">
        <header class="ps-header">
          <div>
            <h1 class="ps-title">${esc(army.name || 'Untitled Army')}</h1>
            <div class="ps-sub">${esc(army.faction)} · ${esc(detLine)} · ${esc(v.sizeLabel)} (${v.usedDp}/${v.dpLimit} DP)</div>
          </div>
          <div class="ps-header-right">
            <div class="ps-total-pts">${v.totalPts.toLocaleString()} / ${v.limit.toLocaleString()} PTS</div>
            <div class="ps-status">${v.valid ? '✓ Valid 11th Ed Muster' : `⚠ ${v.issues.length} Muster Issue(s)`}${cost && cost.pricedUnits > 0 ? ` · Est. Buy: ${P.formatUsd(cost.totalBest)}` : ''}</div>
          </div>
        </header>
        ${armyRules.length ? `<div class="ps-army-rules"><strong>Army Rule:</strong> ${armyRules.map((r) => `<b>${esc(r.name)}</b>`).join(' · ')}</div>` : ''}
        ${detRulesHtml ? `<div class="ps-det-rules">${detRulesHtml}</div>` : ''}
        ${unitsHtml}
        ${stratsHtml}
        <footer class="ps-foot">Generated by 40K Visual Dice Arena &amp; Battle Forge (11th Edition) · Printed ${new Date().toLocaleDateString()}</footer>
      </div>
    `;
  }

  /**
   * Builds crisp 2×2 print-ready Physical Unit Datasheet Cards (PDF / Home Printer with Cut-Lines)
   * reflecting the army's exact Battle Forge custom wargear, attached Leaders, Enhancements & MFM v1.7 pts!
   */
  function buildPrintableDatasheetCardsHTML(army, catalogById, codex, opts) {
    const o = opts || {};
    const inkSaver = Boolean(o.inkSaver);
    const v = validateArmy(army, catalogById, codex);
    const allEnh = getAllSelectedEnhancements(v.detachments);
    const copyIdxMap = buildEntryCopyIndexMap(army, catalogById);
    const M = (typeof window !== 'undefined' && window.W40K_MODELS) ? window.W40K_MODELS : null;
    const D = (typeof window !== 'undefined' && window.W40K_DATASHEETS) ? window.W40K_DATASHEETS : null;

    const getFacCol = (fac) => (D && D.FACTION_META && D.FACTION_META[fac] && D.FACTION_META[fac].color) || '#b45309';
    const getSpriteSrc = (u) => {
      if (!u) return '';
      if (u.customPhotoUrl) return u.customPhotoUrl;
      if (M && typeof M.getSpriteUrl === 'function') return M.getSpriteUrl(u.modelKey) || '';
      return '';
    };

    const truncClean = (txt, maxLen) => {
      const s = String(txt || '').replace(/\s+/g, ' ').trim();
      if (s.length <= maxLen) return s;
      const cut = s.slice(0, maxLen);
      const sp = cut.lastIndexOf(' ');
      return `${(sp > maxLen * 0.65 ? cut.slice(0, sp) : cut).replace(/[.,;:\-–—]+$/, '')}…`;
    };

    const fmtAbList = (abs) => (abs || []).map((a) => {
      if (!a) return '';
      if (a.value != null && a.keyword) return `[${a.id}-${a.keyword} ${a.value}+]`;
      if (a.value != null) return `[${a.id} ${a.value}]`;
      if (a.keyword) return `[${a.id} ${a.keyword}]`;
      return `[${a.id}]`;
    }).filter(Boolean).join(' ');

    const cardsHtml = (army.entries || []).map((e) => {
      const u = catalogById.get(e.unitId);
      if (!u) return '';
      const cfg = buildConfiguredUnitForEntry(e, u, codex);
      const du = cfg.unit || u;
      const pInfo = computeEntryPricingDetails(e, u, codex, v.detachments, { copyIndex: copyIdxMap.get(e.entryId) || 1, armyFaction: army.faction });
      const enh = e.enhancementId ? allEnh.find((x) => x.id === e.enhancementId) : null;
      const bgE = e.attachedToEntryId ? (army.entries || []).find((x) => x.entryId === e.attachedToEntryId) : null;
      const bgU = bgE && catalogById.get(bgE.unitId);
      const attachedLeaders = (army.entries || [])
        .filter((x) => x.attachedToEntryId === e.entryId)
        .map((x) => catalogById.get(x.unitId))
        .filter(Boolean);
      const trE = e.embarkedInEntryId ? (army.entries || []).find((x) => x.entryId === e.embarkedInEntryId) : null;
      const trU = trE && catalogById.get(trE.unitId);

      const st = du.stats || {};
      const spr = getSpriteSrc(du);
      const facCol = getFacCol(u.faction);
      const rangedW = (du.weapons || []).filter((w) => w.active && w.count > 0 && w.phase === 'shooting');
      const meleeW = (du.weapons || []).filter((w) => w.active && w.count > 0 && w.phase === 'fighting');
      const coreAbs = (du.coreAbilities || []).map((a) => (typeof a === 'string' ? a : (a.name || ''))).filter(Boolean);
      const facAbs = (du.factionAbilities || []).map((a) => (typeof a === 'string' ? a : (a.name || ''))).filter(Boolean);
      const unitAbs = (du.abilities || []).filter((a) => a && !a.isArmyRule && a.name).slice(0, 4);
      const kws = unitKeywords(du);

      const renderWTable = (title, list) => {
        if (!list.length) return '';
        return `
          <div class="dc-sec-bar">${title}</div>
          <table class="dc-wtable">
            <thead><tr><th>Weapon</th><th>Qty</th><th>Rng</th><th>A</th><th>Skill</th><th>S</th><th>AP</th><th>D</th></tr></thead>
            <tbody>
              ${list.map((w) => {
                const abStr = fmtAbList(w.abilities);
                return `
                  <tr>
                    <td><strong>${esc(w.name)}</strong>${abStr ? `<div class="dc-wab">${esc(abStr)}</div>` : ''}</td>
                    <td>${w.count}×</td>
                    <td>${esc(w.range || (w.phase === 'fighting' ? 'Melee' : '24"'))}</td>
                    <td>${esc(String(w.A))}</td>
                    <td>${w.skill ? `${w.skill}+` : 'N/A'}</td>
                    <td>${w.S}</td>
                    <td>${w.AP}</td>
                    <td>${esc(String(w.D))}</td>
                  </tr>
                `;
              }).join('')}
            </tbody>
          </table>
        `;
      };

      const tags = [
        e.isWarlord ? '👑 WARLORD' : '',
        enh ? `★ ${enh.name} (+${enh.pts}pts)` : '',
        bgU ? `Leading: ${bgU.name}` : '',
        attachedLeaders.length ? `Led by: ${attachedLeaders.map((l) => l.name).join(' + ')}` : '',
        trU ? `Embarked: ${trU.name}` : ''
      ].filter(Boolean);

      return `
        <article class="dc-card ${inkSaver ? 'dc-ink-saver' : ''}" style="--dc-accent:${esc(facCol)};">
          <header class="dc-head">
            ${spr ? `<img class="dc-sprite" src="${esc(spr)}" alt="" />` : ''}
            <div class="dc-head-main">
              <div class="dc-name">${esc(u.name)}</div>
              <div class="dc-sub">${esc(u.faction)} · ${e.models} model${e.models > 1 ? 's' : ''} · <strong>${pInfo.pts} pts</strong></div>
              ${tags.length ? `<div class="dc-tags">${tags.map((t) => `<span class="dc-tag">${esc(t)}</span>`).join('')}</div>` : ''}
            </div>
          </header>
          <div class="dc-stat-bar">
            <div><span>M</span><strong>${esc(st.M || '6"')}</strong></div>
            <div><span>T</span><strong>${st.T || 4}</strong></div>
            <div><span>Sv</span><strong>${st.Sv || 3}+</strong></div>
            ${st.Inv ? `<div class="dc-inv"><span>Inv</span><strong>${st.Inv}++</strong></div>` : ''}
            <div><span>W</span><strong>${st.W || 1}</strong></div>
            <div><span>Ld</span><strong>${esc(st.Ld || '6+')}</strong></div>
            <div><span>OC</span><strong>${st.OC != null ? st.OC : 1}</strong></div>
          </div>
          <div class="dc-body">
            ${renderWTable('RANGED WEAPONS', rangedW)}
            ${renderWTable('MELEE WEAPONS', meleeW)}
            ${(coreAbs.length || facAbs.length || unitAbs.length || enh) ? `
              <div class="dc-abs">
                ${coreAbs.length ? `<div><b>Core:</b> ${esc(coreAbs.join(', '))}</div>` : ''}
                ${facAbs.length ? `<div><b>Faction:</b> ${esc(facAbs.join(', '))}</div>` : ''}
                ${enh ? `<div><b>★ ${esc(enh.name)}:</b> ${esc(truncClean(enh.summary || enh.description || '', 210))}</div>` : ''}
                ${unitAbs.map((a) => `<div><b>${esc(a.name)}:</b> ${esc(truncClean(a.summary || a.description || '', 190))}</div>`).join('')}
              </div>
            ` : ''}
          </div>
          <footer class="dc-foot">
            <span><b>KEYWORDS:</b> ${esc(kws.join(', '))}</span>
          </footer>
        </article>
      `;
    }).filter(Boolean).join('');

    return `
      <div class="dc-sheet ${inkSaver ? 'dc-ink-saver' : ''}">
        <div class="dc-sheet-banner">
          <strong>🃏 ${esc(army.name || 'Untitled Army')} — 11th Ed Unit Datasheet Cards (${(army.entries || []).length} Cards · ${v.totalPts.toLocaleString()} pts)</strong>
          <span>Cut along dashed borders · Fits standard tabletop reference sleeves</span>
        </div>
        <div class="dc-grid">${cardsHtml}</div>
      </div>
    `;
  }

  // =========================================================================
  // ARMY IMPORT / EXPORT (JSON, MULTI-ARMY BACKUP, 40K APP TEXT & SHARE LINKS)
  // =========================================================================
  const DEFAULT_PUBLIC_SHARE_URL = 'https://sil3ntazn.github.io/warhammer-40k-dice-calculator/';

  function utf8ToBase64Url(str) {
    let b64 = '';
    if (typeof Buffer !== 'undefined') {
      b64 = Buffer.from(String(str), 'utf8').toString('base64');
    } else if (typeof TextEncoder !== 'undefined' && typeof btoa === 'function') {
      const bytes = new TextEncoder().encode(String(str));
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      b64 = btoa(bin);
    } else {
      b64 = btoa(unescape(encodeURIComponent(String(str))));
    }
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlToUtf8(token) {
    let b64 = String(token || '').trim().replace(/-/g, '+').replace(/_/g, '/');
    while (b64.length % 4) b64 += '=';
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(b64, 'base64').toString('utf8');
    }
    const bin = atob(b64);
    if (typeof TextDecoder !== 'undefined') {
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder().decode(bytes);
    }
    return decodeURIComponent(escape(bin));
  }

  function slugifyFilename(name) {
    return String(name || 'warhammer-army')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'warhammer-army';
  }

  function exportArmyToJson(army, catalogById, codex) {
    const selectedDets = getSelectedDetachments(army, codex);
    const primaryDet = selectedDets[0] || null;
    const allEnh = getAllSelectedEnhancements(selectedDets);
    const usedDp = selectedDets.reduce((s, d) => s + getDetachmentDp(d), 0);
    const options = getDetachmentsForFaction(codex, army.faction);
    const lineups = normalizeDetachmentLineups(army.detachmentLineups, options);
    const library = normalizeLineupLibrary(army.lineupLibrary, options, lineups);
    const entries = army.entries || [];
    const idxById = new Map(entries.map((e, i) => [e.entryId, i]));
    return {
      format: 'w40k-11th-army',
      version: 2,
      exportedAt: new Date().toISOString(),
      army: {
        name: army.name || 'Untitled Army',
        faction: army.faction || 'Space Marines',
        battleSize: army.battleSize || 'strike-force',
        detachmentId: primaryDet ? primaryDet.id : (army.detachmentId || null),
        detachmentName: primaryDet ? primaryDet.name : '',
        detachmentIds: selectedDets.map((d) => d.id),
        detachmentNames: selectedDets.map((d) => d.name),
        usedDp,
        ...(Object.keys(lineups).length ? { detachmentLineups: lineups } : {}),
        ...(library.presets.length ? { lineupLibrary: library } : {}),
        ...(army.crusadeMode ? {
          crusadeMode: true,
          crusadeSupplyLimit: Math.max(500, Number(army.crusadeSupplyLimit) || 1000),
          crusadeRp: Math.max(0, Math.min(10, Number(army.crusadeRp != null ? army.crusadeRp : 5)))
        } : {}),
        entries: entries.map((e) => {
          const u = catalogById ? catalogById.get(e.unitId) : null;
          const enh = e.enhancementId ? allEnh.find((x) => x.id === e.enhancementId) : null;
          const attIdx = e.attachedToEntryId && idxById.has(e.attachedToEntryId)
            ? idxById.get(e.attachedToEntryId)
            : null;
          const embIdx = e.embarkedInEntryId && idxById.has(e.embarkedInEntryId)
            ? idxById.get(e.embarkedInEntryId)
            : null;
          return {
            unitId: e.unitId,
            unitName: u ? u.name : '',
            models: Math.max(1, Number(e.models) || 1),
            isWarlord: Boolean(e.isWarlord),
            enhancementId: e.enhancementId || null,
            enhancementName: enh ? enh.name : null,
            attachedToIndex: attIdx,
            ...(embIdx !== null ? { embarkedInIndex: embIdx } : {}),
            ...(hasCustomWargearChoices(e.wargearChoices) ? { wargearChoices: e.wargearChoices } : {}),
            ...(e.paintStatus && e.paintStatus !== 'unbuilt' ? { paintStatus: e.paintStatus } : {}),
            ...(typeof e.owned === 'boolean' ? { owned: e.owned } : {}),
            ...(Number(e.crusadeXp) > 0 ? { crusadeXp: Number(e.crusadeXp) } : {}),
            ...(Number(e.crusadeKills) > 0 ? { crusadeKills: Number(e.crusadeKills) } : {}),
            ...(Array.isArray(e.crusadeHonours) && e.crusadeHonours.length ? { crusadeHonours: e.crusadeHonours.slice() } : {}),
            ...(Array.isArray(e.crusadeScars) && e.crusadeScars.length ? { crusadeScars: e.crusadeScars.slice() } : {})
          };
        })
      }
    };
  }

  function exportAllArmiesToJson(armies, catalogById, codex) {
    return {
      format: 'w40k-11th-armies-bundle',
      version: 2,
      exportedAt: new Date().toISOString(),
      armies: (armies || []).map((a) => exportArmyToJson(a, catalogById, codex).army)
    };
  }

  function encodeArmyForShare(army) {
    const entries = army.entries || [];
    const idxById = new Map(entries.map((e, i) => [e.entryId, i]));
    const detIds = Array.isArray(army.detachmentIds) && army.detachmentIds.length
      ? army.detachmentIds
      : (army.detachmentId ? [army.detachmentId] : []);
    const lineups = normalizeDetachmentLineups(army.detachmentLineups);
    const library = normalizeLineupLibrary(army.lineupLibrary, null, lineups);
    const compact = {
      n: String(army.name || 'Shared Army').slice(0, 80),
      f: String(army.faction || 'Space Marines'),
      s: String(army.battleSize || 'strike-force'),
      d: String(detIds[0] || ''),
      ...(detIds.length > 1 ? { ds: detIds } : {}),
      ...(Object.keys(lineups).length ? { dl: lineups } : {}),
      ...(library.presets.length ? { ll: library } : {}),
      e: entries.map((e) => {
        const attIdx = e.attachedToEntryId && idxById.has(e.attachedToEntryId)
          ? idxById.get(e.attachedToEntryId)
          : -1;
        const embIdx = e.embarkedInEntryId && idxById.has(e.embarkedInEntryId)
          ? idxById.get(e.embarkedInEntryId)
          : -1;
        const hasWg = hasCustomWargearChoices(e.wargearChoices);
        const row = [
          e.unitId,
          Math.max(1, Number(e.models) || 1),
          e.isWarlord ? 1 : 0,
          e.enhancementId || '',
          attIdx
        ];
        if (embIdx >= 0 || hasWg) row.push(embIdx);
        if (hasWg) row.push(e.wargearChoices);
        return row;
      })
    };
    return utf8ToBase64Url(JSON.stringify(compact));
  }

  function normalizeLooseName(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/[’'`]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .replace(/\bdemon\b/g, 'daemon')
      .trim();
  }

  function findUnitByIdOrName(catalog, preferredFaction, unitId, unitName) {
    if (unitId) {
      const resolvedId = migrateLegacyUnitId(unitId);
      const exact = catalog.find((u) => u.id === resolvedId) || catalog.find((u) => u.id === unitId);
      if (exact) return exact;
    }
    const target = normalizeLooseName(unitName);
    if (!target) return null;
    const compactTarget = target.replace(/[^a-z0-9]+/g, '');
    if (preferredFaction) {
      const aliasId = UNIT_NAME_ALIASES[`${String(preferredFaction).toLowerCase()}|${compactTarget}`]
        || (SM_CHAPTERS.has(preferredFaction) ? UNIT_NAME_ALIASES[`space marines|${compactTarget}`] : null);
      if (aliasId) {
        const aliasedUnit = catalog.find((u) => u.id === aliasId);
        if (aliasedUnit) return aliasedUnit;
      }
    }
    const isSameOrSm = (u) => {
      if (!preferredFaction) return true;
      if (u.faction === preferredFaction) return true;
      if (SM_CHAPTERS.has(preferredFaction) && u.faction === 'Space Marines') return true;
      return false;
    };
    const inFac = catalog.filter(isSameOrSm);
    const stemTarget = target.length > 4 && target.endsWith('s') ? target.slice(0, -1) : target;
    return inFac.find((u) => normalizeLooseName(u.name) === target)
      || catalog.find((u) => normalizeLooseName(u.name) === target)
      || inFac.find((u) => {
        const nu = normalizeLooseName(u.name);
        return nu === `${stemTarget} squad` || nu.replace(/\s+squad$/, '') === stemTarget;
      })
      || inFac.find((u) => normalizeLooseName(u.name).includes(target) || target.includes(normalizeLooseName(u.name)))
      || null;
  }

  function hydrateNormalizedArmy(raw, catalog, codex, warnings) {
    const factions = Array.from(new Set((catalog || []).map((u) => u.faction).filter(Boolean)));
    const rawFac = String(raw.faction || raw.f || '').trim();
    let faction = factions.find((f) => normalizeLooseName(f) === normalizeLooseName(rawFac))
      || factions.find((f) => normalizeLooseName(f).includes(normalizeLooseName(rawFac)) && rawFac.length >= 3)
      || 'Space Marines';

    const rawSize = String(raw.battleSize || raw.s || 'strike-force').toLowerCase();
    const battleSize = BATTLE_SIZES.some((b) => b.id === rawSize)
      ? rawSize
      : (rawSize.includes('incursion') || rawSize.includes('1000') || rawSize.includes('1,000')
        ? 'incursion'
        : (rawSize.includes('onslaught') || rawSize.includes('3000') || rawSize.includes('3,000')
          ? 'onslaught'
          : 'strike-force'));

    const dets = getDetachmentsForFaction(codex, faction);
    const resolvedDets = [];
    const seenDetIds = new Set();
    const pushDet = (d) => {
      if (d && !seenDetIds.has(d.id)) {
        seenDetIds.add(d.id);
        resolvedDets.push(d);
      }
    };

    const rawDetIdList = Array.isArray(raw.detachmentIds) ? raw.detachmentIds
      : (Array.isArray(raw.ds) ? raw.ds : []);
    for (const did of rawDetIdList) {
      pushDet(dets.find((d) => d.id === did));
    }
    const rawDetNameList = Array.isArray(raw.detachmentNames) ? raw.detachmentNames : [];
    for (const dnm of rawDetNameList) {
      pushDet(dets.find((d) => normalizeLooseName(d.name) === normalizeLooseName(dnm)));
    }
    if (!resolvedDets.length) {
      const rawDetId = raw.detachmentId || raw.d || '';
      const rawDetName = raw.detachmentName || '';
      pushDet(
        dets.find((d) => d.id === rawDetId)
        || (rawDetName ? dets.find((d) => normalizeLooseName(d.name) === normalizeLooseName(rawDetName)) : null)
        || dets[0]
      );
    }

    const allEnh = getAllSelectedEnhancements(resolvedDets);
    const rawEntries = Array.isArray(raw.entries) ? raw.entries : (Array.isArray(raw.e) ? raw.e : []);
    const built = [];
    const oldIdToNew = new Map();
    const pendingIndexLinks = [];
    const pendingOldIdLinks = [];
    const pendingEmbarkIndexLinks = [];
    const pendingEmbarkOldIdLinks = [];

    for (let i = 0; i < rawEntries.length; i++) {
      const item = rawEntries[i];
      let unitId, unitName, models, isWarlord, enhId, enhName, attIdx, attOldId, embIdx, embOldId, oldEntryId, rawWg;
      if (Array.isArray(item)) {
        [unitId, models, isWarlord, enhId, attIdx, embIdx, rawWg] = item;
        unitName = '';
        enhName = '';
        attOldId = null;
        embOldId = null;
        oldEntryId = null;
      } else if (item && typeof item === 'object') {
        unitId = item.unitId;
        unitName = item.unitName || item.name || '';
        models = item.models;
        isWarlord = item.isWarlord;
        enhId = item.enhancementId;
        enhName = item.enhancementName || '';
        attIdx = typeof item.attachedToIndex === 'number' ? item.attachedToIndex : -1;
        attOldId = item.attachedToEntryId || null;
        embIdx = typeof item.embarkedInIndex === 'number' ? item.embarkedInIndex : -1;
        embOldId = item.embarkedInEntryId || null;
        oldEntryId = item.entryId || null;
        rawWg = item.wargearChoices || null;
      } else {
        continue;
      }

      const unitFacHint = (item && !Array.isArray(item) && item.entryFaction) ? item.entryFaction : faction;
      const unit = findUnitByIdOrName(catalog, unitFacHint, unitId, unitName);
      if (!unit) {
        if (warnings) warnings.push(`Skipped unknown unit "${unitName || unitId || 'entry ' + (i + 1)}"`);
        built.push(null);
        continue;
      }

      let resolvedEnhId = null;
      if (allEnh.length && (enhId || enhName)) {
        const cleanEnhName = String(enhName || '')
          .replace(/\s*[\(\[]\s*(?:\+?\d+\s*(?:pts?|points?)|aura|upgrade|psychic)\s*[\)\]]\s*/gi, ' ')
          .trim();
        const enhObj = allEnh.find((x) => x.id === enhId)
          || (cleanEnhName ? allEnh.find((x) => normalizeLooseName(x.name) === normalizeLooseName(cleanEnhName)) : null);
        if (enhObj) resolvedEnhId = enhObj.id;
      }

      const resolvedModels = Math.max(1, Math.min(30, Number(models) || unit.models || 1));
      const newEntry = {
        entryId: 'e-' + Date.now().toString(36) + '-' + i.toString(36) + '-' + Math.random().toString(36).slice(2, 6),
        unitId: unit.id,
        models: resolvedModels,
        savedModels: (item && !Array.isArray(item) && Number(item.savedModels) > 0) ? Number(item.savedModels) : resolvedModels,
        savedBasePts: (item && !Array.isArray(item) && Number(item.savedBasePts) > 0) ? Number(item.savedBasePts) : computeBaseUnitPoints({ models: resolvedModels }, unit, codex),
        isWarlord: Boolean(isWarlord),
        enhancementId: resolvedEnhId,
        attachedToEntryId: null,
        embarkedInEntryId: null,
        wargearChoices: hasCustomWargearChoices(rawWg) ? JSON.parse(JSON.stringify(rawWg)) : null,
        ...(item && !Array.isArray(item) && item.paintStatus ? { paintStatus: item.paintStatus } : {}),
        ...(typeof item?.owned === 'boolean' ? { owned: item.owned } : {}),
        ...(item && !Array.isArray(item) && Number(item.crusadeXp) > 0 ? { crusadeXp: Math.max(0, Number(item.crusadeXp)) } : {}),
        ...(item && !Array.isArray(item) && Number(item.crusadeKills) > 0 ? { crusadeKills: Math.max(0, Number(item.crusadeKills)) } : {}),
        ...(item && !Array.isArray(item) && Array.isArray(item.crusadeHonours) && item.crusadeHonours.length ? { crusadeHonours: item.crusadeHonours.map(String) } : {}),
        ...(item && !Array.isArray(item) && Array.isArray(item.crusadeScars) && item.crusadeScars.length ? { crusadeScars: item.crusadeScars.map(String) } : {})
      };
      if (oldEntryId) oldIdToNew.set(oldEntryId, newEntry.entryId);
      built.push(newEntry);
      if (typeof attIdx === 'number' && attIdx >= 0) pendingIndexLinks.push({ entry: newEntry, targetIdx: attIdx });
      if (attOldId) pendingOldIdLinks.push({ entry: newEntry, targetOldId: attOldId });
      if (typeof embIdx === 'number' && embIdx >= 0) pendingEmbarkIndexLinks.push({ entry: newEntry, targetIdx: embIdx });
      if (embOldId) pendingEmbarkOldIdLinks.push({ entry: newEntry, targetOldId: embOldId });
    }

    for (const lnk of pendingIndexLinks) {
      const target = built[lnk.targetIdx];
      if (target && target.entryId !== lnk.entry.entryId) {
        lnk.entry.attachedToEntryId = target.entryId;
      }
    }
    for (const lnk of pendingOldIdLinks) {
      const newId = oldIdToNew.get(lnk.targetOldId);
      if (newId && newId !== lnk.entry.entryId) {
        lnk.entry.attachedToEntryId = newId;
      }
    }
    for (const lnk of pendingEmbarkIndexLinks) {
      const target = built[lnk.targetIdx];
      if (target && target.entryId !== lnk.entry.entryId) {
        lnk.entry.embarkedInEntryId = target.entryId;
      }
    }
    for (const lnk of pendingEmbarkOldIdLinks) {
      const newId = oldIdToNew.get(lnk.targetOldId);
      if (newId && newId !== lnk.entry.entryId) {
        lnk.entry.embarkedInEntryId = newId;
      }
    }

    const cleanEntries = built.filter(Boolean);
    if (!rawFac && cleanEntries.length) {
      const firstU = catalog.find((u) => u.id === cleanEntries[0].unitId);
      if (firstU) faction = firstU.faction;
    }

    const detIds = resolvedDets.map((d) => d.id);
    const lineupOptions = getDetachmentsForFaction(codex, faction);
    const lineups = normalizeDetachmentLineups(raw.detachmentLineups || raw.dl, lineupOptions);
    const library = normalizeLineupLibrary(raw.lineupLibrary || raw.ll, lineupOptions, lineups);
    return {
      id: 'army-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
      name: String(raw.name || raw.n || `Imported ${faction} Army`).trim() || `Imported ${faction} Army`,
      faction,
      battleSize,
      detachmentId: detIds[0] || null,
      detachmentIds: detIds,
      ...(Object.keys(lineups).length ? { detachmentLineups: lineups } : {}),
      ...(library.presets.length ? { lineupLibrary: library } : {}),
      ...(raw.crusadeMode ? {
        crusadeMode: true,
        crusadeSupplyLimit: Math.max(500, Number(raw.crusadeSupplyLimit) || 1000),
        crusadeRp: Math.max(0, Math.min(10, Number(raw.crusadeRp != null ? raw.crusadeRp : 5)))
      } : {}),
      entries: cleanEntries
    };
  }

  function decodeSharedArmy(token, catalog, codex) {
    const warnings = [];
    const jsonText = base64UrlToUtf8(token);
    const parsed = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object') throw new Error('Invalid shared army payload.');
    const army = hydrateNormalizedArmy(parsed, catalog, codex, warnings);
    return { army, warnings };
  }

  function parseArmyFromText(text, catalog, codex, hints) {
    const warnings = [];
    const hint = hints && typeof hints === 'object' ? hints : {};
    // Normalize non-breaking spaces (e.g. "2\u00a0000 Points") and curly apostrophes while keeping indentation
    const rawLines = String(text || '')
      .replace(/\r/g, '')
      .replace(/[\u00a0\u202f]/g, ' ')
      .split('\n')
      .filter((l) => l.trim().length > 0);
    const lines = rawLines.map((l) => l.trim());
    if (!lines.length) throw new Error('Army text is empty.');

    const factions = Array.from(new Set((catalog || []).map((u) => u.faction).filter(Boolean)));
    const SECTION_HEADERS = new Set([
      'CHARACTERS', 'CHARACTER', 'BATTLELINE', 'DEDICATED TRANSPORTS', 'DEDICATED TRANSPORT',
      'OTHER DATASHEETS', 'ALLIED UNITS', 'FORTIFICATIONS', 'EPIC HEROES', 'ATTACHED UNITS'
    ]);

    let name = '';
    const hintFac = hint.faction || hint.factionHint || '';
    let faction = hintFac && factions.includes(hintFac) ? hintFac : '';
    let detachmentNames = [];
    let battleSize = 'strike-force';

    const addDetachmentNames = (matchedList) => {
      for (const d of (matchedList || [])) {
        if (!d || !d.name) continue;
        if (detachmentNames.length >= 3) break;
        if (!detachmentNames.some((n) => normalizeLooseName(n) === normalizeLooseName(d.name))) {
          detachmentNames.push(d.name);
        }
      }
    };

    const matchDetachmentComboLine = (lineStr, facHint, allowPartial) => {
      const rawLine = String(lineStr || '');
      const hasDpTag = /\(\s*\d+(?:\s*\/\s*\d+)?\s*(?:Detachment\s+Points?|DP)\s*\)/i.test(rawLine);
      const stripped = rawLine
        .replace(/\s*\(\s*\d+(?:\s*\/\s*\d+)?\s*(?:Detachment\s+Points?|DP)\s*\)\s*$/i, '')
        .trim();
      if (!stripped) return [];
      const detPool = facHint ? getDetachmentsForFaction(codex, facHint) : ((codex && codex.DETACHMENTS) || []);
      if (!detPool.length) return [];
      const findDet = (cand) => {
        const c1 = normalizeLooseName(cand);
        let hit = detPool.find((d) => normalizeLooseName(d.name) === c1);
        if (!hit && /\([^)]*\)\s*$/.test(cand)) {
          const c2 = normalizeLooseName(cand.replace(/\s*\([^)]*\)\s*$/, '').trim());
          if (c2) hit = detPool.find((d) => normalizeLooseName(d.name) === c2);
        }
        return hit || null;
      };
      // Exact single detachment match first
      const single = findDet(stripped);
      if (single) return [single];
      // Multi-detachment split on "+", ",", ", and", or " and "
      const rawParts = stripped
        .split(/\s*\+\s*|\s*,\s*(?:and\s+)?|\s+and\s+/i)
        .map((p) => p.replace(/\s*\(\s*\d+(?:\s*\/\s*\d+)?\s*(?:Detachment\s+Points?|DP)\s*\)\s*$/i, '').trim())
        .filter(Boolean);
      if (rawParts.length < 2) return [];
      const matched = [];
      for (const p of rawParts) {
        const hit = findDet(p);
        if (hit && !matched.some((x) => x.id === hit.id)) matched.push(hit);
      }
      // Accept if all parts matched, at least 2 parts matched, or >=1 matched on an explicit Detachment/DP line
      return (matched.length === rawParts.length || matched.length >= 2 || ((allowPartial || hasDpTag) && matched.length >= 1)) ? matched : [];
    };

    let bodyStart = 0;
    for (let i = 0; i < Math.min(lines.length, 16); i++) {
      const ln = lines[i];
      const upper = ln.toUpperCase().replace(/:$/, '').trim();
      if (SECTION_HEADERS.has(upper) || /^ATTACHED\s+UNIT\s+\d+$/i.test(upper) || /^CHAR\d*\s*:\s*CHARACTERS?$/i.test(upper)) {
        bodyStart = i;
        break;
      }
      // Best Coast Pairings (BCP) / WTC Tournament Header Block (`+++++`, `+ KEY: Value`, or plain `Key: Value`)
      if (/^\+{5,}$/.test(ln)) {
        bodyStart = i + 1;
        continue;
      }
      const mBcp = ln.match(/^\+\s*([A-Z][A-Z0-9\s/_()-]+?)\s*:\s*(.*)$/i)
        || ln.match(/^(LIST\s+NAME|PLAYER\s*\/\s*LIST|ARMY\s+NAME|FACTION\s+KEYWORD|FACTIONS?\s+USED|FACTIONS?|DETACHMENT\s+RULE|DETACHMENTS?(?:\(S\))?|TOTAL\s+ARMY\s+POINTS|ARMY\s+POINTS|BATTLE\s+SIZE)\s*:\s*(.*)$/i);
      if (mBcp) {
        const key = mBcp[1].trim().toUpperCase();
        const val = mBcp[2].trim();
        if (key === 'LIST NAME' || key === 'PLAYER / LIST' || key === 'ARMY NAME') {
          if (val) name = val;
        } else if (key === 'FACTION KEYWORD' || key === 'FACTION' || key === 'FACTIONS' || key === 'FACTIONS USED') {
          const primaryFacVal = val.split(',')[0].trim();
          const cleanFac = primaryFacVal.replace(/\s*\(Allies:.*$/i, '').replace(/^Imperium\s*[-–—]\s*|^Chaos\s*[-–—]\s*|^Xenos\s*[-–—]\s*/i, '').trim();
          const hitF = factions.find((f) => normalizeLooseName(f) === normalizeLooseName(cleanFac))
            || resolveCatalogueFaction(cleanFac, catalog);
          if (hitF) faction = hitF;
        } else if (key === 'DETACHMENT' || key === 'DETACHMENTS' || key === 'DETACHMENT(S)' || key === 'DETACHMENT RULE') {
          const cleanDet = val.replace(/\s*\[[^\]]*\]\s*$/g, '').trim();
          const matchedDets = matchDetachmentComboLine(cleanDet, faction, true);
          if (matchedDets.length) {
            addDetachmentNames(matchedDets);
            if (!faction) faction = matchedDets[0].faction;
          }
        } else if (key === 'TOTAL ARMY POINTS' || key === 'ARMY POINTS' || key === 'BATTLE SIZE') {
          if (/incursion|1,?000/i.test(val)) battleSize = 'incursion';
          else if (/onslaught|3,?000/i.test(val)) battleSize = 'onslaught';
          else battleSize = 'strike-force';
        }
        bodyStart = i + 1;
        continue;
      }
      if (i === 0) {
        const mTitle = ln.match(/^(.+?)\s*\(\s*[\d,\s]+\s*(?:points|pts)\s*\)$/i);
        if (mTitle) {
          name = mTitle[1].trim();
          bodyStart = i + 1;
          continue;
        }
      }
      const matchedFac = factions.find((f) => normalizeLooseName(f) === normalizeLooseName(ln))
        || (/^space\s+marines\s*\(astartes\)$/i.test(ln) ? 'Space Marines' : null)
        || (/^genestealer\s+cult$/i.test(ln) ? 'Genestealer Cults' : null);
      if (matchedFac) {
        faction = matchedFac;
        bodyStart = i + 1;
        continue;
      }
      // Match single OR multi-detachment line BEFORE battle-size check so detachments containing
      // "Incursion" or "Onslaught" (Daemonic Incursion, Vanguard Onslaught, Warrior Bioform Onslaught, Goretrack Onslaught)
      // are never hijacked as battle size, and consecutive multi-line 11th Ed detachments all accumulate!
      if (detachmentNames.length < 3) {
        const matchedDets = matchDetachmentComboLine(ln, faction, false);
        if (matchedDets.length) {
          addDetachmentNames(matchedDets);
          if (!faction) faction = matchedDets[0].faction;
          bodyStart = i + 1;
          continue;
        }
      }
      if (/^(?:battle\s*size\s*:\s*)?(?:incursion|strike\s*force|onslaught)\b/i.test(ln)) {
        if (/incursion/i.test(ln)) battleSize = 'incursion';
        else if (/onslaught/i.test(ln)) battleSize = 'onslaught';
        else battleSize = 'strike-force';
        bodyStart = i + 1;
        continue;
      }
      if (i === 0 && !name && !findUnitByIdOrName(catalog, faction, null, ln)) {
        name = ln;
        bodyStart = i + 1;
      }
    }

    if (!detachmentNames.length && hint.detachmentHint) {
      const matchedHint = matchDetachmentComboLine(hint.detachmentHint, faction, true);
      if (matchedHint.length) addDetachmentNames(matchedHint);
    }

    const entries = [];
    const leaderAttachments = [];
    const embarkAttachments = [];
    const attachedGroups = []; // Track 11th Ed "Attached Unit N" groups ({ leaderIdxs: [], bodyguardIdx: -1 })
    let activeAttachedGroup = null;
    let current = null;
    let currentIdx = -1;

    for (let i = bodyStart; i < rawLines.length; i++) {
      const rawLn = rawLines[i];
      const indent = (rawLn.match(/^(\s*)/) || ['', ''])[1].length;
      const ln = rawLn.trim();
      const upper = ln.toUpperCase().replace(/:$/, '').trim();
      if (/^ATTACHED\s+UNIT\s+\d+$/i.test(upper)) {
        activeAttachedGroup = { leaderIdxs: [], bodyguardIdx: -1 };
        attachedGroups.push(activeAttachedGroup);
        current = null;
        currentIdx = -1;
        continue;
      }
      if (SECTION_HEADERS.has(upper) || /^CHAR\d*\s*:\s*CHARACTERS?$/i.test(upper)) {
        if (upper !== 'ATTACHED UNITS') activeAttachedGroup = null;
        current = null;
        currentIdx = -1;
        continue;
      }
      if (/^\+{5,}$/.test(ln) || /^\+\s*(?:WARLORD|ENHANCEMENTS|NUMBER OF UNITS|TOTAL ARMY POINTS|DETACHMENT|FACTION|LIST NAME|PLAYER)\b/i.test(ln)) continue;
      if (/^exported\s+with\b/i.test(ln) || /^created\s+with\b/i.test(ln)) continue;

      const isSubWargearBullet = /^◦/.test(ln) || indent >= 4;
      const isBullet = /^[•\-\*◦]/.test(ln);
      if (isBullet && current) {
        const sub = ln.replace(/^[•\-\*◦]\s*/, '').trim();
        // 11th Ed official app Attached Unit role markers
        const mRole = sub.match(/^attached\s+as\s*:\s*(leader|support|bodyguard)\b/i);
        if (mRole && activeAttachedGroup) {
          const roleType = mRole[1].toLowerCase();
          if (roleType === 'bodyguard') {
            activeAttachedGroup.bodyguardIdx = currentIdx;
          } else {
            activeAttachedGroup.leaderIdxs.push(currentIdx);
          }
          continue;
        }
        const mMod = sub.match(/^(\d+)\s*models?\b/i);
        if (mMod) {
          current.models = Math.max(1, Math.min(30, parseInt(mMod[1], 10)));
          current._hasExplicitModels = true;
          continue;
        }
        if (/^warlord\b/i.test(sub)) {
          current.isWarlord = true;
          continue;
        }
        const mEnh = sub.match(/^enhancements?\s*:\s*(.+?)(?:\s*\((?:\+?\d+\s*pts?|upgrade)\))?$/i);
        if (mEnh) {
          current.enhancementName = mEnh[1].replace(/\s*\(\s*upgrade\s*\)\s*$/i, '').trim();
          continue;
        }
        const mAtt = sub.match(/^(?:attached\s+leader\s*[→\-:>]+\s*)?leading\s*:?\s*(.+)$/i);
        if (mAtt) {
          leaderAttachments.push({ leaderIdx: currentIdx, bgName: mAtt[1].trim() });
          continue;
        }
        const mEmb = sub.match(/^embarked\s+(?:inside|in)\s*(?:[→\-:>]+)?\s*(.+)$/i);
        if (mEmb) {
          embarkAttachments.push({ passengerIdx: currentIdx, trName: mEmb[1].trim() });
          continue;
        }
        // Only count top-level model rows (not deeply indented wargear lines, and never inflate 1-model Characters/Monsters/Vehicles!)
        if (!isSubWargearBullet && current._unitMaxTierModels > 1) {
          const mModelRow = sub.match(/^(\d+)\s*[x×]\s+(.+)$/i);
          if (mModelRow) {
            const label = mModelRow[2].toLowerCase();
            const looksLikeWargear = /\b(pistol|rifle|bolter|boltgun|sword|chainsword|fist|claw|klaw|gun|cannon|lance|melta|flamer|launcher|missile|grenade|shield|blade|weapon|choppa|shoota|slugga|axe|hammer|spear|staff|carbine|blaster|beamer|talons?|claws?|orb|roar|maw|limbs|fan|trap|field|lash|whip|scream|insanity|arrows?|jaws|feet|toolz|syringe|pipe|pack|banner|icon|totem|horn|drum|vox|medipack|servo)\b/i.test(label);
            if (!looksLikeWargear) {
              current._bulletModelSum = (current._bulletModelSum || 0) + parseInt(mModelRow[1], 10);
            }
          }
        }
        continue;
      }

      let qtyOverride = null;
      let inlineWarlord = false;
      let lnNoNote = ln.replace(/\s*\[[^\]]+\]\s*$/g, '').trim();
      if (/,\s*warlord\s*$/i.test(lnNoNote)) {
        inlineWarlord = true;
        lnNoNote = lnNoNote.replace(/,\s*warlord\s*$/i, '').trim();
      }
      const mPts = lnNoNote.match(/\(\s*([\d,\s]+)\s*(?:points|pts)\s*\)\s*$/i);
      const parsedPts = mPts ? parseInt(mPts[1].replace(/[,\s]/g, ''), 10) : null;
      let candidate = lnNoNote.replace(/\s*\(\s*[\d,\s]+\s*(?:points|pts)\s*\)\s*$/i, '').trim();
      const mQty = candidate.match(/^(\d+)\s*[x×]\s+(.+)$/i);
      if (mQty) {
        qtyOverride = parseInt(mQty[1], 10);
        candidate = mQty[2].trim();
      }
      // Skip non-bullet deeply indented wargear lines (e.g. "      5x Tesla carbine") and stray battle-size headers
      if (indent >= 4 && !mPts) continue;
      if (/^(?:incursion|strike\s*force|onslaught)\b/i.test(candidate)) continue;

      const unit = findUnitByIdOrName(catalog, faction, null, candidate);
      if (unit) {
        if (!faction) faction = unit.faction;
        const tiers = getCostTiersForUnit(codex, unit);
        const maxTierModels = Math.max(unit.models || 1, ...tiers.map((t) => Number(t.models) || 1));
        let tierByPts = null;
        if (parsedPts !== null && tiers.length > 1) {
          tierByPts = tiers.find((t) => t.pts === parsedPts) || null;
          if (!tierByPts) {
            let bestTier = null;
            let bestRatio = Infinity;
            for (const t of tiers) {
              if (t.pts > 0) {
                const ratio = Math.abs(t.pts - parsedPts) / Math.max(t.pts, parsedPts);
                if (ratio < bestRatio) { bestRatio = ratio; bestTier = t; }
              }
            }
            if (bestTier && bestRatio <= 0.25) tierByPts = bestTier;
          }
        }
        const defaultM = qtyOverride || (tierByPts ? tierByPts.models : (tiers[0] ? tiers[0].models : (unit.models || 1)));
        current = {
          unitId: unit.id,
          unitName: unit.name,
          models: defaultM,
          _hasExplicitModels: Boolean(qtyOverride),
          _bulletModelSum: 0,
          _unitMaxTierModels: maxTierModels,
          isWarlord: inlineWarlord,
          enhancementName: null,
          attachedToIndex: -1
        };
        currentIdx = entries.length;
        entries.push(current);
      } else if (!isBullet && mPts) {
        // Ignore custom tournament army-title lines at the top of a list (e.g. "My Army Name (2000 Points)") before any units are parsed
        if (entries.length === 0 && parsedPts && parsedPts >= 900) {
          if (!name) name = candidate;
        } else {
          warnings.push(`Could not match unit "${candidate}" in catalog.`);
        }
        current = null;
        currentIdx = -1;
      }
    }

    for (const en of entries) {
      if (!en._hasExplicitModels && en._bulletModelSum > 0) {
        const clamped = Math.max(1, Math.min(en._unitMaxTierModels || 30, Math.min(30, en._bulletModelSum)));
        en.models = clamped;
      }
      delete en._hasExplicitModels;
      delete en._bulletModelSum;
      delete en._unitMaxTierModels;
    }

    // Wire 11th Edition "Attached Unit N" groups (Leader/Support -> Bodyguard)!
    for (const grp of attachedGroups) {
      if (grp.bodyguardIdx >= 0 && entries[grp.bodyguardIdx]) {
        for (const lIdx of grp.leaderIdxs) {
          if (entries[lIdx] && lIdx !== grp.bodyguardIdx) {
            entries[lIdx].attachedToIndex = grp.bodyguardIdx;
          }
        }
      }
    }

    const usedBgIndices = new Set();
    for (const att of leaderAttachments) {
      const targetNorm = normalizeLooseName(att.bgName);
      const bgIdx = entries.findIndex((e, idx) => idx !== att.leaderIdx && !usedBgIndices.has(idx) && normalizeLooseName(e.unitName) === targetNorm);
      const fallbackIdx = bgIdx >= 0 ? bgIdx : entries.findIndex((e, idx) => idx !== att.leaderIdx && normalizeLooseName(e.unitName) === targetNorm);
      if (fallbackIdx >= 0 && entries[att.leaderIdx]) {
        entries[att.leaderIdx].attachedToIndex = fallbackIdx;
        usedBgIndices.add(fallbackIdx);
      }
    }

    for (const emb of embarkAttachments) {
      const trNorm = normalizeLooseName(emb.trName);
      const trIdx = entries.findIndex((e, idx) => idx !== emb.passengerIdx && normalizeLooseName(e.unitName) === trNorm);
      if (trIdx >= 0 && entries[emb.passengerIdx]) {
        entries[emb.passengerIdx].embarkedInIndex = trIdx;
      }
    }

    if (!entries.length) {
      throw new Error('No recognizable Warhammer 40,000 units found. Paste an exported JSON, shared link, or 40K App army list.');
    }

    const finalName = hint.name || name || `Imported ${faction || '40K'} Roster`;
    const army = hydrateNormalizedArmy({
      name: finalName,
      faction: faction || 'Space Marines',
      battleSize,
      detachmentNames,
      detachmentName: detachmentNames[0] || '',
      entries
    }, catalog, codex, warnings);
    return { armies: [army], warnings, formatDetected: 'text' };
  }

  function resolveCatalogueFaction(catName, catalog) {
    const raw = String(catName || '').trim();
    if (!raw) return '';
    // NewRecruit / BattleScribe catalogueName format: "Imperium - Adeptus Astartes - Blood Angels", "Xenos - Necrons", "Chaos - Death Guard"
    const parts = raw.split(/\s*[-–—:]\s*/).map((s) => s.trim()).filter(Boolean);
    const knownFactions = [...new Set((catalog || []).map((u) => u.faction))];
    const aliasMap = {
      'adeptus astartes': 'Space Marines',
      'space marines': 'Space Marines',
      'heretic astartes': 'Chaos Space Marines',
      'imperial guard': 'Astra Militarum',
      'craftworlds': 'Aeldari',
      'asuryani': 'Aeldari',
      'harlequins': 'Aeldari',
      'ynnari': 'Aeldari',
      'sisters of battle': 'Adepta Sororitas',
      'tau empire': "T'au Empire",
      "t'au empire": "T'au Empire",
      'agents of the imperium': 'Imperial Agents',
      'chaos daemons': 'Chaos Daemons',
      'legiones daemonica': 'Chaos Daemons',
      'questor imperialis': 'Imperial Knights',
      'questor traitoris': 'Chaos Knights',
      'titan legions': 'Adeptus Titanicus'
    };
    // Match from most specific trailing token backwards (e.g. Blood Angels before Adeptus Astartes!)
    for (let i = parts.length - 1; i >= 0; i--) {
      const seg = parts[i];
      const low = seg.toLowerCase();
      if (aliasMap[low]) return aliasMap[low];
      const exact = knownFactions.find((f) => f.toLowerCase() === low);
      if (exact) return exact;
      const partial = knownFactions.find((f) => low.includes(f.toLowerCase()) || f.toLowerCase().includes(low));
      if (partial) return partial;
    }
    return '';
  }

  /**
   * Parse official NewRecruit .json roster object ({ roster: { name, forces: [...] } })
   * (Also serves as the shared backend for BattleScribe .ros/.rosz XML rosters!)
   */
  function parseNewRecruitJson(obj, catalog, codex) {
    const roster = obj && obj.roster;
    if (!roster || !Array.isArray(roster.forces)) {
      throw new Error('Not a valid NewRecruit / BattleScribe roster structure.');
    }
    const warnings = [];
    const forces = roster.forces || [];
    let faction = '';
    for (const f of forces) {
      const rf = resolveCatalogueFaction(f.catalogueName || f.name, catalog);
      if (rf) { faction = rf; break; }
    }

    // Detect Battle Size from roster costLimits
    let battleSize = 'strike-force';
    const ptsLim = (roster.costLimits || []).find((c) => /pts|points/i.test(String(c.name || '')));
    if (ptsLim && Number(ptsLim.value) > 0) {
      const lim = Number(ptsLim.value);
      if (lim <= 1050) battleSize = 'incursion';
      else if (lim <= 2100) battleSize = 'strike-force';
      else battleSize = 'onslaught';
    }

    const detachmentNames = [];
    const entries = [];

    const collectSelectionMeta = (sel) => {
      let isWarlord = false;
      let enhancementName = '';
      let modelCount = 0;
      const walk = (node, depth) => {
        if (!node || typeof node !== 'object') return;
        const nm = String(node.name || '').trim();
        const cats = (node.categories || []).map((c) => String(c.name || '').toLowerCase());
        // Check top-level Warlord category too (BattleScribe/NewRecruit often tags the Character/Epic Hero root node directly!)
        if (cats.includes('warlord')) isWarlord = true;
        if (depth > 0) {
          if (/^warlord$/i.test(nm)) isWarlord = true;
          if (cats.some((c) => c.includes('enhancement')) || (/enhancement/i.test(String(node.group || '')) && nm)) {
            if (!enhancementName && !/^enhancements?$/i.test(nm)) {
              enhancementName = nm.replace(/\s*[\(\[]\s*(?:\+?\d+\s*(?:pts?|points?)|aura|upgrade|psychic)\s*[\)\]]\s*/gi, ' ').trim();
            }
          }
          if (node.type === 'model') {
            modelCount += Math.max(1, Number(node.number) || 1);
          }
        }
        for (const ch of (node.selections || [])) walk(ch, depth + 1);
      };
      walk(sel, 0);
      if (modelCount <= 0) modelCount = Math.max(1, Number(sel.number) || 1);
      return { isWarlord, enhancementName, models: modelCount };
    };

    const inspectTopSelection = (sel, forceFac) => {
      if (!sel || typeof sel !== 'object') return;
      const nm = String(sel.name || '').trim();
      const cats = (sel.categories || []).map((c) => String(c.name || '').toLowerCase());
      const isConfig = cats.includes('configuration') || /^(battle size|detachment|show\/hide|gametype|game type|army of renown)/i.test(nm);
      if (isConfig) {
        if (/detachment/i.test(nm)) {
          const children = sel.selections || [];
          if (children.length) {
            for (const ch of children) {
              const dn = String(ch && ch.name || '').trim();
              if (dn) detachmentNames.push(dn);
            }
          } else {
            // Support inline "Detachment: Gladius Task Force" or "Detachment - Gladius Task Force" nodes
            const mInlineDet = nm.match(/^detachment\s*[:\-–—]\s*(.+)$/i);
            if (mInlineDet && mInlineDet[1].trim()) detachmentNames.push(mInlineDet[1].trim());
          }
        } else if (/battle size/i.test(nm)) {
          const joined = [nm, ...(sel.selections || []).map((c) => String(c.name || ''))].join(' ').toLowerCase();
          if (joined.includes('incursion') || joined.includes('1000')) battleSize = 'incursion';
          else if (joined.includes('onslaught') || joined.includes('3000')) battleSize = 'onslaught';
        }
        return;
      }

      const selType = String(sel.type || '').toLowerCase();
      const hasPtsCost = (sel.costs || []).some((c) => /pts|points/i.test(String(c.name || '')) && Number(c.value) > 0);
      const looksLikeUnit = selType === 'unit' || selType === 'model' || hasPtsCost || cats.some((c) => /(character|battleline|infantry|vehicle|monster|mounted|transport|epic hero|allied)/i.test(c));
      if (looksLikeUnit && nm) {
        const meta = collectSelectionMeta(sel);
        // Check if any nested upgrade matches a known Enhancement by name if not tagged with category
        if (!meta.enhancementName && codex && Array.isArray(codex.DETACHMENTS)) {
          const enhNames = new Set();
          for (const d of codex.DETACHMENTS) {
            if (!forceFac || d.faction === forceFac || d.faction === faction || d.faction === 'Space Marines') {
              for (const en of (d.enhancements || [])) enhNames.add(normalizeLooseName(en.name));
            }
          }
          const findEnh = (n) => {
            for (const ch of (n.selections || [])) {
              const strippedCh = String(ch.name || '').replace(/\s*[\(\[]\s*(?:\+?\d+\s*(?:pts?|points?)|aura|upgrade|psychic)\s*[\)\]]\s*/gi, ' ').trim();
              if (strippedCh && enhNames.has(normalizeLooseName(strippedCh))) { meta.enhancementName = strippedCh; return; }
              findEnh(ch);
              if (meta.enhancementName) return;
            }
          };
          findEnh(sel);
        }
        entries.push({
          unitName: nm,
          entryFaction: forceFac || faction || '',
          models: meta.models,
          isWarlord: meta.isWarlord,
          enhancementName: meta.enhancementName
        });
      }
    };

    for (const force of forces) {
      const fFac = resolveCatalogueFaction(force.catalogueName || force.name, catalog) || faction;
      for (const sel of (force.selections || [])) {
        inspectTopSelection(sel, fFac);
      }
      // Nested child forces (e.g. Allied Imperial Knights / Agents)
      for (const subF of (force.forces || [])) {
        const sfFac = resolveCatalogueFaction(subF.catalogueName || subF.name, catalog) || fFac;
        for (const sel of (subF.selections || [])) {
          inspectTopSelection(sel, sfFac);
        }
      }
    }

    if (!entries.length) {
      throw new Error('Could not find any units in this NewRecruit / BattleScribe roster.');
    }

    const army = hydrateNormalizedArmy({
      name: String(roster.name || 'Imported Roster').trim(),
      faction: faction || 'Space Marines',
      battleSize,
      detachmentNames,
      detachmentName: detachmentNames[0] || '',
      entries
    }, catalog, codex, warnings);
    return { armies: [army], warnings, formatDetected: obj._fromBattleScribeXml ? 'battlescribe-ros' : 'newrecruit-json' };
  }

  /**
   * Pure-JS BattleScribe .ros XML -> NewRecruit-compatible roster object parser
   * (Works identically in browsers and Node.js without external XML/DOM dependencies!)
   */
  function parseBattleScribeXml(xmlText, catalog, codex) {
    const src = String(xmlText || '');
    if (!/<roster\b/i.test(src)) {
      throw new Error('XML file is not a BattleScribe Warhammer 40,000 (.ros) roster.');
    }
    const decodeXml = (s) => String(s || '')
      .replace(/&quot;/g, '"')
      .replace(/&apos;|&#39;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&');

    const parseAttrs = (attrStr) => {
      const out = {};
      const re = /([A-Za-z0-9_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
      let m;
      while ((m = re.exec(attrStr || '')) !== null) {
        out[m[1]] = decodeXml(m[2] !== undefined ? m[2] : m[3]);
      }
      return out;
    };

    // Lightweight stack-based XML tree builder for BattleScribe schema elements (skips PI, comments, DOCTYPE & CDATA safely)
    const root = { tag: '#root', attrs: {}, children: [] };
    const stack = [root];
    const tagRe = /<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<!DOCTYPE[\s\S]*?>|<\/([A-Za-z0-9_:-]+)\s*>|<([A-Za-z0-9_:-]+)((?:\s+[^<>]*?)?)(\/?)>/g;
    let m;
    while ((m = tagRe.exec(src)) !== null) {
      if (m[1]) {
        const closeTag = m[1].toLowerCase();
        while (stack.length > 1 && stack[stack.length - 1].tag !== closeTag) stack.pop();
        if (stack.length > 1) stack.pop();
      } else if (m[2]) {
        const node = { tag: m[2].toLowerCase(), attrs: parseAttrs(m[3]), children: [] };
        stack[stack.length - 1].children.push(node);
        if (!m[4]) stack.push(node);
      }
    }

    const rosterEl = root.children.find((c) => c.tag === 'roster');
    if (!rosterEl) throw new Error('Missing <roster> root element in .ros XML.');

    const childByTag = (el, tag) => (el.children || []).find((c) => c.tag === tag);
    const childrenByTag = (el, tag) => (el.children || []).filter((c) => c.tag === tag);

    const convertSelection = (selEl) => {
      const costsWrap = childByTag(selEl, 'costs');
      const catsWrap = childByTag(selEl, 'categories');
      const selsWrap = childByTag(selEl, 'selections');
      return {
        name: selEl.attrs.name || '',
        type: selEl.attrs.type || '',
        group: selEl.attrs.group || '',
        number: Number(selEl.attrs.number) || 1,
        costs: costsWrap ? childrenByTag(costsWrap, 'cost').map((c) => ({ name: c.attrs.name || '', value: Number(c.attrs.value) || 0 })) : [],
        categories: catsWrap ? childrenByTag(catsWrap, 'category').map((c) => ({ name: c.attrs.name || '', primary: c.attrs.primary === 'true' })) : [],
        selections: selsWrap ? childrenByTag(selsWrap, 'selection').map(convertSelection) : []
      };
    };

    const convertForce = (fEl) => {
      const selsWrap = childByTag(fEl, 'selections');
      const subForcesWrap = childByTag(fEl, 'forces');
      return {
        name: fEl.attrs.name || '',
        catalogueName: fEl.attrs.catalogueName || '',
        selections: selsWrap ? childrenByTag(selsWrap, 'selection').map(convertSelection) : [],
        forces: subForcesWrap ? childrenByTag(subForcesWrap, 'force').map(convertForce) : []
      };
    };

    const limitsWrap = childByTag(rosterEl, 'costlimits');
    const forcesWrap = childByTag(rosterEl, 'forces');
    const nrObj = {
      _fromBattleScribeXml: true,
      roster: {
        name: rosterEl.attrs.name || 'BattleScribe Roster',
        costLimits: limitsWrap ? childrenByTag(limitsWrap, 'costlimit').map((c) => ({ name: c.attrs.name || '', value: Number(c.attrs.value) || 0 })) : [],
        forces: forcesWrap ? childrenByTag(forcesWrap, 'force').map(convertForce) : []
      }
    };
    return parseNewRecruitJson(nrObj, catalog, codex);
  }

  /**
   * Native zero-dependency BattleScribe .rosz (ZIP) extractor!
   * Reads PKZIP Central Directory + Local Headers and inflates the embedded .ros XML / .json
   * using Web DecompressionStream('deflate-raw') in browsers or Node zlib in tests.
   */
  async function extractRoszBuffer(arrayBuffer) {
    const bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
    if (bytes.length < 22) throw new Error('File is too small to be a valid .rosz archive.');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    // Find End of Central Directory signature (0x06054b50)
    let eocdOffset = -1;
    const minPos = Math.max(0, bytes.length - 65557);
    for (let p = bytes.length - 22; p >= minPos; p--) {
      if (view.getUint32(p, true) === 0x06054b50) { eocdOffset = p; break; }
    }
    if (eocdOffset < 0) throw new Error('Invalid .rosz ZIP archive (missing End of Central Directory).');

    const cdCount = view.getUint16(eocdOffset + 10, true);
    let cdPos = view.getUint32(eocdOffset + 16, true);
    const td = new TextDecoder('utf-8');
    let bestEntry = null;

    for (let i = 0; i < cdCount && cdPos + 46 <= bytes.length; i++) {
      if (view.getUint32(cdPos, true) !== 0x02014b50) break;
      const compMethod = view.getUint16(cdPos + 10, true);
      const compSize = view.getUint32(cdPos + 20, true);
      const nameLen = view.getUint16(cdPos + 28, true);
      const extraLen = view.getUint16(cdPos + 30, true);
      const commentLen = view.getUint16(cdPos + 32, true);
      const localHdrOff = view.getUint32(cdPos + 42, true);
      const fname = td.decode(bytes.subarray(cdPos + 46, cdPos + 46 + nameLen));
      cdPos += 46 + nameLen + extraLen + commentLen;
      // Skip macOS AppleDouble metadata (__MACOSX/._*) and directory entries
      if (!fname || fname.endsWith('/') || /^__MACOSX\//i.test(fname) || /(?:^|\/)\._/.test(fname)) continue;
      if (/\.(ros|xml|json)$/i.test(fname) || !bestEntry) {
        bestEntry = { fname, compMethod, compSize, localHdrOff };
        if (/\.ros$/i.test(fname)) break;
      }
    }
    if (!bestEntry) throw new Error('No .ros roster file found inside .rosz archive.');
    if (bestEntry.localHdrOff + 30 > bytes.length || view.getUint32(bestEntry.localHdrOff, true) !== 0x04034b50) {
      throw new Error('Corrupt local ZIP header in .rosz archive.');
    }
    const lfNameLen = view.getUint16(bestEntry.localHdrOff + 26, true);
    const lfExtraLen = view.getUint16(bestEntry.localHdrOff + 28, true);
    const dataStart = bestEntry.localHdrOff + 30 + lfNameLen + lfExtraLen;
    const compBytes = bytes.subarray(dataStart, dataStart + bestEntry.compSize);

    if (bestEntry.compMethod === 0) {
      return td.decode(compBytes);
    }
    if (bestEntry.compMethod === 8) {
      if (typeof DecompressionStream !== 'undefined') {
        const ds = new DecompressionStream('deflate-raw');
        const writer = ds.writable.getWriter();
        writer.write(compBytes);
        writer.close();
        const resp = new Response(ds.readable);
        return await resp.text();
      }
      if (typeof require === 'function') {
        const zlib = require('zlib');
        return zlib.inflateRawSync(Buffer.from(compBytes)).toString('utf8');
      }
      throw new Error('This browser does not support native DEFLATE decompression for .rosz files — export as .ros or NewRecruit .json instead.');
    }
    throw new Error(`Unsupported ZIP compression method (${bestEntry.compMethod}) in .rosz archive.`);
  }

  function parseArmyImport(rawInput, catalog, codex, hints) {
    const raw = String(rawInput || '').trim();
    if (!raw) throw new Error('Nothing to import — paste an army JSON, NewRecruit JSON, BattleScribe .ros XML, shared link, or 40K App text list.');

    const urlMatch = raw.match(/[?&#]army=([A-Za-z0-9\-_]+)/);
    if (urlMatch) {
      const res = decodeSharedArmy(urlMatch[1], catalog, codex);
      return { armies: [res.army], warnings: res.warnings, formatDetected: 'share-link' };
    }

    // BattleScribe .ros XML detection
    if (raw.startsWith('<?xml') || /<roster\b/i.test(raw.slice(0, 600))) {
      return parseBattleScribeXml(raw, catalog, codex);
    }

    if (raw.startsWith('{') || raw.startsWith('[')) {
      let parsed = null;
      let isJson = false;
      try {
        parsed = JSON.parse(raw);
        isJson = true;
      } catch {
        // Not valid JSON (e.g. a 40K App / BCP list title starting with "[CUSTO]" or "[WTC]") — fall through to text parser!
      }
      if (isJson) {
        // Official NewRecruit .json format ({ roster: { forces: [...] } })
        if (parsed && parsed.roster && Array.isArray(parsed.roster.forces)) {
          return parseNewRecruitJson(parsed, catalog, codex);
        }
        const warnings = [];
        if (Array.isArray(parsed)) {
          const list = parsed.map((item) => hydrateNormalizedArmy(item.army || item, catalog, codex, warnings));
          if (!list.length) throw new Error('JSON array did not contain any armies.');
          return { armies: list, warnings, formatDetected: 'bundle' };
        }
        if (parsed && Array.isArray(parsed.armies)) {
          const list = parsed.armies.map((item) => hydrateNormalizedArmy(item.army || item, catalog, codex, warnings));
          if (!list.length) throw new Error('Army backup bundle is empty.');
          return { armies: list, warnings, formatDetected: 'bundle' };
        }
        if (parsed && parsed.army && typeof parsed.army === 'object') {
          return {
            armies: [hydrateNormalizedArmy(parsed.army, catalog, codex, warnings)],
            warnings,
            formatDetected: 'json'
          };
        }
        if (parsed && (Array.isArray(parsed.entries) || Array.isArray(parsed.e))) {
          return {
            armies: [hydrateNormalizedArmy(parsed, catalog, codex, warnings)],
            warnings,
            formatDetected: 'json'
          };
        }
        throw new Error('Unrecognized JSON army structure.');
      }
    }

    if (/^[A-Za-z0-9\-_]{24,}$/.test(raw)) {
      try {
        const res = decodeSharedArmy(raw, catalog, codex);
        return { armies: [res.army], warnings: res.warnings, formatDetected: 'share-link' };
      } catch {
        // fall through to text
      }
    }

    return parseArmyFromText(raw, catalog, codex, hints);
  }

  // =========================================================================
  // INTERACTIVE BATTLE FORGE & ALL-29-CODEXES UI CONTROLLER
  // =========================================================================
  /**
   * Compare a Battle Forge army side-by-side against any Top-Finish GT Tournament List (v4.2.0)
   */
  function compareArmyAgainstMetaList(myArmy, metaListObj, catalog, codex) {
    const cat = Array.isArray(catalog) ? catalog : [];
    const catMap = new Map(cat.map((u) => [u.id, u]));
    const myDets = getSelectedDetachments(myArmy, codex);
    let gtArmy = null;
    if (metaListObj && metaListObj.text) {
      try {
        const parsed = parseArmyFromText(metaListObj.text, cat, codex, {
          faction: metaListObj.faction,
          detachmentHint: metaListObj.detachment
        });
        gtArmy = parsed && ((parsed.armies && parsed.armies[0]) || parsed.army);
      } catch { gtArmy = null; }
    }
    const gtEntries = (gtArmy && Array.isArray(gtArmy.entries)) ? gtArmy.entries : [];
    const gtDets = gtArmy ? getSelectedDetachments(gtArmy, codex) : [];

    const summarizeEntries = (entries, dets, armyObj) => {
      const byKey = new Map();
      const cmpCopyIdxMap = buildEntryCopyIndexMap({ entries: entries || [] }, catMap);
      const fac = (armyObj && armyObj.faction) || '';
      let totalPts = 0;
      let totalModels = 0;
      const roles = { character: 0, battleline: 0, transport: 0, other: 0 };
      for (const e of (entries || [])) {
        const u = catMap.get(e.unitId);
        const pts = u ? computeEntryPoints(e, u, codex, dets, { copyIndex: cmpCopyIdxMap.get(e.entryId) || 1, armyFaction: fac }) : (Number(e.pts) || 0);
        const models = Math.max(1, Number(e.models) || (u && u.models) || 1);
        const role = u ? classifyEffectiveUnitRole(u, armyObj, codex, catMap, dets) : 'other';
        totalPts += pts;
        totalModels += models;
        roles[role] = (roles[role] || 0) + 1;
        const key = (u && u.id) || String(e.unitId || e.unitName || '').toLowerCase();
        const cur = byKey.get(key) || {
          key,
          unitId: u ? u.id : e.unitId,
          name: (u && u.name) || e.unitName || e.unitId || 'Unit',
          role,
          copies: 0,
          models: 0,
          pts: 0,
          unit: u || null
        };
        cur.copies += 1;
        cur.models += models;
        cur.pts += pts;
        byKey.set(key, cur);
      }
      return { byKey, totalPts, unitCount: (entries || []).length, totalModels, roles };
    };

    const myS = summarizeEntries((myArmy && myArmy.entries) || [], myDets, myArmy);
    const gtS = summarizeEntries(gtEntries, gtDets, gtArmy);

    const shared = [];
    const gtOnly = [];
    const myOnly = [];
    let sharedGtPts = 0;

    for (const [k, gtRow] of gtS.byKey.entries()) {
      if (myS.byKey.has(k)) {
        const myRow = myS.byKey.get(k);
        shared.push({
          key: k,
          unitId: gtRow.unitId,
          name: gtRow.name,
          role: gtRow.role,
          myCopies: myRow.copies,
          myModels: myRow.models,
          myPts: myRow.pts,
          gtCopies: gtRow.copies,
          gtModels: gtRow.models,
          gtPts: gtRow.pts,
          deltaModels: myRow.models - gtRow.models,
          deltaPts: myRow.pts - gtRow.pts
        });
        sharedGtPts += Math.min(myRow.pts, gtRow.pts);
      } else {
        gtOnly.push(gtRow);
      }
    }
    for (const [k, myRow] of myS.byKey.entries()) {
      if (!gtS.byKey.has(k)) myOnly.push(myRow);
    }

    shared.sort((a, b) => b.gtPts - a.gtPts);
    gtOnly.sort((a, b) => b.pts - a.pts);
    myOnly.sort((a, b) => b.pts - a.pts);

    const overlapPct = gtS.totalPts > 0 ? Math.min(100, Math.round((sharedGtPts / gtS.totalPts) * 100)) : 0;
    const P = (typeof window !== 'undefined' && window.W40K_PRICES) ? window.W40K_PRICES : null;
    const myCost = P && myArmy && myArmy.entries && myArmy.entries.length ? P.computeArmyCost(myArmy.entries, catMap) : null;
    const gtCost = P && gtEntries.length ? P.computeArmyCost(gtEntries, catMap) : null;

    return {
      gtMeta: metaListObj || null,
      gtArmy,
      overlapPct,
      shared,
      gtOnly,
      myOnly,
      mySummary: {
        totalPts: myS.totalPts,
        unitCount: myS.unitCount,
        totalModels: myS.totalModels,
        roles: myS.roles,
        detachments: myDets.map((d) => d.name)
      },
      gtSummary: {
        totalPts: gtS.totalPts,
        unitCount: gtS.unitCount,
        totalModels: gtS.totalModels,
        roles: gtS.roles,
        detachments: gtDets.length ? gtDets.map((d) => d.name) : (metaListObj && metaListObj.detachment ? [metaListObj.detachment] : [])
      },
      myCostUsd: myCost && myCost.pricedUnits > 0 ? myCost.totalBest : null,
      gtCostUsd: gtCost && gtCost.pricedUnits > 0 ? gtCost.totalBest : null
    };
  }

  class ArmyBuilderController {
    constructor(opts) {
      this.container = opts.container;
      this.badgeEl = opts.badgeEl || null;
      this.getCatalog = opts.getCatalog;
      this.getEnhancementCatalog = opts.getEnhancementCatalog;
      this.onSendToArena = opts.onSendToArena;
      this.onLaunchMatchupDuel = opts.onLaunchMatchupDuel || null;
      this.onShareArmy = opts.onShareArmy || null;
      this.onOpenImportExport = opts.onOpenImportExport || null;
      this.onToast = opts.onToast || (() => {});
      this.auditOpen = false;
      this.briefingOpen = false;
      this.matchupOpen = false;
      this.gtDiffOpen = false;
      this.hobbyOpen = false;
      this.gtDiffListId = '';
      this.matchupEnemyKey = '';
      this.matchupMode = 'both';
      this.CODEX = opts.codex || (typeof window !== 'undefined' ? window.W40K_CODEX : null);
      this.DATA = opts.data || (typeof window !== 'undefined' ? window.W40K_DATASHEETS : null);
      this.MODELS = opts.models || (typeof window !== 'undefined' ? window.W40K_MODELS : null);

      // Default to 'codexes' so ALL 29 Warhammer 40K Armies & Codexes are immediately visible!
      this.subTab = 'codexes'; // 'codexes' | 'roster' | 'detachment' | 'stratagems'
      this.pickingNewArmyFaction = false;
      this.codexAlliance = 'ALL'; // 'ALL' | 'Imperium' | 'Chaos' | 'Xenos'
      this.codexSearch = '';

      // Independent Codex browsing faction (null = follow active army's faction, 'ALL' = browse ALL 29 armies!)
      this.browseFaction = null;
      this.browseDetId = null;
      this.detDpFilter = 'all'; // 'all' | '1' | '2' | '3'
      this.detSearch = '';

      // Battle Forge unit catalog filters
      this.catalogSearch = '';
      this.catalogRole = 'all'; // 'all' | 'character' | 'battleline' | 'transport' | 'other'
      this.catalogScope = 'faction'; // 'faction' | 'allies' | 'all'
      this.includeSharedSM = true;
      this.includeLegends = true;
      this.showUnavailable = false;
      this.detachmentPreview = null;
      this.allyBrowser = null;
      this.allySwap = null;
      this.expandedEntryIds = new Set();

      // Stratagem filters
      this.stratSource = 'active'; // 'active' | 'faction' | 'all-armies' | 'core'
      this.stratPhase = 'all';
      this.stratTurn = 'all';
      this.stratSearch = '';
      this.teamPairOpen = false;
      this.teamPairState = this._loadTeamPairState();
      this._teamItemCache = new Map();

      this.armies = this._loadArmies();
      this.activeArmyId = this.armies[0].id;
      this._bindContainerEvents();
      this.render();
    }

    _getCatalogMap() {
      const map = new Map();
      for (const u of (this.getCatalog() || [])) map.set(u.id, u);
      return map;
    }

    _getAllFactions() {
      const cat = this.getCatalog() || [];
      return Array.from(new Set(cat.map((u) => u.faction || 'Custom'))).sort();
    }

    _ensureArmyDetIds(army) {
      if (!army) return [];
      const selected = getSelectedDetachments(army, this.CODEX);
      army.detachmentIds = selected.map((d) => d.id);
      army.detachmentId = army.detachmentIds[0] || null;
      return selected;
    }

    _makeDefaultStarterArmy() {
      const cat = this.getCatalog() || [];
      const findByName = (fac, nm) => cat.find((u) => u.faction === fac && u.name.toLowerCase() === nm.toLowerCase());
      const dets = getDetachmentsForFaction(this.CODEX, 'Space Marines');
      const gladius = dets.find((d) => d.name === 'Gladius Task Force') || dets[0];
      const entries = [];
      const addIf = (u, models, warlord, enhName) => {
        if (!u) return;
        let enhId = null;
        if (enhName && gladius) {
          const found = (gladius.enhancements || []).find((e) => e.name.toLowerCase().includes(enhName.toLowerCase()));
          if (found) enhId = found.id;
        }
        const mCount = models || u.models || 1;
        entries.push({
          entryId: 'e-' + Math.random().toString(36).slice(2, 9),
          unitId: u.id,
          models: mCount,
          savedModels: mCount,
          savedBasePts: computeBaseUnitPoints({ models: mCount }, u, this.CODEX),
          isWarlord: Boolean(warlord),
          enhancementId: enhId
        });
      };

      const cap = findByName('Space Marines', 'Captain') || cat.find((u) => u.faction === 'Space Marines' && classifyUnitRole(u) === 'character' && !isEpicHero(u));
      const inter = findByName('Space Marines', 'Intercessor Squad');
      const term = findByName('Space Marines', 'Terminator Squad');
      const redemp = findByName('Space Marines', 'Redemptor Dreadnought');
      addIf(cap, 1, true, 'Artificer Armour');
      addIf(inter, 5, false, null);
      addIf(term, 5, false, null);
      addIf(redemp, 1, false, null);
      if (entries.length >= 2 && cap && inter && canLeaderLeadUnit(this.CODEX, cap, inter)) {
        entries[0].attachedToEntryId = entries[1].entryId;
      }

      return {
        id: 'army-starter-sm',
        name: 'Ultramarines Strike Force',
        faction: 'Space Marines',
        battleSize: 'strike-force',
        detachmentId: gladius ? gladius.id : null,
        detachmentIds: gladius ? [gladius.id] : [],
        entries
      };
    }

    _loadArmies() {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          const raw = window.localStorage.getItem(ARMIES_STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) {
              for (const a of parsed) {
                this._ensureArmyDetIds(a);
                for (const e of (a.entries || [])) {
                  if (e && e.unitId) e.unitId = migrateLegacyUnitId(e.unitId);
                }
              }
              return parsed;
            }
          }
        }
      } catch { /* ignore */ }
      return [this._makeDefaultStarterArmy()];
    }

    _saveArmies() {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem(ARMIES_STORAGE_KEY, JSON.stringify(this.armies));
        }
      } catch { /* ignore */ }
    }

    _scrollToDrawerPanel(which) {
      if (typeof requestAnimationFrame !== 'function' || !this.container) return;
      requestAnimationFrame(() => {
        const target = which === 'crusade'
          ? this.container.querySelector('.bf-crusade-bar, .crusade-banner, .bf-roster-scroll')
          : (() => {
            const closeBtn = this.container.querySelector(`[data-bf-close-panel="${which}"]`);
            return closeBtn ? (closeBtn.closest('.bf-audit-panel') || closeBtn) : null;
          })();
        if (target && typeof target.scrollIntoView === 'function') {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    }

    getActiveArmy() {
      const a = this.armies.find((x) => x.id === this.activeArmyId) || this.armies[0];
      this._ensureArmyDetIds(a);
      return a;
    }

    getShareUrl(baseUrl) {
      const army = this.getActiveArmy();
      const token = encodeArmyForShare(army);
      let base = baseUrl;
      if (!base) {
        if (
          typeof window !== 'undefined' &&
          window.location &&
          /^https?:$/i.test(window.location.protocol) &&
          window.location.hostname !== '127.0.0.1' &&
          window.location.hostname !== 'localhost'
        ) {
          base = `${window.location.origin}${window.location.pathname}`;
        } else {
          base = DEFAULT_PUBLIC_SHARE_URL;
        }
      }
      return `${base}?v=army&army=${token}`;
    }

    importArmiesFromInput(rawText) {
      const cat = this.getCatalog() || [];
      const res = parseArmyImport(rawText, cat, this.CODEX);
      for (let i = res.armies.length - 1; i >= 0; i--) {
        this.armies.unshift(res.armies[i]);
      }
      this.activeArmyId = res.armies[0].id;
      this.browseFaction = null;
      this.pickingNewArmyFaction = false;
      this.subTab = 'roster';
      this._saveArmies();
      this.render();
      return res;
    }

    openFactionCodex(faction, targetSubTab) {
      if (!faction) return;
      this.browseFaction = faction;
      this.pickingNewArmyFaction = false;
      this.subTab = targetSubTab || 'detachment';
      this.render();
    }

    importTournamentList(listObj) {
      if (!listObj || !listObj.text) throw new Error('Tournament army list text is unavailable.');
      const cat = this.getCatalog() || [];
      const rankTag = listObj.ranking === 1 ? '🏆 1st' : (listObj.ranking === 2 ? '🥈 2nd' : (listObj.ranking === 3 ? '🥉 3rd' : `#${listObj.ranking || 4}`));
      const cleanName = `${rankTag} ${listObj.player || listObj.faction} (${listObj.date || 'GT'})`;
      const res = parseArmyFromText(listObj.text, cat, this.CODEX, {
        faction: listObj.faction,
        name: cleanName,
        detachmentHint: listObj.detachment || ''
      });
      const imported = res.armies[0];
      // Deduplicate by roster name + faction + entry count if user clicks the same tournament list twice
      const existing = this.armies.find((a) =>
        a.name === imported.name && a.faction === imported.faction && (a.entries || []).length === (imported.entries || []).length
      );
      if (existing) {
        this.activeArmyId = existing.id;
        this.browseFaction = null;
        this.pickingNewArmyFaction = false;
        this.subTab = 'roster';
        this.render();
        return { army: existing, warnings: res.warnings, deduplicated: true };
      }
      this.armies.unshift(imported);
      this.activeArmyId = imported.id;
      this.browseFaction = null;
      this.pickingNewArmyFaction = false;
      this.subTab = 'roster';
      this._saveArmies();
      this.render();
      return { army: imported, warnings: res.warnings, deduplicated: false };
    }

    importSharedToken(token) {
      const cat = this.getCatalog() || [];
      const res = decodeSharedArmy(token, cat, this.CODEX);
      const sig = (a) => {
        const options = getDetachmentsForFaction(this.CODEX, a.faction);
        const lineups = normalizeDetachmentLineups(a.detachmentLineups, options);
        return JSON.stringify({ n: a.name, f: a.faction, ds: a.detachmentIds || [a.detachmentId], dl: lineups,
          ll: normalizeLineupLibrary(a.lineupLibrary, options, lineups),
          e: (a.entries || []).map((x) => [x.unitId, x.models, x.isWarlord ? 1 : 0, x.enhancementId || '']) });
      };
      const targetSig = sig(res.army);
      const existing = this.armies.find((a) => sig(a) === targetSig);
      if (existing) {
        this.activeArmyId = existing.id;
        this.browseFaction = null;
        this.subTab = 'roster';
        this.render();
        return { army: existing, deduplicated: true, warnings: res.warnings };
      }
      this.armies.unshift(res.army);
      this.activeArmyId = res.army.id;
      this.browseFaction = null;
      this.subTab = 'roster';
      this._saveArmies();
      this.render();
      return { army: res.army, deduplicated: false, warnings: res.warnings };
    }

    _syncTopBadge(validation) {
      if (!this.badgeEl) return;
      const v = validation || validateArmy(this.getActiveArmy(), this._getCatalogMap(), this.CODEX);
      this.badgeEl.textContent = `${v.totalPts.toLocaleString()} / ${v.limit.toLocaleString()} pts`;
      this.badgeEl.classList.toggle('over-limit', v.totalPts > v.limit || v.dpOverBudget);
    }

    _factionColor(faction) {
      return (this.DATA && this.DATA.FACTION_META[faction] && this.DATA.FACTION_META[faction].color) || '#d4a64a';
    }

    _getAvailableUnitsForFaction(faction, army) {
      const selectedDets = army ? getSelectedDetachments(army, this.CODEX) : [];
      const detAlliedRules = getActiveAlliedRules(selectedDets);
      const cat = this.getCatalog() || [];
      const eligible = army ? cat.filter((unit) =>
        !getUnitDetachmentIssue(unit, faction, selectedDets, detAlliedRules)) : cat;
      const isAlly = (unit) => !isNativeUnit(unit, faction) ||
        detAlliedRules.some(({ rule }) => matchesDetachmentAlly(unit, faction, rule));
      if (this.catalogScope === 'faction') {
        return eligible.filter((unit) => !isAlly(unit) && (unit.faction === faction || this.includeSharedSM));
      }
      // Legion allies can have both a faction-specific datasheet and a generic Chaos Daemons record.
      const legionNames = new Set(eligible.filter((unit) => unit.faction === faction && isAlly(unit))
        .map((unit) => normNameKey('', unit.name)));
      return eligible.filter((unit) =>
        (this.catalogScope !== 'allies' || isAlly(unit)) &&
        (unit.faction !== 'Chaos Daemons' || !legionNames.has(normNameKey('', unit.name))));
    }

    _resolveEnhancementForArena(detEnh, faction) {
      if (!detEnh) return null;
      const enhCatalog = (this.getEnhancementCatalog && this.getEnhancementCatalog()) || [];
      const normE = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
      const targetNorm = normE(detEnh.name);
      const exact = enhCatalog.find((e) => e.id === detEnh.id)
        || enhCatalog.find((e) => normE(e.name) === targetNorm && (e.faction === faction || e.faction === 'Space Marines'));
      if (exact) return exact;
      return {
        id: detEnh.id,
        name: detEnh.name,
        faction,
        pts: detEnh.pts || 0,
        role: detEnh.role || 'both',
        phase: detEnh.phase || 'both',
        summary: detEnh.summary || 'Detachment Enhancement',
        description: detEnh.description || '',
        effect: detEnh.effect ? JSON.parse(JSON.stringify(detEnh.effect)) : {},
        requiresCharge: Boolean(detEnh.requiresCharge),
        isUpgrade: Boolean(detEnh.isUpgrade),
        restriction: detEnh.restriction || ''
      };
    }

    _createNewArmy(faction) {
      const fac = faction || 'Adeptus Custodes';
      const dets = getDetachmentsForFaction(this.CODEX, fac);
      const firstId = dets[0] ? dets[0].id : null;
      const army = {
        id: 'army-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
        name: `${fac} Strike Force`,
        faction: fac,
        battleSize: 'strike-force',
        detachmentId: firstId,
        detachmentIds: firstId ? [firstId] : [],
        entries: []
      };
      this.armies.unshift(army);
      this.activeArmyId = army.id;
      this.browseFaction = null;
      this.pickingNewArmyFaction = false;
      this.subTab = 'roster';
      this.catalogScope = 'faction';
      this._saveArmies();
      this.render();
      this.onToast(`🛡️ Created new ${fac} roster!`);
    }

    _openOrCreateFactionArmy(faction, forceNew) {
      if (!forceNew) {
        const existing = this.armies.find((a) => a.faction === faction);
        if (existing) {
          this.activeArmyId = existing.id;
          this.browseFaction = null;
          this.gtDiffListId = '';
          this.pickingNewArmyFaction = false;
          this.subTab = 'roster';
          this.render();
          this.onToast(`🛡️ Opened your ${existing.name} (${faction}) roster!`);
          return;
        }
      }
      this.gtDiffListId = '';
      this._createNewArmy(faction);
    }

    _pruneInvalidEnhancements(army) {
      const selected = getSelectedDetachments(army, this.CODEX);
      const allSelEnh = getAllSelectedEnhancements(selected);
      const enhById = new Map(allSelEnh.map((e) => [e.id, e]));
      const catMap = this._getCatalogMap();
      const eng = getEngine();
      for (const en of (army.entries || [])) {
        if (!en.enhancementId) continue;
        const enhObj = enhById.get(en.enhancementId);
        if (!enhObj) {
          en.enhancementId = null;
          continue;
        }
        const u = catMap.get(en.unitId);
        if (u && isUnitWarDog(u) && selected.some((det) => det.specialMustering?.maxCharWarDogs &&
          (det.enhancements || []).some((enhancement) => enhancement.id === enhObj.id))) continue;
        if (u && eng && eng.canUnitTakeEnhancement) {
          const check = eng.canUnitTakeEnhancement(u, enhObj, this.CODEX);
          if (!check.eligible) en.enhancementId = null;
        }
      }
    }

    _stageDetachmentChange(army, operation, id, trigger = '#selBfDetachment') {
      const budget = getDetachmentBudget(army, this.CODEX);
      const previous = budget.selected.map((det) => det.id);
      const options = getDetachmentsForFaction(this.CODEX, army.faction);
      const target = options.find((det) => det.id === id);
      if (!target) return;
      const fits = operation === 'add' && budget.usedDp + getDetachmentDp(target) <= budget.dpLimit;
      const ids = operation === 'remove' ? previous.filter((detId) => detId !== id)
        : fits ? [...new Set([...previous, id])] : [id];
      if (!ids.length) {
        this.onToast('Choose another detachment before removing the last one.');
        return;
      }
      if (ids.join() === previous.join() && operation !== 'compare') return;
      this.detachmentPreview = { armyId: army.id, ids, compareIds: [], previous, trigger };
      this.render();
    }

    _openSavedLineups(army) {
      const previous = getSelectedDetachments(army, this.CODEX).map(({ id }) => id);
      if (!previous.length) return;
      this.lineupImpactReturn = null;
      const options = getDetachmentsForFaction(this.CODEX, army.faction);
      const saved = normalizeDetachmentLineups(army.detachmentLineups, options);
      const { presets, slots } = normalizeLineupLibrary(army.lineupLibrary, options, saved);
      this.detachmentPreview = { armyId: army.id, trigger: '[data-bf-open-lineups]', previous, editing: 'A', editOpen: !saved.A || !saved.B,
        lineups: { A: saved.A || [...previous], B: saved.B || [...previous] },
        presetIds: { ...slots }, metadata: Object.fromEntries(['A', 'B'].map((slot) => {
          const { name = '', note = '' } = presets.find(({ id }) => id === slots[slot]) || {};
          return [slot, { name, note }];
        })) };
      this.render();
    }

    _saveLineupPreset(army, planner, action) {
      const slot = planner.editing;
      const options = getDetachmentsForFaction(this.CODEX, army.faction);
      const saved = normalizeDetachmentLineups(army.detachmentLineups, options);
      const library = normalizeLineupLibrary(army.lineupLibrary, options, saved);
      const index = library.presets.findIndex(({ id }) => id === planner.presetIds[slot]);
      const previousPreset = library.presets[index];
      if (action === 'remove') {
        if (index < 0) return;
        const [{ id }] = library.presets.splice(index, 1);
        for (const key of ['A', 'B']) {
          if (planner.presetIds[key] === id) {
            delete planner.presetIds[key];
            planner.metadata[key] = { name: '', note: '' };
          }
          if (library.slots[key] === id) delete library.slots[key];
        }
      } else {
        let name = planner.metadata[slot].name.trim();
        if (!name) {
          this.container.querySelector('#inpBfLineupName')?.focus();
          this.onToast('Enter a lineup name.');
          return;
        }
        const updating = action === 'update' && index >= 0;
        if (!updating && library.presets.length >= MAX_LINEUP_PRESETS) return;
        const names = new Set(library.presets.filter((_, i) => !updating || i !== index).map(({ name }) => name.toLowerCase()));
        if (!updating && names.has(name.toLowerCase())) {
          const base = name.replace(/ copy(?: \d+)?$/i, '') || name;
          for (let copy = 1; names.has(name.toLowerCase()); copy++) {
            const suffix = copy === 1 ? ' copy' : ` copy ${copy}`;
            name = `${base.slice(0, 48 - suffix.length)}${suffix}`;
          }
        } else if (updating && names.has(name.toLowerCase())) {
          this.container.querySelector('#inpBfLineupName')?.focus();
          this.onToast('A named lineup already uses that name.');
          return;
        }
        const id = updating ? previousPreset.id : `lineup-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
        const preset = { id, name, note: planner.metadata[slot].note.trim(), ids: [...planner.lineups[slot]] };
        if (updating) library.presets[index] = preset;
        else library.presets.push(preset);
        planner.presetIds[slot] = id;
        planner.metadata[slot] = { name: preset.name, note: preset.note };
        const other = slot === 'A' ? 'B' : 'A';
        if (updating && planner.presetIds[other] === id) {
          const untouched = planner.metadata[other].name === previousPreset.name && planner.metadata[other].note === previousPreset.note;
          if (preset.ids.join() !== previousPreset.ids.join()) delete planner.presetIds[other];
          if (untouched) planner.metadata[other] = planner.presetIds[other] ? { name: preset.name, note: preset.note } : { name: '', note: '' };
        }
      }
      army.lineupLibrary = normalizeLineupLibrary(library, options, saved);
      this._saveArmies();
      this.render();
      this.container.querySelector('#selBfLineupPreset')?.focus({ preventScroll: true });
      this.onToast(action === 'remove' ? 'Named lineup removed.' : 'Named lineup saved.');
    }

    _closeDetachmentPreview() {
      if (this.detachmentPreview?.returnTo) {
        const reviewSlot = this.detachmentPreview.reviewSlot;
        this.detachmentPreview = this.detachmentPreview.returnTo;
        this.render();
        this.container.querySelector(`[data-bf-review-lineup="${reviewSlot}"]`)?.focus({ preventScroll: true });
        return;
      }
      const trigger = this.detachmentPreview?.trigger;
      this.detachmentPreview = null;
      this.container.querySelector('#bfDetachmentPreview')?.remove();
      const opener = trigger && this.container.querySelector(trigger);
      (opener || this.container.querySelector('#selBfDetachment'))?.focus({ preventScroll: true });
    }

    _detachmentScenario(army, ids, catalogById) {
      const proposed = { ...army, detachmentId: ids[0], detachmentIds: ids, entries: army.entries.map((entry) => ({ ...entry })) };
      const before = getSelectedDetachments(army, this.CODEX);
      const next = getSelectedDetachments(proposed, this.CODEX);
      const oldAllies = getActiveAlliedRules(before);
      const newAllies = getActiveAlliedRules(next);
      const newWarlordRequirements = next.filter((det) => !before.some((active) => active.id === det.id))
        .map((det) => det.specialMustering?.requireOneOfWarlord).filter((names) => names?.length);
      const changed = ids.join() !== before.map((det) => det.id).join();
      if (changed) this._pruneInvalidEnhancements(proposed);
      const removedEnh = [];
      const impacts = [];
      const resolved = [];
      const previousEnh = new Map(getAllSelectedEnhancements(before).map((enh) => [enh.id, enh.name]));
      for (const [i, entry] of army.entries.entries()) {
        const unit = catalogById.get(entry.unitId);
        if (!unit) continue;
        const add = (message, target = '') => impacts.push({ entryId: entry.entryId, unit: unit.name, message, target });
        const nextIssue = getUnitDetachmentIssue(unit, army.faction, next, newAllies);
        const oldIssue = getUnitDetachmentIssue(unit, army.faction, before, oldAllies);
        if (nextIssue && nextIssue !== oldIssue) add(nextIssue);
        if (oldIssue && !nextIssue) resolved.push(`${unit.name} becomes eligible.`);
        if (entry.enhancementId && !proposed.entries[i].enhancementId) {
          removedEnh.push({ entryId: entry.entryId, id: entry.enhancementId });
          add(`${previousEnh.get(entry.enhancementId) || 'Equipped enhancement'} will be removed.`, 'enh');
        }
        if (entry.isWarlord && canSetUnitWarlord(unit, army.faction, before, oldAllies) &&
            !canSetUnitWarlord(unit, army.faction, next, newAllies)) add('This unit can no longer be your Warlord.', 'warlord');
        else if (entry.isWarlord) {
          for (const allowed of newWarlordRequirements) {
            if (!allowed.some((name) => normNameKey('', name) === normNameKey('', unit.name))) {
              add(`Your new detachment requires ${allowed.join(' or ')} as Warlord.`, 'warlord');
            }
          }
        }
      }
      const validation = validateArmy(proposed, catalogById, this.CODEX);
      return { proposed, validation, next, impacts, resolved, removedEnh, changed };
    }

    _comparisonSizeField(army, preview) {
      const armySize = BATTLE_SIZES.find(({ id }) => id === army.battleSize) || BATTLE_SIZES[1];
      return `<label class="bf-field-lbl">Compare at
        <select id="selBfComparisonSize">
          <option value="">Army size · ${esc(armySize.label)} · ${armySize.limit.toLocaleString()} pts</option>
          ${BATTLE_SIZES.filter(({ id }) => id !== armySize.id).map(({ id, label, limit }) => `<option value="${esc(id)}" ${preview.battleSize === id ? 'selected' : ''}>${esc(label)} · ${limit.toLocaleString()} pts</option>`).join('')}
        </select>
      </label>${preview.battleSize && preview.battleSize !== army.battleSize
        ? `<p class="bf-compare-size-note">Switch review uses your saved ${esc(armySize.label)} size.</p>` : ''}`;
    }

    _renderBattleSizeMatrix(army, catalogById, choices, currentSize, expanded) {
      const cell = (scenario) => {
        const { next, validation: result } = scenario;
        const problems = [result.dpOverBudget && `${result.usedDp - result.dpLimit} DP over`,
          result.totalPts > result.limit && `${(result.totalPts - result.limit).toLocaleString()} pts over`,
          result.enhCount > result.maxEnh && `${result.enhCount - result.maxEnh} enhancements over`, alliedOverages(result.allyPools).length > 0 && 'ally limits exceeded',
          getDetachmentConflicts(next).length > 0 && 'conflicting tags'].filter(Boolean);
        return `<td><strong class="${problems.length ? 'bf-add-issue' : ''}">${problems.length ? esc(problems.join(' · ')) : 'Within caps'}</strong>
          <small>${result.usedDp}/${result.isLoneIncursionException ? 3 : result.dpLimit} DP${result.isLoneIncursionException ? ' (exception)' : ''}</small>
          <small>${result.totalPts.toLocaleString()} / ${result.limit.toLocaleString()} pts</small>
          <small>${result.enhCount}/${result.maxEnh} enhancements</small>
          ${result.issues.length ? `<small>${result.issues.length} roster ${result.issues.length === 1 ? 'issue' : 'issues'}</small>` : ''}
          ${result.allyPools.filter((pool) => pool.detachment || pool.entries.length).map((pool) =>
            `<small>${esc(pool.detachment || pool.label)} · ${esc(alliedPoolSummary(pool))}</small>`).join('')}</td>`;
      };
      return `<details class="bf-planning-panel" data-bf-preview-detail="battle-size-matrix"><summary>Battle size matrix</summary>
        ${expanded ? `<table class="bf-size-matrix"><thead><tr><th scope="col">Battle size</th>${choices.map(({ label }) => `<th scope="col">${esc(label)}</th>`).join('')}</tr></thead>
        <tbody>${BATTLE_SIZES.map(({ id, label }) => `<tr class="${id === currentSize ? 'bf-size-previewed' : ''}">
          <th scope="row"><button type="button" class="btn btn-sm" data-bf-compare-size="${esc(id)}" aria-pressed="${id === currentSize}">${esc(label)}</button>
          ${id === army.battleSize ? '<small>Army size</small>' : id === currentSize ? '<small>Comparing</small>' : ''}</th>
          ${choices.map(({ scenario }) => cell(id === currentSize ? scenario : { next: scenario.next,
            validation: validateArmy({ ...scenario.proposed, battleSize: id }, catalogById, this.CODEX) })).join('')}</tr>`).join('')}</tbody></table>` : ''}
      </details>`;
    }

    _renderLineupImpact(choices, baseline) {
      const before = new Map(baseline.allyPools.map((pool) => [pool.key, pool]));
      const renderSide = ({ label, scenario }) => {
        const after = new Map(scenario.validation.allyPools.map((pool) => [pool.key, pool]));
        const pools = [...new Set([...before.keys(), ...after.keys()])].flatMap((key) => {
          const oldPool = before.get(key);
          const newPool = after.get(key);
          const oldSummary = oldPool ? alliedPoolSummary(oldPool) || 'Available' : 'Unavailable';
          const newSummary = newPool ? alliedPoolSummary(newPool) || 'Available' : 'Unavailable';
          return oldSummary !== newSummary ? [`${(newPool || oldPool).label} · ${oldSummary} → ${newSummary}`] : [];
        });
        const issues = scenario.validation.issues.filter((issue) => !baseline.issues.includes(issue) &&
          !scenario.impacts.some(({ message }) => message === issue));
        const projectedOverages = new Set(alliedOverages(scenario.validation.allyPools).map(({ id }) => id));
        const resolved = [...new Set([...(scenario.resolved || []), ...alliedOverages(baseline.allyPools)
          .filter(({ id, key }) => !projectedOverages.has(id) && after.has(key))
          .map(({ key }) => `${before.get(key).label} clears an ally limit.`)])];
        const entries = scenario.impacts.map(({ entryId, unit, message, target }) => `<li>
          <button type="button" class="bf-ally-unit-link" data-bf-preview-roster-entry="${esc(entryId)}" data-bf-review-target="${esc(target)}">${esc(unit)} ↘</button>
          <span>${esc(message)}</span></li>`);
        const items = [...entries, ...pools.map((message) => `<li>${esc(message)}</li>`), ...issues.map((issue) => `<li>${esc(issue)}</li>`)];
        return `<section><h4>${esc(label)}</h4>${items.length ? `<ul class="bf-impact-list">${items.join('')}</ul>` : '<p>No new roster issues or ally changes.</p>'}
          ${resolved.length ? `<details class="bf-impact-resolved" data-bf-preview-detail="${esc(`${label}-resolved`)}"><summary>Resolved roster issues (${resolved.length})</summary>
            <ul class="bf-preview-issues">${resolved.map((issue) => `<li>${esc(issue)}</li>`).join('')}</ul></details>` : ''}</section>`;
      };
      return `<details class="bf-planning-panel" data-bf-preview-detail="lineup-impact"><summary>Roster impact at ${esc(baseline.sizeLabel)}</summary>
        ${choices.map(renderSide).join('')}</details>`;
    }

    _detachmentComparisonItems(scenario) {
      const items = [];
      const add = (kind, name, text) => items.push({ key: JSON.stringify([kind, name, text]), kind, name, text });
      for (const det of scenario.next) {
        for (const rule of det.rules || []) add('Rule', rule.name, rule.description || '');
        for (const strat of det.stratagems || []) {
          add('Stratagem', strat.name, [strat.cp != null ? `${strat.cp} CP` : '', strat.when, strat.target, strat.effect || strat.description,
            strat.restrictions].filter(Boolean).join('\n\n'));
        }
        for (const enh of det.enhancements || []) {
          add('Enhancement', enh.name, [enh.pts != null ? `${enh.pts} pts` : '', enh.restriction, enh.description].filter(Boolean).join('\n\n'));
        }
        if (det.chapterRestriction && !det.alliedRules?.allowAnyChapter) {
          add('Chapter restriction', det.chapterRestriction, `Allows ${det.chapterRestriction} and shared Space Marine units, subject to active ally rules.`);
        }
        const { requireOneOfWarlord: warlords, forbidNames, forbidEpicHeroesExcept, maxCharWarDogs } = det.specialMustering || {};
        if (warlords?.length) add('Warlord requirement', det.name, warlords.join(' or '));
        if (forbidNames?.length) add('Excluded units', det.name, forbidNames.join(', '));
        if (forbidEpicHeroesExcept) add('Epic Hero restriction', det.name, forbidEpicHeroesExcept.length ? `Only ${forbidEpicHeroesExcept.join(', ')}.` : 'No Epic Heroes.');
        if (maxCharWarDogs) add('War Dog requirement', det.name, `${maxCharWarDogs} War Dog units can become Characters and take Enhancements.`);
        for (const tag of det.exclusiveTags || []) add('Exclusive tag', tag, `Only one detachment with the ${tag} tag can be taken.`);
        for (const grant of det.battlelineGrants || []) {
          const units = (grant.labels || grant.targets || []).join(', ');
          if (units) add('Battleline grant', units, grant.requiresWarlordKeywords?.length
            ? `Requires a Warlord with ${grant.requiresWarlordKeywords.join(', ')}.` : 'These units gain Battleline.');
        }
      }
      for (const pool of scenario.validation.allyPools) {
        add('Ally allowance', pool.label, [alliedPoolSummary(pool), pool.exclusive && 'Choose one unit type.',
          pool.forbidWarlord && 'Allied units in this pool cannot be your Warlord.'].filter(Boolean).join('\n\n'));
      }
      return [...new Map(items.map((item) => [item.key, item])).values()];
    }

    _renderComparisonColumns(left, right, leftTitle, rightTitle, differencesOnly) {
      const leftItems = differencesOnly ? this._detachmentComparisonItems(left) : [];
      const rightItems = differencesOnly ? this._detachmentComparisonItems(right) : [];
      const describe = (side, title, scenario, items, otherItems) => {
        const { next, validation } = scenario;
        const otherKeys = new Set(otherItems.map(({ key }) => key));
        const unique = items.filter(({ key }) => !otherKeys.has(key));
        return `<section class="bf-preview-column">
          <h4>${esc(title)}</h4>
          <ul>${next.map((det) => `<li><strong>${esc(det.name)}</strong> · ${getDetachmentDp(det)} DP</li>`).join('')}</ul>
          <p><strong>${validation.usedDp}/${validation.isLoneIncursionException ? 3 : validation.dpLimit} DP</strong> · ${validation.remainingDp} left${validation.isLoneIncursionException ? ' under the lone detachment exception' : ''}</p>
          <p><strong>${validation.totalPts.toLocaleString()} / ${validation.limit.toLocaleString()} pts</strong> · roster</p>
          <p>${validation.enhCount}/${validation.maxEnh} enhancements</p>
          ${validation.dpOverBudget ? '<p class="bf-add-issue">Over the detachment budget.</p>' : ''}
          ${validation.totalPts > validation.limit ? `<p class="bf-add-issue">${(validation.totalPts - validation.limit).toLocaleString()} pts over the army limit.</p>` : ''}
          ${differencesOnly ? (unique.length ? unique.map(({ kind, name, text }) => `
            <details class="bf-lineup-difference" data-bf-preview-detail="${esc(JSON.stringify([side, kind, name]))}"><summary>${esc(kind)} · ${esc(name)}</summary>${formatRichHtml(text)}</details>`).join('')
            : '<p>No differences on this side.</p>') : `
            ${validation.allyPools.filter((pool) => pool.detachment || pool.entries.length).map((pool) =>
              `<p><strong>${esc(pool.label)}</strong><br>${esc(alliedPoolSummary(pool))}</p>`).join('')}
            <details data-bf-preview-rules="${esc(next.map(({ id }) => id).join(','))}" data-bf-preview-detail="${side}-rules"><summary>Detachment rules</summary>
              ${next.flatMap((det) => (det.rules || []).map((rule) =>
                `<strong>${esc(rule.name)}</strong>${formatRichHtml(rule.description)}`)).join('')}
            </details>`}
        </section>`;
      };
      return `<div class="bf-preview-grid">${describe('left', leftTitle, left, leftItems, rightItems)}${describe('right', rightTitle, right, rightItems, leftItems)}</div>`;
    }

    _renderSavedLineups(army, catalogById, preview) {
      const options = getDetachmentsForFaction(this.CODEX, army.faction);
      const available = new Map(options.map((det) => [det.id, det]));
      const viewArmy = { ...army, battleSize: preview.battleSize || army.battleSize };
      const left = this._detachmentScenario(viewArmy, preview.lineups.A, catalogById);
      const right = this._detachmentScenario(viewArmy, preview.lineups.B, catalogById);
      const saved = normalizeDetachmentLineups(army.detachmentLineups, options);
      const library = normalizeLineupLibrary(army.lineupLibrary, options, saved);
      const slot = preview.editing;
      const draft = preview.lineups[slot];
      const metadata = preview.metadata[slot];
      const preset = library.presets.find(({ id }) => id === preview.presetIds[slot]);
      const choices = [{ label: 'Lineup A', scenario: left }, { label: 'Lineup B', scenario: right }];
      const describeWarnings = (key, scenario) => {
        const messages = [...new Set([...scenario.impacts.map(({ unit, message }) => `${unit} · ${message}`), ...scenario.validation.issues])];
        return messages.length ? `<details class="bf-lineup-warnings" data-bf-preview-detail="${key}-warnings"><summary>Lineup ${key} roster warnings (${messages.length})</summary>
          <ul class="bf-preview-issues">${messages.map((issue) => `<li>${esc(issue)}</li>`).join('')}</ul></details>` : '';
      };
      const savedLabel = (key) => {
        const named = library.presets.find(({ id }) => id === preview.presetIds[key]);
        const status = saved[key]?.join() === preview.lineups[key].join() && library.slots[key] === named?.id ? 'saved' : 'draft';
        return named ? `${named.name} · ${status}` : status;
      };
      return `<dialog class="bf-switch-dialog" id="bfDetachmentPreview" aria-labelledby="bfSwitchTitle">
        <header><h3 id="bfSwitchTitle">Saved A/B detachment lineups</h3></header>
        <div class="bf-switch-content">
          ${this._comparisonSizeField(army, preview)}
          <div class="bf-planning-tools">
            ${this._renderBattleSizeMatrix(army, catalogById, choices, viewArmy.battleSize, preview.openDetails?.has('battle-size-matrix'))}
            ${this._renderLineupImpact(choices, validateArmy(viewArmy, catalogById, this.CODEX))}
          </div>
          <button type="button" class="btn btn-sm" data-bf-toggle-lineup-editor aria-expanded="${preview.editOpen}"
            aria-controls="bfLineupEditor">${preview.editOpen ? 'Hide lineup editor' : 'Edit lineups'}</button>
          <div id="bfLineupEditor" ${preview.editOpen ? '' : 'hidden'}>
          <div class="bf-lineup-controls">
            <label class="bf-field-lbl">Edit lineup
              <select id="selBfEditLineup"><option ${slot === 'A' ? 'selected' : ''}>A</option><option ${slot === 'B' ? 'selected' : ''}>B</option></select>
            </label>
            <button type="button" class="btn btn-sm" data-bf-lineup-current>Use active detachments</button>
          </div>
          <label class="bf-field-lbl">Load named lineup into ${slot}
            <select id="selBfLineupPreset"><option value="">${library.presets.length ? 'Choose saved lineup…' : 'No named lineups yet'}</option>
              ${library.presets.map(({ id, name }) => `<option value="${esc(id)}" ${id === preset?.id ? 'selected' : ''}>${esc(name)}</option>`).join('')}
            </select></label>
          <ul class="bf-lineup-editor">${draft.map((id) => `<li><span>${esc(available.get(id)?.name || id)}</span>
            <button type="button" class="btn btn-sm" data-bf-lineup-remove="${esc(id)}" ${draft.length === 1 ? 'disabled' : ''}
              aria-label="Remove ${esc(available.get(id)?.name || id)} from lineup ${slot}">Remove</button></li>`).join('')}</ul>
          <div class="bf-lineup-controls">
            <label class="bf-field-lbl">Add to lineup ${slot}
              <select id="selBfAddLineupDetachment" ${draft.length >= 4 ? 'disabled' : ''}><option value="">Choose detachment…</option>
                ${options.filter((det) => !draft.includes(det.id)).map((det) => `<option value="${esc(det.id)}">${esc(det.name)} · ${getDetachmentDp(det)} DP</option>`).join('')}
              </select>
            </label>
            <button type="button" class="btn btn-sm btn-primary" data-bf-save-lineup>Save lineup ${slot}</button>
          </div>
          <details class="bf-planning-panel" data-bf-preview-detail="named-lineup"><summary>Name or duplicate lineup ${slot}</summary>
            <label class="bf-field-lbl">Lineup name<input id="inpBfLineupName" maxlength="48" value="${esc(metadata.name)}" /></label>
            <label class="bf-field-lbl">Note (optional)<textarea id="inpBfLineupNote" maxlength="180" rows="2">${esc(metadata.note)}</textarea></label>
            <div class="bf-lineup-controls">
              ${preset ? '<button type="button" class="btn btn-sm" data-bf-lineup-library="update">Update named lineup</button>' : ''}
              <button type="button" class="btn btn-sm" data-bf-lineup-library="copy" ${library.presets.length >= MAX_LINEUP_PRESETS ? 'disabled' : ''}>${preset ? 'Save as copy' : 'Save named lineup'}</button>
              ${preset ? `<button type="button" class="btn btn-sm" data-bf-lineup-library="remove">${preview.removePreset === preset.id ? 'Confirm remove' : 'Remove preset'}</button>` : ''}
            </div>
            ${library.presets.length >= MAX_LINEUP_PRESETS ? `<small>${MAX_LINEUP_PRESETS} named lineups saved. Remove one to save another.</small>` : ''}
          </details>
          </div>
          <label class="bf-differences-toggle"><input type="checkbox" id="chkBfDifferencesOnly" ${preview.differencesOnly ? 'checked' : ''}/> Differences only</label>
          ${this._renderComparisonColumns(left, right, `A · ${savedLabel('A')}`, `B · ${savedLabel('B')}`, preview.differencesOnly)}
          ${describeWarnings('A', left)}${describeWarnings('B', right)}
        </div>
        <footer>
          <button type="button" class="btn" data-bf-close-switch autofocus>Close</button>
          <button type="button" class="btn" data-bf-review-lineup="A" aria-label="Review applying A" ${preview.lineups.A.join() === preview.previous.join() ? 'disabled' : ''}>Review A</button>
          <button type="button" class="btn btn-primary" data-bf-review-lineup="B" aria-label="Review applying B" ${preview.lineups.B.join() === preview.previous.join() ? 'disabled' : ''}>Review B</button>
        </footer>
      </dialog>`;
    }

    _applyDetachmentPreview(army) {
      const preview = this.detachmentPreview;
      if (!preview || preview.armyId !== army.id ||
          getSelectedDetachments(army, this.CODEX).map((det) => det.id).join() !== preview.previous.join()) return;
      const next = this._detachmentScenario(army, preview.ids, this._getCatalogMap());
      if (!next.changed || next.validation.dpOverBudget || getDetachmentConflicts(next.next).length ||
          next.next.map(({ id }) => id).join() !== preview.ids.join()) return;
      const trigger = preview.trigger;
      army.detachmentIds = [...preview.ids];
      army.detachmentId = preview.ids[0];
      for (const entry of army.entries) {
        if (next.removedEnh.some((enh) => enh.entryId === entry.entryId)) entry.enhancementId = null;
      }
      army.detachmentUndo = { faction: army.faction, previous: preview.previous,
        ids: preview.ids, removedEnh: next.removedEnh, impacts: next.impacts };
      this.detachmentPreview = null;
      this._saveArmies();
      this.render();
      (this.container.querySelector(trigger) || this.container.querySelector('#selBfDetachment'))?.focus({ preventScroll: true });
      this.onToast('Detachments updated. Undo switch is available.');
    }

    _undoDetachmentSwitch(army) {
      const previous = this._getDetachmentUndo(army, getSelectedDetachments(army, this.CODEX));
      if (!previous || !this._canUndoDetachmentSwitch(army, previous)) return;
      army.detachmentIds = [...previous.previous];
      army.detachmentId = previous.previous[0];
      const used = new Set(army.entries.map((entry) => entry.enhancementId).filter(Boolean));
      const maximum = (BATTLE_SIZES.find(({ id }) => id === army.battleSize) || BATTLE_SIZES[1]).enhLimit;
      let skipped = 0;
      for (const { entryId, id } of previous.removedEnh) {
        const entry = army.entries.find((row) => row.entryId === entryId);
        if (!entry) continue;
        if (entry.enhancementId || used.has(id) || used.size >= maximum) {
          skipped++;
          continue;
        }
        entry.enhancementId = id;
        used.add(id);
      }
      delete army.detachmentUndo;
      this._saveArmies();
      this.render();
      this.container.querySelector('#selBfDetachment')?.focus({ preventScroll: true });
      this.onToast(skipped ? 'Detachment switch undone. Some enhancements could not be restored.' : 'Detachment switch undone.');
    }

    _getDetachmentUndo(army, detachments) {
      const history = army.detachmentUndo;
      if (!history || history.faction !== army.faction || !Array.isArray(history.ids) ||
          !Array.isArray(history.previous) || !history.previous.length || !Array.isArray(history.removedEnh) ||
          !Array.isArray(history.impacts) || history.ids.join() !== detachments.map((det) => det.id).join()) return null;
      const available = new Set(getDetachmentsForFaction(this.CODEX, army.faction).map(({ id }) => id));
      if (!history.previous.every((id) => available.has(id)) ||
          !history.removedEnh.every((item) => item && typeof item.entryId === 'string' && typeof item.id === 'string') ||
          !history.impacts.every((item) => item && typeof item.entryId === 'string' && typeof item.message === 'string' &&
            ['', 'enh', 'warlord'].includes(item.target))) return null;
      return history;
    }

    _canUndoDetachmentSwitch(army, history) {
      return !getDetachmentBudget({ ...army, detachmentIds: history.previous }, this.CODEX).overBudget;
    }

    _renderDetachmentPreview(army, catalogById, current) {
      const preview = this.detachmentPreview;
      if (!preview || preview.armyId !== army.id) return '';
      if (preview.lineups) return this._renderSavedLineups(army, catalogById, preview);
      const viewArmy = { ...army, battleSize: preview.battleSize || army.battleSize };
      const proposed = this._detachmentScenario(viewArmy, preview.ids, catalogById);
      const savedScenario = viewArmy.battleSize === army.battleSize ? proposed : this._detachmentScenario(army, preview.ids, catalogById);
      const overSavedBudget = savedScenario.validation.dpOverBudget;
      const conflicts = getDetachmentConflicts(savedScenario.next);
      const canApply = proposed.changed && !overSavedBudget && !conflicts.length;
      const comparisonBaseline = preview.battleSize ? validateArmy(viewArmy, catalogById, this.CODEX) : current;
      const alternate = preview.compareIds.length ? this._detachmentScenario(viewArmy, preview.compareIds, catalogById)
        : { proposed: viewArmy, next: current.detachments, validation: comparisonBaseline, impacts: [] };
      const choices = [{ label: preview.compareIds.length ? 'Alternative' : 'Current', scenario: alternate }, { label: 'Proposed', scenario: proposed }];
      const describeImpacts = (impacts) => `<ul class="bf-preview-issues">${impacts.map(({ unit, message }) =>
        `<li><strong>${esc(unit)}</strong> · ${esc(message)}</li>`).join('')}</ul>`;
      const added = proposed.next.filter((det) => !preview.previous.includes(det.id));
      const removed = current.detachments.filter((det) => !preview.ids.includes(det.id));
      const scenarioIssues = ({ validation, impacts }, baseline) => validation.issues.filter((issue) => !baseline.issues.includes(issue) &&
        !impacts.some(({ message }) => message === issue));
      const newIssues = scenarioIssues(savedScenario, current);
      const alternateIssues = scenarioIssues(alternate, comparisonBaseline);
      const changeCount = savedScenario.impacts.length + newIssues.length;
      const options = getDetachmentsForFaction(this.CODEX, army.faction);
      const compareValue = preview.compareIds.join(',');
      const customComparison = preview.compareIds.length > 1;
      return `<dialog class="bf-switch-dialog" id="bfDetachmentPreview" aria-labelledby="bfSwitchTitle">
        <header><h3 id="bfSwitchTitle">Detachment switch preview</h3></header>
        <div class="bf-switch-content">
          ${added.length ? `<p><strong>Adds</strong> ${esc(added.map((det) => det.name).join(', '))}</p>` : ''}
          ${removed.length ? `<p><strong>Removes</strong> ${esc(removed.map((det) => det.name).join(', '))}</p>` : ''}
          ${changeCount ? `<button type="button" class="btn btn-sm" data-bf-preview-impacts>Review ${changeCount} roster ${changeCount === 1 ? 'change' : 'changes'} ↓</button>` : ''}
          ${this._comparisonSizeField(army, preview)}
          <div class="bf-planning-tools">
            ${this._renderBattleSizeMatrix(army, catalogById, choices, viewArmy.battleSize, preview.openDetails?.has('battle-size-matrix'))}
            ${this._renderLineupImpact(choices, comparisonBaseline)}
          </div>
          <label class="bf-field-lbl">Compare with
            <select id="selBfCompareDetachment">
              <option value="">Current detachments</option>
              ${customComparison ? `<option value="${esc(compareValue)}" selected>Previous proposal (${preview.compareIds.length} detachments)</option>` : ''}
              ${options.filter((det) => preview.ids.length !== 1 || det.id !== preview.ids[0]).map((det) =>
                `<option value="${esc(det.id)}" ${compareValue === det.id ? 'selected' : ''}>${esc(det.name)}</option>`).join('')}
            </select>
          </label>
          ${compareValue ? '<button type="button" class="btn btn-sm" data-bf-use-alternative>Make alternative the proposed switch</button>' : ''}
          <label class="bf-differences-toggle"><input type="checkbox" id="chkBfDifferencesOnly" ${preview.differencesOnly ? 'checked' : ''}/> Differences only</label>
          ${this._renderComparisonColumns(alternate, proposed, compareValue ? 'Alternative' : 'Current', 'Proposed', preview.differencesOnly)}
          ${proposed.changed && overSavedBudget ? '<p class="bf-add-issue">This lineup is over your saved army size’s detachment budget.</p>' : ''}
          ${conflicts.length ? '<p class="bf-add-issue">The proposed detachments share an exclusive tag. Edit the lineup to resolve the conflict.</p>' : ''}
          ${changeCount ? `<section class="bf-preview-roster-changes" tabindex="-1">
            <h4>Proposed roster changes${preview.battleSize ? ` at ${esc(current.sizeLabel)}` : ''}</h4>
            ${savedScenario.impacts.length ? describeImpacts(savedScenario.impacts) : ''}
            ${newIssues.length ? `<ul class="bf-preview-issues" aria-label="New roster warnings">${newIssues.map((issue) => `<li>${esc(issue)}</li>`).join('')}</ul>` : ''}
          </section>` : ''}
          ${alternate.impacts.length || alternateIssues.length ? `<section class="bf-preview-roster-changes">
            <h4>Alternative roster changes</h4>${alternate.impacts.length ? describeImpacts(alternate.impacts) : ''}
            ${alternateIssues.length ? `<ul class="bf-preview-issues">${alternateIssues.map((issue) => `<li>${esc(issue)}</li>`).join('')}</ul>` : ''}
          </section>` : ''}
        </div>
        <footer>
          <button type="button" class="btn" data-bf-close-switch autofocus>Cancel</button>
          <button type="button" class="btn btn-primary" data-bf-apply-switch ${canApply ? '' : 'disabled'}>Apply switch</button>
        </footer>
      </dialog>`;
    }

    _renderDetachmentReview(army, catalogById, detachments) {
      const history = this._getDetachmentUndo(army, detachments);
      if (!history) return '';
      const allies = getActiveAlliedRules(detachments);
      const canUndo = this._canUndoDetachmentSwitch(army, history);
      const entries = new Map(army.entries.map((entry) => [entry.entryId, entry]));
      const impacts = history.impacts.filter(({ entryId, target }) => {
        const entry = entries.get(entryId);
        const unit = entry && catalogById.get(entry.unitId);
        if (!unit) return false;
        if (target === 'enh') return !entry.enhancementId;
        if (target === 'warlord') return entry.isWarlord && (!canSetUnitWarlord(unit, army.faction, detachments, allies) ||
          detachments.some((det) => {
            const choices = det.specialMustering?.requireOneOfWarlord;
            return choices?.length && !choices.some((name) => normNameKey('', name) === normNameKey('', unit.name));
          }));
        return Boolean(getUnitDetachmentIssue(unit, army.faction, detachments, allies));
      });
      return `<div class="bf-switch-review">
        <div><strong>${impacts.length ? 'Review affected roster entries' : 'Detachments updated'}</strong>
          <button type="button" class="btn btn-sm" data-bf-undo-switch
            ${canUndo ? '' : 'disabled aria-describedby="bf-undo-budget"'}>Undo switch</button></div>
        ${canUndo ? '' : '<p class="bf-add-issue" id="bf-undo-budget">The previous lineup is over the current Detachment Point budget. Change the battle size to undo.</p>'}
        ${impacts.length ? `<ul>${impacts.map(({ entryId, unit, message, target }) =>
          `<li><button type="button" class="btn btn-sm" data-bf-review-entry="${esc(entryId)}" data-bf-review-target="${esc(target)}">${esc(unit)} ↘</button>
            <span>${esc(message.replace(' will be removed.', ' was removed.'))}</span></li>`).join('')}</ul>` : ''}
      </div>`;
    }

    _unitAddIssue(army, unit, entry, catalogById) {
      const detachments = getSelectedDetachments(army, this.CODEX);
      const issue = getUnitDetachmentIssue(unit, army.faction, detachments, getActiveAlliedRules(detachments));
      if (issue) return issue;
      const copies = (army.entries || []).filter((row) => getUnitCopyKey(catalogById.get(row.unitId)) === getUnitCopyKey(unit)).length;
      const points = computeEntryPoints(entry, unit, this.CODEX, detachments, { copyIndex: copies + 1, armyFaction: army.faction });
      return getAlliedAllowance(buildAlliedPools(army, catalogById, this.CODEX, detachments), unit, points).blockers.join(' ');
    }

    _makeRosterEntry(unit, models, isWarlord = false) {
      return {
        entryId: 'e-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
        unitId: unit.id,
        models,
        savedModels: models,
        savedBasePts: computeBaseUnitPoints({ models }, unit, this.CODEX),
        isWarlord,
        enhancementId: null
      };
    }

    _allyChangeContext(army, catalogById) {
      const dets = getSelectedDetachments(army, this.CODEX);
      const pools = buildAlliedPools(army, catalogById, this.CODEX, dets);
      const baseline = new Map(alliedOverages(pools).map(({ id, excess }) => [id, excess]));
      const total = (roster) => {
        const copies = buildEntryCopyIndexMap(roster, catalogById);
        return roster.entries.reduce((sum, entry) => {
          const profile = catalogById.get(entry.unitId);
          return sum + (profile ? computeEntryPoints(entry, profile, this.CODEX, dets,
            { armyFaction: roster.faction, copyIndex: copies.get(entry.entryId) }) : 0);
        }, 0);
      };
      const before = total(army);
      const armyLimit = (BATTLE_SIZES.find(({ id }) => id === army.battleSize) || BATTLE_SIZES[1]).limit;
      return { dets, rules: getActiveAlliedRules(dets), pools, baseline, total, before, armyLimit };
    }

    _projectAllyChanges(army, changes, catalogById, context) {
      const { dets, rules, pools, baseline, total, before, armyLimit } = context;
      const removed = new Set(changes.map(({ entry }) => entry.entryId));
      const kept = army.entries.filter(({ entryId }) => !removed.has(entryId));
      const incoming = changes.flatMap(({ unit, models }, index) => unit ? [{ entryId: `ally-plan-${index}`, unitId: unit.id, models }] : []);
      const entries = [...kept.map((entry) => ({ ...entry,
        ...(removed.has(entry.attachedToEntryId) ? { attachedToEntryId: null } : {}),
        ...(removed.has(entry.embarkedInEntryId) ? { embarkedInEntryId: null } : {})
      })), ...incoming];
      const next = { ...army, entries };
      const after = total(next);
      const projected = buildAlliedPools(next, catalogById, this.CODEX, dets);
      const overages = alliedOverages(projected);
      const blockers = overages.filter(({ id, excess }) => excess > (baseline.get(id) || 0)).map(({ reason }) => reason);
      for (const { unit } of changes) {
        if (!unit) continue;
        const issue = getUnitDetachmentIssue(unit, army.faction, dets, rules);
        if (issue || !pools.some((pool) => pool.matches(unit))) blockers.push(issue || `${unit.name} has no active ally allowance.`);
        const copyKey = getUnitCopyKey(unit);
        if (entries.filter((row) => getUnitCopyKey(catalogById.get(row.unitId)) === copyKey).length >
            getUnitMaxCopies(unit, next, this.CODEX, catalogById, dets).max) blockers.push(`${unit.name} is already at its copy limit.`);
      }
      if (after > armyLimit && after > before) blockers.push(`This would put the army ${after - armyLimit} pts over its battle-size limit.`);
      const linked = [];
      if (changes.some(({ entry }) => entry.isWarlord)) linked.push('Choose another Warlord after the change.');
      if (changes.some(({ entry }) => entry.attachedToEntryId)) linked.push('Outgoing allies will leave their bodyguards.');
      if (changes.some(({ entry }) => entry.embarkedInEntryId)) linked.push('Outgoing allies will leave their transports.');
      if (kept.some((row) => removed.has(row.attachedToEntryId))) linked.push('Attached leaders will become unattached.');
      if (kept.some((row) => removed.has(row.embarkedInEntryId))) linked.push('Embarked passengers will be disembarked.');
      const budgets = pools.filter((pool) => pool.entries.some(({ entry }) => removed.has(entry.entryId)) ||
        changes.some(({ unit }) => unit && pool.matches(unit))).map((pool) => ({ key: pool.key, label: pool.label,
        before: alliedPoolSummary(pool), after: alliedPoolSummary(projected.find(({ key }) => key === pool.key)) }));
      return { entries, incoming, blockers: [...new Set(blockers)], overages, linked, before, after, armyLimit, budgets };
    }

    _allySwapOptions(army, unit, catalogById, outgoingId, context = this._allyChangeContext(army, catalogById)) {
      const { dets, rules, pools } = context;
      if (getUnitDetachmentIssue(unit, army.faction, dets, rules)) return [];
      const matching = pools.filter((pool) => pool.matches(unit));
      const candidates = new Map(matching.flatMap((pool) => pool.entries.map((row) => [row.entry.entryId, row])));
      const models = getCostTiersForUnit(this.CODEX, unit)[0]?.models || unit.models || 1;
      const slotsFor = (pool, profile) => {
        const words = new Set(unitKeywords(profile).map((word) => word.toUpperCase()));
        if (pool.godCounts) return `${PACT_GODS.filter((god) => words.has(god.toUpperCase())).join(',')}:${words.has('BATTLELINE')}`;
        const slot = pool.slot?.(profile, words);
        return slot && Object.hasOwn(pool.caps, slot) ? slot : classifyUnitRole(profile);
      };
      return [...candidates.values()].filter(({ entry }) => entry.unitId !== unit.id && (!outgoingId || entry.entryId === outgoingId))
        .map(({ entry, unit: outgoing, points }) => {
          const projection = this._projectAllyChanges(army, [{ entry, unit, models }], catalogById, context);
          const sameSlot = matching.some((pool) => pool.matches(outgoing) && slotsFor(pool, outgoing) === slotsFor(pool, unit));
          const copies = buildEntryCopyIndexMap({ ...army, entries: projection.entries }, catalogById);
          const replacementPts = computeEntryPoints({ models }, unit, this.CODEX, dets,
            { copyIndex: copies.get(projection.incoming[0].entryId), armyFaction: army.faction });
          const fits = !projection.blockers.length && projection.after <= projection.armyLimit &&
            !projection.overages.some(({ key }) => projection.budgets.some((budget) => budget.key === key));
          return { ...projection, entry, outgoing, models, sameSlot, points, replacementPts, fits };
        });
    }

    _renderAllySwap(army, catalogById) {
      const swap = this.allySwap;
      const unit = swap?.armyId === army.id && catalogById.get(swap.unitId);
      if (!unit) return '';
      const options = this._allySwapOptions(army, unit, catalogById, swap.replacing);
      const proposed = options.find(({ entry }) => entry.entryId === swap.outgoing) || options.find(({ fits }) => fits) ||
        options.find(({ blockers }) => !blockers.length) || options[0];
      const labels = new Map(this._alliedRosterRows(army, catalogById, []).map(({ entry, label }) => [entry.entryId, label]));
      const outgoingName = ({ entry, outgoing }) => labels.get(entry.entryId) || outgoing.name;
      return `<dialog class="bf-switch-dialog" id="bfAllySwapPreview" aria-labelledby="bfAllySwapTitle">
        <header><h3 id="bfAllySwapTitle">Ally swap preview</h3></header>
        <div class="bf-switch-content">
          <p><strong>Adds</strong> ${esc(unit.name)}${proposed ? ` · ${proposed.models} model${proposed.models === 1 ? '' : 's'}` : ''}</p>
          ${proposed ? `
            ${swap.replacing ? `<p><strong>Replaces</strong> ${esc(outgoingName(proposed))} · ${proposed.entry.models} model${proposed.entry.models === 1 ? '' : 's'}</p>` : `<label class="bf-field-lbl">Replace ally
              <select id="selBfOutgoingAlly">${options.map((option) => `<option value="${esc(option.entry.entryId)}"
                ${option === proposed ? 'selected' : ''}>${esc(outgoingName(option))} · ${option.entry.models} model${option.entry.models === 1 ? '' : 's'}${option.blockers.length ? ' · unavailable' : ''}</option>`).join('')}</select>
            </label>`}
            <p><strong>Army points</strong> ${proposed.before.toLocaleString()} → ${proposed.after.toLocaleString()} <span class="bf-compare-size-note">/ ${proposed.armyLimit.toLocaleString()} pts</span></p>
            ${proposed.budgets.map((budget) => `<p><strong>${esc(budget.label)}</strong> · ${esc(budget.before)} → ${esc(budget.after || '')}</p>`).join('')}
            ${proposed.linked.map((message) => `<p>${esc(message)}</p>`).join('')}
            ${proposed.blockers.map((message) => `<p class="bf-add-issue">${esc(message)}</p>`).join('')}
            ${!proposed.fits && !proposed.blockers.length ? '<p class="bf-add-issue">At least one affected limit will still be exceeded after this swap.</p>' : ''}
          ` : '<p>None of your current allies can be replaced with this unit under the same ally rule.</p>'}
        </div>
        <footer>
          <button type="button" class="btn" data-bf-close-ally-swap autofocus>Cancel</button>
          <button type="button" class="btn btn-primary" data-bf-confirm-ally-swap="${esc(proposed?.entry.entryId || '')}"
            ${!proposed || proposed.blockers.length ? 'disabled' : ''}>Confirm swap</button>
        </footer>
      </dialog>`;
    }

    _closeAllySwap() {
      const id = this.allySwap?.unitId;
      this.allySwap = null;
      this.container.querySelector('#bfAllySwapPreview')?.remove();
      const trigger = id && this.container.querySelector(`[data-bf-preview-ally-swap="${CSS.escape(id)}"]`);
      (trigger || this.container.querySelector('#inpBfUnitSearch'))?.focus({ preventScroll: true });
    }

    _confirmAllySwap(army, entryId, catalogById) {
      const swap = this.allySwap;
      const unit = swap?.armyId === army.id && catalogById.get(swap.unitId);
      if (!unit || (swap.replacing && entryId !== swap.replacing)) return;
      const [option] = this._allySwapOptions(army, unit, catalogById, entryId);
      if (!option || option.blockers.length) return;
      army.entries = [...option.entries.slice(0, -1), this._makeRosterEntry(unit, option.models)];
      this.allySwap = null;
      if (this.allyBrowser?.outgoing === entryId) this.allyBrowser.outgoing = null;
      this._saveArmies();
      this.render();
      const roster = this.container.querySelector('#bfAllyRoster');
      roster?.focus({ preventScroll: true });
      roster?.scrollIntoView({ block: 'start' });
      this.onToast(`Swapped ${option.outgoing.name} for ${unit.name}.`);
    }

    _alliedRosterRows(army, catalogById, pools) {
      const counted = new Set(pools.flatMap((pool) => pool.entries.map(({ entry }) => entry.entryId)));
      const rows = army.entries.flatMap((entry) => {
        const unit = catalogById.get(entry.unitId);
        return unit && (counted.has(entry.entryId) || !isNativeUnit(unit, army.faction) ||
          unitKeywords(unit).some((word) => EMBEDDED_ALLY_KEYWORDS.has(word.toUpperCase()))) ? [{ entry, unit }] : [];
      });
      const totals = new Map();
      const seen = new Map();
      for (const { unit } of rows) totals.set(unit.name, (totals.get(unit.name) || 0) + 1);
      return rows.map(({ entry, unit }) => {
        const index = (seen.get(unit.name) || 0) + 1;
        seen.set(unit.name, index);
        return { entry, unit, label: totals.get(unit.name) > 1 ? `${unit.name} · Unit ${index}` : unit.name };
      });
    }

    _allyRepairCandidates(army, catalogById, context, outgoing, query = '') {
      const q = query.trim().toLowerCase();
      return [...catalogById.values()].filter((unit) => unit.id !== outgoing?.unitId &&
        (this.includeLegends || !unit.isLegends) && (!q || `${unit.name} ${unit.faction}`.toLowerCase().includes(q)) &&
        context.pools.some((pool) => pool.matches(unit)) && !getUnitDetachmentIssue(unit, army.faction, context.dets, context.rules))
        .sort((a, b) => a.name.localeCompare(b.name));
    }

    _allyRepairActionOptions(army, catalogById, context, entry, draft) {
      const selected = draft.actions.get(entry.entryId) || '';
      let choices = this._allyRepairCandidates(army, catalogById, context, entry, draft.search);
      if (selected && selected !== 'remove' && !choices.some(({ id }) => selected === id)) {
        const active = catalogById.get(selected);
        if (active) choices = [active, ...choices];
      }
      return `<option value="">Keep this ally</option><option value="remove" ${selected === 'remove' ? 'selected' : ''}>Remove from roster</option>
        ${draft.search.trim() && !choices.length ? '<option disabled>No matching replacements</option>' : ''}
        ${choices.map(({ id, name }) => `<option value="${esc(id)}" ${selected === id ? 'selected' : ''}>Replace with ${esc(name)}</option>`).join('')}`;
    }

    _allyRepairChanges(rows, draft, catalogById) {
      return rows.flatMap(({ entry, unit: outgoing, label }) => {
        const action = draft.actions.get(entry.entryId);
        const unit = action && action !== 'remove' ? catalogById.get(action) : null;
        const models = unit && (getCostTiersForUnit(this.CODEX, unit)[0]?.models || unit.models || 1);
        return action === 'remove' || unit ? [{ entry, outgoing, label, unit, models }] : [];
      });
    }

    _renderAllyRepair(army, catalogById) {
      const draft = this.allyRepair;
      if (draft?.armyId !== army.id) return '';
      const context = this._allyChangeContext(army, catalogById);
      const rows = this._alliedRosterRows(army, catalogById, context.pools);
      const entry = (rows.find(({ entry }) => entry.entryId === draft.entryId) || rows[0])?.entry;
      if (!entry) return '';
      const changes = this._allyRepairChanges(rows, draft, catalogById);
      const result = this._projectAllyChanges(army, changes, catalogById, context);
      const changedIds = new Set(changes.map(({ entry }) => entry.entryId));
      const remaining = [...result.overages.map(({ reason }) => reason), ...rows.filter(({ entry }) => !changedIds.has(entry.entryId))
        .map(({ unit }) => getUnitDetachmentIssue(unit, army.faction, context.dets, context.rules)).filter(Boolean)];
      return `<dialog class="bf-switch-dialog" id="bfAllyRepair" aria-labelledby="bfRepairTitle">
        <header><h3 id="bfRepairTitle">Ally repair preview</h3></header>
        <div class="bf-switch-content">
          <label class="bf-field-lbl">Plan a change for<select id="selBfRepairEntry">${rows.map(({ entry: row, label }) =>
            `<option value="${esc(row.entryId)}" ${row === entry ? 'selected' : ''}>${esc(label)} · ${row.models} model${row.models === 1 ? '' : 's'}${draft.actions.has(row.entryId) ? ' · planned' : ''}</option>`).join('')}</select></label>
          <label class="bf-field-lbl">Find a replacement<input id="inpBfRepairSearch" value="${esc(draft.search)}" placeholder="Search eligible allies…" /></label>
          <label class="bf-field-lbl"><span id="bfRepairActionLabel">Action</span><select id="selBfRepairAction" aria-labelledby="bfRepairActionLabel">${this._allyRepairActionOptions(army, catalogById, context, entry, draft)}</select></label>
          <h4>Planned changes (${changes.length})</h4>
          ${changes.length ? `<ul class="bf-impact-list bf-repair-edits">${changes.map(({ entry, label, unit, models }) => `<li>
            <div><button type="button" class="bf-ally-unit-link" data-bf-edit-repair-row="${esc(entry.entryId)}">${esc(label)}</button>
            <span>${unit ? `Replace with ${esc(unit.name)} · ${models} model${models === 1 ? '' : 's'}` : 'Remove from roster'}</span></div>
            <button type="button" class="btn btn-sm" data-bf-clear-repair-row="${esc(entry.entryId)}" aria-label="Clear change for ${esc(label)}">Clear</button></li>`).join('')}</ul>` : '<p>Choose a removal or replacement to start.</p>'}
          <p><strong>Army points</strong> ${result.before.toLocaleString()} → ${result.after.toLocaleString()} / ${result.armyLimit.toLocaleString()} pts</p>
          ${result.budgets.map((budget) => `<p><strong>${esc(budget.label)}</strong> · ${esc(budget.before)} → ${esc(budget.after)}</p>`).join('')}
          ${remaining.length ? `<details class="bf-planning-panel" id="bfRemainingAllyIssues"><summary>Remaining ally issues (${remaining.length})</summary><ul class="bf-preview-issues">
            ${remaining.map((issue) => `<li>${esc(issue)}</li>`).join('')}</ul></details>` : ''}
          ${result.linked.map((message) => `<p>${esc(message)}</p>`).join('')}
          ${result.blockers.map((message) => `<p class="bf-add-issue">${esc(message)}</p>`).join('')}
        </div>
        <footer><button type="button" class="btn" data-bf-close-repair autofocus>Cancel</button>
          <button type="button" class="btn btn-primary" data-bf-confirm-repair ${!changes.length || result.blockers.length ? 'disabled' : ''}>Apply ally changes</button></footer>
      </dialog>`;
    }

    _closeAllyRepair() {
      this.allyRepair = null;
      this.container.querySelector('#bfAllyRepair')?.remove();
      this.container.querySelector('[data-bf-open-repair]')?.focus({ preventScroll: true });
    }

    _confirmAllyRepair(army, catalogById) {
      const draft = this.allyRepair;
      if (draft?.armyId !== army.id) return;
      const context = this._allyChangeContext(army, catalogById);
      const rows = this._alliedRosterRows(army, catalogById, context.pools);
      const changes = this._allyRepairChanges(rows, draft, catalogById);
      if (!changes.length || changes.length !== draft.actions.size) return;
      const result = this._projectAllyChanges(army, changes, catalogById, context);
      if (result.blockers.length) return;
      const previous = army.entries;
      const keptCount = result.entries.length - result.incoming.length;
      const additions = changes.flatMap(({ unit, models }) => unit ? [this._makeRosterEntry(unit, models)] : []);
      army.entries = [...result.entries.slice(0, keptCount), ...additions];
      army.allyRepairUndo = { previous, after: JSON.stringify(army.entries) };
      this.allyRepair = null;
      this.allyBrowser = null;
      this._saveArmies();
      this.render();
      const undo = this.container.querySelector('[data-bf-undo-repair]');
      undo?.focus({ preventScroll: true });
      undo?.scrollIntoView({ block: 'center' });
      this.onToast(`Applied ${changes.length} ally ${changes.length === 1 ? 'change' : 'changes'}.`);
    }

    _renderAlliedRoster(army, validation, catalogById) {
      const relevant = validation.allyPools.filter((pool) => pool.detachment || pool.entries.length);
      const rules = getActiveAlliedRules(validation.detachments);
      const blocked = (unit) => getUnitDetachmentIssue(unit, army.faction, validation.detachments, rules);
      const counted = new Set(relevant.flatMap((pool) => pool.entries.map(({ entry }) => entry.entryId)));
      const rows = this._alliedRosterRows(army, catalogById, relevant);
      const labels = new Map(rows.map(({ entry, label }) => [entry.entryId, label]));
      const unsupported = rows.filter(({ entry }) => !counted.has(entry.entryId));
      const undo = this._allyRepairUndoEntries(army);
      return `<section class="bf-allied-roster" id="bfAllyRoster" tabindex="-1" aria-labelledby="bfAllyRosterTitle">
        <div class="bf-allied-roster-head"><h3 id="bfAllyRosterTitle">Allied roster</h3>
          ${validation.allyPools.length ? '<button type="button" class="btn btn-sm" data-bf-browse-ally-pool="">Browse all allies</button>' : ''}</div>
        ${rows.length || army.allyRepairUndo ? `<div class="bf-lineup-controls">
          ${rows.length ? `<button type="button" class="btn btn-sm" data-bf-open-repair="${esc((unsupported[0] || rows[0]).entry.entryId)}">Plan ally repair</button>` : ''}
          ${army.allyRepairUndo ? `<button type="button" class="btn btn-sm" data-bf-undo-repair ${undo ? '' : 'disabled aria-describedby="bfRepairUndoIssue"'}>Undo ally repair</button>` : ''}
        </div>` : ''}
        ${army.allyRepairUndo && !undo ? '<p id="bfRepairUndoIssue">Undo is unavailable because a replacement or affected link changed.</p>' : ''}
        ${relevant.length ? relevant.map((pool) => `<section class="bf-allied-pool">
          <div class="bf-allied-roster-head"><h4>${esc(pool.label)}</h4>
            <button type="button" class="btn btn-sm" data-bf-browse-ally-pool="${esc(pool.key)}">Browse pool</button></div>
          <p>${esc(alliedPoolSummary(pool) || `${pool.points} pts`)}${pool.exclusive ? ' · Choose one unit type' : ''}</p>
          ${pool.entries.length ? `<ul>${pool.entries.map(({ unit, entry, points, slot }) => {
            const issue = blocked(unit);
            const label = labels.get(entry.entryId) || unit.name;
            return `<li>
            <div><button type="button" class="bf-ally-unit-link" data-bf-review-entry="${esc(entry.entryId)}">${esc(label)}</button>
              <small>${entry.models} model${entry.models === 1 ? '' : 's'} · ${points.toLocaleString()} pts${slot ? ` · ${esc(slot)} slot` : ''}</small>
              ${issue ? `<small class="bf-add-issue">${esc(issue)}</small>` : ''}</div>
            <button type="button" class="btn btn-sm" data-bf-browse-ally-pool="${esc(pool.key)}" data-bf-outgoing-ally="${esc(entry.entryId)}"
              aria-label="Find replacements for ${esc(label)}">Find replacements</button>
          </li>`;
          }).join('')}</ul>` : '<p>No allies in this pool.</p>'}
        </section>`).join('') : '<p>No ally pools in use.</p>'}
        ${unsupported.length ? `<section class="bf-allied-pool"><h4>Allies needing review</h4><ul>${unsupported.map(({ entry, unit, label }) => `<li>
          <div><button type="button" class="bf-ally-unit-link" data-bf-review-entry="${esc(entry.entryId)}">${esc(label)}</button>
            <small>${esc(blocked(unit) || 'This unit does not match an active ally pool.')}</small></div>
        </li>`).join('')}</ul></section>` : ''}
      </section>`;
    }

    _allyRepairUndoEntries(army) {
      const undo = army.allyRepairUndo;
      if (!Array.isArray(undo?.previous) || typeof undo.after !== 'string') return null;
      let after;
      try { after = JSON.parse(undo.after); } catch { return null; }
      if (!Array.isArray(after) || [...undo.previous, ...after].some((entry) => !entry?.entryId || !entry.unitId)) return null;
      const previousById = new Map(undo.previous.map((entry) => [entry.entryId, entry]));
      const afterById = new Map(after.map((entry) => [entry.entryId, entry]));
      const added = new Set(after.filter(({ entryId }) => !previousById.has(entryId)).map(({ entryId }) => entryId));
      const restored = new Set(undo.previous.filter(({ entryId }) => !afterById.has(entryId)).map(({ entryId }) => entryId));
      const links = ['attachedToEntryId', 'embarkedInEntryId'];
      const restoreLinks = new Map();
      for (const entry of army.entries) {
        const { entryId } = entry;
        if (restored.has(entryId) || links.some((key) => added.has(entry[key]))) return null;
        const expected = afterById.get(entryId);
        if (added.has(entryId) && JSON.stringify({ ...expected, unitId: migrateLegacyUnitId(expected.unitId) }) !== JSON.stringify(entry)) return null;
        const previous = previousById.get(entryId);
        if (!previous || !expected) continue;
        for (const key of links) {
          if (previous[key] === expected[key]) continue;
          if (entry[key] === previous[key]) continue;
          if (entry[key] !== expected[key]) return null;
          restoreLinks.set(entryId, { ...restoreLinks.get(entryId), [key]: previous[key] });
        }
      }
      const entries = army.entries.filter(({ entryId }) => !added.has(entryId))
        .map((entry) => restoreLinks.has(entry.entryId) ? { ...entry, ...restoreLinks.get(entry.entryId) } : entry);
      const finalIds = new Set([...entries.map(({ entryId }) => entryId), ...restored]);
      let nextId = entries.find(({ entryId }) => !previousById.has(entryId))?.entryId;
      for (const entry of [...undo.previous].reverse()) {
        if (restored.has(entry.entryId)) {
          const restoredEntry = { ...entry, unitId: migrateLegacyUnitId(entry.unitId) };
          for (const key of links) if (restoredEntry[key] && !finalIds.has(restoredEntry[key])) restoredEntry[key] = null;
          const nextIndex = nextId ? entries.findIndex(({ entryId }) => entryId === nextId) : -1;
          entries.splice(nextIndex < 0 ? entries.length : nextIndex, 0, restoredEntry);
        }
        if (finalIds.has(entry.entryId)) nextId = entry.entryId;
      }
      return entries;
    }

    _browseAllyPool(army, key, outgoing) {
      this.allyBrowser = key ? { armyId: army.id, key, outgoing: outgoing || null, filters: {} } : null;
      this.subTab = 'roster';
      this.catalogScope = 'allies';
      this.catalogRole = 'all';
      this.catalogSearch = '';
      this.render();
      const target = this.container.querySelector('#bfAddUnitsTitle');
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'start' });
    }

    _addUnitToArmy(unitId) {
      const army = this.getActiveArmy();
      const map = this._getCatalogMap();
      const unit = map.get(unitId);
      if (!unit) return false;
      const selectedDets = getSelectedDetachments(army, this.CODEX);
      const tiers = getCostTiersForUnit(this.CODEX, unit);
      const defaultModels = tiers[0] ? tiers[0].models : (unit.models || 1);
      const detachmentIssue = this._unitAddIssue(army, unit, { models: defaultModels }, map);
      if (detachmentIssue) {
        this.onToast(detachmentIssue);
        return false;
      }
      const hasWarlord = (army.entries || []).some((e) => e.isWarlord);
      const canAutoWl = canSetUnitWarlord(unit, army.faction, selectedDets, getActiveAlliedRules(selectedDets));
      const autoWarlord = !hasWarlord && canAutoWl;
      army.entries.push(this._makeRosterEntry(unit, defaultModels, autoWarlord));
      this._saveArmies();
      this.render();
      this.onToast(`＋ Added ${unit.name} (${defaultModels} model${defaultModels > 1 ? 's' : ''}) to ${army.name}`);
      return true;
    }

    _bindContainerEvents() {
      if (!this.container || typeof this.container.addEventListener !== 'function') return;

      this.container.addEventListener('click', (e) => {
        const army = this.getActiveArmy();
        const catMap = this._getCatalogMap();
        const selectedDets = getSelectedDetachments(army, this.CODEX);
        const allSelectedEnh = getAllSelectedEnhancements(selectedDets);
        const repair = e.target.closest('[data-bf-open-repair]');
        if (repair) {
          this.allyRepair = { armyId: army.id, entryId: repair.dataset.bfOpenRepair, actions: new Map(), search: '' };
          this.render();
          return;
        }
        if (e.target.closest('[data-bf-close-repair]')) {
          this._closeAllyRepair();
          return;
        }
        if (e.target.closest('[data-bf-confirm-repair]')) {
          this._confirmAllyRepair(army, catMap);
          return;
        }
        if (e.target.closest('[data-bf-undo-repair]')) {
          const entries = this._allyRepairUndoEntries(army);
          if (!entries) return;
          army.entries = entries;
          delete army.allyRepairUndo;
          this._saveArmies();
          this.render();
          this.container.querySelector('[data-bf-open-repair]')?.focus({ preventScroll: true });
          this.onToast('Ally repair undone.');
          return;
        }
        const editRepair = e.target.closest('[data-bf-edit-repair-row]');
        const clearRepair = e.target.closest('[data-bf-clear-repair-row]');
        if ((editRepair || clearRepair) && this.allyRepair?.armyId === army.id) {
          const entryId = editRepair?.dataset.bfEditRepairRow || clearRepair.dataset.bfClearRepairRow;
          if (clearRepair) this.allyRepair.actions.delete(entryId);
          this.allyRepair.entryId = entryId;
          this.allyRepair.search = '';
          this.render();
          const action = this.container.querySelector('#selBfRepairAction');
          action?.focus({ preventScroll: true });
          action?.scrollIntoView({ block: 'nearest' });
          return;
        }
        const sizeRow = e.target.closest('[data-bf-compare-size]');
        if (sizeRow && this.detachmentPreview?.armyId === army.id) {
          const size = sizeRow.dataset.bfCompareSize;
          this.detachmentPreview.battleSize = size === army.battleSize ? '' : size;
          this.render();
          this.container.querySelector(`[data-bf-compare-size="${CSS.escape(size)}"]`)?.focus({ preventScroll: true });
          return;
        }
        if (e.target.closest('[data-bf-return-lineup-impact]') && this.lineupImpactReturn?.armyId === army.id) {
          this.detachmentPreview = this.lineupImpactReturn;
          this.lineupImpactReturn = null;
          const current = selectedDets.map(({ id }) => id);
          this.detachmentPreview.previous = current;
          if (this.detachmentPreview.returnTo) this.detachmentPreview.returnTo.previous = current;
          this.render();
          const linkId = this.detachmentPreview.impactEntryId;
          const link = linkId && this.container.querySelector(`[data-bf-preview-roster-entry="${CSS.escape(linkId)}"]`);
          (link || this.container.querySelector('[data-bf-preview-detail="lineup-impact"] summary'))?.focus({ preventScroll: true });
          return;
        }
        if (e.target.closest('[data-bf-reset-replacement-filters]') && this.allyBrowser?.armyId === army.id) {
          this.allyBrowser.filters = {};
          for (const input of this.container.querySelectorAll('[data-bf-replacement-filter]')) input.checked = false;
          const list = this.container.querySelector('#bfCatalogList');
          if (list) list.innerHTML = this._renderCatalogItemsHTML(army);
          return;
        }
        const browse = e.target.closest('[data-bf-browse-ally-pool]');
        if (browse) {
          this._browseAllyPool(army, browse.dataset.bfBrowseAllyPool, browse.dataset.bfOutgoingAlly);
          return;
        }
        if (e.target.closest('[data-bf-jump-ally-roster]')) {
          const section = this.container.querySelector('#bfAllyRoster');
          section?.focus({ preventScroll: true });
          section?.scrollIntoView({ block: 'start' });
          return;
        }
        const swapAlly = e.target.closest('[data-bf-preview-ally-swap]');
        if (swapAlly) {
          this.allySwap = { armyId: army.id, unitId: swapAlly.dataset.bfPreviewAllySwap,
            replacing: this.allyBrowser?.outgoing || null };
          this.render();
          return;
        }
        if (e.target.closest('[data-bf-close-ally-swap]')) {
          this._closeAllySwap();
          return;
        }
        const confirmSwap = e.target.closest('[data-bf-confirm-ally-swap]');
        if (confirmSwap) {
          this._confirmAllySwap(army, confirmSwap.dataset.bfConfirmAllySwap, catMap);
          return;
        }
        if (e.target.closest('[data-bf-close-switch]')) {
          this._closeDetachmentPreview();
          return;
        }
        if (e.target.closest('[data-bf-apply-switch]')) {
          this._applyDetachmentPreview(army);
          return;
        }
        if (e.target.closest('[data-bf-open-lineups]')) {
          this._openSavedLineups(army);
          return;
        }
        const planner = this.detachmentPreview?.lineups && this.detachmentPreview.armyId === army.id
          ? this.detachmentPreview : null;
        if (planner) {
          const slot = planner.editing;
          const libraryButton = e.target.closest('[data-bf-lineup-library]');
          if (libraryButton) {
            const action = libraryButton.dataset.bfLineupLibrary;
            if (action === 'remove' && planner.removePreset !== planner.presetIds[slot]) {
              planner.removePreset = planner.presetIds[slot];
              this.render();
              this.container.querySelector('[data-bf-lineup-library="remove"]')?.focus({ preventScroll: true });
              return;
            }
            delete planner.removePreset;
            this._saveLineupPreset(army, planner, action);
            return;
          }
          if (e.target.closest('[data-bf-toggle-lineup-editor]')) {
            planner.editOpen = !planner.editOpen;
            this.render();
            this.container.querySelector('[data-bf-toggle-lineup-editor]')?.focus({ preventScroll: true });
            return;
          }
          const remove = e.target.closest('[data-bf-lineup-remove]');
          const reviewLineup = e.target.closest('[data-bf-review-lineup]');
          if (remove && planner.lineups[slot].length > 1) {
            planner.lineups[slot] = planner.lineups[slot].filter((id) => id !== remove.dataset.bfLineupRemove);
            this.render();
            this.container.querySelector('#selBfAddLineupDetachment')?.focus({ preventScroll: true });
            return;
          }
          if (e.target.closest('[data-bf-lineup-current]')) {
            planner.lineups[slot] = selectedDets.map(({ id }) => id);
            delete planner.presetIds[slot];
            planner.metadata[slot] = { name: '', note: '' };
            this.render();
            this.container.querySelector('[data-bf-lineup-current]')?.focus({ preventScroll: true });
            return;
          }
          if (e.target.closest('[data-bf-save-lineup]')) {
            const options = getDetachmentsForFaction(this.CODEX, army.faction);
            const current = normalizeDetachmentLineups(army.detachmentLineups, options);
            const library = normalizeLineupLibrary(army.lineupLibrary, options, current);
            army.detachmentLineups = { ...current, [slot]: [...planner.lineups[slot]] };
            library.slots[slot] = planner.presetIds[slot];
            army.lineupLibrary = normalizeLineupLibrary(library, options, army.detachmentLineups);
            if (!army.lineupLibrary.slots[slot]) delete planner.presetIds[slot];
            this._saveArmies();
            if (army.detachmentLineups.A?.join() === planner.lineups.A.join() &&
                army.detachmentLineups.B?.join() === planner.lineups.B.join()) planner.editOpen = false;
            this.render();
            if (!planner.editOpen) this.container.querySelector('.bf-switch-content').scrollTop = 0;
            this.container.querySelector(planner.editOpen ? '[data-bf-save-lineup]' : '[data-bf-toggle-lineup-editor]')?.focus({ preventScroll: true });
            this.onToast(`Lineup ${slot} saved.`);
            return;
          }
          if (reviewLineup && Object.hasOwn(planner.lineups, reviewLineup.dataset.bfReviewLineup)) {
            const reviewSlot = reviewLineup.dataset.bfReviewLineup;
            const ids = planner.lineups[reviewSlot];
            this.detachmentPreview = { armyId: army.id, ids: [...ids], compareIds: [],
              previous: selectedDets.map(({ id }) => id), trigger: planner.trigger, returnTo: planner, reviewSlot };
            this.render();
            return;
          }
        }
        if (e.target.closest('[data-bf-preview-impacts]')) {
          const changes = this.container.querySelector('.bf-preview-roster-changes');
          changes?.focus({ preventScroll: true });
          changes?.scrollIntoView({ block: 'start' });
          return;
        }
        if (e.target.closest('[data-bf-use-alternative]') && this.detachmentPreview?.compareIds.length) {
          const preview = this.detachmentPreview;
          [preview.ids, preview.compareIds] = [preview.compareIds, preview.ids];
          this.render();
          this.container.querySelector('#selBfCompareDetachment')?.focus({ preventScroll: true });
          return;
        }
        if (e.target.closest('[data-bf-undo-switch]')) {
          this._undoDetachmentSwitch(army);
          return;
        }
        const review = e.target.closest('[data-bf-review-entry], [data-bf-preview-roster-entry]');
        if (review) {
          const { bfReviewEntry, bfPreviewRosterEntry, bfReviewTarget: control } = review.dataset;
          const entryId = bfReviewEntry || bfPreviewRosterEntry;
          if (bfPreviewRosterEntry) {
            this.lineupImpactReturn = this.detachmentPreview;
            this.lineupImpactReturn.impactEntryId = entryId;
            this.detachmentPreview = null;
          }
          this.subTab = 'roster';
          this.expandedEntryIds.add(entryId);
          this.render();
          const card = Array.from(this.container.querySelectorAll('[data-bf-entry-card]'))
            .find((element) => element.dataset.bfEntryCard === entryId);
          const field = control && Array.from(card?.querySelectorAll(`[data-bf-${control}]`) || [])
            .find((element) => element.getAttribute(`data-bf-${control}`) === entryId);
          (field || card)?.focus({ preventScroll: true });
          if (field) field.scrollIntoView({ block: 'center' });
          else card?.scrollIntoView({ block: 'start' });
          return;
        }
        if (e.target.closest('[data-bf-compare-detachments]')) {
          const target = getDetachmentsForFaction(this.CODEX, army.faction)
            .find((det) => !selectedDets.some((active) => active.id === det.id));
          if (target) this._stageDetachmentChange(army, 'compare', target.id, '[data-bf-compare-detachments]');
          return;
        }

        if (e.target.closest('[data-bf-jump-harbingers]')) {
          const rule = this.container.querySelector('#bf-harbingers-reference');
          rule?.focus({ preventScroll: true });
          rule?.scrollIntoView({ block: 'start' });
          return;
        }

        // Sub-tab switch
        const tabBtn = e.target.closest('[data-bf-tab]');
        if (tabBtn) {
          this.subTab = tabBtn.dataset.bfTab;
          if (this.subTab !== 'codexes') this.pickingNewArmyFaction = false;
          this.render();
          return;
        }

        // All 29 Codexes & Armies card actions
        const codexBuild = e.target.closest('[data-bf-codex-build]');
        if (codexBuild) {
          const fac = codexBuild.dataset.bfCodexBuild;
          const forceNew = this.pickingNewArmyFaction || codexBuild.dataset.bfForceNew === '1';
          this._openOrCreateFactionArmy(fac, forceNew);
          return;
        }
        const codexDet = e.target.closest('[data-bf-codex-det]');
        if (codexDet) {
          const fac = codexDet.dataset.bfCodexDet;
          this.browseFaction = fac === army.faction ? null : fac;
          this.browseDetId = null;
          this.detDpFilter = 'all';
          this.faqSearch = '';
          this.faqKind = 'all';
          this.pickingNewArmyFaction = false;
          this.subTab = 'detachment';
          this.render();
          return;
        }
        const codexStrat = e.target.closest('[data-bf-codex-strat]');
        if (codexStrat) {
          const fac = codexStrat.dataset.bfCodexStrat;
          this.browseFaction = fac === army.faction ? null : fac;
          this.stratSource = fac === army.faction ? 'active' : 'faction';
          this.pickingNewArmyFaction = false;
          this.subTab = 'stratagems';
          this.render();
          return;
        }

        // Official GW Faction FAQ kind filter inside Codex view
        const faqKindBtn = e.target.closest('[data-bf-faq-kind]');
        if (faqKindBtn) {
          this.faqKind = faqKindBtn.dataset.bfFaqKind || 'all';
          const listEl = this.container.querySelector('#bfCodexFaqList');
          const fac = faqKindBtn.dataset.bfFaqFac || this.browseFaction || army.faction;
          if (listEl) {
            listEl.innerHTML = this._renderCodexGwFaqsItemsHTML(fac);
            this.container.querySelectorAll('[data-bf-faq-kind]').forEach((b) => b.classList.toggle('active-pill', b.dataset.bfFaqKind === this.faqKind));
          } else {
            this.render();
          }
          return;
        }

        // Alliance filter pills on Codexes tab
        const allyBtn = e.target.closest('[data-bf-alliance]');
        if (allyBtn) {
          this.codexAlliance = allyBtn.dataset.bfAlliance;
          this.render();
          return;
        }

        // Cancel New Army picker banner
        if (e.target.closest('#btnBfCancelNewPick')) {
          this.pickingNewArmyFaction = false;
          this.render();
          return;
        }

        // New Army button -> opens All 29 Armies picker so you can choose ANY faction!
        if (e.target.closest('#btnBfNewArmy')) {
          this.pickingNewArmyFaction = true;
          this.codexAlliance = 'ALL';
          this.codexSearch = '';
          this.subTab = 'codexes';
          this.render();
          this.onToast('🛡️ Choose any of all 29 armies below to muster a new roster!');
          requestAnimationFrame(() => {
            const pick = this.container && this.container.querySelector('.bf-new-army-banner, .bf-codex-grid');
            if (pick && typeof pick.scrollIntoView === 'function') {
              pick.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
          });
          return;
        }

        if (e.target.closest('#btnBfDeleteArmy')) {
          if (this.armies.length <= 1) {
            army.entries = [];
            this._saveArmies();
            this.render();
            this.onToast('Cleared all units from roster.');
          } else {
            const removed = army.name;
            this.armies = this.armies.filter((a) => a.id !== army.id);
            this.activeArmyId = this.armies[0].id;
            this._saveArmies();
            this.render();
            this.onToast(`Deleted roster "${removed}".`);
          }
          return;
        }
        if (e.target.closest('#btnBfImportExport')) {
          if (typeof this.onOpenImportExport === 'function') {
            this.onOpenImportExport(army, this.armies);
          }
          return;
        }
        if (e.target.closest('#btnBfShareArmy')) {
          const url = this.getShareUrl();
          if (typeof this.onShareArmy === 'function') {
            this.onShareArmy(army, url);
          } else {
            const fallbackCopy = () => {
              const ta = document.createElement('textarea');
              ta.value = url;
              ta.style.position = 'fixed';
              ta.style.opacity = '0';
              document.body.appendChild(ta);
              ta.select();
              try { document.execCommand('copy'); } catch { /* ignore */ }
              document.body.removeChild(ta);
              this.onToast(`🔗 Copied shareable phone link for "${army.name}"!`);
            };
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
              navigator.clipboard.writeText(url)
                .then(() => this.onToast(`🔗 Copied shareable phone link for "${army.name}"!`))
                .catch(fallbackCopy);
            } else {
              fallbackCopy();
            }
          }
          return;
        }
        if (e.target.closest('#btnBfExportList')) {
          const text = formatArmyExportText(army, catMap, this.CODEX);
          const fallbackCopy = () => {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            try { document.execCommand('copy'); } catch { /* ignore */ }
            document.body.removeChild(ta);
            this.onToast('📋 Exported Warhammer 40K Army List to clipboard!');
          };
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(text)
              .then(() => this.onToast('📋 Exported Warhammer 40K Army List to clipboard!'))
              .catch(fallbackCopy);
          } else {
            fallbackCopy();
          }
          return;
        }
        if (e.target.closest('#btnBfAuditArmy')) {
          if (!army.entries.length) {
            this.onToast('Add at least one unit to run the Whole-Army Lethality & Reserves Audit.');
            return;
          }
          if (this.subTab !== 'roster') {
            this.subTab = 'roster';
            this.auditOpen = true;
          } else {
            this.auditOpen = !this.auditOpen;
          }
          if (this.auditOpen) { this.briefingOpen = false; this.matchupOpen = false; this.gtDiffOpen = false; this.teamPairOpen = false; this.hobbyOpen = false; }
          this.render();
          if (this.auditOpen) this._scrollToDrawerPanel('audit');
          return;
        }
        if (e.target.closest('#btnBfBriefing')) {
          if (!army.entries.length) {
            this.onToast('Add at least one unit to generate your Opponent Pre-Game Briefing Card.');
            return;
          }
          if (this.subTab !== 'roster') {
            this.subTab = 'roster';
            this.briefingOpen = true;
          } else {
            this.briefingOpen = !this.briefingOpen;
          }
          if (this.briefingOpen) { this.auditOpen = false; this.matchupOpen = false; this.gtDiffOpen = false; this.teamPairOpen = false; this.hobbyOpen = false; }
          this.render();
          if (this.briefingOpen) this._scrollToDrawerPanel('briefing');
          return;
        }
        if (e.target.closest('#btnBfTeamPair')) {
          if (this.subTab !== 'roster') {
            this.subTab = 'roster';
            this.teamPairOpen = true;
          } else {
            this.teamPairOpen = !this.teamPairOpen;
          }
          if (this.teamPairOpen) {
            this.auditOpen = false; this.briefingOpen = false; this.matchupOpen = false; this.gtDiffOpen = false; this.hobbyOpen = false;
            this._ensureTeamPairSlots();
          }
          this.render();
          if (this.teamPairOpen) this._scrollToDrawerPanel('teampair');
          return;
        }
        if (e.target.closest('#btnBfHobbyPlan')) {
          if (!army.entries.length) {
            this.onToast('Add at least one unit to open your Owned / Buy-List & Battle-Ready Hobby Planner.');
            return;
          }
          if (this.subTab !== 'roster') {
            this.subTab = 'roster';
            this.hobbyOpen = true;
          } else {
            this.hobbyOpen = !this.hobbyOpen;
          }
          if (this.hobbyOpen) { this.auditOpen = false; this.briefingOpen = false; this.matchupOpen = false; this.gtDiffOpen = false; this.teamPairOpen = false; }
          this.render();
          if (this.hobbyOpen) this._scrollToDrawerPanel('hobby');
          return;
        }
        const ownBtn = e.target.closest('[data-bf-toggle-owned]');
        if (ownBtn) {
          const eid = ownBtn.dataset.bfToggleOwned;
          const entry = army.entries.find((x) => x.entryId === eid);
          if (entry) {
            const curOwned = entry.owned !== undefined ? Boolean(entry.owned) : (getPaintStage(entry.paintStatus).id !== 'unbuilt');
            entry.owned = !curOwned;
            this._saveArmies();
            this.render();
          }
          return;
        }
        const hobbyPaintBtn = e.target.closest('[data-bf-hobby-paint]');
        if (hobbyPaintBtn) {
          const eid = hobbyPaintBtn.dataset.bfHobbyPaint;
          const entry = army.entries.find((x) => x.entryId === eid);
          if (entry) {
            entry.paintStatus = nextPaintStageId(entry.paintStatus);
            if (entry.paintStatus !== 'unbuilt') entry.owned = true;
            this._saveArmies();
            this.render();
          }
          return;
        }
        if (e.target.closest('#btnBfHobbyMarkAllOwned')) {
          army.entries.forEach((en) => { en.owned = true; });
          this._saveArmies();
          this.render();
          this.onToast('✅ Marked all units in this army as Owned!');
          return;
        }
        if (e.target.closest('#btnBfHobbyCopyList')) {
          const plan = computeArmyHobbyPlan(army, catMap, this.CODEX);
          this._copyTextSafe(formatHobbyChecklistText(army, plan), '📋 Copied Buy-List & Battle-Ready Painting Checklist!');
          return;
        }
        const closeP = e.target.closest('[data-bf-close-panel]');
        if (closeP) {
          const which = closeP.dataset.bfClosePanel;
          if (which === 'audit') this.auditOpen = false;
          else if (which === 'briefing') this.briefingOpen = false;
          else if (which === 'matchup') this.matchupOpen = false;
          else if (which === 'gtdiff') this.gtDiffOpen = false;
          else if (which === 'teampair') this.teamPairOpen = false;
          else if (which === 'hobby') this.hobbyOpen = false;
          this.render();
          return;
        }
        const tpSizeBtn = e.target.closest('[data-tp-size]');
        if (tpSizeBtn) {
          const sz = parseInt(tpSizeBtn.dataset.tpSize, 10) === 8 ? 8 : 5;
          if (this.teamPairState.size !== sz) {
            this.teamPairState.size = sz;
            this.teamPairState.locked = [];
            this._ensureTeamPairSlots(true);
            this._saveTeamPairState();
            this.render();
          }
          return;
        }
        if (e.target.closest('#btnTpAutoFill')) {
          this.teamPairState.locked = [];
          this.teamPairState.overrides = {};
          this.teamPairState.mySlots = [];
          this.teamPairState.oppSlots = [];
          this._ensureTeamPairSlots(true);
          this._saveTeamPairState();
          this.render();
          this.onToast(`🤝 Auto-filled ${this.teamPairState.size}v${this.teamPairState.size} WTC Team Pairings from Battle Forge + Top GT Lists!`);
          return;
        }
        if (e.target.closest('#btnTpResetLocks')) {
          this.teamPairState.locked = [];
          this.teamPairState.overrides = {};
          this._saveTeamPairState();
          this.render();
          this.onToast('↺ Cleared locked tables & manual score overrides.');
          return;
        }
        const tpAdjBtn = e.target.closest('[data-tp-adj]');
        if (tpAdjBtn) {
          const r = parseInt(tpAdjBtn.dataset.tpR, 10);
          const c = parseInt(tpAdjBtn.dataset.tpC, 10);
          const delta = parseInt(tpAdjBtn.dataset.tpAdj, 10) || 0;
          const baseVal = parseInt(tpAdjBtn.dataset.tpBase, 10);
          const key = `${r}-${c}`;
          const cur = this.teamPairState.overrides[key] != null ? Number(this.teamPairState.overrides[key]) : (Number.isFinite(baseVal) ? baseVal : 10);
          this.teamPairState.overrides[key] = Math.max(0, Math.min(20, cur + delta));
          this._saveTeamPairState();
          this.render();
          return;
        }
        const tpLockBtn = e.target.closest('[data-tp-lock]');
        if (tpLockBtn) {
          const r = parseInt(tpLockBtn.dataset.tpR, 10);
          const c = parseInt(tpLockBtn.dataset.tpC, 10);
          const idx = (this.teamPairState.locked || []).findIndex((p) => p.myIdx === r && p.oppIdx === c);
          if (idx >= 0) {
            this.teamPairState.locked.splice(idx, 1);
          } else {
            this.teamPairState.locked = (this.teamPairState.locked || []).filter((p) => p.myIdx !== r && p.oppIdx !== c);
            this.teamPairState.locked.push({ myIdx: r, oppIdx: c });
          }
          this._saveTeamPairState();
          this.render();
          return;
        }
        if (e.target.closest('#btnTpCopyMd')) {
          const ctx = this._computeTeamPairingModel();
          const md = formatTeamPairingMarkdown(ctx.mySpecs, ctx.oppSpecs, ctx.scores, ctx.solved, this.teamPairState.locked || []);
          this._copyTextSafe(md, '📋 Copied WTC Team Pairing Matrix & Optimal Tables to clipboard!');
          return;
        }
        const swapBtn = e.target.closest('[data-bf-swap-add]');
        if (swapBtn) {
          const addId = swapBtn.dataset.bfSwapAdd;
          const dropEntryId = swapBtn.dataset.bfSwapDrop || '';
          const addU = catMap.get(addId);
          if (addU) {
            const models = getCostTiersForUnit(this.CODEX, addU)[0]?.models || addU.models || 1;
            const trimmedArmy = { ...army, entries: army.entries.filter((entry) => entry.entryId !== dropEntryId) };
            const issue = this._unitAddIssue(trimmedArmy, addU, { models }, catMap);
            if (issue) {
              this.onToast(issue);
              return;
            }
            let droppedName = '';
            if (dropEntryId) {
              const dIdx = army.entries.findIndex((x) => x.entryId === dropEntryId);
              if (dIdx >= 0) {
                const du = catMap.get(army.entries[dIdx].unitId);
                droppedName = du ? du.name : 'unit';
                army.entries.splice(dIdx, 1);
                for (const en of army.entries) {
                  if (en.attachedToEntryId === dropEntryId) en.attachedToEntryId = null;
                  if (en.embarkedInEntryId === dropEntryId) en.embarkedInEntryId = null;
                }
              }
            }
            this._addUnitToArmy(addId);
            if (droppedName) {
              this.onToast(`⇄ Swapped out ${droppedName} → added ${addU.name}!`);
            }
          }
          return;
        }
        if (e.target.closest('#btnBfPrintBriefing')) {
          const ENG = typeof window !== 'undefined' ? window.W40K_ENGINE : null;
          if (ENG && ENG.generateOpponentBriefing) {
            const items = this._buildConfiguredCombatItems(army);
            const br = ENG.generateOpponentBriefing(items);
            const val = validateArmy(army, catMap, this.CODEX);
            const dets = getSelectedDetachments(army, this.CODEX);
            let sheet = document.getElementById('bfPrintSheet');
            if (!sheet) {
              sheet = document.createElement('div');
              sheet.id = 'bfPrintSheet';
              sheet.className = 'bf-print-sheet';
              document.body.appendChild(sheet);
            }
            const g = br.gotchas;
            const gRows = [
              ['Fights First', g.fightsFirst], ['Fight on Death', g.fightOnDeath],
              ['Shoot on Death', g.shootOnDeath],
              ['Infiltrators', g.infiltrators], ['Scouts Move', g.scouts],
              ['Deep Strike', g.deepStrike], ['Lone Operative', g.loneOperative],
              ['Stealth', g.stealth], ['Torrent Overwatch', g.overwatchTorrent],
              ['Deadly Demise', g.deadlyDemise], ['Feel No Pain', g.feelNoPain],
              ['Regeneration', g.regeneration]
            ].filter(([, arr]) => arr && arr.length);
            sheet.innerHTML = `
              <div class="ps-header">
                <div>
                  <h1 class="ps-title">🤝 Pre-Game Opponent Briefing &amp; Gotcha Card</h1>
                  <div class="ps-sub">${esc(army.name || 'My Army')} · ${esc(army.faction)} · ${esc(dets.map((d) => d.name).join(' + ') || 'Matched Play')}</div>
                </div>
                <div class="ps-header-right">
                  <div class="ps-total-pts">${val.totalPts.toLocaleString()} / ${val.limit.toLocaleString()} pts</div>
                  <div class="ps-status">${br.totalGotchaFlags} Gotcha Flag${br.totalGotchaFlags === 1 ? '' : 's'} · 11th Edition</div>
                </div>
              </div>
              <div class="ps-section">
                <h2 class="ps-sec-title">KEY GOTCHAS &amp; SPECIAL DEPLOYMENT / REACTIVE RULES</h2>
                ${gRows.length ? gRows.map(([k, arr]) => `<div class="ps-unit"><strong>${esc(k)}:</strong> ${arr.map((x) => esc(x)).join(' · ')}</div>`).join('') : '<div class="ps-unit">Zero hidden Fights First / Lone Operative / Infiltrators / Torrent Overwatch gotchas.</div>'}
              </div>
              <div class="ps-section">
                <h2 class="ps-sec-title">UNIT THREAT RANGES &amp; DEFENSIVE PROFILES</h2>
                <table class="ps-wtable">
                  <thead><tr><th>Unit</th><th>Move</th><th>Shoot Threat (M+Gun)</th><th>Max Charge (M+12")</th><th>Sv / Inv</th><th>Total OC</th></tr></thead>
                  <tbody>
                    ${br.threatTable.map((r) => `<tr><td><strong>${r.models}× ${esc(r.name)}</strong></td><td>${r.moveIn}"</td><td>${r.shootThreatIn ? `${r.shootThreatIn}"${r.hasAssault ? ' (+Adv)' : ''}` : 'Melee Only'}</td><td>${r.chargeThreatIn}"</td><td>${esc(r.sv)} / ${esc(r.inv)}</td><td><strong>${r.oc}</strong></td></tr>`).join('')}
                  </tbody>
                </table>
              </div>
              <div class="ps-foot">Generated by Warhammer 40,000 11th Edition Visual Dice Arena &amp; Battle Forge</div>
            `;
            this.onToast('🖨️ Opening Printable Opponent Pre-Game Briefing Card…');
            setTimeout(() => { if (typeof window.print === 'function') window.print(); }, 60);
          }
          return;
        }
        if (e.target.closest('#btnBfCopyBriefing')) {
          const ENG = typeof window !== 'undefined' ? window.W40K_ENGINE : null;
          if (ENG && ENG.generateOpponentBriefing && ENG.formatOpponentBriefingText) {
            const items = this._buildConfiguredCombatItems(army);
            const br = ENG.generateOpponentBriefing(items);
            const dets = getSelectedDetachments(army, this.CODEX);
            const val = validateArmy(army, catMap, this.CODEX);
            const txt = ENG.formatOpponentBriefingText(br, {
              armyName: army.name,
              faction: army.faction,
              detachment: dets.map((d) => d.name).join(' + '),
              totalPts: val.totalPts
            });
            this._copyTextSafe(txt, '🤝 Copied Opponent Pre-Game Briefing Card to clipboard!');
          }
          return;
        }
        if (e.target.closest('#btnBfMatchup')) {
          if (!army.entries.length) {
            this.onToast('Add at least one unit to run the Army-vs-Army Matchup Heatmap.');
            return;
          }
          if (this.subTab !== 'roster') {
            this.subTab = 'roster';
            this.matchupOpen = true;
          } else {
            this.matchupOpen = !this.matchupOpen;
          }
          if (this.matchupOpen) { this.auditOpen = false; this.briefingOpen = false; this.gtDiffOpen = false; this.teamPairOpen = false; this.hobbyOpen = false; }
          this.render();
          if (this.matchupOpen) this._scrollToDrawerPanel('matchup');
          return;
        }
        if (e.target.closest('#btnBfGtDiff')) {
          if (this.subTab !== 'roster') {
            this.subTab = 'roster';
            this.gtDiffOpen = true;
          } else {
            this.gtDiffOpen = !this.gtDiffOpen;
          }
          if (this.gtDiffOpen) { this.auditOpen = false; this.briefingOpen = false; this.matchupOpen = false; this.teamPairOpen = false; this.hobbyOpen = false; }
          this.render();
          if (this.gtDiffOpen) this._scrollToDrawerPanel('gtdiff');
          return;
        }
        const loadGtBtn = e.target.closest('[data-bf-load-gt-diff]');
        if (loadGtBtn) {
          const gid = loadGtBtn.dataset.bfLoadGtDiff;
          const ML = typeof window !== 'undefined' ? window.W40K_META_LISTS : null;
          const rawLists = ML ? (Array.isArray(ML) ? ML : (Array.isArray(ML.LISTS) ? ML.LISTS : (ML.LISTS && typeof ML.LISTS === 'object' ? Object.entries(ML.LISTS).map(([id, obj]) => ({ id, ...obj })) : []))) : [];
          const gt = rawLists.find((l) => l && l.id === gid);
          if (gt && gt.text) {
            const parsed = parseArmyFromText(gt.text, this.getCatalog() || [], this.CODEX, { faction: gt.faction, detachmentHint: gt.detachment });
            const loaded = parsed && ((parsed.armies && parsed.armies[0]) || parsed.army);
            if (loaded && loaded.entries && loaded.entries.length) {
              loaded.id = `army-gt-${Date.now()}`;
              loaded.name = `🏆 ${gt.ranking ? `#${gt.ranking} ` : ''}${gt.player || gt.faction} (${gt.date || 'GT'})`;
              this.armies.unshift(loaded);
              this.activeArmyId = loaded.id;
              this.gtDiffOpen = false;
              this._saveArmies();
              this.render();
              this.onToast(`🏆 Loaded ${loaded.name} (${loaded.entries.length} units) into Battle Forge!`);
            }
          }
          return;
        }
        const hmModeBtn = e.target.closest('[data-bf-hm-mode]');
        if (hmModeBtn) {
          this.matchupMode = hmModeBtn.dataset.bfHmMode;
          this.render();
          return;
        }
        const hmDuelCell = e.target.closest('[data-bf-hm-my]');
        if (hmDuelCell && typeof this.onLaunchMatchupDuel === 'function') {
          const myId = hmDuelCell.dataset.bfHmMy;
          const myM = parseInt(hmDuelCell.dataset.bfHmMym, 10) || 1;
          const enId = hmDuelCell.dataset.bfHmEn;
          const enM = parseInt(hmDuelCell.dataset.bfHmEnm, 10) || 1;
          const uA = catMap.get(myId);
          const uB = catMap.get(enId);
          if (uA && uB) {
            this.onLaunchMatchupDuel(uA, myM, uB, enM);
          }
          return;
        }
        if (e.target.closest('#btnBfPrintCards')) {
          if (!army.entries.length) {
            this.onToast('Add at least one unit to print Unit Datasheet Cards.');
            return;
          }
          this._openDatasheetCardsPreviewModal(army, catMap);
          return;
        }
        if (e.target.closest('#btnBfPosterPng')) {
          if (!army.entries.length) {
            this.onToast('Add at least one unit to generate an HD-2D Army Showcase Poster PNG.');
            return;
          }
          this._openArmyPosterModal(army, catMap, null);
          return;
        }
        if (e.target.closest('#btnBfPrintSheet')) {
          if (!army.entries.length) {
            this.onToast('Add at least one unit to print your Tabletop Cheat Sheet.');
            return;
          }
          let sheet = document.getElementById('bfPrintSheet');
          if (!sheet) {
            sheet = document.createElement('div');
            sheet.id = 'bfPrintSheet';
            sheet.className = 'bf-print-sheet';
            document.body.appendChild(sheet);
          }
          sheet.innerHTML = buildPrintableArmySheetHTML(army, catMap, this.CODEX);
          this.onToast('🖨️ Opening clean Tabletop Army Cheat Sheet (Print or Save as PDF)…');
          setTimeout(() => { if (typeof window.print === 'function') window.print(); }, 60);
          return;
        }
        if (e.target.closest('#btnBfCrusadeToggle')) {
          army.crusadeMode = !army.crusadeMode;
          if (army.crusadeMode) {
            if (!army.crusadeSupplyLimit) army.crusadeSupplyLimit = Math.max(1000, Math.ceil((validateArmy(army, catMap, this.CODEX).totalPts || 1000) / 200) * 200);
            if (army.crusadeRp == null) army.crusadeRp = 5;
            this.subTab = 'roster';
          }
          this._saveArmies();
          this.render();
          if (army.crusadeMode) this._scrollToDrawerPanel('crusade');
          this.onToast(army.crusadeMode ? '📖 Crusade Narrative Tracker enabled on this roster!' : '📖 Crusade Mode hidden (your XP & Honours stay saved).');
          return;
        }
        const crRpBtn = e.target.closest('[data-crus-rp]');
        if (crRpBtn) {
          const delta = parseInt(crRpBtn.dataset.crusRp, 10) || 0;
          const curRp = army.crusadeRp != null ? Number(army.crusadeRp) : 5;
          army.crusadeRp = Math.max(0, Math.min(10, curRp + delta));
          this._saveArmies();
          this.render();
          return;
        }
        if (e.target.closest('#btnCrusIncSupply')) {
          const curRp = army.crusadeRp != null ? Number(army.crusadeRp) : 5;
          if (curRp < 1) {
            this.onToast('⚠️ Need at least 1 RP to spend Increase Supply Limit (+200 pts)!');
            return;
          }
          army.crusadeRp = curRp - 1;
          army.crusadeSupplyLimit = (Number(army.crusadeSupplyLimit) || 1000) + 200;
          this._saveArmies();
          this.render();
          this.onToast(`📖 Spent 1 RP → Supply Limit increased to ${army.crusadeSupplyLimit.toLocaleString()} PTS!`);
          return;
        }
        const crXpBtn = e.target.closest('[data-crus-xp]');
        if (crXpBtn) {
          const ent = army.entries.find((x) => x.entryId === crXpBtn.dataset.crusEntry);
          if (ent) {
            const delta = parseInt(crXpBtn.dataset.crusXp, 10) || 0;
            const prevRank = computeCrusadeRank(ent.crusadeXp).label;
            ent.crusadeXp = Math.max(0, (Number(ent.crusadeXp) || 0) + delta);
            const nextRank = computeCrusadeRank(ent.crusadeXp).label;
            this._saveArmies();
            this.render();
            if (nextRank !== prevRank && delta > 0) this.onToast(`🌟 Unit promoted to ${nextRank}! Eligible for a new Battle Honour!`);
          }
          return;
        }
        const crKillBtn = e.target.closest('[data-crus-kill]');
        if (crKillBtn) {
          const ent = army.entries.find((x) => x.entryId === crKillBtn.dataset.crusEntry);
          if (ent) {
            const delta = parseInt(crKillBtn.dataset.crusKill, 10) || 0;
            ent.crusadeKills = Math.max(0, (Number(ent.crusadeKills) || 0) + delta);
            this._saveArmies();
            this.render();
          }
          return;
        }
        const crRmHon = e.target.closest('[data-crus-rm-honour]');
        if (crRmHon) {
          const ent = army.entries.find((x) => x.entryId === crRmHon.dataset.crusEntry);
          if (ent && Array.isArray(ent.crusadeHonours)) {
            const idx = parseInt(crRmHon.dataset.crusRmHonour, 10);
            ent.crusadeHonours.splice(idx, 1);
            this._saveArmies();
            this.render();
          }
          return;
        }
        const crRmScar = e.target.closest('[data-crus-rm-scar]');
        if (crRmScar) {
          const ent = army.entries.find((x) => x.entryId === crRmScar.dataset.crusEntry);
          if (ent && Array.isArray(ent.crusadeScars)) {
            const idx = parseInt(crRmScar.dataset.crusRmScar, 10);
            ent.crusadeScars.splice(idx, 1);
            this._saveArmies();
            this.render();
          }
          return;
        }

        // Multi-Detachment Add / Replace / Remove / Preview actions
        const addDetBtn = e.target.closest('[data-bf-add-det]');
        if (addDetBtn) {
          const id = addDetBtn.dataset.bfAddDet;
          this._stageDetachmentChange(army, 'add', id, `[data-bf-add-det="${CSS.escape(id)}"]`);
          return;
        }
        const repDetBtn = e.target.closest('[data-bf-replace-det]');
        if (repDetBtn) {
          const id = repDetBtn.dataset.bfReplaceDet;
          this._stageDetachmentChange(army, 'replace', id, `[data-bf-replace-det="${CSS.escape(id)}"]`);
          return;
        }
        const rmDetBtn = e.target.closest('[data-bf-rm-det]');
        if (rmDetBtn) {
          const id = rmDetBtn.dataset.bfRmDet;
          const area = rmDetBtn.closest('.bf-det-pick-card, .bf-active-det-chips');
          const scope = area?.classList.contains('bf-det-pick-card') ? '.bf-det-pick-card '
            : area ? '.bf-active-det-chips ' : '';
          this._stageDetachmentChange(army, 'remove', id, `${scope}[data-bf-rm-det="${CSS.escape(id)}"]`);
          return;
        }
        const prevDetBtn = e.target.closest('[data-bf-preview-det]');
        if (prevDetBtn) {
          this.browseDetId = prevDetBtn.dataset.bfPreviewDet;
          this.render();
          return;
        }

        // Detachment DP filter pills (All / 1 DP / 2 DP / 3 DP)
        const dpBtn = e.target.closest('[data-bf-dp-filter]');
        if (dpBtn) {
          this.detDpFilter = dpBtn.dataset.bfDpFilter;
          this.render();
          return;
        }

        // Role & Catalog Scope filter pills
        const roleBtn = e.target.closest('[data-bf-role]');
        if (roleBtn) {
          this.catalogRole = roleBtn.dataset.bfRole;
          this.render();
          return;
        }
        const scopeBtn = e.target.closest('[data-bf-scope]');
        if (scopeBtn) {
          this.catalogScope = scopeBtn.dataset.bfScope;
          this.allyBrowser = null;
          this.render();
          return;
        }
        if (e.target.closest('#btnBfToggleSharedSM')) {
          this.includeSharedSM = !this.includeSharedSM;
          this.render();
          return;
        }
        if (e.target.closest('#btnBfToggleLegends')) {
          this.includeLegends = !this.includeLegends;
          this.render();
          return;
        }
        if (e.target.closest('#btnBfShowUnavailable')) {
          this.showUnavailable = !this.showUnavailable;
          this.render();
          this.container.querySelector('#btnBfShowUnavailable')?.focus({ preventScroll: true });
          return;
        }

        // Add unit to roster
        const addBtn = e.target.closest('[data-bf-add-unit]');
        if (addBtn) {
          this._addUnitToArmy(addBtn.dataset.bfAddUnit);
          return;
        }

        // Roster entry actions
        const paintBtn = e.target.closest('[data-bf-paint-cycle]');
        if (paintBtn) {
          const eid = paintBtn.dataset.bfPaintCycle;
          const target = army.entries.find((x) => x.entryId === eid);
          if (target) {
            target.paintStatus = nextPaintStageId(target.paintStatus);
            if (target.paintStatus !== 'unbuilt') target.owned = true;
            const st = getPaintStage(target.paintStatus);
            const u = catMap.get(target.unitId);
            this._saveArmies();
            this.render();
            this.onToast(`${st.icon} ${u ? u.name : 'Unit'} marked: ${st.label}`);
          }
          return;
        }
        if (e.target.closest('#btnBfDismissErrata')) {
          const btn = e.target.closest('#btnBfDismissErrata');
          const stamp = btn.dataset.errataStamp || '';
          army.entries.forEach((en) => {
            const uu = catMap.get(en.unitId);
            if (uu) {
              en.savedModels = Math.max(1, Number(en.models) || uu.models || 1);
              en.savedBasePts = computeBaseUnitPoints(en, uu, this.CODEX);
              delete en.savedPts;
            }
          });
          this._saveArmies();
          ackArmyErrata(army.id, stamp);
          this.render();
          this.onToast('✓ Errata changes acknowledged for this army roster');
          return;
        }
        if (e.target.closest('#btnBfMarkAllPainted')) {
          const allReady = army.entries.length > 0 && army.entries.every((x) => x.paintStatus === 'battle-ready');
          const nextSt = allReady ? 'unbuilt' : 'battle-ready';
          army.entries.forEach((x) => {
            x.paintStatus = nextSt;
            if (nextSt !== 'unbuilt') x.owned = true;
          });
          this._saveArmies();
          this.render();
          this.onToast(nextSt === 'battle-ready'
            ? '🎨 Marked entire army Battle Ready (+10 VP auto-synced to Scoreboard)!'
            : '📦 Reset army hobby painting progress to Unbuilt.');
          return;
        }
        const wlBtn = e.target.closest('[data-bf-warlord]');
        if (wlBtn) {
          const eid = wlBtn.dataset.bfWarlord;
          const target = army.entries.find((x) => x.entryId === eid);
          if (target) {
            const next = !target.isWarlord;
            const unit = catMap.get(target.unitId);
            if (next && (!unit || !canSetUnitWarlord(unit, army.faction, selectedDets, getActiveAlliedRules(selectedDets)))) return;
            army.entries.forEach((x) => { x.isWarlord = false; });
            target.isWarlord = next;
            this._saveArmies();
            this.render();
          }
          return;
        }
        const cloneBtn = e.target.closest('[data-bf-clone]');
        if (cloneBtn) {
          const orig = army.entries.find((x) => x.entryId === cloneBtn.dataset.bfClone);
          if (orig) {
            const origU = catMap.get(orig.unitId);
            const cloneModels = Math.max(1, Number(orig.models) || (origU && origU.models) || 1);
            const issue = origU && this._unitAddIssue(army, origU, { ...orig, models: cloneModels, enhancementId: null }, catMap);
            if (issue) {
              this.onToast(issue);
              return;
            }
            army.entries.push({
              entryId: 'e-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
              unitId: orig.unitId,
              models: cloneModels,
              savedModels: cloneModels,
              savedBasePts: origU ? computeBaseUnitPoints({ models: cloneModels }, origU, this.CODEX) : (orig.savedBasePts || undefined),
              isWarlord: false,
              enhancementId: null,
              wargearChoices: orig.wargearChoices ? JSON.parse(JSON.stringify(orig.wargearChoices)) : null
            });
            this._saveArmies();
            this.render();
          }
          return;
        }
        const wgStepBtn = e.target.closest('[data-bf-wg-step]');
        if (wgStepBtn) {
          const eid = wgStepBtn.dataset.bfEntry;
          const oi = parseInt(wgStepBtn.dataset.bfOpt, 10);
          const ci = parseInt(wgStepBtn.dataset.bfChoice, 10);
          const delta = parseInt(wgStepBtn.dataset.bfWgStep, 10) || 0;
          const entry = army.entries.find((x) => x.entryId === eid);
          const u = entry && catMap.get(entry.unitId);
          const eng = getEngine();
          if (entry && u && eng && eng.getUnitWargearRules) {
            const rule = eng.getUnitWargearRules(this.CODEX, u);
            const opt = rule && rule.o && rule.o[oi];
            if (opt) {
              const m = Math.max(1, Number(entry.models) || 1);
              const maxT = eng.getOptionMaxTimes(opt, m, rule);
              const pickMax = Math.max(1, Number(opt.pm) || 1);
              const limit = opt.s && opt.s.t === 'all' ? m : (maxT * pickMax);
              if (!entry.wargearChoices) entry.wargearChoices = {};
              if (!entry.wargearChoices[oi]) entry.wargearChoices[oi] = {};
              const sel = entry.wargearChoices[oi];
              const cur = Math.max(0, Math.floor(Number(sel[ci]) || 0));
              const usedOther = Object.entries(sel).reduce((s, [k, v]) => (Number(k) === ci ? s : s + Math.max(0, Math.floor(Number(v) || 0))), 0);
              const stepAmt = (opt.s && opt.s.t === 'all') ? m : 1;
              let next = cur + (delta > 0 ? stepAmt : -stepAmt);
              const maxForThis = opt.nd ? Math.min(m, Math.max(0, limit - usedOther)) : Math.max(0, limit - usedOther);
              next = Math.max(0, Math.min(maxForThis, next));
              if (next === 0) delete sel[ci];
              else sel[ci] = next;
              if (!Object.keys(sel).length) delete entry.wargearChoices[oi];
              if (!hasCustomWargearChoices(entry.wargearChoices)) entry.wargearChoices = null;
              this._saveArmies();
              this.render();
            }
          }
          return;
        }
        const wgResetBtn = e.target.closest('[data-bf-wg-reset]');
        if (wgResetBtn) {
          const entry = army.entries.find((x) => x.entryId === wgResetBtn.dataset.bfWgReset);
          if (entry) {
            entry.wargearChoices = null;
            this._saveArmies();
            this.render();
            this.onToast('↺ Reset unit wargear to official default loadout.');
          }
          return;
        }
        const wgFixBtn = e.target.closest('[data-bf-wg-autofix]');
        if (wgFixBtn) {
          const entry = army.entries.find((x) => x.entryId === wgFixBtn.dataset.bfWgAutofix);
          const u = entry && catMap.get(entry.unitId);
          if (entry && u) {
            autoFixEntryWargear(entry, u, this.CODEX);
            this._saveArmies();
            this.render();
            this.onToast(`✨ Auto-fixed ${u.name}'s wargear to legal 11th Edition limits!`);
          }
          return;
        }
        const rmBtn = e.target.closest('[data-bf-remove]');
        if (rmBtn) {
          const rmId = rmBtn.dataset.bfRemove;
          army.entries = army.entries.filter((x) => x.entryId !== rmId);
          for (const en of army.entries) {
            if (en.attachedToEntryId === rmId) en.attachedToEntryId = null;
            if (en.embarkedInEntryId === rmId) en.embarkedInEntryId = null;
          }
          this._saveArmies();
          this.render();
          return;
        }
        const disembarkBtn = e.target.closest('[data-bf-disembark]');
        if (disembarkBtn) {
          const pid = disembarkBtn.dataset.bfDisembark;
          const pE = army.entries.find((x) => x.entryId === pid);
          if (pE) {
            pE.embarkedInEntryId = null;
            this._saveArmies();
            this.render();
            this.onToast('🚛 Disembarked unit from Transport.');
          }
          return;
        }
        const detachBtn = e.target.closest('[data-bf-detach-leader]');
        if (detachBtn) {
          const lid = detachBtn.dataset.bfDetachLeader;
          const ldrE = army.entries.find((x) => x.entryId === lid);
          if (ldrE) {
            ldrE.attachedToEntryId = null;
            this._saveArmies();
            this.render();
            this.onToast('🔗 Detached Leader from Bodyguard unit.');
          }
          return;
        }
        const expBtn = e.target.closest('[data-bf-expand]');
        if (expBtn) {
          const eid = expBtn.dataset.bfExpand;
          if (this.expandedEntryIds.has(eid)) this.expandedEntryIds.delete(eid);
          else this.expandedEntryIds.add(eid);
          this.render();
          return;
        }
        const sendBtn = e.target.closest('[data-bf-send]');
        if (sendBtn) {
          const side = sendBtn.dataset.bfSend;
          const entry = army.entries.find((x) => x.entryId === sendBtn.dataset.bfEntry);
          const unit = entry && catMap.get(entry.unitId);
          if (entry && unit && typeof this.onSendToArena === 'function') {
            let bgEntry = entry;
            let bgUnit = unit;
            if (entry.attachedToEntryId) {
              const targetBg = army.entries.find((x) => x.entryId === entry.attachedToEntryId);
              if (targetBg && catMap.get(targetBg.unitId)) {
                bgEntry = targetBg;
                bgUnit = catMap.get(targetBg.unitId);
              }
            }
            const attachedEntries = army.entries.filter((x) => x.attachedToEntryId === bgEntry.entryId);
            const attachedUnits = attachedEntries.map((x) => {
              const au = catMap.get(x.unitId);
              return au ? buildConfiguredUnitForEntry(x, au, this.CODEX).unit : null;
            }).filter(Boolean);
            const configuredBg = buildConfiguredUnitForEntry(bgEntry, bgUnit, this.CODEX).unit;
            const embarkedEntries = army.entries.filter((x) => x.embarkedInEntryId === bgEntry.entryId);
            const embarkedPassengers = embarkedEntries.map((x) => {
              const pu = catMap.get(x.unitId);
              if (!pu) return null;
              return { unit: buildConfiguredUnitForEntry(x, pu, this.CODEX).unit, models: x.models };
            }).filter(Boolean);
            const enhOwners = [bgEntry, ...attachedEntries].filter((x) => x && x.enhancementId);
            const resolvedEnhs = [];
            for (const eo of enhOwners) {
              const detEnh = allSelectedEnh.find((x) => x.id === eo.enhancementId);
              const res = this._resolveEnhancementForArena(detEnh, army.faction);
              if (res && !resolvedEnhs.some((r) => r.id === res.id)) resolvedEnhs.push(res);
            }
            this.onSendToArena(side, configuredBg, bgEntry.models, resolvedEnhs.length ? resolvedEnhs : null, selectedDets[0] || null, attachedUnits, embarkedPassengers);
          }
          return;
        }

        // Direct Detachment-tab Enhancement unequip & eligible-unit catalog jump!
        const detUnequipBtn = e.target.closest('[data-bf-det-unequip]');
        if (detUnequipBtn) {
          const enhId = detUnequipBtn.dataset.bfDetUnequip;
          const holder = (army.entries || []).find((x) => x.enhancementId === enhId);
          if (holder) {
            const hu = catMap.get(holder.unitId);
            holder.enhancementId = null;
            this._saveArmies();
            this.render();
            this.onToast(`Removed Enhancement from ${hu ? hu.name : 'unit'}`);
          }
          return;
        }
        const findEnhBtn = e.target.closest('[data-bf-find-enh-units]');
        if (findEnhBtn) {
          const isUp = findEnhBtn.dataset.bfFindEnhUpgrade === '1';
          this.subTab = 'roster';
          this.catalogRole = isUp ? 'all' : 'character';
          this.catalogSearch = findEnhBtn.dataset.bfFindEnhQuery || '';
          this.render();
          this.onToast(isUp ? '📜 Showing eligible units in Catalog — click ＋ Add to attach this Upgrade!' : '👑 Showing Characters in Catalog — add a non-Epic Character to equip Enhancements!');
          return;
        }

        // Stratagem filters
        const srcBtn = e.target.closest('[data-bf-strat-src]');
        if (srcBtn) { this.stratSource = srcBtn.dataset.bfStratSrc; this.render(); return; }
        const phBtn = e.target.closest('[data-bf-strat-phase]');
        if (phBtn) { this.stratPhase = phBtn.dataset.bfStratPhase; this.render(); return; }
        const trnBtn = e.target.closest('[data-bf-strat-turn]');
        if (trnBtn) { this.stratTurn = trnBtn.dataset.bfStratTurn; this.render(); return; }
      });

      this.container.addEventListener('change', (e) => {
        const army = this.getActiveArmy();

        if (e.target.id === 'selBfMatchupEnemy') {
          this.matchupEnemyKey = e.target.value;
          this.render();
          return;
        }
        if (e.target.id === 'selBfGtDiffList') {
          this.gtDiffListId = e.target.value;
          this.render();
          return;
        }
        if (e.target.dataset && e.target.dataset.tpSlotSide) {
          const side = e.target.dataset.tpSlotSide;
          const idx = parseInt(e.target.dataset.tpSlotIdx, 10);
          if (Number.isInteger(idx) && idx >= 0) {
            if (side === 'my') {
              this.teamPairState.mySlots[idx] = e.target.value;
              this.teamPairState.locked = (this.teamPairState.locked || []).filter((p) => p.myIdx !== idx);
              for (const k of Object.keys(this.teamPairState.overrides || {})) {
                if (k.startsWith(`${idx}-`)) delete this.teamPairState.overrides[k];
              }
            } else {
              this.teamPairState.oppSlots[idx] = e.target.value;
              this.teamPairState.locked = (this.teamPairState.locked || []).filter((p) => p.oppIdx !== idx);
              for (const k of Object.keys(this.teamPairState.overrides || {})) {
                if (k.endsWith(`-${idx}`)) delete this.teamPairState.overrides[k];
              }
            }
            this._saveTeamPairState();
            this.render();
          }
          return;
        }
        if (e.target.id === 'selTpOppDefender') {
          this.teamPairState.focusOppIdx = parseInt(e.target.value, 10) || 0;
          this._saveTeamPairState();
          this.render();
          return;
        }
        if (e.target.dataset && e.target.dataset.crusAddHonour) {
          const val = e.target.value;
          const ent = army.entries.find((x) => x.entryId === e.target.dataset.crusAddHonour);
          if (ent && val) {
            if (!Array.isArray(ent.crusadeHonours)) ent.crusadeHonours = [];
            ent.crusadeHonours.push(val);
            this._saveArmies();
            this.render();
            this.onToast(`★ Added Battle Honour: ${val}`);
          }
          return;
        }
        if (e.target.dataset && e.target.dataset.crusAddScar) {
          const val = e.target.value;
          const ent = army.entries.find((x) => x.entryId === e.target.dataset.crusAddScar);
          if (ent && val) {
            if (!Array.isArray(ent.crusadeScars)) ent.crusadeScars = [];
            ent.crusadeScars.push(val);
            this._saveArmies();
            this.render();
            this.onToast(`🩹 Added Battle Scar: ${val}`);
          }
          return;
        }
        if (e.target.id === 'selBfArmySwitch') {
          this.activeArmyId = e.target.value;
          this.allyBrowser = null;
          this.lineupImpactReturn = null;
          this.browseFaction = null;
          this.gtDiffListId = '';
          this.render();
          return;
        }
        if (e.target.id === 'selBfBattleSize') {
          army.battleSize = e.target.value;
          this._saveArmies();
          this.render();
          return;
        }
        if (e.target.id === 'selBfFaction') {
          const nextFac = e.target.value;
          if (army.faction !== nextFac) {
            delete army.detachmentUndo;
            delete army.detachmentLineups;
            delete army.lineupLibrary;
            delete army.allyRepairUndo;
            this.lineupImpactReturn = null;
            this.allyBrowser = null;
            army.faction = nextFac;
            const dets = getDetachmentsForFaction(this.CODEX, nextFac);
            const firstId = dets[0] ? dets[0].id : null;
            army.detachmentId = firstId;
            army.detachmentIds = firstId ? [firstId] : [];
            this.browseFaction = null;
            this.gtDiffListId = '';
            this.catalogScope = 'faction';
            const allowedIds = new Set(this._getAvailableUnitsForFaction(nextFac).map((u) => u.id));
            army.entries = (army.entries || []).filter((en) => allowedIds.has(en.unitId));
            const remainingEntryIds = new Set(army.entries.map((en) => en.entryId));
            for (const en of army.entries) {
              en.enhancementId = null;
              if (en.attachedToEntryId && !remainingEntryIds.has(en.attachedToEntryId)) {
                en.attachedToEntryId = null;
              }
              if (en.embarkedInEntryId && !remainingEntryIds.has(en.embarkedInEntryId)) {
                en.embarkedInEntryId = null;
              }
            }
            this._saveArmies();
            this.render();
            this.onToast(`Switched army faction to ${nextFac}`);
          }
          return;
        }
        // Quick Add / Replace Detachment dropdown in header
        if (e.target.id === 'selBfDetachment') {
          const val = e.target.value;
          if (!val) return;
          const isAdd = val.startsWith('ADD:');
          this._stageDetachmentChange(army, isAdd ? 'add' : 'replace', isAdd ? val.slice(4) : val);
          return;
        }
        if (e.target.id === 'selBfCompareDetachment' && this.detachmentPreview?.armyId === army.id) {
          this.detachmentPreview.compareIds = e.target.value ? e.target.value.split(',') : [];
          this.render();
          this.container.querySelector('#selBfCompareDetachment')?.focus({ preventScroll: true });
          return;
        }
        if (e.target.id === 'selBfOutgoingAlly' && this.allySwap?.armyId === army.id) {
          this.allySwap.outgoing = e.target.value;
          this.render();
          this.container.querySelector('#selBfOutgoingAlly')?.focus({ preventScroll: true });
          return;
        }
        if (['selBfRepairEntry', 'selBfRepairAction'].includes(e.target.id) && this.allyRepair?.armyId === army.id) {
          const draft = this.allyRepair;
          if (e.target.id === 'selBfRepairEntry') {
            draft.entryId = e.target.value;
            draft.search = '';
          } else if (e.target.value) draft.actions.set(draft.entryId, e.target.value);
          else draft.actions.delete(draft.entryId);
          this.render();
          this.container.querySelector(`#${e.target.id}`)?.focus({ preventScroll: true });
          return;
        }
        if (e.target.matches('[data-bf-replacement-filter]') && this.allyBrowser?.armyId === army.id) {
          this.allyBrowser.filters[e.target.dataset.bfReplacementFilter] = e.target.checked;
          const list = this.container.querySelector('#bfCatalogList');
          if (list) list.innerHTML = this._renderCatalogItemsHTML(army);
          return;
        }
        if (this.detachmentPreview?.armyId === army.id) {
          const preview = this.detachmentPreview;
          const { id, value } = e.target;
          if (id === 'selBfComparisonSize' || id === 'chkBfDifferencesOnly' ||
              (preview.lineups && ['selBfEditLineup', 'selBfAddLineupDetachment', 'selBfLineupPreset'].includes(id))) {
            if (id === 'selBfComparisonSize') {
              preview.battleSize = BATTLE_SIZES.some((size) => size.id === value) ? value : '';
            } else if (id === 'chkBfDifferencesOnly') {
              preview.differencesOnly = e.target.checked;
            } else if (id === 'selBfEditLineup' && Object.hasOwn(preview.lineups, value)) {
              preview.editing = value;
              delete preview.removePreset;
            } else if (id === 'selBfLineupPreset') {
              const { editing } = preview;
              const options = getDetachmentsForFaction(this.CODEX, army.faction);
              const saved = normalizeDetachmentLineups(army.detachmentLineups, options);
              const preset = normalizeLineupLibrary(army.lineupLibrary, options, saved).presets.find(({ id }) => id === value);
              if (preset) {
                preview.lineups[editing] = [...preset.ids];
                preview.presetIds[editing] = preset.id;
              } else delete preview.presetIds[editing];
              preview.metadata[editing] = { name: preset?.name || '', note: preset?.note || '' };
              delete preview.removePreset;
            } else if (id === 'selBfAddLineupDetachment') {
              const lineup = preview.lineups[preview.editing];
              if (lineup.length < 4 && !lineup.includes(value) &&
                  getDetachmentsForFaction(this.CODEX, army.faction).some((det) => det.id === value)) lineup.push(value);
            }
            this.render();
            this.container.ownerDocument.getElementById(id)?.focus({ preventScroll: true });
            return;
          }
        }
        // Independent Codex Faction switcher inside Detachments & Stratagems tabs
        if (e.target.id === 'selBfBrowseFaction') {
          const val = e.target.value;
          this.browseFaction = val === '__ACTIVE__' ? null : val;
          this.browseDetId = null;
          if (this.subTab === 'stratagems') {
            if (val === 'ALL') this.stratSource = 'all-armies';
            else if (val !== '__ACTIVE__') this.stratSource = 'faction';
            else this.stratSource = 'active';
          }
          this.render();
          return;
        }

        if (e.target.dataset && e.target.dataset.bfTier) {
          const entry = army.entries.find((x) => x.entryId === e.target.dataset.bfTier);
          if (entry) {
            entry.models = Math.max(1, Math.min(30, parseInt(e.target.value, 10) || 1));
            const catMap = this._getCatalogMap();
            const u = catMap.get(entry.unitId);
            if (u) {
              entry.savedModels = entry.models;
              entry.savedBasePts = computeBaseUnitPoints(entry, u, this.CODEX);
              delete entry.savedPts;
            }
            if (u && hasCustomWargearChoices(entry.wargearChoices)) {
              const issues = validateEntryWargearChoices(entry, u, this.CODEX);
              if (issues.length) {
                this.onToast(`⚠️ Squad resized to ${entry.models}m — check Wargear limits (${issues.length} issue${issues.length > 1 ? 's' : ''})!`);
              }
            }
            this._saveArmies();
            this.render();
          }
          return;
        }
        if (e.target.dataset && e.target.dataset.bfWgSelect !== undefined) {
          const eid = e.target.dataset.bfEntry;
          const oi = parseInt(e.target.dataset.bfWgSelect, 10);
          const val = e.target.value;
          const entry = army.entries.find((x) => x.entryId === eid);
          if (entry) {
            if (!entry.wargearChoices) entry.wargearChoices = {};
            if (val === '' || val === 'default') {
              delete entry.wargearChoices[oi];
            } else {
              const ci = parseInt(val, 10);
              const qty = parseInt(e.target.dataset.bfWgQty || '1', 10) || 1;
              entry.wargearChoices[oi] = { [ci]: qty };
            }
            if (!hasCustomWargearChoices(entry.wargearChoices)) entry.wargearChoices = null;
            this._saveArmies();
            this.render();
          }
          return;
        }
        if (e.target.dataset && e.target.dataset.bfDetAssign) {
          const enhId = e.target.dataset.bfDetAssign;
          const targetEntryId = e.target.value || null;
          const selectedDets = getSelectedDetachments(army, this.CODEX);
          const allSelectedEnh = getAllSelectedEnhancements(selectedDets);
          const enhObj = allSelectedEnh.find((x) => x.id === enhId);
          if (!enhObj) return;
          // Clear previous holder of this exact enhancement first
          for (const x of (army.entries || [])) {
            if (x.enhancementId === enhId) x.enhancementId = null;
          }
          if (targetEntryId) {
            const entry = army.entries.find((x) => x.entryId === targetEntryId);
            const catMap = this._getCatalogMap();
            const u = entry && catMap.get(entry.unitId);
            const eng = getEngine();
            if (entry && u) {
              if (eng && eng.canUnitTakeEnhancement) {
                const check = eng.canUnitTakeEnhancement(u, enhObj, this.CODEX);
                if (!check.eligible) {
                  this.onToast(`🚫 ${u.name} cannot take ${enhObj.name}: ${check.reason}`);
                  this.render();
                  return;
                }
              }
              const validation = validateArmy(army, catMap, this.CODEX);
              const addingNewSlot = !entry.enhancementId;
              if (addingNewSlot && validation.enhCount >= validation.maxEnh) {
                this.onToast(`🚫 Army already has ${validation.enhCount}/${validation.maxEnh} Enhancements — unequip one first.`);
                this.render();
                return;
              }
              entry.enhancementId = enhId;
              this._saveArmies();
              this.render();
              this.onToast(`★ Attached ${enhObj.name} (+${enhObj.pts} pts) to ${u.name}!`);
              return;
            }
          }
          this._saveArmies();
          this.render();
          return;
        }
        if (e.target.dataset && e.target.dataset.bfEnh) {
          const entry = army.entries.find((x) => x.entryId === e.target.dataset.bfEnh);
          if (entry) {
            const nextId = e.target.value || null;
            if (nextId) {
              const catMap = this._getCatalogMap();
              const u = catMap.get(entry.unitId);
              const selectedDets = getSelectedDetachments(army, this.CODEX);
              const enhObj = getAllSelectedEnhancements(selectedDets).find((x) => x.id === nextId);
              const eng = getEngine();
              if (u && enhObj && eng && eng.canUnitTakeEnhancement) {
                const check = eng.canUnitTakeEnhancement(u, enhObj, this.CODEX);
                if (!check.eligible) {
                  this.onToast(`🚫 ${u.name} cannot take ${enhObj.name}: ${check.reason}`);
                  this.render();
                  return;
                }
              }
            }
            entry.enhancementId = nextId;
            this._saveArmies();
            this.render();
          }
          return;
        }
        if (e.target.dataset && e.target.dataset.bfAttach) {
          const entry = army.entries.find((x) => x.entryId === e.target.dataset.bfAttach);
          if (entry) {
            entry.attachedToEntryId = e.target.value || null;
            this._saveArmies();
            this.render();
            if (entry.attachedToEntryId) {
              const catMap = this._getCatalogMap();
              const uL = catMap.get(entry.unitId);
              const bgE = army.entries.find((x) => x.entryId === entry.attachedToEntryId);
              const uB = bgE && catMap.get(bgE.unitId);
              if (uL && uB) this.onToast(`🔗 Combined ${uL.name} to lead ${uB.name}!`);
            }
          }
          return;
        }
        if (e.target.dataset && e.target.dataset.bfEmbark) {
          const entry = army.entries.find((x) => x.entryId === e.target.dataset.bfEmbark);
          if (entry) {
            entry.embarkedInEntryId = e.target.value || null;
            this._saveArmies();
            this.render();
            if (entry.embarkedInEntryId) {
              const catMap = this._getCatalogMap();
              const uP = catMap.get(entry.unitId);
              const trE = army.entries.find((x) => x.entryId === entry.embarkedInEntryId);
              const uT = trE && catMap.get(trE.unitId);
              if (uP && uT) this.onToast(`🚛 Embarked ${entry.models}× ${uP.name} inside ${uT.name}!`);
            }
          }
        }
      });

      this.container.addEventListener('input', (e) => {
        const army = this.getActiveArmy();
        if (e.target.id === 'inpBfArmyName') {
          army.name = e.target.value;
          this._saveArmies();
          const opt = this.container.querySelector(`#selBfArmySwitch option[value="${army.id}"]`);
          if (opt) opt.textContent = `${army.name || 'Untitled Army'} (${army.faction})`;
          return;
        }
        if (e.target.id === 'inpBfCodexSearch') {
          this.codexSearch = e.target.value;
          const shelf = this.container.querySelector('#bfCodexShelf');
          if (shelf) shelf.innerHTML = this._renderCodexShelfGroupsHTML(army);
          return;
        }
        if (e.target.id === 'inpBfDetSearch') {
          this.detSearch = e.target.value;
          this.render();
          const inp = this.container.querySelector('#inpBfDetSearch');
          if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
          return;
        }
        if (e.target.id === 'inpBfUnitSearch') {
          this.catalogSearch = e.target.value;
          const listEl = this.container.querySelector('#bfCatalogList');
          if (listEl) listEl.innerHTML = this._renderCatalogItemsHTML(army);
          return;
        }
        if (e.target.id === 'inpBfRepairSearch' && this.allyRepair?.armyId === army.id) {
          const draft = this.allyRepair;
          draft.search = e.target.value;
          const entry = army.entries.find(({ entryId }) => entryId === draft.entryId);
          const select = this.container.querySelector('#selBfRepairAction');
          if (entry && select) {
            const catalog = this._getCatalogMap();
            select.innerHTML = this._allyRepairActionOptions(army, catalog, this._allyChangeContext(army, catalog), entry, draft);
          }
          return;
        }
        if (['inpBfLineupName', 'inpBfLineupNote'].includes(e.target.id) && this.detachmentPreview?.lineups &&
            this.detachmentPreview.armyId === army.id) {
          const planner = this.detachmentPreview;
          planner.metadata[planner.editing][e.target.id === 'inpBfLineupName' ? 'name' : 'note'] = e.target.value;
          return;
        }
        if (e.target.id === 'inpBfStratSearch') {
          this.stratSearch = e.target.value;
          const gridEl = this.container.querySelector('#bfStratGrid');
          if (gridEl) gridEl.innerHTML = this._renderStratagemCardsHTML(army);
          return;
        }
        if (e.target.id === 'inpBfFaqSearch') {
          this.faqSearch = e.target.value;
          const listEl = this.container.querySelector('#bfCodexFaqList');
          const fac = e.target.dataset.bfFaqFac || this.browseFaction || army.faction;
          if (listEl) listEl.innerHTML = this._renderCodexGwFaqsItemsHTML(fac);
        }
      });
    }

    // =========================================================================
    // SUB-TAB 1: ALL 29 ARMIES & CODEXES LIBRARY (WARHAMMER 40K APP REFERENCE)
    // =========================================================================
    _renderCodexShelfGroupsHTML(activeArmy) {
      const cat = this.getCatalog() || [];
      const factions = this._getAllFactions();
      const q = (this.codexSearch || '').trim().toLowerCase();

      const unitsByFac = new Map();
      for (const u of cat) unitsByFac.set(u.faction, (unitsByFac.get(u.faction) || 0) + 1);

      const savedCountByFac = new Map();
      for (const a of this.armies) savedCountByFac.set(a.faction, (savedCountByFac.get(a.faction) || 0) + 1);

      const groups = ALLIANCE_ORDER
        .filter((al) => this.codexAlliance === 'ALL' || this.codexAlliance === al.id)
        .map((al) => {
          const list = factions.filter((f) => {
            const fa = FACTION_ALLIANCE[f] || 'Imperium';
            if (fa !== al.id) return false;
            if (!q) return true;
            const dets = getDetachmentsForFaction(this.CODEX, f);
            const hay = `${f} ${al.id} ${dets.map((d) => d.name).join(' ')}`.toLowerCase();
            return hay.includes(q);
          });
          if (!list.length) return '';

          return `
            <section class="bf-alliance-group">
              <div class="bf-alliance-head">
                <span>${al.icon} ${esc(al.label)}</span>
                <span class="bf-alliance-cnt">${list.length} Arm${list.length === 1 ? 'y' : 'ies'}</span>
              </div>
              <div class="bf-codex-shelf-grid">
                ${list.map((fac) => {
                  const fCol = this._factionColor(fac);
                  const spriteKey = FACTION_ICON_SPRITE[fac] || 'intercessor';
                  const spriteUrl = this.MODELS ? this.MODELS.getSpriteUrl(spriteKey) : null;
                  const unitCnt = unitsByFac.get(fac) || 0;
                  const dets = getDetachmentsForFaction(this.CODEX, fac);
                  const ownDets = SM_CHAPTERS.has(fac) ? dets.filter((d) => d.faction === fac) : dets;
                  const stratCnt = dets.reduce((acc, d) => acc + ((d.stratagems || []).length), 0);
                  const rules = (this.CODEX && this.CODEX.ARMY_RULES && this.CODEX.ARMY_RULES[fac]) || [];
                  const primaryRule = rules[0] ? rules[0].name : 'Faction Rules';
                  const isActive = activeArmy && activeArmy.faction === fac;
                  const savedCnt = savedCountByFac.get(fac) || 0;
                  const dpSet = Array.from(new Set(dets.map((d) => getDetachmentDp(d)))).sort();
                  const dpSpan = dpSet.length > 1 ? `${dpSet[0]}–${dpSet[dpSet.length - 1]} DP` : (dpSet[0] ? `${dpSet[0]} DP` : '');

                  return `
                    <article class="bf-faction-card ${isActive ? 'is-active' : ''}" style="--fac-col:${fCol};">
                      <div class="bf-fc-top">
                        <div class="bf-fc-sprite">
                          ${spriteUrl ? `<img src="${esc(spriteUrl)}" alt="${esc(fac)}" loading="lazy" />` : ''}
                        </div>
                        <div class="bf-fc-info">
                          <div class="bf-fc-title-row">
                            <strong class="bf-fc-name">${esc(fac)}</strong>
                            ${isActive ? `<span class="bf-active-tag">ACTIVE</span>` : (savedCnt ? `<span class="bf-saved-tag">${savedCnt} Saved</span>` : '')}
                          </div>
                          <div class="bf-fc-rule">⚔️ ${esc(primaryRule)}</div>
                          <div class="bf-fc-stats">
                            <span><strong>${unitCnt}</strong> Units</span>
                            <span><strong>${dets.length}</strong> Dets${SM_CHAPTERS.has(fac) ? ` (${ownDets.length} Ch.)` : ''}${dpSpan ? ` <em class="bf-dp-mini">${dpSpan}</em>` : ''}</span>
                            <span><strong>${stratCnt}</strong> Strats</span>
                          </div>
                        </div>
                      </div>
                      <div class="bf-fc-actions">
                        <button type="button" class="btn btn-sm btn-primary" data-bf-codex-build="${esc(fac)}" data-bf-force-new="${this.pickingNewArmyFaction ? '1' : '0'}">
                          ${this.pickingNewArmyFaction ? '＋ Create Army' : (savedCnt ? '🛡️ Open Army' : '⚔️ Build Army')}
                        </button>
                        <button type="button" class="btn btn-sm" data-bf-codex-det="${esc(fac)}">📜 Codex (${dets.length})</button>
                        <button type="button" class="btn btn-sm" data-bf-codex-strat="${esc(fac)}">⚡ Strats</button>
                      </div>
                    </article>
                  `;
                }).join('')}
              </div>
            </section>
          `;
        }).filter(Boolean);

      if (!groups.length) {
        return `<div class="empty-note">No armies or detachments match "${esc(this.codexSearch)}".</div>`;
      }
      return groups.join('');
    }

    _renderAllCodexesTabHTML(activeArmy) {
      const factions = this._getAllFactions();
      const impCnt = factions.filter((f) => (FACTION_ALLIANCE[f] || 'Imperium') === 'Imperium').length;
      const chaosCnt = factions.filter((f) => FACTION_ALLIANCE[f] === 'Chaos').length;
      const xenosCnt = factions.filter((f) => FACTION_ALLIANCE[f] === 'Xenos').length;
      const totalUnits = (this.getCatalog() || []).length;
      const totalDets = ((this.CODEX && this.CODEX.DETACHMENTS) || []).length;
      const totalStrats = (this.CODEX && this.CODEX.TOTAL_STRATAGEMS) || 0;

      return `
        ${this.pickingNewArmyFaction ? `
          <div class="bf-new-army-banner">
            <div>
              <strong>🛡️ Create a New Army — Pick Any of All ${factions.length} Official 11th Edition Armies Below</strong>
              <div style="font-size:12px;color:var(--muted);margin-top:2px;">Click <strong>＋ Create Army</strong> on any faction card to start a fresh Battle Forge roster with its official Detachments &amp; 3-DP budget.</div>
            </div>
            <button type="button" id="btnBfCancelNewPick" class="btn btn-sm">✕ Cancel</button>
          </div>
        ` : ''}

        <div class="bf-codex-toolbar">
          <div class="bf-codex-toolbar-top">
            <div>
              <div class="bf-codex-kicker">WARHAMMER 40,000 · 11TH EDITION COMPLETE CODEX COMPENDIUM</div>
              <div style="font-size:12.5px;color:var(--muted);margin-top:2px;">
                All <strong>${factions.length} Armies</strong> · <strong>${totalUnits.toLocaleString()} Units</strong> · <strong>${totalDets} Detachments (1–3 DP)</strong> · <strong>${totalStrats.toLocaleString()} Stratagems</strong>
              </div>
            </div>
            <input type="text" id="inpBfCodexSearch" class="bf-search-input" style="max-width:320px;" value="${esc(this.codexSearch)}" placeholder="Search all 29 armies or detachments…" aria-label="Search all 29 armies and codexes" />
          </div>
          <div class="bf-pill-group">
            <button type="button" class="preset-pill ${this.codexAlliance === 'ALL' ? 'active-pill' : ''}" data-bf-alliance="ALL">🌐 All ${factions.length} Armies</button>
            <button type="button" class="preset-pill ${this.codexAlliance === 'Imperium' ? 'active-pill' : ''}" data-bf-alliance="Imperium">🦅 Imperium (${impCnt})</button>
            <button type="button" class="preset-pill ${this.codexAlliance === 'Chaos' ? 'active-pill' : ''}" data-bf-alliance="Chaos">☠️ Chaos (${chaosCnt})</button>
            <button type="button" class="preset-pill ${this.codexAlliance === 'Xenos' ? 'active-pill' : ''}" data-bf-alliance="Xenos">👽 Xenos (${xenosCnt})</button>
          </div>
        </div>

        <div id="bfCodexShelf" class="bf-codex-shelf">
          ${this._renderCodexShelfGroupsHTML(activeArmy)}
        </div>
      `;
    }

    // =========================================================================
    // SUB-TAB 2: BATTLE FORGE UNIT CATALOG & ROSTER
    // =========================================================================
    _renderCatalogItemsHTML(army) {
      const units = this._getAvailableUnitsForFaction(army.faction, army);
      const q = (this.catalogSearch || '').trim().toLowerCase();
      const catMap = this._getCatalogMap();
      const selectedDets = getSelectedDetachments(army, this.CODEX);
      const alliedRules = getActiveAlliedRules(selectedDets);
      const allyPools = buildAlliedPools(army, catMap, this.CODEX, selectedDets);
      const browser = this.catalogScope === 'allies' && this.allyBrowser?.armyId === army.id ? this.allyBrowser : null;
      const browsePool = browser && allyPools.find(({ key }) => key === browser.key);
      const outgoing = browser?.outgoing && army.entries.find(({ entryId }) => entryId === browser.outgoing);
      const unavailable = new Map();
      if (this.showUnavailable) {
        for (const unit of catMap.values()) {
          const native = isNativeUnit(unit, army.faction);
          const relevant = alliedRules.some(({ rule }) => rule.sourceFactions?.includes(unit.faction)) ||
            isUniversalAlly(unit, army.faction);
          if (!q && !native && !relevant) continue;
          if (this.catalogScope === 'allies' && native && !unitKeywords(unit).some((word) => EMBEDDED_ALLY_KEYWORDS.has(word.toUpperCase()))) continue;
          if (this.catalogScope === 'faction' && native && unit.faction !== army.faction && !this.includeSharedSM) continue;
          const issue = getUnitDetachmentIssue(unit, army.faction, selectedDets, alliedRules);
          if (!issue) continue;
          unavailable.set(unit.id, issue);
          units.push(unit);
        }
      }
      const countMap = new Map();
      for (const e of (army.entries || [])) {
        const eu = catMap.get(e.unitId);
        const ck = eu && eu.ruleOfThreeGroup ? `grp:${eu.faction}:${eu.ruleOfThreeGroup}` : e.unitId;
        countMap.set(ck, (countMap.get(ck) || 0) + 1);
      }

      const matchesSmartQ = (u, rawQ) => {
        const stopW = new Set(['with', 'and', 'of', 'the', 'in', 'on', 'for', 'a', 'an', 'to']);
        const normT = (t) => {
          const s = t.replace(/[^a-z0-9]+/g, '');
          return s.length > 3 && s.endsWith('s') && !s.endsWith('ss') && !s.endsWith('us') && !s.endsWith('is') ? s.slice(0, -1) : s;
        };
        const toks = rawQ.split(/\s+/).map(normT).filter((t) => t && !stopW.has(t));
        if (!toks.length) return true;
        const hayRaw = [u.name || '', u.faction || '', ...unitKeywords(u), ...(u.searchAliases || []), ...((u.weapons || []).map((w) => (w && w.name) || ''))].join(' ').toLowerCase();
        const hayNorm = hayRaw.replace(/['’]/g, '').replace(/[^a-z0-9]+/g, ' ');
        return toks.every((tok) => hayNorm.includes(tok) || hayRaw.includes(tok));
      };

      let filtered = units.filter((u) => {
        if (browsePool && !browsePool.matches(u)) return false;
        if (outgoing?.unitId === u.id) return false;
        if (u.isLegends && !this.includeLegends) return false;
        if (this.catalogRole === 'errata') {
          if (!getUnitErrataEntry(u.id)) return false;
        } else if (this.catalogRole !== 'all') {
          const effRole = classifyEffectiveUnitRole(u, army, this.CODEX, catMap, selectedDets);
          if (effRole !== this.catalogRole) return false;
        }
        if (q) return matchesSmartQ(u, q);
        return true;
      });

      const swaps = new Map();
      if (outgoing) {
        const { fits, sameSlot, affordable, owned } = browser.filters;
        const ownedIds = owned && new Set(this.armies.flatMap(({ entries }) => (entries || [])
          .filter((entry) => entry.owned ?? getPaintStage(entry.paintStatus).id !== 'unbuilt').map(({ unitId }) => unitId)));
        const context = this._allyChangeContext(army, catMap);
        filtered = filtered.filter((unit) => {
          if (ownedIds && !ownedIds.has(unit.id)) return false;
          const [swap] = this._allySwapOptions(army, unit, catMap, outgoing.entryId, context);
          if (!swap) return !fits && !sameSlot && !affordable;
          const { blockers, sameSlot: matchesSlot, points, replacementPts, fits: withinLimits } = swap;
          swaps.set(unit.id, { blockers, sameSlot: matchesSlot, points, replacementPts, fits: withinLimits });
          return (!fits || withinLimits) && (!sameSlot || matchesSlot) && (!affordable || replacementPts <= points);
        });
      }

      const roleOrder = { character: 0, battleline: 1, transport: 2, other: 3 };
      const replacementRank = (unit) => {
        const swap = swaps.get(unit.id);
        if (unavailable.has(unit.id) || (outgoing && (!swap || swap.blockers.length))) return 2;
        return swap && !swap.fits ? 1 : 0;
      };
      filtered.sort((a, b) => {
        const blocked = replacementRank(a) - replacementRank(b);
        if (blocked) return blocked;
        const ra = roleOrder[classifyEffectiveUnitRole(a, army, this.CODEX, catMap, selectedDets)];
        const rb = roleOrder[classifyEffectiveUnitRole(b, army, this.CODEX, catMap, selectedDets)];
        if (ra !== rb) return ra - rb;
        return a.name.localeCompare(b.name);
      });

      if (!filtered.length) {
        return `<div class="empty-note">${outgoing ? 'No replacements match these filters. Try another search or clear a filter.' : 'No eligible units match this view. Try another search or unit scope.'}</div>`;
      }

      const eligible = filtered.filter((unit) => !unavailable.has(unit.id));
      const excluded = filtered.filter((unit) => unavailable.has(unit.id));
      const eligibleCap = this.catalogScope === 'all' && !q ? 140 : eligible.length;
      const excludedCap = !q ? 30 : excluded.length;
      const shown = [...eligible.slice(0, eligibleCap), ...excluded.slice(0, excludedCap)];
      const firstExcluded = excluded[0]?.id;

      return shown.map((u) => {
        const tiers = getCostTiersForUnit(this.CODEX, u);
        const startM = tiers[0] ? tiers[0].models : (u.models || 1);
        const inArmy = countMap.get(u.ruleOfThreeGroup ? `grp:${u.faction}:${u.ruleOfThreeGroup}` : u.id) || 0;
        const nextPrice = computeEntryPricingDetails({ models: startM }, u, this.CODEX, selectedDets, { copyIndex: inArmy + 1, armyFaction: army.faction });
        const startPts = nextPrice.pts;
        const allowance = getAlliedAllowance(allyPools, u, startPts);
        const swap = swaps.get(u.id);
        const addIssue = unavailable.get(u.id) || (outgoing ? swap?.blockers.join(' ') : allowance.blockers.join(' '));
        const offerSwap = outgoing ? Boolean(swap) : !unavailable.has(u.id) && allowance.blockers.length &&
          allyPools.some((pool) => pool.matches(u) && pool.entries.some(({ entry }) => entry.unitId !== u.id));
        const copyInfo = getUnitMaxCopies(u, army, this.CODEX, catMap, selectedDets);
        const role = copyInfo.role;
        const blGrant = copyInfo.grant;
        const isDetGrantedBl = Boolean(blGrant && blGrant.active);
        const roleTag = role === 'character' ? (isEpicHero(u) ? 'EPIC HERO' : 'CHARACTER')
          : (isDetGrantedBl ? `BATTLELINE · ${blGrant.detachmentName}` : (role === 'battleline' ? 'BATTLELINE' : (role === 'transport' ? 'TRANSPORT' : 'UNIT')));
        const roleTitle = isDetGrantedBl
          ? `Granted BATTLELINE by ${blGrant.detachmentName} (${blGrant.ruleName}) — up to 6 units allowed!`
          : `Max ${copyInfo.max} cop${copyInfo.max === 1 ? 'y' : 'ies'} per army`;
        const spriteUrl = this.MODELS ? this.MODELS.getSpriteUrl(u.modelKey, u.customPhotoUrl, u.id) : null;
        const qtyCls = inArmy > copyInfo.max ? 'over-cap' : (inArmy === copyInfo.max ? 'at-cap' : '');
        const isExternalFac = u.faction !== army.faction;
        const catLdrRule = role === 'character' ? findLeaderRule(this.CODEX, u) : null;
        const catIsSup = Boolean(catLdrRule && (catLdrRule.isSupport || catLdrRule.canCoLead || catLdrRule.role === 'support'));
        const catCanLead = (catLdrRule && catLdrRule.canLead) || [];
        const unitWords = String(u.name || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !/^(squad|team|tank|knight|leman|russ|space|marine|chaos|battle|guard|with|heavy|storm|land|raider)$/.test(w));
        const sigWeapons = (u.weapons || [])
          .filter((w) => w && w.name && !/close combat weapon|armoured tracks|armoured hull|armoured feet|knives and fists/i.test(w.name))
          .slice()
          .sort((a, b) => {
            const na = a.name.toLowerCase();
            const nb = b.name.toLowerCase();
            const mA = unitWords.some((tok) => na.includes(tok)) ? 1 : 0;
            const mB = unitWords.some((tok) => nb.includes(tok)) ? 1 : 0;
            if (mA !== mB) return mB - mA;
            const actA = a.active ? 1 : 0;
            const actB = b.active ? 1 : 0;
            if (actA !== actB) return actB - actA;
            return (Number(b.S) || 0) - (Number(a.S) || 0);
          })
          .map((w) => w.name.replace(/\s*[—–-]\s*(standard|supercharge|strike|sweep|aimed|point blank|saturation|focused fire)$/i, ''));
        const uniqueSigWeapons = Array.from(new Set(sigWeapons)).slice(0, 2);

        return `
          ${u.id === firstExcluded ? `<div class="bf-unavailable-heading">Unavailable units (${excluded.length})</div>` : ''}
          <div class="bf-cat-row">
            <div class="bf-thumb">
              ${spriteUrl ? `<img src="${esc(spriteUrl)}" alt="${esc(u.name)}" loading="lazy" />` : ''}
            </div>
            <div class="bf-cat-info">
              <div class="bf-cat-name">
                <span>${esc(u.name)}</span>
                ${u.isLegends ? `<span class="legends-pill" title="Official Warhammer Legends 11th Edition datasheet">📜 LEGENDS</span>` : ''}
                ${(() => {
                  const er = getUnitErrataEntry(u.id);
                  return er ? `<button type="button" class="unit-errata-pill" data-open-unit-errata="${esc(u.id)}" title="Updated ${esc(er.date)}: ${esc(er.summary)} — Click to inspect diff">📡 Errata</button>` : '';
                })()}
                ${inArmy ? `<span class="bf-qty-pill ${qtyCls}" title="In roster: ${inArmy} of max ${copyInfo.max}">×${inArmy}/${copyInfo.max}</span>` : ''}
                ${u.firingDeck ? `<span class="fd-badge" style="font-size:9.5px;padding:1px 6px;" title="Official 11th Ed Firing Deck ${u.firingDeck} (Cap ${u.transportCap || u.firingDeck})">🔥 FD ${u.firingDeck}</span>` : ''}
                ${catLdrRule ? `<span class="bf-attach-role-tag ${catIsSup ? 'support' : 'leader'}" title="${esc(catLdrRule.coLeadNote || '')}">${catIsSup ? '✚ SUPPORT' : '👑 LEADER'}</span>` : ''}
                ${isExternalFac ? `<span class="bf-chap-pill">${esc(u.faction)}</span>` : ''}
              </div>
              <div class="bf-cat-meta">
                <span class="bf-role-tag role-${role}${isDetGrantedBl ? ' role-battleline-grant' : ''}" title="${esc(roleTitle)}">${esc(roleTag)}</span>
                ${blGrant && !blGrant.active && blGrant.conditional ? `<span class="bf-det-bl-cond" title="${esc(blGrant.detachmentName)}: Assign a ${esc((blGrant.requiresWarlordKeywords || []).join(' '))} Warlord to unlock BATTLELINE (max 6)">🔒 Max 6 w/ Warlord</span>` : ''}
                <span>${startM}m · <strong>${startPts} pts</strong>${nextPrice.progressiveDelta > 0 ? ` <small style="color:var(--warning);font-weight:800;" title="Next copy enters Official GW MFM progressive pricing (+${nextPrice.progressiveDelta} pts)">(${esc(nextPrice.progressiveLabel)})</small>` : (nextPrice.isAlliedPrice ? ` <small style="color:var(--info);font-weight:800;" title="Official GW MFM Assigned Agents Allied price (${nextPrice.alliedDelta > 0 ? '+' : ''}${nextPrice.alliedDelta} pts)">(Allied)</small>` : '')}</span>
                ${(() => {
                  const P = (typeof window !== 'undefined' && window.W40K_PRICES) ? window.W40K_PRICES : null;
                  const pi = P ? P.getUnitPrice(u, startM) : null;
                  return pi
                    ? `<a href="${esc(pi.url)}" target="_blank" rel="noopener noreferrer" class="th-cat-price" title="ThriftHammer Best: ${P.formatUsd(pi.totalPrice)} (GW MSRP ${P.formatUsd(pi.totalMsrp)}${pi.pctOff > 0 ? ` · -${pi.pctOff}%` : ''}) — ${esc(pi.boxName)}">💵 ${P.formatUsd(pi.totalPrice)}${pi.pctOff > 0 ? ` <small>-${pi.pctOff}%</small>` : ''}</a>`
                    : '';
                })()}
                <span class="bf-mini-stats">T${u.stats.T} · ${u.stats.Sv}+${u.stats.Inv ? `/${u.stats.Inv}++` : ''} · ${u.stats.W}W</span>
              </div>
              ${renderUnitKeywords(u)}
              ${swap ? `<div class="bf-ally-limits"><span>${swap.points} → ${swap.replacementPts} pts${swap.sameSlot ? ' · Same slot' : ''}${swap.fits ? ' · Fits' : swap.blockers.length ? '' : ' · Limit still exceeded'}</span></div>` : ''}
              ${!outgoing && allowance.notes.length ? `<div class="bf-ally-limits">${allowance.notes.map((note) => `<span>${esc(note)}</span>`).join('')}</div>` : ''}
              ${addIssue ? `<div class="bf-add-issue" id="bf-add-issue-${esc(u.id)}">${esc(addIssue)}</div>` : ''}
              ${uniqueSigWeapons.length ? `
                <div class="bf-cat-weapons" title="Signature Weapons: ${esc(uniqueSigWeapons.join(' · '))}" style="font-size:11px;color:var(--muted);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
                  ⚔️ ${esc(uniqueSigWeapons.join(' · '))}
                </div>
              ` : ''}
              ${catCanLead.length ? `
                <div class="bf-cat-attach-hint" title="Official Bodyguard units ${esc(u.name)} can attach to: ${esc(catCanLead.join(', '))}">
                  🔗 Joins: ${esc(catCanLead.slice(0, 3).join(', '))}${catCanLead.length > 3 ? ` +${catCanLead.length - 3} more` : ''}${catIsSup ? ' · <strong style="color:var(--success);">Can join alongside a 👑 Leader</strong>' : ''}
                </div>
              ` : ''}
            </div>
            <div class="bf-catalog-actions">
              ${!outgoing ? `<button type="button" class="btn btn-sm btn-primary bf-add-btn" data-bf-add-unit="${esc(u.id)}"
                ${addIssue ? `disabled aria-describedby="bf-add-issue-${esc(u.id)}"` : ''}>${addIssue ? 'Unavailable' : '＋ Add'}</button>` : ''}
              ${offerSwap ? `<button type="button" class="btn btn-sm bf-add-btn" data-bf-preview-ally-swap="${esc(u.id)}"
                aria-label="Preview swap for ${esc(u.name)}">Preview swap</button>` : ''}
            </div>
          </div>
        `;
      }).join('') + (eligible.length > eligibleCap || excluded.length > excludedCap
        ? '<div class="empty-note">Search to find additional units in this view.</div>' : '');
    }

    _buildConfiguredCombatItems(army) {
      const ENG = typeof window !== 'undefined' ? window.W40K_ENGINE : null;
      const catMap = this._getCatalogMap();
      const selectedDets = getSelectedDetachments(army, this.CODEX);
      const detRules = selectedDets.flatMap((d) => (d.rules || []).filter((r) => r && r.combatEffect));
      const allEnh = getAllSelectedEnhancements(selectedDets);
      const attachedIds = new Set(army.entries.filter((e) => e.attachedToEntryId).map((e) => e.entryId));
      const copyIdxMap = buildEntryCopyIndexMap(army, catMap);
      const items = [];
      for (const entry of army.entries) {
        if (attachedIds.has(entry.entryId)) continue;
        const baseU = catMap.get(entry.unitId);
        if (!baseU) continue;
        const cfg = buildConfiguredUnitForEntry(entry, baseU, this.CODEX);
        let effU = cfg.unit || baseU;
        const attachedEntries = army.entries.filter((x) => x.attachedToEntryId === entry.entryId);
        const attached = attachedEntries.map((x) => catMap.get(x.unitId)).filter(Boolean);
        if (attached.length && ENG && ENG.buildAttachedUnit) {
          effU = ENG.buildAttachedUnit(effU, attached, this.CODEX);
        }
        const enhIds = [entry.enhancementId, ...attachedEntries.map((x) => x.enhancementId)].filter(Boolean);
        const enhObjs = enhIds.map((eid) => allEnh.find((x) => x.id === eid)).filter(Boolean);
        const entryPts = computeEntryPoints(entry, baseU, this.CODEX, selectedDets, { copyIndex: copyIdxMap.get(entry.entryId) || 1, armyFaction: army.faction })
          + attachedEntries.reduce((sum, ae) => {
            const au = catMap.get(ae.unitId);
            return sum + (au ? computeEntryPoints(ae, au, this.CODEX, selectedDets, { copyIndex: copyIdxMap.get(ae.entryId) || 1, armyFaction: army.faction }) : 0);
          }, 0);
        items.push({
          unit: effU,
          pts: entryPts,
          options: { attacker: { enhancements: enhObjs, detachmentRules: detRules } }
        });
      }
      return items;
    }

    _renderOpponentBriefingHTML(army, validation) {
      const ENG = typeof window !== 'undefined' ? window.W40K_ENGINE : null;
      if (!ENG || !ENG.generateOpponentBriefing || !army.entries.length) return '';
      const items = this._buildConfiguredCombatItems(army);
      const br = ENG.generateOpponentBriefing(items);
      const g = br.gotchas;
      const cards = [
        ['⚡ Fights First', g.fightsFirst],
        ['☠️ Fight on Death', g.fightOnDeath],
        ['🔫 Shoot on Death', g.shootOnDeath],
        ['🎯 Infiltrators', g.infiltrators],
        ['🏃 Scouts Move', g.scouts],
        ['🛰️ Deep Strike', g.deepStrike],
        ['👁️ Lone Operative', g.loneOperative],
        ['💨 Stealth', g.stealth],
        ['🔥 Torrent Overwatch', g.overwatchTorrent],
        ['💥 Deadly Demise', g.deadlyDemise],
        ['💚 Feel No Pain', g.feelNoPain],
        ['🔄 Regeneration', g.regeneration]
      ].filter(([, arr]) => arr && arr.length);

      return `
        <div class="bf-audit-panel bf-briefing-panel">
          <div class="bf-audit-head">
            <div>
              <strong>🤝 Pre-Game Opponent Briefing &amp; "Gotcha" Sportsmanship Card (${br.totalGotchaFlags} Flag${br.totalGotchaFlags === 1 ? '' : 's'})</strong>
              <span class="bf-audit-sub">Hand or text this summary to your opponent before Turn 1 so nobody gets blindsided!</span>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" id="btnBfCopyBriefing" class="btn btn-xs btn-primary">📋 Copy Text</button>
              <button type="button" id="btnBfPrintBriefing" class="btn btn-xs">🖨️ Print / PDF</button>
              <button type="button" class="btn btn-xs" data-bf-close-panel="briefing">✕ Close</button>
            </div>
          </div>
          ${cards.length ? `
            <div class="bf-gotcha-grid">
              ${cards.map(([title, list]) => `
                <div class="bf-gotcha-card">
                  <div class="bf-gotcha-title">${esc(title)}</div>
                  <div class="bf-gotcha-list">${list.map((x) => `<span>${esc(x)}</span>`).join('')}</div>
                </div>
              `).join('')}
            </div>
          ` : `<div class="bf-audit-note ok">✅ Clean straightforward datasheet army — zero hidden Fights First / Lone Op / Infiltrate gotchas!</div>`}
          <div class="bench-table-wrap">
            <table class="bench-table bf-brief-table">
              <thead><tr><th>Unit</th><th>Move</th><th>Shoot Threat (M+Gun)</th><th>Max Charge (M+12")</th><th>Save / Inv</th><th>Total OC</th></tr></thead>
              <tbody>
                ${br.threatTable.map((r) => `
                  <tr>
                    <td data-br-col="unit"><strong>${r.models}× ${esc(r.name)}</strong></td>
                    <td data-br-col="stat" data-br-lbl="Move" class="mono">${r.moveIn}"</td>
                    <td data-br-col="stat" data-br-lbl="Shoot" class="mono">${r.shootThreatIn ? `${r.shootThreatIn}"${r.hasAssault ? ' +Adv' : ''}` : 'Melee'}</td>
                    <td data-br-col="stat" data-br-lbl="Charge" class="mono">${r.chargeThreatIn}"</td>
                    <td data-br-col="stat" data-br-lbl="Sv/Inv" class="mono">${esc(r.sv)}/${esc(r.inv)}</td>
                    <td data-br-col="stat" data-br-lbl="OC" class="mono"><strong>${r.oc}</strong></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    _renderMatchupMatrixHTML(army) {
      const ENG = typeof window !== 'undefined' ? window.W40K_ENGINE : null;
      if (!ENG || !ENG.computeArmyMatchupMatrix || !army.entries.length) return '';
      const catalog = this.getCatalog() || [];
      const rawMetaLists = (typeof window !== 'undefined' && window.W40K_META_LISTS && window.W40K_META_LISTS.LISTS)
        ? window.W40K_META_LISTS.LISTS : null;
      const gtLists = Array.isArray(rawMetaLists)
        ? rawMetaLists
        : (rawMetaLists && typeof rawMetaLists === 'object'
          ? Object.entries(rawMetaLists).map(([id, obj]) => ({ id, ...obj }))
          : []);
      // Sort GT lists so #1 tournament winners and freshest events appear first across all factions
      gtLists.sort((a, b) => {
        const ra = Number(a.ranking) || 99;
        const rb = Number(b.ranking) || 99;
        if (ra !== rb) return ra - rb;
        return String(b.date || '').localeCompare(String(a.date || ''));
      });

      const otherSaved = this.armies.filter((a) => a.id !== army.id && a.entries && a.entries.length > 0);
      if (!this.matchupEnemyKey) {
        if (otherSaved.length) this.matchupEnemyKey = `saved::${otherSaved[0].id}`;
        else if (gtLists.length) this.matchupEnemyKey = `gt::${gtLists[0].id}`;
        else this.matchupEnemyKey = `saved::${army.id}`;
      }

      let enemyLabel = 'Opponent Army';
      let enemyItems = [];
      if (this.matchupEnemyKey.startsWith('saved::')) {
        const sid = this.matchupEnemyKey.slice(7);
        const oppArmy = this.armies.find((a) => a.id === sid) || army;
        enemyLabel = `${oppArmy.name} (${oppArmy.faction})`;
        enemyItems = this._buildConfiguredCombatItems(oppArmy);
      } else if (this.matchupEnemyKey.startsWith('gt::')) {
        const gid = this.matchupEnemyKey.slice(4);
        const gt = gtLists.find((l) => l.id === gid) || gtLists[0];
        if (gt) {
          const rankTag = gt.ranking ? `#${gt.ranking} ` : '';
          enemyLabel = `${rankTag}${gt.faction} · ${gt.detachment || 'GT List'} (${gt.player || 'Top Finish'})`;
          if (gt.text) {
            try {
              const parsed = parseArmyFromText(gt.text, catalog, this.CODEX, {
                faction: gt.faction,
                detachmentHint: gt.detachment
              });
              const parsedArmy = parsed && ((parsed.armies && parsed.armies[0]) || parsed.army);
              if (parsedArmy && parsedArmy.entries && parsedArmy.entries.length) {
                enemyItems = this._buildConfiguredCombatItems(parsedArmy);
              }
            } catch { /* fallback to structured units if present */ }
          }
          if (!enemyItems.length && Array.isArray(gt.units)) {
            for (const row of gt.units) {
              const nmLow = String(row.name || '').toLowerCase();
              const found = catalog.find((u) => u.faction === gt.faction && u.name.toLowerCase() === nmLow)
                || catalog.find((u) => u.name.toLowerCase() === nmLow);
              if (found) {
                const cloneU = JSON.parse(JSON.stringify(found));
                if (row.models && row.models > 0) cloneU.models = row.models;
                enemyItems.push({ unit: cloneU, pts: Number(row.pts) || Number(found.pts) || 100 });
              }
            }
          }
        }
      }

      const myItems = this._buildConfiguredCombatItems(army);
      const mat = ENG.computeArmyMatchupMatrix(myItems, enemyItems, { mode: this.matchupMode, trials: 200, maxUnits: 7 });

      return `
        <div class="bf-audit-panel bf-matchup-panel">
          <div class="bf-audit-head">
            <div>
              <strong>⚔️ Army-vs-Army Matchup Heatmap (Click Any Cell → Live HD-2D Arena Duel!)</strong>
              <span class="bf-audit-sub">Compare your top combat squads against any saved army or Top-Finish GT list.</span>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              <button type="button" class="preset-pill ${this.matchupMode === 'shooting' ? 'active-pill' : ''}" data-bf-hm-mode="shooting">🎯 Shoot</button>
              <button type="button" class="preset-pill ${this.matchupMode === 'fighting' ? 'active-pill' : ''}" data-bf-hm-mode="fighting">⚔️ Fight</button>
              <button type="button" class="preset-pill ${this.matchupMode === 'both' ? 'active-pill' : ''}" data-bf-hm-mode="both">💥 Both</button>
              <button type="button" class="btn btn-xs" data-bf-close-panel="matchup">✕ Close</button>
            </div>
          </div>

          <div class="ff-controls">
            <span class="ff-lbl">Opponent List:</span>
            <select id="selBfMatchupEnemy" class="ff-select ff-select-wide" aria-label="Choose Opponent Army for Matchup Heatmap">
              <optgroup label="🛡️ Saved Battle Forge Armies">
                ${this.armies.filter((a) => a.entries && a.entries.length).map((a) => `<option value="saved::${esc(a.id)}" ${this.matchupEnemyKey === `saved::${a.id}` ? 'selected' : ''}>${esc(a.name)} (${esc(a.faction)} · ${a.entries.length} units)${a.id === army.id ? ' [Mirror]' : ''}</option>`).join('')}
              </optgroup>
              ${gtLists.length ? `
                <optgroup label="🏆 Top-Finish GT Tournament Lists (${gtLists.length})">
                  ${gtLists.map((g) => `<option value="gt::${esc(g.id)}" ${this.matchupEnemyKey === `gt::${g.id}` ? 'selected' : ''}>${g.ranking ? `#${g.ranking} ` : ''}${esc(g.faction)} — ${esc(g.detachment || 'GT')} (${esc(g.player || g.event || 'GT')})</option>`).join('')}
                </optgroup>
              ` : ''}
            </select>
          </div>

          ${mat.topThreats.length ? `
            <div class="bf-audit-mvps">
              <span class="sb-mini-lbl">⚠️ Biggest Enemy Threats in ${esc(enemyLabel)}:</span>
              ${mat.topThreats.map((t, i) => `<span class="bf-threat-pill">#${i + 1} ${t.unit.models}× ${esc(t.unit.name)} (~${Math.round(t.avgPtsThreat)} pts avg kill)</span>`).join('')}
            </div>
          ` : ''}

          ${mat.myUnits.length && mat.enemyUnits.length ? `
            <div class="bf-hm-mob-hint">← Swipe grid sideways to compare all ${mat.enemyUnits.length} enemy squads · Tap any cell to duel →</div>
            <div class="bench-table-wrap bf-hm-scroll-wrap">
              <table class="bench-table bf-hm-table">
                <thead>
                  <tr>
                    <th>Your Squad ↓ vs Enemy →</th>
                    ${mat.enemyUnits.map((eu) => `<th>${eu.models}× ${esc(eu.name.length > 16 ? eu.name.slice(0, 15) + '…' : eu.name)}<div class="bench-sub">${eu.pts} pts</div></th>`).join('')}
                  </tr>
                </thead>
                <tbody>
                  ${mat.myUnits.map((mu, r) => {
                    const bestCol = mat.bestTargets[r] ? mat.bestTargets[r].enemyIdx : -1;
                    return `
                      <tr>
                        <td><strong>${mu.models}× ${esc(mu.name)}</strong><div class="bench-sub">${mu.pts} pts</div></td>
                        ${mat.cells[r].map((cell, c) => {
                          const eu = mat.enemyUnits[c];
                          const heatCls = cell.efficiency >= 0.85 ? 'hm-great' : (cell.efficiency >= 0.45 ? 'hm-ok' : 'hm-low');
                          const isBest = c === bestCol;
                          return `
                            <td class="bf-hm-cell ${heatCls} ${isBest ? 'hm-best' : ''}" data-bf-hm-my="${esc(mu.id)}" data-bf-hm-mym="${mu.models}" data-bf-hm-en="${esc(eu.id)}" data-bf-hm-enm="${eu.models}" title="Click to duel ${mu.models}× ${esc(mu.name)} vs ${eu.models}× ${esc(eu.name)} live in the HD-2D Arena!">
                              <div class="hm-val">${Math.round(cell.dmgPct)}%${isBest ? ' ★' : ''}</div>
                              <div class="hm-sub">${cell.meanDmg.toFixed(1)}W · ${cell.efficiency.toFixed(2)}×</div>
                            </td>
                          `;
                        }).join('')}
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            </div>
          ` : `<div class="empty-note">Could not match enemy units for heatmap.</div>`}
        </div>
      `;
    }

  _renderGtDiffHTML(army, validation) {
      const catalog = this.getCatalog() || [];
      const ML = typeof window !== 'undefined' ? window.W40K_META_LISTS : null;
      const rawLists = ML
        ? (Array.isArray(ML) ? ML : (Array.isArray(ML.LISTS) ? ML.LISTS : (ML.LISTS && typeof ML.LISTS === 'object' ? Object.entries(ML.LISTS).map(([id, obj]) => ({ id, ...obj })) : [])))
        : [];
      const sorted = rawLists.filter((l) => l && l.text).sort((a, b) => {
        const sameA = a.faction === army.faction ? 0 : 1;
        const sameB = b.faction === army.faction ? 0 : 1;
        if (sameA !== sameB) return sameA - sameB;
        const ra = Number(a.ranking) || 99;
        const rb = Number(b.ranking) || 99;
        if (ra !== rb) return ra - rb;
        return String(b.date || '').localeCompare(String(a.date || ''));
      });
      if (!sorted.length) {
        return `<div class="bf-audit-panel"><div class="empty-note">No Top-Finish GT Lists available to compare.</div></div>`;
      }
      const sameFac = sorted.filter((l) => l.faction === army.faction);
      const otherFac = sorted.filter((l) => l.faction !== army.faction);
      let chosen = sorted.find((l) => l.id === this.gtDiffListId);
      if (!chosen || (this.gtDiffListId === '' && sameFac.length)) {
        chosen = sameFac[0] || sorted[0];
        this.gtDiffListId = chosen.id;
      }
      const diff = compareArmyAgainstMetaList(army, chosen, catalog, this.CODEX);
      const P = (typeof window !== 'undefined' && window.W40K_PRICES) ? window.W40K_PRICES : null;
      const costDiffStr = (diff.myCostUsd !== null && diff.gtCostUsd !== null && P)
        ? `${P.formatUsd(diff.myCostUsd)} vs ${P.formatUsd(diff.gtCostUsd)}`
        : (diff.gtCostUsd !== null && P ? `GT: ${P.formatUsd(diff.gtCostUsd)}` : '—');
      const costSubStr = (diff.myCostUsd !== null && diff.gtCostUsd !== null && P)
        ? `${diff.gtCostUsd >= diff.myCostUsd ? `+${P.formatUsd(diff.gtCostUsd - diff.myCostUsd)} for GT list` : `${P.formatUsd(diff.myCostUsd - diff.gtCostUsd)} cheaper than yours`}`
        : 'ThriftHammer live estimate';
      const rankLbl = chosen.ranking ? `#${chosen.ranking} ` : '';
      return `
        <div class="bf-audit-panel bf-gtdiff-panel">
          <div class="bf-audit-head">
            <div>
              <strong>🏆 Compare My Army vs Top-Finish GT Winner (${esc(rankLbl)}${esc(chosen.player || chosen.faction)} · ${esc(chosen.faction)})</strong>
              <span class="bf-audit-sub">Spot shared core units, winning tech pieces you're missing, and points/cost differences side by side.</span>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
              <button type="button" class="btn btn-xs btn-primary" data-bf-load-gt-diff="${esc(chosen.id)}">🛡️ Load Full GT List</button>
              <button type="button" class="btn btn-xs" data-bf-close-panel="gtdiff">✕ Close</button>
            </div>
          </div>

          <div class="ff-controls">
            <span class="ff-lbl">GT Winner List:</span>
            <select id="selBfGtDiffList" class="ff-select ff-select-wide" aria-label="Choose Top-Finish GT List to Compare Against">
              ${sameFac.length ? `
                <optgroup label="🏆 Same Faction — ${esc(army.faction)} (${sameFac.length} GT Lists)">
                  ${sameFac.map((g) => `<option value="${esc(g.id)}" ${g.id === chosen.id ? 'selected' : ''}>${g.ranking ? `#${g.ranking} ` : ''}${esc(g.player || 'Top Finish')} — ${esc(g.detachment || 'GT')} (${esc(g.event || g.date || 'GT')})</option>`).join('')}
                </optgroup>
              ` : ''}
              <optgroup label="🌍 All Other Factions (${otherFac.length} GT Lists)">
                ${otherFac.map((g) => `<option value="${esc(g.id)}" ${g.id === chosen.id ? 'selected' : ''}>${g.ranking ? `#${g.ranking} ` : ''}${esc(g.faction)} — ${esc(g.detachment || 'GT')} (${esc(g.player || 'Top Finish')})</option>`).join('')}
              </optgroup>
            </select>
          </div>

          <div class="bf-audit-kpis">
            <div class="ff-kpi">
              <span class="ff-kpi-lbl">Shared Core Overlap</span>
              <strong class="ff-kpi-val" style="color:var(--primary);">${diff.overlapPct}%</strong>
              <span class="ff-kpi-sub">${diff.shared.length} shared · ${diff.gtOnly.length} GT tech picks</span>
            </div>
            <div class="ff-kpi" title="GT list points recalculated using current Dec 2026 MFM points">
              <span class="ff-kpi-lbl">Points &amp; Units</span>
              <strong class="ff-kpi-val">${diff.mySummary.totalPts.toLocaleString()} <small>vs</small> ${diff.gtSummary.totalPts.toLocaleString()}</strong>
              <span class="ff-kpi-sub">${diff.mySummary.unitCount} units (${diff.mySummary.totalModels}m) vs ${diff.gtSummary.unitCount} (${diff.gtSummary.totalModels}m)</span>
            </div>
            <div class="ff-kpi">
              <span class="ff-kpi-lbl">Role Split (Yours vs GT)</span>
              <strong class="ff-kpi-val" style="font-size:14px;">👑 ${diff.mySummary.roles.character}v${diff.gtSummary.roles.character} · ⚔️ ${diff.mySummary.roles.battleline}v${diff.gtSummary.roles.battleline} · 🚛 ${diff.mySummary.roles.transport}v${diff.gtSummary.roles.transport}</strong>
              <span class="ff-kpi-sub">Characters · Battleline · Transports</span>
            </div>
            <div class="ff-kpi">
              <span class="ff-kpi-lbl">ThriftHammer Cost Gap</span>
              <strong class="ff-kpi-val" style="font-size:15px;">${esc(costDiffStr)}</strong>
              <span class="ff-kpi-sub">${esc(costSubStr)}</span>
            </div>
          </div>

          <div class="bf-gtdiff-dets">
            <span><strong>Your Detachment(s):</strong> ${esc(diff.mySummary.detachments.join(' + ') || 'None')}</span>
            <span><strong>GT Detachment(s):</strong> ${esc(diff.gtSummary.detachments.join(' + ') || chosen.detachment || 'Unknown')}</span>
          </div>

          <div class="bf-gtdiff-cols">
            <div class="bf-gtdiff-col">
              <div class="bf-gtdiff-col-head shared">✅ Shared Core (${diff.shared.length})</div>
              ${diff.shared.length ? diff.shared.map((r) => `
                <div class="bf-gtdiff-row">
                  <div>
                    <strong>${esc(r.name)}</strong>
                    <div class="bench-sub">Yours: ${r.myCopies}× (${r.myModels}m · ${r.myPts} pts) · GT: ${r.gtCopies}× (${r.gtModels}m · ${r.gtPts} pts)</div>
                  </div>
                  <span class="bf-pts-badge">${r.deltaModels === 0 ? 'Match' : `${r.deltaModels > 0 ? '+' : ''}${r.deltaModels}m`}</span>
                </div>
              `).join('') : `<div class="empty-note">No shared units yet — check the GT Winner's Tech Picks!</div>`}
            </div>

            <div class="bf-gtdiff-col">
              <div class="bf-gtdiff-col-head gt-only">🏆 GT Tech Picks You Don't Have (${diff.gtOnly.length})</div>
              ${diff.gtOnly.length ? diff.gtOnly.map((r) => `
                <div class="bf-gtdiff-row">
                  <div>
                    <strong>${r.copies > 1 ? `${r.copies}× ` : ''}${esc(r.name)}</strong>
                    <div class="bench-sub">${r.models}m · ${r.pts} pts</div>
                  </div>
                  ${r.unit ? `<button type="button" class="btn btn-xs btn-primary" data-bf-add-unit="${esc(r.unit.id)}">＋ Add</button>` : `<span class="bf-pts-badge">${r.pts} pts</span>`}
                </div>
              `).join('') : `<div class="empty-note">You already run every unit from this GT list!</div>`}
            </div>

            <div class="bf-gtdiff-col">
              <div class="bf-gtdiff-col-head my-only">🛡️ Your Unique Picks (${diff.myOnly.length})</div>
              ${diff.myOnly.length ? diff.myOnly.map((r) => `
                <div class="bf-gtdiff-row">
                  <div>
                    <strong>${r.copies > 1 ? `${r.copies}× ` : ''}${esc(r.name)}</strong>
                    <div class="bench-sub">${r.models}m · ${r.pts} pts</div>
                  </div>
                  <span class="bf-pts-badge">${r.pts} pts</span>
                </div>
              `).join('') : `<div class="empty-note">Every unit in your list also appears in this GT list!</div>`}
            </div>
          </div>
        </div>
      `;
    }

  _renderArmyAuditHTML(army, validation) {
      const ENG = typeof window !== 'undefined' ? window.W40K_ENGINE : null;
      if (!ENG || !ENG.auditArmyRoster || !army.entries.length) return '';
      const items = this._buildConfiguredCombatItems(army);
      const audit = ENG.auditArmyRoster(items, { battlePtsLimit: validation.limit, mode: 'both', trials: 500 });
      const resPct = Math.min(100, Math.round((audit.deepStrikePts / Math.max(1, audit.maxReservesPts)) * 100));
      const pList = [
        { title: 'Anti-Horde (T3–T4)', ...audit.pillars.antiInfantry },
        { title: 'Anti-Elite (T5–T6 2+)', ...audit.pillars.antiElite },
        { title: 'Anti-Armor (T12 2+)', ...audit.pillars.antiTank }
      ];
      const ownedCounts = {};
      for (const e of army.entries) ownedCounts[e.unitId] = (ownedCounts[e.unitId] || 0) + 1;
      const P = typeof window !== 'undefined' ? window.W40K_PRICES : null;
      const selectedDets = getSelectedDetachments(army, this.CODEX);
      const alliedRules = getActiveAlliedRules(selectedDets);
      const eligibleCatalog = (this.getCatalog() || []).filter((unit) =>
        !getUnitDetachmentIssue(unit, army.faction, selectedDets, alliedRules));
      const rec = ENG.recommendRosterUpgrades ? ENG.recommendRosterUpgrades(audit, eligibleCatalog, {
        faction: army.faction,
        remainingPts: Math.max(0, validation.limit - validation.totalPts),
        ownedCounts,
        getPriceFn: P ? ((u, m) => P.getUnitPrice(u, m)) : null,
        limit: 4
      }) : null;
      const advisor = computeSmartListTuningAdvisor(army, audit, validation, this.getCatalog() || [], this.CODEX, P);
      return `
        <div class="bf-audit-panel">
          <div class="bf-audit-head">
            <div>
              <strong>📊 Whole-Army Lethality, OC &amp; Reserves Audit (${audit.unitCount} Combat Unit${audit.unitCount === 1 ? '' : 's'} · ${audit.totalPts.toLocaleString()} pts)</strong>
              <span class="bf-audit-sub">Combined Shoot + Fight output across your entire army (including custom wargear, Leaders &amp; Detachment rules).</span>
            </div>
            <button type="button" class="btn btn-xs" data-bf-close-panel="audit">✕ Close</button>
          </div>
          <div class="bf-audit-kpis">
            <div class="ff-kpi"><span class="ff-kpi-lbl">Total Wounds Pool</span><strong class="ff-kpi-val">${audit.totalWounds} W</strong><span class="ff-kpi-sub">${audit.totalModels} total models</span></div>
            <div class="ff-kpi"><span class="ff-kpi-lbl">Total Army OC</span><strong class="ff-kpi-val">${audit.totalOC}</strong><span class="ff-kpi-sub">${audit.actionMonkeyUnits} cheap action/scoring units</span></div>
            <div class="ff-kpi"><span class="ff-kpi-lbl">Deep Strike / Reserves</span><strong class="ff-kpi-val" style="color:${audit.reservesOverCap ? 'var(--danger)' : 'var(--success)'};">${audit.deepStrikePts} <small>/ ${audit.maxReservesPts}</small></strong><span class="ff-kpi-sub">${audit.deepStrikeUnits} DS units (${resPct}% of 50% cap)</span></div>
            <div class="ff-kpi"><span class="ff-kpi-lbl">Anti-Tank Threats</span><strong class="ff-kpi-val">${audit.antiTankUnitCount}</strong><span class="ff-kpi-sub">Units dealing ≥4.5 W/turn into T12 2+</span></div>
          </div>
          <div class="bf-audit-pillars">
            ${pList.map((p) => `
              <div class="bf-pillar-card p-${p.status}">
                <div class="bf-pillar-top">
                  <span>${esc(p.title)}</span>
                  <span class="bf-pillar-grade">${p.grade} · ${esc(p.label || (p.status === 'strong' ? 'Strong' : (p.status === 'good' ? 'Solid' : (p.status === 'warn' ? 'Thin' : 'Gap'))))}</span>
                </div>
                <div class="bf-pillar-val"><strong>${p.scoreDmg.toFixed(1)}</strong> avg W/turn</div>
              </div>
            `).join('')}
          </div>
          ${(audit.warnings.length || audit.strengths.length) ? `
            <div class="bf-audit-notes">
              ${audit.warnings.map((w) => `<div class="bf-audit-note warn">⚠️ ${esc(w)}</div>`).join('')}
              ${audit.strengths.map((s) => `<div class="bf-audit-note ok">✅ ${esc(s)}</div>`).join('')}
            </div>
          ` : ''}
          ${advisor && (advisor.diagnostics.length || advisor.swaps.length) ? `
            <div class="bf-advisor-box">
              <div class="bf-rec-head">
                <strong>🎯 Competitive List-Tuning &amp; Codex Swap Advisor (${esc(army.faction)} · ${advisor.charPtsPct}% Characters · ${advisor.screenCount} Screen${advisor.screenCount === 1 ? '' : 's'})</strong>
              </div>
              <div class="bf-adv-diags">
                ${advisor.diagnostics.map((d) => `<span class="bf-adv-pill sev-${d.severity}">${d.icon} <strong>${esc(d.label)}:</strong> ${esc(d.detail)}</span>`).join('')}
              </div>
              ${advisor.swaps.length ? `
                <div class="bf-rec-grid" style="margin-top:7px;">
                  ${advisor.swaps.map((sw) => `
                    <div class="bf-rec-card bf-swap-card">
                      <div class="bf-rec-top">
                        <strong>${sw.dropEntry ? `⇄ Swap for ${sw.addUnit.models}× ${esc(sw.addUnit.name)}` : `＋ Add ${sw.addUnit.models}× ${esc(sw.addUnit.name)}`}</strong>
                        <span class="mono">${sw.addPts} pts${sw.dropEntry ? ` (${sw.netDelta >= 0 ? '+' : ''}${sw.netDelta} net)` : ''}${sw.priceUsd ? ` · ${P ? P.formatUsd(sw.priceUsd) : `$${sw.priceUsd.toFixed(0)}`}` : ''}</span>
                      </div>
                      <div class="bf-rec-reason"><strong>Fixes ${esc(sw.gapTag)}:</strong> ${esc(sw.reason)}${sw.dropEntry ? ` · Replaces ${esc(sw.dropName)} (${sw.dropPts} pts)` : ''}</div>
                      <div class="bf-rec-foot">
                        <button type="button" class="btn btn-xs btn-primary" data-bf-swap-add="${esc(sw.addUnit.id)}" data-bf-swap-drop="${esc(sw.dropEntry ? sw.dropEntry.entryId : '')}">${sw.dropEntry ? '⇄ Swap Now' : '＋ Add to Roster'}</button>
                        ${sw.priceUrl ? `<a href="${esc(sw.priceUrl)}" target="_blank" rel="noopener noreferrer" class="th-ext-link">ThriftHammer ↗</a>` : ''}
                      </div>
                    </div>
                  `).join('')}
                </div>
              ` : ''}
            </div>
          ` : ''}
          ${rec && rec.recommendations.length ? `
            <div class="bf-rec-box">
              <div class="bf-rec-head">
                <strong>🧠 Smart Upgrade Recommender · Fix ${esc(rec.focusLabel)} (Under ${rec.budgetCap.toLocaleString()} pts${rec.usingFallbackBudget ? ' · swap suggestion' : ' remaining'})</strong>
              </div>
              <div class="bf-rec-grid">
                ${rec.recommendations.map((r) => `
                  <div class="bf-rec-card">
                    <div class="bf-rec-top">
                      <strong>${r.unit.models}× ${esc(r.unit.name)}</strong>
                      <span class="mono">${r.pts} pts${r.priceUsd ? ` · ${P ? P.formatUsd(r.priceUsd) : `$${r.priceUsd.toFixed(0)}`}` : ''}</span>
                    </div>
                    <div class="bf-rec-reason">${esc(r.reason)}${r.dmgPer10Usd ? ` · ${r.dmgPer10Usd.toFixed(1)} W/\$10` : ''}</div>
                    <div class="bf-rec-foot">
                      <button type="button" class="btn btn-xs btn-primary" data-bf-add-unit="${esc(r.unit.id)}">＋ Add to Army</button>
                      ${r.priceUrl ? `<a href="${esc(r.priceUrl)}" target="_blank" rel="noopener noreferrer" class="th-ext-link">ThriftHammer ↗</a>` : ''}
                    </div>
                  </div>
                `).join('')}
              </div>
            </div>
          ` : ''}
          <div class="bench-table-wrap">
            <table class="bench-table mob-audit-cards">
              <thead><tr><th>Target Profile</th><th>Shoot Output</th><th>Melee Output</th><th>Combined Total W/Turn</th><th>Equiv. Target Squads Wiped</th></tr></thead>
              <tbody>
                ${audit.targets.map((row) => `
                  <tr>
                    <td data-ma-col="profile"><span class="bench-code">${esc(row.target.code)}</span><strong>${esc(row.target.label)}</strong></td>
                    <td data-ma-col="stat" data-ma-lbl="Shoot" class="mono">${row.shootDmg.toFixed(1)} W</td>
                    <td data-ma-col="stat" data-ma-lbl="Melee" class="mono">${row.fightDmg.toFixed(1)} W</td>
                    <td data-ma-col="stat" data-ma-lbl="Total" class="mono"><strong>${row.totalDmg.toFixed(1)} W</strong></td>
                    <td data-ma-col="stat" data-ma-lbl="Wipes/Rd" class="mono">${row.avgWipeUnits.toFixed(2)}×</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
          ${audit.mvps.length ? `
            <div class="bf-audit-mvps">
              <span class="sb-mini-lbl">🏅 Top Efficiency MVPs:</span>
              ${audit.mvps.map((m, i) => `<span class="bf-mvp-pill">#${i + 1} ${esc(m.models)}× ${esc(m.name)} (${m.bestEfficiency.toFixed(2)}× vs ${esc(m.bestTargetCode)})</span>`).join('')}
            </div>
          ` : ''}
        </div>
      `;
    }

    _renderRosterPaneHTML(army, validation) {
      const catMap = this._getCatalogMap();
      const selectedDets = validation.detachments;
      const alliedRules = getActiveAlliedRules(selectedDets);
      const allEnh = getAllSelectedEnhancements(selectedDets);
      const usedEnhIds = new Set((army.entries || []).map((e) => e.enhancementId).filter(Boolean));
      const attachedLeadersByBg = new Map();
      const embarkedByTransport = new Map();
      for (const en of (army.entries || [])) {
        if (en.attachedToEntryId) {
          if (!attachedLeadersByBg.has(en.attachedToEntryId)) attachedLeadersByBg.set(en.attachedToEntryId, []);
          attachedLeadersByBg.get(en.attachedToEntryId).push(en);
        }
        if (en.embarkedInEntryId) {
          if (!embarkedByTransport.has(en.embarkedInEntryId)) embarkedByTransport.set(en.embarkedInEntryId, []);
          embarkedByTransport.get(en.embarkedInEntryId).push(en);
        }
      }
      const engForTr = getEngine();
      const armyTransports = (army.entries || []).filter((en) => {
        const uu = catMap.get(en.unitId);
        return uu && engForTr && engForTr.getTransportProfile && engForTr.getTransportProfile(this.CODEX, uu);
      });

      if (!army.entries.length) {
        return `
          <div class="empty-note" style="padding:32px 18px;">
            <div style="font-size:22px;margin-bottom:6px;">🛡️</div>
            <strong style="color:var(--fg);font-size:14px;">Your ${esc(army.faction)} Roster is Empty</strong>
            <div style="margin-top:4px;">Click <strong>＋ Add</strong> on units from the catalog to muster your army, spend your <strong>${validation.dpLimit} Detachment Points (DP)</strong> across 1–3 Detachments, attach Character Leaders, and launch units straight into the HD-2D Dice Arena.</div>
          </div>
        `;
      }

      const groups = [
        { key: 'character', title: 'Characters', icon: '👑' },
        { key: 'battleline', title: 'Battleline', icon: '⚔️' },
        { key: 'transport', title: 'Dedicated Transports', icon: '🚀' },
        { key: 'other', title: 'Other Datasheets', icon: '🛡️' }
      ];

      const copyIdxMap = buildEntryCopyIndexMap(army, catMap);
      const ptsOptsFor = (ent) => ({ copyIndex: copyIdxMap.get(ent.entryId) || 1, armyFaction: army.faction });

      return groups.map((g) => {
        const rows = army.entries.filter((e) => {
          const u = catMap.get(e.unitId);
          return u && classifyEffectiveUnitRole(u, army, this.CODEX, catMap, selectedDets) === g.key;
        });
        if (!rows.length) return '';
        const grpPts = rows.reduce((acc, e) => acc + computeEntryPoints(e, catMap.get(e.unitId), this.CODEX, selectedDets, ptsOptsFor(e)), 0);

        return `
          <div class="bf-roster-group">
            <div class="bf-group-head">
              <span>${g.icon} ${g.title} (${rows.length})</span>
              <span class="bf-group-pts">${grpPts.toLocaleString()} PTS</span>
            </div>
            <div class="bf-group-cards">
              ${rows.map((e) => {
                const u = catMap.get(e.unitId);
                const tiers = getCostTiersForUnit(this.CODEX, u);
                const cfg = buildConfiguredUnitForEntry(e, u, this.CODEX);
                const displayUnit = cfg.unit || u;
                const wgRule = (getEngine() && getEngine().getUnitWargearRules) ? getEngine().getUnitWargearRules(this.CODEX, u) : null;
                const wgActionOpts = ((wgRule && wgRule.o) || []).filter((o) => o && o.k !== 'note');
                const priceInfo = computeEntryPricingDetails(e, u, this.CODEX, selectedDets, ptsOptsFor(e));
                const totalPts = priceInfo.pts;
                const spriteUrl = this.MODELS ? this.MODELS.getSpriteUrl(u.modelKey, u.customPhotoUrl, u.id) : null;
                const isChar = g.key === 'character';
                const canBeWarlord = e.isWarlord || canSetUnitWarlord(u, army.faction, selectedDets, alliedRules);
                const rcBlGrant = getUnitBattlelineGrant(u, selectedDets, army, catMap);
                const eng = getEngine();
                const enhCheckFor = (enObj) => {
                  if (hasHoundpackLance(selectedDets) && isUnitWarDog(u)) {
                    const isHpEnh = selectedDets.some((d) => d.specialMustering && d.specialMustering.maxCharWarDogs && (d.enhancements || []).some((x) => x.id === enObj.id));
                    if (isHpEnh) return { eligible: true, reason: 'Houndpack Lance War Dog Character', restriction: enObj.restriction || '', isUpgrade: false };
                  }
                  return (eng && eng.canUnitTakeEnhancement)
                    ? eng.canUnitTakeEnhancement(u, enObj, this.CODEX)
                    : { eligible: isChar && !isEpicHero(u), reason: isEpicHero(u) ? 'Epic Hero cannot take Enhancements' : 'Non-Character', restriction: enObj.restriction || '', isUpgrade: Boolean(enObj.isUpgrade) };
                };
                const eligibleEnhForUnit = allEnh.filter((en) => enhCheckFor(en).eligible);
                const canTakeEnh = eligibleEnhForUnit.length > 0 || Boolean(e.enhancementId);
                const expanded = this.expandedEntryIds.has(e.entryId);
                const activeEnh = e.enhancementId ? allEnh.find((x) => x.id === e.enhancementId) : null;
                const activeEnhCheck = activeEnh ? enhCheckFor(activeEnh) : null;

                const ldrRule = isChar ? findLeaderRule(this.CODEX, u) : null;
                const isSupportChar = Boolean(ldrRule && (ldrRule.isSupport || ldrRule.canCoLead || ldrRule.role === 'support'));
                const eligibleBodies = (ldrRule && ldrRule.canLead && ldrRule.canLead.length)
                  ? army.entries.filter((bgE) => {
                      if (bgE.entryId === e.entryId) return false;
                      const bgU = catMap.get(bgE.unitId);
                      if (!bgU || !canLeaderLeadUnit(this.CODEX, u, bgU)) return false;
                      const curAttached = (attachedLeadersByBg.get(bgE.entryId) || []).filter((x) => x.entryId !== e.entryId);
                      if (curAttached.length === 0) return true;
                      if (curAttached.length >= 2) return false;
                      // 11th Ed Rule 24.34: 1 Primary Leader + 1 Support Character can ALWAYS attach together!
                      const otherU = catMap.get(curAttached[0].unitId);
                      const otherRule = otherU ? findLeaderRule(this.CODEX, otherU) : null;
                      const otherIsSup = Boolean(otherRule && (otherRule.isSupport || otherRule.canCoLead || otherRule.role === 'support'));
                      if (isSupportChar && !otherIsSup) return true;
                      if (!isSupportChar && otherIsSup) return true;
                      if (isSupportChar && ldrRule.footer && /even if/i.test(ldrRule.footer)) return true;
                      return false;
                    })
                  : [];
                const bgEligibleChars = (!isChar && eng && eng.getEligibleAttachmentsForBodyguard)
                  ? eng.getEligibleAttachmentsForBodyguard(this.CODEX, this.getCatalog() || [], u)
                  : { leaders: [], supports: [] };
                const attachedToBgEntry = e.attachedToEntryId ? army.entries.find((x) => x.entryId === e.attachedToEntryId) : null;
                const attachedToBgUnit = attachedToBgEntry ? catMap.get(attachedToBgEntry.unitId) : null;
                const myAttachedLeaders = attachedLeadersByBg.get(e.entryId) || [];
                const myTrProf = (eng && eng.getTransportProfile) ? eng.getTransportProfile(this.CODEX, u) : null;
                const myEmbarked = embarkedByTransport.get(e.entryId) || [];
                const myEmbarkedSpaces = myEmbarked.reduce((acc, pe) => {
                  const pu = catMap.get(pe.unitId);
                  const sp = (pu && eng && eng.canUnitEmbarkInTransport) ? eng.canUnitEmbarkInTransport(u, pu, this.CODEX).spacesPerModel : 1;
                  return acc + (Number(pe.models) || 1) * sp;
                }, 0);
                const myEmbarkedPts = myEmbarked.reduce((acc, pe) => acc + computeEntryPoints(pe, catMap.get(pe.unitId), this.CODEX, selectedDets, ptsOptsFor(pe)), 0);
                const eligibleTransportsForUnit = (!myTrProf && armyTransports.length && eng && eng.canUnitEmbarkInTransport)
                  ? armyTransports.filter((trE) => {
                      if (trE.entryId === e.entryId) return false;
                      const trU = catMap.get(trE.unitId);
                      return trU && eng.canUnitEmbarkInTransport(trU, u, this.CODEX).eligible;
                    })
                  : [];
                const embarkedInTrEntry = e.embarkedInEntryId ? army.entries.find((x) => x.entryId === e.embarkedInEntryId) : null;
                const embarkedInTrUnit = embarkedInTrEntry ? catMap.get(embarkedInTrEntry.unitId) : null;
                const combinedPts = totalPts + myAttachedLeaders.reduce((acc, le) => acc + computeEntryPoints(le, catMap.get(le.unitId), this.CODEX, selectedDets, ptsOptsFor(le)), 0);
                const isCombined = myAttachedLeaders.length > 0 || Boolean(attachedToBgUnit);
                const isLoadedTransport = myEmbarked.length > 0;

                // Group enhancements by Detachment if multiple Detachments are equipped, disabling any Enhancement this unit CANNOT legally take!
                const renderEnhOption = (en) => {
                  const chk = enhCheckFor(en);
                  const takenElsewhere = usedEnhIds.has(en.id) && e.enhancementId !== en.id;
                  const capReached = validation.enhCount >= validation.maxEnh && !e.enhancementId;
                  const dis = !chk.eligible || takenElsewhere || capReached;
                  const tag = !chk.eligible
                    ? ` [Ineligible${chk.restriction ? ': ' + chk.restriction : ''}]`
                    : (takenElsewhere ? ' [Used]' : (chk.isUpgrade ? ' [Upgrade]' : ''));
                  return `<option value="${esc(en.id)}" ${e.enhancementId === en.id ? 'selected' : ''} ${dis ? 'disabled' : ''}>${esc(en.name)} (+${en.pts} pts)${esc(tag)}</option>`;
                };
                let enhOptionsHtml = '<option value="">None</option>';
                if (canTakeEnh) {
                  if (selectedDets.length > 1) {
                    enhOptionsHtml += selectedDets.map((d) => {
                      if (!(d.enhancements || []).length) return '';
                      return `<optgroup label="${esc(d.name)} (${getDetachmentDp(d)} DP)">` +
                        d.enhancements.map(renderEnhOption).join('') +
                        `</optgroup>`;
                    }).join('');
                  } else {
                    enhOptionsHtml += allEnh.map(renderEnhOption).join('');
                  }
                }

                return `
                  <div class="bf-roster-card ${e.isWarlord ? 'is-warlord' : ''} ${myAttachedLeaders.length ? 'has-attached-leader' : ''}" data-bf-entry-card="${esc(e.entryId)}" tabindex="-1">
                    <div class="bf-rc-top">
                      <div class="bf-thumb lg">
                        ${spriteUrl ? `<img src="${esc(spriteUrl)}" alt="${esc(u.name)}" />` : ''}
                      </div>
                      <div class="bf-rc-main">
                        <div class="bf-rc-title-row">
                          <strong class="bf-rc-name">${esc(u.name)}</strong>
                          ${(() => {
                            const er = getUnitErrataEntry(u.id);
                            return er ? `<button type="button" class="unit-errata-pill" data-open-unit-errata="${esc(u.id)}" title="Updated ${esc(er.date)}: ${esc(er.summary)} — Click to inspect diff">📡 Errata</button>` : '';
                          })()}
                          ${u.faction !== army.faction ? `<span class="bf-chap-pill">${esc(u.faction)}</span>` : ''}
                          ${priceInfo.progressiveDelta > 0 ? `<span class="bf-wg-pill invalid" title="Official GW 11th Ed Munitorum Field Manual progressive copy pricing: ${esc(priceInfo.progressiveLabel)} costs +${priceInfo.progressiveDelta} pts">📈 ${esc(priceInfo.progressiveLabel)} (+${priceInfo.progressiveDelta}pts)</span>` : ''}
                          ${priceInfo.isAlliedPrice ? `<span class="bf-chap-pill" title="Official GW MFM Assigned Agents Allied cost (${priceInfo.alliedDelta > 0 ? '+' : ''}${priceInfo.alliedDelta} pts vs pure Imperial Agents)">🤝 Allied MFM (${priceInfo.alliedDelta > 0 ? '+' : ''}${priceInfo.alliedDelta}pts)</span>` : ''}
                          ${rcBlGrant && rcBlGrant.active ? `<span class="bf-det-bl-pill" title="Granted BATTLELINE by ${esc(rcBlGrant.detachmentName)} (${esc(rcBlGrant.ruleName)}) — up to 6 units allowed">⚔️ BATTLELINE · ${esc(rcBlGrant.detachmentName)} (Max 6)</span>` : ''}
                          ${e.isWarlord ? `<span class="bf-warlord-pill">👑 WARLORD</span>` : ''}
                          ${ldrRule ? `<span class="bf-attach-role-tag ${isSupportChar ? 'support' : 'leader'}" title="${esc(ldrRule.coLeadNote || '')}">${isSupportChar ? '✚ SUPPORT' : '👑 LEADER'}</span>` : ''}
                          ${activeEnh ? `<span class="bf-enh-tag">★ ${esc(activeEnh.name)} (+${activeEnh.pts}pts)</span>` : ''}
                          ${!cfg.validation.valid ? `<span class="bf-wg-pill invalid" title="${esc(cfg.validation.issues.map((x) => x.message).join(' | '))}">⚠️ Illegal Wargear (${cfg.validation.issues.length})</span>` : (cfg.hasCustomWargear ? `<span class="bf-wg-pill ok">⚙️ Custom Wargear${cfg.wargearPts ? ` (+${cfg.wargearPts}pts)` : ''}</span>` : '')}
                          ${myTrProf && myTrProf.fd > 0 ? `<span class="fd-badge" style="font-size:10px;padding:1px 7px;">🔥 FD ${myTrProf.fd} · Cap ${myTrProf.cap}</span>` : (myTrProf ? `<span class="fd-cap-badge" style="font-size:10px;padding:1px 7px;">🚛 Cap ${myTrProf.cap}</span>` : '')}
                          ${embarkedInTrUnit ? `<span class="bf-attached-pill">🚛 Embarked in ${esc(embarkedInTrUnit.name)}</span>` : ''}
                          ${attachedToBgUnit ? `<span class="bf-attached-pill">🔗 ${isSupportChar ? 'Supporting' : 'Leading'}: ${esc(attachedToBgUnit.name)}</span>` : ''}
                          ${myAttachedLeaders.length ? `<span class="bf-attached-pill">🔗 Attached Unit (${combinedPts} pts total)</span>` : ''}
                        </div>
                        ${renderUnitKeywords(u)}
                        <div class="bf-rc-controls">
                          ${tiers.length > 1 ? `
                            <label class="bf-inline-lbl">Size
                              <select data-bf-tier="${esc(e.entryId)}">
                                ${tiers.map((t) => {
                                  const tPts = computeEntryPricingDetails({ models: t.models }, u, this.CODEX, null, ptsOptsFor(e)).basePts;
                                  return `<option value="${t.models}" ${t.models === e.models ? 'selected' : ''}>${t.models} models · ${tPts} pts</option>`;
                                }).join('')}
                              </select>
                            </label>
                          ` : `<span class="bf-size-static">${e.models} model${e.models > 1 ? 's' : ''}</span>`}

                          ${canTakeEnh ? `
                            <label class="bf-inline-lbl bf-enh-inline-lbl">${eligibleEnhForUnit.some((x) => x.isUpgrade) && !isChar ? '★ Unit Upgrade' : '★ Enhancement'}
                              <select data-bf-enh="${esc(e.entryId)}" class="${activeEnhCheck && !activeEnhCheck.eligible ? 'bf-select-invalid' : ''}">${enhOptionsHtml}</select>
                            </label>
                          ` : (isChar && isEpicHero(u) ? `<span class="bf-enh-locked" title="11th Ed Core Rules: Epic Heroes cannot take Enhancements unless a Detachment has an Enhancement specifically naming them.">🚫 Epic Hero (No Enhancements)</span>` : (isChar && allEnh.length > 0 ? `<span class="bf-enh-locked" title="None of your active Detachment Enhancements match ${esc(u.name)}'s model/keyword restrictions.">🚫 No Eligible Detachment Enhancements</span>` : ''))}

                          ${ldrRule ? (eligibleBodies.length || attachedToBgEntry ? `
                            <label class="bf-inline-lbl">${isSupportChar ? '✚ Support Unit' : '👑 Lead Unit'}
                              <select data-bf-attach="${esc(e.entryId)}">
                                <option value="">Unattached (Solo)</option>
                                ${eligibleBodies.map((bgE) => {
                                  const bgU = catMap.get(bgE.unitId);
                                  const hasOthers = (attachedLeadersByBg.get(bgE.entryId) || []).filter((x) => x.entryId !== e.entryId).length;
                                  return `<option value="${esc(bgE.entryId)}" ${e.attachedToEntryId === bgE.entryId ? 'selected' : ''}>${esc(bgU.name)} (${bgE.models}m${hasOthers ? ' · +Co-Lead' : ''})</option>`;
                                }).join('')}
                              </select>
                            </label>
                          ` : `<span class="bf-leader-hint" title="Add one of these Bodyguard units to attach ${esc(u.name)}: ${esc(ldrRule.canLead.join(', '))}">🔗 Attaches to: ${esc(ldrRule.canLead.slice(0, 3).join(', '))}${ldrRule.canLead.length > 3 ? ` +${ldrRule.canLead.length - 3}` : ''}${isSupportChar ? ' · ✚ Can join a unit that ALREADY has a 👑 Leader' : ''}</span>`) : ''}

                          ${eligibleTransportsForUnit.length || embarkedInTrEntry ? `
                            <label class="bf-inline-lbl">🚛 Transport
                              <select data-bf-embark="${esc(e.entryId)}">
                                <option value="">On Foot</option>
                                ${eligibleTransportsForUnit.map((trE) => {
                                  const trU = catMap.get(trE.unitId);
                                  const trP = eng.getTransportProfile(this.CODEX, trU);
                                  return `<option value="${esc(trE.entryId)}" ${e.embarkedInEntryId === trE.entryId ? 'selected' : ''}>${esc(trU.name)} (${trP && trP.fd ? `FD ${trP.fd} · ` : ''}Cap ${trP ? trP.cap : '?'})</option>`;
                                }).join('')}
                              </select>
                            </label>
                          ` : ''}
                        </div>
                      </div>
                      <div class="bf-rc-pts-col">
                        <div class="bf-rc-pts">${totalPts} <span>PTS</span></div>
                        ${(() => {
                          const P = (typeof window !== 'undefined' && window.W40K_PRICES) ? window.W40K_PRICES : null;
                          const pi = P ? P.getUnitPrice(u, e.models) : null;
                          if (pi) {
                            return `<a href="${esc(pi.url)}" target="_blank" rel="noopener noreferrer" class="bf-rc-usd" title="ThriftHammer Best: ${P.formatUsd(pi.totalPrice)} (${pi.boxes} box${pi.boxes > 1 ? 'es' : ''} of ${pi.modelsPerBox} · GW MSRP ${P.formatUsd(pi.totalMsrp)}${pi.pctOff > 0 ? ` · Save ${pi.pctOff}%` : ''}) — Click for deals">${P.formatUsd(pi.totalPrice)}${pi.boxes > 1 ? ` <span>${pi.boxes}×</span>` : ''} ↗</a>`;
                          }
                          return P ? `<a href="${esc(P.getSearchUrl(u.name))}" target="_blank" rel="noopener noreferrer" class="bf-rc-usd muted" title="Forge World / GW Direct-Only or not yet listed on ThriftHammer — click to search ${esc(u.name)}">Check Price ↗</a>` : '';
                        })()}
                      </div>
                    </div>

                    ${myAttachedLeaders.length ? `
                      <div class="bf-attached-banner">
                        ${myAttachedLeaders.map((le) => {
                          const lu = catMap.get(le.unitId);
                          if (!lu) return '';
                          const lSpr = this.MODELS ? this.MODELS.getSpriteUrl(lu.modelKey, lu.customPhotoUrl, lu.id) : null;
                          const lRule = findLeaderRule(this.CODEX, lu);
                          const lIsSup = Boolean(lRule && (lRule.isSupport || lRule.canCoLead || lRule.role === 'support'));
                          const lAbils = (lRule && lRule.abilities && lRule.abilities.length) ? lRule.abilities : ((lRule && lRule.leadBuffs) || []);
                          const lEnh = le.enhancementId ? allEnh.find((x) => x.id === le.enhancementId) : null;
                          const lEligEnhs = allEnh.filter((en) => (eng && eng.canUnitTakeEnhancement) ? eng.canUnitTakeEnhancement(lu, en, this.CODEX).eligible : (!isEpicHero(lu)));
                          const lCanEnh = lEligEnhs.length > 0 || Boolean(le.enhancementId);
                          return `
                            <div class="bf-ab-row">
                              <div class="bf-thumb" style="width:36px;height:36px;border-color:${lIsSup ? '#10b981' : 'var(--brass)'};">${lSpr ? `<img src="${esc(lSpr)}" alt="${esc(lu.name)}" />` : ''}</div>
                              <div class="bf-ab-info">
                                <div>
                                  <span class="bf-attach-role-tag ${lIsSup ? 'support' : 'leader'}">${lIsSup ? '✚ SUPPORT' : '👑 LEADER'}</span>
                                  <strong>${esc(lu.name)}</strong>${lEnh ? ` <span class="bf-enh-tag">★ ${esc(lEnh.name)} (+${lEnh.pts}pts)</span>` : ''}
                                </div>
                                <div class="bf-ab-buffs">
                                  ${lAbils.length
                                    ? lAbils.slice(0, 2).map((a) => `<div><strong>★ ${esc(a.name)}:</strong> ${esc(a.beginnerTip || a.summary || a.description)}</div>`).join('')
                                    : 'Combined weapons, keywords &amp; Bodyguard wound screen'}
                                </div>
                                ${lCanEnh ? `
                                  <div class="bf-ab-enh-row">
                                    <label class="bf-inline-lbl bf-enh-inline-lbl">★ Enhancement
                                      <select data-bf-enh="${esc(le.entryId)}" class="bf-ab-enh-select">
                                        <option value="">None</option>
                                        ${allEnh.map((en) => {
                                          const lChk = (eng && eng.canUnitTakeEnhancement) ? eng.canUnitTakeEnhancement(lu, en, this.CODEX) : { eligible: !isEpicHero(lu), restriction: '' };
                                          const takenElse = usedEnhIds.has(en.id) && le.enhancementId !== en.id;
                                          const capFull = validation.enhCount >= validation.maxEnh && !le.enhancementId;
                                          const dis = !lChk.eligible || takenElse || capFull;
                                          const tag = !lChk.eligible ? ` [Ineligible${lChk.restriction ? ': ' + lChk.restriction : ''}]` : (takenElse ? ' [Used]' : '');
                                          return `<option value="${esc(en.id)}" ${le.enhancementId === en.id ? 'selected' : ''} ${dis ? 'disabled' : ''}>${esc(en.name)} (+${en.pts} pts)${esc(tag)}</option>`;
                                        }).join('')}
                                      </select>
                                    </label>
                                  </div>
                                ` : ''}
                              </div>
                              <button type="button" class="btn btn-sm" data-bf-detach-leader="${esc(le.entryId)}" style="color:var(--danger);">✕ Detach</button>
                            </div>
                          `;
                        }).join('')}
                      </div>
                    ` : ''}

                    ${isLoadedTransport ? `
                      <div class="bf-fd-banner">
                        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;font-size:11.5px;">
                          <span><strong>🚛 Embarked Passengers (${myEmbarked.length} unit${myEmbarked.length > 1 ? 's' : ''}):</strong> <strong style="color:${myTrProf && myEmbarkedSpaces > myTrProf.cap ? 'var(--danger)' : 'var(--success)'};">${myEmbarkedSpaces} / ${myTrProf ? myTrProf.cap : '?'} spaces</strong>${myTrProf && myTrProf.fd ? ` · <span style="color:#fb923c;font-weight:800;">🔥 Firing Deck ${myTrProf.fd}</span>` : ''}</span>
                          <span style="color:var(--muted);">Combo: <strong>${totalPts + myEmbarkedPts} pts</strong></span>
                        </div>
                        ${myEmbarked.map((pe) => {
                          const pu = catMap.get(pe.unitId);
                          if (!pu) return '';
                          return `
                            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:11.5px;">
                              <span>• <strong>${pe.models}× ${esc(pu.name)}</strong> (${computeEntryPoints(pe, pu, this.CODEX, selectedDets, ptsOptsFor(pe))} pts)</span>
                              <button type="button" class="btn btn-xs" data-bf-disembark="${esc(pe.entryId)}" style="color:var(--danger);">✕ Disembark</button>
                            </div>
                          `;
                        }).join('')}
                      </div>
                    ` : ''}

                    <div class="bf-rc-actions">
                      <div class="bf-rc-act-left">
                        ${(() => {
                          const ps = getPaintStage(e.paintStatus);
                          return `<button type="button" class="btn btn-sm bf-paint-btn st-${ps.id}" data-bf-paint-cycle="${esc(e.entryId)}" title="Click to advance Hobby Progress: Unbuilt → Built → Primed → Battle Ready (+10 VP)">${ps.icon} ${esc(ps.label)}</button>`;
                        })()}
                        ${canBeWarlord ? `<button type="button" class="btn btn-sm ${e.isWarlord ? 'btn-primary' : ''}" data-bf-warlord="${esc(e.entryId)}" title="Toggle Army Warlord${!isChar ? ' (Houndpack Lance War Dog Character)' : ''}">👑 ${e.isWarlord ? 'Warlord' : 'Set Warlord'}</button>` : ''}
                        ${attachedToBgEntry ? `<button type="button" class="btn btn-sm" data-bf-detach-leader="${esc(e.entryId)}" style="color:var(--danger);">🔗 Detach</button>` : ''}
                        <button type="button" class="btn btn-sm ${!cfg.validation.valid ? 'bf-wg-alert-btn' : ''}" data-bf-expand="${esc(e.entryId)}">${expanded ? '▴ Hide Wargear' : (wgActionOpts.length ? `▾ Wargear (${wgActionOpts.length}) & Stats` : '▾ Stats & Weapons')}</button>
                        <button type="button" class="btn btn-sm bf-arena-btn" data-bf-send="A" data-bf-entry="${esc(e.entryId)}">${isLoadedTransport ? '🔥 Send Loaded → A' : (isCombined ? '⚔️ Send Combined → A' : '⚔️ Send to Unit A')}</button>
                        <button type="button" class="btn btn-sm bf-arena-btn def" data-bf-send="B" data-bf-entry="${esc(e.entryId)}">${isLoadedTransport ? '🔥 Send Loaded → B' : (isCombined ? '🛡️ Send Combined → B' : '🛡️ Send to Unit B')}</button>
                      </div>
                      <div class="bf-rc-act-right">
                        ${!isEpicHero(u) ? `<button type="button" class="btn btn-sm" data-bf-clone="${esc(e.entryId)}" title="Add another copy of this unit">＋1</button>` : ''}
                        <button type="button" class="btn btn-sm bf-rm-btn" data-bf-remove="${esc(e.entryId)}" title="Remove unit from roster">✕</button>
                      </div>
                    </div>

                    ${army.crusadeMode ? (() => {
                      const rk = computeCrusadeRank(e.crusadeXp);
                      const kills = Math.max(0, Number(e.crusadeKills) || 0);
                      const honours = Array.isArray(e.crusadeHonours) ? e.crusadeHonours : [];
                      const scars = Array.isArray(e.crusadeScars) ? e.crusadeScars : [];
                      const cPts = honours.length - scars.length;
                      return `
                        <div class="crus-unit-strip">
                          <div class="crus-unit-top">
                            <span class="crus-rank-pill rk-${rk.id}">${rk.icon} ${esc(rk.label)}${rk.nextRankLabel ? ` <small>(${rk.xpToNext} XP → ${esc(rk.nextRankLabel)})</small>` : ' <small>(Max)</small>'}</span>
                            <span class="crus-cp-pill">Crusade Pts: <strong>${cPts >= 0 ? `+${cPts}` : cPts}</strong></span>
                            <div class="crus-steppers">
                              <span class="crus-grp">
                                <span class="crus-lbl">XP:</span>
                                <button type="button" class="btn btn-xs" data-crus-entry="${esc(e.entryId)}" data-crus-xp="-1">-1</button>
                                <strong class="mono crus-val">${rk.xp}</strong>
                                <button type="button" class="btn btn-xs" data-crus-entry="${esc(e.entryId)}" data-crus-xp="1">+1</button>
                                <button type="button" class="btn btn-xs" data-crus-entry="${esc(e.entryId)}" data-crus-xp="3">+3</button>
                                <button type="button" class="btn btn-xs" data-crus-entry="${esc(e.entryId)}" data-crus-xp="5">+5</button>
                              </span>
                              <span class="crus-grp">
                                <span class="crus-lbl">☠️ Kills:</span>
                                <button type="button" class="btn btn-xs" data-crus-entry="${esc(e.entryId)}" data-crus-kill="-1">−</button>
                                <strong class="mono crus-val">${kills}</strong>
                                <button type="button" class="btn btn-xs" data-crus-entry="${esc(e.entryId)}" data-crus-kill="1">＋</button>
                              </span>
                            </div>
                          </div>
                          <div class="crus-traits-row">
                            <div class="crus-chip-list">
                              ${honours.map((h, hi) => `<span class="crus-chip honour">★ ${esc(h)} <button type="button" class="crus-chip-x" data-crus-entry="${esc(e.entryId)}" data-crus-rm-honour="${hi}" aria-label="Remove Battle Honour">×</button></span>`).join('')}
                              ${scars.map((sc, si) => `<span class="crus-chip scar">🩹 ${esc(sc)} <button type="button" class="crus-chip-x" data-crus-entry="${esc(e.entryId)}" data-crus-rm-scar="${si}" aria-label="Remove Battle Scar">×</button></span>`).join('')}
                            </div>
                            <div class="crus-add-selects">
                              <select class="ff-select crus-sel" data-crus-add-honour="${esc(e.entryId)}" aria-label="Add Battle Honour">
                                <option value="">＋ Battle Honour…</option>
                                ${CRUSADE_HONOUR_PRESETS.map((h) => `<option value="${esc(h)}">★ ${esc(h)}</option>`).join('')}
                              </select>
                              <select class="ff-select crus-sel" data-crus-add-scar="${esc(e.entryId)}" aria-label="Add Battle Scar">
                                <option value="">＋ Battle Scar…</option>
                                ${CRUSADE_SCAR_PRESETS.map((sc) => `<option value="${esc(sc)}">🩹 ${esc(sc)}</option>`).join('')}
                              </select>
                            </div>
                          </div>
                        </div>
                      `;
                    })() : ''}

                    ${expanded ? `
                      <div class="bf-rc-details">
                        <div class="bf-stat-strip">
                          <span><strong>M</strong> ${esc(u.stats.M)}</span>
                          <span><strong>T</strong> ${u.stats.T}</span>
                          <span><strong>Sv</strong> ${u.stats.Sv}+</span>
                          <span><strong>InSv</strong> ${u.stats.Inv ? u.stats.Inv + '+' : '—'}</span>
                          <span><strong>W</strong> ${u.stats.W}</span>
                          <span><strong>Ld</strong> ${esc(u.stats.Ld)}</span>
                          <span><strong>OC</strong> ${u.stats.OC}</span>
                        </div>

                        ${(() => {
                          const enhCards = [];
                          if (activeEnh) {
                            const fullFx = this._resolveEnhancementForArena(activeEnh, army.faction);
                            enhCards.push({ enh: activeEnh, fullFx, bearer: u.name, isAttached: false });
                          }
                          for (const le of myAttachedLeaders) {
                            if (le.enhancementId) {
                              const lu = catMap.get(le.unitId);
                              const lEn = allEnh.find((x) => x.id === le.enhancementId);
                              if (lEn) {
                                const fullFx = this._resolveEnhancementForArena(lEn, army.faction);
                                enhCards.push({ enh: lEn, fullFx, bearer: lu ? lu.name : 'Attached Leader', isAttached: true });
                              }
                            }
                          }
                          if (!enhCards.length) return '';
                          return `
                            <div class="bf-wg-enh-panel">
                              <div class="bf-wg-enh-head">★ Equipped Enhancement${enhCards.length > 1 ? 's' : ''} — Official 11th Ed Rules</div>
                              ${enhCards.map(({ enh, fullFx, bearer, isAttached }) => {
                                const hasLive = fullFx && fullFx.effect && Object.keys(fullFx.effect).length > 0;
                                return `
                                  <div class="bf-wg-enh-card">
                                    <div class="bf-wg-enh-top">
                                      <strong>★ ${esc(enh.name)}</strong>
                                      <span class="bf-pts-badge">+${enh.pts} PTS</span>
                                      ${isAttached ? `<span class="bf-chap-pill">👑 ${esc(bearer)}</span>` : ''}
                                      ${hasLive && fullFx.summary ? `<span class="enh-fx-mini">⚡ ${esc(fullFx.summary)}</span>` : ''}
                                    </div>
                                    ${enh.restriction ? `<div class="bf-wg-enh-restr">✓ ${esc(enh.restriction)}</div>` : ''}
                                    <div class="bf-wg-enh-desc">${formatRichHtml(enh.description || '')}</div>
                                  </div>
                                `;
                              }).join('')}
                            </div>
                          `;
                        })()}

                        ${wgRule ? `
                          <div class="bf-wg-editor">
                            <div class="bf-wg-head">
                              <div>
                                <div class="bf-wg-title">⚙️ Official 11th Ed Wargear &amp; Loadout</div>
                                ${wgRule.c && wgRule.c.length ? `<div class="bf-wg-comp"><strong>Unit Composition:</strong> ${esc(wgRule.c.join(' · '))}</div>` : ''}
                                ${wgRule.l ? `<div class="bf-wg-loadout"><strong>Default Loadout:</strong> ${esc(wgRule.l)}</div>` : ''}
                              </div>
                              <div class="bf-wg-head-actions">
                                <span class="bf-wg-pill ${cfg.validation.valid ? 'ok' : 'invalid'}">${cfg.validation.valid ? '✓ Legal Loadout' : `⚠️ ${cfg.validation.issues.length} Illegal`}</span>
                                ${!cfg.validation.valid ? `<button type="button" class="btn btn-sm btn-primary" data-bf-wg-autofix="${esc(e.entryId)}">✨ Auto-Fix</button>` : ''}
                                ${cfg.hasCustomWargear ? `<button type="button" class="btn btn-sm" data-bf-wg-reset="${esc(e.entryId)}">↺ Default</button>` : ''}
                              </div>
                            </div>

                            ${!cfg.validation.valid ? `
                              <div class="bf-wg-issues">
                                ${cfg.validation.issues.map((iss) => `<div>⚠️ ${esc(iss.message || iss)}</div>`).join('')}
                              </div>
                            ` : ''}

                            ${(wgRule.o || []).length ? `
                              <div class="bf-wg-opts">
                                ${(wgRule.o || []).map((opt, oi) => {
                                  if (opt.k === 'note') {
                                    return `<div class="bf-wg-note">ⓘ ${esc(opt.t)}</div>`;
                                  }
                                  const maxT = eng ? eng.getOptionMaxTimes(opt, e.models, wgRule) : 1;
                                  const pickMax = Math.max(1, Number(opt.pm) || 1);
                                  const limit = opt.s && opt.s.t === 'all' ? e.models : (maxT * pickMax);
                                  const sel = (e.wargearChoices && (e.wargearChoices[oi] || e.wargearChoices[String(oi)])) || {};
                                  const used = Object.values(sel).reduce((s, v) => s + Math.max(0, Math.floor(Number(v) || 0)), 0);
                                  const repLabel = (opt.k === 'replace' && opt.r && opt.r.length)
                                    ? opt.r.map((r) => `${r.q > 1 ? r.q + '× ' : ''}${r.n}`).join(' + ')
                                    : '';
                                  const singlePick = limit === 1 && (opt.c || []).length >= 1;
                                  const allOrNothing = opt.s && opt.s.t === 'all' && (opt.c || []).length >= 1;
                                  const selectedSingleCi = Object.keys(sel).find((k) => Number(sel[k]) > 0);
                                  const costTagForChoice = (ch) => {
                                    if (!wgRule.p || !eng) return '';
                                    let pts = 0;
                                    for (const it of (ch.i || [])) {
                                      for (const [pk, pv] of Object.entries(wgRule.p)) {
                                        if (eng.wargearNamesMatch(it.n, pk)) pts += (Number(pv) || 0) * (Number(it.q) || 1);
                                      }
                                    }
                                    return pts > 0 ? ` (+${pts} pts)` : '';
                                  };

                                  return `
                                    <div class="bf-wg-opt-row ${limit === 0 ? 'is-locked' : ''} ${used > limit ? 'is-invalid' : ''}">
                                      <div class="bf-wg-opt-meta">
                                        <span class="bf-wg-kind ${opt.k === 'replace' ? 'replace' : 'equip'}">
                                          ${opt.k === 'replace' ? `🔄 REPLACES ${esc(repLabel)}` : '＋ OPTIONAL ADD-ON'}
                                        </span>
                                        <span class="bf-wg-scope">${esc((opt.s && opt.s.l) || '1 model')}${limit > 1 ? ` · <strong>${used}/${limit} used</strong>` : (limit === 0 ? ' · 🔒 Needs larger squad' : '')}</span>
                                      </div>
                                      <div class="bf-wg-opt-desc">${esc(opt.t)}</div>
                                      ${limit === 0 ? '' : (singlePick || allOrNothing ? `
                                        <div class="bf-wg-opt-ctrl">
                                          <select data-bf-wg-select="${oi}" data-bf-entry="${esc(e.entryId)}" data-bf-wg-qty="${allOrNothing ? e.models : 1}">
                                            <option value="default" ${selectedSingleCi === undefined ? 'selected' : ''}>${opt.k === 'replace' ? `Keep Default (${esc(repLabel)})` : 'None (Do Not Equip)'}</option>
                                            ${(opt.c || []).map((ch, ci) => `
                                              <option value="${ci}" ${String(selectedSingleCi) === String(ci) ? 'selected' : ''}>
                                                ${allOrNothing ? `All ${e.models}× ` : ''}${esc(ch.l)}${esc(costTagForChoice(ch))}${ch.n ? ` — ${esc(ch.n)}` : ''}
                                              </option>
                                            `).join('')}
                                          </select>
                                        </div>
                                      ` : `
                                        <div class="bf-wg-step-list">
                                          ${(opt.c || []).map((ch, ci) => {
                                            const q = Math.max(0, Math.floor(Number(sel[ci] != null ? sel[ci] : sel[String(ci)]) || 0));
                                            const canInc = used < limit && (!opt.nd || q < e.models);
                                            return `
                                              <div class="bf-wg-step-item ${q > 0 ? 'is-chosen' : ''}">
                                                <span class="bf-wg-step-lbl">${esc(ch.l)}<strong>${esc(costTagForChoice(ch))}</strong>${ch.n ? ` <em style="color:var(--muted);">(${esc(ch.n)})</em>` : ''}</span>
                                                <div class="stepper" style="transform:scale(0.9);">
                                                  <button type="button" data-bf-wg-step="-1" data-bf-entry="${esc(e.entryId)}" data-bf-opt="${oi}" data-bf-choice="${ci}" aria-label="Decrease ${esc(ch.l)}" ${q <= 0 ? 'disabled' : ''}>−</button>
                                                  <span>${q}</span>
                                                  <button type="button" data-bf-wg-step="1" data-bf-entry="${esc(e.entryId)}" data-bf-opt="${oi}" data-bf-choice="${ci}" aria-label="Increase ${esc(ch.l)}" ${!canInc ? 'disabled' : ''}>+</button>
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
                            ` : `<div class="bf-wg-none">✓ Fixed Official Loadout — this unit has no optional wargear swaps (all models carry default equipment).</div>`}

                            ${cfg.nonWeaponWargear.length ? `
                              <div class="bf-wg-nonweapon">
                                <strong>Equipped Wargear Items:</strong> ${cfg.nonWeaponWargear.map((x) => `${x.count}× ${esc(x.name)}${x.ptsEach ? ` (+${x.ptsEach * x.count} pts)` : ''}`).join(' · ')}
                              </div>
                            ` : ''}
                          </div>
                        ` : ''}

                        ${(() => {
                          const allWs = displayUnit.weapons || [];
                          const splitProf = (nm) => {
                            const m = String(nm || '').trim().match(/^(.+?)\s+[—–-]\s+(.+)$/);
                            return (!m || m[1].trim().length < 3) ? { base: String(nm || '').trim(), profile: null } : { base: m[1].trim(), profile: m[2].trim() };
                          };
                          const isDiceStr = (v) => /\d*D\d+/i.test(String(v == null ? '' : v));
                          const fmtStat = (v, kind) => {
                            const s = String(v == null ? '' : v);
                            if (isDiceStr(s)) {
                              return `<span class="w40k-dice-chip" title="Random dice roll (${esc(s)}) — NOT a flat number!">${esc(s)}</span>`;
                            }
                            return `<span class="w40k-flat-num" title="${kind === 'D' ? `Flat ${esc(s)} Damage` : ''}">${esc(s)}</span>`;
                          };
                          const fmtAbil = (a) => {
                            if (!a || !a.id) return '';
                            if (a.id === 'ANTI') return `ANTI-${a.keyword || ''} ${a.value || 4}+`;
                            return `${a.id}${a.value != null && a.value !== '' ? ' ' + a.value : ''}${a.condition ? ' (' + a.condition + ')' : ''}`;
                          };
                          // Keep every active equipped weapon PLUS all alternate Strike/Sweep / Standard/Supercharge profiles sharing the same base weapon!
                          const activeBaseSet = new Set();
                          for (const w of allWs) {
                            if (w.active && w.count > 0) {
                              const sp = splitProf(w.name);
                              if (sp.profile) activeBaseSet.add(`${w.phase}|${sp.base.toLowerCase()}`);
                            }
                          }
                          const shownWs = allWs.filter((w) => {
                            if (w.active && w.count > 0) return true;
                            const sp = splitProf(w.name);
                            return Boolean(sp.profile && activeBaseSet.has(`${w.phase}|${sp.base.toLowerCase()}`));
                          });

                          const renderBfPhaseTable = (phase) => {
                            const list = shownWs.filter((w) => w.phase === phase);
                            if (!list.length) return '';
                            const isRanged = phase === 'shooting';
                            // Group Strike/Sweep & Standard/Supercharge siblings cleanly
                            const parsed = list.map((w) => ({ w, ...splitProf(w.name) }));
                            const used = new Set();
                            const blocks = [];
                            for (let i = 0; i < parsed.length; i++) {
                              if (used.has(i)) continue;
                              const cur = parsed[i];
                              if (cur.profile) {
                                const sibs = [cur];
                                used.add(i);
                                for (let j = i + 1; j < parsed.length; j++) {
                                  if (!used.has(j) && parsed[j].profile && parsed[j].base.toLowerCase() === cur.base.toLowerCase()) {
                                    sibs.push(parsed[j]);
                                    used.add(j);
                                  }
                                }
                                if (sibs.length >= 2) {
                                  blocks.push({ isGroup: true, title: cur.base, items: sibs });
                                  continue;
                                }
                              }
                              used.add(i);
                              blocks.push({ isGroup: false, item: cur });
                            }
                            return `
                              <div class="w40k-sheet-section bf-sheet-section">
                                <div class="w40k-sheet-bar ${isRanged ? 'ranged' : 'melee'}">
                                  <span class="w40k-sheet-bar-title">${isRanged ? '🎯 RANGED WEAPONS' : '⚔️ MELEE WEAPONS'}</span>
                                  <span class="w40k-sheet-bar-hint">Flat <strong>3</strong> ≠ Dice <span class="w40k-dice-chip mini">D3</span></span>
                                </div>
                                <div class="weapon-table-wrap w40k-table-wrap">
                                  <table class="weapon-table w40k-weapon-table bf-w40k-table">
                                    <thead>
                                      <tr>
                                        <th>Weapon</th>
                                        <th class="num">Range</th>
                                        <th class="num">A</th>
                                        <th class="num">${isRanged ? 'BS' : 'WS'}</th>
                                        <th class="num">S</th>
                                        <th class="num">AP</th>
                                        <th class="num">D</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      ${blocks.map((blk) => {
                                        if (blk.isGroup) {
                                          const qty = Math.max(1, Number((blk.items.find((x) => x.w.active) || blk.items[0]).w.count) || 1);
                                          return `
                                            <tr class="w40k-pg-header is-equipped">
                                              <td colspan="7">
                                                <div class="w40k-pg-title-row">
                                                  <strong class="w40k-pg-name">${qty > 1 ? `${qty}× ` : ''}${esc(blk.title)}</strong>
                                                  <span class="w40k-pg-pill">MULTI-PROFILE</span>
                                                </div>
                                              </td>
                                            </tr>
                                            ${blk.items.map(({ w, profile }) => `
                                              <tr class="w40k-pg-subrow is-selected">
                                                <td class="w40k-col-name">
                                                  <div class="bf-w40k-name"><span class="w40k-arrow">➤</span> <strong>${esc(profile)}</strong></div>
                                                  ${(w.abilities && w.abilities.length) ? `<div class="bf-w40k-abs">${w.abilities.map((a) => `<span class="bf-w40k-ab-tag">[${esc(fmtAbil(a))}]</span>`).join('')}</div>` : ''}
                                                </td>
                                                <td class="num w40k-rng-cell w40k-col-stat" data-lbl="RNG">${esc(w.range)}</td>
                                                <td class="num w40k-col-stat" data-lbl="A">${fmtStat(w.A, 'A')}</td>
                                                <td class="num w40k-col-stat" data-lbl="${isRanged ? 'BS' : 'WS'}">${w.skill ? `${w.skill}+` : 'N/A'}</td>
                                                <td class="num w40k-col-stat" data-lbl="S">${w.S}</td>
                                                <td class="num w40k-col-stat" data-lbl="AP">${w.AP}</td>
                                                <td class="num w40k-col-stat" data-lbl="D">${fmtStat(w.D, 'D')}</td>
                                              </tr>
                                            `).join('')}
                                          `;
                                        }
                                        const w = blk.item.w;
                                        return `
                                          <tr>
                                            <td class="w40k-col-name">
                                              <div class="bf-w40k-name"><strong>${w.count > 1 ? `${w.count}× ` : ''}${esc(w.name)}</strong></div>
                                              ${(w.abilities && w.abilities.length) ? `<div class="bf-w40k-abs">${w.abilities.map((a) => `<span class="bf-w40k-ab-tag">[${esc(fmtAbil(a))}]</span>`).join('')}</div>` : ''}
                                            </td>
                                            <td class="num w40k-rng-cell w40k-col-stat" data-lbl="RNG">${esc(w.range)}</td>
                                            <td class="num w40k-col-stat" data-lbl="A">${fmtStat(w.A, 'A')}</td>
                                            <td class="num w40k-col-stat" data-lbl="${isRanged ? 'BS' : 'WS'}">${w.skill ? `${w.skill}+` : 'N/A'}</td>
                                            <td class="num w40k-col-stat" data-lbl="S">${w.S}</td>
                                            <td class="num w40k-col-stat" data-lbl="AP">${w.AP}</td>
                                            <td class="num w40k-col-stat" data-lbl="D">${fmtStat(w.D, 'D')}</td>
                                          </tr>
                                        `;
                                      }).join('')}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            `;
                          };

                          // Render ALL unit abilities (Core, Faction & every Datasheet/Wargear Ability!)
                          const coreT = u.coreAbilities || [];
                          const facT = u.factionAbilities || [];
                          const unitAbs = unitAbilityReferences(u);
                          const doctrines = window.W40K_RULES?.FACTION_UNIT_ABILITIES['combat doctrines']?.choices;
                          const seenBfAb = new Set();
                          const dedupAbs = unitAbs.filter((ab) => {
                            const k = String(ab.name).toLowerCase().trim();
                            if (seenBfAb.has(k)) return false;
                            seenBfAb.add(k);
                            return true;
                          });

                          return `
                            <div class="bf-mini-weapons">
                              ${renderBfPhaseTable('shooting')}
                              ${renderBfPhaseTable('fighting')}
                            </div>
                            ${(coreT.length || facT.length || dedupAbs.length) ? `
                              <div class="w40k-ab-card bf-ab-card">
                                <div class="w40k-ab-card-head">
                                  <span>📜 ABILITIES (${dedupAbs.length})</span>
                                  <span class="w40k-ab-card-sub">11th Edition Datasheet</span>
                                </div>
                                ${(coreT.length || facT.length) ? `
                                  <div class="w40k-core-strip" style="margin:6px 8px 2px;">
                                    ${coreT.length ? `<div class="w40k-core-line"><span class="w40k-core-lbl">CORE</span>${coreT.map((t) => {
                                      const ex = window.W40K_RULES && window.W40K_RULES.explainUnitRuleTag ? window.W40K_RULES.explainUnitRuleTag(t, 'core', this.CODEX) : null;
                                      return `<button type="button" class="w40k-core-pill" data-unit-rule="${esc(t)}" data-unit-rule-kind="core" title="${esc(ex ? `${ex.title}: ${ex.summary} (Click for full rule)` : t)}">${esc(t)}</button>`;
                                    }).join('')}<span class="w40k-core-hint">Hover or click for rule</span></div>` : ''}
                                    ${facT.length ? `<div class="w40k-core-line"><span class="w40k-core-lbl fac">FACTION</span>${facT.map((t) => {
                                      const ex = window.W40K_RULES && window.W40K_RULES.explainUnitRuleTag ? window.W40K_RULES.explainUnitRuleTag(t, 'faction', this.CODEX) : null;
                                      return `<button type="button" class="w40k-core-pill fac" data-unit-rule="${esc(t)}" data-unit-rule-kind="faction" title="${esc(ex ? `${ex.title}: ${ex.summary} (Click for full rule)` : t)}">${esc(t)}</button>`;
                                    }).join('')}</div>` : ''}
                                  </div>
                                ` : ''}
                                ${dedupAbs.length ? `
                                  <div class="w40k-ab-card-list">
                                    ${dedupAbs.map((ab) => `
                                      <div class="w40k-ab-row">
                                        <div class="w40k-ab-row-title">
                                          <strong>${esc(ab.name)}</strong>
                                          ${ab.summary ? `<span class="ab-eff-pill">${esc(ab.summary)}</span>` : ''}
                                        </div>
                                        ${ab.description ? `<div class="w40k-ab-row-desc">${esc(ab.description)}</div>` : ''}
                                        ${ab.choices || (doctrines && /\bselect one combat doctrine\b/i.test(ab.description || ''))
                                          ? renderRuleChoices(ab.choices || doctrines) : ''}
                                      </div>
                                    `).join('')}
                                  </div>
                                ` : ''}
                              </div>
                            ` : ''}
                          `;
                        })()}
                        ${ldrRule ? `
                          <div class="bf-attach-guide-box">
                            <div style="font-size:11.5px;margin-bottom:4px;">
                              <span class="bf-attach-role-tag ${isSupportChar ? 'support' : 'leader'}">${isSupportChar ? '✚ SUPPORT (Rule 24.34)' : '👑 LEADER (Rule 24.22)'}</span>
                              <span style="color:var(--muted);">${esc(ldrRule.coLeadNote || '')}</span>
                            </div>
                            <div style="font-size:11.5px;"><strong>🔗 Eligible Bodyguards (${ldrRule.canLead.length}):</strong> ${esc(ldrRule.canLead.join(', '))}</div>
                            ${(ldrRule.abilities && ldrRule.abilities.length) ? `
                              <div class="bf-ab-detail-list">
                                ${ldrRule.abilities.map((ab) => `
                                  <div class="bf-ab-detail-item">
                                    <div><strong>★ ${esc(ab.name)}:</strong> ${esc(ab.description)}</div>
                                    ${ab.beginnerTip ? `<div class="bf-ab-beginner"><strong>Beginner Guide:</strong> ${esc(ab.beginnerTip)}</div>` : ''}
                                  </div>
                                `).join('')}
                              </div>
                            ` : ''}
                          </div>
                        ` : ((bgEligibleChars.leaders.length || bgEligibleChars.supports.length) ? `
                          <div class="bf-attach-guide-box">
                            <div style="font-size:11.5px;font-weight:800;color:var(--brass);margin-bottom:3px;">🔗 Who Can Attach to ${esc(u.name)} (Max 1 👑 Leader + 1 ✚ Support):</div>
                            ${bgEligibleChars.leaders.length ? `<div style="font-size:11.5px;"><strong style="color:var(--primary);">👑 Leaders (${bgEligibleChars.leaders.length}):</strong> ${bgEligibleChars.leaders.map((x) => esc(x.unit.name)).join(', ')}</div>` : ''}
                            ${bgEligibleChars.supports.length ? `<div style="font-size:11.5px;margin-top:3px;"><strong style="color:var(--success);">✚ Support / 2nd Character (${bgEligibleChars.supports.length}):</strong> ${bgEligibleChars.supports.map((x) => esc(x.unit.name)).join(', ')}</div>` : ''}
                          </div>
                        ` : '')}
                        ${allEnh.length ? `
                          <div class="bf-enh-detail-box">
                            ${activeEnh ? `<div style="margin-bottom:6px;"><strong>★ Equipped: ${esc(activeEnh.name)} (${activeEnh.pts} pts):</strong> ${esc(activeEnh.description)}</div>` : ''}
                            <div style="font-size:11.5px;">
                              <strong>📜 Active Detachment Enhancements for ${esc(u.name)}:</strong>
                              ${eligibleEnhForUnit.length
                                ? `<span style="color:var(--success);font-weight:700;">Can take ${eligibleEnhForUnit.length}/${allEnh.length}:</span> ${eligibleEnhForUnit.map((x) => `${esc(x.name)} (+${x.pts}pts)`).join(', ')}`
                                : `<span style="color:var(--danger);font-weight:700;">None eligible</span> — ${isEpicHero(u) ? 'Epic Heroes cannot take Enhancements (11th Ed Core Rules).' : (!isChar ? 'Non-Character unit (attach a non-Epic Character Leader/Support to equip Enhancements).' : 'No active Detachment Enhancement matches this model\'s keywords.')}`}
                            </div>
                            ${allEnh.filter((x) => !enhCheckFor(x).eligible).length && isChar && !isEpicHero(u) ? `
                              <div style="font-size:11px;color:var(--muted);margin-top:3px;">
                                🚫 Restricted: ${allEnh.filter((x) => !enhCheckFor(x).eligible).slice(0, 4).map((x) => `${esc(x.name)} (${esc(enhCheckFor(x).restriction || 'Ineligible')})`).join(' · ')}
                              </div>
                            ` : ''}
                          </div>
                        ` : ''}
                      </div>
                    ` : ''}
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        `;
      }).join('');
    }

    // =========================================================================
    // HELPER: DETACHMENT POINTS VISUAL PIPS & BROWSE FACTION SELECTOR BAR
    // =========================================================================
    _renderDpPipsHTML(usedDp, dpLimit, overBudget) {
      const slots = Math.max(dpLimit, usedDp);
      let html = '<span class="bf-dp-pips" aria-hidden="true">';
      for (let i = 0; i < slots; i++) {
        const filled = i < usedDp;
        const overflow = i >= dpLimit && filled;
        html += `<span class="bf-dp-pip ${filled ? 'on' : ''} ${overflow ? 'over' : ''}"></span>`;
      }
      html += '</span>';
      return html;
    }

    _renderBrowseFactionBarHTML(army, contextLabel) {
      const factions = this._getAllFactions();
      const curVal = this.browseFaction === null ? '__ACTIVE__' : this.browseFaction;
      const isBrowsingOther = this.browseFaction && this.browseFaction !== 'ALL' && this.browseFaction !== army.faction;
      return `
        <div class="bf-browse-bar">
          <label class="bf-inline-lbl" style="flex:1;min-width:220px;">
            <span>📚 ${esc(contextLabel)}:</span>
            <select id="selBfBrowseFaction" style="flex:1;max-width:360px;" aria-label="Browse any of all 29 armies">
              <option value="__ACTIVE__" ${curVal === '__ACTIVE__' ? 'selected' : ''}>Active Army — ${esc(army.faction)}</option>
              <option value="ALL" ${curVal === 'ALL' ? 'selected' : ''}>🌐 All ${factions.length} Armies (Complete 11th Ed Codex)</option>
              ${ALLIANCE_ORDER.map((al) => {
                const facs = factions.filter((f) => (FACTION_ALLIANCE[f] || 'Imperium') === al.id);
                if (!facs.length) return '';
                return `<optgroup label="${al.icon} ${esc(al.label)}">` +
                  facs.map((f) => `<option value="${esc(f)}" ${curVal === f ? 'selected' : ''}>${esc(f)}</option>`).join('') +
                  `</optgroup>`;
              }).join('')}
            </select>
          </label>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            ${isBrowsingOther ? `<button type="button" class="btn btn-sm btn-primary" data-bf-codex-build="${esc(this.browseFaction)}" data-bf-force-new="0">⚔️ Build ${esc(this.browseFaction)} Army</button>` : ''}
            <button type="button" class="btn btn-sm" data-bf-tab="codexes">📚 All 29 Codexes</button>
          </div>
        </div>
      `;
    }

    // =========================================================================
    // SUB-TAB 3: DETACHMENTS (1–3 DP MULTI-SELECT) & OFFICIAL ARMY RULES
    // =========================================================================
    _renderDetachmentDetailCard(det, faction, fCol, holderByEnh, isArmyActive, canRemove, army) {
      const dp = getDetachmentDp(det);
      const eng = getEngine();
      const facCatalog = this.getCatalog() || [];
      return `
        <section class="bf-codex-card active-det-card" style="border-top-color:${fCol}">
          <div class="bf-codex-head">
            <div>
              <div class="bf-codex-kicker" style="color:${fCol}">
                ${esc(det.faction || faction)} · ${isArmyActive ? 'ACTIVE ARMY DETACHMENT' : 'DETACHMENT PREVIEW'}
              </div>
              <div class="bf-codex-title-row">
                <h3 class="bf-codex-title">${esc(det.name)}</h3>
                <span class="bf-dp-badge dp-${dp}">${dp} DP</span>
                ${det.forceDisposition ? `<span class="bf-disp-pill">🎯 ${esc(det.forceDisposition)}</span>` : ''}
                ${(det.battlelineGrants || []).length ? `<span class="bf-det-bl-pill" title="Grants BATTLELINE (up to 6 units per datasheet instead of 3)">⚔️ Battleline (Max 6): ${esc((det.battlelineGrants || []).flatMap((g) => g.labels || g.targets || []).join(', '))}${(det.battlelineGrants || []).some((g) => (g.requiresWarlordKeywords || []).length) ? ' (w/ Warlord)' : ''}</span>` : ''}
                ${(det.exclusiveTags || []).length ? `<span class="bf-det-excl-pill" title="11th Ed Exclusive Tag: Cannot be combined with another detachment sharing this tag">🚫 Tag: ${esc(det.exclusiveTags.join(', '))}</span>` : ''}
                ${det.alliedRules ? `<span class="bf-det-ally-pill" title="Unlocks cross-faction Allied Units in Battle Forge">🤝 ${esc(det.alliedRules.label)}</span>` : ''}
              </div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${isArmyActive && canRemove ? `<button type="button" class="btn btn-sm bf-rm-btn" data-bf-rm-det="${esc(det.id)}">✕ Remove (${dp} DP)</button>` : ''}
              <button type="button" class="btn btn-primary btn-sm" data-bf-tab="stratagems">⚡ ${(det.stratagems || []).length} Stratagems →</button>
            </div>
          </div>

          ${det.legend ? `<div class="bf-rule-lore" style="margin-bottom:10px;">${esc(det.legend)}</div>` : ''}

          <div class="bf-det-rules-stack">
            ${(det.rules || []).map((r) => {
              const reference = window.W40K_RULES?.DETACHMENT_RULE_REFERENCES[det.id]?.[r.name];
              return `
              <div class="bf-rule-block">
                <div class="bf-rule-name">📜 ${esc(r.name)}</div>
                ${r.legend ? `<div class="bf-rule-lore">${esc(r.legend)}</div>` : ''}
                <div class="bf-rule-body">${reference ? renderRuleReference(reference) : formatRichHtml(r.description)}</div>
              </div>
            `; }).join('')}
          </div>

          <div class="bf-subhead" style="margin-top:14px;">
            <span>★ Detachment Enhancements (${(det.enhancements || []).length})</span>
            <span style="font-size:11px;color:var(--muted);">${isArmyActive ? 'Attach directly to any eligible unit in your roster below' : 'Select this Detachment to attach Enhancements'}</span>
          </div>
          <div class="bf-enh-grid">
            ${(det.enhancements || []).length ? det.enhancements.map((en) => {
              const holder = holderByEnh.get(en.id);
              const who = (eng && eng.getEnhancementWhoCanTake)
                ? eng.getEnhancementWhoCanTake(en, this.CODEX, facCatalog, isArmyActive && army ? army.entries : [])
                : null;
              const catMap = this._getCatalogMap();
              const holderEntry = (isArmyActive && army) ? (army.entries || []).find((x) => x.enhancementId === en.id) : null;
              const eligibleRosterEntries = (isArmyActive && army)
                ? (army.entries || []).filter((x) => {
                    const u = catMap.get(x.unitId);
                    if (!u) return false;
                    return (eng && eng.canUnitTakeEnhancement)
                      ? eng.canUnitTakeEnhancement(u, en, this.CODEX).eligible
                      : (classifyUnitRole(u) === 'character' && !isEpicHero(u));
                  })
                : [];
              const firstSug = (who && who.eligibleUnits && who.eligibleUnits.length === 1) ? who.eligibleUnits[0] : '';
              return `
                <div class="bf-enh-codex-card ${holder ? 'equipped' : ''}">
                  <div class="bf-enh-codex-top">
                    <strong>${esc(en.name)}</strong>
                    <span class="bf-pts-badge">${en.pts} PTS</span>
                  </div>
                  ${en.restriction || en.isUpgrade ? `<div class="bf-enh-restr">${en.isUpgrade ? '<span class="bf-upg-pill">11TH ED UNIT UPGRADE</span> ' : ''}${esc(en.restriction || 'Eligible Character only')}</div>` : ''}
                  ${who && who.eligibleUnits.length ? `
                    <div class="bf-enh-who">
                      <strong>✓ Who Can Take This (${who.eligibleUnits.length}):</strong>
                      <span>${esc(who.eligibleUnits.slice(0, 6).join(', '))}${who.eligibleUnits.length > 6 ? ` +${who.eligibleUnits.length - 6} more` : ''}</span>
                      ${who.rosterEligible.length ? `<div class="bf-enh-who-roster">✓ In your roster: <strong>${esc(who.rosterEligible.join(', '))}</strong></div>` : ''}
                    </div>
                  ` : ''}
                  ${isArmyActive ? `
                    <div class="bf-enh-attach-row">
                      ${eligibleRosterEntries.length ? `
                        <label class="bf-inline-lbl bf-enh-inline-lbl" style="flex:1;">
                          <span>${holderEntry ? '✓ Attached to' : '★ Attach to'}</span>
                          <select data-bf-det-assign="${esc(en.id)}" style="flex:1;">
                            <option value="">Unassigned (None)</option>
                            ${eligibleRosterEntries.map((re) => {
                              const ru = catMap.get(re.unitId);
                              const otherNote = re.enhancementId && re.enhancementId !== en.id ? ' [Swap Current]' : '';
                              return `<option value="${esc(re.entryId)}" ${holderEntry && holderEntry.entryId === re.entryId ? 'selected' : ''}>${esc(ru.name)}${otherNote}</option>`;
                            }).join('')}
                          </select>
                        </label>
                        ${holderEntry ? `<button type="button" class="btn btn-xs bf-rm-btn" data-bf-det-unequip="${esc(en.id)}">✕ Remove</button>` : ''}
                      ` : `
                        <span class="bf-enh-none-note">No eligible unit in roster yet</span>
                        <button type="button" class="btn btn-xs" data-bf-find-enh-units="${esc(en.id)}" data-bf-find-enh-upgrade="${en.isUpgrade ? '1' : '0'}" data-bf-find-enh-query="${esc(firstSug)}">＋ Add Eligible Unit</button>
                      `}
                    </div>
                  ` : (holder ? `<div class="bf-enh-holder">Equipped on: <strong>${esc(holder)}</strong></div>` : '')}
                  <div class="bf-rule-body sm">${formatRichHtml(en.description)}</div>
                </div>
              `;
            }).join('') : `<div class="empty-note">No enhancements listed for this detachment.</div>`}
          </div>
        </section>
      `;
    }

    _renderDetachmentTabHTML(army, validation) {
      const viewFac = this.browseFaction || army.faction;
      const isViewingAll = viewFac === 'ALL';
      const isActiveArmyFac = !isViewingAll && viewFac === army.faction;
      const allDets = getDetachmentsForFaction(this.CODEX, viewFac);
      const activeDetIds = new Set(validation.detachments.map((d) => d.id));
      const fCol = isViewingAll ? '#d4a64a' : this._factionColor(viewFac);

      const q = (this.detSearch || '').trim().toLowerCase();
      const filteredDets = allDets.filter((d) => {
        if (this.detDpFilter !== 'all' && String(getDetachmentDp(d)) !== this.detDpFilter) return false;
        if (q) {
          const hay = `${d.name} ${d.faction} ${d.forceDisposition || ''} ${(d.rules || []).map((r) => r.name).join(' ')}`.toLowerCase();
          return hay.includes(q);
        }
        return true;
      });

      const catMap = this._getCatalogMap();
      const holderByEnh = new Map();
      for (const e of (army.entries || [])) {
        if (e.enhancementId) {
          const u = catMap.get(e.unitId);
          if (u) holderByEnh.set(e.enhancementId, u.name);
        }
      }

      const armyRules = !isViewingAll
        ? ((this.CODEX && this.CODEX.ARMY_RULES && this.CODEX.ARMY_RULES[viewFac]) || [])
        : [];
      const hasHarbingers = armyRules.some(({ name }) => name === 'Harbingers of Dread');

      // Main pane: show ALL active detachments when viewing active army, OR preview selected detachment when browsing another faction/All!
      const detsToShow = isActiveArmyFac
        ? validation.detachments
        : [filteredDets.find((d) => d.id === this.browseDetId) || filteredDets[0]].filter(Boolean);

      return `
        ${this._renderBrowseFactionBarHTML(army, 'Codex Detachments & Rules')}
        ${hasHarbingers ? '<button type="button" class="btn btn-sm bf-rule-jump" data-bf-jump-harbingers>Harbingers of Dread dice table ↓</button>' : ''}

        ${isActiveArmyFac ? `
          <div class="bf-dp-budget-bar ${validation.dpOverBudget ? 'over' : ''}">
            <div class="bf-dp-budget-left">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <span class="bf-adb-lbl">11TH ED DETACHMENT POINTS (${esc(validation.sizeLabel.toUpperCase())}):</span>
                ${this._renderDpPipsHTML(validation.usedDp, validation.dpLimit, validation.dpOverBudget)}
                <strong class="bf-dp-num">${validation.usedDp} / ${validation.dpLimit} DP</strong>
                ${validation.isLoneIncursionException ? `<span class="bf-disp-pill">✓ Lone 3 DP Incursion Allowed</span>` : ''}
                ${validation.remainingDp > 0 ? `<span class="bf-dp-rem">＋ ${validation.remainingDp} DP left — pick another ${validation.remainingDp === 1 ? '1 DP' : `1–${validation.remainingDp} DP`} Detachment!</span>` : ''}
              </div>
              <div class="bf-active-det-chips">
                ${validation.detachments.map((d) => `
                  <span class="bf-det-chip">
                    <span class="bf-dp-badge dp-${getDetachmentDp(d)}">${getDetachmentDp(d)} DP</span>
                    <strong>${esc(d.name)}</strong>
                    ${d.forceDisposition ? `<span class="bf-det-chip-disp">${esc(d.forceDisposition)}</span>` : ''}
                    ${validation.detachments.length > 1 ? `<button type="button" class="bf-det-chip-x" data-bf-rm-det="${esc(d.id)}" title="Remove ${esc(d.name)}" aria-label="Remove ${esc(d.name)}">×</button>` : ''}
                  </span>
                `).join('')}
              </div>
            </div>
          </div>
        ` : ''}

        <div class="bf-codex-layout">
          <!-- Main Column: Active / Previewed Detachment(s) + Official Army Rules -->
          <div class="bf-codex-main">
            ${detsToShow.length ? detsToShow.map((d) =>
              this._renderDetachmentDetailCard(d, viewFac, isViewingAll ? this._factionColor(d.faction) : fCol, holderByEnh, isActiveArmyFac && activeDetIds.has(d.id), validation.detachments.length > 1, army)
            ).join('') : `<div class="empty-note">No Detachments match your current DP or search filter.</div>`}

            ${!isViewingAll ? `
              <section class="bf-codex-card">
                <div class="bf-codex-head">
                  <div>
                    <div class="bf-codex-kicker">OFFICIAL 11TH EDITION ARMY RULES</div>
                    <h3 class="bf-codex-title">${esc(viewFac)} Faction Abilities</h3>
                  </div>
                </div>
                <div class="bf-det-rules-stack">
                  ${armyRules.length ? armyRules.map((ar) => {
                    const isHarbingers = ar.name === 'Harbingers of Dread';
                    const baseReference = window.W40K_RULES?.FACTION_UNIT_ABILITIES[ar.name.toLowerCase()];
                    const traitorisLance = isHarbingers && detsToShow.some((det) => det.id === 'det-chaos-traitoris-lance');
                    const reference = traitorisLance && baseReference ? {
                      ...baseReference,
                      intro: baseReference.traitorisIntro,
                      diceLabel: 'Standard D6 results for reference'
                    } : baseReference;
                    return `
                    <div class="bf-rule-block"${isHarbingers ? ' id="bf-harbingers-reference" tabindex="-1"' : ''}>
                      <div class="bf-rule-name">⚔️ ${esc(ar.name)}</div>
                      ${ar.legend ? `<div class="bf-rule-lore">${esc(ar.legend)}</div>` : ''}
                      <div class="bf-rule-body">${reference?.choices
                        ? renderRuleReference(reference)
                        : formatRichHtml(ar.description)}</div>
                    </div>
                  `; }).join('') : `<div class="empty-note">No faction army rules listed.</div>`}
                </div>
              </section>
              ${this._renderCodexGwFaqsSectionHTML(viewFac)}
            ` : ''}
          </div>

          <!-- Right Sidebar: Multi-Detachment 3-DP Picker Rail -->
          <aside class="bf-det-picker-rail">
            <div class="bf-subhead" style="margin-top:0;">
              <span>${isViewingAll ? `All 29 Armies (${filteredDets.length})` : `${esc(viewFac)} (${filteredDets.length})`}</span>
              <span style="font-size:11px;color:var(--muted);">${isActiveArmyFac ? `Mix up to ${validation.dpLimit} DP` : 'Click to inspect'}</span>
            </div>
            <div style="display:flex;flex-direction:column;gap:7px;margin-bottom:9px;">
              <input type="text" id="inpBfDetSearch" class="bf-search-input" value="${esc(this.detSearch)}" placeholder="Search detachments or dispositions…" aria-label="Search Detachments" />
              <div class="bf-pill-group">
                ${[
                  ['all', `All (${allDets.length})`],
                  ['1', `1 DP (${allDets.filter((d) => getDetachmentDp(d) === 1).length})`],
                  ['2', `2 DP (${allDets.filter((d) => getDetachmentDp(d) === 2).length})`],
                  ['3', `3 DP (${allDets.filter((d) => getDetachmentDp(d) === 3).length})`]
                ].map(([k, lbl]) => `<button type="button" class="preset-pill ${this.detDpFilter === k ? 'active-pill' : ''}" data-bf-dp-filter="${k}">${lbl}</button>`).join('')}
              </div>
            </div>
            <div class="bf-det-picker-list">
              ${filteredDets.map((d) => {
                const dp = getDetachmentDp(d);
                const isAct = isActiveArmyFac && activeDetIds.has(d.id);
                const isPrev = !isActiveArmyFac && detsToShow[0] && detsToShow[0].id === d.id;
                const canStack = isActiveArmyFac && !isAct && (validation.usedDp + dp <= validation.dpLimit);
                const firstRule = (d.rules && d.rules[0]) ? d.rules[0].name : 'Detachment Rule';
                const chapBadge = isViewingAll
                  ? `<span class="bf-chap-pill own">${esc(d.faction)}</span>`
                  : (SM_CHAPTERS.has(viewFac)
                    ? (d.faction === viewFac ? `<span class="bf-chap-pill own">${esc(viewFac)}</span>` : `<span class="bf-chap-pill">Codex SM</span>`)
                    : '');

                return `
                  <div class="bf-det-pick-card ${isAct || isPrev ? 'active' : ''}">
                    <div class="bf-dp-top">
                      <strong>${esc(d.name)}</strong>
                      <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">
                        <span class="bf-dp-badge dp-${dp}">${dp} DP</span>
                        ${isAct ? `<span class="bf-active-tag">ACTIVE</span>` : chapBadge}
                      </div>
                    </div>
                    <div class="bf-dp-rule">${esc(firstRule)}${d.forceDisposition ? ` · <em>${esc(d.forceDisposition)}</em>` : ''}</div>
                    ${(d.battlelineGrants || []).length || (d.exclusiveTags || []).length || d.alliedRules ? `
                      <div class="bf-dp-bl-line">
                        ${(d.battlelineGrants || []).length ? `<span class="bf-det-bl-pill">⚔️ Max 6: ${esc((d.battlelineGrants || []).flatMap((g) => g.labels || g.targets || []).join(', '))}</span>` : ''}
                        ${(d.exclusiveTags || []).length ? `<span class="bf-det-excl-pill">🚫 ${esc(d.exclusiveTags.join('/'))}</span>` : ''}
                        ${d.alliedRules ? `<span class="bf-det-ally-pill">🤝 Allies</span>` : ''}
                      </div>
                    ` : ''}
                    <div class="bf-dp-foot">
                      <span class="bf-dp-counts">⚡ ${(d.stratagems || []).length} Strats · ★ ${(d.enhancements || []).length} Enh</span>
                      ${isActiveArmyFac ? (
                        isAct
                          ? (validation.detachments.length > 1
                            ? `<button type="button" class="btn btn-sm bf-rm-btn" data-bf-rm-det="${esc(d.id)}">✕ Remove</button>`
                            : `<span style="font-size:10.5px;color:var(--primary);font-weight:800;">Selected</span>`)
                          : (canStack
                            ? `<button type="button" class="btn btn-sm btn-primary" data-bf-add-det="${esc(d.id)}">＋ Add (${dp} DP)</button>`
                            : `<button type="button" class="btn btn-sm" data-bf-replace-det="${esc(d.id)}" title="Replaces current detachment(s) so DP stays within ${validation.dpLimit} DP">⇄ Select (${dp} DP)</button>`)
                      ) : `<button type="button" class="btn btn-sm" data-bf-preview-det="${esc(d.id)}">${isPrev ? 'Viewing' : 'Inspect'}</button>`}
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </aside>
        </div>
      `;
    }

    _getGwFaqsForFaction(viewFac) {
      const gwFaqs = (typeof window !== 'undefined' && window.W40K_GW_FAQS) ? window.W40K_GW_FAQS : null;
      const byFac = (gwFaqs && gwFaqs.BY_FACTION) || {};
      const own = Array.isArray(byFac[viewFac]) ? byFac[viewFac].map((x) => ({ ...x, _srcFac: viewFac })) : [];
      if (SM_CHAPTERS.has(viewFac) && Array.isArray(byFac['Space Marines'])) {
        return own.concat(byFac['Space Marines'].map((x) => ({ ...x, _srcFac: 'Space Marines' })));
      }
      return own;
    }

    _renderCodexGwFaqsItemsHTML(viewFac) {
      const all = this._getGwFaqsForFaction(viewFac);
      const kind = this.faqKind || 'all';
      const q = (this.faqSearch || '').trim().toLowerCase();
      const filtered = all.filter((it) => {
        if (kind !== 'all' && it.kind !== kind) return false;
        if (q && !(`${it.title || ''} ${it.text || ''} ${it.book || ''} ${it.version || ''}`).toLowerCase().includes(q)) return false;
        return true;
      });
      if (!filtered.length) {
        return `<div class="empty-note" style="font-size:12px;">No official GW ${esc(viewFac)} rulings match "${esc((this.faqSearch || '').trim())}".</div>`;
      }
      return `
        <div class="gw-faq-list">
          ${filtered.map((it) => `
            <div class="gw-faq-card kind-${it.kind === 'faq' ? 'faq' : 'errata'}">
              <div class="gw-faq-head">
                <div class="gw-faq-badges">
                  <span class="gw-faq-kind-pill ${it.kind === 'faq' ? 'is-faq' : 'is-errata'}">${it.kind === 'faq' ? '❓ FAQ' : '📜 ERRATA'}</span>
                  <span class="gw-faq-ver-pill">${esc(it.version || 'v1.7')}</span>
                  ${it._srcFac && it._srcFac !== viewFac ? `<span class="gw-faq-fac-pill">${esc(it._srcFac)}</span>` : ''}
                  ${it.date ? `<span class="gw-faq-date">${esc(it.date)}</span>` : ''}
                </div>
                ${it.url ? `<a class="gw-faq-link" href="${esc(it.url)}" target="_blank" rel="noopener noreferrer">GW ↗</a>` : ''}
              </div>
              <div class="gw-faq-title">${esc(it.title)}</div>
              <div class="gw-faq-body">${esc(it.text).replace(/\n/g, '<br>')}</div>
            </div>
          `).join('')}
        </div>
      `;
    }

    _renderCodexGwFaqsSectionHTML(viewFac) {
      const gwFaqs = (typeof window !== 'undefined' && window.W40K_GW_FAQS) ? window.W40K_GW_FAQS : null;
      const all = this._getGwFaqsForFaction(viewFac);
      if (!all.length) return '';
      const eCnt = all.filter((x) => x.kind === 'errata').length;
      const fCnt = all.filter((x) => x.kind === 'faq').length;
      const kind = this.faqKind || 'all';
      const le = (typeof window !== 'undefined' && window.W40K_LIVE_ERRATA) ? window.W40K_LIVE_ERRATA : null;
      const gwInfo = le && le.GW_LIVE_RULES && le.GW_LIVE_RULES.factionUpdates ? le.GW_LIVE_RULES.factionUpdates[viewFac] : null;
      return `
        <section class="bf-codex-card gw-codex-faq-card">
          <div class="bf-codex-head">
            <div>
              <div class="bf-codex-kicker">OFFICIAL GW ${esc((gwFaqs && gwFaqs.VERSION) || 'v1.7')} · OFFLINE CACHED</div>
              <h3 class="bf-codex-title">🏛️ ${esc(viewFac)} Rules Updates &amp; FAQs (${all.length})</h3>
            </div>
            ${gwInfo && gwInfo.updatesUrl ? `<a class="btn btn-sm" href="${esc(gwInfo.updatesUrl)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">Official GW ↗</a>` : ''}
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:7px;align-items:center;margin-bottom:10px;">
            <input type="text" id="inpBfFaqSearch" data-bf-faq-fac="${esc(viewFac)}" class="bf-search-input" value="${esc(this.faqSearch || '')}" placeholder="Search ${esc(viewFac)} official GW Errata &amp; FAQs offline…" style="flex:1;min-width:180px;" aria-label="Search Official GW Faction Errata and FAQs" />
            <div class="bf-pill-group">
              <button type="button" class="preset-pill ${kind === 'all' ? 'active-pill' : ''}" data-bf-faq-kind="all" data-bf-faq-fac="${esc(viewFac)}">All (${all.length})</button>
              <button type="button" class="preset-pill ${kind === 'errata' ? 'active-pill' : ''}" data-bf-faq-kind="errata" data-bf-faq-fac="${esc(viewFac)}">📜 Errata (${eCnt})</button>
              <button type="button" class="preset-pill ${kind === 'faq' ? 'active-pill' : ''}" data-bf-faq-kind="faq" data-bf-faq-fac="${esc(viewFac)}">❓ FAQs (${fCnt})</button>
            </div>
          </div>
          <div id="bfCodexFaqList" class="gw-codex-faq-scroll">
            ${this._renderCodexGwFaqsItemsHTML(viewFac)}
          </div>
        </section>
      `;
    }

    // =========================================================================
    // SUB-TAB 4: STRATAGEMS (ACTIVE DETACHMENTS · FACTION · ALL 29 ARMIES · CORE)
    // =========================================================================
    _renderStratagemCardsHTML(army) {
      const viewFac = this.browseFaction || army.faction;
      const selectedDets = getSelectedDetachments(army, this.CODEX);
      const activeDetStrats = [];
      for (const d of selectedDets) {
        for (const s of (d.stratagems || [])) {
          activeDetStrats.push({ ...s, sourceLabel: `${d.name} (${getDetachmentDp(d)} DP)`, factionLabel: d.faction, isCore: false });
        }
      }
      const facDets = getDetachmentsForFaction(this.CODEX, viewFac === 'ALL' ? army.faction : viewFac);
      const facStrats = [];
      for (const d of facDets) {
        for (const s of (d.stratagems || [])) {
          facStrats.push({ ...s, sourceLabel: `${d.name} (${getDetachmentDp(d)} DP)`, factionLabel: d.faction, isCore: false });
        }
      }
      const allArmiesStrats = [];
      for (const d of ((this.CODEX && this.CODEX.DETACHMENTS) || [])) {
        for (const s of (d.stratagems || [])) {
          allArmiesStrats.push({ ...s, sourceLabel: `${d.faction} · ${d.name} (${getDetachmentDp(d)} DP)`, factionLabel: d.faction, isCore: false });
        }
      }
      const coreStrats = ((this.CODEX && this.CODEX.CORE_STRATAGEMS) || []).map((s) => ({
        ...s,
        sourceLabel: 'Core (11th Ed)',
        factionLabel: 'Core',
        isCore: true
      }));

      let list = [];
      if (this.stratSource === 'core') list = coreStrats;
      else if (this.stratSource === 'faction') list = [...facStrats, ...coreStrats];
      else if (this.stratSource === 'all-armies') list = [...coreStrats, ...allArmiesStrats];
      else list = [...activeDetStrats, ...coreStrats];

      const q = (this.stratSearch || '').trim().toLowerCase();
      list = list.filter((s) => {
        if (!matchPhaseFilter(s.phase, this.stratPhase)) return false;
        if (!matchTurnFilter(s.turn, this.stratTurn)) return false;
        if (q) {
          const hay = `${s.name} ${s.type} ${s.phase} ${s.when} ${s.target} ${s.effect} ${s.restrictions} ${s.sourceLabel} ${s.factionLabel}`.toLowerCase();
          return hay.includes(q);
        }
        return true;
      });

      if (!list.length) {
        return `<div class="empty-note" style="grid-column:1 / -1;">No Stratagems match your current Phase / Turn / Search filters.</div>`;
      }

      const cap = this.stratSource === 'all-armies' && !q ? 80 : list.length;
      const shown = list.slice(0, cap);

      return shown.map((s) => {
        const turnCls = classifyTurnClass(s.turn);
        return `
          <article class="bf-strat-card ${turnCls}">
            <div class="bf-strat-head">
              <div class="bf-cp-diamond" title="${s.cp} Command Point${s.cp === 1 ? '' : 's'}">
                <span>${s.cp}CP</span>
              </div>
              <div class="bf-strat-title-wrap">
                <div class="bf-strat-name">${esc(s.name)}</div>
                <div class="bf-strat-sub">
                  <span class="bf-strat-src ${s.isCore ? 'core' : ''}">${esc(s.sourceLabel)}</span>
                  <span>· ${esc(s.type)}</span>
                </div>
              </div>
            </div>
            <div class="bf-strat-badges">
              <span class="bf-turn-pill ${turnCls}">${esc(s.turn)}</span>
              <span class="bf-phase-pill">⏱ ${esc(s.phase)}</span>
            </div>
            <div class="bf-strat-body">
              ${s.when ? `<div class="bf-st-sec"><span class="bf-st-lbl when">WHEN:</span> ${esc(s.when)}</div>` : ''}
              ${s.target ? `<div class="bf-st-sec"><span class="bf-st-lbl target">TARGET:</span> ${esc(s.target)}</div>` : ''}
              ${s.effect ? `<div class="bf-st-sec"><span class="bf-st-lbl effect">EFFECT:</span> ${formatRichHtml(s.effect)}</div>` : ''}
              ${s.restrictions ? `<div class="bf-st-sec"><span class="bf-st-lbl restrict">RESTRICTIONS:</span> ${esc(s.restrictions)}</div>` : ''}
              ${s.legend ? `<div class="bf-st-lore">${esc(s.legend)}</div>` : ''}
            </div>
          </article>
        `;
      }).join('') + (list.length > cap ? `<div class="empty-note" style="grid-column:1 / -1;">Showing first ${cap} of ${list.length.toLocaleString()} stratagems across all 29 armies — type in the search box or filter by Phase/Turn/Army to narrow instantly.</div>` : '');
    }

    _renderStratagemsTabHTML(army, validation) {
      const viewFac = this.browseFaction && this.browseFaction !== 'ALL' ? this.browseFaction : army.faction;
      const activeDetStratCnt = validation.detachments.reduce((acc, d) => acc + ((d.stratagems || []).length), 0);
      const facStratCnt = getDetachmentsForFaction(this.CODEX, viewFac).reduce((acc, d) => acc + ((d.stratagems || []).length), 0);
      const coreCount = ((this.CODEX && this.CODEX.CORE_STRATAGEMS) || []).length;
      const totalAllCount = (this.CODEX && this.CODEX.TOTAL_STRATAGEMS) || (coreCount + facStratCnt);

      const phases = [
        { id: 'all', lbl: 'All Phases' },
        { id: 'command', lbl: 'Command' },
        { id: 'movement', lbl: 'Movement' },
        { id: 'shooting', lbl: 'Shooting' },
        { id: 'charge', lbl: 'Charge' },
        { id: 'fight', lbl: 'Fight' },
        { id: 'any', lbl: 'Any Phase' }
      ];
      const turns = [
        { id: 'all', lbl: 'All Turns' },
        { id: 'turn-yours', lbl: 'Your Turn' },
        { id: 'turn-opponent', lbl: "Opponent's Turn" },
        { id: 'turn-either', lbl: 'Either Turn' }
      ];

      return `
        ${this._renderBrowseFactionBarHTML(army, 'Stratagems Codex')}
        <div class="bf-strat-toolbar">
          <div class="bf-strat-row">
            <div class="tab-strip">
              <button type="button" class="tab-btn ${this.stratSource === 'active' ? 'active' : ''}" data-bf-strat-src="active">Active Detachments (${activeDetStratCnt + coreCount})</button>
              <button type="button" class="tab-btn ${this.stratSource === 'faction' ? 'active' : ''}" data-bf-strat-src="faction">All ${esc(viewFac)} (${facStratCnt + coreCount})</button>
              <button type="button" class="tab-btn ${this.stratSource === 'all-armies' ? 'active' : ''}" data-bf-strat-src="all-armies">🌐 All 29 Armies (${totalAllCount.toLocaleString()})</button>
              <button type="button" class="tab-btn ${this.stratSource === 'core' ? 'active' : ''}" data-bf-strat-src="core">Core (${coreCount})</button>
            </div>
            <input type="text" id="inpBfStratSearch" class="bf-search-input" value="${esc(this.stratSearch)}" placeholder="Search stratagems (e.g. Lance, Overwatch, Fight on Death, Mortal)…" aria-label="Search Stratagems" />
          </div>
          <div class="bf-strat-row">
            <div class="bf-pill-group" role="group" aria-label="Filter by Phase">
              ${phases.map((p) => `<button type="button" class="preset-pill ${this.stratPhase === p.id ? 'active-pill' : ''}" data-bf-strat-phase="${p.id}">${p.lbl}</button>`).join('')}
            </div>
            <div class="bf-pill-group" role="group" aria-label="Filter by Turn">
              ${turns.map((t) => `<button type="button" class="preset-pill ${this.stratTurn === t.id ? 'active-pill' : ''} ${t.id !== 'all' ? t.id : ''}" data-bf-strat-turn="${t.id}">${t.lbl}</button>`).join('')}
            </div>
          </div>
        </div>
        <div id="bfStratGrid" class="bf-strat-grid">
          ${this._renderStratagemCardsHTML(army)}
        </div>
      `;
    }

    // =========================================================================
    // MAIN SHELL RENDER
    // =========================================================================
    render() {
      if (!this.container) return;
      const openPreview = this.container.querySelector('#bfDetachmentPreview[open]');
      const repairScroll = this.container.querySelector('#bfAllyRepair[open] .bf-switch-content')?.scrollTop || 0;
      const repairIssuesOpen = Boolean(this.container.querySelector('#bfAllyRepair[open] #bfRemainingAllyIssues[open]'));
      if (openPreview && this.renderedDetachmentPreview) {
        this.renderedDetachmentPreview.scroll = openPreview.querySelector('.bf-switch-content').scrollTop;
        this.renderedDetachmentPreview.openDetails = new Set(Array.from(openPreview.querySelectorAll('[data-bf-preview-detail][open]'),
          (details) => details.dataset.bfPreviewDetail));
      }
      const army = this.getActiveArmy();
      const catMap = this._getCatalogMap();
      const validation = validateArmy(army, catMap, this.CODEX);
      this._syncTopBadge(validation);

      const factions = this._getAllFactions();
      const dets = getDetachmentsForFaction(this.CODEX, army.faction);
      const selectedDets = validation.detachments;
      const activeDetIds = new Set(selectedDets.map((d) => d.id));
      const fCol = this._factionColor(army.faction);
      const pctFill = Math.min(100, Math.round((validation.totalPts / Math.max(1, validation.limit)) * 100));
      const overBudget = validation.totalPts > validation.limit;
      const totalDetsAll = ((this.CODEX && this.CODEX.DETACHMENTS) || []).length;
      const totalStratsAll = (this.CODEX && this.CODEX.TOTAL_STRATAGEMS) || 0;
      const activeStratCnt = selectedDets.reduce((acc, d) => acc + ((d.stratagems || []).length), 0);
      const alliance = FACTION_ALLIANCE[army.faction];
      const activeDetAllies = getActiveAlliedRules(selectedDets);
      const hasAllies = alliance === 'Imperium' || alliance === 'Chaos' || activeDetAllies.length > 0;
      const hasAlliedRoster = hasAllies || army.allyRepairUndo || army.entries.some((entry) => {
        const unit = catMap.get(entry.unitId);
        return unit && (!isNativeUnit(unit, army.faction) ||
          unitKeywords(unit).some((word) => EMBEDDED_ALLY_KEYWORDS.has(word.toUpperCase())));
      });
      if (!hasAllies && this.catalogScope === 'allies') this.catalogScope = 'faction';
      if (this.allyBrowser?.armyId !== army.id || !validation.allyPools.some(({ key }) => key === this.allyBrowser?.key)) {
        this.allyBrowser = null;
      }
      const browsingPool = this.catalogScope === 'allies' && validation.allyPools.find(({ key }) => key === this.allyBrowser?.key);
      const replacementEntry = this.allyBrowser?.outgoing && army.entries.find(({ entryId }) => entryId === this.allyBrowser.outgoing);

      // Build Detachment quick-picker dropdown showing exact 1–3 DP cost & "+ Add" options when DP remain!
      const fittingToAdd = dets.filter((d) => !activeDetIds.has(d.id) && getDetachmentDp(d) <= validation.remainingDp);
      let detOptionsHtml = '';
      if (fittingToAdd.length && validation.remainingDp > 0) {
        detOptionsHtml += `<optgroup label="＋ Stack Additional Detachment (${validation.remainingDp} DP remaining)">` +
          fittingToAdd.map((d) => `<option value="ADD:${esc(d.id)}">＋ Add: ${esc(d.name)} (${getDetachmentDp(d)} DP)</option>`).join('') +
          `</optgroup>`;
      }
      const renderDetOpt = (d) => {
        const dp = getDetachmentDp(d);
        const sel = selectedDets.length === 1 && selectedDets[0].id === d.id;
        const mark = activeDetIds.has(d.id) ? '✓ ' : '';
        return `<option value="${esc(d.id)}" ${sel ? 'selected' : ''}>${mark}${esc(d.name)} (${dp} DP)</option>`;
      };
      if (selectedDets.length > 1) {
        detOptionsHtml = `<option value="" selected>${selectedDets.length} Detachments (${validation.usedDp}/${validation.dpLimit} DP) — Add or Swap…</option>` + detOptionsHtml;
      }
      if (SM_CHAPTERS.has(army.faction)) {
        const own = dets.filter((d) => d.faction === army.faction);
        const shared = dets.filter((d) => d.faction !== army.faction);
        if (own.length) detOptionsHtml += `<optgroup label="${esc(army.faction)} Chapter Detachments">${own.map(renderDetOpt).join('')}</optgroup>`;
        if (shared.length) detOptionsHtml += `<optgroup label="Codex: Space Marines Detachments">${shared.map(renderDetOpt).join('')}</optgroup>`;
      } else {
        detOptionsHtml += `<optgroup label="Switch Primary Detachment (${dets.length} Official)">${dets.map(renderDetOpt).join('')}</optgroup>`;
      }

      const mainBody = this.subTab === 'codexes'
        ? this._renderAllCodexesTabHTML(army)
        : (this.subTab === 'detachment'
          ? this._renderDetachmentTabHTML(army, validation)
          : (this.subTab === 'stratagems'
            ? this._renderStratagemsTabHTML(army, validation)
            : `
              <!-- Active Detachments & Official 11th Ed 3-DP Budget Strip -->
              <div class="bf-active-det-banner" style="border-left-color:${fCol}">
                <div class="bf-adb-text" style="flex-direction:column;align-items:flex-start;gap:6px;">
                  <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                    <span class="bf-adb-lbl">DETACHMENTS (${validation.usedDp} / ${validation.dpLimit} DP):</span>
                    ${this._renderDpPipsHTML(validation.usedDp, validation.dpLimit, validation.dpOverBudget)}
                    ${validation.remainingDp > 0 ? `<span class="bf-dp-rem">＋ ${validation.remainingDp} DP left — take another Detachment!</span>` : ''}
                    ${validation.isLoneIncursionException ? `<span class="bf-disp-pill">✓ Lone 3 DP Incursion</span>` : ''}
                  </div>
                  <div class="bf-active-det-chips">
                    ${selectedDets.map((d) => `
                      <span class="bf-det-chip">
                        <span class="bf-dp-badge dp-${getDetachmentDp(d)}">${getDetachmentDp(d)} DP</span>
                        <strong>${esc(d.name)}</strong>
                        ${d.forceDisposition ? `<span class="bf-det-chip-disp">${esc(d.forceDisposition)}</span>` : ''}
                        ${selectedDets.length > 1 ? `<button type="button" class="bf-det-chip-x" data-bf-rm-det="${esc(d.id)}" title="Remove ${esc(d.name)}">×</button>` : ''}
                      </span>
                    `).join('')}
                  </div>
                </div>
                <div class="bf-adb-actions">
                  <button type="button" class="btn btn-sm ${validation.remainingDp > 0 ? 'btn-primary' : ''}" data-bf-tab="detachment">${validation.remainingDp > 0 ? `＋ Add Detachment (${validation.remainingDp} DP)` : '📜 Detachment Rules'}</button>
                  <button type="button" class="btn btn-sm" data-bf-tab="stratagems">⚡ ${activeStratCnt} Stratagems</button>
                </div>
              </div>

              <div class="bf-forge-grid">
                <!-- LEFT: ADD UNITS CATALOG -->
                <section class="bf-pane">
                  <div class="bf-pane-head">
                    <strong id="bfAddUnitsTitle" tabindex="-1">Add Units — ${this.catalogScope === 'all' ? 'All eligible units' : this.catalogScope === 'allies' ? 'Eligible allies' : esc(army.faction)}</strong>
                    <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
                      <button type="button" id="btnBfToggleLegends" class="toggle-chip ${this.includeLegends ? 'on' : ''}" style="padding:3px 8px;font-size:11px;" title="Toggle 253 official Warhammer Legends datasheets on/off (turn OFF for strict GT Matched Play)">
                        <span class="dot"></span> 📜 Legends
                      </button>
                      <button type="button" id="btnBfShowUnavailable" class="toggle-chip ${this.showUnavailable ? 'on' : ''}"
                        aria-pressed="${this.showUnavailable}">Show unavailable</button>
                      ${hasAlliedRoster ? '<button type="button" class="btn btn-sm" data-bf-jump-ally-roster>Allied roster ↓</button>' : ''}
                      ${SM_CHAPTERS.has(army.faction) && this.catalogScope === 'faction' ? `
                        <button type="button" id="btnBfToggleSharedSM" class="toggle-chip ${this.includeSharedSM ? 'on' : ''}" style="padding:3px 8px;font-size:11px;">
                          <span class="dot"></span> + Codex SM
                        </button>
                      ` : ''}
                    </div>
                  </div>
                  <div class="bf-cat-filters">
                    ${browsingPool ? `<div class="bf-ally-browse-context">
                      <span><strong>${esc(browsingPool.label)}</strong>
                        ${replacementEntry ? ` · Replacing ${esc(catMap.get(replacementEntry.unitId)?.name || '')}` : ''}</span>
                      <button type="button" class="btn btn-sm" data-bf-browse-ally-pool="">Clear ally filter</button>
                    </div>` : ''}
                    ${replacementEntry ? `<fieldset class="bf-replacement-filters"><legend>Replacement filters</legend>
                      ${[['fits', 'Only swaps that fit'], ['sameSlot', 'Same slot'], ['affordable', 'Same or lower points'], ['owned', 'Marked owned']].map(([key, label]) =>
                        `<label><input type="checkbox" data-bf-replacement-filter="${key}" ${this.allyBrowser.filters[key] ? 'checked' : ''} /> ${label}</label>`).join('')}
                      <button type="button" class="btn btn-sm" data-bf-reset-replacement-filters>Reset filters</button>
                    </fieldset>` : ''}
                    <div class="bf-pill-group">
                      <button type="button" class="preset-pill ${this.catalogScope === 'faction' ? 'active-pill' : ''}" data-bf-scope="faction" aria-pressed="${this.catalogScope === 'faction'}">${esc(army.faction)}</button>
                      ${hasAllies ? `<button type="button" class="preset-pill ${this.catalogScope === 'allies' ? 'active-pill' : ''}" data-bf-scope="allies" aria-pressed="${this.catalogScope === 'allies'}">Allies</button>` : ''}
                      <button type="button" class="preset-pill ${this.catalogScope === 'all' ? 'active-pill' : ''}" data-bf-scope="all" aria-pressed="${this.catalogScope === 'all'}">All eligible</button>
                    </div>
                    <input type="text" id="inpBfUnitSearch" class="bf-search-input" value="${esc(this.catalogSearch)}" placeholder="Search units, keywords or weapons…" aria-label="Search units" />
                    <div class="bf-pill-group">
                      ${(() => {
                        const availU = this._getAvailableUnitsForFaction(army.faction, army);
                        const errCnt = availU.filter((u) => Boolean(getUnitErrataEntry(u.id))).length;
                        const roleBtns = [
                          ['all', 'All'],
                          ['character', 'Characters'],
                          ['battleline', 'Battleline'],
                          ['transport', 'Transports'],
                          ['other', 'Other']
                        ];
                        if (errCnt > 0 || this.catalogRole === 'errata') roleBtns.push(['errata', `📡 Errata (${errCnt})`]);
                        return roleBtns.map(([k, lbl]) => `<button type="button" class="preset-pill ${this.catalogRole === k ? 'active-pill' : ''}" data-bf-role="${k}">${lbl}</button>`).join('');
                      })()}
                    </div>
                  </div>
                  <div id="bfCatalogList" class="bf-catalog-list">
                    ${this._renderCatalogItemsHTML(army)}
                  </div>
                </section>

                <!-- RIGHT: YOUR ARMY ROSTER -->
                <section class="bf-pane">
                  <div class="bf-pane-head">
                    <strong>Mustered Roster (${army.entries.length} Unit${army.entries.length === 1 ? '' : 's'})</strong>
                    <span class="bf-enh-counter">DP: <strong>${validation.usedDp}/${validation.dpLimit}</strong> · Enh: <strong>${validation.enhCount}/${validation.maxEnh}</strong></span>
                  </div>
                  ${(() => {
                    const s1 = validation.usedDp > 0 && !validation.dpOverBudget;
                    const s2 = (army.entries || []).length > 0;
                    const s3 = (army.entries || []).some((x) => x.isWarlord);
                    const s4 = validation.valid && s2;
                    return `
                      <div class="bf-steps-bar" aria-label="Beginner Army Checklist">
                        <span class="bf-step-pill ${s1 ? 'done' : ''}">${s1 ? '✓' : '1'} Detachment (${validation.usedDp}/${validation.dpLimit} DP)</span>
                        <span class="bf-step-arrow">→</span>
                        <span class="bf-step-pill ${s2 ? 'done' : ''}">${s2 ? '✓' : '2'} Add Units</span>
                        <span class="bf-step-arrow">→</span>
                        <span class="bf-step-pill ${s3 ? 'done' : ''}">${s3 ? '✓' : '3'} Pick Warlord 👑</span>
                        <span class="bf-step-arrow">→</span>
                        <span class="bf-step-pill ${s4 ? 'done' : ''}">${s4 ? '✓' : '4'} Send to Arena ⚔️</span>
                      </div>
                    `;
                  })()}
                  ${validation.issues.length ? `
                    <div class="bf-validation-box warn">
                      <strong>⚠ Muster Alerts:</strong>
                      <ul>${validation.issues.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
                    </div>
                  ` : (army.entries.length ? `
                    <div class="bf-validation-box ok">✓ Valid 11th Edition Muster · ${validation.usedDp}/${validation.dpLimit} Detachment Points · Ready for Battle!</div>
                  ` : '')}
                  ${validation.warnings && validation.warnings.length ? `
                    <div class="bf-validation-box advisory">
                      <strong>💡 11th Ed Deployment Notes:</strong>
                      <ul>${validation.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul>
                    </div>
                  ` : ''}
                  ${hasAlliedRoster ? this._renderAlliedRoster(army, validation, catMap) : ''}
                  ${(() => {
                    const P = (typeof window !== 'undefined' && window.W40K_PRICES) ? window.W40K_PRICES : null;
                    if (!P || !army.entries.length) return '';
                    const cost = P.computeArmyCost(army.entries, this._getCatalogMap());
                    if (!cost.totalEntries) return '';
                    const ptsPerUsd = cost.totalBest > 0 ? (validation.totalPts / cost.totalBest).toFixed(2) : null;
                    return `
                      <div class="bf-army-cost-banner">
                        <div class="bf-army-cost-top">
                          <div class="bf-army-cost-headline">
                            <span class="bf-cost-kicker">💵 ENTIRE ARMY BUY COST (THRIFTHAMMER LIVE)</span>
                            <div class="bf-cost-nums">
                              <strong class="th-price-val lg">${P.formatUsd(cost.totalBest)}</strong>
                              ${cost.totalMsrp > cost.totalBest ? `<span class="th-msrp-strike">GW MSRP ${P.formatUsd(cost.totalMsrp)}</span><span class="th-save-pill">Save ${P.formatUsd(cost.totalSavings)} (${cost.avgPctOff}% off)</span>` : ''}
                            </div>
                          </div>
                          <div class="bf-army-cost-meta">
                            <span>📦 <strong>${cost.totalBoxes}</strong> kit${cost.totalBoxes === 1 ? '' : 's'} · ${cost.pricedUnits}/${cost.totalEntries} priced${ptsPerUsd ? ` · <strong>${ptsPerUsd} pts/$</strong>` : ''}</span>
                            <a href="${esc(P.SOURCE_URL)}" target="_blank" rel="noopener noreferrer" class="th-ext-link">ThriftHammer.com ↗</a>
                          </div>
                        </div>
                        <details class="bf-shopping-drawer">
                          <summary>
                            <span>🛒 View Shopping List &amp; Per-Kit Deals (${cost.breakdown.length} units)</span>
                            <span style="font-size:10.5px;color:var(--muted);">Updated ${esc(P.LAST_UPDATED_DATE)} ▾</span>
                          </summary>
                          <div class="bf-shopping-list">
                            ${cost.breakdown.map((row) => row.unpriced ? `
                              <div class="bf-shop-row unpriced">
                                <span class="bf-shop-name">${row.models}× ${esc(row.unit.name)} <small>(Forge World / OOP / Unlisted)</small></span>
                                <a href="${esc(row.url)}" target="_blank" rel="noopener noreferrer" class="th-ext-link">Search ↗</a>
                              </div>
                            ` : `
                              <div class="bf-shop-row">
                                <span class="bf-shop-name">
                                  <strong>${row.boxes}×</strong> ${esc(row.unit.name)}
                                  <small>(${row.models}m · ${esc(row.boxName)})</small>
                                </span>
                                <span class="bf-shop-price">
                                  <strong>${P.formatUsd(row.totalPrice)}</strong>
                                  ${row.totalMsrp > row.totalPrice ? `<span class="th-msrp-strike">${P.formatUsd(row.totalMsrp)}</span>` : ''}
                                  <a href="${esc(row.url)}" target="_blank" rel="noopener noreferrer" class="th-ext-link">Deal ↗</a>
                                </span>
                              </div>
                            `).join('')}
                          </div>
                        </details>
                      </div>
                    `;
                  })()}
                  ${(() => {
                    if (!army.entries.length) return '';
                    const drift = detectArmyErrataDrift(army, this._getCatalogMap(), this.CODEX);
                    if (!drift.affectedUnits.length || isArmyErrataAcked(army.id, drift.stamp)) return '';
                    const deltaPill = drift.netPtsDelta
                      ? `<span class="errata-chip ${drift.netPtsDelta < 0 ? 'buff' : 'nerf'}">${drift.netPtsDelta > 0 ? `+${drift.netPtsDelta}` : drift.netPtsDelta} pts net</span>`
                      : '';
                    return `
                      <div class="bf-errata-banner ${drift.overBudgetAfterErrata ? 'over-cap' : ''}">
                        <div class="bf-errata-top">
                          <div class="bf-errata-title">
                            <strong>📡 Live 11th Ed Errata Updated ${drift.affectedUnits.length} Unit${drift.affectedUnits.length === 1 ? '' : 's'} in This Army (${esc(drift.date || 'Latest Sync')})</strong>
                            ${deltaPill}
                            ${drift.overBudgetAfterErrata ? `<span class="errata-chip nerf">⚠️ Now Over ${drift.limitPts.toLocaleString()} pts Cap (${drift.totalPts.toLocaleString()} pts)</span>` : ''}
                          </div>
                          <div class="bf-errata-actions">
                            <button type="button" class="btn btn-xs" data-open-live-errata="1">📡 Full Errata Feed</button>
                            <button type="button" id="btnBfDismissErrata" class="btn btn-xs btn-primary" data-errata-stamp="${esc(drift.stamp)}">✓ Acknowledge</button>
                          </div>
                        </div>
                        <div class="errata-diff-chips">
                          ${drift.affectedUnits.map((au) => `
                            <button type="button" class="errata-chip stat bf-errata-unit-chip" data-open-unit-errata="${esc(au.unitId)}" title="Click to inspect full errata diff for ${esc(au.name)}">
                              <strong>${esc(au.name)}:</strong> ${esc(au.summary)}
                            </button>
                          `).join('')}
                        </div>
                      </div>
                    `;
                  })()}
                  ${(() => {
                    if (!army.entries.length) return '';
                    const prog = computeArmyPaintProgress(army, this._getCatalogMap(), this.CODEX);
                    return `
                      <div class="bf-paint-bar">
                        <div class="bf-paint-top">
                          <div class="bf-paint-info">
                            <strong>🎨 Hobby &amp; Battle Ready Progress:</strong>
                            <span><strong>${prog.readyUnits}/${prog.totalUnits}</strong> units (${prog.readyModels}/${prog.totalModels} models · <strong>${prog.pctPts}%</strong> pts)</span>
                            ${prog.allBattleReady ? `<span class="bf-paint-ready-pill">✓ +10 VP Battle Ready!</span>` : `<span class="bf-paint-counts">📦 ${prog.counts.unbuilt} · 🔧 ${prog.counts.built} · 🩶 ${prog.counts.primed} · 🎨 ${prog.counts['battle-ready']}</span>`}
                          </div>
                          <button type="button" id="btnBfMarkAllPainted" class="btn btn-xs">${prog.allBattleReady ? '↺ Reset Hobby' : '🎨 Mark All Battle Ready'}</button>
                        </div>
                        <div class="bf-paint-track"><div class="bf-paint-fill" style="width:${prog.pctPts}%;"></div></div>
                      </div>
                    `;
                  })()}
                  ${army.crusadeMode ? (() => {
                    const cs = computeCrusadeSummary(army, this._getCatalogMap(), this.CODEX);
                    return `
                      <div class="crus-banner">
                        <div class="crus-banner-top">
                          <div class="crus-banner-title">
                            <strong>📖 Crusade Order of Battle</strong>
                            <span class="crus-pill ${cs.overSupply ? 'over' : ''}">Supply: <strong>${cs.supplyUsed.toLocaleString()} / ${cs.supplyLimit.toLocaleString()} PTS</strong></span>
                            <span class="crus-pill">Crusade Pts: <strong>${cs.crusadePoints >= 0 ? `+${cs.crusadePoints}` : cs.crusadePoints}</strong></span>
                            <span class="crus-pill">XP: <strong>${cs.totalXp}</strong> · ☠️ Kills: <strong>${cs.totalKills}</strong></span>
                            <span class="crus-pill">★ ${cs.totalHonours} Honours · 🩹 ${cs.totalScars} Scars</span>
                          </div>
                          <div class="crus-banner-ctrls">
                            <span class="crus-lbl">RP:</span>
                            <button type="button" class="btn btn-xs" data-crus-rp="-1" aria-label="Decrease Crusade Requisition Points">−</button>
                            <strong class="mono">${cs.rp} / 10</strong>
                            <button type="button" class="btn btn-xs" data-crus-rp="1" aria-label="Increase Crusade Requisition Points">＋</button>
                            <button type="button" id="btnCrusIncSupply" class="btn btn-xs btn-primary" title="Spend 1 Requisition Point to raise Crusade Supply Limit by +200 PTS">＋200 Supply (1 RP)</button>
                          </div>
                        </div>
                      </div>
                    `;
                  })() : ''}
                  ${this.auditOpen ? this._renderArmyAuditHTML(army, validation) : ''}
                  ${this.briefingOpen ? this._renderOpponentBriefingHTML(army, validation) : ''}
                  ${this.matchupOpen ? this._renderMatchupMatrixHTML(army) : ''}
                  ${this.gtDiffOpen ? this._renderGtDiffHTML(army, validation) : ''}
                  ${this.teamPairOpen ? this._renderTeamPairingHTML() : ''}
                  ${this.hobbyOpen ? this._renderHobbyPlannerHTML(army) : ''}
                  <div class="bf-roster-scroll">
                    ${this._renderRosterPaneHTML(army, validation)}
                  </div>
                </section>
              </div>
            `));

      this.container.innerHTML = `
        <section class="card bf-shell">
          <!-- Battle Forge Command Header -->
          <div class="bf-header" style="border-top: 2px solid ${fCol};">
            <div class="bf-header-top">
              <div class="bf-roster-switcher">
                <div class="bf-army-select-row">
                  <label class="bf-field-lbl">Saved Armies (${this.armies.length})
                    <select id="selBfArmySwitch" aria-label="Select Saved Army">
                      ${this.armies.map((a) => `<option value="${esc(a.id)}" ${a.id === army.id ? 'selected' : ''}>${esc(a.name || 'Untitled Army')} (${esc(a.faction)})</option>`).join('')}
                    </select>
                  </label>
                  <button type="button" id="btnBfDeleteArmy" class="btn btn-sm bf-rm-btn" title="${this.armies.length > 1 ? 'Delete current army' : 'Clear all units'}" aria-label="${this.armies.length > 1 ? 'Delete current army' : 'Clear all units'}">🗑</button>
                </div>
                <button type="button" id="btnBfNewArmy" class="btn btn-sm btn-primary" title="Create a new army from any of all 29 Warhammer 40K factions">＋ New Army</button>
                <button type="button" id="btnBfImportExport" class="btn btn-sm" title="Import or Export armies as JSON, Backup Bundle, Share Link, or 40K App Text">⇅ Import / Export</button>
                <button type="button" id="btnBfShareArmy" class="btn btn-sm" title="Share a direct phone-ready link to this army roster">🔗 Share</button>
                <button type="button" id="btnBfExportList" class="btn btn-sm" title="Quick-copy official Warhammer 40K App formatted text list">📋 Copy List</button>
                <button type="button" id="btnBfAuditArmy" class="btn btn-sm ${this.auditOpen ? 'btn-primary' : ''}" title="Run a Whole-Army Lethality, Anti-Tank vs Anti-Horde, OC/Wounds, Reserves &amp; Smart ThriftHammer Upgrade Audit">📊 Audit Army</button>
                <button type="button" id="btnBfMatchup" class="btn btn-sm ${this.matchupOpen ? 'btn-primary' : ''}" title="Pit your army against another saved army or any of the 226 GT Lists in a Unit-vs-Unit Matchup Heatmap">⚔️ Matchup Heatmap</button>
                <button type="button" id="btnBfTeamPair" class="btn btn-sm ${this.teamPairOpen ? 'btn-primary' : ''}" title="WTC 5-Player &amp; 8-Player Team Event Pairing Matrix with Exact Optimal Assignment &amp; Defender/Attacker Advisor">🤝 Team Pairings</button>
                <button type="button" id="btnBfGtDiff" class="btn btn-sm ${this.gtDiffOpen ? 'btn-primary' : ''}" title="Compare your roster side-by-side against any of the 226 Top-Finish GT Lists (Shared Core, Tech Picks &amp; Cost Gap)">🏆 vs GT List</button>
                <button type="button" id="btnBfBriefing" class="btn btn-sm ${this.briefingOpen ? 'btn-primary' : ''}" title="Generate a Pre-Game Opponent Briefing &amp; Gotcha Card (Fights First, Lone Op, Infiltrators, Scouts, Overwatch &amp; Threat Ranges)">🤝 Briefing</button>
                <button type="button" id="btnBfHobbyPlan" class="btn btn-sm ${this.hobbyOpen ? 'btn-primary' : ''}" title="Track Owned Kits vs Remaining ThriftHammer Buy-List &amp; Battle-Ready +10 VP Painting Progress">🛒 Hobby &amp; Buy List</button>
                <button type="button" id="btnBfCrusadeToggle" class="btn btn-sm ${army.crusadeMode ? 'btn-primary' : ''}" title="Toggle Narrative Crusade Campaign Tracking (XP, Rank, Battle Honours, Battle Scars, Supply Limit &amp; Requisition Points)">📖 Crusade</button>
                <button type="button" id="btnBfPrintCards" class="btn btn-sm" title="Preview &amp; print cut-out 11th Edition Unit Datasheet Cards (2×2 grid with HD-2D sprites, stats &amp; custom wargear)">🃏 Datasheet Cards</button>
                <button type="button" id="btnBfPosterPng" class="btn btn-sm" title="Generate a 1080×1350 HD-2D Army Showcase Poster PNG with unit sprites, role breakdown &amp; scannable QR code">🖼️ Poster PNG</button>
                <button type="button" id="btnBfPrintSheet" class="btn btn-sm" title="Print or Save PDF of a clean 1-page Tabletop Game-Day Army &amp; Stratagem Cheat Sheet">🖨️ Print / PDF</button>
              </div>

              <!-- Live Points & 11th Ed Detachment Points Progress Box -->
              <div class="bf-points-box ${(overBudget || validation.dpOverBudget) ? 'over' : ''}">
                <div class="bf-points-row">
                  <span class="bf-points-num">${validation.totalPts.toLocaleString()} / ${validation.limit.toLocaleString()} <span>PTS</span></span>
                  ${(() => {
                    const P = (typeof window !== 'undefined' && window.W40K_PRICES) ? window.W40K_PRICES : null;
                    if (!P || !army.entries.length) return '';
                    const c = P.computeArmyCost(army.entries, this._getCatalogMap());
                    return c.pricedUnits > 0
                      ? `<span class="bf-cost-header-pill" title="Estimated entire army buy cost on ThriftHammer (GW MSRP ${P.formatUsd(c.totalMsrp)} · Save ${c.avgPctOff}%)">💵 ${P.formatUsd(c.totalBest)}</span>`
                      : '';
                  })()}
                  <span class="bf-dp-header-pill ${validation.dpOverBudget ? 'over' : ''}" title="11th Edition Detachment Points spent / allowed for ${esc(validation.sizeLabel)}">
                    ${validation.usedDp}/${validation.dpLimit} DP
                  </span>
                  <span class="bf-valid-pill ${validation.valid ? 'ok' : (army.entries.length ? 'warn' : '')}">
                    ${validation.valid ? '✓ Valid' : (army.entries.length ? `⚠ ${validation.issues.length}` : 'Empty')}
                  </span>
                </div>
                <div class="bf-points-track">
                  <div class="bf-points-fill" style="width:${pctFill}%;background:${overBudget ? 'var(--danger)' : fCol};"></div>
                </div>
              </div>
            </div>

            <!-- Army Configuration Strip (Name · Faction · Detachment(s) · Battle Size) -->
            <div class="bf-config-grid">
              <label class="bf-field-lbl">Army Name
                <input type="text" id="inpBfArmyName" value="${esc(army.name)}" placeholder="My Strike Force…" />
              </label>
              <label class="bf-field-lbl">Army Faction (${factions.length} Armies)
                <select id="selBfFaction">
                  ${ALLIANCE_ORDER.map((al) => {
                    const facs = factions.filter((f) => (FACTION_ALLIANCE[f] || 'Imperium') === al.id);
                    return `<optgroup label="${al.icon} ${esc(al.label)}">` +
                      facs.map((f) => `<option value="${esc(f)}" ${f === army.faction ? 'selected' : ''}>${esc(f)}</option>`).join('') +
                      `</optgroup>`;
                  }).join('')}
                </select>
              </label>
              <label class="bf-field-lbl">Detachment(s) · ${validation.usedDp}/${validation.dpLimit} DP
                <select id="selBfDetachment">
                  ${detOptionsHtml}
                </select>
              </label>
              <label class="bf-field-lbl">Battle Size &amp; DP Budget
                <select id="selBfBattleSize">
                  ${BATTLE_SIZES.map((b) => `<option value="${b.id}" ${b.id === army.battleSize ? 'selected' : ''}>${b.label} (${b.limit.toLocaleString()} pts · ${b.dpLimit} DP)</option>`).join('')}
                </select>
              </label>
            </div>
            <div class="bf-detachment-tools">
              ${dets.length > selectedDets.length ? '<button type="button" class="btn btn-sm bf-compare-dets" data-bf-compare-detachments>Compare detachments</button>' : ''}
              ${dets.length ? '<button type="button" class="btn btn-sm bf-compare-dets" data-bf-open-lineups>Saved A/B lineups</button>' : ''}
            </div>
            ${this._renderDetachmentReview(army, catMap, selectedDets)}

            <!-- Warhammer 40K App Inner Command Sub-Tabs -->
            <div class="bf-subtabs" role="tablist">
              <button type="button" class="bf-subtab ${this.subTab === 'codexes' ? 'active' : ''}" data-bf-tab="codexes" role="tab">
                📚 All 29 Armies &amp; Codexes <span class="bf-tab-cnt">${factions.length}</span>
              </button>
              <button type="button" class="bf-subtab ${this.subTab === 'roster' ? 'active' : ''}" data-bf-tab="roster" role="tab">
                📋 Battle Forge Roster <span class="bf-tab-cnt">${army.entries.length}</span>
              </button>
              <button type="button" class="bf-subtab ${this.subTab === 'detachment' ? 'active' : ''}" data-bf-tab="detachment" role="tab">
                📜 Detachments &amp; Rules <span class="bf-tab-cnt">${totalDetsAll}</span>
              </button>
              <button type="button" class="bf-subtab ${this.subTab === 'stratagems' ? 'active' : ''}" data-bf-tab="stratagems" role="tab">
                ⚡ Stratagems <span class="bf-tab-cnt">${totalStratsAll.toLocaleString()}</span>
              </button>
            </div>
          </div>

          <!-- Active Sub-Tab Body -->
          <div class="bf-body">
            ${this.lineupImpactReturn?.armyId === army.id ? '<div class="bf-impact-return"><button type="button" class="btn btn-sm" data-bf-return-lineup-impact>Back to comparison</button></div>' : ''}
            ${mainBody}
          </div>
          ${this._renderDetachmentPreview(army, catMap, validation)}
          ${this._renderAllySwap(army, catMap)}
          ${this._renderAllyRepair(army, catMap)}
        </section>
      `;
      const switchDialog = this.container.querySelector('#bfDetachmentPreview');
      this.renderedDetachmentPreview = switchDialog ? this.detachmentPreview : null;
      if (switchDialog) {
        switchDialog.addEventListener('cancel', (event) => {
          event.preventDefault();
          this._closeDetachmentPreview();
        }, { once: true });
        for (const details of switchDialog.querySelectorAll('[data-bf-preview-detail]')) {
          details.open = this.detachmentPreview.openDetails?.has(details.dataset.bfPreviewDetail) || false;
        }
        const matrix = switchDialog.querySelector('[data-bf-preview-detail="battle-size-matrix"]');
        matrix?.addEventListener('toggle', () => {
          if (!matrix.open || !matrix.isConnected || matrix.querySelector('table')) return;
          this.render();
          this.container.querySelector('[data-bf-preview-detail="battle-size-matrix"] summary')?.focus({ preventScroll: true });
        });
        switchDialog.showModal();
        const contents = switchDialog.querySelector('.bf-switch-content');
        if (contents) contents.scrollTop = this.detachmentPreview.scroll || 0;
      }
      const allySwapDialog = this.container.querySelector('#bfAllySwapPreview');
      if (allySwapDialog) {
        allySwapDialog.addEventListener('cancel', (event) => {
          event.preventDefault();
          this._closeAllySwap();
        }, { once: true });
        allySwapDialog.showModal();
      }
      const repairDialog = this.container.querySelector('#bfAllyRepair');
      if (repairDialog) {
        repairDialog.addEventListener('cancel', (event) => {
          event.preventDefault();
          this._closeAllyRepair();
        }, { once: true });
        repairDialog.showModal();
        const issues = repairDialog.querySelector('#bfRemainingAllyIssues');
        if (issues) issues.open = repairIssuesOpen;
        repairDialog.querySelector('.bf-switch-content').scrollTop = repairScroll;
      }
    }

    _openDatasheetCardsPreviewModal(army, catMap) {
      if (typeof document === 'undefined') return;
      let inkSaver = false;
      let backdrop = document.getElementById('bfDatasheetCardsModal');
      if (!backdrop) {
        backdrop = document.createElement('div');
        backdrop.id = 'bfDatasheetCardsModal';
        backdrop.className = 'modal-backdrop';
        backdrop.setAttribute('role', 'dialog');
        backdrop.setAttribute('aria-modal', 'true');
        backdrop.innerHTML = `
          <div class="modal-panel" style="max-width:980px;width:96vw;">
            <div class="modal-header">
              <h3>🃏 Printable 11th Ed Unit Datasheet Cards (Cut-Out Deck)</h3>
              <button type="button" class="btn btn-sm" data-close-dc="1">✕ Close</button>
            </div>
            <div class="modal-body" id="bfDatasheetCardsPreviewBody" style="max-height:72vh;overflow:auto;"></div>
            <div class="modal-footer" style="display:flex;flex-wrap:wrap;gap:8px;justify-content:space-between;align-items:center;">
              <button type="button" class="toggle-chip" id="btnDcInkSaver"><span class="dot"></span> ⬜ Ink-Saver Light Headers</button>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="btn btn-sm" data-close-dc="1">Cancel</button>
                <button type="button" class="btn btn-sm btn-primary" id="btnDcPrintNow">🖨️ Print / Save PDF</button>
              </div>
            </div>
          </div>
        `;
        backdrop.addEventListener('click', (ev) => {
          if (ev.target === backdrop || ev.target.closest('[data-close-dc]')) {
            backdrop.classList.remove('open');
          }
        });
        document.addEventListener('keydown', (ev) => {
          if (ev.key === 'Escape' && backdrop.classList.contains('open')) {
            backdrop.classList.remove('open');
          }
        });
        document.body.appendChild(backdrop);
      }
      const bodyEl = backdrop.querySelector('#bfDatasheetCardsPreviewBody');
      const btnInk = backdrop.querySelector('#btnDcInkSaver');
      const btnPrint = backdrop.querySelector('#btnDcPrintNow');
      const renderPreview = () => {
        const html = buildPrintableDatasheetCardsHTML(army, catMap, this.CODEX, { inkSaver });
        if (bodyEl) bodyEl.innerHTML = html;
        if (btnInk) btnInk.classList.toggle('on', inkSaver);
      };
      renderPreview();
      if (btnInk) {
        btnInk.onclick = () => {
          inkSaver = !inkSaver;
          renderPreview();
        };
      }
      if (btnPrint) {
        btnPrint.onclick = () => {
          let sheet = document.getElementById('bfPrintSheet');
          if (!sheet) {
            sheet = document.createElement('div');
            sheet.id = 'bfPrintSheet';
            sheet.className = 'bf-print-sheet';
            document.body.appendChild(sheet);
          }
          sheet.innerHTML = buildPrintableDatasheetCardsHTML(army, catMap, this.CODEX, { inkSaver });
          this.onToast(`🃏 Opening ${army.entries.length} Printable Unit Datasheet Cards (Print or Save as PDF)…`);
          setTimeout(() => { if (typeof window.print === 'function') window.print(); }, 60);
        };
      }
      backdrop.classList.add('open');
    }

    _loadTeamPairState() {
      const def = { size: 5, mySlots: [], oppSlots: [], overrides: {}, locked: [], focusOppIdx: 0 };
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          const raw = window.localStorage.getItem('w40k_11th_team_pairing_v1');
          if (raw) {
            const p = JSON.parse(raw);
            if (p && typeof p === 'object') {
              return {
                size: p.size === 8 ? 8 : 5,
                mySlots: Array.isArray(p.mySlots) ? p.mySlots : [],
                oppSlots: Array.isArray(p.oppSlots) ? p.oppSlots : [],
                overrides: (p.overrides && typeof p.overrides === 'object') ? p.overrides : {},
                locked: Array.isArray(p.locked) ? p.locked : [],
                focusOppIdx: Math.max(0, Number(p.focusOppIdx) || 0)
              };
            }
          }
        }
      } catch { /* ignore */ }
      return def;
    }

    _saveTeamPairState() {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem('w40k_11th_team_pairing_v1', JSON.stringify(this.teamPairState));
        }
      } catch { /* ignore */ }
    }

    _getTeamGtLists() {
      const ML = typeof window !== 'undefined' ? window.W40K_META_LISTS : null;
      const raw = ML ? (Array.isArray(ML) ? ML : (Array.isArray(ML.LISTS) ? ML.LISTS : (ML.LISTS && typeof ML.LISTS === 'object' ? Object.entries(ML.LISTS).map(([id, obj]) => ({ id, ...obj })) : []))) : [];
      return raw.filter((l) => l && l.id && l.faction && l.text);
    }

    _ensureTeamPairSlots(forceResize) {
      const sz = this.teamPairState.size === 8 ? 8 : 5;
      const gts = this._getTeamGtLists();
      const saved = (this.armies || []).filter((a) => a && a.id && a.entries && a.entries.length);
      const facs = this._getAllFactions();

      // Build distinct-faction GT pool for realistic WTC teams (no duplicate factions per team!)
      const pickDistinctGts = (startIdx) => {
        const seen = new Set();
        const picks = [];
        for (let i = startIdx; i < gts.length + startIdx && picks.length < 16; i++) {
          const g = gts[i % gts.length];
          if (!g || seen.has(g.faction)) continue;
          seen.add(g.faction);
          picks.push(`gt::${g.id}`);
        }
        return picks;
      };
      const gtPoolA = pickDistinctGts(0);
      const gtPoolB = pickDistinctGts(Math.min(8, Math.max(1, Math.floor(gts.length / 3))));

      if (forceResize || !this.teamPairState.mySlots.length) {
        const cur = this.teamPairState.mySlots.slice(0, sz);
        const usedFacs = new Set();
        for (const k of cur) {
          const sp = this._resolveTeamSlotMeta(k);
          if (sp) usedFacs.add(sp.faction);
        }
        for (const a of saved) {
          if (cur.length >= sz) break;
          if (!usedFacs.has(a.faction)) {
            cur.push(`saved::${a.id}`);
            usedFacs.add(a.faction);
          }
        }
        for (const gk of gtPoolA) {
          if (cur.length >= sz) break;
          const sp = this._resolveTeamSlotMeta(gk);
          if (sp && !usedFacs.has(sp.faction)) {
            cur.push(gk);
            usedFacs.add(sp.faction);
          }
        }
        for (const f of facs) {
          if (cur.length >= sz) break;
          if (!usedFacs.has(f)) { cur.push(`fac::${f}`); usedFacs.add(f); }
        }
        this.teamPairState.mySlots = cur.slice(0, sz);
      }

      if (forceResize || !this.teamPairState.oppSlots.length) {
        const cur = this.teamPairState.oppSlots.slice(0, sz);
        const usedFacs = new Set();
        for (const k of cur) {
          const sp = this._resolveTeamSlotMeta(k);
          if (sp) usedFacs.add(sp.faction);
        }
        for (const gk of gtPoolB) {
          if (cur.length >= sz) break;
          const sp = this._resolveTeamSlotMeta(gk);
          if (sp && !usedFacs.has(sp.faction)) {
            cur.push(gk);
            usedFacs.add(sp.faction);
          }
        }
        for (const f of facs) {
          if (cur.length >= sz) break;
          if (!usedFacs.has(f)) { cur.push(`fac::${f}`); usedFacs.add(f); }
        }
        this.teamPairState.oppSlots = cur.slice(0, sz);
      }
      this.teamPairState.mySlots = this.teamPairState.mySlots.slice(0, sz);
      this.teamPairState.oppSlots = this.teamPairState.oppSlots.slice(0, sz);
      if (this.teamPairState.focusOppIdx >= sz) this.teamPairState.focusOppIdx = 0;
    }

    _resolveTeamSlotMeta(key) {
      const s = String(key || '');
      if (s.startsWith('saved::')) {
        const id = s.slice(7);
        const a = (this.armies || []).find((x) => x.id === id);
        if (a) {
          const dets = getSelectedDetachments(a, this.CODEX);
          return { key: s, label: a.name || a.faction, faction: a.faction, detachment: dets.map((d) => d.name).join(' + '), source: 'saved', army: a };
        }
      }
      if (s.startsWith('gt::')) {
        const id = s.slice(4);
        const gt = this._getTeamGtLists().find((x) => x.id === id);
        if (gt) {
          return { key: s, label: `${gt.faction} (${gt.detachment || gt.player || 'GT'})`, faction: gt.faction, detachment: gt.detachment || '', source: 'gt', gt };
        }
      }
      if (s.startsWith('fac::')) {
        const f = s.slice(5);
        return { key: s, label: f, faction: f, detachment: 'Meta Archetype', source: 'fac' };
      }
      return { key: s || 'fac::Space Marines', label: 'Space Marines', faction: 'Space Marines', detachment: 'Gladius Task Force', source: 'fac' };
    }

    _copyTextSafe(text, toastMsg) {
      const fallback = () => {
        try {
          const ta = document.createElement('textarea');
          ta.value = String(text || '');
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
          if (toastMsg) this.onToast(toastMsg);
        } catch { /* ignore */ }
      };
      if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(String(text || '')).then(() => { if (toastMsg) this.onToast(toastMsg); }).catch(fallback);
      } else {
        fallback();
      }
    }

    _renderHobbyPlannerHTML(army) {
      const catMap = this._getCatalogMap();
      const plan = computeArmyHobbyPlan(army, catMap, this.CODEX);
      if (!plan.totalUnits) {
        return `
          <div class="bf-audit-panel bf-hobby-panel">
            <div class="bf-audit-head">
              <div>
                <strong>🛒 Owned vs Buy-List &amp; Battle-Ready (+10 VP) Hobby Planner</strong>
                <span class="bf-audit-sub">Add units to your army roster to track Owned Kits, remaining ThriftHammer Buy-List costs &amp; tournament paint readiness.</span>
              </div>
              <button type="button" class="btn btn-xs" data-bf-close-panel="hobby" aria-label="Close Hobby Planner">✕</button>
            </div>
          </div>
        `;
      }
      const P = (typeof window !== 'undefined' && window.W40K_PRICES) ? window.W40K_PRICES : null;
      const fmtUsd = (n) => (P && P.formatUsd ? P.formatUsd(n) : `$${(Number(n) || 0).toFixed(2)}`);
      const pct = plan.paint.pctUnits || 0;
      const r = 28;
      const circ = 2 * Math.PI * r;
      const dashOff = circ * (1 - pct / 100);

      return `
        <div class="bf-audit-panel bf-hobby-panel">
          <div class="bf-audit-head">
            <div>
              <strong>🛒 Owned vs Buy-List &amp; Battle-Ready (+10 VP) Hobby Planner</strong>
              <span class="bf-audit-sub">Check off kits you already own to track remaining ThriftHammer shopping cost &amp; tournament paint readiness.</span>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" id="btnBfHobbyMarkAllOwned" class="btn btn-xs">✅ All Owned</button>
              <button type="button" id="btnBfHobbyCopyList" class="btn btn-xs btn-primary">📋 Copy List</button>
              <button type="button" class="btn btn-xs" data-bf-close-panel="hobby" aria-label="Close Hobby Planner">✕</button>
            </div>
          </div>

          <div class="bf-hobby-top">
            <div class="bf-hobby-ring-box">
              <svg width="70" height="70" viewBox="0 0 70 70" role="img" aria-label="Battle Ready Painting Progress ${pct}%">
                <circle cx="35" cy="35" r="${r}" fill="none" stroke="var(--border)" stroke-width="6" />
                <circle cx="35" cy="35" r="${r}" fill="none" stroke="${plan.paint.allBattleReady ? 'var(--success)' : 'var(--primary)'}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${dashOff.toFixed(1)}" transform="rotate(-90 35 35)" />
                <text x="35" y="39" text-anchor="middle" font-size="14" font-weight="900" fill="var(--fg)" font-family="var(--font-mono)">${pct}%</text>
              </svg>
              <div>
                <strong style="font-size:12.5px;">🎨 ${plan.paint.allBattleReady ? '✅ +10 VP Battle Ready!' : 'Battle-Ready Queue'}</strong>
                <div class="co-note">${plan.paint.readyModels}/${plan.paint.totalModels} models ready · ${plan.paint.counts.unbuilt || 0} Unbuilt · ${plan.paint.counts.built || 0} Built · ${plan.paint.counts.primed || 0} Primed</div>
              </div>
            </div>

            <div class="co-kpi-row" style="flex:1;">
              <div class="co-kpi-card accent-blue">
                <div class="co-kpi-lbl">📦 Owned Kits</div>
                <div class="co-kpi-val">${plan.ownedCount} / ${plan.totalUnits}</div>
                <div class="co-kpi-sub">${plan.toBuyCount} unit${plan.toBuyCount === 1 ? '' : 's'} left (${plan.totalBoxesToBuy} box${plan.totalBoxesToBuy === 1 ? '' : 'es'})</div>
              </div>
              <div class="co-kpi-card accent-gold">
                <div class="co-kpi-lbl">💵 Remaining Buy Cost</div>
                <div class="co-kpi-val">${fmtUsd(plan.remainingBestUsd)}</div>
                <div class="co-kpi-sub">Total Army: ${fmtUsd(plan.totalBestUsd)}</div>
              </div>
              <div class="co-kpi-card accent-green">
                <div class="co-kpi-lbl">🏷️ Remaining Savings</div>
                <div class="co-kpi-val">${fmtUsd(plan.remainingSavingsUsd)}</div>
                <div class="co-kpi-sub">vs GW MSRP ${fmtUsd(plan.remainingMsrpUsd)}</div>
              </div>
            </div>
          </div>

          <div class="co-table-wrap">
            <table class="co-table">
              <thead>
                <tr>
                  <th>Owned</th>
                  <th>Unit</th>
                  <th>Paint Stage</th>
                  <th>Boxes</th>
                  <th>Est. Price</th>
                  <th>Shop</th>
                </tr>
              </thead>
              <tbody>
                ${plan.items.map((it) => `
                  <tr class="${it.owned ? '' : 'co-row-top'}">
                    <td>
                      <button type="button" class="btn btn-xs ${it.owned ? 'btn-primary' : ''}" data-bf-toggle-owned="${esc(it.entryId)}">
                        ${it.owned ? '✓ Owned' : '🛒 Buy'}
                      </button>
                    </td>
                    <td><strong>${it.models}× ${esc(it.name)}</strong></td>
                    <td>
                      <button type="button" class="btn btn-xs" data-bf-hobby-paint="${esc(it.entryId)}" title="Click to advance paint stage (Unbuilt → Built → Primed → Battle Ready)">
                        ${esc(it.paintStage.icon || '🎨')} ${esc(it.paintStage.label)}
                      </button>
                    </td>
                    <td class="mono">${it.boxes}</td>
                    <td class="mono">${it.bestUsd > 0 ? `${fmtUsd(it.bestUsd)}${it.pctOff ? ` <span class="co-note">(-${it.pctOff}%)</span>` : ''}` : '<span class="co-note">N/A</span>'}</td>
                    <td>${it.buyUrl && !it.owned ? `<a href="${esc(it.buyUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-xs">🔗 Deal</a>` : '<span class="co-note">—</span>'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    }

    _openArmyPosterModal(army, catMap, validation) {
      if (typeof document === 'undefined') return;
      const enhList = typeof this.getEnhancementCatalog === 'function' ? this.getEnhancementCatalog() : [];
      const facMeta = (this.DATA && this.DATA.FACTION_META && this.DATA.FACTION_META[army.faction]) || null;
      const accentColor = (facMeta && facMeta.color) || '#d4a33b';
      const shareBase = (typeof window !== 'undefined' && window.location && /^https?:/.test(window.location.href))
        ? window.location.href.split('?')[0].split('#')[0]
        : DEFAULT_PUBLIC_SHARE_URL;
      const payload = buildArmyPosterPayload(army, catMap, this.CODEX, enhList, validation, {
        accentColor,
        shareBaseUrl: shareBase,
        getSpriteUrl: (u) => (this.MODELS && typeof this.MODELS.getSpriteUrl === 'function')
          ? this.MODELS.getSpriteUrl(u.modelKey, u.customPhotoUrl, u.id)
          : null
      });

      let backdrop = document.getElementById('bfPosterPngModal');
      if (!backdrop) {
        backdrop = document.createElement('div');
        backdrop.id = 'bfPosterPngModal';
        backdrop.className = 'modal-backdrop';
        backdrop.setAttribute('role', 'dialog');
        backdrop.setAttribute('aria-modal', 'true');
        backdrop.innerHTML = `
          <div class="modal-panel" style="max-width:680px;width:96vw;">
            <div class="modal-header">
              <h3>🖼️ HD-2D Army Showcase Poster PNG (1080×1350)</h3>
              <button type="button" class="btn btn-sm" data-close-poster="1">✕ Close</button>
            </div>
            <div class="modal-body" style="text-align:center;">
              <canvas id="bfPosterPngCanvas" width="1080" height="1350" style="max-height:68vh;width:auto;max-width:100%;height:auto;border-radius:10px;border:1px solid var(--border);box-shadow:0 8px 28px rgba(0,0,0,0.45);"></canvas>
              <div style="margin-top:8px;font-size:12px;color:var(--muted);">1080×1350 Tournament Roster Card with HD-2D Unit Sprites, Role Bar &amp; Scannable Offline QR — rendered 100% locally.</div>
            </div>
            <div class="modal-footer" style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;">
              <button type="button" class="btn btn-sm" id="btnBfPosterCopy">📋 Copy PNG</button>
              <button type="button" class="btn btn-sm" id="btnBfPosterShare" hidden>📱 Share</button>
              <button type="button" class="btn btn-sm btn-primary" id="btnBfPosterDownload">📥 Download PNG</button>
            </div>
          </div>
        `;
        backdrop.addEventListener('click', (ev) => {
          if (ev.target === backdrop || ev.target.closest('[data-close-poster]')) {
            backdrop.classList.remove('open');
          }
        });
        document.addEventListener('keydown', (ev) => {
          if (ev.key === 'Escape' && backdrop.classList.contains('open')) {
            backdrop.classList.remove('open');
          }
        });
        document.body.appendChild(backdrop);
      }
      backdrop.classList.add('open');
      const canvas = backdrop.querySelector('#bfPosterPngCanvas');
      const btnDl = backdrop.querySelector('#btnBfPosterDownload');
      const btnCopy = backdrop.querySelector('#btnBfPosterCopy');
      const btnShare = backdrop.querySelector('#btnBfPosterShare');
      if (btnDl) btnDl.disabled = true;
      if (btnCopy) btnCopy.disabled = true;

      renderArmyPosterCanvas(payload, canvas).then(() => {
        if (btnDl) btnDl.disabled = false;
        if (btnCopy) btnCopy.disabled = false;
        const fileName = `w40k-army-poster-${slugifyFilename(payload.armyName || payload.faction)}.png`;
        const toBlobAsync = () => new Promise((res) => canvas.toBlob((b) => res(b), 'image/png'));
        if (btnDl) {
          btnDl.onclick = () => {
            const a = document.createElement('a');
            a.href = canvas.toDataURL('image/png');
            a.download = fileName;
            a.click();
            this.onToast(`📥 Downloaded ${fileName}!`);
          };
        }
        if (btnCopy) {
          btnCopy.onclick = async () => {
            try {
              const blob = await toBlobAsync();
              if (blob && navigator.clipboard && typeof navigator.clipboard.write === 'function' && typeof window.ClipboardItem === 'function') {
                await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
                this.onToast('📋 Copied HD-2D Army Showcase Poster PNG to clipboard!');
              } else if (btnDl) {
                btnDl.click();
              }
            } catch {
              if (btnDl) btnDl.click();
            }
          };
        }
        if (btnShare) {
          const canShareFiles = Boolean(navigator.share && navigator.canShare);
          btnShare.hidden = !canShareFiles;
          if (canShareFiles) {
            btnShare.onclick = async () => {
              try {
                const blob = await toBlobAsync();
                const file = new File([blob], fileName, { type: 'image/png' });
                if (navigator.canShare({ files: [file] })) {
                  await navigator.share({ title: payload.armyName, text: `${payload.armyName} (${payload.totalPts}/${payload.limit} pts)`, files: [file] });
                } else if (btnDl) {
                  btnDl.click();
                }
              } catch { /* cancelled */ }
            };
          }
        }
      });
    }

    _getTeamSlotCombatItems(meta) {
      if (!meta) return [];
      const cacheKey = meta.source === 'saved' && meta.army
        ? `saved::${meta.army.id}::${(meta.army.entries || []).map((e) => `${e.unitId}:${e.models}:${e.enhancementId || ''}:${JSON.stringify(e.wargearChoices || {})}`).join('|')}`
        : meta.key;
      if (this._teamItemCache.has(cacheKey)) return this._teamItemCache.get(cacheKey);
      let items = [];
      if (meta.source === 'saved' && meta.army) {
        items = this._buildConfiguredCombatItems(meta.army).slice(0, 6);
      } else if (meta.source === 'gt' && meta.gt && meta.gt.text) {
        const parsed = parseArmyFromText(meta.gt.text, this.getCatalog() || [], this.CODEX, { faction: meta.gt.faction, detachmentHint: meta.gt.detachment });
        const ar = parsed && ((parsed.armies && parsed.armies[0]) || parsed.army);
        if (ar && ar.entries && ar.entries.length) {
          items = this._buildConfiguredCombatItems(ar).slice(0, 6);
        }
      } else {
        // Synthesize compact flagship archetype from faction catalog
        const facUnits = (this.getCatalog() || []).filter((u) => u.faction === meta.faction && !u.isLegends && Number(u.pts) > 50 && Number(u.pts) <= 450);
        items = facUnits.slice(0, 4).map((u) => ({ unit: u, pts: Number(u.pts) || 150, options: {} }));
      }
      this._teamItemCache.set(cacheKey, items);
      return items;
    }

    _computeTeamPairingModel() {
      this._ensureTeamPairSlots();
      const sz = this.teamPairState.size === 8 ? 8 : 5;
      const mySpecs = this.teamPairState.mySlots.slice(0, sz).map((k) => {
        const m = this._resolveTeamSlotMeta(k);
        return { ...m, items: this._getTeamSlotCombatItems(m) };
      });
      const oppSpecs = this.teamPairState.oppSlots.slice(0, sz).map((k) => {
        const m = this._resolveTeamSlotMeta(k);
        return { ...m, items: this._getTeamSlotCombatItems(m) };
      });
      const ENG = typeof window !== 'undefined' ? window.W40K_ENGINE : null;
      const META = typeof window !== 'undefined' ? window.W40K_META_STATS : null;
      const baseScores = [];
      const scores = [];
      for (let r = 0; r < sz; r++) {
        const bRow = [];
        const sRow = [];
        for (let c = 0; c < sz; c++) {
          const est = estimateWtcMatchupScore(mySpecs[r], oppSpecs[c], { engine: ENG, metaStats: META });
          bRow.push(est);
          const ovKey = `${r}-${c}`;
          const ov = this.teamPairState.overrides && this.teamPairState.overrides[ovKey];
          sRow.push(ov != null ? Math.max(0, Math.min(20, Math.round(Number(ov)))) : est);
        }
        baseScores.push(bRow);
        scores.push(sRow);
      }
      const locked = (this.teamPairState.locked || []).filter((p) => p.myIdx >= 0 && p.myIdx < sz && p.oppIdx >= 0 && p.oppIdx < sz);
      const solved = solveTeamPairingMatrix(scores, locked);
      return { sz, mySpecs, oppSpecs, baseScores, scores, locked, solved };
    }

    _renderTeamPairingHTML() {
      const ctx = this._computeTeamPairingModel();
      const { sz, mySpecs, oppSpecs, baseScores, scores, locked, solved } = ctx;
      const optSet = new Set(solved.optimalPairs.map((p) => `${p.myIdx}-${p.oppIdx}`));
      const lockSet = new Set(locked.map((p) => `${p.myIdx}-${p.oppIdx}`));
      const saved = (this.armies || []).filter((a) => a && a.id && a.entries && a.entries.length);
      const gts = this._getTeamGtLists().slice(0, 60);
      const facs = this._getAllFactions();
      const renderSlotOpts = (selectedKey) => `
        ${saved.length ? `<optgroup label="🛡️ Saved Battle Forge Armies">${saved.map((a) => `<option value="saved::${esc(a.id)}" ${selectedKey === `saved::${a.id}` ? 'selected' : ''}>${esc(a.name)} (${esc(a.faction)})</option>`).join('')}</optgroup>` : ''}
        ${gts.length ? `<optgroup label="🏆 Top-Finish GT Lists (${gts.length})">${gts.map((g) => `<option value="gt::${esc(g.id)}" ${selectedKey === `gt::${g.id}` ? 'selected' : ''}>${g.ranking ? `#${g.ranking} ` : ''}${esc(g.faction)} — ${esc(g.detachment || 'GT')} (${esc(g.player || 'GT')})</option>`).join('')}</optgroup>` : ''}
        <optgroup label="⚔️ 29 Faction Archetypes">${facs.map((f) => `<option value="fac::${esc(f)}" ${selectedKey === `fac::${f}` ? 'selected' : ''}>${esc(f)} (Archetype)</option>`).join('')}</optgroup>
      `;
      const lockedOppSet = new Set(locked.map((p) => p.oppIdx));
      let focusOpp = Math.max(0, Math.min(sz - 1, this.teamPairState.focusOppIdx || 0));
      if (lockedOppSet.has(focusOpp)) {
        const firstOpen = oppSpecs.findIndex((_, oi) => !lockedOppSet.has(oi));
        if (firstOpen >= 0) focusOpp = firstOpen;
      }
      const bestDef = solved.bestDefender;
      const atkPicks = (solved.attackerPicksByOpp && solved.attackerPicksByOpp[focusOpp]) || [];
      const wtcCls = (v) => (v >= 14 ? 'tp-crush' : (v >= 12 ? 'tp-fav' : (v >= 9 ? 'tp-even' : (v >= 6 ? 'tp-tough' : 'tp-avoid'))));
      const truncSub = (s, max) => {
        const str = String(s || '').trim();
        return str.length > max ? `${str.slice(0, max - 1).trimEnd()}…` : str;
      };
      const shortLbl = (sp) => truncSub(sp.faction || sp.label || 'Army', 14);

      return `
        <div class="bf-audit-panel bf-teampair-panel">
          <div class="bf-audit-head">
            <div>
              <strong>🤝 WTC Team Event Pairing Matrix (${sz}v${sz} · Exact Optimal Assignment)</strong>
              <span class="bf-audit-sub">Auto-scored on the WTC 0–20 scale from live combat efficiency &amp; GT meta win-rates. Adjust any cell (−/+) from scrims or 🔒 Lock tables to re-optimize!</span>
            </div>
            <div style="display:flex;gap:5px;flex-wrap:wrap;align-items:center;">
              <button type="button" class="preset-pill ${sz === 5 ? 'active-pill' : ''}" data-tp-size="5">5v5 (100)</button>
              <button type="button" class="preset-pill ${sz === 8 ? 'active-pill' : ''}" data-tp-size="8">8v8 WTC (160)</button>
              <button type="button" id="btnTpAutoFill" class="btn btn-xs btn-primary">⚡ Auto-Fill</button>
              <button type="button" id="btnTpResetLocks" class="btn btn-xs">↺ Reset</button>
              <button type="button" id="btnTpCopyMd" class="btn btn-xs">📋 Copy</button>
              <button type="button" class="btn btn-xs" data-bf-close-panel="teampair">✕ Close</button>
            </div>
          </div>

          <div class="bf-audit-kpis">
            <div class="ff-kpi">
              <span class="ff-kpi-lbl">Optimal Expected Team Score</span>
              <strong class="ff-kpi-val" style="color:${solved.totalScore >= solved.winThreshold ? 'var(--success)' : (solved.totalScore >= solved.drawThreshold ? 'var(--primary)' : 'var(--danger)')};">${solved.totalScore} <small>/ ${solved.maxScore} WTC</small></strong>
              <span class="ff-kpi-sub">${esc(solved.verdict)} (Win ≥ ${solved.winThreshold})</span>
            </div>
            <div class="ff-kpi">
              <span class="ff-kpi-lbl">🛡️ Best Round-1 Defender</span>
              ${bestDef ? `<strong class="ff-kpi-val" style="font-size:14.5px;color:var(--info);">P${bestDef.myIdx + 1}: ${esc(mySpecs[bestDef.myIdx].faction)}</strong><span class="ff-kpi-sub">Floor ${bestDef.floor2.toFixed(1)} · ${bestDef.avoids} avoid${bestDef.avoids === 1 ? '' : 's'} · Avg ${bestDef.avg.toFixed(1)}</span>` : `<strong class="ff-kpi-val">All Locked</strong><span class="ff-kpi-sub">${locked.length}/${sz} tables paired</span>`}
            </div>
            <div class="ff-kpi">
              <span class="ff-kpi-lbl">⚔️ Top Attackers vs Enemy Defender</span>
              <div style="margin:2px 0;">
                <select id="selTpOppDefender" class="ff-select" style="font-size:11px;padding:2px 6px;width:100%;" aria-label="Select Opponent Defender">
                  ${oppSpecs.map((op, oi) => `<option value="${oi}" ${oi === focusOpp ? 'selected' : ''}>vs E${oi + 1}: ${esc(op.faction)}</option>`).join('')}
                </select>
              </div>
              <span class="ff-kpi-sub">${atkPicks.length ? atkPicks.slice(0, 2).map((a) => `P${a.myIdx + 1} ${esc(shortLbl(mySpecs[a.myIdx]))} (${a.score})`).join(' · ') : 'Table already locked'}</span>
            </div>
            <div class="ff-kpi">
              <span class="ff-kpi-lbl">Locked Tables / Progress</span>
              <strong class="ff-kpi-val">${locked.length} <small>/ ${sz} Locked</small></strong>
              <span class="ff-kpi-sub">★ Gold cells = globally optimal tables</span>
            </div>
          </div>

          <details class="w40k-drawer" style="margin:6px 0;">
            <summary><span>📝 Configure ${sz}v${sz} Team Lineups (My Team vs Opponent Team)</span><span class="w40k-drawer-meta">Pick saved armies or GT lists ▾</span></summary>
            <div class="tp-lineup-grid">
              <div>
                <div class="sb-mini-lbl" style="margin-bottom:4px;">🔵 YOUR TEAM (${sz} Players)</div>
                ${mySpecs.map((sp, i) => `
                  <label class="tp-slot-row">
                    <span>P${i + 1}</span>
                    <select class="ff-select" data-tp-slot-side="my" data-tp-slot-idx="${i}" aria-label="My Team Player ${i + 1}">
                      ${renderSlotOpts(sp.key)}
                    </select>
                  </label>
                `).join('')}
              </div>
              <div>
                <div class="sb-mini-lbl" style="margin-bottom:4px;">🔴 OPPONENT TEAM (${sz} Players)</div>
                ${oppSpecs.map((sp, i) => `
                  <label class="tp-slot-row">
                    <span>E${i + 1}</span>
                    <select class="ff-select" data-tp-slot-side="opp" data-tp-slot-idx="${i}" aria-label="Opponent Player ${i + 1}">
                      ${renderSlotOpts(sp.key)}
                    </select>
                  </label>
                `).join('')}
              </div>
            </div>
          </details>

          <div class="bf-hm-mob-hint">← Swipe grid sideways · ★ Optimal Table · Tap −/+ to adjust scrim score · 🔒 to lock table →</div>
          <div class="bench-table-wrap bf-hm-scroll-wrap">
            <table class="bench-table tp-matrix-table">
              <thead>
                <tr>
                  <th>Your Team ↓ vs Enemy →</th>
                  ${oppSpecs.map((op, c) => `<th>E${c + 1} ${esc(shortLbl(op))}<div class="bench-sub">${esc(truncSub(op.detachment, 14))}</div></th>`).join('')}
                  <th>Avg</th>
                </tr>
              </thead>
              <tbody>
                ${mySpecs.map((mp, r) => {
                  const rowAvg = scores[r].reduce((a, b) => a + b, 0) / sz;
                  return `
                    <tr>
                      <td><strong>P${r + 1} ${esc(shortLbl(mp))}</strong><div class="bench-sub">${esc(truncSub(mp.detachment, 16))}</div></td>
                      ${oppSpecs.map((op, c) => {
                        const val = scores[r][c];
                        const key = `${r}-${c}`;
                        const isOpt = optSet.has(key);
                        const isLocked = lockSet.has(key);
                        const isOv = this.teamPairState.overrides && this.teamPairState.overrides[key] != null;
                        return `
                          <td class="tp-cell ${wtcCls(val)} ${isOpt ? 'is-opt' : ''} ${isLocked ? 'is-locked' : ''}">
                            <div class="tp-cell-top">
                              <span class="tp-score">${val}${isOv ? '*' : ''}${isOpt ? ' ★' : ''}</span>
                              <button type="button" class="tp-mini-btn" data-tp-lock="1" data-tp-r="${r}" data-tp-c="${c}" title="${isLocked ? 'Unlock table' : 'Lock this pairing as a confirmed table'}">${isLocked ? '🔒' : '○'}</button>
                            </div>
                            <div class="tp-cell-adj">
                              <button type="button" class="tp-mini-btn" data-tp-adj="-1" data-tp-r="${r}" data-tp-c="${c}" data-tp-base="${baseScores[r][c]}" aria-label="Decrease score">−</button>
                              <button type="button" class="tp-mini-btn" data-tp-adj="1" data-tp-r="${r}" data-tp-c="${c}" data-tp-base="${baseScores[r][c]}" aria-label="Increase score">+</button>
                            </div>
                          </td>
                        `;
                      }).join('')}
                      <td class="mono"><strong>${rowAvg.toFixed(1)}</strong></td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>

          <div class="tp-opt-strip">
            <span class="sb-mini-lbl">🏆 Optimal ${sz}-Table Pairing Plan:</span>
            <div class="tp-opt-pills">
              ${solved.optimalPairs.map((p, i) => `
                <span class="tp-opt-pill ${wtcCls(p.score)}">
                  T${i + 1}: <b>P${p.myIdx + 1} ${esc(shortLbl(mySpecs[p.myIdx]))}</b> vs E${p.oppIdx + 1} ${esc(shortLbl(oppSpecs[p.oppIdx]))} · <strong>${p.score}</strong>${lockSet.has(`${p.myIdx}-${p.oppIdx}`) ? ' 🔒' : ''}
                </span>
              `).join('')}
            </div>
          </div>
        </div>
      `;
    }
  }

  /**
   * Pure WTC 0–20 Matchup Estimator combining Battle Forge combat lethality efficiency + GT Meta Win-Rates.
   */
  function estimateWtcMatchupScore(mySpec, oppSpec, opts) {
    const o = opts || {};
    const ENG = o.engine || (typeof window !== 'undefined' ? window.W40K_ENGINE : null);
    const META = o.metaStats || (typeof window !== 'undefined' ? window.W40K_META_STATS : null);
    let score = 10.0;

    // 1. Live GT Meta Win-Rate baseline signal
    const getWr = (fac) => {
      if (!META || !Array.isArray(META.FACTIONS)) return 50;
      const row = META.FACTIONS.find((x) => x && x.faction === fac);
      return row && Number.isFinite(Number(row.winRate)) ? Number(row.winRate) : 50;
    };
    const wrDiff = getWr(mySpec && mySpec.faction) - getWr(oppSpec && oppSpec.faction);
    score += Math.max(-3.0, Math.min(3.0, wrDiff * 0.25));

    // 2. Real Combat Matchup Lethality Efficiency (both directions: My->Opp vs Opp->My)
    const myItems = Array.isArray(mySpec && mySpec.items) ? mySpec.items : [];
    const oppItems = Array.isArray(oppSpec && oppSpec.items) ? oppSpec.items : [];
    if (ENG && ENG.computeArmyMatchupMatrix && myItems.length && oppItems.length) {
      const mFwd = ENG.computeArmyMatchupMatrix(myItems, oppItems, 'both');
      const mRev = ENG.computeArmyMatchupMatrix(oppItems, myItems, 'both');
      const avgEff = (mat) => {
        if (!mat || !Array.isArray(mat.cells) || !mat.cells.length) return 0.5;
        let sum = 0, cnt = 0;
        for (const row of mat.cells) {
          let best = 0;
          for (const cell of row) best = Math.max(best, Number(cell && cell.efficiency) || 0);
          sum += best;
          cnt++;
        }
        return cnt > 0 ? sum / cnt : 0.5;
      };
      const effDiff = avgEff(mFwd) - avgEff(mRev);
      score += Math.max(-5.5, Math.min(5.5, effDiff * 6.0));
    }

    // Exact mirror matchup defaults right around 10
    if (mySpec && oppSpec && mySpec.key && mySpec.key === oppSpec.key) score = 10;
    return Math.max(0, Math.min(20, Math.round(score)));
  }

  /**
   * Exact Globally Optimal Team Pairing Solver (Bitmask DP for N <= 8) + Round-1 Defender & Attacker Recommender.
   */
  function solveTeamPairingMatrix(scores, lockedPairs) {
    const n = Array.isArray(scores) ? scores.length : 0;
    if (!n) return { totalScore: 0, maxScore: 0, winThreshold: 0, drawThreshold: 0, verdict: 'Empty', optimalPairs: [], bestDefender: null, attackerPicksByOpp: {} };
    const locks = Array.isArray(lockedPairs) ? lockedPairs : [];
    const usedR = new Set();
    const usedC = new Set();
    const fixed = [];
    for (const lp of locks) {
      if (lp && Number.isInteger(lp.myIdx) && Number.isInteger(lp.oppIdx) && lp.myIdx >= 0 && lp.myIdx < n && lp.oppIdx >= 0 && lp.oppIdx < n && !usedR.has(lp.myIdx) && !usedC.has(lp.oppIdx)) {
        usedR.add(lp.myIdx);
        usedC.add(lp.oppIdx);
        fixed.push({ myIdx: lp.myIdx, oppIdx: lp.oppIdx, score: Number(scores[lp.myIdx][lp.oppIdx]) || 0 });
      }
    }
    const freeRows = [];
    const freeCols = [];
    for (let i = 0; i < n; i++) {
      if (!usedR.has(i)) freeRows.push(i);
      if (!usedC.has(i)) freeCols.push(i);
    }

    const k = freeRows.length;
    const assignedFree = [];
    if (k > 0) {
      const totalMasks = 1 << k;
      const dp = new Float64Array(totalMasks).fill(-1e9);
      const parentCol = new Int8Array(totalMasks).fill(-1);
      dp[0] = 0;
      for (let mask = 0; mask < totalMasks; mask++) {
        if (dp[mask] < -1e8) continue;
        // Count set bits = current freeRow index
        let rowPos = 0;
        let tmp = mask;
        while (tmp) { rowPos += tmp & 1; tmp >>= 1; }
        if (rowPos >= k) continue;
        const r = freeRows[rowPos];
        for (let ci = 0; ci < k; ci++) {
          if (mask & (1 << ci)) continue;
          const nextMask = mask | (1 << ci);
          const cand = dp[mask] + (Number(scores[r][freeCols[ci]]) || 0);
          if (cand > dp[nextMask]) {
            dp[nextMask] = cand;
            parentCol[nextMask] = ci;
          }
        }
      }
      // Reconstruct optimal assignment
      let curMask = totalMasks - 1;
      for (let rowPos = k - 1; rowPos >= 0; rowPos--) {
        const ci = parentCol[curMask];
        if (ci >= 0) {
          const r = freeRows[rowPos];
          const c = freeCols[ci];
          assignedFree.unshift({ myIdx: r, oppIdx: c, score: Number(scores[r][c]) || 0 });
          curMask ^= (1 << ci);
        }
      }
    }

    const optimalPairs = [...fixed, ...assignedFree].sort((a, b) => a.myIdx - b.myIdx);
    const totalScore = optimalPairs.reduce((s, p) => s + p.score, 0);
    const maxScore = n * 20;
    const winThreshold = n === 8 ? 86 : Math.ceil(n * 10 + n);
    const drawThreshold = n === 8 ? 75 : Math.floor(n * 10 - n);
    const verdict = totalScore >= winThreshold ? 'Strong Team Win' : (totalScore >= drawThreshold ? 'Close Match / Draw Zone' : 'Uphill — Play Tight');

    // Best Round-1 Defender among remaining unpaired friendly lists (highest worst-2 floor, fewest < 8 avoids)
    let bestDefender = null;
    if (freeRows.length && freeCols.length) {
      const cands = freeRows.map((r) => {
        const vals = freeCols.map((c) => Number(scores[r][c]) || 0).sort((a, b) => a - b);
        const floor2 = vals.length >= 2 ? (vals[0] + vals[1]) / 2 : vals[0];
        const avoids = vals.filter((v) => v < 8).length;
        const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
        return { myIdx: r, floor2, avoids, avg, minScore: vals[0] };
      });
      cands.sort((a, b) => (a.avoids - b.avoids) || (b.floor2 - a.floor2) || (b.avg - a.avg));
      bestDefender = cands[0];
    }

    // Best Attackers into each unpaired enemy Defender
    const attackerPicksByOpp = {};
    for (const c of freeCols) {
      attackerPicksByOpp[c] = freeRows
        .map((r) => ({ myIdx: r, score: Number(scores[r][c]) || 0 }))
        .sort((a, b) => b.score - a.score);
    }

    return { totalScore, maxScore, winThreshold, drawThreshold, verdict, optimalPairs, bestDefender, attackerPicksByOpp };
  }

  function formatTeamPairingMarkdown(mySpecs, oppSpecs, scores, solved, locked) {
    const n = mySpecs.length;
    const lockSet = new Set((locked || []).map((p) => `${p.myIdx}-${p.oppIdx}`));
    const lines = [
      `## WTC ${n}v${n} Team Pairing Matrix — Optimal Total: ${solved.totalScore}/${solved.maxScore} (${solved.verdict})`,
      solved.bestDefender ? `Recommended Defender: P${solved.bestDefender.myIdx + 1} ${mySpecs[solved.bestDefender.myIdx].faction} (Floor ${solved.bestDefender.floor2.toFixed(1)}, ${solved.bestDefender.avoids} avoids)` : '',
      '',
      '### Optimal Tables:',
      ...solved.optimalPairs.map((p, i) => `- Table ${i + 1}: P${p.myIdx + 1} ${mySpecs[p.myIdx].faction} vs E${p.oppIdx + 1} ${oppSpecs[p.oppIdx].faction} → **${p.score}**${lockSet.has(`${p.myIdx}-${p.oppIdx}`) ? ' [LOCKED]' : ''}`)
    ].filter((x) => x !== null && x !== undefined);
    return lines.join('\n');
  }

  /**
   * Offline Competitive List-Tuning & Codex Swap Advisor (v5.6.0):
   * Audits Character Tax %, Infiltrator/Scout Turn-1 Jail screening, Action/Scoring OC, and Anti-Tank gaps,
   * then pairs concrete Codex swap-in recommendations (with exact net points delta & ThriftHammer cost).
   */
  function computeSmartListTuningAdvisor(army, audit, validation, catalog, codex, prices) {
    if (!army || !Array.isArray(army.entries) || !army.entries.length) {
      return { charPtsPct: 0, screenCount: 0, diagnostics: [], swaps: [] };
    }
    const catMap = new Map((catalog || []).map((u) => [u.id, u]));
    const selectedDets = getSelectedDetachments(army, codex);
    const copyIdxMap = buildEntryCopyIndexMap(army, catMap);
    const totalPts = Math.max(1, (validation && validation.totalPts) || (audit && audit.totalPts) || 1);
    const limit = (validation && validation.limit) || 2000;
    const remPts = Math.max(0, limit - totalPts);

    let charPts = 0;
    let screenCount = 0;
    const ownedCounts = {};
    const entryMeta = [];
    const isForwardScreener = (u) => {
      if (!u) return false;
      const kws = (u.keywords || []).map((k) => String(k).toUpperCase());
      if (kws.includes('TRANSPORT') || kws.includes('DEDICATED TRANSPORT')) return false;
      const coreList = Array.isArray(u.coreAbilities) ? u.coreAbilities.map((c) => String(c).toLowerCase()) : [];
      if (coreList.some((c) => /\binfiltrators?\b|\bscouts\b/.test(c))) return true;
      if (kws.includes('INFILTRATORS') || kws.includes('SCOUTS')) return true;
      return (u.abilities || []).some((a) => {
        const nm = String(a && a.name || '').trim().toLowerCase();
        return /^infiltrators?\b|^scouts\s+\d/.test(nm);
      });
    };

    for (const e of army.entries) {
      const u = catMap.get(e.unitId);
      if (!u) continue;
      ownedCounts[u.id] = (ownedCounts[u.id] || 0) + 1;
      const pts = computeEntryPoints(e, u, codex, selectedDets, { copyIndex: copyIdxMap.get(e.entryId) || 1, armyFaction: army.faction });
      const role = classifyUnitRole(u);
      if (role === 'character') charPts += pts;
      if (isForwardScreener(u)) screenCount++;
      entryMeta.push({ entry: e, unit: u, pts, role });
    }

    const summedPts = entryMeta.reduce((s, x) => s + x.pts, 0);
    const denomPts = summedPts > 0 ? summedPts : totalPts;
    const charPtsPct = denomPts > 0 ? Math.min(100, Math.round((charPts / denomPts) * 100)) : 0;
    const actionMonkeys = (audit && audit.actionMonkeyUnits) || 0;
    const totalOC = (audit && audit.totalOC) || 0;
    const antiTankUnits = (audit && audit.antiTankUnitCount) || 0;
    const isKnightOrTitan = army.faction === 'Imperial Knights' || army.faction === 'Chaos Knights' || army.faction === 'Adeptus Titanicus';

    const diagnostics = [];
    if (!isKnightOrTitan && charPtsPct > 30) {
      diagnostics.push({ severity: 'high', icon: '👑', label: 'Character Tax High', detail: `${charPtsPct}% in Characters (aim ≤25% for more board presence)` });
    } else {
      diagnostics.push({ severity: 'ok', icon: '👑', label: 'Character Ratio', detail: `${charPtsPct}% in ${isKnightOrTitan ? 'Character Knights (standard)' : 'HQ Characters (healthy)'}` });
    }
    if (screenCount === 0) {
      diagnostics.push({ severity: 'high', icon: '🛡️', label: 'No T1 Screen', detail: '0 Infiltrators/Scouts — vulnerable to Turn-1 Jail rush' });
    } else {
      diagnostics.push({ severity: 'ok', icon: '🛡️', label: 'Forward Screen', detail: `${screenCount} Infiltrator/Scout unit${screenCount === 1 ? '' : 's'} ready` });
    }
    const ocTarget = Math.round((limit / 2000) * 30);
    if (actionMonkeys < 2 || totalOC < ocTarget) {
      diagnostics.push({ severity: 'med', icon: '🚩', label: 'Mission Play Thin', detail: `${actionMonkeys} cheap scorer${actionMonkeys === 1 ? '' : 's'} · ${totalOC} OC (aim ≥${ocTarget} OC)` });
    } else {
      diagnostics.push({ severity: 'ok', icon: '🚩', label: 'Scoring Depth', detail: `${actionMonkeys} cheap scorers · ${totalOC} total OC` });
    }

    // Find Codex candidates from the army's own faction (+ shared Space Marines for SM Chapters; non-Legends, Matched-Play legal, not at max copy cap)
    const detNamesLower = selectedDets.map((d) => String(d.name || '').toLowerCase()).join(' ');
    const detAlliedRules = getActiveAlliedRules(selectedDets);
    const facPool = (catalog || []).filter((u) => {
      if (!u || u.isLegends) return false;
      const inFac = u.faction === army.faction || (SM_CHAPTERS.has(army.faction) && u.faction === 'Space Marines');
      if (!inFac) return false;
      if (getUnitDetachmentIssue(u, army.faction, selectedDets, detAlliedRules)) return false;
      const kws = (u.keywords || []).map((k) => String(k).toUpperCase());
      // Avoid detachment-locked sub-faction units (Summoned Daemons / Ynnari / Black Templars Psykers) unless matching detachment is active
      if (kws.includes('SUMMONED') && !/tallyband|daemonkin|carnival|changehost|scintillating/i.test(detNamesLower)) return false;
      if (kws.includes('YNNARI') && !/ynnead|ynnari/i.test(detNamesLower)) return false;
      if (army.faction === 'Black Templars' && kws.includes('PSYKER')) return false;
      const cap = getUnitMaxCopies(u, army, codex, catMap, selectedDets).max;
      return (ownedCounts[u.id] || 0) < cap;
    });

    // Pick best trim candidate if remaining budget is tight (< 120 pts)
    const trimCandidates = entryMeta
      .filter((x) => !x.entry.isWarlord)
      .sort((a, b) => ((b.role === 'character' && charPtsPct > 30 ? 200 : 0) + b.pts) - ((a.role === 'character' && charPtsPct > 30 ? 200 : 0) + a.pts));
    const pickDrop = (addPts) => {
      if (addPts <= remPts) return null;
      const need = addPts - remPts;
      return trimCandidates.find((x) => x.pts >= need) || trimCandidates[0] || null;
    };

    const swaps = [];
    const usedAddIds = new Set();
    const pushSwap = (u, gapTag, reason) => {
      if (!u || usedAddIds.has(u.id)) return;
      usedAddIds.add(u.id);
      const tiers = getCostTiersForUnit(codex, u);
      const addM = tiers[0] ? tiers[0].models : (u.models || 1);
      const addPts = tiers[0] ? tiers[0].pts : (Number(u.pts) || 100);
      const drop = pickDrop(addPts);
      const pi = prices && prices.getUnitPrice ? prices.getUnitPrice(u, addM) : null;
      swaps.push({
        gapTag,
        reason,
        addUnit: { ...u, models: addM },
        addPts,
        dropEntry: drop ? drop.entry : null,
        dropName: drop ? drop.unit.name : '',
        dropPts: drop ? drop.pts : 0,
        netDelta: drop ? (addPts - drop.pts) : addPts,
        priceUsd: pi ? pi.totalPrice : null,
        priceUrl: pi ? pi.url : null
      });
    };

    // Gap 1: Zero Infiltrator / Scout Screen -> recommend best cheap non-Character Codex screen unit!
    if (screenCount === 0) {
      const screeners = facPool
        .filter((u) => isForwardScreener(u))
        .sort((a, b) => {
          const ca = classifyUnitRole(a) === 'character' ? 1 : 0;
          const cb = classifyUnitRole(b) === 'character' ? 1 : 0;
          if (ca !== cb) return ca - cb;
          return (Number(a.pts) || 999) - (Number(b.pts) || 999);
        });
      if (screeners[0]) {
        pushSwap(screeners[0], 'T1 Screen', `Forward-deploys with Infiltrators/Scouts to block Turn-1 rush & hold mid-board early`);
      }
    }

    // Gap 2: Thin Mission / Action Play -> recommend highest OC-per-point cheap unit (<=125 pts)!
    if (actionMonkeys < 2 || totalOC < ocTarget) {
      const scorers = facPool
        .filter((u) => !usedAddIds.has(u.id) && (Number(u.pts) || 999) <= 125 && ((Number(u.stats && u.stats.OC) || 0) * (u.models || 1)) >= 5)
        .sort((a, b) => (((Number(b.stats && b.stats.OC) || 1) * (b.models || 1)) / Math.max(20, Number(b.pts) || 100)) - (((Number(a.stats && a.stats.OC) || 1) * (a.models || 1)) / Math.max(20, Number(a.pts) || 100)));
      if (scorers[0]) {
        const ocTot = (Number(scorers[0].stats && scorers[0].stats.OC) || 1) * (scorers[0].models || 1);
        pushSwap(scorers[0], 'Scoring OC', `Adds ${ocTot} OC cheap mission-play & secondary action utility`);
      }
    }

    // Gap 3: Thin Anti-Tank (< 2 dedicated T12 threats) -> recommend top real S10+/Melta armor-breaker (no transports, no One-Shot-only missiles)!
    if (antiTankUnits < 2) {
      const meanDiceVal = (raw) => {
        if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
        const s = String(raw || '1').trim().toUpperCase();
        if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
        const m = s.match(/^(\d*)D(\d+)([+-]\d+)?$/);
        if (m) {
          const n = m[1] ? Number(m[1]) : 1;
          const sides = Number(m[2]) || 6;
          const bonus = m[3] ? Number(m[3]) : 0;
          return n * ((sides + 1) / 2) + bonus;
        }
        return 1;
      };
      const isOneShotWep = (w) => (w.abilities || []).some((ab) => /one\s*shot/i.test(typeof ab === 'string' ? ab : String(ab && ab.id || '')));
      const hasAntiArmorTag = (w) => (w.abilities || []).some((ab) => /melta|anti-vehicle|anti-monster/i.test(typeof ab === 'string' ? ab : String(ab && ab.id || '')));
      const atScore = (u) => {
        if (classifyUnitRole(u) === 'transport') return 0;
        const kws = (u.keywords || []).map((k) => String(k).toUpperCase());
        if (kws.includes('DEDICATED TRANSPORT')) return 0;
        return (u.weapons || []).reduce((sum, w) => {
          if (!w || w.active === false || isOneShotWep(w)) return sum;
          const s = Number(w.S) || 0;
          const ap = Math.abs(Number(w.AP) || 0);
          const isHeavyAt = s >= 10 || (s >= 9 && ap >= 2 && hasAntiArmorTag(w));
          if (!isHeavyAt) return sum;
          const cnt = Math.max(1, Number(w.count) || 1);
          const a = meanDiceVal(w.A);
          const d = meanDiceVal(w.D);
          if (d < 1.8) return sum;
          return sum + cnt * a * d * (1 + Math.min(4, ap) * 0.25) * (s >= 12 ? 1.35 : 1.0);
        }, 0);
      };
      const atUnits = facPool
        .filter((u) => !usedAddIds.has(u.id) && atScore(u) >= 8 && (Number(u.pts) || 999) <= 320)
        .sort((a, b) => (atScore(b) / Math.max(80, Number(b.pts) || 180)) - (atScore(a) / Math.max(80, Number(a.pts) || 180)));
      if (atUnits[0]) {
        pushSwap(atUnits[0], 'Anti-Tank', `Dedicated high-Strength armor breaker to crack T12 2+ Knights & heavy vehicles`);
      }
    }

    return { charPtsPct, screenCount, diagnostics, swaps: swaps.slice(0, 3) };
  }

  // =========================================================================
  // v6.0.0 BATTLE FORGE HD-2D ARMY SHOWCASE POSTER PNG (1080×1350)
  // =========================================================================
  function buildArmyPosterPayload(army, catMap, CODEX, enhList, validation, opts) {
    const o = opts || {};
    const val = validation || validateArmy(army, catMap, CODEX, enhList || []);
    const dets = getSelectedDetachments(army, CODEX);
    const enhById = new Map((enhList || []).map((e) => [e.id, e]));
    const copyIndexMap = buildEntryCopyIndexMap(army, catMap);
    const entries = (army && Array.isArray(army.entries)) ? army.entries : [];

    const roleBuckets = {
      character: { label: 'Characters', color: '#f59e0b', count: 0, pts: 0 },
      battleline: { label: 'Battleline', color: '#38bdf8', count: 0, pts: 0 },
      vehicle: { label: 'Vehicles / Monsters', color: '#ef4444', count: 0, pts: 0 },
      transport: { label: 'Transports', color: '#a855f7', count: 0, pts: 0 },
      other: { label: 'Infantry / Other', color: '#10b981', count: 0, pts: 0 }
    };

    const units = [];
    let totalModels = 0;
    for (const entry of entries) {
      const u = catMap && typeof catMap.get === 'function' ? catMap.get(entry.unitId) : null;
      if (!u) continue;
      const pricing = computeEntryPricingDetails(entry, u, enhById, copyIndexMap, army, CODEX);
      const effRole = classifyEffectiveUnitRole(u, dets, army);
      const kws = (u.keywords || []).map((k) => String(k).toUpperCase());
      let bucketKey = 'other';
      if (effRole === 'character') bucketKey = 'character';
      else if (effRole === 'battleline') bucketKey = 'battleline';
      else if (effRole === 'transport') bucketKey = 'transport';
      else if (kws.includes('VEHICLE') || kws.includes('MONSTER')) bucketKey = 'vehicle';
      roleBuckets[bucketKey].count += 1;
      roleBuckets[bucketKey].pts += pricing.pts;

      const models = Math.max(1, Number(entry.models) || Number(u.models) || 1);
      totalModels += models;
      const enhObj = entry.enhancementId ? enhById.get(entry.enhancementId) : null;
      const attachedTo = entry.attachedToEntryId
        ? entries.find((x) => x.entryId === entry.attachedToEntryId)
        : null;
      const attachedToUnit = attachedTo && catMap.get(attachedTo.unitId);
      const spriteUrl = typeof o.getSpriteUrl === 'function' ? o.getSpriteUrl(u) : null;

      units.push({
        entryId: entry.entryId,
        unitId: u.id,
        name: u.name,
        faction: u.faction,
        models,
        pts: pricing.pts,
        role: bucketKey,
        isWarlord: Boolean(entry.isWarlord),
        enhancementName: enhObj ? enhObj.name : '',
        attachedToName: attachedToUnit ? attachedToUnit.name : '',
        modelKey: u.modelKey || '',
        spriteUrl: spriteUrl || null
      });
    }

    const roleOrder = { character: 0, battleline: 1, vehicle: 2, other: 3, transport: 4 };
    units.sort((a, b) => (b.isWarlord - a.isWarlord) || (roleOrder[a.role] - roleOrder[b.role]) || (b.pts - a.pts));

    const roleSumPts = Object.values(roleBuckets).reduce((s, b) => s + b.pts, 0);
    const totalPts = Math.max(0, Number(val.totalPts) || roleSumPts);
    const roleDenom = Math.max(1, roleSumPts);
    const roles = Object.entries(roleBuckets)
      .filter(([, b]) => b.count > 0)
      .map(([key, b]) => ({
        key,
        label: b.label,
        color: b.color,
        count: b.count,
        pts: b.pts,
        pct: Math.round((b.pts / roleDenom) * 100)
      }));

    let shareUrl = '';
    try {
      const token = encodeArmyForShare(army);
      const base = o.shareBaseUrl || DEFAULT_PUBLIC_SHARE_URL;
      shareUrl = `${base}?v=army&army=${encodeURIComponent(token)}`;
    } catch {
      shareUrl = o.shareBaseUrl || DEFAULT_PUBLIC_SHARE_URL;
    }

    return {
      width: 1080,
      height: 1350,
      armyName: (army && army.name) || `${(army && army.faction) || 'Warhammer 40K'} Strike Force`,
      faction: (army && army.faction) || 'Space Marines',
      battleSize: (val && val.sizeLabel) || 'Strike Force',
      totalPts,
      limit: (val && val.limit) || 2000,
      dpUsed: (val && (val.usedDp !== undefined ? val.usedDp : val.dpUsed)) || 0,
      dpLimit: (val && val.dpLimit) || 3,
      valid: Boolean(val && val.valid),
      totalUnits: units.length,
      totalModels,
      detachments: dets.map((d) => ({ id: d.id, name: d.name, dp: getDetachmentDp(d, army.faction) })),
      roles,
      units,
      shareUrl,
      qrFits: Boolean(shareUrl && shareUrl.length <= 1270),
      accentColor: o.accentColor || '#d4a33b',
      generatedDate: new Date().toISOString().slice(0, 10)
    };
  }

  function loadPosterImgSafe(url) {
    return new Promise((resolve) => {
      if (!url || typeof Image === 'undefined') return resolve(null);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const timer = setTimeout(() => resolve(null), 2400);
      img.onload = () => { clearTimeout(timer); resolve(img); };
      img.onerror = () => { clearTimeout(timer); resolve(null); };
      img.src = url;
    });
  }

  async function renderArmyPosterCanvas(payload, canvasEl) {
    const W = 1080;
    const H = 1350;
    const canvas = canvasEl || (typeof document !== 'undefined' ? document.createElement('canvas') : null);
    if (!canvas) return null;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;

    const p = payload || {};
    const accent = p.accentColor || '#d4a33b';
    const rRect = (x, y, w, h, r) => {
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
      else ctx.rect(x, y, w, h);
    };
    const ellip = (txt, maxW) => {
      const s = String(txt || '');
      if (ctx.measureText(s).width <= maxW) return s;
      let out = s;
      while (out.length > 3 && ctx.measureText(`${out}…`).width > maxW) out = out.slice(0, -1);
      return `${out}…`;
    };

    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, '#070b14');
    bgGrad.addColorStop(0.5, '#0d1424');
    bgGrad.addColorStop(1, '#060911');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(W * 0.5, 110, 20, W * 0.5, 110, 560);
    glow.addColorStop(0, `${accent}33`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, 520);

    ctx.strokeStyle = `${accent}99`;
    ctx.lineWidth = 3;
    rRect(20, 20, W - 40, H - 40, 18);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    rRect(30, 30, W - 60, H - 60, 12);
    ctx.stroke();

    ctx.fillStyle = accent;
    ctx.font = '800 16px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('WARHAMMER 40,000  ·  11TH EDITION  ·  CHAPTER APPROVED 2026–27', 52, 72);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 40px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(ellip(p.armyName || p.faction, 680), 52, 122);

    const detTxt = (p.detachments || []).length
      ? p.detachments.map((d) => d.name).join(' + ')
      : 'No Detachment Selected';
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 20px system-ui, -apple-system, Segoe UI, sans-serif';
    ctx.fillText(ellip(`${p.faction}  ·  ${detTxt}  ·  ${p.dpUsed}/${p.dpLimit} DP`, 680), 52, 156);

    rRect(760, 56, 268, 108, 14);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.fill();
    ctx.strokeStyle = p.valid ? '#22c55e' : '#f59e0b';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 32px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(`${(p.totalPts || 0).toLocaleString()} / ${(p.limit || 2000).toLocaleString()}`, 894, 102);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 13px system-ui, sans-serif';
    ctx.fillText(`${String(p.battleSize || 'STRIKE FORCE').toUpperCase()} PTS`, 894, 124);
    ctx.fillStyle = p.valid ? '#4ade80' : '#fbbf24';
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.fillText(p.valid ? '✓ MATCHED PLAY LEGAL' : '⚠ CHECK ROSTER NOTES', 894, 150);

    const barX = 52;
    const barY = 186;
    const barW = W - 104;
    const barH = 18;
    rRect(barX, barY, barW, barH, 9);
    ctx.fillStyle = 'rgba(30, 41, 59, 0.85)';
    ctx.fill();

    let curX = barX;
    const roles = Array.isArray(p.roles) ? p.roles : [];
    const totalRolePts = Math.max(1, roles.reduce((s, r) => s + r.pts, 0));
    ctx.save();
    rRect(barX, barY, barW, barH, 9);
    ctx.clip();
    for (const r of roles) {
      const segW = (r.pts / totalRolePts) * barW;
      ctx.fillStyle = r.color;
      ctx.fillRect(curX, barY, Math.max(4, segW), barH);
      curX += segW;
    }
    ctx.restore();

    let legX = barX;
    ctx.textAlign = 'left';
    ctx.font = '700 14px system-ui, sans-serif';
    for (const r of roles) {
      ctx.fillStyle = r.color;
      ctx.fillRect(legX, barY + 26, 12, 12);
      const txt = `${r.label}: ${r.pts} pts (${r.pct}%)`;
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText(txt, legX + 18, barY + 37);
      legX += ctx.measureText(txt).width + 34;
      if (legX > W - 180) break;
    }

    const allUnits = Array.isArray(p.units) ? p.units : [];
    const maxSlots = 16;
    const hasOverflow = allUnits.length > maxSlots;
    const visibleUnits = hasOverflow ? allUnits.slice(0, maxSlots - 1) : allUnits.slice(0, maxSlots);

    const imgs = await Promise.all(visibleUnits.map((u) => loadPosterImgSafe(u.spriteUrl)));

    const gridTop = 248;
    const colGap = 20;
    const rowGap = 14;
    const cardW = (W - 104 - colGap) / 2;
    const cardH = 104;

    visibleUnits.forEach((u, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cx = 52 + col * (cardW + colGap);
      const cy = gridTop + row * (cardH + rowGap);

      rRect(cx, cy, cardW, cardH, 12);
      ctx.fillStyle = u.isWarlord ? 'rgba(212, 163, 59, 0.14)' : 'rgba(15, 23, 42, 0.86)';
      ctx.fill();
      ctx.strokeStyle = u.isWarlord ? '#f59e0b' : 'rgba(148, 163, 184, 0.22)';
      ctx.lineWidth = u.isWarlord ? 2 : 1.2;
      ctx.stroke();

      const spX = cx + 10;
      const spY = cy + 10;
      const spS = 84;
      rRect(spX, spY, spS, spS, 10);
      ctx.fillStyle = 'rgba(2, 6, 23, 0.9)';
      ctx.fill();
      const img = imgs[idx];
      if (img) {
        ctx.save();
        rRect(spX, spY, spS, spS, 10);
        ctx.clip();
        const scale = Math.min(spS / Math.max(1, img.width), spS / Math.max(1, img.height));
        const dw = img.width * scale;
        const dh = img.height * scale;
        ctx.drawImage(img, spX + (spS - dw) / 2, spY + (spS - dh) / 2, dw, dh);
        ctx.restore();
      } else {
        ctx.fillStyle = accent;
        ctx.font = '900 24px system-ui, sans-serif';
        ctx.textAlign = 'center';
        const initials = String(u.name || '40K').split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
        ctx.fillText(initials, spX + spS / 2, spY + 52);
      }

      const tx = spX + spS + 14;
      const maxTw = cardW - spS - 110;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 18px system-ui, sans-serif';
      ctx.fillText(ellip(`${u.isWarlord ? '👑 ' : ''}${u.name}`, maxTw), tx, cy + 34);

      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 14px system-ui, sans-serif';
      const subParts = [`${u.models} model${u.models === 1 ? '' : 's'}`];
      if (u.isWarlord) subParts.push('WARLORD');
      if (u.attachedToName) subParts.push(`→ ${u.attachedToName}`);
      ctx.fillText(ellip(subParts.join(' · '), maxTw + 20), tx, cy + 58);

      if (u.enhancementName) {
        ctx.fillStyle = '#fbbf24';
        ctx.font = '700 13px system-ui, sans-serif';
        ctx.fillText(ellip(`✦ ${u.enhancementName}`, maxTw + 20), tx, cy + 82);
      }

      ctx.textAlign = 'right';
      ctx.fillStyle = accent;
      ctx.font = '900 20px ui-monospace, SFMono-Regular, monospace';
      ctx.fillText(`${u.pts}`, cx + cardW - 14, cy + 36);
      ctx.fillStyle = '#64748b';
      ctx.font = '700 11px system-ui, sans-serif';
      ctx.fillText('PTS', cx + cardW - 14, cy + 52);
    });

    const QR = (typeof window !== 'undefined' && window.W40K_QR) ? window.W40K_QR : null;
    const qrMatrix = (QR && typeof QR.encodeQR === 'function' && p.shareUrl) ? QR.encodeQR(p.shareUrl) : null;
    const hasQr = Boolean(qrMatrix && qrMatrix.size && qrMatrix.modules);

    if (hasOverflow) {
      const rem = allUnits.length - visibleUnits.length;
      const remPts = allUnits.slice(visibleUnits.length).reduce((s, u) => s + u.pts, 0);
      const cx = 52 + 1 * (cardW + colGap);
      const cy = gridTop + 7 * (cardH + rowGap);
      rRect(cx, cy, cardW, cardH, 12);
      ctx.fillStyle = 'rgba(30, 41, 59, 0.72)';
      ctx.fill();
      ctx.strokeStyle = `${accent}66`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 20px system-ui, sans-serif';
      ctx.fillText(`+ ${rem} More Unit${rem === 1 ? '' : 's'} (${remPts} pts)`, cx + cardW / 2, cy + 48);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 14px system-ui, sans-serif';
      ctx.fillText(hasQr ? 'Scan QR Code below to view & import complete roster' : 'Use Battle Forge Export JSON / Copy List for full roster', cx + cardW / 2, cy + 74);
    }

    const footY = H - 156;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(52, footY);
    ctx.lineTo(W - 52, footY);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 20px system-ui, sans-serif';
    ctx.fillText(`${p.totalUnits || 0} Units  ·  ${p.totalModels || 0} Models  ·  ${p.generatedDate || ''}`, 52, footY + 46);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillText('Generated offline by Warhammer 40K Dice Arena v7.0.3 · Battle Forge', 52, footY + 78);
    ctx.fillStyle = accent;
    ctx.font = '700 14px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText('sil3ntazn.github.io/warhammer-40k-dice-calculator', 52, footY + 106);

    if (hasQr) {
      const boxS = 114;
      const bx = W - 52 - boxS;
      const by = footY + 14;
      rRect(bx, by, boxS, boxS, 10);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      const pad = 7;
      const cell = (boxS - pad * 2) / qrMatrix.size;
      ctx.fillStyle = '#090d16';
      for (let r = 0; r < qrMatrix.size; r++) {
        for (let c = 0; c < qrMatrix.size; c++) {
          if (qrMatrix.modules[r][c]) {
            ctx.fillRect(bx + pad + c * cell, by + pad + r * cell, Math.ceil(cell), Math.ceil(cell));
          }
        }
      }
      ctx.textAlign = 'right';
      ctx.fillStyle = '#cbd5e1';
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.fillText('SCAN TO IMPORT', bx - 14, by + 48);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillText('LIVE 40K ROSTER', bx - 14, by + 68);
    } else {
      const boxW = 248;
      const boxH = 74;
      const bx = W - 52 - boxW;
      const by = footY + 34;
      rRect(bx, by, boxW, boxH, 10);
      ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.fill();
      ctx.strokeStyle = `${accent}88`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#f8fafc';
      ctx.font = '800 14px system-ui, sans-serif';
      ctx.fillText('ONSLAUGHT / LARGE ROSTER', bx + boxW / 2, by + 31);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 12px system-ui, sans-serif';
      ctx.fillText('Share via Battle Forge Export JSON', bx + boxW / 2, by + 53);
    }

    return canvas;
  }

  return {
    ArmyBuilderController,
    BATTLE_SIZES,
    PAINT_STAGES,
    CRUSADE_RANKS,
    CRUSADE_HONOUR_PRESETS,
    CRUSADE_SCAR_PRESETS,
    computeCrusadeRank,
    computeCrusadeSummary,
    computeArmyPaintProgress,
    computeArmyHobbyPlan,
    formatHobbyChecklistText,
    detectArmyErrataDrift,
    getUnitErrataEntry,
    compareArmyAgainstMetaList,
    estimateWtcMatchupScore,
    solveTeamPairingMatrix,
    formatTeamPairingMarkdown,
    computeSmartListTuningAdvisor,
    buildArmyPosterPayload,
    renderArmyPosterCanvas,
    ALLIANCE_ORDER,
    FACTION_ALLIANCE,
    FACTION_ICON_SPRITE,
    DEFAULT_PUBLIC_SHARE_URL,
    classifyUnitRole,
    classifyEffectiveUnitRole,
    getUnitBattlelineGrant,
    getUnitMaxCopies,
    unitMatchesAlliedRule,
    hasHoundpackLance,
    getDetachmentDp,
    getDetachmentsForFaction,
    getSelectedDetachments,
    getDetachmentBudget,
    getAllSelectedEnhancements,
    getCostTiersForUnit,
    getUnitProgressiveBrackets,
    getUnitAlliedCostTiers,
    buildEntryCopyIndexMap,
    computeEntryPricingDetails,
    buildConfiguredUnitForEntry,
    autoFixEntryWargear,
    computeEntryPoints,
    validateArmy,
    formatArmyExportText,
    formatArmyExportBcpWtc,
    buildPrintableArmySheetHTML,
    buildPrintableDatasheetCardsHTML,
    exportArmyToJson,
    exportAllArmiesToJson,
    encodeArmyForShare,
    decodeSharedArmy,
    parseNewRecruitJson,
    parseBattleScribeXml,
    extractRoszBuffer,
    parseArmyFromText,
    parseArmyImport,
    slugifyFilename
  };
}));
