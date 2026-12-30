// Synthesised engine, tyres, nitro, effects and a driving beat. No audio files.
import { save } from './save.js';
let turbo, turboG, rival, rivalG, pan, ac, master, noise, eng, eng2, engG, filt, tyreG, windG, musicG, nextBeat = 0, beat = 0;
function hiss(type, freq) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = noise; s.loop = true; f.type = type; f.frequency.value = freq; g.gain.value = 0;
  s.connect(f).connect(g).connect(master); s.start(); return g;
}
export function init() {
  if (ac) { ac.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ac = new AC(); master = ac.createGain(); master.connect(ac.destination);
  noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  eng = ac.createOscillator(); eng2 = ac.createOscillator(); engG = ac.createGain(); filt = ac.createBiquadFilter();
  eng.type = 'sawtooth'; eng2.type = 'square'; filt.type = 'lowpass'; engG.gain.value = 0;
  eng.connect(filt); eng2.connect(filt); filt.connect(engG).connect(master); eng.start(); eng2.start();
  turbo = ac.createOscillator(); turboG = ac.createGain(); turboG.gain.value = 0; turbo.connect(turboG).connect(master); turbo.start();
  rival = ac.createOscillator(); rival.type = 'sawtooth'; rivalG = ac.createGain(); rivalG.gain.value = 0; const rf = ac.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 900;
  pan = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain(); rival.connect(rf).connect(rivalG).connect(pan).connect(master); rival.start();
  tyreG = hiss('bandpass', 1400); windG = hiss('lowpass', 700); musicG = ac.createGain(); musicG.connect(master);
  volume();
}
export function volume() { if (master) { master.gain.value = save.volume / 100; musicG.gain.value = save.music / 100; } }
export function drive(speed, gas, skid, boosting, on) {
  if (!ac) return;
  turboG.gain.value = 0;
  const gear = Math.min(5, Math.floor(speed / 15)), rpm = (speed - gear * 15) / 15, f = 55 + rpm * 90 + gear * 9 + (boosting ? 30 : 0);
  eng.frequency.setTargetAtTime(f, ac.currentTime, .04); eng2.frequency.setTargetAtTime(f * .503, ac.currentTime, .04);
  filt.frequency.value = 350 + gas * 900 + speed * 8;
  engG.gain.value = on ? .09 + gas * .06 : 0; tyreG.gain.value = on ? Math.min(.18, skid) : 0; windG.gain.value = on ? speed * .0016 + (boosting ? .12 : 0) : 0;
}
function tone(freq, dur, gain, type = 'sine', when = 0, out = master, slide) {
  const t = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
  g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur);
}
export const sfx = {
  beep(go) { if (ac) tone(go ? 880 : 440, go ? .7 : .25, .3, 'square'); },
  bump(k) { if (ac) tone(120, .25, Math.min(.6, k), 'triangle', 0, master, 40); },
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

// Sim engine note follows real RPM; inside the cockpit it is muffled.
export function engineSim(rpm, cyl, gas, speed, slip, boost, aspiration, inside, on) {
  if (!ac) return;
  const f = rpm / 60 * cyl / 2 * .5, now = ac.currentTime;
  eng.frequency.setTargetAtTime(f, now, .025); eng2.frequency.setTargetAtTime(f * .5, now, .025);
  filt.frequency.value = (300 + gas * 1400 + rpm * .18) * (inside ? .55 : 1);
  engG.gain.value = on ? .07 + gas * .08 : 0;
  turbo.frequency.setTargetAtTime(aspiration === 'Supercharged' ? f * 7 : 2200 + boost * 3800, now, .08);
  turboG.gain.value = on && aspiration !== 'Natural' ? boost * .018 : 0;
  tyreG.gain.value = on ? Math.min(.2, Math.max(0, slip - .09) * 1.1) : 0;
  windG.gain.value = on ? speed * .0017 * (inside ? .5 : 1) : 0;
}
// The nearest rival, with Doppler shift and stereo position.
export function passing(distance, closing, side, speed) {
  if (!ac) return;
  rival.frequency.setTargetAtTime((60 + (speed % 17) * 7) * 343 / (343 - Math.max(-90, Math.min(90, closing))), ac.currentTime, .05);
  rivalG.gain.value = distance < 60 ? .12 / (1 + distance * .12) : 0;
  if (pan.pan) pan.pan.value = Math.max(-1, Math.min(1, side));
}
export function mechanical(kind) { if (!ac) return; if (kind === 'blowoff') burst(3500, .35, .25); else burst(900, .07, .2); }
function burst(freq, dur, gain) {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
  s.buffer = noise; f.type = 'bandpass'; f.frequency.value = freq; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + dur);
}
export function silence() { if (!ac) return; for (const g of [engG, turboG, rivalG, tyreG, windG]) g.gain.value = 0; }
