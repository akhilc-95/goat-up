// ============================================================
// Goat illustration, drawn in code so it stays sharp at any size.
// TEMPORARY ART: this hand-coded goat stands in until final illustrated
// sprite sheets exist. Swap drawGoat() for sprite drawing later; the
// rest of the game does not need to change.
// ============================================================
import { RANKS } from './config.js';

// Colours can be swapped for other goats (for example the black goats).
export const LIGHT = { out: '#3a281c', fur: '#f5ecdc', shade: '#d2bd9d', dark: '#b59c7a', hi: '#fffaf0', iris: '#d4932f', irisRing: '#7a4a12', ear: '#f2a9a0', cheek: 'rgba(255,140,140,0.32)' };
export const DARK = { out: '#0d0b10', fur: '#3a3644', shade: '#24212c', dark: '#1a1820', hi: '#5c5868', iris: '#ff3b2f', irisRing: '#7a0a05', ear: '#6a3a44', cheek: 'rgba(0,0,0,0)', angry: true, sheen: 'rgba(150,140,170,0.5)' };
let OUT = LIGHT.out, FUR = LIGHT.fur, FUR_SHADE = LIGHT.shade, FUR_DARK = LIGHT.dark;
let PAL = LIGHT;

function ell(ctx, x, y, rx, ry, rot = 0) {
  ctx.moveTo(x + rx * Math.cos(rot), y + rx * Math.sin(rot));
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
}

// A cloud-like fluffy ellipse: soft bumps all round (storybook fur)
function fluffy(ctx, x, y, rx, ry, n, bump) {
  const pt = (a, k) => [x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k];
  const [sx, sy] = pt(0, 1);
  ctx.moveTo(sx, sy);
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2, am = (a0 + a1) / 2;
    const k = 1 + bump / Math.min(rx, ry);
    const [cx, cy] = pt(am, k * 1.04), [ex, ey] = pt(a1, 1);
    ctx.quadraticCurveTo(cx, cy, ex, ey);
  }
  ctx.closePath();
}

// A tapered, curved horn following a cubic curve
function hornPath(ctx, pts, w0, w1, steps = 14) {
  const [p0, p1, p2, p3] = pts;
  const L = [], Rr = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    const x = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0];
    const y = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1];
    const dx = 3 * u * u * (p1[0] - p0[0]) + 6 * u * t * (p2[0] - p1[0]) + 3 * t * t * (p3[0] - p2[0]);
    const dy = 3 * u * u * (p1[1] - p0[1]) + 6 * u * t * (p2[1] - p1[1]) + 3 * t * t * (p3[1] - p2[1]);
    const len = Math.hypot(dx, dy) || 1;
    const w = (w0 + (w1 - w0) * t) / 2;
    const nx = -dy / len * w, ny = dx / len * w;
    L.push([x + nx, y + ny, x, y, nx, ny]); Rr.push([x - nx, y - ny]);
  }
  ctx.beginPath();
  ctx.moveTo(L[0][0], L[0][1]);
  for (const p of L) ctx.lineTo(p[0], p[1]);
  for (let i = Rr.length - 1; i >= 0; i--) ctx.lineTo(Rr[i][0], Rr[i][1]);
  ctx.closePath();
  return L;
}

function drawHorn(ctx, pts, w0, colors, dark, glow) {
  const L = hornPath(ctx, pts, w0, 1.4);
  const g = ctx.createLinearGradient(pts[0][0], pts[0][1], pts[3][0], pts[3][1]);
  g.addColorStop(0, dark ? colors[2] : colors[1]);
  g.addColorStop(0.45, dark ? colors[1] : colors[0]);
  g.addColorStop(1, dark ? colors[2] : colors[1]);
  if (glow) { ctx.shadowColor = glow; ctx.shadowBlur = 12; }
  ctx.fillStyle = g; ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 2.2; ctx.strokeStyle = OUT; ctx.stroke();
  // growth rings
  ctx.strokeStyle = 'rgba(58,40,28,0.45)'; ctx.lineWidth = 1;
  for (let i = 2; i < L.length - 3; i += 2) {
    const [, , x, y, nx, ny] = L[i];
    ctx.beginPath(); ctx.moveTo(x + nx * 0.9, y + ny * 0.9); ctx.lineTo(x - nx * 0.9, y - ny * 0.9); ctx.stroke();
  }
  // shine
  if (!dark) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (let i = 1; i < L.length * 0.6; i++) { const [, , x, y, nx, ny] = L[i]; i === 1 ? ctx.moveTo(x + nx * 0.4, y + ny * 0.4) : ctx.lineTo(x + nx * 0.4, y + ny * 0.4); }
    ctx.stroke();
  }
}

function leg(ctx, hx, hy, ang, knee, len, color, near) {
  // two-segment leg: thigh and shin with a hoof
  const kx = hx + Math.sin(ang) * len * 0.5, ky = hy + Math.cos(ang) * len * 0.5;
  const a2 = ang + knee;
  const fx = kx + Math.sin(a2) * len * 0.52, fy = ky + Math.cos(a2) * len * 0.52;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = OUT; ctx.lineWidth = near ? 11 : 10.5;
  ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(kx, ky); ctx.lineTo(fx, fy); ctx.stroke();
  ctx.strokeStyle = color; ctx.lineWidth = near ? 6.5 : 6;
  ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(kx, ky); ctx.lineTo(fx, fy); ctx.stroke();
  // hoof
  ctx.fillStyle = '#4a3226'; ctx.strokeStyle = OUT; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.ellipse(fx + 0.8, fy + 1, 4.8, 3.5, a2 * -0.3, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.ellipse(fx - 0.6, fy - 0.2, 1.8, 1, 0, 0, Math.PI * 2); ctx.fill();
}

// Draws a goat with its feet at (0,0), facing right. `pose` comes from Goat.anim.
export function drawGoat(ctx, goat, time, opts = {}) {
  PAL = opts.palette || LIGHT;
  OUT = PAL.out; FUR = PAL.fur; FUR_SHADE = PAL.shade; FUR_DARK = PAL.dark;
  const A = goat.anim;
  const state = opts.state || goat.state;
  const rank = RANKS[goat.rank] || RANKS.bronze;
  const hornCols = rank.horn;
  ctx.save();
  ctx.translate(goat.x, goat.y);
  const sc = opts.scale || 1.12;
  ctx.scale(sc, sc);
  if (opts.alpha !== undefined) ctx.globalAlpha = opts.alpha;
  ctx.scale(goat.face * A.sx, A.sy);

  // pose values
  let bodyRot = A.tilt, bob = 0, headRot = 0;
  let fl = [0, 0], bl = [0, 0], knee = 0.25; // front legs, back legs angles (near, far)
  const t = time;
  if (state === 'run') {
    const ph = A.run;
    bob = -Math.abs(Math.sin(ph)) * 2.6;
    fl = [Math.sin(ph) * 0.75, Math.sin(ph + 0.9) * 0.75];
    bl = [Math.sin(ph + Math.PI) * 0.7, Math.sin(ph + Math.PI + 0.9) * 0.7];
    headRot = Math.sin(ph * 2) * 0.04;
  } else if (state === 'idle') {
    bob = Math.sin(t * 2.2) * 0.7;
    headRot = Math.sin(t * 0.7) * 0.05;
    fl = [0.08, -0.06]; bl = [-0.06, 0.08];
  } else if (state === 'jump') {
    fl = [-0.9, -0.7]; bl = [0.9, 0.75]; knee = 0.9;
  } else if (state === 'fall') {
    fl = [0.5, 0.35]; bl = [-0.4, -0.25]; knee = -0.2;
    headRot = -0.08;
  } else if (state === 'hang') {
    bodyRot = -0.75; fl = [-2.3, -2.1]; bl = [Math.sin(t * 9) * 0.3, Math.sin(t * 9 + 1) * 0.3]; knee = 0.1;
    headRot = 0.3;
  } else if (state === 'climb') {
    bodyRot = -0.35; fl = [-1.6, -1.2]; bl = [0.7, 0.5]; knee = 0.6;
  }
  if (A.eat > 0) headRot += Math.sin((0.3 - A.eat) / 0.3 * Math.PI) * 0.35;
  if (A.celebrate > 0) { headRot = -0.25 + Math.sin(A.celebrate * 10) * 0.08; }

  ctx.translate(0, bob);
  // body rotates around its middle; double jump does a full flip
  ctx.translate(0, -26);
  ctx.rotate(bodyRot - A.spin * Math.PI * 2);
  ctx.translate(0, 26);

  const legLen = 21;
  // far legs (shaded)
  leg(ctx, 12, -20, fl[1], knee * -0.8, legLen, FUR_DARK, false);
  leg(ctx, -15, -21, bl[1], knee, legLen, FUR_DARK, false);

  // far horn sits behind the head
  ctx.save();
  ctx.translate(24, -49); ctx.rotate(headRot); ctx.translate(-24, 49);
  drawHorn(ctx, [[19, -55], [12, -67], [-1, -68], [-4, -58]], 7, hornCols, true);
  ctx.restore();

  // tail
  ctx.save();
  ctx.translate(-23, -32);
  ctx.rotate(-0.6 + Math.sin(t * (state === 'idle' ? 6 : 14)) * 0.25);
  ctx.beginPath(); ell(ctx, 0, -4, 4.2, 6.5); ell(ctx, -1.5, -9, 3.4, 4.2);
  ctx.lineWidth = 4.2; ctx.strokeStyle = OUT; ctx.stroke();
  ctx.fillStyle = FUR; ctx.fill();
  ctx.fillStyle = FUR_SHADE; ctx.beginPath(); ell(ctx, 1, -2, 2.4, 3.6); ctx.fill();
  ctx.restore();

  // ---- body + neck + head as one outlined silhouette ----
  const silhouette = () => {
    ctx.beginPath();
    fluffy(ctx, -2, -29, 23, 12.8, 14, 1.9);
    ctx.moveTo(10, -36);
    ctx.quadraticCurveTo(17, -50, 25, -50);
    ctx.lineTo(28, -40);
    ctx.quadraticCurveTo(22, -29, 13, -24);
    ctx.closePath();
  };
  const head = () => {
    ctx.beginPath();
    ell(ctx, 25, -47.5, 10.5, 9.2, -0.25);
    ell(ctx, 33.5, -42, 7.8, 6.3, 0.2);
  };
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4.6; ctx.strokeStyle = OUT;
  silhouette(); ctx.stroke();
  ctx.save(); ctx.translate(24, -49); ctx.rotate(headRot); ctx.translate(-24, 49); head(); ctx.stroke(); ctx.restore();

  const bodyGrad = ctx.createRadialGradient(-2, -37, 3, -2, -27, 30);
  bodyGrad.addColorStop(0, PAL.hi); bodyGrad.addColorStop(0.6, FUR); bodyGrad.addColorStop(1, FUR_SHADE);
  ctx.fillStyle = bodyGrad; silhouette(); ctx.fill();

  // belly shade and shaggy fringe
  ctx.save(); silhouette(); ctx.clip();
  ctx.fillStyle = 'rgba(150,118,84,0.28)'; ctx.beginPath(); ell(ctx, -3, -17, 26, 7); ctx.fill();
  ctx.restore();
  // soft shaggy fringe along the belly (scalloped tufts)
  const sway = state === 'run' ? Math.sin(t * 16) * 0.8 : Math.sin(t * 2) * 0.3;
  ctx.fillStyle = FUR_SHADE;
  ctx.beginPath();
  ctx.moveTo(-19, -20);
  for (let i = 0; i < 6; i++) {
    const x0 = -19 + i * 5.2;
    ctx.quadraticCurveTo(x0 + 2.6 + sway, -13.5 - (i % 2) * 1.2, x0 + 5.2, -19);
  }
  ctx.lineTo(12, -21); ctx.lineTo(-19, -21); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(58,40,28,0.55)'; ctx.lineWidth = 1.1;
  ctx.beginPath(); ctx.moveTo(-19, -20);
  for (let i = 0; i < 6; i++) { const x0 = -19 + i * 5.2; ctx.quadraticCurveTo(x0 + 2.6 + sway, -13.5 - (i % 2) * 1.2, x0 + 5.2, -19); }
  ctx.stroke();

  // fur tufts on shoulder and hip
  ctx.strokeStyle = 'rgba(170,140,105,0.55)'; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
  for (const [x, y, s2] of [[-15, -31, 1], [-11, -27, 0.8], [5, -30, 0.9], [9, -26, 0.7]]) {
    ctx.beginPath(); ctx.moveTo(x, y - 3 * s2); ctx.quadraticCurveTo(x + 3 * s2, y, x + 1 * s2, y + 3 * s2); ctx.stroke();
  }
  ctx.strokeStyle = PAL.sheen || 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(-14, -39.5); ctx.quadraticCurveTo(-2, -43.5, 9, -39.5); ctx.stroke();

  // bandana in the player's colour (black goats wear none)
  if (goat.color) {
  ctx.fillStyle = goat.color; ctx.strokeStyle = OUT; ctx.lineWidth = 2.1;
  ctx.beginPath();
  ctx.moveTo(12, -41); ctx.quadraticCurveTo(19, -36, 26, -40); ctx.lineTo(27, -35);
  ctx.quadraticCurveTo(19, -30, 11, -35.5); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(15, -34); ctx.lineTo(19, -24 + Math.sin(t * 7) * 1.2); ctx.lineTo(23, -33.5); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  for (const [dx, dy] of [[16, -37], [21, -36.5], [19, -30]]) { ctx.beginPath(); ctx.arc(dx, dy, 0.9, 0, 7); ctx.fill(); }

  }
  // near legs
  leg(ctx, 10, -20, fl[0], knee * -0.8, legLen, FUR, true);
  leg(ctx, -13, -21, bl[0], knee, legLen, FUR, true);

  // ---- head details ----
  ctx.save();
  ctx.translate(24, -49); ctx.rotate(headRot); ctx.translate(-24, 49);
  const hg = ctx.createRadialGradient(27, -50, 2, 27, -46, 15);
  hg.addColorStop(0, PAL.hi); hg.addColorStop(1, FUR);
  ctx.fillStyle = hg; head(); ctx.fill();
  // fluffy fringe between the horns
  ctx.beginPath(); fluffy(ctx, 21.5, -56, 6.2, 4.4, 7, 1.6);
  ctx.fillStyle = PAL.hi; ctx.fill(); ctx.lineWidth = 1.8; ctx.strokeStyle = OUT; ctx.stroke();
  // beard
  ctx.fillStyle = FUR_SHADE; ctx.strokeStyle = OUT; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(29, -38); ctx.quadraticCurveTo(28, -31, 30.5, -27 + Math.sin(t * 5) * 0.6);
  ctx.quadraticCurveTo(33, -32, 35, -37.5); ctx.closePath(); ctx.fill(); ctx.stroke();
  // ear
  ctx.save(); ctx.translate(18, -52); ctx.rotate(0.35 + Math.sin(t * 1.3) * 0.08 + (state === 'jump' ? -0.3 : 0));
  ctx.beginPath(); ctx.ellipse(-7, 0, 9, 3.8, 0, 0, Math.PI * 2);
  ctx.fillStyle = FUR; ctx.fill(); ctx.lineWidth = 2.2; ctx.strokeStyle = OUT; ctx.stroke();
  ctx.beginPath(); ctx.ellipse(-6.5, 0.3, 6, 1.8, 0, 0, Math.PI * 2); ctx.fillStyle = PAL.ear; ctx.fill();
  ctx.restore();
  // near horn (rank coloured)
  drawHorn(ctx, [[22, -55], [17, -70], [2, -73], [-2, -61]], 8.5, hornCols, false, opts.hornGlow);
  // cheek
  ctx.fillStyle = PAL.cheek; ctx.beginPath(); ctx.ellipse(32, -43.2, 4.8, 3.1, 0, 0, 7); ctx.fill();
  // eye
  const blink = A.blink < 0 ? 1 : 0;
  ctx.save();
  ctx.beginPath(); ctx.ellipse(28.5, -49, 4.6, 5.4, -0.1, 0, Math.PI * 2);
  ctx.fillStyle = '#fff'; ctx.fill(); ctx.lineWidth = 1.9; ctx.strokeStyle = OUT; ctx.stroke();
  ctx.clip();
  const look = state === 'fall' ? 1.2 : state === 'jump' ? -1 : 0;
  ctx.beginPath(); ctx.arc(29.6, -48.6 + look, 3.7, 0, 7); ctx.fillStyle = PAL.iris; ctx.fill();
  ctx.lineWidth = 0.8; ctx.strokeStyle = PAL.irisRing; ctx.stroke();
  ctx.fillStyle = '#1e140e'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(27.4, -49.5 + look, 4.6, 1.9, 1) : ctx.rect(27.4, -49.5 + look, 4.6, 1.9); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(28.2, -50.8 + look, 1.6, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(31, -47 + look, 0.7, 0, 7); ctx.fill();
  if (blink) { ctx.fillStyle = FUR; ctx.fillRect(22, -56, 14, 14); }
  ctx.restore();
  if (blink) { ctx.strokeStyle = OUT; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(24.4, -48.5); ctx.quadraticCurveTo(28.5, -46.5, 32.8, -49); ctx.stroke(); }
  // brow: determined when jumping, worried when falling
  ctx.strokeStyle = OUT; ctx.lineWidth = 1.8; ctx.lineCap = 'round';
  ctx.beginPath();
  if (PAL.angry) { ctx.lineWidth = 2.6; ctx.strokeStyle = '#000'; ctx.moveTo(24, -57.5); ctx.lineTo(32.5, -53.5); }
  else if (state === 'fall' || state === 'hang') { ctx.moveTo(25, -56.5); ctx.lineTo(31.5, -55); }
  else { ctx.moveTo(25, -55); ctx.lineTo(32, -56.8); }
  ctx.stroke();
  // nostril + mouth
  ctx.fillStyle = OUT; ctx.beginPath(); ctx.ellipse(39.4, -43.5, 1.3, 0.9, 0.4, 0, 7); ctx.fill();
  ctx.strokeStyle = OUT; ctx.lineWidth = 1.3;
  ctx.beginPath();
  if (A.eat > 0 && Math.sin(A.eat * 40) > 0) { ctx.ellipse(36.5, -38.6, 2.2, 1.6, 0, 0, 7); ctx.fillStyle = '#7a2e26'; ctx.fill(); }
  else if (state === 'fall' || state === 'hang') { ctx.ellipse(36.5, -38.4, 1.6, 1.9, 0, 0, 7); ctx.fillStyle = '#7a2e26'; ctx.fill(); }
  else { ctx.moveTo(33.5, -38.6); ctx.quadraticCurveTo(36.5, -36.6, 39.5, -39); ctx.stroke(); }
  if (opts.deco) drawDeco(ctx, opts.deco, t);
  ctx.restore();

  ctx.restore();
}

// A small horn icon for menus and the rank badge
// ---- decorations from the store, drawn in head space (head centre ~ 27,-46) ----
export function drawDeco(ctx, id, t) {
  ctx.save();
  ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = '#3a281c'; ctx.lineWidth = 1.6;
  if (id === 'flower') {
    const cols = ['#ff6fa3', '#ffd447', '#7fd3ff', '#ff8a4a', '#c58cff'];
    ctx.strokeStyle = '#4f9a3a'; ctx.lineWidth = 2.2;
    ctx.beginPath(); ctx.moveTo(15, -52); ctx.quadraticCurveTo(25, -60.5, 36, -54); ctx.stroke();
    [[16, -53], [21, -57], [26.5, -58.5], [32, -57], [36.5, -54]].forEach(([x, y], i) => {
      ctx.fillStyle = cols[i];
      for (let k = 0; k < 5; k++) { const a = k * 1.2566 + t * 0.6; ctx.beginPath(); ctx.arc(x + Math.cos(a) * 2.2, y + Math.sin(a) * 2.2, 1.9, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#fff6c0'; ctx.beginPath(); ctx.arc(x, y, 1.3, 0, 7); ctx.fill();
    });
  } else if (id === 'shades') {
    ctx.fillStyle = '#1d1b26'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.roundRect(23, -53.5, 12, 7.5, 3); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(23, -51); ctx.lineTo(14, -52.5); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(26, -52); ctx.lineTo(29, -49); ctx.stroke();
  } else if (id === 'party') {
    ctx.save(); ctx.translate(29, -56); ctx.rotate(0.25);
    ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(0, -21); ctx.lineTo(8, 0); ctx.closePath();
    ctx.fillStyle = '#4fb8ff'; ctx.fill();
    ctx.save(); ctx.clip(); ctx.fillStyle = '#ffd447';
    for (let y = -4; y > -22; y -= 7) { ctx.beginPath(); ctx.moveTo(-10, y); ctx.lineTo(10, y - 4); ctx.lineTo(10, y - 1); ctx.lineTo(-10, y + 3); ctx.fill(); }
    ctx.restore();
    ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(0, -21); ctx.lineTo(8, 0); ctx.closePath(); ctx.stroke();
    ctx.fillStyle = '#ff5d8f'; ctx.beginPath(); ctx.arc(0, -22, 3.2, 0, 7); ctx.fill(); ctx.stroke();
    ctx.restore();
  } else if (id === 'beanie') {
    ctx.save(); ctx.translate(27, -53); ctx.rotate(-0.2);
    ctx.fillStyle = '#e2463a'; ctx.beginPath(); ctx.ellipse(0, 0, 11, 9, 0, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(120,20,20,0.5)';
    for (let x = -6; x <= 6; x += 4) { ctx.beginPath(); ctx.moveTo(x, -1); ctx.lineTo(x * 0.8, -7.5); ctx.stroke(); }
    ctx.strokeStyle = '#3a281c'; ctx.fillStyle = '#fff4e0';
    ctx.beginPath(); ctx.roundRect(-12, -2.5, 24, 5.5, 2.5); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, -10.5, 3.6, 0, 7); ctx.fill(); ctx.stroke();
    ctx.restore();
  } else if (id === 'wizard') {
    ctx.save(); ctx.translate(27, -55); ctx.rotate(-0.15);
    ctx.fillStyle = '#5b3cc4';
    ctx.beginPath(); ctx.ellipse(0, 0, 15, 3.6, 0, 0, 7); ctx.fill(); ctx.stroke();
    const tip = Math.sin(t * 2) * 2;
    ctx.beginPath(); ctx.moveTo(-8, -1); ctx.quadraticCurveTo(-3, -18, -12 + tip, -30); ctx.quadraticCurveTo(4, -20, 8, -1); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffd447';
    for (const [x, y, r] of [[-1, -9, 2.4], [3.5, -4, 1.5], [-5, -17, 1.6]]) {
      ctx.beginPath(); for (let k = 0; k < 10; k++) { const a = k * Math.PI / 5 - Math.PI / 2, rr = k % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.fill();
    }
    ctx.restore();
  } else if (id === 'crown') {
    ctx.save(); ctx.translate(27, -56); ctx.rotate(-0.2);
    ctx.fillStyle = '#ffcf3a';
    ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(-10, -11); ctx.lineTo(-5, -6); ctx.lineTo(0, -14); ctx.lineTo(5, -6); ctx.lineTo(10, -11); ctx.lineTo(9, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e2463a'; ctx.beginPath(); ctx.arc(0, -3.5, 2, 0, 7); ctx.fill();
    ctx.fillStyle = '#5fd0ff'; ctx.beginPath(); ctx.arc(-5.5, -3, 1.4, 0, 7); ctx.arc(5.5, -3, 1.4, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,' + (0.5 + 0.5 * Math.sin(t * 4)) + ')'; ctx.beginPath(); ctx.arc(0, -14, 1.2, 0, 7); ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

export function drawHornIcon(ctx, rankId, size) {
  const rank = RANKS[rankId] || RANKS.bronze;
  ctx.save();
  ctx.scale(size / 34, size / 34);
  ctx.translate(30, 34);
  ctx.scale(-1, 1);
  drawHorn(ctx, [[8, -6], [6, -26], [24, -34], [27, -18]], 10, rank.horn, false);
  ctx.restore();
}
