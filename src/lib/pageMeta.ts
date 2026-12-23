/**
 * Public name of the site. index.html repeats it for link previews (Discord reads that file,
 * not the title set after load). Pages is served from diablo_the_hell_4_reference.
 */
export const SITE_NAME = 'The Hell 4 Reference';

/** Hash routes share one HTML file. index.html holds the preview tags; each page refreshes them after load. */
export const DEFAULT_DESCRIPTION =
  'Browse perks, synergies, traits, spells, classes, shrines, and item drop rules for the Diablo 1 mod The Hell 4.';

export function pageTitle(page: string): string {
  return `${page} — ${SITE_NAME}`;
}

export function setPageMeta(title: string, description: string): void {
  document.title = title;
  setMeta('name', 'description', description);
  setMeta('name', 'twitter:title', title);
  setMeta('name', 'twitter:description', description);
  setMeta('property', 'og:title', title);
  setMeta('property', 'og:description', description);
}

export function clipMeta(text: string, max = 160): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, max - 1).trimEnd() + '…';
}

function setMeta(attr: 'name' | 'property', key: string, content: string): void {
  let el = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}
