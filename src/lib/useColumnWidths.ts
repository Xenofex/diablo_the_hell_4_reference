import { type RefObject, useLayoutEffect, useState } from 'react';
import { flushSync } from 'react-dom';

/**
 * Widths of the centred table's body columns, mirrored onto the separate sticky header.
 * Sizes come from ResizeObserver entries. Reading `getBoundingClientRect` here, in the
 * layout effect that just committed the rows, forced a layout of the whole table.
 */
export function useColumnWidths(
  enabled: boolean,
  tableRef: RefObject<HTMLTableElement | null>,
  relayoutKey: unknown,
): number[] | null {
  const [widths, setWidths] = useState<number[] | null>(null);

  useLayoutEffect(() => {
    if (!enabled) {
      setWidths(null);
      return;
    }
    const table = tableRef.current;
    const row = table?.querySelector('tbody tr');
    if (!row || row.children.length < 2) {
      setWidths(null);
      return;
    }
    const cells = Array.from(row.children) as HTMLElement[];
    const latest = new Map<HTMLElement, number>();
    let syncing = false;

    const ro = new ResizeObserver(entries => {
      for (const entry of entries) {
        const cell = entry.target as HTMLElement;
        const width = entry.borderBoxSize?.[0]?.inlineSize || entry.contentRect.width;
        if (width > 0) latest.set(cell, Math.round(width * 100) / 100);
      }
      if (latest.size < cells.length) return;
      const next = cells.map(cell => latest.get(cell) ?? 0);
      if (next.some(width => width <= 0)) return;
      if (syncing) return;
      syncing = true;
      try {
        flushSync(() => {
          setWidths(prev =>
            prev && prev.length === next.length && prev.every((width, i) => Math.abs(width - next[i]) < 0.5) ? prev : next,
          );
        });
      } finally {
        syncing = false;
      }
    });
    for (const cell of cells) ro.observe(cell);
    return () => ro.disconnect();
  }, [enabled, tableRef, relayoutKey]);

  return widths;
}
