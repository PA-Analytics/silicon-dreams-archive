/**
 * Debug capture surface, exposed as `window.__sd` only when the URL has a `debug` query parameter.
 * main.ts loads this module with a dynamic import, so production never fetches or runs it.
 *
 * Everything here is pure (no three.js, no DOM beyond `window`) so it runs under `node --test`.
 * The hook only drives camera, day/night mix and the desk/TV deploy state; it never paints a screen.
 */

import { deskPoint } from './island-view.ts';

export type DebugVec3 = [number, number, number];

/** Island viewpoints that match where a visitor actually stands (eye = ground + ISLAND_EYE unless fixed). */
export type DebugPoseName = 'desk' | 'desk-wide' | 'crt' | 'tv' | 'door' | 'island-wide' | 'diversion' | 'establishing';
export type DebugHoloState = 'hidden' | 'deployed' | 'diverted';
export type DebugTvState = 'idle' | 'discovered';

/** Explicit camera input: yaw/pitch in the island's YXZ convention, or a position plus a point to look at. */
export type DebugCamInput =
  | { x: number; y?: number; z: number; yaw: number; pitch: number; fov?: number }
  | { position: [number, number | null, number]; target: DebugVec3; fov?: number };

export interface DebugCamReading {
  position: DebugVec3;
  yaw: number;
  pitch: number;
  fov: number;
}

export interface ResolvedPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  fov?: number;
}

export interface SdDebugApi {
  readonly version: 1;
  /** Current GardenOS phase: 'idle' | 'zoomed' | 'crossing' | 'loading' | 'reception' | 'island'. */
  phase(): string;
  /**
   * True once the current scene is initialized (island: loaded, live and its entry flash gone) and at least
   * two frames were drawn after the latest successful control call.
   */
  ready(): boolean;
  /** Resolves true as soon as ready() is true, or false after `timeoutMs` (default 30 s). */
  whenReady(timeoutMs?: number): Promise<boolean>;
  /**
   * Goes straight to the island with no login, reception, pointer lock or user gesture. Uses the dossier already
   * loaded, else the given preset (default: the login's current preset). Story progression is suspended and the
   * day/night mix is pinned to day until dayNight() says otherwise.
   */
  enter(preset?: string): Promise<boolean>;
  /** Names accepted by setCam. */
  poses(): DebugPoseName[];
  /** Live camera pose, or null outside the reception and island phases. */
  cam(): DebugCamReading | null;
  /**
   * Holds the camera at a named pose or explicit coordinates (entering the island first if needed). Mouse look,
   * pointer lock and movement are ignored while held. `null` hands the camera back to the walking visitor.
   */
  setCam(pose: DebugPoseName | DebugCamInput | null): Promise<boolean>;
  /** Pins the night mix (0 = day, 1 = night) instantly; `null` releases the pin back to the story's Day/Night. */
  dayNight(mix: number | null): Promise<boolean>;
  /** Forces the desk hologram: folded, open over the CRT, or diverted towards the TV. Animations are settled. */
  holo(state: DebugHoloState): Promise<boolean>;
  /** Forces the TV screen: `idle` (signal incoming) or `discovered` (tape read; switches the diversion beam off). */
  tv(state: DebugTvState): Promise<boolean>;
}

declare global {
  interface Window {
    __sd?: SdDebugApi;
  }
}

/** What the debug surface needs from GardenOS. main.ts implements it over its own state. */
export interface DebugHost {
  phase(): string;
  /** True when the current phase is fully initialized and not mid-transition. */
  settled(): boolean;
  enterIsland(preset?: string): Promise<boolean>;
  /** Null outside the island. */
  poseContext(): PoseContext | null;
  readCamera(): DebugCamReading | null;
  holdCamera(pose: ResolvedPose | null): boolean;
  setNightMix(mix: number | null): boolean;
  setHologram(state: DebugHoloState): boolean;
  setTv(state: DebugTvState): boolean;
}

export interface PoseContext {
  /** Ground height under (x, z), or null when there is no ground there. */
  groundAt(x: number, z: number): number | null;
  eye: number;
  spawn: { x: number; z: number; yaw: number; pitch: number };
}

// Anchors from public/night-meta.json (LGT_Screen_CRT / LGT_Screen_TV): screen centre and facing direction.
// The CRT anchor follows the island's re-proportioned desk set (island-view.ts), as its screen light does.
const CRT: DebugVec3 = deskPoint([-7.93957, 2.67482, 1.19039]);
const CRT_FWD = [0.325568, 0.945519] as const;
const TV: DebugVec3 = [6.01052, 1.74047, 0.08854];
const TV_FWD = [-0.156434, 0.987688] as const;
const inFront = (anchor: DebugVec3, fwd: readonly [number, number], d: number): [number, number] =>
  [anchor[0] + fwd[0] * d, anchor[2] + fwd[1] * d];

interface PoseSpec {
  /** Eye x/z; y null = standing on the ground at ISLAND_EYE. */
  eye: [number, number | null, number];
  target: DebugVec3;
}
const at = (xz: [number, number], y: number | null = null): [number, number | null, number] => [xz[0], y, xz[1]];

/**
 * The desk hologram spreads ~4.4 m across (two 1.24 m side panels flanking the 1.36 m CRT), so `desk` stands
 * 3.6 m in front of the glass: at the island's 50° vertical FOV (79° horizontal at 16:9) both side panels fit.
 * The target sits a little below the glass centre, where the side panels' middle is.
 */
const DESK_TARGET: DebugVec3 = [CRT[0], CRT[1] - 0.2, CRT[2]];
export const DEBUG_POSES: Record<Exclude<DebugPoseName, 'island-wide'>, PoseSpec> = {
  desk: { eye: at(inFront(CRT, CRT_FWD, 3.6)), target: DESK_TARGET },
  'desk-wide': { eye: at(inFront(CRT, CRT_FWD, 5.4)), target: DESK_TARGET },
  /** 1.6 m: the re-proportioned monitor (0.92 m glass) fills about the frame the old one did from 2.0 m. */
  crt: { eye: at(inFront(CRT, CRT_FWD, 1.6)), target: CRT },
  tv: { eye: at(inFront(TV, TV_FWD, 3.2)), target: TV },
  door: { eye: [0, null, 2.6], target: [0, 1.3, -2.5] },
  /** Desk and TV in one frame, for the diverted beam. Floats at a fixed height in front of the tower. */
  diversion: { eye: [-1.0, 3.4, 9.5], target: [-1.0, 2.0, 0.6] },
  /** Blender bible camera CAM_BIBLE_10_establishing (scene-meta.json); not a walkable viewpoint. */
  establishing: { eye: [30, 20, 42], target: [0.21219, 4.11317, -2.68171] },
};
/** 'island-wide' is the arrival view: the island's own spawn, with the doorway, the desk and the tree in one frame. */
export const DEBUG_POSE_NAMES: DebugPoseName[] = ['desk', 'desk-wide', 'crt', 'tv', 'door', 'island-wide', 'diversion', 'establishing'];

/** Yaw/pitch that make a camera at `from` look at `to`, in main.ts's convention (forward = -sin yaw, -cos yaw). */
export function lookAngles(from: DebugVec3, to: DebugVec3): { yaw: number; pitch: number } {
  const dx = to[0] - from[0]; const dy = to[1] - from[1]; const dz = to[2] - from[2];
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
}

const finite = (...v: unknown[]) => v.every((n) => typeof n === 'number' && Number.isFinite(n));

/** Resolves a pose name or explicit input to a camera placement; null on unknown names or non-finite input. */
export function resolvePose(input: DebugPoseName | DebugCamInput, ctx: PoseContext): ResolvedPose | null {
  const standY = (x: number, z: number, fallback: number) => {
    const g = ctx.groundAt(x, z);
    return g === null || !Number.isFinite(g) ? fallback : g + ctx.eye;
  };
  if (typeof input === 'string') {
    if (input === 'island-wide') {
      const s = ctx.spawn;
      return { x: s.x, y: standY(s.x, s.z, ctx.eye), z: s.z, yaw: s.yaw, pitch: s.pitch };
    }
    const spec = Object.prototype.hasOwnProperty.call(DEBUG_POSES, input) ? DEBUG_POSES[input as keyof typeof DEBUG_POSES] : undefined;
    if (!spec) return null;
    const [x, fixedY, z] = spec.eye;
    const y = fixedY ?? standY(x, z, spec.target[1]);
    return { x, y, z, ...lookAngles([x, y, z], spec.target) };
  }
  if (!input || typeof input !== 'object') return null;
  const fov = input.fov;
  if (fov !== undefined && !(finite(fov) && fov > 1 && fov < 170)) return null;
  if ('position' in input) {
    if (!Array.isArray(input.position) || !Array.isArray(input.target) || input.target.length !== 3) return null;
    const [x, yIn, z] = input.position;
    if (!finite(x, z, ...input.target) || (yIn !== null && !finite(yIn))) return null;
    const y = yIn ?? standY(x, z, input.target[1]);
    return { x, y, z, ...lookAngles([x, y, z], input.target), fov };
  }
  const { x, z, yaw, pitch } = input;
  if (!finite(x, z, yaw, pitch) || (input.y !== undefined && !finite(input.y))) return null;
  return { x, y: input.y ?? standY(x, z, ctx.eye), z, yaw, pitch, fov };
}

export function clampMix(mix: number): number {
  return Math.min(1, Math.max(0, mix));
}

export interface FrameGate {
  /** Records a state change that the next frames must reflect. */
  touch(): void;
  /** Records that a frame was drawn. */
  frame(): void;
  ready(): boolean;
}

/** Ready once `frames` frames were drawn since creation and since the latest touch (post FX lag one frame). */
export function createFrameGate(frames = 2): FrameGate {
  let pending = frames;
  return {
    touch: () => { pending = frames; },
    frame: () => { if (pending > 0) pending--; },
    ready: () => pending === 0,
  };
}

const HOLO_STATES: readonly string[] = ['hidden', 'deployed', 'diverted'];
const TV_STATES: readonly string[] = ['idle', 'discovered'];

/** Installs `window.__sd` and returns the callback the render loop calls after each drawn frame. */
export function installDebugHook(host: DebugHost): () => void {
  const gate = createFrameGate();
  /** Runs a control on the island, entering it first; marks the frame stale on success. */
  const onIsland = async (run: () => boolean): Promise<boolean> => {
    if (!(await host.enterIsland())) return false;
    const ok = run();
    if (ok) gate.touch();
    return ok;
  };
  const api: SdDebugApi = {
    version: 1,
    phase: () => host.phase(),
    ready: () => gate.ready() && host.settled(),
    whenReady(timeoutMs = 30000) {
      const until = Date.now() + timeoutMs;
      return new Promise<boolean>((resolve) => {
        const poll = () => {
          if (api.ready()) resolve(true);
          else if (Date.now() >= until) resolve(false);
          else setTimeout(poll, 50);
        };
        poll();
      });
    },
    async enter(preset) {
      if (preset !== undefined && typeof preset !== 'string') return false;
      const ok = await host.enterIsland(preset);
      if (ok) gate.touch();
      return ok;
    },
    poses: () => [...DEBUG_POSE_NAMES],
    cam: () => host.readCamera(),
    async setCam(pose) {
      if (pose === null) {
        const ok = host.holdCamera(null);
        if (ok) gate.touch();
        return ok;
      }
      if (typeof pose === 'string' && !DEBUG_POSE_NAMES.includes(pose)) return false;
      return onIsland(() => {
        const ctx = host.poseContext();
        const resolved = ctx ? resolvePose(pose, ctx) : null;
        return resolved !== null && host.holdCamera(resolved);
      });
    },
    async dayNight(mix) {
      if (mix !== null && !finite(mix)) return false;
      return onIsland(() => host.setNightMix(mix === null ? null : clampMix(mix)));
    },
    async holo(state) {
      if (!HOLO_STATES.includes(state)) return false;
      return onIsland(() => host.setHologram(state));
    },
    async tv(state) {
      if (!TV_STATES.includes(state)) return false;
      return onIsland(() => host.setTv(state));
    },
  };
  window.__sd = api;
  return gate.frame;
}
