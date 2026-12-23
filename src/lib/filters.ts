import { classFilter, isValidClassId } from './classes';

export type ListType = 'all' | 'perk' | 'synergy';
export type SortMode = 'panel' | 'name' | 'clvl';
export type CatParam = 'all' | 'DEFENSIVE' | 'OFFENSIVE' | 'UTILITY' | 'SYNERGY';

export interface ListFilters {
  q: string;
  type: ListType;
  cat: CatParam;
  cls: string;
  clvl: number | null;
  only: boolean;
  sort: SortMode;
}

/** Unset until the user types a level. Omitted from the URL; an empty `clvl` param means the same. */
export const DEFAULT_CLVL: number | null = null;

export function clampClvl(n: number): number {
  return Math.max(1, Math.min(150, Math.round(n)));
}

/** `clvl` param semantics: missing -> fallback; empty string -> null (no level selected) */
export function parseClvlParam(sp: URLSearchParams, fallback: number | null): number | null {
  if (!sp.has('clvl')) return fallback;
  const raw = sp.get('clvl') ?? '';
  if (raw === '') return null;
  const n = parseInt(raw, 10);
  return Number.isNaN(n) ? fallback : clampClvl(n);
}

export function readListFilters(sp: URLSearchParams): ListFilters {
  const type = sp.get('type');
  const cat = (sp.get('cat') || 'all').toUpperCase();
  const sort = sp.get('sort');
  const cls = sp.get('cls') || 'all';
  return {
    q: sp.get('q') || '',
    type: type === 'perk' || type === 'synergy' ? type : 'all',
    cat: cat === 'DEFENSIVE' || cat === 'OFFENSIVE' || cat === 'UTILITY' || cat === 'SYNERGY' ? (cat as CatParam) : 'all',
    cls: isValidClassId(cls) ? cls : 'all',
    clvl: parseClvlParam(sp, DEFAULT_CLVL),
    only: sp.get('only') === '1',
    sort: sort === 'name' || sort === 'clvl' ? sort : 'panel',
  };
}

/** Apply a partial change and serialize back to URL search params (defaults omitted) */
export function writeListFilters(current: ListFilters, patch: Partial<ListFilters>): URLSearchParams {
  const f: ListFilters = { ...current, ...patch };
  const sp = new URLSearchParams();
  if (f.q) sp.set('q', f.q);
  if (f.type !== 'all') sp.set('type', f.type);
  if (f.cat !== 'all') sp.set('cat', f.cat);
  if (f.cls !== 'all') sp.set('cls', f.cls);
  if (f.clvl !== DEFAULT_CLVL) sp.set('clvl', f.clvl == null ? '' : String(f.clvl));
  if (f.only) sp.set('only', '1');
  if (f.sort !== 'panel') sp.set('sort', f.sort);
  return sp;
}

export interface DetailContext {
  cls: string;
  clvl: number | null;
}

/** Context carried on a detail page URL (class + clvl highlighting) */
export function readDetailContext(sp: URLSearchParams): DetailContext {
  const cls = sp.get('cls') || 'all';
  return {
    cls: isValidClassId(cls) ? cls : 'all',
    clvl: parseClvlParam(sp, DEFAULT_CLVL),
  };
}

/** Query string to carry list/detail context (class + clvl) through links */
export function buildContextQuery(cls: string, clvl: number | null): string {
  const sp = new URLSearchParams();
  if (cls && cls !== 'all') sp.set('cls', cls);
  if (clvl !== DEFAULT_CLVL) sp.set('clvl', clvl == null ? '' : String(clvl));
  const s = sp.toString();
  return s ? '?' + s : '';
}

export { classFilter };
