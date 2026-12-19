// Native WebGL atmospheric renderer (zero external libraries, zero network).
// Renders golden-hour Rayleigh/Mie sky dome, lit archipelago canyon terrain,
// shimmering reflective ocean, runway/PAPI lights, volumetric cloud clusters,
// articulated VEX-7 Kestrel & R-19 Corvid jets, rings, missiles, flares, and trails.

import { WORLD } from './config.js';
import {
  buildAfterburnerCone,
  buildJetMesh,
  buildLandingGearMesh,
  buildMissileMesh,
  buildRadarBaseMesh,
  buildRingMesh,
  buildStructureMesh,
  buildUnitCubeMesh,
} from './aircraft-mesh.js';
import { m4FromPosQuatScale, m4Mul, qFromAxisAngle, qFromEulerYXZ, v3Norm } from './math.js';
import {
  buildCloudPuffGeometry,
  buildOceanGeometry,
  buildRunwayGeometry,
  buildTerrainGeometry,
} from './terrain-mesh.js';

const SKY_VS = `
attribute vec2 aPos;
varying vec2 vNdc;
void main() {
  vNdc = aPos;
  gl_Position = vec4(aPos, 0.9999, 1.0);
}`;

const SKY_FS = `
precision mediump float;
varying vec2 vNdc;
uniform vec3 uSunDir;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uCamFwd;
uniform float uTanHalfFov;
uniform float uAspect;
void main() {
  vec3 dir = normalize(uCamFwd + uCamRight * (vNdc.x * uTanHalfFov * uAspect) + uCamUp * (vNdc.y * uTanHalfFov));
  float h = clamp(dir.y, -0.15, 1.0);
  vec3 zenith = vec3(0.08, 0.24, 0.50);
  vec3 midSky = vec3(0.26, 0.52, 0.78);
  vec3 horizon = vec3(0.95, 0.67, 0.44);
  vec3 ground = vec3(0.14, 0.22, 0.30);

  vec3 col = mix(horizon, midSky, smoothstep(-0.02, 0.24, h));
  col = mix(col, zenith, smoothstep(0.18, 0.78, h));
  if (h < 0.0) col = mix(horizon, ground, smoothstep(0.0, -0.18, h));

  float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);
  // Broad warm golden-hour Mie haze around the sun
  col += vec3(1.0, 0.56, 0.24) * pow(sunCos, 6.0) * 0.46;
  col += vec3(1.0, 0.80, 0.52) * pow(sunCos, 42.0) * 0.55;
  // Crisp solar disc
  col += vec3(1.0, 0.98, 0.88) * smoothstep(0.9985, 0.9994, sunCos) * 1.8;

  // High-altitude wispy cirrus bands
  float band = sin(dir.x * 16.0 + dir.z * 7.0) * sin(dir.z * 13.0 - dir.x * 5.0);
  float cirrus = smoothstep(0.35, 0.85, band) * smoothstep(0.04, 0.26, h) * (1.0 - smoothstep(0.45, 0.85, h));
  col = mix(col, mix(vec3(1.0, 0.88, 0.78), vec3(1.0, 0.96, 0.94), 0.5), cirrus * 0.16);

  gl_FragColor = vec4(col, 1.0);
}`;

const LIT_VS = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec3 aColor;
uniform mat4 uViewProj;
uniform mat4 uModel;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec3 vColor;
void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(uModel) * aNormal);
  vColor = aColor;
  gl_Position = uViewProj * wp;
}`;

const LIT_FS = `
precision mediump float;
varying vec3 vNormal;
varying vec3 vWorldPos;
varying vec3 vColor;
uniform vec3 uSunDir;
uniform vec3 uCamPos;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform float uEmissive;
uniform float uSpecular;
uniform float uWaterMode;
uniform float uTime;
uniform float uAlpha;
uniform float uDetail;
void main() {
  vec3 N = normalize(vNormal);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 base = vColor;

  if (uDetail > 0.5) {
    // Low-frequency geological rock strata without regular aliasing / moire bands
    float warp = sin(vWorldPos.x * 0.0028 + vWorldPos.z * 0.0021) * 2.4 + cos(vWorldPos.z * 0.0052) * 1.1;
    float rockMask = smoothstep(0.14, 0.42, 1.0 - N.y);
    float strata = sin(vWorldPos.y * 0.11 + warp) * 0.055 * rockMask;
    float macro = sin(vWorldPos.x * 0.0075 - vWorldPos.z * 0.0068 + warp) * 0.035;
    base *= 1.0 + strata + macro;
    N = normalize(N + vec3(macro * 0.45, strata * 0.2, -macro * 0.35));
  }

  if (uWaterMode > 0.5) {
    // Animated ocean waves + sparkling solar reflection
    float w1 = sin(vWorldPos.x * 0.028 + uTime * 1.4) * cos(vWorldPos.z * 0.032 - uTime * 1.1);
    float w2 = sin((vWorldPos.x + vWorldPos.z) * 0.065 - uTime * 2.1);
    N = normalize(vec3((w1 + w2 * 0.5) * 0.055, 1.0, (w1 - w2 * 0.5) * 0.055));
    float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.2);
    vec3 deepCol = vec3(0.03, 0.18, 0.32);
    vec3 skyRefl = vec3(0.84, 0.68, 0.56);
    base = mix(deepCol, skyRefl, fresnel * 0.72);
  }

  float diff = max(dot(N, L), 0.0);
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(N, H), 0.0), uWaterMode > 0.5 ? 96.0 : 28.0) * uSpecular;

  // Warm key sun + cool sky hemisphere fill
  float hemi = N.y * 0.5 + 0.5;
  vec3 ambient = mix(vec3(0.20, 0.22, 0.28), vec3(0.42, 0.52, 0.66), hemi);
  vec3 sunColor = vec3(1.18, 0.92, 0.68);
  vec3 color = base * (ambient + diff * sunColor * 0.95) + vec3(1.0, 0.85, 0.64) * spec;

  if (uEmissive > 0.0) {
    color = mix(color, base * 1.45, uEmissive);
  }

  // Atmospheric distance fog blended toward golden horizon haze
  float dist = length(uCamPos - vWorldPos);
  float fog = 1.0 - exp(-dist * uFogDensity);
  fog = clamp(fog, 0.0, 0.92);
  vec3 finalCol = mix(color, uFogColor, fog);

  gl_FragColor = vec4(finalCol, uAlpha);
}`;

function compileShader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(s);
    gl.deleteShader(s);
    throw new Error(`Shader error: ${info}`);
  }
  return s;
}

function createProgram(gl, vsSrc, fsSrc) {
  const p = gl.createProgram();
  gl.attachShader(p, compileShader(gl, gl.VERTEX_SHADER, vsSrc));
  gl.attachShader(p, compileShader(gl, gl.FRAGMENT_SHADER, fsSrc));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(`Program link error: ${gl.getProgramInfoLog(p)}`);
  }
  return p;
}

function uploadMesh(gl, geo) {
  const posBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
  gl.bufferData(gl.ARRAY_BUFFER, geo.positions, gl.STATIC_DRAW);

  const normBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
  gl.bufferData(gl.ARRAY_BUFFER, geo.normals, gl.STATIC_DRAW);

  const colBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
  gl.bufferData(gl.ARRAY_BUFFER, geo.colors, gl.STATIC_DRAW);

  return { posBuf, normBuf, colBuf, count: geo.count };
}

export function createRenderer(canvas) {
  const gl =
    canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true }) ||
    canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: true });

  if (!gl) {
    throw new Error('WebGL context unavailable');
  }

  const skyProg = createProgram(gl, SKY_VS, SKY_FS);
  const litProg = createProgram(gl, LIT_VS, LIT_FS);

  const skyQuad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, skyQuad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  const meshes = {
    terrain: uploadMesh(gl, buildTerrainGeometry()),
    ocean: uploadMesh(gl, buildOceanGeometry()),
    runway: uploadMesh(gl, buildRunwayGeometry()),
    cloud: uploadMesh(gl, buildCloudPuffGeometry()),
    playerJet: uploadMesh(gl, buildJetMesh(false)),
    enemyJet: uploadMesh(gl, buildJetMesh(true)),
    gear: uploadMesh(gl, buildLandingGearMesh()),
    burner: uploadMesh(gl, buildAfterburnerCone()),
    ring: uploadMesh(gl, buildRingMesh()),
    tower: uploadMesh(gl, buildStructureMesh('tower')),
    hangar: uploadMesh(gl, buildStructureMesh('hangar')),
    beacon: uploadMesh(gl, buildStructureMesh('beacon')),
    radar: uploadMesh(gl, buildRadarBaseMesh()),
    missile: uploadMesh(gl, buildMissileMesh()),
    cube: uploadMesh(gl, buildUnitCubeMesh()),
  };

  const skyLocs = {
    aPos: gl.getAttribLocation(skyProg, 'aPos'),
    uSunDir: gl.getUniformLocation(skyProg, 'uSunDir'),
    uCamRight: gl.getUniformLocation(skyProg, 'uCamRight'),
    uCamUp: gl.getUniformLocation(skyProg, 'uCamUp'),
    uCamFwd: gl.getUniformLocation(skyProg, 'uCamFwd'),
    uTanHalfFov: gl.getUniformLocation(skyProg, 'uTanHalfFov'),
    uAspect: gl.getUniformLocation(skyProg, 'uAspect'),
  };

  const litLocs = {
    aPos: gl.getAttribLocation(litProg, 'aPos'),
    aNormal: gl.getAttribLocation(litProg, 'aNormal'),
    aColor: gl.getAttribLocation(litProg, 'aColor'),
    uViewProj: gl.getUniformLocation(litProg, 'uViewProj'),
    uModel: gl.getUniformLocation(litProg, 'uModel'),
    uSunDir: gl.getUniformLocation(litProg, 'uSunDir'),
    uCamPos: gl.getUniformLocation(litProg, 'uCamPos'),
    uFogColor: gl.getUniformLocation(litProg, 'uFogColor'),
    uFogDensity: gl.getUniformLocation(litProg, 'uFogDensity'),
    uEmissive: gl.getUniformLocation(litProg, 'uEmissive'),
    uSpecular: gl.getUniformLocation(litProg, 'uSpecular'),
    uWaterMode: gl.getUniformLocation(litProg, 'uWaterMode'),
    uTime: gl.getUniformLocation(litProg, 'uTime'),
    uAlpha: gl.getUniformLocation(litProg, 'uAlpha'),
    uDetail: gl.getUniformLocation(litProg, 'uDetail'),
  };

  const identity = m4FromPosQuatScale([0, 0, 0], [0, 0, 0, 1], [1, 1, 1]);
  const sunDir = v3Norm(WORLD.sunDir);
  const fogColor = [0.76, 0.62, 0.50];

  function bindAndDraw(mesh, modelMat, opts = {}) {
    gl.uniformMatrix4fv(litLocs.uModel, false, modelMat);
    gl.uniform1f(litLocs.uEmissive, opts.emissive ?? 0.0);
    gl.uniform1f(litLocs.uSpecular, opts.specular ?? 0.08);
    gl.uniform1f(litLocs.uWaterMode, opts.water ? 1.0 : 0.0);
    gl.uniform1f(litLocs.uAlpha, opts.alpha ?? 1.0);
    gl.uniform1f(litLocs.uDetail, opts.detail ? 1.0 : 0.0);

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.posBuf);
    gl.enableVertexAttribArray(litLocs.aPos);
    gl.vertexAttribPointer(litLocs.aPos, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normBuf);
    gl.enableVertexAttribArray(litLocs.aNormal);
    gl.vertexAttribPointer(litLocs.aNormal, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.colBuf);
    gl.enableVertexAttribArray(litLocs.aColor);
    gl.vertexAttribPointer(litLocs.aColor, 3, gl.FLOAT, false, 0, 0);

    gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }

  function tintCubeDraw(pos, quat, scale, color, emissive = 0.85, alpha = 1.0) {
    // Small fast draw using constant vertex color override via attribute disabled state
    const model = m4FromPosQuatScale(pos, quat, scale);
    gl.uniformMatrix4fv(litLocs.uModel, false, model);
    gl.uniform1f(litLocs.uEmissive, emissive);
    gl.uniform1f(litLocs.uSpecular, 0.0);
    gl.uniform1f(litLocs.uWaterMode, 0.0);
    gl.uniform1f(litLocs.uAlpha, alpha);
    gl.uniform1f(litLocs.uDetail, 0.0);

    gl.bindBuffer(gl.ARRAY_BUFFER, meshes.cube.posBuf);
    gl.enableVertexAttribArray(litLocs.aPos);
    gl.vertexAttribPointer(litLocs.aPos, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, meshes.cube.normBuf);
    gl.enableVertexAttribArray(litLocs.aNormal);
    gl.vertexAttribPointer(litLocs.aNormal, 3, gl.FLOAT, false, 0, 0);

    gl.disableVertexAttribArray(litLocs.aColor);
    gl.vertexAttrib3f(litLocs.aColor, color[0], color[1], color[2]);

    gl.drawArrays(gl.TRIANGLES, 0, meshes.cube.count);
    gl.enableVertexAttribArray(litLocs.aColor);
  }

  function resize(width, height) {
    canvas.width = width;
    canvas.height = height;
    gl.viewport(0, 0, width, height);
  }

  function render(state) {
    const { camera, viewProj, world, ac, combat, simTime, cameraMode, papiColors } = state;
    const width = canvas.width;
    const height = canvas.height;
    const aspect = width / Math.max(1, height);

    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(fogColor[0], fogColor[1], fogColor[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 1. Sky Dome
    gl.depthMask(false);
    gl.useProgram(skyProg);
    gl.bindBuffer(gl.ARRAY_BUFFER, skyQuad);
    gl.enableVertexAttribArray(skyLocs.aPos);
    gl.vertexAttribPointer(skyLocs.aPos, 2, gl.FLOAT, false, 0, 0);
    gl.uniform3fv(skyLocs.uSunDir, sunDir);
    gl.uniform3fv(skyLocs.uCamRight, camera.right);
    gl.uniform3fv(skyLocs.uCamUp, camera.up);
    gl.uniform3fv(skyLocs.uCamFwd, camera.forward);
    gl.uniform1f(skyLocs.uTanHalfFov, Math.tan(camera.fovRad * 0.5));
    gl.uniform1f(skyLocs.uAspect, aspect);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);

    // 2. Lit 3D Scene
    gl.useProgram(litProg);
    gl.uniformMatrix4fv(litLocs.uViewProj, false, viewProj);
    gl.uniform3fv(litLocs.uSunDir, sunDir);
    gl.uniform3fv(litLocs.uCamPos, camera.pos);
    gl.uniform3fv(litLocs.uFogColor, fogColor);
    gl.uniform1f(litLocs.uFogDensity, 0.000145);
    gl.uniform1f(litLocs.uTime, simTime);

    // Ocean, Terrain, Runway
    gl.disable(gl.BLEND);
    bindAndDraw(meshes.ocean, identity, { water: true, specular: 0.78 });
    bindAndDraw(meshes.terrain, identity, { specular: 0.04, detail: true });
    bindAndDraw(meshes.runway, identity, { specular: 0.16 });

    // Airbase buildings
    for (const s of world.structures) {
      const m = meshes[s.kind] || meshes.hangar;
      bindAndDraw(m, m4FromPosQuatScale(s.pos, [0, 0, 0, 1], s.scale), { specular: 0.16 });
    }

    // Coastal Radar stations
    for (const r of world.radars) {
      if (!r.alive) continue;
      const rq = qFromAxisAngle([0, 1, 0], r.spin);
      bindAndDraw(meshes.radar, m4FromPosQuatScale(r.pos, rq, [1.6, 1.6, 1.6]), { specular: 0.28, emissive: 0.08 });
      // Pulsing threat beacon on top
      const pulse = 0.55 + 0.45 * Math.sin(simTime * 5 + r.id);
      tintCubeDraw([r.pos[0], r.pos[1] + 38, r.pos[2]], [0, 0, 0, 1], [4.5, 4.5, 4.5], [1.0, 0.16 + pulse * 0.15, 0.12], 0.95);
    }

    // Runway lights & approach strobes (compact low-profile beacons)
    for (const lt of world.lights) {
      let col = lt.color;
      let sz = lt.size * 0.72;
      if (lt.strobe) {
        const wave = ((simTime * 3.5) % 10);
        const lit = Math.abs(wave - (10 - lt.strobe)) < 0.85;
        col = lit ? [1.0, 1.0, 1.0] : [0.95, 0.88, 0.56];
        sz = lit ? 2.4 : 1.5;
      }
      tintCubeDraw(lt.pos, [0, 0, 0, 1], [sz, sz * 0.65, sz], col, 0.95);
    }

    // 4-light PAPI glide-slope indicator bar
    for (let i = 0; i < world.papi.length; i += 1) {
      const p = world.papi[i];
      const isWhite = papiColors ? papiColors[i] === 'WHITE' : i < 2;
      tintCubeDraw(p.pos, [0, 0, 0, 1], [5.8, 4.4, 5.8], isWhite ? [1.0, 0.98, 0.90] : [1.0, 0.14, 0.12], 1.0);
    }

    // Slalom target rings
    for (const ring of world.rings) {
      if (ring.cleared) continue;
      const rq = qFromEulerYXZ(ring.heading, 0, simTime * 0.35 + ring.id * 0.5);
      bindAndDraw(meshes.ring, m4FromPosQuatScale(ring.pos, rq, [1, 1, 1]), { emissive: 0.72, specular: 0.35 });
    }

    // Clouds (soft sunlit drift)
    for (const cl of world.clouds) {
      const cq = qFromAxisAngle([0, 1, 0], cl.rot);
      bindAndDraw(meshes.cloud, m4FromPosQuatScale(cl.pos, cq, cl.scale), { emissive: 0.24, specular: 0.0 });
    }

    // Player aircraft (hidden in cockpit camera so view stays clean)
    if (cameraMode !== 'COCKPIT') {
      const pModel = m4FromPosQuatScale(ac.pos, ac.quat, [1, 1, 1]);
      bindAndDraw(meshes.playerJet, pModel, { specular: 0.42, emissive: 0.04 });
      if (ac.gearDown) {
        bindAndDraw(meshes.gear, pModel, { specular: 0.22 });
      }
      if (ac.throttle > 0.25 && ac.fuel > 0) {
        const len = 0.52 + ac.throttle * 0.65 + (ac.afterburner ? 0.95 : 0) + Math.sin(simTime * 42) * 0.1;
        const abModel = m4Mul(pModel, m4FromPosQuatScale([0, 0, 6.72], [0, 0, 0, 1], [0.88, 0.88, len]));
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        bindAndDraw(meshes.burner, abModel, { emissive: 0.98, specular: 0.0, alpha: 0.84 });
        gl.disable(gl.BLEND);
      }
    }

    // AI Adversary jets (R-19 Corvid)
    for (const e of combat.enemies) {
      if (!e.alive) continue;
      const eModel = m4FromPosQuatScale(e.pos, e.quat, [1.22, 1.22, 1.22]);
      bindAndDraw(meshes.enemyJet, eModel, { specular: 0.42, emissive: 0.1 });
      const eAb = m4Mul(eModel, m4FromPosQuatScale([0, 0, 6.72], [0, 0, 0, 1], [0.9, 0.9, 1.25]));
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      bindAndDraw(meshes.burner, eAb, { emissive: 0.95, specular: 0.0, alpha: 0.82 });
      gl.disable(gl.BLEND);
    }

    // Projectiles (cannon tracers)
    for (const pr of combat.projectiles) {
      const dirYaw = Math.atan2(-pr.vel[0], -pr.vel[2]);
      const dirPitch = Math.asin(Math.max(-1, Math.min(1, pr.vel[1] / (Math.hypot(pr.vel[0], pr.vel[1], pr.vel[2]) || 1))));
      tintCubeDraw(pr.pos, qFromEulerYXZ(dirYaw, dirPitch, 0), [0.55, 0.55, 22.0], pr.color, 1.0);
    }

    // Active IR Missiles
    for (const ms of combat.missiles) {
      const dirYaw = Math.atan2(-ms.vel[0], -ms.vel[2]);
      const dirPitch = Math.asin(Math.max(-1, Math.min(1, ms.vel[1] / (Math.hypot(ms.vel[0], ms.vel[1], ms.vel[2]) || 1))));
      const mModel = m4FromPosQuatScale(ms.pos, qFromEulerYXZ(dirYaw, dirPitch, 0), [1.9, 1.9, 1.9]);
      bindAndDraw(meshes.missile, mModel, { emissive: 0.55 });
    }

    // Decoy flares
    for (const fl of combat.flares) {
      tintCubeDraw(fl.pos, [0, 0, 0, 1], [2.4, 2.4, 2.4], [1.0, 0.95, 0.72], 1.0);
    }

    // Translucent contrails & smoke / explosion particles (depth-write off so they never block cleanly)
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const tr of combat.trails) {
      const alpha = Math.max(0, tr.life / tr.maxLife);
      const sz = tr.size * (0.55 + (1 - alpha) * 0.85);
      // Skip particles directly inside the camera lens
      const dCam = Math.hypot(tr.pos[0] - camera.pos[0], tr.pos[1] - camera.pos[1], tr.pos[2] - camera.pos[2]);
      if (dCam < 18) continue;
      tintCubeDraw(tr.pos, [0, 0, 0, 1], [sz, sz * 0.7, sz * 2.2], tr.color, 0.72, alpha * 0.42);
    }
    for (const pt of combat.particles) {
      const alpha = Math.max(0, pt.life / pt.maxLife);
      const sz = pt.size * (0.45 + (1 - alpha) * 1.1);
      tintCubeDraw(pt.pos, [0, 0, 0, 1], [sz, sz, sz], pt.color, pt.color[0] > 0.6 ? 0.95 : 0.2, alpha * 0.78);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  return { resize, render };
}
