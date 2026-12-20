// Crisp vector aviation HUD, cockpit canopy & lit instrument panel,
// threat radar MFD, missile lock diamond, lead pipper, and ILS guidance.

import { AIRCRAFT, PHASES, RUNWAY } from './config.js';
import { clamp, projectToScreen, v3Dist } from './math.js';
import { computeLeadPoint } from './combat.js';

const HUD_GREEN = '#69ffae';
const HUD_AMBER = '#ffca58';
const HUD_RED = '#ff5a5a';
const HUD_CYAN = '#6ce8ff';
const FONT_MONO = 'ui-monospace, "Cascadia Mono", "Consolas", monospace';

function strokeGlow(ctx, drawFn, color = HUD_GREEN, lineWidth = 1.6) {
  ctx.save();
  ctx.strokeStyle = 'rgba(0, 12, 8, 0.55)';
  ctx.lineWidth = lineWidth + 2.4;
  ctx.beginPath();
  drawFn();
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  drawFn();
  ctx.stroke();
  ctx.restore();
}

function drawTextShadow(ctx, text, x, y, color = HUD_GREEN, align = 'left', font = `700 13px ${FONT_MONO}`) {
  ctx.save();
  ctx.font = font;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(4, 12, 16, 0.72)';
  ctx.fillText(text, x + 1, y + 1);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawCompassTape(ctx, w, headingDeg, wpHeadingDeg) {
  const cx = w * 0.5;
  const y = 34;
  const span = 290;
  const pxPerDeg = span / 90;

  ctx.save();
  ctx.fillStyle = 'rgba(6, 16, 22, 0.42)';
  ctx.fillRect(cx - span * 0.5 - 12, y - 16, span + 24, 30);
  ctx.strokeStyle = 'rgba(105, 255, 174, 0.45)';
  ctx.lineWidth = 1;
  ctx.strokeRect(cx - span * 0.5 - 12, y - 16, span + 24, 30);

  ctx.beginPath();
  ctx.rect(cx - span * 0.5 - 8, y - 16, span + 16, 30);
  ctx.clip();

  const cardinals = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
  const start = Math.floor((headingDeg - 50) / 5) * 5;
  for (let d = start; d <= headingDeg + 50; d += 5) {
    const diff = d - headingDeg;
    const x = cx + diff * pxPerDeg;
    const major = d % 10 === 0;
    ctx.strokeStyle = HUD_GREEN;
    ctx.lineWidth = major ? 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(x, y + 13);
    ctx.lineTo(x, y + (major ? 4 : 8));
    ctx.stroke();
    if (d % 30 === 0) {
      const norm = ((d % 360) + 360) % 360;
      const lbl = cardinals[norm] || String(norm).padStart(3, '0');
      drawTextShadow(ctx, lbl, x, y - 4, HUD_GREEN, 'center', `700 11px ${FONT_MONO}`);
    }
  }

  // Waypoint bug caret
  if (wpHeadingDeg !== null) {
    let diff = wpHeadingDeg - headingDeg;
    while (diff > 180) diff -= 360;
    while (diff < -180) diff += 360;
    const bx = clamp(cx + diff * pxPerDeg, cx - span * 0.5, cx + span * 0.5);
    ctx.fillStyle = HUD_CYAN;
    ctx.beginPath();
    ctx.moveTo(bx, y + 13);
    ctx.lineTo(bx - 5, y + 6);
    ctx.lineTo(bx + 5, y + 6);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Digital heading box
  const hdgText = `${String(Math.round(headingDeg) % 360).padStart(3, '0')}°`;
  ctx.fillStyle = 'rgba(4, 14, 18, 0.78)';
  ctx.fillRect(cx - 26, y + 15, 52, 20);
  ctx.strokeStyle = HUD_GREEN;
  ctx.strokeRect(cx - 26, y + 15, 52, 20);
  drawTextShadow(ctx, hdgText, cx, y + 25, HUD_GREEN, 'center', `700 13px ${FONT_MONO}`);
}

function drawSpeedTape(ctx, w, h, ac) {
  const kts = ac.speed * 1.94384;
  const x = Math.max(96, w * 0.5 - 305);
  const cy = h * 0.44;
  const halfH = 122;

  ctx.save();
  ctx.fillStyle = 'rgba(6, 16, 22, 0.34)';
  ctx.fillRect(x - 56, cy - halfH, 58, halfH * 2);
  ctx.beginPath();
  ctx.rect(x - 56, cy - halfH, 60, halfH * 2);
  ctx.clip();

  const pxPerKt = 1.6;
  const base = Math.floor((kts - 90) / 20) * 20;
  for (let v = base; v <= kts + 90; v += 20) {
    if (v < 0) continue;
    const y = cy - (v - kts) * pxPerKt;
    ctx.strokeStyle = HUD_GREEN;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x - 2, y);
    ctx.lineTo(x - 12, y);
    ctx.stroke();
    if (v % 40 === 0) {
      drawTextShadow(ctx, String(v), x - 16, y, HUD_GREEN, 'right', `700 11px ${FONT_MONO}`);
    }
  }
  ctx.restore();

  // Readout box
  ctx.fillStyle = 'rgba(4, 14, 18, 0.85)';
  ctx.fillRect(x - 66, cy - 13, 64, 26);
  ctx.strokeStyle = ac.stallWarn ? HUD_RED : HUD_GREEN;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(x - 66, cy - 13, 64, 26);
  drawTextShadow(ctx, String(Math.round(kts)), x - 8, cy, ac.stallWarn ? HUD_RED : HUD_GREEN, 'right', `800 16px ${FONT_MONO}`);
  drawTextShadow(ctx, 'IAS KT', x - 62, cy - halfH - 12, HUD_CYAN, 'left', `700 10px ${FONT_MONO}`);
  drawTextShadow(ctx, `M ${ac.mach.toFixed(2)}`, x - 62, cy + halfH + 14, HUD_GREEN, 'left', `700 12px ${FONT_MONO}`);
  drawTextShadow(ctx, `G ${ac.gLoad.toFixed(1)}`, x - 62, cy + halfH + 31, ac.gLoad > 6 ? HUD_AMBER : HUD_GREEN, 'left', `700 12px ${FONT_MONO}`);
}

function drawAltTape(ctx, w, h, ac) {
  const ft = Math.max(0, ac.pos[1] * 3.28084);
  const aglFt = Math.max(0, ac.agl * 3.28084);
  const x = Math.min(w - 96, w * 0.5 + 305);
  const cy = h * 0.44;
  const halfH = 122;

  ctx.save();
  ctx.fillStyle = 'rgba(6, 16, 22, 0.34)';
  ctx.fillRect(x, cy - halfH, 62, halfH * 2);
  ctx.beginPath();
  ctx.rect(x - 2, cy - halfH, 66, halfH * 2);
  ctx.clip();

  const pxPerFt = 0.24;
  const base = Math.floor((ft - 600) / 100) * 100;
  for (let a = base; a <= ft + 600; a += 100) {
    if (a < 0) continue;
    const y = cy - (a - ft) * pxPerFt;
    ctx.strokeStyle = HUD_GREEN;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x + 2, y);
    ctx.lineTo(x + 12, y);
    ctx.stroke();
    if (a % 200 === 0) {
      drawTextShadow(ctx, String(a), x + 16, y, HUD_GREEN, 'left', `700 11px ${FONT_MONO}`);
    }
  }
  ctx.restore();

  // Readout box
  ctx.fillStyle = 'rgba(4, 14, 18, 0.85)';
  ctx.fillRect(x + 2, cy - 13, 70, 26);
  ctx.strokeStyle = ac.lowAltWarn ? HUD_RED : HUD_GREEN;
  ctx.lineWidth = 1.6;
  ctx.strokeRect(x + 2, cy - 13, 70, 26);
  drawTextShadow(ctx, String(Math.round(ft)), x + 66, cy, ac.lowAltWarn ? HUD_RED : HUD_GREEN, 'right', `800 15px ${FONT_MONO}`);
  drawTextShadow(ctx, 'ALT FT', x + 4, cy - halfH - 12, HUD_CYAN, 'left', `700 10px ${FONT_MONO}`);
  drawTextShadow(ctx, `R ${Math.round(aglFt)}`, x + 4, cy + halfH + 14, aglFt < 180 ? HUD_AMBER : HUD_GREEN, 'left', `700 12px ${FONT_MONO}`);
  drawTextShadow(ctx, `VS ${ac.climbRate >= 0 ? '+' : ''}${Math.round(ac.climbRate * 196.85)}`, x + 4, cy + halfH + 31, HUD_GREEN, 'left', `700 11px ${FONT_MONO}`);
}

function drawPitchLadderAndFpv(ctx, w, h, ac) {
  const cx = w * 0.5;
  const cy = h * 0.44;
  const pxPerDeg = 4.6;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-ac.rollDeg * Math.PI) / 180);

  // Clip inner pitch window
  ctx.beginPath();
  ctx.rect(-190, -135, 380, 270);
  ctx.clip();

  for (let deg = -40; deg <= 40; deg += 5) {
    if (deg === 0) {
      // Wide horizon line
      strokeGlow(ctx, () => {
        ctx.moveTo(-135, 0 + ac.pitchDeg * pxPerDeg);
        ctx.lineTo(-42, 0 + ac.pitchDeg * pxPerDeg);
        ctx.moveTo(42, 0 + ac.pitchDeg * pxPerDeg);
        ctx.lineTo(135, 0 + ac.pitchDeg * pxPerDeg);
      }, HUD_GREEN, 1.8);
      continue;
    }
    const y = (ac.pitchDeg - deg) * pxPerDeg;
    if (Math.abs(y) > 130) continue;
    const wBar = Math.abs(deg) % 10 === 0 ? 52 : 30;
    const tick = deg > 0 ? 7 : -7;
    strokeGlow(ctx, () => {
      if (deg < 0) ctx.setLineDash([5, 4]);
      ctx.moveTo(-wBar - 26, y);
      ctx.lineTo(-26, y);
      ctx.lineTo(-26, y + tick);
      ctx.moveTo(26, y + tick);
      ctx.lineTo(26, y);
      ctx.lineTo(wBar + 26, y);
    }, HUD_GREEN, 1.4);
    ctx.setLineDash([]);
    if (Math.abs(deg) % 10 === 0) {
      drawTextShadow(ctx, `${deg > 0 ? '+' : ''}${deg}`, -wBar - 32, y, HUD_GREEN, 'right', `700 10px ${FONT_MONO}`);
      drawTextShadow(ctx, `${deg > 0 ? '+' : ''}${deg}`, wBar + 32, y, HUD_GREEN, 'left', `700 10px ${FONT_MONO}`);
    }
  }
  ctx.restore();

  // Bank angle arc at top center of pitch ladder
  const arcR = 112;
  ctx.save();
  ctx.translate(cx, cy - 2);
  ctx.strokeStyle = 'rgba(105, 255, 174, 0.45)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, arcR, -Math.PI * 0.72, -Math.PI * 0.28);
  ctx.stroke();
  for (const ang of [-30, -15, 0, 15, 30]) {
    const rad = (-90 + ang) * (Math.PI / 180);
    ctx.beginPath();
    ctx.moveTo(Math.cos(rad) * arcR, Math.sin(rad) * arcR);
    ctx.lineTo(Math.cos(rad) * (arcR + (ang === 0 ? 10 : 6)), Math.sin(rad) * (arcR + (ang === 0 ? 10 : 6)));
    ctx.stroke();
  }
  const bRad = (-90 + clamp(ac.rollDeg, -42, 42)) * (Math.PI / 180);
  ctx.fillStyle = HUD_AMBER;
  ctx.beginPath();
  ctx.moveTo(Math.cos(bRad) * (arcR - 2), Math.sin(bRad) * (arcR - 2));
  ctx.lineTo(Math.cos(bRad - 0.05) * (arcR - 11), Math.sin(bRad - 0.05) * (arcR - 11));
  ctx.lineTo(Math.cos(bRad + 0.05) * (arcR - 11), Math.sin(bRad + 0.05) * (arcR - 11));
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Boresight reticle (-w-) & Flight Path Vector (-o-)
  strokeGlow(ctx, () => {
    ctx.moveTo(cx - 24, cy);
    ctx.lineTo(cx - 8, cy);
    ctx.lineTo(cx - 3, cy + 5);
    ctx.lineTo(cx, cy + 1);
    ctx.lineTo(cx + 3, cy + 5);
    ctx.lineTo(cx + 8, cy);
    ctx.lineTo(cx + 24, cy);
  }, HUD_GREEN, 1.8);

  const fpvY = cy + clamp(ac.aoa * 57.3 * 3.2, -38, 38);
  strokeGlow(ctx, () => {
    ctx.arc(cx, fpvY, 7, 0, Math.PI * 2);
    ctx.moveTo(cx - 18, fpvY);
    ctx.lineTo(cx - 7, fpvY);
    ctx.moveTo(cx + 7, fpvY);
    ctx.lineTo(cx + 18, fpvY);
    ctx.moveTo(cx, fpvY - 7);
    ctx.lineTo(cx, fpvY - 14);
  }, HUD_CYAN, 1.5);
}

function drawTargetBrackets(ctx, w, h, ac, combat, world, viewProj, phase) {
  // Active slalom rings (shown during SLALOM phase)
  if (phase === PHASES.SLALOM) {
    const nextRing = world.rings.find((r) => !r.cleared);
    if (nextRing) {
      const sc = projectToScreen(nextRing.pos, viewProj, w, h);
      if (!sc.behind) {
        const dist = Math.round(v3Dist(ac.pos, nextRing.pos));
        const sx = clamp(sc.x, 36, w - 36);
        const sy = clamp(sc.y, 44, h - 44);
        strokeGlow(ctx, () => {
          ctx.moveTo(sx, sy - 16);
          ctx.lineTo(sx + 16, sy);
          ctx.lineTo(sx, sy + 16);
          ctx.lineTo(sx - 16, sy);
          ctx.closePath();
        }, HUD_CYAN, 1.8);
        drawTextShadow(ctx, `GATE ${nextRing.id} · ${dist}M`, sx, sy + 27, HUD_CYAN, 'center', `700 11px ${FONT_MONO}`);
      }
    }
    return;
  }

  if (phase !== PHASES.INTERCEPT) return;

  // AI Adversaries + Lead prediction pipper + Missile lock diamond
  for (const e of combat.enemies) {
    if (!e.alive) continue;
    const sc = projectToScreen(e.pos, viewProj, w, h);
    if (sc.behind) continue;
    const dist = Math.round(v3Dist(ac.pos, e.pos));
    const locked = combat.lockTargetId === `enemy:${e.id}` && combat.lockProgress >= 0.99;
    const locking = combat.lockTargetId === `enemy:${e.id}` && combat.lockProgress > 0.05;
    const col = locked ? HUD_RED : locking ? HUD_AMBER : '#ff8c69';

    const sx = clamp(sc.x, 28, w - 28);
    const sy = clamp(sc.y, 38, h - 38);
    const box = locked ? 28 : 20;

    strokeGlow(ctx, () => {
      if (locked || locking) {
        // Diamond missile lock frame
        ctx.moveTo(sx, sy - box);
        ctx.lineTo(sx + box, sy);
        ctx.lineTo(sx, sy + box);
        ctx.lineTo(sx - box, sy);
        ctx.closePath();
      } else {
        ctx.rect(sx - box * 0.75, sy - box * 0.75, box * 1.5, box * 1.5);
      }
    }, col, locked ? 2.4 : 1.7);

    // Health micro-bar
    const hpRatio = clamp(e.hp / e.maxHp, 0, 1);
    ctx.fillStyle = 'rgba(0,0,0,0.65)';
    ctx.fillRect(sx - 18, sy - box - 10, 36, 4);
    ctx.fillStyle = col;
    ctx.fillRect(sx - 18, sy - box - 10, 36 * hpRatio, 4);

    drawTextShadow(ctx, `${e.callsign} ${dist}M`, sx, sy + box + 12, col, 'center', `700 11px ${FONT_MONO}`);
    if (locked) {
      drawTextShadow(ctx, 'IR LOCK [M]', sx, sy - box - 20, HUD_RED, 'center', `800 11px ${FONT_MONO}`);
    } else if (locking) {
      drawTextShadow(ctx, `LOCK ${Math.round(combat.lockProgress * 100)}%`, sx, sy - box - 20, HUD_AMBER, 'center', `700 10px ${FONT_MONO}`);
    }

    // Gun lead pipper circle when inside 1.5 km
    if (dist < 1650 && sc.visible) {
      const lead = computeLeadPoint(ac.pos, ac.vel, e.pos, e.vel || [0, 0, 0], 880);
      const ls = projectToScreen(lead, viewProj, w, h);
      if (!ls.behind && ls.visible) {
        strokeGlow(ctx, () => {
          ctx.arc(ls.x, ls.y, 11, 0, Math.PI * 2);
        }, HUD_AMBER, 1.6);
        ctx.strokeStyle = 'rgba(255, 202, 88, 0.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ls.x, ls.y);
        ctx.stroke();
      }
    }
  }

  // Coastal radar sites (only nearby & well inside viewport bounds)
  for (const r of world.radars) {
    if (!r.alive) continue;
    const sc = projectToScreen([r.pos[0], r.pos[1] + 24, r.pos[2]], viewProj, w, h);
    if (sc.behind || sc.x < 90 || sc.x > w - 90 || sc.y < 80 || sc.y > h - 120) continue;
    const dist = Math.round(v3Dist(ac.pos, r.pos));
    if (dist > 2800) continue;
    strokeGlow(ctx, () => {
      ctx.rect(sc.x - 10, sc.y - 10, 20, 20);
    }, HUD_AMBER, 1.5);
    drawTextShadow(ctx, `${r.label} ${dist}M`, sc.x, sc.y + 20, HUD_AMBER, 'center', `700 10px ${FONT_MONO}`);
  }
}

function drawIlsGuidance(ctx, w, h, ac) {
  const distToTouch = RUNWAY.touchdownX - ac.pos[0];
  if (distToTouch < -400 || distToTouch > 4500) return;

  const cx = w * 0.5;
  const cy = h * 0.44;
  // Localizer deviation (centerline Z)
  const locErr = clamp((ac.pos[2] - RUNWAY.centerZ) / 110, -1, 1);
  // Glide slope deviation (3.2 deg nominal)
  const idealAlt = RUNWAY.elevation + Math.max(0, distToTouch) * Math.tan((RUNWAY.glideSlopeDeg * Math.PI) / 180);
  const gsErr = clamp((ac.pos[1] - idealAlt) / 75, -1, 1);

  const boxR = 88;
  ctx.save();
  ctx.strokeStyle = 'rgba(114, 231, 255, 0.55)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([4, 4]);
  // Vertical localizer bar
  ctx.beginPath();
  ctx.moveTo(cx - locErr * boxR, cy - boxR * 0.72);
  ctx.lineTo(cx - locErr * boxR, cy + boxR * 0.72);
  // Horizontal glideslope bar
  ctx.moveTo(cx - boxR * 0.72, cy + gsErr * boxR);
  ctx.lineTo(cx + boxR * 0.72, cy + gsErr * boxR);
  ctx.stroke();
  ctx.setLineDash([]);
  drawTextShadow(ctx, `ILS RWY 09 · ${Math.max(0, Math.round(distToTouch))}M`, cx, cy + 122, HUD_CYAN, 'center', `700 11px ${FONT_MONO}`);
  ctx.restore();
}

function drawRadarMfd(ctx, x, y, radius, ac, combat, world) {
  ctx.save();
  ctx.translate(x, y);

  // Outer housing bezel
  ctx.fillStyle = 'rgba(7, 16, 22, 0.80)';
  ctx.beginPath();
  ctx.arc(0, 0, radius + 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(114, 231, 255, 0.55)';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Range rings
  ctx.strokeStyle = 'rgba(105, 255, 174, 0.25)';
  ctx.lineWidth = 1;
  for (const r of [radius * 0.33, radius * 0.66, radius]) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(-radius, 0);
  ctx.lineTo(radius, 0);
  ctx.moveTo(0, -radius);
  ctx.lineTo(0, radius);
  ctx.stroke();

  // Rotate blips relative to aircraft heading
  const hdgRad = (ac.headingDeg * Math.PI) / 180;
  const cos = Math.cos(hdgRad);
  const sin = Math.sin(hdgRad);
  const range = 3600;
  const plot = (wx, wz) => {
    const dx = wx - ac.pos[0];
    const dz = wz - ac.pos[2];
    const rx = dx * cos + dz * sin;
    const ry = -dx * sin + dz * cos;
    const scale = radius / range;
    const px = rx * scale;
    const py = ry * scale;
    const d = Math.hypot(px, py);
    if (d > radius - 5) return [(px / d) * (radius - 5), (py / d) * (radius - 5)];
    return [px, py];
  };

  // Runway icon
  const [rwx, rwy] = plot(RUNWAY.centerX, RUNWAY.centerZ);
  ctx.fillStyle = '#e8f5ff';
  ctx.fillRect(rwx - 5, rwy - 2, 10, 4);

  // Next slalom ring
  const ring = world.rings.find((rg) => !rg.cleared);
  if (ring) {
    const [gx, gy] = plot(ring.pos[0], ring.pos[2]);
    ctx.strokeStyle = HUD_CYAN;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(gx, gy, 5, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Ground radar stations
  for (const rd of world.radars) {
    if (!rd.alive) continue;
    const [dx, dy] = plot(rd.pos[0], rd.pos[2]);
    ctx.fillStyle = HUD_AMBER;
    ctx.fillRect(dx - 3, dy - 3, 6, 6);
  }

  // Enemy fighters
  for (const e of combat.enemies) {
    if (!e.alive) continue;
    const [ex, ey] = plot(e.pos[0], e.pos[2]);
    ctx.fillStyle = HUD_RED;
    ctx.beginPath();
    ctx.moveTo(ex, ey - 5);
    ctx.lineTo(ex - 4, ey + 4);
    ctx.lineTo(ex + 4, ey + 4);
    ctx.closePath();
    ctx.fill();
  }

  // Ownship chevron
  ctx.fillStyle = HUD_GREEN;
  ctx.beginPath();
  ctx.moveTo(0, -6);
  ctx.lineTo(-4.5, 5);
  ctx.lineTo(4.5, 5);
  ctx.closePath();
  ctx.fill();

  drawTextShadow(ctx, 'RADAR 3.6KM', 0, -radius - 16, HUD_CYAN, 'center', `700 10px ${FONT_MONO}`);
  ctx.restore();
}

function drawSystemsPanel(ctx, w, h, ac, phase, score, missionText, stateLabel = 'VEX-7 KESTREL') {
  const pw = 216;
  const ph = 132;
  const x = w - pw - 18;
  const y = h - ph - 18;

  ctx.save();
  ctx.fillStyle = 'rgba(7, 16, 22, 0.78)';
  ctx.fillRect(x, y, pw, ph);
  ctx.strokeStyle = 'rgba(114, 231, 255, 0.45)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, pw, ph);

  const bar = (bx, by, bw, ratio, col, label, val) => {
    drawTextShadow(ctx, label, bx, by, '#a5cde3', 'left', `700 10px ${FONT_MONO}`);
    drawTextShadow(ctx, val, bx + bw, by, col, 'right', `700 10px ${FONT_MONO}`);
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(bx, by + 7, bw, 6);
    ctx.fillStyle = col;
    ctx.fillRect(bx, by + 7, bw * clamp(ratio, 0, 1), 6);
  };

  const thrPct = Math.round(ac.throttle * 100);
  bar(x + 12, y + 16, pw - 24, ac.throttle, ac.afterburner ? HUD_AMBER : HUD_GREEN, 'THR', ac.afterburner ? `${thrPct}% AB` : `${thrPct}%`);
  bar(x + 12, y + 40, pw - 24, ac.fuel / AIRCRAFT.fuelMax, ac.fuel < 22 ? HUD_RED : HUD_CYAN, 'FUEL', `${Math.round(ac.fuel)}%`);
  bar(x + 12, y + 64, pw - 24, ac.hull / AIRCRAFT.hullMax, ac.hull < 35 ? HUD_RED : HUD_GREEN, 'HULL', `${Math.round(ac.hull)}%`);

  drawTextShadow(ctx, `GUN ${ac.ammo}  MSL ${ac.missiles}  FLR ${ac.flares}`, x + 12, y + 92, '#e8f5ff', 'left', `700 11px ${FONT_MONO}`);

  // Lit status badges
  const badges = [
    { txt: 'GEAR', on: ac.gearDown, col: HUD_GREEN },
    { txt: `FLP ${ac.flaps}`, on: ac.flaps > 0, col: HUD_CYAN },
    { txt: 'BRK', on: ac.airbrake, col: HUD_AMBER },
    { txt: 'AB', on: ac.afterburner, col: '#ff9642' },
  ];
  badges.forEach((b, i) => {
    const bx = x + 12 + i * 50;
    const by = y + 106;
    ctx.fillStyle = b.on ? 'rgba(105,255,174,0.18)' : 'rgba(255,255,255,0.05)';
    ctx.fillRect(bx, by, 44, 18);
    ctx.strokeStyle = b.on ? b.col : 'rgba(160,180,196,0.28)';
    ctx.strokeRect(bx, by, 44, 18);
    drawTextShadow(ctx, b.txt, bx + 22, by + 9, b.on ? b.col : '#7c94a8', 'center', `700 9px ${FONT_MONO}`);
  });

  ctx.restore();

  // Top-left mission header badge
  ctx.save();
  ctx.fillStyle = 'rgba(7, 16, 22, 0.72)';
  ctx.fillRect(16, 16, 304, 56);
  ctx.strokeStyle = 'rgba(105, 255, 174, 0.45)';
  ctx.strokeRect(16, 16, 304, 56);
  drawTextShadow(ctx, `${stateLabel} · ${phase}`, 28, 32, HUD_AMBER, 'left', `800 12px ${FONT_MONO}`);
  drawTextShadow(ctx, missionText, 28, 52, '#e8f5ff', 'left', `600 11px ${FONT_MONO}`);
  ctx.restore();

  // Top-right score & camera badge
  ctx.save();
  ctx.fillStyle = 'rgba(7, 16, 22, 0.72)';
  ctx.fillRect(w - 196, 16, 180, 50);
  ctx.strokeStyle = 'rgba(114, 231, 255, 0.42)';
  ctx.strokeRect(w - 196, 16, 180, 50);
  drawTextShadow(ctx, `SCORE ${String(score).padStart(5, '0')}`, w - 28, 33, HUD_GREEN, 'right', `800 14px ${FONT_MONO}`);
  drawTextShadow(ctx, 'C:CAM  G:GEAR  F:FLAP  X:FLR', w - 28, 52, '#9ec4d9', 'right', `600 9px ${FONT_MONO}`);
  ctx.restore();
}

function drawCockpitFrameAndGauges(ctx, w, h, ac, combat, world) {
  const cx = w * 0.5;
  const dashY = h - 188;

  // Canopy struts framing left, right, and top arch
  ctx.save();
  ctx.fillStyle = '#0d141c';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w * 0.13, 0);
  ctx.lineTo(w * 0.06, dashY + 20);
  ctx.lineTo(0, dashY + 40);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(w, 0);
  ctx.lineTo(w * 0.87, 0);
  ctx.lineTo(w * 0.94, dashY + 20);
  ctx.lineTo(w, dashY + 40);
  ctx.closePath();
  ctx.fill();

  // Canopy top bow
  ctx.strokeStyle = '#182430';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(w * 0.12, 0);
  ctx.quadraticCurveTo(cx, 38, w * 0.88, 0);
  ctx.stroke();

  // Combiner HUD glass tint + beveled frame
  ctx.fillStyle = 'rgba(70, 220, 170, 0.05)';
  ctx.fillRect(cx - 210, h * 0.12, 420, h * 0.50);
  ctx.strokeStyle = 'rgba(26, 40, 50, 0.9)';
  ctx.lineWidth = 7;
  ctx.strokeRect(cx - 210, h * 0.12, 420, h * 0.50);

  // Main instrument glareshield & curved dashboard
  ctx.fillStyle = '#111a24';
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, dashY + 26);
  ctx.lineTo(w * 0.18, dashY);
  ctx.lineTo(w * 0.82, dashY);
  ctx.lineTo(w, dashY + 26);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();

  // Metallic lip highlight
  ctx.strokeStyle = '#334b60';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, dashY + 26);
  ctx.lineTo(w * 0.18, dashY);
  ctx.lineTo(w * 0.82, dashY);
  ctx.lineTo(w, dashY + 26);
  ctx.stroke();

  // Left Analog/Glass ADI Attitude Ball with tick rings & arc indicators
  const drawDial = (dx, dy, r, label, value, color, frac = 0.65) => {
    ctx.fillStyle = '#061018';
    ctx.beginPath();
    ctx.arc(dx, dy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3f5f7a';
    ctx.lineWidth = 3;
    ctx.stroke();
    // Fine tick marks around dial perimeter
    ctx.strokeStyle = 'rgba(136, 182, 212, 0.45)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 16; i += 1) {
      const a = -Math.PI * 1.25 + (i / 15) * Math.PI * 1.5;
      ctx.beginPath();
      ctx.moveTo(dx + Math.cos(a) * (r - 10), dy + Math.sin(a) * (r - 10));
      ctx.lineTo(dx + Math.cos(a) * (r - 4), dy + Math.sin(a) * (r - 4));
      ctx.stroke();
    }
    // Illuminated progress arc
    ctx.strokeStyle = color;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(dx, dy, r - 12, -Math.PI * 1.25, -Math.PI * 1.25 + clamp(frac, 0.05, 1) * Math.PI * 1.5);
    ctx.stroke();
    // Crisp needle
    const na = -Math.PI * 1.25 + clamp(frac, 0.05, 1) * Math.PI * 1.5;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(dx + Math.cos(na) * (r - 20), dy + Math.sin(na) * (r - 20));
    ctx.lineTo(dx + Math.cos(na) * (r - 5), dy + Math.sin(na) * (r - 5));
    ctx.stroke();
    drawTextShadow(ctx, label, dx, dy - 13, '#88b6d4', 'center', `700 9px ${FONT_MONO}`);
    drawTextShadow(ctx, value, dx, dy + 7, color, 'center', `800 17px ${FONT_MONO}`);
  };

  drawDial(cx - 245, dashY + 95, 52, 'IAS KT', String(Math.round(ac.speed * 1.94384)), HUD_GREEN, (ac.speed * 1.94384) / 600);
  drawDial(cx - 125, dashY + 95, 52, 'ALT FT', String(Math.round(Math.max(0, ac.pos[1] * 3.28084))), HUD_CYAN, Math.max(0, ac.pos[1] * 3.28084) / 3000);
  drawDial(cx + 125, dashY + 95, 52, 'HDG DEG', String(Math.round(ac.headingDeg) % 360).padStart(3, '0'), HUD_GREEN, ((ac.headingDeg % 360) + 360) % 360 / 360);
  drawDial(cx + 245, dashY + 95, 52, 'RPM %', String(Math.round(ac.throttle * 100)), ac.afterburner ? HUD_AMBER : HUD_GREEN, ac.throttle);

  // Center Attitude Horizon Sphere
  const ax = cx;
  const ay = dashY + 95;
  const ar = 58;
  ctx.save();
  ctx.beginPath();
  ctx.arc(ax, ay, ar, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(ax, ay);
  ctx.rotate((-ac.rollDeg * Math.PI) / 180);
  const py = ac.pitchDeg * 1.4;
  ctx.fillStyle = '#1b5f9c';
  ctx.fillRect(-ar * 2, -ar * 2, ar * 4, ar * 2 + py);
  ctx.fillStyle = '#704427';
  ctx.fillRect(-ar * 2, py, ar * 4, ar * 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-ar * 1.5, py);
  ctx.lineTo(ar * 1.5, py);
  ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#507796';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(ax, ay, ar, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = HUD_AMBER;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(ax - 22, ay);
  ctx.lineTo(ax - 6, ay);
  ctx.lineTo(ax, ay + 6);
  ctx.lineTo(ax + 6, ay);
  ctx.lineTo(ax + 22, ay);
  ctx.stroke();

  // Lit annunciator warning strip on cockpit eyebrow
  const lamps = [
    { txt: 'STALL', on: ac.stallWarn, col: HUD_RED },
    { txt: 'LOW ALT', on: ac.lowAltWarn, col: HUD_RED },
    { txt: 'LOCK', on: combat.lockProgress >= 0.99, col: HUD_AMBER },
    { txt: 'GEAR DN', on: ac.gearDown, col: HUD_GREEN },
    { txt: 'AFTERBURN', on: ac.afterburner, col: '#ff9642' },
    { txt: 'FLAPS', on: ac.flaps > 0, col: HUD_CYAN },
  ];
  lamps.forEach((l, i) => {
    const lx = cx - 260 + i * 88;
    const ly = dashY + 12;
    ctx.fillStyle = l.on ? 'rgba(255, 255, 255, 0.14)' : 'rgba(0,0,0,0.55)';
    ctx.fillRect(lx, ly, 80, 18);
    ctx.strokeStyle = l.on ? l.col : 'rgba(110,135,155,0.28)';
    ctx.strokeRect(lx, ly, 80, 18);
    drawTextShadow(ctx, l.txt, lx + 40, ly + 9, l.on ? l.col : '#4d677a', 'center', `800 9px ${FONT_MONO}`);
  });

  // Left MFD radar inside cockpit
  drawRadarMfd(ctx, cx - 395, dashY + 95, 68, ac, combat, world);

  ctx.restore();
}

export function renderHud(ctx, width, height, state) {
  ctx.clearRect(0, 0, width, height);
  const { ac, combat, world, viewProj, cameraMode, phase, score, missionText, toast, weather, aircraftName, simTime } = state;

  // Dynamic diagonal rain streaks during SQUALL weather preset
  if (weather && weather.rain > 0.5) {
    ctx.save();
    ctx.strokeStyle = 'rgba(186, 214, 240, 0.24)';
    ctx.lineWidth = 1.2;
    const t = simTime || 0;
    ctx.beginPath();
    for (let i = 0; i < 64; i += 1) {
      const rx = ((i * 197 + t * 520) % (width + 120)) - 60;
      const ry = ((i * 131 + t * 980) % (height + 80)) - 40;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 14, ry + 34);
    }
    ctx.stroke();
    ctx.restore();
  }

  const stateLabel = `${aircraftName || 'VEX-7 KESTREL'}${weather ? ' · ' + weather.label : ''}`;

  // G-load blackout vignette & damage red edge flash
  if (ac.blackout > 0.01) {
    const g = ctx.createRadialGradient(width * 0.5, height * 0.5, height * 0.18, width * 0.5, height * 0.5, height * 0.72);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(1, `rgba(0,0,0,${ac.blackout.toFixed(2)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }
  if (ac.damageFlash > 0.02) {
    ctx.fillStyle = `rgba(255, 45, 35, ${(ac.damageFlash * 0.28).toFixed(2)})`;
    ctx.fillRect(0, 0, width, height);
  }

  // Waypoint heading for compass bug
  let wpHeading = null;
  const nextRing = world.rings.find((r) => !r.cleared);
  const targetEnemy = combat.enemies.find((e) => e.alive);
  const wpPos =
    phase === PHASES.SLALOM && nextRing ? nextRing.pos :
    phase === PHASES.INTERCEPT && targetEnemy ? targetEnemy.pos :
    [RUNWAY.touchdownX, RUNWAY.elevation, RUNWAY.centerZ];
  if (wpPos) {
    wpHeading = ((Math.atan2(wpPos[0] - ac.pos[0], -(wpPos[2] - ac.pos[2])) * 180) / Math.PI + 360) % 360;
  }

  if (cameraMode === 'COCKPIT') {
    drawTargetBrackets(ctx, width, height, ac, combat, world, viewProj, phase);
    drawPitchLadderAndFpv(ctx, width, height, ac);
    drawSpeedTape(ctx, width, height, ac);
    drawAltTape(ctx, width, height, ac);
    drawCompassTape(ctx, width, ac.headingDeg, wpHeading);
    if (phase === PHASES.LANDING) drawIlsGuidance(ctx, width, height, ac);
    drawCockpitFrameAndGauges(ctx, width, height, ac, combat, world);
    drawSystemsPanel(ctx, width, height, ac, phase, score, missionText, stateLabel);
  } else {
    drawTargetBrackets(ctx, width, height, ac, combat, world, viewProj, phase);
    drawPitchLadderAndFpv(ctx, width, height, ac);
    drawSpeedTape(ctx, width, height, ac);
    drawAltTape(ctx, width, height, ac);
    drawCompassTape(ctx, width, ac.headingDeg, wpHeading);
    if (phase === PHASES.LANDING) drawIlsGuidance(ctx, width, height, ac);
    drawRadarMfd(ctx, 96, height - 96, 68, ac, combat, world);
    drawSystemsPanel(ctx, width, height, ac, phase, score, missionText, stateLabel);
  }

  // Central critical warnings
  if (ac.stallWarn) {
    drawTextShadow(ctx, '⚠ STALL — NOSE DOWN / THROTTLE', width * 0.5, height * 0.24, HUD_RED, 'center', `800 18px ${FONT_MONO}`);
  } else if (ac.lowAltWarn) {
    drawTextShadow(ctx, '⚠ PULL UP — TERRAIN', width * 0.5, height * 0.24, HUD_RED, 'center', `800 18px ${FONT_MONO}`);
  } else if (combat.incomingThreat) {
    drawTextShadow(ctx, '⚠ MISSILE INBOUND — FLARES [X]', width * 0.5, height * 0.24, HUD_RED, 'center', `800 18px ${FONT_MONO}`);
  }

  if (toast && toast.timer > 0) {
    drawTextShadow(ctx, toast.text, width * 0.5, height * 0.16, toast.color || HUD_AMBER, 'center', `800 17px ${FONT_MONO}`);
  }
}
