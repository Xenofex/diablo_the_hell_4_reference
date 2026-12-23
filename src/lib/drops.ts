/**
 * drops.ts — pure, testable evaluation of TH4 v0.774 drop / shop rules.
 *
 * The implementation is split under src/lib/drops/. This module re-exports the public surface
 * so existing imports (the item pages and scripts/check-drops.mjs) stay on one path.
 * Imports inside that folder use a .ts extension so Node can load the graph directly.
 *
 * Everything here mirrors the C++ source (line anchors are into E:\source\the-hell-4-src-main\src):
 *   Item.cpp:9044  GetRandomBaseForMonsterDrop            (normal monster drops)
 *   Item.cpp:9483  GetRandomBaseForHiQualityObjectAndBossDrop (bosses and quest-level chests/objects)
 *   Item.cpp:9912  GetRandomBaseForLowQualityObjectDrop   (ordinary chests / sarcophagi / barrels)
 *   Item.cpp:11484 GetRandomBaseForGriswoldBasicalItems   (Griswold white stock)
 *   Item.cpp:11584 IsValidBaseForGriswoldMagicalItems     (Griswold premium + Wirt base pool)
 *   Item.cpp:11593 GetRandomBaseItemIndexForGriswoldMagicalItem
 *   Item.cpp:11616 MagicItemsGeneration / GenerateNewMagicItemForSale
 *   Item.cpp:11983 GetRandomBaseItemIndexForWirtItem / WirtItemGeneration
 *   Item.cpp:10349 SetupAllItems (quality roll, unique roll, affixes)
 *   Item.cpp:10486 MonsterDropLevel
 *   Item.cpp:3132  ItemLevelByDungeonLevel
 *   Item.cpp:6052  CheckBaseItemClassReq
 *   thehell2.cpp:479  IsOilQuality
 *   thehell2.cpp:492  IsBaseValidForSaleToPlayer (vendor gate)
 *   thehell2.cpp:924  QlvlForMagicItem
 *   thehell2.cpp:932  DropItemWithQlvlFilteredByMagicLevel
 *   PlayerTrade.cpp:121 ShopItemsGenerationByPlayerLevel / :141 ShopQlvl
 *   Monster.cpp:414   spawn pool filter; Monster.cpp:620/737/791 MonsterLevel runtime boosts; :2458 boss +4+3D/4
 *   dataseg.cpp:2797  GriswoldQlvlRandomizationArray; :4193 OilQuality
 *
 * No React, no imports of app data — pass the generated items.json pieces in explicitly so this module can be
 * exercised from plain Node (scripts/check-drops.mjs).
 */

export type { GameModeId, CharState } from './drops/state.ts';

export { GAME_MODES, DEFAULT_STATE, DEFAULT_CLASS_NAMES, EXILE_MASK, isClassic, effDifficulty, isIronNm, isOutbreak, isDark, isColiseum, isTpForbidden, griswoldBonus, wirtBonus } from './drops/state.ts';

export { itemLevelByDungeonLevel, maxReqParam, qlvlForMagicItem, monsterRuntimeLevel, shopQlvl, griswoldCap, griswoldStock, griswoldExtras, wirtQ, wirtExtras } from './drops/formulas.ts';

export type { StatKey, StatCaps } from './drops/gates.ts';

export { STAT_KEYS, STAT_LABEL, reqMax, reqMin, maxReqOf, isExileForbidden, isUncommon, isOilBase, isElixirBase, isSpectralElixir, isPistol, modeGate, statGate, classMaskGate, classGate, capGate, oilGate, cutLimit, spellBanGate } from './drops/gates.ts';

export { monsterBossClassBlocks, chestClassBlocks, shopClassBlocks, poolWarnings, TRAIT_NOTE } from './drops/classPools.ts';

export type { PoolMonster, ShopQ, DropContext } from './drops/context.ts';

export { buildContext } from './drops/context.ts';

export type { SourceKey } from './drops/sources.ts';

export { basicBaseValid, magicBaseValid, vendorGate, SOURCE_KEYS, SOURCE_LABEL, SOURCE_SHORT, quickSourceMask, maskHas } from './drops/sources.ts';

export type { DropCheck, DropSourceVerdict } from './drops/verdicts.ts';

export { evalItem } from './drops/verdicts.ts';

export type { GateKind, DlvlPool, MlvlHit, MlvlLookup, MlvlWindow, ClvlRange, SocketInfo } from './drops/stateless.ts';

export { GATE_CLVLS, GATE_LABEL, GATE_FORMULA, gateBonus, gateNeed, minDlvlForCap, poolByDlvl, monsterDlvlRange, poolMlvlRange, mlvlLookup, neededMlvl, bossNeededMlvl, monsterMlvlWindow, bossMlvlWindow, chestQualityRange, chestMinDlvl, chestAffixWindow, griswoldItemSlots, griswoldClvlRange, wirtQAtClvl, wirtMinClvl, griswoldBasicMinClvl, socketChance, socketInfo, socketableType, uniqueItemQuality, uniqueMinMlvl, uniqueTier, maxMonsterReach, maxChestReach, STATIC_SOURCE_HINT, staticSourceMask, classPoolNotes } from './drops/stateless.ts';

export { itemAffixMask, eligibleAffixes, affixSideChance } from './drops/affixes.ts';
