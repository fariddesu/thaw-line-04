// overlays.js — Tactile interactive overlays for 3-Fuse Breaker Box, Manifest/Frost Panel, 3-Ring Valve Dial, Override Keypad, and Stalled Hint

import {
  FUSE_STATION_LIMITS,
  FROST_INK_THRESHOLD_C,
  formatTempString,
  getTotalAllocatedFuses,
} from './state.js';
import { VALVE_TARGET, getContextualHint } from './puzzles.js';

function buildValveSvg(rings, unlocked) {
  const [r0, r1, r2] = rings;
  const a0 = r0 * 36;
  const a1 = r1 * 36;
  const a2 = r2 * 36;
  const ringColors = ['#0096c7', '#f59e0b', '#e63946'];

  const ticks = (radius, activeVal, color) => {
    let out = '';
    for (let d = 0; d < 10; d++) {
      const rad = ((d * 36 - 90) * Math.PI) / 180;
      const tx = 130 + Math.cos(rad) * radius;
      const ty = 130 + Math.sin(rad) * radius;
      const isActive = d === activeVal;
      out += `<text x="${tx.toFixed(1)}" y="${(ty + 4).toFixed(1)}" text-anchor="middle" font-family="Consolas, monospace" font-size="${isActive ? '16' : '12'}" font-weight="900" fill="${isActive ? '#ffffff' : '#cbd5e1'}">${d}</text>`;
    }
    return `<circle cx="130" cy="130" r="${radius + 14}" fill="none" stroke="${color}" stroke-width="18" opacity="0.92" />${out}`;
  };

  return `
    <svg viewBox="0 0 260 260" width="252" height="252" aria-label="3-Ring Pressure Valve Dial">
      <circle cx="130" cy="130" r="124" fill="#101824" stroke="${unlocked ? '#12b852' : '#ffb703'}" stroke-width="6" />
      <g transform="rotate(${-a0} 130 130)">${ticks(98, r0, ringColors[0])}</g>
      <g transform="rotate(${-a1} 130 130)">${ticks(66, r1, ringColors[1])}</g>
      <g transform="rotate(${-a2} 130 130)">${ticks(34, r2, ringColors[2])}</g>
      <circle cx="130" cy="130" r="16" fill="${unlocked ? '#12b852' : '#ffb703'}" stroke="#101824" stroke-width="3" />
      <polygon points="130,6 121,24 139,24" fill="#ffb703" stroke="#101824" stroke-width="2" />
      <line x1="130" y1="22" x2="130" y2="114" stroke="#ffffff" stroke-width="2.5" stroke-dasharray="4 3" opacity="0.85" />
    </svg>
  `;
}

export function renderActiveOverlay(state, overlayEl, actions) {
  if (!state.activeOverlay || state.status === 'frozen') {
    overlayEl.classList.add('hidden');
    overlayEl.classList.remove('side-mode');
    overlayEl.innerHTML = '';
    return;
  }

  overlayEl.classList.remove('hidden');
  // Keep station overlays offset left so the Yellow Hazard Door & 3 Locks remain clearly visible!
  const useSide =
    state.activeOverlay === 'breaker' ||
    state.activeOverlay === 'manifest' ||
    state.activeOverlay === 'frost' ||
    state.activeOverlay === 'valve' ||
    state.activeOverlay === 'keypad';
  overlayEl.classList.toggle('side-mode', useSide);

  if (state.activeOverlay === 'breaker') {
    const stations = [
      {
        key: 'heater',
        name: 'CEILING HEATER',
        req: '2+ TO THAW',
        desc: state.fuses.heater === 0
          ? 'OFF (-0.95°C/s) · Frost-ink develops fast!'
          : state.fuses.heater === 1
            ? 'LOW (-0.35°C/s) · Room cooling steadily.'
            : 'ACTIVE (+0.45°C/s) · Warms room & softens ice.',
        critical: state.fuses.heater === 0,
      },
      {
        key: 'uv',
        name: 'UV LAMP',
        req: '1 FUSE REQ',
        desc: 'Reveals hidden sequence on Manifest & Batch Prefix on Cargo Crate.',
        critical: false,
      },
      {
        key: 'valve',
        name: 'VALVE SERVO',
        req: '1 FUSE REQ',
        desc: 'Powers the 3-Ring Pressure Valve Dial (Lock 2) on exit door.',
        critical: false,
      },
      {
        key: 'keypad',
        name: 'OVERRIDE KEYPAD',
        req: '2 FUSES REQ',
        desc: 'Arms Lock 3 solenoid. Steals power from Heater — watch -20°C!',
        critical: false,
      },
    ];

    overlayEl.innerHTML = `
      <div class="modal-card wide">
        <div class="modal-head">
          <h2>3-FUSE BREAKER BOX · LIVE LOAD ROUTING</h2>
          <button class="modal-close" data-action="close" type="button">CLOSE [ESC]</button>
        </div>
        <div class="modal-body">
          <div class="fuse-summary">
            <span>TOTAL LIVE FUSES: ${getTotalAllocatedFuses(state)} / 3</span>
            <span>TEMP: ${formatTempString(state.tempC)} (${state.tempRatePerSec >= 0 ? '+' : ''}${state.tempRatePerSec.toFixed(2)}°C/s)</span>
          </div>
          <div class="breaker-grid">
            ${stations.map((s) => {
              const count = state.fuses[s.key];
              const max = FUSE_STATION_LIMITS[s.key];
              const pips = Array.from({ length: max }, (_, idx) => `<div class="fuse-pip ${idx < count ? 'lit' : ''}"></div>`).join('');
              return `
                <div class="breaker-slot ${count > 0 ? 'powered' : ''} ${s.critical ? 'critical' : ''}">
                  <div class="slot-head">
                    <span class="slot-name">${s.name}</span>
                    <span class="slot-req">${s.req}</span>
                  </div>
                  <div class="fuse-pips">${pips}</div>
                  <p class="slot-desc">${s.desc}</p>
                  <div class="slot-controls">
                    <button class="slot-btn" data-action="pull-fuse" data-station="${s.key}" ${count <= 0 ? 'disabled' : ''} type="button">− PULL</button>
                    <button class="slot-btn add" data-action="add-fuse" data-station="${s.key}" ${count >= max ? 'disabled' : ''} type="button">+ ROUTE</button>
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;
  } else if (state.activeOverlay === 'manifest') {
    const uvOn = state.fuses.uv >= 1;
    overlayEl.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <h2>SHIPPING MANIFEST · BAY 04</h2>
          <button class="modal-close" data-action="close" type="button">CLOSE [ESC]</button>
        </div>
        <div class="modal-body">
          <div class="clue-sheet">
            <strong>COLD CHAIN LOG #04 — EMERGENCY LOCKDOWN PROTOCOL</strong>
            <p>1. Overhead pipes carry stamped pressure ratings (CYAN, AMBER, CRIMSON).</p>
            <p>2. Final Override Keypad combines <strong>UV Crate Batch Prefix</strong> + <strong>Thermo Frost-Ink Suffix</strong>.</p>
            ${uvOn ? `
              <div class="uv-box">
                UV SCAN ACTIVE — VALVE RING ORDER REVEALED:<br>
                OUTER RING = CYAN PIPE (4)<br>
                MIDDLE RING = AMBER PIPE (7)<br>
                INNER RING = CRIMSON PIPE (2)
              </div>
            ` : `
              <div class="uv-box" style="opacity:0.65;">
                [UV INK HIDDEN] — Route at least 1 FUSE to UV LAMP in Breaker Box [B] to illuminate ring order.
              </div>
            `}
          </div>
        </div>
      </div>
    `;
  } else if (state.activeOverlay === 'frost') {
    const frostActive = state.tempC <= FROST_INK_THRESHOLD_C || state.frostInkRevealed;
    overlayEl.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <h2>THERMO FROST-INK METAL PANEL</h2>
          <button class="modal-close" data-action="close" type="button">CLOSE [ESC]</button>
        </div>
        <div class="modal-body">
          <div class="frost-box">
            <div>CURRENT BAY TEMPERATURE: ${formatTempString(state.tempC)} (THRESHOLD: -10°C)</div>
            ${frostActive ? `
              <div class="frost-digits">--19</div>
              <div>COLD SUFFIX REVEALED: <strong>19</strong></div>
              <div style="margin-top:6px;color:#fde047;">COMBINE WITH CARGO CRATE UV PREFIX (47--) · NEEDS 2 KEYPAD FUSES</div>
            ` : `
              <div class="frost-digits" style="opacity:0.35;">????</div>
              <div>SURFACE TOO WARM. PULL HEATER FUSES UNTIL ROOM DROPS TO -10°C OR COLDER.</div>
            `}
          </div>
        </div>
      </div>
    `;
  } else if (state.activeOverlay === 'valve') {
    const powered = state.fuses.valve >= 1;
    const rings = [
      { idx: 0, label: 'OUTER · CYAN', cls: 'cyan', keyHint: 'Q' },
      { idx: 1, label: 'MID · AMBER', cls: 'amber', keyHint: 'W' },
      { idx: 2, label: 'INNER · CRIMSON', cls: 'crimson', keyHint: 'E' },
    ];
    const alignedCount = VALVE_TARGET.filter((t, i) => state.valveRings[i] === t).length;

    overlayEl.innerHTML = `
      <div class="modal-card wide">
        <div class="modal-head">
          <h2>LOCK 2 · 3-RING PRESSURE VALVE DIAL</h2>
          <button class="modal-close" data-action="close" type="button">CLOSE [ESC]</button>
        </div>
        <div class="modal-body">
          <div class="fuse-summary">
            <span>SERVO POWER: ${powered ? '1/1 FUSE READY' : 'UNPOWERED (NEED 1 VLV FUSE)'}</span>
            <span>STATUS: ${state.locks.valve ? 'UNLOCKED ✓' : `${alignedCount}/3 RINGS ALIGNED`}</span>
          </div>
          <div class="valve-layout">
            <div style="display:flex;justify-content:center;">${buildValveSvg(state.valveRings, state.locks.valve)}</div>
            <div class="valve-controls">
              ${rings.map((r) => `
                <div class="ring-row">
                  <span class="ring-badge ${r.cls}">${r.label}</span>
                  <button class="step-btn" data-action="valve-step" data-ring="${r.idx}" data-delta="-1" ${!powered || state.locks.valve ? 'disabled' : ''} type="button">−</button>
                  <span class="ring-digit">${state.valveRings[r.idx]}</span>
                  <button class="step-btn" data-action="valve-step" data-ring="${r.idx}" data-delta="1" ${!powered || state.locks.valve ? 'disabled' : ''} type="button">+</button>
                </div>
              `).join('')}
              <button class="primary-action" data-action="valve-engage" ${!powered || state.locks.valve ? 'disabled' : ''} type="button">
                ${state.locks.valve ? 'LOCK 2 OPEN ✓' : 'ENGAGE VALVE LOCK [ENTER]'}
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  } else if (state.activeOverlay === 'keypad') {
    const armed = state.fuses.keypad >= 2;
    const screenClass = state.keypadStatus === 'granted' ? 'granted' : state.keypadStatus === 'denied' ? 'denied' : '';
    const displayDigits = state.keypadStatus === 'granted'
      ? '4719'
      : state.keypadInput.padEnd(4, '_').split('').join(' ');

    overlayEl.innerHTML = `
      <div class="modal-card wide">
        <div class="modal-head">
          <h2>LOCK 3 · OVERRIDE KEYPAD (2 FUSES REQUIRED)</h2>
          <button class="modal-close" data-action="close" type="button">CLOSE [ESC]</button>
        </div>
        <div class="modal-body">
          <div class="fuse-summary">
            <span>KEYPAD POWER: ${state.fuses.keypad}/2 FUSES ${armed ? 'ARMED ✓' : 'INSUFFICIENT'}</span>
            <span>BAY TEMP: ${formatTempString(state.tempC)}</span>
          </div>
          <div class="keypad-shell">
            <div>
              <div class="keypad-screen ${screenClass}">
                <div style="font-size:12px;font-weight:900;">
                  ${state.keypadStatus === 'granted'
                    ? 'OVERRIDE GRANTED — UNSEALING DOOR'
                    : state.keypadStatus === 'denied'
                      ? 'ACCESS DENIED — 2s LOCKOUT'
                      : armed ? 'ENTER 4-DIGIT OVERRIDE CODE' : 'ROUTE 2 FUSES TO KEYPAD FIRST'}
                </div>
                <div class="keypad-digits">${displayDigits}</div>
              </div>
              <div class="keypad-grid">
                ${['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) =>
                  `<button class="kp-key" data-action="kp-digit" data-digit="${d}" ${!armed || state.locks.keypad ? 'disabled' : ''} type="button">${d}</button>`,
                ).join('')}
                <button class="kp-key clr" data-action="kp-clear" ${!armed || state.locks.keypad ? 'disabled' : ''} type="button">CLR</button>
                <button class="kp-key" data-action="kp-digit" data-digit="0" ${!armed || state.locks.keypad ? 'disabled' : ''} type="button">0</button>
                <button class="kp-key ent" data-action="kp-enter" ${!armed || state.locks.keypad ? 'disabled' : ''} type="button">ENT</button>
              </div>
            </div>
            <div class="keypad-info">
              <strong>OVERRIDE LOGIC</strong>
              <p>• First 2 digits: <strong>UV Batch Prefix</strong> from Cargo Crate #04.</p>
              <p>• Last 2 digits: <strong>Frost-Ink Suffix</strong> revealed at &lt;= -10°C.</p>
              <p>• Wrong guesses trigger a 2-second tamper lockout while the freezer chills.</p>
              <button class="hud-btn breaker-btn" data-action="open-breaker" type="button">OPEN BREAKER [B]</button>
            </div>
          </div>
        </div>
      </div>
    `;
  } else if (state.activeOverlay === 'hint') {
    const hintText = getContextualHint(state) ?? 'Intercom standby — keep investigating Bay 04.';
    overlayEl.innerHTML = `
      <div class="modal-card">
        <div class="modal-head">
          <h2>BAY 04 INTERCOM · STALLED ASSISTANCE</h2>
          <button class="modal-close" data-action="close" type="button">CLOSE [ESC]</button>
        </div>
        <div class="modal-body">
          <div class="clue-sheet">
            <strong>DISPATCH ADVISORY (UNLOCKED AFTER 45s STALLED):</strong>
            <p>${hintText}</p>
          </div>
        </div>
      </div>
    `;
  }

  overlayEl.onclick = (evt) => {
    const btn = evt.target.closest('[data-action]');
    if (!btn) {
      if (evt.target === overlayEl) actions.closeOverlay();
      return;
    }
    const action = btn.dataset.action;
    if (action === 'close') actions.closeOverlay();
    else if (action === 'add-fuse') actions.addFuse(btn.dataset.station);
    else if (action === 'pull-fuse') actions.pullFuse(btn.dataset.station);
    else if (action === 'valve-step') actions.valveStep(Number(btn.dataset.ring), Number(btn.dataset.delta));
    else if (action === 'valve-engage') actions.valveEngage();
    else if (action === 'kp-digit') actions.keypadDigit(btn.dataset.digit);
    else if (action === 'kp-clear') actions.keypadClear();
    else if (action === 'kp-enter') actions.keypadEnter();
    else if (action === 'open-breaker') actions.openOverlay('breaker');
  };
}
