/**
 * GardenOS post-processing, as data. Pure numbers (no three.js), so tests can hold them.
 *
 * Immersion recovery (batch 1). Phase C/D removed the pre-run analog treatment from every frame
 * (checkpoint-0 main.ts:744-768); the owner's verdict was "I no longer feel like I am inside a real place".
 * The analog look is back as one ANALOG layer, tuned per scene instead of applied at one strength everywhere:
 *
 * 1. ANALOG (every frame): the baseline's own terms (edge-growing soft 4-tap sampling, radial chroma, luma-muted warm
 *    grade, corridor grade, vignette, scanlines, dark-weighted grain, Bayer quantize), each with a per-scene amount.
 *    The login room and the reception are the strongest analog beat, closest to baseline; the island keeps its
 *    readability (day) and its de-magenta'd blue night (night), with no quantization.
 * 2. DIEGETIC: the CRT and TV scanlines, glass vignette and phosphor stay on the screen materials (unchanged).
 * 3. EVENT: signal corruption for the reception scare, on top of ANALOG and scaled by the scare amount. Its graph
 *    is installed only while the reception is on screen (post-stack.ts).
 */

export interface BloomSettings {
  /** BloomNode strength. */
  strength: number;
  /** BloomNode radius (0..1). */
  radius: number;
  /** Scene-linear luminance (before exposure and tone mapping) above which a pixel blooms. */
  threshold: number;
}

export interface GradeSettings {
  /** 1 keeps the tone-mapped colour; below 1 mixes toward its luminance. */
  saturation: number;
  /** Multiplier for the darkest tones. */
  shadows: [number, number, number];
  /** Multiplier for the brightest tones. Shadows and highlights blend by luminance. */
  highlights: [number, number, number];
}

/** One scene's analog treatment. Every term is a baseline term with its own amount (baseline values in comments). */
export interface AnalogSettings {
  /** Soft 4-tap radius in render pixels: base + edge·r², r² = squared distance from centre (baseline 0.3 + 1.6·r²). */
  softBase: number;
  softEdge: number;
  /** Radial chroma split: edge·r²·chromaEdge in UV plus chromaPx render pixels (baseline 0.012 and 0.6). */
  chromaEdge: number;
  chromaPx: number;
  /** Luma mute: 1 keeps colour, lower mixes toward luminance (baseline 0.82). */
  mute: number;
  /** How much of the baseline warm grade (1.04/0.98/0.88 → 1.06/1.0/0.92 by luma) is applied, 0..1 (baseline 1). */
  warm: number;
  /** Lift added to the shadows, weighted by (1 - luma) (baseline warm 0.014/0.009/0.004). */
  shadowLift: [number, number, number];
  /** Baseline corridor grade (green-cyan shade, 1.06 lift), 0..1 (baseline: 1 in the reception, 0 elsewhere). */
  corridor: number;
  /** Vignette depth (baseline 0.5, +0.22 in the reception). */
  vignette: number;
  /** Scanline darkening and period in device pixels (baseline 0.07 on a 2 px sine). Finer = a thinner dark band. */
  scanlines: number;
  scanPeriod: number;
  /** Grain amplitude in display units (baseline 0.075) and its weighting: 0 = baseline dark-weighted, 1 = midtones. */
  grain: number;
  grainMid: number;
  /** Bayer-dithered quantization, levels per channel; 0 = off (baseline 31). */
  quantize: number;
  /** Bloom for this scene; island scenes use worldPostAt instead. */
  bloom?: BloomSettings;
  /** Bloom tint (baseline 1, 0.8, 0.55). */
  bloomTint: [number, number, number];
}

export type AnalogScene = 'login' | 'reception' | 'island';

export const ANALOG = {
  /** The CRT room before the visitor goes through the glass: warm lamp light, the strongest analog beat. */
  login: {
    softBase: 0.28, softEdge: 1.5, chromaEdge: 0.011, chromaPx: 0.5,
    mute: 0.84, warm: 1, shadowLift: [0.014, 0.009, 0.004], corridor: 0,
    vignette: 0.46, scanlines: 0.06, scanPeriod: 3, grain: 0.06, grainMid: 0, quantize: 40,
    bloom: { strength: 0.3, radius: 0.5, threshold: 1.2 }, bloomTint: [1, 0.8, 0.55],
  },
  /** The reception corridor: baseline corridor grade and its deeper vignette; the scare adds on top. */
  reception: {
    softBase: 0.3, softEdge: 1.6, chromaEdge: 0.012, chromaPx: 0.6,
    mute: 0.82, warm: 1, shadowLift: [0.014, 0.009, 0.004], corridor: 1,
    vignette: 0.64, scanlines: 0.065, scanPeriod: 3, grain: 0.065, grainMid: 0, quantize: 36,
    bloom: { strength: 0.3, radius: 0.5, threshold: 1.2 }, bloomTint: [1, 0.8, 0.55],
  },
  /** Island day: an analog skin over a readable afternoon. Soft only toward the edges, no quantization. */
  islandDay: {
    softBase: 0.12, softEdge: 1.0, chromaEdge: 0.005, chromaPx: 0.2,
    mute: 1, warm: 0.25, shadowLift: [0.006, 0.004, 0.002], corridor: 0,
    vignette: 0.05, scanlines: 0.022, scanPeriod: 3, grain: 0.032, grainMid: 0.4, quantize: 0,
    bloomTint: [1, 0.92, 0.8],
  },
  /**
   * Island night: texture without mud. No warm lift in the blacks (that was where the magenta came from), a cool
   * lift instead, grain weighted to the midtones so the black field stays black and silhouettes keep their edge.
   */
  islandNight: {
    softBase: 0.12, softEdge: 1.1, chromaEdge: 0.006, chromaPx: 0.25,
    mute: 1, warm: 0.15, shadowLift: [0.0, 0.002, 0.005], corridor: 0,
    vignette: 0.26, scanlines: 0.028, scanPeriod: 3, grain: 0.036, grainMid: 1, quantize: 0,
    bloomTint: [1, 0.95, 0.88],
  },
} as const satisfies Record<string, AnalogSettings>;

/** The pre-run values (checkpoint-0 main.ts:744-768), kept for the tests and the report. */
export const BASELINE_ANALOG = {
  softBase: 0.3, softEdge: 1.6, chromaEdge: 0.012, chromaPx: 0.6, mute: 0.82, warm: 1,
  shadowLift: [0.014, 0.009, 0.004], vignette: 0.5, receptionVignette: 0.22, scanlines: 0.07, scanPeriod: 2,
  grain: 0.075, quantize: 31, bloom: { strength: 0.3, radius: 0.5, threshold: 1.2 }, bloomTint: [1, 0.8, 0.55],
} as const;

export const WORLD_POST = {
  /** Grain changes pattern this many times a second, like film at 15 fps, whatever the render rate (same clock as pipeline.ts grainFrameAt). */
  grainHz: 15,
  bloom: {
    day: { strength: 0.14, radius: 0.4, threshold: 1.35 } satisfies BloomSettings,
    // Night has few highlights (screens, windows, the moon, the beam); they bloom a little more and lower.
    night: { strength: 0.3, radius: 0.5, threshold: 0.85 } satisfies BloomSettings,
  },
  grade: {
    // Island colour balance from Phase C/D, applied after the analog grade.
    day: { saturation: 0.96, shadows: [0.98, 1.0, 1.03], highlights: [1.03, 1.0, 0.96] } satisfies GradeSettings,
    // Neutral highlights keep the warm practicals in their own colour; cool shade, no magenta lift.
    night: { saturation: 0.86, shadows: [0.94, 1.0, 1.07], highlights: [1.0, 1.0, 1.0] } satisfies GradeSettings,
    /** Login and reception: the analog grade alone carries the look. */
    neutral: { saturation: 1, shadows: [1, 1, 1], highlights: [1, 1, 1] } satisfies GradeSettings,
  },
} as const;

/** Signal corruption for the reception scare. Every term is multiplied by the scare amount (0..1). */
export const EVENT_POST = {
  /** Extra radial chroma split in UV at full scare (baseline +0.045). */
  chromaticAberration: 0.045,
  /** Extra per-pixel chroma offset in pixels at full scare (baseline +1.8). */
  chromaPixels: 1.8,
  /** Extra smear radius in pixels at full scare. */
  blurPixels: 1.6,
  /** Extra scanline darkening at full scare. */
  scanlines: 0.05,
  /** Extra vignette at full scare. */
  vignette: 0.25,
  /** Extra grain at full scare (baseline +0.05). */
  noise: 0.05,
  /** How far toward a cold monochrome the frame goes at full scare (baseline 0.55). */
  coldMix: 0.55,
  /** Levels per channel the frame breaks into at full scare. */
  quantizeLevels: 20,
} as const;

/** The display effects that stay on the screens. Values mirror the screen materials. */
export const DIEGETIC_POST = {
  crtScanlines: 140,
  tvScanlines: 110,
  /** Glass vignette depth on the CRT/TV canvas (island.ts makeProjectScreenMaterial). */
  glassVignette: 0.42,
} as const;

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const clamp01 = (k: number) => Math.min(1, Math.max(0, k));

/** Island grade/bloom for a night mix (0 = day, 1 = night). */
export function worldPostAt(nightMix: number): { bloom: BloomSettings; grade: GradeSettings } {
  const k = clamp01(nightMix);
  const l3 = (a: readonly number[], b: readonly number[]): [number, number, number] => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
  const d = WORLD_POST.bloom.day; const n = WORLD_POST.bloom.night;
  const gd = WORLD_POST.grade.day; const gn = WORLD_POST.grade.night;
  return {
    bloom: { strength: lerp(d.strength, n.strength, k), radius: lerp(d.radius, n.radius, k), threshold: lerp(d.threshold, n.threshold, k) },
    grade: { saturation: lerp(gd.saturation, gn.saturation, k), shadows: l3(gd.shadows, gn.shadows), highlights: l3(gd.highlights, gn.highlights) },
  };
}

/** Everything the frame needs for a scene: analog terms, bloom and grade. The island blends day→night. */
export function scenePostAt(scene: AnalogScene, nightMix = 0): { analog: AnalogSettings; bloom: BloomSettings; grade: GradeSettings } {
  if (scene !== 'island') {
    const a = ANALOG[scene];
    return { analog: a, bloom: a.bloom, grade: WORLD_POST.grade.neutral };
  }
  const k = clamp01(nightMix);
  const d: AnalogSettings = ANALOG.islandDay; const n: AnalogSettings = ANALOG.islandNight;
  const l3 = (a: readonly number[], b: readonly number[]): [number, number, number] => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
  const analog: AnalogSettings = {
    softBase: lerp(d.softBase, n.softBase, k), softEdge: lerp(d.softEdge, n.softEdge, k),
    chromaEdge: lerp(d.chromaEdge, n.chromaEdge, k), chromaPx: lerp(d.chromaPx, n.chromaPx, k),
    mute: lerp(d.mute, n.mute, k), warm: lerp(d.warm, n.warm, k), shadowLift: l3(d.shadowLift, n.shadowLift),
    corridor: 0, vignette: lerp(d.vignette, n.vignette, k), scanlines: lerp(d.scanlines, n.scanlines, k),
    scanPeriod: d.scanPeriod, grain: lerp(d.grain, n.grain, k), grainMid: lerp(d.grainMid, n.grainMid, k),
    quantize: 0, bloomTint: l3(d.bloomTint, n.bloomTint),
  };
  const w = worldPostAt(k);
  return { analog, bloom: w.bloom, grade: w.grade };
}

/** Which grain pattern shows at a moment (held at grainHz, so 60 and 120 fps look the same). */
export function grainTick(timeMs: number): number {
  return Math.floor(timeMs * WORLD_POST.grainHz / 1000);
}
