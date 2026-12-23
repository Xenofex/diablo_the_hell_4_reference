/**
 * Item browser filters and the URL search params that store them.
 */
import type { ItemRow } from '../../types';
import { GROUPS, classFilter, isValidClassId } from '../classes';
import { classGate } from '../drops/gates';
import { ITEMS } from './catalog';
import { itemCodeLabel, itemHaystack } from './format';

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
