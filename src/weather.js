// Weather: rain and snow that build up on the road, lighting and sky transitions, and falling particles.
import * as THREE from 'three';
import { HALF, N } from './tracks.js';
const V = THREE.Vector3, C = THREE.Color, lerp = THREE.MathUtils.lerp;
export const WEATHER = ['Track', 'Dynamic', 'Clear', 'Rain', 'Snow'];
// Sun elevation and bearing for each circuit, in degrees.
const SUN = [[14, -55], [38, 40], [32, -30]];
export function createWeather(scene, sun, hemi, sky) {
  const shared = { wet: { value: 0 }, snow: { value: 0 }, time: { value: 0 }, rain: { value: 0 } };
  const rainPos = new Float32Array(5000 * 6);
  for (let i = 0; i < 5000; i++) rainPos.set([Math.random() * 70 - 35, Math.random() * 22, Math.random() * 70 - 35], i * 6);
  const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0x9fb6dd, transparent: true, opacity: .3, depthWrite: false })); rain.frustumCulled = false; scene.add(rain);
  const flakes = new Float32Array(4000 * 3);
  for (let i = 0; i < flakes.length; i += 3) flakes.set([Math.random() * 70 - 35, Math.random() * 20, Math.random() * 70 - 35], i);
  const snowGeo = new THREE.BufferGeometry(); snowGeo.setAttribute('position', new THREE.BufferAttribute(flakes, 3));
  const snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: 0xffffff, size: .11, transparent: true, opacity: .85, depthWrite: false })); snow.frustumCulled = false; scene.add(snow);
  let track, index = 0, mode = 'Track', clock = 0, cones = null;
  const now = { rain: 0, snow: 0, over: 0, wet: 0, cover: 0 }, sunDir = new V(), out = { sunDir, sunColor: new C(), fogColor: new C(), fog: 0, shafts: 0, now };
  // Road and ground materials are patched to show water, puddles and snow.
  function patch(mat, road) {
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, { uWet: shared.wet, uSnow: shared.snow, uTime: shared.time, uRain: shared.rain });
      sh.vertexShader = 'varying vec3 vWp; varying vec2 vRoad;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz; vRoad=vec2(0.);\n#ifdef USE_MAP\nvRoad=uv;\n#endif');
      sh.fragmentShader = `varying vec3 vWp; varying vec2 vRoad; uniform float uWet,uSnow,uTime,uRain; float gPuddle=0.,gSnow=0.;
        float hh(vec2 q){return fract(sin(dot(q,vec2(41.3,289.1)))*43758.5453);}
        float vn(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+1.),f.x),f.y);}
        ` + sh.fragmentShader
        .replace('#include <map_fragment>', `#include <map_fragment>
          float big=vn(vWp.xz*.09)*.65+vn(vWp.xz*.31)*.35;
          ${road ? `float ruts=1.-smoothstep(.02,.09,min(abs(vRoad.x-.3),abs(vRoad.x-.7)));
          gPuddle=smoothstep(.62-uWet*.12,.68-uWet*.08,big+ruts*.07)*smoothstep(.35,.9,uWet)*(1.-uSnow);
          diffuseColor.rgb*=1.-uWet*.45-gPuddle*.25;
          gSnow=smoothstep(1.-uSnow*1.25,1.3-uSnow,vn(vWp.xz*.6)*.4+big*.6)*(1.-ruts*.7);` : 'gSnow=uSnow*smoothstep(0.,.5,uSnow+big-.5); diffuseColor.rgb*=1.-uWet*.25;'}
          diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.78,.82,.88)*(.92+.08*vn(vWp.xz*7.)),gSnow);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          roughnessFactor=mix(mix(roughnessFactor,${road ? '.3' : '.6'},uWet),.04,gPuddle); roughnessFactor=mix(roughnessFactor,.75,gSnow);`);
      // Alpha tells the screen-space reflection pass how mirror-like this pixel is; raindrops ripple the puddles.
      if (road) sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
          float mirror=clamp(uWet*.35+gPuddle*.65,0.,1.)*(1.-gSnow)+uSnow*.08*(1.-gSnow);
          vec2 cell=floor(vWp.xz*2.5), at=fract(vWp.xz*2.5)-.5; float age=fract(uTime*1.7+hh(cell));
          float ring=(1.-smoothstep(0.,.05,abs(length(at)-age*.5)))*(1.-age)*gPuddle*uRain;
          gl_FragColor=vec4(outgoingLight+ring*.045*(1.-smoothstep(10.,35.,distance(vWp,cameraPosition))),1.-mirror);`);
    };
    mat.customProgramCacheKey = () => road ? 'wet-road' : 'wet-ground'; mat.needsUpdate = true;
  }
  return Object.assign(out, {
    setTrack(t, i, chosen) {
      track = t; index = i; mode = chosen; clock = 0;
      track.original ||= track.def; track.def = { ...track.original, snow: 0 }; out.base = track.original;
      let road = null, ground = null;
      track.group.traverse(o => { if (o.isMesh && !o.isInstancedMesh && o.material.map && o.geometry.index && !road) road = o; if (o.isMesh && o.geometry.type === 'PlaneGeometry') ground = o.material; });
      patch(road.material, true); if (ground) patch(ground, false);
      const [el, az] = SUN[i].map(THREE.MathUtils.degToRad); sunDir.set(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
      // Shafts of light under the street lamps.
      cones?.removeFromParent(); cones = null;
      if (track.def.night) {
        const geo = new THREE.ConeGeometry(4.2, 8, 24, 1, true), mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
          uniforms: { strength: { value: .1 } }, vertexShader: 'varying float h; varying vec3 n,v; void main(){h=position.y/8.+.5; vec4 p=modelViewMatrix*instanceMatrix*vec4(position,1.); n=normalize(normalMatrix*mat3(instanceMatrix)*normal); v=-p.xyz; gl_Position=projectionMatrix*p;}',
          fragmentShader: 'uniform float strength; varying float h; varying vec3 n,v; void main(){float e=pow(abs(dot(normalize(n),normalize(v))),2.); gl_FragColor=vec4(vec3(.55,.72,1.)*strength*h*h*e,0.);}' });
        cones = new THREE.InstancedMesh(geo, mat, Math.ceil(N / 15)); const m = new THREE.Matrix4();
        for (let k = 0; k < N; k += 15) { const s = track.samples[k], side = k % 30 ? 1 : -1; m.makeTranslation(s.p.x + s.side.x * side * (HALF + 3.4), s.p.y + 4, s.p.z + s.side.z * side * (HALF + 3.4)); cones.setMatrixAt(k / 15, m); }
        cones.frustumCulled = false; track.group.add(cones);
      }
      // Start already settled in the opening conditions.
      const want = target(); Object.assign(now, { rain: want.rain, snow: want.snow, over: want.over, wet: want.wet, cover: want.cover });
      this.update(0, new V());
    },
    update(dt, camera) {
      clock += dt; shared.time.value += dt;
      const want = target(), ease = (k, up, down) => { now[k] += THREE.MathUtils.clamp(want[k] - now[k], -dt / down, dt / up); };
      ease('over', 8, 10); ease('rain', 7, 7); ease('wet', 12, 40); ease('cover', 30, 40); ease('snow', 6, 8);
      const d = out.base, o = now.over, night = d.night;
      track.def.wet = now.wet * (1 - now.cover); track.def.snow = now.cover;
      shared.wet.value = track.def.wet; shared.snow.value = now.cover; shared.rain.value = now.rain;
      // Sunlight reddens near the horizon and is blocked by overcast.
      const warm = 1 - THREE.MathUtils.smoothstep(sunDir.y, .05, .6);
      out.sunColor.set(night ? d.sun : 0xfff4e6); if (!night) out.sunColor.lerp(new C(0xff8a3d), warm * .75); out.sunColor.lerp(new C(0x9aa4b4), o);
      sun.color.copy(out.sunColor); sun.intensity = d.light * (1 - o * .65) * (night ? 1 : 1.1);
      const grey = new C(night ? 0x1b1d2c : now.cover > .2 ? 0xaab4c0 : 0x6d7682);
      const low = new C(d.sky[1]).lerp(grey, o * .85), top = new C(d.sky[0]).lerp(grey.clone().multiplyScalar(.7), o * .85);
      sky.material.uniforms.top.value.copy(top); sky.material.uniforms.low.value.copy(low);
      sky.material.uniforms.cover.value = lerp(night ? .7 : .45, .95, o);
      sky.material.uniforms.sunDir.value.copy(sunDir); sky.material.uniforms.sunColor.value.copy(out.sunColor).multiplyScalar(night ? .3 : 1 - o);
      hemi.color.copy(low); hemi.intensity = (night ? 1.4 : 1.1) * (1 + o * .25);
      out.fogColor.copy(low); out.fog = d.fog * (1 + now.rain * .7 + now.snow * 1.6 + o * .3);
      out.shafts = night ? 0 : (1 - o) * (.35 + warm * .4);
      if (cones) cones.material.uniforms.strength.value = .07 + now.rain * .1 + now.snow * .1;
      scene.environmentIntensity = .7 * (1 - o * .3);
      rain.visible = now.rain > .02; snow.visible = now.snow > .02;
      if (rain.visible) {
        rainGeo.setDrawRange(0, Math.floor(5000 * now.rain) * 2);
        for (let i = 0; i < rainPos.length; i += 6) { let y = rainPos[i + 1] - 26 * dt; if (y < 0) y += 22; rainPos[i + 1] = y; rainPos[i + 3] = rainPos[i] + .05; rainPos[i + 4] = y + .65; rainPos[i + 5] = rainPos[i + 2]; }
        rainGeo.attributes.position.needsUpdate = true; rain.position.set(camera.x, camera.y - 7, camera.z);
      }
      if (snow.visible) {
        snowGeo.setDrawRange(0, Math.floor(4000 * now.snow));
        for (let i = 0; i < flakes.length; i += 3) { flakes[i + 1] -= (2 + (i % 7) * .2) * dt; flakes[i] += Math.sin(clock + i) * dt; if (flakes[i + 1] < 0) flakes[i + 1] += 20; }
        snowGeo.attributes.position.needsUpdate = true; snow.position.set(camera.x, camera.y - 7, camera.z);
      }
      return out;
    }
  });
  // What the sky is trying to do right now.
  function target() {
    const clear = { rain: 0, snow: 0, over: 0, wet: 0, cover: 0 }, wetDay = { rain: 1, snow: 0, over: 1, wet: 1, cover: 0 }, snowDay = { rain: 0, snow: 1, over: .8, wet: 0, cover: 1 };
    if (mode === 'Clear') return clear;
    if (mode === 'Rain') return wetDay;
    if (mode === 'Snow') return snowDay;
    if (mode === 'Dynamic') { // clear, clouding over, a storm, then drying out
      const p = clock % 150;
      if (p < 20) return clear;
      if (p < 35) return { ...clear, over: .8 };
      if (p < 100) return index === 2 ? snowDay : wetDay;
      return { ...clear, over: .3 };
    }
    const d = out.base;
    return { rain: d.wet >= 1 ? 1 : 0, snow: 0, over: d.wet >= 1 ? .6 : d.wet ? .3 : 0, wet: d.wet, cover: 0 };
  }
}
