/**
 * Scalar drop and shop formulas (item level, requirement cap, shop quality, Griswold stock, Wirt q).
 */
import type { ItemsConst } from '../../types';
import { griswoldBonus, isSlowShopMode, wirtBonus, type CharState } from './state.ts';

/** ItemLevelByDungeonLevel() — Item.cpp:3132 (chest quality = 2·IL). */
export function itemLevelByDungeonLevel(D: number, dlvl: number): number {
  if (D === 1) return Math.floor(dlvl / 4) + 19;
  if (D === 2) return Math.floor(dlvl / 4) + 25;
  if (D >= 3) return Math.floor((5 * dlvl) / 12) + 10 * D + 2;
  if (dlvl >= 17) return Math.floor(dlvl / 2) + 8;
  return dlvl;
}
/** Requirement cap: 20 + 110·Difficulty + 5·dlvl (Item.cpp:9124, 9558, 9935). */
export function maxReqParam(D: number, dlvl: number): number {
  return 20 + 110 * D + 5 * dlvl;
}
/** QlvlForMagicItem(): floor(qlvl/3) + 20·Difficulty + 3 (thehell2.cpp:924). */
export function qlvlForMagicItem(q: number, D: number): number {
  return Math.floor(q / 3) + 20 * D + 3;
}
/** Runtime MonsterLevel: base mlvl + 15·Difficulty (Monster.cpp:620, 737, 791; Classic +15/+30 too). */
export function monsterRuntimeLevel(mlvl: number, D: number): number {
  return mlvl + 15 * D;
}
/** ShopQlvl() — PlayerTrade.cpp:141 (Griswold basic, Adria, Pepin). */
export function shopQlvl(s: CharState): number {
  let q: number;
  if (s.mode === 'coliseum') q = s.clvl * 2;
  else if (isSlowShopMode(s)) q = Math.floor(s.clvl / 2);
  else q = s.clvl;
  q += s.mode === 'coliseum' ? 5 : 2;
  const cap = s.mode === 'coliseum' ? 312 : 16;
  return Math.min(Math.max(q, 6), cap);
}
export function griswoldCap(s: CharState): number {
  return 10 + Math.floor((griswoldBonus(s) * s.clvl) / 10);
}
function grisQ(paramPlusOffset: number, cap: number): number {
  return Math.min(Math.max(paramPlusOffset, 1), cap);
}
/**
 * The 15 quality levels in Griswold's premium shop at the current clvl (MagicItemsGeneration, Item.cpp:11616).
 * Starts with 15 items at GriswoldItemsLevelParam = 1 (+ the slot offset) and climbs one level at a time to clvl,
 * shifting 3 slots and generating 3 new ones per step.
 */
export function griswoldStock(s: CharState, consts: ItemsConst): number[] {
  const cap = griswoldCap(s);
  const off = consts.griswoldOffsets;
  let slots = off.map(o => grisQ(1 + o, cap));
  let param = 1;
  let tries = 250;
  while (param < s.clvl && tries-- > 0) {
    const old = slots;
    param++;
    slots = [
      ...old.slice(3, 13),
      grisQ(off[10] + param, cap),
      old[13],
      grisQ(off[12] + param, cap),
      old[14],
      grisQ(off[14] + param, cap),
    ];
  }
  return slots;
}
export function griswoldExtras(s: CharState): number {
  return s.trader + s.shrewdBuyer + s.griswoldLevel;
}
export function wirtQ(s: CharState): number {
  return Math.min(Math.max(s.clvl, 1), 15 + Math.floor((wirtBonus(s) * s.clvl) / 10));
}
export function wirtExtras(s: CharState): number {
  return s.trader + s.shrewdBuyer;
}
