// Solstice Ridge: Vanguard — Main entrypoint, fixed-timestep simulation loop,
// camera rig, mission overlay, and deterministic screenshot staging hook.

import { AIRCRAFT_FLEET, CAMERAS, PHASES, RUNWAY, SIM_STEP, WEATHER_PRESETS } from './config.js';
import { createAircraftState, stepAerodynamics } from './aerodynamics.js';
import { createAudioEngine } from './audio.js';
import { createCombatState, deployFlare, firePlayerCannon, launchPlayerMissile, spawnEnemyWave, stepCombat } from './combat.js';
import { renderHud } from './hud.js';
import { createInputController } from './input.js';
import { basisFromQuat, clamp, m4LookAt, m4Mul, m4Perspective, v3Add, v3Lerp, v3Scale, v3Sub, v3Norm } from './math.js';
import { checkRingPassages, checkSupplyDrops, computePapiColors, describeMission, stageDeterministicShot } from './missions.js';
import { createRenderer } from './renderer.js';
import { canyonCenterX, createWorld } from './world.js';

const params = new URLSearchParams(window.location.search);
const shotParam = params.get('shot');
const seedParam = Math.max(1, Number.parseInt(params.get('seed') || '1', 10) || 1);
let selectedAircraftId = params.get('ac') || 'kestrel';
let selectedWeatherId = params.get('wx') || 'solstice';

function readLogbook() {
  try {
    return JSON.parse(localStorage.getItem('solstice_logbook_v2') || '{"sorties":0,"best":0,"medals":[]}');
  } catch {
    return { sorties: 0, best: 0, medals: [] };
  }
}

function recordSortie(finalScore, label) {
  try {
    const book = readLogbook();
    book.sorties += 1;
    book.best = Math.max(book.best || 0, finalScore);
    if (label && !book.medals.includes(label)) book.medals.push(label);
    localStorage.setItem('solstice_logbook_v2', JSON.stringify(book));
  } catch {
    // ignore storage errors in restricted contexts
  }
}

const view3d = document.getElementById('view3d');
const hudCanvas = document.getElementById('hud');
const hudCtx = hudCanvas.getContext('2d');
const overlayEl = document.getElementById('overlay');
const overlayCard = document.getElementById('overlay-card');
const liveStatus = document.getElementById('status-live');

const renderer = createRenderer(view3d);
const audio = createAudioEngine();

const world = createWorld(seedParam);
const combat = createCombatState();

let ac = createAircraftState([canyonCenterX(1500), 210, 1500], 0, 0, 0, 175);
let phase = PHASES.TITLE;
let cameraModeIndex = 0;
let score = 0;
let paused = false;
let simTime = 0;
let accumulator = 0;
let lastFrameMs = performance.now();
let toast = null;

const camState = {
  pos: [ac.pos[0], ac.pos[1] + 10, ac.pos[2] + 32],
  target: [...ac.pos],
  up: [0, 1, 0],
};

function setToast(text, color = '#ffca58', duration = 2.6) {
  toast = { text, color, timer: duration };
  if (liveStatus) liveStatus.textContent = text;
}

function showOverlay(html) {
  overlayCard.innerHTML = html;
  overlayEl.classList.remove('hidden');
}

function hideOverlay() {
  overlayEl.classList.add('hidden');
}

function showTitleOverlay() {
  const book = readLogbook();
  const fleetBtns = AIRCRAFT_FLEET.map((f) => `<button class="btn" data-ac="${f.id}" type="button">${f.id === selectedAircraftId ? '▸ ' : ''}${f.name.split(' ')[1]}</button>`).join('');
  const wxBtns = Object.values(WEATHER_PRESETS).map((w) => `<button class="btn" data-wx="${w.id}" type="button">${w.id === selectedWeatherId ? '▸ ' : ''}${w.label}</button>`).join('');
  showOverlay(`
    <h1>SOLSTICE RIDGE</h1>
    <div class="sub">VANGUARD · 3-AIRCRAFT · ${book.sorties} SORTIES · BEST ${book.best}</div>
    <p>Choose aircraft & weather, clear 7 canyon rings, recover parachute supply drops, intercept R-19 Corvid bandits & coastal radars, and land on Runway 09.</p>
    <div style="margin:8px 0">${fleetBtns}</div>
    <div style="margin:6px 0 10px">${wxBtns}</div>
    <div class="keys">
      <div><span>W/S · ARROWS</span> Pitch</div>
      <div><span>A/D · ARROWS</span> Roll / Bank</div>
      <div><span>Q / E</span> Rudder Yaw</div>
      <div><span>SHIFT / CTRL</span> Throttle</div>
      <div><span>TAB</span> Afterburner</div>
      <div><span>B / F / G</span> Brake · Flaps · Gear</div>
      <div><span>SPACE / LMB</span> 20mm Cannon</div>
      <div><span>M / RMB · X</span> Missile · Flares</div>
    </div>
    <button id="btn-launch" class="btn" type="button">LAUNCH SORTIE</button>
  `);
  overlayCard.querySelectorAll('[data-ac]').forEach((el) => el.addEventListener('click', () => { selectedAircraftId = el.dataset.ac; showTitleOverlay(); }));
  overlayCard.querySelectorAll('[data-wx]').forEach((el) => el.addEventListener('click', () => { selectedWeatherId = el.dataset.wx; showTitleOverlay(); }));
  const btn = document.getElementById('btn-launch');
  if (btn) btn.addEventListener('click', startSortie);
}

function showEndOverlay(victory) {
  const grade = ac.landingGrade;
  showOverlay(`
    <h1>${victory ? 'SORTIE COMPLETE' : 'AIRCRAFT LOST'}</h1>
    <div class="sub">${victory ? (grade ? grade.label : 'MISSION ACCOMPLISHED') : (ac.crashReason || 'TERRAIN IMPACT')}</div>
    <div class="metrics">
      <div class="metric"><div class="label">SCORE</div><div class="val">${score}</div></div>
      <div class="metric"><div class="label">KILLS</div><div class="val">${combat.kills}</div></div>
      <div class="metric"><div class="label">FUEL</div><div class="val">${Math.round(ac.fuel)}%</div></div>
    </div>
    <p>${victory && grade ? `Touchdown sink rate: ${grade.sinkRate} m/s · Approach bonus +${grade.score}` : 'Check airspeed, AoA stall margin, and landing gear before final approach.'}</p>
    <button id="btn-retry" class="btn" type="button">FLY AGAIN</button>
  `);
  const btn = document.getElementById('btn-retry');
  if (btn) btn.addEventListener('click', startSortie);
}

function resetWorldEntities() {
  const fresh = createWorld(seedParam);
  world.rings = fresh.rings;
  world.radars = fresh.radars;
  combat.enemies.length = 0;
  combat.projectiles.length = 0;
  combat.missiles.length = 0;
  combat.flares.length = 0;
  combat.particles.length = 0;
  combat.trails.length = 0;
  combat.kills = 0;
  combat.radarsDestroyed = 0;
  combat.lockTargetId = null;
  combat.lockProgress = 0;
  combat.incomingThreat = null;
}

function startSortie() {
  audio.unlock();
  resetWorldEntities();
  const z0 = 1520;
  const x0 = canyonCenterX(z0);
  const r0 = world.rings[0];
  const yaw0 = Math.atan2(-(r0.pos[0] - x0), -(r0.pos[2] - z0));
  ac = createAircraftState([x0, 195, z0], yaw0, 0.0, 0.0, 185);
  phase = PHASES.SLALOM;
  score = 0;
  paused = false;
  simTime = 0;
  hideOverlay();
  setToast('PHASE 1: CLEAR 7 CANYON RINGS', '#6ce8ff', 3.0);
  snapCamera();
}

function cycleCamera() {
  cameraModeIndex = (cameraModeIndex + 1) % CAMERAS.length;
  setToast(`CAMERA: ${CAMERAS[cameraModeIndex]}`, '#72e7ff', 1.4);
}

const input = createInputController(hudCanvas, {
  onGesture: () => audio.unlock(),
  onStart: () => {
    if (phase === PHASES.TITLE || phase === PHASES.CRASH || phase === PHASES.VICTORY) {
      startSortie();
    }
  },
  onPause: () => {
    if (phase === PHASES.SLALOM || phase === PHASES.INTERCEPT || phase === PHASES.LANDING) {
      paused = !paused;
      setToast(paused ? 'PAUSED [P]' : 'RESUMED', '#ffca58', 1.4);
    }
  },
  onCamera: cycleCamera,
  onGear: () => {
    ac.gearDown = !ac.gearDown;
    setToast(ac.gearDown ? 'LANDING GEAR DOWN' : 'LANDING GEAR UP', '#69ffae', 1.5);
  },
  onFlaps: () => {
    ac.flaps = (ac.flaps + 1) % 3;
    setToast(`FLAPS ${ac.flaps === 0 ? 'RETRACTED' : ac.flaps === 1 ? 'HALF' : 'FULL'}`, '#72e7ff', 1.5);
  },
  onAirbrake: () => {
    ac.airbrake = !ac.airbrake;
    setToast(ac.airbrake ? 'AIRBRAKE DEPLOYED' : 'AIRBRAKE STOWED', '#ffca58', 1.4);
  },
  onAfterburner: () => {
    ac.afterburner = !ac.afterburner;
    if (ac.afterburner && ac.throttle < 0.78) ac.throttle = 0.88;
    setToast(ac.afterburner ? 'AFTERBURNER ENGAGED' : 'DRY THRUST', '#ff9642', 1.5);
  },
  onMissile: () => {
    if (phase === PHASES.TITLE || phase === PHASES.CRASH || phase === PHASES.VICTORY) return;
    if (launchPlayerMissile(combat, ac, world)) {
      audio.playMissile();
      setToast('FOX 2 — MISSILE AWAY', '#ffca58', 1.5);
    }
  },
  onFlare: () => {
    if (phase === PHASES.TITLE || phase === PHASES.CRASH || phase === PHASES.VICTORY) return;
    if (deployFlare(combat, ac)) {
      audio.playFlare();
      setToast('CHAFF / FLARES DEPLOYED', '#ffe399', 1.2);
    }
  },
});

window.addEventListener('mousedown', (ev) => {
  if (ev.target === view3d) audio.unlock();
});

function computeCameraRig(mode, dt, instant = false) {
  const { forward, up, right } = basisFromQuat(ac.quat);
  let desiredPos;
  let desiredTarget;
  let desiredUp;
  let fovDeg;

  if (mode === 'COCKPIT') {
    desiredPos = v3Add(ac.pos, v3Add(v3Scale(forward, 2.2), v3Scale(up, 0.92)));
    desiredTarget = v3Add(desiredPos, v3Scale(forward, 120));
    desiredUp = up;
    fovDeg = 60;
  } else if (mode === 'WIDE') {
    desiredPos = v3Add(ac.pos, v3Add(v3Scale(forward, -38), v3Scale(up, 11)));
    desiredTarget = v3Add(ac.pos, v3Scale(forward, 28));
    desiredUp = [0, 1, 0];
    fovDeg = 64;
  } else {
    // Smooth athletic chase camera that frames the aircraft and the horizon cleanly
    const dist = ac.afterburner ? 24.5 : 22.0;
    desiredPos = v3Add(ac.pos, v3Add(v3Scale(forward, -dist), v3Add(v3Scale(up, 6.2), v3Scale(right, ac.rollDeg * 0.03))));
    desiredTarget = v3Add(ac.pos, v3Add(v3Scale(forward, 46), v3Scale(up, 1.4)));
    desiredUp = [0, 1, 0];
    fovDeg = ac.afterburner ? 64 : 58;
  }

  const blend = instant ? 1 : clamp(dt * 8.5, 0, 1);
  camState.pos = v3Lerp(camState.pos, desiredPos, blend);
  camState.target = v3Lerp(camState.target, desiredTarget, blend);
  camState.up = v3Norm(v3Lerp(camState.up, desiredUp, blend));

  const camFwd = v3Norm(v3Sub(camState.target, camState.pos));
  const camRight = v3Norm([
    camFwd[1] * camState.up[2] - camFwd[2] * camState.up[1],
    camFwd[2] * camState.up[0] - camFwd[0] * camState.up[2],
    camFwd[0] * camState.up[1] - camFwd[1] * camState.up[0],
  ]);
  const camUp = [
    camRight[1] * camFwd[2] - camRight[2] * camFwd[1],
    camRight[2] * camFwd[0] - camRight[0] * camFwd[2],
    camRight[0] * camFwd[1] - camRight[1] * camFwd[0],
  ];

  const fovRad = (fovDeg * Math.PI) / 180;
  const aspect = view3d.width / Math.max(1, view3d.height);
  const proj = m4Perspective(fovRad, aspect, 1.0, 22000);
  const view = m4LookAt(camState.pos, camState.target, camState.up);
  return {
    camera: { pos: camState.pos, right: camRight, up: camUp, forward: camFwd, fovRad },
    viewProj: m4Mul(proj, view),
  };
}

function snapCamera() {
  computeCameraRig(CAMERAS[cameraModeIndex], SIM_STEP, true);
}

function resizeAll() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(window.innerWidth * dpr));
  const h = Math.max(1, Math.round(window.innerHeight * dpr));
  renderer.resize(w, h);
  hudCanvas.width = w;
  hudCanvas.height = h;
}
window.addEventListener('resize', resizeAll);
resizeAll();

function stepSimulation(dt) {
  simTime += dt;
  if (toast && toast.timer > 0) toast.timer -= dt;

  if (phase === PHASES.TITLE) {
    // Gentle scenic canyon orbit preview on title screen
    const t = simTime * 0.14;
    const z = Math.sin(t) * 1450;
    const x = canyonCenterX(z) + Math.cos(t) * 90;
    ac.pos = [x, 220 + Math.sin(t * 2) * 28, z];
    ac.headingDeg = ((Math.atan2(Math.cos(t) * 180, -Math.cos(t) * 1450) * 180) / Math.PI + 360) % 360;
    return;
  }

  if (phase === PHASES.CRASH || phase === PHASES.VICTORY || paused) {
    return;
  }

  const ctrl = input.sample();
  if (ctrl.fireCannon && firePlayerCannon(combat, ac)) {
    audio.playCannon();
  }

  const event = stepAerodynamics(ac, ctrl, dt);
  stepCombat(combat, ac, world, dt, simTime, (ev, info) => {
    if (ev === 'KILL') {
      score += 1200;
      audio.playExplosion();
      setToast(`SPLASH ${info} · +1200`, '#69ffae', 2.4);
    } else if (ev === 'RADAR') {
      score += 800;
      audio.playExplosion();
      setToast(`${info} DESTROYED · +800`, '#ffca58', 2.4);
    } else if (ev === 'HIT') {
      setToast(`WARNING: ${info}`, '#ff5a5a', 1.6);
    }
  });

  if (phase === PHASES.SLALOM) {
    checkRingPassages(world, ac, (ring) => {
      score += 500;
      audio.playRing();
      setToast(`GATE ${ring.id} CLEARED · +500`, '#6ce8ff', 1.8);
    });
    checkSupplyDrops(world, ac, () => {
      score += 400;
      audio.playRing();
      setToast('SUPPLY DROP · +FUEL +AMMO +MSL', '#ffca58', 2.2);
    });
    if (world.rings.every((r) => r.cleared)) {
      phase = PHASES.INTERCEPT;
      spawnEnemyWave(combat, ac.pos, 3);
      setToast('PHASE 2: INTERCEPT BANDITS & RADARS', '#ffca58', 3.4);
    }
  } else if (phase === PHASES.INTERCEPT) {
    const aliveE = combat.enemies.filter((e) => e.alive).length;
    const aliveR = world.radars.filter((r) => r.alive).length;
    if (aliveE === 0 && aliveR === 0) {
      phase = PHASES.LANDING;
      setToast('PHASE 3: FINAL APPROACH TO RUNWAY 09', '#69ffae', 3.8);
    }
  }

  if (event === 'TOUCHDOWN') {
    audio.playTouchdown();
    score += ac.landingGrade ? ac.landingGrade.score : 600;
    recordSortie(score, ac.landingGrade ? ac.landingGrade.label : 'CLEAR LANDING');
    phase = PHASES.VICTORY;
    showEndOverlay(true);
  } else if (event === 'CRASH' || ac.hull <= 0) {
    audio.playExplosion();
    if (!ac.crashReason) ac.crashReason = 'COMBAT DAMAGE CRITICAL';
    recordSortie(score, null);
    phase = PHASES.CRASH;
    showEndOverlay(false);
  }

  audio.update(ac, combat, !paused, dt);
}

function renderFrame(dt, instantCam = false) {
  const cameraMode = CAMERAS[cameraModeIndex];
  const { camera, viewProj } = computeCameraRig(cameraMode, dt, instantCam);
  const papiColors = computePapiColors(ac);
  const weather = WEATHER_PRESETS[selectedWeatherId] || WEATHER_PRESETS.solstice;
  const fleet = AIRCRAFT_FLEET.find((f) => f.id === selectedAircraftId) || AIRCRAFT_FLEET[0];
  const state = {
    camera,
    viewProj,
    world,
    ac,
    combat,
    simTime,
    cameraMode,
    phase,
    score,
    papiColors,
    weather,
    aircraftId: fleet.id,
    aircraftName: fleet.name,
    missionText: describeMission(phase, world, combat, ac),
    toast,
  };
  renderer.render(state);
  hudCtx.save();
  const dpr = view3d.width / Math.max(1, window.innerWidth);
  hudCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  renderHud(hudCtx, window.innerWidth, window.innerHeight, state);
  hudCtx.restore();
}

function frameLoop(nowMs) {
  const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs;

  if (!shotParam) {
    accumulator += rawDt;
    while (accumulator >= SIM_STEP) {
      stepSimulation(SIM_STEP);
      accumulator -= SIM_STEP;
    }
  }
  renderFrame(rawDt, Boolean(shotParam));
  requestAnimationFrame(frameLoop);
}

// Deterministic scene staging for ?shot=canyon|dogfight|cockpit|approach|title
if (shotParam) {
  const staged = stageDeterministicShot(shotParam, { world, combat });
  ac = staged.ac;
  phase = staged.phase;
  if (staged.weatherId && !params.get('wx')) selectedWeatherId = staged.weatherId;
  if (staged.aircraftId && !params.get('ac')) selectedAircraftId = staged.aircraftId;
  cameraModeIndex = Math.max(0, CAMERAS.indexOf(staged.cameraMode));
  score = staged.score;
  toast = staged.toast;
  if (staged.overlay) showTitleOverlay();
  else hideOverlay();
  snapCamera();
  renderFrame(SIM_STEP, true);
  window.__GAME_READY__ = true;
} else {
  showTitleOverlay();
  snapCamera();
  window.__GAME_READY__ = true;
}

// Expose read-only diagnostic snapshot for automated verification
window.__FLIGHT_STATE__ = () => ({
  phase,
  camera: CAMERAS[cameraModeIndex],
  score,
  speed: Math.round(ac.speed),
  altitude: Math.round(ac.pos[1]),
  heading: Math.round(ac.headingDeg),
  fuel: Math.round(ac.fuel),
  hull: Math.round(ac.hull),
  gearDown: ac.gearDown,
  flaps: ac.flaps,
  ringsCleared: world.rings.filter((r) => r.cleared).length,
  kills: combat.kills,
  runwayX: RUNWAY.touchdownX,
});

requestAnimationFrame(frameLoop);
