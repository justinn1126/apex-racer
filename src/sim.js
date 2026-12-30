// Driving simulation: engine, gearbox, four-wheel load transfer, tyre forces and driver aids.
// No imports, so it can be tested on its own.
const G = 9.81, R = .33, clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const DRIVETRAINS = [
  { drive: 'RWD', aspiration: 'Natural', mass: 1280, torque: 520, redline: 7800, cyl: 6, gears: [3.3, 2.15, 1.6, 1.25, 1.02, .84, 0.7], final: 3.8, a: 1.3, b: 1.35, h: 0.47, cda: 0.64 },
  { drive: 'AWD', aspiration: 'Turbo', mass: 1470, torque: 680, redline: 7200, cyl: 4, gears: [3.3, 2.15, 1.6, 1.25, 1.02, .84, 0.68], final: 3.5, a: 1.22, b: 1.43, h: 0.5, cda: 0.66 },
  { drive: 'RWD', aspiration: 'Supercharged', mass: 1380, torque: 820, redline: 8200, cyl: 8, gears: [3.3, 2.15, 1.6, 1.25, 1.02, .84, 0.68], final: 3.5, a: 1.4, b: 1.25, h: 0.45, cda: 0.66 },
  { drive: 'RWD', aspiration: 'Supercharged', mass: 1650, torque: 950, redline: 7000, cyl: 8, gears: [3.3, 2.15, 1.6, 1.25, 1.02, .84, 0.66], final: 3.3, a: 1.3, b: 1.45, h: 0.5, cda: 0.78 },
  { drive: 'AWD', aspiration: 'Turbo', mass: 1150, torque: 480, redline: 7400, cyl: 4, gears: [3.3, 2.15, 1.6, 1.25, 1.02, .84, 0.74], final: 3.9, a: 1.15, b: 1.35, h: 0.5, cda: 0.66 },
  { drive: 'AWD', aspiration: 'Natural', mass: 1700, torque: 760, redline: 7600, cyl: 6, gears: [3.3, 2.15, 1.6, 1.25, 1.02, .84, 0.68], final: 3.6, a: 1.4, b: 1.45, h: 0.5, cda: 0.66 },
  { drive: 'AWD', aspiration: 'Supercharged', mass: 2100, torque: 980, redline: 6200, cyl: 8, gears: [3.3, 2.15, 1.6, 1.25, 1.02, .84, 0.7], final: 3.4, a: 1.5, b: 1.6, h: 0.7, cda: 0.95 },
  { drive: 'RWD', aspiration: 'Natural', mass: 1150, torque: 520, redline: 8800, cyl: 6, gears: [3.3, 2.15, 1.6, 1.25, 1.02, .84, 0.68], final: 3.9, a: 1.25, b: 1.25, h: 0.42, cda: 0.66 },
  { drive: 'RWD', aspiration: 'Turbo', mass: 800, torque: 620, redline: 11500, cyl: 4, gears: [3.3, 2.15, 1.6, 1.25, 1.02, .84, 0.72], final: 4.6, a: 1.6, b: 1.3, h: 0.3, cda: 0.9 },
  { drive: 'AWD', aspiration: 'Turbo', mass: 1300, torque: 1400, redline: 8800, cyl: 8, gears: [3.3, 2.15, 1.6, 1.25, 1.02, .84, 0.66], final: 3.1, a: 1.4, b: 1.3, h: 0.4, cda: 0.62 }
];
export const PARTS = {
  engine: { Stock: 1, 'Stage 1': 1.15, 'Stage 2': 1.3, 'Stage 3': 1.5, Race: 1.75 },
  boost: { None: 1, Turbo: 1.18, 'Twin Turbo': 1.35 },
  gearing: { Stock: 1, Short: 1.12, Long: .88 },
  weight: { Stock: 1, Light: .93, Stripped: .86 },
  tyres: { Street: { dry: 1.05, wet: .8 }, Sport: { dry: 1.3, wet: .68 }, Slick: { dry: 1.5, wet: .45 }, Rain: { dry: 1.0, wet: .95 } },
  suspension: { Soft: { roll: 1.5, grip: .99, ride: .07 }, Stock: { roll: 1, grip: 1, ride: 0 }, Stiff: { roll: .65, grip: 1.02, ride: -.07 } },
  brakes: { Stock: 1, Race: 1.3, Carbon: 1.6 },
  aero: { Low: { down: .5, drag: .92 }, Medium: { down: 1.1, drag: 1 }, High: { down: 2, drag: 1.14 } },
  nitro: { Stock: 1, Large: 1, Race: 1.5 }
};
export const createState = () => ({ r: 0, gear: 1, rpm: 900, boost: 0, shift: 0, ax: 0, ay: 0, tyre: 55, water: 70, fuel: 1, slip: 0, lock: false, spin: false, esc: false, blowoff: false, shifted: false });

// c: { steer -1..1 (right +), gas, brake, handbrake, up, down, nitro }. car: { v, lat, heading } is updated in place.
export function simulate(dt, car, s, spec, setup, env, c, aids) {
  s.blowoff = s.shifted = false;
  const tyres = PARTS.tyres[setup.tyres], susp = PARTS.suspension[setup.suspension], aero = PARTS.aero[setup.aero];
  const L = spec.a + spec.b, m = spec.mass * (PARTS.weight[setup.weight] || 1), Iz = m * spec.a * spec.b * 1.1;
  const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
  // Gear selection.
  const final = spec.final * (PARTS.gearing[setup.gearing] || 1);
  const ratio = () => (s.gear < 0 ? -3.2 : spec.gears[s.gear - 1]) * final;
  const change = g => { s.gear = g; s.shift = .18; s.shifted = true; };
  if (aids.automatic) {
    if (s.gear > 0 && c.brake > .1 && car.v < .5 && !c.gas) change(-1);
    else if (s.gear < 0 && c.gas > .1 && car.v > -.5) change(1);
    else if (s.gear > 0 && s.shift <= 0) {
      if (s.rpm > spec.redline * .95 && s.gear < spec.gears.length && !s.spin) change(s.gear + 1);
      else if (s.gear > 1 && Math.abs(car.v) / R * spec.gears[s.gear - 2] * final * 9.55 < spec.redline * (c.gas > .5 ? .72 : .55)) change(s.gear - 1);
    }
  } else {
    if (c.up && s.gear < spec.gears.length) change(s.gear < 0 ? 1 : s.gear + 1);
    if (c.down) { if (s.gear > 1) change(s.gear - 1); else if (car.v < 1) change(-1); }
  }
  let gas = c.gas, brake = c.brake;
  if (aids.automatic && s.gear < 0) { gas = c.brake; brake = c.gas; }
  // Turbo takes time to spool; a supercharger follows the revs at once.
  const want = gas * clamp((s.rpm - 2200) / 2600, 0, 1);
  if (spec.aspiration === 'Turbo') { if (s.boost > .5 && gas < .1) { s.blowoff = true; s.boost = 0; } s.boost += (want - s.boost) * Math.min(1, dt * (want > s.boost ? 1.5 : 6)); }
  else s.boost = spec.aspiration === 'Supercharged' ? gas * s.rpm / spec.redline : 0;
  for (let i = 0; i < n; i++) {
    s.shift -= h;
    const vx = car.v, vy = car.lat, speed = Math.abs(vx);
    // Engine
    const wheelRpm = speed / R * Math.abs(ratio()) * 9.55;
    s.rpm = clamp(Math.max(wheelRpm, gas && speed < 8 ? 900 + gas * 3200 : 900), 900, spec.redline);
    const x = s.rpm / spec.redline;
    let curve = spec.aspiration === 'Turbo' ? .62 + .5 * s.boost : spec.aspiration === 'Supercharged' ? .82 + .18 * x : .68 + 1.25 * x - 1.05 * x * x + .05;
    const limiter = wheelRpm >= spec.redline ? 0 : 1;
    const wear = s.water > 118 ? .85 : 1;
    let engine = spec.torque * curve * PARTS.engine[setup.engine] * (PARTS.boost[setup.boost] || 1) * gas * limiter * wear;
    let fx = s.shift > 0 ? 0 : (engine - (1 - gas) * 70 * x) * ratio() * .88 / R;
    if (speed < .5 && !gas) fx = 0;
    if (c.nitro) fx += 5200 * (PARTS.nitro[setup.nitro] || 1);
    // Loads: static split, longitudinal transfer and downforce.
    const down = aero.down * vx * vx;
    const transfer = m * s.ax * spec.h / L;
    const front = Math.max(500, (m * G + down) * spec.b / L - transfer), rear = Math.max(500, (m * G + down) * spec.a / L + transfer);
    // Grip: tyre compound, water, temperature, and load moved side to side.
    const temp = 1 - Math.min(.18, Math.abs(s.tyre - 90) / 250);
    const lateral = 1 - Math.min(.12, Math.abs(s.ay) * spec.h / 1.6 / G * .18 * susp.roll);
    const mu = (tyres.dry + (tyres.wet - tyres.dry) * env.wet) * temp * lateral * susp.grip * (env.grass ? .55 : 1) * (1 - (env.snow || 0) * .55);
    // Drive and brake force at each axle, with traction control and ABS.
    const share = spec.drive === 'AWD' ? .42 : 0;
    let driveF = fx * share, driveR = fx * (1 - share);
    const brakeForce = brake * m * G * 1.25 * PARTS.brakes[setup.brakes] * Math.sign(vx) * (speed > .3 ? 1 : 0);
    let bf = brakeForce * .62, br = brakeForce * .38 + (c.handbrake && speed > 1 ? mu * rear * .9 * Math.sign(vx) : 0);
    s.spin = s.lock = false;
    const axle = (drv, brk, load) => {
      const max = mu * load;
      if (Math.abs(drv) > max) { s.spin = true; drv = Math.sign(drv) * max * (aids.tc ? .96 : .82); if (!aids.tc) return { f: drv - brk, side: .55 }; }
      if (Math.abs(brk) > max) { s.lock = true; if (aids.abs) brk = Math.sign(brk) * max * .97; else return { f: drv - Math.sign(brk) * max * .78, side: .35 }; }
      const f = drv - brk, used = Math.min(.96, Math.abs(f) / max);
      return { f, side: Math.sqrt(1 - used * used * .8) }; // friction circle
    };
    const F = axle(driveF, bf, front), Rr = axle(driveR, br, rear);
    if (c.handbrake) Rr.side *= .35;
    // Steering lock reduces with speed; positive angle turns left.
    let delta = -c.steer * .56 / (1 + speed / 24);
    if (aids.stability && speed > 6 && !c.handbrake) delta += clamp(Math.atan2(vy, speed) * .7, -.2, .2);
    const dir = vx < 0 ? -1 : 1;
    const af = delta * dir - Math.atan2(vy + spec.a * s.r, Math.max(speed, 3)), ar = -Math.atan2(vy - spec.b * s.r, Math.max(speed, 3));
    const curveF = alpha => Math.sin(1.35 * Math.atan(11 * alpha));
    const yf = mu * front * F.side * curveF(af), yr = mu * rear * 1.04 * Rr.side * curveF(ar);
    const drag = .5 * 1.2 * spec.cda * aero.drag * vx * speed + (env.grass ? 2600 : 180) * clamp(vx, -1, 1) + m * G * env.slope;
    const ax = (F.f + Rr.f - yf * Math.sin(delta) - drag) / m;
    const ay = (yf * Math.cos(delta) + yr) / m;
    car.v += (ax + s.r * vy) * h;
    car.lat += (ay - s.r * vx) * h;
    s.r += (spec.a * yf * Math.cos(delta) - spec.b * yr) / Iz * h;
    s.esc = false;
    if (aids.stability && speed > 8 && !c.handbrake) {
      const ideal = clamp(vx * Math.tan(delta) / L, -mu * G / speed, mu * G / speed), err = s.r - ideal;
      if (Math.abs(err) > .12) { s.r -= err * h * 4; s.esc = Math.abs(err) > .2; }
    }
    if (speed < 4) { const k = 1 - speed / 4; s.r += (car.v * Math.tan(delta) / L - s.r) * Math.min(1, k * h * 30); car.lat *= 1 - Math.min(1, k * h * 30); }
    if (brake && !gas && Math.abs(car.v) < .6) car.v = 0;
    car.heading += s.r * h;
    s.ax += (ax - s.ax) * Math.min(1, h * 9); s.ay += (ay - s.ay) * Math.min(1, h * 9);
    s.slip = speed > 6 ? Math.max(Math.abs(af), Math.abs(ar)) + (s.lock && !aids.abs ? .3 : 0) + (s.spin && !aids.tc ? .25 : 0) : s.spin ? .2 : 0;
  }
  s.tyre = clamp(s.tyre + (Math.min(1, s.slip * 3) * 7 + Math.abs(s.ay) * .35 + Math.abs(car.v) * .03 - (s.tyre - 40) * .1 * (1 + env.wet)) * dt, 20, 140);
  s.water = clamp(s.water + (gas * s.rpm / spec.redline * 2.6 - (s.water - 75) * .03 - Math.abs(car.v) * .008) * dt, 60, 130);
  s.fuel = Math.max(0, s.fuel - gas * s.rpm / spec.redline * dt / 900);
}
