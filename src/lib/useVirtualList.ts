import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { onWindowScrollRestored } from './useScrollRestoration';

/**
 * Windowed rows for the perks matrix. The table is hundreds of rows by ~44 cells;
 * mounting all of them blocks the click onto the Perks & Synergies tab. Only the
 * rows that intersect the viewport (plus overscan) are in the DOM. Top and bottom
 * spacer rows keep the page's scroll height, so window scroll and Back-to-list
 * restoration stay pixel based.
 *
 * Row heights vary (wrapped descriptions, stacked rank values, pills) and are
 * measured after layout. Heights are cached for the session: a row's height does
 * not depend on the class filter, clvl, or viewport, because the name / description
 * columns have fixed widths.
 */

/** First-paint guess for a data row, before it has been measured. */
export const ROW_ESTIMATE = 64;
/** First-paint guess for a category separator row. */
export const SEP_ESTIMATE = 28;

const OVERSCAN = 8;

const heightCache = new Map<string, number>();

interface Range {
  start: number;
  end: number;
}

interface Options<T extends HTMLElement> {
  /** List identity. Offsets and the visible window rebuild when it changes. */
  revision: unknown;
  /** Something that changes the position of `anchorRef` without changing the list (layout width). */
  layoutKey: unknown;
  count: number;
  keyAt: (index: number) => string;
  estimateAt: (index: number) => number;
  anchorRef: RefObject<T | null>;
  /** Window scrollY to aim at before the first layout. */
  initialScrollY: number;
  /** Guessed document-y of the anchor, used only for that first window. */
  initialAnchor: number;
}

function buildOffsets(count: number, keyAt: (index: number) => string, estimateAt: (index: number) => number): number[] {
  const off = new Array<number>(count + 1);
  off[0] = 0;
  for (let i = 0; i < count; i++) off[i + 1] = off[i] + (heightCache.get(keyAt(i)) ?? estimateAt(i));
  return off;
}

/** Largest i with offsets[i] <= y, clamped to a real row. */
function rowAt(offsets: number[], y: number): number {
  const last = offsets.length - 2;
  if (last <= 0) return 0;
  if (y <= 0) return 0;
  let lo = 0;
  let hi = last;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (offsets[mid] <= y) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function rangeFor(offsets: number[], viewTop: number, viewport: number, overscan: number): Range {
  const n = offsets.length - 1;
  if (n <= 0) return { start: 0, end: 0 };
  const viewBottom = viewTop + Math.max(viewport, 1);
  let start = Math.max(0, rowAt(offsets, viewTop) - overscan);
  let end = Math.min(n, rowAt(offsets, viewBottom) + 1 + overscan);
  if (end < start) end = start;
  return { start, end };
}

export function useVirtualList<T extends HTMLElement>({
  revision,
  layoutKey,
  count,
  keyAt,
  estimateAt,
  anchorRef,
  initialScrollY,
  initialAnchor,
}: Options<T>) {
  const keyAtRef = useRef(keyAt);
  const estimateAtRef = useRef(estimateAt);
  keyAtRef.current = keyAt;
  estimateAtRef.current = estimateAt;

  const [tick, setTick] = useState(0);
  const offsets = useMemo(
    () => buildOffsets(count, keyAt, estimateAt),
    [count, tick, keyAt, estimateAt],
  );
  const offsetsRef = useRef(offsets);
  offsetsRef.current = offsets;

  const [range, setRange] = useState<Range>(() =>
    rangeFor(offsets, initialScrollY - initialAnchor, window.innerHeight, OVERSCAN),
  );
  const rangeRef = useRef(range);
  rangeRef.current = range;

  const anchorDocTopRef = useRef<number | null>(null);

  const updateRef = useRef<(reanchor: boolean) => void>(() => {});
  updateRef.current = (reanchor: boolean) => {
    const anchor = anchorRef.current;
    const off = offsetsRef.current;
    const n = off.length - 1;
    if (!anchor || n <= 0) {
      const cur = rangeRef.current;
      if (cur.start !== 0 || cur.end !== 0) {
        const next = { start: 0, end: 0 };
        rangeRef.current = next;
        setRange(next);
      }
      return;
    }
    if (reanchor || anchorDocTopRef.current == null) {
      anchorDocTopRef.current = anchor.getBoundingClientRect().top + window.scrollY;
    }
    const viewTop = window.scrollY - anchorDocTopRef.current;
    const next = rangeFor(off, viewTop, window.innerHeight, OVERSCAN);
    const cur = rangeRef.current;
    if (cur.start === next.start && cur.end === next.end) return;
    rangeRef.current = next;
    setRange(next);
  };

  useEffectScroll(updateRef, anchorDocTopRef);

  // Recompute the window before paint when the list, the measured heights, or the
  // layout around the table changes. Scroll restoration in an ancestor runs after
  // this effect; it notifies us once window.scrollY is the restored value.
  useLayoutEffect(() => {
    anchorDocTopRef.current = null;
    updateRef.current(true);
    return onWindowScrollRestored(() => updateRef.current(true));
  }, [tick, revision, layoutKey]);

  // Measure the rows we just committed and fold real heights into the spacers.
  // A row that starts above the viewport grows the content the user has already
  // scrolled past, so the scroll position moves with it and the visible rows stay put.
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    const rows = anchor.querySelectorAll<HTMLTableRowElement>('tr[data-k]');
    let changed = false;
    let delta = 0;
    for (const tr of rows) {
      const key = tr.dataset.k;
      const index = Number(tr.dataset.i);
      if (!key || Number.isNaN(index)) continue;
      const height = tr.offsetHeight;
      if (height <= 0) continue;
      const prev = heightCache.get(key) ?? estimateAtRef.current(index);
      if (!heightCache.has(key)) heightCache.set(key, height);
      if (height === prev) continue;
      heightCache.set(key, height);
      if (tr.getBoundingClientRect().top < 0) delta += height - prev;
      changed = true;
    }
    if (delta) window.scrollBy(0, delta);
    if (changed) setTick(t => t + 1);
  }, [anchorRef, range.start, range.end, revision, layoutKey]);

  const start = Math.min(range.start, count);
  const end = Math.min(count, Math.max(range.end, start));
  const padTop = offsets[start] ?? 0;
  const padBottom = Math.max(0, (offsets[count] ?? 0) - (offsets[end] ?? 0));
  return { start, end, padTop, padBottom };
}

function useEffectScroll(
  updateRef: RefObject<(reanchor: boolean) => void>,
  anchorDocTopRef: RefObject<number | null>,
) {
  useLayoutEffect(() => {
    let raf = 0;
    let lastY = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if (y === lastY) return;
      lastY = y;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        updateRef.current(false);
      });
    };
    const onResize = () => {
      anchorDocTopRef.current = null;
      updateRef.current(true);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [updateRef, anchorDocTopRef]);
}
