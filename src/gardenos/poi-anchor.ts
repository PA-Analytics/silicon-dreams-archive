/**
 * Where the island's "E" cue sits on screen (Immersion recovery, Phase G).
 *
 * The cue follows the object it names: the POI's world point is projected to the screen and the cue hangs a
 * little below it, so it reads as a label on the hardware rather than a mid-screen web prompt. It is kept clear
 * of the top HUD row and of the dialogue box at the bottom. When the point is behind the camera or far off
 * screen the caller falls back to the fixed bottom-centre slot.
 */
export const POI_ANCHOR = {
  /** Gap between the projected object point and the top of the cue, in CSS px. */
  dropPx: 26,
  /** Horizontal margin from either edge, measured to the cue centre. */
  sidePx: 140,
  /** Keep the cue below the HUD row and the controls hint. */
  topPx: 104,
  /** Keep the cue above the dialogue box and the bottom toolbar (mobile). */
  bottomPx: 170,
} as const;

export interface PoiAnchor { x: number; y: number }

/**
 * `ndc` is the projected point (three.js Vector3.project): x, y in [-1, 1] on screen, z > 1 behind the far
 * plane or, for points behind the camera, outside [-1, 1]. Returns the cue's top-centre in CSS px, or null when
 * the object is not in front of the visitor.
 */
export function poiScreenAnchor(ndc: { x: number; y: number; z: number }, width: number, height: number): PoiAnchor | null {
  if (!Number.isFinite(ndc.x) || !Number.isFinite(ndc.y) || !Number.isFinite(ndc.z)) return null;
  if (ndc.z < -1 || ndc.z > 1) return null;
  if (Math.abs(ndc.x) > 1.25 || Math.abs(ndc.y) > 1.25) return null;
  const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
  const x = ((ndc.x + 1) / 2) * width;
  const y = ((1 - ndc.y) / 2) * height + POI_ANCHOR.dropPx;
  return {
    x: Math.round(clamp(x, POI_ANCHOR.sidePx, width - POI_ANCHOR.sidePx)),
    y: Math.round(clamp(y, POI_ANCHOR.topPx, height - POI_ANCHOR.bottomPx)),
  };
}
