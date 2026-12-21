// renderer.js — Bright, high-contrast single-frame Blast-Chiller Bay 04 renderer with electric frost creep and 3-lock focal hierarchy

import { FROST_INK_THRESHOLD_C, getUnlockedLockCount } from './state.js';
import { ROOM_HOTSPOTS, hasItemSafe } from './renderer-helpers.js';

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

function drawRoomArchitecture(ctx, state) {
  const coldFactor = Math.max(0, Math.min(1, (-state.tempC - 4) / 16));

  // Ceiling bright industrial steel
  const ceilGrad = ctx.createLinearGradient(0, 0, 0, 70);
  ceilGrad.addColorStop(0, '#b7d4e5');
  ceilGrad.addColorStop(1, '#dceef8');
  ctx.fillStyle = ceilGrad;
  ctx.fillRect(0, 0, 1280, 68);

  // Back wall — bright crisp ice-white steel panels (never dark/muddy)
  const wallGrad = ctx.createLinearGradient(0, 68, 0, 448);
  wallGrad.addColorStop(0, coldFactor > 0.4 ? '#d9eefc' : '#eaf5fc');
  wallGrad.addColorStop(1, coldFactor > 0.4 ? '#bedef5' : '#d2e8f5');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, 68, 1280, 382);

  // Wall steel panel vertical seams and rivets
  ctx.strokeStyle = '#9cc0d6';
  ctx.lineWidth = 2;
  for (let x = 160; x < 1280; x += 160) {
    ctx.beginPath();
    ctx.moveTo(x, 68);
    ctx.lineTo(x, 450);
    ctx.stroke();
    ctx.fillStyle = '#7ea6bf';
    for (let y = 92; y < 440; y += 84) {
      ctx.beginPath();
      ctx.arc(x - 7, y, 2.5, 0, Math.PI * 2);
      ctx.arc(x + 7, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Mid-wall safety stripe band
  ctx.fillStyle = '#0e7490';
  ctx.fillRect(0, 344, 780, 12);
  ctx.fillStyle = '#0284c7';
  ctx.fillRect(0, 356, 780, 5);

  // Floor — bright ceramic mint-steel grid with perspective lines
  const floorGrad = ctx.createLinearGradient(0, 450, 0, 610);
  floorGrad.addColorStop(0, '#b6d5e6');
  floorGrad.addColorStop(1, '#8fb8cf');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, 450, 1280, 160);

  ctx.strokeStyle = '#6f9ab4';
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

  // Twin fluorescent ceiling lamps
  for (const lx of [140, 520]) {
    ctx.fillStyle = '#25394d';
    ctx.fillRect(lx, 12, 220, 18);
    ctx.fillStyle = state.fuses.heater === 0 ? '#bae6fd' : '#ffffff';
    ctx.fillRect(lx + 10, 26, 200, 10);
    ctx.save();
    ctx.fillStyle = state.fuses.heater === 0 ? 'rgba(125,211,252,0.16)' : 'rgba(255,255,255,0.24)';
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

function drawCeilingHeaterAndPipes(ctx, state, timeSec) {
  // Overhead Heater Unit above the Ice Block
  const hx = 248;
  const hy = 8;
  ctx.fillStyle = '#1d2d3d';
  drawRoundedRect(ctx, hx, hy, 184, 52, 6);
  ctx.fill();
  ctx.strokeStyle = '#ffb703';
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

  // Warmth cone or cold mist from heater vent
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
  } else if (state.fuses.heater === 0) {
    const mistGrad = ctx.createLinearGradient(0, 60, 0, 260);
    mistGrad.addColorStop(0, 'rgba(0, 119, 255, 0.28)');
    mistGrad.addColorStop(1, 'rgba(0, 119, 255, 0.0)');
    ctx.fillStyle = mistGrad;
    ctx.fillRect(hx - 10, 60, 204, 200);
  }
  ctx.restore();

  // Overhead Coolant Pipes — Hidden-in-Plain-Sight Clue (CYAN=4, AMBER=7, CRIMSON=2)
  const pipes = [
    { y: 78, color: '#0096c7', dark: '#023e8a', label: 'CYAN', digit: '4', bx: 472 },
    { y: 100, color: '#f59e0b', dark: '#92400e', label: 'AMBER', digit: '7', bx: 590 },
    { y: 122, color: '#e63946', dark: '#7f1d1d', label: 'CRIMSON', digit: '2', bx: 708 },
  ];

  for (const p of pipes) {
    ctx.fillStyle = p.dark;
    ctx.fillRect(220, p.y - 2, 586, 18);
    ctx.fillStyle = p.color;
    ctx.fillRect(220, p.y, 586, 14);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(220, p.y + 2, 586, 3);

    // Bold valve gauge badge directly on pipe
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
    const pulse = 0.16 + Math.sin(timeSec * 4) * 0.03;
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

function drawPowerCables(ctx, state, timeSec) {
  const routes = [
    { active: state.fuses.heater > 0, count: state.fuses.heater, color: '#ff6b00', pts: [[138, 162], [138, 42], [248, 42]] },
    { active: state.fuses.uv > 0, count: state.fuses.uv, color: '#9333ea', pts: [[162, 162], [162, 54], [452, 54], [452, 28]] },
    { active: state.fuses.valve > 0, count: state.fuses.valve, color: '#06b6d4', pts: [[218, 286], [238, 366], [835, 366]] },
    { active: state.fuses.keypad > 0, count: state.fuses.keypad, color: '#ff2438', pts: [[218, 322], [232, 488], [835, 488]] },
  ];

  for (const r of routes) {
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    r.pts.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.strokeStyle = r.active ? '#101824' : '#64748b';
    ctx.lineWidth = r.active ? 9 : 5;
    ctx.stroke();

    ctx.beginPath();
    r.pts.forEach(([px, py], idx) => (idx === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py)));
    ctx.strokeStyle = r.active ? r.color : '#94a3b8';
    ctx.lineWidth = r.active ? 5 : 2;
    if (r.active) {
      ctx.setLineDash([14, 8]);
      ctx.lineDashOffset = -timeSec * 36;
    }
    ctx.stroke();
    ctx.restore();
  }
}

function drawBreakerBox(ctx, state) {
  const x = 52;
  const y = 158;
  const w = 170;
  const h = 196;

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
}

function drawToolBasketAndIceBlock(ctx, state) {
  // Left floor: Orange Tool Basket
  const bx = 56;
  const by = 438;
  ctx.fillStyle = '#d95d00';
  drawRoundedRect(ctx, bx, by + 26, 154, 82, 8);
  ctx.fill();
  ctx.strokeStyle = '#14181f';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Basket ribs
  ctx.fillStyle = '#ff8c00';
  for (let i = 0; i < 4; i++) {
    ctx.fillRect(bx + 14 + i * 35, by + 40, 22, 52);
  }
  ctx.fillStyle = '#14181f';
  ctx.font = '900 12px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('TOOL BASKET', bx + 77, by + 103);

  // Ice Scraper sticking out if not yet picked up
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

  // Frozen Key Block on steel table under Heater Vent
  const tx = 244;
  const ty = 468;
  ctx.fillStyle = '#476582';
  ctx.fillRect(tx, ty, 192, 16);
  ctx.fillStyle = '#24374a';
  ctx.fillRect(tx + 12, ty + 16, 14, 62);
  ctx.fillRect(tx + 166, ty + 16, 14, 62);

  if (!state.iceThawed) {
    // Sparkling ice cube block with Brass Chain Key visible inside!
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

    // Specular ice facets
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath();
    ctx.moveTo(ix + 14, iy + 8);
    ctx.lineTo(ix + 64, iy + 8);
    ctx.lineTo(ix + 24, iy + 54);
    ctx.closePath();
    ctx.fill();

    // Brass Key silhouette trapped inside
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

    // Status tag
    ctx.fillStyle = state.fuses.heater >= 2 ? '#ff6b00' : '#0c4a6e';
    drawRoundedRect(ctx, ix + 10, iy - 22, 124, 20, 4);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(state.fuses.heater >= 2 ? 'SOFTENING · SCRAPE!' : 'FROZEN KEY BLOCK', ix + 72, iy - 8);
  } else {
    // Melted puddle
    ctx.fillStyle = 'rgba(14, 165, 233, 0.55)';
    ctx.beginPath();
    ctx.ellipse(tx + 96, ty - 2, 68, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0f172a';
    ctx.font = '900 12px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('ICE THAWED · KEY TAKEN', tx + 96, ty - 18);
  }
}

function drawCenterClueWallAndCrate(ctx, state, timeSec) {
  // 1) Shipping Manifest Clipboard
  const mx = 274;
  const my = 164;
  const mw = 204;
  const mh = 166;

  ctx.fillStyle = '#334155';
  drawRoundedRect(ctx, mx, my, mw, mh, 6);
  ctx.fill();
  ctx.fillStyle = '#fffbeb';
  ctx.fillRect(mx + 12, my + 16, mw - 24, mh - 28);
  // Metal clip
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
    // Glowing UV markings right on the wall!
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

  // 2) Frost-Ink Metal Panel (Core Thermal Dilemma — glows bright blue <= -10°C!)
  const fx = 506;
  const fy = 164;
  const fw = 230;
  const fh = 168;
  const frostVisible = state.tempC <= FROST_INK_THRESHOLD_C;

  ctx.fillStyle = frostVisible ? '#0a2540' : '#89afc7';
  drawRoundedRect(ctx, fx, fy, fw, fh, 8);
  ctx.fill();
  ctx.strokeStyle = frostVisible ? '#0077ff' : '#33536b';
  ctx.lineWidth = 4;
  ctx.stroke();

  ctx.fillStyle = frostVisible ? '#38bdf8' : '#1e3a52';
  ctx.font = '900 12px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('THERMO FROST PANEL', fx + fw / 2, fy + 24);

  if (frostVisible) {
    // Bright electric blue glowing frost-ink digits readable at 320px!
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

  // 3) Cargo Crate #04 on the floor
  const cx = 484;
  const cy = 382;
  const cw = 246;
  const ch = 154;

  ctx.fillStyle = '#2c4a63';
  drawRoundedRect(ctx, cx, cy, cw, ch, 8);
  ctx.fill();
  ctx.strokeStyle = '#101824';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Lid open or closed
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
}

function drawYellowHazardDoorAndLocks(ctx, state, timeSec) {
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

  // Small frosted viewport window on upper right of door
  ctx.fillStyle = '#9fd8f2';
  drawRoundedRect(ctx, sx + 220, dy + 102, 166, 98, 8);
  ctx.fill();
  ctx.strokeStyle = '#14181f';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.moveTo(sx + 230, dy + 112);
  ctx.lineTo(sx + 290, dy + 112);
  ctx.lineTo(sx + 230, dy + 188);
  ctx.closePath();
  ctx.fill();

  // Giant heavy pull handle on right side
  ctx.fillStyle = '#1e293b';
  drawRoundedRect(ctx, sx + 344, dy + 250, 32, 178, 8);
  ctx.fill();
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(sx + 352, dy + 264, 16, 150);

  // Large Bay Warning Stencil
  ctx.fillStyle = 'rgba(20, 24, 31, 0.88)';
  ctx.font = '900 44px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('04', sx + 286, dy + 354);
  ctx.font = '900 14px Consolas, monospace';
  ctx.fillText('BLAST CHILLER', sx + 286, dy + 378);

  // 3 EXPLICIT LOCK STATIONS ON LEFT EDGE OF DOOR (High contrast, crisp at 320px)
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
    drawRoundedRect(ctx, lx, lc.y, 164, 108, 8);
    ctx.fill();
    ctx.strokeStyle = lc.open ? '#12b852' : '#ff2438';
    ctx.lineWidth = 4;
    ctx.stroke();

    // Status LED
    ctx.fillStyle = lc.open ? '#22c55e' : '#ff2438';
    ctx.beginPath();
    ctx.arc(lx + 144, lc.y + 20, 8, 0, Math.PI * 2);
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

    // Lock Text
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 14px Consolas, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`${lc.num}. ${lc.title}`, lx + 64, lc.y + 48);

    ctx.fillStyle = lc.open ? '#4ade80' : '#fde047';
    ctx.font = '900 13px Consolas, monospace';
    ctx.fillText(lc.sub, lx + 64, lc.y + 72);

    ctx.fillStyle = lc.open ? '#14532d' : '#3b0d14';
    drawRoundedRect(ctx, lx + 14, lc.y + 82, 136, 18, 4);
    ctx.fill();
    ctx.fillStyle = lc.open ? '#86efac' : '#fda4af';
    ctx.font = '900 11px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(lc.open ? 'UNLATCHED' : 'LOCKED', lx + 82, lc.y + 95);
  }

  ctx.restore();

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
    const glow = 0.35 + Math.abs(Math.sin(timeSec * 6)) * 0.45;
    const rad = ctx.createRadialGradient(bx, by, 4, bx, by, 96);
    rad.addColorStop(0, `rgba(255, 36, 56, ${glow})`);
    rad.addColorStop(1, 'rgba(255, 36, 56, 0)');
    ctx.fillStyle = rad;
    ctx.beginPath();
    ctx.arc(bx, by, 96, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawElectricFrostCreep(ctx, state, timeSec) {
  // Proportional jagged electric-blue ice crystals creeping inward from corners and edges
  const severity = Math.max(0, Math.min(1, (-state.tempC - 3) / 17));
  if (severity <= 0.04) return;

  ctx.save();
  const maxReach = 28 + severity * 140;

  // Cold vignette edge tint
  const edgeGrad = ctx.createRadialGradient(640, 305, 360 - severity * 110, 640, 305, 720);
  edgeGrad.addColorStop(0, 'rgba(0, 119, 255, 0)');
  edgeGrad.addColorStop(1, `rgba(0, 119, 255, ${0.14 + severity * 0.32})`);
  ctx.fillStyle = edgeGrad;
  ctx.fillRect(0, 0, 1280, 610);

  // Corner jagged crystal shards (high-saturation electric blue + white highlights)
  const corners = [
    { x: 0, y: 0, sx: 1, sy: 1 },
    { x: 1280, y: 0, sx: -1, sy: 1 },
    { x: 0, y: 610, sx: 1, sy: -1 },
    { x: 1280, y: 610, sx: -1, sy: -1 },
  ];

  for (const c of corners) {
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.scale(c.sx, c.sy);

    ctx.fillStyle = `rgba(0, 119, 255, ${0.32 + severity * 0.42})`;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(maxReach * 1.45, 0);
    ctx.lineTo(maxReach * 1.05, maxReach * 0.28);
    ctx.lineTo(maxReach * 1.25, maxReach * 0.52);
    ctx.lineTo(maxReach * 0.68, maxReach * 0.62);
    ctx.lineTo(maxReach * 0.56, maxReach * 1.02);
    ctx.lineTo(maxReach * 0.22, maxReach * 0.85);
    ctx.lineTo(0, maxReach * 1.25);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = `rgba(186, 230, 253, ${0.55 + severity * 0.4})`;
    ctx.lineWidth = 3;
    ctx.stroke();

    // Inner bright frost spike
    ctx.fillStyle = `rgba(125, 211, 252, ${0.35 + severity * 0.35})`;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(maxReach * 0.85, 0);
    ctx.lineTo(maxReach * 0.45, maxReach * 0.42);
    ctx.lineTo(0, maxReach * 0.78);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  // Drifting cold vapor flakes across the bay
  ctx.fillStyle = `rgba(224, 242, 254, ${0.45 + severity * 0.4})`;
  for (let i = 0; i < 24; i++) {
    const px = ((i * 97 + timeSec * (18 + (i % 5) * 6)) % 1280);
    const py = ((i * 53 + timeSec * (12 + (i % 3) * 8)) % 610);
    ctx.beginPath();
    ctx.arc(px, py, 2 + (i % 3), 0, Math.PI * 2);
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

  // Crisp floating label pill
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
  ctx.clearRect(0, 0, 1280, 610);
  drawRoomArchitecture(ctx, state);
  drawPowerCables(ctx, state, timeSec);
  drawCeilingHeaterAndPipes(ctx, state, timeSec);
  drawBreakerBox(ctx, state);
  drawToolBasketAndIceBlock(ctx, state);
  drawCenterClueWallAndCrate(ctx, state, timeSec);
  drawYellowHazardDoorAndLocks(ctx, state, timeSec);
  drawElectricFrostCreep(ctx, state, timeSec);
  drawHotspotHighlights(ctx, state);
}
