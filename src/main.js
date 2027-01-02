// Game loop: race rules, camera, weather, HUD, ghost and championship.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { AtmospherePass } from './render.js';
import { createWeather } from './weather.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildTrack, TRACKS, N, HALF } from './tracks.js';
import { Car, carModel, collide } from './car.js';
import { input, poll } from './input.js';
import { menu } from './menu.js';
import { save, persist, CARS, COLORS } from './save.js';
import { sfx, music, carAudio, rivals, virtualDrivetrain, silence, level } from './audio.js';
import { createCockpit } from './cockpit.js';
import { tune } from './garage.js';
import { buildInwood } from './inwood.js';
import { buildParkway } from './parkway.js';
import { buildStrip, createBox, gearbox, revLine, launch, LENGTHS } from './drag.js';
import { createEffects, damage } from './effects.js';

const V = THREE.Vector3, $ = id => document.getElementById(id);
// Some browsers (a console or TV browser short of graphics memory) refuse the first request for 3D
// graphics, so ask again for less before giving up.
let lightGraphics = false;
function createRenderer() {
  const attempts = [{ antialias: true, powerPreference: 'high-performance' }, { antialias: false }, { antialias: false, powerPreference: 'low-power', precision: 'mediump' }];
  for (const [i, options] of attempts.entries()) {
    try { const r = new THREE.WebGLRenderer({ canvas: $('view'), ...options }); lightGraphics = i > 0; return r; }
    catch { const fresh = $('view').cloneNode(); $('view').replaceWith(fresh); }
  }
  throw new Error('This browser would not start 3D graphics. Close every other tab, quit the browser completely, open it again and load only Apex Racer. If it still happens, restart the console or computer.');
}
const renderer = createRenderer();
addEventListener('webglcontextlost', e => { e.preventDefault(); dispatchEvent(new ErrorEvent('error', { message: 'The browser stopped the 3D graphics. Close other tabs and reload.' })); }, true);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(65, 1, .3, 2500);
const sun = new THREE.DirectionalLight(0xffffff, 3), hemi = new THREE.HemisphereLight(0xffffff, 0x333333, 1);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -50, right: 50, top: 50, bottom: -50, far: 300 }); sun.shadow.bias = -.0005;
scene.add(sun, sun.target, hemi);
const sky = new THREE.Mesh(new THREE.SphereGeometry(1800, 32, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, time: { value: 0 }, cover: { value: .5 }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunColor: { value: new THREE.Color() } },
  vertexShader: 'varying vec3 p; void main(){p=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader: `uniform vec3 top,low; uniform float time,cover; uniform vec3 sunDir,sunColor; varying vec3 p;
    float h(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}
    float n(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
    float fb(vec2 q){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*n(q);q*=2.1;a*=.5;}return s;}
    void main(){ vec3 d=normalize(p); float y=max(d.y,0.); vec3 c=mix(low,top,pow(y,.5)); float mu=max(dot(d,sunDir),0.); c+=sunColor*(pow(mu,6.)*.18+pow(mu,90.)*.5+smoothstep(.9994,.9998,mu)*9.);
      vec2 q=d.xz/(y+.15)*1.5+vec2(time*.01,0.); float k=smoothstep(1.-cover,1.3-cover,fb(q+fb(q)))*smoothstep(0.,.15,y);
      gl_FragColor=vec4(mix(c,mix(low,vec3(dot(low,vec3(.33))+.35),.6)*(.75+.5*fb(q*3.)),k*.85),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` }));
sky.renderOrder = -1; scene.add(sky);
const composer = new EffectComposer(renderer); const atmosphere = new AtmospherePass(scene, camera); composer.addPass(atmosphere);
const weather = createWeather(scene, sun, hemi, sky);
let envAt = 0, envTarget = null, envKey = '';
const pmrem = new THREE.PMREMGenerator(renderer), probe = new THREE.Scene();
probe.add(new THREE.Mesh(sky.geometry, sky.material));
// Bounce light and paint reflections follow the current sky.
function environment() {
  const u = sky.material.uniforms, key = u.top.value.getHexString() + u.low.value.getHexString();
  if (key === envKey) return; envKey = key;
  const next = pmrem.fromScene(probe, 0, 1, 2000); scene.environment = next.texture; envTarget?.dispose(); envTarget = next;
}
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .5, .4, .9); composer.addPass(bloom); composer.addPass(new OutputPass());
function apply() {
  if (lightGraphics) save.quality = 'Low';
  const r = { Low: .7, Medium: 1, High: Math.min(devicePixelRatio, 1.5) }[save.quality];
  renderer.setPixelRatio(r); composer.setPixelRatio(r); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); bloom.enabled = save.quality !== 'Low'; sun.castShadow = save.quality !== 'Low'; atmosphere.setQuality(save.quality);
  const res = save.quality === 'High' ? 4096 : 2048; if (sun.shadow.mapSize.x !== res) { sun.shadow.mapSize.set(res, res); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
}
addEventListener('resize', apply);

const cockpit = createCockpit(renderer, scene);
const effects = createEffects(scene);
let dragLength = 1, dragMe = createBox(), dragThem = createBox(), reaction = null, rivalDelay = .3, trap = 0;
const headlight = new THREE.SpotLight(0xfff1d0, 0, 110, .5, .6, 1); scene.add(headlight, headlight.target);
let lights = false, shiftUp = false, shiftDown = false;
let track = null, trackId = -1, cars = [], player, ghost = null, record = [], state = 'menu', mode = 'race', count = 0, clock = 0, t = 0, view = 0, champ = null, finishWait = 0, banner = '', bannerT = 0, lost = 0;
function loadTrack(i) {
  const circuit = typeof i === 'number', sunFor = circuit ? i : String(i).startsWith('hhp') || i === 'inwood' ? 1 : 0;
  if (i === trackId) { weather.setTrack(track, sunFor, save.weather); return; }
  if (track) { scene.remove(track.group); track.group.traverse(o => { o.geometry?.dispose(); for (const m of [o.material].flat()) { m?.map?.dispose(); m?.uniforms?.map?.value?.dispose?.(); m?.dispose(); } o.dispose?.(); }); }
  track = circuit ? buildTrack(i) : i === 'inwood' ? buildInwood() : i.startsWith('hhp') ? buildParkway(i === 'hhpS') : buildStrip(+i.slice(4)); trackId = i; scene.add(track.group);
  weather.setTrack(track, sunFor, save.weather); envKey = ''; environment();
}
function grid() {
  cars.forEach(c => scene.remove(c.mesh)); if (ghost) scene.remove(ghost); ghost = null;
  const rivals = mode === 'trial' ? [] : ['Kade', 'Lux', 'Orin', 'Vega', 'Zed'];
  const spec = tune(CARS[save.car], save.setup), rivalSpec = tune(CARS[save.car], save.setup, .6), others = COLORS.filter((_, i) => i !== save.color);
  player = new Car(save.physics === 'Sim' ? { ...CARS[save.car], top: spec.top, drain: spec.drain } : { ...spec }, COLORS[save.color][1], 'You');
  cockpit.group.removeFromParent(); effects.clear();
  if (mode === 'drag') {
    const other = CARS[save.car], rival = new Car({ ...rivalSpec, body: CARS[(save.car + 1 + Math.floor(Math.random() * (CARS.length - 1))) % CARS.length].body }, others[0][1], 'Rival', true);
    player = new Car({ ...spec }, COLORS[save.color][1], 'You'); cars = [rival, player];
    cars.forEach((c, i) => { c.place(track, Math.round(40 / track.step), i ? 4.5 : -4.5); c.pos.z = 0; c.lap = 0; scene.add(c.mesh); c.update(0, track, { steer: 0, gas: 0, brake: 0 }, 0); });
    player.baseTop = player.spec.top; player.mesh.add(cockpit.group); lights = track.def.wet > .5 || track.def.snow > .5;
    dragMe = createBox(); dragThem = createBox(); reaction = null; trap = 0;
    rivalDelay = { Easy: .5, Normal: .3, Hard: .16 }[save.difficulty] + Math.random() * .12;
    return;
  }
  if (track.open && mode !== 'drag') {
    const rivals = mode === 'free' ? 0 : 5;
    cars = others.slice(0, rivals).map(([nm, col], i) => new Car({ ...rivalSpec, body: CARS[(save.car + i + 1) % CARS.length].body, top: rivalSpec.top * (.96 + i * .012) }, col, nm, true));
    player = new Car(save.physics === 'Sim' ? { ...CARS[save.car], top: spec.top, drain: spec.drain } : { ...spec }, COLORS[save.color][1], 'You'); cars.push(player);
    if (save.physics === 'Sim') player.useSim(save.car, { ...save.setup }, { automatic: save.gearbox === 'Automatic', tc: save.tc, abs: save.abs, stability: save.stability });
    cars.forEach((c, i) => { c.place(track, track.startIdx - i * 3, i % 2 ? 4 : -4); c.lap = 0; scene.add(c.mesh); c.update(0, track, { steer: 0, gas: 0, brake: 0 }, 0); });
    player.baseTop = player.spec.top; player.mesh.add(cockpit.group); lights = track.def.wet > .5 || track.def.snow > .5;
    track.setLive?.(mode === 'free', player);
    player.branch = mode === 'free' ? track.branch : null;
    return;
  }
  cars = [...rivals.map((n, i) => new Car({ ...rivalSpec, body: CARS[(save.car + i + 1) % CARS.length].body, top: rivalSpec.top * (.96 + i * .012) }, others[i][1], n, true)), player];
  cars.forEach((c, i) => { c.place(track, N - 6 - i * 5, i % 2 ? 4 : -4); c.lap = -1; c.progress = -N + c.idx; scene.add(c.mesh); c.update(0, track, { steer: 0, gas: 0, brake: 0 }, 0); });
  if (save.physics === 'Sim') player.useSim(save.car, { ...save.setup }, { automatic: save.gearbox === 'Automatic', tc: save.tc, abs: save.abs, stability: save.stability });
  player.baseTop = player.spec.top; player.mesh.add(cockpit.group); lights = track.def.night === 1 || track.def.wet > .5 || track.def.snow > .5;
  if (mode === 'trial' && save.ghost[trackId]) { ghost = carModel(0x88ccff, CARS[save.car].body); ghost.traverse(o => { if (o.material) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = .28; o.material.depthWrite = false; o.castShadow = false; } }); scene.add(ghost); ghost.visible = false; }
}
let hurtAt = 0;
function hurt(k, from) {
  if (!save.damage || t - hurtAt < .5) return;
  hurtAt = t; player.mesh.updateMatrixWorld(); damage(player, Math.min(1.5, k * 3), from);
  if (player.sim) player.spec.top = player.baseTop * (1 - player.damage * .12);
}
const say = (text, s = 1.5) => { banner = text; bannerT = s; };
const hooks = {
  apply,
  start(i, m) {
    mode = m; if (m !== 'champ') champ = null;
    loadTrack(i); grid(); menu.hide(); state = 'count'; count = 3.99; clock = 0; record = []; finishWait = 0; lost = 0; $('hud').hidden = false; $('touch').hidden = !('ontouchstart' in window);
    camera.position.copy(player.pos).add(new V(0, 30, -30)); say('', 0);
  },
  roam() { hooks.start('inwood', 'free'); say('DYCKMAN STREET', 2); },
  parkway(dir, free) { hooks.start('hhp' + dir, free ? 'free' : 'road'); },
  drag(i) {
    dragLength = i; hooks.start('drag' + i, 'drag');
  },
  championship() { champ = { round: 0, table: {} }; hooks.start(0, 'champ'); },
  restart() { if (mode === 'champ' && champ) { if (champ.done) return hooks.championship(); if (champ.scored) champ.table = champ.before; champ.scored = false; hooks.start(champ.round, 'champ'); } else hooks.start(trackId, mode); }, // a strip's id works here too
  resume() { menu.hide(); state = state === 'paused-count' ? 'count' : 'race'; $('hud').hidden = false; $('touch').hidden = !('ontouchstart' in window); },
  quit() { state = 'menu'; champ = null; $('hud').hidden = true; $('touch').hidden = true; silence(); menu.main(); }
};
function pause() { state = state === 'count' ? 'paused-count' : 'paused'; $('touch').hidden = true; silence(); menu.pause(); }
document.addEventListener('visibilitychange', () => { if (document.hidden && (state === 'race' || state === 'count')) pause(); });

const order = () => [...cars].sort((a, b) => (a.finished || 1e9) - (b.finished || 1e9) || b.progress - a.progress);
function dragStep(dt) {
  const racing = state === 'race', auto = save.dragShift === 'Automatic';
  if (racing) clock += dt; else revLine(dragMe, dt, input.gas);
  for (const c of cars) {
    const mine = c === player, b = mine ? dragMe : dragThem, done = !!c.finished;
    let gas = !racing || done ? 0 : mine ? (window.apex.autopilot ? 1 : input.gas) : clock > rivalDelay ? 1 : 0;
    const brake = done ? 1 : racing && mine ? input.brake : 0;
    if (mine && racing && reaction === null && gas > 0) reaction = clock;
    const out = gearbox(b, dt, c.v, c.spec.top, gas, mine && shiftUp, mine ? auto || window.apex.autopilot : true);
    if (mine && out.shifted) b.shifted = true;
    const nitro = racing && !done && mine && input.nitro;
    // No steering on the strip: each car holds its lane.
    c.update(dt, track, { steer: 0, gas: out.gas, brake: brake && c.v > 2 ? brake : 0, drift: false, nitro }, t);
    if (!done && c.pos.z >= track.finish) { c.finished = clock; if (mine) { trap = c.v; sfx.lap(); } }
  }
  shiftUp = shiftDown = false;
  for (const c of cars) effects.car(c, track.def.wet, c === player, track.def.snow);
  const [rival] = cars;
  if (racing && (player.finished ? (finishWait += dt) > 2.5 : rival.finished && clock > rival.finished + 8)) finishDrag();
}
function finishDrag() {
  state = 'done'; $('touch').hidden = true; silence();
  const [rival] = cars, won = player.finished && (!rival.finished || player.finished < rival.finished), key = dragLength;
  const best = save.drag[key], record = player.finished && (!best || player.finished < best);
  if (record) save.drag[key] = player.finished;
  if (won) save.points += 1 + dragLength;
  persist();
  menu.results(won ? 'YOU WIN!' : 'YOU LOSE', `${track.label}\nYour time ${player.finished ? menu.time(player.finished) : '--'}${record ? '  (new record)' : ''}\nTrap speed ${Math.round(trap * 2.237)} MPH\nReaction ${reaction === null ? '--' : reaction.toFixed(2) + ' s'}\nRival ${rival.finished ? menu.time(rival.finished) : '--'}`);
}
function step(dt) {
  if (mode === 'drag') return dragStep(dt);
  const racing = state === 'race';
  if (racing) clock += dt;
  const skill = { Easy: .86, Normal: .94, Hard: 1.01 }[save.difficulty];
  for (const c of cars) {
    let ctl = { steer: 0, gas: 0, brake: 0, drift: false, nitro: false };
    if (racing) ctl = c.ai || c.finished || window.apex.autopilot ? c.think(track, cars, player, c.ai ? skill : .93) : input;
    const lapBefore = c.lap;
    if (track.open && racing && c.finished) ctl = { steer: ctl.steer, gas: 0, brake: 1, drift: false, nitro: false };
    if (c === player && c.sim && ctl === input) ctl = { ...input, up: shiftUp, down: shiftDown };
    c.update(dt, track, ctl, t);
    if (c === player && c.sim) shiftUp = shiftDown = false;
    if (track.open && racing && !c.finished && c.idx >= track.finishIdx) { c.finished = clock; if (c === player) sfx.lap(); }
    if (c.lap > lapBefore && racing && !c.finished) {
      if (c.lap > 0) {
        const lapTime = clock - c.lapStart; c.laps.push(lapTime); c.lapStart = clock;
        if (c === player) {
          sfx.lap();
          if (!save.best[trackId] || lapTime < save.best[trackId]) { save.best[trackId] = lapTime; save.ghost[trackId] = record; persist(); say('BEST LAP ' + menu.time(lapTime), 2); }
          else say(c.lap === save.laps - 1 ? 'FINAL LAP' : `LAP ${c.lap + 1}`);
          record = [];
        }
        if (c.lap >= save.laps) c.finished = clock;
      } else c.lapStart = 0;
    }
  }
  collide(cars, (a, b, k) => { if ((a === player || b === player) && k > .1) { sfx.bump(k); hurt(k, a === player ? b.pos : a.pos); } });
  if (track.roam) {
    if (player.bump > .08) { sfx.bump(player.bump); hurt(player.bump, player.pos.clone().add(new V(Math.sin(player.heading) * 3, 0, Math.cos(player.heading) * 3))); }
    for (const c of cars) effects.car(c, track.def.wet, true, track.def.snow);
    if (racing && input.hit.reset) track.recover(player);
    return;
  }
  if (player.bump > .08) { sfx.bump(player.bump); const s = track.samples[player.idx], off = Math.sign((player.pos.x - s.p.x) * s.side.x + (player.pos.z - s.p.z) * s.side.z); hurt(player.bump, player.pos.clone().addScaledVector(s.side, off * 3)); }
  for (const c of cars) effects.car(c, track.def.wet, c === player, track.def.snow);
  if (racing) {
    if (!track.open && player.lap >= 0 && !player.finished) record.push([+player.pos.x.toFixed(1), +player.pos.y.toFixed(1), +player.pos.z.toFixed(1), +player.heading.toFixed(2), +(clock - player.lapStart).toFixed(2)]);
    if (record.length > 12000) record = [];
    // Reset: on request, or after being stuck or facing the wrong way for a while.
    const s = track.samples[player.idx];
    // Near the drivable exit, say how to take it.
    const way = player.branch;
    if (way && !player.exiting) { const togo = (way.from - player.idx) * track.step; if (togo > 0 && togo < 400) { banner = `EXIT ${way.exit}  ${way.name.toUpperCase()}  \u2197`; bannerT = .1; } }
    if (player.arrived) return hooks.roam(); // down the ramp and into Inwood
    lost = player.exiting ? 0 : Math.sin(player.heading) * s.dir.x + Math.cos(player.heading) * s.dir.z < -.3 ? lost + dt : 0;
    if (lost > 1) { banner = 'WRONG WAY'; bannerT = .1; }
    if (input.hit.reset || lost > 5) { player.place(track, player.idx, 0); lost = 0; }
    if (player.finished && (finishWait += dt) > 2) finish();
  }
  if (ghost && save.ghost[trackId] && player.lap >= 0) {
    const g = save.ghost[trackId], at = clock - player.lapStart, f = g.find(r => r[4] >= at);
    ghost.visible = !!f; if (f) { ghost.position.set(f[0], f[1], f[2]); ghost.rotation.y = f[3]; }
  }
}
const pts6 = place => [10, 8, 6, 4, 2, 1][place - 1] || 0;
function finish() {
  state = 'done'; $('touch').hidden = true; silence();
  const list = order(), place = list.indexOf(player) + 1, best = Math.min(...player.laps);
  if (track.open) {
    const time = player.finished, record = !save.best[trackId] || time < save.best[trackId];
    if (record) save.best[trackId] = time;
    if (mode === 'road') save.points += pts6(place);
    persist();
    return menu.results(mode === 'free' ? 'ARRIVED' : place === 1 ? 'YOU WIN!' : `FINISHED P${place}`, `${track.def.name}\nTime ${menu.time(time)}${record ? '  (new record)' : ''}\nAverage ${Math.round(track.length / time * 2.237)} MPH\nMap data © OpenStreetMap contributors`);
  }
  if (mode === 'trial') return menu.results('TIME TRIAL', `Total ${menu.time(player.finished)}\nBest lap ${menu.time(best)}\nRecord ${menu.time(save.best[trackId])}`);
  const pts = [10, 8, 6, 4, 2, 1];
  let text = list.map((c, i) => `${i + 1}. ${c.name}  ${c.finished ? menu.time(c.finished) : ''}`).join('\n');
  if (mode === 'champ') {
    champ.before = { ...champ.table }; champ.scored = true;
    list.forEach((c, i) => champ.table[c.name] = (champ.table[c.name] || 0) + pts[i]);
    const table = Object.entries(champ.table).sort((a, b) => b[1] - a[1]);
    text += '\n\nStandings\n' + table.map(([n, p]) => `${n} ${p}`).join(' · ');
    if (champ.round < TRACKS.length - 1) return menu.results(`ROUND ${champ.round + 1}: P${place}`, text, ['Next Round', () => { champ.round++; champ.scored = false; hooks.start(champ.round, 'champ'); }]);
    champ.done = true; save.points += champ.table.You; persist();
    return menu.results(table[0][0] === 'You' ? 'CHAMPION!' : 'SEASON OVER', text + `\n\n+${champ.table.You} championship points`);
  }
  save.points += Math.ceil(pts[place - 1] / 2); persist();
  menu.results(place === 1 ? 'YOU WIN!' : `FINISHED P${place}`, text + `\n\n+${Math.ceil(pts[place - 1] / 2)} points`);
}
function follow(dt) {
  if (state === 'menu') { const count = track.samples.length, s = track.samples[Math.floor(t * 12) % count]; camera.position.copy(s.p).addScaledVector(s.side, 14).add(new V(0, 9, 0)); camera.lookAt(track.samples[(Math.floor(t * 12) + 30) % count].p); return; }
  const fwd = new V(Math.sin(player.heading), 0, Math.cos(player.heading));
  if (input.hit.camera) view = (view + 1) % 5; // chase, far, hood, bumper, cockpit
  const inside = view === 4;
  cockpit.group.visible = inside; player.mesh.userData.body.visible = !inside;
  if (view >= 2) {
    const m = player.mesh; m.updateMatrixWorld();
    const eye = [new V(0, 1.55, .5), new V(0, .75, 2.45), new V(.38, 1.42, -.22)][view - 2];
    camera.position.copy(m.localToWorld(eye.clone()));
    const look = eye.clone().add(new V(inside ? -input.steer * 1.2 : 0, inside ? -1.3 : -.4, 14)); camera.lookAt(m.localToWorld(look));
    const shake = Math.min(1, player.v / 60) * (inside ? .004 : .009); camera.position.y += (Math.random() - .5) * shake * (1 + track.def.wet + track.def.snow);
  } else {
    const want = player.pos.clone().addScaledVector(fwd, view ? -13 : -7.5).add(new V(0, view ? 5 : 2.7, 0));
    if (state === 'race') camera.position.addScaledVector(fwd, player.v * dt * .8);
    camera.position.lerp(want, 1 - Math.exp(-9 * dt));
    const d = camera.position.clone().sub(player.pos); d.y = 0; if (d.length() > 16) camera.position.add(d.setLength(16).sub(camera.position.clone().sub(player.pos).setY(0)));
    camera.lookAt(player.pos.clone().addScaledVector(fwd, 4).add(new V(0, 1.1, 0)));
  }
  const base = (innerWidth < innerHeight ? 82 : 62) + (view === 4 ? 8 : 0), fov = base + player.v * .16 + (player.boosting ? 9 : 0);
  camera.fov += (fov - camera.fov) * Math.min(1, dt * 6); camera.updateProjectionMatrix();
}
const mini = $('mini').getContext('2d');
function hud() {
  const list = order(), dragging = mode === 'drag';
  $('pos').textContent = mode === 'trial' || dragging ? '' : `${list.indexOf(player) + 1}/${cars.length}`;
  $('lap').textContent = `LAP ${Math.max(1, Math.min(save.laps, player.lap + 1))}/${save.laps}\n${menu.time(clock)}\n${save.best[trackId] ? 'BEST ' + menu.time(save.best[trackId]) : ''}`;
  const gear = player.sim ? `  ·  ${player.sim.gear < 0 ? 'R' : player.sim.gear}  ·  ${Math.round(player.sim.rpm / 100) * 100} rpm` : '';
  $('speed').textContent = `${Math.round(Math.abs(player.v) * 2.237)} MPH${gear}${player.damage ? `  ·  DMG ${Math.round(player.damage * 100)}%` : ''}`;
  if (track.open && !dragging) {
    const gone = Math.max(0, (player.idx - track.startIdx) * track.step);
    $('lap').textContent = `${(Math.min(gone, track.length) / 1609.34).toFixed(1)} / ${(track.length / 1609.34).toFixed(1)} mi\n${menu.time(clock)}\n${save.best[trackId] ? 'BEST ' + menu.time(save.best[trackId]) : ''}`;
    if (mode === 'free') $('pos').textContent = '';
  }
  if (track.roam) {
    const here = track.where(player.pos);
    $('pos').textContent = ''; $('lap').textContent = `${here.name}\n${here.cross ? (here.metres < 25 ? 'at ' : 'near ') + here.cross : ''}\nINWOOD`;
  }
  if (dragging) {
    $('lap').textContent = `${track.label}\n${menu.time(clock)}\n${save.drag[dragLength] ? 'BEST ' + menu.time(save.drag[dragLength]) : ''}`;
    const left = Math.max(0, Math.round((track.finish - player.pos.z) * 3.281));
    $('speed').textContent = state === 'count' ? `REVS ${Math.round(dragMe.revs * 100)}%  ·  launch at 55–80` : `${Math.round(player.v * 2.237)} MPH  ·  GEAR ${dragMe.gear}  ·  ${Math.min(100, Math.round(dragMe.rpm * 100))}%${dragMe.rpm > .87 && dragMe.gear < 6 ? '  SHIFT!' : ''}  ·  ${left} ft`;
  }
  $('speed').style.color = dragging && state === 'race' && dragMe.rpm > .87 && dragMe.gear < 6 ? '#ff5a4a' : '';
  $('nitro').firstElementChild.style.width = player.nitro * 100 + '%';
  $('banner').textContent = state === 'count' ? (count > 1 ? Math.floor(count) : 'GO!') : dragging && dragMe.noteT > 0 ? dragMe.note : bannerT > 0 ? banner : '';
  const xs = track.samples.map(s => s.p.x), zs = track.samples.map(s => s.p.z), x0 = Math.min(...xs), z0 = Math.min(...zs), k = 140 / Math.max(Math.max(...xs) - x0, Math.max(...zs) - z0);
  const at = p => [150 - (p.x - x0) * k, 150 - (p.z - z0) * k];
  $('mini').hidden = dragging; mini.clearRect(0, 0, 160, 160); mini.strokeStyle = '#fffc';
  if (track.roam) { track.map(mini, player.pos); mini.fillStyle = '#ff3b3b'; mini.beginPath(); mini.arc(80, 80, 7, 0, 7); mini.fill(); return; }
  mini.lineWidth = 5; mini.beginPath();
  track.samples.forEach((s, i) => mini[i ? 'lineTo' : 'moveTo'](...at(s.p))); if (!track.open) mini.closePath(); mini.stroke();
  for (const c of cars) { mini.fillStyle = c === player ? '#ff3b3b' : '#3ad1ff'; mini.beginPath(); mini.arc(...at(c.pos), c === player ? 7 : 5, 0, 7); mini.fill(); }
}
menu.init(hooks); loadTrack(0); apply(); menu.main();
window.apex = { autopilot: false, hooks, weather, audioLevel: level, get state() { return state; }, get player() { return player; }, get cars() { return cars; }, get clock() { return clock; }, get track() { return track; }, renderer };
let last = performance.now();
renderer.setAnimationLoop(now => {
  const dt = Math.max(0, Math.min(.05, (now - last) / 1000)); last = now; t += dt;
  poll();
  if (input.hit.shiftUp) shiftUp = true; if (input.hit.shiftDown) shiftDown = true;
  if (menu.open) menu.navigate(input.hit);
  else if (input.hit.pause && (state === 'race' || state === 'count')) pause();
  else if (state === 'count') {
    const before = Math.floor(count); count -= dt;
    if (Math.floor(count) !== before && count > 0) sfx.beep(count < 1);
    step(dt); if (count < .6) { state = 'race'; say('GO!', 1); if (mode === 'drag') launch(dragMe); }
  } else if (state === 'race') step(dt);
  follow(dt);
  if (player && (state === 'race' || state === 'count')) {
    hud();
    const gas = state === 'race' ? input.gas : 0, sim = player.sim;
    if (input.hit.lights) lights = !lights;
    const speed = Math.abs(player.v), virtual = sim ? null : virtualDrivetrain(speed, player.spec.top, gas, dt);
    let rpm = sim ? (state === 'count' ? 900 + input.gas * 4500 : sim.rpm) : virtual.rpm, gear = sim ? sim.gear : virtual.gear, shifted = sim ? (sim.shifted ? 1 : 0) : virtual.shifted;
    const redline = sim ? player.mech.redline : 7600;
    if (mode === 'drag') { gear = dragMe.gear; rpm = 1200 + 6400 * Math.min(1, state === 'count' ? dragMe.revs : dragMe.rpm); shifted = dragMe.shifted ? 1 : 0; dragMe.shifted = false; }
    const road = track.samples[player.idx], off = track.roam ? 0 : Math.abs((player.pos.x - road.p.x) * road.side.x + (player.pos.z - road.p.z) * road.side.z);
    const brake = state === 'race' ? input.brake : 0, turning = Math.abs(player.steer) * Math.min(1, speed / 45);
    const slip = sim ? Math.max(0, sim.slip - .09) * 3.5 : Math.min(1, player.skid * 6 + Math.max(0, turning - .72) * 1.8);
    carAudio(dt, { rpm, redline, gas, brake, speed, slip, kind: CARS[save.car].voice, inside: view === 4, slope: road.slope, shifted,
      boost: sim ? sim.boost : Math.min(1, gas * Math.max(0, rpm - 2800) / 3500), surface: off > HALF + 1.4 ? 'grass' : off > HALF - .4 ? 'kerb' : 'road',
      wet: track.def.wet, snow: track.def.snow, rain: weather.now.rain, locked: !!sim?.lock });
    cockpit.update(t, { speed: speed * 2.237, rpm, redline, gear, water: sim ? sim.water : 85, fuel: sim ? sim.fuel : 1, tyre: sim ? sim.tyre : 80, steer: player.steer, gas, brake: input.brake, wet: weather.now.rain > .1 || track.def.wet > .5, tc: sim?.spin, abs: sim?.lock, esc: sim?.esc, lights });
    const vel = c => new V(Math.sin(c.heading), 0, Math.cos(c.heading)).multiplyScalar(c.v), mine = vel(player);
    // Ears follow the camera, so left and right match the screen.
    const right = new V().setFromMatrixColumn(camera.matrixWorld, 0);
    rivals(cars.filter(c => c !== player).map(c => { const d = c.pos.clone().sub(player.pos), distance = d.length() || 1; d.divideScalar(distance); return { distance, closing: mine.clone().sub(vel(c)).dot(d), side: d.dot(right), speed: Math.abs(c.v) }; }));
  }
  if (player) { const f = new V(Math.sin(player.heading), 0, Math.cos(player.heading)); headlight.position.copy(player.pos).addScaledVector(f, 2).y += .9; headlight.target.position.copy(player.pos).addScaledVector(f, 30); }
  bannerT -= dt;
  const focus = player && state !== 'menu' ? player.pos : camera.position;
  if (track.tree) track.tree(count, state === 'race' || state === 'done');
  const paused = state.startsWith('paused');
  const knock = track.tick?.(paused ? 0 : dt, state === 'race' || state === 'count' ? player : null);
  if (knock?.hit > .08) { sfx.bump(knock.hit); hurt(knock.hit, knock.from); }
  const sunlit = weather.update(paused ? 0 : dt, camera.position);
  sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(sunlit.sunDir, 120); sky.position.copy(camera.position); track.backdrop?.follow(camera, sky.material.uniforms.low.value); sky.material.uniforms.time.value = t;
  if ((envAt -= dt) < 0) { envAt = 6; environment(); }
  if (player) headlight.intensity = lights && state !== 'menu' ? (weather.base.night ? 120 : weather.now.over > .4 ? 45 : 30) : 0;
  atmosphere.update(sunlit, t, state !== 'menu' && (view === 4 || view === 2) ? sunlit.now.rain : 0);
  music(state === 'race' || state === 'count');
  if (state === 'race' || state === 'count') effects.update(dt);
  if (player) cockpit.renderMirror(player);
  composer.render();
  input.hit = {};
});
