import { useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { fmtMask } from '../lib/format';
import { TRAIT_USE } from '../lib/data';
import { TRAITS } from '../lib/traits';
import { setPageMeta } from '../lib/pageMeta';
import { useDebouncedInput } from '../lib/useDebouncedInput';

export default function TraitsPage() {
  const [sp, setSp] = useSearchParams();
  const q = sp.get('q') ?? '';

  useEffect(() => {
    setPageMeta(
      'Traits — The Hell 4 Perk Database',
      'Traits in The Hell 4: what each one changes, and which perks require or reject it.',
    );
  }, []);

  function setQ(value: string) {
    const next = new URLSearchParams(sp);
    if (value) next.set('q', value);
    else next.delete('q');
    setSp(next, { replace: true });
  }

  const search = useDebouncedInput(q, setQ);

  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return Object.values(TRAITS)
      .filter(t => !ql || (t.name + ' ' + t.benefit + ' ' + t.penalty).toLowerCase().includes(ql))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [q]);

  return (
    <main className="wrap">
      <div className="detail">
        <div className="crumbs">
          <Link to="/">Home</Link> › Traits
        </div>
        <div className="detail-head">
          <h2>Traits</h2>
          <span className="chip cat-OTHER">{Object.keys(TRAITS).length} traits</span>
        </div>
        <p className="lead" style={{ fontSize: 14.5 }}>
          Chosen at character creation. Several perks and synergies are gated behind traits in <code>Perks.cpp</code> — ★ marks
          traits referenced by at least one availability rule, with the number of rules that mention it.
        </p>
        <div className="traits-search">
          <input
            id="tq"
            type="search"
            placeholder="Search traits…"
            value={search.value}
            onChange={e => search.onChange(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Escape') {
                e.currentTarget.blur();
                search.clear();
              }
            }}
            autoComplete="off"
          />
        </div>
        <div className="table-wrap">
          <table className="traits">
            <thead>
              <tr>
                <th>Trait</th>
                <th>Benefit</th>
                <th>Penalty</th>
                <th>Classes</th>
                <th style={{ textAlign: 'right' }}>Rules</th>
              </tr>
            </thead>
            <tbody>
              {list.map(t => {
                const n = TRAIT_USE.get(t.id) ?? 0;
                return (
                  <tr key={t.id} className={n ? 'ref' : undefined}>
                    <td>{t.name}</td>
                    <td className="good">{t.benefit || '—'}</td>
                    <td className="bad">{t.penalty || '—'}</td>
                    <td>{t.mask != null ? fmtMask(t.mask) : '—'}</td>
                    <td className="rulecount">{n || ''}</td>
                  </tr>
                );
              })}
              {list.length === 0 && (
                <tr>
                  <td colSpan={5} className="dim">
                    No traits match “{q}”.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
