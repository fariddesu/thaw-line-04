// state.js — Central room state, 3-fuse allocation invariant, temperature model, and stall-hint tracking

export const TOTAL_FUSES = 3;
export const TOTAL_CLUES = 10;
export const TOTAL_LOCKS = 3;
export const FROST_INK_THRESHOLD_C = -10.0;
export const FREEZE_OUT_TEMP_C = -20.0;
export const MAX_TEMP_C = 4.0;
export const STALL_HINT_SEC = 45.0;

export const FUSE_STATIONS = ['heater', 'uv', 'valve', 'keypad'];

export const FUSE_STATION_LIMITS = {
  heater: 3,
  uv: 2,
  valve: 1,
  keypad: 2,
};

export function createInitialState() {
  return {
    status: 'playing', // 'playing' | 'escaped' | 'frozen'
    elapsedSec: 0,
    lastProgressSec: 0,
    tempC: -4.0,
    tempRatePerSec: 0.45,
    fuses: {
      heater: 2,
      uv: 1,
      valve: 0,
      keypad: 0,
    },
    locks: {
      padlock: false,
      valve: false,
      keypad: false,
    },
    iceThawed: false,
    crateOpened: false,
    frostInkRevealed: false,
    valveRings: [0, 0, 0],
    keypadInput: '',
    keypadLockoutSec: 0,
    keypadStatus: 'idle', // 'idle' | 'denied' | 'granted'
    doorOpenProgress: 0,
    inventory: [],
    selectedItemId: null,
    cluesFound: [],
    activeOverlay: null, // null | 'breaker' | 'manifest' | 'frost' | 'valve' | 'keypad' | 'hint'
    hoveredHotspot: null,
    focusedHotspotIndex: 0,
    toastMessage: 'Door sealed from outside. Route your 3 fuses to thaw the key, read hidden clues, and break 3 locks before -20°C.',
    toastTone: 'normal', // 'normal' | 'alert' | 'success'
    hintUses: 0,
    muted: false,
  };
}

export function getTotalAllocatedFuses(state) {
  return state.fuses.heater + state.fuses.uv + state.fuses.valve + state.fuses.keypad;
}

export function computeTempRatePerSec(heaterFuses) {
  if (heaterFuses >= 3) return 1.15;
  if (heaterFuses === 2) return 0.45;
  if (heaterFuses === 1) return -0.35;
  return -0.95;
}

export function getUnlockedLockCount(state) {
  return (state.locks.padlock ? 1 : 0) + (state.locks.valve ? 1 : 0) + (state.locks.keypad ? 1 : 0);
}

export function isRoomStalled(state) {
  if (state.status !== 'playing') return false;
  return (state.elapsedSec - state.lastProgressSec) >= STALL_HINT_SEC;
}

export function getStallRemainingSec(state) {
  return Math.max(0, Math.ceil(STALL_HINT_SEC - (state.elapsedSec - state.lastProgressSec)));
}

export function markProgress(state) {
  state.lastProgressSec = state.elapsedSec;
}

export function setToast(state, message, tone = 'normal') {
  state.toastMessage = message;
  state.toastTone = tone;
}

export function addClue(state, clueId) {
  if (!state.cluesFound.includes(clueId)) {
    state.cluesFound.push(clueId);
    markProgress(state);
    return true;
  }
  return false;
}

export function addItem(state, itemId) {
  if (!state.inventory.includes(itemId)) {
    state.inventory.push(itemId);
    markProgress(state);
    return true;
  }
  return false;
}

export function hasItem(state, itemId) {
  return state.inventory.includes(itemId);
}

export function selectInventorySlot(state, index) {
  const id = state.inventory[index] ?? null;
  if (!id) return null;
  state.selectedItemId = state.selectedItemId === id ? null : id;
  return state.selectedItemId;
}

/**
 * Reallocates 1 fuse from a donor station to a target station, keeping total fuses === 3.
 * Returns { ok, donor, target, reason }.
 */
export function moveFuseToStation(state, targetStation, preferredDonor = null) {
  if (state.status !== 'playing') return { ok: false, reason: 'Room session ended.' };
  const limit = FUSE_STATION_LIMITS[targetStation];
  if (state.fuses[targetStation] >= limit) {
    return { ok: false, reason: `${targetStation.toUpperCase()} is already at maximum fuse load.` };
  }

  const donorOrder = preferredDonor
    ? [preferredDonor, ...FUSE_STATIONS.filter((s) => s !== targetStation && s !== preferredDonor)]
    : FUSE_STATIONS.filter((s) => s !== targetStation);

  // Prefer pulling from stations other than heater first ONLY when explicitly pulling to heater;
  // otherwise pull from heater first so the core thermal trade-off is immediate and clear.
  const ordered = targetStation === 'heater'
    ? ['keypad', 'valve', 'uv']
    : ['heater', 'uv', 'valve', 'keypad'].filter((s) => s !== targetStation);

  const candidates = preferredDonor ? donorOrder : ordered;
  const donor = candidates.find((s) => state.fuses[s] > 0);
  if (!donor) {
    return { ok: false, reason: 'No available fuse cell to reroute.' };
  }

  state.fuses[donor] -= 1;
  state.fuses[targetStation] += 1;
  state.tempRatePerSec = computeTempRatePerSec(state.fuses.heater);
  return { ok: true, donor, target: targetStation };
}

/**
 * Pulls 1 fuse out of sourceStation and returns it to Heater (or another station with headroom).
 */
export function pullFuseFromStation(state, sourceStation) {
  if (state.status !== 'playing') return { ok: false, reason: 'Room session ended.' };
  if (state.fuses[sourceStation] <= 0) {
    return { ok: false, reason: `No fuse installed in ${sourceStation.toUpperCase()}.` };
  }
  const fallbackTargets = sourceStation === 'heater'
    ? ['uv', 'keypad', 'valve']
    : ['heater', 'uv', 'keypad', 'valve'];
  const target = fallbackTargets.find((s) => s !== sourceStation && state.fuses[s] < FUSE_STATION_LIMITS[s]);
  if (!target) {
    return { ok: false, reason: 'No open fuse socket available.' };
  }
  state.fuses[sourceStation] -= 1;
  state.fuses[target] += 1;
  state.tempRatePerSec = computeTempRatePerSec(state.fuses.heater);
  return { ok: true, donor: sourceStation, target };
}

export function formatFuseHudString(state) {
  const parts = [`${state.fuses.heater} HTR`];
  if (state.fuses.valve > 0) {
    parts.push(`${state.fuses.valve} VLV`);
    parts.push(`${state.fuses.keypad} PAD`);
  } else {
    parts.push(`${state.fuses.uv} UV`);
    parts.push(`${state.fuses.keypad} PAD`);
  }
  return parts.join(' · ');
}

export function formatTempString(tempC) {
  const rounded = Math.round(tempC);
  const abs = String(Math.abs(rounded)).padStart(2, '0');
  if (rounded < 0) return `-${abs}°C`;
  if (rounded > 0) return `+${abs}°C`;
  return `00°C`;
}

export function stepSimulation(state, dtSec) {
  if (state.status === 'escaped') {
    state.doorOpenProgress = Math.min(1, state.doorOpenProgress + dtSec * 1.4);
    return { frostRevealedNow: false, frozeNow: false };
  }
  if (state.status !== 'playing') {
    return { frostRevealedNow: false, frozeNow: false };
  }

  state.elapsedSec += dtSec;
  if (state.keypadLockoutSec > 0) {
    state.keypadLockoutSec = Math.max(0, state.keypadLockoutSec - dtSec);
    if (state.keypadLockoutSec === 0 && state.keypadStatus === 'denied') {
      state.keypadStatus = 'idle';
    }
  }

  state.tempRatePerSec = computeTempRatePerSec(state.fuses.heater);
  state.tempC = Math.max(FREEZE_OUT_TEMP_C, Math.min(MAX_TEMP_C, state.tempC + state.tempRatePerSec * dtSec));

  let frostRevealedNow = false;
  if (state.tempC <= FROST_INK_THRESHOLD_C && !state.frostInkRevealed) {
    state.frostInkRevealed = true;
    frostRevealedNow = true;
  }

  let frozeNow = false;
  if (state.tempC <= FREEZE_OUT_TEMP_C) {
    state.status = 'frozen';
    state.activeOverlay = null;
    frozeNow = true;
    setToast(state, 'FREEZE-OUT AT -20°C! Heater starved too long. Press R to retry Bay 04.', 'alert');
  }

  return { frostRevealedNow, frozeNow };
}
