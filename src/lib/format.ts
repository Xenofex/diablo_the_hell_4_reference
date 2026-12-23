import type { Entry, Rank } from '../types';
import { BY_ID } from './data';

export { fmtMask } from './classes';

const titleCase = (s: string) => s.replace(/\b\w/g, c => c.toUpperCase());
/** PS_22_FURY -> "Fury" */
export function spellName(id: string): string {
  return titleCase(id.replace(/^PS_\d+_/, '').replace(/_/g, ' ').toLowerCase());
}

/** PERK_STRONG_ARM -> "Strong Arm" (fallback for ids that are not in the data) */
export function scopeName(id: string): string {
  return titleCase(id.replace(/^(PERK|SYNERGY|SYMP)_?(\d+_)?/, '').replace(/_/g, ' ').toLowerCase());
}

export function entryName(id: string): string {
  return BY_ID.get(id)?.name ?? scopeName(id);
}
export function entryKind(id: string): 'perk' | 'synergy' {
  return BY_ID.get(id)?.kind ?? 'perk';
}

/** Description template with `%i` replaced by X (for cards / headers) */
export function templateText(e: Entry): string {
  return e.desc.replace(/::/g, ' ').replace(/%i/g, 'X').replace(/%%/g, '%').replace(/\s+/g, ' ').trim();
}

/** Effect of a single rank: substitutes that rank's values into the description */
export function effectText(e: Entry, r: Rank): string {
  let i = 0;
  const t = e.desc.replace(/%i/g, () => (i < r.values.length ? String(r.values[i++]) : '?'));
  return t.replace(/%%/g, '%').replace(/::/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Plain-text requirement list, e.g. "Slayer at least level 6, Willpower at least level 6, base DEX at least 50" */
export function reqPlain(r: Rank): string {
  const parts: string[] = [];
  for (const p of r.perkReqs) parts.push(`${entryName(p.id)} at least level ${p.level}`);
  for (const s of r.spellReqs) parts.push(`${spellName(s.id)} spell at least level ${s.level}`);
  if (r.s) parts.push('base STR at least ' + r.s);
  if (r.d) parts.push('base DEX at least ' + r.d);
  if (r.m) parts.push('base MAG at least ' + r.m);
  if (r.v) parts.push('base VIT at least ' + r.v);
  return parts.join(', ');
}

const haystacks = new WeakMap<Entry, string>();
/** Lower-cased search text for an entry (name, id, description, rules, every rank effect) */
export function haystack(e: Entry): string {
  let h = haystacks.get(e);
  if (h === undefined) {
    h = [e.name, e.id, e.desc, e.avail, ...e.ranks.map(r => effectText(e, r))].join(' ').toLowerCase();
    haystacks.set(e, h);
  }
  return h;
}
