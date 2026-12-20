// Mission progression controller and deterministic ?shot= staging.
// Every shot stages real simulation state and advances physics/combat for real frames.

import { PHASES, RUNWAY, SIM_STEP } from './config.js';
import { createAircraftState, stepAerodynamics } from './aerodynamics.js';
import { deployFlare, firePlayerCannon, spawnEnemyWave, spawnExplosion, stepCombat } from './combat.js';
import { headingDegFromForward, qFromEulerYXZ, v3Dist } from './math.js';
import { canyonCenterX } from './world.js';

export function computePapiColors(ac) {
  const distX = RUNWAY.touchdownX - ac.pos[0];
  if (distX <= 10) return ['RED', 'RED', 'RED', 'RED'];
  const altDiff = ac.pos[1] - RUNWAY.elevation;
  const glideAngleDeg = (Math.atan2(Math.max(0, altDiff), distX) * 180) / Math.PI;
  return [
    glideAngleDeg >= 2.5 ? 'WHITE' : 'RED',
    glideAngleDeg >= 2.95 ? 'WHITE' : 'RED',
    glideAngleDeg >= 3.45 ? 'WHITE' : 'RED',
    glideAngleDeg >= 3.9 ? 'WHITE' : 'RED',
  ];
}

export function describeMission(phase, world, combat, ac) {
  if (phase === PHASES.TITLE) return 'READY ON STATION · PRESS ENTER TO LAUNCH';
  if (phase === PHASES.SLALOM) {
    const done = world.rings.filter((r) => r.cleared).length;
    return `SLALOM RINGS ${done}/${world.rings.length} · THREAD THE CANYON`;
  }
  if (phase === PHASES.INTERCEPT) {
    const enemiesLeft = combat.enemies.filter((e) => e.alive).length;
    const radarsLeft = world.radars.filter((r) => r.alive).length;
    return `INTERCEPT · BANDITS ${enemiesLeft} · RADARS ${radarsLeft}`;
  }
  if (phase === PHASES.LANDING) {
    const dist = Math.max(0, Math.round(RUNWAY.touchdownX - ac.pos[0]));
    return `FINAL RWY 09 · ${dist}M · GEAR + FLAPS`;
  }
  if (phase === PHASES.VICTORY) {
    return ac.landingGrade ? `${ac.landingGrade.label} · ${ac.landingGrade.sinkRate} M/S` : 'SORTIE COMPLETE';
  }
  return ac.crashReason || 'AIRCRAFT LOST';
}

export function checkRingPassages(world, ac, onRing) {
  for (const ring of world.rings) {
    if (ring.cleared) continue;
    if (v3Dist(ac.pos, ring.pos) < ring.radius + 12) {
      ring.cleared = true;
      onRing?.(ring);
    }
  }
}

export function checkSupplyDrops(world, ac, onDrop) {
  if (!world.supplyDrops) return;
  for (const sd of world.supplyDrops) {
    if (sd.collected) continue;
    if (v3Dist(ac.pos, sd.pos) < 52) {
      sd.collected = true;
      ac.fuel = Math.min(100, ac.fuel + 28);
      ac.ammo = Math.min(360, ac.ammo + 80);
      ac.missiles = Math.min(6, ac.missiles + 2);
      onDrop?.(sd);
    }
  }
}

export function stageDeterministicShot(shotName, ctx) {
  const { world, combat } = ctx;
  combat.enemies.length = 0;
  combat.projectiles.length = 0;
  combat.missiles.length = 0;
  combat.flares.length = 0;
  combat.particles.length = 0;
  combat.trails.length = 0;

  if (shotName === 'dogfight') {
    const ac = createAircraftState([60, 470, -520], 0.06, 0.06, -0.22, 232);
    ac.afterburner = true;
    ac.throttle = 0.96;
    spawnEnemyWave(combat, ac.pos, 3);
    combat.enemies[0].pos = [26, 502, -740];
    combat.enemies[0].yaw = 0.34;
    combat.enemies[0].roll = 0.58;
    combat.enemies[0].hp = 68;
    combat.enemies[0].quat = qFromEulerYXZ(0.34, 0.08, 0.58);
    combat.enemies[1].pos = [215, 550, -960];
    combat.enemies[1].roll = -0.45;
    combat.enemies[1].quat = qFromEulerYXZ(-0.28, 0.12, -0.45);
    combat.lockTargetId = `enemy:${combat.enemies[0].id}`;
    combat.lockProgress = 1.0;

    // Live missile in flight with smoke ribbon + tracers + flare decoys
    combat.missiles.push({
      pos: [44, 488, -622],
      vel: [-12, 26, -340],
      fromPlayer: true,
      targetKind: 'enemy',
      targetId: combat.enemies[0].id,
      life: 5.5,
      speed: 360,
    });
    for (let i = 0; i < 16; i += 1) {
      if (i % 4 === 0) firePlayerCannon(combat, ac);
      if (i === 9) deployFlare(combat, ac);
      stepAerodynamics(ac, { pitch: -0.01, roll: 0, yaw: 0, throttleDelta: 0 }, SIM_STEP);
      stepCombat(combat, ac, world, SIM_STEP, i * SIM_STEP);
    }
    combat.lockTargetId = `enemy:${combat.enemies[0].id}`;
    combat.lockProgress = 1.0;
    spawnExplosion(combat, [combat.enemies[0].pos[0] + 16, combat.enemies[0].pos[1] - 4, combat.enemies[0].pos[2] + 8], 0.85);
    return {
      ac,
      phase: PHASES.INTERCEPT,
      cameraMode: 'CHASE',
      weatherId: 'squall',
      aircraftId: 'kestrel',
      score: 4850,
      toast: { text: 'SQUALL INTERCEPT · FOX 2 IN FLIGHT', color: '#ffca58', timer: 3 },
      overlay: false,
    };
  }

  if (shotName === 'cockpit') {
    const z0 = 760;
    const ring2 = world.rings[1];
    const x0 = canyonCenterX(z0) - 8;
    const yawToRing2 = Math.atan2(-(ring2.pos[0] - x0), -(ring2.pos[2] - z0));
    const ac = createAircraftState([x0, ring2.pos[1] + 24, z0], yawToRing2, -0.02, 0.06, 198);
    ac.throttle = 0.84;
    ac.afterburner = true;
    world.rings[0].cleared = true;
    spawnEnemyWave(combat, [x0 + 180, 320, -140], 2);
    for (let i = 0; i < 12; i += 1) {
      stepAerodynamics(ac, { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0 }, SIM_STEP);
      stepCombat(combat, ac, world, SIM_STEP, i * SIM_STEP);
    }
    return {
      ac,
      phase: PHASES.SLALOM,
      cameraMode: 'COCKPIT',
      weatherId: 'dawn',
      aircraftId: 'kestrel',
      score: 2150,
      toast: { text: 'DAWN SORTIE · GATE 2 & SUPPLY DROP', color: '#6ce8ff', timer: 2.5 },
      overlay: false,
    };
  }

  if (shotName === 'approach') {
    const ac = createAircraftState([160, 82, RUNWAY.centerZ], -Math.PI * 0.5, -0.048, 0.0, 78);
    ac.throttle = 0.48;
    ac.flaps = 2;
    ac.gearDown = true;
    ac.airbrake = true;
    world.rings.forEach((r) => { r.cleared = true; });
    combat.kills = 3;
    combat.radarsDestroyed = 3;
    for (let i = 0; i < 12; i += 1) {
      stepAerodynamics(ac, { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0 }, SIM_STEP);
    }
    ac.hull = 100;
    ac.headingDeg = headingDegFromForward([1, 0, 0]);
    return {
      ac,
      phase: PHASES.LANDING,
      cameraMode: 'CHASE',
      weatherId: 'solstice',
      aircraftId: 'kestrel',
      score: 8420,
      toast: { text: 'RWY 09 FINAL · PAPI 2W 2R ON GLIDESLOPE', color: '#69ffae', timer: 3 },
      overlay: false,
    };
  }

  // Default cover shot: dramatic golden-hour canyon run with glowing rings & supply parachute
  const zCover = 1360;
  const xCover = canyonCenterX(zCover) - 28;
  const ring1 = world.rings[0];
  const yawToRing = Math.atan2(-(ring1.pos[0] - xCover), -(ring1.pos[2] - zCover));
  const ac = createAircraftState([xCover, ring1.pos[1] + 28, zCover], yawToRing, -0.03, -0.22, 208);
  ac.throttle = 0.88;
  ac.afterburner = true;
  spawnEnemyWave(combat, [canyonCenterX(-200), 390, -280], 2);
  for (let i = 0; i < 16; i += 1) {
    stepAerodynamics(ac, { pitch: 0.0, roll: 0.01, yaw: 0, throttleDelta: 0 }, SIM_STEP);
    stepCombat(combat, ac, world, SIM_STEP, i * SIM_STEP);
  }
  return {
    ac,
    phase: PHASES.SLALOM,
    cameraMode: 'CHASE',
    weatherId: 'solstice',
    aircraftId: 'kestrel',
    score: 1450,
    toast: shotName === 'title' ? null : { text: 'SOLSTICE RIDGE · CANYON RUN', color: '#6ce8ff', timer: 3 },
    overlay: shotName === 'title',
  };
}
