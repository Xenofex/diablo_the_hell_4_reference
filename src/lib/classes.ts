import meta from 'virtual:th4-meta';
import type { ClassFilter, ClassGroup } from '../types';

/**
 * Small catalogue the shell and every section share: version, class names, groups.
 * Kept out of perks.json's import so the entry chunk does not download the perk list.
 */
export const ALL = 0x7fffffff;
export const VERSION: string = meta.version;
export const CLASSES: string[] = meta.classes;
/**
 * Starting [STR, MAG, DEX, VIT] for the spell reference casters.
 * Kept on this small slice so the spells page does not import the class catalogue.
 */
export function classStart(name: string): readonly number[] {
  return meta.classStart[name] ?? [10, 30, 10, 15];
}

export const GROUPS: ClassGroup[] = meta.groups.map(g => ({
  ...g,
  bits: g.members.reduce((a, m) => (a | (1 << m)) >>> 0, 0),
}));

/** Base class -> subclass indices + index of its GROUPS entry */
export const BASE_GROUPS = [
  { name: 'Warrior', idx: [0, 1, 2, 3], gi: 0 },
  { name: 'Archer', idx: [4, 5, 6, 7], gi: 1 },
  { name: 'Mage', idx: [8, 9, 10, 11, 12, 13], gi: 2 },
  { name: 'Monk', idx: [14, 15, 16, 17], gi: 3 },
  { name: 'Rogue', idx: [18, 19, 20, 21, 22], gi: 4 },
  { name: 'Savage', idx: [23, 24, 25, 26, 27, 28, 29, 30], gi: 5 },
];

export function classFilter(id: string): ClassFilter {
  if (id === 'all') return { bit: null, mask: ALL, label: 'All classes', id: 'all' };
  if (id.startsWith('g')) {
    const g = GROUPS[Number(id.slice(1))];
    if (g) return { bit: null, mask: g.bits, label: g.label, id };
  }
  const ci = Number(id);
  if (Number.isInteger(ci) && ci >= 0 && ci < CLASSES.length) {
    const bit = (1 << ci) >>> 0;
    return { bit, mask: bit, label: CLASSES[ci], id };
  }
  return { bit: null, mask: ALL, label: 'All classes', id: 'all' };
}

export function isValidClassId(id: string): boolean {
  if (id === 'all') return true;
  if (/^g[0-5]$/.test(id)) return true;
  return /^\d+$/.test(id) && Number(id) >= 0 && Number(id) < CLASSES.length;
}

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
