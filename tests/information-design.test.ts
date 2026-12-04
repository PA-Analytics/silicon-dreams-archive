import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { BRAND_COLOR } from '../src/gardenos/brand-tokens.ts';
import { HOLO_ARRANGEMENT, holoHalfSpan, holoLayout, resolveHoloArrangement } from '../src/gardenos/holo-layout.ts';

const src = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const html = src('../gardenos.html');
const rule = (selector: string) => {
  const at = html.indexOf(`${selector}{`);
  assert.ok(at >= 0, `missing ${selector}`);
  return html.slice(at, html.indexOf('}', at));
};
const dialog = html.slice(html.indexOf('<dialog id="dossierModal"'), html.indexOf('</dialog>'));

test('boot: original near-black terminal (release baseline), no blue ground, no cards', () => {
  const boot = rule('#loading');
  assert.match(boot, /background:#020403/);
  assert.match(boot, /"Courier New",monospace/);
  assert.doesNotMatch(boot, /radial-gradient|--sd-night|#0e1b20|#1a3038/, 'no blue ground');
  assert.match(rule('html,body'), /background:#020403/, 'black before and behind the boot screen');
  for (const sel of ['#bootFallback', '#bootFallback input', '#bootFallback button']) assert.doesNotMatch(rule(sel), /#3fae85|#7fd8b4|#16302b|#081213|Courier New/, sel);
});

test('evidence panel: trace first, commits and graph behind a closed disclosure, record line last', () => {
  const panel = dialog.slice(dialog.indexOf('id="tkEvidence"'), dialog.indexOf('id="tkReentry"'));
  const at = ['id="dosGrid"', 'id="dosCreatorSaved"', 'id="dosRecordTitle"', 'id="dosMeta"', 'id="dosCounts"', 'id="dosHonest"'].map((n) => panel.indexOf(n));
  at.forEach((i, k) => assert.ok(i > 0, `missing #${k}`));
  for (let k = 1; k < at.length; k++) assert.ok(at[k] > at[k - 1], 'reading order');
  assert.match(src('../src/gardenos/main.ts'), /byId\('dosRecordTitle'\)\.textContent = tr\('About this record', 'Sobre este registro', lang\)/);
  const ev = src('../src/gardenos/dossier-evidence.ts');
  assert.match(ev, /const cardB = el\('details', '', 'dosPiece dosPieceMore'\)/, 'native disclosure, closed by default');
  assert.doesNotMatch(ev, /cardB\.open\s*=\s*true/);
  // The disclosure hides nothing that is not still in it: commits, hub, counts and the README fact are all appended to cardB.
  for (const piece of ["tr('Recent commits'", "tr('Module hub'", 'graphCounts', "d.towerRecord.observedFact"]) assert.ok(ev.indexOf(piece) > ev.indexOf('const cardB'), piece);
  assert.match(html, /details\.dosPiece>summary\{[^}]*min-height:44px/, 'summary is a full-size target');
});

test('ticket microtype: nothing below 13px on the receipt or the stub', () => {
  const ticketCss = html.slice(html.indexOf('/* Recovery Dossier as the Claim Ticket'), html.indexOf('@media (prefers-reduced-motion:reduce)'));
  const sizes = [...ticketCss.matchAll(/(?:font-size:|font:\d{3} )(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length > 20);
  assert.ok(sizes.every((px) => px >= 13), `smallest ${Math.min(...sizes)}px`);
});

test('desk instrument: one Trace Loupe over the monitor, edgeless haze, same texel scale as the CRT', () => {
  assert.equal(HOLO_ARRANGEMENT, 'crown');
  for (const arr of ['crown', 'low'] as const) {
    const { loupe: p } = holoLayout(arr);
    assert.equal(p.role, 'loupe');
    const texelsPerMetre = p.texW / p.w;
    assert.ok(texelsPerMetre > 380 && texelsPerMetre < 440, `${arr}: ${texelsPerMetre.toFixed(0)} texels per metre`);
    assert.ok(Math.abs(p.texH / p.h - texelsPerMetre) < 25, `${arr}: square texels`);
    assert.ok(p.backing >= 0.8, 'the readout sits on dense smoked glass');
    assert.ok(p.x === 0 && p.bottom > 0, `${arr}: centred over the monitor, not beside it`);
    assert.ok(holoHalfSpan(holoLayout(arr)) < 3, `${arr}: stays within the desk poses`);
  }
  // Comparison override only behind ?debug; production always ships HOLO_ARRANGEMENT.
  assert.equal(resolveHoloArrangement('?holo=low'), 'crown');
  assert.equal(resolveHoloArrangement('?debug&holo=low'), 'low');
  assert.equal(resolveHoloArrangement('?debug&holo=<x>'), 'crown');
  const desk = src('../src/gardenos/hologram-desk.ts');
  assert.match(desk, /haze\.opacityNode = loupeOpen\.mul\(L\.backing\)\.mul\(edge\)/, 'the haze has no edge: it falls off to nothing');
  assert.doesNotMatch(desk, /foundPanel|nextPanel|corner|bracket/i, 'no second card, no frame marks');
});

test('desk instrument: readout first (line, marker verbatim, provenance), then the dial and one next action; all localised', () => {
  const crt = src('../src/gardenos/crt-canvas.ts');
  const loupe = crt.slice(crt.indexOf('const paintLoupe'), crt.indexOf('/** Frame time when Channel B was tuned'));
  const order = ['deskNextAction(station, lang)', 'trk.path', "tr('LINE', 'LÍNEA', lang)", 'trk.lineNumber', 'trk.excerpt', 'provenance(dossier)', "tr('TRACE', 'RASTRO', lang)", "tr('CHANNEL B', 'CANAL B', lang)", "tr('KIRO SPEC', 'SPEC DE KIRO', lang)"]
    .map((s) => { const i = loupe.indexOf(s); assert.ok(i >= 0, `missing ${s}`); return i; });
  for (let k = 1; k < order.length; k++) assert.ok(order[k] > order[k - 1], `reading order at ${k}`);
  assert.match(loupe, /kiroTaskCount\(dossier\)/, 'the task count is the exported tasks.md, not a number made up here');
  assert.match(loupe, /tasks drafted · not run/, 'Kiro wording never claims anything ran');
  assert.match(loupe, /ctx\.fillStyle = '#000000'; ctx\.fillRect\(0, 0, w, h\)/, 'additive ground is black: no card fill');
  // The desk no longer repeats Dossier detail in-world, and draws no decorative waveforms.
  assert.doesNotMatch(crt, /Repo pulse|PANEL_COMMIT_ROWS|loadImage|imgCache|const carrier/);
  for (const body of [loupe]) assert.doesNotMatch(body, /(?:fillText|text\(ctx), '[A-Za-z]{4,}/);
});

test('pacing: verdict lands once in Lamp; reception and island share the restored bordered title card', () => {
  const banner = rule('#verdictBanner');
  assert.match(banner, /border-left:2px solid var\(--sd-lamp\)/);
  assert.match(rule('#verdictBanner.on'), /animation:tkFade \.45s ease-out(?! infinite)/);
  // Release baseline (Reference 2): floating title, no card; original timing for both beats.
  assert.match(html, /#recTitle\{position:absolute;[^}]*background:none;border:0;box-shadow:none;color:#fff/);
  assert.doesNotMatch(html, /#recTitle\{[^}]*(background:var\(--sd-night\)|backdrop-filter|border:1px solid)/, 'no panel behind environmental titles');
  assert.match(rule('#recTitle.show'), /animation:titleIn 280ms cubic-bezier\(\.2,\.7,\.2,1\) both,titleOut 320ms ease-in 3\.6s forwards/);
  assert.match(html, /#recTitle\.show\{animation:titleCalmIn 200ms linear both,titleOut 200ms linear 3\.6s forwards\}/, 'reduced motion');
  assert.doesNotMatch(html, /#recTitle\.open/, 'the borderless delayed variant is gone');
  const main = src('../src/gardenos/main.ts');
  assert.doesNotMatch(main, /recTitle\.classList\.(add|remove)\('open'\)/);
  assert.equal((main.match(/recTitle\.classList\.remove\('show'\); void recTitle\.offsetWidth; (if \(!encounterMet\) )?recTitle\.classList\.add\('show'\);/g) ?? []).length, 2, 'island and reception (first visit)');
  assert.equal(BRAND_COLOR.lamp, '#D9A96F');
});