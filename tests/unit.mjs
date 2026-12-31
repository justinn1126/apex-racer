// Fast checks that need no browser: tuning, sim physics and the parkway data.
import assert from 'node:assert/strict';
import { CARS, TUNE, tune } from '../src/garage.js';
import { simulate, createState, DRIVETRAINS } from '../src/sim.js';
import { NORTHBOUND, SOUTHBOUND } from '../src/hhp-data.js';
const stock = { engine: 'Stock', boost: 'None', gearing: 'Stock', weight: 'Stock', tyres: 'Sport', suspension: 'Stock', brakes: 'Stock', aero: 'Medium', nitro: 'Stock' };
assert.equal(CARS.length, DRIVETRAINS.length, 'every car needs a drivetrain');
for (const car of CARS) {
  const t = tune(car, stock);
  for (const k of ['top', 'accel', 'grip']) assert.equal(t[k], car[k], `stock ${car.name} must be unchanged`);
}
for (const [part, options] of Object.entries(TUNE)) assert.ok(stock[part] in options, part);
const drive = (i, wet, seconds, controls, body = { v: 0, lat: 0, heading: 0 }, s = createState()) => {
  for (let k = 0; k < seconds * 60; k++) simulate(1 / 60, body, s, DRIVETRAINS[i], stock, { wet, grass: false, slope: 0 }, { gas: 0, brake: 0, steer: 0, ...controls }, { automatic: true, tc: true, abs: true, stability: true });
  return { body, s };
};
for (let i = 0; i < CARS.length; i++) {
  const { body, s } = drive(i, 0, 8, { gas: 1 });
  assert.ok(body.v > 30 && Number.isFinite(body.v), `${CARS[i].name} accelerates`);
  const fast = body.v;
  drive(i, 0, 3, { brake: 1 }, body, s);
  assert.ok(body.v < fast * .5, `${CARS[i].name} brakes`);
  const straight = drive(i, 0, 5, { gas: 1 }).body;
  assert.ok(Math.abs(straight.heading) < .01, `${CARS[i].name} drives straight without steering`);
}
for (const [name, path, metres] of [['northbound', NORTHBOUND, 17556], ['southbound', SOUTHBOUND, 17129]]) {
  const length = path.slice(1).reduce((a, p, i) => a + Math.hypot(p[0] - path[i][0], p[1] - path[i][1]), 0);
  assert.ok(Math.abs(length - metres) < 60, `${name} is true length (${Math.round(length)} m)`);
}
console.log('unit tests passed');
