# Project notes

## Local The Hell 4 source (v0.774)

The C++ source that `scripts/build-data.mjs` and `scripts/build-items.mjs` parse is on this machine:

- `E:\source\the-hell-4-src-main\src` — complete upstream v0.774 source tree (`src/` with ~330 files; matches
  roboserg/the-hell-4-src branch `upstream`).
- `E:\source\th4-src` — flat working copy of the same source (some edited files, `*_upstream.cpp` backups, and a full
  upstream tree in `upstream_full/the-hell-4-src-upstream/src`). It is missing a few files (e.g. `SpellPanel.cpp`), so
  prefer `E:\source\the-hell-4-src-main\src` when regenerating data.

Regenerate the data files (both scripts accept `--src <dir>`):

```bash
node scripts/build-data.mjs  --src E:/source/the-hell-4-src-main/src   # → src/data/perks.json
node scripts/build-items.mjs --src E:/source/the-hell-4-src-main/src   # → src/data/items.json
```

`pnpm data` / `pnpm items` without `--src` look for `<repo>/th4-src/src`, which does not exist here.

## Reference-caster damage

`src/lib/reference.ts` computes the Spells-table "Ref. damage" numbers at runtime from the formula lines and perk ranks
already stored in `src/data/perks.json` — no data rebuild is needed when the model changes. Reference casters are Mage,
Elementalist and Warlock; the Spells page `Ref. caster` select (`?ref=`) forces one class, and the default picks per spell
the class with the highest clvl-150 damage potential among those that can learn it (Cold is Elementalist-only, Acid is
Warlock-only, Warlocks cannot learn Holy Bolt / Holy Nova — Item.cpp `CheckItemReq` / `BookSpellSkip`). The assumptions are
documented in the component (`SpellsPage.tsx` details block) and in the module header. Only the Spells page shows spell
damage; the Classes page uses spell data just for the innate skill name/description.
