// Car model, shared physics and the computer drivers.
import * as THREE from 'three';
import { HALF, N } from './tracks.js';
const V = THREE.Vector3;
export function carModel(color) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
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
  shell([[-2.2, .42], [2.15, .42], [2.3, .62], [1.9, .82], [.8, .95], [-1.7, 1.02], [-2.25, .92]], 1.75, paint);
  shell([[-1.35, 1], [-.75, 1.42], [.15, 1.42], [.9, .95]], 1.35, glass);
  shell([[-.72, 1.41], [.12, 1.41], [.02, 1.48], [-.62, 1.48]], 1.25, paint);
  const add = (geo, mat, x, y, z, p = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; p.add(m); return m; };
  add(new THREE.BoxGeometry(2, .08, .45), paint, 0, 1.32, -2.05); for (const s of [-.7, .7]) add(new THREE.BoxGeometry(.08, .3, .2), dark, s, 1.14, -2.05);
  add(new THREE.BoxGeometry(2, .14, 4.2), dark, 0, .36, 0);
  const lamp = new THREE.MeshBasicMaterial({ color: 0xfff3d0 }), tail = new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff1205, emissiveIntensity: .8 });
  for (const s of [-.62, .62]) { add(new THREE.BoxGeometry(.38, .12, .08), lamp, s, .72, 2.34); add(new THREE.BoxGeometry(.5, .12, .08), tail, s, .84, -2.36); }
  const tyre = new THREE.CylinderGeometry(.44, .44, .38, 24); tyre.rotateZ(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(.27, .27, .4, 10); rim.rotateZ(Math.PI / 2);
  const wheels = [[-1, 1.45], [1, 1.45], [-1, -1.45], [1, -1.45]].map(([x, z]) => {
    const pivot = new THREE.Group(), spin = new THREE.Group(); pivot.position.set(x, .44, z); g.add(pivot); pivot.add(spin);
    add(tyre, dark, 0, 0, 0, spin); add(rim, chrome, 0, 0, 0, spin); add(new THREE.BoxGeometry(.42, .08, .5), dark, 0, 0, 0, spin); return { pivot, spin };
  });
  const flames = [-.45, .45].map(x => { const f = add(new THREE.ConeGeometry(.13, 1.1, 10), new THREE.MeshBasicMaterial({ color: 0x55bbff, transparent: true, opacity: .85, blending: THREE.AdditiveBlending }), x, .55, -2.9); f.rotation.x = -Math.PI / 2; f.visible = false; return f; });
  g.userData = { body, wheels, tail, flames };
  return g;
}
export class Car {
  constructor(spec, color, name, ai) {
    Object.assign(this, { spec, name, ai, mesh: carModel(color), pos: new V(), heading: 0, v: 0, lat: 0, steer: 0, idx: 0, lap: 0, progress: 0, nitro: .5, boosting: false, skid: 0, finished: 0, lapStart: 0, laps: [], wobble: Math.random() * 7, bump: 0 });
  }
  place(track, idx, offset) {
    const s = track.samples[idx];
    this.pos.copy(s.p).addScaledVector(s.side, offset); this.heading = Math.atan2(s.dir.x, s.dir.z); this.idx = idx; this.v = this.lat = 0;
  }
  update(dt, track, c, t) {
    const wet = track.def.wet;
    const speed = Math.abs(this.v);
    // Tire grip now responds to temperature as well as track moisture.
    // The useful operating window is broad enough to remain playable, but
    // sustained sliding and heavy braking can move the tires away from it.
    const tireTemp = this.tyreTemp || 72;
    const thermalGrip = 1 - Math.min(.22, Math.abs(tireTemp - 82) / 150);
    const brakeFade = 1 - Math.min(.12, Math.max(0, (this.brakeHeat || 0) - 1.2) * .045);
    const baseGrip = this.spec.grip * (1 - wet * .34) * thermalGrip * brakeFade;
    const drifting = !!c.drift && speed > 18 && Math.abs(c.steer) > .2;
    this.boosting = !!c.nitro && this.nitro > .02 && speed > 5;
    const top = this.spec.top * (this.boosting ? 1.2 : 1);
    const throttle = Math.max(0, Math.min(1, c.gas || 0));
    const brake = Math.max(0, Math.min(1, c.brake || 0));
    const engineCurve = Math.max(0.08, 1 - (speed / top) ** 2);
    const driveForce = throttle * this.spec.accel * engineCurve + (this.boosting ? 11 : 0);
    const rolling = .055 + speed * .0018;
    const aero = speed * speed * .00072;
    const slopeForce = track.samples[this.idx].slope * 9.81;
    const brakeForce = brake * Math.min(38, 12 + speed * .9) * baseGrip;
    let longitudinal = driveForce - Math.sign(this.v || 1) * (rolling + aero + slopeForce) - Math.sign(this.v || 1) * brakeForce;
    if (this.v > top) longitudinal -= Math.min(18, (this.v - top) * 1.4);
    if (this.v < 0 && !brake && throttle > 0) longitudinal += this.spec.accel * .7;
    this.v = Math.max(-14, Math.min(top * 1.08, this.v + longitudinal * dt));

    // A lightweight tire model: lateral force saturates with available grip,
    // then gradually releases into a controllable slide instead of snapping.
    this.steer += ((c.steer || 0) - this.steer) * (1 - Math.exp(-dt * 8.5));
    const gripLoad = baseGrip * (1 - Math.min(.38, speed * .0025));
    const desiredYaw = this.steer * Math.min(2.25, speed / 9) / (1 + speed * .018);
    const slipDemand = Math.abs(desiredYaw * this.v - this.lat) / Math.max(8, speed);
    const slipLimit = drifting ? .72 : .34;
    const slip = Math.min(1, slipDemand / slipLimit);
    const lateralTarget = drifting ? -this.steer * speed * .23 : desiredYaw * speed * .32;
    const lateralResponse = drifting ? 2.4 : 5.5 + gripLoad * 2.5;
    this.lat += (lateralTarget - this.lat) * (1 - Math.exp(-dt * lateralResponse));
    const yawGrip = gripLoad * (1 - slip * (drifting ? .22 : .58));
    const yawRate = desiredYaw * yawGrip * (drifting ? 1.28 : 1);
    this.heading -= yawRate * dt * Math.sign(this.v || 1);
    this.tyreSlip = slip;
    this.engineLoad = throttle;
    this.brakeHeat = Math.max(0, Math.min(4, (this.brakeHeat || 0) + brake * speed * dt * .018 - dt * (.12 + (this.brakeHeat || 0) * .035)));
    this.tyreTemp = Math.max(20, Math.min(115, tireTemp + (slip * 13 + brake * speed * .025 + speed * .0007 - 2.2) * dt));
    this.nitro = Math.max(0, Math.min(1, this.nitro + (this.boosting ? -.32 : drifting ? .16 : .012) * dt));
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    this.pos.x += (fx * this.v + fz * this.lat) * dt;
    this.pos.z += (fz * this.v - fx * this.lat) * dt;
    // Find the nearest stretch of road, searching only around the last one.
    let best = this.idx, bd = Infinity;
    for (let k = -8; k <= 14; k++) { const i = (this.idx + k + N) % N, d = (track.samples[i].p.x - this.pos.x) ** 2 + (track.samples[i].p.z - this.pos.z) ** 2; if (d < bd) { bd = d; best = i; } }
    if (best < this.idx - N / 2) this.lap++; else if (best > this.idx + N / 2) this.lap--;
    this.idx = best;
    const s = track.samples[best], dx = this.pos.x - s.p.x, dz = this.pos.z - s.p.z;
    const off = dx * s.side.x + dz * s.side.z, along = dx * s.dir.x + dz * s.dir.z, limit = HALF + 1.2;
    this.bump = 0;
    if (Math.abs(off) > limit) { // barrier: push back, scrub speed and turn along the wall
      const over = off - Math.sign(off) * limit; this.pos.x -= s.side.x * over; this.pos.z -= s.side.z * over;
      const want = Math.atan2(s.dir.x, s.dir.z), d = Math.atan2(Math.sin(want - this.heading), Math.cos(want - this.heading));
      this.bump = Math.abs(Math.sin(d)) * Math.abs(this.v) / 60; this.v *= 1 - Math.min(.3, this.bump * .6); this.lat *= -.3;
      if (Math.abs(d) < Math.PI / 2) this.heading += d * .25;
    }
    this.pos.y = s.p.y + s.slope * along;
    this.progress = this.lap * N + best + along / track.step;
    this.skid = drifting ? .12 : c.brake && this.v > 25 ? .08 : 0;
    // Visuals
    const m = this.mesh, u = m.userData;
    m.position.copy(this.pos); m.rotation.set(-Math.atan(s.slope) * Math.cos(this.heading - Math.atan2(s.dir.x, s.dir.z)), this.heading + this.lat * .02, 0, 'YXZ');
    const lateralLoad = Math.max(-1, Math.min(1, this.lat / Math.max(12, speed * .42)));
    // Chassis pitch and roll communicate braking, acceleration and cornering.
    u.body.rotation.set(-longitudinal * .0018, 0, -lateralLoad * Math.min(1, speed / 38) * .075 + this.steer * Math.min(1, speed / 40) * .018);
    const suspensionTravel = Math.sin(t * (8 + speed * .08) + this.wobble) * .018 + Math.min(.035, Math.abs(longitudinal) * .0012);
    u.body.position.y = suspensionTravel;
    u.wheels.forEach((w, i) => { w.spin.rotation.x += this.v * dt / .44; if (i < 2) w.pivot.rotation.y = -this.steer * .4; });
    u.tail.emissiveIntensity = brake > .05 ? 2.5 + brake * 3.5 : .8;
    u.flames.forEach(f => { f.visible = this.boosting; f.scale.y = .7 + Math.random() * .6; });
  }
  // Racing line: aim ahead, brake for corners, overtake and ease off when far in front.
  think(track, others, player, skill) {
    const s = track.samples, look = Math.round((10 + this.v * .5) / track.step), target = s[(this.idx + look) % N];
    let line = Math.max(-5, Math.min(5, target.curve * 260)) + Math.sin(this.wobble) * 2;
    for (const o of others) if (o !== this) { const d = o.progress - this.progress; if (d > 0 && d * track.step < 16) { const side = (o.pos.x - s[o.idx].p.x) * s[o.idx].side.x + (o.pos.z - s[o.idx].p.z) * s[o.idx].side.z; line = side > 0 ? side - 4 : side + 4; } }
    line = Math.max(-7, Math.min(7, line));
    const tx = target.p.x + target.side.x * line, tz = target.p.z + target.side.z * line;
    let d = Math.atan2(tx - this.pos.x, tz - this.pos.z) - this.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
    let limit = this.spec.top;
    for (let k = 2; k < 60; k += 3) { const c = Math.abs(s[(this.idx + k) % N].curve); if (c > .002) limit = Math.min(limit, Math.sqrt(26 * this.spec.grip * (1 - track.def.wet * .2) / c + 2 * 22 * k * track.step)); }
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
