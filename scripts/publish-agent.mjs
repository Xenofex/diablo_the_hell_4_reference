#!/usr/bin/env node
/**
 * publish-agent.mjs — write the agent catalogue into dist/web after the web build.
 *
 *   node scripts/publish-agent.mjs
 *
 * Emits th4.sqlite, QUERY.md, and llms.txt next to the published site.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(root, 'dist', 'web');
const site = 'https://xenofex.github.io/diablo_the_hell_4_reference/';

if (!fs.existsSync(path.join(web, 'index.html'))) {
  console.error('dist/web/index.html is missing; run the web build first');
  process.exit(1);
}

const sqliteOut = path.join(web, 'th4.sqlite');
const built = spawnSync(process.execPath, [path.join(root, 'scripts', 'build-sqlite.mjs'), '--out', sqliteOut], {
  cwd: root,
  stdio: 'inherit',
});
if (built.status !== 0) process.exit(built.status ?? 1);

const query = `# Querying th4.sqlite

This file is the Hell 4 v0.774 reference catalogue. The live game is on the 0.87x line, so a number here can differ from the current patch.

Download:

- Catalogue: ${site}th4.sqlite
- These notes: ${site}QUERY.md
- Discovery file: ${site}llms.txt

Open the database read-only. Use whichever SQLite client you have:

\`\`\`bash
sqlite3 th4.sqlite "SELECT key, value FROM meta;"
\`\`\`

\`\`\`python
import sqlite3
db = sqlite3.connect("file:th4.sqlite?mode=ro", uri=True)
print(db.execute("SELECT key, value FROM meta").fetchall())
\`\`\`

\`\`\`js
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync('th4.sqlite', { readOnly: true });
console.log(db.prepare('SELECT key, value FROM meta').all());
\`\`\`

Start with the schema:

\`\`\`sql
SELECT name, type, sql FROM sqlite_master WHERE type IN ('table', 'view') ORDER BY type, name;
SELECT key, value FROM meta;
\`\`\`

Useful tables and views:

- \`class\` — 31 subclasses; \`id\` is the mask bit, \`bit\` is \`1 << id\`
- \`entry\` / \`rank\` — perks and synergies; \`rank.effect\` is the formatted rank text
- \`entry_class\` — perk/synergy ranks joined to the classes that can take them
- \`rank_perk_req\` — prerequisite perks; \`rank\` is the rank being bought, \`req_level\` is the required rank of the prerequisite
- \`trait\`, \`game_changer\`, \`spell\`, \`class_info\`, \`shrine\`
- \`item\` — base items with readable columns. \`item.type\` is coarse; weapon family is \`item.code\` (\`Bow\`, \`Sword\`, …). Bows and crossbows share \`code = 'Bow'\`; \`name2\` marks a crossbow
- \`item_class\` — bases joined to classes that can use them
- \`unique_item\` — match a base with \`uniq_line\`, not \`base_id\`. One display name can cover many base rows
- \`unique_for_item\` — that join already done
- \`item_effect\` — built-in effects on **base** items. Unique effects are not stored
- \`affix\`, \`monster\`, \`difficulty\`
- \`entry_fts\`, \`item_fts\`, \`unique_fts\` — FTS5 search

Class masks: \`(mask & (1 << class.id)) != 0\`, or join \`entry_class\` / \`item_class\`.

Perk points: \`clvl - 1\`. Synergy points: \`clvl / 5\`. Rank values are absolute. Stat requirements use base stats.

\`spell.mask\` is the book class mask. Warlock's class description says the class cannot learn Holy spells, even though Holy Bolt / Holy Nova masks include Warlock.

This database stores catalogue facts. Drop-rule evaluation, reference spell damage, unique effects, attack rate, and a combined DPS model are not tables here. For a damage question, report per-hit pieces the catalogue actually stores, and say when a DPS figure cannot be computed.
`;

const llms = `# The Hell 4 Reference

> Browser reference and SQLite catalogue for Diablo: The Hell 4, generated from the public v0.774 source. The live game is on the 0.87x line, so a value here can differ from the current patch.

Base URL: ${site}

Point an agent at this file. Download the SQLite catalogue and query it locally. The HTML pages are a JavaScript app with hash routes, so they are a poor source for structured lookup.

The catalogue stores classes, perks, synergies, traits, game changers, spells, shrines, base items, affixes, uniques, and monsters. It does not compute drop simulation, unique effects, or DPS.

## Catalogue

- [th4.sqlite](th4.sqlite): Read-only SQLite database of the v0.774 catalogues
- [QUERY.md](QUERY.md): How to download the database, open it, and query the schema

## Site

- [Reference app](${site}): Human-facing tables and filters
`;

fs.writeFileSync(path.join(web, 'QUERY.md'), query);
fs.writeFileSync(path.join(web, 'llms.txt'), llms);
console.log(`wrote ${path.join(web, 'QUERY.md')}`);
console.log(`wrote ${path.join(web, 'llms.txt')}`);
