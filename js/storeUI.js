// ============================================================
// Store screen: pick a tab, tap an item to try it on, buy with
// spare diamonds, tap an owned item to wear it.
// ============================================================
import { SKINS, DECOR, skinById, spareDiamonds, lockedDiamonds, ensureStore, buy } from './store.js';
import { drawGoat } from './goatArt.js';
import { LEVELS, RANKS, LEVEL_DIAMONDS } from './config.js';

const $ = (id) => document.getElementById(id);

export class StoreUI {
  constructor(game, sound) {
    this.game = game; this.sound = sound;
    this.tab = 'skin'; this.sel = null; this.thumbs = [];
    $('tabSkins').addEventListener('click', () => this.setTab('skin'));
    $('tabDecor').addEventListener('click', () => this.setTab('deco'));
    $('buyBtn').addEventListener('click', () => this.buySelected());
    this.dummy = { x: 0, y: 0, face: 1, rank: 'bronze', state: 'idle', color: '#e2463a',
      anim: { sx: 1, sy: 1, tilt: 0, spin: 0, run: 0, eat: 0, celebrate: 0, blink: 1 } };
  }

  open() {
    ensureStore(this.game.progress);
    this.sel = null; this.game.preview = null;
    this.setTab('skin');
    this.game.ui.show('store');
    this.loop();
  }
  close() { this.game.preview = null; cancelAnimationFrame(this.raf); this.raf = 0; }

  setTab(tab) {
    this.tab = tab; this.sel = null; this.game.preview = null;
    $('tabSkins').classList.toggle('on', tab === 'skin'); $('tabSkins').setAttribute('aria-selected', String(tab === 'skin'));
    $('tabDecor').classList.toggle('on', tab === 'deco'); $('tabDecor').setAttribute('aria-selected', String(tab === 'deco'));
    this.render();
  }

  items() { return this.tab === 'skin' ? SKINS : DECOR; }
  worn(item) { const p = this.game.progress; return this.tab === 'skin' ? p.skin === item.id : p.deco === item.id; }

  render() {
    const p = this.game.progress, grid = $('shopGrid');
    grid.textContent = ''; this.thumbs = [];
    for (const item of this.items()) {
      const b = document.createElement('button');
      b.className = 'item' + (this.sel === item ? ' sel' : '');
      const c = document.createElement('canvas'); c.width = 160; c.height = 132;
      const name = document.createElement('b'); name.textContent = item.name;
      const price = document.createElement('span');
      if (this.worn(item)) { price.className = 'price wear'; price.textContent = 'Wearing'; }
      else if (p.owned[item.id]) { price.className = 'price own'; price.textContent = 'Owned'; }
      else {
        price.className = 'price' + (spareDiamonds(p) < item.price ? ' short' : '');
        price.append(document.createElement('i'), String(item.price));
      }
      b.setAttribute('aria-label', `${item.name}, ${price.textContent || item.price + ' diamonds'}`);
      b.append(c, name, price);
      b.addEventListener('click', () => this.pick(item));
      grid.append(b);
      this.thumbs.push({ c, item });
    }
    this.paintWallet(); this.paintBuy(); this.paintThumbs();
  }

  pick(item) {
    const p = this.game.progress;
    this.sound.play('click');
    if (p.owned[item.id]) {
      // owned: wear it straight away
      if (this.tab === 'skin') p.skin = item.id; else p.deco = item.id;
      this.game.save(); this.sel = null; this.game.preview = null;
    } else {
      // not owned: try it on
      this.sel = item;
      this.game.preview = this.tab === 'skin' ? { skin: item.id } : { deco: item.id };
    }
    this.render();
  }

  buySelected() {
    const p = this.game.progress, item = this.sel;
    if (!item) return;
    if (!buy(p, item)) { this.sound.play('oof'); return; }
    if (this.tab === 'skin') p.skin = item.id; else p.deco = item.id;
    this.game.save();
    this.sound.play('rare');
    this.sel = null; this.game.preview = null;
    this.render();
  }

  paintWallet() {
    const p = this.game.progress, spare = spareDiamonds(p), lv = p.unlocked;
    $('spareVal').textContent = spare;
    const rank = RANKS[LEVELS[lv].rank].name.replace(' Goat', '');
    const next = LEVEL_DIAMONDS[lv + 1];
    let note = `You have ${p.diamonds}. ${lockedDiamonds(p)} keep you at ${rank} for good.`;
    if (next !== undefined) note += ` Spend the spare ones here, or save them to reach ${RANKS[LEVELS[lv + 1].rank].name.replace(' Goat', '')} at ${next}.`;
    else note += ' You are at the top level, so spend freely.';
    $('walletNote').textContent = note;
  }

  paintBuy() {
    const btn = $('buyBtn'), item = this.sel, p = this.game.progress;
    btn.classList.toggle('hidden', !item);
    if (!item) return;
    const short = item.price - spareDiamonds(p);
    btn.disabled = short > 0;
    btn.textContent = short > 0 ? `Need ${short} more` : `Buy for ${item.price}`;
  }

  drawPreview(c, look, t, scale) {
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    const d = this.dummy; d.rank = LEVELS[this.game.progress.unlocked].rank; d.color = look.bandana;
    d.x = c.width * 0.42; d.y = c.height * 0.9;
    drawGoat(g, d, t, { palette: look.pal, deco: look.deco, scale });
  }

  paintThumbs(t = 0) {
    const p = this.game.progress;
    for (const { c, item } of this.thumbs) {
      const sk = skinById(this.tab === 'skin' ? item.id : p.skin);
      this.drawPreview(c, { pal: sk.pal, bandana: sk.bandana, deco: this.tab === 'deco' ? item.id : p.deco }, t, 1.55);
    }
  }

  loop() {
    cancelAnimationFrame(this.raf);
    const tick = (ms) => {
      const t = ms / 1000;
      this.dummy.anim.blink = Math.sin(t * 1.3) > 0.97 ? -1 : 1;
      this.drawPreview($('storePreview'), this.game.look(), t, 2.4);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }
}
