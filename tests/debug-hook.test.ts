import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { isDebugQuery } from '../src/gardenos/debug-gate.ts';
import {
  createFrameGate, DEBUG_POSE_NAMES, installDebugHook, lookAngles, resolvePose,
  type DebugHost, type PoseContext, type SdDebugApi,
} from '../src/gardenos/debug-hook.ts';

const ctx: PoseContext = { groundAt: () => 0, eye: 2.5, spawn: { x: 0, z: 6.6, yaw: 0, pitch: 0.2 } };

test('the debug gate opens only for a debug query key', () => {
  assert.equal(isDebugQuery('?debug'), true);
  assert.equal(isDebugQuery('?preset=trazo&debug'), true);
  assert.equal(isDebugQuery('?debug=1'), true);
  assert.equal(isDebugQuery(''), false);
  assert.equal(isDebugQuery('?preset=trazo'), false);
  assert.equal(isDebugQuery('?debugger=1'), false);
  assert.equal(isDebugQuery('?Debug'), false);
});

test('main.ts installs window.__sd only behind the debug gate, through a dynamic import', () => {
  const src = readFileSync(new URL('../src/gardenos/main.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /import\s*\{[^}]*\binstallDebugHook\b[^}]*\}\s*from/, 'no static value import of the hook');
  const gate = src.indexOf('if (isDebugQuery(location.search))');
  const load = src.indexOf("import('./debug-hook.ts')");
  assert.ok(gate > 0 && load > gate, 'the hook module is loaded inside the isDebugQuery branch');
  assert.doesNotMatch(src, /window\.__sd\s*=/, 'main.ts never assigns __sd itself');
});

test('the frame gate waits two frames after creation and after every change', () => {
  const gate = createFrameGate();
  assert.equal(gate.ready(), false);
  gate.frame(); assert.equal(gate.ready(), false);
  gate.frame(); assert.equal(gate.ready(), true);
  gate.touch(); assert.equal(gate.ready(), false);
  gate.frame(); gate.frame(); assert.equal(gate.ready(), true);
});

test('lookAngles follows main.ts conventions (yaw 0 looks down -Z)', () => {
  const a = lookAngles([0, 0, 0], [0, 0, -5]);
  assert.ok(Math.abs(a.yaw) < 1e-9 && Math.abs(a.pitch) < 1e-9);
  const b = lookAngles([0, 0, 0], [-1, 1, 0]);
  assert.ok(Math.abs(b.yaw - Math.PI / 2) < 1e-9 && Math.abs(b.pitch - Math.PI / 4) < 1e-9);
});

test('every named pose resolves; desk poses fit both hologram side panels in a 16:9 frame', () => {
  for (const name of DEBUG_POSE_NAMES) assert.ok(resolvePose(name, ctx), name);
  assert.equal(resolvePose('nowhere' as never, ctx), null);

  // Desk rig from hologram-desk.ts: CRT glass ~1.36 m, side panels 1.24 m wide, centred ±1.60 m, yawed 22°.
  const crt = [-7.93957, 2.67482, 1.19039] as const; const yaw = Math.atan2(0.325568, 0.945519);
  const right = [Math.cos(yaw), -Math.sin(yaw)] as const;
  const halfSpan = 1.36 / 2 + 0.34 + 1.24 * Math.cos((22 * Math.PI) / 180);
  const halfHfov = Math.atan(Math.tan((23 * Math.PI) / 180) * (16 / 9));
  for (const name of ['desk', 'desk-wide'] as const) {
    const p = resolvePose(name, ctx)!;
    assert.equal(p.y, 2.5, `${name} stands at eye height`);
    for (const side of [-1, 1]) {
      const ex = crt[0] + right[0] * halfSpan * side; const ez = crt[2] + right[1] * halfSpan * side;
      const toEdge = Math.atan2(-(ex - p.x), -(ez - p.z));
      const off = Math.abs(Math.atan2(Math.sin(toEdge - p.yaw), Math.cos(toEdge - p.yaw)));
      assert.ok(off < halfHfov * 0.95, `${name}: panel edge ${side} at ${off.toFixed(3)} rad inside ${halfHfov.toFixed(3)}`);
    }
  }
  assert.deepEqual(resolvePose('island-wide', ctx), { x: 0, y: 2.5, z: 6.6, yaw: 0, pitch: 0.2 });
});

test('explicit coordinates are validated', () => {
  assert.deepEqual(resolvePose({ x: 1, z: 2, yaw: 0.5, pitch: 0 }, ctx), { x: 1, y: 2.5, z: 2, yaw: 0.5, pitch: 0, fov: undefined });
  assert.equal(resolvePose({ x: NaN, z: 2, yaw: 0, pitch: 0 }, ctx), null);
  assert.equal(resolvePose({ x: 0, z: 0, yaw: 0, pitch: 0, fov: 500 }, ctx), null);
  const t = resolvePose({ position: [0, null, 5], target: [0, 2.5, 0] }, ctx)!;
  assert.ok(Math.abs(t.yaw) < 1e-9 && Math.abs(t.pitch) < 1e-9);
  assert.equal(resolvePose({ position: [0, 1, 5], target: [0, Infinity, 0] }, ctx), null);
});

test('controls enter the island first, validate input and mark frames stale only on success', async () => {
  const calls: string[] = [];
  let entered = false;
  const host: DebugHost = {
    phase: () => (entered ? 'island' : 'idle'),
    settled: () => true,
    enterIsland: async () => { calls.push('enter'); entered = true; return true; },
    poseContext: () => (entered ? ctx : null),
    readCamera: () => null,
    holdCamera: (pose) => { calls.push(pose ? `cam:${pose.x.toFixed(2)}` : 'cam:null'); return true; },
    setNightMix: (mix) => { calls.push(`mix:${mix}`); return true; },
    setHologram: (state) => { calls.push(`holo:${state}`); return true; },
    setTv: (state) => { calls.push(`tv:${state}`); return true; },
  };
  const globals = globalThis as unknown as { window?: { __sd?: SdDebugApi } };
  globals.window = {};
  try {
    const frame = installDebugHook(host);
    const api = globals.window.__sd!;
    assert.equal(api.ready(), false);
    frame(); frame();
    assert.equal(api.ready(), true);

    assert.equal(await api.holo('bogus' as never), false);
    assert.equal(await api.tv('on' as never), false);
    assert.equal(await api.dayNight(NaN), false);
    assert.equal(await api.setCam('nowhere' as never), false);
    assert.deepEqual(calls, [], 'invalid input never reaches the host');
    assert.equal(api.ready(), true);

    assert.equal(await api.setCam('desk'), true);
    assert.equal(calls[0], 'enter');
    assert.match(calls[1], /^cam:-6\.7/);
    assert.equal(api.ready(), false);
    assert.equal(await api.dayNight(2), true);
    assert.equal(await api.holo('diverted'), true);
    assert.equal(await api.tv('discovered'), true);
    assert.equal(await api.setCam(null), true);
    assert.deepEqual(calls.filter((c) => !c.startsWith('enter')).slice(1), ['mix:1', 'holo:diverted', 'tv:discovered', 'cam:null']);
    frame(); frame();
    assert.equal(api.ready(), true);
    assert.equal(await api.whenReady(100), true);
  } finally {
    delete globals.window;
  }
});
