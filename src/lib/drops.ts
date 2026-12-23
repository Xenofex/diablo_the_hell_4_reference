/**
 * drops.ts — pure, testable evaluation of TH4 v0.774 drop / shop rules.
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
import type { AffixRow, ItemRow, ItemsConst, MonsterRow } from '../types';

/* ====================================================================== */
/* Character state                                                         */
/* ====================================================================== */
export type GameModeId =
  | 'normal'
  | 'hardcore'
  | 'easy'
  | 'hard'
  | 'ironman'
  | 'survival'
  | 'nightmare'
  | 'speedrun'
  | 'coliseum'
  | 'outbreak'
  | 'dark'
  | 'classic';

export const GAME_MODES: { id: GameModeId; label: string; hint: string }[] = [
  { id: 'normal', label: 'Normal (SP)', hint: 'GM_NORMAL — standard game' },
  { id: 'hardcore', label: 'Hardcore', hint: 'GM_HARDCORE — same loot rules as Normal' },
  { id: 'easy', label: 'Easy', hint: 'GM_EASY — same loot rules as Normal' },
  { id: 'hard', label: 'Hard', hint: 'GM_HARD — same loot rules as Normal' },
  { id: 'ironman', label: 'Ironman', hint: 'GM_IRONMAN — slow shops, tighter cut-from-below, no town portal' },
  { id: 'survival', label: 'Survival', hint: 'GM_SURVIVAL — slow shops, higher shop bonus, no town portal' },
  { id: 'nightmare', label: 'Nightmare', hint: 'GM_NIGHTMARE — slow shops, tighter cut-from-below, no town portal' },
  { id: 'speedrun', label: 'Speedrun', hint: 'GM_SPEEDRUN — slow shops, no town portal' },
  { id: 'coliseum', label: 'Coliseum', hint: 'GM_COLISEUM — clvl·2+5 shop qlvl, +10 shop bonus, rares enabled' },
  { id: 'outbreak', label: 'Outbreak', hint: 'GM_OUTBREAK — 28% drop chance, no requirement cap / cut-from-below' },
  { id: 'dark', label: 'Dark Campaign', hint: 'GM_DARK_CAMPAIGN — skips the requirement cap, bans some spells' },
  { id: 'classic', label: 'Classic', hint: 'GM_CLASSIC — TH4 0.774 classic pool, difficulties 0–2 only, stat gate skipped' },
];

export interface CharState {
  /** full class id (PLAYER_FULL_CLASS 0..30, same order as perks.json classes[]) */
  cls: number;
  clvl: number;
  /** DL_0_HORROR (0) .. DL_8_INFERNO (8); classic uses 0..2 */
  difficulty: number;
  /** dungeon level 1..24 */
  dlvl: number;
  /** Base* stats — gear / perk / elixir? remember: only allocated points + elixirs/shrines, NOT item bonuses */
  str: number;
  mag: number;
  dex: number;
  vit: number;
  mode: GameModeId;
  /** multiplayer (MaxCountOfPlayersInGame > 1) */
  mp: boolean;
  /** game changer GC_14_CLEAN_HANDS (+10 shop bonus) */
  cleanHands: boolean;
  /** Trader synergy bonus to shop affix caps: 0, 5, 10, 15, 20, 25, 30 */
  trader: number;
  /** Shrewd Buyer perk bonus to shop affix caps: 0, 2, 4, …, 25 */
  shrewdBuyer: number;
  /** paid Griswold item-level upgrade (0..25) */
  griswoldLevel: number;
  /** magic find % (affects magic/unique roll odds only, never pool eligibility) */
  magicFind: number;
}

/** Defaults match the worked example in docs/item-db-brief.md §3.12 (Warrior, clvl 24, Horror, dlvl 14). */
export const DEFAULT_STATE: CharState = {
  cls: 0,
  clvl: 24,
  difficulty: 0,
  dlvl: 14,
  str: 130,
  mag: 5,
  dex: 34,
  vit: 20,
  mode: 'normal',
  mp: false,
  cleanHands: false,
  trader: 0,
  shrewdBuyer: 0,
  griswoldLevel: 0,
  magicFind: 0,
};

/** Perks.json class list (used only for human names in the detail strings when the app does not pass one). */
export const DEFAULT_CLASS_NAMES = [
  'Warrior', 'Inquisitor', 'Guardian', 'Templar',
  'Archer', 'Scout', 'Sharpshooter', 'Trapper',
  'Mage', 'Elementalist', 'Demonologist', 'Necromancer', 'Beastmaster', 'Warlock',
  'Monk', 'Kensei', 'Shugoki', 'Shinobi',
  'Rogue', 'Assassin', 'Iron Maiden', 'Bombardier', 'Gladiatrix',
  'Savage', 'Berserker', 'Executioner', 'Thraex', 'Murmillo', 'Dimachaerus', 'Secutor', 'Druid',
];

/** IPCM_ANY_EXILE: Executioner(25) + Thraex(26) + Murmillo(27) + Dimachaerus(28) + Secutor(29) */
export const EXILE_MASK = (1 << 25) | (1 << 26) | (1 << 27) | (1 << 28) | (1 << 29);

/* ====================================================================== */
/* Mode / state helpers                                                    */
/* ====================================================================== */
export function isClassic(s: CharState): boolean {
  return s.mode === 'classic';
}
/** Effective difficulty: Classic only has 0..2; otherwise clamp 0..8. */
export function effDifficulty(s: CharState): number {
  const d = Math.max(0, Math.min(8, Math.round(s.difficulty)));
  return s.mode === 'classic' ? Math.min(d, 2) : d;
}
/** `is(GameMode, GM_IRONMAN, GM_NIGHTMARE)` — the two modes with the steeper cut-from-below limiter. */
export function isIronNm(s: CharState): boolean {
  return s.mode === 'ironman' || s.mode === 'nightmare';
}
export function isOutbreak(s: CharState): boolean {
  return s.mode === 'outbreak';
}
export function isDark(s: CharState): boolean {
  return s.mode === 'dark';
}
export function isColiseum(s: CharState): boolean {
  return s.mode === 'coliseum';
}
/** `is(GameMode, GM_IRONMAN, GM_SURVIVAL, GM_NIGHTMARE)` — +1 shop quality bonus tier. */
function isIronShopMode(s: CharState): boolean {
  return s.mode === 'ironman' || s.mode === 'survival' || s.mode === 'nightmare';
}
/** ShopQlvl halves the level for MP / Ironman / Survival / Speedrun / Nightmare. */
function isSlowShopMode(s: CharState): boolean {
  return s.mp || s.mode === 'ironman' || s.mode === 'survival' || s.mode === 'speedrun' || s.mode === 'nightmare';
}
/** isTownPortalForbidden(): GameModeType NIGHTMARE (speedrun/nightmare) or IRON (ironman/survival), or Outbreak. */
export function isTpForbidden(s: CharState): boolean {
  return s.mode === 'ironman' || s.mode === 'survival' || s.mode === 'speedrun' || s.mode === 'nightmare' || s.mode === 'outbreak';
}
/** Griswold premium cap bonus: 6 default, 7 IM/Survival/Nightmare, 10 Clean Hands or Coliseum. */
export function griswoldBonus(s: CharState): number {
  if (s.cleanHands || s.mode === 'coliseum') return 10;
  if (isIronShopMode(s)) return 7;
  return 6;
}
/** Wirt cap bonus: 7 default, 8 IM/Survival/Nightmare, 10 Clean Hands or Coliseum. */
export function wirtBonus(s: CharState): number {
  if (s.cleanHands || s.mode === 'coliseum') return 10;
  if (isIronShopMode(s)) return 8;
  return 7;
}

/* ====================================================================== */
/* Scalar formulas                                                         */
/* ====================================================================== */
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

/* ====================================================================== */
/* Predicates used by every source                                         */
/* ====================================================================== */
const CODE_OTHER = 0;
const CODE_SWORD = 1;
const CODE_AXE = 2;
const CODE_BOW = 3;
const CODE_MACE = 4;
const CODE_LIGHT_ARMOR = 6;
const CODE_HELM = 7;
const CODE_MID_ARMOR = 8;
const CODE_HEAVY_ARMOR = 9;
const CODE_STAFF = 10;
const CODE_GOLD = 11;
const CODE_RING = 12;
const CODE_AMULET = 13;
const CODE_EAR = 14;
const CODE_GLOVE = 15;
const CODE_BOOTS = 16;
const CODE_BELT = 17;
const CODE_PISTOL = 23;

/** The item codes subject to the "cut from below" limiter (Item.cpp:9145, 9568, 9944). */
const CUT_CODES = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 16, 17, 18, 19, 20, 21, 22, 23]);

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
export function spellBanGate(item: ItemRow, ctx: Pick<DropContext, 'mp' | 'tpForbidden' | 'dark'>): { blocked: boolean; reason?: string } {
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

/* ---------- class-only pool filters (traits are NOT modelled) ---------- */
const cW = 0, cG = 2, cT = 7, cE = 9, cR = 18, cIM = 20, cD = 30;
const CASTER_CLASSES = new Set([8, 9, 10, 11, 12, 13]);
const WARRIOR_SAVAGE = new Set([0, 1, 2, 3, 23, 24, 25, 26, 27, 28, 29, 30]);
const ARCHER_ROGUE = new Set([4, 5, 6, 7, 18, 19, 20, 21, 22]);
const SUMMONERS = new Set([10, 11, 12]);
const BATTLE_CODES = new Set([1, 3, 6, 7, 8, 9, 16]); // Elementalist: light/mid/heavy armor, helm, sword, bow, boots
const BATTLE_CODES_SHOP = new Set([1, 3, 6, 7, 8, 9]); // vendor gate has no boots clause
const GLOVE_GIRL_IL = new Set([12, 16, 24, 32, 38, 47, 57, 62]);
const BOOT_GIRL_MAGE_IL = new Set([5, 11, 19, 27, 36, 57, 79, 94, 118, 147]);
const BELT_WS_IL = new Set([7, 19, 31, 41, 49, 56, 76, 96, 116, 136, 156]);
const BELT_AR_IL = new Set([13, 25, 37, 46, 53]);
const HELM_SUMMONER_IL = new Set([9, 15, 19, 21, 27, 34, 44, 55]);
function maxThornsHigh(item: ItemRow): number {
  return item.th ? item.th[3] : 0;
}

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

/* ====================================================================== */
/* Context: everything precomputed for one character state                 */
/* ====================================================================== */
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

/* ====================================================================== */
/* Per-source fast predicates (used by the browser and by the detail view) */
/* ====================================================================== */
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
function monsterPass(item: ItemRow, pm: PoolMonster, ctx: DropContext): boolean {
  if (!commonPoolOk(item, ctx)) return false;
  if (!oilGate(item, ctx.D, ctx.dlvl, ctx.consts)) return false;
  // double-weight quirk (Item.cpp:9077-9092): a ChanceToDrop == 2 base is pushed once BEFORE the filters,
  // gated only by IsOilQuality, monster.MonsterLevel >= itemLevel and the spell bans.
  if (item.ch === 2 && pm.rt >= item.il && !spellBanGate(item, ctx).blocked) return true;
  return monsterPerMonsterOk(item, ctx, pm) && monsterBaseGate(item, ctx);
}

function bossBaseGate(item: ItemRow, ctx: DropContext): boolean {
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
function bossPerMonsterOk(item: ItemRow, ctx: DropContext, pm: PoolMonster): boolean {
  const D = ctx.D;
  const brt = pm.rt + 4 + Math.floor((3 * D) / 4);
  if (D === 1 && item.il > 63) return false;
  if (D >= 2 && D < 8) return Math.floor(brt / 8) + D * 8 + 45 >= item.il;
  return brt >= item.il;
}

function chestOk(item: ItemRow, ctx: DropContext): boolean {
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

function goodChestOk(item: ItemRow, ctx: DropContext): boolean {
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

function griswoldBasicOk(item: ItemRow, ctx: DropContext): boolean {
  return (
    item.id !== 0 &&
    modeGate(item, ctx.classic) &&
    item.ch !== 0 &&
    basicBaseValid(item) &&
    vendorGate(item, ctx) &&
    item.il <= ctx.shop.basic
  );
}
function griswoldPremiumOk(item: ItemRow, ctx: DropContext): boolean {
  if (item.id === 0 || !modeGate(item, ctx.classic) || item.ch === 0 || !magicBaseValid(item)) return false;
  if (!vendorGate(item, ctx)) return false;
  return ctx.shop.grisSlots.some(q => item.il >= Math.floor(q / 4) && item.il <= q);
}
function wirtOk(item: ItemRow, ctx: DropContext): boolean {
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

/* ====================================================================== */
/* Detailed verdicts (item detail page)                                    */
/* ====================================================================== */
export interface DropCheck {
  ok: boolean;
  label: string;
  detail: string;
  skipped?: boolean;
  warn?: boolean;
}
export interface DropSourceVerdict {
  key: SourceKey;
  ok: boolean;
  headline: string;
  quality: string[];
  checks: DropCheck[];
  notes: string[];
  /** union affix quality window (min..max) for the list of eligible affixes */
  affixWindow?: { min: number; max: number; good: boolean };
  pool?: { total: number; ok: number; mlvlMin: number; mlvlMax: number; okMlvlMin?: number; okMlvlMax?: number };
}

function classNamesFor(mask: number, classes: string[]): string {
  const inc: string[] = [];
  for (let i = 0; i < classes.length; i++) if ((mask >>> 0) & (1 << i)) inc.push(classes[i]);
  if (inc.length === classes.length) return 'all 31 classes';
  if (!inc.length) return 'no class';
  if (inc.length <= 6) return inc.join(', ');
  return inc.slice(0, 6).join(', ') + ` +${inc.length - 6} more`;
}

function modeChanceChecks(item: ItemRow, ctx: DropContext): DropCheck[] {
  const modeOk = modeGate(item, ctx.classic);
  const modeWord = item.m === 0 ? 'TH4 only' : item.m === 1 ? 'Classic only' : 'TH4 + Classic';
  const play = ctx.classic ? 'Classic' : 'TH4';
  const chOk = item.ch !== 0;
  return [
    {
      ok: modeOk,
      label: 'Game pool',
      detail: `base is ${modeWord}; you play ${play} → ${modeOk ? 'in pool' : 'not in pool'}`,
    },
    {
      ok: chOk,
      label: 'ChanceToDrop',
      detail:
        item.ch === 0
          ? 'ChanceToDrop = 0 — this base never drops or appears in shops'
          : item.ch === 1
            ? 'ChanceToDrop = 1 — normal weight'
            : 'ChanceToDrop = 2 — double weight (a monster drop also gets one uncapped copy)',
    },
  ];
}

function oilCheck(item: ItemRow, ctx: DropContext): DropCheck {
  if (!isOilBase(item)) return { ok: true, skipped: true, label: 'Oil availability', detail: 'not an oil (MC_31..MC_40)' };
  const v = ctx.consts.oilQuality[item.mc - 31];
  const lim = 24 * ctx.D + ctx.dlvl;
  return { ok: v <= lim, label: 'Oil availability', detail: `OilQuality ${v} ≤ 24·${ctx.D} + ${ctx.dlvl} = ${lim}` };
}

function statCheck(item: ItemRow, ctx: DropContext, kind: 'monster' | 'boss' | 'shop'): DropCheck {
  const cap = kind === 'monster' ? ctx.monCap : kind === 'boss' ? ctx.bossCap : ctx.shopCap;
  const add = kind === 'monster' ? Math.floor(ctx.clvl / 2) + 25 : kind === 'boss' ? Math.floor((9 * ctx.clvl) / 15) + 10 : Math.floor(ctx.clvl / 2) + 15;
  const formula =
    kind === 'monster'
      ? `Base + floor(${ctx.clvl}/2) + 25 = Base + ${add}`
      : kind === 'boss'
        ? `Base + floor(9·${ctx.clvl}/15) + 10 = Base + ${add}`
        : `min(Base + floor(${ctx.clvl}/2) + 15, 765) = min(Base + ${add}, 765)`;
  const parts: string[] = [];
  let ok = true;
  for (const k of STAT_KEYS) {
    const need = reqMax(item, k);
    if (need <= 0 && cap[k] >= 0) continue;
    const good = cap[k] >= need;
    if (!good) ok = false;
    parts.push(good ? `${STAT_LABEL[k]} ${cap[k]} ≥ ${need}` : `${STAT_LABEL[k]} ${cap[k]} < ${need} (short by ${need - cap[k]})`);
  }
  const detail = parts.length ? `${formula}: ${parts.join(' · ')}` : `${formula}: this base has no stat requirements (all ReqMax = 0)`;
  return { ok, label: 'Base stat gate', detail };
}

function classCheck(item: ItemRow, ctx: DropContext): DropCheck {
  const cls = ctx.s.cls;
  const cname = ctx.classes[cls] ?? `class ${cls}`;
  const maskOk = classMaskGate(item, cls);
  const exileBad = isExileForbidden(item) && ((EXILE_MASK & (1 << cls)) !== 0);
  const ok = maskOk && !exileBad;
  let detail = `you are ${cname} (bit ${cls}); base class mask ${item.mask >>> 0} = ${classNamesFor(item.mask, ctx.classes)} → ${maskOk ? 'allowed' : 'not allowed'}`;
  if (isExileForbidden(item)) detail += `; base is forbidden to Exiles (Executioner / Gladiator subclasses)${exileBad ? ' → blocked' : ' (you are not an Exile)'}`;
  return { ok, label: 'Class requirement', detail };
}

function capCheck(item: ItemRow, ctx: DropContext, gate: 'monster' | 'boss' | 'chest'): DropCheck {
  const mx = maxReqOf(item);
  const lim = ctx.maxReq;
  const canSkip = gate === 'chest' || gate === 'monster' || gate === 'boss';
  if (ctx.outbreak && canSkip) {
    return { ok: true, skipped: true, label: 'Requirement cap', detail: `Outbreak skips the cap (would be ${lim} at dlvl ${ctx.dlvl})` };
  }
  if (ctx.dark && canSkip) {
    return { ok: true, skipped: true, label: 'Requirement cap', detail: `Dark Campaign jumps past the cap check (would be ${lim})` };
  }
  return {
    ok: mx <= lim,
    label: 'Requirement cap',
    detail: `highest ReqMax ${mx} ${mx <= lim ? '≤' : '>'} ${lim} = 20 + 110·${ctx.D} + 5·${ctx.dlvl}`,
  };
}

function cutCheck(item: ItemRow, ctx: DropContext, kind: 'monster' | 'boss', skipOutbreak: boolean): DropCheck {
  if (!CUT_CODES.has(item.code)) return { ok: true, skipped: true, label: 'Cut from below', detail: 'not an equippable item code — no minimum itemLevel' };
  if (ctx.D === 0) return { ok: true, skipped: true, label: 'Cut from below', detail: 'Horror (Difficulty 0) has no cut-from-below limiter' };
  if (skipOutbreak && ctx.outbreak) return { ok: true, skipped: true, label: 'Cut from below', detail: 'Outbreak skips the cut-from-below limiter' };
  const lim = cutLimit(kind, ctx.D, ctx.dlvl, ctx.ironNm);
  const expr =
    kind === 'monster'
      ? ctx.ironNm
        ? `8·${ctx.D} + floor(${ctx.dlvl}/3)`
        : `6·${ctx.D} + floor(${ctx.dlvl}/4)`
      : ctx.ironNm
        ? `10·${ctx.D} + floor(5·${ctx.dlvl}/12)`
        : `8·${ctx.D} + floor(${ctx.dlvl}/3)`;
  return { ok: item.il >= lim, label: 'Cut from below', detail: `itemLevel ${item.il} ${item.il >= lim ? '≥' : '<'} ${lim} = ${expr}` };
}

function spellCheck(item: ItemRow, ctx: DropContext): DropCheck {
  const ban = spellBanGate(item, ctx);
  if (ban.blocked) return { ok: false, label: 'Spell / relict filter', detail: ban.reason ?? 'blocked' };
  return { ok: true, skipped: true, label: 'Spell / relict filter', detail: 'no spell restriction applies to this base' };
}

function classBlocksCheck(blocks: string[]): DropCheck {
  if (!blocks.length) return { ok: true, skipped: true, label: 'Class-specific pool filters', detail: 'no class-only filter applies' };
  return { ok: false, label: 'Class-specific pool filters', detail: blocks.join('; ') };
}

function poolSummary(okMlvl: number[], ctx: DropContext, withRuntime: boolean): string {
  const total = ctx.pool.length;
  const n = okMlvl.length;
  if (!total) return `dlvl ${ctx.dlvl} spawn pool is empty`;
  const base = `dlvl ${ctx.dlvl} pool: ${total} monster types (mlvl ${ctx.poolMlvlMin}–${ctx.poolMlvlMax}` + (withRuntime ? `, runtime MLVL ${ctx.poolRtMin}–${ctx.poolRtMax}` : '') + ')';
  if (!n) return `${base} — 0 pass`;
  return `${base} — ${n} of ${total} pass (mlvl ${Math.min(...okMlvl)}–${Math.max(...okMlvl)})`;
}

function evalMonster(item: ItemRow, ctx: DropContext): DropSourceVerdict {
  const checks: DropCheck[] = [];
  const notes: string[] = [];
  const mc = modeChanceChecks(item, ctx);
  checks.push(...mc);
  const oil = oilCheck(item, ctx);
  checks.push(oil);
  const poolOk = ctx.pool.map(pm => monsterPass(item, pm, ctx));
  const okPool = ctx.pool.filter((_, i) => poolOk[i]);
  const okMlvl = okPool.map(pm => pm.m.mlvl);
  const ok = okPool.length > 0;

  // availability
  const availOk = ctx.pool.length > 0 && ctx.poolRtMax >= item.il;
  checks.push({
    ok: availOk,
    label: 'Monster level availability',
    detail: ctx.pool.length
      ? `needs runtime MLVL ≥ itemLevel ${item.il}; pool runtime MLVL runs ${ctx.poolRtMin}–${ctx.poolRtMax} (= base mlvl ${ctx.poolMlvlMin}–${ctx.poolMlvlMax} + 15·${ctx.D})`
      : 'no monsters in the spawn pool',
  });
  if (ctx.D >= 2 && ctx.D < 8) {
    const mx = Math.floor(ctx.poolRtMax / 8) + ctx.D * 8 + 45;
    checks.push({
      ok: mx >= item.il,
      label: 'Doom..Destruction availability',
      detail: `floor(runtime MLVL/8) + 8·${ctx.D} + 45 = ${mx} ${mx >= item.il ? '≥' : '<'} itemLevel ${item.il} (at highest pool runtime ${ctx.poolRtMax})`,
    });
  } else if (ctx.D === 1) {
    checks.push({ ok: item.il <= 63, label: 'Purgatory cap', detail: `itemLevel ${item.il} ${item.il <= 63 ? '≤' : '>'} 63` });
  }
  if (ctx.classic) {
    checks.push({ ok: true, skipped: true, label: 'Stat gate / req cap / class / cut', detail: 'Classic jumps straight to SKIP_CHECKS (only availability, oil and spell filters apply)' });
  } else {
    checks.push(statCheck(item, ctx, 'monster'));
    checks.push(classCheck(item, ctx));
    checks.push(capCheck(item, ctx, 'monster'));
    if (ctx.outbreak) {
      checks.push({ ok: true, skipped: true, label: 'Elixirs on Horror', detail: 'Outbreak skips the elixir / cut-from-below block' });
      checks.push({ ok: true, skipped: true, label: 'Cut from below', detail: 'Outbreak skips the cut-from-below limiter' });
    } else if (ctx.D === 0) {
      checks.push(
        isElixirBase(item)
          ? { ok: false, label: 'Elixirs on Horror', detail: 'elixirs (MC_10..MC_13, MC_44) never drop on Horror' }
          : { ok: true, skipped: true, label: 'Elixirs on Horror', detail: 'elixirs are excluded on Horror; this is not an elixir' },
      );
      checks.push({ ok: true, skipped: true, label: 'Cut from below', detail: 'Horror (Difficulty 0) has no cut-from-below limiter' });
    } else {
      checks.push({ ok: true, skipped: true, label: 'Elixirs on Horror', detail: 'elixirs are not blocked outside Horror (Spectral Elixir only passes 1/9 of the time)' });
      checks.push(cutCheck(item, ctx, 'monster', true));
    }
    checks.push(classBlocksCheck(monsterBossClassBlocks(item, ctx.s)));
  }
  checks.push(spellCheck(item, ctx));
  checks.push({ ok, label: 'Pool result', detail: poolSummary(okMlvl, ctx, true) });

  if (item.ch === 2) notes.push('ChanceToDrop = 2: one copy is also pushed before the stat/cap/class filters whenever a pool monster has runtime MLVL ≥ itemLevel.');
  if (ctx.D > 0 && isSpectralElixir(item)) notes.push('Spectral Elixir: only a 1-in-9 chance when it passes (RNG(9) ≥ 1 skips).');
  notes.push(...poolWarnings(item, 'monster'));
  notes.push(TRAIT_NOTE + ' Class glove/boot/belt/helm tables ARE modelled for monster drops.');

  const quality: string[] = [];
  let affixWindow: DropSourceVerdict['affixWindow'];
  if (ok) {
    const qMin = Math.min(...okMlvl);
    const qMax = Math.max(...okMlvl);
    const mqMin = qlvlForMagicItem(qMin, ctx.D);
    const mqMax = qlvlForMagicItem(qMax, ctx.D);
    quality.push(`White / unique qlvl = monster mlvl: ${qMin}–${qMax}`);
    quality.push(`Magic / rare qlvl = floor(mlvl/3) + 20·${ctx.D} + 3: ${mqMin}–${mqMax} → affix window ${Math.floor(mqMin / 2)}–${mqMax}`);
    quality.push(`Affix window per monster: [floor(qlvl/2), qlvl] — e.g. mlvl ${qMin} → ${Math.floor(mqMin / 2)}–${mqMin}, mlvl ${qMax} → ${Math.floor(mqMax / 2)}–${mqMax}`);
    affixWindow = { min: Math.floor(mqMin / 2), max: mqMax, good: false };
    notes.push('Magic items: 5% + qlvl% chance to roll magic (or forced for staves / IsUncommon); 2/3 of non-good rolls are treated as "good" (no cursed affixes).');
  } else if (ctx.pool.length) {
    const mqMin = qlvlForMagicItem(ctx.poolMlvlMin, ctx.D);
    const mqMax = qlvlForMagicItem(ctx.poolMlvlMax, ctx.D);
    quality.push(`If it dropped, the pool would give white/unique qlvl ${ctx.poolMlvlMin}–${ctx.poolMlvlMax} and magic qlvl ${mqMin}–${mqMax} (affixes ${Math.floor(mqMin / 2)}–${mqMax}).`);
  }

  return {
    key: 'monster',
    ok,
    headline: ok ? `Yes — drops from ${okPool.length} of ${ctx.pool.length} pool monsters` : 'No — cannot drop from monsters at this state',
    quality,
    checks,
    notes,
    affixWindow,
    pool: { total: ctx.pool.length, ok: okPool.length, mlvlMin: ctx.poolMlvlMin, mlvlMax: ctx.poolMlvlMax, okMlvlMin: okMlvl.length ? Math.min(...okMlvl) : undefined, okMlvlMax: okMlvl.length ? Math.max(...okMlvl) : undefined },
  };
}

function evalBoss(item: ItemRow, ctx: DropContext): DropSourceVerdict {
  const checks: DropCheck[] = [];
  const notes: string[] = [];
  checks.push(...modeChanceChecks(item, ctx));
  const excluded = item.code === CODE_OTHER || item.code === CODE_GOLD || item.code === CODE_EAR;
  checks.push({ ok: !excluded, label: 'Base exclusions', detail: excluded ? 'IC_0_OTHER / IC_11_GOLD / IC_14_EAR never drop from bosses or chests' : 'not OTHER / GOLD / EAR' });
  const bossRtMin = ctx.pool.length ? ctx.poolRtMin + 4 + Math.floor((3 * ctx.D) / 4) : 0;
  const bossRtMax = ctx.pool.length ? ctx.poolRtMax + 4 + Math.floor((3 * ctx.D) / 4) : 0;
  const okPool = ctx.pool.filter(pm => bossBaseGate(item, ctx) && bossPerMonsterOk(item, ctx, pm));
  const ok = okPool.length > 0;
  const okMlvl = okPool.map(pm => pm.m.mlvl);

  checks.push({
    ok: ctx.pool.length > 0 && (ctx.D >= 2 && ctx.D < 8 ? Math.floor(bossRtMax / 8) + ctx.D * 8 + 45 >= item.il : bossRtMax >= item.il) && (ctx.D !== 1 || item.il <= 63),
    label: 'Boss availability',
    detail:
      ctx.D >= 2 && ctx.D < 8
        ? `generic boss MLVL ${bossRtMin}–${bossRtMax} (base runtime + 4 + floor(3·${ctx.D}/4)); floor(MLVL/8) + 8·${ctx.D} + 45 = ${Math.floor(bossRtMax / 8) + ctx.D * 8 + 45} ≥ itemLevel ${item.il}?`
        : `generic boss MLVL ${bossRtMin}–${bossRtMax} (base runtime + 4 + floor(3·${ctx.D}/4)) ≥ itemLevel ${item.il}${ctx.D === 1 ? ` and itemLevel ≤ 63` : ''}`,
  });
  if (ctx.classic) {
    checks.push({ ok: true, skipped: true, label: 'Stat gate / req cap / class / cut', detail: 'Classic jumps straight to SKIP_CHECKS (only availability, exclusions and spell filters apply)' });
  } else {
    checks.push(statCheck(item, ctx, 'boss'));
    checks.push(classCheck(item, ctx));
    checks.push(capCheck(item, ctx, 'boss'));
    checks.push(cutCheck(item, ctx, 'boss', true));
    checks.push(classBlocksCheck(monsterBossClassBlocks(item, ctx.s)));
  }
  checks.push(spellCheck(item, ctx));
  checks.push({ ok, label: 'Boss result', detail: ctx.pool.length ? `${okPool.length} of ${ctx.pool.length} generic boss base types pass` : 'spawn pool is empty' });

  notes.push('Boss list is not in the data: a generic boss is assumed (base monster runtime MLVL + 4 + floor(3·Difficulty/4), Monster.cpp:2458). Hand-coded boss MonsterLevel overrides (Monster.cpp:2458-2950) are not modelled.');
  notes.push('Named-boss drop-level overrides (MonsterDropLevel, Item.cpp:10486): Butcher 12+D, Skeleton King 20+D (SP), Hephasto 57, Lich King 56, Mordessa 55, Wielder of Shadowfang 56.');
  notes.push('Bosses roll quality +4 and count as "good" items (no cursed affixes, unique chance ×10).');
  notes.push(...poolWarnings(item, 'boss'));
  notes.push(TRAIT_NOTE + ' Class glove/boot/belt/helm tables ARE modelled for bosses.');

  const quality: string[] = [];
  let affixWindow: DropSourceVerdict['affixWindow'];
  if (ok) {
    const qMin = Math.min(...okMlvl);
    const qMax = Math.max(...okMlvl);
    const mqMin = qlvlForMagicItem(qMin, ctx.D) + 4;
    const mqMax = qlvlForMagicItem(qMax, ctx.D) + 4;
    quality.push(`Boss qlvl = MonsterDropLevel (base mlvl, see overrides): ${qMin}–${qMax}`);
    quality.push(`Quality +4: white / unique tier at ${qMin + 4}–${qMax + 4}`);
    quality.push(`Magic / rare at QlvlForMagicItem(qlvl) + 4: ${mqMin}–${mqMax} → affix window ${Math.floor(mqMin / 2)}–${mqMax}`);
    affixWindow = { min: Math.floor(mqMin / 2), max: mqMax, good: true };
  }
  return {
    key: 'boss',
    ok,
    headline: ok ? `Yes — generic boss can drop it (${okPool.length} of ${ctx.pool.length} base types)` : 'No — blocked for a generic boss at this state',
    quality,
    checks,
    notes,
    affixWindow,
    pool: { total: ctx.pool.length, ok: okPool.length, mlvlMin: ctx.poolMlvlMin, mlvlMax: ctx.poolMlvlMax, okMlvlMin: okMlvl.length ? Math.min(...okMlvl) : undefined, okMlvlMax: okMlvl.length ? Math.max(...okMlvl) : undefined },
  };
}

function evalChest(item: ItemRow, ctx: DropContext): DropSourceVerdict {
  const checks: DropCheck[] = [];
  const notes: string[] = [];
  checks.push(...modeChanceChecks(item, ctx));
  checks.push(oilCheck(item, ctx));
  checks.push({
    ok: ctx.chestQ >= item.il,
    label: 'Chest quality reach',
    detail: `itemLevel ${item.il} ${ctx.chestQ >= item.il ? '≤' : '>'} 2·IL = 2·${ctx.il} = ${ctx.chestQ}`,
  });
  if (ctx.classic) {
    checks.push({ ok: true, skipped: true, label: 'Stat gate / req cap / cut / class extras', detail: 'Classic jumps to SKIP_CHECKS (still checks class mask + spell filters)' });
    checks.push(classCheck(item, ctx));
  } else {
    checks.push(capCheck(item, ctx, 'chest'));
    checks.push(cutCheck(item, ctx, 'monster', false));
    checks.push(statCheck(item, ctx, 'monster'));
    checks.push(classBlocksCheck(chestClassBlocks(item, ctx.s)));
    checks.push(classCheck(item, ctx));
  }
  checks.push(spellCheck(item, ctx));
  const ok = chestOk(item, ctx);
  checks.push({ ok, label: 'Chest result', detail: ok ? 'base is in the ordinary chest pool' : 'base is excluded from the ordinary chest pool' });

  notes.push('Ordinary chests / sarcophagi / barrels: 75% of drops are gold first (RNG(100) > 25); only the remaining ~25% roll a base from this pool.');
  notes.push('Low-quality objects have no Doom..Destruction formula, no Purgatory ≤ 63 cap and no elixir restriction — only the checks above.');
  if (ctx.s.cls === cIM) notes.push('Iron Maiden: 50% RNG skip roll for thornless gloves / boots / helm / body armour in the low-quality chest path — not modelled as a hard block.');
  notes.push('Other class RNG filters (Scout bows 70%, etc.) and trait filters are not modelled.');
  notes.push(TRAIT_NOTE);

  const quality: string[] = [
    `item quality = 2·IL = 2·${ctx.il} = ${ctx.chestQ} (bases: itemLevel ≤ ${ctx.chestQ})`,
    `Affix window: itemQuality >> 1 … itemQuality = ${ctx.il}–${ctx.chestQ}`,
    `Magic chance: 5% + qlvl% (qlvl ${ctx.chestQ})`,
  ];
  return {
    key: 'chest',
    ok,
    headline: ok ? 'Yes — can come from ordinary chests / objects here' : 'No — excluded from ordinary chests at this state',
    quality,
    checks,
    notes,
    affixWindow: { min: ctx.il, max: ctx.chestQ, good: false },
  };
}

function evalGoodChest(item: ItemRow, ctx: DropContext): DropSourceVerdict {
  const checks: DropCheck[] = [];
  const notes: string[] = [];
  checks.push(...modeChanceChecks(item, ctx));
  const excluded = item.code === CODE_OTHER || item.code === CODE_GOLD || item.code === CODE_EAR;
  checks.push({ ok: !excluded, label: 'Base exclusions', detail: excluded ? 'IC_0_OTHER / IC_11_GOLD / IC_14_EAR never drop from quest chests' : 'not OTHER / GOLD / EAR' });
  checks.push({
    ok: ctx.chestQ >= item.il,
    label: 'Quest chest quality reach',
    detail: `itemLevel ${item.il} ${ctx.chestQ >= item.il ? '≤' : '>'} 2·IL = 2·${ctx.il} = ${ctx.chestQ}`,
  });
  if (ctx.classic) {
    checks.push({ ok: true, skipped: true, label: 'Stat gate / req cap / class / cut', detail: 'Classic jumps straight to SKIP_CHECKS (only availability, exclusions and spell filters apply)' });
  } else {
    checks.push(statCheck(item, ctx, 'boss'));
    checks.push(classCheck(item, ctx));
    checks.push(capCheck(item, ctx, 'boss'));
    checks.push(cutCheck(item, ctx, 'boss', true));
    checks.push(classBlocksCheck(monsterBossClassBlocks(item, ctx.s)));
  }
  checks.push(spellCheck(item, ctx));
  const ok = goodChestOk(item, ctx);
  checks.push({ ok, label: 'Quest chest result', detail: ok ? 'base is in the quest-level chest pool' : 'base is excluded from the quest-level chest pool' });

  notes.push('Quest-level ("good") chests and object-death drops use the boss pool: boss stat gate, boss cut-from-below, exclusions.');
  notes.push('Every item is magic-quality or better (IsGoodMagicItem forces the roll); only NotCursed affixes are allowed.');
  notes.push('Unique roll: ChanceUniqueMob = 1 → 0.1% (plus magic find / 4).');
  notes.push(TRAIT_NOTE + ' Class glove/boot/belt/helm tables ARE modelled here (boss table).');

  const quality: string[] = [
    `item quality = 2·IL = ${ctx.chestQ} (bases: itemLevel ≤ ${ctx.chestQ})`,
    `Forced magic or better; affix window ${ctx.il}–${ctx.chestQ}, good items only (no cursed affixes)`,
    `Unique roll at quality ${ctx.chestQ}: ChanceUniqueMob ${ctx.consts.chanceUniqueMob}/1000`,
  ];
  return {
    key: 'goodChest',
    ok,
    headline: ok ? 'Yes — can come from quest-level chests / good objects here' : 'No — excluded from quest-level chests at this state',
    quality,
    checks,
    notes,
    affixWindow: { min: ctx.il, max: ctx.chestQ, good: true },
  };
}

function vendorChecks(item: ItemRow, ctx: DropContext, extra: DropCheck[]): DropCheck[] {
  return [...extra, statCheck(item, ctx, 'shop'), classCheck(item, ctx), classBlocksCheck(shopClassBlocks(item, ctx.s))];
}

function evalGriswoldBasic(item: ItemRow, ctx: DropContext): DropSourceVerdict {
  const checks: DropCheck[] = [...modeChanceChecks(item, ctx)];
  const validBase = basicBaseValid(item);
  let baseDetail: string;
  if (item.id === 35) baseDetail = 'BI_35_BLACKSMITH_OIL — always allowed in the basic stock';
  else if (isUncommon(item)) baseDetail = 'IsUncommon = 1 — excluded';
  else if (item.code === CODE_OTHER || item.code === CODE_GOLD || item.code === CODE_EAR || item.code === CODE_RING || item.code === CODE_AMULET) baseDetail = 'code is OTHER / GOLD / EAR / RING / AMULET — excluded';
  else if (item.code === CODE_STAFF) baseDetail = item.sp === 0 ? 'plain staff (SpellNumber 0) — allowed' : 'spell staff (nonzero SpellNumber) — excluded';
  else baseDetail = 'base code allowed (not uncommon, not rare/excluded type)';
  if (item.id === 0) baseDetail = 'base index 0 (Gold) — the shop loop starts at index 1';
  checks.push({ ok: item.id !== 0 && validBase, label: 'Griswold basic validity', detail: baseDetail });
  checks.push({
    ok: item.il <= ctx.shop.basic,
    label: 'Basic stock qlvl',
    detail: `itemLevel ${item.il} ${item.il <= ctx.shop.basic ? '≤' : '>'} ShopQlvl ${ctx.shop.basic} (${ctx.coliseum ? 'clvl·2+5' : isSlowShopMode(ctx.s) ? `floor(clvl/2)+2 = floor(${ctx.clvl}/2)+2` : 'clvl + 2'}, clamped to [6, 16])`,
  });
  checks.push(...vendorChecks(item, ctx, []));
  const ok = griswoldBasicOk(item, ctx);
  checks.push({ ok, label: 'Griswold basic result', detail: ok ? 'base is in the white stock pool' : 'base is excluded from the white stock pool' });
  return {
    key: 'griswoldBasic',
    ok,
    headline: ok ? `Yes — white stock, qlvl ${ctx.shop.basic}` : 'No — not in Griswold basic stock at this state',
    quality: [`White only (no affixes); itemLevel ≤ ${ctx.shop.basic}; quality = ShopQlvl ${ctx.shop.basic}`, '10–24 items per town visit; ChanceToDrop = 2 would double the weight (none in v0.774).'],
    checks,
    notes: ['Rolled requirements are RngFromRange(Min, Max); price must stay ≤ 200 000 or the item is rerolled.', 'Trait / GC shop filters (Pistoleer, Ranger, Mamluk, Enclave Soldier, Fechtmeister, TwoTowers, Scissor, Black Witchery, Old Fashioned) are not modelled.'],
  };
}

function evalGriswoldPremium(item: ItemRow, ctx: DropContext): DropSourceVerdict {
  const checks: DropCheck[] = [...modeChanceChecks(item, ctx)];
  const excl = !magicBaseValid(item);
  checks.push({ ok: !excl, label: 'Griswold magic validity', detail: excl ? 'code is OTHER / GOLD / EAR — excluded' : 'code allowed (only OTHER / GOLD / EAR are excluded)' });
  const q = ctx.shop.grisSlots.find(qq => item.il >= Math.floor(qq / 4) && item.il <= qq);
  checks.push({
    ok: q !== undefined,
    label: 'Base itemLevel band',
    detail: q !== undefined
      ? `itemLevel ${item.il} fits slot q ${q}: floor(${q}/4) = ${Math.floor(q / 4)} ≤ ${item.il} ≤ ${q}`
      : `itemLevel ${item.il} fits no slot q ∈ {${ctx.shop.grisQMin}…${ctx.shop.grisQMax}} (needs floor(q/4) ≤ itemLevel ≤ q)`,
  });
  checks.push(...vendorChecks(item, ctx, []));
  const ok = griswoldPremiumOk(item, ctx);
  checks.push({ ok, label: 'Griswold premium result', detail: ok ? 'base is in the magic stock pool' : 'base is excluded from the magic stock pool' });
  const qMax = ctx.shop.grisQMax;
  const extras = ctx.shop.grisExtras;
  const admittedSlots = ctx.shop.grisSlots.filter(qq => item.il >= Math.floor(qq / 4) && item.il <= qq);
  const affixMin = Math.floor((admittedSlots.length ? Math.min(...admittedSlots) : ctx.shop.grisQMin) / 2);
  const affixMax = (admittedSlots.length ? Math.max(...admittedSlots) : ctx.shop.grisQMax) + extras;
  return {
    key: 'griswoldPremium',
    ok,
    headline: ok ? `Yes — Griswold premium, qlvl ${qMax}` : 'No — not in Griswold premium stock at this state',
    quality: [
      `slot qlvl ${ctx.shop.grisQMin}–${ctx.shop.grisQMax} (cap ${ctx.shop.grisCap} = 10 + floor(${griswoldBonus(ctx.s)}·${ctx.clvl}/10)); ${ctx.consts.griswoldSlots} slots`,
      `At the top slot q = ${qMax}: bases itemLevel ${Math.floor(qMax / 4)}–${qMax}, affixes floor(q/2) … q + extras = ${Math.floor(qMax / 2)}–${qMax + extras}`,
      `extras = Trader ${ctx.s.trader} + Shrewd Buyer ${ctx.s.shrewdBuyer} + Griswold upgrade ${ctx.s.griswoldLevel} = ${extras}`,
    ],
    checks,
    notes: [
      'Each bought slot refills on purchase; the stock rotates as clvl rises (3 new items per level).',
      'Reroll loop (150 tries) rejects price > 800 000 and rolled requirements > 1.2 × max(CurStat, class max stat) — the roll filter is not modelled.',
      'IsValidBaseForSaleToPlayer: stat gate min(Base + floor(clvl/2) + 15, 765) ≥ ReqMax, class mask, exiles and class-only shop filters.',
      'Trait / GC shop filters are not modelled.',
    ],
    affixWindow: { min: affixMin, max: affixMax, good: true },
  };
}

function evalWirt(item: ItemRow, ctx: DropContext): DropSourceVerdict {
  const checks: DropCheck[] = [...modeChanceChecks(item, ctx)];
  const excl = !magicBaseValid(item);
  checks.push({ ok: !excl, label: 'Wirt base validity', detail: excl ? 'code is OTHER / GOLD / EAR — excluded' : 'code allowed (only OTHER / GOLD / EAR are excluded)' });
  const q = ctx.shop.wirtQ;
  checks.push({
    ok: item.il <= q,
    label: 'Base itemLevel band',
    detail: `itemLevel ${item.il} ${item.il <= q ? '≤' : '>'} q = ${q} (clamp(clvl ${ctx.clvl}, 1, 15 + floor(${wirtBonus(ctx.s)}·${ctx.clvl}/10)))`,
  });
  checks.push(...vendorChecks(item, ctx, []));
  const ok = wirtOk(item, ctx);
  checks.push({ ok, label: 'Wirt result', detail: ok ? 'base is in Wirt\'s pool' : 'base is excluded from Wirt\'s pool' });
  const extras = ctx.shop.wirtExtras;
  return {
    key: 'wirt',
    ok,
    headline: ok ? `Yes — Wirt's single item, qlvl ${q}` : 'No — not in Wirt\'s pool at this state',
    quality: [
      `q = ${q} (clamp(clvl ${ctx.clvl}, 1, 15 + floor(${wirtBonus(ctx.s)}·${ctx.clvl}/10)))`,
      `bases itemLevel ≤ ${q}; affixes floor(2q/3) … q + extras_wirt = ${Math.floor((2 * q) / 3)}–${q + extras}`,
      `extras_wirt = Trader ${ctx.s.trader} + Shrewd Buyer ${ctx.s.shrewdBuyer} = ${extras} (no Griswold upgrade)`,
    ],
    checks,
    notes: [
      'Wirt shows one item (Peek 50 gold; buy price ×1.5); it rerolls when bought or when clvl rises past q/2.',
      'Reroll loop (250 tries) rejects price > 900 000 and rolled requirements > 1.2 × max(CurStat, class max stat) — not modelled.',
      'Wirt ignores dlvl and Difficulty, like all shops.',
    ],
    affixWindow: { min: ctx.shop.wirtAffixMin, max: ctx.shop.wirtAffixMax, good: true },
  };
}

/** Full evaluation of all 7 sources for the item detail page. */
export function evalItem(item: ItemRow, ctx: DropContext): DropSourceVerdict[] {
  return [
    evalMonster(item, ctx),
    evalBoss(item, ctx),
    evalChest(item, ctx),
    evalGoodChest(item, ctx),
    evalGriswoldBasic(item, ctx),
    evalGriswoldPremium(item, ctx),
    evalWirt(item, ctx),
  ];
}

/* ====================================================================== */
/* Stateless "how to get it" circumstances (item pages, round 2)           */
/* ====================================================================== */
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

/* ====================================================================== */
/* Affix eligibility (Item_AddAffixes, Item.cpp:8862)                      */
/* ====================================================================== */
/**
 * ItemAffix(item) — Item.cpp:8969-8996: which IA_* mask the base matches.
 * Depends on ItemCode and EquippedLocation (1H vs 2H sword/mace).
 */
export function itemAffixMask(item: ItemRow): number {
  switch (item.code) {
    case 1: return item.loc === 1 ? 1 << 0 : 1 << 1; // IA_SWORD_1H / IA_SWORD_2H
    case 2: return 1 << 2; // IA_AXE
    case 4: return item.loc === 1 ? 1 << 3 : 1 << 4; // IA_MACE_1H / IA_MACE_2H
    case 3: return 1 << 5; // IA_BOW
    case 18: return 1 << 6; // IA_FLASK
    case 5: return 1 << 7; // IA_SHIELD
    case 6: return 1 << 8; // IA_LIGHT_ARMOR
    case 7: return 1 << 11; // IA_HELM
    case 8: return 1 << 9; // IA_MID_ARMOR
    case 9: return 1 << 10; // IA_HEAVY_ARMOR
    case 17: return 1 << 12; // IA_BELT
    case 15: return 1 << 13; // IA_GLOVE
    case 16: return 1 << 14; // IA_BOOTS
    case 10: return 1 << 15; // IA_STAFF
    case 12: return 1 << 16; // IA_RING
    case 13: return 1 << 17; // IA_AMULET
    case 20: return 1 << 18; // IA_CLAW
    case 19: return 1 << 19; // IA_TRAP
    case 21: return 1 << 20; // IA_KNIFE
    case 22: return 1 << 21; // IA_MALLET
    case 23: return 1 << 22; // IA_PISTOL
    default: return 0x7fffff; // IA_ALL (all 23 bits)
  }
}

/**
 * Affixes that can be rolled on this base inside [minQ, maxQ] (union over the window — the actual roll picks
 * a qlvl first, then filters by quality ∈ [qlvl/2, qlvl + extras]).
 * Mirrors the candidate loops in ApplyAffixesToItem / Item_AddAffixes: IA_ALL bases get none, occuranceMask &
 * affix.item, spec & affix.itemSpecialization, quality range, NotCursed for good items, no AE_EXTRA_CHARGES
 * prefix on castable staves. `spellCastStaff` mirrors the Item_AddSpellCastAbility path (Wirt magic-specialised
 * staff): only IA_STAFF prefixes with quality ≤ maxQ, no lower bound, no suffixes.
 */
export function eligibleAffixes(
  item: ItemRow,
  affixes: AffixRow[],
  minQ: number,
  maxQ: number,
  good: boolean,
  opts?: { spellCastStaff?: boolean },
): { prefixes: AffixRow[]; suffixes: AffixRow[] } {
  const iaMask = itemAffixMask(item);
  if (iaMask === 0x7fffff) return { prefixes: [], suffixes: [] }; // IA_ALL → ApplyAffixesToItem returns early
  const specMask = item.spec;
  const prefixes: AffixRow[] = [];
  const suffixes: AffixRow[] = [];
  if (opts?.spellCastStaff) {
    const staffMask = 1 << 15; // IA_STAFF
    for (const a of affixes) {
      if (!a.p || (a.m & staffMask) === 0) continue;
      if ((specMask & a.s) === 0) continue;
      if (a.q > maxQ) continue; // Item_AddPrefix checks quality <= MaxAffixQLVL only
      if (good && !a.nc) continue;
      prefixes.push(a);
    }
    return { prefixes, suffixes };
  }
  for (const a of affixes) {
    if ((iaMask & a.m) === 0) continue;
    if ((specMask & a.s) === 0) continue;
    if (a.q < minQ || a.q > maxQ) continue;
    if (good && !a.nc) continue;
    if (a.p) {
      // Item_AddAffixes skips the extra-charges prefix whenever occuranceMask == IA_STAFF (Item.cpp:8899)
      if (item.code === 10 && a.fx === 'AE_EXTRA_CHARGES') continue;
      prefixes.push(a);
    } else {
      suffixes.push(a);
    }
  }
  return { prefixes, suffixes };
}

/**
 * Chance a magic item gets a prefix and/or a suffix (Item_AddAffixes, Item.cpp:8878-8892).
 * disablePrefix = RNG(4) → prefix allowed 1/4; enablePostfix = RNG(3) → suffix allowed 2/3.
 * If neither is allowed (3/4 × 1/3 = 1/4), a coin flip enables one of them.
 */
export function affixSideChance(): { prefix: number; suffix: number; both: number; prefixOnly: number; suffixOnly: number } {
  const p = 0.25;
  const s = 2 / 3;
  const neither = (1 - p) * (1 - s);
  const both = p * s;
  const prefixOnly = p * (1 - s) + neither * 0.5;
  const suffixOnly = (1 - p) * s + neither * 0.5;
  return { prefix: prefixOnly + both, suffix: suffixOnly + both, both, prefixOnly, suffixOnly };
}
