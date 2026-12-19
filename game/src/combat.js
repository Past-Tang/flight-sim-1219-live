// Air combat simulation: AI adversary interceptors (R-19 Corvid), cannon tracers,
// proportional-navigation IR missiles, decoy flares, smoke trails, and explosions.

import { SEA_LEVEL, WEAPONS } from './config.js';
import {
  basisFromQuat,
  clamp,
  headingDegFromForward,
  qFromEulerYXZ,
  v3Add,
  v3Dist,
  v3Dot,
  v3Len,
  v3Norm,
  v3Scale,
  v3Sub,
} from './math.js';
import { terrainHeightAt } from './world.js';

export function createCombatState() {
  return {
    enemies: [],
    projectiles: [],
    missiles: [],
    flares: [],
    particles: [],
    trails: [],
    cannonCooldown: 0,
    flareCooldown: 0,
    lockTargetId: null,
    lockProgress: 0,
    incomingThreat: null,
    kills: 0,
    radarsDestroyed: 0,
  };
}

export function spawnEnemyWave(combat, centerPos, count = 3) {
  const offsets = [
    [-220, 140, -680],
    [360, 210, -1080],
    [-460, 90, -1480],
  ];
  for (let i = 0; i < count; i += 1) {
    const off = offsets[i % offsets.length];
    const pos = [centerPos[0] + off[0], centerPos[1] + off[1], centerPos[2] + off[2]];
    const yaw = i === 0 ? 0.12 : i === 1 ? -0.35 : 0.45;
    combat.enemies.push({
      id: i + 1,
      callsign: `CORVID-${i + 1}`,
      pos,
      speed: 175 + i * 12,
      yaw,
      pitch: 0.04,
      roll: 0.18 * (i % 2 === 0 ? 1 : -1),
      quat: qFromEulerYXZ(yaw, 0.04, 0.18),
      hp: 100,
      maxHp: 100,
      alive: true,
      fireTimer: 3.5 + i * 1.4,
      phaseOffset: i * 2.1,
    });
  }
}

export function computeLeadPoint(shooterPos, shooterVel, targetPos, targetVel, projSpeed) {
  const rel = v3Sub(targetPos, shooterPos);
  const dist = v3Len(rel);
  const t = clamp(dist / projSpeed, 0.05, 1.8);
  return v3Add(targetPos, v3Scale(v3Sub(targetVel, shooterVel), t * 0.7));
}

export function firePlayerCannon(combat, ac) {
  if (combat.cannonCooldown > 0 || ac.ammo <= 0) return false;
  combat.cannonCooldown = WEAPONS.cannonRate;
  ac.ammo -= 1;
  const { forward, right, up } = basisFromQuat(ac.quat);
  const muzzleSide = (ac.ammo % 2 === 0 ? 1 : -1) * 1.6;
  const origin = v3Add(ac.pos, v3Add(v3Scale(forward, 7.5), v3Add(v3Scale(right, muzzleSide), v3Scale(up, -0.3))));
  const vel = v3Add(ac.vel, v3Scale(forward, WEAPONS.cannonSpeed));
  combat.projectiles.push({
    pos: origin,
    vel,
    fromPlayer: true,
    life: WEAPONS.cannonRange / WEAPONS.cannonSpeed,
    color: [1.0, 0.86, 0.34],
  });
  return true;
}

export function launchPlayerMissile(combat, ac, world) {
  if (ac.missiles <= 0) return false;
  const target = findLockTarget(combat, ac, world);
  ac.missiles -= 1;
  const { forward, right, up } = basisFromQuat(ac.quat);
  const side = (ac.missiles % 2 === 0 ? 1 : -1) * 5.8;
  const pos = v3Add(ac.pos, v3Add(v3Scale(right, side), v3Scale(up, -0.45)));
  const vel = v3Add(ac.vel, v3Scale(forward, 210));
  combat.missiles.push({
    pos,
    vel,
    fromPlayer: true,
    targetKind: target ? target.kind : null,
    targetId: target ? target.id : null,
    life: WEAPONS.missileLife,
    speed: WEAPONS.missileSpeed,
  });
  return true;
}

export function deployFlare(combat, ac) {
  if (combat.flareCooldown > 0 || ac.flares <= 0) return false;
  combat.flareCooldown = WEAPONS.flareCooldown;
  ac.flares -= 1;
  const { right, up, forward } = basisFromQuat(ac.quat);
  for (const s of [-1, 1]) {
    const pos = v3Add(ac.pos, v3Add(v3Scale(right, s * 1.4), v3Scale(up, -0.6)));
    const vel = v3Add(v3Scale(ac.vel, 0.45), v3Add(v3Scale(right, s * 22), v3Add(v3Scale(up, -12), v3Scale(forward, -35))));
    combat.flares.push({ pos, vel, life: WEAPONS.flareLife });
    for (let i = 0; i < 4; i += 1) {
      combat.particles.push({
        pos: [...pos],
        vel: [vel[0] * 0.1 + (Math.random() - 0.5) * 6, 4 + Math.random() * 6, vel[2] * 0.1 + (Math.random() - 0.5) * 6],
        life: 1.1,
        maxLife: 1.1,
        size: 3.4,
        color: [1.0, 0.90, 0.65],
      });
    }
  }
  return true;
}

export function findLockTarget(combat, ac, world) {
  const { forward } = basisFromQuat(ac.quat);
  let best = null;
  let bestScore = WEAPONS.missileLockConeCos;

  for (const e of combat.enemies) {
    if (!e.alive) continue;
    const toE = v3Sub(e.pos, ac.pos);
    const dist = v3Len(toE);
    if (dist > WEAPONS.missileLockRange || dist < 40) continue;
    const cos = v3Dot(forward, v3Scale(toE, 1 / dist));
    if (cos > bestScore) {
      bestScore = cos;
      best = { kind: 'enemy', id: e.id, pos: e.pos, label: e.callsign, dist };
    }
  }
  for (const r of world.radars) {
    if (!r.alive) continue;
    const toR = v3Sub(r.pos, ac.pos);
    const dist = v3Len(toR);
    if (dist > WEAPONS.missileLockRange || dist < 60) continue;
    const cos = v3Dot(forward, v3Scale(toR, 1 / dist));
    if (cos > bestScore) {
      bestScore = cos;
      best = { kind: 'radar', id: r.id, pos: r.pos, label: r.label, dist };
    }
  }
  return best;
}

export function spawnExplosion(combat, pos, scale = 1) {
  const count = Math.round(18 * scale);
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2;
    const el = (Math.sin(i * 3.7) * 0.5 + 0.5) * 0.9;
    const spd = (18 + (i % 5) * 14) * scale;
    const hot = i % 3 !== 0;
    combat.particles.push({
      pos: [pos[0], pos[1], pos[2]],
      vel: [Math.cos(a) * spd, el * spd + 8, Math.sin(a) * spd],
      life: 0.7 + (i % 4) * 0.25,
      maxLife: 1.45,
      size: (hot ? 6.5 : 10.5) * scale,
      color: hot ? [1.0, 0.56, 0.14] : [0.24, 0.22, 0.22],
    });
  }
}

export function stepCombat(combat, ac, world, dt, simTime, onEvent) {
  combat.cannonCooldown = Math.max(0, combat.cannonCooldown - dt);
  combat.flareCooldown = Math.max(0, combat.flareCooldown - dt);

  // Spin radar dishes
  for (const r of world.radars) {
    if (r.alive) r.spin += dt * 1.45;
  }

  // Missile lock tracking
  const lockTarget = findLockTarget(combat, ac, world);
  if (lockTarget) {
    const key = `${lockTarget.kind}:${lockTarget.id}`;
    if (combat.lockTargetId === key) {
      combat.lockProgress = clamp(combat.lockProgress + dt / WEAPONS.missileLockTime, 0, 1);
    } else {
      combat.lockTargetId = key;
      combat.lockProgress = 0.22;
    }
  } else {
    combat.lockTargetId = null;
    combat.lockProgress = 0;
  }

  // Update AI enemy interceptors
  for (const e of combat.enemies) {
    if (!e.alive) continue;
    const toPlayer = v3Sub(ac.pos, e.pos);
    const dist = v3Len(toPlayer);
    const desiredYaw =
      dist > 950
        ? Math.atan2(-toPlayer[0], -toPlayer[2])
        : e.yaw + Math.sin(simTime * 0.55 + e.phaseOffset) * 0.48;
    const angleDiff = Math.atan2(Math.sin(desiredYaw - e.yaw), Math.cos(desiredYaw - e.yaw));
    const maxTurn = 0.65 * dt;
    e.yaw += clamp(angleDiff, -maxTurn, maxTurn);
    e.roll += (clamp(-angleDiff * 1.6, -0.95, 0.95) - e.roll) * clamp(dt * 3.5, 0, 1);

    const floor = Math.max(SEA_LEVEL, terrainHeightAt(e.pos[0], e.pos[2])) + 135;
    const desiredAlt = clamp(Math.max(floor, ac.pos[1] + Math.sin(simTime * 0.4 + e.phaseOffset) * 90), floor, 1250);
    const desiredPitch = clamp((desiredAlt - e.pos[1]) / 380, -0.32, 0.32);
    e.pitch += (desiredPitch - e.pitch) * clamp(dt * 2.5, 0, 1);

    e.quat = qFromEulerYXZ(e.yaw, e.pitch, e.roll);
    const { forward } = basisFromQuat(e.quat);
    e.pos = v3Add(e.pos, v3Scale(forward, e.speed * dt));
    e.vel = v3Scale(forward, e.speed);
    e.headingDeg = headingDegFromForward(forward);

    // Occasional contrail particle
    if (Math.floor(simTime * 30) % 2 === 0) {
      combat.trails.push({
        pos: v3Add(e.pos, v3Scale(forward, -6.5)),
        life: 1.6,
        maxLife: 1.6,
        size: 1.8,
        color: [0.92, 0.90, 0.88],
      });
    }

    // Enemy shoots back when facing player inside 1.5 km
    e.fireTimer -= dt;
    if (e.fireTimer <= 0 && dist < 1450 && v3Dot(forward, v3Norm(toPlayer)) > 0.86 && ac.hull > 0) {
      e.fireTimer = 4.2 + (e.id % 2) * 1.5;
      combat.projectiles.push({
        pos: v3Add(e.pos, v3Scale(forward, 8)),
        vel: v3Add(e.vel, v3Scale(v3Norm(toPlayer), 620)),
        fromPlayer: false,
        life: 2.2,
        color: [1.0, 0.32, 0.25],
      });
    }
  }

  // Player wingtip vortex ribbons & sleek exhaust vapor (compact so camera view stays crisp)
  if (ac.speed > 95 && !ac.onGround && Math.floor(simTime * 60) % 2 === 0) {
    const { forward, right } = basisFromQuat(ac.quat);
    for (const s of [-1, 1]) {
      combat.trails.push({
        pos: v3Add(ac.pos, v3Add(v3Scale(right, s * 6.0), v3Scale(forward, -3.2))),
        life: 0.72,
        maxLife: 0.72,
        size: 0.36,
        color: [0.96, 0.98, 1.0],
      });
    }
  }

  // Update cannon projectiles
  for (let i = combat.projectiles.length - 1; i >= 0; i -= 1) {
    const p = combat.projectiles[i];
    p.pos = v3Add(p.pos, v3Scale(p.vel, dt));
    p.life -= dt;
    let hit = false;

    if (p.fromPlayer) {
      for (const e of combat.enemies) {
        if (!e.alive) continue;
        if (v3Dist(p.pos, e.pos) < 19) {
          e.hp -= WEAPONS.cannonDamage;
          hit = true;
          spawnExplosion(combat, p.pos, 0.55);
          if (e.hp <= 0) {
            e.alive = false;
            combat.kills += 1;
            spawnExplosion(combat, e.pos, 2.2);
            onEvent?.('KILL', e.callsign);
          }
          break;
        }
      }
      if (!hit) {
        for (const r of world.radars) {
          if (!r.alive) continue;
          if (v3Dist(p.pos, [r.pos[0], r.pos[1] + 10, r.pos[2]]) < 24) {
            r.hp -= WEAPONS.cannonDamage;
            hit = true;
            spawnExplosion(combat, p.pos, 0.5);
            if (r.hp <= 0) {
              r.alive = false;
              combat.radarsDestroyed += 1;
              spawnExplosion(combat, r.pos, 2.4);
              onEvent?.('RADAR', r.label);
            }
            break;
          }
        }
      }
    } else if (v3Dist(p.pos, ac.pos) < 12) {
      ac.hull = Math.max(0, ac.hull - 7);
      ac.damageFlash = 1.0;
      hit = true;
      onEvent?.('HIT', 'CANNON IMPACT');
    }

    if (hit || p.life <= 0) {
      combat.projectiles.splice(i, 1);
    }
  }

  // Update missiles
  combat.incomingThreat = null;
  for (let i = combat.missiles.length - 1; i >= 0; i -= 1) {
    const m = combat.missiles[i];
    m.life -= dt;

    let targetPos = null;
    if (m.fromPlayer) {
      if (m.targetKind === 'enemy') {
        const e = combat.enemies.find((en) => en.id === m.targetId && en.alive);
        if (e) targetPos = e.pos;
      } else if (m.targetKind === 'radar') {
        const r = world.radars.find((rd) => rd.id === m.targetId && rd.alive);
        if (r) targetPos = [r.pos[0], r.pos[1] + 10, r.pos[2]];
      }
    } else {
      // Decoy flare seduces incoming enemy missiles
      let decoy = null;
      for (const fl of combat.flares) {
        if (v3Dist(m.pos, fl.pos) < 380) {
          decoy = fl.pos;
          break;
        }
      }
      targetPos = decoy || ac.pos;
      if (!decoy) combat.incomingThreat = { pos: m.pos, dist: v3Dist(m.pos, ac.pos) };
    }

    const dir = v3Norm(m.vel);
    if (targetPos) {
      const toT = v3Norm(v3Sub(targetPos, m.pos));
      const blend = clamp(WEAPONS.missileTurnRate * dt, 0, 0.25);
      const nextDir = v3Norm([
        dir[0] + (toT[0] - dir[0]) * blend,
        dir[1] + (toT[1] - dir[1]) * blend,
        dir[2] + (toT[2] - dir[2]) * blend,
      ]);
      m.vel = v3Scale(nextDir, m.speed);
    }
    m.pos = v3Add(m.pos, v3Scale(m.vel, dt));
    combat.trails.push({
      pos: [...m.pos],
      life: 1.4,
      maxLife: 1.4,
      size: 2.2,
      color: [1.0, 0.96, 0.88],
    });

    let detonated = false;
    if (m.fromPlayer) {
      for (const e of combat.enemies) {
        if (e.alive && v3Dist(m.pos, e.pos) < 28) {
          e.hp = 0;
          e.alive = false;
          combat.kills += 1;
          spawnExplosion(combat, e.pos, 2.6);
          onEvent?.('KILL', e.callsign);
          detonated = true;
          break;
        }
      }
      if (!detonated) {
        for (const r of world.radars) {
          if (r.alive && v3Dist(m.pos, [r.pos[0], r.pos[1] + 10, r.pos[2]]) < 34) {
            r.hp = 0;
            r.alive = false;
            combat.radarsDestroyed += 1;
            spawnExplosion(combat, r.pos, 2.8);
            onEvent?.('RADAR', r.label);
            detonated = true;
            break;
          }
        }
      }
    } else if (v3Dist(m.pos, ac.pos) < 18) {
      ac.hull = Math.max(0, ac.hull - 28);
      ac.damageFlash = 1.0;
      spawnExplosion(combat, m.pos, 1.8);
      onEvent?.('HIT', 'MISSILE IMPACT');
      detonated = true;
    }

    if (detonated || m.life <= 0) {
      combat.missiles.splice(i, 1);
    }
  }

  // Update flares
  for (let i = combat.flares.length - 1; i >= 0; i -= 1) {
    const fl = combat.flares[i];
    fl.vel[1] -= 9.8 * dt;
    fl.vel[0] *= 1 - dt * 0.6;
    fl.vel[2] *= 1 - dt * 0.6;
    fl.pos = v3Add(fl.pos, v3Scale(fl.vel, dt));
    fl.life -= dt;
    if (fl.life <= 0) combat.flares.splice(i, 1);
  }

  // Update particles & trails
  for (let i = combat.particles.length - 1; i >= 0; i -= 1) {
    const pt = combat.particles[i];
    pt.pos = v3Add(pt.pos, v3Scale(pt.vel, dt));
    pt.vel[0] *= 1 - dt * 1.4;
    pt.vel[1] *= 1 - dt * 0.8;
    pt.vel[2] *= 1 - dt * 1.4;
    pt.life -= dt;
    if (pt.life <= 0) combat.particles.splice(i, 1);
  }
  for (let i = combat.trails.length - 1; i >= 0; i -= 1) {
    const tr = combat.trails[i];
    tr.life -= dt;
    if (tr.life <= 0) combat.trails.splice(i, 1);
  }
}
