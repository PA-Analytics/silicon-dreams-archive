import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deskNextAction, deskStation, kiroTaskCount } from '../src/gardenos/crt-canvas.ts';
import { finaleRecord, finaleResolution } from '../src/gardenos/finale.ts';
import { createPresetDossier } from '../src/gardenos/ingest.ts';
import { formatKiroRevivalSpec, formatKiroTasksMd, kiroSpecFolder } from '../src/gardenos/kiro-export.ts';
import { createStoryEngine, typingMs } from '../src/gardenos/story.ts';

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('desk dial: stations follow the story flags only, and each has one next action', () => {
  const s = createStoryEngine(createPresetDossier('boundary', 'Eva'), 'demo');
  assert.equal(deskStation(s), -1);
  s.triggerDeskApproach(); assert.equal(deskStation(s), 0);
  s.triggerDiversion(); assert.equal(deskStation(s), 1);
  assert.match(deskNextAction(1, 'en'), /TV .*press E/);
  s.interactIslandPoi('tv'); assert.equal(deskStation(s), 2);
  assert.match(deskNextAction(2, 'en'), /tunnel/);
  s.chooseVerdict('restore'); assert.equal(deskStation(s), 3);
  for (const st of [-1, 0, 1, 2, 3] as const) for (const lang of ['en', 'es'] as const) {
    assert.ok(deskNextAction(st, lang).length > 4);
    assert.doesNotMatch(deskNextAction(st, lang), /fixed|repaired|resolved|arreglad|reparad/i, 'no claim of a fix');
  }
});

test('Kiro: the task count on the desk is the exported tasks.md, and the spec folder is the one the Pack names', () => {
  for (const id of ['boundary', 'trazo', 'sentinel-lab'] as const) {
    const d = createPresetDossier(id, 'Eva');
    const n = formatKiroTasksMd(d, '', 'en').split('\n').filter((l) => l.startsWith('- [ ]')).length;
    assert.equal(kiroTaskCount(d), n);
    assert.ok(n >= 2);
    assert.ok(formatKiroRevivalSpec(d, null, '', 'en').includes(`Target folder: \`${kiroSpecFolder(d)}\``));
  }
  assert.equal(kiroSpecFolder({ projectName: 'Trading Lab (boundary)' }), '.kiro/specs/revive-trading-lab-boundary/');
});

test('closing record: found, evidence, unconfirmed, Kiro, all read from the dossier; nothing claims a fix or a run', () => {
  const d = createPresetDossier('boundary', 'Eva');
  for (const lang of ['en', 'es'] as const) {
    const r = finaleRecord(d, 0, lang);
    assert.equal(r.foundRef, 'src/main.py:294');
    assert.equal(r.foundText, '# TODO: Implement report generation');
    assert.match(r.evidence, lang === 'en' ? /SNAPSHOT/ : /SNAPSHOT/);
    assert.match(r.evidence, lang === 'en' ? /no surrounding lines/ : /sin líneas de alrededor/, 'the missing context is declared');
    assert.match(r.unconfirmed, lang === 'en' ? /^Hypothesis \(unconfirmed\): Returning exit code 0/ : /^Hipótesis \(no confirmada\)/);
    assert.match(r.kiro, lang === 'en' ? /has not run anything/ : /no ha ejecutado nada/);
    assert.equal(r.taskCount, kiroTaskCount(d));
    assert.match(r.firstTask, /src\/main\.py:294/, 'the first task names the line the visitor found');
    assert.equal(r.folder, kiroSpecFolder(d));
    for (const v of ['restore', 'archive', 'leave'] as const) {
      const res = finaleResolution(d, v, lang);
      assert.equal(res.headline, lang === 'en' ? 'Recovered, not repaired.' : 'Recuperado, no reparado.');
      assert.doesNotMatch(`${res.line} ${r.kiro}`, /\b(fixed|was repaired|is resolved|implemented)\b|arreglado|resuelto/i);
    }
  }
  assert.match(finaleResolution(d, 'restore', 'en').line, /\.kiro\/specs\/revive-trading-lab-boundary\//);
  // A second marker is its own record.
  assert.equal(finaleRecord(d, 1, 'en').foundRef, 'src/main.py:280');
});

test('closing record: reachable from the tunnel and from a Dossier verdict; closes on Escape; the island stays open', () => {
  const main = src('../src/gardenos/main.ts');
  assert.match(main, /case 'open_dossier': if \(phase === 'island' && story\.discoveredDoor\) openFinale\(\); else void openDossier\(false\);/);
  assert.match(main, /closingPending = false;\s*openFinale\(\);/);
  assert.match(main, /if \(finale\.open\) resolveFinale\(\); else closingPending = true;/);
  assert.match(main, /if \(finale\.open\) \{\s*\/\/[^\n]*\n\s*if \(e\.key === 'Escape'\) \{ e\.preventDefault\(\); closeFinale\(\); return; \}/);
  assert.match(main, /byId\('finStay'\)\.onclick = closeFinale;/, 'keep exploring: no forced restart');
  assert.doesNotMatch(main, /getClosingRecord\(\)/, 'the old one-line closing title is gone');
  const html = src('../gardenos.html');
  assert.match(html, /<dialog id="finale" aria-labelledby="finTitle">/);
  assert.match(html, /@media \(prefers-reduced-motion:reduce\)\{#finale \*\{animation:none!important\}\}/);
  assert.doesNotMatch(html, /confetti/i);
});

test('corridor: Shift runs (3.2 m/s), and the hint says so', () => {
  const main = src('../src/gardenos/main.ts');
  assert.match(main, /const pace = heldKeys\.has\('shift'\) \? 3\.2 : 1\.7;/);
  assert.match(src('../gardenos.html'), /#recHud:not\(\.island\) #recHint \.fine::after\{content:" \\00b7  Shift run"\}/);
});

test('subtitles: faster pacing, in-picture placement in the letterbox, mobile controls never overlap the toolbar', () => {
  const long = 'A'.repeat(140) + '. ' + 'b'.repeat(8);
  assert.ok(typingMs(long) < 4500, `a 150-character line types in ${typingMs(long)} ms`);
  const html = src('../gardenos.html');
  assert.match(html, /#recHud\.cine #dlg\{bottom:calc\(9\.5vh \+ clamp\(14px,2\.2vh,26px\)\)\}/);
  assert.match(html, /body\.talking #storyTools\{opacity:0;pointer-events:none\}/);
  assert.match(html, /#dlg \.who::before,#dlg \.who::after\{content:""/);
  assert.match(html, /#recHud\.cine #recInfo,[^{]*\{transition:opacity \.08s linear\}/, 'the HUD leaves at once when the letterbox arrives');
});

test('playtest frames p08/p09: the TV Kiro switch sits in the slate, clear of the island subtitle', () => {
  // Milestone 08 moved the switch into the TV's step list (step 3 of 4, mid-screen); there is no footer row left
  // for the island subtitle to cover. See product-clarity.test.ts for the step contract.
  const crt = src('../src/gardenos/crt-canvas.ts');
  const body = crt.slice(crt.indexOf('const paintTvContent'), crt.indexOf('const paintTv ='));
  assert.match(body, /key: 'R', word: inKiro/, 'R is painted as its own step, with its state');
  assert.doesNotMatch(body, /const foot =/, 'no footer row under the subtitle');
});

test('finale: copy and download feedback is scrolled into view', () => {
  const main = src('../src/gardenos/main.ts');
  assert.match(main, /const finSay = [\s\S]{0,200}scrollIntoView/);
  const copy = main.slice(main.indexOf("byId('finCopy').onclick"), main.indexOf("byId('finRecordBtn')"));
  assert.ok(!copy.includes("byId('finStatus').textContent ="), 'all copy/download feedback goes through finSay');
});

test('mobile 390px: the keyboard hint is held to one line', () => {
  const html = src('../gardenos.html');
  assert.match(html, /@media \(max-width:560px\)\{\s*#recHint \.fine\{[^}]*white-space:nowrap/);
});

test('playtest frame p12: the three finale verdicts share one row on desktop', () => {
  const html = src('../gardenos.html');
  assert.match(html, /#finale \.finVerdicts button\{[^}]*flex:1 1 0/);
  assert.doesNotMatch(html, /#finale \.finVerdicts button\{[^}]*max-width:200px/);
});
