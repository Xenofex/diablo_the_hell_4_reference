import { type CSSProperties, type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

const PAGE_GUTTER = 36; // .wrap left + right padding
const SHELL_BORDERS = 2;

/**
 * Centred layout only: when the viewport can fit the table's full natural width, the table
 * shell breaks out of the 1240px column and spans the viewport (minus the page gutters).
 * When the window is only slightly wider than the column (not enough for the whole table),
 * the caller keeps the centred, internally scrolling layout.
 *
 * Natural width comes from a hidden clone. The previous version assigned `width` on the
 * live table and then read it back, which forced a second layout of the page (Lighthouse's
 * forced-reflow insight) and, because that table was also the resize target, repeated the
 * layout on every size change. A ResizeObserver entry already carries the clone's width,
 * so script never reads layout.
 *
 * The clone is observed from a microtask queued here. Row measurement on the perks table
 * registers its observer during the layout effect, so that callback runs first in the
 * frame — while layout is still the one the browser just finished — and can read row
 * geometry without forcing another layout. Keep this microtask; observing the clone
 * synchronously would run its callback first and invalidate layout before that read.
 */
export function useAutoFullWidth(
  enabled: boolean,
  tableRef: RefObject<HTMLTableElement | null>,
  contentKey: unknown,
  measureWidth: 'max-content' | 'min-content' = 'max-content',
  maxWidth?: number,
) {
  const [autoWide, setAutoWide] = useState(false);
  const [fullWidthPx, setFullWidthPx] = useState<number | null>(null);
  const wideRef = useRef(false);
  const widthRef = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (!enabled) {
      if (wideRef.current || widthRef.current != null) {
        wideRef.current = false;
        widthRef.current = null;
        setAutoWide(false);
        setFullWidthPx(null);
      }
      return;
    }
    const table = tableRef.current;
    if (!table) return;

    let natural: number | null = null;
    let avail = 0;
    let cancelled = false;
    let stopMeasure = () => {};

    const apply = () => {
      if (cancelled || natural == null || avail <= 0) return;
      const target = maxWidth != null ? Math.min(avail, maxWidth) : avail;
      const wide = natural <= target - SHELL_BORDERS;
      const widthSame = widthRef.current != null && Math.abs(widthRef.current - target) < 0.5;
      const wideSame = wideRef.current === wide;
      if (widthSame && wideSame) return;
      flushSync(() => {
        if (!widthSame) {
          widthRef.current = target;
          setFullWidthPx(target);
        }
        if (!wideSame) {
          wideRef.current = wide;
          setAutoWide(wide);
        }
      });
    };

    const startMeasure = () => {
      stopMeasure();
      stopMeasure = watchIntrinsicWidth(table, measureWidth, width => {
        if (cancelled || width < 1) return;
        natural = width;
        apply();
      });
    };

    const viewport = new ResizeObserver(entries => {
      const width = entries[0]?.contentRect.width ?? 0;
      if (width > 0) avail = width - PAGE_GUTTER;
      if (natural != null) apply();
    });

    // After every layout effect has subscribed, so those callbacks are delivered
    // ahead of this one. See the note above.
    queueMicrotask(() => {
      if (cancelled) return;
      viewport.observe(document.documentElement);
      startMeasure();
    });

    const onFonts = () => {
      if (!cancelled) startMeasure();
    };
    document.fonts?.addEventListener('loadingdone', onFonts);

    return () => {
      cancelled = true;
      viewport.disconnect();
      stopMeasure();
      document.fonts?.removeEventListener('loadingdone', onFonts);
    };
  }, [enabled, tableRef, contentKey, measureWidth, maxWidth]);

  const style =
    autoWide && fullWidthPx != null
      ? ({ '--table-full-w': `${fullWidthPx}px` } as CSSProperties)
      : undefined;

  return { autoWide, style };
}

/** Lay a copy out at its intrinsic width and report that width without reading layout. */
function watchIntrinsicWidth(
  source: HTMLTableElement,
  measureWidth: 'max-content' | 'min-content',
  onWidth: (width: number) => void,
): () => void {
  const host = document.createElement('div');
  host.setAttribute('aria-hidden', 'true');
  // A fixed 0×0 box does not expand the page, and it does not clamp a table whose
  // width is max-content / min-content: the table still lays out at that width.
  // It stays under the table's parent so inherited custom properties still apply.
  // The matrix columns are `--name-w` and the rest, set on `.matrix-wrap`; a clone
  // appended to `document.body` loses them and reports a too-small width.
  host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none';
  const clone = source.cloneNode(true) as HTMLTableElement;
  clone.removeAttribute('id');
  clone.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
  clone.style.width = measureWidth;
  clone.style.minWidth = '0';
  clone.style.maxWidth = 'none';
  host.appendChild(clone);
  (source.parentElement ?? document.body).appendChild(host);

  let done = false;
  let ro: ResizeObserver | null = null;
  const finish = () => {
    done = true;
    ro?.disconnect();
    host.remove();
  };
  ro = new ResizeObserver(entries => {
    if (done) return;
    const entry = entries[0];
    const width = entry?.borderBoxSize?.[0]?.inlineSize || entry?.contentRect.width || 0;
    if (width < 1) return;
    finish();
    onWidth(width);
  });
  ro.observe(clone);
  return finish;
}
