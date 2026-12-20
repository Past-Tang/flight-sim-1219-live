// Simulation constants, aerodynamic envelope, weapons, and runway geometry.

export const SIM_STEP = 1 / 60;
export const GRAVITY = 9.81;
export const SEA_LEVEL = 0;

export const WORLD = {
  size: 16000,
  halfSize: 8000,
  terrainRes: 192,
  sunDir: [-0.62, 0.29, -0.73],
};

export const RUNWAY = {
  centerX: 1650,
  centerZ: 2800,
  elevation: 28,
  headingRad: Math.PI * 0.5, // Runway 09 points East (+X)
  length: 1650,
  width: 68,
  touchdownX: 1080, // Threshold 09 is at x = 825, touchdown zone around 1080
  glideSlopeDeg: 3.2,
  label: '09',
};

export const AIRCRAFT = {
  name: 'VEX-7 KESTREL',
  mass: 11200,
  wingArea: 32.5,
  dryThrust: 88000,
  afterburnerThrust: 146000,
  maxSpeed: 420, // m/s (~816 kt)
  stallSpeedClean: 62, // m/s (~120 kt)
  stallSpeedFlaps: 46, // m/s (~89 kt)
  maxAoA: 0.31, // ~17.8 deg before lift drop
  baseCd: 0.019,
  inducedK: 0.058,
  airbrakeCd: 0.055,
  gearCd: 0.022,
  flapCd: 0.021,
  flapClBonus: 0.42,
  pitchRate: 1.55,
  rollRate: 2.85,
  yawRate: 0.92,
  fuelMax: 100,
  hullMax: 100,
  cannonAmmo: 320,
  missilesMax: 6,
  flaresMax: 18,
  burnDryPerSec: 0.34,
  burnAbPerSec: 1.05,
};

export const WEAPONS = {
  cannonSpeed: 880,
  cannonRate: 0.085,
  cannonRange: 1400,
  cannonDamage: 14,
  missileSpeed: 440,
  missileTurnRate: 2.45,
  missileLife: 7.5,
  missileLockRange: 2600,
  missileLockConeCos: 0.90,
  missileLockTime: 1.05,
  flareCooldown: 0.55,
  flareLife: 3.6,
};

export const PHASES = {
  TITLE: 'TITLE',
  SLALOM: 'SLALOM',
  INTERCEPT: 'INTERCEPT',
  LANDING: 'LANDING',
  VICTORY: 'VICTORY',
  CRASH: 'CRASH',
};

export const AIRCRAFT_FLEET = [
  {
    id: 'kestrel',
    name: 'VEX-7 KESTREL',
    role: 'Twin-Tail Interceptor',
    mass: 11200, wingArea: 32.5, dryThrust: 88000, afterburnerThrust: 146000,
    maxSpeed: 420, stallClean: 62, stallFlaps: 46,
    pitchRate: 1.55, rollRate: 2.85, burnDry: 0.34, burnAb: 1.05,
    missiles: 6, ammo: 320, flares: 18,
  },
  {
    id: 'halcyon',
    name: 'A-12 HALCYON',
    role: 'Seaplane Courier',
    mass: 9800, wingArea: 44.0, dryThrust: 76000, afterburnerThrust: 108000,
    maxSpeed: 295, stallClean: 46, stallFlaps: 34,
    pitchRate: 1.25, rollRate: 2.1, burnDry: 0.20, burnAb: 0.62,
    missiles: 2, ammo: 180, flares: 16,
  },
  {
    id: 'peregrine',
    name: 'XF-29 PEREGRINE',
    role: 'Aerobatic Delta',
    mass: 8900, wingArea: 28.0, dryThrust: 96000, afterburnerThrust: 168000,
    maxSpeed: 465, stallClean: 68, stallFlaps: 51,
    pitchRate: 1.95, rollRate: 3.45, burnDry: 0.44, burnAb: 1.32,
    missiles: 4, ammo: 260, flares: 20,
  },
];

export const WEATHER_PRESETS = {
  solstice: {
    id: 'solstice', label: 'SOLSTICE', crosswindX: 0, crosswindZ: 2.2, thermalUp: 0.6,
    sunDir: [-0.62, 0.29, -0.73],
    zenith: [0.07, 0.23, 0.50], midSky: [0.24, 0.52, 0.80], horizon: [0.97, 0.66, 0.42],
    fog: [0.78, 0.63, 0.49], fogDensity: 0.000135, sunCol: [1.22, 0.94, 0.68],
    cloudTint: [1.0, 0.95, 0.90], waterDeep: [0.02, 0.19, 0.35], rain: 0,
  },
  squall: {
    id: 'squall', label: 'SQUALL', crosswindX: -4.5, crosswindZ: 14.0, thermalUp: -1.1,
    sunDir: [-0.45, 0.22, -0.86],
    zenith: [0.05, 0.10, 0.18], midSky: [0.14, 0.22, 0.34], horizon: [0.38, 0.46, 0.56],
    fog: [0.30, 0.36, 0.44], fogDensity: 0.000175, sunCol: [0.72, 0.80, 0.92],
    cloudTint: [0.56, 0.62, 0.72], waterDeep: [0.02, 0.09, 0.16], rain: 1,
  },
  dawn: {
    id: 'dawn', label: 'DAWN', crosswindX: 1.8, crosswindZ: -3.2, thermalUp: 1.8,
    sunDir: [0.68, 0.19, -0.71],
    zenith: [0.11, 0.16, 0.42], midSky: [0.46, 0.38, 0.62], horizon: [1.0, 0.64, 0.52],
    fog: [0.80, 0.59, 0.54], fogDensity: 0.000145, sunCol: [1.18, 0.82, 0.68],
    cloudTint: [1.0, 0.86, 0.82], waterDeep: [0.04, 0.15, 0.28], rain: 0,
  },
};

export const CAMERAS = ['CHASE', 'COCKPIT', 'WIDE'];
