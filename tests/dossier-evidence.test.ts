import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPresetDossier } from '../src/gardenos/ingest.ts';
import { createStoryEngine } from '../src/gardenos/story.ts';
import { factAfterReference, renderCreatorNote, renderEvidence } from '../src/gardenos/dossier-evidence.ts';
import { setLang } from '../src/gardenos/i18n.ts';

/** Minimal DOM: just what renderEvidence touches. */
class FakeEl {
  tagName: string;
  className = '';
  textContent = '';
  hidden = false;
  children: FakeEl[] = [];
  dataset: Record<string, string> = {};
  attrs: Record<string, string> = {};
  [k: string]: unknown;
  constructor(tag: string) { this.tagName = tag.toUpperCase(); }
  append(...nodes: Array<FakeEl | string>) { for (const n of nodes) this.children.push(typeof n === 'string' ? Object.assign(new FakeEl('#text'), { textContent: n }) : n); }
  replaceChildren(...nodes: FakeEl[]) { this.children = []; this.append(...nodes); }
  setAttribute(k: string, v: string) { this.attrs[k] = v; }
  querySelector() { return null; }
  get text(): string { return this.textContent + this.children.map((c) => c.text).join(' '); }
  all(): FakeEl[] { return [this, ...this.children.flatMap((c) => c.all())]; }
}
(globalThis as unknown as { document: unknown }).document = { createElement: (tag: string) => new FakeEl(tag) };

const NOTE = 'I stopped because the report command lied about success.';

function render(note: string) {
  const d = createPresetDossier('boundary', 'Ada');
  const story = createStoryEngine(d, 'demo');
  story.setCreatorNote(note);
  const grid = new FakeEl('div'); const creator = new FakeEl('aside');
  renderEvidence({ grid, creator } as unknown as { grid: HTMLElement; creator: HTMLElement }, d, story);
  return { d, grid, creator };
}

test('dossier: Creator Note renders in its own slot, never with dosHyp or inside the evidence grid', () => {
  setLang('en');
  const { grid, creator } = render(NOTE);
  for (const node of [...grid.all(), ...creator.all()]) {
    assert.doesNotMatch(node.className, /\bdosHyp\b/, `dosHyp on ${node.tagName}`);
    if (node.textContent.includes(NOTE)) assert.ok(!/\bdosEv/.test(node.className), 'note styled as evidence');
  }
  assert.ok(!grid.text.includes(NOTE), 'note text leaked into the evidence grid');
  assert.equal(creator.hidden, false);
  assert.ok(creator.text.includes(NOTE));
  assert.ok(creator.all().some((n) => n.className === 'dosCreatorLabel' && n.textContent === 'Creator note'));
});

test('dossier: Observed and Hypothesis (unconfirmed) stay as labelled blocks with their own rails', () => {
  setLang('en');
  const { d, grid } = render('');
  const labels = grid.all().filter((n) => n.className === 'dosEvLabel').map((n) => n.textContent);
  assert.ok(labels.includes('Observed'));
  assert.ok(labels.includes('Hypothesis (unconfirmed)'));
  const hyp = grid.all().find((n) => n.className === 'dosEv dosEvHyp');
  assert.ok(hyp?.text.includes(d.tapeClue.interpretation));
  const obs = grid.all().filter((n) => n.className === 'dosEv dosEvObs');
  // The fact is printed once beside its path and excerpt; the restated "path contains excerpt" lead is not repeated.
  const fact = factAfterReference(d.tapeClue.observedFact, `${d.tapeClue.path}:${d.tapeClue.lineNumber}`, d.todos[0].excerpt);
  assert.ok(obs.some((n) => n.text.includes(fact) && n.text.includes(`${d.tapeClue.path}:${d.tapeClue.lineNumber}`)));
  // Same body treatment: both use the shared body class.
  assert.ok(hyp?.children.some((c) => c.className === 'dosEvBody'));
  assert.ok(obs.every((n) => n.children.some((c) => c.className === 'dosEvBody' || c.className === 'dosExcerpt')));
});

test('dossier: empty Creator Note hides its slot; stray strings are localized in Spanish', () => {
  setLang('es');
  const { grid, creator } = render('   ');
  assert.equal(creator.hidden, true);
  assert.equal(creator.children.length, 0);
  const text = grid.text;
  assert.match(text, /nodos visibles/);
  assert.doesNotMatch(text, /\d+ nodes shown|TODO at main\.py/);
  const slot = new FakeEl('aside');
  renderCreatorNote(slot as unknown as HTMLElement, NOTE, '', 'es');
  assert.ok(slot.all().some((n) => n.textContent === 'Nota del creador'));
  setLang('en');
});

test('dossier: the evidence has no selection controls; the trace prints path, excerpt and one fact, once each', () => {
  setLang('en');
  const { d, grid } = render('');
  const nodes = grid.all();
  assert.equal(nodes.filter((n) => n.tagName === 'BUTTON' || n.tagName === 'INPUT').length, 0, 'selection lives only in the Unfinished work checkboxes');
  assert.doesNotMatch(grid.text, /Included in Kiro Spec|Include in Kiro Spec|Discovered markers/);
  const card = grid.children[0];
  const ref = `${d.todos[0].path}:${d.todos[0].lineNumber}`;
  assert.equal(ref, 'src/main.py:294');
  const mentions = card.all().filter((n) => n.textContent.includes('main.py:294'));
  assert.equal(mentions.length, 1, 'path:line printed once');
  assert.equal(mentions[0].className, 'dosPath');
  assert.equal(mentions[0].textContent, 'src/main.py:294', 'full path, never shortened');
  assert.equal(card.all().filter((n) => n.textContent.includes('# TODO: Implement report generation')).length, 1, 'excerpt printed once');
  const obs = card.all().find((n) => n.className === 'dosEv dosEvObs')!;
  assert.deepEqual(obs.children.map((c) => c.className), ['dosEvLabel', 'dosPath', 'dosExcerpt', 'dosEvBody']);
  assert.equal(obs.children[3].textContent, 'The command prints "Report generation not yet implemented" and returns 0.');
});

test('dossier: counts and prose use one term for imports', () => {
  setLang('en');
  const { d, grid } = render('');
  assert.match(grid.text, /97 derived imports/);
  assert.doesNotMatch(`${grid.text} ${d.honestyNote}`, /real import/);
  assert.match(d.honestyNote, /97 derived imports/);
});

test('dossier: factAfterReference only drops a restated path and excerpt', () => {
  assert.equal(factAfterReference('a.ts:3 falls back to x.', 'a.ts:3', ''), 'Falls back to x.');
  assert.equal(factAfterReference('Line 64 (DEMO) marks a guard.', 'm.py:64', ''), 'Line 64 (DEMO) marks a guard.');
  assert.equal(factAfterReference('a.ts:3 contains "TODO x"', 'a.ts:3', '// TODO x'), 'a.ts:3 contains "TODO x"', 'never empties the sentence');
  assert.equal(factAfterReference('a.ts:3 contains "other"; it returns 0.', 'a.ts:3', '// TODO x'), 'Contains "other"; it returns 0.', 'keeps a quote that is not the excerpt');
});

test('dossier markup: one primary action, no duplicate Copy button, source switcher after the evidence', () => {
  const html = readFileSync(new URL('../gardenos.html', import.meta.url), 'utf8');
  const dialog = html.slice(html.indexOf('<dialog id="dossierModal"'), html.indexOf('</dialog>'));
  assert.equal((dialog.match(/class="primary"/g) ?? []).length, 1);
  assert.match(dialog, /id="btnDownloadKiro" class="primary"/);
  assert.equal((dialog.match(/>Copy spec</g) ?? []).length, 1);
  assert.ok(dialog.indexOf('id="quickRepoInput"') > dialog.indexOf('id="dosGrid"'));
  assert.ok(dialog.indexOf('id="dosCreatorSaved"') > dialog.indexOf('id="dosGrid"') + 30);
  assert.match(dialog, /disabled by default/);
});
