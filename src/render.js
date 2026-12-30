// HDR post-processing: screen-space reflections, ambient occlusion, height fog with sun scattering, light shafts and wet glass.
import * as THREE from 'three';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
const frag = `
uniform sampler2D tColor, tDepth; uniform mat4 proj, invProj, camWorld; uniform vec3 upView, sunView, sunColor, fogColor;
uniform float fog, shafts, ssr, ao, time, glass, aspect; uniform vec2 sunScreen; varying vec2 vUv;
float hh(vec2 q){return fract(sin(dot(q,vec2(12.9898,78.233)))*43758.5453);}
vec3 viewPos(vec2 uv,float d){vec4 p=invProj*vec4(uv*2.-1.,d*2.-1.,1.);return p.xyz/p.w;}
void main(){
  vec2 uv=vUv;
  // Drops on the windscreen bend the view.
  float drop=0.;
  if(glass>0.){ vec2 g=vec2(uv.x*aspect,uv.y)*14.; vec2 cell=floor(g); float r=hh(cell), life=fract(time*.35+r*7.);
    vec2 off=fract(g)-.5-(vec2(hh(cell+3.),hh(cell+9.))-.5)*.5; float s=length(off);
    if(r<glass*.45){drop=(1.-smoothstep(.08,.16,s))*(1.-life); uv-=off*drop*.06;} }
  vec4 src=texture2D(tColor,uv); vec3 col=src.rgb; float d=texture2D(tDepth,uv).x;
  vec3 p=viewPos(uv,d); float dist=length(p); bool isSky=d>.99999;
  if(!isSky){
    if(ao>0.&&dist<60.){ float occ=0., a=hh(uv*913.)*6.283, radius=.7/max(1.,-p.z);
      for(int i=0;i<8;i++){ float k=(float(i)+1.)/8.; vec2 o=vec2(cos(a+float(i)*2.4),sin(a+float(i)*2.4))*k*radius*vec2(1./aspect,1.);
        float dz=viewPos(uv+o,texture2D(tDepth,uv+o).x).z-p.z; occ+=step(.05,dz)*(1.-smoothstep(.3,1.2,dz)); }
      col*=1.-occ/8.*.55*(1.-dist/60.); }
    float mirror=clamp(1.-src.a,0.,1.);
    if(ssr>0.&&mirror>.02&&dist<140.){
      vec3 view=normalize(p), n=upView;
      // Small ripples keep wet tarmac from looking like glass.
      vec3 world=(camWorld*vec4(p,1.)).xyz; n=normalize(n+vec3(sin(world.x*3.1+world.z*1.7),0.,cos(world.z*2.3-world.x))*(1.-mirror)*.03);
      vec3 r=reflect(view,n); float stepLen=.25+hh(uv*517.+time)*.2; vec3 q=p; vec3 hit=vec3(0.); float found=0.;
      for(int i=0;i<34;i++){ q+=r*stepLen; stepLen*=1.13; vec4 c=proj*vec4(q,1.); vec2 s=c.xy/c.w*.5+.5;
        if(c.w<0.||s.x<0.||s.x>1.||s.y<0.||s.y>1.) break;
        float sd=texture2D(tDepth,s).x; float sz=viewPos(s,sd).z;
        if(sd<.99999&&q.z<sz&&sz-q.z<stepLen*1.6+.4){ hit=texture2D(tColor,s).rgb; found=1.-smoothstep(.35,.5,max(abs(s.x-.5),abs(s.y-.5))); break; } }
      vec3 wr=normalize(mat3(camWorld)*r); vec3 skyCol=fogColor*(.9-.4*clamp(wr.y,0.,1.));
      float fres=.05+.95*pow(1.-clamp(dot(-view,n),0.,1.),4.);
      col=mix(col,mix(skyCol,hit,found),clamp(fres*1.3+.08,0.,.9)*mirror);
    }
  }
  // Fog thickens near the ground and glows towards the sun.
  vec3 dir=normalize(mat3(camWorld)*p); float height=(camWorld*vec4(p,1.)).y;
  float amount=isSky?0.:1.-exp(-pow(dist*fog*(1.+.5*clamp(1.-height/14.,0.,1.)),1.6));
  float toSun=max(dot(normalize(p),sunView),0.);
  vec3 air=fogColor+sunColor*(pow(toSun,8.)*.35)*shafts;
  col=mix(col,air,amount);
  if(shafts>0.&&sunView.z<0.){ vec2 delta=(sunScreen-uv)/24.; vec2 s=uv+delta*hh(uv*71.); float lit=0., w=1.;
    for(int i=0;i<24;i++){ s+=delta; if(s.x>0.&&s.x<1.&&s.y>0.&&s.y<1.) lit+=step(.99999,texture2D(tDepth,s).x)*w; w*=.94; }
    col+=sunColor*lit/24.*shafts*.55*pow(toSun,3.); }
  col+=drop*.12*fogColor;
  gl_FragColor=vec4(col,1.);
}`;
export class AtmospherePass extends Pass {
  constructor(scene, camera) {
    super(); this.scene = scene; this.camera = camera; this.needsSwap = true; this.quality = 'High';
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(1, 1), samples: 4 });
    const u = v => ({ value: v });
    this.material = new THREE.ShaderMaterial({ uniforms: { tColor: u(this.target.texture), tDepth: u(this.target.depthTexture), proj: u(new THREE.Matrix4()), invProj: u(new THREE.Matrix4()), camWorld: u(new THREE.Matrix4()),
      upView: u(new THREE.Vector3()), sunView: u(new THREE.Vector3()), sunColor: u(new THREE.Color()), fogColor: u(new THREE.Color()), fog: u(0), shafts: u(0), ssr: u(1), ao: u(1), time: u(0), glass: u(0), aspect: u(1), sunScreen: u(new THREE.Vector2()) },
      vertexShader: 'varying vec2 vUv; void main(){vUv=uv; gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: frag, depthTest: false, depthWrite: false });
    this.quad = new FullScreenQuad(this.material);
  }
  setSize(w, h) { this.target.setSize(w, h); this.material.uniforms.aspect.value = w / h; }
  setQuality(q) {
    const samples = q === 'High' ? 4 : 0; if (this.target.samples !== samples) { this.target.samples = samples; this.target.dispose(); }
    this.material.uniforms.ssr.value = q === 'Low' ? 0 : 1; this.material.uniforms.ao.value = q === 'High' ? 1 : 0; this.quality = q;
  }
  update(w, time, glass) {
    const u = this.material.uniforms, c = this.camera; c.updateMatrixWorld();
    u.proj.value.copy(c.projectionMatrix); u.invProj.value.copy(c.projectionMatrixInverse); u.camWorld.value.copy(c.matrixWorld);
    u.upView.value.set(0, 1, 0).transformDirection(c.matrixWorldInverse); u.sunView.value.copy(w.sunDir).transformDirection(c.matrixWorldInverse);
    const s = w.sunDir.clone().multiplyScalar(1000).add(c.position).project(c); u.sunScreen.value.set(s.x * .5 + .5, s.y * .5 + .5);
    u.sunColor.value.copy(w.sunColor); u.fogColor.value.copy(w.fogColor); u.fog.value = w.fog; u.shafts.value = this.quality === 'Low' ? 0 : w.shafts; u.time.value = time; u.glass.value = glass;
  }
  render(renderer, write) {
    renderer.setRenderTarget(this.target); renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(this.renderToScreen ? null : write); this.quad.render(renderer);
  }
}
