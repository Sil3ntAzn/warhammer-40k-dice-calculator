/**
 * Warhammer 40,000 — 11th Edition Live Phone-to-Phone Scoreboard Sync (v4.9.0)
 * Zero-Backend, Zero-Dependency Real-Time Tabletop Match Sync:
 *  - Layer 0: BroadcastChannel (instant same-device dual-tab sync)
 *  - Layer 1: Direct Peer-to-Peer WebRTC RTCDataChannel (STUN-assisted, DTLS-encrypted, <50ms)
 *  - Layer 2A: Pure-JS MQTT 3.1.1 over WSS (EMQX primary -> HiveMQ backup) for signaling + CGNAT relay
 *  - Layer 2B: Standard Port-443 ntfy.sh WSS+HTTPS fallback (works on strict port-443-only Wi-Fi!)
 *  - Layer 3: Compact Offline QR Snapshot Codec (?v=scoreboard&sbs=...) for zero-signal basements
 * Classic UMD build — works on GitHub Pages, localhost, file://, mobile Safari/Chrome & Node tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.W40K_LIVE_SYNC = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const DEFAULT_MQTT_BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt'
  ];
  const DEFAULT_ICE_SERVERS = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' }
  ];

  function randomBytes(len) {
    const out = new Uint8Array(len);
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      crypto.getRandomValues(out);
    } else {
      for (let i = 0; i < len; i++) out[i] = Math.floor(Math.random() * 256);
    }
    return out;
  }

  function randomId(prefix) {
    const bytes = randomBytes(8);
    let hex = '';
    for (let i = 0; i < bytes.length; i++) hex += bytes[i].toString(16).padStart(2, '0');
    return `${prefix || 'p'}-${hex}`;
  }

  function generateRoomCode() {
    const bytes = randomBytes(6);
    let raw = '';
    for (let i = 0; i < 6; i++) {
      raw += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
    }
    return `${raw.slice(0, 4)}-${raw.slice(4)}`;
  }

  function normalizeRoomCode(input) {
    let s = String(input || '').trim();
    if (!s) return '';
    // Allow pasting a full join URL directly into the Join input
    const m = s.match(/[?&]room=([A-Za-z0-9_-]+)/i);
    if (m && m[1]) s = m[1];
    const clean = s.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (clean.length < 4 || clean.length > 16) return '';
    return clean.length === 6 ? `${clean.slice(0, 4)}-${clean.slice(4)}` : clean;
  }

  function fnv1a32(str, seed) {
    let h = (seed >>> 0) || 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(36).padStart(7, '0');
  }

  function deriveRoomTopic(roomCode) {
    const norm = normalizeRoomCode(roomCode);
    const compact = norm.replace(/-/g, '');
    const h1 = fnv1a32(`w40k11-live-sb-v1::${compact}`, 0x811c9dc5);
    const h2 = fnv1a32(`ca2026-salt::${compact}::imperial`, 0x9e3779b1);
    const hash = `${h1}${h2}`;
    return {
      roomCode: norm,
      hash,
      mqttTopic: `w40k11/sb/${hash}`,
      ntfyTopic: `w40k11_sb_${hash}`,
      bcName: `w40k11-sb-sync-${compact}`
    };
  }

  // ==================== PURE-JS MQTT 3.1.1 OVER WEBSOCKET CODEC ====================
  function utf8Encode(str) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(String(str || ''));
    const esc = unescape(encodeURIComponent(String(str || '')));
    const arr = new Uint8Array(esc.length);
    for (let i = 0; i < esc.length; i++) arr[i] = esc.charCodeAt(i) & 0xFF;
    return arr;
  }

  function utf8Decode(bytes) {
    if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(bytes);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return decodeURIComponent(escape(bin));
  }

  function mqttStrBytes(str) {
    const b = utf8Encode(str);
    const out = new Uint8Array(2 + b.length);
    out[0] = (b.length >> 8) & 0xFF;
    out[1] = b.length & 0xFF;
    out.set(b, 2);
    return out;
  }

  function mqttRemLenBytes(len) {
    const out = [];
    let x = len;
    do {
      let d = x % 128;
      x = Math.floor(x / 128);
      if (x > 0) d |= 0x80;
      out.push(d);
    } while (x > 0);
    return new Uint8Array(out);
  }

  function concatUint8(parts) {
    let total = 0;
    for (let i = 0; i < parts.length; i++) total += parts[i].length;
    const out = new Uint8Array(total);
    let off = 0;
    for (let i = 0; i < parts.length; i++) {
      out.set(parts[i], off);
      off += parts[i].length;
    }
    return out;
  }

  function mqttEncodeConnect(clientId, keepAliveSec) {
    const ka = Math.max(15, Math.min(300, Number(keepAliveSec) || 45));
    const proto = mqttStrBytes('MQTT');
    const flags = new Uint8Array([0x04, 0x02, (ka >> 8) & 0xFF, ka & 0xFF]); // MQTT 3.1.1, CleanSession=1
    const cid = mqttStrBytes(clientId || randomId('w40k'));
    const body = concatUint8([proto, flags, cid]);
    return concatUint8([new Uint8Array([0x10]), mqttRemLenBytes(body.length), body]);
  }

  function mqttEncodeSubscribe(packetId, topic) {
    const pid = Math.max(1, Math.min(65535, Number(packetId) || 1));
    const vh = new Uint8Array([(pid >> 8) & 0xFF, pid & 0xFF]);
    const tf = mqttStrBytes(topic);
    const qos = new Uint8Array([0x00]); // QoS 0
    const body = concatUint8([vh, tf, qos]);
    return concatUint8([new Uint8Array([0x82]), mqttRemLenBytes(body.length), body]);
  }

  function mqttEncodePublish(topic, payloadStr) {
    const tb = mqttStrBytes(topic);
    const pb = utf8Encode(payloadStr);
    const body = concatUint8([tb, pb]);
    return concatUint8([new Uint8Array([0x30]), mqttRemLenBytes(body.length), body]);
  }

  function mqttEncodePingreq() {
    return new Uint8Array([0xC0, 0x00]);
  }

  function mqttEncodeDisconnect() {
    return new Uint8Array([0xE0, 0x00]);
  }

  /**
   * Decodes zero or more complete MQTT packets from a byte buffer, returning
   * { packets: [...], remainder: Uint8Array } so fragmented/coalesced WS frames always parse cleanly.
   */
  function mqttDecodePackets(buf) {
    const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf || 0);
    const packets = [];
    let offset = 0;

    while (offset + 2 <= u.length) {
      const header = u[offset];
      const type = (header >> 4) & 0x0F;
      const flags = header & 0x0F;
      let idx = offset + 1;
      let mult = 1;
      let remLen = 0;
      let completeLen = false;
      while (idx < u.length) {
        const b = u[idx++];
        remLen += (b & 0x7F) * mult;
        if ((b & 0x80) === 0) {
          completeLen = true;
          break;
        }
        mult *= 128;
        if (mult > 128 * 128 * 128) {
          return { packets, remainder: new Uint8Array(0) }; // malformed
        }
      }
      if (!completeLen || idx + remLen > u.length) break;

      const bodyEnd = idx + remLen;
      if (type === 2) { // CONNACK
        packets.push({ type: 'connack', returnCode: u[idx + 1] || 0 });
      } else if (type === 9) { // SUBACK
        packets.push({ type: 'suback', packetId: (u[idx] << 8) | u[idx + 1] });
      } else if (type === 13) { // PINGRESP
        packets.push({ type: 'pingresp' });
      } else if (type === 3) { // PUBLISH
        const qos = (flags >> 1) & 0x03;
        if (idx + 2 <= bodyEnd) {
          const tLen = (u[idx] << 8) | u[idx + 1];
          const tStart = idx + 2;
          const tEnd = tStart + tLen;
          const pStart = tEnd + (qos > 0 ? 2 : 0);
          if (pStart <= bodyEnd) {
            const topic = utf8Decode(u.subarray(tStart, tEnd));
            const payload = utf8Decode(u.subarray(pStart, bodyEnd));
            packets.push({ type: 'publish', topic, payload });
          }
        }
      }
      offset = bodyEnd;
    }

    return {
      packets,
      remainder: offset < u.length ? u.slice(offset) : new Uint8Array(0)
    };
  }

  // ==================== COMPACT OFFLINE QR SNAPSHOT CODEC ====================
  function toBase64Url(str) {
    const bytes = utf8Encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    const b64 = (typeof btoa === 'function')
      ? btoa(bin)
      : Buffer.from(bytes).toString('base64');
    return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function fromBase64Url(b64u) {
    const clean = String(b64u || '').replace(/-/g, '+').replace(/_/g, '/');
    const pad = clean.length % 4 ? '='.repeat(4 - (clean.length % 4)) : '';
    if (typeof atob === 'function') {
      const bin = atob(clean + pad);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return utf8Decode(bytes);
    }
    return Buffer.from(clean + pad, 'base64').toString('utf8');
  }

  function encodeScoreboardSnapshot(game, refs) {
    if (!game || !Array.isArray(game.players) || game.players.length !== 2) return '';
    const r = refs || {};
    const deps = Array.isArray(r.deployments) ? r.deployments : [];
    const twists = Array.isArray(r.twists) ? r.twists : [];
    const fds = Array.isArray(r.forceDispositions) ? r.forceDispositions : [];
    const secs = Array.isArray(r.secondaries) ? r.secondaries : [];
    const prims = Array.isArray(r.primaryMissions) ? r.primaryMissions : [];

    const idxOf = (arr, id) => {
      const i = arr.findIndex((x) => x && x.id === id);
      return i >= 0 ? i : 0;
    };

    const packPlayer = (p) => {
      const roundsFlat = [];
      for (let i = 0; i < 5; i++) {
        const rd = (p.rounds && p.rounds[i]) || { primary: 0, secondary: 0 };
        roundsFlat.push(Math.max(0, Math.min(15, Number(rd.primary) || 0)));
        roundsFlat.push(Math.max(0, Math.min(15, Number(rd.secondary) || 0)));
      }
      const actSecIdxs = (p.activeSecondaries || [])
        .map((id) => secs.findIndex((c) => c && c.id === id))
        .filter((i) => i >= 0)
        .slice(0, 2);
      const usedSecIdxs = (p.usedSecondaries || [])
        .map((id) => secs.findIndex((c) => c && c.id === id))
        .filter((i) => i >= 0)
        .slice(0, 20);
      const fixedVpPairs = [];
      if (p.fixedCardVp && typeof p.fixedCardVp === 'object') {
        for (const [cid, vpVal] of Object.entries(p.fixedCardVp)) {
          const ci = secs.findIndex((c) => c && c.id === cid);
          const v = Math.max(0, Math.min(20, Number(vpVal) || 0));
          if (ci >= 0 && v > 0) fixedVpPairs.push([ci, v]);
        }
      }
      return [
        String(p.name || '').slice(0, 48),
        String(p.faction || '').slice(0, 48),
        String(p.detachment || '').slice(0, 128),
        idxOf(fds, p.forceDisposition),
        Math.max(0, Math.min(20, Number(p.cp) || 0)),
        p.painted ? 1 : 0,
        p.secondaryMode === 'fixed' ? 1 : 0,
        actSecIdxs,
        roundsFlat,
        Math.max(0, Math.floor(Number(p.elapsedSec) || 0)),
        usedSecIdxs,
        fixedVpPairs,
        p.newOrdersUsed ? 1 : 0
      ];
    };

    const compact = [
      1, // snapshot format version
      Math.max(1, Math.min(5, Number(game.round) || 1)),
      Math.max(0, Math.min(4, Number(game.phaseIdx) || 0)),
      game.activePlayer === 1 ? 1 : 0,
      idxOf(deps, game.deploymentId),
      idxOf(twists, game.twistId),
      idxOf(prims, game.mirroredPrimaryId),
      Math.max(0, Number(game.clockBudgetSec) || 0),
      packPlayer(game.players[0]),
      packPlayer(game.players[1])
    ];
    return toBase64Url(JSON.stringify(compact));
  }

  function decodeScoreboardSnapshot(encoded, refs) {
    try {
      const raw = fromBase64Url(encoded);
      const arr = JSON.parse(raw);
      if (!Array.isArray(arr) || arr[0] !== 1 || arr.length < 10) return null;
      const r = refs || {};
      const deps = Array.isArray(r.deployments) ? r.deployments : [];
      const twists = Array.isArray(r.twists) ? r.twists : [];
      const fds = Array.isArray(r.forceDispositions) ? r.forceDispositions : [];
      const secs = Array.isArray(r.secondaries) ? r.secondaries : [];
      const prims = Array.isArray(r.primaryMissions) ? r.primaryMissions : [];

      const idAt = (list, idx, fallback) => (list[idx] && list[idx].id) ? list[idx].id : fallback;

      const unpackPlayer = (pa, idx) => {
        if (!Array.isArray(pa) || pa.length < 10) return null;
        const rf = Array.isArray(pa[8]) ? pa[8] : [];
        const rounds = [];
        for (let i = 0; i < 5; i++) {
          rounds.push({
            primary: Math.max(0, Math.min(15, Number(rf[i * 2]) || 0)),
            secondary: Math.max(0, Math.min(15, Number(rf[i * 2 + 1]) || 0))
          });
        }
        const actSecs = (Array.isArray(pa[7]) ? pa[7] : [])
          .map((si) => secs[si] && secs[si].id)
          .filter(Boolean)
          .slice(0, 2);
        const usedSecs = (Array.isArray(pa[10]) ? pa[10] : [])
          .map((si) => secs[si] && secs[si].id)
          .filter(Boolean);
        const fixedCardVp = {};
        if (Array.isArray(pa[11])) {
          for (const pair of pa[11]) {
            if (Array.isArray(pair) && pair.length >= 2) {
              const card = secs[pair[0]];
              const v = Math.max(0, Math.min(20, Number(pair[1]) || 0));
              if (card && card.id && v > 0) fixedCardVp[card.id] = v;
            }
          }
        }
        return {
          name: String(pa[0] || `Player ${idx + 1}`),
          faction: String(pa[1] || (idx === 0 ? 'Space Marines' : 'Orks')),
          detachment: String(pa[2] || ''),
          forceDisposition: idAt(fds, Number(pa[3]) || 0, idx === 0 ? 'take-and-hold' : 'purge-the-foe'),
          cp: Math.max(0, Math.min(20, Number(pa[4]) || 0)),
          painted: Boolean(pa[5]),
          secondaryMode: pa[6] === 1 ? 'fixed' : 'tactical',
          activeSecondaries: actSecs,
          usedSecondaries: usedSecs,
          fixedCardVp,
          newOrdersUsed: Boolean(pa[12]),
          rounds,
          battleShockedUnits: [],
          elapsedSec: Math.max(0, Math.floor(Number(pa[9]) || 0))
        };
      };

      const p0 = unpackPlayer(arr[8], 0);
      const p1 = unpackPlayer(arr[9], 1);
      if (!p0 || !p1) return null;

      return {
        round: Math.max(1, Math.min(5, Number(arr[1]) || 1)),
        phaseIdx: Math.max(0, Math.min(4, Number(arr[2]) || 0)),
        activePlayer: arr[3] === 1 ? 1 : 0,
        deploymentId: idAt(deps, Number(arr[4]) || 0, 'tipping-point'),
        twistId: idAt(twists, Number(arr[5]) || 0, 'none'),
        mirroredPrimaryId: idAt(prims, Number(arr[6]) || 0, 'battlefield-dominance'),
        clockBudgetSec: Math.max(0, Number(arr[7]) || 0),
        players: [p0, p1]
      };
    } catch {
      return null;
    }
  }

  // ==================== REAL-TIME MULTI-TRANSPORT LIVE SYNC SESSION ====================
  class LiveSyncSession {
    constructor(opts) {
      const o = opts || {};
      this.roomCode = normalizeRoomCode(o.roomCode) || generateRoomCode();
      this.topics = deriveRoomTopic(this.roomCode);
      this.role = (o.role === 'host' || o.role === 'spectator') ? o.role : 'guest';
      this.permMode = o.permMode === 'seats' ? 'seats' : 'shared';
      this.peerId = o.peerId || randomId(this.role.slice(0, 1));
      this.peerName = String(o.peerName || (this.role === 'host' ? 'Host (P1)' : (this.role === 'spectator' ? 'Spectator' : 'Opponent (P2)')));
      this.brokers = Array.isArray(o.brokers) && o.brokers.length ? o.brokers.slice() : DEFAULT_MQTT_BROKERS.slice();
      this.iceServers = Array.isArray(o.iceServers) ? o.iceServers : DEFAULT_ICE_SERVERS;
      this.enableNtfyFallback = o.enableNtfyFallback !== false;
      this.disableNetwork = Boolean(o.disableNetwork);

      this.onStatus = o.onStatus || (() => {});
      this.onRemoteState = o.onRemoteState || (() => {});
      this.onRemoteMapState = o.onRemoteMapState || (() => {});
      this.onRemoteDiceRoll = o.onRemoteDiceRoll || (() => {});
      this.onPeerChange = o.onPeerChange || (() => {});
      this.onSecretEvent = o.onSecretEvent || (() => {});
      this.onSyncRequest = o.onSyncRequest || (() => {});

      this.connected = false;
      this.destroyed = false;
      this.rev = 0;

      // Connected peers map: peerId -> { id, role, name, lastSeen, pc, dc, p2pOpen, pendingIce }
      this.peers = new Map();
      this._seenMsgIds = new Set();
      this._seenOrder = [];

      // Transport handles
      this._bc = null;
      this._mqttWs = null;
      this._mqttReady = false;
      this._mqttBrokerIdx = 0;
      this._mqttRxBuf = new Uint8Array(0);
      this._mqttPingTimer = null;
      this._mqttReconnectTimer = null;
      this._mqttRetryMs = 1500;
      this._mqttPacketId = 1;

      this._ntfyWs = null;
      this._ntfyReady = false;
      this._ntfyTimer = null;
      this._ntfyReconnectTimer = null;
      this._ntfyRetryMs = 2000;
      this._peerNeedsNtfy = false;

      this._heartbeatTimer = null;
      this._helloTimer = null;
      this._lastBroadcastState = null;

      this._onVisChange = () => {
        if (typeof document !== 'undefined' && document.visibilityState === 'visible' && !this.destroyed) {
          this._handleWakeOrOnline();
        }
      };
      this._onOnline = () => {
        if (!this.destroyed) this._handleWakeOrOnline();
      };
      this._onPageHide = () => {
        if (!this.destroyed) this._sendRaw({ type: 'leave' }, { preferRelay: true });
      };
    }

    start() {
      if (this.destroyed) return;
      this._emitStatus('connecting');

      // Layer 0: Same-device BroadcastChannel (works offline + zero-latency dual-tab!)
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          this._bc = new BroadcastChannel(this.topics.bcName);
          this._bc.onmessage = (ev) => {
            if (ev && ev.data) this._handleIncoming(ev.data, 'local');
          };
        } catch {
          this._bc = null;
        }
      }

      if (!this.disableNetwork) {
        this._connectMqtt();
        // Open passive Port-443 ntfy listener after a short delay if MQTT isn't open OR as cross-firewall catch-all
        if (this.enableNtfyFallback) {
          this._ntfyTimer = setTimeout(() => {
            if (!this.destroyed) this._connectNtfy();
          }, 900);
        }
      } else {
        this.connected = true;
        this._emitStatus('connected');
        this._announceHello();
      }

      this._heartbeatTimer = setInterval(() => this._tickHeartbeat(), 15000);

      if (typeof document !== 'undefined') {
        document.addEventListener('visibilitychange', this._onVisChange);
      }
      if (typeof window !== 'undefined') {
        window.addEventListener('online', this._onOnline);
        window.addEventListener('pagehide', this._onPageHide);
      }

      // Immediately announce on local BroadcastChannel too
      this._helloTimer = setTimeout(() => {
        if (!this.destroyed) this._announceHello();
      }, 120);
    }

    destroy() {
      if (this.destroyed) return;
      this._sendRaw({ type: 'leave' }, { preferRelay: true });
      this.destroyed = true;
      this.connected = false;

      clearInterval(this._heartbeatTimer);
      clearInterval(this._mqttPingTimer);
      clearTimeout(this._mqttReconnectTimer);
      clearTimeout(this._ntfyTimer);
      clearTimeout(this._ntfyReconnectTimer);
      clearTimeout(this._helloTimer);

      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', this._onVisChange);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', this._onOnline);
        window.removeEventListener('pagehide', this._onPageHide);
      }

      for (const peer of this.peers.values()) {
        try { if (peer.dc) peer.dc.close(); } catch { /* ignore */ }
        try { if (peer.pc) peer.pc.close(); } catch { /* ignore */ }
      }
      this.peers.clear();

      if (this._bc) {
        try { this._bc.close(); } catch { /* ignore */ }
        this._bc = null;
      }
      if (this._mqttWs) {
        try {
          if (this._mqttWs.readyState === 1) this._mqttWs.send(mqttEncodeDisconnect());
          this._mqttWs.close();
        } catch { /* ignore */ }
        this._mqttWs = null;
      }
      if (this._ntfyWs) {
        try { this._ntfyWs.close(); } catch { /* ignore */ }
        this._ntfyWs = null;
      }
      this._emitStatus('disconnected');
    }

    getStatusSnapshot() {
      const peerList = [];
      let p2pCount = 0;
      for (const p of this.peers.values()) {
        if (p.p2pOpen) p2pCount++;
        peerList.push({
          id: p.id,
          role: p.role,
          name: p.name,
          p2p: Boolean(p.p2pOpen)
        });
      }
      let transport = 'offline';
      if (p2pCount > 0) transport = 'p2p';
      else if (this._mqttReady) transport = 'mqtt';
      else if (this._ntfyReady) transport = 'https';
      else if (this._bc) transport = 'local';

      return {
        roomCode: this.roomCode,
        role: this.role,
        permMode: this.permMode,
        connected: this.connected || this._mqttReady || this._ntfyReady || p2pCount > 0,
        transport,
        p2pCount,
        peerCount: peerList.length,
        peers: peerList
      };
    }

    setPermMode(mode) {
      if (this.role !== 'host') return;
      this.permMode = mode === 'seats' ? 'seats' : 'shared';
      this._emitStatus('connected');
    }

    broadcastState(gameState, clockMeta) {
      if (this.destroyed || this.role === 'spectator') return;
      this.rev += 1;
      const payload = {
        type: 'state',
        rev: this.rev,
        permMode: this.permMode,
        clock: clockMeta || null,
        game: gameState
      };
      this._lastBroadcastState = payload;
      this._sendRaw(payload);
    }

    requestSync() {
      if (this.destroyed) return;
      this._sendRaw({ type: 'sync_req' });
    }

    sendSecretCommit(seat, hash) {
      if (this.destroyed || this.role === 'spectator') return;
      this._sendRaw({ type: 'secret_commit', seat, hash });
    }

    sendSecretReveal(seat, choice) {
      if (this.destroyed || this.role === 'spectator') return;
      this._sendRaw({ type: 'secret_reveal', seat, choice });
    }

    sendSecretReset() {
      if (this.destroyed || this.role === 'spectator') return;
      this._sendRaw({ type: 'secret_reset' });
    }

    broadcastMapState(mapState) {
      if (this.destroyed || this.role === 'spectator' || !mapState) return;
      this._sendRaw({ type: 'map_state', map: mapState });
    }

    broadcastDiceRoll(rollSummary) {
      if (this.destroyed || this.role === 'spectator' || !rollSummary) return;
      this._sendRaw({ type: 'dice_roll', roll: rollSummary });
    }

    // ---- Internal Signaling & Multi-Transport Plumbings ----

    _emitStatus(state) {
      try {
        this.onStatus({ state, ...this.getStatusSnapshot() });
      } catch { /* ignore listener errors */ }
    }

    _markSeen(msgId) {
      if (!msgId) return false;
      if (this._seenMsgIds.has(msgId)) return true;
      this._seenMsgIds.add(msgId);
      this._seenOrder.push(msgId);
      if (this._seenOrder.length > 350) {
        const old = this._seenOrder.shift();
        this._seenMsgIds.delete(old);
      }
      return false;
    }

    _makeEnvelope(body) {
      const msgId = randomId('m');
      this._markSeen(msgId);
      return {
        v: 1,
        msgId,
        senderId: this.peerId,
        senderRole: this.role,
        senderName: this.peerName,
        ts: Date.now(),
        ...body
      };
    }

    _sendRaw(body, opts) {
      if (this.destroyed) return;
      const o = opts || {};
      const env = this._makeEnvelope(body);
      const jsonStr = JSON.stringify(env);

      // 1. Same-device BroadcastChannel
      if (this._bc) {
        try { this._bc.postMessage(env); } catch { /* ignore */ }
      }

      // 2. Direct WebRTC DataChannels (primary fast path for non-signaling messages!)
      let sentToAllPeersViaP2P = false;
      const isRtcSignal = env.type === 'rtc_offer' || env.type === 'rtc_answer' || env.type === 'rtc_ice';
      if (!isRtcSignal && !o.preferRelay && this.peers.size > 0) {
        let openCount = 0;
        for (const peer of this.peers.values()) {
          if (env.to && peer.id !== env.to) continue;
          if (peer.dc && peer.dc.readyState === 'open') {
            try {
              peer.dc.send(jsonStr);
              openCount++;
            } catch { /* fallback below */ }
          }
        }
        if (env.to) sentToAllPeersViaP2P = openCount > 0;
        else sentToAllPeersViaP2P = openCount === this.peers.size && openCount > 0;
      }

      if (sentToAllPeersViaP2P || this.disableNetwork) return;

      // 3. MQTT-over-WSS Relay (primary signaling + CGNAT relay)
      let sentRelay = false;
      if (this._mqttWs && this._mqttWs.readyState === 1 && this._mqttReady) {
        try {
          this._mqttWs.send(mqttEncodePublish(this.topics.mqttTopic, jsonStr));
          sentRelay = true;
        } catch { /* ignore */ }
      }

      // 4. Port-443 ntfy.sh HTTPS Fallback (when MQTT blocked, cross-firewall peer, or initial hello)
      const needsNtfy = !sentRelay || this._peerNeedsNtfy || (o.alsoNtfy && this.enableNtfyFallback);
      if (needsNtfy && this.enableNtfyFallback && typeof fetch === 'function') {
        try {
          fetch(`https://ntfy.sh/${encodeURIComponent(this.topics.ntfyTopic)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'text/plain' },
            body: jsonStr
          }).catch(() => {});
        } catch { /* ignore */ }
      }
    }

    _announceHello(alsoNtfy) {
      this._sendRaw({
        type: 'hello',
        permMode: this.permMode
      }, { preferRelay: true, alsoNtfy: Boolean(alsoNtfy) });
      if (this.role !== 'host') {
        this._sendRaw({ type: 'sync_req' }, { preferRelay: true });
      }
    }

    _connectMqtt() {
      if (this.destroyed || typeof WebSocket === 'undefined') return;
      if (this._mqttWs && (this._mqttWs.readyState === 0 || this._mqttWs.readyState === 1)) return;

      const url = this.brokers[this._mqttBrokerIdx % this.brokers.length];
      let ws;
      try {
        ws = new WebSocket(url, ['mqtt']);
      } catch {
        this._scheduleMqttReconnect();
        return;
      }
      ws.binaryType = 'arraybuffer';
      this._mqttWs = ws;
      this._mqttReady = false;
      this._mqttRxBuf = new Uint8Array(0);

      const connectTimeout = setTimeout(() => {
        if (!this._mqttReady && this._mqttWs === ws) {
          try { ws.close(); } catch { /* ignore */ }
        }
      }, 4500);

      ws.onopen = () => {
        if (this.destroyed || this._mqttWs !== ws) return;
        try {
          ws.send(mqttEncodeConnect(`w40k_${this.peerId.slice(-10)}`, 45));
        } catch {
          try { ws.close(); } catch { /* ignore */ }
        }
      };

      ws.onmessage = (ev) => {
        if (this.destroyed || this._mqttWs !== ws) return;
        const chunk = ev.data instanceof ArrayBuffer
          ? new Uint8Array(ev.data)
          : new Uint8Array(0);
        if (!chunk.length) return;
        const merged = this._mqttRxBuf.length ? concatUint8([this._mqttRxBuf, chunk]) : chunk;
        const { packets, remainder } = mqttDecodePackets(merged);
        this._mqttRxBuf = remainder;

        for (const pkt of packets) {
          if (pkt.type === 'connack' && pkt.returnCode === 0) {
            clearTimeout(connectTimeout);
            this._mqttPacketId = (this._mqttPacketId % 65530) + 1;
            ws.send(mqttEncodeSubscribe(this._mqttPacketId, this.topics.mqttTopic));
          } else if (pkt.type === 'suback') {
            this._mqttReady = true;
            this.connected = true;
            this._mqttRetryMs = 1500;
            clearInterval(this._mqttPingTimer);
            this._mqttPingTimer = setInterval(() => {
              if (this._mqttWs === ws && ws.readyState === 1) {
                try { ws.send(mqttEncodePingreq()); } catch { /* ignore */ }
              }
            }, 25000);
            this._emitStatus('connected');
            this._announceHello(false);
          } else if (pkt.type === 'publish' && pkt.payload) {
            try {
              const msg = JSON.parse(pkt.payload);
              this._handleIncoming(msg, 'mqtt');
            } catch { /* ignore malformed */ }
          }
        }
      };

      ws.onerror = () => {
        // close event will trigger failover/reconnect
      };

      ws.onclose = () => {
        clearTimeout(connectTimeout);
        clearInterval(this._mqttPingTimer);
        if (this._mqttWs === ws) {
          this._mqttWs = null;
          this._mqttReady = false;
        }
        if (!this.destroyed) {
          this._mqttBrokerIdx += 1;
          this._emitStatus(this._ntfyReady ? 'connected' : 'reconnecting');
          this._scheduleMqttReconnect();
        }
      };
    }

    _scheduleMqttReconnect() {
      clearTimeout(this._mqttReconnectTimer);
      if (this.destroyed || this.disableNetwork) return;
      const delay = this._mqttRetryMs;
      this._mqttRetryMs = Math.min(12000, Math.round(this._mqttRetryMs * 1.6));
      this._mqttReconnectTimer = setTimeout(() => this._connectMqtt(), delay);
    }

    _connectNtfy() {
      if (this.destroyed || this.disableNetwork || typeof WebSocket === 'undefined') return;
      if (this._ntfyWs && (this._ntfyWs.readyState === 0 || this._ntfyWs.readyState === 1)) return;
      let ws;
      try {
        ws = new WebSocket(`wss://ntfy.sh/${encodeURIComponent(this.topics.ntfyTopic)}/ws`);
      } catch {
        return;
      }
      this._ntfyWs = ws;
      ws.onmessage = (ev) => {
        if (this.destroyed || this._ntfyWs !== ws) return;
        try {
          const wrapper = JSON.parse(ev.data);
          if (wrapper.event === 'open') {
            this._ntfyReady = true;
            this._ntfyRetryMs = 2000;
            this.connected = true;
            if (!this._mqttReady) {
              this._emitStatus('connected');
              this._announceHello(true);
            }
          } else if (wrapper.event === 'message' && wrapper.message) {
            const msg = JSON.parse(wrapper.message);
            this._handleIncoming(msg, 'https');
          }
        } catch { /* ignore */ }
      };
      ws.onclose = () => {
        if (this._ntfyWs === ws) {
          this._ntfyWs = null;
          this._ntfyReady = false;
        }
        if (!this.destroyed && !this.disableNetwork && this.enableNtfyFallback) {
          this._scheduleNtfyReconnect();
        }
      };
    }

    _scheduleNtfyReconnect() {
      clearTimeout(this._ntfyReconnectTimer);
      if (this.destroyed || this.disableNetwork || !this.enableNtfyFallback) return;
      const delay = this._ntfyRetryMs;
      this._ntfyRetryMs = Math.min(15000, Math.round(this._ntfyRetryMs * 1.6));
      this._ntfyReconnectTimer = setTimeout(() => this._connectNtfy(), delay);
    }

    _handleWakeOrOnline() {
      // Clear any dead/failed WebRTC PeerConnections so peers cleanly re-upgrade to Direct P2P after screen sleep
      for (const peer of this.peers.values()) {
        if (peer.pc && (peer.pc.connectionState === 'failed' || peer.pc.connectionState === 'closed' || peer.pc.iceConnectionState === 'disconnected' || peer.pc.iceConnectionState === 'failed')) {
          try { if (peer.dc) peer.dc.close(); } catch { /* ignore */ }
          try { peer.pc.close(); } catch { /* ignore */ }
          peer.dc = null;
          peer.pc = null;
          peer.p2pOpen = false;
        }
      }
      if (!this.disableNetwork) {
        if (!this._mqttWs || this._mqttWs.readyState !== 1) {
          this._mqttRetryMs = 1500;
          this._connectMqtt();
        }
        if (this.enableNtfyFallback && (!this._ntfyWs || this._ntfyWs.readyState !== 1)) {
          this._connectNtfy();
        }
      }
      this._announceHello(!this._mqttReady);
      this.requestSync();
    }

    _tickHeartbeat() {
      if (this.destroyed) return;
      const now = Date.now();
      let removed = false;
      for (const [pid, peer] of this.peers.entries()) {
        // Live peers send a ping every 15s (even over P2P); >50s silence means tab crash or airplane mode!
        if (now - peer.lastSeen > 50000) {
          try { if (peer.dc) peer.dc.close(); } catch { /* ignore */ }
          try { if (peer.pc) peer.pc.close(); } catch { /* ignore */ }
          this.peers.delete(pid);
          removed = true;
        }
      }
      if (removed) {
        this._emitStatus('connected');
        this.onPeerChange(this.getStatusSnapshot());
      }
      this._sendRaw({ type: 'ping' });
    }

    // ---- WebRTC Direct P2P Upgrade ----

    _ensurePeer(remoteId, role, name) {
      let peer = this.peers.get(remoteId);
      const isNew = !peer;
      if (!peer) {
        peer = {
          id: remoteId,
          role: role || 'guest',
          name: name || 'Player',
          lastSeen: Date.now(),
          pc: null,
          dc: null,
          p2pOpen: false,
          pendingIce: []
        };
        this.peers.set(remoteId, peer);
      } else {
        peer.lastSeen = Date.now();
        if (role) peer.role = role;
        if (name) peer.name = name;
      }
      if (isNew) {
        this._emitStatus('connected');
        this.onPeerChange(this.getStatusSnapshot());
      }
      return peer;
    }

    _setupDataChannel(peer, dc) {
      peer.dc = dc;
      dc.onopen = () => {
        peer.p2pOpen = true;
        peer.lastSeen = Date.now();
        this._emitStatus('connected');
        this.onPeerChange(this.getStatusSnapshot());
        if (this.role === 'host') {
          this.onSyncRequest(peer.id);
        }
      };
      dc.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          this._handleIncoming(msg, 'p2p');
        } catch { /* ignore */ }
      };
      dc.onclose = () => {
        peer.p2pOpen = false;
        this._emitStatus('connected');
      };
      dc.onerror = () => {
        peer.p2pOpen = false;
      };
    }

    _createPeerConnection(peer) {
      if (typeof RTCPeerConnection === 'undefined') return null;
      if (peer.pc && peer.pc.connectionState !== 'failed' && peer.pc.connectionState !== 'closed') {
        return peer.pc;
      }
      const pc = new RTCPeerConnection({ iceServers: this.iceServers });
      peer.pc = pc;
      pc.onicecandidate = (ev) => {
        if (ev.candidate && !this.destroyed) {
          this._sendRaw({
            type: 'rtc_ice',
            to: peer.id,
            candidate: ev.candidate.toJSON ? ev.candidate.toJSON() : ev.candidate
          }, { preferRelay: true });
        }
      };
      pc.ondatachannel = (ev) => {
        if (ev && ev.channel) this._setupDataChannel(peer, ev.channel);
      };
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          peer.p2pOpen = false;
          if (peer.pc === pc) peer.pc = null;
          this._emitStatus('connected');
        }
      };
      pc.oniceconnectionstatechange = () => {
        if (pc.iceConnectionState === 'disconnected' || pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'closed') {
          peer.p2pOpen = false;
          if (pc.iceConnectionState === 'failed' || pc.iceConnectionState === 'closed') {
            if (peer.pc === pc) peer.pc = null;
          }
          this._emitStatus('connected');
        }
      };
      return pc;
    }

    async _maybeStartWebRtc(peer) {
      if (this.destroyed || typeof RTCPeerConnection === 'undefined') return;
      if (peer.p2pOpen || (peer.pc && peer.pc.connectionState !== 'failed' && peer.pc.connectionState !== 'closed')) return;
      // Deterministic initiator avoids WebRTC offer glare cleanly across 2+ peers
      if (this.peerId >= peer.id) return;
      try {
        const pc = this._createPeerConnection(peer);
        if (!pc) return;
        const dc = pc.createDataChannel('w40k-sync', { ordered: true });
        this._setupDataChannel(peer, dc);
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        this._sendRaw({
          type: 'rtc_offer',
          to: peer.id,
          sdp: { type: offer.type, sdp: offer.sdp }
        }, { preferRelay: true });
      } catch {
        // Relay fallback stays seamlessly active even if WebRTC fails
      }
    }

    async _handleRtcOffer(peer, sdp) {
      if (this.destroyed || typeof RTCPeerConnection === 'undefined' || !sdp) return;
      try {
        const pc = this._createPeerConnection(peer);
        if (!pc) return;
        await pc.setRemoteDescription(sdp);
        for (const c of peer.pendingIce) {
          try { await pc.addIceCandidate(c); } catch { /* ignore */ }
        }
        peer.pendingIce = [];
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this._sendRaw({
          type: 'rtc_answer',
          to: peer.id,
          sdp: { type: answer.type, sdp: answer.sdp }
        }, { preferRelay: true });
      } catch { /* relay fallback stays active */ }
    }

    async _handleRtcAnswer(peer, sdp) {
      if (this.destroyed || !peer.pc || !sdp) return;
      try {
        await peer.pc.setRemoteDescription(sdp);
        for (const c of peer.pendingIce) {
          try { await peer.pc.addIceCandidate(c); } catch { /* ignore */ }
        }
        peer.pendingIce = [];
      } catch { /* ignore */ }
    }

    async _handleRtcIce(peer, candidate) {
      if (this.destroyed || !candidate) return;
      if (peer.pc && peer.pc.remoteDescription) {
        try { await peer.pc.addIceCandidate(candidate); } catch { /* ignore */ }
      } else {
        peer.pendingIce.push(candidate);
        if (peer.pendingIce.length > 40) peer.pendingIce.shift();
      }
    }

    // ---- Incoming Envelope Dispatcher ----

    _handleIncoming(msg, via) {
      if (this.destroyed || !msg || typeof msg !== 'object') return;
      if (msg.senderId === this.peerId) return;
      if (msg.to && msg.to !== this.peerId) return;
      if (this._markSeen(msg.msgId)) return;
      if (via === 'https') this._peerNeedsNtfy = true;

      // Handle 'leave' BEFORE _ensurePeer so stale/unknown leave notices never spawn & immediately delete a ghost peer!
      if (msg.type === 'leave') {
        const existing = this.peers.get(msg.senderId);
        if (existing) {
          try { if (existing.dc) existing.dc.close(); } catch { /* ignore */ }
          try { if (existing.pc) existing.pc.close(); } catch { /* ignore */ }
          this.peers.delete(msg.senderId);
          this._emitStatus('connected');
          this.onPeerChange(this.getStatusSnapshot());
        }
        return;
      }

      const peer = this._ensurePeer(msg.senderId, msg.senderRole, msg.senderName);
      peer.lastSeen = Date.now();

      switch (msg.type) {
        case 'hello':
          // Reply with hello_ack so the newcomer immediately discovers us too
          this._sendRaw({
            type: 'hello_ack',
            to: peer.id,
            permMode: this.permMode
          }, { preferRelay: via !== 'p2p' });
          if (this.role === 'host') {
            this.onSyncRequest(peer.id);
          } else if (msg.senderRole === 'host' && (msg.permMode === 'seats' || msg.permMode === 'shared')) {
            this.permMode = msg.permMode;
            this._emitStatus('connected');
          }
          if (via !== 'local') this._maybeStartWebRtc(peer);
          break;

        case 'hello_ack':
          if (msg.senderRole === 'host' && (msg.permMode === 'seats' || msg.permMode === 'shared')) {
            this.permMode = msg.permMode;
            this._emitStatus('connected');
          }
          if (via !== 'local') this._maybeStartWebRtc(peer);
          break;

        case 'ping':
          break;

        case 'leave':
          try { if (peer.dc) peer.dc.close(); } catch { /* ignore */ }
          try { if (peer.pc) peer.pc.close(); } catch { /* ignore */ }
          this.peers.delete(peer.id);
          this._emitStatus('connected');
          this.onPeerChange(this.getStatusSnapshot());
          break;

        case 'sync_req':
          if (this.role === 'host') {
            this.onSyncRequest(peer.id);
          }
          break;

        case 'state': {
          // Spectators can NEVER mutate game state!
          if (msg.senderRole === 'spectator') return;
          const msgRev = Number(msg.rev) || 0;
          // Ignore stale out-of-order state packets arriving late over slower fallback transports (e.g. ntfy/MQTT after WebRTC P2P)
          if (msgRev > 0 && peer.lastStateRev && msgRev < peer.lastStateRev) return;
          if (msgRev > 0) peer.lastStateRev = msgRev;
          if (msg.senderRole === 'host' && (msg.permMode === 'seats' || msg.permMode === 'shared')) {
            const permChanged = this.permMode !== msg.permMode;
            this.permMode = msg.permMode;
            if (permChanged) this._emitStatus('connected');
          }
          if (msgRev > this.rev) this.rev = msgRev;
          this.onRemoteState({
            game: msg.game,
            clock: msg.clock || null,
            permMode: msg.permMode || this.permMode,
            senderId: msg.senderId,
            senderRole: msg.senderRole,
            senderName: msg.senderName,
            rev: msgRev,
            via
          });
          break;
        }

        case 'secret_commit':
        case 'secret_reveal':
        case 'secret_reset':
          if (msg.senderRole === 'spectator') return;
          this.onSecretEvent(msg);
          break;

        case 'map_state':
          if (msg.senderRole === 'spectator' || !msg.map) return;
          this.onRemoteMapState({
            map: msg.map,
            senderId: msg.senderId,
            senderRole: msg.senderRole,
            senderName: msg.senderName,
            via
          });
          break;

        case 'dice_roll':
          if (msg.senderRole === 'spectator' || !msg.roll) return;
          this.onRemoteDiceRoll({
            roll: msg.roll,
            senderId: msg.senderId,
            senderRole: msg.senderRole,
            senderName: msg.senderName,
            via
          });
          break;

        case 'rtc_offer':
          this._handleRtcOffer(peer, msg.sdp);
          break;
        case 'rtc_answer':
          this._handleRtcAnswer(peer, msg.sdp);
          break;
        case 'rtc_ice':
          this._handleRtcIce(peer, msg.candidate);
          break;
      }
    }
  }

  return {
    CODE_ALPHABET,
    DEFAULT_MQTT_BROKERS,
    DEFAULT_ICE_SERVERS,
    generateRoomCode,
    normalizeRoomCode,
    deriveRoomTopic,
    mqttEncodeConnect,
    mqttEncodeSubscribe,
    mqttEncodePublish,
    mqttEncodePingreq,
    mqttEncodeDisconnect,
    mqttDecodePackets,
    encodeScoreboardSnapshot,
    decodeScoreboardSnapshot,
    LiveSyncSession
  };
}));
