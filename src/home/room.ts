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
    xPct: 22,
    yPct: 75,
    scale: 1.0,
    zIndex: 12,
  },
  {
    id: 'furn_right',
    category: 'furniture',
    labelKey: 'home.slot.furn_right',
    xPct: 78,
    yPct: 75,
    scale: 1.0,
    zIndex: 12,
  },
  {
    id: 'scratch_left',
    category: 'scratcher',
    labelKey: 'home.slot.scratch_left',
    xPct: 33,
    yPct: 67,
    scale: 0.92,
    zIndex: 11,
  },
  {
    id: 'scratch_right',
    category: 'scratcher',
    labelKey: 'home.slot.scratch_right',
    xPct: 80,
    yPct: 70,
    scale: 0.92,
    zIndex: 11,
  },
  {
    id: 'toy_center',
    category: 'toy',
    labelKey: 'home.slot.toy_center',
    xPct: 50,
    yPct: 84,
    scale: 0.78,
    zIndex: 18,
  },
  {
    id: 'toy_nook',
    category: 'toy',
    labelKey: 'home.slot.toy_nook',
    xPct: 50,
    yPct: 72,
    scale: 0.74,
    zIndex: 11,
  },
];

export const ROOM_SLOT_BY_ID = new Map<RoomSlotId, RoomSlotSpec>(
  ROOM_SLOTS.map((slot) => [slot.id, slot]),
);

export const CAT_ROAM_WAYPOINTS: readonly CatRoamWaypoint[] = [
  { xPct: 26, yPct: 90, scale: 0.92, zIndex: 20 },
  { xPct: 40, yPct: 85, scale: 0.88, zIndex: 19 },
  { xPct: 60, yPct: 85, scale: 0.88, zIndex: 19 },
  { xPct: 74, yPct: 90, scale: 0.92, zIndex: 20 },
  { xPct: 16, yPct: 94, scale: 0.95, zIndex: 22 },
  { xPct: 84, yPct: 94, scale: 0.95, zIndex: 22 },
];
