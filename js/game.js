// ============================================================
// The game: runs the screens (menu, countdown, climbing, pause,
// results), the fixed-speed simulation, the camera, scoring and
// drawing. Physics runs 120 times a second no matter how fast the
// screen refreshes, so the game plays the same on every device.
// ============================================================
import { WORLD_W, MOUNTAIN, PLAYER, FOOD, COMBO_WINDOW, LEVELS, SKILL, HEARTS, DREAM_TIME, LEVEL_DIAMONDS, SUMMIT_DIAMONDS, SPEEDS, DIFFICULTY } from './config.js';
import { randomScenario, buildScenario } from './scenario.js';
import { Tutorial, tutorialDone } from './tutorial.js';
import { haptics } from './music.js';
import { Goals } from './goals.js';
import { GhostRecorder, GhostPlayer, ghostFor, saveGhost } from './ghost.js';
import { ensureStore, skinById } from './store.js';
import { BlackGoat } from './rivals.js';
import { EventDirector, TYPES as EVENT_TYPES } from './events.js';
import { DARK } from './goatArt.js';
import { RANKS } from './config.js';
import { Mountain, zoneIndexAt } from './world.js';
import { Goat } from './goat.js';
import { drawGoat } from './goatArt.js';
import { Scenery, drawFood, setArtRes } from './scenery.js';
import { Particles } from './particles.js';
import { NO_INPUT } from './input.js';
import { metres } from './ui.js';
import { clamp } from './rng.js';

const STEP = 1 / 120;
const FAR_AWAY = { x: -9999, y: 99999, vy: 0, hurt: 1, climb: null };
const BEST_KEY = 'goatup.best.v1';
const PROGRESS_KEY = 'goatup.progress.v1';
const SETTINGS_KEY = 'goatup.settings.v2';
const QUALITY_KEY = 'goatup.quality.v3';   // new key: earlier versions could leave phones stuck on a blurry picture
const BG_SHARPNESS = 1.6;                   // screen pixels per world unit for the far background
// Most phones are 2.6x to 3.5x. At 2.5x the game looks just as sharp to the eye
// but has about 30% fewer pixels to paint than at 3x, so it stays smooth.
const MAX_SHARPNESS = 2.5;

export class Game {
  constructor(canvas, ui, sound, input) {
    Object.assign(this, { canvas, ui, sound, input });
    this.ctx = canvas.getContext('2d');
    this.viewH = 960; this.scale = 1;
    this.time = 0; this.acc = 0;
    this.mode = 'menu';
    this.progress = loadProgress();
    this.goals = new Goals();
    this.goalT = 0;
    this.settings = loadSettings();
    this.multi = false;
    this.scenery = null;
    this.newRun();
    this.resize();
    window.addEventListener('resize', () => this.resize());
    if (window.ResizeObserver) new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
    this.ui.setBest(this.bestHere(), this.levelIndex, this.progress);
    this.last = performance.now();
    requestAnimationFrame((t) => this.frame(t));
  }

  // ---------- setup ----------
  newRun(race = null) {
    // a ghost race replays the ghost's own mountain; otherwise everything is random
    this.levelIndex = race ? race.level : this.progress.level;
    this.level = LEVELS[this.levelIndex];
    // every climb: a new random mountain layout, place, season and weather
    this.scenario = race ? buildScenario(race.placeId, race.seasonId, race.weatherId) : randomScenario();
    this.seed = race ? race.seed : Math.floor(Math.random() * 1e9);
    this.mountain = new Mountain(this.seed, this.level);
    this.rec = new GhostRecorder();
    this.rival = race && race.frames ? new GhostPlayer(race) : null;
    this.remotes = new Map();   // other live players' goats (multiplayer)
    this.scenery = new Scenery(this.mountain, this.scenario);
    // horns show the highest level you have reached with diamonds
    this.goat = new Goat({ ...PLAYER, rank: LEVELS[this.progress.unlocked].rank, id: 0, local: true });
    this.goat.grip = this.scenario.grip;
    this.runDiamonds = 0;
    this.goat.reset(WORLD_W / 2, 0);
    // black goat guards at different heights, and the mountain event director
    // difficulty (Easy / Normal / Hard) changes the danger, not the mountain
    const diff = this.difficulty();
    const lv = { ...this.level, charge: this.level.charge * diff.charge, noticeMult: diff.notice,
      eventGap: this.level.eventGap.map((v) => v * diff.eventGap) };
    const skill = this.progress.skill * diff.skill;
    const homes = this.mountain.guards.filter((h, i) => diff.guardsKept >= 1 || (i % Math.round(1 / diff.guardsKept)) === 0);
    this.guards = homes.map((h) => new BlackGoat(h.plat, lv, skill));
    this.director = new EventDirector(lv, skill);
    this.over = false;
    this.maxHearts = diff.hearts;
    this.hearts = this.maxHearts;
    this.dream = 0;
    this.ghosts = [];
    this.outcome = null;
    this.ui.setRank(LEVELS[this.progress.unlocked].rank, this.progress.unlocked);
    this.ui.setScenario(this.scenario);
    this.particles = new Particles();
    this.cam = { y: -(this.viewH - 200), shake: 0 };
    this.stats = { score: 0, food: 0, foodByType: {}, combo: 0, bestCombo: 0, comboT: 0, bigFalls: 0, saves: 0, time: 0, jumps: 0, dodges: 0, hits: 0, height: 0, diamonds: 0, levelUp: null };
    this.zone = 0;
    this.countT = 0;
    this.finishT = 0;
    this.hopT = 0;
  }

  resize() {
    const r = this.canvas.parentElement.getBoundingClientRect();
    if (!r.width || !r.height) return;
    // sharpness: draw at nearly the phone's full screen resolution (up to 2.5x);
    // only phones that clearly struggle get a lighter picture (see perfWatch)
    if (this.maxDpr === undefined) { this.maxDpr = MAX_SHARPNESS; try { this.maxDpr = Math.min(MAX_SHARPNESS, +localStorage.getItem(QUALITY_KEY) || MAX_SHARPNESS); } catch (e) { /* storage off */ } }
    // testing: ?dpr=3 pretends to be a phone with a 3x screen
    const testDpr = +new URLSearchParams(location.search).get('dpr') || 0;
    const dpr = Math.min(testDpr || window.devicePixelRatio || 1, this.maxDpr);
    const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
    if (w === this.canvas.width && h === this.canvas.height) return;
    this.canvas.width = w; this.canvas.height = h;
    this.scale = w / WORLD_W;
    this.viewH = h / this.scale;
    setArtRes(this.scale);                 // reusable pictures match the screen
    if (this.scenery) this.scenery.checkArt();
    if (this.mode === 'menu') this.cam.y = -this.viewH * 0.56;
  }

  // ---------- screen flow ----------
  start(race = null, multi = false) {
    this.sound.unlock();
    this.net = null;
    this.multi = multi;   // live races use Normal speed and difficulty for everyone
    const solo = !race && !multi;
    // from the menu, play the place, season and weather the menu promised ("Next: ...")
    if (!race && this.mode === 'menu' && this.scenario) {
      const sc = this.scenario;
      race = { level: this.progress.level, seed: this.seed, placeId: sc.placeId, seasonId: sc.seasonId, weatherId: sc.weatherId };
    }
    this.newRun(race);
    // very first solo climb: a guided lesson
    if (this.tutorial) this.tutorial.stop();
    this.tutorial = solo && !tutorialDone() ? new Tutorial(this) : null;
    if (this.music) { this.music.intense = false; this.music.setDuck(1); this.music.play(this.scenario.placeId); }
    this.ui.show(null);
    this.ui.hud(true);
    this.mode = 'countdown';
    this.countT = 0;
    this.lastCount = null;
    this.input.pressedQueue = 0;
  }
  pause() {
    if (this.music && (this.mode === 'play' || this.mode === 'countdown')) this.music.setDuck(0.35);
    if (this.mode !== 'play' && this.mode !== 'countdown') return;
    this.resumeMode = this.mode;
    this.mode = 'paused';
    this.input.clearTouch();
    this.ui.show('pause');
  }
  resume() {
    if (this.music) this.music.setDuck(1);
    if (this.mode !== 'paused') return;
    this.ui.show(null);
    this.mode = this.resumeMode || 'play';
    this.input.pressedQueue = 0;
    this.last = performance.now();
  }
  toMenu() {
    if (this.music) { this.music.intense = false; this.music.setDuck(1); this.music.play('menu'); }
    if (this.tutorial) { this.tutorial.stop(); this.tutorial = null; }
    this.newRun();
    this.mode = 'menu';
    this.ui.hud(false);
    this.ui.countdown('');
    this.ui.setBest(this.bestHere(), this.levelIndex, this.progress);
    this.ui.show('menu');
  }

  // the player's chosen skin and decoration (or a try-on preview from the store)
  look() {
    const p = this.progress, prev = this.preview || {};
    const sk = skinById(prev.skin || p.skin);
    return { pal: sk.pal, bandana: sk.bandana, deco: prev.deco || p.deco };
  }
  save() { saveProgress(this.progress); }

  // choose a level from the menu (only unlocked ones)
  changeLevel(delta) {
    const i = clamp(this.progress.level + delta, 0, this.progress.unlocked);
    if (i === this.progress.level) return false;
    this.progress.level = i;
    saveProgress(this.progress);
    this.newRun();
    this.ui.setBest(this.bestHere(), this.levelIndex, this.progress);
    return true;
  }
  nextLevel() {
    this.progress.level = this.progress.unlocked; saveProgress(this.progress);
    this.start();
  }
  // live multiplayer: everyone gets the same mountain from the host
  startMulti(setup, net) { this.start(setup, true); this.net = net; }
  updateRemotes(dt) {
    const net = this.net, seen = new Set();
    for (const [id, st] of net.states) {
      if (id === net.id) continue;
      seen.add(id);
      let r = this.remotes.get(id);
      if (!r) {
        r = { x: st.x, y: st.y, face: 1, state: 'idle', rank: 'bronze', color: '#2f8fe0',
          anim: { sx: 1, sy: 1, tilt: 0, spin: 0, run: 0, eat: 0, celebrate: 0, blink: 1 } };
        this.remotes.set(id, r);
      }
      const k = Math.min(1, dt * 14);           // glide toward the latest position
      if (Math.abs(st.y - r.y) > 400) { r.x = st.x; r.y = st.y; }
      r.x += (st.x - r.x) * k; r.y += (st.y - r.y) * k;
      r.face = st.f; r.state = st.s; r.anim.run += dt * 14;
      const p = net.players.find((q) => q.id === id);
      if (p) { r.name = p.name; r.color = p.color; r.rank = p.rank; r.skin = p.skin; r.deco = p.deco; }
    }
    for (const id of this.remotes.keys()) if (!seen.has(id)) this.remotes.delete(id);
  }
  // race your best climb on this level, on the same mountain
  raceGhost() {
    if (this.rival && this.rival.data.friend) return this.start(this.rival.data);   // rematch a friend
    const gd = ghostFor(this.levelIndex);
    if (gd) this.start(gd); else this.start();
  }
  bestHere() { return this.progress.best[this.levelIndex] || null; }

  // ---------- player settings: speed and difficulty ----------
  difficulty() { return DIFFICULTY[this.multi ? 'normal' : this.settings.difficulty] || DIFFICULTY.normal; }
  speedScale() { return (SPEEDS[this.multi ? 'normal' : this.settings.speed] || SPEEDS.normal).scale; }
  setSetting(key, value) {
    this.settings[key] = value;
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(this.settings)); } catch (e) { /* storage off */ }
  }

  // ---------- main loop ----------
  frame(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.frameDt = this.mode === 'paused' ? 0 : dt;
    if (this.mode !== 'paused') {
      this.acc += dt * this.speedScale();
      let n = 0;
      while (this.acc >= STEP && n < 8) { this.step(STEP); this.acc -= STEP; n++; }
      if (n === 8) this.acc = 0;
    }
    this.render();
    this.perfWatch(dt);
    if (this.mode === 'play' || this.mode === 'countdown' || this.mode === 'finished') this.ui.update(this.hudData());
    requestAnimationFrame((t) => this.frame(t));
  }

  // Speed check: if frames come too slowly while climbing for 6 seconds in a row,
  // lower the picture sharpness one step (2.5x -> 2x -> 1.5x, never lower).
  // If that does not make the game faster (some phones are locked to 30 frames
  // a second, for example in battery saver), go back to sharp and stop trying.
  // Add ?fps=1 to the address to see the frame rate on screen.
  perfWatch(dt) {
    const P = this.perf || (this.perf = { t: 0, n: 0, sum: 0, show: /[?&]fps=1/.test(location.search), el: null, fps: 0, slow: 0, tried: null, done: false });
    if (dt <= 0) return;
    P.t += dt; P.n++; P.sum += dt;
    if (P.t < 3) return;
    P.fps = P.n / P.sum;
    if (P.show) {
      if (!P.el) { P.el = document.createElement('div'); P.el.style.cssText = 'position:absolute;left:6px;bottom:6px;z-index:99;padding:3px 7px;border-radius:8px;background:rgba(0,0,0,.6);color:#fff;font:700 12px/1.2 monospace;pointer-events:none'; this.canvas.parentElement.append(P.el); }
      P.el.textContent = `${Math.round(P.fps)} fps · ${this.maxDpr}x · ${this.canvas.width}x${this.canvas.height}`;
    }
    const playing = this.mode === 'play' && !document.hidden;
    if (playing && P.tried) {
      // did the last step help?
      if (P.fps < P.tried.fps + 8) { this.setQuality(P.tried.from, false); P.done = true; } else this.setQuality(this.maxDpr, true);
      P.tried = null;
    } else if (playing && !P.done) {
      P.slow = P.fps < 40 ? P.slow + 1 : 0;
      const steps = [2.5, 2, 1.5], i = steps.indexOf(this.maxDpr);
      if (P.slow >= 2 && i >= 0 && i < steps.length - 1 && (window.devicePixelRatio || 1) > steps[i + 1]) {
        P.tried = { from: this.maxDpr, fps: P.fps };
        this.setQuality(steps[i + 1], false);
        P.slow = 0;
      }
    }
    P.t = 0; P.n = 0; P.sum = 0;
  }
  setQuality(q, keep) {
    this.maxDpr = q;
    if (keep) { try { localStorage.setItem(QUALITY_KEY, String(q)); } catch (e) { /* storage off */ } }
    this.resize();
  }

  step(dt) {
    this.time += dt;
    const g = this.goat;
    this.mountain.update(dt, this.time);

    // pick the input for our goat this step
    let inp = NO_INPUT;
    if (this.mode === 'play') {
      inp = this.input.read();
      inp.jumpPressed = this.input.takeJump();
      this.stats.time += dt;
      if ((this.goalT += dt) > 0.5) { this.goalT = 0; this.goals.tick(this); }
      this.rec.sample(dt, this.goat);
      if (this.net) this.net.tick(dt, this.goat, -this.goat.y);
    } else {
      this.input.pressedQueue = 0;
      if (this.mode === 'finished') {
        // happy hops on the summit
        this.hopT -= dt;
        if (this.hopT <= 0 && g.ground) { inp = { ...NO_INPUT, jumpPressed: true, jumpHeld: true }; this.hopT = 1.1; }
      }
    }

    if (this.mode === 'countdown') this.tickCountdown(dt);
    if (this.tutorial && this.mode === 'play') this.tutorial.update(dt);

    g.update(dt, inp, this.mountain);
    if (this.rival && (this.mode === 'play' || this.mode === 'finished')) this.rival.at(this.stats.time);
    if (this.net) this.updateRemotes(dt);
    this.handleEvents(g);
    const playing = this.mode === 'play';
    for (const bg of this.guards) {
      if (Math.abs(bg.y - g.y) < 900) bg.update(dt, playing ? g : FAR_AWAY);
      this.handleGuard(bg, g);
    }
    this.director.update(dt, this, playing);
    if (this.music) this.music.intense = playing && !!this.director.cur;
    g.wind = playing ? this.director.wind : 0;
    this.handleMountainEvents(g);
    if (this.dream > 0) {
      this.dream -= dt;
      if (Math.random() < 0.3) {
        const cols = ['255,120,220', '120,220,255', '255,240,120', '160,255,150', '200,150,255'];
        this.particles.add({ x: Math.random() * WORLD_W, y: this.cam.y + Math.random() * this.viewH, vy: -20, vx: (Math.random() - 0.5) * 30,
          size: 3 + Math.random() * 6, life: 1.6, color: cols[Math.floor(Math.random() * cols.length)], shape: 'ring' });
      }
      if (Math.floor(this.time * 20) !== Math.floor((this.time - dt) * 20)) {
        this.ghosts.push({ x: g.x, y: g.y, face: g.face, anim: { ...g.anim }, state: g.state, color: g.color, rank: g.rank, t: 0.35 });
      }
    }
    for (const gh of this.ghosts) gh.t -= dt;
    this.ghosts = this.ghosts.filter((gh) => gh.t > 0);
    if (this.mode === 'play') this.stats.height = Math.max(this.stats.height, -g.y);
    if (this.mode === 'play') this.collectFood(g);

    // combo timer
    if (this.stats.comboT > 0) { this.stats.comboT -= dt; if (this.stats.comboT <= 0) this.stats.combo = 0; }

    // platforms that just started shaking or broke
    for (const p of this.mountain.platforms) {
      if (p.justShook) { p.justShook = false; if (this.onScreen(p.y)) this.sound.play('crack'); }
      if (p.justBroke) {
        p.justBroke = false;
        if (this.onScreen(p.y)) { this.particles.chips(p.x, p.y, p.w); this.sound.play('crumble'); this.cam.shake = Math.max(this.cam.shake, 4); }
      }
    }
    // flags rising
    for (const cp of this.mountain.checkpoints) if (cp.reached && cp.raise < 1) cp.raise = Math.min(1, cp.raise + dt * 1.6);

    // boost trails
    if (g.boosts.speed && g.ground && Math.abs(g.vx) > 100 && Math.random() < 0.5) {
      this.particles.add({ x: g.x - g.face * 18, y: g.y - 6, vx: -g.face * 40, vy: -20, size: 6, life: 0.4, color: '255,170,80', shape: 'puff', drag: 2 });
    }
    if (g.boosts.jump && Math.random() < 0.25) this.particles.add({ x: g.x + (Math.random() - 0.5) * 30, y: g.y - Math.random() * 40, vy: -40, size: 2.5, life: 0.6, color: '255,220,90', shape: 'star', vr: 3 });
    if (g.boosts.float && Math.random() < 0.15) this.particles.add({ x: g.x + (Math.random() - 0.5) * 40, y: g.y - 20, vy: 30, vx: 20, size: 3, life: 0.8, color: '210,180,255', shape: 'blade', vr: 2 });

    // zone banners
    const z = zoneIndexAt(-g.y);
    if (z !== this.zone && this.mode === 'play') {
      if (z > this.zone) this.ui.banner(this.scenario.zones[z].name, 'Narrower ledges and moving rocks ahead', 'zone');
      this.zone = z;
    }

    if (this.mode === 'finished') {
      this.finishT += dt;
      if (this.finishT > 0.5 && Math.random() < 0.06) this.particles.confetti(WORLD_W / 2 + (Math.random() - 0.5) * 300, this.mountain.summitY - 40, 18);
    }

    this.updateCamera(dt);
    this.particles.update(dt);
    if (this.cam.shake > 0) this.cam.shake = Math.max(0, this.cam.shake - dt * 30);
    if (this.sound.windGain) this.sound.setWind(clamp(-g.y / MOUNTAIN.summit, 0, 1), this.time);
  }

  tickCountdown(dt) {
    this.countT += dt;
    const left = 3 - Math.floor(this.countT / 0.8);
    const label = left > 0 ? String(left) : 'GO!';
    if (label !== this.lastCount) {
      this.lastCount = label;
      this.ui.countdown(label);
      this.sound.play(label === 'GO!' ? 'go' : 'beep');
      if (label === 'GO!') {
        this.mode = 'play';
        const sc = this.scenario;
        this.ui.banner(sc.place, `${sc.season} · ${sc.weather}${sc.slippery ? ' · slippery ledges!' : ''}`, 'zone');
        setTimeout(() => this.ui.countdown(''), 700);
      }
    }
  }

  onScreen(y) { return y > this.cam.y - 100 && y < this.cam.y + this.viewH + 100; }

  // ---------- reacting to what the goat did ----------
  handleEvents(g) {
    for (const ev of g.events) {
      if (this.tutorial && this.mode === 'play') this.tutorial.onEvent(ev.type);
      switch (ev.type) {
        case 'jump':
          if (this.mode === 'play') haptics.buzz(8);
          this.stats.jumps++;
          this.particles.dust(ev.x, ev.y, 5, 0.6);
          this.sound.play('jump');
          break;
        case 'double':
          this.particles.ring(ev.x, ev.y - 20, '255,255,255', 34);
          this.particles.sparkle(ev.x, ev.y - 10, '255,255,255', 8);
          this.sound.play('double');
          break;
        case 'land': {
          this.particles.dust(ev.x, ev.y, 4 + Math.round(ev.impact * 10), 0.6 + ev.impact);
          if (ev.big && this.mode === 'play') {
            haptics.buzz(25);
            this.stats.bigFalls++;
            this.sound.play('bigland'); this.sound.play('oof');
            this.cam.shake = 9;
            this.particles.text(ev.x, ev.y - 70, 'Oof!', '#ffd2c2', 26);
          } else if (ev.impact > 0.15) this.sound.play('land', ev.impact);
          const p = ev.plat;
          if (p.kind === 'camp' && this.mode === 'play') this.reachCheckpoint(p);
          if (p.kind === 'summit' && this.mode === 'play') this.finish();
          break;
        }
        case 'grab':
          this.stats.saves++;
          this.sound.play('grab');
          this.particles.dust(ev.x + ev.goat.face * 14, ev.y - 30, 4, 0.4);
          if (this.mode === 'play') this.particles.text(ev.x, ev.y - 70, 'Ledge grab!', '#ffffff', 18);
          break;
        case 'climb': this.sound.play('climb'); break;
        default: break;
      }
    }
    g.events.length = 0;
  }

  // ---------- getting hurt (black goats, boulders, avalanche, beast) ----------
  hurt(dir, by, ev = {}) {
    const g = this.goat;
    if (this.mode !== 'play' || g.hurt > 0) return;
    this.hearts--;
    this.stats.hits++;
    haptics.buzz([45, 35, 45]);
    g.knock(dir);
    if (by === 'butt') g.vx *= 1.35;                    // black goats hit hard
    if (ev.down) { g.vy = 300; g.vx = dir * 520; }       // avalanche sweeps you down and across
    if (ev.up) g.vy = -900;                              // the beast flings you upward
    this.cam.shake = 12;
    this.sound.play('hit'); this.sound.play('oof');
    this.particles.burst(g.x, g.y - 26, '245,236,220', 12, 200, 'puff');
    this.particles.sparkle(g.x, g.y - 40, '255,240,160', 8);
    const words = { butt: 'Headbutt!', rock: 'Bonk!', avalanche: 'Swept away!', beast: 'Grabbed!' };
    this.particles.text(g.x, g.y - 80, this.hearts > 0 ? words[by] || 'Ouch!' : 'Knocked out!', '#ffb3a8', 28);
    this.ui.flashHurt();
    if (this.hearts <= 0) this.caught(by);
  }

  handleGuard(bg, g) {
    for (const ev of bg.events) {
      if (this.mode !== 'play') continue;
      const near = this.onScreen(ev.y);
      switch (ev.type) {
        case 'notice': if (near) this.sound.play('snort'); break;
        case 'charge': if (near) { this.sound.play('charge'); this.particles.dust(ev.x, ev.y, 6, 0.8); } break;
        case 'leap': if (near) this.sound.play('jump'); break;
        case 'land': if (near) this.particles.dust(ev.x, ev.y, 6, 0.8); break;
        case 'stomp':
          this.stats.dodges++;
          this.stats.score += 50;
          this.sound.play('stomp');
          this.particles.ring(ev.x, ev.y - 50, '255,255,255', 40);
          this.particles.sparkle(ev.x, ev.y - 60, '255,230,120', 12);
          this.particles.text(ev.x, ev.y - 90, 'Stomp! +50', '#ffe27a', 26);
          break;
        case 'butt': this.hurt(ev.dir, 'butt'); break;
        default: break;
      }
    }
    bg.events.length = 0;
  }

  handleMountainEvents(g) {
    const d = this.director;
    for (const ev of d.events) {
      switch (ev.type) {
        case 'warn':
          if (this.mode !== 'play') break;
          this.sound.play(ev.good ? 'checkpoint' : 'alarm');
          if (ev.kind === 'beast') this.sound.play('rumble');
          this.ui.banner(ev.name, ev.text, ev.good ? 'camp' : 'danger');
          break;
        case 'start':
          if (ev.kind === 'avalanche' || ev.kind === 'beast') this.sound.play('rumble');
          if (ev.kind === 'wind') this.sound.play('gust');
          if (ev.kind === 'golden') this.sound.play('rare');
          break;
        case 'hit': this.hurt(ev.dir, ev.by, ev); break;
        case 'bounce': if (this.onScreen(ev.y)) { this.particles.dust(ev.x, ev.y, 4, 0.7); if (ev.big) this.sound.play('thud'); } break;
        case 'smash': this.particles.chips(ev.x - 20, ev.y - 10, 40); break;
        case 'fade': this.particles.sparkle(ev.x, ev.y, '255,220,100', 5); break;
        default: break;
      }
    }
    d.events.length = 0;
  }

  caught(by) {
    if (this.music) { this.music.intense = false; this.music.setDuck(0.45); }
    if (this.tutorial) this.tutorial.stop();
    this.mode = 'finished';
    this.over = true;
    this.outcome = 'caught';
    this.finishT = 0;
    const s = this.stats;
    s.bonus = 0;
    s.outcome = 'caught';
    s.by = by;
    s.levelIndex = this.levelIndex;
    s.mp = !!this.net;
    s.ghostRace = this.rival ? { theirs: this.rival.data.time, friend: !!this.rival.data.friend } : null;
    s.levelIndex = this.levelIndex;
    this.progress.skill = clamp(this.progress.skill + SKILL.lose, SKILL.min, SKILL.max);
    saveProgress(this.progress);
    this.goals.endRun(this);
    s.prevBest = this.bestHere();
    this.sound.play('lose');
    setTimeout(() => {
      if (this.mode !== 'finished' || this.outcome !== 'caught') return;
      this.ui.results(s, this.progress);
      this.ui.show('results');
      if (this.onResults) this.onResults(s);
    }, 1600);
  }

  reachCheckpoint(p) {
    const cp = this.mountain.checkpoints[p.cp];
    if (!cp || cp.reached) return;
    cp.reached = true; cp.raise = 0;
    this.stats.score += 50;
    this.sound.play('checkpoint');
    this.particles.sparkle(cp.flagX + 20, cp.y - 60, '255,230,120', 20);
    this.particles.text(cp.flagX < 270 ? cp.flagX + 60 : cp.flagX - 60, cp.y - 90, '+50', '#ffe27a', 24);
    this.ui.banner(`Base camp ${cp.index + 1}`, 'Checkpoint! Falls stop at this ledge.', 'camp');
  }

  collectFood(g) {
    const cx = g.x, cy = g.y - 24;
    for (const f of this.mountain.foods) {
      if (f.taken) continue;
      const dy = f.y - cy;
      if (dy > 50 || dy < -50) continue;
      const dx = f.x - cx;
      if (dx * dx + dy * dy > 34 * 34) continue;
      this.eat(f, g);
    }
  }

  eat(f, g) {
    const def = FOOD[f.type];
    const s = this.stats;
    f.taken = true;
    s.combo = s.comboT > 0 ? s.combo + 1 : 1;
    s.comboT = COMBO_WINDOW;
    s.bestCombo = Math.max(s.bestCombo, s.combo);
    const mult = Math.min(3, 1 + Math.floor((s.combo - 1) / 3) * 0.5);
    const pts = Math.round(def.points * mult);
    s.score += pts;
    s.food++;
    s.foodByType[f.type] = (s.foodByType[f.type] || 0) + 1;
    g.anim.eat = 0.3;

    let label = null;
    let kind = def.kind, mult2 = def.mult, time = def.time;
    if (kind === 'random') {
      const roll = [['speed', 1.3, 5, 'Zoom shroom!'], ['jump', 1.25, 5, 'Bouncy shroom!'], ['float', 1, 6, 'Feather fall!']][Math.floor(Math.random() * 3)];
      [kind, mult2, time, label] = roll;
    } else label = def.label || null;
    if (kind === 'speed' || kind === 'jump' || kind === 'float') { g.boost(kind, mult2, time); this.sound.play('boost'); }
    if (def.kind === 'diamond') this.addDiamonds(1, f.x, f.y);
    if (f.type === 'mushroom') {
      // the mushroom also sends the goat into a colourful dream
      this.dream = DREAM_TIME;
      this.sound.play('dream');
      this.ui.banner('Whoa…', 'Dream mushroom! The world goes wobbly for a while.', 'dream');
    }

    const colors = { grass: '134,200,78', golden: '255,210,60', apple: '230,60,50', salt: '255,200,215', carrot: '255,150,40', mushroom: '180,120,255', mineral: '255,210,60', diamond: '120,210,255' };
    if (def.rare) { this.particles.sparkle(f.x, f.y, colors[f.type], 18); this.particles.ring(f.x, f.y, colors[f.type], 40); this.sound.play('rare'); }
    else { this.particles.burst(f.x, f.y, colors[f.type], 10, 150); this.sound.play('eat', s.combo); }
    this.particles.text(f.x, f.y - 26, `+${pts}`, mult > 1 ? '#ffd84a' : '#ffffff', mult > 1 ? 26 : 22);
    if (label) this.particles.text(f.x, f.y - 56, label, '#bdf2ff', 20);
  }

  // Diamonds are saved forever and decide your level
  addDiamonds(n, x, y) {
    const p = this.progress;
    this.runDiamonds += n;
    this.stats.diamonds = this.runDiamonds;
    p.diamonds += n;
    const lv = levelForDiamonds(p.diamonds);
    if (lv > p.unlocked) {
      p.unlocked = lv;
      p.level = lv;                       // your next climb uses the new level
      const rank = LEVELS[lv].rank;
      this.stats.levelUp = rank;
      this.goat.rank = rank;              // horn evolution right now
      this.goat.anim.spin = 1;
      this.ui.setRank(rank, lv);
      haptics.buzz([30, 40, 30, 40, 80]);
      this.ui.banner('Level up!', `${RANKS[rank].name} horns unlocked`, 'camp');
      this.sound.play('checkpoint'); this.sound.play('rare');
      this.particles.sparkle(this.goat.x, this.goat.y - 50, '255,230,140', 30);
      this.particles.ring(this.goat.x, this.goat.y - 40, '255,230,140', 70);
    }
    saveProgress(p);
  }

  finish() {
    if (this.tutorial) this.tutorial.stop();
    this.mode = 'finished';
    this.outcome = 'summit';
    this.finishT = 0;
    const s = this.stats;
    s.outcome = 'summit';
    s.levelIndex = this.levelIndex;
    s.bonus = 500 + Math.max(0, Math.round((240 - s.time) * 5)) + this.hearts * 100 + this.levelIndex * 250;
    s.score += s.bonus;
    this.goat.anim.celebrate = 0.01;
    this.sound.play('win');
    haptics.buzz([40, 50, 120]);
    if (this.music) { this.music.intense = false; this.music.setDuck(0.45); }
    this.particles.confetti(WORLD_W / 2, this.mountain.summitY - 20, 120);
    this.ui.banner('Summit!', '', 'win');
    const prev = this.bestHere();
    s.prevBest = prev;
    s.newBestTime = !prev || s.time < prev.time;
    s.newBestScore = !prev || s.score > prev.score;
    this.progress.best[this.levelIndex] = { time: prev ? Math.min(prev.time, s.time) : s.time, score: prev ? Math.max(prev.score, s.score) : s.score };
    // the mountain gets a little fiercer as you get better
    const before = this.progress.skill;
    this.progress.skill = clamp(before + SKILL.win + (this.hearts === this.maxHearts ? SKILL.flawless : 0), SKILL.min, SKILL.max);
    s.eagleSharper = this.progress.skill > before;
    if (this.net) { s.mp = true; this.net.finished(s.time); }
    // ghost: remember this climb if it is your fastest on this level
    const old = ghostFor(this.levelIndex);
    s.ghostRace = this.rival ? { theirs: this.rival.data.time, friend: !!this.rival.data.friend } : null;
    s.newGhost = !this.rec.full && (!old || s.time < old.time);
    if (s.newGhost) {
      const p = this.progress, sc = this.scenario, sk = skinById(p.skin);
      saveGhost(this.levelIndex, { level: this.levelIndex, seed: this.seed, placeId: sc.placeId, seasonId: sc.seasonId, weatherId: sc.weatherId,
        time: s.time, frames: this.rec.frames, rank: this.goat.rank, skin: p.skin, deco: p.deco, bandana: sk.bandana, at: Date.now() });
    }
    // unlock the next level
    this.addDiamonds(SUMMIT_DIAMONDS);
    saveProgress(this.progress);
    this.goals.endRun(this);
    setTimeout(() => {
      if (this.mode !== 'finished' || this.outcome !== 'summit') return;
      this.ui.results(s, this.progress);
      this.ui.show('results');
      if (this.onResults) this.onResults(s);
    }, 1900);
  }

  // ---------- camera ----------
  updateCamera(dt) {
    const g = this.goat;
    let target;
    if (this.mode === 'menu') { this.cam.y = -this.viewH * 0.56; return; }
    {
      const fast = g.vy > 650;
      target = g.y - this.viewH * (fast ? 0.48 : 0.6);
      const k = 1 - Math.exp(-dt * (fast ? 9 : 4.5));
      target = this.cam.y + (target - this.cam.y) * k;
    }
    this.cam.y = Math.min(target, -(this.viewH - 200));
    this.cam.y = Math.max(this.cam.y, this.mountain.summitY - this.viewH * 0.42);
  }

  hudData() {
    const g = this.goat, s = this.stats;
    const boosts = Object.entries(g.boosts).map(([kind, b]) => ({ kind, t: b.t, max: b.max }));
    return {
      hearts: this.hearts,
      maxHearts: this.maxHearts,
      hazard: this.director.warning,
      dream: this.dream,
      altitude: metres(-g.y), zone: this.scenario.zones[zoneIndexAt(-g.y)].name, diamonds: this.runDiamonds, time: s.time, score: s.score,
      combo: s.combo, comboLeft: s.comboT > 0 ? s.comboT / COMBO_WINDOW : 0, boosts,
      progress: -g.y / MOUNTAIN.summit, bestProgress: -g.bestY / MOUNTAIN.summit,
    };
  }

  // ---------- drawing ----------
  render() {
    const ctx = this.ctx, s = this.scale, cam = this.cam, vh = this.viewH;
    ctx.setTransform(s, 0, 0, s, 0, 0);
    const sx = cam.shake ? (Math.random() - 0.5) * cam.shake : 0;
    const sy = cam.shake ? (Math.random() - 0.5) * cam.shake : 0;
    // The far background (sky, sun, distant mountains, clouds, pillars) is soft and
    // far away, so it is painted at a lower sharpness into its own picture and then
    // stretched to the screen. That is about half the work on 3x phone screens.
    const bgS = Math.min(s, BG_SHARPNESS);
    if (bgS < s - 0.05) {
      const bw = Math.round(WORLD_W * bgS), bh = Math.round(vh * bgS);
      if (!this.bgBuf) { this.bgBuf = document.createElement('canvas'); this.bgCtx = this.bgBuf.getContext('2d'); }
      if (this.bgBuf.width !== bw || this.bgBuf.height !== bh) { this.bgBuf.width = bw; this.bgBuf.height = bh; }
      this.bgCtx.setTransform(bgS, 0, 0, bgS, 0, 0);
      this.scenery.drawBackground(this.bgCtx, cam, vh, this.time);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(this.bgBuf, 0, 0, this.canvas.width, this.canvas.height);
      ctx.setTransform(s, 0, 0, s, 0, 0);
    } else this.scenery.drawBackground(ctx, cam, vh, this.time);

    ctx.save();
    ctx.translate(sx, -cam.y + sy);
    this.scenery.drawWalls(ctx, cam, vh, -this.goat.y);
    this.scenery.drawPlatforms(ctx, cam, vh, this.time);
    this.scenery.drawFlags(ctx, cam, vh, this.time, this.goat.color);
    for (const f of this.mountain.foods) if (f.y > cam.y - 40 && f.y < cam.y + vh + 40) drawFood(ctx, f, this.time);
    this.drawGoatShadow(ctx, this.goat);
    const g = this.goat;
    if (g.boosts.speed && Math.abs(g.vx) > 120) {
      // motion streaks
      ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const yy = g.y - 14 - i * 12, x0 = g.x - g.face * (30 + i * 6);
        ctx.beginPath(); ctx.moveTo(x0, yy); ctx.lineTo(x0 - g.face * (24 + Math.random() * 14), yy); ctx.stroke();
      }
    }
    const glow = g.boosts.jump ? 'rgba(255,220,90,0.95)' : null;
    const look = this.look();
    for (const gh of this.ghosts) drawGoat(ctx, gh, this.time, { alpha: gh.t * 0.9, scale: 1.12, state: gh.state, palette: look.pal });
    const blink = g.hurt > 0 && Math.floor(this.time * 14) % 2 === 0;
    g.color = look.bandana;
    if (this.net && this.mode !== 'menu') {
      for (const r of this.remotes.values()) {
        drawGoat(ctx, r, this.time, { palette: skinById(r.skin).pal, deco: r.deco, alpha: 0.88, scale: 1.12 });
        this.drawNameplate(ctx, r, (r.name || 'Goat').toUpperCase());
      }
    }
    if (this.rival && this.mode !== 'menu') {
      const rg = this.rival.goat, d = this.rival.data;
      drawGoat(ctx, rg, this.time, { palette: skinById(d.skin).pal, deco: d.deco, alpha: 0.42, scale: 1.12 });
      this.drawNameplate(ctx, rg, d.friend ? 'FRIEND' : 'GHOST');
    }
    drawGoat(ctx, g, this.time, { palette: look.pal, deco: look.deco, hornGlow: glow, scale: this.mode === 'menu' ? 2 : 1.12, alpha: blink ? 0.35 : undefined });
    this.drawGuards(ctx);
    this.director.drawWorld(ctx, this, this.time);
    this.drawNameplate(ctx, g);
    this.particles.draw(ctx);
    this.scenery.drawAmbient(ctx, cam, vh, this.time, -g.y);
    ctx.restore();

    this.scenery.drawForeground(ctx, cam, vh, this.time);
    this.director.drawScreen(ctx, this, this.time);
    this.scenery.drawWeather(ctx, vh, this.frameDt || 0.016);
    if (this.scenery.thunder) { this.scenery.thunder = false; this.sound.play('thunder'); }
    this.applyDream();
  }

  drawGuards(ctx) {
    const cam = this.cam, vh = this.viewH;
    for (const bg of this.guards) {
      if (!bg.active || bg.y < cam.y - 80 || bg.y > cam.y + vh + 80) continue;
      drawGoat(ctx, bg, this.time, { palette: DARK, scale: 1.3 });
      const top = bg.y - 98;
      if (bg.mode === 'notice' || bg.mode === 'charge') {
        ctx.save();
        ctx.font = '34px "Lilita One", sans-serif'; ctx.textAlign = 'center';
        ctx.lineWidth = 6; ctx.strokeStyle = '#2a0808'; ctx.fillStyle = '#ff5a4a';
        const bob = bg.mode === 'notice' ? Math.sin(bg.t * 30) * 3 : 0;
        ctx.strokeText('!', bg.x, top + bob); ctx.fillText('!', bg.x, top + bob);
        ctx.restore();
      } else if (bg.mode === 'stun') {
        ctx.save();
        for (let i = 0; i < 3; i++) {
          const a = this.time * 5 + i * 2.1;
          ctx.fillStyle = '#ffe27a';
          ctx.beginPath(); ctx.arc(bg.x + Math.cos(a) * 20, top + 18 + Math.sin(a) * 6, 4, 0, Math.PI * 2); ctx.fill();
        }
        ctx.restore();
      }
      if (bg.mode === 'charge') {
        ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2;
        for (let i = 0; i < 3; i++) { const yy = bg.y - 18 - i * 14, x0 = bg.x - bg.face * (40 + i * 5); ctx.beginPath(); ctx.moveTo(x0, yy); ctx.lineTo(x0 - bg.face * 26, yy); ctx.stroke(); }
      }
    }
  }

  // Mushroom dream: shifting colours and a wavy, swaying picture
  applyDream() {
    const c = this.canvas;
    const amt = clamp(this.dream / 1.5, 0, 1) * clamp((DREAM_TIME - this.dream) / 0.8 + 0.2, 0, 1);
    if (amt <= 0.001) {
      if (this.dreamOn) { c.style.filter = ''; this.dreamOn = false; }
      return;
    }
    this.dreamOn = true;
    c.style.filter = `hue-rotate(${Math.round((this.time * 70) % 360 * amt)}deg) saturate(${(1 + 0.9 * amt).toFixed(2)})`;
    if (!this.dreamBuf || this.dreamBuf.width !== c.width || this.dreamBuf.height !== c.height) {
      this.dreamBuf = document.createElement('canvas');
      this.dreamBuf.width = c.width; this.dreamBuf.height = c.height;
    }
    const b = this.dreamBuf.getContext('2d');
    b.clearRect(0, 0, c.width, c.height);
    b.drawImage(c, 0, 0);
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const strip = Math.max(8, Math.round(c.height / 60));
    const amp = 14 * amt * this.scale;
    for (let y = 0; y < c.height; y += strip) {
      const off = Math.sin(y * 0.012 / this.scale + this.time * 3.2) * amp;
      ctx.drawImage(this.dreamBuf, 0, y, c.width, strip, off, y, c.width, strip);
    }
    // soft rainbow glow over everything
    ctx.globalCompositeOperation = 'soft-light';
    const g = ctx.createLinearGradient(0, 0, c.width, c.height);
    const h = (this.time * 60) % 360;
    g.addColorStop(0, `hsla(${h},90%,60%,${0.5 * amt})`);
    g.addColorStop(0.5, `hsla(${h + 120},90%,60%,${0.5 * amt})`);
    g.addColorStop(1, `hsla(${h + 240},90%,60%,${0.5 * amt})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, c.width, c.height);
    ctx.globalCompositeOperation = 'source-over';
  }

  drawGoatShadow(ctx, g) {
    let best = null;
    for (const p of this.mountain.near(g.y - 1, g.y + 420)) {
      if (!this.mountain.isSolid(p)) continue;
      if (g.x < p.x || g.x > p.x + p.w) continue;
      if (!best || p.y < best.y) best = p;
    }
    if (!best) return;
    const d = best.y - g.y;
    const k = 1 - d / 420;
    ctx.fillStyle = `rgba(30,20,20,${0.28 * k})`;
    ctx.beginPath(); ctx.ellipse(g.x, best.y + 1, 26 * (0.5 + k * 0.5), 5 * (0.5 + k * 0.5), 0, 0, Math.PI * 2); ctx.fill();
  }

  drawNameplate(ctx, g, label = 'YOU') {
    if (this.mode === 'menu') return;
    // small player marker above the goat (ready for 4-player matches)
    const y = g.y - 92 + Math.sin(this.time * 3) * 2;
    ctx.save();
    ctx.font = '13px "Nunito", sans-serif';
    ctx.textAlign = 'center';
    ctx.font = '800 12px "Nunito", sans-serif';
    const w = Math.max(34, ctx.measureText(label).width + 16);
    ctx.fillStyle = 'rgba(30,22,18,0.55)';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(g.x - w / 2, y - 11, w, 18, 9) : ctx.rect(g.x - w / 2, y - 11, w, 18); ctx.fill();
    ctx.fillStyle = g.color;
    ctx.beginPath(); ctx.moveTo(g.x - 5, y + 7); ctx.lineTo(g.x + 5, y + 7); ctx.lineTo(g.x, y + 13); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '800 12px "Nunito", sans-serif';
    ctx.fillText(label, g.x, y + 3);
    ctx.restore();
  }
}

export function levelForDiamonds(d) {
  let lv = 0;
  for (let i = 0; i < LEVEL_DIAMONDS.length; i++) if (d >= LEVEL_DIAMONDS[i]) lv = i;
  return lv;
}

function loadSettings() {
  const fresh = { speed: 'normal', difficulty: 'normal' };
  try { return { ...fresh, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') }; } catch (e) { return fresh; }
}

function loadProgress() {
  const fresh = { level: 0, unlocked: 0, skill: 1, best: {}, diamonds: 0 };
  try {
    const v = JSON.parse(localStorage.getItem(PROGRESS_KEY));
    if (v && typeof v.level === 'number') {
      const p = { ...fresh, ...v, best: v.best || {}, diamonds: v.diamonds || 0 };
      // levels come from diamonds; a level you reached is kept even after spending spare diamonds
      p.unlocked = Math.max(p.unlocked || 0, levelForDiamonds(p.diamonds));
      ensureStore(p);
      p.level = Math.min(p.level, p.unlocked);
      return p;
    }
    const old = loadBest(); // keep a best time from the first prototype
    if (old) fresh.best[0] = old;
  } catch (e) { /* storage unavailable */ }
  return ensureStore(fresh);
}
function saveProgress(p) {
  try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(p)); } catch (e) { /* storage unavailable */ }
}

function loadBest() {
  try { const v = JSON.parse(localStorage.getItem(BEST_KEY)); return v && typeof v.time === 'number' ? v : null; } catch (e) { return null; }
}
