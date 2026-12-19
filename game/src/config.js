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

export const CAMERAS = ['CHASE', 'COCKPIT', 'WIDE'];
