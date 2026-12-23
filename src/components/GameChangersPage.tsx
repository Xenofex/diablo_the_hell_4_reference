import { useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { GC_BAN_BY, GC_REQ_BY } from '../lib/data';
import { GAME_CHANGERS } from '../lib/gameChangers';
import { setPageMeta } from '../lib/pageMeta';
import { useDebouncedInput } from '../lib/useDebouncedInput';
import type { Entry } from '../types';
import Pills from './Pills';

const TAG_CLASS: Record<string, string> = {
  'Makes game easier': 'easier',
  'Makes game harder': 'harder',
  'Adds challenge': 'challenge',
  'Alters playstyle': 'playstyle',
  'Cosmetic change': 'cosmetic',
  'Makes you a vampire': 'special',
  'You are infected': 'special',
};

function EntryLinks({ entries }: { entries: Entry[] }) {
  return (
    <span className="gc-links">
      {entries.map((e, i) => (
        <span key={e.id}>
          {i > 0 && <span className="dim"> · </span>}
          <Link to={`/${e.kind}/${encodeURIComponent(e.id)}`} title={e.kind === 'synergy' ? 'Synergy' : 'Perk'}>
            {e.name}
          </Link>
        </span>
      ))}
    </span>
  );
}

function GcRefs({ req, ban }: { req: Entry[]; ban: Entry[] }) {
  const total = req.length + ban.length;
  if (!total) return <span className="dim">—</span>;
  const summary = (
    <>
      {req.length > 0 && <span className="gc-count req">unlocks {req.length}</span>}
      {req.length > 0 && ban.length > 0 && <span className="dim"> · </span>}
      {ban.length > 0 && <span className="gc-count ban">blocks {ban.length}</span>}
    </>
  );
  return (
    <details className="gc-refs">
      <summary>{summary}</summary>
      <div className="gc-ref-body">
        {req.length > 0 && (
          <div className="gc-ref-row">
            <span className="gc-ref-label req">Only with this GC</span>
            <EntryLinks entries={req} />
          </div>
        )}
        {ban.length > 0 && (
          <div className="gc-ref-row">
            <span className="gc-ref-label ban">Unavailable with this GC</span>
            <EntryLinks entries={ban} />
          </div>
        )}
      </div>
    </details>
  );
}

export default function GameChangersPage() {
  const [sp, setSp] = useSearchParams();
  const q = sp.get('q') ?? '';

  useEffect(() => {
    setPageMeta(
      'Game Changers — The Hell 4 Perk Database',
      'Game changers in The Hell 4, and the perks each one requires or bans.',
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
    return GAME_CHANGERS.filter(g => {
      if (!ql) return true;
      const refs = [...(GC_REQ_BY.get(g.id) ?? []), ...(GC_BAN_BY.get(g.id) ?? [])].map(e => e.name).join(' ');
      return (g.name + ' ' + g.tag + ' ' + g.desc + ' ' + g.avail + ' ' + refs).toLowerCase().includes(ql);
    });
  }, [q]);

  return (
    <main className="wrap">
      <div className="detail">
        <div className="crumbs">
          <Link to="/">Home</Link> › Game Changers
        </div>
        <div className="detail-head">
          <h2>Game Changers</h2>
          <span className="chip cat-OTHER">{GAME_CHANGERS.length} game changers</span>
        </div>
        <p className="lead" style={{ fontSize: 14.5 }}>
          Optional modifiers picked at character creation — they stay with the character forever. Several perks and synergies
          are gated behind them in <code>Perks.cpp</code> — ★ marks game changers that unlock or block at least one entry.
        </p>
        <p className="lead" style={{ fontSize: 13.5, marginTop: -8 }}>
          <b>At creation</b> mirrors <code>ResetGameChangerButtons()</code>: the list of game changers the creation menu offers
          depends on game mode, class, traits and the other game changers already selected. Each part is required;{' '}
          <span className="dim">not …</span> parts exclude it.
        </p>
        <div className="traits-search">
          <input
            id="gq"
            type="search"
            placeholder="Search game changers…"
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
          <table className="gcs">
            <thead>
              <tr>
                <th>Game Changer</th>
                <th>Effect</th>
                <th>At creation</th>
                <th>Perks &amp; synergies</th>
              </tr>
            </thead>
            <tbody>
              {list.map(g => {
                const req = GC_REQ_BY.get(g.id) ?? [];
                const ban = GC_BAN_BY.get(g.id) ?? [];
                const affects = req.length + ban.length > 0;
                return (
                  <tr key={g.id} className={affects ? 'ref' : undefined}>
                    <td className="gc-name">
                      <span className="gc-title">{g.name}</span>
                      {g.tag && <span className={'chip gc-tag ' + (TAG_CLASS[g.tag] ?? 'cosmetic')}>{g.tag}</span>}
                    </td>
                    <td className="gc-desc">
                      {g.desc.split('\n\n').map((p, i) => (
                        <p key={i}>{p}</p>
                      ))}
                    </td>
                    <td className="gc-avail">
                      {g.avail ? <Pills avail={g.avail} /> : <span className="dim">Always available</span>}
                      {g.gcs.length > 0 && (
                        <div className="gc-related">
                          <span className="dim">Rule mentions: </span>
                          {g.gcs.map((id, i) => {
                            const other = GAME_CHANGERS.find(x => x.id === id);
                            return (
                              <span key={id}>
                                {i > 0 && <span className="dim">, </span>}
                                {other ? other.name : id}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </td>
                    <td className="gc-rules">
                      <GcRefs req={req} ban={ban} />
                    </td>
                  </tr>
                );
              })}
              {list.length === 0 && (
                <tr>
                  <td colSpan={4} className="dim">
                    No game changers match “{q}”.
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
