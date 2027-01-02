// Car model, shared physics and the computer drivers.
import * as THREE from 'three';
import { HALF } from './tracks.js';
// Circuits wrap around; one-way roads stop at their ends.
const wrap = (track, i) => track.open ? Math.max(0, Math.min(track.samples.length - 1, i)) : (i + track.samples.length) % track.samples.length;
import { simulate, createState, DRIVETRAINS, PARTS } from './sim.js';
const V = THREE.Vector3;
// Body shapes: side profiles (z, height) for the shell, windows and roof, plus proportions.
const BODIES = {
  coupe: { low: [[-2.2, .42], [2.15, .42], [2.3, .62], [1.9, .82], [.8, .95], [-1.7, 1.02], [-2.25, .92]], glass: [[-1.35, 1], [-.75, 1.42], [.15, 1.42], [.9, .95]], roof: [[-.72, 1.41], [.12, 1.41], [.02, 1.48], [-.62, 1.48]], wing: [1.32, -2.05, 2] },
  super: { low: [[-2.2, .4], [2.2, .4], [2.45, .52], [1.6, .72], [.7, .85], [-1.2, 1.05], [-2.2, 1.05]], glass: [[-1, 1], [-.45, 1.3], [.2, 1.28], [1.15, .8]], roof: [[-.45, 1.29], [.18, 1.27], [.05, 1.34], [-.35, 1.35]], wing: [1.4, -2.05, 2] },
  hyper: { low: [[-2.35, .38], [2.25, .38], [2.5, .48], [1.7, .7], [.9, .8], [-.9, .98], [-2.4, .9]], glass: [[-1.2, .95], [-.3, 1.27], [.4, 1.22], [1.35, .75]], roof: [[-.35, 1.26], [.35, 1.21], [.2, 1.3], [-.2, 1.32]], wing: [1.28, -2.2, 2.1], fin: true },
  muscle: { low: [[-2.35, .45], [2.3, .45], [2.38, .95], [.75, 1.06], [-1.5, 1.08], [-2.4, 1.05]], glass: [[-1.45, 1.06], [-.9, 1.5], [0, 1.5], [.6, 1.04]], roof: [[-.9, 1.49], [0, 1.49], [-.1, 1.57], [-.8, 1.57]], wing: [1.18, -2.25, 1.8], scoop: true },
  hatch: { low: [[-1.9, .45], [1.9, .45], [2.05, .75], [1.6, .95], [.9, 1.02], [-1.9, 1.08]], glass: [[-1.88, 1.06], [-1.65, 1.6], [0, 1.6], [.8, 1.02]], roof: [[-1.65, 1.59], [0, 1.59], [-.1, 1.66], [-1.55, 1.66]], wing: [1.66, -1.7, 1.5] },
  sedan: { low: [[-2.4, .45], [2.3, .45], [2.4, .75], [1.95, .9], [.95, 1], [-1.6, 1.06], [-2.45, 1]], glass: [[-1.5, 1.04], [-.95, 1.5], [.25, 1.5], [1, 1]], roof: [[-.95, 1.49], [.25, 1.49], [.12, 1.57], [-.82, 1.57]], wing: [1.12, -2.3, 1.6] },
  truck: { low: [[-2.4, .6], [2.25, .6], [2.35, 1.15], [1.0, 1.28], [-2.4, 1.28]], glass: [[-.55, 1.27], [-.45, 1.92], [.55, 1.92], [1.05, 1.26]], roof: [[-.45, 1.91], [.55, 1.91], [.45, 2], [-.4, 2]], wing: [1.4, -2.3, 1.7], wheel: .56 },
  roadster: { low: [[-2.1, .42], [2.15, .42], [2.3, .6], [1.8, .82], [.7, .96], [-1.4, .98], [-2.15, .88]], glass: [[.45, .95], [.5, .98], [.62, 1.3], [.85, .95]], roof: [[-.85, .97], [-.45, .97], [-.55, 1.22], [-.75, 1.22]], wing: [1.14, -1.95, 1.7] },
  formula: { low: [[-1.9, .35], [2.7, .35], [2.75, .45], [.9, .72], [-.2, .85], [-1.9, .75]], glass: [[-.1, .83], [.05, .98], [.25, .98], [.5, .8]], roof: [[-1.3, .78], [-.3, .84], [-.45, 1.2], [-.7, 1.2]], wing: [1.15, -2, 1.7], width: .7, track: 1.15, open: true }
};
export function carModel(color, style = 'coupe') {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const b = BODIES[style] || BODIES.coupe, width = b.width || 1.75, track = b.track || 1, radius = b.wheel || .44;
  const paint = new THREE.MeshPhysicalMaterial({ color, metalness: .55, roughness: .28, clearcoat: 1, clearcoatRoughness: .08 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0c141d, metalness: .95, roughness: .05 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0d0e10, roughness: .75 }), chrome = new THREE.MeshStandardMaterial({ color: 0xc8ccd2, metalness: 1, roughness: .2 });
  // A side profile extruded to width gives a smooth sports-car shell.
  const shell = (points, width, mat) => {
    const s = new THREE.Shape(); s.moveTo(...points[0]); points.slice(1).forEach(p => s.lineTo(...p));
    const geo = new THREE.ExtrudeGeometry(s, { depth: width, bevelEnabled: true, bevelSize: .1, bevelThickness: .12, bevelSegments: 3 });
    geo.translate(0, 0, -width / 2); geo.rotateY(-Math.PI / 2);
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; body.add(m); return m;
  };
  shell(b.low, width, paint);
  shell(b.glass, width * .77, glass);
  shell(b.roof, width * (b.open ? .5 : .71), paint);
  const add = (geo, mat, x, y, z, p = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; p.add(m); return m; };
  const [wy, wz, ww] = b.wing, spoiler = add(new THREE.BoxGeometry(ww, .08, .45), paint, 0, wy, wz);
  for (const s of [-.35, .35]) add(new THREE.BoxGeometry(.08, .3, .2), dark, s * ww, wy - .18, wz);
  add(new THREE.BoxGeometry(width + .25, .14, 4.2), dark, 0, radius - .08, 0);
  if (b.scoop) add(new THREE.BoxGeometry(.6, .18, 1), dark, 0, 1.13, 1.4);
  if (b.fin) add(new THREE.BoxGeometry(.06, .4, 1.3), paint, 0, 1.15, -1.55);
  if (b.open) { add(new THREE.BoxGeometry(2.3, .07, .55), paint, 0, .34, 2.55); for (const s of [-.75, .75]) add(new THREE.BoxGeometry(.55, .38, 1.7), paint, s * .85, .55, -.5); }
  const lamp = new THREE.MeshBasicMaterial({ color: 0xfff3d0 }), tail = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1205, emissiveIntensity: .8 });
  const noseZ = Math.max(...b.low.map(p => p[0])), tailZ = Math.min(...b.low.map(p => p[0]));
  for (const s of [-width * .35, width * .35]) { add(new THREE.BoxGeometry(.38, .12, .08), lamp, s, b.open ? .45 : radius + .28, noseZ + .06); add(new THREE.BoxGeometry(width * .28, .12, .08), tail, s, b.open ? .65 : radius + .4, tailZ - .08); }
  const tyre = new THREE.CylinderGeometry(radius, radius, b.open ? .5 : .38, 24); tyre.rotateZ(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(radius * .62, radius * .62, b.open ? .52 : .4, 10); rim.rotateZ(Math.PI / 2);
  const wheels = [[-track, 1.45], [track, 1.45], [-track, -1.45], [track, -1.45]].map(([x, z]) => {
    const pivot = new THREE.Group(), spin = new THREE.Group(); pivot.position.set(x, radius, z); g.add(pivot); pivot.add(spin);
    add(tyre, dark, 0, 0, 0, spin); add(rim, chrome, 0, 0, 0, spin); add(new THREE.BoxGeometry(.42, .08, .5), dark, 0, 0, 0, spin); return { pivot, spin };
  });
  const flames = [-.45, .45].map(x => { const f = add(new THREE.ConeGeometry(.13, 1.1, 10), new THREE.MeshBasicMaterial({ color: 0x55bbff, transparent: true, opacity: .85, blending: THREE.AdditiveBlending }), x, .55, tailZ - .65); f.rotation.x = -Math.PI / 2; f.visible = false; return f; });
  g.userData = { body, wheels, tail, flames, spoiler, wingY: wy };
  return g;
}
export class Car {
  constructor(spec, color, name, ai) {
    Object.assign(this, { spec, name, ai, mesh: carModel(color, spec.body), pos: new V(), heading: 0, v: 0, lat: 0, steer: 0, idx: 0, lap: 0, progress: 0, nitro: .5, boosting: false, skid: 0, finished: 0, lapStart: 0, laps: [], wobble: Math.random() * 7, bump: 0 });
  }
  place(track, idx, offset) {
    const s = track.samples[idx];
    this.exiting = this.arrived = false;
    this.pos.copy(s.p).addScaledVector(s.side, offset); this.heading = Math.atan2(s.dir.x, s.dir.z); this.idx = idx; this.v = this.lat = 0;
  }
  // Switch this car to the full driving simulation.
  useSim(kind, setup, aids) {
    Object.assign(this, { sim: createState(), mech: DRIVETRAINS[kind], setup, aids });
    const u = this.mesh.userData, ride = PARTS.suspension[setup.suspension].ride;
    u.ride = ride; u.spoiler.scale.set(1, 1, { Low: .5, Medium: 1, High: 1.8 }[setup.aero]); u.spoiler.position.y = u.wingY + (setup.aero === 'High' ? .13 : 0);
  }
  update(dt, track, c, t) {
    if (this.sim) return this.updateSim(dt, track, c, t);
    const wet = track.def.wet, snow = track.def.snow || 0, grip = this.spec.grip * (1 - wet * (this.spec.wetLoss ?? .2)) * (1 - snow * .45);
    const drifting = c.drift && this.v > 18 && Math.abs(c.steer) > .2;
    this.boosting = c.nitro && this.nitro > .02 && this.v > 5;
    const top = this.spec.top * (this.boosting ? 1.22 : 1);
    let a = c.gas * (1 - snow * .35) * this.spec.accel * Math.max(0, 1 - (this.v / top) ** 2) + (this.boosting ? 14 * (this.spec.power || 1) : 0);
    if (c.brake) a -= this.v > 1 ? 34 * grip * (this.spec.brake || 1) * (1 - wet * .18) * c.brake : 8 * c.brake;
    a -= this.v * .05 + track.samples[this.idx].slope * 9 + (drifting ? 4 : 0);
    if (this.v > top) a -= 10;
    this.v = Math.max(-12, this.v + a * dt);
    this.nitro = Math.max(0, Math.min(1, this.nitro + (this.boosting ? -.32 * (this.spec.drain || 1) : drifting ? .22 : .02) * dt));
    this.steer += (c.steer - this.steer) * Math.min(1, dt * 9);
    // Turn rate falls with speed; drifting trades grip for rotation.
    const rate = Math.min(1, Math.abs(this.v) / 8) * (2.5 / (1 + Math.abs(this.v) * .022)) * (drifting ? 1.45 : 1) * grip;
    this.heading -= this.steer * rate * Math.sign(this.v) * dt;
    this.lat += ((drifting ? -this.steer * this.v * .32 : -this.steer * this.v * .14 * snow) - this.lat) * Math.min(1, dt * (drifting ? 3 : 7 * grip));
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    this.pos.x += (fx * this.v + fz * this.lat) * dt; this.pos.z += (fz * this.v - fx * this.lat) * dt;
    this.settle(dt, track, c, t, a, drifting ? .12 : c.brake && this.v > 25 ? .08 : 0, this.steer * Math.min(1, this.v / 40) * .045);
  }
  updateSim(dt, track, c, t) {
    const s = track.samples[this.idx], off = Math.abs((this.pos.x - s.p.x) * s.side.x + (this.pos.z - s.p.z) * s.side.z);
    this.steer += (c.steer - this.steer) * Math.min(1, dt * (Math.abs(c.steer) < Math.abs(this.steer) ? 10 : 6));
    this.boosting = c.nitro && this.nitro > .02 && this.v > 5;
    simulate(dt, this, this.sim, this.mech, this.setup, { wet: track.def.wet, snow: track.def.snow || 0, grass: !track.roam && off > HALF + 1.4, slope: s.slope }, { ...c, steer: this.steer, handbrake: c.drift, nitro: this.boosting }, this.aids);
    this.nitro = Math.max(0, Math.min(1, this.nitro + (this.boosting ? -.32 * (this.spec.drain || 1) : this.sim.slip > .15 ? .18 : .025) * dt));
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    this.pos.x += (fx * this.v + fz * this.lat) * dt; this.pos.z += (fz * this.v - fx * this.lat) * dt;
    const susp = PARTS.suspension[this.setup.suspension];
    this.settle(dt, track, c, t, this.sim.ax, Math.max(0, this.sim.slip - .09) * .9, -this.sim.ay * .0045 * susp.roll);
  }
  // Road lookup, barriers and visuals shared by both handling models.
  settle(dt, track, c, t, a, skid, lean) {
    if (track.roam) { // open streets: no laps or progress, only kerbs and columns to respect
      this.bump = track.confine(this); this.pos.y = 0; this.skid = skid;
      return this.pose(dt, c, t, a, lean, 0);
    }
    // Find the nearest stretch of road, searching only around the last one.
    let best = this.idx, bd = Infinity;
    for (let k = -8; k <= 14; k++) { const i = wrap(track, this.idx + k), d = (track.samples[i].p.x - this.pos.x) ** 2 + (track.samples[i].p.z - this.pos.z) ** 2; if (d < bd) { bd = d; best = i; } }
    const n = track.samples.length;
    if (!track.open) { if (best < this.idx - n / 2) this.lap++; else if (best > this.idx + n / 2) this.lap--; }
    this.idx = best;
    const s = track.samples[best], dx = this.pos.x - s.p.x, dz = this.pos.z - s.p.z;
    const off = dx * s.side.x + dz * s.side.z, along = dx * s.dir.x + dz * s.dir.z, limit = HALF + 1.2;
    this.bump = 0;
    // An exit ramp is a second stretch of road: the car may be on either, and a wall stands only where it is on neither.
    let wall = s, side = off, edge = limit, ramp = null;
    if (this.branch) {
      const { path, half } = this.branch;
      let j = 0, near = Infinity;
      for (let i = 0; i < path.length; i++) { const d = (path[i].p.x - this.pos.x) ** 2 + (path[i].p.z - this.pos.z) ** 2; if (d < near) { near = d; j = i; } }
      const r = path[j], across = (this.pos.x - r.p.x) * r.side.x + (this.pos.z - r.p.z) * r.side.z, lim = half + .6;
      const on = near < (lim + 3) ** 2 && Math.abs(across) <= lim;
      if (Math.abs(off) <= limit) this.exiting = false;
      else if (on) this.exiting = true;
      if (this.exiting) { ramp = r; wall = r; side = across; edge = lim; if (j >= path.length - 3) this.arrived = true; }
    }
    if (Math.abs(side) > edge) { // barrier: push back, scrub speed and turn along the wall
      const over = side - Math.sign(side) * edge; this.pos.x -= wall.side.x * over; this.pos.z -= wall.side.z * over;
      const want = Math.atan2(wall.dir.x, wall.dir.z), d = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading));
      if (this.sim) this.sim.r *= .6;
      this.bump = Math.abs(Math.sin(d)) * Math.abs(this.v) / 60; this.v *= 1 - Math.min(.3, this.bump * .6); this.lat *= -.3;
      if (Math.abs(d) < Math.PI / 2) this.heading += d * .25;
    }
    this.pos.y = ramp ? ramp.p.y : s.p.y + s.slope * along;
    this.progress = this.lap * n + best + along / track.step;
    this.skid = skid;
    this.pose(dt, c, t, a, lean, -Math.atan(s.slope) * Math.cos(this.heading - Math.atan2(s.dir.x, s.dir.z)));
  }
  // Puts the model where the physics says it is.
  pose(dt, c, t, a, lean, pitch) {
    const m = this.mesh, u = m.userData;
    m.position.copy(this.pos); m.rotation.set(pitch, this.heading + this.lat * .02, 0, 'YXZ');
    u.body.rotation.set(-a * .0022, 0, lean); u.body.position.y = (u.ride || 0) + Math.sin(t * 34 + this.wobble) * this.v * .00018;
    u.wheels.forEach((w, i) => { w.spin.rotation.x += this.v * dt / .44; if (i < 2) w.pivot.rotation.y = -this.steer * .4; });
    u.tail.emissiveIntensity = c.brake ? 5 : .8;
    u.flames.forEach(f => { f.visible = this.boosting; f.scale.y = .7 + Math.random() * .6; });
  }
  // Racing line: aim ahead, brake for corners, overtake and ease off when far in front.
  think(track, others, player, skill) {
    const s = track.samples, look = Math.round((10 + this.v * .5) / track.step), target = s[wrap(track, this.idx + look)];
    let line = Math.max(-5, Math.min(5, target.curve * 260)) + Math.sin(this.wobble) * 2;
    for (const o of others) if (o !== this) { const d = o.progress - this.progress; if (d > 0 && d * track.step < 16) { const side = (o.pos.x - s[o.idx].p.x) * s[o.idx].side.x + (o.pos.z - s[o.idx].p.z) * s[o.idx].side.z; line = side > 0 ? side - 4 : side + 4; } }
    line = Math.max(-7, Math.min(7, line));
    const tx = target.p.x + target.side.x * line, tz = target.p.z + target.side.z * line;
    let d = Math.atan2(tx - this.pos.x, tz - this.pos.z) - this.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
    // Rivals corner and brake within what the player's chosen handling allows.
    const real = !!player.sim, snow = track.def.snow || 0, lat = (real ? 9 * (1 - track.def.wet * .5) : 26 * (1 - track.def.wet * .2)) * (1 - snow * .45), decel = (real ? 7 * (1 - track.def.wet * .4) : 22 * (1 - track.def.wet * .18)) * (1 - snow * .45);
    let limit = this.spec.top;
    for (let k = 2; k < 120; k += 3) { const c = Math.abs(s[wrap(track, this.idx + k)].curve); if (c > .002) limit = Math.min(limit, Math.sqrt(lat * this.spec.grip / c + 2 * decel * k * track.step)); }
    const gap = (player.progress - this.progress) * track.step;
    limit *= skill * (1 + Math.max(-.07, Math.min(.07, gap / 1500)));
    return { steer: Math.max(-1, Math.min(1, -d * 2.6)), gas: this.v < limit ? 1 : 0, brake: this.v > limit + 4 ? 1 : 0, drift: false, nitro: gap > 40 && Math.abs(s[this.idx].curve) < .003 };
  }
}
export function collide(cars, onHit) {
  for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) {
    const a = cars[i], b = cars[j], dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz) || 1;
    if (d >= 2.9) continue;
    const push = (2.9 - d) / 2, nx = dx / d, nz = dz / d;
    a.pos.x -= nx * push; a.pos.z -= nz * push; b.pos.x += nx * push; b.pos.z += nz * push;
    const diff = a.v - b.v; a.v -= diff * .2; b.v += diff * .2; onHit(a, b, Math.abs(diff) / 30);
  }
}
