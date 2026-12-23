// ============================================================
// Screens and the in-game HUD (heads-up display). These are regular
// web page elements layered over the game canvas, so text stays crisp.
// ============================================================
import { FOOD, FOOD_HELP, RANKS, MOUNTAIN, METRES_PER_UNIT, LEVELS, HEARTS, LEVEL_DIAMONDS } from './config.js';
import { foodSprite } from './scenery.js';
import { drawHornIcon } from './goatArt.js';
import { ghostFor } from './ghost.js';

const $ = (id) => document.getElementById(id);

export class UI {
  constructor() {
    this.el = {
      app: $('app'), hud: $('hud'), alt: $('altVal'), zone: $('zoneName'), timer: $('timer'), score: $('scoreVal'),
      combo: $('combo'), boosts: $('boosts'), trackYou: $('trackYou'), trackBest: $('trackBest'), trackFill: $('trackFill'),
      banner: $('banner'), countdown: $('countdown'), rankName: $('rankName'),
      hearts: $('hearts'), hazardTag: $('hazardTag'), hazardText: $('hazardText'), hazardBar: $('hazardBar'), hurt: $('hurtFlash'),
    };
    this.last = {};
    this.screens = ['menu', 'how', 'pause', 'results', 'store', 'multi', 'settings', 'goals'];
    this.buildLegend();
    this.buildTrack();
  }

  show(id) {
    this.current = id;
    for (const s of this.screens) $(s).classList.toggle('hidden', s !== id);
    const shown = id ? $(id) : null;
    if (shown) {
      const first = shown.querySelector('button');
      if (first) setTimeout(() => first.focus({ preventScroll: true }), 30);
    }
  }
  hud(on) { this.el.hud.classList.toggle('hidden', !on); }

  setRank(rankId, levelIndex = 0) {
    const r = RANKS[rankId];
    this.el.rankName.textContent = `Lv ${levelIndex + 1} · ${r.name}`;
    paintHorn($('rankIcon'), rankId);
  }

  setScenario(sc) {
    $('scenarioLine').textContent = `Next: ${sc.place} · ${sc.season} · ${sc.weather}`;
  }

  flashHurt() {
    const h = this.el.hurt;
    h.classList.remove('on'); void h.offsetWidth; h.classList.add('on');
  }

  buildTrack() {
    const t = $('ticks');
    const n = Math.floor(MOUNTAIN.summit / MOUNTAIN.checkpointEvery);
    let html = '';
    for (let i = 1; i <= n; i++) {
      const f = (i * MOUNTAIN.checkpointEvery) / MOUNTAIN.summit;
      if (f < 0.97) html += `<i style="bottom:${(f * 100).toFixed(1)}%"></i>`;
    }
    t.innerHTML = html;
  }

  buildLegend() {
    const list = $('foodList');
    list.innerHTML = '';
    for (const key of Object.keys(FOOD)) {
      const li = document.createElement('li');
      const img = foodSprite(key, 2);
      const c = document.createElement('canvas');
      c.width = 72; c.height = 72;
      c.getContext('2d').drawImage(img, 0, 0, 72, 72);
      const txt = document.createElement('div');
      const b = document.createElement('b'); b.textContent = FOOD[key].name;
      const s = document.createElement('span'); s.textContent = FOOD_HELP[key];
      txt.append(b, s);
      li.append(c, txt);
      list.append(li);
    }
  }

  // Update only what changed, to keep the page fast on phones
  set(key, el, value, prop = 'textContent') {
    if (this.last[key] === value) return;
    this.last[key] = value;
    el[prop] = value;
  }

  update(d) {
    const e = this.el;
    if (this.last.hearts !== d.hearts) {
      const lost = this.last.hearts !== undefined && d.hearts < this.last.hearts;
      this.last.hearts = d.hearts;
      e.hearts.innerHTML = Array.from({ length: d.maxHearts || HEARTS }, (_, i) => `<i class="${i < d.hearts ? '' : 'lost'}${lost && i === d.hearts ? ' pop' : ''}"></i>`).join('');
    }
    // mountain event warning / countdown
    const hz = d.hazard;
    let tag = '', cls = '';
    if (hz) {
      const left = Math.max(0, Math.ceil(hz.left));
      tag = hz.phase === 'warn' ? `${hz.name} in ${left}` : `${hz.name} · ${left}s`;
      cls = `hazard-tag ${hz.phase === 'warn' ? 'warn' : 'active'}${hz.good ? ' good' : ''}`;
      const total = hz.phase === 'warn' ? hz.warnTotal : hz.durTotal;
      e.hazardBar.style.setProperty('--p', total ? (hz.left / total).toFixed(3) : 1);
    }
    this.set('hzTxt', e.hazardText, tag);
    if (this.last.hzCls !== (cls || 'hazard-tag hidden')) { this.last.hzCls = cls || 'hazard-tag hidden'; e.hazardTag.className = this.last.hzCls; }
    this.set('gems', $('gemVal'), String(d.diamonds));
    this.set('alt', e.alt, Math.round(d.altitude).toLocaleString('en-US'));
    this.set('zone', e.zone, d.zone);
    this.set('timer', e.timer, formatTime(d.time, true));
    this.set('score', e.score, d.score.toLocaleString('en-US'));
    const comboTxt = d.combo >= 2 ? `Combo ×${d.combo}` : '';
    if (this.last.combo !== comboTxt) {
      this.last.combo = comboTxt;
      e.combo.textContent = comboTxt;
      e.combo.classList.toggle('on', !!comboTxt);
      if (comboTxt) { e.combo.classList.remove('pulse'); void e.combo.offsetWidth; e.combo.classList.add('pulse'); }
    }
    e.combo.style.setProperty('--left', d.comboLeft.toFixed(3));
    // boosts
    const bkey = d.boosts.map((b) => b.kind).join(',');
    if (this.last.boosts !== bkey) {
      this.last.boosts = bkey;
      e.boosts.innerHTML = d.boosts.map((b) => `<div class="boost ${b.kind}" data-k="${b.kind}"><span class="ring"></span><span>${BOOST_NAMES[b.kind]}</span></div>`).join('');
    }
    for (const b of d.boosts) {
      const node = e.boosts.querySelector(`[data-k="${b.kind}"] .ring`);
      if (node) node.style.setProperty('--p', (b.t / b.max).toFixed(3));
    }
    const pct = (v) => `${(Math.max(0, Math.min(1, v)) * 100).toFixed(2)}%`;
    this.set('you', e.trackYou.style, pct(d.progress), 'bottom');
    this.set('fill', e.trackFill.style, pct(d.progress), 'height');
    this.set('best', e.trackBest.style, pct(d.bestProgress), 'bottom');
  }

  banner(title, sub = '', cls = '') {
    const b = this.el.banner;
    b.innerHTML = '';
    const h = document.createElement('b'); h.textContent = title;
    b.append(h);
    if (sub) { const s = document.createElement('span'); s.textContent = sub; b.append(s); }
    b.className = 'banner ' + cls;
    void b.offsetWidth;
    b.classList.add('show');
    clearTimeout(this.bannerT);
    this.bannerT = setTimeout(() => b.classList.remove('show'), 2200);
  }

  countdown(text) {
    const c = this.el.countdown;
    if (!text) { c.className = 'countdown'; c.textContent = ''; return; }
    c.textContent = text;
    c.className = 'countdown';
    void c.offsetWidth;
    c.className = 'countdown show' + (text === 'GO!' ? ' go' : '');
  }

  results(s, progress) {
    const win = s.outcome === 'summit';
    $('resKicker').textContent = win ? 'Summit reached!' : (s.by === 'butt' ? 'Knocked out!' : 'Out of hearts');
    if (s.ghostRace) {
      const diff = Math.abs(s.ghostRace.theirs - s.time).toFixed(1);
      const who = s.ghostRace.friend ? 'your friend' : 'your ghost', Who = s.ghostRace.friend ? 'Your friend' : 'Your ghost';
      $('resKicker').textContent = !win ? `${Who} got away` : s.time < s.ghostRace.theirs ? `You beat ${who} by ${diff} s!` : `${Who} was ${diff} s faster`;
    }
    const friendRace = s.ghostRace && s.ghostRace.friend;
    $('raceBtn').textContent = friendRace ? 'Rematch' : 'Race your ghost';
    // keep the popup short: extra buttons only after reaching the summit
    $('raceBtn').classList.toggle('hidden', !win || (!friendRace && !ghostFor(s.levelIndex)));
    // challenge links only work when the game is its own web page (not shown inside another page)
    $('challengeBtn').classList.toggle('hidden', !win || !ghostFor(s.levelIndex) || window.top !== window);
    $('challengeBtn').textContent = 'Challenge a friend';
    $('shareLink').classList.add('hidden');
    $('resTime').textContent = win ? formatTime(s.time, true) : `${Math.round(metres(s.height)).toLocaleString('en-US')} m`;
    $('resBonusLbl').textContent = win ? 'Summit bonus' : 'Time climbed';
    $('resSaves').textContent = s.dodges;
    const lu = $('resLevelUp');
    lu.classList.toggle('hidden', !s.levelUp);
    if (s.levelUp) {
      $('resLevelText').textContent = `${RANKS[s.levelUp].name} horns unlocked`;
      paintHorn($('resHorn'), s.levelUp);
    }
    const hasNext = progress.level > s.levelIndex;
    gemProgress(progress.diamonds, $('resGemFill'), $('resGemText'), s.diamonds);
    $('againBtn').textContent = hasNext ? `Play level ${s.levelIndex + 2}` : win ? 'Climb again' : 'Try again';
    $('againBtn').dataset.action = hasNext ? 'next' : 'again';
    $('replayBtn').classList.toggle('hidden', !hasNext);
    const ea = $('resEagle');
    ea.classList.toggle('hidden', !win && !s.hits);
    ea.textContent = win ? (s.eagleSharper ? 'You are getting better, so black goats and events get a little fiercer next time.' : '') : 'The mountain eases off a little for your next try.';
    if (win && !s.eagleSharper) ea.classList.add('hidden');
    $('resTime').textContent = win ? formatTime(s.time, true) : $('resTime').textContent;
    $('resScore').textContent = s.score.toLocaleString('en-US');
    $('resFood').textContent = s.food;
    $('resCombo').textContent = s.bestCombo > 1 ? `×${s.bestCombo}` : '—';
    $('resFalls').textContent = s.bigFalls;
    $('resSaves').textContent = s.dodges;
    $('resBonus').textContent = win ? `+${s.bonus.toLocaleString('en-US')}` : formatTime(s.time, true);
    const badge = $('resBest');
    const msgs = [];
    if (s.newBestTime) msgs.push('New best time!');
    else if (s.newBestScore) msgs.push('New best score!');
    badge.textContent = msgs.join(' · ');
    badge.classList.toggle('hidden', msgs.length === 0 || !win);
    $('resPrev').classList.toggle('hidden', !win && !s.prevBest);
    $('resPrev').textContent = s.prevBest ? `Personal best: ${formatTime(s.prevBest.time, true)} · ${s.prevBest.score.toLocaleString('en-US')} pts` : 'First summit! Your times are saved on this device.';
    const lvBest = progress.best[s.levelIndex];
    $('resBestLbl').textContent = 'Best time';
    $('resBestVal').textContent = lvBest ? formatTime(lvBest.time, true) : '—';
    const breakdown = $('resFoodTypes');
    breakdown.classList.remove('hidden');
    breakdown.innerHTML = '';
    for (const key of Object.keys(FOOD)) {
      const n = s.foodByType[key] || 0;
      if (!n) continue;
      const span = document.createElement('span');
      const c = document.createElement('canvas'); c.width = 40; c.height = 40;
      c.getContext('2d').drawImage(foodSprite(key, 2), 0, 0, 40, 40);
      span.append(c, document.createTextNode(`×${n}`));
      breakdown.append(span);
    }
  }

  setBest(best, levelIndex = 0, progress = { unlocked: 0, diamonds: 0 }) {
    const unlocked = progress.unlocked;
    gemProgress(progress.diamonds, $('gemFill'), $('gemText'));
    $('bestLine').textContent = best ? `Your best here: ${formatTime(best.time, true)}` : '';
    if (this.goals) {
      const left = 3 - this.goals.doneCount(), badge = $('goalsBadge');
      badge.textContent = left > 0 ? String(left) : '';
      badge.classList.toggle('hidden', left <= 0);
    }
    const rank = LEVELS[levelIndex].rank;
    $('lvName').textContent = `Level ${levelIndex + 1}`;
    $('lvRank').textContent = RANKS[rank].name;
    paintHorn($('lvHorn'), rank);
    $('lvPrev').disabled = levelIndex <= 0;
    $('lvNext').disabled = levelIndex >= unlocked;
    $('lvNext').setAttribute('aria-label', levelIndex >= unlocked ? 'Next level (locked: collect more diamonds)' : 'Next level');
  }
}

const BOOST_NAMES = { speed: 'Speed', jump: 'Jump', float: 'Float' };

export function formatTime(t, tenths) {
  const m = Math.floor(t / 60), s = Math.floor(t % 60), d = Math.floor((t * 10) % 10);
  return `${m}:${String(s).padStart(2, '0')}${tenths ? '.' + d : ''}`;
}

function gemProgress(total, fill, text, gained) {
  let next = LEVEL_DIAMONDS.findIndex((n) => n > total);
  const got = gained ? `+${gained} this climb · ` : '';
  if (next === -1) { fill.style.width = '100%'; text.textContent = `${got}${total} diamonds · top level!`; return; }
  const prev = LEVEL_DIAMONDS[next - 1];
  fill.style.width = `${((total - prev) / (LEVEL_DIAMONDS[next] - prev)) * 100}%`;
  text.textContent = `${got}${total} / ${LEVEL_DIAMONDS[next]} to ${RANKS[LEVELS[next].rank].name.replace(' Goat', '')}`;
}

function paintHorn(c, rankId) {
  const g = c.getContext('2d');
  g.clearRect(0, 0, c.width, c.height);
  drawHornIcon(g, rankId, c.width);
}

export function metres(units) { return Math.max(0, units * METRES_PER_UNIT); }
