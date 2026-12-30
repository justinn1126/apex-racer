// Keyboard, Xbox controller and touch merged into one driving state.
export const input = { steer: 0, gas: 0, brake: 0, drift: false, nitro: false, hit: {} };
const keys = {}, touch = {};
let prev = [];
const NAV = { Escape: 'pause', KeyP: 'pause', ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', Enter: 'ok', KeyC: 'camera', KeyR: 'reset', KeyE: 'shiftUp', KeyQ: 'shiftDown', KeyL: 'lights' };
addEventListener('keydown', e => {
  if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  keys[e.code] = true;
  if (!e.repeat && NAV[e.code]) input.hit[NAV[e.code]] = true;
});
addEventListener('keyup', e => keys[e.code] = false);
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });
for (const b of document.querySelectorAll('[data-t]')) {
  const a = b.dataset.t;
  b.addEventListener('pointerdown', e => { e.preventDefault(); touch[a] = true; if (a === 'pause') input.hit.pause = true; if (a === 'shift') input.hit.shiftUp = true; });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, () => touch[a] = false);
}
export function poll() {
  const k = (...c) => c.some(x => keys[x]) ? 1 : 0;
  let steer = k('ArrowRight', 'KeyD') - k('ArrowLeft', 'KeyA') + (touch.right ? 1 : 0) - (touch.left ? 1 : 0);
  let gas = k('ArrowUp', 'KeyW') || (touch.gas ? 1 : 0), brake = k('ArrowDown', 'KeyS') || (touch.brake ? 1 : 0);
  let drift = !!k('Space') || !!touch.drift, nitro = !!k('ShiftLeft', 'ShiftRight', 'KeyN') || !!touch.nitro;
  let pad = null; try { pad = [...navigator.getGamepads()].find(Boolean); } catch {}
  if (pad) {
    const down = pad.buttons.map(b => b.pressed), edge = i => down[i] && !prev[i];
    const x = pad.axes[0]; if (Math.abs(x) > .12) steer += Math.sign(x) * (Math.abs(x) - .12) / .88;
    gas = Math.max(gas, pad.buttons[7]?.value || 0); brake = Math.max(brake, pad.buttons[6]?.value || 0);
    drift ||= !!down[0] || !!down[2]; nitro ||= !!down[1];
    for (const [i, n] of [[0, 'ok'], [1, 'back'], [3, 'camera'], [8, 'reset'], [9, 'pause'], [5, 'shiftUp'], [4, 'shiftDown'], [14, 'lights'], [12, 'up'], [13, 'down']]) if (edge(i)) input.hit[n] = true;
    prev = down;
  }
  Object.assign(input, { steer: Math.max(-1, Math.min(1, steer)), gas, brake, drift, nitro });
}
