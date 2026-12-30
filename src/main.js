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
import { createEffects, damage } from './effects.js';

const V = THREE.Vector3, $ = id => document.getElementById(id);
const renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' });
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
scene.add(sky);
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
  const r = { Low: .7, Medium: 1, High: Math.min(devicePixelRatio, 1.5) }[save.quality];
  renderer.setPixelRatio(r); composer.setPixelRatio(r); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); bloom.enabled = save.quality !== 'Low'; sun.castShadow = save.quality !== 'Low'; atmosphere.setQuality(save.quality);
  const res = save.quality === 'High' ? 4096 : 2048; if (sun.shadow.mapSize.x !== res) { sun.shadow.mapSize.set(res, res); sun.shadow.map?.dispose(); sun.shadow.map = null; }
  scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
}
addEventListener('resize', apply);

const cockpit = createCockpit(renderer, scene);
const effects = createEffects(scene);
const headlight = new THREE.SpotLight(0xfff1d0, 0, 110, .5, .6, 1); scene.add(headlight, headlight.target);
let lights = false, shiftUp = false, shiftDown = false;
let track = null, trackId = -1, cars = [], player, ghost = null, record = [], state = 'menu', mode = 'race', count = 0, clock = 0, t = 0, view = 0, champ = null, finishWait = 0, banner = '', bannerT = 0, lost = 0;
function loadTrack(i) {
  if (i === trackId) { weather.setTrack(track, i, save.weather); return; }
  if (track) { scene.remove(track.group); track.group.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose?.(); o.dispose?.(); }); }
  track = buildTrack(i); trackId = i; scene.add(track.group);
  weather.setTrack(track, i, save.weather); envKey = ''; environment();
}
function grid() {
  cars.forEach(c => scene.remove(c.mesh)); if (ghost) scene.remove(ghost); ghost = null;
  const rivals = mode === 'trial' ? [] : ['Kade', 'Lux', 'Orin', 'Vega', 'Zed'];
  const spec = CARS[save.car], others = COLORS.filter((_, i) => i !== save.color);
  player = new Car({ ...spec }, COLORS[save.color][1], 'You');
  cockpit.group.removeFromParent(); effects.clear();
  cars = [...rivals.map((n, i) => new Car({ ...spec, top: spec.top * (.96 + i * .012) }, others[i][1], n, true)), player];
  cars.forEach((c, i) => { c.place(track, N - 6 - i * 5, i % 2 ? 4 : -4); c.lap = -1; c.progress = -N + c.idx; scene.add(c.mesh); c.update(0, track, { steer: 0, gas: 0, brake: 0 }, 0); });
  if (save.physics === 'Sim') player.useSim(save.car, { ...save.setup }, { automatic: save.gearbox === 'Automatic', tc: save.tc, abs: save.abs, stability: save.stability });
  player.mesh.add(cockpit.group); lights = track.def.night === 1 || track.def.wet > .5 || track.def.snow > .5;
  if (mode === 'trial' && save.ghost[trackId]) { ghost = carModel(0x88ccff); ghost.traverse(o => { if (o.material) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = .28; o.material.depthWrite = false; o.castShadow = false; } }); scene.add(ghost); ghost.visible = false; }
}
let hurtAt = 0;
function hurt(k, from) {
  if (!save.damage || t - hurtAt < .5) return;
  hurtAt = t; player.mesh.updateMatrixWorld(); damage(player, Math.min(1.5, k * 3), from);
  if (player.sim) player.spec.top = CARS[save.car].top * (1 - player.damage * .12);
}
const say = (text, s = 1.5) => { banner = text; bannerT = s; };
const hooks = {
  apply,
  start(i, m) {
    mode = m; if (m !== 'champ') champ = null;
    loadTrack(i); grid(); menu.hide(); state = 'count'; count = 3.99; clock = 0; record = []; finishWait = 0; lost = 0; $('hud').hidden = false; $('touch').hidden = !('ontouchstart' in window);
    camera.position.copy(player.pos).add(new V(0, 30, -30)); say('', 0);
  },
  championship() { champ = { round: 0, table: {} }; hooks.start(0, 'champ'); },
  restart() { if (mode === 'champ' && champ) { if (champ.done) return hooks.championship(); if (champ.scored) champ.table = champ.before; champ.scored = false; hooks.start(champ.round, 'champ'); } else hooks.start(trackId, mode); },
  resume() { menu.hide(); state = state === 'paused-count' ? 'count' : 'race'; $('hud').hidden = false; $('touch').hidden = !('ontouchstart' in window); },
  quit() { state = 'menu'; champ = null; $('hud').hidden = true; $('touch').hidden = true; silence(); menu.main(); }
};
function pause() { state = state === 'count' ? 'paused-count' : 'paused'; $('touch').hidden = true; silence(); menu.pause(); }
document.addEventListener('visibilitychange', () => { if (document.hidden && (state === 'race' || state === 'count')) pause(); });

const order = () => [...cars].sort((a, b) => (a.finished || 1e9) - (b.finished || 1e9) || b.progress - a.progress);
function step(dt) {
  const racing = state === 'race';
  if (racing) clock += dt;
  const skill = { Easy: .86, Normal: .94, Hard: 1.01 }[save.difficulty];
  for (const c of cars) {
    let ctl = { steer: 0, gas: 0, brake: 0, drift: false, nitro: false };
    if (racing) ctl = c.ai || c.finished || window.apex.autopilot ? c.think(track, cars, player, c.ai ? skill : .93) : input;
    const lapBefore = c.lap;
    if (c === player && c.sim && ctl === input) ctl = { ...input, up: shiftUp, down: shiftDown };
    c.update(dt, track, ctl, t);
    if (c === player && c.sim) shiftUp = shiftDown = false;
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
  if (player.bump > .08) { sfx.bump(player.bump); const s = track.samples[player.idx], off = Math.sign((player.pos.x - s.p.x) * s.side.x + (player.pos.z - s.p.z) * s.side.z); hurt(player.bump, player.pos.clone().addScaledVector(s.side, off * 3)); }
  for (const c of cars) effects.car(c, track.def.wet, c === player, track.def.snow);
  if (racing) {
    if (player.lap >= 0 && !player.finished) record.push([+player.pos.x.toFixed(1), +player.pos.y.toFixed(1), +player.pos.z.toFixed(1), +player.heading.toFixed(2), +(clock - player.lapStart).toFixed(2)]);
    if (record.length > 12000) record = [];
    // Reset: on request, or after being stuck or facing the wrong way for a while.
    const s = track.samples[player.idx];
    lost = Math.sin(player.heading) * s.dir.x + Math.cos(player.heading) * s.dir.z < -.3 ? lost + dt : 0;
    if (lost > 1) { banner = 'WRONG WAY'; bannerT = .1; }
    if (input.hit.reset || lost > 5) { player.place(track, player.idx, 0); lost = 0; }
    if (player.finished && (finishWait += dt) > 2) finish();
  }
  if (ghost && save.ghost[trackId] && player.lap >= 0) {
    const g = save.ghost[trackId], at = clock - player.lapStart, f = g.find(r => r[4] >= at);
    ghost.visible = !!f; if (f) { ghost.position.set(f[0], f[1], f[2]); ghost.rotation.y = f[3]; }
  }
}
function finish() {
  state = 'done'; $('touch').hidden = true; silence();
  const list = order(), place = list.indexOf(player) + 1, best = Math.min(...player.laps);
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
  if (state === 'menu') { const s = track.samples[Math.floor(t * 12) % N]; camera.position.copy(s.p).addScaledVector(s.side, 14).add(new V(0, 9, 0)); camera.lookAt(track.samples[(Math.floor(t * 12) + 30) % N].p); return; }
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
    camera.position.lerp(want, 1 - Math.exp(-9 * dt));
    const d = camera.position.clone().sub(player.pos); d.y = 0; if (d.length() > 16) camera.position.add(d.setLength(16).sub(camera.position.clone().sub(player.pos).setY(0)));
    camera.lookAt(player.pos.clone().addScaledVector(fwd, 4).add(new V(0, 1.1, 0)));
  }
  const base = (innerWidth < innerHeight ? 82 : 62) + (view === 4 ? 8 : 0), fov = base + player.v * .16 + (player.boosting ? 9 : 0);
  camera.fov += (fov - camera.fov) * Math.min(1, dt * 6); camera.updateProjectionMatrix();
}
const mini = $('mini').getContext('2d');
function hud() {
  const list = order();
  $('pos').textContent = mode === 'trial' ? '' : `${list.indexOf(player) + 1}/${cars.length}`;
  $('lap').textContent = `LAP ${Math.max(1, Math.min(save.laps, player.lap + 1))}/${save.laps}\n${menu.time(clock)}\n${save.best[trackId] ? 'BEST ' + menu.time(save.best[trackId]) : ''}`;
  const gear = player.sim ? `  ·  ${player.sim.gear < 0 ? 'R' : player.sim.gear}  ·  ${Math.round(player.sim.rpm / 100) * 100} rpm` : '';
  $('speed').textContent = `${Math.round(Math.abs(player.v) * 3.6)} km/h${gear}${player.damage ? `  ·  DMG ${Math.round(player.damage * 100)}%` : ''}`;
  $('nitro').firstElementChild.style.width = player.nitro * 100 + '%';
  $('banner').textContent = state === 'count' ? (count > 1 ? Math.floor(count) : 'GO!') : bannerT > 0 ? banner : '';
  const xs = track.samples.map(s => s.p.x), zs = track.samples.map(s => s.p.z), x0 = Math.min(...xs), z0 = Math.min(...zs), k = 140 / Math.max(Math.max(...xs) - x0, Math.max(...zs) - z0);
  const at = p => [150 - (p.x - x0) * k, 150 - (p.z - z0) * k];
  mini.clearRect(0, 0, 160, 160); mini.strokeStyle = '#fffc'; mini.lineWidth = 5; mini.beginPath();
  track.samples.forEach((s, i) => mini[i ? 'lineTo' : 'moveTo'](...at(s.p))); mini.closePath(); mini.stroke();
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
    step(dt); if (count < .6) { state = 'race'; say('GO!', 1); }
  } else if (state === 'race') step(dt);
  follow(dt);
  if (player && (state === 'race' || state === 'count')) {
    hud();
    const gas = state === 'race' ? input.gas : 0, sim = player.sim;
    if (input.hit.lights) lights = !lights;
    const speed = Math.abs(player.v), virtual = sim ? null : virtualDrivetrain(speed, player.spec.top, gas, dt);
    const rpm = sim ? (state === 'count' ? 900 + input.gas * 4500 : sim.rpm) : virtual.rpm, redline = sim ? player.mech.redline : 7600, gear = sim ? sim.gear : virtual.gear;
    const road = track.samples[player.idx], off = Math.abs((player.pos.x - road.p.x) * road.side.x + (player.pos.z - road.p.z) * road.side.z);
    const brake = state === 'race' ? input.brake : 0, turning = Math.abs(player.steer) * Math.min(1, speed / 45);
    const slip = sim ? Math.max(0, sim.slip - .09) * 3.5 : Math.min(1, player.skid * 6 + Math.max(0, turning - .72) * 1.8);
    carAudio(dt, { rpm, redline, gas, brake, speed, slip, kind: save.car, inside: view === 4, slope: road.slope, shifted: sim ? (sim.shifted ? 1 : 0) : virtual.shifted,
      boost: sim ? sim.boost : Math.min(1, gas * Math.max(0, rpm - 2800) / 3500), surface: off > HALF + 1.4 ? 'grass' : off > HALF - .4 ? 'kerb' : 'road',
      wet: track.def.wet, snow: track.def.snow, rain: weather.now.rain, locked: !!sim?.lock });
    cockpit.update(t, { speed: speed * 3.6, rpm, redline, gear, water: sim ? sim.water : 85, fuel: sim ? sim.fuel : 1, tyre: sim ? sim.tyre : 80, steer: player.steer, gas, brake: input.brake, wet: weather.now.rain > .1 || track.def.wet > .5, tc: sim?.spin, abs: sim?.lock, esc: sim?.esc, lights });
    const vel = c => new V(Math.sin(c.heading), 0, Math.cos(c.heading)).multiplyScalar(c.v), mine = vel(player);
    // Ears follow the camera, so left and right match the screen.
    const right = new V().setFromMatrixColumn(camera.matrixWorld, 0);
    rivals(cars.filter(c => c !== player).map(c => { const d = c.pos.clone().sub(player.pos), distance = d.length() || 1; d.divideScalar(distance); return { distance, closing: mine.clone().sub(vel(c)).dot(d), side: d.dot(right), speed: Math.abs(c.v) }; }));
  }
  if (player) { const f = new V(Math.sin(player.heading), 0, Math.cos(player.heading)); headlight.position.copy(player.pos).addScaledVector(f, 2).y += .9; headlight.target.position.copy(player.pos).addScaledVector(f, 30); }
  bannerT -= dt;
  const focus = player && state !== 'menu' ? player.pos : camera.position;
  const paused = state.startsWith('paused');
  const sunlit = weather.update(paused ? 0 : dt, camera.position);
  sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(sunlit.sunDir, 120); sky.position.copy(camera.position); sky.material.uniforms.time.value = t;
  if ((envAt -= dt) < 0) { envAt = 6; environment(); }
  if (player) headlight.intensity = lights && state !== 'menu' ? (weather.base.night ? 120 : weather.now.over > .4 ? 45 : 30) : 0;
  atmosphere.update(sunlit, t, state !== 'menu' && (view === 4 || view === 2) ? sunlit.now.rain : 0);
  music(state === 'race' || state === 'count');
  if (state === 'race' || state === 'count') effects.update(dt);
  if (player) cockpit.renderMirror(player);
  composer.render();
  input.hit = {};
});
