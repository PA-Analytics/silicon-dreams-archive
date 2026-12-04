import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { HUD_IDLE, createHudIdle } from '../src/gardenos/hud-idle.ts';

const src = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const html = src('../gardenos.html');
const main = src('../src/gardenos/main.ts');

test('HUD: every control is still there, grouped as toolbars, with the Tab key shown first', () => {
  for (const id of ['btnQuickDossier', 'btnLangTop', 'btnDossier', 'btnSkipIsland', 'btnTime', 'btnMute', 'btnLangHud', 'btnExitHud']) {
    assert.match(html, new RegExp(`<button id="${id}"`), id);
  }
  assert.match(html, /<div id="quickBar" class="hudBar" role="toolbar" aria-label="Quick controls"><button id="btnQuickDossier" class="lead" type="button"><kbd>Tab<\/kbd><span>/);
  assert.match(html, /<div id="storyTools" class="hudBar" role="toolbar" aria-label="World controls"><button id="btnDossier" class="lead" aria-haspopup="dialog"><kbd>Tab<\/kbd><span>/);
  assert.match(html, /<button id="btnMute" aria-pressed="false">/, 'pressed state kept');
  // Labels go into the span, so the key cap survives a language switch.
  assert.match(main, /byId\('btnDossier'\)\.querySelector\('span'\)!\.textContent = tr\('Dossier', 'Expediente', lang\)/);
  assert.match(main, /byId\('btnQuickDossier'\)\.querySelector\('span'\)!\.textContent = tr\('Quick Dossier \(No 3D\)'/);
  assert.doesNotMatch(main, /byId\('btn(Quick)?Dossier'\)\.textContent =/);
  // Browser-chrome look is gone: no per-button filled boxes.
  assert.doesNotMatch(html, /#(storyTools|quickBar) button\{[^}]*background:rgba\(20,38,45,\.9\)/);
});

test('HUD: fades when idle, never while hovered or focused, and stays visible on touch', () => {
  assert.match(html, /body\.hud-idle \.hudBar:not\(:hover\):not\(:focus-within\)\{opacity:\.16\}/);
  assert.match(html, /@media \(pointer:coarse\)\{body\.hud-idle \.hudBar:not\(:focus-within\)\{opacity:\.7\}/);
  assert.match(html, /\.hudBar button:focus-visible\{outline:2px solid var\(--sd-action\)/, 'visible keyboard focus');
  for (const ev of ['keydown', 'focusin', 'pointermove']) assert.match(main, new RegExp(`addEventListener\\('${ev}'`));
});

test('HUD idle controller: arms, fades, wakes on keys and on the pointer near the top only', () => {
  const classes = new Set<string>();
  const body = { classList: { toggle: (t: string, f?: boolean) => { if (f) classes.add(t); else classes.delete(t); return !!f; } } };
  let pending: (() => void) | null = null;
  const setT = ((fn: () => void) => { pending = fn; return 1 as unknown as ReturnType<typeof setTimeout>; }) as unknown as typeof setTimeout;
  const clearT = (() => { pending = null; }) as unknown as typeof clearTimeout;
  const hud = createHudIdle(body, setT, clearT);
  assert.equal(hud.idle, false);
  (pending as unknown as () => void)();
  assert.equal(hud.idle, true);
  assert.ok(classes.has('hud-idle'));
  hud.pointer(HUD_IDLE.wakeBandPx + 200);
  assert.equal(hud.idle, true, 'pointer in the world does not wake it');
  hud.pointer(20);
  assert.equal(hud.idle, false, 'pointer near the top does');
  (pending as unknown as () => void)();
  hud.wake();
  assert.equal(hud.idle, false);
  assert.ok(!classes.has('hud-idle'));
  hud.dispose();
});

test('POI cue: projected next to the object, clamped clear of the HUD and dialogue, null when not in front', async () => {
  const { POI_ANCHOR, poiScreenAnchor } = await import('../src/gardenos/poi-anchor.ts');
  const W = 1600; const H = 1000;
  assert.deepEqual(poiScreenAnchor({ x: 0, y: 0, z: 0.5 }, W, H), { x: 800, y: 500 + POI_ANCHOR.dropPx });
  assert.deepEqual(poiScreenAnchor({ x: -1, y: 1, z: 0.5 }, W, H), { x: POI_ANCHOR.sidePx, y: POI_ANCHOR.topPx }, 'clamped top-left');
  assert.deepEqual(poiScreenAnchor({ x: 1, y: -1, z: 0.5 }, W, H), { x: W - POI_ANCHOR.sidePx, y: H - POI_ANCHOR.bottomPx }, 'clamped bottom-right');
  assert.equal(poiScreenAnchor({ x: 0, y: 0, z: 1.2 }, W, H), null, 'behind the camera');
  assert.equal(poiScreenAnchor({ x: 2, y: 0, z: 0.5 }, W, H), null, 'far off screen');
  assert.equal(poiScreenAnchor({ x: Number.NaN, y: 0, z: 0.5 }, W, H), null);
  const tiny = poiScreenAnchor({ x: 0, y: 0, z: 0 }, 200, 200)!;
  assert.ok(Number.isFinite(tiny.x) && Number.isFinite(tiny.y), 'degenerate viewport still yields a position');
  // main.ts anchors only while a POI is active and falls back to the fixed slot otherwise.
  assert.match(main, /import \{ poiScreenAnchor \} from '\.\/poi-anchor\.ts';/);
  assert.match(main, /if \(activePoi\) anchorPoi\(activePoi\);/);
  assert.match(main, /classList\.toggle\('anchored'/);
});

test('POI cue: a keyboard-labelled button in the HUD language, not a filled web box', () => {
  assert.match(html, /<button id="poi" type="button" hidden aria-keyshortcuts="E"><kbd>E<\/kbd><span><em id="poiAct">/);
  assert.doesNotMatch(html, /#poi\{[^}]*rgba\(20,38,45,\.9\)/, 'old filled teal box removed');
  assert.doesNotMatch(html, /#poi (span|b)\{display:block\}/, 'no stacked two-line web card');
  assert.match(html, /#poi\.anchored\{left:var\(--poi-x\);top:var\(--poi-y\);bottom:auto/);
  assert.match(html, /#poi:focus-visible\{outline:/, 'focus ring kept');
  assert.match(html, /@media \(pointer:coarse\)\{#poi kbd\{display:none\}/, 'touch hides the key cap');
});

test('selection: no blue highlight in play, text stays selectable in the Dossier and inputs', () => {
  assert.match(html, /body\{-webkit-user-select:none;user-select:none;/);
  const allow = html.match(/\n([^\n{]*)\{-webkit-user-select:text;user-select:text;/);
  assert.ok(allow, 'text exception rule present');
  for (const sel of ['dialog', 'input', 'textarea', 'select', '[contenteditable]', '#loading', '#bootFallback']) {
    assert.ok(allow![1].split(',').includes(sel), sel);
  }
  assert.match(main, /if \(on\) window\.getSelection\(\)\?\.removeAllRanges\(\);/, 'stray selection cleared on pointer lock');
});

test('audio: debug island entry leaves the login-room cue off (pi beep stops at reception)', () => {
  assert.match(main, /const updateCta = \(\) => \{ ctaOn = phase === 'idle'; \};/);
  assert.match(main, /recHud\.classList\.add\('on'\); phase = 'reception'; updateCta\(\);/);
  assert.match(main, /if \(holo\.update\(time, dt, ctaOn\)\) pi\(\);/);
});
