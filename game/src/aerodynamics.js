// 6-DOF aerodynamic model: lift curve, induced & parasitic drag, AoA stall warning,
// G-load blackout vignette, afterburner, airbrake, flaps, landing gear, and touchdown grading.

import { AIRCRAFT, GRAVITY, RUNWAY, SEA_LEVEL } from './config.js';
import {
  basisFromQuat,
  clamp,
  eulerFromQuat,
  headingDegFromForward,
  qFromAxisAngle,
  qFromEulerYXZ,
  qMul,
  qNorm,
  v3Add,
  v3Dot,
  v3Len,
  v3Scale,
} from './math.js';
import { isPointOnRunway, terrainHeightAt } from './world.js';

export function createAircraftState(pos, yaw, pitch, roll, speed) {
  const quat = qFromEulerYXZ(yaw, pitch, roll);
  const { forward } = basisFromQuat(quat);
  return {
    pos: [pos[0], pos[1], pos[2]],
    vel: v3Scale(forward, speed),
    quat,
    angVel: [0, 0, 0],
    throttle: 0.72,
    afterburner: false,
    airbrake: false,
    flaps: 0, // 0, 1, 2
    gearDown: false,
    onGround: false,
    fuel: AIRCRAFT.fuelMax,
    hull: AIRCRAFT.hullMax,
    aoa: 0.03,
    gLoad: 1.0,
    blackout: 0,
    stallWarn: false,
    lowAltWarn: false,
    speed,
    agl: 120,
    headingDeg: headingDegFromForward(forward),
    pitchDeg: (pitch * 180) / Math.PI,
    rollDeg: (roll * 180) / Math.PI,
    climbRate: 0,
    mach: speed / 340,
    controlSurfacePitch: 0,
    controlSurfaceRoll: 0,
    controlSurfaceYaw: 0,
    landingGrade: null,
    crashReason: '',
    damageFlash: 0,
    ammo: AIRCRAFT.cannonAmmo,
    missiles: AIRCRAFT.missilesMax,
    flares: AIRCRAFT.flaresMax,
  };
}

function airDensityAt(alt) {
  return 1.225 * Math.exp(-clamp(alt, 0, 12000) / 8500);
}

export function liftCoefficient(aoa, flaps) {
  const flapBonus = flaps * 0.5 * AIRCRAFT.flapClBonus;
  const effectiveAoa = aoa + flaps * 0.04;
  if (Math.abs(effectiveAoa) <= AIRCRAFT.maxAoA) {
    return 4.9 * effectiveAoa + flapBonus;
  }
  const sign = Math.sign(effectiveAoa);
  const excess = Math.abs(effectiveAoa) - AIRCRAFT.maxAoA;
  const peak = 4.9 * AIRCRAFT.maxAoA + flapBonus;
  return sign * Math.max(0.28, peak - excess * 4.4);
}

export function stepAerodynamics(ac, input, dt) {
  const basis = basisFromQuat(ac.quat);
  const { right, up, forward } = basis;

  // Throttle & control surface updates
  ac.throttle = clamp(ac.throttle + input.throttleDelta * dt * 0.85, 0, 1);
  if (ac.fuel <= 0) {
    ac.throttle = 0;
    ac.afterburner = false;
  }

  ac.controlSurfacePitch += (input.pitch - ac.controlSurfacePitch) * clamp(dt * 10, 0, 1);
  ac.controlSurfaceRoll += (input.roll - ac.controlSurfaceRoll) * clamp(dt * 11, 0, 1);
  ac.controlSurfaceYaw += (input.yaw - ac.controlSurfaceYaw) * clamp(dt * 9, 0, 1);

  const speed = v3Len(ac.vel);
  const airAuthority = ac.onGround ? clamp(speed / 65, 0.2, 1.0) : clamp(speed / 95, 0.28, 1.25);

  // Rotational rates with aerodynamic damping
  const targetPitchRate = -ac.controlSurfacePitch * AIRCRAFT.pitchRate * airAuthority;
  const targetRollRate = -ac.controlSurfaceRoll * AIRCRAFT.rollRate * airAuthority;
  const targetYawRate = -ac.controlSurfaceYaw * AIRCRAFT.yawRate * airAuthority;

  ac.angVel[0] += (targetPitchRate - ac.angVel[0]) * clamp(dt * 8.5, 0, 1);
  ac.angVel[1] += (targetYawRate - ac.angVel[1]) * clamp(dt * 6.5, 0, 1);
  ac.angVel[2] += (targetRollRate - ac.angVel[2]) * clamp(dt * 9.5, 0, 1);

  // Apply gentle auto-leveling only when pilot has no stick input and is nearly level
  const euler = eulerFromQuat(ac.quat);
  if (Math.abs(input.roll) < 0.05 && Math.abs(input.pitch) < 0.05 && !ac.onGround) {
    ac.angVel[2] *= 1 - clamp(dt * 2.5, 0, 0.3);
  }

  const dqPitch = qFromAxisAngle([1, 0, 0], ac.angVel[0] * dt);
  const dqYaw = qFromAxisAngle([0, 1, 0], ac.angVel[1] * dt);
  const dqRoll = qFromAxisAngle([0, 0, 1], ac.angVel[2] * dt);
  ac.quat = qNorm(qMul(ac.quat, qMul(dqYaw, qMul(dqPitch, dqRoll))));

  // Recompute world basis after rotation
  const nextBasis = basisFromQuat(ac.quat);
  const fwd = nextBasis.forward;
  const nUp = nextBasis.up;
  const nRight = nextBasis.right;

  // Airspeed components in aircraft frame
  const vFwd = v3Dot(ac.vel, fwd);
  const vUp = v3Dot(ac.vel, nUp);
  const vRight = v3Dot(ac.vel, nRight);

  const aoa = speed > 8 ? clamp(Math.atan2(-vUp, Math.max(8, vFwd)), -0.65, 0.65) : 0;
  ac.aoa = aoa;

  // Dynamic pressure, lift, induced & parasitic drag (subtle 0.032 camber trim for level 1G cruise)
  const rho = airDensityAt(ac.pos[1]);
  const qDyn = 0.5 * rho * speed * speed;
  const groundEffect = ac.agl < 18 ? 1 + (1 - ac.agl / 18) * 0.22 : 1;

  const trimCl = AIRCRAFT.mass * GRAVITY / Math.max(12000, qDyn * AIRCRAFT.wingArea);
  const rawCl = liftCoefficient(aoa, ac.flaps) * groundEffect;
  const cl = clamp(rawCl + Math.min(0.45, trimCl * 0.65), -1.8, 2.2);
  const liftMag = qDyn * AIRCRAFT.wingArea * cl;

  const cd =
    AIRCRAFT.baseCd +
    AIRCRAFT.inducedK * cl * cl +
    (ac.airbrake ? AIRCRAFT.airbrakeCd : 0) +
    (ac.gearDown ? AIRCRAFT.gearCd : 0) +
    ac.flaps * 0.5 * AIRCRAFT.flapCd;
  const dragMag = qDyn * AIRCRAFT.wingArea * cd;

  // Thrust & fuel burn
  const thrustSetting = ac.afterburner && ac.throttle > 0.72 ? AIRCRAFT.afterburnerThrust : AIRCRAFT.dryThrust;
  const thrustMag = ac.fuel > 0 ? thrustSetting * ac.throttle : 0;
  const burnRate = ac.afterburner && ac.throttle > 0.72 ? AIRCRAFT.burnAbPerSec : AIRCRAFT.burnDryPerSec;
  ac.fuel = clamp(ac.fuel - burnRate * (0.25 + 0.75 * ac.throttle) * dt, 0, AIRCRAFT.fuelMax);

  // World-space forces
  let fx = fwd[0] * thrustMag + nUp[0] * liftMag;
  let fy = fwd[1] * thrustMag + nUp[1] * liftMag - AIRCRAFT.mass * GRAVITY;
  let fz = fwd[2] * thrustMag + nUp[2] * liftMag;

  if (speed > 0.5) {
    const invV = 1 / speed;
    fx -= ac.vel[0] * invV * dragMag;
    fy -= ac.vel[1] * invV * dragMag;
    fz -= ac.vel[2] * invV * dragMag;
  }

  // Lateral keel stability so aircraft tracks cleanly without excessive sideslip
  const sideSlipForce = -vRight * AIRCRAFT.mass * 2.15;
  fx += nRight[0] * sideSlipForce;
  fy += nRight[1] * sideSlipForce;
  fz += nRight[2] * sideSlipForce;

  // Smooth velocity alignment into turn (coordinated flight feel)
  const ax = fx / AIRCRAFT.mass;
  const ay = fy / AIRCRAFT.mass;
  const az = fz / AIRCRAFT.mass;

  ac.vel[0] += ax * dt;
  ac.vel[1] += ay * dt;
  ac.vel[2] += az * dt;

  // Align velocity slightly toward nose so banking turns carve smoothly
  const newSpd = v3Len(ac.vel);
  if (newSpd > 25 && !ac.onGround) {
    const alignRate = Math.abs(aoa) > AIRCRAFT.maxAoA ? 0.55 : 2.2;
    const blend = clamp(alignRate * dt, 0, 0.12);
    ac.vel[0] = ac.vel[0] * (1 - blend) + fwd[0] * newSpd * blend;
    ac.vel[1] = ac.vel[1] * (1 - blend) + fwd[1] * newSpd * blend;
    ac.vel[2] = ac.vel[2] * (1 - blend) + fwd[2] * newSpd * blend;
  }

  // Clamp top speed softly
  const cappedSpd = v3Len(ac.vel);
  if (cappedSpd > AIRCRAFT.maxSpeed) {
    const ratio = AIRCRAFT.maxSpeed / cappedSpd;
    ac.vel[0] *= ratio;
    ac.vel[1] *= ratio;
    ac.vel[2] *= ratio;
  }

  // Integrate position
  ac.pos = v3Add(ac.pos, v3Scale(ac.vel, dt));

  // Keep inside archipelago airspace
  const maxDist = 7200;
  if (Math.abs(ac.pos[0]) > maxDist) {
    ac.pos[0] = Math.sign(ac.pos[0]) * maxDist;
    ac.vel[0] *= -0.5;
  }
  if (Math.abs(ac.pos[2]) > maxDist) {
    ac.pos[2] = Math.sign(ac.pos[2]) * maxDist;
    ac.vel[2] *= -0.5;
  }
  if (ac.pos[1] > 2800) {
    ac.pos[1] = 2800;
    ac.vel[1] = Math.min(ac.vel[1], 0);
  }

  // G-load & blackout vignette
  const normalAccel = (liftMag / AIRCRAFT.mass) / GRAVITY;
  ac.gLoad += (clamp(normalAccel, -3.5, 9.8) - ac.gLoad) * clamp(dt * 7, 0, 1);
  if (ac.gLoad > 6.5) {
    ac.blackout = clamp(ac.blackout + (ac.gLoad - 6.5) * dt * 0.28, 0, 0.85);
  } else {
    ac.blackout = clamp(ac.blackout - dt * 0.45, 0, 0.85);
  }

  // Stall & low-altitude warnings
  const stallSpd = ac.flaps > 0 ? AIRCRAFT.stallSpeedFlaps : AIRCRAFT.stallSpeedClean;
  ac.stallWarn = !ac.onGround && (Math.abs(aoa) > AIRCRAFT.maxAoA * 0.88 || cappedSpd < stallSpd * 1.08);
  ac.lowAltWarn = !ac.onGround && !ac.gearDown && ac.agl < 65 && ac.vel[1] < -8;

  // Terrain / runway collision & touchdown grading
  const groundH = Math.max(SEA_LEVEL, terrainHeightAt(ac.pos[0], ac.pos[2]));
  const onRunway = isPointOnRunway(ac.pos[0], ac.pos[2], 14);
  ac.agl = ac.pos[1] - groundH;
  ac.speed = v3Len(ac.vel);
  ac.climbRate = ac.vel[1];
  ac.mach = ac.speed / 340;
  ac.headingDeg = headingDegFromForward(fwd);
  const nextEuler = eulerFromQuat(ac.quat);
  ac.pitchDeg = (nextEuler.pitch * 180) / Math.PI;
  ac.rollDeg = (nextEuler.roll * 180) / Math.PI;
  ac.damageFlash = Math.max(0, ac.damageFlash - dt * 2.4);

  const clearance = ac.gearDown ? 2.8 : 1.7;
  let event = 'FLYING';

  if (ac.pos[1] <= groundH + clearance) {
    const sinkRate = -ac.vel[1];
    const rollOk = Math.abs(ac.rollDeg) < 18;
    const pitchOk = ac.pitchDeg > -8 && ac.pitchDeg < 22;

    if (onRunway && ac.gearDown && rollOk && pitchOk && sinkRate < 11.5) {
      ac.pos[1] = RUNWAY.elevation + clearance;
      ac.vel[1] = Math.max(0, ac.vel[1] * 0.1);
      if (!ac.onGround) {
        const quality =
          sinkRate < 2.8 ? 'BUTTER TOUCHDOWN' :
          sinkRate < 5.5 ? 'CLEAN LANDING' :
          'FIRM TOUCHDOWN';
        const score = Math.round(clamp(1000 - sinkRate * 95 - Math.abs(ac.pos[2] - RUNWAY.centerZ) * 14, 250, 1000));
        ac.landingGrade = { label: quality, sinkRate: Number(sinkRate.toFixed(1)), score };
        event = 'TOUCHDOWN';
      }
      ac.onGround = true;
      // Braking friction
      const brake = ac.airbrake || ac.throttle < 0.12 ? 0.55 : 0.18;
      ac.vel[0] *= Math.max(0, 1 - brake * dt);
      ac.vel[2] *= Math.max(0, 1 - brake * dt);
    } else if (!ac.onGround) {
      ac.pos[1] = groundH + clearance;
      if (groundH <= SEA_LEVEL + 0.5) {
        ac.crashReason = 'IMPACT: SEA SURFACE';
      } else if (onRunway && !ac.gearDown) {
        ac.crashReason = 'BELLY IMPACT: GEAR RETRACTED';
      } else if (onRunway && sinkRate >= 11.5) {
        ac.crashReason = `HARD IMPACT: ${sinkRate.toFixed(1)} M/S SINK`;
      } else {
        ac.crashReason = 'TERRAIN IMPACT';
      }
      ac.hull = 0;
      event = 'CRASH';
    }
  } else {
    ac.onGround = false;
  }

  return event;
}
