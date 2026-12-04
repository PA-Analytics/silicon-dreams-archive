import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three/webgpu';
import { createDialogue, holdFor, type DialogueClock, type DialogueEnd } from '../src/gardenos/dialogue.ts';
import { ENCOUNTER, VERA_DISTANCE, dueBeats, type EncounterBeat, type EncounterTimeline } from '../src/gardenos/reception.ts';
import { IDLE_CUE, createHologram } from '../src/gardenos/hologram.ts';
import { createStoryEngine } from '../src/gardenos/story.ts';
import { createPresetDossier } from '../src/gardenos/ingest.ts';
import { graphRelation } from '../src/gardenos/crt-canvas.ts';

const src = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

/** A manual clock: timers run only when the test advances time, and pending ones can be counted. */
function fakeClock() {
  let now = 0; let id = 0;
  const timers = new Map<number, { at: number; fn: () => void }>();
  const clock: DialogueClock = {
    set(fn, ms) { const k = ++id; timers.set(k, { at: now + ms, fn }); return k; },
    clear(k) { timers.delete(k); },
  };
  const run = (ms: number) => {
    const end = now + ms;
    for (;;) {
      let next: [number, { at: number; fn: () => void }] | null = null;
      for (const e of timers) if (e[1].at <= end && (!next || e[1].at < next[1].at)) next = e;
      if (!next) break;
      timers.delete(next[0]); now = next[1].at; next[1].fn();
    }
    now = end;
  };
  return { clock, run, pending: () => timers.size };
}

function view() {
  const frames: Array<{ speaker: string; shown: string; full: string; done: boolean; index: number }> = [];
  let cleared = 0; let voiced = 0;
  return {
    frames, get cleared() { return cleared; }, get voiced() { return voiced; },
    impl: {
      render(speaker: string, shown: string, full: string, done: boolean, index: number) { frames.push({ speaker, shown, full, done, index }); },
      clear() { cleared++; },
      voice() { voiced++; },
    },
  };
}

test('dialogue: Space completes the typing, then advances, then ends; onEnd fires once', () => {
  const { clock, run, pending } = fakeClock(); const v = view();
  const ends: DialogueEnd[] = [];
  const d = createDialogue(v.impl, clock);
  d.play([{ speaker: 'Vera', text: 'Oh. You are early.' }, { speaker: 'Vera', text: 'The far door.' }], { onEnd: (r) => ends.push(r) });
  assert.equal(d.typing, true);
  assert.equal(d.advance(), 'completed', 'first press finishes the line being typed');
  assert.equal(v.frames.at(-1)!.shown, 'Oh. You are early.');
  assert.equal(v.frames.at(-1)!.done, true);
  assert.equal(d.advance(), 'next');
  assert.equal(d.index, 1);
  d.advance(); // completes line 2
  assert.equal(d.advance(), 'ended');
  assert.deepEqual(ends, ['done']);
  // Rapid extra presses after the end change nothing and never fire onEnd again.
  for (let i = 0; i < 5; i++) assert.equal(d.advance(), 'idle');
  run(60_000);
  assert.deepEqual(ends, ['done']);
  assert.equal(pending(), 0, 'no timer survives the sequence');
  assert.ok(v.voiced > 0, 'typing speaks (blips)');
});

test('dialogue: skip ends at once, cancels typing and every timer, and cannot double-fire', () => {
  const { clock, run, pending } = fakeClock(); const v = view();
  const ends: DialogueEnd[] = [];
  const d = createDialogue(v.impl, clock);
  d.play([{ speaker: 'Vera', text: 'A long line that is still being typed out.' }, { speaker: 'Vera', text: 'Second.' }], { onEnd: (r) => ends.push(r) });
  run(200);
  assert.equal(d.skip(), true);
  assert.equal(d.skip(), false, 'a second skip is a no-op');
  assert.deepEqual(ends, ['skipped']);
  assert.equal(d.active, false);
  assert.equal(pending(), 0);
  const framesAfterSkip = v.frames.length; const voicedAfterSkip = v.voiced;
  run(30_000);
  assert.equal(v.frames.length, framesAfterSkip, 'nothing paints after a skip');
  assert.equal(v.voiced, voicedAfterSkip, 'the voice stops with the skip');
});

test('dialogue: auto-advance holds each line long enough to read; a hidden tab freezes the hold', () => {
  const { clock, run } = fakeClock(); const v = view();
  const ends: DialogueEnd[] = [];
  const d = createDialogue(v.impl, clock, true); // instant lines: only the hold is timed
  d.play([{ speaker: 'Vera', text: 'One.' }, { speaker: 'Vera', text: 'Two.' }], { onEnd: (r) => ends.push(r) });
  assert.equal(d.index, 0);
  d.pause();
  run(60_000);
  assert.equal(d.index, 0, 'while hidden, the line is not skipped');
  d.resume();
  run(holdFor('One.') + 1);
  assert.equal(d.index, 1);
  run(holdFor('Two.') + 1);
  assert.deepEqual(ends, ['done']);
  assert.ok(holdFor('x') >= 1600 && holdFor('x'.repeat(400)) <= 5200);
});

test('dialogue: a new sequence (or a scene change) cancels the old one without leaking its callback', () => {
  const { clock, run, pending } = fakeClock(); const v = view();
  const ends: string[] = [];
  const d = createDialogue(v.impl, clock);
  d.play([{ speaker: 'A', text: 'First sequence line.' }], { onEnd: (r) => ends.push(`a:${r}`) });
  d.play([{ speaker: 'B', text: 'Second.' }], { onEnd: (r) => ends.push(`b:${r}`) });
  assert.deepEqual(ends, ['a:cancelled']);
  d.cancel();
  assert.deepEqual(ends, ['a:cancelled', 'b:cancelled']);
  run(20_000);
  assert.equal(pending(), 0);
  d.play([], { onEnd: (r) => ends.push(`empty:${r}`) });
  assert.equal(ends.at(-1), 'empty:done', 'an empty sequence ends immediately instead of hanging');
});

const fire = (tl: EncounterTimeline, step = 1 / 60, until = 20): EncounterBeat[] => {
  const out: EncounterBeat[] = [];
  for (let t = 0; t < until; t += step) out.push(...dueBeats(tl, t, t + step));
  return out;
};

test('Vera: normality -> signal -> sighting -> dark -> appearance -> calm greeting, each beat once', () => {
  for (const pace of ['full', 'demo'] as const) {
    const tl = ENCOUNTER[pace];
    const beats = fire(tl);
    assert.deepEqual(beats, ['ring-cut', 'door', 'sight', 'dark', 'appear', 'greet', 'settle'], `${pace}: order and once-only`);
    assert.ok(tl.rings.length >= 2 && tl.rings[0] >= 1, `${pace}: a breath of normal corridor before the phone rings`);
    assert.ok(tl.rings.every((r) => r < tl.cut), `${pace}: the ring is cut after it has rung`);
    assert.ok(tl.cascade + tl.cascadeLen < tl.relight, `${pace}: a moment of total dark before she appears`);
    assert.ok(tl.relight - (tl.cascade + tl.cascadeLen) >= 0.5, `${pace}: the dark is long enough to register`);
    assert.ok(tl.greet - tl.relight >= 0.8, `${pace}: she holds still before speaking (uncanny normality)`);
    const encounter = tl.greet - tl.rings[0];
    assert.ok(encounter >= 5.5 && encounter <= 10, `${pace}: ${encounter.toFixed(1)} s from the first ring to her first word`);
  }
  assert.ok(ENCOUNTER.demo.greet < ENCOUNTER.full.greet);
  assert.ok(VERA_DISTANCE.sight > 5 && VERA_DISTANCE.hold < 1.5 && VERA_DISTANCE.rest > VERA_DISTANCE.hold, 'far, then at arm’s length, then a polite step back');
});

test('Vera: a revisit does not replay the encounter', () => {
  const beats = fire(ENCOUNTER.met);
  assert.ok(!beats.includes('sight') && !beats.includes('dark') && !beats.includes('ring-cut'));
  assert.deepEqual(beats, ['appear', 'greet', 'settle']);
  assert.ok(ENCOUNTER.met.greet < 2.5, 'she speaks almost at once');
  // The session is marked at the reveal, not at the end of her lines: a reload mid-dialogue is a revisit.
  const main = src('../src/gardenos/main.ts');
  assert.match(main, /beat === 'appear'\) \{[^}]*markVeraMet\(\)/);
  assert.match(main, /const met = encounterMet;/, 'first-visit lines stay first-visit after the reveal marks her met');
  assert.match(main, /if \(!encounterMet\) recTitle\.classList\.add\('show'\)/, 'no place card over her face on a revisit');
});

test('objective: entering the island leaves Reception behind', () => {
  const s = createStoryEngine(createPresetDossier('boundary', 'Eva'), 'demo');
  assert.match(s.getObjective(), /far door/);
  s.setNight(false);
  assert.match(s.getObjective(), /beige PC/);
  assert.match(src('../src/gardenos/main.ts'), /story\?\.setNight\(false\); updateHud\(\)/);
});

test('Vera: no jump-scare remnants — no dash, no full-strength shake, no sting chord', () => {
  const rec = src('../src/gardenos/reception.ts');
  assert.doesNotMatch(rec, /DASH|dashFrom|GHOSTS|fx\.shake = 1/);
  assert.match(rec, /fx\.shake = 0\.2\d/);
  assert.match(rec, /reduce \? smooth\(0, 0\.55, h\)/, 'reduced motion: the light returns as a fade, not a stutter');
  const main = src('../src/gardenos/main.ts');
  assert.doesNotMatch(main, /scareSfx|for \(const fq of \[466, 494, 523/);
  assert.match(main, /ambience\.silenceEncounter\(\)/, 'skip and scene changes cut the encounter audio');
  assert.match(main, /if \(e\.key === 'Enter'\) skipTalk\(\); else advanceTalk\(\);/);
});

test('opening: the PC cue arrives in ~0.6 s, hover reveals it at once, and the pi stops after three', () => {
  assert.ok(IDLE_CUE.delayMs >= 400 && IDLE_CUE.delayMs <= 700);
  const cue = createHologram(new THREE.Vector3(), false);
  let t = 0; let pis = 0;
  for (let i = 0; i < (IDLE_CUE.cycleMs * 10) / 16; i++) { t += 16; if (cue.update(t, 0.016, true)) pis++; }
  assert.equal(pis, IDLE_CUE.maxPis, 'three pis, then the arrows bounce in silence');
  cue.update(t += 16, 0.016, false);
  pis = 0;
  for (let i = 0; i < (IDLE_CUE.cycleMs * 5) / 16; i++) { t += 16; if (cue.update(t, 0.016, true)) pis++; }
  assert.equal(pis, IDLE_CUE.maxPis, 'a new idle stretch gets its three again');
  const hover = createHologram(new THREE.Vector3(), false);
  hover.reveal();
  hover.update(16, 0.016, true);
  assert.equal(hover.cueShown, true, 'hovering the PC shows the cue without waiting');
  const holo = src('../src/gardenos/hologram.ts');
  assert.match(holo, /tr\('Click the PC', 'Haz clic en el PC', lang\)/, 'the original label is kept');
});

test('Channel B: silent until the desk sends the signal; tuning recovers the transmission once', () => {
  const d = createPresetDossier('boundary', 'Eva');
  const s = createStoryEngine(d, 'demo');
  const early = s.interactIslandPoi('tv');
  assert.equal(s.tapePlayed, false, 'before the diversion there is nothing to tune');
  assert.equal(s.discoveredTv, false);
  assert.match(early.text, /Static/);
  s.triggerDeskApproach();
  s.triggerDiversion();
  assert.equal(s.getPoiActionLabel('tv'), 'Tune Channel B');
  const tuned = s.interactIslandPoi('tv');
  assert.equal(tuned.effect, 'shift_night_awaken');
  assert.match(tuned.text, /Transmission recovered/);
  assert.match(tuned.text, /src\/main\.py:\d+/, 'the recovered line names the real reference');
  const again = s.interactIslandPoi('tv');
  assert.notEqual(again.effect, 'shift_night_awaken', 'repeated tuning never replays the night shift');
});

test('Channel B: the graph relation is read from real import edges', () => {
  const graph = { nodes: [{ id: 'a.ts' }, { id: 'b.ts' }, { id: 'c.ts' }], edges: [
    { from: 'b.ts', to: 'a.ts', kind: 'import' }, { from: 'c.ts', to: 'a.ts', kind: 'import' }, { from: 'a.ts', to: 'c.ts', kind: 'import' }, { from: 'a.ts', to: 'b.ts', kind: 'folder' },
  ], hubLabel: 'a.ts' };
  assert.deepEqual(graphRelation(graph, 'a.ts'), { importedBy: 2, imports: 1, isHub: true });
  assert.equal(graphRelation(graph, 'missing.ts'), null, 'a file outside the sample is declared, not guessed');
  assert.equal(graphRelation(null, 'a.ts'), null);
  // Bundled snapshots: short ids, the path in the label. The real boundary snapshot resolves its trace file.
  const d = createPresetDossier('boundary', 'Eva');
  const rel = graphRelation(d.graph, 'src/main.py');
  assert.ok(rel, 'src/main.py is in the boundary graph and must not be reported as missing');
  const mainId = d.graph.nodes.find((n) => n.label === 'src/main.py')!.id;
  assert.equal(rel!.importedBy, d.graph.edges.filter((e) => e.kind === 'import' && e.to === mainId).length);
  assert.equal(rel!.imports, d.graph.edges.filter((e) => e.kind === 'import' && e.from === mainId).length);
});

test('narrative: Vera speaks as a character; the closing record never claims a fix', () => {
  const d = createPresetDossier('boundary', 'Eva');
  const s = createStoryEngine(d, 'demo');
  const [l1, l2, l3] = s.getReceptionLines();
  assert.ok(l1.length <= 60, 'the first line is short and calm');
  assert.ok(!/Direct Dossier|press Tab/i.test(l1 + l3), 'no interface exposition in her voice');
  assert.ok(l2.includes(d.projectName), 'grounded in the real project');
  const met = s.getReceptionLines(true);
  assert.notDeepEqual(met, [l1, l2, l3]);
  s.chooseVerdict('restore');
  const rec = s.getClosingRecord();
  assert.ok(rec.line.includes(d.projectName));
  assert.match(rec.line, /\d+ markers? observed/);
  assert.match(rec.line, /nothing verified/);
  assert.doesNotMatch(rec.title + rec.line, /\bfixed\b|resolved|Kiro (ran|fixed|executed)/i);
  assert.match(s.getObjective(), /the island stays open/, 'exploration continues after the conclusion');
});

test('subtitles: floating, no box by default, controls discoverable, one live announcement per line', () => {
  const html = src('../gardenos.html');
  const rule = (sel: string) => { const at = html.indexOf(`${sel}{`); assert.ok(at >= 0, sel); return html.slice(at, html.indexOf('}', at)); };
  assert.match(rule('#dlg'), /background:none;border:0;box-shadow:none/);
  assert.match(rule('#dlg'), /text-shadow:/);
  assert.match(rule('#dlg'), /text-align:center/);
  assert.match(rule('body.subs-backdrop #dlg'), /background:rgba\(8,14,16/, 'an optional backdrop exists');
  assert.match(html, /@media \(prefers-contrast:more\)\{#dlg\{/);
  assert.match(html, /<button id="talkNext"[^>]*aria-keyshortcuts="Space"/);
  assert.match(html, /<button id="talkSkip"[^>]*aria-keyshortcuts="Enter"/);
  assert.match(html, /<div id="dlg" aria-hidden="true">/, 'the typing element is not announced per character');
  assert.match(html, /id="talkLive" class="srOnly" aria-live="polite"/);
  assert.match(html, /@media \(pointer:coarse\)\{#talkKeys kbd\{display:none\}#talkKeys button\{min-height:44px/);
});

test('Channel B: a transmission with its own job: the evidence, what it is wired to, and the steps it enables', () => {
  // Milestone 08 (owner playtest): the hypothesis and the surrounding lines moved to the dossier; the set now says
  // what to do next. This test keeps the parts of the Director's Cut contract that still hold.
  const crt = src('../src/gardenos/crt-canvas.ts');
  const tv = crt.slice(crt.indexOf('const paintTvContent'), crt.indexOf('const paintTv = '));
  assert.match(tv, /trackRef\(trk\)/, 'the real file:line');
  assert.match(tv, /graphRelation\(cur\.graph, trk\.path\)/);
  assert.doesNotMatch(tv, /interpretation/, 'no hypothesis on the set: it lives in the dossier, labelled');
  assert.match(tv, /key: 'R', word: inKiro/, 'R is the Kiro switch for this marker, shown as its state');
  assert.match(tv, /from the desk · line/, 'the transmission names where it came from');
  const states = crt.slice(crt.indexOf('const paintTv = '), crt.indexOf('let disposed'));
  for (const s of ['CHANNEL B · NO SIGNAL', 'Incoming from the desk', 'TUNE_MS', 'LOCK_MS']) assert.ok(states.includes(s), s);
});
