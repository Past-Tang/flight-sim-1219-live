# Solstice Ridge: Vanguard

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Past-Tang/flight-sim-1219-live/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Past-Tang/flight-sim-1219-live/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

Original 100% offline 3D WebGL flight simulation and combat game built with zero external dependencies, zero CDNs, and deterministic seeded terrain and mission generation.

## Pilot the VEX-7 Kestrel

Execute a complete three-phase sortie over the sunlit alpine archipelago of Solstice Ridge:

1. **Canyon Slalom** — Thread glowing canyon rings between coastal spires and high alpine ridges while managing energy, airspeed, and fuel.
2. **Air & Radar Intercept** — Engage agile R-19 Corvid AI interceptors and coastal radar batteries using a 20 mm rotary cannon, IR lock-on missiles with lead prediction, and decoy flares.
3. **Runway 09 Final Approach** — Deploy flaps and landing gear, follow the 4-light PAPI glide slope and ILS localizer/glideslope crosshairs, and score a clean touchdown on the lighted coastal strip.

## Controls

- `W` / `S` or `ArrowUp` / `ArrowDown`: Pitch nose down / up
- `A` / `D` or `ArrowLeft` / `ArrowRight`: Roll left / right
- `Q` / `E`: Rudder yaw left / right
- `Mouse` (hold left/right drag or lock click): Precision stick steering
- `Shift` / `Ctrl` (or `=` / `-`): Throttle up / down
- `Tab`: Toggle afterburner
- `B`: Toggle airbrake
- `F`: Cycle flaps (0 / 1 / 2)
- `G`: Toggle landing gear
- `Space` / Left Click: Fire 20 mm cannon
- `M` / Right Click: Launch IR lock-on missile
- `X`: Deploy decoy flares
- `C`: Cycle camera (`CHASE` / `COCKPIT` / `WIDE`)
- `P`: Pause / resume
- `Enter`: Launch sortie / restart

## Architecture

- `game/index.html`, `game/styles.css` — Offline page shell and crisp cockpit/HUD styling.
- `game/src/math.js` — Deterministic PRNG (`mulberry32`), seeded noise, vectors, quaternions, matrices.
- `game/src/config.js` — Aerodynamic curves, aircraft specs, weapons, runway coordinates, phase constants.
- `game/src/aerodynamics.js` — 6-DOF flight dynamics: lift, induced & parasitic drag, AoA stall warning, G-load blackout, afterburner, airbrake, flaps, landing gear, fuel burn, and touchdown grading.
- `game/src/world.js` — Shared deterministic heightfield for Solstice Ridge archipelago, canyon rings, runway/PAPI lights, radar sites, hangars, and cloud clusters.
- `game/src/aircraft-mesh.js` — Procedural 3D meshes for the VEX-7 Kestrel, R-19 Corvid adversary, cockpit canopy/instrument panel, radar towers, hangars, control tower, target rings, and missiles.
- `game/src/terrain-mesh.js` — Elevated canyon/alpine terrain geometry with analytical normals, reflective ocean plane, runway markings, approach lights, and volumetric cloud layers.
- `game/src/renderer.js` — Native WebGL2/WebGL1 atmospheric renderer with Rayleigh/Mie sunset sky, directional sun & hemisphere lighting, water reflections, exponential aerial haze, trails, afterburner plumes, tracers, flares, and explosions.
- `game/src/hud.js` — Crisp vector aviation HUD (pitch ladder, bank arc, FPV, speed/altitude/heading tapes, missile lock diamond, lead pipper, ILS crosshairs, threat radar MFD, mission status, and cockpit gauges).
- `game/src/combat.js` — AI adversary state machine, ballistic cannon tracers, proportional-navigation IR missiles, decoy flare countermeasures, and ground radar targets.
- `game/src/audio.js` — Procedural Web Audio synthesizer (turbine hum, afterburner roar, wind, stall tone, lock tone, cannon burst, flare pop, touchdown chirp).
- `game/src/missions.js` — Three-phase sortie controller and deterministic `?shot=` scene staging.
- `game/src/input.js` — Keyboard and mouse flight stick / weapons input handling.
- `game/src/main.js` — Entrypoint, fixed-timestep simulation loop, camera rig, and screenshot hook.

## Local Run & Hand-in

```bash
node serve.ts
# Open http://localhost:8080

MAKEFUN_OUTPUT_DIR=out node main.ts
```

Licensed under the MIT License (`LICENSE`).

---

<sub>Entered on [make.fun](https://make.fun/?ref=e6t2yqk1&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
