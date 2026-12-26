import type { RoomSlotCategory, RoomSlotId } from '../core/types.ts';
import type { TranslationKey } from '../i18n/types.ts';

export interface RoomSlotSpec {
  id: RoomSlotId;
  category: RoomSlotCategory;
  labelKey: TranslationKey;
  xPct: number;
  yPct: number;
  scale: number;
  zIndex: number;
}

export interface CatRoamWaypoint {
  xPct: number;
  yPct: number;
  scale: number;
  zIndex: number;
}

export const ROOM_SLOTS: readonly RoomSlotSpec[] = [
  {
    id: 'furn_left',
    category: 'furniture',
    labelKey: 'home.slot.furn_left',
    xPct: 14,
    yPct: 68,
    scale: 1.0,
    zIndex: 12,
  },
  {
    id: 'furn_right',
    category: 'furniture',
    labelKey: 'home.slot.furn_right',
    xPct: 86,
    yPct: 68,
    scale: 1.0,
    zIndex: 12,
  },
  {
    id: 'scratch_left',
    category: 'scratcher',
    labelKey: 'home.slot.scratch_left',
    xPct: 31,
    yPct: 63,
    scale: 0.92,
    zIndex: 13,
  },
  {
    id: 'scratch_right',
    category: 'scratcher',
    labelKey: 'home.slot.scratch_right',
    xPct: 69,
    yPct: 63,
    scale: 0.92,
    zIndex: 13,
  },
  {
    id: 'toy_center',
    category: 'toy',
    labelKey: 'home.slot.toy_center',
    xPct: 50,
    yPct: 95,
    scale: 0.72,
    zIndex: 26,
  },
  {
    id: 'toy_nook',
    category: 'toy',
    labelKey: 'home.slot.toy_nook',
    xPct: 50,
    yPct: 64,
    scale: 0.72,
    zIndex: 13,
  },
];

export const ROOM_SLOT_BY_ID = new Map<RoomSlotId, RoomSlotSpec>(
  ROOM_SLOTS.map((slot) => [slot.id, slot]),
);

export const CAT_ROAM_WAYPOINTS: readonly CatRoamWaypoint[] = [
  { xPct: 22, yPct: 92, scale: 0.90, zIndex: 20 },
  { xPct: 36, yPct: 89, scale: 0.86, zIndex: 18 },
  { xPct: 64, yPct: 89, scale: 0.86, zIndex: 18 },
  { xPct: 78, yPct: 92, scale: 0.90, zIndex: 20 },
  { xPct: 13, yPct: 95, scale: 0.94, zIndex: 22 },
  { xPct: 87, yPct: 95, scale: 0.94, zIndex: 22 },
];
