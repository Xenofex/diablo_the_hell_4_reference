import type { Entry, Rank } from '../types';
import { ALL, BY_ID, CLASSES, GROUPS } from './data';

function namesFor(mask: number): string[] {
  const toks: string[] = [];
  const rem = new Set<number>();
  for (let i = 0; i < CLASSES.length; i++) if (mask & (1 << i)) rem.add(i);
  for (const g of GROUPS) {
    if (g.members.every(m => rem.has(m))) {
      toks.push(g.label);
      g.members.forEach(m => rem.delete(m));
    }
  }
  for (const i of [...rem].sort((a, b) => a - b)) toks.push(CLASSES[i]);
  return toks;
}

/** Human-readable class mask, e.g. "All except Any Archer, Any Mage, Inquisitor" */
export function fmtMask(mask: number): string {
  if ((mask & ALL) === ALL) return 'All classes';
  if (mask === 0) return 'None';
  const inc = namesFor(mask);
  const exc = namesFor((~mask) & ALL);
  if (exc.length === 1 && exc[0].startsWith('Any ')) return 'All except ' + exc[0].slice(4);
  if (exc.length <= 2 && inc.length > 2) return 'All except ' + exc.join(', ');
  if (inc.length <= 6) return inc.join(', ');
  if (exc.length <= 6) return 'All except ' + exc.join(', ');
  return inc.join(', ');
}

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

/** True if the rank has any prerequisite (perk ranks, spell levels or base stat minimums) */
export function hasReqs(r: Rank): boolean {
  return r.perkReqs.length > 0 || r.spellReqs.length > 0 || !!(r.s || r.d || r.m || r.v);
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
