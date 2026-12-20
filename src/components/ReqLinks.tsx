import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Rank } from '../types';
import { entryKind, entryName, spellName } from '../lib/format';

interface Props {
  rank: Rank;
  /** class/clvl context query to carry to the linked entry, e.g. "?cls=0&clvl=19" */
  ctxQuery: string;
}

/** Requirements cell of the rank table. Perk prerequisites are links to their entry page. */
export default function ReqLinks({ rank, ctxQuery }: Props) {
  const parts: ReactNode[] = [];
  rank.perkReqs.forEach((p, i) => {
    parts.push(
      <span key={'p' + i}>
        <Link className="reqlink" to={`/${entryKind(p.id)}/${encodeURIComponent(p.id)}${ctxQuery}`}>
          {entryName(p.id)}
        </Link>
        &nbsp;<b>{p.level}</b>
      </span>,
    );
  });
  rank.spellReqs.forEach((s, i) => parts.push(<span key={'s' + i}>{spellName(s.id)} lvl {s.level}</span>));
  if (rank.s) parts.push(<span key="str" className="stat">STR {rank.s}</span>);
  if (rank.d) parts.push(<span key="dex" className="stat">DEX {rank.d}</span>);
  if (rank.m) parts.push(<span key="mag" className="stat">MAG {rank.m}</span>);
  if (rank.v) parts.push(<span key="vit" className="stat">VIT {rank.v}</span>);

  if (parts.length === 0) return <span className="dim">—</span>;
  return (
    <>
      {parts.map((node, i) => (
        <Fragment key={i}>
          {i > 0 && ', '}
          {node}
        </Fragment>
      ))}
    </>
  );
}
