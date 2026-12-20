// Procedural geometry builders for Solstice Ridge terrain, ocean, runway,
// approach markings, and layered volumetric cloud puffs.

import { RUNWAY, SEA_LEVEL, WORLD } from './config.js';
import { clamp, lerp, smoothstep } from './math.js';
import { terrainHeightAt, terrainNormalAt } from './world.js';

function createMeshBuilder() {
  const positions = [];
  const normals = [];
  const colors = [];
  return {
    tri(a, b, c, na, nb, nc, ca, cb, cc) {
      positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      normals.push(na[0], na[1], na[2], nb[0], nb[1], nb[2], nc[0], nc[1], nc[2]);
      colors.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
    },
    quad(a, b, c, d, n, col) {
      this.tri(a, b, c, n, n, n, col, col, col);
      this.tri(a, c, d, n, n, n, col, col, col);
    },
    build() {
      return {
        positions: new Float32Array(positions),
        normals: new Float32Array(normals),
        colors: new Float32Array(colors),
        count: positions.length / 3,
      };
    },
  };
}

function biomeColor(h, slope, x, z) {
  // Subtle deterministic tint variation across strata
  const strata = Math.sin(h * 0.14 + Math.sin(x * 0.002) * 1.4 + Math.cos(z * 0.002) * 1.2) * 0.04;
  // Runway plateau apron
  const onApron = Math.abs(x - RUNWAY.centerX) < RUNWAY.length * 0.5 + 160 && Math.abs(z - RUNWAY.centerZ) < RUNWAY.width * 0.5 + 190;
  if (onApron) return [0.32, 0.36, 0.25];

  if (h < SEA_LEVEL + 2.5) {
    return [0.68, 0.61, 0.46]; // warm sand shoal
  }
  if (slope > 0.44) {
    // Sunlit red-ochre canyon cliff rock with stratified bands
    const t = clamp((h - 40) / 360, 0, 1);
    return [
      clamp(0.56 - t * 0.10 + strata * 1.5, 0, 1),
      clamp(0.36 - t * 0.03 + strata, 0, 1),
      clamp(0.25 + t * 0.06 + strata * 0.6, 0, 1),
    ];
  }
  if (h < 78) {
    // Lush sunlit coastal meadow
    const t = smoothstep(4, 78, h);
    return [lerp(0.28, 0.22, t) + strata, lerp(0.46, 0.38, t) + strata, lerp(0.20, 0.18, t)];
  }
  if (h < 250) {
    // Alpine pine & warm sandstone transition
    const t = smoothstep(78, 250, h);
    return [lerp(0.22, 0.43, t) + strata, lerp(0.38, 0.34, t) + strata, lerp(0.18, 0.25, t)];
  }
  if (h < 390) {
    // Granite alpine rock
    const t = smoothstep(250, 390, h);
    return [lerp(0.43, 0.56, t) + strata, lerp(0.36, 0.53, t) + strata, lerp(0.32, 0.50, t)];
  }
  // Crisp sunlit snowcap peaks
  const snow = smoothstep(390, 465, h);
  return [lerp(0.58, 0.94, snow), lerp(0.56, 0.95, snow), lerp(0.54, 0.98, snow)];
}

export function buildTerrainGeometry() {
  const res = WORLD.terrainRes;
  const half = WORLD.halfSize;
  const step = WORLD.size / res;
  const count = (res + 1) * (res + 1);
  const heights = new Float32Array(count);
  const norms = new Float32Array(count * 3);
  const cols = new Float32Array(count * 3);

  for (let iz = 0; iz <= res; iz += 1) {
    const z = -half + iz * step;
    for (let ix = 0; ix <= res; ix += 1) {
      const x = -half + ix * step;
      const idx = iz * (res + 1) + ix;
      const h = terrainHeightAt(x, z);
      heights[idx] = h;
      const n = terrainNormalAt(x, z, 22);
      norms[idx * 3] = n[0];
      norms[idx * 3 + 1] = n[1];
      norms[idx * 3 + 2] = n[2];
      const slope = 1 - n[1];
      const c = biomeColor(h, slope, x, z);
      cols[idx * 3] = c[0];
      cols[idx * 3 + 1] = c[1];
      cols[idx * 3 + 2] = c[2];
    }
  }

  const positions = new Float32Array(res * res * 6 * 3);
  const normals = new Float32Array(res * res * 6 * 3);
  const colors = new Float32Array(res * res * 6 * 3);
  let p = 0;

  const pushVert = (idx, x, z) => {
    positions[p] = x;
    positions[p + 1] = heights[idx];
    positions[p + 2] = z;
    normals[p] = norms[idx * 3];
    normals[p + 1] = norms[idx * 3 + 1];
    normals[p + 2] = norms[idx * 3 + 2];
    colors[p] = cols[idx * 3];
    colors[p + 1] = cols[idx * 3 + 1];
    colors[p + 2] = cols[idx * 3 + 2];
    p += 3;
  };

  for (let iz = 0; iz < res; iz += 1) {
    const z0 = -half + iz * step;
    const z1 = z0 + step;
    for (let ix = 0; ix < res; ix += 1) {
      const x0 = -half + ix * step;
      const x1 = x0 + step;
      const i00 = iz * (res + 1) + ix;
      const i10 = i00 + 1;
      const i01 = i00 + (res + 1);
      const i11 = i01 + 1;

      pushVert(i00, x0, z0);
      pushVert(i01, x0, z1);
      pushVert(i10, x1, z0);

      pushVert(i10, x1, z0);
      pushVert(i01, x0, z1);
      pushVert(i11, x1, z1);
    }
  }

  return { positions, normals, colors, count: p / 3 };
}

export function buildOceanGeometry() {
  const s = 14000;
  const mb = createMeshBuilder();
  mb.quad(
    [-s, SEA_LEVEL, -s],
    [-s, SEA_LEVEL, s],
    [s, SEA_LEVEL, s],
    [s, SEA_LEVEL, -s],
    [0, 1, 0],
    [0.06, 0.24, 0.36],
  );
  return mb.build();
}

export function buildRunwayGeometry() {
  const mb = createMeshBuilder();
  const y = RUNWAY.elevation + 0.12;
  const yM = y + 0.08;
  const x0 = RUNWAY.centerX - RUNWAY.length * 0.5;
  const x1 = RUNWAY.centerX + RUNWAY.length * 0.5;
  const z0 = RUNWAY.centerZ - RUNWAY.width * 0.5;
  const z1 = RUNWAY.centerZ + RUNWAY.width * 0.5;
  const up = [0, 1, 0];

  // Asphalt deck
  mb.quad([x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0], up, [0.16, 0.17, 0.19]);

  // White side edge stripes
  const stripeW = 1.6;
  mb.quad([x0 + 8, yM, z0 + 1.8], [x0 + 8, yM, z0 + 1.8 + stripeW], [x1 - 8, yM, z0 + 1.8 + stripeW], [x1 - 8, yM, z0 + 1.8], up, [0.92, 0.94, 0.95]);
  mb.quad([x0 + 8, yM, z1 - 1.8 - stripeW], [x0 + 8, yM, z1 - 1.8], [x1 - 8, yM, z1 - 1.8], [x1 - 8, yM, z1 - 1.8 - stripeW], up, [0.92, 0.94, 0.95]);

  // Piano-key threshold markings on both ends
  for (let i = -3; i <= 3; i += 1) {
    if (i === 0) continue;
    const cz = RUNWAY.centerZ + i * 7.8;
    mb.quad([x0 + 18, yM, cz - 2.1], [x0 + 18, yM, cz + 2.1], [x0 + 62, yM, cz + 2.1], [x0 + 62, yM, cz - 2.1], up, [0.95, 0.95, 0.92]);
    mb.quad([x1 - 62, yM, cz - 2.1], [x1 - 62, yM, cz + 2.1], [x1 - 18, yM, cz + 2.1], [x1 - 18, yM, cz - 2.1], up, [0.95, 0.95, 0.92]);
  }

  // Touchdown aiming bars (amber/white)
  const tx = RUNWAY.touchdownX;
  mb.quad([tx - 32, yM, RUNWAY.centerZ - 18], [tx - 32, yM, RUNWAY.centerZ - 9], [tx + 32, yM, RUNWAY.centerZ - 9], [tx + 32, yM, RUNWAY.centerZ - 18], up, [0.95, 0.95, 0.92]);
  mb.quad([tx - 32, yM, RUNWAY.centerZ + 9], [tx - 32, yM, RUNWAY.centerZ + 18], [tx + 32, yM, RUNWAY.centerZ + 18], [tx + 32, yM, RUNWAY.centerZ + 9], up, [0.95, 0.95, 0.92]);

  // Painted crisp white "09" runway designation numerals facing west approach (-X)
  const numX = x0 + 82;
  const nCol = [0.96, 0.96, 0.93];
  const rect = (rx0, rx1, rz0, rz1) => mb.quad([rx0, yM, rz0], [rx0, yM, rz1], [rx1, yM, rz1], [rx1, yM, rz0], up, nCol);
  // Digit "0" (upper lane z < centerZ)
  const zA = RUNWAY.centerZ - 14;
  rect(numX, numX + 26, zA - 5, zA - 2.6);
  rect(numX, numX + 26, zA + 2.6, zA + 5);
  rect(numX, numX + 4.5, zA - 5, zA + 5);
  rect(numX + 21.5, numX + 26, zA - 5, zA + 5);
  // Digit "9" (lower lane z > centerZ)
  const zB = RUNWAY.centerZ + 14;
  rect(numX, numX + 26, zB + 2.6, zB + 5);
  rect(numX + 12, numX + 26, zB - 5, zB - 2.6);
  rect(numX, numX + 4.5, zB - 5, zB + 5);
  rect(numX + 12, numX + 16, zB - 5, zB + 5);
  rect(numX + 21.5, numX + 26, zB - 5, zB + 5);

  // Dashed centerline
  for (let x = x0 + 126; x < x1 - 96; x += 68) {
    mb.quad([x, yM, RUNWAY.centerZ - 1.2], [x, yM, RUNWAY.centerZ + 1.2], [x + 36, yM, RUNWAY.centerZ + 1.2], [x + 36, yM, RUNWAY.centerZ - 1.2], up, [0.96, 0.96, 0.92]);
  }

  // Parallel taxiway apron north of runway
  const t0 = RUNWAY.centerZ - 108;
  const t1 = RUNWAY.centerZ - 82;
  mb.quad([x0 + 180, y - 0.04, t0], [x0 + 180, y - 0.04, t1], [x1 - 240, y - 0.04, t1], [x1 - 240, y - 0.04, t0], up, [0.22, 0.23, 0.25]);
  // Taxiway connector ramps
  for (const cx of [x0 + 260, RUNWAY.centerX, x1 - 300]) {
    mb.quad([cx - 18, y - 0.02, t1], [cx - 18, y - 0.02, z0], [cx + 18, y - 0.02, z0], [cx + 18, y - 0.02, t1], up, [0.21, 0.22, 0.24]);
  }

  return mb.build();
}

export function buildCloudPuffGeometry() {
  const mb = createMeshBuilder();
  const puffs = [
    [0, 0.06, 0, 0.36, 0.34, 0.32],
    [-0.26, -0.05, 0.08, 0.28, 0.26, 0.26],
    [0.27, -0.04, -0.06, 0.30, 0.27, 0.25],
    [0.06, 0.20, 0.03, 0.25, 0.25, 0.23],
    [-0.14, 0.14, -0.14, 0.24, 0.23, 0.22],
    [0.16, 0.04, 0.18, 0.22, 0.20, 0.20],
  ];
  const lat = 7;
  const lon = 10;
  for (const [ox, oy, oz, rx, ry, rz] of puffs) {
    for (let i = 0; i < lat; i += 1) {
      const t0 = (i / lat) * Math.PI - Math.PI * 0.5;
      const t1 = ((i + 1) / lat) * Math.PI - Math.PI * 0.5;
      for (let j = 0; j < lon; j += 1) {
        const p0 = (j / lon) * Math.PI * 2;
        const p1 = ((j + 1) / lon) * Math.PI * 2;
        const pt = (t, p) => [
          ox + Math.cos(t) * Math.cos(p) * rx,
          oy + Math.sin(t) * ry,
          oz + Math.cos(t) * Math.sin(p) * rz,
        ];
        const a = pt(t0, p0), b = pt(t1, p0), c = pt(t1, p1), d = pt(t0, p1);
        const ny = (Math.sin(t0) + Math.sin(t1)) * 0.5;
        const shade = 0.68 + 0.32 * (ny * 0.5 + 0.5);
        const n = [Math.cos(t0) * Math.cos(p0) * 0.45, ny * 0.8 + 0.2, Math.cos(t0) * Math.sin(p0) * 0.45];
        const col = [
          clamp(lerp(0.68, 1.0, shade), 0, 1),
          clamp(lerp(0.64, 0.94, shade), 0, 1),
          clamp(lerp(0.72, 0.89, shade), 0, 1),
        ];
        mb.tri(a, b, c, n, n, n, col, col, col);
        mb.tri(a, c, d, n, n, n, col, col, col);
      }
    }
  }
  return mb.build();
}
