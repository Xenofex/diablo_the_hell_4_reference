import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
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
  // Last scrollY observed when layout was clean (scroll event, or the start of a
  // resize-observer callback). Reading window.scrollY from a layout effect forces
  // a layout of the whole table: the effect runs in the commit, before the browser
  // has laid the new rows out.
  const scrollYRef = useRef(initialScrollY);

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
    // Re-reading the anchor invalidates nothing only when layout is already clean.
    // Callers that run from a layout effect pass reanchor false and reuse the
    // position the resize observer stored after the browser's own layout.
    if (anchorDocTopRef.current == null) {
      if (!reanchor) return;
    }
    if (reanchor) {
      scrollYRef.current = window.scrollY;
      anchorDocTopRef.current = anchor.getBoundingClientRect().top + scrollYRef.current;
    }
    const anchorDocTop = anchorDocTopRef.current;
    if (anchorDocTop == null) return;
    const viewTop = scrollYRef.current - anchorDocTop;
    const next = rangeFor(off, viewTop, window.innerHeight, OVERSCAN);
    const cur = rangeRef.current;
    if (cur.start === next.start && cur.end === next.end) return;
    rangeRef.current = next;
    setRange(next);
  };

  useEffectScroll(updateRef, scrollYRef);

  // Recompute the window before paint when the list, the measured heights, or the
  // layout around the table changes. Scroll restoration in an ancestor runs after
  // this effect; it notifies us once window.scrollY is the restored value. The
  // anchor position itself is filled in by the resize observer below, after the
  // browser has laid the new rows out — reading it here would force that layout.
  useLayoutEffect(() => {
    updateRef.current(false);
    return onWindowScrollRestored(() => updateRef.current(false));
  }, [tick, revision, layoutKey]);

  // Measure the rows we just committed and fold real heights into the spacers.
  // A row that starts above the viewport grows the content the user has already
  // scrolled past, so the scroll position moves with it and the visible rows stay put.
  // The observer runs after the browser's layout, so the reads below are not a
  // forced reflow. useAutoFullWidth observes its clone later in the same frame
  // and must stay that way: a style write before this callback would make these
  // reads force a second layout.
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    if (!anchor) return;
    let syncing = false;
    const ro = new ResizeObserver(() => {
      const node = anchorRef.current;
      if (!node) return;
      // The browser just finished layout, so these reads are not a forced reflow.
      // Cache scrollY before any write: the flush below dirties layout, and the
      // window update must not read it again.
      scrollYRef.current = window.scrollY;
      const docTop = node.getBoundingClientRect().top + scrollYRef.current;
      const trs = node.querySelectorAll<HTMLTableRowElement>('tr[data-k]');
      const samples: { key: string; index: number; height: number; above: boolean }[] = [];
      for (const tr of trs) {
        const key = tr.dataset.k;
        const index = Number(tr.dataset.i);
        if (!key || Number.isNaN(index)) continue;
        const height = tr.offsetHeight;
        if (height <= 0) continue;
        samples.push({ key, index, height, above: tr.getBoundingClientRect().top < 0 });
      }
      anchorDocTopRef.current = docTop;
      let changed = false;
      let delta = 0;
      for (const row of samples) {
        const known = heightCache.has(row.key);
        const prev = known ? (heightCache.get(row.key) as number) : estimateAtRef.current(row.index);
        if (!known) heightCache.set(row.key, row.height);
        if (row.height === prev) continue;
        heightCache.set(row.key, row.height);
        if (row.above) delta += row.height - prev;
        changed = true;
      }
      if (delta) {
        window.scrollBy(0, delta);
        // scrollBy moved the window with the content above it. Keep the cached
        // scroll in step without reading it back — a read here is inside the
        // commit flush and would force another layout.
        scrollYRef.current += delta;
      }
      if (syncing) {
        if (changed) queueMicrotask(() => setTick(t => t + 1));
        return;
      }
      // Commit the corrected spacers and window before paint. A later observer
      // in this frame (the intrinsic-width clone) must not run first — see useAutoFullWidth.
      syncing = true;
      try {
        flushSync(() => {
          if (changed) setTick(t => t + 1);
          else updateRef.current(false);
        });
      } finally {
        syncing = false;
      }
    });
    ro.observe(anchor);
    return () => ro.disconnect();
  }, [anchorRef, range.start, range.end, revision, layoutKey]);

  const start = Math.min(range.start, count);
  const end = Math.min(count, Math.max(range.end, start));
  const padTop = offsets[start] ?? 0;
  const padBottom = Math.max(0, (offsets[count] ?? 0) - (offsets[end] ?? 0));
  return { start, end, padTop, padBottom };
}

function useEffectScroll(
  updateRef: RefObject<(reanchor: boolean) => void>,
  scrollYRef: RefObject<number>,
) {
  useLayoutEffect(() => {
    let raf = 0;
    // Leave lastY unknown. Reading scrollY while subscribing runs in the commit,
    // and that read forces layout of the dirty table.
    let lastY = Number.NaN;
    const onScroll = () => {
      const y = window.scrollY;
      if (y === lastY) return;
      lastY = y;
      scrollYRef.current = y;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        updateRef.current(false);
      });
    };
    let rafOuter = 0;
    const onResize = () => {
      // innerHeight changed; shift the window with the anchor we already have.
      // Re-read the anchor on the next frame, after the resize layout has been
      // painted, so the read is not a forced reflow.
      updateRef.current(false);
      if (rafOuter) cancelAnimationFrame(rafOuter);
      rafOuter = requestAnimationFrame(() => {
        rafOuter = requestAnimationFrame(() => {
          rafOuter = 0;
          updateRef.current(true);
        });
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      if (raf) cancelAnimationFrame(raf);
      if (rafOuter) cancelAnimationFrame(rafOuter);
    };
  }, [updateRef, scrollYRef]);
}
