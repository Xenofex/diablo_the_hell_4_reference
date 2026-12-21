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
