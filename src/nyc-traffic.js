// Civilian traffic for the parkway's other carriageway: sedans, SUVs, yellow cabs, vans and pickups.
// (Trucks and buses are not allowed on the Henry Hudson Parkway.)
import * as THREE from 'three';

// Boxes are [width, height, length, centre height, centre along the car].
const TYPES = [
  { share: .34, paint: [[1.85, .6, 4.6, .65, 0], [1.66, .1, 2.0, 1.45, -.25]], glass: [[1.7, .52, 2.2, 1.15, -.25]] },                     // sedan
  { share: .28, paint: [[1.98, .8, 4.7, .8, 0], [1.9, .12, 2.9, 1.82, -.5]], glass: [[1.92, .6, 2.9, 1.48, -.5]] },                       // SUV
  { share: .2, paint: [[1.85, .6, 4.7, .65, 0], [1.66, .1, 2.1, 1.47, -.25]], glass: [[1.7, .52, 2.3, 1.17, -.25]], cab: true },          // taxi
  { share: .1, paint: [[2.05, 1.7, 3.9, 1.35, -.6], [2.0, .8, 1.3, .9, 2.0]], glass: [[2.02, .6, .9, 1.6, 1.75]] },                       // van
  { share: .08, paint: [[2.0, .7, 5.4, .75, 0], [1.9, .75, 1.7, 1.45, .7], [.1, .4, 2.0, 1.3, -1.6]], glass: [[1.94, .5, 1.5, 1.5, .75]] } // pickup
];
const COLOURS = [0xe8e9eb, 0x1b1d21, 0x1b1d21, 0x9aa0a8, 0x55595f, 0x8a1f1f, 0x1f3f73, 0x274a36, 0xc9c2b4];

function merge(parts) {
  const pos = [], nor = [];
  for (const g of parts) { const flat = g.toNonIndexed(); pos.push(...flat.attributes.position.array); nor.push(...flat.attributes.normal.array); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return out;
}
const boxes = list => list.map(([w, h, l, y, z]) => new THREE.BoxGeometry(w, h, l).translate(0, y, z));
const lamps = (z, y) => [-.65, .65].map(x => new THREE.BoxGeometry(.34, .14, .06).translate(x, y, z));

// Instanced vehicle meshes for a list of cars; draw() places each one where `at` puts it.
function fleet(group, cars, rnd) {
  const std = o => new THREE.MeshStandardMaterial(o);
  const paint = std({ color: 0xffffff, metalness: .45, roughness: .3 }), glass = std({ color: 0x141a22, metalness: .8, roughness: .08 }), tyre = std({ color: 0x15161a, roughness: .9 });
  const head = new THREE.MeshBasicMaterial({ color: 0xfff4d6 }), tail = new THREE.MeshBasicMaterial({ color: 0xc01818 }), sign = new THREE.MeshBasicMaterial({ color: 0xffe28a });
  const fleets = TYPES.map((t, k) => {
    const mine = cars.filter(c => c.type === k), half = halfLength(k);
    const wheels = [-1, 1].flatMap(sx => [-1, 1].map(sz => new THREE.CylinderGeometry(.36, .36, .26, 10).rotateZ(Math.PI / 2).translate(sx * .9, .36, sz * (half - .85))));
    const parts = [[merge(boxes(t.paint)), paint], [merge(boxes(t.glass)), glass], [merge(wheels), tyre], [merge(lamps(half, .75)), head], [merge(lamps(-half, .8)), tail]];
    if (t.cab) parts.push([new THREE.BoxGeometry(.7, .2, .3).translate(0, 1.62, -.25), sign]);
    const meshes = parts.map(([geo, mat]) => { const m = new THREE.InstancedMesh(geo, mat, mine.length); m.frustumCulled = false; group.add(m); return m; });
    mine.forEach((c, i) => meshes[0].setColorAt(i, new THREE.Color(t.cab ? 0xf7b500 : COLOURS[Math.floor(rnd() * COLOURS.length)])));
    return { mine, meshes };
  });
  const o = new THREE.Object3D(); o.rotation.order = 'YXZ';
  return at => {
    for (const { mine, meshes } of fleets) {
      mine.forEach((c, i) => { at(c, o); o.updateMatrix(); for (const m of meshes) m.setMatrixAt(i, o.matrix); });
      for (const m of meshes) m.instanceMatrix.needsUpdate = true;
    }
  };
}
const halfLength = k => Math.max(...TYPES[k].paint.map(p => Math.abs(p[4]) + p[2] / 2));
const pickType = rnd => { let pick = rnd(), type = 0; while (type < TYPES.length - 1 && pick > TYPES[type].share) pick -= TYPES[type++].share; return type; };
// Puts a vehicle on the road: d is a fractional sample index, x the distance right of the centre line.
const onRoad = (road, c, o) => {
  const k = Math.min(road.length - 2, Math.floor(c.d)), a = road[k], b = road[k + 1];
  o.position.lerpVectors(a.p, b.p, c.d - k).addScaledVector(a.side, c.x); o.rotation.set(-Math.atan(a.slope || 0), Math.atan2(a.dir.x, a.dir.z), 0);
};

// The other carriageway.
export function createTraffic({ group, road, rnd, step }) {
  // Vehicles are placed one by one with uneven gaps, so they bunch and thin out.
  const cars = [];
  for (let d = 0; d < road.length - 1; d += (rnd() < .3 ? 4 + rnd() * 6 : 12 + rnd() * 40) / step) {
    const type = pickType(rnd), lane = Math.floor(rnd() * 3);
    cars.push({ d, type, x: (lane - 1) * 3.6 + (rnd() - .5) * .5, v: 19 + lane * 2.2 + rnd() * 4 });
  }
  const draw = fleet(group, cars, rnd);
  return { tick(dt) { draw((c, o) => { c.d = (c.d + c.v * dt / step) % (road.length - 1); onRoad(road, c, o); }); } };
}

// Traffic in the player's own lanes. It stays in a window around the player, follows the car in front,
// changes lanes when held up, and treats the player as one more vehicle.
const LANES = [-5.65, 0, 5.5], CRUISE = [25, 22.5, 20]; // left, middle, right; metres a second
export function createLiveTraffic({ group, road, rnd, step, from }) {
  const cars = [], BEHIND = 250, AHEAD = 850, end = (road.length - 2) * step;
  // Positions are metres along the road.
  let s = from + 50;
  while (cars.length < 48) {
    const lane = Math.floor(rnd() * 3);
    s += 10 + rnd() * 28;
    const want = CRUISE[lane] + (rnd() - .5) * 3, type = pickType(rnd);
    cars.push({ s, d: s / step, type, lane, x: LANES[lane], v: want, want, half: halfLength(type), wait: rnd() * 3 });
  }
  const draw = fleet(group, cars, rnd);
  const you = { s: from, x: 0, v: 0, half: 2.3 };
  // Finds the player in road terms, searching near where they were last.
  let at = Math.round(from / step);
  const locate = player => {
    let best = at, near = Infinity;
    const scan = (a, b) => { for (let i = Math.max(0, a); i < Math.min(road.length, b); i++) { const d = (road[i].p.x - player.pos.x) ** 2 + (road[i].p.z - player.pos.z) ** 2; if (d < near) { near = d; best = i; } } };
    scan(at - 20, at + 20);
    if (near > 30 * 30) scan(0, road.length);
    at = best;
    const r = road[at], dx = player.pos.x - r.p.x, dz = player.pos.z - r.p.z;
    Object.assign(you, { s: at * step + dx * r.dir.x + dz * r.dir.z, x: dx * r.side.x + dz * r.side.z, v: player.v });
  };
  // The nearest vehicle ahead and behind in a lane.
  const around = (c, x) => {
    let ahead = null, front = Infinity, back = Infinity, closing = 0;
    for (const o of [...cars, you]) {
      if (o === c || Math.abs(o.x - x) > 2.6) continue;
      const d = o.s - c.s, gap = Math.abs(d) - o.half - c.half;
      if (d >= 0) { if (gap < front) { front = gap; ahead = o; } } else if (gap < back) { back = gap; closing = o.v - c.v; }
    }
    return { ahead, front, back, closing };
  };
  const recycle = c => {
    // Move a car that has left the window to the other side of it, into a gap.
    const forward = c.s < you.s;
    for (let tries = 0; tries < 6; tries++) {
      const s = forward ? you.s + AHEAD - rnd() * 350 : you.s - BEHIND + 20 + rnd() * 80;
      if (s < 10 || s > end) continue;
      if (cars.some(o => o !== c && o.lane === c.lane && Math.abs(o.s - s) < 25)) continue;
      c.s = s; c.v = c.want; c.x = LANES[c.lane]; return;
    }
  };
  const drive = (c, dt) => {
    const { ahead, front } = around(c, c.x), safe = 5 + c.v * 1.2;
    let a = 2 * (1 - c.v / c.want);
    if (ahead && front < safe * 2) a = Math.min(a, 2.5 * (1 - (safe / Math.max(1, front)) ** 2) + (ahead.v - c.v) * .6);
    c.v = Math.max(0, c.v + Math.max(-9, a) * dt);
    // Never drive into the vehicle in front.
    if (ahead && front < c.v * dt + .5) c.v = Math.min(c.v, Math.max(0, ahead.v));
    c.s = Math.min(end, c.s + c.v * dt);
    c.wait -= dt;
    if (c.wait < 0 && ahead && front < safe * 1.6 && ahead.v < c.want - 1.5) {
      for (const lane of [c.lane - 1, c.lane + 1]) {
        if (!LANES[lane] && LANES[lane] !== 0) continue;
        const gap = around(c, LANES[lane]);
        if (gap.front > safe && gap.back > 10 + Math.max(0, gap.closing) * 2.5) { c.lane = lane; c.wait = 6; break; }
      }
    }
    c.x += Math.max(-1.6 * dt, Math.min(1.6 * dt, LANES[c.lane] - c.x));
  };
  // Pushes the player out of any vehicle they overlap and returns how hard the knock was.
  const bump = player => {
    let hit = 0, from = null;
    for (const c of cars) {
      const along = c.s - you.s, across = c.x - you.x, long = c.half + you.half - Math.abs(along), wide = 2.1 - Math.abs(across);
      if (long <= 0 || wide <= 0) continue;
      const r = road[Math.min(road.length - 1, Math.round(c.s / step))];
      if (wide < long * .7) { // side swipe
        const push = -Math.sign(across || 1) * wide;
        player.pos.addScaledVector(r.side, push); you.x += push; player.v *= .995; hit = Math.max(hit, .12);
      } else {
        const push = -Math.sign(along || 1) * long, speed = Math.abs(player.v - c.v);
        player.pos.addScaledVector(r.dir, push); you.s += push;
        const shared = (player.v + c.v) / 2; player.v = shared + (along > 0 ? -1.5 : 1.5); c.v = Math.max(0, shared + (along > 0 ? 1.5 : -1.5));
        hit = Math.max(hit, speed / 30);
      }
      from = r.p.clone().addScaledVector(r.side, c.x);
    }
    return { hit, from };
  };
  const place = () => draw((c, o) => { c.d = c.s / step; onRoad(road, c, o); });
  return {
    cars,
    reset(player) { at = Math.round(from / step); locate(player); let s = you.s + 40; for (const c of cars) { s += 10 + rnd() * 28; c.s = s; c.v = c.want; c.x = LANES[c.lane]; } place(); },
    tick(dt, player) {
      if (player) locate(player);
      if (dt > 0) for (const c of cars) { if (c.s < you.s - BEHIND || c.s > you.s + AHEAD || c.s >= end) recycle(c); drive(c, dt); }
      const result = player && dt > 0 ? bump(player) : { hit: 0, from: null };
      place();
      return result;
    }
  };
}
