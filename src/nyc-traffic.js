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

export function createTraffic({ group, road, rnd, step }) {
  // Vehicles are placed one by one with uneven gaps, so they bunch and thin out.
  const cars = [];
  for (let d = 0; d < road.length - 1; d += (rnd() < .3 ? 4 + rnd() * 6 : 12 + rnd() * 40) / step) {
    let pick = rnd(), type = 0;
    while (type < TYPES.length - 1 && pick > TYPES[type].share) pick -= TYPES[type++].share;
    const lane = Math.floor(rnd() * 3);
    cars.push({ d, type, x: (lane - 1) * 3.6 + (rnd() - .5) * .5, v: 19 + lane * 2.2 + rnd() * 4 });
  }
  const std = o => new THREE.MeshStandardMaterial(o);
  const paint = std({ color: 0xffffff, metalness: .45, roughness: .3 }), glass = std({ color: 0x141a22, metalness: .8, roughness: .08 }), tyre = std({ color: 0x15161a, roughness: .9 });
  const head = new THREE.MeshBasicMaterial({ color: 0xfff4d6 }), tail = new THREE.MeshBasicMaterial({ color: 0xc01818 }), sign = new THREE.MeshBasicMaterial({ color: 0xffe28a });
  const fleets = TYPES.map((t, k) => {
    const mine = cars.filter(c => c.type === k), half = Math.max(...t.paint.map(p => Math.abs(p[4]) + p[2] / 2));
    const wheels = [-1, 1].flatMap(sx => [-1, 1].map(sz => new THREE.CylinderGeometry(.36, .36, .26, 10).rotateZ(Math.PI / 2).translate(sx * .9, .36, sz * (half - .85))));
    const parts = [[merge(boxes(t.paint)), paint], [merge(boxes(t.glass)), glass], [merge(wheels), tyre], [merge(lamps(half, .75)), head], [merge(lamps(-half, .8)), tail]];
    if (t.cab) parts.push([new THREE.BoxGeometry(.7, .2, .3).translate(0, 1.62, -.25), sign]);
    const meshes = parts.map(([geo, mat]) => { const m = new THREE.InstancedMesh(geo, mat, mine.length); m.frustumCulled = false; group.add(m); return m; });
    mine.forEach((c, i) => meshes[0].setColorAt(i, new THREE.Color(t.cab ? 0xf7b500 : COLOURS[Math.floor(rnd() * COLOURS.length)])));
    return { mine, meshes };
  });
  const o = new THREE.Object3D();
  return {
    tick(dt) {
      for (const { mine, meshes } of fleets) {
        mine.forEach((c, i) => {
          c.d = (c.d + c.v * dt / step) % (road.length - 1);
          const k = Math.floor(c.d), a = road[k], b = road[k + 1];
          o.position.lerpVectors(a.p, b.p, c.d - k).addScaledVector(a.side, c.x); o.rotation.y = Math.atan2(a.dir.x, a.dir.z); o.updateMatrix();
          for (const m of meshes) m.setMatrixAt(i, o.matrix);
        });
        for (const m of meshes) m.instanceMatrix.needsUpdate = true;
      }
    }
  };
}
