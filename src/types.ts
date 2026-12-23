export interface Prereq {
  id: string;
  level: number;
}

export interface Rank {
  clvl: number;
  /** 31-bit class mask (bit i = CLASSES[i]) */
  mask: number;
  perkReqs: Prereq[];
  spellReqs: Prereq[];
  /** base stat minimums: STR / DEX / MAG / VIT */
  s: number;
  d: number;
  m: number;
  v: number;
  values: number[];
}

export type EntryKind = 'perk' | 'synergy';
export type Category = 'DEFENSIVE' | 'OFFENSIVE' | 'UTILITY' | 'SYNERGY' | 'OTHER';

export interface Entry {
  id: string;
  name: string;
  /** description template: `::` separates lines, `%i` are value placeholders */
  desc: string;
  cat: Category;
  /** human-readable trait / game-changer / mode availability rules */
  avail: string;
  /** TraitId names referenced by the availability rules */
  traits: string[];
  /** GAME_CHANGER ids that the availability rule requires / forbids */
  gcReq: string[];
  gcBan: string[];
  note?: string;
  ranks: Rank[];
  kind: EntryKind;
}

export interface Trait {
  id: string;
  name: string;
  benefit: string;
  penalty: string;
  /** class mask, or null if unknown */
  mask: number | null;
}

export interface ClassGroup {
  label: string;
  members: number[];
  bits: number;
}

/** A character-creation game changer (GameChangers.cpp) */
export interface GameChanger {
  /** GAME_CHANGER enum id, e.g. GC_13_NO_REGENS */
  id: string;
  /** enum value (menu index) */
  n: number;
  name: string;
  /** short category phrase from the description header ("Adds challenge", "Makes game easier", …) or '' */
  tag: string;
  /** effect text; paragraphs separated by blank lines */
  desc: string;
  /** when ResetGameChangerButtons() offers it at creation; '' = always available */
  avail: string;
  /** TraitId names referenced by the selection rules */
  traits: string[];
  /** GAME_CHANGER ids referenced by the selection rules */
  gcs: string[];
}

export interface ClassFilter {
  /** single class bit, or null for "all" / whole-base-class groups */
  bit: number | null;
  mask: number;
  label: string;
  /** select option value: 'all' | 'g0'..'g5' | '0'..'30' */
  id: string;
}

export interface ReverseRef {
  fromId: string;
  kind: EntryKind;
  rank: number;
  clvl: number;
  needs: number;
}

export type SpellKind = 'damage' | 'dps' | 'heal' | 'special' | 'none';

/** Damage / heal formula of a spell, from GetDamageOfPlayerSpell() (Missile.cpp) */
export interface SpellFormula {
  kind: SpellKind;
  /** lines for the standard game; conditional lines are written as "if …: …" */
  std: string[];
  /** Classic-mode variant, when the source has a separate branch for it */
  classic?: string[];
  /** explanation of a special readout (Mana Shield %, Bone Spirit, Reflect) */
  note?: string;
}

/** A spell — Spells.cpp table + Missile.cpp formula + SpellPanel.cpp description */
export interface Spell {
  /** PLAYER_SPELL enum id, e.g. PS_1_FIREBOLT */
  id: string;
  /** enum value (Spells[] index) */
  n: number;
  name: string;
  /** ELEMENTAL_TYPE enum id, e.g. ET_1_FIRE */
  elementId: string;
  /** friendly damage type: Fire / Lightning / Arcane / Acid / Holy / Cold / Physical / None */
  element: string;
  /** spell book description (DrawSpellBook) */
  desc: string;
  /** extra remarks (Hydra variants, Fury class skill, …) */
  notes?: string[];
  /** InitialManaToCast (255 = all of the caster's mana) */
  mana: number;
  /** ManaDecrementOnLevel: mana cost reduction per spell level */
  manaPerLevel: number;
  /** MinimalMana */
  minMana: number;
  /** RequiredMagic: Magic needed to read the first book (each level already learned adds +20) */
  reqMagic: number;
  reqClvl: number;
  /** RequiredClassMask: 31-bit class mask, bit i = CLASSES[i] */
  mask: number;
  /** BookQualityLevel: book quality level, -1 = not learnable from a book */
  bookQlvl: number;
  /** ItemQualityLevel: quality of staves / items carrying the spell */
  itemQlvl: number;
  bookCost: number;
  minCharges: number;
  maxCharges: number;
  targeted: boolean;
  /** IsEnabledInTown */
  town: boolean;
  /** explicit range in tiles (only where the spell book prints one) */
  range?: number;
  /** class indices for which this is the innate slot-0 class skill */
  skillFor: number[];
  /** cooldown text, transcribed from GetSpellCooldownValue() */
  cooldown?: string;
  formula: SpellFormula;
}

/** One branch of a per-class life / mana formula: `when` is the condition ('' = default) */
export interface ClassFormula {
  when: string;
  formula: string;
}
export interface ClassFormulaSet {
  std: ClassFormula[];
  /** Classic-mode variant, when the source has a separate branch for it */
  classic?: ClassFormula[];
}

/** One weapon case of the base-damage formula, ordered intended weapon → secondary → any other weapon */
export interface DamageLine {
  /** weapon case label, curated per class (e.g. "Two-handed sword / mace", "Bow", "Any other weapon") */
  weapon: string;
  /** trait / game changer / perk that alters this weapon case ('' = plain formula); combinations are joined with " and " */
  cond: string;
  formula: string;
}
export interface DamageSet {
  std: DamageLine[];
  /** trait Grim Deal variant of the base-damage cases (only for classes whose base damage the trait changes) */
  grim?: DamageLine[];
  /** Classic-mode variant, when the source has a separate branch for it */
  classic?: DamageLine[];
}

/** Per-subclass overview data: FullPlayerClasses[] + rc description + CalcCharParams()/LimitPlayerParams() chains */
export interface ClassInfo {
  /** PLAYER_FULL_CLASS enum id, e.g. PFC_SAVAGE */
  id: string;
  /** index in CLASSES (0..30) */
  n: number;
  name: string;
  /** base class name, e.g. Savage */
  base: string;
  /** base class group index 0..5 */
  group: number;
  desc: string;
  /** base-class tagline (thehell4.rc 1046-1051), only on the base subclass entry */
  tagline?: string;
  /** innate slot-0 skill spell id (LearnedSpells(); inherited from the base class, Iron Maiden / Gladiatrix get Item Repair) */
  skill: string;
  /** start stats [STR, MAG, DEX, VIT] */
  start: number[];
  /** max stats [STR, MAG, DEX, VIT] */
  max: number[];
  gear: string[];
  /** base damage from CalcCharParams() (Item.cpp), shaped into ordered weapon cases + trait Grim Deal variants */
  damage: DamageSet;
  /** base life / mana from LimitPlayerParams() (Player.cpp) */
  life: ClassFormulaSet;
  mana: ClassFormulaSet;
  /** melee class to-hit bonus (Player.cpp CalcPvM_MeleeHitChance) */
  toHit: string;
  /** max block chance vs melee / vs arrows, in % */
  blockMelee: string;
  blockRanged: string;
  /** inherent damage reduction vs spells and arrows, in % */
  dr: string;
  /** Fury (class skill) effect lines */
  fury: string[];
  notes?: string[];
}

/* ========================================================================== */
/* Item database — generated by scripts/build-items.mjs into src/data/items.json */
/* ========================================================================== */

/** One row of BaseItemsData[] (BaseItems.cpp). Compact keys; see scripts/build-items.mjs. */
export interface ItemRow {
  /** baseItemIndex / baseId (0 = Gold) */
  id: number;
  /** Name */
  n: string;
  /** Name2 (short/base name, e.g. "Knife"); omitted when empty */
  n2?: string;
  /** pool mode: 0 = TH4 only, 1 = Classic only, 2 = both */
  m: number;
  /** ChanceToDrop: 0 = never drops/sells, 1 = normal, 2 = double weight */
  ch: number;
  /** itemLevel (QualityLevel) */
  il: number;
  /** ITEM_TYPE enum value -> enums.types[ty] */
  ty: number;
  /** EQUIPPED_LOCATION enum value -> enums.locs[loc] */
  loc: number;
  /** ITEM_CODE enum value -> enums.codes[code] */
  code: number;
  /** MinDamageLow, MinDamageHigh, MaxDamageLow, MaxDamageHigh */
  dmg: [number, number, number, number];
  /** MinimumArmor, MaximumArmor */
  ac: [number, number];
  /** MinDamageFromEnemy, MaxDamageFromEnemy */
  dfe?: [number, number];
  /** melee absorb: MinMeleeAbsorbPercentLow/High, MaxMeleeAbsorbPercentLow/High */
  ma?: [number, number, number, number];
  /** thorns: MinThornsLow, MinThornsHigh, MaxThornsLow, MaxThornsHigh */
  th?: [number, number, number, number];
  /** arrow absorb: MinArrowAbsorbPercentLow/High, MaxArrowAbsorbPercentLow/High */
  ar?: [number, number, number, number];
  /** AnimationDelay (0 = bow, 1 = crossbow for IC_3_BOW) */
  dly?: number;
  /** DurabilityMin, DurabilityMax */
  dur?: [number, number];
  /** STR min/max, MAG min/max, DEX min/max, VIT min/max, clvl min/max */
  r: number[];
  /** RequiredClassMask (31-bit, bit i = class i) */
  mask: number;
  /** ITEM_SPECIALISATION bit mask */
  spec: number;
  /** flags: 1 = ForbiddenForExiles, 2 = throwing, 4 = IsUncommon */
  f: number;
  /** MAGIC_CODE enum value -> enums.magics[mc] */
  mc: number;
  /** PLAYER_SPELL enum value -> enums.spells[sp] */
  sp: number;
  /** uniqLine */
  ul: number;
  /** MinPrice, MaxPrice */
  price: [number, number];
  /** built-in BaseEffects: [effect id, type, minLow, minHigh, maxLow, maxHigh, chanceLow, chanceHigh] */
  fx?: [string, string | number, number, number, number, number, number, number][];
}

/** One row of BaseMonsters[BM_COUNT] (BaseMonster.cpp) */
export interface MonsterRow {
  id: string;
  name: string;
  /** bitmask: 1 = TH4, 2 = Classic, 3 = both, 0 = not in the normal spawn pool */
  valid: number;
  dmin: number;
  dmax: number;
  /** MonsterBaseLevel */
  mlvl: number;
  hpMin: number;
  hpMax: number;
  tohit: number;
  minD: number;
  maxD: number;
  ac: number;
  xp: number;
}

/** One row of Affixes[] (Affixes.cpp) — prefixes (p = 1) then suffixes (p = 0) */
export interface AffixRow {
  id: number;
  /** display name */
  n: string;
  /** AFFIX_EFFECT id, e.g. "AE_TO_HIT" */
  fx: string;
  /** effect type argument (stat, element, spell, flag …), numeric or symbolic enum name */
  t: string | number;
  /** quality level (1..186) */
  q: number;
  /** 1 = prefix, 0 = suffix */
  p: number;
  /** ITEM_AFFIX mask (IA_*) */
  m: number;
  /** ITEM_SPECIALISATION mask (IS_*) */
  s: number;
  /** minLow, minHigh, maxLow, maxHigh, chanceLow, chanceHigh */
  v: [number, number, number, number, number, number];
  /** DoubleChance */
  d: number;
  /** NotCursed (allowed on "good" items: bosses, quest chests, shops) */
  nc: number;
  /** MinGoldValue, MaxGoldValue */
  g: [number, number];
  /** minReqClvl, maxReqClvl */
  r: [number, number];
  /** Multiplier */
  mul: number;
}

/** One row of UniqueItemsData[] (UniqueItems.cpp) — 4926 rows, uniqId 0..4925 */
export interface UniqueRow {
  /** uniqId */
  id: number;
  /** Name */
  n: string;
  /** baseId — the base item the unique was authored for (SelectRandomUnique matches by uniqLine, not baseId) */
  baseId: number;
  /** uniqLine — the family line SelectRandomUnique matches against the base's uniqLine */
  line: number;
  /** uniqueSetIndex (-1 = no set) */
  set: number;
  /** QualityLevel (1..63) */
  q: number;
  /** GoldValue */
  g: number;
}

export interface DifficultyInfo {
  d: number;
  id: string;
  name: string;
  /** recommended level, e.g. "starting", "20+" */
  rec: string;
  classicName?: string;
  classicRec?: string;
}

export interface ItemsConst {
  chanceMagicBase: number;
  chanceUniqueMob: number;
  chanceUniqueBoss: number;
  itemGenVersion: number;
  magicFindUniqueDiv: number;
  griswoldOffsets: number[];
  griswoldSlots: number;
  oilQuality: number[];
}

export interface ItemsEnums {
  /** indexed by ITEM_TYPE value */
  types: string[];
  /** indexed by EQUIPPED_LOCATION value (index 0 unused) */
  locs: string[];
  /** indexed by ITEM_CODE value */
  codes: string[];
  specNames: Record<string, string>;
  specBits: Record<string, number>;
  /** indexed by MAGIC_CODE value */
  magics: string[];
  /** indexed by PLAYER_SPELL value */
  spells: string[];
  /** AffixEffect::Table field usage: "min", "max", "chance", "min+max", … or "none" */
  effects: Record<string, string>;
}

export interface ItemsData {
  version: string;
  difficulties: DifficultyInfo[];
  const: ItemsConst;
  enums: ItemsEnums;
  items: ItemRow[];
  monsters: MonsterRow[];
  affixes: AffixRow[];
  uniques: UniqueRow[];
}
