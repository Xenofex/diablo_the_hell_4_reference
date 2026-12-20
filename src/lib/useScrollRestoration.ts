import { useEffect, useLayoutEffect, useRef } from 'react';

/**
 * Remembers the page scroll position (horizontal + vertical) per history entry
 * (React Router `location.key`), so going Back from a detail page returns to the
 * same spot in the long browse table.
 * REPLACE navigations (filter changes, typing) keep the current scroll position.
 */
export function useScrollRestoration(key: string, navType: string) {
  const positions = useRef(new Map<string, { x: number; y: number }>());
  const last = useRef({ x: 0, y: 0 });
  const prevKey = useRef(key);

  useEffect(() => {
    const onScroll = () => {
      last.current = { x: window.scrollX, y: window.scrollY };
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useLayoutEffect(() => {
    if (navType === 'REPLACE') {
      positions.current.set(key, last.current);
      prevKey.current = key;
      return;
    }
    if (prevKey.current !== key) positions.current.set(prevKey.current, last.current);
    const p = positions.current.get(key) ?? { x: 0, y: 0 };
    window.scrollTo(p.x, p.y);
    last.current = p;
    prevKey.current = key;
  }, [key, navType]);
}
