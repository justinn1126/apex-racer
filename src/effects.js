// Tyre smoke, rain spray, barrier sparks, skid marks and body damage.
import * as THREE from 'three';
const V = THREE.Vector3, MARKS = 1500, PUFFS = 500;
export function createEffects(scene) {
  // Soft round sprite shared by smoke and spray.
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32); grad.addColorStop(0, '#fff'); grad.addColorStop(1, '#fff0'); g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  const map = new THREE.CanvasTexture(c);
  const pool = (n, size, color, opacity, blending) => {
    const pos = new Float32Array(n * 3).fill(-999), geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map, size, color, opacity, transparent: true, depthWrite: false, blending: blending || THREE.NormalBlending }));
    pts.frustumCulled = false; scene.add(pts);
    const p = Array.from({ length: n }, () => ({ v: new V(), life: 0 })); let next = 0;
    return {
      emit(at, vx, vy, vz, life) { const i = next++ % n; pos.set([at.x, at.y, at.z], i * 3); p[i].v.set(vx, vy, vz); p[i].life = life; },
      update(dt, gravity) {
        for (let i = 0; i < n; i++) {
          if (p[i].life <= 0) continue;
          p[i].life -= dt; p[i].v.y -= gravity * dt;
          pos[i * 3] += p[i].v.x * dt; pos[i * 3 + 1] += p[i].v.y * dt; pos[i * 3 + 2] += p[i].v.z * dt;
          if (p[i].life <= 0) pos[i * 3 + 1] = -999;
        }
        geo.attributes.position.needsUpdate = true;
      },
      clear() { pos.fill(-999); p.forEach(q => q.life = 0); geo.attributes.position.needsUpdate = true; }
    };
  };
  const smoke = pool(PUFFS, 2.2, 0xcfd3d8, .28), spray = pool(PUFFS * 2, .65, 0xaebfd8, .22), sparks = pool(200, .15, 0xffb040, 1, THREE.AdditiveBlending);
  // Skid marks: a ring buffer of small quads laid on the road.
  const mpos = new Float32Array(MARKS * 18), mgeo = new THREE.BufferGeometry(); mgeo.setAttribute('position', new THREE.BufferAttribute(mpos, 3));
  const marks = new THREE.Mesh(mgeo, new THREE.MeshBasicMaterial({ color: 0x050505, transparent: true, opacity: .42, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
  marks.frustumCulled = false; scene.add(marks); let mark = 0, last = [null, null];
  const rnd = k => (Math.random() - .5) * k;
  return {
    clear() { smoke.clear(); spray.clear(); sparks.clear(); mpos.fill(0); mgeo.attributes.position.needsUpdate = true; mark = 0; last = [null, null]; },
    car(car, wet, isPlayer, snow = 0) {
      const speed = Math.abs(car.v), f = new V(Math.sin(car.heading), 0, Math.cos(car.heading)), side = new V(f.z, 0, -f.x);
      const wheels = [-.95, .95].map(s => car.pos.clone().addScaledVector(f, -1.45).addScaledVector(side, s).add(new V(0, .09, 0)));
      const sliding = car.skid > .03;
      wheels.forEach((w, i) => {
        if (snow > .2 && speed > 10 && Math.random() < snow * .7) spray.emit(w, -f.x * speed * .08 + rnd(3), 1 + Math.random() * 2, -f.z * speed * .08 + rnd(3), .6);
        if (car.skid > .1 && wet < .5) smoke.emit(w, rnd(2), .8 + Math.random(), rnd(2), .9);
        if (wet > .2 && speed > 15 && Math.random() < wet * .8) spray.emit(w, -f.x * speed * .12 + rnd(3), 1 + Math.random() * speed * .05, -f.z * speed * .12 + rnd(3), .55);
        if (!isPlayer) return;
        if (sliding && last[i] && last[i].distanceTo(w) < 4) {
          const a = last[i], n = side.clone().multiplyScalar(.19), q = [a.clone().sub(n), a.clone().add(n), w.clone().sub(n), a.clone().add(n), w.clone().add(n), w.clone().sub(n)];
          q.forEach((v, k) => mpos.set([v.x, v.y - .03, v.z], (mark % MARKS) * 18 + k * 3)); mark++; mgeo.attributes.position.needsUpdate = true;
        }
        last[i] = sliding ? w : null;
      });
      if (car.bump > .06) for (let k = 0; k < 14; k++) sparks.emit(car.pos.clone().add(new V(0, .7, 0)), rnd(14) - f.x * speed * .2, Math.random() * 5, rnd(14) - f.z * speed * .2, .5);
    },
    update(dt) { smoke.update(dt, -.6); spray.update(dt, 6); sparks.update(dt, 14); }
  };
}
// Impacts dent the bodywork near the hit, dull the paint, break a lamp and cost some speed.
export function damage(car, strength, towards) {
  const u = car.mesh.userData;
  car.damage = Math.min(1, (car.damage || 0) + strength * .12);
  const local = car.mesh.worldToLocal(towards.clone()); local.y = .7;
  local.setLength(2); local.x = THREE.MathUtils.clamp(local.x, -1, 1);
  u.body.children.forEach(m => {
    if (!m.geometry?.attributes.position || m.geometry.type !== 'ExtrudeGeometry') return;
    const p = m.geometry.attributes.position, v = new V();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const d = v.distanceTo(local); if (d > 1.3) continue;
      // Displacement depends only on position, so shared vertices stay joined.
      const k = (1 - d / 1.3) * Math.min(.14, strength * .09) * (.6 + .4 * Math.abs(Math.sin(v.x * 17 + v.y * 23 + v.z * 13)));
      p.setXYZ(i, v.x - Math.sign(v.x) * k, v.y - k * .4, v.z - Math.sign(v.z) * k);
    }
    p.needsUpdate = true; m.geometry.computeVertexNormals();
    m.material.roughness = Math.min(.75, .28 + car.damage * .5); m.material.clearcoat = 1 - car.damage;
  });
  if (car.damage > .45 && local.z > 0) u.body.children.forEach(m => { if (m.material?.isMeshBasicMaterial && !m.material.transparent && m.position.x * local.x > 0) m.visible = false; });
}
