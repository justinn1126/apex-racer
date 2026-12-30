// All menus: main, race setup, garage, settings, help, pause and results.
import { save, persist, CARS, COLORS } from './save.js';
import { TRACKS } from './tracks.js';
import { init as audioInit, volume } from './audio.js';
const el = document.getElementById('menu');
let sel = 0, hooks, back = null;
function show(title, text, items, goBack) {
  back = goBack; el.hidden = false; el.innerHTML = '';
  const add = (tag, t) => { const n = document.createElement(tag); n.textContent = t; el.append(n); return n; };
  add(title === 'APEX RACER' ? 'h1' : 'h2', title); if (text) add('p', text);
  items.forEach(([label, fn, off], i) => { const b = add('button', label); b.disabled = !!off; b.onclick = () => { audioInit(); sel = i; fn(); }; });
  sel = Math.min(sel, items.length - 1); mark();
}
function mark() { const b = el.querySelectorAll('button'); b.forEach((n, i) => n.classList.toggle('sel', i === sel)); b[sel]?.scrollIntoView({ block: 'nearest' }); }
const go = fn => () => { sel = 0; fn(); };
const time = s => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`;
export const menu = {
  time,
  init(h) { hooks = h; },
  get open() { return !el.hidden; },
  hide() { el.hidden = true; },
  navigate(hit) {
    const b = [...el.querySelectorAll('button')];
    for (const d of ['up', 'down']) if (hit[d] && b.length) { do sel = (sel + (d === 'up' ? b.length - 1 : 1)) % b.length; while (b[sel].disabled); mark(); }
    if (hit.ok) { audioInit(); b[sel]?.click(); } else if ((hit.back || hit.pause) && back) go(back)();
  },
  main() {
    show('APEX RACER', `Championship points: ${save.points}`, [
      ['Championship', go(() => hooks.championship())], ['Quick Race', go(menu.tracks)], ['Time Trial', go(() => menu.tracks(true))],
      ['Garage', go(menu.garage)], ['Settings', go(() => menu.settings(menu.main))], ['How to Play', go(menu.help)]]);
  },
  tracks(trial) {
    show(trial ? 'TIME TRIAL' : 'QUICK RACE', trial ? 'Race the clock and your own ghost.' : '', [
      ...TRACKS.map((t, i) => [`${t.name}${save.best[i] ? '  ·  best ' + time(save.best[i]) : ''}`, go(() => hooks.start(i, trial ? 'trial' : 'race'))]), ['Back', go(menu.main)]], menu.main);
  },
  garage() {
    const redraw = fn => () => { const s = sel; fn(); persist(); menu.garage(); sel = s; mark(); };
    const c = CARS[save.car];
    show('GARAGE', `${c.name}: top speed ${Math.round(c.top * 3.6)} km/h · acceleration ${c.accel} · grip ${Math.round(c.grip * 100)}`, [
      ...CARS.map((k, i) => [save.points >= k.unlock ? `${k.name}${save.car === i ? '  ✓' : ''}` : `${k.name} (needs ${k.unlock} points)`, redraw(() => save.car = i), save.points < k.unlock]),
      [`Paint: ${COLORS[save.color][0]}`, redraw(() => save.color = (save.color + 1) % COLORS.length)], ['Back', go(menu.main)]], menu.main);
  },
  settings(ret) {
    const cycle = (key, list) => () => { save[key] = list[(list.indexOf(save[key]) + 1) % list.length]; persist(); volume(); hooks.apply(); const s = sel; menu.settings(ret); sel = s; mark(); };
    show('SETTINGS', '', [
      [`Graphics: ${save.quality}`, cycle('quality', ['Low', 'Medium', 'High'])], [`Difficulty: ${save.difficulty}`, cycle('difficulty', ['Easy', 'Normal', 'Hard'])],
      [`Laps: ${save.laps}`, cycle('laps', [2, 3, 5])], [`Volume: ${save.volume}%`, cycle('volume', [0, 30, 70, 100])], [`Music: ${save.music}%`, cycle('music', [0, 25, 50, 80])], ['Back', go(ret)]], ret);
  },
  help() {
    show('HOW TO PLAY', 'Drift through corners to charge nitro, then burn it on the straights.\n\nXBOX: left stick steer · RT gas · LT brake · A or X drift · B or RB nitro · Y camera · View reset · Menu pause\n\nKEYBOARD: arrows or WASD drive · Space drift · Shift nitro · C camera · R reset · P pause\n\nTOUCH: on-screen buttons', [['Back', go(menu.main)]], menu.main);
  },
  pause() { show('PAUSED', '', [['Resume', hooks.resume], ['Restart', hooks.restart], ['Settings', go(() => menu.settings(menu.pause))], ['Quit', go(hooks.quit)]], hooks.resume); },
  results(title, text, next) { sel = 0; show(title, text, [...(next ? [next] : []), ['Race Again', hooks.restart], ['Main Menu', go(hooks.quit)]]); }
};
