/**
 * HUD idle fade. The controls strip (quickBar, storyTools) fades almost away while the visitor looks at the world,
 * and comes back when they reach for it: pointer movement near the top of the screen, any key, or focus inside it.
 * Only the class on <body> changes; CSS does the rest (gardenos.html `.hudBar`), so focus and aria never change.
 */
export const HUD_IDLE = {
  /** Quiet time before the strip fades. */
  afterMs: 2600,
  /** Pointer within this many pixels of the top edge wakes the strip. */
  wakeBandPx: 140,
} as const;

export interface HudIdleTarget {
  classList: { toggle(token: string, force?: boolean): boolean };
}

export interface HudIdle {
  /** Call on any wake signal (key, focus, pointer near the top). */
  wake(): void;
  /** Feed a pointer position; wakes only inside the top band. */
  pointer(clientY: number): void;
  readonly idle: boolean;
  dispose(): void;
}

export function createHudIdle(body: HudIdleTarget, setTimer = setTimeout, clearTimer = clearTimeout): HudIdle {
  let idle = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const set = (next: boolean) => { if (next !== idle) { idle = next; body.classList.toggle('hud-idle', idle); } };
  const arm = () => { if (timer !== null) clearTimer(timer); timer = setTimer(() => set(true), HUD_IDLE.afterMs); };
  const wake = () => { set(false); arm(); };
  arm();
  return {
    wake,
    pointer(clientY) { if (clientY <= HUD_IDLE.wakeBandPx) wake(); },
    get idle() { return idle; },
    dispose() { if (timer !== null) clearTimer(timer); set(false); },
  };
}
