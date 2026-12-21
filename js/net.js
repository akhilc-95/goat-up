// ============================================================
// Live multiplayer, guest style (no accounts).
// Players connect straight to each other with WebRTC (PeerJS).
// One player is the HOST: they pick the mountain, start the race and
// pass everyone's goat positions on to everyone else (a star shape).
//
//   Create room  -> you host, friends join with a 5-letter code or link
//   Join room    -> connect to a host by code
//   Quick match  -> join any open public race, or host one others can join
//
// Messages (all small JSON objects, field "t" is the type):
//   hello {me}            client -> host: who I am
//   roster {players,open} host -> all: everyone in the room
//   start {setup}         host -> all: mountain + go
//   st {id,x,y,f,s,h}     positions (client -> host, host -> all as "sts")
//   fin {id,time}         someone reached the summit
//   full / started        host -> client: cannot join right now
// ============================================================
const PREFIX = 'goatup-v1-';
const QUICK_SLOTS = 5;
const MAX_PLAYERS = 4;
const SEND_EVERY = 1 / 15;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const PLAYER_COLORS = ['#e2463a', '#2f8fe0', '#f2b822', '#8a5cf0'];

// Phones on mobile data (and many home and office routers) often cannot
// connect straight to each other. STUN finds a direct path when one exists;
// TURN relays the game data when it does not, so friends on 4G/5G can still join.
// The relay below is the free Open Relay project (metered.ca), which uses
// time-limited passwords made from its public shared secret.
const STUN = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:global.stun.twilio.com:3478' }];
const RELAY_HOST = 'staticauth.openrelay.metered.ca';
const RELAY_SECRET = 'openrelayprojectsecret';

async function relayServers() {
  try {
    if (!(window.crypto && crypto.subtle)) return [];
    const username = String(Math.floor(Date.now() / 1000) + 24 * 3600);   // valid for one day
    const enc = new TextEncoder();
    const key = await crypto.subtle.importKey('raw', enc.encode(RELAY_SECRET), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(username)));
    const credential = btoa(String.fromCharCode(...sig));
    return [{
      urls: [`turn:${RELAY_HOST}:80`, `turn:${RELAY_HOST}:80?transport=tcp`, `turn:${RELAY_HOST}:443`, `turns:${RELAY_HOST}:443?transport=tcp`],
      username, credential,
    }];
  } catch (e) { return []; }
}

async function peerOptions() {
  const q = new URLSearchParams(location.search);
  const config = { iceServers: [...STUN, ...(await relayServers())] };
  // testing: ?relay=1 forces every connection through the relay, like two phones on mobile data
  if (q.get('relay') === '1') config.iceTransportPolicy = 'relay';
  const opts = { debug: 0, config };
  // tests can point at a local signalling server: ?peer=localhost:9000
  const local = q.get('peer');
  if (local) { const [host, port] = local.split(':'); Object.assign(opts, { host, port: +port || 9000, path: '/', secure: false }); }
  return opts;
}

export function makeCode() { let s = ''; for (let i = 0; i < 5; i++) s += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]; return s; }
export function cleanCode(c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5); }

export class Net {
  constructor(me) {
    this.me = me;               // {name, skin, deco, rank, bandana}
    this.peer = null; this.conns = new Map(); this.host = null;
    this.isHost = false; this.code = ''; this.quick = false;
    this.players = [];          // [{id,name,skin,deco,rank,color,fin}]
    this.started = false;
    this.handlers = {};
    this.sendT = 0;
    this.states = new Map();    // id -> latest position
    this.heard = new Map();     // id -> last time we heard from them (ms)
    // heartbeat: notice quickly when someone closes the game or loses signal
    this.beat = setInterval(() => this.heartbeat(), 2000);
    this.onHide = () => this.leave();
    window.addEventListener('pagehide', this.onHide);
  }
  heartbeat() {
    const now = Date.now();
    if (this.isHost) {
      for (const c of this.conns.values()) safeSend(c, { t: 'ping' });
      for (const [id, c] of this.conns) if (now - (this.heard.get(id) || now) > 9000) { try { c.close(); } catch (e) { /* closed */ } this.dropClient(id); }
    } else if (this.host) {
      safeSend(this.host, { t: 'ping' });
      if (now - (this.heard.get('host') || now) > 9000) { const h = this.host; this.host = null; try { h.close(); } catch (e) { /* closed */ } this.emit('hostLeft'); }
    }
  }
  on(ev, fn) { this.handlers[ev] = fn; }
  emit(ev, ...a) { const f = this.handlers[ev]; if (f) f(...a); }
  get id() { return this.peer && this.peer.id; }

  // ---------- opening a connection to the matchmaking server ----------
  async openPeer(id) {
    const opts = await peerOptions();
    return new Promise((resolve, reject) => {
      if (!window.Peer) { reject(new Error('offline')); return; }
      const p = id ? new window.Peer(id, opts) : new window.Peer(opts);
      const fail = (e) => { cleanup(); try { p.destroy(); } catch (x) { /* already closed */ } reject(e); };
      const ok = () => { cleanup(); resolve(p); };
      const timer = setTimeout(() => fail(new Error('timeout')), 9000);
      const cleanup = () => { clearTimeout(timer); p.off('open', ok); p.off('error', fail); };
      p.on('open', ok); p.on('error', fail);
    });
  }

  // ---------- hosting ----------
  async createRoom(quickSlot = 0) {
    this.quick = !!quickSlot;
    this.code = quickSlot ? `Q${quickSlot}` : makeCode();
    const id = PREFIX + (quickSlot ? `quick-${quickSlot}` : `room-${this.code}`);
    this.peer = await this.openPeer(id);
    this.isHost = true;
    this.players = [{ id: this.id, ...this.me, color: PLAYER_COLORS[0], fin: null }];
    this.peer.on('connection', (c) => this.acceptClient(c));
    this.peer.on('error', (e) => this.emit('error', e));
    this.peer.on('disconnected', () => { try { this.peer.reconnect(); } catch (e) { /* closed */ } });
    this.emit('roster', this.players);
    return this.code;
  }

  acceptClient(c) {
    c.on('open', () => {
      if (this.started) { c.send({ t: 'started' }); setTimeout(() => c.close(), 300); return; }
      if (this.players.length >= MAX_PLAYERS) { c.send({ t: 'full' }); setTimeout(() => c.close(), 300); return; }
      this.conns.set(c.peer, c);
      this.heard.set(c.peer, Date.now());
    });
    c.on('data', (m) => this.hostData(c, m));
    const gone = () => this.dropClient(c.peer);
    c.on('close', gone); c.on('error', gone);
  }

  dropClient(id) {
    if (!this.conns.has(id)) return;
    this.conns.delete(id); this.states.delete(id); this.heard.delete(id);
    this.players = this.players.filter((p) => p.id !== id);
    this.broadcastRoster();
    this.emit('left', id);
  }

  hostData(c, m) {
    if (!m || typeof m !== 'object' || !this.conns.has(c.peer)) return;
    this.heard.set(c.peer, Date.now());
    if (m.t === 'hello') {
      const used = new Set(this.players.map((p) => p.color));
      const color = PLAYER_COLORS.find((k) => !used.has(k)) || PLAYER_COLORS[1];
      const me = clean(m.me);
      const existing = this.players.find((p) => p.id === c.peer);
      if (existing) Object.assign(existing, me); else this.players.push({ id: c.peer, ...me, color, fin: null });
      this.broadcastRoster();
    } else if (m.t === 'st') {
      this.states.set(c.peer, cleanState(c.peer, m));
    } else if (m.t === 'fin') {
      this.markFinished(c.peer, +m.time);
    }
  }

  broadcastRoster() {
    const msg = { t: 'roster', players: this.players, open: !this.started && this.players.length < MAX_PLAYERS, code: this.code, quick: this.quick };
    for (const c of this.conns.values()) safeSend(c, msg);
    this.emit('roster', this.players);
  }

  startRace(setup) {
    if (!this.isHost) return;
    this.started = true;
    for (const p of this.players) p.fin = null;
    this.states.clear();
    const msg = { t: 'start', setup };
    for (const c of this.conns.values()) safeSend(c, msg);
    this.broadcastRoster();
    this.emit('start', setup);
  }
  backToLobby() {
    if (!this.isHost) return;
    this.started = false;
    this.broadcastRoster();
  }

  markFinished(id, time) {
    const p = this.players.find((q) => q.id === id);
    if (!p || p.fin) return;
    p.fin = Math.max(0, Math.min(3600, time || 0));
    if (this.isHost) { for (const c of this.conns.values()) safeSend(c, { t: 'fin', id, time: p.fin }); }
    this.emit('fin', id, p.fin);
    this.emit('roster', this.players);
  }

  // ---------- joining ----------
  async joinRoom(code) {
    const id = PREFIX + `room-${cleanCode(code)}`;
    // a slow phone network can need more than one try, so try twice before giving up
    try { return await this.connectTo(id, cleanCode(code), 20000); } catch (e) {
      if (e.message !== 'timeout' && e.message !== 'failed') throw e;
      return this.connectTo(id, cleanCode(code), 20000);
    }
  }

  async connectTo(hostId, code, wait = 8000) {
    if (!this.peer) this.peer = await this.openPeer();
    return new Promise((resolve, reject) => {
      let done = false;
      const finish = (err) => { if (done) return; done = true; clearTimeout(timer); this.peer.off('error', onErr); err ? reject(err) : resolve(code); };
      const onErr = (e) => { if (e && e.type === 'peer-unavailable') finish(new Error('no-room')); };
      this.peer.on('error', onErr);
      const c = this.peer.connect(hostId, { reliable: true });
      const timer = setTimeout(() => { try { c.close(); } catch (e) { /* closed */ } finish(new Error('timeout')); }, wait);
      c.on('open', () => { c.send({ t: 'hello', me: this.me }); });
      c.on('data', (m) => {
        if (!m || typeof m !== 'object') return;
        if (m.t === 'full' || m.t === 'started') { finish(new Error(m.t)); return; }
        this.heard.set('host', Date.now());
        if (m.t === 'roster' && !done) {
          this.host = c; this.isHost = false; this.code = String(m.code || code); this.quick = !!m.quick;
          c.on('close', () => { if (this.host === c) { this.host = null; this.emit('hostLeft'); } });
          finish();
        }
        this.clientData(m);
      });
      c.on('error', () => finish(new Error('failed')));
    });
  }

  // phones pause web pages in the background; when the game comes back, reconnect the room
  wake() {
    if (this.peer && !this.peer.destroyed && this.peer.disconnected) { try { this.peer.reconnect(); } catch (e) { /* closed */ } }
  }

  clientData(m) {
    if (m.t === 'roster' && Array.isArray(m.players)) {
      this.players = m.players.slice(0, MAX_PLAYERS).map((p) => ({ ...clean(p), id: String(p.id), color: PLAYER_COLORS.includes(p.color) ? p.color : PLAYER_COLORS[1], fin: typeof p.fin === 'number' ? p.fin : null }));
      this.emit('roster', this.players);
    } else if (m.t === 'start' && m.setup) {
      this.states.clear();
      this.emit('start', m.setup);
    } else if (m.t === 'sts' && Array.isArray(m.list)) {
      for (const s of m.list.slice(0, MAX_PLAYERS)) if (s && s.id !== this.id) this.states.set(String(s.id), cleanState(String(s.id), s));
    } else if (m.t === 'fin') {
      this.markFinished(String(m.id), +m.time);
    }
  }

  // ---------- quick match: join an open public race, or host one ----------
  async quickMatch(onStatus) {
    let free = 0;
    for (let n = 1; n <= QUICK_SLOTS; n++) {
      onStatus && onStatus(`Looking for players… (${n}/${QUICK_SLOTS})`);
      try { await this.connectTo(PREFIX + `quick-${n}`, `Q${n}`); return 'joined'; } catch (e) {
        if (e.message === 'no-room' && !free) free = n;
      }
    }
    if (!free) throw new Error('busy');
    // nobody waiting: become the host of a public race
    if (this.peer) { try { this.peer.destroy(); } catch (e) { /* closed */ } this.peer = null; }
    for (let n = free; n <= QUICK_SLOTS; n++) {
      try { await this.createRoom(n); return 'hosting'; } catch (e) { /* slot just taken, try next */ }
    }
    throw new Error('busy');
  }

  // ---------- sending my goat ----------
  tick(dt, goat, height) {
    this.sendT += dt;
    if (this.sendT < SEND_EVERY) return;
    this.sendT = 0;
    const st = { t: 'st', id: this.id, x: Math.round(goat.x), y: Math.round(goat.y), f: goat.face, s: goat.state, h: Math.round(height) };
    if (this.isHost) {
      this.states.set(this.id, st);
      const list = [...this.states.values()];
      for (const c of this.conns.values()) safeSend(c, { t: 'sts', list });
    } else if (this.host) safeSend(this.host, st);
  }
  finished(time) {
    if (this.isHost) this.markFinished(this.id, time);
    else if (this.host) { safeSend(this.host, { t: 'fin', time }); }
  }

  leave() {
    clearInterval(this.beat);
    window.removeEventListener('pagehide', this.onHide);
    try { if (this.host) this.host.close(); for (const c of this.conns.values()) c.close(); } catch (e) { /* closed */ }
    try { if (this.peer) this.peer.destroy(); } catch (e) { /* closed */ }
    this.peer = null; this.conns.clear(); this.host = null; this.players = []; this.states.clear();
  }
}

function safeSend(c, m) { try { if (c.open) c.send(m); } catch (e) { /* dropped */ } }
const STATES = ['idle', 'run', 'jump', 'fall', 'hang', 'climb'];
function cleanState(id, m) {
  return { id, x: +m.x || 0, y: +m.y || 0, f: m.f > 0 ? 1 : -1, s: STATES.includes(m.s) ? m.s : 'idle', h: +m.h || 0 };
}
function clean(me = {}) {
  return {
    name: String(me.name || 'Goat').slice(0, 14),
    skin: String(me.skin || 'classic').slice(0, 20),
    deco: String(me.deco || 'none').slice(0, 20),
    rank: String(me.rank || 'bronze').slice(0, 20),
  };
}
