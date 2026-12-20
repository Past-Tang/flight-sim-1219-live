// Shared deterministic terrain heightfield, runway plateau, canyon rings,
// coastal radar sites, airbase structures, and cloud clusters.

import { RUNWAY, SEA_LEVEL } from './config.js';
import { clamp, createRng, fbm2, lerp, ridged2, smoothstep } from './math.js';

export function canyonCenterX(z) {
  return Math.sin(z * 0.00072) * 760 + Math.cos(z * 0.00031) * 320;
}

export function isPointOnRunway(x, z, margin = 0) {
  const halfLen = RUNWAY.length * 0.5 + margin;
  const halfWid = RUNWAY.width * 0.5 + margin;
  return Math.abs(x - RUNWAY.centerX) <= halfLen && Math.abs(z - RUNWAY.centerZ) <= halfWid;
}

export function terrainHeightAt(x, z) {
  // Distant border drop into open ocean
  const distFromCenter = Math.hypot(x, z * 0.9);
  const archipelagoMask = 1 - smoothstep(4200, 6800, distFromCenter);

  // Base rolling islands & dramatic alpine ridges
  const baseNoise = fbm2(x * 0.00028 + 11.3, z * 0.00028 - 4.7, 5, 19);
  const ridge = ridged2(x * 0.00046 - 2.1, z * 0.00046 + 7.9, 4, 43);
  const detail = fbm2(x * 0.0022, z * 0.0022, 3, 97);

  let h = -36 + baseNoise * 165 + ridge * ridge * 640 * (0.35 + baseNoise * 0.9) + (detail - 0.5) * 34;

  // Carve dramatic sunlit canyon channel winding north-south through the center
  const cx = canyonCenterX(z);
  const distToCanyon = Math.abs(x - cx);
  const canyonActive = 1 - smoothstep(2300, 3900, Math.abs(z + 400));
  if (canyonActive > 0.01) {
    const channelFloor = -18 + (detail - 0.5) * 4;
    const wallT = smoothstep(130, 560, distToCanyon);
    // Raise terraced cliffs framing the canyon so canyon runs look iconic
    const cliffRim = Math.exp(-Math.pow((distToCanyon - 640) / 340, 2)) * 280 * canyonActive;
    h = lerp(lerp(h, channelFloor, (1 - wallT) * canyonActive), h + cliffRim, wallT);
  }

  // Secondary western bay for visual depth
  const bayDist = Math.hypot((x + 1950) * 0.85, z - 850);
  const bayMask = 1 - smoothstep(550, 1450, bayDist);
  h = lerp(h, -28, bayMask * 0.9);

  h *= archipelagoMask;
  if (archipelagoMask < 0.99) {
    h = lerp(-35, h, archipelagoMask);
  }

  // Dramatic iconic peak north-west of the canyon for landmark framing
  const peakDist = Math.hypot(x + 1350, z + 2600);
  h += Math.exp(-(peakDist * peakDist) / (1150 * 1150)) * 490;

  // Eastern alpine ridge behind the airbase
  const eastPeakDist = Math.hypot(x - 3100, z + 1500);
  h += Math.exp(-(eastPeakDist * eastPeakDist) / (1300 * 1300)) * 420;

  // Flatten coastal plateau for Runway 09/27 and airbase apron
  const dxR = Math.abs(x - RUNWAY.centerX);
  const dzR = Math.abs(z - RUNWAY.centerZ);
  const plateauBox = Math.max(dxR / (RUNWAY.length * 0.5 + 340), dzR / (RUNWAY.width * 0.5 + 280));
  if (plateauBox < 1.85) {
    const flatBlend = 1 - smoothstep(1.0, 1.85, plateauBox);
    h = lerp(h, RUNWAY.elevation - 0.15, flatBlend);
  }

  // Clear approach corridor west of Threshold 09 so PAPI & strobes sit unobstructed
  if (x > -950 && x < RUNWAY.centerX - RUNWAY.length * 0.5 + 40) {
    const corrZ = Math.abs(z - RUNWAY.centerZ);
    if (corrZ < 380) {
      const xBlend = smoothstep(-950, -350, x);
      const zBlend = 1 - smoothstep(150, 380, corrZ);
      const targetH = lerp(SEA_LEVEL + 6, RUNWAY.elevation - 1.5, smoothstep(-600, 825, x));
      h = lerp(h, Math.min(h, targetH), xBlend * zBlend);
    }
  }

  return h;
}

export function terrainNormalAt(x, z, eps = 18) {
  const hL = terrainHeightAt(x - eps, z);
  const hR = terrainHeightAt(x + eps, z);
  const hD = terrainHeightAt(x, z - eps);
  const hU = terrainHeightAt(x, z + eps);
  const nx = hL - hR;
  const ny = 2 * eps;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return [nx / len, ny / len, nz / len];
}

export function createWorld(seed = 1) {
  const rng = createRng(seed * 9176 + 1337);

  // 7 dramatic slalom rings threading right through the sunlit canyon
  const ringZ = [1050, 420, -180, -760, -1380, -1980, -2560];
  const rings = ringZ.map((z, idx) => {
    const x = canyonCenterX(z) + Math.sin(idx * 1.15) * 42;
    const floor = Math.max(SEA_LEVEL, terrainHeightAt(x, z));
    const y = floor + 98 + (idx % 2 === 0 ? 18 : 42);
    const nextZ = ringZ[Math.min(idx + 1, ringZ.length - 1)] - (idx === ringZ.length - 1 ? 450 : 0);
    const nextX = canyonCenterX(nextZ);
    const heading = Math.atan2(nextX - x, -(nextZ - z));
    return {
      id: idx + 1,
      pos: [x, y, z],
      radius: 42,
      heading,
      cleared: false,
    };
  });

  // 3 coastal radar stations on elevated island ridges
  const radarSpecs = [
    { x: 1180, z: -1150, label: 'RADAR ALPHA' },
    { x: -1150, z: -1450, label: 'RADAR BRAVO' },
    { x: 2450, z: -2150, label: 'RADAR CHARLIE' },
  ];
  const radars = radarSpecs.map((spec, idx) => {
    const y = Math.max(SEA_LEVEL + 18, terrainHeightAt(spec.x, spec.z));
    return {
      id: idx + 1,
      label: spec.label,
      pos: [spec.x, y, spec.z],
      hp: 60,
      maxHp: 60,
      alive: true,
      spin: rng() * Math.PI * 2,
    };
  });

  // Airbase hangars & control tower alongside Runway 09
  const baseZ = RUNWAY.centerZ - 140;
  const structures = [
    { kind: 'tower', pos: [RUNWAY.centerX + 220, RUNWAY.elevation, baseZ - 26], scale: [18, 42, 18] },
    { kind: 'hangar', pos: [RUNWAY.centerX - 180, RUNWAY.elevation, baseZ - 10], scale: [56, 18, 36] },
    { kind: 'hangar', pos: [RUNWAY.centerX - 60, RUNWAY.elevation, baseZ - 10], scale: [56, 18, 36] },
    { kind: 'hangar', pos: [RUNWAY.centerX + 60, RUNWAY.elevation, baseZ - 10], scale: [46, 16, 32] },
    { kind: 'beacon', pos: [RUNWAY.centerX + 340, RUNWAY.elevation, baseZ - 40], scale: [8, 22, 8] },
  ];

  // Layered sunlit volumetric-style cloud clusters floating across the archipelago
  const clouds = [];
  for (let i = 0; i < 42; i += 1) {
    const angle = rng() * Math.PI * 2;
    const rad = 750 + rng() * 4600;
    const cx = Math.cos(angle) * rad;
    const cz = Math.sin(angle) * rad - 450;
    const cy = 620 + rng() * 480;
    const sx = 210 + rng() * 260;
    const sy = 96 + rng() * 90;
    const sz = 190 + rng() * 220;
    clouds.push({ pos: [cx, cy, cz], scale: [sx, sy, sz], rot: rng() * Math.PI * 2 });
  }

  // Runway edge lights, threshold lights, approach strobe lane, and 4-light PAPI
  const lights = [];
  const startX = RUNWAY.centerX - RUNWAY.length * 0.5;
  const endX = RUNWAY.centerX + RUNWAY.length * 0.5;
  for (let x = startX; x <= endX; x += 82) {
    lights.push({ pos: [x, RUNWAY.elevation + 1.2, RUNWAY.centerZ - RUNWAY.width * 0.5 - 3], color: [1.0, 0.95, 0.72], size: 2.8 });
    lights.push({ pos: [x, RUNWAY.elevation + 1.2, RUNWAY.centerZ + RUNWAY.width * 0.5 + 3], color: [1.0, 0.95, 0.72], size: 2.8 });
  }
  // Green threshold lights (09 end) & red end lights (27 end)
  for (let dz = -RUNWAY.width * 0.48; dz <= RUNWAY.width * 0.48; dz += 10) {
    lights.push({ pos: [startX - 2, RUNWAY.elevation + 1.4, RUNWAY.centerZ + dz], color: [0.25, 1.0, 0.45], size: 3.1 });
    lights.push({ pos: [endX + 2, RUNWAY.elevation + 1.4, RUNWAY.centerZ + dz], color: [1.0, 0.25, 0.22], size: 3.1 });
  }
  // Approach centerline strobes leading into Threshold 09 from the West (-X)
  for (let i = 1; i <= 10; i += 1) {
    const ax = startX - i * 85;
    const ay = Math.max(SEA_LEVEL + 4, terrainHeightAt(ax, RUNWAY.centerZ) + 2.2);
    lights.push({ pos: [ax, ay, RUNWAY.centerZ], color: [0.95, 0.98, 1.0], size: 3.8, strobe: i });
    if (i <= 5) {
      lights.push({ pos: [ax, ay, RUNWAY.centerZ - 14], color: [1.0, 0.85, 0.45], size: 2.4 });
      lights.push({ pos: [ax, ay, RUNWAY.centerZ + 14], color: [1.0, 0.85, 0.45], size: 2.4 });
    }
  }
  // 4-light PAPI bar on the left side of Runway 09 touchdown zone
  const papi = [];
  for (let i = 0; i < 4; i += 1) {
    papi.push({
      pos: [RUNWAY.touchdownX, RUNWAY.elevation + 1.8, RUNWAY.centerZ - RUNWAY.width * 0.5 - 18 - i * 11],
      angleThresholdDeg: 2.5 + i * 0.45,
    });
  }

  // Parachute supply drops drifting over the canyon for mid-sortie fuel/ammo recovery
  const supplyDrops = [
    { id: 1, pos: [canyonCenterX(920) + 125, 225, 920], collected: false, phase: 0.4 },
    { id: 2, pos: [canyonCenterX(-520) - 110, 295, -520], collected: false, phase: 1.9 },
    { id: 3, pos: [canyonCenterX(-1820) + 95, 315, -1820], collected: false, phase: 3.1 },
  ];

  return { seed, rings, radars, structures, clouds, lights, papi, supplyDrops };
}
