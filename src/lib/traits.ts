import raw from 'virtual:th4-traits';
import type { Trait } from '../types';

/** Trait catalogue. Imported by the traits, detail and classes pages, not by the home page. */
export const TRAITS: Record<string, Trait> = raw.traits as Record<string, Trait>;
