// ============================================================
// Multiplayer screen: name, quick match, create / join a room,
// the lobby, starting races and the finish ranking.
// ============================================================
import { Net, cleanCode } from './net.js';
import { randomScenario, PLACES, SEASONS, WEATHERS } from './scenario.js';
import { skinById } from './store.js';
import { LEVELS } from './config.js';
import { formatTime } from './ui.js';

const $ = (id) => document.getElementById(id);
const NAME_KEY = 'goatup.name';

export class MultiUI {
  constructor(game, ui, sound) {
    Object.assign(this, { game, ui, sound });
    this.net = null;
    let name = '';
    try { name = localStorage.getItem(NAME_KEY) || ''; } catch (e) { /* storage off */ }
    $('mpName').value = name || `Goat${Math.floor(100 + Math.random() * 900)}`;
    $('mpName').addEventListener('change', () => this.saveName());
    $('codeInput').addEventListener('input', (e) => { e.target.value = cleanCode(e.target.value); });
    $('codeInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') this.join($('codeInput').value); });
    game.onResults = (s) => this.onResults(s);
    // coming back from another app (for example after sending the code): reconnect the room
    document.addEventListener('visibilitychange', () => { if (!document.hidden && this.net) this.net.wake(); });
  }

  // ---------- screen ----------
  open() {
    this.ui.show('multi');
    this.view(this.net ? 'lobby' : 'start');
    if (this.net) this.paintLobby();
  }
  view(v) {
    $('mpStart').classList.toggle('hidden', v !== 'start');
    $('mpLobby').classList.toggle('hidden', v !== 'lobby');
    $('mpName').disabled = v === 'lobby';
    $('mpBack').textContent = v === 'lobby' ? 'Leave room' : 'Back';
    if (v === 'start') this.status('');
  }
  status(t) { $('mpStatus').textContent = t; }
  busy(on) { for (const id of ['quickBtn', 'createBtn', 'joinBtn']) $(id).disabled = on; }
  saveName() {
    const n = $('mpName').value.trim().slice(0, 14) || 'Goat';
    $('mpName').value = n;
    try { localStorage.setItem(NAME_KEY, n); } catch (e) { /* storage off */ }
    return n;
  }
  me() {
    const p = this.game.progress;
    return { name: this.saveName(), skin: p.skin, deco: p.deco, rank: LEVELS[p.unlocked].rank, bandana: skinById(p.skin).bandana };
  }

  // ---------- connecting ----------
  makeNet() {
    if (this.net) this.net.leave();
    const net = new Net(this.me());
    net.on('roster', () => this.paintLobby());
    net.on('start', (setup) => this.go(setup));
    net.on('fin', () => this.paintRank());
    net.on('hostLeft', () => this.lost('The host left the room.'));
    net.on('error', (e) => { if (e && e.type === 'network') this.status('Connection trouble… retrying'); });
    this.net = net;
    return net;
  }

  explain(e) {
    const m = e && e.message;
    return m === 'no-room' ? 'No room with that code. Check the letters.'
      : m === 'full' ? 'That room is full (4 players max).'
      : m === 'started' ? 'That race already started. Try again in a minute.'
      : m === 'offline' ? 'Multiplayer needs an internet connection.'
      : m === 'busy' ? 'All public races are busy. Create a room instead.'
      : m === 'timeout' || m === 'failed' ? 'Could not reach the room. Ask your friend to keep the game open on the room screen, then try again.'
      : 'Could not connect. Check your internet and try again.';
  }

  async quick() {
    this.busy(true);
    const net = this.makeNet();
    try {
      const how = await net.quickMatch((t) => this.status(t));
      this.view('lobby'); this.paintLobby();
      this.status(how === 'hosting' ? 'Waiting for someone to join… The race starts by itself 15 s after another player joins.' : 'Joined! Waiting for the race to start…');
    } catch (e) { net.leave(); this.net = null; this.status(this.explain(e)); }
    this.busy(false);
  }

  async create() {
    this.busy(true); this.status('Creating room…');
    const net = this.makeNet();
    try { await net.createRoom(); this.view('lobby'); this.paintLobby(); this.status('Share the code, then come back here. Keep this screen open until your friends join.'); }
    catch (e) { net.leave(); this.net = null; this.status(this.explain(e)); }
    this.busy(false);
  }

  async join(code) {
    code = cleanCode(code);
    if (code.length !== 5) { this.status('Room codes have 5 letters.'); return; }
    this.busy(true); this.status('Joining… on mobile data this can take up to half a minute.');
    const net = this.makeNet();
    try { await net.joinRoom(code); this.view('lobby'); this.paintLobby(); this.status('Joined! Waiting for the host to start…'); }
    catch (e) { net.leave(); this.net = null; this.status(this.explain(e)); }
    this.busy(false);
  }

  leave() {
    if (this.net) this.net.leave();
    this.net = null; this.game.net = null;
    clearTimeout(this.autoT); this.autoT = 0;
    this.view('start');
  }

  lost(msg) {
    this.leave();
    if (this.game.mode === 'play' || this.game.mode === 'countdown' || this.game.mode === 'paused') {
      this.ui.banner('Host left', 'You can keep climbing on your own', 'camp');
      return;
    }
    this.ui.show('multi'); this.status(msg);
  }

  // ---------- lobby ----------
  paintLobby() {
    const net = this.net;
    if (!net) return;
    $('roomLabel').textContent = net.quick ? 'Public race' : 'Room code';
    $('roomCode').textContent = net.quick ? 'OPEN' : net.code;
    $('inviteBtn').classList.toggle('hidden', net.quick);
    const list = $('mpPlayers'); list.textContent = '';
    for (const p of net.players) {
      const li = document.createElement('li');
      const dot = document.createElement('i'); dot.style.background = p.color;
      const n = document.createElement('span'); n.textContent = p.name + (p.id === net.id ? ' (you)' : '');
      li.append(dot, n);
      if (net.players[0] && p.id === net.players[0].id) { const h = document.createElement('em'); h.textContent = 'host'; li.append(h); }
      list.append(li);
    }
    const go = $('mpGo');
    go.classList.toggle('hidden', !net.isHost);
    go.disabled = net.players.length < 2;
    go.textContent = net.players.length < 2 ? 'Waiting for players…' : `Start race (${net.players.length} goats)`;
    // public races start by themselves so nobody waits for a host who left the screen
    if (net.isHost && net.quick && net.players.length >= 2 && !net.started && !this.autoT) {
      this.autoT = setTimeout(() => { this.autoT = 0; if (this.net && this.net.players.length >= 2 && !this.net.started) this.startRace(); }, 15000);
    }
    if (this.ui.current === 'results') this.paintRank();
  }

  async invite() {
    const url = `${location.origin}${location.pathname}#room=${this.net.code}`;
    const text = `Race me in GOAT UP! Room code ${this.net.code}:`;
    try {
      if (navigator.share && $('app').classList.contains('touch')) { await navigator.share({ title: 'GOAT UP! race', text, url }); return; }
      await navigator.clipboard.writeText(`${text} ${url}`);
      this.status('Invite link copied! Paste it to your friends.');
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      const box = $('roomLink'); box.value = url; box.classList.remove('hidden'); box.select();
      this.status('Copy this link and send it to your friends.');
    }
  }

  startRace() {
    const net = this.net;
    if (!net || !net.isHost || net.players.length < 2) return;
    clearTimeout(this.autoT); this.autoT = 0;
    const sc = randomScenario();
    net.startRace({ level: this.game.progress.level, seed: Math.floor(Math.random() * 1e9), placeId: sc.placeId, seasonId: sc.seasonId, weatherId: sc.weatherId });
  }

  go(setup) {
    const has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
    if (!setup || !has(PLACES, setup.placeId) || !has(SEASONS, setup.seasonId) || !has(WEATHERS, setup.weatherId)) return;
    const safe = { level: Math.max(0, Math.min(LEVELS.length - 1, setup.level | 0)), seed: setup.seed | 0, placeId: setup.placeId, seasonId: setup.seasonId, weatherId: setup.weatherId };
    try { this.game.startMulti(safe, this.net); } catch (e) { this.status('Could not load that race.'); }
  }

  // ---------- after the race ----------
  onResults(s) {
    const mp = !!(s.mp && this.net);
    $('mpRank').classList.toggle('hidden', !mp);
    if (!mp) return;
    for (const id of ['raceBtn', 'challengeBtn', 'replayBtn', 'resPrev', 'resEagle', 'resFoodTypes']) $(id).classList.add('hidden');
    $('againBtn').textContent = 'Back to lobby';
    $('againBtn').dataset.action = 'lobby';
    this.paintRank();
  }

  paintRank() {
    const net = this.net, ol = $('mpRank');
    if (!net) return;
    const players = [...net.players].sort((a, b) => (a.fin ?? 1e9) - (b.fin ?? 1e9));
    ol.textContent = '';
    for (const p of players) {
      const li = document.createElement('li');
      if (p.id === net.id) li.className = 'me';
      const dot = document.createElement('i'); dot.style.background = p.color;
      const n = document.createElement('span'); n.textContent = p.name;
      const t = document.createElement('em'); t.textContent = p.fin != null ? formatTime(p.fin, true) : 'still climbing…';
      li.append(dot, n, t); ol.append(li);
    }
    const first = players[0];
    if (first && first.fin != null) $('resKicker').textContent = first.id === net.id ? 'You won the race!' : `${first.name} won the race`;
  }

  backToLobby() {
    this.game.toMenu();
    if (this.net && this.net.isHost) this.net.backToLobby();
    this.open();
  }
}
