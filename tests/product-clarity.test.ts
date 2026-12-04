// Milestone 08 — Product clarity patch. Regression coverage for the owner's second playtest.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { createPresetDossier, type ProjectDossier } from '../src/gardenos/ingest.ts';
import { createStoryEngine } from '../src/gardenos/story.ts';
import { importRelation, nodeForPath, repoMapMetrics } from '../src/gardenos/repo-map.ts';
import { buildRepoGraph } from '../src/gardenos/repo-graph.ts';
import { markerPlacement } from '../src/gardenos/objective-marker.ts';
import { ENCOUNTER, VERA_ACT, buildVeraRig, veraActing } from '../src/gardenos/reception.ts';
import { finaleRecord } from '../src/gardenos/finale.ts';
import { holoLayout } from '../src/gardenos/holo-layout.ts';
import { MAP_H, MAP_W } from '../src/gardenos/crt-canvas.ts';

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

// ---- 1. Island onboarding ----
test('onboarding: the marker points PC -> TV -> tunnel, and disappears once the record is filed', () => {
  const s = createStoryEngine(createPresetDossier('boundary', 'Eva'), 'demo');
  assert.equal(s.getObjectiveTarget(), null, 'no island marker in Reception');
  s.setNight(false); // arrival on the island (main.ts does this in enterIsland)
  assert.deepEqual(s.getObjectiveTarget(), { id: 'crt', label: 'Inspect your repository' });
  assert.match(s.getObjective(), /Inspect your repository/);
  s.triggerDeskApproach();
  assert.equal(s.getObjectiveTarget(), null, 'reading at the desk: the loupe is the focus, no marker');
  s.triggerDiversion();
  assert.equal(s.getObjectiveTarget()?.id, 'tv');
  s.interactIslandPoi('tv');
  assert.equal(s.getObjectiveTarget()?.id, 'door');
  s.chooseVerdict('archive');
  assert.equal(s.getObjectiveTarget(), null, 'completed markers are removed');
});

test('onboarding: on screen the marker hangs over its target; off screen or behind it rides the edge towards it', () => {
  const on = markerPlacement({ x: 0, y: 0, z: -10 }, { x: 0, y: 0.2 }, 1600, 1000);
  assert.equal(on.edge, false); assert.equal(on.angle, 90);
  assert.ok(Math.abs(on.x - 800) < 1 && Math.abs(on.y - 400) < 1);
  const right = markerPlacement({ x: 30, y: 0, z: -5 }, { x: 4, y: 0 }, 1600, 1000);
  assert.equal(right.edge, true); assert.ok(right.x > 1500 && Math.abs(right.angle) < 1, 'pinned right, arrow points right');
  const behindLeft = markerPlacement({ x: -3, y: 0.5, z: 6 }, { x: 0.3, y: 0 }, 1600, 1000);
  assert.equal(behindLeft.edge, true); assert.ok(behindLeft.x < 100, 'behind and to the left: turn left');
  for (const p of [right, behindLeft]) assert.ok(p.x >= 0 && p.x <= 1600 && p.y >= 0 && p.y <= 1000, 'always on screen');
  const main = src('../src/gardenos/main.ts');
  assert.match(main, /activePoi\?\.id === target\.id/, 'the marker steps aside when the E cue for the same thing shows');
});

// ---- 2. Repository map: real metrics ----
test('repo map: snapshot metrics are counted from the graph, inventory kept apart from the mapped subset', () => {
  const d = createPresetDossier('boundary', 'Eva');
  const m = repoMapMetrics(d, 'src/main.py');
  const ids = new Set(d.graph.nodes.map((n) => n.id));
  const imports = d.graph.edges.filter((e) => e.kind === 'import' && ids.has(e.from) && ids.has(e.to));
  const linked = new Set(imports.flatMap((e) => [e.from, e.to]));
  assert.equal(m.total, d.knownTotalFiles);
  assert.equal(m.mapped, d.graph.nodes.length);
  assert.ok(m.total! > m.mapped!, 'the map is a subset of the inventory');
  assert.equal(m.relationships, imports.length);
  assert.equal(m.connected, d.graph.nodes.filter((n) => linked.has(n.id)).length);
  assert.equal(m.connected! + m.isolated!, m.mapped);
  assert.equal(m.markers, d.todos.length);
  assert.equal(m.tracedNodeId, d.graph.nodes.find((n) => n.label === 'src/main.py')!.id, 'the traced file is found on the map');
});

test('repo map: values that were not measured are null (shown as "not read"), never 0', () => {
  const d = createPresetDossier('boundary', 'Eva');
  const unread: ProjectDossier = { ...d, sampledFiles: 0, todos: [], todosObserved: undefined, graph: { ...d.graph, importsParsed: 0 } };
  const m = repoMapMetrics(unread);
  assert.equal(m.relationships, null); assert.equal(m.connected, null); assert.equal(m.isolated, null); assert.equal(m.markers, null);
  assert.equal(m.mapped, d.graph.nodes.length, 'the file list is still a real map');
  const empty = repoMapMetrics({ ...d, knownTotalFiles: 0, graph: { ...d.graph, nodes: [], edges: [] } });
  assert.equal(empty.total, null); assert.equal(empty.mapped, null);
  assert.equal(repoMapMetrics({ ...d, partialWarnings: ['GitHub tree truncated (900 eligible paths inspected).'] }).totalIsFloor, true);
});

test('repo map: a live graph records how many files were parsed; folder links never count as relationships', () => {
  const imports = new Map([['src/a.ts', ['./b']], ['src/b.ts', []]]);
  const g = buildRepoGraph(['src/a.ts', 'src/b.ts', 'src/c.ts', 'README.md'], imports, 'src/a.ts', 40);
  assert.equal(g.importsParsed, 2);
  const d = { ...createPresetDossier('boundary', 'Eva'), graph: g, knownTotalFiles: 40, sampledFiles: 3, todosObserved: 9 } as ProjectDossier;
  const m = repoMapMetrics(d, 'src/a.ts');
  assert.equal(m.relationships, 1, 'one import a -> b; the folder links drawn for layout are not counted');
  assert.equal(m.connected, 2); assert.equal(m.isolated, 2);
  assert.equal(m.markers, 9, 'every observed marker, not only the ranked six kept for the tracks');
  assert.equal(nodeForPath(g, 'src/a.ts'), 'src/a.ts');
  assert.deepEqual(importRelation(g, 'src/b.ts'), { imports: 0, importedBy: 1 });
});

test('repo map: the plate is a second, quieter projection beside the monitor, at the loupe\u2019s type scale', () => {
  const { loupe, map } = holoLayout('crown');
  assert.equal(map.role, 'map');
  assert.ok(map.x < -0.68, 'beside the monitor, to the left (the TV and the beam are to the right)');
  assert.ok(map.x + (map.w / 2) * Math.cos(map.yaw) < loupe.x - loupe.w / 2 - 0.1, 'clear of the loupe (playthrough frame p05b showed them overlapping)');
  assert.equal(map.texW, MAP_W); assert.equal(map.texH, MAP_H);
  const tpm = map.texW / map.w;
  assert.ok(tpm > 400 && tpm < 500, `${tpm.toFixed(0)} texels per metre`);
  assert.ok(Math.abs(map.texH / map.h - tpm) < 2, 'square texels');
  assert.ok(map.gain < loupe.gain, 'the loupe stays the focal point');
  const crt = src('../src/gardenos/crt-canvas.ts');
  const plate = crt.slice(crt.indexOf('const paintMap = '), crt.indexOf('/** Frame time when Channel B'));
  for (const s of ['Your repository, mapped.', 'files in the repository', 'files on the map', 'import links found', 'connected files', 'isolated files', 'unfinished-work markers', 'not proof it is unused', 'not read in this scan']) {
    assert.ok(plate.includes(s), s);
  }
  assert.match(crt, /const isolated = !active && !linked\.has\(n\.id\)/, 'isolated files are drawn hollow on the CRT graph');
});

// ---- 3. Night progression ----
test('night: before Channel B no key, button or tap can bring the night or open the tunnel', () => {
  const s = createStoryEngine(createPresetDossier('boundary', 'Eva'), 'demo');
  s.setNight(false);
  assert.equal(s.canToggleTime, false);
  for (const id of ['overlook', 'door', 'overlook', 'door']) {
    const beat = s.interactIslandPoi(id);
    assert.equal(beat.effect, undefined, `${id} has no effect before the TV`);
  }
  assert.equal(s.isNight, false); assert.equal(s.discoveredDoor, false); assert.notEqual(s.act, 'tunnel_verdict');
  assert.equal(s.getPoiActionLabel('overlook'), 'Look out over the island');
  s.triggerDeskApproach(); s.triggerDiversion();
  assert.equal(s.interactIslandPoi('overlook').effect, undefined, 'still day while the signal waits on the TV');
  const tuned = s.interactIslandPoi('tv');
  assert.equal(tuned.effect, 'shift_night_awaken', 'the TV is the trigger');
  assert.equal(s.isNight, true); assert.equal(s.canToggleTime, true);
  assert.equal(s.interactIslandPoi('door').effect, 'open_dossier', 'after the TV the tunnel files the record');
  const main = src('../src/gardenos/main.ts');
  assert.match(main, /byId\('btnTime'\)\.hidden = phase !== 'island' \|\| !story\?\.canToggleTime/, 'the Day / Night button appears only after the TV');
  assert.match(main, /byId\('btnTime'\)\.onclick = \(\) => \{ if \(phase === 'island' && story\?\.canToggleTime\)/, 'and its handler is gated, not just hidden');
  assert.match(main, /const reached = island\.isNight && /, 'the tunnel trigger still needs the night');
});

// ---- 4. Channel B: actionable steps ----
test('Channel B: after the lock the set lists the real next steps, with E and R said before they are pressed', () => {
  const crt = src('../src/gardenos/crt-canvas.ts');
  const tv = crt.slice(crt.indexOf('const paintTvContent'), crt.indexOf('const paintTv = '));
  const order = ["key: '✓'", "key: 'Tab'", "key: 'R'", "key: '→'"].map((k) => tv.indexOf(k));
  assert.ok(order.every((i) => i > 0) && order.every((i, n) => n === 0 || i > order[n - 1]), 'evidence, inspect, include/exclude, continue');
  assert.match(tv, /press R to leave it out/); assert.match(tv, /press R to add it/);
  assert.match(tv, /Then file the record in the tower tunnel/);
  assert.match(tv, /const big = compact;/, 'narrow screens get the compact, larger layout');
  const incoming = crt.slice(crt.indexOf('// 2. Incoming'), crt.indexOf('// 3. Tuning'));
  assert.match(incoming, /at the set tunes it in/, 'E is explained on the set before tuning');
  const s = createStoryEngine(createPresetDossier('boundary', 'Eva'), 'demo');
  s.triggerDeskApproach(); s.triggerDiversion(); s.interactIslandPoi('tv');
  assert.match(s.getPoiActionLabel('tv'), /R: in or out of the Kiro spec/);
  assert.match(src('../src/gardenos/main.ts'), /island\.setCompactScreens\(innerWidth < 600\)/);
});

// ---- 5. Kiro, explained ----
test('Kiro: introduced to a newcomer at the TV lock, and the closing record says what the spec is and how to use it', () => {
  const d = createPresetDossier('boundary', 'Eva');
  const s = createStoryEngine(d, 'demo');
  s.triggerDeskApproach(); s.triggerDiversion();
  const tuned = s.interactIslandPoi('tv');
  const said = [tuned.text, ...(tuned.more ?? []).map((l) => l.text)].join(' ');
  assert.match(said, /Kiro is an AI-powered development agent\. It helps developers investigate, plan and implement changes in their codebase\./);
  assert.match(said, /organised this evidence into an investigation spec you can take into Kiro/);
  assert.match(said, /Kiro has not run anything/);
  assert.match(src('../src/gardenos/main.ts'), /\.\.\.\(beat\.more \?\? \[\]\)/, 'the briefing plays as one subtitle sequence');
  for (const lang of ['en', 'es'] as const) {
    const r = finaleRecord(d, 0, lang);
    assert.match(r.kiro, lang === 'en' ? /^Kiro is an AI-powered development agent/ : /^Kiro es un agente de desarrollo con IA/);
    assert.match(r.kiro, lang === 'en' ? /has not run anything yet/ : /no ha ejecutado nada/);
    assert.ok(r.kiroHow.includes(r.folder), 'names the folder the Pack writes');
    assert.match(r.kiroHow, /requirements\.md, design\.md (and|y) tasks\.md/);
    assert.doesNotMatch(r.kiro + r.kiroHow, /\bfixed\b|repaired|resolved|Kiro (ran|fixed|executed)|arreglad|reparad/i);
  }
  assert.match(src('../gardenos.html'), /<span class="finHow" id="finKiroHow"><\/span>/);
});

// ---- 6. Vera ----
test('Vera: the reveal is acted: she moves in the dark, leans in, and her head snaps to the visitor', () => {
  const g = ENCOUNTER.full.greet - ENCOUNTER.full.relight;
  const first = veraActing(0.03, g, false);
  const lit = veraActing(0.3, g, false);
  const seen = veraActing(0.8, g, false);
  const rest = veraActing(g + 1.2, g, false);
  assert.ok(first.dz > 0.3 && lit.dz < 0, 'further at the first flicker, closer than her mark once the light is back');
  assert.ok(lit.torsoPitch > 0.25 && Math.abs(lit.torsoRoll) > 0.05, 'upper body pitched in, one shoulder low');
  assert.ok(lit.headRoll > 0.5 && lit.headYaw > 0.25, 'head cocked and turned past the visitor');
  assert.ok(Math.abs(seen.headRoll) < 0.12 && Math.abs(seen.headYaw) < 0.08, 'the head has found the visitor');
  assert.ok(seen.headPitch < 0, 'and counters the lean so the face stays on yours');
  const pre = veraActing(VERA_ACT.snapAt - 0.01, g, false); const post = veraActing(VERA_ACT.snapAt + VERA_ACT.snapLen, g, false);
  assert.ok(pre.headRoll - post.headRoll > 0.4, `snap in ${VERA_ACT.snapLen * 1000} ms`);
  for (const k of Object.keys(rest) as Array<keyof typeof rest>) if (k !== 'dz') assert.ok(Math.abs(rest[k]) < 1e-3, `${k} at rest after the greeting`);
  const reduced = [0.03, 0.12, 0.3, 0.62, 0.7].map((h) => veraActing(h, g, true));
  assert.ok(reduced.every((p) => p.dz === 0 && p.torsoPitch === 0 && p.headYaw === 0), 'reduced motion: no movement in the dark, no snap');
  const rec = src('../src/gardenos/reception.ts');
  assert.match(rec, /if \(!met && !skipped\) pose = veraActing\(/, 'revisit and skip land on the rest pose');
  assert.match(rec, /fx\.shake = 0\.22/, 'camera shake unchanged');
});

test('Vera: the rig regroups the loose meshes under waist and neck pivots without moving any of them', () => {
  const model = new THREE.Group();
  const add = (name: string, y: number, h: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.3, h, 0.2)); m.name = name; m.position.set(0.1, y, 0.05); model.add(m); return m; };
  const meshes = [add('CLO_skirt', 0.6, 0.5), add('CLO_jacket', 1.15, 0.6), add('BODY_hand_L', 0.95, 0.1), add('PHN_neck_socket', 1.5, 0.06), add('PHN_housing', 1.7, 0.32), add('CLO_shoe_L', 0.05, 0.1)];
  model.position.set(2, 0, -3); model.rotation.y = 0.7;
  model.updateWorldMatrix(true, true);
  const before = meshes.map((m) => m.getWorldPosition(new THREE.Vector3()));
  const rig = buildVeraRig(model);
  model.updateWorldMatrix(true, true);
  meshes.forEach((m, i) => assert.ok(m.getWorldPosition(new THREE.Vector3()).distanceTo(before[i]) < 1e-6, `${m.name} keeps its place`));
  assert.equal(meshes[1].parent, rig.torso); assert.equal(meshes[4].parent, rig.head); assert.equal(rig.head.parent, rig.torso);
  assert.equal(meshes[0].parent, model, 'the skirt and legs stay planted');
  assert.ok(rig.headLen > 0.3);
});

// ---- 7. Residual dialogue controls ----
test('dialogue UI: one island remark carries no Next / Skip / Backdrop row; sequences keep it', () => {
  const main = src('../src/gardenos/main.ts');
  assert.match(main, /classList\.toggle\('talk-brief', phase === 'island' && count === 1\)/);
  assert.match(main, /document\.body\.classList\.remove\('talk-brief'\)/, 'cleared with the line');
  const html = src('../gardenos.html');
  assert.match(html, /body\.talking\.talk-brief #talkKeys\{visibility:hidden;opacity:0;pointer-events:none\}/, 'hidden from sight, pointer and Tab');
  assert.match(main, /if \(e\.key === 'Enter'\) skipTalk\(\); else advanceTalk\(\);/, 'Space and Enter still work on any line');
});
