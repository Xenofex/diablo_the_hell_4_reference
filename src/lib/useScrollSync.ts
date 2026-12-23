import { useCallback, useRef } from 'react';

/**
 * Split-table horizontal scroll sync (used in the centred 1240px layout, where the table
 * area itself scrolls horizontally instead of the whole page). The header lives in its
 * own sticky, clipped wrapper; the body lives in an overflow-x:auto wrapper. Mirror the
 * body's scrollLeft onto the header so columns stay aligned, and let sticky left columns
 * in both tables stick to their own wrapper's viewport.
 */
export function useScrollSync() {
  const headRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const onBodyScroll = useCallback(() => {
    if (headRef.current && bodyRef.current) headRef.current.scrollLeft = bodyRef.current.scrollLeft;
  }, []);
  const resetScroll = useCallback(() => {
    if (bodyRef.current) bodyRef.current.scrollLeft = 0;
    if (headRef.current) headRef.current.scrollLeft = 0;
  }, []);
  return { headRef, bodyRef, onBodyScroll, resetScroll };
}
