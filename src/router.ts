export type AppRoute = 'studio' | 'profile' | 'library';
export type Route = 'landing' | AppRoute;

const APP_ROUTES: readonly AppRoute[] = ['studio', 'profile', 'library'];

/**
 * Maps a location hash to a route. App screens live under `#/…`; any other
 * hash (e.g. `#faq`) is an in-page anchor on the landing page.
 */
export function parseRoute(hash: string): Route {
  if (!hash.startsWith('#/')) return 'landing';
  const name = hash.slice(2).split(/[/?]/)[0] ?? '';
  return (APP_ROUTES as readonly string[]).includes(name) ? (name as AppRoute) : 'landing';
}
