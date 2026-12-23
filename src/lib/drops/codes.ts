/**
 * Item-code numbers and the class sets shared by the pool filters.
 * Private to the drop engine — not part of the public drops.ts surface.
 */
import type { ItemRow } from '../../types';

export const CODE_OTHER = 0;
export const CODE_SWORD = 1;
export const CODE_AXE = 2;
export const CODE_BOW = 3;
export const CODE_MACE = 4;
export const CODE_LIGHT_ARMOR = 6;
export const CODE_HELM = 7;
export const CODE_MID_ARMOR = 8;
export const CODE_HEAVY_ARMOR = 9;
export const CODE_STAFF = 10;
export const CODE_GOLD = 11;
export const CODE_RING = 12;
export const CODE_AMULET = 13;
export const CODE_EAR = 14;
export const CODE_GLOVE = 15;
export const CODE_BOOTS = 16;
export const CODE_BELT = 17;
export const CODE_PISTOL = 23;

/** The item codes subject to the "cut from below" limiter (Item.cpp:9145, 9568, 9944). */
export const CUT_CODES = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 16, 17, 18, 19, 20, 21, 22, 23]);

export const cW = 0, cG = 2, cT = 7, cE = 9, cR = 18, cIM = 20, cD = 30;
export const CASTER_CLASSES = new Set([8, 9, 10, 11, 12, 13]);
export const WARRIOR_SAVAGE = new Set([0, 1, 2, 3, 23, 24, 25, 26, 27, 28, 29, 30]);
export const ARCHER_ROGUE = new Set([4, 5, 6, 7, 18, 19, 20, 21, 22]);
export const SUMMONERS = new Set([10, 11, 12]);
export const BATTLE_CODES = new Set([1, 3, 6, 7, 8, 9, 16]); // Elementalist: light/mid/heavy armor, helm, sword, bow, boots
export const BATTLE_CODES_SHOP = new Set([1, 3, 6, 7, 8, 9]); // vendor gate has no boots clause
export const GLOVE_GIRL_IL = new Set([12, 16, 24, 32, 38, 47, 57, 62]);
export const BOOT_GIRL_MAGE_IL = new Set([5, 11, 19, 27, 36, 57, 79, 94, 118, 147]);
export const BELT_WS_IL = new Set([7, 19, 31, 41, 49, 56, 76, 96, 116, 136, 156]);
export const BELT_AR_IL = new Set([13, 25, 37, 46, 53]);
export const HELM_SUMMONER_IL = new Set([9, 15, 19, 21, 27, 34, 44, 55]);
export function maxThornsHigh(item: ItemRow): number {
  return item.th ? item.th[3] : 0;
}
