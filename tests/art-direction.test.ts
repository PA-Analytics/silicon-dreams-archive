import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three/webgpu';
import { buildIslandCollider, ISLAND_POIS } from '../src/explore.ts';
import { NIGHT_DRESSING, NIGHT_EARTH, NIGHT_SKY_UPPER, VERA_HALO } from '../src/gardenos/art-direction.ts';
import { BRAND_COLOR } from '../src/gardenos/brand-tokens.ts';
import { CUE_LABEL, IDLE_CUE, arrowTipY, createHologram, idleHint } from '../src/gardenos/hologram.ts';
import { BODY, IslandPhysics } from '../src/gardenos/island-physics.ts';
import { reproportionDesk } from '../src/gardenos/island-layout.ts';
import { ISLAND_ARRIVAL, deskPoint } from '../src/gardenos/island-view.ts';
import { DAY_RIG, NIGHT_RIG, createSceneLighting } from '../src/lighting.ts';
import { createNightBackdrop, createTelephonePole } from '../src/shaders/sky.ts';
import type { NightMeta, SceneMeta } from '../src/types.ts';
import { loadGlb, loadIslandGltf } from './helpers/island-glb.ts';

const src = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const day: SceneMeta = JSON.parse(src('../public/scene-meta.json'));
const night: NightMeta = JSON.parse(src('../public/night-meta.json'));

test('login cue: baseline arrows and pi restored (checkpoint-0), after the 2.5 s room beat, label restyled', () => {
  const holo = src('../src/gardenos/hologram.ts');
  assert.match(holo, /tr\('Click the PC', 'Haz clic en el PC', lang\)/, 'label still localized');
  assert.match(holo, /Impact, Haettenschweiler/, 'original Impact caps restored (release baseline)');
  assert.ok(CUE_LABEL.maxSize === 200 && CUE_LABEL.maxWidth === 940, 'original 200 px / 940 px label');
  assert.equal(CUE_LABEL.core, '#ff9a2e');
  assert.equal(CUE_LABEL.halo, '#ff7a1a');
  // Baseline motion and sound values.
  assert.equal(IDLE_CUE.cycleMs, 1150);
  assert.equal(IDLE_CUE.staggerMs, 85);
  assert.equal(IDLE_CUE.tipRest, 0.07);
  assert.equal(IDLE_CUE.tipTravel, 0.04);
  assert.deepEqual([...IDLE_CUE.arrowAlpha], [1, 0.34, 0.16]);
  assert.deepEqual({ ...IDLE_CUE.beep }, { type: 'square', startHz: 1480, endHz: 1180, stepS: 0.05, gain: 0.11, lengthS: 0.12 });
  assert.match(src('../src/gardenos/main.ts'), /o\.type = bp\.type; o\.frequency\.setValueAtTime\(bp\.startHz, t0\); o\.frequency\.setValueAtTime\(bp\.endHz, t0 \+ bp\.stepS\);/);
  assert.ok(Math.abs(arrowTipY(IDLE_CUE.cycleMs / 2, 0, false) - 0.07) < 1e-9, 'lead tip is lowest at phase 0.5');
  assert.ok(Math.abs(arrowTipY(0, 0, false) - 0.11) < 1e-9, 'and highest at phase 0');

  const cue = createHologram(new THREE.Vector3(), false);
  const beeps: number[] = []; let t = 0;
  const run = (ms: number, show = true) => { for (let i = 0; i < ms / 16; i++) { t += 16; if (cue.update(t, 0.016, show)) beeps.push(t); } };
  run(IDLE_CUE.delayMs - 200);
  assert.equal(cue.group.visible, false, 'hidden during the delay');
  assert.equal(beeps.length, 0, 'silent during the delay');
  run(200 + IDLE_CUE.cycleMs * 4);
  assert.equal(cue.cueShown, true);
  assert.ok(beeps.length >= 3 && beeps.length <= 5, `one pi per cycle (${beeps.length})`);
  for (const at of beeps) {
    const phase = ((at / IDLE_CUE.cycleMs) % 1 + 1) % 1;
    assert.ok(Math.abs(phase - 0.5) <= 16 / IDLE_CUE.cycleMs + 1e-9, `pi at the lowest point (phase ${phase.toFixed(3)})`);
  }
  run(1000, false);
  assert.equal(cue.cueShown, false, 'leaving idle resets the cue');

  const still = createHologram(new THREE.Vector3(), true);
  let quiet = 0; t = 0;
  for (let i = 0; i < 1000; i++) { t += 16; if (still.update(t, 0.016, true)) quiet++; }
  assert.equal(quiet, 0, 'reduced motion: no beeps');
  assert.equal(still.group.visible, true, 'but the cue still shows');
});
test('login cue: the PC is as easy to click as before, and the hint is text for keyboard and screen readers', () => {
  const cue = createHologram(new THREE.Vector3(), false);
  const pick = cue.hitTargets[0] as THREE.Mesh;
  const size = new THREE.Box3().setFromObject(pick).getSize(new THREE.Vector3());
  assert.ok(Math.abs(size.x - 0.66) < 1e-6 && Math.abs(size.y - 0.165) < 1e-6, 'same pick plane as the baseline label');
  const ray = new THREE.Raycaster(new THREE.Vector3(0, 0.3, 2), new THREE.Vector3(0, 0, -1));
  cue.group.updateMatrixWorld(true);
  assert.ok(ray.intersectObjects(cue.hitTargets, false).length > 0, 'the label plane takes the click');
  assert.match(idleHint('en'), /^Enter · /);
  assert.match(idleHint('es'), /^Enter · /);
  const main = src('../src/gardenos/main.ts');
  assert.match(main, /phase === 'idle' && holo\.cueShown[^\n]*setPrompt\(idleHint\(getLang\(\)\)\)/);
  assert.match(main, /if \(\(e\.key === 'Enter' \|\| e\.key === ' '\) && e\.target === document\.body\) \{ e\.preventDefault\(\); zoomIn\(\); \}/, 'Enter still uses the PC');
  assert.match(src('../gardenos.html'), /<div id="prompt" role="status" hidden><\/div>/);
});

test('night dressing: cobwebs hidden, watchers dimmer but kept for the archive verdict, no crucifix on the horizon', () => {
  assert.equal(NIGHT_DRESSING.cobwebs, false);
  assert.ok(NIGHT_DRESSING.windowEyeGain < 0.65 && NIGHT_DRESSING.windowEyeGain > 0);
  assert.ok(NIGHT_DRESSING.foliageEyeGain < 0.36 && NIGHT_DRESSING.foliageEyeGain > 0);
  const island = src('../src/gardenos/island.ts');
  assert.match(island, /upgradeNightExtras\(nightExtras, controls, NIGHT_DRESSING\)/);
  assert.match(island, /for \(const eye of nightEyes\) eye\.visible = !calm;/, 'the calm verdict still puts the eyes out');
  assert.match(src('../src/shaders/materials.ts'), /mesh\.visible = showCobwebs;/);

  const pole = createTelephonePole(new THREE.MeshBasicMaterial(), new THREE.BoxGeometry(1, 1, 1));
  const arms = pole.children.filter((m) => m.scale.x > 1 && m.scale.y < 0.5);
  assert.equal(arms.length, 2, 'two crossarms');
  assert.notEqual(arms[0].scale.x, arms[1].scale.x, 'of different length');
  const top = 11;
  for (const a of arms) assert.ok(top - a.position.y < 3, 'both near the top, like a telephone pole');
  const backdrop = createNightBackdrop();
  assert.ok(backdrop.getObjectByName('SD_Night_TelephonePole'));
});

test('night colour: no maroon doorway, path or window cast', () => {
  const [r, g, b] = VERA_HALO.color;
  assert.ok(g / r >= 0.58 && b / r >= 0.2, "Vera's halo is amber, not red-orange (was 1, 0.5, 0.13)");
  assert.ok(VERA_HALO.gain < 0.85 && VERA_HALO.width * VERA_HALO.height < 0.94 * 0.96 * 0.7, 'smaller and dimmer');
  assert.match(src('../src/gardenos/island.ts'), /vec3\(\.\.\.VERA_HALO\.color\)/);

  const lighting = createSceneLighting(day.lights, night.lights);
  const windows = () => { const r: THREE.PointLight[] = []; lighting.group.traverse((o) => { if (/^LGT_Win_/.test(o.name)) r.push(o as THREE.PointLight); }); return r; };
  const dayColors = windows().map((w) => w.color.clone());
  lighting.setMode('night');
  for (const w of windows()) assert.ok(w.color.g / w.color.r > 0.45, `night window green/red ${(w.color.g / w.color.r).toFixed(2)} (file 0.33)`);
  lighting.setMode('day');
  windows().forEach((w, i) => assert.ok(w.color.equals(dayColors[i]), 'day window colour restored'));
  assert.ok(NIGHT_RIG.window > DAY_RIG.window);

  assert.ok(NIGHT_EARTH.desaturate > 0.4 && NIGHT_EARTH.desaturate < 0.9, 'earth keeps some of its colour');
  // Amber windows (red) plus moon (blue) sum to magenta, so moonlit earth leans to green to land near neutral.
  const [tr_, tg, tb] = NIGHT_EARTH.tint;
  assert.ok(tg > tr_ && tg > tb, 'tint counters magenta');
  assert.ok(Math.abs((tr_ + tg + tb) / 3 - 1) < 0.05, 'without changing brightness');
  assert.match(src('../src/shaders/materials.ts'), /col = mix\(col, moonEarth, bare\.mul\(nightMix\)\);/, 'only bare earth, only at night');
});

test('night sky: upper gradient lifted, cool, still darker than the horizon band', () => {
  for (const [old, now] of [[[0.0008, 0.001, 0.0035], NIGHT_SKY_UPPER.mid], [[0.0002, 0.0003, 0.001], NIGHT_SKY_UPPER.zenith]] as const) {
    assert.ok(now[2] > old[2] * 2, 'brighter than the old near-black');
    assert.ok(now[2] > now[1] && now[1] > now[0], 'blue, not violet');
  }
  const horizonBand = [0.016, 0.026, 0.042];
  assert.ok(NIGHT_SKY_UPPER.mid[2] < horizonBand[2]);
});

test('island composition: every landmark is a clear walk from arrival; TV and Vera sit at natural viewing angles', async () => {
  const scene = (await loadIslandGltf()).scene.clone(true);
  scene.updateMatrixWorld(true);
  reproportionDesk(scene);
  scene.updateMatrixWorld(true);
  const collider = buildIslandCollider(scene);
  const pois = ISLAND_POIS.map((p) => (p.id === 'crt' ? { ...p, position: deskPoint(p.position) } : p));
  for (const p of pois) {
    for (let i = 0; i <= 80; i++) {
      const x = ISLAND_ARRIVAL.x + (p.position[0] - ISLAND_ARRIVAL.x) * (i / 80);
      const z = ISLAND_ARRIVAL.z + (p.position[2] - ISLAND_ARRIVAL.z) * (i / 80);
      assert.ok(collider.isWalkable(x, z), `arrival -> ${p.id} blocked at (${x.toFixed(2)}, ${z.toFixed(2)})`);
    }
  }
  const physics = new IslandPhysics(scene);
  const tv = new THREE.Box3();
  scene.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && !Array.isArray(m.material) && m.material.name === 'SD_Screen_TV') tv.expandByObject(m); });
  const tvC = tv.getCenter(new THREE.Vector3());
  const eye = physics.groundBelow(5.51, 3.25, 4)! + BODY.eye;
  const down = (Math.atan2(tvC.y - eye, Math.hypot(tvC.x - 5.51, tvC.z - 3.25)) * 180) / Math.PI;
  // 10..20 degrees below the eye line is the usual comfortable range for a screen watched standing.
  assert.ok(down < -10 && down > -20, `TV glass ${down.toFixed(1)} deg from 3.2 m`);
});
