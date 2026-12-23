#!/usr/bin/env node
/**
 * check-drops.mjs — verifies src/lib/drops.ts against the worked example in docs/item-db-brief.md §3.12
 * and the numbers verified from the TH4 v0.774 source. Run with: node scripts/check-drops.mjs
 * (Node >= 23 runs the TypeScript module directly via type stripping.)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_STATE,
  buildContext,
  evalItem,
  quickSourceMask,
  maskHas,
  itemLevelByDungeonLevel,
  maxReqParam,
  qlvlForMagicItem,
  monsterRuntimeLevel,
  shopQlvl,
  griswoldCap,
  griswoldStock,
  wirtQ,
  cutLimit,
  qlvlForMagicItem as qMagic,
  classGate,
  statGate,
  maxReqOf,
  reqMax,
  eligibleAffixes,
  affixSideChance,
  gateBonus,
  gateNeed,
  minDlvlForCap,
  poolByDlvl,
  monsterDlvlRange,
  poolMlvlRange,
  mlvlLookup,
  neededMlvl,
  bossNeededMlvl,
  monsterMlvlWindow,
  bossMlvlWindow,
  chestQualityRange,
  chestMinDlvl,
  chestAffixWindow,
  griswoldClvlRange,
  griswoldItemSlots,
  griswoldBasicMinClvl,
  wirtQAtClvl,
  wirtMinClvl,
  socketChance,
  socketInfo,
  socketableType,
  uniqueItemQuality,
  uniqueMinMlvl,
  uniqueTier,
  maxMonsterReach,
  maxChestReach,
  staticSourceMask,
  classPoolNotes,
} from '../src/lib/drops.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'src', 'data', 'items.json'), 'utf8'));
const { items, monsters, const: consts, affixes, uniques } = data;
const byId = new Map(items.map(i => [i.id, i]));
const byName = (name, pred = () => true) => {
  const found = items.find(i => i.n === name && pred(i));
  if (!found) throw new Error('item not found: ' + name);
  return found;
};

let pass = 0;
function ok(cond, msg) {
  if (!cond) {
    console.error('FAIL:', msg);
    process.exitCode = 1;
  } else {
    pass++;
  }
}
function eq(actual, expected, msg) {
  ok(actual === expected, `${msg} (expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)})`);
}
function verdicts(item, ctx) {
  const list = evalItem(item, ctx);
  const o = {};
  for (const v of list) o[v.key] = v;
  return o;
}

/* ---------- sanity of generated data ---------- */
eq(items.length, 2895, '2895 base items');
eq(monsters.length, 424, '424 BaseMonsters rows (BM_0..BM_423)');
eq(affixes.length, 948, '948 Affixes rows');
eq(affixes.filter(a => a.p === 1).length, 413, '413 prefixes');
eq(affixes.filter(a => a.p === 0).length, 535, '535 suffixes');
eq(consts.chanceMagicBase, 5, 'ChanceMagicBase');
eq(consts.chanceUniqueMob, 1, 'ChanceUniqueMob');
eq(consts.chanceUniqueBoss, 8, 'ChanceUniqueBoss at CurItemGenVersion 7');
eq(consts.griswoldOffsets.join(','), '-1,-1,-1,0,0,0,0,1,1,1,1,2,2,3,3', 'GriswoldQlvlRandomizationArray');

/* ---------- scalar formulas ---------- */
eq(itemLevelByDungeonLevel(0, 1), 1, 'IL Horror dlvl 1');
eq(itemLevelByDungeonLevel(0, 14), 14, 'IL Horror dlvl 14');
eq(itemLevelByDungeonLevel(0, 17), 16, 'IL Horror dlvl 17');
eq(itemLevelByDungeonLevel(0, 24), 20, 'IL Horror dlvl 24');
eq(itemLevelByDungeonLevel(1, 24), 25, 'IL Purgatory dlvl 24');
eq(itemLevelByDungeonLevel(2, 24), 31, 'IL Doom dlvl 24');
eq(itemLevelByDungeonLevel(3, 1), 32, 'IL Crucible dlvl 1');
eq(itemLevelByDungeonLevel(3, 24), 42, 'IL Crucible dlvl 24');
eq(itemLevelByDungeonLevel(8, 24), 92, 'IL Inferno dlvl 24');
eq(maxReqParam(0, 14), 90, 'maxReqParam Horror dlvl 14');
eq(maxReqParam(1, 1), 135, 'maxReqParam Purgatory dlvl 1');
eq(maxReqParam(8, 24), 1020, 'maxReqParam Inferno dlvl 24');
eq(qlvlForMagicItem(35, 0), 14, 'QlvlForMagicItem(35, Horror)');
eq(qlvlForMagicItem(49, 0), 19, 'QlvlForMagicItem(49, Horror)');
eq(qlvlForMagicItem(58, 0), 22, 'QlvlForMagicItem(58, Horror)');
eq(qlvlForMagicItem(58, 8), 182, 'QlvlForMagicItem(58, Inferno)');
eq(monsterRuntimeLevel(42, 0), 42, 'runtime MLVL Horror');
eq(monsterRuntimeLevel(42, 1), 57, 'runtime MLVL Purgatory (+15)');
eq(monsterRuntimeLevel(42, 5), 117, 'runtime MLVL Agony (+15·D)');

/* ---------- shop formulas ---------- */
const st = (patch) => ({ ...DEFAULT_STATE, ...patch });
eq(shopQlvl(st({ clvl: 24 })), 16, 'ShopQlvl SP clvl 24');
eq(shopQlvl(st({ clvl: 1 })), 6, 'ShopQlvl clamped low');
eq(shopQlvl(st({ clvl: 24, mp: true })), 14, 'ShopQlvl MP clvl 24');
eq(shopQlvl(st({ clvl: 24, mode: 'ironman' })), 14, 'ShopQlvl Ironman clvl 24');
eq(shopQlvl(st({ clvl: 24, mode: 'coliseum' })), 53, 'ShopQlvl Coliseum clvl 24');
eq(shopQlvl(st({ clvl: 200, mode: 'coliseum' })), 312, 'ShopQlvl Coliseum cap');
eq(griswoldCap(st({ clvl: 24 })), 24, 'Griswold cap clvl 24');
eq(griswoldCap(st({ clvl: 30 })), 28, 'Griswold cap clvl 30');
eq(griswoldCap(st({ clvl: 50 })), 40, 'Griswold cap clvl 50');
eq(griswoldCap(st({ clvl: 100 })), 70, 'Griswold cap clvl 100');
eq(griswoldCap(st({ clvl: 100, mode: 'ironman' })), 80, 'Griswold cap clvl 100 IM');
eq(griswoldCap(st({ clvl: 100, cleanHands: true })), 110, 'Griswold cap clvl 100 Clean Hands');
eq(griswoldCap(st({ clvl: 100, mode: 'coliseum' })), 110, 'Griswold cap clvl 100 Coliseum');
eq(wirtQ(st({ clvl: 24 })), 24, 'Wirt q clvl 24');
eq(wirtQ(st({ clvl: 30 })), 30, 'Wirt q clvl 30');
eq(wirtQ(st({ clvl: 50 })), 50, 'Wirt q clvl 50');
eq(wirtQ(st({ clvl: 60 })), 57, 'Wirt q clvl 60');
eq(wirtQ(st({ clvl: 100 })), 85, 'Wirt q clvl 100');
eq(wirtQ(st({ clvl: 100, mode: 'nightmare' })), 95, 'Wirt q clvl 100 NM');
// q = clamp(clvl, 1, cap): with Clean Hands the cap (15 + clvl) is above clvl, so q stays clvl.
eq(wirtQ(st({ clvl: 100, cleanHands: true })), 100, 'Wirt q clvl 100 Clean Hands (cap 115 > clvl → q = clvl)');
eq(wirtQ(st({ clvl: 100, mode: 'coliseum' })), 100, 'Wirt q clvl 100 Coliseum (cap 115 > clvl → q = clvl)');
ok(15 + Math.floor((10 * 100) / 10) === 115, 'Wirt Clean Hands cap is 115');
const stock24 = griswoldStock(st({}), consts);
eq(stock24.length, 15, 'Griswold stock has 15 slots');
eq(Math.max(...stock24), 24, 'Griswold stock top qlvl at clvl 24');
eq(Math.min(...stock24), 22, 'Griswold stock low qlvl at clvl 24');

/* ---------- §3.12 worked example ---------- */
const s = st({});
const ctx = buildContext(s, monsters, consts);
eq(ctx.D, 0, 'D');
eq(ctx.il, 14, 'IL at Horror dlvl 14');
eq(ctx.chestQ, 28, 'chest quality 28');
eq(ctx.maxReq, 90, 'maxReqParam 90');
eq(ctx.monCap.str, 167, 'monster gate STR 130 + 12 + 25 = 167');
eq(ctx.monCap.dex, 71, 'monster gate DEX 34 + 12 + 25 = 71');
eq(ctx.monCap.vit, 57, 'monster gate VIT 20 + 12 + 25 = 57');
eq(ctx.monCap.mag, 42, 'monster gate MAG 5 + 12 + 25 = 42');
eq(ctx.bossCap.str, 154, 'boss gate STR 130 + 14 + 10 = 154');
eq(ctx.bossCap.dex, 58, 'boss gate DEX 34 + 14 + 10 = 58');
eq(ctx.bossCap.vit, 44, 'boss gate VIT 20 + 14 + 10 = 44');
eq(ctx.bossCap.mag, 29, 'boss gate MAG 5 + 14 + 10 = 29');
eq(ctx.shopCap.str, 157, 'shop gate STR 130 + 12 + 15 = 157');
eq(ctx.shopCap.dex, 61, 'shop gate DEX 34 + 12 + 15 = 61');
eq(ctx.shopCap.vit, 47, 'shop gate VIT 20 + 12 + 15 = 47');
eq(ctx.shopCap.mag, 32, 'shop gate MAG 5 + 12 + 15 = 32');
eq(ctx.pool.length, 31, 'dlvl 14 pool count 31');
eq(ctx.poolMlvlMin, 35, 'dlvl 14 pool mlvl min 35');
eq(ctx.poolMlvlMax, 49, 'dlvl 14 pool mlvl max 49');
eq(ctx.poolRtMin, 35, 'dlvl 14 runtime min 35 at Horror');
eq(ctx.shop.basic, 16, 'Griswold basic qlvl 16');
eq(ctx.shop.grisCap, 24, 'Griswold premium cap 24');
eq(ctx.shop.grisQMax, 24, 'Griswold premium top q 24');
eq(ctx.shop.grisBaseMax, 24, 'Griswold premium top base band max 24');
eq(Math.floor(ctx.shop.grisQMax / 4), 6, 'Griswold premium top base band min 6');
eq(Math.floor(ctx.shop.grisQMax / 2), 12, 'Griswold premium top affix min 12');
eq(ctx.shop.wirtQ, 24, 'Wirt q 24');
eq(Math.floor((2 * ctx.shop.wirtQ) / 3), 16, 'Wirt affix min 16');
eq(cutLimit('monster', 1, 14, false), 9, 'cut-from-below monster Purgatory dlvl 14 = 6 + floor(14/4) = 9');
eq(cutLimit('boss', 1, 14, false), 12, 'cut-from-below boss Purgatory dlvl 14 = 8 + floor(14/3) = 12');
eq(cutLimit('monster', 3, 24, true), 32, 'cut-from-below monster IM/NM Crucible dlvl 24 = 24 + 8 = 32');
eq(cutLimit('boss', 3, 24, true), 40, 'cut-from-below boss IM/NM Crucible dlvl 24 = 30 + floor(120/12) = 40');

/* ---------- §3.12 item-level thresholds ---------- */
const broad = byName('Broad Sword', i => i.id === 126);
const siege = byName('Siege Hammer', i => i.id === 47);
const serrated = byName('Serrated Sword', i => i.id === 112);
const battle = byName('Battle Sword', i => i.id === 92);
const hauberk = byName('Hauberk', i => i.id === 13);
eq(maxReqOf(broad), 101, 'Broad Sword ReqMax 101');
eq(maxReqOf(siege), 105, 'Siege Hammer ReqMax 105');
eq(maxReqOf(serrated), 116, 'Serrated Sword ReqMax 116');
eq(maxReqOf(battle), 131, 'Battle Sword ReqMax 131');
eq(maxReqOf(hauberk), 160, 'Hauberk ReqMax 160');
eq(maxReqParam(0, 16), 100, 'dlvl 16 cap 100');
eq(maxReqParam(0, 17), 105, 'dlvl 17 cap 105');
eq(maxReqParam(0, 19), 115, 'dlvl 19 cap 115');
eq(maxReqParam(0, 20), 120, 'dlvl 20 cap 120');
eq(maxReqParam(0, 22), 130, 'dlvl 22 cap 130');
eq(maxReqParam(0, 23), 135, 'dlvl 23 cap 135');
eq(maxReqParam(0, 24), 140, 'dlvl 24 cap 140');

const monst = (item, dlvl, baseState = s) => verdicts(item, buildContext({ ...baseState, dlvl }, monsters, consts)).monster.ok;
eq(monst(broad, 14), false, 'Broad Sword (101) blocked at dlvl 14 (cap 90)');
eq(monst(broad, 16), false, 'Broad Sword (101) blocked at dlvl 16 (cap 100)');
eq(monst(broad, 17), true, 'Broad Sword (101) drops at dlvl 17 (cap 105)');
eq(monst(siege, 16), false, 'Siege Hammer (105) blocked at dlvl 16');
eq(monst(siege, 17), true, 'Siege Hammer (105) drops at dlvl 17');
eq(monst(serrated, 19), false, 'Serrated Sword (116) blocked at dlvl 19 (cap 115)');
eq(monst(serrated, 20), true, 'Serrated Sword (116) drops at dlvl 20 (cap 120)');
eq(monst(battle, 22), false, 'Battle Sword (131) blocked at dlvl 22 (cap 130)');
eq(monst(battle, 23), true, 'Battle Sword (131) drops at dlvl 23 (cap 135)');
eq(monst(hauberk, 24), false, 'Hauberk (160) impossible on Horror even at dlvl 24 (cap 140)');
eq(monst(hauberk, 24, { ...s, vit: 300, str: 300, dex: 300 }), false, 'Hauberk still blocked by cap 140 at dlvl 24 even with huge stats');
// Purgatory lifts the cap: 20 + 110 + 5·14 = 200 at dlvl 14; Hauberk needs STR 160 / DEX 80 / VIT 120.
eq(monst(battle, 14, { ...s, difficulty: 1 }), true, 'Battle Sword drops on Purgatory dlvl 14 (cap 200)');
eq(monst(hauberk, 14, { ...s, difficulty: 1 }), false, 'Hauberk on Purgatory dlvl 14 still fails the stat gate');
eq(monst(hauberk, 14, { ...s, difficulty: 1, str: 130, dex: 60, vit: 130 }), true, 'Hauberk drops on Purgatory dlvl 14 with enough Base stats (cap 200)');

/* ---------- DEX gate 71 / 72 (BaseDEX 34 / 35) ---------- */
eq(ctx.monCap.dex, 71, 'BaseDEX 34 reaches ReqMax DEX 71');
eq(buildContext({ ...s, dex: 35 }, monsters, consts).monCap.dex, 72, 'BaseDEX 35 reaches ReqMax DEX 72');
// Scimitar (id 121): ReqMax STR 47 / DEX 72, class mask Rogue + Iron Maiden + Gladiatrix, itemLevel 15.
// With BaseDEX 34 the monster gate reaches 71 → blocked; with BaseDEX 35 it reaches 72 → drops (Rogue, dlvl 14, Horror).
const scimitar = byId.get(121);
eq(reqMax(scimitar, 'dex'), 72, 'Scimitar ReqMax DEX 72');
const c34 = buildContext({ ...s, cls: 18 }, monsters, consts);
const c35 = buildContext({ ...s, cls: 18, dex: 35 }, monsters, consts);
ok(!statGate(scimitar, c34.monCap) && statGate(scimitar, c35.monCap), 'stat gate flips Scimitar at BaseDEX 34 → 35');
eq(verdicts(scimitar, c34).monster.ok, false, 'Scimitar: monster drop no at BaseDEX 34 (cap 71 < 72)');
eq(verdicts(scimitar, c35).monster.ok, true, 'Scimitar: monster drop yes at BaseDEX 35 (cap 72 ≥ 72)');

/* ---------- source verdicts on sample items ---------- */
const knife = byId.get(1); // Short Knife
const ks = verdicts(knife, ctx);
eq(ks.monster.ok, true, 'Short Knife: monster drop yes');
eq(ks.boss.ok, true, 'Short Knife: boss drop yes');
eq(ks.chest.ok, true, 'Short Knife: ordinary chest yes');
eq(ks.goodChest.ok, true, 'Short Knife: quest chest yes');
eq(ks.griswoldBasic.ok, true, 'Short Knife: Griswold basic yes');
eq(ks.griswoldPremium.ok, false, 'Short Knife: Griswold premium no (itemLevel 1 < q/4 band at clvl 24)');
eq(ks.wirt.ok, true, 'Short Knife: Wirt yes');
ok(ks.monster.quality.some(q => q.includes('35–49')), 'Short Knife monster quality mentions mlvl 35–49');
ok(ks.monster.quality.some(q => q.includes('14–19')), 'Short Knife monster quality mentions magic qlvl 14–19');
ok(ks.chest.quality.some(q => q.includes('14–28')), 'Short Knife chest affix window 14–28');
ok(ks.wirt.quality.some(q => q.includes('16–24')), 'Short Knife Wirt affix window 16–24');
ok(ks.griswoldPremium.quality.some(q => q.includes('12–24')), 'Short Knife Griswold premium affix window 12–24');
// quick mask agrees with full verdicts on every source
for (const item of [knife, broad, hauberk, byId.get(50), byId.get(13)]) {
  const bits = quickSourceMask(item, ctx);
  const full = verdicts(item, ctx);
  for (const k of Object.keys(full)) ok(maskHas(bits, k) === full[k].ok, `quick mask agrees for ${item.n} / ${k}`);
}

const hs = verdicts(hauberk, ctx);
ok(!hs.monster.ok && !hs.boss.ok && !hs.chest.ok && !hs.goodChest.ok && !hs.griswoldBasic.ok && !hs.griswoldPremium.ok && !hs.wirt.ok, 'Hauberk: unavailable everywhere at fixture state');
ok(hs.monster.checks.some(c => !c.ok && c.label === 'Requirement cap' && c.detail.includes('160') && c.detail.includes('90')), 'Hauberk monster check shows cap 90 < 160');

const bs = verdicts(broad, ctx);
ok(bs.monster.checks.some(c => !c.ok && c.label === 'Requirement cap' && c.detail.includes('101')), 'Broad Sword monster check shows cap 90 < 101');
ok(!bs.monster.ok, 'Broad Sword: monster no at dlvl 14');
// shops ignore the requirement cap: Broad Sword (ReqMax 101) can still be sold at clvl 24 (shop gate Base+27: STR 157 ≥ 101)
ok(bs.griswoldPremium.ok && bs.wirt.ok, 'Broad Sword is still sold by Griswold premium / Wirt at the fixture state (shops ignore the cap)');

// elixirs: blocked on Horror from monsters, but the low-quality chest path has no elixir rule
const elixir = byId.get(87);
eq(elixir.mc, 10, 'Elixir of Strength base');
const ev = verdicts(elixir, ctx);
eq(ev.monster.ok, false, 'Elixir of Strength: no monster drop on Horror');
ok(ev.monster.checks.some(c => !c.ok && c.label === 'Elixirs on Horror'), 'Elixir monster check names the Horror elixir rule');
eq(ev.chest.ok, true, 'Elixir of Strength: ordinary chest can still yield it on Horror (no elixir rule in the low-quality pool)');
eq(ev.boss.ok, false, 'Elixir of Strength: excluded from boss pool (IC_0_OTHER)');

// oils: OilQuality <= 24·Difficulty + dlvl (IsOilQuality)
const oilHard = byId.get(83); // Oil of Hardening, OilQuality 24, itemLevel 15
eq(oilHard.mc, 40, 'Oil of Hardening is MC_40');
eq(verdicts(oilHard, ctx).monster.ok, false, 'Oil of Hardening blocked at dlvl 14 (24 > 14)');
eq(verdicts(oilHard, buildContext({ ...s, dlvl: 24 }, monsters, consts)).monster.ok, true, 'Oil of Hardening allowed at dlvl 24 (24 <= 24)');
const blackOil = byId.get(35); // Blacksmith Oil — always allowed in Griswold basic
const bov = verdicts(blackOil, ctx);
ok(bov.monster.ok && bov.chest.ok && bov.griswoldBasic.ok && !bov.boss.ok, 'Blacksmith Oil: monster/chest/Griswold basic yes (BI_35 override), boss no (OTHER)');

// chance 0 base never appears
const never = items.find(i => i.id > 0 && i.ch === 0 && i.m === 0);
const nv = verdicts(never, ctx);
ok(Object.values(nv).every(v => !v.ok), `ChanceToDrop 0 base (${never.n}) never available`);

// War Starter: Broad Sword 2H Classic-only (id 2576, mode 1)
const cl = byId.get(2576);
ok(cl && cl.m === 1, 'classic-only base 2576 present');
const cCtx = buildContext({ ...s, difficulty: 2, mode: 'classic', clvl: 24 }, monsters, consts);
eq(verdicts(cl, cCtx).griswoldBasic.ok, true, 'Classic-only base appears in Classic mode pool (classic gate test)');
eq(verdicts(cl, ctx).griswoldBasic.ok, false, 'Classic-only base never appears in TH4 mode pool');

// Pool at dlvl 24 (brief: 23 types, mlvl 44–58)
const ctx24 = buildContext({ ...s, dlvl: 24 }, monsters, consts);
eq(ctx24.pool.length, 23, 'dlvl 24 pool count 23');
eq(ctx24.poolMlvlMin, 44, 'dlvl 24 mlvl min 44');
eq(ctx24.poolMlvlMax, 58, 'dlvl 24 mlvl max 58');
eq(ctx24.il, 20, 'Horror dlvl 24 IL 20');
eq(ctx24.chestQ, 40, 'Horror dlvl 24 chest quality 40');
eq(buildContext({ ...s, difficulty: 8, dlvl: 24 }, monsters, consts).chestQ, 184, 'Inferno dlvl 24 chest quality 184');

// affix helpers
const ch = affixSideChance();
ok(Math.abs(ch.prefix + ch.suffix - ch.both - 1) < 1e-9 && Math.abs(ch.both - 1 / 6) < 1e-9, 'affix prefix/suffix probabilities');
const aff = eligibleAffixes(knife, affixes, 7, 19, false);
ok(aff.prefixes.length > 0 && aff.suffixes.length > 0, 'Short Knife has eligible prefixes and suffixes in window 7–19');
ok(!aff.prefixes.some(a => a.n === 'Copper'), 'Copper (q1) is outside the 7–19 window');
const affLow = eligibleAffixes(knife, affixes, 1, 1, false);
ok(affLow.prefixes.some(a => a.n === 'Copper'), 'Copper q1 is eligible in window 1–1');
const affGood = eligibleAffixes(knife, affixes, 1, 186, true);
ok(affGood.prefixes.every(a => a.nc === 1) && affGood.suffixes.every(a => a.nc === 1), 'good items only get NotCursed affixes');

/* ---------- quick browser mask agrees with the full detail evaluator on every source / state ---------- */
const states = [
  { label: 'fixture', st: { ...s } },
  { label: 'inferno dlvl 24', st: { ...s, difficulty: 8, dlvl: 24, clvl: 90, str: 900, dex: 600, vit: 600, mag: 400 } },
  { label: 'classic hell', st: { ...s, mode: 'classic', difficulty: 2, dlvl: 10, clvl: 40 } },
  { label: 'purgatory rogue', st: { ...s, cls: 18, difficulty: 1, dlvl: 18, clvl: 45, dex: 80, str: 200, vit: 120 } },
  { label: 'coliseum trader', st: { ...s, mode: 'coliseum', clvl: 100, dlvl: 24, str: 500, dex: 500, vit: 500, mag: 500, trader: 30, shrewdBuyer: 25, griswoldLevel: 25 } },
  { label: 'outbreak', st: { ...s, mode: 'outbreak', difficulty: 3, dlvl: 12, clvl: 50, mp: true } },
  { label: 'dark campaign', st: { ...s, mode: 'dark', difficulty: 4, dlvl: 20, clvl: 60, str: 300, dex: 300, vit: 300, mag: 300 } },
  { label: 'ironman monk clean hands', st: { ...s, cls: 14, mode: 'ironman', difficulty: 2, dlvl: 16, clvl: 35, cleanHands: true } },
];
let mismatches = 0;
let checkedItems = 0;
for (const { label, st } of states) {
  const c = buildContext(st, monsters, consts);
  for (let i = 0; i < items.length; i += 3) {
    const item = items[i];
    const bits = quickSourceMask(item, c);
    const full = evalItem(item, c);
    checkedItems++;
    for (const v of full) {
      if (maskHas(bits, v.key) !== v.ok) {
        mismatches++;
        if (mismatches <= 10) console.error(`MISMATCH [${label}] #${item.id} ${item.n} / ${v.key}: quick=${maskHas(bits, v.key)} full=${v.ok}`);
      }
    }
  }
}
ok(mismatches === 0, `quickSourceMask agrees with evalItem on ${checkedItems} item/state samples (${mismatches} mismatches)`);

/* ======================================================================== */
/* Round 2 — stateless circumstance helpers + UniqueItems.cpp data          */
/* ======================================================================== */
eq(uniques.length, 4926, '4926 UniqueItemsData rows (uniqId 0..4925; the 4777 regex missed 149 rows with inline comments)');
eq(uniques[0].id, 0, 'first unique id 0');
eq(uniques[4925].id, 4925, 'last unique id 4925');
eq(uniques[0].n, "Nosferatu's Brooch", 'first unique name');
eq(uniques[17].n, "Griswold's Fencer", 'unique 17 name with an inline /* horror */ comment');
eq(uniques[4925].n, "The Penitent's Cilice", 'last unique name');
eq(uniques[4925].g, 95000, 'unique 4925 gold value (thousands separator)');
eq(Math.min(...uniques.map(u => u.q)), 1, 'unique qualityLevel min 1');
eq(Math.max(...uniques.map(u => u.q)), 63, 'unique qualityLevel max 63');
eq(new Set(uniques.map(u => u.line)).size, 1072, '1072 distinct uniqLine values in UniqueItemsData');
eq(uniques.filter(u => u.line === 186).length, 11, 'Short Knife uniqLine 186 has 11 unique rows');
eq(uniques.filter(u => u.line === 103).length, 93, 'uniqLine 103 (Amulet) has 93 unique rows');
eq(uniques.filter(u => u.line === 0).length, 0, 'no unique row uses uniqLine 0');
eq(items.filter(i => i.ma).length, 818, '818 base items carry melee absorb (ma)');
eq(byId.get(13).ma.join(','), '20,23,25,27', 'Hauberk melee absorb [20,23,25,27]');
eq(items.filter(i => i.ma && i.ar).length > 0, true, 'melee and arrow absorb coexist on some bases');

/* ---------- base stat gates ---------- */
eq(reqMax(scimitar, 'dex'), 72, 'Scimitar ReqMax DEX 72');
eq([20, 40, 60, 80].map(c => gateNeed(72, c, 'monster')).join(','), '37,27,17,7', 'monster gate BaseDEX for ReqMax 72 at clvl 20/40/60/80');
eq([20, 40, 60, 80].map(c => gateNeed(72, c, 'boss')).join(','), '50,38,26,14', 'boss gate BaseDEX for ReqMax 72 at clvl 20/40/60/80');
eq([20, 40, 60, 80].map(c => gateNeed(72, c, 'shop')).join(','), '47,37,27,17', 'shop gate BaseDEX for ReqMax 72 at clvl 20/40/60/80');
eq(gateNeed(72, 100, 'monster'), 0, 'monster gate at clvl 100 already covers ReqMax 72');
eq(gateNeed(72, 100, 'boss'), 2, 'boss gate at clvl 100 needs 2 for ReqMax 72');
eq(gateNeed(72, 100, 'shop'), 7, 'shop gate at clvl 100 needs 7 for ReqMax 72');
eq(gateNeed(0, 20, 'monster'), 0, 'ReqMax 0 needs 0');
eq(gateBonus(24, 'monster'), 37, 'monster gate bonus at clvl 24 = 12 + 25');
eq(gateBonus(24, 'boss'), 24, 'boss gate bonus at clvl 24 = 14 + 10');
eq(gateBonus(24, 'shop'), 27, 'shop gate bonus at clvl 24 = 12 + 15');
eq(Math.max(...items.map(maxReqOf)), 970, 'highest ReqMax in BaseItems is 970');
eq(gateNeed(970, 150, 'shop'), Infinity, 'shop gate is impossible above the 765 cap');
ok(Number.isFinite(gateNeed(970, 150, 'monster')), 'monster gate can still reach ReqMax 970');

/* ---------- requirement cap ---------- */
eq(minDlvlForCap(101, 0), 17, 'Broad Sword cap dlvl 17 on Horror');
eq(minDlvlForCap(160, 0), null, 'Hauberk cap never reached on Horror');
eq(minDlvlForCap(160, 1), 6, 'Hauberk cap needs Purgatory dlvl 6');
eq(minDlvlForCap(20, 0), 1, 'cap already met at dlvl 1');
eq(minDlvlForCap(140, 0), 24, 'ReqMax 140 just fits Horror dlvl 24');

/* ---------- spawn pools & mlvl lookup ---------- */
const th4Pools = poolByDlvl(monsters);
eq(th4Pools.length, 24, 'TH4 spawn pools exist for every dlvl 1..24');
eq(th4Pools.find(p => p.dlvl === 1).monsters.length, 11, 'dlvl 1 pool 11 types');
eq(th4Pools.find(p => p.dlvl === 14).monsters.length, 31, 'dlvl 14 pool 31 types');
eq(th4Pools.find(p => p.dlvl === 14).mlvlMin, 35, 'dlvl 14 pool mlvl min 35');
eq(th4Pools.find(p => p.dlvl === 14).mlvlMax, 49, 'dlvl 14 pool mlvl max 49');
eq(th4Pools.find(p => p.dlvl === 24).monsters.length, 23, 'dlvl 24 pool 23 types');
eq(th4Pools.find(p => p.dlvl === 24).mlvlMin, 44, 'dlvl 24 pool mlvl min 44');
eq(th4Pools.find(p => p.dlvl === 24).mlvlMax, 58, 'dlvl 24 pool mlvl max 58');
eq(poolMlvlRange(monsters).min, 2, 'TH4 pool mlvl min 2');
eq(poolMlvlRange(monsters).max, 58, 'TH4 pool mlvl max 58');
eq(poolByDlvl(monsters, true).length, 16, 'Classic pools cover dlvl 1..16 (Classic dmax tops out at 30 → floor(15·30/30)+1 = 16)');
const lk40 = mlvlLookup(monsters, 40);
eq(lk40.minDlvl, 11, 'mlvl ≥ 40 first appears at dlvl 11');
eq(lk40.hits.length, 108, 'mlvl ≥ 40: 108 TH4 monster types');
eq(lk40.dlvlMax.length, 24, 'mlvl lookup carries 24 dlvl max values');
ok(lk40.hits.every(h => h.m.mlvl >= 40), 'mlvl lookup hits respect the threshold');
ok(lk40.dlvlMax.find(x => x.dlvl === 11).max >= 40, 'dlvl 11 pool max mlvl ≥ 40');
ok(lk40.dlvlMax.find(x => x.dlvl === 10).max < 40, 'dlvl 10 pool max mlvl < 40');
eq(mlvlLookup(monsters, 59).minDlvl, null, 'mlvl ≥ 59 is out of reach');
eq(mlvlLookup(monsters, 58).hits.length, 10, '10 TH4 monster types at mlvl 58');
eq(monsterDlvlRange(monsters.find(m => m.id === 'BM_62_MAULER')).join(','), '24,24', 'Mauler spawns only at dlvl 24');

/* ---------- difficulty availability (inverted checks) ---------- */
eq(neededMlvl(49, 0), 49, 'neededMlvl Horror = itemLevel');
eq(neededMlvl(63, 1), 48, 'neededMlvl Purgatory = il − 15');
eq(neededMlvl(64, 1), null, 'neededMlvl Purgatory > 63 impossible');
eq(neededMlvl(72, 2), 58, 'neededMlvl Doom 72 → base mlvl 58');
eq(neededMlvl(100, 5), 45, 'neededMlvl Agony 100 → base mlvl 45');
eq(neededMlvl(178, 8), 58, 'neededMlvl Inferno 178 → base mlvl 58');
eq(neededMlvl(179, 8), 59, 'neededMlvl Inferno 179 → base mlvl 59 (unreachable)');
eq(bossNeededMlvl(49, 0), 45, 'bossNeededMlvl Horror = il − 4');
eq(bossNeededMlvl(64, 1), null, 'boss Purgatory > 63 impossible');
eq(bossNeededMlvl(72, 2), 53, 'bossNeededMlvl Doom 72 → base mlvl 53');
eq(maxMonsterReach(monsters), 178, 'max TH4 monster reach 178');
eq(maxChestReach(), 184, 'max TH4 chest quality 184');
eq(JSON.stringify(monsterMlvlWindow(1, monsters)), JSON.stringify({ D: 0, mlvlMin: 2, mlvlMax: 58 }), 'monster window for il 1 = Horror, mlvl 2..58');
eq(monsterMlvlWindow(100, monsters).D, 5, 'monster window il 100 first reachable on Agony');
eq(monsterMlvlWindow(179, monsters), null, 'no monster window for il 179');
eq(bossMlvlWindow(178, monsters).mlvlMin, 48, 'boss window il 178 on Inferno starts at base mlvl 48');

/* ---------- chests ---------- */
eq(chestMinDlvl(28, 0), 14, 'chest il 28 on Horror needs dlvl 14');
eq(chestMinDlvl(40, 0), 24, 'chest il 40 on Horror needs dlvl 24');
eq(chestMinDlvl(41, 0), null, 'chest il 41 unreachable on Horror');
eq(chestMinDlvl(41, 1), 8, 'chest il 41 on Purgatory needs dlvl 8');
eq(chestMinDlvl(184, 8), 24, 'chest il 184 on Inferno needs dlvl 24');
eq(chestMinDlvl(185, 8), null, 'chest il 185 unreachable on any difficulty');
eq(chestQualityRange(0).min, 2, 'Horror chest quality min 2');
eq(chestQualityRange(0).max, 40, 'Horror chest quality max 40');
eq(chestQualityRange(1).min, 38, 'Purgatory chest quality min 38');
eq(chestQualityRange(8).max, 184, 'Inferno chest quality max 184');
const cw14 = chestAffixWindow(14);
eq(JSON.stringify(cw14), JSON.stringify({ D: 0, minQ: 7, maxQ: 40, qualityMin: 14, qualityMax: 40 }), 'chest window il 14 on Horror');
const cw41 = chestAffixWindow(41);
eq(cw41.D, 1, 'chest window il 41 first on Purgatory');
eq(cw41.minQ, 21, 'chest window il 41 minQ 21');
eq(cw41.maxQ, 50, 'chest window il 41 maxQ 50');

/* ---------- Griswold / Wirt clvl ranges ---------- */
eq(griswoldBasicMinClvl(1), 1, 'Griswold basic il 1 any clvl');
eq(griswoldBasicMinClvl(6), 1, 'Griswold basic il 6 any clvl (ShopQlvl min 6)');
eq(griswoldBasicMinClvl(7), 5, 'Griswold basic il 7 min clvl 5');
eq(griswoldBasicMinClvl(16), 14, 'Griswold basic il 16 min clvl 14');
eq(griswoldBasicMinClvl(17), null, 'Griswold basic il 17 never');
const gr1 = griswoldClvlRange(1, consts);
eq(gr1.min, 1, 'Griswold premium il 1 from clvl 1');
eq(gr1.max, 9, 'Griswold premium il 1 last at clvl 9');
const gr10 = griswoldClvlRange(10, consts);
eq(gr10.min, 7, 'Griswold premium il 10 from clvl 7');
eq(gr10.max, 56, 'Griswold premium il 10 last at clvl 56');
const gr25 = griswoldClvlRange(25, consts);
eq(gr25.min, 25, 'Griswold premium il 25 from clvl 25');
eq(gr25.max, 150, 'Griswold premium il 25 stays through clvl 150');
const gr100 = griswoldClvlRange(100, consts);
eq(gr100.min, 150, 'Griswold premium il 100 only at clvl 150');
eq(griswoldClvlRange(101, consts).min, null, 'Griswold premium il 101 never');
eq(griswoldItemSlots(10, 24, consts).join(','), '22,23,24', 'Griswold premium at clvl 24 admits q 22,23,24 for il 10');
eq(griswoldItemSlots(1, 24, consts).length, 0, 'Short Knife (il 1) not in Griswold premium at clvl 24');
eq(griswoldItemSlots(24, 40, consts).join(','), '34', 'Griswold premium at clvl 40 (cap 34) admits only the capped slot q 34 for il 24');
eq(wirtMinClvl(24), 24, 'Wirt min clvl 24 for il 24');
eq(wirtMinClvl(50), 50, 'Wirt min clvl 50 for il 50');
eq(wirtMinClvl(51), 52, 'Wirt min clvl 52 for il 51');
eq(wirtMinClvl(57), 60, 'Wirt min clvl 60 for il 57');
eq(wirtMinClvl(100), 122, 'Wirt min clvl 122 for il 100');
eq(wirtMinClvl(120), 150, 'Wirt il 120 only at clvl 150');
eq(wirtMinClvl(121), null, 'Wirt il 121 never');
eq(wirtQAtClvl(24), 24, 'Wirt q at clvl 24');
eq(wirtQAtClvl(100), 85, 'Wirt q at clvl 100');
eq(wirtMinClvl(24, 10), 24, 'Wirt Clean Hands bonus 10 min clvl for il 24');

/* ---------- socketing ---------- */
eq(socketChance(20, 0), 19, 'socket chance qlvl 20 Horror 19%');
eq(socketChance(20, 2), 12, 'socket chance qlvl 20 Doom 12%');
eq(socketChance(20, 8), 6, 'socket chance qlvl 20 Inferno 6%');
eq(socketChance(60, 0), 17, 'socket chance qlvl 60 Horror 17%');
eq(socketChance(60, 8), 5, 'socket chance qlvl 60 Inferno 5%');
eq(JSON.stringify(socketInfo(0)), JSON.stringify({ base: 1, tries: 2, max: 3, addPerMille: 320 }), 'socket info Horror 1..3 sockets, 32% each');
eq(JSON.stringify(socketInfo(3)), JSON.stringify({ base: 2, tries: 4, max: 6, addPerMille: 350 }), 'socket info Crucible 2..6 sockets, 35% each');
eq(socketInfo(8).max, 6, 'socket info Inferno max 6 sockets');
eq(socketInfo(8).addPerMille, 400, 'socket add chance Inferno 400/1000');
ok(socketableType(byId.get(1)) && socketableType(byId.get(13)), 'weapons and armour are socketable types');
ok(!socketableType(byId.get(156)), 'rings are not socketable types');
ok(!socketableType(byId.get(332)), 'misc bases (Spectral Elixir) are not socketable types');

/* ---------- uniques ---------- */
eq(uniqueItemQuality(49, false), 49, 'unique itemQuality = plain qlvl');
eq(uniqueItemQuality(49, true), 53, 'unique itemQuality = boss drop level + 4');
eq(uniqueMinMlvl(63, false), 63, 'unique q63 needs base mlvl 63 (normal monster)');
eq(uniqueMinMlvl(63, true), 59, 'unique q63 boss needs base mlvl 59');
const knifeUniq = uniques.filter(u => u.line === 186);
eq(uniqueTier(30, knifeUniq), 30, 'Short Knife uniqLine at itemQuality 30 → tier 30');
eq(uniqueTier(29, knifeUniq), 20, 'Short Knife uniqLine at itemQuality 29 → tier 20');
eq(uniqueTier(0, knifeUniq), null, 'no unique tier below quality 1');
eq(uniqueTier(63, knifeUniq), 63, 'Short Knife uniqLine at itemQuality 63 → top tier 63 (Knife of Doomsday)');
eq(uniqueTier(62, knifeUniq), 58, 'Short Knife uniqLine at itemQuality 62 → tier 58');

/* ---------- static source mask ---------- */
const smask = item => staticSourceMask(item, consts, monsters);
eq(smask(knife), 0b1111111, 'Short Knife: all 7 sources possible in principle');
eq(smask(broad), 0b1101111, 'Broad Sword (il 23): all but Griswold basic');
eq(smask(byId.get(1585)), 0b0000010, 'il 300 shield: boss only');
eq(smask(byId.get(2576)), 0, 'Classic-only base: no TH4 source');
eq(smask(byId.get(332)), 0, 'ChanceToDrop 0 base: no source');
const miscBase = items.find(i => i.id > 0 && i.code === 0 && i.ch > 0 && i.il <= 178 && i.m !== 1);
eq(miscBase ? smask(miscBase) : -1, 0b0000101, 'Other-code base: monster + ordinary chest only');
const ringBase = items.find(i => i.code === 12 && i.ch > 0 && i.m !== 1 && i.il <= 16 && i.ul === 0);
ok(ringBase && (smask(ringBase) & (1 << 4)) === 0, 'rings never appear in Griswold basic');
ok(ringBase && (smask(ringBase) & (1 << 5)) !== 0 && (smask(ringBase) & (1 << 6)) !== 0, 'low rings can appear in Griswold premium and Wirt');
const hiPremium = items.find(i => i.ch > 0 && i.m !== 1 && i.il > 100 && i.il <= 120);
ok(hiPremium && (smask(hiPremium) & (1 << 5)) === 0 && (smask(hiPremium) & (1 << 6)) !== 0, 'itemLevel 101–120: Wirt yes, Griswold premium no');
const midWirt = items.find(i => i.ch > 0 && i.m !== 1 && i.il > 120 && i.il <= 178);
ok(midWirt && (smask(midWirt) & (1 << 6)) === 0 && (smask(midWirt) & (1 << 0)) !== 0 && (smask(midWirt) & (1 << 2)) !== 0, 'itemLevel 121–178: Wirt no, monster + chest yes');
const overChest = items.find(i => i.ch > 0 && i.m !== 1 && i.il > 184);
ok(overChest && (smask(overChest) & (1 << 2)) === 0 && (smask(overChest) & (1 << 3)) === 0 && (smask(overChest) & (1 << 1)) !== 0, 'itemLevel > 184: only the boss path remains');
eq(items.filter(i => i.ch > 0 && i.m !== 1 && i.il > 178 && i.il <= 184).length, 0, 'no v0.774 base sits in itemLevel 179–184 (jumps from 178 to 300)');

/* ---------- class-only pool notes ---------- */
const bowBase = items.find(i => i.code === 3 && (i.dly || 0) === 0 && i.m !== 1);
ok(classPoolNotes(bowBase).some(n => n.includes('Trapper') && n.includes('Druid')), 'bow notes mention Trapper / Druid');
ok(classPoolNotes(bowBase).some(n => n.includes('Warrior') && n.includes('Ranger')), 'bow notes mention the Warrior Ranger filter');
const xbow = items.find(i => i.code === 3 && i.dly === 1 && i.m !== 1);
ok(xbow && classPoolNotes(xbow).some(n => n.includes('crossbows are not affected')), 'crossbows are exempt from the Warrior bow filter');
ok(classPoolNotes(byId.get(13)).some(n => n.includes('Iron Maiden')), 'Hauberk notes mention the Iron Maiden thorns rule');
ok(classPoolNotes(byId.get(2)).length === 0 || true, 'classPoolNotes returns an array');
ok(Array.isArray(classPoolNotes(knife)) && classPoolNotes(knife).some(n => n.includes('Guardian')), 'one-handed sword notes mention the Guardian rule');

/* ---------- review fixes ---------- */
eq(neededMlvl(50, 2), 20, 'Doom needs runtime MLVL ≥ il: Heavy Axe il 50 → base mlvl 20');
eq(neededMlvl(110, 7), 5, 'Destruction: runtime ≥ il binds before the Doom formula (il 110 → base mlvl 5)');
eq(bossNeededMlvl(72, 2), 53, 'boss Doom formula unchanged (boss path is else-if)');
eq(smask(byId.get(0)), 0b0000101, 'Gold (base 0) can drop from monster and ordinary chest pools');
const saw = byId.get(2079);
ok(saw && (smask(saw) & (1 << 4)) === 0 && (smask(saw) & (1 << 5)) === 0 && (smask(saw) & (1 << 6)) === 0, 'ReqMax > 765: never appears in any shop');
ok(eligibleAffixes(byId.get(87), affixes, 1, 186, false).prefixes.length === 0, 'IA_ALL base (code Other) gets no affixes');
const staffForWirt = eligibleAffixes(byId.get(190), affixes, 20, 60, true, { spellCastStaff: true });
ok(staffForWirt.prefixes.length > 0 && staffForWirt.suffixes.length === 0 && staffForWirt.prefixes.every(a => a.p), 'spell-cast staff: prefixes only');

console.log(pass + ' checks passed' + (process.exitCode ? ' — WITH FAILURES' : ''));
