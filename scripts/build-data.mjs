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
const GC_NAMES = { GC_1_AUTO_SAVE: 'Auto-saving', GC_5_LOTL: 'Lord of the Rings', GC_9_NIGHT_KIN: 'Night Kin', GC_10_HACKNSLASH: 'Hack & Slash', GC_12_MY_SECRET: "That's My Secret", GC_13_NO_REGENS: 'No Regens', GC_14_CLEAN_HANDS: 'Clean Hands', GC_22_BLACK_DEATH: 'Black Death', GC_23_TOUGH_LUCK: 'Tough Luck', GC_26_ASCETICISM: 'Asceticism', GC_27_TERMINATOR: 'Terminator', GC_28_SUPERMUTANT: 'Super Mutant', GC_29_ENCLAVE_SOLDIER: 'Enclave Soldier' };
const PFC_NAMES = ['PFC_WARRIOR', 'PFC_INQUISITOR', 'PFC_GUARDIAN', 'PFC_TEMPLAR', 'PFC_ARCHER', 'PFC_SCOUT', 'PFC_SHARPSHOOTER', 'PFC_TRAPPER', 'PFC_MAGE', 'PFC_ELEMENTALIST', 'PFC_DEMONOLOGIST', 'PFC_NECROMANCER', 'PFC_BEASTMASTER', 'PFC_WARLOCK', 'PFC_MONK', 'PFC_KENSEI', 'PFC_SHUGOKI', 'PFC_SHINOBI', 'PFC_ROGUE', 'PFC_ASSASSIN', 'PFC_IRON_MAIDEN', 'PFC_BOMBARDIER', 'PFC_GLADIATRIX', 'PFC_SAVAGE', 'PFC_BERSERKER', 'PFC_EXECUTIONER', 'PFC_THRAEX', 'PFC_MURMILLO', 'PFC_DIMACHAERUS', 'PFC_SECUTOR', 'PFC_DRUID'];
const CLASS_IDX = Object.fromEntries(PFC_NAMES.map((n, i) => [n, i]));
const prettyIdent = s => s.replace(/^TraitId::/, '').replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/\b\w/g, c => c.toUpperCase()).replace(/\s+/g, ' ').trim();
const traitName = t => TRAIT_SPECIAL[t] || prettyIdent(t);
const gcName = g => GC_NAMES[g] || prettyIdent(g.replace(/^GC_\d+_/, '').toLowerCase());
const modeName = g => g.replace(/^GM_/, '').replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());

function renderAtom(raw) {
  raw = raw.replace(/\s+/g, ' ').trim();
  let m;
  if ((m = raw.match(/^\(?\s*HasTrait \( playerIndex , (.+?) \)\s*\)?$/))) {
    const ts = [...m[1].matchAll(/TraitId::(\w+)/g)].map(x => traitName(x[1]));
    return 'trait ' + ts.join(' or ');
  }
  if ((m = raw.match(/^is \( GameMode , (.+?) \)$/))) {
    const ms = [...m[1].matchAll(/GM_\w+/g)].map(x => modeName(x[0]));
    return 'game mode ' + (ms.length > 1 ? ms.slice(0, -1).join(', ') + ' or ' + ms[ms.length - 1] : ms[0]);
  }
  if ((m = raw.match(/^\(?\s*player\s*\.\s*gameChanger\s*&\s*BIT\s*\(\s*(GC_\w+)\s*\)\s*\)?$/))) return 'game changer ' + gcName(m[1]);
  if (/^MaxCountOfPlayersInGame == 1$/.test(raw)) return 'single-player';
  if (/^MaxCountOfPlayersInGame != 1$/.test(raw)) return 'multiplayer';
  if ((m = raw.match(/^GameMode != (GM_\w+)$/))) return 'not ' + modeName(m[1]) + ' mode';
  if ((m = raw.match(/^GameMode == (GM_\w+)$/))) return modeName(m[1]) + ' mode';
  if ((m = raw.match(/^player\s*\.\s*fullClassId == (PFC_\w+)$/))) return (CLASSES[CLASS_IDX[m[1]]] || m[1]) + ' only';
  if ((m = raw.match(/^player\s*\.\s*fullClassId != (PFC_\w+)$/))) return 'not ' + (CLASSES[CLASS_IDX[m[1]]] || m[1]);
  if ((m = raw.match(/^player\s*\.\s*ClassID == PC_\d+_(\w+)$/))) return prettyIdent(m[1]) + ' class only';
  if ((m = raw.match(/^player\s*\.\s*ClassID != PC_\d+_(\w+)$/))) return 'not ' + prettyIdent(m[1]) + ' class';
  if (/^GameModeType \( \) == GAME_MODE_TYPE\s*::\s*NORMAL$/.test(raw)) return 'standard game mode type';
  return raw;
}
function parseCond(expr) {
  const toks = expr.match(/&&|\|\||!=|==|[!()&,]|[A-Za-z_][A-Za-z0-9_:.]*|\d+/g) || [];
  let pos = 0;
  const peek = () => toks[pos];
  function parseOr() { const parts = [parseAnd()]; while (peek() === '||') { pos++; parts.push(parseAnd()); } return parts.length === 1 ? parts[0] : { t: 'or', c: parts }; }
  function parseAnd() { const parts = [parseUn()]; while (peek() === '&&') { pos++; parts.push(parseUn()); } return parts.length === 1 ? parts[0] : { t: 'and', c: parts }; }
  function parseUn() {
    if (peek() === '!') { pos++; return { t: 'not', c: parseUn() }; }
    if (peek() === '(') {
      const save = pos; pos++;
      try {
        const e = parseOr();
        if (peek() === ')') { pos++; const nxt = peek(); if (nxt === '&' || nxt === '==' || nxt === '!=') pos = save; else return e; } else pos = save;
      } catch { pos = save; }
    }
    let raw = '', depth = 0;
    while (pos < toks.length) {
      const t = toks[pos];
      if (depth === 0 && (t === '&&' || t === '||' || t === ')')) break;
      if (t === '(') depth++; else if (t === ')') depth--;
      raw += (raw ? ' ' : '') + t; pos++;
    }
    return { t: 'atom', raw };
  }
  return parseOr();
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
/* Assemble data                                                          */
/* ====================================================================== */
const NOTES = {
  SYNERGY_INFERNAL_BARGAIN: 'Disabled in v0.774 — the source comment says "Bargain turned off completely" (its trait combination cannot be taken together).',
};

const perksRaw = parseRankArray(F_PERKS, 'Perk Perks[PERKS_COUNT]');
const synRaw = parseRankArray(F_SYN, 'Perk SynergyPerks[]');
const availExpr = parseAvailability();
const traits = parseTraits();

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
  if (ex && ex !== 'true') avail = renderAst(parseCond(ex), 0, true);
  const out = {
    id: p.id, name: p.name, desc: p.descLines.join('::'), cat,
    avail, traits: traitsIn(ex),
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
};
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(DATA));
console.log(`Wrote ${OUT}`);
console.log(`  TH4 v${VERSION} source: ${SRC}`);
console.log(`  perks: ${perks.length}, synergies: ${synergies.length}, traits: ${Object.keys(traits).length}, rank rows: ${[...perks, ...synergies].reduce((a, p) => a + p.ranks.length, 0)}`);
console.log(`  bytes: ${fs.statSync(OUT).size}`);
