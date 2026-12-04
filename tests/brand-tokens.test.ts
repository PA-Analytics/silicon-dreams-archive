import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { BRAND_COLOR, BRAND_FONT_FAMILY, whenBrandFontsReady } from '../src/gardenos/brand-tokens.ts';

const tokens = JSON.parse(readFileSync(new URL('../docs/brand/identity-packet/tokens.json', import.meta.url), 'utf8'));
const html = readFileSync(new URL('../gardenos.html', import.meta.url), 'utf8');
const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);

test('brand-tokens: every color role matches tokens.json and the :root custom properties', () => {
  const roles = tokens.color.roles as Record<string, { value: string }>;
  assert.deepEqual(Object.keys(BRAND_COLOR).sort(), Object.keys(roles).sort());
  for (const [role, { value }] of Object.entries(roles)) {
    assert.equal(BRAND_COLOR[role as keyof typeof BRAND_COLOR], value, role);
    assert.match(html, new RegExp(`--sd-${kebab(role)}:${value}[;}]`, 'i'), `--sd-${kebab(role)}`);
  }
});

test('brand-tokens: font families match tokens.json and every @font-face file ships with its licence', () => {
  assert.equal(BRAND_FONT_FAMILY.sans, tokens.type.editorial.family);
  assert.equal(BRAND_FONT_FAMILY.mono, tokens.type.mono.family);
  const faces = [...html.matchAll(/@font-face\{([^}]*)\}/g)].map((m) => m[1]);
  assert.equal(faces.length, 3);
  for (const face of faces) {
    assert.match(face, /font-display:swap/);
    const url = /url\("\/(fonts\/[^"]+)"\)/.exec(face)?.[1];
    assert.ok(url, face);
    assert.ok(existsSync(new URL(`../public/${url}`, import.meta.url)), url);
    assert.ok(existsSync(new URL(`../public/${url.replace(/[^/]+$/, 'OFL.txt')}`, import.meta.url)), `licence beside ${url}`);
  }
  // Font loading must never block the pre-3D Direct Dossier.
  assert.doesNotMatch(html, /rel="preload"[^>]*as="font"/);
});

test('brand-tokens: font readiness resolves false without a DOM instead of throwing', async () => {
  assert.equal(await whenBrandFontsReady(), false);
});
