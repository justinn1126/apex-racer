// The distant New York skyline, painted once and wrapped round the horizon in true compass directions.
// It follows the camera, is drawn right after the sky, and fades into the sky's horizon colour.
import * as THREE from 'three';
const W = 4096, H = 768, RADIUS = 1500, TALL = 560, SINK = 30, LIFT = 1.4; // LIFT: stand the skyline a little taller than life so it reads on a phone

// Bearing is in degrees clockwise from north. In this world north is +z and east is -x.
const column = bearing => ((bearing % 360) + 360) % 360 / 360 * W;
const rows = m => (m / TALL) * H; // metres on the backdrop to canvas pixels

function paint() {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const base = H - rows(SINK);
  const rect = (x, y, w, h, fill) => { g.fillStyle = fill; for (const dx of [-W, 0, W]) g.fillRect(x + dx, y, w, h); };
  const poly = (x, pts, fill) => { g.fillStyle = fill; for (const dx of [-W, 0, W]) { g.beginPath(); pts.forEach(([px, m], i) => g[i ? 'lineTo' : 'moveTo'](x + dx + px, base - rows(m))); g.fill(); } };
  const windows = (x, w, top, lit) => { for (let y = top + 4; y < base - 3; y += 6) for (let i = 2; i < w - 3; i += 5) if (rnd() < lit) rect(x + i, y, 2, 3, rnd() < .3 ? '#ffe2a0' : '#aebfd3'); };
  const block = (x, w, m, fill, lit = .3) => { const top = base - rows(m); rect(x, top, w, H - top, fill); windows(x, w, top, lit); };
  const tank = (x, m) => { rect(x, base - rows(m + 9), 2, rows(9), '#2a2c33'); rect(x + 8, base - rows(m + 9), 2, rows(9), '#2a2c33'); rect(x - 1, base - rows(m + 20), 12, rows(12), '#4a3a30'); poly(x + 5, [[-7, m + 20], [0, m + 28], [7, m + 20]], '#2a2c33'); };
  // A layer of rooftops between two bearings.
  const layer = (from, to, low, high, fills, gap = 0) => {
    for (let x = column(from), end = x + ((to - from) / 360) * W; x < end;) {
      const w = 14 + rnd() * 30, m = low + rnd() ** 2 * (high - low), fill = fills[Math.floor(rnd() * fills.length)];
      block(x, w, m, fill);
      const r = rnd();
      if (r < .2) block(x + w * .2, w * .55, m + 8 + rnd() * 16, fill);
      else if (r < .4 && w > 22) tank(x + w * .4, m);
      else if (r < .46) rect(x + w / 2, base - rows(m + 22), 2, rows(22), fill);
      x += w + rnd() * gap;
    }
  };
  const haze = ['#8e9cb0', '#98a4b6', '#8793a8'], middle = ['#66748c', '#73798a', '#5d6b84', '#7d7270'], near = ['#4f4a52', '#5a4640', '#44506a', '#6b5a4e', '#3f4658'];
  // Far rows first. New Jersey (west) stays low apart from the Jersey City cluster to the south-west.
  layer(0, 180, 60, 170, haze); layer(340, 360, 50, 130, haze);
  layer(195, 215, 70, 230, haze); layer(215, 340, 25, 75, haze, 18);
  // Midtown and, far behind it, Downtown: towers bunched to the south.
  layer(132, 205, 100, 290, middle); layer(150, 190, 140, 330, middle, 6);
  // One World Trade Center: tapering glass and a mast.
  let x = column(190);
  poly(x, [[-26, 0], [-13, 355], [13, 355], [26, 0]], '#7390b0'); poly(x, [[0, 0], [-13, 355], [13, 355]], '#9bb7d3'); rect(x - 1.5, base - rows(455), 3, rows(100), '#56657c');
  // Empire State Building: setbacks, crown and antenna.
  x = column(163);
  for (const [w, m] of [[96, 90], [70, 140], [52, 330], [38, 362], [24, 388], [12, 410]]) block(x - w / 2, w, m, '#8c8072', .55);
  rect(x - 2, base - rows(470), 4, rows(62), '#5c5a5e');
  for (const i of [-18, -6, 6, 18]) rect(x + i, base - rows(330), 2, rows(190), '#6d6358');
  // Chrysler Building: stacked arches of steel and a needle.
  x = column(141);
  block(x - 27, 54, 250, '#8b929c', .5);
  for (let k = 0; k < 6; k++) { const w = 27 - k * 4, m = 250 + k * 17; g.fillStyle = k % 2 ? '#c7ced8' : '#aab2be'; g.beginPath(); g.ellipse(x, base - rows(m), w, rows(30), 0, Math.PI, 0); g.fill(); }
  poly(x, [[-4, 350], [0, 430], [4, 350]], '#d3dae2');
  // The thin supertalls along 57th Street, and One Vanderbilt.
  for (const [bearing, w, m, fill] of [[172, 17, 450, '#7f99b4'], [176.5, 24, 400, '#60748e'], [181, 13, 420, '#c9c2b4'], [197, 34, 285, '#54677f'], [153, 36, 330, '#6f8298']]) {
    x = column(bearing); block(x - w / 2, w, m, fill, .45); rect(x - 1, base - rows(m + 26), 2, rows(26), fill);
  }
  x = column(153); poly(x, [[-18, 330], [6, 395], [18, 330]], '#6f8298'); rect(x + 5, base - rows(430), 2, rows(40), '#56657c');
  // Nearer rows: brick apartment houses with water tanks, all the way round the Manhattan side.
  layer(0, 130, 45, 135, middle); layer(130, 215, 55, 150, near); layer(215, 345, 14, 40, middle, 30); layer(345, 360, 40, 110, middle);
  layer(0, 135, 30, 80, near); layer(135, 210, 30, 75, near); layer(345, 360, 30, 70, near);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}

export function buildSkyline() {
  // Columns run clockwise from north as seen from inside, so the painting is not mirrored.
  const seg = 96, pos = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, x = -Math.sin(a) * RADIUS, z = Math.cos(a) * RADIUS;
    pos.push(x, -SINK * LIFT, z, x, (TALL - SINK) * LIFT, z); uv.push(i / seg, 0, i / seg, 1);
    if (i < seg) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
  }
  const geo = new THREE.BufferGeometry(); geo.setIndex(idx); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const uniforms = { map: { value: paint() }, haze: { value: new THREE.Color(0xcfe0ef) } };
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide, depthWrite: false, depthTest: false, fog: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `uniform sampler2D map; uniform vec3 haze; varying vec2 vUv;
      void main(){ vec4 t=texture2D(map,vUv); if(t.a<.5) discard;
        float day=clamp(dot(haze,vec3(.33))*2.,0.,1.);
        vec3 col=t.rgb*mix(.12,1.,day);
        col+=step(.7,t.r)*step(t.b,.55)*(1.-day)*vec3(1.,.7,.3); // lit windows after dark
        gl_FragColor=vec4(mix(col,haze,.1+.42*(1.-smoothstep(.02,.3,vUv.y))),1.); }`
  });
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = -.5;
  mesh.follow = (camera, horizon) => { mesh.position.set(camera.position.x, 0, camera.position.z); uniforms.haze.value.copy(horizon); };
  return mesh;
}
