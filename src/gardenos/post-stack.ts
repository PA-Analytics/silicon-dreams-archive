import * as THREE from 'three/webgpu';
import { dot, float, fract, max, mix, pass, renderOutput, saturate, screenCoordinate, screenUV, sin, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import type { TSLNode } from '../shaders/noise.ts';
import { EVENT_POST, grainTick, scenePostAt, type AnalogScene } from './post-profile.ts';

/**
 * The GardenOS frame: one scene pass and two output graphs built from post-profile.ts.
 * - `world`: the ANALOG layer (the baseline's soft sampling, chroma, warm/corridor grade, vignette, scanlines,
 *   grain and quantize, each at the current scene's amount) plus the island colour balance.
 * - `event` (installed only while the reception is on screen): the same, plus signal corruption scaled by the
 *   scare amount. At scare 0 it renders the same image as `world`.
 * Diegetic screen effects are not here: they are on the screen materials.
 */
export interface PostStack {
  readonly pipeline: THREE.RenderPipeline;
  /** The scene pass; swap `.scene` to render the login room, the reception or the island. */
  readonly scenePass: ReturnType<typeof pass>;
  /** 'event' arms the scare layer (reception only); 'world' is everything else. */
  readonly layer: 'world' | 'event';
  readonly scene: AnalogScene;
  setLayer(layer: 'world' | 'event'): void;
  /** Picks the analog profile: login room, reception, or island (blended by night mix). */
  setScene(scene: AnalogScene): void;
  /** 0 = day, 1 = night: blends the island's analog, bloom and grade. */
  setNightMix(k: number): void;
  /** 0..1: signal corruption amount. Only rendered on the event layer. */
  setScare(k: number): void;
  /** Steps grain (held at film cadence) unless frozen for a debug capture. */
  tick(timeMs: number, freezeGrain?: boolean): void;
  syncSize(): void;
  render(): void;
}

export function createPostStack(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera): PostStack {
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputColorTransform = false;
  const scenePass = pass(scene, camera);
  const col = scenePass.getTextureNode();

  const seed = uniform(0);
  const scareU = uniform(0);
  const texel = uniform(new THREE.Vector2(1 / 1280, 1 / 720));
  const syncSize = () => { const { width, height } = renderer.domElement; if (width > 0 && height > 0) texel.value.set(1 / width, 1 / height); };
  syncSize();
  // Analog terms (post-profile.ts AnalogSettings), one uniform each.
  const softBase = uniform(0); const softEdge = uniform(0);
  const chromaEdge = uniform(0); const chromaPx = uniform(0);
  const mute = uniform(1); const warmK = uniform(0); const lift = uniform(new THREE.Vector3());
  const corridorK = uniform(0); const vignetteK = uniform(0);
  const scanK = uniform(0); const scanPeriod = uniform(3);
  const grainK = uniform(0); const grainMid = uniform(0);
  const levels = uniform(31); const quantOn = uniform(0);
  const tintU = uniform(new THREE.Vector3(1, 1, 1));
  const satU = uniform(1);
  const shadowsU = uniform(new THREE.Vector3(1, 1, 1));
  const highlightsU = uniform(new THREE.Vector3(1, 1, 1));

  const edge = screenUV.sub(0.5);
  const r2 = dot(edge, edge);
  /** Arithmetic hash (no sin(), so no diagonal banding from GPU precision), -0.5..0.5. */
  const hash = (p: TSLNode): TSLNode => {
    const a = fract(vec3(p.x, p.y, p.x).mul(0.1031)).toVar();
    const b = a.add(dot(a, a.yzx.add(33.33))).toVar();
    return fract(b.x.add(b.y).mul(b.z)).sub(0.5);
  };
  const grainAt = hash(screenCoordinate.xy.floor().add(vec2(seed, seed.mul(1.7))));
  const bayer = fract(screenCoordinate.x.mul(0.5).add(screenCoordinate.y.mul(0.75))).sub(0.5);
  const quantize = (c: TSLNode, q: TSLNode): TSLNode => c.mul(q).add(bayer.mul(0.9)).add(0.5).floor().div(q);
  const glow = bloom(col, 0.3, 0.5, 1.2);

  const build = (withScare: boolean): TSLNode => {
    const s: TSLNode = withScare ? scareU : float(0);
    // Baseline soft sampling: a 4-tap kernel whose radius grows toward the frame edge, with a radial chroma split.
    const o = texel.mul(softBase.add(r2.mul(softEdge)).add(s.mul(EVENT_POST.blurPixels)));
    const chroma = edge.mul(r2).mul(chromaEdge.add(s.mul(EVENT_POST.chromaticAberration))).add(texel.mul(chromaPx.add(s.mul(EVENT_POST.chromaPixels))));
    const soft = (suv: TSLNode): TSLNode => col.sample(suv).mul(0.4)
      .add(col.sample(suv.add(vec2(o.x, o.y))).mul(0.15)).add(col.sample(suv.add(vec2(o.x.negate(), o.y))).mul(0.15))
      .add(col.sample(suv.add(vec2(o.x, o.y.negate()))).mul(0.15)).add(col.sample(suv.add(vec2(o.x.negate(), o.y.negate()))).mul(0.15));
    const sampled = vec3(soft(screenUV.add(chroma)).r, soft(screenUV).g, soft(screenUV.sub(chroma)).b);
    const out = renderOutput(vec4(sampled.add(glow.rgb.mul(tintU)), 1)) as unknown as TSLNode;
    // Baseline grade: luma mute, warm curve by luma, a lift in the shade; then the corridor's green-cyan.
    const luma = dot(out.rgb, vec3(0.299, 0.587, 0.114));
    const muted = mix(vec3(luma), out.rgb, mute);
    const warmCurve = muted.mul(mix(vec3(1.04, 0.98, 0.88), vec3(1.06, 1.0, 0.92), luma));
    const warm = mix(muted, warmCurve, warmK).add(lift.mul(float(1).sub(luma)));
    const corridor = mix(warm, warm.mul(1.06).add(vec3(0.0, 0.014, 0.011).mul(float(1).sub(luma))).mul(vec3(0.93, 1.0, 0.95)), corridorK);
    // Island colour balance (Phase C/D); neutral for login and reception.
    const balanced = mix(vec3(luma), corridor, satU).mul(mix(shadowsU, highlightsU, smoothstep(0.05, 0.85, luma)));
    const cold = withScare ? mix(balanced, vec3(luma).mul(vec3(0.78, 0.92, 1.04)).mul(luma.mul(0.5).add(0.6)), s.mul(EVENT_POST.coldMix)) : balanced;
    const vig = float(1).sub(smoothstep(0.25, 0.85, r2.mul(2.4)).mul(vignetteK.add(s.mul(EVENT_POST.vignette))));
    // Scanlines: a thin dark band once per period (baseline was a 2 px sine at 0.07).
    const band = smoothstep(0.55, 1.0, sin(screenCoordinate.y.mul(Math.PI * 2).div(scanPeriod)).mul(0.5).add(0.5));
    const scan = float(1).sub(band.mul(scanK.add(s.mul(EVENT_POST.scanlines))));
    // Grain: baseline dark-weighted, or midtone-weighted where blacks must stay clean (island night).
    const weight = mix(float(1).sub(luma.mul(0.55)), luma.mul(float(1).sub(luma)).mul(4), grainMid);
    const noisy = cold.mul(vig).mul(scan).add(grainAt.mul(grainK.add(s.mul(EVENT_POST.noise))).mul(weight));
    const stepped = mix(noisy, quantize(noisy, max(levels, float(2))), quantOn);
    const broken = withScare ? mix(stepped, quantize(stepped, float(EVENT_POST.quantizeLevels)), smoothstep(0.35, 0.9, s)) : stepped;
    return vec4(saturate(broken) as TSLNode, 1);
  };
  const worldOut = build(false);
  const eventOut = build(true);

  let layer: 'world' | 'event' = 'world';
  let sceneName: AnalogScene = 'login';
  let night = 0;
  pipeline.outputNode = worldOut;
  const applyLook = () => {
    const { analog: a, bloom: b, grade: g } = scenePostAt(sceneName, night);
    softBase.value = a.softBase; softEdge.value = a.softEdge;
    chromaEdge.value = a.chromaEdge; chromaPx.value = a.chromaPx;
    mute.value = a.mute; warmK.value = a.warm; lift.value.set(...a.shadowLift);
    corridorK.value = a.corridor; vignetteK.value = a.vignette;
    scanK.value = a.scanlines; scanPeriod.value = a.scanPeriod;
    grainK.value = a.grain; grainMid.value = a.grainMid;
    quantOn.value = a.quantize > 0 ? 1 : 0; levels.value = a.quantize > 0 ? a.quantize : 31;
    tintU.value.set(...a.bloomTint);
    satU.value = g.saturation; shadowsU.value.set(...g.shadows); highlightsU.value.set(...g.highlights);
    glow.strength.value = b.strength; glow.radius.value = b.radius; glow.threshold.value = b.threshold;
  };
  applyLook();
  let lastTick = -1;

  return {
    pipeline,
    scenePass,
    get layer() { return layer; },
    get scene() { return sceneName; },
    setLayer(next) {
      if (next === layer) return;
      layer = next;
      pipeline.outputNode = next === 'event' ? eventOut : worldOut;
      pipeline.needsUpdate = true;
      if (next === 'world') scareU.value = 0;
    },
    setScene(next) { if (next !== sceneName) { sceneName = next; applyLook(); } },
    setNightMix(k) { if (k !== night) { night = k; if (sceneName === 'island') applyLook(); } },
    setScare(k) { scareU.value = layer === 'event' ? Math.min(1, Math.max(0, k)) : 0; },
    tick(timeMs, freezeGrain = false) {
      const t = grainTick(timeMs);
      if (t !== lastTick && !freezeGrain) { lastTick = t; seed.value = (t % 97) * 13.1; }
      if (texel.value.x > 0.0014 || t % 30 === 0) syncSize();
    },
    syncSize,
    render() { pipeline.render(); },
  };
}
