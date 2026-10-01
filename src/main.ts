import '@fontsource/playfair-display/latin-700.css';
import '@fontsource/playfair-display/latin-900.css';
import '@fontsource/playfair-display/latin-700-italic.css';
import '@fontsource/dm-sans/latin-300.css';
import '@fontsource/dm-sans/latin-400.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-mono/latin-400.css';
import './styles/main.css';

import { Store } from './lib/storage';
import { parseRoute, type Route } from './router';
import { byId } from './ui/dom';
import { initLanding } from './views/landing';
import { createLibraryView } from './views/library';
import { createProfileView } from './views/profile';
import { createStudio } from './views/studio';

const store = new Store();
store.migrateLegacy();

const navigate = (route: string) => {
  window.location.hash = `#/${route}`;
};

const libraryCount = byId('libraryCount');
function updateLibraryCount(): void {
  const count = store.getLibrary().length;
  libraryCount.hidden = count === 0;
  libraryCount.textContent = String(count);
}

const views = {
  studio: createStudio({ store, onLibraryChange: updateLibraryCount }),
  profile: createProfileView({ store, navigate }),
  library: createLibraryView({ store, onChange: updateLibraryCount }),
};

const viewElements: Record<Route, HTMLElement> = {
  landing: byId('landingView'),
  studio: byId('studioView'),
  profile: byId('profileView'),
  library: byId('libraryView'),
};

const TITLES: Record<Route, string> = {
  landing: 'GhostDraft — Turn voice notes into LinkedIn posts',
  studio: 'Studio · GhostDraft',
  profile: 'Voice profile · GhostDraft',
  library: 'Library · GhostDraft',
};

let current: Route | null = null;

function render(): void {
  const route = parseRoute(window.location.hash);
  if (route === current) return;
  const previous = current;
  current = route;

  if (previous && previous !== 'landing') views[previous].hide();
  for (const [name, el] of Object.entries(viewElements)) el.hidden = name !== route;

  document.body.dataset.mode = route === 'landing' ? 'landing' : 'app';
  document.title = TITLES[route];
  document.querySelectorAll<HTMLAnchorElement>('[data-route-link]').forEach((link) => {
    if (link.dataset.routeLink === route) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });

  if (route !== 'landing') views[route].show();

  // Only reset scroll / focus when switching screens, not on first load of an anchor.
  if (previous !== null) {
    window.scrollTo({ top: 0 });
    byId('main').focus({ preventScroll: true });
  }
}

// Landing anchors (#how, #faq…) should scroll, not switch screens.
window.addEventListener('hashchange', () => {
  const hash = window.location.hash;
  if (!hash.startsWith('#/') && hash.length > 1) {
    if (current !== 'landing') render();
    document.getElementById(hash.slice(1))?.scrollIntoView();
    return;
  }
  render();
});

const header = byId('siteHeader');
window.addEventListener(
  'scroll',
  () => header.classList.toggle('is-scrolled', window.scrollY > 24),
  { passive: true },
);

initLanding();
updateLibraryCount();
render();
