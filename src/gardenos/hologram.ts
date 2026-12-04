import * as THREE from 'three/webgpu';
import { getLang, tr, type Lang } from './i18n.ts';

export interface Hologram {
  group: THREE.Group;
  /** Meshes that count as "the PC" when clicked while the call-to-action is showing. */
  hitTargets: THREE.Object3D[];
  /** True once the cue has appeared for this idle stretch: main.ts then shows the quiet text hint. */
  readonly cueShown: boolean;
  /**
   * Advances the animation; returns true on the frame the lead arrow reaches its lowest point (for the "pi").
   * `snap` skips the fade: used while the dossier is open so the call-to-action never ghosts behind its backdrop.
   */
  update(timeMs: number, dt: number, show: boolean, snap?: boolean): boolean;
  /** Skip the idle delay now (the pointer found the PC before the cue did). */
  reveal(): void;
  /** Pointer over the PC: the label brightens immediately. */
  setHover(on: boolean): void;
}

/**
 * The login room's call-to-action. Motion and sound are the pre-run originals (checkpoint-0 hologram.ts and main.ts
 * pi()): three arrows bouncing on a 1150 ms cycle with an 85 ms stagger, and a square-wave pi (1480 → 1180 Hz, gain
 * 0.11) on the frame the lead arrow touches bottom. Kept from Phase E/F: the room is seen for 2.5 s before the cue
 * appears, the quiet #prompt text twin, and reduced motion (static arrows, no beep).
 */
export const IDLE_CUE = {
  /** The room is seen for a breath, then the cue: ~0.6 s after the scene is ready (it was 2.5 s). Hover shows it at once. */
  delayMs: 600,
  cycleMs: 1150,
  staggerMs: 85,
  /** Opacity of the three arrows, lead first. */
  arrowAlpha: [1, 0.34, 0.16],
  tipRest: 0.07,
  tipTravel: 0.04,
  beep: { type: 'square' as OscillatorType, startHz: 1480, endHz: 1180, stepS: 0.05, gain: 0.11, lengthS: 0.12 },
  /** The pi sounds with the first bounces of each idle stretch only; the arrows keep moving in silence after that. */
  maxPis: 3,
} as const;

/** The quiet text hint for the login room (also read by screen readers through #prompt). */
export const idleHint = (lang: Lang) => tr('Enter \u00b7 use the PC', 'Enter \u00b7 usar el PC', lang);

/**
 * The floating label above the arrows: the pre-run original, restored for release. "CLICK THE PC" in 900-weight Impact
 * caps, hologram orange with a warm 12 px glow, filling up to 940 of 1024 px, scanlines carved out of the glyphs.
 * Source of truth: improvement-run checkpoint-0 hologram.ts (drawLabel). The plane (and so the click target) is unchanged.
 */
export const CUE_LABEL = {
  text: (lang: Lang) => tr('Click the PC', 'Haz clic en el PC', lang),
  family: 'Impact, Haettenschweiler, "Arial Narrow Bold", "Franklin Gothic Condensed", sans-serif',
  weight: 900,
  maxSize: 200,
  maxWidth: 940,
  letterSpacing: 8,
  core: '#ff9a2e',
  halo: '#ff7a1a',
  haloBlur: 12,
  /** Brightness of the label plane: the baseline's 1.45 plus a 0.1 breathing. */
  gain: 1.45,
  scanPitch: 4,
  scanCut: 0.32,
} as const;

const TEXT_W = 0.66;
const TEXT_H = TEXT_W / 4;
const ARROW_SCALE = 0.8;
const TEXT_BOTTOM = 0.215;

function drawLabel(c: HTMLCanvasElement, label: string): void {
  const ctx = c.getContext('2d')!;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, c.width, c.height);
  const text = label.toUpperCase();
  let size: number = CUE_LABEL.maxSize;
  ctx.font = `${CUE_LABEL.weight} ${size}px ${CUE_LABEL.family}`;
  (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${CUE_LABEL.letterSpacing}px`;
  const w = ctx.measureText(text).width;
  size = Math.floor(size * Math.min(1, CUE_LABEL.maxWidth / Math.max(w, 1)));
  ctx.font = `${CUE_LABEL.weight} ${size}px ${CUE_LABEL.family}`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = CUE_LABEL.core;
  ctx.shadowColor = CUE_LABEL.halo; ctx.shadowBlur = CUE_LABEL.haloBlur;
  ctx.fillText(text, 512, 132); ctx.fillText(text, 512, 132);
  ctx.shadowBlur = 0;
  ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = `rgba(0,0,0,${CUE_LABEL.scanCut})`;
  for (let y = 0; y < 256; y += CUE_LABEL.scanPitch) ctx.fillRect(0, y, 1024, 1.6);
  ctx.globalCompositeOperation = 'source-over';
}
function textTexture(lang: Lang): { texture: THREE.Texture | null; redraw(lang: Lang): void } {
  // No DOM (unit tests): the plane keeps its size and click target, without a painted label.
  if (typeof document === 'undefined') return { texture: null, redraw() { /* nothing to paint */ } };
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
  drawLabel(c, CUE_LABEL.text(lang));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return { texture: t, redraw(next) { drawLabel(c, CUE_LABEL.text(next)); t.needsUpdate = true; } };
}

function makeArrow(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const bar = (w: number, h: number, x: number, y: number, rz: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.012), mat);
    m.position.set(x, y, 0); m.rotation.z = rz; g.add(m);
  };
  // Tip at the local origin, pointing down: two stems and a chevron (baseline geometry).
  bar(0.013, 0.1, -0.02, 0.09, 0); bar(0.013, 0.1, 0.02, 0.09, 0);
  bar(0.013, 0.078, -0.0265, 0.0265, Math.PI / 4); bar(0.013, 0.078, 0.0265, 0.0265, -Math.PI / 4);
  g.scale.setScalar(ARROW_SCALE);
  return g;
}

/** Lead arrow height for a moment: baseline cosine bounce, lowest at phase 0.5. Exported for tests. */
export function arrowTipY(timeMs: number, index: number, reduceMotion: boolean): number {
  const phase = reduceMotion ? 0.5 : (((timeMs - index * IDLE_CUE.staggerMs) / IDLE_CUE.cycleMs) % 1 + 1) % 1;
  return IDLE_CUE.tipRest + IDLE_CUE.tipTravel * (0.5 + 0.5 * Math.cos(phase * Math.PI * 2));
}

/** World-anchored 3D call-to-action floating above the monitor. It never follows or faces the camera. */
export function createHologram(monitorTop: THREE.Vector3, reduceMotion: boolean): Hologram {
  const group = new THREE.Group();
  group.name = 'CTA_Hologram';
  group.position.copy(monitorTop);

  // Baseline arrow colour (hologram orange pushed past 1 so it reads as emitted light).
  const orange = new THREE.Color('#ff9a2e');
  let lang = getLang();
  const label = textTexture(lang);
  const textMat = new THREE.MeshBasicMaterial({ map: label.texture, transparent: true, depthWrite: false, toneMapped: false });
  const text = new THREE.Mesh(new THREE.PlaneGeometry(TEXT_W, TEXT_H), textMat);
  text.position.y = TEXT_BOTTOM + TEXT_H / 2;
  group.add(text);

  const mats = IDLE_CUE.arrowAlpha.map((a) => {
    const m = new THREE.MeshBasicMaterial({ color: orange.clone().multiplyScalar(1.5), transparent: true, depthWrite: false, toneMapped: false });
    m.userData.base = a; return m;
  });
  const arrows = mats.map((m) => { const a = makeArrow(m); group.add(a); return a; });
  const hitTargets: THREE.Object3D[] = [text];
  arrows[0].traverse((o) => { if ((o as THREE.Mesh).isMesh) hitTargets.push(o); });

  let alpha = 0;
  let idleMs = 0;
  let shown = false;
  let lastCycle = -1;
  let pis = 0;
  let hover = false;
  group.visible = false;

  return {
    group,
    hitTargets,
    get cueShown() { return shown; },
    reveal() { idleMs = Math.max(idleMs, IDLE_CUE.delayMs); },
    setHover(on) { hover = on; },
    update(timeMs, dt, show, snap = false) {
      if (!show) { idleMs = 0; shown = false; pis = 0; }
      else idleMs += snap ? IDLE_CUE.delayMs : dt * 1000;
      const want = show && idleMs >= IDLE_CUE.delayMs;
      alpha = snap ? (want ? 1 : 0) : alpha + ((want ? 1 : 0) - alpha) * Math.min(1, dt * 7);
      group.visible = alpha > 0.01;
      if (!group.visible) { lastCycle = -1; return false; }
      if (want) shown = true;
      const nextLang = getLang();
      if (nextLang !== lang) { lang = nextLang; label.redraw(lang); }
      const s = timeMs / 1000;
      textMat.opacity = alpha;
      // Hover answers at once: the sign burns a little brighter while the pointer is on the PC.
      textMat.color.setScalar(CUE_LABEL.gain * (hover ? 1.22 : 1) + (reduceMotion ? 0 : 0.1 * Math.sin(s * 2.1)));
      text.position.y = TEXT_BOTTOM + TEXT_H / 2 + (reduceMotion ? 0 : Math.sin(s * 1.7) * 0.005);
      text.rotation.y = reduceMotion ? 0 : Math.sin(s * 0.7) * 0.03;
      arrows.forEach((a, i) => {
        a.position.y = arrowTipY(timeMs, i, reduceMotion);
        mats[i].opacity = alpha * (mats[i].userData.base as number);
      });
      // The lead arrow is lowest at phase 0.5, so the pi fires when that point is crossed (baseline sync).
      const cycle = Math.floor(timeMs / IDLE_CUE.cycleMs + 0.5);
      const crossed = lastCycle !== -1 && cycle !== lastCycle;
      lastCycle = cycle;
      if (!(crossed && want && !reduceMotion) || pis >= IDLE_CUE.maxPis) return false;
      pis++;
      return true;
    },
  };
}
