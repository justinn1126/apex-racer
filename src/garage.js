// The car list, body shapes' names and how tuning parts change the Original handling. No imports.
// top is in metres per second (x 2.237 for mph); voice picks the engine sound.
export const CARS = [
  { name: 'Falcon', body: 'coupe', top: 76, accel: 24, grip: 1, voice: 0 },
  { name: 'Viper', body: 'super', top: 84, accel: 28, grip: .96, voice: 1 },
  { name: 'Phantom', body: 'hyper', top: 93, accel: 33, grip: 1.05, voice: 2 },
  { name: 'Brute V8', body: 'muscle', top: 88, accel: 36, grip: .92, voice: 2 },
  { name: 'Pixie RS', body: 'hatch', top: 70, accel: 27, grip: 1.12, voice: 1 },
  { name: 'Regent GT', body: 'sedan', top: 86, accel: 29, grip: 1.02, voice: 0 },
  { name: 'Dune Hauler', body: 'truck', top: 74, accel: 30, grip: .9, voice: 2 },
  { name: 'Spyder', body: 'roadster', top: 89, accel: 32, grip: 1.08, voice: 0 },
  { name: 'Apex F1', body: 'formula', top: 108, accel: 42, grip: 1.3, voice: 1 },
  { name: 'Valkyr X', body: 'hyper', top: 122, accel: 48, grip: 1.18, voice: 2 }
];
// Every stock choice is exactly 1, so an untuned car keeps its standard handling.
export const TUNE = {
  engine: { Stock: { accel: 1, top: 1 }, 'Stage 1': { accel: 1.15, top: 1.05 }, 'Stage 2': { accel: 1.3, top: 1.1 }, 'Stage 3': { accel: 1.5, top: 1.17 }, Race: { accel: 1.75, top: 1.25 } },
  boost: { None: { accel: 1, top: 1 }, Turbo: { accel: 1.18, top: 1.05 }, 'Twin Turbo': { accel: 1.35, top: 1.1 } },
  gearing: { Stock: { accel: 1, top: 1 }, Short: { accel: 1.15, top: .9 }, Long: { accel: .9, top: 1.1 } },
  weight: { Stock: { accel: 1, grip: 1 }, Light: { accel: 1.08, grip: 1.04 }, Stripped: { accel: 1.16, grip: 1.08 } },
  tyres: { Street: { grip: .95, wetLoss: .17 }, Sport: { grip: 1, wetLoss: .2 }, Slick: { grip: 1.12, wetLoss: .42 }, Rain: { grip: .95, wetLoss: .07 } },
  suspension: { Soft: { grip: .98 }, Stock: { grip: 1 }, Stiff: { grip: 1.04 } },
  brakes: { Stock: { brake: 1 }, Race: { brake: 1.3 }, Carbon: { brake: 1.6 } },
  aero: { Low: { top: 1.05, grip: .95 }, Medium: {}, High: { top: .95, grip: 1.08 } },
  nitro: { Stock: { drain: 1, power: 1 }, Large: { drain: .65, power: 1 }, Race: { drain: .65, power: 1.5 } }
};
// share: how much of the upgrade to apply (rivals get part of yours).
export function tune(car, setup, share = 1) {
  const out = { ...car, brake: 1, drain: 1, power: 1, wetLoss: .2 };
  for (const [part, options] of Object.entries(TUNE)) {
    const o = options[setup[part]]; if (!o) continue;
    for (const k of ['top', 'accel', 'grip']) if (o[k]) out[k] *= 1 + (o[k] - 1) * share;
    for (const k of ['brake', 'drain', 'power', 'wetLoss']) if (o[k] !== undefined) out[k] = o[k];
  }
  return out;
}
