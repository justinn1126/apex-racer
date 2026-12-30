// Three circuits: a closed spline becomes road, kerbs, barriers and themed scenery.
import * as THREE from 'three';
const V = THREE.Vector3;
export const HALF = 9, N = 600;
export const TRACKS = [
  { name: 'Sunset Coast', sky: [0x2b3f7a, 0xf7925a], sun: 0xffb574, light: 3, fog: .0016, ground: 0x6f7b45, kind: 'trees', wet: 0, night: 0,
    pts: [[0, 0], [0, 220], [80, 330], [220, 300], [260, 190], [380, 150], [420, 20], [340, -90], [200, -60], [120, -160], [0, -130]] },
  { name: 'Neon City (rain)', sky: [0x05071a, 0x2a2350], sun: 0x93a8ff, light: .7, fog: .004, ground: 0x17191f, kind: 'city', wet: 1, night: 1,
    pts: [[0, 0], [0, 250], [160, 260], [180, 140], [300, 130], [320, 300], [460, 290], [470, -40], [340, -90], [300, 20], [180, 10], [160, -130], [10, -140]] },
  { name: 'Alpine Pass', sky: [0x3a6fb5, 0xcfe0ef], sun: 0xfff1dc, light: 2.8, fog: .0022, ground: 0xdfe6ec, kind: 'alpine', wet: .35, night: 0, hills: 16,
    pts: [[0, 0], [0, 200], [-90, 280], [-60, 390], [80, 410], [150, 300], [260, 340], [360, 260], [280, 150], [380, 60], [330, -80], [190, -40], [110, -150], [0, -110]] }
];
let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function canvasTex(w, h, draw, rx, ry) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function buildTrack(index) {
  const def = TRACKS[index], group = new THREE.Group(); seed = 11 + index;
  const curve = new THREE.CatmullRomCurve3(def.pts.map(([x, z], i) => new V(x, (def.hills || 0) * (1 - Math.cos(i / def.pts.length * Math.PI * 4)) / 2, z)), true, 'centripetal');
  const length = curve.getLength(), samples = [];
  for (let i = 0; i < N; i++) {
    const p = curve.getPointAt(i / N), t = curve.getTangentAt(i / N);
    const dir = new V(t.x, 0, t.z).normalize();
    samples.push({ p, dir, side: new V(-dir.z, 0, dir.x), slope: t.y, curve: 0 });
  }
  for (let i = 0; i < N; i++) { const a = samples[i].dir, b = samples[(i + 6) % N].dir; samples[i].curve = Math.atan2(a.x * b.z - a.z * b.x, a.dot(b)) / (6 * length / N); }
  // A ribbon between two lateral offsets, following the circuit.
  const ribbon = (a, b, ya, yb, mat, uvLen, colour) => {
    const pos = [], uv = [], col = [], idx = [];
    for (let i = 0; i <= N; i++) {
      const s = samples[i % N];
      for (const [o, y, u] of [[a, ya, 0], [b, yb, 1]]) { pos.push(s.p.x + s.side.x * o, s.p.y + y, s.p.z + s.side.z * o); uv.push(u, i * length / N / uvLen); if (colour) col.push(...colour(i)); }
      if (i < N) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const g = new THREE.BufferGeometry(); g.setIndex(idx);
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    if (colour) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.receiveShadow = true; group.add(m); return m;
  };
  const std = o => new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .85, ...o });
  const road = canvasTex(256, 256, g => {
    g.fillStyle = '#45474d'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 9000; i++) { const v = 45 + rnd() * 55; g.fillStyle = `rgb(${v},${v},${v + 4})`; g.fillRect(rnd() * 256, rnd() * 256, 2, 2); }
    g.fillStyle = '#d9d9d4'; g.fillRect(8, 0, 6, 256); g.fillRect(242, 0, 6, 256); g.fillRect(125, 0, 5, 120);
  }, 1, 1);
  ribbon(-HALF, HALF, .02, .02, std({ map: road, roughness: .85 - def.wet * .6, metalness: def.wet * .4 }), 14);
  const stripe = i => Math.floor(i / 2) % 2 ? [.8, .05, .05] : [.9, .9, .9], kerb = std({ vertexColors: true, roughness: .6 });
  ribbon(HALF, HALF + 1.3, .05, .12, kerb, 4, stripe); ribbon(-HALF - 1.3, -HALF, .12, .05, kerb, 4, stripe);
  const rail = std({ color: def.night ? 0x222633 : 0xaab2bc, metalness: .7, roughness: .35 });
  const neon = new THREE.MeshBasicMaterial({ color: 0x27e0ff, side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    ribbon(s * (HALF + 2.4), s * (HALF + 2.4), 0, 1.1, rail, 8);
    ribbon(s * (HALF + 1.3), s * (HALF + 2.4), .03, 0, std({ color: 0x55565a }), 8);
    if (def.night) ribbon(s * (HALF + 2.38), s * (HALF + 2.38), .95, 1.1, neon, 8);
  }
  // Verges slope from the road down to the surrounding ground.
  const verge = std({ color: def.ground });
  ribbon(HALF + 2.4, HALF + 30, 0, -(def.hills || 0) - .4, verge, 30); ribbon(-HALF - 30, -HALF - 2.4, -(def.hills || 0) - .4, 0, verge, 30);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), verge); floor.rotation.x = -Math.PI / 2; floor.position.y = -.5; floor.receiveShadow = true; group.add(floor);
  // Start line, gantry and grandstand.
  const s0 = samples[0], checker = canvasTex(64, 16, g => { for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#eee'; g.fillRect(x * 4, y * 4, 4, 4); } }, 1, 1);
  const yaw = Math.atan2(s0.dir.x, s0.dir.z);
  const box = (w, h, d, mat, off, y, along = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.copy(s0.p).addScaledVector(s0.side, off).addScaledVector(s0.dir, along); m.position.y += y; m.rotation.y = yaw; m.castShadow = true; group.add(m); return m; };
  box(HALF * 2, .02, 2.5, std({ map: checker }), 0, .05);
  for (const s of [-1, 1]) box(.6, 8, .6, rail, s * (HALF + 2), 4);
  box(HALF * 2 + 5, 1.6, .5, std({ map: canvasTex(512, 64, g => { g.fillStyle = '#b4141c'; g.fillRect(0, 0, 512, 64); g.fillStyle = '#fff'; g.font = 'italic 900 44px system-ui'; g.textAlign = 'center'; g.fillText('APEX RACER', 256, 48); }, 1, 1) }), 0, 8);
  const crowd = canvasTex(256, 64, g => { g.fillStyle = '#333a48'; g.fillRect(0, 0, 256, 64); for (let i = 0; i < 700; i++) { g.fillStyle = `hsl(${rnd() * 360},60%,60%)`; g.fillRect(rnd() * 256, rnd() * 64, 3, 4); } }, 2, 1);
  for (let k = 0; k < 4; k++) box(3, 1.4, 50, std({ map: crowd }), HALF + 8 + k * 3, .7 + k * 1.3, 15);
  // Scenery, instanced, kept clear of every part of the road.
  const o = new THREE.Object3D(), lists = new Map();
  const put = (geo, mat, x, y, z, sx, sy, sz) => { o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.updateMatrix(); const k = geo.uuid + mat.uuid; if (!lists.has(k)) lists.set(k, { geo, mat, m: [] }); lists.get(k).m.push(o.matrix.clone()); };
  const cube = new THREE.BoxGeometry(1, 1, 1), cone = new THREE.ConeGeometry(1, 1, 8), ball = new THREE.DodecahedronGeometry(1), pole = new THREE.CylinderGeometry(.12, .16, 1, 6);
  const clear = (x, z, r) => samples.every((s, i) => i % 3 || Math.hypot(s.p.x - x, s.p.z - z) > HALF + r);
  const trunk = std({ color: 0x4a3426 }), leaf = std({ color: def.kind === 'alpine' ? 0x24402f : 0x35612b }), rock = std({ color: 0x8a8f96, flatShading: true }), cap = std({ color: 0xf4f7fb, flatShading: true });
  const windows = lit => canvasTex(64, 128, g => { g.fillStyle = lit ? '#000' : '#232836'; g.fillRect(0, 0, 64, 128); for (let y = 4; y < 124; y += 10) for (let x = 4; x < 60; x += 10) if (rnd() < .4) { g.fillStyle = lit ? ['#ffd28a', '#7fd8ff', '#ff7ac8'][Math.floor(rnd() * 3)] : '#556'; g.fillRect(x, y, 6, 6); } }, 1, 1);
  const towers = [0, 1, 2].map(() => { const w = windows(true); return std({ color: 0x2a3040, emissiveMap: w, emissive: 0xffffff, emissiveIntensity: 1.3 }); });
  for (let i = 0; i < 1400; i++) {
    const x = -250 + rnd() * 850, z = -350 + rnd() * 950;
    if (def.kind === 'city') { if (i > 450) break; const w = 12 + rnd() * 14, h = 14 + rnd() ** 2 * 70; if (clear(x, z, w + 4)) put(cube, towers[i % 3], x, h / 2 - .5, z, w, h, w); continue; }
    const r = 1.6 + rnd() * 2; if (!clear(x, z, 30)) continue;
    put(pole, trunk, x, 1.5, z, 2, 4, 2);
    if (def.kind === 'alpine') put(cone, leaf, x, r * 3 + 1, z, r * 1.2, r * 5, r * 1.2); else put(ball, leaf, x, 3 + r, z, r * 1.4, r, r * 1.4);
  }
  if (def.kind !== 'city') for (let i = 0; i < 26; i++) {
    const a = i / 26 * 6.283, x = 150 + Math.cos(a) * 750, z = 100 + Math.sin(a) * 750, h = 100 + rnd() * (def.kind === 'alpine' ? 190 : 60), w = 120 + rnd() * 90;
    put(cone, rock, x, h / 2 - 5, z, w, h, w); if (def.kind === 'alpine') put(cone, cap, x, h * .83 - 5, z, w * .35, h * .35, w * .35);
  }
  const bulb = new THREE.MeshBasicMaterial({ color: 0xffdca8 });
  for (let i = 0; i < N; i += 15) { const s = samples[i], side = i % 30 ? 1 : -1, x = s.p.x + s.side.x * side * (HALF + 3.4), z = s.p.z + s.side.z * side * (HALF + 3.4); put(pole, rail, x, s.p.y + 4, z, 1, 8, 1); put(ball, bulb, x, s.p.y + 8.1, z, .4, .4, .4); }
  for (const { geo, mat, m } of lists.values()) { const inst = new THREE.InstancedMesh(geo, mat, m.length); m.forEach((mm, i) => inst.setMatrixAt(i, mm)); inst.castShadow = true; group.add(inst); }
  return { def, group, samples, length, step: length / N };
}
