import { Fragment, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Rank } from '../types';
import { entryKind, entryName, spellName } from '../lib/format';

interface Props {
  rank: Rank;
  ctxQuery: string;
}

/**
 * Spelled-out prerequisites of one rank, used by the Prerequisites section of the detail page:
 * "Slayer at least level 6 · Willpower at least level 6 · base STR at least 60".
 */
export default function PrereqPhrases({ rank, ctxQuery }: Props) {
  const parts: ReactNode[] = [];
  rank.perkReqs.forEach((p, i) => {
    const name = entryName(p.id);
    parts.push(
      <span key={'p' + i}>
        <Link className="reqlink" to={`/${entryKind(p.id)}/${encodeURIComponent(p.id)}${ctxQuery}`}>
          {name}
        </Link>{' '}
        at least level <b>{p.level}</b>
      </span>,
    );
  });
  rank.spellReqs.forEach((s, i) =>
    parts.push(
      <span key={'s' + i}>
        {spellName(s.id)} spell at least level <b>{s.level}</b>
      </span>,
    ),
  );
  if (rank.s) parts.push(<span key="str">base STR at least <b>{rank.s}</b></span>);
  if (rank.d) parts.push(<span key="dex">base DEX at least <b>{rank.d}</b></span>);
  if (rank.m) parts.push(<span key="mag">base MAG at least <b>{rank.m}</b></span>);
  if (rank.v) parts.push(<span key="vit">base VIT at least <b>{rank.v}</b></span>);

  if (parts.length === 0) return <span className="dim">—</span>;
  return (
    <>
      {parts.map((node, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="preq-sep">·</span>}
          {node}
        </Fragment>
      ))}
    </>
  );
}
