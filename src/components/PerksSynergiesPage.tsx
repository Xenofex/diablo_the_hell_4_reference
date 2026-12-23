import { useCallback, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Entry } from '../types';
import { bestRank, classFilter, PERKS, SYNERGIES, TOTAL } from '../lib/data';
import { buildContextQuery, readListFilters, writeListFilters, type ListFilters } from '../lib/filters';
import { haystack } from '../lib/format';
import { DEFAULT_DESCRIPTION, pageTitle, setPageMeta } from '../lib/pageMeta';
import FilterBar from './FilterBar';
import PerkTable from './PerkTable';

export default function PerksSynergiesPage() {
  const [sp, setSp] = useSearchParams();
  const filters = useMemo(() => readListFilters(sp), [sp]);
  const update = useCallback(
    (patch: Partial<ListFilters>) => setSp(writeListFilters(filters, patch), { replace: true }),
    [filters, setSp],
  );

  useEffect(() => {
    setPageMeta(pageTitle('Perks & Synergies'), DEFAULT_DESCRIPTION);
  }, []);

  // Keyboard: "/" focuses search, Escape clears it (when the search box is focused)
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const el = ev.target as HTMLElement | null;
      const tag = (el?.tagName || '').toLowerCase();
      const typing = tag === 'input' || tag === 'select' || tag === 'textarea';
      if (ev.key === '/' && !typing) {
        const q = document.getElementById('q') as HTMLInputElement | null;
        if (q) {
          ev.preventDefault();
          q.focus();
          q.select();
        }
      } else if (ev.key === 'Escape' && el && el.id === 'q') {
        el.blur();
        update({ q: '' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [update]);

  const cf = useMemo(() => classFilter(filters.cls), [filters.cls]);
  const ctxQuery = useMemo(() => buildContextQuery(filters.cls, filters.clvl), [filters.cls, filters.clvl]);

  const items = useMemo<Entry[]>(() => {
    const tokens = filters.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let list: Entry[] = [];
    if (filters.type !== 'synergy') list.push(...PERKS);
    if (filters.type !== 'perk') list.push(...SYNERGIES);
    list = list.filter(e => {
      if (filters.cat !== 'all') {
        if (filters.cat === 'SYNERGY') {
          if (e.kind !== 'synergy') return false;
        } else if (e.kind !== 'perk' || e.cat !== filters.cat) return false;
      }
      if (!e.ranks.some(r => (r.mask & cf.mask) !== 0)) return false;
      if (filters.only && filters.clvl != null && bestRank(e, filters.clvl, cf) < 0) return false;
      if (tokens.length) {
        const h = haystack(e);
        for (const t of tokens) if (!h.includes(t)) return false;
      }
      return true;
    });
    if (filters.sort === 'name') list.sort((a, b) => a.name.localeCompare(b.name));
    else if (filters.sort === 'clvl') list.sort((a, b) => a.ranks[0].clvl - b.ranks[0].clvl || a.name.localeCompare(b.name));
    return list;
  }, [filters, cf]);

  const total = filters.type === 'perk' ? PERKS.length : filters.type === 'synergy' ? SYNERGIES.length : TOTAL;

  return (
    <>
      <FilterBar filters={filters} onChange={update} />
      <main className="wrap">
        <div className="list-meta">
          <div>
            Showing <b>{items.length}</b> of {total} entries
            {cf.id !== 'all' ? ' · ' + cf.label : ''}
            {filters.clvl != null ? ' · at clvl ' + filters.clvl : ''}
          </div>
          <div className="hint">
            Click a row for the full table · R1–R10 = value of each rank (hover for clvl, effect &amp; requirements) · More = hidden ranks ·
            ✓ = class can take it (dim ✓ = only some ranks)
          </div>
        </div>
        {items.length === 0 ? (
          <div className="empty">
            <b>Nothing matches these filters</b>
            Try clearing the search, class, category or “Only available”.
          </div>
        ) : (
          <PerkTable items={items} cf={cf} clvl={filters.clvl} ctxQuery={ctxQuery} sort={filters.sort} />
        )}
      </main>
    </>
  );
}
