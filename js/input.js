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

  clearTouch() { for (const k in this.touch) this.touch[k] = false; document.querySelectorAll('.ctl.down').forEach((b) => b.classList.remove('down')); }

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
