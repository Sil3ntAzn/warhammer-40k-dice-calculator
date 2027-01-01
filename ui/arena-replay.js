/* Portable Arena recordings. Opening a recording never calls the dice engine. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.W40K_ARENA_REPLAY = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FORMAT = 'w40k-arena-replay';
  const SCHEMA = 1;
  const MAX_BYTES = 6 * 1024 * 1024;
  const MAX_TOKEN = 10000;
  const PHASES = ['shooting', 'fighting', 'charge'];
  const SIDES = ['A', 'B'];
  const MODES = ['duel', 'shoot-duel', 'melee-duel', 'shoot-wipe', 'shooting', 'fighting', 'both'];
  const SNAPSHOT_FIELDS = 'hp maxHp bodyHp bodyMaxHp models maxModels bodyguardModels maxBodyguardModels leaderModels maxLeaderModels leaderHp leaderMaxHp woundedHp unitW';
  const POOL_FIELDS = 'maxHp bodyMaxHp leaderMaxHp startModels startBody startLeader unitW remHp remBodyHp remLeaderHp remModels remBody remLeader';

  function invalid() {
    throw new Error('Invalid or unsupported Arena replay.');
  }

  function object(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) invalid();
    return value;
  }

  function list(value, read, max = 10000) {
    if (!Array.isArray(value) || value.length > max) invalid();
    return value.map(read);
  }

  function text(value) {
    if (typeof value !== 'string' || value.length > 1024) invalid();
    return value;
  }

  function number(value) {
    if (!Number.isFinite(value) || Math.abs(value) > 1000000) invalid();
    return value;
  }

  function health(value) {
    if (number(value) < 0) invalid();
    return value;
  }

  function allow(value, values) {
    if (!values.includes(value)) invalid();
    return value;
  }

  function fields(source, keys, read) {
    return Object.fromEntries(keys.split(' ').filter((key) => source[key] != null)
      .map((key) => [key, read(source[key])]));
  }

  function checkedModels(count) {
    if (!Number.isInteger(count) || count < 0 || count > 256) invalid();
    return count;
  }

  function readWeapon(value) {
    const w = object(value);
    return {
      id: text(w.id),
      name: text(w.name),
      phase: allow(w.phase, PHASES),
      count: number(w.count ?? 0),
      ...fields(w, 'active isLeaderWeapon isFiringDeckWeapon', Boolean)
    };
  }

  function readUnit(value, attached = false) {
    const u = object(value);
    const chars = attached ? [] : (u.attachedLeaders?.length ? u.attachedLeaders : (u.attachedLeader ? [u.attachedLeader] : []));
    return {
      ...fields(u, 'id name baseName faction modelKey role', text),
      name: text(u.name),
      ...fields(u, 'heightMm', number),
      isSupport: Boolean(u.isSupport),
      models: checkedModels(u.models ?? 1),
      stats: {
        ...fields(object(u.stats), 'T Sv Inv W', number),
        invRangedOnly: Boolean(u.stats.invRangedOnly)
      },
      weapons: list(u.weapons ?? [], readWeapon, 256),
      attachedLeaders: list(chars, (c) => readUnit(c, true), 8),
      unprofiledWargear: list(u.unprofiledWargear ?? [], (w) => ({
        name: text(object(w).name), count: number(w.count)
      }), 256)
    };
  }

  function readChar(value) {
    const c = object(value);
    return {
      ...fields(c, 'id name role', text),
      ...fields(c, 'hp maxHp maxW unitW woundedHp', number),
      ...fields(c, 'models maxModels', checkedModels),
      isSupport: Boolean(c.isSupport)
    };
  }

  function readSnapshot(value) {
    const s = object(value);
    return {
      ...fields(s, SNAPSHOT_FIELDS, number),
      ...fields(s, 'models maxModels bodyguardModels maxBodyguardModels leaderModels maxLeaderModels', checkedModels),
      hp: health(s.hp),
      maxHp: health(s.maxHp),
      models: checkedModels(s.models),
      maxModels: checkedModels(s.maxModels),
      attachedChars: list(s.attachedChars ?? [], readChar, 8)
    };
  }

  function readDie(value) {
    const d = object(value);
    const prior = d.rerolledFrom;
    if (prior != null && (!Number.isInteger(prior) || prior < 1 || prior > 6)) invalid();
    if (d.passAt != null && (!Number.isInteger(d.passAt) || d.passAt < 1 || d.passAt > 7)) invalid();
    const index = (value) => {
      if (!Number.isInteger(value) || value < 0 || value >= 10000) invalid();
      return value;
    };
    let trace;
    if (d.trace != null) {
      const source = object(d.trace);
      trace = { hit: index(source.hit), ...fields(source, 'wound save', index),
        applied: health(source.applied), ...fields(source, 'bonus skipped', Boolean) };
    }
    return {
      face: d.face == null ? null : number(d.face),
      ...(prior != null ? { rerolledFrom: prior } : {}),
      ...fields(d, 'rawTotal priorTotal passAt', number),
      ...fields(d, 'replaces damageIndex', index),
      ...(trace ? { trace } : {}),
      ...fields(d, 'displayVal', (v) => typeof v === 'number' ? number(v) : text(v)),
      ...fields(d, 'outcome', text),
      ...fields(d, 'torrent noSave replaced', Boolean),
      badges: list(d.badges ?? [], text, 32)
    };
  }

  function readStep(value) {
    const s = object(value);
    if (s.rollFaces != null && (typeof s.rollFaces !== 'string' || !/^[fpcd]{6}$/.test(s.rollFaces))) invalid();
    if (s.sumTarget != null && (!Number.isInteger(s.sumTarget) || s.sumTarget < 2 || s.sumTarget > 12)) invalid();
    return {
      label: text(s.label),
      kind: text(s.kind),
      ...fields(s, 'summary', text),
      ...fields(s, 'rollFaces', text),
      ...fields(s, 'totalDice passed failed totalDamage ignored sumTarget expectedValue', number),
      dice: list(s.dice, readDie)
    };
  }

  function readEvent(value) {
    const e = object(value);
    const steps = list(e.steps, readStep, 64);
    const rolls = (kind) => steps.find((step) => step.kind === kind)?.dice ?? [];
    const hit = rolls('hit');
    const wound = rolls('wound');
    const save = rolls('save');
    const damage = rolls('damage');
    for (const die of damage) {
      const trace = die.trace;
      if (trace && (typeof die.displayVal !== 'number' || trace.applied > die.displayVal || !hit[trace.hit] ||
        (trace.wound !== undefined && !wound[trace.wound]) || (trace.save !== undefined && !save[trace.save]))) {
        delete die.trace;
      }
    }
    for (const [kind, originals] of [['hit-rr', hit], ['wound-rr', wound]]) {
      for (const die of rolls(kind)) {
        if (die.replaces != null && (!originals[die.replaces]?.replaced || originals[die.replaces].face !== die.rerolledFrom)) {
          delete die.replaces;
        }
      }
    }
    for (const die of rolls('fnp')) {
      if (die.damageIndex != null && !damage[die.damageIndex]?.trace) delete die.damageIndex;
    }
    return {
      round: number(e.round),
      side: allow(e.side, SIDES),
      phase: allow(e.phase, PHASES),
      ...fields(e, 'attackerName defenderName weaponName rawWeaponName weaponId', text),
      ...fields(e, 'weaponCount leaderIndex weaponS weaponAP attacks attackHits totalHits normalWounds devWounds unsavedTotal damageDealt modelsSlain leaderSlain hazardFails', number),
      ...fields(e, 'isTorrent isLeaderWeapon targetsLeader chargeSucceeded', Boolean),
      hitTrace: e.hitTrace == null ? null : list(e.hitTrace, Boolean, 24),
      abilities: list(e.abilities ?? [], text, 256),
      modifiers: list(e.modifiers ?? [], text, 256),
      steps,
      snapshotA: readSnapshot(e.snapshotA),
      snapshotB: readSnapshot(e.snapshotB)
    };
  }

  function readTimeline(value) {
    const t = object(value);
    const timeline = {
      winner: allow(t.winner, ['A', 'B', 'draw', 'ongoing']),
      firstSide: allow(t.firstSide, SIDES),
      rounds: number(t.rounds),
      ...fields(t, 'totalDmgToB roundsToWipe', number),
      ...fields(t, 'eliminatedB meleeOnly shootOnly oneWayShoot', Boolean),
      events: list(t.events, readEvent, 2000)
    };
    if (!timeline.events.length) invalid();
    if (t.clipStart != null) {
      if (!Number.isSafeInteger(t.clipStart) || t.clipStart < 1 ||
          t.clipStart > Number.MAX_SAFE_INTEGER - timeline.events.length + 1) invalid();
      timeline.clipStart = t.clipStart;
    }
    for (const side of SIDES) {
      Object.assign(timeline, fields(t, POOL_FIELDS.split(' ').map((key) => key + side).join(' '), number));
      timeline['startModels' + side] = checkedModels(t['startModels' + side]);
      timeline['maxHp' + side] = health(t['maxHp' + side]);
      timeline['remHp' + side] = health(t['remHp' + side]);
      timeline['remModels' + side] = checkedModels(t['remModels' + side]);
      timeline['attachedChars' + side] = list(t['attachedChars' + side] ?? [], readChar, 8);
      if (t['initial' + side]) timeline['initial' + side] = readSnapshot(t['initial' + side]);
      Object.assign(timeline, fields(t, ['startBody', 'startLeader', 'remModels', 'remBody', 'remLeader'].map((key) => key + side).join(' '), checkedModels));
    }
    return timeline;
  }

  function readOptions(source) {
    const options = object(source);
    const sides = ['attacker', 'defender'];
    return {
      ...fields(options, 'combatDistance', number),
      firstSide: allow(options.firstSide ?? 'A', SIDES),
      ...Object.fromEntries(sides.map((side) => [side, fields(object(options[side] ?? {}),
        'engaged inCover stealth battleShocked', Boolean)]))
    };
  }

  function readPosition(value, timeline) {
    const { eventIndex, stepIndex } = object(value);
    if (!Number.isInteger(eventIndex) || !Number.isInteger(stepIndex) ||
        !timeline.events[eventIndex] || stepIndex < 0 || stepIndex > timeline.events[eventIndex].steps.length) invalid();
    return { eventIndex, stepIndex };
  }

  function open(value) {
    const r = object(value);
    if (r.format !== FORMAT || r.schema !== SCHEMA) invalid();
    const timeline = readTimeline(r.timeline);
    const startAt = r.startAt == null ? null : readPosition(r.startAt, timeline);
    let benchmark;
    if (r.benchmark != null && !timeline.clipStart) {
      const { trials, less, more, mean, total } = object(r.benchmark);
      const multiRound = ['duel', 'melee-duel', 'shoot-duel', 'shoot-wipe'].includes(r.mode);
      if (![trials, less, more].every(Number.isSafeInteger) || trials < 1 || trials > 1000000 ||
          less < 0 || more < 0 || less + more > trials || !Number.isFinite(mean) || mean < 0 ||
          (multiRound ? total !== true : total !== undefined && total !== false) ||
          (multiRound && (!Number.isFinite(timeline.totalDmgToB) || timeline.totalDmgToB < 0)) ||
          mean > (multiRound ? 1000000 : timeline.maxHpB)) invalid();
      benchmark = { trials, less, more, mean, ...(multiRound ? { total: true } : {}) };
    }
    const bookmarkIds = new Set();
    const bookmarks = list(r.bookmarks ?? [], (item, index) => {
      const position = readPosition(item, timeline);
      const name = text(item.name).trim();
      const note = text(item.note ?? '').trim();
      const id = item.id ?? `legacy-${index}`;
      if (!name || name.length > 60 || note.length > 240 ||
          typeof id !== 'string' || !/^[a-z0-9_-]{1,80}$/i.test(id) || bookmarkIds.has(id)) invalid();
      bookmarkIds.add(id);
      return { ...position, name, note, id };
    });
    return {
      format: FORMAT, schema: SCHEMA,
      ...fields(r, 'recordedAt', text),
      appVersion: text(r.appVersion),
      rulesVersion: text(r.rulesVersion),
      dataVersion: text(r.dataVersion),
      customRules: Boolean(r.customRules),
      mode: allow(r.mode, MODES),
      unitA: readUnit(r.unitA),
      unitB: readUnit(r.unitB),
      options: readOptions(r.options),
      timeline,
      ...(benchmark ? { benchmark } : {}),
      ...(startAt ? { startAt } : {}),
      ...(bookmarks.length ? { bookmarks } : {})
    };
  }

  function capture(matchup) {
    return open({ ...matchup, format: FORMAT, schema: SCHEMA });
  }

  function snapshotBefore(timeline, index, side) {
    return timeline.events[index - 1]?.['snapshot' + side] ?? timeline['initial' + side] ??
      { hp: timeline['maxHp' + side], models: timeline['startModels' + side] };
  }

  function clip(replay, from, through) {
    const source = replay.timeline;
    if (!Number.isInteger(from) || !Number.isInteger(through) || from < 0 || through < from || through >= source.events.length) invalid();
    const events = source.events.slice(from, through + 1);
    const last = events.at(-1);
    const timeline = { ...source, events, clipStart: (source.clipStart ?? 1) + from, firstSide: events[0].side, rounds: last.round };
    if (through < source.events.length - 1) timeline.winner = 'ongoing';
    delete timeline.roundsToWipe;
    for (const side of SIDES) {
      const before = source.events[from - 1]?.['snapshot' + side] ?? source['initial' + side];
      if (before) {
        timeline['initial' + side] = before;
        timeline['startModels' + side] = before.models;
        timeline['startBody' + side] = before.bodyguardModels;
        timeline['startLeader' + side] = before.leaderModels;
      }
      const after = last['snapshot' + side];
      timeline['remHp' + side] = after.hp;
      timeline['remBodyHp' + side] = after.bodyHp;
      timeline['remLeaderHp' + side] = after.leaderHp;
      timeline['remModels' + side] = after.models;
      timeline['remBody' + side] = after.bodyguardModels;
      timeline['remLeader' + side] = after.leaderModels;
      timeline['attachedChars' + side] = after.attachedChars;
    }
    timeline.eliminatedB = last.snapshotB.models === 0;
    timeline.totalDmgToB = Math.max(0, snapshotBefore(timeline, 0, 'B').hp - last.snapshotB.hp);
    const engaged = source.events.slice(0, from).some((event) => event.phase === 'fighting' ||
      (event.phase === 'charge' && event.chargeSucceeded));
    const options = engaged ? { ...replay.options,
      attacker: { ...replay.options.attacker, engaged }, defender: { ...replay.options.defender, engaged } } : replay.options;
    return capture({ ...replay, timeline, options, benchmark: undefined, startAt: { eventIndex: 0, stepIndex: 0 }, bookmarks: [] });
  }

  function parse(json) {
    try {
      return open(JSON.parse(json));
    } catch {
      invalid();
    }
  }

  async function streamBytes(stream, cap) {
    const reader = stream.getReader();
    let size = 0;
    const chunks = [];
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > cap) {
        await reader.cancel();
        invalid();
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    return bytes;
  }

  function serialize(replay) {
    const json = JSON.stringify(replay);
    if (new Blob([json]).size > MAX_BYTES) throw new Error('This battle is too large to export.');
    return json;
  }

  async function encode(replay) {
    if (typeof CompressionStream !== 'function') return null;
    const stream = new Blob([serialize(replay)]).stream().pipeThrough(new CompressionStream('gzip'));
    const bytes = await streamBytes(stream, MAX_BYTES);
    if (bytes.length > Math.floor(MAX_TOKEN * 3 / 4)) return null;
    return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
  }

  async function decode(token) {
    if (typeof DecompressionStream !== 'function') throw new Error('This browser needs a replay file. Open it with Open replay.');
    if (!token || token.length > MAX_TOKEN || !/^[A-Za-z0-9_-]+$/.test(token)) invalid();
    try {
      const bytes = Uint8Array.from(atob(token.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      const data = await streamBytes(stream, MAX_BYTES);
      return parse(new TextDecoder().decode(data));
    } catch {
      invalid();
    }
  }

  async function readFile(file) {
    if (file.size > MAX_BYTES) throw new Error('This replay file is too large.');
    return parse(await file.text());
  }

  function casualtiesBySide(timeline, index) {
    const event = timeline.events[index];
    return [
      Math.max(0, snapshotBefore(timeline, index, 'A').models - event.snapshotA.models),
      Math.max(0, snapshotBefore(timeline, index, 'B').models - event.snapshotB.models)
    ];
  }

  function eventCasualties(timeline, index) {
    const [a, b] = casualtiesBySide(timeline, index);
    return a + b;
  }

  function battleRecap(timeline) {
    const rounds = new Map();
    let firstCasualty = -1;
    let biggestHit = -1;
    let firstCharge = -1;
    timeline.events.forEach((event, index) => {
      const [slainA, slainB] = casualtiesBySide(timeline, index);
      if (!rounds.has(event.round)) rounds.set(event.round, { round: event.round, first: index, slainA: 0, slainB: 0 });
      const round = rounds.get(event.round);
      round.slainA += slainA;
      round.slainB += slainB;
      if (firstCasualty < 0 && slainA + slainB > 0) firstCasualty = index;
      if (event.damageDealt > 0 && (biggestHit < 0 || event.damageDealt > timeline.events[biggestHit].damageDealt)) biggestHit = index;
      if (firstCharge < 0 && event.phase === 'charge' && event.chargeSucceeded) firstCharge = index;
    });
    return { rounds: [...rounds.values()], firstCasualty, biggestHit, firstCharge };
  }

  function highlightStep(timeline, index, filter) {
    const event = timeline.events[index];
    const result = event.steps.length;
    if (filter === 'casualties') return eventCasualties(timeline, index) > 0 ? result : null;
    if (filter === 'charges') return event.phase === 'charge' && event.chargeSucceeded ? result : null;
    if (filter === 'failed-charges') return event.phase === 'charge' && event.chargeSucceeded === false ? result : null;
    if (filter === 'hazardous') {
      const roll = event.steps.findIndex((step) => step.kind === 'hazard');
      return roll >= 0 ? roll : event.hazardFails > 0 ? result : null;
    }
    if (filter === 'result') return index === timeline.events.length - 1 ? result : null;
    if (filter === 'criticals') {
      const roll = event.steps.findIndex((step) =>
        /^(?:hit|wound)(?:-|$)/.test(step.kind) && step.dice.some((die) => !die.replaced && (die.outcome === 'crit' || die.outcome === 'dev')));
      return roll >= 0 ? roll : event.devWounds > 0 ? result : null;
    }
    return result;
  }

  function matchesHighlight(timeline, index, filter) {
    return highlightStep(timeline, index, filter) !== null;
  }

  return { capture, clip, parse, serialize, encode, decode, readFile, snapshotBefore, eventCasualties, highlightStep, matchesHighlight, battleRecap };
}));
