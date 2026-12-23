/// <reference types="vite/client" />

// Slices of src/data/perks.json. The Vite plugin in vite/dataModules.ts serves them
// so a page can load one catalogue without the others.
declare module 'virtual:th4-meta' {
  const data: {
    version: string;
    classes: string[];
    groups: { label: string; members: number[] }[];
    /** Starting [STR, MAG, DEX, VIT] for Mage, Elementalist and Warlock. */
    classStart: Record<string, number[]>;
  };
  export default data;
}
declare module 'virtual:th4-entries' {
  const data: { perks: unknown[]; synergies: unknown[] };
  export default data;
}
declare module 'virtual:th4-traits' {
  const data: { traits: Record<string, unknown> };
  export default data;
}
declare module 'virtual:th4-spells' {
  const data: { spells: unknown[] };
  export default data;
}
declare module 'virtual:th4-class-info' {
  const data: { classInfo: unknown[] };
  export default data;
}
declare module 'virtual:th4-game-changers' {
  const data: { gameChangers: unknown[] };
  export default data;
}
