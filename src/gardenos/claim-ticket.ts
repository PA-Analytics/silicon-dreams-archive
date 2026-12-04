import type { ProjectDossier } from './ingest.ts';
import type { StoryEngine } from './story.ts';
import { getLang, tr, type Lang } from './i18n.ts';

/**
 * Claim Ticket (Carbon Copy) receipt rendering: DOM only, no three.js, so tests can run it.
 * It presents the same Recovery Dossier data in the receipt reading order of
 * docs/brand/identity-packet/CLAIM-TICKET.md. Every value comes from the dossier; nothing is invented:
 * - accession: the newest commit hash, or an explicit "No git history available".
 * - days dormant: computed now from the newest dossier date (live, never the proof's 113).
 * - unfinished work: the dossier's TODO tracks with their real Kiro selection.
 */

export type Provenance = 'ORIGINAL' | 'SNAPSHOT' | 'DEMO';

export interface TicketFacts {
  title: string;
  slug: string | null;
  accession: string | null;
  daysDormant: number | null;
  lastCommit: string | null;
  sourceLabel: string;
  sourceValue: string;
  provenance: Provenance;
}

export interface TicketSlots {
  title: HTMLElement;
  accessions: HTMLElement[];
  meta: HTMLElement;
  workCount: HTMLElement;
  todos: HTMLElement;
}

type TicketStory = Pick<StoryEngine, 'isTodoSelected'>;

const DAY_MS = 86_400_000;
const MONTHS: Record<Lang, string[]> = {
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  es: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'],
};

/** Accepts the two date shapes the dossier carries: ISO `YYYY-MM-DD…` and `formatShortDate` output (`4 Aug 2026`). UTC. */
export function parseDossierDate(value: string | null | undefined): number | null {
  if (!value) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (iso) return Date.UTC(+iso[1], +iso[2] - 1, +iso[3]);
  const short = /^(\d{1,2}) ([A-Za-z]{3}) (\d{4})$/.exec(value.trim());
  if (short) {
    const month = MONTHS.en.findIndex((m) => m.toLowerCase() === short[2].toLowerCase());
    if (month >= 0) return Date.UTC(+short[3], month, +short[1]);
  }
  return null;
}

export function formatTicketDate(ms: number, lang: Lang = getLang()): string {
  const d = new Date(ms);
  return `${d.getUTCDate()} ${MONTHS[lang][d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Whole days from the newest known date to `nowMs`; never negative. */
export function daysDormant(newestMs: number | null, nowMs: number): number | null {
  if (newestMs === null || !Number.isFinite(newestMs)) return null;
  return Math.max(0, Math.floor((nowMs - newestMs) / DAY_MS));
}

/** "Trading Lab (boundary)" -> title + slug. GitHub repos use owner/repo from the source label as slug. */
export function splitProjectName(d: Pick<ProjectDossier, 'projectName' | 'origin' | 'sourceLabel'>): { title: string; slug: string | null } {
  const m = /^(.*\S)\s*(\([^()]+\))$/.exec(d.projectName.trim());
  if (m) return { title: m[1], slug: m[2] };
  if (d.origin === 'GitHub') {
    const full = d.sourceLabel.split('·').pop()?.trim() ?? '';
    if (full && full.toLowerCase() !== d.projectName.trim().toLowerCase()) return { title: d.projectName, slug: full };
  }
  return { title: d.projectName, slug: null };
}

export function provenanceOf(d: Pick<ProjectDossier, 'isDemo' | 'presetId'>): Provenance {
  return d.isDemo ? 'DEMO' : d.presetId ? 'SNAPSHOT' : 'ORIGINAL';
}

/** The provenance tag as a word for the issuer line ("Issued by Vera · … · Snapshot"): text, not a boxed tag. */
export function provenanceWords(p: Provenance, lang: Lang = getLang()): string {
  return p === 'DEMO' ? tr('Synthetic demo', 'Demo sintética', lang)
    : p === 'SNAPSHOT' ? tr('Snapshot', 'Instantánea', lang)
      : tr('Original', 'Original', lang);
}

/**
 * Evidence provenance line: archetype · provenance tag · codename, and nothing else.
 * The login's "Demo" origin and the story pace are not provenance and never print here (DEMO is reserved for the
 * synthetic sentinel-lab). A bundled snapshot names its codename and the accession it was taken at.
 */
export function provenanceLine(d: Pick<ProjectDossier, 'archetypeLabel' | 'isDemo' | 'presetId' | 'sourceLabel' | 'commits'>): string {
  const tag = provenanceOf(d);
  let source = d.sourceLabel.trim();
  if (tag === 'SNAPSHOT') {
    const codename = (source.split('·').pop() ?? source).replace(/\s*\(real codebase\)\s*$/i, '').trim();
    const hash = d.commits[0]?.hash?.slice(0, 7);
    source = hash ? `${codename} @ ${hash}` : codename;
  }
  return [d.archetypeLabel, tag, source].filter(Boolean).join(' · ');
}

export function ticketFacts(d: ProjectDossier, nowMs: number, lang: Lang = getLang()): TicketFacts {
  const { title, slug } = splitProjectName(d);
  const head = d.commits[0];
  const commitMs = parseDossierDate(head?.date);
  const newestMs = [commitMs, parseDossierDate(d.newestDate)].filter((v): v is number => v !== null).sort((a, b) => b - a)[0] ?? null;
  const provenance = provenanceOf(d);
  const sourceLabel = provenance === 'DEMO' ? tr('Demo dataset', 'Datos de demo', lang)
    : provenance === 'SNAPSHOT' ? tr('Bundled snapshot', 'Instantánea incluida', lang)
      : d.origin === 'GitHub' ? tr('Public repository', 'Repositorio público', lang)
        : tr('Local folder', 'Carpeta local', lang);
  return {
    title,
    slug,
    accession: head?.hash || null,
    daysDormant: daysDormant(newestMs, nowMs),
    lastCommit: commitMs !== null ? formatTicketDate(commitMs, lang) : null,
    sourceLabel,
    sourceValue: tr(`${d.knownTotalFiles} files`, `${d.knownTotalFiles} archivos`, lang),
    provenance,
  };
}

/** The visible TODO label for the narrow layout: the observed excerpt without its comment marker and tag. */
export function todoLabel(excerpt: string, tag: string): string {
  const cleaned = excerpt.replace(/^\s*(?:\/\/+|#+|\/\*+|--|<!--|[-*])\s*/, '').replace(new RegExp(`^${tag}\\b[:\\s-]*`), '').replace(/\s*(?:\*\/|-->)\s*$/, '').trim();
  return cleaned || excerpt.trim();
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};

const hidden = (node: HTMLElement) => { node.setAttribute('aria-hidden', 'true'); return node; };

function accessionNodes(accession: string | null, lang: Lang): HTMLElement[] {
  const sr = el('span', tr('Accession number', 'Número de registro', lang), 'sr');
  if (!accession) return [sr, hidden(el('span', '№ —', 'tkNo')), el('span', tr('No git history available', 'Sin historial git disponible', lang), 'sr')];
  return [sr, hidden(el('span', '№', 'tkNo')), el('code', accession, 'tkHash')];
}

export function renderTicketReceipt(
  slots: TicketSlots,
  d: ProjectDossier,
  story: TicketStory,
  onToggleKiro: (todoId: string) => void,
  nowMs = Date.now(),
  lang: Lang = getLang(),
  focusTodoId?: string,
): TicketFacts {
  const facts = ticketFacts(d, nowMs, lang);

  const name = el('span', facts.title, 'tkName');
  slots.title.replaceChildren(name);
  if (facts.slug) slots.title.append(' ', el('span', facts.slug, 'tkSlug'));
  slots.title.dataset.long = String(facts.title.length > 16);

  for (const slot of slots.accessions) slot.replaceChildren(...accessionNodes(facts.accession, lang));

  const column = (label: string, value: string | null, missing: string) => {
    const cell = el('div', '', 'tkMetaCell');
    cell.append(el('dt', label), value !== null ? el('dd', value) : el('dd', missing, 'tkMissing'));
    return cell;
  };
  slots.meta.replaceChildren(
    column(tr('Days dormant', 'Días inactivos', lang), facts.daysDormant !== null ? String(facts.daysDormant) : null, tr('No date available', 'Sin fecha disponible', lang)),
    column(tr('Last commit', 'Último commit', lang), facts.lastCommit, tr('No git history available', 'Sin historial git disponible', lang)),
    column(facts.sourceLabel, facts.sourceValue, ''),
  );

  const todos = d.todos ?? [];
  const selected = todos.filter((t) => story.isTodoSelected(t.id)).length;
  slots.workCount.textContent = todos.length ? tr(`${selected} in Kiro spec`, `${selected} en el spec de Kiro`, lang) : '';
  if (todos.length === 0) {
    slots.todos.replaceChildren(el('li', tr('No TODO/FIXME marker found in sampled code files.', 'No se encontró ninguna marca TODO/FIXME en los archivos muestreados.', lang), 'tkMissing'));
  } else {
    slots.todos.replaceChildren(...todos.map((t) => {
      const item = el('li', '', 'tkTodo');
      const label = el('label');
      const box = el('input');
      box.type = 'checkbox';
      box.checked = story.isTodoSelected(t.id);
      box.dataset.todoId = t.id;
      box.onchange = () => onToggleKiro(t.id);
      // One type rule on every width: the task as prose, then "TODO · path:line" as mono data. The verbatim line stays in the evidence.
      const text = el('span', '', 'tkTodoText');
      const where = el('code', '', 'tkTodoRef');
      where.append(el('span', `${t.tag} · `, 'tkTodoTag'), `${t.path}:${t.lineNumber}`);
      text.append(el('span', todoLabel(t.excerpt, t.tag), 'tkTodoLabel'), where);
      label.append(box, text);
      item.append(label);
      return item;
    }));
  }
  if (focusTodoId && typeof CSS !== 'undefined') slots.todos.querySelector<HTMLInputElement>(`input[data-todo-id="${CSS.escape(focusTodoId)}"]`)?.focus({ preventScroll: true });
  return facts;
}
