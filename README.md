# The Hell 4 — Perk Database (React)

Browser database for the perks, synergies, traits, game changers, spells and classes of the Diablo 1 mod **The Hell 4**, built from its v0.774 C++ source.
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
- **Spells** (`#/spells`, `?q=…&el=…`) — all 61 entries of `Spell Spells[]` (`Spells.cpp`): name, damage type, spell book description
  (`DrawSpellBook()`), **damage / heal formula** per spell parsed from `GetDamageOfPlayerSpell()` (`Missile.cpp`) — base lines plus
  conditional lines (`if Templar: …`), the **Classic** variant when the source has one, and special readouts (Mana Shield %,
  Bone Spirit %HP, Reflect hits); **Magic to learn** (`RequiredMagic`, +20 per spell level already learned, `clvl ≥ 3·slvl/2` from
  slvl 3, book slvl cap `2·clvl/3+3`); class availability (`RequiredClassMask`, `fmtMask`) and the innate slot-0 class skill
  (`LearnedSpells()`); mana cost (`InitialManaToCast − (slvl−1)·decrement`, min); book quality level / cost and item qlvl / charges;
  range (Incinerate 3, Teleport / Telekinesis 10 tiles) and **cooldowns** (transcribed from `GetSpellCooldownValue()`,
  `thehell2.cpp`, v0.774). Formulas use `MAG` (current Magic), `clvl`, `slvl`, `VIT` (base Vitality) in C++ integer arithmetic.
  The table scrolls with the page (no inner scroller, like the Browse matrix) and its header row sticks below the top bar.
- **Classes** (`#/classes`, `?c=0..5`) — the six base classes as tabs (Warrior, Archer, Mage, Monk, Rogue, Savage). Subclasses of
  a base class are compared in **one matrix table per group** (base class highlighted, then the subclasses in order). In the
  **Full width** layout every subclass of the group sits in a single row — all 8 Savage subclasses together (tables with more
  than 4 columns switch to a denser cell style); in the centred 1240px layout groups with more than four subclasses wrap into
  tables of up to 4 (Savage 4+4, Mage 4+2, Rogue 4+1). Every subclass has the same rows in the
  same order, so columns line up: **description** (`thehell4.rc`), **stats** (a small table per class: STR / MAG / DEX / VIT,
  first row the starting value, second row the cap — `FullPlayerClasses[]`, `th2_proposals.cpp`), **combat** (max block melee /
  arrows, inherent DR, melee accuracy — transcribed switch tables), **base damage**, **with trait Grim Deal** (own row, only
  when a class in the table has an altered formula), **base life & mana** (`LimitPlayerParams()`, `Player.cpp`), **Fury** (class
  skill) effects, **innate skill** (`LearnedSpells()`, slot 0 — inherited from the base class, Iron Maiden / Gladiatrix get Item
  Repair), **starting gear** (real item names from `BaseItems.cpp`, duplicates as `×N`) and special-mechanics **notes**.
  The **base damage** rows come from the `CalcCharParams()` chain (`Item.cpp`, Classic variant included) and are shaped in
  `build-data.mjs`: weapon cases are listed in the class's weapon order — intended weapon first, secondary weapons next, *any
  other weapon* last — with human weapon labels (`CLASS_DAMAGE_RULES`, curated from the class descriptions, start gear and
  class weapon families). Formulas are written for players: no `?:` operators. Every trait / game changer / perk alteration is
  its own line — the plain formula first, then the variants (`trait Barbarian`, `game changer Terminator`, `perk Counterbalance`,
  and their combinations) in the game's check order. The **trait Grim Deal** formula is pulled out of the main list into its
  own row (Warrior bow loses the Ranger bonus; Archer, Scout and Sharpshooter bow damage −CLVL/3%). **Base life & mana** lines
  are likewise listed default first, then each trait / game changer variant (no `if / else if` labels; the source's ternary
  branches such as Engineer or Blood for Blood are split into their own lines too). Stats in the formulas follow the source:
  base damage uses the current `STR` / `DEX` (`CurStrength` / `CurDexterity` — base + item bonuses + stat perks), while base
  life & mana use the base stats `bVIT` / `bMAG` (`BaseVitality` / `BaseMagic`, no item bonuses — item +VIT / +MAG is added
  afterwards as flat life / mana) and the Berserker Fury line uses `bSTR`. The tables scroll horizontally on narrow
  screens with the row labels pinned on the left. Formulas are typeset as math (stacked fractions, `×`, `−`, italic variables)
  by a tiny in-house parser that emits **native MathML** (`src/lib/formula.tsx`) — no math library or fonts are bundled; only
  Fury prose lines that are not a plain `label: formula` stay as text. Trait / game changer / perk names (in weapon-variant
  labels, life & mana captions, combat text, notes and Fury notes) are hoverable terms (`src/components/Term.tsx`): hovering
  shows a tooltip with a short description (trait benefit & penalty, game-changer summary, perk effect) and clicking opens the
  Traits page filtered to that trait, the Game Changers page filtered to that game changer, or the perk detail page. Below the
  matrices: traits exclusive to the group (benefit / penalty / which subclasses may take them) and the perks & synergies
  exclusive to the group (linked to their detail pages), plus how many perks / synergies the base class itself can take.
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

`scripts/build-data.mjs` parses these C++ files, plus `enums.h` for the game-changer ids (plain text parsing, nothing is
compiled or executed):

| File | Used for |
|---|---|
| `PerksData.cpp` | `Perk Perks[PERKS_COUNT]` (ranks: clvl, class mask, perk/spell prerequisites, base stat minimums, values) + `PerksPanelOrder` (categories/order) |
| `SynergyData.cpp` | `Perk SynergyPerks[]` |
| `Perks.cpp` | `PerkAvailable()` switch → human-readable trait / game-changer / mode restrictions, plus the per-entry `gcReq` / `gcBan` lists |
| `Traits.cpp` | trait names, benefit/penalty text, class masks |
| `GameChangers.cpp` | `GC_Names_InfoWindow` / `GC_Descriptions_InfoWindow` (name, category tag, effect text) + `ResetGameChangerButtons()` (when each GC is offered at creation) |
| `Spells.cpp` | `Spell Spells[]` — name, element, mana, `RequiredMagic` / `RequiredClvl` / `RequiredClassMask`, book & item data |
| `Missile.cpp` | `GetDamageOfPlayerSpell()` switch — the C++ statement tree is parsed and transliterated into formula lines (`min`/`max`, `MAG`, `clvl`, `slvl`, `VIT`, `Perk(…)`, `if …:` conditions, Classic branch) |
| `SpellPanel.cpp` | `DrawSpellBook()` spell book description texts, per-second / healing / special readouts, ranges; `LearnedSpells()` innate class skill |
| `th2_proposals.cpp` | `FullPlayerClasses[]` — per-subclass start stats, max stats and start items |
| `BaseItems.cpp` | `BaseItemsData[]` — base item id → in-game item name (used for starting gear) |
| `thehell4.rc` | class / subclass description strings (ids 1046-1085) |
| `Item.cpp` | `CalcCharParams()` base-damage chain — symbolically executed per class, then shaped into ordered weapon cases (`weapon` + `cond` + `formula`; `?:` ternaries and `+ Perk(…)` terms expanded into separate default / variant lines; trait Grim Deal variants separated into `grim`; Classic branch) |
| `Player.cpp` | `LimitPlayerParams()` class chain — symbolically executed into base `life` / `mana` formula lines (default first, then trait / game-changer variants; ternaries expanded) |

Spell **cooldowns** are transcribed from `GetSpellCooldownValue()` in `thehell2.cpp` into the `SPELL_COOLDOWNS` map (and the few
formulas not computed in `GetDamageOfPlayerSpell()` into `SPELL_SPECIAL_FORMULAS`) — both are constants in `build-data.mjs` with
source line references; re-check them when updating the data for a newer game version. Likewise the per-class combat tables
(melee accuracy bonus, max block caps, inherent DR — `CLASS_COMBAT`), the Fury effect lines (`CLASS_FURY`), the special
mechanic notes (`CLASS_NOTES`) and the per-class weapon-case order and labels (`CLASS_DAMAGE_RULES`) are transcribed constants
with source references. The build fails loudly if a generated damage branch matches no weapon rule, so a changed source chain
cannot silently drop a formula.

Output schema (`src/data/perks.json`): `{ version, classes, groups, perks[], synergies[], traits{}, gameChangers[], spells[], classInfo[] }`; each perk/synergy entry has
`id, name, desc` (`::` = line break, `%i` = value placeholder), `cat`, `avail`, `traits[]`, `gcReq[]`, `gcBan[]` (game-changer ids
required / forbidden by its availability rule), optional `note`, and `ranks[{ clvl, mask, perkReq, spellReq, s, d, m, v, values }]`.
Each game changer is `{ id, n, name, tag, desc, avail, traits[], gcs[] }` — `tag` is the header phrase of the in-game text
("Adds challenge", "Makes game easier", …), `desc` keeps paragraphs separated by blank lines, `avail` is the rendered
`ResetGameChangerButtons()` condition (`''` = always available), `traits` / `gcs` are the trait ids and other game-changer ids
that condition mentions.
Each spell is `{ id, n, name, elementId, element, desc, notes?, mana, manaPerLevel, minMana, reqMagic, reqClvl, mask, bookQlvl,
itemQlvl, bookCost, minCharges, maxCharges, targeted, town, range?, skillFor[], cooldown?, formula }` where
`formula = { kind: 'damage' | 'dps' | 'heal' | 'special' | 'none', std: [lines], classic?: [lines], note? }`; conditional formula
lines start with `if …:` and `classic` holds the Classic-mode branch when it differs. `bookQlvl = -1` marks entries that are not
learnable from a book (skills, relics, runes, placeholders).
Each `classInfo` entry (one per subclass, aligned with `classes[]`) is `{ id, n, name, base, group, desc, tagline?, skill, start[4],
max[4], gear[], damage, life, mana, toHit, blockMelee, blockRanged, dr, fury[], notes? }` where `start`/`max` are `[STR, MAG, DEX,
VIT]`, `damage = { std: [{ weapon, cond, formula }], grim?: [...], classic?: [...] }` (weapon cases in the class's order of intent;
`cond` = trait / game changer / perk variant, `''` for the plain formula; formulas contain no `?:`; `grim` = trait Grim Deal
formulas), `life` / `mana` are `{ std: [{ when, formula }], classic?: [{ when, formula }] }` (the default line has `when: ''` and
comes first, then the trait / game-changer variants), `skill` is the innate slot-0 spell id (on every subclass), and
`tagline` appears only on the base-class entry of each group. `npm run data -- --src … --version 0.87x` after a game update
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
    formula.tsx             library-free math typesetter: formula string -> native MathML
    format.ts               fmtMask, effectText, templateText, reqPlain, haystack (search)
    filters.ts              URL search-param <-> filter state, detail context (?cls=&clvl=)
    useFullWidth.ts         reacts to the top bar's Full width toggle (body.full-width)
    useScrollRestoration.ts per-history-entry window scroll memory
  components/
    TopBar.tsx  FilterBar.tsx  BrowsePage.tsx  PerkTable.tsx  Pills.tsx
    DetailPage.tsx  RanksTable.tsx  ReqLinks.tsx  TraitsPage.tsx  GameChangersPage.tsx  SpellsPage.tsx  ClassesPage.tsx  Term.tsx  NotFoundPage.tsx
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
