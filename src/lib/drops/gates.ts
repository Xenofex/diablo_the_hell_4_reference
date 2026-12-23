/**
 * Per-base gates shared by every source: stats, class mask, oils, the cut-from-below limiter, spell bans.
 */
import type { ItemRow, ItemsConst } from '../../types';
import { CODE_PISTOL } from './codes.ts';
import { EXILE_MASK } from './state.ts';

export const STAT_KEYS = ['str', 'mag', 'dex', 'vit'] as const;
export type StatKey = (typeof STAT_KEYS)[number];
export const STAT_LABEL: Record<StatKey, string> = { str: 'STR', mag: 'MAG', dex: 'DEX', vit: 'VIT' };

export interface StatCaps {
  str: number;
  mag: number;
  dex: number;
  vit: number;
}

/** ReqMax of the base template for one stat (r = STR min/max, MAG min/max, DEX min/max, VIT min/max, clvl min/max). */
export function reqMax(item: ItemRow, k: StatKey): number {
  return item.r[{ str: 1, mag: 3, dex: 5, vit: 7 }[k]];
}
export function reqMin(item: ItemRow, k: StatKey): number {
  return item.r[{ str: 0, mag: 2, dex: 4, vit: 6 }[k]];
}
export function maxReqOf(item: ItemRow): number {
  return Math.max(item.r[1], item.r[3], item.r[5], item.r[7]);
}
export function isExileForbidden(item: ItemRow): boolean {
  return (item.f & 1) !== 0;
}
export function isUncommon(item: ItemRow): boolean {
  return (item.f & 4) !== 0;
}
export function isOilBase(item: ItemRow): boolean {
  return item.mc >= 31 && item.mc <= 40;
}
export function isElixirBase(item: ItemRow): boolean {
  return (item.mc >= 10 && item.mc <= 13) || item.mc === 44;
}
export function isSpectralElixir(item: ItemRow): boolean {
  return item.mc === 44;
}
export function isPistol(item: ItemRow): boolean {
  return item.code === CODE_PISTOL;
}

/** `(baseItem.mode + 1) & ((GameMode == GM_CLASSIC) + 1)` — mode 0 TH4-only, 1 Classic-only, 2 both. */
export function modeGate(item: ItemRow, classic: boolean): boolean {
  return ((item.m + 1) & (classic ? 2 : 1)) !== 0;
}
export function statGate(item: ItemRow, cap: StatCaps): boolean {
  return cap.str >= reqMax(item, 'str') && cap.mag >= reqMax(item, 'mag') && cap.dex >= reqMax(item, 'dex') && cap.vit >= reqMax(item, 'vit');
}
export function classMaskGate(item: ItemRow, cls: number): boolean {
  return ((item.mask >>> 0) & (1 << cls)) !== 0;
}
export function classGate(item: ItemRow, cls: number): boolean {
  if (!classMaskGate(item, cls)) return false;
  if (isExileForbidden(item) && ((EXILE_MASK & (1 << cls)) !== 0)) return false;
  return true;
}
export function capGate(item: ItemRow, cap: number): boolean {
  return maxReqOf(item) <= cap;
}
/** IsOilQuality() — only oils (MC_31..MC_40) are ever restricted (thehell2.cpp:479). */
export function oilGate(item: ItemRow, D: number, dlvl: number, consts: ItemsConst): boolean {
  if (!isOilBase(item)) return true;
  return consts.oilQuality[item.mc - 31] <= 24 * D + dlvl;
}
/** Cut-from-below limiter (Item.cpp:9148 / 9570 / 9946). kind 'monster' = monster drops & ordinary chests. */
export function cutLimit(kind: 'monster' | 'boss', D: number, dlvl: number, ironNm: boolean): number {
  if (kind === 'monster') return ironNm ? 8 * D + Math.floor(dlvl / 3) : 6 * D + Math.floor(dlvl / 4);
  return ironNm ? 10 * D + Math.floor((5 * dlvl) / 12) : 8 * D + Math.floor(dlvl / 3);
}

/** Spell-based pool filters from the SKIP_CHECKS blocks (Item.cpp:9084, 9434-9465, 9885-9900, 10083-10100). */
export function spellBanGate(item: ItemRow, ctx: { mp: boolean; tpForbidden: boolean; dark: boolean }): { blocked: boolean; reason?: string } {
  const sp = item.sp;
  if (!ctx.mp && (sp === 32 || sp === 34)) {
    return { blocked: true, reason: 'single-player: Bone Spirit (real resurrect) / Heal Other relicts are excluded' };
  }
  if (ctx.tpForbidden && sp === 7) {
    return { blocked: true, reason: 'Town Portal relicts are excluded in this mode (isTownPortalForbidden)' };
  }
  if (ctx.dark && [7, 42, 10, 6, 40, 19, 17, 15].includes(sp)) {
    return { blocked: true, reason: 'Dark Campaign ban list (town portal, warp, phasing, walls, rings, force wave)' };
  }
  return { blocked: false };
}
