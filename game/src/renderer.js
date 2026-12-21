// renderer.js — Bright, high-contrast single-frame Blast-Chiller Bay 04 renderer with physical frost creep, rime accumulation, hanging icicles, and cold floor vapor

import { FROST_INK_THRESHOLD_C, getUnlockedLockCount } from './state.js';
import { ROOM_HOTSPOTS, hasItemSafe } from './renderer-helpers.js';

function seededRand(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Physical freeze severity mapped to temperature:
 *  > -4°C : ~0.05 (trace chill)
 *   -8°C  : ~0.30 (light frost & thin floor mist)
 *  -11°C  : ~0.58 (visibly dangerous crystalline creep, rime, & pooling vapor)
 *  -13°C  : ~0.74 (heavy rime, icicles, thick vapor)
 *  -16°C  : ~0.95 (extreme freeze encroachment)
 */
function getFreezeSeverity(tempC) {
  const clamped = Math.max(-20, Math.min(4, tempC));
  if (clamped >= -2) return 0.03;
  const raw = (-clamped - 2) / 14.5;
  return Math.max(0.03, Math.min(1, Math.pow(raw, 1.08)));
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawHazardStripes(ctx, x, y, w, h, stripeW = 20) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = '#ffb703';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#14181f';
  for (let offset = -h; offset < w + h; offset += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(x + offset, y + h);
    ctx.lineTo(x + offset + stripeW, y + h);
    ctx.lineTo(x + offset + stripeW + h, y);
    ctx.lineTo(x + offset + h, y);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draws organic dendritic frost branches radiating from a wall/corner anchor.
 */
function drawFrostDendrite(ctx, x, y, angle, length, depth, severity, rand) {
  if (depth <= 0 || length < 5) return;
  const ex = x + Math.cos(angle) * length;
  const ey = y + Math.sin(angle) * length;

  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(ex, ey);
  ctx.strokeStyle = depth >= 3
    ? `rgba(224, 244, 255, ${0.52 + severity * 0.42})`
    : depth === 2
      ? `rgba(125, 211, 252, ${0.46 + severity * 0.42})`
      : `rgba(56, 189, 248, ${0.34 + severity * 0.40})`;
  ctx.lineWidth = Math.max(1, depth * (0.9 + severity * 0.55));
  ctx.stroke();

  // Sharp crystalline ice facets around primary stems
  if (depth >= 2 && rand() < 0.72) {
    const mx = (x + ex) * 0.5;
    const my = (y + ey) * 0.5;
    const perp = angle + Math.PI / 2;
    const w = (3 + severity * 5) * (depth * 0.42);
    ctx.fillStyle = `rgba(186, 230, 253, ${0.18 + severity * 0.24})`;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(mx + Math.cos(perp) * w, my + Math.sin(perp) * w);
    ctx.lineTo(ex, ey);
    ctx.lineTo(mx - Math.cos(perp) * w, my - Math.sin(perp) * w);
    ctx.closePath();
    ctx.fill();
  }

  const subCount = depth >= 3 ? 3 : 2;
  for (let i = 0; i < subCount; i++) {
    const t = 0.35 + i * 0.28 + (rand() - 0.5) * 0.12;
    const bx = x + (ex - x) * t;
    const by = y + (ey - y) * t;
    const side = i % 2 === 0 ? 1 : -1;
    const spread = (0.42 + rand() * 0.36) * side;
    drawFrostDendrite(
      ctx,
      bx,
      by,
      angle + spread,
      length * (0.48 + rand() * 0.22),
      depth - 1,
      severity,
      rand,
    );
  }
}

/**
 * Draws irregular crusty rime snow/ice along a horizontal or vertical seam.
 */
function drawRimeEdge(ctx, x1, y1, x2, y2, thickness, severity, seed, side = 1) {
  if (severity < 0.14) return;
  const rand = seededRand(seed);
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 6) return;
  const nx = (-dy / len) * side;
  const ny = (dx / len) * side;
  const steps = Math.max(6, Math.floor(len / 9));

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const taper = Math.sin(t * Math.PI);
    const jag = (0.35 + rand() * 0.95) * thickness * (0.35 + severity * 0.95) * (0.45 + 0.55 * taper);
    const px = x1 + dx * t + nx * jag;
    const py = y1 + dy * t + ny * jag;
    ctx.lineTo(px, py);
  }
  ctx.lineTo(x2, y2);
  ctx.closePath();

  ctx.fillStyle = `rgba(232, 247, 255, ${0.42 + severity * 0.46})`;
  ctx.fill();
  ctx.strokeStyle = `rgba(56, 189, 248, ${0.38 + severity * 0.42})`;
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // Inner bright frozen highlight clusters
  for (let i = 1; i < steps; i += 2) {
    const t = i / steps;
    const r = (1.5 + rand() * 3.2) * (0.4 + severity * 0.7);
    const px = x1 + dx * t + nx * r * 0.6;
    const py = y1 + dy * t + ny * r * 0.6;
    ctx.fillStyle = `rgba(255, 255, 255, ${0.45 + severity * 0.45})`;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draws physical hanging icicles beneath an overhead edge (pipes, door lintel, heater vent).
 */
function drawIcicleRow(ctx, xStart, xEnd, yBase, maxLen, severity, seed, spacing = 18) {
  if (severity < 0.22) return;
  const rand = seededRand(seed);
  ctx.save();
  for (let x = xStart; x < xEnd; x += spacing + rand() * (spacing * 0.7)) {
    if (rand() > 0.35 + severity * 0.62) continue;
    const icicleLen = (4 + rand() * maxLen) * (0.35 + severity * 0.85);
    const halfW = Math.max(2, Math.min(6.5, icicleLen * 0.22));
    const grad = ctx.createLinearGradient(x, yBase, x, yBase + icicleLen);
    grad.addColorStop(0, `rgba(240, 250, 255, ${0.75 + severity * 0.22})`);
    grad.addColorStop(0.55, `rgba(125, 211, 252, ${0.65 + severity * 0.28})`);
    grad.addColorStop(1, `rgba(0, 119, 255, ${0.42 + severity * 0.38})`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x - halfW, yBase);
    ctx.lineTo(x + halfW, yBase);
    ctx.lineTo(x + (rand() - 0.5) * 2.5, yBase + icicleLen);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - halfW * 0.35, yBase + 1);
    ctx.lineTo(x, yBase + icicleLen * 0.85);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRoomArchitecture(ctx, state, severity) {
  // Ceiling brushed cold-storage insulated panels
  const ceilGrad = ctx.createLinearGradient(0, 0, 0, 72);
  ceilGrad.addColorStop(0, severity > 0.5 ? '#9ec6df' : '#b7d4e5');
  ceilGrad.addColorStop(1, severity > 0.5 ? '#c7e3f4' : '#dceef8');
  ctx.fillStyle = ceilGrad;
  ctx.fillRect(0, 0, 1280, 68);

  // Perspective ceiling rib lines
  ctx.strokeStyle = 'rgba(42, 74, 98, 0.32)';
  ctx.lineWidth = 2;
  for (let i = 1; i < 8; i++) {
    const cx = i * 160;
    ctx.beginPath();
    ctx.moveTo(cx + (cx - 640) * 0.18, 0);
    ctx.lineTo(cx, 68);
    ctx.stroke();
  }

  // Back wall — bright crisp ice-white steel panels with cold shift as temp drops
  const wallGrad = ctx.createLinearGradient(0, 68, 0, 450);
  wallGrad.addColorStop(0, severity > 0.5 ? '#d0eafb' : '#eaf5fc');
  wallGrad.addColorStop(0.65, severity > 0.5 ? '#b3dbf5' : '#d2e8f5');
  wallGrad.addColorStop(1, severity > 0.5 ? '#96c8e8' : '#bddaee');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, 68, 1280, 382);

  // Subtle ambient occlusion along ceiling-wall and wall-floor junctions
  const topAO = ctx.createLinearGradient(0, 68, 0, 108);
  topAO.addColorStop(0, 'rgba(15, 38, 62, 0.22)');
  topAO.addColorStop(1, 'rgba(15, 38, 62, 0)');
  ctx.fillStyle = topAO;
  ctx.fillRect(0, 68, 1280, 40);

  const leftWallAO = ctx.createLinearGradient(0, 0, 56, 0);
  leftWallAO.addColorStop(0, 'rgba(12, 34, 58, 0.24)');
  leftWallAO.addColorStop(1, 'rgba(12, 34, 58, 0)');
  ctx.fillStyle = leftWallAO;
  ctx.fillRect(0, 68, 56, 382);

  // Wall steel panel seams, rivets, and physical frost rime along seams when cold
  ctx.strokeStyle = '#8db4cd';
  ctx.lineWidth = 2;
  for (let x = 160; x < 1280; x += 160) {
    ctx.beginPath();
    ctx.moveTo(x, 68);
    ctx.lineTo(x, 450);
    ctx.stroke();

    // Seam frost crust scaling with temperature (avoiding central clue area y=160..340 on panel 320..640)
    if (severity > 0.25) {
      drawRimeEdge(ctx, x, 68, x, 148, 5, severity * 0.75, 1000 + x, 1);
      drawRimeEdge(ctx, x, 68, x, 148, 4.5, severity * 0.7, 2000 + x, -1);
      drawRimeEdge(ctx, x, 355, x, 448, 7, severity * 0.85, 3000 + x, 1);
      drawRimeEdge(ctx, x, 355, x, 448, 6.5, severity * 0.85, 4000 + x, -1);
    }

    ctx.fillStyle = '#739cb7';
    for (let y = 92; y < 440; y += 84) {
      ctx.beginPath();
      ctx.arc(x - 7, y, 2.5, 0, Math.PI * 2);
      ctx.arc(x + 7, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Mottled condensation frost patches on bare wall steel (kept clear of clue panels)
  if (severity > 0.22) {
    const rand = seededRand(7741);
    ctx.save();
    for (let i = 0; i < 18; i++) {
      const px = rand() * 785;
      const py = 74 + rand() * 360;
      // Keep manifest & frost panel faces crisp
      if (px > 260 && px < 748 && py > 154 && py < 342) continue;
      const rad = 22 + rand() * (34 + severity * 32);
      const pGrad = ctx.createRadialGradient(px, py, 2, px, py, rad);
      pGrad.addColorStop(0, `rgba(240, 250, 255, ${0.18 + severity * 0.32})`);
      pGrad.addColorStop(0.55, `rgba(125, 211, 252, ${0.10 + severity * 0.22})`);
      pGrad.addColorStop(1, 'rgba(0, 119, 255, 0)');
      ctx.fillStyle = pGrad;
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Mid-wall safety stripe band & steel wall-floor kickplate
  ctx.fillStyle = '#0e7490';
  ctx.fillRect(0, 344, 790, 12);
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(0, 356, 790, 5);
  ctx.fillStyle = '#33526b';
  ctx.fillRect(0, 434, 790, 16);
  drawRimeEdge(ctx, 0, 434, 788, 434, 8, severity, 5511, -1);

  // Floor — bright ceramic-steel freezer decking with perspective tiles and floor drain
  const floorGrad = ctx.createLinearGradient(0, 450, 0, 610);
  floorGrad.addColorStop(0, severity > 0.5 ? '#9ec6e0' : '#b6d5e6');
  floorGrad.addColorStop(1, severity > 0.5 ? '#6da0c4' : '#8fb8cf');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, 450, 1280, 160);

  ctx.strokeStyle = '#628ea9';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 450);
  ctx.lineTo(1280, 450);
  ctx.stroke();

  for (let i = 0; i <= 10; i++) {
    const topX = i * 128;
    const botX = 640 + (topX - 640) * 1.48;
    ctx.beginPath();
    ctx.moveTo(topX, 450);
    ctx.lineTo(botX, 610);
    ctx.stroke();
  }
  for (const fy of [485, 530, 580]) {
    ctx.beginPath();
    ctx.moveTo(0, fy);
    ctx.lineTo(1280, fy);
    ctx.stroke();
  }

  // Frozen steel floor drain grate in front-center aisle
  ctx.fillStyle = '#1e3448';
  ctx.beginPath();
  ctx.moveTo(352, 548);
  ctx.lineTo(448, 548);
  ctx.lineTo(462, 574);
  ctx.lineTo(338, 574);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#7ea6bf';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (let gx = 360; gx <= 440; gx += 16) {
    ctx.beginPath();
    ctx.moveTo(gx, 550);
    ctx.lineTo(gx + (gx - 400) * 0.14, 572);
    ctx.stroke();
  }

  // Glazed black-ice sheen across floor when cold
  if (severity > 0.35) {
    ctx.save();
    ctx.fillStyle = `rgba(186, 230, 253, ${(severity - 0.3) * 0.24})`;
    ctx.beginPath();
    ctx.moveTo(190, 454);
    ctx.lineTo(480, 454);
    ctx.lineTo(360, 610);
    ctx.lineTo(40, 610);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(740, 454);
    ctx.lineTo(960, 454);
    ctx.lineTo(1180, 610);
    ctx.lineTo(840, 610);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Twin fluorescent ceiling lamps
  for (const lx of [140, 520]) {
    ctx.fillStyle = '#25394d';
    ctx.fillRect(lx, 12, 220, 18);
    ctx.fillStyle = state.fuses.heater === 0 ? '#bae6fd' : '#ffffff';
    ctx.fillRect(lx + 10, 26, 200, 10);
    ctx.save();
    ctx.fillStyle = state.fuses.heater === 0 ? 'rgba(125,211,252,0.16)' : 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.moveTo(lx + 10, 36);
    ctx.lineTo(lx + 210, 36);
    ctx.lineTo(lx + 260, 210);
    ctx.lineTo(lx - 40, 210);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawCeilingHeaterAndPipes(ctx, state, timeSec, severity) {
  // Overhead Heater Unit above the Ice Block
  const hx = 248;
  const hy = 8;
  ctx.fillStyle = '#1d2d3d';
  drawRoundedRect(ctx, hx, hy, 184, 52, 6);
  ctx.fill();
  ctx.strokeStyle = state.fuses.heater === 0 ? '#38bdf8' : '#ffb703';
  ctx.lineWidth = 3;
  ctx.stroke();

  const heaterLit = state.fuses.heater > 0;
  for (let i = 0; i < 6; i++) {
    const sx = hx + 16 + i * 26;
    ctx.fillStyle = state.fuses.heater >= 2 ? '#ff5500' : heaterLit ? '#f59e0b' : '#38bdf8';
    ctx.fillRect(sx, hy + 28, 18, 14);
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 13px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(`HEATER (${state.fuses.heater} FUSE)`, hx + 92, hy + 20);

  // Rime & icicles forming on heater housing when starved of fuses
  if (state.fuses.heater <= 1 && severity > 0.28) {
    drawRimeEdge(ctx, hx + 6, hy + 52, hx + 178, hy + 52, 6.5, severity, 9101, 1);
    drawIcicleRow(ctx, hx + 12, hx + 172, hy + 53, state.fuses.heater === 0 ? 22 : 13, severity, 9102, 16);
  }

  // Warmth cone OR cold vapor plume spilling down from ceiling blower
  ctx.save();
  if (state.fuses.heater >= 2) {
    const heatGrad = ctx.createLinearGradient(0, 60, 0, 380);
    heatGrad.addColorStop(0, 'rgba(255, 122, 0, 0.30)');
    heatGrad.addColorStop(1, 'rgba(255, 183, 3, 0.02)');
    ctx.fillStyle = heatGrad;
    ctx.beginPath();
    ctx.moveTo(hx + 20, 60);
    ctx.lineTo(hx + 164, 60);
    ctx.lineTo(hx + 214, 382);
    ctx.lineTo(hx - 24, 382);
    ctx.closePath();
    ctx.fill();
  } else {
    const mistAlpha = state.fuses.heater === 0 ? 0.34 : 0.20;
    const mistGrad = ctx.createLinearGradient(0, 60, 0, 320);
    mistGrad.addColorStop(0, `rgba(186, 230, 253, ${mistAlpha + severity * 0.16})`);
    mistGrad.addColorStop(0.5, `rgba(56, 189, 248, ${mistAlpha * 0.55})`);
    mistGrad.addColorStop(1, 'rgba(0, 119, 255, 0)');
    ctx.fillStyle = mistGrad;
    ctx.beginPath();
    ctx.moveTo(hx + 14, 60);
    ctx.lineTo(hx + 170, 60);
    ctx.lineTo(hx + 226, 320);
    ctx.lineTo(hx - 42, 320);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Overhead Coolant Pipes — Hidden-in-Plain-Sight Clue (CYAN=4, AMBER=7, CRIMSON=2)
  const pipes = [
    { y: 78, color: '#0096c7', dark: '#023e8a', label: 'CYAN', digit: '4', bx: 472 },
    { y: 100, color: '#f59e0b', dark: '#92400e', label: 'AMBER', digit: '7', bx: 590 },
    { y: 122, color: '#e63946', dark: '#7f1d1d', label: 'CRIMSON', digit: '2', bx: 708 },
  ];

  for (let pi = 0; pi < pipes.length; pi++) {
    const p = pipes[pi];
    ctx.fillStyle = p.dark;
    ctx.fillRect(220, p.y - 2, 586, 18);
    ctx.fillStyle = p.color;
    ctx.fillRect(220, p.y, 586, 14);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(220, p.y + 2, 586, 3);

    // Pipe flange collars for industrial physicality
    for (const fx of [268, 396, 526, 650, 774]) {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(fx, p.y - 4, 8, 22);
      if (severity > 0.25) {
        ctx.fillStyle = `rgba(224, 244, 255, ${0.45 + severity * 0.45})`;
        ctx.beginPath();
        ctx.arc(fx + 4, p.y - 3, 4 + severity * 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Physical rime crust along upper pipe edge (leaving gauge badge unobstructed)
    drawRimeEdge(ctx, 224, p.y - 2, p.bx - 42, p.y - 2, 5.5, severity, 4100 + pi * 17, -1);
    drawRimeEdge(ctx, p.bx + 46, p.y - 2, 792, p.y - 2, 5.5, severity, 4200 + pi * 17, -1);

    // Hanging icicles beneath lowest crimson pipe & outer ends of top pipes
    if (pi === 2) {
      drawIcicleRow(ctx, 228, p.bx - 46, p.y + 16, 22, severity, 4300, 17);
      drawIcicleRow(ctx, p.bx + 50, 786, p.y + 16, 20, severity, 4311, 16);
    }

    // Bold valve gauge badge directly on pipe (always crisp, never frosted over)
    ctx.fillStyle = '#101824';
    drawRoundedRect(ctx, p.bx - 36, p.y - 9, 76, 30, 6);
    ctx.fill();
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 18px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(p.digit, p.bx + 22, p.y + 12);

    ctx.fillStyle = p.color;
    ctx.font = '900 10px Consolas, monospace';
    ctx.fillText(p.label.slice(0, 3), p.bx - 12, p.y + 10);
  }

  // UV Ceiling Fixture over Manifest & Crate
  const uvOn = state.fuses.uv >= 1;
  ctx.fillStyle = '#1e1b4b';
  ctx.fillRect(450, 14, 240, 16);
  ctx.fillStyle = uvOn ? '#a855f7' : '#475569';
  ctx.fillRect(462, 28, 216, 8);
  if (uvOn) {
    ctx.save();
    const pulse = 0.15 + Math.sin(timeSec * 4) * 0.03;
    const uvGrad = ctx.createLinearGradient(0, 36, 0, 520);
    uvGrad.addColorStop(0, `rgba(139, 92, 246, ${pulse + 0.12})`);
    uvGrad.addColorStop(1, 'rgba(109, 40, 217, 0.03)');
    ctx.fillStyle = uvGrad;
    ctx.beginPath();
    ctx.moveTo(462, 36);
    ctx.lineTo(678, 36);
    ctx.lineTo(745, 535);
    ctx.lineTo(270, 535);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

function drawPowerCables(ctx, state, timeSec, severity) {
  const routes = [
    { active: state.fuses.heater > 0, color: '#ff6b00', pts: [[138, 162], [138, 42], [248, 42]] },
    { active: state.fuses.uv > 0, color: '#9333ea', pts: [[162, 162], [162, 54], [452, 54], [452, 28]] },
    { active: state.fuses.valve > 0, color: '#06b6d4', pts: [[218, 286], [238, 366], [835, 366]] },
    { active: state.fuses.keypad > 0, color: '#ff2438', pts: [[218, 322], [232, 488], [835, 488]] },
  ];

  for (const r of routes) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    r.pts.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.strokeStyle = r.active ? '#101824' : severity > 0.45 ? '#38bdf8' : '#64748b';
    ctx.lineWidth = r.active ? 9 : 6;
    ctx.stroke();

    ctx.beginPath();
    r.pts.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.strokeStyle = r.active ? r.color : severity > 0.45 ? '#e0f2fe' : '#94a3b8';
    ctx.lineWidth = r.active ? 5 : 2.5;
    if (r.active) {
      ctx.setLineDash([14, 8]);
      ctx.lineDashOffset = -timeSec * 36;
    }
    ctx.stroke();
    ctx.restore();
  }
}

function drawBreakerBox(ctx, state, severity) {
  const x = 52;
  const y = 158;
  const w = 170;
  const h = 196;

  // Physical wall drop shadow
  ctx.fillStyle = 'rgba(10, 24, 40, 0.26)';
  drawRoundedRect(ctx, x + 7, y + 8, w, h, 8);
  ctx.fill();

  // Heavy industrial steel cabinet
  ctx.fillStyle = '#1b2b3a';
  drawRoundedRect(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = '#ffb703';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Header strip
  ctx.fillStyle = '#ffb703';
  ctx.fillRect(x + 4, y + 4, w - 8, 28);
  ctx.fillStyle = '#14181f';
  ctx.font = '900 13px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('BREAKER · 3 FUSES', x + w / 2, y + 23);

  const rows = [
    { label: 'HTR', count: state.fuses.heater, max: 3, color: '#ff6b00' },
    { label: 'UV', count: state.fuses.uv, max: 2, color: '#a855f7' },
    { label: 'VLV', count: state.fuses.valve, max: 1, color: '#06b6d4' },
    { label: 'PAD', count: state.fuses.keypad, max: 2, color: '#ff2438' },
  ];

  rows.forEach((row, idx) => {
    const ry = y + 42 + idx * 36;
    ctx.fillStyle = '#0f1a26';
    drawRoundedRect(ctx, x + 10, ry, w - 20, 28, 4);
    ctx.fill();

    ctx.fillStyle = '#e2f1fa';
    ctx.font = '900 13px Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(row.label, x + 18, ry + 19);

    for (let i = 0; i < row.max; i++) {
      const px = x + 64 + i * 31;
      const lit = i < row.count;
      ctx.fillStyle = lit ? row.color : '#283c52';
      drawRoundedRect(ctx, px, ry + 5, 25, 18, 3);
      ctx.fill();
      ctx.strokeStyle = lit ? '#ffffff' : '#476582';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  });

  // Physical rime crust & small icicles clinging to breaker box outer edges (zero occlusion of pips)
  drawRimeEdge(ctx, x - 1, y, x + w + 1, y, 7.5, severity, 6101, -1);
  drawRimeEdge(ctx, x, y + 6, x, y + h - 6, 7.5, severity, 6102, -1);
  drawRimeEdge(ctx, x + w, y + 8, x + w, y + h - 8, 6.0, severity, 6103, 1);
  drawRimeEdge(ctx, x + 4, y + h, x + w - 4, y + h, 6.5, severity, 6104, 1);
  drawIcicleRow(ctx, x + 10, x + w - 10, y + h + 2, 18, severity, 6105, 20);
}

function drawToolBasketAndIceBlock(ctx, state, severity) {
  // Left floor: Orange Tool Basket with cast shadow
  const bx = 56;
  const by = 438;
  ctx.fillStyle = 'rgba(10, 24, 40, 0.28)';
  ctx.beginPath();
  ctx.ellipse(bx + 78, by + 110, 82, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#d95d00';
  drawRoundedRect(ctx, bx, by + 26, 154, 82, 8);
  ctx.fill();
  ctx.strokeStyle = '#14181f';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#ff8c00';
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(bx + 14 + i * 35, by + 40, 22, 52);
  }
  ctx.fillStyle = '#14181f';
  ctx.font = '900 12px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('TOOL BASKET', bx + 77, by + 103);

  // Rime on basket rim when freezing
  drawRimeEdge(ctx, bx + 4, by + 26, bx + 150, by + 26, 5.5, severity, 6201, -1);

  if (!hasItemSafe(state, 'scraper')) {
    ctx.save();
    ctx.translate(bx + 102, by + 32);
    ctx.rotate(-0.35);
    ctx.fillStyle = '#ff2438';
    ctx.fillRect(-10, -34, 18, 44);
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(-16, -54, 30, 22);
    ctx.strokeStyle = '#14181f';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(-16, -54, 30, 22);
    ctx.restore();
  }

  // Steel table under Heater Vent + cast shadow
  const tx = 244;
  const ty = 468;
  ctx.fillStyle = 'rgba(10, 24, 40, 0.24)';
  ctx.beginPath();
  ctx.ellipse(tx + 96, ty + 78, 96, 11, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#476582';
  ctx.fillRect(tx, ty, 192, 16);
  ctx.fillStyle = '#24374a';
  ctx.fillRect(tx + 12, ty + 16, 14, 62);
  ctx.fillRect(tx + 166, ty + 16, 14, 62);

  // Icicles forming under the steel table rim at freezing temperatures
  drawRimeEdge(ctx, tx, ty + 16, tx + 192, ty + 16, 5.5, severity, 6301, 1);
  drawIcicleRow(ctx, tx + 28, tx + 162, ty + 16, 16, severity, 6302, 22);

  if (!state.iceThawed) {
    const ix = tx + 24;
    const iy = ty - 86;
    const iceGrad = ctx.createLinearGradient(ix, iy, ix + 144, iy + 86);
    iceGrad.addColorStop(0, '#bae6fd');
    iceGrad.addColorStop(0.5, '#38bdf8');
    iceGrad.addColorStop(1, '#0284c7');
    ctx.fillStyle = iceGrad;
    drawRoundedRect(ctx, ix, iy, 144, 86, 10);
    ctx.fill();
    ctx.strokeStyle = '#0369a1';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.moveTo(ix + 14, iy + 8);
    ctx.lineTo(ix + 64, iy + 8);
    ctx.lineTo(ix + 24, iy + 54);
    ctx.closePath();
    ctx.fill();

    ctx.save();
    ctx.translate(ix + 72, iy + 46);
    ctx.rotate(-0.2);
    ctx.strokeStyle = '#ffb703';
    ctx.fillStyle = '#ffb703';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(-22, 0, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillRect(-10, -4, 42, 8);
    ctx.fillRect(14, 4, 7, 10);
    ctx.fillRect(25, 4, 7, 12);
    ctx.restore();

    ctx.fillStyle = state.fuses.heater >= 2 ? '#ff6b00' : '#0c4a6e';
    drawRoundedRect(ctx, ix + 10, iy - 22, 124, 20, 4);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(state.fuses.heater >= 2 ? 'SOFTENING · SCRAPE!' : 'FROZEN KEY BLOCK', ix + 72, iy - 8);
  } else {
    // Re-frozen puddle glistens pale crystal blue when room drops cold again
    ctx.fillStyle = severity > 0.45 ? 'rgba(186, 230, 253, 0.80)' : 'rgba(14, 165, 233, 0.55)';
    ctx.beginPath();
    ctx.ellipse(tx + 96, ty - 2, 68, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    if (severity > 0.45) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.fillStyle = '#0f172a';
    ctx.font = '900 12px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ICE THAWED · KEY TAKEN', tx + 96, ty - 18);
  }
}

function drawCenterClueWallAndCrate(ctx, state, timeSec, severity) {
  // 1) Shipping Manifest Clipboard
  const mx = 274;
  const my = 164;
  const mw = 204;
  const mh = 166;

  ctx.fillStyle = 'rgba(10, 24, 40, 0.22)';
  drawRoundedRect(ctx, mx + 6, my + 7, mw, mh, 6);
  ctx.fill();

  ctx.fillStyle = '#334155';
  drawRoundedRect(ctx, mx, my, mw, mh, 6);
  ctx.fill();
  ctx.fillStyle = '#fffbeb';
  ctx.fillRect(mx + 12, my + 16, mw - 24, mh - 28);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(mx + 68, my + 6, 68, 16);

  ctx.fillStyle = '#14181f';
  ctx.font = '900 13px Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('BAY 04 MANIFEST', mx + 22, my + 40);
  ctx.fillStyle = '#dc2626';
  ctx.font = '900 11px Consolas, monospace';
  ctx.fillText('VALVE RING ORDER:', mx + 22, my + 60);

  if (state.fuses.uv >= 1) {
    ctx.fillStyle = '#1e1038';
    drawRoundedRect(ctx, mx + 18, my + 70, mw - 36, 74, 5);
    ctx.fill();
    ctx.strokeStyle = '#a855f7';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.font = '900 13px Consolas, monospace';
    ctx.fillText('1. OUTER : CYAN', mx + 28, my + 92);
    ctx.fillStyle = '#fbbf24';
    ctx.fillText('2. MID   : AMBER', mx + 28, my + 112);
    ctx.fillStyle = '#f87171';
    ctx.fillText('3. INNER : CRIMSON', mx + 28, my + 132);
  } else {
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 12px Consolas, monospace';
    ctx.fillText('--- UV INK ---', mx + 24, my + 95);
    ctx.fillText('ROUTE 1 UV FUSE', mx + 24, my + 116);
    ctx.fillText('TO ILLUMINATE', mx + 24, my + 134);
  }

  // Light rime only along outer top/bottom edges of clipboard frame
  drawRimeEdge(ctx, mx + 2, my, mx + 64, my, 4.5, severity * 0.8, 6401, -1);
  drawRimeEdge(ctx, mx + 140, my, mx + mw - 2, my, 4.5, severity * 0.8, 6402, -1);

  // 2) Frost-Ink Metal Panel (Core Thermal Dilemma — glows bright blue <= -10°C!)
  const fx = 506;
  const fy = 164;
  const fw = 230;
  const fh = 168;
  const frostVisible = state.tempC <= FROST_INK_THRESHOLD_C;

  ctx.fillStyle = 'rgba(10, 24, 40, 0.24)';
  drawRoundedRect(ctx, fx + 6, fy + 7, fw, fh, 8);
  ctx.fill();

  ctx.fillStyle = frostVisible ? '#0a2540' : '#89afc7';
  drawRoundedRect(ctx, fx, fy, fw, fh, 8);
  ctx.fill();
  ctx.strokeStyle = frostVisible ? '#0077ff' : '#33536b';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Rime crust around the metal rim of Frost Panel (keeps digits crystal clear)
  drawRimeEdge(ctx, fx + 4, fy, fx + fw - 4, fy, 6.5, severity, 6501, -1);
  drawRimeEdge(ctx, fx + 4, fy + fh, fx + fw - 4, fy + fh, 5.5, severity, 6502, 1);

  ctx.fillStyle = frostVisible ? '#38bdf8' : '#1e3a52';
  ctx.font = '900 12px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('THERMO FROST PANEL', fx + fw / 2, fy + 24);

  if (frostVisible) {
    ctx.save();
    ctx.shadowColor = '#00b4d8';
    ctx.shadowBlur = 14 + Math.sin(timeSec * 5) * 4;
    ctx.fillStyle = '#7dd3fc';
    ctx.font = '900 54px Consolas, monospace';
    ctx.fillText('--19', fx + fw / 2, fy + 98);
    ctx.restore();

    ctx.fillStyle = '#bae6fd';
    ctx.font = '900 12px Consolas, monospace';
    ctx.fillText('FROST-INK ACTIVE (<= -10°C)', fx + fw / 2, fy + 130);
    ctx.fillStyle = '#ffb703';
    ctx.fillText('KEYPAD SUFFIX · 2 PAD FUSES', fx + fw / 2, fy + 150);
  } else {
    ctx.fillStyle = '#dceef8';
    ctx.font = '900 22px Consolas, monospace';
    ctx.fillText('? ? ? ?', fx + fw / 2, fy + 86);
    ctx.fillStyle = '#0f2940';
    ctx.font = '800 12px Consolas, monospace';
    ctx.fillText('CHILL ROOM <= -10°C', fx + fw / 2, fy + 122);
    ctx.fillText('PULL HEATER FUSES', fx + fw / 2, fy + 142);
  }

  // 3) Cargo Crate #04 on the floor with cast shadow & rime rim
  const cx = 484;
  const cy = 382;
  const cw = 246;
  const ch = 154;

  ctx.fillStyle = 'rgba(10, 24, 40, 0.28)';
  ctx.beginPath();
  ctx.ellipse(cx + cw / 2, cy + ch + 4, cw * 0.52, 12, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#2c4a63';
  drawRoundedRect(ctx, cx, cy, cw, ch, 8);
  ctx.fill();
  ctx.strokeStyle = '#101824';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = state.crateOpened ? '#162838' : '#3d6382';
  ctx.fillRect(cx + 12, cy + 12, cw - 24, 34);

  ctx.fillStyle = '#ffb703';
  ctx.font = '900 14px Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('CARGO CRATE #04', cx + 22, cy + 34);

  if (state.fuses.uv >= 1) {
    ctx.fillStyle = '#1e1038';
    drawRoundedRect(ctx, cx + 22, cy + 56, cw - 44, 78, 6);
    ctx.fill();
    ctx.strokeStyle = '#a855f7';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#e9d5ff';
    ctx.font = '900 12px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('UV BATCH PREFIX:', cx + cw / 2, cy + 78);
    ctx.fillStyle = '#c084fc';
    ctx.font = '900 38px Consolas, monospace';
    ctx.fillText('47--', cx + cw / 2, cy + 120);
  } else {
    ctx.fillStyle = '#cbe2f2';
    ctx.font = '800 13px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(state.crateOpened ? 'CRYO TAG FOUND' : 'CLICK TO OPEN CRATE', cx + cw / 2, cy + 88);
    ctx.fillStyle = '#93c5fd';
    ctx.font = '800 11px Consolas, monospace';
    ctx.fillText('FAINT UV STAMP INSIDE', cx + cw / 2, cy + 114);
  }

  // Rime crust on Cargo Crate outer top & side edges
  drawRimeEdge(ctx, cx + 4, cy, cx + cw - 4, cy, 6.5, severity, 6601, -1);
  drawRimeEdge(ctx, cx, cy + 8, cx, cy + ch - 12, 5.5, severity, 6602, -1);
  drawRimeEdge(ctx, cx + cw, cy + 8, cx + cw, cy + ch - 12, 5.5, severity, 6603, 1);
}

function drawYellowHazardDoorAndLocks(ctx, state, timeSec, severity) {
  const dx = 808;
  const dy = 56;
  const dw = 426;
  const dh = 528;

  // Heavy door frame with diagonal yellow-black hazard border
  drawHazardStripes(ctx, dx - 18, dy - 16, dw + 36, dh + 18, 18);
  ctx.strokeStyle = '#101824';
  ctx.lineWidth = 5;
  ctx.strokeRect(dx - 18, dy - 16, dw + 36, dh + 18);

  // Warm corridor revealed behind the sliding door when escaped!
  const slideOffset = Math.round(state.doorOpenProgress * 220);
  if (slideOffset > 0) {
    const exitGrad = ctx.createLinearGradient(dx, dy, dx + 260, dy + dh);
    exitGrad.addColorStop(0, '#fff3b0');
    exitGrad.addColorStop(0.5, '#ff9f1c');
    exitGrad.addColorStop(1, '#e76f51');
    ctx.fillStyle = exitGrad;
    ctx.fillRect(dx, dy, dw, dh);

    ctx.fillStyle = '#14181f';
    ctx.font = '900 26px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('CORRIDOR EXIT', dx + 112, dy + 220);
    ctx.font = '900 36px Consolas, monospace';
    ctx.fillText('+21°C', dx + 112, dy + 264);
    ctx.font = '900 16px Consolas, monospace';
    ctx.fillText('SAFE ZONE', dx + 112, dy + 298);
  }

  // Sliding Yellow Steel Blast Door
  ctx.save();
  ctx.beginPath();
  ctx.rect(dx, dy, dw, dh);
  ctx.clip();

  const sx = dx + slideOffset;
  const doorGrad = ctx.createLinearGradient(sx, dy, sx + dw, dy + dh);
  doorGrad.addColorStop(0, '#ffc933');
  doorGrad.addColorStop(0.55, '#ffb703');
  doorGrad.addColorStop(1, '#e09100');
  ctx.fillStyle = doorGrad;
  ctx.fillRect(sx, dy, dw, dh);

  // Inner embossed door frame
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 4;
  ctx.strokeRect(sx + 16, dy + 16, dw - 32, dh - 32);

  // Top Header Stencil on Door
  ctx.fillStyle = '#14181f';
  ctx.fillRect(sx + 28, dy + 26, dw - 56, 54);
  ctx.fillStyle = '#ffb703';
  ctx.font = '900 22px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('EXIT BAY 04 · SEALED', sx + dw / 2, dy + 54);
  ctx.fillStyle = getUnlockedLockCount(state) === 3 ? '#4ade80' : '#ff4757';
  ctx.font = '900 14px Consolas, monospace';
  ctx.fillText(
    getUnlockedLockCount(state) === 3 ? 'ALL 3 LOCKS OPEN · DOOR UNSEALING' : `${getUnlockedLockCount(state)} OF 3 LOCKS OPEN`,
    sx + dw / 2,
    dy + 73,
  );

  // Frosted viewport window on upper right of door with growing window frost ferns
  const vx = sx + 220;
  const vy = dy + 102;
  const vw = 166;
  const vh = 98;
  ctx.fillStyle = '#8ccde9';
  drawRoundedRect(ctx, vx, vy, vw, vh, 8);
  ctx.fill();

  if (severity > 0.2) {
    ctx.save();
    drawRoundedRect(ctx, vx + 2, vy + 2, vw - 4, vh - 4, 6);
    ctx.clip();
    const wRand = seededRand(8123);
    drawFrostDendrite(ctx, vx + 4, vy + 4, 0.52, 26 + severity * 44, 3, severity, wRand);
    drawFrostDendrite(ctx, vx + vw - 4, vy + 4, Math.PI - 0.52, 26 + severity * 44, 3, severity, wRand);
    drawFrostDendrite(ctx, vx + 4, vy + vh - 4, -0.45, 22 + severity * 38, 3, severity, wRand);
    drawFrostDendrite(ctx, vx + vw - 4, vy + vh - 4, Math.PI + 0.45, 22 + severity * 38, 3, severity, wRand);
    drawRimeEdge(ctx, vx, vy, vx + vw, vy, 7, severity, 8124, 1);
    drawRimeEdge(ctx, vx, vy + vh, vx + vw, vy + vh, 7, severity, 8125, -1);
    ctx.restore();
  }

  ctx.strokeStyle = '#14181f';
  ctx.lineWidth = 5;
  drawRoundedRect(ctx, vx, vy, vw, vh, 8);
  ctx.stroke();

  // Giant heavy pull handle on right side + frozen rime along top of handle
  ctx.fillStyle = '#1e293b';
  drawRoundedRect(ctx, sx + 344, dy + 250, 32, 178, 8);
  ctx.fill();
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(sx + 352, dy + 264, 16, 150);
  drawRimeEdge(ctx, sx + 344, dy + 250, sx + 376, dy + 250, 6.5, severity, 8130, -1);
  drawIcicleRow(ctx, sx + 346, sx + 374, dy + 428, 18, severity, 8131, 10);

  // Large Bay Warning Stencil
  ctx.fillStyle = 'rgba(20, 24, 31, 0.88)';
  ctx.font = '900 44px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('04', sx + 286, dy + 354);
  ctx.font = '900 14px Consolas, monospace';
  ctx.fillText('BLAST CHILLER', sx + 286, dy + 378);

  // Physical rime crust frozen inside the perimeter door seams (kept completely clear of lock cards)
  drawRimeEdge(ctx, sx + 2, dy + 2, sx + dw - 2, dy + 2, 10, severity, 8201, 1);
  drawRimeEdge(ctx, sx + 2, dy + dh - 2, sx + dw - 2, dy + dh - 2, 12, severity, 8202, -1);
  drawRimeEdge(ctx, sx + dw - 2, dy + 10, sx + dw - 2, dy + dh - 10, 11, severity, 8203, -1);
  drawRimeEdge(ctx, sx + 2, dy + 10, sx + 2, dy + 122, 10, severity, 8204, 1);

  // 3 EXPLICIT LOCK STATIONS ON LEFT EDGE OF DOOR (100% readable at 320px, never occluded by frost)
  const lockCards = [
    {
      id: 'padlock',
      num: '1',
      title: 'PADLOCK',
      sub: state.locks.padlock ? 'OPEN ✓' : 'CHAIN KEY',
      open: state.locks.padlock,
      y: dy + 130,
    },
    {
      id: 'valve',
      num: '2',
      title: 'VALVE DIAL',
      sub: state.locks.valve ? '4-7-2 ✓' : '1 VLV FUSE',
      open: state.locks.valve,
      y: dy + 256,
    },
    {
      id: 'keypad',
      num: '3',
      title: 'KEYPAD',
      sub: state.locks.keypad ? 'GRANTED ✓' : '2 PAD FUSES',
      open: state.locks.keypad,
      y: dy + 384,
    },
  ];

  for (const lc of lockCards) {
    const lx = sx + 26;
    ctx.fillStyle = '#14181f';
    drawRoundedRect(ctx, lx, lc.y, 168, 108, 8);
    ctx.fill();
    ctx.strokeStyle = lc.open ? '#12b852' : '#ff2438';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Status LED
    ctx.fillStyle = lc.open ? '#22c55e' : '#ff2438';
    ctx.beginPath();
    ctx.arc(lx + 148, lc.y + 20, 8, 0, Math.PI * 2);
    ctx.fill();

    // Lock icon sketch
    if (lc.id === 'padlock') {
      ctx.strokeStyle = lc.open ? '#22c55e' : '#ffb703';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(lx + 34, lc.y + 44, 12, Math.PI, lc.open ? Math.PI * 1.7 : 0);
      ctx.stroke();
      ctx.fillStyle = lc.open ? '#16a34a' : '#ffb703';
      drawRoundedRect(ctx, lx + 20, lc.y + 44, 28, 24, 4);
      ctx.fill();
    } else if (lc.id === 'valve') {
      ctx.strokeStyle = '#00b4d8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(lx + 34, lc.y + 54, 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(lx + 34, lc.y + 54, 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(lx + 34, lc.y + 54, 4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#0a2540';
      ctx.fillRect(lx + 16, lc.y + 34, 38, 16);
      ctx.fillStyle = lc.open ? '#4ade80' : '#38bdf8';
      ctx.font = '900 10px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(lc.open ? '4719' : '----', lx + 35, lc.y + 46);
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(lx + 18 + c * 12, lc.y + 54 + r * 10, 8, 6);
        }
      }
    }

    // Lock Text (tight-padding safe)
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 13px Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`${lc.num}. ${lc.title}`, lx + 62, lc.y + 48);

    ctx.fillStyle = lc.open ? '#4ade80' : '#fde047';
    ctx.font = '900 13px Consolas, monospace';
    ctx.fillText(lc.sub, lx + 62, lc.y + 72);

    ctx.fillStyle = lc.open ? '#14532d' : '#3b0d14';
    drawRoundedRect(ctx, lx + 14, lc.y + 82, 140, 18, 4);
    ctx.fill();
    ctx.fillStyle = lc.open ? '#86efac' : '#fda4af';
    ctx.font = '900 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(lc.open ? 'UNLATCHED' : 'LOCKED', lx + 84, lc.y + 95);
  }

  ctx.restore();

  // Heavy rime & icicles along the outer hazard door frame seams
  drawRimeEdge(ctx, dx - 18, dy - 16, dx + dw + 18, dy - 16, 10, severity, 8301, -1);
  drawRimeEdge(ctx, dx - 18, dy - 14, dx - 18, dy + dh, 10, severity, 8302, -1);
  drawRimeEdge(ctx, dx + dw + 18, dy - 14, dx + dw + 18, dy + dh, 10, severity, 8303, 1);
  drawIcicleRow(ctx, dx - 12, dx + dw + 10, dy - 12, 26, severity, 8304, 24);

  // Emergency Strobe Beacon above door (blinks bright red at <= -10°C!)
  const coldAlarm = state.tempC <= FROST_INK_THRESHOLD_C && state.status === 'playing';
  const bx = dx + dw / 2;
  const by = 24;
  ctx.fillStyle = '#14181f';
  ctx.fillRect(bx - 24, by + 6, 48, 14);
  ctx.fillStyle = coldAlarm ? '#ff2438' : '#7f1d1d';
  ctx.beginPath();
  ctx.arc(bx, by + 6, 16, Math.PI, 0);
  ctx.fill();
  if (coldAlarm) {
    const glow = 0.38 + Math.abs(Math.sin(timeSec * 6)) * 0.44;
    const rad = ctx.createRadialGradient(bx, by, 4, bx, by, 104);
    rad.addColorStop(0, `rgba(255, 36, 56, ${glow})`);
    rad.addColorStop(1, 'rgba(255, 36, 56, 0)');
    ctx.fillStyle = rad;
    ctx.beginPath();
    ctx.arc(bx, by, 104, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Dense physical cold vapor pooling across the freezer floor, rising thicker as temp falls.
 */
function drawFloorColdVapor(ctx, timeSec, severity) {
  if (severity < 0.12) return;
  ctx.save();

  // Base pooling vapor bank hugging the floor (y = 460..610)
  const poolTop = 532 - severity * 86;
  const poolGrad = ctx.createLinearGradient(0, poolTop, 0, 610);
  poolGrad.addColorStop(0, 'rgba(219, 244, 255, 0)');
  poolGrad.addColorStop(0.45, `rgba(186, 230, 253, ${0.14 + severity * 0.28})`);
  poolGrad.addColorStop(0.82, `rgba(224, 244, 255, ${0.26 + severity * 0.36})`);
  poolGrad.addColorStop(1, `rgba(147, 197, 253, ${0.32 + severity * 0.38})`);
  ctx.fillStyle = poolGrad;
  ctx.fillRect(0, poolTop, 1280, 610 - poolTop);

  // Rolling cold vapor billows drifting across floor & pooling at door threshold
  const billowCount = Math.floor(8 + severity * 14);
  const rand = seededRand(9042);
  for (let i = 0; i < billowCount; i++) {
    const speed = 10 + (i % 4) * 5;
    const baseX = rand() * 1440;
    const cx = ((baseX + timeSec * speed) % 1480) - 100;
    const cy = 594 - rand() * (34 + severity * 64);
    const rx = 75 + rand() * (70 + severity * 70);
    const ry = 16 + rand() * (14 + severity * 20);
    const alpha = (0.09 + severity * 0.22) * (0.65 + 0.35 * Math.sin(timeSec * 1.6 + i));

    const bGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, rx);
    bGrad.addColorStop(0, `rgba(240, 250, 255, ${alpha})`);
    bGrad.addColorStop(0.55, `rgba(186, 230, 253, ${alpha * 0.6})`);
    bGrad.addColorStop(1, 'rgba(125, 211, 252, 0)');
    ctx.fillStyle = bGrad;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}

/**
 * Irregular organic crystalline frost spreading inward from walls and corners.
 * Density and inward reach scale directly with temperature while keeping locks,
 * clues, inventory, and HUD text unobstructed.
 */
function drawCrystallineFrostEncroachment(ctx, timeSec, severity) {
  if (severity <= 0.08) return;

  ctx.save();

  // Cold atmospheric depth vignette hugging the room perimeter
  const edgeGrad = ctx.createRadialGradient(640, 305, 420 - severity * 115, 640, 305, 760);
  edgeGrad.addColorStop(0, 'rgba(0, 119, 255, 0)');
  edgeGrad.addColorStop(0.75, `rgba(2, 132, 199, ${0.06 + severity * 0.14})`);
  edgeGrad.addColorStop(1, `rgba(0, 95, 215, ${0.18 + severity * 0.34})`);
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(0, 0, 1280, 610);

  // Irregular frost crust along all 4 room boundary walls
  drawRimeEdge(ctx, 0, 0, 1280, 0, 10 + severity * 12, severity, 7001, 1);
  drawRimeEdge(ctx, 0, 610, 1280, 610, 9 + severity * 12, severity, 7002, -1);
  drawRimeEdge(ctx, 0, 0, 0, 610, 12 + severity * 16, severity, 7003, 1);
  drawRimeEdge(ctx, 1280, 0, 1280, 610, 12 + severity * 16, severity, 7004, -1);

  // Hanging ceiling icicles across upper perimeter (leaving heater & UV fixture legible)
  drawIcicleRow(ctx, 8, 232, 4, 28, severity, 7010, 22);
  drawIcicleRow(ctx, 710, 1272, 4, 30, severity, 7011, 20);

  // Organic crystalline dendrite networks growing from corners & wall margins
  // Anchors carefully chosen so they frame the bay aggressively WITHOUT overlapping locks or clues
  const dendriteAnchors = [
    // Top-left corner fan
    { x: 0, y: 0, angle: 0.42, len: 55 + severity * 105, depth: 4, seed: 101 },
    { x: 0, y: 24, angle: 0.24, len: 48 + severity * 88, depth: 3, seed: 102 },
    { x: 36, y: 0, angle: 0.78, len: 42 + severity * 78, depth: 3, seed: 103 },
    { x: 0, y: 98, angle: 0.18, len: 30 + severity * 56, depth: 3, seed: 104 },
    // Left wall lower margin
    { x: 0, y: 378, angle: -0.22, len: 28 + severity * 48, depth: 3, seed: 105 },
    { x: 0, y: 545, angle: -0.48, len: 36 + severity * 64, depth: 3, seed: 106 },
    { x: 0, y: 610, angle: -0.62, len: 52 + severity * 86, depth: 4, seed: 107 },
    // Top-right corner fan (above/right of hazard frame)
    { x: 1280, y: 0, angle: Math.PI - 0.46, len: 56 + severity * 105, depth: 4, seed: 201 },
    { x: 1280, y: 34, angle: Math.PI - 0.22, len: 44 + severity * 78, depth: 3, seed: 202 },
    { x: 1228, y: 0, angle: Math.PI - 0.92, len: 38 + severity * 68, depth: 3, seed: 203 },
    // Right wall outer margin (stays right of door handle)
    { x: 1280, y: 220, angle: Math.PI + 0.12, len: 24 + severity * 46, depth: 3, seed: 204 },
    { x: 1280, y: 420, angle: Math.PI - 0.16, len: 26 + severity * 52, depth: 3, seed: 205 },
    // Bottom-right corner fan (kept clear of 3. KEYPAD card on left edge of door)
    { x: 1280, y: 610, angle: Math.PI + 0.56, len: 52 + severity * 98, depth: 4, seed: 206 },
    { x: 1218, y: 610, angle: Math.PI + 0.98, len: 40 + severity * 74, depth: 3, seed: 207 },
    // Top wall mid-gap crystals
    { x: 760, y: 0, angle: 1.48, len: 24 + severity * 44, depth: 3, seed: 301 },
    { x: 440, y: 0, angle: 1.62, len: 20 + severity * 34, depth: 2, seed: 302 },
    // Bottom wall mid-floor frost tendrils
    { x: 455, y: 610, angle: -1.42, len: 22 + severity * 42, depth: 3, seed: 303 },
    { x: 778, y: 610, angle: -1.65, len: 26 + severity * 48, depth: 3, seed: 304 },
  ];

  ctx.lineCap = 'round';
  for (const a of dendriteAnchors) {
    // At light cold (-8C, sev ~0.30), only primary corners & larger branches appear
    if (severity < 0.4 && a.depth <= 3 && a.seed > 103 && a.seed < 206 && a.seed !== 201) continue;
    const rand = seededRand(a.seed);
    drawFrostDendrite(ctx, a.x, a.y, a.angle, a.len, a.depth, severity, rand);
  }

  // Drifting ice crystals & freezing mist particles suspended in the air
  const particleCount = Math.floor(14 + severity * 34);
  for (let i = 0; i < particleCount; i++) {
    const px = ((i * 97 + timeSec * (14 + (i % 5) * 6)) % 1280);
    const py = ((i * 53 + timeSec * (10 + (i % 3) * 7)) % 610);
    const sz = 1.6 + (i % 3) * (0.7 + severity * 0.5);
    ctx.fillStyle = i % 3 === 0
      ? `rgba(255, 255, 255, ${0.5 + severity * 0.4})`
      : `rgba(186, 230, 253, ${0.4 + severity * 0.42})`;
    ctx.beginPath();
    ctx.arc(px, py, sz, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawHotspotHighlights(ctx, state) {
  if (state.status !== 'playing' || state.activeOverlay) return;
  const focused = ROOM_HOTSPOTS[state.focusedHotspotIndex];
  const hovered = ROOM_HOTSPOTS.find((h) => h.id === state.hoveredHotspot);
  const active = hovered || focused;
  if (!active) return;

  ctx.save();
  ctx.strokeStyle = hovered ? '#ffb703' : '#00b4d8';
  ctx.lineWidth = 4;
  ctx.setLineDash([10, 6]);
  drawRoundedRect(ctx, active.x - 4, active.y - 4, active.w + 8, active.h + 8, 8);
  ctx.stroke();
  ctx.setLineDash([]);

  const label = active.label;
  ctx.font = '900 13px Consolas, monospace';
  const tw = ctx.measureText(label).width + 22;
  const lx = Math.max(12, Math.min(1268 - tw, active.x + active.w / 2 - tw / 2));
  const ly = Math.max(10, active.y - 32);

  ctx.fillStyle = '#101824';
  drawRoundedRect(ctx, lx, ly, tw, 24, 5);
  ctx.fill();
  ctx.strokeStyle = '#ffb703';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.fillText(label, lx + tw / 2, ly + 16);
  ctx.restore();
}

export function renderBayScene(ctx, state, timeSec) {
  const severity = getFreezeSeverity(state.tempC);
  ctx.clearRect(0, 0, 1280, 610);
  drawRoomArchitecture(ctx, state, severity);
  drawPowerCables(ctx, state, timeSec, severity);
  drawCeilingHeaterAndPipes(ctx, state, timeSec, severity);
  drawBreakerBox(ctx, state, severity);
  drawToolBasketAndIceBlock(ctx, state, severity);
  drawCenterClueWallAndCrate(ctx, state, timeSec, severity);
  drawYellowHazardDoorAndLocks(ctx, state, timeSec, severity);
  drawFloorColdVapor(ctx, timeSec, severity);
  drawCrystallineFrostEncroachment(ctx, timeSec, severity);
  drawHotspotHighlights(ctx, state);
}
