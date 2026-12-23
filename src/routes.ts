import { lazy } from 'react';

/**
 * Each page is a dynamic import so the web build emits a separate chunk, and so
 * that chunk's catalogues (perks, spells, items, …) stay out of the entry.
 * vite-plugin-singlefile turns these back into one file for the offline build.
 */
export const loadPerksPage = () => import('./components/PerksSynergiesPage');
export const loadDetailPage = () => import('./components/DetailPage');
export const loadTraitsPage = () => import('./components/TraitsPage');
export const loadGameChangersPage = () => import('./components/GameChangersPage');
export const loadSpellsPage = () => import('./components/SpellsPage');
export const loadClassesPage = () => import('./components/ClassesPage');
export const loadItemsPage = () => import('./components/ItemsPage');
export const loadItemDetailPage = () => import('./components/ItemDetailPage');
export const loadDropRulesPage = () => import('./components/DropRulesPage');
export const loadShrinesPage = () => import('./components/ShrinesPage');

export const PerksSynergiesPage = lazy(loadPerksPage);
export const DetailPage = lazy(loadDetailPage);
export const TraitsPage = lazy(loadTraitsPage);
export const GameChangersPage = lazy(loadGameChangersPage);
export const SpellsPage = lazy(loadSpellsPage);
export const ClassesPage = lazy(loadClassesPage);
export const ItemsPage = lazy(loadItemsPage);
export const ItemDetailPage = lazy(loadItemDetailPage);
export const DropRulesPage = lazy(loadDropRulesPage);
export const ShrinesPage = lazy(loadShrinesPage);

const LOADERS: { test: (path: string) => boolean; load: () => Promise<unknown> }[] = [
  { test: p => p.startsWith('/item/'), load: loadItemDetailPage },
  { test: p => p === '/items/drop-rules' || p === '/drop-rules', load: loadDropRulesPage },
  { test: p => p === '/items' || p.startsWith('/items/'), load: loadItemsPage },
  { test: p => p.startsWith('/perk/') || p.startsWith('/synergy/'), load: loadDetailPage },
  { test: p => p === '/traits' || p.startsWith('/traits/'), load: loadTraitsPage },
  { test: p => p === '/game-changers' || p.startsWith('/game-changers/'), load: loadGameChangersPage },
  { test: p => p === '/spells' || p.startsWith('/spells/'), load: loadSpellsPage },
  { test: p => p === '/classes' || p.startsWith('/classes/'), load: loadClassesPage },
  { test: p => p === '/shrines' || p.startsWith('/shrines/'), load: loadShrinesPage },
  { test: p => p === '/', load: loadPerksPage },
];

export function routePath(hash: string): string {
  let path = hash.startsWith('#') ? hash.slice(1) : hash;
  const q = path.indexOf('?');
  if (q >= 0) path = path.slice(0, q);
  if (!path.startsWith('/')) path = '/' + path;
  return path || '/';
}

/** Fetch the chunk for a hash route. Used at startup and when a nav link is warmed. */
export function preloadRoute(hash: string): void {
  const path = routePath(hash);
  const hit = LOADERS.find(entry => entry.test(path));
  if (hit) void hit.load();
}
