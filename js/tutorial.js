// ============================================================
// Guided first climb: teaches by doing, one step at a time.
// Runs on a player's very first climb (and again from Help).
// Each step shows a short tip and a pointing hand, and moves on
// as soon as the player has done the thing. Mountain events stay
// switched off until the lesson is over.
// ============================================================
const KEY = 'goatup.tutorial.v1';
const $ = (id) => document.getElementById(id);

export function tutorialDone() { try { return localStorage.getItem(KEY) === 'done'; } catch (e) { return true; } }
export function setTutorialDone(done) { try { if (done) localStorage.setItem(KEY, 'done'); else localStorage.removeItem(KEY); } catch (e) { /* storage off */ } }

export class Tutorial {
  constructor(game) {
    this.game = game;
    this.step = -1; this.t = 0; this.done = false;
    this.x0 = 0; this.moved = 0;
    this.el = $('coach'); this.text = $('coachText'); this.hand = $('coachHand');
    $('coachSkip').onclick = () => this.finish(true);
    this.wait = 0.6;   // start just after "GO!", when the buttons are on screen
  }

  get touch() { return document.getElementById('app').classList.contains('touch'); }
  get swipe() { return document.getElementById('app').classList.contains('swipe'); }

  steps() {
    const t = this.touch, sw = this.swipe;
    return [
      { id: 'move', tip: t ? (sw ? 'Slide your thumb on the left side to move' : 'Hold the arrows to move') : 'Press ← or → to move', point: t ? (sw ? 'leftHalf' : 'btnRight') : null },
      { id: 'jump', tip: t ? (sw ? 'Tap the right side to jump' : 'Tap Jump to jump') : 'Press Space to jump', point: t ? (sw ? 'rightHalf' : 'btnJump') : null },
      { id: 'double', tip: t ? 'Now jump, then tap again in the air for a double jump!' : 'Jump, then press Space again in the air!', point: t ? (sw ? 'rightHalf' : 'btnJump') : null },
      { id: 'climb', tip: 'Climb up the ledges. Grab diamonds to level up!', point: null },
      { id: 'guard', tip: 'Black goats guard ledges. Jump on their heads, or climb past them!', point: null, wait: true },
    ];
  }

  next() {
    this.step++; this.t = 0;
    const s = this.steps()[this.step];
    if (!s) { this.finish(false); return; }
    this.cur = s;
    if (s.wait) { this.el.classList.add('hidden'); return; }   // shown when a black goat comes into view
    this.show(s);
  }

  show(s) {
    this.el.classList.remove('hidden', 'pop'); void this.el.offsetWidth; this.el.classList.add('pop');
    this.text.textContent = s.tip;
    this.pointAt(s.point);
    this.game.sound.play('click');
  }

  pointAt(where) {
    const h = this.hand;
    h.className = 'coach-hand hidden';
    if (!where) return;
    const app = $('app').getBoundingClientRect();
    let x, y, anim;
    if (where === 'leftHalf') { x = app.width * 0.25; y = app.height * 0.8; anim = 'slide'; }
    else if (where === 'rightHalf') { x = app.width * 0.75; y = app.height * 0.8; anim = 'tap'; }
    else {
      const b = $(where); if (!b) return;
      const r = b.getBoundingClientRect();
      x = r.left - app.left + r.width / 2; y = r.top - app.top + r.height * 0.2; anim = 'tap';
      b.classList.add('coach-glow'); setTimeout(() => b.classList.remove('coach-glow'), 4000);
    }
    h.style.left = `${x}px`; h.style.top = `${y}px`;
    h.className = `coach-hand ${anim}`;
  }

  // the goat reports what it did
  onEvent(type) {
    if (this.done || !this.cur) return;
    if (this.cur.id === 'jump' && type === 'jump') this.good();
    else if (this.cur.id === 'double' && type === 'double') this.good();
  }

  good() {
    this.game.particles.text(this.game.goat.x, this.game.goat.y - 80, 'Nice!', '#ffe27a');
    this.game.sound.play('rare');
    this.cur = null;
    this.el.classList.add('hidden');
    setTimeout(() => { if (!this.done) this.next(); }, 650);
  }

  update(dt) {
    if (this.done) return;
    const g = this.game, goat = g.goat;
    g.director.next = Math.max(g.director.next, 12);    // no mountain events during the lesson
    if (this.step < 0) { this.wait -= dt; if (this.wait <= 0) this.next(); return; }
    if (!this.cur) return;
    this.t += dt;
    const s = this.cur;
    if (s.id === 'move') {
      if (this.t < 0.05) this.x0 = goat.x;
      if (Math.abs(goat.x - this.x0) > 70) this.good();
    } else if (s.id === 'climb') {
      if (-goat.y > 420 || this.t > 7) this.good();
    } else if (s.id === 'guard') {
      const near = g.guards.some((bg) => bg.active && Math.abs(bg.y - goat.y) < 330);
      if (near && this.el.classList.contains('hidden') && this.t < 100) { this.t = 100; this.show(s); }
      if (this.t > 104.5) this.good();
      else if (this.t > 25 && this.t < 100) this.good();     // no black goat came by: carry on
    }
  }

  finish(skipped) {
    if (this.done) return;
    this.done = true; this.cur = null;
    this.el.classList.add('hidden'); this.hand.className = 'coach-hand hidden';
    setTutorialDone(true);
    this.game.director.next = 8;
    if (!skipped) this.game.ui.banner("You're ready!", 'Race to the summit', 'camp');
  }

  stop() { this.done = true; this.el.classList.add('hidden'); this.hand.className = 'coach-hand hidden'; }
}
