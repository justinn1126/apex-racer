// The Henry Hudson Parkway at true length, as a one-way run. Road shape from OpenStreetMap;
// heights, scenery and landmark sizes are approximations.
import * as THREE from 'three';
import { HALF } from './tracks.js';
import { buildSkyline } from './skyline.js';
import { ORIGIN, NORTHBOUND, SOUTHBOUND } from './hhp-data.js';
const V = THREE.Vector3, LEAD = 60, RUNOFF = 250, STEP = 3;
const north = lat => (lat - ORIGIN.lat) * ORIGIN.my, at = (lat, lon) => new V(-(lon - ORIGIN.lon) * ORIGIN.mx, 0, north(lat));
const latOf = z => ORIGIN.lat + z / ORIGIN.my;
const smooth = THREE.MathUtils.smoothstep;
// The road climbs to cross the Harlem River on the Henry Hudson Bridge.
const height = z => 24 * smooth(z, north(40.871), north(40.8764)) * (1 - smooth(z, north(40.8798), north(40.8855)));
const overWater = z => latOf(z) > 40.8771 && latOf(z) < 40.8789;
// Exit numbers, destinations and mileposts (from West 72nd Street), per Wikipedia's exit list.
// Each row: mile, exit number northbound / southbound (null: no sign that way), destinations.
const EXITS = [
  [.31, '10A-B', '10', 'West 79 Street', 'Boat Basin'], [1.14, '11', '11', 'West 96 Street', null, 'West 95 Street'], [2.27, '12', '12', 'West 125 Street'],
  [4.07, '13', '13', 'West 158 Street'], [4.72, '14', '14', 'I-95 · Geo Washington Br', 'Cross Bronx Expwy'], [4.97, '15', null, 'Riverside Drive'],
  [6.4, '16', null, 'Fort Tryon Park', 'The Cloisters'], [6.76, '17', '17', 'Dyckman Street'], [7.84, '18', '18', 'Kappock Street'], [8.2, '19', '19', 'West 232 Street'],
  [8.6, '20', '20', 'West 239 Street', null, 'West 237 Street'], [9.0, '21', '21', 'West 246 Street'], [9.46, '22', '22', 'West 253 Street', 'Riverdale Ave', 'West 254 Street'],
  [9.93, '23B', '23', 'Broadway  US 9'], [10.45, '24', '24', 'Mosholu Parkway', 'To I-87 South']
];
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
    if (woods && lat < 40.877 && i % 12 === 0) { const [x, z] = spot(35 + rnd() * 20), r = 7 + rnd() * 9; if (clear(x, z, r + 6)) put(ball, cliff, x, r * .2, z, r, r * 1.2, r); }
    if (lat > 40.881 && i % 8 === 0) for (const d of [45 + rnd() * 40, -(55 + rnd() * 60)]) {
      const [x, z] = spot(d), w = 9 + rnd() * 6, tall = 7 + rnd() * 9;
      if (clear(x, z, w + 4)) { put(cube, blocks[Math.floor(rnd() * 5)], x, tall / 2 - .5, z, w, tall, w); put(cone, roof, x, tall + 1.4, z, w * .75, 4, w * .75, Math.PI / 4); }
    }
  }
  const bulb = new THREE.MeshBasicMaterial({ color: 0xffdca8 }), post = std({ color: 0x39404a, metalness: .6 });
  const mesh = (geo, mat, p, parent = group) => { const m = new THREE.Mesh(geo, mat); m.position.copy(p); m.castShadow = true; parent.add(m); return m; };
  const box = (w, h, d, mat, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), mat, new V(x, y, z));
  // Manhattan's wall of apartment houses: rows of blocks facing the park, with rooftop water tanks.
  const tank = new THREE.CylinderGeometry(1, 1, 1, 10), wood = std({ color: 0x6b4a30 }), stoneTrim = std({ color: 0xd9d2c2 }), dark = std({ color: 0x2b2b2e });
  const building = (x, z, w, d, tall, base) => {
    const m = blocks[Math.floor(rnd() * blocks.length)];
    put(cube, m, x, base + tall / 2 - .5, z, w, tall, d);
    put(cube, stoneTrim, x, base + tall - .2, z, w + .8, 1, d + .8);
    if (tall > 34 && rnd() < .5) { put(cube, m, x, base + tall + 4, z, w * .6, 9, d * .6); tall += 8.5; }
    if (rnd() < .55) { const tx = x + (rnd() - .5) * w * .5, tz = z + (rnd() - .5) * d * .5, y = base + tall;
      put(cube, dark, tx, y + 1.2, tz, 2.6, 2.6, 2.6); put(tank, wood, tx, y + 4.4, tz, 2.1, 3.8, 2.1); put(cone, dark, tx, y + 7, tz, 2.4, 1.6, 2.4); }
  };
  for (let i = 0; i < n; i += 8) {
    const s = samples[i], lat = latOf(s.p.z);
    if (lat > 40.858 && lat < 40.879) continue;
    const upper = lat >= 40.879, base = lat > 40.836 && !upper ? 9 : 0;
    const rows = upper ? [[95, 14, 26], [180, 20, 40]] : [[62, 20, 40], [112, 24, 55], [175, 30, 85], [260, 40, 120]];
    rows.forEach(([d, low, high], r) => {
      if ((upper || r > 1) && i % 16) return;
      const w = 17 + rnd() * 6, x = s.p.x - d - rnd() * 8, z = s.p.z + (rnd() - .5) * 3;
      if (!clear(x, z, w * .8 + 8)) return;
      building(x, z, w, 21 + rnd() * 2, low + rnd() ** 1.6 * (high - low), base);
      if (base) put(cube, cliff, x, base / 2 - .5, z, w + 2, base, 24);
    });
  }
  // The Midtown supertalls south of the start, and high-rises across the river in New Jersey.
  const glassTex = (() => { const t = canvasTex(64, 256, g => { g.fillStyle = '#6f8aa3'; g.fillRect(0, 0, 64, 256); g.fillStyle = '#a9c2d8'; for (let y = 2; y < 256; y += 7) g.fillRect(0, y, 64, 3); g.fillStyle = '#3d5369'; for (let x = 0; x < 64; x += 8) g.fillRect(x, 0, 1, 256); }); return std({ map: t, metalness: .5, roughness: .25 }); })();
  const tower = (lat, lon, w, tall, spire) => { const p = at(lat, lon); put(cube, glassTex, p.x, tall / 2, p.z, w, tall, w); if (spire) { put(cube, glassTex, p.x, tall + 9, p.z, w * .55, 18, w * .55); put(pole, post, p.x, tall + 18 + spire / 2, p.z, 6, spire, 6); } };
  tower(40.7663, -73.981, 34, 470, 0); tower(40.7616, -73.9718, 28, 425, 0); tower(40.7647, -73.9774, 22, 435, 0); tower(40.7666, -73.9827, 30, 306, 25); tower(40.7681, -73.9824, 46, 229, 0);
  for (let k = 0; k < 70; k++) tower(40.762 + rnd() * .016, -73.992 + rnd() * .016, 24 + rnd() * 22, 90 + rnd() ** 2 * 180, rnd() < .15 ? 20 : 0);
  for (const s of shore) if (rnd() < .4) { const tall = 25 + rnd() ** 2 * 110; put(cube, rnd() < .4 ? glassTex : blocks[Math.floor(rnd() * blocks.length)], far(s.road) - 25 + rnd() * 40, 62 + tall / 2, s.z, 22, tall, 22); }
  // Stone-arch overpasses, as on the parkway's side streets.
  const granite = std({ color: 0x8b8274, roughness: .95 });
  const arches = [];
  for (const lat of [40.7905, 40.803, 40.821, 40.8365, 40.867, 40.89]) {
    let best = 0; samples.forEach((s, i) => { if (Math.abs(s.p.z - north(lat)) < Math.abs(samples[best].p.z - north(lat))) best = i; });
    arches.push(best); const s = samples[best], g = new THREE.Group(); g.position.copy(s.p); g.rotation.y = Math.atan2(s.dir.x, s.dir.z); group.add(g);
    const shape = new THREE.Shape(), half = HALF + 2.6;
    shape.moveTo(-half - 7, 0); shape.lineTo(-half - 7, 11.6); shape.lineTo(half + 7, 11.6); shape.lineTo(half + 7, 0); shape.lineTo(half, 0); shape.lineTo(half, 6); shape.quadraticCurveTo(0, 13, -half, 6); shape.lineTo(-half, 0);
    const arch = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 9, bevelEnabled: false }), granite); arch.position.z = -4.5; arch.castShadow = true; g.add(arch);
    mesh(new THREE.BoxGeometry(half * 2 + 16, .9, 10), stoneTrim, new V(0, 12, 0), g);
  }
  // Traffic on the other carriageway, a good share of it yellow cabs.
  const traffic = Array.from({ length: 220 }, (_, i) => ({ d: (i + rnd() * .7) * opposite.length / 220, v: 17 + rnd() * 9, lane: [-3.6, 0, 3.6][i % 3] }));
  const fleet = (w, h, d, mat) => { const m = new THREE.InstancedMesh(new THREE.BoxGeometry(w, h, d), mat, traffic.length); m.frustumCulled = false; group.add(m); return m; };
  const bodies = fleet(1.9, .75, 4.4, std({ color: 0xffffff, metalness: .4, roughness: .35 })), cabins = fleet(1.7, .6, 2.2, std({ color: 0x151c26, metalness: .8, roughness: .1 }));
  traffic.forEach((c, i) => bodies.setColorAt(i, new THREE.Color(rnd() < .35 ? 0xf7b500 : [0xd8dade, 0x22252b, 0x8c9199, 0x8a1f1f, 0x1f3f73][Math.floor(rnd() * 5)])));
  const car = new THREE.Object3D();
  const tick = dt => {
    traffic.forEach((c, i) => {
      c.d = (c.d + c.v * dt / STEP) % (opposite.length - 1);
      const k = Math.floor(c.d), a = opposite[k], b = opposite[k + 1];
      car.position.lerpVectors(a.p, b.p, c.d - k).addScaledVector(a.side, c.lane); car.rotation.y = Math.atan2(a.dir.x, a.dir.z);
      car.position.y += .75; car.updateMatrix(); bodies.setMatrixAt(i, car.matrix);
      car.position.y += .62; car.updateMatrix(); cabins.setMatrixAt(i, car.matrix);
    });
    bodies.instanceMatrix.needsUpdate = cabins.instanceMatrix.needsUpdate = true;
  };
  tick(0);
  // Street lamps.
  for (let i = 0; i < n; i += 14) { const s = samples[i], side = i % 28 ? 1 : -1, x = s.p.x + s.side.x * side * (HALF + 3.4), z = s.p.z + s.side.z * side * (HALF + 3.4); put(pole, post, x, s.p.y + 4.5, z, 1, 9, 1); put(ball, bulb, x, s.p.y + 9, z, .35, .25, .35); }
  // Signs. A panel is drawn once on a canvas; rows are [text, size].
  const panel = (w, h, background, ink, rows, tab) => {
    const tex = canvasTex(512, Math.round(512 * h / w), c => {
      const H = c.canvas.height, top = tab ? H * .24 : 0;
      c.fillStyle = background;
      if (tab) c.fillRect(322, 0, 190, top + 4);
      c.fillRect(0, top, 512, H - top);
      c.strokeStyle = ink; c.lineWidth = 6; c.strokeRect(8, top + 8, 496, H - top - 16);
      c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle';
      if (tab) { c.font = `700 ${Math.round(top * .62)}px system-ui`; c.fillText(tab, 417, top * .55, 176); }
      const total = rows.reduce((a, r) => a + r[1] * 1.25, 0); let y = top + (H - top - total) / 2;
      for (const [text, size] of rows) { c.font = `700 ${size}px system-ui`; c.fillText(text, 256, y + size * .65, 470); y += size * 1.25; }
    });
    const face = new THREE.MeshBasicMaterial({ map: tex, transparent: !!tab }), back = rail;
    return new THREE.Mesh(new THREE.BoxGeometry(w, h, .14), [back, back, back, back, face, back]);
  };
  const holder = i => { const s = samples[i], g = new THREE.Group(); g.position.copy(s.p); g.rotation.y = Math.atan2(s.dir.x, s.dir.z); group.add(g); return g; };
  // Overhead gantry. The panel hangs on the side of the road the exit leaves from (the right).
  const gantry = (i, sign, offset = 0) => {
    const g = holder(i);
    for (const x of [-HALF - 2, HALF + 2]) mesh(new THREE.BoxGeometry(.4, 10, .4), rail, new V(x, 5, 0), g);
    mesh(new THREE.BoxGeometry(HALF * 2 + 4, .3, .3), rail, new V(0, 9.8, 0), g);
    sign.position.set(offset, 7.7, -.3); sign.rotation.y = Math.PI; g.add(sign);
  };
  // A sign on a post beside the right shoulder.
  const roadside = (i, sign, height = 3.2) => {
    const g = holder(i), x = -(HALF + 3.3); // local -x is the driver's right
    mesh(new THREE.BoxGeometry(.18, height, .18), rail, new V(x, height / 2, 0), g);
    sign.position.set(x, height + .6, -.12); sign.rotation.y = Math.PI; g.add(sign);
  };
  const sign = '#006747', nbLine = southbound ? other : main, nbLength = nbLine.getLength();
  // Line the published mileposts up with the map using the Henry Hudson Bridge (mile 7.38).
  let lo = 0, hi = 1; for (let k = 0; k < 30; k++) { const mid = (lo + hi) / 2; if (nbLine.getPointAt(mid).z < north(40.8764)) lo = mid; else hi = mid; }
  const offset = 7.38 - lo * nbLength / 1609.34;
  const indexAt = mile => { const p = nbLine.getPointAt(THREE.MathUtils.clamp((mile - offset) * 1609.34 / nbLength, 0, 1)); let best = 0, near = 1e18; samples.forEach((s, i) => { const d = (s.p.x - p.x) ** 2 + (s.p.z - p.z) ** 2; if (d < near) { near = d; best = i; } }); return best; };
  const way = southbound ? -1 : 1, taken = [];
  // Keep signs clear of the overpasses, the start and each other.
  const free = i => { let k = THREE.MathUtils.clamp(i, startIdx + 25, finishIdx - 40); for (let tries = 0; tries < 12 && [...arches, ...taken].some(a => Math.abs(a - k) < 16); tries++) k -= 17; return Math.max(startIdx + 25, k); };
  for (const [mile, nbNo, sbNo, first, second, sbName] of EXITS) {
    const no = southbound ? sbNo : nbNo; if (!no) continue;
    const name = southbound && sbName ? sbName : first, rows = second ? [[name, 56], [second, 46]] : [[name, 62]];
    const at0 = indexAt(mile), before = at0 - way * 0 - Math.round(402 / step);
    if (before > startIdx + 40 && before < finishIdx) { const k = free(before); taken.push(k); gantry(k, panel(11, 4.4, sign, '#fff', [...rows, ['1/4 MILE', 34]], `EXIT ${no}`), -3); }
    if (at0 > startIdx + 25 && at0 < finishIdx - 30) {
      const k = free(at0); taken.push(k);
      gantry(k, panel(11, 4.4, sign, '#fff', [...rows, ['EXIT ONLY  ↘', 36]], `EXIT ${no}`), -3);
      roadside(Math.min(finishIdx, k + 14), panel(2.6, 2, sign, '#fff', [['EXIT ' + no, 130], ['↗', 170]]), 1.8);
    }
  }
  // Route markers, speed limits, restrictions and the bridge toll.
  const direction = southbound ? 'SOUTH' : 'NORTH';
  for (let mile = .15; mile < 10.8; mile += 1.3) { const i = indexAt(mile); if (i > startIdx + 30 && i < finishIdx - 30) roadside(free(i + 40), panel(2.2, 2.4, '#ffffff', '#111', [[direction, 90], ['NY 9A', 150], ['Henry Hudson Pkwy', 50]]), 2.4); }
  for (const [mile, mph] of [[.6, 50], [2.6, 50], [5.3, 50], [7.0, 40], [7.9, southbound ? 45 : 40], [8.8, 50], [10.2, 50]]) { const i = indexAt(mile); if (i > startIdx && i < finishIdx) roadside(free(i - 30), panel(1.8, 2.3, '#ffffff', '#111', [['SPEED', 100], ['LIMIT', 100], [String(mph), 250]]), 2.2); }
  roadside(startIdx + 45, panel(3.4, 2.4, '#ffffff', '#111', [['PASSENGER', 80], ['CARS ONLY', 80], ['NO TRUCKS', 80]]));
  const toll = free(indexAt(southbound ? 7.72 : 7.25)); taken.push(toll);
  gantry(toll, panel(15, 3.4, '#5b2a86', '#fff', [['HENRY HUDSON BRIDGE', 46], ['CASHLESS TOLL  ·  E-ZPASS', 40]]));
  const border = indexAt(southbound ? 7.3 : 7.65); roadside(free(border), panel(4.6, 2.4, sign, '#fff', [['WELCOME TO', 46], [southbound ? 'MANHATTAN' : 'THE BRONX', 78]]));
  const bridgeSign = indexAt(southbound ? 5.3 : 4.3); roadside(free(bridgeSign), panel(4.6, 2.6, sign, '#fff', [['GEORGE WASHINGTON', 46], ['BRIDGE  ↗', 56]]));
  if (southbound) roadside(finishIdx - 70, panel(5, 2.4, sign, '#fff', [['West Side Highway', 52], ['DOWNTOWN', 60]]));
  else roadside(finishIdx - 70, panel(5, 2.4, sign, '#fff', [['Saw Mill River Pkwy', 52], ['YONKERS · UPSTATE', 46]]));
  gantry(startIdx + 8, panel(14, 2.6, sign, '#fff', [[`HENRY HUDSON PKWY ${direction}`, 40], [southbound ? 'Manhattan  ·  W 72 Street' : 'Riverdale  ·  Yonkers', 30]]));
  gantry(finishIdx, panel(14, 2.6, '#b4141c', '#fff', [['FINISH', 70]]));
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
  const backdrop = buildSkyline(); group.add(backdrop);
  const def = { name: `Henry Hudson Pkwy ${southbound ? 'South' : 'North'}`, sky: [0x3a6fb5, 0xcfe0ef], sun: 0xfff1dc, light: 2.8, fog: .0005, ground: 0x56693a, kind: 'parkway', wet: 0, night: 0 };
  return { def, group, samples, length, step, tick, backdrop, open: true, startIdx, finishIdx };
}
