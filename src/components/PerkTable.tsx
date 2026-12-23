import { Fragment, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { ClassFilter, Entry, Rank } from '../types';
import { bestRank, CAT_LABEL, CLASSES, classCoverage, GROUPS, type ClassCoverage } from '../lib/data';
import { effectText, reqPlain, templateText } from '../lib/format';
import type { SortMode } from '../lib/filters';
import { useFullWidth } from '../lib/useFullWidth';
import { useScrollSync } from '../lib/useScrollSync';
import { useAutoFullWidth } from '../lib/useAutoFullWidth';
import Pills from './Pills';

/** Number of rank columns shown on the front page; the rest are behind the "More" column */
export const RANK_COLS = 10;

const GROUP_LABEL: Record<string, string> = {
  DEFENSIVE: 'Defensive perks',
  OFFENSIVE: 'Offensive perks',
  UTILITY: 'Utility perks',
  OTHER: 'Other perks',
  SYNERGY: 'Synergies',
};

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

const placeholderCount = (e: Entry) => (e.desc.match(/%i/g) || []).length;

/** Values shown in a rank cell: the substituted numbers, or null for "✓" (no numeric value in the description) */
function rankValues(e: Entry, r: Rank): string[] | null {
  const ph = placeholderCount(e);
  if (!ph) return null;
  const vals = r.values.slice(0, ph).map(String);
  return vals.length ? vals : null;
}

export default function PerkTable({ items, cf, clvl, ctxQuery, sort }: Props) {
  const navigate = useNavigate();
  const fullWidth = useFullWidth();
  const { headRef, bodyRef, onBodyScroll } = useScrollSync();
  const bodyTableRef = useRef<HTMLTableElement>(null);
  const { autoWide, style: wideStyle } = useAutoFullWidth(!fullWidth, bodyTableRef, items);

  const selected = cf.id !== 'all';
  const hlCol = (ci: number) => selected && (cf.mask & (1 << ci)) !== 0;
  const groupStart = new Set(GROUPS.map(g => g.members[0]));
  const colCount = 2 + RANK_COLS + 1 + CLASSES.length;

  // category separator rows when sorting in panel order
  const sepCounts = new Map<string, number>();
  const groupOf = (e: Entry) => (e.kind === 'synergy' ? 'SYNERGY' : e.cat);
  if (sort === 'panel') for (const e of items) sepCounts.set(groupOf(e), (sepCounts.get(groupOf(e)) ?? 0) + 1);

  let prevGroup = '';

  const tableClass = 'matrix' + (selected ? ' has-sel' : '');
  const head = (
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
                className={'col-cls' + (groupStart.has(ci) ? ' grp-start' : '') + (hlCol(ci) ? ' hl' : '')}
                title={c}
              >
                <span className="rot">{c}</span>
              </th>
            ))}
          </tr>
        </thead>
  );
  const body = (
        <tbody>
          {items.map(e => {
            const cov = classCoverage(e);
            const first = e.ranks[0];
            const last = e.ranks[e.ranks.length - 1];
            const group = groupOf(e);
            const sep = sort === 'panel' && group !== prevGroup;
            prevGroup = group;
            const br = bestRank(e, clvl, cf);
            const to = `/${e.kind}/${encodeURIComponent(e.id)}${ctxQuery}`;
            const more = e.ranks.length - RANK_COLS;
            // Name column only shows positive requirements (traits / game changers / modes you need);
            // negative "not …" restrictions are kept on the detail page to keep this column compact.
            const posAvail = e.avail
              .split('; ')
              .filter(p => p && !/^not /.test(p))
              .join('; ');
            return (
              <Fragment key={e.id}>
                {sep && (
                  <tr className="sep">
                    <td colSpan={colCount}>
                      <span className="sep-label">
                        {GROUP_LABEL[group] ?? group} <em>{sepCounts.get(group)}</em>
                      </span>
                    </td>
                  </tr>
                )}
                <tr
                  className="mrow"
                  onClick={ev => {
                    if ((ev.target as HTMLElement).closest('a')) return;
                    navigate(to);
                  }}
                >
                  <td className="col-name">
                    <div className="nm-line">
                      <Link className="nm" to={to} title={templateText(e)}>
                        {e.name}
                      </Link>
                      <span className={'chip cat-' + e.cat}>{CAT_LABEL[e.cat] ?? e.cat}</span>
                    </div>
                    <div className="nm-meta">
                      {e.ranks.length} rank{e.ranks.length > 1 ? 's' : ''} · clvl {first.clvl}–{last.clvl}
                    </div>
                    {posAvail && (
                      <div className="nm-pills">
                        <Pills avail={posAvail} />
                      </div>
                    )}
                  </td>
                  <td className="col-desc">
                    <span title={templateText(e)}>{templateText(e)}</span>
                  </td>
                  {Array.from({ length: RANK_COLS }, (_, i) => {
                    const r = e.ranks[i];
                    if (!r) return <td key={i} className="rk void" />;
                    const allowed = cf.bit == null || (r.mask & cf.bit) !== 0;
                    const isNow = i === br;
                    const cls = [
                      'rk',
                      isNow ? 'now' : '',
                      cf.bit != null && !allowed ? 'no-class' : '',
                      clvl != null && r.clvl > clvl ? 'above' : '',
                    ]
                      .filter(Boolean)
                      .join(' ');
                    const vals = rankValues(e, r);
                    const req = reqPlain(r);
                    const title =
                      `R${i + 1} · clvl ${r.clvl} — ${effectText(e, r)}` +
                      (req ? ` · requires ${req}` : '') +
                      (cf.bit != null && !allowed ? ` · not open to ${cf.label}` : '');
                    return (
                      <td key={i} className={cls} title={title}>
                        {vals ? (
                          vals.map((v, j) => (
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
                  {CLASSES.map((_, ci) => {
                    const n = cov.count[ci];
                    return (
                      <td
                        key={ci}
                        className={'cc' + (groupStart.has(ci) ? ' grp-start' : '') + (hlCol(ci) ? ' hl' : '')}
                        title={n ? cellTitle(e, ci, clvl, cov) : undefined}
                      >
                        {n > 0 && <span className={'mk ' + (n === cov.total ? 'full' : 'part')}>✓</span>}
                      </td>
                    );
                  })}
                </tr>
              </Fragment>
            );
          })}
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
