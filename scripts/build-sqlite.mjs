#!/usr/bin/env node
/**
 * build-sqlite.mjs — flatten the generated catalogues into a read-only SQLite file
 * that an agent can query locally.
 *
 *   node scripts/build-sqlite.mjs [--out dist/web/th4.sqlite]
 *
 * Sources: src/data/perks.json, src/data/items.json, src/lib/shrines.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(__dirname, '..');

function arg(name, fallback) {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const OUT = path.resolve(arg('--out', path.join(root, 'dist', 'web', 'th4.sqlite')));

const perks = JSON.parse(fs.readFileSync(path.join(root, 'src', 'data', 'perks.json'), 'utf8'));
const items = JSON.parse(fs.readFileSync(path.join(root, 'src', 'data', 'items.json'), 'utf8'));
const { SHRINES } = await import(pathToFileURL(path.join(root, 'src', 'lib', 'shrines.ts')).href);

function templateText(desc) {
  return desc.replace(/::/g, ' ').replace(/%i/g, 'X').replace(/%%/g, '%').replace(/\s+/g, ' ').trim();
}

function effectText(desc, values) {
  let i = 0;
  const t = desc.replace(/%i/g, () => (i < values.length ? String(values[i++]) : '?'));
  return t.replace(/%%/g, '%').replace(/::/g, ' ').replace(/\s+/g, ' ').trim();
}

function json(value) {
  return value == null ? null : JSON.stringify(value);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });
try { fs.unlinkSync(OUT); } catch {}

const db = new DatabaseSync(OUT);
db.exec(`
  PRAGMA journal_mode = OFF;
  PRAGMA synchronous = OFF;
  PRAGMA foreign_keys = OFF;

  CREATE TABLE meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE class (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    bit INTEGER NOT NULL,
    group_id INTEGER NOT NULL,
    group_label TEXT NOT NULL,
    base_name TEXT NOT NULL
  );

  CREATE TABLE entry (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    name TEXT NOT NULL,
    cat TEXT NOT NULL,
    descr TEXT NOT NULL,
    effect_template TEXT NOT NULL,
    avail TEXT NOT NULL,
    note TEXT
  );

  CREATE TABLE rank (
    entry_id TEXT NOT NULL,
    rank INTEGER NOT NULL,
    clvl INTEGER NOT NULL,
    mask INTEGER NOT NULL,
    str_min INTEGER NOT NULL,
    dex_min INTEGER NOT NULL,
    mag_min INTEGER NOT NULL,
    vit_min INTEGER NOT NULL,
    effect TEXT NOT NULL,
    PRIMARY KEY (entry_id, rank)
  );

  CREATE TABLE rank_value (
    entry_id TEXT NOT NULL,
    rank INTEGER NOT NULL,
    idx INTEGER NOT NULL,
    value INTEGER NOT NULL,
    PRIMARY KEY (entry_id, rank, idx)
  );

  CREATE TABLE rank_perk_req (
    entry_id TEXT NOT NULL,
    rank INTEGER NOT NULL,
    req_id TEXT NOT NULL,
    req_name TEXT NOT NULL,
    req_level INTEGER NOT NULL
  );

  CREATE TABLE rank_spell_req (
    entry_id TEXT NOT NULL,
    rank INTEGER NOT NULL,
    req_id TEXT NOT NULL,
    req_level INTEGER NOT NULL
  );

  CREATE TABLE entry_trait (
    entry_id TEXT NOT NULL,
    trait_id TEXT NOT NULL
  );

  CREATE TABLE entry_gc (
    entry_id TEXT NOT NULL,
    gc_id TEXT NOT NULL,
    kind TEXT NOT NULL
  );

  CREATE TABLE trait (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    benefit TEXT NOT NULL,
    penalty TEXT NOT NULL,
    mask INTEGER
  );

  CREATE TABLE game_changer (
    id TEXT PRIMARY KEY,
    n INTEGER NOT NULL,
    name TEXT NOT NULL,
    tag TEXT NOT NULL,
    descr TEXT NOT NULL,
    avail TEXT NOT NULL
  );

  CREATE TABLE spell (
    id TEXT PRIMARY KEY,
    n INTEGER NOT NULL,
    name TEXT NOT NULL,
    element TEXT NOT NULL,
    descr TEXT NOT NULL,
    notes TEXT,
    mana INTEGER NOT NULL,
    mana_per_level INTEGER NOT NULL,
    min_mana INTEGER NOT NULL,
    req_magic INTEGER NOT NULL,
    req_clvl INTEGER NOT NULL,
    mask INTEGER NOT NULL,
    book_qlvl INTEGER NOT NULL,
    item_qlvl INTEGER NOT NULL,
    book_cost INTEGER NOT NULL,
    min_charges INTEGER NOT NULL,
    max_charges INTEGER NOT NULL,
    targeted INTEGER NOT NULL,
    town INTEGER NOT NULL,
    range_tiles INTEGER,
    cooldown TEXT,
    formula_kind TEXT,
    formula_json TEXT
  );

  CREATE TABLE class_info (
    id INTEGER PRIMARY KEY,
    enum_id TEXT NOT NULL,
    name TEXT NOT NULL,
    base_name TEXT NOT NULL,
    group_id INTEGER NOT NULL,
    descr TEXT NOT NULL,
    tagline TEXT,
    skill_id TEXT NOT NULL,
    skill_name TEXT,
    start_str INTEGER NOT NULL,
    start_mag INTEGER NOT NULL,
    start_dex INTEGER NOT NULL,
    start_vit INTEGER NOT NULL,
    max_str INTEGER NOT NULL,
    max_mag INTEGER NOT NULL,
    max_dex INTEGER NOT NULL,
    max_vit INTEGER NOT NULL,
    gear_json TEXT NOT NULL,
    damage_json TEXT NOT NULL,
    life_json TEXT NOT NULL,
    mana_json TEXT NOT NULL,
    to_hit TEXT NOT NULL,
    block_melee TEXT NOT NULL,
    block_ranged TEXT NOT NULL,
    dr TEXT NOT NULL,
    fury_json TEXT NOT NULL,
    notes_json TEXT
  );

  CREATE TABLE shrine (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    effect TEXT NOT NULL,
    message TEXT NOT NULL
  );

  CREATE TABLE difficulty (
    d INTEGER PRIMARY KEY,
    id TEXT NOT NULL,
    name TEXT NOT NULL,
    rec TEXT NOT NULL,
    classic_name TEXT,
    classic_rec TEXT
  );

  CREATE TABLE item (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    name2 TEXT,
    item_level INTEGER NOT NULL,
    type TEXT,
    loc TEXT,
    code TEXT,
    magic TEXT,
    spell TEXT,
    dmg_min_low INTEGER NOT NULL,
    dmg_min_high INTEGER NOT NULL,
    dmg_max_low INTEGER NOT NULL,
    dmg_max_high INTEGER NOT NULL,
    ac_min INTEGER NOT NULL,
    ac_max INTEGER NOT NULL,
    dur_min INTEGER,
    dur_max INTEGER,
    req_str_min INTEGER NOT NULL,
    req_str_max INTEGER NOT NULL,
    req_mag_min INTEGER NOT NULL,
    req_mag_max INTEGER NOT NULL,
    req_dex_min INTEGER NOT NULL,
    req_dex_max INTEGER NOT NULL,
    req_vit_min INTEGER NOT NULL,
    req_vit_max INTEGER NOT NULL,
    req_clvl_min INTEGER NOT NULL,
    req_clvl_max INTEGER NOT NULL,
    mask INTEGER NOT NULL,
    spec INTEGER NOT NULL,
    flags INTEGER NOT NULL,
    uniq_line INTEGER NOT NULL,
    price_min INTEGER NOT NULL,
    price_max INTEGER NOT NULL,
    chance_to_drop INTEGER NOT NULL,
    mode INTEGER NOT NULL
  );

  CREATE TABLE item_effect (
    item_id INTEGER NOT NULL,
    idx INTEGER NOT NULL,
    effect TEXT NOT NULL,
    type TEXT,
    min_low INTEGER,
    min_high INTEGER,
    max_low INTEGER,
    max_high INTEGER,
    chance_low INTEGER,
    chance_high INTEGER,
    PRIMARY KEY (item_id, idx)
  );

  CREATE TABLE monster (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    valid INTEGER NOT NULL,
    dmin INTEGER NOT NULL,
    dmax INTEGER NOT NULL,
    mlvl INTEGER NOT NULL,
    hp_min INTEGER NOT NULL,
    hp_max INTEGER NOT NULL,
    tohit INTEGER NOT NULL,
    min_d INTEGER NOT NULL,
    max_d INTEGER NOT NULL,
    ac INTEGER NOT NULL,
    xp INTEGER NOT NULL
  );

  CREATE TABLE affix (
    rowid_key INTEGER PRIMARY KEY,
    id INTEGER NOT NULL,
    name TEXT NOT NULL,
    effect TEXT NOT NULL,
    type TEXT,
    quality INTEGER NOT NULL,
    prefix INTEGER NOT NULL,
    item_mask INTEGER NOT NULL,
    spec INTEGER NOT NULL,
    min_low INTEGER NOT NULL,
    min_high INTEGER NOT NULL,
    max_low INTEGER NOT NULL,
    max_high INTEGER NOT NULL,
    chance_low INTEGER NOT NULL,
    chance_high INTEGER NOT NULL,
    double_chance INTEGER NOT NULL,
    not_cursed INTEGER NOT NULL,
    gold_min INTEGER NOT NULL,
    gold_max INTEGER NOT NULL,
    req_clvl_min INTEGER NOT NULL,
    req_clvl_max INTEGER NOT NULL,
    price_mul INTEGER NOT NULL
  );

  CREATE TABLE unique_item (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    base_id INTEGER NOT NULL,
    uniq_line INTEGER NOT NULL,
    set_index INTEGER NOT NULL,
    quality INTEGER NOT NULL,
    gold INTEGER NOT NULL
  );

  CREATE INDEX entry_name ON entry(name);
  CREATE INDEX entry_kind ON entry(kind);
  CREATE INDEX rank_clvl ON rank(clvl);
  CREATE INDEX rank_perk_req_id ON rank_perk_req(req_id);
  CREATE INDEX spell_name ON spell(name);
  CREATE INDEX item_name ON item(name);
  CREATE INDEX item_level ON item(item_level);
  CREATE INDEX item_code ON item(code);
  CREATE INDEX item_uniq_line ON item(uniq_line);
  CREATE INDEX unique_name ON unique_item(name);
  CREATE INDEX unique_line ON unique_item(uniq_line);
  CREATE INDEX affix_name ON affix(name);

  CREATE VIEW entry_class AS
  SELECT
    e.id AS entry_id,
    e.kind,
    e.name AS entry_name,
    r.rank,
    r.clvl,
    r.effect,
    c.id AS class_id,
    c.name AS class_name
  FROM entry e
  JOIN rank r ON r.entry_id = e.id
  JOIN class c ON (r.mask & c.bit) != 0;

  CREATE VIEW item_class AS
  SELECT
    i.id AS item_id,
    i.name AS item_name,
    c.id AS class_id,
    c.name AS class_name
  FROM item i
  JOIN class c ON (i.mask & c.bit) != 0
  WHERE NOT ((i.flags & 1) != 0 AND c.id BETWEEN 25 AND 29);

  CREATE VIEW unique_for_item AS
  SELECT
    i.id AS item_id,
    i.name AS item_name,
    i.uniq_line,
    u.id AS unique_id,
    u.name AS unique_name,
    u.quality,
    u.gold,
    u.base_id
  FROM item i
  JOIN unique_item u ON u.uniq_line = i.uniq_line
  WHERE i.uniq_line != 0;

  CREATE VIRTUAL TABLE entry_fts USING fts5(entry_id, name, effect_template, avail);
  CREATE VIRTUAL TABLE item_fts USING fts5(item_id, name, name2);
  CREATE VIRTUAL TABLE unique_fts USING fts5(unique_id, name);
`);

const insert = (sql) => db.prepare(sql);

insert('INSERT INTO meta(key, value) VALUES (?, ?)').run('version', perks.version);
insert('INSERT INTO meta(key, value) VALUES (?, ?)').run('items_version', items.version);
insert('INSERT INTO meta(key, value) VALUES (?, ?)').run(
  'note',
  'The Hell 4 v0.774 catalogues. Live game is v0.87x, so a value here can differ from the current patch.',
);
insert('INSERT INTO meta(key, value) VALUES (?, ?)').run(
  'class_mask',
  'A mask bit i corresponds to class.id = i. Test with (mask & (1 << class.id)) != 0, or join the entry_class / item_class views.',
);
insert('INSERT INTO meta(key, value) VALUES (?, ?)').run(
  'uniques',
  'Match uniques to a base with uniq_line, not base_id. The unique_for_item view already does that join.',
);
insert('INSERT INTO meta(key, value) VALUES (?, ?)').run(
  'perk_points',
  'A character has clvl-1 perk points and clvl/5 synergy points. One point buys one rank. Rank values are absolute, not cumulative. Stat requirements use base stats.',
);
insert('INSERT INTO meta(key, value) VALUES (?, ?)').run(
  'item_code',
  'item.type is coarse (Weapon, Armor, …). Weapon family lives in item.code, for example Bow, Sword, Mace / hammer. Bows and crossbows both use code Bow; name2 distinguishes Crossbow.',
);
insert('INSERT INTO meta(key, value) VALUES (?, ?)').run(
  'item_effect',
  'item_effect rows belong to base items (item.id). Unique item effects are not stored.',
);
insert('INSERT INTO meta(key, value) VALUES (?, ?)').run(
  'combat',
  'This catalogue stores per-hit damage pieces: class damage formulas, perk ranks, trait text, and base weapon ranges. It has no attacks-per-second, hit-chance formula, or combined DPS model.',
);
insert('INSERT INTO meta(key, value) VALUES (?, ?)').run(
  'warlock_holy',
  'spell.mask for Holy Bolt and Holy Nova includes every class. The Warlock class description says the class cannot learn Holy spells. Treat that extra rule as authoritative for Warlock.',
);

const groupByMember = new Map();
perks.groups.forEach((g, groupId) => {
  for (const member of g.members) groupByMember.set(member, { groupId, label: g.label, base: perks.classes[g.members[0]] });
});

const insClass = insert('INSERT INTO class(id, name, bit, group_id, group_label, base_name) VALUES (?, ?, ?, ?, ?, ?)');
perks.classes.forEach((name, id) => {
  const g = groupByMember.get(id);
  insClass.run(id, name, 1 << id, g.groupId, g.label, g.base);
});

const nameById = new Map();
for (const e of [...perks.perks, ...perks.synergies]) nameById.set(e.id, e.name);

const insEntry = insert('INSERT INTO entry(id, kind, name, cat, descr, effect_template, avail, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
const insRank = insert('INSERT INTO rank(entry_id, rank, clvl, mask, str_min, dex_min, mag_min, vit_min, effect) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
const insVal = insert('INSERT INTO rank_value(entry_id, rank, idx, value) VALUES (?, ?, ?, ?)');
const insPReq = insert('INSERT INTO rank_perk_req(entry_id, rank, req_id, req_name, req_level) VALUES (?, ?, ?, ?, ?)');
const insSReq = insert('INSERT INTO rank_spell_req(entry_id, rank, req_id, req_level) VALUES (?, ?, ?, ?)');
const insETrait = insert('INSERT INTO entry_trait(entry_id, trait_id) VALUES (?, ?)');
const insEGc = insert('INSERT INTO entry_gc(entry_id, gc_id, kind) VALUES (?, ?, ?)');

function addEntries(list, kind) {
  for (const e of list) {
    insEntry.run(e.id, kind, e.name, e.cat, e.desc, templateText(e.desc), e.avail ?? '', e.note ?? null);
    for (const t of e.traits ?? []) insETrait.run(e.id, t);
    for (const g of e.gcReq ?? []) insEGc.run(e.id, g, 'require');
    for (const g of e.gcBan ?? []) insEGc.run(e.id, g, 'ban');
    e.ranks.forEach((r, i) => {
      const rank = i + 1;
      insRank.run(e.id, rank, r.clvl, r.mask, r.s, r.d, r.m, r.v, effectText(e.desc, r.values));
      r.values.forEach((v, idx) => insVal.run(e.id, rank, idx, v));
      for (let j = 0; j + 1 < r.perkReq.length; j += 2) {
        const reqId = String(r.perkReq[j]);
        insPReq.run(e.id, rank, reqId, nameById.get(reqId) ?? reqId, Number(r.perkReq[j + 1]));
      }
      for (let j = 0; j + 1 < r.spellReq.length; j += 2) {
        insSReq.run(e.id, rank, String(r.spellReq[j]), Number(r.spellReq[j + 1]));
      }
    });
  }
}
addEntries(perks.perks, 'perk');
addEntries(perks.synergies, 'synergy');

const insTrait = insert('INSERT INTO trait(id, name, benefit, penalty, mask) VALUES (?, ?, ?, ?, ?)');
for (const t of Object.values(perks.traits)) insTrait.run(t.id, t.name, t.benefit, t.penalty, t.mask);

const insGc = insert('INSERT INTO game_changer(id, n, name, tag, descr, avail) VALUES (?, ?, ?, ?, ?, ?)');
for (const g of perks.gameChangers) insGc.run(g.id, g.n, g.name, g.tag, g.desc, g.avail);

const spellName = new Map(perks.spells.map(s => [s.id, s.name]));
const insSpell = insert(`INSERT INTO spell(
  id, n, name, element, descr, notes, mana, mana_per_level, min_mana, req_magic, req_clvl, mask,
  book_qlvl, item_qlvl, book_cost, min_charges, max_charges, targeted, town, range_tiles, cooldown,
  formula_kind, formula_json
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
for (const s of perks.spells) {
  insSpell.run(
    s.id, s.n, s.name, s.element, s.desc, json(s.notes ?? null),
    s.mana, s.manaPerLevel, s.minMana, s.reqMagic, s.reqClvl, s.mask,
    s.bookQlvl, s.itemQlvl, s.bookCost, s.minCharges, s.maxCharges,
    s.targeted ? 1 : 0, s.town ? 1 : 0, s.range ?? null, s.cooldown ?? null,
    s.formula?.kind ?? null, json(s.formula ?? null),
  );
}

const insCi = insert(`INSERT INTO class_info(
  id, enum_id, name, base_name, group_id, descr, tagline, skill_id, skill_name,
  start_str, start_mag, start_dex, start_vit, max_str, max_mag, max_dex, max_vit,
  gear_json, damage_json, life_json, mana_json, to_hit, block_melee, block_ranged, dr, fury_json, notes_json
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
for (const c of perks.classInfo) {
  insCi.run(
    c.n, c.id, c.name, c.base, c.group, c.desc, c.tagline ?? null, c.skill, spellName.get(c.skill) ?? c.skill,
    c.start[0], c.start[1], c.start[2], c.start[3],
    c.max[0], c.max[1], c.max[2], c.max[3],
    json(c.gear), json(c.damage), json(c.life), json(c.mana),
    c.toHit, c.blockMelee, c.blockRanged, c.dr, json(c.fury), json(c.notes ?? null),
  );
}

const insShrine = insert('INSERT INTO shrine(id, name, effect, message) VALUES (?, ?, ?, ?)');
for (const s of SHRINES) insShrine.run(s.id, s.name, s.effect.join(' '), s.text.join(' '));

const insDiff = insert('INSERT INTO difficulty(d, id, name, rec, classic_name, classic_rec) VALUES (?, ?, ?, ?, ?, ?)');
for (const d of items.difficulties) insDiff.run(d.d, d.id, d.name, d.rec, d.classicName ?? null, d.classicRec ?? null);

const enums = items.enums;
const insItem = insert(`INSERT INTO item(
  id, name, name2, item_level, type, loc, code, magic, spell,
  dmg_min_low, dmg_min_high, dmg_max_low, dmg_max_high, ac_min, ac_max, dur_min, dur_max,
  req_str_min, req_str_max, req_mag_min, req_mag_max, req_dex_min, req_dex_max, req_vit_min, req_vit_max,
  req_clvl_min, req_clvl_max, mask, spec, flags, uniq_line, price_min, price_max, chance_to_drop, mode
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
const insFx = insert(`INSERT INTO item_effect(
  item_id, idx, effect, type, min_low, min_high, max_low, max_high, chance_low, chance_high
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
for (const it of items.items) {
  insItem.run(
    it.id, it.n, it.n2 ?? null, it.il,
    enums.types[it.ty] ?? null, enums.locs[it.loc] ?? null, enums.codes[it.code] ?? null,
    enums.magics[it.mc] ?? null, enums.spells[it.sp] ?? null,
    it.dmg[0], it.dmg[1], it.dmg[2], it.dmg[3],
    it.ac[0], it.ac[1], it.dur?.[0] ?? null, it.dur?.[1] ?? null,
    it.r[0], it.r[1], it.r[2], it.r[3], it.r[4], it.r[5], it.r[6], it.r[7], it.r[8], it.r[9],
    it.mask, it.spec, it.f, it.ul, it.price[0], it.price[1], it.ch, it.m,
  );
  (it.fx ?? []).forEach((fx, idx) => {
    insFx.run(it.id, idx, String(fx[0]), fx[1] == null ? null : String(fx[1]), fx[2], fx[3], fx[4], fx[5], fx[6], fx[7]);
  });
}

const insMon = insert(`INSERT INTO monster(
  id, name, valid, dmin, dmax, mlvl, hp_min, hp_max, tohit, min_d, max_d, ac, xp
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
for (const m of items.monsters) {
  insMon.run(m.id, m.name, m.valid, m.dmin, m.dmax, m.mlvl, m.hpMin, m.hpMax, m.tohit, m.minD, m.maxD, m.ac, m.xp);
}

const insAff = insert(`INSERT INTO affix(
  rowid_key, id, name, effect, type, quality, prefix, item_mask, spec,
  min_low, min_high, max_low, max_high, chance_low, chance_high,
  double_chance, not_cursed, gold_min, gold_max, req_clvl_min, req_clvl_max, price_mul
) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
items.affixes.forEach((a, i) => {
  insAff.run(
    i + 1, a.id, a.n, a.fx, a.t == null ? null : String(a.t), a.q, a.p, a.m, a.s,
    a.v[0], a.v[1], a.v[2], a.v[3], a.v[4], a.v[5],
    a.d, a.nc, a.g[0], a.g[1], a.r[0], a.r[1], a.mul,
  );
});

const insUn = insert('INSERT INTO unique_item(id, name, base_id, uniq_line, set_index, quality, gold) VALUES (?, ?, ?, ?, ?, ?, ?)');
for (const u of items.uniques) insUn.run(u.id, u.n, u.baseId, u.line, u.set, u.q, u.g);

db.exec(`
  INSERT INTO entry_fts(entry_id, name, effect_template, avail)
  SELECT id, name, effect_template, avail FROM entry;
  INSERT INTO item_fts(item_id, name, name2)
  SELECT CAST(id AS TEXT), name, IFNULL(name2, '') FROM item;
  INSERT INTO unique_fts(unique_id, name)
  SELECT CAST(id AS TEXT), name FROM unique_item;
`);

db.exec('VACUUM');

const counts = {
  classes: db.prepare('SELECT COUNT(*) AS n FROM class').get().n,
  perks: db.prepare("SELECT COUNT(*) AS n FROM entry WHERE kind = 'perk'").get().n,
  synergies: db.prepare("SELECT COUNT(*) AS n FROM entry WHERE kind = 'synergy'").get().n,
  ranks: db.prepare('SELECT COUNT(*) AS n FROM rank').get().n,
  traits: db.prepare('SELECT COUNT(*) AS n FROM trait').get().n,
  gameChangers: db.prepare('SELECT COUNT(*) AS n FROM game_changer').get().n,
  spells: db.prepare('SELECT COUNT(*) AS n FROM spell').get().n,
  shrines: db.prepare('SELECT COUNT(*) AS n FROM shrine').get().n,
  items: db.prepare('SELECT COUNT(*) AS n FROM item').get().n,
  monsters: db.prepare('SELECT COUNT(*) AS n FROM monster').get().n,
  affixes: db.prepare('SELECT COUNT(*) AS n FROM affix').get().n,
  uniques: db.prepare('SELECT COUNT(*) AS n FROM unique_item').get().n,
};
db.close();

const bytes = fs.statSync(OUT).size;
console.log(`wrote ${OUT} (${bytes} bytes)`);
console.log(counts);
