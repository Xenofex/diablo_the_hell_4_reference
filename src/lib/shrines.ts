/**
 * Shrine catalogue transcribed from The Hell 4 v0.774:
 * names and dungeon-level ranges from dataseg.cpp, effects from
 * ApplyShrineEffect() in Object.cpp, on-screen lines from OnScreenMessages[].
 *
 * Blessings (activeBuffFlag) last until InitMissiles() on the next level load.
 * Difficulty-scaled blessings use by(Difficulty, …) for Horror through Inferno.
 */

export type Shrine = {
  id: string;
  name: string;
  effect: string[];
  text: string[];
};

export const SHRINES: Shrine[] = [
  {
    id: 'mysterious',
    name: 'Mysterious',
    effect: [
      'Subtracts 1 from each base stat, then grants unspent stat points equal to the points still needed to reach the stat cap, up to 4 (5 for Templar). Does nothing if any base stat is already 0.',
    ],
    text: ['One can learn only by making mistakes'],
  },
  {
    id: 'hidden',
    name: 'Hidden',
    effect: [
      'Each equipped item that can lose durability gains 1 current durability and 1 maximum durability (maximum is capped at the item’s normal max + 200). Then one random such item loses 2 maximum and current durability, not below 1.',
    ],
    text: ['New strength is forged through destruction'],
  },
  {
    id: 'gloomy',
    name: 'Gloomy',
    effect: [
      'Armor Bless until the next level load: +3 / 9 / 15 / 21 / 27 / 33 / 39 / 45 / 51 armor class by difficulty, plus dungeon level / 4.',
    ],
    text: ['Those who defend seldom attack'],
  },
  {
    id: 'weird',
    name: 'Weird',
    effect: [
      'Damage Bless until the next level load: +5 / 15 / 25 / 35 / 45 / 55 / 65 / 75 / 85 damage by difficulty, plus dungeon level / 3.',
    ],
    text: ['The sword of justice is swift and sharp'],
  },
  {
    id: 'moonlit',
    name: 'Moonlit',
    effect: [
      'Accuracy Bless until the next level load: +8 / 32 / 56 / 80 / 104 / 128 / 152 / 176 / 200 to-hit by difficulty, plus dungeon level.',
    ],
    text: ['Powers and Treasures await you in Darkness'],
  },
  {
    id: 'stone',
    name: 'Stone',
    effect: [
      'Restores current charges to maximum on every item you carry, including weapon swap, inventory, and belt.',
    ],
    text: ['The powers of mana refocused renews'],
  },
  {
    id: 'religious',
    name: 'Religious',
    effect: [
      'Fully repairs every item you carry, including weapon swap, inventory, and belt.',
    ],
    text: ['Time cannot diminish the power of steel'],
  },
  {
    id: 'enchanted',
    name: 'Enchanted',
    effect: [
      'Experience Bless until the next level load: +10% experience, plus 12 / 15 / 18 / 21 / 24 / 27 / 30 / 33 / 36 by difficulty, plus dungeon level / 5.',
    ],
    text: ['Magic is not always what it seems to be'],
  },
  {
    id: 'thaumaturgic',
    name: 'Thaumaturgic',
    effect: [
      'Reopens every opened chest on the level. Single player only.',
    ],
    text: ['What once was opened now is closed'],
  },
  {
    id: 'fascinating',
    name: 'Fascinating',
    effect: [
      'Greed Bless until the next level load: +55 / 60 / 65 / 70 / 75 / 80 / 85 / 90 / 95 gold find by difficulty, plus dungeon level / 4.',
    ],
    text: ['Wealth is obtained through diligent hands'],
  },
  {
    id: 'cryptic',
    name: 'Cryptic',
    effect: [
      'Casts Lightning Nova at the player (spell level = 2 × dungeon type) and fully restores mana.',
    ],
    text: ['Arcane power brings destruction'],
  },
  {
    id: 'magical',
    name: 'Magical',
    effect: [
      'Casts Mana Shield on the player. Duration is 48 × character level frames (2.4 × clvl seconds).',
    ],
    text: ['While the spirit is vigilant the body thrives'],
  },
  {
    id: 'eldritch',
    name: 'Eldritch',
    effect: [
      'Converts Healing and Mana potions in inventory and on the belt into Rejuvenation, and Full Healing / Full Mana into Full Rejuvenation. Night Kin skip this. Terminator skips inventory conversions and belt Full Healing / Full Mana.',
    ],
    text: ['Bright and Dark become as the sky'],
  },
  {
    id: 'eerie',
    name: 'Eerie',
    effect: [
      '+1 Magic. Nightmare: 50% chance of +1 to +3, otherwise −1. Speedrun: +2. Iron: +1 or +2.',
    ],
    text: ['Wisdom comes at the cost of self'],
  },
  {
    id: 'divine',
    name: 'Divine',
    effect: [
      'Drops two potions: Full Rejuvenation if dungeon level is 5 or higher and the character is not Night Kin; otherwise Full Mana and Full Healing. Fully restores life and mana unless Terminator.',
    ],
    text: ['Drink and be refreshed'],
  },
  {
    id: 'holy',
    name: 'Holy',
    effect: [
      'Casts Etherealize: immune to magic damage for 20 seconds, plus 1 second per Ethereality rank.',
    ],
    text: ['Magic damage hurts you not'],
  },
  {
    id: 'sacred',
    name: 'Sacred',
    effect: [
      'Magic Find Bless until the next level load: +20 / 22 / 25 / 27 / 30 / 32 / 35 / 37 / 40 magic find by difficulty, plus dungeon level / 13.',
    ],
    text: ['Energy comes at the cost of wisdom'],
  },
  {
    id: 'spiritual',
    name: 'Spiritual',
    effect: [
      'Fills every empty inventory cell with gold: dungeon level + 24 × difficulty, then that amount plus a random 0…amount, then gold find. Nightmare and Speedrun drop two random Strength / Magic / Dexterity / Vitality elixirs instead.',
    ],
    text: ['Riches abound when least expected', 'Drink and gain more power'],
  },
  {
    id: 'spooky',
    name: 'Spooky',
    effect: [
      'Fully restores life and mana of every other living player. Multiplayer only.',
    ],
    text: ['Where avarice fails, patience gains reward', 'Blessed by a benevolent companion!'],
  },
  {
    id: 'abandoned',
    name: 'Abandoned',
    effect: [
      '+1 Dexterity. Nightmare: 50% chance of +1 to +3, otherwise −1. Speedrun: +2. Iron: +1 or +2.',
    ],
    text: ['The hands of men may be guided by fate'],
  },
  {
    id: 'creepy',
    name: 'Creepy',
    effect: [
      '+1 Strength. Nightmare: 50% chance of +1 to +3, otherwise −1. Speedrun: +2. Iron: +1 or +2.',
    ],
    text: ['Strength is bolstered by heavenly faith'],
  },
  {
    id: 'quiet',
    name: 'Quiet',
    effect: [
      '+1 Vitality. Nightmare: 50% chance of +1 to +3, otherwise −1. Speedrun: +2. Iron: +1 or +2.',
    ],
    text: ['The essence of life flows from within'],
  },
  {
    id: 'secluded',
    name: 'Secluded',
    effect: [
      'Regeneration Bless until the next level load: +2 life regen and +2 mana regen, plus character level / 10. Classic subtracts 1 from each.',
    ],
    text: ['Your body and spirit heal faster'],
  },
  {
    id: 'ornate',
    name: 'Ornate',
    effect: [
      'Spell Bless until the next level load: +1 to all spell levels.',
    ],
    text: ['Salvation comes at the cost of wisdom'],
  },
  {
    id: 'glimmering',
    name: 'Glimmering',
    effect: [
      'Identifies every unidentified magic item you carry, including weapon swap, inventory, and belt.',
    ],
    text: ['Mysteries are revealed in the light of reason'],
  },
  {
    id: 'tainted',
    name: 'Tainted',
    effect: [
      'Single player: Light Curse until the next level load, +2 light radius. Multiplayer: the activator sees the message; every other player gets two Full Rejuvenation potions.',
    ],
    text: ['Fate always takes its course'],
  },
  {
    id: 'oily',
    name: 'Oily',
    effect: [
      'Class stats: Warrior +2 Strength, Archer +2 Dexterity, Mage +2 Magic (Mamluk Elementalist: +1 Strength and +1 Dexterity), Monk +1 Strength and +1 Dexterity, Rogue +1 Dexterity and +1 Magic, Savage +2 Vitality. Then a fire wall at the shrine.',
    ],
    text: ['That which does not kill you...'],
  },
  {
    id: 'glowing',
    name: 'Glowing',
    effect: [
      'Single player: two Oil of Repair I. Multiplayer on Horror dungeon levels 1–12: two Full Rejuvenation potions, with no message. Multiplayer otherwise: two random Strength / Magic / Dexterity / Vitality elixirs.',
    ],
    text: ['The effects of time shall be reversed', 'Drink and gain more power'],
  },
  {
    id: 'mendicants',
    name: "Mendicant's",
    effect: [
      'Crit Bless until the next level load: +5% critical hit chance.',
    ],
    text: ['Thou shall kill'],
  },
  {
    id: 'sparkling',
    name: "Sparkling",
    effect: [
      'Grants experience from dungeon level and difficulty, then a fire flash at the shrine. Horror dungeon level 1 is about 500–750 XP; Inferno dungeon level 20 is about 75–150 million.',
    ],
    text: ['Some experience is gained by touch'],
  },
  {
    id: 'town',
    name: 'Town',
    effect: [
      'Opens a town portal. Nightmare, Speedrun, and Dark Campaign drop two random elixirs instead. Iron uses the Divine potion drop and full restore. Appears on dungeon levels 2–14.',
    ],
    text: ['There is no place like home', 'Drink and gain more power', 'Drink and be refreshed'],
  },
  {
    id: 'shimmering',
    name: 'Shimmering',
    effect: ['Fully restores mana.'],
    text: ['Spiritual energy is restored'],
  },
  {
    id: 'solar',
    name: 'Solar',
    effect: [
      'Uses local clock hour: 21:00–03:59 +1 Vitality, 04:00–12:59 +1 Dexterity, 13:00–18:59 +1 Strength, 19:00–20:59 +1 Magic. Single player only.',
    ],
    text: ['You feel refreshed', 'You feel more agile', 'You feel stronger', 'You feel wiser'],
  },
  {
    id: 'murphys',
    name: "Murphy's",
    effect: [
      'Walks equipped items; each has a 10% chance to have current durability halved, then stops. If none break, removes gold equal to total gold / (character level × 10), at least 1.',
    ],
    text: ['That which can break will'],
  },
  {
    id: 'goat',
    name: 'Goat',
    effect: [
      'Applies a random shrine effect that is valid for this dungeon level and game mode. Never rolls Thaumaturgic. The cauldron uses the same roll.',
    ],
    text: ['The rolled shrine’s message'],
  },
];
