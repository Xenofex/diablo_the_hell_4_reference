import { useEffect, useMemo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CLASSES } from '../lib/classes';
import { pageTitle, setPageMeta } from '../lib/pageMeta';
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
const GOLD_CHANCE = [43, 29, 17, 16, 15, 14, 13, 12, 11];

function ilFormula(D: number): string {
  if (D === 0) return 'dlvl for dlvl 1–16 · floor(dlvl/2) + 8 for dlvl 17–24';
  if (D === 1) return 'floor(dlvl/4) + 19';
  if (D === 2) return 'floor(dlvl/4) + 25';
  return 'floor(5·dlvl/12) + 10·D + 2';
}

function More({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="rule-more">
      <summary>{title}</summary>
      {children}
    </details>
  );
}

export default function DropRulesPage() {
  useEffect(() => {
    setPageMeta(
      pageTitle('Drop Rules'),
      'How The Hell 4 decides what a monster, chest, or shop drops, including Magic Find and unique chance.',
    );
  }, []);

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
  const bossUnique = ITEM_CONSTS.chanceUniqueBoss * 10;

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
          A kill first decides whether anything falls. Then the game picks a base item your character is allowed to find. Only after that
          does it roll white, magic, or unique. Magic Find changes that last quality roll. The exact formulas and tables sit in the
          collapsed sections.
        </p>

        <nav className="rules-toc" aria-label="Sections">
          {[
            ['kill', '1 · What a kill drops'],
            ['bosses', '2 · Bosses'],
            ['base', '3 · Which base can drop'],
            ['quality', '4 · White, magic, unique'],
            ['chests', '5 · Chests and objects'],
            ['shops', '6 · Shops'],
            ['equip', '7 · Finding vs wearing'],
            ['why', '8 · Why can’t I get X?'],
            ['example', '9 · Worked example'],
            ['not-modelled', '10 · Not modelled yet'],
          ].map(([id, label]) => (
            <button key={id} type="button" onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
              {label}
            </button>
          ))}
        </nav>

        <section className="rule-sec" id="kill">
          <h3>
            <span className="num">01</span> What a kill drops
          </h3>
          <p>
            Ordinary monsters, champions, and unique minions usually leave <b>nothing</b>. When they do drop, the result is most often{' '}
            <b>gold</b>. An actual item is the uncommon case: about one kill in ten.
          </p>
          <div className="rule-cards">
            <div className="rule-card">
              <h4>Nothing</h4>
              <p>The usual result. Some small monster types never drop. Summons and a few story kills also skip loot.</p>
            </div>
            <div className="rule-card">
              <h4>Gold</h4>
              <p>If the drop roll succeeds, most of those drops become a gold pile. Higher difficulty makes gold less common.</p>
            </div>
            <div className="rule-card">
              <h4>An item</h4>
              <p>The rest pick one base from the pool this character and this monster can produce, then roll its quality.</p>
            </div>
          </div>
          <p>
            Magic Find does not change this first choice. It does not make monsters drop more often, and it does not turn gold into gear.
            A sigil can still fall from a non-boss kill even when the main roll is nothing. Gems can too, once grinding is enabled.
          </p>
          <More title="Exact drop rolls, gold chance, and kills that skip loot">
            <p>
              A normal monster first rolls a 40% drop chance (28% in Outbreak). About 75% of successful drops then go to the gold branch.
              On that branch, gold appears with the chance in the table below; a failed gold roll is nothing. Outbreak, Horror, and the
              other difficulties share the same 75% split. If the item branch finds no legal base, the drop becomes gold.
            </p>
            <div className="rule-tbl-wrap">
              <table className="rule-tbl">
                <thead>
                  <tr>
                    <th>Difficulty</th>
                    {DIFFICULTIES.map(d => (
                      <th key={d.d} className="num">
                        {d.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>Gold chance on the gold branch</td>
                    {GOLD_CHANCE.map((n, i) => (
                      <td key={i} className="num">
                        {n}%
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
            <p>These kills produce no loot at all:</p>
            <ul>
              <li>Player summons, and monsters summoned by other monsters.</li>
              <li>Monster types marked never-drop, such as familiars, scavengers, and many bats.</li>
              <li>Uber Diablo on Horror in single player, except Nightmare and Ironman, because the ending cinematic plays.</li>
              <li>Diablo in Classic mode.</li>
              <li>Dark Campaign friendly uniques: the Butcher, Red Vex, Dark Jade, Lazarus, and Hephasto.</li>
            </ul>
            <p>
              If the ground has no free tile nearby, or 255 items are already on the map, a chosen drop is lost. Gold Find scales the
              gold pile after it is created. Clean Hands and Night Kin turn wearable gear into gold when the item is generated.
            </p>
          </More>
        </section>

        <section className="rule-sec" id="bosses">
          <h3>
            <span className="num">02</span> Bosses
          </h3>
          <p>
            A boss, for loot, is any <b>unique monster</b>: the named gold-bar enemies. A minion pack is optional. The Butcher, Gharbad,
            and Lazarus still count as bosses when they stand alone.
          </p>
          <p>
            Bosses skip the empty roll. Each boss item is at least magic, and the unique chance starts much higher than on trash: about{' '}
            {bossUnique / 10}% per item, against about 0.1% after a normal monster’s item is already magic. Many named bosses drop more
            than one item. They also usually leave a gold pile and potions.
          </p>
          <p>
            The followers around a unique are minions. Champions are upgraded ordinary monsters with blue names. Both drop like trash.
          </p>
          <More title="Boss extras, item counts, and scripted uniques">
            <ul>
              <li>Most uniques drop one item. Several named bosses drop two to six. A few late bosses drop more. Ragehorn drops no random item.</li>
              <li>Treasure Hunter adds one extra boss item. Find Item can add one more.</li>
              <li>
                Nightmare and Ironman bosses also drop Identify relics and repair oil, with class exceptions. Some caster and rogue
                classes can receive a spell book in place of the item.
              </li>
              <li>
                Some bosses drop a scripted unique. Magic Find does not change those. Barbarian, Clean Hands, and Night Kin skip scripted
                unique drops.
              </li>
              <li>
                Boss gold is skipped for Night Kin, Classic, and Leper. Potions are skipped in Hard and Classic, and for Wild Sorcery,
                Rabid, Night Kin, and Terminator.
              </li>
            </ul>
          </More>
        </section>

        <section className="rule-sec" id="base">
          <h3>
            <span className="num">03</span> Which base can drop
          </h3>
          <p>
            Once an item drop is chosen, the game builds a list of base items and picks one at random. A base stays in the list only if
            this character can find it here:
          </p>
          <ul>
            <li>
              <b>Class.</b> Your subclass has to be allowed to use the base.
            </li>
            <li>
              <b>Base stats.</b> The Strength, Magic, Dexterity, and Vitality you allocated, plus elixirs and shrines, have to be close
              enough to the item’s requirements. Gear bonuses do not help you find loot.
            </li>
            <li>
              <b>Depth and difficulty.</b> Deeper floors and higher difficulty raise the ceiling on heavy requirements, and from Purgatory
              they also stop weak gear from cluttering the pool. The monster’s level also limits how high an item level can appear.
            </li>
          </ul>
          <p>
            Bosses and quest chests use a slightly looser stat allowance than ordinary monsters and ordinary chests. Shops ignore dungeon
            level and use a lighter vendor check. The item pages show, for each base, whether those gates currently pass.
          </p>
          <More title="Exact stat gates, requirement cap, and cut from below">
            <p>In non-Classic games the four base stats are checked against the base template’s Max requirement:</p>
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
                      <code>BaseSTAT + floor(clvl/2) + 25 ≥ ReqMax</code>
                    </td>
                    <td>normal monster drops, ordinary chests / objects</td>
                  </tr>
                  <tr>
                    <td>Boss / quest chest stat gate</td>
                    <td>
                      <code>BaseSTAT + floor(9·clvl/15) + 10 ≥ ReqMax</code>
                    </td>
                    <td>boss drops and quest-level chests</td>
                  </tr>
                  <tr>
                    <td>Vendor gate</td>
                    <td>
                      <code>min(BaseSTAT + floor(clvl/2) + 15, 765) ≥ ReqMax</code>
                    </td>
                    <td>Griswold, Wirt, Adria, Pepin</td>
                  </tr>
                  <tr>
                    <td>Requirement cap</td>
                    <td>
                      <code>20 + 110·Difficulty + 5·dlvl ≥ ReqMax</code>
                    </td>
                    <td>monster drops, bosses, both chest pools; shops skip this</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p>
              On Horror the cap is <code>20 + 5·dlvl</code>, so dlvl 14 caps at 90 and dlvl 24 caps at 140. Dark Campaign skips the cap.
              Outbreak skips the cap and the cut from below.
            </p>
            <div className="rule-tbl-wrap">
              <table className="rule-tbl">
                <thead>
                  <tr>
                    <th>Difficulty</th>
                    {CAP_COLS.map(l => (
                      <th key={l} className="num">
                        dlvl {l}
                      </th>
                    ))}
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
              From Purgatory, equippable bases below a minimum item level are skipped. Monster drops and ordinary chests use{' '}
              <code>6·Difficulty + floor(dlvl/4)</code> (Ironman / Nightmare: <code>8·Difficulty + floor(dlvl/3)</code>). Bosses and quest
              chests use <code>8·Difficulty + floor(dlvl/3)</code> (Ironman / Nightmare:{' '}
              <code>10·Difficulty + floor(5·dlvl/12)</code>). Rings, amulets, potions, books, and other non-equippable bases are not cut.
              Horror has no cut from below.
            </p>
          </More>
          <More title="Monster pools, runtime level, and chest item level">
            <p>
              Dungeon level picks which monster types can spawn. A monster can spawn when dlvl is inside{' '}
              <code>floor(15·dmin/30) + 1</code> to <code>floor(15·dmax/30) + 1</code>. Its MonsterBaseLevel is the drop quality level.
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
              On Purgatory and above, runtime MonsterLevel is base mlvl + <code>15·Difficulty</code>. A regular monster needs runtime
              MLVL ≥ itemLevel, and on Doom through Destruction it must also pass{' '}
              <code>floor(runtime MLVL/8) + 8·Difficulty + 45 ≥ itemLevel</code>. A generic boss needs runtime MLVL ≥ itemLevel on
              Horror, Purgatory, and Inferno, and only the formula on Doom–Destruction. Purgatory also refuses bases above itemLevel 63.
            </p>
            <p>
              Chests and objects use IL = ItemLevelByDungeonLevel(), then quality <code>2·IL</code>. The base pool is everything with
              itemLevel ≤ 2·IL.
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
          </More>
        </section>

        <section className="rule-sec" id="quality">
          <h3>
            <span className="num">04</span> White, magic, and unique
          </h3>
          <p>
            After the base is chosen, the drop is white unless a magic roll succeeds. A high monster level can make that happen even
            without Magic Find. A magic item can then become unique. Unique is rolled only after the item is already magic. Bosses, quest
            chests, Griswold premium, and Wirt skip the white roll and start at magic.
          </p>
          <div className="rule-box">
            <b>Magic Find</b> raises the chance that a white drop becomes magic, and then, if the item is already magic, raises the
            unique chance by one quarter of that Magic Find. 100% Magic Find doubles the base 5% magic roll. The same 100% Magic Find
            raises a boss unique chance from about {bossUnique / 10}% to about {(bossUnique * 1.25) / 10}%. The bonus stays linear:
            extra Magic Find keeps adding the same amount. There is no Diablo 2-style diminishing curve.
          </div>
          <p>
            Magic Find helps bosses most, because those items are already magic. On trash it mainly creates more blue items. The trash
            unique roll itself stays at the base value until Magic Find reaches 400%. Nightmare and Ironman already add 100% Magic Find,
            Survival adds 50%, and Speedrun adds 200%. Barbarians skip those game-mode bonuses.
          </p>
          <p>
            A unique also needs a unique of that base at a high enough quality. If none exists, the item stays magic. In ordinary play
            there are no rare items; rares appear only in Coliseum.
          </p>
          <More title="Quality level, magic re-roll, unique picker, sockets, and affixes">
            <p>
              Monster and boss quality starts from the monster’s base mlvl. Bosses add +4. Named bosses can override drop level: Butcher
              12+D, Skeleton King 20+D, Hephasto 57, Lich King 56, Mordessa 55, Wielder of Shadowfang 56. Ordinary chests use 2·IL.
            </p>
            <p>
              A roll is magic or better when a 5% chance, boosted fully by Magic Find, or a <code>RNG(100) ≤ qlvl</code> roll hits, or
              when the base is a spell staff, uncommon, or from a boss / quest chest. Unique chance is{' '}
              <code>
                {ITEM_CONSTS.chanceUniqueMob}/1000
              </code>{' '}
              for a normal monster and <code>{bossUnique}/1000</code> for a boss, then Magic Find ÷ {ITEM_CONSTS.magicFindUniqueDiv}.
              The unique picker keeps only the highest quality tier of that base’s uniqLine at or below the drop quality.
            </p>
            <p>
              Magic and rare items are rolled again at <code>floor(qlvl/3) + 20·Difficulty + 3</code>. That re-roll sets affix quality.
              It does not create a unique. A Horror mlvl 49 monster keeps qlvl 49 for whites and uniques, while its magic items use
              quality 19.
            </p>
            <p>
              White weapons and armour can come out socketed when grinding is enabled. Magic items roll a prefix {pct(sides.prefix)} of
              the time and a suffix {pct(sides.suffix)} of the time (both {pct(sides.both)}). If neither hits, a coin flip forces one
              affix. Bosses, quest chests, Griswold premium, and Wirt only accept non-cursed affixes.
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
          </More>
        </section>

        <section className="rule-sec" id="chests">
          <h3>
            <span className="num">05</span> Chests and objects
          </h3>
          <p>
            Ordinary chests, sarcophagi, and barrels usually give gold. When they give an item, they use the ordinary monster pool and
            the ordinary unique chance. Quality comes from dungeon level.
          </p>
          <p>
            Quest-level chests, and objects that drop items on death, use the boss pool. Those items are always at least magic. Magic
            Find applies to chest items the same way it applies to monster items.
          </p>
          <More title="Chest gold chance and quality">
            <p>
              Ordinary objects roll gold first: 75% gold, 25% item. The ordinary pool uses the monster stat gate. Quest chests use the
              boss stat gate and skip potions, scrolls, gold, and ears. Chest quality is 2·IL, with affixes between IL and 2·IL.
            </p>
          </More>
        </section>

        <section className="rule-sec" id="shops">
          <h3>
            <span className="num">06</span> Shops
          </h3>
          <p>
            Town stock depends on your character level. Dungeon level and difficulty are ignored. Griswold sells white basics and 15
            magic items. Wirt sells one magic item. Adria and Pepin use the same basic quality as Griswold’s white stock. The only stat
            check is the lighter vendor gate.
          </p>
          <More title="Shop quality formulas and the clvl table">
            <p>
              ShopQlvl for Griswold basics, Adria, and Pepin is <code>clamp(clvl + 2, 6, 16)</code> in single-player normal games. In
              multiplayer, Ironman, Survival, Speedrun, and Nightmare it is <code>clamp(floor(clvl/2) + 2, 6, 16)</code>. Coliseum uses{' '}
              <code>clvl·2 + 5</code>, capped at 312.
            </p>
            <div className="rule-cards">
              <div className="rule-card">
                <h4>Griswold basic</h4>
                <p>
                  10–24 white items with itemLevel ≤ ShopQlvl. No rings, amulets, or spell staves. Blacksmith Oil is always allowed.
                  Stock regenerates each town visit. Price stays at or below 200 000 gold.
                </p>
              </div>
              <div className="rule-card">
                <h4>Griswold premium</h4>
                <p>
                  Each slot’s qlvl sits around your clvl, capped at <code>10 + floor(bonus·clvl/10)</code>. Bases need{' '}
                  <code>floor(q/4) ≤ itemLevel ≤ q</code>. Affixes use <code>[floor(q/2), q + extras]</code>, with extras from Trader,
                  Shrewd Buyer, and Griswold upgrade.
                </p>
              </div>
              <div className="rule-card">
                <h4>Wirt</h4>
                <p>
                  <code>q = clamp(clvl, 1, 15 + floor(bonus·clvl/10))</code>. Any valid base with itemLevel ≤ q can appear. Affixes use{' '}
                  <code>[floor(2q/3), q + extras]</code>. Wirt rerolls when bought or when clvl passes q/2.
                </p>
              </div>
            </div>
            <p>
              The quality bonus is 6 for Griswold premium and 7 for Wirt; +1 in Ironman, Survival, and Nightmare; and 10 / 10 with Clean
              Hands or in Coliseum.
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
          </More>
        </section>

        <section className="rule-sec" id="equip">
          <h3>
            <span className="num">07</span> Finding vs wearing
          </h3>
          <p>
            Finding an item and wearing it are separate checks. Finding uses your <b>base</b> stats against the template’s maximum
            requirement. Wearing uses your <b>current</b> stats, including gear, against the requirement rolled on that copy of the item.
          </p>
          <p>
            A base can be findable and still roll a requirement your current gear cannot meet. The reverse also happens: a dropped copy
            can roll a low requirement and fit easily.
          </p>
          <More title="How the equip roll works">
            <p>
              A generated item rolls each requirement between the template Min and Max. Affixes can raise those numbers. Equipping
              compares current stats plus Advanced User against the rolled requirement, character level against the rolled level, and
              the class mask.
            </p>
          </More>
        </section>

        <section className="rule-sec" id="why">
          <h3>
            <span className="num">08</span> Why can’t I get X?
          </h3>
          <ul>
            <li>
              <b>This base never drops.</b> ChanceToDrop is 0, so it is absent from monster, chest, and shop pools.
            </li>
            <li>
              <b>Wrong class.</b> The class mask does not include your subclass, or the base is forbidden to Exiles.
            </li>
            <li>
              <b>Base stats are short.</b> Finding uses allocated stats, not gear. The item page shows the base stats needed at clvl 20
              through 100.
            </li>
            <li>
              <b>The dungeon is too shallow.</b> Heavy requirements wait on the requirement cap. On Horror, Broad Sword needs dlvl 17,
              and Hauberk cannot drop at all.
            </li>
            <li>
              <b>The monster is too low level.</b> A base cannot drop from a monster whose level is below the item’s level.
            </li>
            <li>
              <b>Cut from below.</b> From Purgatory, weak equippable bases leave the pool.
            </li>
            <li>
              <b>The shop never shows it.</b> Griswold premium only stocks a band of item levels around the slot quality. Wirt needs
              itemLevel at or below his quality.
            </li>
            <li>
              <b>Elixirs and oils.</b> Elixirs never drop on Horror. Oils have a depth limit.
            </li>
            <li>
              <b>Trait or class filter.</b> Pistoleer, Ranger, Mamluk, Paladin, and similar traits change which weapons appear.
            </li>
          </ul>
        </section>

        <section className="rule-sec" id="example">
          <h3>
            <span className="num">09</span> Worked example
          </h3>
          <p>
            Warrior, clvl 24, Horror, dlvl 14, base STR 130 / MAG 5 / DEX 34 / VIT 20. At this depth the Horror requirement cap is 90, so
            Broad Sword cannot drop yet. Monster drops can reach bases whose Dexterity Max is 71.
          </p>
          <More title="Live numbers for this example">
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
                      <code>floor(24/2) + 25</code>
                    </td>
                    <td className="num">
                      Base + {Math.floor(ex.clvl / 2) + 25} → STR {ex.monCap.str}, MAG {ex.monCap.mag}, DEX {ex.monCap.dex}, VIT{' '}
                      {ex.monCap.vit}
                    </td>
                  </tr>
                  <tr>
                    <td>Boss / quest chest stat gate</td>
                    <td>
                      <code>floor(9·24/15) + 10</code>
                    </td>
                    <td className="num">
                      Base + {Math.floor((9 * ex.clvl) / 15) + 10} → STR {ex.bossCap.str}, MAG {ex.bossCap.mag}, DEX {ex.bossCap.dex},
                      VIT {ex.bossCap.vit}
                    </td>
                  </tr>
                  <tr>
                    <td>Shop vendor gate</td>
                    <td>
                      <code>floor(24/2) + 15</code>
                    </td>
                    <td className="num">
                      Base + {Math.floor(ex.clvl / 2) + 15} → STR {ex.shopCap.str}, MAG {ex.shopCap.mag}, DEX {ex.shopCap.dex}, VIT{' '}
                      {ex.shopCap.vit}
                    </td>
                  </tr>
                  <tr>
                    <td>Requirement cap</td>
                    <td>
                      <code>20 + 5·14</code>
                    </td>
                    <td className="num">{ex.maxReq}</td>
                  </tr>
                  <tr>
                    <td>Monster pool at dlvl 14</td>
                    <td>spawn range at this depth</td>
                    <td>
                      {ex.pool.length} types, mlvl {ex.poolMlvlMin}–{ex.poolMlvlMax} → white/unique qlvl {ex.poolMlvlMin}–
                      {ex.poolMlvlMax}; magic qlvl {qlvlForMagicItem(ex.poolMlvlMin, 0)}–{qlvlForMagicItem(ex.poolMlvlMax, 0)}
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
                    <td>
                      qlvl {ex.shop.basic} whites, itemLevel ≤ {ex.shop.basic}
                    </td>
                  </tr>
                  <tr>
                    <td>Griswold premium</td>
                    <td>
                      slots {ex.shop.grisQMin}–{ex.shop.grisQMax}
                    </td>
                    <td>
                      top qlvl {ex.shop.grisQMax} → bases itemLevel {Math.floor(ex.shop.grisQMax / 4)}–{ex.shop.grisQMax}
                    </td>
                  </tr>
                  <tr>
                    <td>Wirt</td>
                    <td>
                      <code>clamp(24, 1, 15 + floor(7·24/10))</code>
                    </td>
                    <td>
                      qlvl {ex.shop.wirtQ} → bases itemLevel ≤ {ex.shop.wirtQ}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div className="rule-tbl-wrap">
              <table className="rule-tbl">
                <thead>
                  <tr>
                    <th>Base</th>
                    <th className="num">ReqMax</th>
                    <th className="num">Horror dlvl needed</th>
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
          </More>
          <p>
            <Link className="chip-link" to="/items">
              Open the item browser →
            </Link>
          </p>
        </section>

        <section className="rule-sec" id="not-modelled">
          <h3>
            <span className="num">10</span> What the database does not model yet
          </h3>
          <ul>
            <li>Unique magic properties and graphics. The item pages list unique names and quality levels.</li>
            <li>Hand-coded boss MonsterLevel overrides and specific boss base-item rules. A generic boss is assumed.</li>
            <li>Trait and game-changer pool filters such as Mamluk, Pistoleer, Ranger, and Enclave Soldier.</li>
            <li>Ring and amulet extra restrictions, class relict bans, and the Scout / Shinobi bow chance filters.</li>
            <li>Shop retry loops, prices, and the exact nothing / gold / item rolls. The item pages answer whether a base can appear.</li>
          </ul>
        </section>

        <p className="hint" style={{ marginTop: 18 }}>
          Source anchors: <code>Item.cpp</code> (GetRandomBaseForMonsterDrop, GetRandomBaseForHiQualityObjectAndBossDrop,
          GetRandomBaseForLowQualityObjectDrop, SetupAllItems, MonsterDropLevel, ItemLevelByDungeonLevel),{' '}
          <code>thehell2.cpp</code> (QlvlForMagicItem, DropItemWithQlvlFilteredByMagicLevel), <code>Monster.cpp</code> (boss flag,
          MonsterKillEffect), <code>PlayerTrade.cpp</code> (shop quality). Evaluation code: <code>src/lib/drops.ts</code>.
        </p>
      </div>
    </main>
  );
}
