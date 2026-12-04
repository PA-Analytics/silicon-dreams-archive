/**
 * Phase E/F environmental art direction for the island, as data so the decisions are visible and testable.
 * Pure numbers (no three.js). The island should read as quietly surreal and familiar, not as a haunted house.
 *
 * Literal horror cues, one decision each:
 * - Cobwebs (doorway, CRT, TV corners): hidden. Neglect is already said by the ivy, the broken slabs and the dust;
 *   cobwebs over the two screens only added Halloween dressing in front of the information.
 * - Watchers (the window and foliage eyes): kept, because the `archive` verdict putting them out is a story beat,
 *   but dimmer, so they are a thing you might notice rather than a thing that stares back.
 * - The "cross" on the horizon: it was a utility pole with one long crossarm, which read as a crucifix. It is now a
 *   telephone pole (two crossarms of different length, a sagging line), which belongs to Vera's switchboard world.
 */
export const NIGHT_DRESSING = {
  cobwebs: false,
  /** Emissive gain of the window watcher (was 0.65). */
  windowEyeGain: 0.4,
  /** Emissive gain of the foliage watcher (was 0.36). */
  foliageEyeGain: 0.22,
} as const;

/**
 * Vera's backlight in the tunnel. It was a red-orange card (linear 1.0, 0.5, 0.13 × 0.85) filling 94 % × 96 %
 * of the tunnel's end, which turned the whole doorway maroon at night. Now it is the brand lamp amber,
 * a tighter pool behind her, and a little lower: she still reads as a dark figure with one live light.
 */
export const VERA_HALO = {
  /** Linear RGB, about BRAND_COLOR.lamp (#D9A96F) brought to full scale. */
  color: [1.0, 0.62, 0.27] as [number, number, number],
  gain: 0.62,
  /** Radial falloff in the card's UV (was 0.04..0.5). */
  inner: 0.02,
  outer: 0.4,
  /** Card size as a share of the tunnel's width and height (was 0.94 × 0.96). */
  width: 0.7,
  height: 0.82,
} as const;

/** Moonlit earth and the night sky's upper gradient live with their shaders: NIGHT_EARTH in shaders/materials.ts, NIGHT_SKY_UPPER in shaders/sky.ts. */
export { NIGHT_EARTH } from '../shaders/materials.ts';
export { NIGHT_SKY_UPPER } from '../shaders/sky.ts';
