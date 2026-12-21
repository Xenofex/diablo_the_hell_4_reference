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
 * Cooldowns are transcribed from thehell2.cpp GetSpellCooldownValue() (see SPELL_COOLDOWNS below).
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
  const re = /\s+|"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|0[xX][0-9a-fA-F]+|\d+|[A-Za-z_][A-Za-z0-9_]*(?:(?:\.|::)[A-Za-z_][A-Za-z0-9_]*)*|==|!=|<=|>=|&&|\|\||\+=|-=|\*=|\/=|%=|\+\+|--|<<|>>|->|[{}()\[\];,:?~!%^&*+\-<>\/=|]/g;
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

/* --- GetDamageOfPlayerSpell(): C++ statement tree -> readable formula lines --- */
const EXPR_PREC = { '||': 4, '&&': 5, '==': 8, '!=': 8, '<': 8, '>': 8, '<=': 8, '>=': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10 };
const IDENT_MAP = { 'player.CurMagic': 'MAG', 'player.CharLevel': 'clvl', 'spellLevel': 'slvl', 'minDamage': 'min', 'maxDamage': 'max', 'player.BaseVitality': 'VIT' };
const C_ALT = t => (t === 'or' ? '||' : t === 'and' ? '&&' : t === 'not' ? '!' : t);

function parseExprTokens(toks) {
  toks = toks.map(C_ALT);
  let p = 0;
  const parseExpr = minPrec => {
    let left = parseUnary();
    while (p < toks.length) {
      const op = toks[p]; const prec = EXPR_PREC[op];
      if (prec === undefined || prec < minPrec) break;
      p++;
      const right = parseExpr(prec + 1);
      if (op === '+' && left.t === 'num' && left.v === '0') { left = right; continue; }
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
    if (t === '(') { p++; const e = parseExpr(0); if (toks[p] === ')') p++; return e; }
    if (/^(\d|0x)/i.test(t)) { p++; return { t: 'num', v: t }; }
    p++;
    if (toks[p] === '(') {
      p++; const args = [];
      while (p < toks.length && toks[p] !== ')') { args.push(parseExpr(0)); if (toks[p] === ',') p++; else break; }
      if (toks[p] === ')') p++;
      return { t: 'call', name: t, args };
    }
    return { t: 'id', v: t };
  };
  const ast = parseExpr(0);
  if (p !== toks.length) throw new Error('unparsed expr tokens: ' + toks.join(' '));
  return ast;
}
function renderExpr(n, parentPrec = 0) {
  switch (n.t) {
    case 'num': return n.v;
    case 'id': return IDENT_MAP[n.v] || n.v;
    case 'un': { const inner = renderExpr(n.e, 100); return n.op === '!' ? '!' + inner : n.op + inner; }
    case 'call': {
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
  if (n.t === 'or') s = n.c.map(c => renderCond(c, 1)).join(' or ');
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
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(DATA));
console.log(`Wrote ${OUT}`);
console.log(`  TH4 v${VERSION} source: ${SRC}`);
console.log(`  perks: ${perks.length}, synergies: ${synergies.length}, traits: ${Object.keys(traits).length}, game changers: ${gameChangers.length}, spells: ${spells.length}, rank rows: ${[...perks, ...synergies].reduce((a, p) => a + p.ranks.length, 0)}`);
console.log(`  bytes: ${fs.statSync(OUT).size}`);
