/**
 * Stateless "how to get it" helpers for the item pages: gates, spawn pools, shops, sockets, uniques.
 */
import type { ItemRow, ItemsConst, MonsterRow } from '../../types';
import {
  BATTLE_CODES,
  BELT_AR_IL,
  BELT_WS_IL,
  BOOT_GIRL_MAGE_IL,
  CODE_AXE,
  CODE_BELT,
  CODE_BOOTS,
  CODE_BOW,
  CODE_EAR,
  CODE_GLOVE,
  CODE_GOLD,
  CODE_HEAVY_ARMOR,
  CODE_HELM,
  CODE_LIGHT_ARMOR,
  CODE_MACE,
  CODE_MID_ARMOR,
  CODE_OTHER,
  CODE_SWORD,
  GLOVE_GIRL_IL,
  HELM_SUMMONER_IL,
  cD,
  cE,
  cG,
  cIM,
  cR,
  cT,
  cW,
  maxThornsHigh,
} from './codes.ts';
import type { CharState } from './state.ts';
import { DEFAULT_CLASS_NAMES } from './state.ts';
import { itemLevelByDungeonLevel, griswoldStock } from './formulas.ts';
import { maxReqOf, modeGate } from './gates.ts';
import { basicBaseValid, magicBaseValid, type SourceKey } from './sources.ts';

/* The item pages no longer take a character state. These helpers describe the static circumstances of a base:
 * the base-stat gate tables, the dlvl → monster pool lookup, per-difficulty monster/boss level requirements,
 * chest quality thresholds, Griswold/Wirt clvl ranges, socketing, unique gates and the static source mask. */

export type GateKind = 'monster' | 'boss' | 'shop';
export const GATE_CLVLS = [20, 40, 60, 80, 100];
export const GATE_LABEL: Record<GateKind, string> = {
  monster: 'Regular monster drop & ordinary chests',
  boss: 'Boss drop & quest-level chests',
  shop: 'All shops (vendor gate)',
};
export const GATE_FORMULA: Record<GateKind, string> = {
  monster: 'BaseSTAT + floor(clvl/2) + 25 ≥ ReqMax',
  boss: 'BaseSTAT + floor(9·clvl/15) + 10 ≥ ReqMax',
  shop: 'min(BaseSTAT + floor(clvl/2) + 15, 765) ≥ ReqMax',
};

/** clvl-based bonus added to the Base stat before comparing with the template's ReqMax (Item.cpp:9108/9543, thehell2.cpp:496). */
export function gateBonus(clvl: number, kind: GateKind): number {
  const c = Math.max(1, Math.min(150, Math.round(clvl)));
  if (kind === 'boss') return Math.floor((9 * c) / 15) + 10;
  if (kind === 'shop') return Math.floor(c / 2) + 15;
  return Math.floor(c / 2) + 25;
}
/**
 * Base stat needed for a template ReqMax at character level clvl: max(0, ReqMax − bonus(clvl)).
 * Infinity = ReqMax is above the shop's 765 cap (`min(Base + bonus, 765) ≥ ReqMax` can never pass).
 */
export function gateNeed(reqMax: number, clvl: number, kind: GateKind): number {
  if (reqMax <= 0) return 0;
  if (kind === 'shop' && reqMax > 765) return Infinity;
  return Math.max(0, reqMax - gateBonus(clvl, kind));
}

/** Minimum dlvl (1..24) at which the requirement cap `20 + 110·D + 5·dlvl ≥ reqMax`; null = never on that difficulty. */
export function minDlvlForCap(reqMax: number, D: number): number | null {
  const need = Math.ceil((reqMax - 20 - 110 * D) / 5);
  if (need <= 1) return 1;
  return need <= 24 ? need : null;
}

export interface DlvlPool {
  dlvl: number;
  monsters: MonsterRow[];
  mlvlMin: number;
  mlvlMax: number;
}
/** Spawn pool per dlvl 1..24 (Monster.cpp:414-418): valid mode bit, dlvl inside dmin/dmax window. TH4 = valid & 1. */
export function poolByDlvl(monsters: MonsterRow[], classic = false): DlvlPool[] {
  const mode = classic ? 2 : 1;
  const out: DlvlPool[] = [];
  for (let dlvl = 1; dlvl <= 24; dlvl++) {
    const list = monsters.filter(
      m =>
        (m.valid & mode) !== 0 &&
        dlvl >= Math.floor((15 * m.dmin) / 30) + 1 &&
        dlvl <= Math.floor((15 * m.dmax) / 30) + 1,
    );
    if (!list.length) continue;
    const mlvls = list.map(m => m.mlvl);
    out.push({ dlvl, monsters: list, mlvlMin: Math.min(...mlvls), mlvlMax: Math.max(...mlvls) });
  }
  return out;
}
const poolCache = new WeakMap<MonsterRow[], { th4: DlvlPool[]; classic: DlvlPool[] }>();
function cachedPools(monsters: MonsterRow[], classic: boolean): DlvlPool[] {
  let c = poolCache.get(monsters);
  if (!c) {
    c = { th4: poolByDlvl(monsters, false), classic: poolByDlvl(monsters, true) };
    poolCache.set(monsters, c);
  }
  return classic ? c.classic : c.th4;
}
/** dlvl window [first, last] in 1..24 where a monster type can spawn; null if it never spawns. */
export function monsterDlvlRange(m: MonsterRow, classic = false): [number, number] | null {
  const mode = classic ? 2 : 1;
  if (!(m.valid & mode)) return null;
  const lo = Math.max(1, Math.floor((15 * m.dmin) / 30) + 1);
  const hi = Math.min(24, Math.floor((15 * m.dmax) / 30) + 1);
  return lo <= hi ? [lo, hi] : null;
}
/** Lowest / highest base mlvl among monsters that spawn in the TH4 (or Classic) pools (TH4: 2 and 58). */
export function poolMlvlRange(monsters: MonsterRow[], classic = false): { min: number; max: number } {
  const pools = cachedPools(monsters, classic);
  if (!pools.length) return { min: 0, max: 0 };
  return { min: Math.min(...pools.map(p => p.mlvlMin)), max: Math.max(...pools.map(p => p.mlvlMax)) };
}
export interface MlvlHit {
  m: MonsterRow;
  /** first / last dlvl where this monster type can spawn */
  first: number;
  last: number;
}
export interface MlvlLookup {
  /** base mlvl threshold */
  needed: number;
  /** earliest dlvl whose pool contains a monster with mlvl ≥ needed; null = out of reach */
  minDlvl: number | null;
  /** highest base mlvl in any pool */
  maxPoolMlvl: number;
  /** per-dlvl highest base mlvl */
  dlvlMax: { dlvl: number; max: number }[];
  /** monster types with mlvl ≥ needed that spawn somewhere, highest mlvl first */
  hits: MlvlHit[];
}
/** "Where can monsters of mlvl ≥ needed be found" — TH4 spawn pools and the monster types that qualify. */
export function mlvlLookup(monsters: MonsterRow[], needed: number, classic = false): MlvlLookup {
  const pools = cachedPools(monsters, classic);
  const dlvlMax = pools.map(p => ({ dlvl: p.dlvl, max: p.mlvlMax }));
  const minDlvl = pools.find(p => p.mlvlMax >= needed)?.dlvl ?? null;
  const maxPoolMlvl = pools.length ? Math.max(...pools.map(p => p.mlvlMax)) : 0;
  const hits: MlvlHit[] = [];
  for (const m of monsters) {
    const range = monsterDlvlRange(m, classic);
    if (!range || m.mlvl < needed) continue;
    hits.push({ m, first: range[0], last: range[1] });
  }
  hits.sort((a, b) => b.m.mlvl - a.m.mlvl || a.m.name.localeCompare(b.m.name));
  return { needed, minDlvl, maxPoolMlvl, dlvlMax, hits };
}

/**
 * Base mlvl a regular monster needs so a drop of itemLevel `il` passes the availability check on difficulty D;
 * null = impossible on that difficulty. Inverts the source checks (Item.cpp:9089-9104):
 *   D=0  Horror:       runtime MLVL (= base) ≥ il
 *   D=1  Purgatory:    runtime (= base + 15) ≥ il, and il ≤ 63
 *   D=2..7 Doom..Destruction: BOTH runtime ≥ il AND floor(runtime/8) + 8·D + 45 ≥ il, runtime = base + 15·D
 *   D=8  Inferno:      runtime (= base + 120) ≥ il
 */
export function neededMlvl(il: number, D: number): number | null {
  if (D <= 0) return il;
  if (D === 1) return il > 63 ? null : Math.max(0, il - 15);
  if (D < 8) {
    const a = D * 8 + 45;
    const formulaNeed = Math.max(0, 8 * (il - a) - 15 * D);
    return Math.max(0, il - 15 * D, formulaNeed);
  }
  return Math.max(0, il - 15 * D);
}
/** Same for a boss: boss runtime level = monster runtime + 4 + floor(3·D/4) (Monster.cpp:2458). */
export function bossNeededMlvl(il: number, D: number): number | null {
  const bossAdd = 4 + Math.floor((3 * D) / 4);
  if (D <= 0) return Math.max(0, il - bossAdd);
  if (D === 1) return il > 63 ? null : Math.max(0, il - 15 - bossAdd);
  if (D < 8) {
    const a = D * 8 + 45;
    if (il <= a) return 0;
    return Math.max(0, 8 * (il - a) - 15 * D - bossAdd);
  }
  return Math.max(0, il - 15 * D - bossAdd);
}

export interface MlvlWindow {
  /** reference difficulty: the first difficulty where a pool monster meets the availability rule */
  D: number;
  /** base mlvl range of monsters that can drop the base on that difficulty */
  mlvlMin: number;
  mlvlMax: number;
}
function mlvlWindow(monsters: MonsterRow[], il: number, boss: boolean): MlvlWindow | null {
  const range = poolMlvlRange(monsters, false);
  if (!range.max) return null;
  for (let D = 0; D <= 8; D++) {
    const need = boss ? bossNeededMlvl(il, D) : neededMlvl(il, D);
    if (need == null) continue;
    const lo = Math.max(range.min, need);
    if (lo <= range.max) return { D, mlvlMin: lo, mlvlMax: range.max };
  }
  return null;
}
/** Base mlvl window of monsters that can drop this itemLevel (reference difficulty = first one that can). */
export function monsterMlvlWindow(il: number, monsters: MonsterRow[]): MlvlWindow | null {
  return mlvlWindow(monsters, il, false);
}
export function bossMlvlWindow(il: number, monsters: MonsterRow[]): MlvlWindow | null {
  return mlvlWindow(monsters, il, true);
}

/** Chest quality range [2·IL at dlvl 1, 2·IL at dlvl 24] for difficulty D. */
export function chestQualityRange(D: number): { min: number; max: number } {
  return { min: 2 * itemLevelByDungeonLevel(D, 1), max: 2 * itemLevelByDungeonLevel(D, 24) };
}
/** First dlvl (1..24) on difficulty D where chest quality 2·IL ≥ il; null = chests never reach it on that difficulty. */
export function chestMinDlvl(il: number, D: number): number | null {
  for (let dlvl = 1; dlvl <= 24; dlvl++) if (2 * itemLevelByDungeonLevel(D, dlvl) >= il) return dlvl;
  return null;
}
/**
 * Chest affix window at the first difficulty where the base is reachable: window per chest is [IL, 2·IL], so the
 * union is [smallest IL with 2·IL ≥ il, 2·IL(dlvl 24)].
 */
export function chestAffixWindow(il: number): { D: number; minQ: number; maxQ: number; qualityMin: number; qualityMax: number } | null {
  for (let D = 0; D <= 8; D++) {
    let qMin: number | null = null;
    for (let dlvl = 1; dlvl <= 24; dlvl++) {
      const q = 2 * itemLevelByDungeonLevel(D, dlvl);
      if (q >= il && (qMin == null || q < qMin)) qMin = q;
    }
    if (qMin != null) {
      const qMax = 2 * itemLevelByDungeonLevel(D, 24);
      return { D, minQ: Math.floor(qMin / 2), maxQ: qMax, qualityMin: qMin, qualityMax: qMax };
    }
  }
  return null;
}

const STATELESS_STATE: CharState = {
  cls: 0,
  clvl: 1,
  difficulty: 0,
  dlvl: 1,
  str: 0,
  mag: 0,
  dex: 0,
  vit: 0,
  mode: 'normal',
  mp: false,
  cleanHands: false,
  trader: 0,
  shrewdBuyer: 0,
  griswoldLevel: 0,
  magicFind: 0,
};
function clvlOnly(clvl: number): CharState {
  return { ...STATELESS_STATE, clvl };
}
const grisStockCache = new WeakMap<ItemsConst, { clvl: number; slots: number[] }[]>();
function griswoldStockByClvl(consts: ItemsConst): { clvl: number; slots: number[] }[] {
  let arr = grisStockCache.get(consts);
  if (!arr) {
    arr = [];
    for (let clvl = 1; clvl <= 150; clvl++) arr.push({ clvl, slots: griswoldStock(clvlOnly(clvl), consts) });
    grisStockCache.set(consts, arr);
  }
  return arr;
}
/** Slot quality levels at `clvl` whose band floor(q/4) ≤ itemLevel ≤ q admits the base (empty = not in stock). */
export function griswoldItemSlots(itemLevel: number, clvl: number, consts: ItemsConst): number[] {
  const slots = griswoldStock(clvlOnly(clvl), consts);
  return [...new Set(slots.filter(q => Math.floor(q / 4) <= itemLevel && itemLevel <= q))].sort((a, b) => a - b);
}
export interface ClvlRange {
  min: number | null;
  max: number | null;
  qMin: number | null;
  qMax: number | null;
}
const grisRangeCache = new WeakMap<ItemsConst, Map<number, ClvlRange>>();
/**
 * clvl range (1..150, normal single-player bonus 6) where at least one of Griswold's 15 premium slots admits the
 * base (`floor(q/4) ≤ itemLevel ≤ q`), plus the smallest / largest slot q that ever admits it.
 */
export function griswoldClvlRange(itemLevel: number, consts: ItemsConst): ClvlRange {
  let cache = grisRangeCache.get(consts);
  if (!cache) {
    cache = new Map();
    grisRangeCache.set(consts, cache);
  }
  const hit = cache.get(itemLevel);
  if (hit) return hit;
  let min: number | null = null;
  let max: number | null = null;
  let qMin: number | null = null;
  let qMax: number | null = null;
  for (const { clvl, slots } of griswoldStockByClvl(consts)) {
    for (const q of slots) {
      if (Math.floor(q / 4) <= itemLevel && itemLevel <= q) {
        if (min == null) min = clvl;
        max = clvl;
        if (qMin == null || q < qMin) qMin = q;
        if (qMax == null || q > qMax) qMax = q;
      }
    }
  }
  const res: ClvlRange = { min, max, qMin, qMax };
  cache.set(itemLevel, res);
  return res;
}
/** Wirt's q at clvl: min(clvl, 15 + floor(bonus·clvl/10)); bonus 7 default, 8 IM/Survival/Nightmare, 10 Clean Hands/Coliseum. */
export function wirtQAtClvl(clvl: number, bonus = 7): number {
  const c = Math.max(1, Math.min(150, Math.round(clvl)));
  return Math.min(c, 15 + Math.floor((bonus * c) / 10));
}
const wirtMinCache = new Map<string, number | null>();
/** Minimum clvl (1..150) where Wirt's q ≥ itemLevel; null = never (itemLevel > 120, Wirt's q at clvl 150). */
export function wirtMinClvl(itemLevel: number, bonus = 7): number | null {
  const key = bonus + ':' + itemLevel;
  if (wirtMinCache.has(key)) return wirtMinCache.get(key) ?? null;
  let res: number | null = null;
  for (let clvl = 1; clvl <= 150; clvl++) {
    if (wirtQAtClvl(clvl, bonus) >= itemLevel) {
      res = clvl;
      break;
    }
  }
  wirtMinCache.set(key, res);
  return res;
}
/** Minimum clvl for Griswold's basic (white) stock: ShopQlvl = clamp(clvl + 2, 6, 16) ≥ itemLevel; null = never. */
export function griswoldBasicMinClvl(itemLevel: number): number | null {
  if (itemLevel > 16) return null;
  if (itemLevel <= 6) return 1; // ShopQlvl never drops below 6
  return itemLevel - 2;
}

/** Chance (%) that a white weapon/armor becomes Socketed at drop: (40 − qlvl/10) / (2 + D/2), integer division (Crafting.cpp:1834). */
export function socketChance(qlvl: number, D: number): number {
  return Math.trunc((40 - Math.trunc(qlvl / 10)) / (2 + Math.trunc(D / 2)));
}
export interface SocketInfo {
  /** guaranteed base sockets: by(D, 1,1,2,2,3,3,3,3,3) */
  base: number;
  /** number of +1 rolls attempted: by(D, 2,3,3,4,3,3,3,3,3) */
  tries: number;
  /** base + tries */
  max: number;
  /** per-mille chance of each extra socket: 320 + D·10 (RNG(1000) < chance) */
  addPerMille: number;
}
export function socketInfo(D: number): SocketInfo {
  const d = Math.max(0, Math.min(8, Math.trunc(D)));
  const bases = [1, 1, 2, 2, 3, 3, 3, 3, 3];
  const tries = [2, 3, 3, 4, 3, 3, 3, 3, 3];
  return { base: bases[d], tries: tries[d], max: bases[d] + tries[d], addPerMille: 320 + 10 * d };
}
/** TryToAddSocketsToItem only touches ITEM_1_WEAPON / ITEM_2_ARMOR (white items only in practice). */
export function socketableType(item: ItemRow): boolean {
  return item.ty === 1 || item.ty === 2;
}

/**
 * Item quality a unique roll sees: the drop qlvl (MonsterDropLevel = monster base mlvl, or the boss drop-level
 * override) plus 4 for bosses (Item.cpp:10411-10412). The magic re-roll (QlvlForMagicItem) never produces the
 * final unique: a unique at the re-roll qlvl makes DropItemWithQlvlFilteredByMagicLevel re-roll the seed
 * (thehell2.cpp:947-951), so uniques only come from the plain-qlvl pass.
 */
export function uniqueItemQuality(qlvl: number, boss: boolean): number {
  return qlvl + (boss ? 4 : 0);
}
/** Base mlvl a monster needs so a unique of QualityLevel q can roll (SelectRandomUnique: q ≤ itemQuality). */
export function uniqueMinMlvl(q: number, boss = false): number {
  return Math.max(0, q - (boss ? 4 : 0));
}
/** Among the base's uniques with QualityLevel ≤ itemQuality, the highest QualityLevel tier (only it can drop). */
export function uniqueTier(itemQuality: number, rows: { q: number }[]): number | null {
  let best: number | null = null;
  for (const r of rows) if (r.q <= itemQuality && (best == null || r.q > best)) best = r.q;
  return best;
}

/** Highest monster runtime level in TH4: base mlvl 58 at Inferno (+120). */
export function maxMonsterReach(monsters: MonsterRow[]): number {
  return poolMlvlRange(monsters, false).max + 15 * 8;
}
/** Highest chest quality in TH4: 2·IL at Inferno dlvl 24 = 184. */
export function maxChestReach(): number {
  return 2 * itemLevelByDungeonLevel(8, 24);
}
export const STATIC_SOURCE_HINT: Record<SourceKey, string> = {
  monster: 'ChanceToDrop > 0, TH4 pool, itemLevel ≤ 178 (highest monster runtime level: Inferno, mlvl 58 + 120)',
  boss: 'ChanceToDrop > 0, TH4 pool, not Other / Gold / Ear (named bosses have their own drop levels up to 312)',
  chest: 'ChanceToDrop > 0, TH4 pool, itemLevel ≤ 184 (chest quality 2·IL at Inferno dlvl 24)',
  goodChest: 'ChanceToDrop > 0, TH4 pool, not Other / Gold / Ear, itemLevel ≤ 184 (2·IL at Inferno dlvl 24)',
  griswoldBasic: 'ChanceToDrop > 0, TH4 pool, valid for the basic stock, itemLevel ≤ 16 (ShopQlvl cap), ReqMax ≤ 765',
  griswoldPremium:
    'ChanceToDrop > 0, TH4 pool, valid for the magic stock, itemLevel reachable by a premium slot at some clvl 1–150, ReqMax ≤ 765 (shop stat cap)',
  wirt: 'ChanceToDrop > 0, TH4 pool, valid for the magic stock, itemLevel ≤ 120 (Wirt q at clvl 150), ReqMax ≤ 765 (shop stat cap)',
};
/**
 * Static "can this source offer the base in principle?" mask — TH4 mode, base-level predicates only (no stats,
 * no class, no clvl state). Bit i = SOURCE_KEYS[i].
 */
export function staticSourceMask(item: ItemRow, consts: ItemsConst, monsters: MonsterRow[]): number {
  if (item.ch === 0 || !modeGate(item, false)) return 0;
  let bits = 0;
  const excluded = item.code === CODE_OTHER || item.code === CODE_GOLD || item.code === CODE_EAR;
  const maxChest = maxChestReach();
  const shopReqOk = maxReqOf(item) <= 765; // IsBaseValidForSaleToPlayer: min(Base + bonus, 765) ≥ ReqMax
  if (item.il <= maxMonsterReach(monsters)) bits |= 1 << 0;
  if (!excluded) bits |= 1 << 1;
  if (item.il <= maxChest) bits |= 1 << 2;
  if (!excluded && item.il <= maxChest) bits |= 1 << 3;
  if (shopReqOk && basicBaseValid(item) && item.il <= 16) bits |= 1 << 4;
  if (shopReqOk && magicBaseValid(item) && griswoldClvlRange(item.il, consts).min != null) bits |= 1 << 5;
  if (shopReqOk && magicBaseValid(item) && wirtMinClvl(item.il) != null) bits |= 1 << 6;
  return bits;
}

const CLASS_NAME_LIST = DEFAULT_CLASS_NAMES;
function classNames(idx: number[]): string {
  return idx.map(i => CLASS_NAME_LIST[i]).join(' / ');
}
/**
 * Class-only pool filters that can affect this base, with no player state: mirrors monsterBossClassBlocks /
 * chestClassBlocks / shopClassBlocks but lists every class rule instead of evaluating one chosen class.
 */
export function classPoolNotes(item: ItemRow): string[] {
  const out: string[] = [];
  const code = item.code;
  if (code === CODE_AXE) {
    out.push(`${classNames([cR])} (base Rogue): axes are filtered from monster, boss, chest and shop pools unless the character has the Axepertise trait.`);
  }
  if (code === CODE_BOW) {
    out.push(`${classNames([cT, cD])}: bows are filtered from monster, boss, chest and shop pools.`);
    if ((item.dly || 0) === 1) out.push(`${classNames([cW])}: crossbows are not affected by the Warrior bow filter.`);
    else out.push(`${classNames([cW])}: non-crossbow bows are filtered from monster, boss, chest and shop pools unless the character has the Ranger trait.`);
  }
  if ((code === CODE_SWORD || code === CODE_MACE) && item.loc === 1) {
    out.push(`${classNames([cG])}: one-handed swords and maces are filtered from monster, boss and chest pools; shops filter every sword / mace that is not two-handed.`);
  }
  if (item.spec === 1 && BATTLE_CODES.has(code)) {
    out.push(`${classNames([cE])}: battle-specialised gear is filtered out unless the character has the Mamluk trait (in shops, boots are not affected).`);
  }
  if (code === CODE_LIGHT_ARMOR || code === CODE_MID_ARMOR || code === CODE_HEAVY_ARMOR) {
    out.push(`${classNames([cIM])}: body armour without thorns${maxThornsHigh(item) === 0 ? ' (this base has none)' : ''} is filtered from monster, boss, chest and shop pools.`);
  }
  if (code === CODE_HELM) {
    if (item.il > 2) out.push(`${classNames([cIM])}: helms above itemLevel 2 without thorns${maxThornsHigh(item) === 0 ? ' (this base has none)' : ''} are filtered out.`);
    if (HELM_SUMMONER_IL.has(item.il)) out.push(`${classNames([10, 11, 12])}: helms of itemLevel ${item.il} are filtered from monster, boss and quest-chest pools.`);
  }
  if (code === CODE_GLOVE) {
    if (item.r[1] > 0 || item.r[5] > 0) out.push(`Mage classes (${classNames([8, 9, 10, 11, 12, 13])}): gloves that require STR or DEX are filtered from monster, boss and quest-chest pools.`);
    if (item.r[5] > item.r[1]) out.push(`Warrior / Savage classes: gloves whose DEX requirement exceeds their STR requirement are filtered from monster, boss and quest-chest pools.`);
    if (GLOVE_GIRL_IL.has(item.il)) out.push(`Archer / Rogue classes: gloves of itemLevel ${item.il} are filtered from monster, boss and quest-chest pools.`);
  }
  if (code === CODE_BOOTS && BOOT_GIRL_MAGE_IL.has(item.il)) {
    out.push(`Archer / Rogue / Mage classes: boots of itemLevel ${item.il} are filtered from monster, boss and quest-chest pools.`);
  }
  if (code === CODE_BELT) {
    if (BELT_WS_IL.has(item.il)) out.push(`Warrior / Savage classes: belts of itemLevel ${item.il} are filtered from monster, boss and quest-chest pools.`);
    if (BELT_AR_IL.has(item.il)) out.push(`Archer / Rogue classes: belts of itemLevel ${item.il} are filtered from monster, boss and quest-chest pools.`);
  }
  return out;
}
