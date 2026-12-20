import { Link } from 'react-router-dom';
import type { ClassFilter, Entry } from '../types';
import { bestRank, CAT_LABEL, REQUIRED_BY } from '../lib/data';
import { effectText, fmtMask, reqPlain, templateText } from '../lib/format';
import Pills from './Pills';

interface Props {
  e: Entry;
  clvl: number | null;
  cf: ClassFilter;
  /** class/clvl context to carry into the detail page URL */
  ctxQuery: string;
}

export default function PerkCard({ e, clvl, cf, ctxQuery }: Props) {
  const first = e.ranks[0];
  const last = e.ranks[e.ranks.length - 1];
  const vary = e.ranks.some(r => r.mask !== first.mask);
  const clsLine = vary ? 'Classes vary by rank' : fmtMask(first.mask);
  const br = bestRank(e, clvl, cf);
  const rb = REQUIRED_BY.get(e.id);
  const fromCount = rb ? new Set(rb.map(x => x.fromId)).size : 0;

  return (
    <Link className="card" to={`/${e.kind}/${encodeURIComponent(e.id)}${ctxQuery}`}>
      <div className="card-top">
        <h3>{e.name}</h3>
        <span className={'chip cat-' + e.cat}>{CAT_LABEL[e.cat] ?? e.cat}</span>
      </div>
      <p className="desc">{templateText(e)}</p>
      {clvl != null &&
        (br >= 0 ? (
          <div className="now">
            <b>clvl {clvl} → R{br + 1}:</b> {effectText(e, e.ranks[br])}
            {reqPlain(e.ranks[br]) ? (
              <>
                {' '}
                <span className="dim">[{reqPlain(e.ranks[br])}]</span>
              </>
            ) : null}
          </div>
        ) : cf.bit != null ? (
          <div className="now none">
            No rank open to {cf.label} at clvl {clvl}
          </div>
        ) : null)}
      {e.avail && <Pills avail={e.avail} />}
      <div className="foot">
        <span>
          {e.ranks.length} rank{e.ranks.length > 1 ? 's' : ''} · clvl {first.clvl}–{last.clvl}
        </span>
        <span>
          {e.kind === 'synergy' ? 'Synergy' : ''}
          {rb && rb.length ? (e.kind === 'synergy' ? ' · ' : '') + 'prereq for ' + fromCount : ''}
        </span>
      </div>
      <div className="card-classes dim" style={{ fontSize: 12 }}>
        {clsLine}
      </div>
    </Link>
  );
}
