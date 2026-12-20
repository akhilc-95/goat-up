// ============================================================
// The diamond store: goat skins and decorations.
//
// The diamond rule (Akhil's twist):
//   Your diamonds count toward your next level. Once you reach a level,
//   the diamonds that got you there are locked in: you keep that level
//   forever. Only the SPARE diamonds above your level line can be spent.
//   Spending them slows your climb to the next level; saving them speeds it.
//   Example: Silver needs 30. You have 36, so 6 are spare.
// ============================================================
import { LEVEL_DIAMONDS } from './config.js';
import { LIGHT } from './goatArt.js';

const skin = (fur, shade, dark, hi, extra = {}) => ({ ...LIGHT, fur, shade, dark, hi, ...extra });

export const SKINS = [
  { id: 'classic', name: 'Classic', price: 0, pal: LIGHT, bandana: '#e2463a' },
  { id: 'cocoa', name: 'Cocoa', price: 15, pal: skin('#c08a5c', '#9a6a43', '#7a5032', '#e2b68c', { ear: '#e7a08f' }), bandana: '#f2c230' },
  { id: 'arctic', name: 'Arctic', price: 25, pal: skin('#e8f3ff', '#b7cfe8', '#91abcb', '#ffffff', { iris: '#3a9fe0', irisRing: '#1a5a8a', ear: '#f4b6c2' }), bandana: '#22b3a6' },
  { id: 'candy', name: 'Candy', price: 35, pal: skin('#ffd6e8', '#f2aacb', '#dc88b0', '#fff2f8', { ear: '#ff8fb8' }), bandana: '#8a5cf0' },
  { id: 'mint', name: 'Mint', price: 50, pal: skin('#cff3e0', '#a0d9be', '#7abd9d', '#f2fff8', { iris: '#2f9e6a', irisRing: '#145a3a' }), bandana: '#ff8a3d' },
  { id: 'golden', name: 'Golden', price: 90, pal: skin('#ffd86e', '#e9b142', '#c98e24', '#fff5c8', { iris: '#c0392b', irisRing: '#6a1010' }), bandana: '#7a1fa2' },
  { id: 'cosmic', name: 'Cosmic', price: 150, pal: skin('#8a78e0', '#6656bd', '#4b3d98', '#c4b8ff', { iris: '#ffe066', irisRing: '#a07a10', ear: '#e0a6f5', sheen: 'rgba(230,220,255,0.8)' }), bandana: '#ffd447' },
];

export const DECOR = [
  { id: 'none', name: 'Nothing', price: 0 },
  { id: 'flower', name: 'Flower crown', price: 10 },
  { id: 'shades', name: 'Cool shades', price: 20 },
  { id: 'party', name: 'Party hat', price: 25 },
  { id: 'beanie', name: 'Beanie', price: 30 },
  { id: 'wizard', name: 'Wizard hat', price: 60 },
  { id: 'crown', name: 'Royal crown', price: 100 },
];

export const skinById = (id) => SKINS.find((s) => s.id === id) || SKINS[0];
export const decoById = (id) => DECOR.find((d) => d.id === id) || DECOR[0];

// diamonds locked in by your level, and the spare ones you may spend
export function lockedDiamonds(p) { return LEVEL_DIAMONDS[p.unlocked] || 0; }
export function spareDiamonds(p) { return Math.max(0, p.diamonds - lockedDiamonds(p)); }

// make sure old saves have the store fields
export function ensureStore(p) {
  p.owned = p.owned || {};
  p.owned.classic = true; p.owned.none = true;
  p.skin = p.skin || 'classic';
  p.deco = p.deco || 'none';
  return p;
}

// returns true if bought; spends only spare diamonds, never your level
export function buy(p, item) {
  ensureStore(p);
  if (p.owned[item.id]) return true;
  if (spareDiamonds(p) < item.price) return false;
  p.diamonds -= item.price;
  p.owned[item.id] = true;
  return true;
}
