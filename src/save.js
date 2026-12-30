// Settings, unlocks, championship medals and best laps, kept in the browser.
const DEF = { volume: 70, music: 50, quality: 'High', laps: 3, difficulty: 'Normal', car: 0, color: 0, points: 0, physics: 'Original', damage: true, weather: 'Track', gearbox: 'Automatic', tc: true, abs: true, stability: true, setup: { tyres: 'Sport', suspension: 'Stock', brakes: 'Stock', engine: 'Stock', aero: 'Medium' }, best: {}, ghost: {} };
let stored = {}; try { stored = JSON.parse(localStorage.getItem('apex-save')) || {}; } catch {}
export const save = { ...DEF, ...stored };
save.setup = { ...DEF.setup, ...stored.setup };
export const persist = () => { try { localStorage.setItem('apex-save', JSON.stringify(save)); } catch {} };
export const CARS = [
  { name: 'Falcon', top: 66, accel: 19, grip: 1, unlock: 0 },
  { name: 'Viper', top: 73, accel: 21, grip: .94, unlock: 25 },
  { name: 'Phantom', top: 79, accel: 25, grip: 1.05, unlock: 60 }
];
export const COLORS = [['Red', 0xd31f26], ['Blue', 0x1557d6], ['Yellow', 0xf2b705], ['Green', 0x17803c], ['White', 0xe8e8ec], ['Black', 0x15161a]];
