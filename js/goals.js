// ============================================================
// Daily goals, day streaks and achievements.
//   - Every day brings 3 new goals (the same for everyone on that date).
//     Each finished goal gives +3 diamonds.
//   - Your streak counts the days in a row that you played at least one climb.
//   - Achievements are badges you keep forever (+5 diamonds each).
// Everything is saved on this device in localStorage.
// ============================================================
import { makeRng } from './rng.js';
import { metres } from './ui.js';

const KEY = 'goatup.goals.v1';
export const GOAL_REWARD = 3;
export const ACH_REWARD = 5;

// kind 'sum' adds up over the day's climbs, 'best' is the best single climb,
// 'end' is checked when a climb ends.
const GOAL_TYPES = [
  { id: 'dia',    kind: 'sum',  targets: [6, 10, 15],      text: (n) => `Collect ${n} diamonds`,                 live: (s) => s.diamonds },
  { id: 'food',   kind: 'sum',  targets: [15, 25, 40],     text: (n) => `Eat ${n} snacks`,                       live: (s) => s.food },
  { id: 'dodge',  kind: 'sum',  targets: [2, 4, 6],        text: (n) => `Jump over ${n} black goats`,           live: (s) => s.dodges },
  { id: 'height', kind: 'best', targets: [600, 1000, 1600], text: (n) => `Climb ${n.toLocaleString('en-US')} m in one go`, live: (s) => Math.floor(metres(s.height)) },
  { id: 'combo',  kind: 'best', targets: [5, 8, 12],       text: (n) => `Get a combo of ${n} snacks`,                live: (s) => s.bestCombo },
  { id: 'summit', kind: 'end',  targets: [1, 2],           text: (n) => n === 1 ? 'Reach the summit' : `Reach the summit ${n} times`, end: (s) => (s.outcome === 'summit' ? 1 : 0) },
  { id: 'clean',  kind: 'end',  targets: [1],              text: () => 'Reach the summit without losing a heart', end: (s, g) => (s.outcome === 'summit' && g.hearts === g.maxHearts ? 1 : 0) },
];

export const ACHIEVEMENTS = [
  { id: 'first',    icon: '⛰️', name: 'First summit',        desc: 'Reach the top of a mountain' },
  { id: 'flawless', icon: '💖', name: 'Not a scratch',       desc: 'Reach the summit with every heart left' },
  { id: 'explorer', icon: '🧭', name: 'Explorer',            desc: 'Climb in all four places' },
  { id: 'storm',    icon: '⛈️', name: 'Storm chaser',        desc: 'Reach the summit in rain or snowfall' },
  { id: 'night',    icon: '🌙', name: 'Night owl',           desc: 'Reach the summit at night' },
  { id: 'combo',    icon: '🍎', name: 'Snack attack',        desc: 'Get a 10-snack combo' },
  { id: 'dodger',   icon: '🐐', name: 'Dodge master',        desc: 'Jump over 25 black goats in total' },
  { id: 'gems',     icon: '💎', name: 'Treasure hunter',     desc: 'Collect 100 diamonds in total' },
  { id: 'gold',     icon: '🥇', name: 'Golden horns',        desc: 'Reach Gold Goat level' },
  { id: 'ghost',    icon: '👻', name: 'Ghost buster',        desc: 'Beat your own ghost' },
  { id: 'friend',   icon: '🏆', name: 'Bragging rights',     desc: 'Beat a friend\u2019s challenge' },
  { id: 'streak7',  icon: '🔥', name: 'Week on the mountain', desc: 'Play 7 days in a row' },
];

const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const yesterdayKey = () => { const d = new Date(); d.setDate(d.getDate() - 1); return dayKey(d); };
const hashStr = (s) => { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };

function makeGoals(day) {
  const R = makeRng(hashStr('goals' + day));
  const pool = GOAL_TYPES.slice();
  const out = [];
  while (out.length < 3) {
    const t = pool.splice(Math.floor(R() * pool.length), 1)[0];
    if (t.id === 'clean' && out.some((g) => g.id === 'summit')) continue;
    const target = t.targets[Math.floor(R() * t.targets.length)];
    out.push({ id: t.id, target, have: 0, done: false });
  }
  return out;
}

function load() {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* storage off */ }
  d = d && typeof d === 'object' ? d : {};
  d.ach = d.ach || {};
  d.life = Object.assign({ summits: 0, dodges: 0, places: {} }, d.life || {});
  d.streak = d.streak || 0;
  d.best = d.best || 0;
  return d;
}

export class Goals {
  constructor() {
    this.d = load();
    this.queue = [];
    this.fresh();
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.d)); } catch (e) { /* storage off */ } }

  // new day: new goals
  fresh() {
    const today = dayKey();
    if (this.d.day !== today) { this.d.day = today; this.d.goals = makeGoals(today); this.save(); }
  }

  // the streak counts only if you played today or yesterday
  streak() {
    const last = this.d.lastPlayed;
    return last === dayKey() || last === yesterdayKey() ? this.d.streak : 0;
  }
  playedToday() { return this.d.lastPlayed === dayKey(); }

  list() {
    this.fresh();
    return this.d.goals.map((g) => {
      const t = GOAL_TYPES.find((x) => x.id === g.id);
      return { ...g, text: t.text(g.target) };
    });
  }
  doneCount() { return this.d.goals.filter((g) => g.done).length; }
  achList() { return ACHIEVEMENTS.map((a) => ({ ...a, got: !!this.d.ach[a.id] })); }

  // called often during a climb: finishes goals the moment they are reached
  tick(game) {
    this.fresh();
    const s = game.stats;
    for (const g of this.d.goals) {
      if (g.done) continue;
      const t = GOAL_TYPES.find((x) => x.id === g.id);
      if (t.kind === 'end') continue;
      const now = t.kind === 'sum' ? g.have + t.live(s) : Math.max(g.have, t.live(s));
      if (now >= g.target) this.complete(game, g, t);
    }
    if (s.bestCombo >= 10) this.unlock(game, 'combo');
    if (game.progress.diamonds >= 100) this.unlock(game, 'gems');
    if (game.progress.unlocked >= 2) this.unlock(game, 'gold');
  }

  complete(game, g, t) {
    g.done = true; g.have = Math.max(g.have, g.target);
    this.save();
    this.toast(game, 'Daily goal done!', `${t.text(g.target)} \u00b7 +${GOAL_REWARD} diamonds`, GOAL_REWARD);
  }

  unlock(game, id) {
    if (this.d.ach[id]) return;
    const a = ACHIEVEMENTS.find((x) => x.id === id);
    this.d.ach[id] = Date.now();
    this.save();
    this.toast(game, `${a.icon} ${a.name}`, `Achievement unlocked \u00b7 +${ACH_REWARD} diamonds`, ACH_REWARD);
  }

  // banners one after another so none hide each other
  toast(game, title, sub, gems) {
    this.queue.push({ title, sub, gems });
    if (this.queue.length === 1) this.flush(game);
  }
  flush(game) {
    const q = this.queue[0];
    if (!q) return;
    if (q.gems) game.addDiamonds(q.gems);
    game.ui.banner(q.title, q.sub, 'goal');
    game.sound.play('rare');
    setTimeout(() => { this.queue.shift(); this.flush(game); }, 2500);
  }

  // called once when a climb ends (summit or out of hearts)
  endRun(game) {
    this.fresh();
    const s = game.stats, sc = game.scenario, d = this.d;
    // streak
    const today = dayKey();
    if (d.lastPlayed !== today) {
      d.streak = d.lastPlayed === yesterdayKey() ? d.streak + 1 : 1;
      d.lastPlayed = today;
      d.best = Math.max(d.best, d.streak);
    }
    // goals: bank this climb and check the end-of-climb ones
    for (const g of d.goals) {
      const t = GOAL_TYPES.find((x) => x.id === g.id);
      if (g.done) continue;
      if (t.kind === 'sum') g.have += t.live(s);
      else if (t.kind === 'best') g.have = Math.max(g.have, t.live(s));
      else g.have += t.end(s, game);
      if (g.have >= g.target) this.complete(game, g, t);
    }
    // lifetime totals and achievements
    const L = d.life;
    L.dodges += s.dodges;
    L.places[sc.placeId] = 1;
    const win = s.outcome === 'summit';
    if (win) L.summits++;
    this.save();
    if (win) this.unlock(game, 'first');
    if (win && game.hearts === game.maxHearts) this.unlock(game, 'flawless');
    if (Object.keys(L.places).length >= 4) this.unlock(game, 'explorer');
    if (win && (sc.weatherId === 'rain' || sc.weatherId === 'snowing')) this.unlock(game, 'storm');
    if (win && sc.weatherId === 'night') this.unlock(game, 'night');
    if (L.dodges >= 25) this.unlock(game, 'dodger');
    if (d.streak >= 7) this.unlock(game, 'streak7');
    if (win && s.ghostRace && s.time < s.ghostRace.theirs) this.unlock(game, s.ghostRace.friend ? 'friend' : 'ghost');
    this.tick(game);
  }
}
