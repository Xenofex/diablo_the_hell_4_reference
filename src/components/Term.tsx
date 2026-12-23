import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { ALL_ENTRIES } from '../lib/data';
import { GAME_CHANGERS } from '../lib/gameChangers';
import { TRAITS } from '../lib/traits';
import { templateText } from '../lib/format';
import type { Entry, GameChanger, Trait } from '../types';

/** a hoverable, clickable trait / game changer / perk name: tooltip with a short description, click opens its page */
export type TermKind = 'trait' | 'gc' | 'perk';

const TRAIT_BY_NAME = new Map<string, Trait>();
for (const t of Object.values(TRAITS)) if (t.id !== 'NoTrait' && t.name) TRAIT_BY_NAME.set(t.name.toLowerCase(), t);
const GC_BY_NAME = new Map<string, GameChanger>(GAME_CHANGERS.map(g => [g.name.toLowerCase(), g]));
const ENTRY_BY_NAME = new Map<string, Entry>();
for (const e of ALL_ENTRIES) if (!ENTRY_BY_NAME.has(e.name.toLowerCase())) ENTRY_BY_NAME.set(e.name.toLowerCase(), e);

const namesOf = (m: Map<string, { name: string }>) => [...new Set([...m.values()].map(x => x.name))].sort((a, b) => b.length - a.length);
const TRAIT_NAMES = namesOf(TRAIT_BY_NAME);
const GC_NAMES = namesOf(GC_BY_NAME);
const ENTRY_NAMES = namesOf(ENTRY_BY_NAME);

function lookup(kind: TermKind, name: string): Trait | GameChanger | Entry | undefined {
  const k = name.toLowerCase();
  return kind === 'trait' ? TRAIT_BY_NAME.get(k) : kind === 'gc' ? GC_BY_NAME.get(k) : ENTRY_BY_NAME.get(k);
}

/** longest known name of the kind at the start of `s` (word boundary at the end) */
function nameAt(s: string, kind: TermKind): string | null {
  const names = kind === 'trait' ? TRAIT_NAMES : kind === 'gc' ? GC_NAMES : ENTRY_NAMES;
  const lower = s.toLowerCase();
  for (const n of names) {
    if (!lower.startsWith(n.toLowerCase())) continue;
    const next = s[n.length];
    if (next === undefined || !/[A-Za-z0-9]/.test(next)) return n;
  }
  return null;
}

/** "trait Thief and game changer Night Kin" -> atoms; null when the text is not such a phrase */
export function parsePhrase(text: string): { kind: TermKind; name: string }[] | null {
  const out: { kind: TermKind; name: string }[] = [];
  let s = text;
  for (;;) {
    const m = /^(trait|game changer|perk) /.exec(s);
    if (!m) return null;
    const kind: TermKind = m[1] === 'trait' ? 'trait' : m[1] === 'game changer' ? 'gc' : 'perk';
    const rest = s.slice(m[0].length);
    const name = nameAt(rest, kind);
    if (!name || !lookup(kind, name)) return null;
    out.push({ kind, name });
    s = rest.slice(name.length);
    if (!s) return out;
    if (s.startsWith(' and ')) { s = s.slice(5); continue; }
    return null;
  }
}

const shortDesc = (desc: string): string => {
  const first = desc.split(/\n\s*\n/)[0].replace(/\s+/g, ' ').trim();
  return first.length > 210 ? first.slice(0, 207).trimEnd() + '…' : first;
};

function TipBody({ kind, item }: { kind: TermKind; item: Trait | GameChanger | Entry }) {
  if (kind === 'trait') {
    const t = item as Trait;
    return (
      <>
        <div className="term-tip-h">
          <span className="term-tip-k">Trait</span>
          <b>{t.name}</b>
        </div>
        {t.benefit && (
          <p className="tt-good">
            <span className="tt-l good">Benefit</span>
            {t.benefit}
          </p>
        )}
        {t.penalty && (
          <p className="tt-bad">
            <span className="tt-l bad">Penalty</span>
            {t.penalty}
          </p>
        )}
        <div className="term-tip-f">Click to open in Traits</div>
      </>
    );
  }
  if (kind === 'gc') {
    const g = item as GameChanger;
    return (
      <>
        <div className="term-tip-h">
          <span className="term-tip-k">Game changer</span>
          <b>{g.name}</b>
          {g.tag && <span className="tt-tag">{g.tag}</span>}
        </div>
        <p>{shortDesc(g.desc)}</p>
        <div className="term-tip-f">Click to open in Game Changers</div>
      </>
    );
  }
  const e = item as Entry;
  return (
    <>
      <div className="term-tip-h">
        <span className="term-tip-k">{e.kind === 'synergy' ? 'Synergy' : 'Perk'}</span>
        <b>{e.name}</b>
      </div>
      <p>{templateText(e)}</p>
      <div className="term-tip-f">Click to open details</div>
    </>
  );
}

export function Term({ kind, name }: { kind: TermKind; name: string }) {
  const item = lookup(kind, name);
  const [tip, setTip] = useState<{ left: number; top: number; below: boolean } | null>(null);
  const ref = useRef<HTMLAnchorElement>(null);
  const open = tip !== null;

  useEffect(() => {
    if (!open) return;
    const hide = () => setTip(null);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, [open]);

  if (!item) return <>{name}</>;
  const label = item.name;
  const to =
    kind === 'trait'
      ? `/traits?q=${encodeURIComponent(label)}`
      : kind === 'gc'
        ? `/game-changers?q=${encodeURIComponent(label)}`
        : `/${(item as Entry).kind}/${encodeURIComponent(item.id)}`;

  const show = () => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const below = r.top < 170;
    const half = 176;
    setTip({
      left: Math.min(window.innerWidth - half, Math.max(half, r.left + r.width / 2)),
      top: below ? r.bottom + 8 : r.top - 8,
      below,
    });
  };

  return (
    <>
      <Link
        ref={ref}
        to={to}
        className={`term term-${kind}`}
        onMouseEnter={show}
        onMouseLeave={() => setTip(null)}
        onFocus={show}
        onBlur={() => setTip(null)}
      >
        {label}
      </Link>
      {tip &&
        createPortal(
          <div
            className="term-tip"
            role="tooltip"
            style={{ left: tip.left, top: tip.top, transform: tip.below ? 'translateX(-50%)' : 'translateX(-50%) translateY(-100%)' }}
          >
            <TipBody kind={kind} item={item} />
          </div>,
          document.body,
        )}
    </>
  );
}

/** "trait Thief and game changer Night Kin" rendered as terms (falls back to plain text when it is not such a phrase) */
export function TermPhrase({ text }: { text: string }) {
  const atoms = parsePhrase(text);
  if (!atoms) return <>{text}</>;
  return (
    <>
      {atoms.map((a, i) => (
        <span key={i}>
          {i > 0 && ' and '}
          {a.kind === 'gc' ? 'game changer ' : a.kind + ' '}
          <Term kind={a.kind} name={a.name} />
        </span>
      ))}
    </>
  );
}

/* prose scanner: "trait Ranger or Fechtmeister", "game changer Super Mutant: …", "the Scissor trait", "Perk(Gemini)" */
const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ALL_NAMES = [...new Set([...TRAIT_NAMES, ...GC_NAMES])].sort((a, b) => b.length - a.length);
const NAME_RE = ALL_NAMES.map(escRe).join('|');
const PROSE_PRE = new RegExp(`\\b(trait|game changer)\\s+(${NAME_RE})((?:\\s*(?:or|and)\\s*(?:${NAME_RE}))*)`, 'g');
const PROSE_SUF = new RegExp(`\\b(${NAME_RE})\\s+trait\\b`, 'g');
const PROSE_PERK = /\bPerk\(([^()]+)\)/g;

/** text with trait / game changer / Perk(…) mentions as hoverable, clickable terms */
export function RichText({ text }: { text: string }) {
  const out: ReactNode[] = [];
  let pos = 0;
  let key = 0;
  while (pos < text.length) {
    PROSE_PRE.lastIndex = pos;
    PROSE_SUF.lastIndex = pos;
    PROSE_PERK.lastIndex = pos;
    const a = PROSE_PRE.exec(text);
    const b = PROSE_SUF.exec(text);
    const c = PROSE_PERK.exec(text);
    let kindOf: 'pre' | 'suf' | 'perk' | null = null;
    let m: RegExpExecArray | null = null;
    for (const [k, x] of [['pre', a], ['suf', b], ['perk', c]] as const) {
      if (x && (!m || x.index < m.index)) { m = x; kindOf = k; }
    }
    if (!m || kindOf === null) break;
    if (m.index > pos) out.push(text.slice(pos, m.index));
    if (kindOf === 'pre') {
      const kind: TermKind = m[1] === 'trait' ? 'trait' : 'gc';
      out.push(`${m[1]} `, <Term key={key++} kind={kind} name={m[2]} />);
      if (m[3]) {
        const parts = m[3].split(/(\s+(?:or|and)\s+)/);
        for (const p of parts) {
          if (!p) continue;
          out.push(/^\s+(?:or|and)\s+$/.test(p) ? p : <Term key={key++} kind={kind} name={p.trim()} />);
        }
      }
    } else if (kindOf === 'suf') {
      out.push(<Term key={key++} kind="trait" name={m[1]} />, ' trait');
    } else {
      const name = m[1].trim();
      out.push(lookup('perk', name) ? <Term key={key++} kind="perk" name={name} /> : m[0]);
    }
    pos = m.index + m[0].length;
  }
  if (pos < text.length) out.push(text.slice(pos));
  return <>{out}</>;
}
