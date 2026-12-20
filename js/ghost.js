// ============================================================
// Ghost goat: records your climb and replays your best one.
// A ghost remembers its mountain (seed + place, season, weather),
// so a ghost race happens on exactly the same mountain.
// Later the same ghost data can be uploaded so people race
// each other's ghosts online.
// ============================================================
import { PLACES, SEASONS, WEATHERS } from './scenario.js';

const KEY = 'goatup.ghost.v1';
const STEP = 0.05;          // 20 samples a second
const MAX = 20 * 300;       // record up to 5 minutes
const STATES = ['idle', 'run', 'jump', 'fall', 'hang', 'climb'];

export class GhostRecorder {
  constructor() { this.frames = []; this.t = 0; this.full = false; }
  sample(dt, g) {
    this.t += dt;
    if (this.t < STEP && this.frames.length) return;
    this.t = 0;
    if (this.frames.length >= MAX) { this.full = true; return; }
    this.frames.push([Math.round(g.x), Math.round(g.y), g.face, Math.max(0, STATES.indexOf(g.state))]);
  }
}

export function loadGhosts() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; }
}
export function ghostFor(level) { return loadGhosts()[level] || null; }
export function saveGhost(level, ghost) {
  const all = loadGhosts(); all[level] = ghost;
  try { localStorage.setItem(KEY, JSON.stringify(all)); } catch (e) { /* storage full or unavailable */ }
}

// plays a saved ghost back in time with the race clock
export class GhostPlayer {
  constructor(data) {
    this.data = data;
    this.goat = { x: 0, y: 0, face: 1, state: 'idle', rank: data.rank, color: data.bandana,
      anim: { sx: 1, sy: 1, tilt: 0, spin: 0, run: 0, eat: 0, celebrate: 0, blink: 1 } };
    this.done = false;
    this.at(0);
  }
  at(time) {
    const f = this.data.frames, i = time / STEP, a = Math.min(f.length - 1, Math.floor(i)), b = Math.min(f.length - 1, a + 1), k = Math.min(1, i - a);
    const A = f[a], B = f[b], g = this.goat;
    g.x = A[0] + (B[0] - A[0]) * k; g.y = A[1] + (B[1] - A[1]) * k;
    g.face = A[2]; g.state = STATES[A[3]] || 'idle';
    g.anim.run = time * 14;
    this.done = i >= f.length - 1;
  }
}

// ---- challenge links: pack a ghost into a short-ish link a friend can open ----
// frames are stored as differences from the previous frame, then compressed
const b64url = (bytes) => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64url = (str) => { const s = atob(str.replace(/-/g, '+').replace(/_/g, '/')); const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out; };
async function pipe(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }

export async function encodeGhost(g, name = '') {
  let px = 0, py = 0;
  const flat = [];
  for (const [x, y, f, s] of g.frames) { flat.push(x - px, y - py, (f > 0 ? 1 : 0) + s * 2); px = x; py = y; }
  const body = { v: 1, n: name.slice(0, 16), l: g.level, sd: g.seed, p: g.placeId, se: g.seasonId, w: g.weatherId, t: Math.round(g.time * 100), r: g.rank, sk: g.skin, dc: g.deco, bd: g.bandana, f: flat };
  const raw = new TextEncoder().encode(JSON.stringify(body));
  if (!window.CompressionStream) return 'j' + b64url(raw);
  return 'z' + b64url(await pipe(raw, new CompressionStream('deflate-raw')));
}

export async function decodeGhost(code) {
  try {
    let bytes = unb64url(code.slice(1));
    if (code[0] === 'z') bytes = await pipe(bytes, new DecompressionStream('deflate-raw'));
    const b = JSON.parse(new TextDecoder().decode(bytes));
    if (b.v !== 1 || !Array.isArray(b.f) || b.f.length < 6 || b.f.length > MAX * 3) return null;
    const frames = []; let x = 0, y = 0;
    for (let i = 0; i + 2 < b.f.length; i += 3) { x += +b.f[i] || 0; y += +b.f[i + 1] || 0; const c = +b.f[i + 2] || 0; frames.push([x, y, c & 1 ? 1 : -1, Math.min(STATES.length - 1, c >> 1)]); }
    const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
    if (!has(PLACES, b.p) || !has(SEASONS, b.se) || !has(WEATHERS, b.w)) return null;
    const lv = Math.max(0, Math.min(5, b.l | 0));
    return { friend: true, name: String(b.n || '').slice(0, 16), level: lv, seed: b.sd | 0, placeId: String(b.p), seasonId: String(b.se), weatherId: String(b.w),
      time: (b.t | 0) / 100, frames, rank: String(b.r), skin: String(b.sk), deco: String(b.dc), bandana: /^#[0-9a-f]{6}$/i.test(b.bd) ? b.bd : '#e2463a' };
  } catch (e) { return null; }
}
