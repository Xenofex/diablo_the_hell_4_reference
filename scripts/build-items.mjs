#!/usr/bin/env node
/**
 * build-items.mjs — parses Diablo: The Hell 4 C++ source into src/data/items.json.
 *
 * Usage:
 *   node scripts/build-items.mjs --src <path to TH4 source dir> [--out src/data/items.json] [--version 0.774]
 *
 * Source (v0.774, https://github.com/roboserg/the-hell-4-src, branch `upstream`). Plain text parsing only — nothing
 * is compiled or executed; the C++ files are read as latin1 (several of them are not UTF-8):
 *   BaseItems.cpp   -> BaseItemsData[] (2895 rows: stats, requirements, class mask, price, built-in effects)
 *   BaseMonster.cpp -> BaseMonsters[BM_COUNT] (424 rows: valid mode bits, dlvl range, MonsterBaseLevel, HP, to-hit, AC, XP)
 *   Affixes.cpp     -> Affixes[] (prefixes up to the first AE_NO terminator, suffixes up to the second)
 *   UniqueItems.cpp -> UniqueItemsData[] (4926 rows, uniqId 0..4925: name, baseId, uniqLine, set index, QualityLevel, GoldValue)
 *   AffixEffects.cpp-> AffixEffect::Table (which BaseEffect fields each AE_* effect reads: Min / Max / Chance)
 *   enums.h         -> ITEM_CODE / EQUIPPED_LOCATION / ITEM_TYPE / ITEM_SPECIALISATION / MAGIC_CODE / AFFIX_EFFECT /
 *                      PLAYER_FULL_CLASS / ITEM_PLAYER_CLASS_MASK / ITEM_AFFIX (masks are evaluated from the enum text)
 *   difficulty.cpp  -> DifficultyText[] names (validated; the table below is transcribed)
 *   dataseg.cpp     -> GriswoldQlvlRandomizationArray[], OilQuality[]
 *   Item.cpp        -> ChanceMagicBase / ChanceUniqueMob / MagicFindUniqueDiv / ChanceUniqueBoss[]
 *   engine.h        -> CurItemGenVersion
 *
 * Row counts are asserted (2895 base rows, 424 monsters, 948 affixes = 413 prefixes + 535 suffixes, 4926 uniques, 113 effect-use rows).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
function arg(name, fallback) {
  const i = argv.indexOf('--' + name);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : fallback;
}
const SRC = arg('src', path.join(__dirname, '..', 'th4-src', 'src'));
const OUT = arg('out', path.join(__dirname, '..', 'src', 'data', 'items.json'));
const VERSION = arg('version', '0.774');

function findSource(...names) {
  for (const n of names) {
    const p = path.join(SRC, n);
    if (fs.existsSync(p)) return p;
  }
  console.error(`Source file not found in ${SRC}: tried ${names.join(', ')}`);
  process.exit(1);
}
function readSrc(...names) {
  return fs.readFileSync(findSource(...names), 'latin1');
}
function fail(msg) {
  console.error('build-items: ' + msg);
  process.exit(1);
}
function assert(cond, msg) {
  if (!cond) fail(msg);
}

/* ====================================================================== */
/* Generic C++-literal helpers                                             */
/* ====================================================================== */
function stripComments(s) {
  let out = '', i = 0, inStr = false;
  while (i < s.length) {
    const c = s[i], n = s[i + 1];
    if (inStr) {
      out += c;
      if (c === '\\') { out += s[i + 1] || ''; i += 2; continue; }
      if (c === '"') inStr = false;
      i++;
      continue;
    }
    if (c === '"') { inStr = true; out += c; i++; continue; }
    if (c === '/' && n === '/') { while (i < s.length && s[i] !== '\n') i++; out += ' '; continue; }
    if (c === '/' && n === '*') { i += 2; while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) i++; i += 2; out += ' '; continue; }
    out += c;
    i++;
  }
  return out;
}
function findMatch(s, openIdx) {
  let depth = 0, inStr = false;
  for (let i = openIdx; i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (c === '\\') { i++; continue; } if (c === '"') inStr = false; continue; }
    if (c === '"') { inStr = true; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return i; }
  }
  return -1;
}
function arrayBody(cleanSrc, marker) {
  const start = cleanSrc.indexOf(marker);
  assert(start >= 0, `array start not found: ${marker}`);
  const open = cleanSrc.indexOf('{', start + marker.length - 1);
  assert(open >= 0, `array opening brace not found: ${marker}`);
  const close = findMatch(cleanSrc, open);
  assert(close >= 0, `array end not found: ${marker}`);
  return cleanSrc.slice(open + 1, close);
}
/** Split `{ ... }` initializer rows at depth 0. Returns the row texts without the outer braces. */
function splitBraceRows(body) {
  const rows = [];
  let depth = 0, rowStart = -1, inStr = false;
  for (let k = 0; k < body.length; k++) {
    const c = body[k];
    if (inStr) {
      if (c === '\\') { k++; continue; }
      if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; continue; }
    if (c === '{') { if (depth === 0) rowStart = k + 1; depth++; }
    else if (c === '}') {
      depth--;
      if (depth === 0 && rowStart >= 0) { rows.push(body.slice(rowStart, k)); rowStart = -1; }
    }
  }
  return rows;
}
function splitTop(s, sep = ',') {
  const parts = [];
  let cur = '', d = 0, inStr = false;
  for (let k = 0; k < s.length; k++) {
    const c = s[k];
    if (inStr) {
      cur += c;
      if (c === '\\') { cur += s[k + 1] || ''; k++; continue; }
      if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; cur += c; continue; }
    if (c === '{' || c === '(' || c === '[') d++;
    else if (c === '}' || c === ')' || c === ']') d--;
    if (c === sep && d === 0) { parts.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim() !== '') parts.push(cur.trim());
  return parts;
}
function cString(tok) {
  const t = (tok || '').trim();
  const m = t.match(/^"((?:[^"\\]|\\.)*)"$/);
  if (!m) throw new Error('not a C string literal: ' + t);
  return m[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\');
}
function evalExpr(expr, env = {}) {
  let e = String(expr).trim();
  e = e.replace(/static_cast<[^>]+>\(\s*(-?\d+)\s*\)/g, '$1');
  e = e.replace(/\bBIT\s*\(\s*(\d+)\s*\)/g, (_, n) => String(1 << (Number(n) - 1)));
  e = e.replace(/\b([A-Za-z_]\w*)\b/g, tok => {
    if (tok === 'true') return '1';
    if (tok === 'false') return '0';
    if (!(tok in env)) throw new Error(`unknown symbol ${tok} in "${expr}"`);
    return String(env[tok]);
  });
  if (!/^[0-9()|&~^+\-*/<>!\s]+$/.test(e)) throw new Error(`bad numeric expression "${expr}" -> "${e}"`);
  // eslint-disable-next-line no-new-func
  const v = new Function('"use strict"; return (' + e + ');')();
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`expression "${expr}" did not evaluate to a number`);
  return v;
}
/** integer literal / simple arithmetic expression in a table cell (thousands separators `'` allowed) */
function num(tok, env = {}) {
  const t = String(tok).trim().replace(/'/g, '');
  if (t === '') return 0;
  const v = evalExpr(t, env);
  return Math.trunc(v);
}
/** symbolic enum token or numeric literal in an effect `type` cell */
function typeTok(tok) {
  const t = String(tok).trim();
  if (/^-?\d+$/.test(t)) return parseInt(t, 10);
  if (/^(ST|ET|EA|PS|MON|SP|BF|CR|W|SK|IS|IA|ITEM|MC)_/i.test(t)) return t;
  if (/^0x[0-9a-f]+$/i.test(t)) return parseInt(t, 16);
  throw new Error(`unexpected effect type token "${t}"`);
}

/* ====================================================================== */
/* enums.h                                                                 */
/* ====================================================================== */
const ENUMS_SRC = stripComments(readSrc('enums.h'));
function enumBody(name) {
  const re = new RegExp('enum\\s+(?:class\\s+)?' + name + '\\b[^{;]*\\{');
  const m = re.exec(ENUMS_SRC);
  assert(m, `enum ${name} not found in enums.h`);
  const open = ENUMS_SRC.indexOf('{', m.index);
  const close = findMatch(ENUMS_SRC, open);
  assert(close > open, `enum ${name} has no closing brace`);
  return ENUMS_SRC.slice(open + 1, close);
}
function parseEnum(name, env = {}) {
  const parts = splitTop(enumBody(name), ',');
  const out = {};
  let next = 0;
  for (const p of parts) {
    const t = p.trim();
    if (!t) continue;
    const m = t.match(/^([A-Za-z_]\w*)\s*(?:=\s*([\s\S]+))?$/);
    assert(m, `cannot parse enum ${name} entry "${t.slice(0, 60)}"`);
    if (m[2] !== undefined) {
      const v = evalExpr(m[2], { ...env, ...out });
      out[m[1]] = v;
      next = v + 1;
    } else {
      out[m[1]] = next++;
    }
  }
  return out;
}

const PFC = parseEnum('PLAYER_FULL_CLASS');
assert(PFC.PFC_COUNT === 31, `expected 31 player classes, got ${PFC.PFC_COUNT}`);
const CLASS_ORDER = Object.keys(PFC).filter(k => /^PFC_[A-Z0-9_]+$/.test(k) && !k.endsWith('_COUNT'));
assert(CLASS_ORDER.length === 31, 'expected 31 PFC_* entries');
const IPCM = parseEnum('ITEM_PLAYER_CLASS_MASK', PFC);
IPCM.IPCM_ALL_CLASSES = IPCM.IPCM_ALL_CLASSES >>> 0;
const IA = parseEnum('ITEM_AFFIX');
const IS = parseEnum('ITEM_SPECIALISATION');
const ITEM_TYPES = parseEnum('ITEM_TYPE');
const ITEM_CODES = parseEnum('ITEM_CODE');
const ITEM_LOCS = parseEnum('EQUIPPED_LOCATION');
const MAGIC_CODES = parseEnum('MAGIC_CODE');
const PS = parseEnum('PLAYER_SPELL');
const AE_LIST = Object.keys(parseEnum('AFFIX_EFFECT'));

function allMaskNames(vals, prefix) {
  const names = Object.keys(vals).filter(k => k.startsWith(prefix));
  return Object.fromEntries(names.map(k => [k, vals[k] >>> 0]));
}
const IPCM_MAP = allMaskNames(IPCM, 'IPCM_');
const IA_MAP = allMaskNames(IA, 'IA_');
const IS_MAP = allMaskNames(IS, 'IS_');

function mask(expr, table, what) {
  const e = expr.trim();
  try {
    return evalExpr(e, table) >>> 0;
  } catch (err) {
    fail(`bad ${what} mask "${e}": ${err.message}`);
  }
}

/* ====================================================================== */
/* Display names                                                           */
/* ====================================================================== */
const TYPE_NAMES = {
  ITEM_0_NONE: 'None',
  ITEM_1_WEAPON: 'Weapon',
  ITEM_2_ARMOR: 'Armor',
  ITEM_3_JEWELRY_POTION_RELICT: 'Jewelry / potion / relict',
  ITEM_4_GOLD: 'Gold',
  ITEM_5_NOVELTY: 'Novelty',
};
const LOC_NAMES = {
  EL_1_ONE_HANDED: 'One-handed',
  EL_2_TWO_HANDED: 'Two-handed',
  EL_3_TORSO: 'Torso',
  EL_4_HEAD: 'Head',
  EL_5_FINGER: 'Finger',
  EL_6_NECK: 'Neck',
  EL_7_INVENTORY: 'Inventory',
  EL_8_BELT: 'Belt',
  EL_9_WAIST: 'Waist',
  EL_10_HANDS: 'Hands',
  EL_11_FEET: 'Feet',
};
const CODE_NAMES = {
  IC_M1_NONE: 'None',
  IC_0_OTHER: 'Other',
  IC_1_SWORD: 'Sword',
  IC_2_AXE: 'Axe',
  IC_3_BOW: 'Bow',
  IC_4_MACE: 'Mace / hammer',
  IC_5_SHIELD: 'Shield',
  IC_6_LIGHT_ARMOR: 'Light armor',
  IC_7_HELM: 'Helm',
  IC_8_MID_ARMOR: 'Mid armor',
  IC_9_HEAVY_ARMOR: 'Heavy armor',
  IC_10_STAFF: 'Staff',
  IC_11_GOLD: 'Gold',
  IC_12_RING: 'Ring',
  IC_13_AMULET: 'Amulet',
  IC_14_EAR: 'Ear',
  IC_15_GLOVE: 'Glove',
  IC_16_BOOTS: 'Boots',
  IC_17_BELT: 'Belt',
  IC_18_FLASK: 'Flask',
  IC_19_TRAP: 'Trap',
  IC_20_CLAW: 'Claw',
  IC_21_KNIFE: 'Knife',
  IC_22_MALLET: 'Mallet',
  IC_23_PISTOL: 'Pistol',
};
const SPEC_NAMES = {
  IS_BATTLE: 'Battle',
  IS_MAGIC: 'Magic',
  IS_THORNS: 'Thorns',
  IS_SUMMONING: 'Summoning',
  IS_ELEM_DMG: 'Elemental damage',
};
function magicName(id) {
  const raw = id.replace(/^MC_\d+_?/, '');
  if (!raw) return '—';
  if (id === 'MC_0_NONE') return '—';
  const special = {
    MC_21_RELIC_NEED_NO_TARGET: 'Relict (no target)',
    MC_22_RELIC_NEED_TARGET: 'Relict (targeted)',
    MC_43_EAR_HEART: 'Ear / heart',
    MC_27_QUEST_UNIQUE: 'Quest unique',
    MC_24_BOOKS: 'Spell book',
    MC_25_RINGS: 'Ring base',
    MC_26_AMULETS: 'Amulet base',
    MC_23_STAFF: 'Staff (spell)',
    MC_42_MAP_OF_THE_STARS: 'Map of the Stars',
    MC_54_RECONSTRUCTED_NOTE: 'Reconstructed note',
  };
  if (special[id]) return special[id];
  return raw
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
}
function spellName(id) {
  if (id === 'PS_0_NONE') return '—';
  return id
    .replace(/^PS_\d+_/, '')
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
}
for (const k of Object.keys(TYPE_NAMES)) assert(k in ITEM_TYPES, `TYPE_NAMES has unknown enum ${k}`);
for (const k of Object.keys(LOC_NAMES)) assert(k in ITEM_LOCS, `LOC_NAMES has unknown enum ${k}`);
for (const k of Object.keys(CODE_NAMES)) assert(k in ITEM_CODES, `CODE_NAMES has unknown enum ${k}`);
for (const k of Object.keys(SPEC_NAMES)) assert(k in IS, `SPEC_NAMES has unknown enum ${k}`);
/** array indexed by enum value (gaps filled with '') — compact for JSON */
function byEnumValue(vals, prefix, mapper) {
  const entries = Object.entries(vals).filter(([k, v]) => k.startsWith(prefix) && !/_(COUNT|CAP)$/.test(k) && v >= 0);
  const max = Math.max(...entries.map(([, v]) => v));
  const arr = new Array(max + 1).fill('');
  for (const [k, v] of entries) arr[v] = mapper ? mapper(k) : k;
  return arr;
}

/* ====================================================================== */
/* AffixEffect::Table — which fields each effect uses (AffixEffects.cpp)  */
/* ====================================================================== */
const AFX_SRC = stripComments(readSrc('AffixEffects.cpp'));
const AFX_BODY = arrayBody(AFX_SRC, 'const AffixEffect AffixEffect::Table[255] = {');
const AFX_ROWS = splitBraceRows(AFX_BODY);
const AE_USE = {};
for (const r of AFX_ROWS) {
  const f = splitTop(r);
  if (f.length < 2) continue;
  const id = f[0].trim();
  if (!/^AE_[A-Za-z0-9_]+$/.test(id)) continue;
  const useRaw = f[1].trim();
  const use = [];
  if (/\bMin\b/.test(useRaw)) use.push('min');
  if (/\bMax\b/.test(useRaw)) use.push('max');
  if (/\bChance\b/.test(useRaw)) use.push('chance');
  AE_USE[id] = use.length ? use.join('+') : 'none';
}
assert(Object.keys(AE_USE).length === 113, `expected 113 AffixEffect::Table rows, got ${Object.keys(AE_USE).length}`);
for (const id of Object.keys(AE_USE)) assert(AE_LIST.includes(id), `AffixEffect::Table has unknown effect ${id}`);

/* ====================================================================== */
/* BaseItems.cpp — BaseItemsData[] (2895 rows)                             */
/* ====================================================================== */
const BASE_SRC = stripComments(readSrc('BaseItems.cpp'));
const BASE_BODY = arrayBody(BASE_SRC, 'BaseItemsData[] = {');
const BASE_ROWS = splitBraceRows(BASE_BODY);
assert(BASE_ROWS.length === 2895, `expected 2895 BaseItemsData rows, got ${BASE_ROWS.length}`);

const items = [];
const modeCount = { 0: 0, 1: 0, 2: 0 };
const chanceCount = { 0: 0, 1: 0, 2: 0 };
let effectRowCount = 0;
let baseEffectTotal = 0;
for (let ri = 0; ri < BASE_ROWS.length; ri++) {
  const f = splitTop(BASE_ROWS[ri]);
  assert(f.length === 56 || f.length === 58, `BaseItems row ${ri}: expected 56 or 58 fields, got ${f.length}`);
  const id = num(f[0]);
  assert(id === ri, `BaseItems row ${ri}: baseId ${id} is not sequential`);
  const mode = num(f[1]);
  const chance = num(f[2]);
  const itype = f[3].trim();
  const loc = f[4].trim();
  const code = f[8].trim();
  const maskText = f[46].trim();
  const specText = f[48].trim();
  const magic = f[49].trim();
  const spell = f[51].trim();
  assert(itype in TYPE_NAMES, `BaseItems row ${ri}: unknown ItemType ${itype}`);
  assert(loc in LOC_NAMES, `BaseItems row ${ri}: unknown EquippedLocation ${loc}`);
  assert(code in CODE_NAMES, `BaseItems row ${ri}: unknown ItemCode ${code}`);
  assert(mode in modeCount, `BaseItems row ${ri}: bad mode ${mode}`);
  assert(chance in chanceCount, `BaseItems row ${ri}: bad ChanceToDrop ${chance}`);
  assert(magic in MAGIC_CODES, `BaseItems row ${ri}: unknown MagicCode ${magic}`);
  assert(spell in PS && PS[spell] >= 0, `BaseItems row ${ri}: unknown SpellNumber ${spell}`);
  assert(ITEM_TYPES[itype] >= 0 && ITEM_LOCS[loc] >= 1 && ITEM_CODES[code] >= 0, `BaseItems row ${ri}: non-indexable enum`);

  const fx = [];
  if (f.length === 58) {
    effectRowCount++;
    const declared = num(f[56]);
    const inner = f[57].trim();
    assert(inner.startsWith('{') && inner.endsWith('}'), `BaseItems row ${ri}: bad effects initializer`);
    const effRows = splitBraceRows(inner.slice(1, -1));
    assert(effRows.length === declared, `BaseItems row ${ri}: EffectCount ${declared} != ${effRows.length} rows`);
    for (const er of effRows) {
      const ef = splitTop(er);
      assert(ef.length === 8, `BaseItems row ${ri}: effect row has ${ef.length} fields`);
      const fid = ef[0].trim();
      assert(AE_LIST.includes(fid), `BaseItems row ${ri}: unknown effect ${fid}`);
      fx.push([fid, typeTok(ef[1]), num(ef[2]), num(ef[3]), num(ef[4]), num(ef[5]), num(ef[6]), num(ef[7])]);
    }
    baseEffectTotal += fx.length;
  }

  modeCount[mode]++;
  chanceCount[chance]++;
  const name = cString(f[11]);
  const name2 = f[12].trim() === '0' ? '' : cString(f[12]);
  const dmg = [num(f[16]), num(f[17]), num(f[18]), num(f[19])];
  const ac = [num(f[20]), num(f[21])];
  const dfe = [num(f[22]), num(f[23])];
  const ma = [num(f[24]), num(f[25]), num(f[26]), num(f[27])];
  const th = [num(f[32]), num(f[33]), num(f[34]), num(f[35])];
  const ar = [num(f[28]), num(f[29]), num(f[30]), num(f[31])];
  const dly = num(f[5]);
  const dur = [num(f[14]), num(f[15])];
  const exile = /^(true|1)$/i.test(f[47].trim());
  const throwing = num(f[10]) !== 0;
  const uncommon = num(f[53]) !== 0;
  const row = {
    id,
    n: name,
    ...(name2 ? { n2: name2 } : {}),
    m: mode,
    ch: chance,
    il: num(f[13]),
    ty: ITEM_TYPES[itype],
    loc: ITEM_LOCS[loc],
    code: ITEM_CODES[code],
    dmg,
    ac,
    ...(dfe.some(v => v !== 0) ? { dfe } : {}),
    ...(ma.some(v => v !== 0) ? { ma } : {}),
    ...(th.some(v => v !== 0) ? { th } : {}),
    ...(ar.some(v => v !== 0) ? { ar } : {}),
    ...(dly ? { dly } : {}),
    ...(dur.some(v => v !== 0) ? { dur } : {}),
    r: [num(f[36]), num(f[37]), num(f[38]), num(f[39]), num(f[40]), num(f[41]), num(f[42]), num(f[43]), num(f[44]), num(f[45])],
    mask: mask(maskText, IPCM_MAP, `BaseItems row ${ri} class`),
    spec: mask(specText, IS_MAP, `BaseItems row ${ri} specialization`),
    f: (exile ? 1 : 0) | (throwing ? 2 : 0) | (uncommon ? 4 : 0),
    mc: MAGIC_CODES[magic],
    sp: PS[spell],
    ul: num(f[9]),
    price: [num(f[54]), num(f[55])],
  };
  if (fx.length) row.fx = fx;
  items.push(row);
}
assert(items[0].n === 'Gold' && items[0].code === ITEM_CODES.IC_11_GOLD, 'BaseItems row 0 is not Gold');
assert(effectRowCount === 385 && baseEffectTotal === 454, `unexpected built-in effect rows: ${effectRowCount}/${baseEffectTotal} (expected 385 rows / 454 effects)`);
const noName = items.filter(i => i.id > 0 && !i.n).length;
assert(noName === 0, `${noName} named items are missing a name`);

/* ====================================================================== */
/* BaseMonster.cpp — BaseMonsters[BM_COUNT] (424 rows: BM_0..BM_423)       */
/* ====================================================================== */
// NOTE: the research helper scripts/research/parse_monsters2.mjs produced 422 rows — it silently skipped BM_260
// and BM_261 (inline /* */ comments between the to-hit numbers). The array really has 424 rows (420..423 are the
// Dark Campaign / NPC entries; valid == 0 rows never enter the normal spawn pool). Parsed line-by-line here.
const MON_SRC = readSrc('BaseMonster.cpp');
const monStart = MON_SRC.indexOf('BaseMonsters[BM_COUNT] = {');
assert(monStart >= 0, 'BaseMonsters array not found');
const monParts = MON_SRC.slice(monStart).split(/\n\{\s*\n/).slice(1);
const monsters = [];
for (const p of monParts) {
  const lines = stripComments(p).split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const idm = (lines[0] || '').match(/^(BM_[A-Za-z0-9_]+)\s*,\s*(\d+)\s*,/);
  if (!idm) continue;
  const id = idm[1];
  const valid = +idm[2];
  const ni = lines.findIndex((l, i) => i > 0 && /^"[^"]+"\s*,?\s*$/.test(l));
  assert(ni > 0, `BaseMonster row ${id}: name line not found`);
  const name = cString(lines[ni].replace(/,$/, ''));
  const a = lines.slice(ni + 1);
  const dl = (a[0] || '').replace(/'/g, '').match(/^(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,?/);
  const hp = (a[1] || '').replace(/'/g, '').match(/^(\d+)\s*,\s*(\d+)\s*,/);
  const tohit = (a[3] || '').replace(/'/g, '').match(/^(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,/);
  const armor = (a[5] || '').replace(/'/g, '').match(/^(\d+)\s*,\s*(\d+)\s*,\s*(?:\d+\s*\|\s*)?MR_/);
  const xp = (a[6] || '').replace(/'/g, '').match(/^(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,/);
  assert(dl && hp && tohit && armor && xp, `BaseMonster row ${id}: failed to parse fields`);
  monsters.push({
    id,
    name,
    valid,
    dmin: +dl[1],
    dmax: +dl[2],
    mlvl: +dl[3],
    hpMin: +hp[1],
    hpMax: +hp[2],
    tohit: +tohit[1],
    minD: +tohit[3],
    maxD: +tohit[4],
    ac: +armor[1],
    xp: +xp[3],
  });
}
assert(monsters.length === 424, `expected 424 BaseMonsters rows (BM_0..BM_423), got ${monsters.length}`);
assert(monsters[0].id === 'BM_0_BURNED_CORPSE' && monsters[423].id === 'BM_H_423_ROG_H_B_BLACK_ARCHER', 'unexpected BaseMonsters row order');
for (const m of monsters) assert([0, 1, 2, 3].includes(m.valid), `monster ${m.id}: bad valid mask ${m.valid}`);
assert(new Set(monsters.map(m => m.id)).size === 424, 'duplicate monster ids');

/* ====================================================================== */
/* Affixes.cpp — Affixes[] (413 prefixes + 535 suffixes)                   */
/* ====================================================================== */
const AFF_SRC = stripComments(readSrc('Affixes.cpp'));
const AFF_BODY = arrayBody(AFF_SRC, 'Affix Affixes[] = {');
const AFF_ROWS = splitBraceRows(AFF_BODY);
const AFF_TERMINATORS = [];
const rawAffixes = [];
AFF_ROWS.forEach((r, idx) => {
  const f = splitTop(r);
  const isTerm = f.some(x => /(^|\W)AE_NO(\W|$)/.test(x));
  if (isTerm) { AFF_TERMINATORS.push(idx); return; }
  rawAffixes.push({ idx, f });
});
assert(AFF_TERMINATORS.length === 2, `expected 2 AE_NO terminators in Affixes[], got ${AFF_TERMINATORS.length}`);
assert(AFF_ROWS.length === 950, `expected 950 rows in Affixes[] (948 + 2 terminators), got ${AFF_ROWS.length}`);
const termPrefix = AFF_TERMINATORS[0];
const termSuffix = AFF_TERMINATORS[1];
const affixes = [];
let prefixCount = 0, suffixCount = 0;
for (const { idx, f } of rawAffixes) {
  assert(f.length === 21, `Affixes row ${idx}: expected 21 fields, got ${f.length}`);
  const isPrefix = idx < termPrefix;
  if (isPrefix) prefixCount++; else suffixCount++;
  const fx = f[2].trim();
  assert(AE_LIST.includes(fx), `Affixes row ${idx}: unknown effect ${fx}`);
  const maskText = f[11].trim();
  const specText = f[12].trim();
  affixes.push({
    id: num(f[0]),
    n: cString(f[1]),
    fx,
    t: typeTok(f[3]),
    q: num(f[10]),
    p: isPrefix ? 1 : 0,
    m: mask(maskText, IA_MAP, `Affixes row ${idx} item`),
    s: mask(specText, IS_MAP, `Affixes row ${idx} specialization`),
    v: [num(f[4]), num(f[5]), num(f[6]), num(f[7]), num(f[8]), num(f[9])],
    d: num(f[14]),
    nc: num(f[15]),
    g: [num(f[16]), num(f[17])],
    r: [num(f[19]), num(f[20])],
    mul: num(f[18]),
  });
}
assert(prefixCount === 413, `expected 413 prefixes, got ${prefixCount}`);
assert(suffixCount === 535, `expected 535 suffixes, got ${suffixCount}`);
assert(affixes.length === 948, `expected 948 affixes, got ${affixes.length}`);
const qs = affixes.map(a => a.q);
assert(Math.min(...qs) === 1 && Math.max(...qs) === 186, `affix quality range ${Math.min(...qs)}..${Math.max(...qs)}`);
for (const a of affixes) assert(a.fx in AE_USE, `affix ${a.id} ${a.n}: effect ${a.fx} missing from AffixEffect::Table`);

/* ====================================================================== */
/* UniqueItems.cpp — UniqueItemsData[] (4926 rows, uniqId 0..4925)         */
/* ====================================================================== */
// Row layout: { uniqId, "Name", baseId, uniqLine, uniqueSetIndex, QualityLevel, effectCount, GoldValue,
//              uniqueGraphics, Effect[effectCount] } — each Effect is 8 flat fields (AE_*, type, minLow, minHigh,
//              maxLow, maxHigh, chanceLow, chanceHigh) with no nested braces, so splitTop sees 9 + 8·effectCount fields.
// NOTE: a quick regex over the row lines finds only 4777 rows — 149 rows carry an inline /* … */ comment between the
// name literal and the next comma (e.g. "Griswold's Fencer" /* horror */, "Midas' Touch" /*unused*/). Comment stripping
// first reveals all 4926 rows. The effects are not stored (the item pages list name / qualityLevel / set / gold only).
const UNIQ_SRC = stripComments(readSrc('UniqueItems.cpp'));
const UNIQ_BODY = arrayBody(UNIQ_SRC, 'UniqueItemsData[] = {');
const UNIQ_ROWS = splitBraceRows(UNIQ_BODY);
assert(UNIQ_ROWS.length === 4926, `expected 4926 UniqueItemsData rows (uniqId 0..4925), got ${UNIQ_ROWS.length}`);
const uniques = [];
let uniqueEffects = 0;
for (let ri = 0; ri < UNIQ_ROWS.length; ri++) {
  const f = splitTop(UNIQ_ROWS[ri]);
  const id = num(f[0]);
  assert(id === ri, `UniqueItems row ${ri}: uniqId ${id} is not sequential`);
  const name = cString(f[1]);
  const baseId = num(f[2]);
  const line = num(f[3]);
  const set = num(f[4]);
  const q = num(f[5]);
  const cnt = num(f[6]);
  const gold = num(f[7]);
  assert(f.length === 9 + 8 * cnt, `UniqueItems row ${ri}: expected ${9 + 8 * cnt} fields (9 + 8·${cnt}), got ${f.length}`);
  assert(q >= 1 && q <= 63, `UniqueItems row ${ri}: QualityLevel ${q} outside 1..63`);
  assert(baseId >= 0 && baseId < items.length, `UniqueItems row ${ri}: baseId ${baseId} outside BaseItems`);
  for (let e = 0; e < cnt; e++) {
    const fid = f[9 + 8 * e].trim();
    assert(/^AE_[A-Za-z0-9_]+$/.test(fid), `UniqueItems row ${ri}: bad effect id "${fid}"`);
  }
  uniqueEffects += cnt;
  uniques.push({ id, n: name, baseId, line, set, q, g: gold });
}
assert(new Set(uniques.map(u => u.id)).size === 4926, 'duplicate uniqId values');
const uniqueQs = uniques.map(u => u.q);
assert(Math.min(...uniqueQs) === 1 && Math.max(...uniqueQs) === 63, `unique QualityLevel range ${Math.min(...uniqueQs)}..${Math.max(...uniqueQs)}`);
const uniqueLines = new Set(uniques.map(u => u.line));
assert(uniqueLines.size === 1072, `expected 1072 distinct uniqLine values in UniqueItemsData, got ${uniqueLines.size}`);
assert(uniques[0].n === "Nosferatu's Brooch" && uniques[4925].n === "The Penitent's Cilice", 'unexpected UniqueItemsData row order');
assert(uniques[17].n === "Griswold's Fencer" && uniques[17].baseId === 1191 && uniques[17].q === 1, 'commented-name UniqueItems row 17 mis-parsed');
assert(uniques[4925].g === 95000, 'UniqueItems GoldValue thousands separator not parsed');

/* ====================================================================== */
/* constants & difficulties                                                */
/* ====================================================================== */
const ITEM_SRC = stripComments(readSrc('Item.cpp'));
const DATASEG_SRC = stripComments(readSrc('dataseg.cpp'));
const ENGINE_SRC = stripComments(readSrc('engine.h'));
const DIFF_SRC = stripComments(readSrc('difficulty.cpp'));

const cMagic = ITEM_SRC.match(/enum\s+DROP_CHANCE\s*\{([^}]*)\}/);
assert(cMagic, 'DROP_CHANCE enum not found in Item.cpp');
const chanceMagicBase = num(cMagic[1].match(/ChanceMagicBase\s*=\s*(\d+)/)?.[1]);
const chanceUniqueMob = num(cMagic[1].match(/ChanceUniqueMob\s*=\s*(\d+)/)?.[1]);
const magicFindUniqueDiv = num(cMagic[1].match(/MagicFindUniqueDiv\s*=\s*(\d+)/)?.[1]);
const genVer = ENGINE_SRC.match(/CurItemGenVersion\s*=\s*(\d+)/);
assert(genVer, 'CurItemGenVersion not found in engine.h');
const itemGenVersion = +genVer[1];
const bossArr = ITEM_SRC.match(/ChanceUniqueBoss\s*\[[^\]]*\]\s*=\s*\{([^}]*)\}/);
assert(bossArr, 'ChanceUniqueBoss[] not found in Item.cpp');
const bossChances = bossArr[1].split(',').map(s => s.trim()).filter(Boolean).map(Number);
assert(bossChances.length === itemGenVersion + 1, `ChanceUniqueBoss has ${bossChances.length} entries, expected ${itemGenVersion + 1}`);
const chanceUniqueBoss = bossChances[itemGenVersion];

const grisArr = DATASEG_SRC.match(/GriswoldQlvlRandomizationArray\[\]\s*=\s*\{([^}]*)\}/);
assert(grisArr, 'GriswoldQlvlRandomizationArray not found in dataseg.cpp');
const griswoldOffsets = grisArr[1].split(',').map(s => s.trim()).filter(Boolean).map(Number);
assert(griswoldOffsets.length === 15, `GriswoldQlvlRandomizationArray has ${griswoldOffsets.length} entries, expected 15`);
const oilArr = DATASEG_SRC.match(/OilQuality\s*\[\s*10\s*\]\s*=\s*\{([^}]*)\}/);
assert(oilArr, 'OilQuality[10] not found in dataseg.cpp');
const oilQuality = oilArr[1].split(',').map(s => s.trim()).filter(Boolean).map(Number);
assert(oilQuality.length === 10, `OilQuality has ${oilQuality.length} entries, expected 10`);

// Difficulty names (difficulty.cpp:11-24) — the table itself is transcribed; names are cross-checked against the source.
const DIFFICULTIES = [
  { d: 0, id: 'DL_0_HORROR', name: 'Horror', rec: 'starting', classicName: 'Normal', classicRec: 'starting' },
  { d: 1, id: 'DL_1_PURGATORY', name: 'Purgatory', rec: '20+', classicName: 'Nightmare', classicRec: '20+' },
  { d: 2, id: 'DL_2_DOOM', name: 'Doom', rec: '35+', classicName: 'Hell', classicRec: '30+' },
  { d: 3, id: 'DL_3_CRUCIBLE', name: 'Crucible', rec: '43+' },
  { d: 4, id: 'DL_4_TORMENT', name: 'Torment', rec: '51+' },
  { d: 5, id: 'DL_5_AGONY', name: 'Agony', rec: '59+' },
  { d: 6, id: 'DL_6_TERROR', name: 'Terror', rec: '67+' },
  { d: 7, id: 'DL_7_DESTRUCTION', name: 'Destruction', rec: '75+' },
  { d: 8, id: 'DL_8_INFERNO', name: 'Inferno', rec: '83+' },
];
for (const d of DIFFICULTIES) {
  assert(DIFF_SRC.includes(`"${d.name}"`), `difficulty name ${d.name} not found in difficulty.cpp`);
  if (d.classicName) assert(DIFF_SRC.includes(`"${d.classicName}"`), `classic difficulty name ${d.classicName} not found`);
}

const enums = {
  types: byEnumValue(ITEM_TYPES, 'ITEM_', k => TYPE_NAMES[k]),
  locs: byEnumValue(ITEM_LOCS, 'EL_', k => LOC_NAMES[k]),
  codes: byEnumValue(ITEM_CODES, 'IC_', k => CODE_NAMES[k]),
  specNames: SPEC_NAMES,
  specBits: Object.fromEntries(Object.keys(SPEC_NAMES).map(k => [k, IS[k]])),
  magics: byEnumValue(MAGIC_CODES, 'MC_', k => magicName(k)),
  spells: byEnumValue(PS, 'PS_', k => spellName(k)),
  effects: AE_USE,
};
assert(enums.types.length === 6 && enums.types.every(Boolean), 'ITEM_TYPE enum array is incomplete');
assert(enums.locs.length === 12 && enums.locs.slice(1).every(Boolean), 'EQUIPPED_LOCATION enum array is incomplete');
assert(enums.codes.length === 24 && enums.codes.every(Boolean), 'ITEM_CODE enum array is incomplete');
assert(enums.magics.length === 64 && enums.magics.every(Boolean), 'MAGIC_CODE enum array is incomplete');
assert(enums.spells.length > 40 && enums.spells.every(Boolean), 'PLAYER_SPELL enum array is incomplete');
const constants = {
  chanceMagicBase,
  chanceUniqueMob,
  chanceUniqueBoss,
  itemGenVersion,
  magicFindUniqueDiv,
  griswoldOffsets,
  griswoldSlots: griswoldOffsets.length,
  oilQuality,
};

/* ====================================================================== */
/* output                                                                  */
/* ====================================================================== */
const out = { version: VERSION, difficulties: DIFFICULTIES, const: constants, enums, items, monsters, affixes, uniques };
const json = JSON.stringify(out);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, json + '\n');
const kb = (Buffer.byteLength(json) / 1024).toFixed(0);
console.log(`build-items: v${VERSION}`);
console.log(`  items    : ${items.length} (TH4-only ${modeCount[0]}, Classic-only ${modeCount[1]}, both ${modeCount[2]}; chance 0=${chanceCount[0]} 1=${chanceCount[1]} 2=${chanceCount[2]}; ${effectRowCount} rows carry ${baseEffectTotal} built-in effects; ${items.filter(i => i.ma).length} with melee absorb)`);
console.log(`  monsters : ${monsters.length} (valid TH4=${monsters.filter(m => m.valid & 1).length}, Classic=${monsters.filter(m => m.valid & 2).length})`);
console.log(`  affixes  : ${affixes.length} (${prefixCount} prefixes + ${suffixCount} suffixes; quality ${Math.min(...qs)}..${Math.max(...qs)})`);
console.log(`  uniques  : ${uniques.length} (uniqId 0..${uniques[uniques.length - 1].id}; ${uniqueLines.size} uniqLine values; quality ${Math.min(...uniqueQs)}..${Math.max(...uniqueQs)}; ${uniqueEffects} effect rows)`);
console.log(`  constants: ChanceMagicBase=${chanceMagicBase} ChanceUniqueMob=${chanceUniqueMob} ChanceUniqueBoss=${chanceUniqueBoss} (gen v${itemGenVersion}) MFUniqueDiv=${magicFindUniqueDiv}`);
console.log(`  wrote ${path.relative(process.cwd(), OUT)} (${kb} KB)`);
