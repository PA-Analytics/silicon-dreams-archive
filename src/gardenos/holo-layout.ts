/**
 * Desk instrument arrangement (Final experience correction).
 *
 * The desk no longer floats two cards beside the monitor. It carries one instrument, the Trace Loupe: a single
 * projection rising from the top of the CRT, so machine and readout read as one object. It has one job per region:
 *   - the readout: the line number (dominant) and the marker text, verbatim, with its file and provenance;
 *   - the dial: three stations of the investigation (trace locked -> Channel B -> Kiro spec) with a needle on the
 *     current one, and the single next action under it.
 * Context (the source around the marker, the import relation, the hypothesis) is Channel B's job, on the TV.
 * The Kiro hand-off is the ending's job. Everything else stays in the Dossier (Tab).
 *
 * Geometry is in the CRT's own frame: origin at the centre of the monitor glass, x to the visitor's right,
 * y up, z towards the visitor. `x` is the projection's centre, `bottom` its lower edge.
 */
import { isDebugQuery } from './debug-gate.ts';

export type HoloRole = 'loupe' | 'map';
export type HoloArrangement = 'crown' | 'low';

export interface HoloPanelLayout {
  role: HoloRole;
  /** Projection size in metres. */
  w: number; h: number;
  /** Canvas size in texels; ~410 texels per metre, the same type scale as the CRT. */
  texW: number; texH: number;
  x: number; bottom: number; z: number;
  /** Turn about Y, in radians. */
  yaw: number;
  /** Lean about X, in radians (positive tips the top towards the visitor). */
  lean: number;
  /** Texture gain against the CRT's own screen. */
  gain: number;
  /** Peak opacity of the smoked-glass haze behind the light. Its edges always fall off to nothing. */
  backing: number;
}

export interface HoloLayout { arrangement: HoloArrangement; loupe: HoloPanelLayout; map: HoloPanelLayout }

/**
 * The map plate (Product clarity patch): a second, quieter projection standing at the monitor's left, turned towards
 * the visitor. It explains the CRT graph and carries the repository's structure in counts. Same smoked glass as the
 * loupe, lower gain, so the loupe stays the focal point. 560 x 790 texels on 1.2 m (MAP_W/MAP_H in crt-canvas.ts).
 */
export const MAP_PLATE = { w: 1.2, h: 1.2 * (790 / 560), texW: 560, texH: 790, gap: 0.2, yaw: 0.32, z: 0.12, gain: 0.82, backing: 0.84 } as const;

export function holoLayout(arrangement: HoloArrangement, screenW = 1.36, screenH = 1.03): HoloLayout {
  // 'crown' (shipped): over the monitor, tipped towards the visitor. 'low' is a debug comparison that sits it
  // lower and closer, overlapping the top bezel.
  const low = arrangement === 'low';
  const M = MAP_PLATE;
  return {
    arrangement,
    loupe: {
      role: 'loupe', w: 2.2, h: 0.8, texW: 902, texH: 328,
      x: 0, bottom: screenH / 2 + (low ? 0.0 : 0.1), z: low ? 0.26 : 0.16,
      yaw: 0, lean: low ? 0.16 : 0.12, gain: 0.95, backing: 0.88,
    },
    map: {
      role: 'map', w: M.w, h: M.h, texW: M.texW, texH: M.texH,
      // Clear of the loupe's left end (2.2 m wide, centred), so the two projections never overlap from the visitor's eye.
      x: -(2.2 / 2 + M.gap + (M.w / 2) * Math.cos(M.yaw)), bottom: -screenH / 2 - 0.3, z: M.z + (M.w / 2) * Math.sin(M.yaw),
      yaw: M.yaw, lean: 0.04, gain: M.gain, backing: M.backing,
    },
  };
}

/** The arrangement the island ships with. */
export const HOLO_ARRANGEMENT: HoloArrangement = 'crown';

const ARRANGEMENTS: readonly HoloArrangement[] = ['crown', 'low'];

/**
 * The shipped arrangement, unless a debug URL (`?debug&holo=crown|low`) asks for another one to compare.
 * Without `debug` the parameter is ignored, so production always gets HOLO_ARRANGEMENT.
 */
export function resolveHoloArrangement(search: string): HoloArrangement {
  if (!isDebugQuery(search)) return HOLO_ARRANGEMENT;
  const asked = new URLSearchParams(search).get('holo');
  return ARRANGEMENTS.find((a) => a === asked) ?? HOLO_ARRANGEMENT;
}

/** Farthest horizontal reach of the projection from the monitor centre, in metres (for the debug desk poses). */
export function holoHalfSpan(layout: HoloLayout): number {
  return Math.abs(layout.loupe.x) + (layout.loupe.w / 2) * Math.cos(layout.loupe.yaw);
}
