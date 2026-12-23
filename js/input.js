// ============================================================
// Player input from the keyboard and the on-screen touch buttons.
// Both fill the same simple object that the goat understands:
//   { left, right, down, jumpHeld, jumpPressed }
// ============================================================
export class Input {
  constructor() {
    this.keys = new Set();
    this.touch = { left: false, right: false, down: false, jump: false };
    this.pressedQueue = 0;     // jump presses not yet used by the game
    this.onAny = null;         // callback for "any key/tap" (unlock sound)
    this.onPause = null;
    this.usingTouch = false;
    this.bindKeyboard();
  }

  bindKeyboard() {
    const JUMP = ['Space', 'ArrowUp', 'KeyW', 'KeyZ'];
    const GAME = new Set([...JUMP, 'ArrowLeft', 'ArrowRight', 'ArrowDown', 'KeyA', 'KeyD', 'KeyS']);
    window.addEventListener('keydown', (e) => {
      if (this.onAny) this.onAny(e);
      if ((e.code === 'Escape' || e.code === 'KeyP') && this.onPause) { this.onPause(); return; }
      if (GAME.has(e.code)) {
        if (e.target && e.target.tagName === 'BUTTON' && e.code === 'Space') e.preventDefault();
        e.preventDefault();
      }
      if (e.repeat) return;
      this.keys.add(e.code);
      if (JUMP.includes(e.code)) this.pressedQueue++;
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.clearTouch(); });
  }

  // Hook up a touch button element to one action
  bindButton(el, action) {
    const active = new Set();
    const down = (e) => {
      e.preventDefault();
      this.usingTouch = true;
      if (this.onAny) this.onAny(e);
      active.add(e.pointerId);
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (!this.touch[action] && action === 'jump') this.pressedQueue++;
      this.touch[action] = true;
      el.classList.add('down');
    };
    const up = (e) => {
      active.delete(e.pointerId);
      if (active.size === 0) { this.touch[action] = false; el.classList.remove('down'); }
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // Left/right buttons as one pad: press either button, then slide your thumb
  // across to the other one without lifting it. The side of the pad under
  // the thumb decides the direction, so turning around is one quick slide.
  bindDpad(pad, leftEl, rightEl) {
    const thumbs = new Map();   // pointerId -> 'left' | 'right'
    const paint = () => {
      const dirs = [...thumbs.values()];
      const last = dirs[dirs.length - 1] || null;   // the newest thumb wins
      this.touch.left = last === 'left'; this.touch.right = last === 'right';
      leftEl.classList.toggle('down', this.touch.left);
      rightEl.classList.toggle('down', this.touch.right);
    };
    const side = (e) => {
      const r = pad.getBoundingClientRect();
      return e.clientX < r.left + r.width / 2 ? 'left' : 'right';
    };
    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.usingTouch = true;
      if (this.onAny) this.onAny(e);
      try { pad.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      thumbs.delete(e.pointerId); thumbs.set(e.pointerId, side(e)); paint();
    });
    pad.addEventListener('pointermove', (e) => {
      if (!thumbs.has(e.pointerId)) return;
      const s = side(e);
      if (thumbs.get(e.pointerId) !== s) { thumbs.set(e.pointerId, s); paint(); }
    });
    const up = (e) => { if (thumbs.delete(e.pointerId)) paint(); };
    pad.addEventListener('pointerup', up);
    pad.addEventListener('pointercancel', up);
    pad.addEventListener('lostpointercapture', up);
    pad.addEventListener('contextmenu', (e) => e.preventDefault());
    this.dpadClear = () => { thumbs.clear(); paint(); };
  }

  // Simple phone controls: left half = slide your thumb to move (slide down to drop),
  // right half = tap to jump (hold for a higher jump, tap again in the air to double jump)
  bindTouchpad(pad, stick, knob) {
    const DEAD = 14, DROP = 42, RANGE = 40;
    let moveId = null, ox = 0, oy = 0;
    const jumps = new Set();
    const setStick = (dx, dy) => {
      const d = Math.hypot(dx, dy) || 1, k = Math.min(1, RANGE / d);
      knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    };
    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.usingTouch = true;
      if (this.onAny) this.onAny(e);
      pad.classList.add('used');
      try { pad.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      const r = pad.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (x < r.width / 2 && moveId === null) {
        moveId = e.pointerId; ox = x; oy = y;
        stick.style.left = `${x}px`; stick.style.top = `${y}px`; stick.classList.remove('hidden'); setStick(0, 0);
      } else {
        jumps.add(e.pointerId);
        this.pressedQueue++; this.touch.jump = true;
        const fx = document.createElement('div'); fx.className = 'jumpfx'; fx.style.left = `${x}px`; fx.style.top = `${y}px`;
        pad.append(fx); setTimeout(() => fx.remove(), 400);
      }
    });
    pad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== moveId) return;
      const r = pad.getBoundingClientRect();
      let dx = e.clientX - r.left - ox, dy = e.clientY - r.top - oy;
      // the stick follows a thumb that slides far, so turning around is quick
      if (Math.abs(dx) > RANGE * 1.6) { ox += dx - Math.sign(dx) * RANGE * 1.6; dx = Math.sign(dx) * RANGE * 1.6; stick.style.left = `${ox}px`; }
      this.touch.left = dx < -DEAD; this.touch.right = dx > DEAD;
      this.touch.down = dy > DROP && Math.abs(dy) > Math.abs(dx);
      setStick(dx, dy);
    });
    const up = (e) => {
      if (e.pointerId === moveId) {
        moveId = null; this.touch.left = this.touch.right = this.touch.down = false; stick.classList.add('hidden');
      }
      if (jumps.delete(e.pointerId) && jumps.size === 0) this.touch.jump = false;
    };
    pad.addEventListener('pointerup', up);
    pad.addEventListener('pointercancel', up);
    pad.addEventListener('lostpointercapture', up);
    pad.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  clearTouch() { if (this.dpadClear) this.dpadClear(); for (const k in this.touch) this.touch[k] = false; document.querySelectorAll('.ctl.down').forEach((b) => b.classList.remove('down')); const st = document.getElementById('stick'); if (st) st.classList.add('hidden'); }

  // Build this step's input for the local goat
  read() {
    const k = this.keys;
    return {
      left: k.has('ArrowLeft') || k.has('KeyA') || this.touch.left,
      right: k.has('ArrowRight') || k.has('KeyD') || this.touch.right,
      down: k.has('ArrowDown') || k.has('KeyS') || this.touch.down,
      jumpHeld: k.has('Space') || k.has('ArrowUp') || k.has('KeyW') || k.has('KeyZ') || this.touch.jump,
      jumpPressed: false,
    };
  }

  // take one queued jump press (one per simulation step)
  takeJump() {
    if (this.pressedQueue > 0) { this.pressedQueue--; return true; }
    return false;
  }
}

export const NO_INPUT = Object.freeze({ left: false, right: false, down: false, jumpHeld: false, jumpPressed: false });
