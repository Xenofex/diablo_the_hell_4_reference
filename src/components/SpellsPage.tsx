import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BY_ID, CLASSES } from '../lib/data';
import { SPELLS, SPELL_ELEMENTS } from '../lib/spells';
import { REF_CLASSES, REF_LEVELS, REF_PROFILES, referenceDamage } from '../lib/reference';
import type { RefClassName, RefProfile, RefSelection, RefValue } from '../lib/reference';
import { fmtMask } from '../lib/format';
import { setPageMeta } from '../lib/pageMeta';
import { useFullWidth } from '../lib/useFullWidth';
import { useScrollSync } from '../lib/useScrollSync';
import { useAutoFullWidth } from '../lib/useAutoFullWidth';
import { useDebouncedInput } from '../lib/useDebouncedInput';
import { InfoTip } from './InfoTip';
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

const REF_PROFILE = new Map<string, RefProfile>(
  REF_CLASSES.flatMap(c => REF_PROFILES[c].map(p => [`${c}:${p.level}`, p] as const)),
);
function refProfile(className: RefClassName, level: number): RefProfile {
  return REF_PROFILE.get(`${className}:${level}`)!;
}

const MASTERY_PERK_ID: Record<string, string> = {
  Fire: 'PERK_FIRE_MASTERY',
  Lightning: 'PERK_LIGHTNING_MASTERY',
  Arcane: 'PERK_ARCANE_MASTERY',
  Physical: 'PERK_MAGIC_MASTERY',
  Cold: 'PERK_COLD_MASTERY',
  Acid: 'PERK_ACID_MASTERY',
};

function fmtNum(n: number): string {
  return n.toLocaleString('en-US');
}
function fmtRange(min: number, max: number): string {
  return min === max ? fmtNum(min) : `${fmtNum(min)}–${fmtNum(max)}`;
}

/** Tooltip content for one reference-damage value: the inputs (MAG, slvl, bonuses) and the min–max behind the average. */
function RefTip({
  spell,
  v,
  className,
  factor,
  perSecond,
}: {
  spell: Spell;
  v: RefValue;
  className: RefClassName;
  factor: number;
  perSecond: boolean;
}) {
  const p = refProfile(className, v.level);
  const parts: string[] = [];
  if (v.masteryBoost > 0 && MASTERY_PERK_ID[spell.element]) {
    parts.push(`${BY_ID.get(MASTERY_PERK_ID[spell.element])?.name ?? 'Mastery'} +${v.masteryBoost}%`);
  }
  if (spell.element !== 'Cold' && p.spellPower > 0) parts.push(`Spell Power +${p.spellPower}%`);
  return (
    <>
      <div className="term-tip-h">
        <span className="term-tip-k">
          Lv {v.level} · {className} · {perSecond ? 'per second' : 'per cast'}
        </span>
        <b>{spell.name}</b>
      </div>
      <p>
        <span className="tt-l">Inputs</span>MAG {fmtNum(v.magic)} ({fmtNum(p.baseMagic)} base + {fmtNum(p.gainMagic)} Gain Magic) · spell
        level {v.slvl} (book {v.bookLevel}
        {p.spellMastery ? ` + ${p.spellMastery} Spell Mastery` : ''})
      </p>
      <p>
        <span className="tt-l">Bonus</span>+{v.boost}% spell damage
        {parts.length ? `: ${parts.join(' + ')}` : ' (none at this level)'}
      </p>
      <p>
        <span className="tt-l">Damage</span>
        {factor > 1 ? (
          <>
            spell book {fmtRange(v.min, v.max)} (avg {fmtNum(Math.round((v.min + v.max) / 2))}) ×{factor} {spell.element} ={' '}
            <b>
              {fmtRange(v.effMin, v.effMax)} (avg {fmtNum(v.effAvg)})
            </b>{' '}
            before monster resistance
          </>
        ) : (
          <>
            {fmtRange(v.min, v.max)} (avg {fmtNum(v.effAvg)}) before monster resistance
          </>
        )}
      </p>
    </>
  );
}

function RefDamageCell({ spell, selection }: { spell: Spell; selection: RefSelection }) {
  const res = referenceDamage(spell, selection);
  if (res.status === 'na') {
    if (!res.reason) return <span className="dim">—</span>;
    return (
      <InfoTip
        tip={
          <>
            <div className="term-tip-h">
              <span className="term-tip-k">Reference damage</span>
              <b>Not available</b>
            </div>
            <p>{res.reason}</p>
          </>
        }
      >
        <span className="dim">—</span>
      </InfoTip>
    );
  }
  return (
    <>
      {res.className !== 'Mage' && <div className="sp-kind">{res.className}</div>}
      {res.perSecond && <div className="sp-kind">per second</div>}
      <div className="sp-ref-list">
        {REF_LEVELS.map((lv, i) => {
          const v = res.values[i];
          if (!v) {
            const p = refProfile(res.className, lv);
            const why =
              spell.reqMagic >= 0 && p.magic < spell.reqMagic
                ? `Needs MAG ${fmtNum(spell.reqMagic)}; the reference ${res.className} has ${fmtNum(p.magic)} at Lv ${lv}.`
                : `The reference ${res.className} cannot meet this spell’s learning requirements at Lv ${lv}.`;
            return (
              <InfoTip
                key={lv}
                triggerClass="sp-ref-row na"
                focusable={false}
                tip={
                  <>
                    <div className="term-tip-h">
                      <span className="term-tip-k">Lv {lv}</span>
                      <b>Not learnable yet</b>
                    </div>
                    <p>{why}</p>
                  </>
                }
              >
                <span className="sp-ref-lv">Lv {lv}</span>
                <span className="sp-ref-val">—</span>
              </InfoTip>
            );
          }
          return (
            <InfoTip
              key={lv}
              triggerClass="sp-ref-row"
              focusable={false}
              tip={<RefTip spell={spell} v={v} className={res.className} factor={res.factor} perSecond={res.perSecond} />}
            >
              <span className="sp-ref-lv">Lv {lv}</span>
              <span className="sp-ref-val">{fmtNum(v.effAvg)}</span>
            </InfoTip>
          );
        })}
      </div>
      {res.factor > 1 && <div className="sp-sub">×{res.factor} included</div>}
    </>
  );
}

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
  const refParam = sp.get('ref') ?? '';
  const refSel: RefSelection = (REF_CLASSES as string[]).includes(refParam) ? (refParam as RefClassName) : 'default';
  const fullWidth = useFullWidth();
  const { headRef, bodyRef, onBodyScroll } = useScrollSync();
  const bodyTableRef = useRef<HTMLTableElement>(null);
  const [colWidths, setColWidths] = useState<number[] | null>(null);

  useEffect(() => {
    setPageMeta(
      'Spells — The Hell 4 Perk Database',
      'Spell list for The Hell 4, with elements, book requirements, and reference damage for Mage, Elementalist, and Warlock.',
    );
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
        <th>
          <InfoTip
            tip={
              <>
                <div className="term-tip-h">
                  <span className="term-tip-k">Reference casters</span>
                  <b>Reference damage</b>
                </div>
                <p>
                  Average hit damage before monster resistance for fixed reference builds of the three Mage-family classes
                  (Mage / Elementalist / Warlock): pure-Magic builds with Gain Magic, Spell Mastery (Mage only), the matching
                  elemental Mastery and Spell Power (where the class can take it), the spell learned to its highest possible
                  level.
                </p>
                <p>
                  <b>Default</b> shows, per spell, the class with the highest damage potential (highest clvl-150 value) among
                  those that can learn it; the <i>Ref. caster</i> selector under the rules forces Mage, Elementalist or Warlock.
                  Cold spells are Elementalist-only and Acid spells Warlock-only; Warlocks cannot learn Holy spells.
                </p>
                <p>
                  Fire / Lightning / Arcane values include the ×4 multiplier; Cold / Acid do not; damage-per-second spells are
                  shown per second. Hover a value for its inputs (MAG, spell level, bonus, min–max).
                </p>
              </>
            }
          >
            Ref. damage
          </InfoTip>
        </th>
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
          <td className="sp-ref">
            <RefDamageCell spell={s} selection={refSel} />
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
          <td colSpan={10} className="dim">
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
            <b>Reference damage:</b> average hit damage at clvls {REF_LEVELS.join(' / ')} for fixed reference casters — each a
            pure-Magic build of Mage, Elementalist or Warlock with its expected perks (Gain Magic, the matching elemental
            Mastery, plus Spell Mastery / Spell Power where the class can take them) and the spell learned to its highest
            possible level, after the bonuses and the ×4 Fire / Lightning / Arcane multiplier, <b>before monster resistance</b>.
            No gear, traits, game changers or Fury. <b>Default</b> uses the class with the highest damage potential for the
            spell (highest clvl-150 value among the classes that can learn it); the <i>Ref. caster</i> selector below forces
            Mage, Elementalist or Warlock. Cold spells are Elementalist-only, Acid spells Warlock-only, and Warlocks cannot
            learn Holy spells. Hover a value for its inputs; the exact assumptions are under the rules.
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
        <details className="sp-ref-details">
          <summary>Reference caster assumptions (per-level stats &amp; expected perks)</summary>
          <div className="sp-ref-tables">
            <table className="sp-ref-tbl">
              <caption>Mage — shared spells (no Cold / Acid)</caption>
              <thead>
                <tr>
                  <th>clvl</th>
                  <th>Magic (base + Gain Magic)</th>
                  <th>Spell Mastery</th>
                  <th>Spell Power</th>
                  <th>Fire / Lightning Mastery</th>
                  <th>Arcane Mastery</th>
                </tr>
              </thead>
              <tbody>
                {REF_PROFILES.Mage.map(p => (
                  <tr key={p.level}>
                    <td>{p.level}</td>
                    <td>
                      {fmtNum(p.magic)} <span className="dim">({fmtNum(p.baseMagic)} + {fmtNum(p.gainMagic)})</span>
                    </td>
                    <td>{p.spellMastery ? `+${p.spellMastery}` : '—'}</td>
                    <td>{p.spellPower ? `+${p.spellPower}%` : '—'}</td>
                    <td>{p.mastery.Fire ? `+${p.mastery.Fire}%` : '—'}</td>
                    <td>{p.mastery.Arcane ? `+${p.mastery.Arcane}%` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table className="sp-ref-tbl">
              <caption>Elementalist — Cold + shared spells (no Acid)</caption>
              <thead>
                <tr>
                  <th>clvl</th>
                  <th>Magic (base + Gain Magic)</th>
                  <th>Fire / Lightning Mastery</th>
                  <th>Arcane Mastery</th>
                  <th>Cold Mastery</th>
                </tr>
              </thead>
              <tbody>
                {REF_PROFILES.Elementalist.map(p => (
                  <tr key={p.level}>
                    <td>{p.level}</td>
                    <td>
                      {fmtNum(p.magic)} <span className="dim">({fmtNum(p.baseMagic)} + {fmtNum(p.gainMagic)})</span>
                    </td>
                    <td>{p.mastery.Fire ? `+${p.mastery.Fire}%` : '—'}</td>
                    <td>{p.mastery.Arcane ? `+${p.mastery.Arcane}%` : '—'}</td>
                    <td>{p.mastery.Cold ? `+${p.mastery.Cold}%` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table className="sp-ref-tbl">
              <caption>Warlock — Acid + shared spells (no Cold / Holy)</caption>
              <thead>
                <tr>
                  <th>clvl</th>
                  <th>Magic (base + Gain Magic)</th>
                  <th>Spell Power</th>
                  <th>Fire / Lightning Mastery</th>
                  <th>Arcane Mastery</th>
                  <th>Acid Mastery</th>
                  <th>Magic Mastery (physical)</th>
                </tr>
              </thead>
              <tbody>
                {REF_PROFILES.Warlock.map(p => (
                  <tr key={p.level}>
                    <td>{p.level}</td>
                    <td>
                      {fmtNum(p.magic)} <span className="dim">({fmtNum(p.baseMagic)} + {fmtNum(p.gainMagic)})</span>
                    </td>
                    <td>{p.spellPower ? `+${p.spellPower}%` : '—'}</td>
                    <td>{p.mastery.Fire ? `+${p.mastery.Fire}%` : '—'}</td>
                    <td>{p.mastery.Arcane ? `+${p.mastery.Arcane}%` : '—'}</td>
                    <td>{p.mastery.Acid ? `+${p.mastery.Acid}%` : '—'}</td>
                    <td>{p.mastery.Physical ? `+${p.mastery.Physical}%` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="sp-ref-notes">
            <li>
              <b>Builds:</b> three fixed Mage-family casters — Mage, Elementalist and Warlock. <b>Default</b> shows, per spell,
              the class with the highest damage potential (highest clvl-150 reference damage among those that can learn it); the{' '}
              <i>Ref. caster</i> selector forces one of the three. No traits, game changers, items, quenching, Fury or
              other-perk bonuses; monster resistance, crits and monster immunities are not applied.
            </li>
            <li>
              <b>Magic:</b> all 5 stat points per level-up go into Magic (all three classes start at 30 → 30 + 5 × (clvl − 1));
              Gain Magic is taken at the highest rank the class can unlock.
            </li>
            <li>
              <b>Spell level:</b> books are read up to the highest level the reference Magic and clvl allow (needs{' '}
              <code>MAG ≥ RequiredMagic + 20 × level already learned</code>, <code>clvl ≥ 3 × slvl / 2</code> from slvl 3 and
              book level ≤ <code>2 × clvl / 3 + 3</code>). Only the Mage reference has <b>Spell Mastery</b> (+1 / +2 / +3 / +4
              at clvl 20 / 30 / 40 / 50 — a Mage-only perk; its Willpower prerequisite is assumed). Spell Power’s prerequisites
              (Gain Magic, Master Caster, both open to Warlock) are assumed too. A dash means the chosen class cannot learn the
              spell at that clvl yet — or at all: Cold spells are Elementalist-only, Acid spells Warlock-only, and Warlocks
              cannot learn Holy Bolt / Holy Nova from books.
            </li>
            <li>
              <b>Damage bonus:</b> matching elemental Mastery + Spell Power where the class can take them, at the highest rank
              allowed by clvl, class mask and base-stat minimums. Mastery ranks 11–15 need base Magic 260 / 300 / 350 / 410 /
              480; perk stat minimums use base Magic (Gain Magic does not count), so they unlock at clvl 47 / 55 / 65 / 77 / 91
              — +45% at clvl 40, +60% at 60, +70% at 80, +75% from clvl 91. <b>Mage:</b> Spell Mastery, Spell Power, Fire /
              Lightning Mastery up to rank 7 (+35%), Arcane Mastery up to rank 15 (+75%); no Physical, Cold or Acid Mastery.{' '}
              <b>Elementalist:</b> Fire / Lightning Mastery up to rank 15 (+75%), Cold Mastery up to rank 15 (+75%), Arcane
              Mastery up to rank 5 (+25%); no Spell Power, no Spell Mastery, no Physical or Acid Mastery. <b>Warlock:</b> Acid
              Mastery up to rank 15 (+75%), Arcane Mastery up to rank 7 (+35%), Fire / Lightning Mastery up to rank 5 (+25%),
              Magic Mastery (Physical spells) up to rank 10 (+50%), Spell Power; no Spell Mastery and no Cold Mastery. Holy
              spells get Spell Power only (Mage).
            </li>
            <li>
              <b>Number shown:</b> average of min and max after those bonuses, before monster resistance. Fire / Lightning /
              Arcane include the ×4 multiplier; Cold and Acid do not. Damage-per-second spells (Flash, Incinerate, walls, rings)
              are per second.
            </li>
          </ul>
        </details>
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
          <select
            aria-label="Reference caster"
            title="Reference caster used for the Ref. damage column"
            value={refSel}
            onChange={e => setParam('ref', e.target.value === 'default' ? '' : e.target.value)}
          >
            <option value="default">Ref. caster: Default (best class)</option>
            {REF_CLASSES.map(c => (
              <option key={c} value={c}>
                Ref. caster: {c}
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
