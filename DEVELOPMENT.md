# Development notes

Player-facing overview: [README.md](README.md).

This file is how the app is built. It is a browser database for the perks, synergies, traits, game changers, spells, shrines, classes, base items and drop rules of the Diablo 1 mod **The Hell 4**, generated from its v0.774 C++ source.
React 19 + TypeScript + Vite + React Router (HashRouter). No backend.

## Run

Package manager: **pnpm** (`packageManager` is pinned in `package.json`; registry is set to npmmirror in `.npmrc`).

```bash
pnpm install       # dependencies
pnpm dev           # dev server → http://localhost:5173
pnpm build         # type-check + both bundles below
pnpm preview       # serve dist/ — offline file at /
pnpm preview:web   # serve dist/web — the split site
pnpm test          # Playwright tests in the installed Google Chrome
```

`pnpm build` writes two bundles from the same source:

- `dist/index.html` — one self-contained file. `vite-plugin-singlefile` inlines every JS module and the CSS, and the app uses hash routing, so this file can be double-clicked (`file://`) or dropped anywhere. No server needed.
- `dist/web/` — the same app as separate modules, for publishing. The first response is the shell (top bar, styles, class list). Opening a section then loads that section's catalogue: perks and synergies for the home page, and spells, traits, classes, game changers, or the item database only when that section is opened. GitHub Pages publishes this directory. Hash routing is unchanged, so the host does not need a SPA fallback. Link previews read the title and description in that `index.html`, because every hash route is the same document. The web build also includes `robots.txt` and is the only one that loads Google Analytics. There is no sitemap: that file needs the public origin. After the web bundle, `scripts/publish-agent.mjs` builds `th4.sqlite`, server-renders [`DropRulesPage.tsx`](src/components/DropRulesPage.tsx) to `droprules.html`, and copies the repo [`QUERY.md`](QUERY.md), [`llms.txt`](llms.txt), and [`SKILL.md`](SKILL.md) into `dist/web/` so an agent can download the catalogue, read the drop rules, and query locally. The **Chatbot** button in the top bar copies a one-line instruction that starts at `llms.txt`, and can also copy or download the skill.

`pnpm build:offline` and `pnpm build:web` build one of the two. The offline build empties `dist/` first, so run `pnpm build` when you want both.

## Publishing (GitHub Pages)

Pushes to `main` run [`.github/workflows/pages.yml`](.github/workflows/pages.yml). The workflow installs with pnpm, runs `pnpm build` (both bundles, the agent catalogue, plus `scripts/check-split.mjs`), and deploys `dist/web` with the GitHub Pages actions. The repository Pages source is **GitHub Actions**. There is no `gh-pages` branch. Agents start at [`llms.txt`](https://xenofex.github.io/diablo_the_hell_4_reference/llms.txt).

Site: https://xenofex.github.io/diablo_the_hell_4_reference/

`base` in `vite.config.ts` is `'./'`, and routing is hash-based, so the project-pages subpath needs no rewrite and the host needs no SPA fallback. The install step passes `--registry https://registry.npmjs.org`. Local installs keep the npmmirror registry in `.npmrc`.

### Google Analytics

The published site reports to Google Analytics 4. `VITE_GA_TAG_ID` in [`.env.web`](.env.web) is the id from the snippet Google Analytics generates: the Google tag id (`GTM-…` or `GT-…`) or the web stream's measurement id (`G-…`). Google treats them as the same tag, so either works. Leave it empty to ship without analytics. Only `vite build --mode web` reads `.env.web`, so the offline file never loads the tag (`scripts/check-split.mjs` fails the build if it does) and `pnpm dev` sends nothing. [`src/lib/analytics.ts`](src/lib/analytics.ts) loads gtag.js at startup, and `RouteTracker` in `App.tsx` sends one `page_view` per hash route, without the filter query.

In the stream's **Enhanced measurement** settings, turn off **Page changes based on browser history events**. Every filter change rewrites the hash query, so that option would log each of them as a page view, on top of the route changes.

## What's inside

- **Perks & Synergies** (`#/`) — all 287 entries (203 perks + 84 synergies) as a wide matrix table. Columns, left to right:
  - **Perk / Synergy** (sticky, 226px): name link, category/synergy chip, `N ranks · clvl a–b`, and pills for the positive
    availability requirements only (e.g. `trait Kamikaze`, `single-player`, `game changer Night Kin`). Negative `not …`
    restrictions stay on the detail page to keep the column compact.
  - **Description** (270px): the effect template with `X` placeholders, e.g. `+X points to damage in melee combat`.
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
  URL so they survive Back/Forward and can be shared: `#/?cls=0&cat=OFFENSIVE&only=1&clvl=40&q=crit` (`cls`: `all` |
  `g0`..`g5` whole base class | `0`..`30` subclass; `clvl` is omitted until set — missing or empty means no level).
  The table has no inner vertical scroller: it grows to its full length and scrolls with the page. The two header rows stick
  below the top bar while scrolling, and the name column sticks to the left when the table scrolls horizontally. The table
  area scrolls horizontally inside a sticky-header shell and the page stays within the viewport. Page scroll position is
  remembered per history entry.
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
  **Reference damage** column: average hit damage at clvl 1 / 20 / 40 / 60 / 80 / 100 / 150 for fixed reference casters —
  Mage, Elementalist or Warlock, chosen by the **Ref. caster** select (`?ref=Mage|Elementalist|Warlock`; omitted =
  **Default**, which picks per spell the class with the highest reference damage at clvl 150 among those that can learn it).
  Each is a pure-Magic build (all 5 stat points per level into Magic, Gain Magic at the highest unlocked rank) with its spell
  learned to the highest level its Magic and clvl allow (+ Spell Mastery, a Mage-only perk) and its expected damage perks: the
  spell element's Mastery (where the class can take it) + Spell Power synergy (not available to the Elementalist), at the
  highest class-allowed rank (class mask, clvl, base-stat minimums) — after those bonuses and the ×4 Fire / Lightning /
  Arcane multiplier, before monster resistance (Cold / Acid are not ×4; no gear, traits, Fury or game changers). The chosen
  class is labelled above non-Mage cells; a class that cannot learn the spell (Cold = Elementalist only, Acid = Warlock
  only, Warlock cannot learn Holy) shows `—`. Computed at runtime in `src/lib/reference.ts` from the formula lines and perk
  ranks in `perks.json`; hovering a value shows its inputs (MAG, slvl, bonus, min–max), and a collapsible block under the page
  rules lists the per-class, per-level stats and perks.
  The table has no inner vertical scroller (like the Perks & Synergies matrix) and its header sticks below the top bar; the
  table area scrolls horizontally with the Spell column stuck to the left, while the page stays within the viewport.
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
- **Items** (`#/items`, `#/item/:id`) — the **Item Database**: all 2895 base items from `BaseItemsData[]` (`BaseItems.cpp`)
  with damage / AC / DFE / melee-absorb / arrow-absorb / thorns roll ranges, durability, template requirements (Min–Max),
  class mask, specialization, magic code, price, itemLevel and built-in effects. Both pages are **stateless** (no character
  panel, no state URL params):
  - **Browser** (`#/items`, `?q=&cls=&type=&ilmin=&ilmax=&drop=&sort=`) — search, a regular **class filter** (`cls`: `all`
    | `g0`..`g5` whole base class | `0`..`30` subclass, same values as the perks page; `classGate` = mask bit + Exiles,
    a base class matches any of its subclasses), one **grouped type filter** (`type`: Weapons — Sword, Mace / hammer, Axe,
    Bow, Staff, Knife, Mallet, Claw, Pistol, Trap, Flask · Armor — Helm, Body armor (light / mid / heavy), Shield, Gloves,
    Boots, Belt · Jewelry — Ring, Amulet · Other — potions / books / relics & misc, Gold; only types that exist in the
    data and, with a class filter set, only types that class can use are offered), itemLevel min/max, sort, droppable-only.
    The table is paginated (150 rows per page, top and bottom pager); it scrolls horizontally inside the
    table area with a sticky header, like the Perks & Synergies matrix.
    Each row shows stats, requirements, classes, price and a static **Sources** pill strip (`Mob`, `Boss`, `Chest`,
    `Q.Chest`, `G.Basic`, `G.Prem`, `Wirt`; bright = the base can come from that source in principle in TH4 — base-level
    rules only: ChanceToDrop > 0, TH4 mode bit, code exclusions for bosses / quest chests, itemLevel reach ≤ 178 monsters /
    ≤ 184 chests, shop ReqMax ≤ 765, Griswold basic validity + itemLevel ≤ 16, Griswold premium / Wirt clvl reach — hover a
    pill for the rule; dim = never).
  - **Detail** (`#/item/:id`) — player-facing, with no source-code explanations in the page body. **1 · The item** — one
    card holding two side-by-side key/value tables: the numeric stats on the left (damage
    `(minLow–minHigh) - (maxLow–maxHigh)`, armor class, DFE, absorb %, thorns, durability, required str/mag/dex/vit/clvl
    ranges, item level, price) and the rest on the right (allowed classes, type, game mode, built-in effects when present).
    **2 · How to get it**:
    - **A · Base stat gate** — one merged table: a shared `clvl` column (20 / 40 / 60 / 80 / 100) with three grouped headers
      (Monster drops & ordinary chests, Boss drops & quest chests, Griswold & Wirt) showing the minimum Base stat needed for
      the base’s max requirement; the heading has an HTML tooltip explaining the calculation.
    - **B · Sources** — **Drop and Chests**: one table indexed by Difficulty with grouped headers **Monster drop · Boss
      drop · Chests** (mlvl, dlvl, magic qlvl, affix window; chest quality range, min dlvl, quality there). **Vendors**:
      Griswold basic is its own headed block with a single line (white stock from the min clvl); Griswold premium and
      Wirt share one titled clvl table (20–100) with a spanned title over each vendor’s columns, then the eligible-affix
      lists, and the “Not available from” list.
    - **C · Unique** — every `UniqueItems.cpp` row of the base’s `uniqLine` (name, qualityLevel, set, gold, needed mob /
      boss mlvl on Horror, first dlvl).
- **Drop Rules** (`#/items/drop-rules`, a subpage of Items; `#/drop-rules` redirects there) — the player-facing explainer behind the item pages. The default view covers what a kill drops
  (nothing, gold, or an item), which monsters count as bosses, the class / base-stat / depth gates, white-magic-unique
  quality and Magic Find, chests, shops, finding vs wearing, and a short troubleshooting list. Exact formulas, cap tables,
  monster pools, chest item levels, affix tables, shop quality, and the worked-example numbers sit in collapsed
  `<details>` blocks.
- **Layout**: the app fills the viewport width by default (no max-width cap, so the wide table uses the whole screen). The
  **Full width** toggle in the top bar switches to a centred 1240px column and back; the choice is saved in `localStorage`
  (`th4-width`: `full` | `fixed`, default `full`). Wide tables (Perks & Synergies, Items, Spells) scroll horizontally inside
  their own area; the page itself only scrolls vertically, and the top bar stays pinned with `position: sticky`. In the
  centred layout those tables automatically break out to the full viewport width when it is wide enough to fit the whole
  table without horizontal scrolling; windows only slightly wider than the 1240px column keep the centred, internally
  scrolling table.

Rules encoded in the data: perk points = `clvl − 1`, synergy points = `clvl / 5`, 1 point per rank, no respec, per-rank values
are absolute, stat requirements are base stats.

## Data pipeline

`src/data/perks.json` is generated from the public TH4 source — **not** hand-edited. The source is cloned from
[roboserg/the-hell-4-src](https://github.com/roboserg/the-hell-4-src), an **unofficial** repository that is not affiliated with
the TH team (the mod's homepage is the [TH team Patreon page](https://www.patreon.com/thmod/about)):

```bash
# 1. get the source (branch `upstream` = pristine TH4; `main` = `upstream` + that fork's build changes)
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

`src/data/items.json` (item database, ~1.3 MB) is generated the same way from the same source tree:

```bash
pnpm items -- --src ../the-hell-4-src/src --version 0.774   # scripts/build-items.mjs → src/data/items.json
pnpm check-items                                             # scripts/check-drops.mjs — 351 assertions incl. the §3.12 worked example and the round-2 helpers
```

`scripts/build-items.mjs` reads the C++ files as latin1 (plain-text parsing, nothing compiled or executed) and asserts its
row counts (2895 base items, 424 `BaseMonsters` rows `BM_0..BM_423`, 948 affixes = 413 prefixes + 535 suffixes, 113
`AffixEffect::Table` rows, 454 built-in base effects on 385 rows, 4926 `UniqueItemsData` rows with uniqId 0..4925, quality
1..63, 1072 distinct `uniqLine` values):

| File | Used for |
|---|---|
| `BaseItems.cpp` | `BaseItemsData[]` — every base item: stats, requirements, class mask, specialization, magic/spell code, price, built-in `BaseEffect`s |
| `BaseMonster.cpp` | `BaseMonsters[BM_COUNT]` — valid mode bits, dlvl range, `MonsterBaseLevel`, HP, to-hit, damage, AC, XP (used for the spawn-pool filter and mlvl windows) |
| `Affixes.cpp` | `Affixes[]` — magic prefixes/suffixes (quality 1–186): effect, type, value ranges, item mask, specialization, DoubleChance, NotCursed, req clvl |
| `UniqueItems.cpp` | `UniqueItemsData[]` — unique rows (4926, uniqId 0..4925): name, baseId, uniqLine, uniqueSetIndex, QualityLevel, GoldValue. 149 rows carry an inline `/* … */` comment between the name literal and the next comma (e.g. `"Griswold's Fencer" /* horror */`) — comments are stripped before parsing, so the quick regex count of 4777 was 149 rows short |
| `AffixEffects.cpp` | `AffixEffect::Table` — which BaseEffect fields (Min / Max / Chance) each `AE_*` effect reads (for effect text) |
| `enums.h` | `ITEM_CODE`, `EQUIPPED_LOCATION`, `ITEM_TYPE`, `ITEM_SPECIALISATION`, `MAGIC_CODE`, `PLAYER_SPELL`, `AFFIX_EFFECT`, `PLAYER_FULL_CLASS`, `ITEM_PLAYER_CLASS_MASK`, `ITEM_AFFIX` — masks are evaluated from the enum text |
| `difficulty.cpp` | difficulty names (non-Classic + Classic), cross-checked against a transcribed table |
| `dataseg.cpp` | `GriswoldQlvlRandomizationArray[]`, `OilQuality[10]` |
| `Item.cpp` | `ChanceMagicBase`, `ChanceUniqueMob`, `MagicFindUniqueDiv`, `ChanceUniqueBoss[]` |
| `engine.h` | `CurItemGenVersion` (selects the boss unique chance) |

Output schema (`src/data/items.json`): `{ version, difficulties[], const, enums, items[], monsters[], affixes[], uniques[] }`;
items and affixes use compact keys (`id, n, n2, m, ch, il, ty, loc, code, dmg, ac, dfe?, ma?, th?, ar?, dly?, dur?, r[10],
mask, spec, f, mc, sp, ul, price, fx?`; enum values index the display arrays in `enums`). `r` = `[strMin, strMax, magMin,
magMax, dexMin, dexMax, vitMin, vitMax, lvlMin, lvlMax]`; `f` flags = 1 Exiles-forbidden, 2 throwing, 4 IsUncommon; `ma` /
`ar` / `th` = min/max absorb or thorns low/high ranges; `fx` rows = `[AE id, type, minLow, minHigh, maxLow, maxHigh,
chanceLow, chanceHigh]`. Affixes: `{ id, n, fx, t, q, p, m, s, v[6], d, nc, g[2], r[2], mul }` — `p` 1 = prefix, `m`/`s` =
item/specialization masks, `v` = minLow, minHigh, maxLow, maxHigh, chanceLow, chanceHigh, `d` = DoubleChance, `nc` =
NotCursed, `g` = gold value range, `r` = min/max required clvl, `mul` = price multiplier. Uniques: `{ id, n, baseId, line,
set, q, g }` — uniqId, name, baseId, uniqLine, uniqueSetIndex, QualityLevel, GoldValue (effects are not stored).

**Drop / shop rule evaluation** lives in `src/lib/drops.ts` (implementation split under `src/lib/drops/`) — a pure module (no React, no data imports) with the formulas
(`itemLevelByDungeonLevel`, `maxReqParam`, `qlvlForMagicItem`, `shopQlvl`, `griswoldCap`, `griswoldStock`, `wirtQ`,
`cutLimit`), the state-based source predicates still used by the Drop Rules worked example and the checks (`buildContext`,
`quickSourceMask`, `evalItem`), the affix-mask helper (`itemAffixMask`, `eligibleAffixes`) and the stateless circumstance
helpers the item pages use: gate tables (`gateNeed`, `gateBonus`), `minDlvlForCap`, spawn pools & lookups (`poolByDlvl`,
`mlvlLookup`, `monsterDlvlRange`, `poolMlvlRange`), per-difficulty requirements (`neededMlvl`, `bossNeededMlvl`,
`monsterMlvlWindow`, `bossMlvlWindow`), chests (`chestQualityRange`, `chestMinDlvl`, `chestAffixWindow`), shops
(`griswoldClvlRange`, `griswoldItemSlots`, `griswoldBasicMinClvl`, `wirtQAtClvl`, `wirtMinClvl`), socketing (`socketChance`,
`socketInfo`, `socketableType`), unique gates (`uniqueItemQuality`, `uniqueMinMlvl`, `uniqueTier`), the static source mask
(`staticSourceMask`, `STATIC_SOURCE_HINT`) and `classPoolNotes`. `scripts/check-drops.mjs` runs the module directly under
Node (type stripping) and checks the brief §3.12 fixtures, dlvl thresholds, elixir/oil rules, class gates, shop bands,
quick-vs-full agreement across several game modes, plus the unique data, gate / clvl / socket / unique helper numbers.

Not modelled yet (listed on the Drop Rules page): unique item **effects** (the rows and
their quality levels are listed), hand-coded boss `MonsterLevel` overrides / specific boss pools, trait/GC-dependent
filters (Mamluk, Pistoleer, Ranger, Paladin, Black Witchery, Old Fashioned, Fechtmeister, TwoTowers, Axepertise, Scissor,
Enclave Soldier), ring/amulet per-difficulty class rules, class-specific relict/book bans, and the shop reroll loops.

## Project layout

```
scripts/build-data.mjs      C++ → perks.json generator
scripts/build-items.mjs     C++ → items.json generator (base items, affixes, monsters, constants)
scripts/check-drops.mjs     Node assertions for src/lib/drops.ts (worked example, thresholds, quick/full agreement)
e2e/                    Playwright tests of the main routes (pnpm test). Uses installed Chrome.
src/
  data/perks.json           generated data (imported at build time)
  data/items.json           generated item database (base items, monsters, affixes, enums, constants)
  types.ts                  Rank / Entry / Trait / GameChanger / ClassFilter / item database types
  lib/
    classes.ts              version, class list, groups, classFilter, fmtMask — the shell's only catalogue
    data.ts                 perk & synergy entries, BY_ID, REQUIRED_BY, TRAIT_USE, GC_REQ_BY, GC_BAN_BY, bestRank(), classCoverage()
    spells.ts               spells slice of perks.json (spells page)
    traits.ts               traits slice (traits, detail, classes)
    classInfo.ts            subclass overview slice (classes page)
    gameChangers.ts         game changer slice (game changers page, class term links)
    shrines.ts              shrine names, effects, and on-screen messages (shrines page)
    routes.ts               lazy page chunks; preloadRoute warms the chunk for a hash
    drops.ts                public entry for the drop/shop rule engine; re-exports src/lib/drops/
    drops/                  state, formulas, gates, class pools, context, source predicates, verdicts, stateless helpers, affixes
    items.ts                public entry for the item catalogue; re-exports src/lib/items/
    items/                  items.json access, slugs, filter URL params (q/cls/type/il/drop/sort), type groups, display helpers
    reference.ts            reference-caster damage model for the Spells table (Mage / Elementalist / Warlock profiles per milestone clvl, formula evaluator, perk ranks)
    formula.tsx             library-free math typesetter: formula string -> native MathML
    format.ts               effectText, templateText, reqPlain, haystack (search); re-exports fmtMask
    filters.ts              URL search-param <-> filter state, detail context (?cls=&clvl=)
    useFullWidth.ts         reacts to the top bar's Full width toggle (body.full-width)
    useScrollSync.ts        mirrors horizontal scroll from a split table body to its sticky header
    useScrollRestoration.ts per-history-entry window scroll memory
    agentShare.ts           chatbot one-liner, SKILL.md text, clipboard and download helpers
  components/
    TopBar.tsx  AgentShare.tsx  FilterBar.tsx  PerksSynergiesPage.tsx  PerkTable.tsx  Pills.tsx
    DetailPage.tsx  RanksTable.tsx  ReqLinks.tsx  TraitsPage.tsx  GameChangersPage.tsx  SpellsPage.tsx  ClassesPage.tsx  ShrinesPage.tsx  Term.tsx  NotFoundPage.tsx
    ItemsPage.tsx  ItemDetailPage.tsx  DropRulesPage.tsx  InfoTip.tsx (shared portal HTML tooltip)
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
- Item database: the brief's research counts were off by a little — `BaseMonsters[BM_COUNT]` really has **424** rows
  (the research helper silently skipped `BM_260`/`BM_261` because of `/* */` comments inside their to-hit lines, and the
  array runs through `BM_H_423`), `Affixes[]` has **948** rows (413 prefixes + 535 suffixes; quality 1–186), and
  `UniqueItemsData[]` has **4926** rows (uniqId 0..4925), not 4777: 149 rows have an inline `/* … */` comment between the
  name and the next comma (`"Griswold's Fencer" /* horror */`, `"Midas' Touch" /*unused*/`). No base in v0.774 uses
  `ChanceToDrop = 2`, but the double-weight rule is implemented anyway. Row counts are asserted by the generator.
- Unique rolls use the plain drop qlvl only (`MonsterDropLevel`, +4 for bosses): a unique rolled on the magic re-roll pass
  is discarded and the seed retried (`thehell2.cpp:947-951`), so the re-roll qlvl never yields the final unique. The unique
  table lists uniques by `uniqLine` (which is what `SelectRandomUnique` matches — not `baseId`), and its Horror mob / boss
  mlvl includes the base’s own itemLevel availability.
