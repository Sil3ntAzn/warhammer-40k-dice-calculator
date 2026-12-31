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
    return {
      face: d.face == null ? null : number(d.face),
      ...fields(d, 'displayVal', (v) => typeof v === 'number' ? number(v) : text(v)),
      ...fields(d, 'outcome', text),
      ...fields(d, 'torrent noSave', Boolean),
      badges: list(d.badges ?? [], text, 32)
    };
  }

  function readStep(value) {
    const s = object(value);
    return {
      label: text(s.label),
      kind: text(s.kind),
      ...fields(s, 'summary', text),
      ...fields(s, 'totalDice passed failed totalDamage ignored', number),
      dice: list(s.dice, readDie)
    };
  }

  function readEvent(value) {
    const e = object(value);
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
      steps: list(e.steps, readStep, 64),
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
    for (const side of SIDES) {
      Object.assign(timeline, fields(t, POOL_FIELDS.split(' ').map((key) => key + side).join(' '), number));
      timeline['startModels' + side] = checkedModels(t['startModels' + side]);
      timeline['maxHp' + side] = health(t['maxHp' + side]);
      timeline['remHp' + side] = health(t['remHp' + side]);
      timeline['remModels' + side] = checkedModels(t['remModels' + side]);
      timeline['attachedChars' + side] = list(t['attachedChars' + side] ?? [], readChar, 8);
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
      ...(startAt ? { startAt } : {}),
      ...(bookmarks.length ? { bookmarks } : {})
    };
  }

  function capture(matchup) {
    return open({ ...matchup, format: FORMAT, schema: SCHEMA });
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
    const previous = timeline.events[index - 1];
    const event = timeline.events[index];
    return [
      Math.max(0, (previous?.snapshotA.models ?? timeline.startModelsA) - event.snapshotA.models),
      Math.max(0, (previous?.snapshotB.models ?? timeline.startModelsB) - event.snapshotB.models)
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
        /^(?:hit|wound)(?:-|$)/.test(step.kind) && step.dice.some((die) => die.outcome === 'crit' || die.outcome === 'dev'));
      return roll >= 0 ? roll : event.devWounds > 0 ? result : null;
    }
    return result;
  }

  function matchesHighlight(timeline, index, filter) {
    return highlightStep(timeline, index, filter) !== null;
  }

  return { capture, parse, serialize, encode, decode, readFile, eventCasualties, highlightStep, matchesHighlight, battleRecap };
}));
