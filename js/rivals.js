// ============================================================
// Black goats: tough guards that live on ledges at different heights.
// - They pace up and down their own ledge.
// - When they see you on their level, a "!" pops up and they charge.
// - If you are just above them, they leap up at you.
// - Any touch from a black goat is a powerful headbutt: you lose a
//   heart and get thrown off the ledge.
// - Beat them by landing on their head from above: you bounce high
//   and they are dizzy for a few seconds. Or simply climb past them.
// Like the player goat, they only report events; the game reacts.
// ============================================================
import { GUARD, PHYS } from './config.js';

export class BlackGoat {
  constructor(plat, level, skill = 1) {
    this.p = plat;
    this.x = plat.x + plat.w / 2; this.y = plat.y;
    this.vx = 0; this.vy = 0; this.air = false;
    this.face = Math.random() < 0.5 ? -1 : 1;
    this.mode = 'patrol'; this.t = 0; this.cool = 0; this.stunT = 0;
    this.charge = level.charge * skill;
    this.notice = GUARD.notice * (level.noticeMult || 1);
    this.color = null; this.rank = 'shadow';
    this.events = [];
    this.anim = { t: 0, run: Math.random() * 6, sx: 1, sy: 1, spin: 0, blink: 1 + Math.random() * 3, eat: 0, tilt: 0, celebrate: 0 };
  }

  get state() {
    if (this.air) return this.vy < 0 ? 'jump' : 'fall';
    return Math.abs(this.vx) > 20 ? 'run' : 'idle';
  }
  get active() { return this.p.state !== 'gone'; }
  emit(type, extra) { this.events.push({ type, x: this.x, y: this.y, guard: this, ...extra }); }
  setMode(m) { this.mode = m; this.t = 0; }

  update(dt, goat) {
    const A = this.anim;
    A.t += dt; this.t += dt;
    if (this.cool > 0) this.cool -= dt;
    A.blink -= dt; if (A.blink < -0.13) A.blink = 1.5 + Math.random() * 3;
    const k = 1 - Math.exp(-dt * 14);
    A.sx += (1 - A.sx) * k; A.sy += (1 - A.sy) * k;
    if (A.spin > 0) A.spin = Math.max(0, A.spin - dt / 0.5);
    if (!this.active) return;

    const minX = this.p.x + 18, maxX = this.p.x + this.p.w - 18;
    const dx = goat.x - this.x;
    const sameLevel = Math.abs(goat.y - this.y) < 40;
    const justAbove = goat.y < this.y - 20 && this.y - goat.y < GUARD.above && Math.abs(dx) < 120;
    const sees = !(goat.hurt > 0) && ((sameLevel && Math.abs(dx) < GUARD.sight) || justAbove);

    switch (this.mode) {
      case 'patrol':
        this.vx = this.face * GUARD.patrol;
        if (this.x <= minX) this.face = 1;
        if (this.x >= maxX) this.face = -1;
        if (sees && this.cool <= 0) { this.face = dx >= 0 ? 1 : -1; this.vx = 0; this.setMode('notice'); this.emit('notice'); }
        break;
      case 'notice':
        this.vx = 0;
        this.face = dx >= 0 ? 1 : -1;
        if (this.t >= this.notice) {
          if (goat.y < this.y - 20) {
            this.vy = -GUARD.leap; this.vx = this.face * 170; this.air = true;
            A.sx = 0.8; A.sy = 1.25;
            this.setMode('leap'); this.emit('leap');
          } else { this.setMode('charge'); this.emit('charge'); }
        }
        break;
      case 'charge':
        this.vx = this.face * this.charge;
        A.run += dt * 6;
        if ((this.face > 0 && this.x >= maxX) || (this.face < 0 && this.x <= minX) || this.t > 1.6) { this.vx = 0; this.setMode('rest'); }
        break;
      case 'leap':
        break;
      case 'rest':
        this.vx = 0;
        if (this.t > 0.9) { this.cool = 0.6; this.setMode('patrol'); }
        break;
      case 'stun':
        this.vx = 0;
        if (this.t > GUARD.stun) { this.cool = 0.8; this.setMode('patrol'); }
        break;
      default: break;
    }

    // movement, kept on its own ledge
    this.x += this.vx * dt;
    if (this.x < minX) this.x = minX;
    if (this.x > maxX) this.x = maxX;
    if (this.p.kind === 'moving') this.x += this.p.dx;
    if (this.air) {
      this.vy += PHYS.gravity * dt;
      this.y += this.vy * dt;
      if (this.vy > 0 && this.y >= this.p.y) {
        this.y = this.p.y; this.vy = 0; this.air = false;
        A.sx = 1.2; A.sy = 0.8;
        this.emit('land');
        if (this.mode === 'leap') this.setMode('rest');
      }
    } else this.y = this.p.y;
    if (this.vx) A.run += dt * (6 + Math.abs(this.vx) * 0.035);

    // touching the player goat
    if (goat.hurt > 0 || goat.climb) return;
    const ox = goat.x - this.x, oy = (goat.y - 24) - (this.y - 26);
    if (Math.abs(ox) < 38 && Math.abs(oy) < 38) {
      const stomp = goat.vy > 60 && goat.y < this.y - 22 && this.mode !== 'stun';
      if (stomp) {
        goat.vy = -820; goat.canDouble = true; goat.apexY = goat.y;
        this.setMode('stun'); this.vx = 0; A.spin = 1; A.sy = 0.6; A.sx = 1.3;
        this.emit('stomp');
      } else if (this.mode !== 'stun') {
        this.emit('butt', { dir: ox >= 0 ? 1 : -1 });
        this.setMode('rest');
      } else if (goat.ground) {
        // dizzy goats can be pushed aside
        goat.x += Math.sign(ox || 1) * 2;
      }
    }
  }
}
