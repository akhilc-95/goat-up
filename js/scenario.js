// ============================================================
// Scenarios: every climb picks a random PLACE, SEASON and WEATHER,
// so the mountain looks and feels different each time.
//   4 places x 3 seasons x up to 5 weathers.
// A place has two colour zones (lower slopes and upper slopes).
// Seasons and weather adjust those colours and add effects:
//   Spring: fresh greens, blossom petals
//   Autumn: golden grass, orange trees, falling leaves
//   Winter: snow on every ledge, slippery footing, snowflakes
//   Rain: grey sky, rain streaks, thunder flashes, slippery ledges
//   Night: dark sky, moon and stars
// To add a place: copy one entry in PLACES and change its colours.
// ============================================================
import { mixColor } from './rng.js';

export const PLACES = {
  alpine: {
    name: 'Alpine Valley', flora: 'pine', rain: true,
    zones: [
      { name: 'Green Hills', from: 0, skyTop: '#62afe6', skyBottom: '#ffe2b0', far: '#9db7d8', mid: '#7f9fbd', near: '#6f9c70', pine: '#356b4c', pillar: '#6c8e7a',
        grass: '#86c84e', grassDark: '#4f9330', grassTip: '#b8e36c', rock: '#a07e5d', rockDark: '#5c432f', rockLight: '#c9a882', flowers: ['#ffffff', '#ffd84a', '#ff8fb1', '#b7a3ff'] },
      { name: 'Rocky Ridge', from: 2800, skyTop: '#4d82cc', skyBottom: '#f9c597', far: '#a9a5c9', mid: '#8f8cb0', near: '#8b7c76', pine: '#4d5866', pillar: '#87808a',
        grass: '#9fb85e', grassDark: '#647c34', grassTip: '#cfd98a', rock: '#a39181', rockDark: '#544640', rockLight: '#cfbfae', flowers: ['#ffffff', '#f6c94a'] },
    ],
  },
  canyon: {
    name: 'Red Canyon', flora: 'cactus', rain: false,
    zones: [
      { name: 'Sandstone Steps', from: 0, skyTop: '#5ba7e0', skyBottom: '#ffd9a8', far: '#d9a088', mid: '#c4785a', near: '#b8664a', pine: '#4f8a4a', pillar: '#b8664a',
        grass: '#c9b25a', grassDark: '#8a7330', grassTip: '#e8d68a', rock: '#c8724a', rockDark: '#7a3a24', rockLight: '#eab08a', flowers: ['#ffd84a', '#ff7a5a', '#ffffff'] },
      { name: 'Red Mesa', from: 2800, skyTop: '#4a8ed6', skyBottom: '#ffc890', far: '#c98f80', mid: '#b06a56', near: '#9a5a48', pine: '#5a7a46', pillar: '#a65a44',
        grass: '#b8a050', grassDark: '#7a6028', grassTip: '#e0c880', rock: '#b0604a', rockDark: '#64301e', rockLight: '#e09a78', flowers: ['#ffd84a'] },
    ],
  },
  glacier: {
    name: 'Glacier Peaks', flora: 'pine', rain: true, snowHigh: true,
    zones: [
      { name: 'Ice Foothills', from: 0, skyTop: '#6ab8ea', skyBottom: '#e6f4ff', far: '#b8d0ea', mid: '#90b4d8', near: '#7aa0c0', pine: '#2f5a5a', pillar: '#8fb0cc',
        grass: '#7fc4a0', grassDark: '#3f8a70', grassTip: '#c8f0d8', rock: '#8aa4b8', rockDark: '#3e5668', rockLight: '#d4e6f2', flowers: ['#ffffff', '#a8d8ff'] },
      { name: 'Glacier Crown', from: 2800, skyTop: '#4a8ed0', skyBottom: '#d8ecff', far: '#c8daf0', mid: '#a0bede', near: '#8aaccc', pine: '#2a4a56', pillar: '#a8c4dc',
        grass: '#d8ecf8', grassDark: '#9ab8d4', grassTip: '#ffffff', rock: '#9ab4c8', rockDark: '#46607a', rockLight: '#e4f0fa', flowers: ['#ffffff'] },
    ],
  },
  jade: {
    name: 'Jade Mountains', flora: 'round', rain: true,
    zones: [
      { name: 'Bamboo Mist', from: 0, skyTop: '#7cc0d8', skyBottom: '#f0f4dc', far: '#a8c8c0', mid: '#80aaa0', near: '#5e9a7e', pine: '#2e7a52', pillar: '#6a9a88',
        grass: '#5cc070', grassDark: '#2a8048', grassTip: '#a8ec98', rock: '#7a8a7a', rockDark: '#3a4a40', rockLight: '#b8c8b4', flowers: ['#ff8fb1', '#ffffff', '#ffd84a'] },
      { name: 'Jade Pinnacles', from: 2800, skyTop: '#6ab0cc', skyBottom: '#f4e8d4', far: '#b4c4d0', mid: '#8aa4b0', near: '#6a8a8a', pine: '#2a6a5a', pillar: '#7a9a9a',
        grass: '#6ab87a', grassDark: '#2f7a56', grassTip: '#b0e8a8', rock: '#8a8f88', rockDark: '#3e4844', rockLight: '#c4ccc4', flowers: ['#ff8fb1', '#ffffff'] },
    ],
  },
};

export const SEASONS = {
  spring: { name: 'Spring', ambient: 'petals' },
  autumn: { name: 'Autumn', ambient: 'leaves' },
  winter: { name: 'Winter', ambient: 'snow' },
};

export const WEATHERS = {
  clear:   { name: 'Clear skies', grip: 1 },
  sunset:  { name: 'Sunset', grip: 1 },
  night:   { name: 'Starry night', grip: 1 },
  rain:    { name: 'Rain', grip: 0.7 },
  snowing: { name: 'Snowfall', grip: 0.75 },
};

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export function randomScenario(force = {}) {
  const placeId = force.place || pick(Object.keys(PLACES));
  const seasonId = force.season || pick(Object.keys(SEASONS));
  const place = PLACES[placeId];
  let options = ['clear', 'clear', 'sunset', 'night'];
  if (seasonId === 'winter') options.push('snowing', 'snowing');
  else if (place.rain) options.push('rain', 'rain');
  const weatherId = force.weather || pick(options);
  return buildScenario(placeId, seasonId, weatherId);
}

export function buildScenario(placeId, seasonId, weatherId) {
  const place = PLACES[placeId], season = SEASONS[seasonId], weather = WEATHERS[weatherId];
  const zones = place.zones.map((z) => ({ ...z, flowers: [...z.flowers] }));
  for (const z of zones) {
    if (seasonId === 'spring') {
      z.grass = mixColor(z.grass, '#8fe05a', 0.25); z.grassTip = mixColor(z.grassTip, '#d8ff9a', 0.3);
      z.flowers = [...z.flowers, '#ffb6d9', '#ff8fb1', '#ffffff'];
      z.blossom = true;
    } else if (seasonId === 'autumn') {
      z.grass = mixColor(z.grass, '#d9a23a', 0.6); z.grassDark = mixColor(z.grassDark, '#9a5a1a', 0.6); z.grassTip = mixColor(z.grassTip, '#f3cf6a', 0.6);
      z.pine = mixColor(z.pine, '#b4532a', 0.55); z.pillar = mixColor(z.pillar, '#b08060', 0.25); z.near = mixColor(z.near, '#b07a40', 0.4);
      z.skyBottom = mixColor(z.skyBottom, '#ffc98a', 0.3);
      z.flowers = ['#ffb02e', '#e2463a', '#fff2c0'];
    } else if (seasonId === 'winter') {
      z.grass = '#f4f8ff'; z.grassDark = '#b9c9e6'; z.grassTip = '#ffffff';
      z.pine = mixColor(z.pine, '#24403c', 0.4); z.near = mixColor(z.near, '#e8f0fa', 0.55); z.mid = mixColor(z.mid, '#eef4fb', 0.4);
      z.skyTop = mixColor(z.skyTop, '#9fc3e6', 0.35); z.skyBottom = mixColor(z.skyBottom, '#eef4ff', 0.5);
      z.snowy = true;
    }
    if (place.snowHigh && z.from > 0) z.snowy = true;
    if (weatherId === 'sunset') {
      z.skyTop = mixColor(z.skyTop, '#4b4a9a', 0.6); z.skyBottom = mixColor(z.skyBottom, '#ff9a6a', 0.6);
      z.far = mixColor(z.far, '#c08aa8', 0.35); z.mid = mixColor(z.mid, '#9a6a8a', 0.3);
    } else if (weatherId === 'night') {
      z.skyTop = '#0b1836'; z.skyBottom = mixColor('#2d3f6e', z.skyBottom, 0.15);
      for (const k of ['far', 'mid', 'near', 'pillar', 'pine']) z[k] = mixColor(z[k], '#1a2340', 0.55);
    } else if (weatherId === 'rain') {
      z.skyTop = mixColor(z.skyTop, '#5f6f80', 0.65); z.skyBottom = mixColor(z.skyBottom, '#a8b4c0', 0.6);
      for (const k of ['far', 'mid', 'near']) z[k] = mixColor(z[k], '#8090a0', 0.3);
    } else if (weatherId === 'snowing') {
      z.skyTop = mixColor(z.skyTop, '#8aa0b8', 0.5); z.skyBottom = mixColor(z.skyBottom, '#e4ecf4', 0.5);
    }
  }
  let ambient = season.ambient;
  if (weatherId === 'rain') ambient = 'rain';
  if (weatherId === 'snowing') ambient = 'snow';
  if (placeId === 'canyon' && seasonId !== 'winter' && weatherId !== 'rain') ambient = seasonId === 'autumn' ? 'leaves' : 'sand';
  const grip = Math.min(weather.grip, seasonId === 'winter' ? 0.75 : 1);
  return {
    placeId, seasonId, weatherId, zones, ambient, grip,
    flora: place.flora,
    night: weatherId === 'night', rain: weatherId === 'rain', sunset: weatherId === 'sunset', clear: weatherId === 'clear',
    label: `${place.name} · ${season.name} · ${weather.name}`,
    place: place.name, season: season.name, weather: weather.name,
    slippery: grip < 1,
  };
}
