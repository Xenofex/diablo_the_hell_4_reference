# TH4 Item Database — handoff brief

This file is the handoff from the research session that reverse-engineered TH4's drop / shop / item-generation rules from the
v0.774 source. It is written so a **fresh session** can build the item database feature in this app without redoing the
research.

- TH4 source (v0.774, C++): `E:\source\the-hell-4-src-main\src` — line numbers below are anchors into that tree.
- This app: `C:\Users\xenof\Documents\deepseek-chat\th4-perks-app` (React 19 + TS + Vite + React Router HashRouter; single-file
  build; **pnpm**). Read `DEVELOPMENT.md` first for conventions (data pipeline, pages, URL-param filters, `pnpm build`).
- Research helpers copied into the repo: `scripts/research/parse_baseitems2.mjs` → `baseitems2.json`,
  `scripts/research/parse_monsters2.mjs` → `monsters.json` (2895 base-item rows, 422 monster rows — the real table has 424,
  the helper skipped `BM_260`/`BM_261`, see §8). They are a starting point,
  not the final pipeline — the real generator should live in `scripts/` like `build-data.mjs` and take `--src`.

## 0. Mission

Add an **Item Database** to the app. Three things must be true:

1. **What gear exists** — every base item (weapons, armor, shields, helms, gloves, boots, belts, jewelry, books, etc.) with its
   stats (`MinDamageLow/High …`, AC, DFE), requirements (`RequiredStrengthMin/Max`, … `RequiredLevelMin/Max`), class mask,
   itemLevel, price, and whether it can drop at all (`ChanceToDrop`).
2. **Where you can get it** — for a given character state (class, clvl, Difficulty, dlvl, base STR/MAG/DEX/VIT, game mode,
   relevant perks/upgrades) every source is evaluated and the user sees **yes/no + why**: monster drop, boss drop, ordinary
   chest/sarcophagus, quest-level chest, Griswold basic, Griswold premium, Wirt. Both directions:
   - **item → where**: on the item page, per source, for the current character state, with the exact numbers ("needs BaseDEX 38,
     you have 34 — short by 4"; "needs dlvl 17: requirement cap 90 < 101 at dlvl 14").
   - **state → what**: on the items browser, filter/highlight the bases that can currently drop/buy, and show the quality / affix
     qlvl ranges each source would give (e.g. "monsters here roll magic items at qlvl 14–19 → affixes 7–19").
3. **Drop rules explained in plain words** — a dedicated page/section (proposal: `#/drop-rules`, linked from the Items page and
   the top bar) explaining the mechanics below in plain English, with the tables (dungeon-level table, requirement cap, shop
   qlvl caps) and the worked example from §3.12. This is a first-class deliverable, not a footnote.

Keep v1 focused: base items + sources + rules. Unique items / full affix browser are phase-2 optional (see §6).

---

## 1. The app — what you are adding to

- Routes in `src/App.tsx`: `/` (perks browse), `/perk/:id`, `/synergy/:id`, `/traits`, `/game-changers`, `/spells`, `/classes`.
  Add `/items`, `/item/:id` (id = baseId or slug), `/drop-rules`.
- `src/components/TopBar.tsx` has the nav links — add **Items** (and if you add a separate rules page, either a nav link or a
  tab/link inside the Items page).
- Data pipeline: `pnpm data --src ../the-hell-4-src/src --version 0.774` runs `scripts/build-data.mjs` (110 KB) → writes
  `src/data/perks.json` (single-line JSON, generated, never hand-edited). Add a sibling generator (e.g.
  `scripts/build-items.mjs`, script `pnpm items -- --src … --version …`) → `src/data/items.json` (plus optional
  `affixes.json` / `monsters.json`). It must read the C++ source files directly (plain-text parsing — nothing compiled or
  executed), be deterministic, and fail loudly with expected row counts.
- `src/lib/data.ts` normalises `perks.json`; `src/lib/filters.ts` keeps filters in the URL query (`?cls=…&clvl=…&q=…`), which
  is how the perks page shares/shareable state works — reuse that pattern for the item page's character state.
- Styles: `src/styles.css` (~34 KB, dark theme, CSS variables). Reuse existing classes where sensible; match the look.
- **Build check:** `pnpm build` (runs `tsc --noEmit && vite build`; single-file `dist/index.html`). It must pass.
- **Do not commit** — leave the working tree dirty for the user to review.
- Existing pages must keep working; only touch `App.tsx` / `TopBar.tsx` / `styles.css` / `types.ts` additively.

---

## 2. Data sources (where the numbers live)

| Source file (in `E:\source\the-hell-4-src-main\src`) | What it holds | Parser status |
|---|---|---|
| `BaseItems.cpp` (latin1, *not* UTF-8) | `BaseItemsData[]` — 2895 rows; full base-item table | `scripts/research/parse_baseitems2.mjs` (field-index map below) |
| `BaseMonster.cpp` (latin1) | `BaseMonsters[BM_COUNT]` — **424 rows** (`BM_0..BM_423`): id, valid (TH4/classic/both), Min/MaxDungeonLevel, MonsterBaseLevel ("mlvl"), HP range, to-hit, damage, AC, XP | `scripts/research/parse_monsters2.mjs` → `monsters.json` (422 rows — misses 2, see §8) |
| `Affixes.cpp` | `Affixes[]` — **948** magic prefix/suffix rows (413 prefixes + 535 suffixes, quality 1–186; ends with `AE_NO` terminator rows) | prototype only (format in §2.3) — **write the parser** |
| `UniqueItems.cpp` | `UniqueItemsData[]` — uniques (uniqId, Name, baseId, uniqLine, uniqueSetIndex, QualityLevel ≤ 63, effectCount, GoldValue, graphics, `Effect[]`) | prototype only (§2.4) |
| `Monster.cpp` | runtime monster init (`MonsterLevel = basePtr->MonsterBaseLevel` at :620; Purgatory `+= 15` at :737; Doom+ `+= 15·Difficulty` at :791), spawn-pool filter at :414-418, hand-coded boss overrides :2458-2950, Uber Diablo on `DUN_24_CRYPT_4` at :315-319, difficulty unlock at :9288-9292 | read on demand |
| `difficulty.cpp` / `difficulty.h` | `DL_0_HORROR … DL_8_INFERNO` enum; `DifficultyText[]` names + recommended levels (`difficulty.cpp:11-24`) | transcribe names |
| `Item.cpp` | every drop/generation/affix function (§3 anchors) | read on demand |
| `thehell2.cpp` | `IsBaseValidForSaleToPlayer` (:492-504), `QlvlForMagicItem` (:924-929), `DropItemWithQlvlFilteredByMagicLevel` (:932-952), `IsOilQuality` (:479-489) | read on demand |
| `PlayerTrade.cpp` | `ShopItemsGenerationByPlayerLevel` (:121-138), `ShopQlvl` (:141-166), restock prices, Wirt buy/peek (:2510-2517, :2965-3027) | read on demand |
| `dataseg.cpp` | `GriswoldQlvlRandomizationArray` (:2797) = `{-1,-1,-1,0,0,0,0,1,1,1,1,2,2,3,3}` | constant |
| `enums.h` | `IC_*` item codes, `IA_*` affix masks, `IPCM_*` class masks, `IS_*` specializations, `MC_*` magic codes, `EL_*` locations, `ITEM_*` types, `PE_*`/`AE_*` effect ids | names for display |

### 2.1 `BaseItemsData[]` row layout (verified against the C++ header comment and `struct BaseItem`, `structs.h:328-388`)

Field indexes (0-based, top-level comma split; effects are nested `{ { AE_…, … } }`):

```
0 baseId · 1 isClassic(mode) · 2 ChanceToDrop · 3 ItemType · 4 EquippedLocation · 5 AnimationDelay ·
6 AnimationType · 7 GraphicValue · 8 ItemCode · 9 uniqLine · 10 throwing · 11 NamePtr · 12 Name2 ·
13 QualityLevel (= itemLevel) · 14 DurabilityMin · 15 DurabilityMax · 16 MinDamageLow · 17 MinDamageHigh ·
18 MaxDamageLow · 19 MaxDamageHigh · 20 MinimumArmor · 21 MaximumArmor · 22 MinDamageFromEnemy · 23 MaxDamageFromEnemy ·
24-27 melee absorb (min/max low/high) · 28-31 arrow absorb · 32-35 thorns · 36 RequiredStrengthMin · 37 RequiredStrengthMax ·
38 RequiredMagicMin · 39 RequiredMagicMax · 40 RequiredDexterityMin · 41 RequiredDexterityMax · 42 RequiredVitalityMin ·
43 RequiredVitalityMax · 44 RequiredLevelMin · 45 RequiredLevelMax · 46 RequiredClassMask · 47 ForbiddenForExiles ·
48 Specialization · 49 MagicCode · 50 FlaskCode · 51 SpellNumber · 52 UseOnceFlag · 53 IsUncommon · 54 MinPrice · 55 MaxPrice
then Effects
```

Notes:
- `mode` / `isClassic`: the pool filter is `(baseItem.mode + 1) & ((GameMode == GM_CLASSIC) + 1)`. So **0 = TH4 (non-Classic)
  only, 1 = Classic only, 2 = both**.
- `ChanceToDrop`: **0 = never drops**, 1 = normal, **2 = double weight**. Nonzero is required for any drop/shop pool.
  Quirk in the monster-drop pool (`Item.cpp:9077-9092`): a `ChanceToDrop == 2` base gets an **extra unconditional entry**
  pushed before the stat/req filters — that copy is gated only by `monster.MonsterLevel ≥ itemLevel` and the MP spell ban
  (so it bypasses the stat gate, class mask and `maxReqParam`). Griswold basic also pushes such bases twice
  (`Item.cpp:11495-11497`); the other pools push once.
- `RequiredClassMask` is a 31-bit `IPCM_*` mask (bit i = class i, same order as `perks.json` `classes[]`: 0 Warrior …
  30 Druid). `IPCM_ANY_WARRIOR` etc. are ORs (see `parse_baseitems2.mjs` for the full table). Drop/shop check:
  `(1 << player.fullClassId) & baseItem.RequiredClassMask` must be nonzero, and `ForbiddenForExiles` blocks the exile
  subclasses (`IPCM_ANY_EXILE`) (`Item.cpp:6029-6056`).
- `RequiredStrengthMax` etc. (the template's "Max" column) is what **all drop and shop gates** compare against
  (comment at `structs.h:367`: "the drop depends on the base items' requirements; Max is used for the limit for now").
  An actually rolled item gets `RequiredX = RngFromRange(Min, Max)` (`Item.cpp:8651-8654`).
- `QualityLevel` is the base item's **itemLevel** (the "qlvl" of a base). It is not a class level requirement.
- `RequiredLevelMin/Max` rolls into `item.RequiredLevel` (character level needed to equip). Affixes can raise it
  (`minReqClvl/maxReqClvl`).
- Specialization `IS_BATTLE` / `IS_MAGIC` / … gates which affixes can apply (see §3.5). `MagicCode` e.g. `MC_24_BOOKS`,
  `MC_10_ELIXIR_OF_STRENGTH`, `MC_0_NONE`.
- Effects: each row may carry up to 6 built-in `BaseEffect`s (`{ AE_* , type, minLow, minHigh, maxLow, maxHigh, chanceLow,
  chanceHigh }`), e.g. Short Knife has `AE_TO_HIT 3..5`. The research parser ignores them — parse them for display.

### 2.2 `BaseMonsters[]` (already parsed to `scripts/research/monsters.json`)

Fields: `id` (e.g. `BM_62_MAULER`), `name`, `valid` (bitmask: 1 = TH4, 2 = Classic, 3 = both), `dmin`/`dmax` (Min/MaxDungeonLevel,
0–46), `mlvl` (= `MonsterBaseLevel`), `hpMin`, `hpMax`, `tohit`, `minD`, `maxD`, `ac`, `xp`.

**Spawn pool rule** (`Monster.cpp:414-418`), using `Dungeon->level` (1–24):

```
valid & ((GameMode == GM_CLASSIC) + 1)   // TH4: bit 0
dlvl >= 15 * dmin / 30 + 1               // integer division
dlvl <= 15 * dmax / 30 + 1
```

TH4 (valid & 1) pool by dlvl — this is what "which monsters can spawn where" means for the item DB:

| dlvl | n | mlvl min / avg / max | examples (highest) |
|---|---|---|---|
| 1 | 11 | 2 / 3.4 / 5 | Fallen One 5 |
| 5 | 25 | 7 / 14.6 / 20 | Bile Demon 20 |
| 10 | 36 | 20 / 29.5 / 36 | Bone Scarab 36 |
| 13 | 32 | 31 / 39.8 / 47 | Hellwing 47 |
| 14 | 31 | 35 / 42.9 / 49 | Azure Drake 49, Pit Fiend 48 |
| 15 | 21 | 35 / 44.2 / 49 | Blood Witch 49 |
| 16 | 22 | 39 / 45.7 / 53 | Black Horn 53, Twilight Clan 52 |
| 17–20 | 28–33 | 44 / ~52 / 56 | Black Reaper 56, Gore Viper 56 |
| 21–24 | 23–33 | 44 / ~54–56 / 58 | Mauler 58, Thunder Lord 58, Eviscerator 58, Balor 58, Gloom Clan 58 |

### 2.3 `Affixes[]` row format (`Affixes.cpp`)

```
{ id, "Name", AE_EFFECT, type, minLow, minHigh, maxLow, maxHigh, chanceLow, chanceHigh, quality,
  itemMaskExpr, itemSpecialization, ExcludedCombinations, DoubleChance, NotCursed, MinGoldValue, MaxGoldValue,
  Multiplier, minReqClvl, maxReqClvl }
```

- The 7 numbers after `AE_EFFECT` are `BaseEffect { id, type, minLow, minHigh, maxLow, maxHigh, chanceLow, chanceHigh }`;
  the **8th number is `quality`** (1–186; max seen: 186 AE_STAT Goliath/Grace/Wizardry/Colossus, 178 AE_TO_HIT "Strange",
  177 AE_PERCENT_DAMAGE "Ravaging 311–325%").
- `itemMaskExpr` is an `IA_*` expression, e.g. `IA_MELEE | IA_KNIFE | IA_GLOVE | …` or `IA_ALL`. `itemSpecialization` is
  `IS_BATTLE`, `IS_MAGIC`, etc. (bit mask). `NotCursed` = 1 means allowed on "good" items (bosses, quest chests, shops).
- Effect value roll (`Item.cpp:8771-8835`): if the effect uses `Min` → `minVal = RngFromRange(minLow, minHigh)`; `Max` →
  `maxVal = RngFromRange(maxLow, maxHigh)`; `Chance` → `chance = RngFromRange(chanceLow, chanceHigh)`. The `AffixEffect::Table`
  says which fields an effect uses (e.g. `AE_TO_HIT` uses Chance → Copper is +4–6, values live in chanceLow/chanceHigh;
  `AE_PERCENT_DAMAGE` uses Min → Fierce 25–40% lives in minLow/minHigh).
- Affix's own `RequiredLevel` contribution: `LimitToMin(item.RequiredLevel, RngFromRange(minReqClvl, maxReqClvl))`.
- Affix value tables for the rules page (quality → damage%): q2 Fierce 25–40%, q5 Brutal 41–55, q10 Injuring 56–70,
  q15 Furious 71–85, q20 Vicious 86–100, q25 Severe 101–115, q30 Cruel 116–130, q35 Sadistic 131–145, q40 Merciless 146–160,
  q45 Insane 161–175, q50 Deadly 176–190, q60 Ravaging 191–205, q70 Ravaging 206–220, q85 Ravaging 221–235,
  q100 Ravaging 236–250, q115 251–265, q130 266–280, q145 281–295, q160 296–310, q177 311–325.
  To-hit (melee) prefixes: q1 Copper +4–6, q7 Tin +7–10, q12 Brass +11–20, q19 Bronze +21–30, q28 Iron +31–40,
  q37 Steel +41–50, q46 Silver +51–60, q55 Gold +61–70, q62 Platinum +71–80, q72 Palladium +81–90, q82 Palladium +91–100,
  q92 Extravagant +101–110, q102 Meteoric 111–120, q112 Meteoric 121–130, q122 Superior 131–140, q132 Superior 141–150,
  q142 Guiding 151–160, q152 Guiding 161–170, q162 Leading 171–180, q172 Weird 181–190, q178 Strange 191–200.

### 2.4 `UniqueItemsData[]` (`UniqueItems.cpp`, not yet parsed)

Rows: `{ uniqId, "Name", baseId, uniqLine, uniqueSetIndex, QualityLevel, effectCount, GoldValue, uniqueGraphics, Effect[] }`.
Max `QualityLevel` = 63. `SelectRandomUnique` matches on the base item's `uniqLine` and `qualityLevel ≤ itemQuality` and keeps
only the **highest available** qualityLevel tier. (A quick regex in the research session found 4777 lines matching the row
prefix — verify the real count when parsing; there may be continuation rows.)

---

## 3. Drop rules — verified mechanics (v0.774 source)

Everything here was read out of the source in the research session. Signatures/anchors are given so the new session can
re-check quickly.

### 3.1 Sources of an item, in one table

| Source | Where in code | Base-pool filter | Quality qlvl ("q") | Affix window | Base itemLevel availability | Stat gate (per stat) |
|---|---|---|---|---|---|---|
| **Monster drop** (normal kill) | `SpawnItem` → `GetRandomBaseForMonsterDrop` (`Item.cpp:9044`), quality via `DropItemWithQlvlFilteredByMagicLevel` (`thehell2.cpp:932`) | full table loop with filters below | `MonsterDropLevel(monster)` = **base mlvl** (`Item.cpp:10486-10508`) | white/unique at `q`; magic/rare re-rolled at `QlvlForMagicItem(q)` → `[x/2, x]` | `monster.MonsterLevel ≥ itemLevel` (+ Doom..Destruction formula; Purgatory ≤ 63) | `BaseSTAT + clvl/2 + 25 ≥ ReqMax` |
| **Boss drop** | `SpawnItem` boss branch → `GetRandomBaseForHiQualityObjectAndBossDrop(monsterIndex)` (`Item.cpp:9483`) | same loop, "good" path | `MonsterDropLevel(monster)` (boss overrides) and quality **+4** | magic/rare at `QlvlForMagicItem(q)` (+4 on quality) | `monster.MonsterLevel ≥ itemLevel` (see §3.7) | `BaseSTAT + floor(9·clvl/15) + 10 ≥ ReqMax` |
| **Quest chest / "good" object** | `CreateRndItem(row,col,1,…)` (`Item.cpp:10586`) → `SpawnSomethingQlvl(…, qlvl=IL, …)` → `SetupAllItemsSmartdrop(…, 2·IL, …)` (`Item.cpp:10822-10833`) | `GetRandomBaseForHiQualityObjectAndBossDrop(-1)` | **2·IL** | `[IL, 2·IL]` | `itemLevel ≤ 2·IL` | boss/quest gate |
| **Ordinary chest / sarcophagus / object** | `CreateRndItem(row,col,0,…)` | `GetRandomBaseForLowQualityObjectDrop` (`Item.cpp:9912`) | **2·IL** | `[IL, 2·IL]` | `itemLevel ≤ 2·IL` | `BaseSTAT + clvl/2 + 25 ≥ ReqMax` |
| **Griswold basic** (white stock) | `BasicalItemsGeneration` (`Item.cpp:11548-11580`) | `IsValidBaseForGriswoldBasicalItems` (no IC_0_OTHER/GOLD/14, rings/amulets, spell staves) + vendor gate | `ShopQlvl(player)` = `clamp(clvl + 2, 6, 16)` (SP normal; MP/IM/Survival/Speedrun/Nightmare `clamp(clvl/2 + 2, 6, 16)`; Coliseum `clvl·2 + 5`, cap 312) | **none** (plain `GetItemAttrs`) | `itemLevel ≤ ShopQlvl` | vendor gate |
| **Griswold premium** (magic stock, 15 slots) | `GenerateNewMagicItemForSale` (`Item.cpp:11652-11734`) | `IsValidBaseForGriswoldMagicalItems` (excludes only IC_0_OTHER, IC_11_GOLD, IC_14_EAR) + vendor gate | `q = clamp(GriswoldItemsLevelParam + offset[i], 1, 10 + bonus·clvl/10)`; offsets `{-1,-1,-1,0,0,0,0,1,1,1,1,2,2,3,3}`; param climbs to `clvl`; bonus **6** default, **7** IM/Survival/Nightmare, **10** Clean Hands/Coliseum | `[q/2, q + extras]`, extras = Trader (≤30) + Shrewd Buyer (≤25) + `player.griswoldLevel` (≤25; paid upgrade 10 000 × (n+1) gold, `VisualTrade.cpp:1429-1477`) | `q/4 ≤ itemLevel ≤ q` | vendor gate |
| **Wirt** (1 item) | `WirtItemGeneration` (`Item.cpp:12003-12087`) | `IsValidBaseForGriswoldMagicalItems` + vendor gate | `q = clamp(clvl, 1, 15 + bonus2·clvl/10)`; bonus2 **7** default, **8** IM/Survival/Nightmare, **10** Clean Hands/Coliseum | `[2q/3, q + extras_wirt]`, extras_wirt = Trader + Shrewd Buyer (≤55, **no** griswoldLevel) | `itemLevel ≤ q` (any; uniformly over all eligible bases) | vendor gate |
| **Adria / Pepin** | `WitchAdriaItemsGeneration`, `PepinItemsGeneration` | their own base filters | `ShopQlvl(player)` | basic | basic | vendor gate |

**Vendor gate** (`IsBaseValidForSaleToPlayer`, `thehell2.cpp:492-504`): `min(clvl/2 + 15 + BaseSTAT, 765) ≥ ReqMax` for all
four stats AND `CheckBaseItemClassReq` (class mask + `ForbiddenForExiles`). It is used to build the pool for every shop
(Griswold basic/premium, Wirt, Adria, Pepin).

**IL** = `ItemLevelByDungeonLevel()` (`Item.cpp:3132-3151`) — see §3.4.

### 3.2 The stat gate (Base stats only)

Non-Classic games only (`if (GameMode == GM_CLASSIC) goto SKIP_CHECKS;` skips it entirely):

- **Monster drops** (`Item.cpp:9108-9111`) and **ordinary chests/sarcophagi** (`Item.cpp:9954-9957`):
  `BaseSTR + floor(clvl/2) + 25 ≥ ReqStrMax`, and same for MAG, DEX, VIT.
- **Boss drops** and **quest-level (good) chests** (`Item.cpp:9543-9546`):
  `BaseSTAT + floor(9·clvl/15) + 10 ≥ ReqMax` for all four.
- **Shops**: `BaseSTAT + floor(clvl/2) + 15 ≥ ReqMax` (vendor gate above).

Only the **Base** stats (allocated points + elixirs/shrines) count — gear DEX, the Gain Dexterity perk, etc. do **not**
(Base* fields, not Cur*). `Advanced User` (perk) subtracts from equip requirements only. The check uses the base template's
**Max** columns (`RequiredXxxMax`).

**Equipping a rolled item** (`CheckItemReq`, `Item.cpp:6059-6285`): `CurSTAT + advancedUser ≥ item.RequiredSTAT` for each
stat, `CharLevel ≥ item.RequiredLevel`, class mask, spell-class mask; the item's own roll is
`RequiredSTAT = RngFromRange(Min, Max)` (`Item.cpp:8651-8664`).

### 3.3 Depth & difficulty gates on drops

Applied in varying combinations to monster drops, boss drops, and chests (not to shops); skipped in Outbreak (`GM_OUTBREAK`)
and partly in Dark Campaign (`GM_DARK_CAMPAIGN` jumps past some checks). Per source: monster drops have all of them; boss
drops have 1, 2, 3 and 4; **quest chests** (`monsterIndex == -1`) have 1, 2 and 4 but not 3 (their Doom/Purgatory checks live
in the `monsterIndex != -1` branch); **ordinary chests** (`GetRandomBaseForLowQualityObjectDrop`) have only 1 and 2 — no
elixir rule, no Doom formula and no Purgatory ≤ 63 cap. See §8.

1. **Requirement cap** — `maxReqParam = 20 + 110·Difficulty + 5·dlvl` (`Item.cpp:9124-9131`, `:9558-9565`, `:9935-9941`):
   every `ReqMAX` of the base must be ≤ `maxReqParam`. Per Difficulty (dlvl 1 → 24):

   | Difficulty | name (non-Classic) | rec. level | cap dlvl 1 | cap dlvl 24 |
   |---|---|---|---|---|
   | 0 | Horror | starting | 25 | 140 |
   | 1 | Purgatory | 20+ | 135 | 250 |
   | 2 | Doom | 35+ | 245 | 360 |
   | 3 | Crucible | 43+ | 355 | 470 |
   | 4 | Torment | 51+ | 465 | 580 |
   | 5 | Agony | 59+ | 575 | 690 |
   | 6 | Terror | 67+ | 685 | 800 |
   | 7 | Destruction | 75+ | 795 | 910 |
   | 8 | Inferno | 83+ | 905 | 1020 |

2. **Cut from below** (Difficulty ≥ 1 only) — for equippable item codes (armor, helm, shield, axe, bow, mace, staff, claw,
   knife, mallet, pistol, trap, flask, belt, boots, glove, sword):
   - monster drops & ordinary chests: skip if `itemLevel < 6·Difficulty + dlvl/4` (IM/NM: `8·Difficulty + dlvl/3`)
     (`Item.cpp:9145-9155`, `:9944-9953`);
   - bosses & quest chests: skip if `itemLevel < 8·Difficulty + dlvl/3` (IM/NM: `10·Difficulty + 5·dlvl/12`)
     (`Item.cpp:9568-9577`).
3. **Doom..Destruction availability** (`Difficulty ≥ 2 && < 8`): skip if `monster.MonsterLevel/8 + Difficulty·8 + 45 <
   itemLevel` (`Item.cpp:9099-9101`, `:9522-9526`).
4. **Purgatory**: bases with `itemLevel > 63` are skipped (`Item.cpp:9102-9104`, `:9519-9521`).
5. **Monster-level availability**: `monster.MonsterLevel ≥ itemLevel` (see §3.7).
6. **Horror / Prohibition GC**: elixir bases (`MC_10…MC_13`, `MC_44`) never drop (`Item.cpp:9134-9143`); on other
   difficulties Spectral Elixir is 1-in-9 (`:9159-9163`).
7. Trait/class filters (Mamluk, TwoTowers/Axepertise, Pistoleer, Guardian 1H swords/maces, Rogue w/o Axepertise, Trapper/
   Druid/Paladin bows, Dark Campaign extras) — `Item.cpp:9165-9430`, `:9580-9908`. The DB should at least cover class mask
   + exiles; trait-specific filters can be an "advanced/notes" line.

**Monster drop chance roll** (`GetRandomBaseForMonsterDrop`, `Item.cpp:9055-9065`): first `if (specialDrop & 0x4000 ||
RNG(100) > 40) return 0` (no drop — 40% drop chance, 28% in Outbreak); then `if (RNG(100) > 25) return gold`
(75% of drops become gold, amount by difficulty); only the remaining ~25% pick a base item from the filtered pool
**uniformly** (`goodItems[RNG(goodItemsCount)]`, doubles are pushed twice when `ChanceToDrop == 2`).

### 3.4 Quality / qlvl per source — where "qlvl" comes from

**`ItemLevelByDungeonLevel()`** (`Item.cpp:3132-3151`) — used for chests/objects (quality = **2·IL**) and quest items:

| Difficulty | formula | dlvl 1..24 → IL |
|---|---|---|
| 0 Horror | `dlvl` for dlvl 1–16; `dlvl/2 + 8` for dlvl ≥ 17 | 1…16, then 16…20 |
| 1 Purgatory | `dlvl/4 + 19` | 19…25 |
| 2 Doom | `dlvl/4 + 25` | 25…31 |
| 3 Crucible | `5·dlvl/12 + 10·D + 2` | 32…42 |
| 4 Torment | “ | 42…52 |
| 5 Agony | “ | 52…62 |
| 6 Terror | “ | 62…72 |
| 7 Destruction | “ | 72…82 |
| 8 Inferno | “ | 82…92 |

Chest quality = `2·IL`: at dlvl 24 → Horror 40, Purgatory 50, Doom 62, Crucible 84, Torment 104, Agony 124, Terror 144,
Destruction 164, Inferno 184. (Horror dlvl 14: IL 14 → quality 28, window `[14, 28]`, bases `itemLevel ≤ 28`.)
The doubling happens in `SpawnSomethingQlvl` (`Item.cpp:10826`): `SetupAllItemsSmartdrop(itemIndex, baseItemIndex, seed,
2 * qlvl, 1, isGoodMagicItem, …)`.

**Monster drop qlvl** — `MonsterDropLevel(monsterIndex)` (`Item.cpp:10486-10508`):

```
monsterLevel = monster.BasePtr->MonsterBaseLevel     // the base-monster table value (monsters.json mlvl)
if newBossId > 0:
  Butcher       → 12 + Difficulty
  Skeleton King → 20 + Difficulty   (SP only, not in DUN_99_ANCIENT_CRYPTS)
  Hephasto      → 57
  Lich King     → 56
  Mordessa      → 55
  Wielder of Shadowfang → 56
```

It does **not** use the runtime `monster.MonsterLevel` (which is base + 15 on Purgatory / base + 15·Difficulty on Doom+,
`Monster.cpp:620, 737, 791`) — that boosted value is only used for the availability check `monster.MonsterLevel ≥
baseItem.itemLevel` (and the Doom..Destruction formula).

**dlvl's influence on monster drops**: none directly — only via (a) the spawn pool (`dmin/dmax`, §2.2), (b) the
`maxReqParam` cap (`+5·dlvl`), (c) the cut-from-below limiter (`+dlvl/4` / `+dlvl/3`). The qlvl of a monster drop is the
monster's base mlvl (dlvl 14 pool: 35–49; dlvl 24: 44–58; boss overrides above).

**Magic/rare qlvl** — `QlvlForMagicItem(qlvl) = qlvl/3 + 20·Difficulty + 3` (`thehell2.cpp:924-929`), applied through the
loop in `DropItemWithQlvlFilteredByMagicLevel` (`thehell2.cpp:932-952`):

```
qMagic = qlvl/3 + 20*Difficulty + 3
loop:
  SetupAllItemsSmartdrop(..., qlvl, ...)        // white or unique decided at plain qlvl
  if result is not MAGIC and not RARE: return   // white / unique kept
  SetupAllItemsSmartdrop(..., qMagic, ...)      // magic / rare / unique re-rolled at magic qlvl
  if result is MAGIC, USUAL or RARE: return
  seed = new seed; repeat                        // came out unique at qMagic → reroll
```

So: **white and unique** use plain `qlvl` (bosses `+4`), **magic and rare** use `qMagic` → affix window
`[qMagic/2, qMagic]`. Examples (D=0, Horror): mlvl 49 → magic qlvl 19 → affixes 9–19; mlvl 58 → 22 → 11–22.
On Purgatory: `mlvl/3 + 23`; Doom: `+ 43`; Crucible: `+ 63`; … Inferno: `mlvl/3 + 163` (mlvl 58 → 182 → window 91–182).

**Shops**: qlvl by clvl only (§3.9). **No difficulty term, no dlvl**.

### 3.5 Roll quality & affixes (the `SetupAllItems` logic)

`SetupAllItems` (`Item.cpp:10349-10453`), called via `SetupAllItemsSmartdrop` (`:10456-10483`):

1. `GetItemAttrs(itemIndex, baseItemIndex, qlvl/2)` — rolls the item's `RequiredSTAT = RngFromRange(min,max)` etc.
2. `item.quality = qlvl`.
3. **Is it magic or better?** (`:10397-10413`) — `itemQuality` starts at -1. It is set to `qlvl` if any of:
   - `RNG(1000) ≤ 50 (+ magic find)` (`ChanceMagicBase = 5 → 5%`; `Item.cpp:10346`), or `RNG(100) ≤ qlvl`;
     (`Item.cpp:10402`: `RNG(1000) <= magicChance || RNG(100) <= qlvl`)
   - the base is a staff (`MC_23_STAFF`), `baseItem.IsUncommon`, or `IsGoodMagicItem` (bosses, quest chests).
   - **Boss**: `if (chanceInPercent == ChanceUniqueBoss[genVersion]) itemQuality = qlvl + 4;` (always, `:10411-10413`).
4. If `itemQuality != -1`:
   - **Unique roll** (`:10424-10433`): `uniqueChance = chanceInPercent` (`ChanceUniqueMob = 1`, boss = `ChanceUniqueBoss` =
     8 for `CurItemGenVersion = 7`, `:10347`; boss ×10; magic find adds `uniqueChance · MF / 100 / MagicFindUniqueDiv` with
     div 4). If `uniqueChance ≥ RNG(1000)` → `SelectRandomUnique(itemIndex, itemQuality, …)`:
     among uniques of this base's `uniqLine` with `qualityLevel ≤ itemQuality`, keep only the **max** qualityLevel tier,
     pick uniformly; if none → falls through to magic.
   - **Rare**: only when `DropRares && GameMode == GM_COLISEUM` (or explicit `rare` flag) — not in normal play.
   - **Magic affixes** (`:10436`): `ApplyAffixesToItem(itemIndex, baseItemIndex, itemQuality >> 1, itemQuality,
     IsGoodMagicItem, 2)` → `Item_AddAffixes(item, minQuality, maxQuality, occuranceMask, specializationMask,
     isGoodMagicItem)`.
5. Otherwise it stays **plain white**.

`Item_AddAffixes` (`Item.cpp:8862-8966`) in words:
- Prefix chance: `disablePrefix = RNG(4)` → prefix allowed only when it returns 0 (**25%**). Suffix: `enablePostfix =
  RNG(3)` → allowed when nonzero (**2/3**). If both are disabled (1/4 × 1/3 = 1/12) it enables one of the two at random. So
  every magic item has at least one affix.
- Candidate list: affixes whose `quality ∈ [minQuality, maxQuality]`, `(occuranceMask & affix.item)` where
  `occuranceMask = ItemAffix(item)` (IA_SWORD_1H / IA_SWORD_2H / IA_MACE_1H… / IA_SHIELD / IA_LIGHT_ARMOR / IA_HELM /
  IA_RING …; `IA_ALL` for unlisted codes; `Item.cpp:8969-8996`), and `(baseItem.Specialization & affix.itemSpecialization)`.
  For good items (`isGoodMagicItem`) only `NotCursed` affixes.
- Pick uniformly (`RNG(size)`); `DoubleChance` affixes are pushed twice. Name = prefix + base name / base name + " of " +
  suffix. Prefix applied into effect slot 0, suffix into slot 1.
- Values roll per `AffixEffect::Table` (Min/Max/Chance) as in §2.3; `RequiredLevel` may be raised; `AE_NO_STR_REQ` zeroes
  STR requirement; `AE_REQUIRED_CLVL` sets a fixed level; a few effects are special-cased in `Item_ApplyAffixIdentified`
  (`Item.cpp:8801-8818`).

Sanity numbers from the affix table: **quality range 1..186**. Example: q70 damage prefix max = Ravaging 206–220%;
q85 = Ravaging 221–235%; q100 = 236–250%. Melee to-hit: q62 Platinum +71–80; q72 Palladium +81–90; q178 Strange 191–200.

### 3.6 Monster drops in detail (`GetRandomBaseForMonsterDrop`, `Item.cpp:9044-9480`)

Filter checks, in source order (non-Classic shown; Classic jumps to `SKIP_CHECKS` at `:9432`):

1. `baseItem.mode + 1 & mode` (TH4 vs Classic pool), `ChanceToDrop` nonzero.
2. `IsOilQuality(baseItem)` (oils only if `OilQuality[code] ≤ 24·Difficulty + dlvl`).
3. `monster.MonsterLevel ≥ baseItem.itemLevel` (Horror = base mlvl; Purgatory = base+15; Doom+ = base+15·D).
4. Doom..Destruction `MonsterLevel/8 + D·8 + 45 ≥ itemLevel`; Purgatory `itemLevel ≤ 63`.
5. Stat gate `BaseSTAT + clvl/2 + 25 ≥ ReqMax` (all four).
6. `CheckBaseItemClassReq` (class mask + exiles).
7. `maxReqParam = 20 + 110·D + 5·dlvl` cap (all four ReqMax ≤ cap).
8. Horror/Prohibition: no elixirs; other difficulties: Spectral Elixir 1/9.
9. Cut from below `itemLevel ≥ 6·D + dlvl/4` (IM/NM `8·D + dlvl/3`).
10. Trait/class special filters (see §3.3.7).
11. Uniform pick from the surviving list. A `ChanceToDrop == 2` base was already pushed once unconditionally at the top of
    the loop (gated only by `monster.MonsterLevel ≥ itemLevel` and the MP summon-spell ban — `Item.cpp:9077-9092`) and
    once more through the full filter list → double weight.

### 3.7 Boss drops

- Trigger in `SpawnItem`: `newBossId != 0` **or** `(monster.BasePtr->ItemDropSpecials & 0x8000 && MP)` → boss branch;
  in SP a monster with `ItemDropSpecials & 0x8000` returns the fixed unique `-1 - (specials & 0xFFF)` (guaranteed unique
  drop) from both paths (`Item.cpp:10519`, `:9052-9054`, `:9491-9493`).
- Base pool: `GetRandomBaseForHiQualityObjectAndBossDrop(monsterIndex)` (`Item.cpp:9483-9910`): same general checks but
  - stat gate = **boss formula** `BaseSTAT + floor(9·clvl/15) + 10 ≥ ReqMax`;
  - availability: for Horror/Purgatory/Inferno uses `monster.MonsterLevel ≥ itemLevel`; Purgatory also `≤ 63`;
    Doom..Destruction uses `MonsterLevel/8 + D·8 + 45 ≥ itemLevel` (comment at `:9527-9528`: Horror 2–66, Purgatory
    17–81, Inferno 121–186 — Uber Diablo's 179–312 bases are meant to drop there);
  - cut from below `8·D + dlvl/3` (IM/NM `10·D + 5·dlvl/12`);
  - excludes `IC_0_OTHER`, `IC_11_GOLD`, `IC_14_EAR`.
- Quality: `DropItemWithQlvlFilteredByMagicLevel(…, MonsterDropLevel(monster), chance = ChanceUniqueBoss[...], isGoodMagicItem=1, …)`
  → every successful roll is magic-quality-or-better; boss `itemQuality = qlvl + 4`; magic/rare at `QlvlForMagicItem(q)+4`,
  unique roll ×10 chance (§3.5).
- Boss `MonsterLevel` overrides are hand-coded in `Monster.cpp:2458-2950` (e.g. some bosses get `MonsterLevel = 90`,
  `59`, `60 + 30·Difficulty`, …) — these affect only the availability checks, **not** `MonsterDropLevel` (which reads the
  base monster's `MonsterBaseLevel`; the exceptions are listed in §3.4).

### 3.8 Chests & objects

- `CreateRndItem(row, col, isGoodMagicItem, …)` (`Item.cpp:10586-10592`): `qlvl = ItemLevelByDungeonLevel()`, base from
  `GetRandomBaseForHiQualityObjectAndBossDrop(-1)` if good else `GetRandomBaseForLowQualityObjectDrop()`, then
  `SpawnSomethingQlvl(…, qlvl, …)` → quality **2·IL**.
- Normal (low-quality) path `GetRandomBaseForLowQualityObjectDrop` (`Item.cpp:9912-10095`): 75% gold first (`RNG(100) > 25
  → gold`); base filter: `ChanceToDrop`, `IsOilQuality`, `itemLevel ≤ 2·IL`, `maxReqParam` cap, cut-from-below
  (`6·D + dlvl/4`), stat gate monster formula, class mask, traps/bows class extras; uniform pick.
- Good (quest-level) path: base filter `itemLevel ≤ 2·IL`, boss stat gate, `maxReqParam` cap, cut-from-below `8·D + dlvl/3`,
  class mask; uniform pick.
- Affix window `[IL, 2·IL]` of `2·IL` (Item_AddAffixes gets `itemQuality >> 1` and `itemQuality`).
- `DropItemFromSlain` (object-death drops): quality `2·IL`, base via `GetRandomBaseForHiQualityObjectAndBossDrop(-1)`
  (`Item.cpp:10595-10610`).
- `CreateRndUseful` / `SetupAllUseful`: healing/mana potions and town-portal relics only (`Item.cpp:10613-10660`); no affixes.
- Pre-placed floor items in a newly generated level (`AddInitItems`, `Item.cpp:3191-3216`): 3–5 potions, quality = IL.
- Quest/shrine items (`SpawnSomething`, `:10837-10877`) use IL directly (no doubling, no affixes).

### 3.9 Shops (clvl only — no dlvl, no Difficulty)

`ShopItemsGenerationByPlayerLevel()` (`PlayerTrade.cpp:121-138`) is called on town entry (`Main.cpp:5670-5672`) and only
reads the player. RNG seed = `DungeonRandSeed[Dungeon] * GetTickCountTh()` — the dungeon id is only a seed, not a level.

- **`ShopQlvl(player)`** (`PlayerTrade.cpp:141-166`): `clvl + 2` SP normal (`clvl/2 + 2` if MP / Ironman / Survival /
  Speedrun / Nightmare; `clvl·2 + 5` Coliseum), clamped `[6, 16]` (Coliseum cap 312). Used for Griswold's basic stock,
  Adria, Pepin.
- **Griswold basic** (`BasicalItemsGeneration`, `Item.cpp:11548-11580`): 10–24 white items (`RNG(15)+10`), `itemLevel ≤
  ShopQlvl`, `IsValidBaseForGriswoldBasicalItems` (excludes IC_0_OTHER/GOLD/14, rings, amulets, spell staves), **no
  affixes**, price ≤ 200 000. Regenerated on every town entry; paid restock `clvl·2` (5 in IM/NM/SR).
- **Griswold premium** (`GenerateNewMagicItemForSale`, `Item.cpp:11616-11734`): 15 slots (`PT_MagicItemsCount`); slot qlvl
  = `GriswoldItemsLevelParam + offset[i]` clamped to `[1, 10 + bonus·clvl/10]` (bonus 6 default, 7 IM/Survival/Nightmare,
  10 Clean Hands/Coliseum); `GriswoldItemsLevelParam` starts at 1 and climbs to `clvl` (3 new items per step). Base:
  `GetRandomBaseItemIndexForGriswoldMagicalItem(q/4, q)` → `itemLevel ∈ [q/4, q]` + vendor gate; affixes
  `[q/2, q + extras]`, extras = Trader + Shrewd Buyer + `griswoldLevel`; retry loop (150 tries) rejects price > 800 000 or
  rolled requirements > `1.2 × max(class max, CurStat)` per stat. Identified = true. Persists; bought slots refill;
  rotates when clvl rises; paid restock `clvl·6` (IM/NM/SR: `clvl² + 9`) regenerates.
- **Wirt** (`WirtItemGeneration`, `Item.cpp:12003-12087`, called with `qlvl = player.CharLevel`): one item; `q = clamp(clvl,
  1, 15 + bonus2·clvl/10)` (bonus2 7 default, 8 IM/Survival/Nightmare, 10 Clean Hands/Coliseum); base: any
  `itemLevel ≤ q` (`GetRandomBaseItemIndexForWirtItem`, `:11983-12000`: `IsValidBaseForGriswoldMagicalItems` + vendor gate
  + `qlvl >= itemLevel`), affixes `[2q/3, q + extras_wirt]` (extras_wirt = Trader + Shrewd Buyer ∈ [0, 55]); retry (250
  tries) rejects price > 900 000 or reqs > 1.2× max; persists until bought (`IC_M1_NONE`) or until `WirtItemHalfQlvl <
  q>>1` (re-rolls as clvl rises). Peek fee 50 gold; buy price = `BuyPrice(item) * 1.5` (`PlayerTrade.cpp:1456-1486`,
  `:2965-3027`). Wirt also sells TH4 "power-ups" (permanent gold upgrades; `Powerups.cpp`).
- **Cap table** (`q` at default bonus 6/7):

  | clvl | Griswold premium `10 + 6·clvl/10` | Wirt `15 + 7·clvl/10` (min clvl) | ShopQlvl basics |
  |---|---|---|---|
  | 24 | 24 | 24 | 16 |
  | 30 | 28 | 30 | 16 |
  | 40 | 34 | 40 | 16 |
  | 50 | 40 | 50 | 16 |
  | 60 | 46 | 57 | 16 |
  | 80 | 58 | 71 | 16 |
  | 100 | 70 | 85 | 16 |

  (Wirt = clvl until clvl 50, then lags; Griswold premium reaches its cap from ~clvl 26.)
  Mode variants at clvl 100: IM/Survival/Nightmare → 80 / 95; Clean Hands / Coliseum → 110 / 115.
- **No `maxReqParam`**, no `itemLevel`-vs-monster checks, no cut-from-below for shops — only the vendor stat gate, the
  class mask, the `[q/4, q]` / `≤ q` itemLevel bands, the price caps and the 1.2× requirement roll filter.
- Typical clvl-100 ceilings: Griswold premium qlvl 70 → bases 17–70, affix window `[35, 70 + extras]` (max extras 80 →
  150); Wirt qlvl 85 → bases ≤ 85, window `[56, 85 + extras_wirt]` (max 140). Monster/chest drops carry no such caps on
  Difficulty terms: at Inferno chests reach quality 184 etc. Shop is strongest on Horror/low difficulties.

### 3.10 Equipping vs. looting — two different checks

- **Can it drop/buy (gate)**: the base template's `ReqMAX` vs `BaseSTAT + clvl-based bonus` (§3.2, §3.9), `maxReqParam`,
  `itemLevel` availability, class mask, traits.
- **Can I equip the rolled item**: `CurSTAT + advancedUser ≥ rolled RequiredSTAT` (rolled per item `RngFromRange(Min,
  Max)`), `CharLevel ≥ RequiredLevel` (base `RequiredLevel` + affix bumps), class mask, spell class mask, GC-specific rules
  (Barbarian etc., `Item.cpp:6080-6285`).

The item DB should show both: the template's Min–Max requirements, and for the "can I get it" evaluation only the gate
(Base stats).

### 3.11 Difficulty list (non-Classic names; `difficulty.cpp:11-24`)

| D | name | rec. level | unlock |
|---|---|---|---|
| 0 | Horror | starting | — |
| 1 | Purgatory | 20+ | beat Horror (kill Uber Diablo on `DUN_24_CRYPT_4` in SP: `Monster.cpp:9288-9292`, `difficulty.cpp:167-203`) |
| 2 | Doom | 35+ | beat Purgatory |
| 3 | Crucible | 43+ | beat Doom |
| 4 | Torment | 51+ | beat Crucible |
| 5 | Agony | 59+ | beat Torment |
| 6 | Terror | 67+ | beat Agony |
| 7 | Destruction | 75+ | beat Terror |
| 8 | Inferno | 83+ | beat Destruction |

(Classic mode names: Normal/Nightmare/Hell for D 0–2 only.)

### 3.12 Worked example — verified numbers for tests

The user's test scenario: **clvl 24, Horror (D=0), dlvl 14, BaseSTR 130 (5 from elixirs), BaseDEX 34, BaseVIT 20, BaseMAG 5**.

- Stat gates: monster/ordinary chest = `Base + 12 + 25` = **Base + 37**; boss/quest chest = `Base + floor(9·24/15) + 10` =
  `Base + 14 + 10` = **Base + 24**; shop = `Base + 12 + 15` = **Base + 27**.
- `maxReqParam` at Horror dlvl 14 = `20 + 0 + 70` = **90** → bases with any ReqMax > 90 cannot drop here at all
  (e.g. Broad Sword S101 needs dlvl 17: `20 + 5·dlvl ≥ 101 → dlvl ≥ 16.2 → 17`; Siege Hammer 105 → 17; Serrated Sword 116 →
  20; Battle Sword 131 → 23; Hauberk 160 etc. are impossible on Horror, max cap 140 at dlvl 24).
- Monster pool at dlvl 14: 31 types, base mlvl **35–49** (avg 42.9) → white/unique qlvl 35–49; magic/rare
  `mlvl/3 + 3` = **14–19** → affix window `[7, 19]`…`[9, 19]`.
- Chests at dlvl 14: IL 14 → quality **28** → affix window **[14, 28]**, bases `itemLevel ≤ 28`.
- Shops at clvl 24: Griswold basic qlvl 16 (whites, itemLevel ≤ 16); Griswold premium qlvl **24** (bases itemLevel 6–24,
  affixes `[12, 24 + extras]`); Wirt qlvl **24** (bases itemLevel ≤ 24, affixes `[16, 24 + extras_wirt]`).
- Equip gate at clvl 24, BaseDEX 34: a rolled item needing 34 DEX is equippable only with `CurDEX + Advanced User ≥ 34`.
- With BaseDEX 34 the monster-drop gate reaches `34 + 37 = 71` dex-max bases; with `BaseDEX 35` → 72.

---

## 4. Proposed data model (`src/data/items.json` — generated, do not hand-edit)

Keep it compact (the app is bundled into one HTML file). Suggested shape:

```jsonc
{
  "version": "0.774",
  "difficulties": [ { "d": 0, "id": "DL_0_HORROR", "name": "Horror", "rec": "starting" }, … ],
  "items": [ {
    "id": 1, "baseId": 1, "name": "Short Knife", "name2": "Knife",
    "mode": 0, "chance": 1,              // 0 never drops, 1 normal, 2 double weight
    "itemLevel": 1,
    "type": "ITEM_1_WEAPON", "loc": "EL_1_ONE_HANDED", "code": "IC_1_SWORD",
    "dmg": { "min": [2, 4], "max": [9, 11] },        // [Low, High] roll range → RngFromRange
    "ac": [0, 0], "dfe": [0, 0],
    "dur": [13, 16],
    "req": { "str": [9, 11], "mag": [0, 0], "dex": [11, 13], "vit": [0, 0], "lvl": [0, 0] },
    "mask": 15, "maskText": "IPCM_ANY_WARRIOR", "exile": false,
    "spec": "IS_BATTLE", "magic": "MC_0_NONE", "spell": "PS_0_NONE",
    "uncommon": false, "price": [75, 85],
    "effects": [ { "id": "AE_TO_HIT", "type": 0, "minLow": 0, "minHigh": 0, "maxLow": 0, "maxHigh": 0, "chanceLow": 3, "chanceHigh": 5 } ]
  }, … ],
  "monsters": [ { "id": "BM_62_MAULER", "name": "Mauler", "valid": 1, "dmin": 0, "dmax": 0, "mlvl": 58, … }, … ],
  "affixes": [ { "id": 19, "name": "Fierce", "effect": "AE_PERCENT_DAMAGE", "quality": 2, "prefix": true,
                 "minLow": 25, "minHigh": 40, "maxLow": 0, "maxHigh": 0, "chanceLow": 0, "chanceHigh": 0,
                 "itemMaskText": "IA_RANGE | IA_STAFF | …", "spec": "IS_BATTLE", "cursed": false, … } ]
}
```

- `effects` can be omitted in v1 if you prefer; then do not claim base-item effects.
- Affixes list is needed for the detail page's "which affixes are possible" (quality window + mask/spec filter). If time is
  short, v1 can show only the quality window numbers without listing each affix.
- Keep the parse logic in `scripts/build-items.mjs` mirroring the style of `build-data.mjs` (source refs in comments,
  row-count sanity checks like 2895 base rows / 948 affixes / 424 monsters, loud failure on unknown enum/mask).
  Masks (`IPCM_*`, `IA_*`) need a small evaluator like the one in `scripts/research/parse_baseitems2.mjs`.
- Enum-name → display-name maps (`IC_1_SWORD` → "Sword", `EL_1_ONE_HANDED` → "One-handed", `ITEM_1_WEAPON` → "Weapon",
  `IS_BATTLE` → "Battle", `MC_*`, `AE_*`) should live in the build script or a `lib` file.

---

## 5. Proposed UI

### 5.1 Character state panel (shared, URL-params like the perks page)
Inputs: **class** (reuse the 31-class list from `perks.json` classes; default e.g. Warrior), **clvl**, **Difficulty**
(0–8, names from §3.11), **dlvl** (1–24), **Base STR / MAG / DEX / VIT**, **game mode** (SP / MP; Ironman / Survival /
Nightmare / Clean Hands / Coliseum flags as needed for shop bonuses), optional **Trader** / **Shrewd Buyer** perk ranks,
**griswoldLevel** upgrade (0–25), **magic find** (optional).
Persist in the URL hash query (`?cls=&clvl=&dif=&dlvl=&str=&mag=&dex=&vit=`…) so states are shareable; defaults sane.

### 5.2 Items browser (`#/items`)
- Table of bases (filter: search, code/type, equipped location, itemLevel range, req-max range, "droppable only",
  "available to my class", "can drop/buy at my state").
- Columns: name, type, itemLevel, damage / AC / DFE ranges, required stats Min–Max, class mask (pills), price, and a
  **Sources** column computed for the current state. Compute the 7 source verdicts (§3.1) per item; show a compact
  summary (e.g. `Monster ✓ · Chest ✓ · Wirt ✓` or `—`) and highlight blocked-by-filter rows dimmed.
- Click → detail.

### 5.3 Item detail (`#/item/:id`)
- Base stats & requirements table (Min–Max ranges), class mask, specialization, magic code, price, itemLevel, effects.
- **Where to get it** — for the current state, each source card with verdict + the numbers:
  - Monster drop (dlvl present): pool mlvl range if the monster-level check passes for at least some pool monsters (note:
    the check is per-monster, so "drops from pool monsters with mlvl ≥ itemLevel"; the pool table gives min/max mlvl and the
    count of qualifying types). Show blockers with the exact arithmetic: class mask; stat gate (needs `ReqMax − 37` base);
    `maxReqParam` (needs dlvl); `itemLevel > mlvl`; cut-from-below; elixir/Horror; Doom.. formula; Purgatory > 63 cap.
  - Boss drop (boss formula gate; boss availability rule; note boss list is only partially in the data — mark as
    "bosses apply the boss gate" if you don't model specific bosses).
  - Ordinary chest / good chest (2·IL ≥ itemLevel; stat gate; cap).
  - Griswold basic (itemLevel ≤ 16; excluded types; vendor gate).
  - Griswold premium (q at clvl; [q/4, q] band; extras; vendor gate; price/1.2× roll notes).
  - Wirt (q at clvl; itemLevel ≤ q; affix floor 2q/3; extras_wirt; vendor gate).
  - Vendor gate explained as one line: `BaseSTAT + floor(clvl/2) + 15 ≥ ReqMax`.
- **What quality you'd see** at the current state per source: e.g. "Chest at dlvl 14 → item quality 28, affixes 14–28";
  "Monster magic qlvl 14–19 → affixes 7–19"; "Griswold premium qlvl 24 → affixes 12–24(+extras)"; "Wirt qlvl 24 →
  affixes 16–24(+extras)".

### 5.4 Drop rules page (`#/drop-rules`)
Plain-language explainer, structured roughly like §3 but friendly:
1. The three ways to get gear (kill monsters, open chests, buy in town) + how each decides the item's level.
2. The two things a monster/chest checks before it may drop an item: **your base stats** (`Base + floor(clvl/2) + 25` or
   the boss/quest-chest `Base + floor(9·clvl/15) + 10`) and the **requirement cap** (`20 + 110·Difficulty + 5·dlvl`).
   Explain that base stats only — gear DEX doesn't count.
3. Item level and why dlvl matters: monster pools (table), chests' `ItemLevelByDungeonLevel` table, `2·IL` quality.
4. What "quality level" means: white/unique at the drop's qlvl, magic/rare at `mlvl/3 + 20·Difficulty + 3` → affix window
   `[q/2, q]`, with the damage%/to-hit quality table excerpt; boss `+4`; unique `≤ itemQuality`, top tier only.
5. Shopping: Griswold basics (qlvl ≤ 16), Griswold premium (10 + 0.6·clvl, window `[q/2, q+extras]`, bases `[q/4, q]`),
   Wirt (`15 + 0.7·clvl`, bases `≤ q`, window `[2q/3, q+extras]`), the vendor stat gate `Base + clvl/2 + 15`, the fact
   that shops ignore dlvl/Difficulty, and the clvl-100 cap table.
6. Equipping vs. looting: rolled requirements `RngFromRange(Min, Max)`, `CurSTAT + Advanced User ≥ Required`, clvl req.
7. A "why can't I get X?" troubleshooting list (stat gate, dlvl cap, monster level, class mask, item never drops,
   shop qlvl cap, itemLevel band).
8. Worked example from §3.12 (clvl 24 / Horror / dlvl 14 / BaseSTR 130 / BaseDEX 34).

Use the app's existing visual language (cards, pills, tables, `formula.tsx` MathML is available if you want nice formulas).

---

## 6. Known gaps / not yet extracted (verify before claiming)

- `BaseItems.cpp` embedded effects are not parsed by the research script (only `effectCount`).
- `Affixes.cpp` has no JSON yet (write the parser). Note: some `itemMaskExpr` values contain `|`; the row may have a quoted
  name with spaces; the 8th numeric after `AE_` is `quality`; a few rows are commented out.
- `UniqueItems.cpp` has no JSON yet; the quick regex counted ~4777 matching lines — confirm the true unique count and the
  exact 1-vs-many rows per unique before using; `QualityLevel ≤ 63`.
- Boss `MonsterLevel` and boss base-item availability overrides in `Monster.cpp:2458-2950` are only partially mapped; the
  DB can treat "boss" generically with the boss stat gate + `MonsterDropLevel` overrides listed in §3.4, and flag
  "boss-specific availability not modeled" in v1.
- `ItemDropSpecials` flags: `0x8000` = fixed unique drop in SP (`-1 - (specials & 0xFFF)`), `0x4000` = no random drop.
  Other bits not explored.
- `DropRares` / rare items: only Coliseum observed in `SetupAllItems` (`:10429`); normal play has no rare drops.
- Trait/game-changer-specific pool filters in `Item.cpp:9165-9430` & `:9580-9908` (Mamluk, TwoTowers/Axepertise, Pistoleer,
  Guardian/Rogue/Druid/Paladin, Dark Campaign …) — model class mask + exiles for v1; the rest can be noted.
- Dungeon names per dlvl (`Dungeons[]` in `BaseQuests.cpp`) — optional for display ("dlvl 14 = ...").
- `ChanceMagicBase = 5`, `ChanceUniqueMob = 1`, `ChanceUniqueBoss[genVersion]` with `CurItemGenVersion = 7` → 8
  (`Item.cpp:10346-10347`). If `CurItemGenVersion` changes in another version, the boss chance changes with it.
- Shop item price / haggle math (`BuyPrice`, `SellPrice`, `Discount`, `PlayerTrade.cpp:169-196`) — optional.

## 7. Files & paths

- Brief: `C:\Users\xenof\Documents\deepseek-chat\th4-perks-app\docs\item-db-brief.md` (this file).
- Research helpers in repo: `scripts/research/parse_baseitems2.mjs`, `scripts/research/parse_monsters2.mjs`,
  `scripts/research/baseitems2.json` (2895 rows), `scripts/research/monsters.json` (422 rows — use the real generator for 424).
- TH4 source: `E:\source\the-hell-4-src-main\src` (BaseItems.cpp / BaseMonster.cpp / Affixes.cpp / UniqueItems.cpp are
  latin1 — read as `latin1`, do not treat as UTF-8; never Edit/Write them).
- App: `src/App.tsx` (routes), `src/components/TopBar.tsx` (nav), `src/types.ts`, `src/lib/data.ts`,
  `src/lib/filters.ts`, `src/lib/format.ts`, `src/lib/formula.tsx`, `src/styles.css`, `scripts/build-data.mjs`.

---

## 8. Implementation-pass corrections (added after the feature was built)

The fresh session that implemented the item database re-checked the brief against the source and found these small
corrections. The feature implements the corrected behaviour; the sections above were patched where it matters — where they
were not, trust this list:

1. **`Affixes[]` has 948 rows** (413 prefixes + 535 suffixes), not 939. The 939 count came from a regex that only accepted
   all-caps effect ids; it missed the **10 `AE_RESIST_All` rows** (Andratite … Labradorite, `Affixes.cpp:253-262`), and the
   count also has to drop the `AE_NO` terminator row(s). Quality range 1–186 confirmed.
2. **`BaseMonsters` has 424 rows** (`BM_0..BM_423`), not 422. `scripts/research/parse_monsters2.mjs` silently skipped
   `BM_260_ARMAGEDDON_WALKER` and `BM_261_SKELETAL_KNIGHT` (their to-hit numbers contain inline `/* */` comments); rows
   also use `1'000`-style separators. 30 `BM_H_*` Dark Campaign rows and `BM_NPC_420_GRISWOLD` are `valid = 0`, so the
   spawn-pool numbers are unchanged (TH4-valid 216; dlvl 14 = 31 types mlvl 35–49; dlvl 24 = 23 types mlvl 44–58).
3. **No base item in v0.774 has `ChanceToDrop == 2`** (0 = 478 rows, 1 = 2417; one item has `mode = 2`). The double-weight
   / early-push logic is real in the source (`oilQuality && chanceToDrop == 2`, `Item.cpp:9077`) and is implemented, but
   it never triggers in this version.
4. **Wirt's q is `min(clvl, 15 + bonus2·clvl/10)`** — the cap only binds after clvl 50. At clvl 100 the Clean Hands /
   Coliseum cap is 115, which does not bind → q = 100 (default cap 85 does bind). The cap table in §3.9 is the cap
   formula; the effective q is the min. Griswold's premium stock was simulated slot by slot (`griswoldStock`): at clvl 24
   the 15 slots run 22–24 (cap 24), and the stock union reaches itemLevel 5 (`floor(22/4)`), so the top-slot band 6–24 and
   the union differ slightly — the app shows both.
5. **SP relict ban**: the comment says "Forbidden in mp" but the code tests `MaxCountOfPlayersInGame == 1` — i.e. **SP**
   excludes Bone Spirit (real resurrect) / Heal Other relicts (`Item.cpp:9081-9084`). Implemented per code.
6. **Ordinary chests have no elixir rule, no Doom..Destruction formula and no Purgatory ≤ 63 cap** — those live only in the
   monster path (elixir + Doom + Purgatory) and the boss path (Doom + Purgatory; `monsterIndex == -1` quest chests skip
   even those). So an Elixir of Strength can come from an ordinary Horror chest, while boss/quest-chest pools exclude it as
   `IC_0_OTHER`. Implemented per source.
7. **Boss runtime level** used by the generic boss availability check: `base runtime + 4 + floor(3·D/4)`
   (`Monster.cpp:2458`), before the hand-coded per-boss overrides (not modelled).
