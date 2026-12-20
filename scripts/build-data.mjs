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
  if (NOTES[p.id]) out.note = NOTES[p.id];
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
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(DATA));
console.log(`Wrote ${OUT}`);
console.log(`  TH4 v${VERSION} source: ${SRC}`);
console.log(`  perks: ${perks.length}, synergies: ${synergies.length}, traits: ${Object.keys(traits).length}, game changers: ${gameChangers.length}, rank rows: ${[...perks, ...synergies].reduce((a, p) => a + p.ranks.length, 0)}`);
console.log(`  bytes: ${fs.statSync(OUT).size}`);
