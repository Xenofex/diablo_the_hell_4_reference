import type { ClassFilter, Entry } from '../types';
import { effectText, fmtMask } from '../lib/format';
import ReqLinks from './ReqLinks';

interface Props {
  e: Entry;
  cf: ClassFilter;
  clvl: number | null;
  /** index of the "current" rank (bestRank), or -1 */
  br: number;
  ctxQuery: string;
}

export default function RanksTable({ e, cf, clvl, br, ctxQuery }: Props) {
  const vary = e.ranks.some(r => r.mask !== e.ranks[0].mask);

  return (
    <>
      <div className="table-wrap">
        <table className="ranks">
          <thead>
            <tr>
              <th>Rank</th>
              <th>Clvl</th>
              {vary && <th>Classes</th>}
              <th>Requires</th>
              <th>Effect</th>
            </tr>
          </thead>
          <tbody>
            {e.ranks.map((r, i) => {
              const allowed = cf.bit == null || (r.mask & cf.bit) !== 0;
              const isNow = i === br;
              const cls = [isNow ? 'now' : '', cf.bit != null && !allowed ? 'no-class' : '', clvl != null && r.clvl > clvl ? 'above' : '']
                .filter(Boolean)
                .join(' ');
              return (
                <tr key={i} className={cls || undefined}>
                  <td className="rank">
                    {i + 1}
                    {isNow && <span className="you">you</span>}
                  </td>
                  <td className="num">{r.clvl}</td>
                  {vary && (
                    <td className="cls">
                      {fmtMask(r.mask)}
                      {cf.bit != null && !allowed && (
                        <>
                          {' '}
                          <span className="na" title={`not available to ${cf.label}`}>
                            ✕
                          </span>
                        </>
                      )}
                    </td>
                  )}
                  <td className="req">
                    <ReqLinks rank={r} ctxQuery={ctxQuery} />
                  </td>
                  <td className="eff">{effectText(e, r)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {cf.bit != null && (
        <div className="hint" style={{ marginTop: 6 }}>
          Rows marked ✕ are not open to {cf.label} at that rank. Struck-through effect = class-locked.
        </div>
      )}
    </>
  );
}
