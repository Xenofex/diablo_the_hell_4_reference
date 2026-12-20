# The Hell 4 — Perk Database (React)

Browser database for the perks, synergies, traits and game changers of the Diablo 1 mod **The Hell 4**, built from its v0.774 C++ source.
React 19 + TypeScript + Vite + React Router (HashRouter). No backend.

## Run

Package manager: **pnpm** (`packageManager` is pinned in `package.json`; registry is set to npmmirror in `.npmrc`).

```bash
pnpm install       # dependencies
pnpm dev           # dev server → http://localhost:5173
pnpm build         # type-check + bundle → dist/index.html (single self-contained file)
pnpm preview       # serve the production build
```

`vite-plugin-singlefile` inlines JS and CSS into `dist/index.html`, and the app uses hash routing, so the built file can be
double-clicked (`file://`) or dropped anywhere — no server needed.

## What's inside

- **Browse** (`#/`) — all 287 entries (203 perks + 84 synergies) as a wide matrix table. Columns, left to right:
  - **Perk / Synergy** (sticky, 226px): name link, category/synergy chip, `N ranks · clvl a–b`, and pills for the positive
    availability requirements only (e.g. `trait Kamikaze`, `single-player`, `game changer Night Kin`). Negative `not …`
    restrictions stay on the detail page to keep the column compact.
  - **Description** (sticky): the effect template with `X` placeholders, e.g. `+X points to damage in melee combat`.
  - **Ranks R1–R10**: the value of each rank (multi-value descriptions stack their numbers; descriptions without `%i`
    show `✓`). A cell is highlighted when it is the latest rank unlocked at `Your clvl` (for the selected class, when a single
    class is chosen); ranks above your clvl are dimmed and ranks not open to the selected class are struck through. Hover a
    rank cell for `R# · clvl · full effect · requirements`.
  - **More**: `+N` = how many ranks are hidden after R10 (click the row for the full table); highlighted if your latest
    unlocked rank is among the hidden ones.
  - **Class columns** (31, grouped under the 6 base classes): `✓` = the class can take it, dim `✓` = only some ranks; hover
    for the rank range and the latest rank at your clvl. An active class / base-class filter highlights its columns and dims
    the rest.
  Category separator rows appear in panel order. Clicking a row (or its name link) opens the detail page. Filters live in the
  URL so they survive Back/Forward and can be shared: `#/?cls=0&cat=OFFENSIVE&only=1&clvl=19&q=crit` (`cls`: `all` |
  `g0`..`g5` whole base class | `0`..`30` subclass; `clvl=` empty means "no level").
  The table has no inner vertical scroller: it grows to its full length and scrolls with the page. The two header rows stick
  below the top bar while scrolling, and the name + description columns stick to the left when the page scrolls horizontally
  (top bar, filter bar and footer are pinned horizontally via the `--sx` CSS variable). Page scroll position (vertical and
  horizontal) is remembered per history entry.
- **Detail** (`#/perk/:id`, `#/synergy/:id`) — description and the per-rank table (`Rank | Clvl | Classes | Requires | Effect`).
  The `Requires` column carries each rank's prerequisites: prerequisite perk names are clickable links followed by the minimum
  level they must have (`Slayer ≥ 6` = at least 6 points in Slayer; hover text spells it out, e.g. "requires Slayer at least
  level 6"), plus spell levels (`Fury lvl ≥ 1`) and base stat minimums (`STR ≥ 60`); a legend under the table explains the
  notation. Also: the highlighted "your rank" at the carried `cls`/`clvl` context (whose "Requirements of this rank" line
  spells the prerequisites out in words), trait/GC availability rules, and reverse dependencies ("Required by" — which
  entries need this perk, at which rank and at what minimum level). Child links carry `?cls=…&clvl=…` so the context stays
  while jumping around.
- **Traits** (`#/traits`) — all traits from `Traits.cpp` with benefit / penalty / classes and how many availability rules use them.
- **Game Changers** (`#/game-changers`) — all 29 game changers from `GameChangers.cpp`: name, category tag (e.g. "Adds
  challenge", "Makes game easier"), effect text, the **At creation** rules that `ResetGameChangerButtons()` checks before
  offering it in the creation menu (game mode, class/subclass, trait and other-GC conditions, rendered as pills, with the
  other game changers the rule mentions), and which perks/synergies it **unlocks** (`game changer X` rules) or **blocks**
  (`not game changer X` rules) — ★ marks game changers that affect at least one entry; the counts expand into links. Search
  filters by name, tag, text, rules and affected entries (`#/game-changers?q=…`).
- **Layout**: the app fills the viewport width by default (no max-width cap, so the wide table uses the whole screen). The
  **Full width** toggle in the top bar switches to a centred 1240px column and back; the choice is saved in `localStorage`
  (`th4-width`: `full` | `fixed`, default `full`).

Rules encoded in the data: perk points = `clvl − 1`, synergy points = `clvl / 5`, 1 point per rank, no respec, per-rank values
are absolute, stat requirements are base stats.

## Data pipeline

`src/data/perks.json` is generated from the public TH4 source — **not** hand-edited:

```bash
# 1. get the source (branch `upstream` = pristine TH4; `main` is the Heaven fork)
git clone https://github.com/roboserg/the-hell-4-src
git -C the-hell-4-src checkout upstream

# 2. regenerate the data file from its src/ directory
pnpm data --src ../the-hell-4-src/src --version 0.774
```

`scripts/build-data.mjs` parses five C++ files, plus `enums.h` for the game-changer ids (plain text parsing, nothing is
compiled or executed):

| File | Used for |
|---|---|
| `PerksData.cpp` | `Perk Perks[PERKS_COUNT]` (ranks: clvl, class mask, perk/spell prerequisites, base stat minimums, values) + `PerksPanelOrder` (categories/order) |
| `SynergyData.cpp` | `Perk SynergyPerks[]` |
| `Perks.cpp` | `PerkAvailable()` switch → human-readable trait / game-changer / mode restrictions, plus the per-entry `gcReq` / `gcBan` lists |
| `Traits.cpp` | trait names, benefit/penalty text, class masks |
| `GameChangers.cpp` | `GC_Names_InfoWindow` / `GC_Descriptions_InfoWindow` (name, category tag, effect text) + `ResetGameChangerButtons()` (when each GC is offered at creation) |

Output schema (`src/data/perks.json`): `{ version, classes, groups, perks[], synergies[], traits{}, gameChangers[] }`; each perk/synergy entry has
`id, name, desc` (`::` = line break, `%i` = value placeholder), `cat`, `avail`, `traits[]`, `gcReq[]`, `gcBan[]` (game-changer ids
required / forbidden by its availability rule), optional `note`, and `ranks[{ clvl, mask, perkReq, spellReq, s, d, m, v, values }]`.
Each game changer is `{ id, n, name, tag, desc, avail, traits[], gcs[] }` — `tag` is the header phrase of the in-game text
("Adds challenge", "Makes game easier", …), `desc` keeps paragraphs separated by blank lines, `avail` is the rendered
`ResetGameChangerButtons()` condition (`''` = always available), `traits` / `gcs` are the trait ids and other game-changer ids
that condition mentions. `npm run data -- --src … --version 0.87x` after a game update
is all that's needed to refresh the numbers (re-check `scripts/build-data.mjs` if the C++ layout changes; it fails loudly on
unparsable masks/strings and reports the counts).

## Project layout

```
scripts/build-data.mjs      C++ → JSON generator
src/
  data/perks.json           generated data (imported at build time)
  types.ts                  Rank / Entry / Trait / GameChanger / ClassFilter types
  lib/
    data.ts                 normalised data, class masks, base class groups, BY_ID, REQUIRED_BY, TRAIT_USE, GAME_CHANGERS, GC_REQ_BY, GC_BAN_BY, bestRank(), classCoverage()
    format.ts               fmtMask, effectText, templateText, reqPlain, haystack (search)
    filters.ts              URL search-param <-> filter state, detail context (?cls=&clvl=)
    useScrollRestoration.ts per-history-entry window scroll memory
  components/
    TopBar.tsx  FilterBar.tsx  BrowsePage.tsx  PerkTable.tsx  Pills.tsx
    DetailPage.tsx  RanksTable.tsx  ReqLinks.tsx  TraitsPage.tsx  GameChangersPage.tsx  NotFoundPage.tsx
  App.tsx                   routes + footer
  main.tsx                  HashRouter bootstrap
  styles.css                all styling (CSS variables, dark theme)
```

## Notes

- v0.774 is the newest public TH4 source at the time of writing; the live game is v0.87x, so numbers may differ slightly.
- Availability rules mirror `Perks.cpp` for TH4 v0.774. In upstream v0.774 `SYNERGY_INFERNAL_BARGAIN` is switched off (see
  its `note` in the data); the Heaven fork enabled it.
- "Your clvl" highlight only checks character level (and class, when a single class is selected); prerequisites, stat
  minimums and trait rules are displayed but not evaluated.
