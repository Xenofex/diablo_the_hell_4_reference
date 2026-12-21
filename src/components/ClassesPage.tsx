import { useEffect, useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ALL, BASE_GROUPS, CLASSES, CLASS_INFO, PERKS, SPELLS_BY_ID, SYNERGIES, TRAITS } from '../lib/data';
import { Formula, isFormula } from '../lib/formula';
import { useFullWidth } from '../lib/useFullWidth';
import { RichText, Term, TermPhrase } from './Term';
import type { ClassFormula, ClassFormulaSet, ClassInfo, DamageLine, DamageSet, Entry, Trait } from '../types';

const STAT_KEYS = ['STR', 'MAG', 'DEX', 'VIT'];
/** subclasses shown side by side in one comparison table: up to 4 in the centred layout; all of them in one row in full width */
const BAND = 4;

/** base damage lines: weapon case → formula, in the class's weapon order (intended first); every trait / game changer / perk variant is its own line */
function DamageList({ lines }: { lines: DamageLine[] }) {
  return (
    <div className="cls-dmg">
      {lines.map((l, i) => (
        <div key={i} className="cls-dmg-line">
          <div className="cls-dmg-w">
            {l.weapon}
            {l.cond && (
              <span className="cls-dmg-c">
                <TermPhrase text={l.cond} />
              </span>
            )}
          </div>
          <div className="cls-dmg-f">
            <Formula text={l.formula} />
          </div>
        </div>
      ))}
    </div>
  );
}

function DamageBlock({ set }: { set: DamageSet }) {
  return (
    <>
      <DamageList lines={set.std} />
      {set.classic && (
        <div className="cls-classic">
          <span className="sp-tag">Classic</span>
          <DamageList lines={set.classic} />
        </div>
      )}
    </>
  );
}

/** life and mana lines are paired by condition: the default formula first, then the trait / game-changer variants */
function vitalRows(life: ClassFormula[], mana: ClassFormula[]) {
  const whens = [...new Set([...life.map(f => f.when), ...mana.map(f => f.when)])];
  return whens.map(w => ({
    when: w,
    life: life.find(f => f.when === w)?.formula,
    mana: mana.find(f => f.when === w)?.formula,
  }));
}

function VitalList({ life, mana }: { life: ClassFormula[]; mana: ClassFormula[] }) {
  const rows = vitalRows(life, mana);
  return (
    <div className="cls-vit">
      {rows.map((r, i) => (
        <div key={i} className="cls-vrow">
          {(r.when || rows.length > 1) && (
            <div className={'cls-vcond' + (r.when ? '' : ' def')}>
              <TermPhrase text={r.when || 'Default'} />
            </div>
          )}
          {r.life && (
            <div className="cls-vf">
              <Formula text={r.life} prefix="life" />
            </div>
          )}
          {r.mana && (
            <div className="cls-vf">
              <Formula text={r.mana} prefix="mana" />
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function VitalBlock({ life, mana }: { life: ClassFormulaSet; mana: ClassFormulaSet }) {
  return (
    <>
      <VitalList life={life.std} mana={mana.std} />
      {(life.classic || mana.classic) && (
        <div className="cls-classic">
          <span className="sp-tag">Classic</span>
          <VitalList life={life.classic ?? life.std} mana={mana.classic ?? mana.std} />
        </div>
      )}
    </>
  );
}

/** Fury effect line: `label: formula` (optional leading +/−, trailing unit or parenthetical note) is typeset as math; prose lines stay text */
function FuryLine({ text }: { text: string }) {
  const i = text.indexOf(': ');
  if (i > 0) {
    const label = text.slice(0, i);
    let rest = text.slice(i + 2);
    let note = '';
    const nm = /^(.*?)\s+(\([^()]*\))$/.exec(rest);
    if (nm) { rest = nm[1]; note = nm[2]; }
    let unit = '';
    const um = /^(.*?)\s*(%| frame)$/.exec(rest);
    if (um) { rest = um[1]; unit = um[2].trim(); }
    let sign: '+' | '−' | undefined;
    if (rest.startsWith('+')) { sign = '+'; rest = rest.slice(1).trim(); }
    else if (rest.startsWith('−')) { sign = '−'; rest = rest.slice(1).trim(); }
    if (rest && isFormula(rest)) {
      return (
        <div className="cls-fline">
          <span className="cls-flabel">{label}</span>
          <span className="cls-fexpr">
            <Formula text={rest} sign={sign} />
            {unit && <span className="cls-funit">{unit === '%' ? '%' : ' ' + unit}</span>}
          </span>
          {note && (
            <span className="cls-fnote">
              <RichText text={note} />
            </span>
          )}
        </div>
      );
    }
  }
  return (
    <div className="cls-fline cls-ftext">
      <RichText text={text} />
    </div>
  );
}

/** stat grid: attribute headers, first row = starting value, second row = cap */
function StatsTable({ start, max }: { start: number[]; max: number[] }) {
  return (
    <table className="cls-statstbl">
      <thead>
        <tr>
          <th />
          {STAT_KEYS.map(k => (
            <th key={k} scope="col">
              {k}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        <tr>
          <th scope="row">Start</th>
          {STAT_KEYS.map((k, i) => (
            <td key={k}>{start[i]}</td>
          ))}
        </tr>
        <tr>
          <th scope="row">Cap</th>
          {STAT_KEYS.map((k, i) => (
            <td key={k}>{max[i]}</td>
          ))}
        </tr>
      </tbody>
    </table>
  );
}

function gearText(gear: string[]): string {
  const counts = new Map<string, number>();
  for (const g of gear) counts.set(g, (counts.get(g) ?? 0) + 1);
  return [...counts].map(([g, n]) => (n > 1 ? `${g} ×${n}` : g)).join(', ');
}

/** Comparison table: one column per subclass, one row per attribute in the same order for every class, so subclasses line up. */
function ClassMatrix({ band, baseN, dense }: { band: ClassInfo[]; baseN: number; dense: boolean }) {
  const hasGrim = band.some(c => c.damage.grim && c.damage.grim.length > 0);
  const cls = (c: ClassInfo) => (c.n === baseN ? 'base' : undefined);
  return (
    <div className="cls-mwrap">
      <table className={'cls-matrix' + (dense ? ' dense' : '')} style={{ minWidth: (dense ? 98 : 122) + band.length * (dense ? 206 : 218) }}>
        <colgroup>
          <col className="cls-col-lbl" />
          {band.map(c => (
            <col key={c.id} />
          ))}
        </colgroup>
        <thead>
          <tr>
            <th className="cls-corner" aria-label="Attribute" />
            {band.map(c => (
              <th key={c.id} scope="col" className={cls(c)}>
                <span className="cls-mname">{c.name}</span>
                {c.n === baseN && <span className="chip cat-OTHER">base class</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Description</th>
            {band.map(c => (
              <td key={c.id} className={cls(c)}>
                <p className="cls-mdesc">{c.desc}</p>
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">Stats</th>
            {band.map(c => (
              <td key={c.id} className={cls(c)}>
                <StatsTable start={c.start} max={c.max} />
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">Combat</th>
            {band.map(c => (
              <td key={c.id} className={cls(c)}>
                <div className="cls-combat">
                  <div>
                    <b>Max block</b> <RichText text={c.blockMelee} /> melee · <RichText text={c.blockRanged} /> arrows
                  </div>
                  <div>
                    <b>Inherent DR</b> <RichText text={c.dr} />
                  </div>
                  <div>
                    <b>Melee accuracy</b> +{c.toHit}
                  </div>
                </div>
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">
              Base damage
              <small>intended weapon first</small>
            </th>
            {band.map(c => (
              <td key={c.id} className={cls(c)}>
                <DamageBlock set={c.damage} />
              </td>
            ))}
          </tr>
          {hasGrim && (
            <tr className="cls-row-grim">
              <th scope="row">
                With trait Grim Deal
                <small>altered base damage</small>
              </th>
              {band.map(c => (
                <td key={c.id} className={cls(c)}>
                  {c.damage.grim && c.damage.grim.length > 0 ? <DamageList lines={c.damage.grim} /> : <span className="dim">—</span>}
                </td>
              ))}
            </tr>
          )}
          <tr>
            <th scope="row">
              Base life &amp; mana
              <small>bVIT / bMAG = base stats, no items</small>
            </th>
            {band.map(c => (
              <td key={c.id} className={cls(c)}>
                <VitalBlock life={c.life} mana={c.mana} />
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">
              Fury
              <small>class skill</small>
            </th>
            {band.map(c => (
              <td key={c.id} className={cls(c)}>
                <div className="cls-fury">
                  {c.fury.map((f, i) => (
                    <FuryLine key={i} text={f} />
                  ))}
                </div>
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">
              Innate skill
              <small>spell book, slot 0</small>
            </th>
            {band.map(c => {
              const s = c.skill ? SPELLS_BY_ID.get(c.skill) : undefined;
              return (
                <td key={c.id} className={cls(c)}>
                  {s ? (
                    <>
                      <span className="cls-skillname">{s.name}</span>
                      {s.desc && <span className="cls-skilldesc">{s.desc}</span>}
                    </>
                  ) : (
                    <span className="dim">—</span>
                  )}
                </td>
              );
            })}
          </tr>
          <tr>
            <th scope="row">Starting gear</th>
            {band.map(c => (
              <td key={c.id} className={cls(c)}>
                <div className="cls-gear">{gearText(c.gear)}</div>
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">Notes</th>
            {band.map(c => (
              <td key={c.id} className={cls(c)}>
                {c.notes && c.notes.length > 0 ? (
                  <ul className="cls-mnotes">
                    {c.notes.map((n, i) => (
                      <li key={i}>
                        <RichText text={n} />
                      </li>
                    ))}
                  </ul>
                ) : (
                  <span className="dim">—</span>
                )}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function EntryLinks({ entries }: { entries: Entry[] }) {
  return (
    <span className="cls-links">
      {entries.map(e => (
        <Link key={e.id} to={`/${e.kind}/${encodeURIComponent(e.id)}`} title={e.kind === 'synergy' ? 'Synergy' : 'Perk'}>
          {e.name}
        </Link>
      ))}
    </span>
  );
}

export default function ClassesPage() {
  const [sp, setSp] = useSearchParams();
  const raw = Number(sp.get('c') ?? '0');
  const gi = Number.isFinite(raw) ? Math.min(BASE_GROUPS.length - 1, Math.max(0, Math.trunc(raw))) : 0;

  useEffect(() => {
    document.title = 'Classes — The Hell 4 Perk Database';
  }, []);

  function select(i: number) {
    const next = new URLSearchParams(sp);
    if (i === 0) next.delete('c');
    else next.set('c', String(i));
    setSp(next, { replace: true });
  }

  const group = useMemo(() => CLASS_INFO.filter(c => c.group === gi), [gi]);
  const base = group[0];
  // full-width layout: every subclass of the base class in one row (Savage: all 8); centred 1240px layout: bands of 4
  const fullWidth = useFullWidth();
  const bands = useMemo(() => {
    if (fullWidth) return [group];
    const out: ClassInfo[][] = [];
    for (let i = 0; i < group.length; i += BAND) out.push(group.slice(i, i + BAND));
    return out;
  }, [group, fullWidth]);

  const groupBits = useMemo(() => group.reduce((a, c) => (a | (1 << c.n)) >>> 0, 0), [group]);
  const outsideBits = (~groupBits) & ALL;

  const { traits, traitTotal, perks, synergies, basePerkCount, baseSynCount } = useMemo(() => {
    const allTraits = Object.values(TRAITS);
    const traits = allTraits
      .filter((t): t is Trait & { mask: number } => t.mask != null && (t.mask & groupBits) !== 0 && (t.mask & outsideBits) === 0)
      .sort((a, b) => a.name.localeCompare(b.name));
    const traitTotal = allTraits.filter(t => t.mask != null && (t.mask & groupBits) !== 0).length;
    const exclusive = (e: Entry) => e.ranks.some(r => (r.mask & groupBits) !== 0) && e.ranks.every(r => (r.mask & outsideBits) === 0);
    const baseBit = 1 << base.n;
    return {
      traits,
      traitTotal,
      perks: PERKS.filter(exclusive),
      synergies: SYNERGIES.filter(exclusive),
      basePerkCount: PERKS.filter(e => e.ranks.some(r => (r.mask & baseBit) !== 0)).length,
      baseSynCount: SYNERGIES.filter(e => e.ranks.some(r => (r.mask & baseBit) !== 0)).length,
    };
  }, [groupBits, outsideBits, base.n]);

  return (
    <main className="wrap">
      <div className="detail">
        <div className="crumbs">
          <Link to="/">Browse</Link> › Classes
        </div>
        <div className="detail-head">
          <h2>Classes</h2>
          <span className="chip cat-OTHER">6 base classes</span>
          <span className="chip cat-OTHER">{CLASS_INFO.length} subclasses</span>
        </div>
        <p className="lead" style={{ fontSize: 14.5 }}>
          The six base classes and their subclasses, compiled from <code>FullPlayerClasses[]</code> (<code>th2_proposals.cpp</code>), the
          class texts in <code>thehell4.rc</code>, the base-damage chain of <code>CalcCharParams()</code> (<code>Item.cpp</code>) and the
          class life/mana chain of <code>LimitPlayerParams()</code> (<code>Player.cpp</code>).
        </p>
        <ul className="sp-rules">
          <li>
            <b>Layout:</b> subclasses of a base class are shown side by side with the same rows in the same order, so the columns can be
            compared directly: description, stats (starting value / cap), combat, base damage, base life &amp; mana, Fury, innate
            skill, starting gear, notes. In the <b>Full width</b> layout every subclass of a group sits in one row (all 8 Savages
            together); in the centred 1240px layout groups with more than four subclasses wrap into tables of four. Trait, game
            changer and perk names show a short description on hover and open their full entry on click.
          </li>
          <li>
            <b>Symbols:</b> <code>clvl</code> = character level, <code>CLVL</code> = character level in Fury / accuracy lines,{' '}
            <code>Perk(X)</code> = the value of the X perk (0 if not taken). <code>STR</code> / <code>DEX</code> in Base damage are
            the <b>current</b> stats — base + item bonuses + stat perks. <code>bVIT</code> / <code>bMAG</code> in Base life &amp;
            mana (and <code>bSTR</code> in the Berserker Fury line) are the <b>base</b> stats — the character's own numbers, without
            item or perk bonuses (source <code>BaseVitality</code> / <code>BaseMagic</code> / <code>BaseStrength</code>). All
            arithmetic is C++ integer arithmetic (divisions truncate).
          </li>
          <li>
            <b>Base damage</b> is the class part of the hit (weapon and item damage come on top). <code>STR</code> / <code>DEX</code>{' '}
            here are the current stats, so +STR / +DEX on gear already counts. Weapon cases are listed in the
            class's own order — intended weapon first, secondary weapons next, <em>any other weapon</em> last. Every alteration is
            its own line: the plain formula first, then the formula with a trait, game changer or perk. When several could apply, the
            first matching line is the one the game uses. Labels follow the source item codes: <em>bow</em> covers bows and
            crossbows (<code>IC_3_BOW</code>), <em>mace</em> = blunt weapons (maces, hammers, clubs), <em>axe</em> = axes and
            polearms, <em>mallet</em> = throwing hammers, <em>knife</em> = throwing knives / shuriken; <em>left hand</em> is the
            main hand.
          </li>
          <li>
            <b>
              With trait <Term kind="trait" name="Grim Deal" />
            </b>{' '}
            is a separate row: Grim Deal drops the <Term kind="trait" name="Ranger" /> bonus on the Warrior's bow base damage and
            reduces the bow base damage of Archer, Scout and Sharpshooter by <code>CLVL / 3</code>%. For every other class it does not
            change base damage (its AC, life %, mana %, HP regen, DFE, stun threshold and offensive-spell penalties apply elsewhere).
          </li>
          <li>
            <b>Combat:</b> max block = class cap on block chance (melee · arrows — a shield or the right weapon still has to be
            equipped); inherent DR = damage reduction vs spells and arrows (<code>AddDamageReduction()</code>); melee accuracy =
            class bonus in <code>CalcPvM_MeleeHitChance()</code>.
          </li>
          <li>
            <b>Base life / mana</b> come from <code>LimitPlayerParams()</code> and use the base stats only: <code>bVIT</code> /{' '}
            <code>bMAG</code> are the character's own Vitality / Magic, without item bonuses. The default formula is listed first,
            then the variants with a trait or game changer (same check order). Item <code>+VIT</code> / <code>+MAG</code> is added
            separately, 1 life / mana per point (+% with the <Term kind="perk" name="Will to Endure" /> synergy; Classic: ×2
            Warrior life, Mage mana; ×1.5 Archer life and mana). Flat +life / +mana from items, perks and traits is added on top, and % life /
            mana bonuses multiply only this base pool. After the class formula, trait <Term kind="trait" name="Giant" /> adds{' '}
            <code>bVIT</code> to life and trait <Term kind="trait" name="Fear the Reaper" /> sets base life to 50. <b>Fury</b> is
            the class skill <code>PS_22_FURY</code>: lasts 30 + CLVL / 5 s (+10 + CLVL / 6 s with the Fury duration effect, + s per
            Perk(Rampage)).
          </li>
          <li>
            <b>Innate skill</b> is the free spell-book slot 0 from <code>LearnedSpells()</code>: subclasses inherit the base class
            skill (Iron Maiden and Gladiatrix get Item Repair instead). Trait <Term kind="trait" name="Mamluk" /> → Item Repair,{' '}
            <Term kind="trait" name="Paladin" /> → Mana Shield, <Term kind="trait" name="Warlord" /> → Lesser Summon,{' '}
            <Term kind="trait" name="Hydramancer" /> → Hydra; game changer <Term kind="gc" name="Night Kin" /> or{' '}
            <Term kind="gc" name="Terminator" /> → Seeing.
          </li>
        </ul>

        <div className="seg cls-tabs" role="tablist" aria-label="Base class">
          {BASE_GROUPS.map((g, i) => (
            <button key={g.name} type="button" className={i === gi ? 'on' : ''} onClick={() => select(i)}>
              {g.name}
            </button>
          ))}
        </div>

        <h3 className="cls-title">{base.name}</h3>
        {base.tagline && <p className="cls-tagline">{base.tagline}</p>}

        <section className="cls-matrices" aria-label={`${base.name} subclasses`}>
          {bands.map((band, i) => (
            <ClassMatrix key={i} band={band} baseN={base.n} dense={band.length > BAND} />
          ))}
        </section>

        <h3 className="section-title">Traits exclusive to {base.name}</h3>
        <p className="cls-hint">
          {traitTotal} traits are open to the {base.name} group in total; these {traits.length} can be taken only by classes of this
          group (chosen at character creation).
        </p>
        <div className="table-wrap">
          <table className="traits">
            <thead>
              <tr>
                <th>Trait</th>
                <th>Benefit</th>
                <th>Penalty</th>
                <th>Available to</th>
              </tr>
            </thead>
            <tbody>
              {traits.map(t => (
                <tr key={t.id}>
                  <td>{t.name}</td>
                  <td className="good">{t.benefit || '—'}</td>
                  <td className="bad">{t.penalty || '—'}</td>
                  <td>{CLASSES.filter((_, i) => (groupBits & (1 << i)) !== 0 && (t.mask & (1 << i)) !== 0).join(', ')}</td>
                </tr>
              ))}
              {traits.length === 0 && (
                <tr>
                  <td colSpan={4} className="dim">
                    No traits are exclusive to this class group.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <h3 className="section-title">Perks &amp; synergies exclusive to {base.name}</h3>
        <p className="cls-hint">
          The base {base.name} class itself can take {basePerkCount} of {PERKS.length} perks and {baseSynCount} of {SYNERGIES.length}{' '}
          synergies. The entries below are open to at least one {base.name} subclass and to no class outside the group.
        </p>
        <div className="cls-lists">
          <div className="cls-list-box">
            <div className="cls-lbl">Perks ({perks.length})</div>
            <EntryLinks entries={perks} />
          </div>
          <div className="cls-list-box">
            <div className="cls-lbl">Synergies ({synergies.length})</div>
            <EntryLinks entries={synergies} />
          </div>
        </div>
      </div>
    </main>
  );
}
