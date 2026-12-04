import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three/webgpu';
import { ANALOG, BASELINE_ANALOG, DIEGETIC_POST, EVENT_POST, WORLD_POST, grainTick, scenePostAt, worldPostAt } from '../src/gardenos/post-profile.ts';
import { DIVERSION_BEAM } from '../src/gardenos/hologram-desk.ts';
import { DAY_RIG, NIGHT_RIG, createSceneLighting } from '../src/lighting.ts';
import { grainFrameAt } from '../src/pipeline.ts';
import type { NightMeta, SceneMeta } from '../src/types.ts';

const src = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const day: SceneMeta = JSON.parse(src('../public/scene-meta.json'));
const night: NightMeta = JSON.parse(src('../public/night-meta.json'));

test('analog layer: every baseline term is back, tuned per scene; login and reception closest to baseline', () => {
  const B = BASELINE_ANALOG;
  for (const name of ['login', 'reception'] as const) {
    const a = ANALOG[name];
    assert.ok(a.softBase >= B.softBase * 0.9 && a.softEdge >= B.softEdge * 0.9, `${name} soft sampling near baseline`);
    assert.ok(a.chromaEdge >= B.chromaEdge * 0.9 && a.chromaPx >= B.chromaPx * 0.8, `${name} chroma near baseline`);
    assert.ok(a.warm === 1 && a.mute <= 0.85, `${name} baseline warm, luma-muted grade`);
    assert.ok(a.scanlines > 0.05 && a.scanlines < B.scanlines, `${name} scanlines visible but finer than 0.07`);
    assert.ok(a.grain >= 0.06 && a.grain < B.grain, `${name} grain`);
    assert.ok(a.quantize > B.quantize && a.quantize <= 48, `${name} light quantization (more levels than 31)`);
    assert.deepEqual(a.bloom, B.bloom);
    assert.deepEqual([...a.bloomTint], [...B.bloomTint]);
  }
  assert.equal(ANALOG.reception.corridor, 1, 'corridor grade in the reception');
  assert.equal(ANALOG.login.corridor, 0);
  assert.ok(ANALOG.reception.vignette > ANALOG.login.vignette && ANALOG.reception.vignette <= B.vignette + B.receptionVignette);
  // Island: analog skin, readability first.
  for (const name of ['islandDay', 'islandNight'] as const) {
    const a = ANALOG[name];
    assert.equal(a.quantize, 0, `${name}: no quantization`);
    assert.ok(a.grain > 0 && a.grain <= 0.04, `${name}: grain present, lower`);
    assert.ok(a.scanlines > 0 && a.scanlines <= 0.03, `${name}: faint scanlines`);
    assert.ok(a.vignette > 0 && a.vignette <= 0.35, `${name}: soft vignette`);
    assert.ok(a.softBase <= 0.15, `${name}: centre stays sharp`);
  }
  assert.ok(ANALOG.islandDay.warm > 0 && ANALOG.islandDay.warm < 1, 'day: warm grade at lower intensity');
});

test('island night keeps the blue, de-magenta night: cool lift, midtone grain, cool grade', () => {
  const [r, g, b] = ANALOG.islandNight.shadowLift;
  assert.ok(b >= g && g >= r, 'shadow lift leans blue, never warm/magenta');
  assert.equal(ANALOG.islandNight.grainMid, 1, 'grain kept out of the blacks');
  assert.ok(ANALOG.islandNight.warm <= 0.2);
  const n = scenePostAt('island', 1);
  const [sr, sg, sb] = n.grade.shadows;
  assert.ok(sb >= sg && sg >= sr);
  assert.deepEqual(n.grade.highlights, [1, 1, 1], 'warm practicals keep their own colour');
  const d = scenePostAt('island', 0);
  assert.notDeepEqual(d.analog, n.analog);
  assert.deepEqual(scenePostAt('island', -3), d, 'mix clamped');
  assert.deepEqual(scenePostAt('island', 9), n);
  assert.equal(scenePostAt('login').grade.saturation, 1, 'login/reception: the analog grade carries the look');
  assert.deepEqual(worldPostAt(0).grade.shadows, [...WORLD_POST.grade.day.shadows]);
});
test('grain holds at 15 Hz at any render rate, on the same clock as pipeline.ts', () => {
  for (const fps of [15, 30, 60, 120, 144]) {
    const ticks = new Set(Array.from({ length: fps }, (_, frame) => grainTick(frame * 1000 / fps)));
    assert.equal(ticks.size, 15, `cadence at ${fps} fps`);
  }
  for (const t of [0, 16, 65, 67, 1000, 123456.7]) assert.equal(grainTick(t), grainFrameAt(t));
});

test('event layer: every corruption term is a positive amount that the scare scales from zero', () => {
  for (const [name, value] of Object.entries(EVENT_POST)) assert.ok(value > 0, `${name} is set`);
  const stack = src('../src/gardenos/post-stack.ts');
  // The scare uniform is the only thing driving the event terms.
  for (const key of ['chromaticAberration', 'chromaPixels', 'blurPixels', 'scanlines', 'vignette', 'noise', 'coldMix']) {
    assert.match(stack, new RegExp(`s\\.mul\\(EVENT_POST\\.${key}\\)`), `${key} is multiplied by the scare`);
  }
  assert.match(stack, /mix\(stepped, quantize\(stepped, float\(EVENT_POST\.quantizeLevels\)\), smoothstep\(0\.35, 0\.9, s\)\)/, 'quantization fades in with the scare');
  assert.match(stack, /const s: TSLNode = withScare \? scareU : float\(0\);/, 'the world graph has no scare input at all');
  assert.match(stack, /setScare\(k\) \{ scareU\.value = layer === 'event'/, 'scare is ignored outside the event layer');
});

test('architecture: main.ts builds no post graph of its own and arms the event layer only in the reception', () => {
  const main = src('../src/gardenos/main.ts');
  assert.match(main, /createPostStack\(renderer, scene, camera\)/);
  assert.doesNotMatch(main, /\bbloom\(|BloomNode|renderOutput\(|new THREE\.RenderPipeline/, 'no inline post graph');
  const armed = main.match(/post\.setLayer\('event'\)/g) ?? [];
  assert.equal(armed.length, 1, 'one call site arms the event layer');
  assert.match(main, /scenePass\.scene = rec\.scene;[^\n]*post\.setLayer\('event'\)/, 'and it is the reception');
  assert.match(main, /scenePass\.scene = island\.scene; post\.setLayer\('world'\); post\.setScene\('island'\);/, 'the island always renders the world layer');
  assert.match(main, /scenePass\.scene = scene; post\.setLayer\('world'\); post\.setScene\('login'\);/, 'the login room uses its own analog profile');
  assert.match(main, /scenePass\.scene = rec\.scene; post\.setScene\('reception'\); post\.setLayer\('event'\);/);
});

test('diegetic layer: scanlines stay on the CRT and TV screen materials', () => {
  const island = src('../src/gardenos/island.ts');
  assert.match(island, new RegExp(`makeProjectScreenMaterial\\(screenRig\\.crtTexture,[^\\n]*${DIEGETIC_POST.crtScanlines}\\)`));
  assert.match(island, new RegExp(`makeProjectScreenMaterial\\(screenRig\\.tvTexture,[^\\n]*${DIEGETIC_POST.tvScanlines}\\)`));
  assert.doesNotMatch(src('../src/gardenos/post-stack.ts'), /DIEGETIC_POST/, 'the frame never applies the screen effects');
});

test('night rig: same seven lights, darker cooler bounce, stronger rim and warmer practicals', () => {
  const lighting = createSceneLighting(day.lights, night.lights);
  const list = () => { const r: THREE.Light[] = []; lighting.group.traverse((o) => { if ((o as THREE.Light).isLight) r.push(o as THREE.Light); }); return r; };
  const before = list();
  lighting.setMode('night');
  assert.deepEqual(list(), before, 'no light added or removed');
  assert.equal(before.length, 7);
  const bounce = before.find((l) => l.name === 'SD_Underside_Bounce') as THREE.HemisphereLight;
  const ground = new THREE.Color(NIGHT_RIG.bounceGround);
  const sky = new THREE.Color(NIGHT_RIG.bounceSky);
  assert.ok(bounce.groundColor.equals(ground) && bounce.color.equals(sky));
  for (const c of [ground, sky]) assert.ok(c.b >= c.g && c.g >= c.r, 'night bounce is cool, not magenta');
  // The old ground colour 0x3b5896 lifted every shadow to the same navy.
  assert.ok(ground.getHSL({ h: 0, s: 0, l: 0 }).l < new THREE.Color(0x3b5896).getHSL({ h: 0, s: 0, l: 0 }).l / 2);
  assert.ok(NIGHT_RIG.bounce < DAY_RIG.bounce);
  assert.ok(NIGHT_RIG.fill > 0.44, 'moon rim raised for silhouettes');
  assert.ok(NIGHT_RIG.window > DAY_RIG.window, 'windows pool warmer light at night');
  assert.equal(NIGHT_RIG.key, 1.05, 'moon key itself unchanged: night is not uniformly brightened');
});

test('diversion beam: thinner, lower and with an HDR peak under 2 (was ~4.3)', () => {
  const peak = 1.2 * (DIVERSION_BEAM.base + DIVERSION_BEAM.comet + DIVERSION_BEAM.lead) * DIVERSION_BEAM.gain;
  assert.ok(peak < 2, `peak ${peak.toFixed(2)}`);
  assert.ok(peak > WORLD_POST.bloom.night.threshold, 'still reads as light at night');
  assert.ok(DIVERSION_BEAM.radius < 0.028);
  assert.ok(DIVERSION_BEAM.archLift < 1.25 && DIVERSION_BEAM.archForward < 2.3);
  const desk = src('../src/gardenos/hologram-desk.ts');
  assert.match(desk, /beamK = approach\(beamK, beamAllowed \? 1 : 0/, 'still turns off after the TV is activated');
});
