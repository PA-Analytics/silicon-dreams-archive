/**
 * Island objective marker: where the "go here next" cue sits on screen for a world point.
 *
 * On screen it hangs over the target with its arrow pointing down at it. Off screen (or behind the visitor) it rides
 * the nearest screen edge, its arrow pointing the way to turn. Pure: camera-space and NDC in, CSS pixels out.
 */
export interface MarkerPlacement { x: number; y: number; edge: boolean; /** Arrow direction in degrees, screen space (0 = right, 90 = down). */ angle: number }

export function markerPlacement(
  view: { x: number; y: number; z: number },
  ndc: { x: number; y: number },
  w: number, h: number, margin = 64,
): MarkerPlacement {
  const behind = view.z > -0.05; // the camera looks down -z
  if (!behind && Math.abs(ndc.x) <= 0.86 && Math.abs(ndc.y) <= 0.8) {
    return { x: ((ndc.x + 1) / 2) * w, y: ((1 - ndc.y) / 2) * h, edge: false, angle: 90 };
  }
  // Direction in the view plane (x right, y up). Behind the visitor the useful cue is "turn left / right".
  let dx = view.x; let dy = behind ? view.y * 0.25 : view.y;
  if (Math.hypot(dx, dy) < 1e-4) { dx = 1; dy = 0; }
  if (behind && Math.abs(dx) < Math.abs(dy)) dx = Math.sign(dx || 1) * Math.abs(dy);
  const hw = Math.max(1, w / 2 - margin); const hh = Math.max(1, h / 2 - margin);
  const k = Math.min(hw / Math.max(Math.abs(dx), 1e-6), hh / Math.max(Math.abs(dy), 1e-6));
  return { x: w / 2 + dx * k, y: h / 2 - dy * k, edge: true, angle: (Math.atan2(-dy, dx) * 180) / Math.PI };
}
