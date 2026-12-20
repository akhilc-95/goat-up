// ============================================================
// Sound effects made on the fly with the Web Audio API.
// They are synthesized in code, so there are no licensing issues.
// Final recorded sounds can replace these later (Stage 6).
// ============================================================
export class Sound {
  constructor() {
    this.ctx = null; this.on = true;
    try { this.on = localStorage.getItem('goatup.sound') !== 'off'; } catch (e) { /* storage unavailable */ }
  }

  // Browsers only allow sound after a tap or key press
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.on ? 0.55 : 0;
    this.master.connect(this.ctx.destination);
    // noise buffer reused by several sounds
    const len = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.startWind();
  }

  toggle() {
    this.on = !this.on;
    try { localStorage.setItem('goatup.sound', this.on ? 'on' : 'off'); } catch (e) { /* ignore */ }
    if (this.master) this.master.gain.setTargetAtTime(this.on ? 0.55 : 0, this.ctx.currentTime, 0.05);
    return this.on;
  }

  tone(freq, dur, { type = 'sine', vol = 0.3, to = null, delay = 0, attack = 0.005 } = {}) {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  hiss(dur, { vol = 0.3, freq = 800, q = 1, type = 'lowpass', delay = 0, to = null } = {}) {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime + delay;
    const s = this.ctx.createBufferSource(); s.buffer = this.noise;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (to) f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.master);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
  }

  startWind() {
    const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 400; f.Q.value = 0.6;
    this.windGain = this.ctx.createGain(); this.windGain.gain.value = 0.0;
    s.connect(f); f.connect(this.windGain); this.windGain.connect(this.master);
    s.start();
    this.windFilter = f;
  }
  setWind(level, time) {
    if (!this.windGain) return;
    const gust = 0.7 + 0.3 * Math.sin(time * 0.7) * Math.sin(time * 0.31);
    this.windGain.gain.setTargetAtTime(0.02 + level * 0.09 * gust, this.ctx.currentTime, 0.3);
    this.windFilter.frequency.setTargetAtTime(300 + level * 500 * gust, this.ctx.currentTime, 0.3);
  }

  play(name, k = 0) {
    switch (name) {
      case 'jump': this.tone(260, 0.14, { type: 'triangle', to: 520, vol: 0.22 }); break;
      case 'double': this.tone(420, 0.16, { type: 'triangle', to: 900, vol: 0.2 }); this.hiss(0.15, { freq: 2400, type: 'highpass', vol: 0.08 }); break;
      case 'land': this.hiss(0.12, { freq: 380 + k * 300, vol: 0.18 + k * 0.25 }); this.tone(110, 0.08, { vol: 0.15 * (0.3 + k), to: 60 }); break;
      case 'bigland': this.hiss(0.35, { freq: 500, vol: 0.45, to: 120 }); this.tone(90, 0.25, { vol: 0.35, to: 40, type: 'triangle' }); break;
      case 'eat': {
        const base = 660 * Math.pow(2, Math.min(k, 8) / 12);
        this.tone(base, 0.09, { type: 'square', vol: 0.07 }); this.tone(base * 1.5, 0.14, { type: 'sine', vol: 0.18, delay: 0.06 });
        this.hiss(0.08, { freq: 3000, type: 'highpass', vol: 0.06 });
        break;
      }
      case 'rare': [0, 4, 7, 12, 16].forEach((n, i) => this.tone(880 * Math.pow(2, n / 12), 0.25, { vol: 0.12, delay: i * 0.05 })); break;
      case 'boost': this.tone(300, 0.35, { type: 'sawtooth', to: 1200, vol: 0.07 }); this.tone(600, 0.3, { to: 1600, vol: 0.12 }); break;
      case 'grab': this.tone(180, 0.06, { type: 'square', vol: 0.08 }); this.hiss(0.07, { freq: 1200, vol: 0.12 }); break;
      case 'climb': this.tone(300, 0.1, { type: 'triangle', to: 450, vol: 0.12 }); break;
      case 'crack': this.hiss(0.25, { freq: 1400, type: 'bandpass', q: 3, vol: 0.18 }); break;
      case 'crumble': this.hiss(0.6, { freq: 700, vol: 0.4, to: 150 }); this.tone(70, 0.4, { vol: 0.25, type: 'triangle', to: 40 }); break;
      case 'checkpoint': [0, 4, 7, 12].forEach((n, i) => this.tone(523 * Math.pow(2, n / 12), 0.3, { type: 'triangle', vol: 0.18, delay: i * 0.09 })); break;
      case 'beep': this.tone(520, 0.16, { type: 'square', vol: 0.09 }); break;
      case 'go': this.tone(1040, 0.4, { type: 'square', vol: 0.1 }); this.bleat(); break;
      case 'win':
        [0, 4, 7, 12, 7, 12, 16, 19].forEach((n, i) => this.tone(523 * Math.pow(2, n / 12), 0.35, { type: 'triangle', vol: 0.2, delay: i * 0.11 }));
        this.bleat(0.9);
        break;
      case 'click': this.tone(700, 0.05, { type: 'square', vol: 0.06 }); break;
      case 'oof': this.bleat(0, 0.75); break;
      case 'thunder': this.hiss(2.2, { freq: 220, vol: 0.6, to: 50, delay: 0.25 }); this.tone(38, 1.8, { type: 'sawtooth', vol: 0.06, delay: 0.25, attack: 0.15 }); break;
      case 'snort': this.hiss(0.18, { freq: 500, type: 'bandpass', q: 2, vol: 0.35 }); this.tone(90, 0.15, { type: 'sawtooth', vol: 0.08 }); break;
      case 'charge': this.bleat(0, 0.55); this.hiss(0.3, { freq: 200, vol: 0.25 }); break;
      case 'stomp': this.tone(180, 0.12, { type: 'square', to: 90, vol: 0.15 }); this.tone(600, 0.2, { type: 'triangle', to: 1200, vol: 0.15, delay: 0.05 }); break;
      case 'alarm': [0, 1].forEach((i) => this.tone(880, 0.16, { type: 'square', vol: 0.07, delay: i * 0.22 })); break;
      case 'rumble': this.hiss(1.6, { freq: 160, vol: 0.5, to: 60 }); this.tone(45, 1.4, { type: 'sawtooth', vol: 0.08, to: 35, attack: 0.3 }); break;
      case 'gust': this.hiss(1.4, { freq: 600, type: 'bandpass', q: 0.8, vol: 0.4, to: 1500 }); break;
      case 'thud': this.tone(80, 0.15, { type: 'triangle', to: 40, vol: 0.25 }); this.hiss(0.1, { freq: 400, vol: 0.2 }); break;
      case 'screech': this.tone(2400, 0.5, { type: 'sawtooth', to: 1300, vol: 0.06, attack: 0.03 }); this.tone(2900, 0.45, { type: 'square', to: 1700, vol: 0.03, delay: 0.04 }); this.hiss(0.4, { freq: 3500, type: 'bandpass', q: 4, vol: 0.12 }); break;
      case 'whoosh': this.hiss(0.4, { freq: 300, type: 'bandpass', q: 1.5, vol: 0.5, to: 2500 }); break;
      case 'hit': this.hiss(0.25, { freq: 900, vol: 0.5, to: 200 }); this.tone(160, 0.25, { type: 'square', to: 60, vol: 0.18 }); break;
      case 'lose': [7, 4, 0, -5].forEach((n, i) => this.tone(392 * Math.pow(2, n / 12), 0.35, { type: 'triangle', vol: 0.18, delay: i * 0.18 })); break;
      case 'dream': for (let i = 0; i < 6; i++) this.tone(300 + i * 90, 0.9, { type: 'sine', to: 900 - i * 60, vol: 0.06, delay: i * 0.08, attack: 0.1 }); break;
      default: break;
    }
  }

  // A cartoon goat "meh-eh-eh"
  bleat(delay = 0, pitch = 1) {
    if (!this.ctx || !this.on) return;
    const t = this.ctx.currentTime + delay, dur = 0.55;
    const o = this.ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(430 * pitch, t); o.frequency.linearRampToValueAtTime(360 * pitch, t + dur);
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 24;
    const lg = this.ctx.createGain(); lg.gain.value = 0.35;
    const amp = this.ctx.createGain(); amp.gain.value = 0;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1100; f.Q.value = 2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    // tremolo for the shaky bleat
    const trem = this.ctx.createGain(); trem.gain.value = 0.65;
    lfo.connect(lg); lg.connect(trem.gain);
    o.connect(f); f.connect(trem); trem.connect(g); g.connect(this.master);
    o.start(t); lfo.start(t); o.stop(t + dur + 0.05); lfo.stop(t + dur + 0.05);
    void amp;
  }
}
