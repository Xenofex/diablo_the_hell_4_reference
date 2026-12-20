import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Rank } from '../types';
import { entryKind, entryName, spellName } from '../lib/format';

interface Props {
  rank: Rank;
  /** class/clvl context query to carry to the linked entry, e.g. "?cls=0&clvl=19" */
  ctxQuery: string;
}

/**
 * Compact requirements cell of the rank table: "Slayer ≥ 3, Willpower ≥ 3, STR ≥ 60".
 * Perk names link to their entry page; hover text spells out "at least level N".
 */
export default function ReqLinks({ rank, ctxQuery }: Props) {
  const parts: ReactNode[] = [];
  rank.perkReqs.forEach((p, i) => {
    const name = entryName(p.id);
    parts.push(
      <span key={'p' + i}>
        <Link
          className="reqlink"
          to={`/${entryKind(p.id)}/${encodeURIComponent(p.id)}${ctxQuery}`}
          title={`requires ${name} at least level ${p.level}`}
        >
          {name}
        </Link>
        &nbsp;≥&nbsp;<b>{p.level}</b>
      </span>,
    );
  });
  rank.spellReqs.forEach((s, i) =>
    parts.push(
      <span key={'s' + i} title={`requires ${spellName(s.id)} spell at least level ${s.level}`}>
        {spellName(s.id)} lvl ≥ <b>{s.level}</b>
      </span>,
    ),
  );
  if (rank.s) parts.push(<span key="str" className="stat" title={`base Strength at least ${rank.s}`}>STR ≥ {rank.s}</span>);
  if (rank.d) parts.push(<span key="dex" className="stat" title={`base Dexterity at least ${rank.d}`}>DEX ≥ {rank.d}</span>);
  if (rank.m) parts.push(<span key="mag" className="stat" title={`base Magic at least ${rank.m}`}>MAG ≥ {rank.m}</span>);
  if (rank.v) parts.push(<span key="vit" className="stat" title={`base Vitality at least ${rank.v}`}>VIT ≥ {rank.v}</span>);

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
