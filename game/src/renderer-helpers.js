// renderer-helpers.js — Shared hotspot hit-testing and read-only inventory lookup for renderer

import { ROOM_HOTSPOTS } from './puzzles.js';

export { ROOM_HOTSPOTS };

export function hasItemSafe(state, itemId) {
  return Array.isArray(state.inventory) && state.inventory.includes(itemId);
}

export function findHotspotAtPoint(x, y) {
  for (let i = ROOM_HOTSPOTS.length - 1; i >= 0; i--) {
    const h = ROOM_HOTSPOTS[i];
    if (x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h) {
      return { hotspot: h, index: i };
    }
  }
  return null;
}
