# The Hell 4 Reference

A browser reference for **[Diablo: The Hell 4](https://www.patreon.com/thmod/about)**, the Diablo 1 mod. Compare classes, plan perks and synergies, read traits, shrines, and game changers, check spell damage, and see which base items can drop.

**[Open the reference](https://xenofex.github.io/diablo_the_hell_4_reference/)**

The mod's official pages:

- **[TH team on Patreon](https://www.patreon.com/thmod/about)** — the homepage of The Hell mods
- **[ModDB](https://www.moddb.com/mods/diablo-the-hell-4)** — The Hell 4's page, with the download

The numbers come from the public game source, version **0.774**. The live game is on the 0.87x line, so a value here can differ from the current patch. The page footer names the source files.

The source is read from **[roboserg/the-hell-4-src](https://github.com/roboserg/the-hell-4-src)**, an **unofficial** GitHub repository. It is not affiliated with the TH team, the mod's authors. Its `upstream` branch republishes each source release as the team released it, and that is the branch this reference is built from.

| | |
|---|---|
| Classes | 31 (6 base classes and their subclasses) |
| Perks | 203 |
| Synergies | 84 |
| Traits | 112 |
| Spells | 61 |
| Game changers | 29 |
| Shrines | 35 |
| Base items | 2,895 |

## What you can look up

### Classes

The six base classes open as tabs: Warrior, Archer, Mage, Monk, Rogue, and Savage. Subclasses of the selected base sit side by side. Each column has the description, starting stats and caps, block and damage reduction, weapon damage, life and mana, Fury, the innate spell, and starting gear.

Hover a trait, perk, or game changer name for a short summary. Click it to open that entry.

### Perks and synergies

The home page is the full list, with one column per rank and one column per class. Set **Class** and **Your clvl** to mark the latest rank that level unlocks, dim the ranks above it, and strike through ranks that class cannot take. **Only available** hides entries with nothing open at that level and class.

Open a row for the full rank table: the level each rank needs, which classes can take it, prerequisites (other perks, spell levels, base stats), and the effect at that rank. The page also lists the entries that require this one.

**Category** filters Defensive, Offensive, Utility, or Synergies. **Sort** is panel order, name, or the first level a rank opens. Search matches the name, the effect, and the id. Press `/` to jump to the search box.

### Traits

Each trait's benefit, its penalty, and which classes can take it.

### Spells

Book text, damage type, mana, the Magic needed to learn the spell, which classes can learn it, cooldowns, and the damage or heal formula.

**Ref. damage** is the average hit at levels 1, 20, 40, 60, 80, 100, and 150 for a pure-Magic Mage, Elementalist, or Warlock. **Ref. caster** picks the class. **Default** uses, for each spell, whichever of those three can learn it and hits hardest at level 150. The estimate includes that class's damage perks at the highest rank it can take, and it stops before monster resistance. Gear, traits, Fury, and game changers are left out. Hover a number to see the Magic, spell level, and damage range behind it.

### Shrines

Each shrine’s effect and the message it shows when activated.

### Game changers

The effect, the tag from the character-creation screen (for example "Adds challenge"), when the game offers it, and which perks it unlocks or blocks.

### Items

Every base item: damage or armor, requirements, price, item level, allowed classes, and where it can come from. The source markers are monsters, bosses, chests, quest chests, Griswold's basic and premium stock, and Wirt. A bright marker means that source can produce the base. A dim marker means it never does.

Open an item for the base-stat gates at levels 20 through 100, chest and monster details by difficulty, Griswold and Wirt, and the unique versions of that base.

**[Drop rules](https://xenofex.github.io/diablo_the_hell_4_reference/#/items/drop-rules)** explains how a kill decides nothing, gold, or an item, which monsters count as bosses, how Magic Find changes quality, and why a base can fail to drop. The exact formulas and tables are collapsed. The Items page links to it as well.

## Sharing a view

Filters are stored in the address. Set a class, a level, or a search, then copy the link. The same view opens for whoever follows it. Press `Esc` to go back.

**Full width** in the top bar uses the whole window. Turn it off for a centred column. This browser remembers the choice.

**Chatbot** in the top bar copies a one-line instruction you can paste into a chatbot. The same panel can copy or download [`SKILL.md`](SKILL.md) if you want to add this catalogue as a skill.

## How the highlight works

On the perk table, the highlighted rank is the latest one **Your clvl** unlocks for the selected class. The highlight checks character level and, when a single class is selected, that class. Prerequisites, base-stat minimums, and trait rules are written on the detail page. They do not change the highlight.

A character has `clvl − 1` perk points and `clvl / 5` synergy points. One point buys one rank. Each rank's number is the full effect at that rank. There is no respec. Stat requirements use base stats, without item bonuses.

## Run a copy

[Node.js](https://nodejs.org/) and [pnpm](https://pnpm.io/) are required.

```bash
pnpm install
pnpm dev
```

The dev server is at http://localhost:5173.

`pnpm build` writes two copies:

- `dist/index.html` — one file. Open it from a folder, including as a `file://` link.
- `dist/web/` — the site GitHub Pages publishes. Each section loads when you open it.

Build steps, the data pipeline, and the Pages workflow are in [DEVELOPMENT.md](DEVELOPMENT.md).
