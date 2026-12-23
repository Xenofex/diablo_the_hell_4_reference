import fs from 'node:fs';
const raw = fs.readFileSync('E:/source/the-hell-4-src-main/src/BaseMonster.cpp', 'latin1');
const start = raw.indexOf('BaseMonsters[BM_COUNT] = {');
const body = raw.slice(start);
const parts = body.split(/\n\{\s*\n/).slice(1);
const rows = [];
for (const p of parts) {
  const idm = p.match(/^\s*(BM_[A-Z0-9_]+)/);
  if (!idm) continue;
  const valid = p.match(/^\s*BM_[A-Z0-9_]+,\s*(\d+)/);
  const nameLine = p.match(/\n\s*"([^"]+)",\s*\/\/ name/);
  const dl = p.match(/(\d+),\s*(\d+),\s*(\d+),\s*\/\/ DLVL range & MLVL/);
  const hp = p.match(/(\d+),\s*(\d+),\s*\/\/ HP range/);
  const tohit = p.match(/\n\s*(\d+),\s*(\d+),\s*(\d+),\s*(\d+),\s*\/\/ tohit/);
  const armor = p.match(/\n\s*(\d+),\s*(\d+),\s*(?:\d+\s*\|\s*)?MR_/);
  const xp = p.match(/\n\s*(\d+),\s*(\d+),\s*(\d+),?\s*\/\/ special flag for drop/);
  if (!dl || !tohit || !armor) continue;
  rows.push({ id: idm[1], name: nameLine ? nameLine[1] : '?', valid: valid ? +valid[1] : -1, dmin: +dl[1], dmax: +dl[2], mlvl: +dl[3], hpMin: hp ? +hp[1] : null, hpMax: hp ? +hp[2] : null, tohit: +tohit[1], minD: +tohit[3], maxD: +tohit[4], ac: +armor[1], xp: xp ? +xp[3] : null });
}
fs.writeFileSync('C:/Users/xenof/AppData/Local/Temp/th4_tools/monsters.json', JSON.stringify(rows, null, 1));
console.log('parsed', rows.length);
// typical (valid != 0) monsters at dlvl 13-16, mlvl 20..35, ac 20..50
for (const lvl of [13, 14, 15, 16]) {
  const arr = rows.filter(r => r.dmin <= lvl && r.dmax >= lvl && r.mlvl >= 18 && r.mlvl <= 36 && r.ac >= 20 && r.ac <= 50);
  const avg = k => Math.round(arr.reduce((s, r) => s + r[k], 0) / arr.length);
  console.log(`dlvl ${lvl}: n=${arr.length} avgMLVL ${avg('mlvl')} avgAC ${avg('ac')} avgHP ${Math.round(arr.reduce((s,r)=>s+(r.hpMin+r.hpMax)/2,0)/arr.length)} avgXP ${avg('xp')} | examples: ${arr.slice(0,6).map(r=>r.name+'(HP'+r.hpMin+'-'+r.hpMax+',xp'+r.xp+',AC'+r.ac+',mlvl'+r.mlvl+')').join(', ')}`);
}
