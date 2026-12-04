/**
 * Silicon Dreams brand tokens for GardenOS surfaces.
 * Values mirror docs/brand/identity-packet/tokens.json (color.roles, type) and the
 * `--sd-*` custom properties on :root in gardenos.html. tests/brand-tokens.test.ts keeps all three in sync.
 * Status in tokens.json: palette and typography are "recommended".
 */

export const BRAND_COLOR = {
  stock: '#DDE7E4',
  carbon: '#274349',
  ink: '#20383B',
  bone: '#EEEADF',
  night: '#14262D',
  sky: '#91B3C0',
  ivy: '#A0AD87',
  lamp: '#D9A96F',
  action: '#D9DD99',
  mutedInk: '#465D5F',
  reverseText: '#C1D3CA',
} as const;

export type BrandColorRole = keyof typeof BRAND_COLOR;

/** Families as declared by @font-face in gardenos.html (files under public/fonts/). */
export const BRAND_FONT_FAMILY = {
  sans: 'Schibsted Grotesk',
  mono: 'Fragment Mono',
} as const;

/** Full stacks, usable in CSS and in CanvasRenderingContext2D.font. */
export const BRAND_FONT = {
  sans: `"${BRAND_FONT_FAMILY.sans}", system-ui, "Segoe UI", sans-serif`,
  mono: `"${BRAND_FONT_FAMILY.mono}", ui-monospace, Consolas, monospace`,
} as const;

export const BRAND_WEIGHT = { regular: 400, medium: 500, semibold: 600, bold: 700, black: 900 } as const;

const FONT_PROBES = [
  `400 16px "${BRAND_FONT_FAMILY.sans}"`,
  `600 16px "${BRAND_FONT_FAMILY.sans}"`,
  `400 16px "${BRAND_FONT_FAMILY.mono}"`,
];

let fontsReady: Promise<boolean> | null = null;

/**
 * Starts loading the brand faces (non-blocking) and resolves once they are usable.
 * Resolves `false` when the Font Loading API is missing or a face failed; never rejects.
 * Canvas painters call this and repaint afterwards so they never stay on fallback fonts.
 */
export function whenBrandFontsReady(): Promise<boolean> {
  if (fontsReady) return fontsReady;
  const fonts = typeof document !== 'undefined' ? document.fonts : undefined;
  if (!fonts || typeof fonts.load !== 'function') {
    fontsReady = Promise.resolve(false);
    return fontsReady;
  }
  fontsReady = Promise.all(FONT_PROBES.map((probe) => fonts.load(probe)))
    .then((faces) => faces.every((list) => list.length > 0))
    .catch(() => false);
  return fontsReady;
}
