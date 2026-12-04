import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three/webgpu';
import { DAY_RIG, NIGHT_RIG, createSceneLighting } from '../src/lighting.ts';
import type { NightMeta, SceneMeta } from '../src/types.ts';
import { profileStartup } from "../src/startup-profile.ts";

const day: SceneMeta = JSON.parse(readFileSync(new URL('../public/scene-meta.json', import.meta.url), 'utf8'));
const night: NightMeta = JSON.parse(readFileSync(new URL('../public/night-meta.json', import.meta.url), 'utf8'));
const metaColor = (value: [number, number, number]) => new THREE.Color().setRGB(...value, THREE.SRGBColorSpace);
const lights = (group: THREE.Group) => {
  const result: THREE.Light[] = [];
  group.traverse((object) => { if ((object as THREE.Light).isLight) result.push(object as THREE.Light); });
  return result;
};

test('Day and Night reuse the same seven lights and single shadow map', () => {
  const lighting = createSceneLighting(day.lights, night.lights);
  const before = lights(lighting.group);
  assert.equal(before.length, 7);
  assert.equal(before.filter((light) => light.castShadow).length, 1);
  for (let i = 0; i < 5; i++) {
    lighting.setMode('night');
    lighting.setMode('day');
    assert.deepEqual(lights(lighting.group), before);
    assert.ok(before.every((light) => light.visible));
  }
});

test('Day lighting matches the existing intensities, direction, colors and attenuation', () => {
  const lighting = createSceneLighting(day.lights, night.lights);
  const all = lights(lighting.group);
  const keyMeta = day.lights.find((light) => light.name === 'LGT_Sun')!;
  assert.equal(lighting.key.intensity, 2.85);
  assert.ok(lighting.key.color.equals(metaColor(keyMeta.color)));
  assert.ok(lighting.key.position.equals(new THREE.Vector3(...keyMeta.direction).normalize().multiplyScalar(-65)));
  const fill = all.find((light) => light.name === 'SD_Fill')!;
  assert.equal(fill.intensity, 0.35);
  for (const name of ['LGT_Screen_CRT', 'LGT_Screen_TV']) {
    const light = all.find((light) => light.name === name) as THREE.PointLight;
    assert.equal(light.intensity, 6.2);
    assert.equal(light.distance, 7.5);
    assert.equal(light.decay, 1.8);
  }
  for (const name of ['LGT_Win_R3L', 'LGT_Win_R5R']) assert.equal(all.find((light) => light.name === name)!.intensity, 42);
});

test('Night reuses sun as moon, preserves colors, screen states and restored Day', () => {
  const lighting = createSceneLighting(day.lights, night.lights);
  const initialKeyPosition = lighting.key.position.clone();
  const all = lights(lighting.group);
  lighting.setMode('night');
  const moon = night.lights.find((light) => light.name === 'LGT_N_Moon_Key')!;
  assert.equal(lighting.key.intensity, 1.05);
  assert.ok(lighting.key.color.equals(metaColor(moon.color)));
  assert.ok(lighting.key.position.equals(new THREE.Vector3(...moon.direction).normalize().multiplyScalar(-65)));
  assert.equal(all.find((light) => light.name === 'SD_Fill')!.intensity, NIGHT_RIG.fill);
  for (const name of ['LGT_Win_R3L', 'LGT_Win_R5R']) assert.equal(all.find((light) => light.name === name)!.intensity, NIGHT_RIG.window);
  const crt = all.find((light) => light.name === 'LGT_Screen_CRT') as THREE.PointLight;
  const tv = all.find((light) => light.name === 'LGT_Screen_TV') as THREE.PointLight;
  assert.equal(crt.intensity, 5);
  assert.equal(tv.intensity, 4.5);
  assert.equal(crt.distance, 8.5);
  lighting.setScreenStates(1, 1);
  assert.equal(crt.intensity, 9);
  assert.equal(tv.intensity, 10);
  lighting.setScreenStates(0, 0);
  assert.equal(crt.intensity, 0);
  assert.equal(tv.intensity, 0);
  lighting.setMode('day');
  assert.equal(crt.intensity, 6.2);
  assert.equal(tv.intensity, 6.2);
  for (const name of ['LGT_Win_R3L', 'LGT_Win_R5R']) assert.equal(all.find((light) => light.name === name)!.intensity, DAY_RIG.window);
  assert.ok(lighting.key.position.equals(initialKeyPosition));
  lighting.setMode('night');
  assert.equal(crt.intensity, 0);
  assert.equal(tv.intensity, 0);
});

test('Startup never precompiles an unused non-MRT canvas variant', () => {
  const main = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(main, /await\s+renderer\.compileAsync\s*\(/);
  assert.match(main, /loadingEl\.hidden = true/);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /#loading\[hidden\]\s*\{\s*display: none/);
});

test('Startup diagnostics count API work and restore every hook', () => {
  const device = {
    createShaderModule: (_descriptor: { code: string }) => ({}),
    createRenderPipeline: (_descriptor: unknown) => ({}),
    createRenderPipelineAsync: async (_descriptor: unknown) => ({}),
  };
  const original = { ...device };
  const originalBuild = (THREE.NodeBuilder.prototype as unknown as { build: unknown }).build;
  const profile = profileStartup({ backend: { device } } as unknown as THREE.WebGPURenderer);
  profile.next('first-frame');
  device.createShaderModule({ code: 'test shader' });
  device.createRenderPipeline({});
  profile.finish();
  assert.equal(device.createShaderModule, original.createShaderModule);
  assert.equal(device.createRenderPipeline, original.createRenderPipeline);
  assert.equal(device.createRenderPipelineAsync, original.createRenderPipelineAsync);
  assert.equal((THREE.NodeBuilder.prototype as unknown as { build: unknown }).build, originalBuild);
  const mark = performance.getEntriesByName('silicon-startup').at(-1) as PerformanceMark;
  assert.equal(mark.detail['first-frame'].pipelines, 1);
  assert.equal(mark.detail['first-frame'].shaderBytes, 11);
});

