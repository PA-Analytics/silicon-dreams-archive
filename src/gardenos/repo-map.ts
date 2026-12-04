/**
 * Repository map metrics: the numbers the desk's map plate prints beside the CRT graph.
 *
 * Every value is counted from the dossier the visitor brought, never estimated:
 *  - total: files the source listed (the whole inventory). "At least" when the GitHub tree came back truncated.
 *  - mapped: files drawn on the CRT graph (a subset of the inventory, chosen per folder).
 *  - read: files whose contents were read, which is where relationships come from.
 *  - relationships: import links found between mapped files. Folder links are layout, not relationships.
 *  - connected / isolated: mapped files with / without at least one import link.
 *  - markers: unfinished-work markers (TODO, FIXME...) observed in the files that were read.
 * A value that was not measured is null, and the plate says so in words; it is never printed as 0.
 * An isolated file is only isolated in this sample: no import link was found, which does not make it unused.
 */
import type { ProjectDossier } from './ingest.ts';

export interface RepoMapMetrics {
  total: number | null;
  /** True when the listing was truncated, so `total` is a floor. */
  totalIsFloor: boolean;
  mapped: number | null;
  read: number | null;
  relationships: number | null;
  connected: number | null;
  isolated: number | null;
  markers: number | null;
  /** The mapped file that holds the traced line, when it is on the map (graph node id). */
  tracedNodeId: string | null;
}

interface MapGraph { nodes: Array<{ id: string; label?: string; highlight?: boolean }>; edges: Array<{ from: string; to: string; kind?: string }>; importsParsed?: number }

/** The graph node for a repository path: ingested graphs key nodes by path, bundled snapshots carry it as the label. */
export function nodeForPath(graph: MapGraph | null | undefined, path: string | null | undefined): string | null {
  if (!graph || !path) return null;
  const hit = graph.nodes.find((n) => n.id === path)
    ?? graph.nodes.find((n) => !!n.label && n.label.includes('/') && (n.label === path || path.endsWith(`/${n.label}`)));
  return hit?.id ?? null;
}

/** Import links of one mapped file: how many mapped files it imports, and how many import it. Null when unmapped. */
export function importRelation(graph: MapGraph | null | undefined, path: string | null | undefined): { imports: number; importedBy: number } | null {
  const id = nodeForPath(graph, path);
  if (!graph || !id) return null;
  let imports = 0; let importedBy = 0;
  for (const e of graph.edges) {
    if ((e.kind ?? 'import') !== 'import') continue;
    if (e.from === id) imports++;
    if (e.to === id) importedBy++;
  }
  return { imports, importedBy };
}

export function repoMapMetrics(d: ProjectDossier, tracedPath?: string | null): RepoMapMetrics {
  const graph = (d.graph ?? null) as MapGraph | null;
  const nodes = graph?.nodes ?? [];
  const ids = new Set(nodes.map((n) => n.id));
  const imports = (graph?.edges ?? []).filter((e) => (e.kind ?? 'import') === 'import' && ids.has(e.from) && ids.has(e.to) && e.from !== e.to);
  // Relationships exist only where file contents were read and parsed for imports. Bundled snapshots ship their
  // parsed edges (importsParsed undefined, files read = the snapshot sample); a live ingest records how many it parsed.
  const read = Number.isFinite(d.sampledFiles) && d.sampledFiles > 0 ? d.sampledFiles : null;
  const parsed = graph?.importsParsed === undefined ? read !== null : graph.importsParsed > 0;
  const linked = new Set<string>();
  for (const e of imports) { linked.add(e.from); linked.add(e.to); }
  const mapped = nodes.length > 0 ? nodes.length : null;
  const relationships = parsed && mapped !== null ? imports.length : null;
  const connected = relationships === null ? null : nodes.filter((n) => linked.has(n.id)).length;
  const total = Number.isFinite(d.knownTotalFiles) && d.knownTotalFiles > 0 ? d.knownTotalFiles : null;
  const markers = read === null ? null : (d.todosObserved ?? d.todos?.length ?? null);
  const traced = tracedPath ?? d.todos?.[0]?.path ?? d.tapeClue?.path ?? null;
  return {
    total,
    totalIsFloor: (d.partialWarnings ?? []).some((w) => /truncated/i.test(w)),
    mapped,
    read,
    relationships,
    connected,
    isolated: connected === null || mapped === null ? null : mapped - connected,
    markers,
    tracedNodeId: nodeForPath(graph, traced) ?? nodes.find((n) => n.highlight)?.id ?? null,
  };
}
