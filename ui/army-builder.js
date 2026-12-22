/**
 * Warhammer 40,000 — 11th Edition Battle Forge Army Builder, Detachments & Stratagems Hub
 * Mirrors the official Warhammer 40,000 App workflow:
 *  - Build & validate armies (Incursion 1,000 / Strike Force 2,000 / Onslaught 3,000 pts)
 *  - Browse & choose official 11th Ed Detachments and read full Detachment & Army Rules
 *  - Inspect turn/phase color-coded Detachment & Core Stratagems (WHEN / TARGET / EFFECT)
 *  - Attach Detachment Enhancements to Characters & send any unit straight to the HD-2D Dice Arena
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
  const SM_CHAPTERS = new Set(['Blood Angels', 'Dark Angels', 'Space Wolves', 'Black Templars', 'Deathwatch']);
  const BATTLE_SIZES = [
    { id: 'incursion', label: 'Incursion', limit: 1000 },
    { id: 'strike-force', label: 'Strike Force', limit: 2000 },
    { id: 'onslaught', label: 'Onslaught', limit: 3000 }
  ];

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function normNameKey(faction, name) {
    return `${String(faction || '').toLowerCase()}|${String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '')}`;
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

  function isEpicHero(unit) {
    return (unit.keywords || []).some((k) => String(k).toUpperCase() === 'EPIC HERO');
  }

  function getDetachmentsForFaction(codex, faction) {
    const all = (codex && codex.DETACHMENTS) || [];
    if (!faction) return all;
    if (SM_CHAPTERS.has(faction)) {
      const own = all.filter((d) => d.faction === faction);
      const shared = all.filter((d) => d.faction === 'Space Marines' && d.isSpaceMarineCodex);
      return [...own, ...shared];
    }
    const direct = all.filter((d) => d.faction === faction);
    return direct.length ? direct : all.filter((d) => d.faction === 'Space Marines').slice(0, 6);
  }

  function getCostTiersForUnit(codex, unit) {
    if (!unit) return [{ models: 1, pts: 0 }];
    const map = (codex && codex.COST_TIERS) || {};
    const exact = map[normNameKey(unit.faction, unit.name)];
    if (exact && exact.length) return exact;
    // Try base Space Marines lookup for shared flagship units
    if (SM_CHAPTERS.has(unit.faction)) {
      const smTiers = map[normNameKey('Space Marines', unit.name)];
      if (smTiers && smTiers.length) return smTiers;
    }
    const m = Math.max(1, Number(unit.models) || 1);
    const p = Math.max(0, Number(unit.pts) || 0);
    return [{ models: m, pts: p }];
  }

  function computeEntryPoints(entry, unit, codex, detachment) {
    if (!unit) return 0;
    const tiers = getCostTiersForUnit(codex, unit);
    const matched = tiers.find((t) => t.models === entry.models);
    let basePts = 0;
    if (matched) {
      basePts = matched.pts;
    } else if (tiers.length) {
      const base = tiers[0];
      basePts = Math.round((base.pts / Math.max(1, base.models)) * Math.max(1, entry.models));
    } else {
      basePts = Number(unit.pts) || 0;
    }
    let enhPts = 0;
    if (entry.enhancementId && detachment) {
      const en = (detachment.enhancements || []).find((e) => e.id === entry.enhancementId);
      if (en) enhPts = Number(en.pts) || 0;
    }
    return basePts + enhPts;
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

  function validateArmy(army, catalogById, codex) {
    const issues = [];
    const dets = getDetachmentsForFaction(codex, army.faction);
    const detachment = dets.find((d) => d.id === army.detachmentId) || dets[0] || null;
    const sizeObj = BATTLE_SIZES.find((b) => b.id === army.battleSize) || BATTLE_SIZES[1];

    let totalPts = 0;
    let warlordCount = 0;
    let enhCount = 0;
    const seenEnh = new Set();
    const copyCounts = new Map();

    for (const entry of (army.entries || [])) {
      const unit = catalogById.get(entry.unitId);
      if (!unit) continue;
      totalPts += computeEntryPoints(entry, unit, codex, detachment);
      if (entry.isWarlord) warlordCount++;

      const curCopies = (copyCounts.get(unit.id) || 0) + 1;
      copyCounts.set(unit.id, curCopies);

      if (entry.enhancementId) {
        enhCount++;
        if (isEpicHero(unit)) {
          issues.push(`${unit.name} is an Epic Hero and cannot take Enhancements.`);
        }
        if (classifyUnitRole(unit) !== 'character') {
          issues.push(`${unit.name} is not a Character and cannot take Enhancements.`);
        }
        if (seenEnh.has(entry.enhancementId)) {
          issues.push('Duplicate Enhancement equipped (each Enhancement can only be taken once).');
        }
        seenEnh.add(entry.enhancementId);
        if (detachment && !(detachment.enhancements || []).some((e) => e.id === entry.enhancementId)) {
          issues.push(`${unit.name} has an Enhancement from another Detachment.`);
        }
      }
    }

    for (const [uid, cnt] of copyCounts.entries()) {
      const unit = catalogById.get(uid);
      if (!unit) continue;
      const role = classifyUnitRole(unit);
      if (isEpicHero(unit) && cnt > 1) {
        issues.push(`Epic Hero "${unit.name}" may only be included once (${cnt} in roster).`);
      } else if (role === 'battleline' || role === 'transport') {
        if (cnt > 6) issues.push(`"${unit.name}" exceeds the max 6 Battleline/Transport limit (${cnt}/6).`);
      } else if (cnt > 3) {
        issues.push(`"${unit.name}" exceeds the Rule of 3 limit (${cnt}/3).`);
      }
    }

    if (totalPts > sizeObj.limit) {
      issues.push(`Over Battle Size limit by ${totalPts - sizeObj.limit} pts (${totalPts} / ${sizeObj.limit} pts).`);
    }
    if (enhCount > 3) {
      issues.push(`Too many Enhancements equipped (${enhCount} / 3 max per army).`);
    }
    if ((army.entries || []).length > 0 && warlordCount === 0) {
      issues.push('No Warlord selected — assign a Character as your Warlord (👑).');
    } else if (warlordCount > 1) {
      issues.push(`Only 1 Warlord allowed (${warlordCount} currently marked).`);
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
      if (list.length > 2) {
        issues.push(`${uBg ? uBg.name : 'Unit'} has ${list.length} Leaders attached (max 2 even with Co-Leader rules).`);
      } else if (list.length === 2 && !list.some((x) => x.rule && x.rule.canCoLead)) {
        issues.push(`${uBg ? uBg.name : 'Unit'} has 2 Leaders attached, but neither has a Co-Leader attachment rule.`);
      }
    }

    return {
      totalPts,
      limit: sizeObj.limit,
      sizeLabel: sizeObj.label,
      detachment,
      enhCount,
      warlordCount,
      issues,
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
    const detName = v.detachment ? v.detachment.name : 'No Detachment';
    const lines = [
      `${army.name || 'Untitled Army'} (${v.totalPts} Points)`,
      `${army.faction}`,
      `${detName}`,
      `${v.sizeLabel} (${v.limit} Points)`,
      ''
    ];
    const sections = [
      { key: 'character', title: 'CHARACTERS' },
      { key: 'battleline', title: 'BATTLELINE' },
      { key: 'transport', title: 'DEDICATED TRANSPORTS' },
      { key: 'other', title: 'OTHER DATASHEETS' }
    ];
    for (const sec of sections) {
      const items = (army.entries || []).filter((e) => {
        const u = catalogById.get(e.unitId);
        return u && classifyUnitRole(u) === sec.key;
      });
      if (!items.length) continue;
      lines.push(sec.title);
      lines.push('');
      for (const e of items) {
        const u = catalogById.get(e.unitId);
        const pts = computeEntryPoints(e, u, codex, v.detachment);
        lines.push(`${u.name} (${pts} Points)`);
        lines.push(`  • ${e.models} model${e.models > 1 ? 's' : ''}`);
        if (e.isWarlord) lines.push('  • Warlord');
        if (e.enhancementId && v.detachment) {
          const en = (v.detachment.enhancements || []).find((x) => x.id === e.enhancementId);
          if (en) lines.push(`  • Enhancement: ${en.name} (+${en.pts} pts)`);
        }
        if (e.attachedToEntryId) {
          const bgE = (army.entries || []).find((x) => x.entryId === e.attachedToEntryId);
          const bgU = bgE && catalogById.get(bgE.unitId);
          if (bgU) lines.push(`  • Attached Leader → Leading ${bgU.name}`);
        }
        lines.push('');
      }
    }
    return lines.join('\n').trim();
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
    const dets = getDetachmentsForFaction(codex, army.faction);
    const det = dets.find((d) => d.id === army.detachmentId) || dets[0] || null;
    const entries = army.entries || [];
    const idxById = new Map(entries.map((e, i) => [e.entryId, i]));
    return {
      format: 'w40k-11th-army',
      version: 1,
      exportedAt: new Date().toISOString(),
      army: {
        name: army.name || 'Untitled Army',
        faction: army.faction || 'Space Marines',
        battleSize: army.battleSize || 'strike-force',
        detachmentId: det ? det.id : (army.detachmentId || null),
        detachmentName: det ? det.name : '',
        entries: entries.map((e) => {
          const u = catalogById ? catalogById.get(e.unitId) : null;
          const enh = (e.enhancementId && det)
            ? (det.enhancements || []).find((x) => x.id === e.enhancementId)
            : null;
          const attIdx = e.attachedToEntryId && idxById.has(e.attachedToEntryId)
            ? idxById.get(e.attachedToEntryId)
            : null;
          return {
            unitId: e.unitId,
            unitName: u ? u.name : '',
            models: Math.max(1, Number(e.models) || 1),
            isWarlord: Boolean(e.isWarlord),
            enhancementId: e.enhancementId || null,
            enhancementName: enh ? enh.name : null,
            attachedToIndex: attIdx
          };
        })
      }
    };
  }

  function exportAllArmiesToJson(armies, catalogById, codex) {
    return {
      format: 'w40k-11th-armies-bundle',
      version: 1,
      exportedAt: new Date().toISOString(),
      armies: (armies || []).map((a) => exportArmyToJson(a, catalogById, codex).army)
    };
  }

  function encodeArmyForShare(army) {
    const entries = army.entries || [];
    const idxById = new Map(entries.map((e, i) => [e.entryId, i]));
    const compact = {
      n: String(army.name || 'Shared Army').slice(0, 80),
      f: String(army.faction || 'Space Marines'),
      s: String(army.battleSize || 'strike-force'),
      d: String(army.detachmentId || ''),
      e: entries.map((e) => {
        const attIdx = e.attachedToEntryId && idxById.has(e.attachedToEntryId)
          ? idxById.get(e.attachedToEntryId)
          : -1;
        return [
          e.unitId,
          Math.max(1, Number(e.models) || 1),
          e.isWarlord ? 1 : 0,
          e.enhancementId || '',
          attIdx
        ];
      })
    };
    return utf8ToBase64Url(JSON.stringify(compact));
  }

  function normalizeLooseName(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/[’'`]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function findUnitByIdOrName(catalog, preferredFaction, unitId, unitName) {
    if (unitId) {
      const exact = catalog.find((u) => u.id === unitId);
      if (exact) return exact;
    }
    const target = normalizeLooseName(unitName);
    if (!target) return null;
    const isSameOrSm = (u) => {
      if (!preferredFaction) return true;
      if (u.faction === preferredFaction) return true;
      if (SM_CHAPTERS.has(preferredFaction) && u.faction === 'Space Marines') return true;
      return false;
    };
    const inFac = catalog.filter(isSameOrSm);
    return inFac.find((u) => normalizeLooseName(u.name) === target)
      || catalog.find((u) => normalizeLooseName(u.name) === target)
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
    const rawDetId = raw.detachmentId || raw.d || '';
    const rawDetName = raw.detachmentName || '';
    const det = dets.find((d) => d.id === rawDetId)
      || (rawDetName ? dets.find((d) => normalizeLooseName(d.name) === normalizeLooseName(rawDetName)) : null)
      || dets[0]
      || null;

    const rawEntries = Array.isArray(raw.entries) ? raw.entries : (Array.isArray(raw.e) ? raw.e : []);
    const built = [];
    const oldIdToNew = new Map();
    const pendingIndexLinks = [];
    const pendingOldIdLinks = [];

    for (let i = 0; i < rawEntries.length; i++) {
      const item = rawEntries[i];
      let unitId, unitName, models, isWarlord, enhId, enhName, attIdx, attOldId, oldEntryId;
      if (Array.isArray(item)) {
        [unitId, models, isWarlord, enhId, attIdx] = item;
        unitName = '';
        enhName = '';
        attOldId = null;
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
        oldEntryId = item.entryId || null;
      } else {
        continue;
      }

      const unit = findUnitByIdOrName(catalog, faction, unitId, unitName);
      if (!unit) {
        if (warnings) warnings.push(`Skipped unknown unit "${unitName || unitId || 'entry ' + (i + 1)}"`);
        built.push(null);
        continue;
      }

      let resolvedEnhId = null;
      if (det && (enhId || enhName)) {
        const enhObj = (det.enhancements || []).find((x) => x.id === enhId)
          || (enhName ? (det.enhancements || []).find((x) => normalizeLooseName(x.name) === normalizeLooseName(enhName)) : null);
        if (enhObj) resolvedEnhId = enhObj.id;
      }

      const newEntry = {
        entryId: 'e-' + Date.now().toString(36) + '-' + i.toString(36) + '-' + Math.random().toString(36).slice(2, 6),
        unitId: unit.id,
        models: Math.max(1, Math.min(30, Number(models) || unit.models || 1)),
        isWarlord: Boolean(isWarlord),
        enhancementId: resolvedEnhId,
        attachedToEntryId: null
      };
      if (oldEntryId) oldIdToNew.set(oldEntryId, newEntry.entryId);
      built.push(newEntry);
      if (typeof attIdx === 'number' && attIdx >= 0) pendingIndexLinks.push({ entry: newEntry, targetIdx: attIdx });
      if (attOldId) pendingOldIdLinks.push({ entry: newEntry, targetOldId: attOldId });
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

    const cleanEntries = built.filter(Boolean);
    // If imported list had no explicit faction matched, infer from first unit!
    if (!rawFac && cleanEntries.length) {
      const firstU = catalog.find((u) => u.id === cleanEntries[0].unitId);
      if (firstU) faction = firstU.faction;
    }

    return {
      id: 'army-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
      name: String(raw.name || raw.n || `Imported ${faction} Army`).trim() || `Imported ${faction} Army`,
      faction,
      battleSize,
      detachmentId: det ? det.id : null,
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

  function parseArmyFromText(text, catalog, codex) {
    const warnings = [];
    const rawLines = String(text || '').replace(/\r/g, '').split('\n').filter((l) => l.trim().length > 0);
    const lines = rawLines.map((l) => l.trim());
    if (!lines.length) throw new Error('Army text is empty.');

    const factions = Array.from(new Set((catalog || []).map((u) => u.faction).filter(Boolean)));
    const SECTION_HEADERS = new Set([
      'CHARACTERS', 'CHARACTER', 'BATTLELINE', 'DEDICATED TRANSPORTS', 'DEDICATED TRANSPORT',
      'OTHER DATASHEETS', 'ALLIED UNITS', 'FORTIFICATIONS', 'EPIC HEROES'
    ]);

    let name = '';
    let faction = '';
    let detachmentName = '';
    let battleSize = 'strike-force';

    // Scan header lines before first section header
    let bodyStart = 0;
    for (let i = 0; i < Math.min(lines.length, 8); i++) {
      const ln = lines[i];
      const upper = ln.toUpperCase().replace(/:$/, '').trim();
      if (SECTION_HEADERS.has(upper)) {
        bodyStart = i;
        break;
      }
      if (i === 0) {
        const mTitle = ln.match(/^(.+?)\s*\(\s*[\d,]+\s*(?:points|pts)\s*\)$/i);
        if (mTitle) {
          name = mTitle[1].trim();
          bodyStart = i + 1;
          continue;
        }
      }
      const matchedFac = factions.find((f) => normalizeLooseName(f) === normalizeLooseName(ln));
      if (matchedFac && !faction) {
        faction = matchedFac;
        bodyStart = i + 1;
        continue;
      }
      if (/(incursion|strike\s*force|onslaught)/i.test(ln)) {
        if (/incursion/i.test(ln)) battleSize = 'incursion';
        else if (/onslaught/i.test(ln)) battleSize = 'onslaught';
        else battleSize = 'strike-force';
        bodyStart = i + 1;
        continue;
      }
      // Check if line matches an official detachment name
      const detPool = faction ? getDetachmentsForFaction(codex, faction) : ((codex && codex.DETACHMENTS) || []);
      const matchedDet = detPool.find((d) => normalizeLooseName(d.name) === normalizeLooseName(ln));
      if (matchedDet && !detachmentName) {
        detachmentName = matchedDet.name;
        if (!faction) faction = matchedDet.faction;
        bodyStart = i + 1;
        continue;
      }
      // If first line didn't have "(X Points)" and wasn't a unit name, treat as Army Name
      if (i === 0 && !name && !findUnitByIdOrName(catalog, faction, null, ln)) {
        name = ln;
        bodyStart = i + 1;
      }
    }

    const entries = [];
    const leaderAttachments = []; // { leaderIdx, bgName }
    let current = null;

    for (let i = bodyStart; i < lines.length; i++) {
      const ln = lines[i];
      const upper = ln.toUpperCase().replace(/:$/, '').trim();
      if (SECTION_HEADERS.has(upper)) {
        current = null;
        continue;
      }
      if (/^exported\s+with\b/i.test(ln) || /^created\s+with\b/i.test(ln)) continue;

      const isSubWargearBullet = /^◦/.test(ln);
      const isBullet = /^[•\-\*◦]/.test(ln);
      if (isBullet && current) {
        const sub = ln.replace(/^[•\-\*◦]\s*/, '').trim();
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
        const mEnh = sub.match(/^enhancements?\s*:\s*(.+?)(?:\s*\(\+?\d+\s*pts?\))?$/i);
        if (mEnh) {
          current.enhancementName = mEnh[1].trim();
          continue;
        }
        const mAtt = sub.match(/^(?:attached\s+leader\s*[→\-:>]+\s*)?leading\s*:?\s*(.+)$/i);
        if (mAtt) {
          leaderAttachments.push({ leaderIdx: entries.length - 1, bgName: mAtt[1].trim() });
          continue;
        }
        // GW 40K App top-level model-breakdown bullets (e.g. "• 1x Intercessor Sergeant" + "• 9x Intercessor"), ignoring wargear sub-bullets ("◦ ...")!
        if (!isSubWargearBullet) {
          const mModelRow = sub.match(/^(\d+)\s*[x×]\s+(.+)$/i);
          if (mModelRow) {
            const label = mModelRow[2].toLowerCase();
            const looksLikeWargear = /\b(pistol|rifle|bolter|boltgun|sword|chainsword|fist|claw|klaw|gun|cannon|lance|melta|flamer|launcher|missile|grenade|shield|blade|weapon|choppa|shoota|slugga|axe|hammer|spear|staff|carbine|blaster|beamer|talons?|claws?)\b/i.test(label);
            if (!looksLikeWargear) {
              current._bulletModelSum = (current._bulletModelSum || 0) + parseInt(mModelRow[1], 10);
            }
          }
        }
        continue;
      }

      // Parse potential unit header line: "Intercessor Squad (80 Points)" or "5x Intercessor Squad (80 pts)"
      let qtyOverride = null;
      const mPts = ln.match(/\(\s*([\d,]+)\s*(?:points|pts)\s*\)\s*$/i);
      const parsedPts = mPts ? parseInt(mPts[1].replace(/,/g, ''), 10) : null;
      let candidate = ln.replace(/\s*\(\s*[\d,]+\s*(?:points|pts)\s*\)\s*$/i, '').trim();
      const mQty = candidate.match(/^(\d+)\s*[x×]\s+(.+)$/i);
      if (mQty) {
        qtyOverride = parseInt(mQty[1], 10);
        candidate = mQty[2].trim();
      }
      const unit = findUnitByIdOrName(catalog, faction, null, candidate);
      if (unit) {
        if (!faction) faction = unit.faction;
        const tiers = getCostTiersForUnit(codex, unit);
        // Official GW 40K App text lists include "(160 points)" without "• 10 models" — match exact or closest official cost tier!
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
          isWarlord: false,
          enhancementName: null,
          attachedToIndex: -1
        };
        entries.push(current);
      } else if (!isBullet && mPts) {
        warnings.push(`Could not match unit "${candidate}" in catalog.`);
        current = null;
      }
    }

    // Apply GW 40K App top-level model-bullet sums (e.g. "1x Sergeant + 9x Intercessor = 10") when no explicit "• X models" line appeared
    for (const en of entries) {
      if (!en._hasExplicitModels && en._bulletModelSum > 0) {
        en.models = Math.max(1, Math.min(30, en._bulletModelSum));
      }
      delete en._hasExplicitModels;
      delete en._bulletModelSum;
    }

    // Resolve text-based "Attached Leader -> Leading <Unit>" links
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

    if (!entries.length) {
      throw new Error('No recognizable Warhammer 40,000 units found. Paste an exported JSON, shared link, or 40K App army list.');
    }

    const army = hydrateNormalizedArmy({
      name: name || `Imported ${faction || '40K'} Roster`,
      faction: faction || 'Space Marines',
      battleSize,
      detachmentName,
      entries
    }, catalog, codex, warnings);
    return { armies: [army], warnings, formatDetected: 'text' };
  }

  function parseArmyImport(rawInput, catalog, codex) {
    const raw = String(rawInput || '').trim();
    if (!raw) throw new Error('Nothing to import — paste an army JSON, shared link, or 40K App text list.');

    // 1. Check for Share URL containing ?...army=<token> or #...army=<token>
    const urlMatch = raw.match(/[?&#]army=([A-Za-z0-9\-_]+)/);
    if (urlMatch) {
      const res = decodeSharedArmy(urlMatch[1], catalog, codex);
      return { armies: [res.army], warnings: res.warnings, formatDetected: 'share-link' };
    }

    // 2. Check for JSON (single army export, multi-army bundle, or raw army object)
    if (raw.startsWith('{') || raw.startsWith('[')) {
      const parsed = JSON.parse(raw);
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

    // 3. Bare share token (single base64url line that decodes to compact share JSON)
    if (/^[A-Za-z0-9\-_]{24,}$/.test(raw)) {
      try {
        const res = decodeSharedArmy(raw, catalog, codex);
        return { armies: [res.army], warnings: res.warnings, formatDetected: 'share-link' };
      } catch {
        // Fall through to text parser
      }
    }

    // 4. Official Warhammer 40K App / Battle Forge Text List
    return parseArmyFromText(raw, catalog, codex);
  }

  // =========================================================================
  // INTERACTIVE BATTLE FORGE UI CONTROLLER
  // =========================================================================
  class ArmyBuilderController {
    constructor(opts) {
      this.container = opts.container;
      this.badgeEl = opts.badgeEl || null;
      this.getCatalog = opts.getCatalog;
      this.getEnhancementCatalog = opts.getEnhancementCatalog;
      this.onSendToArena = opts.onSendToArena;
      this.onShareArmy = opts.onShareArmy || null;
      this.onOpenImportExport = opts.onOpenImportExport || null;
      this.onToast = opts.onToast || (() => {});
      this.CODEX = opts.codex || (typeof window !== 'undefined' ? window.W40K_CODEX : null);
      this.DATA = opts.data || (typeof window !== 'undefined' ? window.W40K_DATASHEETS : null);
      this.MODELS = opts.models || (typeof window !== 'undefined' ? window.W40K_MODELS : null);

      this.subTab = 'roster'; // 'roster' | 'detachment' | 'stratagems'
      this.catalogSearch = '';
      this.catalogRole = 'all'; // 'all' | 'character' | 'battleline' | 'transport' | 'other'
      this.includeSharedSM = true;
      this.expandedEntryIds = new Set();

      this.stratSource = 'all'; // 'all' | 'detachment' | 'core'
      this.stratPhase = 'all';  // 'all' | 'command' | 'movement' | 'shooting' | 'charge' | 'fight' | 'any'
      this.stratTurn = 'all';   // 'all' | 'turn-yours' | 'turn-opponent' | 'turn-either'
      this.stratSearch = '';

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
        entries.push({
          entryId: 'e-' + Math.random().toString(36).slice(2, 9),
          unitId: u.id,
          models: models || u.models || 1,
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
      // Combine starter Captain with Intercessor Squad to showcase Attached Units right away!
      if (entries.length >= 2 && cap && inter && canLeaderLeadUnit(this.CODEX, cap, inter)) {
        entries[0].attachedToEntryId = entries[1].entryId;
      }

      return {
        id: 'army-starter-sm',
        name: 'Ultramarines Strike Force',
        faction: 'Space Marines',
        battleSize: 'strike-force',
        detachmentId: gladius ? gladius.id : null,
        entries
      };
    }

    _loadArmies() {
      try {
        if (typeof window !== 'undefined' && window.localStorage) {
          const raw = window.localStorage.getItem(ARMIES_STORAGE_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed) && parsed.length > 0) return parsed;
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

    getActiveArmy() {
      return this.armies.find((a) => a.id === this.activeArmyId) || this.armies[0];
    }

    getShareUrl(baseUrl) {
      const army = this.getActiveArmy();
      const token = encodeArmyForShare(army);
      let base = baseUrl;
      if (!base) {
        if (typeof window !== 'undefined' && window.location && /^https?:$/i.test(window.location.protocol)) {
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
      this.subTab = 'roster';
      this._saveArmies();
      this.render();
      return res;
    }

    importSharedToken(token) {
      const cat = this.getCatalog() || [];
      const res = decodeSharedArmy(token, cat, this.CODEX);
      // Avoid creating duplicate copies if the exact same shared army is already in Saved Armies
      const sig = (a) => JSON.stringify({
        n: a.name,
        f: a.faction,
        d: a.detachmentId,
        e: (a.entries || []).map((x) => [x.unitId, x.models, x.isWarlord ? 1 : 0, x.enhancementId || ''])
      });
      const targetSig = sig(res.army);
      const existing = this.armies.find((a) => sig(a) === targetSig);
      if (existing) {
        this.activeArmyId = existing.id;
        this.subTab = 'roster';
        this.render();
        return { army: existing, deduplicated: true, warnings: res.warnings };
      }
      this.armies.unshift(res.army);
      this.activeArmyId = res.army.id;
      this.subTab = 'roster';
      this._saveArmies();
      this.render();
      return { army: res.army, deduplicated: false, warnings: res.warnings };
    }

    _syncTopBadge(validation) {
      if (!this.badgeEl) return;
      const v = validation || validateArmy(this.getActiveArmy(), this._getCatalogMap(), this.CODEX);
      this.badgeEl.textContent = `${v.totalPts.toLocaleString()} / ${v.limit.toLocaleString()} pts`;
      this.badgeEl.classList.toggle('over-limit', v.totalPts > v.limit);
    }

    _factionColor(faction) {
      return (this.DATA && this.DATA.FACTION_META[faction] && this.DATA.FACTION_META[faction].color) || '#d4a64a';
    }

    _getAvailableUnitsForFaction(faction) {
      const cat = this.getCatalog() || [];
      if (SM_CHAPTERS.has(faction) && this.includeSharedSM) {
        return cat.filter((u) => u.faction === faction || u.faction === 'Space Marines');
      }
      return cat.filter((u) => u.faction === faction);
    }

    _resolveEnhancementForArena(detEnh, faction) {
      if (!detEnh) return null;
      const enhCatalog = (this.getEnhancementCatalog && this.getEnhancementCatalog()) || [];
      const exact = enhCatalog.find((e) => e.id === detEnh.id)
        || enhCatalog.find((e) => e.name.toLowerCase() === detEnh.name.toLowerCase() && (e.faction === faction || e.faction === 'Space Marines'));
      if (exact) return exact;
      return {
        id: detEnh.id,
        name: detEnh.name,
        faction,
        pts: detEnh.pts || 0,
        role: 'both',
        phase: 'both',
        summary: 'Detachment Enhancement',
        description: detEnh.description || '',
        effect: {}
      };
    }

    _createNewArmy(faction) {
      const fac = faction || 'Adeptus Custodes';
      const dets = getDetachmentsForFaction(this.CODEX, fac);
      const army = {
        id: 'army-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 5),
        name: `New ${fac} Force`,
        faction: fac,
        battleSize: 'strike-force',
        detachmentId: dets[0] ? dets[0].id : null,
        entries: []
      };
      this.armies.unshift(army);
      this.activeArmyId = army.id;
      this._saveArmies();
      this.render();
      this.onToast(`🛡️ Created new ${fac} roster!`);
    }

    _addUnitToArmy(unitId) {
      const army = this.getActiveArmy();
      const map = this._getCatalogMap();
      const unit = map.get(unitId);
      if (!unit) return;
      const tiers = getCostTiersForUnit(this.CODEX, unit);
      const defaultModels = tiers[0] ? tiers[0].models : (unit.models || 1);
      const hasWarlord = (army.entries || []).some((e) => e.isWarlord);
      const autoWarlord = !hasWarlord && classifyUnitRole(unit) === 'character';
      army.entries.push({
        entryId: 'e-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
        unitId: unit.id,
        models: defaultModels,
        isWarlord: autoWarlord,
        enhancementId: null
      });
      this._saveArmies();
      this.render();
      this.onToast(`＋ Added ${unit.name} (${defaultModels} model${defaultModels > 1 ? 's' : ''}) to ${army.name}`);
    }

    _bindContainerEvents() {
      if (!this.container || typeof this.container.addEventListener !== 'function') return;

      this.container.addEventListener('click', (e) => {
        const army = this.getActiveArmy();
        const catMap = this._getCatalogMap();
        const dets = getDetachmentsForFaction(this.CODEX, army.faction);
        const activeDet = dets.find((d) => d.id === army.detachmentId) || dets[0] || null;

        // Sub-tab switch
        const tabBtn = e.target.closest('[data-bf-tab]');
        if (tabBtn) {
          this.subTab = tabBtn.dataset.bfTab;
          this.render();
          return;
        }

        // New / Delete / Export / Clear army buttons
        if (e.target.closest('#btnBfNewArmy')) {
          this._createNewArmy(army.faction);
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
          } else if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(url)
              .then(() => this.onToast(`🔗 Copied shareable phone link for "${army.name}"!`))
              .catch(() => this.onToast('Share URL ready.'));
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

        // Role filter pills
        const roleBtn = e.target.closest('[data-bf-role]');
        if (roleBtn) {
          this.catalogRole = roleBtn.dataset.bfRole;
          this.render();
          return;
        }

        // Include Codex SM toggle for SM chapters
        if (e.target.closest('#btnBfToggleSharedSM')) {
          this.includeSharedSM = !this.includeSharedSM;
          this.render();
          return;
        }

        // Add unit to roster
        const addBtn = e.target.closest('[data-bf-add-unit]');
        if (addBtn) {
          this._addUnitToArmy(addBtn.dataset.bfAddUnit);
          return;
        }

        // Roster entry actions: Warlord, Clone, Remove, Expand Stats, Send to Arena A/B
        const wlBtn = e.target.closest('[data-bf-warlord]');
        if (wlBtn) {
          const eid = wlBtn.dataset.bfWarlord;
          const target = army.entries.find((x) => x.entryId === eid);
          if (target) {
            const next = !target.isWarlord;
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
            army.entries.push({
              entryId: 'e-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
              unitId: orig.unitId,
              models: orig.models,
              isWarlord: false,
              enhancementId: null
            });
            this._saveArmies();
            this.render();
          }
          return;
        }

        const rmBtn = e.target.closest('[data-bf-remove]');
        if (rmBtn) {
          const rmId = rmBtn.dataset.bfRemove;
          army.entries = army.entries.filter((x) => x.entryId !== rmId);
          // Detach any Leaders that were attached to the removed Bodyguard
          for (const en of army.entries) {
            if (en.attachedToEntryId === rmId) en.attachedToEntryId = null;
          }
          this._saveArmies();
          this.render();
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
          const side = sendBtn.dataset.bfSend; // 'A' | 'B'
          const entry = army.entries.find((x) => x.entryId === sendBtn.dataset.bfEntry);
          const unit = entry && catMap.get(entry.unitId);
          if (entry && unit && typeof this.onSendToArena === 'function') {
            // If sending a Bodyguard with an attached Leader (or sending an attached Leader), send the COMBINED Attached Unit!
            let bgEntry = entry;
            let bgUnit = unit;
            let ldrEntry = army.entries.find((x) => x.attachedToEntryId === entry.entryId) || null;
            if (entry.attachedToEntryId) {
              const targetBg = army.entries.find((x) => x.entryId === entry.attachedToEntryId);
              if (targetBg && catMap.get(targetBg.unitId)) {
                bgEntry = targetBg;
                bgUnit = catMap.get(targetBg.unitId);
                ldrEntry = entry;
              }
            }
            const ldrUnit = ldrEntry ? catMap.get(ldrEntry.unitId) : null;
            const enhOwner = ldrEntry && ldrEntry.enhancementId ? ldrEntry : bgEntry;
            const detEnh = (enhOwner.enhancementId && activeDet)
              ? (activeDet.enhancements || []).find((x) => x.id === enhOwner.enhancementId)
              : null;
            const resolvedEnh = this._resolveEnhancementForArena(detEnh, army.faction);
            this.onSendToArena(side, bgUnit, bgEntry.models, resolvedEnh, activeDet, ldrUnit);
          }
          return;
        }

        // Select Detachment card in Detachments tab
        const detCard = e.target.closest('[data-bf-pick-det]');
        if (detCard) {
          const newDetId = detCard.dataset.bfPickDet;
          if (army.detachmentId !== newDetId) {
            army.detachmentId = newDetId;
            // Clear enhancements belonging to old detachment so roster stays valid
            const newDet = dets.find((d) => d.id === newDetId);
            const validEnhIds = new Set(((newDet && newDet.enhancements) || []).map((x) => x.id));
            for (const en of army.entries) {
              if (en.enhancementId && !validEnhIds.has(en.enhancementId)) en.enhancementId = null;
            }
            this._saveArmies();
            this.render();
            if (newDet) this.onToast(`📜 Active Detachment set to ${newDet.name}!`);
          }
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

        if (e.target.id === 'selBfArmySwitch') {
          this.activeArmyId = e.target.value;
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
            army.faction = nextFac;
            const dets = getDetachmentsForFaction(this.CODEX, nextFac);
            army.detachmentId = dets[0] ? dets[0].id : null;
            // Keep roster entries only if compatible (e.g. switching between SM & SM chapter), else clear cleanly
            const allowedIds = new Set(this._getAvailableUnitsForFaction(nextFac).map((u) => u.id));
            army.entries = (army.entries || []).filter((en) => allowedIds.has(en.unitId));
            const remainingEntryIds = new Set(army.entries.map((en) => en.entryId));
            for (const en of army.entries) {
              en.enhancementId = null;
              if (en.attachedToEntryId && !remainingEntryIds.has(en.attachedToEntryId)) {
                en.attachedToEntryId = null;
              }
            }
            this._saveArmies();
            this.render();
            this.onToast(`Switched army faction to ${nextFac}`);
          }
          return;
        }
        if (e.target.id === 'selBfDetachment') {
          army.detachmentId = e.target.value;
          const dets = getDetachmentsForFaction(this.CODEX, army.faction);
          const newDet = dets.find((d) => d.id === army.detachmentId);
          const validEnhIds = new Set(((newDet && newDet.enhancements) || []).map((x) => x.id));
          for (const en of army.entries) {
            if (en.enhancementId && !validEnhIds.has(en.enhancementId)) en.enhancementId = null;
          }
          this._saveArmies();
          this.render();
          if (newDet) this.onToast(`📜 Active Detachment: ${newDet.name}`);
          return;
        }

        // Roster size tier change
        if (e.target.dataset && e.target.dataset.bfTier) {
          const entry = army.entries.find((x) => x.entryId === e.target.dataset.bfTier);
          if (entry) {
            entry.models = Math.max(1, Math.min(30, parseInt(e.target.value, 10) || 1));
            this._saveArmies();
            this.render();
          }
          return;
        }

        // Roster enhancement change
        if (e.target.dataset && e.target.dataset.bfEnh) {
          const entry = army.entries.find((x) => x.entryId === e.target.dataset.bfEnh);
          if (entry) {
            entry.enhancementId = e.target.value || null;
            this._saveArmies();
            this.render();
          }
          return;
        }

        // Roster Leader -> Bodyguard attachment change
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
        if (e.target.id === 'inpBfUnitSearch') {
          this.catalogSearch = e.target.value;
          const listEl = this.container.querySelector('#bfCatalogList');
          if (listEl) listEl.innerHTML = this._renderCatalogItemsHTML(army);
          return;
        }
        if (e.target.id === 'inpBfStratSearch') {
          this.stratSearch = e.target.value;
          const gridEl = this.container.querySelector('#bfStratGrid');
          if (gridEl) gridEl.innerHTML = this._renderStratagemCardsHTML(army);
        }
      });
    }

    _renderCatalogItemsHTML(army) {
      const units = this._getAvailableUnitsForFaction(army.faction);
      const q = (this.catalogSearch || '').trim().toLowerCase();
      const countMap = new Map();
      for (const e of (army.entries || [])) countMap.set(e.unitId, (countMap.get(e.unitId) || 0) + 1);

      const filtered = units.filter((u) => {
        if (this.catalogRole !== 'all' && classifyUnitRole(u) !== this.catalogRole) return false;
        if (q) {
          return u.name.toLowerCase().includes(q)
            || (u.keywords || []).some((k) => k.toLowerCase().includes(q));
        }
        return true;
      });

      const roleOrder = { character: 0, battleline: 1, transport: 2, other: 3 };
      filtered.sort((a, b) => {
        const ra = roleOrder[classifyUnitRole(a)];
        const rb = roleOrder[classifyUnitRole(b)];
        if (ra !== rb) return ra - rb;
        return a.name.localeCompare(b.name);
      });

      if (!filtered.length) {
        return `<div class="empty-note">No matching units in ${esc(army.faction)}. Try clearing the search filter.</div>`;
      }

      return filtered.map((u) => {
        const tiers = getCostTiersForUnit(this.CODEX, u);
        const startM = tiers[0] ? tiers[0].models : (u.models || 1);
        const startPts = tiers[0] ? tiers[0].pts : (u.pts || 0);
        const role = classifyUnitRole(u);
        const roleTag = role === 'character' ? (isEpicHero(u) ? 'EPIC HERO' : 'CHARACTER')
          : (role === 'battleline' ? 'BATTLELINE' : (role === 'transport' ? 'TRANSPORT' : 'UNIT'));
        const spriteUrl = this.MODELS ? this.MODELS.getSpriteUrl(u.modelKey, u.customPhotoUrl) : null;
        const inArmy = countMap.get(u.id) || 0;

        return `
          <div class="bf-cat-row">
            <div class="bf-thumb">
              ${spriteUrl ? `<img src="${esc(spriteUrl)}" alt="${esc(u.name)}" loading="lazy" />` : ''}
            </div>
            <div class="bf-cat-info">
              <div class="bf-cat-name">
                <span>${esc(u.name)}</span>
                ${inArmy ? `<span class="bf-qty-pill">×${inArmy}</span>` : ''}
              </div>
              <div class="bf-cat-meta">
                <span class="bf-role-tag role-${role}">${roleTag}</span>
                <span>${startM}m · <strong>${startPts} pts</strong></span>
                <span class="bf-mini-stats">T${u.stats.T} · ${u.stats.Sv}+${u.stats.Inv ? `/${u.stats.Inv}++` : ''} · ${u.stats.W}W</span>
              </div>
            </div>
            <button type="button" class="btn btn-sm btn-primary bf-add-btn" data-bf-add-unit="${esc(u.id)}">＋ Add</button>
          </div>
        `;
      }).join('');
    }

    _renderRosterPaneHTML(army, validation) {
      const catMap = this._getCatalogMap();
      const det = validation.detachment;
      const usedEnhIds = new Set((army.entries || []).map((e) => e.enhancementId).filter(Boolean));
      const attachedLeadersByBg = new Map();
      for (const en of (army.entries || [])) {
        if (en.attachedToEntryId) {
          if (!attachedLeadersByBg.has(en.attachedToEntryId)) attachedLeadersByBg.set(en.attachedToEntryId, []);
          attachedLeadersByBg.get(en.attachedToEntryId).push(en);
        }
      }

      if (!army.entries.length) {
        return `
          <div class="empty-note" style="padding:32px 18px;">
            <div style="font-size:22px;margin-bottom:6px;">🛡️</div>
            <strong style="color:var(--fg);font-size:14px;">Your ${esc(army.faction)} Roster is Empty</strong>
            <div style="margin-top:4px;">Click <strong>＋ Add</strong> on units from the left catalog to muster your army, assign a Warlord, equip ${det ? esc(det.name) : 'Detachment'} Enhancements, and launch units straight into the HD-2D Dice Arena.</div>
          </div>
        `;
      }

      const groups = [
        { key: 'character', title: 'Characters', icon: '👑' },
        { key: 'battleline', title: 'Battleline', icon: '⚔️' },
        { key: 'transport', title: 'Dedicated Transports', icon: '🚀' },
        { key: 'other', title: 'Other Datasheets', icon: '🛡️' }
      ];

      return groups.map((g) => {
        const rows = army.entries.filter((e) => {
          const u = catMap.get(e.unitId);
          return u && classifyUnitRole(u) === g.key;
        });
        if (!rows.length) return '';
        const grpPts = rows.reduce((acc, e) => acc + computeEntryPoints(e, catMap.get(e.unitId), this.CODEX, det), 0);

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
                const totalPts = computeEntryPoints(e, u, this.CODEX, det);
                const spriteUrl = this.MODELS ? this.MODELS.getSpriteUrl(u.modelKey, u.customPhotoUrl) : null;
                const isChar = g.key === 'character';
                const canTakeEnh = isChar && !isEpicHero(u) && det && (det.enhancements || []).length > 0;
                const expanded = this.expandedEntryIds.has(e.entryId);
                const activeEnh = (e.enhancementId && det) ? (det.enhancements || []).find((x) => x.id === e.enhancementId) : null;

                // Leader <-> Bodyguard attachment metadata
                const ldrRule = isChar ? findLeaderRule(this.CODEX, u) : null;
                const eligibleBodies = (ldrRule && ldrRule.canLead && ldrRule.canLead.length)
                  ? army.entries.filter((bgE) => {
                      if (bgE.entryId === e.entryId) return false;
                      const bgU = catMap.get(bgE.unitId);
                      if (!bgU || !canLeaderLeadUnit(this.CODEX, u, bgU)) return false;
                      const curAttached = (attachedLeadersByBg.get(bgE.entryId) || []).filter((x) => x.entryId !== e.entryId);
                      if (curAttached.length === 0) return true;
                      if (curAttached.length === 1 && ldrRule.canCoLead) return true;
                      return false;
                    })
                  : [];
                const attachedToBgEntry = e.attachedToEntryId ? army.entries.find((x) => x.entryId === e.attachedToEntryId) : null;
                const attachedToBgUnit = attachedToBgEntry ? catMap.get(attachedToBgEntry.unitId) : null;
                const myAttachedLeaders = attachedLeadersByBg.get(e.entryId) || [];
                const combinedPts = totalPts + myAttachedLeaders.reduce((acc, le) => acc + computeEntryPoints(le, catMap.get(le.unitId), this.CODEX, det), 0);
                const isCombined = myAttachedLeaders.length > 0 || Boolean(attachedToBgUnit);

                return `
                  <div class="bf-roster-card ${e.isWarlord ? 'is-warlord' : ''} ${myAttachedLeaders.length ? 'has-attached-leader' : ''}">
                    <div class="bf-rc-top">
                      <div class="bf-thumb lg">
                        ${spriteUrl ? `<img src="${esc(spriteUrl)}" alt="${esc(u.name)}" />` : ''}
                      </div>
                      <div class="bf-rc-main">
                        <div class="bf-rc-title-row">
                          <strong class="bf-rc-name">${esc(u.name)}</strong>
                          ${e.isWarlord ? `<span class="bf-warlord-pill">👑 WARLORD</span>` : ''}
                          ${activeEnh ? `<span class="bf-enh-tag">★ ${esc(activeEnh.name)} (+${activeEnh.pts}pts)</span>` : ''}
                          ${attachedToBgUnit ? `<span class="bf-attached-pill">🔗 Leading: ${esc(attachedToBgUnit.name)}</span>` : ''}
                          ${myAttachedLeaders.length ? `<span class="bf-attached-pill">🔗 Attached Unit (${combinedPts} pts total)</span>` : ''}
                        </div>
                        <div class="bf-rc-controls">
                          ${tiers.length > 1 ? `
                            <label class="bf-inline-lbl">Size
                              <select data-bf-tier="${esc(e.entryId)}">
                                ${tiers.map((t) => `<option value="${t.models}" ${t.models === e.models ? 'selected' : ''}>${t.models} models · ${t.pts} pts</option>`).join('')}
                              </select>
                            </label>
                          ` : `<span class="bf-size-static">${e.models} model${e.models > 1 ? 's' : ''}</span>`}

                          ${canTakeEnh ? `
                            <label class="bf-inline-lbl">Enhancement
                              <select data-bf-enh="${esc(e.entryId)}">
                                <option value="">None</option>
                                ${(det.enhancements || []).map((en) => {
                                  const takenElsewhere = usedEnhIds.has(en.id) && e.enhancementId !== en.id;
                                  const capReached = validation.enhCount >= 3 && !e.enhancementId;
                                  return `<option value="${esc(en.id)}" ${e.enhancementId === en.id ? 'selected' : ''} ${(takenElsewhere || capReached) ? 'disabled' : ''}>${esc(en.name)} (+${en.pts} pts)${takenElsewhere ? ' [Used]' : ''}</option>`;
                                }).join('')}
                              </select>
                            </label>
                          ` : ''}

                          ${ldrRule ? (eligibleBodies.length || attachedToBgEntry ? `
                            <label class="bf-inline-lbl">🔗 Lead Unit
                              <select data-bf-attach="${esc(e.entryId)}">
                                <option value="">Unattached (Solo)</option>
                                ${eligibleBodies.map((bgE) => {
                                  const bgU = catMap.get(bgE.unitId);
                                  return `<option value="${esc(bgE.entryId)}" ${e.attachedToEntryId === bgE.entryId ? 'selected' : ''}>${esc(bgU.name)} (${bgE.models}m)</option>`;
                                }).join('')}
                              </select>
                            </label>
                          ` : `<span class="bf-leader-hint" title="Add one of these units to your roster to attach ${esc(u.name)}: ${esc(ldrRule.canLead.join(', '))}">🔗 Can lead: ${esc(ldrRule.canLead.slice(0, 3).join(', '))}${ldrRule.canLead.length > 3 ? ` +${ldrRule.canLead.length - 3}` : ''}</span>`) : ''}
                        </div>
                      </div>
                      <div class="bf-rc-pts-col">
                        <div class="bf-rc-pts">${totalPts} <span>PTS</span></div>
                      </div>
                    </div>

                    ${myAttachedLeaders.length ? `
                      <div class="bf-attached-banner">
                        ${myAttachedLeaders.map((le) => {
                          const lu = catMap.get(le.unitId);
                          if (!lu) return '';
                          const lSpr = this.MODELS ? this.MODELS.getSpriteUrl(lu.modelKey, lu.customPhotoUrl) : null;
                          const lRule = findLeaderRule(this.CODEX, lu);
                          const lBuffs = (lRule && lRule.leadBuffs ? lRule.leadBuffs : []).filter((b) => b.effect && Object.keys(b.effect).length);
                          const lEnh = (le.enhancementId && det) ? (det.enhancements || []).find((x) => x.id === le.enhancementId) : null;
                          return `
                            <div class="bf-ab-row">
                              <div class="bf-thumb" style="width:34px;height:34px;">${lSpr ? `<img src="${esc(lSpr)}" alt="${esc(lu.name)}" />` : ''}</div>
                              <div class="bf-ab-info">
                                <div><strong>👑 Led by ${esc(lu.name)}</strong>${lEnh ? ` <span class="bf-enh-tag">★ ${esc(lEnh.name)}</span>` : ''}</div>
                                <div class="bf-ab-buffs">${lBuffs.length ? lBuffs.map((b) => `<span>★ ${esc(b.name)}: ${esc(b.summary)}</span>`).join(' · ') : 'Combined weapons, keywords &amp; Bodyguard wound screen'}</div>
                              </div>
                              <button type="button" class="btn btn-sm" data-bf-detach-leader="${esc(le.entryId)}" style="color:var(--danger);">✕ Detach</button>
                            </div>
                          `;
                        }).join('')}
                      </div>
                    ` : ''}

                    <div class="bf-rc-actions">
                      <div class="bf-rc-act-left">
                        ${isChar ? `<button type="button" class="btn btn-sm ${e.isWarlord ? 'btn-primary' : ''}" data-bf-warlord="${esc(e.entryId)}" title="Toggle Army Warlord">👑 ${e.isWarlord ? 'Warlord' : 'Set Warlord'}</button>` : ''}
                        ${attachedToBgEntry ? `<button type="button" class="btn btn-sm" data-bf-detach-leader="${esc(e.entryId)}" style="color:var(--danger);">🔗 Detach</button>` : ''}
                        <button type="button" class="btn btn-sm" data-bf-expand="${esc(e.entryId)}">${expanded ? '▴ Hide Stats' : '▾ Stats & Weapons'}</button>
                        <button type="button" class="btn btn-sm bf-arena-btn" data-bf-send="A" data-bf-entry="${esc(e.entryId)}" title="Load ${isCombined ? 'combined Attached Unit (Bodyguard + Leader + Enhancement)' : 'this unit'} straight into Unit A in the HD-2D Dice Arena">${isCombined ? '⚔️ Send Combined → A' : '⚔️ Send to Unit A'}</button>
                        <button type="button" class="btn btn-sm bf-arena-btn def" data-bf-send="B" data-bf-entry="${esc(e.entryId)}" title="Load ${isCombined ? 'combined Attached Unit (Bodyguard + Leader + Enhancement)' : 'this unit'} straight into Unit B in the HD-2D Dice Arena">${isCombined ? '🛡️ Send Combined → B' : '🛡️ Send to Unit B'}</button>
                      </div>
                      <div class="bf-rc-act-right">
                        ${!isEpicHero(u) ? `<button type="button" class="btn btn-sm" data-bf-clone="${esc(e.entryId)}" title="Add another copy of this unit">＋1</button>` : ''}
                        <button type="button" class="btn btn-sm bf-rm-btn" data-bf-remove="${esc(e.entryId)}" title="Remove unit from roster">✕</button>
                      </div>
                    </div>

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
                        <div class="bf-mini-weapons">
                          ${(u.weapons || []).filter((w) => w.active).slice(0, 6).map((w) => `
                            <div class="bf-mw-row">
                              <span class="phase-tag ${w.phase === 'shooting' ? 'shoot' : 'fight'}">${w.phase === 'shooting' ? 'R' : 'M'}</span>
                              <strong>${esc(w.name)}</strong>
                              <span class="bf-mw-nums">${esc(w.range)} · A${esc(w.A)} · ${w.skill ? w.skill + '+' : 'Auto'} · S${w.S} · AP${w.AP} · D${esc(w.D)}</span>
                            </div>
                          `).join('')}
                        </div>
                        ${activeEnh ? `
                          <div class="bf-enh-detail-box">
                            <strong>★ ${esc(activeEnh.name)} (${activeEnh.pts} pts):</strong> ${esc(activeEnh.description)}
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

    _renderDetachmentTabHTML(army, validation) {
      const dets = getDetachmentsForFaction(this.CODEX, army.faction);
      const activeDet = validation.detachment;
      const armyRules = (this.CODEX && this.CODEX.ARMY_RULES && this.CODEX.ARMY_RULES[army.faction]) || [];
      const fCol = this._factionColor(army.faction);

      // Track which roster characters currently hold each detachment enhancement
      const catMap = this._getCatalogMap();
      const holderByEnh = new Map();
      for (const e of (army.entries || [])) {
        if (e.enhancementId) {
          const u = catMap.get(e.unitId);
          if (u) holderByEnh.set(e.enhancementId, u.name);
        }
      }

      return `
        <div class="bf-codex-layout">
          <!-- Left / Top: Official Army Rules & Active Detachment Full Rules -->
          <div class="bf-codex-main">
            ${activeDet ? `
              <section class="bf-codex-card active-det-card" style="border-top-color:${fCol}">
                <div class="bf-codex-head">
                  <div>
                    <div class="bf-codex-kicker" style="color:${fCol}">${esc(army.faction)} · ACTIVE DETACHMENT</div>
                    <h3 class="bf-codex-title">${esc(activeDet.name)}</h3>
                  </div>
                  <button type="button" class="btn btn-primary btn-sm" data-bf-tab="stratagems">⚡ View ${activeDet.stratagems.length} Stratagems →</button>
                </div>

                <div class="bf-det-rules-stack">
                  ${(activeDet.rules || []).map((r) => `
                    <div class="bf-rule-block">
                      <div class="bf-rule-name">📜 ${esc(r.name)}</div>
                      ${r.legend ? `<div class="bf-rule-lore">${esc(r.legend)}</div>` : ''}
                      <div class="bf-rule-body">${formatRichHtml(r.description)}</div>
                    </div>
                  `).join('')}
                </div>

                <div class="bf-subhead" style="margin-top:14px;">
                  <span>★ Detachment Enhancements (${(activeDet.enhancements || []).length})</span>
                  <span style="font-size:11px;color:var(--muted);">Equip on Characters in Battle Forge (max 3 per army)</span>
                </div>
                <div class="bf-enh-grid">
                  ${(activeDet.enhancements || []).length ? activeDet.enhancements.map((en) => {
                    const holder = holderByEnh.get(en.id);
                    return `
                      <div class="bf-enh-codex-card ${holder ? 'equipped' : ''}">
                        <div class="bf-enh-codex-top">
                          <strong>${esc(en.name)}</strong>
                          <span class="bf-pts-badge">${en.pts} PTS</span>
                        </div>
                        ${holder ? `<div class="bf-enh-holder">Equipped on: <strong>${esc(holder)}</strong></div>` : ''}
                        <div class="bf-rule-body sm">${formatRichHtml(en.description)}</div>
                      </div>
                    `;
                  }).join('') : `<div class="empty-note">No enhancements listed for this detachment.</div>`}
                </div>
              </section>
            ` : `<div class="empty-note">No official detachments found for ${esc(army.faction)}.</div>`}

            <!-- Official Faction Army Rules -->
            <section class="bf-codex-card">
              <div class="bf-codex-head">
                <div>
                  <div class="bf-codex-kicker">OFFICIAL 11TH EDITION ARMY RULES</div>
                  <h3 class="bf-codex-title">${esc(army.faction)} Faction Abilities</h3>
                </div>
              </div>
              <div class="bf-det-rules-stack">
                ${armyRules.length ? armyRules.map((ar) => `
                  <div class="bf-rule-block">
                    <div class="bf-rule-name">⚔️ ${esc(ar.name)}</div>
                    ${ar.legend ? `<div class="bf-rule-lore">${esc(ar.legend)}</div>` : ''}
                    <div class="bf-rule-body">${formatRichHtml(ar.description)}</div>
                  </div>
                `).join('') : `<div class="empty-note">Select a faction above to view its official Army Rules.</div>`}
              </div>
            </section>
          </div>

          <!-- Right Sidebar: Choose / Compare All Detachments for This Faction -->
          <aside class="bf-det-picker-rail">
            <div class="bf-subhead" style="margin-top:0;">
              <span>Choose Detachment (${dets.length})</span>
              <span style="font-size:11px;color:var(--muted);">Click to switch</span>
            </div>
            <div class="bf-det-picker-list">
              ${dets.map((d) => {
                const isAct = activeDet && activeDet.id === d.id;
                const firstRule = (d.rules && d.rules[0]) ? d.rules[0].name : 'Detachment Rule';
                const chapBadge = SM_CHAPTERS.has(army.faction)
                  ? (d.faction === army.faction ? `<span class="bf-chap-pill own">${esc(army.faction)}</span>` : `<span class="bf-chap-pill">Codex SM</span>`)
                  : '';
                return `
                  <button type="button" class="bf-det-pick-card ${isAct ? 'active' : ''}" data-bf-pick-det="${esc(d.id)}">
                    <div class="bf-dp-top">
                      <strong>${esc(d.name)}</strong>
                      ${isAct ? `<span class="bf-active-tag">ACTIVE</span>` : chapBadge}
                    </div>
                    <div class="bf-dp-rule">${esc(firstRule)}</div>
                    <div class="bf-dp-counts">⚡ ${d.stratagems.length} Stratagems · ★ ${d.enhancements.length} Enhancements</div>
                  </button>
                `;
              }).join('')}
            </div>
          </aside>
        </div>
      `;
    }

    _renderStratagemCardsHTML(army) {
      const dets = getDetachmentsForFaction(this.CODEX, army.faction);
      const activeDet = dets.find((d) => d.id === army.detachmentId) || dets[0] || null;
      const detStrats = (activeDet && activeDet.stratagems ? activeDet.stratagems : []).map((s) => ({
        ...s,
        sourceLabel: activeDet.name,
        isCore: false
      }));
      const coreStrats = ((this.CODEX && this.CODEX.CORE_STRATAGEMS) || []).map((s) => ({
        ...s,
        sourceLabel: 'Core (11th Ed)',
        isCore: true
      }));

      let list = this.stratSource === 'detachment' ? detStrats
        : (this.stratSource === 'core' ? coreStrats : [...detStrats, ...coreStrats]);

      const q = (this.stratSearch || '').trim().toLowerCase();
      list = list.filter((s) => {
        if (!matchPhaseFilter(s.phase, this.stratPhase)) return false;
        if (!matchTurnFilter(s.turn, this.stratTurn)) return false;
        if (q) {
          const hay = `${s.name} ${s.type} ${s.phase} ${s.when} ${s.target} ${s.effect} ${s.restrictions} ${s.sourceLabel}`.toLowerCase();
          return hay.includes(q);
        }
        return true;
      });

      if (!list.length) {
        return `<div class="empty-note" style="grid-column:1 / -1;">No Stratagems match your current Phase / Turn / Search filters.</div>`;
      }

      return list.map((s) => {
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
      }).join('');
    }

    _renderStratagemsTabHTML(army, validation) {
      const det = validation.detachment;
      const detCount = det ? (det.stratagems || []).length : 0;
      const coreCount = ((this.CODEX && this.CODEX.CORE_STRATAGEMS) || []).length;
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
        <div class="bf-strat-toolbar">
          <div class="bf-strat-row">
            <div class="tab-strip">
              <button type="button" class="tab-btn ${this.stratSource === 'all' ? 'active' : ''}" data-bf-strat-src="all">All (${detCount + coreCount})</button>
              <button type="button" class="tab-btn ${this.stratSource === 'detachment' ? 'active' : ''}" data-bf-strat-src="detachment">${det ? esc(det.name) : 'Detachment'} (${detCount})</button>
              <button type="button" class="tab-btn ${this.stratSource === 'core' ? 'active' : ''}" data-bf-strat-src="core">Core 11th Ed (${coreCount})</button>
            </div>
            <input type="text" id="inpBfStratSearch" class="bf-search-input" value="${esc(this.stratSearch)}" placeholder="Search stratagems (e.g. Lance, Overwatch, Mortal, Fight)…" aria-label="Search Stratagems" />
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

    render() {
      if (!this.container) return;
      const army = this.getActiveArmy();
      const cat = this.getCatalog() || [];
      const catMap = this._getCatalogMap();
      const validation = validateArmy(army, catMap, this.CODEX);
      this._syncTopBadge(validation);

      const factions = Array.from(new Set(cat.map((u) => u.faction || 'Custom'))).sort();
      const dets = getDetachmentsForFaction(this.CODEX, army.faction);
      const activeDet = validation.detachment;
      const fCol = this._factionColor(army.faction);
      const pctFill = Math.min(100, Math.round((validation.totalPts / Math.max(1, validation.limit)) * 100));
      const overBudget = validation.totalPts > validation.limit;
      const detCount = activeDet ? (activeDet.stratagems || []).length : 0;
      const coreCount = ((this.CODEX && this.CODEX.CORE_STRATAGEMS) || []).length;

      // Group SM chapter detachments cleanly in the top Detachment dropdown
      let detOptionsHtml = '';
      if (SM_CHAPTERS.has(army.faction)) {
        const own = dets.filter((d) => d.faction === army.faction);
        const shared = dets.filter((d) => d.faction !== army.faction);
        if (own.length) {
          detOptionsHtml += `<optgroup label="${esc(army.faction)} Chapter Detachments">` +
            own.map((d) => `<option value="${esc(d.id)}" ${activeDet && activeDet.id === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('') +
            `</optgroup>`;
        }
        if (shared.length) {
          detOptionsHtml += `<optgroup label="Codex: Space Marines Detachments">` +
            shared.map((d) => `<option value="${esc(d.id)}" ${activeDet && activeDet.id === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('') +
            `</optgroup>`;
        }
      } else {
        detOptionsHtml = dets.map((d) => `<option value="${esc(d.id)}" ${activeDet && activeDet.id === d.id ? 'selected' : ''}>${esc(d.name)}</option>`).join('');
      }

      const mainBody = this.subTab === 'detachment'
        ? this._renderDetachmentTabHTML(army, validation)
        : (this.subTab === 'stratagems'
          ? this._renderStratagemsTabHTML(army, validation)
          : `
            <!-- Active Detachment Quick Summary Strip -->
            ${activeDet ? `
              <div class="bf-active-det-banner" style="border-left-color:${fCol}">
                <div class="bf-adb-text">
                  <span class="bf-adb-lbl">ACTIVE DETACHMENT:</span>
                  <strong>${esc(activeDet.name)}</strong>
                  ${activeDet.rules && activeDet.rules[0] ? `<span class="bf-adb-rule">— ${esc(activeDet.rules[0].name)}</span>` : ''}
                </div>
                <div class="bf-adb-actions">
                  <button type="button" class="btn btn-sm" data-bf-tab="detachment">📜 Detachment Rules</button>
                  <button type="button" class="btn btn-sm" data-bf-tab="stratagems">⚡ ${detCount} Stratagems</button>
                </div>
              </div>
            ` : ''}

            <div class="bf-forge-grid">
              <!-- LEFT: ADD UNITS CATALOG -->
              <section class="bf-pane">
                <div class="bf-pane-head">
                  <strong>Add Units — ${esc(army.faction)}</strong>
                  ${SM_CHAPTERS.has(army.faction) ? `
                    <button type="button" id="btnBfToggleSharedSM" class="toggle-chip ${this.includeSharedSM ? 'on' : ''}" style="padding:3px 8px;font-size:11px;">
                      <span class="dot"></span> + Codex Space Marines
                    </button>
                  ` : ''}
                </div>
                <div class="bf-cat-filters">
                  <input type="text" id="inpBfUnitSearch" class="bf-search-input" value="${esc(this.catalogSearch)}" placeholder="Search ${esc(army.faction)} units or keywords…" aria-label="Search faction units" />
                  <div class="bf-pill-group">
                    ${[
                      ['all', 'All'],
                      ['character', 'Characters'],
                      ['battleline', 'Battleline'],
                      ['transport', 'Transports'],
                      ['other', 'Other']
                    ].map(([k, lbl]) => `<button type="button" class="preset-pill ${this.catalogRole === k ? 'active-pill' : ''}" data-bf-role="${k}">${lbl}</button>`).join('')}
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
                  <span class="bf-enh-counter">Enhancements: <strong>${validation.enhCount} / 3</strong></span>
                </div>
                ${validation.issues.length ? `
                  <div class="bf-validation-box warn">
                    <strong>⚠ Muster Alerts:</strong>
                    <ul>${validation.issues.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>
                  </div>
                ` : (army.entries.length ? `
                  <div class="bf-validation-box ok">✓ Valid 11th Edition Muster · Ready for Battle!</div>
                ` : '')}
                <div class="bf-roster-scroll">
                  ${this._renderRosterPaneHTML(army, validation)}
                </div>
              </section>
            </div>
          `);

      this.container.innerHTML = `
        <section class="card bf-shell">
          <!-- Battle Forge Command Header -->
          <div class="bf-header" style="border-top: 2px solid ${fCol};">
            <div class="bf-header-top">
              <div class="bf-roster-switcher">
                <label class="bf-field-lbl">Saved Armies
                  <select id="selBfArmySwitch" aria-label="Select Saved Army">
                    ${this.armies.map((a) => `<option value="${esc(a.id)}" ${a.id === army.id ? 'selected' : ''}>${esc(a.name || 'Untitled Army')} (${esc(a.faction)})</option>`).join('')}
                  </select>
                </label>
                <button type="button" id="btnBfNewArmy" class="btn btn-sm btn-primary">＋ New</button>
                <button type="button" id="btnBfImportExport" class="btn btn-sm" title="Import or Export armies as JSON, Backup Bundle, Share Link, or 40K App Text">⇅ Import / Export</button>
                <button type="button" id="btnBfShareArmy" class="btn btn-sm" title="Share a direct phone-ready link to this army roster">🔗 Share</button>
                <button type="button" id="btnBfExportList" class="btn btn-sm" title="Quick-copy official Warhammer 40K App formatted text list">📋 Copy List</button>
                <button type="button" id="btnBfDeleteArmy" class="btn btn-sm bf-rm-btn" title="${this.armies.length > 1 ? 'Delete current army' : 'Clear all units'}">🗑</button>
              </div>

              <!-- Live Points Progress Bar -->
              <div class="bf-points-box ${overBudget ? 'over' : ''}">
                <div class="bf-points-row">
                  <span class="bf-points-num">${validation.totalPts.toLocaleString()} / ${validation.limit.toLocaleString()} <span>PTS</span></span>
                  <span class="bf-valid-pill ${validation.valid ? 'ok' : (army.entries.length ? 'warn' : '')}">
                    ${validation.valid ? '✓ Valid' : (army.entries.length ? `⚠ ${validation.issues.length} Alert${validation.issues.length > 1 ? 's' : ''}` : 'Empty')}
                  </span>
                </div>
                <div class="bf-points-track">
                  <div class="bf-points-fill" style="width:${pctFill}%;background:${overBudget ? 'var(--danger)' : fCol};"></div>
                </div>
              </div>
            </div>

            <!-- Army Configuration Strip (Name · Faction · Detachment · Battle Size) -->
            <div class="bf-config-grid">
              <label class="bf-field-lbl">Army Name
                <input type="text" id="inpBfArmyName" value="${esc(army.name)}" placeholder="My Strike Force…" />
              </label>
              <label class="bf-field-lbl">Army Faction (29 Armies)
                <select id="selBfFaction">
                  ${factions.map((f) => `<option value="${esc(f)}" ${f === army.faction ? 'selected' : ''}>${esc(f)}</option>`).join('')}
                </select>
              </label>
              <label class="bf-field-lbl">Detachment (${dets.length} Official)
                <select id="selBfDetachment">
                  ${detOptionsHtml}
                </select>
              </label>
              <label class="bf-field-lbl">Battle Size
                <select id="selBfBattleSize">
                  ${BATTLE_SIZES.map((b) => `<option value="${b.id}" ${b.id === army.battleSize ? 'selected' : ''}>${b.label} (${b.limit.toLocaleString()} pts)</option>`).join('')}
                </select>
              </label>
            </div>

            <!-- Warhammer 40K App Inner Command Sub-Tabs -->
            <div class="bf-subtabs" role="tablist">
              <button type="button" class="bf-subtab ${this.subTab === 'roster' ? 'active' : ''}" data-bf-tab="roster" role="tab">
                📋 Battle Forge Roster <span class="bf-tab-cnt">${army.entries.length}</span>
              </button>
              <button type="button" class="bf-subtab ${this.subTab === 'detachment' ? 'active' : ''}" data-bf-tab="detachment" role="tab">
                📜 Detachments &amp; Army Rules <span class="bf-tab-cnt">${dets.length}</span>
              </button>
              <button type="button" class="bf-subtab ${this.subTab === 'stratagems' ? 'active' : ''}" data-bf-tab="stratagems" role="tab">
                ⚡ Stratagems <span class="bf-tab-cnt">${detCount + coreCount}</span>
              </button>
            </div>
          </div>

          <!-- Active Sub-Tab Body -->
          <div class="bf-body">
            ${mainBody}
          </div>
        </section>
      `;
    }
  }

  return {
    ArmyBuilderController,
    BATTLE_SIZES,
    DEFAULT_PUBLIC_SHARE_URL,
    classifyUnitRole,
    getDetachmentsForFaction,
    getCostTiersForUnit,
    computeEntryPoints,
    validateArmy,
    formatArmyExportText,
    exportArmyToJson,
    exportAllArmiesToJson,
    encodeArmyForShare,
    decodeSharedArmy,
    parseArmyFromText,
    parseArmyImport,
    slugifyFilename
  };
}));
