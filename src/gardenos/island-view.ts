/**
 * How the walking visitor sees the island: lens and arrival framing. Pure numbers (no three.js), so the
 * node tests can check them against the real model.
 *
 * Measured on public/models/silicon-dreams-v1.glb (see tests/helpers/measure-island.ts):
 * - The tower facade stands at z = -0.87 and rises to y = 18.5. From the old arrival (0, 6.6) it was 7.5 m away,
 *   so no lens could show it whole: 73% of the first frame was facade and nothing else of the island was in view.
 * - The lawn runs out to z = 9.9 in front of the door. Standing near that lip, off the door's axis and turned
 *   toward the desk, the first frame holds three things at three depths: the doorway (right third), the PC desk
 *   and the cliff tree (left), with sky between the tree and the tower.
 */

/**
 * Vertical field of view on landscape screens, in degrees. 50° is ~79° horizontal at 16:9 (74.5° at 16:10):
 * inside the range desktop first-person views use, short of the 90°+ where the edges start to stretch.
 */
export const ISLAND_VFOV = 50;
/** Ceiling for portrait screens, where the vertical angle grows to keep the same horizontal coverage. */
export const ISLAND_VFOV_MAX = 74;

/** Vertical FOV for an aspect ratio: fixed on landscape, widened on portrait so a 4:3 width stays in view. */
export function islandFov(aspect: number): number {
  if (aspect >= 4 / 3) return ISLAND_VFOV;
  const half = (ISLAND_VFOV / 2) * (Math.PI / 180);
  const v = 2 * Math.atan((Math.tan(half) * (4 / 3)) / Math.max(aspect, 0.54)) * (180 / Math.PI);
  return Math.min(ISLAND_VFOV_MAX, v);
}

/**
 * Where the visitor lands after the corridor's last door: near the front lip of the lawn, a step right of the
 * door's axis, turned a little left. Yaw/pitch follow main.ts (forward = -sin yaw, -cos yaw; positive pitch looks up).
 * About 2 m of lawn separate this spot from the edge in every direction, so a first step backwards is safe.
 */
export const ISLAND_ARRIVAL = { x: 1.5, z: 7.8, yaw: 0.46, pitch: 0.12 } as const;
/** The previous arrival, kept as the fallback if the model ever changes under ISLAND_ARRIVAL. */
export const ISLAND_ARRIVAL_FALLBACK = { x: 0, z: 6.6, yaw: 0, pitch: 0.2 } as const;

/**
 * The PC desk set (desk, crossbraces, CRT, desktop case, keyboard and cable, with the chair, PC tower and books
 * that stand beside it) is modelled larger than the rest of the island: its top stood 2.41 m above the lawn in
 * front of it and the CRT glass centre 1.05 m above even the raised 2.75 m eye, so the monitor was only ever seen
 * from below. The island scales that set alone, about the desk's own floor origin, before collision is indexed.
 * At 0.72 the glass centre lands at eye level from the desk edge (a desk top ~0.6 of eye height: still a little
 * larger than life) while the side holograms keep their fixed 1.24 m width. Nothing else on the island changes size.
 */
export const DESK_SCALE = 0.72;
/** PRP_Desk's origin in the shipped model (its floor point); the runtime uses the live node and falls back to this. */
export const DESK_PIVOT: readonly [number, number, number] = [-7.72, -0.8608, 1.15];

/** Where a point rigidly attached to the desk set ends up once the set is scaled. */
export function deskPoint(p: readonly [number, number, number], pivot: readonly [number, number, number] = DESK_PIVOT, s = DESK_SCALE): [number, number, number] {
  return [pivot[0] + (p[0] - pivot[0]) * s, pivot[1] + (p[1] - pivot[1]) * s, pivot[2] + (p[2] - pivot[2]) * s];
}
