import * as THREE from 'three/webgpu';
import type { ProjectDossier, TodoTrack } from './ingest.ts';
import { getLang, tr } from './i18n.ts';
import { BRAND_COLOR as B, BRAND_FONT, whenBrandFontsReady } from './brand-tokens.ts';
import { HOLO_ARRANGEMENT, holoLayout, type HoloArrangement } from './holo-layout.ts';
import { formatKiroTasksMd } from './kiro-export.ts';
import { nodeForPath, repoMapMetrics } from './repo-map.ts';

const CRT_W = 512;
const CRT_H = 384;

const TV_W = 512;
const TV_H = 384;
/** The map plate beside the monitor (repository map metrics); ~466 texels per metre on a 1.2 m plate. */
export const MAP_W = 560;
export const MAP_H = 790;
const FONT = '"MS Sans Serif", Tahoma, Verdana, sans-serif';
const MONO = '"Courier New", monospace';
const TAU = Math.PI * 2;
// Desk pane type (brand faces); sizes live with the pane painters (H_*).
const SANS = BRAND_FONT.sans;
const LIT = BRAND_FONT.mono;
/** Win95 status-bar fill for the diverted state. Diegetic chrome, protected: left exactly as shipped. */
const CHROME_DIVERTED = '#f2a84b';

// Graph information layer inside the (protected) Win95 window: a quiet cool ramp for folder groups,
// Lamp reserved for the single active node. Groups carry no legend, so the ramp stays low-contrast on purpose.
const GROUP_RAMP = [B.sky, B.ivy, B.reverseText] as const;
const G_LABEL = 11;
const G_LABEL_ACTIVE = 12;
const TICK_MS = 90;

interface GraphNode { id: string; label: string; group: string; x: number; y: number; weight: number; highlight: boolean }
interface GraphEdge { from: string; to: string; kind: 'import' | 'folder' }
interface GraphData { nodes: GraphNode[]; edges: GraphEdge[]; hubLabel: string; totalFiles: number; importEdgeCount: number }
interface CommitData { hash: string; message: string; date: string }
interface ReentryData { archetypeLabel: string; runCommands: string[]; envHints: string[]; nextSteps: string[]; testCommand: string | null }
interface Pulse { x: number; y: number; r: number }

export interface ScreenApplyOpts {
  discoveredCrt: boolean;
  diverted: boolean;
  discoveredTv: boolean;
  activeTodoIndex?: number;
  /** The verdict filed in the tunnel, once there is one (the investigation's last station). */
  verdict?: string | null;
}

/**
 * The investigation as the desk instrument counts it: -1 waiting, 0 trace locked, 1 Channel B (signal sent, not yet
 * tuned), 2 Kiro spec (evidence recovered, spec drafted, record not filed), 3 filed. Only story flags; nothing inferred.
 */
export function deskStation(o: Pick<ScreenApplyOpts, 'discoveredCrt' | 'diverted' | 'discoveredTv' | 'verdict'>): -1 | 0 | 1 | 2 | 3 {
  if (o.verdict) return 3;
  if (o.discoveredTv) return 2;
  if (o.diverted) return 1;
  return o.discoveredCrt ? 0 : -1;
}

/** The one next action the instrument shows for a station. Kiro wording never claims anything ran. */
export function deskNextAction(station: -1 | 0 | 1 | 2 | 3, lang: 'en' | 'es' = getLang()): string {
  if (station === 3) return tr('Filed · the Kiro spec is in the record (Tab)', 'Archivado · el spec de Kiro está en el expediente (Tab)', lang);
  if (station === 2) return tr('Next · file it in the tower tunnel', 'Sigue · archívalo en el túnel de la torre', lang);
  if (station === 1) return tr('Next · the TV across the lawn, press E', 'Sigue · el televisor del otro lado, pulsa E', lang);
  if (station === 0) return tr('Reading the line…', 'Leyendo la línea…', lang);
  return tr('Next · come closer', 'Sigue · acércate', lang);
}

/** Tasks the exported tasks.md really contains for this dossier (the same function the Pack uses). */
export function kiroTaskCount(dossier: ProjectDossier): number {
  return formatKiroTasksMd(dossier, '', 'en').split('\n').filter((l) => l.startsWith('- [ ]')).length;
}

const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const num = (v: unknown, fallback: number): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const strList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string' && s.trim().length > 0) : []);

function readGraph(dossier: ProjectDossier): GraphData | null {
  const raw = (dossier as unknown as { graph?: unknown }).graph;
  if (!raw || typeof raw !== 'object') return null;
  const g = raw as { nodes?: unknown; edges?: unknown; hubLabel?: unknown; totalFiles?: unknown; importEdgeCount?: unknown };
  if (!Array.isArray(g.nodes)) return null;
  const nodes: GraphNode[] = [];
  for (const item of g.nodes as unknown[]) {
    if (!item || typeof item !== 'object') continue;
    const n = item as { id?: unknown; label?: unknown; group?: unknown; x?: unknown; y?: unknown; weight?: unknown; highlight?: unknown };
    if (typeof n.id !== 'string') continue;
    nodes.push({ id: n.id, label: str(n.label, n.id), group: str(n.group, 'other'), x: num(n.x, 0.5), y: num(n.y, 0.5), weight: Math.max(0, num(n.weight, 1)), highlight: n.highlight === true });
  }
  if (nodes.length === 0) return null;
  const xs = nodes.map((n) => n.x); const ys = nodes.map((n) => n.y);
  const minX = Math.min(...xs); const maxX = Math.max(...xs); const minY = Math.min(...ys); const maxY = Math.max(...ys);
  if (minX < 0 || maxX > 1 || minY < 0 || maxY > 1) {
    const sx = Math.max(maxX - minX, 1e-6); const sy = Math.max(maxY - minY, 1e-6);
    for (const n of nodes) { n.x = 0.06 + ((n.x - minX) / sx) * 0.88; n.y = 0.06 + ((n.y - minY) / sy) * 0.88; }
  }
  const ids = new Set(nodes.map((n) => n.id));
  const edges: GraphEdge[] = [];
  if (Array.isArray(g.edges)) {
    for (const item of g.edges as unknown[]) {
      if (!item || typeof item !== 'object') continue;
      const e = item as { from?: unknown; to?: unknown; kind?: unknown };
      if (typeof e.from === 'string' && typeof e.to === 'string' && ids.has(e.from) && ids.has(e.to)) {
        edges.push({ from: e.from, to: e.to, kind: e.kind === 'folder' ? 'folder' : 'import' });
      }
    }
  }
  return { nodes, edges, hubLabel: str(g.hubLabel), totalFiles: num(g.totalFiles, dossier.fileCount), importEdgeCount: num(g.importEdgeCount, edges.filter((e) => e.kind === 'import').length) };
}

function readCommits(dossier: ProjectDossier): CommitData[] {
  const raw = (dossier as unknown as { commits?: unknown }).commits;
  if (!Array.isArray(raw)) return [];
  const out: CommitData[] = [];
  for (const item of raw as unknown[]) {
    if (!item || typeof item !== 'object') continue;
    const c = item as { hash?: unknown; message?: unknown; date?: unknown };
    const hash = str(c.hash).trim(); const message = str(c.message).trim();
    if (!hash && !message) continue;
    out.push({ hash, message, date: str(c.date).trim() });
  }
  return out;
}

function readReentry(dossier: ProjectDossier): ReentryData | null {
  const raw = (dossier as unknown as { reentry?: unknown }).reentry;
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { archetypeLabel?: unknown; runCommands?: unknown; envHints?: unknown; nextSteps?: unknown; testCommand?: unknown };
  const test = str(r.testCommand).trim();
  return { archetypeLabel: str(r.archetypeLabel).trim(), runCommands: strList(r.runCommands), envHints: strList(r.envHints), nextSteps: strList(r.nextSteps), testCommand: test || null };
}

function withAlpha(hex: string, alpha: number): string {
  const v = Number.parseInt(hex.slice(1), 16);
  return `rgba(${(v >> 16) & 255}, ${(v >> 8) & 255}, ${v & 255}, ${alpha})`;
}

function fit(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (ctx.measureText(clean).width <= maxW) return clean;
  let cut = clean;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxW) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const out: string[] = [];
  const push = (line: string): boolean => { out.push(line); return out.length >= maxLines; };
  for (const para of text.split('\n')) {
    let cur = '';
    for (const raw of para.trim().split(/\s+/).filter(Boolean)) {
      let word = raw;
      while (word.length > 1 && ctx.measureText(word).width > maxW) {
        if (cur) { if (push(cur)) return out; cur = ''; }
        let n = word.length - 1;
        while (n > 1 && ctx.measureText(word.slice(0, n)).width > maxW) n--;
        if (push(word.slice(0, n))) return out;
        word = word.slice(n);
      }
      const next = cur ? `${cur} ${word}` : word;
      if (ctx.measureText(next).width <= maxW) cur = next;
      else { if (cur && push(cur)) return out; cur = word; }
    }
    if (cur && push(cur)) return out;
  }
  return out;
}

function activeTrack(dossier: ProjectDossier, idx = 0): { path: string; lineNumber?: number; excerpt: string; tag: string; idx: number; total: number } {
  const todos = dossier.todos ?? [];
  if (todos.length > 0) {
    const i = ((idx % todos.length) + todos.length) % todos.length;
    const t: TodoTrack = todos[i];
    return { path: t.path, lineNumber: t.lineNumber, excerpt: t.excerpt, tag: t.tag, idx: i, total: todos.length };
  }
  return { path: dossier.tapeClue.path, lineNumber: dossier.tapeClue.lineNumber, excerpt: dossier.tapeClue.excerpt, tag: dossier.isDemo ? 'DEMO' : 'TRACE', idx: 0, total: 1 };
}

function trackRef(track: { path: string; lineNumber?: number }): string {
  return track.lineNumber ? `${track.path}:${track.lineNumber}` : track.path;
}

/**
 * What the file holding the trace is wired to, read from the sampled import graph. Null when the file is not a node.
 * Ingested graphs key nodes by path; bundled snapshots key them by a short id and carry the path as the label.
 */
export function graphRelation(graph: { nodes: Array<{ id: string; label?: string }>; edges: Array<{ from: string; to: string; kind: string }>; hubLabel?: string } | null, path: string): { importedBy: number; imports: number; isHub: boolean } | null {
  if (!graph) return null;
  const node = graph.nodes.find((n) => n.id === path)
    ?? graph.nodes.find((n) => !!n.label && n.label.includes('/') && (n.label === path || path.endsWith(`/${n.label}`)));
  if (!node) return null;
  let importedBy = 0; let imports = 0;
  for (const e of graph.edges) {
    if (e.kind !== 'import') continue;
    if (e.to === node.id) importedBy++;
    if (e.from === node.id) imports++;
  }
  return { importedBy, imports, isHub: !!graph.hubLabel && (path === graph.hubLabel || path.endsWith(`/${graph.hubLabel}`) || graph.hubLabel.endsWith(path)) };
}

interface CountPair { count: number; qualifier: string }

/** Mono counts with sans qualifiers ("909 known files"). Whole pairs are dropped rather than truncated. */
function drawCountPairs(ctx: CanvasRenderingContext2D, pairs: CountPair[], x: number, y: number, maxRight: number, size: number): number {
  let cx = x;
  for (let i = 0; i < pairs.length; i++) {
    const n = String(pairs[i].count);
    ctx.font = `${size}px ${LIT}`; const nw = ctx.measureText(n).width;
    ctx.font = `400 ${size}px ${SANS}`; const qw = ctx.measureText(pairs[i].qualifier).width;
    if (cx + nw + 5 + qw > maxRight) break;
    ctx.fillStyle = B.bone; ctx.font = `${size}px ${LIT}`; ctx.fillText(n, cx, y);
    ctx.fillStyle = B.reverseText; ctx.font = `400 ${size}px ${SANS}`; ctx.fillText(pairs[i].qualifier, cx + nw + 5, y);
    cx += nw + 5 + qw + 16;
  }
  return cx;
}

function drawRepoGraph(ctx: CanvasRenderingContext2D, graph: GraphData, counts: { known: number; sampled: number }, projectName: string, highlightPath: string | null, x: number, y: number, w: number, h: number, pulses: Pulse[]): void {
  const lang = getLang();
  ctx.fillStyle = B.night;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = withAlpha(B.sky, 0.06);
  ctx.lineWidth = 1;
  for (let gx = x + 28; gx < x + w; gx += 28) { ctx.beginPath(); ctx.moveTo(gx + 0.5, y); ctx.lineTo(gx + 0.5, y + h); ctx.stroke(); }
  for (let gy = y + 28; gy < y + h; gy += 28) { ctx.beginPath(); ctx.moveTo(x, gy + 0.5); ctx.lineTo(x + w, gy + 0.5); ctx.stroke(); }

  const padX = 24; const topPad = 24; const botPad = 28;
  const gw = w - padX * 2; const gh = h - topPad - botPad;
  const pos = new Map<string, { x: number; y: number; node: GraphNode }>();
  const groupColor = new Map<string, string>();
  for (const n of graph.nodes) {
    if (!groupColor.has(n.group)) groupColor.set(n.group, GROUP_RAMP[groupColor.size % GROUP_RAMP.length]);
    pos.set(n.id, { x: x + padX + n.x * gw, y: y + topPad + n.y * gh, node: n });
  }

  // Folder links: faint dashed lines; real import edges: solid, brighter Sky. Dash vs solid carries the kind.
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = withAlpha(B.reverseText, 0.2);
  ctx.beginPath();
  for (const e of graph.edges) {
    if (e.kind !== 'folder') continue;
    const a = pos.get(e.from); const b = pos.get(e.to);
    if (!a || !b) continue;
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
  }
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.lineWidth = 1.35;
  ctx.strokeStyle = withAlpha(B.sky, 0.58);
  ctx.beginPath();
  for (const e of graph.edges) {
    if (e.kind !== 'import') continue;
    const a = pos.get(e.from); const b = pos.get(e.to);
    if (!a || !b) continue;
    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
  }
  ctx.stroke();

  const maxW = Math.max(1, ...graph.nodes.map((n) => n.weight));
  const labeled: Array<{ x: number; y: number; w: number; h: number }> = [];
  // The traced file is found by path (ingested ids) or by its label (snapshot ids), so it follows the active marker.
  const tracedId = nodeForPath(graph, highlightPath) ?? graph.nodes.find((n) => n.highlight)?.id ?? null;
  // Linked = at least one import link in the sample. Isolated files are drawn hollow: no link found, not "unused".
  const linked = new Set<string>();
  for (const e of graph.edges) if (e.kind === 'import') { linked.add(e.from); linked.add(e.to); }
  const sorted = [...graph.nodes].sort((a, b) => {
    const ah = a.id === tracedId ? 1 : 0;
    const bh = b.id === tracedId ? 1 : 0;
    return bh - ah || b.weight - a.weight;
  });
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const labelLimit = Math.min(10, sorted.length);
  for (let i = 0; i < sorted.length; i++) {
    const n = sorted[i];
    const p = pos.get(n.id)!;
    const active = n.id === tracedId;
    const col = active ? B.lamp : groupColor.get(n.group)!;
    const r = active ? 6.2 : 2.8 + (n.weight / maxW) * 3.8;
    if (active) pulses.push({ x: p.x, y: p.y, r });
    const isolated = !active && !linked.has(n.id);
    const halo = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2.5);
    halo.addColorStop(0, withAlpha(col, active ? 0.45 : isolated ? 0.06 : 0.18)); halo.addColorStop(1, withAlpha(col, 0));
    ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(p.x, p.y, r * 2.5, 0, TAU); ctx.fill();
    if (isolated) { ctx.strokeStyle = withAlpha(col, 0.85); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(2.6, r - 0.7), 0, TAU); ctx.stroke(); }
    else { ctx.fillStyle = col; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill(); }
    if (active) { ctx.strokeStyle = B.lamp; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(p.x, p.y, r + 3, 0, TAU); ctx.stroke(); }

    if (i < labelLimit) {
      // Node labels are file names (literals): Fragment Mono, never below 11 px on the texture.
      ctx.font = `${active ? G_LABEL_ACTIVE : G_LABEL}px ${LIT}`;
      const txt = fit(ctx, n.label, active ? 150 : 120);
      const tw = ctx.measureText(txt).width + 8; const th = active ? 18 : 15;
      const lx = Math.min(Math.max(p.x + r + 4, x + 6), x + w - tw - 6);
      const ly = Math.min(Math.max(p.y - th / 2, y + 4), y + h - botPad - th);
      const box = { x: lx, y: ly, w: tw, h: th };
      const clashes = labeled.some((o) => !(box.x + box.w + 3 < o.x || o.x + o.w + 3 < box.x || box.y + box.h + 2 < o.y || o.y + o.h + 2 < box.y));
      if (!clashes || active) {
        labeled.push(box);
        ctx.fillStyle = withAlpha(B.night, 0.9); ctx.fillRect(box.x - 1, box.y, box.w, box.h);
        if (active) { ctx.strokeStyle = B.lamp; ctx.lineWidth = 1; ctx.strokeRect(box.x - 0.5, box.y + 0.5, box.w - 1, box.h - 1); }
        ctx.fillStyle = active ? B.bone : B.reverseText; ctx.fillText(txt, box.x + 3, box.y + th / 2 + 0.5);
      }
    }
  }

  // Legend: what the marks mean. The counts live on the map plate beside the monitor, so this strip only teaches the
  // reading: filled = linked by an import, hollow = no link found in the sample, ringed Lamp = the traced file.
  ctx.fillStyle = B.carbon; ctx.fillRect(x, y + h - 22, w, 22);
  ctx.textBaseline = 'middle';
  void counts;
  {
    const ly = y + h - 11; let lx = x + 10;
    const key = (draw: (cx: number) => void, word: string) => {
      ctx.font = `400 12px ${SANS}`; const ww = ctx.measureText(word).width;
      if (lx + 14 + ww > x + w - 8) return;
      draw(lx + 4); ctx.fillStyle = B.reverseText; ctx.fillText(word, lx + 12, ly); lx += 12 + ww + 16;
    };
    key((cx) => { ctx.fillStyle = B.sky; ctx.beginPath(); ctx.arc(cx, ly, 3.6, 0, TAU); ctx.fill(); }, tr('linked by imports', 'enlazado por imports', lang));
    key((cx) => { ctx.strokeStyle = B.sky; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(cx, ly, 3.2, 0, TAU); ctx.stroke(); }, tr('no link found', 'sin enlace hallado', lang));
    key((cx) => { ctx.fillStyle = B.lamp; ctx.beginPath(); ctx.arc(cx, ly, 3.4, 0, TAU); ctx.fill(); ctx.strokeStyle = B.lamp; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(cx, ly, 5.6, 0, TAU); ctx.stroke(); }, tr('traced file', 'archivo rastreado', lang));
  }
  ctx.fillStyle = B.bone; ctx.font = `600 12px ${SANS}`;
  // The map's purpose, in words: this is where the one line the recorder locked onto sits among the project's modules.
  const head = highlightPath ? tr('Where the trace lives', 'Dónde vive el rastro', lang) : tr('Module graph', 'Grafo de módulos', lang);
  ctx.fillText(head, x + 8, y + 12);
  const hw = ctx.measureText(head).width;
  ctx.fillStyle = B.reverseText; ctx.font = `400 12px ${SANS}`;
  ctx.fillText(fit(ctx, highlightPath ?? projectName, w - 24 - hw), x + 8 + hw + 8, y + 12);
}

interface Surface { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; texture: THREE.CanvasTexture }
function makeSurface(width: number, height: number): Surface {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace; texture.flipY = true; texture.minFilter = THREE.LinearFilter; texture.generateMipmaps = false;
  return { canvas, ctx, texture };
}

interface Applied { dossier: ProjectDossier; opts: ScreenApplyOpts; graph: GraphData | null; commits: CommitData[]; reentry: ReentryData | null }

export interface IslandScreenRig {
  crtTexture: THREE.CanvasTexture;
  /** The Trace Loupe over the monitor: the line, verbatim, and the investigation dial. */
  loupeTexture: THREE.CanvasTexture;
  /** The map plate beside the monitor: what the graph is for, and the repository's structure in counts. */
  mapTexture: THREE.CanvasTexture;
  tvTexture: THREE.CanvasTexture;
  applyDossier(dossier: ProjectDossier, opts: ScreenApplyOpts | boolean, discoveredTv?: boolean): void;
  /** Narrow screens get the TV's compact layout (fewer, larger lines). */
  setCompact(on: boolean): void;
  update(timeMs: number): void;
  dispose(): void;
}

export function createIslandScreenRig(reduceMotion = false, arrangement: HoloArrangement = HOLO_ARRANGEMENT): IslandScreenRig {
  const crt = makeSurface(CRT_W, CRT_H);
  const paneLayout = holoLayout(arrangement);
  const loupe = makeSurface(paneLayout.loupe.texW, paneLayout.loupe.texH);
  const tv = makeSurface(TV_W, TV_H);
  const map = makeSurface(MAP_W, MAP_H);
  const crtStatic = document.createElement('canvas'); crtStatic.width = CRT_W; crtStatic.height = CRT_H;
  const crtStaticCtx = crtStatic.getContext('2d')!;

  let cur: Applied | null = null;
  /** Narrow screens: the TV keeps only what must be read off the set, larger. */
  let compact = false;
  let lastTick = -Infinity;
  let lastMs = 0;
  const pulses: Pulse[] = [];

  const paintCrt = () => {
    const lang = getLang();
    const ctx = crtStaticCtx;
    pulses.length = 0;
    const bg = ctx.createLinearGradient(0, 0, 0, CRT_H);
    bg.addColorStop(0, '#1c6368'); bg.addColorStop(1, '#10373d');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, CRT_W, CRT_H); ctx.textAlign = 'left';

    const wx = 12; const wy = 10; const ww = CRT_W - 24; const wh = CRT_H - 44;
    ctx.fillStyle = '#c4c4bc'; ctx.fillRect(wx, wy, ww, wh);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(wx, wy, ww, 2); ctx.fillRect(wx, wy, 2, wh);
    ctx.fillStyle = '#40403c'; ctx.fillRect(wx, wy + wh - 2, ww, 2); ctx.fillRect(wx + ww - 2, wy, 2, wh);

    const discovered = cur?.opts.discoveredCrt === true;
    const diverted = cur?.opts.diverted === true;
    const tb = ctx.createLinearGradient(wx, 0, wx + ww, 0);
    tb.addColorStop(0, diverted ? '#6b3a08' : discovered ? '#0f5c4a' : '#0a1f6b');
    tb.addColorStop(1, diverted ? '#c98a32' : discovered ? '#2f9b83' : '#3a6fc0');
    ctx.fillStyle = tb; ctx.fillRect(wx + 4, wy + 4, ww - 8, 24);
    ctx.fillStyle = '#ffffff'; ctx.font = `bold 14px ${FONT}`; ctx.textBaseline = 'middle';
    ctx.fillText(fit(ctx, cur ? `${tr('TRACE RECORDER', 'GRABADORA DE RASTROS', lang)} // ${cur.dossier.projectName.toUpperCase()}` : 'GARDENOS', ww - 116), wx + 10, wy + 16);

    const cx = wx + 6; const cy = wy + 31; const cw = ww - 12; const ch = wh - 56;
    ctx.fillStyle = '#060d10'; ctx.fillRect(cx, cy, cw, ch);

    if (!cur) {
      ctx.fillStyle = B.reverseText; ctx.font = `600 16px ${SANS}`; ctx.textAlign = 'center';
      ctx.fillText(tr('Awaiting dossier', 'Esperando expediente', lang), cx + cw / 2, cy + ch / 2);
      ctx.textAlign = 'left';
    } else {
      const { dossier, graph } = cur;
      const badgeLabel = dossier.isDemo ? 'DEMO' : dossier.presetId ? 'SNAPSHOT' : 'ORIGINAL';
      // Provenance tag as a sunken Win95 field: Bone on Carbon, legible on any title-bar gradient.
      const bx = wx + ww - 94; const by = wy + 6; const bw = 84; const bh = 20;
      ctx.fillStyle = '#40403c'; ctx.fillRect(bx, by, bw, 1); ctx.fillRect(bx, by, 1, bh);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(bx, by + bh - 1, bw, 1); ctx.fillRect(bx + bw - 1, by, 1, bh);
      ctx.fillStyle = B.carbon; ctx.fillRect(bx + 1, by + 1, bw - 2, bh - 2);
      ctx.fillStyle = B.bone; ctx.font = `bold 12px ${FONT}`; ctx.textAlign = 'center';
      ctx.fillText(badgeLabel, bx + bw / 2, by + bh / 2 + 0.5); ctx.textAlign = 'left';

      const trk = activeTrack(dossier, cur.opts.activeTodoIndex ?? 0);
      // NEVER occlude the connected dependency graph with a screenshot — the graph stays live on the CRT.
      const counts = { known: dossier.knownTotalFiles, sampled: dossier.sampledFiles };
      if (graph) {
        drawRepoGraph(ctx, graph, counts, dossier.projectName, trk.path, cx, cy, cw, ch, pulses);
      } else {
        ctx.fillStyle = B.night; ctx.fillRect(cx, cy, cw, ch);
        ctx.fillStyle = B.bone; ctx.font = `600 19px ${SANS}`; ctx.textBaseline = 'top';
        ctx.fillText(fit(ctx, dossier.projectName, cw - 24), cx + 12, cy + 14);
        drawCountPairs(ctx, [
          { count: counts.known, qualifier: tr('known files', 'archivos conocidos', lang) },
          { count: counts.sampled, qualifier: tr('files sampled', 'archivos muestreados', lang) },
        ], cx + 12, cy + 44, cx + cw - 12, 13);
        ctx.fillStyle = B.bone; ctx.font = `13px ${LIT}`;
        wrapLines(ctx, dossier.primaryPiece.excerpt, cw - 24, 7).forEach((line, idx) => ctx.fillText(line, cx + 12, cy + 74 + idx * 20));
        ctx.textBaseline = 'middle';
      }
      ctx.fillStyle = '#181a18'; ctx.font = `11px ${FONT}`; ctx.textBaseline = 'middle';
      ctx.fillText(fit(ctx, `${dossier.graph.hubLabel || dossier.primaryPiece.path} · ${dossier.visitorName}`, ww - 20), wx + 10, wy + wh - 13);
    }

    ctx.fillStyle = diverted ? CHROME_DIVERTED : '#c0c0b8';
    ctx.fillRect(0, CRT_H - 28, CRT_W, 28);
    ctx.fillStyle = '#101010'; ctx.font = `bold 12px ${FONT}`; ctx.textBaseline = 'middle';
    // Status bar = the investigation state (left) and the one next action (right). The line is the real active trace line.
    const recLine = cur ? activeTrack(cur.dossier, cur.opts.activeTodoIndex ?? 0).lineNumber : undefined;
    const recovered = cur?.opts.discoveredTv === true;
    const barLabel = recovered
      ? tr('TRANSMISSION RECOVERED · CH-B', 'TRANSMISIÓN RECUPERADA · CANAL B', lang)
      : diverted
        ? tr('SIGNAL DIVERTED -> CHANNEL B (TV)', 'SEÑAL DESVIADA -> CANAL B (TV)', lang)
        : discovered ? (recLine ? tr(`TRACE LOCKED · LINE ${recLine}`, `RASTRO FIJADO · LÍNEA ${recLine}`, lang) : tr('TRACE LOCKED', 'RASTRO FIJADO', lang)) : tr('WAITING ON THE ISLAND', 'ESPERANDO EN LA ISLA', lang);
    const nextAction = !cur ? '' : recovered
      ? tr('Next: file it in the tunnel', 'Sigue: archívalo en el túnel', lang)
      : diverted ? tr('Next: tune the TV ->', 'Sigue: el televisor ->', lang)
        : discovered ? tr('Reading…', 'Leyendo…', lang) : tr('Next: come closer', 'Sigue: acércate', lang);
    ctx.font = `bold 12px ${FONT}`; ctx.textAlign = 'right';
    const nw = ctx.measureText(nextAction).width;
    ctx.fillText(nextAction, CRT_W - 12, CRT_H - 14); ctx.textAlign = 'left';
    ctx.fillText(fit(ctx, barLabel, CRT_W - 36 - nw), 12, CRT_H - 14);
  };

  const blitCrt = (timeMs: number) => {
    const ctx = crt.ctx;
    ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(crtStatic, 0, 0);
    if (pulses.length > 0) {
      const t = reduceMotion ? 0.35 : (timeMs / 1000) % 1;
      ctx.globalCompositeOperation = 'lighter';
      for (const p of pulses) {
        const beat = 0.5 + 0.5 * Math.sin(t * TAU);
        const glowR = p.r * (3.4 + beat * 1.2);
        const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, glowR);
        glow.addColorStop(0, withAlpha(B.lamp, 0.28 + beat * 0.22)); glow.addColorStop(1, withAlpha(B.lamp, 0));
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(p.x, p.y, glowR, 0, TAU); ctx.fill();
        ctx.strokeStyle = withAlpha(B.lamp, (1 - t) * 0.85); ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 4 + t * 15, 0, TAU); ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    crt.texture.needsUpdate = true;
  };

  // ---- The Trace Loupe (desk) and the Channel B transmission (TV) ----
  // One instrument, one job per region. The loupe magnifies the line (dominant numeral + the marker verbatim) and
  // carries the investigation dial (trace -> Channel B -> Kiro spec) with the one next action. Channel B carries what
  // the loupe does not: the line in place, what the file is wired to, and the labelled hypothesis.
  // Brand: Bone for observed values, Reverse text for labels and absence, Sky for references and rules, Lamp only for
  // the live thing (the current station, the marker line on the TV). Schibsted for words, Fragment Mono for literals.
  // The loupe is additive light over an edgeless smoked haze: its ground is black (no light), never a filled card.

  const text = (ctx: CanvasRenderingContext2D, value: string, x: number, y: number, maxW: number, font: string, color: string) => {
    ctx.fillStyle = color; ctx.font = font; ctx.fillText(fit(ctx, value, maxW), x, y);
  };
  /** Letter-spaced small label (instrument engraving). Falls back to plain text where canvas letterSpacing is missing. */
  const engraved = (ctx: CanvasRenderingContext2D, value: string, x: number, y: number, maxW: number, font: string, color: string, spacing = 2) => {
    const c = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
    const had = typeof c.letterSpacing === 'string';
    if (had) c.letterSpacing = `${spacing}px`;
    text(ctx, value, x, y, maxW, font, color);
    if (had) c.letterSpacing = '0px';
  };
  /** Observed: a solid Bone rail. Hypothesis: a broken rail. The same marks as the Dossier's evidence cards. */
  const rail = (ctx: CanvasRenderingContext2D, x: number, top: number, bottom: number, solid: boolean) => {
    ctx.fillStyle = solid ? B.bone : withAlpha(B.reverseText, 0.9);
    if (solid) { ctx.fillRect(x, top, 3, bottom - top); return; }
    for (let y = top; y < bottom; y += 9) ctx.fillRect(x, y, 3, Math.min(5, bottom - y));
  };
  const provenance = (dossier: ProjectDossier) => (dossier.isDemo ? 'DEMO' : dossier.presetId ? 'SNAPSHOT' : 'ORIGINAL');
  const lastSeen = (dossier: ProjectDossier, lang: 'en' | 'es') => {
    const c = cur?.commits[0];
    return c?.date ? tr(`last commit ${c.date}`, `último commit ${c.date}`, lang) : tr('No git history available', 'Sin historial git disponible', lang);
  };

  // Dial needle: eases between stations so a state change is seen, not just swapped.
  const DIAL_MS = 700;
  let dialFrom = -1; let dialTo = -1; let dialAt = -Infinity;
  const dialPos = (timeMs: number): number => {
    if (reduceMotion) return dialTo;
    const k = Math.min(1, Math.max(0, (timeMs - dialAt) / DIAL_MS));
    const e = 1 - (1 - k) ** 3;
    return dialFrom + (dialTo - dialFrom) * e;
  };
  const dialMoving = (timeMs: number) => !reduceMotion && timeMs - dialAt < DIAL_MS + TICK_MS;

  const paintLoupe = (timeMs: number) => {
    const lang = getLang();
    const { ctx, canvas } = loupe; const w = canvas.width; const h = canvas.height;
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.shadowBlur = 0;
    ctx.fillStyle = '#000000'; ctx.fillRect(0, 0, w, h);
    if (!cur) { loupe.texture.needsUpdate = true; return; }
    const { dossier, opts } = cur;
    const trk = activeTrack(dossier, opts.activeTodoIndex ?? 0);
    const station = deskStation(opts);
    const X0 = 100; const X1 = w - 100; const MX = 362;

    // Row 1: where the line lives (left), and the one thing to do now (right).
    const action = deskNextAction(station, lang);
    ctx.font = `500 21px ${SANS}`;
    const aw = Math.min(ctx.measureText(action).width, 420);
    ctx.textAlign = 'right'; text(ctx, action, X1, 50, aw + 2, `500 21px ${SANS}`, station === 1 || station === 2 ? B.lamp : B.reverseText); ctx.textAlign = 'left';
    text(ctx, trk.path, X0, 50, X1 - X0 - aw - 30, `22px ${LIT}`, B.sky);

    // The readout: the line number dominates; the marker sits beside it, verbatim.
    engraved(ctx, tr('LINE', 'LÍNEA', lang), X0, 90, 200, `600 15px ${SANS}`, B.sky, 3);
    engraved(ctx, `${trk.tag} · ${trk.idx + 1} ${tr('of', 'de', lang)} ${trk.total}`, MX, 90, X1 - MX, `600 15px ${SANS}`, B.sky, 3);
    const numeral = trk.lineNumber ? String(trk.lineNumber) : '—';
    let size = 112; ctx.font = `${size}px ${LIT}`;
    const nw = ctx.measureText(numeral).width; if (nw > MX - X0 - 30) { size = Math.floor(size * (MX - X0 - 30) / nw); ctx.font = `${size}px ${LIT}`; }
    ctx.shadowColor = withAlpha(B.lamp, 0.6); ctx.shadowBlur = 22;
    ctx.fillStyle = B.bone; ctx.fillText(numeral, X0 - 6, 186);
    ctx.shadowBlur = 0;
    ctx.fillStyle = withAlpha(B.sky, 0.5); ctx.fillRect(MX - 26, 74, 2, 122);
    ctx.font = `29px ${LIT}`;
    const mark = wrapLines(ctx, trk.excerpt, X1 - MX, 2);
    const my = mark.length > 1 ? 132 : 150;
    ctx.fillStyle = B.bone; mark.forEach((line, i) => ctx.fillText(line, MX, my + i * 38));
    text(ctx, `${provenance(dossier)} · ${lastSeen(dossier, lang)}`, MX, 200, X1 - MX, `400 17px ${SANS}`, B.reverseText);

    // The dial: three stations of the investigation. Reached = Bone, current = Lamp, still ahead = Reverse text.
    const yD = 236;
    const xs = [X0, (X0 + X1) / 2, X1];
    const pos = Math.min(2, Math.max(0, dialPos(timeMs)));
    const seg = Math.min(1, Math.floor(pos)); const f = pos - seg;
    const nx = xs[seg] + (xs[Math.min(2, seg + 1)] - xs[seg]) * f;
    ctx.fillStyle = withAlpha(B.bone, 0.85); ctx.fillRect(X0, yD - 1, Math.max(0, nx - X0), 2);
    ctx.fillStyle = withAlpha(B.reverseText, 0.45);
    for (let x = nx + 10; x < X1 - 8; x += 14) ctx.fillRect(x, yD - 1, 7, 2);
    const tasks = kiroTaskCount(dossier);
    const stations: Array<{ label: string; sub: string }> = [
      { label: tr('TRACE', 'RASTRO', lang), sub: station >= 0 && trk.lineNumber ? tr(`locked · line ${trk.lineNumber}`, `fijado · línea ${trk.lineNumber}`, lang) : '' },
      { label: tr('CHANNEL B', 'CANAL B', lang), sub: station >= 2 ? tr('recovered', 'recuperado', lang) : station === 1 ? tr('signal sent', 'señal enviada', lang) : '' },
      { label: tr('KIRO SPEC', 'SPEC DE KIRO', lang), sub: station >= 2 ? tr(`${tasks} tasks drafted · not run`, `${tasks} tareas redactadas · sin ejecutar`, lang) : '' },
    ];
    stations.forEach((s, i) => {
      const reached = station === 3 || i < station; const current = i === station;
      const x = xs[i];
      if (current) {
        ctx.fillStyle = withAlpha(B.lamp, 0.35); ctx.beginPath(); ctx.arc(x, yD, 15, 0, TAU); ctx.fill();
        ctx.fillStyle = B.lamp; ctx.beginPath(); ctx.arc(x, yD, 8, 0, TAU); ctx.fill();
      } else if (reached) {
        ctx.fillStyle = B.bone; ctx.beginPath(); ctx.arc(x, yD, 7, 0, TAU); ctx.fill();
      } else {
        ctx.strokeStyle = withAlpha(B.reverseText, 0.7); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, yD, 6, 0, TAU); ctx.stroke();
      }
      ctx.textAlign = i === 0 ? 'left' : i === 1 ? 'center' : 'right';
      const lx = i === 0 ? x - 8 : i === 2 ? x + 8 : x;
      engraved(ctx, s.label, lx, yD + 34, 260, `600 16px ${SANS}`, current ? B.lamp : reached ? B.bone : B.reverseText, 3);
      if (s.sub) text(ctx, s.sub, lx, yD + 58, 300, `400 17px ${SANS}`, current ? B.bone : B.reverseText);
    });
    ctx.textAlign = 'left';
    // The needle rides above the track while it travels to the current station.
    if (station >= 0 && station <= 2) {
      ctx.fillStyle = B.lamp; ctx.beginPath(); ctx.moveTo(nx - 8, yD - 26); ctx.lineTo(nx + 8, yD - 26); ctx.lineTo(nx, yD - 16); ctx.closePath(); ctx.fill();
    }
    loupe.texture.needsUpdate = true;
  };

  /**
   * The map plate, beside the monitor: what the CRT graph is for, and the repository's real structure in numbers.
   * One focal number (the whole inventory), then the map's own counts under it, each in words that say what was
   * counted. A value that was not measured reads as "not read", never 0. The key glyphs match the CRT's marks.
   */
  const paintMap = () => {
    const lang = getLang();
    const { ctx, canvas } = map; const w = canvas.width; const h = canvas.height;
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.shadowBlur = 0;
    ctx.fillStyle = '#000000'; ctx.fillRect(0, 0, w, h);
    if (!cur) { map.texture.needsUpdate = true; return; }
    const { dossier, opts } = cur;
    const trk = activeTrack(dossier, opts.activeTodoIndex ?? 0);
    const m = repoMapMetrics(dossier, trk.path);
    const X0 = 44; const X1 = w - 44; const W = X1 - X0;
    const absent = tr('not read in this scan', 'no leído en esta lectura', lang);

    ctx.fillStyle = B.bone; ctx.font = `600 38px ${SANS}`;
    ctx.fillText(fit(ctx, tr('Your repository, mapped.', 'Tu repositorio, en un mapa.', lang), W), X0, 74);
    ctx.font = `400 20px ${SANS}`; ctx.fillStyle = B.reverseText;
    wrapLines(ctx, tr(
      'The screen beside this draws its files as points and the imports between them as lines: how big the codebase is, and what holds it together.',
      'La pantalla de al lado dibuja sus archivos como puntos y los imports entre ellos como líneas: cuánto mide el código y qué lo mantiene unido.', lang), W, 3)
      .forEach((l, i) => ctx.fillText(l, X0, 112 + i * 27));

    // The focal number: the whole inventory.
    const totalTxt = m.total === null ? '—' : m.total.toLocaleString(lang === 'es' ? 'es' : 'en');
    ctx.font = `92px ${LIT}`; ctx.fillStyle = B.bone; ctx.fillText(totalTxt, X0 - 4, 284);
    const tw = ctx.measureText(totalTxt).width;
    ctx.font = `500 21px ${SANS}`; ctx.fillStyle = B.bone;
    const totalWords = m.total === null ? tr('files: the source gave no listing', 'archivos: la fuente no dio un listado', lang)
      : m.totalIsFloor ? tr('files at least, in the repository', 'archivos como mínimo, en el repositorio', lang)
        : tr('files in the repository', 'archivos en el repositorio', lang);
    wrapLines(ctx, totalWords, Math.max(120, X1 - X0 - tw - 18), 2).forEach((l, i) => ctx.fillText(l, X0 + tw + 16, 254 + i * 26));
    ctx.fillStyle = withAlpha(B.sky, 0.45); ctx.fillRect(X0, 312, W, 1);

    // The map's own counts. Each row: number (mono) and what it counts (sans), with the qualifier that keeps it honest.
    const row = (y: number, value: number | null, words: string, note: string, glyph?: 'linked' | 'hollow') => {
      const v = value === null ? '—' : String(value);
      ctx.font = `44px ${LIT}`; ctx.fillStyle = value === null ? B.reverseText : B.bone; ctx.fillText(v, X0, y);
      let lx = X0 + Math.max(96, ctx.measureText(v).width + 18);
      if (glyph) {
        ctx.fillStyle = B.sky; ctx.strokeStyle = B.sky; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.arc(lx + 8, y - 14, 7, 0, TAU); if (glyph === 'linked') ctx.fill(); else ctx.stroke();
        lx += 26;
      }
      text(ctx, words, lx, y - 14, X1 - lx, `500 21px ${SANS}`, B.bone);
      text(ctx, value === null ? absent : note, lx, y + 10, X1 - lx, `400 17px ${SANS}`, B.reverseText);
    };
    let y = 372;
    row(y, m.mapped, tr('files on the map', 'archivos en el mapa', lang),
      m.read === null ? absent : tr(`a sample chosen per folder · ${m.read} read`, `una muestra por carpeta · ${m.read} leídos`, lang)); y += 74;
    row(y, m.relationships, tr('import links found', 'imports encontrados', lang), tr('between files on the map', 'entre archivos del mapa', lang)); y += 74;
    row(y, m.connected, tr('connected files', 'archivos conectados', lang), tr('at least one import link', 'con al menos un import', lang), 'linked'); y += 74;
    row(y, m.isolated, tr('isolated files', 'archivos aislados', lang), tr('no link found here; not proof it is unused', 'sin enlace aquí; no prueba que no se use', lang), 'hollow'); y += 74;
    row(y, m.markers, tr('unfinished-work markers', 'marcas de trabajo pendiente', lang), tr('TODO and FIXME lines read in the code', 'líneas TODO y FIXME leídas en el código', lang)); y += 56;

    // The traced file, named with the same Lamp ring it wears on the graph.
    ctx.fillStyle = withAlpha(B.sky, 0.45); ctx.fillRect(X0, y - 26, W, 1);
    ctx.fillStyle = B.lamp; ctx.beginPath(); ctx.arc(X0 + 8, y, 5, 0, TAU); ctx.fill();
    ctx.strokeStyle = B.lamp; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(X0 + 8, y, 9, 0, TAU); ctx.stroke();
    text(ctx, m.tracedNodeId ? trk.path : tr(`${trk.path} · not on the map`, `${trk.path} · fuera del mapa`, lang), X0 + 28, y + 7, W - 28, `20px ${LIT}`, B.bone);
    text(ctx, tr('the file the trace was found in', 'el archivo donde se halló el rastro', lang), X0 + 28, y + 33, W - 28, `400 17px ${SANS}`, B.reverseText);
    map.texture.needsUpdate = true;
  };

  /** Frame time when Channel B was tuned: the vertical-hold roll and the snow settle over TUNE_MS from here. */
  let tuneStart = -Infinity;
  const TUNE_MS = 1500;
  /** After the roll settles, the picture lands with one soft flash (the lock), then holds. */
  const LOCK_MS = 420;

  /** Analog snow, deterministic per tick so it never strobes per frame. `amount` 0..1. */
  const snow = (ctx: CanvasRenderingContext2D, timeMs: number, amount: number) => {
    let seed = reduceMotion ? 7 : (Math.imul(Math.floor(timeMs / TICK_MS), 2654435761) >>> 0) || 7;
    const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const n = Math.round(300 * amount);
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = withAlpha(B.reverseText, (0.05 + rnd() * 0.14) * Math.min(1, amount * 1.6));
      ctx.fillRect(rnd() * TV_W, rnd() * TV_H, 1 + rnd() * 3, 1);
    }
  };
  /** A key cap and its word, as on the island's E cue. Returns the right edge. */
  const keyHint = (ctx: CanvasRenderingContext2D, key: string, word: string, x: number, y: number, color: string, align: 'left' | 'right' = 'left'): number => {
    ctx.font = `14px ${LIT}`; const kw = ctx.measureText(key).width + 12;
    ctx.font = `400 16px ${SANS}`; const ww = ctx.measureText(word).width;
    const left = align === 'left' ? x : x - kw - 8 - ww;
    ctx.strokeStyle = withAlpha(B.bone, 0.55); ctx.lineWidth = 1; ctx.strokeRect(left + 0.5, y - 15.5, kw - 1, 21);
    ctx.textAlign = 'left';
    text(ctx, key, left + 6, y, kw, `14px ${LIT}`, B.bone);
    text(ctx, word, left + kw + 8, y, ww + 2, `400 16px ${SANS}`, color);
    return left + kw + 8 + ww;
  };

  /**
   * The recovered transmission, and what to do with it.
   * Top: the evidence (file:line, the marker verbatim, what the file is wired to in the sampled import graph).
   * Below: the steps the visitor can actually take now, in order, each with its key: the evidence is in the dossier
   * (done), Tab reads the code around it and its links, R decides whether this line goes into the Kiro spec (shown as
   * its state), then the record is filed in the tower tunnel. E steps to the next marker when there is more than one.
   * The hypothesis is not painted here: it lives in the dossier and the closing record, labelled unconfirmed.
   * `compact` (narrow screens) keeps only what must be read from the set, at a larger size.
   */
  const paintTvContent = (ctx: CanvasRenderingContext2D, lang: 'en' | 'es') => {
    if (!cur) return;
    const { dossier, opts } = cur;
    const trk = activeTrack(dossier, opts.activeTodoIndex ?? 0);
    const todo = dossier.todos?.[trk.idx];
    const big = compact;
    ctx.fillStyle = B.night; ctx.fillRect(0, 0, TV_W, TV_H);
    ctx.fillStyle = withAlpha(B.sky, 0.035);
    for (let y = 0; y < TV_H; y += 4) ctx.fillRect(0, y, TV_W, 1);

    // Slate: the channel and its state. The Kiro switch lives in the steps below, as step 3.
    ctx.textAlign = 'left';
    engraved(ctx, tr('CHANNEL B', 'CANAL B', lang), 24, 36, 200, `600 ${big ? 18 : 15}px ${SANS}`, B.bone, 3);
    ctx.textAlign = 'right';
    text(ctx, tr(`from the desk · line ${trk.lineNumber ?? '—'}`, `desde la mesa · línea ${trk.lineNumber ?? '—'}`, lang), TV_W - 24, 36, 260, `400 ${big ? 18 : 15}px ${SANS}`, B.reverseText);
    ctx.textAlign = 'left';
    ctx.fillStyle = withAlpha(B.sky, 0.4); ctx.fillRect(24, 48, TV_W - 48, 1);

    // A. The evidence: where, and the marker line itself on a Lamp bar.
    let y = big ? 84 : 78;
    text(ctx, trackRef(trk), 24, y, TV_W - 48, `${big ? 24 : 17}px ${LIT}`, B.sky);
    y += big ? 36 : 28;
    ctx.font = `${big ? 23 : 18}px ${LIT}`;
    const mark = wrapLines(ctx, trk.excerpt, TV_W - 76, 2);
    const lh = big ? 30 : 24;
    ctx.fillStyle = withAlpha(B.lamp, 0.2); ctx.fillRect(20, y - lh + 6, TV_W - 40, mark.length * lh + 4);
    ctx.fillStyle = B.lamp; ctx.fillRect(20, y - lh + 6, 3, mark.length * lh + 4);
    ctx.fillStyle = B.bone; mark.forEach((l, i) => ctx.fillText(l, 36, y + i * lh));
    y += (mark.length - 1) * lh + (big ? 34 : 30);

    // What it is wired to, said plainly (full mode only; on a narrow screen the dossier carries it).
    if (!big) {
      const rel = graphRelation(cur.graph, trk.path);
      const relText = rel
        ? [
          tr(`Reaches ${rel.imports} sampled ${rel.imports === 1 ? 'module' : 'modules'}`, `Llega a ${rel.imports} ${rel.imports === 1 ? 'módulo' : 'módulos'} de la muestra`, lang),
          rel.importedBy > 0 ? tr(`imported by ${rel.importedBy}`, `lo importan ${rel.importedBy}`, lang) : tr('imported by none', 'nadie lo importa', lang),
          rel.isHub ? tr('the hub', 'el centro', lang) : '',
        ].filter(Boolean).join(' · ')
        : tr('Not in the sampled graph: no import links observed.', 'Fuera del grafo muestreado: sin importaciones observadas.', lang);
      rail(ctx, 24, y - 16, y + 6, true);
      text(ctx, relText, 38, y, TV_W - 62, `500 16px ${SANS}`, rel ? B.bone : B.reverseText);
      y += 30;
    }

    // B. What to do now: a real sequence, so it is numbered by its keys. Done = Bone tick; the live switch = Lamp.
    ctx.fillStyle = withAlpha(B.sky, 0.4); ctx.fillRect(24, y - 14, TV_W - 48, 1);
    y += big ? 18 : 12;
    const inKiro = !dossier.selectedTodoIds || dossier.selectedTodoIds.includes(todo?.id ?? '');
    const size = big ? 21 : 16; const step = big ? 34 : 26;
    const steps: Array<{ key: string; word: string; color: string }> = [
      { key: '✓', word: tr('Evidence recovered · in your dossier', 'Evidencia recuperada · en tu expediente', lang), color: B.bone },
      { key: 'Tab', word: big ? tr('Details in the dossier', 'Detalles en el expediente', lang)
        : todo?.contextSnippet ? tr('Read the code around it and its links', 'Lee el código de alrededor y sus enlaces', lang)
          : tr('Read the evidence, its links and the hypothesis', 'Lee la evidencia, sus enlaces y la hipótesis', lang), color: B.bone },
      { key: 'R', word: inKiro
        ? (big ? tr('In the Kiro spec · R leaves it out', 'En el spec de Kiro · R lo saca', lang) : tr('In the Kiro spec · press R to leave it out', 'En el spec de Kiro · pulsa R para sacarlo', lang))
        : (big ? tr('Left out of the Kiro spec · R adds it', 'Fuera del spec de Kiro · R lo añade', lang) : tr('Left out of the Kiro spec · press R to add it', 'Fuera del spec de Kiro · pulsa R para añadirlo', lang)), color: inKiro ? B.lamp : B.reverseText },
      { key: '→', word: tr('Then file the record in the tower tunnel', 'Después, archívalo en el túnel de la torre', lang), color: B.bone },
    ];
    if (trk.total > 1 && !big) steps.push({ key: 'E', word: tr(`Next marker (${trk.idx + 1} of ${trk.total})`, `Siguiente marca (${trk.idx + 1} de ${trk.total})`, lang), color: B.reverseText });
    for (const s of steps) {
      if (y > TV_H - 8) break;
      const glyph = s.key === '✓' || s.key === '→';
      if (glyph) text(ctx, s.key, 30, y, 30, `600 ${size + 2}px ${SANS}`, s.key === '✓' ? B.bone : B.sky);
      else {
        ctx.font = `${size - 2}px ${LIT}`; const kw = ctx.measureText(s.key).width + 12;
        ctx.strokeStyle = withAlpha(B.bone, 0.6); ctx.lineWidth = 1; ctx.strokeRect(24.5, y - size + 1.5, kw - 1, size + 6);
        text(ctx, s.key, 30, y, kw, `${size - 2}px ${LIT}`, B.bone);
      }
      text(ctx, s.word, big ? 92 : 76, y, TV_W - (big ? 112 : 96), `${s.color === B.lamp ? 600 : 400} ${size}px ${SANS}`, s.color);
      y += step;
    }
    ctx.textAlign = 'left';
  };

  const paintTv = (timeMs: number) => {
    const lang = getLang();
    const ctx = tv.ctx;
    const t = reduceMotion ? 0 : timeMs / 1000;
    ctx.globalCompositeOperation = 'source-over'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.globalAlpha = 1;
    ctx.fillStyle = B.night; ctx.fillRect(0, 0, TV_W, TV_H);

    // 1. Standby: nothing is broadcasting yet.
    if (!cur || (!cur.opts.diverted && !cur.opts.discoveredTv)) {
      snow(ctx, timeMs, 1);
      ctx.fillStyle = withAlpha(B.sky, 0.05); ctx.fillRect(0, ((t * 38) % (TV_H + 40)) - 20, TV_W, 18);
      engraved(ctx, tr('CHANNEL B · NO SIGNAL', 'CANAL B · SIN SEÑAL', lang), 24, TV_H - 22, TV_W - 48, `600 14px ${SANS}`, B.reverseText, 3);
      tv.texture.needsUpdate = true;
      return;
    }
    // 2. Incoming: the desk has sent something; the set holds it until the visitor tunes in.
    if (!cur.opts.discoveredTv) {
      snow(ctx, timeMs, 0.55);
      ctx.fillStyle = withAlpha('#000000', 0.35); ctx.fillRect(0, ((t * 140) % (TV_H + 60)) - 30, TV_W, 26);
      const trk = activeTrack(cur.dossier, cur.opts.activeTodoIndex ?? 0);
      ctx.textAlign = 'center';
      engraved(ctx, tr('CHANNEL B', 'CANAL B', lang), TV_W / 2 + 10, 124, TV_W - 60, `600 15px ${SANS}`, B.sky, 4);
      ctx.fillStyle = B.bone; ctx.font = `600 32px ${SANS}`; ctx.fillText(tr('Incoming from the desk', 'Llega desde la mesa', lang), TV_W / 2, 176);
      text(ctx, trackRef(trk), TV_W / 2, 210, TV_W - 60, `${compact ? 22 : 16}px ${LIT}`, B.sky);
      ctx.textAlign = 'left';
      // What E will do, said before it is pressed (the HUD prompt repeats it when the visitor is at the set).
      ctx.font = `14px ${LIT}`; const ekw = ctx.measureText('E').width + 12;
      ctx.font = `400 ${compact ? 21 : 17}px ${SANS}`;
      const tuneWord = tr('at the set tunes it in', 'junto al televisor la sintoniza', lang);
      const tuneW = ekw + 10 + ctx.measureText(tuneWord).width;
      keyHint(ctx, 'E', '', TV_W / 2 - tuneW / 2, 262, B.bone);
      text(ctx, tuneWord, TV_W / 2 - tuneW / 2 + ekw + 10, 262, TV_W - 60, `400 ${compact ? 21 : 17}px ${SANS}`, B.bone);
      // The live dot beside the channel name is the signal cue; the E line above says what tuning will take.
      const on = reduceMotion || Math.floor(t * 2.4) % 2 === 0;
      ctx.fillStyle = on ? B.lamp : withAlpha(B.lamp, 0.3); ctx.beginPath(); ctx.arc(TV_W / 2 - 66, 119, 5, 0, TAU); ctx.fill();
      tv.texture.needsUpdate = true;
      return;
    }
    // 3. Tuning: the picture rolls in vertically and the snow clears. 4. Lock: one soft flash. 5. The transmission holds.
    const since = timeMs - tuneStart;
    const k = reduceMotion ? 1 : Math.min(1, Math.max(0, since / TUNE_MS));
    if (k < 1) {
      const e = 1 - (1 - k) * (1 - k);
      const roll = ((1 - e) * TV_H * 1.6) % TV_H;
      ctx.save(); ctx.translate(0, roll); paintTvContent(ctx, lang); ctx.translate(0, -TV_H); paintTvContent(ctx, lang); ctx.restore();
      ctx.fillStyle = '#000000'; ctx.globalAlpha = 0.55 * (1 - e); ctx.fillRect(0, roll - 10, TV_W, 20); ctx.globalAlpha = 1;
      snow(ctx, timeMs, (1 - e) * 1.2);
    } else {
      paintTvContent(ctx, lang);
      const lock = reduceMotion ? 1 : (since - TUNE_MS) / LOCK_MS;
      if (lock < 1) { ctx.fillStyle = withAlpha(B.bone, 0.2 * (1 - lock)); ctx.fillRect(0, 0, TV_W, TV_H); }
    }
    tv.texture.needsUpdate = true;
  };

  let disposed = false;
  const repaint = () => { paintCrt(); blitCrt(lastMs); paintLoupe(lastMs); paintMap(); paintTv(lastMs); };
  repaint();
  // Canvas text does not swap fonts by itself: paint again once the brand faces are usable.
  void whenBrandFontsReady().then(() => { if (!disposed) repaint(); });

  return {
    crtTexture: crt.texture,
    loupeTexture: loupe.texture,
    mapTexture: map.texture,
    tvTexture: tv.texture,
    applyDossier(dossier, optsOrCrt, discoveredTv) {
      const opts: ScreenApplyOpts = typeof optsOrCrt === 'boolean'
        ? { discoveredCrt: optsOrCrt, diverted: false, discoveredTv: discoveredTv === true, activeTodoIndex: dossier.activeTodoIndex }
        : { discoveredCrt: optsOrCrt.discoveredCrt === true, diverted: optsOrCrt.diverted === true, discoveredTv: optsOrCrt.discoveredTv === true, activeTodoIndex: optsOrCrt.activeTodoIndex ?? dossier.activeTodoIndex, verdict: optsOrCrt.verdict ?? null };
      // The project image now lives in the Dossier only; the desk panes carry no media.
      if (opts.discoveredTv && !cur?.opts.discoveredTv) tuneStart = lastMs;
      const station = deskStation(opts);
      if (station !== dialTo) { dialFrom = cur ? dialPos(lastMs) : station; dialTo = station; dialAt = lastMs; }
      cur = { dossier, opts, graph: readGraph(dossier), commits: readCommits(dossier), reentry: readReentry(dossier) };
      repaint();
    },
    setCompact(on) { if (on === compact) return; compact = on; paintTv(lastMs); },
    update(timeMs) {
      lastMs = timeMs;
      if (reduceMotion || timeMs - lastTick < TICK_MS) return;
      lastTick = timeMs;
      if (pulses.length > 0) blitCrt(timeMs);
      if (dialMoving(timeMs)) paintLoupe(timeMs);
      paintTv(timeMs);
    },
    dispose() {
      disposed = true; cur = null;
      for (const s of [crt, loupe, map, tv]) s.texture.dispose();
    },
  };
}