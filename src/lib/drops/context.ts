/**
 * One precomputed character state: caps, spawn pool, shop quality levels.
 */
import type { ItemsConst, MonsterRow } from '../../types';
import {
  griswoldCap,
  griswoldExtras,
  griswoldStock,
  itemLevelByDungeonLevel,
  maxReqParam,
  monsterRuntimeLevel,
  shopQlvl,
  wirtExtras,
  wirtQ,
} from './formulas.ts';
import type { StatCaps } from './gates.ts';
import {
  DEFAULT_CLASS_NAMES,
  effDifficulty,
  isClassic,
  isColiseum,
  isDark,
  isIronNm,
  isOutbreak,
  isTpForbidden,
  type CharState,
} from './state.ts';

export interface PoolMonster {
  m: MonsterRow;
  /** runtime MonsterLevel = mlvl + 15·Difficulty */
  rt: number;
}

export interface ShopQ {
  /** ShopQlvl for Griswold basic / Adria / Pepin */
  basic: number;
  /** Griswold premium cap = 10 + floor(bonus·clvl/10) */
  grisCap: number;
  /** the 15 slot quality levels currently in stock */
  grisSlots: number[];
  grisQMin: number;
  grisQMax: number;
  /** smallest itemLevel accepted by any slot: min floor(q/4) */
  grisBaseMin: number;
  /** largest itemLevel accepted: grisQMax */
  grisBaseMax: number;
  /** affix window of the top slot: floor(qMax/2) … qMax + extras */
  grisAffixMin: number;
  grisAffixMax: number;
  grisExtras: number;
  wirtQ: number;
  wirtAffixMin: number;
  wirtAffixMax: number;
  wirtExtras: number;
}

export interface DropContext {
  s: CharState;
  classes: string[];
  consts: ItemsConst;
  D: number;
  dlvl: number;
  clvl: number;
  classic: boolean;
  mp: boolean;
  ironNm: boolean;
  outbreak: boolean;
  dark: boolean;
  coliseum: boolean;
  tpForbidden: boolean;
  /** ItemLevelByDungeonLevel() at this D/dlvl */
  il: number;
  /** chest quality = 2·IL */
  chestQ: number;
  /** requirement cap = 20 + 110·D + 5·dlvl */
  maxReq: number;
  /** monster / ordinary chest stat gate: Base + floor(clvl/2) + 25 */
  monCap: StatCaps;
  /** boss / quest chest stat gate: Base + floor(9·clvl/15) + 10 */
  bossCap: StatCaps;
  /** vendor gate: min(Base + floor(clvl/2) + 15, 765) */
  shopCap: StatCaps;
  /** monsters in the dlvl spawn pool (valid & mode, dmin/dmax window) with runtime level */
  pool: PoolMonster[];
  /** all-pool mlvl range */
  poolMlvlMin: number;
  poolMlvlMax: number;
  /** all-pool runtime level range */
  poolRtMin: number;
  poolRtMax: number;
  shop: ShopQ;
}

export function buildContext(s: CharState, monsters: MonsterRow[], consts: ItemsConst, classes: string[] = DEFAULT_CLASS_NAMES): DropContext {
  const classic = isClassic(s);
  const D = effDifficulty(s);
  const clvl = Math.max(1, Math.min(150, Math.round(s.clvl)));
  const dlvl = Math.max(1, Math.min(24, Math.round(s.dlvl)));
  // sanitized copy used for every formula (shop qlvls, griswold stock, …)
  const ss: CharState = {
    ...s,
    cls: Math.max(0, Math.min(classes.length - 1, Math.round(s.cls))),
    clvl,
    difficulty: D,
    dlvl,
    str: Math.max(0, Math.round(s.str)),
    mag: Math.max(0, Math.round(s.mag)),
    dex: Math.max(0, Math.round(s.dex)),
    vit: Math.max(0, Math.round(s.vit)),
    trader: Math.max(0, Math.min(30, Math.round(s.trader))),
    shrewdBuyer: Math.max(0, Math.min(25, Math.round(s.shrewdBuyer))),
    griswoldLevel: Math.max(0, Math.min(25, Math.round(s.griswoldLevel))),
    magicFind: Math.max(0, Math.round(s.magicFind)),
  };
  const half = Math.floor(clvl / 2);
  const monAdd = half + 25;
  const bossAdd = Math.floor((9 * clvl) / 15) + 10;
  const shopAdd = half + 15;
  const shopEff = (v: number) => Math.min(Math.max(0, v) + shopAdd, 765);
  const monCap: StatCaps = { str: ss.str + monAdd, mag: ss.mag + monAdd, dex: ss.dex + monAdd, vit: ss.vit + monAdd };
  const bossCap: StatCaps = { str: ss.str + bossAdd, mag: ss.mag + bossAdd, dex: ss.dex + bossAdd, vit: ss.vit + bossAdd };
  const shopCap: StatCaps = { str: shopEff(ss.str), mag: shopEff(ss.mag), dex: shopEff(ss.dex), vit: shopEff(ss.vit) };

  const pool: PoolMonster[] = [];
  for (const m of monsters) {
    const mode = classic ? 2 : 1;
    if (!(m.valid & mode)) continue;
    if (dlvl < Math.floor((15 * m.dmin) / 30) + 1) continue;
    if (dlvl > Math.floor((15 * m.dmax) / 30) + 1) continue;
    pool.push({ m, rt: monsterRuntimeLevel(m.mlvl, D) });
  }
  const mlvls = pool.map(p => p.m.mlvl);
  const rts = pool.map(p => p.rt);
  const poolMlvlMin = mlvls.length ? Math.min(...mlvls) : 0;
  const poolMlvlMax = mlvls.length ? Math.max(...mlvls) : 0;
  const poolRtMin = rts.length ? Math.min(...rts) : 0;
  const poolRtMax = rts.length ? Math.max(...rts) : 0;

  const il = itemLevelByDungeonLevel(D, dlvl);
  const chestQ = il * 2;
  const basic = shopQlvl(ss);
  const grisCap = griswoldCap(ss);
  const grisSlots = griswoldStock(ss, consts);
  const grisQMin = Math.min(...grisSlots);
  const grisQMax = Math.max(...grisSlots);
  const grisExtras = griswoldExtras(ss);
  const wirtQv = wirtQ(ss);
  const wirtExtrasV = wirtExtras(ss);
  const shop: ShopQ = {
    basic,
    grisCap,
    grisSlots,
    grisQMin,
    grisQMax,
    grisBaseMin: Math.min(...grisSlots.map(q => Math.floor(q / 4))),
    grisBaseMax: grisQMax,
    grisAffixMin: Math.floor(grisQMin / 2),
    grisAffixMax: grisQMax + grisExtras,
    grisExtras,
    wirtQ: wirtQv,
    wirtAffixMin: Math.floor((2 * wirtQv) / 3),
    wirtAffixMax: wirtQv + wirtExtrasV,
    wirtExtras: wirtExtrasV,
  };

  return {
    s: ss,
    classes,
    consts,
    D,
    dlvl,
    clvl,
    classic,
    mp: ss.mp,
    ironNm: isIronNm(ss),
    outbreak: isOutbreak(ss),
    dark: isDark(ss),
    coliseum: isColiseum(ss),
    tpForbidden: isTpForbidden(ss),
    il,
    chestQ,
    maxReq: maxReqParam(D, dlvl),
    monCap,
    bossCap,
    shopCap,
    pool,
    poolMlvlMin,
    poolMlvlMax,
    poolRtMin,
    poolRtMax,
    shop,
  };
}
