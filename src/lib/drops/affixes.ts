/**
 * Which affixes a base can roll (Item_AddAffixes, Item.cpp:8862).
 */
import type { AffixRow, ItemRow } from '../../types';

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
