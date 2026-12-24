// ============================================================
// Scenery: sky, distant mountains, clouds, cliffs, platforms,
// flags and food. Everything is painted in code.
// TEMPORARY ART NOTE: these painted layers are good enough to judge the
// look and feel. Final hand-illustrated layers can replace each draw
// function one by one without touching gameplay code.
// ============================================================
import { WORLD_W, WALL, SUMMIT_SKY, MOUNTAIN, SNOW_FROM } from './config.js';
import { buildScenario } from './scenario.js';
import { makeRng, hash, mixColor, smooth, clamp } from './rng.js';

const TAU = Math.PI * 2;

// Sharpness of the pictures the game paints once and reuses (rock ledges,
// clouds, food, cliff texture), in screen pixels per world unit. The game
// sets it to match the phone's screen, so they are never stretched and blurry.
let artRes = 2;
export function setArtRes(r) { artRes = Math.max(1, Math.min(3, Math.ceil(r * 2) / 2)); return artRes; }

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.ceil(w); c.height = Math.ceil(h);
  return c;
}

// --- palette for a given height, blending smoothly between zones ---
export function paletteAt(height, sc) {
  const z0 = sc.zones[0], z1 = sc.zones[1];
  const t = smooth(clamp((height - (z1.from - 500)) / 1000, 0, 1));
  const mix = (k) => mixColor(z0[k], z1[k], t);
  const pal = {
    skyTop: mix('skyTop'), skyBottom: mix('skyBottom'), far: mix('far'), mid: mix('mid'),
    near: mix('near'), pine: mix('pine'), pillar: mix('pillar'), rock: mix('rock'), zoneT: t,
  };
  const s = sc.clear ? smooth(clamp((height - (MOUNTAIN.summit - 1500)) / 1300, 0, 1)) : 0;
  pal.skyTop = mixColor(pal.skyTop, SUMMIT_SKY.skyTop, s);
  pal.skyBottom = mixColor(pal.skyBottom, SUMMIT_SKY.skyBottom, s);
  pal.summitT = s;
  return pal;
}

export class Scenery {
  constructor(mountain, scenario = buildScenario('alpine', 'spring', 'clear')) {
    this.m = mountain;
    this.sc = scenario;
    this.zones = scenario.zones;
    this.flash = 0; this.nextBolt = 6 + Math.random() * 6; this.thunder = false;
    this.stars = [];
    for (let i = 0; i < 70; i++) this.stars.push({ x: Math.random() * WORLD_W, y: Math.random() * 700, r: 0.6 + Math.random() * 1.4, p: Math.random() * 6 });
    const R = makeRng(mountain.seed + 7);
    // distant mountain ridges (far, middle, near)
    this.ridges = [
      { f: 0.06, base: 400, amp: 250, pts: this.ridge(R, 8, 250), snow: 0.45, col: 'far' },
      { f: 0.13, base: 560, amp: 200, pts: this.ridge(R, 11, 200), snow: 0.62, col: 'mid' },
      { f: 0.22, base: 740, amp: 150, pts: this.ridge(R, 14, 150), snow: 2, col: 'near', trees: true },
    ];
    // clouds live on a slow parallax layer
    this.paintArt();
    this.clouds = [];
    for (let i = 0; i < 26; i++) {
      this.clouds.push({ x: R.range(-200, 700), ly: R.range(-1800, 500), s: R.range(0.55, 1.2), v: R.range(5, 16), spr: R.int(0, 2), a: R.range(0.75, 1) });
    }
    // midground rock pillars topped with pines
    this.pillars = [];
    for (let ly = 400; ly > -MOUNTAIN.summit * 0.55 - 900; ly -= R.range(320, 480)) {
      const left = R.chance(0.5);
      this.pillars.push({ ly, x: left ? R.range(-40, 110) : R.range(430, 580), w: R.range(80, 140), trees: R.int(2, 5), seed: R.int(0, 1e6) });
    }
    this.platSprites = new Map();
    this.ambient = [];
    for (let i = 0; i < 46; i++) this.ambient.push({ x: R.range(0, WORLD_W), y: R.range(0, 1300), z: R.range(0.4, 1.4), p: R.range(0, TAU) });
    this.fg = [];
    for (let y = 300; y > -MOUNTAIN.summit * 1.3 - 600; y -= R.range(500, 900)) this.fg.push({ y, side: R.chance(0.5) ? -1 : 1, s: R.range(0.8, 1.2), seed: R.int(0, 1e5) });
  }

  ridge(R, n, amp) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const x = -40 + (i / n) * (WORLD_W + 80);
      const peak = i % 2 === 0 ? R.range(0.55, 1) : R.range(0.15, 0.45);
      pts.push([x, -peak * amp]);
    }
    // add small bumps between
    const out = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      out.push([x0, y0]);
      for (let k = 1; k < 4; k++) {
        const u = k / 4;
        out.push([x0 + (x1 - x0) * u, y0 + (y1 - y0) * u + R.range(-12, 12)]);
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  // paint the reusable pictures at the current sharpness (again when it changes)
  paintArt() {
    this.res = artRes;
    this.cloudSprites = [0, 1, 2].map((i) => this.cloudSprite(makeRng(99 + i), 220 + i * 50, 90 + i * 14));
    this.wallTex = this.rockTexture();
    this.wallPat = null;
    if (this.platSprites) this.platSprites.clear();
  }
  checkArt() { if (this.res !== artRes) this.paintArt(); }

  cloudSprite(R, w, h) {
    const c = makeCanvas(w * artRes, h * artRes), g = c.getContext('2d');
    g.scale(artRes, artRes);
    c.worldW = w; c.worldH = h;
    const blobs = [];
    for (let i = 0; i < 9; i++) blobs.push([R.range(w * 0.18, w * 0.82), R.range(h * 0.42, h * 0.7), R.range(h * 0.2, h * 0.36)]);
    blobs.push([w * 0.5, h * 0.4, h * 0.34]);
    // soft ink outline, then the shadow side
    g.fillStyle = 'rgba(110,125,165,0.55)';
    for (const [x, y, r] of blobs) { g.beginPath(); g.arc(x, y + 1, r * 0.94 + 2.6, 0, TAU); g.fill(); }
    g.fillStyle = 'rgba(160,170,200,0.55)';
    for (const [x, y, r] of blobs) { g.beginPath(); g.arc(x, y + 5, r, 0, TAU); g.fill(); }
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.7, '#f4f1f6'); grad.addColorStop(1, '#d9dbe8');
    g.fillStyle = grad;
    for (const [x, y, r] of blobs) { g.beginPath(); g.arc(x, y, r * 0.94, 0, TAU); g.fill(); }
    g.globalCompositeOperation = 'destination-in';
    const fade = g.createLinearGradient(0, h * 0.6, 0, h);
    fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = fade; g.fillRect(0, 0, w, h);
    return c;
  }

  rockTexture() {
    const s = 128, c = makeCanvas(s * artRes, s * artRes), g = c.getContext('2d');
    g.scale(artRes, artRes);
    const R = makeRng(5);
    g.fillStyle = '#7d6552'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 26; i++) {
      const x = R.range(0, s), y = R.range(0, s), r = R.range(10, 26);
      g.fillStyle = R.chance(0.5) ? 'rgba(255,235,210,0.10)' : 'rgba(40,25,15,0.14)';
      g.beginPath();
      for (let k = 0; k < 6; k++) { const a = k / 6 * TAU + R.range(-0.3, 0.3); const rr = r * R.range(0.7, 1.1); const px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr * 0.7; k ? g.lineTo(px, py) : g.moveTo(px, py); }
      g.closePath(); g.fill();
    }
    g.strokeStyle = 'rgba(40,25,15,0.35)'; g.lineWidth = 1.2;
    for (let i = 0; i < 9; i++) {
      let x = R.range(0, s), y = R.range(0, s);
      g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 4; k++) { x += R.range(-10, 10); y += R.range(6, 16); g.lineTo(x, y); }
      g.stroke();
    }
    return c;
  }

  // ---------------- background ----------------
  drawBackground(ctx, cam, viewH, time) {
    const A = -cam.y;                     // how high the top of the screen is
    const height = Math.max(0, A - viewH * 0.5);
    const pal = paletteAt(height, this.sc);
    this.pal = pal;
    // sky
    const sky = ctx.createLinearGradient(0, 0, 0, viewH);
    sky.addColorStop(0, pal.skyTop); sky.addColorStop(0.75, pal.skyBottom); sky.addColorStop(1, pal.skyBottom);
    ctx.fillStyle = sky; ctx.fillRect(0, 0, WORLD_W, viewH);
    // sun and soft glow
    const sx = 418, sy = 150 + pal.summitT * 120;
    const dim = this.sc.night ? 0.35 : this.sc.rain ? 0.3 : 1;
    ctx.globalAlpha = dim;
    const glow = ctx.createRadialGradient(sx, sy, 10, sx, sy, 330);
    glow.addColorStop(0, 'rgba(255,248,214,0.95)'); glow.addColorStop(0.12, 'rgba(255,236,170,0.55)');
    glow.addColorStop(0.45, 'rgba(255,214,150,0.16)'); glow.addColorStop(1, 'rgba(255,214,150,0)');
    ctx.fillStyle = glow; ctx.fillRect(sx - 330, sy - 330, 660, 660);   // only where the glow is
    ctx.fillStyle = '#fffbea'; ctx.beginPath(); ctx.arc(sx, sy, 34, 0, TAU); ctx.fill();
    if (this.sc.night) {
      // moon with craters, and twinkling stars
      ctx.fillStyle = '#e8ecf8'; ctx.beginPath(); ctx.arc(sx, sy, 34, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(160,170,200,0.5)';
      for (const [dx, dy, r] of [[-10, -8, 7], [9, 6, 5], [-4, 12, 4], [12, -12, 3]]) { ctx.beginPath(); ctx.arc(sx + dx, sy + dy, r, 0, TAU); ctx.fill(); }
      for (const st of this.stars) {
        ctx.fillStyle = `rgba(255,255,255,${0.4 + 0.5 * Math.abs(Math.sin(time * 1.5 + st.p))})`;
        ctx.beginPath(); ctx.arc(st.x, st.y, st.r, 0, TAU); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    // light rays
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = this.sc.rain || this.sc.night ? 0 : 1;
    for (let i = 0; i < 5; i++) {
      const a = 2.0 + i * 0.22 + Math.sin(time * 0.15 + i) * 0.03;
      ctx.fillStyle = `rgba(255,236,190,${0.035 + (i % 2) * 0.02})`;
      ctx.beginPath(); ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(a) * 1400, sy + Math.sin(a) * 1400);
      ctx.lineTo(sx + Math.cos(a + 0.07) * 1400, sy + Math.sin(a + 0.07) * 1400);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();

    // high clouds (behind mountains)
    this.drawClouds(ctx, cam, viewH, time, 0.16, 0, 0.55);

    // distant ridges sink as we climb
    for (const r of this.ridges) {
      const base = r.base + (A - 820) * r.f + (viewH - 960) * 0.6;
      if (base - r.amp > viewH) continue;
      const col = mixColor(pal[r.col], pal.skyBottom, r.col === 'far' ? 0.35 : r.col === 'mid' ? 0.2 : 0.05);
      ctx.beginPath();
      ctx.moveTo(r.pts[0][0], base + r.pts[0][1]);
      for (const [x, y] of r.pts) ctx.lineTo(x, base + y);
      ctx.lineTo(WORLD_W + 40, viewH + 10); ctx.lineTo(-40, viewH + 10); ctx.closePath();
      const g = ctx.createLinearGradient(0, base - r.amp, 0, base + 300);
      g.addColorStop(0, mixColor(col, '#ffffff', 0.12)); g.addColorStop(1, mixColor(col, pal.skyBottom, 0.35));
      ctx.fillStyle = g; ctx.fill();
      // sunlit side strokes
      ctx.save(); ctx.clip();
      if (r.snow < 1) {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        const line = base - r.amp * r.snow;
        ctx.moveTo(-40, line - 400);
        ctx.lineTo(WORLD_W + 40, line - 400);
        for (let x = WORLD_W + 40; x >= -40; x -= 16) ctx.lineTo(x, line + (hash(x * 7 + r.base) - 0.5) * 22);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = 'rgba(30,40,70,0.10)';
      for (let i = 1; i < r.pts.length - 1; i++) {
        const [x, y] = r.pts[i];
        if (y < r.pts[i - 1][1] && y < r.pts[i + 1][1]) {
          ctx.beginPath(); ctx.moveTo(x, base + y); ctx.lineTo(x - 70, base + 260); ctx.lineTo(x + 6, base + 260); ctx.closePath(); ctx.fill();
        }
      }
      if (r.trees) {
        ctx.fillStyle = mixColor(pal.pine, pal.skyBottom, 0.25);
        for (let i = 0; i < r.pts.length; i++) {
          const [x, y] = r.pts[i];
          for (let k = 0; k < 3; k++) {
            const tx = x + (hash(i * 5 + k) - 0.5) * 30, ty = base + y + 16 + hash(i * 9 + k) * 30, th = 16 + hash(i + k * 3) * 16;
            drawFlora(ctx, this.sc.flora, tx, ty, th);
          }
        }
      }
      ctx.restore();
      // storybook ink line along the ridge top
      ctx.save();
      ctx.strokeStyle = mixColor(col, '#1c2440', r.col === 'far' ? 0.35 : 0.55);
      ctx.globalAlpha = r.col === 'far' ? 0.55 : 0.8;
      ctx.lineWidth = r.col === 'far' ? 2 : 3; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(r.pts[0][0], base + r.pts[0][1]);
      for (const [x, y] of r.pts) ctx.lineTo(x, base + y);
      ctx.stroke(); ctx.restore();
    }

    // sea of clouds rising into view near the top
    const seaTop = 1450 - A * 0.2 + (viewH - 960);
    if (seaTop < viewH + 40) {
      const g = ctx.createLinearGradient(0, seaTop - 40, 0, seaTop + 260);
      g.addColorStop(0, 'rgba(255,250,246,0.97)'); g.addColorStop(1, mixColor('#ffe9dc', pal.skyBottom, 0.4));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.moveTo(-20, viewH + 20);
      for (let x = -20; x <= WORLD_W + 40; x += 30) {
        const bump = Math.sin(x * 0.03 + time * 0.12) * 10 + Math.sin(x * 0.011 + 1) * 16;
        ctx.lineTo(x, seaTop + bump);
      }
      ctx.lineTo(WORLD_W + 40, viewH + 20); ctx.closePath(); ctx.fill();
      // puffy tops
      for (let i = 0; i < 12; i++) {
        const x = -30 + i * 52 + Math.sin(time * 0.1 + i) * 6;
        const r = 34 + hash(i * 13) * 30;
        const y = seaTop + 18 + Math.sin(x * 0.03 + time * 0.12) * 10;
        ctx.fillStyle = 'rgba(210,205,225,0.5)'; ctx.beginPath(); ctx.arc(x, y + 6, r, 0, TAU); ctx.fill();
        ctx.fillStyle = 'rgba(255,252,248,0.96)'; ctx.beginPath(); ctx.arc(x, y, r * 0.92, 0, TAU); ctx.fill();
      }
    }

    // lower clouds in front of the ridges
    this.drawClouds(ctx, cam, viewH, time, 0.3, 1, 0.9);

    // midground pillars with pines
    this.drawPillars(ctx, cam, viewH, pal);
  }

  drawClouds(ctx, cam, viewH, time, f, layer, alpha) {
    ctx.save();
    for (let i = layer; i < this.clouds.length; i += 2) {
      const c = this.clouds[i];
      const spr = this.cloudSprites[c.spr];
      let sy = c.ly - cam.y * f;
      const span = 2600;
      sy = ((sy % span) + span) % span - 600;
      if (sy > viewH + 50 || sy < -200) continue;
      let x = ((c.x + time * c.v) % 900 + 900) % 900 - 260;
      ctx.globalAlpha = c.a * alpha;
      ctx.drawImage(spr, x, sy, spr.worldW * c.s, spr.worldH * c.s);
    }
    ctx.restore();
  }

  drawPillars(ctx, cam, viewH, pal) {
    const f = 0.55;
    const lit = mixColor(pal.pillar, '#fff1d6', 0.08);
    const haze = mixColor(pal.pillar, pal.skyBottom, 0.55);
    const pine = mixColor(pal.pine, pal.skyBottom, 0.3);
    for (const p of this.pillars) {
      const top = p.ly - cam.y * f;
      if (top > viewH + 20 || top < -1100) continue;
      const R = makeRng(p.seed);
      const H = 1000, n = 12;
      const L = [], Rt = [];
      for (let k = 0; k <= n; k++) {
        const u = k / n, spread = 0.18 + 0.82 * Math.pow(u, 0.55);
        const y = top + u * H + (k ? R.range(-10, 10) : 0);
        L.push([p.x - p.w * spread + R.range(-16, 16) * (k ? 1 : 0), y]);
        Rt.push([p.x + p.w * spread + R.range(-16, 16) * (k ? 1 : 0), y]);
      }
      ctx.beginPath();
      ctx.moveTo(L[0][0], L[0][1]);
      ctx.lineTo(p.x + R.range(-10, 10), top - 14);
      ctx.lineTo(Rt[0][0], Rt[0][1]);
      for (const q of Rt) ctx.lineTo(q[0], q[1]);
      for (let k = L.length - 1; k >= 0; k--) ctx.lineTo(L[k][0], L[k][1]);
      ctx.closePath();
      const g = ctx.createLinearGradient(0, top, 0, top + H * 0.8);
      g.addColorStop(0, lit); g.addColorStop(1, haze);
      ctx.fillStyle = g; ctx.fill();
      ctx.strokeStyle = mixColor(lit, '#1c2440', 0.45); ctx.globalAlpha = 0.55; ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.stroke(); ctx.globalAlpha = 1;
      ctx.save(); ctx.clip();
      // shadowed left half and a few rock bands
      const sg = ctx.createLinearGradient(p.x - p.w, 0, p.x + p.w * 0.3, 0);
      sg.addColorStop(0, 'rgba(40,40,70,0.28)'); sg.addColorStop(1, 'rgba(40,40,70,0)');
      ctx.fillStyle = sg; ctx.fillRect(p.x - p.w * 1.2, top - 20, p.w * 1.6, H);
      ctx.strokeStyle = 'rgba(50,45,70,0.12)'; ctx.lineWidth = 3;
      for (let k = 0; k < 5; k++) {
        const yy = top + 50 + k * 90 + R.range(-15, 15);
        ctx.beginPath(); ctx.moveTo(p.x - p.w, yy); ctx.quadraticCurveTo(p.x, yy + R.range(-25, 25), p.x + p.w, yy + R.range(-15, 15)); ctx.stroke();
      }
      ctx.restore();
      // pines on top
      ctx.fillStyle = pine;
      for (let k = 0; k < p.trees; k++) {
        const tx = p.x + R.range(-0.25, 0.25) * p.w, th = R.range(30, 56);
        const ty = top + 18 + R.range(0, 26);
        drawFlora(ctx, this.sc.flora, tx, ty, th);
      }
    }
  }

  // ---------------- cliff walls on both sides ----------------
  drawWalls(ctx, cam, viewH, height) {
    const pal = this.pal;
    const t = pal ? pal.zoneT : 0;
    for (const side of [0, 1]) {
      ctx.beginPath();
      const step = 22;
      const y0 = Math.floor(cam.y / step) * step - step;
      const edge = (wy) => WALL + (hash(Math.floor(wy / step) * 3 + side * 991) - 0.5) * 12 + Math.sin(wy * 0.004 + side * 2) * 6;
      if (side === 0) {
        ctx.moveTo(-5, y0);
        for (let wy = y0; wy <= cam.y + viewH + step; wy += step) ctx.lineTo(edge(wy), wy);
        ctx.lineTo(-5, cam.y + viewH + step);
      } else {
        ctx.moveTo(WORLD_W + 5, y0);
        for (let wy = y0; wy <= cam.y + viewH + step; wy += step) ctx.lineTo(WORLD_W - edge(wy), wy);
        ctx.lineTo(WORLD_W + 5, cam.y + viewH + step);
      }
      ctx.closePath();
      if (!this.wallPat) {
        this.wallPat = ctx.createPattern(this.wallTex, 'repeat');
        if (this.wallPat.setTransform && window.DOMMatrix) this.wallPat.setTransform(new DOMMatrix().scale(1 / this.res));
      }
      ctx.fillStyle = this.wallPat; ctx.fill();
      const g = ctx.createLinearGradient(side ? WORLD_W - 40 : 0, 0, side ? WORLD_W : 40, 0);
      if (side) { g.addColorStop(0, 'rgba(255,220,170,0.25)'); g.addColorStop(1, 'rgba(30,20,20,0.35)'); }
      else { g.addColorStop(0, 'rgba(20,15,20,0.55)'); g.addColorStop(1, 'rgba(20,15,20,0.15)'); }
      ctx.fillStyle = g; ctx.fill();
      if (pal) { ctx.globalAlpha = 0.42; ctx.fillStyle = pal.rock; ctx.fill(); ctx.globalAlpha = 1; }
      if (this.sc.night) { ctx.fillStyle = 'rgba(15,20,50,0.35)'; ctx.fill(); }
      ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(40,25,18,0.6)'; ctx.stroke();
      // bushes and grass tufts clinging to the cliff
      for (let wy = Math.floor(cam.y / 90) * 90; wy < cam.y + viewH + 90; wy += 90) {
        const hsh = hash(wy * 0.37 + side * 77);
        if (hsh > 0.55) continue;
        const x = side ? WORLD_W - edge(wy) + 2 : edge(wy) - 2;
        const s = side ? -1 : 1;
        const green = this.sc.seasonId === 'winter' ? '#eef4ff' : mixColor(this.zones[0].grass, this.zones[1].grass, t);
        ctx.fillStyle = mixColor(green, '#2e4a24', 0.35);
        ctx.beginPath(); ctx.ellipse(x + s * 6, wy, 13, 8, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = green;
        ctx.beginPath(); ctx.ellipse(x + s * 8, wy - 3, 10, 6, 0, 0, TAU); ctx.fill();
        if (hsh < 0.15 && t < 0.5) { ctx.fillStyle = '#ffd84a'; ctx.beginPath(); ctx.arc(x + s * 12, wy - 6, 2.2, 0, TAU); ctx.fill(); }
      }
    }
  }

  // ---------------- platforms ----------------
  platformSprite(p) {
    const key = p.id, M = this.platSprites;
    let spr = M.get(key);
    if (spr) { M.delete(key); M.set(key, spr); return spr; }   // most recently used goes last
    spr = this.paintPlatform(p);
    M.set(key, spr);
    // keep memory low on phones: forget the ledges that were used longest ago
    while (M.size > 70) M.delete(M.keys().next().value);
    return spr;
  }

  paintPlatform(p) {
    const R = makeRng(p.id * 7919 + 13);
    const Z = this.zones[p.zone];
    const height = -p.y;
    const snowy = Z.snowy || (this.sc.placeId === 'alpine' && height > SNOW_FROM);
    const pad = 16;
    const isBig = p.kind === 'ground' || p.kind === 'camp' || p.kind === 'summit';
    const depth = p.kind === 'ground' ? 170 : p.kind === 'camp' ? 60 : p.kind === 'summit' ? 110 : clamp(p.w * 0.36, 30, 56);
    const W = p.w + pad * 2, H = depth + 60;
    const c = makeCanvas(W * artRes, H * artRes), g = c.getContext('2d');
    g.scale(artRes, artRes);
    g.translate(pad, 22);
    const w = p.w;

    // soft drop shadow beneath the rock
    if (!isBig) {
      const sg = g.createRadialGradient(w / 2, depth + 6, 2, w / 2, depth + 6, w * 0.6);
      sg.addColorStop(0, 'rgba(20,20,40,0.12)'); sg.addColorStop(1, 'rgba(20,20,40,0)');
      g.fillStyle = sg; g.beginPath(); g.ellipse(w / 2, depth + 2, w * 0.5, 10, 0, 0, TAU); g.fill();
    }

    let rock = Z.rock, rockDark = Z.rockDark, rockLight = Z.rockLight;
    if (p.kind === 'crumble') { rock = '#c4a27a'; rockDark = '#7a5a3e'; rockLight = '#e6cba4'; }
    if (p.kind === 'moving') { rock = mixColor(Z.rock, '#8a96a8', 0.45); rockDark = mixColor(Z.rockDark, '#3a4356', 0.4); }

    // rock body: flat top, rugged tapered underside
    const body = [];
    body.push([-2, 2]);
    const n = Math.max(4, Math.round(w / 22));
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const taper = isBig && p.kind !== 'summit' ? 1 : Math.sin(Math.PI * (0.08 + u * 0.84));
      const yy = p.kind === 'ground' ? depth : depth * (0.45 + 0.55 * taper) + R.range(-5, 5);
      body.push([u * w + (i === 0 ? 4 : i === n ? -4 : R.range(-6, 6)), yy]);
    }
    body.push([w + 2, 2]);
    g.beginPath(); g.moveTo(body[0][0], body[0][1]);
    for (const [x, y] of body) g.lineTo(x, y);
    g.closePath();
    const rg = g.createLinearGradient(0, 0, 0, depth);
    rg.addColorStop(0, rockLight); rg.addColorStop(0.35, rock); rg.addColorStop(1, rockDark);
    g.fillStyle = rg; g.fill();
    g.lineWidth = 3.2; g.lineJoin = 'round'; g.strokeStyle = '#3a2316'; g.stroke();
    g.save(); g.clip();
    // facets
    for (let i = 0; i < w / 18 + 2; i++) {
      const x = R.range(0, w), y = R.range(6, depth), s = R.range(8, 22);
      g.fillStyle = R.chance(0.5) ? 'rgba(255,240,220,0.13)' : 'rgba(40,25,15,0.16)';
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + s, y + R.range(-4, 6)); g.lineTo(x + s * 0.6, y + s * 0.8); g.lineTo(x - s * 0.3, y + s * 0.5); g.closePath(); g.fill();
    }
    // sunlit right side
    const sg2 = g.createLinearGradient(w * 0.6, 0, w, 0);
    sg2.addColorStop(0, 'rgba(255,225,170,0)'); sg2.addColorStop(1, 'rgba(255,225,170,0.3)');
    g.fillStyle = sg2; g.fillRect(0, 0, w, depth + 10);
    // cracks on crumbling rock
    if (p.kind === 'crumble') {
      g.strokeStyle = 'rgba(60,35,20,0.85)'; g.lineWidth = 1.6;
      for (let k = 0; k < 3; k++) {
        let x = w * (0.2 + k * 0.3) + R.range(-8, 8), y = 2;
        g.beginPath(); g.moveTo(x, y);
        for (let j = 0; j < 4; j++) { x += R.range(-8, 8); y += depth / 4; g.lineTo(x, y); }
        g.stroke();
      }
    }
    if (p.kind === 'moving') {
      g.fillStyle = 'rgba(255,255,255,0.55)';
      const cy = depth * 0.45;
      for (const s of [-1, 1]) {
        const cx = w / 2 + s * w * 0.28;
        g.beginPath(); g.moveTo(cx + s * 9, cy); g.lineTo(cx - s * 3, cy - 7); g.lineTo(cx - s * 3, cy + 7); g.closePath(); g.fill();
      }
    }
    if (p.kind === 'ground') {
      for (let i = 0; i < 14; i++) {
        const x = R.range(10, w - 10), y = R.range(40, depth - 10), r = R.range(8, 20);
        g.fillStyle = 'rgba(60,40,28,0.35)'; g.beginPath(); g.ellipse(x, y + 3, r, r * 0.7, 0, 0, TAU); g.fill();
        g.fillStyle = mixColor(Z.rockLight, Z.rock, 0.5); g.beginPath(); g.ellipse(x, y, r, r * 0.65, 0, 0, TAU); g.fill();
      }
    }
    g.restore();

    // top surface: grass, moss, dry grass or snow
    let top = Z.grass, topDark = Z.grassDark, tip = Z.grassTip;
    if (p.kind === 'crumble') { top = '#c9b169'; topDark = '#8f7a3e'; tip = '#e8d48e'; }
    if (snowy) { top = '#f4f8ff'; topDark = '#b9c9e6'; tip = '#ffffff'; }
    g.beginPath();
    g.moveTo(-5, 1);
    g.quadraticCurveTo(-6, -3, -1, -3);
    g.lineTo(w + 1, -3);
    g.quadraticCurveTo(w + 6, -3, w + 5, 1);
    // soft scalloped drips of grass (or snow) hanging over the rock
    const bumps = Math.max(3, Math.round((w + 10) / 16)), bw = (w + 10) / bumps;
    for (let i = 0; i < bumps; i++) {
      const x1 = w + 5 - (i + 1) * bw, xm = w + 5 - (i + 0.5) * bw;
      g.quadraticCurveTo(xm, (snowy ? 15 : 13) + R.range(-2, 3), x1, 3 + R.range(0, 2));
    }
    g.closePath();
    const tg = g.createLinearGradient(0, -4, 0, 12);
    tg.addColorStop(0, tip); tg.addColorStop(0.4, top); tg.addColorStop(1, topDark);
    g.fillStyle = tg; g.fill();
    g.strokeStyle = snowy ? '#5a6a8a' : '#2f4a1e'; g.lineWidth = 2.2; g.lineJoin = 'round'; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 1.4; g.lineCap = 'round';
    g.beginPath(); g.moveTo(4, -0.5); g.lineTo(w * 0.45, -0.5); g.stroke();
    if (snowy) {
      // icicles
      g.fillStyle = 'rgba(220,240,255,0.9)';
      for (let x = 6; x < w - 6; x += R.range(10, 22)) { const l = R.range(5, 14); g.beginPath(); g.moveTo(x - 2.5, 9); g.lineTo(x + 2.5, 9); g.lineTo(x, 9 + l); g.closePath(); g.fill(); }
    } else {
      // grass blades
      const blades = Math.round(w / (p.kind === 'crumble' ? 9 : 5));
      for (let i = 0; i < blades; i++) {
        const x = R.range(-3, w + 3), hgt = R.range(4, 11) * (p.zone ? 0.75 : 1);
        g.strokeStyle = R.chance(0.5) ? tip : top; g.lineWidth = 1.6; g.lineCap = 'round';
        g.beginPath(); g.moveTo(x, 2); g.quadraticCurveTo(x + R.range(-2, 2), -hgt * 0.5, x + R.range(-3, 3), -hgt); g.stroke();
      }
      // flowers / pebbles
      if (p.kind !== 'crumble') {
        const count = Math.round(w / (p.zone ? 70 : 40));
        for (let i = 0; i < count; i++) {
          const x = R.range(6, w - 6);
          if (p.zone === 0 || Z.blossom) {
            const col = R.pick(Z.flowers);
            g.fillStyle = col;
            for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; g.beginPath(); g.arc(x + Math.cos(a) * 2.2, -4 + Math.sin(a) * 2.2, 1.7, 0, TAU); g.fill(); }
            g.fillStyle = '#ffb02e'; g.beginPath(); g.arc(x, -4, 1.3, 0, TAU); g.fill();
          } else {
            g.fillStyle = '#9b8e82'; g.beginPath(); g.ellipse(x, 0, 3.5, 2.4, 0, 0, TAU); g.fill();
            g.fillStyle = 'rgba(255,255,255,0.45)'; g.beginPath(); g.ellipse(x - 1, -0.8, 1.5, 0.9, 0, 0, TAU); g.fill();
          }
        }
      }
    }
    // a little bush or tree on wide platforms
    if ((p.kind === 'grass' && w > 140 && R.chance(0.45)) || p.kind === 'camp') {
      const x = p.kind === 'camp' ? (p.cp % 2 ? 90 : w - 90) : R.chance(0.5) ? 14 : w - 14;
      this.paintShrub(g, x, 2, R, Z, snowy, p.kind === 'camp');
    }
    return { canvas: c, ox: -pad, oy: -22, w: W, h: H };
  }

  paintShrub(g, x, y, R, Z, snowy, tree) {
    if (tree && this.sc.flora !== 'pine') {
      g.save(); g.fillStyle = Z.pine; drawFlora(g, this.sc.flora, x, y, 70, snowy); g.restore();
      return;
    }
    if (tree) {
      // a pine tree
      g.fillStyle = '#5a3d27'; g.fillRect(x - 3, y - 18, 6, 18);
      for (let j = 0; j < 4; j++) {
        const w = 26 - j * 5, yy = y - 14 - j * 13;
        g.fillStyle = j % 2 ? Z.pine : mixColor(Z.pine, '#000000', 0.15);
        g.beginPath(); g.moveTo(x, yy - 22); g.lineTo(x - w, yy); g.lineTo(x + w, yy); g.closePath(); g.fill();
        if (snowy) { g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(x, yy - 22); g.lineTo(x - w * 0.4, yy - 12); g.lineTo(x + w * 0.4, yy - 12); g.closePath(); g.fill(); }
      }
      return;
    }
    const dark = mixColor(Z.grassDark, '#1d3a18', 0.4);
    g.fillStyle = dark;
    g.beginPath(); g.arc(x - 6, y - 5, 8, 0, TAU); g.arc(x + 6, y - 5, 8, 0, TAU); g.arc(x, y - 11, 9, 0, TAU); g.fill();
    g.fillStyle = snowy ? '#eef4ff' : Z.grass;
    g.beginPath(); g.arc(x - 4, y - 8, 5.5, 0, TAU); g.arc(x + 3, y - 12, 5.5, 0, TAU); g.fill();
    if (!snowy && (Z.blossom || Z.from === 0)) { const berry = Z.blossom ? '#ff9ccc' : '#e24a3a'; g.fillStyle = berry; for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(x + R.range(-8, 8), y - R.range(3, 14), 1.8, 0, TAU); g.fill(); } }
  }

  drawPlatforms(ctx, cam, viewH, time) {
    for (const p of this.m.platforms) {
      if (p.y < cam.y - 60 || p.y > cam.y + viewH + 200) continue;
      if (p.state === 'gone') {
        // ghost outline shows where it will come back
        ctx.save(); ctx.setLineDash([5, 6]); ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 2;
        ctx.strokeRect(p.x, p.y, p.w, 10); ctx.restore();
        continue;
      }
      const s = this.platformSprite(p);
      let ox = 0, oy = 0, a = 1;
      if (p.state === 'shaking') { ox = Math.sin(time * 70) * 2; oy = Math.sin(time * 53) * 1; }
      if (p.respawn > 0) a = 1 - p.respawn / 0.4;
      if (a < 1) ctx.globalAlpha = a;
      ctx.drawImage(s.canvas, p.x + s.ox + ox, p.y + s.oy + oy, s.w, s.h);
      if (a < 1) ctx.globalAlpha = 1;
    }
  }

  // ---------------- checkpoint flags & summit ----------------
  drawFlags(ctx, cam, viewH, time, color) {
    for (const cp of this.m.checkpoints) {
      if (cp.y < cam.y - 60 || cp.y > cam.y + viewH + 140) continue;
      this.flag(ctx, cp.flagX, cp.y, time, cp.reached ? color : '#d8d2c4', 70, cp.reached ? cp.raise : 0.4);
      // stone cairn
      ctx.fillStyle = '#8f8376';
      const bx = cp.flagX + (cp.flagX < 270 ? 22 : -22);
      for (const [dx, dy, r] of [[0, -6, 8], [-7, -6, 6], [7, -6, 6], [0, -16, 6], [0, -24, 4.5]]) {
        ctx.beginPath(); ctx.ellipse(bx + dx, cp.y + dy, r, r * 0.75, 0, 0, TAU); ctx.fill();
        ctx.strokeStyle = 'rgba(40,30,25,0.6)'; ctx.lineWidth = 1.2; ctx.stroke();
      }
    }
    const sy = this.m.summitY;
    if (sy > cam.y - 300 && sy < cam.y + viewH + 100) {
      // golden glow behind the summit
      const g = ctx.createRadialGradient(270, sy - 40, 10, 270, sy - 40, 260);
      g.addColorStop(0, 'rgba(255,220,120,0.55)'); g.addColorStop(1, 'rgba(255,220,120,0)');
      ctx.fillStyle = g; ctx.fillRect(0, sy - 300, WORLD_W, 520);
      this.flag(ctx, 270, sy, time, '#ffc531', 120, 1, true);
    }
  }

  flag(ctx, x, y, time, color, h, raise, big) {
    ctx.save();
    ctx.strokeStyle = '#4b3526'; ctx.lineWidth = big ? 5 : 3.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - h); ctx.stroke();
    ctx.fillStyle = '#ffd87a'; ctx.beginPath(); ctx.arc(x, y - h - 2, big ? 5 : 3.5, 0, TAU); ctx.fill();
    const top = y - h + 4 + (1 - raise) * (h * 0.55);
    const fw = big ? 70 : 42, fh = big ? 40 : 26;
    ctx.beginPath(); ctx.moveTo(x, top);
    for (let i = 0; i <= 8; i++) { const u = i / 8; ctx.lineTo(x + u * fw, top + Math.sin(time * 6 - u * 4) * 4 * u); }
    for (let i = 8; i >= 0; i--) { const u = i / 8; ctx.lineTo(x + u * fw, top + fh + Math.sin(time * 6 - u * 4) * 4 * u - u * 4); }
    ctx.closePath();
    ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = 'rgba(50,30,20,0.7)'; ctx.lineWidth = 1.5; ctx.stroke();
    if (big) {
      ctx.fillStyle = '#5a3412'; ctx.font = '20px "Lilita One", sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('TOP', x + fw / 2, top + fh / 2 + 7);
    }
    ctx.restore();
  }

  // ---------------- foreground & atmosphere ----------------
  drawAmbient(ctx, cam, viewH, time, height) {
    let kind = this.sc.ambient;
    if ((this.sc.placeId === 'alpine' || this.sc.placeId === 'glacier') && height > SNOW_FROM && kind !== 'rain') kind = 'snow';
    const fall = { snow: 60, rain: 900, petals: 30, leaves: 45, sand: 8 }[kind] || 10;
    const drift = { snow: 12, rain: -120, petals: 25, leaves: 35, sand: 160 }[kind] || 6;
    const count = kind === 'rain' ? this.ambient.length : Math.round(this.ambient.length * 0.75);
    for (let i = 0; i < count; i++) {
      const a = this.ambient[i];
      const span = viewH + 40;
      const y = ((a.y - cam.y * 0.15 * a.z + time * fall * a.z) % span + span) % span - 20;
      const x = ((a.x + Math.sin(time * 0.6 + a.p) * 20 + time * drift * a.z) % WORLD_W + WORLD_W) % WORLD_W;
      const wy = cam.y + y;
      if (kind === 'snow') {
        ctx.fillStyle = `rgba(255,255,255,${0.5 + 0.4 * a.z / 1.4})`;
        ctx.beginPath(); ctx.arc(x, wy, 1.2 + a.z * 1.4, 0, TAU); ctx.fill();
      } else if (kind === 'rain') {
        ctx.strokeStyle = 'rgba(200,220,255,0.45)'; ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.moveTo(x, wy); ctx.lineTo(x - 5 * a.z, wy + 22 * a.z); ctx.stroke();
      } else if (kind === 'petals' || kind === 'leaves') {
        ctx.save(); ctx.translate(x, wy); ctx.rotate(time * 2 * a.z + a.p); ctx.scale(1, Math.cos(time * 3 + a.p));
        ctx.fillStyle = kind === 'petals' ? (i % 3 ? '#ffc4dd' : '#ffffff') : ['#e2763a', '#f0b23a', '#c4482a'][i % 3];
        ctx.beginPath(); ctx.ellipse(0, 0, kind === 'petals' ? 3.5 : 5, kind === 'petals' ? 2.2 : 3, 0, 0, TAU); ctx.fill();
        ctx.restore();
      } else if (kind === 'sand') {
        ctx.fillStyle = 'rgba(240,210,160,0.55)';
        ctx.beginPath(); ctx.arc(x, wy, 0.8 + a.z, 0, TAU); ctx.fill();
      } else {
        const tw = 0.5 + 0.5 * Math.sin(time * 3 + a.p * 5);
        ctx.fillStyle = `rgba(255,246,190,${0.25 + tw * 0.45})`;
        ctx.beginPath(); ctx.arc(x, wy, 1 + a.z, 0, TAU); ctx.fill();
      }
    }
  }

  // weather over the whole screen: rain gloom and lightning, night darkness
  drawWeather(ctx, viewH, dt) {
    if (this.sc.rain) {
      ctx.fillStyle = 'rgba(40,50,70,0.16)'; ctx.fillRect(0, 0, WORLD_W, viewH);
      this.nextBolt -= dt;
      if (this.nextBolt <= 0) { this.flash = 1; this.thunder = true; this.nextBolt = 8 + Math.random() * 9; }
    }
    if (this.sc.night) { ctx.fillStyle = 'rgba(10,18,50,0.22)'; ctx.fillRect(0, 0, WORLD_W, viewH); }
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(235,240,255,${this.flash * 0.55})`; ctx.fillRect(0, 0, WORLD_W, viewH);
      this.flash = Math.max(0, this.flash - dt * 2.5);
    }
  }

  drawForeground(ctx, cam, viewH, time) {
    // out-of-focus pine branches at the very edges for depth
    const f = 1.25;
    for (const b of this.fg) {
      const sy = b.y - cam.y * f;
      const span = 3200;
      const yy = ((sy % span) + span) % span - 400;
      if (yy < -300 || yy > viewH + 300) continue;
      ctx.save();
      ctx.translate(b.side < 0 ? -18 : WORLD_W + 18, yy);
      ctx.scale(b.side * -1 * b.s, b.s);
      ctx.rotate(Math.sin(time * 0.8 + b.seed) * 0.03);
      ctx.fillStyle = 'rgba(18,38,30,0.8)';
      ctx.beginPath(); ctx.moveTo(0, -5); ctx.lineTo(78, 3); ctx.lineTo(0, 8); ctx.fill();
      for (let i = 0; i < 6; i++) {
        const x = 10 + i * 11, l = 26 - i * 3;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + l * 0.5, -l); ctx.lineTo(x + 6, 0); ctx.lineTo(x + l * 0.5, l); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
    }
  }
}

// ---------------- trees for each place ----------------
export function drawFlora(ctx, flora, x, y, h, snowy) {
  if (flora === 'cactus') {
    const w = h * 0.16;
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x - w / 2, y - h * 0.8, w, h * 0.8, w / 2) : ctx.rect(x - w / 2, y - h * 0.8, w, h * 0.8);
    ctx.roundRect ? ctx.roundRect(x - w * 1.9, y - h * 0.55, w * 0.8, h * 0.3, w / 2) : ctx.rect(x - w * 1.9, y - h * 0.55, w * 0.8, h * 0.3);
    ctx.roundRect ? ctx.roundRect(x + w * 1.1, y - h * 0.65, w * 0.8, h * 0.35, w / 2) : ctx.rect(x + w * 1.1, y - h * 0.65, w * 0.8, h * 0.35);
    ctx.rect(x - w * 1.5, y - h * 0.32, w * 1.2, w * 0.6); ctx.rect(x + w * 0.4, y - h * 0.38, w * 1.1, w * 0.6);
    ctx.fill();
  } else if (flora === 'round') {
    ctx.fillRect(x - h * 0.03, y - h * 0.5, h * 0.06, h * 0.5);
    ctx.beginPath(); ctx.arc(x, y - h * 0.62, h * 0.24, 0, TAU); ctx.arc(x - h * 0.18, y - h * 0.48, h * 0.17, 0, TAU); ctx.arc(x + h * 0.18, y - h * 0.5, h * 0.18, 0, TAU); ctx.fill();
    if (snowy) { const f = ctx.fillStyle; ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.ellipse(x, y - h * 0.8, h * 0.18, h * 0.07, 0, 0, TAU); ctx.fill(); ctx.fillStyle = f; }
  } else {
    for (let j = 0; j < 3; j++) {
      const w = h * (0.36 - j * 0.08), yy = y - j * h * 0.26;
      ctx.beginPath(); ctx.moveTo(x, yy - h * 0.5); ctx.lineTo(x - w, yy); ctx.lineTo(x + w, yy); ctx.closePath(); ctx.fill();
    }
  }
}

// ---------------- food art ----------------
const foodCache = new Map();
export function foodSprite(type, scale = 2) {
  const key = type + scale;
  if (foodCache.has(key)) return foodCache.get(key);
  const S = 48, c = makeCanvas(S * scale, S * scale), g = c.getContext('2d');
  g.scale(scale, scale); g.translate(S / 2, S / 2 + 4);
  paintFood(g, type);
  foodCache.set(key, c);
  return c;
}

function paintFood(g, type) {
  const OUT = 'rgba(50,30,20,0.85)';
  g.lineJoin = 'round'; g.lineCap = 'round';
  if (type === 'grass' || type === 'golden') {
    const gold = type === 'golden';
    const cols = gold ? ['#fff2a0', '#ffc928', '#c98a00'] : ['#c4f07a', '#6cc23a', '#2f7d22'];
    for (let i = -3; i <= 3; i++) {
      const h = 22 - Math.abs(i) * 2.6;
      g.beginPath(); g.moveTo(i * 2.6 - 2.4, 8); g.quadraticCurveTo(i * 3.6, -h * 0.4, i * 4.6, -h); g.quadraticCurveTo(i * 2.6 + 1, -h * 0.3, i * 2.6 + 2.4, 8); g.closePath();
      const gr = g.createLinearGradient(0, -h, 0, 8); gr.addColorStop(0, cols[0]); gr.addColorStop(0.5, cols[1]); gr.addColorStop(1, cols[2]);
      g.fillStyle = gr; g.fill(); g.strokeStyle = OUT; g.lineWidth = 1.1; g.stroke();
    }
    g.fillStyle = gold ? '#fff' : 'rgba(255,255,255,0.8)'; g.beginPath(); g.arc(-3, -10, 1.4, 0, TAU); g.fill();
  } else if (type === 'apple') {
    const gr = g.createRadialGradient(-4, -5, 2, 0, 0, 13);
    gr.addColorStop(0, '#ff8a7a'); gr.addColorStop(0.5, '#e02a2a'); gr.addColorStop(1, '#8e1010');
    g.beginPath(); g.moveTo(0, -7); g.bezierCurveTo(8, -13, 15, -5, 12, 4); g.bezierCurveTo(10, 11, 3, 12, 0, 10); g.bezierCurveTo(-3, 12, -10, 11, -12, 4); g.bezierCurveTo(-15, -5, -8, -13, 0, -7); g.closePath();
    g.fillStyle = gr; g.fill(); g.strokeStyle = OUT; g.lineWidth = 1.6; g.stroke();
    g.strokeStyle = '#5a3a1a'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -7); g.quadraticCurveTo(1, -12, 3, -14); g.stroke();
    g.fillStyle = '#5fb83a'; g.beginPath(); g.ellipse(7, -13, 6, 3, -0.5, 0, TAU); g.fill(); g.strokeStyle = OUT; g.lineWidth = 1; g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.ellipse(-6, -3, 2.5, 4, 0.4, 0, TAU); g.fill();
  } else if (type === 'salt') {
    g.beginPath(); g.moveTo(-12, -2); g.lineTo(0, -9); g.lineTo(12, -2); g.lineTo(12, 8); g.lineTo(0, 13); g.lineTo(-12, 8); g.closePath();
    g.fillStyle = '#ffd8e0'; g.fill(); g.strokeStyle = OUT; g.lineWidth = 1.5; g.stroke();
    g.beginPath(); g.moveTo(-12, -2); g.lineTo(0, 4); g.lineTo(12, -2); g.lineTo(0, -9); g.closePath(); g.fillStyle = '#fff4f6'; g.fill(); g.stroke();
    g.beginPath(); g.moveTo(0, 4); g.lineTo(0, 13); g.stroke();
    g.fillStyle = '#f3a9bb'; g.beginPath(); g.moveTo(0, 4); g.lineTo(12, -2); g.lineTo(12, 8); g.lineTo(0, 13); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#fff'; for (const [x, y] of [[-5, 6], [-8, 2], [4, -3]]) { g.beginPath(); g.arc(x, y, 1, 0, TAU); g.fill(); }
  } else if (type === 'carrot') {
    g.save(); g.rotate(0.5);
    g.strokeStyle = '#3f9a2c'; g.lineWidth = 3;
    for (const a of [-0.5, 0, 0.5]) { g.beginPath(); g.moveTo(0, -9); g.lineTo(Math.sin(a) * 9, -9 - Math.cos(a) * 9); g.stroke(); }
    const gr = g.createLinearGradient(-6, 0, 6, 0); gr.addColorStop(0, '#ffb04a'); gr.addColorStop(1, '#e8660e');
    g.beginPath(); g.moveTo(-6.5, -9); g.quadraticCurveTo(0, -12, 6.5, -9); g.lineTo(0.8, 16); g.lineTo(-0.8, 16); g.closePath();
    g.fillStyle = gr; g.fill(); g.strokeStyle = OUT; g.lineWidth = 1.5; g.stroke();
    g.strokeStyle = 'rgba(120,50,0,0.5)'; g.lineWidth = 1;
    for (const y of [-3, 3, 9]) { g.beginPath(); g.moveTo(-4 + y * 0.18, y); g.lineTo(-1, y + 1); g.stroke(); }
    g.restore();
  } else if (type === 'mushroom') {
    g.fillStyle = '#fff1dc'; g.beginPath(); g.moveTo(-5, 0); g.quadraticCurveTo(-6, 10, -4, 12); g.lineTo(4, 12); g.quadraticCurveTo(6, 10, 5, 0); g.closePath(); g.fill();
    g.strokeStyle = OUT; g.lineWidth = 1.5; g.stroke();
    const gr = g.createRadialGradient(-4, -10, 2, 0, -4, 16); gr.addColorStop(0, '#c48cff'); gr.addColorStop(1, '#6a2fc0');
    g.beginPath(); g.moveTo(-15, 0); g.quadraticCurveTo(-15, -16, 0, -16); g.quadraticCurveTo(15, -16, 15, 0); g.quadraticCurveTo(0, 4, -15, 0); g.closePath();
    g.fillStyle = gr; g.fill(); g.stroke();
    g.fillStyle = '#fff'; for (const [x, y, r] of [[-7, -7, 2.6], [3, -11, 2.2], [8, -4, 2], [-1, -3, 1.6]]) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
  } else if (type === 'diamond') {
    const pts = [[-12, -6], [-6, -13], [6, -13], [12, -6], [0, 13]];
    g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
    const gr = g.createLinearGradient(-12, -13, 12, 13); gr.addColorStop(0, '#e8fdff'); gr.addColorStop(0.45, '#5fd0ff'); gr.addColorStop(1, '#1f6fd0');
    g.fillStyle = gr; g.fill(); g.strokeStyle = 'rgba(20,40,90,0.9)'; g.lineWidth = 1.6; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(-12, -6); g.lineTo(12, -6); g.moveTo(-6, -13); g.lineTo(-4, -6); g.lineTo(0, 13); g.moveTo(6, -13); g.lineTo(4, -6); g.lineTo(0, 13); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-7, -10); g.lineTo(-3, -10); g.lineTo(-5, -7); g.closePath(); g.fill();
  } else if (type === 'mineral') {
    const pts = [[0, -15], [11, -6], [8, 10], [-8, 10], [-11, -6]];
    g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
    const gr = g.createLinearGradient(-10, -14, 10, 10); gr.addColorStop(0, '#fff7c2'); gr.addColorStop(0.4, '#ffcc2e'); gr.addColorStop(1, '#b37400');
    g.fillStyle = gr; g.fill(); g.strokeStyle = OUT; g.lineWidth = 1.6; g.stroke();
    g.strokeStyle = 'rgba(140,80,0,0.6)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(0, -15); g.lineTo(-3, 0); g.lineTo(-8, 10); g.moveTo(-3, 0); g.lineTo(8, 10); g.moveTo(-3, 0); g.lineTo(11, -6); g.moveTo(-3, 0); g.lineTo(-11, -6); g.stroke();
    g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-6, -6); g.lineTo(-2, -11); g.lineTo(-1, -6); g.closePath(); g.fill();
  }
}

export function drawFood(ctx, f, time) {
  if (f.taken) return;
  const spr = foodSprite(f.type, artRes);
  const bob = Math.sin(time * 3 + f.bob) * 3;
  const rare = f.type === 'golden' || f.type === 'mineral' || f.type === 'mushroom' || f.type === 'diamond';
  let s = 1;
  if (f.pop > 0) s = 1 - f.pop / 0.35;
  if (rare) {
    const pulse = 0.6 + 0.4 * Math.sin(time * 4 + f.bob);
    const col = f.type === 'mushroom' ? '190,120,255' : f.type === 'diamond' ? '120,210,255' : '255,214,80';
    const g = ctx.createRadialGradient(f.x, f.y + bob, 2, f.x, f.y + bob, 34);
    g.addColorStop(0, `rgba(${col},${0.55 * pulse})`); g.addColorStop(1, `rgba(${col},0)`);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(f.x, f.y + bob, 34, 0, TAU); ctx.fill();
    // twinkle
    const tw = (time * 1.3 + f.bob) % 1;
    if (tw < 0.3) {
      const a = Math.sin(tw / 0.3 * Math.PI);
      ctx.save(); ctx.translate(f.x + 11, f.y + bob - 13); ctx.rotate(time);
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(1.4, 0); ctx.lineTo(0, 6); ctx.lineTo(-1.4, 0); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(0, 1.4); ctx.lineTo(6, 0); ctx.lineTo(0, -1.4); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }
  ctx.drawImage(spr, f.x - 24 * s, f.y + bob - 28 * s, 48 * s, 48 * s);
}
