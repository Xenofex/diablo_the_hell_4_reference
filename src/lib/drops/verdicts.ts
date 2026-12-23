/**
 * Check-by-check verdicts for one base at one character state.
 * The item pages no longer render these; scripts/check-drops.mjs still evaluates them.
 */
import type { ItemRow } from '../../types';
import { chestClassBlocks, monsterBossClassBlocks, poolWarnings, shopClassBlocks, TRAIT_NOTE } from './classPools.ts';
import { cIM, CODE_AMULET, CODE_EAR, CODE_GOLD, CODE_OTHER, CODE_RING, CODE_STAFF, CUT_CODES } from './codes.ts';
import type { DropContext } from './context.ts';
import { qlvlForMagicItem } from './formulas.ts';
import {
  STAT_KEYS,
  STAT_LABEL,
  classMaskGate,
  cutLimit,
  isElixirBase,
  isExileForbidden,
  isOilBase,
  isSpectralElixir,
  isUncommon,
  maxReqOf,
  modeGate,
  reqMax,
  spellBanGate,
} from './gates.ts';
import {
  bossBaseGate,
  bossPerMonsterOk,
  chestOk,
  goodChestOk,
  basicBaseValid,
  griswoldBasicOk,
  griswoldPremiumOk,
  magicBaseValid,
  monsterPass,
  wirtOk,
  type SourceKey,
} from './sources.ts';
import { EXILE_MASK, griswoldBonus, isSlowShopMode, wirtBonus } from './state.ts';

export interface DropCheck {
  ok: boolean;
  label: string;
  detail: string;
  skipped?: boolean;
  warn?: boolean;
}
export interface DropSourceVerdict {
  key: SourceKey;
  ok: boolean;
  headline: string;
  quality: string[];
  checks: DropCheck[];
  notes: string[];
  /** union affix quality window (min..max) for the list of eligible affixes */
  affixWindow?: { min: number; max: number; good: boolean };
  pool?: { total: number; ok: number; mlvlMin: number; mlvlMax: number; okMlvlMin?: number; okMlvlMax?: number };
}

function classNamesFor(mask: number, classes: string[]): string {
  const inc: string[] = [];
  for (let i = 0; i < classes.length; i++) if ((mask >>> 0) & (1 << i)) inc.push(classes[i]);
  if (inc.length === classes.length) return 'all 31 classes';
  if (!inc.length) return 'no class';
  if (inc.length <= 6) return inc.join(', ');
  return inc.slice(0, 6).join(', ') + ` +${inc.length - 6} more`;
}

function modeChanceChecks(item: ItemRow, ctx: DropContext): DropCheck[] {
  const modeOk = modeGate(item, ctx.classic);
  const modeWord = item.m === 0 ? 'TH4 only' : item.m === 1 ? 'Classic only' : 'TH4 + Classic';
  const play = ctx.classic ? 'Classic' : 'TH4';
  const chOk = item.ch !== 0;
  return [
    {
      ok: modeOk,
      label: 'Game pool',
      detail: `base is ${modeWord}; you play ${play} → ${modeOk ? 'in pool' : 'not in pool'}`,
    },
    {
      ok: chOk,
      label: 'ChanceToDrop',
      detail:
        item.ch === 0
          ? 'ChanceToDrop = 0 — this base never drops or appears in shops'
          : item.ch === 1
            ? 'ChanceToDrop = 1 — normal weight'
            : 'ChanceToDrop = 2 — double weight (a monster drop also gets one uncapped copy)',
    },
  ];
}

function oilCheck(item: ItemRow, ctx: DropContext): DropCheck {
  if (!isOilBase(item)) return { ok: true, skipped: true, label: 'Oil availability', detail: 'not an oil (MC_31..MC_40)' };
  const v = ctx.consts.oilQuality[item.mc - 31];
  const lim = 24 * ctx.D + ctx.dlvl;
  return { ok: v <= lim, label: 'Oil availability', detail: `OilQuality ${v} ≤ 24·${ctx.D} + ${ctx.dlvl} = ${lim}` };
}

function statCheck(item: ItemRow, ctx: DropContext, kind: 'monster' | 'boss' | 'shop'): DropCheck {
  const cap = kind === 'monster' ? ctx.monCap : kind === 'boss' ? ctx.bossCap : ctx.shopCap;
  const add = kind === 'monster' ? Math.floor(ctx.clvl / 2) + 25 : kind === 'boss' ? Math.floor((9 * ctx.clvl) / 15) + 10 : Math.floor(ctx.clvl / 2) + 15;
  const formula =
    kind === 'monster'
      ? `Base + floor(${ctx.clvl}/2) + 25 = Base + ${add}`
      : kind === 'boss'
        ? `Base + floor(9·${ctx.clvl}/15) + 10 = Base + ${add}`
        : `min(Base + floor(${ctx.clvl}/2) + 15, 765) = min(Base + ${add}, 765)`;
  const parts: string[] = [];
  let ok = true;
  for (const k of STAT_KEYS) {
    const need = reqMax(item, k);
    if (need <= 0 && cap[k] >= 0) continue;
    const good = cap[k] >= need;
    if (!good) ok = false;
    parts.push(good ? `${STAT_LABEL[k]} ${cap[k]} ≥ ${need}` : `${STAT_LABEL[k]} ${cap[k]} < ${need} (short by ${need - cap[k]})`);
  }
  const detail = parts.length ? `${formula}: ${parts.join(' · ')}` : `${formula}: this base has no stat requirements (all ReqMax = 0)`;
  return { ok, label: 'Base stat gate', detail };
}

function classCheck(item: ItemRow, ctx: DropContext): DropCheck {
  const cls = ctx.s.cls;
  const cname = ctx.classes[cls] ?? `class ${cls}`;
  const maskOk = classMaskGate(item, cls);
  const exileBad = isExileForbidden(item) && ((EXILE_MASK & (1 << cls)) !== 0);
  const ok = maskOk && !exileBad;
  let detail = `you are ${cname} (bit ${cls}); base class mask ${item.mask >>> 0} = ${classNamesFor(item.mask, ctx.classes)} → ${maskOk ? 'allowed' : 'not allowed'}`;
  if (isExileForbidden(item)) detail += `; base is forbidden to Exiles (Executioner / Gladiator subclasses)${exileBad ? ' → blocked' : ' (you are not an Exile)'}`;
  return { ok, label: 'Class requirement', detail };
}

function capCheck(item: ItemRow, ctx: DropContext, gate: 'monster' | 'boss' | 'chest'): DropCheck {
  const mx = maxReqOf(item);
  const lim = ctx.maxReq;
  const canSkip = gate === 'chest' || gate === 'monster' || gate === 'boss';
  if (ctx.outbreak && canSkip) {
    return { ok: true, skipped: true, label: 'Requirement cap', detail: `Outbreak skips the cap (would be ${lim} at dlvl ${ctx.dlvl})` };
  }
  if (ctx.dark && canSkip) {
    return { ok: true, skipped: true, label: 'Requirement cap', detail: `Dark Campaign jumps past the cap check (would be ${lim})` };
  }
  return {
    ok: mx <= lim,
    label: 'Requirement cap',
    detail: `highest ReqMax ${mx} ${mx <= lim ? '≤' : '>'} ${lim} = 20 + 110·${ctx.D} + 5·${ctx.dlvl}`,
  };
}

function cutCheck(item: ItemRow, ctx: DropContext, kind: 'monster' | 'boss', skipOutbreak: boolean): DropCheck {
  if (!CUT_CODES.has(item.code)) return { ok: true, skipped: true, label: 'Cut from below', detail: 'not an equippable item code — no minimum itemLevel' };
  if (ctx.D === 0) return { ok: true, skipped: true, label: 'Cut from below', detail: 'Horror (Difficulty 0) has no cut-from-below limiter' };
  if (skipOutbreak && ctx.outbreak) return { ok: true, skipped: true, label: 'Cut from below', detail: 'Outbreak skips the cut-from-below limiter' };
  const lim = cutLimit(kind, ctx.D, ctx.dlvl, ctx.ironNm);
  const expr =
    kind === 'monster'
      ? ctx.ironNm
        ? `8·${ctx.D} + floor(${ctx.dlvl}/3)`
        : `6·${ctx.D} + floor(${ctx.dlvl}/4)`
      : ctx.ironNm
        ? `10·${ctx.D} + floor(5·${ctx.dlvl}/12)`
        : `8·${ctx.D} + floor(${ctx.dlvl}/3)`;
  return { ok: item.il >= lim, label: 'Cut from below', detail: `itemLevel ${item.il} ${item.il >= lim ? '≥' : '<'} ${lim} = ${expr}` };
}

function spellCheck(item: ItemRow, ctx: DropContext): DropCheck {
  const ban = spellBanGate(item, ctx);
  if (ban.blocked) return { ok: false, label: 'Spell / relict filter', detail: ban.reason ?? 'blocked' };
  return { ok: true, skipped: true, label: 'Spell / relict filter', detail: 'no spell restriction applies to this base' };
}

function classBlocksCheck(blocks: string[]): DropCheck {
  if (!blocks.length) return { ok: true, skipped: true, label: 'Class-specific pool filters', detail: 'no class-only filter applies' };
  return { ok: false, label: 'Class-specific pool filters', detail: blocks.join('; ') };
}

function poolSummary(okMlvl: number[], ctx: DropContext, withRuntime: boolean): string {
  const total = ctx.pool.length;
  const n = okMlvl.length;
  if (!total) return `dlvl ${ctx.dlvl} spawn pool is empty`;
  const base = `dlvl ${ctx.dlvl} pool: ${total} monster types (mlvl ${ctx.poolMlvlMin}–${ctx.poolMlvlMax}` + (withRuntime ? `, runtime MLVL ${ctx.poolRtMin}–${ctx.poolRtMax}` : '') + ')';
  if (!n) return `${base} — 0 pass`;
  return `${base} — ${n} of ${total} pass (mlvl ${Math.min(...okMlvl)}–${Math.max(...okMlvl)})`;
}

function evalMonster(item: ItemRow, ctx: DropContext): DropSourceVerdict {
  const checks: DropCheck[] = [];
  const notes: string[] = [];
  const mc = modeChanceChecks(item, ctx);
  checks.push(...mc);
  const oil = oilCheck(item, ctx);
  checks.push(oil);
  const poolOk = ctx.pool.map(pm => monsterPass(item, pm, ctx));
  const okPool = ctx.pool.filter((_, i) => poolOk[i]);
  const okMlvl = okPool.map(pm => pm.m.mlvl);
  const ok = okPool.length > 0;

  // availability
  const availOk = ctx.pool.length > 0 && ctx.poolRtMax >= item.il;
  checks.push({
    ok: availOk,
    label: 'Monster level availability',
    detail: ctx.pool.length
      ? `needs runtime MLVL ≥ itemLevel ${item.il}; pool runtime MLVL runs ${ctx.poolRtMin}–${ctx.poolRtMax} (= base mlvl ${ctx.poolMlvlMin}–${ctx.poolMlvlMax} + 15·${ctx.D})`
      : 'no monsters in the spawn pool',
  });
  if (ctx.D >= 2 && ctx.D < 8) {
    const mx = Math.floor(ctx.poolRtMax / 8) + ctx.D * 8 + 45;
    checks.push({
      ok: mx >= item.il,
      label: 'Doom..Destruction availability',
      detail: `floor(runtime MLVL/8) + 8·${ctx.D} + 45 = ${mx} ${mx >= item.il ? '≥' : '<'} itemLevel ${item.il} (at highest pool runtime ${ctx.poolRtMax})`,
    });
  } else if (ctx.D === 1) {
    checks.push({ ok: item.il <= 63, label: 'Purgatory cap', detail: `itemLevel ${item.il} ${item.il <= 63 ? '≤' : '>'} 63` });
  }
  if (ctx.classic) {
    checks.push({ ok: true, skipped: true, label: 'Stat gate / req cap / class / cut', detail: 'Classic jumps straight to SKIP_CHECKS (only availability, oil and spell filters apply)' });
  } else {
    checks.push(statCheck(item, ctx, 'monster'));
    checks.push(classCheck(item, ctx));
    checks.push(capCheck(item, ctx, 'monster'));
    if (ctx.outbreak) {
      checks.push({ ok: true, skipped: true, label: 'Elixirs on Horror', detail: 'Outbreak skips the elixir / cut-from-below block' });
      checks.push({ ok: true, skipped: true, label: 'Cut from below', detail: 'Outbreak skips the cut-from-below limiter' });
    } else if (ctx.D === 0) {
      checks.push(
        isElixirBase(item)
          ? { ok: false, label: 'Elixirs on Horror', detail: 'elixirs (MC_10..MC_13, MC_44) never drop on Horror' }
          : { ok: true, skipped: true, label: 'Elixirs on Horror', detail: 'elixirs are excluded on Horror; this is not an elixir' },
      );
      checks.push({ ok: true, skipped: true, label: 'Cut from below', detail: 'Horror (Difficulty 0) has no cut-from-below limiter' });
    } else {
      checks.push({ ok: true, skipped: true, label: 'Elixirs on Horror', detail: 'elixirs are not blocked outside Horror (Spectral Elixir only passes 1/9 of the time)' });
      checks.push(cutCheck(item, ctx, 'monster', true));
    }
    checks.push(classBlocksCheck(monsterBossClassBlocks(item, ctx.s)));
  }
  checks.push(spellCheck(item, ctx));
  checks.push({ ok, label: 'Pool result', detail: poolSummary(okMlvl, ctx, true) });

  if (item.ch === 2) notes.push('ChanceToDrop = 2: one copy is also pushed before the stat/cap/class filters whenever a pool monster has runtime MLVL ≥ itemLevel.');
  if (ctx.D > 0 && isSpectralElixir(item)) notes.push('Spectral Elixir: only a 1-in-9 chance when it passes (RNG(9) ≥ 1 skips).');
  notes.push(...poolWarnings(item, 'monster'));
  notes.push(TRAIT_NOTE + ' Class glove/boot/belt/helm tables ARE modelled for monster drops.');

  const quality: string[] = [];
  let affixWindow: DropSourceVerdict['affixWindow'];
  if (ok) {
    const qMin = Math.min(...okMlvl);
    const qMax = Math.max(...okMlvl);
    const mqMin = qlvlForMagicItem(qMin, ctx.D);
    const mqMax = qlvlForMagicItem(qMax, ctx.D);
    quality.push(`White / unique qlvl = monster mlvl: ${qMin}–${qMax}`);
    quality.push(`Magic / rare qlvl = floor(mlvl/3) + 20·${ctx.D} + 3: ${mqMin}–${mqMax} → affix window ${Math.floor(mqMin / 2)}–${mqMax}`);
    quality.push(`Affix window per monster: [floor(qlvl/2), qlvl] — e.g. mlvl ${qMin} → ${Math.floor(mqMin / 2)}–${mqMin}, mlvl ${qMax} → ${Math.floor(mqMax / 2)}–${mqMax}`);
    affixWindow = { min: Math.floor(mqMin / 2), max: mqMax, good: false };
    notes.push('Magic items: 5% + qlvl% chance to roll magic (or forced for staves / IsUncommon); 2/3 of non-good rolls are treated as "good" (no cursed affixes).');
  } else if (ctx.pool.length) {
    const mqMin = qlvlForMagicItem(ctx.poolMlvlMin, ctx.D);
    const mqMax = qlvlForMagicItem(ctx.poolMlvlMax, ctx.D);
    quality.push(`If it dropped, the pool would give white/unique qlvl ${ctx.poolMlvlMin}–${ctx.poolMlvlMax} and magic qlvl ${mqMin}–${mqMax} (affixes ${Math.floor(mqMin / 2)}–${mqMax}).`);
  }

  return {
    key: 'monster',
    ok,
    headline: ok ? `Yes — drops from ${okPool.length} of ${ctx.pool.length} pool monsters` : 'No — cannot drop from monsters at this state',
    quality,
    checks,
    notes,
    affixWindow,
    pool: { total: ctx.pool.length, ok: okPool.length, mlvlMin: ctx.poolMlvlMin, mlvlMax: ctx.poolMlvlMax, okMlvlMin: okMlvl.length ? Math.min(...okMlvl) : undefined, okMlvlMax: okMlvl.length ? Math.max(...okMlvl) : undefined },
  };
}

function evalBoss(item: ItemRow, ctx: DropContext): DropSourceVerdict {
  const checks: DropCheck[] = [];
  const notes: string[] = [];
  checks.push(...modeChanceChecks(item, ctx));
  const excluded = item.code === CODE_OTHER || item.code === CODE_GOLD || item.code === CODE_EAR;
  checks.push({ ok: !excluded, label: 'Base exclusions', detail: excluded ? 'IC_0_OTHER / IC_11_GOLD / IC_14_EAR never drop from bosses or chests' : 'not OTHER / GOLD / EAR' });
  const bossRtMin = ctx.pool.length ? ctx.poolRtMin + 4 + Math.floor((3 * ctx.D) / 4) : 0;
  const bossRtMax = ctx.pool.length ? ctx.poolRtMax + 4 + Math.floor((3 * ctx.D) / 4) : 0;
  const okPool = ctx.pool.filter(pm => bossBaseGate(item, ctx) && bossPerMonsterOk(item, ctx, pm));
  const ok = okPool.length > 0;
  const okMlvl = okPool.map(pm => pm.m.mlvl);

  checks.push({
    ok: ctx.pool.length > 0 && (ctx.D >= 2 && ctx.D < 8 ? Math.floor(bossRtMax / 8) + ctx.D * 8 + 45 >= item.il : bossRtMax >= item.il) && (ctx.D !== 1 || item.il <= 63),
    label: 'Boss availability',
    detail:
      ctx.D >= 2 && ctx.D < 8
        ? `generic boss MLVL ${bossRtMin}–${bossRtMax} (base runtime + 4 + floor(3·${ctx.D}/4)); floor(MLVL/8) + 8·${ctx.D} + 45 = ${Math.floor(bossRtMax / 8) + ctx.D * 8 + 45} ≥ itemLevel ${item.il}?`
        : `generic boss MLVL ${bossRtMin}–${bossRtMax} (base runtime + 4 + floor(3·${ctx.D}/4)) ≥ itemLevel ${item.il}${ctx.D === 1 ? ` and itemLevel ≤ 63` : ''}`,
  });
  if (ctx.classic) {
    checks.push({ ok: true, skipped: true, label: 'Stat gate / req cap / class / cut', detail: 'Classic jumps straight to SKIP_CHECKS (only availability, exclusions and spell filters apply)' });
  } else {
    checks.push(statCheck(item, ctx, 'boss'));
    checks.push(classCheck(item, ctx));
    checks.push(capCheck(item, ctx, 'boss'));
    checks.push(cutCheck(item, ctx, 'boss', true));
    checks.push(classBlocksCheck(monsterBossClassBlocks(item, ctx.s)));
  }
  checks.push(spellCheck(item, ctx));
  checks.push({ ok, label: 'Boss result', detail: ctx.pool.length ? `${okPool.length} of ${ctx.pool.length} generic boss base types pass` : 'spawn pool is empty' });

  notes.push('Boss list is not in the data: a generic boss is assumed (base monster runtime MLVL + 4 + floor(3·Difficulty/4), Monster.cpp:2458). Hand-coded boss MonsterLevel overrides (Monster.cpp:2458-2950) are not modelled.');
  notes.push('Named-boss drop-level overrides (MonsterDropLevel, Item.cpp:10486): Butcher 12+D, Skeleton King 20+D (SP), Hephasto 57, Lich King 56, Mordessa 55, Wielder of Shadowfang 56.');
  notes.push('Bosses roll quality +4 and count as "good" items (no cursed affixes, unique chance ×10).');
  notes.push(...poolWarnings(item, 'boss'));
  notes.push(TRAIT_NOTE + ' Class glove/boot/belt/helm tables ARE modelled for bosses.');

  const quality: string[] = [];
  let affixWindow: DropSourceVerdict['affixWindow'];
  if (ok) {
    const qMin = Math.min(...okMlvl);
    const qMax = Math.max(...okMlvl);
    const mqMin = qlvlForMagicItem(qMin, ctx.D) + 4;
    const mqMax = qlvlForMagicItem(qMax, ctx.D) + 4;
    quality.push(`Boss qlvl = MonsterDropLevel (base mlvl, see overrides): ${qMin}–${qMax}`);
    quality.push(`Quality +4: white / unique tier at ${qMin + 4}–${qMax + 4}`);
    quality.push(`Magic / rare at QlvlForMagicItem(qlvl) + 4: ${mqMin}–${mqMax} → affix window ${Math.floor(mqMin / 2)}–${mqMax}`);
    affixWindow = { min: Math.floor(mqMin / 2), max: mqMax, good: true };
  }
  return {
    key: 'boss',
    ok,
    headline: ok ? `Yes — generic boss can drop it (${okPool.length} of ${ctx.pool.length} base types)` : 'No — blocked for a generic boss at this state',
    quality,
    checks,
    notes,
    affixWindow,
    pool: { total: ctx.pool.length, ok: okPool.length, mlvlMin: ctx.poolMlvlMin, mlvlMax: ctx.poolMlvlMax, okMlvlMin: okMlvl.length ? Math.min(...okMlvl) : undefined, okMlvlMax: okMlvl.length ? Math.max(...okMlvl) : undefined },
  };
}

function evalChest(item: ItemRow, ctx: DropContext): DropSourceVerdict {
  const checks: DropCheck[] = [];
  const notes: string[] = [];
  checks.push(...modeChanceChecks(item, ctx));
  checks.push(oilCheck(item, ctx));
  checks.push({
    ok: ctx.chestQ >= item.il,
    label: 'Chest quality reach',
    detail: `itemLevel ${item.il} ${ctx.chestQ >= item.il ? '≤' : '>'} 2·IL = 2·${ctx.il} = ${ctx.chestQ}`,
  });
  if (ctx.classic) {
    checks.push({ ok: true, skipped: true, label: 'Stat gate / req cap / cut / class extras', detail: 'Classic jumps to SKIP_CHECKS (still checks class mask + spell filters)' });
    checks.push(classCheck(item, ctx));
  } else {
    checks.push(capCheck(item, ctx, 'chest'));
    checks.push(cutCheck(item, ctx, 'monster', false));
    checks.push(statCheck(item, ctx, 'monster'));
    checks.push(classBlocksCheck(chestClassBlocks(item, ctx.s)));
    checks.push(classCheck(item, ctx));
  }
  checks.push(spellCheck(item, ctx));
  const ok = chestOk(item, ctx);
  checks.push({ ok, label: 'Chest result', detail: ok ? 'base is in the ordinary chest pool' : 'base is excluded from the ordinary chest pool' });

  notes.push('Ordinary chests / sarcophagi / barrels: 75% of drops are gold first (RNG(100) > 25); only the remaining ~25% roll a base from this pool.');
  notes.push('Low-quality objects have no Doom..Destruction formula, no Purgatory ≤ 63 cap and no elixir restriction — only the checks above.');
  if (ctx.s.cls === cIM) notes.push('Iron Maiden: 50% RNG skip roll for thornless gloves / boots / helm / body armour in the low-quality chest path — not modelled as a hard block.');
  notes.push('Other class RNG filters (Scout bows 70%, etc.) and trait filters are not modelled.');
  notes.push(TRAIT_NOTE);

  const quality: string[] = [
    `item quality = 2·IL = 2·${ctx.il} = ${ctx.chestQ} (bases: itemLevel ≤ ${ctx.chestQ})`,
    `Affix window: itemQuality >> 1 … itemQuality = ${ctx.il}–${ctx.chestQ}`,
    `Magic chance: 5% + qlvl% (qlvl ${ctx.chestQ})`,
  ];
  return {
    key: 'chest',
    ok,
    headline: ok ? 'Yes — can come from ordinary chests / objects here' : 'No — excluded from ordinary chests at this state',
    quality,
    checks,
    notes,
    affixWindow: { min: ctx.il, max: ctx.chestQ, good: false },
  };
}

function evalGoodChest(item: ItemRow, ctx: DropContext): DropSourceVerdict {
  const checks: DropCheck[] = [];
  const notes: string[] = [];
  checks.push(...modeChanceChecks(item, ctx));
  const excluded = item.code === CODE_OTHER || item.code === CODE_GOLD || item.code === CODE_EAR;
  checks.push({ ok: !excluded, label: 'Base exclusions', detail: excluded ? 'IC_0_OTHER / IC_11_GOLD / IC_14_EAR never drop from quest chests' : 'not OTHER / GOLD / EAR' });
  checks.push({
    ok: ctx.chestQ >= item.il,
    label: 'Quest chest quality reach',
    detail: `itemLevel ${item.il} ${ctx.chestQ >= item.il ? '≤' : '>'} 2·IL = 2·${ctx.il} = ${ctx.chestQ}`,
  });
  if (ctx.classic) {
    checks.push({ ok: true, skipped: true, label: 'Stat gate / req cap / class / cut', detail: 'Classic jumps straight to SKIP_CHECKS (only availability, exclusions and spell filters apply)' });
  } else {
    checks.push(statCheck(item, ctx, 'boss'));
    checks.push(classCheck(item, ctx));
    checks.push(capCheck(item, ctx, 'boss'));
    checks.push(cutCheck(item, ctx, 'boss', true));
    checks.push(classBlocksCheck(monsterBossClassBlocks(item, ctx.s)));
  }
  checks.push(spellCheck(item, ctx));
  const ok = goodChestOk(item, ctx);
  checks.push({ ok, label: 'Quest chest result', detail: ok ? 'base is in the quest-level chest pool' : 'base is excluded from the quest-level chest pool' });

  notes.push('Quest-level ("good") chests and object-death drops use the boss pool: boss stat gate, boss cut-from-below, exclusions.');
  notes.push('Every item is magic-quality or better (IsGoodMagicItem forces the roll); only NotCursed affixes are allowed.');
  notes.push('Unique roll: ChanceUniqueMob = 1 → 0.1% (plus magic find / 4).');
  notes.push(TRAIT_NOTE + ' Class glove/boot/belt/helm tables ARE modelled here (boss table).');

  const quality: string[] = [
    `item quality = 2·IL = ${ctx.chestQ} (bases: itemLevel ≤ ${ctx.chestQ})`,
    `Forced magic or better; affix window ${ctx.il}–${ctx.chestQ}, good items only (no cursed affixes)`,
    `Unique roll at quality ${ctx.chestQ}: ChanceUniqueMob ${ctx.consts.chanceUniqueMob}/1000`,
  ];
  return {
    key: 'goodChest',
    ok,
    headline: ok ? 'Yes — can come from quest-level chests / good objects here' : 'No — excluded from quest-level chests at this state',
    quality,
    checks,
    notes,
    affixWindow: { min: ctx.il, max: ctx.chestQ, good: true },
  };
}

function vendorChecks(item: ItemRow, ctx: DropContext, extra: DropCheck[]): DropCheck[] {
  return [...extra, statCheck(item, ctx, 'shop'), classCheck(item, ctx), classBlocksCheck(shopClassBlocks(item, ctx.s))];
}

function evalGriswoldBasic(item: ItemRow, ctx: DropContext): DropSourceVerdict {
  const checks: DropCheck[] = [...modeChanceChecks(item, ctx)];
  const validBase = basicBaseValid(item);
  let baseDetail: string;
  if (item.id === 35) baseDetail = 'BI_35_BLACKSMITH_OIL — always allowed in the basic stock';
  else if (isUncommon(item)) baseDetail = 'IsUncommon = 1 — excluded';
  else if (item.code === CODE_OTHER || item.code === CODE_GOLD || item.code === CODE_EAR || item.code === CODE_RING || item.code === CODE_AMULET) baseDetail = 'code is OTHER / GOLD / EAR / RING / AMULET — excluded';
  else if (item.code === CODE_STAFF) baseDetail = item.sp === 0 ? 'plain staff (SpellNumber 0) — allowed' : 'spell staff (nonzero SpellNumber) — excluded';
  else baseDetail = 'base code allowed (not uncommon, not rare/excluded type)';
  if (item.id === 0) baseDetail = 'base index 0 (Gold) — the shop loop starts at index 1';
  checks.push({ ok: item.id !== 0 && validBase, label: 'Griswold basic validity', detail: baseDetail });
  checks.push({
    ok: item.il <= ctx.shop.basic,
    label: 'Basic stock qlvl',
    detail: `itemLevel ${item.il} ${item.il <= ctx.shop.basic ? '≤' : '>'} ShopQlvl ${ctx.shop.basic} (${ctx.coliseum ? 'clvl·2+5' : isSlowShopMode(ctx.s) ? `floor(clvl/2)+2 = floor(${ctx.clvl}/2)+2` : 'clvl + 2'}, clamped to [6, 16])`,
  });
  checks.push(...vendorChecks(item, ctx, []));
  const ok = griswoldBasicOk(item, ctx);
  checks.push({ ok, label: 'Griswold basic result', detail: ok ? 'base is in the white stock pool' : 'base is excluded from the white stock pool' });
  return {
    key: 'griswoldBasic',
    ok,
    headline: ok ? `Yes — white stock, qlvl ${ctx.shop.basic}` : 'No — not in Griswold basic stock at this state',
    quality: [`White only (no affixes); itemLevel ≤ ${ctx.shop.basic}; quality = ShopQlvl ${ctx.shop.basic}`, '10–24 items per town visit; ChanceToDrop = 2 would double the weight (none in v0.774).'],
    checks,
    notes: ['Rolled requirements are RngFromRange(Min, Max); price must stay ≤ 200 000 or the item is rerolled.', 'Trait / GC shop filters (Pistoleer, Ranger, Mamluk, Enclave Soldier, Fechtmeister, TwoTowers, Scissor, Black Witchery, Old Fashioned) are not modelled.'],
  };
}

function evalGriswoldPremium(item: ItemRow, ctx: DropContext): DropSourceVerdict {
  const checks: DropCheck[] = [...modeChanceChecks(item, ctx)];
  const excl = !magicBaseValid(item);
  checks.push({ ok: !excl, label: 'Griswold magic validity', detail: excl ? 'code is OTHER / GOLD / EAR — excluded' : 'code allowed (only OTHER / GOLD / EAR are excluded)' });
  const q = ctx.shop.grisSlots.find(qq => item.il >= Math.floor(qq / 4) && item.il <= qq);
  checks.push({
    ok: q !== undefined,
    label: 'Base itemLevel band',
    detail: q !== undefined
      ? `itemLevel ${item.il} fits slot q ${q}: floor(${q}/4) = ${Math.floor(q / 4)} ≤ ${item.il} ≤ ${q}`
      : `itemLevel ${item.il} fits no slot q ∈ {${ctx.shop.grisQMin}…${ctx.shop.grisQMax}} (needs floor(q/4) ≤ itemLevel ≤ q)`,
  });
  checks.push(...vendorChecks(item, ctx, []));
  const ok = griswoldPremiumOk(item, ctx);
  checks.push({ ok, label: 'Griswold premium result', detail: ok ? 'base is in the magic stock pool' : 'base is excluded from the magic stock pool' });
  const qMax = ctx.shop.grisQMax;
  const extras = ctx.shop.grisExtras;
  const admittedSlots = ctx.shop.grisSlots.filter(qq => item.il >= Math.floor(qq / 4) && item.il <= qq);
  const affixMin = Math.floor((admittedSlots.length ? Math.min(...admittedSlots) : ctx.shop.grisQMin) / 2);
  const affixMax = (admittedSlots.length ? Math.max(...admittedSlots) : ctx.shop.grisQMax) + extras;
  return {
    key: 'griswoldPremium',
    ok,
    headline: ok ? `Yes — Griswold premium, qlvl ${qMax}` : 'No — not in Griswold premium stock at this state',
    quality: [
      `slot qlvl ${ctx.shop.grisQMin}–${ctx.shop.grisQMax} (cap ${ctx.shop.grisCap} = 10 + floor(${griswoldBonus(ctx.s)}·${ctx.clvl}/10)); ${ctx.consts.griswoldSlots} slots`,
      `At the top slot q = ${qMax}: bases itemLevel ${Math.floor(qMax / 4)}–${qMax}, affixes floor(q/2) … q + extras = ${Math.floor(qMax / 2)}–${qMax + extras}`,
      `extras = Trader ${ctx.s.trader} + Shrewd Buyer ${ctx.s.shrewdBuyer} + Griswold upgrade ${ctx.s.griswoldLevel} = ${extras}`,
    ],
    checks,
    notes: [
      'Each bought slot refills on purchase; the stock rotates as clvl rises (3 new items per level).',
      'Reroll loop (150 tries) rejects price > 800 000 and rolled requirements > 1.2 × max(CurStat, class max stat) — the roll filter is not modelled.',
      'IsValidBaseForSaleToPlayer: stat gate min(Base + floor(clvl/2) + 15, 765) ≥ ReqMax, class mask, exiles and class-only shop filters.',
      'Trait / GC shop filters are not modelled.',
    ],
    affixWindow: { min: affixMin, max: affixMax, good: true },
  };
}

function evalWirt(item: ItemRow, ctx: DropContext): DropSourceVerdict {
  const checks: DropCheck[] = [...modeChanceChecks(item, ctx)];
  const excl = !magicBaseValid(item);
  checks.push({ ok: !excl, label: 'Wirt base validity', detail: excl ? 'code is OTHER / GOLD / EAR — excluded' : 'code allowed (only OTHER / GOLD / EAR are excluded)' });
  const q = ctx.shop.wirtQ;
  checks.push({
    ok: item.il <= q,
    label: 'Base itemLevel band',
    detail: `itemLevel ${item.il} ${item.il <= q ? '≤' : '>'} q = ${q} (clamp(clvl ${ctx.clvl}, 1, 15 + floor(${wirtBonus(ctx.s)}·${ctx.clvl}/10)))`,
  });
  checks.push(...vendorChecks(item, ctx, []));
  const ok = wirtOk(item, ctx);
  checks.push({ ok, label: 'Wirt result', detail: ok ? 'base is in Wirt\'s pool' : 'base is excluded from Wirt\'s pool' });
  const extras = ctx.shop.wirtExtras;
  return {
    key: 'wirt',
    ok,
    headline: ok ? `Yes — Wirt's single item, qlvl ${q}` : 'No — not in Wirt\'s pool at this state',
    quality: [
      `q = ${q} (clamp(clvl ${ctx.clvl}, 1, 15 + floor(${wirtBonus(ctx.s)}·${ctx.clvl}/10)))`,
      `bases itemLevel ≤ ${q}; affixes floor(2q/3) … q + extras_wirt = ${Math.floor((2 * q) / 3)}–${q + extras}`,
      `extras_wirt = Trader ${ctx.s.trader} + Shrewd Buyer ${ctx.s.shrewdBuyer} = ${extras} (no Griswold upgrade)`,
    ],
    checks,
    notes: [
      'Wirt shows one item (Peek 50 gold; buy price ×1.5); it rerolls when bought or when clvl rises past q/2.',
      'Reroll loop (250 tries) rejects price > 900 000 and rolled requirements > 1.2 × max(CurStat, class max stat) — not modelled.',
      'Wirt ignores dlvl and Difficulty, like all shops.',
    ],
    affixWindow: { min: ctx.shop.wirtAffixMin, max: ctx.shop.wirtAffixMax, good: true },
  };
}

/** Full evaluation of all 7 sources for the item detail page. */
export function evalItem(item: ItemRow, ctx: DropContext): DropSourceVerdict[] {
  return [
    evalMonster(item, ctx),
    evalBoss(item, ctx),
    evalChest(item, ctx),
    evalGoodChest(item, ctx),
    evalGriswoldBasic(item, ctx),
    evalGriswoldPremium(item, ctx),
    evalWirt(item, ctx),
  ];
}
