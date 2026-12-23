import { useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { CLASSES } from '../lib/classes';
import { setPageMeta } from '../lib/pageMeta';
import { AFFIXES, ITEMS_VERSION, DIFFICULTIES, ITEMS_BY_ID, ITEM_CONSTS, MONSTERS } from '../lib/items';
import {
  DEFAULT_STATE,
  affixSideChance,
  buildContext,
  griswoldCap,
  griswoldStock,
  itemLevelByDungeonLevel,
  maxReqOf,
  maxReqParam,
  qlvlForMagicItem,
  shopQlvl,
  wirtQ,
} from '../lib/drops';

const POOL_EX_DLVLS = [1, 5, 10, 13, 14, 15, 16, 24];
const IL_COLS = [1, 6, 12, 14, 17, 20, 24];
const CAP_COLS = [1, 8, 14, 17, 24];
const SHOP_CLVLS = [24, 30, 40, 50, 60, 80, 100];

function ilFormula(D: number): string {
  if (D === 0) return 'dlvl for dlvl 1–16 · floor(dlvl/2) + 8 for dlvl 17–24';
  if (D === 1) return 'floor(dlvl/4) + 19';
  if (D === 2) return 'floor(dlvl/4) + 25';
  return 'floor(5·dlvl/12) + 10·D + 2';
}

export default function DropRulesPage() {
  useEffect(() => {
    setPageMeta(
      'Drop Rules — The Hell 4 Item Database',
      'How The Hell 4 builds monster drops, shop stock, and Griswold’s anvil.',
    );
  }, []);

  // The worked example from docs/item-db-brief.md §3.12 (Warrior, clvl 24, Horror, dlvl 14, 130/5/34/20)
  const ex = useMemo(() => buildContext(DEFAULT_STATE, MONSTERS, ITEM_CONSTS, CLASSES), []);

  const poolTable = useMemo(() => {
    const out: { dlvl: number; n: number; min: number; avg: string; max: number; top: string }[] = [];
    for (let dlvl = 1; dlvl <= 24; dlvl++) {
      const pool = MONSTERS.filter(
        m => (m.valid & 1) !== 0 && dlvl >= Math.floor((15 * m.dmin) / 30) + 1 && dlvl <= Math.floor((15 * m.dmax) / 30) + 1,
      );
      if (!pool.length) continue;
      const mlvls = pool.map(m => m.mlvl);
      const avg = (mlvls.reduce((a, b) => a + b, 0) / mlvls.length).toFixed(1);
      const top = pool
        .slice()
        .sort((a, b) => b.mlvl - a.mlvl)
        .slice(0, 2)
        .map(m => `${m.name} (${m.mlvl})`)
        .join(', ');
      out.push({ dlvl, n: pool.length, min: Math.min(...mlvls), avg, max: Math.max(...mlvls), top });
    }
    return out;
  }, []);

  const capThresholds = useMemo(() => {
    return [
      { id: 126, label: 'Broad Sword' },
      { id: 47, label: 'Siege Hammer' },
      { id: 112, label: 'Serrated Sword' },
      { id: 92, label: 'Battle Sword' },
      { id: 13, label: 'Hauberk' },
    ].map(({ id, label }) => {
      const it = ITEMS_BY_ID.get(id);
      const req = it ? maxReqOf(it) : 0;
      const need = Math.ceil((req - 20) / 5);
      return { id, label: it?.n ?? label, req, need, possible: need <= 24 };
    });
  }, []);

  const shopRows = useMemo(() => {
    return SHOP_CLVLS.map(clvl => {
      const s = { ...DEFAULT_STATE, clvl };
      const smp = { ...s, mp: true };
      const stock = griswoldStock(s, ITEM_CONSTS);
      return {
        clvl,
        basic: shopQlvl(s),
        basicMp: shopQlvl(smp),
        gris: griswoldCap(s),
        grisTop: Math.max(...stock),
        wirt: wirtQ(s),
      };
    });
  }, []);

  const dmgAffixes = useMemo(
    () =>
      AFFIXES.filter(a => a.fx === 'AE_PERCENT_DAMAGE' && a.p === 1)
        .slice()
        .sort((a, b) => a.q - b.q),
    [],
  );
  const hitAffixes = useMemo(
    () =>
      AFFIXES.filter(a => a.fx === 'AE_TO_HIT' && a.p === 1 && (a.m & 0x3f) !== 0)
        .slice()
        .sort((a, b) => a.q - b.q),
    [],
  );
  const sides = affixSideChance();
  const pct = (n: number) => (n * 100).toFixed(1).replace(/\.0$/, '') + '%';

  return (
    <main className="wrap">
      <div className="detail rules">
        <div className="crumbs">
          <Link to="/">Home</Link> › <Link to="/items">Items</Link> › Drop Rules
        </div>
        <div className="detail-head">
          <h2>Drop Rules</h2>
          <span className="chip cat-OTHER">TH4 v{ITEMS_VERSION} source</span>
          <Link className="chip-link" to="/items">
            Open the item browser →
          </Link>
        </div>
        <p className="lead" style={{ fontSize: 15 }}>
          Why does an item drop for one character and not another? Every base item is filtered by a handful of plain checks before it can
          appear from a monster, a chest or a town shop — and the checks are mostly about <b>your base stats</b>, <b>how deep you are</b>,{' '}
          <b>your difficulty</b> and <b>your class</b>, not about luck. This page explains each check in plain words; the item pages show them
          for every base item as stateless circumstances: needed monster levels and where those monsters spawn, clvl ranges for Griswold and
          Wirt, and Base-stat gate tables.
        </p>

        <nav className="rules-toc" aria-label="Sections">
          {[
            ['overview', '1 · Three ways gear appears'],
            ['checks', '2 · Your two loot checks'],
            ['depth', '3 · Depth: monster pools & chest item level'],
            ['quality', '4 · Quality levels & affixes'],
            ['shops', '5 · Shops'],
            ['equip', '6 · Looting vs equipping'],
            ['why', '7 · Why can’t I get X?'],
            ['example', '8 · Worked example'],
            ['not-modelled', '9 · Not modelled yet'],
          ].map(([id, label]) => (
            <button key={id} type="button" onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
              {label}
            </button>
          ))}
        </nav>

        {/* 1 ------------------------------------------------------------------------------------------------ */}
        <section className="rule-sec" id="overview">
          <h3>
            <span className="num">01</span> Three ways gear appears
          </h3>
          <div className="rule-cards">
            <div className="rule-card">
              <h4>Kill monsters (and bosses)</h4>
              <p>
                Each normal monster can drop at most one item. First a 40% drop chance rolls (28% in Outbreak); then 75% of those drops become
                gold (the gold share shrinks at higher difficulties). Only the rest pick a <b>base item</b>, uniformly from the pool that passed
                the filters for this character and this monster — and then that base is rolled into white, magic or unique.
              </p>
            </div>
            <div className="rule-card">
              <h4>Open chests &amp; objects</h4>
              <p>
                Chests, sarcophagi and barrels roll the same way with a 75% gold-first chance. Ordinary objects use the cheap pool; quest-level
                (“good”) chests and objects that drop items on death use the boss pool and always produce at least a magic item. Their quality
                comes from the <b>dungeon level</b>, not from a monster.
              </p>
            </div>
            <div className="rule-card">
              <h4>Buy from town shops</h4>
              <p>
                Griswold (white basics + 15 magic slots), Wirt (one item) and the other vendors build their stock from <b>your character level</b>{' '}
                only. Dungeon level and difficulty are ignored; the only stat check is the lighter vendor gate.
              </p>
            </div>
          </div>
          <div className="rule-box">
            <b>Two different “levels” are easy to mix up.</b> <b>itemLevel</b> is a property of the base item (shown as “iLvl”): how deep it is
            meant to appear. <b>Quality level (“qlvl”)</b> is the number a drop is generated at: it decides how rare the roll is and which
            affixes can attach. A monster’s qlvl comes from the monster, a chest’s from the dungeon, a shop’s from your clvl.
          </div>
        </section>

        {/* 2 ------------------------------------------------------------------------------------------------ */}
        <section className="rule-sec" id="checks">
          <h3>
            <span className="num">02</span> Your two loot checks: base stats and the requirement cap
          </h3>
          <p>
            Before a monster drop or a chest item is allowed, the game asks two questions about <em>you</em> (in non-Classic games):
          </p>
          <div className="rule-tbl-wrap">
            <table className="rule-tbl">
              <thead>
                <tr>
                  <th>Check</th>
                  <th>Formula</th>
                  <th>Who uses it</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Monster / ordinary chest stat gate</td>
                  <td>
                    <code>BaseSTAT + floor(clvl/2) + 25 ≥ ReqMax</code>, for all four stats
                  </td>
                  <td>normal monster drops, ordinary chests / objects</td>
                </tr>
                <tr>
                  <td>Boss / quest chest stat gate</td>
                  <td>
                    <code>BaseSTAT + floor(9·clvl/15) + 10 ≥ ReqMax</code>, for all four stats
                  </td>
                  <td>boss drops and quest-level (“good”) chests</td>
                </tr>
                <tr>
                  <td>Vendor gate</td>
                  <td>
                    <code>min(BaseSTAT + floor(clvl/2) + 15, 765) ≥ ReqMax</code>, for all four stats
                  </td>
                  <td>every shop (Griswold, Wirt, Adria, Pepin)</td>
                </tr>
                <tr>
                  <td>Requirement cap</td>
                  <td>
                    <code>20 + 110·Difficulty + 5·dlvl ≥ ReqMax</code>
                  </td>
                  <td>monster drops, bosses, both chest pools — <b>not</b> shops</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p>
            <b>Only your Base stats count.</b> Those are the points you allocated plus elixirs and shrines — gear bonuses, the Gain Dexterity perk,
            stat affixes and so on do <b>not</b> help you find loot. The check compares against the base template’s <b>Max</b> requirement column
            (for example Short Knife’s DEX 11–13 is checked as 13, not 11). Class, specialization and every other roll happen after this.
          </p>
          <p>
            <b>The requirement cap</b> is the “cut from above”: at a given difficulty and dungeon level, bases whose highest requirement exceeds
            the cap cannot drop there at all, however strong you are. On <b>Horror</b> it is <code>20 + 5·dlvl</code>, so dlvl 14 caps at{' '}
            <b>90</b> and even dlvl 24 caps at <b>140</b>. Purgatory adds 110 (dlvl 1 → 135, dlvl 24 → 250), Doom adds 220, and so on up to
            Inferno dlvl 24 → 1020. Dark Campaign skips the cap; Outbreak skips the cap and the cut-from-below.
          </p>
          <div className="rule-tbl-wrap">
            <table className="rule-tbl">
              <thead>
                <tr>
                  <th>Difficulty</th>
                  <th className="num">dlvl 1</th>
                  <th className="num">dlvl 8</th>
                  <th className="num">dlvl 14</th>
                  <th className="num">dlvl 17</th>
                  <th className="num">dlvl 24</th>
                </tr>
              </thead>
              <tbody>
                {DIFFICULTIES.map(d => (
                  <tr key={d.d}>
                    <td>
                      {d.d} · {d.name}
                    </td>
                    {CAP_COLS.map(l => (
                      <td key={l} className="num">
                        {maxReqParam(d.d, l)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            <b>Cut from below</b> is the opposite limiter at Difficulty 1+: after Purgatory begins, <em>equippable</em> bases below a minimum
            itemLevel are skipped so early bases stop cluttering deep loot. Monster drops and ordinary chests use{' '}
            <code>6·Difficulty + floor(dlvl/4)</code> (Ironman / Nightmare: <code>8·Difficulty + floor(dlvl/3)</code>); bosses and quest chests
            use <code>8·Difficulty + floor(dlvl/3)</code> (Ironman / Nightmare: <code>10·Difficulty + floor(5·dlvl/12)</code>). Non-equippable
            bases (rings, amulets, potions, books, other) are not cut. Horror has no cut-from-below.
          </p>
        </section>

        {/* 3 ------------------------------------------------------------------------------------------------ */}
        <section className="rule-sec" id="depth">
          <h3>
            <span className="num">03</span> Depth: monster pools &amp; chest item level
          </h3>
          <p>
            Your dungeon level (<code>dlvl</code>, 1–24) picks which monster types can spawn, and nothing else about a monster drop depends on
            depth. A monster can spawn when <code>dlvl</code> is inside <code>dlvl ≥ floor(15·dmin/30) + 1</code> and{' '}
            <code>dlvl ≤ floor(15·dmax/30) + 1</code> (TH4-valid monsters, <code>valid &amp; 1</code>). Its <b>MonsterBaseLevel</b> (“mlvl”) is
            the drop quality level.
          </p>
          <div className="rule-tbl-wrap" style={{ maxHeight: 420, overflowY: 'auto' }}>
            <table className="rule-tbl">
              <thead>
                <tr>
                  <th className="num">dlvl</th>
                  <th className="num">monster types</th>
                  <th className="num">mlvl min</th>
                  <th className="num">avg</th>
                  <th className="num">max</th>
                  <th>highest-mlvl examples</th>
                </tr>
              </thead>
              <tbody>
                {poolTable.map(r => (
                  <tr key={r.dlvl} className={POOL_EX_DLVLS.includes(r.dlvl) ? 'hl' : undefined}>
                    <td className="num">{r.dlvl}</td>
                    <td className="num">{r.n}</td>
                    <td className="num">{r.min}</td>
                    <td className="num">{r.avg}</td>
                    <td className="num">{r.max}</td>
                    <td>{r.top}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            On Purgatory and above the game raises every monster’s <em>runtime</em> MonsterLevel by <code>15·Difficulty</code> (Purgatory +15,
            Doom +30, … Inferno +120). That boosted number is used for the availability checks: a regular monster needs{' '}
            <code>runtime MLVL ≥ itemLevel</code> on every difficulty, and on Doom through Destruction it must also pass{' '}
            <code>floor(runtime MLVL/8) + 8·Difficulty + 45 ≥ itemLevel</code>; a generic boss needs{' '}
            <code>runtime MLVL ≥ itemLevel</code> on Horror, Purgatory and Inferno and only the formula on Doom–Destruction (Purgatory also
            refuses bases above itemLevel 63). The <b>drop quality level</b> is still the base mlvl (boss exceptions below).
          </p>
          <p>
            Chests and objects use <b>IL = ItemLevelByDungeonLevel()</b>, then <b>doubling</b>: the generated item’s quality is{' '}
            <code>2·IL</code> and its affix window is <code>[IL, 2·IL]</code>. The base pool is everything with <code>itemLevel ≤ 2·IL</code>.
          </p>
          <div className="rule-tbl-wrap">
            <table className="rule-tbl">
              <thead>
                <tr>
                  <th>D</th>
                  <th>Difficulty</th>
                  <th>IL formula</th>
                  {IL_COLS.map(l => (
                    <th key={l} className="num">
                      dlvl {l}
                    </th>
                  ))}
                  <th className="num">2·IL at 24</th>
                </tr>
              </thead>
              <tbody>
                {DIFFICULTIES.map(d => (
                  <tr key={d.d}>
                    <td className="num">{d.d}</td>
                    <td>{d.name}</td>
                    <td>
                      <code>{ilFormula(d.d)}</code>
                    </td>
                    {IL_COLS.map(l => (
                      <td key={l} className="num">
                        {itemLevelByDungeonLevel(d.d, l)}
                      </td>
                    ))}
                    <td className="num">{2 * itemLevelByDungeonLevel(d.d, 24)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 4 ------------------------------------------------------------------------------------------------ */}
        <section className="rule-sec" id="quality">
          <h3>
            <span className="num">04</span> Quality levels, magic rolls and affixes
          </h3>
          <p>
            Once a base is chosen, <code>SetupAllItems</code> rolls its quality at the drop’s qlvl:
          </p>
          <ul>
            <li>
              <b>Monster / boss drop:</b> qlvl is the monster’s base mlvl — bosses add <b>+4</b> to their quality roll (and named bosses override
              their drop level: Butcher 12+D, Skeleton King 20+D, Hephasto 57, Lich King 56, Mordessa 55, Wielder of Shadowfang 56).
            </li>
            <li>
              <b>Ordinary chest / object:</b> qlvl = 2·IL. <b>Quest chest (“good object”):</b> qlvl = 2·IL, and the item is always magic or
              better.
            </li>
            <li>
              <b>Shop:</b> qlvl is the shop quality described in section 5.
            </li>
          </ul>
          <p>
            A roll is <b>magic or better</b> when a 5% chance (boosted by magic find) or a <code>RNG(100) ≤ qlvl</code> roll hits, or when the
            base is a spell staff, <code>IsUncommon</code>, or comes from a boss / quest chest. Magic items roll their affixes between{' '}
            <code>qlvl/2</code> and <code>qlvl</code>; for bosses and quest chests add +4 to that quality. White items keep the base stats. Rare
            items only roll in <b>Coliseum</b> mode: a rare is created when the unique roll triggers but no unique of the base qualifies
            (<code>InitRare</code>, two affix rounds in <code>[itemQuality/2, itemQuality]</code>); in normal play there are no rares.
          </p>
          <div className="rule-box">
            <b>Forms of an item.</b> A drop that fails the magic-quality roll stays <b>white</b> — and a white weapon or armour piece may come out{' '}
            <b>socketed</b> when <code>CanGrind()</code> is true: chance <code>(40 − qlvl/10) / (2 + difficulty/2)</code> percent, then
            <code>by(D, 1,1,2,2,3,3,3,3,3)</code> sockets plus up to <code>by(D, 2,3,3,4,3,3,3,3,3)</code> extra rolls at <code>320 + 10·D</code> per
            mille each. A drop that passes the magic roll becomes <b>magic</b> (affixes), or <b>unique</b> if the unique roll hits and a unique of
            the base’s <code>uniqLine</code> has <code>qualityLevel ≤ itemQuality</code> (only the highest tier ≤ itemQuality competes). Bosses,
            quest chests, Griswold premium and Wirt are always magic or better; Griswold’s basic stock is always white.
          </div>
          <div className="rule-box">
            <b>The magic re-roll.</b> Magic and rare items do not stay at the drop’s plain qlvl. They are rolled again at{' '}
            <code>QlvlForMagicItem(qlvl) = floor(qlvl/3) + 20·Difficulty + 3</code>. That number is their quality, so their affix window is{' '}
            <code>[floor(q/2), q]</code>. A Horror monster with mlvl 49 passes its plain qlvl 49 to whites and uniques, but its magic items use{' '}
            <code>floor(49/3) + 3 = 19</code> → affixes 9–19. On Inferno the same mlvl 58 monster rolls magic at{' '}
            <code>floor(58/3) + 163 = 182</code> → affixes 91–182. Bosses add +4 to the magic quality as well.
          </div>
          <p>
            <b>Unique roll:</b> a magic-or-better roll then checks a unique chance — <code>{ITEM_CONSTS.chanceUniqueMob}/1000</code> (0.1%) for a
            normal monster, <code>{ITEM_CONSTS.chanceUniqueBoss}·10 = {ITEM_CONSTS.chanceUniqueBoss * 10}/1000</code> (
            {(ITEM_CONSTS.chanceUniqueBoss * 10) / 10}%) for a boss, plus magic find ÷ {ITEM_CONSTS.magicFindUniqueDiv}. A unique must be on the
            base’s <code>uniqLine</code> with <code>qualityLevel ≤ itemQuality</code> (itemQuality is the plain drop qlvl, +4 for bosses; the magic
            re-roll never yields a unique); only the <b>highest</b> available quality tier competes, picked uniformly. If no unique qualifies, the
            item falls back to magic (or becomes rare in Coliseum). The item detail pages list every unique of each base from{' '}
            <code>UniqueItems.cpp</code> with its qualityLevel.
          </p>
          <p>
            <b>Attaching affixes</b> (<code>Item_AddAffixes</code>): a prefix is allowed {pct(sides.prefix)} of the time and a suffix{' '}
            {pct(sides.suffix)} of the time (both {pct(sides.both)}; if neither is rolled, a coin flip forces one on, so every magic item has at
            least one affix). Candidate affixes must match the base’s item-type mask (sword 1H/2H, axe, bow, armour, ring, …), the base’s
            specialization (battle / magic / thorns / …), and the quality window. “Good” items (bosses, quest chests, Griswold premium, Wirt)
            only accept <code>NotCursed</code> affixes; normal monster and low-chest rolls are treated as good 2/3 of the time. A castable staff
            cannot roll the extra-charges prefix. Double-chance affixes are simply listed twice in the bag.
          </p>
          <div className="rule-tbl-wrap">
            <div className="rule-inline-tables" style={{ padding: 10 }}>
              <div>
                <div className="affix-lbl">Weapon damage % prefixes (quality → name → roll)</div>
                <table className="rule-tbl">
                  <thead>
                    <tr>
                      <th className="num">q</th>
                      <th>Prefix</th>
                      <th className="num">Damage %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {dmgAffixes.map(a => (
                      <tr key={a.id + '-' + a.q}>
                        <td className="num">{a.q}</td>
                        <td>{a.n}</td>
                        <td className="num">
                          {a.v[0]}–{a.v[1]}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div>
                <div className="affix-lbl">Melee / ranged to-hit prefixes (Chance field)</div>
                <table className="rule-tbl">
                  <thead>
                    <tr>
                      <th className="num">q</th>
                      <th>Prefix</th>
                      <th className="num">To hit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {hitAffixes.map(a => (
                      <tr key={a.id + '-' + a.q}>
                        <td className="num">{a.q}</td>
                        <td>{a.n}</td>
                        <td className="num">
                          +{a.v[4]}–{a.v[5]}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          <p className="hint">
            The table is generated from <code>Affixes.cpp</code> (948 affixes, quality 1–186): the quality number is the lowest qlvl at which the
            affix enters the candidate list. Rings and amulets have their own to-hit series. The shop cards on an item’s detail page list the
            affixes that fit its base mask inside the shop’s quality window.
          </p>
        </section>

        {/* 5 ------------------------------------------------------------------------------------------------ */}
        <section className="rule-sec" id="shops">
          <h3>
            <span className="num">05</span> Shops ignore dungeon level
          </h3>
          <p>
            Town stock is generated from the player alone when you enter town. <code>ShopQlvl</code> — used for Griswold’s white basics, Adria and
            Pepin — is <code>clamp(clvl + 2, 6, 16)</code> in a single-player normal game; in multiplayer, Ironman, Survival, Speedrun and
            Nightmare it is <code>clamp(floor(clvl/2) + 2, 6, 16)</code>; in Coliseum it is <code>clvl·2 + 5</code> capped at 312.
          </p>
          <div className="rule-cards">
            <div className="rule-card">
              <h4>Griswold basic — white stock</h4>
              <p>
                10–24 white items with <code>itemLevel ≤ ShopQlvl</code> (no affixes, no rings / amulets / rarity-excluded or spell staves;
                Blacksmith Oil is always allowed). Each town visit regenerates the stock; price must stay ≤ 200 000 gold.
              </p>
            </div>
            <div className="rule-card">
              <h4>Griswold premium — 15 magic slots</h4>
              <p>
                Each slot’s qlvl is <code>clamp(GriswoldItemsLevelParam + offset, 1, 10 + floor(bonus·clvl/10))</code>; the parameter climbs with
                your level, so the 15 slots sit a few levels around your clvl (at clvl 24 the top slot is 24 and the slots run 22–24). Bases need{' '}
                <code>floor(q/4) ≤ itemLevel ≤ q</code>. Affix window <code>[floor(q/2), q + extras]</code> with{' '}
                <code>extras = Trader + Shrewd Buyer + Griswold upgrade</code> (up to 30 + 25 + 25). A retry loop (150 tries) rejects price &gt;
                800 000 and rolled requirements above 1.2 × your larger stat (current or class maximum).
              </p>
            </div>
            <div className="rule-card">
              <h4>Wirt — one item</h4>
              <p>
                <code>q = clamp(clvl, 1, 15 + floor(bonus₂·clvl/10))</code>. Any valid base with <code>itemLevel ≤ q</code> can show up; affix
                window <code>[floor(2q/3), q + extras_wirt]</code>, where <code>extras_wirt = Trader + Shrewd Buyer</code> (up to 55; no Griswold
                upgrade). Wirt rerolls when bought or when clvl passes q/2; peek 50 gold, buy price ×1.5; price must stay ≤ 900 000.
              </p>
            </div>
          </div>
          <p>
            The quality bonus is <b>6</b> by default for Griswold premium and <b>7</b> for Wirt; <b>+1</b> (7 / 8) in Ironman, Survival and
            Nightmare; and <b>10 / 10</b> with the Clean Hands game changer or in Coliseum. Every shop also applies the vendor stat gate
            (<code>min(Base + floor(clvl/2) + 15, 765) ≥ ReqMax</code>), the class mask, Exile rules and class-only shop filters — but no
            requirement cap, no cut-from-below and no itemLevel-vs-monster checks.
          </p>
          <div className="rule-tbl-wrap">
            <table className="rule-tbl">
              <thead>
                <tr>
                  <th className="num">clvl</th>
                  <th className="num">ShopQlvl basics</th>
                  <th className="num">ShopQlvl basics (MP)</th>
                  <th className="num">Griswold premium max qlvl</th>
                  <th className="num">Wirt qlvl</th>
                </tr>
              </thead>
              <tbody>
                {shopRows.map(r => (
                  <tr key={r.clvl}>
                    <td className="num">{r.clvl}</td>
                    <td className="num">{r.basic}</td>
                    <td className="num">{r.basicMp}</td>
                    <td className="num">
                      {r.grisTop}
                      {r.grisTop !== r.gris ? ` (cap ${r.gris})` : ''}
                    </td>
                    <td className="num">{r.wirt}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="hint">
            At clvl 100 the caps read: default 70 / 85; Ironman, Survival, Nightmare 80 / 95; Clean Hands or Coliseum 110 / 115 (Wirt’s q is{' '}
            <code>min(clvl, cap)</code>, so with Clean Hands it stays at 100 until your level passes the cap).
          </p>
        </section>

        {/* 6 ------------------------------------------------------------------------------------------------ */}
        <section className="rule-sec" id="equip">
          <h3>
            <span className="num">06</span> Looting vs equipping — two different checks
          </h3>
          <ul>
            <li>
              <b>Can it drop or be sold to me</b> (what the item pages evaluate): the base template’s <b>Max</b> requirements against your{' '}
              <b>Base</b> stats plus the clvl-based gate described in section 2, plus class mask, requirement cap, depth / itemLevel rules.
            </li>
            <li>
              <b>Can I actually wear it</b> (<code>CheckItemReq</code>): a generated item rolls{' '}
              <code>RequiredSTAT = RngFromRange(Min, Max)</code> on each stat, <code>RequiredLevel = RngFromRange(Min, Max)</code> (affixes can
              raise it). Equipping compares <code>CurSTAT + Advanced User ≥ item.RequiredSTAT</code>, <code>clvl ≥ RequiredLevel</code>, the class
              mask and spell-class rules. “Cur” stats include gear, perks and buffs; Advanced User is the perk that lowers equip requirements.
            </li>
          </ul>
          <p>
            So an item can be findable with a base stat gate that passes the <b>Max</b> value, yet the copy you find rolls a requirement above your
            current gear — or the opposite: a low Max requirement drop can roll loose and fit you easily. The detail page shows the Min–Max
            template and the gate; the roll is made when the item is created.
          </p>
        </section>

        {/* 7 ------------------------------------------------------------------------------------------------ */}
        <section className="rule-sec" id="why">
          <h3>
            <span className="num">07</span> Why can’t I get X? — troubleshooting
          </h3>
          <ul>
            <li>
              <b>“This base never drops.”</b> <code>ChanceToDrop = 0</code> — it is absent from every monster, chest and shop pool.
            </li>
            <li>
              <b>“Wrong class.”</b> The class mask does not include your subclass bit, or the base is forbidden to Exiles and you are an
              Executioner / Gladiator subclass.
            </li>
            <li>
              <b>“My base stat is short.”</b> The stat gate compares your <em>Base</em> stat (not gear) against the base’s Max requirement: need{' '}
              <code>ReqMax − (floor(clvl/2)+25)</code> on monsters / ordinary chests, <code>ReqMax − (floor(9·clvl/15)+10)</code> on bosses /
              quest chests, <code>ReqMax − (floor(clvl/2)+15)</code> in shops. The item page shows, for each gate, the Base stat the base’s ReqMax
              needs at clvl 20 / 40 / 60 / 80 / 100.
            </li>
            <li>
              <b>“The requirement cap is too low.”</b> On Horror, <code>20 + 5·dlvl</code> caps the highest ReqMax: to drop a ReqMax-101 base you
              need <code>dlvl ≥ 17</code>; ReqMax 160 never drops on Horror (max 140 at dlvl 24) and needs Purgatory or higher.
            </li>
            <li>
              <b>“The monster is too low level.”</b> On Horror, Purgatory and Inferno a monster (or generic boss) needs runtime MLVL ≥ the
              base’s itemLevel; on Doom–Destruction a regular monster needs both that and{' '}
              <code>floor(MLVL/8) + 8·Difficulty + 45 ≥ itemLevel</code>, while a generic boss needs only the formula. A dlvl 14 Horror pool only
              runs mlvl 35–49, so itemLevel 50+ bases cannot drop there.
            </li>
            <li>
              <b>“Cut from below.”</b> From Purgatory on, equippable bases under the limiter are skipped (section 2).
            </li>
            <li>
              <b>“The shop never shows it.”</b> Griswold premium needs <code>floor(q/4) ≤ itemLevel ≤ q</code> and Wirt needs{' '}
              <code>itemLevel ≤ q</code> — a very low itemLevel base can fall below Griswold’s band at high clvl, and a high one is above Wirt’s
              q until your clvl (or shop bonus) catches up.
            </li>
            <li>
              <b>“Elixirs / oils.”</b> Elixirs never drop on Horror; on other difficulties Spectral Elixir only passes 1/9 of the time. Oils
              require <code>OilQuality ≤ 24·Difficulty + dlvl</code> in the monster and ordinary-chest pools.
            </li>
            <li>
              <b>“It’s a ring / amulet / pistol / trait thing.”</b> Rings and amulets carry extra per-difficulty and class restrictions; some
              weapons are filtered by traits (Pistoleer, Ranger, Mamluk, Paladin, …). These are not modelled in the item tables — see the next
              section.
            </li>
          </ul>
        </section>

        {/* 8 ------------------------------------------------------------------------------------------------ */}
        <section className="rule-sec" id="example">
          <h3>
            <span className="num">08</span> Worked example — clvl 24, Horror, dlvl 14
          </h3>
          <p>
            Character: <b>Warrior</b>, clvl <b>24</b>, <b>Horror</b> (D 0), dlvl <b>14</b>, Base <b>STR 130 / MAG 5 / DEX 34 / VIT 20</b>. Every
            number below is computed live by the same code as the item pages.
          </p>
          <div className="rule-tbl-wrap">
            <table className="rule-tbl">
              <thead>
                <tr>
                  <th>Number</th>
                  <th>Calculation</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Monster / ordinary chest stat gate</td>
                  <td>
                    <code>floor(24/2) + 25 = 12 + 25</code>
                  </td>
                  <td className="num">
                    Base + {Math.floor(ex.clvl / 2) + 25} → STR {ex.monCap.str}, MAG {ex.monCap.mag}, DEX {ex.monCap.dex}, VIT {ex.monCap.vit}
                  </td>
                </tr>
                <tr>
                  <td>Boss / quest chest stat gate</td>
                  <td>
                    <code>floor(9·24/15) + 10 = 14 + 10</code>
                  </td>
                  <td className="num">
                    Base + {Math.floor((9 * ex.clvl) / 15) + 10} → STR {ex.bossCap.str}, MAG {ex.bossCap.mag}, DEX {ex.bossCap.dex}, VIT{' '}
                    {ex.bossCap.vit}
                  </td>
                </tr>
                <tr>
                  <td>Shop vendor gate</td>
                  <td>
                    <code>floor(24/2) + 15 = 12 + 15</code>
                  </td>
                  <td className="num">
                    Base + {Math.floor(ex.clvl / 2) + 15} → STR {ex.shopCap.str}, MAG {ex.shopCap.mag}, DEX {ex.shopCap.dex}, VIT {ex.shopCap.vit}
                  </td>
                </tr>
                <tr>
                  <td>Requirement cap</td>
                  <td>
                    <code>20 + 110·0 + 5·14</code>
                  </td>
                  <td className="num">{ex.maxReq}</td>
                </tr>
                <tr>
                  <td>Monster pool at dlvl 14</td>
                  <td>
                    <code>15·dmin/30+1 ≤ 14 ≤ 15·dmax/30+1</code>
                  </td>
                  <td>
                    {ex.pool.length} types, mlvl {ex.poolMlvlMin}–{ex.poolMlvlMax} (avg 42.9) → white/unique qlvl {ex.poolMlvlMin}–
                    {ex.poolMlvlMax}; magic qlvl {qlvlForMagicItem(ex.poolMlvlMin, 0)}–{qlvlForMagicItem(ex.poolMlvlMax, 0)} → affix window{' '}
                    {Math.floor(qlvlForMagicItem(ex.poolMlvlMin, 0) / 2)}–{qlvlForMagicItem(ex.poolMlvlMax, 0)}
                  </td>
                </tr>
                <tr>
                  <td>Chests at dlvl 14</td>
                  <td>
                    <code>IL = 14 → quality 2·IL</code>
                  </td>
                  <td>
                    quality {ex.chestQ}, affix window {ex.il}–{ex.chestQ}, bases itemLevel ≤ {ex.chestQ}
                  </td>
                </tr>
                <tr>
                  <td>Griswold basic</td>
                  <td>
                    <code>clamp(24 + 2, 6, 16)</code>
                  </td>
                  <td>qlvl {ex.shop.basic} whites, itemLevel ≤ {ex.shop.basic}</td>
                </tr>
                <tr>
                  <td>Griswold premium</td>
                  <td>
                    <code>cap = 10 + floor(6·24/10) = 24; slots {ex.shop.grisQMin}–{ex.shop.grisQMax}</code>
                  </td>
                  <td>
                    top qlvl {ex.shop.grisQMax} → bases itemLevel {Math.floor(ex.shop.grisQMax / 4)}–{ex.shop.grisQMax}, affixes{' '}
                    {Math.floor(ex.shop.grisQMax / 2)}–{ex.shop.grisQMax + ex.shop.grisExtras} (+extras {ex.shop.grisExtras})
                  </td>
                </tr>
                <tr>
                  <td>Wirt</td>
                  <td>
                    <code>clamp(24, 1, 15 + floor(7·24/10))</code>
                  </td>
                  <td>
                    qlvl {ex.shop.wirtQ} → bases itemLevel ≤ {ex.shop.wirtQ}, affixes {ex.shop.wirtAffixMin}–{ex.shop.wirtAffixMax}
                  </td>
                </tr>
                <tr>
                  <td>DEX gate</td>
                  <td>
                    <code>34 + 12 + 25 = 71</code>; with BaseDEX 35 → 72
                  </td>
                  <td>monster drops can reach bases with DEX Max ≤ 71 (72 at BaseDEX 35)</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p>
            <b>What that means for a ReqMax-101 base such as the Broad Sword:</b> <code>20 + 5·dlvl ≥ 101 → dlvl ≥ 16.2 → dlvl 17</code>. At
            dlvl 14 the cap is 90, so no monster, boss or chest can give it until dlvl 17 on Horror. The same arithmetic for the other classic
            examples: it takes dlvl 17 for Siege Hammer (105), dlvl 20 for Serrated Sword (116), dlvl 23 for Battle Sword (131), and Hauberk
            (160) needs dlvl 28, i.e. it cannot drop on Horror at all (max 140).
          </p>
          <div className="rule-tbl-wrap">
            <table className="rule-tbl">
              <thead>
                <tr>
                  <th>Base</th>
                  <th className="num">ReqMax</th>
                  <th className="num">Horror dlvl needed (ceil((ReqMax − 20)/5))</th>
                  <th>Verdict on Horror</th>
                </tr>
              </thead>
              <tbody>
                {capThresholds.map(r => (
                  <tr key={r.id}>
                    <td>
                      {r.label} <span className="dim">#{r.id}</span>
                    </td>
                    <td className="num">{r.req}</td>
                    <td className="num">{r.need}</td>
                    <td>{r.possible ? `drops from dlvl ${r.need} onward` : 'impossible on Horror (max cap 140 at dlvl 24)'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p>
            <b>Equipping:</b> at clvl 24 with BaseDEX 34, a rolled item that needs 34 DEX is wearable only when your <em>current</em> DEX plus
            Advanced User reaches 34 (gear and perks do count here); a rolled item whose requirement exceeded 34 would not fit yet even though
            the base itself could drop.
          </p>
          <p>
            <Link className="chip-link" to="/items">
              Open the item browser →
            </Link>
          </p>
        </section>

        {/* 9 ------------------------------------------------------------------------------------------------ */}
        <section className="rule-sec" id="not-modelled">
          <h3>
            <span className="num">09</span> What the database does not model yet
          </h3>
          <ul>
            <li>
              <b>Unique item effects</b> are not shown: the detail pages list every unique row of a base (<code>UniqueItems.cpp</code>: name,
              qualityLevel, set index, gold value, the mlvl / dlvl needed) but not the unique’s magic properties or graphics. The affix list is
              included and each item page lists eligible affixes per source window, but there is no affix browser page yet.
            </li>
            <li>
              <b>Boss list.</b> A generic boss is assumed: base monster runtime MLVL + <code>4 + floor(3·Difficulty/4)</code>. Hand-coded boss
              MonsterLevel overrides in <code>Monster.cpp:2458-2950</code> and specific boss base-item rules are not modelled. The named-boss
              drop-level overrides are listed, not applied.
            </li>
            <li>
              <b>Trait / game-changer filters.</b> Mamluk, Pistoleer, Ranger, Paladin, Black Witchery, Old Fashioned, Fechtmeister, TwoTowers,
              Axepertise, Scissor and Enclave Soldier pool filters are not modelled (traits are not part of the character state).
            </li>
            <li>
              <b>Class-only filters are modelled</b> where the source has no trait condition: Rogue axes, Trapper / Druid bows, Guardian
              one-handed swords and maces, Warrior bows, Elementalist battle gear, Iron Maiden thornless armour, and the Archer / Rogue / Mage /
              Warrior-Savage glove, boot, belt and helm itemLevel tables for monster, boss and quest-chest drops.
            </li>
            <li>
              <b>Rings and amulets</b> have extra per-difficulty and class restrictions (<code>Item.cpp:9395-9460</code>,{' '}
              <code>:9793-9870</code>) that are noted but not evaluated.
            </li>
            <li>
              <b>Class-specific relict / book bans</b> (e.g. Archer Infravision, Warlock Holy Bolt) and the 70% / 90% Scout / Shinobi bow RNG
              filters are not modelled. The SP Bone Spirit / Heal Other, Town Portal mode bans and the Dark Campaign spell ban list are modelled.
            </li>
            <li>
              <b>Roll outcomes:</b> the shop retry loops (price caps, 1.2 × stat requirement), item prices and the exact 40% / 75% gold rolls
              are described but not simulated — the pages answer “can this base appear?”, not “what will my next drop be?”.
            </li>
          </ul>
        </section>

        <p className="hint" style={{ marginTop: 18 }}>
          Source anchors: <code>Item.cpp</code> (GetRandomBaseForMonsterDrop, GetRandomBaseForHiQualityObjectAndBossDrop,
          GetRandomBaseForLowQualityObjectDrop, SetupAllItems, MonsterDropLevel, ItemLevelByDungeonLevel, shop generators),{' '}
          <code>thehell2.cpp</code> (IsOilQuality, IsBaseValidForSaleToPlayer, QlvlForMagicItem, DropItemWithQlvlFilteredByMagicLevel),{' '}
          <code>PlayerTrade.cpp</code> (ShopQlvl, ShopItemsGenerationByPlayerLevel), <code>Monster.cpp</code> (spawn pool, MonsterLevel boosts),{' '}
          <code>dataseg.cpp</code> (Griswold array, OilQuality). Evaluation code: <code>src/lib/drops.ts</code>; verification:{' '}
          <code>scripts/check-drops.mjs</code>.
        </p>
      </div>
    </main>
  );
}
