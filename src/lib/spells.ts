import raw from 'virtual:th4-spells';
import type { Spell } from '../types';

/** Spells (Spells.cpp + GetDamageOfPlayerSpell()) ordered by PS_ enum value. */
export const SPELLS: Spell[] = ((raw.spells as Spell[]) ?? []).slice().sort((a, b) => a.n - b.n);
export const SPELLS_BY_ID: Map<string, Spell> = new Map(SPELLS.map(s => [s.id, s]));
/** Damage types in display order */
export const SPELL_ELEMENTS = ['Fire', 'Lightning', 'Arcane', 'Acid', 'Holy', 'Cold', 'Physical', 'None'];
