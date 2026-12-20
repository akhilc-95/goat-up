// Small visual effects: dust, rock chips, grass bits, sparkles, confetti
// and floating score text.
const TAU = Math.PI * 2;

export class Particles {
  constructor() { this.list = []; this.texts = []; }

  add(p) {
    if (this.list.length > 500) this.list.shift();
    this.list.push({ vx: 0, vy: 0, g: 0, drag: 0, rot: 0, vr: 0, size: 4, life: 1, shape: 'circle', ...p, max: p.life || 1 });
  }

  dust(x, y, n = 10, power = 1) {
    for (let i = 0; i < n; i++) {
      const dir = i % 2 ? 1 : -1;
      this.add({ x: x + dir * Math.random() * 10, y: y - 2, vx: dir * (40 + Math.random() * 110) * power, vy: -Math.random() * 60 * power,
        g: -20, drag: 3, size: 5 + Math.random() * 7 * power, life: 0.45 + Math.random() * 0.35, color: '235,222,200', shape: 'puff' });
    }
  }
  chips(x, y, w, col = '150,110,80') {
    for (let i = 0; i < 18; i++) {
      this.add({ x: x + Math.random() * w, y: y + Math.random() * 18, vx: (Math.random() - 0.5) * 160, vy: -Math.random() * 180, g: 1400,
        size: 3 + Math.random() * 5, life: 0.9 + Math.random() * 0.4, color: col, shape: 'rock', vr: (Math.random() - 0.5) * 12, rot: Math.random() * 6 });
    }
    this.dust(x + w / 2, y + 6, 8, 1.2);
  }
  burst(x, y, color, n = 12, speed = 160, shape = 'blade') {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, s = speed * (0.4 + Math.random() * 0.6);
      this.add({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, g: 500, drag: 1.5, size: 3 + Math.random() * 4,
        life: 0.5 + Math.random() * 0.4, color, shape, rot: a, vr: (Math.random() - 0.5) * 10 });
    }
  }
  sparkle(x, y, color = '255,230,120', n = 14) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, s = 60 + Math.random() * 160;
      this.add({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, drag: 3, size: 2 + Math.random() * 3.5, life: 0.5 + Math.random() * 0.5, color, shape: 'star', vr: 4 });
    }
  }
  ring(x, y, color = '255,255,255', size = 40) {
    this.add({ x, y, size, life: 0.4, color, shape: 'ring' });
  }
  confetti(x, y, n = 80) {
    const cols = ['255,197,49', '226,70,58', '98,175,230', '134,200,78', '255,143,177', '255,255,255'];
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.6, s = 300 + Math.random() * 500;
      this.add({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, g: 600, drag: 1.4, size: 4 + Math.random() * 4, life: 2 + Math.random() * 1.5,
        color: cols[i % cols.length], shape: 'paper', rot: Math.random() * 6, vr: (Math.random() - 0.5) * 16 });
    }
  }
  text(x, y, str, color = '#fff', size = 22) {
    this.texts.push({ x, y, str, color, size, life: 1.1, max: 1.1 });
  }

  update(dt) {
    for (const p of this.list) {
      p.life -= dt;
      p.vy += p.g * dt;
      if (p.drag) { const d = Math.exp(-p.drag * dt); p.vx *= d; p.vy *= d; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
    }
    this.list = this.list.filter((p) => p.life > 0);
    for (const t of this.texts) { t.life -= dt; t.y -= 45 * dt; }
    this.texts = this.texts.filter((t) => t.life > 0);
  }

  draw(ctx) {
    for (const p of this.list) {
      const k = p.life / p.max;
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      if (p.shape === 'puff') {
        ctx.fillStyle = `rgba(${p.color},${0.55 * k})`;
        ctx.beginPath(); ctx.arc(0, 0, p.size * (1.6 - k * 0.6), 0, TAU); ctx.fill();
      } else if (p.shape === 'rock') {
        ctx.fillStyle = `rgba(${p.color},${Math.min(1, k * 2)})`;
        ctx.beginPath(); ctx.moveTo(-p.size, -p.size * 0.4); ctx.lineTo(0, -p.size); ctx.lineTo(p.size, 0); ctx.lineTo(p.size * 0.2, p.size * 0.8); ctx.lineTo(-p.size * 0.8, p.size * 0.5); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = `rgba(50,30,20,${k})`; ctx.lineWidth = 1; ctx.stroke();
      } else if (p.shape === 'blade') {
        ctx.fillStyle = `rgba(${p.color},${k})`;
        ctx.beginPath(); ctx.ellipse(0, 0, p.size * 1.4, p.size * 0.4, 0, 0, TAU); ctx.fill();
      } else if (p.shape === 'star') {
        ctx.fillStyle = `rgba(${p.color},${k})`;
        const s = p.size;
        ctx.beginPath(); ctx.moveTo(0, -s * 2); ctx.lineTo(s * 0.5, 0); ctx.lineTo(0, s * 2); ctx.lineTo(-s * 0.5, 0); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-s * 2, 0); ctx.lineTo(0, s * 0.5); ctx.lineTo(s * 2, 0); ctx.lineTo(0, -s * 0.5); ctx.closePath(); ctx.fill();
      } else if (p.shape === 'ring') {
        ctx.strokeStyle = `rgba(${p.color},${k})`; ctx.lineWidth = 3 * k + 1;
        ctx.beginPath(); ctx.arc(0, 0, p.size * (1.2 - k), 0, TAU); ctx.stroke();
      } else if (p.shape === 'paper') {
        ctx.fillStyle = `rgba(${p.color},${Math.min(1, k * 2)})`;
        ctx.scale(1, Math.cos(p.rot * 2)); ctx.fillRect(-p.size / 2, -p.size, p.size, p.size * 2);
      } else {
        ctx.fillStyle = `rgba(${p.color},${k})`;
        ctx.beginPath(); ctx.arc(0, 0, p.size, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
    ctx.textAlign = 'center';
    for (const t of this.texts) {
      const k = t.life / t.max;
      const pop = k > 0.85 ? 1 + (k - 0.85) * 3 : 1;
      ctx.save();
      ctx.globalAlpha = Math.min(1, k * 2.5);
      ctx.translate(t.x, t.y); ctx.scale(pop, pop);
      ctx.font = `${t.size}px "Lilita One", "Arial Black", sans-serif`;
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(45,28,18,0.9)'; ctx.lineJoin = 'round';
      ctx.strokeText(t.str, 0, 0);
      ctx.fillStyle = t.color; ctx.fillText(t.str, 0, 0);
      ctx.restore();
    }
  }
}
