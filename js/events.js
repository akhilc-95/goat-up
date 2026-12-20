// ============================================================
// Mountain events: make every climb different.
// The "director" picks a random event every so often. Every event has
// a WARNING phase first (banner, sound, markers on screen) so players
// can react, then an ACTIVE phase, then calm again.
//
//   rockfall   Boulders roll down. Red marks at the top show where.
//   avalanche  Snow pours down one side. Get to the other side.
//   wind       Strong wind pushes goats sideways for a while.
//   golden     Treasure food appears on the ledges above for a while.
//   shaky      Every ledge crumbles shortly after you land on it.
//   fog        Thick fog hides the route ahead.
//   beast      A giant creature rises from below. Climb fast!
//
// To add a new event: add an entry to TYPES and handle its name in
// start(), update(), finish() and the draw functions.
// ============================================================
import { WORLD_W, WALL, PHYS } from './config.js';
import { clamp } from './rng.js';

const TAU = Math.PI * 2;

export const TYPES = {
  rockfall:  { name: 'Rockfall',          warn: 'Boulders incoming! Watch the red marks.', warnTime: 2.0, dur: 6,  good: false },
  avalanche: { name: 'Avalanche',         warn: 'Snow is coming down one side. Move across!', warnTime: 2.6, dur: 3.5, good: false, minHeight: 900 },
  wind:      { name: 'Crazy wind',        warn: '', warnTime: 2.0, dur: 7,  good: false },
  golden:    { name: 'Golden Mountain',   warn: 'Treasure on the ledges above. Grab it fast!', warnTime: 1.2, dur: 12, good: true },
  shaky:     { name: 'Shaky Mountain',    warn: 'Ledges crumble soon after you land. Keep moving!', warnTime: 2.2, dur: 10, good: false },
  fog:       { name: 'Mystery fog',       warn: 'Fog is rolling in. Remember the route!', warnTime: 2.0, dur: 8,  good: false },
  beast:     { name: 'Mountain Beast',    warn: 'Something huge is waking below. Climb!', warnTime: 3.0, dur: 10, good: false, minHeight: 500 },
};

export class EventDirector {
  constructor(level, skill = 1) {
    this.level = level;
    this.skill = skill;
    this.next = 11;          // first event after this many seconds of climbing
    this.cur = null;         // { type, phase:'warn'|'active', t, ... }
    this.last = null;
    this.rocks = [];
    this.markers = [];
    this.events = [];
    this.wind = 0;
    this.fog = 0;
    this.beast = null;
    this.goldFoods = [];
    this.count = 0;
  }

  emit(type, extra) { this.events.push({ type, ...extra }); }

  get warning() {
    if (!this.cur) return null;
    const T = TYPES[this.cur.type];
    return { warnTotal: T.warnTime, durTotal: T.dur, type: this.cur.type, name: T.name, phase: this.cur.phase, left: this.cur.phase === 'warn' ? T.warnTime - this.cur.t : T.dur - this.cur.t, good: T.good, dir: this.cur.dir };
  }

  pick(height) {
    const options = Object.keys(TYPES).filter((k) => k !== this.last && (!TYPES[k].minHeight || height >= TYPES[k].minHeight));
    // a gentler mix early on, everything later
    const weights = { rockfall: 3, avalanche: 2, wind: 3, golden: 2, shaky: 2, fog: 2, beast: this.count >= 2 ? 2 : 0 };
    const pool = [];
    for (const k of options) for (let i = 0; i < (weights[k] || 1); i++) pool.push(k);
    return pool[Math.floor(Math.random() * pool.length)] || 'wind';
  }

  // ---------- main update; game = the Game object ----------
  update(dt, game, playing) {
    const g = game.goat;
    this.updateRocks(dt, game);
    this.fog += ((this.cur && this.cur.type === 'fog' && this.cur.phase === 'active' ? 1 : 0) - this.fog) * Math.min(1, dt * 2.2);
    if (!playing) { if (this.cur && !playing) this.wind *= 0.95; return; }

    if (!this.cur) {
      this.next -= dt;
      if (this.next <= 0) this.begin(this.pick(-g.y), game);
      return;
    }
    const c = this.cur, T = TYPES[c.type];
    c.t += dt;
    if (c.phase === 'warn') {
      this.warnTick(dt, game);
      if (c.t >= T.warnTime) { c.phase = 'active'; c.t = 0; this.start(game); }
    } else {
      this.activeTick(dt, game);
      if (c.t >= T.dur) this.finish(game);
    }
  }

  begin(type, game) {
    const g = game.goat;
    this.cur = { type, phase: 'warn', t: 0 };
    this.count++;
    const c = this.cur;
    if (type === 'wind') c.dir = Math.random() < 0.5 ? -1 : 1;
    if (type === 'avalanche') c.side = g.x < WORLD_W / 2 ? 0 : 1; // the side you are on
    if (type === 'rockfall') {
      // plan the boulders now so each gets its own red warning mark
      const n = Math.round(4 + this.level.guards * 12 * this.skill);
      c.plan = [];
      for (let i = 0; i < n; i++) c.plan.push({ at: 0.3 + i * (5.2 / n) + Math.random() * 0.3, x: null, spawned: false });
    }
    let warn = TYPES[type].warn;
    if (type === 'wind') warn = `Strong wind from the ${c.dir > 0 ? 'left' : 'right'}! Hold on.`;
    this.emit('warn', { name: TYPES[type].name, text: warn, good: TYPES[type].good, kind: type });
  }

  warnTick(dt, game) {
    const c = this.cur;
    if (c.type === 'beast' || c.type === 'avalanche') game.cam.shake = Math.max(game.cam.shake, 2 + c.t * 1.5);
    if (c.type === 'shaky' && Math.random() < 0.3) game.cam.shake = Math.max(game.cam.shake, 1.5);
  }

  start(game) {
    const c = this.cur, g = game.goat, m = game.mountain;
    this.emit('start', { kind: c.type, name: TYPES[c.type].name });
    if (c.type === 'shaky') m.shaky = true;
    if (c.type === 'beast') this.beast = { line: g.y + 760, speed: 150 * this.skill + this.level.guards * 120, t: 0, out: false };
    if (c.type === 'golden') {
      // treasure on the ledges above
      const above = m.platforms.filter((p) => p.y < g.y - 60 && p.y > g.y - 1100 && p.kind !== 'ground');
      for (const p of above) {
        const n = p.kind === 'camp' ? 4 : p.w > 100 ? 2 : 1;
        for (let i = 0; i < n; i++) {
          const f = { id: 10000 + m.foods.length, type: Math.random() < 0.35 ? 'mineral' : 'golden', x: p.x + (i + 0.5) * (p.w / n), y: p.y - 24, taken: false, bob: Math.random() * 6, temp: true, pop: 0.35 };
          if (p.kind === 'moving') { f.plat = p; f.off = f.x - p.x; }
          m.foods.push(f); this.goldFoods.push(f);
        }
      }
    }
  }

  activeTick(dt, game) {
    const c = this.cur, g = game.goat;
    if (c.type === 'wind') {
      const ramp = Math.min(1, c.t / 0.8) * Math.min(1, (TYPES.wind.dur - c.t) / 0.8);
      const gust = 0.75 + 0.25 * Math.sin(c.t * 5);
      this.wind = c.dir * 1250 * ramp * gust * clamp(this.skill, 0.9, 1.2);
    }
    if (c.type === 'rockfall') {
      for (const r of c.plan) {
        if (!r.spawned && r.x === null && c.t > r.at - 1.1) r.x = clamp(g.x + (Math.random() - 0.5) * 340, WALL + 30, WORLD_W - WALL - 30); // red mark appears
        if (!r.spawned && c.t >= r.at) {
          r.spawned = true;
          this.rocks.push({ x: r.x, y: game.cam.y - 60, vx: (Math.random() - 0.5) * 60, vy: 200, r: 17 + Math.random() * 9, rot: 0, life: 7 });
        }
      }
    }
    if (c.type === 'avalanche') {
      if (g.hurt <= 0 && !game.over) {
        const x0 = c.side ? WORLD_W / 2 - 15 : 0, x1 = c.side ? WORLD_W : WORLD_W / 2 + 15;
        if (g.x > x0 && g.x < x1) this.emit('hit', { dir: c.side ? -1 : 1, by: 'avalanche', down: true });
      }
    }
    if (c.type === 'beast' && this.beast) {
      const b = this.beast;
      b.t += dt;
      const ending = TYPES.beast.dur - c.t < 1.5;
      b.line += (ending ? 400 : -b.speed) * dt;
      // never too far behind: it stays within reach of the goat
      if (b.line > g.y + 820) b.line = g.y + 820;
      game.cam.shake = Math.max(game.cam.shake, 2.5);
      if (!ending && g.hurt <= 0 && g.y > b.line - 30) {
        this.emit('hit', { dir: g.x < WORLD_W / 2 ? 1 : -1, by: 'beast', up: true });
        b.line = g.y + 380;
      }
    }
  }

  finish(game) {
    const c = this.cur, m = game.mountain;
    if (c.type === 'shaky') m.shaky = false;
    if (c.type === 'golden') {
      for (const f of this.goldFoods) if (!f.taken) { f.taken = true; this.emit('fade', { x: f.x, y: f.y }); }
      m.foods = m.foods.filter((f) => !f.temp || !f.taken);
      this.goldFoods = [];
    }
    if (c.type === 'beast') this.beast = null;
    this.wind = 0;
    this.emit('end', { kind: c.type });
    this.last = c.type;
    this.cur = null;
    const [a, b] = this.level.eventGap;
    this.next = (a + Math.random() * (b - a)) / clamp(this.skill, 0.85, 1.3);
  }

  updateRocks(dt, game) {
    const m = game.mountain, g = game.goat;
    for (const r of this.rocks) {
      r.life -= dt;
      const prevY = r.y;
      r.vy = Math.min(r.vy + 1500 * dt, 1100);
      r.x += r.vx * dt; r.y += r.vy * dt;
      r.rot += r.vx * dt / r.r;
      if (r.x < WALL + r.r) { r.x = WALL + r.r; r.vx = Math.abs(r.vx); }
      if (r.x > WORLD_W - WALL - r.r) { r.x = WORLD_W - WALL - r.r; r.vx = -Math.abs(r.vx); }
      if (r.vy > 0) {
        for (const p of m.near(prevY + r.r - 2, r.y + r.r + 2)) {
          if (!m.isSolid(p) || r.x < p.x || r.x > p.x + p.w) continue;
          r.y = p.y - r.r;
          r.vy = -r.vy * 0.42;
          if (Math.abs(r.vx) < 60) r.vx = (Math.random() < 0.5 ? -1 : 1) * (90 + Math.random() * 80);
          this.emit('bounce', { x: r.x, y: p.y, big: r.vy < -150 });
          break;
        }
      }
      if (g.hurt <= 0 && !game.over && Math.hypot(r.x - g.x, r.y - (g.y - 24)) < r.r + 20) {
        this.emit('hit', { dir: r.x < g.x ? 1 : -1, by: 'rock' });
        r.life = 0;
        this.emit('smash', { x: r.x, y: r.y });
      }
    }
    this.rocks = this.rocks.filter((r) => r.life > 0 && r.y < game.cam.y + game.viewH + 300);
  }

  // ---------- drawing (world coordinates) ----------
  drawWorld(ctx, game, time) {
    const c = this.cur, cam = game.cam, vh = game.viewH;
    // avalanche lane
    if (c && c.type === 'avalanche') {
      const x0 = c.side ? WORLD_W / 2 - 15 : 0, w = WORLD_W / 2 + 15;
      if (c.phase === 'warn') {
        ctx.save();
        ctx.fillStyle = `rgba(255,70,60,${0.12 + 0.1 * Math.sin(time * 12)})`;
        ctx.fillRect(x0, cam.y, w, vh);
        ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        for (let i = 0; i < 4; i++) {
          const ax = x0 + w / 2, ay = cam.y + 120 + ((time * 260 + i * vh / 4) % vh);
          ctx.beginPath(); ctx.moveTo(ax - 24, ay - 18); ctx.lineTo(ax, ay + 6); ctx.lineTo(ax + 24, ay - 18); ctx.stroke();
        }
        ctx.restore();
      } else {
        const fade = Math.min(1, c.t / 0.3) * Math.min(1, (TYPES.avalanche.dur - c.t) / 0.4);
        ctx.save();
        ctx.globalAlpha = 0.92 * fade;
        const g = ctx.createLinearGradient(x0, 0, x0 + w, 0);
        g.addColorStop(0, 'rgba(225,238,255,0.95)'); g.addColorStop(0.5, '#ffffff'); g.addColorStop(1, 'rgba(225,238,255,0.95)');
        ctx.fillStyle = g; ctx.fillRect(x0, cam.y, w, vh);
        // tumbling snow clumps
        for (let i = 0; i < 26; i++) {
          const cx = x0 + ((i * 47) % w);
          const cy = cam.y + ((time * (700 + (i % 5) * 90) + i * 137) % (vh + 100)) - 50;
          const r = 14 + (i % 4) * 8;
          ctx.fillStyle = i % 3 ? '#ffffff' : '#d4e3f6';
          ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
        }
        // soft edge
        ctx.fillStyle = 'rgba(200,220,245,0.9)';
        const ex = c.side ? x0 : x0 + w;
        for (let y = cam.y; y < cam.y + vh; y += 30) { ctx.beginPath(); ctx.arc(ex + Math.sin(y * 0.05 + time * 20) * 8, y, 22, 0, TAU); ctx.fill(); }
        ctx.restore();
      }
    }
    // red marks where boulders will fall
    if (c && c.type === 'rockfall' && c.plan) {
      for (const r of c.plan) {
        if (r.x === null || r.spawned) continue;
        const y = cam.y + 150;
        const pulse = 0.6 + 0.4 * Math.sin(time * 20);
        ctx.save();
        ctx.fillStyle = `rgba(255,60,50,${0.25 * pulse})`;
        ctx.fillRect(r.x - 22, cam.y, 44, vh);
        ctx.fillStyle = `rgba(255,70,55,${pulse})`;
        ctx.beginPath(); ctx.moveTo(r.x, y + 26); ctx.lineTo(r.x - 22, y - 12); ctx.lineTo(r.x + 22, y - 12); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#3a1010'; ctx.lineWidth = 3; ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.font = '22px "Lilita One", sans-serif'; ctx.textAlign = 'center'; ctx.fillText('!', r.x, y + 8);
        ctx.restore();
      }
    }
    // boulders
    for (const r of this.rocks) {
      ctx.save();
      ctx.translate(r.x, r.y); ctx.rotate(r.rot);
      const g = ctx.createRadialGradient(-r.r * 0.3, -r.r * 0.3, 2, 0, 0, r.r);
      g.addColorStop(0, '#b9a48f'); g.addColorStop(1, '#5a4636');
      ctx.fillStyle = g;
      ctx.beginPath();
      for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, rr = r.r * (0.85 + ((i * 7) % 3) * 0.08); i ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      ctx.closePath(); ctx.fill();
      ctx.lineWidth = 2.5; ctx.strokeStyle = '#2a1d14'; ctx.stroke();
      ctx.strokeStyle = 'rgba(40,25,15,0.5)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(-r.r * 0.4, -r.r * 0.1); ctx.lineTo(r.r * 0.2, r.r * 0.3); ctx.moveTo(r.r * 0.1, -r.r * 0.5); ctx.lineTo(r.r * 0.4, -r.r * 0.1); ctx.stroke();
      ctx.restore();
    }
    // golden glow on treasure ledges
    if (c && c.type === 'golden' && c.phase === 'active') {
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const f of this.goldFoods) {
        if (f.taken) continue;
        const g = ctx.createRadialGradient(f.x, f.y + 20, 4, f.x, f.y + 20, 70);
        g.addColorStop(0, 'rgba(255,200,60,0.35)'); g.addColorStop(1, 'rgba(255,200,60,0)');
        ctx.fillStyle = g; ctx.fillRect(f.x - 70, f.y - 50, 140, 140);
      }
      ctx.restore();
    }
    if (this.beast) drawBeast(ctx, this.beast, time, game);
  }

  // ---------- drawing on top of everything (screen coordinates) ----------
  drawScreen(ctx, game, time) {
    const vh = game.viewH, g = game.goat, cam = game.cam;
    if (Math.abs(this.wind) > 30) {
      const dir = Math.sign(this.wind), k = Math.min(1, Math.abs(this.wind) / 1000);
      ctx.save();
      ctx.strokeStyle = `rgba(255,255,255,${0.5 * k})`; ctx.lineCap = 'round';
      for (let i = 0; i < 26; i++) {
        const y = (i * 97 + Math.sin(i) * 40) % vh;
        const len = 60 + (i % 4) * 30;
        const x = ((time * 900 * dir + i * 173) % (WORLD_W + 300) + WORLD_W + 300) % (WORLD_W + 300) - 150;
        ctx.lineWidth = 1.5 + (i % 3);
        ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x - dir * len * 0.5, y - 6, x - dir * len, y); ctx.stroke();
      }
      ctx.restore();
    }
    if (this.fog > 0.01) {
      const gx = g.x, gy = g.y - 26 - cam.y;
      ctx.save();
      const r = ctx.createRadialGradient(gx, gy + 60, 90, gx, gy + 60, 330);
      r.addColorStop(0, 'rgba(225,228,238,0)');
      r.addColorStop(0.45, `rgba(225,228,238,${0.75 * this.fog})`);
      r.addColorStop(1, `rgba(215,218,230,${0.98 * this.fog})`);
      ctx.fillStyle = r; ctx.fillRect(0, 0, WORLD_W, vh);
      // drifting fog banks
      ctx.fillStyle = `rgba(235,238,245,${0.55 * this.fog})`;
      for (let i = 0; i < 8; i++) {
        const x = ((time * (18 + i * 4) + i * 120) % (WORLD_W + 400)) - 200;
        const y = (i * 131) % (vh * 0.55);
        ctx.beginPath(); ctx.ellipse(x, y, 160, 55, 0, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
  }
}

// The Mountain Beast (temporary art): a giant shaggy creature of rock and fur
function drawBeast(ctx, b, time, game) {
  const y = b.line;
  if (y > game.cam.y + game.viewH + 260) return;
  const cx = WORLD_W / 2 + Math.sin(time * 1.3) * 20;
  ctx.save();
  // shadowy body
  const g = ctx.createLinearGradient(0, y - 120, 0, y + 400);
  g.addColorStop(0, '#3b2f3c'); g.addColorStop(1, '#120d14');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(-20, y + 600);
  for (let i = 0; i <= 24; i++) {
    const u = i / 24, x = -20 + u * (WORLD_W + 40);
    const hump = Math.sin(u * Math.PI);
    const spike = (i % 2 ? 0 : 18) + Math.sin(time * 6 + i) * 4;
    ctx.lineTo(x, y + 150 - hump * 210 - spike);
  }
  ctx.lineTo(WORLD_W + 20, y + 600); ctx.closePath(); ctx.fill();
  // curled stone horns
  ctx.strokeStyle = '#6d6270'; ctx.lineWidth = 26; ctx.lineCap = 'round';
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(cx + s * 90, y - 20);
    ctx.quadraticCurveTo(cx + s * 220, y - 120, cx + s * 190, y + 30); ctx.stroke();
  }
  ctx.strokeStyle = '#2a222c'; ctx.lineWidth = 4;
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) {
    const u = 0.2 + k * 0.2, x = cx + s * (90 + 120 * u), yy = y - 20 - 80 * Math.sin(u * Math.PI);
    ctx.beginPath(); ctx.moveTo(x - 10, yy - 8); ctx.lineTo(x + 10, yy + 8); ctx.stroke();
  }
  // glowing eyes
  const blink = Math.sin(time * 0.9) > 0.97 ? 0.15 : 1;
  for (const s of [-1, 1]) {
    const ex = cx + s * 52, ey = y + 20;
    const eg = ctx.createRadialGradient(ex, ey, 2, ex, ey, 46);
    eg.addColorStop(0, 'rgba(255,200,60,0.9)'); eg.addColorStop(1, 'rgba(255,120,20,0)');
    ctx.fillStyle = eg; ctx.fillRect(ex - 46, ey - 46, 92, 92);
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath(); ctx.ellipse(ex, ey, 18, 11 * blink, s * 0.25, 0, TAU); ctx.fill();
    ctx.fillStyle = '#1a0a00'; ctx.beginPath(); ctx.ellipse(ex, ey, 4, 9 * blink, 0, 0, TAU); ctx.fill();
  }
  // jaw with teeth
  ctx.fillStyle = '#1a0a10';
  ctx.beginPath(); ctx.ellipse(cx, y + 95, 70, 26 + Math.sin(time * 4) * 8, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#f2ead8';
  for (let i = -3; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(cx + i * 18 - 7, y + 76); ctx.lineTo(cx + i * 18 + 7, y + 76); ctx.lineTo(cx + i * 18, y + 92); ctx.closePath(); ctx.fill(); }
  // claws reaching up at the sides
  for (const s of [-1, 1]) {
    const px = cx + s * 200, py = y + 40 - Math.abs(Math.sin(time * 3 + s)) * 30;
    ctx.fillStyle = '#2a2030';
    ctx.beginPath(); ctx.ellipse(px, py, 44, 30, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e8e0d0';
    for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(px + k * 22 - 6, py - 22); ctx.lineTo(px + k * 22 + 6, py - 22); ctx.lineTo(px + k * 24, py - 46); ctx.closePath(); ctx.fill(); }
  }
  ctx.restore();
}
