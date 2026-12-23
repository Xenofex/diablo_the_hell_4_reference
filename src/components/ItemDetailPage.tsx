import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { InfoTip } from './InfoTip';
import type { AffixRow, DifficultyInfo, ItemRow, UniqueRow } from '../types';
import { CLASSES, fmtMask } from '../lib/classes';
import { clipMeta, pageTitle, setPageMeta } from '../lib/pageMeta';
import {
  AFFIXES,
  DIFFICULTIES,
  ITEMS_BY_ID,
  ITEM_CONSTS,
  MONSTERS,
  affixEffectText,
  baseEffectText,
  filteredItems,
  findItem,
  fmtRange,
  itemClassMask,
  itemHref,
  itemLocLabel,
  itemTypeLabel,
  itemTypeOptionLabel,
  readItemFilters,
  reqParts,
  uniquesForLine,
} from '../lib/items';
import {
  DEFAULT_STATE,
  GATE_CLVLS,
  SOURCE_KEYS,
  SOURCE_LABEL,
  STAT_KEYS,
  STAT_LABEL,
  type GateKind,
  type MlvlLookup,
  type SourceKey,
  bossNeededMlvl,
  chestMinDlvl,
  chestQualityRange,
  classGate,
  eligibleAffixes,
  gateNeed,
  griswoldBasicMinClvl,
  griswoldCap,
  griswoldClvlRange,
  griswoldItemSlots,
  griswoldStock,
  isUncommon,
  itemLevelByDungeonLevel,
  mlvlLookup,
  modeGate,
  neededMlvl,
  poolMlvlRange,
  qlvlForMagicItem,
  reqMax,
  staticSourceMask,
  uniqueMinMlvl,
  wirtMinClvl,
  wirtQAtClvl,
} from '../lib/drops';

/* ---------------------------------------------------------------------- */
/* Small presentational pieces                                             */
/* ---------------------------------------------------------------------- */

const STAT_GATES: { kind: GateKind; label: string }[] = [
  { kind: 'monster', label: 'Monster drops & ordinary chests' },
  { kind: 'boss', label: 'Boss drops & quest chests' },
  { kind: 'shop', label: 'Griswold & Wirt' },
];

const DROP_COLS = 4;

function dropGroupCells(
  kind: 'monster' | 'boss',
  need: number | null,
  dd: DifficultyInfo,
  range: { min: number; max: number },
  lookup: (needed: number) => MlvlLookup,
  hasAffix: boolean,
) {
  if (need == null) {
    return (
      <td className="num drop-sep" colSpan={DROP_COLS}>
        impossible (iLvl &gt; 63)
      </td>
    );
  }
  if (need > range.max) {
    return (
      <td className="num drop-sep" colSpan={DROP_COLS}>
        unreachable (needs mlvl {need}, max {range.max})
      </td>
    );
  }
  const lo = Math.max(range.min, need);
  const add = kind === 'boss' ? 4 : 0;
  const a = qlvlForMagicItem(lo, dd.d) + add;
  const b = qlvlForMagicItem(range.max, dd.d) + add;
  return (
    <>
      <td className="num drop-sep">≥ {Math.max(1, need)}</td>
      <td className="num">{lookup(Math.max(1, need)).minDlvl ?? '—'}</td>
      <td className="num">{hasAffix ? `${a}–${b}` : '—'}</td>
      <td className="num">{hasAffix ? `${Math.floor(a / 2)}–${b}` : '—'}</td>
    </>
  );
}

/** Monster drops, boss drops and chests share one Difficulty column — a single table with grouped column headers. */
function DropTables({
  item,
  rows,
  range,
  lookup,
  showMonster,
  showBoss,
  showChest,
}: {
  item: ItemRow;
  rows: { d: DifficultyInfo; need: number | null; bossNeed: number | null }[];
  range: { min: number; max: number };
  lookup: (needed: number) => MlvlLookup;
  showMonster: boolean;
  showBoss: boolean;
  showChest: boolean;
}) {
  const cCols = 3;
  const hasAffix = !itemAffixNone(item);
  return (
    <div className="rule-tbl-wrap drop-wrap">
      <table className="rule-tbl drop-tbl">
        <thead>
          <tr>
            <th rowSpan={2} className="drop-diff">
              Difficulty
            </th>
            {showMonster && (
              <th colSpan={DROP_COLS} className="drop-group drop-sep">
                Monster drop
              </th>
            )}
            {showBoss && (
              <th colSpan={DROP_COLS} className="drop-group drop-sep">
                Boss drop
              </th>
            )}
            {showChest && (
              <th colSpan={cCols} className="drop-group drop-sep">
                Chests
              </th>
            )}
          </tr>
          <tr>
            {showMonster && (
              <>
                <th className="num drop-sep">mlvl</th>
                <th className="num">dlvl</th>
                <th className="num">magic qlvl</th>
                <th className="num">affix window</th>
              </>
            )}
            {showBoss && (
              <>
                <th className="num drop-sep">mlvl</th>
                <th className="num">dlvl</th>
                <th className="num">magic qlvl</th>
                <th className="num">affix window</th>
              </>
            )}
            {showChest && (
              <>
                <th className="num drop-sep">quality range</th>
                <th className="num">min dlvl</th>
                <th className="num">quality there</th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ d: dd, need, bossNeed }) => {
            const qr = chestQualityRange(dd.d);
            const dl = chestMinDlvl(item.il, dd.d);
            return (
              <tr key={dd.d}>
                <td>
                  {dd.d} · {dd.name}
                </td>
                {showMonster && dropGroupCells('monster', need, dd, range, lookup, hasAffix)}
                {showBoss && dropGroupCells('boss', bossNeed, dd, range, lookup, hasAffix)}
                {showChest && (
                  <>
                    <td className="num drop-sep">
                      {qr.min}–{qr.max}
                    </td>
                    <td className="num">{dl ?? '—'}</td>
                    <td className="num">{dl ? 2 * itemLevelByDungeonLevel(dd.d, dl) : '—'}</td>
                  </>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Base-stat gate for every source: shared clvl column, one grouped header per gate schedule. */
function StatGate({ item }: { item: ItemRow }) {
  const cols = STAT_KEYS.filter(k => reqMax(item, k) > 0);
  if (!cols.length) return <div className="dim">No stat requirements.</div>;
  const statCols = STAT_GATES.flatMap(g => cols.map(k => ({ gate: g.kind, stat: k })));
  return (
    <div className="rule-tbl-wrap gate-wrap">
      <table className="rule-tbl gate-tbl">
        <thead>
          <tr>
            <th rowSpan={2} className="num gate-clvl">
              clvl
            </th>
            {STAT_GATES.map(g => (
              <th key={g.kind} colSpan={cols.length} className="gate-group gate-sep">
                {g.label}
              </th>
            ))}
          </tr>
          <tr>
            {statCols.map((c, i) => (
              <th key={c.gate + c.stat} className={'num' + (i % cols.length === 0 ? ' gate-sep' : '')}>
                Base {STAT_LABEL[c.stat]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {GATE_CLVLS.map(clvl => (
            <tr key={clvl}>
              <td className="num">{clvl}</td>
              {statCols.map((c, i) => {
                const need = gateNeed(reqMax(item, c.stat), clvl, c.gate);
                return (
                  <td key={c.gate + c.stat} className={'num' + (i % cols.length === 0 ? ' gate-sep' : '')}>
                    {Number.isFinite(need) ? need : 'never'}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const SHOP_PREMIUM_COLS = 4;
const SHOP_WIRT_COLS = 3;

/** Griswold premium and Wirt share one clvl column, with a spanned title over each vendor's columns. */
function ShopTables({
  item,
  showPremium,
  showWirt,
  gris,
  wirtMin,
  windows,
}: {
  item: ItemRow;
  showPremium: boolean;
  showWirt: boolean;
  gris: { min: number | null; max: number | null };
  wirtMin: number | null;
  windows: Partial<Record<SourceKey, { minQ: number; maxQ: number }>>;
}) {
  if (!showPremium && !showWirt) return null;
  const title = showPremium && showWirt ? 'Griswold premium & Wirt' : showPremium ? 'Griswold premium' : 'Wirt';
  return (
    <>
      <div className="vendor-block">
        <div className="vendor-head">{title}</div>
        <div className="rule-tbl-wrap shop-wrap">
          <table className="rule-tbl shop-tbl">
            <thead>
              <tr>
                <th rowSpan={2} className="num shop-clvl">
                  clvl
                </th>
                {showPremium && (
                  <th colSpan={SHOP_PREMIUM_COLS} className="shop-group shop-sep">
                    Griswold premium
                    {gris.min != null && gris.max != null && (
                      <span className="shop-range">
                        clvl {gris.min}–{gris.max}
                      </span>
                    )}
                  </th>
                )}
                {showWirt && (
                  <th colSpan={SHOP_WIRT_COLS} className="shop-group shop-sep">
                    Wirt
                    {wirtMin != null && <span className="shop-range">min clvl {wirtMin}</span>}
                  </th>
                )}
              </tr>
              <tr>
                {showPremium && (
                  <>
                    <th className="num shop-sep">cap</th>
                    <th className="num">slot qlvl</th>
                    <th className="num">admits this base (q)</th>
                    <th className="num">affix window</th>
                  </>
                )}
                {showWirt && (
                  <>
                    <th className="num shop-sep">q</th>
                    <th className="num">admits this base</th>
                    <th className="num">affix window (no extras)</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {GATE_CLVLS.map(clvl => {
                const slots = showPremium ? griswoldStock({ ...DEFAULT_STATE, clvl }, ITEM_CONSTS) : [];
                const cap = showPremium ? griswoldCap({ ...DEFAULT_STATE, clvl }) : 0;
                const admitted = showPremium ? griswoldItemSlots(item.il, clvl, ITEM_CONSTS) : [];
                const qLo = admitted.length ? admitted[0] : 0;
                const qHi = admitted.length ? admitted[admitted.length - 1] : 0;
                const q = wirtQAtClvl(clvl);
                const wirtOk = item.il <= q;
                return (
                  <tr key={clvl}>
                    <td className="num">{clvl}</td>
                    {showPremium && (
                      <>
                        <td className="num shop-sep">{cap}</td>
                        <td className="num">
                          {Math.min(...slots) === Math.max(...slots) ? Math.min(...slots) : `${Math.min(...slots)}–${Math.max(...slots)}`}
                        </td>
                        <td className="num shop-admits">{admitted.length ? admitted.join(', ') : '—'}</td>
                        <td className="num">{admitted.length ? `${Math.floor(qLo / 2)}–${qHi} (+extras)` : '—'}</td>
                      </>
                    )}
                    {showWirt && (
                      <>
                        <td className="num shop-sep">{q}</td>
                        <td className="num">{wirtOk ? 'yes' : 'no'}</td>
                        <td className="num">{wirtOk ? `${Math.floor((2 * q) / 3)}–${q} (+extras)` : '—'}</td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {showPremium && windows.griswoldPremium && (
          <AffixDetails
            item={item}
            minQ={windows.griswoldPremium.minQ}
            maxQ={windows.griswoldPremium.maxQ}
            good
            label="Griswold premium"
          />
        )}
        {showWirt && windows.wirt && (
          <AffixDetails
            item={item}
            minQ={windows.wirt.minQ}
            maxQ={windows.wirt.maxQ}
            good
            label="Wirt"
            spellCastStaff={item.code === 10 && (item.spec & 2) !== 0}
          />
        )}
      </div>
    </>
  );
}

function AffixDetails({
  item,
  minQ,
  maxQ,
  good,
  label,
  spellCastStaff = false,
}: {
  item: ItemRow;
  minQ: number;
  maxQ: number;
  good: boolean;
  label?: string;
  spellCastStaff?: boolean;
}) {
  const lo = Math.max(1, minQ);
  const hi = Math.max(lo, maxQ);
  const aff = useMemo(
    () => eligibleAffixes(item, AFFIXES, lo, hi, good, spellCastStaff ? { spellCastStaff: true } : undefined),
    [item, lo, hi, good, spellCastStaff],
  );
  const sortFn = (a: AffixRow, b: AffixRow) => a.q - b.q || a.n.localeCompare(b.n);
  const pre = aff.prefixes.slice().sort(sortFn);
  const suf = aff.suffixes.slice().sort(sortFn);
  if (itemAffixNone(item)) return null;
  if (!pre.length && !suf.length) {
    return (
      <div className="affix-none">
        {label ? `${label}: ` : ''}No eligible affixes {spellCastStaff ? `(≤ ${hi})` : `in window ${lo}–${hi}`}.
      </div>
    );
  }
  return (
    <details className="affix-details">
      <summary>
        {label ? `${label} eligible affixes` : 'Eligible affixes'} ({spellCastStaff ? `≤ ${hi}` : `${lo}–${hi}`}): {pre.length} prefixes,{' '}
        {suf.length} suffixes
      </summary>
      {pre.length > 0 && (
        <div className="affix-block">
          <span className="affix-lbl">Prefixes</span>
          <div className="affix-list">
            {pre.map((a, i) => (
              <span key={a.id + '-p' + i} className="affix-tag" title={`q${a.q} · ${affixEffectText(a)}`}>
                <b>{a.n}</b> <i>q{a.q}</i>
              </span>
            ))}
          </div>
        </div>
      )}
      {suf.length > 0 && (
        <div className="affix-block">
          <span className="affix-lbl">Suffixes</span>
          <div className="affix-list">
            {suf.map((a, i) => (
              <span key={a.id + '-s' + i} className="affix-tag" title={`q${a.q} · ${affixEffectText(a)}`}>
                <b>{a.n}</b> <i>q{a.q}</i>
              </span>
            ))}
          </div>
        </div>
      )}
    </details>
  );
}

interface UniqueGroup {
  name: string;
  q: number;
  set: number;
  n: number;
  gMin: number;
  gMax: number;
  bases: number[];
  own: boolean;
}

function UniqueVariants({ item, rows, lookup }: { item: ItemRow; rows: UniqueRow[]; lookup: (needed: number) => MlvlLookup }) {
  const [all, setAll] = useState(false);
  const groups = useMemo<UniqueGroup[]>(() => {
    const m = new Map<string, UniqueGroup>();
    for (const u of rows) {
      const key = u.n + '|' + u.q + '|' + u.set;
      let g = m.get(key);
      if (!g) {
        g = { name: u.n, q: u.q, set: u.set, n: 0, gMin: u.g, gMax: u.g, bases: [], own: false };
        m.set(key, g);
      }
      g.n++;
      g.gMin = Math.min(g.gMin, u.g);
      g.gMax = Math.max(g.gMax, u.g);
      if (!g.bases.includes(u.baseId)) g.bases.push(u.baseId);
      if (u.baseId === item.id) g.own = true;
    }
    return [...m.values()].sort((a, b) => a.q - b.q || a.name.localeCompare(b.name));
  }, [rows, item.id]);
  const top = all ? groups : groups.slice(0, 14);
  return (
    <div className="unique-block">
      <div className="rule-tbl-wrap unique-wrap">
        <table className="rule-tbl unique-tbl">
          <thead>
            <tr>
              <th>Unique</th>
              <th className="num">qlvl</th>
              <th className="num">set</th>
              <th className="num">gold</th>
              <th>base</th>
              <th className="num">mob mlvl (Horror)</th>
              <th className="num">from dlvl</th>
              <th className="num">boss mlvl</th>
              <th className="num">from dlvl</th>
            </tr>
          </thead>
          <tbody>
            {top.map(g => {
              // the base itself must pass its itemLevel availability check (mobs: ≥ il; Horror bosses: ≥ il − 4)
              const mobNeed = Math.max(item.il, uniqueMinMlvl(g.q, false));
              const bossNeed = Math.max(item.il - 4, uniqueMinMlvl(g.q, true));
              const mobDlvl = lookup(Math.max(1, mobNeed)).minDlvl;
              const bossDlvl = bossNeed <= 0 ? 1 : lookup(bossNeed).minDlvl;
              const otherBases = g.bases.filter(b => b !== item.id);
              const baseLabel =
                g.own && !otherBases.length
                  ? 'this base'
                  : g.own
                    ? `this base + #${otherBases.join(', #')}`
                    : g.bases
                        .map(b => `#${b}${ITEMS_BY_ID.get(b) ? ' ' + ITEMS_BY_ID.get(b)!.n : ''}`)
                        .join(' / ');
              return (
                <tr key={g.name + '|' + g.q + '|' + g.set}>
                  <td>
                    <b>{g.name}</b>
                    {g.n > 1 && <span className="dim"> ×{g.n}</span>}
                  </td>
                  <td className="num">{g.q}</td>
                  <td className="num">{g.set >= 0 ? g.set : '—'}</td>
                  <td className="num">{g.gMin === g.gMax ? g.gMin : `${g.gMin}–${g.gMax}`}</td>
                  <td className={g.own ? undefined : 'dim'}>{baseLabel}</td>
                  <td className="num">{mobNeed <= 1 ? 'any' : mobNeed}</td>
                  <td className="num">{mobDlvl ?? '—'}</td>
                  <td className="num">{bossNeed <= 0 ? 'any' : bossNeed}</td>
                  <td className="num">{bossDlvl ?? '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {groups.length > 14 && (
        <button type="button" className="btn mlvl-more" onClick={() => setAll(a => !a)}>
          {all ? 'show fewer' : `Show all ${groups.length} unique variants`}
        </button>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------------- */
/* Detail page                                                             */
/* ---------------------------------------------------------------------- */

const REQ_FACT_LABEL: Record<string, string> = { STR: 'str', MAG: 'mag', DEX: 'dex', VIT: 'vit', clvl: 'level' };

export default function ItemDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const item = useMemo(() => (id ? findItem(id) : undefined), [id]);

  // Prev / next within the filtered, sorted list we were opened from (the Items page passes it via history state)
  const listCtx = useMemo(() => {
    const raw = (location.state as { itemsList?: string } | null)?.itemsList;
    if (raw == null || !item) return null;
    const rows = filteredItems(readItemFilters(new URLSearchParams(raw)));
    const idx = rows.findIndex(r => r.id === item.id);
    if (idx < 0) return null;
    return { prev: rows[idx - 1] ?? null, next: rows[idx + 1] ?? null, idx, total: rows.length, itemsList: raw };
  }, [location.state, item]);

  const goBack = useCallback(() => {
    if (location.key !== 'default') navigate(-1);
    else navigate('/items');
  }, [location.key, navigate]);

  useEffect(() => {
    if (!item) setPageMeta(pageTitle('Item not found'), 'No matching item in The Hell 4 Reference.');
    else setPageMeta(pageTitle(item.n), clipMeta(`${item.n}: stats, requirements, and drop sources in The Hell 4.`));
  }, [item]);

  // Esc returns to the previous page (when not typing in a field)
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const tag = ((ev.target as HTMLElement | null)?.tagName || '').toLowerCase();
      if (ev.key === 'Escape' && tag !== 'input' && tag !== 'select' && tag !== 'textarea') {
        ev.preventDefault();
        goBack();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goBack]);

  const lookupCache = useMemo(() => {
    const m = new Map<number, MlvlLookup>();
    return (needed: number): MlvlLookup => {
      let v = m.get(needed);
      if (!v) {
        v = mlvlLookup(MONSTERS, needed);
        m.set(needed, v);
      }
      return v;
    };
  }, []);

  const derived = useMemo(() => {
    if (!item) return null;
    const range = poolMlvlRange(MONSTERS);
    const gris = griswoldClvlRange(item.il, ITEM_CONSTS);
    const wirtMin = wirtMinClvl(item.il);
    const basicMin = griswoldBasicMinClvl(item.il);
    const mask = staticSourceMask(item, ITEM_CONSTS, MONSTERS);
    const uniques = uniquesForLine(item.ul);
    const inTh4 = modeGate(item, false);
    const maxReqByD = DIFFICULTIES.map(d => ({ d, need: neededMlvl(item.il, d.d), bossNeed: bossNeededMlvl(item.il, d.d) }));

    // affix windows for the shop sources
    const windows: Partial<Record<SourceKey, { minQ: number; maxQ: number }>> = {};
    if (gris.qMin != null && gris.qMax != null) {
      windows.griswoldPremium = { minQ: Math.max(1, Math.floor(gris.qMin / 2)), maxQ: gris.qMax };
    }
    if (wirtMin != null) {
      const qMin = wirtQAtClvl(wirtMin);
      windows.wirt = { minQ: Math.max(1, Math.floor((2 * qMin) / 3)), maxQ: wirtQAtClvl(150) };
    }
    return { range, gris, wirtMin, basicMin, mask, uniques, inTh4, maxReqByD, windows };
  }, [item]);

  if (!item) {
    return (
      <main className="wrap">
        <div className="detail">
          <div className="crumbs">
            <Link to="/items">Items</Link> › Unknown item
          </div>
          <div className="empty">
            <b>Item not found</b>
            No base item matches “{id}”. <Link to="/items">Back to the item browser</Link>.
          </div>
        </div>
      </main>
    );
  }

  const d = derived!;
  const backLink = '/items';
  const listUrl = listCtx?.itemsList ? `${backLink}?${listCtx.itemsList}` : backLink;
  const fx = item.fx ?? [];
  const reqs = reqParts(item);
  const allowedClasses = CLASSES.map((name, i) => ({ name, i })).filter(c => classGate(item, c.i));
  const hasDmg = item.dmg[0] !== 0 || item.dmg[1] !== 0 || item.dmg[2] !== 0 || item.dmg[3] !== 0;
  const uncommon = isUncommon(item);
  const chNever = item.ch === 0;

  const bit = (k: SourceKey) => (d.mask & (1 << SOURCE_KEYS.indexOf(k))) !== 0;
  const excludedLabels = SOURCE_KEYS.filter(k => !bit(k)).map(k => SOURCE_LABEL[k]);

  return (
    <main className="wrap">
      <div className="detail">
        <div className="crumbs">
          <Link to={listUrl}>Items</Link> › {item.n}
        </div>
        {listCtx && (
          <nav className="item-pager" aria-label="Items in the current list">
            <Link className="back" to={listUrl}>
              ← Back to list
            </Link>
            {listCtx.prev ? (
              <Link
                className="pager-btn"
                to={itemHref(listCtx.prev)}
                state={{ itemsList: listCtx.itemsList }}
                title={`Previous: ${listCtx.prev.n}`}
              >
                ← Previous
              </Link>
            ) : (
              <span className="pager-btn disabled" aria-disabled="true">
                ← Previous
              </span>
            )}
            <span className="pager-pos">
              {listCtx.idx + 1} / {listCtx.total}
            </span>
            {listCtx.next ? (
              <Link
                className="pager-btn"
                to={itemHref(listCtx.next)}
                state={{ itemsList: listCtx.itemsList }}
                title={`Next: ${listCtx.next.n}`}
              >
                Next →
              </Link>
            ) : (
              <span className="pager-btn disabled" aria-disabled="true">
                Next →
              </span>
            )}
          </nav>
        )}
        <div className="detail-head">
          <h2>{item.n}</h2>
          <span className="chip kind-perk">{fmtMask(itemClassMask(item))}</span>
          <span className="chip cat-OTHER">iLvl {item.il}</span>
          <span className="chip cat-OTHER">#{item.id}</span>
          {item.m === 1 && <span className="chip cat-OTHER">Classic only</span>}
          {item.m === 2 && <span className="chip cat-OTHER">TH4 + Classic</span>}
          {uncommon && <span className="chip cat-OTHER">Uncommon</span>}
          {item.ch === 0 && <span className="chip gc-tag harder">never drops</span>}
          {item.ch === 2 && <span className="chip gc-tag challenge">double weight</span>}
          <Link className="chip-link" to="/items/drop-rules">
            Drop Rules →
          </Link>
        </div>
        <p className="lead" style={{ fontSize: 14.5 }}>
          {item.n2 && item.n2 !== item.n ? (
            <>
              <b>{item.n2}</b> ·{' '}
            </>
          ) : null}
          {itemTypeLabel(item)}
          {itemLocLabel(item) ? ` · ${itemLocLabel(item)}` : ''}
        </p>

        {/* ============================================================== */}
        <div className="section-title" id="item">
          1 · The item
        </div>

        <div className="info-card item-card">
          <div className="item-facts">
            <table className="req-table">
              <tbody>
                {hasDmg && (
                  <tr>
                    <th>Damage</th>
                    <td className="v">
                      ({fmtRange(item.dmg[0], item.dmg[1])}) - ({fmtRange(item.dmg[2], item.dmg[3])})
                    </td>
                  </tr>
                )}
                {(item.ac[0] || item.ac[1]) !== 0 && (
                  <tr>
                    <th>Armor class</th>
                    <td className="v">{fmtRange(item.ac[0], item.ac[1])}</td>
                  </tr>
                )}
                {item.dfe && (item.dfe[0] || item.dfe[1]) !== 0 && (
                  <tr>
                    <th>Damage from enemies</th>
                    <td className="v">{fmtRange(item.dfe[0], item.dfe[1])}</td>
                  </tr>
                )}
                {item.ma && item.ma[3] !== 0 && (
                  <tr>
                    <th>Melee absorb %</th>
                    <td className="v">
                      {fmtRange(item.ma[0], item.ma[1])} / {fmtRange(item.ma[2], item.ma[3])}
                    </td>
                  </tr>
                )}
                {item.ar && item.ar[3] !== 0 && (
                  <tr>
                    <th>Arrow absorb %</th>
                    <td className="v">
                      {fmtRange(item.ar[0], item.ar[1])} / {fmtRange(item.ar[2], item.ar[3])}
                    </td>
                  </tr>
                )}
                {item.th && item.th[3] !== 0 && (
                  <tr>
                    <th>Thorns</th>
                    <td className="v">
                      {fmtRange(item.th[0], item.th[1])} / {fmtRange(item.th[2], item.th[3])}
                    </td>
                  </tr>
                )}
                {item.dur && (
                  <tr>
                    <th>Durability</th>
                    <td className="v">{fmtRange(item.dur[0], item.dur[1])}</td>
                  </tr>
                )}
                {reqs.map(r => (
                  <tr key={r.k}>
                    <th>Required {REQ_FACT_LABEL[r.k] ?? r.k}</th>
                    <td className="v">{fmtRange(r.min, r.max)}</td>
                  </tr>
                ))}
                <tr>
                  <th>Item level</th>
                  <td className="v">{item.il}</td>
                </tr>
                <tr>
                  <th>Price</th>
                  <td className="v">
                    {item.price[0] === item.price[1] ? item.price[0] : `${item.price[0]}–${item.price[1]}`}
                  </td>
                </tr>
              </tbody>
            </table>
            <table className="req-table">
              <tbody>
                <tr>
                  <th>Allowed classes</th>
                  <td className="v">
                    {allowedClasses.length === CLASSES.length ? 'All' : allowedClasses.map(c => c.name).join(', ')}
                  </td>
                </tr>
                <tr>
                  <th>Type</th>
                  <td className="v">
                    {[itemTypeLabel(item), itemTypeOptionLabel(item), itemLocLabel(item)].filter(Boolean).join(' · ')}
                  </td>
                </tr>
                <tr>
                  <th>Game mode</th>
                  <td className="v">{item.m === 0 ? 'TH4' : item.m === 1 ? 'Classic' : 'TH4 + Classic'}</td>
                </tr>
                {fx.length > 0 && (
                  <tr>
                    <th>Built-in effects</th>
                    <td className="v">{fx.map(e => baseEffectText(e)).join(' · ')}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* ============================================================== */}
        <div className="section-title" id="how">
          2 · How to get it
        </div>

        {/* ---------------- A. Base stat gate ---------------- */}
        <div className="sub-title">
          <InfoTip
            tip={
              <>
                <div className="term-tip-h">
                  <span className="term-tip-k">How it works</span>
                  <b>Base stat gate</b>
                </div>
                <p>
                  The minimum <b>Base</b> STR / MAG / DEX / VIT your character needs for this base to be eligible from that source at that
                  character level. Only Base stats count — gear, perks and buffs do not.
                </p>
                <p>
                  <span className="tt-l">Calculation</span>needed stat = the base’s maximum requirement − level bonus (minimum 0, so 0 = already
                  covered at that level).
                </p>
                <ul>
                  <li>
                    <b>Monster drops &amp; ordinary chests</b> — <code>floor(clvl/2) + 25</code>
                  </li>
                  <li>
                    <b>Boss drops &amp; quest chests</b> — <code>floor(9·clvl/15) + 10</code>
                  </li>
                  <li>
                    <b>Griswold &amp; Wirt</b> — <code>floor(clvl/2) + 15</code> (shops cap at 765)
                  </li>
                </ul>
              </>
            }
          >
            A · Base stat gate
          </InfoTip>
        </div>
        <StatGate item={item} />

        {/* ---------------- B. Sources ---------------- */}
        <div className="sub-title">B · Sources</div>

        {(bit('monster') || bit('boss') || bit('chest') || bit('goodChest')) && (
          <>
            <div className="src-head">Drop and Chests</div>
            <DropTables
              item={item}
              rows={d.maxReqByD}
              range={d.range}
              lookup={lookupCache}
              showMonster={bit('monster')}
              showBoss={bit('boss')}
              showChest={bit('chest') || bit('goodChest')}
            />
          </>
        )}

        {(bit('griswoldBasic') || bit('griswoldPremium') || bit('wirt')) && (
          <>
            <div className="src-head">Vendors</div>
            {bit('griswoldBasic') && d.basicMin != null && (
              <div className="vendor-block">
                <div className="vendor-head">Griswold basic</div>
                <p className="shop-basic">
                  {d.basicMin === 1 ? 'White stock at any clvl.' : `White stock from clvl ${d.basicMin}.`}
                </p>
              </div>
            )}
            <ShopTables
              item={item}
              showPremium={bit('griswoldPremium')}
              showWirt={bit('wirt')}
              gris={d.gris}
              wirtMin={d.wirtMin}
              windows={d.windows}
            />
          </>
        )}

        {excludedLabels.length > 0 && (
          <div className="src-excluded">
            <b>Not available from:</b> {excludedLabels.join(' · ')}
          </div>
        )}

        {/* ---------------- C. Unique ---------------- */}
        <div className="sub-title">C · Unique</div>
        <div className="form-card">
          {d.uniques.length === 0 ? (
            <div className="src-desc">No unique uses this base.</div>
          ) : (
            <>
              {(chNever || !d.inTh4) && (
                <div className="src-desc">{chNever ? 'Never drops.' : 'Not in the TH4 loot pool.'}</div>
              )}
              <UniqueVariants item={item} rows={d.uniques} lookup={lookupCache} />
            </>
          )}
        </div>
      </div>
    </main>
  );
}

/** Bases without an affix category (Other / Gold / Ear) never get magic affixes. */
function itemAffixNone(item: ItemRow): boolean {
  return item.code === 0 || item.code === 11 || item.code === 14;
}
