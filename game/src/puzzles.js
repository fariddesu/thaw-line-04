// puzzles.js — 10-clue causal chain, 3-lock verification, frost-ink reveal, and stalled-only hint engine

import {
  FROST_INK_THRESHOLD_C,
  addClue,
  addItem,
  hasItem,
  isRoomStalled,
  markProgress,
  setToast,
} from './state.js';

export const VALVE_TARGET = [4, 7, 2];
export const KEYPAD_PREFIX = '47';
export const KEYPAD_SUFFIX = '19';
export const KEYPAD_CODE = `${KEYPAD_PREFIX}${KEYPAD_SUFFIX}`;

export const ITEM_DEFINITIONS = {
  scraper: {
    id: 'scraper',
    name: 'Ice Scraper',
    shortLabel: 'SCRAPER',
    sub: 'Clears thawed ice',
    glyph: '⛏',
    accent: '#ff7b00',
  },
  chain_key: {
    id: 'chain_key',
    name: 'Chain Key',
    shortLabel: 'CHAIN KEY',
    sub: 'Lock 1 padlock',
    glyph: '⚷',
    accent: '#ffb703',
  },
  valve_chart: {
    id: 'valve_chart',
    name: 'Valve Chart',
    shortLabel: 'VALVE CHART',
    sub: 'CYN→AMB→CRM',
    glyph: '▤',
    accent: '#38bdf8',
  },
  cryo_tag: {
    id: 'cryo_tag',
    name: 'Cryo Tag',
    shortLabel: 'CRYO TAG',
    sub: 'Outer→Mid→In',
    glyph: '◈',
    accent: '#22d3ee',
  },
  manifest_stub: {
    id: 'manifest_stub',
    name: 'Batch Stub',
    shortLabel: 'PREFIX 47--',
    sub: 'Keypad first 2',
    glyph: '47',
    accent: '#a78bfa',
  },
  frost_note: {
    id: 'frost_note',
    name: 'Frost Code',
    shortLabel: 'SUFFIX --19',
    sub: 'Seen <= -10°C',
    glyph: '19',
    accent: '#0077ff',
  },
};

export const ROOM_HOTSPOTS = [
  { id: 'breaker', label: '3-Fuse Breaker Box [B]', x: 52, y: 158, w: 170, h: 196 },
  { id: 'basket', label: 'Tool Basket', x: 56, y: 432, w: 156, h: 118 },
  { id: 'ice_block', label: 'Frozen Key Block (Under Heater Vent)', x: 244, y: 374, w: 192, h: 162 },
  { id: 'pipes', label: 'Color Overhead Pipes (4 · 7 · 2)', x: 256, y: 66, w: 540, h: 74 },
  { id: 'manifest', label: 'Shipping Manifest Board [M]', x: 274, y: 162, w: 204, h: 170 },
  { id: 'frost_panel', label: 'Frost-Ink Metal Panel', x: 506, y: 164, w: 230, h: 174 },
  { id: 'cold_crate', label: 'Cargo Crate #04', x: 484, y: 376, w: 246, h: 162 },
  { id: 'lock_padlock', label: 'Lock 1: Brass Chain Padlock', x: 842, y: 186, w: 130, h: 112 },
  { id: 'lock_valve', label: 'Lock 2: 3-Ring Valve Dial [V]', x: 842, y: 312, w: 130, h: 116 },
  { id: 'lock_keypad', label: 'Lock 3: Override Keypad [K]', x: 842, y: 440, w: 130, h: 112 },
];

export function inspectHotspot(state, hotspotId) {
  if (state.status !== 'playing') return { sound: null };

  const selected = state.selectedItemId;

  switch (hotspotId) {
    case 'breaker': {
      addClue(state, 'c9_breaker_wiring');
      state.activeOverlay = 'breaker';
      setToast(
        state,
        'Breaker Box: 3 shared fuses. Heater needs >=2 to thaw, Valve needs 1, Keypad needs 2.',
        'normal',
      );
      return { sound: 'click' };
    }

    case 'basket': {
      if (!hasItem(state, 'scraper')) {
        addItem(state, 'scraper');
        addClue(state, 'c1_crate_scraper');
        setToast(state, 'Picked up ICE SCRAPER from the loading basket. Useful on softened ice.', 'success');
        return { sound: 'pickup' };
      }
      setToast(state, 'Tool basket is empty. You already took the heavy Ice Scraper.', 'normal');
      return { sound: 'click' };
    }

    case 'ice_block': {
      addClue(state, 'c2_vent_thaw');
      if (state.iceThawed && hasItem(state, 'chain_key')) {
        setToast(state, 'The ice block under the vent has melted. You already hold the Brass Chain Key.', 'normal');
        return { sound: 'click' };
      }
      if (state.fuses.heater < 2) {
        setToast(
          state,
          'Solid ice encases a brass key! Route at least 2 FUSES to HEATER so the vent softens the ice.',
          'alert',
        );
        return { sound: 'denied' };
      }
      if (!hasItem(state, 'scraper')) {
        setToast(
          state,
          'The heater vent softened the ice surface, but it is still too thick for bare hands. Find a scraper.',
          'normal',
        );
        return { sound: 'click' };
      }
      if (selected && selected !== 'scraper') {
        setToast(state, 'That item cannot chip ice. Select the Ice Scraper [1] or click directly.', 'alert');
        return { sound: 'denied' };
      }
      state.iceThawed = true;
      addItem(state, 'chain_key');
      addClue(state, 'c3_chain_key');
      state.selectedItemId = 'chain_key';
      setToast(
        state,
        'Thawed and chipped the ice block! Recovered BRASS CHAIN KEY — use it on Lock 1 Padlock.',
        'success',
      );
      return { sound: 'pickup' };
    }

    case 'pipes': {
      addClue(state, 'c4_pipe_bands');
      setToast(
        state,
        'Overhead coolant pipes stamped clearly: CYAN = 4, AMBER = 7, CRIMSON = 2. Check Manifest for ring order.',
        'success',
      );
      return { sound: 'pickup' };
    }

    case 'manifest': {
      if (state.fuses.uv >= 1) {
        addClue(state, 'c5_manifest_uv');
        addItem(state, 'valve_chart');
      }
      state.activeOverlay = 'manifest';
      if (state.fuses.uv >= 1) {
        setToast(
          state,
          'UV Lamp reveals hidden valve sequence on Manifest: CYAN → AMBER → CRIMSON (4-7-2)!',
          'success',
        );
      } else {
        setToast(
          state,
          'Shipping Manifest looks faint under plain light. Route 1 FUSE to UV LAMP to reveal markings.',
          'normal',
        );
      }
      return { sound: 'click' };
    }

    case 'frost_panel': {
      if (state.tempC <= FROST_INK_THRESHOLD_C || state.frostInkRevealed) {
        state.frostInkRevealed = true;
        addClue(state, 'c8_frost_ink');
        addItem(state, 'frost_note');
        state.activeOverlay = 'frost';
        setToast(
          state,
          'FROST-INK REVEALED BELOW -10°C! Suffix digits "--19" logged. Combine with Batch Prefix on Lock 3!',
          'success',
        );
        return { sound: 'frost' };
      }
      state.activeOverlay = 'frost';
      setToast(
        state,
        'Cold metal panel reads: "THERMO-INK DEVELOPS AT <= -10°C." Pull Heater fuses to chill the room!',
        'normal',
      );
      return { sound: 'click' };
    }

    case 'cold_crate': {
      if (!state.crateOpened) {
        state.crateOpened = true;
        addItem(state, 'cryo_tag');
        addClue(state, 'c6_pressure_tag');
        if (state.fuses.uv >= 1) {
          addItem(state, 'manifest_stub');
          addClue(state, 'c7_crate_stamp');
          setToast(
            state,
            'Opened Cargo Crate #04: found CRYO TAG (Outer→Mid→Inner) and UV Batch Prefix "47--"!',
            'success',
          );
          return { sound: 'pickup' };
        }
        setToast(
          state,
          'Opened Cargo Crate #04: found CRYO TAG (Outer→Mid→Inner). A UV ink stamp inside needs 1 UV fuse.',
          'success',
        );
        return { sound: 'pickup' };
      }

      if (state.fuses.uv >= 1 && !hasItem(state, 'manifest_stub')) {
        addItem(state, 'manifest_stub');
        addClue(state, 'c7_crate_stamp');
        setToast(
          state,
          'UV beam illuminates Cargo Crate #04 interior: BATCH PREFIX "47--" added to inventory!',
          'success',
        );
        return { sound: 'pickup' };
      }

      setToast(
        state,
        hasItem(state, 'manifest_stub')
          ? 'Cargo Crate #04 inspected: Batch Prefix "47--" and Cryo Tag already collected.'
          : 'Cargo Crate #04 has a faint UV stamp inside. Route 1 FUSE to UV LAMP to read it.',
        'normal',
      );
      return { sound: 'click' };
    }

    case 'lock_padlock': {
      if (state.locks.padlock) {
        setToast(state, 'Lock 1 (Chain Padlock) is already unlatched.', 'normal');
        return { sound: 'click' };
      }
      if (!hasItem(state, 'chain_key')) {
        setToast(
          state,
          'Lock 1: Heavy brass chain padlock. The key is frozen inside the ice block on the left.',
          'alert',
        );
        return { sound: 'denied' };
      }
      state.locks.padlock = true;
      state.selectedItemId = null;
      markProgress(state);
      setToast(state, 'LOCK 1 UNLOCKED! Brass chain drops clear of the yellow hazard door.', 'success');
      return { sound: 'unlock' };
    }

    case 'lock_valve': {
      if (!state.locks.padlock) {
        setToast(state, 'The steel chain from Lock 1 blocks the Pressure Valve Dial. Unlock Padlock first.', 'alert');
        return { sound: 'denied' };
      }
      state.activeOverlay = 'valve';
      if (state.locks.valve) {
        setToast(state, 'Lock 2 (Pressure Valve Dial) is already aligned at 4-7-2.', 'normal');
      } else if (state.fuses.valve < 1) {
        setToast(state, 'Valve servo unpowered! Open Breaker [B] and allocate 1 FUSE to VALVE.', 'alert');
      } else {
        setToast(state, 'Pressure Valve powered. Align Cyan Outer, Amber Mid, and Crimson Inner rings.', 'normal');
      }
      return { sound: 'click' };
    }

    case 'lock_keypad': {
      if (!state.locks.valve) {
        setToast(
          state,
          'Override Keypad shutter stays bolted until Lock 1 and Lock 2 are open.',
          'alert',
        );
        return { sound: 'denied' };
      }
      state.activeOverlay = 'keypad';
      if (state.fuses.keypad < 2) {
        setToast(
          state,
          'Override Keypad needs 2 FUSES to arm! Pull fuses in Breaker [B] — watch the -20°C freeze line.',
          'alert',
        );
      } else {
        setToast(state, 'Override Keypad armed (2/2 fuses). Enter the 4-digit combined prefix + frost suffix.', 'normal');
      }
      return { sound: 'click' };
    }

    default:
      return { sound: null };
  }
}

export function rotateValveRing(state, ringIndex, delta) {
  if (state.status !== 'playing' || state.locks.valve) return { ok: false, sound: null };
  if (state.fuses.valve < 1) {
    setToast(state, 'Valve servo needs 1 FUSE allocated in Breaker Box [B] before rings can turn.', 'alert');
    return { ok: false, sound: 'denied' };
  }
  const current = state.valveRings[ringIndex];
  const next = (current + delta + 10) % 10;
  state.valveRings[ringIndex] = next;
  const aligned = next === VALVE_TARGET[ringIndex];
  return { ok: true, sound: aligned ? 'valve_aligned' : 'valve' };
}

export function engageValveLock(state) {
  if (state.status !== 'playing' || state.locks.valve) return { unlocked: false, sound: null };
  if (state.fuses.valve < 1) {
    setToast(state, 'No servo power on Valve Dial. Route 1 FUSE to VALVE first.', 'alert');
    return { unlocked: false, sound: 'denied' };
  }
  const matched = VALVE_TARGET.every((val, idx) => state.valveRings[idx] === val);
  if (matched) {
    state.locks.valve = true;
    markProgress(state);
    setToast(state, 'LOCK 2 UNLOCKED! Pressure bolts retract — Lock 3 Override Keypad shutter opens.', 'success');
    return { unlocked: true, sound: 'unlock' };
  }
  setToast(
    state,
    'Pressure mismatch! Match overhead pipe numbers (Cyan, Amber, Crimson) with the Manifest order.',
    'alert',
  );
  return { unlocked: false, sound: 'denied' };
}

export function pressKeypadDigit(state, digit) {
  if (state.status !== 'playing' || state.locks.keypad) return { sound: null };
  if (state.fuses.keypad < 2) {
    setToast(state, 'Keypad unpowered: allocate 2 FUSES to KEYPAD in Breaker Box [B].', 'alert');
    return { sound: 'denied' };
  }
  if (state.keypadLockoutSec > 0) {
    setToast(state, 'Anti-tamper lockout active. Wait 2 seconds before retrying.', 'alert');
    return { sound: 'denied' };
  }
  if (state.keypadInput.length >= 4) return { sound: null };
  state.keypadInput += String(digit);
  state.keypadStatus = 'idle';
  return { sound: 'beep' };
}

export function clearKeypadInput(state) {
  if (state.locks.keypad) return;
  state.keypadInput = '';
  state.keypadStatus = 'idle';
}

export function backspaceKeypadInput(state) {
  if (state.locks.keypad) return;
  state.keypadInput = state.keypadInput.slice(0, -1);
  state.keypadStatus = 'idle';
}

export function submitKeypadCode(state) {
  if (state.status !== 'playing' || state.locks.keypad) return { unlocked: false, sound: null };
  if (state.fuses.keypad < 2) {
    setToast(state, 'Keypad requires 2 FUSES simultaneously to trigger the main door solenoid.', 'alert');
    return { unlocked: false, sound: 'denied' };
  }
  if (state.keypadLockoutSec > 0) {
    setToast(state, 'Keypad in anti-tamper cooldown. Check your prefix + frost suffix clues.', 'alert');
    return { unlocked: false, sound: 'denied' };
  }
  if (state.keypadInput.length < 4) {
    setToast(state, 'Enter all 4 digits: 2-digit UV Batch Prefix + 2-digit Frost-Ink Suffix.', 'alert');
    return { unlocked: false, sound: 'denied' };
  }

  if (state.keypadInput === KEYPAD_CODE) {
    state.locks.keypad = true;
    state.keypadStatus = 'granted';
    addClue(state, 'c10_final_code');
    state.status = 'escaped';
    markProgress(state);
    setToast(
      state,
      'LOCK 3 GRANTED! All 3 locks open — Bay 04 blast door unseals into the warm corridor!',
      'success',
    );
    return { unlocked: true, sound: 'victory' };
  }

  state.keypadStatus = 'denied';
  state.keypadLockoutSec = 2.0;
  state.keypadInput = '';
  setToast(
    state,
    'ACCESS DENIED (2s lockout). Combine UV Crate Prefix + Frost-Ink Suffix (chill room <= -10°C).',
    'alert',
  );
  return { unlocked: false, sound: 'denied' };
}

export function getContextualHint(state) {
  if (!isRoomStalled(state)) {
    return null;
  }
  if (!hasItem(state, 'scraper')) {
    return 'Check the orange Tool Basket on the lower left to grab the Ice Scraper.';
  }
  if (!hasItem(state, 'chain_key')) {
    return 'Keep at least 2 fuses in HEATER so the vent softens the ice block, then click the ice block with your scraper.';
  }
  if (!state.locks.padlock) {
    return 'Use your Brass Chain Key on Lock 1 (the top padlock on the yellow hazard door).';
  }
  if (!hasItem(state, 'valve_chart')) {
    return 'Put 1 fuse in UV LAMP and inspect the Shipping Manifest on the center wall to read the color ring order.';
  }
  if (!state.locks.valve) {
    return 'Read the 3 overhead pipes (Cyan=4, Amber=7, Crimson=2), route 1 fuse to VALVE, and align Lock 2 to 4-7-2.';
  }
  if (!hasItem(state, 'manifest_stub')) {
    return 'Route 1 fuse to UV LAMP and inspect Cargo Crate #04 on the floor to uncover the 2-digit Batch Prefix.';
  }
  if (!state.frostInkRevealed || !hasItem(state, 'frost_note')) {
    return 'Pull Heater fuses so room temperature drops to -10°C or colder, then click the Frost-Ink Metal Panel to read the 2-digit suffix.';
  }
  return 'Route 2 fuses into KEYPAD in the Breaker Box [B], then enter the UV Prefix followed by the Frost-Ink Suffix on Lock 3.';
}
