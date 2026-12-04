import type { ProjectDossier, VerdictId } from './ingest.ts';
import type { SavedProjectMemory } from './kiro-export.ts';
import { getLang, tr } from './i18n.ts';

export type StoryAct =
  | 'reception'
  | 'island_day'
  | 'desk_hologram'
  | 'signal_diverted'
  | 'island_night'
  | 'tunnel_verdict'
  | 'epilogue';

export type StoryPace = 'demo' | 'full';

export type StoryEffect =
  | 'deploy_hologram'
  | 'divert_to_tv'
  | 'shift_night_awaken'
  | 'cycle_tv_track'
  | 'toggle_tv_todo'
  | 'toggle_time'
  | 'open_dossier'
  | 'shift_day_dawn'
  | 'night_calm'
  | 'night_keep';

export interface StoryBeat {
  speaker: string;
  text: string;
  effect?: StoryEffect;
  artifact?: 'kiro_revival_spec' | 'archive_card';
  /** Lines that follow this one in the same subtitle sequence (Space advances, Enter skips them all). */
  more?: Array<{ speaker: string; text: string }>;
}

/** Where the objective marker points, and what it says. Null when there is no single next place to go. */
export interface ObjectiveTarget { id: 'crt' | 'tv' | 'door'; label: string }

export interface StoryCommit { hash: string; message: string; date: string }
export interface StoryReentry { archetypeLabel?: string; lastTouchLabel?: string | null; daysAway?: number | null }
export type StoryDossier = ProjectDossier & { commits?: StoryCommit[]; reentry?: StoryReentry; archetypeLabel?: string };

export interface VerdictOption {
  id: VerdictId;
  label: string;
  labelEs: string;
  hint: string;
  hintEs: string;
  veraLine: string;
  veraLineEs: string;
  timeAfter: 'day' | 'night';
  closingSubtitle: string;
  closingSubtitleEs: string;
}

export const VERDICT_OPTIONS: VerdictOption[] = [
  {
    id: 'archive',
    label: 'Archive',
    labelEs: 'Archivar',
    hint: 'Preserve this snapshot with today’s date and your note.',
    hintEs: 'Conservar la pieza con su fecha y tu nota.',
    veraLine: 'Sealed with today’s date. Not everything left unfinished needs to be forced closed.',
    veraLineEs: 'Sellado con la fecha de hoy. No todo lo que quedó a medias necesita terminarse para importar.',
    timeAfter: 'night',
    closingSubtitle: 'Archived · nothing lost',
    closingSubtitleEs: 'Conservado en el archivo · nada se perdió',
  },
  {
    id: 'restore',
    label: 'Restore in Kiro',
    labelEs: 'Restaurar en Kiro',
    hint: 'Reopen the line and export your Kiro Revival Pack.',
    hintEs: 'Reabrir la línea y llevarte el Kiro Revival Pack.',
    veraLine: 'Line reopened. The hardest part is done — you came back to face what was left behind.',
    veraLineEs: 'Línea abierta de nuevo. Lo difícil ya lo hiciste: volver a mirar lo que dejaste atrás.',
    timeAfter: 'day',
    closingSubtitle: 'Line reopened · Kiro Revival Pack ready',
    closingSubtitleEs: 'Línea reabierta · Kiro Revival Pack listo',
  },
  {
    id: 'leave',
    label: 'Leave Unfinished',
    labelEs: 'Dejar inconcluso',
    hint: 'Keep your note locally without erasing or forcing closure.',
    hintEs: 'Cerrar sin borrar: guardar tu nota sin forzar un cierre.',
    veraLine: 'Some doors work better left ajar. Your trace stays right here if you return.',
    veraLineEs: 'Algunas puertas están mejor entornadas. Aquí seguirá si algún día decides regresar.',
    timeAfter: 'night',
    closingSubtitle: 'Left ajar · saved locally',
    closingSubtitleEs: 'Sin borrar · guardado en la penumbra',
  },
];

export interface StoryEngine {
  readonly dossier: StoryDossier;
  readonly pace: StoryPace;
  readonly act: StoryAct;
  readonly isNight: boolean;
  readonly hologramDeployed: boolean;
  readonly diverted: boolean;
  readonly tapePlayed: boolean;
  readonly activeTodoIndex: number;
  readonly discoveredCrt: boolean;
  readonly discoveredTv: boolean;
  readonly discoveredDoor: boolean;
  readonly verdict: VerdictId | null;
  readonly creatorNote: string;
  getReceptionLines(met?: boolean): [string, string, string];
  /** The closing acknowledgement: what was explored, what was observed, what stays unverified, what to do next. */
  getClosingRecord(): { title: string; line: string };
  getObjective(): string;
  /** The one place the island marker points at now (PC, then TV, then the tunnel), or null once filed. */
  getObjectiveTarget(): ObjectiveTarget | null;
  /** Day and night are the visitor's to switch only after Channel B has brought the night in. */
  readonly canToggleTime: boolean;
  getPoiActionLabel(poiId: string): string;
  triggerDeskApproach(): StoryBeat;
  triggerDiversion(): StoryBeat;
  interactIslandPoi(poiId: string): StoryBeat;
  toggleActiveTodoForKiro(): StoryBeat;
  isTodoSelected(id: string): boolean;
  openDirectAccess(): StoryBeat;
  setNight(night: boolean): void;
  setCreatorNote(note: string): void;
  chooseVerdict(id: VerdictId): { option: VerdictOption; beat: StoryBeat };
}

export function createStoryEngine(dossier: StoryDossier, pace: StoryPace = 'full', memory?: SavedProjectMemory | null): StoryEngine {
  let act: StoryAct = 'reception';
  let isNight = false;
  let hologramDeployed = false;
  let diverted = false;
  let tapePlayed = false;
  let activeTodoIndex = 0;
  let discoveredCrt = false;
  let discoveredTv = false;
  let discoveredDoor = false;
  let verdict: VerdictId | null = memory?.verdict ?? null;
  let creatorNote = memory?.creatorNote.slice(0, 240) ?? '';
  const cycle = new Map<string, number>();

  const nextIndex = (key: string, len: number) => { const i = cycle.get(key) ?? 0; cycle.set(key, (i + 1) % len); return i; };
  const archetypeLabel = dossier.reentry?.archetypeLabel ?? dossier.archetypeLabel ?? 'codebase';
  const firstCommit: StoryCommit | null = dossier.commits && dossier.commits.length > 0 ? dossier.commits[0] : null;
  const todos = dossier.todos ?? [];
  const currentTrack = () => (todos.length > 0 ? todos[activeTodoIndex % todos.length] : null);
  const tape = dossier.tapeClue;
  const tapeRef = tape.lineNumber ? `${tape.path}:${tape.lineNumber}` : tape.path;
  const snippet = (s: string, max: number) => (s.length > max ? `${s.slice(0, max)}…` : s);
  const mark = (next: StoryAct) => { if (act !== 'epilogue') act = next; };

  const triggerDiversion = (): StoryBeat => {
    const lang = getLang();
    hologramDeployed = true; discoveredCrt = true;
    if (!diverted) {
      diverted = true; mark('signal_diverted');
      return {
        speaker: 'Vera',
        text: tr('It won’t hold it here. Hear that? It has sent the rest to the television across the lawn.', 'Aquí no le cabe. ¿Lo oyes? Ha mandado el resto al televisor del otro lado del césped.', lang),
        effect: 'divert_to_tv',
      };
    }
    return {
      speaker: tr('Channel B', 'Canal B', lang),
      text: tr('There is a signal on Channel B, across the lawn. Press E at the set to tune it.', 'Hay señal en el canal B, al otro lado del césped. Pulsa E junto al televisor para sintonizarla.', lang),
      effect: 'divert_to_tv',
    };
  };

  const triggerDeskApproach = (): StoryBeat => {
    const lang = getLang();
    discoveredCrt = true;
    if (!hologramDeployed) {
      hologramDeployed = true; mark('desk_hologram');
      return {
        speaker: 'Vera',
        text: tr(
          `The machine you came in through. It has read «${dossier.projectName}» and locked onto one line.`,
          `La máquina por la que entraste. Ha leído «${dossier.projectName}» y se ha fijado en una línea.`,
          lang,
        ),
        effect: 'deploy_hologram',
      };
    }
    if (!diverted) return triggerDiversion();
    return { speaker: tr('Trace recorder', 'Grabadora de rastros', lang), text: `${dossier.primaryPiece.observedFact} (${dossier.primaryPiece.provenance})`, effect: 'deploy_hologram' };
  };

  const toggleTime = (): StoryBeat => {
    const lang = getLang();
    // The night is the investigation's second act: only Channel B brings it in. Before that the overlook is a view,
    // never a switch, so no key, button or tap can start the night (or Vera's tunnel) early.
    if (!tapePlayed) {
      return {
        speaker: tr('Overlook', 'Mirador', lang),
        text: hologramDeployed
          ? tr('The sky holds. Night comes in with Channel B, on the TV across the lawn.', 'El cielo aguanta. La noche llega con el canal B, en el televisor del otro lado.', lang)
          : tr('The whole island from here. The beige PC on the left has found something.', 'Toda la isla desde aquí. La PC beige de la izquierda ha encontrado algo.', lang),
      };
    }
    isNight = !isNight;
    mark(isNight ? 'island_night' : 'island_day');
    return {
      speaker: tr('Overlook', 'Mirador', lang),
      text: isNight
        ? tr('Daylight folds behind the clouds. The tower windows hold the remaining warmth.', 'El día se repliega detrás de las nubes. Las ventanas de la torre sostienen la luz.', lang)
        : tr('Blue sky returns. What you found stays right here in plain sight.', 'Vuelve el cielo azul de siempre. Lo que encontraste sigue aquí a plena luz.', lang),
      effect: 'toggle_time',
    };
  };

  const openDossier = (atDoor = true): StoryBeat => {
    const lang = getLang();
    // The tower door files the record, so it waits for the evidence: before Channel B it is only a threshold.
    if (atDoor && !tapePlayed && !verdict) {
      return {
        speaker: tr('Tower threshold', 'Umbral de la torre', lang),
        text: diverted
          ? tr('The tunnel is dark. Tune Channel B first; Vera lights it when there is a record to file.', 'El túnel está a oscuras. Sintoniza antes el canal B; Vera lo enciende cuando hay algo que archivar.', lang)
          : tr('The tunnel is dark. There is nothing to file yet: start at the beige PC on the left.', 'El túnel está a oscuras. Aún no hay nada que archivar: empieza por la PC beige de la izquierda.', lang),
      };
    }
    if (atDoor) { discoveredDoor = true; mark('tunnel_verdict'); }
    const where = isNight || tapePlayed
      ? tr(`Vera waits inside the lit tunnel with the dossier for «${dossier.projectName}».`, `El túnel está iluminado y Vera sostiene el expediente de «${dossier.projectName}».`, lang)
      : tr(`Vera puts down the receiver and opens «${dossier.projectName}».`, `Vera deja el teléfono y abre la ficha de «${dossier.projectName}» aquí mismo.`, lang);
    return {
      speaker: 'Vera',
      text: `${where} (${dossier.towerRecord.path})`,
      effect: 'open_dossier',
    };
  };

  return {
    get dossier() { return dossier; },
    get pace() { return pace; },
    get act() { return act; },
    get isNight() { return isNight; },
    get hologramDeployed() { return hologramDeployed; },
    get diverted() { return diverted; },
    get tapePlayed() { return tapePlayed; },
    get activeTodoIndex() { return activeTodoIndex; },
    get discoveredCrt() { return discoveredCrt; },
    get discoveredTv() { return discoveredTv; },
    get discoveredDoor() { return discoveredDoor; },
    get verdict() { return verdict; },
    get creatorNote() { return creatorNote; },

    getReceptionLines(met = false): [string, string, string] {
      const lang = getLang();
      if (met) {
        return [
          tr('Back again. I kept your place.', 'Has vuelto. Te guardé el sitio.', lang),
          tr(`«${dossier.projectName}» is still waiting outside.`, `«${dossier.projectName}» sigue esperando afuera.`, lang),
          tr('The far door. Same as before.', 'La puerta del fondo. Como antes.', lang),
        ];
      }
      // Calm, polite, a little too ordinary for what just happened. Every fact comes from the dossier.
      const l1 = tr('Oh. You’re early. I’m Vera, from Reception.', 'Ah. Llegas pronto. Soy Vera, de Recepción.', lang);
      let l2: string;
      if (firstCommit) {
        const finalized = /^docs:\s*finalize/i.test(firstCommit.message);
        l2 = finalized
          ? tr(
              `«${dossier.projectName}» checked in before you. Last entry, ${firstCommit.date}: «${snippet(firstCommit.message, 56)}». Some edges were left open.`,
              `«${dossier.projectName}» llegó antes que tú. Última entrada, ${firstCommit.date}: «${snippet(firstCommit.message, 56)}». Quedaron bordes abiertos.`,
              lang,
            )
          : tr(
              `«${dossier.projectName}» checked in before you. Last entry, ${firstCommit.date}: «${snippet(firstCommit.message, 56)}». Then nothing.`,
              `«${dossier.projectName}» llegó antes que tú. Última entrada, ${firstCommit.date}: «${snippet(firstCommit.message, 56)}». Después, nada.`,
              lang,
            );
      } else if (tape.kind === 'unfinished') {
        l2 = tr(`«${dossier.projectName}» checked in before you. It left a line open, at ${tapeRef}.`, `«${dossier.projectName}» llegó antes que tú. Dejó una línea abierta, en ${tapeRef}.`, lang);
      } else {
        l2 = tr(`«${dossier.projectName}» checked in before you. ${dossier.knownTotalFiles} files, all accounted for.`, `«${dossier.projectName}» llegó antes que tú. ${dossier.knownTotalFiles} archivos, todos registrados.`, lang);
      }
      const l3 = tr('It is waiting for you outside. The far door.', 'Te espera afuera. La puerta del fondo.', lang);
      return [l1, l2, l3];
    },

    getObjective(): string {
      const lang = getLang();
      if (act === 'reception') return tr('Walk to the far door · Tab opens the dossier', 'Camina hasta la puerta del fondo · Tab abre el expediente', lang);
      if (act === 'epilogue') {
        const v = VERDICT_OPTIONS.find((o) => o.id === verdict);
        if (!v) return tr('The island remains open', 'La isla sigue abierta', lang);
        return `${lang === 'es' ? v.labelEs : v.label} · ${dossier.projectName} · ${tr('the island stays open', 'la isla sigue abierta', lang)}`;
      }
      if (act === 'island_day') return hologramDeployed
        ? tr('A signal went to the TV on the right · press E at the set', 'Una señal fue al televisor de la derecha · pulsa E junto a él', lang)
        : tr('Inspect your repository · the beige PC on the left', 'Inspecciona tu repositorio · la PC beige de la izquierda', lang);
      if (act === 'desk_hologram') return tr('Read what the desk found · it is still listening', 'Lee lo que encontró la mesa · sigue escuchando', lang);
      if (act === 'signal_diverted') return tr('Cross to the TV on the right and press E to tune Channel B', 'Cruza al televisor de la derecha y pulsa E para sintonizar el canal B', lang);
      if (act === 'island_night') return tr('Follow Vera’s lamp into the tower tunnel to file the record', 'Sigue la lámpara de Vera hasta el túnel de la torre para cerrar el expediente', lang);
      if (act === 'tunnel_verdict') return tr('Choose: Restore in Kiro, Archive, or Leave Unfinished', 'Elige: Restaurar en Kiro, Archivar o Dejar inconcluso', lang);
      return tr('The island remains open', 'La isla sigue abierta', lang);
    },

    getObjectiveTarget(): ObjectiveTarget | null {
      const lang = getLang();
      if (act === 'reception' || verdict) return null;
      if (!hologramDeployed) return { id: 'crt', label: tr('Inspect your repository', 'Inspecciona tu repositorio', lang) };
      if (!diverted) return null; // at the desk, reading: the loupe is the focus
      if (!tapePlayed) return { id: 'tv', label: tr('Tune Channel B', 'Sintoniza el canal B', lang) };
      return { id: 'door', label: tr('File the record', 'Archiva el expediente', lang) };
    },
    get canToggleTime() { return tapePlayed; },

    getClosingRecord() {
      const lang = getLang();
      const v = VERDICT_OPTIONS.find((o) => o.id === verdict);
      const markers = todos.length;
      const picked = (dossier.selectedTodoIds ?? todos.map((t) => t.id)).filter((id) => todos.some((t) => t.id === id)).length;
      const title = v ? (lang === 'es' ? v.closingSubtitleEs : v.closingSubtitle) : tr('Record open', 'Expediente abierto', lang);
      // Counts only; nothing here claims a fix or an action Kiro has not taken. The Pack is files the visitor exports.
      const found = markers > 0
        ? tr(`${markers} ${markers === 1 ? 'marker' : 'markers'} observed, ${picked} in the Kiro spec`, `${markers} ${markers === 1 ? 'marca observada' : 'marcas observadas'}, ${picked} en el spec de Kiro`, lang)
        : tr('no code markers observed', 'ninguna marca observada en el código', lang);
      const after = verdict === 'restore'
        ? tr('nothing verified yet · open the Pack in Kiro to start', 'nada verificado aún · abre el Pack en Kiro para empezar', lang)
        : tr('nothing verified · the record stays here', 'nada verificado · el expediente se queda aquí', lang);
      return { title, line: `«${dossier.projectName}» · ${found} · ${after}` };
    },

    getPoiActionLabel(poiId: string): string {
      const lang = getLang();
      if (poiId === 'crt') {
        if (!hologramDeployed) return tr('Inspect Origin PC', 'Mirar la PC del inicio', lang);
        return diverted ? tr('View module graph', 'Ver grafo del proyecto', lang) : tr('Divert trace to TV', 'Desviar rastro al TV', lang);
      }
      if (poiId === 'tv') {
        if (!tapePlayed) return diverted ? tr('Tune Channel B', 'Sintonizar el canal B', lang) : tr('Examine the TV', 'Mirar el televisor', lang);
        return todos.length > 1
          ? tr(`Next marker (${(activeTodoIndex % todos.length) + 1}/${todos.length}) · R: in or out of the Kiro spec`, `Siguiente marca (${(activeTodoIndex % todos.length) + 1}/${todos.length}) · R: dentro o fuera del spec de Kiro`, lang)
          : tr('Replay · R: in or out of the Kiro spec', 'Repetir · R: dentro o fuera del spec de Kiro', lang);
      }
      if (poiId === 'door') return verdict ? tr('Reopen dossier', 'Reabrir expediente', lang) : tapePlayed ? tr('File the record & decide', 'Archivar y decidir', lang) : tr('Look into the tunnel', 'Mirar el túnel', lang);
      if (poiId === 'overlook') return !tapePlayed ? tr('Look out over the island', 'Mirar la isla', lang) : isNight ? tr('Return to daylight', 'Volver al día', lang) : tr('Shift to nightfall', 'Llamar al anochecer', lang);
      if (poiId === 'tree') return tr('Listen to the wind', 'Escuchar el viento', lang);
      if (poiId === 'hydrangeas') return tr('Examine hydrangeas', 'Mirar las hortensias', lang);
      return tr('Examine', 'Examinar', lang);
    },

    triggerDeskApproach,
    triggerDiversion,

    interactIslandPoi(poiId: string): StoryBeat {
      const lang = getLang();
      if (act === 'reception') act = 'island_day';
      if (poiId === 'crt') return triggerDeskApproach();

      if (poiId === 'tv') {
        // Channel B only carries what the desk sends it: before the diversion there is nothing to tune.
        if (!diverted) {
          return {
            speaker: tr('Channel B', 'Canal B', lang),
            text: tr('Static. Nothing is broadcasting yet. The beige PC on the left is still reading.', 'Estática. Todavía no emite nada. La PC beige de la izquierda sigue leyendo.', lang),
          };
        }
        discoveredTv = true;
        const trk = currentTrack();
        const ref = trk ? `${trk.path}:${trk.lineNumber}` : tapeRef;
        const ex = snippet(trk?.excerpt || tape.excerpt, 84);
        if (!tapePlayed) {
          tapePlayed = true; isNight = true; mark('island_night');
          // The recovery, then Kiro, introduced for someone who has never heard of it, then the way on.
          return {
            speaker: tr('Channel B', 'Canal B', lang),
            text: tr(
              `Transmission recovered: ${ref}, and what it is wired to. It is in your dossier now.`,
              `Transmisión recuperada: ${ref}, y a qué está conectada. Ya está en tu expediente.`,
              lang,
            ),
            more: [
              { speaker: 'Vera', text: tr(
                'Kiro is an AI-powered development agent. It helps developers investigate, plan and implement changes in their codebase.',
                'Kiro es un agente de desarrollo con IA. Ayuda a investigar, planificar e implementar cambios en el código.', lang) },
              { speaker: 'Vera', text: tr(
                'The archive has organised this evidence into an investigation spec you can take into Kiro. R decides whether this line goes in. Kiro has not run anything.',
                'El archivo ha ordenado esta evidencia en un spec de investigación que puedes llevar a Kiro. R decide si esta línea entra. Kiro no ha ejecutado nada.', lang) },
              { speaker: 'Vera', text: tr(
                'Night is coming. My lamp is on in the tower tunnel: file the record there.',
                'Cae la noche. Mi lámpara arde en el túnel de la torre: archiva allí el expediente.', lang) },
            ],
            effect: 'shift_night_awaken',
          };
        }
        if (todos.length > 1) {
          activeTodoIndex = (activeTodoIndex + 1) % todos.length;
          const next = currentTrack()!;
          return {
            speaker: `${tr('Channel B · track', 'Canal B · pista', lang)} ${activeTodoIndex + 1}/${todos.length}`,
            text: `[${next.tag}] ${next.path}:${next.lineNumber} — «${snippet(next.excerpt, 92)}»`,
            effect: 'cycle_tv_track',
          };
        }
        return { speaker: tr('Channel B', 'Canal B', lang), text: `${ref}: ${tape.interpretation} (${tr('Hypothesis, unconfirmed', 'Hipótesis, sin confirmar', lang)})` };
      }

      if (poiId === 'door') return openDossier();
      if (poiId === 'overlook') return toggleTime();

      if (poiId === 'tree') {
        const lines = isNight
          ? [
              tr(`Roots creak above the mist. Oldest observed timestamp: ${dossier.oldestDate ?? 'unknown'}.`, `Las raíces crujen sobre el vacío. Fecha más antigua: ${dossier.oldestDate ?? 'desconocida'}.`, lang),
              tr(`${dossier.categoryCounts.code} code files and ${dossier.categoryCounts.docs} docs remain indexed.`, `Siguen indexados ${dossier.categoryCounts.code} archivos de código y ${dossier.categoryCounts.docs} notas.`, lang),
            ]
          : [
              tr(`«${dossier.projectName}» holds ${dossier.knownTotalFiles} files (${archetypeLabel}).`, `«${dossier.projectName}» reúne ${dossier.knownTotalFiles} archivos (${archetypeLabel}).`, lang),
              tr(`From here both the PC and the tower fit in one frame.`, `Desde aquí la PC y la torre caben en la misma mirada.`, lang),
            ];
        return { speaker: tr('CLIFF TREE', 'ÁRBOL DEL ACANTILADO', lang), text: lines[nextIndex('tree', lines.length)] };
      }

      if (poiId === 'hydrangeas') {
        const lines = isNight
          ? [
              tr(`Cold air over wet concrete. ${dossier.dormantLabel ? `Status: ${dossier.dormantLabel}.` : 'The room clock stays stopped.'}`, `Aire frío sobre hormigón húmedo. ${dossier.dormantLabel ? `Estado: ${dossier.dormantLabel}.` : 'El reloj sigue parado.'}`, lang),
            ]
          : [
              tr('Blue-violet hydrangeas beside the cable feeding the television.', 'Hortensias azul-violeta junto al cable que alimenta el televisor.', lang),
            ];
        return { speaker: tr('HYDRANGEAS', 'HORTENSIAS', lang), text: lines[nextIndex('hydrangeas', lines.length)] };
      }

      return { speaker: tr('THE ISLAND', 'LA ISLA', lang), text: tr('Quiet.', 'El lugar guarda silencio.', lang) };
    },

    isTodoSelected(id: string) { const picked = dossier.selectedTodoIds ?? todos.map((t) => t.id); return picked.includes(id); },
    toggleActiveTodoForKiro() {
      const lang = getLang();
      const trk = currentTrack();
      if (!trk) return { speaker: tr('CHANNEL B', 'CANAL B', lang), text: tr('No code markers to toggle.', 'Sin marcas para alternar.', lang) };
      const cur = new Set(dossier.selectedTodoIds ?? todos.map((t) => t.id));
      const nowOn = !cur.has(trk.id);
      if (nowOn) cur.add(trk.id); else cur.delete(trk.id);
      dossier.selectedTodoIds = [...cur];
      return {
        speaker: tr('TRIAGE · KIRO SPEC', 'TRIAJE · KIRO SPEC', lang),
        text: nowOn
          ? tr(`Marked ${trk.path}:${trk.lineNumber} for the Kiro spec (${cur.size} selected).`, `Incluido ${trk.path}:${trk.lineNumber} en el spec de Kiro (${cur.size} activas).`, lang)
          : tr(`Excluded ${trk.path}:${trk.lineNumber} from the Kiro spec (${cur.size} selected).`, `Excluido ${trk.path}:${trk.lineNumber} del spec de Kiro (${cur.size} activas).`, lang),
        effect: 'toggle_tv_todo',
      };
    },
    openDirectAccess() { return openDossier(false); },
    setNight(night: boolean) { isNight = night; if (act !== 'epilogue') act = night ? 'island_night' : 'island_day'; },
    setCreatorNote(note: string) { creatorNote = note.slice(0, 240); },
    chooseVerdict(id: VerdictId) {
      const lang = getLang();
      const option = VERDICT_OPTIONS.find((o) => o.id === id) ?? VERDICT_OPTIONS[0];
      verdict = option.id; act = 'epilogue'; isNight = option.timeAfter === 'night';
      const line = lang === 'es' ? option.veraLineEs : option.veraLine;
      if (option.id === 'restore') {
        return { option, beat: { speaker: 'VERA', text: `${line} (${tapeRef})`, effect: 'shift_day_dawn', artifact: 'kiro_revival_spec' } };
      }
      if (option.id === 'archive') {
        return { option, beat: { speaker: 'VERA', text: `${line} («${dossier.projectName}»)`, effect: 'night_calm', artifact: 'archive_card' } };
      }
      return { option, beat: { speaker: 'VERA', text: line, effect: 'night_keep' } };
    },
  };
}

/** Typing pace: ~42 characters a second, a short breath at punctuation. A 150-character line types in about 4 s. */
export const typeDelayMs = (ch: string): number => (/[.,;:]/.test(ch) ? 120 : 22);
export function typingMs(text: string): number { let ms = 0; for (let i = 0; i < text.length - 1; i++) ms += typeDelayMs(text[i]); return ms; }
export const lineSeconds = (text: string): number => typingMs(text) / 1000 + 0.9;
export function receptionCues(lines: readonly string[], pace: 'demo' | 'full', reduceMotion = false): { l1: number; l2: number; l3: number; clr: number } {
  const base = pace === 'demo' ? [4.8, 8.6, 12.2, 15.5] : reduceMotion ? [4.9, 9.2, 13.8, 19.0] : [7.8, 12.2, 16.9, 22.0];
  const cue = [base[0]];
  for (let i = 0; i < 3; i++) cue.push(Math.max(base[i + 1] + (cue[i] - base[i]), cue[i] + lineSeconds(lines[i] ?? '')));
  return { l1: cue[0], l2: cue[1], l3: cue[2], clr: cue[3] };
}