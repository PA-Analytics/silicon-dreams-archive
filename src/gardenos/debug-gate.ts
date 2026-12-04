/**
 * True when the page URL carries a `debug` query parameter (`?debug`, `&debug`, `?debug=1`).
 * Dependency-free so production can run this check without loading the debug hook.
 */
export function isDebugQuery(search: string): boolean {
  return new URLSearchParams(search).has('debug');
}
