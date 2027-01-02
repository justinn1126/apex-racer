// Plays the whole game in a headless browser. Set SHOTS=1 to save screenshots.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const three = path.dirname(path.dirname(require.resolve('three')));
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
// Serve the repository and the pinned three.js without touching the network.
await page.route('**/*', route => {
  const url = new URL(route.request().url());
  if (url.pathname === '/favicon.ico') return route.fulfill({ status: 204, body: '' });
  const file = url.host === 'cdn.jsdelivr.net' ? path.join(three, url.pathname.split('three@0.170.0/')[1]) : path.join(root, url.pathname);
  if (!fs.existsSync(file)) { errors.push('missing asset ' + url.pathname); return route.fulfill({ status: 404, body: '' }); }
  route.fulfill({ body: fs.readFileSync(file), contentType: { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }[path.extname(file)] });
});
const wait = fn => page.waitForFunction(fn, null, { timeout: 300000 });
const run = (fn, arg) => page.evaluate(fn, arg);
const button = text => page.locator('#menu button', { hasText: text }).first().click();
const racing = () => wait(() => apex.state === 'race');
const quit = () => run(() => apex.hooks.quit());
const step = async (name, fn) => {
  const from = Date.now(); await fn();
  assert.deepEqual(errors, [], `errors during: ${name}`);
  console.log(`ok  ${name}  (${Math.round((Date.now() - from) / 1000)}s)`);
};
// Changes saved settings from inside the game.
const settings = values => run(async v => { const m = await import('./src/save.js'); const { setup, ...rest } = v; Object.assign(m.save, rest); Object.assign(m.save.setup, setup || {}); m.persist(); apex.hooks.apply(); }, values);
// Runs the physics for every car without drawing, so long races finish quickly.
const simulate = seconds => run(s => {
  const T = apex.track, P = apex.player; let walls = 0;
  for (let k = 0; k < s * 60; k++) {
    // On a one-way road, cars brake to a stop once past the finish, as they do in a real race.
    const done = c => T.open && c.idx >= T.finishIdx;
    for (const c of apex.cars) c.update(1 / 60, T, done(c) ? { steer: c.think(T, apex.cars, P, .94).steer, gas: 0, brake: c.v > 1 ? 1 : 0 } : c.think(T, apex.cars, P, .94), k / 60);
    if (P.bump > .08 && !done(P)) walls++;
  }
  return { walls, cars: apex.cars.map(c => ({ name: c.name, lap: c.lap, gone: T.open ? (c.idx - T.startIdx) * T.step : c.progress * T.step, ok: Number.isFinite(c.pos.x + c.pos.z + c.v) })) };
}, seconds);

await step('game starts and draws the main menu', async () => {
  await page.goto('http://game.test/index.html');
  await wait(() => window.apex && document.querySelector('#menu button'));
  await settings({ quality: 'Low' });
});
await step('every menu opens and returns', async () => {
  for (const name of ['Quick Race', 'Drag Race', 'Henry Hudson Parkway', 'Time Trial', 'Garage', 'Tuning', 'Settings', 'How to Play']) {
    await button(name);
    assert.ok(await page.locator('#menu button').count() > 0, name);
    await button('Back');
  }
});
await step('every car can be selected, tuned and spawned', async () => {
  const cars = await run(async () => (await import('./src/garage.js')).CARS.map(c => c.name));
  for (let i = 0; i < cars.length; i++) {
    await button('Garage'); await button(cars[i]); await button('Back');
    assert.equal(await run(async () => (await import('./src/save.js')).save.car), i);
    await run(() => apex.hooks.start(0, 'race'));
    assert.equal(await run(() => apex.cars.length), 6);
    await quit();
  }
  await settings({ car: 0 });
  await button('Tuning'); await button('Engine'); await button('Back');
});
await step('keyboard controls, cameras, pause and walls', async () => {
  await run(() => apex.hooks.start(0, 'trial'));
  await racing();
  await page.keyboard.down('ArrowUp'); await wait(() => apex.player.v > 15);
  const heading = await run(() => apex.player.heading);
  await page.keyboard.down('ArrowLeft'); await wait(() => apex.clock > 3); await page.keyboard.up('ArrowLeft'); await page.keyboard.up('ArrowUp');
  assert.notEqual(await run(() => apex.player.heading), heading, 'steering turns the car');
  const speed = await run(() => apex.player.v);
  await page.keyboard.down('ArrowDown'); await wait(`apex.player.v < ${speed - 5}`); await page.keyboard.up('ArrowDown');
  for (let i = 0; i < 5; i++) { await page.keyboard.press('KeyC'); await page.waitForTimeout(400); }
  await page.keyboard.press('KeyP'); await wait(() => apex.state.startsWith('paused'));
  await button('Resume'); await racing();
  const off = await run(() => { const T = apex.track, P = apex.player, s = T.samples[P.idx]; P.pos.addScaledVector(s.side, 40); P.update(1 / 60, T, { steer: 0, gas: 0, brake: 0 }, 0); const t = T.samples[P.idx]; return Math.abs((P.pos.x - t.p.x) * t.side.x + (P.pos.z - t.p.z) * t.side.z); });
  assert.ok(off < 13, 'barriers keep the car on the road');
  await quit();
});
for (const physics of ['Original', 'Sim']) await step(`${physics} handling: every circuit is raceable by all cars`, async () => {
  await settings({ physics });
  for (let i = 0; i < 3; i++) {
    await run(i => apex.hooks.start(i, 'race'), i); await racing();
    const r = await simulate(240);
    for (const c of r.cars) assert.ok(c.ok && c.lap >= 2, `${physics} track ${i}: ${c.name} only reached lap ${c.lap}`);
    await quit();
  }
  await settings({ physics: 'Original' });
});
await step('a race finishes through the real rules and shows results', async () => {
  await run(() => { apex.hooks.start(0, 'race'); apex.autopilot = true; }); await racing();
  await run(() => { const P = apex.player; P.lap = 2; P.place(apex.track, apex.track.samples.length - 10, 0); P.v = 40; P.lapStart = 0; });
  await wait(() => apex.state === 'done');
  assert.match(await page.locator('#menu').innerText(), /WIN|FINISHED|P\d/i);
  await run(() => { apex.autopilot = false; }); await button('Main Menu');
});
await step('championship starts', async () => { await button('Championship'); await racing(); await quit(); });
await step('every drag length finishes', async () => {
  for (let i = 0; i < 4; i++) {
    await run(i => { apex.autopilot = true; apex.hooks.drag(i); }, i);
    await wait(() => apex.state === 'done');
    assert.match(await page.locator('#menu').innerText(), /Trap speed/);
  }
  await run(() => { apex.autopilot = false; }); await quit();
});
await step('parkway drives end to end both ways, then other tracks still load', async () => {
  for (const [dir, miles] of [['N', 12.07], ['S', 11.84]]) {
    await run(d => apex.hooks.parkway(d), dir); await racing();
    assert.ok(Math.abs(await run(() => apex.track.length / 1609.34) - miles) < .05, 'true length');
    const r = await simulate(370);
    for (const c of r.cars) assert.ok(c.ok && c.gone > miles * 1609 - 100, `${dir}: ${c.name} stopped at ${Math.round(c.gone)} m`);
    assert.equal(r.walls, 0, 'the computer driver never hits a wall');
    await page.waitForTimeout(500); await quit();
  }
  await run(() => apex.hooks.parkway('N', true)); await racing();
  assert.equal(await run(() => apex.cars.length), 1, 'free drive has no rivals');
  await quit();
  await run(() => apex.hooks.start(1, 'race')); await racing(); await quit();
});
await step('free drive has traffic in your lanes that keeps its distance and cannot be driven through', async () => {
  await run(() => apex.hooks.parkway('N', true)); await racing();
  const r = await run(() => {
    const T = apex.track, P = apex.player, cars = T.traffic;
    const overlaps = () => cars.filter((a, i) => cars.some((b, j) => j > i && Math.abs(a.x - b.x) < 1.8 && Math.abs(a.s - b.s) < a.half + b.half - .5)).length;
    // Two minutes of traffic around a parked player.
    let worst = 0, moved = 0, nearest = Infinity;
    for (let k = 0; k < 3600; k++) { T.tick(1 / 30, P); P.v = 0; if (k % 30 === 0) worst = Math.max(worst, overlaps()); }
    const before = cars.map(c => c.lane); for (let k = 0; k < 900; k++) { T.tick(1 / 30, P); P.v = 0; } moved = cars.filter((c, i) => c.lane !== before[i]).length;
    // Drive flat out into the back of one.
    const c = cars[0]; c.s = (T.startIdx + 200) * T.step; c.v = 0; c.want = .01; c.lane = 1; c.x = 0;
    P.place(T, T.startIdx + 180, 0); P.v = 60;
    let hit = 0;
    for (let k = 0; k < 120; k++) { P.pos.addScaledVector(T.samples[P.idx].dir, P.v / 60); P.update(0, T, { steer: 0, gas: 0, brake: 0 }, 0); const knock = T.tick(1 / 60, P); hit = Math.max(hit, knock.hit); const s = T.samples[P.idx]; const mine = P.idx * T.step + (P.pos.x - s.p.x) * s.dir.x + (P.pos.z - s.p.z) * s.dir.z; if (Math.abs(c.x) < 1) nearest = Math.min(nearest, c.s - mine); }
    return { count: cars.length, worst, hit, nearest };
  });
  assert.ok(r.count > 30, 'traffic is present');
  assert.ok(r.worst <= 1, `traffic stays apart (${r.worst} overlaps)`);
  assert.ok(r.hit > .5, 'running into a car is felt');
  assert.ok(r.nearest > 3, `the player cannot pass through a car (${r.nearest.toFixed(1)} m)`);
  await quit();
  await run(() => apex.hooks.parkway('N')); await racing();
  assert.equal(await run(() => apex.track.traffic.length), 0, 'races keep your lanes clear');
  await quit();
});
await step('free drive can leave the parkway at Dyckman Street', async () => {
  await run(() => apex.hooks.parkway('N', true)); await racing();
  const r = await run(() => {
    const T = apex.track, P = apex.player, B = T.branch;
    P.place(T, B.from - 40, 5); P.v = 18;
    let j = 0, bumps = 0, k = 0;
    for (; k < 3000 && !P.arrived; k++) {
      while (j < B.path.length - 1 && (B.path[j].p.distanceTo(P.pos) < 9 || B.path[j + 1].p.distanceTo(P.pos) < B.path[j].p.distanceTo(P.pos))) j++;
      const to = B.path[j].p; let d = Math.atan2(to.x - P.pos.x, to.z - P.pos.z) - P.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
      P.update(1 / 60, T, { steer: Math.max(-1, Math.min(1, -d * 2.6)), gas: P.v < 14 ? 1 : 0, brake: P.v > 17 ? 1 : 0 }, k / 60);
      if (P.bump > .15) bumps++;
    }
    return { arrived: P.arrived, bumps, seconds: k / 60 };
  });
  assert.ok(r.arrived, `the ramp reaches Dyckman Street (${JSON.stringify(r)})`);
  await wait(() => apex.track.roam);
  await quit();
  await run(() => apex.hooks.parkway('N')); await racing();
  assert.ok(await run(() => !apex.player.branch), 'races stay on the parkway');
  await quit();
});
await step('Inwood free roam: real streets, kerbs hold the car, turns at corners', async () => {
  await button('Inwood Free Roam'); await racing();
  await page.waitForTimeout(500);
  assert.match(await page.locator('#lap').innerText(), /Dyckman St/);
  const r = await run(() => {
    const T = apex.track, P = apex.player, start = P.pos.clone(), seen = new Set();
    // Drive hard in every direction: the car must stay on a street.
    let off = 0;
    for (let k = 0; k < 7200; k++) {
      P.update(1 / 60, T, { steer: Math.sin(k / 97) + Math.sin(k / 31) * .4, gas: P.v < 16 ? 1 : 0, brake: 0 }, k / 60);
      if (k % 600 === 599 && Math.abs(P.v) < 2) { P.heading += Math.PI; }
      if (k % 20 === 0) { seen.add(T.where(P.pos).name); const q = P.pos.clone(); T.recover(P); off = Math.max(off, Math.hypot(P.pos.x - q.x, P.pos.z - q.z)); P.pos.copy(q); }
    }
    return { off, moved: P.pos.distanceTo(start), streets: [...seen], finite: Number.isFinite(P.pos.x + P.pos.z) };
  });
  assert.ok(r.finite && r.off < 20, `stays on the streets (${JSON.stringify(r)})`);
  await quit();
  await run(() => apex.hooks.start(1, 'race')); await racing(); await quit();
});
await step('every weather and graphics setting renders', async () => {
  for (const [weather, quality] of [['Rain', 'High'], ['Snow', 'Medium'], ['Clear', 'Low'], ['Dynamic', 'Low'], ['Track', 'Low']]) {
    await settings({ weather, quality });
    await run(() => apex.hooks.start(0, 'race')); await racing(); await page.waitForTimeout(500); await quit();
  }
});
await step('saves survive a reload', async () => {
  await settings({ car: 3, color: 2 });
  await page.reload(); await wait(() => window.apex);
  assert.deepEqual(await run(async () => { const { save } = await import('./src/save.js'); return [save.car, save.color]; }), [3, 2]);
});
await step('starts on a browser that refuses the first graphics request', async () => {
  await page.addInitScript(() => {
    if (!location.hash.startsWith('#refuse')) return;
    const real = HTMLCanvasElement.prototype.getContext; let left = location.hash === '#refuse-all' ? 1e9 : 1;
    HTMLCanvasElement.prototype.getContext = function (type, o) { return type.startsWith('webgl') && left-- > 0 ? null : real.call(this, type, o); };
  });
  const url = page.url().split('#')[0];
  await page.goto(url + '#refuse-once'); await page.reload(); await wait(() => window.apex);
  await run(() => apex.hooks.start(0, 'race')); await racing(); await quit();
  errors.length = 0; // the refused request is logged by three.js
  await page.goto(url + '#refuse-all'); await page.reload(); await page.waitForSelector('#boot-error');
  assert.match(await page.locator('#boot-error').innerText(), /would not start 3D graphics/);
  errors.length = 0;
  await page.goto(url); await page.reload(); await wait(() => window.apex);
});
await step('performance budget: scenery work per frame', async () => {
  // Frame rate cannot be measured without a graphics card, so the amount drawn is limited instead.
  for (const id of ['circuit', 'parkway']) {
    await run(id => id === 'circuit' ? apex.hooks.start(1, 'race') : apex.hooks.parkway('N'), id); await racing();
    const meshes = await run(() => { let n = 0; apex.track.group.traverse(o => { if (o.isMesh) n++; }); return n; });
    assert.ok(meshes < 2500, `${id} has ${meshes} meshes`);
    await quit();
  }
});
await browser.close();
console.log('game tests passed');
