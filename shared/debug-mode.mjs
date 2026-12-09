/** Debug UI is opt-in through the URL search string, never the hash route. */
export function isDebugMode(search = typeof window === 'undefined' ? '' : window.location.search) {
  return new URLSearchParams(search).get('debug') === '1';
}
