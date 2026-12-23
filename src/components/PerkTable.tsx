import { memo, useCallback, useMemo, useRef, type MouseEvent } from 'react';
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import type { ClassFilter, Entry } from '../types';
import { bestRank, CAT_LABEL, CLASSES, classCoverage, GROUPS, type ClassCoverage } from '../lib/data';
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

interface Props {
  items: Entry[];
  cf: ClassFilter;
  clvl: number | null;
  /** class/clvl context query to carry into the detail page URL */
  ctxQuery: string;
  sort: SortMode;
}

function cellTitle(e: Entry, ci: number, clvl: number | null, cov: ClassCoverage): string {
  const c = cov.count[ci];
  const name = CLASSES[ci];
  if (!c) return `${name} — not available`;
  const range = c === cov.total ? `all ${cov.total} ranks` : `ranks ${cov.first[ci] + 1}–${cov.last[ci] + 1} of ${cov.total}`;
  let t = `${name} — ${range}`;
  if (clvl != null) {
    let best = -1;
    for (let i = 0; i < e.ranks.length; i++) {
      if (e.ranks[i].clvl <= clvl && (e.ranks[i].mask & (1 << ci)) !== 0) best = i;
    }
    t += best >= 0 ? ` · latest at clvl ${clvl}: R${best + 1}` : ` · no rank at clvl ${clvl}`;
  }
  return t;
}

interface PreparedRank {
  vals: string[] | null;
  clvl: number;
  mask: number;
  /** "R1 · clvl 2 — effect" plus an optional " · requires …" */
  title: string;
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
    const req = reqPlain(r);
    ranks.push({
      vals: vals && vals.length ? vals : null,
      clvl: r.clvl,
      mask: r.mask,
      title: `R${i + 1} · clvl ${r.clvl} — ${effectText(e, r)}` + (req ? ` · requires ${req}` : ''),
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

const classTitleCache = new WeakMap<Entry, Map<number | null, string[]>>();

function classTitles(e: Entry, clvl: number | null, cov: ClassCoverage): string[] {
  let byClvl = classTitleCache.get(e);
  if (!byClvl) classTitleCache.set(e, (byClvl = new Map()));
  let titles = byClvl.get(clvl);
  if (!titles) {
    titles = [];
    for (let ci = 0; ci < CLASSES.length; ci++) titles.push(cov.count[ci] ? cellTitle(e, ci, clvl, cov) : '');
    byClvl.set(clvl, titles);
  }
  return titles;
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
        <th className="grp grp-more" rowSpan={2} title="Ranks after R10 are hidden — click a row for the full table">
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
            title={c}
          >
            <span className="rot">{c}</span>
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
  const titles = classTitles(e, clvl, cov);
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
          <Link className="nm" to={to} title={prep.template}>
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
        <span title={prep.template}>{prep.template}</span>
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
        const title = r.title + (cf.bit != null && !allowed ? ` · not open to ${cf.label}` : '');
        return (
          <td key={i} className={cls} title={title}>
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
      <td
        className={'rk more' + (br >= RANK_COLS ? ' now' : '')}
        title={
          more > 0
            ? `${more} more rank${more > 1 ? 's' : ''} (R${RANK_COLS + 1}–R${e.ranks.length}) — click to open the full rank table` +
              (br >= RANK_COLS ? ` · latest unlocked: R${br + 1} (clvl ${e.ranks[br].clvl})` : '')
            : undefined
        }
      >
        {more > 0 ? '+' + more : ''}
      </td>
      {titles.map((title, ci) => {
        const n = cov.count[ci];
        return (
          <td
            key={ci}
            className={'cc' + (GROUP_START.has(ci) ? ' grp-start' : '') + (hl(ci) ? ' hl' : '')}
            title={title || undefined}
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

  const selected = cf.id !== 'all';
  const tableClass = 'matrix' + (selected ? ' has-sel' : '');
  const head = <MatrixHead cf={cf} />;
  const body = (
    <tbody ref={tbodyRef}>
      {padTop > 0 && <Pad key="pad-top" height={padTop} />}
      {rendered}
      {padBottom > 0 && <Pad key="pad-bottom" height={padBottom} />}
    </tbody>
  );

  if (fullWidth) {
    return (
      <div className="matrix-wrap">
        <table className={tableClass}>
          {head}
          {body}
        </table>
      </div>
    );
  }

  // Centred layout: the table area scrolls horizontally, not the page. The header is a
  // separate sticky, clipped table whose scrollLeft is mirrored from the body wrapper.
  // Vertical scrolling stays on the window, same as the full-width layout.
  return (
    <div className={'matrix-shell' + (autoWide ? ' auto-wide' : '')} style={wideStyle}>
      <div className="matrix-head" ref={headRef}>
        <table className={tableClass}>{head}</table>
      </div>
      <div className="matrix-wrap matrix-scroll" ref={bodyRef} onScroll={onBodyScroll}>
        <table className={tableClass} ref={bodyTableRef}>
          {body}
        </table>
      </div>
    </div>
  );
}
