/**
 * Stable item URLs. A repeated name gets its base id appended.
 */
import type { ItemRow } from '../../types';
import { ITEMS, ITEMS_BY_ID } from './catalog';

function slugify(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
export const ITEM_SLUGS: Map<string, ItemRow> = new Map();
export const ITEM_SLUG_BY_ID: Map<number, string> = new Map();
for (const it of ITEMS) {
  let slug = slugify(it.n) || String(it.id);
  if (ITEM_SLUGS.has(slug)) slug = `${slug}-${it.id}`;
  ITEM_SLUGS.set(slug, it);
  ITEM_SLUG_BY_ID.set(it.id, slug);
}
export function findItem(idOrSlug: string): ItemRow | undefined {
  if (/^\d+$/.test(idOrSlug)) return ITEMS_BY_ID.get(Number(idOrSlug));
  return ITEM_SLUGS.get(idOrSlug.toLowerCase());
}
export function itemSlug(item: ItemRow): string {
  return ITEM_SLUG_BY_ID.get(item.id) ?? String(item.id);
}

/* ====================================================================== */

export function itemHref(item: ItemRow): string {
  return `/item/${itemSlug(item)}`;
}
