import raw from 'virtual:th4-game-changers';
import type { GameChanger } from '../types';

/** Character-creation game changers. Not needed to render the perk matrix. */
export const GAME_CHANGERS: GameChanger[] = (raw.gameChangers as GameChanger[]) ?? [];
export const GC_BY_ID: Map<string, GameChanger> = new Map(GAME_CHANGERS.map(g => [g.id, g]));
