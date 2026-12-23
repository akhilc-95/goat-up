// ============================================================
// GOAT UP! — starting point. Connects the buttons to the game.
//
// File map (all in /js):
//   config.js     every tunable number: physics, food, zones, ranks
//   rng.js        seeded random numbers and small maths helpers
//   world.js      builds the mountain: platforms, food, camps, summit
//   goat.js       goat movement rules (works for any player or rival)
//   rivals.js     black goat guards: patrol, charge, leap, get stomped
//   scenario.js   random place, season and weather for each climb
//   events.js     mountain events: rockfall, avalanche, wind, fog, beast...
//   goatArt.js    draws the goat
//   scenery.js    draws sky, mountains, clouds, cliffs, platforms, food
//   particles.js  dust, sparkles, confetti, floating text
//   audio.js      sound effects made in code
//   input.js      keyboard and touch buttons
//   net.js        live multiplayer connection (PeerJS, no accounts)
//   mpUI.js       multiplayer screen: quick match, rooms, lobby, ranking
//   ghost.js      records your best climb and replays it as a ghost goat
//   store.js      store items, prices and the spare-diamond rule
//   storeUI.js    the store screen
//   ui.js         menus, HUD and results screen
//   game.js       the game loop, camera, scoring, screens
// ============================================================
import { UI } from './ui.js';
import { Game } from './game.js';
import { Sound } from './audio.js';
import { Input } from './input.js';
import { StoreUI } from './storeUI.js';
import { MultiUI } from './mpUI.js';
import { setTutorialDone } from './tutorial.js';
import { Music, haptics } from './music.js';
import { ghostFor, encodeGhost, decodeGhost } from './ghost.js';
import { buildScenario } from './scenario.js';
import { formatTime } from './ui.js';

const $ = (id) => document.getElementById(id);

function boot() {
  const ui = new UI();
  const sound = new Sound();
  const input = new Input();
  const game = new Game($('game'), ui, sound, input);

  // touch controls
  input.bindDpad($('dpad'), $('btnLeft'), $('btnRight'));
  input.bindButton($('btnDown'), 'down');
  input.bindButton($('btnJump'), 'jump');
  input.bindTouchpad($('touchpad'), $('stick'), $('knob'));
  // phone controls: 'buttons' (default, big visible buttons) or 'swipe'
  let ctlMode = 'buttons';
  try { ctlMode = localStorage.getItem('goatup.controls.v2') || 'buttons'; } catch (e) { /* storage off */ }
  const paintCtl = () => { $('app').classList.toggle('swipe', ctlMode === 'swipe'); $('ctlModeBtn').textContent = ctlMode === 'swipe' ? 'Controls: Swipe' : 'Controls: Buttons'; };
  paintCtl();

  // show touch buttons on touch screens, keyboard hints elsewhere
  const app = $('app');
  const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  app.classList.toggle('touch', coarse || 'ontouchstart' in window);
  window.addEventListener('touchstart', () => app.classList.add('touch'), { passive: true, once: true });

  const music = new Music(sound);
  game.music = music;
  // sound can only start after the first tap; then the menu theme begins
  input.onAny = () => { sound.unlock(); if (!music.theme) music.play(game.mode === 'menu' ? 'menu' : game.scenario.placeId); };
  document.addEventListener('pointerdown', () => { sound.unlock(); if (!music.theme) music.play(game.mode === 'menu' ? 'menu' : game.scenario.placeId); }, { capture: true });
  input.onPause = () => { if (game.mode === 'paused') game.resume(); else game.pause(); };

  const click = (id, fn) => $(id).addEventListener('click', () => { sound.unlock(); sound.play('click'); fn(); });
  click('playBtn', () => game.start());
  const store = new StoreUI(game, sound);
  click('storeBtn', () => store.open());
  click('storeClose', () => { store.close(); ui.setBest(game.bestHere(), game.levelIndex, game.progress); ui.show('menu'); });
  click('ctlModeBtn', () => { ctlMode = ctlMode === 'swipe' ? 'buttons' : 'swipe'; try { localStorage.setItem('goatup.controls.v2', ctlMode); } catch (e) { /* storage off */ } paintCtl(); input.clearTouch(); });
  // difficulty and speed pickers (main menu and pause menu)
  const segs = document.querySelectorAll('.seg[data-setting]');
  const paintSegs = () => segs.forEach((seg) => {
    const cur = game.settings[seg.dataset.setting];
    seg.querySelectorAll('button').forEach((b) => { const on = b.dataset.value === cur; b.classList.toggle('on', on); b.setAttribute('aria-checked', String(on)); });
  });
  segs.forEach((seg) => seg.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    sound.unlock(); sound.play('click');
    game.setSetting(seg.dataset.setting, b.dataset.value);
    paintSegs();
  })));
  paintSegs();
  // ---- daily goals, streak and achievements ----
  ui.goals = game.goals;
  ui.setBest(game.bestHere(), game.levelIndex, game.progress);
  const paintGoals = () => {
    const G = game.goals, st = G.streak();
    const best = Math.max(G.d.best, st);
    $('streakNum').textContent = `${st}-day streak`;
    $('streakNote').textContent = st === 0 ? 'Climb today to start a streak'
      : !G.playedToday() ? 'Climb today to keep it going!'
      : best > st ? `Your best is ${best} days. Come back tomorrow!` : `Come back tomorrow to make it ${st + 1} days!`;
    $('streakBox').classList.toggle('cold', st === 0);
    const list = $('goalList'); list.innerHTML = '';
    for (const g of G.list()) {
      const li = document.createElement('li'); li.className = g.done ? 'done' : '';
      const top = document.createElement('div'); top.className = 'g-top';
      const t = document.createElement('span'); t.textContent = g.text;
      const r = document.createElement('b'); r.textContent = g.done ? 'Done' : `+3`; if (!g.done) r.className = 'gem-reward';
      top.append(t, r);
      const bar = document.createElement('div'); bar.className = 'g-bar';
      const fill = document.createElement('i'); fill.style.width = `${Math.min(100, (g.have / g.target) * 100)}%`;
      bar.append(fill);
      const n = document.createElement('small'); n.textContent = g.done ? '' : `${Math.min(g.have, g.target).toLocaleString('en-US')} / ${g.target.toLocaleString('en-US')}`;
      li.append(top, bar, n); list.append(li);
    }
    const grid = $('achGrid'); grid.innerHTML = '';
    const ach = G.achList();
    $('achCount').textContent = `${ach.filter((a) => a.got).length} / ${ach.length}`;
    for (const a of ach) {
      const li = document.createElement('li'); li.className = a.got ? 'got' : '';
      const i = document.createElement('span'); i.className = 'a-icon'; i.textContent = a.got ? a.icon : '🔒';
      const nm = document.createElement('b'); nm.textContent = a.name;
      const ds = document.createElement('small'); ds.textContent = a.desc;
      li.append(i, nm, ds); grid.append(li);
    }
  };
  click('goalsBtn', () => { paintGoals(); ui.show('goals'); });
  click('goalsClose', () => { ui.setBest(game.bestHere(), game.levelIndex, game.progress); ui.show('menu'); });
  click('settingsBtn', () => ui.show('settings'));
  click('settingsClose', () => ui.show('menu'));
  click('tutorialBtn', () => { setTutorialDone(false); game.toMenu(); game.start(); });
  click('howBtn', () => ui.show('how'));
  click('howClose', () => ui.show(game.mode === 'menu' ? 'menu' : null));
  click('pauseBtn', () => game.pause());
  click('resumeBtn', () => game.resume());
  click('restartBtn', () => game.start());
  click('menuBtn', () => game.toMenu());
  const mp = new MultiUI(game, ui, sound);
  click('mpBtn', () => mp.open());
  // live multiplayer needs the game to be its own web page (not shown inside another page)
  if (window.top !== window) $('mpBtn').classList.add('hidden');
  click('quickBtn', () => mp.quick());
  click('createBtn', () => mp.create());
  click('joinBtn', () => mp.join($('codeInput').value));
  click('inviteBtn', () => mp.invite());
  click('mpGo', () => mp.startRace());
  click('mpBack', () => { if (mp.net) mp.leave(); else { ui.setBest(game.bestHere(), game.levelIndex, game.progress); ui.show('menu'); } });
  const roomFromLink = () => { const m = location.hash.match(/[#&]room=([A-Za-z0-9]{5})/); if (m && !mp.net) { mp.open(); $('codeInput').value = m[1].toUpperCase(); mp.join(m[1]); } };
  click('againBtn', () => {
    const a = $('againBtn').dataset.action;
    if (a === 'lobby') mp.backToLobby(); else if (a === 'next') game.nextLevel(); else game.start();
  });
  click('replayBtn', () => game.start());
  click('raceBtn', () => game.raceGhost());
  click('lvPrev', () => game.changeLevel(-1));
  click('lvNext', () => game.changeLevel(1));
  click('resMenuBtn', () => game.toMenu());
  const soundBtn = $('soundBtn');
  const paintSound = () => { soundBtn.textContent = sound.on ? 'Sounds on' : 'Sounds off'; soundBtn.setAttribute('aria-pressed', String(sound.on)); };
  const musicBtn = $('musicBtn'), vibeBtn = $('vibeBtn');
  const paintMusic = () => { musicBtn.textContent = music.on ? 'Music on' : 'Music off'; musicBtn.setAttribute('aria-pressed', String(music.on)); };
  const paintVibe = () => { vibeBtn.textContent = haptics.on ? 'Vibration on' : 'Vibration off'; vibeBtn.setAttribute('aria-pressed', String(haptics.on)); };
  paintMusic(); paintVibe();
  if (!haptics.supported()) vibeBtn.classList.add('hidden');
  musicBtn.addEventListener('click', () => { sound.unlock(); music.toggle(); paintMusic(); sound.play('click'); });
  vibeBtn.addEventListener('click', () => { haptics.toggle(); paintVibe(); sound.play('click'); });
  paintSound();
  soundBtn.addEventListener('click', () => { sound.unlock(); sound.toggle(); paintSound(); sound.play('click'); });

  // phones held sideways: the game needs an upright screen, so pause and ask to turn it
  const sideways = window.matchMedia('(orientation: landscape) and (max-height: 500px)');
  const onTurn = () => { if (sideways.matches) game.pause(); };
  if (sideways.addEventListener) sideways.addEventListener('change', onTurn); else if (sideways.addListener) sideways.addListener(onTurn);
  onTurn();

  // pause automatically when the app goes to the background
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { game.pause(); if (sound.ctx) sound.ctx.suspend(); } else if (sound.ctx) sound.ctx.resume();
  });
  // stop long-press menus and double-tap zoom on the game area
  app.addEventListener('contextmenu', (e) => e.preventDefault());
  app.addEventListener('dblclick', (e) => e.preventDefault());

  // ---- challenge a friend: share a link that carries your ghost and mountain ----
  let challenge = null;
  const showChallenge = () => {
    $('challengeBox').classList.toggle('hidden', !challenge);
    if (!challenge) return;
    const sc = buildScenario(challenge.placeId, challenge.seasonId, challenge.weatherId);
    const who = challenge.name || 'A friend';
    $('challengeText').textContent = `${who} challenged you! Beat ${formatTime(challenge.time, true)} on ${sc.place} · ${sc.season} · ${sc.weather}`;
  };
  const readHash = async () => {
    const m = location.hash.match(/[#&]c=([A-Za-z0-9_-]+)/);
    challenge = m ? await decodeGhost(m[1]) : null;
    showChallenge();
  };
  readHash();
  window.addEventListener('hashchange', () => { readHash(); roomFromLink(); });
  click('acceptBtn', () => { if (challenge) game.start(challenge); });
  click('challengeBtn', async () => {
    const g = ghostFor(game.levelIndex);
    if (!g) return;
    const url = `${location.origin}${location.pathname}#c=${await encodeGhost(g)}`;
    const text = `Can you beat my ${formatTime(g.time, true)} in GOAT UP!? Race my ghost goat:`;
    const btn = $('challengeBtn');
    try {
      if (navigator.share && app.classList.contains('touch')) { await navigator.share({ title: 'GOAT UP! challenge', text, url }); return; }
      await navigator.clipboard.writeText(`${text} ${url}`);
      btn.textContent = 'Link copied!';
    } catch (e) {
      if (e && e.name === 'AbortError') return;   // closed the share sheet
      const box = $('shareLink'); box.value = url; box.classList.remove('hidden'); box.select();
      btn.textContent = 'Copy the link below';
    }
  });

  ui.show('menu');
  roomFromLink();
  window.__goat = game;
  window.__mp = mp; // handy for testing in the browser console
}

// Wait for the fonts so canvas text uses them, but never wait long
const fontsReady = document.fonts ? Promise.race([
  Promise.all([document.fonts.load('24px "Lilita One"'), document.fonts.load('800 12px "Nunito"')]),
  new Promise((r) => setTimeout(r, 1500)),
]) : Promise.resolve();
fontsReady.catch(() => {}).then(boot);
