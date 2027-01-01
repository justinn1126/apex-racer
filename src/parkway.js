// The Henry Hudson Parkway at true length, as a one-way run. Road shape from OpenStreetMap;
// heights, scenery and landmark sizes are approximations.
import * as THREE from 'three';
import { HALF } from './tracks.js';
import { buildSkyline } from './skyline.js';
import { createTraffic, createLiveTraffic } from './nyc-traffic.js';
import { createScenery } from './nyc-scenery.js';
import { JUNCTIONS, PIERS } from './nyc-geo.js';
import { ORIGIN, NORTHBOUND, SOUTHBOUND } from './hhp-data.js';
const V = THREE.Vector3, LEAD = 60, RUNOFF = 250, STEP = 3;
const north = lat => (lat - ORIGIN.lat) * ORIGIN.my, at = (lat, lon) => new V(-(lon - ORIGIN.lon) * ORIGIN.mx, 0, north(lat));
const latOf = z => ORIGIN.lat + z / ORIGIN.my;
const smooth = THREE.MathUtils.smoothstep;
// The West Side Highway viaduct from about West 59th to 72nd Street, and the climb over the Harlem River
// on the Henry Hudson Bridge. Both heights are estimates until surveyed elevation is added.
const viaduct = z => 8 * smooth(z, north(40.7711), north(40.7733)) * (1 - smooth(z, north(40.7796), north(40.7816)));
const height = z => viaduct(z) + 24 * smooth(z, north(40.871), north(40.8764)) * (1 - smooth(z, north(40.8798), north(40.8855)));
const overWater = z => latOf(z) > 40.8771 && latOf(z) < 40.8789;
// Exit numbers, destinations and mileposts (from West 72nd Street), per Wikipedia's exit list.
// Each row: mile, exit number northbound / southbound (null: no sign that way), destinations.
const EXITS = [
  [.31, '10A-B', '10', 'W 79 St', 'Boat Basin'], [1.14, '11', '11', 'W 96 St', null, 'W 95 St'], [2.27, '12', '12', 'W 125 St'],
  [4.07, '13', '13', 'W 158 St'], [4.72, '14', '14', 'I-95 · Geo Washington Br', 'Cross Bronx Expwy'], [4.97, '15', null, 'Riverside Dr'],
  [6.4, '16', null, 'Fort Tryon Park', 'The Cloisters'], [6.76, '17', '17', 'Dyckman St'], [7.84, '18', '18', 'Kappock St'], [8.2, '19', '19', 'W 232 St'],
  [8.6, '20', '20', 'W 239 St', null, 'W 237 St'], [9.0, '21', '21', 'W 246 St'], [9.46, '22', '22', 'W 253 St', 'Riverdale Ave', 'W 254 St'],
  [9.93, '23B', '23', 'Broadway  US 9'], [10.45, '24', '24', 'Mosholu Pkwy', 'To I-87 South']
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
  // 18 m across by 12 m along: 3 m lane dashes, darker wheel paths, a tar-sealed crack and an expansion joint.
  const asphalt = canvasTex(256, 256, g => {
    g.fillStyle = '#66676a'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 14000; i++) { const v = 84 + rnd() * 44; g.fillStyle = `rgb(${v},${v},${v - 2})`; g.fillRect(rnd() * 256, rnd() * 256, 1.5, 1.5); }
    g.fillStyle = 'rgba(25,25,28,.13)'; for (const lane of [47, 127, 206]) for (const dx of [-17, 9]) g.fillRect(lane + dx, 0, 9, 256);
    g.strokeStyle = 'rgba(30,30,32,.3)'; g.lineWidth = 1; g.beginPath(); g.moveTo(139, 0); for (let y = 16; y <= 256; y += 16) g.lineTo(139 + (y < 256 ? (rnd() - .5) * 5 : 0), y); g.stroke();
    g.fillStyle = 'rgba(20,20,22,.5)'; g.fillRect(0, 200, 256, 2);
    g.fillStyle = '#d6a92e'; g.fillRect(8, 0, 4, 256); g.fillStyle = '#d5d5cf'; g.fillRect(243, 0, 4, 256); g.fillRect(87, 0, 3, 64); g.fillRect(166, 0, 3, 64);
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
  ribbon(samples, -HALF, HALF, .03, .03, std({ map: asphalt }), 12);
  ribbon(opposite, -6, 6, -.02, -.02, std({ map: asphalt }), 12);
  const offRoad = (x, z, r) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (grid.get(cell(x + a * 40, z + b * 40))?.some(p => !p.ramp && Math.hypot(p.x - x, p.z - z) < HALF + r)) return false; return true; };
  const city = createScenery({ group, rnd, canvasTex, clear, height });
  for (const r of city.ramps) for (const q of r.path) { const k = cell(q.p.x, q.p.z); (grid.get(k) || grid.set(k, []).get(k)).push(Object.assign(q.p, { ramp: true })); }
  const rampGrid = new Set(city.ramps.flatMap(r => r.path.map(q => `${Math.round(q.p.x / 6)},${Math.round(q.p.z / 6)}`)));
  // The barrier opens where a ramp leaves or joins.
  const opening = side => q => { const x = Math.round((q.p.x + q.side.x * side) / 6), z = Math.round((q.p.z + q.side.z * side) / 6); return [-1, 0, 1].some(a => [-1, 0, 1].some(b => rampGrid.has(`${x + a},${z + b}`))); };
  const rail = std({ color: 0x9aa0a8, metalness: .6, roughness: .45 }), grass = std({ color: 0x56693a }), shoulder = std({ color: 0x55565a });
  for (const s of [-1, 1]) {
    ribbon(samples, s * (HALF + .1), s * (HALF + 2.4), .02, 0, shoulder, 8);
  }
  // A slotted concrete median on the left; a concrete parapet carrying a pipe rail on the right.
  const concrete = slots => std({ map: canvasTex(64, 256, g => {
    g.fillStyle = '#a8a294'; g.fillRect(0, 0, 64, 256);
    for (let i = 0; i < 2500; i++) { const v = 120 + rnd() * 70; g.fillStyle = `rgba(${v},${v - 5},${v - 15},.6)`; g.fillRect(rnd() * 64, rnd() * 256, 2, 2); }
    g.fillStyle = '#4d4940'; g.fillRect(0, 0, 64, 3);
    if (slots) for (let y = 24; y < 256; y += 40) g.fillRect(8, y, 30, 9);
  }) });
  const median = concrete(true), parapet = concrete(false);
  const barrier = (side, profile, faces) => profile.slice(1).forEach(([d, y], i) => ribbon(samples, side * (HALF + profile[i][0]), side * (HALF + d), profile[i][1], y, faces(i), 6, opening(side * (HALF + 3))));
  barrier(-1, [[2.05, 0], [2.18, .3], [2.35, 1.05], [2.6, 1.05], [2.75, .3], [2.9, 0]], i => i === 1 ? median : parapet);
  barrier(1, [[2.25, 0], [2.35, .8], [2.65, .8], [2.7, 0]], () => parapet);
  ribbon(samples, HALF + 2.5, HALF + 2.5, 1.06, 1.15, rail, 8, opening(HALF + 3));
  const bank = s => -.42, wet = s => overWater(s.p.z) || viaduct(s.p.z) > .6;
  // Deck edges and piers of the viaduct.
  const girder = std({ color: 0x77746c }), low = s => viaduct(s.p.z) < 1.5;
  for (const [path, half] of [[samples, HALF + 2.9], [opposite, 6.4]]) for (const side of [-1, 1]) ribbon(path, side * half, side * half, -1.3, .02, girder, 8, low);
  ribbon(samples, HALF + 2.4, HALF + 22, 0, bank, grass, 30, wet); ribbon(samples, -HALF - 22, -HALF - 2.4, bank, 0, grass, 30, wet);
  const ends = [samples[0].p.z, samples.at(-1).p.z], zMin = Math.min(...ends), zMax = Math.max(...ends);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(9000, zMax - zMin + 9000), std({ color: 0x6e6a63, roughness: 1 })); floor.rotation.x = -Math.PI / 2; floor.position.set(1500, -.5, (zMin + zMax) / 2); floor.receiveShadow = true; group.add(floor);
  // The Hudson and Harlem rivers and the parks, from the map; then the ramps.
  city.ground();
  const rampRoad = std({ map: asphalt });
  for (const r of city.ramps) {
    ribbon(r.path, -r.half, r.half, .015, .015, rampRoad, 12);
    for (const side of [-1, 1]) ribbon(r.path, side * r.half, side * r.half, 0, .8, rail, 8, q => !offRoad(q.p.x + q.side.x * side * r.half, q.p.z + q.side.z * side * r.half, 1.5));
  }
  // New Jersey starts where the mapped river ends to the west.
  const banks = new Map();
  for (const r of city.water) for (let i = 0; i < r.length; i += 2) {
    const j = (i + 2) % r.length, n = Math.ceil(Math.hypot(r[j] - r[i], r[j + 1] - r[i + 1]) / 50) || 1;
    for (let k = 0; k < n; k++) { const x = r[i] + (r[j] - r[i]) * k / n, z = r[i + 1] + (r[j + 1] - r[i + 1]) * k / n, key = Math.round(z / 100); banks.set(key, Math.max(banks.get(key) ?? -1e9, x)); }
  }
  const shore = [], end = north(40.902);
  for (let k = -30; k <= end / 100 + 12; k++) { let best = -1e9; for (let d = -4; d <= 4; d++) best = Math.max(best, banks.get(k + d) ?? -1e9); shore.push({ z: k * 100, far: best > -1e9 ? best : shore.at(-1)?.far ?? 1400 }); }
  const cliff = std({ color: 0x6d6258, flatShading: true }), green = std({ color: 0x3c5530, flatShading: true });
  // Instanced scenery, grouped by stretch of road.
  const o = new THREE.Object3D(), lists = new Map();
  const put = (geo, mat, x, y, z, sx, sy, sz, ry = 0) => { o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.set(0, ry, 0); o.updateMatrix(); const k = geo.uuid + mat.uuid + Math.floor(z / 700); if (!lists.has(k)) lists.set(k, { geo, mat, m: [] }); lists.get(k).m.push(o.matrix.clone()); };
  const cube = new THREE.BoxGeometry(1, 1, 1), cone = new THREE.ConeGeometry(1, 1, 8), ball = new THREE.DodecahedronGeometry(1), pole = new THREE.CylinderGeometry(.14, .18, 1, 6);
  for (const s of shore) { put(cube, cliff, s.far + 50, 28, s.z, 110, 58, 108); put(cube, green, s.far + 70, 62, s.z, 90, 12 + rnd() * 10, 108); }
  const facade = wall => canvasTex(64, 128, g => { g.fillStyle = wall; g.fillRect(0, 0, 64, 128); for (let y = 5; y < 122; y += 9) for (let x = 5; x < 58; x += 11) { g.fillStyle = rnd() < .15 ? '#ffe6ad' : '#2c3644'; g.fillRect(x, y, 6, 5); } });
  const blocks = ['#9a5a44', '#c4a57c', '#b7b2a8', '#7d4a3c', '#d8cdb8'].map(c => std({ map: facade(c) }));
  const trunk = std({ color: 0x4a3426 }), leaves = [0x426f30, 0x587f36, 0x385d33].map(c => std({ color: c, flatShading: true })), roof = std({ color: 0x5a3b32, flatShading: true });
  const crown = (() => {
    const pos = [], nor = [], uv = [];
    for (const [x, y, z, r] of [[0, 0, 0, .72], [.62, .1, .15, .46], [-.6, .05, -.2, .5], [.1, .55, -.3, .45], [-.2, .45, .45, .42], [.25, -.3, .55, .4], [-.1, -.25, -.65, .42], [.45, .4, .3, .36], [-.55, -.2, .35, .38]]) {
      const g = new THREE.IcosahedronGeometry(r, 0).rotateX(x * 3).rotateY(z * 5).translate(x, y, z);
      pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return g;
  })();
  const tree = (x, y, z) => { const r = 1.8 + rnd() * 1.8; put(pole, trunk, x, y + 1.6, z, 2, 3.4, 2); put(crown, leaves[Math.floor(rnd() * 3)], x, y + 3 + r, z, r * 1.35, r * 1.15, r * 1.35, rnd() * 6); };
  const inWater = p => city.inside(city.water, p[0], p[1]);
  for (let i = 0; i < n; i += 3) {
    const s = samples[i], lat = latOf(s.p.z), woods = lat > 40.858 && lat < 40.877;
    if (s.p.y > 3) continue;
    // Positive distance is east (inland), negative is towards the Hudson.
    const spot = d => [s.p.x - d + (rnd() - .5) * 8, s.p.z + (rnd() - .5) * 10];
    for (const d of [15 + rnd() * 12, -(14 + rnd() * 14)]) { const p = spot(d); if (rnd() < .6 && clear(p[0], p[1], 5) && !inWater(p)) tree(p[0], 0, p[1]); }
    for (let k = 0; k < 7; k++) {
      const p = spot((rnd() - .5) * 240);
      if (clear(p[0], p[1], 6) && city.inside(city.parks, p[0], p[1]) && !inWater(p)) tree(p[0], 0, p[1]);
    }
    if (woods && i % 12 === 0) { const [x, z] = spot(35 + rnd() * 20), r = 7 + rnd() * 9; if (clear(x, z, r + 6)) put(ball, cliff, x, r * .2, z, r, r * 1.2, r); }
  }
  const bulb = new THREE.MeshBasicMaterial({ color: 0xffdca8 }), post = std({ color: 0x39404a, metalness: .6 });
  const mesh = (geo, mat, p, parent = group) => { const m = new THREE.Mesh(geo, mat); m.position.copy(p); m.castShadow = true; parent.add(m); return m; };
  const box = (w, h, d, mat, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), mat, new V(x, y, z));
  // Manhattan's wall of apartment houses: rows of blocks facing the park, with rooftop water tanks.
  const iron = std({ color: 0x17191c, metalness: .6 }), tank = new THREE.CylinderGeometry(1, 1, 1, 10), wood = std({ color: 0x6b4a30 }), stoneTrim = std({ color: 0xd9d2c2 }), dark = std({ color: 0x2b2b2e });
  // Every mapped building within 200 m of the road, with water tanks and fire escapes.
  for (const b of city.buildings()) {
    if ((b.kind === 'brick' || b.kind === 'tan') && b.tall > 16 && b.tall < 60 && rnd() < .6) {
      const y = b.tall + .1;
      for (const dx of [-.8, .8]) for (const dz of [-.8, .8]) put(pole, dark, b.x + dx, y + 1.4, b.z + dz, 1, 2.8, 1);
      put(tank, wood, b.x, y + 4.6, b.z, 1.9, 3.6, 1.9); put(cone, dark, b.x, y + 7.2, b.z, 2.2, 1.7, 2.2);
    } else if (rnd() < .6) put(cube, dark, b.x, b.tall + 1.2, b.z, 3 + rnd() * 3, 2.2, 3 + rnd() * 3);
    if (b.kind === 'brick' && b.tall > 12 && b.tall < 30) {
      // A fire escape on the wall that faces the road (west, towards +x).
      let best = null;
      b.ring.forEach(([x, z], i) => { const [nx, nz] = b.ring[(i + 1) % b.ring.length], mx = (x + nx) / 2, len = Math.hypot(nx - x, nz - z); if (len > 7 && (!best || mx > best.x)) best = { x: mx, z: (z + nz) / 2, ry: Math.atan2(nx - x, nz - z) }; });
      if (best) for (let y = 4.4; y < b.tall - 2; y += 3.2) { put(cube, iron, best.x, y, best.z, 1.1, .12, 3.4, best.ry); put(cube, iron, best.x, y + .6, best.z, 1.15, .07, 3.4, best.ry); }
    }
  }
  // The Midtown supertalls south of the start, and high-rises across the river in New Jersey.
  const glassTex = (() => { const t = canvasTex(64, 256, g => { g.fillStyle = '#6f8aa3'; g.fillRect(0, 0, 64, 256); g.fillStyle = '#a9c2d8'; for (let y = 2; y < 256; y += 7) g.fillRect(0, y, 64, 3); g.fillStyle = '#3d5369'; for (let x = 0; x < 64; x += 8) g.fillRect(x, 0, 1, 256); }); return std({ map: t, metalness: .5, roughness: .25 }); })();
  const tower = (lat, lon, w, tall, spire) => { const p = at(lat, lon); put(cube, glassTex, p.x, tall / 2, p.z, w, tall, w); if (spire) { put(cube, glassTex, p.x, tall + 9, p.z, w * .55, 18, w * .55); put(pole, post, p.x, tall + 18 + spire / 2, p.z, 6, spire, 6); } };
  tower(40.7663, -73.981, 34, 470, 0); tower(40.7616, -73.9718, 28, 425, 0); tower(40.7647, -73.9774, 22, 435, 0); tower(40.7666, -73.9827, 30, 306, 25); tower(40.7681, -73.9824, 46, 229, 0);
  for (let k = 0; k < 70; k++) {
    const lat = 40.762 + rnd() * .016, lon = -73.986 + rnd() * .014, w = 24 + rnd() * 22, tall = 90 + rnd() ** 2 * 180, spire = rnd() < .15 ? 20 : 0, p = at(lat, lon);
    if (clear(p.x, p.z, w)) tower(lat, lon, w, tall, spire);
  }
  // Piers in the Hudson, with the ship terminal sheds.
  const pierDeck = std({ color: 0x6f6a60 }), shed = std({ color: 0xc4c8cc, roughness: .7 });
  for (const [terminal, ring] of PIERS) {
    const pts = Array.from({ length: ring.length / 2 }, (_, i) => [ring[i * 2], ring[i * 2 + 1]]);
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length, cz = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    const slab = (scale, y, tall, mat) => {
      const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(cx + (x - cx) * scale, -(cz + (z - cz) * scale))));
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: tall, bevelEnabled: false }).rotateX(-Math.PI / 2), mat); m.position.y = y; group.add(m);
    };
    slab(1, -.45, 1.4, pierDeck); if (terminal) slab(.86, .9, 13, shed);
  }
  for (let i = 0; i < n; i += 10) for (const [path, half] of [[samples, HALF], [opposite, 4]]) { const s = path[i]; if (s && !low(s)) for (const side of [-1, 1]) put(cube, girder, s.p.x + s.side.x * side * half, s.p.y / 2 - .6, s.p.z + s.side.z * side * half, 1.6, s.p.y - .9, 1.6); }
  for (const s of shore) if (rnd() < .4) { const tall = 25 + rnd() ** 2 * 110; put(cube, rnd() < .4 ? glassTex : blocks[Math.floor(rnd() * blocks.length)], s.far + 45 + rnd() * 40, 62 + tall / 2, s.z, 22, tall, 22); }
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
  // Traffic on the other carriageway: a New York mix, each with its own pace.
  const traffic = createTraffic({ group, road: opposite, rnd, step: STEP });
  // Exit 17 can be driven (northbound): the mapped ramp pieces from the parkway down to Dyckman Street.
  let branch = null;
  if (!southbound) {
    const start = at(40.8661, -73.9324), near = (r, p) => Math.hypot(r.path[0].p.x - p.x, r.path[0].p.z - p.z) < 8;
    const first = city.ramps.find(r => near(r, start)), second = first && city.ramps.find(r => r !== first && near(r, first.path.at(-1).p));
    if (second) {
      const path = [...first.path, ...second.path.slice(1)].map(q => ({ p: q.p, side: q.side, dir: new V(q.side.z, 0, -q.side.x) }));
      branch = { exit: '17', name: 'Dyckman Street', path, half: first.half, from: samples.reduce((best, s, i) => s.p.distanceToSquared(path[0].p) < samples[best].p.distanceToSquared(path[0].p) ? i : best, 0) };
    }
  }
  // Traffic in the player's lanes, switched on for free drive only so races stay clear.
  const own = new THREE.Group(); own.visible = false; group.add(own);
  let live = null;
  const setLive = (on, player) => {
    own.visible = on;
    if (!on) return;
    live ||= createLiveTraffic({ group: own, road: samples, rnd, step: STEP, from: startIdx * STEP });
    live.reset(player);
  };
  const tick = (dt, player) => { traffic.tick(dt); return own.visible ? live.tick(dt, player) : null; };
  traffic.tick(0);
  for (let i = 0; i < n; i += 2) { const s = samples[i]; if (!opening(HALF + 3)(s)) put(pole, post, s.p.x + s.side.x * (HALF + 2.5), s.p.y + .95, s.p.z + s.side.z * (HALF + 2.5), .45, .34, .45); }
  // Street lamps: a tapered mast with an arm that curves out over the road.
  const mast = (() => {
    const parts = [new THREE.CylinderGeometry(.1, .17, 8.6, 8).translate(0, 4.3, 0),
      new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new V(0, 8.5, 0), new V(.3, 9.9, 0), new V(2.7, 10, 0)), 10, .08, 6),
      new THREE.BoxGeometry(.85, .22, .36).translate(3, 9.97, 0)].map(p => p.toNonIndexed());
    const g = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) g.setAttribute(name, new THREE.Float32BufferAttribute(parts.flatMap(p => [...p.attributes[name].array]), name === 'uv' ? 2 : 3));
    return g;
  })();
  const grey = std({ color: 0x8b9097, metalness: .7, roughness: .45 });
  for (let i = 0; i < n; i += 14) {
    const s = samples[i], side = i % 28 ? 1 : -1, x = s.p.x + s.side.x * side * (HALF + 3.4), z = s.p.z + s.side.z * side * (HALF + 3.4), ry = Math.atan2(side * s.side.z, -side * s.side.x);
    put(mast, grey, x, s.p.y, z, 1, 1, 1, ry); put(cube, bulb, x + Math.cos(ry) * 3, s.p.y + 9.84, z - Math.sin(ry) * 3, .5, .06, .22, ry);
  }
  // Signs, laid out like US highway guide signs: white border, rounded corners, a numbered exit tab on the
  // upper right, and a yellow strip for lanes that must leave. A panel is drawn once; rows are [text, size].
  const FONT = '"Overpass", "Highway Gothic", "Roboto Condensed", "Arial Narrow", Arial, sans-serif';
  const panel = (w, h, background, ink, rows, tab, only) => {
    const tex = canvasTex(512, Math.round(512 * h / w), c => {
      const H = c.canvas.height, top = tab ? H * .2 : 0, strip = only ? H * .24 : 0;
      const plate = (x, y, pw, ph, fill, edge) => { c.fillStyle = fill; c.beginPath(); c.roundRect(x, y, pw, ph, 18); c.fill(); c.strokeStyle = edge; c.lineWidth = 6; c.beginPath(); c.roundRect(x + 7, y + 7, pw - 14, ph - 14, 12); c.stroke(); };
      const wide = tab?.startsWith('EXITS');
      if (tab) plate(wide ? 20 : 302, 0, wide ? 472 : 210, top + 22, background, ink);
      plate(0, top, 512, H - top, background, ink);
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = ink;
      if (tab) { c.font = `700 ${Math.round(top * .66)}px ${FONT}`; c.fillText(tab, wide ? 256 : 407, top * .56, wide ? 440 : 182); }
      if (only) {
        c.fillStyle = '#f7c600'; c.fillRect(13, H - strip - 13, 486, strip);
        c.fillStyle = '#111'; c.font = `800 ${Math.round(strip * .6)}px ${FONT}`; c.fillText(only, 226, H - 13 - strip / 2, 360);
        const x = 448, y = H - 13 - strip * .86, a = strip * .72;
        c.beginPath(); for (const [px, py] of [[-.14, 0], [.14, 0], [.14, .55], [.36, .55], [0, 1], [-.36, .55], [-.14, .55]]) c.lineTo(x + px * a, y + py * a); c.fill();
      }
      c.fillStyle = ink;
      const total = rows.reduce((a, r) => a + r[1] * 1.2, 0); let y = top + (H - top - strip - total) / 2;
      for (const [text, size] of rows) { c.font = `700 ${size}px ${FONT}`; c.fillText(text, 256, y + size * .62, 466); y += size * 1.2; }
    });
    const face = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: .5 }), back = rail;
    return new THREE.Mesh(new THREE.BoxGeometry(w, h, .1), [back, back, back, back, face, face]);
  };
  // New York state route marker: a white state shield on a black square, under its direction plate.
  const shield = direction => {
    const tex = canvasTex(256, 340, c => {
      c.fillStyle = '#fff'; c.beginPath(); c.roundRect(20, 0, 216, 76, 8); c.fill();
      c.fillStyle = '#111'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `800 56px ${FONT}`; c.fillText(direction, 128, 40);
      c.fillRect(0, 84, 256, 256); c.fillStyle = '#fff'; c.beginPath();
      c.moveTo(36, 112); c.bezierCurveTo(80, 100, 104, 126, 128, 104); c.bezierCurveTo(152, 126, 176, 100, 220, 112); c.bezierCurveTo(250, 200, 214, 290, 128, 320); c.bezierCurveTo(42, 290, 6, 200, 36, 112); c.fill();
      c.fillStyle = '#111'; c.font = `800 110px ${FONT}`; c.fillText('9A', 128, 205);
    });
    const face = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: .5 });
    return new THREE.Mesh(new THREE.BoxGeometry(1.5, 2, .06), [rail, rail, rail, rail, face, rail]);
  };
  const holder = i => { const s = samples[i], g = new THREE.Group(); g.position.copy(s.p); g.rotation.y = Math.atan2(s.dir.x, s.dir.z); group.add(g); return g; };
  // Legs and lattice are one shape, shared by every gantry, with a row of lamps below each sign.
  const truss = (() => {
    const span = HALF * 2 + 4, parts = [], bar = (w, h, x, y, tilt = 0) => parts.push(new THREE.BoxGeometry(w, h, .12).rotateZ(tilt).translate(x, y, 0).toNonIndexed());
    for (const x of [-HALF - 2, HALF + 2]) bar(.45, 10.2, x, 5.1);
    for (const y of [9.1, 10.2]) bar(span, .14, 0, y);
    for (let x = -span / 2, k = 0; x < span / 2 - .2; x += 1.1, k++) bar(.08, 1.55, x + .55, 9.65, k % 2 ? .78 : -.78);
    const g = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'uv']) g.setAttribute(name, new THREE.Float32BufferAttribute(parts.flatMap(p => [...p.attributes[name].array]), name === 'uv' ? 2 : 3));
    return g;
  })();
  const lamp = new THREE.BoxGeometry(.5, .14, .5);
  // Overhead gantry. The panel hangs on the side of the road the exit leaves from (the right).
  const gantry = (i, sign, offset = 0) => {
    const g = holder(i);
    for (const x of [-HALF - 2, HALF + 2]) mesh(new THREE.BoxGeometry(.9, .5, .9), stoneTrim, new V(x, .25, 0), g);
    mesh(truss, rail, new V(), g);
    for (const x of [-3.6, 0, 3.6]) mesh(lamp, rail, new V(offset + x, 5.2, -.8), g);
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
  // Where a mapped ramp actually splits from the right side of the road.
  const forks = [];
  for (const r of city.ramps) {
    let at = -1, near = 1e18;
    samples.forEach((s, i) => { const d = (s.p.x - r.path[0].p.x) ** 2 + (s.p.z - r.path[0].p.z) ** 2; if (d < near) { near = d; at = i; } });
    if (near > 15 * 15) continue;
    for (const q of r.path) {
      let i = at, best = 1e18;
      for (let k = Math.max(0, at - 5); k < Math.min(n, at + 90); k++) { const d = (samples[k].p.x - q.p.x) ** 2 + (samples[k].p.z - q.p.z) ** 2; if (d < best) { best = d; i = k; } }
      const s = samples[i], across = (q.p.x - s.p.x) * s.side.x + (q.p.z - s.p.z) * s.side.z;
      if (across < -3) break;
      if (across > HALF + r.half + .5) { if (i > at) forks.push({ from: at, i, across }); break; }
    }
  }
  const goreNear = i => forks.filter(f => Math.abs(f.from - i) < 90).sort((a, b) => Math.abs(a.from - i) - Math.abs(b.from - i))[0];
  // The painted wedge, dotted lane line, crash cushion and arrow sign where a ramp peels away.
  const stripes = std({ map: canvasTex(64, 64, c => { c.strokeStyle = '#e8e6dc'; c.lineWidth = 10; for (let k = -64; k < 128; k += 32) { c.beginPath(); c.moveTo(k, 64); c.lineTo(k + 32, 0); c.stroke(); } }), transparent: true, alphaTest: .4, polygonOffset: true, polygonOffsetFactor: -2 });
  const dots = std({ map: canvasTex(8, 64, c => { c.fillStyle = '#eceae2'; c.fillRect(0, 0, 8, 26); }), transparent: true, alphaTest: .4 });
  const yellow = std({ color: 0xf2b705, roughness: .6 }), barrel = new THREE.CylinderGeometry(.45, .45, 1, 12);
  const gore = ({ i }, no) => {
    const from = Math.max(0, i - 14);
    for (let k = from; k < i; k++) {
      const u = (k - from) / (i - from), v = (k + 1 - from) / (i - from);
      const a = samples[k], b = samples[k + 1], pos = [], uv = [];
      for (const [s, w, t] of [[a, u, k], [a, 0, k], [b, v, k + 1], [a, 0, k], [b, 0, k + 1], [b, v, k + 1]]) { const o = HALF - .3 + w * 2.4; pos.push(s.p.x + s.side.x * o, s.p.y + .05, s.p.z + s.side.z * o); uv.push(o / 2, t * STEP / 2); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
      group.add(new THREE.Mesh(g, stripes));
    }
    ribbon(samples.slice(Math.max(0, i - 90), from + 1), HALF - 3.7, HALF - 3.45, .045, .045, dots, 9);
    const s = samples[i], x = s.p.x + s.side.x * (HALF + 1.6), z = s.p.z + s.side.z * (HALF + 1.6);
    for (let k = 0; k < 3; k++) put(barrel, k === 1 ? dark : yellow, x + s.dir.x * k * 1.1, s.p.y + .55, z + s.dir.z * k * 1.1, 1, 1.1, 1);
    const post = holder(Math.min(n - 1, i + 2)), board = panel(2.8, 2.4, sign, '#fff', [['EXIT ' + no, 120], ['\u2197', 190]]);
    mesh(new THREE.BoxGeometry(.16, 2.2, .16), rail, new V(-(HALF + 1.7), 1.1, 0), post);
    board.position.set(-(HALF + 1.7), 3.3, -.12); board.rotation.y = Math.PI; post.add(board);
  };
  for (const [mile, nbNo, sbNo, first, second, sbName] of EXITS) {
    const no = southbound ? sbNo : nbNo; if (!no) continue;
    const name = southbound && sbName ? sbName : first, rows = second ? [[name, 56], [second, 46]] : [[name, 62]];
    let at0 = indexAt(mile), nearest = 400 / step;
    // Use the mapped junction on this carriageway where there is one.
    const guess = at0;
    for (const [x, z] of JUNCTIONS) {
      let best = 0, near = 1e18; samples.forEach((s, i) => { const d = (s.p.x - x) ** 2 + (s.p.z - z) ** 2; if (d < near) { near = d; best = i; } });
      if (near < 100 && Math.abs(best - guess) < nearest) { nearest = Math.abs(best - guess); at0 = best; }
    }
    const before = at0 - Math.round(402 / step);
    if (before > startIdx + 40 && before < finishIdx) { const k = free(before); taken.push(k); gantry(k, panel(11, 4.8, sign, '#fff', [...rows, ['\u00bc MILE', 40]], `EXIT${no.includes('A-B') ? 'S' : ''} ${no}`), -3); }
    if (at0 > startIdx + 25 && at0 < finishIdx - 30) {
      const k = free(at0); taken.push(k);
      gantry(k, panel(11, 5.4, sign, '#fff', rows, `EXIT ${no}`, 'EXIT  ONLY'), -3);
      const g = goreNear(at0);
      if (g) gore(g, no); else roadside(Math.min(finishIdx, k + 14), panel(2.6, 2.2, sign, '#fff', [['EXIT ' + no, 130], ['\u2197', 170]]), 1.8);
    }
  }
  // Route markers, speed limits, restrictions and the bridge toll.
  const direction = southbound ? 'SOUTH' : 'NORTH';
  for (let mile = .15; mile < 10.8; mile += 1.3) { const i = indexAt(mile); if (i > startIdx + 30 && i < finishIdx - 30) roadside(free(i + 40), shield(direction), 2.4); }
  for (const [mile, mph] of [[.6, 50], [2.6, 50], [5.3, 50], [7.0, 40], [7.9, southbound ? 45 : 40], [8.8, 50], [10.2, 50]]) { const i = indexAt(mile); if (i > startIdx && i < finishIdx) roadside(free(i - 30), panel(1.8, 2.3, '#cfd2d4', '#111', [['SPEED', 100], ['LIMIT', 100], [String(mph), 250]]), 2.2); }
  if (southbound) roadside(startIdx + 45, panel(3.4, 2.4, '#cfd2d4', '#111', [['PASSENGER', 80], ['CARS ONLY', 80], ['NO TRUCKS', 80]]));
  const toll = free(indexAt(southbound ? 7.72 : 7.25)); taken.push(toll);
  gantry(toll, panel(15, 3.4, '#5b2a86', '#fff', [['HENRY HUDSON BRIDGE', 46], ['CASHLESS TOLL  ·  E-ZPASS', 40]]));
  const border = indexAt(southbound ? 7.3 : 7.65); roadside(free(border), panel(4.6, 2.4, sign, '#fff', [['WELCOME TO', 46], [southbound ? 'MANHATTAN' : 'THE BRONX', 78]]));
  const bridgeSign = indexAt(southbound ? 5.3 : 4.3); roadside(free(bridgeSign), panel(4.6, 2.6, sign, '#fff', [['GEORGE WASHINGTON', 46], ['BRIDGE  ↗', 56]]));
  if (!southbound) roadside(finishIdx - 70, panel(5, 2.4, sign, '#fff', [['Saw Mill River Pkwy', 52], ['YONKERS · UPSTATE', 46]]));
  const board = (w, h, draw) => {
    const face = new THREE.MeshBasicMaterial({ map: canvasTex(1024, Math.round(1024 * h / w), draw), transparent: true, alphaTest: .5 });
    const ghost = new THREE.MeshBasicMaterial({ visible: false });
    return new THREE.Mesh(new THREE.BoxGeometry(w, h, .1), [ghost, ghost, ghost, ghost, face, face]);
  };
  const box2 = (c, x, y, w, h, fill, edge) => { c.fillStyle = fill; c.beginPath(); c.roundRect(x, y, w, h, 16); c.fill(); c.strokeStyle = edge; c.lineWidth = 5; c.beginPath(); c.roundRect(x + 7, y + 7, w - 14, h - 14, 10); c.stroke(); };
  const write = (c, text, x, y, size, max, ink = '#fff') => { c.fillStyle = ink; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `700 ${size}px ${FONT}`; c.fillText(text, x, y, max); };
  const indexLat = lat => { let best = 0; samples.forEach((s, i) => { if (Math.abs(s.p.z - north(lat)) < Math.abs(samples[best].p.z - north(lat))) best = i; }); return best; };
  const plate = (w, h, lines, fill = '#cfd2d4') => panel(w, h, fill, '#111', lines.map(t => [t, 78]));
  const hang = (lat, signs) => { const k = indexLat(lat); taken.push(k); gantry(k, signs[0][0], signs[0][1]); for (const [sign2, dx] of signs.slice(1)) { sign2.position.set(dx, 7.7, -.36); sign2.rotation.y = Math.PI; group.children.at(-1).add(sign2); } };
  if (southbound) {
    hang(40.7767, [[panel(4.4, 3.4, sign, '#fff', [['W 56 St', 70], ['\u00bd MILE', 62], ['LEFT EXIT', 52]]), 2.4], [panel(4.4, 3.4, sign, '#fff', [['Ship', 66], ['Terminal', 66], ['\u00bd MILE', 54]]), -2.6]]);
    hang(40.7735, [[panel(4.6, 2.6, sign, '#fff', [['Joe DiMaggio', 62], ['Highway', 62]]), 1.6], [panel(5.4, 2.8, sign, '#fff', [['Ship Terminal', 74], ['RIGHT LANE', 52]]), -4]]);
    hang(40.7706, [[panel(4.6, 2.8, '#f7c600', '#111', [['SIGNAL', 70], ['AHEAD', 70], ['\u00bc MILE', 70]]), 0], [plate(2.9, 2.8, ['SPEED', 'ZONE', 'AHEAD']), 4], [plate(2.9, 2.8, ['SPEED', 'ZONE', 'AHEAD']), -4]]);
  } else {
    // Exit 8, before the ramp up to the viaduct.
    const k = indexLat(40.7690); taken.push(k);
    gantry(k, panel(6.4, 4.2, sign, '#fff', [['W 59 St', 72], ['Ship Terminal', 66], ['\u2197', 90]], 'EXIT 8'), -5);
    const under = plate(4.6, .8, ['ALL TRUCKS AND BUSES']); under.position.set(-5, 5.1, -.34); under.rotation.y = Math.PI; group.children.at(-1).add(under);
  }
  if (southbound) gantry(startIdx + 8, panel(14, 2.6, sign, '#fff', [['HENRY HUDSON PKWY SOUTH', 40], ['Manhattan  ·  W 72 Street', 30]]));
  else { const k = indexLat(40.7702); taken.push(k); gantry(k, board(16, 4.3, c => {
    const H = c.canvas.height;
    box2(c, 0, 0, 1024, H - 84, sign, '#fff');
    write(c, 'NORTH', 130, 48, 48, 200);
    c.fillStyle = '#fff'; c.beginPath(); for (const [x, y] of [[80, 90], [130, 78], [180, 90], [190, 160], [130, 200], [70, 160]]) c.lineTo(x, y); c.fill();
    write(c, '9A', 130, 138, 64, 100, '#111');
    write(c, 'H Hudson Pkwy', 600, 88, 88, 700); write(c, 'Bronx', 600, 182, 88, 700);
    c.fillStyle = '#fff'; for (const x of [110, 512, 914]) { c.beginPath(); for (const [px, py] of [[-14, 0], [14, 0], [14, 22], [34, 22], [0, 58], [-34, 22], [-14, 22]]) c.lineTo(x + px, H - 160 + py); c.fill(); }
    box2(c, 252, H - 76, 520, 76, '#fff', '#111'); write(c, 'PASSENGER CARS ONLY', 512, H - 37, 42, 470, '#111');
  })); }
  if (!southbound) {
    // The museum destination board before the West 79th Street exit.
    const i = Math.max(startIdx + 28, indexAt(.31) - 50), g = holder(i), x = -(HALF + 6.5);
    const museums = board(6, 7.2, c => {
      const H = c.canvas.height;
      box2(c, 180, 0, 664, 270, sign, '#fff');
      ['METROPOLITAN', 'MUSEUM OF', 'ART  \u2197'].forEach((t, k) => write(c, t, 512, 58 + k * 78, 76, 600));
      box2(c, 180, 274, 780, 126, sign, '#fff'); write(c, 'USE W 79 ST EXIT', 570, 338, 82, 730);
      box2(c, 0, 404, 1024, H - 404, sign, '#fff');
      const cells = [['AMERICAN', 'MUSEUM', 'OF NATURAL', 'HISTORY'], ['CHILDREN\u2019S', 'MUSEUM OF', 'MANHATTAN'], ['JCC', 'IN', 'MANHATTAN'], ['LINCOLN', 'CENTER'], ['NEW YORK', 'HISTORICAL', 'SOCIETY'], ['NEW YORK', 'INSTITUTE', 'OF', 'TECHNOLOGY']];
      const cw = 1024 / 3, ch = (H - 404) / 2;
      cells.forEach((lines, k) => { const cx = (k % 3 + .5) * cw, cy = 404 + (Math.floor(k / 3) + .5) * ch; lines.forEach((t, j) => write(c, t, cx, cy + (j - (lines.length - 1) / 2) * 68, 62, cw - 30)); });
      c.fillStyle = '#fff'; c.fillRect(341, 404, 5, H - 404); c.fillRect(682, 404, 5, H - 404); c.fillRect(0, 404 + ch, 1024, 5);
    });
    for (const dx of [-2, 2]) mesh(new THREE.BoxGeometry(.22, 3, .22), post, new V(x + dx, 1.5, 0), g);
    museums.position.set(x, 6.6, -.14); museums.rotation.y = Math.PI; g.add(museums); taken.push(i);
    // Cut back the trees that would hide it from the road.
    const sight = samples.slice(i - 22, i + 2).map(q => q.p.clone().addScaledVector(q.side, HALF + 7)), at = new V();
    for (const { mat, m } of lists.values()) if (mat === trunk || leaves.includes(mat)) m.splice(0, m.length, ...m.filter(mm => { at.setFromMatrixPosition(mm); return !sight.some(p => Math.hypot(p.x - at.x, p.z - at.z) < 10); }));
  }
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
  for (const { geo, mat, m } of lists.values()) { const inst = new THREE.InstancedMesh(geo, mat, m.length); if (!m.length) continue; m.forEach((mm, i) => inst.setMatrixAt(i, mm)); inst.castShadow = true; inst.computeBoundingSphere(); group.add(inst); }
  const backdrop = buildSkyline(); group.add(backdrop);
  const def = { name: `Henry Hudson Pkwy ${southbound ? 'South' : 'North'}`, sky: [0x3a6fb5, 0xcfe0ef], sun: 0xfff1dc, light: 2.8, fog: .0005, ground: 0x56693a, kind: 'parkway', wet: 0, night: 0 };
  return { def, group, samples, length, step, tick, setLive, branch, get traffic() { return own.visible ? live.cars : []; }, backdrop, open: true, startIdx, finishIdx };
}
