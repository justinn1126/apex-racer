// All menus: main, race setup, garage, settings, help, pause and results.
import { save, persist, CARS, COLORS } from './save.js';
import { TRACKS } from './tracks.js';
import { PARTS, DRIVETRAINS } from './sim.js';
import { tune } from './garage.js';
import { LENGTHS } from './drag.js';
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
      ['Championship', go(() => hooks.championship())], ['Quick Race', go(menu.tracks)], ['Drag Race', go(menu.drag)], ['Henry Hudson Parkway', go(menu.parkway)], ['Inwood Free Roam', go(() => hooks.roam())], ['Time Trial', go(() => menu.tracks(true))],
      ['Garage', go(menu.garage)], ['Tuning', go(menu.tuning)], ['Settings', go(() => menu.settings(menu.main))], ['How to Play', go(menu.help)]]);
  },
  tracks(trial) {
    show(trial ? 'TIME TRIAL' : 'QUICK RACE', trial ? 'Race the clock and your own ghost.' : '', [
      ...TRACKS.map((t, i) => [`${t.name}${save.best[i] ? '  ·  best ' + time(save.best[i]) : ''}`, go(() => hooks.start(i, trial ? 'trial' : 'race'))]), ['Back', go(menu.main)]], menu.main);
  },
  parkway() {
    const best = k => save.best[k] ? '  ·  best ' + time(save.best[k]) : '';
    show('HENRY HUDSON PARKWAY', 'The real route at true length, about 12 miles. Scenery and heights are approximate.\nMap data © OpenStreetMap contributors', [
      ['Race Northbound' + best('hhpN'), go(() => hooks.parkway('N'))], ['Race Southbound' + best('hhpS'), go(() => hooks.parkway('S'))],
      ['Free Drive Northbound', go(() => hooks.parkway('N', true))], ['Free Drive Southbound', go(() => hooks.parkway('S', true))], ['Back', go(menu.main)]], menu.main);
  },
  drag() {
    show('DRAG RACE', 'Hold gas during the countdown and launch with revs at 55–80%.\nShift when the readout turns red: E, RB or the SHIFT button. Nitro still works.', [
      ...LENGTHS.map(([name], i) => [`${name}${save.drag[i] ? '  ·  best ' + time(save.drag[i]) : ''}`, go(() => hooks.drag(i))]),
      [`Shifting: ${save.dragShift}`, () => { save.dragShift = save.dragShift === 'Manual' ? 'Automatic' : 'Manual'; persist(); const s = sel; menu.drag(); sel = s; mark(); }],
      ['Back', go(menu.main)]], menu.main);
  },
  garage() {
    const redraw = fn => () => { const s = sel; fn(); persist(); menu.garage(); sel = s; mark(); };
    const c = CARS[save.car], t = tune(c, save.setup), d = DRIVETRAINS[save.car];
    show('GARAGE', `${c.name} · ${c.body}\nTop ${Math.round(t.top * 2.237)} mph · power ${Math.round(t.accel)} · grip ${t.grip.toFixed(2)}\nSim: ${d.drive}, ${d.aspiration.toLowerCase()} ${d.cyl}-cyl, ${d.mass} kg, ${d.torque} Nm`, [
      ...CARS.map((k, i) => [`${k.name}  ·  ${Math.round(k.top * 2.237)} mph${save.car === i ? '  ✓' : ''}`, redraw(() => save.car = i)]),
      [`Paint: ${COLORS[save.color][0]}`, redraw(() => save.color = (save.color + 1) % COLORS.length)], ['Back', go(menu.main)]], menu.main);
  },
  tuning() {
    const items = Object.entries(PARTS).map(([part, options]) => [`${part[0].toUpperCase() + part.slice(1)}: ${save.setup[part]}`, () => {
      const list = Object.keys(options); save.setup[part] = list[(list.indexOf(save.setup[part]) + 1) % list.length]; persist(); const s = sel; menu.tuning(); sel = s; mark();
    }]);
    const t = tune(CARS[save.car], save.setup);
    show('TUNING', `${CARS[save.car].name}: top ${Math.round(t.top * 2.237)} mph · power ${Math.round(t.accel)} · grip ${t.grip.toFixed(2)}\nSlicks are fastest when dry and poor in rain. Short gearing accelerates harder; long gearing goes faster. Rivals match part of your upgrades.`, [...items, ['Back', go(menu.main)]], menu.main);
  },
  settings(ret) {
    const cycle = (key, list) => () => { save[key] = list[(list.indexOf(save[key]) + 1) % list.length]; persist(); volume(); hooks.apply(); const s = sel; menu.settings(ret); sel = s; mark(); };
    const flag = (label, key) => [`${label}: ${save[key] ? 'On' : 'Off'}`, cycle(key, [false, true])];
    show('SETTINGS', 'Handling, gearbox and weather changes apply from the next race.', [
      [`Handling: ${save.physics}`, cycle('physics', ['Original', 'Sim'])], [`Gearbox: ${save.gearbox}`, cycle('gearbox', ['Automatic', 'Manual'])],
      [`Weather: ${save.weather}`, cycle('weather', ['Track', 'Dynamic', 'Clear', 'Rain', 'Snow'])], flag('Damage', 'damage'), flag('Traction control', 'tc'), flag('ABS', 'abs'), flag('Stability control', 'stability'),
      [`Graphics: ${save.quality}`, cycle('quality', ['Low', 'Medium', 'High'])], [`Difficulty: ${save.difficulty}`, cycle('difficulty', ['Easy', 'Normal', 'Hard'])],
      [`Laps: ${save.laps}`, cycle('laps', [2, 3, 5])], [`Volume: ${save.volume}%`, cycle('volume', [0, 30, 70, 100])], [`Music: ${save.music}%`, cycle('music', [0, 25, 50, 80])], ['Back', go(ret)]], ret);
  },
  help() {
    show('HOW TO PLAY', 'Drift through corners to charge nitro, then burn it on the straights.\n\nXBOX: left stick steer · RT gas · LT brake · A or X handbrake · B nitro · LB/RB gears (manual) · D-pad left lights · Y camera · View reset · Menu pause\n\nKEYBOARD: arrows or WASD drive · Space handbrake · Shift nitro · Q/E gears (manual) · L lights · C camera · R reset · P pause\n\nTOUCH: on-screen buttons', [['Back', go(menu.main)]], menu.main);
  },
  pause() { show('PAUSED', '', [['Resume', hooks.resume], ['Restart', hooks.restart], ['Settings', go(() => menu.settings(menu.pause))], ['Quit', go(hooks.quit)]], hooks.resume); },
  results(title, text, next) { sel = 0; show(title, text, [...(next ? [next] : []), ['Race Again', hooks.restart], ['Main Menu', go(hooks.quit)]]); }
};
