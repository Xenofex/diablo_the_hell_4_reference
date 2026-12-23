import { type CSSProperties, type RefObject, useLayoutEffect, useState } from 'react';

const PAGE_GUTTER = 36; // .wrap left + right padding
const SHELL_BORDERS = 2;

/**
 * Centred layout only: when the viewport can fit the table's full natural width, the table
 * shell breaks out of the 1240px column and spans the viewport (minus the page gutters).
 * When the window is only slightly wider than the column (not enough for the whole table),
 * the caller keeps the centred, internally scrolling layout.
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

  useLayoutEffect(() => {
    if (!enabled) {
      setAutoWide(false);
      setFullWidthPx(null);
      return;
    }
    const table = tableRef.current;
    if (!table) return;
    let raf = 0;
    const measure = () => {
      // Temporarily lay the table out at the width it needs to avoid horizontal overflow
      // (ignoring the shell's min-width:100% stretch): max-content for max-content tables
      // (matrix, items), min-content for the width:100% spells table.
      const prevWidth = table.style.width;
      const prevMinWidth = table.style.minWidth;
      table.style.width = measureWidth;
      table.style.minWidth = '0px';
      const natural = table.getBoundingClientRect().width;
      table.style.width = prevWidth;
      table.style.minWidth = prevMinWidth;

      const avail = document.documentElement.clientWidth - PAGE_GUTTER;
      const target = maxWidth != null ? Math.min(avail, maxWidth) : avail;
      setFullWidthPx(target);
      setAutoWide(natural <= target - SHELL_BORDERS);
    };
    measure();
    const schedule = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        measure();
      });
    };
    window.addEventListener('resize', schedule);
    const ro = new ResizeObserver(schedule);
    ro.observe(table);
    return () => {
      window.removeEventListener('resize', schedule);
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [enabled, tableRef, contentKey, measureWidth, maxWidth]);

  const style =
    autoWide && fullWidthPx != null
      ? ({ '--table-full-w': `${fullWidthPx}px` } as CSSProperties)
      : undefined;

  return { autoWide, style };
}
