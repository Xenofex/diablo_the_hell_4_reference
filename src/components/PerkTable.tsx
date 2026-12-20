import { Fragment, useLayoutEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { ClassFilter, Entry } from '../types';
import { bestRank, CAT_LABEL, CLASSES, classCoverage, GROUPS, type ClassCoverage } from '../lib/data';
import { effectText, reqPlain, templateText } from '../lib/format';
import type { SortMode } from '../lib/filters';
import Pills from './Pills';

/** Matrix container scroll positions, remembered per history entry (location.key) */
const scrollPositions = new Map<string, { top: number; left: number }>();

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

export default function PerkTable({ items, cf, clvl, ctxQuery, sort }: Props) {
  const location = useLocation();
  const navigate = useNavigate();
  const wrapRef = useRef<HTMLDivElement>(null);

  // Restore table scroll (top + horizontal) when returning to this history entry
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const pos = scrollPositions.get(location.key);
    el.scrollTop = pos?.top ?? 0;
    el.scrollLeft = pos?.left ?? 0;
  }, [location.key]);

  const selected = cf.id !== 'all';
  const hlCol = (ci: number) => selected && (cf.mask & (1 << ci)) !== 0;
  const groupStart = new Set(GROUPS.map(g => g.members[0]));

  // category separator rows when sorting in panel order
  const sepCounts = new Map<string, number>();
  const groupOf = (e: Entry) => (e.kind === 'synergy' ? 'SYNERGY' : e.cat);
  if (sort === 'panel') for (const e of items) sepCounts.set(groupOf(e), (sepCounts.get(groupOf(e)) ?? 0) + 1);

  let prevGroup = '';

  return (
    <div className="matrix-wrap" ref={wrapRef} onScroll={ev => {
      const el = ev.currentTarget;
      scrollPositions.set(location.key, { top: el.scrollTop, left: el.scrollLeft });
    }}>
      <table className={'matrix' + (selected ? ' has-sel' : '')}>
        <thead>
          <tr className="h1">
            <th className="col-name" rowSpan={2}>
              Perk / Synergy
            </th>
            {GROUPS.map(g => (
              <th key={g.label} colSpan={g.members.length} className={'grp' + (selected && (cf.mask & g.bits) !== 0 ? ' hl' : '')}>
                {g.label.replace(/^Any /, '')}
              </th>
            ))}
          </tr>
          <tr className="h2">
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
        <tbody>
          {items.map(e => {
            const cov = classCoverage(e);
            const first = e.ranks[0];
            const last = e.ranks[e.ranks.length - 1];
            const group = groupOf(e);
            const sep = sort === 'panel' && group !== prevGroup;
            prevGroup = group;
            const br = cf.bit != null ? bestRank(e, clvl, cf) : -1;
            const to = `/${e.kind}/${encodeURIComponent(e.id)}${ctxQuery}`;
            return (
              <Fragment key={e.id}>
                {sep && (
                  <tr className="sep">
                    <td colSpan={1 + CLASSES.length}>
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
                      {cf.bit != null &&
                        clvl != null &&
                        (br >= 0 ? (
                          <span
                            className="now-badge"
                            title={`clvl ${clvl}: ${effectText(e, e.ranks[br])}${reqPlain(e.ranks[br]) ? ' — ' + reqPlain(e.ranks[br]) : ''}`}
                          >
                            R{br + 1} @ {clvl}
                          </span>
                        ) : (
                          <span className="now-badge none" title="No rank open to this class at this level">
                            none
                          </span>
                        ))}
                    </div>
                    <div className="nm-meta">
                      {e.ranks.length} rank{e.ranks.length > 1 ? 's' : ''} · clvl {first.clvl}–{last.clvl}
                    </div>
                    {e.avail && (
                      <div className="nm-pills">
                        <Pills avail={e.avail} />
                      </div>
                    )}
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
      </table>
    </div>
  );
}
