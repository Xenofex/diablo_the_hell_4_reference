import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

/**
 * perks.json is one generated catalogue, but the pages do not share it.
 * Serving it as one module would put spells, traits, classes and game changers
 * on the home-page download. These virtual modules are slices of that file:
 * each page imports only the slice it renders. The offline build inlines them.
 */
const PREFIX = 'virtual:th4-';

const PARTS: Record<string, readonly string[]> = {
  meta: ['version', 'classes', 'groups'],
  entries: ['perks', 'synergies'],
  traits: ['traits'],
  spells: ['spells'],
  'class-info': ['classInfo'],
  'game-changers': ['gameChangers'],
};

export function th4DataModules(): Plugin {
  let perksFile = '';
  return {
    name: 'th4-data-modules',
    enforce: 'pre',
    configResolved(config) {
      perksFile = path.join(config.root, 'src', 'data', 'perks.json');
    },
    resolveId(id) {
      if (id.startsWith(PREFIX) && PARTS[id.slice(PREFIX.length)]) return '\0' + id;
      return null;
    },
    load(id) {
      if (!id.startsWith('\0' + PREFIX)) return null;
      const name = id.slice(('\0' + PREFIX).length);
      const keys = PARTS[name];
      if (!keys) return null;
      this.addWatchFile(perksFile);
      let json: Record<string, unknown>;
      try {
        json = JSON.parse(fs.readFileSync(perksFile, 'utf8')) as Record<string, unknown>;
      } catch (err) {
        this.error(`Cannot read ${perksFile}: ${err instanceof Error ? err.message : String(err)}`);
      }
      const slice: Record<string, unknown> = {};
      for (const key of keys) {
        if (!(key in json)) this.error(`perks.json is missing "${key}" (needed by ${PREFIX}${name})`);
        slice[key] = json[key];
      }
      // Spell reference damage only needs three classes' starting stats. Shipping those
      // numbers here keeps the spells page from importing the class catalogue.
      if (name === 'meta') {
        const classes = json.classes as string[];
        const info = json.classInfo as { n: number; start?: number[] }[] | undefined;
        const classStart: Record<string, number[]> = {};
        for (const className of ['Mage', 'Elementalist', 'Warlock']) {
          const index = classes.indexOf(className);
          classStart[className] = info?.find(row => row.n === index)?.start ?? [10, 30, 10, 15];
        }
        slice.classStart = classStart;
      }
      return `export default ${JSON.stringify(slice)}`;
    },
  };
}
