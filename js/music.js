// ============================================================
// Background music, composed in code (no files, no licences).
// Each place has its own little theme: key, tempo, chords and
// instruments. A melody is built from a fixed seed so a theme always
// sounds the same. When a mountain event is on, drums join in.
// ============================================================
import { makeRng } from './rng.js';

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);   // MIDI number to Hz

// chords are scale degrees (0-based) of the theme's scale
const THEMES = {
  menu:    { bpm: 92,  root: 60, scale: [0, 2, 4, 5, 7, 9, 11], chords: [0, 4, 5, 3], lead: 'bell',  bass: 'soft', seed: 11, swing: 0.08 },
  alpine:  { bpm: 112, root: 55, scale: [0, 2, 4, 5, 7, 9, 11], chords: [0, 3, 0, 4], lead: 'pluck', bass: 'bounce', seed: 21, swing: 0.12 },
  canyon:  { bpm: 104, root: 50, scale: [0, 2, 3, 5, 7, 9, 10], chords: [0, 6, 3, 0], lead: 'twang', bass: 'bounce', seed: 33, swing: 0.16 },
  glacier: { bpm: 84,  root: 52, scale: [0, 2, 3, 5, 7, 8, 10], chords: [0, 5, 2, 6], lead: 'bell',  bass: 'soft', seed: 47, swing: 0 },
  jade:    { bpm: 96,  root: 57, scale: [0, 3, 5, 7, 10],       chords: [0, 2, 3, 0], lead: 'flute', bass: 'soft', seed: 59, swing: 0.06 },
};

function buildSong(th) {
  const R = makeRng(th.seed), sc = th.scale, L = sc.length;
  const deg = (d) => th.root + 12 * Math.floor(d / L) + sc[((d % L) + L) % L];
  // a 2-bar motif answered by a varied copy: 4 bars, 16 steps each
  const motif = [];
  let d = 7 + Math.floor(R() * 3);
  for (let s = 0; s < 32; s++) {
    const strong = s % 4 === 0;
    if (R() < (strong ? 0.85 : 0.32)) {
      d += Math.floor(R() * 5) - 2;
      d = Math.max(5, Math.min(13, d));
      motif.push({ s, d, len: strong && R() < 0.5 ? 3 : 1 });
    }
  }
  const melody = [...motif, ...motif.map((n, i) => ({ s: n.s + 32, d: i === motif.length - 1 ? 7 : n.d + (R() < 0.3 ? 1 : 0), len: n.len }))];
  return { deg, melody };
}

export class Music {
  constructor(sound) {
    this.sound = sound;
    this.on = true;
    try { this.on = localStorage.getItem('goatup.music') !== 'off'; } catch (e) { /* storage off */ }
    this.theme = null; this.want = null; this.step = 0; this.next = 0; this.timer = 0;
    this.intense = false; this.duck = 1;
  }

  ensure() {
    const ctx = this.sound.ctx;
    if (!ctx) return false;
    if (!this.out) {
      this.out = ctx.createGain(); this.out.gain.value = 0;
      this.tone = ctx.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 4200;
      this.tone.connect(this.out); this.out.connect(ctx.destination);
      // small echo for the bells and flute
      this.echo = ctx.createDelay(1); this.echo.delayTime.value = 0.28;
      this.fb = ctx.createGain(); this.fb.gain.value = 0.28;
      this.echo.connect(this.fb); this.fb.connect(this.echo); this.echo.connect(this.tone);
    }
    return true;
  }

  level() { return this.on ? 0.6 * this.duck : 0; }
  fade(to, time = 0.6) { if (this.out) this.out.gain.setTargetAtTime(to, this.sound.ctx.currentTime, time / 3); }

  toggle() {
    this.on = !this.on;
    try { localStorage.setItem('goatup.music', this.on ? 'on' : 'off'); } catch (e) { /* ignore */ }
    if (this.on && this.want) this.play(this.want, true); else this.fade(0, 0.3);
    if (!this.on) this.stopLoop();
    return this.on;
  }

  // start (or switch to) a theme
  play(name, force = false) {
    this.want = THEMES[name] ? name : 'menu';
    if (!this.on || !this.ensure()) return;
    if (this.theme === this.want && this.timer && !force) { this.fade(this.level()); return; }
    this.theme = this.want;
    this.th = THEMES[this.theme]; this.song = buildSong(this.th);
    this.step = 0; this.next = this.sound.ctx.currentTime + 0.15;
    this.out.gain.cancelScheduledValues(this.sound.ctx.currentTime);
    this.out.gain.setValueAtTime(0, this.sound.ctx.currentTime);
    this.fade(this.level(), 1.5);
    this.stopLoop();
    this.timer = setInterval(() => this.schedule(), 30);
  }
  stopLoop() { clearInterval(this.timer); this.timer = 0; }
  stop() { this.fade(0, 0.8); setTimeout(() => { if (this.out && this.out.gain.value < 0.02) this.stopLoop(); }, 1200); }
  setDuck(k) { this.duck = k; this.fade(this.level(), 0.4); }

  schedule() {
    const ctx = this.sound.ctx;
    if (!ctx || ctx.state !== 'running') return;
    const spb = 60 / this.th.bpm / 4;          // seconds per 16th step
    while (this.next < ctx.currentTime + 0.12) {
      const swing = this.step % 2 ? this.th.swing * spb : 0;
      this.playStep(this.step, this.next + swing, spb);
      this.next += spb; this.step = (this.step + 1) % 64;
    }
  }

  playStep(s, t, spb) {
    const th = this.th, { deg, melody } = this.song;
    const bar = Math.floor(s / 16), beat = s % 16;
    const ch = th.chords[bar % th.chords.length];
    // pad: the chord, softly, at each bar
    if (beat === 0) for (const k of [0, 2, 4]) this.voice(NOTE(deg(ch + k) - 12), t, spb * 15, 'pad', 0.075);
    // bass
    if (th.bass === 'bounce' ? beat % 4 === 0 : beat % 8 === 0) this.voice(NOTE(deg(ch) - 24 + (th.bass === 'bounce' && beat % 8 === 4 ? 12 : 0)), t, spb * 3, 'bass', 0.22);
    // melody
    for (const n of melody) if (n.s === s) this.voice(NOTE(deg(n.d)), t, spb * (n.len + 0.6), th.lead, 0.11);
    // percussion: soft shaker always, drums when something exciting happens
    if (beat % 2 === 0) this.hat(t, beat % 4 === 2 ? 0.035 : 0.018);
    if (this.intense) { if (beat % 8 === 0) this.kick(t); if (beat % 8 === 4) this.snare(t); }
  }

  voice(freq, t, dur, kind, vol) {
    const ctx = this.sound.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    let dest = this.tone;
    if (kind === 'pad') { o.type = 'triangle'; }
    else if (kind === 'bass') { o.type = 'triangle'; }
    else if (kind === 'pluck') { o.type = 'square'; vol *= 0.55; }
    else if (kind === 'twang') { o.type = 'sawtooth'; vol *= 0.45; }
    else if (kind === 'bell') { o.type = 'sine'; dest = this.echo; vol *= 1.2; }
    else if (kind === 'flute') {
      o.type = 'sine'; dest = this.echo;
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 5; lg.gain.value = freq * 0.012;
      lfo.connect(lg); lg.connect(o.frequency); lfo.start(t); lfo.stop(t + dur + 0.1);
    }
    o.frequency.setValueAtTime(freq, t);
    const attack = kind === 'pad' ? 0.4 : kind === 'flute' ? 0.06 : 0.008;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest);
    if (dest !== this.tone) g.connect(this.tone);
    o.start(t); o.stop(t + dur + 0.05);
  }

  hat(t, vol) {
    const ctx = this.sound.ctx, s = ctx.createBufferSource(); s.buffer = this.sound.noise;
    const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7000;
    const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    s.connect(f); f.connect(g); g.connect(this.tone); s.start(t, Math.random() * 0.5); s.stop(t + 0.06);
  }
  kick(t) {
    const ctx = this.sound.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g); g.connect(this.tone); o.start(t); o.stop(t + 0.22);
  }
  snare(t) {
    const ctx = this.sound.ctx, s = ctx.createBufferSource(); s.buffer = this.sound.noise;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    s.connect(f); f.connect(g); g.connect(this.tone); s.start(t, Math.random() * 0.5); s.stop(t + 0.15);
  }
}

// ---- phone vibration (where the phone supports it) ----
let buzzOn = true;
try { buzzOn = localStorage.getItem('goatup.vibrate') !== 'off'; } catch (e) { /* storage off */ }
export const haptics = {
  get on() { return buzzOn; },
  toggle() { buzzOn = !buzzOn; try { localStorage.setItem('goatup.vibrate', buzzOn ? 'on' : 'off'); } catch (e) { /* ignore */ } if (buzzOn) this.buzz(30); return buzzOn; },
  supported() { return typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function'; },
  buzz(p) { if (buzzOn && this.supported()) { try { navigator.vibrate(p); } catch (e) { /* not allowed */ } } },
};
