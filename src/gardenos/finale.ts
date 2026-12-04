/**
 * The closing record: the last beat of the island, after the record is filed in the tower tunnel.
 *
 * It says, in this order, what was found, what evidence came back, what stays unconfirmed, and what Kiro can do
 * with it. Every value is read from the dossier and from the same functions the Kiro Revival Pack export uses, so the
 * screen and the files never disagree. Honesty rules it keeps:
 *  - finishing the story is not fixing the software: the resolution says "recovered, not repaired";
 *  - Kiro has not run anything: Silicon Dreams drafts a spec, the visitor takes it to Kiro;
 *  - the hypothesis is always labelled unconfirmed.
 */
import type { ProjectDossier, VerdictId } from './ingest.ts';
import { tr, type Lang } from './i18n.ts';
import { formatKiroTasksMd, kiroSpecFolder } from './kiro-export.ts';
import { graphRelation } from './crt-canvas.ts';

export interface FinaleRecord {
  kicker: string;
  project: string;
  /** file:line and the marker text, verbatim. */
  foundRef: string;
  foundText: string;
  evidence: string;
  unconfirmed: string;
  kiro: string;
  /** How the visitor takes the spec into Kiro, with the folder the Pack names. */
  kiroHow: string;
  /** The first task of the exported tasks.md, verbatim (Markdown checkbox stripped). */
  firstTask: string;
  taskCount: number;
  folder: string;
}

export interface FinaleResolution { headline: string; line: string }

const provenanceWords = (d: ProjectDossier, lang: Lang) => d.isDemo
  ? tr('a synthetic DEMO fixture', 'un expediente DEMO sintético', lang)
  : d.presetId ? tr('a bundled SNAPSHOT of a real repository', 'una instantánea (SNAPSHOT) de un repositorio real', lang)
    : tr('your repository, read-only', 'tu repositorio, solo lectura', lang);

export function finaleRecord(d: ProjectDossier, activeTodoIndex: number, lang: Lang): FinaleRecord {
  const todos = d.todos ?? [];
  const t = todos.length ? todos[((activeTodoIndex % todos.length) + todos.length) % todos.length] : null;
  const path = t?.path ?? d.tapeClue.path;
  const line = t?.lineNumber ?? d.tapeClue.lineNumber;
  const foundRef = line ? `${path}:${line}` : path;
  const rel = graphRelation(d.graph, path);
  const relWords = rel
    ? tr(`reaches ${rel.imports} sampled ${rel.imports === 1 ? 'module' : 'modules'}, ${rel.importedBy === 0 ? 'nothing imports it' : `${rel.importedBy} ${rel.importedBy === 1 ? 'imports' : 'import'} it`}`,
      `llega a ${rel.imports} ${rel.imports === 1 ? 'módulo' : 'módulos'} de la muestra, ${rel.importedBy === 0 ? 'nada lo importa' : `${rel.importedBy} lo importan`}`, lang)
    : tr('not in the sampled import graph', 'fuera del grafo de imports muestreado', lang);
  const context = t?.contextSnippet ? tr('the lines around it', 'las líneas de alrededor', lang) : tr('the marker alone (no surrounding lines in this scan)', 'solo la marca (sin líneas de alrededor en esta lectura)', lang);
  const tasksMd = formatKiroTasksMd(d, '', lang).split('\n').filter((l) => l.startsWith('- [ ]'));
  const firstTask = (tasksMd[0] ?? '').replace(/^- \[ \]\s*/, '').replace(/`/g, '');
  const folder = kiroSpecFolder(d);
  return {
    kicker: tr('Transmission recovered', 'Transmisión recuperada', lang),
    project: d.projectName,
    foundRef,
    foundText: t?.excerpt ?? d.tapeClue.excerpt,
    evidence: tr(`Read verbatim from ${provenanceWords(d, lang)}: ${context}; in the code, it ${relWords}.`,
      `Leído tal cual de ${provenanceWords(d, lang)}: ${context}; en el código, ${relWords}.`, lang),
    unconfirmed: d.tapeClue.interpretation
      ? `${tr('Hypothesis (unconfirmed)', 'Hipótesis (no confirmada)', lang)}: ${d.tapeClue.interpretation}`
      : tr('No hypothesis was drawn from this trace.', 'No se sacó ninguna hipótesis de este rastro.', lang),
    kiro: tr(
      `Kiro is an AI-powered development agent that helps developers investigate, plan and implement changes in their codebase. From this evidence, Silicon Dreams drafted an investigation spec for it: requirements, design and ${tasksMd.length} ${tasksMd.length === 1 ? 'task' : 'tasks'}, plus one hook, off. Kiro has not run anything yet.`,
      `Kiro es un agente de desarrollo con IA que ayuda a investigar, planificar e implementar cambios en el código. Con esta evidencia, Silicon Dreams le redactó un spec de investigación: requisitos, diseño y ${tasksMd.length} ${tasksMd.length === 1 ? 'tarea' : 'tareas'}, más un hook, apagado. Kiro aún no ha ejecutado nada.`,
      lang),
    kiroHow: tr(
      `To use it: copy or download the spec, then paste it into Kiro in your repository, or save its parts as requirements.md, design.md and tasks.md in ${folder} (the record has each file). Then ask Kiro to start the first task.`,
      `Para usarlo: copia o descarga el spec y pégalo en Kiro dentro de tu repositorio, o guarda sus partes como requirements.md, design.md y tasks.md en ${folder} (el expediente tiene cada archivo). Después pide a Kiro que empiece la primera tarea.`,
      lang),
    firstTask,
    taskCount: tasksMd.length,
    folder,
  };
}

/** The resolution after the verdict. The headline is the same for every verdict: the investigation ends, the code is untouched. */
export function finaleResolution(d: ProjectDossier, verdict: VerdictId, lang: Lang): FinaleResolution {
  const headline = tr('Recovered, not repaired.', 'Recuperado, no reparado.', lang);
  const folder = kiroSpecFolder(d);
  if (verdict === 'restore') {
    return { headline, line: tr(
      `The line is still open in «${d.projectName}». Copy the spec into ${folder} in your repository and work the tasks with Kiro.`,
      `La línea sigue abierta en «${d.projectName}». Copia el spec en ${folder} de tu repositorio y resuelve las tareas con Kiro.`, lang) };
  }
  if (verdict === 'archive') {
    return { headline, line: tr(
      `«${d.projectName}» is archived with today’s date. The Kiro spec stays in the record if you come back for it.`,
      `«${d.projectName}» queda archivado con la fecha de hoy. El spec de Kiro sigue en el expediente si vuelves a por él.`, lang) };
  }
  return { headline, line: tr(
    `«${d.projectName}» is left ajar, saved in this browser. The Kiro spec stays in the record.`,
    `«${d.projectName}» queda entornado, guardado en este navegador. El spec de Kiro sigue en el expediente.`, lang) };
}
