/**
 * Character state and the mode flags the drop formulas read.
 * Public surface is re-exported from src/lib/drops.ts.
 */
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
export function isSlowShopMode(s: CharState): boolean {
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
