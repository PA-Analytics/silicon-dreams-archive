import type { ProjectDossier } from './ingest.ts';
import type { StoryEngine } from './story.ts';
import { getLang, tr, type Lang } from './i18n.ts';
import { importRelation } from './repo-map.ts';

/**
 * Recovery Dossier evidence rendering (DOM only, no three.js), kept apart from main.ts so tests can run it.
 * Three fields stay distinct (steering A2):
 * - Observed: `.dosEv.dosEvObs` (solid rail), only what was read, with its path:line reference.
 * - Hypothesis (unconfirmed): `.dosEv.dosEvHyp` (hatched rail), same body size, placed after the fact that led to it.
 * - Creator note: rendered into its own slot outside the evidence grid, never with an evidence class.
 */
export interface EvidenceSlots {
  grid: HTMLElement;
  creator: HTMLElement;
  /** Claim Ticket "Re-entry notes" panel. When present, launch/test/env/next steps render here instead of the grid. */
  reentry?: HTMLElement;
}

type EvidenceStory = Pick<StoryEngine, 'creatorNote'>;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = ''): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (cls) node.className = cls;
  return node;
};

const ref = (path: string, line?: number) => (line ? `${path}:${line}` : path);

/**
 * The block already prints the path:line and the verbatim excerpt, so the factual sentence drops its own leading
 * `path:line` and a `contains "<excerpt>"` clause that only restates them. Nothing is added or reworded; if stripping
 * would leave nothing, the original sentence is kept.
 */
export function factAfterReference(fact: string, reference: string, excerpt: string): string {
  const text = fact.trim();
  if (!text.startsWith(reference)) return text;
  let rest = text.slice(reference.length).trim();
  const quoted = /^contains\s+"([^"]*)"\s*[;.,]?\s*/.exec(rest);
  if (quoted && excerpt.includes(quoted[1].trim())) rest = rest.slice(quoted[0].length);
  if (!rest) return text;
  return rest.charAt(0).toUpperCase() + rest.slice(1);
}

function evidenceBlock(kind: 'observed' | 'hypothesis', label: string, parts: { reference?: string; excerpt?: string; body?: string }): HTMLElement {
  const block = el('section', '', kind === 'observed' ? 'dosEv dosEvObs' : 'dosEv dosEvHyp');
  block.append(el('h4', label, 'dosEvLabel'));
  if (parts.reference) block.append(el('code', parts.reference, 'dosPath'));
  if (parts.excerpt) block.append(el('pre', parts.excerpt, 'dosExcerpt'));
  if (parts.body) block.append(el('p', parts.body, 'dosEvBody'));
  return block;
}

function commandList(runCommands: string[], testCommand: string | null, lang: Lang): HTMLElement {
  const list = el('div', '', 'dosList');
  for (const cmd of runCommands.slice(0, 3)) list.append(el('code', `$ ${cmd}`, 'dosRow dosLit'));
  if (runCommands.length === 0) list.append(el('p', tr('No launch script verified in manifests.', 'Sin comando de arranque verificado.', lang), 'dosMissing'));
  if (testCommand) {
    const r = el('div', '', 'dosRow');
    r.append(el('span', tr('Tests', 'Pruebas', lang), 'dosRowText'), el('code', `$ ${testCommand}`, 'dosLit'));
    list.append(r);
  } else {
    list.append(el('p', tr('Tests: none verified', 'Pruebas: sin comando verificado', lang), 'dosMissing'));
  }
  return list;
}

function envPills(envHints: string[]): HTMLElement {
  const pills = el('div', '', 'dosPills');
  envHints.slice(0, 5).forEach((h) => pills.append(el('code', h, 'dosPill')));
  return pills;
}

/** Claim Ticket "Re-entry notes": real launch, test and environment values, the suggested next step, honest missing-data strings. */
export function renderReentry(slot: HTMLElement, d: ProjectDossier, lang = getLang()): void {
  const { runCommands, testCommand, envHints, nextSteps } = d.reentry;
  const nodes: HTMLElement[] = [
    el('div', tr('Launch and test commands', 'Comandos de arranque y prueba', lang), 'dosSubLabel'),
    commandList(runCommands, testCommand, lang),
    el('div', tr('Environment hints', 'Variables de entorno', lang), 'dosSubLabel'),
    envHints.length > 0 ? envPills(envHints) : el('p', tr('No environment hints found in sampled manifests.', 'Sin pistas de entorno en los manifiestos muestreados.', lang), 'dosMissing'),
    el('div', tr('Next verifiable step · suggested', 'Siguiente paso verificable · sugerido', lang), 'dosSubLabel'),
  ];
  if (nextSteps.length > 0) {
    const steps = el('ol', '', 'dosSteps');
    for (const step of nextSteps.slice(0, 3)) steps.append(el('li', step));
    nodes.push(steps);
  } else {
    nodes.push(el('p', tr('No next step derived.', 'Sin siguiente paso derivado.', lang), 'dosMissing'));
  }
  slot.replaceChildren(...nodes);
}

/** The visitor's own note: separate treatment, explicit authorship, explicitly not repository evidence. */
export function renderCreatorNote(slot: HTMLElement, note: string, visitorName: string, lang = getLang()): void {
  const text = note.trim();
  slot.hidden = !text;
  if (!text) { slot.replaceChildren(); return; }
  const who = visitorName.trim() || tr('the visitor', 'el visitante', lang);
  slot.replaceChildren(
    el('h4', tr('Creator note', 'Nota del creador', lang), 'dosCreatorLabel'),
    el('p', tr(`Written by ${who} in this browser. Not read from the repository.`, `Escrita por ${who} en este navegador. No procede del repositorio.`, lang), 'dosCreatorBy'),
    el('p', text, 'dosCreatorBody'),
  );
}

export function renderEvidence(slots: EvidenceSlots, d: ProjectDossier, story: EvidenceStory): void {
  const lang = getLang();
  const observedLabel = tr('Observed', 'Observación', lang);

  const cardA = el('article', '', 'dosPiece');
  cardA.append(el('h3', d.primaryImage?.url ? tr('Primary trace and capture', 'Rastro principal y captura', lang) : tr('Primary trace', 'Rastro principal', lang), 'dosPieceTitle'));
  if (d.primaryImage?.url) {
    // Loaded by URL only (steering A6), never read as text.
    const img = el('img'); img.alt = d.primaryImage.name; img.referrerPolicy = 'no-referrer'; img.src = d.primaryImage.url;
    cardA.append(img);
  }
  // Selection lives in one place only: the checkbox beside each TODO under "Unfinished work".
  // The evidence prints the active trace once: full path:line, the verbatim excerpt, then one factual sentence.
  const todos = d.todos ?? [];
  const activeTodo = todos[d.activeTodoIndex ?? 0];
  const tracePath = activeTodo ? ref(activeTodo.path, activeTodo.lineNumber) : ref(d.tapeClue.path, d.tapeClue.lineNumber);
  const traceExcerpt = activeTodo?.contextSnippet || (activeTodo ? activeTodo.excerpt : d.tapeClue.excerpt);
  const clueRef = ref(d.tapeClue.path, d.tapeClue.lineNumber);
  if (clueRef === tracePath) {
    cardA.append(evidenceBlock('observed', observedLabel, { reference: tracePath, excerpt: traceExcerpt, body: factAfterReference(d.tapeClue.observedFact, tracePath, traceExcerpt) }));
  } else {
    // The selected marker and the fact behind the hypothesis are different lines: keep each with its own reference.
    cardA.append(evidenceBlock('observed', observedLabel, { reference: tracePath, excerpt: traceExcerpt }));
    cardA.append(evidenceBlock('observed', observedLabel, { reference: clueRef, body: d.tapeClue.observedFact }));
  }
  // The traced file's place in the map: its import links in the sample, said plainly (the TV points here for them).
  const tracedFile = activeTodo?.path ?? d.tapeClue.path;
  const rel = importRelation(d.graph, tracedFile);
  cardA.append(el('p', rel
    ? tr(`Links: ${tracedFile} imports ${rel.imports} mapped ${rel.imports === 1 ? 'file' : 'files'}; ${rel.importedBy === 0 ? 'no mapped file imports it' : `${rel.importedBy} mapped ${rel.importedBy === 1 ? 'file imports' : 'files import'} it`}.`,
      `Enlaces: ${tracedFile} importa ${rel.imports} ${rel.imports === 1 ? 'archivo' : 'archivos'} del mapa; ${rel.importedBy === 0 ? 'ningún archivo del mapa lo importa' : `${rel.importedBy} del mapa lo importan`}.`, lang)
    : tr(`Links: ${tracedFile} is not on the sampled map, so no import links were observed.`, `Enlaces: ${tracedFile} no está en el mapa muestreado; no se observaron imports.`, lang), 'dosPieceHint'));
  cardA.append(evidenceBlock('hypothesis', tr('Hypothesis (unconfirmed)', 'Hipótesis (no confirmada)', lang), { body: d.tapeClue.interpretation }));

  // Second layer of the evidence (Phase G/H progressive disclosure): commits, module hub and README fact are real and
  // complete, but they wait behind one native disclosure so the primary trace reads first. Closed by default.
  const cardB = el('details', '', 'dosPiece dosPieceMore');
  const moreTitle = slots.reentry
    ? tr('Commits and module graph', 'Commits y grafo de módulos', lang)
    : tr('Commits, graph and re-entry', 'Commits, grafo y reentrada', lang);
  const summary = el('summary');
  summary.append(el('h3', moreTitle, 'dosPieceTitle'));
  cardB.append(summary);
  const shown = Math.min(3, d.commits.length);
  cardB.append(el('p', d.commits.length > 0
    ? tr(`${shown} recent commit${shown === 1 ? '' : 's'} · hub ${d.graph.hubLabel || 'none detected'}`, `${shown} commit${shown === 1 ? '' : 's'} recientes · centro ${d.graph.hubLabel || 'ninguno detectado'}`, lang)
    : tr(`No commit history · hub ${d.graph.hubLabel || 'none detected'}`, `Sin historial de commits · centro ${d.graph.hubLabel || 'ninguno detectado'}`, lang), 'dosPieceHint'));
  cardB.append(el('div', tr('Module hub', 'Módulo central', lang), 'dosSubLabel'));
  cardB.append(d.graph.hubLabel ? el('code', d.graph.hubLabel, 'dosPath') : el('p', tr('none detected', 'ninguno detectado', lang), 'dosMissing'));
  const graphCounts = el('p', '', 'dosCounts');
  graphCounts.append(
    el('span', tr(`${d.graph.nodes.length} nodes shown`, `${d.graph.nodes.length} nodos visibles`, lang)),
    el('span', d.graph.importEdgeCount > 0
      ? tr(`${d.graph.importEdgeCount} derived imports`, `${d.graph.importEdgeCount} imports derivados`, lang)
      : tr('no import edges derived', 'sin imports derivados', lang)),
  );
  cardB.append(graphCounts);

  cardB.append(el('div', tr('Recent commits', 'Últimos commits', lang), 'dosSubLabel'));
  const commitsList = el('div', '', 'dosList');
  if (d.commits.length > 0) {
    d.commits.slice(0, 3).forEach((c) => {
      const r = el('div', '', 'dosRow');
      r.append(el('code', `${c.hash.slice(0, 7)}  ${c.date}`, 'dosLit'), el('span', c.message, 'dosRowText'));
      commitsList.append(r);
    });
  } else {
    commitsList.append(el('p', tr('No git commit history in local folder scan.', 'Sin historial git en escaneo de carpeta local.', lang), 'dosMissing'));
  }
  cardB.append(commitsList);

  const { runCommands, testCommand, envHints } = d.reentry;
  if (!slots.reentry) {
    cardB.append(el('div', tr('Launch and test commands', 'Comandos de arranque y prueba', lang), 'dosSubLabel'));
    cardB.append(commandList(runCommands, testCommand, lang));
    if (envHints.length > 0) {
      cardB.append(el('div', tr('Environment hints', 'Variables de entorno', lang), 'dosSubLabel'));
      cardB.append(envPills(envHints));
    }
  }
  // Only a README record names the file the fact was read from; the inventory fallback path is just a locator.
  cardB.append(evidenceBlock('observed', observedLabel, {
    reference: d.towerRecord.kind === 'readme' && d.towerRecord.path ? ref(d.towerRecord.path, d.towerRecord.lineNumber) : undefined,
    body: d.towerRecord.observedFact,
  }));

  slots.grid.replaceChildren(cardA, cardB);
  if (slots.reentry) renderReentry(slots.reentry, d, lang);
  renderCreatorNote(slots.creator, story.creatorNote, d.visitorName, lang);
}
