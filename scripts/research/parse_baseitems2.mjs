// Parse BaseItemsData[] from BaseItems.cpp (latin1) into JSON for analysis.
import fs from 'node:fs';

const path = process.argv[2] || 'E:/source/the-hell-4-src-main/src/BaseItems.cpp';
const outPath = process.argv[3] || 'C:/Users/xenof/AppData/Local/Temp/th4_tools/baseitems2.json';
const raw = fs.readFileSync(path, 'latin1');

const startMarker = 'BaseItemsData[] = {';
const start = raw.indexOf(startMarker);
if (start < 0) throw new Error('array start not found');
let i = raw.indexOf('{', start);

// find matching closing brace for the array
function findArrayEnd(s, open) {
  let depth = 0;
  let inStr = false;
  for (let k = open; k < s.length; k++) {
    const c = s[k];
    if (inStr) {
      if (c === '\\') { k++; continue; }
      if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; continue; }
    if (c === '/' && s[k + 1] === '*') { const e = s.indexOf('*/', k + 2); k = e + 1; continue; }
    if (c === '/' && s[k + 1] === '/') { const e = s.indexOf('\n', k); k = e; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return k; }
  }
  return -1;
}
const end = findArrayEnd(raw, i);
if (end < 0) throw new Error('array end not found');
const body = raw.slice(i + 1, end);

// strip comments outside strings
function stripComments(s) {
  let out = '';
  let inStr = false;
  for (let k = 0; k < s.length; k++) {
    const c = s[k];
    if (inStr) {
      out += c;
      if (c === '\\') { out += s[++k]; continue; }
      if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; out += c; continue; }
    if (c === '/' && s[k + 1] === '*') { const e = s.indexOf('*/', k + 2); k = e + 1; continue; }
    if (c === '/' && s[k + 1] === '/') { const e = s.indexOf('\n', k); k = (e < 0 ? s.length : e); out += '\n'; continue; }
    out += c;
  }
  return out;
}

// split body into top-level rows { ... }
const rows = [];
let depth = 0, rowStart = -1, inStr = false;
const clean = stripComments(body);
for (let k = 0; k < clean.length; k++) {
  const c = clean[k];
  if (inStr) {
    if (c === '\\') { k++; continue; }
    if (c === '"') inStr = false;
    continue;
  }
  if (c === '"') { inStr = true; continue; }
  if (c === '{') { if (depth === 0) rowStart = k + 1; depth++; }
  else if (c === '}') { depth--; if (depth === 0 && rowStart >= 0) { rows.push(clean.slice(rowStart, k)); rowStart = -1; } }
}

function splitTop(s) {
  const parts = [];
  let cur = '', d = 0, inS = false;
  for (let k = 0; k < s.length; k++) {
    const c = s[k];
    if (inS) {
      cur += c;
      if (c === '\\') { cur += s[++k]; continue; }
      if (c === '"') inS = false;
      continue;
    }
    if (c === '"') { inS = true; cur += c; continue; }
    if (c === '{') { d++; cur += c; continue; }
    if (c === '}') { d--; cur += c; continue; }
    if (c === ',' && d === 0) { parts.push(cur.trim()); cur = ''; continue; }
    cur += c;
  }
  if (cur.trim().length) parts.push(cur.trim());
  return parts;
}

// ---- class masks ----
const PFC = {
  PFC_WARRIOR: 0, PFC_INQUISITOR: 1, PFC_GUARDIAN: 2, PFC_TEMPLAR: 3,
  PFC_ARCHER: 4, PFC_SCOUT: 5, PFC_SHARPSHOOTER: 6, PFC_TRAPPER: 7,
  PFC_MAGE: 8, PFC_ELEMENTALIST: 9, PFC_DEMONOLOGIST: 10, PFC_NECROMANCER: 11, PFC_BEASTMASTER: 12, PFC_WARLOCK: 13,
  PFC_MONK: 14, PFC_KENSEI: 15, PFC_SHUGOKI: 16, PFC_SHINOBI: 17,
  PFC_ROGUE: 18, PFC_ASSASSIN: 19, PFC_IRON_MAIDEN: 20, PFC_BOMBARDIER: 21, PFC_GLADIATRIX: 22,
  PFC_SAVAGE: 23, PFC_BERSERKER: 24, PFC_EXECUTIONER: 25, PFC_THRAEX: 26, PFC_MURMILLO: 27, PFC_DIMACHAERUS: 28, PFC_SECUTOR: 29, PFC_DRUID: 30,
};
const IPCM = {
  IPCM_WARRIOR: 1 << 0, IPCM_INQUISITOR: 1 << 1, IPCM_GUARDIAN: 1 << 2, IPCM_TEMPLAR: 1 << 3,
  IPCM_ARCHER: 1 << 4, IPCM_SCOUT: 1 << 5, IPCM_SHARPSHOOTER: 1 << 6, IPCM_TRAPPER: 1 << 7,
  IPCM_MAGE: 1 << 8, IPCM_ELEMENTALIST: 1 << 9, IPCM_DEMONOLOGIST: 1 << 10, IPCM_NECROMANCER: 1 << 11, IPCM_BEASTMASTER: 1 << 12, IPCM_WARLOCK: 1 << 13,
  IPCM_MONK: 1 << 14, IPCM_KENSEI: 1 << 15, IPCM_SHUGOKI: 1 << 16, IPCM_SHINOBI: 1 << 17,
  IPCM_ROGUE: 1 << 18, IPCM_ASSASSIN: 1 << 19, IPCM_IRON_MAIDEN: 1 << 20, IPCM_BOMBARDIER: 1 << 21, IPCM_GLADIATRIX: 1 << 22,
  IPCM_SAVAGE: 1 << 23, IPCM_BERSERKER: 1 << 24, IPCM_EXECUTIONER: 1 << 25, IPCM_THRAEX: 1 << 26, IPCM_MURMILLO: 1 << 27, IPCM_DIMACHAERUS: 1 << 28, IPCM_SECUTOR: 1 << 29, IPCM_DRUID: 1 << 30,
};
IPCM.IPCM_ANY_WARRIOR = IPCM.IPCM_WARRIOR | IPCM.IPCM_INQUISITOR | IPCM.IPCM_GUARDIAN | IPCM.IPCM_TEMPLAR;
IPCM.IPCM_ANY_ARCHER = IPCM.IPCM_ARCHER | IPCM.IPCM_SCOUT | IPCM.IPCM_SHARPSHOOTER | IPCM.IPCM_TRAPPER;
IPCM.IPCM_ANY_SUMMONER = IPCM.IPCM_DEMONOLOGIST | IPCM.IPCM_NECROMANCER | IPCM.IPCM_BEASTMASTER;
IPCM.IPCM_ANY_MAGE = IPCM.IPCM_MAGE | IPCM.IPCM_ELEMENTALIST | IPCM.IPCM_ANY_SUMMONER | IPCM.IPCM_WARLOCK;
IPCM.IPCM_ANY_MONK = IPCM.IPCM_MONK | IPCM.IPCM_KENSEI | IPCM.IPCM_SHUGOKI | IPCM.IPCM_SHINOBI;
IPCM.IPCM_ANY_ROGUE = IPCM.IPCM_ROGUE | IPCM.IPCM_ASSASSIN | IPCM.IPCM_IRON_MAIDEN | IPCM.IPCM_BOMBARDIER | IPCM.IPCM_GLADIATRIX;
IPCM.IPCM_ANY_GLADIATOR = IPCM.IPCM_THRAEX | IPCM.IPCM_MURMILLO | IPCM.IPCM_DIMACHAERUS | IPCM.IPCM_SECUTOR;
IPCM.IPCM_ANY_EXILE = IPCM.IPCM_EXECUTIONER | IPCM.IPCM_ANY_GLADIATOR;
IPCM.IPCM_ANY_SAVAGE = IPCM.IPCM_SAVAGE | IPCM.IPCM_BERSERKER | IPCM.IPCM_EXECUTIONER | IPCM.IPCM_ANY_GLADIATOR | IPCM.IPCM_DRUID;
IPCM.IPCM_ALL_CLASSES = 0xffffffff;

function evalMask(expr) {
  let e = expr.replace(/\bIPCM_[A-Z_]+\b/g, (m) => {
    if (!(m in IPCM)) throw new Error('unknown mask ' + m + ' in ' + expr);
    return String(IPCM[m] >>> 0);
  });
  if (!/^[0-9()|&~^<>\s]+$/.test(e)) throw new Error('bad mask expr: ' + expr);
  // eslint-disable-next-line no-new-func
  return (new Function('return (' + e + ')'))() >>> 0;
}

function num(s) {
  if (s === undefined) return 0;
  const t = s.trim();
  if (/^-?\d+$/.test(t)) return parseInt(t, 10);
  if (/^[-+*/()\d\s]+$/.test(t)) { try { return (new Function('return (' + t + ')'))(); } catch { /* */ } }
  return t;
}

const items = [];
for (const r of rows) {
  const f = splitTop(r);
  if (f.length < 56) continue;
  const maskText = f[46];
  let mask;
  try { mask = evalMask(maskText); } catch (e) { mask = -1; }
  const o = {
    baseId: num(f[0]), mode: num(f[1]), chance: num(f[2]), type: f[3].trim(), loc: f[4].trim(),
    code: f[8].trim(), name: (f[11] || '').replace(/^"|"$/g, ''), name2: (f[12] || '').replace(/^"|"$/g, ''),
    level: num(f[13]), dmgMinLow: num(f[16]), dmgMinHigh: num(f[17]), dmgMaxLow: num(f[18]), dmgMaxHigh: num(f[19]), acLow: num(f[20]), acHigh: num(f[21]), dfeMin: num(f[22]), dfeMax: num(f[23]),
    strMin: num(f[36]), strMax: num(f[37]),
    magMin: num(f[38]), magMax: num(f[39]),
    dexMin: num(f[40]), dexMax: num(f[41]),
    vitMin: num(f[42]), vitMax: num(f[43]),
    lvlMin: num(f[44]), lvlMax: num(f[45]),
    mask: mask, maskText: maskText.trim(),
    exile: f[47].trim(), spec: f[48].trim(), magic: f[49].trim(), spell: f[51].trim(),
    price: num(f[54]),
    effectCount: f.length > 56 ? f[56] : undefined,
  };
  items.push(o);
}
fs.writeFileSync(outPath, JSON.stringify(items, null, 1));
console.log('rows parsed:', rows.length, 'items:', items.length, '->', outPath);
