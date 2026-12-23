import { useLayoutEffect, useRef } from 'react';

const positions = new Map<string, { x: number; y: number }>();
const restoreListeners = new Set<() => void>();

/**
 * Scroll position the perks table should open at. REPLACE keeps whatever is on
 * screen; POP/PUSH read the position saved for that history entry.
 */
export function restoredWindowScroll(key: string, navType: string): { x: number; y: number } {
  if (navType === 'REPLACE') return { x: window.scrollX, y: window.scrollY };
  return positions.get(key) ?? { x: 0, y: 0 };
}

/** Fires after a POP/PUSH restoration has assigned window.scrollX/Y. */
export function onWindowScrollRestored(listener: () => void): () => void {
  restoreListeners.add(listener);
  return () => restoreListeners.delete(listener);
}

/**
 * Remembers the page scroll position (horizontal + vertical) per history entry
 * (React Router `location.key`), so going Back from a detail page returns to the
 * same spot in the long browse table.
 * REPLACE navigations (filter changes, typing) keep the current scroll position.
 *
 * The outgoing position is snapshotted during render. Parent render runs before
 * the next page's layout effects, and the perks table's row measurement can
 * scrollBy in that phase — reading window.scrollY in the layout effect would
 * save that adjustment instead of the page the user just left.
 */
export function useScrollRestoration(key: string, navType: string) {
  const prevKey = useRef(key);
  if (prevKey.current !== key && navType !== 'REPLACE') {
    positions.set(prevKey.current, { x: window.scrollX, y: window.scrollY });
  }

  useLayoutEffect(() => {
    if (navType === 'REPLACE') {
      positions.set(key, { x: window.scrollX, y: window.scrollY });
      prevKey.current = key;
      return;
    }
    const p = positions.get(key) ?? { x: 0, y: 0 };
    window.scrollTo(p.x, p.y);
    prevKey.current = key;
    for (const listener of restoreListeners) listener();
  }, [key, navType]);
}
