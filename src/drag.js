// Drag racing: a straight strip, a shift-it-yourself gearbox, the computer opponent and timing.
import * as THREE from 'three';
import { N } from './tracks.js';
const V = THREE.Vector3;
export const LENGTHS = [['1/8 Mile', 201], ['1/4 Mile', 402], ['1/2 Mile', 805], ['1 Mile', 1609]];
const ENDS = [.17, .31, .46, .62, .79, 1.3]; // top of each gear as a share of top speed
const LEAD = 40, RUNOFF = 450;

export function buildStrip(i) {
  const [label, length] = LENGTHS[i], group = new THREE.Group(), total = LEAD + length + RUNOFF, step = total / N;
  const samples = Array.from({ length: N }, (_, k) => ({ p: new V(0, 0, k * step - LEAD), dir: new V(0, 0, 1), side: new V(-1, 0, 0), slope: 0, curve: 0 }));
  const std = o => new THREE.MeshStandardMaterial({ roughness: .85, ...o });
  const tex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
  const asphalt = tex(256, 256, g => {
    g.fillStyle = '#3e4046'; g.fillRect(0, 0, 256, 256);
    for (let k = 0; k < 9000; k++) { const v = 45 + Math.random() * 50; g.fillStyle = `rgb(${v},${v},${v + 4})`; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2); }
    g.fillStyle = '#0006'; for (const x of [52, 90, 160, 198]) g.fillRect(x, 0, 14, 256); // rubber laid by earlier runs
    g.fillStyle = '#e8e8e2'; for (const x of [6, 126, 246]) g.fillRect(x, 0, 4, 256);
  });
  asphalt.wrapS = asphalt.wrapT = THREE.RepeatWrapping; asphalt.repeat.set(1, total / 14);
  const flat = (w, d, mat, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; group.add(m); return m; };
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const box = (w, h, d, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.scale.set(w, h, d); m.position.set(x, y, z); m.castShadow = true; group.add(m); return m; };
  const road = new THREE.PlaneGeometry(18, total); const strip = new THREE.Mesh(road, std({ map: asphalt })); strip.rotation.x = -Math.PI / 2; strip.position.set(0, .02, total / 2 - LEAD); strip.receiveShadow = true; group.add(strip);
  // The weather system finds the ground by its plane geometry, so it is added after the road.
  flat(600, total + 600, std({ color: 0x6f7b45 }), 0, -.05, total / 2 - LEAD);
  const wall = std({ color: 0xc9ced6, metalness: .4, roughness: .4 }), red = std({ color: 0xb4141c }), white = std({ color: 0xeeeeee }), dark = std({ color: 0x20242c });
  for (const s of [-1, 1]) box(.4, 1.1, total, wall, s * 11.4, .55, total / 2 - LEAD);
  const sign = text => std({ map: tex(512, 96, g => { g.fillStyle = '#b4141c'; g.fillRect(0, 0, 512, 96); g.fillStyle = '#fff'; g.font = 'italic 900 62px system-ui'; g.textAlign = 'center'; g.fillText(text, 256, 70); }) });
  const gantry = (z, text) => { for (const s of [-1, 1]) box(.5, 7, .5, dark, s * 12, 3.5, z); const m = box(24.5, 1.8, .4, sign(text), 0, 7.4, z); m.rotation.y = Math.PI; };
  gantry(3, 'APEX DRAGWAY'); gantry(length, `FINISH · ${label}`);
  flat(18, .4, white, 0, .04, 2.4);
  const check = tex(128, 16, g => { for (let x = 0; x < 32; x++) for (let y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#eee'; g.fillRect(x * 4, y * 4, 4, 4); } });
  flat(18, 2.2, std({ map: check }), 0, .045, length);
  for (let z = 100; z < length + RUNOFF; z += 100) for (const s of [-1, 1]) box(.3, 1.4, 1.2, z < length ? white : red, s * 10.9, 1.5, z);
  for (let z = 0; z < total - LEAD; z += 40) for (const s of [-1, 1]) { box(.2, 9, .2, dark, s * 14, 4.5, z); box(1, .25, .5, white, s * 13.6, 9, z); }
  const crowd = std({ map: tex(256, 64, g => { g.fillStyle = '#333a48'; g.fillRect(0, 0, 256, 64); for (let k = 0; k < 800; k++) { g.fillStyle = `hsl(${Math.random() * 360},60%,60%)`; g.fillRect(Math.random() * 256, Math.random() * 64, 3, 4); } }) });
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) box(3, 1.3, 120, crowd, s * (18 + k * 3), .65 + k * 1.2, 70);
  // Starting lights, standing between the two lanes.
  box(.15, 2.6, .15, dark, 0, 1.3, 9);
  const lamps = [0xffb000, 0xffb000, 0xffb000, 0x22ff55].map((c, k) => { const mat = new THREE.MeshBasicMaterial({ color: 0x222222 }); const m = new THREE.Mesh(new THREE.SphereGeometry(.17, 16, 10), mat); m.position.set(0, 2.9 - k * .38, 9); group.add(m); return { mat, c }; });
  const def = { name: `Drag · ${label}`, sky: [0x3a6fb5, 0xcfe0ef], sun: 0xfff1dc, light: 2.8, fog: .0012, ground: 0x6f7b45, kind: 'drag', wet: 0, night: 0 };
  return { def, group, samples, length: total, step, finish: length, label,
    tree(count, going) { lamps.forEach((l, k) => l.mat.color.setHex((k < 3 ? !going && count <= 3 - k : going) ? l.c : 0x222222)); } };
}

export const createBox = () => ({ gear: 1, wait: 0, bonus: 0, rpm: 0, revs: 0, note: '', noteT: 0 });
// Returns the throttle to feed the normal driving physics, and whether the gear just changed.
export function gearbox(b, dt, speed, top, gas, shiftUp, auto) {
  const end = ENDS[b.gear - 1] * top, rpm = speed / end;
  b.rpm = rpm; b.wait -= dt; b.bonus -= dt; b.noteT -= dt;
  let shifted = 0;
  if ((shiftUp || (auto && rpm > .93)) && b.gear < ENDS.length && b.wait <= 0 && speed > 3) {
    const perfect = rpm > .87 && rpm < 1, early = rpm < .75;
    b.note = perfect ? 'PERFECT SHIFT' : early ? 'TOO EARLY' : rpm >= 1 ? 'LATE' : 'GOOD'; b.noteT = .9;
    if (perfect) b.bonus = 1.2;
    b.gear++; b.wait = .14; shifted = 1;
  }
  // Too high a gear bogs the engine; the rev limiter cuts almost all drive.
  const now = speed / (ENDS[b.gear - 1] * top);
  let drive = b.wait > 0 ? 0 : now >= 1 ? .12 : b.gear > 1 && now < .6 ? .7 : 1;
  if (b.bonus > 0) drive *= 1.15;
  return { gas: gas * drive, shifted };
}
// Revs at the line: between 55% and 80% gives the best launch.
export function revLine(b, dt, gas) { b.revs = gas ? Math.min(1, b.revs + dt * .55) : Math.max(0, b.revs - dt * 1.5); return b.revs; }
export function launch(b) {
  const r = b.revs, good = r >= .55 && r <= .8;
  b.note = good ? 'PERFECT LAUNCH' : r > .8 ? 'WHEELSPIN' : r > .2 ? 'SOFT LAUNCH' : ''; b.noteT = 1.2;
  if (good) b.bonus = 1.6; else if (r > .8) b.wait = .45;
}
