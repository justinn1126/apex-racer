// Manhattan and the Bronx beside the parkway, built from mapped data: real footprints, heights,
// shoreline, parks and ramps. Facade styles are guesses from height; the data has no materials.
import * as THREE from 'three';
import { BUILDINGS, RAMPS, WATER, PARKS } from './nyc-geo.js';

const BAY = 3.2, FLOOR = 3.2; // one window bay and one storey, in metres
const std = o => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .85, ...o });
const points = flat => Array.from({ length: flat.length / 2 }, (_, i) => [flat[i * 2], flat[i * 2 + 1]]);

export function createScenery({ group, rnd, canvasTex, clear, height }) {
  // Flat shapes (water, parks, roofs) from an outline.
  const polygon = (ring, y, pos) => {
    const v = ring.map(([x, z]) => new THREE.Vector2(x, z));
    if (v.length > 2 && v[0].equals(v.at(-1))) v.pop();
    for (const tri of THREE.ShapeUtils.triangulateShape(v, [])) for (const i of tri) pos.push(v[i].x, y, v[i].y);
  };
  const solid = (pos, mat) => {
    if (!pos.length) return;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
    // Flat ground faces up whichever way the outline was wound.
    const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
    const m = new THREE.Mesh(g, mat); m.receiveShadow = true; m.frustumCulled = false; group.add(m); return m;
  };

  const ground = () => {
    const water = [], parks = [];
    for (const r of WATER) polygon(points(r), -.38, water);
    for (const r of PARKS) polygon(points(r), -.44, parks);
    solid(parks, std({ color: 0x4c6434, roughness: .95 }));
    solid(water, std({ color: 0x2b4a58, metalness: .35, roughness: .22 }));
  };

  // Whether a point is inside any of the outlines.
  const inside = (rings, x, z) => rings.some(r => {
    let hit = false;
    for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > z) !== (r[j + 1] > z) && x < (r[j] - r[i]) * (z - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) hit = !hit;
    return hit;
  });

  // One storey by two bays, tiled across a wall.
  const facade = (wall, frame, glass, w, h, mortar) => canvasTex(128, 64, g => {
    g.fillStyle = wall; g.fillRect(0, 0, 128, 64);
    if (mortar) { g.fillStyle = 'rgba(0,0,0,.16)'; for (let y = 3; y < 64; y += 5) { g.fillRect(0, y, 128, 1); for (let x = (y % 10) * 2; x < 128; x += 16) g.fillRect(x, y - 4, 1, 4); } }
    for (const x of [32, 96]) {
      g.fillStyle = frame; g.fillRect(x - w / 2 - 3, 32 - h / 2 - 3, w + 6, h + 8);
      g.fillStyle = glass; g.fillRect(x - w / 2, 32 - h / 2, w, h);
      g.fillStyle = 'rgba(190,215,235,.25)'; g.fillRect(x - w / 2, 32 - h / 2, w, h * .35);
      if (rnd() < .5) { g.fillStyle = '#c9c1ae'; g.fillRect(x - w / 2, 32 - h / 2, w, h * (.2 + rnd() * .4)); } // blind
      g.fillStyle = frame; g.fillRect(x - w / 2, 31, w, 2);
    }
  });
  const styles = {
    brick: facade('#96503c', '#d9cfbd', '#27313d', 26, 34, true),
    tan: facade('#b99a70', '#6d5c46', '#2a3440', 26, 34, true),
    stone: facade('#cbc3b2', '#8d8576', '#2b3644', 24, 36, false),
    concrete: facade('#a9a9a4', '#dcdcd6', '#31404f', 52, 30, false),
    glass: facade('#566f86', '#93a9bd', '#3f5a73', 58, 58, false)
  };
  const shop = canvasTex(256, 64, g => {
    g.fillStyle = '#4a4540'; g.fillRect(0, 0, 256, 64);
    const awnings = ['#7d2b24', '#24452f', '#27365c', '#3b3b3b'];
    for (let k = 0; k < 4; k++) { const x = k * 64; g.fillStyle = '#1d2630'; g.fillRect(x + 5, 24, 54, 40); g.fillStyle = '#e9d9a8'; g.fillRect(x + 9, 30, 30, 22); g.fillStyle = awnings[k]; g.fillRect(x + 3, 14, 58, 11); g.fillStyle = '#e8e4da'; g.fillRect(x + 14, 17, 36, 3); }
  });
  const materials = { ...Object.fromEntries(Object.entries(styles).map(([k, map]) => [k, std({ map, vertexColors: true, roughness: k === 'glass' ? .2 : .85, metalness: k === 'glass' ? .6 : 0 })])),
    shop: std({ map: shop, vertexColors: true }), roof: std({ vertexColors: true, roughness: .95 }), trim: std({ vertexColors: true }) };

  // Walls are merged per stretch of city so that only the nearby ones are drawn.
  const buildings = (list = BUILDINGS) => {
    const chunks = new Map(), towers = [];
    const bucket = (z, kind) => { const k = kind + Math.floor(z / 600); if (!chunks.has(k)) chunks.set(k, { kind, pos: [], uv: [], col: [] }); return chunks.get(k); };
    const wall = (b, a, c, y0, y1, u0, u1, v0, v1, shade) => {
      for (const [p, y, u, v] of [[a, y0, u0, v0], [c, y0, u1, v0], [a, y1, u0, v1], [c, y0, u1, v0], [c, y1, u1, v1], [a, y1, u0, v1]]) { b.pos.push(p[0], y, p[1]); b.uv.push(u, v); b.col.push(shade.r, shade.g, shade.b); }
    };
    for (const [tall, flat, style] of list) {
      const ring = points(flat);
      if (ring.some(([x, z], i) => { const [nx, nz] = ring[(i + 1) % ring.length]; return !clear(x, z, 1) || !clear((x + nx) / 2, (z + nz) / 2, 1); })) continue;
      const cx = ring.reduce((a, p) => a + p[0], 0) / ring.length, cz = ring.reduce((a, p) => a + p[1], 0) / ring.length;
      const r = rnd(), kind = style ? style : tall > 55 ? (r < .5 ? 'glass' : 'concrete') : tall > 30 ? (r < .4 ? 'brick' : r < .65 ? 'tan' : r < .85 ? 'stone' : 'concrete') : r < .6 ? 'brick' : r < .8 ? 'tan' : 'stone';
      const tint = new THREE.Color().setScalar(.82 + rnd() * .28), base = height(cz) > 4 ? 0 : -.5, floors = Math.max(1, Math.round(tall / FLOOR));
      const b = bucket(cz, kind), ground = bucket(cz, 'shop'), trim = bucket(cz, 'trim'), lip = new THREE.Color(kind === 'brick' || kind === 'tan' ? 0xd6ccb8 : 0x8f9094);
      let u = 0;
      ring.forEach((p, i) => {
        const q = ring[(i + 1) % ring.length], bays = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / BAY));
        const shopped = tall > 12 && bays > 2 && kind !== 'glass', from = shopped ? 4 : base;
        if (shopped) wall(ground, p, q, base, 4, 0, bays / 8, 0, 1, tint);
        wall(b, p, q, from, tall, u / 2, (u + bays) / 2, from / FLOOR, floors, tint);
        wall(trim, p, q, tall, tall + 1, 0, 1, 0, 1, lip); // parapet
        u += bays;
      });
      const roof = bucket(cz, 'roof'), pos = [], dark = new THREE.Color().setHSL(.05, .06, .16 + rnd() * .2);
      polygon(ring, tall + .1, pos);
      for (let i = 0; i < pos.length; i += 3) { roof.pos.push(pos[i], pos[i + 1], pos[i + 2]); roof.uv.push(0, 0); roof.col.push(dark.r, dark.g, dark.b); }
      towers.push({ x: cx, z: cz, tall, kind, ring });
    }
    for (const { kind, pos, uv, col } of chunks.values()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.computeVertexNormals(); g.computeBoundingSphere();
      const m = new THREE.Mesh(g, materials[kind]); m.castShadow = m.receiveShadow = true; group.add(m);
    }
    return towers;
  };

  // Ramp centre lines, resampled like the main road.
  const ramps = RAMPS.map(([lanes, , flat]) => {
    const p = points(flat), path = [];
    for (let i = 0; i < p.length - 1; i++) {
      const [ax, az] = p[i], [bx, bz] = p[i + 1], len = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(len / 3));
      for (let k = i ? 1 : 0; k <= n; k++) {
        const x = ax + (bx - ax) * k / n, z = az + (bz - az) * k / n;
        path.push({ p: new THREE.Vector3(x, height(z), z), side: new THREE.Vector3(-(bz - az) / (len || 1), 0, (bx - ax) / (len || 1)) });
      }
    }
    return { half: Math.max(1, lanes) * 1.8 + .9, path };
  });

  return { ground, buildings, ramps, inside, parks: PARKS, water: WATER };
}
