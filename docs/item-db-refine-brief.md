# TH4 Item Database — refinement brief (round 2)

Follow-up session brief. The item database v1 was built in the previous session (all changes are **uncommitted** in
`C:\Users\xenof\Documents\deepseek-chat\th4-perks-app`). The user has reviewed it and asked for four refinements. This
file is the spec for them.

## Read first

1. `docs/item-db-brief.md` — the verified drop/shop rules, formulas, `file:line` anchors and §8 corrections (ground truth
   for any number you show).
2. `DEVELOPMENT.md` — app conventions + the current item pages description.
3. The current item code (read before editing):
   - `src/lib/drops.ts` (pure rule engine: formulas, pool, 7 source predicates, `evalItem`, affix helpers)
   - `src/lib/items.ts` (data access, char-state/filter URL params, display helpers)
   - `src/components/ItemsPage.tsx`, `ItemDetailPage.tsx`, `ItemStatePanel.tsx`, `DropRulesPage.tsx`
   - `src/types.ts` (item types at the bottom), `scripts/build-items.mjs`, `scripts/check-drops.mjs`, `src/data/items.json`,
     `src/App.tsx`, `src/components/TopBar.tsx`, `src/styles.css`
4. TH4 v0.774 source: `E:\source\the-hell-4-src-main\src` (several files are latin1 — read as `latin1`; never edit).

The user will keep interacting with this session after you deliver; expect follow-up tweaks. `pnpm build` must pass and
**do not commit**.

---

## The user's requests (verbatim)

1. *"The item detail page, where to get: don't tell the exact reasons why it can drop, can be obtained form Griswold, simply under what circumstances: what mlvl, where you can find these mlvl monsters, what BaseStr, BaseDex, etc is required at level 20, 40, 60, 80"*
2. *"The list filters, The code and slot filer could be combined into one: e.g. weapons: sword, mace, etc; armor: helm, body armor, gloves, boots; jewel: (if applicable). This should show only what's available to the current class, if the class filter is set"*
3. *"Remove the top character definition. Make the class filter as a regular filter."*
4. *"The item detail page should show the basic item information first, like damage,, armor class, DFE, etc, followed by required stats range, duribility range, etc. This is the first section. The next section would be how do you get such an item. How do you get the basic, socketed, magic, rare and unique form of it. From what mlvl monster, where you can find those monsters, or what clvl is required to purchase from Griswold and wirt. Of course the base stat gate, at level 20, 40, 60, ... what base stat is required for this item to appear in the regular monster, boss monster's drop pool"*

---

## 1. Items list page (`#/items`) — requests 2 and 3

### 1.1 Remove the character-state panel and everything state-dependent

- Remove `<ItemStatePanel …>` from the Items page (it was at the top of the page). The list must no longer depend on
  clvl / Difficulty / dlvl / stats / mode / perks: drop those URL params from the items list
  (`readCharState`/`writeCharState`/`stateQuery` usage there, `ItemStatePanel.tsx` if unused, `buildItemsQuery`).
  The detail page also becomes stateless (§2) — remove the state panel there too.
- Remove the per-state **quality cards** (`qualityCards` in `ItemsPage.tsx`), the **"Source at my state"** source filter
  (`filters.src`) and the state-dependent `quickSourceMask` row pill strip.
  - For the table, the user's goal is still "what gear can I get and where from". Suggested replacement: a **static
    "Sources" column** showing which of the 7 sources can offer this base *in principle* (white lists / pool validity, not
    character state): e.g. `Mob · Boss · Chest · Q.Chest · G.Basic · G.Prem · Wirt`, dim when the base can never come from
    that source. Use base-level predicates only (e.g. `ChanceToDrop > 0` + mode bit; the boss/Q.Chest code exclusions
    IC_0_OTHER / IC_11_GOLD / IC_14_EAR; `basicBaseValid` + itemLevel ≤ 16 for Griswold basic; `magicBaseValid` + the
    base's itemLevel reachable by some clvl for Griswold premium / Wirt — see §3.5/§3.6 for the clvl ranges; do not
    depend on the player's stats). Keep it simple and explain the meaning in a tooltip. If a clean static definition is
    not possible for a source, it's fine to drop the pill for that source rather than show something misleading.
- The Drop Rules page (`#/drop-rules`) can stay as it is (its worked example is a fixed default state, not the list
  state) — but check it doesn't reference the removed panel; update it if needed.

### 1.2 Class filter becomes a regular filter

- Add a **class filter** to the Items filter bar exactly like the perks Browse page / `FilterBar.tsx` class selector:
  `All classes` + the 6 base-class groups (`g0`..`g5`) + the 31 subclasses (`0`..`30`), in URL param `cls` (same values
  as the perks page). Replace the old `clsOk` checkbox ("class-compatible") and the old state-panel class choice.
- When a class is selected, the list shows only bases available to that class:
  `(RequiredClassMask & (1 << cls)) != 0` and, for the exile subclasses (25..29), `ForbiddenForExiles` must be false
  (`classGate(item, cls)` in `drops.ts`). For a base-class group filter (`g0`..`g5`), match any subclass in the group.
- No clvl / stats inputs.

### 1.3 One combined type filter instead of code + slot

- Replace the two separate `<select>`s (`code` = item code, `loc` = equipped-location/"slot") with **one grouped type
  `<select>`** using `<optgroup>`s (single select; "All types" default). Only include groups/options that exist in the
  data. Suggested groups (enum labels are in `items.json` → `enums.codes` / `enums.locs`):
  - **Weapons** — Sword, Mace / hammer, Axe, Bow, Staff, Knife, Mallet, Claw, Pistol, Trap, Flask
    (`IC_1_SWORD, IC_4_MACE, IC_2_AXE, IC_3_BOW, IC_10_STAFF, IC_21_KNIFE, IC_22_MALLET, IC_20_CLAW, IC_23_PISTOL,
    IC_19_TRAP, IC_18_FLASK`).
  - **Armor** — Helm, Body armor (codes 6/8/9 light/mid/heavy: one option, or sub-options "Light / Mid / Heavy body
    armor" if you prefer), Shield, Gloves, Boots, Belt
    (`IC_7_HELM; IC_6/8/9; IC_5_SHIELD; IC_15_GLOVE; IC_16_BOOTS; IC_17_BELT`).
  - **Jewelry** — Ring, Amulet (`IC_12_RING, IC_13_AMULET`).
  - **Other** — whatever remains (books, potions, relics, quest items, gold, `IC_0_OTHER` …) — only if it makes sense
    for the browser; or "Miscellaneous". Look at what the remaining rows actually are before naming the group.
- The URL param can stay `code=<IC>` / a small type id (design the param so existing links don't matter — the page is new).
- **Only show what's available to the current class**: when a class filter is set, the type `<select>` must only offer
  types for which at least one base is available to that class (hide or disable options/groups with zero matches;
  recompute the option list from the class-filtered rows). With no class filter, show everything.

### 1.4 Filter bar result

Search (keep), Class (new regular filter), Type (combined, class-aware), itemLevel min/max, sort, "droppable only"
(keep if useful), maybe "sources" multi/any filter if you like. Filters stay in the URL query like the rest of the app.
Update the table's first columns: name, type (single combined label from the new type), itemLevel, stats, requirements,
classes, price, sources (static).

---

## 2. Item detail page (`#/item/:id`) — restructure (requests 1 and 4)

The page becomes **stateless** (no character-state panel, no `evalItem` "your state" YES/NO arithmetic, no
"short by N"), with two main sections in this order.

### 2.1 Section 1 — the item itself (basic information first)

Order the content roughly as the user listed:
1. **Name** (+ `name2`), type + slot, itemLevel, price range, specialization, magic code / spell, uniqLine, class mask
   (as pills/names), forbidden-for-exiles, `ChanceToDrop` (drops / never drops / double weight — note 0 = never).
2. **Damage** (weapon: min damage low–high, max damage low–high roll ranges), **armor class** range, **DFE** range,
   plus the other defensive numbers when present: melee/arrow absorb %, thorns, item type/slot.
3. **Durability** range.
4. **Required stats range** (`RequiredStrengthMin–Max`, `RequiredDexterityMin–Max`, `RequiredVitalityMin–Max`,
   `RequiredMagicMin–Max`, `RequiredLevelMin–Max`) — the template ranges; explain that a rolled item gets a random value
   in the range and equipping needs **current** stat + Advanced User ≥ rolled value.
5. **Built-in effects** (e.g. Short Knife `+3–5 to hit`) and other technical fields if useful.
Keep all the facts v1 already shows (the info table) — just put it first and in this order.

### 2.2 Section 2 — "How to get it"

Plain circumstance descriptions, not per-state verdicts. Structure it as:

**A. Forms** — how each form of *this base* is obtained (see §3.1–§3.4 for the mechanics):
- **Basic (white)**
- **Socketed** (white weapons / armor that get sockets; see §3.3)
- **Magic** (affixed; sources and affix qlvl windows; keep the eligible-affix list, filtered per source window)
- **Rare** (see §3.4 — Coliseum only in normal play)
- **Unique** (list the uniques of this base from `UniqueItems.cpp` with their qualityLevel, see §3.2)

**B. Sources — circumstances** — one block per source that applies to this base (skip sources whose base-level rules
exclude the base, e.g. Griswold basic for non-basic-valid or itemLevel > 16; say "never" briefly if useful):
- **Monster drop**: what monster mlvl is needed, **where such monsters can be found**, the base-stat gate at clvl
  20 / 40 / 60 / 80 (and 100 if you like), minimum dlvl for the requirement cap.
- **Boss drop**: same (boss formula for the gate, boss +4 quality, named boss level overrides).
- **Chests** (ordinary / quest-level): dlvl / itemLevel threshold, stat gate at 20/40/60/80.
- **Griswold** basic stock: **minimum clvl** to see it + vendor gate at 20/40/60/80.
- **Griswold** premium stock: **clvl range** where the base can appear in the stock (see §3.5) + vendor gate table.
- **Wirt**: **minimum clvl** to see it (see §3.6) + vendor gate table + affix window at clvl 20/40/60/80.

**Base stat gate table** (the user asked explicitly). For each gate show the required **Base** stat at each level
(only for stats with `ReqMax > 0`; show "—" or omit otherwise). Formula: `need = max(0, ReqMax − bonus(clvl))`.

| gate | bonus(clvl) | where |
|---|---|---|
| Regular monster drop & ordinary chests | `floor(clvl/2) + 25` | `Item.cpp:9108-9111, 9954-9957` |
| Boss drop & quest-level chests | `floor(9·clvl/15) + 10` | `Item.cpp:9543-9546` |
| All shops (vendor gate) | `floor(clvl/2) + 15` (min(clvl,765)) | `thehell2.cpp:492-504` |

Rows clvl **20, 40, 60, 80** (add 100 if you want). Example for an item with `ReqDexMax 72`: monster needs BaseDEX 72 − (10+25)
= 37 at clvl 20; 72 − (20+25) = 27 at 40; 17 at 60; 7 at 80; boss needs 72 − (12+10) = 50 at 20; etc.
(Only Base stats count; gear/perk DEX does not.)

**"What mlvl monster / where to find those mlvl monsters"** — compute from the monster table (`items.json` →
`monsters[]`, 424 rows, `valid & 1` = TH4):
- Pool rule: monster spawns at `dlvl` (1..24) iff `dlvl ≥ floor(15·dmin/30)+1 && dlvl ≤ floor(15·dmax/30)+1`.
- Monster-level availability: `monster.MonsterLevel ≥ baseItem.itemLevel`, where the **runtime** MonsterLevel =
  base mlvl on Horror, base + 15 on Purgatory, base + 15·Difficulty on Doom+ (`Monster.cpp:620, 737, 791`).
  The drop qlvl (quality / affix rolls) is the **base mlvl** (`MonsterDropLevel`, plus boss overrides: Butcher 12+D,
  Skeleton King 20+D, Hephasto 57, Lich King 56, Mordessa 55, Wielder 56).
- So: on Horror the base needs a pool monster with base mlvl ≥ itemLevel; on higher difficulties `base mlvl ≥ itemLevel
  − 15·D` (also Doom..Destruction formula `MonsterLevel/8 + D·8 + 45 ≥ itemLevel`; Purgatory itemLevel ≤ 63).
  Precompute a dlvl → pool (min mlvl, max mlvl, qualifying monster names) table for dlvl 1..24 (TH4) — show e.g.
  "needs mlvl ≥ 40 → on Horror appears from dlvl 11 (pool max 40+); qualifying monsters: … (name, mlvl)" or a compact
  list of dlvl ranges with their max mlvl. Also show the **minimum dlvl for the requirement cap**
  `20 + 5·dlvl + 110·D ≥ maxReq` (Horror: `dlvl ≥ ceil((maxReq − 20)/5)`).
- Note also the class-only pool filters (class masks, exiles, Rogue/Trapper/Guardian/etc.) — they exist in `drops.ts`
  (`monsterBossClassBlocks`, `chestClassBlocks`) and can be summarised in the class section ("Class availability").

**Unique form details** — for each unique of this base (`uniqLine` match):
- name, qualityLevel, (set index / gold value if useful).
- Needed drop qlvl: the item's `itemQuality` must be ≥ `uniq.qualityLevel`, where itemQuality is the **plain drop qlvl**
  (the monster's base mlvl, boss +4). Corrected during round 2: a unique rolled during the magic re-roll at
  `floor(mlvl/3) + 20·D + 3` is discarded and the seed is retried (`thehell2.cpp:947-951`), so the magic-qlvl route does
  **not** yield uniques — use the plain qlvl only. Among all uniques of that base with
  `qualityLevel ≤ itemQuality`, only the **highest** qualityLevel tier can drop (`SelectRandomUnique`,
  `Item.cpp:10153-10188`) — mention that.
- Chance: unique roll only after the magic-quality roll succeeds: normal monster `ChanceUniqueMob = 1`‰ vs `RNG(1000)`
  (plus magic find /4), boss `ChanceUniqueBoss = 8` ×10 = 80/1000 = 8% (`Item.cpp:10346-10347, 10424-10433`).
- Where: monster mlvl needed (as above) → dlvls where such monsters spawn.

---

## 3. Mechanics you must research/verify for the new content

### 3.1 Basic (white) form
- `SetupAllItems` (`Item.cpp:10349-10453`): plain white when the magic-quality roll does not trigger and the base is not
  staff / `IsUncommon` / good item. Bosses (and all boss/quest-chest drops) are always magic-quality-or-better
  (`IsGoodMagicItem`); Wirt / Griswold premium are always magic; Griswold basic stock is always white.
- White can come from: monster drops, ordinary chests, boss? (boss path is always good = magic+ — verify), quest chests
  (good → magic+), Griswold basic stock (whites, `itemLevel ≤ ShopQlvl`), `DropItemFromSlain`, quest items.
- Unique roll: only if the magic-quality roll succeeded, so a white item was never a failed unique.

### 3.2 Unique form — parse `UniqueItems.cpp` (new data)
- `UniqueItems.cpp` (`UniqueItemsData[]`, 1.31 MB, latin1): **4926 rows** (uniqId 0..4925, 1072 distinct `uniqLine` values,
  `QualityLevel` 1..63, 22094 effect rows) — corrected during round 2: the quick regex below found only 4777 because 149 rows
  have an inline `/* … */` comment between the name literal and the following comma (e.g. `"Griswold's Fencer" /* horror */`).
  Row header format:
  `{ uniqId, "Name", baseId, uniqLine, uniqueSetIndex, QualityLevel, effectCount, GoldValue, uniqueGraphics,` then the
  `Effect[]` rows (each `AE_*, type, minLow, minHigh, maxLow, maxHigh, chanceLow, chanceHigh`) until the closing `},`.
  The quick regex that found 4777 rows:
  `/^\{\s*(-?\d+)\s*,\s*"((?:[^"]|"")*)"\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*,/`
  Verify it (effect rows start with `AE_`, not `{`), check for rows split across lines and quoted names (escape `""`?).
- Add `uniques[]` to `src/data/items.json` (minimal: `id, n (name), baseId, line (uniqLine), set, q (qualityLevel), g
  (gold)`, optionally `fx` effects if you want to show them; keep the JSON compact — 4777 rows). Assert the row count in
  `build-items.mjs`.
- Match to bases via `item.ul` (the base's `uniqLine` field in items.json; note many bases share a uniqLine! e.g. line
  186 is the Short Knife family — the unique's own `baseId` is what it binds to; verify how `GetUniqueItem` uses baseId
  vs the UI showing uniques: `SelectRandomUnique` matches by **uniqLine**, and `GetUniqueItem` applies the unique's
  effects to the item — check whether `baseId` must equal the base (probably yes for display; light-touch decision,
  note it). For the item detail page, show the uniques whose `uniqLine` matches the base's `uniqLine` (and optionally
  mark those whose `baseId == item.id`).

### 3.3 Socketed form — sockets (`TryToAddSocketsToItem`, `CanGrind`)
- `TryToAddSocketsToItem(item, qlvl, difficulty)` — `Crafting.cpp:1827-1857`; called from `SetupAllItems` at
  `Item.cpp:10444-10446` **only if `CanGrind()`** (evaluated for the current player at generation time).
- Only `item.MagicLevel == ML_0_USUAL` (plain white) and `item.TypeID` is `ITEM_1_WEAPON` or `ITEM_2_ARMOR` — check
  what `ItemType` values weapons/armor/shields/helms/gloves/boots have in `items.json` (`ty`) to state which bases
  qualify (comment says "only white items can be socketed: weapons and armour. rings are not craftable").
- Chance: `int randomFactor = RNG(100); chance% = (40 - qlvl/10) / (2 + difficulty/2)` (C++ integer division; note
  `difficulty/2` is integer → D=0,1 → divisor 2; D=2,3 → 3; D=4,5 → 4; D=6,7 → 5; D=8 → 6). `qlvl` is the parameter
  given to `SetupAllItems` — monster drops: plain drop qlvl (base mlvl); chests: `2·IL`; the magic re-roll doesn't apply
  to whites. `randomFactor < chance`.
- Sockets count: `sockets = by(difficulty, 1,1,2,2,3,3,3,3,3)`; `mfier = by(difficulty, 2,3,3,4,3,3,3,3,3)`; loop
  up to `mfier` times: `if (RNG(1000) < 320 + difficulty*10) ++sockets; else break;` → name becomes `"Socketed %s"`.
- Where sockets can also come from (verify in the source): Griswold's "Crafting / Socketing" menu when `CanGrind()`
  (`PlayerTrade.cpp:572`, `Crafting.cpp`); transmute recipes (`Transmute.cpp:65` `TR_ADD_2_SOCKET` "5 aquamarines = 3
  sockets", lines 156-174 more); `Quenching.cpp`. Summarise briefly in plain words; don't model crafting UIs.
- `CanGrind()` (`Crafting.cpp:466-497`): false in Ironman / Speedrun / Nightmare / Coliseum / Classic / Outbreak game
  modes; false with game changers Night Kin (`GC_9`) or Asceticism (`GC_26`); false with traits Barbarian or Leper;
  otherwise true. (There is an `#if CHEATS` shortcut — release build uses the full checks; confirm CHEATS is 0.)
- Check whether shop stock can be socketed: `GenerateNewMagicItemForSale`/`WirtItemGeneration`/basic items don't call
  `SetupAllItems` — so no (verify and state).

### 3.4 Rare form
- `InitRare(itemIndex, minQuality, maxQuality, uniqueChance, isGoodMagicItem)` — `AffixesRare.cpp:3055-3091`: two
  `Item_AddAffixesRare` rounds with window `[itemQuality/2, itemQuality]`; `MagicLevel = ML_2_UNIQUE`,
  `dropType |= D_RARE`, price = maxQuality·750, name from `RareName(...)`.
- In `SetupAllItems` (`Item.cpp:10429-10430`) a rare is created only if
  `(uniqueItemIndex == -1 && DropRares && GameMode == GM_COLISEUM && magicLevel != ML_1_MAGIC) || rare`.
  `DropRares` is a config bool default `true` (`Config.cpp:200`). So **in normal play rares only drop in Coliseum
  mode** (after the unique roll fails); the `rare` flag is for regenerating an existing rare (`Item.cpp:10736-10737`
  RecreateItem path). Verify whether any other source creates rares (transmute/crafting/enchanting — `Enchanting.cpp:202`
  calls `SetupAllItems` with rare=0). State clearly in the page: "Rare: only in Coliseum mode; otherwise not obtainable".

### 3.5 Griswold premium — clvl range where the base can appear
- Stock model (`griswoldStock` in `drops.ts`): 15 slots; at each clvl the slot qlvls = clamp(param + offset[i], 1,
  `10 + 6·clvl/10`), param climbs to clvl (offset array `{-1,-1,-1,0,0,0,0,1,1,1,1,2,2,3,3}`).
- A base appears iff some slot `q` satisfies `floor(q/4) ≤ itemLevel ≤ q` (`Item.cpp:11698` `GetRandomBaseItemIndexForGriswoldMagicalItem(qlvl/4, qlvl)`),
  base valid (`IsValidBaseForGriswoldMagicalItems`: not IC_0_OTHER / IC_11_GOLD / IC_14_EAR), vendor gate
  `BaseSTAT + floor(clvl/2) + 15 ≥ ReqMax`.
- Compute for the item: the **clvl range** over 1..150 where at least one slot's band includes the base (simulate the
  stock per clvl; watch integer division). Because of the `q/4` lower band, low-itemLevel bases can leave the stock as
  clvl rises — report e.g. "Griswold premium: clvl 1–8" or "clvl 12–100+". Also show what affix window/itemQuality the
  base would get at a given clvl: `[floor(q/2), q + extras]`, extras = Trader + Shrewd Buyer + griswoldLevel (≤ 80).
- Mode bonuses (IM/Survival/Nightmare 7, Clean Hands/Coliseum 10) change the cap slightly — mention in a footnote only.
- The generation retry loop rejects price > 800 000 / rolled requirements > 1.2×max(stat) — footnote only.

### 3.6 Wirt — minimum clvl
- `q = min(clvl, 15 + 7·clvl/10)` (default bonus 7; IM/Survival/Nightmare 8; Clean Hands/Coliseum 10).
- Base can be offered iff `itemLevel ≤ q` (+ `IsValidBaseForGriswoldMagicalItems` + vendor gate). Affix window
  `[floor(2q/3), q + Trader + Shrewd Buyer]`; stock is one item, re-rolled as clvl rises; 50 gold peek; price ×1.5.
- Minimum clvl: for itemLevel ≤ 50 → clvl = itemLevel (q = clvl while clvl ≤ 50); for itemLevel > 50 →
  `clvl ≥ ceil(10·(itemLevel − 15)/7)` (verify with the exact integer formula `15 + floor(7·clvl/10) ≥ itemLevel`).
  Check whether a base with itemLevel > the cap at clvl 150 exists — if unreachable within 1..150 say "not in Wirt's
  range".
- Class note: Wirt's pool is all eligible bases with itemLevel ≤ q, uniform (junk dilutes) — note only.

### 3.7 Shops — vendor gate table
- `BaseSTAT ≥ ReqMax − floor(clvl/2) − 15` (with the `min(…, 765)` clamp in source) at clvl 20/40/60/80 for
  Griswold basic, Griswold premium and Wirt (same gate). Griswold basic: `ShopQlvl = clamp(clvl + 2, 6, 16)` (SP
  normal; MP/IM/Survival/Speedrun/Nightmare: `clamp(clvl/2 + 2, 6, 16)`; Coliseum `clvl·2 + 5`) → white stock only,
  no affixes, only bases valid for basic stock, `itemLevel ≤ 16`; min clvl = `max(1, itemLevel − 2)` for itemLevel 7..16
  (itemLevel ≤ 6 → any clvl; itemLevel > 16 → never).

---

## 4. Implementation notes

- `src/lib/drops.ts` is the single home for formulas/predicates; add the new "circumstance" computations there (pure,
  testable — e.g. `poolByDlvl`, `minDlvlForCap`, `gateNeed(reqMax, clvl, kind)`, `griswoldClvlRange(item, consts)`,
  `wirtMinClvl(item)`, `uniqueGate(...)`), and keep `scripts/check-drops.mjs` passing (update it for the removed
  state-based exports/usages and add assertions for the new helpers, e.g. gate table numbers, source counts,
  Griswold/Wirt clvl thresholds, uniques count 4777).
- `scripts/build-items.mjs`: add the `UniqueItems.cpp` parser + `uniques[]` in `src/data/items.json`, assert 4777 rows;
  regenerate with `pnpm items -- --src ../the-hell-4-src/src --version 0.774`; watch the JSON size (currently ~950 KB;
  uniques add ~200–300 KB compact — the build is a single inlined HTML, currently 1.70 MB, fine but keep minimal keys).
- `src/types.ts`: add `UniqueRow` (+ item type adjustments for the new filter model).
- `src/components/ItemDetailPage.tsx`: rewrite layout into Section 1 (item facts, in the order of §2.1) and Section 2
  (forms + sources circumstances, with the clvl tables). Reuse the existing formatting helpers in `items.ts` /
  `format.ts` and styles; add CSS as needed. Keep the eligible-affix list under the magic/affix explanation.
- `src/components/ItemsPage.tsx`: drop the state panel, add the class filter and combined type filter (§1).
  `ItemStatePanel.tsx` — delete if nothing uses it; also remove unused state helpers/params from `items.ts`.
- `src/components/DropRulesPage.tsx`: keep; add a short "forms" note if it helps (socketing/rares) — optional.
- Update `DEVELOPMENT.md` (Items/Drop Rules sections + schema line for `uniques[]` and any new params).
- `pnpm build` must pass. Do not commit.
- Keep the tone in the app English, player-facing, plain words (the user reads this as a player).

## 5. Acceptance checklist

- [ ] Items page: no character-state panel, no state URL params; class is a regular filter (`cls`, all/g0..g5/0..30).
- [ ] Type filter is one grouped select (Weapons…, Armor…, Jewelry…, Other) instead of code + slot; with a class
      filter set, the options only list types with something available to that class, and the rows respect the class.
- [ ] Detail page: Section 1 = basic facts first (damage/AC/DFE, durability, required stats ranges, effects), then
      Section 2 = how to get it: forms basic/socketed/magic/rare/unique + per-source circumstances with mlvl, where
      those mlvl monsters spawn (dlvl), minimum clvl for Griswold/Wirt, and Base-stat tables at clvl 20/40/60/80 for
      monster, boss and shop gates.
- [ ] Unique variants of the base are listed with their qualityLevel and requirements (from `UniqueItems.cpp`).
- [ ] Socketing rules surfaced (chance formula, sockets count, CanGrind conditions, other socket sources).
- [ ] Rare form explained (Coliseum only).
- [ ] `pnpm build` passes; `pnpm check-items` passes; `pnpm items` regenerates deterministically.
- [ ] Working tree left uncommitted.
