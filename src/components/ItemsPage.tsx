import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import type { ItemRow } from '../types';
import { BASE_GROUPS, CLASSES, GROUPS, fmtMask } from '../lib/classes';
import { setPageMeta } from '../lib/pageMeta';
import {
  ITEM_ENUMS,
  ITEMS,
  ITEM_CONSTS,
  ITEM_TYPE_GROUPS,
  ITEMS_VERSION,
  MONSTERS,
  buildItemsQuery,
  classFilterAvailable,
  defenseText,
  dmgText,
  filteredItems,
  itemClassMask,
  itemCodeLabel,
  itemHref,
  itemLocLabel,
  itemTypeLabel,
  itemTypeOption,
  itemTypeOptionLabel,
  matchesTypeOption,
  readItemFilters,
  reqText,
  type ItemFilters,
} from '../lib/items';
import {
  SOURCE_KEYS,
  SOURCE_LABEL,
  SOURCE_SHORT,
  STATIC_SOURCE_HINT,
  staticSourceMask,
} from '../lib/drops';
import { useFullWidth } from '../lib/useFullWidth';
import { useScrollSync } from '../lib/useScrollSync';
import { useAutoFullWidth } from '../lib/useAutoFullWidth';
import { useDebouncedInput } from '../lib/useDebouncedInput';

const PAGE = 150;
/** The 8-column item table reads worse when stretched across very wide screens. Keep in sync with --items-table-max-w. */
const ITEMS_TABLE_MAX_W = 1800;
/** Survives route remounts so Back from a detail page restores the current page before scroll restoration. */
let persistedPage = 1;
let persistedKey: string | null = null;

function pageNumbers(current: number, total: number): (number | '…')[] {
  if (total <= 9) return Array.from({ length: total }, (_, i) => i + 1);
  const set = new Set<number>([1, total, current, current - 1, current + 1]);
  if (current <= 4) for (let n = 2; n <= 5; n++) set.add(n);
  if (current >= total - 3) for (let n = total - 4; n <= total - 1; n++) set.add(n);
  const sorted = [...set].filter(n => n >= 1 && n <= total).sort((a, b) => a - b);
  const out: (number | '…')[] = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) out.push('…');
    out.push(sorted[i]);
  }
  return out;
}

function ItemsPager({ page, totalPages, onPage }: { page: number; totalPages: number; onPage: (p: number) => void }) {
  if (totalPages <= 1) return null;
  return (
    <nav className="items-pager" aria-label="Item pages">
      <button type="button" className="pg-btn" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        ← Previous
      </button>
      <span className="pg-nums">
        {pageNumbers(page, totalPages).map((p, i) =>
          p === '…' ? (
            <span key={'gap-' + i} className="pg-gap">
              …
            </span>
          ) : (
            <button
              key={p}
              type="button"
              className={'pg-btn pg-num' + (p === page ? ' on' : '')}
              aria-current={p === page ? 'page' : undefined}
              onClick={() => onPage(p)}
            >
              {p}
            </button>
          ),
        )}
      </span>
      <button type="button" className="pg-btn" disabled={page >= totalPages} onClick={() => onPage(page + 1)}>
        Next →
      </button>
      <span className="pg-pos">
        Page {page} of {totalPages}
      </span>
    </nav>
  );
}

/** Static base-level source pills (TH4 mode, no character state) — hover explains the rule for each source. */
function SourcePills({ mask }: { mask: number }) {
  return (
    <span className="src-pills">
      {SOURCE_KEYS.map((k, i) => {
        const on = (mask & (1 << i)) !== 0;
        return (
          <span
            key={k}
            className={'src-pill ' + (on ? 'ok' : 'no')}
            title={`${SOURCE_LABEL[k]} — ${on ? 'possible in principle' : 'never'}: ${STATIC_SOURCE_HINT[k]}`}
          >
            {SOURCE_SHORT[k]}
          </span>
        );
      })}
    </span>
  );
}

export default function ItemsPage() {
  const [sp, setSp] = useSearchParams();
  const navigate = useNavigate();
  const filters = useMemo<ItemFilters>(() => readItemFilters(sp), [sp]);
  const spKey = sp.toString();
  const [page, setPageState] = useState(() => (persistedKey === spKey ? persistedPage : 1));
  const fullWidth = useFullWidth();
  const { headRef, bodyRef, onBodyScroll, resetScroll } = useScrollSync();
  const search = useDebouncedInput(filters.q, q => updateFilters({ q }));
  const bodyTableRef = useRef<HTMLTableElement>(null);
  const [colWidths, setColWidths] = useState<number[] | null>(null);
  const lastSpKey = useRef<string | null>(null);

  const setPage = (p: number) => {
    persistedPage = p;
    persistedKey = spKey;
    setPageState(p);
  };
  const goToPage = (p: number) => {
    resetScroll();
    window.scrollTo({ top: 0, left: 0 });
    setPage(p);
  };

  useEffect(() => {
    setPageMeta(
      'Items — The Hell 4 Item Database',
      'Base items in The Hell 4: damage, defense, requirements, and who can equip them.',
    );
  }, []);
  useEffect(() => {
    if (lastSpKey.current === spKey) return;
    const first = lastSpKey.current === null;
    lastSpKey.current = spKey;
    if (first && persistedKey === spKey) return; // initial mount: keep the page we came back to
    persistedPage = 1;
    persistedKey = spKey;
    setPageState(1);
    resetScroll();
  }, [spKey, resetScroll]);

  // "/" focuses the search box, Escape clears it (same as the perk browser)
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const el = ev.target as HTMLElement | null;
      const tag = (el?.tagName || '').toLowerCase();
      const typing = tag === 'input' || tag === 'select' || tag === 'textarea';
      if (ev.key === '/' && !typing) {
        const q = document.getElementById('iq') as HTMLInputElement | null;
        if (q) {
          ev.preventDefault();
          q.focus();
          q.select();
        }
      } else if (ev.key === 'Escape' && el && el.id === 'iq') {
        el.blur();
        search.clear();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function updateFilters(patch: Partial<ItemFilters>) {
    const next = { ...filters, ...patch };
    if (patch.cls !== undefined && patch.cls !== filters.cls && next.type) {
      // drop a type selection the newly chosen class has no base for
      const still = ITEMS.some(it => classFilterAvailable(it, next.cls) && matchesTypeOption(it, next.type));
      if (!still) next.type = '';
    }
    setSp(buildItemsQuery(next), { replace: true });
  }

  // Rows available to the class filter — the type dropdown is built from these only
  const clsRows = useMemo<ItemRow[]>(
    () => (filters.cls === 'all' ? ITEMS : ITEMS.filter(it => classFilterAvailable(it, filters.cls))),
    [filters.cls],
  );
  const typeGroups = useMemo(() => {
    const have = new Set<string>();
    for (const it of clsRows) {
      const o = itemTypeOption(it);
      if (o) have.add(o.id);
    }
    return ITEM_TYPE_GROUPS.map(g => ({ label: g.label, options: g.options.filter(o => have.has(o.id)) })).filter(g => g.options.length > 0);
  }, [clsRows]);

  const typeIds = useMemo(() => new Set(typeGroups.flatMap(g => g.options.map(o => o.id))), [typeGroups]);
  const effType = typeIds.has(filters.type) ? filters.type : '';

  const rows = useMemo(
    () => filteredItems(filters).map(item => ({ item, mask: staticSourceMask(item, ITEM_CONSTS, MONSTERS) })),
    [filters],
  );
  // carry the current filter/sort query to the detail page so it can offer prev / next navigation
  const listState = useMemo(() => ({ itemsList: sp.toString() }), [sp]);

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE));
  const effPage = Math.min(page, totalPages);
  const pageStart = rows.length ? (effPage - 1) * PAGE : 0;
  const shown = rows.slice(pageStart, pageStart + PAGE);
  const pageEnd = pageStart + shown.length;
  const withSource = rows.reduce((n, r) => n + (r.mask ? 1 : 0), 0);

  const { autoWide, style: wideStyle } = useAutoFullWidth(!fullWidth, bodyTableRef, `${spKey}|${effPage}`, 'max-content', ITEMS_TABLE_MAX_W);

  // Centred layout: the item table is split into a sticky header table and a horizontally
  // scrolling body table. Measure the body columns and mirror their widths onto the header.
  useLayoutEffect(() => {
    if (fullWidth) {
      setColWidths(null);
      return;
    }
    const table = bodyTableRef.current;
    if (!table) return;
    let raf = 0;
    const measure = () => {
      const row = table.querySelector('tbody tr');
      if (!row) return;
      const next = Array.from(row.children).map(td => Math.round(td.getBoundingClientRect().width * 100) / 100);
      setColWidths(prev => (prev && prev.length === next.length && prev.every((w, i) => Math.abs(w - next[i]) < 0.5) ? prev : next));
    };
    measure();
    const ro = new ResizeObserver(() => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        measure();
      });
    });
    ro.observe(table);
    return () => {
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, [fullWidth, rows, effPage, autoWide]);

  const headWidth = colWidths ? colWidths.reduce((a, b) => a + b, 0) : null;
  const itemHead = (
    <thead>
      <tr>
        <th>Item</th>
        <th>Type</th>
        <th className="num">iLvl</th>
        <th>Damage / defence</th>
        <th>Requirements (min–max)</th>
        <th>Classes</th>
        <th className="num">Price</th>
        <th>Sources (static)</th>
      </tr>
    </thead>
  );
  const itemBody = (
    <tbody>
      {shown.map(({ item, mask }) => {
        const href = itemHref(item);
        const def = defenseText(item);
        const dmg = dmgText(item);
        const cls = mask === 0 ? 'no-src' : '';
        return (
          <tr key={item.id} className={cls} onClick={() => navigate(href, { state: listState })}>
            <td className="it-name">
              <Link className="nm" to={href} state={listState} onClick={e => e.stopPropagation()}>
                {item.n}
              </Link>
              {item.m === 1 && <span className="chip mini cmode">Classic only</span>}
              {item.ch === 0 && <span className="chip mini never">never drops</span>}
              {item.ch === 2 && <span className="chip mini dbl">×2 weight</span>}
              <div className="it-sub">
                #{item.id}
                {item.n2 ? ` · ${item.n2}` : ''}
                {item.mc !== 0 ? ` · ${ITEM_ENUMS.magics[item.mc]}` : ''}
                {item.sp !== 0 ? ` · ${ITEM_ENUMS.spells[item.sp]}` : ''}
              </div>
            </td>
            <td className="it-type">
              {itemTypeOptionLabel(item)}
              <div className="it-sub">
                {itemCodeLabel(item) !== itemTypeOptionLabel(item) ? `${itemCodeLabel(item)} · ` : ''}
                {itemTypeLabel(item)} · {itemLocLabel(item)}
              </div>
            </td>
            <td className="num">{item.il}</td>
            <td className="it-stat">
              {dmg && (
                <div>
                  <span className="lbl">DMG</span> {dmg}
                </div>
              )}
              {def && <div>{def}</div>}
              {!dmg && !def && <span className="dim">—</span>}
            </td>
            <td className="it-req">{reqText(item) || <span className="dim">—</span>}</td>
            <td className="it-cls">{fmtMask(itemClassMask(item))}</td>
            <td className="num">{item.price[1] ? (item.price[0] === item.price[1] ? item.price[0] : `${item.price[0]}–${item.price[1]}`) : '—'}</td>
            <td className="it-src">
              <SourcePills mask={mask} />
            </td>
          </tr>
        );
      })}
    </tbody>
  );

  return (
    <main className="wrap">
      <div className="detail">
        <div className="crumbs">
          <Link to="/">Home</Link> › Items
        </div>
        <div className="detail-head">
          <h2>Items</h2>
          <span className="chip cat-OTHER">{ITEMS.length} base items</span>
          <span className="chip cat-OTHER">{ITEM_ENUMS.codes.filter(Boolean).length - 1} item codes</span>
          <Link className="chip-link" to="/items/drop-rules">
            How drops work →
          </Link>
        </div>
        <p className="lead" style={{ fontSize: 14.5 }}>
          Every base item from <code>BaseItemsData[]</code> (<code>BaseItems.cpp</code>, v{ITEMS_VERSION}) with its stats, requirements and the
          sources that can offer it. The list is stateless: the <b>Sources</b> column shows which of the seven sources can give this base in
          principle (base-level rules, not your character). Pick a row for the full <b>How to get it</b> breakdown — Base-stat gates, the
          per-difficulty Monster / Boss / Chest drop table, Griswold / Wirt clvl ranges and unique items — or read the{' '}
          <Link to="/items/drop-rules">Drop Rules</Link> for the reasoning in plain words.
        </p>

        <div className="item-filters">
          <div className="items-search">
            <input
              id="iq"
              type="search"
              placeholder="Search name, type, id…  ( press / )"
              value={search.value}
              onChange={e => search.onChange(e.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </div>
          <label className="field" title="Show only bases available to this class (class mask; Exiles also respect ForbiddenForExiles). A whole base class matches any of its subclasses.">
            <span>Class</span>
            <select id="icls" value={filters.cls} onChange={e => updateFilters({ cls: e.target.value })}>
              <option value="all">All classes</option>
              <optgroup label="Whole base classes">
                {GROUPS.map((g, i) => (
                  <option key={g.label} value={'g' + i}>
                    {g.label}
                  </option>
                ))}
              </optgroup>
              {BASE_GROUPS.map(b => (
                <optgroup key={b.name} label={b.name}>
                  {b.idx.map(ci => (
                    <option key={ci} value={String(ci)}>
                      {CLASSES[ci]}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="field" title="Combined item type. With a class filter set, only types that class can use are offered.">
            <span>Type</span>
            <select id="itype" value={effType} onChange={e => updateFilters({ type: e.target.value })}>
              <option value="">All types</option>
              {typeGroups.map(g => (
                <optgroup key={g.label} label={g.label}>
                  {g.options.map(o => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="field">
            <span>iLvl min</span>
            <input
              type="number"
              min={0}
              max={999}
              value={filters.ilMin ?? ''}
              onChange={e => updateFilters({ ilMin: e.target.value === '' ? null : Math.max(0, parseInt(e.target.value, 10) || 0) })}
            />
          </label>
          <label className="field">
            <span>iLvl max</span>
            <input
              type="number"
              min={0}
              max={999}
              value={filters.ilMax ?? ''}
              onChange={e => updateFilters({ ilMax: e.target.value === '' ? null : Math.max(0, parseInt(e.target.value, 10) || 0) })}
            />
          </label>
          <label className="field">
            <span>Sort</span>
            <select value={filters.sort} onChange={e => updateFilters({ sort: e.target.value as ItemFilters['sort'] })}>
              <option value="il">Item level (droppable first)</option>
              <option value="name">Name A–Z</option>
              <option value="dmg">Max damage</option>
              <option value="id">Base id</option>
            </select>
          </label>
          <label className="check" title="Hide bases with ChanceToDrop = 0 (never drop or sold)">
            <input type="checkbox" checked={filters.dropOnly} onChange={e => updateFilters({ dropOnly: e.target.checked })} />
            <span>Droppable only</span>
          </label>
        </div>

        <div className="list-meta">
          <div>
            Showing <b>{rows.length ? pageStart + 1 : 0}–{pageEnd}</b> of <b>{rows.length}</b> matching base items ({ITEMS.length} total ·{' '}
            {clsRows.length} for the class filter) · <b>{withSource}</b> with at least one source in TH4
            {totalPages > 1 && (
              <>
                {' '}
                · page <b>{effPage}</b> of <b>{totalPages}</b>
              </>
            )}
          </div>
          <div className="hint">
            Damage = min-damage roll / max-damage roll · Requirements = template Min–Max (the drop and shop gates compare the Max column) ·
            Hover a source pill for its rule · Click a row for the full breakdown
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="empty">
            <b>Nothing matches these filters</b>
            Try clearing the search, class, type, item level or droppable-only filters.
          </div>
        ) : (
          <>
            <ItemsPager page={effPage} totalPages={totalPages} onPage={goToPage} />
            {fullWidth ? (
              <div className="table-wrap items-wrap">
                <table className="items">
                  {itemHead}
                  {itemBody}
                </table>
              </div>
            ) : (
              <div className={'items-shell' + (autoWide ? ' auto-wide' : '')} style={wideStyle}>
                <div className="items-head" ref={headRef}>
                  <table
                    className={'items items-head-tbl' + (colWidths ? ' synced' : '')}
                    style={headWidth != null ? { width: headWidth } : undefined}
                  >
                    {colWidths && (
                      <colgroup>
                        {colWidths.map((w, i) => (
                          <col key={i} style={{ width: w }} />
                        ))}
                      </colgroup>
                    )}
                    {itemHead}
                  </table>
                </div>
                <div className="table-wrap items-wrap items-scroll" ref={bodyRef} onScroll={onBodyScroll}>
                  <table className="items" ref={bodyTableRef}>
                    {itemBody}
                  </table>
                </div>
              </div>
            )}
            <ItemsPager page={effPage} totalPages={totalPages} onPage={goToPage} />
            <div className="src-legend">
              <b>Sources:</b>{' '}
              {SOURCE_KEYS.map((k, i) => (
                <span key={k}>
                  {i > 0 && ' · '}
                  <span className="src-pill ok">{SOURCE_SHORT[k]}</span> {SOURCE_LABEL[k]}
                </span>
              ))}
              <span className="dim">
                {' '}
                — bright = the base can come from that source in principle (TH4 pool, base-level rules, not your character); dim = never from it.
                Rows with no bright pill are dimmed. Hover a pill for the conditions.
              </span>
            </div>
          </>
        )}
        <p className="hint" style={{ marginTop: 10 }}>
          Each item’s detail page shows the Base-stat gates at clvl 20 / 40 / 60 / 80 / 100, the per-difficulty Monster / Boss / Chest drop
          table, the Griswold and Wirt clvl tables, and the base’s unique items. Trait-specific filters are not modelled — see{' '}
          <Link to="/items/drop-rules">what is not modelled</Link>.
        </p>
      </div>
    </main>
  );
}
