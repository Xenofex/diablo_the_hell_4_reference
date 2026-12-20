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
