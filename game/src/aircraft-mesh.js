// Procedural 3D meshes for original aircraft (VEX-7 Kestrel & R-19 Corvid),
// slalom target rings, airbase structures, coastal radar stations, and ordnance.

import { v3Cross, v3Norm, v3Sub } from './math.js';

function meshAcc() {
  const positions = [];
  const normals = [];
  const colors = [];

  const tri = (a, b, c, col) => {
    const n = v3Norm(v3Cross(v3Sub(b, a), v3Sub(c, a)));
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    normals.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
    colors.push(col[0], col[1], col[2], col[0], col[1], col[2], col[0], col[1], col[2]);
  };

  const quad = (a, b, c, d, col) => {
    tri(a, b, c, col);
    tri(a, c, d, col);
  };

  const box = (cx, cy, cz, hx, hy, hz, col) => {
    const x0 = cx - hx, x1 = cx + hx;
    const y0 = cy - hy, y1 = cy + hy;
    const z0 = cz - hz, z1 = cz + hz;
    quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], col); // top
    quad([x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], col); // bottom
    quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], col); // +z
    quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], col); // -z
    quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], col); // +x
    quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], col); // -x
  };

  // Lofted fuselage segment between two rectangular-beveled rings at z0 (front) and z1 (rear)
  const prismRing = (r0, r1, colTop, colSide, colBot) => {
    for (let i = 0; i < r0.length; i += 1) {
      const ni = (i + 1) % r0.length;
      const ny = (r0[i][1] + r0[ni][1]) * 0.5;
      const col = ny > 0.2 ? colTop : ny < -0.2 ? colBot : colSide;
      quad(r0[i], r0[ni], r1[ni], r1[i], col);
    }
  };

  const cylinderZ = (cx, cy, z0, z1, rad0, rad1, segs, col) => {
    for (let i = 0; i < segs; i += 1) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const p0 = [cx + Math.cos(a0) * rad0, cy + Math.sin(a0) * rad0, z0];
      const p1 = [cx + Math.cos(a1) * rad0, cy + Math.sin(a1) * rad0, z0];
      const p2 = [cx + Math.cos(a1) * rad1, cy + Math.sin(a1) * rad1, z1];
      const p3 = [cx + Math.cos(a0) * rad1, cy + Math.sin(a0) * rad1, z1];
      quad(p0, p1, p2, p3, col);
    }
  };

  const wingPanel = (rootLead, rootTrail, tipLead, tipTrail, thick, colTop, colBot) => {
    const u = [0, thick, 0];
    const d = [0, -thick * 0.55, 0];
    const add = (p, o) => [p[0] + o[0], p[1] + o[1], p[2] + o[2]];
    const rlT = add(rootLead, u), rtT = add(rootTrail, u), tlT = add(tipLead, u), ttT = add(tipTrail, u);
    const rlB = add(rootLead, d), rtB = add(rootTrail, d), tlB = add(tipLead, d), ttB = add(tipTrail, d);
    quad(rlT, tlT, ttT, rtT, colTop);
    quad(rlB, rtB, ttB, tlB, colBot);
    quad(rlB, tlB, tlT, rlT, colTop); // leading edge
    quad(rtT, ttT, ttB, rtB, colBot); // trailing edge
    quad(tlB, ttB, ttT, tlT, colTop); // tip cap
  };

  return {
    tri,
    quad,
    box,
    prismRing,
    cylinderZ,
    wingPanel,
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

function octRing(z, rx, ryTop, ryBot, cy = 0) {
  return [
    [0, cy + ryTop, z],
    [rx * 0.72, cy + ryTop * 0.72, z],
    [rx, cy, z],
    [rx * 0.72, cy - ryBot * 0.72, z],
    [0, cy - ryBot, z],
    [-rx * 0.72, cy - ryBot * 0.72, z],
    [-rx, cy, z],
    [-rx * 0.72, cy + ryTop * 0.72, z],
  ];
}

export function buildJetMesh(isEnemy = false) {
  const m = meshAcc();
  // Distinct original colorways: VEX-7 Kestrel (slate steel + amber-orange squadron trim)
  // vs R-19 Corvid (obsidian graphite + crimson aggressor markings)
  const hullTop = isEnemy ? [0.16, 0.17, 0.21] : [0.42, 0.49, 0.57];
  const hullSide = isEnemy ? [0.22, 0.22, 0.26] : [0.58, 0.64, 0.71];
  const hullBot = isEnemy ? [0.26, 0.26, 0.30] : [0.76, 0.80, 0.84];
  const accent = isEnemy ? [0.88, 0.18, 0.20] : [0.96, 0.50, 0.12];
  const darkMetal = [0.11, 0.13, 0.16];
  const canopyCol = isEnemy ? [0.78, 0.24, 0.18] : [0.18, 0.56, 0.78];

  // Nose cone (aircraft faces -Z)
  const noseTip = [0, -0.08, -7.8];
  const rNose = octRing(-5.6, 0.48, 0.42, 0.36, -0.02);
  for (let i = 0; i < rNose.length; i += 1) {
    const ni = (i + 1) % rNose.length;
    m.tri(noseTip, rNose[ni], rNose[i], isEnemy ? [0.82, 0.16, 0.18] : darkMetal);
  }

  // Main lofted fuselage sections
  const rFwd = octRing(-3.0, 0.84, 0.68, 0.54, 0.02);
  const rMid = octRing(0.4, 1.18, 0.78, 0.62, 0.04);
  const rAft = octRing(4.2, 1.10, 0.66, 0.52, 0.04);
  const rTail = octRing(6.1, 0.92, 0.52, 0.44, 0.02);
  m.prismRing(rNose, rFwd, hullTop, hullSide, hullBot);
  m.prismRing(rFwd, rMid, hullTop, hullSide, hullBot);
  m.prismRing(rMid, rAft, hullTop, hullSide, hullBot);
  m.prismRing(rAft, rTail, hullTop, hullSide, hullBot);

  // Spine fairing
  m.box(0, 0.74, 1.4, 0.36, 0.24, 2.75, hullTop);
  m.box(0, 0.92, 2.6, 0.18, 0.08, 1.5, accent);

  // Twin side air intakes
  for (const s of [-1, 1]) {
    m.box(s * 1.12, -0.10, -1.6, 0.36, 0.38, 1.85, hullSide);
    m.box(s * 1.12, -0.10, -3.48, 0.30, 0.30, 0.08, darkMetal);
    m.box(s * 1.48, 0.02, -1.1, 0.06, 0.10, 1.35, accent);
  }

  // Bubble canopy
  const c0 = octRing(-4.1, 0.30, 0.32, 0.06, 0.48);
  const c1 = octRing(-2.6, 0.54, 0.66, 0.08, 0.64);
  const c2 = octRing(-0.7, 0.46, 0.50, 0.08, 0.58);
  m.prismRing(c0, c1, canopyCol, canopyCol, darkMetal);
  m.prismRing(c1, c2, canopyCol, canopyCol, darkMetal);
  // Canopy bow frame
  m.box(0, 1.14, -2.55, 0.34, 0.04, 0.06, darkMetal);

  // Swept delta main wings + bright squadron tip stripes
  for (const s of [-1, 1]) {
    m.wingPanel([s * 1.1, 0.08, -1.2], [s * 1.1, 0.02, 3.8], [s * 5.9, 0.02, 2.4], [s * 5.9, -0.02, 3.95], 0.14, hullTop, hullBot);
    // Leading-edge / tip squadron stripe
    m.wingPanel([s * 4.5, 0.05, 1.3], [s * 4.5, 0.0, 3.9], [s * 6.05, 0.02, 2.45], [s * 6.05, -0.02, 4.0], 0.13, accent, accent);
    // Wingtip missile rail & slender IR missile
    m.box(s * 6.18, -0.02, 3.15, 0.06, 0.06, 1.1, darkMetal);
    m.cylinderZ(s * 6.18, -0.14, 1.9, 4.3, 0.09, 0.09, 6, [0.92, 0.94, 0.96]);
    m.box(s * 6.18, -0.14, 4.1, 0.22, 0.03, 0.20, accent);

    // Forward canards (signature silhouette for VEX-7 Kestrel)
    if (!isEnemy) {
      m.wingPanel([s * 0.85, 0.18, -4.1], [s * 0.85, 0.14, -2.65], [s * 2.45, 0.22, -2.9], [s * 2.45, 0.18, -2.1], 0.08, accent, hullBot);
    }

    // Horizontal tail stabilizers
    m.wingPanel([s * 0.95, 0.10, 4.0], [s * 0.95, 0.04, 5.9], [s * 3.15, 0.06, 5.25], [s * 3.15, 0.02, 6.25], 0.09, hullTop, hullBot);

    // Canted twin vertical tails with accent flash
    const baseTail = [
      [s * 0.88, 0.44, 3.4],
      [s * 0.88, 0.44, 6.0],
      [s * 1.92, 2.55, 6.65],
      [s * 1.92, 2.55, 5.3],
    ];
    const baseTailIn = baseTail.map((p) => [p[0] - s * 0.12, p[1], p[2]]);
    m.quad(baseTail[0], baseTail[1], baseTail[2], baseTail[3], hullTop);
    m.quad(baseTailIn[3], baseTailIn[2], baseTailIn[1], baseTailIn[0], hullSide);
    // Bright fin tip accent
    m.quad(
      [s * 1.62, 1.95, 4.75],
      [s * 1.62, 1.95, 6.42],
      [s * 1.95, 2.58, 6.68],
      [s * 1.95, 2.58, 5.32],
      accent,
    );

    // Twin engine exhaust nozzles
    m.cylinderZ(s * 0.56, 0.02, 6.0, 6.85, 0.39, 0.34, 10, darkMetal);
    m.cylinderZ(s * 0.56, 0.02, 6.25, 6.82, 0.29, 0.27, 10, [1.0, 0.58, 0.18]);
  }

  // Wingtip navigation lights (left red, right green)
  m.box(-6.08, 0.12, 2.6, 0.14, 0.09, 0.22, [1.0, 0.18, 0.16]);
  m.box(6.08, 0.12, 2.6, 0.14, 0.09, 0.22, [0.18, 1.0, 0.42]);

  return m.build();
}

export function buildLandingGearMesh() {
  const m = meshAcc();
  const strut = [0.72, 0.75, 0.78];
  const tire = [0.08, 0.09, 0.10];
  // Nose gear
  m.box(0, -1.05, -3.7, 0.07, 0.75, 0.07, strut);
  m.box(0, -1.85, -3.7, 0.18, 0.26, 0.26, tire);
  // Main gears
  for (const s of [-1, 1]) {
    m.box(s * 1.45, -1.0, 1.4, 0.09, 0.72, 0.09, strut);
    m.box(s * 1.45, -1.78, 1.4, 0.24, 0.34, 0.34, tire);
  }
  return m.build();
}

export function buildAfterburnerCone() {
  const m = meshAcc();
  for (const s of [-1, 1]) {
    const cx = s * 0.56;
    m.cylinderZ(cx, 0.02, 0, 3.6, 0.30, 0.03, 10, [1.0, 0.78, 0.30]);
    m.cylinderZ(cx, 0.02, 0, 2.1, 0.20, 0.04, 10, [0.72, 0.92, 1.0]);
  }
  return m.build();
}

export function buildRingMesh() {
  const m = meshAcc();
  const segs = 28;
  const majorR = 42;
  const minorR = 2.6;
  const ringColA = [0.16, 0.96, 0.92];
  const ringColB = [1.0, 0.72, 0.18];

  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const col = i % 2 === 0 ? ringColA : ringColB;
    const sides = 6;
    for (let j = 0; j < sides; j += 1) {
      const b0 = (j / sides) * Math.PI * 2;
      const b1 = ((j + 1) / sides) * Math.PI * 2;
      const pt = (a, b) => [
        (majorR + Math.cos(b) * minorR) * Math.cos(a),
        (majorR + Math.cos(b) * minorR) * Math.sin(a),
        Math.sin(b) * minorR,
      ];
      m.quad(pt(a0, b0), pt(a1, b0), pt(a1, b1), pt(a0, b1), col);
    }
  }
  // 4 cardinal chevron pylons pointing inward
  for (let k = 0; k < 4; k += 1) {
    const ang = (k / 4) * Math.PI * 2;
    const cx = Math.cos(ang) * (majorR - 5.2);
    const cy = Math.sin(ang) * (majorR - 5.2);
    m.box(cx, cy, 0, 2.2, 2.2, 2.2, [1.0, 0.92, 0.45]);
  }
  return m.build();
}

export function buildStructureMesh(kind) {
  const m = meshAcc();
  if (kind === 'tower') {
    m.box(0, 0.35, 0, 0.32, 0.35, 0.32, [0.76, 0.78, 0.80]);
    m.box(0, 0.76, 0, 0.50, 0.14, 0.50, [0.22, 0.58, 0.74]); // glass cab
    m.box(0, 0.93, 0, 0.54, 0.05, 0.54, [0.85, 0.25, 0.18]); // roof rim
    m.box(0, 1.08, 0, 0.04, 0.14, 0.04, [1.0, 0.25, 0.20]); // mast
  } else if (kind === 'hangar') {
    m.box(0, 0.42, 0, 0.5, 0.42, 0.5, [0.68, 0.71, 0.74]);
    m.box(0, 0.86, 0, 0.54, 0.06, 0.54, [0.30, 0.35, 0.42]);
    m.box(0, 0.32, 0.51, 0.38, 0.32, 0.02, [0.16, 0.20, 0.25]); // hangar bay door
    m.box(0, 0.78, 0.52, 0.50, 0.05, 0.02, [0.96, 0.52, 0.14]); // trim stripe
  } else {
    // beacon
    m.box(0, 0.45, 0, 0.14, 0.45, 0.14, [0.86, 0.86, 0.86]);
    m.box(0, 0.95, 0, 0.22, 0.12, 0.22, [1.0, 0.82, 0.22]);
  }
  return m.build();
}

export function buildRadarBaseMesh() {
  const m = meshAcc();
  m.box(0, 6, 0, 10, 6, 10, [0.46, 0.48, 0.42]);
  m.box(0, 14, 0, 5, 4, 5, [0.76, 0.26, 0.20]);
  m.box(0, 18, 0, 14, 3.2, 2.2, [0.92, 0.94, 0.96]); // wide radar dish bar
  m.box(0, 21, 0, 12, 0.6, 1.2, [1.0, 0.32, 0.18]);
  return m.build();
}

export function buildMissileMesh() {
  const m = meshAcc();
  m.cylinderZ(0, 0, -2.0, 2.0, 0.18, 0.18, 6, [0.95, 0.96, 0.98]);
  m.cylinderZ(0, 0, -2.7, -2.0, 0.02, 0.18, 6, [0.95, 0.26, 0.18]);
  m.box(0, 0, 1.5, 0.55, 0.05, 0.45, [0.96, 0.62, 0.16]);
  m.box(0, 0, 1.5, 0.05, 0.55, 0.45, [0.96, 0.62, 0.16]);
  return m.build();
}

export function buildUnitCubeMesh() {
  const m = meshAcc();
  m.box(0, 0, 0, 0.5, 0.5, 0.5, [1, 1, 1]);
  return m.build();
}

export function buildHalcyonMesh() {
  const m = meshAcc();
  const hull = [0.90, 0.92, 0.94];
  const teal = [0.10, 0.52, 0.60];
  const amber = [0.96, 0.60, 0.14];
  const dark = [0.14, 0.16, 0.20];
  const glass = [0.22, 0.58, 0.78];

  m.prismRing(octRing(-6.6, 0.55, 0.42, 0.40, 0), octRing(-3.8, 1.05, 0.86, 0.68, 0.1), hull, hull, teal);
  m.prismRing(octRing(-3.8, 1.05, 0.86, 0.68, 0.1), octRing(2.8, 1.08, 0.88, 0.68, 0.12), hull, hull, teal);
  m.prismRing(octRing(2.8, 1.08, 0.88, 0.68, 0.12), octRing(6.8, 0.46, 0.48, 0.36, 0.25), hull, teal, dark);
  m.box(0, 0.85, -3.9, 0.82, 0.44, 0.9, glass);
  // High straight utility wing + twin nacelles + wingtip floats
  for (const s of [-1, 1]) {
    m.wingPanel([s * 0.9, 0.98, -1.6], [s * 0.9, 0.94, 0.8], [s * 8.4, 1.04, -1.0], [s * 8.4, 1.0, 0.65], 0.18, hull, teal);
    m.wingPanel([s * 6.8, 1.02, -1.1], [s * 6.8, 0.98, 0.68], [s * 8.5, 1.04, -1.0], [s * 8.5, 1.0, 0.66], 0.19, amber, amber);
    m.cylinderZ(s * 3.1, 0.78, -2.5, 0.9, 0.42, 0.34, 8, dark);
    m.box(s * 3.1, 0.78, -2.6, 1.35, 0.08, 0.08, amber); // spinning prop blur bar
    // Twin seaplane pontoons
    m.box(s * 2.1, -1.55, -0.5, 0.38, 0.32, 3.6, hull);
    m.box(s * 2.1, -1.78, -0.5, 0.34, 0.12, 3.4, teal);
    m.box(s * 1.45, -0.82, -1.1, 0.08, 0.72, 0.12, dark);
    m.box(s * 1.45, -0.82, 1.1, 0.08, 0.72, 0.12, dark);
    m.wingPanel([s * 0.4, 0.55, 5.2], [s * 0.4, 0.50, 6.7], [s * 3.0, 0.56, 5.6], [s * 3.0, 0.52, 6.7], 0.10, hull, teal);
  }
  m.quad([0, 0.65, 4.6], [0, 0.65, 6.9], [0, 3.0, 7.2], [0, 3.0, 5.8], amber);
  m.box(-8.5, 1.08, -0.2, 0.16, 0.10, 0.24, [1, 0.18, 0.16]);
  m.box(8.5, 1.08, -0.2, 0.16, 0.10, 0.24, [0.18, 1, 0.42]);
  return m.build();
}

export function buildPeregrineMesh() {
  const m = meshAcc();
  const top = [0.94, 0.95, 0.97];
  const side = [0.16, 0.24, 0.40];
  const gold = [0.98, 0.72, 0.14];
  const dark = [0.10, 0.12, 0.15];
  const nose = [0, -0.05, -8.3];
  const r0 = octRing(-5.6, 0.44, 0.36, 0.32, 0);
  for (let i = 0; i < r0.length; i += 1) m.tri(nose, r0[(i + 1) % 8], r0[i], gold);
  m.prismRing(r0, octRing(-1.8, 0.88, 0.62, 0.46, 0.04), top, side, side);
  m.prismRing(octRing(-1.8, 0.88, 0.62, 0.46, 0.04), octRing(5.4, 0.92, 0.54, 0.42, 0.04), top, side, dark);
  m.prismRing(octRing(-3.8, 0.34, 0.38, 0.08, 0.44), octRing(-1.2, 0.42, 0.52, 0.08, 0.52), [0.98, 0.72, 0.18], [0.22, 0.42, 0.68], dark);
  for (const s of [-1, 1]) {
    // Pure cropped delta wing with racing stripes
    m.wingPanel([s * 0.85, 0.04, -2.5], [s * 0.85, 0.0, 4.9], [s * 5.8, 0.0, 3.6], [s * 5.8, -0.02, 5.1], 0.12, top, side);
    m.wingPanel([s * 3.8, 0.06, 1.3], [s * 3.8, 0.02, 5.0], [s * 5.9, 0.02, 3.65], [s * 5.9, 0.0, 5.12], 0.13, gold, gold);
  }
  m.quad([0, 0.54, 2.2], [0, 0.54, 5.6], [0, 2.95, 6.4], [0, 2.95, 4.6], side);
  m.quad([0.04, 1.9, 3.8], [0.04, 1.9, 6.0], [0.04, 2.98, 6.42], [0.04, 2.98, 4.62], gold);
  m.cylinderZ(0, 0.02, 5.4, 6.4, 0.48, 0.42, 10, dark);
  m.cylinderZ(0, 0.02, 5.7, 6.38, 0.36, 0.34, 10, [1.0, 0.68, 0.22]);
  return m.build();
}

export function buildSupplyDropMesh() {
  const m = meshAcc();
  // Bright orange/white cargo crate beneath a crisp dome canopy parachute
  m.box(0, 0, 0, 4.5, 3.6, 4.5, [0.98, 0.52, 0.12]);
  m.box(0, 0, 0, 4.7, 0.9, 4.7, [0.96, 0.96, 0.98]);
  // Suspension lines
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      m.box(sx * 3.8, 7.2, sz * 3.8, 0.18, 6.2, 0.18, [0.92, 0.92, 0.92]);
    }
  }
  // Dome canopy panels
  const segs = 12;
  const r = 11.5;
  for (let i = 0; i < segs; i += 1) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const col = i % 2 === 0 ? [0.98, 0.98, 0.99] : [0.98, 0.36, 0.14];
    m.tri([0, 17.5, 0], [Math.cos(a1) * r, 12.6, Math.sin(a1) * r], [Math.cos(a0) * r, 12.6, Math.sin(a0) * r], col);
  }
  return m.build();
}
