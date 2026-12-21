// main.js — Bootstrap, animation loop, HUD/inventory sync, and full keyboard + mouse controls for THAW LINE 04

import {
  FROST_INK_THRESHOLD_C,
  TOTAL_CLUES,
  TOTAL_LOCKS,
  createInitialState,
  formatFuseHudString,
  formatTempString,
  getStallRemainingSec,
  getUnlockedLockCount,
  isRoomStalled,
  moveFuseToStation,
  pullFuseFromStation,
  selectInventorySlot,
  setToast,
  stepSimulation,
} from './state.js';
import {
  ITEM_DEFINITIONS,
  ROOM_HOTSPOTS,
  backspaceKeypadInput,
  clearKeypadInput,
  engageValveLock,
  inspectHotspot,
  pressKeypadDigit,
  rotateValveRing,
  submitKeypadCode,
} from './puzzles.js';
import { renderBayScene } from './renderer.js';
import { findHotspotAtPoint } from './renderer-helpers.js';
import { renderActiveOverlay } from './overlays.js';
import { bayAudio } from './audio.js';

const canvas = document.getElementById('room-canvas');
const ctx = canvas.getContext('2d');

const hudTempBox = document.getElementById('hud-temp-box');
const hudTempValue = document.getElementById('hud-temp-value');
const hudFusesValue = document.getElementById('hud-fuses-value');
const hudLocksBox = document.getElementById('hud-locks-box');
const hudLocksValue = document.getElementById('hud-locks-value');
const hudCluesValue = document.getElementById('hud-clues-value');
const btnBreaker = document.getElementById('btn-breaker');
const btnHint = document.getElementById('btn-hint');
const btnMute = document.getElementById('btn-mute');
const statusToast = document.getElementById('status-toast');
const overlayLayer = document.getElementById('overlay-layer');
const endBanner = document.getElementById('end-banner');
const inventorySlots = document.getElementById('inventory-slots');

let state = createInitialState();
let lastFrameTs = performance.now();
let lastOverlaySignature = '';
let lastInventorySignature = '';

function resetGame() {
  state = createInitialState();
  lastOverlaySignature = '';
  lastInventorySignature = '';
  syncHudAndUi(true);
}

function getOverlaySignature() {
  return JSON.stringify({
    ov: state.activeOverlay,
    st: state.status,
    f: state.fuses,
    t: Math.round(state.tempC),
    v: state.valveRings,
    k: state.keypadInput,
    ks: state.keypadStatus,
    l: state.locks,
    fi: state.frostInkRevealed,
  });
}

function syncInventoryDom(force = false) {
  const sig = `${state.inventory.join(',')}|${state.selectedItemId ?? ''}`;
  if (!force && sig === lastInventorySignature) return;
  lastInventorySignature = sig;

  let html = '';
  for (let i = 0; i < 6; i++) {
    const id = state.inventory[i] ?? null;
    if (!id) {
      html += `
        <button class="inv-slot empty" data-slot="${i}" type="button" disabled>
          <span class="inv-num">${i + 1}</span>
          <div class="inv-icon">—</div>
          <div class="inv-meta">
            <span class="inv-name">EMPTY SLOT</span>
            <span class="inv-sub">Search Bay 04</span>
          </div>
        </button>
      `;
    } else {
      const item = ITEM_DEFINITIONS[id];
      const selected = state.selectedItemId === id;
      html += `
        <button class="inv-slot has-item ${selected ? 'selected' : ''}" data-slot="${i}" type="button" title="${item.name}: ${item.sub}">
          <span class="inv-num">${i + 1}</span>
          <div class="inv-icon" style="border-color:${item.accent};color:${item.accent};">${item.glyph}</div>
          <div class="inv-meta">
            <span class="inv-name">${item.shortLabel}</span>
            <span class="inv-sub">${item.sub}</span>
          </div>
        </button>
      `;
    }
  }
  inventorySlots.innerHTML = html;
}

function syncEndBanner() {
  if (state.status === 'playing') {
    endBanner.classList.add('hidden');
    endBanner.innerHTML = '';
    return;
  }
  // During escape, let the yellow door slide open dramatically while showing victory badge if overlay is closed
  if (state.status === 'escaped' && state.activeOverlay === 'keypad') {
    endBanner.classList.add('hidden');
    return;
  }
  endBanner.classList.remove('hidden');
  if (state.status === 'escaped') {
    endBanner.classList.remove('frozen');
    endBanner.innerHTML = `
      <h2 style="color:#4ade80;">ESCAPED BAY 04!</h2>
      <p>All 3 security locks opened before freeze-out. You balanced the 3 shared fuses across the heater, UV scanner, valve servo, and final override keypad.</p>
      <div class="end-stats">
        <div class="end-stat">TEMP<br>${formatTempString(state.tempC)}</div>
        <div class="end-stat">CLUES<br>${state.cluesFound.length}/${TOTAL_CLUES}</div>
        <div class="end-stat">TIME<br>${Math.floor(state.elapsedSec)}s</div>
      </div>
      <button id="btn-restart" class="primary-action" type="button">PLAY AGAIN [R]</button>
    `;
  } else {
    endBanner.classList.add('frozen');
    endBanner.innerHTML = `
      <h2 style="color:#ff4757;">FROZEN AT -20°C</h2>
      <p>The ceiling heater was starved too long and Bay 04 locked down completely. Route fuses back to the heater between clue scans!</p>
      <div class="end-stats">
        <div class="end-stat">LOCKS<br>${getUnlockedLockCount(state)}/${TOTAL_LOCKS}</div>
        <div class="end-stat">CLUES<br>${state.cluesFound.length}/${TOTAL_CLUES}</div>
        <div class="end-stat">TIME<br>${Math.floor(state.elapsedSec)}s</div>
      </div>
      <button id="btn-restart" class="primary-action" type="button">RETRY BAY 04 [R]</button>
    `;
  }
  const restartBtn = document.getElementById('btn-restart');
  if (restartBtn) restartBtn.onclick = resetGame;
}

const overlayActions = {
  closeOverlay() {
    state.activeOverlay = null;
    bayAudio.trigger('click', state.fuses.heater);
    syncHudAndUi(true);
  },
  openOverlay(name) {
    state.activeOverlay = name;
    bayAudio.trigger('click', state.fuses.heater);
    syncHudAndUi(true);
  },
  addFuse(station) {
    const res = moveFuseToStation(state, station);
    if (res.ok) {
      setToast(
        state,
        `Rerouted 1 fuse: ${res.donor.toUpperCase()} → ${res.target.toUpperCase()} (Heater now ${state.fuses.heater}/3).`,
        state.fuses.heater === 0 ? 'alert' : 'normal',
      );
      bayAudio.trigger('fuse', state.fuses.heater);
    } else {
      setToast(state, res.reason, 'alert');
      bayAudio.trigger('denied', state.fuses.heater);
    }
    syncHudAndUi(true);
  },
  pullFuse(station) {
    const res = pullFuseFromStation(state, station);
    if (res.ok) {
      setToast(
        state,
        `Pulled 1 fuse from ${res.donor.toUpperCase()} → ${res.target.toUpperCase()} (Heater now ${state.fuses.heater}/3).`,
        state.fuses.heater === 0 ? 'alert' : 'normal',
      );
      bayAudio.trigger('fuse', state.fuses.heater);
    } else {
      setToast(state, res.reason, 'alert');
      bayAudio.trigger('denied', state.fuses.heater);
    }
    syncHudAndUi(true);
  },
  valveStep(ringIndex, delta) {
    const res = rotateValveRing(state, ringIndex, delta);
    if (res.sound) bayAudio.trigger(res.sound, state.fuses.heater);
    syncHudAndUi(true);
  },
  valveEngage() {
    const res = engageValveLock(state);
    if (res.sound) bayAudio.trigger(res.sound, state.fuses.heater);
    syncHudAndUi(true);
  },
  keypadDigit(digit) {
    const res = pressKeypadDigit(state, digit);
    if (res.sound) bayAudio.trigger(res.sound, state.fuses.heater);
    syncHudAndUi(true);
  },
  keypadClear() {
    clearKeypadInput(state);
    bayAudio.trigger('click', state.fuses.heater);
    syncHudAndUi(true);
  },
  keypadEnter() {
    const res = submitKeypadCode(state);
    if (res.sound) bayAudio.trigger(res.sound, state.fuses.heater);
    syncHudAndUi(true);
  },
};

function syncHudAndUi(forceOverlay = false) {
  hudTempValue.textContent = formatTempString(state.tempC);
  hudTempBox.classList.toggle('cold-alert', state.tempC <= FROST_INK_THRESHOLD_C);

  hudFusesValue.textContent = formatFuseHudString(state);

  const openLocks = getUnlockedLockCount(state);
  hudLocksValue.textContent = `${openLocks}/${TOTAL_LOCKS}`;
  hudLocksBox.classList.toggle('all-open', openLocks === TOTAL_LOCKS);

  hudCluesValue.textContent = `${state.cluesFound.length}/${TOTAL_CLUES}`;

  const stalled = isRoomStalled(state);
  btnHint.disabled = !stalled;
  btnHint.classList.toggle('ready', stalled);
  btnHint.textContent = stalled ? 'HINT [H]' : `HINT ${getStallRemainingSec(state)}s`;

  btnMute.textContent = state.muted ? 'SFX OFF' : 'SFX ON';

  statusToast.textContent = state.toastMessage;
  statusToast.classList.toggle('alert', state.toastTone === 'alert');
  statusToast.classList.toggle('success', state.toastTone === 'success');

  syncInventoryDom(forceOverlay);

  const ovSig = getOverlaySignature();
  if (forceOverlay || ovSig !== lastOverlaySignature) {
    lastOverlaySignature = ovSig;
    renderActiveOverlay(state, overlayLayer, overlayActions);
  }
  syncEndBanner();
}

function getCanvasPoint(evt) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((evt.clientX - rect.left) / rect.width) * canvas.width,
    y: ((evt.clientY - rect.top) / rect.height) * canvas.height,
  };
}

canvas.addEventListener('mousemove', (evt) => {
  if (state.activeOverlay || state.status !== 'playing') {
    state.hoveredHotspot = null;
    canvas.style.cursor = 'default';
    return;
  }
  const pt = getCanvasPoint(evt);
  const hit = findHotspotAtPoint(pt.x, pt.y);
  state.hoveredHotspot = hit ? hit.hotspot.id : null;
  if (hit) state.focusedHotspotIndex = hit.index;
  canvas.style.cursor = hit ? 'pointer' : 'crosshair';
});

canvas.addEventListener('click', (evt) => {
  if (state.status !== 'playing' || state.activeOverlay) return;
  const pt = getCanvasPoint(evt);
  const hit = findHotspotAtPoint(pt.x, pt.y);
  if (!hit) return;
  const res = inspectHotspot(state, hit.hotspot.id);
  if (res.sound) bayAudio.trigger(res.sound, state.fuses.heater);
  syncHudAndUi(true);
});

inventorySlots.addEventListener('click', (evt) => {
  const slotBtn = evt.target.closest('.inv-slot');
  if (!slotBtn || slotBtn.disabled) return;
  const idx = Number(slotBtn.dataset.slot);
  const chosen = selectInventorySlot(state, idx);
  if (chosen) {
    const def = ITEM_DEFINITIONS[chosen];
    setToast(state, `Selected ${def.name} (${def.sub}). Click a matching lock or object in Bay 04.`, 'normal');
  }
  bayAudio.trigger('click', state.fuses.heater);
  syncHudAndUi(true);
});

btnBreaker.addEventListener('click', () => {
  if (state.status !== 'playing') return;
  state.activeOverlay = state.activeOverlay === 'breaker' ? null : 'breaker';
  bayAudio.trigger('click', state.fuses.heater);
  syncHudAndUi(true);
});

btnHint.addEventListener('click', () => {
  if (!isRoomStalled(state)) return;
  state.hintUses += 1;
  state.activeOverlay = 'hint';
  bayAudio.trigger('click', state.fuses.heater);
  syncHudAndUi(true);
});

btnMute.addEventListener('click', () => {
  state.muted = !state.muted;
  bayAudio.setMuted(state.muted);
  syncHudAndUi(false);
});

window.addEventListener('keydown', (evt) => {
  const key = evt.key;

  if (key === 'Escape') {
    if (state.activeOverlay) {
      overlayActions.closeOverlay();
    } else if (state.selectedItemId) {
      state.selectedItemId = null;
      syncHudAndUi(true);
    }
    return;
  }

  if ((key === 'r' || key === 'R') && state.status !== 'playing') {
    resetGame();
    return;
  }

  if (key === 'n' || key === 'N') {
    state.muted = !state.muted;
    bayAudio.setMuted(state.muted);
    syncHudAndUi(false);
    return;
  }

  if (state.status !== 'playing') return;

  if (state.activeOverlay === 'keypad') {
    if (/^[0-9]$/.test(key)) {
      evt.preventDefault();
      overlayActions.keypadDigit(key);
      return;
    }
    if (key === 'Backspace') {
      evt.preventDefault();
      backspaceKeypadInput(state);
      syncHudAndUi(true);
      return;
    }
    if (key === 'Enter') {
      evt.preventDefault();
      overlayActions.keypadEnter();
      return;
    }
  }

  if (state.activeOverlay === 'valve') {
    if (key === 'q' || key === 'Q') { overlayActions.valveStep(0, 1); return; }
    if (key === 'w' || key === 'W') { overlayActions.valveStep(1, 1); return; }
    if (key === 'e' || key === 'E') { overlayActions.valveStep(2, 1); return; }
    if (key === 'Enter') { evt.preventDefault(); overlayActions.valveEngage(); return; }
  }

  if (key === 'b' || key === 'B') {
    state.activeOverlay = state.activeOverlay === 'breaker' ? null : 'breaker';
    bayAudio.trigger('click', state.fuses.heater);
    syncHudAndUi(true);
    return;
  }

  if (key === 'm' || key === 'M') {
    const res = inspectHotspot(state, 'manifest');
    if (res.sound) bayAudio.trigger(res.sound, state.fuses.heater);
    syncHudAndUi(true);
    return;
  }

  if (key === 'v' || key === 'V') {
    const res = inspectHotspot(state, 'lock_valve');
    if (res.sound) bayAudio.trigger(res.sound, state.fuses.heater);
    syncHudAndUi(true);
    return;
  }

  if (key === 'k' || key === 'K') {
    const res = inspectHotspot(state, 'lock_keypad');
    if (res.sound) bayAudio.trigger(res.sound, state.fuses.heater);
    syncHudAndUi(true);
    return;
  }

  if ((key === 'h' || key === 'H') && isRoomStalled(state)) {
    state.hintUses += 1;
    state.activeOverlay = 'hint';
    bayAudio.trigger('click', state.fuses.heater);
    syncHudAndUi(true);
    return;
  }

  if (/^[1-6]$/.test(key) && !state.activeOverlay) {
    const chosen = selectInventorySlot(state, Number(key) - 1);
    if (chosen) {
      const def = ITEM_DEFINITIONS[chosen];
      setToast(state, `Selected ${def.name} (${def.sub}).`, 'normal');
      bayAudio.trigger('click', state.fuses.heater);
      syncHudAndUi(true);
    }
    return;
  }

  if (!state.activeOverlay) {
    if (key === 'ArrowRight' || key === 'Tab') {
      evt.preventDefault();
      state.focusedHotspotIndex = (state.focusedHotspotIndex + 1) % ROOM_HOTSPOTS.length;
      state.hoveredHotspot = ROOM_HOTSPOTS[state.focusedHotspotIndex].id;
      return;
    }
    if (key === 'ArrowLeft') {
      evt.preventDefault();
      state.focusedHotspotIndex = (state.focusedHotspotIndex - 1 + ROOM_HOTSPOTS.length) % ROOM_HOTSPOTS.length;
      state.hoveredHotspot = ROOM_HOTSPOTS[state.focusedHotspotIndex].id;
      return;
    }
    if (key === 'Enter' || key === ' ') {
      evt.preventDefault();
      const target = ROOM_HOTSPOTS[state.focusedHotspotIndex];
      if (target) {
        const res = inspectHotspot(state, target.id);
        if (res.sound) bayAudio.trigger(res.sound, state.fuses.heater);
        syncHudAndUi(true);
      }
    }
  }
});

function animationLoop(now) {
  const dtSec = Math.min(0.1, Math.max(0.001, (now - lastFrameTs) / 1000));
  lastFrameTs = now;

  const { frostRevealedNow, frozeNow } = stepSimulation(state, dtSec);
  if (frostRevealedNow) {
    bayAudio.trigger('frost', state.fuses.heater);
    setToast(
      state,
      'Bay dropped to -10°C! Thermo Frost-Ink is now glowing on the center metal panel!',
      'alert',
    );
  }
  if (frozeNow) {
    bayAudio.trigger('denied', 0);
  }

  renderBayScene(ctx, state, now / 1000);
  syncHudAndUi(false);
  requestAnimationFrame(animationLoop);
}

syncHudAndUi(true);
requestAnimationFrame(animationLoop);
