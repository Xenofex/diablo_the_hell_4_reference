import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CLASSES, SPELLS, SPELL_ELEMENTS } from '../lib/data';
import { fmtMask } from '../lib/format';
import { useFullWidth } from '../lib/useFullWidth';
import { useScrollSync } from '../lib/useScrollSync';
import { useAutoFullWidth } from '../lib/useAutoFullWidth';
import { useDebouncedInput } from '../lib/useDebouncedInput';
import type { Spell } from '../types';

const ELEMENT_CLASS: Record<string, string> = {
  Fire: 'fire',
  Lightning: 'lightning',
  Arcane: 'arcane',
  Acid: 'acid',
  Holy: 'holy',
  Cold: 'cold',
  Physical: 'physical',
  None: 'none',
};
const KIND_LABEL: Record<string, string> = {
  dps: 'damage per second',
  heal: 'healing per cast',
  special: 'special value',
};

function spellHaystack(s: Spell): string {
  const classes = CLASSES.filter((_, i) => s.mask & (1 << i));
  return [
    s.name,
    s.id,
    s.element,
    s.elementId,
    s.desc,
    ...(s.notes ?? []),
    ...s.formula.std,
    ...(s.formula.classic ?? []),
    s.formula.note ?? '',
    s.cooldown ?? '',
    s.skillFor.map(i => CLASSES[i]).join(' '),
    ...classes,
  ]
    .join(' ')
    .toLowerCase();
}

export default function SpellsPage() {
  const [sp, setSp] = useSearchParams();
  const q = sp.get('q') ?? '';
  const el = sp.get('el') ?? '';
  const fullWidth = useFullWidth();
  const { headRef, bodyRef, onBodyScroll } = useScrollSync();
  const bodyTableRef = useRef<HTMLTableElement>(null);
  const [colWidths, setColWidths] = useState<number[] | null>(null);

  useEffect(() => {
    document.title = 'Spells — The Hell 4 Perk Database';
  }, []);

  function setParam(key: string, value: string) {
    const next = new URLSearchParams(sp);
    if (value) next.set(key, value);
    else next.delete(key);
    setSp(next, { replace: true });
  }

  const search = useDebouncedInput(q, value => setParam('q', value));

  const haystacks = useMemo(() => new Map(SPELLS.map(s => [s.id, spellHaystack(s)])), []);
  const elements = useMemo(() => SPELL_ELEMENTS.filter(e => SPELLS.some(s => s.element === e)), []);

  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return SPELLS.filter(s => {
      if (el && s.element !== el) return false;
      if (!ql) return true;
      return (haystacks.get(s.id) ?? '').includes(ql);
    });
  }, [q, el, haystacks]);

  const bookCount = SPELLS.filter(s => s.bookQlvl >= 0).length;

  const { autoWide, style: wideStyle } = useAutoFullWidth(!fullWidth, bodyTableRef, list, 'min-content');

  // Centred layout: sticky header table + horizontally scrolling body table; mirror measured column widths.
  useLayoutEffect(() => {
    if (fullWidth) {
      setColWidths(null);
      return;
    }
    const table = bodyTableRef.current;
    if (!table) return;
    let raf = 0;
    const measure = () => {
      const row = table.querySelector('tbody tr');
      if (!row || row.children.length < 2) return;
      const next = Array.from(row.children).map(td => Math.round(td.getBoundingClientRect().width * 100) / 100);
      setColWidths(prev => (prev && prev.length === next.length && prev.every((w, i) => Math.abs(w - next[i]) < 0.5) ? prev : next));
    };
    measure();
    const ro = new ResizeObserver(() => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        measure();
      });
    });
    ro.observe(table);
    return () => {
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [fullWidth, list, autoWide]);

  const headWidth = colWidths ? colWidths.reduce((a, b) => a + b, 0) : null;
  const spellHead = (
    <thead>
      <tr>
        <th>Spell</th>
        <th>Element</th>
        <th>Description</th>
        <th>Damage formula</th>
        <th>Magic to learn</th>
        <th>Classes</th>
        <th>Mana</th>
        <th>Book / item</th>
        <th>Cooldown</th>
      </tr>
    </thead>
  );
  const spellBody = (
    <tbody>
      {list.map(s => (
        <tr key={s.id}>
          <td className="sp-name">
            <span className="sp-title">{s.name}</span>
            <div className="sp-id">
              <code>{s.id}</code>
            </div>
            {s.town && <div className="sp-sub">usable in town</div>}
          </td>
          <td className="sp-elem">
            <span className={'chip el-' + (ELEMENT_CLASS[s.element] ?? 'none')}>{s.element}</span>
          </td>
          <td className="sp-desc">
            {s.desc || <span className="dim">—</span>}
            {s.notes?.map((n, i) => (
              <div key={i} className="sp-note">
                {n}
              </div>
            ))}
          </td>
          <td className="sp-formula">
            {KIND_LABEL[s.formula.kind] && <div className="sp-kind">{KIND_LABEL[s.formula.kind]}</div>}
            {s.formula.std.map((l, i) => (
              <div key={i} className={'sp-fl' + (/^if /.test(l) ? ' cond' : '')}>
                {l}
              </div>
            ))}
            {s.formula.classic && (
              <div className="sp-classic">
                <span className="sp-tag">Classic</span>
                {s.formula.classic.map((l, i) => (
                  <div key={i} className={'sp-fl' + (/^if /.test(l) ? ' cond' : '')}>
                    {l}
                  </div>
                ))}
              </div>
            )}
            {s.formula.note && <div className="sp-note">{s.formula.note}</div>}
            {!s.formula.std.length && !s.formula.note && !s.formula.classic && <span className="dim">—</span>}
          </td>
          <td className="sp-magic">
            {s.reqMagic >= 0 ? (
              <>
                <span className="sp-big">{s.reqMagic}</span>
                <span className="sp-unit"> MAG</span>
                {s.bookQlvl >= 0 ? (
                  <div className="sp-sub">+20 per learned level</div>
                ) : (
                  <div className="sp-sub">book learning not applicable</div>
                )}
              </>
            ) : (
              <span className="dim">no requirement</span>
            )}
            {s.reqClvl > 0 && <div className="sp-sub">clvl {s.reqClvl}+</div>}
          </td>
          <td className="sp-classes">
            {fmtMask(s.mask)}
            {s.skillFor.length > 0 && (
              <div className="sp-sub">innate skill: {s.skillFor.map(i => CLASSES[i]).join(', ')}</div>
            )}
          </td>
          <td className="sp-mana">
            {s.mana === 255 ? <span className="sp-big">all</span> : <span className="sp-big">{s.mana}</span>}
            <div className="sp-sub">
              {s.manaPerLevel > 0 ? `−${s.manaPerLevel} per level · min ${s.minMana}` : `min ${s.minMana}`}
            </div>
            {s.range != null && <div className="sp-sub">range {s.range} tiles</div>}
          </td>
          <td className="sp-book">
            {s.bookQlvl >= 0 ? (
              <>
                <span className="sp-big">{s.bookQlvl}</span>
                <span className="sp-unit"> qlvl</span>
                <div className="sp-sub">{s.bookCost.toLocaleString()} gold</div>
              </>
            ) : (
              <span className="dim">not a book</span>
            )}
            {s.itemQlvl >= 0 && (
              <div className="sp-sub">
                item qlvl {s.itemQlvl}
                {s.minCharges > 0 ? ` · ${s.minCharges}–${s.maxCharges} charges` : ''}
              </div>
            )}
          </td>
          <td className="sp-cd">{s.cooldown ?? <span className="dim">—</span>}</td>
        </tr>
      ))}
      {list.length === 0 && (
        <tr>
          <td colSpan={9} className="dim">
            No spells match the current filter.
          </td>
        </tr>
      )}
    </tbody>
  );

  return (
    <main className="wrap">
      <div className="detail">
        <div className="crumbs">
          <Link to="/">Home</Link> › Spells
        </div>
        <div className="detail-head">
          <h2>Spells</h2>
          <span className="chip cat-OTHER">{SPELLS.length} spells</span>
          <span className="chip cat-OTHER">{bookCount} book spells</span>
        </div>
        <p className="lead" style={{ fontSize: 14.5 }}>
          Every entry of <code>Spell Spells[]</code> in <code>Spells.cpp</code>, with the damage formula from{' '}
          <code>GetDamageOfPlayerSpell()</code> (<code>Missile.cpp</code>) and the spell book text from{' '}
          <code>DrawSpellBook()</code> (<code>SpellPanel.cpp</code>).
        </p>
        <ul className="sp-rules">
          <li>
            <b>Formula symbols:</b> <code>min</code>/<code>max</code> = damage (or healing) roll range, <code>MAG</code> = current
            Magic (base + gear), <code>clvl</code> = character level, <code>slvl</code> = spell level, <code>VIT</code> = base
            Vitality. All arithmetic is C++ integer arithmetic — divisions truncate (so e.g. <code>9 / 8</code> = 1).
          </li>
          <li>
            <b>After the roll</b> (same for every spell, <code>Missile.cpp:393-490</code>): +% / flat spell damage and +% elemental
            damage from items and quenching; traits (Wild Sorcery ×1.3, …); masteries (Fire / Lightning / Arcane Mastery, Spell
            Power synergy, …). Fire / Lightning / Arcane damage is then ×4 (compensation for monster resistances).
          </li>
          <li>
            <b>Magic to learn:</b> reading a book needs <code>MAG ≥ RequiredMagic + 20 × spell level already learned</code>. From
            spell level 3 on it also needs <code>clvl ≥ 3 × slvl / 2</code> (on top of the spell’s own{' '}
            <code>RequiredClvl</code>); book-learned spell level is capped at <code>2 × clvl / 3 + 3</code> (max 100).
          </li>
          <li>
            <b>Mana:</b> cost = <code>InitialMana − (slvl − 1) × decrement</code>, never below <code>MinimalMana</code>; “all” = the
            spell drains the whole mana pool (255 in <code>Spells[]</code>). <b>SP / MP</b> in cooldowns = single-player /
            multiplayer.
          </li>
        </ul>
        <div className="sp-filters">
          <div className="traits-search">
            <input
              id="spq"
              type="search"
              placeholder="Search spells…"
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
          <select aria-label="Damage type" value={el} onChange={e => setParam('el', e.target.value)}>
            <option value="">All damage types</option>
            {elements.map(e => (
              <option key={e} value={e}>
                {e}
              </option>
            ))}
          </select>
        </div>
        {fullWidth ? (
          <div className="table-wrap spells-wrap">
            <table className="spells">
              {spellHead}
              {spellBody}
            </table>
          </div>
        ) : (
          <div className={'spells-shell' + (autoWide ? ' auto-wide' : '')} style={wideStyle}>
            <div className="spells-head" ref={headRef}>
              <table
                className={'spells spells-head-tbl' + (colWidths ? ' synced' : '')}
                style={headWidth != null ? { width: headWidth } : undefined}
              >
                {colWidths && (
                  <colgroup>
                    {colWidths.map((w, i) => (
                      <col key={i} style={{ width: w }} />
                    ))}
                  </colgroup>
                )}
                {spellHead}
              </table>
            </div>
            <div className="table-wrap spells-wrap spells-scroll" ref={bodyRef} onScroll={onBodyScroll}>
              <table className="spells" ref={bodyTableRef}>
                {spellBody}
              </table>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
