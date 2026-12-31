// The Henry Hudson Parkway at true length, as a one-way run. Road shape from OpenStreetMap;
// heights, scenery and landmark sizes are approximations.
import * as THREE from 'three';
import { HALF } from './tracks.js';
import { ORIGIN, NORTHBOUND, SOUTHBOUND } from './hhp-data.js';
const V = THREE.Vector3, LEAD = 60, RUNOFF = 250, STEP = 3;
const north = lat => (lat - ORIGIN.lat) * ORIGIN.my, at = (lat, lon) => new V(-(lon - ORIGIN.lon) * ORIGIN.mx, 0, north(lat));
const latOf = z => ORIGIN.lat + z / ORIGIN.my;
const smooth = THREE.MathUtils.smoothstep;
// The road climbs to cross the Harlem River on the Henry Hudson Bridge.
const height = z => 24 * smooth(z, north(40.871), north(40.8764)) * (1 - smooth(z, north(40.8798), north(40.8855)));
const overWater = z => latOf(z) > 40.8771 && latOf(z) < 40.8789;
const EXITS = [[40.7865, 'W 79 St · W 95 St'], [40.7975, 'W 95 St'], [40.8175, 'W 125 St'], [40.8325, 'W 158 St'], [40.846, 'Geo Washington Bridge I-95'],
  [40.8615, 'Dyckman St'], [40.8745, 'Henry Hudson Bridge · Toll'], [40.884, 'W 232 St · Kappock St'], [40.897, 'Mosholu Pkwy · Saw Mill']];

export function buildParkway(southbound) {
  let seed = southbound ? 7 : 5; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const group = new THREE.Group();
  const line = pts => { const c = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new V(x, 0, z)), false, 'centripetal'); c.arcLengthDivisions = 30000; return c; };
  const main = line(southbound ? SOUTHBOUND : NORTHBOUND), length = main.getLength(), count = Math.round(length / STEP);
  const samples = [];
  const push = (p, t) => { const dir = new V(t.x, 0, t.z).normalize(); p.y = height(p.z); samples.push({ p, dir, side: new V(-dir.z, 0, dir.x), slope: 0, curve: 0 }); };
  const head = main.getTangentAt(0), tail = main.getTangentAt(1), first = main.getPointAt(0), last = main.getPointAt(1);
  for (let k = LEAD / STEP; k > 0; k--) push(first.clone().addScaledVector(head, -k * STEP), head);
  for (let i = 0; i <= count; i++) push(main.getPointAt(i / count), main.getTangentAt(i / count));
  for (let k = 1; k <= RUNOFF / STEP; k++) push(last.clone().addScaledVector(tail, k * STEP), tail);
  const n = samples.length, step = length / count, startIdx = LEAD / STEP, finishIdx = startIdx + count;
  for (let i = 0; i < n; i++) {
    const a = samples[Math.max(0, i - 3)], b = samples[Math.min(n - 1, i + 3)];
    samples[i].curve = Math.atan2(a.dir.x * b.dir.z - a.dir.z * b.dir.x, a.dir.dot(b.dir)) / (6 * step);
    samples[i].slope = (b.p.y - a.p.y) / (6 * step);
  }
  // A grid of road positions so that nothing is built on the tarmac.
  const other = line(southbound ? NORTHBOUND : SOUTHBOUND), otherN = Math.round(other.getLength() / STEP);
  const opposite = Array.from({ length: otherN + 1 }, (_, i) => { const t = other.getTangentAt(i / otherN), dir = new V(t.x, 0, t.z).normalize(), p = other.getPointAt(i / otherN); p.y = height(p.z); return { p, dir, side: new V(-dir.z, 0, dir.x) }; });
  const grid = new Map(), cell = (x, z) => `${Math.floor(x / 40)},${Math.floor(z / 40)}`;
  for (const s of [...samples, ...opposite]) { const k = cell(s.p.x, s.p.z); (grid.get(k) || grid.set(k, []).get(k)).push(s.p); }
  const clear = (x, z, r) => {
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (grid.get(cell(x + a * 40, z + b * 40))?.some(p => Math.hypot(p.x - x, p.z - z) < HALF + r)) return false;
    return true;
  };
  const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t; };
  const std = o => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .85, ...o });
  const asphalt = canvasTex(256, 256, g => {
    g.fillStyle = '#45474d'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 9000; i++) { const v = 45 + rnd() * 55; g.fillStyle = `rgb(${v},${v},${v + 4})`; g.fillRect(rnd() * 256, rnd() * 256, 2, 2); }
    g.fillStyle = '#d9b23a'; g.fillRect(8, 0, 5, 256); g.fillStyle = '#d9d9d4'; g.fillRect(243, 0, 5, 256); g.fillRect(87, 0, 4, 110); g.fillRect(166, 0, 4, 110);
  });
  // Ribbons are cut into pieces so that only the nearby road is drawn.
  const ribbon = (path, a, b, ya, yb, mat, uvLen, skip) => {
    for (let from = 0; from < path.length - 1; from += 150) {
      const pos = [], uv = [], idx = [], to = Math.min(path.length - 1, from + 150);
      for (let i = from; i <= to; i++) {
        const s = path[i];
        for (const [o, y, u] of [[a, ya, 0], [b, yb, 1]]) pos.push(s.p.x + s.side.x * o, typeof y === 'function' ? y(s) : s.p.y + y, s.p.z + s.side.z * o), uv.push(u, i * STEP / uvLen);
        if (i < to && !skip?.(s)) { const k = (i - from) * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
      }
      if (!idx.length) continue;
      const g = new THREE.BufferGeometry(); g.setIndex(idx); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
      const m = new THREE.Mesh(g, mat); m.receiveShadow = true; group.add(m);
    }
  };
  // The road goes in first: the weather system looks for the first textured mesh.
  ribbon(samples, -HALF, HALF, .03, .03, std({ map: asphalt }), 14);
  ribbon(opposite, -6, 6, -.02, -.02, std({ map: asphalt }), 14);
  const rail = std({ color: 0x9aa0a8, metalness: .6, roughness: .45 }), stone = std({ color: 0x8d8578, roughness: .95 }), grass = std({ color: 0x56693a }), shoulder = std({ color: 0x55565a });
  for (const s of [-1, 1]) {
    ribbon(samples, s * (HALF + 2.4), s * (HALF + 2.4), 0, 1, s < 0 ? stone : rail, 8);
    ribbon(samples, s * (HALF + .1), s * (HALF + 2.4), .02, 0, shoulder, 8);
  }
  const bank = s => -.42, wet = s => overWater(s.p.z);
  ribbon(samples, HALF + 2.4, HALF + 22, 0, bank, grass, 30, wet); ribbon(samples, -HALF - 22, -HALF - 2.4, bank, 0, grass, 30, wet);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(9000, samples.at(-1).p.z + 9000), grass); floor.rotation.x = -Math.PI / 2; floor.position.set(samples.at(-1).p.x / 2, -.5, samples.at(-1).p.z / 2); floor.receiveShadow = true; group.add(floor);
  // Hudson and Harlem rivers, with the New Jersey Palisades across the water.
  const water = std({ color: 0x1f4a63, metalness: .15, roughness: .4 });
  const westEdge = new Map(); for (const s of [...samples, ...opposite]) { const k = Math.round(s.p.z / 100); westEdge.set(k, Math.max(westEdge.get(k) ?? -1e9, s.p.x)); }
  const end = Math.max(north(40.902), 0), shore = [];
  for (let k = -12; k <= end / 100 + 12; k++) { const z = k * 100, road = westEdge.get(k) ?? westEdge.get(k + 1) ?? westEdge.get(k - 1) ?? shore.at(-1)?.road ?? at(40.782, -73.986).x; shore.push({ road, x: road + 40 + (latOf(z) > 40.879 ? 360 : 0), z }); }
  const flat = (quads, mat, y) => { const pos = []; for (const q of quads) for (const i of [0, 1, 2, 2, 1, 3]) pos.push(q[i][0], y, q[i][1]); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.frustumCulled = false; group.add(m); };
  const far = x => Math.max(x, 0) + 1500;
  flat(shore.slice(1).map((b, i) => { const a = shore[i]; return [[a.x, a.z], [far(a.road), a.z], [b.x, b.z], [far(b.road), b.z]]; }), water, -.4);
  const h0 = north(40.8771), h1 = north(40.8789), mid = at(40.878, -73.9218).x;
  flat([[[mid - 1400, h0], [mid + 1500, h0], [mid - 1400, h1], [mid + 1500, h1]]], water, -.38);
  const cliff = std({ color: 0x6d6258, flatShading: true }), green = std({ color: 0x3c5530, flatShading: true });
  // Instanced scenery, grouped by stretch of road.
  const o = new THREE.Object3D(), lists = new Map();
  const put = (geo, mat, x, y, z, sx, sy, sz, ry = 0) => { o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.set(0, ry, 0); o.updateMatrix(); const k = geo.uuid + mat.uuid + Math.floor(z / 700); if (!lists.has(k)) lists.set(k, { geo, mat, m: [] }); lists.get(k).m.push(o.matrix.clone()); };
  const cube = new THREE.BoxGeometry(1, 1, 1), cone = new THREE.ConeGeometry(1, 1, 8), ball = new THREE.DodecahedronGeometry(1), pole = new THREE.CylinderGeometry(.14, .18, 1, 6);
  for (const s of shore) { put(cube, cliff, far(s.road) - 40, 28, s.z, 110, 58, 108); put(cube, green, far(s.road) - 20, 62, s.z, 90, 12 + rnd() * 10, 108); }
  const facade = wall => canvasTex(64, 128, g => { g.fillStyle = wall; g.fillRect(0, 0, 64, 128); for (let y = 5; y < 122; y += 9) for (let x = 5; x < 58; x += 11) { g.fillStyle = rnd() < .15 ? '#ffe6ad' : '#2c3644'; g.fillRect(x, y, 6, 5); } });
  const blocks = ['#9a5a44', '#c4a57c', '#b7b2a8', '#7d4a3c', '#d8cdb8'].map(c => std({ map: facade(c) }));
  const trunk = std({ color: 0x4a3426 }), leaves = [0x35612b, 0x49702f, 0x2e5130].map(c => std({ color: c })), roof = std({ color: 0x5a3b32, flatShading: true });
  const tree = (x, y, z) => { const r = 1.8 + rnd() * 1.8; put(pole, trunk, x, y + 1.6, z, 2, 3.4, 2); put(ball, leaves[Math.floor(rnd() * 3)], x, y + 3 + r, z, r * 1.3, r, r * 1.3); };
  for (let i = 0; i < n; i += 4) {
    const s = samples[i], lat = latOf(s.p.z);
    // Positive distance is east (inland), negative is towards the Hudson.
    const spot = d => [s.p.x - d + (rnd() - .5) * 8, s.p.z + (rnd() - .5) * 10];
    const woods = (lat > 40.858 && lat < 40.877) || lat > 40.884;
    for (let k = 0; k < (woods ? 5 : 2); k++) { const [x, z] = spot(15 + rnd() * (woods ? 75 : 25)); if (clear(x, z, 5)) tree(x, 0, z); }
    if (rnd() < .5 && !overWater(s.p.z) && lat < 40.879) { const [x, z] = spot(-(15 + rnd() * 16)); if (clear(x, z, 5)) tree(x, 0, z); }
    if (lat < 40.858 && i % 8 === 0) for (const d of [70 + rnd() * 30, 135 + rnd() * 50, 215 + rnd() * 80]) {
      const [x, z] = spot(d), w = 16 + rnd() * 14, tall = 18 + rnd() ** 2 * (lat < 40.82 ? 55 : 30), base = lat > 40.836 ? 9 : 0;
      if (clear(x, z, w)) { put(cube, blocks[Math.floor(rnd() * 5)], x, base + tall / 2 - .5, z, w, tall, w); if (base) put(cube, cliff, x, base / 2 - .5, z, w + 8, base, w + 8); }
    }
    if (woods && lat < 40.877 && i % 12 === 0) { const [x, z] = spot(35 + rnd() * 20), r = 7 + rnd() * 9; if (clear(x, z, r + 6)) put(ball, cliff, x, r * .2, z, r, r * 1.2, r); }
    if (lat > 40.881 && i % 8 === 0) for (const d of [45 + rnd() * 40, -(55 + rnd() * 60)]) {
      const [x, z] = spot(d), w = 9 + rnd() * 6, tall = 7 + rnd() * 9;
      if (clear(x, z, w + 4)) { put(cube, blocks[Math.floor(rnd() * 5)], x, tall / 2 - .5, z, w, tall, w); put(cone, roof, x, tall + 1.4, z, w * .75, 4, w * .75, Math.PI / 4); }
    }
  }
  // Street lamps.
  const bulb = new THREE.MeshBasicMaterial({ color: 0xffdca8 }), post = std({ color: 0x39404a, metalness: .6 });
  for (let i = 0; i < n; i += 14) { const s = samples[i], side = i % 28 ? 1 : -1, x = s.p.x + s.side.x * side * (HALF + 3.4), z = s.p.z + s.side.z * side * (HALF + 3.4); put(pole, post, x, s.p.y + 4.5, z, 1, 9, 1); put(ball, bulb, x, s.p.y + 9, z, .35, .25, .35); }
  const mesh = (geo, mat, p, parent = group) => { const m = new THREE.Mesh(geo, mat); m.position.copy(p); m.castShadow = true; parent.add(m); return m; };
  const box = (w, h, d, mat, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), mat, new V(x, y, z));
  // Green exit signs over the road, plus start and finish.
  const gantry = (i, text, colour) => {
    const s = samples[i], g = new THREE.Group(); g.position.copy(s.p); g.rotation.y = Math.atan2(s.dir.x, s.dir.z); group.add(g);
    for (const x of [-HALF - 2, HALF + 2]) mesh(new THREE.BoxGeometry(.4, 7.5, .4), rail, new V(x, 3.75, 0), g);
    mesh(new THREE.BoxGeometry(HALF * 2 + 4, .3, .3), rail, new V(0, 7.4, 0), g);
    const face = new THREE.MeshBasicMaterial({ map: canvasTex(512, 80, c => { c.fillStyle = colour; c.fillRect(0, 0, 512, 80); c.strokeStyle = '#fff'; c.lineWidth = 4; c.strokeRect(5, 5, 502, 70); c.fillStyle = '#fff'; c.font = '700 34px system-ui'; c.textAlign = 'center'; c.fillText(text, 256, 52, 480); }) });
    mesh(new THREE.BoxGeometry(13, 2.1, .12), face, new V(0, 6.5, -.3), g).rotation.y = Math.PI;
  };
  gantry(startIdx + 2, southbound ? 'HENRY HUDSON PKWY SOUTH · 10.6 MI' : 'HENRY HUDSON PKWY NORTH · 10.9 MI', '#0d6b3c');
  for (const [lat, name] of EXITS) { let best = 0; samples.forEach((s, i) => { if (Math.abs(s.p.z - north(lat)) < Math.abs(samples[best].p.z - north(lat))) best = i; }); if (best > startIdx + 40 && best < finishIdx - 40) gantry(best, name, '#0d6b3c'); }
  gantry(finishIdx, 'FINISH', '#b4141c');
  // Henry Hudson Bridge: steel arch beneath the deck.
  const steel = std({ color: 0x5f7488, metalness: .7, roughness: .4 });
  const span = samples.filter(s => s.p.z > north(40.8764) && s.p.z < north(40.8797));
  span.forEach((s, i) => {
    if (i % 5) return;
    const u = i / (span.length - 1), arch = 2 + (s.p.y - 5) * Math.sin(Math.PI * u);
    for (const side of [-1, 1]) { const x = s.p.x + s.side.x * side * (HALF + 2), z = s.p.z + s.side.z * side * (HALF + 2); put(cube, steel, x, arch, z, 1.4, 1.6, 17); put(cube, steel, x, (arch + s.p.y) / 2, z, .6, Math.max(.5, s.p.y - arch), .6); }
  });
  // George Washington Bridge: two 184 m towers, deck and main cables.
  const gw = std({ color: 0x9aa6b3, metalness: .75, roughness: .4 });
  const near = at(40.8503, -73.9466), farTower = at(40.853, -73.958), across = farTower.clone().sub(near), turn = Math.atan2(across.x, across.z), side = new V(across.z, 0, -across.x).normalize();
  const beam = (a, b, w, h, mat = gw) => { const d = b.clone().sub(a), m = box(w, h, d.length(), mat, ...a.clone().add(b).multiplyScalar(.5).toArray()); m.lookAt(b); return m; };
  for (const tower of [near, farTower]) {
    for (const s of [-19, 19]) for (const d of [-8, 8]) { const p = tower.clone().addScaledVector(side, s).addScaledVector(across.clone().normalize(), d); box(5, 184, 5, gw, p.x, 92, p.z); }
    for (const y of [50, 100, 140, 178]) box(44, 5, 20, gw, tower.x, y, tower.z).rotation.y = turn;
  }
  const along = across.clone().normalize(), inland = near.clone().addScaledVector(along, -320), newJersey = farTower.clone().addScaledVector(along, 230);
  const deck = p => p.clone().setY(62);
  beam(deck(inland), deck(newJersey), 36, 7);
  for (const s of [-19, 19]) {
    const off = p => p.clone().addScaledVector(side, s);
    const hang = (a, b, ya, yb, sag) => new THREE.QuadraticBezierCurve3(off(a).setY(ya), off(a.clone().lerp(b, .5)).setY((ya + yb) / 2 - sag * 2), off(b).setY(yb));
    for (const c of [hang(inland, near, 63, 182, 25), hang(near, farTower, 182, 182, 112), hang(farTower, newJersey, 182, 63, 25)]) {
      mesh(new THREE.TubeGeometry(c, 60, .9, 6), gw, new V());
      for (let i = 1; i < 24; i++) { const p = c.getPoint(i / 24); if (p.y > 68) box(.25, p.y - 62, .25, gw, p.x, (p.y + 62) / 2, p.z); }
    }
  }
  // Little Red Lighthouse, Riverside Church and Grant's Tomb.
  const red = std({ color: 0xb8251c }), lime = std({ color: 0xc9c2b2 });
  const lh = at(40.8502, -73.9469); mesh(new THREE.CylinderGeometry(1.6, 2.6, 12, 12), red, lh.clone().setY(6)); mesh(new THREE.ConeGeometry(2.2, 2.5, 12), red, lh.clone().setY(13.2));
  const rc = at(40.8119, -73.963); box(22, 118, 22, lime, rc.x, 59, rc.z); box(20, 32, 70, lime, rc.x, 16, rc.z - 40); mesh(new THREE.ConeGeometry(9, 16, 4), lime, rc.clone().setY(126));
  const gt = at(40.8134, -73.963); box(30, 20, 30, lime, gt.x, 10, gt.z); mesh(new THREE.CylinderGeometry(10, 10, 14, 24), lime, gt.clone().setY(27)); mesh(new THREE.ConeGeometry(12, 9, 24), lime, gt.clone().setY(38));
  for (const { geo, mat, m } of lists.values()) { const inst = new THREE.InstancedMesh(geo, mat, m.length); m.forEach((mm, i) => inst.setMatrixAt(i, mm)); inst.castShadow = true; inst.computeBoundingSphere(); group.add(inst); }
  const def = { name: `Henry Hudson Pkwy ${southbound ? 'South' : 'North'}`, sky: [0x3a6fb5, 0xcfe0ef], sun: 0xfff1dc, light: 2.8, fog: .0012, ground: 0x56693a, kind: 'parkway', wet: 0, night: 0 };
  return { def, group, samples, length, step, open: true, startIdx, finishIdx };
}
