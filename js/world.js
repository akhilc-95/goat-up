// ============================================================
// The mountain: builds platforms, food, checkpoints and the summit
// from a seed, and runs the moving and crumbling platforms.
// ============================================================
import { WORLD_W, WALL, MOUNTAIN, ZONES, LEVELS } from './config.js';
import { makeRng, clamp } from './rng.js';

const LEFT = WALL + 4;
const RIGHT = WORLD_W - WALL - 4;
const MAX_REACH_GAP = 115; // edge-to-edge gap a single jump can always clear

export function zoneIndexAt(height) {
  let z = 0;
  for (let i = 0; i < ZONES.length; i++) if (height >= ZONES[i].from) z = i;
  return z;
}

export class Mountain {
  constructor(seed = MOUNTAIN.seed, level = LEVELS[0]) {
    this.seed = seed;
    this.lv = level;
    this.platforms = [];
    this.foods = [];
    this.checkpoints = [];
    this.guards = [];      // black goat homes
    this.shaky = false;    // 'Disappearing platforms' event
    this.summitY = -MOUNTAIN.summit;
    this.build();
  }

  addPlatform(o) {
    const p = {
      id: this.platforms.length, kind: 'grass', x: 0, y: 0, w: 100,
      narrow: false, zone: zoneIndexAt(-o.y),
      // runtime state for special platforms
      state: 'solid', timer: 0, dx: 0, baseX: o.x, range: 0, speed: 0, phase: 0,
      ...o,
    };
    this.platforms.push(p);
    return p;
  }

  addFood(type, x, y, extra = {}) {
    this.foods.push({ id: this.foods.length, type, x, y, taken: false, bob: (x * 13 + y) % 6.28, ...extra });
  }

  build() {
    const R = makeRng(this.seed);
    const S = MOUNTAIN.summit;
    const ground = this.addPlatform({ kind: 'ground', x: 0, y: 0, w: WORLD_W });
    let prevRow = [ground];
    let h = 0;
    let nextCP = MOUNTAIN.checkpointEvery;
    let row = 0;
    let guardWait = 2;

    while (true) {
      const t = h / S;                   // 0 at the base, 1 at the summit
      const lv = this.lv;
      let dy = R.range(116, 146) + t * 12 + lv.gap;
      const toSummit = S - h;
      const toCP = nextCP - h;

      // --- summit ---
      if (toSummit <= 150) {
        const p = this.addPlatform({ kind: 'summit', x: 120, y: -S, w: 300 });
        this.ensureReach(R, prevRow, [p], toSummit);
        break;
      }
      // --- base-camp checkpoint: a full-width ledge that catches falls ---
      if (nextCP < S - 300 && toCP <= 150) {
        h = nextCP;
        const p = this.addPlatform({ kind: 'camp', x: 0, y: -h, w: WORLD_W, cp: this.checkpoints.length });
        this.checkpoints.push({ index: this.checkpoints.length, y: -h, reached: false, flagX: this.checkpoints.length % 2 ? 470 : 70 });
        this.addFood('apple', this.checkpoints.length % 2 ? 150 : 390, -h - 26);
        prevRow = [p];
        nextCP += MOUNTAIN.checkpointEvery;
        row++;
        continue;
      }
      // keep a comfortable gap before the next camp or the summit
      if (nextCP < S - 300) dy = Math.min(dy, toCP - 80);
      dy = Math.min(dy, toSummit - 80);
      dy = Math.max(Math.min(dy, 150), 92);
      h += dy;
      const y = -h;
      row++;

      // --- regular row: 1 to 3 ledges, wide (easy) or narrow (hard) ---
      const narrowP = 0.12 + t * 0.42 + lv.narrow;
      const r0 = R();
      const count = r0 < 0.24 + t * 0.2 + lv.moving ? 1 : r0 < 0.78 ? 2 : 3;
      const segW = (RIGHT - LEFT) / count;
      const rowPlats = [];
      for (let i = 0; i < count; i++) {
        const maxW = Math.min(180, segW - 36);
        const narrow = R.chance(narrowP) || (count === 3 && R.chance(0.4));
        let w = narrow ? R.range(64, 86) : R.range(110, 165) - t * 18;
        w = Math.max(64, Math.min(w, maxW));
        const x = LEFT + i * segW + 18 + R.range(0, Math.max(0, segW - 36 - w));
        let kind = 'grass';
        if (row > 2 && count > 1 && R.chance(0.06 + t * 0.16 + lv.crumble)) kind = 'crumble';
        rowPlats.push({ x, y, w, narrow: w < 90, kind });
      }
      // a lone platform higher up may become a moving platform
      if (rowPlats.length === 1 && t > 0.15 && R.chance(Math.min(0.95, 0.65 + lv.moving * 1.5))) {
        const p = rowPlats[0];
        p.kind = 'moving';
        p.w = Math.max(p.w, 96);
        p.range = R.range(60, 120);
        p.x = clamp(p.x, LEFT + p.range, RIGHT - p.w - p.range);
        p.speed = R.range(0.7, 1.15);
        p.phase = R.range(0, 6.28);
      }
      const made = rowPlats.map((o) => this.addPlatform({ ...o, baseX: o.x }));
      this.ensureReach(R, prevRow, made, dy);

      // --- black goat guards on some wide ledges ---
      // roughly one every few rows: Bronze about every 6 rows, Legendary about every 3
      guardWait--;
      if (row > 3 && guardWait <= 0) {
        const homes = made.filter((p) => p.kind === 'grass' && p.w >= 84).sort((a, b) => b.w - a.w);
        if (homes.length) {
          this.guards.push({ plat: homes[0] });
          guardWait = Math.round(1 / (lv.guards + 0.04) + R.range(-1, 1) - t * 1.5);
        }
      }

      // --- food on platforms ---
      for (const p of made) {
        if (p.kind === 'crumble' && R.chance(0.5)) continue;
        if (!R.chance(p.narrow ? 0.62 : 0.4)) continue;
        const type = this.pickFood(R, p.narrow, t);
        const fx = p.x + R.range(18, Math.max(19, p.w - 18));
        this.addFood(type, fx, y - 24, p.kind === 'moving' ? { plat: p, off: fx - p.x } : {});
      }

      // --- floating arc of grass between rows (grab it mid-jump) ---
      if (row > 1 && R.chance(0.24)) {
        const a = R.pick(prevRow), b = R.pick(made);
        const ax = a.x + a.w / 2, bx = b.x + b.w / 2;
        if (Math.abs(ax - bx) > 60 && a.kind !== 'ground' && a.kind !== 'camp') {
          for (let k = 1; k <= 3; k++) {
            const u = k / 4;
            const fx = ax + (bx - ax) * u;
            const fy = a.y + (b.y - a.y) * u - Math.sin(u * Math.PI) * 70 - 28;
            this.addFood(k === 2 && R.chance(0.35) ? 'diamond' : 'grass', fx, fy);
          }
        }
      }

      // --- risky wall alcove with rare food (needs a good double jump) ---
      if (row > 3 && R.chance(0.17)) {
        const side = R.chance(0.5) ? 0 : 1;
        const w = 52;
        const x = side ? RIGHT - w : LEFT;
        const ay = y + dy * 0.5;
        const clash = [...made, ...prevRow].some((q) => q.kind !== 'camp' && q.kind !== 'ground' &&
          Math.abs(q.y - ay) < 60 && q.x < x + w + 30 && q.x + q.w > x - 30);
        if (!clash) {
          this.addPlatform({ kind: 'alcove', x, y: ay, w, narrow: true });
          this.addFood(R.pick(['mineral', 'diamond', 'diamond', 'golden', 'mushroom']), x + w / 2, ay - 26);
        }
      }
      prevRow = made;
    }
    this.platforms.sort((a, b) => b.y - a.y); // lowest first
  }

  pickFood(R, narrow, t) {
    const r = R();
    if (narrow) {
      if (r < 0.3) return 'diamond';
      if (r < 0.42) return 'golden';
      if (r < 0.34) return 'mineral';
      if (r < 0.46) return 'mushroom';
      if (r < 0.62) return 'salt';
      return 'apple';
    }
    if (r < 0.12) return 'diamond';
    if (r < 0.48) return 'grass';
    if (r < 0.68) return 'apple';
    if (r < 0.8) return 'carrot';
    if (r < 0.88) return 'salt';
    if (r < 0.94) return 'mushroom';
    return t > 0.3 ? 'golden' : 'grass';
  }

  // Makes sure at least one platform in the new row can be reached
  // from the row below with a normal jump.
  ensureReach(R, prevRow, row, dy) {
    const gap = (a, b) => {
      const ar = a.kind === 'moving' ? a.range : 0, br = b.kind === 'moving' ? b.range : 0;
      const ax0 = a.x - ar, ax1 = a.x + a.w + ar, bx0 = b.x - br, bx1 = b.x + b.w + br;
      return Math.max(0, bx0 - ax1, ax0 - bx1);
    };
    const ok = row.some((b) => b.kind !== 'crumble' && prevRow.some((a) => gap(a, b) <= MAX_REACH_GAP));
    if (ok) return;
    const a = prevRow.filter((q) => q.kind !== 'crumble')[0] || prevRow[0];
    const y = row[0].y;
    const w = 120;
    let cx = a.x + a.w / 2 + R.range(-90, 90);
    cx = clamp(cx, LEFT + w / 2, RIGHT - w / 2);
    // avoid stacking on top of an existing platform in this row
    for (const b of row) if (cx + w / 2 > b.x - 30 && cx - w / 2 < b.x + b.w + 30) { b.kind = b.kind === 'crumble' ? 'grass' : b.kind; return; }
    row.push(this.addPlatform({ kind: 'grass', x: cx - w / 2, y, w, baseX: cx - w / 2 }));
  }

  // ---- runtime ----
  update(dt, time) {
    for (const p of this.platforms) {
      if (p.kind === 'moving') {
        const nx = p.baseX + Math.sin(time * p.speed + p.phase) * p.range;
        p.dx = nx - p.x;
        p.x = nx;
      }
      if (p.state !== 'solid' || p.respawn > 0) {
        if (p.state === 'shaking') {
          p.timer -= dt;
          if (p.timer <= 0) { p.state = 'gone'; p.timer = 3.6; p.justBroke = true; }
        } else if (p.state === 'gone') {
          p.timer -= dt;
          if (p.timer <= 0) { p.state = 'solid'; p.respawn = 0.4; }
        }
        if (p.respawn > 0) p.respawn -= dt;
      }
    }
    for (const f of this.foods) {
      if (f.plat) f.x = f.plat.x + f.off;
      if (f.taken && f.respawnT !== undefined) {
        f.respawnT -= dt;
        if (f.respawnT <= 0) { f.taken = false; f.respawnT = undefined; f.pop = 0.35; }
      }
      if (f.pop > 0) f.pop -= dt;
    }
  }

  isSolid(p) { return p.state !== 'gone'; }

  // Called when a goat stands on a platform
  touch(p) {
    const shakyKind = p.kind === 'grass' || p.kind === 'alcove' || p.kind === 'moving';
    if ((p.kind === 'crumble' || (this.shaky && shakyKind)) && p.state === 'solid') { p.state = 'shaking'; p.timer = 0.6; p.justShook = true; }
  }

  // platforms whose top is between y0 and y1 (y0 < y1)
  near(y0, y1) {
    const out = [];
    for (const p of this.platforms) if (p.y >= y0 && p.y <= y1) out.push(p);
    return out;
  }
}
