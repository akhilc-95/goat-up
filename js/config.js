// ============================================================
// GOAT UP! — central settings
// Every number that changes how the game feels lives here, so
// tuning the game never means hunting through the other files.
// ============================================================

// The world is always 540 units wide. The visible height grows
// or shrinks with the phone's screen shape (portrait 9:16 and taller).
export const WORLD_W = 540;
export const WALL = 26;            // thickness of the cliff walls at the sides
export const MIN_VIEW_H = 860;
export const MAX_VIEW_H = 1220;

// Goat movement. Units are "world units" per second.
export const PHYS = {
  gravity: 2300,
  maxFall: 1350,
  run: 290,              // top running speed
  accelGround: 3000,     // how quickly the goat reaches top speed on the ground
  accelAir: 1900,        // steering while in the air
  friction: 3600,        // how quickly the goat stops when you let go
  jumpV: 900,            // first jump strength (about 176 units high)
  doubleV: 800,          // double jump strength
  jumpCut: 0.5,          // releasing jump early makes a shorter hop
  coyote: 0.1,           // grace time to still jump after running off an edge
  buffer: 0.13,          // a jump pressed slightly before landing still counts
  feetHalf: 14,          // half-width of the hooves for landing
  bodyHalf: 22,          // half-width of the body
  height: 46,            // goat height
  grabReach: 38,         // how far a falling goat can reach to grab a ledge
  bigFall: 380,          // falling further than this counts as a "big fall"
};

export const MOUNTAIN = {
  seed: 20261220,
  summit: 5600,          // height of the summit plateau
  checkpointEvery: 1120, // a wide base-camp ledge every this many units
};

// One displayed metre = 2 world units, so the summit sits at 2,800 m.
export const METRES_PER_UNIT = 0.5;

// Mountain zones. Stage 1 has the first two; Frozen Peaks and Sky Summit
// arrive in Stage 5 and will slot into this list.
export const ZONES = [
  {
    id: 'green', name: 'Green Hills', from: 0,
    skyTop: '#62afe6', skyBottom: '#ffe2b0',
    far: '#9db7d8', mid: '#7f9fbd', near: '#6f9c70',
    pine: '#356b4c', pillar: '#6c8e7a',
    grass: '#86c84e', grassDark: '#4f9330', grassTip: '#b8e36c',
    rock: '#a07e5d', rockDark: '#5c432f', rockLight: '#c9a882',
    flowers: ['#ffffff', '#ffd84a', '#ff8fb1', '#b7a3ff'],
  },
  {
    id: 'ridge', name: 'Rocky Ridge', from: 2800,
    skyTop: '#4d82cc', skyBottom: '#f9c597',
    far: '#a9a5c9', mid: '#8f8cb0', near: '#8b7c76',
    pine: '#4d5866', pillar: '#87808a',
    grass: '#9fb85e', grassDark: '#647c34', grassTip: '#cfd98a',
    rock: '#a39181', rockDark: '#544640', rockLight: '#cfbfae',
    flowers: ['#ffffff', '#f6c94a'],
  },
];
// Colours of the sky right below the summit (golden hour)
export const SUMMIT_SKY = { skyTop: '#3758a6', skyBottom: '#f7ad8c' };
export const SNOW_FROM = 4600; // snow starts falling above this height

// Food. `kind` decides what happens when it is eaten.
export const FOOD = {
  grass:   { name: 'Grass',         points: 10,  kind: 'score' },
  apple:   { name: 'Apple',         points: 25,  kind: 'score' },
  salt:    { name: 'Salt lick',     points: 15,  kind: 'speed', mult: 1.35, time: 4, label: 'Salt rush!' },
  golden:  { name: 'Golden grass',  points: 30,  kind: 'jump',  mult: 1.2,  time: 6, label: 'Super jump!', rare: true },
  carrot:  { name: 'Carrot',        points: 15,  kind: 'speed', mult: 1.22, time: 6, label: 'Carrot dash!' },
  mushroom:{ name: 'Mushroom',      points: 20,  kind: 'random', rare: true },
  mineral: { name: 'Golden mineral',points: 150, kind: 'score', rare: true },
  diamond: { name: 'Diamond',       points: 20,  kind: 'diamond', rare: true },
};
export const FOOD_HELP = {
  grass: 'Small snack, +10 points',
  apple: 'Juicy, +25 points',
  salt: 'Run faster for 4 seconds',
  golden: 'Jump higher for 6 seconds',
  carrot: 'Run faster for 6 seconds',
  mushroom: 'Random power and a wobbly dream',
  mineral: 'Rare treasure, +150 points',
  diamond: 'Collect these to level up',
};
export const COMBO_WINDOW = 2.6; // seconds to grab the next food and keep a combo going

// Ranks and their horn colours. Stage 1 only uses Bronze; Stage 4 adds
// rank points and the Horn Evolution animation.
export const RANKS = {
  bronze:    { name: 'Bronze Goat',    horn: ['#f6c08a', '#c27a3c', '#6e3c16'] },
  silver:    { name: 'Silver Goat',    horn: ['#ffffff', '#aeb7c2', '#56606c'] },
  gold:      { name: 'Gold Goat',      horn: ['#fff2a8', '#f0b72a', '#8a5a00'] },
  diamond:   { name: 'Diamond Goat',   horn: ['#e8fbff', '#62c7f0', '#1d5f9a'] },
  master:    { name: 'Master Goat',    horn: ['#f3d9ff', '#a65cf0', '#4a1a86'] },
  legendary: { name: 'Legendary Goat', horn: ['#fff6c0', '#ff7a3d', '#8a1238'] },
  shadow:    { name: 'Black Goat',     horn: ['#9a96a6', '#45414f', '#15131a'] },
};

export const PLAYER = { name: 'You', color: '#e2463a', rank: 'bronze' };

// ------------------------------------------------------------
// Levels. Reaching the summit unlocks the next level and new horns.
// Higher levels mean narrower ledges, more crumbling and moving rocks,
// bigger gaps, more and fiercer black goats, and more frequent events.
//   narrow / crumble / moving: extra chance added to the mountain builder
//   gap: extra space between ledges
//   guards: chance that a row has a black goat guard
//   charge: black goat charging speed
//   eventGap: seconds between mountain events [shortest, longest]
// ------------------------------------------------------------
export const LEVELS = [
  { rank: 'bronze',    narrow: 0,    crumble: 0,    moving: 0,    gap: 0,  guards: 0.12, charge: 230, eventGap: [15, 21] },
  { rank: 'silver',    narrow: 0.07, crumble: 0.04, moving: 0.08, gap: 5,  guards: 0.16, charge: 250, eventGap: [13, 19] },
  { rank: 'gold',      narrow: 0.14, crumble: 0.08, moving: 0.14, gap: 9,  guards: 0.2,  charge: 270, eventGap: [12, 17] },
  { rank: 'diamond',   narrow: 0.2,  crumble: 0.12, moving: 0.2,  gap: 12, guards: 0.24, charge: 290, eventGap: [10, 15] },
  { rank: 'master',    narrow: 0.27, crumble: 0.16, moving: 0.25, gap: 15, guards: 0.28, charge: 310, eventGap: [9, 13] },
  { rank: 'legendary', narrow: 0.34, crumble: 0.2,  moving: 0.3,  gap: 18, guards: 0.32, charge: 330, eventGap: [8, 11] },
];

// The mountain learns: each summit without losing a heart makes black
// goats and events a little fiercer next time; losing eases them off.
export const SKILL = { min: 0.85, max: 1.3, win: 0.05, flawless: 0.04, lose: -0.06 };

export const GUARD = {
  sight: 230,        // how far a black goat sees along its ledge
  above: 105,        // it also leaps at goats this close above it (the ledge above is safe)
  patrol: 45,        // walking speed
  notice: 0.45,      // the "!" shows this long before it attacks
  leap: 700,         // leap strength when you are just above it
  stun: 2.4,         // seconds dizzy after you stomp its head
};
export const HEARTS = 3;
export const DREAM_TIME = 9; // seconds of mushroom dream visuals

// Levels go up by the TOTAL number of diamonds you have ever collected
// (saved on this device). Diamonds count even if you get knocked out.
export const LEVEL_DIAMONDS = [0, 30, 80, 160, 280, 450];
export const SUMMIT_DIAMONDS = 5; // extra diamonds for reaching the summit

// ------------------------------------------------------------
// Player settings (version 2). Chosen on the main menu.
// Speed slows the whole game down evenly (like slow motion), so jumps
// keep the same shape and every ledge can still be reached.
// The timer counts game time, so best times stay fair at any speed.
// ------------------------------------------------------------
export const SPEEDS = {
  slow:   { name: 'Slow',   scale: 0.7 },
  normal: { name: 'Normal', scale: 0.85 },
  fast:   { name: 'Fast',   scale: 1 },    // the speed of version 1
};
export const SPEED_ORDER = ['slow', 'normal', 'fast'];

// Difficulty changes the danger, never the mountain's shape:
//   hearts: hearts you start with
//   guardsKept: share of black goats on the mountain (0.5 = half of them)
//   charge: black goat charging speed multiplier
//   notice: how long the "!" warning shows before a black goat attacks
//   eventGap: time between mountain events multiplier (bigger = calmer)
//   skill: how fierce events and black goats are
export const DIFFICULTY = {
  easy:   { name: 'Easy',   hearts: 5, guardsKept: 0.5, charge: 0.7,  notice: 1.8, eventGap: 1.6, skill: 0.85 },
  normal: { name: 'Normal', hearts: 3, guardsKept: 1,   charge: 1,    notice: 1,   eventGap: 1,   skill: 1 },
  hard:   { name: 'Hard',   hearts: 2, guardsKept: 1,   charge: 1.15, notice: 0.8, eventGap: 0.8, skill: 1.1 },
};
export const DIFFICULTY_ORDER = ['easy', 'normal', 'hard'];
