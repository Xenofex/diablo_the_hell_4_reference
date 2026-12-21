#!/usr/bin/env node
/**
 * build-data.mjs — parses Diablo: The Hell 4 C++ source into src/data/perks.json.
 *
 * Usage:
 *   node scripts/build-data.mjs --src <path to TH4 source dir (contains PerksData.cpp, SynergyData.cpp, Perks.cpp, Traits.cpp)>
 *                               [--out src/data/perks.json] [--version 0.774]
 *
 * Source: https://github.com/roboserg/the-hell-4-src (branch `upstream` = pristine TH4, currently v0.774).
 * The script is a plain text parser (no C++ compiler, no eval of source):
 *   PerksData.cpp   -> Perk Perks[PERKS_COUNT] (perk ranks) + PerksPanelOrder (categories/order)
 *   SynergyData.cpp -> Perk SynergyPerks[] (synergy ranks)
 *   Perks.cpp       -> PerkAvailable() switch (trait / game-changer / mode availability rules)
 *   Traits.cpp      -> GetTraitName / Benefit / Penalty / GetRequiredClassMaskForTrait
 *   GameChangers.cpp -> GC_Names_InfoWindow / GC_Descriptions_InfoWindow (name, category tag, text)
 *                       + ResetGameChangerButtons() (when each GC can be picked at creation)
 *   enums.h         -> GAME_CHANGER enum ids (optional; falls back to GC_<n>)
 *   Spells.cpp      -> Spell Spells[] table (name, element, mana, RequiredMagic/RequiredClvl, RequiredClassMask, book data …)
 *   Missile.cpp     -> GetDamageOfPlayerSpell() switch (min/max damage formula per spell, Classic and class variants)
 *   SpellPanel.cpp  -> DrawSpellBook() spell book description texts, per-second / healing / special readouts, ranges;
 *                       LearnedSpells() innate slot-0 class skill
 *   th2_proposals.cpp -> FullPlayerClasses[] (per-subclass start/max stats and starting gear)
 *   BaseItems.cpp   -> BaseItemsData[] (base item id -> item name, for the starting gear)
 *   thehell4.rc     -> class / subclass description strings
 *   Item.cpp        -> CalcCharParams() base-damage chain (symbolic execution per class -> weapon cases)
 *   Player.cpp      -> LimitPlayerParams() class chain (symbolic execution -> base life / mana lines)
 * Cooldowns and the class combat / Fury / notes / weapon-order tables are transcribed constants below.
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
const OUT = arg('out', path.join(__dirname, '..', 'src', 'data', 'perks.json'));
const VERSION = arg('version', '0.774');

function findSource(...names) {
  for (const n of names) {
    const p = path.join(SRC, n);
    if (fs.existsSync(p)) return p;
  }
  console.error(`Source file not found in ${SRC}: tried ${names.join(', ')}`);
  process.exit(1);
}
const F_PERKS = findSource('PerksData.cpp', 'PerksData_upstream.cpp');
const F_SYN = findSource('SynergyData.cpp', 'SynergyData_upstream.cpp');
const F_AVAIL = findSource('Perks.cpp', 'Perks_upstream.cpp');
const F_TRAITS = findSource('Traits.cpp', 'Traits_upstream.cpp');
const F_GCS = findSource('GameChangers.cpp', 'GameChangers_upstream.cpp');
const F_ENUMS = ['enums.h', 'enums_upstream.h'].map(n => path.join(SRC, n)).find(p => fs.existsSync(p)) || null;
const F_SPELLS = findSource('Spells.cpp', 'Spells_upstream.cpp');
const F_MISSILE = findSource('Missile.cpp', 'Missile_upstream.cpp');
const F_SPELLPANEL = findSource('SpellPanel.cpp', 'SpellPanel_upstream.cpp');
const F_TH2 = findSource('th2_proposals.cpp', 'th2_proposals_upstream.cpp');
const F_ITEM = findSource('Item.cpp', 'Item_upstream.cpp');
const F_PLAYER = findSource('Player.cpp', 'Player_upstream.cpp');
const F_BASEITEMS = findSource('BaseItems.cpp', 'BaseItems_upstream.cpp');
const F_RC = findSource('thehell4.rc', 'thehell4_upstream.rc');

/* ====================================================================== */
/* Generic C++-literal helpers                                             */
/* ====================================================================== */
function stripComments(s) {
  let out = '', i = 0, inStr = false;
  while (i < s.length) {
    const c = s[i], n = s[i + 1];
    if (inStr) { out += c; if (c === '\\') { out += s[i + 1] || ''; i += 2; continue; } if (c === '"') inStr = false; i++; continue; }
    if (c === '"') { inStr = true; out += c; i++; continue; }
    if (c === '/' && n === '/') { while (i < s.length && s[i] !== '\n') i++; continue; }
    if (c === '/' && n === '*') { i += 2; while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) i++; i += 2; out += ' '; continue; }
    out += c; i++;
  }
  return out;
}
function findMatch(s, openIdx) {
  let depth = 0, inStr = false;
  for (let i = openIdx; i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (c === '\\') { i++; continue; } if (c === '"') inStr = false; continue; }
    if (c === '"') { inStr = true; continue; }
    if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) return i; }
  }
  return -1;
}
function splitTop(s, sep = ',') {
  const parts = []; let depth = 0, inStr = false, cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) { cur += c; if (c === '\\') { cur += s[i + 1] || ''; i++; continue; } if (c === '"') inStr = false; continue; }
    if (c === '"') { inStr = true; cur += c; continue; }
    if (c === '{' || c === '(') depth++; else if (c === '}' || c === ')') depth--;
    if (c === sep && depth === 0) { parts.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim() !== '') parts.push(cur.trim());
  return parts;
}
function parseStrings(block) {
  const res = []; const re = /"((?:[^"\\]|\\.)*)"/g; let m;
  while ((m = re.exec(block))) res.push(m[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\'));
  return res;
}
const stripOuterBraces = s => { s = (s || '').trim(); return s[0] === '{' && s[s.length - 1] === '}' ? s.slice(1, -1) : s; };
const titleCase = s => s.replace(/\b\w/g, c => c.toUpperCase());

/* ====================================================================== */
/* Class table + class-mask expression evaluator                          */
/* ====================================================================== */
const CLASSES = ['Warrior', 'Inquisitor', 'Guardian', 'Templar', 'Archer', 'Scout', 'Sharpshooter', 'Trapper', 'Mage', 'Elementalist', 'Demonologist', 'Necromancer', 'Beastmaster', 'Warlock', 'Monk', 'Kensei', 'Shugoki', 'Shinobi', 'Rogue', 'Assassin', 'Iron Maiden', 'Bombardier', 'Gladiatrix', 'Savage', 'Berserker', 'Executioner', 'Thraex', 'Murmillo', 'Dimachaerus', 'Secutor', 'Druid'];
const BITS = {};
CLASSES.forEach((n, i) => { BITS['IPCM_' + n.toUpperCase().replace(/ /g, '_')] = (1 << i) >>> 0; });
const or = names => names.reduce((a, n) => (a | BITS['IPCM_' + n]) >>> 0, 0);
BITS.IPCM_ANY_WARRIOR = or(['WARRIOR', 'INQUISITOR', 'GUARDIAN', 'TEMPLAR']);
BITS.IPCM_ANY_ARCHER = or(['ARCHER', 'SCOUT', 'SHARPSHOOTER', 'TRAPPER']);
BITS.IPCM_ANY_SUMMONER = or(['DEMONOLOGIST', 'NECROMANCER', 'BEASTMASTER']);
BITS.IPCM_ANY_MAGE = or(['MAGE', 'ELEMENTALIST', 'DEMONOLOGIST', 'NECROMANCER', 'BEASTMASTER', 'WARLOCK']);
BITS.IPCM_ANY_MONK = or(['MONK', 'KENSEI', 'SHUGOKI', 'SHINOBI']);
BITS.IPCM_ANY_ROGUE = or(['ROGUE', 'ASSASSIN', 'IRON_MAIDEN', 'BOMBARDIER', 'GLADIATRIX']);
BITS.IPCM_ANY_GLADIATOR = or(['THRAEX', 'MURMILLO', 'DIMACHAERUS', 'SECUTOR']);
BITS.IPCM_ANY_EXILE = or(['EXECUTIONER', 'THRAEX', 'MURMILLO', 'DIMACHAERUS', 'SECUTOR']);
BITS.IPCM_ANY_SAVAGE = or(['SAVAGE', 'BERSERKER', 'EXECUTIONER', 'THRAEX', 'MURMILLO', 'DIMACHAERUS', 'SECUTOR', 'DRUID']);
BITS.IPCM_ALL_CLASSES = 0xFFFFFFFF;
BITS.IPCM_NONE = 0;
function evalMask(expr) {
  const toks = expr.match(/IPCM_[A-Z_]+|[&|~()]/g) || [];
  if (!toks.length) return null;
  let pos = 0;
  const parseOr = () => { let v = parseAnd(); while (toks[pos] === '|') { pos++; v = (v | parseAnd()) >>> 0; } return v; };
  const parseAnd = () => { let v = parseUn(); while (toks[pos] === '&') { pos++; v = (v & parseUn()) >>> 0; } return v; };
  const parseUn = () => {
    if (toks[pos] === '~') { pos++; return (~parseUn()) >>> 0; }
    if (toks[pos] === '(') { pos++; const v = parseOr(); if (toks[pos] === ')') pos++; return v; }
    const name = toks[pos++];
    if (!(name in BITS)) throw new Error(`unknown mask token ${name} in ${expr}`);
    return BITS[name] >>> 0;
  };
  const v = parseOr() & 0x7FFFFFFF;
  if (pos !== toks.length) throw new Error(`unparsed mask tokens in ${expr}`);
  return v;
}

/* ====================================================================== */
/* Perk / synergy rank tables                                             */
/* ====================================================================== */
function parseRankArray(file, marker) {
  const clean = stripComments(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  const start = clean.indexOf(marker);
  if (start < 0) throw new Error(`marker not found in ${file}: ${marker}`);
  const open = clean.indexOf('{', start);
  const close = findMatch(clean, open);
  const body = clean.slice(open + 1, close);
  const parts = []; let depth = 0, inStr = false, cur = '';
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (inStr) { cur += c; if (c === '\\') { cur += body[i + 1] || ''; i++; continue; } if (c === '"') inStr = false; continue; }
    if (c === '"') { inStr = true; cur += c; continue; }
    if (c === '{') depth++; else if (c === '}') depth--;
    if (c === ',' && depth === 0) { if (cur.trim()) parts.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim()) parts.push(cur.trim());
  const result = [];
  for (const p of parts) {
    const fields = splitTop(stripOuterBraces(p), ',');
    const id = fields[0];
    if (!/^(PERK|SYNERGY|SYMP)_/.test(id)) continue;
    const descLines = parseStrings(fields[1] || []);
    const name = parseStrings(fields[2] || [])[0] || '';
    const ranksBlock = stripOuterBraces(fields[3] || '');
    const rankParts = []; depth = 0; cur = '';
    for (let i = 0; i < ranksBlock.length; i++) {
      const c = ranksBlock[i];
      if (c === '{') { if (depth === 0) { cur = ''; depth = 1; continue; } depth++; }
      else if (c === '}') { depth--; if (depth === 0) { rankParts.push(cur); continue; } }
      if (depth > 0) cur += c;
    }
    const ranks = [];
    for (const rp of rankParts) {
      const f = splitTop(rp, ',');
      const clvl = parseInt(f[0], 10);
      const mask = evalMask(f[1]);
      const pr = splitTop(stripOuterBraces(f[2] || ''), ',').filter(Boolean);
      const sr = splitTop(stripOuterBraces(f[3] || ''), ',').filter(Boolean);
      const perkReq = [], spellReq = [];
      for (let i = 0; i < pr.length; i += 2) perkReq.push(pr[i], parseInt(pr[i + 1], 10));
      for (let i = 0; i < sr.length; i += 2) spellReq.push(sr[i], parseInt(sr[i + 1], 10));
      const s = parseInt(f[4] || '0', 10), d = parseInt(f[5] || '0', 10), m = parseInt(f[6] || '0', 10), v = parseInt(f[7] || '0', 10);
      const values = [];
      for (const vf of f.slice(8)) {
        if (vf.trim().startsWith('{')) values.push(...splitTop(stripOuterBraces(vf), ',').map(x => parseInt(x, 10)));
        else values.push(parseInt(vf, 10));
      }
      ranks.push({ clvl, mask, perkReq, spellReq, s, d, m, v, values });
    }
    result.push({ id, name, descLines, ranks });
  }
  return result;
}

/* ====================================================================== */
/* PerkAvailable() switch -> human-readable availability strings          */
/* ====================================================================== */
const TRAIT_SPECIAL = { Sisyphean: 'Sisyphean Task', FearTheReaper: 'Fear the Reaper', BendTheRules: 'Bend the Rules', ThickSkinned: 'Thick Skinned', CrossbowTraining: 'Crossbow Training', OldHabit: 'Old Habit', BigFrame: 'Big Frame', BreakerOfStones: 'Breaker of Stones', HeavyHanded: 'Heavy Handed', Black_Witchery: 'Black Witchery', DarkPact: 'Dark Pact', GrimDeal: 'Grim Deal', TwoTowers: 'Two Towers', HolyAura: 'Holy Aura', RatelHide: 'Ratel Hide' };
/** GAME_CHANGER enum id -> display name; filled from GameChangers.cpp before availability rules are rendered */
let GC_NAMES = {};
const PFC_NAMES = ['PFC_WARRIOR', 'PFC_INQUISITOR', 'PFC_GUARDIAN', 'PFC_TEMPLAR', 'PFC_ARCHER', 'PFC_SCOUT', 'PFC_SHARPSHOOTER', 'PFC_TRAPPER', 'PFC_MAGE', 'PFC_ELEMENTALIST', 'PFC_DEMONOLOGIST', 'PFC_NECROMANCER', 'PFC_BEASTMASTER', 'PFC_WARLOCK', 'PFC_MONK', 'PFC_KENSEI', 'PFC_SHUGOKI', 'PFC_SHINOBI', 'PFC_ROGUE', 'PFC_ASSASSIN', 'PFC_IRON_MAIDEN', 'PFC_BOMBARDIER', 'PFC_GLADIATRIX', 'PFC_SAVAGE', 'PFC_BERSERKER', 'PFC_EXECUTIONER', 'PFC_THRAEX', 'PFC_MURMILLO', 'PFC_DIMACHAERUS', 'PFC_SECUTOR', 'PFC_DRUID'];
const CLASS_IDX = Object.fromEntries(PFC_NAMES.map((n, i) => [n, i]));
const prettyIdent = s => s.replace(/^TraitId::/, '').replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\b\w/g, c => c.toUpperCase()).replace(/\s+/g, ' ').trim();
/** parsed Traits.cpp table (assigned before availability rendering so trait names come from the source) */
let PARSED_TRAITS = {};
const traitName = t => (PARSED_TRAITS[t] && PARSED_TRAITS[t].name) || TRAIT_SPECIAL[t] || prettyIdent(t);
const gcName = g => GC_NAMES[g] || prettyIdent(g.replace(/^GC_\d+_/, '').toLowerCase());
const modeName = g => g.replace(/^GM_/, '').replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
const titleWords = s => s.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
const classLabel = pc => titleWords(pc.replace(/^PC_\d+_/, ''));
const subclassLabel = psc => {
  const parts = psc.replace(/^PSC_/, '').split('_');
  const base = parts[0], sub = parts.slice(1).join('_');
  return sub && sub !== base ? titleWords(base) + ' ' + titleWords(sub) : titleWords(base);
};
const listOr = xs => (xs.length > 1 ? xs.slice(0, -1).join(', ') + ' or ' + xs[xs.length - 1] : xs[0]);

function renderAtom(raw) {
  raw = raw.replace(/\s+/g, ' ').trim();
  let m;
  if ((m = raw.match(/^\(?\s*HasTrait \( playerIndex , (.+?) \)\s*\)?$/))) {
    const ts = [...m[1].matchAll(/TraitId::(\w+)/g)].map(x => traitName(x[1]));
    return 'trait ' + ts.join(' or ');
  }
  if ((m = raw.match(/^has \( NewSaveInfo\s*\.\s*Traits , (.+?) \)$/))) {
    const ts = [...m[1].matchAll(/TraitId::(\w+)/g)].map(x => traitName(x[1]));
    return 'trait ' + ts.join(' or ');
  }
  if ((m = raw.match(/^is \( (?:NewSaveInfo\s*\.\s*)?GameMode , (.+?) \)$/))) {
    const ms = [...m[1].matchAll(/GM_\w+/g)].map(x => modeName(x[0]));
    return 'game mode ' + listOr(ms);
  }
  if ((m = raw.match(/^\(?\s*(?:player|NewSaveInfo)\s*\.\s*[Gg]ameChanger\s*&\s*BIT\s*\(\s*(GC_\w+)\s*\)\s*\)?$/))) return 'game changer ' + gcName(m[1]);
  if (/^MaxCountOfPlayersInGame == 1$/.test(raw)) return 'single-player';
  if (/^MaxCountOfPlayersInGame (!=|>|>=) 1$/.test(raw)) return 'multiplayer';
  if ((m = raw.match(/^(?:NewSaveInfo\s*\.\s*)?GameMode != (GM_\w+)$/))) return 'not ' + modeName(m[1]) + ' mode';
  if ((m = raw.match(/^(?:NewSaveInfo\s*\.\s*)?GameMode == (GM_\w+)$/))) return modeName(m[1]) + ' mode';
  if ((m = raw.match(/^player\s*\.\s*fullClassId == (PFC_\w+)$/))) return (CLASSES[CLASS_IDX[m[1]]] || m[1]) + ' only';
  if ((m = raw.match(/^player\s*\.\s*fullClassId != (PFC_\w+)$/))) return 'not ' + (CLASSES[CLASS_IDX[m[1]]] || m[1]);
  if ((m = raw.match(/^player\s*\.\s*ClassID == PC_\d+_(\w+)$/))) return prettyIdent(m[1]) + ' class only';
  if ((m = raw.match(/^player\s*\.\s*ClassID != PC_\d+_(\w+)$/))) return 'not ' + prettyIdent(m[1]) + ' class';
  if ((m = raw.match(/^NewSaveInfo\s*\.\s*Class == (PC_\w+)$/))) return classLabel(m[1]) + ' class';
  if ((m = raw.match(/^NewSaveInfo\s*\.\s*SubClass == (PSC_\w+)$/))) return subclassLabel(m[1]);
  if ((m = raw.match(/^is \( NewSaveInfo\s*\.\s*Class , (.+?) \)$/))) {
    return 'class ' + listOr([...m[1].matchAll(/PC_\w+/g)].map(x => classLabel(x[0])));
  }
  if (/^GameModeType \( \) == GAME_MODE_TYPE\s*::\s*NORMAL$/.test(raw)) return 'standard game mode type';
  return raw;
}
/** Recursive-descent parser for the C++ boolean expressions in PerkAvailable() / ResetGameChangerButtons() */
function parseCond(expr) {
  const toks = expr.match(/&&|\|\||!=|==|>=|<=|[!()&,<>]|[A-Za-z_][A-Za-z0-9_:.]*|\d+/g) || [];
  let pos = 0;
  const peek = () => toks[pos];
  function parseOr() { const parts = [parseAnd()]; while (peek() === '||') { pos++; parts.push(parseAnd()); } return parts.length === 1 ? parts[0] : { t: 'or', c: parts }; }
  function parseAnd() { const parts = [parseUn()]; while (peek() === '&&') { pos++; parts.push(parseUn()); } return parts.length === 1 ? parts[0] : { t: 'and', c: parts }; }
  function parseUn() {
    if (peek() === '!') { pos++; return { t: 'not', c: parseUn() }; }
    if (peek() === '(') { pos++; const e = parseOr(); if (peek() !== ')') throw new Error('unbalanced ( in: ' + expr); pos++; return e; }
    let raw = '', depth = 0;
    while (pos < toks.length) {
      const t = toks[pos];
      if (depth === 0 && (t === '&&' || t === '||' || t === ')' || t === ',')) break;
      if (t === '(') depth++; else if (t === ')') depth--;
      raw += (raw ? ' ' : '') + t; pos++;
    }
    if (!raw) throw new Error('empty atom in: ' + expr);
    return { t: 'atom', raw };
  }
  const ast = parseOr();
  if (pos !== toks.length) throw new Error('unparsed token "' + toks[pos] + '" in: ' + expr);
  return ast;
}
function renderAst(n, parentPrec = 0, topLevel = true) {
  const prec = { or: 1, and: 2, not: 3, atom: 4 }[n.t];
  let s;
  if (n.t === 'or') s = n.c.map(c => renderAst(c, 1, false)).join(' or ');
  else if (n.t === 'and') s = n.c.map(c => renderAst(c, 2, false)).join(topLevel ? '; ' : ' and ');
  else if (n.t === 'not') { const inner = n.c; s = 'not ' + (inner.t === 'and' || inner.t === 'or' ? '(' + renderAst(inner, 0, false).replace(/; /g, ' and ') + ')' : renderAst(inner, 3, false)); }
  else s = renderAtom(n.raw);
  return prec < parentPrec ? '(' + s + ')' : s;
}
const CLASS_ATOM = /^NewSaveInfo\s*\.\s*Class == (PC_\w+)$/;
const SUBCLASS_ATOM = /^NewSaveInfo\s*\.\s*SubClass == (PSC_\w+)$/;
/** Game-changer selection rules: same as renderAst, but flattens nested ANDs and merges "Class == PC_x" + "SubClass == PSC_x_y" into "X Y" */
function renderGcAst(n, parentPrec = 0, topLevel = true) {
  const prec = { or: 1, and: 2, not: 3, atom: 4 }[n.t];
  let s;
  if (n.t === 'or') s = n.c.map(c => renderGcAst(c, 1, false)).join(' or ');
  else if (n.t === 'and') {
    const flat = [];
    for (const c of n.c) { if (c.t === 'and') flat.push(...c.c); else flat.push(c); }
    const parts = [];
    for (let i = 0; i < flat.length; i++) {
      const a = flat[i], b = flat[i + 1];
      const ma = a.t === 'atom' && a.raw.match(CLASS_ATOM);
      const mb = b && b.t === 'atom' && b.raw.match(SUBCLASS_ATOM);
      if (ma && mb) { parts.push(subclassLabel(mb[1])); i++; continue; }
      parts.push(renderGcAst(a, 2, false));
    }
    s = parts.join(topLevel ? '; ' : ' and ');
  } else if (n.t === 'not') {
    const inner = n.c;
    const r = renderGcAst(inner, 0, false);
    s = 'not ' + (inner.t !== 'atom' && / and | or /.test(r) ? '(' + r + ')' : r);
  } else s = renderAtom(n.raw);
  return prec < parentPrec ? '(' + s + ')' : s;
}
/** TraitId / GC enum references in a condition AST (with negation polarity) */
function collectRefs(ast, out = { traits: [], gcs: [], gcReq: [], gcBan: [] }, neg = false) {
  if (!ast) return out;
  if (ast.t === 'not') { collectRefs(ast.c, out, !neg); return out; }
  if (ast.t === 'and' || ast.t === 'or') { for (const c of ast.c) collectRefs(c, out, neg); return out; }
  const raw = ast.raw || '';
  for (const m of raw.matchAll(/TraitId::(\w+)/g)) if (!out.traits.includes(m[1])) out.traits.push(m[1]);
  for (const m of raw.matchAll(/\bGC_\w+\b/g)) {
    if (!out.gcs.includes(m[0])) out.gcs.push(m[0]);
    const key = neg ? 'gcBan' : 'gcReq';
    if (!out[key].includes(m[0])) out[key].push(m[0]);
  }
  return out;
}
function parseAvailability() {
  const clean = stripComments(fs.readFileSync(F_AVAIL, 'utf8').replace(/^\uFEFF/, ''));
  const si = clean.indexOf('bool PerkAvailable(');
  const sw = clean.indexOf('switch( perkIndex )', si);
  if (si < 0 || sw < 0) throw new Error('PerkAvailable switch not found in ' + F_AVAIL);
  const bo = clean.indexOf('{', sw), bc = findMatch(clean, bo);
  const body = clean.slice(bo + 1, bc);
  const re = /case\s+([A-Z_][A-Z0-9_]*)\s*:|available\s*=\s*([^;]+);/g;
  const map = {}; const pending = []; let m;
  while ((m = re.exec(body))) {
    if (m[1] !== undefined) pending.push(m[1]);
    else { const expr = m[2].trim(); for (const id of pending) map[id] = expr; pending.length = 0; }
  }
  return map;
}

/* ====================================================================== */
/* Traits.cpp                                                             */
/* ====================================================================== */
function parseTraits() {
  const clean = stripComments(fs.readFileSync(F_TRAITS, 'utf8').replace(/^\uFEFF/, ''));
  function fnBody(name) {
    const i = clean.indexOf(name); if (i < 0) return '';
    const ob = clean.indexOf('{', i); let d = 0;
    for (let k = ob; k < clean.length; k++) { if (clean[k] === '{') d++; else if (clean[k] === '}') { d--; if (d === 0) return clean.slice(ob + 1, k); } }
    return '';
  }
  function parseReturns(body) {
    const map = {}; const re = /case\s+TraitId::(\w+)\s*:\s*return\s+("(?:[^"\\]|\\.)*"|[^;]+);/g; let m;
    while ((m = re.exec(body))) map[m[1]] = m[2].trim();
    return map;
  }
  const unq = x => (x && x.startsWith('"') ? x.slice(1, -1).replace(/\\"/g, '"') : x);
  const names = parseReturns(fnBody('GetTraitName'));
  const benefits = parseReturns(fnBody('GetTraitBenefitDescription'));
  const penalties = parseReturns(fnBody('GetTraitPenaltyDescription'));
  const masks = parseReturns(fnBody('GetRequiredClassMaskForTrait'));
  const out = {};
  for (const id of Object.keys(names)) {
    let mask = null;
    try { mask = masks[id] ? evalMask(masks[id]) : null; } catch { mask = null; }
    out[id] = { id, name: unq(names[id]), benefit: unq(benefits[id]) || '', penalty: unq(penalties[id]) || '', mask };
  }
  return out;
}

/* ====================================================================== */
/* GameChangers.cpp                                                       */
/* ====================================================================== */
const GC_TAGS = new Set(['Alters playstyle', 'Makes game easier', 'Makes game harder', 'Adds challenge', 'Cosmetic change', 'Makes you a vampire', 'You are infected']);
function parseGameChangers() {
  const clean = stripComments(fs.readFileSync(F_GCS, 'utf8').replace(/^\uFEFF/, ''));
  // C string literal starting at src[pos] === '"' — handles \n escapes, \" and backslash-newline splicing
  function readCString(src, pos) {
    let out = ''; let i = pos + 1;
    while (i < src.length) {
      const c = src[i];
      if (c === '\\') {
        const n = src[i + 1];
        if (n === '\n') { i += 2; continue; }
        if (n === '\r' && src[i + 2] === '\n') { i += 3; continue; }
        if (n === 'n') { out += '\n'; i += 2; continue; }
        if (n === 't') { out += '\t'; i += 2; continue; }
        if (n === '"') { out += '"'; i += 2; continue; }
        if (n === '\\') { out += '\\'; i += 2; continue; }
        out += n || ''; i += 2; continue;
      }
      if (c === '"') return { str: out, next: i + 1 };
      out += c; i++;
    }
    throw new Error('GameChangers.cpp: unterminated C string literal');
  }
  function stringArray(marker) {
    const start = clean.indexOf(marker);
    if (start < 0) throw new Error(`GameChangers.cpp: ${marker} not found`);
    const ob = clean.indexOf('{', start);
    const cb = findMatch(clean, ob);
    if (cb < 0) throw new Error(`GameChangers.cpp: unbalanced braces in ${marker}`);
    const body = clean.slice(ob + 1, cb);
    const arr = []; let p = 0;
    while (p < body.length) {
      while (p < body.length && /[\s,]/.test(body[p])) p++;
      if (p >= body.length) break;
      if (body[p] !== '"') throw new Error(`GameChangers.cpp: unexpected "${body.slice(p, p + 24)}" in ${marker}`);
      const { str, next } = readCString(body, p); arr.push(str); p = next;
    }
    return arr;
  }
  const names = stringArray('GC_Names_InfoWindow');
  const descs = stringArray('GC_Descriptions_InfoWindow');
  if (names.length !== descs.length) throw new Error(`GameChangers.cpp: ${names.length} names vs ${descs.length} descriptions`);
  // enum GAME_CHANGER ids from enums.h (optional; the array index is the enum value)
  let enumIds = null;
  if (F_ENUMS) {
    const eclean = stripComments(fs.readFileSync(F_ENUMS, 'utf8').replace(/^\uFEFF/, ''));
    const ei = eclean.search(/enum\s+GAME_CHANGER\b/);
    if (ei >= 0) {
      const eo = eclean.indexOf('{', ei), ec = findMatch(eclean, eo);
      enumIds = [...eclean.slice(eo + 1, ec).matchAll(/\bGC_\w+\b/g)].map(m => m[0]).filter(x => x !== 'GC_COUNT');
    }
  }
  // GC names first: availability rendering (and the selection rules of other GCs) refer to them
  GC_NAMES = {};
  for (let k = 1; k < names.length; k++) GC_NAMES[(enumIds && enumIds[k]) || `GC_${k}`] = names[k];

  // Selection rules: ResetGameChangerButtons() — collect every GameChangersAvailableList.emplace_back(GC_x)
  // together with the enclosing `if (...)` conditions along its path.
  const fnIdx = clean.indexOf('void __fastcall ResetGameChangerButtons');
  if (fnIdx < 0) throw new Error('GameChangers.cpp: ResetGameChangerButtons not found');
  const fob = clean.indexOf('{', fnIdx), fcb = findMatch(clean, fob);
  const fnBody = clean.slice(fob + 1, fcb);
  const records = new Map(); // gc id -> array of statements; each statement = array of enclosing conditions
  function record(gcId, condList) {
    if (!records.has(gcId)) records.set(gcId, []);
    records.get(gcId).push(condList);
  }
  const emplaceRe = /GameChangersAvailableList\.emplace_back\(\s*(GC_\w+)\s*\)/g;
  function scan(text, condList) {
    let i = 0;
    while (i < text.length) {
      while (i < text.length && /\s/.test(text[i])) i++;
      if (i >= text.length) break;
      if (text.startsWith('if', i) && !/[A-Za-z0-9_]/.test(text[i + 2] || '')) {
        const p0 = text.indexOf('(', i); let d = 0, p1 = p0;
        for (; p1 < text.length; p1++) { if (text[p1] === '(') d++; else if (text[p1] === ')') { d--; if (d === 0) break; } }
        const cond = text.slice(p0 + 1, p1);
        let j = p1 + 1; while (j < text.length && /\s/.test(text[j])) j++;
        if (text[j] === '{') {
          const b0 = j; let bd = 0, b1 = b0;
          for (; b1 < text.length; b1++) { if (text[b1] === '{') bd++; else if (text[b1] === '}') { bd--; if (bd === 0) break; } }
          scan(text.slice(b0 + 1, b1), [...condList, cond]);
          i = b1 + 1;
        } else {
          const semi = text.indexOf(';', j); const stmt = text.slice(j, semi < 0 ? text.length : semi + 1);
          for (const m of stmt.matchAll(emplaceRe)) record(m[1], [...condList, cond]);
          i = semi < 0 ? text.length : semi + 1;
        }
        continue;
      }
      const semi = text.indexOf(';', i);
      const chunk = text.slice(i, semi < 0 ? text.length : semi + 1);
      for (const m of chunk.matchAll(emplaceRe)) record(m[1], condList);
      i = semi < 0 ? text.length : semi + 1;
    }
  }
  scan(fnBody, []);

  const list = [];
  for (let k = 1; k < names.length; k++) {
    const id = (enumIds && enumIds[k]) || `GC_${k}`;
    const parts = descs[k].split(/\n{2,}/).map(x => x.trim()).filter(Boolean);
    let tag = ''; let bodyParts = parts.slice(1);
    if (bodyParts.length && GC_TAGS.has(bodyParts[0])) { tag = bodyParts[0]; bodyParts = bodyParts.slice(1); }
    const desc = bodyParts.join('\n\n');
    const stmts = (records.get(id) || []).filter(c => c.length > 0);
    const refs = { traits: [], gcs: [], gcReq: [], gcBan: [] };
    let avail = '';
    if (stmts.length) {
      const wrap = list => '(' + list.map(c => '(' + c + ')').join(' && ') + ')';
      const ast = parseCond(stmts.map(wrap).join(' || '));
      avail = renderGcAst(ast, 0, true);
      collectRefs(ast, refs);
    }
    list.push({ id, n: k, name: names[k], tag, desc, avail, traits: refs.traits, gcs: refs.gcs });
  }
  return list;
}

/* ====================================================================== */
/* Spells.cpp + Missile.cpp + SpellPanel.cpp -> spells[]                  */
/* ====================================================================== */
const EL_NAMES = { ET_NONE: 'None', ET_0_PHYSICAL: 'Physical', ET_1_FIRE: 'Fire', ET_2_LIGHTNING: 'Lightning', ET_3_ARCAN: 'Arcane', ET_4_ACID: 'Acid', ET_5_HOLY: 'Holy', ET_6_COLD: 'Cold' };
const pfcLabel = pfc => CLASSES[CLASS_IDX[pfc]] || titleWords(pfc.replace(/^PFC_/, ''));
/** display names used inside translated formulas (Perk(X), Synergy(X), trait X); filled by parseSpells() */
let SPELL_NAME_MAPS = { perkNames: {}, synergyNames: {}, traitNames: {} };

/** tiny safe integer-expression evaluator for arithmetic fields like `2501+168` (no eval of source) */
function evalIntExpr(expr) {
  let pos = 0; const s = String(expr).replace(/\s+/g, '');
  const parseExpr = () => { let v = parseTerm(); while (s[pos] === '+' || s[pos] === '-') { const op = s[pos++]; const r = parseTerm(); v = op === '+' ? v + r : v - r; } return v; };
  const parseTerm = () => { let v = parseFactor(); while (s[pos] === '*' || s[pos] === '/') { const op = s[pos++]; const r = parseFactor(); v = op === '*' ? v * r : Math.trunc(v / r); } return v; };
  const parseFactor = () => {
    if (s[pos] === '-') { pos++; return -parseFactor(); }
    if (s[pos] === '(') { pos++; const v = parseExpr(); if (s[pos] === ')') pos++; return v; }
    let j = pos; while (j < s.length && /[0-9]/.test(s[j])) j++;
    if (j === pos) throw new Error('bad int expr: ' + expr);
    const v = parseInt(s.slice(pos, j), 10); pos = j; return v;
  };
  const v = parseExpr();
  if (pos !== s.length) throw new Error('unparsed int expr: ' + expr);
  return v;
}

function cppTokens(src) {
  const out = [];
  const re = /\s+|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|0[xX][0-9a-fA-F]+|\d[\d']*|[A-Za-z_][A-Za-z0-9_]*(?:(?:\.|::|->)[A-Za-z_][A-Za-z0-9_]*|\[[A-Za-z_][A-Za-z0-9_]*\])*|==|!=|<=|>=|&&|\|\||\+=|-=|\*=|\/=|%=|\+\+|--|<<|>>|->|[{}()\[\];,:?~!%^&*+\-<>\/=|]/g;
  let m;
  while ((m = re.exec(src))) { const t = m[0]; if (/^\s+$/.test(t)) continue; out.push(t); }
  return out;
}

/** Spell Spells[] table (Spells.cpp) — 25 columns, see the column comment above the array */
function parseSpellTable() {
  const clean = stripComments(fs.readFileSync(F_SPELLS, 'utf8').replace(/^\uFEFF/, ''));
  const marker = clean.indexOf('Spell Spells[]');
  if (marker < 0) throw new Error('Spell Spells[] not found in Spells.cpp');
  const ob = clean.indexOf('{', marker), cb = findMatch(clean, ob);
  const body = clean.slice(ob + 1, cb);
  const rows = [];
  let depth = 0, inStr = false, cur = '';
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (inStr) { cur += c; if (c === '\\') { cur += body[i + 1] || ''; i++; continue; } if (c === '"') inStr = false; continue; }
    if (c === '"') { inStr = true; cur += c; continue; }
    if (c === '{') { if (depth === 0) { cur = ''; depth = 1; continue; } depth++; }
    else if (c === '}') { depth--; if (depth === 0) { rows.push(cur); continue; } }
    if (depth > 0) cur += c;
  }
  const out = [];
  for (const row of rows) {
    const f = splitTop(row, ',');
    if (f.length !== 25) throw new Error(`Spells.cpp: row has ${f.length} fields (expected 25): ${row.slice(0, 80)}`);
    const id = f[0].trim();
    if (!/^PS_\d+_/.test(id) || id === 'PS_0_NONE') continue;
    out.push({
      id, n: parseInt(id.match(/^PS_(\d+)_/)[1], 10), elementId: f[2].trim(),
      mana: evalIntExpr(f[3]), name: parseStrings(f[5])[0] || '',
      bookQlvl: evalIntExpr(f[7]), itemQlvl: evalIntExpr(f[8]),
      targeted: evalIntExpr(f[9]) !== 0, town: evalIntExpr(f[10]) !== 0,
      reqMagic: evalIntExpr(f[11]), reqClvl: evalIntExpr(f[12]), maskExpr: f[13].trim(),
      manaPerLevel: evalIntExpr(f[18]), minMana: evalIntExpr(f[19]),
      minCharges: evalIntExpr(f[21]), maxCharges: evalIntExpr(f[22]),
      bookCost: evalIntExpr(f[23]),
    });
  }
  return out;
}

/* --- GetDamageOfPlayerSpell() / class formula chains: C++ statement tree -> readable formula lines --- */
const EXPR_PREC = { '||': 4, '&&': 5, '<<': 7, '>>': 7, '==': 8, '!=': 8, '<': 8, '>': 8, '<=': 8, '>=': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10 };
const IDENT_MAP = {
  'player.CurMagic': 'MAG', 'player.BaseMagic': 'MAG', 'player.CurStrength': 'STR', 'player.BaseStrength': 'STR',
  'player.CurDexterity': 'DEX', 'player.BaseDexterity': 'DEX', 'player.BaseVitality': 'VIT', 'player.CharLevel': 'clvl',
  'spellLevel': 'slvl', 'minDamage': 'min', 'maxDamage': 'max',
};
const TYPE_WORDS = new Set(['int', 'char', 'short', 'long', 'uint', 'uchar', 'ushort', 'i64', '__int64', 'bool', 'float', 'double', 'signed', 'unsigned', 'size_t']);
const C_ALT = t => (t === 'or' ? '||' : t === 'and' ? '&&' : t === 'not' ? '!' : t);

function parseExprTokens(toks) {
  toks = toks.map(C_ALT);
  let p = 0;
  const parseTernary = () => {
    const cond = parseBin(1);
    if (toks[p] === '?') { p++; const a = parseTernary(); if (toks[p] === ':') p++; const b = parseTernary(); return { t: 'tern', cond, a, b }; }
    return cond;
  };
  const parseBin = minPrec => {
    let left = parseUnary();
    while (p < toks.length) {
      const op = toks[p]; const prec = EXPR_PREC[op];
      if (prec === undefined || prec < minPrec) break;
      p++;
      const right = parseBin(prec + 1);
      if (op === '+' && left.t === 'num' && left.v === '0') { left = right; continue; }
      if ((op === '<<' || op === '>>') && right.t === 'num' && right.v === '6') continue; // fixed-point << 6 scaling
      left = { t: 'bin', op, left, right };
    }
    return left;
  };
  const parseUnary = () => {
    const t = toks[p];
    if (t === '-' || t === '+' || t === '!') { p++; return { t: 'un', op: t, e: parseUnary() }; }
    return parsePrimary();
  };
  const parsePrimary = () => {
    const t = toks[p];
    if (t === '(') {
      if (TYPE_WORDS.has(toks[p + 1]) && toks[p + 2] === ')') { p += 3; return parseUnary(); } // C cast: (int)(…)
      p++; const e = parseTernary(); if (toks[p] === ')') p++; return e;
    }
    if (/^(\d|0x)/i.test(t)) { p++; return { t: 'num', v: t.replace(/'/g, '') }; }
    p++;
    if (toks[p] === '(') {
      p++; const args = [];
      while (p < toks.length && toks[p] !== ')') { args.push(parseTernary()); if (toks[p] === ',') p++; else break; }
      if (toks[p] === ')') p++;
      return { t: 'call', name: t, args };
    }
    return { t: 'id', v: t };
  };
  const ast = parseTernary();
  if (p !== toks.length) throw new Error('unparsed expr tokens: ' + toks.join(' '));
  return ast;
}
function renderExpr(n, parentPrec = 0) {
  switch (n.t) {
    case 'num': return n.v;
    case 'id': return IDENT_MAP[n.v] || n.v;
    case 'un': { const inner = renderExpr(n.e, 100); return n.op === '!' ? '!' + inner : n.op + inner; }
    case 'tern': return '(' + renderExpr(n.cond) + ' ? ' + renderExpr(n.a) + ' : ' + renderExpr(n.b) + ')';
    case 'call': {
      if (n.name === 'HasTrait') {
        const ts = n.args.filter(a => a.t === 'id' && a.v.startsWith('TraitId::')).map(a => SPELL_NAME_MAPS.traitNames[a.v.slice(9)] || a.v.slice(9));
        return 'trait ' + listOr(ts);
      }
      if (n.name === 'PerkValue' || n.name === 'PerkPoints') {
        const id = n.args[0] && n.args[0].t === 'id' ? n.args[0].v : '';
        const label = id.startsWith('SYNERGY_')
          ? 'Synergy(' + (SPELL_NAME_MAPS.synergyNames[id] || titleWords(id.replace(/^SYNERGY_/, ''))) + ')'
          : 'Perk(' + (SPELL_NAME_MAPS.perkNames[id] || titleWords(id.replace(/^PERK_/, ''))) + ')';
        const extra = n.args.slice(1).filter(a => !(a.t === 'id' && a.v === 'playerIndex'));
        return extra.length ? label.replace(/\)$/, ', ' + extra.map(a => renderExpr(a)).join(', ') + ')') : label;
      }
      return n.name + '(' + n.args.map(a => renderExpr(a)).join(', ') + ')';
    }
    case 'bin': {
      const prec = EXPR_PREC[n.op];
      const l = renderExpr(n.left, prec);
      const r = renderExpr(n.right, prec + 1);
      const s = l + ' ' + n.op + ' ' + r;
      return prec < parentPrec ? '(' + s + ')' : s;
    }
  }
  return '?';
}

function parseCondTokens(toks) {
  toks = toks.map(C_ALT);
  let p = 0;
  const parseOr = () => { const c = [parseAnd()]; while (toks[p] === '||') { p++; c.push(parseAnd()); } return c.length === 1 ? c[0] : { t: 'or', c }; };
  const parseAnd = () => { const c = [parseNot()]; while (toks[p] === '&&') { p++; c.push(parseNot()); } return c.length === 1 ? c[0] : { t: 'and', c }; };
  const parseNot = () => { if (toks[p] === '!') { p++; return { t: 'not', c: parseNot() }; } return parsePrimary(); };
  const parsePrimary = () => {
    if (toks[p] === '(') { p++; const e = parseOr(); if (toks[p] === ')') p++; return e; }
    const atom = []; let depth = 0;
    while (p < toks.length) {
      const x = toks[p];
      if (depth === 0 && (x === '&&' || x === '||' || x === ')')) break;
      if (x === '(') depth++; else if (x === ')') depth--;
      atom.push(x); p++;
    }
    return { t: 'atom', toks: atom };
  };
  const ast = parseOr();
  if (p !== toks.length) throw new Error('unparsed cond tokens: ' + toks.join(' '));
  return ast;
}
function atomInfo(toks) {
  const s = toks.join(' ');
  if (s === 'GameMode == GM_CLASSIC') return { classic: true, text: 'Classic mode' };
  let m;
  if ((m = s.match(/^player\.fullClassId == (PFC_\w+)$/))) return { text: pfcLabel(m[1]) };
  if ((m = s.match(/^player\.fullClassId != (PFC_\w+)$/))) return { text: 'not ' + pfcLabel(m[1]) };
  if ((m = s.match(/^is \( player\.fullClassId , (.+) \)$/))) return { text: listOr([...m[1].matchAll(/PFC_\w+/g)].map(x => pfcLabel(x[0]))) };
  if ((m = s.match(/^HasTrait \( playerIndex , (.+) \)$/))) {
    const ts = [...m[1].matchAll(/TraitId::(\w+)/g)].map(x => SPELL_NAME_MAPS.traitNames[x[1]] || x[1]);
    return { text: 'trait ' + listOr(ts) };
  }
  const hand = h => (h === 'LeftHand' ? 'left hand' : 'right hand');
  const itemWord = ic => (ic === 'IC_M1_NONE' ? 'empty' : titleWords(ic.replace(/^IC_\d+_/, '')).toLowerCase());
  if ((m = s.match(/^classID == PC_(\d)_\w+$/))) return { text: CLASSES[[0, 4, 8, 14, 18, 23][+m[1]]] + ' class' };
  if ((m = s.match(/^player\.OnBodySlots\[IS_(LeftHand|RightHand)\]\.ItemCode == (IC_\w+)$/))) return { text: hand(m[1]) + ': ' + itemWord(m[2]) };
  if ((m = s.match(/^player\.OnBodySlots\[IS_(LeftHand|RightHand)\]\.ItemCode != (IC_\w+)$/))) return { text: hand(m[1]) + ': not ' + itemWord(m[2]) };
  if ((m = s.match(/^player\.OnBodySlots\[IS_(LeftHand|RightHand)\]\.EquippedLocation == (EL_\w+)$/))) {
    return { text: hand(m[1]) + ': ' + (m[2] === 'EL_2_TWO_HANDED' ? 'two-handed' : titleWords(m[2].replace(/^EL_\d+_/, '')).toLowerCase()) };
  }
  if ((m = s.match(/^player\.gameChanger & BIT \( (GC_\w+) \)$/))) return { text: 'game changer ' + gcName(m[1]) };
  return { text: s };
}
/** plug in the Classic-mode atom (`GameMode == GM_CLASSIC`), then simplify the boolean expression */
function simplifyCond(n, classicVal) {
  if (n.t === 'atom') { const a = atomInfo(n.toks); return a.classic ? { t: 'const', v: classicVal } : n; }
  if (n.t === 'not') { const c = simplifyCond(n.c, classicVal); if (c.t === 'const') return { t: 'const', v: !c.v }; if (c.t === 'not') return c.c; return { t: 'not', c }; }
  const cs = n.c.map(c => simplifyCond(c, classicVal));
  if (n.t === 'and') {
    if (cs.some(c => c.t === 'const' && !c.v)) return { t: 'const', v: false };
    const rest = cs.filter(c => !(c.t === 'const' && c.v));
    if (!rest.length) return { t: 'const', v: true };
    return rest.length === 1 ? rest[0] : { t: 'and', c: rest };
  }
  if (cs.some(c => c.t === 'const' && c.v)) return { t: 'const', v: true };
  const rest = cs.filter(c => !(c.t === 'const' && !c.v));
  if (!rest.length) return { t: 'const', v: false };
  return rest.length === 1 ? rest[0] : { t: 'or', c: rest };
}
function renderCond(n, parentPrec = 0) {
  const prec = { or: 1, and: 2, not: 3, atom: 4, const: 5 }[n.t];
  let s;
  if (n.t === 'or') s = n.c.map(c => renderCond(c, 3)).join(' or '); // parenthesise AND groups inside OR
  else if (n.t === 'and') s = n.c.map(c => renderCond(c, 2)).join(' and ');
  else if (n.t === 'not') { const inner = renderCond(n.c, 0); s = 'not ' + (n.c.t === 'or' || n.c.t === 'and' ? '(' + inner + ')' : inner); }
  else if (n.t === 'atom') s = atomInfo(n.toks).text;
  else s = String(n.v);
  return prec < parentPrec ? '(' + s + ')' : s;
}

function parseStmtList(toks) {
  let p = 0;
  function parseStmt() {
    const t = toks[p];
    if (t === undefined) return null;
    if (t === ';') { p++; return null; }
    if (t === '{') {
      p++; const body = [];
      while (p < toks.length && toks[p] !== '}') {
        const before = p; const s = parseStmt(); if (s) body.push(s);
        if (p === before) p++;
      }
      if (toks[p] === '}') p++;
      return { type: 'block', body };
    }
    if (t === 'if') {
      p++;
      const cond = []; let depth = 0;
      if (toks[p] === '(') { p++; depth = 1; while (p < toks.length) { const x = toks[p++]; if (x === '(') depth++; else if (x === ')') { depth--; if (depth === 0) break; } cond.push(x); } }
      const thenS = parseStmt();
      let elseS = null;
      if (toks[p] === 'else') { p++; elseS = parseStmt(); }
      return { type: 'if', condAst: parseCondTokens(cond), then: thenS, else: elseS };
    }
    if (t === 'switch') {
      p++;
      let depth = 0;
      if (toks[p] === '(') { p++; depth = 1; while (p < toks.length) { const x = toks[p++]; if (x === '(') depth++; else if (x === ')') { depth--; if (depth === 0) break; } } }
      const groups = [];
      if (toks[p] === '{') {
        p++;
        while (p < toks.length && toks[p] !== '}') {
          if (toks[p] === 'case' || toks[p] === 'default') {
            const labels = [];
            while (p < toks.length && (toks[p] === 'case' || toks[p] === 'default')) {
              if (toks[p] === 'case') { p++; labels.push(toks[p++]); } else { labels.push('default'); p++; }
              while (toks[p] === 'or' || toks[p] === 'and') { p++; labels.push(toks[p++]); }
              if (toks[p] === ':') p++; else throw new Error('expected : after switch labels, got ' + toks[p]);
            }
            const stmts = [];
            while (p < toks.length && toks[p] !== '}' && toks[p] !== 'case' && toks[p] !== 'default') { const before = p; const s = parseStmt(); if (s) stmts.push(s); if (p === before) p++; }
            groups.push({ labels, stmts });
          } else p++;
        }
        if (toks[p] === '}') p++;
      }
      return { type: 'switch', groups };
    }
    if (t === 'break' || t === 'continue') { while (p < toks.length && toks[p] !== ';') p++; if (toks[p] === ';') p++; return null; }
    const start = p; let depth = 0;
    while (p < toks.length) {
      const x = toks[p];
      if (x === '(' || x === '[') depth++;
      else if (x === ')' || x === ']') depth--;
      else if (x === '}' && depth === 0) break;
      else if (x === ';' && depth === 0) break;
      p++;
    }
    const st = toks.slice(start, p);
    if (toks[p] === ';') p++;
    if (!st.length) return null;
    const parts = []; let cur = []; let depth2 = 0;
    for (const x of st) {
      if (x === '(' || x === '[') depth2++;
      else if (x === ')' || x === ']') depth2--;
      if (depth2 === 0 && ['=', '+=', '-=', '*=', '/=', '%='].includes(x)) { parts.push({ lhs: cur, op: x }); cur = []; }
      else cur.push(x);
    }
    if (parts.length && cur.length) { parts[parts.length - 1].rhs = cur; return { type: 'assign', parts }; }
    return { type: 'other', toks: st };
  }
  const stmts = [];
  while (p < toks.length) {
    const before = p; const s = parseStmt(); if (s) stmts.push(s);
    if (p === before) p++;
  }
  return stmts;
}

const VARNAME = { minDamage: 'min', maxDamage: 'max' };
function renderAssign(st) {
  const { parts } = st;
  if (parts.length > 1) {
    // chained `maxDamage = minDamage = expr;`
    const rhsText = renderExpr(parseExprTokens(parts[parts.length - 1].rhs));
    const names = parts.map(x => VARNAME[x.lhs.join('')] || x.lhs.join(''));
    return `${names[names.length - 1]} = ${rhsText}; ${names[0]} = ${names[names.length - 1]}`;
  }
  const name = VARNAME[parts[0].lhs.join('')] || parts[0].lhs.join('');
  return `${name} ${parts[0].op} ${renderExpr(parseExprTokens(parts[0].rhs))}`;
}
function renderStmts(stmts, mode, conds = [], out = []) {
  for (const st of stmts) {
    if (!st) continue;
    if (st.type === 'block') renderStmts(st.body, mode, conds, out);
    else if (st.type === 'if') {
      const s = simplifyCond(st.condAst, mode === 'classic');
      const body = x => (x ? (x.type === 'block' ? x.body : [x]) : []);
      if (s.t === 'const') {
        if (s.v) renderStmts(body(st.then), mode, conds, out);
        else renderStmts(body(st.else), mode, conds, out);
      } else {
        const text = renderCond(s, 0);
        renderStmts(body(st.then), mode, [...conds, text], out);
        if (st.else) {
          if (st.else.type === 'if') renderStmts([st.else], mode, conds, out); // else-if chain: mutually exclusive class checks -> own branch
          else renderStmts(body(st.else), mode, [...conds, text.includes(' or ') ? `not (${text})` : `not ${text}`], out);
        }
      }
    } else if (st.type === 'switch') {
      for (const g of st.groups) {
        const real = g.labels.filter(l => l !== 'default');
        if (!real.length) continue;
        renderStmts(g.stmts, mode, [...conds, listOr(real.map(l => titleWords(l.replace(/^PC_\d+_/, ''))))], out);
      }
    } else if (st.type === 'assign') {
      const text = renderAssign(st);
      out.push(conds.length ? `if ${conds.join(' and ')}: ${text}` : text);
    }
  }
  // merge consecutive lines that share the same "if …: " prefix
  const merged = [];
  for (const line of out) {
    const m = line.match(/^(if .+?: )(.+)$/);
    const prev = merged[merged.length - 1];
    if (m && prev !== undefined) {
      const pm = prev.match(/^(if .+?: )(.+)$/);
      if (pm && pm[1] === m[1]) { merged[merged.length - 1] = pm[1] + pm[2] + '; ' + m[2]; continue; }
    }
    merged.push(line);
  }
  out.length = 0; out.push(...merged);
  return out;
}

/** per-spell formula lines from GetDamageOfPlayerSpell() (Missile.cpp): { std: [...], classic: [...] | null } */
function parseDamageFormulas() {
  const clean = stripComments(fs.readFileSync(F_MISSILE, 'utf8').replace(/^\uFEFF/, ''));
  const fi = clean.indexOf('GetDamageOfPlayerSpell');
  if (fi < 0) throw new Error('Missile.cpp: GetDamageOfPlayerSpell not found');
  const ob = clean.indexOf('{', fi), cb = findMatch(clean, ob);
  const body = clean.slice(ob + 1, cb);
  const sw = body.indexOf('switch');
  if (sw < 0) throw new Error('Missile.cpp: switch not found in GetDamageOfPlayerSpell');
  const swOpen = body.indexOf('{', sw), swClose = findMatch(body, swOpen);
  const toks = cppTokens(body.slice(swOpen + 1, swClose));
  const groups = [];
  let cur = null, i = 0, depth = 0;
  while (i < toks.length) {
    const t = toks[i];
    if (t === '{') { depth++; if (cur) cur.body.push(t); i++; continue; }
    if (t === '}') { depth--; if (cur) cur.body.push(t); i++; continue; }
    if (depth === 0 && (t === 'case' || t === 'default')) {
      const labels = [];
      while (i < toks.length && (toks[i] === 'case' || toks[i] === 'default')) {
        if (toks[i] === 'case') { i++; labels.push(toks[i++]); } else { labels.push('default'); i++; }
        while (toks[i] === 'or' || toks[i] === 'and') { i++; labels.push(toks[i++]); }
        if (toks[i] === ':') i++; else throw new Error('Missile.cpp: expected : after case labels, got ' + toks[i]);
      }
      cur = { labels, body: [] }; groups.push(cur); continue;
    }
    if (cur) cur.body.push(t);
    i++;
  }
  const out = {};
  for (const g of groups) {
    if (g.labels.includes('default')) continue;
    const stmts = parseStmtList(g.body);
    const std = renderStmts(stmts, 'std');
    const classic = renderStmts(stmts, 'classic');
    for (const lab of g.labels) {
      if (!/^PS_/.test(lab)) continue;
      out[lab] = { std, classic: classic.join('|') === std.join('|') ? null : classic };
    }
  }
  return out;
}

/** every `if (...) { ... }` / `else if (...) { ... }` branch in a source fragment (balanced parens/braces) */
function* ifBranches(src) {
  const re = /(?:^|[^A-Za-z0-9_])if\s*\(/g; let m;
  while ((m = re.exec(src))) {
    const po = m.index + m[0].length - 1; let d = 0, i = po;
    for (; i < src.length; i++) { if (src[i] === '(') d++; else if (src[i] === ')') { d--; if (d === 0) break; } }
    const cond = src.slice(po + 1, i);
    let j = i + 1; while (j < src.length && /\s/.test(src[j])) j++;
    let block = '';
    if (src[j] === '{') { const cb = findMatch(src, j); block = cb > 0 ? src.slice(j + 1, cb) : ''; }
    else { const semi = src.indexOf(';', j); block = semi > 0 ? src.slice(j, semi) : ''; }
    yield { cond, block };
  }
}

/** SpellPanel.cpp: spell book descriptions (DrawSpellBook), ranges, special damage readouts, innate class skill (LearnedSpells) */
function parseSpellPanel() {
  const raw = fs.readFileSync(F_SPELLPANEL, 'utf8');
  const clean = stripComments(raw);
  // innate slot-0 skill per base class (LearnedSpells, pos(0,0))
  const li = clean.indexOf('LearnedSpells');
  const lb = clean.indexOf('{', li), lc = findMatch(clean, lb);
  const lbody = clean.slice(lb + 1, lc);
  const BASE_IDX = { 0: 0, 1: 4, 2: 8, 3: 14, 4: 18, 5: 23 };
  const skillFor = {};
  for (const m of lbody.matchAll(/case PC_(\d)_(\w+)\s*:\s*spell = (PS_\w+)\s*;/g)) (skillFor[m[3]] ||= []).push(BASE_IDX[+m[1]]);
  // description block: `// 3. description` .. `// 4. damage, healing or kind of`
  const descStart = raw.indexOf('// 3. description');
  const dmgMarker = raw.indexOf('// 4. damage, healing or kind of');
  const descSec = stripComments(raw.slice(descStart, dmgMarker));
  const descs = {};
  const descRe = /if\s*\(\s*spellIndex == (PS_\w+)\s*\)\s*\{/g;
  let m;
  while ((m = descRe.exec(descSec))) {
    const id = m[1];
    const bo = m.index + m[0].length - 1;
    const bc = findMatch(descSec, bo);
    if (bc < 0) continue;
    const block = descSec.slice(bo + 1, bc);
    const lits = [];
    for (const lm of block.matchAll(/L\("((?:[^"\\]|\\.)*)"\)/g)) {
      const s = lm[1].replace(/\\"/g, '"').trim();
      if (!s || /%/.test(s)) continue; // skip blank lines and dynamic sprintf templates
      lits.push(s);
    }
    if (!descs[id]) descs[id] = lits.join(' ');
  }
  // damage kind block: per-second / healing / special readouts
  const dmgSec = stripComments(raw.slice(dmgMarker, raw.indexOf('// 5. Range')));
  const dps = new Set(), heal = new Set(), special = new Set();
  for (const br of ifBranches(dmgSec)) {
    if (!/PS_\w+/.test(br.cond)) continue;
    const ids = [...br.cond.matchAll(/PS_\w+/g)].map(x => x[0]);
    if (/Damage per second/.test(br.block)) ids.forEach(i => dps.add(i));
    if (/Healing: %i-%i/.test(br.block)) ids.forEach(i => heal.add(i));
    if (/Damage Received: %i%%|of target's hp|Absorbs %i hits|Absorbs 1 hit/.test(br.block)) ids.forEach(i => special.add(i));
  }
  // range block
  const range = {};
  const rangeSec = stripComments(raw.slice(raw.indexOf('// 5. Range'), raw.indexOf('// 7. Mana cost')));
  for (const br of ifBranches(rangeSec)) {
    const mm = br.block.match(/range:\s*(\d+)\s*tiles/);
    if (mm && /PS_\w+/.test(br.cond)) for (const id of br.cond.matchAll(/PS_\w+/g)) range[id[0]] = parseInt(mm[1], 10);
  }
  return { skillFor, descs, dps: [...dps], heal: [...heal], special: [...special], range };
}

/* Cooldowns — transcribed from thehell2.cpp GetSpellCooldownValue() (v0.774). Classic mode: no cooldowns. SP = single-player, MP = multiplayer. */
const NOVA_CD = '12 s SP / 17 s MP (− Synergy Impatience, ±1 s Easy/Hard, min 3 s); Mage Summoner subclasses or Hydramancer trait (non-Feral): 33 s SP / 60 s MP';
const OFF_CD = '5 s for Mage Summoner subclasses or Hydramancer trait (non-Feral); none otherwise';
const SPELL_COOLDOWNS = {
  PS_16_REFLECT: '120 s (− Synergy Resumption)',
  PS_22_FURY: '180 s (− Perk Hot Tempered, − Synergy Cycle of Fury; min 30 s; Kensei SP: 360 s; 0 s with game changer That\'s my Secret)',
  PS_8_STONE_CURSE: 'Only with trait Petrifier (60 s) or Breaker of Stones (120 s), − Perk Stoning Mastery, min 10 s',
  PS_24_APOCALYPSE: '60 s SP / 70 s MP; Mage Summoner subclasses or Hydramancer trait (non-Feral): 180 s SP / 240 s MP',
  PS_15_FORCE_WAVE: '5 s SP / 10 s MP; Mage Summoner subclasses or Hydramancer trait (non-Feral): 30 s SP / 60 s MP',
  PS_18_LIGHTNING_NOVA: NOVA_CD, PS_49_RUNE_OF_NOVA: NOVA_CD, PS_50_RUNE_OF_IMMOLATION: NOVA_CD, PS_39_HOLY_NOVA: NOVA_CD,
  PS_41_FIERY_NOVA: NOVA_CD, PS_43_ARCANE_NOVA: NOVA_CD, PS_58_FROST_NOVA: NOVA_CD, PS_61_ACID_NOVA: NOVA_CD,
  PS_1_FIREBOLT: OFF_CD, PS_12_FIREBLAST: OFF_CD, PS_35_ARCANE_STAR: OFF_CD, PS_30_CHARGED_BOLT: OFF_CD, PS_3_LIGHTNING: OFF_CD,
  PS_14_BALL_LIGHTNING: OFF_CD, PS_29_ELEMENTAL: OFF_CD, PS_20_INCINERATE: OFF_CD, PS_4_FLASH: OFF_CD, PS_31_HOLY_BOLT: OFF_CD,
  PS_59_RANCID_BOLT: OFF_CD, PS_60_TOXIC_BALL: OFF_CD,
  PS_36_BONE_SPIRIT: '3 s MP; 3 s SP / 6 s MP for Mage Summoner subclasses or Hydramancer trait',
  PS_52_LESSER_SUMMON: 'With trait Warlord (Mercenaries): 90 s (− Perk Fresh Reserves, −10 s Easy, min 10 s)',
};
/* Formulas not produced by GetDamageOfPlayerSpell(): transcribed from SpellPanel.cpp DrawSpellBook / Missile.cpp PvM_Ranged */
const SPELL_SPECIAL_FORMULAS = {
  PS_11_MANA_SHIELD: { note: 'Damage Received %: mana drained per point of damage taken (ManaShieldAction, Missile.cpp:9081-9100; the components are capped at slvl/4 ≤ 50, clvl/6 ≤ 25, Mind over Matter ≤ 50, Energy Field ≤ 10).' },
  PS_16_REFLECT: { std: ['hits absorbed = VIT / 50 + 1', 'if trait Armadillo: hits += clvl / 13 + 2', '+ Synergy(Iron Bulwark) hits'], note: 'Each absorbed hit negates one monster melee attack (SpellPanel.cpp:1287-1298).' },
  PS_36_BONE_SPIRIT: { std: ['damage = target current HP / (8 + difficulty − Perk(Atrophy))'], note: 'Percentage-of-HP damage: 1/8 by default, 1/7 with Atrophy 1, 1/6 with Atrophy 2, 1/5 with Atrophy 3+ (SpellPanel.cpp:1256-1275; Missile.cpp:1194).' },
};
/* Descriptions whose spellbook text is assembled dynamically in DrawSpellBook() */
const SPELL_DESC_OVERRIDE = {
  PS_13_HYDRA: 'summons a multi-headed beast that throws fire at non-immune enemies',
  PS_22_FURY: 'improves battle prowess for a short time',
  PS_21_GOLEM: 'creates a golem to serve you (does physical damage)',
  PS_52_LESSER_SUMMON: 'summons a creature to fight enemies for you (type depends on the summoner class)',
  PS_53_COMMON_SUMMON: 'summons a creature to fight enemies for you (type depends on the summoner class)',
  PS_54_GREATER_SUMMON: 'summons a creature to fight enemies for you (type depends on the summoner class)',
};
const SPELL_NOTES = {
  PS_2_HEALING: ['The spell book shows the base range; the actual heal is rolled in CastHealing() (Missile.cpp:5870-5908): (RNG(4)+1) + (VIT/2)×(RNG(2)+1) + slvl×(RNG(2)+1), halved for the Mage family (except Mamluk), ×1.5 for Executioner, then +% from Augmented Healing / Healing Mastery / Maintenance.'],
  PS_13_HYDRA: ['Elementalist: the hydra spits cold bolts instead of fire (SpellElement(), Missile.cpp:102-110).', 'Trait Hydramancer: throws fire, lightning, magic or acid bolts (SpellPanel.cpp:957-964).'],
  PS_21_GOLEM: ['Golem stats (To Hit, Damage, Armor Class, Hit Points) are computed in WriteSummonSpellBookInfo() (SpellPanel.cpp:112-538), not by this formula.'],
  PS_22_FURY: ['Class Skill. The buff depends on class — the full per-class table is in DrawSpellBook() (SpellPanel.cpp:648-841) and CalcCharParams() (Item.cpp:3818+) while Fury is active.'],
  PS_34_HEAL_OTHER: ['The actual amount rolled by HealOther() (SomeSpell.cpp:280-318) is (RNG(10)+1) + clvl×(RNG(4)+1) + slvl×(RNG(6)+1); ×3 for Monk, ×2 for Warrior / Savage, ×1.5 for Archer / Rogue.'],
  PS_32_BONE_SPIRIT_REAL_RESSURECT: ['Unused duplicate of Bone Spirit (real-resurrect variant).'],
  PS_44_BERSERK: ['Not used — shares the Arcane Star formula (source comment: "berserk is not used").'],
  PS_45_RING_OF_FIRE: ['Not in the spell book; shares the per-second Fire Wall case in GetDamageOfPlayerSpell().'],
  PS_46_RELIC_OF_CONCENTR: ['Relic entry (Relic of Concentration) — not learnable from books; bundles Mana Shield / Healing / Magi as relic casts.'],
  PS_47_NO_SPELL: ['Placeholder "No Spell" entry; shares the Ball Lightning formula in GetDamageOfPlayerSpell().'],
  PS_48_RUNE_OF_LIGHT: ['Rune spell — not learnable from a book.'],
  PS_49_RUNE_OF_NOVA: ['Rune spell — not learnable from a book.'],
  PS_50_RUNE_OF_IMMOLATION: ['Rune spell — not learnable from a book.'],
  PS_51_EMPTY: ['Placeholder entry ("Empty", named "Warp" in the Spells[] table); no formula.'],
  PS_52_LESSER_SUMMON: ['Summon stats (creature type, To Hit, Damage, AC, HP) come from WriteSummonSpellBookInfo() (SpellPanel.cpp:112-538).'],
  PS_53_COMMON_SUMMON: ['Summon stats (creature type, To Hit, Damage, AC, HP) come from WriteSummonSpellBookInfo() (SpellPanel.cpp:112-538).'],
  PS_54_GREATER_SUMMON: ['Summon stats (creature type, To Hit, Damage, AC, HP) come from WriteSummonSpellBookInfo() (SpellPanel.cpp:112-538).'],
  PS_55_UNSUMMON: ['Summoner utility spell — not learnable from a book.'],
};

function parseSpells({ perkNames, synergyNames, traitNames }) {
  SPELL_NAME_MAPS = { perkNames, synergyNames, traitNames };
  const rows = parseSpellTable();
  const dmg = parseDamageFormulas();
  const panel = parseSpellPanel();
  const list = [];
  for (const r of rows) {
    const d = dmg[r.id];
    const stdRaw = d ? d.std : [];
    const classicRaw = d && d.classic ? d.classic : null;
    const isMinusOne = a => a && a.length === 2 && a[0] === 'min = -1' && a[1] === 'max = -1';
    const kind =
      panel.heal.includes(r.id) ? 'heal' :
      panel.dps.includes(r.id) ? 'dps' :
      panel.special.includes(r.id) ? 'special' :
      (stdRaw.length && !isMinusOne(stdRaw)) ? 'damage' : 'none';
    let std = isMinusOne(stdRaw) ? [] : stdRaw.slice();
    let classic = classicRaw && !isMinusOne(classicRaw) ? classicRaw.slice() : undefined;
    const formula = { kind, std };
    if (classic && classic.length) formula.classic = classic;
    const sp = SPELL_SPECIAL_FORMULAS[r.id];
    if (sp) {
      if (sp.std) formula.std = sp.std.slice();
      if (sp.note) formula.note = sp.note;
    }
    const out = {
      id: r.id, n: r.n, name: r.name,
      elementId: r.elementId, element: EL_NAMES[r.elementId] || r.elementId,
      desc: SPELL_DESC_OVERRIDE[r.id] ?? panel.descs[r.id] ?? '',
      mana: r.mana, manaPerLevel: r.manaPerLevel, minMana: r.minMana,
      reqMagic: r.reqMagic, reqClvl: r.reqClvl,
      mask: evalMask(r.maskExpr),
      bookQlvl: r.bookQlvl, itemQlvl: r.itemQlvl, bookCost: r.bookCost,
      minCharges: r.minCharges, maxCharges: r.maxCharges,
      targeted: r.targeted, town: r.town,
      skillFor: panel.skillFor[r.id] || [],
      formula,
    };
    if (panel.range[r.id]) out.range = panel.range[r.id];
    if (SPELL_COOLDOWNS[r.id]) out.cooldown = SPELL_COOLDOWNS[r.id];
    if (SPELL_NOTES[r.id]) out.notes = SPELL_NOTES[r.id];
    list.push(out);
  }
  return list.sort((a, b) => a.n - b.n);
}

/* ====================================================================== */
/* Class overview: FullPlayerClasses, rc descriptions, damage/vitals chains */
/* ====================================================================== */
const BASE_MEMBERS = [[0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 10, 11, 12, 13], [14, 15, 16, 17], [18, 19, 20, 21, 22], [23, 24, 25, 26, 27, 28, 29, 30]];
const BASE_FIRST = [0, 4, 8, 14, 18, 23];
const groupOf = idx => BASE_MEMBERS.findIndex(g => g.includes(idx));

/** inner text of every top-level `{ ... }` group inside an initializer body */
function braceGroups(body) {
  const rows = []; let depth = 0, inStr = false, cur = '';
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (inStr) { cur += c; if (c === '\\') { cur += body[i + 1] || ''; i++; continue; } if (c === '"') inStr = false; continue; }
    if (c === '"') { inStr = true; cur += c; continue; }
    if (c === '{') { if (depth === 0) { cur = ''; depth = 1; continue; } depth++; }
    else if (c === '}') { depth--; if (depth === 0) { rows.push(cur); continue; } }
    if (depth > 0) cur += c;
  }
  return rows;
}

/** base item id -> display name (BaseItems.cpp `BaseItemsData[]`, column 11 = NamePtr) */
function parseBaseItemNames() {
  const clean = stripComments(fs.readFileSync(F_BASEITEMS, 'utf8').replace(/^\uFEFF/, ''));
  const marker = clean.indexOf('BaseItemsData[]');
  if (marker < 0) throw new Error('BaseItems.cpp: BaseItemsData[] not found');
  const ob = clean.indexOf('{', marker), cb = findMatch(clean, ob);
  const names = {};
  for (const row of braceGroups(clean.slice(ob + 1, cb))) {
    const f = splitTop(row, ',');
    if (f.length < 12) continue;
    const id = parseInt(f[0], 10), nm = parseStrings(f[11])[0];
    if (!Number.isNaN(id) && nm) names[id] = nm;
  }
  return names;
}

/** FullPlayerClasses[PFC_COUNT] (th2_proposals.cpp): per-subclass start stats, max stats, start items */
function parseFullPlayerClasses(itemNames) {
  const clean = stripComments(fs.readFileSync(F_TH2, 'utf8').replace(/^\uFEFF/, ''));
  const marker = clean.indexOf('FullPlayerClasses[PFC_COUNT]');
  if (marker < 0) throw new Error('th2_proposals.cpp: FullPlayerClasses[PFC_COUNT] not found');
  const ob = clean.indexOf('{', marker), cb = findMatch(clean, ob);
  let bodyText = clean.slice(ob + 1, cb);
  const classicStart = bodyText.indexOf('#if 0'); // classic-mode entries are preprocessor-disabled inside the array
  if (classicStart >= 0) bodyText = bodyText.slice(0, classicStart);
  const rows = braceGroups(bodyText);
  if (rows.length !== CLASSES.length) throw new Error(`th2_proposals.cpp: FullPlayerClasses has ${rows.length} entries (expected ${CLASSES.length})`);
  const nums = block => splitTop(stripOuterBraces(block), ',').map(x => parseInt(x, 10));
  const itemNameFor = tok => {
    const t = tok.trim();
    if (t === '-1' || t === '') return null;
    if (/^BI_\d+_/.test(t)) {
      const id = parseInt(t.match(/^BI_(\d+)_/)[1], 10);
      return itemNames[id] || titleWords(t.replace(/^BI_\d+_/, ''));
    }
    const id = parseInt(t, 10);
    return Number.isNaN(id) ? t : (itemNames[id] || String(id));
  };
  return rows.map(row => {
    const f = splitTop(row, ',');
    if (f.length < 4) throw new Error('th2_proposals.cpp: bad FullPlayerClasses row: ' + row.slice(0, 60));
    return {
      name: parseStrings(f[0])[0] || '',
      start: nums(f[1]), max: nums(f[2]),
      gear: splitTop(stripOuterBraces(f[3]), ',').map(itemNameFor).filter(Boolean),
    };
  });
}

/** English class descriptions from thehell4.rc STRINGTABLE (ids 1046-1085) */
function parseClassDescriptions() {
  const map = {};
  for (const line of fs.readFileSync(F_RC, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = line.match(/^\s*(\d+)\s+"((?:[^"]|"")*)"/);
    if (!m) continue;
    const id = +m[1];
    if (id < 1046 || id > 1085 || map[id] !== undefined) continue;
    map[id] = m[2].replace(/""/g, '"').trim();
  }
  return map;
}

/* --- symbolic execution of the per-class if/else chains (base damage, base life & mana) --- */
function classAssignName(tokens) {
  const t = tokens.slice();
  while (t.length > 1 && (TYPE_WORDS.has(t[0]) || t[0] === 'const' || t[0] === 'auto')) t.shift();
  return t.join('');
}
function substVars(ast, vars) {
  if (!ast) return ast;
  if (ast.t === 'id') return vars[ast.v] || ast;
  if (ast.t === 'call') return { ...ast, args: ast.args.map(a => substVars(a, vars)) };
  if (ast.t === 'un') return { ...ast, e: substVars(ast.e, vars) };
  if (ast.t === 'bin') return { ...ast, left: substVars(ast.left, vars), right: substVars(ast.right, vars) };
  if (ast.t === 'tern') return { ...ast, cond: substVars(ast.cond, vars), a: substVars(ast.a, vars), b: substVars(ast.b, vars) };
  return ast;
}
function negCondText(text) { return text.includes(' or ') ? `not (${text})` : `not ${text}`; }
function execClassStmts(stmts, states, classic) {
  for (const st of stmts) {
    if (!st) continue;
    const next = [];
    for (const s of states) {
      if (s.done) { next.push(s); continue; }
      if (st.type === 'block') { next.push(...execClassStmts(st.body, [s], classic)); continue; }
      if (st.type === 'if') {
        const body = x => (x ? (x.type === 'block' ? x.body : [x]) : []);
        if (st.else && st.else.type === 'if' && s.conds.length === 0) {
          // if / else-if / … chain: later branches are labelled "else if …" instead of repeating negated conditions
          const branches = []; let curIf = st, elseBody = null;
          while (curIf) {
            branches.push({ condAst: curIf.condAst, then: curIf.then });
            if (curIf.else && curIf.else.type === 'if') curIf = curIf.else;
            else { elseBody = curIf.else; curIf = null; }
          }
          let pending = [s], firstBranch = true;
          for (let bi = 0; bi < branches.length && pending.length; bi++) {
            const { condAst, then } = branches[bi];
            const stillPending = [];
            for (const ps of pending) {
              const c = simplifyCond(condAst, classic);
              if (c.t === 'const') {
                if (c.v) next.push(...execClassStmts(body(then), [ps], classic));
                else stillPending.push(ps);
              } else {
                const text = renderCond(c, 0);
                // branches dropped as constant-false (e.g. a Classic-mode test in standard mode) must not leave a leading "else if"
                const label = firstBranch ? text : `else if ${text}`;
                firstBranch = false;
                next.push(...execClassStmts(body(then), [{ ...ps, conds: [...ps.conds, label] }], classic));
                stillPending.push(ps);
              }
            }
            pending = stillPending;
          }
          if (pending.length) {
            if (elseBody) next.push(...execClassStmts(body(elseBody), pending.map(ps => ({ ...ps, conds: [...ps.conds, 'else'] })), classic));
            else next.push(...pending);
          }
          continue;
        }
        const c = simplifyCond(st.condAst, classic);
        if (c.t === 'const') {
          if (c.v) next.push(...execClassStmts(body(st.then), [s], classic));
          else if (st.else) next.push(...execClassStmts(body(st.else), [s], classic));
          else next.push(s);
        } else {
          const text = renderCond(c, 0);
          next.push(...execClassStmts(body(st.then), [{ ...s, conds: [...s.conds, text] }], classic));
          const neg = negCondText(text);
          next.push(...(st.else ? execClassStmts(body(st.else), [{ ...s, conds: [...s.conds, neg] }], classic) : [{ ...s, conds: [...s.conds, neg] }]));
        }
        continue;
      }
      if (st.type === 'assign' && st.parts.length === 1) {
        const name = classAssignName(st.parts[0].lhs);
        const rhs = substVars(parseExprTokens(st.parts[0].rhs), s.vars);
        const old = s.vars[name];
        const op = st.parts[0].op;
        let val = rhs;
        if (old !== undefined && op !== '=') {
          const bop = op[0]; // += -= *= /=
          val = { t: 'bin', op: bop, left: old, right: rhs };
        }
        next.push({ ...s, vars: { ...s.vars, [name]: val } });
        continue;
      }
      if (st.type === 'other' && st.toks[0] === 'goto') { next.push({ ...s, done: true }); continue; }
      next.push(s);
    }
    states = next;
  }
  return states;
}
/** PFC indices selected by a branch condition (`fullClassId == PFC_X || ...`, `classID == PC_n_…`, `is(fullClassId, …)`) */
function condClasses(ast) {
  if (!ast) return null;
  if (ast.t === 'atom') {
    const s = ast.toks.join(' ');
    let m;
    if ((m = s.match(/^classID == PC_(\d)_\w+$/))) return BASE_MEMBERS[+m[1]];
    if ((m = s.match(/^player\.ClassID == PC_(\d)_\w+$/))) return BASE_MEMBERS[+m[1]];
    if ((m = s.match(/^player\.fullClassId == (PFC_\w+)$/))) return CLASS_IDX[m[1]] !== undefined ? [CLASS_IDX[m[1]]] : null;
    if ((m = s.match(/^is \( player\.fullClassId , (.+) \)$/))) return [...m[1].matchAll(/PFC_\w+/g)].map(x => CLASS_IDX[x[0]]);
    return null;
  }
  if (ast.t === 'or') { const all = []; for (const c of ast.c) { const r = condClasses(c); if (!r) return null; all.push(...r); } return all; }
  return null;
}
const flipCond = c => {
  if (c.startsWith('not (')) return c.slice(5, -1);
  if (c.startsWith('not ')) return c.slice(4);
  return null;
};
/** conditions that cannot hold together (X with `not X`, `not (X or Y)` with X, `X or Y` with both negated) */
function inconsistentConds(conds) {
  const set = new Set(conds);
  for (const c of conds) {
    const f = flipCond(c);
    if (f && set.has(f)) return true;
    if (c.startsWith('not (')) { for (const alt of c.slice(5, -1).split(' or ')) if (set.has(alt)) return true; }
    if (c.includes(' or ')) { if (c.split(' or ').every(a => set.has('not ' + a))) return true; }
  }
  return false;
}
/** drop impossible leaves, merge complementary conditions that give the same formula, de-duplicate */
function simplifyLeaves(leaves) {
  let cur = leaves.filter(l => !inconsistentConds(l.conds)).map(l => ({ conds: [...new Set(l.conds)].sort(), formula: l.formula }));
  const key = l => l.conds.join(' | ') + '||' + l.formula;
  let seen = new Set(); cur = cur.filter(l => (seen.has(key(l)) ? false : (seen.add(key(l)), true)));
  let changed = true;
  while (changed) {
    changed = false;
    outer: for (let i = 0; i < cur.length; i++) {
      for (let j = i + 1; j < cur.length; j++) {
        const a = cur[i], b = cur[j];
        if (a.formula !== b.formula || a.conds.length !== b.conds.length) continue;
        let diffIdx = -1, ok = true;
        for (let k = 0; k < a.conds.length; k++) if (a.conds[k] !== b.conds[k]) { if (diffIdx !== -1) { ok = false; break; } diffIdx = k; }
        if (!ok || diffIdx < 0) continue;
        const ca = a.conds[diffIdx], cb = b.conds[diffIdx];
        if (flipCond(ca) !== cb && flipCond(cb) !== ca) continue;
        const merged = { conds: a.conds.filter((_, k) => k !== diffIdx).sort(), formula: a.formula };
        cur = cur.filter((_, k) => k !== i && k !== j);
        cur.push(merged);
        changed = true;
        break outer;
      }
    }
  }
  const uncond = new Set(cur.filter(l => l.conds.length === 0).map(l => l.formula));
  cur = cur.filter(l => l.conds.length === 0 || !uncond.has(l.formula));
  seen = new Set(); cur = cur.filter(l => (seen.has(key(l)) ? false : (seen.add(key(l)), true)));
  return cur.map(l => {
    const fmt = c => (l.conds.length > 1 && c.includes(' or ') ? `(${c})` : c);
    let chain = null, rest = l.conds;
    if (l.conds.length && l.conds[0].startsWith('else if ')) { chain = l.conds[0]; rest = l.conds.slice(1); }
    else if (l.conds.includes('else')) { chain = 'else'; rest = l.conds.filter(c => c !== 'else'); }
    let when;
    if (chain === 'else' && rest.length) when = 'else, ' + rest.map(fmt).join(' and ');
    else if (chain && chain.startsWith('else if ') && rest.length) {
      const x = chain.slice(8);
      when = 'else if ' + (x.includes(' or ') ? `(${x})` : x) + ' and ' + rest.map(fmt).join(' and ');
    } else when = l.conds.map(fmt).join(' and ');
    return { when, formula: l.formula };
  });
}
/** walk an if / else-if chain of class conditions and symbolically evaluate each branch into formula lines per class */
function evalClassChain(chainStmt, varNames) {
  const res = Array.from({ length: CLASSES.length }, () => null);
  let node = chainStmt;
  while (node && node.type === 'if') {
    const classes = condClasses(node.condAst);
    if (classes && classes.length) {
      const body = node.then ? (node.then.type === 'block' ? node.then.body : [node.then]) : [];
      for (const c of classes) {
        const entry = {};
        for (const vn of varNames) entry[vn] = { std: [], classic: [] };
        for (const [mode, classic] of [['std', false], ['classic', true]]) {
          const leaves = [];
          for (const leaf of execClassStmts(body, [{ conds: [], vars: {}, done: false }], classic)) {
            for (const vn of varNames) {
              const ast = leaf.vars[vn];
              if (ast) leaves.push({ vn, conds: leaf.conds, formula: renderExpr(ast) });
            }
          }
          for (const vn of varNames) entry[vn][mode] = simplifyLeaves(leaves.filter(l => l.vn === vn).map(({ conds, formula }) => ({ conds, formula })));
        }
        res[c] = entry;
      }
    }
    node = node.else;
  }
  return res;
}

/** first `if` statement from a code fragment */
function firstIfStmt(text) {
  const stmts = parseStmtList(cppTokens(text));
  return stmts.find(s => s && s.type === 'if') || null;
}

/** base damage per class — CalcCharParams() "character base damage" chain (Item.cpp:4176-4845) */
function parseClassDamageChain() {
  const clean = stripComments(fs.readFileSync(F_ITEM, 'utf8').replace(/^\uFEFF/, ''));
  const cm = clean.match(/void\s+__fastcall\s+CalcCharParams\s*\(/);
  const ci = cm ? cm.index : -1;
  if (ci < 0) throw new Error('Item.cpp: CalcCharParams not found');
  const cOpen = clean.indexOf('{', ci), cClose = findMatch(clean, cOpen);
  const body = clean.slice(cOpen + 1, cClose);
  const dd = body.indexOf('int damageDivider;');
  if (dd < 0) throw new Error('Item.cpp: base damage block not found');
  const ifStart = body.indexOf('if', dd);
  const end = body.indexOf('LABEL_73:', ifStart); // the chain ends where the common goto target label begins
  const chain = firstIfStmt(body.slice(ifStart, end > ifStart ? end : body.length));
  if (!chain) throw new Error('Item.cpp: base damage chain not found');
  return evalClassChain(chain, ['player.BaseDamage']);
}

/** base life & mana per class — LimitPlayerParams() class formula chain (Player.cpp:7893-8030) */
function parseClassVitalsChain() {
  const clean = stripComments(fs.readFileSync(F_PLAYER, 'utf8').replace(/^\uFEFF/, ''));
  const li = clean.indexOf('LimitPlayerParams');
  if (li < 0) throw new Error('Player.cpp: LimitPlayerParams not found');
  const thraex = clean.indexOf('player.fullClassId == PFC_THRAEX', li);
  if (thraex < 0) throw new Error('Player.cpp: class life/mana chain not found');
  const ifPos = clean.lastIndexOf('if', thraex);
  // the chain ends right before the shared `if (HasTrait(... FearTheReaper))` block that follows it
  const fear = clean.indexOf('FearTheReaper', ifPos);
  const chain = firstIfStmt(clean.slice(ifPos, fear > ifPos ? fear : undefined));
  if (!chain) throw new Error('Player.cpp: class life/mana chain not parsed');
  return evalClassChain(chain, ['player.MaxBaseLife', 'player.MaxBaseMana']);
}

/* --- base-damage line shaping: pull trait Grim Deal variants out, order weapon cases (intended weapon first, secondary next) --- */

/** split `A and B and C` at top-level ' and ' (parenthesised groups stay whole) */
function splitTopAnd(s) {
  const out = []; let depth = 0, cur = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '(') depth++; else if (c === ')') depth--;
    if (depth === 0 && s.startsWith(' and ', i)) { if (cur.trim()) out.push(cur.trim()); cur = ''; i += 4; continue; }
    cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** chain word of a generated condition: `else if X` -> { chain: 'elseif', rest: 'X' }, `else[, X]` -> { chain: 'else', rest: 'X' } */
function damageChain(when) {
  if (when.startsWith('else if ')) return { chain: 'elseif', rest: when.slice(8) };
  if (when === 'else') return { chain: 'else', rest: '' };
  if (when.startsWith('else, ')) return { chain: 'else', rest: when.slice(6) };
  return { chain: '', rest: when };
}

/** inline `(trait Grim Deal ? A : B)` in a rendered formula -> { main: B, grim: A } (used for rows that assign the trait variant in a ternary) */
function splitGrimTernary(f) {
  const tag = 'trait Grim Deal ? ';
  const at = f.indexOf(tag);
  if (at < 0) return null;
  let open = at - 1;
  while (open >= 0 && f[open] === ' ') open--;
  if (f[open] !== '(') return null;
  let depth = 0, close = -1;
  for (let i = open; i < f.length; i++) {
    if (f[i] === '(') depth++;
    else if (f[i] === ')') { depth--; if (depth === 0) { close = i; break; } }
  }
  if (close !== f.length - 1) return null;
  const inner = f.slice(open + 1, close);
  let d = 0, q = -1;
  for (let i = 0; i < inner.length; i++) {
    const c = inner[i];
    if (c === '(') d++; else if (c === ')') d--;
    else if (d === 0 && c === '?' && q < 0) q = i;
    else if (d === 0 && c === ':' && q >= 0) {
      if (inner.slice(0, q).trim() !== 'trait Grim Deal') return null;
      return { main: f.slice(0, open) + inner.slice(i + 1).trim() + f.slice(close + 1), grim: inner.slice(q + 1, i).trim() };
    }
  }
  return null;
}

/** split generated damage lines into the normal cases and the trait Grim Deal cases */
function splitGrimDeal(lines) {
  const main = [], grim = [];
  for (const l of lines) {
    const { chain, rest } = damageChain(l.when);
    const atoms = rest ? splitTopAnd(rest) : [];
    const has = atoms.includes('trait Grim Deal'), hasNot = atoms.includes('not trait Grim Deal');
    if (has || hasNot) {
      const rest2 = atoms.filter(a => a !== 'trait Grim Deal' && a !== 'not trait Grim Deal');
      const when = chain === 'else' ? (rest2.length ? 'else, ' + rest2.join(' and ') : 'else') : rest2.join(' and ');
      if (hasNot) main.push({ when, formula: l.formula });
      if (has) grim.push({ when, formula: l.formula });
      continue;
    }
    const t = splitGrimTernary(l.formula);
    if (t) { main.push({ when: l.when, formula: t.main }); grim.push({ when: l.when, formula: t.grim }); }
    else main.push(l);
  }
  return { main, grim };
}

const isWeaponMod = a => /^(not )?(trait|game changer) /.test(a);
/** drop parentheses that wrap an entire expression: `((A) or (B))` -> `(A) or (B)` */
function stripOuterParens(s) {
  s = s.trim();
  while (s[0] === '(' && s[s.length - 1] === ')') {
    let depth = 0, wraps = true;
    for (let i = 0; i < s.length - 1; i++) {
      if (s[i] === '(') depth++;
      else if (s[i] === ')') { depth--; if (depth === 0) { wraps = false; break; } }
    }
    if (!wraps) break;
    s = s.slice(1, -1).trim();
  }
  return s;
}

/* --- formula variants: a rendered formula must not contain `?:` — every trait / game-changer / perk alteration becomes its own line --- */

/** integer arithmetic with C++ precedence, for folding numeric groups left after a ternary substitution, e.g. `(200 * 3)` */
function evalArith(src) {
  let i = 0;
  const ws = () => { while (src[i] === ' ') i++; };
  function factor() {
    ws();
    if (src[i] === '(') { i++; const v = expr(); ws(); if (src[i] !== ')') throw new Error('bad arithmetic: ' + src); i++; return v; }
    if (src[i] === '-') { i++; return -factor(); }
    if (src[i] === '+') { i++; return factor(); }
    const m = /^\d+/.exec(src.slice(i));
    if (!m) throw new Error('bad arithmetic: ' + src);
    i += m[0].length; return parseInt(m[0], 10);
  }
  function term() {
    let v = factor();
    for (;;) {
      ws(); const c = src[i];
      if (c === '*' || c === '/') { i++; const r = factor(); v = c === '*' ? v * r : Math.trunc(v / r); } else break;
    }
    return v;
  }
  function expr() {
    let v = term();
    for (;;) {
      ws(); const c = src[i];
      if (c === '+' || c === '-') { i++; const r = term(); v = c === '+' ? v + r : v - r; } else break;
    }
    return v;
  }
  const v = expr(); ws();
  if (i !== src.length) throw new Error('bad arithmetic: ' + src);
  return v;
}

/** tidy a formula after a ternary branch was substituted: fold numeric groups, drop `+ 0` / `- 0`, fold neighbouring constants */
function cleanFormula(f) {
  let s = f, prev;
  do {
    prev = s;
    s = s.replace(/\(([\d\s+\-*/]+)\)/g, (m, inner) => (/\d\s*[-+*/]\s*\d/.test(inner) ? String(evalArith(inner)) : m));
  } while (s !== prev);
  s = s.replace(/\((\d+)\)/g, '$1');
  do {
    prev = s;
    s = s.replace(/\s\+\s0(?![0-9])/g, '').replace(/\s-\s0(?![0-9])/g, '').replace(/^0\s\+\s/, '');
  } while (s !== prev);
  do {
    prev = s;
    s = s.replace(/(^|[+\-]\s*)(\d+)\s*([+-])\s*(\d+)(?=\s*(?:[+\-)]|$))/g, (m, pre, a, op, b) => pre + (op === '+' ? +a + +b : +a - +b));
  } while (s !== prev);
  return s.replace(/\s+/g, ' ').trim();
}

/** ternaries `(cond ? A : B)` and additive `+ Perk(Name)` terms found in a rendered formula */
function formulaOptions(f) {
  const terns = [];
  for (let i = 0; i < f.length; i++) {
    if (f[i] !== '(') continue;
    let depth = 0, close = -1;
    for (let k = i; k < f.length; k++) {
      if (f[k] === '(') depth++;
      else if (f[k] === ')') { depth--; if (depth === 0) { close = k; break; } }
    }
    if (close < 0) break;
    const inner = f.slice(i + 1, close);
    let d = 0, q = -1;
    for (let k = 0; k < inner.length; k++) {
      const c = inner[k];
      if (c === '(') d++;
      else if (c === ')') d--;
      else if (d === 0 && c === '?' && q < 0) q = k;
      else if (d === 0 && c === ':' && q >= 0) {
        const cond = inner.slice(0, q).trim(), a = inner.slice(q + 1, k).trim(), b = inner.slice(k + 1).trim();
        if (!/^(trait|game changer) /.test(cond)) throw new Error(`unexpected ternary condition "${cond}" in: ${f}`);
        if (a.includes('?') || b.includes('?')) throw new Error(`nested ternary "${cond}" in: ${f}`);
        terns.push({ start: i, end: close + 1, cond, a, b });
        i = close;
        break;
      }
    }
  }
  const perks = [];
  for (const m of f.matchAll(/\s\+\sPerk\(([^)]+)\)/g)) if (!perks.includes(m[1])) perks.push(m[1]);
  return { terns, perks };
}

/** one formula -> default formula first, then the variants for each combination of trait / game-changer ternaries and Perk terms */
function expandFormulaVariants(f) {
  const { terns, perks } = formulaOptions(f);
  if (!terns.length && !perks.length) return [{ cond: '', formula: f }];
  const options = [
    ...terns.filter((t, i) => terns.findIndex(x => x.cond === t.cond) === i).map(t => ({ label: t.cond, cond: t.cond })),
    ...perks.map(p => ({ label: 'perk ' + p, perk: p })),
  ];
  const out = [];
  const n = options.length;
  const masks = Array.from({ length: 1 << n }, (_, mask) => ({ mask, size: options.reduce((a, _, i) => a + ((mask >> i) & 1), 0) }));
  masks.sort((a, b) => a.size - b.size || a.mask - b.mask); // default (no option) first, then single variants, then combinations
  for (const { mask } of masks) {
    const active = options.filter((_, i) => (mask >> i) & 1);
    const on = new Set(active.map(o => o.label));
    let s = f;
    for (const t of [...terns].reverse()) s = s.slice(0, t.start) + (on.has(t.cond) ? t.a : t.b) + s.slice(t.end);
    for (const p of perks) if (!on.has('perk ' + p)) s = s.replace(new RegExp('\\s\\+\\sPerk\\(' + p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\)'), '');
    s = cleanFormula(s);
    if (s.includes('?')) throw new Error('ternary left in formula: ' + s);
    out.push({ cond: active.map(o => o.label).join(' and '), formula: s });
  }
  return out;
}

/** turn the generated condition lines into ordered `{ weapon, cond, formula }` rows using per-class rules:
 *  [matchKey, weaponLabel] in display order (intended weapon first, secondary weapons next, catch-alls last).
 *  matchKey = the weapon part of the condition, 'else' for the source catch-all branch, or the modifier text when the branch only tests a trait. */
function shapeWeaponLines(lines, rules, label) {
  const rows = lines.map((l, idx) => {
    const { chain, rest } = damageChain(l.when);
    const atoms = rest ? splitTopAnd(rest) : [];
    const mods = atoms.filter(isWeaponMod);
    const weapon = stripOuterParens(atoms.filter(a => !isWeaponMod(a)).join(' and '));
    return { idx, chain, weapon, mods, formula: l.formula, when: l.when, gk: weapon || (chain === 'else' ? '\u0000else' : '\u0000' + atoms.join(' and ')) };
  });
  // game-changer chains: `game changer X` … `not game changer X` later in the same weapon case -> drop the repeated negation
  const seenGc = new Map();
  for (const r of rows) {
    if (!seenGc.has(r.gk)) seenGc.set(r.gk, new Set());
    const seen = seenGc.get(r.gk);
    r.mods = r.mods.filter(a => !(a.startsWith('not game changer ') && seen.has(a.slice(4))));
    for (const a of r.mods) if (a.startsWith('game changer ')) seen.add(a);
  }
  // complementary trait / game-changer pairs in the same weapon case: `not X` is the default line (shown first without a modifier), `X` is the variant
  for (const a of rows) for (const b of rows) {
    if (a === b || a.gk !== b.gk || a.mods.length !== 1 || b.mods.length !== 1) continue;
    if (a.mods[0] === 'not ' + b.mods[0]) a.mods = [];
    else if (b.mods[0] === 'not ' + a.mods[0]) b.mods = [];
  }
  const ruleIdx = new Map(rules.map(([key], i) => [stripOuterParens(key), i]));
  for (const r of rows) {
    const key = r.weapon || (r.chain === 'else' ? 'else' : (r.mods.join(' and ') || 'any'));
    if (!ruleIdx.has(key)) throw new Error(`${label}: no weapon rule for condition "${r.when}" (key "${key}")`);
    r.ri = ruleIdx.get(key);
  }
  rows.sort((a, b) => a.ri - b.ri || (a.mods.length ? 1 : 0) - (b.mods.length ? 1 : 0) || a.idx - b.idx);
  // every trait / game-changer ternary and additive Perk term becomes its own line: default formula first, variants after it
  return rows.flatMap(r => expandFormulaVariants(r.formula).map(v => ({
    weapon: rules[r.ri][1],
    cond: [r.mods.join(' and '), v.cond].filter(Boolean).join(' and '),
    formula: v.formula,
  })));
}

/* Weapon-case order + labels, curated from the class descriptions (thehell4.rc), the starting gear in FullPlayerClasses[]
 * and the class weapon families in BaseItemsData[] (RequiredClassMask). The source checks the bow case first for every
 * class; here the class's intended weapon is listed first, secondary weapons follow, the catch-all branch is last. */
const DMG_RULES_ARCHER = [['left hand: bow', 'Bow'], ['not left hand: bow', 'Any other weapon'], ['any', 'Any weapon']];
const DMG_RULES_CASTER = [['not left hand: bow', 'Any other weapon'], ['left hand: bow', 'Bow']];
const DMG_RULES_MELEE_BOW = [['not left hand: bow', 'Melee weapon'], ['left hand: bow', 'Bow']];
const DMG_RULES_DUAL_MIXED = [
  ['(left hand: sword and right hand: mace) or (left hand: mace and right hand: sword)', 'Sword + mace (dual)'],
  ['(left hand: sword and right hand: sword) or (left hand: mace and right hand: mace)', 'Sword + sword or mace + mace (dual)'],
];
const DMG_RULES_SHIELD_OFF = [
  ['(left hand: sword and right hand: shield) or (left hand: mace and right hand: shield)', 'Sword or mace (left hand) + shield (right hand)'],
  ['(left hand: shield and right hand: sword) or (left hand: shield and right hand: mace) or (left hand: sword and right hand: empty) or (left hand: mace and right hand: empty)', 'Shield (left hand) + sword or mace (right hand), or sword or mace with right hand empty'],
  ['(left hand: empty and right hand: mace) or (left hand: empty and right hand: sword)', 'Sword or mace (right hand), left hand empty'],
];
const DMG_ELSE_OTHER = ['else', 'Any other weapon'];

const CLASS_DAMAGE_RULES = {
  PFC_WARRIOR: [
    ['not left hand: bow', 'Melee weapon'], // Classic mode only
    ['(left hand: shield or right hand: shield) and not left hand: bow', 'Melee weapon + shield'],
    ['(not (left hand: shield or right hand: shield)) and not left hand: bow', 'Melee weapon, no shield'],
    ['left hand: bow', 'Bow'],
  ],
  PFC_INQUISITOR: DMG_RULES_MELEE_BOW,
  PFC_GUARDIAN: [
    ['else', 'Melee weapon'],
    ['left hand: bow', 'Crossbow'],
    ['(left hand: pistol or right hand: pistol)', 'Pistol'],
  ],
  PFC_TEMPLAR: [
    ['else', 'Melee weapon'],
    ['left hand: mallet or right hand: mallet', 'Throwing hammer'],
    ['left hand: bow', 'Bow'],
  ],
  PFC_ARCHER: DMG_RULES_ARCHER,
  PFC_SCOUT: DMG_RULES_ARCHER,
  PFC_SHARPSHOOTER: DMG_RULES_ARCHER,
  PFC_TRAPPER: [['any', 'Any weapon']],
  PFC_MAGE: DMG_RULES_CASTER,
  PFC_ELEMENTALIST: DMG_RULES_CASTER,
  PFC_DEMONOLOGIST: DMG_RULES_CASTER,
  PFC_NECROMANCER: DMG_RULES_CASTER,
  PFC_BEASTMASTER: DMG_RULES_CASTER,
  PFC_WARLOCK: DMG_RULES_CASTER,
  PFC_MONK: [['left hand: staff', 'Staff'], ['left hand: bow', 'Bow'], DMG_ELSE_OTHER],
  PFC_KENSEI: [['left hand: sword or left hand: mace', 'Sword or mace'], ['left hand: bow', 'Bow'], DMG_ELSE_OTHER],
  PFC_SHUGOKI: [['left hand: axe', 'Axe / polearm'], ['left hand: bow', 'Bow'], DMG_ELSE_OTHER],
  PFC_SHINOBI: [
    ['(left hand: sword or right hand: sword) or (left hand: mace or right hand: mace)', 'Sword or mace'],
    ['left hand: knife', 'Shuriken / throwing knife'],
    ['left hand: bow', 'Bow'],
    DMG_ELSE_OTHER,
  ],
  PFC_ROGUE: [...DMG_RULES_DUAL_MIXED, ['left hand: axe', 'Axe'], DMG_ELSE_OTHER],
  PFC_ASSASSIN: [['left hand: claw or right hand: claw', 'Claw'], ['left hand: knife or right hand: knife', 'Throwing knife'], DMG_ELSE_OTHER],
  PFC_IRON_MAIDEN: [['not left hand: bow', 'Melee weapon / dual shields'], ['left hand: bow', 'Crossbow']],
  PFC_BOMBARDIER: [['any', 'Any weapon']],
  PFC_GLADIATRIX: DMG_RULES_MELEE_BOW,
  PFC_SAVAGE: [
    ['(left hand: sword and left hand: two-handed) or (left hand: mace and left hand: two-handed)', 'Two-handed sword / mace'],
    ['left hand: bow', 'Bow'],
    DMG_ELSE_OTHER,
  ],
  PFC_BERSERKER: [['left hand: axe', 'Axe'], ['left hand: bow', 'Bow'], DMG_ELSE_OTHER],
  PFC_EXECUTIONER: [
    ['left hand: axe', 'Axe'],
    ['(left hand: mace and right hand: empty) or (left hand: empty and right hand: mace) or (left hand: empty and right hand: sword) or (left hand: sword and right hand: empty)', 'Mace or sword, off-hand empty'],
    ['left hand: bow', 'Bow'],
    ['else', 'Any other weapon / unarmed'],
  ],
  PFC_THRAEX: [
    ['(left hand: sword and right hand: shield) or (left hand: shield and right hand: sword)', 'Sword + shield'],
    ['(left hand: mace and right hand: shield) or (left hand: shield and right hand: mace)', 'Mace + shield'],
    ['(left hand: sword and right hand: empty) or (left hand: empty and right hand: sword)', 'Sword, off-hand empty'],
    ['(left hand: empty and right hand: mace) or (left hand: mace and right hand: empty)', 'Mace, off-hand empty'],
    ['left hand: bow', 'Bow'],
    DMG_ELSE_OTHER,
  ],
  PFC_MURMILLO: [...DMG_RULES_SHIELD_OFF, ['left hand: bow', 'Bow'], DMG_ELSE_OTHER],
  PFC_DIMACHAERUS: [...DMG_RULES_DUAL_MIXED, ['left hand: bow', 'Bow'], DMG_ELSE_OTHER],
  PFC_SECUTOR: [DMG_RULES_SHIELD_OFF[0], ['trait Scissor', 'Scissored off-hand weapon'], ...DMG_RULES_SHIELD_OFF.slice(1), ['left hand: bow', 'Bow'], DMG_ELSE_OTHER],
  PFC_DRUID: [['any', 'Any weapon']],
};

/** life / mana lines: default formula first, then the trait / game-changer variants in check order (no if / else-if chains):
 *  - `trait X` / `not trait X` (or game changer) pairs -> default + the `X` variant
 *  - if / else-if / else chains -> the `else` branch becomes the default line, "else if" labels are dropped
 *  - ternaries and Perk terms inside a formula -> separate variant lines */
function normalizeVitalLines(lines) {
  let out = lines;
  if (out.length === 2) {
    for (const [a, b] of [[out[0], out[1]], [out[1], out[0]]]) {
      if (a.when.startsWith('not ') && b.when === a.when.slice(4)) out = [{ when: '', formula: a.formula }, { when: b.when, formula: b.formula }];
    }
  }
  // the default line is the source's `else` branch or an unlabelled line; it always comes first
  const def = out.find(f => f.when === 'else' || f.when === '');
  const rest = out.filter(f => f !== def).map(f => ({ when: f.when.replace(/^else if /, ''), formula: f.formula }));
  out = def ? [{ when: '', formula: def.formula }, ...rest] : rest;
  // the chain reads BaseVitality / BaseMagic (the character's own stats, no item bonuses) -> print them as bVIT / bMAG
  const baseStat = s => s.replace(/\bVIT\b/g, 'bVIT').replace(/\bMAG\b/g, 'bMAG');
  return out.flatMap(f => expandFormulaVariants(f.formula).map(v => ({
    when: [f.when, v.cond].filter(Boolean).join(' and '),
    formula: baseStat(v.formula),
  })));
}

/** base-damage block of one class: ordered weapon cases + a separate `grim` list for the trait Grim Deal formulas */
function shapeClassDamage(d, pfcName) {
  const rules = CLASS_DAMAGE_RULES[pfcName];
  if (!rules) throw new Error('no damage rules for ' + pfcName);
  const { main, grim } = splitGrimDeal(d.std);
  const out = { std: shapeWeaponLines(main, rules, pfcName + ' damage') };
  if (grim.length) out.grim = shapeWeaponLines(grim, rules, pfcName + ' damage (trait Grim Deal)');
  if (d.classic && d.classic.length && JSON.stringify(d.classic) !== JSON.stringify(d.std)) {
    const c = splitGrimDeal(d.classic);
    out.classic = shapeWeaponLines(c.main, rules, pfcName + ' classic damage');
  }
  return out;
}

/* ----- class data that is transcribed from source (small switch tables; v0.774) ----- */

/** melee class to-hit bonus: base by ClassID (Player.cpp:5197-5205) + full-class extras (:5206-5209) */
function classToHit(pfcIdx) {
  const base = [40, 30, 30, 50, 55, 45][groupOf(pfcIdx)];
  let s = String(base);
  if (PFC_NAMES[pfcIdx] === 'PFC_EXECUTIONER') s += ' + clvl';
  if (PFC_NAMES[pfcIdx] === 'PFC_DRUID') s += ' + 10';
  return s;
}

/** max block caps (melee % / arrow %) and inherent damage reduction % — transcribed from
 *  MvP_Melee_Max_Block_Chance() (Monster.cpp:8197), MvP_Ranged_Max_Block_Chance() (Missile.cpp:2533) +
 *  Main.cpp:1513-1518, and AddDamageReduction() (Missile.cpp:2468) */
const CLASS_COMBAT = {
  PFC_WARRIOR:    { blockMelee: '75 (0 with trait Ranger or Fechtmeister)', blockRanged: '70', dr: '50 (52 with trait Fechtmeister)' },
  PFC_INQUISITOR: { blockMelee: '70', blockRanged: '65', dr: '50 (52 with trait Fechtmeister)' },
  PFC_GUARDIAN:   { blockMelee: '20 (0 with trait Pistoleer)', blockRanged: '0', dr: '52' },
  PFC_TEMPLAR:    { blockMelee: '70', blockRanged: '65', dr: '50' },
  PFC_ARCHER:     { blockMelee: '0 (80 in Classic)', blockRanged: '0', dr: '60' },
  PFC_SCOUT:      { blockMelee: '0 (80 in Classic)', blockRanged: '0', dr: '60' },
  PFC_SHARPSHOOTER: { blockMelee: '0 (80 in Classic)', blockRanged: '0', dr: '60' },
  PFC_TRAPPER:    { blockMelee: '65', blockRanged: '65', dr: '60' },
  PFC_MAGE:       { blockMelee: '0 (70 in Classic)', blockRanged: '0', dr: '50 (56 with trait Mamluk)' },
  PFC_ELEMENTALIST: { blockMelee: '0 (70 in Classic)', blockRanged: '0', dr: '50 (56 with trait Mamluk)' },
  PFC_DEMONOLOGIST: { blockMelee: '0 (70 in Classic)', blockRanged: '0', dr: '50 (56 with trait Mamluk)' },
  PFC_NECROMANCER: { blockMelee: '0 (70 in Classic)', blockRanged: '0', dr: '50 (56 with trait Mamluk)' },
  PFC_BEASTMASTER: { blockMelee: '0 (70 in Classic)', blockRanged: '0', dr: '50 (56 with trait Mamluk)' },
  PFC_WARLOCK:    { blockMelee: '0 (70 in Classic)', blockRanged: '0', dr: '50 (56 with trait Mamluk)' },
  PFC_MONK:       { blockMelee: '70', blockRanged: '65', dr: '54' },
  PFC_KENSEI:     { blockMelee: '40', blockRanged: '0', dr: '54' },
  PFC_SHUGOKI:    { blockMelee: '30', blockRanged: '0', dr: '50' },
  PFC_SHINOBI:    { blockMelee: '70', blockRanged: '65', dr: '54' },
  PFC_ROGUE:      { blockMelee: '0', blockRanged: '0', dr: '56' },
  PFC_ASSASSIN:   { blockMelee: '25', blockRanged: '20', dr: '56' },
  PFC_IRON_MAIDEN: { blockMelee: '75', blockRanged: '70', dr: '56' },
  PFC_BOMBARDIER: { blockMelee: '30', blockRanged: '65', dr: '56' },
  PFC_GLADIATRIX: { blockMelee: '45', blockRanged: '65', dr: '52' },
  PFC_SAVAGE:     { blockMelee: '20', blockRanged: '0', dr: '50 (54 with trait Crupellarius)' },
  PFC_BERSERKER:  { blockMelee: '20', blockRanged: '0', dr: '50 (54 with trait Crupellarius)' },
  PFC_EXECUTIONER: { blockMelee: '10', blockRanged: '0', dr: '50 (54 with trait Crupellarius)' },
  PFC_THRAEX:     { blockMelee: '50', blockRanged: '65', dr: '50 (54 with trait Crupellarius)' },
  PFC_MURMILLO:   { blockMelee: '60', blockRanged: '65', dr: '50 (54 with trait Crupellarius)' },
  PFC_DIMACHAERUS: { blockMelee: '0 + Perk(Gemini)', blockRanged: '0', dr: '54' },
  PFC_SECUTOR:    { blockMelee: '70 (0 with trait Scissor)', blockRanged: '65', dr: '58' },
  PFC_DRUID:      { blockMelee: '40', blockRanged: '65', dr: '52' },
};

/** Fury (class skill PS_22_FURY) effects per class — transcribed from DrawSpellBook() (SpellPanel.cpp:648-841) */
const CLASS_FURY = {
  PFC_WARRIOR: ['block chance: +CLVL / 10 + 5 (trait Ranger: triple shot instead; trait Fechtmeister: no block bonus)', 'chance to hit: +CLVL / 3 + 5', 'armor class: +CLVL / 4 + 2', 'damage: +7 * CLVL / 4'],
  PFC_INQUISITOR: ['chance to hit: +CLVL / 2 − 3', 'armor class: +CLVL / 3 − 1', 'damage: +3 * CLVL / 2', 'elemental damage coefficient: +0.2'],
  PFC_GUARDIAN: ['chance to hit: +CLVL / 2', 'armor class: +4 * CLVL / 5 + 5', 'damage from enemies: −CLVL / 10', 'resist arrow damage: +CLVL / 5 (game changer Super Mutant: damage +1 + CLVL / 2 instead)'],
  PFC_TEMPLAR: ['chance to hit: +CLVL / 5 + 10', 'armor class: +CLVL / 9 + 15', 'damage: +2 * CLVL + 1'],
  PFC_ARCHER: ['damage: +CLVL + 5'],
  PFC_SCOUT: ['damage: +3 * CLVL / 2 + 3', 'elemental damage coefficient: +0.2'],
  PFC_SHARPSHOOTER: ['chance to hit: +CLVL / 3 + 7', 'damage: +2 * CLVL − 2'],
  PFC_TRAPPER: ['armor class: +2 * CLVL / 3', 'damage from enemies: −2 * CLVL / 9'],
  PFC_DEMONOLOGIST: ['spell levels: +2', 'summon armor: +CLVL / 5'],
  PFC_NECROMANCER: ['spell levels: +2', 'summon hit points: +(CLVL / 10 + 5)%'],
  PFC_BEASTMASTER: ['spell levels: +2', 'summon damage: +CLVL / 5'],
  PFC_MAGE: ['spell levels: +(CLVL / 15) + 2'],
  PFC_ELEMENTALIST: ['spell levels: +(CLVL / 10) + 2 (trait Mamluk: chance to hit +CLVL / 5 + 10, armor class +CLVL / 9 + 15, damage +2 * CLVL + 1 instead)'],
  PFC_WARLOCK: ['spell levels: +2', 'mana regeneration: +CLVL / 2 + 1'],
  PFC_MONK: ['damage: +2 * CLVL', 'damage from enemies: −CLVL / 4', 'resist all: +CLVL / 4'],
  PFC_KENSEI: ['single-player: slows time (Battle Trance)', 'multiplayer: damage +3 * CLVL / 2', 'damage from enemies: −CLVL / 5', 'resist all: +CLVL / 4'],
  PFC_SHUGOKI: ['damage: +2 * CLVL', 'damage from enemies: −CLVL / 5', 'resist all: +CLVL / 4'],
  PFC_SHINOBI: ['damage: +5 * CLVL / 4', 'damage from enemies: −CLVL / 4', 'resist all: +CLVL / 4'],
  PFC_ROGUE: ['damage: +3 * CLVL / 2', 'armor class: +3 * CLVL / 8', 'resist all: +CLVL / 4'],
  PFC_ASSASSIN: ['critical chance: +CLVL / 10 + 2', 'critical damage: +7 * CLVL', 'armor class: +CLVL / 5 + 5', 'resist all: +CLVL / 4'],
  PFC_IRON_MAIDEN: ['critical chance: +CLVL / 25 + 4', 'resist melee damage: +CLVL / 5 + 5', 'damage from enemies: −(CLVL / 11 + 4)'],
  PFC_BOMBARDIER: ['armor class: +CLVL / 2', 'resist all: +CLVL / 3'],
  PFC_GLADIATRIX: ['chance to hit: +CLVL / 5 + 10', 'damage: +2 * CLVL', 'armor class: +5 + CLVL / 5', 'damage from enemies: −(CLVL / 9 + 2)'],
  PFC_SAVAGE: ['damage: +5 * CLVL / 2', 'damage from enemies: −CLVL / 3', 'chance to hit: +CLVL / 3'],
  // (Item.cpp:4006 adds Damage with charLevel * player.BaseStrength / 357 -> base Strength, hence bSTR)
  PFC_BERSERKER: ['accuracy: +10 + 3 * CLVL / 5 + Perk(Bashing Hits)', 'damage: +CLVL * bSTR / 357 + CLVL / 2 + Perk(Bloodthirst)', 'armor class: +1 + CLVL / 3 + Perk(Like a Rock)', 'damage from enemies: −(1 + CLVL / 5 + Perk(Feel No Pain))', 'stun threshold: +1 + CLVL / 5 + Perk(Unbreakable)'],
  PFC_EXECUTIONER: ['damage: +10 + 5 * CLVL / 2', 'damage from enemies: −(3 * CLVL / 7 + 4)', 'chance to hit: +CLVL / 3', 'life regeneration: +CLVL + 10'],
  PFC_THRAEX: ['damage: +2 * CLVL', 'damage from enemies: −2 * CLVL / 9', 'chance to hit: +5 * CLVL / 4'],
  PFC_DIMACHAERUS: ['attack speed: −1 frame', 'chance to hit: +CLVL / 2', 'damage: +CLVL / 2'],
  PFC_MURMILLO: ['damage: +7 * CLVL / 4', 'damage from enemies: −2 * CLVL / 5', 'armor class: +3 * CLVL / 4'],
  PFC_SECUTOR: ['spell levels: +2', 'damage: +2 * CLVL', 'damage from enemies: −(3 * CLVL / 10 − 2)', 'armor class: +CLVL / 10'],
  PFC_DRUID: ['damage: +3 * CLVL + 5', 'damage from enemies: −(3 * CLVL / 21 + 1)', 'chance to hit: +CLVL / 2 + 10', 'armor class: +5 + CLVL / 10', 'stun threshold: +3 + CLVL / 15'],
};

/** special mechanics notes (transcribed from the combat code: sweep Player.cpp:6322-6349, block setup Item.cpp:5502-5556,
 *  crit rules Player.cpp:5452-5458 & Missile.cpp:1268-1274, AC Item.cpp:4633, species modifiers Player.cpp:5402-5435) */
const CLASS_NOTES = {
  PFC_GUARDIAN: ['Can block while wielding a two-handed sword or mace.'],
  PFC_MONK: ['Sweeps the two squares beside the target with a staff or axe; can block with a staff, empty hands, or a one-handed weapon + empty off-hand (fast block).'],
  PFC_KENSEI: ['Also sweeps with two-handed swords / maces. In single-player Fury is Battle Trance (slows time, 360 s cooldown) and gives no damage bonus.'],
  PFC_SHUGOKI: ['Can block while wielding a two-handed axe.'],
  PFC_ROGUE: ['Cannot block (melee cap 0, arrow block forced to 0). With the Axepertise trait, axe attacks skip 3 animation frames.'],
  PFC_EXECUTIONER: ['Gains +CLVL / 2 armor class from the class; base DEX cap is only 25.'],
  PFC_DIMACHAERUS: ['Sweeps while dual-wielding. The Gemini perk adds block chance while holding two identical weapon types; can also learn Cleave.'],
  PFC_SECUTOR: ['With the Scissor trait the off-hand is a scissored weapon (no shield blocking).'],
  PFC_SAVAGE: ['Cannot crit (melee or physical ranged). Sweeps with an axe, two weapons, or any two-handed weapon; can block with two-handed weapons.'],
  PFC_DRUID: ['Fury triggers a transformation. Exempt from the sword-vs-undead and mace-vs-beast weapon damage modifiers (like the Inquisitor).'],
};

/** full class idx -> thehell4.rc description string id */
const CLASS_DESC_ID = [1052, 1053, 1054, 1055, 1056, 1057, 1058, 1059, 1060, 1061, 1076, 1077, 1078, 1063, 1064, 1065, 1066, 1067, 1068, 1069, 1070, 1071, 1085, 1072, 1073, 1074, 1079, 1080, 1081, 1082, 1084];
const GROUP_DESC_ID = [1046, 1047, 1048, 1049, 1050, 1051];

function buildClassInfo(spells) {
  const itemNames = parseBaseItemNames();
  const full = parseFullPlayerClasses(itemNames);
  const rc = parseClassDescriptions();
  const dmg = parseClassDamageChain();
  const vit = parseClassVitalsChain();
  const pct = str => str.replace(/\b(\d+)\b/g, '$1%'); // "75 (0 with trait X)" -> "75% (0% with trait X)"
  const skillByClass = {};
  for (const s of spells) for (const m of s.skillFor) skillByClass[m] = s.id;
  const info = [];
  for (let i = 0; i < CLASSES.length; i++) {
    const g = groupOf(i);
    const isBase = BASE_FIRST[g] === i;
    if (!dmg[i] || !dmg[i]['player.BaseDamage'].std.length) throw new Error('class damage formula missing for ' + PFC_NAMES[i]);
    if (!vit[i]) throw new Error('class life/mana formula missing for ' + PFC_NAMES[i]);
    const d = dmg[i]['player.BaseDamage'];
    const life = vit[i]['player.MaxBaseLife'];
    const mana = vit[i]['player.MaxBaseMana'];
    const pack = (obj, withClassic = true) => {
      const out = { std: normalizeVitalLines(obj.std) };
      if (withClassic && obj.classic && obj.classic.length && JSON.stringify(obj.classic) !== JSON.stringify(obj.std)) out.classic = normalizeVitalLines(obj.classic);
      return out;
    };
    const st = full[i].start, mx = full[i].max;
    // innate skill (spell book slot 0): LearnedSpells() keys it on the base ClassID, so subclasses inherit it;
    // Iron Maiden and Gladiatrix get Item Repair instead (SpellPanel.cpp:87-96)
    let skill = skillByClass[i] || skillByClass[BASE_FIRST[g]] || '';
    if (PFC_NAMES[i] === 'PFC_IRON_MAIDEN' || PFC_NAMES[i] === 'PFC_GLADIATRIX') skill = 'PS_26_ITEM_REPAIR';
    const entry = {
      id: PFC_NAMES[i], n: i, name: CLASSES[i], base: CLASSES[BASE_FIRST[g]], group: g,
      desc: rc[CLASS_DESC_ID[i]] || '',
      ...(isBase ? { tagline: rc[GROUP_DESC_ID[g]] || '' } : {}),
      skill,
      start: st, max: mx, gear: full[i].gear,
      damage: shapeClassDamage(d, PFC_NAMES[i]),
      life: pack(life), mana: pack(mana),
      toHit: classToHit(i),
      blockMelee: pct(CLASS_COMBAT[PFC_NAMES[i]].blockMelee),
      blockRanged: pct(CLASS_COMBAT[PFC_NAMES[i]].blockRanged),
      dr: pct(CLASS_COMBAT[PFC_NAMES[i]].dr),
      fury: CLASS_FURY[PFC_NAMES[i]] || [],
      ...(CLASS_NOTES[PFC_NAMES[i]] ? { notes: CLASS_NOTES[PFC_NAMES[i]] } : {}),
    };
    info.push(entry);
  }
  return info;
}

/* ====================================================================== */
/* Assemble data                                                          */
/* ====================================================================== */
const NOTES = {
  SYNERGY_INFERNAL_BARGAIN: 'Disabled in v0.774 — the source comment says "Bargain turned off completely" (its trait combination cannot be taken together).',
};

const perksRaw = parseRankArray(F_PERKS, 'Perk Perks[PERKS_COUNT]');
const synRaw = parseRankArray(F_SYN, 'Perk SynergyPerks[]');
const traits = parseTraits();
PARSED_TRAITS = traits;
// Game changers first: their names are used when rendering availability rules ("not game changer …")
const gameChangers = parseGameChangers();
const availExpr = parseAvailability();
// Spells: names of perks/synergies/traits are needed to print formulas ("Perk(Augmented Healing)", "trait Mamluk")
const spells = parseSpells({
  perkNames: Object.fromEntries(perksRaw.map(p => [p.id, p.name])),
  synergyNames: Object.fromEntries(synRaw.map(p => [p.id, p.name])),
  traitNames: Object.fromEntries(Object.values(traits).map(t => [t.id, t.name])),
});
// Class overview: FullPlayerClasses + rc descriptions + base damage / life / mana formula chains
const classInfo = buildClassInfo(spells);

// PerksPanelOrder -> categories & order
const rawPerksFile = fs.readFileSync(F_PERKS, 'utf8').replace(/^\uFEFF/, '');
const pi = rawPerksFile.indexOf('PerksPanelOrder');
const rawLines = rawPerksFile.slice(pi).split('\n');
const cleanLines = stripComments(rawPerksFile).slice(stripComments(rawPerksFile).indexOf('PerksPanelOrder')).split('\n');
const catMap = { 'DEFENSIVE PERKS': 'DEFENSIVE', 'OFFENSIVE PERKS': 'OFFENSIVE', 'UTILITY PERKS': 'UTILITY' };
const panelOrder = []; const perkCat = {};
let curCat = null;
for (let i = 0; i < rawLines.length; i++) {
  const hm = rawLines[i].match(/\/\/\s*-+\s*(.+?)\s*-+\s*$/);
  if (hm && /perks|synergies|symptoms/i.test(hm[1])) { curCat = hm[1].trim().toUpperCase(); continue; }
  const mm = cleanLines[i] ? cleanLines[i].match(/(PERK|SYNERGY|SYMP)_[A-Z0-9_]+/) : null;
  if (!mm) continue;
  if (curCat && catMap[curCat] && mm[0].startsWith('PERK_')) { perkCat[mm[0]] = catMap[curCat]; panelOrder.push(mm[0]); }
}
const orderIdx = new Map(panelOrder.map((id, i) => [id, i]));
const traitsIn = raw => [...new Set((raw || '').match(/TraitId::\w+/g) || [])].map(x => x.split('::')[1]);

function finalize(p, cat) {
  const ex = availExpr[p.id];
  let avail = '';
  const refs = { traits: [], gcs: [], gcReq: [], gcBan: [] };
  if (ex && ex !== 'true') {
    const ast = parseCond(ex);
    avail = renderAst(ast, 0, true);
    collectRefs(ast, refs);
  }
  const out = {
    id: p.id, name: p.name, desc: p.descLines.join('::'), cat,
    avail, traits: traitsIn(ex), gcReq: refs.gcReq, gcBan: refs.gcBan,
    ranks: p.ranks,
  };
  // NOTES describe upstream v0.774 quirks (e.g. a disabled synergy); only attach them while the generated state still matches
  if (NOTES[p.id] && !avail) out.note = NOTES[p.id];
  return out;
}
const perks = perksRaw
  .slice()
  .sort((a, b) => (orderIdx.has(a.id) ? orderIdx.get(a.id) : 1e6) - (orderIdx.has(b.id) ? orderIdx.get(b.id) : 1e6))
  .map(p => finalize(p, perkCat[p.id] || 'OTHER'));
const synergies = synRaw.map(p => finalize(p, 'SYNERGY'));

const referencedTraits = new Set();
for (const p of [...perks, ...synergies]) p.traits.forEach(t => referencedTraits.add(t));
for (const t of referencedTraits) if (!traits[t]) console.warn('WARN: trait referenced by a rule but missing in Traits.cpp:', t);

const DATA = {
  version: VERSION,
  classes: CLASSES,
  groups: [
    { label: 'Any Warrior', members: [0, 1, 2, 3] },
    { label: 'Any Archer', members: [4, 5, 6, 7] },
    { label: 'Any Mage', members: [8, 9, 10, 11, 12, 13] },
    { label: 'Any Monk', members: [14, 15, 16, 17] },
    { label: 'Any Rogue', members: [18, 19, 20, 21, 22] },
    { label: 'Any Savage', members: [23, 24, 25, 26, 27, 28, 29, 30] },
  ],
  perks,
  synergies,
  traits,
  gameChangers,
  spells,
  classInfo,
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(DATA));
console.log(`Wrote ${OUT}`);
console.log(`  TH4 v${VERSION} source: ${SRC}`);
console.log(`  perks: ${perks.length}, synergies: ${synergies.length}, traits: ${Object.keys(traits).length}, game changers: ${gameChangers.length}, spells: ${spells.length}, classes: ${classInfo.length}, rank rows: ${[...perks, ...synergies].reduce((a, p) => a + p.ranks.length, 0)}`);
console.log(`  bytes: ${fs.statSync(OUT).size}`);
