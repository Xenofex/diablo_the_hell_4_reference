import { BASE_GROUPS, CLASSES, GROUPS } from '../lib/classes';
import { clampClvl, type CatParam, type ListFilters, type ListType, type SortMode } from '../lib/filters';
import { useDebouncedInput } from '../lib/useDebouncedInput';

interface Props {
  filters: ListFilters;
  onChange: (patch: Partial<ListFilters>) => void;
}

const TYPES: { id: ListType; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'perk', label: 'Perks' },
  { id: 'synergy', label: 'Synergies' },
];

export default function FilterBar({ filters, onChange }: Props) {
  const search = useDebouncedInput(filters.q, q => onChange({ q }));

  function changeType(type: ListType) {
    let cat = filters.cat;
    if ((type === 'synergy' && cat !== 'all' && cat !== 'SYNERGY') || (type === 'perk' && cat === 'SYNERGY')) cat = 'all';
    onChange({ type, cat });
  }
  function changeCat(cat: CatParam) {
    if (cat === 'SYNERGY') onChange({ cat, type: 'synergy' });
    else if (cat !== 'all' && filters.type === 'synergy') onChange({ cat, type: 'perk' });
    else onChange({ cat });
  }

  return (
    <section className="controls">
      <div className="wrap controls-inner">
        <div className="search-wrap">
          <input
            id="q"
            type="search"
            placeholder="Search name, effect, id…  ( press / )"
            autoComplete="off"
            spellCheck={false}
            value={search.value}
            onChange={e => search.onChange(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Escape') {
                e.currentTarget.blur();
                search.clear();
              }
            }}
          />
        </div>

        <div className="seg" role="tablist" aria-label="Type">
          {TYPES.map(t => (
            <button key={t.id} type="button" className={filters.type === t.id ? 'on' : ''} onClick={() => changeType(t.id)}>
              {t.label}
            </button>
          ))}
        </div>

        <label className="field" title="Filter by class. Whole-base-class entries match any subclass.">
          <span>Class</span>
          <select id="cls" value={filters.cls} onChange={e => onChange({ cls: e.target.value })}>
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

        <label className="field">
          <span>Category</span>
          <select id="cat" value={filters.cat} onChange={e => changeCat(e.target.value as CatParam)}>
            <option value="all">All categories</option>
            <option value="DEFENSIVE">Defensive</option>
            <option value="OFFENSIVE">Offensive</option>
            <option value="UTILITY">Utility</option>
            <option value="SYNERGY">Synergies</option>
          </select>
        </label>

        <label
          className="field"
          title="Highlights the latest rank whose character-level requirement is met (does not check prerequisite perks, stats, or traits)."
        >
          <span>Your clvl</span>
          <input
            id="clvl"
            type="number"
            min={1}
            max={150}
            inputMode="numeric"
            value={filters.clvl ?? ''}
            onChange={e => {
              const raw = e.target.value;
              if (raw === '') {
                onChange({ clvl: null, only: false });
                return;
              }
              const n = parseInt(raw, 10);
              if (!Number.isNaN(n)) onChange({ clvl: clampClvl(n) });
            }}
          />
        </label>

        <label className="check" title="Hide entries with no rank available at this character level/class">
          <input
            type="checkbox"
            checked={filters.only}
            disabled={filters.clvl == null}
            onChange={e => onChange({ only: e.target.checked })}
          />
          <span>Only available</span>
        </label>

        <label className="field">
          <span>Sort</span>
          <select id="sort" value={filters.sort} onChange={e => onChange({ sort: e.target.value as SortMode })}>
            <option value="panel">Panel order</option>
            <option value="name">Name A–Z</option>
            <option value="clvl">First clvl</option>
          </select>
        </label>
      </div>
    </section>
  );
}
