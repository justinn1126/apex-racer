// Driver's-eye interior: wheel, pedals, live instruments, mirror and wipers.
import * as THREE from 'three';
export function createCockpit(renderer, scene) {
  const g = new THREE.Group(); g.visible = false;
  const std = (color, rough, metal = 0) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  const leather = std(0x17181b, .65), carbon = std(0x25282d, .35, .5), trim = std(0x9a1c1c, .5), alu = std(0xbfc4ca, .25, 1);
  const add = (geo, mat, x, y, z, parent = g) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
  const box = (w, h, d, mat, x, y, z, parent) => add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, parent);
  // Driver sits left of centre: +x is the car's left.
  box(1.9, .3, .55, leather, 0, .92, .78); box(1.9, .03, .6, carbon, 0, 1.085, .76); box(1.9, .008, .03, trim, 0, 1.103, .47);
  for (const s of [-1, 1]) { const a = box(.09, .85, .09, carbon, s * .86, 1.4, .62); a.rotation.x = -.75; box(.14, .45, 1.6, leather, s * .93, .85, -.1); box(.02, .02, 1.5, trim, s * .855, 1.08, -.1); }
  box(1.85, .07, .5, leather, 0, 1.8, .12);
  box(.55, .12, .75, carbon, -.05, .7, .25); box(.04, .18, .04, alu, -.02, .85, .2); add(new THREE.SphereGeometry(.045, 12, 8), leather, -.02, .95, .2);
  // Instrument cluster drawn each frame from the simulation.
  const canvas = document.createElement('canvas'); canvas.width = 512; canvas.height = 192;
  const ctx = canvas.getContext('2d'), tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace;
  const cluster = add(new THREE.PlaneGeometry(.52, .195), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), .38, 1.17, .66); cluster.rotation.set(.12, Math.PI, 0);
  box(.56, .02, .1, leather, .38, 1.28, .66);
  const wheel = new THREE.Group(); wheel.position.set(.38, .98, .42); wheel.rotation.x = .25; g.add(wheel);
  const rim = new THREE.Group(); wheel.add(rim);
  add(new THREE.TorusGeometry(.19, .028, 12, 40), leather, 0, 0, 0, rim); box(.36, .035, .02, carbon, 0, 0, 0, rim); box(.035, .18, .02, carbon, 0, -.09, 0, rim);
  add(new THREE.CylinderGeometry(.055, .055, .04, 20), carbon, 0, 0, 0, rim).rotation.x = Math.PI / 2; box(.025, .05, .03, trim, 0, .19, 0, rim);
  for (const s of [-1, 1]) box(.05, .13, .015, alu, s * .13, .04, .04, rim);
  const gas = box(.09, .2, .02, alu, .25, .55, .75), brake = box(.12, .12, .02, alu, .46, .55, .75);
  // Rear-view mirror rendering a real backward view.
  const target = new THREE.WebGLRenderTarget(384, 96), back = new THREE.PerspectiveCamera(28, 4, 2, 800);
  const mirrorMat = new THREE.MeshBasicMaterial({ map: target.texture }); target.texture.repeat.x = -1; target.texture.offset.x = 1;
  box(.48, .14, .04, carbon, -.02, 1.64, .66);
  const mirror = add(new THREE.PlaneGeometry(.45, .112), mirrorMat, -.02, 1.64, .635); mirror.rotation.y = Math.PI;
  const wiperMat = std(0x07080a, .5);
  const wipers = [.62, -.1].map(x => { const p = new THREE.Group(); p.position.set(x, 1.11, .96); g.add(p); box(.018, .5, .018, wiperMat, 0, .25, 0, p); p.rotation.z = 1.45; return p; });
  let frame = 0;
  const gauge = (x, y, r, frac, label, value, red) => {
    ctx.lineWidth = 9; ctx.strokeStyle = '#27303c'; ctx.beginPath(); ctx.arc(x, y, r, 2.35, 7.07); ctx.stroke();
    ctx.strokeStyle = red ? '#ff4438' : '#46d3ff'; ctx.beginPath(); ctx.arc(x, y, r, 2.35, 2.35 + 4.72 * Math.min(1, Math.max(0, frac))); ctx.stroke();
    const a = 2.35 + 4.72 * Math.min(1, Math.max(0, frac)); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * (r - 6), y + Math.sin(a) * (r - 6)); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = '700 30px system-ui'; ctx.fillText(value, x, y + r * .55); ctx.font = '600 14px system-ui'; ctx.fillStyle = '#8fa0b5'; ctx.fillText(label, x, y + r * .9);
  };
  return {
    group: g,
    // d: { speed, rpm, redline, gear, water, fuel, tyre, steer, gas, brake, wet, tc, abs, esc, lights }
    update(t, d) {
      rim.rotation.z = d.steer * 2.1;
      gas.rotation.x = d.gas * .5; brake.rotation.x = d.brake * .4;
      wipers.forEach((w, i) => w.rotation.z = d.wet > .5 ? 1.45 - Math.abs(Math.sin(t * 2.6)) * 1.7 : 1.5);
      ctx.fillStyle = '#05070b'; ctx.fillRect(0, 0, 512, 192); ctx.textAlign = 'center';
      gauge(95, 95, 72, d.rpm / d.redline, 'RPM x1000', (d.rpm / 1000).toFixed(1), d.rpm > d.redline * .92);
      gauge(417, 95, 72, d.speed / 360, 'km/h', Math.round(d.speed));
      ctx.fillStyle = '#fff'; ctx.font = '900 76px system-ui'; ctx.fillText(d.gear < 0 ? 'R' : d.gear, 256, 92);
      ctx.font = '600 16px system-ui';
      ctx.fillStyle = d.water > 115 ? '#ff4438' : '#8fa0b5'; ctx.fillText(`H2O ${Math.round(d.water)}°  TYRE ${Math.round(d.tyre)}°`, 256, 122);
      ctx.fillStyle = '#8fa0b5'; ctx.fillText('FUEL', 256, 146); ctx.fillStyle = '#27303c'; ctx.fillRect(196, 153, 120, 7); ctx.fillStyle = d.fuel < .15 ? '#ff4438' : '#ffd24a'; ctx.fillRect(196, 153, 120 * d.fuel, 7);
      [['TC', d.tc, '#ffb020'], ['ABS', d.abs, '#ffb020'], ['ESC', d.esc, '#ffb020'], ['LIGHT', d.lights, '#35e06a']].forEach(([n, on, c], i) => { ctx.fillStyle = on ? c : '#28303a'; ctx.fillText(n, 196 + i * 40, 182); });
      tex.needsUpdate = true;
    },
    renderMirror(car) {
      if (!g.visible || frame++ % 2) return;
      const f = new THREE.Vector3(Math.sin(car.heading), 0, Math.cos(car.heading));
      back.position.copy(car.pos).addScaledVector(f, -2.6); back.position.y += 1.5; back.lookAt(back.position.clone().addScaledVector(f, -20));
      renderer.setRenderTarget(target); renderer.render(scene, back); renderer.setRenderTarget(null);
    }
  };
}
