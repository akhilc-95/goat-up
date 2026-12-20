// ============================================================
// Goat: movement, jumping, landing, ledge grabbing and boosts.
//
// A goat never reads the keyboard or the screen directly. It is given an
// "input" object each step:  { left, right, down, jumpHeld, jumpPressed }.
// Today that input comes from your keys or touch buttons. In Stage 2 a
// computer rival fills in the same object, and in Stage 3 the network does.
// That is what makes the game ready for multiplayer.
//
// The goat also never plays sounds or draws particles. It reports what
// happened as "events" (jump, land, grab...) and the game reacts to them.
// ============================================================
import { PHYS, WORLD_W, WALL } from './config.js';
import { clamp } from './rng.js';

export class Goat {
  constructor({ id = 0, name = 'You', color = '#e2463a', rank = 'bronze', local = true } = {}) {
    Object.assign(this, { id, name, color, rank, local });
    this.events = [];
    this.reset(WORLD_W / 2, 0);
  }

  reset(x, y) {
    this.x = x; this.y = y; this.vx = 0; this.vy = 0;
    this.face = 1;
    this.ground = null;      // the platform we stand on
    this.coyote = 0; this.buffer = 0;
    this.canDouble = true; this.cut = false;
    this.hang = null;        // { p, side, offX }
    this.climb = null;       // { t, fromX, fromY, p, toOff }
    this.dropT = 0; this.dropPlat = null; this.grabCool = 0;
    this.apexY = y;
    this.boosts = {};        // speed / jump / float : { mult, t, max }
    // animation-only values
    this.anim = { t: 0, run: 0, sx: 1, sy: 1, spin: 0, blink: 2.5 + Math.random() * 2, eat: 0, tilt: 0, land: 0, celebrate: 0 };
    this.bestY = y;
    this.hurt = 0; this.stun = 0; this.wind = 0; this.grip = 1;
  }

  get state() {
    if (this.climb) return 'climb';
    if (this.hang) return 'hang';
    if (this.ground) return Math.abs(this.vx) > 30 ? 'run' : 'idle';
    return this.vy < 0 ? 'jump' : 'fall';
  }

  boost(kind, mult, time) {
    const b = this.boosts[kind];
    if (!b || b.mult <= mult) this.boosts[kind] = { mult, t: time, max: time };
    else b.t = Math.max(b.t, time);
  }
  boostMult(kind) { const b = this.boosts[kind]; return b ? b.mult : 1; }

  emit(type, extra) { this.events.push({ type, x: this.x, y: this.y, goat: this, ...extra }); }

  // Knocked by a black goat or a hazard: thrown off the ledge, briefly dizzy, then safe for a moment
  knock(dir) {
    this.hang = null; this.climb = null;
    this.ground = null; this.apexY = this.y;
    this.vx = dir * 420; this.vy = -420;
    this.stun = 0.45; this.hurt = 1.8;
    this.canDouble = false;
    this.anim.spin = 1;
  }

  update(dt, input, world) {
    const P = PHYS;
    if (this.hurt > 0) this.hurt -= dt;
    if (this.stun > 0) { this.stun -= dt; input = { left: false, right: false, down: false, jumpHeld: false, jumpPressed: false }; }
    const A = this.anim;
    A.t += dt;
    for (const k in this.boosts) { this.boosts[k].t -= dt; if (this.boosts[k].t <= 0) delete this.boosts[k]; }
    if (this.grabCool > 0) this.grabCool -= dt;
    if (this.dropT > 0) this.dropT -= dt;
    if (input.jumpPressed) this.buffer = P.buffer;
    else if (this.buffer > 0) this.buffer -= dt;

    // ---------- climbing up after a ledge grab ----------
    if (this.climb) {
      const c = this.climb;
      c.t += dt / 0.2;
      const tx = c.p.x + c.toOff, ty = c.p.y;
      const u = Math.min(1, c.t);
      this.x = c.fromX + (tx - c.fromX) * u;
      this.y = c.fromY + (ty - c.fromY) * (1 - (1 - u) * (1 - u));
      if (!world.isSolid(c.p)) { this.climb = null; return this.finishAnim(dt); }
      if (u >= 1) {
        this.climb = null; this.ground = c.p; this.vy = 0; this.vx = 0; this.canDouble = true;
        world.touch(c.p);
        this.emit('climbed');
      }
      return this.finishAnim(dt);
    }

    // ---------- hanging on a ledge ----------
    if (this.hang) {
      const h = this.hang;
      this.x = h.p.x + h.offX; this.y = h.p.y + 30;
      h.t += dt;
      const away = (h.side < 0 && input.left) || (h.side > 0 && input.right);
      if (!world.isSolid(h.p) || input.down || away) {
        this.hang = null; this.grabCool = 0.35; this.vy = 60; this.apexY = this.y;
        return this.finishAnim(dt);
      }
      if (this.buffer > 0 || h.t > 0.45) {
        this.buffer = 0;
        this.hang = null;
        this.climb = { t: 0, fromX: this.x, fromY: this.y, p: h.p, toOff: h.side < 0 ? 18 : h.p.w - 18 };
        this.emit('climb');
      }
      return this.finishAnim(dt);
    }

    // ---------- running ----------
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const top = P.run * this.boostMult('speed');
    if (dir) {
      this.face = dir;
      const acc = this.ground ? P.accelGround * (0.5 + 0.5 * this.grip) : P.accelAir;
      // turning around is snappier than speeding up
      const a = Math.sign(this.vx) !== dir ? acc * 1.6 : acc;
      this.vx += dir * a * dt;
      if (Math.abs(this.vx) > top) this.vx = Math.sign(this.vx) * Math.max(top, Math.abs(this.vx) - acc * dt);
    } else {
      // on snow and wet rock (low grip) the goat slides further before stopping
      const f = (this.ground ? P.friction * this.grip ** 3 : P.friction * 0.35) * dt;
      this.vx = Math.abs(this.vx) <= f ? 0 : this.vx - Math.sign(this.vx) * f;
    }

    // ---------- wind from mountain events ----------
    if (this.wind) {
      this.vx += this.wind * (this.ground ? 0.4 : 1) * dt;
      if (Math.abs(this.vx) > 520) this.vx = Math.sign(this.vx) * 520;
    }

        // ---------- jumping ----------
    if (this.ground) this.coyote = P.coyote; else if (this.coyote > 0) this.coyote -= dt;
    const jm = this.boostMult('jump');
    if (this.buffer > 0) {
      if (this.ground || this.coyote > 0) {
        this.vy = -P.jumpV * jm;
        this.leaveGround();
        this.coyote = 0; this.buffer = 0; this.cut = false;
        A.sx = 0.82; A.sy = 1.2;
        this.emit('jump');
      } else if (this.canDouble) {
        this.vy = -P.doubleV * jm;
        this.canDouble = false; this.buffer = 0; this.cut = false;
        A.spin = 1; A.sx = 0.85; A.sy = 1.15;
        this.emit('double');
      }
    }
    if (!input.jumpHeld && this.vy < -260 && !this.cut) { this.vy *= P.jumpCut; this.cut = true; }

    // ---------- drop through a platform ----------
    if (input.down && this.ground && this.ground.kind !== 'ground' && this.ground.kind !== 'camp' && this.ground.kind !== 'summit') {
      this.dropPlat = this.ground; this.dropT = 0.28;
      this.leaveGround();
      this.vy = 80; this.y += 2;
      this.emit('drop');
    }

    // ---------- gravity ----------
    let g = P.gravity;
    if (this.boosts.float && this.vy > 0) g *= 0.45;
    this.vy = Math.min(this.vy + g * dt, this.boosts.float ? P.maxFall * 0.45 : P.maxFall);

    // ---------- move sideways (cliff walls stop us) ----------
    this.x += this.vx * dt;
    const minX = WALL + P.bodyHalf - 6, maxX = WORLD_W - WALL - P.bodyHalf + 6;
    if (this.x < minX) { this.x = minX; this.vx = 0; }
    if (this.x > maxX) { this.x = maxX; this.vx = 0; }

    // ---------- stay on a moving platform / walk off an edge ----------
    if (this.ground) {
      const p = this.ground;
      if (p.kind === 'moving') this.x += p.dx;
      const on = world.isSolid(p) && this.x + P.feetHalf > p.x && this.x - P.feetHalf < p.x + p.w;
      if (!on) { this.leaveGround(); this.coyote = P.coyote; }
      else { this.y = p.y; this.vy = 0; world.touch(p); }
    }

    // ---------- fall and land (platforms are one-way: jump up through them) ----------
    if (!this.ground) {
      const prevY = this.y;
      this.y += this.vy * dt;
      if (this.y < this.apexY) this.apexY = this.y;
      if (this.vy >= 0) {
        for (const p of world.near(prevY - 2, this.y + 2)) {
          if (!world.isSolid(p)) continue;
          if (this.dropT > 0 && p === this.dropPlat) continue;
          if (prevY > p.y + 1) continue;
          if (this.x + P.feetHalf <= p.x || this.x - P.feetHalf >= p.x + p.w) continue;
          this.land(p, world);
          break;
        }
      }
      if (!this.ground && this.vy > 60 && this.grabCool <= 0) this.tryGrab(world);
    }
    if (this.y < this.bestY) this.bestY = this.y;
    return this.finishAnim(dt);
  }

  leaveGround() {
    this.ground = null;
    this.apexY = this.y;
  }

  land(p, world) {
    const fall = p.y - this.apexY;
    this.ground = p; this.y = p.y; this.canDouble = true;
    const impact = Math.min(1, this.vy / 1200);
    this.vy = 0;
    this.anim.sx = 1 + 0.25 * impact + 0.05; this.anim.sy = 1 - 0.28 * impact - 0.04;
    this.anim.spin = 0;
    world.touch(p);
    this.emit('land', { impact, big: fall > PHYS.bigFall, fall, plat: p });
  }

  tryGrab(world) {
    const P = PHYS;
    const bodyTop = this.y - P.height;
    for (const p of world.near(bodyTop - 8, this.y - P.height * 0.3)) {
      if (!world.isSolid(p) || p.kind === 'ground') continue;
      if (this.dropT > 0 && p === this.dropPlat) continue;
      if (this.face > 0) {
        // reaching for the LEFT edge of a platform on our right
        if (this.x + P.feetHalf <= p.x && this.x + P.grabReach >= p.x && p.x > WALL + 6) {
          this.startHang(p, -1, -20); return;
        }
      } else {
        const edge = p.x + p.w;
        if (this.x - P.feetHalf >= edge && this.x - P.grabReach <= edge && edge < WORLD_W - WALL - 6) {
          this.startHang(p, 1, p.w + 20); return;
        }
      }
    }
  }

  startHang(p, side, offX) {
    this.hang = { p, side, offX, t: 0 };
    this.vx = 0; this.vy = 0; this.canDouble = true; this.buffer = 0;
    this.face = -side;
    this.x = p.x + offX; this.y = p.y + 30;
    this.emit('grab', { fall: p.y - this.apexY });
  }

  // smooth out squash and stretch, legs, blinking
  finishAnim(dt) {
    const A = this.anim;
    const k = 1 - Math.exp(-dt * 14);
    A.sx += (1 - A.sx) * k; A.sy += (1 - A.sy) * k;
    if (A.spin > 0) A.spin = Math.max(0, A.spin - dt / 0.38);
    const sp = Math.abs(this.vx);
    if (this.ground && sp > 20) A.run += dt * (6 + sp * 0.035);
    A.blink -= dt; if (A.blink < -0.13) A.blink = 1.5 + Math.random() * 2.8;
    if (A.eat > 0) A.eat -= dt;
    const targetTilt = this.ground || this.hang || this.climb ? 0 : clamp(this.vy / 2600, -0.2, 0.22);
    A.tilt += (targetTilt - A.tilt) * k;
    if (A.celebrate > 0) A.celebrate += dt;
  }
}
