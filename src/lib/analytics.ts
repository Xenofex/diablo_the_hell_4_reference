/**
 * Google Analytics 4 (gtag.js) for the published site. `.env.web` holds
 * VITE_GA_TAG_ID and only `vite build --mode web` reads that file, so the
 * offline copy and `pnpm dev` never load the tag. With the id empty both
 * functions here compile away.
 */
const tagId = import.meta.env.VITE_GA_TAG_ID;

declare global {
  interface Window {
    dataLayer: unknown[];
    gtag: (...args: unknown[]) => void;
  }
}

export function initAnalytics(): void {
  if (!tagId) return;
  window.dataLayer ??= [];
  window.gtag = function () {
    window.dataLayer.push(arguments);
  };
  window.gtag('js', new Date());
  // Page views are sent by trackPageView() per route instead: each filter change
  // rewrites the hash query, which must not count as a page view. The stream's
  // "Page changes based on browser history events" is off for the same reason.
  window.gtag('config', tagId, { send_page_view: false });
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${tagId}`;
  document.head.append(script);
}

/** One page view per hash route, without the filter query that follows it. */
export function trackPageView(path: string): void {
  if (!tagId) return;
  window.gtag?.('event', 'page_view', {
    page_location: document.location.href.split('#')[0] + '#' + path,
    page_title: document.title,
  });
}
