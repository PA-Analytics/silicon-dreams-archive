import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createPresetDossier } from '../src/gardenos/ingest.ts';
import { createStoryEngine, VERDICT_OPTIONS } from '../src/gardenos/story.ts';
import { daysDormant, parseDossierDate, provenanceLine, provenanceWords, renderTicketReceipt, splitProjectName, ticketFacts, todoLabel } from '../src/gardenos/claim-ticket.ts';
import { renderReentry } from '../src/gardenos/dossier-evidence.ts';
import { formatArchiveCard, formatKiroDesignMd, formatKiroHookJson, formatKiroRequirementsMd, formatKiroRevivalSpec, formatKiroTasksMd } from '../src/gardenos/kiro-export.ts';
import { setLang } from '../src/gardenos/i18n.ts';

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
  get text(): string { return [this.textContent, ...this.children.map((c) => c.text)].filter(Boolean).join(' '); }
  all(): FakeEl[] { return [this, ...this.children.flatMap((c) => c.all())]; }
}
(globalThis as unknown as { document: unknown }).document = { createElement: (tag: string) => new FakeEl(tag) };

const ROOT = new URL('../', import.meta.url);
const html = readFileSync(new URL('gardenos.html', ROOT), 'utf8');
const dialog = html.slice(html.indexOf('<dialog id="dossierModal"'), html.indexOf('</dialog>'));
const mainSrc = readFileSync(new URL('src/gardenos/main.ts', ROOT), 'utf8');
// Proof capture date for BOUNDARY: 113 days after the 2026-08-04 last commit.
const PROOF_NOW = Date.UTC(2026, 10, 25, 12);

function slots() {
  const s = { title: new FakeEl('h2'), accessions: [new FakeEl('p'), new FakeEl('p')], meta: new FakeEl('dl'), workCount: new FakeEl('span'), todos: new FakeEl('ul') };
  return { s, dom: s as unknown as Parameters<typeof renderTicketReceipt>[0] };
}

test('ticket facts: BOUNDARY reads title, slug, accession and dates from the dossier; dormancy is computed live', () => {
  const d = createPresetDossier('boundary', 'Ada');
  const facts = ticketFacts(d, PROOF_NOW, 'en');
  assert.equal(facts.title, 'Trading Lab');
  assert.equal(facts.slug, '(boundary)');
  assert.equal(facts.accession, d.commits[0].hash);
  assert.equal(facts.accession, '8437e29');
  assert.equal(facts.lastCommit, '4 Aug 2026');
  assert.equal(facts.daysDormant, 113);
  assert.equal(facts.sourceValue, `${d.knownTotalFiles} files`);
  assert.equal(facts.provenance, 'SNAPSHOT');
  // A different "now" yields a different count: never the proof's hard-coded 113.
  assert.equal(ticketFacts(d, PROOF_NOW + 10 * 86_400_000, 'en').daysDormant, 123);
  assert.equal(ticketFacts(d, PROOF_NOW, 'es').lastCommit, '4 ago 2026');
  assert.equal(ticketFacts(createPresetDossier('sentinel-lab', 'Ada'), PROOF_NOW, 'en').provenance, 'DEMO');
});

test('ticket facts: missing history is declared, never invented', () => {
  const d = { ...createPresetDossier('boundary', 'Ada'), origin: 'Carpeta' as const, presetId: undefined, projectName: 'my-folder', commits: [], newestDate: null };
  const facts = ticketFacts(d, PROOF_NOW, 'en');
  assert.equal(facts.accession, null);
  assert.equal(facts.lastCommit, null);
  assert.equal(facts.daysDormant, null);
  assert.equal(facts.slug, null);
  assert.equal(facts.sourceLabel, 'Local folder');
  const { s, dom } = slots();
  const story = createStoryEngine(d, 'demo');
  renderTicketReceipt(dom, d, story, () => {}, PROOF_NOW, 'en');
  assert.match(s.meta.text, /No git history available/);
  assert.match(s.meta.text, /No date available/);
  assert.match(s.accessions[0].text, /No git history available/);
  assert.doesNotMatch(s.accessions[0].text, /[0-9a-f]{7}/);
});

test('ticket helpers: date shapes, slugs and TODO labels', () => {
  assert.equal(parseDossierDate('2026-08-04'), Date.UTC(2026, 7, 4));
  assert.equal(parseDossierDate('4 Aug 2026'), Date.UTC(2026, 7, 4));
  assert.equal(parseDossierDate('soon'), null);
  assert.equal(daysDormant(Date.UTC(2026, 7, 4), Date.UTC(2026, 7, 1)), 0);
  assert.deepEqual(splitProjectName({ projectName: 'repo', origin: 'GitHub', sourceLabel: 'GitHub · owner/repo' }), { title: 'repo', slug: 'owner/repo' });
  assert.equal(todoLabel('# TODO: Implement report generation', 'TODO'), 'Implement report generation');
  assert.equal(todoLabel('// FIXME handle errors', 'FIXME'), 'handle errors');
});

test('ticket receipt: TODO tracks carry the real Kiro selection and toggle through the shared handler', () => {
  setLang('en');
  const d = createPresetDossier('boundary', 'Ada');
  const story = createStoryEngine(d, 'demo');
  const toggled: string[] = [];
  const { s, dom } = slots();
  renderTicketReceipt(dom, d, story, (id) => toggled.push(id), PROOF_NOW, 'en');
  assert.equal(s.workCount.textContent, '2 in Kiro spec');
  const boxes = s.todos.all().filter((n) => n.tagName === 'INPUT');
  assert.equal(boxes.length, d.todos.length);
  assert.ok(boxes.every((b) => b.type === 'checkbox' && b.checked === true));
  // One type rule on every width: task as prose, then "TODO · path:line" as mono; the verbatim comment stays in evidence.
  assert.match(s.todos.text, /Implement report generation/);
  assert.doesNotMatch(s.todos.text, /# TODO:/);
  assert.equal(s.todos.all().filter((n) => n.className === 'tkTodoExcerpt').length, 0);
  assert.deepEqual(s.todos.all().filter((n) => n.className === 'tkTodoLabel').map((n) => n.textContent), d.todos.map((t) => todoLabel(t.excerpt, t.tag)));
  assert.match(s.todos.text, /TODO · +src\/main\.py:294/);
  (boxes[0].onchange as () => void)();
  assert.deepEqual(toggled, [d.todos[0].id]);
  d.selectedTodoIds = [d.todos[1].id];
  renderTicketReceipt(dom, d, story, () => {}, PROOF_NOW, 'es');
  assert.equal(s.workCount.textContent, '1 en el spec de Kiro');
  assert.equal(s.todos.all().filter((n) => n.tagName === 'INPUT')[0].checked, false);
  assert.equal(s.accessions[1].text.includes('8437e29'), true, 'accession repeats on the stub');
});

test('re-entry notes: real commands and explicit missing strings', () => {
  const d = createPresetDossier('boundary', 'Ada');
  const slot = new FakeEl('div');
  renderReentry(slot as unknown as HTMLElement, d, 'en');
  assert.match(slot.text, /\$ uv run pytest/);
  assert.match(slot.text, /Next verifiable step · suggested/);
  const empty = { ...d, reentry: { ...d.reentry, runCommands: [], testCommand: null, envHints: [], nextSteps: [] } };
  renderReentry(slot as unknown as HTMLElement, empty, 'es');
  assert.match(slot.text, /Sin comando de arranque verificado/);
  assert.match(slot.text, /Pruebas: sin comando verificado/);
  assert.match(slot.text, /Sin pistas de entorno/);
});

test('verdicts never gate exports: every outcome still produces every export and nothing disables them', () => {
  for (const verdict of [null, ...VERDICT_OPTIONS.map((v) => v.id)]) {
    const d = createPresetDossier('boundary', 'Ada');
    const story = createStoryEngine(d, 'demo');
    if (verdict) story.chooseVerdict(verdict);
    assert.equal(story.verdict, verdict);
    for (const out of [
      formatKiroRevivalSpec(d, story.verdict, story.creatorNote, 'en'), formatKiroRequirementsMd(d, story.creatorNote, 'en'),
      formatKiroDesignMd(d, 'en'), formatKiroTasksMd(d, story.creatorNote, 'en'), formatKiroHookJson(d), formatArchiveCard(d, story.creatorNote, 'en'),
    ]) assert.ok(out.length > 40, `export empty for verdict ${verdict}`);
  }
  const exportIds = ['btnCopyKiro', 'btnDownloadKiro', 'btnDownloadReqs', 'btnDownloadDesign', 'btnDownloadTasks', 'btnDownloadHook', 'btnDownloadCard'];
  for (const id of exportIds) {
    assert.match(dialog, new RegExp(`id="${id}"`), id);
    assert.doesNotMatch(dialog, new RegExp(`id="${id}"[^>]*disabled`), `${id} disabled in markup`);
    assert.doesNotMatch(mainSrc, new RegExp(`${id}'\\)\\.(?:disabled|hidden)|${id}'\\)\\.setAttribute\\('(?:disabled|aria-disabled)`), `${id} gated in main.ts`);
  }
});

test('ticket facts: Spanish metadata labels agree in number', () => {
  const d = createPresetDossier('boundary', 'Ada');
  const { s, dom } = slots();
  renderTicketReceipt(dom, d, createStoryEngine(d, 'demo'), () => {}, PROOF_NOW, 'es');
  assert.match(s.meta.text, /Días inactivos/);
  assert.doesNotMatch(s.meta.text, /Días inactivo\b/);
});

test('provenance line: archetype · tag · codename only; the login "Demo" origin and pace never leak in', () => {
  const boundary = createPresetDossier('boundary', 'Ada');
  assert.equal(boundary.origin, 'Demo', 'fixture precondition: presets carry the login origin "Demo"');
  assert.equal(provenanceLine(boundary), 'Python Research Framework (paper trading) · SNAPSHOT · trading-lab @ 8437e29');
  const sentinel = createPresetDossier('sentinel-lab', 'Ada');
  assert.match(provenanceLine(sentinel), / · DEMO · Synthetic DEMO fixture/);
  for (const id of ['boundary', 'trazo'] as const) {
    const line = provenanceLine(createPresetDossier(id, 'Ada'));
    assert.doesNotMatch(line, /\bDemo\b|DEMO|real codebase|Bundled Snapshot/, line);
  }
  const gh = { ...boundary, presetId: undefined, origin: 'GitHub' as const, sourceLabel: 'GitHub · owner/repo', archetypeLabel: 'Library' };
  assert.equal(provenanceLine(gh), 'Library · ORIGINAL · GitHub · owner/repo');
  assert.equal(provenanceWords('SNAPSHOT', 'en'), 'Snapshot');
  assert.equal(provenanceWords('DEMO', 'es'), 'Demo sintética');
  assert.equal(provenanceWords('ORIGINAL', 'en'), 'Original');
});

test('ticket markup: provenance is issuer-line text, verdict marks are round, note status sits in the note row', () => {
  const issuer = dialog.slice(dialog.indexOf('class="tkIssuer"'), dialog.indexOf('id="dosTitle"'));
  assert.match(issuer, /<p class="dosOverline"><span id="dosOverline">[^<]+<\/span> · <span id="dosBadge">/);
  assert.doesNotMatch(html, /\.dosBadge\{/, 'no boxed badge styling remains');
  assert.match(html, /\.dosVerdicts button::before\{[^}]*border-radius:50%/);
  const noteRow = dialog.slice(dialog.indexOf('<section class="tkNote"'), dialog.indexOf('</section>', dialog.indexOf('<section class="tkNote"')));
  assert.match(noteRow, /id="saveStatus"/);
  // Nothing on the ticket draws a blurred drop-shadow filter: it left sharp discs around the seam notches.
  assert.doesNotMatch(html, /\.ticket\{[^}]*filter:/);
});

test('ticket markup: every byId target exists and the receipt/stub reading order follows CLAIM-TICKET.md', () => {
  const ids = new Set([...mainSrc.matchAll(/byId\('([^']+)'\)/g)].map((m) => m[1]));
  for (const id of ids) assert.match(html, new RegExp(`id="${id}"`), `missing #${id}`);
  const order = ['class="tkMark"', 'id="tkAccession"', 'id="dosOverline"', 'id="dosTitle"', 'id="tkMeta"', 'id="tkTodos"', 'id="btnShowEvidence"', 'id="btnReentryNotes"',
    'class="tkStub"', 'id="tkClaimLabel"', 'id="tkAccessionStub"', 'id="sec03"', 'data-verdict="restore"', 'data-verdict="archive"', 'data-verdict="leave"',
    'id="creatorNote"', 'id="btnCopyKiro"', 'id="dosExportsSummary"', 'id="btnDownloadKiro"'];
  const at = order.map((needle) => dialog.indexOf(needle));
  at.forEach((i, k) => assert.ok(i > 0, `missing ${order[k]}`));
  for (let k = 1; k < at.length; k++) assert.ok(at[k] > at[k - 1], `${order[k]} should follow ${order[k - 1]}`);
  // The primary download is the last control printed on the stub.
  const stub = dialog.slice(dialog.indexOf('class="tkStub"'), dialog.indexOf('<footer'));
  assert.equal(stub.lastIndexOf('<button'), stub.indexOf('<button id="btnDownloadKiro"'));
  // Disclosures are announced buttons wired to hidden panels.
  for (const [btn, panel] of [['btnShowEvidence', 'tkEvidence'], ['btnReentryNotes', 'tkReentry'], ['dosExportsSummary', 'dosMoreBody']]) {
    assert.match(dialog, new RegExp(`id="${btn}"[^>]*aria-expanded="false" aria-controls="${panel}"`));
    assert.match(dialog, new RegExp(`id="${panel}"[^>]*hidden`));
  }
  // No detach interaction: the perforation is CSS decoration only.
  assert.doesNotMatch(dialog.replace(/<!--[\s\S]*?-->/g, '') + mainSrc, /detach/i);
});

test('ticket assets: the served dies, perforation, eyelet and wordmark are the exported packet files', () => {
  const pairs = ['ticket/receipt-desktop.svg', 'ticket/stub-desktop.svg', 'ticket/perforation-desktop.svg', 'ticket/receipt-mobile.svg', 'ticket/stub-mobile.svg',
    'ticket/perforation-mobile.svg', 'ticket/eyelet-outer.svg', 'ticket/eyelet-inner.svg'];
  for (const p of pairs) {
    const served = readFileSync(new URL(`public/brand/${p}`, ROOT), 'utf8');
    assert.equal(served, readFileSync(new URL(`docs/brand/identity-packet/assets/${p}`, ROOT), 'utf8'), p);
    assert.ok(html.includes(`/brand/${p}`), `${p} unused`);
  }
  const master = readFileSync(new URL('public/brand/wordmark/silicon-dreams-horizontal.svg', ROOT), 'utf8');
  assert.equal(master, readFileSync(new URL('docs/brand/identity-packet/assets/wordmark/silicon-dreams-horizontal.svg', ROOT), 'utf8'));
});

test('ticket wordmark: the small-size variant keeps every glyph and the mask, and only coarsens the hatch pitch', () => {
  const master = readFileSync(new URL('public/brand/wordmark/silicon-dreams-horizontal.svg', ROOT), 'utf8');
  const small = readFileSync(new URL('public/brand/wordmark/silicon-dreams-horizontal-small.svg', ROOT), 'utf8');
  assert.ok(html.includes('/brand/wordmark/silicon-dreams-horizontal-small.svg'));
  const paths = (svg: string) => [...svg.matchAll(/<path d="([^"]+)"/g)].map((m) => m[1]);
  const isHatch = (d: string) => d.startsWith('M7') && d.includes('V16.3438');
  const [mp, sp] = [paths(master), paths(small)];
  assert.equal(mp.length, sp.length);
  assert.deepEqual(sp.filter((d) => !isHatch(d)), mp.filter((d) => !isHatch(d)), 'glyph and mask geometry unchanged');
  const bars = (d: string) => (d.match(/Z/g) ?? []).length;
  const [mh, sh] = [mp.find(isHatch)!, sp.find(isHatch)!];
  assert.ok(bars(sh) * 3 >= bars(mh) - 3 && bars(sh) * 3 <= bars(mh) + 3, `hatch pitch x3: ${bars(mh)} -> ${bars(sh)} bars`);
  assert.equal(small.replace(/<path d="[^"]+"/g, ''), master.replace(/<path d="[^"]+"/g, ''), 'same svg, mask and fills');
});
