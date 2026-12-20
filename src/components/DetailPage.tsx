import { Fragment, useCallback, useEffect, useMemo } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import type { EntryKind, ReverseRef } from '../types';
import { bestRank, BY_ID, CAT_LABEL, classFilter, REQUIRED_BY, TRAITS } from '../lib/data';
import { buildContextQuery, readDetailContext } from '../lib/filters';
import { effectText, entryKind, entryName, fmtMask, reqPlain, scopeName, templateText } from '../lib/format';
import Pills from './Pills';
import RanksTable from './RanksTable';

export default function DetailPage({ kind }: { kind: EntryKind }) {
  const { id = '' } = useParams();
  const [sp] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();

  const e = BY_ID.get(id);
  const ctx = useMemo(() => readDetailContext(sp), [sp]);
  const cf = useMemo(() => classFilter(ctx.cls), [ctx.cls]);
  const ctxQuery = useMemo(() => buildContextQuery(ctx.cls, ctx.clvl), [ctx.cls, ctx.clvl]);

  const goBack = useCallback(() => {
    if (location.key !== 'default') navigate(-1);
    else navigate('/');
  }, [location.key, navigate]);

  useEffect(() => {
    document.title = e ? `${e.name} — The Hell 4` : 'Not found — The Hell 4';
  }, [e]);

  // Esc returns to the previous page (when not typing in a field)
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const tag = ((ev.target as HTMLElement | null)?.tagName || '').toLowerCase();
      if (ev.key === 'Escape' && tag !== 'input' && tag !== 'select' && tag !== 'textarea') {
        ev.preventDefault();
        goBack();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goBack]);

  if (!e || e.kind !== kind) {
    return (
      <main className="wrap">
        <div className="detail">
          <button className="back" onClick={goBack}>
            ← Back
          </button>
          <div className="empty" style={{ marginTop: 16 }}>
            <b>Entry not found</b>
            No {kind} with id “{id}”.
          </div>
        </div>
      </main>
    );
  }

  const first = e.ranks[0];
  const last = e.ranks[e.ranks.length - 1];
  const vary = e.ranks.some(r => r.mask !== first.mask);
  const catLabel = e.kind === 'synergy' ? 'Synergy' : CAT_LABEL[e.cat];
  const br = bestRank(e, ctx.clvl, cf);

  // prerequisite summary: perk id -> required levels across all ranks
  const prereqs = new Map<string, Set<number>>();
  for (const r of e.ranks) {
    for (const p of r.perkReqs) {
      let set = prereqs.get(p.id);
      if (!set) prereqs.set(p.id, (set = new Set<number>()));
      set.add(p.level);
    }
  }

  // reverse dependencies grouped by source entry
  const rb = REQUIRED_BY.get(e.id) ?? [];
  const rbGroups = new Map<string, ReverseRef[]>();
  for (const x of rb) {
    const arr = rbGroups.get(x.fromId);
    if (arr) arr.push(x);
    else rbGroups.set(x.fromId, [x]);
  }

  return (
    <main className="wrap">
      <div className="detail">
        <button className="back" onClick={goBack}>
          ← Back
        </button>
        <div className="crumbs">
          <Link to="/">Browse</Link> › {e.kind === 'synergy' ? 'Synergies' : <>Perks › {catLabel}</>} › {e.name}
        </div>
        <div className="detail-head">
          <h2>{e.name}</h2>
          <span className={'chip kind-' + e.kind}>{e.kind}</span>
          {e.kind !== 'synergy' && <span className={'chip cat-' + e.cat}>{catLabel}</span>}
          <code className="pid">{e.id}</code>
        </div>
        <p className="lead">{templateText(e)}</p>

        {ctx.clvl != null &&
          (br >= 0 ? (
            <div className="now-box">
              <div className="t">
                At clvl {ctx.clvl}
                {cf.bit != null ? ` as ${cf.label}` : ''} · latest rank unlocked by level = R{br + 1}
              </div>
              <div className="v">{effectText(e, e.ranks[br])}</div>
              {reqPlain(e.ranks[br]) ? (
                <div className="r">
                  Requirements of this rank: {reqPlain(e.ranks[br])}{' '}
                  <span className="dim">(level only is checked here — verify these yourself)</span>
                </div>
              ) : (
                <div className="r">No stat or prerequisite requirements.</div>
              )}
            </div>
          ) : cf.bit != null ? (
            <div className="now-box none">
              <div className="t">
                At clvl {ctx.clvl} as {cf.label}
              </div>
              <div className="v">No rank is open to this class at this level.</div>
            </div>
          ) : null)}

        <div className="info-grid">
          <div className="info-card">
            <h4>Classes</h4>
            <div className="big">{vary ? 'Varies by rank — see table' : fmtMask(first.mask)}</div>
          </div>

          <div className="info-card">
            <h4>Ranks</h4>
            <div className="big">
              {e.ranks.length} rank{e.ranks.length > 1 ? 's' : ''} · clvl {first.clvl} → {last.clvl}
            </div>
          </div>

          <div className="info-card">
            <h4>Availability (traits / game changers / modes)</h4>
            {e.avail ? <Pills avail={e.avail} /> : <div className="big dim">No trait, game-changer or game-mode restriction.</div>}
            {e.traits.map(tid => {
              const t = TRAITS[tid];
              if (!t) return null;
              return (
                <div className="trait-line" key={tid}>
                  <b>{t.name}</b> — {t.benefit || '—'}{' '}
                  <span className="dim">
                    (penalty: {t.penalty || '—'}
                    {t.mask != null ? '; ' + fmtMask(t.mask) : ''})
                  </span>
                </div>
              );
            })}
            {e.note && <div className="note-line">{e.note}</div>}
          </div>

          {prereqs.size > 0 && (
            <div className="info-card">
              <h4>Prerequisites — click to jump</h4>
              <div className="req-chips">
                {[...prereqs].map(([pid, set]) => (
                  <Link key={pid} className="chip-link" to={`/${entryKind(pid)}/${encodeURIComponent(pid)}${ctxQuery}`}>
                    {entryName(pid)} <span className="lvl">{[...set].sort((a, b) => a - b).join(' / ')}</span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>

        <h3 className="section-title">Ranks</h3>
        <RanksTable e={e} cf={cf} clvl={ctx.clvl} br={br} ctxQuery={ctxQuery} />

        <h3 className="section-title">Required by</h3>
        {rbGroups.size === 0 ? (
          <div className="muted" style={{ fontSize: 13.5 }}>
            No perk or synergy lists {e.name} as a prerequisite.
          </div>
        ) : (
          <div className="rev-list">
            {[...rbGroups].map(([fid, arr]) => {
              const f = BY_ID.get(fid);
              return (
                <div className="rev-item" key={fid}>
                  <Link className="reqlink" to={`/${f ? f.kind : 'perk'}/${encodeURIComponent(fid)}${ctxQuery}`}>
                    {f ? f.name : scopeName(fid)}
                  </Link>{' '}
                  <span className={'chip kind-' + (f ? f.kind : 'perk')} style={{ fontSize: 10, padding: '0 6px' }}>
                    {f ? f.kind : 'perk'}
                  </span>
                  {' — '}
                  {arr.map((x, i) => (
                    <Fragment key={i}>
                      {i > 0 && ', '}R{x.rank} <span className="dim">(needs {x.needs})</span>
                    </Fragment>
                  ))}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
