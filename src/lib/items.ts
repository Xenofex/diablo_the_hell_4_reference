/**
 * items.ts — app-side access to the generated item database.
 *
 * The implementation is split under src/lib/items/: the catalogue, slugs, browser filters
 * and display text. Pure drop evaluation lives in src/lib/drops.ts.
 */

export { ITEMS_DATA, ITEMS, ITEMS_BY_ID, MONSTERS, AFFIXES, UNIQUES, ITEM_CONSTS, ITEM_ENUMS, DIFFICULTIES, ITEMS_VERSION, uniquesForLine } from './items/catalog.ts';

export { ITEM_SLUGS, ITEM_SLUG_BY_ID, findItem, itemSlug, itemHref } from './items/slugs.ts';

export type { ItemSort, ItemTypeOption, ItemTypeGroup, ItemFilters } from './items/filters.ts';

export { ITEM_TYPE_GROUPS, isItemTypeId, itemTypeOption, itemTypeOptionLabel, matchesTypeOption, classFilterAvailable, DEFAULT_ITEM_FILTERS, readItemFilters, buildItemsQuery, filteredItems } from './items/filters.ts';

export type { ReqPart } from './items/format.ts';

export { fmtRange, itemTypeLabel, itemLocLabel, itemCodeLabel, itemMagicLabel, itemSpellLabel, isThrowing, itemClassMask, itemSpecLabels, reqParts, reqText, dmgText, defenseText, typeLabel, effectTitle, effectSummary, baseEffectText, affixEffectText, itemHaystack } from './items/format.ts';

export { SOURCE_KEYS } from './drops/sources.ts';
