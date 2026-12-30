// Synthesised audio: engine layers, turbo, gearbox, tyres, brakes, suspension, road, wind, rain, passing cars and music. No audio files.
import { save } from './save.js';
let ac, master, musicG, noise, meter, car, carFilter, n = null, nextBeat = 0, beat = 0;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const gain = (v, to) => { const g = ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
const filt = (type, f, q = 1, to) => { const x = ac.createBiquadFilter(); x.type = type; x.frequency.value = f; x.Q.value = q; if (to) x.connect(to); return x; };
const osc = (type, f, to) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); return o; };
const loop = to => { const s = ac.createBufferSource(); s.buffer = noise; s.loop = true; s.connect(to); s.start(0, Math.random()); return s; };
const set = (p, v, tc = .03) => p.setTargetAtTime(v, ac.currentTime, tc);
// A looping noise voice through one filter.
const hiss = (type, f, q, to) => { const g = gain(0, to), x = filt(type, f, q, g); loop(x); return { g, f: x }; };
// Each car has its own exhaust character.
const VOICE = [
  { cyl: 6, waves: ['sawtooth', 'square', 'triangle'], form: 3, grit: 2.2, turbo: false },   // Falcon: smooth six
  { cyl: 4, waves: ['square', 'sawtooth', 'sawtooth'], form: 4, grit: 3.2, turbo: true },    // Viper: raspy turbo four
  { cyl: 8, waves: ['sawtooth', 'sawtooth', 'square'], form: 2, grit: 4.5, turbo: false, charger: true } // Phantom: supercharged V8
];
export function init() {
  if (ac) { ac.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ac = new AC();
  const comp = ac.createDynamicsCompressor(); comp.connect(ac.destination); meter = ac.createAnalyser(); comp.connect(meter);
  master = gain(1, comp); musicG = gain(1, master);
  noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
  const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // Everything heard from the player's car goes through one filter, so the cockpit can muffle it.
  carFilter = filt('lowpass', 18000, .5, master); car = gain(1, carFilter);
  const engine = gain(0, car), shaper = ac.createWaveShaper(), tone = filt('lowpass', 2000, 1.2, engine); shaper.connect(tone);
  const drive = gain(.3, shaper);
  const layer = (type, level) => { const g = gain(level, drive); return { o: osc(type, 60, g), g }; };
  const exhaust = gain(0, car), pulse = gain(.5, exhaust), exf = filt('bandpass', 200, 1.4, pulse); loop(exf);
  const lfoDepth = gain(.5, pulse.gain), lfo = osc('sawtooth', 30, lfoDepth);
  n = { engine, shaper, tone, sub: layer('square', .35), main: layer('sawtooth', .5), high: layer('triangle', .1), exhaust, exf, lfo,
    intake: hiss('bandpass', 900, 2, car), whine: (() => { const g = gain(0, car); return { g, o: osc('sine', 2000, g) }; })(), spool: hiss('bandpass', 5000, 9, car),
    squeal: (() => { const g = gain(0, car), f = filt('bandpass', 1100, 9, g), a = osc('sawtooth', 950, f), b = osc('sawtooth', 1013, f), v = gain(35); osc('sine', 7, v); v.connect(a.frequency); v.connect(b.frequency); return { g, a, b }; })(),
    scrub: hiss('bandpass', 1700, 1.5, car), brake: hiss('bandpass', 2600, 4, car), pad: (() => { const g = gain(0, car); return { g, o: osc('sine', 2900, g) }; })(),
    road: hiss('lowpass', 500, .7, car), surface: hiss('bandpass', 2500, .8, car), wind: hiss('lowpass', 500, .6, car), buffet: hiss('bandpass', 1600, .7, car), rain: hiss('highpass', 2200, .5, master),
    rivals: Array.from({ length: 5 }, () => { const g = gain(0), f = filt('lowpass', 1200, 2, g), pan = ac.createStereoPanner ? ac.createStereoPanner() : gain(1); g.connect(pan).connect(master); return { g, f, pan, a: osc('sawtooth', 100, f), b: osc('square', 50, f), air: (() => { const x = gain(0, pan); loop(filt('bandpass', 900, .8, x)); return x; })() }; }),
    state: { gear: 1, rpm: 900, boost: 0, gas: 0, kerb: 0, rumble: 0, pop: 0, shape: -1, slope: 0 } };
  volume();
}
export function volume() { if (master) { master.gain.value = save.volume / 100; musicG.gain.value = save.music / 100; } }
function burst(freq, dur, level, type = 'bandpass', q = 1.5, to = car, when = 0) {
  const s = ac.createBufferSource(), g = ac.createGain(), t = ac.currentTime + when;
  s.buffer = noise; g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  s.connect(filt(type, freq, q, g)); g.connect(to); s.start(t, Math.random()); s.stop(t + dur);
}
function tone(freq, dur, level, type = 'sine', when = 0, out = master, slide) {
  const t = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur);
}
function curve(k) { const c = new Float32Array(512); for (let i = 0; i < 512; i++) { const x = i / 256 - 1; c[i] = Math.tanh(k * x) / Math.tanh(k); } return c; }
// Original handling has no gearbox, so one is imitated for the sound.
export function virtualDrivetrain(speed, top, gas, dt) {
  const s = n ? n.state : { gear: 1, rpm: 900, boost: 0 }, ends = [0, .17, .31, .46, .62, .79, 1.25].map(f => f * top);
  let shifted = 0;
  if (speed > ends[s.gear] * .98 && s.gear < 6) { s.gear++; shifted = 1; } else if (s.gear > 1 && speed < ends[s.gear - 1] * .82) { s.gear--; shifted = -1; }
  const x = clamp(speed / ends[s.gear]), want = speed < 6 ? 900 + gas * 4200 : 2200 + x * 5200;
  s.rpm += (want - s.rpm) * Math.min(1, dt * 14);
  return { rpm: s.rpm, gear: s.gear, shifted };
}
// d: rpm, gas, brake, speed, slip (0..1), kind, redline, boost, inside, surface, wet, snow, rain, locked, slope, shifted
export function carAudio(dt, d) {
  if (!ac) return;
  const s = n.state, v = VOICE[d.kind], x = clamp(d.rpm / d.redline), f = d.rpm / 60 * v.cyl / 2, inside = d.inside;
  if (s.shape !== d.kind) { s.shape = d.kind; n.shaper.curve = curve(v.grit); n.sub.o.type = v.waves[0]; n.main.o.type = v.waves[1]; n.high.o.type = v.waves[2]; }
  set(carFilter.frequency, inside ? 2400 : 18000, .08);
  set(n.sub.o.frequency, f * .5); set(n.main.o.frequency, f); set(n.high.o.frequency, f * 2.01);
  set(n.sub.g.gain, .45 - x * .25); set(n.high.g.gain, .05 + x * x * .3);
  set(n.tone.frequency, 280 + d.gas * 1600 + x * 2600);
  set(n.engine.gain, (.07 + d.gas * .07 + x * .03) * (inside ? 1.25 : 1));
  set(n.lfo.frequency, f / 2); set(n.exf.frequency, f * v.form); set(n.exhaust.gain, (.1 + d.gas * .22) * (inside ? .5 : 1));
  set(n.intake.f.frequency, 500 + x * 2200); set(n.intake.g.gain, d.gas * x * (inside ? .11 : .05));
  // Pops and crackles on a lifted throttle at high revs.
  if (s.gas > .5 && d.gas < .2 && x > .6) s.pop = .7;
  if (s.pop > 0) { s.pop -= dt; if (Math.random() < dt * 14) burst(140 + Math.random() * 500, .06, .3 * s.pop + .08, 'lowpass', 3); }
  // Turbo whistle and blow-off, or supercharger whine.
  if (v.turbo) {
    const boost = d.boost;
    if (s.boost > .45 && (d.gas < .2 || d.shifted > 0) && d.gas < s.gas + .01) { burst(3200, .4, .28, 'bandpass', 1); burst(6000, .25, .12, 'bandpass', 3, car, .04); s.boost = 0; }
    else s.boost = boost;
    set(n.whine.o.frequency, 1800 + boost * 5200, .1); set(n.whine.g.gain, boost * .012); set(n.spool.f.frequency, 2500 + boost * 6000, .1); set(n.spool.g.gain, boost * .12);
  } else { set(n.whine.o.frequency, f * 6.3); set(n.whine.g.gain, v.charger ? (.004 + d.gas * .016) * x : 0); set(n.spool.g.gain, 0); }
  s.gas = d.gas;
  if (d.shifted) { burst(1400, .05, .3); tone(95, .09, .3, 'triangle', 0, car, 55); if (d.shifted > 0 && x > .5) burst(220, .12, .35, 'lowpass', 2, car, .03); }
  // Tyres squeal on dry tarmac in proportion to lost grip; water and snow hiss or crunch instead.
  const moving = clamp(d.speed / 8), slip = clamp(d.slip) * moving, dry = clamp(1 - d.wet * 1.4 - d.snow * 2), tarmac = d.surface !== 'grass';
  set(n.squeal.g.gain, slip * dry * (tarmac ? .12 : 0), .05); set(n.squeal.a.frequency, 780 + slip * 420); set(n.squeal.b.frequency, 835 + slip * 450);
  set(n.scrub.f.frequency, d.snow > .3 ? 600 : d.wet > .3 ? 3400 : 1500); set(n.scrub.g.gain, slip * (.12 + (1 - dry) * .12), .05);
  const braking = d.brake * moving;
  set(n.brake.g.gain, braking * clamp(d.speed / 40) * .06); set(n.pad.g.gain, braking > .3 && d.speed < 16 && d.speed > 2 ? .008 : 0, .08);
  if (d.locked) set(n.squeal.g.gain, .1 * dry, .02);
  // Rolling noise depends on the surface.
  const roll = clamp(d.speed / 60), grass = d.surface === 'grass';
  set(n.road.f.frequency, grass ? 900 : d.snow > .3 ? 1300 : 320 + d.speed * 5); set(n.road.g.gain, roll * (grass ? .5 : d.snow > .3 ? .3 : .2));
  set(n.surface.f.frequency, grass ? 700 : d.wet > .2 ? 4200 : d.snow > .3 ? 1800 : 2600); set(n.surface.g.gain, roll * (grass ? .12 : d.wet * .2 + d.snow * .12 + .015));
  // Suspension: thumps at kerbs and crests, rumble while riding them.
  const kerb = d.surface === 'kerb' ? 1 : 0;
  if (kerb !== s.kerb && d.speed > 4) { tone(70, .14, .45, 'sine', 0, car, 35); burst(500, .09, .18); s.kerb = kerb; }
  if (kerb || grass) { s.rumble -= dt; if (s.rumble <= 0 && d.speed > 3) { s.rumble = kerb ? Math.max(.045, 1.6 / d.speed) : .06 + Math.random() * .15; tone(kerb ? 85 : 60, .06, kerb ? .3 : .18 + Math.random() * .15, 'triangle', 0, car, 40); if (Math.random() < .15) burst(1800, .04, .08, 'bandpass', 8); } }
  if (Math.abs(d.slope - s.slope) > .006 && d.speed > 20) { tone(55, .18, .3, 'sine', 0, car, 30); burst(350, .12, .12); } s.slope = d.slope;
  set(n.wind.f.frequency, 250 + d.speed * 9); set(n.wind.g.gain, roll * roll * (inside ? .09 : .3), .1);
  set(n.buffet.g.gain, roll ** 3 * (inside ? .015 : .09), .1);
  set(n.rain.f.frequency, inside ? 900 : 2200); set(n.rain.g.gain, d.rain * (inside ? .16 : .09), .3);
}
// Rivals: each has its own voice, stereo position and Doppler shift.
export function rivals(list) {
  if (!ac) return;
  n.rivals.forEach((r, i) => {
    const o = list[i];
    if (!o || o.distance > 90) { set(r.g.gain, 0, .1); set(r.air.gain, 0, .1); return; }
    const doppler = 343 / (343 - clamp(o.closing, -90, 90)), f = (75 + (o.speed % 18) * 8 + i * 6) * doppler;
    set(r.a.frequency, f, .04); set(r.b.frequency, f * .503, .04);
    set(r.f.frequency, 500 + 2500 / (1 + o.distance * .1), .06); set(r.g.gain, .2 / (1 + o.distance * .18), .06);
    set(r.air.gain, o.distance < 9 ? clamp(o.speed / 60) * .12 : 0, .08);
    if (r.pan.pan) set(r.pan.pan, clamp(o.side, -1, 1), .05);
  });
}
export const sfx = {
  beep(go) { if (ac) tone(go ? 880 : 440, go ? .7 : .25, .3, 'square'); },
  bump(k) { if (!ac) return; tone(120, .25, Math.min(.6, k), 'triangle', 0, car, 40); burst(1200, .2, Math.min(.5, k), 'lowpass', 1); },
  lap() { if (ac) { tone(660, .15, .25); tone(990, .3, .25, 'sine', .14); } }
};
export function music(racing) {
  if (!ac || ac.state !== 'running') return;
  if (nextBeat < ac.currentTime) nextBeat = ac.currentTime + .05;
  const step = racing ? .107 : .2;
  while (nextBeat < ac.currentTime + .25) {
    const w = nextBeat - ac.currentTime, root = [55, 55, 43.65, 49][Math.floor(beat / 32) % 4];
    if (racing && beat % 4 === 0) tone(130, .14, .3, 'sine', w, musicG, 45);
    if (beat % 2 === 0) tone(root * (beat % 8 === 6 ? 2 : 1), .16, .12, 'sawtooth', w, musicG);
    if (beat % 4 === 2) tone(root * [8, 6, 9.5, 8][(beat >> 4) % 4], .12, .04, 'square', w, musicG);
    nextBeat += step; beat++;
  }
}
export function silence() {
  if (!n) return;
  for (const g of [n.engine, n.exhaust, n.intake.g, n.whine.g, n.spool.g, n.squeal.g, n.scrub.g, n.brake.g, n.pad.g, n.road.g, n.surface.g, n.wind.g, n.buffet.g, n.rain.g, ...n.rivals.flatMap(r => [r.g, r.air])]) { g.gain.cancelScheduledValues(0); g.gain.value = 0; }
  n.state.pop = 0;
}
// Loudness of the last audio frame, used by the automated tests.
export function level() { if (!ac) return -1; const a = new Float32Array(meter.fftSize); meter.getFloatTimeDomainData(a); return Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length); }
