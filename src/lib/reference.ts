import { BY_ID, CLASSES, CLASS_INFO } from './data';
import type { Spell } from '../types';

/**
 * Reference-caster damage for the Spells table.
 *
 * One fixed reference build per Mage-family class — no perk permutations — evaluated with
 * the same pipeline the Spells page describes (Missile.cpp GetDamageOfPlayerSpell + the
 * "after the roll" bonuses):
 *
 *  - reference class by element: base Mage for the shared spells, Elementalist for Cold
 *    spells (Cold spells are Elementalist-only) and Warlock for Acid spells (Warlock-only);
 *  - no trait, no game changer, no item bonuses;
 *  - all 5 stat points per level go into Magic, plus the Gain Magic perk at the highest
 *    rank the class can take at that clvl;
 *  - the spell is raised to the highest book-learned level the current Magic and clvl allow
 *    (book rule: MAG >= RequiredMagic + 20 per level already learned, clvl >= 3 * slvl / 2
 *    from slvl 3, book level capped at 2 * clvl / 3 + 3), then Spell Mastery (Mage-only)
 *    adds its ranks;
 *  - expected damage perks: the spell element's Mastery + the Spell Power synergy (where the
 *    class can take them), each at the highest rank allowed by clvl, class mask and base-stat
 *    minimums;
 *  - Fire / Lightning / Arcane values include the x4 compensation multiplier; Cold / Acid do
 *    not. Monster resistance, crits, items, quenching, Fury and other perks are not modelled.
 *
 * Every number is computed with C++ integer semantics (integer division truncates), directly
 * from the formula lines stored in perks.json.
 */

export const REF_LEVELS = [1, 20, 40, 60, 80, 100, 150] as const;

export type RefClassName = 'Mage' | 'Elementalist' | 'Warlock';
export const REF_CLASSES: RefClassName[] = ['Mage', 'Elementalist', 'Warlock'];
/** `default` picks, per spell, the reference class with the highest damage potential */
export type RefSelection = 'default' | RefClassName;

/** stat points gained per level-up (Player.cpp NextPlayerLevel: default_points = 5) */
const STAT_POINTS_PER_LEVEL = 5;
/** SpellLevelBookMax in normal games (SpellLevelMax = 200 clamps the final slvl) */
const BOOK_LEVEL_MAX = 100;
const SPELL_LEVEL_MAX = 200;

const MASTERY_PERK: Record<string, string> = {
  Fire: 'PERK_FIRE_MASTERY',
  Lightning: 'PERK_LIGHTNING_MASTERY',
  Arcane: 'PERK_ARCANE_MASTERY',
  Physical: 'PERK_MAGIC_MASTERY',
  Cold: 'PERK_COLD_MASTERY',
  Acid: 'PERK_ACID_MASTERY',
};
const MFL_ELEMENTS = new Set(['Fire', 'Lightning', 'Arcane']);

interface RefClassDef {
  name: RefClassName;
  /** class index in CLASSES (bit position of the class mask) */
  n: number;
  bit: number;
  /** base stats [STR, MAG, DEX, VIT] — every level-up point goes into Magic */
  start: number[];
}

function classDef(name: RefClassName): RefClassDef {
  const n = CLASSES.indexOf(name);
  const start = CLASS_INFO.find(c => c.n === n)?.start ?? [10, 30, 10, 15];
  return { name, n, bit: 1 << n, start };
}
const CLASS_DEF: Record<RefClassName, RefClassDef> = {
  Mage: classDef('Mage'),
  Elementalist: classDef('Elementalist'),
  Warlock: classDef('Warlock'),
};

/** Cold spells are Elementalist-only and Acid spells Warlock-only (Spells.cpp RequiredClassMask); the rest use the base Mage. */
export function referenceClassFor(element: string): RefClassName {
  if (element === 'Cold') return 'Elementalist';
  if (element === 'Acid') return 'Warlock';
  return 'Mage';
}

/**
 * Highest rank value of a perk / synergy that the given class can take at `level` (0 = none).
 * Rank stat minimums are checked against base stats (Perks.cpp: BaseMagic — Gain Magic does not count).
 */
function classRankValue(cls: RefClassDef, id: string, level: number, baseMagic: number): number {
  const entry = BY_ID.get(id);
  if (!entry) return 0;
  let value = 0;
  for (const r of entry.ranks) {
    if (
      r.clvl <= level &&
      (r.mask & cls.bit) !== 0 &&
      r.s <= cls.start[0] &&
      r.m <= baseMagic &&
      r.d <= cls.start[2] &&
      r.v <= cls.start[3]
    ) {
      value = r.values[0] ?? 0;
    }
  }
  return value;
}

export interface RefProfile {
  className: RefClassName;
  level: number;
  /** base Magic: start 30 + 5 per level */
  baseMagic: number;
  /** Gain Magic perk bonus */
  gainMagic: number;
  /** current Magic = baseMagic + gainMagic */
  magic: number;
  /** Spell Mastery ranks (extra levels for every learned spell; Mage-only perk) */
  spellMastery: number;
  /** Spell Power synergy % (not available to Elementalist) */
  spellPower: number;
  /** element mastery % the class can train at this level (0 = none available) */
  mastery: Record<string, number>;
}

function buildProfile(cls: RefClassDef, level: number): RefProfile {
  const baseMagic = cls.start[1] + STAT_POINTS_PER_LEVEL * (level - 1);
  const gainMagic = classRankValue(cls, 'PERK_GAIN_MAGIC', level, baseMagic);
  const mastery: Record<string, number> = {};
  for (const [el, id] of Object.entries(MASTERY_PERK)) mastery[el] = classRankValue(cls, id, level, baseMagic);
  return {
    className: cls.name,
    level,
    baseMagic,
    gainMagic,
    magic: baseMagic + gainMagic,
    spellMastery: classRankValue(cls, 'PERK_SPELL_MASTERY', level, baseMagic),
    spellPower: classRankValue(cls, 'SYNERGY_SPELL_POWER', level, baseMagic),
    mastery,
  };
}

/** Reference build stats and expected perks per class at each milestone level */
export const REF_PROFILES: Record<RefClassName, RefProfile[]> = {
  Mage: REF_LEVELS.map(level => buildProfile(CLASS_DEF.Mage, level)),
  Elementalist: REF_LEVELS.map(level => buildProfile(CLASS_DEF.Elementalist, level)),
  Warlock: REF_LEVELS.map(level => buildProfile(CLASS_DEF.Warlock, level)),
};

/** Spell-damage bonus (percent) the reference caster gets for an element (Missile.cpp masteries block) */
function damageBoost(element: string, p: RefProfile): number {
  if (element === 'Cold') return p.mastery.Cold ?? 0; // cold: Cold Mastery only
  if (element === 'Holy') return p.spellPower; // holy: no mastery, Spell Power (+ Paladin-only perks)
  return (p.mastery[element] ?? 0) + p.spellPower; // Fire / Lightning / Arcane / Physical / Acid
}

/* -------------------------------------------------------------------------- */
/* Integer formula evaluator for the formula lines in perks.json              */
/* -------------------------------------------------------------------------- */

/** C++ arithmetic: + - * / (integer division truncates toward zero) and parentheses */
function evalExpr(src: string, vars: Record<string, number>): number {
  const toks = src.replace(/−/g, '-').match(/\d+|[A-Za-z_][A-Za-z0-9_]*|[()+\-*/]/g) ?? [];
  let i = 0;
  const primary = (): number => {
    const t = toks[i++];
    if (t === undefined) throw new Error('unexpected end of expression');
    if (t === '(') {
      const v = expr();
      if (toks[i] !== ')') throw new Error('missing )');
      i++;
      return v;
    }
    if (t === '-') return -primary();
    if (/^\d+$/.test(t)) return Number(t);
    if (!(t in vars)) throw new Error('unknown symbol ' + t);
    return vars[t];
  };
  const term = (): number => {
    let v = primary();
    while (toks[i] === '*' || toks[i] === '/') {
      const op = toks[i++];
      const r = primary();
      v = op === '*' ? v * r : Math.trunc(v / r);
    }
    return v;
  };
  const expr = (): number => {
    let v = term();
    while (toks[i] === '+' || toks[i] === '-') {
      const op = toks[i++];
      const r = term();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  };
  const v = expr();
  if (i !== toks.length) throw new Error('trailing tokens in ' + src);
  return v;
}

/**
 * Whether an `if <cond>: …` formula line applies to the reference class
 * (no traits, no game changers). Handles plain class lists like `Templar`
 * and `Mage, Elementalist, … and not trait Mamluk`.
 */
function conditionMatches(cond: string, className: RefClassName): boolean {
  const s = cond.trim();
  if (/^not trait /.test(s)) return true; // the reference casters have no traits
  if (/^trait /.test(s)) return false;
  if (/game changer/i.test(s)) return false;
  const m = s.match(/^(.*?)(?:\s+and\s+(not\s+)?trait\s+([A-Za-z_]+))?$/);
  if (!m) return false;
  const [, classes, neg, trait] = m;
  if (trait && !neg) return false;
  return new RegExp(`\\b${className}\\b`).test(classes);
}

/** Evaluate the `min` / `max` statements of a spell's std formula for the given symbols. */
function evalDamageFormula(
  spell: Spell,
  vars: { MAG: number; clvl: number; slvl: number; VIT: number },
  className: RefClassName,
): { min: number; max: number } | null {
  const stmts: string[] = [];
  for (const raw of spell.formula.std) {
    const line = raw.trim();
    if (!line) continue;
    if (/^if /.test(line)) {
      const colon = line.indexOf(':');
      if (colon < 0) return null;
      if (!conditionMatches(line.slice(3, colon), className)) continue;
      for (const part of line.slice(colon + 1).split(';')) if (part.trim()) stmts.push(part.trim());
    } else {
      for (const part of line.split(';')) if (part.trim()) stmts.push(part.trim());
    }
  }
  let min = 0;
  let max = 0;
  try {
    for (const st of stmts) {
      let m = st.match(/^(min|max)\s*=\s*(.+)$/);
      if (m) {
        const v = evalExpr(m[2], { ...vars, min, max });
        if (m[1] === 'min') min = v;
        else max = v;
        continue;
      }
      m = st.match(/^(min|max)\s*(\+=|-=|\*=|\/=)\s*(.+)$/);
      if (!m) return null;
      const cur = m[1] === 'min' ? min : max;
      const v = evalExpr(m[3], { ...vars, min, max });
      const nv = m[2] === '+=' ? cur + v : m[2] === '-=' ? cur - v : m[2] === '*=' ? cur * v : Math.trunc(cur / v);
      if (m[1] === 'min') min = nv;
      else max = nv;
    }
  } catch {
    return null;
  }
  return { min, max };
}

/** Highest spell level book-learnable by this class with this Magic at this clvl (0 = cannot learn yet). */
function maxBookLevel(spell: Spell, level: number, magic: number, cls: RefClassDef): number {
  if (spell.bookQlvl < 0 || (spell.mask & cls.bit) === 0 || spell.reqMagic < 0) return 0;
  const bookCap = Math.min(Math.trunc((2 * level) / 3) + 3, BOOK_LEVEL_MAX);
  let s = 0;
  while (s < bookCap) {
    // reading a book that raises the spell from s to s + 1
    const needMagic = spell.reqMagic + 20 * s;
    const needClvl = Math.max(spell.reqClvl, s >= 3 ? Math.trunc((3 * s) / 2) : 0);
    if (magic < needMagic || level < needClvl) break;
    s++;
  }
  return s;
}

/* -------------------------------------------------------------------------- */
/* Public result                                                              */
/* -------------------------------------------------------------------------- */

export interface RefValue {
  level: number;
  className: RefClassName;
  magic: number;
  /** book-learned spell level */
  bookLevel: number;
  /** effective spell level (book level + Spell Mastery) */
  slvl: number;
  /** total +% spell damage (element mastery + Spell Power) */
  boost: number;
  /** element mastery part of `boost` */
  masteryBoost: number;
  /** spell book range after the +% bonus, before the x4 MFL multiplier */
  min: number;
  max: number;
  /** effective range before monster resistance (x4 included for Fire / Lightning / Arcane) */
  effMin: number;
  effMax: number;
  effAvg: number;
}

export type RefResult =
  | { status: 'ok'; className: RefClassName; factor: number; perSecond: boolean; values: (RefValue | null)[] }
  | { status: 'na'; reason: string };

/** Spells whose GetDamageOfPlayerSpell() numbers are not a player damage value */
const NOT_DAMAGE = new Set(['PS_21_GOLEM']); // summon: min/max are golem stats, not a hit
/** Warlocks cannot learn Holy spells (Item.cpp CheckItemReq / BookSpellSkip and the Warlock class description) */
const WARLOCK_BANNED = new Set(['PS_31_HOLY_BOLT', 'PS_39_HOLY_NOVA']);

const classCache = new Map<string, RefResult>();

/** Reference damage for one fixed class; `na` when that class cannot cast the spell. */
export function referenceDamageForClass(spell: Spell, className: RefClassName): RefResult {
  const key = spell.id + ':' + className;
  const cached = classCache.get(key);
  if (cached) return cached;

  const cls = CLASS_DEF[className];
  let result: RefResult;
  if (NOT_DAMAGE.has(spell.id)) {
    result = { status: 'na', reason: 'Summon — no direct damage value' };
  } else if (spell.formula.kind !== 'damage' && spell.formula.kind !== 'dps') {
    result = { status: 'na', reason: '' };
  } else if ((spell.mask & cls.bit) === 0) {
    result = { status: 'na', reason: `Not available to ${className}` };
  } else if (className === 'Warlock' && WARLOCK_BANNED.has(spell.id)) {
    result = { status: 'na', reason: 'Warlocks cannot learn Holy spells' };
  } else if (spell.bookQlvl < 0) {
    result = { status: 'na', reason: 'Not learned from a spell book' };
  } else {
    const factor = MFL_ELEMENTS.has(spell.element) ? 4 : 1;
    const values = REF_PROFILES[cls.name].map(p => {
      const bookLevel = maxBookLevel(spell, p.level, p.magic, cls);
      if (bookLevel <= 0) return null;
      const slvl = Math.min(bookLevel + p.spellMastery, SPELL_LEVEL_MAX);
      const base = evalDamageFormula(spell, { MAG: p.magic, clvl: p.level, slvl, VIT: 0 }, cls.name);
      if (!base || base.min < 0 || base.max < 0) return null;
      const masteryBoost = spell.element === 'Holy' ? 0 : (p.mastery[spell.element] ?? 0);
      const boost = damageBoost(spell.element, p);
      const min = base.min + Math.trunc((base.min * boost) / 100);
      const max = base.max + Math.trunc((base.max * boost) / 100);
      const effMin = min * factor;
      const effMax = max * factor;
      return {
        level: p.level,
        className: cls.name,
        magic: p.magic,
        bookLevel,
        slvl,
        boost,
        masteryBoost,
        min,
        max,
        effMin,
        effMax,
        effAvg: Math.round((effMin + effMax) / 2),
      };
    });
    result = values.some(Boolean)
      ? { status: 'ok', className: cls.name, factor, perSecond: spell.formula.kind === 'dps', values }
      : { status: 'na', reason: 'No numeric damage range for this spell' };
  }

  classCache.set(key, result);
  return result;
}

/** Damage potential of a class for a spell: its effective average damage at the highest milestone level (clvl 150). */
function potentialScore(res: Extract<RefResult, { status: 'ok' }>): number {
  let last = 0;
  for (const v of res.values) if (v) last = v.effAvg;
  return last;
}

/** Class with the highest reference damage potential for this spell among those that can learn it (null = none). */
export function defaultReferenceClass(spell: Spell): RefClassName | null {
  let best: RefClassName | null = null;
  let bestScore = -1;
  for (const c of REF_CLASSES) {
    const r = referenceDamageForClass(spell, c);
    if (r.status !== 'ok') continue;
    const score = potentialScore(r);
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
}

const defaultCache = new Map<string, RefResult>();

/** Reference damage for the requested class, or the best class for the spell when selection is `default`. */
export function referenceDamage(spell: Spell, selection: RefSelection = 'default'): RefResult {
  if (selection !== 'default') return referenceDamageForClass(spell, selection);
  const cached = defaultCache.get(spell.id);
  if (cached) return cached;
  const best = defaultReferenceClass(spell);
  const result = referenceDamageForClass(spell, best ?? referenceClassFor(spell.element));
  defaultCache.set(spell.id, result);
  return result;
}
