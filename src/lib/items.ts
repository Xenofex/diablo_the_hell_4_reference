/**
 * items.ts — app-side access to the generated item database (src/data/items.json), URL state for the item pages,
 * slugs and display formatting helpers. Pure evaluation logic lives in drops.ts.
 */
import raw from '../data/items.json';
import type { AffixRow, DifficultyInfo, ItemRow, ItemsConst, ItemsData, ItemsEnums, MonsterRow, UniqueRow } from '../types';
import { GROUPS, classFilter, isValidClassId } from './classes';
import { EXILE_MASK, SOURCE_KEYS, classGate } from './drops';

export const ITEMS_DATA = raw as unknown as ItemsData;
export const ITEMS: ItemRow[] = ITEMS_DATA.items;
export const ITEMS_BY_ID: Map<number, ItemRow> = new Map(ITEMS.map(i => [i.id, i]));
export const MONSTERS: MonsterRow[] = ITEMS_DATA.monsters;
export const AFFIXES: AffixRow[] = ITEMS_DATA.affixes;
export const UNIQUES: UniqueRow[] = ITEMS_DATA.uniques ?? [];
export const ITEM_CONSTS: ItemsConst = ITEMS_DATA.const;
export const ITEM_ENUMS: ItemsEnums = ITEMS_DATA.enums;
export const DIFFICULTIES: DifficultyInfo[] = ITEMS_DATA.difficulties;
export const ITEMS_VERSION: string = ITEMS_DATA.version;

/** Unique rows that share a base's uniqLine (SelectRandomUnique matches uniqLine, not baseId), optionally filtered. */
export function uniquesForLine(line: number, uniques: UniqueRow[] = UNIQUES): UniqueRow[] {
  if (!line) return [];
  return uniques.filter(u => u.line === line);
}

/* ====================================================================== */
/* URLs & slugs                                                            */
/* ====================================================================== */
function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
export const ITEM_SLUGS: Map<string, ItemRow> = new Map();
export const ITEM_SLUG_BY_ID: Map<number, string> = new Map();
for (const it of ITEMS) {
  let slug = slugify(it.n) || String(it.id);
  if (ITEM_SLUGS.has(slug)) slug = `${slug}-${it.id}`;
  ITEM_SLUGS.set(slug, it);
  ITEM_SLUG_BY_ID.set(it.id, slug);
}
export function findItem(idOrSlug: string): ItemRow | undefined {
  if (/^\d+$/.test(idOrSlug)) return ITEMS_BY_ID.get(Number(idOrSlug));
  return ITEM_SLUGS.get(idOrSlug.toLowerCase());
}
export function itemSlug(item: ItemRow): string {
  return ITEM_SLUG_BY_ID.get(item.id) ?? String(item.id);
}

/* ====================================================================== */
/* Items browser filters <-> URL params (stateless)                        */
/* ====================================================================== */
export function itemHref(item: ItemRow): string {
  return `/item/${itemSlug(item)}`;
}

export type ItemSort = 'id' | 'il' | 'name' | 'dmg';

/** One option of the combined type filter: a set of ITEM_CODE values (body armor = light / mid / heavy). */
export interface ItemTypeOption {
  id: string;
  label: string;
  codes: number[];
}
export interface ItemTypeGroup {
  label: string;
  options: ItemTypeOption[];
}
/** Grouped code filter used by the items page (only options with rows are offered). */
export const ITEM_TYPE_GROUPS: ItemTypeGroup[] = [
  {
    label: 'Weapons',
    options: [
      { id: 'sword', label: 'Sword', codes: [1] },
      { id: 'mace', label: 'Mace / hammer', codes: [4] },
      { id: 'axe', label: 'Axe', codes: [2] },
      { id: 'bow', label: 'Bow', codes: [3] },
      { id: 'staff', label: 'Staff', codes: [10] },
      { id: 'knife', label: 'Knife', codes: [21] },
      { id: 'mallet', label: 'Mallet', codes: [22] },
      { id: 'claw', label: 'Claw', codes: [20] },
      { id: 'pistol', label: 'Pistol', codes: [23] },
      { id: 'trap', label: 'Trap', codes: [19] },
      { id: 'flask', label: 'Flask', codes: [18] },
    ],
  },
  {
    label: 'Armor',
    options: [
      { id: 'helm', label: 'Helm', codes: [7] },
      { id: 'body', label: 'Body armor', codes: [6, 8, 9] },
      { id: 'shield', label: 'Shield', codes: [5] },
      { id: 'gloves', label: 'Gloves', codes: [15] },
      { id: 'boots', label: 'Boots', codes: [16] },
      { id: 'belt', label: 'Belt', codes: [17] },
    ],
  },
  {
    label: 'Jewelry',
    options: [
      { id: 'ring', label: 'Ring', codes: [12] },
      { id: 'amulet', label: 'Amulet', codes: [13] },
    ],
  },
  {
    label: 'Other',
    options: [
      { id: 'other', label: 'Potions, books, relics & misc', codes: [0] },
      { id: 'gold', label: 'Gold', codes: [11] },
      { id: 'ear', label: 'Ear', codes: [14] },
    ],
  },
];
const TYPE_OPTION_BY_ID: Map<string, ItemTypeOption> = new Map(ITEM_TYPE_GROUPS.flatMap(g => g.options.map(o => [o.id, o])));
const TYPE_OPTION_BY_CODE: Map<number, ItemTypeOption> = new Map(ITEM_TYPE_GROUPS.flatMap(g => g.options.flatMap(o => o.codes.map(c => [c, o] as [number, ItemTypeOption]))));
export function isItemTypeId(id: string): boolean {
  return TYPE_OPTION_BY_ID.has(id);
}
export function itemTypeOption(item: ItemRow): ItemTypeOption | undefined {
  return TYPE_OPTION_BY_CODE.get(item.code);
}
export function itemTypeOptionLabel(item: ItemRow): string {
  return itemTypeOption(item)?.label ?? itemCodeLabel(item);
}
/** Does the base match a type option id ('' = all)? */
export function matchesTypeOption(item: ItemRow, typeId: string): boolean {
  if (!typeId) return true;
  const opt = TYPE_OPTION_BY_ID.get(typeId);
  return !!opt && opt.codes.includes(item.code);
}

/**
 * Class availability used by the regular class filter: a single subclass uses classGate (mask bit + Exiles);
 * a whole base-class group ('g0'..'g5') matches any subclass in the group; 'all' matches everything.
 */
export function classFilterAvailable(item: ItemRow, clsId: string): boolean {
  if (/^\d+$/.test(clsId)) return classGate(item, Number(clsId));
  const cf = classFilter(clsId);
  if (cf.id.startsWith('g')) {
    const g = GROUPS[Number(cf.id.slice(1))];
    if (g) return g.members.some(m => classGate(item, m));
  }
  return true;
}

export interface ItemFilters {
  q: string;
  /** 'all' | 'g0'..'g5' whole base class | '0'..'30' subclass — same values as the perks page */
  cls: string;
  /** '' = all types, otherwise an ITEM_TYPE_GROUPS option id */
  type: string;
  ilMin: number | null;
  ilMax: number | null;
  dropOnly: boolean;
  sort: ItemSort;
}
export const DEFAULT_ITEM_FILTERS: ItemFilters = { q: '', cls: 'all', type: '', ilMin: null, ilMax: null, dropOnly: false, sort: 'il' };

function numOrNull(v: string | null): number | null {
  if (v == null || v === '') return null;
  const n = parseInt(v, 10);
  return Number.isNaN(n) ? null : Math.max(0, Math.min(999, n));
}
export function readItemFilters(sp: URLSearchParams): ItemFilters {
  const sort = sp.get('sort');
  const cls = sp.get('cls') || 'all';
  const type = sp.get('type') || '';
  return {
    q: sp.get('q') ?? '',
    cls: isValidClassId(cls) ? cls : 'all',
    type: isItemTypeId(type) ? type : '',
    ilMin: numOrNull(sp.get('ilmin')),
    ilMax: numOrNull(sp.get('ilmax')),
    dropOnly: sp.get('drop') === '1',
    sort: sort === 'id' || sort === 'name' || sort === 'dmg' ? sort : 'il',
  };
}
export function buildItemsQuery(f: ItemFilters): URLSearchParams {
  const sp = new URLSearchParams();
  if (f.q) sp.set('q', f.q);
  if (f.cls !== 'all') sp.set('cls', f.cls);
  if (f.type) sp.set('type', f.type);
  if (f.ilMin != null) sp.set('ilmin', String(f.ilMin));
  if (f.ilMax != null) sp.set('ilmax', String(f.ilMax));
  if (f.dropOnly) sp.set('drop', '1');
  if (f.sort !== DEFAULT_ITEM_FILTERS.sort) sp.set('sort', f.sort);
  return sp;
}

function compareItems(a: ItemRow, b: ItemRow, sort: ItemSort): number {
  if (sort === 'name') return a.n.localeCompare(b.n) || a.id - b.id;
  if (sort === 'id') return a.id - b.id;
  if (sort === 'dmg') return b.dmg[3] - a.dmg[3] || b.dmg[2] - a.dmg[2] || a.id - b.id;
  return (a.ch === 0 ? 1 : 0) - (b.ch === 0 ? 1 : 0) || a.il - b.il || a.id - b.id;
}

/**
 * Lower is a closer name match. Search also looks at the code ("Mace / hammer") and the slot
 * ("one-handed battle"), so "battle hammer" matches every one-handed mace. The item named that still
 * leads; the chosen sort breaks ties.
 */
function nameMatchRank(item: ItemRow, q: string, tokens: string[]): number {
  const n = item.n.toLowerCase();
  const n2 = (item.n2 ?? '').toLowerCase();
  if (n === q) return 0;
  if (n2 && n2 === q) return 1;
  if (n.startsWith(q)) return 2;
  if (n2 && n2.startsWith(q)) return 3;
  if (n.includes(q)) return 4;
  if (n2.includes(q)) return 5;
  if (tokens.every(t => n.includes(t))) return 6;
  if (n2 && tokens.every(t => n2.includes(t))) return 7;
  let inName = 0;
  let inN2 = 0;
  for (const t of tokens) {
    if (n.includes(t)) inName++;
    else if (n2.includes(t)) inN2++;
  }
  if (inName) return 20 - inName;
  if (inN2) return 30 - inN2;
  return 100;
}

/**
 * Rows of the item browser for a filter state, in display order. Shared by the Items page and the detail page's
 * prev / next navigation so both see the same filtered, sorted list.
 */
export function filteredItems(f: ItemFilters): ItemRow[] {
  const clsRows = f.cls === 'all' ? ITEMS : ITEMS.filter(it => classFilterAvailable(it, f.cls));
  const typeIds = new Set<string>();
  for (const it of clsRows) {
    const o = itemTypeOption(it);
    if (o) typeIds.add(o.id);
  }
  const effType = typeIds.has(f.type) ? f.type : '';
  const q = f.q.trim().toLowerCase().replace(/\s+/g, ' ');
  const tokens = q ? q.split(' ') : [];
  const out: ItemRow[] = [];
  for (const item of clsRows) {
    if (!matchesTypeOption(item, effType)) continue;
    if (f.ilMin != null && item.il < f.ilMin) continue;
    if (f.ilMax != null && item.il > f.ilMax) continue;
    if (f.dropOnly && item.ch === 0) continue;
    if (tokens.length) {
      const h = itemHaystack(item);
      let ok = true;
      for (const t of tokens) {
        if (!h.includes(t)) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;
    }
    out.push(item);
  }
  if (tokens.length) {
    const rank = new Map<ItemRow, number>();
    for (const item of out) rank.set(item, nameMatchRank(item, q, tokens));
    out.sort((a, b) => rank.get(a)! - rank.get(b)! || compareItems(a, b, f.sort));
  } else {
    out.sort((a, b) => compareItems(a, b, f.sort));
  }
  return out;
}

/* ====================================================================== */
/* Display helpers                                                         */
/* ====================================================================== */
export function fmtRange(a: number, b: number): string {
  return a === b ? String(a) : `${a}–${b}`;
}
export function itemTypeLabel(item: ItemRow): string {
  return ITEM_ENUMS.types[item.ty] ?? '';
}
export function itemLocLabel(item: ItemRow): string {
  return ITEM_ENUMS.locs[item.loc] ?? '';
}
export function itemCodeLabel(item: ItemRow): string {
  return ITEM_ENUMS.codes[item.code] ?? '';
}
export function itemMagicLabel(item: ItemRow): string {
  return ITEM_ENUMS.magics[item.mc] ?? '';
}
export function itemSpellLabel(item: ItemRow): string {
  return ITEM_ENUMS.spells[item.sp] ?? '';
}
export function isThrowing(item: ItemRow): boolean {
  return (item.f & 2) !== 0;
}
/** Class mask with the Exile subclasses cleared when the base is forbidden to Exiles (same rule as classGate). */
export function itemClassMask(item: ItemRow): number {
  return ((item.f & 1) !== 0 ? item.mask & ~EXILE_MASK : item.mask) >>> 0;
}
export function itemSpecLabels(item: ItemRow): string[] {
  const out: string[] = [];
  for (const [name, label] of Object.entries(ITEM_ENUMS.specNames)) {
    const bit = ITEM_ENUMS.specBits[name] ?? 0;
    if (bit && (item.spec & bit) !== 0) out.push(label);
  }
  return out;
}

export interface ReqPart {
  k: string;
  min: number;
  max: number;
}
export function reqParts(item: ItemRow): ReqPart[] {
  const keys = ['STR', 'MAG', 'DEX', 'VIT', 'clvl'];
  const out: ReqPart[] = [];
  for (let i = 0; i < 5; i++) {
    const min = item.r[i * 2];
    const max = item.r[i * 2 + 1];
    if (min > 0 || max > 0) out.push({ k: keys[i], min, max });
  }
  return out;
}
export function reqText(item: ItemRow): string {
  return reqParts(item)
    .map(p => `${p.k} ${fmtRange(p.min, p.max)}`)
    .join(' · ');
}
export function dmgText(item: ItemRow): string {
  const [a, b, c, d] = item.dmg;
  if (a === 0 && b === 0 && c === 0 && d === 0) return '';
  return `${fmtRange(a, b)} / ${fmtRange(c, d)}`;
}
export function defenseText(item: ItemRow): string {
  const parts: string[] = [];
  if (item.ac[0] || item.ac[1]) parts.push(`AC ${fmtRange(item.ac[0], item.ac[1])}`);
  if (item.dfe && (item.dfe[0] || item.dfe[1])) parts.push(`DFE ${fmtRange(item.dfe[0], item.dfe[1])}`);
  if (item.ma && item.ma[3]) parts.push(`Melee absorb ${fmtRange(item.ma[0], item.ma[1])} / ${fmtRange(item.ma[2], item.ma[3])}%`);
  if (item.ar && item.ar[3]) parts.push(`Arrow absorb ${fmtRange(item.ar[0], item.ar[1])} / ${fmtRange(item.ar[2], item.ar[3])}%`);
  if (item.th && item.th[3]) parts.push(`Thorns ${fmtRange(item.th[0], item.th[1])} / ${fmtRange(item.th[2], item.th[3])}`);
  return parts.join(' · ');
}

const ELEMENT_LABELS: Record<string, string> = {
  ET_0_PHYSICAL: 'physical',
  ET_1_FIRE: 'fire',
  ET_2_LIGHTNING: 'lightning',
  ET_3_ARCAN: 'arcane',
  ET_4_ACID: 'acid',
  ET_5_HOLY: 'holy',
  ET_6_COLD: 'cold',
};
const STAT_ABBR: Record<string, string> = { ST_STRENGTH: 'STR', ST_MAGIC: 'MAG', ST_DEXTERITY: 'DEX', ST_VITALITY: 'VIT' };

export function typeLabel(t: string | number): string {
  if (typeof t === 'number') return t === 0 ? '' : String(t);
  if (t in ELEMENT_LABELS) return ELEMENT_LABELS[t];
  if (t in STAT_ABBR) return STAT_ABBR[t];
  if (t.startsWith('EA_')) return t.slice(3).toLowerCase().replace(/_/g, ' ');
  if (t.startsWith('MON_')) return t.replace(/^MON_\d+_/, '').toLowerCase();
  if (t.startsWith('ST_')) return t.slice(3).toLowerCase();
  if (t.startsWith('PS_')) return t.replace(/^PS_\d+_/, '').toLowerCase().replace(/_/g, ' ');
  if (t.startsWith('ET_')) return t.replace(/^ET_\d+_/, '').toLowerCase();
  return t.toLowerCase().replace(/_/g, ' ');
}
export function effectTitle(fx: string): string {
  return fx
    .replace(/^AE_/, '')
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
}
function plusRange(a: number, b: number): string {
  const f = (v: number) => (v > 0 ? `+${v}` : String(v));
  if (a === b) return f(a);
  return a >= 0 && b >= 0 ? `+${a}–${b}` : `${f(a)}…${f(b)}`;
}

/**
 * Human summary of a BaseEffect / affix effect. `use` comes from enums.effects (min / max / chance / combinations).
 * Values are the Low..High roll ranges (RngFromRange(low, high)).
 */
export function effectSummary(fx: string, type: string | number, use: string, minL: number, minH: number, maxL: number, maxH: number, chL: number, chH: number): string {
  const hasMin = use.includes('min');
  const hasMax = use.includes('max');
  const hasCh = use.includes('chance');
  const mr = fmtRange(minL, minH);
  const xr = fmtRange(maxL, maxH);
  const cr = fmtRange(chL, chH);
  switch (fx) {
    case 'AE_TO_HIT':
      return `${plusRange(chL, chH)} to hit`;
    case 'AE_PERCENT_DAMAGE':
      return `${plusRange(minL, minH)}% weapon damage`;
    case 'AE_TO_HIT_DAMAGE':
      return `${plusRange(chL, chH)} to hit, ${plusRange(minL, minH)}% weapon damage`;
    case 'AE_PERCENT_AC':
      return `${plusRange(minL, minH)}% armor`;
    case 'AE_SPECIAL_AC':
      return `AC set to ${mr}`;
    case 'AE_AC':
      return `${plusRange(minL, minH)} armor`;
    case 'AE_RESIST_All':
      return `${plusRange(minL, minH)} to all resistance`;
    case 'AE_SPELLS_LEVEL':
      return `${plusRange(minL, minH)} spell levels`;
    case 'AE_EXTRA_CHARGES':
      return 'extra charges';
    case 'AE_SPELL':
      return `${mr} ${typeLabel(type)} charges`;
    case 'AE_ELEM_HIT':
      return `${plusRange(minL, minH)} to ${plusRange(maxL, maxH)} ${typeLabel(type)} damage`;
    case 'AE_STAT':
      return `${plusRange(minL, minH)} ${typeLabel(type)}`;
    case 'AE_ALL_STAT':
      return `${plusRange(minL, minH)} all stats`;
    case 'AE_DFE':
      return `${plusRange(minL, minH)} damage from enemies`;
    case 'AE_HIT_POINTS':
      return `${plusRange(minL, minH)} hit points`;
    case 'AE_MANA':
      return `${plusRange(minL, minH)} mana`;
    case 'AE_HIGH_DURABILITY':
      return 'increased durability';
    case 'AE_DECREASED_DURABILITY':
      return 'decreased durability';
    case 'AE_INDESTRUCTIBLE_DIS':
      return 'indestructible';
    case 'AE_PLUS_LIGHT_RADIUS':
      return `${plusRange(minL, minH)} light radius`;
    case 'AE_MINUS_LIGHT_RADIUS':
      return `${plusRange(minL, minH)} light radius`;
    case 'AE_FLAG':
      return typeLabel(type);
    case 'AE_MANA_STEAL_PERCENT':
      return `melee leeches ${mr}% mana`;
    case 'AE_LIFE_STEAL_PERCENT':
      return `melee leeches ${mr}% life`;
    case 'AE_ARMOR_PIERCING': {
      // AffixEffects.cpp: (e.minVal * 100) / 16, integer division
      const ap = (v: number) => Math.trunc((v * 100) / 16);
      return `${plusRange(ap(minL), ap(minH))}% armor piercing`;
    }
    case 'AE_ATTACK_SPEED':
      return 'faster attack';
    case 'AE_HIT_RECOVERY':
      return 'faster hit recovery';
    case 'AE_CAST_SPEED':
      return 'faster cast';
    case 'AE_DAMAGE':
      return `${plusRange(minL, minH)} damage`;
    case 'AE_UNUSUAL_ITEM_DAMAGE':
      return `item damage set to ${mr}–${xr}`;
    case 'AE_LOW_DUR_ADD_DAMAGE':
      // AffixEffects.cpp: 2 * minVal + 140
      return `low durability, ${plusRange(2 * minL + 140, 2 * minH + 140)}% damage`;
    case 'AE_ONE_HANDED_STAFF':
      return 'one-handed';
    case 'AE_NO_STR_REQ':
      return 'no strength requirement';
    case 'AE_GOLD_FIND':
      return `${plusRange(minL, minH)}% gold find`;
    case 'AE_GOLD_ABS_FIND':
      return hasMax && (maxL || maxH)
        ? `${plusRange(minL, minH)} to ${plusRange(maxL, maxH)} gold find`
        : `${plusRange(minL, minH)} gold find`;
    case 'AE_MAGIC_FIND':
      return `${plusRange(minL, minH)}% magic find`;
    case 'AE_SPELL_LEVEL':
      return `${typeLabel(type)}: ${plusRange(minL, minH)} spell levels`;
    case 'AE_SPELL_PERCENT':
      return `${typeLabel(type)} spell damage ${plusRange(minL, minH)}%`;
    case 'AE_SPELL_DAMAGE': {
      const spell = typeLabel(type);
      if (!(minL && maxL)) return `${spell} spell: ${plusRange(chL, chH)} accuracy`;
      const dmg = `${plusRange(minL, minH)} to ${plusRange(maxL, maxH)} ${spell} spell damage`;
      return hasCh && (chL || chH) ? `${dmg}, ${plusRange(chL, chH)} accuracy` : dmg;
    }
    case 'AE_ELEMENT_PERCENT':
      return `${typeLabel(type)} element: ${plusRange(minL, minH)}% damage`;
    case 'AE_LIFE_PERCENT':
      return `${plusRange(minL, minH)}% life`;
    case 'AE_MANA_PERCENT':
      return `${plusRange(minL, minH)}% mana`;
    case 'AE_LIFE_REGEN':
      return `${plusRange(minL, minH)} life regeneration`;
    case 'AE_MANA_REGEN':
      return `${plusRange(minL, minH)} mana regeneration`;
    case 'AE_LIFE_REGEN_PERCENT':
      return `${plusRange(minL, minH)}% life regeneration`;
    case 'AE_MANA_REGEN_PERCENT':
      return `${plusRange(minL, minH)}% mana regeneration`;
    case 'AE_CRIT_CHANCE':
      return `${plusRange(chL, chH)}% crit chance`;
    case 'AE_CRIT_DAMAGE_PERCENT':
      return `${plusRange(minL, minH)}% crit damage`;
    case 'AE_CRIT_PERCENT':
      return `${plusRange(minL, minH)}% crit damage, ${plusRange(chL, chH)}% crit chance`;
    case 'AE_CRIT_DAMAGE':
      return `${plusRange(minL, minH)} to ${plusRange(maxL, maxH)} crit damage`;
    case 'AE_SPICIES_DAMAGE':
      return `${plusRange(minL, minH)} to ${plusRange(maxL, maxH)} damage vs ${typeLabel(type)}`;
    case 'AE_SPICIES_DAMAGE_PERCENT':
      return `${plusRange(minL, minH)}% damage vs ${typeLabel(type)}`;
    case 'AE_SPICIES_TO_HIT':
      return `${plusRange(chL, chH)} to hit vs ${typeLabel(type)}`;
    case 'AE_SPICIES_AC':
      return `${plusRange(minL, minH)} armor vs ${typeLabel(type)}`;
    case 'AE_SPICIES_AC_PERCENT':
      return `${plusRange(minL, minH)}% armor vs ${typeLabel(type)}`;
    case 'AE_BLOCK_CHANCE':
      return `${plusRange(chL, chH)}% block chance`;
    case 'AE_STUN_RESIST':
      return `${plusRange(minL, minH)} to stun threshold`;
    case 'AE_RESIST':
      return `${plusRange(minL, minH)} to ${typeLabel(type)} resistance`;
    case 'AE_SUMMON_HP':
      return `${plusRange(minL, minH)} summoned minion HP`;
    case 'AE_SUMMON_HP_PERCENT':
      return `${plusRange(minL, minH)}% summoned minion HP`;
    case 'AE_SUMMON_DAMAGE':
      return maxL || maxH
        ? `${plusRange(minL, minH)} to ${plusRange(maxL, maxH)} summoned minion damage`
        : `${plusRange(minL, minH)} summoned minion damage`;
    case 'AE_SUMMON_DAMAGE_PERCENT':
      return `${plusRange(minL, minH)}% summoned minion damage`;
    case 'AE_SUMMON_AC':
      return `${plusRange(minL, minH)} summoned minion AC`;
    case 'AE_SUMMON_AC_PERCENT':
      return `${plusRange(minL, minH)}% summoned minion AC`;
    case 'AE_SUMMON_TO_HIT':
      return `${plusRange(chL, chH)} summoned minion to hit`;
    case 'AE_ABSORB_MELEE_DAMAGE':
      return `${plusRange(minL, minH)}% melee damage absorbed`;
    case 'AE_ABSORB_RANGED_DAMAGE':
      return `${plusRange(minL, minH)}% ranged damage absorbed`;
    case 'AE_THORNS_PERCENT':
      return `${plusRange(minL, minH)}% thorns`;
    case 'AE_XP_GAIN':
      return maxL || maxH
        ? `${plusRange(minL, minH)} to ${plusRange(maxL, maxH)} experience`
        : `${plusRange(minL, minH)} experience`;
    case 'AE_XP_GAIN_PERCENT':
      return `${plusRange(minL, minH)}% experience`;
    case 'AE_ACTION_VALUE':
    case 'AE_ACTION_PERCENT':
    case 'AE_ACTION':
      return `${typeLabel(type)} ${mr}${hasMax ? '…' + xr : ''}${hasCh ? ` (${cr})` : ''}`.trim();
    default: {
      const parts: string[] = [];
      if (hasMin) parts.push(mr);
      if (hasMax) parts.push(`max ${xr}`);
      if (hasCh) parts.push(`chance ${cr}`);
      const t = typeLabel(type);
      return `${effectTitle(fx)}${t ? ' (' + t + ')' : ''}: ${parts.join(', ') || '—'}`;
    }
  }
}

/** Text for a base item's built-in effect array row. */
export function baseEffectText(e: [string, string | number, number, number, number, number, number, number]): string {
  const [fx, type, minL, minH, maxL, maxH, chL, chH] = e;
  const use = ITEM_ENUMS.effects[fx] ?? 'min';
  return effectSummary(fx, type, use, minL, minH, maxL, maxH, chL, chH);
}
/** Text for an affix row (effect values are RngFromRange(Low, High)). */
export function affixEffectText(a: AffixRow): string {
  const use = ITEM_ENUMS.effects[a.fx] ?? 'min';
  return effectSummary(a.fx, a.t, use, a.v[0], a.v[1], a.v[2], a.v[3], a.v[4], a.v[5]);
}

/* ---------- search ---------- */
const hayCache = new WeakMap<ItemRow, string>();
export function itemHaystack(item: ItemRow): string {
  let h = hayCache.get(item);
  if (h === undefined) {
    const modeWord = item.m === 0 ? 'th4' : item.m === 1 ? 'classic' : 'th4 classic both';
    h = [
      item.n,
      item.n2 ?? '',
      itemCodeLabel(item),
      itemTypeLabel(item),
      itemLocLabel(item),
      itemSpecLabels(item).join(' '),
      itemMagicLabel(item),
      itemSpellLabel(item),
      item.ch === 0 ? 'never drops' : '',
      'ilvl ' + item.il,
      'id ' + item.id,
      modeWord,
      item.mask === 0xffffffff ? 'all classes' : '',
    ]
      .join(' ')
      .toLowerCase();
    hayCache.set(item, h);
  }
  return h;
}

export { SOURCE_KEYS };
