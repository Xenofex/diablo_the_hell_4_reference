/**
 * Fast per-source predicates and the browser source mask.
 * The exported *Ok helpers are for the detailed verdicts; they are not part of the public surface.
 */
import type { ItemRow } from '../../types';
import { chestClassBlocks, monsterBossClassBlocks, shopClassBlocks } from './classPools.ts';
import { CODE_AMULET, CODE_EAR, CODE_GOLD, CODE_OTHER, CODE_RING, CODE_STAFF, CUT_CODES } from './codes.ts';
import type { DropContext, PoolMonster } from './context.ts';
import { capGate, classGate, cutLimit, isElixirBase, isUncommon, modeGate, oilGate, spellBanGate, statGate } from './gates.ts';

function commonPoolOk(item: ItemRow, ctx: DropContext): boolean {
  return modeGate(item, ctx.classic) && item.ch !== 0;
}

/** Monster drop: monster-independent gates (Item.cpp:9108-9430). */
function monsterBaseGate(item: ItemRow, ctx: DropContext): boolean {
  const D = ctx.D;
  if (ctx.classic) return !spellBanGate(item, ctx).blocked;
  if (!statGate(item, ctx.monCap)) return false;
  if (!classGate(item, ctx.s.cls)) return false;
  if (!ctx.outbreak && !ctx.dark && !capGate(item, ctx.maxReq)) return false;
  if (!ctx.outbreak) {
    if (D === 0) {
      if (isElixirBase(item)) return false;
    } else if (CUT_CODES.has(item.code) && item.il < cutLimit('monster', D, ctx.dlvl, ctx.ironNm)) {
      return false;
    }
  }
  if (monsterBossClassBlocks(item, ctx.s).length) return false;
  if (spellBanGate(item, ctx).blocked) return false;
  return true;
}
/** Monster drop: per-monster availability (Item.cpp:9099-9104). */
function monsterPerMonsterOk(item: ItemRow, ctx: DropContext, pm: PoolMonster): boolean {
  const D = ctx.D;
  if (pm.rt < item.il) return false;
  if (D >= 2 && D < 8 && Math.floor(pm.rt / 8) + D * 8 + 45 < item.il) return false;
  if (D === 1 && item.il > 63) return false;
  return true;
}
export function monsterPass(item: ItemRow, pm: PoolMonster, ctx: DropContext): boolean {
  if (!commonPoolOk(item, ctx)) return false;
  if (!oilGate(item, ctx.D, ctx.dlvl, ctx.consts)) return false;
  // double-weight quirk (Item.cpp:9077-9092): a ChanceToDrop == 2 base is pushed once BEFORE the filters,
  // gated only by IsOilQuality, monster.MonsterLevel >= itemLevel and the spell bans.
  if (item.ch === 2 && pm.rt >= item.il && !spellBanGate(item, ctx).blocked) return true;
  return monsterPerMonsterOk(item, ctx, pm) && monsterBaseGate(item, ctx);
}

export function bossBaseGate(item: ItemRow, ctx: DropContext): boolean {
  if (!commonPoolOk(item, ctx)) return false;
  if (item.code === CODE_OTHER || item.code === CODE_GOLD || item.code === CODE_EAR) return false;
  if (ctx.classic) return !spellBanGate(item, ctx).blocked;
  if (!statGate(item, ctx.bossCap)) return false;
  if (!classGate(item, ctx.s.cls)) return false;
  if (!ctx.outbreak && !ctx.dark && !capGate(item, ctx.maxReq)) return false;
  if (!ctx.outbreak && ctx.D >= 1 && CUT_CODES.has(item.code) && item.il < cutLimit('boss', ctx.D, ctx.dlvl, ctx.ironNm)) return false;
  if (monsterBossClassBlocks(item, ctx.s).length) return false;
  if (spellBanGate(item, ctx).blocked) return false;
  return true;
}
/** Generic boss availability (boss MonsterLevel = base runtime + 4 + floor(3·D/4), Monster.cpp:2458). */
export function bossPerMonsterOk(item: ItemRow, ctx: DropContext, pm: PoolMonster): boolean {
  const D = ctx.D;
  const brt = pm.rt + 4 + Math.floor((3 * D) / 4);
  if (D === 1 && item.il > 63) return false;
  if (D >= 2 && D < 8) return Math.floor(brt / 8) + D * 8 + 45 >= item.il;
  return brt >= item.il;
}

export function chestOk(item: ItemRow, ctx: DropContext): boolean {
  if (!commonPoolOk(item, ctx)) return false;
  if (!oilGate(item, ctx.D, ctx.dlvl, ctx.consts)) return false;
  if (ctx.chestQ < item.il) return false;
  if (ctx.classic) return classGate(item, ctx.s.cls) && !spellBanGate(item, ctx).blocked;
  if (!ctx.outbreak && !ctx.dark && !capGate(item, ctx.maxReq)) return false;
  if (ctx.D >= 1 && CUT_CODES.has(item.code) && item.il < cutLimit('monster', ctx.D, ctx.dlvl, ctx.ironNm)) return false;
  if (!statGate(item, ctx.monCap)) return false;
  if (chestClassBlocks(item, ctx.s).length) return false;
  if (!classGate(item, ctx.s.cls)) return false;
  if (spellBanGate(item, ctx).blocked) return false;
  return true;
}

export function goodChestOk(item: ItemRow, ctx: DropContext): boolean {
  if (!commonPoolOk(item, ctx)) return false;
  if (item.code === CODE_OTHER || item.code === CODE_GOLD || item.code === CODE_EAR) return false;
  if (ctx.chestQ < item.il) return false;
  if (ctx.classic) return !spellBanGate(item, ctx).blocked;
  if (!statGate(item, ctx.bossCap)) return false;
  if (!classGate(item, ctx.s.cls)) return false;
  if (!ctx.outbreak && !ctx.dark && !capGate(item, ctx.maxReq)) return false;
  if (!ctx.outbreak && ctx.D >= 1 && CUT_CODES.has(item.code) && item.il < cutLimit('boss', ctx.D, ctx.dlvl, ctx.ironNm)) return false;
  if (monsterBossClassBlocks(item, ctx.s).length) return false;
  if (spellBanGate(item, ctx).blocked) return false;
  return true;
}

/** IsValidBaseForGriswoldBasicalItems() — Item.cpp:11425-11466 (+ BI_35_BLACKSMITH_OIL override). */
export function basicBaseValid(item: ItemRow): boolean {
  if (item.id === 35) return true; // BI_35_BLACKSMITH_OIL
  if (isUncommon(item)) return false;
  switch (item.code) {
    case CODE_OTHER:
    case CODE_GOLD:
    case CODE_EAR:
    case CODE_RING:
    case CODE_AMULET:
      return false;
    case CODE_STAFF:
      return item.sp === 0;
    default:
      return true;
  }
}
/** IsValidBaseForGriswoldMagicalItems() — Item.cpp:11584. */
export function magicBaseValid(item: ItemRow): boolean {
  return item.code !== CODE_OTHER && item.code !== CODE_GOLD && item.code !== CODE_EAR;
}
/** Vendor stat + class gate shared by every shop (thehell2.cpp:492). */
export function vendorGate(item: ItemRow, ctx: DropContext): boolean {
  if (item.id === 0) return false; // shop loops start at baseItemIndex = 1
  if (!statGate(item, ctx.shopCap)) return false;
  if (!classGate(item, ctx.s.cls)) return false;
  if (shopClassBlocks(item, ctx.s).length) return false;
  return true;
}

export function griswoldBasicOk(item: ItemRow, ctx: DropContext): boolean {
  return (
    item.id !== 0 &&
    modeGate(item, ctx.classic) &&
    item.ch !== 0 &&
    basicBaseValid(item) &&
    vendorGate(item, ctx) &&
    item.il <= ctx.shop.basic
  );
}
export function griswoldPremiumOk(item: ItemRow, ctx: DropContext): boolean {
  if (item.id === 0 || !modeGate(item, ctx.classic) || item.ch === 0 || !magicBaseValid(item)) return false;
  if (!vendorGate(item, ctx)) return false;
  return ctx.shop.grisSlots.some(q => item.il >= Math.floor(q / 4) && item.il <= q);
}
export function wirtOk(item: ItemRow, ctx: DropContext): boolean {
  if (item.id === 0 || !modeGate(item, ctx.classic) || item.ch === 0 || !magicBaseValid(item)) return false;
  if (!vendorGate(item, ctx)) return false;
  return item.il <= ctx.shop.wirtQ;
}

/* ====================================================================== */
/* Source keys & quick mask (browser)                                      */
/* ====================================================================== */
export type SourceKey = 'monster' | 'boss' | 'chest' | 'goodChest' | 'griswoldBasic' | 'griswoldPremium' | 'wirt';
export const SOURCE_KEYS: SourceKey[] = ['monster', 'boss', 'chest', 'goodChest', 'griswoldBasic', 'griswoldPremium', 'wirt'];
export const SOURCE_LABEL: Record<SourceKey, string> = {
  monster: 'Monster drop',
  boss: 'Boss drop',
  chest: 'Ordinary chest',
  goodChest: 'Quest chest',
  griswoldBasic: 'Griswold basic',
  griswoldPremium: 'Griswold premium',
  wirt: 'Wirt',
};
export const SOURCE_SHORT: Record<SourceKey, string> = {
  monster: 'Mob',
  boss: 'Boss',
  chest: 'Chest',
  goodChest: 'Q.Chest',
  griswoldBasic: 'G.Basic',
  griswoldPremium: 'G.Prem',
  wirt: 'Wirt',
};

/** Bit i = SOURCE_KEYS[i] can currently give this base. Fast enough for all 2895 rows per state change. */
export function quickSourceMask(item: ItemRow, ctx: DropContext): number {
  let bits = 0;
  if (commonPoolOk(item, ctx)) {
    if (oilGate(item, ctx.D, ctx.dlvl, ctx.consts) && ctx.pool.length > 0) {
      const anyAvail = ctx.pool.some(pm => monsterPerMonsterOk(item, ctx, pm));
      if (anyAvail && monsterBaseGate(item, ctx)) bits |= 1 << 0;
      else if (item.ch === 2 && !spellBanGate(item, ctx).blocked && ctx.pool.some(pm => pm.rt >= item.il)) bits |= 1 << 0;
    }
    if (ctx.pool.length > 0 && bossBaseGate(item, ctx) && ctx.pool.some(pm => bossPerMonsterOk(item, ctx, pm))) bits |= 1 << 1;
    if (chestOk(item, ctx)) bits |= 1 << 2;
    if (goodChestOk(item, ctx)) bits |= 1 << 3;
  }
  if (griswoldBasicOk(item, ctx)) bits |= 1 << 4;
  if (griswoldPremiumOk(item, ctx)) bits |= 1 << 5;
  if (wirtOk(item, ctx)) bits |= 1 << 6;
  return bits;
}
export function maskHas(bits: number, key: SourceKey): boolean {
  return (bits & (1 << SOURCE_KEYS.indexOf(key))) !== 0;
}
