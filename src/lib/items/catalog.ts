/**
 * Generated item catalogue (src/data/items.json) and the lookups the pages share.
 */
import raw from '../../data/items.json';
import type { AffixRow, DifficultyInfo, ItemRow, ItemsConst, ItemsData, ItemsEnums, MonsterRow, UniqueRow } from '../../types';

export const ITEMS_DATA = raw as unknown as ItemsData;
export const ITEMS: ItemRow[] = ITEMS_DATA.items;
export const ITEMS_BY_ID: Map<number, ItemRow> = new Map(ITEMS.map(i => [i.id, i]));
export const MONSTERS: MonsterRow[] = ITEMS_DATA.monsters;
export const AFFIXES: AffixRow[] = ITEMS_DATA.affixes;
export const UNIQUES: UniqueRow[] = ITEMS_DATA.uniques ?? [];
export const ITEM_CONSTS: ItemsConst = ITEMS_DATA.const;
export const ITEM_ENUMS: ItemsEnums = ITEMS_DATA.enums;
export const DIFFICULTIES: DifficultyInfo[] = ITEMS_DATA.difficulties;
export const ITEMS_VERSION: string = ITEMS_DATA.version;

/** Unique rows that share a base's uniqLine (SelectRandomUnique matches uniqLine, not baseId), optionally filtered. */
export function uniquesForLine(line: number, uniques: UniqueRow[] = UNIQUES): UniqueRow[] {
  if (!line) return [];
  return uniques.filter(u => u.line === line);
}
