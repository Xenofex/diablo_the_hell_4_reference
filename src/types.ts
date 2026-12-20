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
