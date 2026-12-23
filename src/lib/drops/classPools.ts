/**
 * Class-only pool filters. Trait and game-changer conditions are not modelled.
 */
import type { ItemRow } from '../../types';
import {
  ARCHER_ROGUE,
  BATTLE_CODES,
  BATTLE_CODES_SHOP,
  BELT_AR_IL,
  BELT_WS_IL,
  BOOT_GIRL_MAGE_IL,
  CASTER_CLASSES,
  CODE_AMULET,
  CODE_AXE,
  CODE_BELT,
  CODE_BOW,
  CODE_BOOTS,
  CODE_GLOVE,
  CODE_HEAVY_ARMOR,
  CODE_HELM,
  CODE_LIGHT_ARMOR,
  CODE_MACE,
  CODE_MID_ARMOR,
  CODE_PISTOL,
  CODE_RING,
  CODE_SWORD,
  GLOVE_GIRL_IL,
  HELM_SUMMONER_IL,
  SUMMONERS,
  WARRIOR_SAVAGE,
  cD,
  cE,
  cG,
  cIM,
  cR,
  cT,
  cW,
  maxThornsHigh,
} from './codes.ts';
import { isClassic, type CharState } from './state.ts';

/**
 * Class-only filters from GetRandomBaseForMonsterDrop (Item.cpp:9165-9430) and the identical tables in
 * GetRandomBaseForHiQualityObjectAndBossDrop (Item.cpp:9640-9800). Trait/GC conditions are ignored here.
 */
export function monsterBossClassBlocks(item: ItemRow, s: CharState): string[] {
  const out: string[] = [];
  const cls = s.cls;
  const code = item.code;
  if (cls === cR && code === CODE_AXE) out.push('Base Rogue: axes are filtered out without the Axepertise trait');
  if ((cls === cT || cls === cD) && code === CODE_BOW) out.push('Trapper / Druid: bows are filtered out');
  if (cls === cG && (code === CODE_SWORD || code === CODE_MACE) && item.loc === 1) out.push('Guardian: one-handed swords and maces are filtered out');
  if (cls === cW && code === CODE_BOW && (item.dly || 0) === 0) out.push('Warrior: bows (not crossbows) are filtered out without the Ranger trait');
  if (cls === cE && item.spec === 1 && BATTLE_CODES.has(code)) out.push('Elementalist: battle-specialised gear is filtered out without the Mamluk trait');
  if (cls === cIM) {
    if ((code === CODE_LIGHT_ARMOR || code === CODE_MID_ARMOR || code === CODE_HEAVY_ARMOR) && maxThornsHigh(item) === 0) out.push('Iron Maiden: body armour without thorns is filtered out');
    if (code === CODE_HELM && item.il > 2 && maxThornsHigh(item) === 0) out.push('Iron Maiden: helms above itemLevel 2 without thorns are filtered out');
  }
  if (code === CODE_GLOVE) {
    if (CASTER_CLASSES.has(cls) && (item.r[1] > 0 || item.r[5] > 0)) out.push('Mage classes: gloves that require STR or DEX are filtered out');
    if (WARRIOR_SAVAGE.has(cls) && item.r[5] > item.r[1]) out.push('Warrior / Savage classes: gloves whose DEX requirement exceeds STR are filtered out');
    if (ARCHER_ROGUE.has(cls) && GLOVE_GIRL_IL.has(item.il)) out.push(`Archer / Rogue classes: gloves of itemLevel ${item.il} are filtered out`);
  }
  if (code === CODE_BOOTS && (ARCHER_ROGUE.has(cls) || CASTER_CLASSES.has(cls)) && BOOT_GIRL_MAGE_IL.has(item.il)) {
    out.push(`Archer / Rogue / Mage classes: boots of itemLevel ${item.il} are filtered out`);
  }
  if (code === CODE_BELT) {
    if (WARRIOR_SAVAGE.has(cls) && BELT_WS_IL.has(item.il)) out.push(`Warrior / Savage classes: belts of itemLevel ${item.il} are filtered out`);
    if (ARCHER_ROGUE.has(cls) && BELT_AR_IL.has(item.il)) out.push(`Archer / Rogue classes: belts of itemLevel ${item.il} are filtered out`);
  }
  if (code === CODE_HELM && SUMMONERS.has(cls) && HELM_SUMMONER_IL.has(item.il)) {
    out.push(`Summoner classes: helms of itemLevel ${item.il} are filtered out`);
  }
  return out;
}

/** Class-only filters in GetRandomBaseForLowQualityObjectDrop (Item.cpp:9958-10100). */
export function chestClassBlocks(item: ItemRow, s: CharState): string[] {
  const out: string[] = [];
  const cls = s.cls;
  const code = item.code;
  if (cls === cR && code === CODE_AXE) out.push('Base Rogue: axes are filtered out without the Axepertise trait');
  if ((cls === cT || cls === cD) && code === CODE_BOW) out.push('Trapper / Druid: bows are filtered out');
  if (cls === cG && (code === CODE_SWORD || code === CODE_MACE) && item.loc === 1) out.push('Guardian: one-handed swords and maces are filtered out');
  if (cls === cW && code === CODE_BOW && (item.dly || 0) === 0) out.push('Warrior: bows (not crossbows) are filtered out without the Ranger trait');
  if (cls === cE && item.spec === 1 && BATTLE_CODES.has(code)) out.push('Elementalist: battle-specialised gear is filtered out without the Mamluk trait');
  return out;
}

/** Class-only filters in IsBaseValidForSaleToPlayer (thehell2.cpp:492-644) — applies to every shop. */
export function shopClassBlocks(item: ItemRow, s: CharState): string[] {
  const out: string[] = [];
  const cls = s.cls;
  const code = item.code;
  if (cls === cR && code === CODE_AXE) out.push('Base Rogue: axes are filtered out without the Axepertise trait');
  if ((cls === cT || cls === cD) && code === CODE_BOW) out.push('Trapper / Druid: bows are filtered out');
  if (cls === cG && (code === CODE_SWORD || code === CODE_MACE) && item.loc !== 2) out.push('Guardian: swords and maces that are not two-handed are filtered out');
  if (cls === cE && item.spec === 1 && BATTLE_CODES_SHOP.has(code)) out.push('Elementalist: battle-specialised gear is filtered out without the Mamluk trait');
  if (cls === cIM) {
    if ((code === CODE_LIGHT_ARMOR || code === CODE_MID_ARMOR || code === CODE_HEAVY_ARMOR || code === CODE_HELM) && maxThornsHigh(item) === 0) {
      out.push('Iron Maiden: body armour and helms without thorns are filtered out');
    }
  }
  if (cls === cW && !isClassic(s) && code === CODE_BOW && (item.dly || 0) !== 1) {
    out.push('Warrior: bows that are not crossbows are filtered out without the Ranger trait');
  }
  return out;
}

/** Extra pool warnings (rules we know about but do not hard-enable). */
export function poolWarnings(item: ItemRow, source: 'monster' | 'boss' | 'chest' | 'goodChest'): string[] {
  const out: string[] = [];
  if (item.code === CODE_PISTOL && (source === 'monster' || source === 'boss')) out.push('Pistols: only drop to characters with the Pistoleer trait (monster/boss paths) — traits are not modelled.');
  if (item.code === 21 && (source === 'monster' || source === 'boss')) out.push('Knives: 66% skip roll — only ~1/3 of passes drop.');
  if (item.code === 22 && (source === 'monster' || source === 'boss')) out.push('Mallets: 66% skip roll (~1/3 drop; never for Paladin trait).');
  if ((item.code === CODE_RING || item.code === CODE_AMULET) && (source === 'monster' || source === 'boss')) {
    out.push('Rings / amulets have extra per-difficulty and class rules (Item.cpp:9395-9460, 9793-9870) that are not modelled.');
  }
  if (item.code === CODE_PISTOL && (source === 'chest' || source === 'goodChest')) out.push('The Pistoleer / class pistol rules are not modelled for chests.');
  return out;
}

export const TRAIT_NOTE =
  'Trait- and GC-specific filters (Mamluk, Pistoleer, Ranger, Paladin, Black Witchery, Old Fashioned, Fechtmeister, TwoTowers, Axepertise, Scissor, Enclave Soldier) are not modelled.';
