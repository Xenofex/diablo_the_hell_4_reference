import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Hover/focus rich HTML tooltip (same look as the app's term tooltips); content is portalled to <body>.
 * `triggerClass` is appended to the `.tip-trigger` span (e.g. to lay out a table-cell row).
 * `focusable` puts the trigger in the tab order — turn it off for long lists of small triggers.
 */
export function InfoTip({
  children,
  tip,
  triggerClass = '',
  focusable = true,
}: {
  children: ReactNode;
  tip: ReactNode;
  triggerClass?: string;
  focusable?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number; below: boolean } | null>(null);

  useEffect(() => {
    if (!pos) return;
    const hide = () => setPos(null);
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setPos(null);
    };
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
      window.removeEventListener('keydown', onKey);
    };
  }, [pos]);

  const show = () => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = r.top < 220;
    const half = 225;
    setPos({
      left: Math.min(window.innerWidth - half, Math.max(half, r.left + r.width / 2)),
      top: below ? r.bottom + 8 : r.top - 8,
      below,
    });
  };

  return (
    <>
      <span
        ref={ref}
        className={`tip-trigger${triggerClass ? ' ' + triggerClass : ''}`}
        {...(focusable ? { tabIndex: 0 } : {})}
        onMouseEnter={show}
        onMouseLeave={() => setPos(null)}
        onFocus={show}
        onBlur={() => setPos(null)}
      >
        {children}
      </span>
      {pos &&
        createPortal(
          <div
            className="term-tip info-tip"
            role="tooltip"
            style={{ left: pos.left, top: pos.top, transform: pos.below ? 'translateX(-50%)' : 'translateX(-50%) translateY(-100%)' }}
          >
            {tip}
          </div>,
          document.body,
        )}
    </>
  );
}
