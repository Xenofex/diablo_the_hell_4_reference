# Querying th4.sqlite

This file is the Hell 4 v0.774 reference catalogue. The live game is on the 0.87x line, so a number here can differ from the current patch.

## What The Hell 4 is

Diablo: The Hell 4 is a mod for Diablo 1, an action RPG. You fight monsters, collect loot, and equip your character. Gear can raise base stats, damage, and other combat values. This catalogue stores base items, affix rows, and unique names. A later, more complete database can describe magic items with their affixes and what those affixes actually do.

Download:

- Catalogue: https://xenofex.github.io/diablo_the_hell_4_reference/th4.sqlite
- These notes: https://xenofex.github.io/diablo_the_hell_4_reference/QUERY.md
- Discovery file: https://xenofex.github.io/diablo_the_hell_4_reference/llms.txt
- Drop rules: https://xenofex.github.io/diablo_the_hell_4_reference/droprules.html
- Optional skill: https://xenofex.github.io/diablo_the_hell_4_reference/SKILL.md

Open the database read-only. Use whichever SQLite client you have:

```bash
sqlite3 th4.sqlite "SELECT key, value FROM meta;"
```

```python
import sqlite3
db = sqlite3.connect("file:th4.sqlite?mode=ro", uri=True)
print(db.execute("SELECT key, value FROM meta").fetchall())
```

```js
import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync('th4.sqlite', { readOnly: true });
console.log(db.prepare('SELECT key, value FROM meta').all());
```

Start with the schema:

```sql
SELECT name, type, sql FROM sqlite_master WHERE type IN ('table', 'view') ORDER BY type, name;
SELECT key, value FROM meta;
```

Useful tables and views:

- `class` — 31 subclasses; `id` is the mask bit, `bit` is `1 << id`
- `entry` / `rank` — perks and synergies; `rank.effect` is the formatted rank text
- `entry_class` — perk/synergy ranks joined to the classes that can take them
- `rank_perk_req` — prerequisite perks; `rank` is the rank being bought, `req_level` is the required rank of the prerequisite
- `trait`, `game_changer`, `spell`, `class_info`, `shrine`
- `item` — base items with readable columns. `item.type` is coarse; weapon family is `item.code` (`Bow`, `Sword`, …). Bows and crossbows share `code = 'Bow'`; `name2` marks a crossbow
- `item_class` — bases joined to classes that can use them
- `unique_item` — match a base with `uniq_line`, not `base_id`. One display name can cover many base rows
- `unique_for_item` — that join already done
- `item_effect` — built-in effects on **base** items. Unique effects are not stored
- `affix`, `monster`, `difficulty`
- `entry_fts`, `item_fts`, `unique_fts` — FTS5 search

Class masks: `(mask & (1 << class.id)) != 0`, or join `entry_class` / `item_class`.

Perk points: `clvl - 1`. Synergy points: `clvl / 5`. Rank values are absolute. Stat requirements use base stats.

`spell.mask` is the book class mask. Warlock's class description says the class cannot learn Holy spells, even though Holy Bolt / Holy Nova masks include Warlock.

This database stores catalogue facts. Drop-rule evaluation, reference spell damage, unique effects, attack rate, and a combined DPS model are not tables here. For drop, chest, shop, Magic Find, or why-can't-I-find-this-base questions, read droprules.html. For a damage question, report per-hit pieces the catalogue actually stores, and say when a DPS figure cannot be computed.
