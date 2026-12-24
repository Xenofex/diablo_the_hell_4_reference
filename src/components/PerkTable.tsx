import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import type { ClassFilter, Entry } from '../types';
import { bestRank, BY_ID, CAT_LABEL, CLASSES, classCoverage, GROUPS } from '../lib/data';
import { effectText, reqPlain, templateText } from '../lib/format';
import type { SortMode } from '../lib/filters';
import { restoredWindowScroll } from '../lib/useScrollRestoration';
import { useFullWidth } from '../lib/useFullWidth';
import { useScrollSync } from '../lib/useScrollSync';
import { useAutoFullWidth } from '../lib/useAutoFullWidth';
import { ROW_ESTIMATE, SEP_ESTIMATE, useVirtualList } from '../lib/useVirtualList';
import Pills from './Pills';

/** Number of rank columns shown on the front page; the rest are behind the "More" column */
export const RANK_COLS = 10;

/**
 * Document-y of the matrix body before the first layout: top bar (60) + filter
 * row (~80) + list meta (~46) + the two header rows (27 + 112). The virtualizer
 * only uses this to pick the first window; layout corrects it before paint.
 */
const ANCHOR_GUESS = 330;

const GROUP_LABEL: Record<string, string> = {
  DEFENSIVE: 'Defensive perks',
  OFFENSIVE: 'Offensive perks',
  UTILITY: 'Utility perks',
  OTHER: 'Other perks',
  SYNERGY: 'Synergies',
};

const GROUP_START = new Set(GROUPS.map(g => g.members[0]));
const COL_COUNT = 2 + RANK_COLS + 1 + CLASSES.length;
/** Soft hyphens so landscape headers can wrap long class names in a narrow column. */
const CLASS_WRAP: Record<string, string> = {
  Inquisitor: 'Inquis\u00ADitor',
  Guardian: 'Guard\u00ADian',
  Sharpshooter: 'Sharp\u00ADshooter',
  Elementalist: 'Element\u00ADalist',
  Demonologist: 'Demon\u00ADologist',
  Necromancer: 'Necro\u00ADmancer',
  Beastmaster: 'Beast\u00ADmaster',
  Assassin: 'Assas\u00ADsin',
  Gladiatrix: 'Gladia\u00ADtrix',
  Bombardier: 'Bombard\u00ADier',
  Berserker: 'Berserk\u00ADer',
  Executioner: 'Execu\u00ADtioner',
  Murmillo: 'Mur\u00ADmillo',
  Dimachaerus: 'Dima\u00ADchaerus',
};

interface Props {
  items: Entry[];
  cf: ClassFilter;
  clvl: number | null;
  /** class/clvl context query to carry into the detail page URL */
  ctxQuery: string;
  sort: SortMode;
}

interface PreparedRank {
  vals: string[] | null;
  clvl: number;
  mask: number;
}

interface Prepared {
  template: string;
  meta: string;
  posAvail: string;
  ranks: PreparedRank[];
  more: number;
}

const preparedCache = new WeakMap<Entry, Prepared>();

/** Static rank-cell text. Class / clvl highlighting is applied later, per render. */
function prepare(e: Entry): Prepared {
  let p = preparedCache.get(e);
  if (p) return p;
  const ph = (e.desc.match(/%i/g) || []).length;
  const first = e.ranks[0];
  const last = e.ranks[e.ranks.length - 1];
  const n = Math.min(RANK_COLS, e.ranks.length);
  const ranks: PreparedRank[] = [];
  for (let i = 0; i < n; i++) {
    const r = e.ranks[i];
    const vals = ph ? r.values.slice(0, ph).map(String) : null;
    ranks.push({
      vals: vals && vals.length ? vals : null,
      clvl: r.clvl,
      mask: r.mask,
    });
  }
  const posAvail = e.avail
    .split('; ')
    .filter(part => part && !part.startsWith('not '))
    .join('; ');
  p = {
    template: templateText(e),
    meta: `${e.ranks.length} rank${e.ranks.length > 1 ? 's' : ''} · clvl ${first.clvl}–${last.clvl}`,
    posAvail,
    ranks,
    more: e.ranks.length - RANK_COLS,
  };
  preparedCache.set(e, p);
  return p;
}

function groupOf(e: Entry): string {
  return e.kind === 'synergy' ? 'SYNERGY' : e.cat;
}

interface SepItem {
  kind: 'sep';
  key: string;
  group: string;
  count: number;
}
interface EntryItem {
  kind: 'entry';
  key: string;
  entry: Entry;
}
type ListItem = SepItem | EntryItem;

function buildRows(items: Entry[], sort: SortMode): ListItem[] {
  if (sort !== 'panel') return items.map(e => ({ kind: 'entry', key: e.id, entry: e }));
  const counts = new Map<string, number>();
  for (const e of items) {
    const g = groupOf(e);
    counts.set(g, (counts.get(g) ?? 0) + 1);
  }
  const out: ListItem[] = [];
  let prev = '';
  for (const e of items) {
    const g = groupOf(e);
    if (g !== prev) {
      out.push({ kind: 'sep', key: 'sep:' + g, group: g, count: counts.get(g) ?? 0 });
      prev = g;
    }
    out.push({ kind: 'entry', key: e.id, entry: e });
  }
  return out;
}

const TIP_SHOW_MS = 160;
const TIP_SWAP_MS = 30;
const TIP_ID = 'matrix-tip';

function tipAnchor(node: EventTarget | null): HTMLElement | null {
  const el = node instanceof Element ? node : node instanceof Text ? node.parentElement : null;
  return el?.closest<HTMLElement>('[data-tip]') ?? null;
}

function entryOf(el: HTMLElement): Entry | null {
  const id = el.closest('tr')?.dataset.k;
  return id ? (BY_ID.get(id) ?? null) : null;
}

/** Structured tip for the cell under the cursor. Null means the cell stays quiet. */
function buildTip(el: HTMLElement, cf: ClassFilter, clvl: number | null): ReactNode | null {
  const kind = el.dataset.tip;
  if (kind === 'cls-name') {
    const name = CLASSES[Number(el.dataset.ci)];
    if (!name) return null;
    return (
      <div className="term-tip-h">
        <span className="term-tip-k">Class</span>
        <b>{name}</b>
      </div>
    );
  }
  if (kind === 'more-help') {
    return (
      <>
        <div className="term-tip-h">
          <span className="term-tip-k">Column</span>
          <b>More</b>
        </div>
        <p>Ranks after R10 are hidden. Click a row for the full table.</p>
      </>
    );
  }

  const e = entryOf(el);
  if (!e) return null;

  if (kind === 'rank') {
    const index = Number(el.dataset.ri);
    const rank = e.ranks[index];
    if (!rank || !Number.isInteger(index)) return null;
    const closed = cf.bit != null && (rank.mask & cf.bit) === 0;
    const above = clvl != null && rank.clvl > clvl;
    const req = reqPlain(rank);
    return (
      <>
        <div className="term-tip-h">
          <span className="term-tip-k">Rank</span>
          <b>R{index + 1}</b>
          <span className="tt-tag">clvl {rank.clvl}</span>
          {closed && <span className="tt-tag">not open to {cf.label}</span>}
          {above && <span className="tt-tag">above your clvl</span>}
        </div>
        <p>{effectText(e, rank)}</p>
        {req && (
          <p>
            <span className="tt-l">Requires</span>
            {req}
          </p>
        )}
      </>
    );
  }

  if (kind === 'cls') {
    const ci = Number(el.dataset.ci);
    const name = CLASSES[ci];
    const cov = classCoverage(e);
    const n = cov.count[ci] ?? 0;
    if (!name || !n) return null;
    const range = n === cov.total ? `All ${cov.total} ranks` : `Ranks ${cov.first[ci] + 1}–${cov.last[ci] + 1} of ${cov.total}`;
    let latest: string | null = null;
    if (clvl != null) {
      let best = -1;
      for (let i = 0; i < e.ranks.length; i++) {
        const rank = e.ranks[i];
        if (rank.clvl <= clvl && (rank.mask & (1 << ci)) !== 0) best = i;
      }
      latest = best >= 0 ? `Latest at clvl ${clvl}: R${best + 1}` : `No rank at clvl ${clvl}`;
    }
    return (
      <>
        <div className="term-tip-h">
          <span className="term-tip-k">Class</span>
          <b>{name}</b>
        </div>
        <p>{range}</p>
        {latest && <p>{latest}</p>}
      </>
    );
  }

  if (kind === 'more') {
    const hidden = e.ranks.length - RANK_COLS;
    if (hidden <= 0) return null;
    const from = RANK_COLS + 1;
    const to = e.ranks.length;
    const br = bestRank(e, clvl, cf);
    const unlocked = br >= RANK_COLS ? e.ranks[br] : undefined;
    return (
      <>
        <div className="term-tip-h">
          <span className="term-tip-k">Hidden ranks</span>
          <b>+{hidden}</b>
        </div>
        <p>
          {from === to ? `R${from}` : `R${from}–R${to}`}. Click the row for the full table.
        </p>
        {unlocked && (
          <p>
            Latest unlocked: R{br + 1} at clvl {unlocked.clvl}.
          </p>
        )}
      </>
    );
  }

  return null;
}

interface TipState {
  el: HTMLElement;
  node: ReactNode;
}

/**
 * One tooltip for the whole matrix. Cells opt in with data-tip, and the text is
 * built only for the cell under the cursor. A per-cell InfoTip would mount a
 * component inside every td.
 */
function useMatrixTip(cf: ClassFilter, clvl: number | null) {
  const [tip, setTip] = useState<TipState | null>(null);
  const cfRef = useRef(cf);
  const clvlRef = useRef(clvl);
  const anchorRef = useRef<HTMLElement | null>(null);
  const shownRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  cfRef.current = cf;
  clvlRef.current = clvl;

  const hide = useCallback(() => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const wasShown = shownRef.current;
    anchorRef.current = null;
    shownRef.current = false;
    if (wasShown) setTip(null);
  }, []);

  useEffect(() => {
    const onScroll = () => {
      if (anchorRef.current) hide();
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && anchorRef.current) hide();
    };
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onScroll);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('keydown', onKey);
      if (timerRef.current != null) window.clearTimeout(timerRef.current);
    };
  }, [hide]);

  useEffect(() => {
    const el = anchorRef.current;
    if (!el || !shownRef.current) return;
    if (!el.isConnected) {
      hide();
      return;
    }
    const node = buildTip(el, cf, clvl);
    if (!node) {
      hide();
      return;
    }
    setTip({ el, node });
  }, [cf, clvl, hide]);

  const onMouseOver = useCallback((ev: MouseEvent) => {
    const el = tipAnchor(ev.target);
    if (!el || el === anchorRef.current) return;
    if (timerRef.current != null) window.clearTimeout(timerRef.current);
    anchorRef.current = el;
    const delay = shownRef.current ? TIP_SWAP_MS : TIP_SHOW_MS;
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      if (anchorRef.current !== el || !el.isConnected) return;
      const node = buildTip(el, cfRef.current, clvlRef.current);
      if (!node) {
        shownRef.current = false;
        setTip(null);
        return;
      }
      shownRef.current = true;
      setTip({ el, node });
    }, delay);
  }, []);

  const onMouseOut = useCallback(
    (ev: MouseEvent) => {
      if (!anchorRef.current) return;
      const from = tipAnchor(ev.target);
      if (from !== anchorRef.current) return;
      if (tipAnchor(ev.relatedTarget)) return;
      hide();
    },
    [hide],
  );

  return { tip, onMouseOver, onMouseOut };
}

const TIP_GAP = 8;
const TIP_MARGIN = 8;

function placeTip(anchor: DOMRect, width: number, height: number): { left: number; top: number } {
  const roomAbove = anchor.top - TIP_GAP - TIP_MARGIN;
  const roomBelow = window.innerHeight - anchor.bottom - TIP_GAP - TIP_MARGIN;
  let below = anchor.top < 220;
  if (!below && height > roomAbove && roomBelow > roomAbove) below = true;
  if (below && height > roomBelow && roomAbove > roomBelow) below = false;
  let left = anchor.left + anchor.width / 2 - width / 2;
  const maxLeft = Math.max(TIP_MARGIN, window.innerWidth - TIP_MARGIN - width);
  left = Math.min(maxLeft, Math.max(TIP_MARGIN, left));
  const top = below ? anchor.bottom + TIP_GAP : anchor.top - TIP_GAP - height;
  return { left, top };
}

function MatrixTip({ tip }: { tip: TipState }) {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const tipEl = ref.current;
    const anchor = tip.el;
    if (!tipEl || !anchor.isConnected) return;
    const anchorBox = anchor.getBoundingClientRect();
    if (anchorBox.width === 0 && anchorBox.height === 0) return;
    const next = placeTip(anchorBox, tipEl.offsetWidth, tipEl.offsetHeight);
    setBox(prev => (prev && prev.left === next.left && prev.top === next.top ? prev : next));
  }, [tip]);

  useEffect(() => {
    const el = tip.el;
    el.setAttribute('aria-describedby', TIP_ID);
    return () => el.removeAttribute('aria-describedby');
  }, [tip.el]);

  if (!tip.el.isConnected) return null;
  return createPortal(
    <div
      ref={ref}
      id={TIP_ID}
      className="term-tip info-tip matrix-tip"
      role="tooltip"
      style={{
        left: box?.left ?? -9999,
        top: box?.top ?? 0,
        visibility: box ? 'visible' : 'hidden',
      }}
    >
      {tip.node}
    </div>,
    document.body,
  );
}

const MatrixHead = memo(function MatrixHead({ cf }: { cf: ClassFilter }) {
  const selected = cf.id !== 'all';
  const hlCol = (ci: number) => selected && (cf.mask & (1 << ci)) !== 0;
  return (
    <thead>
      <tr className="h1">
        <th className="col-name" rowSpan={2}>
          Perk / Synergy
        </th>
        <th className="col-desc" rowSpan={2}>
          Description
        </th>
        <th className="grp grp-ranks" colSpan={RANK_COLS}>
          Ranks
        </th>
        <th className="grp grp-more" rowSpan={2} data-tip="more-help">
          More
        </th>
        {GROUPS.map(g => (
          <th key={g.label} colSpan={g.members.length} className={'grp' + (selected && (cf.mask & g.bits) !== 0 ? ' hl' : '')}>
            {g.label.replace(/^Any /, '')}
          </th>
        ))}
      </tr>
      <tr className="h2">
        {Array.from({ length: RANK_COLS }, (_, i) => (
          <th key={i} className={'col-rk' + (i === 0 ? ' grp-start' : '')}>
            R{i + 1}
          </th>
        ))}
        {CLASSES.map((c, ci) => (
          <th
            key={ci}
            className={'col-cls' + (GROUP_START.has(ci) ? ' grp-start' : '') + (hlCol(ci) ? ' hl' : '')}
            data-tip="cls-name"
            data-ci={ci}
          >
            <span className="rot">{CLASS_WRAP[c] ?? c}</span>
          </th>
        ))}
      </tr>
    </thead>
  );
});

function Pad({ height }: { height: number }) {
  return (
    <tr className="vpad" aria-hidden="true">
      <td colSpan={COL_COUNT}>
        <div style={{ height }} />
      </td>
    </tr>
  );
}

interface RowProps {
  entry: Entry;
  index: number;
  cf: ClassFilter;
  clvl: number | null;
  ctxQuery: string;
  onOpen: (to: string, ev: MouseEvent) => void;
}

const PerkRow = memo(function PerkRow({ entry: e, index, cf, clvl, ctxQuery, onOpen }: RowProps) {
  const prep = prepare(e);
  const cov = classCoverage(e);
  const br = bestRank(e, clvl, cf);
  const to = `/${e.kind}/${encodeURIComponent(e.id)}${ctxQuery}`;
  const selected = cf.id !== 'all';
  const hl = (ci: number) => selected && (cf.mask & (1 << ci)) !== 0;
  const more = prep.more;
  return (
    <tr
      className="mrow"
      data-k={e.id}
      data-i={index}
      onClick={ev => onOpen(to, ev)}
    >
      <td className="col-name">
        <div className="nm-line">
          <Link className="nm" to={to}>
            {e.name}
          </Link>
          <span className={'chip cat-' + e.cat}>{CAT_LABEL[e.cat] ?? e.cat}</span>
        </div>
        <div className="nm-meta">{prep.meta}</div>
        {prep.posAvail && (
          <div className="nm-pills">
            <Pills avail={prep.posAvail} />
          </div>
        )}
      </td>
      <td className="col-desc">
        <span>{prep.template}</span>
      </td>
      {Array.from({ length: RANK_COLS }, (_, i) => {
        const r = prep.ranks[i];
        if (!r) return <td key={i} className="rk void" />;
        const allowed = cf.bit == null || (r.mask & cf.bit) !== 0;
        const cls = [
          'rk',
          i === br ? 'now' : '',
          cf.bit != null && !allowed ? 'no-class' : '',
          clvl != null && r.clvl > clvl ? 'above' : '',
        ]
          .filter(Boolean)
          .join(' ');
        return (
          <td key={i} className={cls} data-tip="rank" data-ri={i}>
            {r.vals ? (
              r.vals.map((v, j) => (
                <span className="v" key={j}>
                  {v}
                </span>
              ))
            ) : (
              <span className="mk-yes">✓</span>
            )}
          </td>
        );
      })}
      <td className={'rk more' + (br >= RANK_COLS ? ' now' : '')} {...(more > 0 ? { 'data-tip': 'more' } : {})}>
        {more > 0 ? '+' + more : ''}
      </td>
      {CLASSES.map((_, ci) => {
        const n = cov.count[ci] ?? 0;
        return (
          <td
            key={ci}
            className={'cc' + (GROUP_START.has(ci) ? ' grp-start' : '') + (hl(ci) ? ' hl' : '')}
            {...(n > 0 ? { 'data-tip': 'cls', 'data-ci': ci } : {})}
          >
            {n > 0 && <span className={'mk ' + (n === cov.total ? 'full' : 'part')}>✓</span>}
          </td>
        );
      })}
    </tr>
  );
});

export default function PerkTable({ items, cf, clvl, ctxQuery, sort }: Props) {
  const navigate = useNavigate();
  const { key } = useLocation();
  const navType = useNavigationType();
  const savedScrollY = useRef<number | null>(null);
  if (savedScrollY.current == null) savedScrollY.current = restoredWindowScroll(key, navType).y;

  const fullWidth = useFullWidth();
  const { headRef, bodyRef, onBodyScroll } = useScrollSync();
  const bodyTableRef = useRef<HTMLTableElement>(null);
  const tbodyRef = useRef<HTMLTableSectionElement>(null);
  const { autoWide, style: wideStyle } = useAutoFullWidth(!fullWidth, bodyTableRef, items);

  const rows = useMemo(() => buildRows(items, sort), [items, sort]);
  const keyAt = useCallback((i: number) => rows[i]?.key ?? String(i), [rows]);
  const estimateAt = useCallback((i: number) => (rows[i]?.kind === 'sep' ? SEP_ESTIMATE : ROW_ESTIMATE), [rows]);
  const { start, end, padTop, padBottom } = useVirtualList({
    revision: rows,
    layoutKey: fullWidth,
    count: rows.length,
    keyAt,
    estimateAt,
    anchorRef: tbodyRef,
    initialScrollY: savedScrollY.current,
    initialAnchor: ANCHOR_GUESS,
  });

  const onOpen = useCallback(
    (to: string, ev: MouseEvent) => {
      if ((ev.target as HTMLElement).closest('a')) return;
      navigate(to);
    },
    [navigate],
  );

  const rendered = [];
  for (let i = start; i < end; i++) {
    const row = rows[i];
    if (!row) break;
    if (row.kind === 'sep') {
      rendered.push(
        <tr key={row.key} className="sep" data-k={row.key} data-i={i}>
          <td colSpan={COL_COUNT}>
            <span className="sep-label">
              {GROUP_LABEL[row.group] ?? row.group} <em>{row.count}</em>
            </span>
          </td>
        </tr>,
      );
    } else {
      rendered.push(
        <PerkRow
          key={row.key}
          index={i}
          entry={row.entry}
          cf={cf}
          clvl={clvl}
          ctxQuery={ctxQuery}
          onOpen={onOpen}
        />,
      );
    }
  }

  const { tip, onMouseOver, onMouseOut } = useMatrixTip(cf, clvl);
  const selected = cf.id !== 'all';
  const tableClass = 'matrix' + (selected ? ' has-sel' : '');
  const head = <MatrixHead cf={cf} />;
  const tipNode = tip ? <MatrixTip tip={tip} /> : null;
  const body = (
    <tbody ref={tbodyRef}>
      {padTop > 0 && <Pad key="pad-top" height={padTop} />}
      {rendered}
      {padBottom > 0 && <Pad key="pad-bottom" height={padBottom} />}
    </tbody>
  );

  if (fullWidth) {
    return (
      <>
        <div className="matrix-wrap">
          <table className={tableClass} onMouseOver={onMouseOver} onMouseOut={onMouseOut}>
            {head}
            {body}
          </table>
        </div>
        {tipNode}
      </>
    );
  }

  // Centred layout: the table area scrolls horizontally, not the page. The header is a
  // separate sticky, clipped table whose scrollLeft is mirrored from the body wrapper.
  // Vertical scrolling stays on the window, same as the full-width layout.
  return (
    <>
      <div className={'matrix-shell' + (autoWide ? ' auto-wide' : '')} style={wideStyle}>
        <div className="matrix-head" ref={headRef}>
          <table className={tableClass} onMouseOver={onMouseOver} onMouseOut={onMouseOut}>
            {head}
          </table>
        </div>
        <div className="matrix-wrap matrix-scroll" ref={bodyRef} onScroll={onBodyScroll}>
          <table className={tableClass} ref={bodyTableRef} onMouseOver={onMouseOver} onMouseOut={onMouseOut}>
            {body}
          </table>
        </div>
      </div>
      {tipNode}
    </>
  );
}
