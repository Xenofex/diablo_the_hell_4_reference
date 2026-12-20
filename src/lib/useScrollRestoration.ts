import { useEffect, useLayoutEffect, useRef } from 'react';

/**
 * Remembers the scroll position per history entry (React Router `location.key`),
 * so going Back from a detail page returns to the same spot in the list.
 * REPLACE navigations (filter changes, typing) keep the current scroll position.
 */
export function useScrollRestoration(key: string, navType: string) {
  const positions = useRef(new Map<string, number>());
  const lastY = useRef(0);
  const prevKey = useRef(key);

  useEffect(() => {
    const onScroll = () => {
      lastY.current = window.scrollY;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useLayoutEffect(() => {
    if (navType === 'REPLACE') {
      positions.current.set(key, lastY.current);
      prevKey.current = key;
      return;
    }
    if (prevKey.current !== key) positions.current.set(prevKey.current, lastY.current);
    const y = positions.current.get(key) ?? 0;
    window.scrollTo(0, y);
    lastY.current = y;
    prevKey.current = key;
  }, [key, navType]);
}
