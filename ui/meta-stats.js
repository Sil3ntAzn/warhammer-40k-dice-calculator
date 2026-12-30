/**
 * Warhammer 40,000 — 11th Edition Competitive Meta Stats & Top Finish Army Lists Hub
 * Powered by live auto-synced public tournament data from https://40kstats.tabletopbattles.com/#home
 *
 * Improvements over 40kstats.tabletopbattles.com/#home:
 *  - Combines recent GT weeks to eliminate small-sample noise & flags low-sample (<30 games) factions clearly
 *  - Interactive Goldilocks Balance Zone chart (GW 45%–55% target band) with Mirror-Free Real Win % toggle
 *  - Top Finishes breakdown (1st Place Event Wins, 2nd–4th Podiums, TiWP 4-0+ runs, Over-Rep Index)
 *  - 11th Edition Multi-Detachment winning combo breakdown per faction
 *  - 2D Meta Matrix Quadrant Scatter (Field Popularity % vs Win Rate %, sized by Top 4 Finishes)
 *  - Playable & Exportable Tournament-Winning Army Lists for ALL 28 factions:
 *      View full list · Copy text · Export .TXT / .JSON · 1-Click Load into Battle Forge & Duel in Arena!
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.W40K_META_UI = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LOW_SAMPLE_GAMES = 30;

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtPct(val, digits) {
    const n = Number(val);
    if (!Number.isFinite(n)) return '—';
    return `${n.toFixed(digits == null ? 1 : digits)}%`;
  }

  function fmtNum(val, digits) {
    const n = Number(val);
    if (!Number.isFinite(n)) return '—';
    return n.toFixed(digits == null ? 2 : digits);
  }

  function classifyWinTier(winRate, games) {
    if (!games || games < 1) return { id: 'nodata', label: 'No GT Data', color: 'var(--muted)' };
    if (winRate > 55) return { id: 'hot', label: 'Overperforming (>55%)', short: 'Hot', color: 'var(--danger)' };
    if (winRate < 45) return { id: 'cold', label: 'Struggling (<45%)', short: 'Low', color: 'var(--shoot)' };
    return { id: 'balanced', label: 'Goldilocks (45–55%)', short: 'Balanced', color: 'var(--success)' };
  }

  function formatRankBadge(ranking) {
    const r = Number(ranking) || 4;
    if (r === 1) return { icon: '🏆', text: '1st', cls: 'rank-1' };
    if (r === 2) return { icon: '🥈', text: '2nd', cls: 'rank-2' };
    if (r === 3) return { icon: '🥉', text: '3rd', cls: 'rank-3' };
    return { icon: '🏅', text: `${r}th`, cls: 'rank-4' };
  }

  function extractUnitPreview(listText, maxUnits) {
    if (!listText) return [];
    const lines = String(listText).replace(/\r/g, '').replace(/[\u00a0\u202f]/g, ' ').split('\n');
    const out = [];
    for (const raw of lines) {
      const ln = raw.trim();
      if (!ln || /^[•\-\*◦]/.test(ln)) continue;
      if (/^(?:incursion|strike\s*force|onslaught)\b/i.test(ln)) continue;
      if (/\(\s*\d+\s*(?:Detachment\s+Points?|DP)\s*\)/i.test(ln)) continue;
      const m = ln.match(/^(.+?)\s*\(\s*([\d,\s]+)\s*(?:points|pts)\s*\)$/i);
      if (m) {
        const nm = m[1].trim();
        const pts = parseInt(m[2].replace(/[,\s]/g, ''), 10);
        // Skip army header total (>= 900 pts)
        if (pts >= 900 && out.length === 0) continue;
        out.push(`${nm} (${pts})`);
        if (out.length >= (maxUnits || 5)) break;
      }
    }
    return out;
  }

  function buildFactionRows(metaStats, opts) {
    if (!metaStats || !metaStats.WINDOWS) return [];
    const windowId = (opts && opts.windowId) || '90d';
    const gtWeekId = (opts && opts.gtWeekId) || (metaStats.GT_WEEKS && metaStats.GT_WEEKS[0] && metaStats.GT_WEEKS[0].id) || 'combined';
    const winMetric = (opts && opts.winMetric) || 'trueWinRate'; // 'trueWinRate' | 'winRate'

    const winObj = metaStats.WINDOWS[windowId] || metaStats.WINDOWS['90d'] || Object.values(metaStats.WINDOWS)[0];
    const gtWeek = (metaStats.GT_WEEKS || []).find((w) => w.id === gtWeekId) || (metaStats.GT_WEEKS && metaStats.GT_WEEKS[0]) || { factions: {} };
    const gtFactions = gtWeek.factions || {};

    const rows = [];
    for (const fac of (metaStats.FACTIONS || Object.keys(winObj.factions || {}))) {
      const wf = (winObj.factions && winObj.factions[fac]) || {
        faction: fac, alliance: 'Imperium', sprite: 'intercessor',
        top4s: 0, wins1st: 0, finishes2nd: 0, finishes3rd: 0, finishes4th: 0,
        top4Share: 0, win1stShare: 0, tiwp: 0, gwip: 0, tiwpUndefeated: 0, tiwpShare: 0,
        topDetachments: [], recentFinishes: []
      };
      const gf = gtFactions[fac] || {
        players: 0, games: 0, wins: 0, losses: 0, trueWins: 0, nonMirrorGames: 0,
        winRate: 0, trueWinRate: 0, playShare: 0, eventWins: 0, undefeated: 0, avgFirstLoss: 0
      };
      const activeWinRate = winMetric === 'winRate' ? gf.winRate : gf.trueWinRate;
      const overRepIndex = gf.playShare > 0.05 ? Number((wf.top4Share / gf.playShare).toFixed(2)) : (wf.top4s > 0 ? 2.0 : 0);
      const tier = classifyWinTier(activeWinRate, gf.games);
      const lowSample = gf.games > 0 && gf.games < LOW_SAMPLE_GAMES;
      rows.push({
        faction: fac,
        alliance: wf.alliance || 'Imperium',
        sprite: wf.sprite || 'intercessor',
        games: gf.games || 0,
        players: gf.players || 0,
        wins: gf.wins || 0,
        losses: gf.losses || 0,
        winRate: gf.winRate || 0,
        trueWinRate: gf.trueWinRate || 0,
        activeWinRate,
        deltaFrom50: gf.games > 0 ? Number((activeWinRate - 50).toFixed(1)) : 0,
        playShare: gf.playShare || 0,
        avgFirstLoss: gf.avgFirstLoss || 0,
        gtUndefeated: gf.undefeated || 0,
        gtEventWins: gf.eventWins || 0,
        top4s: wf.top4s || 0,
        wins1st: wf.wins1st || 0,
        finishes2nd: wf.finishes2nd || 0,
        finishes3rd: wf.finishes3rd || 0,
        finishes4th: wf.finishes4th || 0,
        top4Share: wf.top4Share || 0,
        win1stShare: wf.win1stShare || 0,
        overRepIndex,
        tiwp: wf.tiwp || 0,
        gwip: wf.gwip || 0,
        tiwpUndefeated: wf.tiwpUndefeated || 0,
        tiwpShare: wf.tiwpShare || 0,
        topDetachments: wf.topDetachments || [],
        recentFinishes: wf.recentFinishes || [],
        tier,
        lowSample
      });
    }
    return rows;
  }

  function sortFactionRows(rows, sortBy) {
    const arr = rows.slice();
    arr.sort((a, b) => {
      if (sortBy === 'top4s') return (b.top4s - a.top4s) || (b.wins1st - a.wins1st) || (b.activeWinRate - a.activeWinRate);
      if (sortBy === 'wins1st') return (b.wins1st - a.wins1st) || (b.top4s - a.top4s) || (b.activeWinRate - a.activeWinRate);
      if (sortBy === 'playShare') return (b.playShare - a.playShare) || (b.games - a.games);
      if (sortBy === 'overRep') return (b.overRepIndex - a.overRepIndex) || (b.top4s - a.top4s);
      if (sortBy === 'tiwp') return (b.tiwp - a.tiwp) || (b.tiwpUndefeated - a.tiwpUndefeated);
      if (sortBy === 'name') return a.faction.localeCompare(b.faction);
      // Default: Win Rate (factions with games first; tie-break by games)
      const hasA = a.games > 0 ? 1 : 0;
      const hasB = b.games > 0 ? 1 : 0;
      if (hasA !== hasB) return hasB - hasA;
      return (b.activeWinRate - a.activeWinRate) || (b.games - a.games);
    });
    return arr;
  }

  function computeMetaSummary(rows, winObj, gtWeek) {
    const withGames = rows.filter((r) => r.games > 0);
    const reliable = withGames.filter((r) => r.games >= LOW_SAMPLE_GAMES);
    const wrPool = reliable.length >= 5 ? reliable : withGames;
    const wrLeader = wrPool.slice().sort((a, b) => (b.activeWinRate - a.activeWinRate) || (b.games - a.games))[0] || null;
    const t4Leader = rows.slice().sort((a, b) => (b.top4s - a.top4s) || (b.wins1st - a.wins1st))[0] || null;
    const overRepPool = rows.filter((r) => r.playShare >= 1.5 && r.top4s >= 3);
    const overRepLeader = (overRepPool.length ? overRepPool : rows).slice().sort((a, b) => (b.overRepIndex - a.overRepIndex) || (b.top4s - a.top4s))[0] || null;

    const balancedCount = withGames.filter((r) => r.activeWinRate >= 45 && r.activeWinRate <= 55).length;
    const hotCount = withGames.filter((r) => r.activeWinRate > 55).length;
    const coldCount = withGames.filter((r) => r.activeWinRate < 45).length;
    const healthPct = withGames.length ? Math.round((balancedCount / withGames.length) * 100) : 0;

    return {
      wrLeader,
      t4Leader,
      overRepLeader,
      balancedCount,
      hotCount,
      coldCount,
      totalWithGames: withGames.length,
      healthPct,
      totalGtGames: (gtWeek && gtWeek.totalGames) || 0,
      totalGtPlayers: (gtWeek && gtWeek.totalPlayers) || 0,
      totalEvents: (winObj && winObj.totalEvents) || 0,
      totalTop4s: (winObj && winObj.totalTop4s) || 0,
      totalEventWins: (winObj && winObj.totalEventWins) || 0
    };
  }

  function filterBundledLists(listsMap, opts) {
    const faction = (opts && opts.faction) || 'ALL';
    const detachment = (opts && opts.detachment) || 'ALL';
    const alliance = (opts && opts.alliance) || 'ALL';
    const placement = (opts && opts.placement) || 'all'; // 'all' | '1st'
    const diverseOnly = Boolean(opts && opts.diverseOnly);
    const query = String((opts && opts.query) || '').trim().toLowerCase();
    const factionAlliance = (opts && opts.factionAlliance) || {};

    const out = [];
    for (const [listId, item] of Object.entries(listsMap || {})) {
      if (!item || !item.text) continue;
      if (faction !== 'ALL' && item.faction !== faction) continue;
      if (detachment !== 'ALL' && (item.detachment || '') !== detachment) continue;
      if (alliance !== 'ALL' && (factionAlliance[item.faction] || 'Imperium') !== alliance) continue;
      if (placement === '1st' && Number(item.ranking) !== 1) continue;
      if (query) {
        const hay = `${item.faction} ${item.player} ${item.event} ${item.detachment || ''} ${item.text}`.toLowerCase();
        if (!hay.includes(query)) continue;
      }
      out.push({ listId, ...item });
    }
    out.sort((a, b) => {
      const dc = String(b.date || '').localeCompare(String(a.date || ''));
      if (dc !== 0) return dc;
      return (Number(a.ranking) || 4) - (Number(b.ranking) || 4);
    });
    if (!diverseOnly) return out;
    // Diverse mode: keep the most recent 1st-place win (or newest Top 4) per distinct (faction + detachment)
    const seen = new Set();
    const diverse = [];
    const byPriority = out.slice().sort((a, b) => {
      const wA = Number(a.ranking) === 1 ? 0 : 1;
      const wB = Number(b.ranking) === 1 ? 0 : 1;
      if (wA !== wB) return wA - wB;
      return String(b.date || '').localeCompare(String(a.date || ''));
    });
    for (const item of byPriority) {
      const key = `${item.faction}|${(item.detachment || '').toLowerCase().trim() || item.listId}`;
      if (seen.has(key)) continue;
      seen.add(key);
      diverse.push(item);
    }
    diverse.sort((a, b) => {
      const dc = String(b.date || '').localeCompare(String(a.date || ''));
      if (dc !== 0) return dc;
      return (Number(a.ranking) || 4) - (Number(b.ranking) || 4);
    });
    return diverse;
  }

  class MetaStatsController {
    constructor(opts) {
      this.container = opts.container;
      this.modalEl = opts.modalEl || null;
      this.modalTitleEl = opts.modalTitleEl || null;
      this.modalBodyEl = opts.modalBodyEl || null;
      this.modalFooterEl = opts.modalFooterEl || null;
      this.DATA = window.W40K_DATASHEETS;
      this.BF = window.W40K_ARMY_BUILDER;
      this.CODEX = window.W40K_CODEX;
      this.META = window.W40K_META_STATS;
      this.LISTS_BUNDLE = window.W40K_META_LISTS || { LISTS: {}, COUNT: 0 };
      this.getCatalog = opts.getCatalog || (() => []);
      this.onToast = opts.onToast || (() => {});
      this.onOpenFactionCodex = opts.onOpenFactionCodex || (() => {});
      this.onSendFactionToArena = opts.onSendFactionToArena || (() => {});
      this.onImportTournamentList = opts.onImportTournamentList || (() => {});

      this.subTab = 'overview'; // 'overview' | 'lists' | 'events' | 'matrix'
      this.windowId = '90d'; // '30d' | '90d' | 'season'
      this.gtWeekId = (this.META && this.META.GT_WEEKS && this.META.GT_WEEKS[0] && this.META.GT_WEEKS[0].id) || 'combined';
      this.winMetric = 'trueWinRate'; // 'trueWinRate' | 'winRate'
      this.alliance = 'ALL'; // 'ALL' | 'Imperium' | 'Chaos' | 'Xenos'
      this.sortBy = 'winRate'; // 'winRate' | 'top4s' | 'wins1st' | 'playShare' | 'overRep' | 'tiwp' | 'name'
      this.searchQuery = '';
      this.selectedFaction = null;
      this.listFactionFilter = 'ALL';
      this.listDetachmentFilter = 'ALL';
      this.listPlacementFilter = 'all';
      this.listDiverseOnly = false;
      this.listSearchQuery = '';
      this.activeModalListId = null;
      this.matrixPoints = [];
      this.syncStatusText = '';

      this._bindDelegatedEvents();
      this._initDefaultSelection();
      if (typeof window !== 'undefined') {
        this._resizeTimer = null;
        window.addEventListener('themechange', () => {
          if (this.subTab === 'matrix') this.drawMatrixChart();
        });
        window.addEventListener('resize', () => {
          if (this.subTab !== 'matrix') return;
          clearTimeout(this._resizeTimer);
          this._resizeTimer = setTimeout(() => {
            if (this.subTab === 'matrix') this.drawMatrixChart();
          }, 120);
        });
      }
      this.render();
    }

    _initDefaultSelection() {
      const rows = buildFactionRows(this.META, {
        windowId: this.windowId,
        gtWeekId: this.gtWeekId,
        winMetric: this.winMetric
      });
      const top = rows.slice().sort((a, b) => (b.top4s - a.top4s) || (b.wins1st - a.wins1st))[0];
      if (top) this.selectedFaction = top.faction;
    }

    _factionColor(faction) {
      return (this.DATA && this.DATA.FACTION_META && this.DATA.FACTION_META[faction] && this.DATA.FACTION_META[faction].color) || '#d4a64a';
    }

    _factionTextColor(faction, theme) {
      const meta = this.DATA && this.DATA.FACTION_META && this.DATA.FACTION_META[faction];
      if (theme === 'light') {
        const LIGHT_TEXT_CLAMP = {
          'Orks': '#15803d',
          'Adeptus Custodes': '#92400e',
          "T'au Empire": '#c2410c',
          'Necrons': '#047857',
          'Thousand Sons': '#0369a1',
          "Emperor's Children": '#be185d',
          'Aeldari': '#be123c'
        };
        return LIGHT_TEXT_CLAMP[faction] || (meta && meta.color) || '#92400e';
      }
      return (meta && meta.accent) || '#fbbf24';
    }

    _factionSprite(faction, fallback) {
      const map = (this.BF && this.BF.FACTION_ICON_SPRITE) || {};
      const key = map[faction] || fallback || 'intercessor';
      if (window.W40K_MODELS && typeof window.W40K_MODELS.getSpriteUrl === 'function') {
        const resolved = window.W40K_MODELS.getSpriteUrl(key);
        if (resolved) return resolved;
      }
      return `assets/sprites/${key}.png`;
    }

    _factionAllianceMap() {
      return (this.BF && this.BF.FACTION_ALLIANCE) || {};
    }

    _getListById(listId) {
      if (!listId) return null;
      const map = (this.LISTS_BUNDLE && this.LISTS_BUNDLE.LISTS) || {};
      const item = map[listId];
      return item ? { listId, ...item } : null;
    }

    _getBundledListsForFaction(faction) {
      const map = (this.LISTS_BUNDLE && this.LISTS_BUNDLE.LISTS) || {};
      return filterBundledLists(map, { faction, factionAlliance: this._factionAllianceMap() });
    }

    _copyText(text, okMsg) {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(text)
          .then(() => this.onToast(okMsg))
          .catch(() => this._fallbackCopy(text, okMsg));
      } else {
        this._fallbackCopy(text, okMsg);
      }
    }

    _fallbackCopy(text, okMsg) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); } catch { /* ignore */ }
      document.body.removeChild(ta);
      this.onToast(okMsg);
    }

    _downloadFile(filename, content, mime) {
      const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1200);
    }

    _exportListTxt(listId) {
      const item = this._getListById(listId);
      if (!item) return;
      const slug = (this.BF && this.BF.slugifyFilename)
        ? this.BF.slugifyFilename(`${item.faction}-${item.player}-${item.date || 'gt'}`)
        : `${item.faction}-${item.player}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      const header = [
        `// ${item.faction} — #${item.ranking} ${item.player} (${item.record || 'Top 4'})`,
        `// Event: ${item.event || 'GT'} (${item.date || ''})`,
        item.detachment ? `// Detachment(s): ${item.detachment}` : '',
        `// Source: https://40kstats.tabletopbattles.com/#ft4`,
        ''
      ].filter(Boolean).join('\n');
      this._downloadFile(`${slug}.txt`, header + item.text + '\n', 'text/plain;charset=utf-8');
      this.onToast(`💾 Exported "${item.player} (${item.faction})" as .TXT!`);
    }

    _exportListJson(listId) {
      const item = this._getListById(listId);
      if (!item || !this.BF) return;
      try {
        const cat = this.getCatalog() || [];
        const catMap = new Map(cat.map((u) => [u.id, u]));
        const parsed = this.BF.parseArmyFromText(item.text, cat, this.CODEX, {
          faction: item.faction,
          name: `#${item.ranking} ${item.player} (${item.date || 'GT'})`,
          detachmentHint: item.detachment || ''
        });
        const payload = this.BF.exportArmyToJson(parsed.armies[0], catMap, this.CODEX);
        payload.tournamentMeta = {
          source: 'https://40kstats.tabletopbattles.com/#home',
          player: item.player,
          ranking: item.ranking,
          record: item.record,
          date: item.date,
          event: item.event,
          eventUrl: item.eventUrl,
          detachment: item.detachment
        };
        const slug = this.BF.slugifyFilename(`${item.faction}-${item.player}-${item.date || 'gt'}`);
        this._downloadFile(`${slug}.json`, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
        this.onToast(`📦 Exported "${item.player} (${item.faction})" as Battle Forge .JSON!`);
      } catch (err) {
        this.onToast(`⚠️ Could not export JSON: ${err.message}`);
      }
    }

    _playListInBattleForge(listId) {
      const item = this._getListById(listId);
      if (!item) return;
      if (this.modalEl) this.modalEl.classList.remove('open');
      this.onImportTournamentList(item);
    }

    openListModal(listId) {
      const item = this._getListById(listId);
      if (!item || !this.modalEl || !this.modalBodyEl) return;
      this.activeModalListId = listId;
      const rk = formatRankBadge(item.ranking);
      const fCol = this._factionColor(item.faction);
      if (this.modalTitleEl) {
        this.modalTitleEl.innerHTML = `${rk.icon} ${esc(item.player)} · ${esc(item.faction)} <span style="opacity:0.75;font-weight:600;font-size:13px;">(${esc(item.record || rk.text)})</span>`;
      }
      // Estimate real-world street buy cost of this winning GT list via ThriftHammer live pricing!
      let gtCostHtml = '';
      try {
        const P = window.W40K_PRICES;
        const AB = window.W40K_ARMY_BUILDER;
        const cat = (this.getCatalog && this.getCatalog()) || [];
        if (P && AB && AB.parseArmyFromText && cat.length && item.text) {
          const parsed = AB.parseArmyFromText(item.text, cat, this.CODEX, {
            faction: item.faction,
            detachmentHint: item.detachment
          });
          const pArmy = parsed && parsed.armies && parsed.armies[0];
          if (pArmy && pArmy.entries && pArmy.entries.length) {
            const cMap = new Map(cat.map((u) => [u.id, u]));
            const cost = P.computeArmyCost(pArmy.entries, cMap);
            if (cost.pricedUnits > 0) {
              gtCostHtml = `
                <div class="th-gt-cost-bar">
                  <div class="th-gt-cost-main">
                    <span>💵 <strong>Est. Buy Cost (ThriftHammer):</strong> <strong class="th-price-val">${P.formatUsd(cost.totalBest)}</strong></span>
                    ${cost.totalMsrp > cost.totalBest ? `<span class="th-msrp-strike">GW ${P.formatUsd(cost.totalMsrp)}</span><span class="th-save-pill">Save ${P.formatUsd(cost.totalSavings)} (${cost.avgPctOff}%)</span>` : ''}
                    <span class="th-box-note">${cost.totalBoxes} kit${cost.totalBoxes === 1 ? '' : 's'} · ${cost.pricedUnits}/${cost.totalEntries} units priced</span>
                  </div>
                  <a href="${esc(P.SOURCE_URL)}" target="_blank" rel="noopener noreferrer" class="th-ext-link">ThriftHammer.com ↗</a>
                </div>
              `;
            }
          }
        }
      } catch (_) {}

      this.modalBodyEl.innerHTML = `
        <div class="meta-modal-banner" style="border-left: 3px solid ${fCol};">
          <img class="meta-modal-sprite" src="${this._factionSprite(item.faction)}" alt="${esc(item.faction)}" />
          <div class="meta-modal-info">
            <div class="meta-modal-event">
              <span class="meta-rank-badge ${rk.cls}">${rk.icon} ${rk.text}</span>
              <strong>${esc(item.event || 'GT Event')}</strong>
            </div>
            <div class="meta-modal-sub">
              <span>📅 ${esc(item.date || 'Recent')}</span>
              ${item.eventPlayers ? `<span>👥 ${item.eventPlayers} players · ${item.eventRounds || 5} rds</span>` : ''}
              ${item.record ? `<span>⚔️ ${esc(item.record)}</span>` : ''}
              ${item.eventUrl ? `<a href="${esc(item.eventUrl)}" target="_blank" rel="noopener noreferrer" class="meta-ext-link">BCP Event ↗</a>` : ''}
            </div>
            ${item.detachment ? `<div class="meta-det-pill" style="margin-top:6px;">📜 ${esc(item.detachment)}</div>` : ''}
          </div>
        </div>
        ${gtCostHtml}
        <div class="meta-modal-tip">
          Click <strong>🛡️ Play in Battle Forge</strong> below to auto-import all 11th Edition Detachments, Units, Enhancements &amp; Attached Leaders so you can tweak the list, browse its Stratagems, share it on mobile, or duel any squad in the HD-2D Arena!
        </div>
        <pre class="meta-list-pre">${esc(item.text)}</pre>
      `;
      if (this.modalFooterEl) {
        this.modalFooterEl.innerHTML = `
          <button type="button" class="btn btn-primary" data-meta-modal-action="play" data-list-id="${esc(listId)}">🛡️ Play in Battle Forge</button>
          <button type="button" class="btn" data-meta-modal-action="copy" data-list-id="${esc(listId)}">📋 Copy Text</button>
          <button type="button" class="btn" data-meta-modal-action="txt" data-list-id="${esc(listId)}">💾 Export .TXT</button>
          <button type="button" class="btn" data-meta-modal-action="json" data-list-id="${esc(listId)}">📦 Export .JSON</button>
          <button type="button" class="btn" data-close-modal="metaListModal">Close</button>
        `;
      }
      this.modalEl.classList.add('open');
    }

    checkLiveSync(interactive) {
      if (!window.location || !/^https?:$/i.test(window.location.protocol)) {
        const msg = 'Run Sync-Wahapedia-Now.bat locally, or open the hosted GitHub Pages link for automatic daily cloud updates.';
        this.syncStatusText = msg;
        if (interactive) this.onToast('ℹ️ ' + msg);
        this._updateSyncText();
        return;
      }
      const loadedUnix = (this.META && this.META.LAST_GAME_UNIX) || 0;
      const loadedEvents = (this.META && this.META.WINDOWS && this.META.WINDOWS.season && this.META.WINDOWS.season.totalEvents) || 0;
      this.syncStatusText = 'Checking 40kstats cloud sync…';
      this._updateSyncText();
      fetch(`./data/meta-sync.json?t=${Date.now()}`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((meta) => {
          if (!meta || !meta.latestEventDate) {
            this.syncStatusText = 'Using bundled 40kstats snapshot.';
            this._updateSyncText();
            return;
          }
          const isNewer = (Number(meta.lastGameUnix) > Number(loadedUnix)) || (Number(meta.totalEvents) > Number(loadedEvents));
          if (isNewer) {
            this.syncStatusText = `New 40kstats GT update (${meta.latestEventDate}) ready — refreshing!`;
            this._updateSyncText();
            this.onToast('🔄 ' + this.syncStatusText);
            if ('caches' in window) {
              caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))).finally(() => {
                if (interactive) window.location.reload();
              });
            } else if (interactive) {
              window.location.reload();
            }
          } else {
            this.syncStatusText = `✓ Up to date · Latest GT: ${meta.latestEventDate} · ${Number(meta.bundledLists || 0)} lists`;
            this._updateSyncText();
            if (interactive) this.onToast(this.syncStatusText);
          }
        })
        .catch(() => {
          this.syncStatusText = 'Offline — viewing cached 40kstats GT data.';
          this._updateSyncText();
          if (interactive) this.onToast(this.syncStatusText);
        });
    }

    _updateSyncText() {
      const el = this.container && this.container.querySelector('#metaSyncStatus');
      if (el && this.syncStatusText) el.textContent = this.syncStatusText;
    }

    _bindDelegatedEvents() {
      if (!this.container) return;

      this.container.addEventListener('click', (e) => {
        const subTabBtn = e.target.closest('[data-meta-tab]');
        if (subTabBtn) {
          this.subTab = subTabBtn.dataset.metaTab;
          this.render();
          return;
        }
        const winBtn = e.target.closest('[data-meta-window]');
        if (winBtn) {
          this.windowId = winBtn.dataset.metaWindow;
          this.render();
          return;
        }
        const metricBtn = e.target.closest('[data-meta-metric]');
        if (metricBtn) {
          this.winMetric = metricBtn.dataset.metaMetric;
          this.render();
          return;
        }
        const alBtn = e.target.closest('[data-meta-alliance]');
        if (alBtn) {
          this.alliance = alBtn.dataset.metaAlliance;
          this.render();
          return;
        }
        const sortBtn = e.target.closest('[data-meta-sort]');
        if (sortBtn) {
          this.sortBy = sortBtn.dataset.metaSort;
          this.render();
          return;
        }
        const placeBtn = e.target.closest('[data-meta-placement]');
        if (placeBtn) {
          this.listPlacementFilter = placeBtn.dataset.metaPlacement;
          this.render();
          return;
        }
        const divBtn = e.target.closest('[data-meta-diverse]');
        if (divBtn) {
          this.listDiverseOnly = !this.listDiverseOnly;
          this.render();
          return;
        }
        const detJump = e.target.closest('[data-det-jump]');
        if (detJump) {
          e.stopPropagation();
          this.listFactionFilter = detJump.dataset.detFaction || 'ALL';
          this.listDetachmentFilter = detJump.dataset.detJump || 'ALL';
          this.listPlacementFilter = 'all';
          this.listDiverseOnly = false;
          this.subTab = 'lists';
          this.render();
          return;
        }
        const syncBtn = e.target.closest('#btnMetaCheckSync');
        if (syncBtn) {
          this.checkLiveSync(true);
          return;
        }

        // Action buttons (must be handled before generic faction row click!)
        const listAct = e.target.closest('[data-list-action]');
        if (listAct) {
          e.stopPropagation();
          const act = listAct.dataset.listAction;
          const lid = listAct.dataset.listId;
          if (act === 'view') this.openListModal(lid);
          else if (act === 'play') this._playListInBattleForge(lid);
          else if (act === 'copy') {
            const item = this._getListById(lid);
            if (item) this._copyText(item.text, `📋 Copied ${item.player}'s ${item.faction} tournament list!`);
          } else if (act === 'txt') this._exportListTxt(lid);
          else if (act === 'json') this._exportListJson(lid);
          return;
        }

        const facAct = e.target.closest('[data-faction-action]');
        if (facAct) {
          e.stopPropagation();
          const act = facAct.dataset.factionAction;
          const fac = facAct.dataset.faction;
          if (act === 'codex') {
            this.onOpenFactionCodex(fac);
          } else if (act === 'arena') {
            this.onSendFactionToArena(fac);
          } else if (act === 'lists') {
            this.listFactionFilter = fac;
            this.listDetachmentFilter = 'ALL';
            this.subTab = 'lists';
            this.render();
          }
          return;
        }

        const selFac = e.target.closest('[data-select-faction]');
        if (selFac) {
          this.selectedFaction = selFac.dataset.selectFaction;
          this.render();
          const drawer = this.container.querySelector('#metaFactionDetailCard');
          if (drawer && window.innerWidth <= 960) {
            drawer.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
          return;
        }
      });

      this.container.addEventListener('change', (e) => {
        if (e.target.id === 'selMetaGtWeek') {
          this.gtWeekId = e.target.value;
          this.render();
        } else if (e.target.id === 'selMetaListFaction') {
          this.listFactionFilter = e.target.value;
          this.listDetachmentFilter = 'ALL';
          this.render();
        } else if (e.target.id === 'selMetaListDetachment') {
          this.listDetachmentFilter = e.target.value;
          this.render();
        }
      });

      this.container.addEventListener('input', (e) => {
        if (e.target.id === 'inpMetaSearch') {
          this.searchQuery = e.target.value;
          this._renderOverviewDynamicOnly();
        } else if (e.target.id === 'inpMetaListSearch') {
          this.listSearchQuery = e.target.value;
          this._renderListsGridOnly();
        }
      });

      if (this.modalFooterEl) {
        this.modalFooterEl.addEventListener('click', (e) => {
          const btn = e.target.closest('[data-meta-modal-action]');
          if (!btn) return;
          const act = btn.dataset.metaModalAction;
          const lid = btn.dataset.listId || this.activeModalListId;
          if (act === 'play') this._playListInBattleForge(lid);
          else if (act === 'copy') {
            const item = this._getListById(lid);
            if (item) this._copyText(item.text, `📋 Copied ${item.player}'s ${item.faction} tournament list!`);
          } else if (act === 'txt') this._exportListTxt(lid);
          else if (act === 'json') this._exportListJson(lid);
        });
      }
    }

    _getFilteredOverviewRows() {
      const allRows = buildFactionRows(this.META, {
        windowId: this.windowId,
        gtWeekId: this.gtWeekId,
        winMetric: this.winMetric
      });
      const q = this.searchQuery.trim().toLowerCase();
      const filtered = allRows.filter((r) => {
        if (this.alliance !== 'ALL' && r.alliance !== this.alliance) return false;
        if (q && !r.faction.toLowerCase().includes(q) && !r.topDetachments.some((d) => d.name.toLowerCase().includes(q))) return false;
        return true;
      });
      return { allRows, rows: sortFactionRows(filtered, this.sortBy) };
    }

    _renderOverviewDynamicOnly() {
      const { allRows, rows } = this._getFilteredOverviewRows();
      const chartWrap = this.container.querySelector('#metaGoldilocksList');
      const tableBody = this.container.querySelector('#metaLeaderboardBody');
      if (chartWrap) chartWrap.innerHTML = this._renderGoldilocksRowsHTML(rows);
      if (tableBody) tableBody.innerHTML = this._renderLeaderboardRowsHTML(rows);
      const detail = this.container.querySelector('#metaFactionDetailCard');
      if (detail) {
        const active = rows.find((r) => r.faction === this.selectedFaction) || allRows.find((r) => r.faction === this.selectedFaction) || rows[0];
        if (active) detail.innerHTML = this._renderFactionDetailInnerHTML(active);
      }
    }

    _renderListsGridOnly() {
      const grid = this.container.querySelector('#metaListsGrid');
      const cntEl = this.container.querySelector('#metaListsShownCount');
      if (!grid) return;
      const items = filterBundledLists(this.LISTS_BUNDLE.LISTS, {
        faction: this.listFactionFilter,
        detachment: this.listDetachmentFilter,
        alliance: this.alliance,
        placement: this.listPlacementFilter,
        diverseOnly: this.listDiverseOnly,
        query: this.listSearchQuery,
        factionAlliance: this._factionAllianceMap()
      });
      if (cntEl) cntEl.textContent = `${items.length} winning list${items.length === 1 ? '' : 's'} shown`;
      grid.innerHTML = this._renderListCardsHTML(items);
    }

    _renderGoldilocksRowsHTML(rows) {
      if (!rows.length) {
        return `<div class="meta-empty">No factions match your current filter.</div>`;
      }
      // Track scale: 30% -> 70% (so 45% = 37.5%, 50% = 50%, 55% = 62.5%)
      const minPct = 30;
      const maxPct = 70;
      const clampX = (v) => Math.max(0, Math.min(100, ((v - minPct) / (maxPct - minPct)) * 100));

      return rows.map((r, idx) => {
        const isSel = r.faction === this.selectedFaction;
        const posX = r.games > 0 ? clampX(r.activeWinRate) : 50;
        const barLeft = Math.min(50, posX);
        const barW = Math.abs(posX - 50);
        const deltaStr = r.games > 0 ? `${r.deltaFrom50 >= 0 ? '+' : ''}${r.deltaFrom50.toFixed(1)}%` : '—';
        const listCnt = this._getBundledListsForFaction(r.faction).length;
        return `
          <div class="meta-g-row ${isSel ? 'selected' : ''}" data-select-faction="${esc(r.faction)}" role="button" tabindex="0">
            <div class="meta-g-fac">
              <span class="meta-g-rank">#${idx + 1}</span>
              <img class="meta-fac-sprite" src="${this._factionSprite(r.faction, r.sprite)}" alt="${esc(r.faction)}" loading="lazy" />
              <div class="meta-g-name-wrap">
                <div class="meta-g-name">
                  ${esc(r.faction)}
                  ${r.lowSample ? `<span class="meta-low-n" title="Small GT sample (${r.games} games) — interpret with caution">Low N</span>` : ''}
                </div>
                <div class="meta-g-sub">
                  <span>${r.games.toLocaleString()}g · ${fmtPct(r.playShare)} field</span>
                  ${r.wins1st ? `<span class="meta-mini-win">🏆 ${r.wins1st}</span>` : ''}
                  <span class="meta-mini-t4">Top4: ${r.top4s}</span>
                </div>
              </div>
            </div>
            <div class="meta-g-track-cell">
              <div class="meta-g-track">
                <div class="meta-g-band" title="GW Goldilocks Balance Target: 45%–55%"></div>
                <div class="meta-g-mid"></div>
                ${r.games > 0 ? `
                  <div class="meta-g-bar" style="left:${barLeft}%;width:${Math.max(1.2, barW)}%;background:${r.tier.color};"></div>
                  <div class="meta-g-dot" style="left:${posX}%;background:${r.tier.color};"></div>
                ` : ''}
              </div>
            </div>
            <div class="meta-g-val">
              <span class="meta-wr-pill tier-${r.tier.id}">${r.games > 0 ? fmtPct(r.activeWinRate) : '—'}</span>
              <span class="meta-delta ${r.deltaFrom50 >= 0 ? 'pos' : 'neg'}">${deltaStr}</span>
              ${listCnt ? `<button type="button" class="btn btn-xs meta-inline-list-btn" data-faction-action="lists" data-faction="${esc(r.faction)}" title="Browse ${listCnt} tournament-winning ${esc(r.faction)} army lists">📜 ${listCnt}</button>` : ''}
            </div>
          </div>
        `;
      }).join('');
    }

    _renderLeaderboardRowsHTML(rows) {
      if (!rows.length) {
        return `<tr><td colspan="10" class="meta-empty">No factions match your search.</td></tr>`;
      }
      return rows.map((r, idx) => {
        const isSel = r.faction === this.selectedFaction;
        const listCnt = this._getBundledListsForFaction(r.faction).length;
        const overCls = r.overRepIndex >= 1.25 ? 'pos' : (r.overRepIndex > 0 && r.overRepIndex <= 0.75 ? 'neg' : '');
        return `
          <tr class="meta-lb-row ${isSel ? 'selected' : ''}" data-select-faction="${esc(r.faction)}">
            <td class="mono">${idx + 1}</td>
            <td>
              <div class="meta-lb-fac">
                <img class="meta-fac-sprite sm" src="${this._factionSprite(r.faction, r.sprite)}" alt="${esc(r.faction)}" loading="lazy" />
                <div>
                  <div class="meta-lb-name">${esc(r.faction)} ${r.lowSample ? '<span class="meta-low-n">Low N</span>' : ''}</div>
                  <div class="meta-lb-al">${esc(r.alliance)}</div>
                </div>
              </div>
            </td>
            <td class="mono">
              <span class="meta-wr-pill tier-${r.tier.id}">${r.games > 0 ? fmtPct(r.trueWinRate) : '—'}</span>
            </td>
            <td class="mono muted-cell">${r.games > 0 ? fmtPct(r.winRate) : '—'}</td>
            <td class="mono">${r.games.toLocaleString()} <span class="muted-cell">(${fmtPct(r.playShare)})</span></td>
            <td class="mono"><strong style="color:var(--primary);">${r.wins1st}</strong></td>
            <td class="mono">
              <strong>${r.top4s}</strong>
              <span class="muted-cell">(${fmtPct(r.top4Share)})</span>
            </td>
            <td class="mono"><span class="meta-overrep ${overCls}">${r.overRepIndex ? `${fmtNum(r.overRepIndex, 2)}×` : '—'}</span></td>
            <td class="mono">${r.tiwp} <span class="muted-cell">(${r.avgFirstLoss ? `R${fmtNum(r.avgFirstLoss, 1)}` : '—'})</span></td>
            <td class="meta-lb-actions">
              ${listCnt ? `<button type="button" class="btn btn-xs" data-faction-action="lists" data-faction="${esc(r.faction)}" title="Browse ${listCnt} Top-Finish lists">📜 ${listCnt}</button>` : ''}
              <button type="button" class="btn btn-xs" data-faction-action="codex" data-faction="${esc(r.faction)}" title="Open ${esc(r.faction)} Codex &amp; Detachments">🛡️ Codex</button>
              <button type="button" class="btn btn-xs" data-faction-action="arena" data-faction="${esc(r.faction)}" title="Load flagship ${esc(r.faction)} unit into Dice Arena">⚔️ Duel</button>
            </td>
          </tr>
        `;
      }).join('');
    }

    _renderFactionDetailInnerHTML(row) {
      if (!row) return '<div class="meta-empty">Select any faction to inspect its winning 11th Edition detachments and tournament army lists.</div>';
      const fCol = this._factionColor(row.faction);
      const maxDet = Math.max(1, ...row.topDetachments.map((d) => d.top4s));
      const bundledForFac = this._getBundledListsForFaction(row.faction);
      const diversePreview = filterBundledLists(this.LISTS_BUNDLE.LISTS, {
        faction: row.faction,
        diverseOnly: true,
        factionAlliance: this._factionAllianceMap()
      });
      const previewLists = diversePreview.length >= 4 ? diversePreview.slice(0, 6) : bundledForFac.slice(0, 6);
      const distinctDetCount = new Set(bundledForFac.map((x) => (x.detachment || '').trim()).filter(Boolean)).size;
      const distinctWinDetCount = new Set(bundledForFac.filter((x) => Number(x.ranking) === 1).map((x) => (x.detachment || '').trim()).filter(Boolean)).size;
      const bundledCountByDet = new Map();
      for (const it of bundledForFac) {
        if (it.detachment) bundledCountByDet.set(it.detachment, (bundledCountByDet.get(it.detachment) || 0) + 1);
      }

      return `
        <div class="meta-detail-head" style="border-left: 3px solid ${fCol};">
          <div class="meta-detail-id">
            <img class="meta-detail-sprite" src="${this._factionSprite(row.faction, row.sprite)}" alt="${esc(row.faction)}" />
            <div>
              <h3 class="meta-detail-title">
                ${esc(row.faction)}
                <span class="meta-wr-pill tier-${row.tier.id}">${row.games > 0 ? fmtPct(row.activeWinRate) : '—'} ${this.winMetric === 'trueWinRate' ? 'Real WR' : 'WR'}</span>
              </h3>
              <div class="meta-detail-sub">
                <span>${esc(row.alliance)}</span>
                <span>·</span>
                <span>${row.tier.label}</span>
                ${row.lowSample ? `<span>· <strong style="color:var(--warning);">Small GT Sample (${row.games} games)</strong></span>` : ''}
              </div>
            </div>
          </div>
          <div class="meta-detail-cta">
            <button type="button" class="btn btn-sm btn-primary" data-faction-action="codex" data-faction="${esc(row.faction)}">🛡️ Open Codex &amp; Build</button>
            <button type="button" class="btn btn-sm" data-faction-action="arena" data-faction="${esc(row.faction)}">⚔️ Duel in Arena</button>
            ${bundledForFac.length ? `<button type="button" class="btn btn-sm" data-faction-action="lists" data-faction="${esc(row.faction)}">📜 All ${bundledForFac.length} Lists</button>` : ''}
          </div>
        </div>

        <div class="meta-detail-stats">
          <div class="meta-mini-kpi">
            <div class="mk-lbl">Real Win % (No Mirrors)</div>
            <div class="mk-val tier-${row.tier.id}">${row.games > 0 ? fmtPct(row.trueWinRate) : '—'}</div>
            <div class="mk-sub">Overall: ${row.games > 0 ? fmtPct(row.winRate) : '—'} (${row.wins}W–${row.losses}L)</div>
          </div>
          <div class="meta-mini-kpi">
            <div class="mk-lbl">🏆 1st Wins / Top 4s</div>
            <div class="mk-val">${row.wins1st} <span class="mk-dim">/ ${row.top4s}</span></div>
            <div class="mk-sub">2nd: ${row.finishes2nd} · 3rd: ${row.finishes3rd} · 4th: ${row.finishes4th}</div>
          </div>
          <div class="meta-mini-kpi">
            <div class="mk-lbl">Over-Rep Index</div>
            <div class="mk-val">${row.overRepIndex ? `${fmtNum(row.overRepIndex, 2)}×` : '—'}</div>
            <div class="mk-sub">Top 4: ${fmtPct(row.top4Share)} vs Field: ${fmtPct(row.playShare)}</div>
          </div>
          <div class="meta-mini-kpi">
            <div class="mk-lbl">TiWP (4-0+) &amp; 1st Loss</div>
            <div class="mk-val">${row.tiwp} <span class="mk-dim">runs</span></div>
            <div class="mk-sub">${row.tiwpUndefeated} undefeated · Avg 1st loss Rd ${row.avgFirstLoss ? fmtNum(row.avgFirstLoss, 1) : '—'}</div>
          </div>
        </div>

        <div class="meta-detail-grid">
          <div class="meta-detail-col">
            <h4 class="meta-sec-title">📜 Top Winning 11th Ed Detachment Combos (${row.topDetachments.length})</h4>
            ${row.topDetachments.length ? `
              <div class="meta-det-bars">
                ${row.topDetachments.slice(0, 10).map((d) => {
                  const cntForDet = bundledCountByDet.get(d.name) || 0;
                  return `
                  <div class="meta-det-row ${cntForDet ? 'clickable' : ''}" ${cntForDet ? `data-det-jump="${esc(d.name)}" data-det-faction="${esc(row.faction)}" role="button" tabindex="0" title="Click to browse ${cntForDet} playable ${esc(d.name)} list${cntForDet === 1 ? '' : 's'}"` : ''}>
                    <div class="meta-det-row-top">
                      <span class="meta-det-name">${esc(d.name)}${cntForDet ? ` <span class="meta-det-list-tag">📜 ${cntForDet}</span>` : ''}</span>
                      <span class="meta-det-cnt">${d.wins1st ? `🏆 ${d.wins1st} · ` : ''}<strong>${d.top4s}</strong> Top 4${d.top4s === 1 ? '' : 's'}</span>
                    </div>
                    <div class="meta-det-track">
                      <div class="meta-det-fill" style="width:${Math.max(6, Math.round((d.top4s / maxDet) * 100))}%;background:${fCol};"></div>
                    </div>
                  </div>
                `;
                }).join('')}
              </div>
            ` : `<div class="meta-empty sm">No detachment breakdown recorded in this date window.</div>`}
          </div>

          <div class="meta-detail-col">
            <h4 class="meta-sec-title">🏆 Recent Winning Lists Across ${distinctDetCount} Different Detachments ${distinctWinDetCount ? `(🏆 ${distinctWinDetCount} 1st-Place)` : ''}</h4>
            ${previewLists.length ? `
              <div class="meta-compact-lists">
                ${previewLists.map((item) => {
                  const rk = formatRankBadge(item.ranking);
                  return `
                    <div class="meta-compact-list-card">
                      <div class="mcl-top">
                        <span class="meta-rank-badge ${rk.cls}">${rk.icon} ${rk.text}</span>
                        <strong class="mcl-player">${esc(item.player)}</strong>
                        <span class="mcl-rec mono">${esc(item.record || '')}</span>
                        <span class="mcl-date">${esc(item.date || '')}</span>
                      </div>
                      <div class="mcl-ev">${esc(item.event || 'GT Event')}${item.eventPlayers ? ` · ${item.eventPlayers}p` : ''}</div>
                      ${item.detachment ? `<div class="mcl-det">📜 ${esc(item.detachment)}</div>` : ''}
                      <div class="mcl-actions">
                        <button type="button" class="btn btn-xs btn-primary" data-list-action="play" data-list-id="${esc(item.listId)}">🛡️ Play in Battle Forge</button>
                        <button type="button" class="btn btn-xs" data-list-action="view" data-list-id="${esc(item.listId)}">📜 View</button>
                        <button type="button" class="btn btn-xs" data-list-action="copy" data-list-id="${esc(item.listId)}">📋 Copy</button>
                        <button type="button" class="btn btn-xs" data-list-action="txt" data-list-id="${esc(item.listId)}">💾 .TXT</button>
                        <button type="button" class="btn btn-xs" data-list-action="json" data-list-id="${esc(item.listId)}">📦 .JSON</button>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            ` : `<div class="meta-empty sm">No bundled tournament lists for this faction yet.</div>`}
          </div>
        </div>
      `;
    }

    _renderListCardsHTML(items) {
      if (!items.length) {
        return `<div class="meta-empty">No tournament army lists match your filter. Try clearing the search box or switching factions.</div>`;
      }
      return items.map((item) => {
        const rk = formatRankBadge(item.ranking);
        const fCol = this._factionColor(item.faction);
        const preview = extractUnitPreview(item.text, 5);
        return `
          <article class="meta-list-card" style="border-top: 2px solid ${fCol};">
            <div class="mlc-head">
              <img class="meta-fac-sprite" src="${this._factionSprite(item.faction)}" alt="${esc(item.faction)}" loading="lazy" />
              <div class="mlc-head-info">
                <div class="mlc-title-row">
                  <span class="meta-rank-badge ${rk.cls}">${rk.icon} ${rk.text}</span>
                  <strong class="mlc-player">${esc(item.player)}</strong>
                  ${item.record ? `<span class="mlc-rec mono">${esc(item.record)}</span>` : ''}
                </div>
                <div class="mlc-fac-line">
                  <span class="meta-fac-label" style="--fac-dark:${this._factionTextColor(item.faction, 'dark')};--fac-light:${this._factionTextColor(item.faction, 'light')};">${esc(item.faction)}</span>
                  <span>·</span>
                  <span>${esc(item.date || '')}</span>
                  ${item.eventPlayers ? `<span>· ${item.eventPlayers} players</span>` : ''}
                </div>
              </div>
            </div>
            <div class="mlc-event">
              ${item.eventUrl
                ? `<a href="${esc(item.eventUrl)}" target="_blank" rel="noopener noreferrer" class="meta-ext-link">${esc(item.event || 'GT Event')} ↗</a>`
                : esc(item.event || 'GT Event')}
            </div>
            ${item.detachment ? `<div class="meta-det-pill">📜 ${esc(item.detachment)}</div>` : ''}
            ${preview.length ? `
              <div class="mlc-preview">
                ${preview.map((u) => `<span class="mlc-unit-chip">${esc(u)}</span>`).join('')}
              </div>
            ` : ''}
            <div class="mlc-actions">
              <button type="button" class="btn btn-sm btn-primary" data-list-action="play" data-list-id="${esc(item.listId)}">🛡️ Play in Battle Forge</button>
              <button type="button" class="btn btn-sm" data-list-action="view" data-list-id="${esc(item.listId)}">📜 View List</button>
              <button type="button" class="btn btn-sm" data-list-action="copy" data-list-id="${esc(item.listId)}">📋 Copy</button>
              <button type="button" class="btn btn-sm" data-list-action="txt" data-list-id="${esc(item.listId)}">💾 .TXT</button>
              <button type="button" class="btn btn-sm" data-list-action="json" data-list-id="${esc(item.listId)}">📦 .JSON</button>
            </div>
          </article>
        `;
      }).join('');
    }

    _renderEventsViewHTML() {
      const events = (this.META && this.META.RECENT_EVENTS) || [];
      if (!events.length) return `<div class="meta-empty">No recent GT events found.</div>`;
      return `
        <div class="meta-events-grid">
          ${events.map((ev) => `
            <article class="meta-event-card">
              <div class="mev-head">
                <div>
                  <h3 class="mev-title">
                    ${ev.url
                      ? `<a href="${esc(ev.url)}" target="_blank" rel="noopener noreferrer" class="meta-ext-link">${esc(ev.name)} ↗</a>`
                      : esc(ev.name)}
                  </h3>
                  <div class="mev-sub">📅 ${esc(ev.date)} · 👥 ${ev.playerCount || '—'} players · 🎲 ${ev.rounds || 5} rounds</div>
                </div>
              </div>
              <div class="mev-podium">
                ${(ev.players || []).map((p) => {
                  const rk = formatRankBadge(p.ranking);
                  const hasList = Boolean(p.listId && this._getListById(p.listId));
                  return `
                    <div class="mev-slot">
                      <div class="mev-slot-top">
                        <span class="meta-rank-badge ${rk.cls}">${rk.icon} ${rk.text}</span>
                        <span class="mono mev-rec">${esc(p.record || '')}</span>
                      </div>
                      <div class="mev-slot-fac">
                        <img class="meta-fac-sprite sm" src="${this._factionSprite(p.faction)}" alt="${esc(p.faction)}" loading="lazy" />
                        <div>
                          <div class="mev-player">${esc(p.player)}</div>
                          <div class="mev-fname">${esc(p.faction)}</div>
                        </div>
                      </div>
                      ${p.detachment ? `<div class="mev-det">${esc(p.detachment)}</div>` : ''}
                      <div class="mev-slot-btns">
                        ${hasList ? `
                          <button type="button" class="btn btn-xs btn-primary" data-list-action="play" data-list-id="${esc(p.listId)}">🛡️ Play</button>
                          <button type="button" class="btn btn-xs" data-list-action="view" data-list-id="${esc(p.listId)}">📜 List</button>
                        ` : (p.listId ? `
                          <a class="btn btn-xs" href="https://40kstats.tabletopbattles.com/data/lists/${esc(p.listId)}.json" target="_blank" rel="noopener noreferrer">List ↗</a>
                        ` : '')}
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            </article>
          `).join('')}
        </div>
      `;
    }

    drawMatrixChart() {
      const canvas = this.container && this.container.querySelector('#metaMatrixCanvas');
      if (!canvas) return;
      const rect = canvas.parentElement ? canvas.parentElement.getBoundingClientRect() : { width: 800 };
      const width = Math.max(300, Math.floor(rect.width || 800));
      const height = width < 520 ? 340 : 440;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const theme = document.documentElement.getAttribute('data-theme') || 'dark';
      const isLight = theme === 'light';
      const isOled = theme === 'oled';
      const cbMode = document.documentElement.dataset.cb === '1';
      const bg = isLight ? '#faf5ea' : (isOled ? '#000000' : '#0b101b');
      const gridCol = isLight ? 'rgba(60,44,24,0.12)' : (isOled ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.08)');
      const textCol = isLight ? '#2b2012' : '#e5edf8';
      const mutedCol = isLight ? '#6e5c45' : '#8ea0bc';

      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      const { rows } = this._getFilteredOverviewRows();
      const active = rows.filter((r) => r.games > 0);
      const pad = { l: 48, r: 24, t: 28, b: 44 };
      const plotW = width - pad.l - pad.r;
      const plotH = height - pad.t - pad.b;

      const maxPlay = Math.max(9, Math.ceil((Math.max(...active.map((r) => r.playShare), 8) + 1) / 2) * 2);
      const minWR = 34;
      const maxWR = 66;
      const avgPlay = active.length ? active.reduce((s, r) => s + r.playShare, 0) / active.length : 3.6;

      const toX = (ps) => pad.l + (Math.max(0, Math.min(maxPlay, ps)) / maxPlay) * plotW;
      const toY = (wr) => pad.t + plotH - ((Math.max(minWR, Math.min(maxWR, wr)) - minWR) / (maxWR - minWR)) * plotH;

      // Shaded Goldilocks 45%-55% horizontal band
      const y55 = toY(55);
      const y45 = toY(45);
      ctx.fillStyle = cbMode
        ? (isLight ? 'rgba(0, 114, 178, 0.12)' : 'rgba(86, 180, 233, 0.12)')
        : (isLight ? 'rgba(16, 185, 129, 0.11)' : 'rgba(52, 211, 153, 0.09)');
      ctx.fillRect(pad.l, y55, plotW, y45 - y55);

      // Horizontal & vertical gridlines
      ctx.strokeStyle = gridCol;
      ctx.lineWidth = 1;
      for (const wr of [35, 40, 45, 50, 55, 60, 65]) {
        const y = toY(wr);
        ctx.beginPath();
        ctx.moveTo(pad.l, y);
        ctx.lineTo(pad.l + plotW, y);
        ctx.stroke();
        ctx.fillStyle = mutedCol;
        ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`${wr}%`, pad.l - 6, y + 4);
      }

      // 50% balance line & avg play vertical line
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = isLight ? 'rgba(180, 130, 30, 0.65)' : 'rgba(212, 166, 74, 0.55)';
      ctx.beginPath();
      ctx.moveTo(pad.l, toY(50));
      ctx.lineTo(pad.l + plotW, toY(50));
      ctx.stroke();

      const xAvg = toX(avgPlay);
      ctx.beginPath();
      ctx.moveTo(xAvg, pad.t);
      ctx.lineTo(xAvg, pad.t + plotH);
      ctx.stroke();
      ctx.restore();

      // X axis ticks
      for (let x = 0; x <= maxPlay; x += 2) {
        const px = toX(x);
        ctx.fillStyle = mutedCol;
        ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`${x}%`, px, pad.t + plotH + 16);
      }
      ctx.fillStyle = mutedCol;
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('GT Field Popularity (Play Share %)', pad.l + plotW / 2, height - 8);

      // Quadrant labels
      ctx.font = '700 10.5px system-ui, sans-serif';
      ctx.fillStyle = cbMode
        ? (isLight ? 'rgba(213, 94, 0, 0.78)' : 'rgba(213, 94, 0, 0.85)')
        : (isLight ? 'rgba(185, 28, 28, 0.55)' : 'rgba(248, 113, 113, 0.55)');
      ctx.textAlign = 'right';
      ctx.fillText('DOMINANT THREATS', pad.l + plotW - 8, pad.t + 16);
      ctx.fillStyle = isLight ? 'rgba(180, 120, 20, 0.65)' : 'rgba(251, 191, 36, 0.58)';
      ctx.textAlign = 'left';
      ctx.fillText('SLEEPER KILLERS', pad.l + 8, pad.t + 16);
      ctx.fillStyle = cbMode
        ? (isLight ? 'rgba(0, 114, 178, 0.72)' : 'rgba(86, 180, 233, 0.75)')
        : (isLight ? 'rgba(30, 90, 160, 0.55)' : 'rgba(56, 189, 248, 0.52)');
      ctx.textAlign = 'right';
      ctx.fillText('POPULAR STAPLES', pad.l + plotW - 8, pad.t + plotH - 8);
      ctx.textAlign = 'left';
      ctx.fillText('UNDERDOGS', pad.l + 8, pad.t + plotH - 8);

      // Plot bubbles (size = Top 4 finishes) with collision-free label placement
      const maxT4 = Math.max(1, ...active.map((r) => r.top4s));
      this.matrixPoints = [];
      // Reserve the 4 quadrant corner label boxes so bubble labels never collide with them on mobile or desktop
      const placedLabels = [
        { x1: pad.l, y1: pad.t, x2: pad.l + 115, y2: pad.t + 22 },
        { x1: pad.l + plotW - 125, y1: pad.t, x2: pad.l + plotW, y2: pad.t + 22 },
        { x1: pad.l, y1: pad.t + plotH - 20, x2: pad.l + 95, y2: pad.t + plotH },
        { x1: pad.l + plotW - 125, y1: pad.t + plotH - 20, x2: pad.l + plotW, y2: pad.t + plotH }
      ];
      const shortLabelFor = (fac) => fac
        .replace('Adeptus ', '')
        .replace('Adepta ', '')
        .replace('Chaos Space Marines', 'CSM')
        .replace('Astra Militarum', 'Guard')
        .replace('Genestealer Cults', 'GSC')
        .replace('Leagues of Votann', 'Votann')
        .replace("Emperor's Children", 'EC')
        .replace('Space Marines', 'Marines')
        .replace('Imperial Knights', 'Imp. Knights')
        .replace('Chaos Knights', 'Chaos Knights');

      // Draw all circles first so labels always sit crisply on top
      const sortedPts = active.map((r) => ({
        row: r,
        cx: toX(r.playShare),
        cy: toY(r.activeWinRate),
        rad: 6 + Math.sqrt(r.top4s / maxT4) * 14,
        col: this._factionColor(r.faction),
        isSel: r.faction === this.selectedFaction
      }));

      for (const pt of sortedPts) {
        ctx.beginPath();
        ctx.arc(pt.cx, pt.cy, pt.rad, 0, Math.PI * 2);
        ctx.fillStyle = pt.col;
        ctx.globalAlpha = pt.isSel ? 0.94 : 0.74;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.lineWidth = pt.isSel ? 2.6 : 1.25;
        ctx.strokeStyle = pt.isSel ? (isLight ? '#0f172a' : '#ffffff') : (isLight ? '#1f160c' : bg);
        ctx.stroke();
        this.matrixPoints.push(pt);
      }

      // Place non-overlapping labels (prioritize selected faction, highest Top 4s, and extremes)
      const labelOrder = sortedPts.slice().sort((a, b) =>
        (b.isSel ? 1 : 0) - (a.isSel ? 1 : 0)
        || (b.row.top4s - a.row.top4s)
        || (Math.abs(b.row.activeWinRate - 50) - Math.abs(a.row.activeWinRate - 50))
      );
      const overlaps = (box) => placedLabels.some((o) =>
        !(box.x2 < o.x1 || box.x1 > o.x2 || box.y2 < o.y1 || box.y1 > o.y2)
      );

      for (const pt of labelOrder) {
        const lbl = shortLabelFor(pt.row.faction);
        ctx.font = `${pt.isSel ? '700' : '600'} 10px system-ui, sans-serif`;
        const tw = ctx.measureText(lbl).width;
        const th = 12;
        const candidates = [
          { x: pt.cx, y: pt.cy - pt.rad - 5, align: 'center' },
          { x: pt.cx, y: pt.cy + pt.rad + 12, align: 'center' },
          { x: pt.cx + pt.rad + 5, y: pt.cy + 3, align: 'left' },
          { x: pt.cx - pt.rad - 5, y: pt.cy + 3, align: 'right' }
        ];
        for (const c of candidates) {
          const x1 = (c.align === 'center' ? c.x - tw / 2 : (c.align === 'right' ? c.x - tw : c.x)) - 2;
          const x2 = x1 + tw + 4;
          const y1 = c.y - th + 1;
          const y2 = c.y + 3;
          if (x1 < pad.l || x2 > pad.l + plotW || y1 < pad.t || y2 > pad.t + plotH) continue;
          const box = { x1, y1, x2, y2 };
          if (pt.isSel || !overlaps(box)) {
            placedLabels.push(box);
            ctx.textAlign = c.align;
            ctx.lineJoin = 'round';
            ctx.lineWidth = 3;
            ctx.strokeStyle = isLight ? 'rgba(252, 249, 242, 0.94)' : 'rgba(13, 20, 36, 0.94)';
            ctx.strokeText(lbl, c.x, c.y);
            ctx.fillStyle = textCol;
            ctx.fillText(lbl, c.x, c.y);
            break;
          }
        }
      }

      if (!canvas._metaBound) {
        canvas._metaBound = true;
        const tip = this.container.querySelector('#metaMatrixTooltip');
        const findHit = (clientX, clientY) => {
          const box = canvas.getBoundingClientRect();
          const mx = clientX - box.left;
          const my = clientY - box.top;
          let best = null;
          let bestD = Infinity;
          for (const pt of this.matrixPoints) {
            const d = Math.hypot(mx - pt.cx, my - pt.cy);
            if (d <= Math.max(20, pt.rad + 10) && d < bestD) { best = pt; bestD = d; }
          }
          return { best, mx, my };
        };
        const showBubbleTip = (best, mx, my) => {
          if (!tip) return;
          if (!best) {
            tip.style.display = 'none';
            canvas.style.cursor = 'default';
            return;
          }
          canvas.style.cursor = 'pointer';
          const r = best.row;
          tip.innerHTML = `
            <strong>${esc(r.faction)}</strong><br/>
            ${this.winMetric === 'trueWinRate' ? 'Real Win %' : 'Win %'}: <strong>${fmtPct(r.activeWinRate)}</strong> (${r.games} games)<br/>
            Field Share: <strong>${fmtPct(r.playShare)}</strong> · Top 4s: <strong>${r.top4s}</strong> (🏆 ${r.wins1st})<br/>
            <span style="opacity:0.75;">Tap bubble to inspect lists</span>
          `;
          tip.style.display = 'block';
          tip.style.left = `${Math.min(Math.max(8, canvas.clientWidth - 190), Math.max(8, mx + 12))}px`;
          tip.style.top = `${Math.min(Math.max(8, canvas.clientHeight - 92), Math.max(8, my - 56))}px`;
        };
        canvas.addEventListener('mousemove', (ev) => {
          const { best, mx, my } = findHit(ev.clientX, ev.clientY);
          showBubbleTip(best, mx, my);
        });
        canvas.addEventListener('mouseleave', () => {
          if (tip) tip.style.display = 'none';
        });
        canvas.addEventListener('touchstart', (ev) => {
          const t = ev.touches && ev.touches[0];
          if (!t) return;
          const { best, mx, my } = findHit(t.clientX, t.clientY);
          if (best) {
            showBubbleTip(best, mx, my);
            clearTimeout(canvas._tipTimer);
            canvas._tipTimer = setTimeout(() => { if (tip) tip.style.display = 'none'; }, 2400);
          }
        }, { passive: true });
        canvas.addEventListener('click', (ev) => {
          const { best } = findHit(ev.clientX, ev.clientY);
          if (best) {
            this.selectedFaction = best.row.faction;
            this.drawMatrixChart();
            const detail = this.container.querySelector('#metaMatrixDetailCard');
            if (detail) detail.innerHTML = this._renderFactionDetailInnerHTML(best.row);
          }
        });
      }
    }

    render() {
      if (!this.container) return;
      if (!this.META || !this.META.WINDOWS) {
        this.container.innerHTML = `<section class="card" style="padding:20px;">Meta stats data not loaded. Run <code>python tools/sync_40kstats.py</code>.</section>`;
        return;
      }

      const winObj = this.META.WINDOWS[this.windowId] || this.META.WINDOWS['90d'] || Object.values(this.META.WINDOWS)[0];
      const gtWeeks = this.META.GT_WEEKS || [];
      const gtWeek = gtWeeks.find((w) => w.id === this.gtWeekId) || gtWeeks[0];
      const { allRows, rows } = this._getFilteredOverviewRows();
      const summary = computeMetaSummary(allRows, winObj, gtWeek);
      const selectedRow = rows.find((r) => r.faction === this.selectedFaction)
        || allRows.find((r) => r.faction === this.selectedFaction)
        || rows[0];
      if (selectedRow) this.selectedFaction = selectedRow.faction;

      const totalListsCount = Object.keys((this.LISTS_BUNDLE && this.LISTS_BUNDLE.LISTS) || {}).length;
      const filteredLists = this.subTab === 'lists'
        ? filterBundledLists(this.LISTS_BUNDLE.LISTS, {
            faction: this.listFactionFilter,
            detachment: this.listDetachmentFilter,
            alliance: this.alliance,
            placement: this.listPlacementFilter,
            diverseOnly: this.listDiverseOnly,
            query: this.listSearchQuery,
            factionAlliance: this._factionAllianceMap()
          })
        : [];

      const listCountsByFac = {};
      const detMetaByName = new Map();
      for (const item of Object.values((this.LISTS_BUNDLE && this.LISTS_BUNDLE.LISTS) || {})) {
        if (item && item.faction) listCountsByFac[item.faction] = (listCountsByFac[item.faction] || 0) + 1;
        if (item && item.detachment && (this.listFactionFilter === 'ALL' || item.faction === this.listFactionFilter)) {
          const cur = detMetaByName.get(item.detachment) || { count: 0, wins1: 0 };
          cur.count++;
          if (Number(item.ranking) === 1) cur.wins1++;
          detMetaByName.set(item.detachment, cur);
        }
      }
      const detFilterOpts = Array.from(detMetaByName.entries()).sort((a, b) => (b[1].wins1 - a[1].wins1) || (b[1].count - a[1].count) || a[0].localeCompare(b[0]));

      const subBody = this.subTab === 'lists'
        ? `
          <div class="meta-toolbar">
            <label class="meta-ctrl-lbl">Faction
              <select id="selMetaListFaction">
                <option value="ALL" ${this.listFactionFilter === 'ALL' ? 'selected' : ''}>All 28 Factions (${totalListsCount} lists)</option>
                ${(this.META.FACTIONS || []).map((f) => `<option value="${esc(f)}" ${this.listFactionFilter === f ? 'selected' : ''}>${esc(f)} (${listCountsByFac[f] || 0})</option>`).join('')}
              </select>
            </label>
            <label class="meta-ctrl-lbl">Detachment
              <select id="selMetaListDetachment" style="max-width:260px;">
                <option value="ALL" ${this.listDetachmentFilter === 'ALL' ? 'selected' : ''}>All Detachments (${detFilterOpts.length} distinct)</option>
                ${detFilterOpts.map(([dn, info]) => `<option value="${esc(dn)}" ${this.listDetachmentFilter === dn ? 'selected' : ''}>${info.wins1 ? '🏆 ' : ''}${esc(dn)} (${info.count})</option>`).join('')}
              </select>
            </label>
            <div class="meta-pill-group">
              <button type="button" class="meta-pill ${this.listPlacementFilter === 'all' ? 'active' : ''}" data-meta-placement="all">All Top 4s</button>
              <button type="button" class="meta-pill ${this.listPlacementFilter === '1st' ? 'active' : ''}" data-meta-placement="1st">🏆 1st Place Only</button>
              <button type="button" class="meta-pill ${this.listDiverseOnly ? 'active' : ''}" data-meta-diverse="1" title="Show 1 most recent winning list per distinct detachment for maximum variety">✨ 1 Per Detachment</button>
            </div>
            <div class="meta-pill-group">
              ${['ALL', 'Imperium', 'Chaos', 'Xenos'].map((al) => `
                <button type="button" class="meta-pill ${this.alliance === al ? 'active' : ''}" data-meta-alliance="${al}">${al === 'ALL' ? 'All' : al}</button>
              `).join('')}
            </div>
            <input type="search" id="inpMetaListSearch" class="meta-search" value="${esc(this.listSearchQuery)}" placeholder="Search unit, detachment, player, event…" />
            <span id="metaListsShownCount" class="meta-shown-cnt">${filteredLists.length} winning list${filteredLists.length === 1 ? '' : 's'} shown</span>
          </div>
          <div id="metaListsGrid" class="meta-lists-grid">
            ${this._renderListCardsHTML(filteredLists)}
          </div>
        `
        : (this.subTab === 'events'
          ? this._renderEventsViewHTML()
          : (this.subTab === 'matrix'
            ? `
              <div class="meta-toolbar">
                <div class="meta-pill-group">
                  ${['ALL', 'Imperium', 'Chaos', 'Xenos'].map((al) => `
                    <button type="button" class="meta-pill ${this.alliance === al ? 'active' : ''}" data-meta-alliance="${al}">${al === 'ALL' ? 'All Armies' : al}</button>
                  `).join('')}
                </div>
                <span class="meta-matrix-hint">Bubble size = Top 4 Finishes (${esc(winObj.label)}). Shaded emerald band = GW 45%–55% Goldilocks Zone. Click any bubble to inspect its Top Finish Lists!</span>
              </div>
              <div class="meta-matrix-wrap">
                <canvas id="metaMatrixCanvas"></canvas>
                <div id="metaMatrixTooltip" class="chart-tooltip"></div>
              </div>
              <section id="metaMatrixDetailCard" class="meta-detail-card" style="margin-top:14px;">
                ${this._renderFactionDetailInnerHTML(selectedRow)}
              </section>
            `
            : `
              <!-- Overview Filters & Sort Toolbar -->
              <div class="meta-toolbar">
                <div class="meta-pill-group" role="group" aria-label="Alliance Filter">
                  ${['ALL', 'Imperium', 'Chaos', 'Xenos'].map((al) => `
                    <button type="button" class="meta-pill ${this.alliance === al ? 'active' : ''}" data-meta-alliance="${al}">${al === 'ALL' ? 'All (28)' : (al === 'Imperium' ? '🦅 Imperium' : (al === 'Chaos' ? '☠️ Chaos' : '👽 Xenos'))}</button>
                  `).join('')}
                </div>
                <div class="meta-pill-group" role="group" aria-label="Sort Factions">
                  <span class="meta-sort-lbl">Sort:</span>
                  ${[
                    ['winRate', 'Win %'],
                    ['top4s', 'Top 4s'],
                    ['wins1st', '🏆 1st'],
                    ['playShare', 'Field %'],
                    ['overRep', 'Over-Rep ×'],
                    ['tiwp', 'TiWP']
                  ].map(([k, lbl]) => `
                    <button type="button" class="meta-pill ${this.sortBy === k ? 'active' : ''}" data-meta-sort="${k}">${lbl}</button>
                  `).join('')}
                </div>
                <input type="search" id="inpMetaSearch" class="meta-search" value="${esc(this.searchQuery)}" placeholder="Filter faction or detachment…" />
              </div>

              <!-- Goldilocks Balance Zone Interactive Chart -->
              <section class="meta-panel">
                <div class="meta-panel-head">
                  <div>
                    <h3 class="meta-panel-title">⚖️ Goldilocks Balance Zone (${this.winMetric === 'trueWinRate' ? 'Mirror-Free Real Win %' : 'Overall GT Win %'})</h3>
                    <div class="meta-panel-sub">Shaded emerald zone = GW 45%–55% balanced target · Click any faction bar to inspect its winning 11th Ed detachments &amp; playable army lists</div>
                  </div>
                  <div class="meta-axis-legend">
                    <span class="leg-hot">● &gt;55% Hot</span>
                    <span class="leg-ok">● 45–55% Balanced</span>
                    <span class="leg-cold">● &lt;45% Low</span>
                  </div>
                </div>
                <div class="meta-g-scale-head">
                  <span>Faction &amp; GT Sample</span>
                  <div class="meta-g-scale-ticks">
                    <span>30%</span><span>45%</span><span class="mid">50%</span><span>55%</span><span>70%</span>
                  </div>
                  <span style="text-align:right;">Win % · Lists</span>
                </div>
                <div id="metaGoldilocksList" class="meta-g-list">
                  ${this._renderGoldilocksRowsHTML(rows)}
                </div>
              </section>

              <!-- Selected Faction Tactical Intel & Winning Lists Drawer -->
              <section id="metaFactionDetailCard" class="meta-detail-card">
                ${this._renderFactionDetailInnerHTML(selectedRow)}
              </section>

              <!-- Complete Sortable Tournament Leaderboard Table -->
              <section class="meta-panel">
                <div class="meta-panel-head">
                  <div>
                    <h3 class="meta-panel-title">📋 Complete 11th Edition Faction Power Leaderboard</h3>
                    <div class="meta-panel-sub">Combining GT Win Rates (${esc(gtWeek ? gtWeek.label : '')}) + Top 4 Finishes &amp; TiWP (${esc(winObj.label)}: ${esc(winObj.startDate)} → ${esc(winObj.endDate)})</div>
                  </div>
                </div>
                <div class="meta-table-wrap">
                  <table class="meta-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Faction</th>
                        <th title="Win rate with mirror matches removed">Real Win %</th>
                        <th title="Overall win percentage including mirrors">Overall %</th>
                        <th title="GT games recorded and percentage of field">Games (Field %)</th>
                        <th title="1st Place GT+ tournament wins">🏆 1st</th>
                        <th title="Total GT+ Top 4 podium finishes and share of all Top 4s">Top 4s (Share)</th>
                        <th title="Top 4 Share divided by Field Share (>1.00x = converts players to Top 4s above average)">Over-Rep</th>
                        <th title="Tournaments in Winning Position (4-0+ starts) and Average First Loss Round">TiWP (1st Loss)</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody id="metaLeaderboardBody">
                      ${this._renderLeaderboardRowsHTML(rows)}
                    </tbody>
                  </table>
                </div>
              </section>
            `));

      this.container.innerHTML = `
        <section class="card meta-shell">
          <!-- Meta Stats Command Header -->
          <div class="meta-header">
            <div class="meta-header-top">
              <div>
                <h2 class="meta-title">
                  📊 40K Competitive Meta Stats &amp; Top Finishes
                  <span class="edition-pill">Live Auto-Sync · ${esc(this.META.LATEST_EVENT_DATE || this.META.LAST_GAME_DATE)}</span>
                </h2>
                <div class="meta-subtitle">
                  Source: <a href="${esc(this.META.SOURCE_URL)}" target="_blank" rel="noopener noreferrer" class="meta-ext-link">40kstats.tabletopbattles.com ↗</a>
                  · Enhanced with Mirror-Free Goldilocks Balance Zone, Over-Rep Index, 11th Ed Multi-Detachment Combos &amp; ${totalListsCount} Playable Winning Army Lists
                </div>
              </div>
              <div class="meta-sync-box">
                <button type="button" id="btnMetaCheckSync" class="btn btn-sm">🔄 Check Latest Stats</button>
                <div id="metaSyncStatus" class="meta-sync-status">${esc(this.syncStatusText || `Auto-synced daily · Latest GT: ${this.META.LATEST_EVENT_DATE}`)}</div>
              </div>
            </div>

            <!-- Global Timeframe & GT Sample Selectors -->
            <div class="meta-global-controls">
              <div class="meta-ctrl-group">
                <span class="meta-ctrl-lbl-inline">Top Finishes Window:</span>
                <div class="meta-pill-group">
                  ${['30d', '90d', 'season'].map((wk) => {
                    const w = this.META.WINDOWS[wk];
                    return w ? `<button type="button" class="meta-pill ${this.windowId === wk ? 'active' : ''}" data-meta-window="${wk}">${esc(w.label)}</button>` : '';
                  }).join('')}
                </div>
              </div>

              <label class="meta-ctrl-lbl-select">GT Win Rate Sample:
                <select id="selMetaGtWeek">
                  ${gtWeeks.map((w) => `<option value="${esc(w.id)}" ${w.id === this.gtWeekId ? 'selected' : ''}>${esc(w.label)} · ${w.totalGames.toLocaleString()}g</option>`).join('')}
                </select>
              </label>

              <div class="meta-pill-group">
                <button type="button" class="meta-pill ${this.winMetric === 'trueWinRate' ? 'active' : ''}" data-meta-metric="trueWinRate" title="Win percentage with mirror matches removed">Real Win %</button>
                <button type="button" class="meta-pill ${this.winMetric === 'winRate' ? 'active' : ''}" data-meta-metric="winRate" title="Overall win percentage including mirror matches">Overall Win %</button>
              </div>
            </div>

            <!-- 5-Card Executive KPI Strip -->
            <div class="meta-kpi-grid">
              <div class="meta-kpi-card">
                <div class="mkpi-lbl">🔥 #1 GT Win Rate (N≥${LOW_SAMPLE_GAMES})</div>
                <div class="mkpi-val-row">
                  ${summary.wrLeader ? `<img class="meta-fac-sprite sm" src="${this._factionSprite(summary.wrLeader.faction, summary.wrLeader.sprite)}" alt="" />` : ''}
                  <span class="mkpi-val">${summary.wrLeader ? esc(summary.wrLeader.faction) : '—'}</span>
                </div>
                <div class="mkpi-sub">${summary.wrLeader ? `${fmtPct(summary.wrLeader.activeWinRate)} across ${summary.wrLeader.games.toLocaleString()} GT games` : 'No data'}</div>
              </div>

              <div class="meta-kpi-card">
                <div class="mkpi-lbl">👑 #1 Top 4 Finishes (${esc(winObj.label)})</div>
                <div class="mkpi-val-row">
                  ${summary.t4Leader ? `<img class="meta-fac-sprite sm" src="${this._factionSprite(summary.t4Leader.faction, summary.t4Leader.sprite)}" alt="" />` : ''}
                  <span class="mkpi-val">${summary.t4Leader ? esc(summary.t4Leader.faction) : '—'}</span>
                </div>
                <div class="mkpi-sub">${summary.t4Leader ? `${summary.t4Leader.top4s} Top 4s · 🏆 ${summary.t4Leader.wins1st} Event Wins (${fmtPct(summary.t4Leader.top4Share)})` : 'No data'}</div>
              </div>

              <div class="meta-kpi-card">
                <div class="mkpi-lbl">⚖️ Goldilocks Meta Health (45–55%)</div>
                <div class="mkpi-val">${summary.balancedCount} / ${summary.totalWithGames} <span style="color:var(--success);">(${summary.healthPct}%)</span></div>
                <div class="mkpi-sub">🔴 ${summary.hotCount} Hot (&gt;55%) · 🔵 ${summary.coldCount} Low (&lt;45%)</div>
              </div>

              <div class="meta-kpi-card">
                <div class="mkpi-lbl">🎯 Tournament Data Analyzed</div>
                <div class="mkpi-val">${summary.totalGtGames.toLocaleString()} <span class="mk-dim">GT games</span></div>
                <div class="mkpi-sub">${summary.totalEvents} GT+ Events · ${summary.totalTop4s.toLocaleString()} Top 4s · ${totalListsCount} Lists</div>
              </div>

              <div class="meta-kpi-card">
                <div class="mkpi-lbl">⚡ Highest Over-Rep Index</div>
                <div class="mkpi-val-row">
                  ${summary.overRepLeader ? `<img class="meta-fac-sprite sm" src="${this._factionSprite(summary.overRepLeader.faction, summary.overRepLeader.sprite)}" alt="" />` : ''}
                  <span class="mkpi-val">${summary.overRepLeader ? esc(summary.overRepLeader.faction) : '—'}</span>
                </div>
                <div class="mkpi-sub">${summary.overRepLeader ? `${fmtNum(summary.overRepLeader.overRepIndex, 2)}× (${fmtPct(summary.overRepLeader.top4Share)} Top4 ÷ ${fmtPct(summary.overRepLeader.playShare)} Field)` : 'No data'}</div>
              </div>
            </div>

            <!-- Plain-English Beginner Legend for Competitive 40K Metrics -->
            <details class="meta-beginner-drawer">
              <summary>💡 New to 40K Meta Stats? Click for a 30-second plain-English guide to every metric</summary>
              <div class="meta-beginner-grid">
                <div><strong>⚖️ Goldilocks Zone (45%–55%):</strong> Games Workshop's healthy balance target. Green = balanced, Red (&gt;55%) = dominating, Blue (&lt;45%) = struggling.</div>
                <div><strong>🎯 Real Win % (Mirror-Free):</strong> Removes mirror matches (same faction vs same faction) so you see true strength against the rest of the field.</div>
                <div><strong>⚡ Over-Rep Index (×):</strong> Top 4 Share ÷ Field Share. Above <code>1.00×</code> means players convert into Top 4 podiums better than average!</div>
                <div><strong>🏆 Playable GT Lists:</strong> Click <strong>🛡️ Play in Battle Forge</strong> on any winning list (across 202+ distinct detachments!) to inspect, edit, or duel its units.</div>
              </div>
            </details>

            <!-- Meta Workspace Inner Sub-Tabs -->
            <div class="bf-subtabs meta-subtabs" role="tablist">
              <button type="button" class="bf-subtab ${this.subTab === 'overview' ? 'active' : ''}" data-meta-tab="overview" role="tab">
                📊 Win Rates &amp; Leaderboard <span class="bf-tab-cnt">${allRows.length}</span>
              </button>
              <button type="button" class="bf-subtab ${this.subTab === 'lists' ? 'active' : ''}" data-meta-tab="lists" role="tab">
                🏆 Top Finish Army Lists <span class="bf-tab-cnt">${totalListsCount}</span>
              </button>
              <button type="button" class="bf-subtab ${this.subTab === 'events' ? 'active' : ''}" data-meta-tab="events" role="tab">
                📅 Recent GT Events <span class="bf-tab-cnt">${(this.META.RECENT_EVENTS || []).length}</span>
              </button>
              <button type="button" class="bf-subtab ${this.subTab === 'matrix' ? 'active' : ''}" data-meta-tab="matrix" role="tab">
                🧭 Meta Quadrant Matrix
              </button>
            </div>
          </div>

          <!-- Active Sub-Tab Content -->
          <div class="meta-body">
            ${subBody}
          </div>
        </section>
      `;

      if (this.subTab === 'matrix') {
        requestAnimationFrame(() => this.drawMatrixChart());
      }
    }
  }

  return {
    MetaStatsController,
    LOW_SAMPLE_GAMES,
    classifyWinTier,
    formatRankBadge,
    extractUnitPreview,
    buildFactionRows,
    sortFactionRows,
    computeMetaSummary,
    filterBundledLists
  };
}));
