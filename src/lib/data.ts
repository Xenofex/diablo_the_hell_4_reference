import raw from '../data/perks.json';
import type { Category, ClassFilter, ClassGroup, ClassInfo, Entry, EntryKind, GameChanger, Rank, ReverseRef, Spell, Trait } from '../types';

export const ALL = 0x7fffffff;
export const VERSION: string = raw.version;
export const CLASSES: string[] = raw.classes;

export const GROUPS: ClassGroup[] = raw.groups.map(g => ({
  ...g,
  bits: g.members.reduce((a, m) => (a | (1 << m)) >>> 0, 0),
}));

/** Base class -> subclass indices + index of its GROUPS entry */
export const BASE_GROUPS = [
  { name: 'Warrior', idx: [0, 1, 2, 3], gi: 0 },
  { name: 'Archer', idx: [4, 5, 6, 7], gi: 1 },
  { name: 'Mage', idx: [8, 9, 10, 11, 12, 13], gi: 2 },
  { name: 'Monk', idx: [14, 15, 16, 17], gi: 3 },
  { name: 'Rogue', idx: [18, 19, 20, 21, 22], gi: 4 },
  { name: 'Savage', idx: [23, 24, 25, 26, 27, 28, 29, 30], gi: 5 },
];

export const CAT_LABEL: Record<Category, string> = {
  DEFENSIVE: 'Defensive',
  OFFENSIVE: 'Offensive',
  UTILITY: 'Utility',
  SYNERGY: 'Synergy',
  OTHER: 'Other',
};
export const CAT_ORDER: Category[] = ['DEFENSIVE', 'OFFENSIVE', 'UTILITY', 'OTHER'];

interface RawRank {
  clvl: number;
  mask: number;
  perkReq: (string | number)[];
  spellReq: (string | number)[];
  s: number;
  d: number;
  m: number;
  v: number;
  values: number[];
}
interface RawEntry {
  id: string;
  name: string;
  desc: string;
  cat: Category;
  avail: string;
  traits: string[];
  gcReq?: string[];
  gcBan?: string[];
  note?: string;
  ranks: RawRank[];
}

function toPairs(arr: (string | number)[]): { id: string; level: number }[] {
  const out: { id: string; level: number }[] = [];
  for (let i = 0; i + 1 < arr.length; i += 2) out.push({ id: String(arr[i]), level: Number(arr[i + 1]) });
  return out;
}
function normalizeRank(r: RawRank): Rank {
  return {
    clvl: r.clvl,
    mask: r.mask,
    perkReqs: toPairs(r.perkReq),
    spellReqs: toPairs(r.spellReq),
    s: r.s,
    d: r.d,
    m: r.m,
    v: r.v,
    values: r.values,
  };
}
function normalizeEntry(e: RawEntry, kind: EntryKind): Entry {
  return { ...e, gcReq: e.gcReq ?? [], gcBan: e.gcBan ?? [], kind, ranks: e.ranks.map(normalizeRank) };
}

export const PERKS: Entry[] = (raw.perks as RawEntry[]).map(e => normalizeEntry(e, 'perk'));
export const SYNERGIES: Entry[] = (raw.synergies as RawEntry[]).map(e => normalizeEntry(e, 'synergy'));
export const ALL_ENTRIES: Entry[] = [...PERKS, ...SYNERGIES];
export const TOTAL = ALL_ENTRIES.length;

export const BY_ID: Map<string, Entry> = new Map(ALL_ENTRIES.map(e => [e.id, e]));
export const TRAITS: Record<string, Trait> = raw.traits as Record<string, Trait>;
export const GAME_CHANGERS: GameChanger[] = ((raw as { gameChangers?: GameChanger[] }).gameChangers ?? []);
export const GC_BY_ID: Map<string, GameChanger> = new Map(GAME_CHANGERS.map(g => [g.id, g]));

/** Spells (Spells.cpp + GetDamageOfPlayerSpell()) ordered by PS_ enum value */
export const SPELLS: Spell[] = ((raw as { spells?: Spell[] }).spells ?? []).slice().sort((a, b) => a.n - b.n);
export const SPELLS_BY_ID: Map<string, Spell> = new Map(SPELLS.map(s => [s.id, s]));
/** Damage types in display order */
export const SPELL_ELEMENTS = ['Fire', 'Lightning', 'Arcane', 'Acid', 'Holy', 'Cold', 'Physical', 'None'];

/** Per-subclass overview (31 entries, aligned with CLASSES) */
export const CLASS_INFO: ClassInfo[] = ((raw as { classInfo?: ClassInfo[] }).classInfo ?? []).slice().sort((a, b) => a.n - b.n);

/** Game changer id -> entries whose availability rule requires it ("game changer X") */
export const GC_REQ_BY: Map<string, Entry[]> = (() => {
  const map = new Map<string, Entry[]>();
  for (const e of ALL_ENTRIES) for (const id of e.gcReq) {
    let arr = map.get(id);
    if (!arr) map.set(id, (arr = []));
    arr.push(e);
  }
  return map;
})();

/** Game changer id -> entries whose availability rule forbids it ("not game changer X") */
export const GC_BAN_BY: Map<string, Entry[]> = (() => {
  const map = new Map<string, Entry[]>();
  for (const e of ALL_ENTRIES) for (const id of e.gcBan) {
    let arr = map.get(id);
    if (!arr) map.set(id, (arr = []));
    arr.push(e);
  }
  return map;
})();

/** Reverse dependency index: entry id -> list of entries that require it */
export const REQUIRED_BY: Map<string, ReverseRef[]> = (() => {
  const map = new Map<string, ReverseRef[]>();
  for (const e of ALL_ENTRIES) {
    e.ranks.forEach((r, idx) => {
      for (const req of r.perkReqs) {
        let arr = map.get(req.id);
        if (!arr) map.set(req.id, (arr = []));
        arr.push({ fromId: e.id, kind: e.kind, rank: idx + 1, clvl: r.clvl, needs: req.level });
      }
    });
  }
  return map;
})();

/** Trait id -> number of availability rules that mention it */
export const TRAIT_USE: Map<string, number> = (() => {
  const map = new Map<string, number>();
  for (const e of ALL_ENTRIES) for (const t of e.traits) map.set(t, (map.get(t) ?? 0) + 1);
  return map;
})();

export function classFilter(id: string): ClassFilter {
  if (id === 'all') return { bit: null, mask: ALL, label: 'All classes', id: 'all' };
  if (id.startsWith('g')) {
    const g = GROUPS[Number(id.slice(1))];
    if (g) return { bit: null, mask: g.bits, label: g.label, id };
  }
  const ci = Number(id);
  if (Number.isInteger(ci) && ci >= 0 && ci < CLASSES.length) {
    const bit = (1 << ci) >>> 0;
    return { bit, mask: bit, label: CLASSES[ci], id };
  }
  return { bit: null, mask: ALL, label: 'All classes', id: 'all' };
}

export function isValidClassId(id: string): boolean {
  if (id === 'all') return true;
  if (/^g[0-5]$/.test(id)) return true;
  return /^\d+$/.test(id) && Number(id) >= 0 && Number(id) < CLASSES.length;
}

/** Highest rank index available at clvl (and class, when a single class is selected). -1 if none. */
export function bestRank(e: Entry, clvl: number | null, cf: ClassFilter): number {
  if (clvl == null) return -1;
  let best = -1;
  for (let i = 0; i < e.ranks.length; i++) {
    const r = e.ranks[i];
    if (r.clvl <= clvl && (cf.bit == null || (r.mask & cf.bit) !== 0)) best = i;
  }
  return best;
}

export interface ClassCoverage {
  total: number;
  /** per class index: how many ranks allow the class, and the first/last such rank index (-1 = none) */
  count: number[];
  first: number[];
  last: number[];
}
const coverageCache = new WeakMap<Entry, ClassCoverage>();
/** Per-class availability across all ranks of an entry (used by the browse matrix) */
export function classCoverage(e: Entry): ClassCoverage {
  let cov = coverageCache.get(e);
  if (!cov) {
    const count = new Array<number>(CLASSES.length).fill(0);
    const first = new Array<number>(CLASSES.length).fill(-1);
    const last = new Array<number>(CLASSES.length).fill(-1);
    e.ranks.forEach((r, i) => {
      for (let c = 0; c < CLASSES.length; c++) {
        if (r.mask & (1 << c)) {
          count[c]++;
          if (first[c] < 0) first[c] = i;
          last[c] = i;
        }
      }
    });
    cov = { total: e.ranks.length, count, first, last };
    coverageCache.set(e, cov);
  }
  return cov;
}
