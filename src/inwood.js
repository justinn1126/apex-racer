// Free roam in Inwood: mapped streets, buildings (with their recorded heights), traffic lights, street names,
// the elevated 1 train and parks. The data has no road widths for most streets, materials or hill heights,
// so widths and facades are estimates and the ground is flat.
import * as THREE from 'three';
import { NAMES, ROADS, SIGNALS, CORNERS, RAIL, PARKS, BUILDINGS, PLACES, ENTRANCES } from './inwood-geo.js';
import { createScenery } from './nyc-scenery.js';
const V = THREE.Vector3, CELL = 50;
const std = o => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .85, ...o });
const points = flat => Array.from({ length: flat.length / 2 }, (_, i) => [flat[i * 2], flat[i * 2 + 1]]);

// Every stretch of street, filed in a grid so the nearest one is quick to find.
const segments = [], grid = new Map();
ROADS.forEach(([name, half, oneway, lanes, flat], road) => {
  const p = points(flat);
  for (let i = 0; i < p.length - 1; i++) {
    const [ax, az] = p[i], [bx, bz] = p[i + 1], len = Math.hypot(bx - ax, bz - az);
    if (len < .1) continue;
    const s = { road, name, half, ax, az, bx, bz, len, dx: (bx - ax) / len, dz: (bz - az) / len };
    segments.push(s);
    for (let x = Math.floor((Math.min(ax, bx) - half) / CELL); x <= Math.floor((Math.max(ax, bx) + half) / CELL); x++)
      for (let z = Math.floor((Math.min(az, bz) - half) / CELL); z <= Math.floor((Math.max(az, bz) + half) / CELL); z++) {
        const k = x + ',' + z; (grid.get(k) || grid.set(k, []).get(k)).push(s);
      }
  }
});
const nearby = (x, z, reach = 1) => {
  const out = [];
  for (let a = -reach; a <= reach; a++) for (let b = -reach; b <= reach; b++) out.push(...grid.get(`${Math.floor(x / CELL) + a},${Math.floor(z / CELL) + b}`) || []);
  return out;
};
const closest = (s, x, z) => {
  const t = Math.max(0, Math.min(s.len, (x - s.ax) * s.dx + (z - s.az) * s.dz)), px = s.ax + s.dx * t, pz = s.az + s.dz * t;
  return { s, px, pz, d: Math.hypot(x - px, z - pz), t };
};
// The stretch of street the point is furthest inside (or least outside).
export function nearestStreet(x, z, reach = 1) {
  let best = null;
  for (const s of nearby(x, z, reach)) { const c = closest(s, x, z); c.out = c.d - c.s.half; if (!best || c.out < best.out) best = c; }
  return best || (reach < 40 ? nearestStreet(x, z, reach * 3) : null);
}
const onStreet = (x, z, margin, not) => nearby(x, z).some(s => (!not || (s.road !== not.road && !(s.name && s.name === not.name))) && closest(s, x, z).d < s.half + margin);

const within = (ring, x, z) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, az] = ring[i], [bx, bz] = ring[j];
    if (az > z !== bz > z && x < ax + (bx - ax) * (z - az) / (bz - az)) hit = !hit;
  }
  return hit;
};
// Where each place's sign goes: [name, x, y, z, normal x, normal z, width]. Places with no building facing a street get none.
function signSpots() {
  const walls = [], taken = [];
  for (const [tall, flat] of BUILDINGS) {
    const ring = points(flat);
    // A building the scenery leaves out (it overlaps a street) gets no signs either.
    if (ring.some(([x, z], i) => { const [nx, nz] = ring[(i + 1) % ring.length]; return onStreet(x, z, -1.5) || onStreet((x + nx) / 2, (z + nz) / 2, -1.5); })) continue;
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length], len = Math.hypot(bx - ax, bz - az);
      if (len < 3) continue;
      const dx = (bx - ax) / len, dz = (bz - az) / len;
      let nx = -dz, nz = dx;
      if (within(ring, (ax + bx) / 2 + nx * .3, (az + bz) / 2 + nz * .3)) { nx = -nx; nz = -nz; }
      const street = nearestStreet((ax + bx) / 2 + nx * 4, (az + bz) / 2 + nz * 4);
      // The wall must look towards that street.
      if (!street || street.out > 14 || (street.px - (ax + bx) / 2) * nx + (street.pz - (az + bz) / 2) * nz < 0) continue;
      walls.push({ ax, az, dx, dz, nx, nz, len, tall });
    }
  }
  const out = [];
  for (const [x, z, name] of PLACES) {
    let best = null, score = 28;
    for (const w of walls) {
      const along = Math.max(0, Math.min(w.len, (x - w.ax) * w.dx + (z - w.az) * w.dz)), d = Math.hypot(x - w.ax - w.dx * along, z - w.az - w.dz * along);
      if (d < score) { score = d; best = { w, along }; }
    }
    if (!best) continue;
    const { w } = best, width = Math.min(w.len - .4, Math.max(3, Math.min(6.5, name.length * .36)));
    let spot = null;
    // Slide along the wall, then up a storey, until there is room.
    for (let up = 0; up < 3 && !spot; up++) for (let k = 0; k < 9 && !spot; k++) {
      const along = Math.max(width / 2 + .2, Math.min(w.len - width / 2 - .2, best.along + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (width + .3)));
      const px = w.ax + w.dx * along + w.nx * .2, pz = w.az + w.dz * along + w.nz * .2, py = 3.6 + up * 1;
      if (py < w.tall && !taken.some(([qx, qy, qz, qw]) => Math.abs(qy - py) < .9 && Math.hypot(qx - px, qz - pz) < (qw + width) / 2)) spot = [px, py, pz];
    }
    if (!spot) continue;
    taken.push([...spot, width]); out.push([name, ...spot, w.nx, w.nz, width]);
  }
  return out;
}
// All the names share a few large textures, so hundreds of signs cost only a few draw calls.
function addSigns(group, canvasTex) {
  const spots = signSpots(), W = 512, H = 64, PER = 4 * 32;
  const colours = [['#16233a', '#fff'], ['#6d1414', '#fff'], ['#f2efe6', '#1b1b1b'], ['#0f4b33', '#fff'], ['#1a1a1a', '#ffd23f']];
  for (let from = 0; from < spots.length; from += PER) {
    const part = spots.slice(from, from + PER), pos = [], uv = [], idx = [];
    const map = canvasTex(W * 4, H * 32, g => {
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 46px Arial, sans-serif';
      part.forEach(([name], i) => {
        const x = (i % 4) * W, y = Math.floor(i / 4) * H, [back, ink] = colours[(from + i) % colours.length];
        g.fillStyle = back; g.fillRect(x, y, W, H); g.fillStyle = ink; g.fillText(name, x + W / 2, y + H / 2 + 2, W - 20);
      });
    });
    part.forEach(([, x, y, z, nx, nz, width], i) => {
      const rx = nz * width / 2, rz = -nx * width / 2, h = .42, n = pos.length / 3;
      pos.push(x - rx, y - h, z - rz, x + rx, y - h, z + rz, x - rx, y + h, z - rz, x + rx, y + h, z + rz);
      const u = (i % 4) / 4, v = 1 - (Math.floor(i / 4) + 1) / 32;
      uv.push(u, v, u + .25, v, u, v + 1 / 32, u + .25, v + 1 / 32);
      idx.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
    });
    const geo = new THREE.BufferGeometry(); geo.setIndex(idx); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map, color: 0xd5d5d5 })));
  }
  // A glass shop front and door under each ground-floor sign.
  const front = { glass: [], frame: [] };
  for (const [, x, y, z, nx, nz, width] of spots) {
    if (y > 4) continue;
    const pane = (list, w, y0, y1, out) => {
      const rx = nz * w / 2, rz = -nx * w / 2, px = x + nx * out, pz = z + nz * out;
      list.push(px - rx, y0, pz - rz, px + rx, y0, pz + rz, px - rx, y1, pz - rz, px - rx, y1, pz - rz, px + rx, y0, pz + rz, px + rx, y1, pz + rz);
    };
    pane(front.frame, width, 0, 3.15, -.06); pane(front.glass, width - .5, .5, 2.85, -.03); pane(front.frame, .14, 0, 2.85, 0); pane(front.frame, 1.3, 0, 2.5, -.01);
  }
  for (const [list, colour] of [[front.frame, 0x26282c], [front.glass, 0x8fa9bd]]) {
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(list, 3)); geo.computeVertexNormals();
    group.add(new THREE.Mesh(geo, std({ color: colour, metalness: .4, roughness: .35 })));
  }
  return spots.length;
}

export function buildInwood() {
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const group = new THREE.Group(), obstacles = [];
  const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d')); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t; };
  const speckle = (base, lo, range) => canvasTex(128, 128, g => { g.fillStyle = base; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 2600; i++) { const v = lo + rnd() * range; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(rnd() * 128, rnd() * 128, 1.5, 1.5); } });
  // Flat strips, collected per material and per 500 m so that far ones are not drawn.
  const batches = new Map();
  const quad = (mat, a, b, c, d, y = 0, y2 = y) => {
    const k = mat.uuid + ':' + Math.floor(a[1] / 500);
    if (!batches.has(k)) batches.set(k, { mat, pos: [], uv: [], idx: [] });
    const q = batches.get(k), n = q.pos.length / 3;
    for (const [p, h] of [[a, y], [b, y], [c, y2], [d, y2]]) { q.pos.push(p[0], h, p[1]); q.uv.push(p[0] / 8, p[1] / 8); }
    q.idx.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
  };
  const asphalt = std({ map: speckle('#55565a', 62, 55) }), walk = std({ map: speckle('#9b978e', 130, 45) }), curb = std({ color: 0xb9b5ab });
  const white = new THREE.MeshStandardMaterial({ color: 0xdedcd4, side: THREE.DoubleSide, roughness: .6 }), yellow = std({ color: 0xd9a820, roughness: .6 });
  // The road surface goes in first: the weather system looks for the first textured mesh.
  const off = (s, t, side) => [s.ax + s.dx * t - s.dz * side, s.az + s.dz * t + s.dx * side];
  segments.forEach((s, i) => {
    // Each stretch runs a little past its ends, so that bends have no gaps.
    const a = -Math.min(s.half, 4) * .5, b = s.len - a, y = .03 + (i % 7) * .0012;
    quad(asphalt, off(s, a, -s.half), off(s, a, s.half), off(s, b, -s.half), off(s, b, s.half), y);
  });
  for (const s of segments) {
    const [, half, oneway, lanes] = ROADS[s.road];
    for (let t = 0; t < s.len; t += 3) {
      const to = Math.min(s.len, t + 3), mid = (t + to) / 2;
      const line = (mat, side, w) => { const p = off(s, mid, side); if (!onStreet(p[0], p[1], .3, s)) quad(mat, off(s, t, side - w / 2), off(s, t, side + w / 2), off(s, to, side - w / 2), off(s, to, side + w / 2), .055); };
      // Lane paint: a double yellow line on two-way streets, dashed white between lanes running the same way.
      if (!oneway && half > 5) { line(yellow, -.18, .12); line(yellow, .18, .12); }
      if (Math.floor(t / 3) % 3 === 0) {
        if (oneway && lanes > 1) for (let k = 1; k < lanes; k++) line(white, (k - lanes / 2) * 3.2, .13);
        else if (!oneway && lanes > 3) for (const side of [-3.3, 3.3]) line(white, side, .13);
      }
      for (const side of [-1, 1]) {
        const p = off(s, mid, side * (half + 1.6));
        if (onStreet(p[0], p[1], .2, s)) continue;
        const q = off(s, mid, side * (half + .2)); if (onStreet(q[0], q[1], 0, s)) continue;
        quad(walk, off(s, t, side * half), off(s, t, side * (half + 3)), off(s, to, side * half), off(s, to, side * (half + 3)), .14);
        quad(curb, off(s, t, side * half), off(s, t, side * half), off(s, to, side * half), off(s, to, side * half), .02, .15);
      }
    }
  }
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), std({ color: 0x77736a, roughness: 1 }));
  const centre = BUILDINGS.reduce((a, b) => [a[0] + b[1][0] / BUILDINGS.length, a[1] + b[1][1] / BUILDINGS.length], [0, 0]);
  ground.rotation.x = -Math.PI / 2; ground.position.set(centre[0], -.02, centre[1]); ground.receiveShadow = true;

  // Parks, with trees placed inside their mapped outlines.
  const grass = [];
  for (const flat of PARKS) {
    const v = points(flat).map(([x, z]) => new THREE.Vector2(x, z));
    if (v.length > 2 && v[0].equals(v.at(-1))) v.pop();
    for (const tri of THREE.ShapeUtils.triangulateShape(v, [])) for (const i of tri) grass.push(v[i].x, .01, v[i].y);
  }
  const lawn = new THREE.BufferGeometry(); lawn.setAttribute('position', new THREE.Float32BufferAttribute(grass, 3));
  lawn.setAttribute('normal', new THREE.Float32BufferAttribute(grass.map((_, i) => i % 3 === 1 ? 1 : 0), 3));

  const scenery = createScenery({ group, rnd, canvasTex, height: () => 0, clear: (x, z) => !onStreet(x, z, -1.5) });
  const trees = [];
  for (const flat of PARKS) {
    const ring = points(flat), xs = ring.map(p => p[0]), zs = ring.map(p => p[1]), x0 = Math.min(...xs), z0 = Math.min(...zs), w = Math.max(...xs) - x0, h = Math.max(...zs) - z0;
    for (let i = 0; i < Math.min(500, w * h / 130); i++) { const x = x0 + rnd() * w, z = z0 + rnd() * h; if (scenery.inside([flat], x, z) && !onStreet(x, z, 3)) trees.push([x, z, 2 + rnd() * 2]); }
  }

  // Draw order matters: textured road first, then everything else.
  for (const { mat, pos, uv, idx } of batches.values()) {
    const g = new THREE.BufferGeometry(); g.setIndex(idx); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; group.add(m);
  }
  group.add(ground, new THREE.Mesh(lawn, std({ color: 0x55703a })));
  scenery.buildings(BUILDINGS.map(([tall, ring, church]) => [tall, ring, church ? 'stone' : null]));

  const o = new THREE.Object3D();
  const instances = (geo, mat, list) => {
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach(([x, y, z, sx = 1, sy = 1, sz = 1, ry = 0], i) => { o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.set(0, ry, 0); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.castShadow = true; m.computeBoundingSphere(); group.add(m); return m;
  };
  const cube = new THREE.BoxGeometry(1, 1, 1), pole = new THREE.CylinderGeometry(.5, .5, 1, 8), ball = new THREE.IcosahedronGeometry(1, 1);
  instances(pole, std({ color: 0x4a3426 }), trees.map(([x, z, r]) => [x, r * .9, z, .5, r * 1.8, .5]));
  instances(ball, std({ color: 0x44702f, flatShading: true }), trees.map(([x, z, r]) => [x, r * 2.2, z, r * 1.2, r, r * 1.2]));

  // The elevated 1 train: a steel deck on pairs of columns. The columns are solid.
  const steel = std({ color: 0x4d5a50, metalness: .6, roughness: .6 }), girders = [], columns = [];
  for (const flat of RAIL) {
    const p = points(flat); let run = 0;
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, az] = p[i], [bx, bz] = p[i + 1], len = Math.hypot(bx - ax, bz - az), ry = Math.atan2(bx - ax, bz - az);
      girders.push([(ax + bx) / 2, 7.4, (az + bz) / 2, 4.2, 1.2, len + .5, ry]);
      for (; run < len; run += 18) for (const side of [-2.2, 2.2]) {
        const x = ax + (bx - ax) * run / len + Math.cos(ry) * side, z = az + (bz - az) * run / len - Math.sin(ry) * side;
        columns.push([x, 3.4, z, .55, 6.8, .55]); obstacles.push([x, z, .4]);
      }
      run -= len;
    }
  }
  instances(cube, steel, girders); instances(cube, steel, columns);

  // Traffic lights at the mapped signals. Cross directions take turns.
  const lamps = [0, 1].map(() => ({ red: new THREE.MeshBasicMaterial({ color: 0xff2a1a }), green: new THREE.MeshBasicMaterial({ color: 0x18e070 }) }));
  const posts = [], heads = [], bulbs = [[], []];
  for (const [x, z] of SIGNALS) {
    const here = nearestStreet(x, z); if (!here) continue;
    const { dx, dz, half } = here.s, group2 = Math.abs(dx) > Math.abs(dz) ? 1 : 0;
    for (const way of [-1, 1]) {
      const px = x - dz * way * (half + .7) + dx * way * (half * .8), pz = z + dx * way * (half + .7) + dz * way * (half * .8);
      if (onStreet(px, pz, -.2)) continue;
      posts.push([px, 1.8, pz, .18, 3.6, .18]); heads.push([px, 4, pz, .36, 1, .36]);
      for (const f of [-.19, .19]) bulbs[group2].push([px + dx * f, 4, pz + dz * f, .22, .22, .22]);
    }
  }
  const black = std({ color: 0x17191c, metalness: .5 });
  instances(pole, black, posts); instances(cube, std({ color: 0xd8a416 }), heads);
  const lights = bulbs.map((list, i) => instances(ball, lamps[i].red, list.map(([x, y, z]) => [x, y, z, .13, .13, .13])));

  // Green street-name signs where two named streets meet.
  const textures = new Map();
  const blade = name => {
    if (!textures.has(name)) textures.set(name, new THREE.MeshBasicMaterial({ map: canvasTex(256, 56, c => {
      c.fillStyle = '#0b6b43'; c.fillRect(0, 0, 256, 56); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 34px Arial, sans-serif'; c.fillText(name, 128, 30, 240);
    }) }));
    return textures.get(name);
  };
  const plate = new THREE.BoxGeometry(2, .44, .05), green = std({ color: 0x0b6b43 }), blades = new Map(), stems = [];
  for (const [x, z, a, b] of CORNERS) {
    // Step off the roadway to the nearest free corner.
    let spot = null;
    for (let r = 4; r < 24 && !spot; r += 1.5) for (let k = 0; k < 8 && !spot; k++) { const px = x + Math.cos(k * .785 + .39) * r, pz = z + Math.sin(k * .785 + .39) * r; if (!onStreet(px, pz, .6)) spot = [px, pz]; }
    if (!spot) continue;
    stems.push([spot[0], 1.6, spot[1], .12, 3.2, .12]);
    [a, b].forEach((name, k) => {
      const s = nearby(x, z).filter(q => q.name === name).map(q => closest(q, x, z)).sort((p, q) => p.d - q.d)[0];
      if (!blades.has(name)) blades.set(name, []);
      blades.get(name).push([spot[0], 3.35 + k * .48, spot[1], 1, 1, 1, s ? Math.atan2(s.s.dx, s.s.dz) + Math.PI / 2 : 0]);
    });
  }
  instances(pole, black, stems);
  for (const [name, list] of blades) { const face = blade(NAMES[name]); instances(plate, [green, green, green, green, face, face], list).castShadow = false; }

  // Name signs on the wall of the building each mapped place is in, facing the nearest street.
  const signed = addSigns(group, canvasTex);
  // Subway entrances: a dark stair rail and a green globe lamp at each mapped one.
  const stairs = ENTRANCES.filter(([x, z]) => !onStreet(x, z, .2));
  instances(cube, std({ color: 0x14261c, metalness: .5 }), stairs.map(([x, z]) => [x, .55, z, 1.6, 1.1, .12]));
  instances(pole, black, stairs.map(([x, z]) => [x + .9, 1.4, z, .1, 2.8, .1]));
  instances(ball, new THREE.MeshBasicMaterial({ color: 0x1fbf5f }), stairs.map(([x, z]) => [x + .9, 2.95, z, .22, .22, .22]));

  // Start on Dyckman Street, where the parkway exit comes down; a short run of it also serves the menu camera.
  const dyckman = NAMES.indexOf('Dyckman St');
  const start = segments.filter(s => s.name === dyckman).map(s => closest(s, -4650, 9390)).sort((a, b) => a.d - b.d)[0];
  let { dx, dz } = start.s; if (dx > 0) { dx = -dx; dz = -dz; } // head inland, which is towards -x
  const dir = new V(dx, 0, dz), side = new V(-dz, 0, dx);
  const samples = Array.from({ length: 40 }, (_, i) => ({ p: new V(start.px + dx * i * 3, 0, start.pz + dz * i * 3), dir, side, slope: 0, curve: 0 }));

  // Keeps a car on the streets and off the train columns.
  const confine = car => {
    const fx = Math.sin(car.heading), fz = Math.cos(car.heading);
    let bump = 0;
    const push = (nx, nz, over, along) => {
      car.pos.x -= nx * over; car.pos.z -= nz * over;
      const into = Math.max(0, (fx * nx + fz * nz) * car.v);
      bump = Math.max(bump, into / 60); car.v *= 1 - Math.min(.35, into / 100); car.lat *= .5;
      if (car.sim) car.sim.r *= .8;
      if (along) { // turn to run along the kerb
        const want = Math.atan2(along[0], along[1]) + (fx * along[0] + fz * along[1] < 0 ? Math.PI : 0), d = Math.atan2(Math.sin(want - car.heading), Math.cos(want - car.heading));
        if (into > 1) car.heading += d * .18;
      }
    };
    const c = nearestStreet(car.pos.x, car.pos.z);
    const limit = c.s.half - .9;
    if (c.d > limit) push((car.pos.x - c.px) / c.d, (car.pos.z - c.pz) / c.d, c.d - limit, [c.s.dx, c.s.dz]);
    for (const [x, z, r] of obstacles) {
      const gx = x - car.pos.x, gz = z - car.pos.z, reach = r + 1.1;
      if (Math.abs(gx) > reach || Math.abs(gz) > reach) continue;
      const d = Math.hypot(gx, gz); if (d < reach && d > .01) push(gx / d, gz / d, reach - d);
    }
    return bump;
  };

  let clock = 0, phase = -1;
  const tick = dt => {
    clock += dt;
    const now = Math.floor(clock / 25) % 2;
    if (now !== phase) { phase = now; lights.forEach((l, i) => { l.material = lamps[i][i === phase ? 'green' : 'red']; }); }
  };
  tick(0);

  // The street the car is on, and the next named one crossing nearby.
  const where = pos => {
    const c = nearestStreet(pos.x, pos.z), name = NAMES[c.s.name] || 'Inwood';
    let cross = '', best = 120;
    for (const [x, z, a, b] of CORNERS) {
      if (a !== c.s.name && b !== c.s.name) continue;
      const d = Math.hypot(x - pos.x, z - pos.z); if (d < best) { best = d; cross = NAMES[a === c.s.name ? b : a]; }
    }
    return { name, cross, metres: best };
  };
  // A local street map, forward of travel being north-up.
  const map = (g, pos) => {
    const at = (x, z) => [80 - (x - pos.x) * .27, 80 - (z - pos.z) * .27];
    g.lineCap = 'round';
    for (const s of new Set(nearby(pos.x, pos.z, 6))) { g.lineWidth = Math.max(2, s.half * .5); g.beginPath(); g.moveTo(...at(s.ax, s.az)); g.lineTo(...at(s.bx, s.bz)); g.stroke(); }
  };
  // Back onto the nearest street, pointing along it.
  const recover = car => {
    const c = nearestStreet(car.pos.x, car.pos.z), along = Math.sin(car.heading) * c.s.dx + Math.cos(car.heading) * c.s.dz < 0 ? -1 : 1;
    car.pos.set(c.px, 0, c.pz); car.heading = Math.atan2(c.s.dx * along, c.s.dz * along); car.v = car.lat = 0;
  };

  const def = { name: 'Inwood', sky: [0x3a6fb5, 0xcfe0ef], sun: 0xfff1dc, light: 2.8, fog: .0009, ground: 0x77736a, kind: 'inwood', wet: 0, night: 0 };
  return { def, group, samples, length: 1, step: 3, startIdx: 0, finishIdx: Infinity, open: true, roam: true, signed, tick, confine, where, map, recover };
}
