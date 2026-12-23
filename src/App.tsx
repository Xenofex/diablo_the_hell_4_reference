import { Suspense, useEffect, useLayoutEffect, type ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';
import { VERSION } from './lib/classes';
import { useScrollRestoration } from './lib/useScrollRestoration';
import { trackPageView } from './lib/analytics';
import {
  ClassesPage,
  DetailPage,
  DropRulesPage,
  GameChangersPage,
  ItemDetailPage,
  ItemsPage,
  PerksSynergiesPage,
  ShrinesPage,
  SpellsPage,
  TraitsPage,
  preloadRoute,
} from './routes';
import TopBar from './components/TopBar';
import NotFoundPage from './components/NotFoundPage';

/**
 * One page view per route. Rendered inside <Suspense> on purpose: a page that is
 * still loading suspends this too, so the view is sent in the commit where the
 * page appears, after the page has set its title.
 */
function RouteTracker() {
  const { pathname } = useLocation();
  useEffect(() => trackPageView(pathname), [pathname]);
  return null;
}

/**
 * Marks the document once the suspended route has committed. The footer stays
 * `display: none` until then: the loading frame is only a few lines tall, so
 * the footer would otherwise sit on screen.
 */
function RouteReady({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    document.documentElement.classList.add('route-ready');
    return () => document.documentElement.classList.remove('route-ready');
  }, []);
  return children;
}

export default function App() {
  const location = useLocation();
  const navType = useNavigationType();
  useScrollRestoration(location.key, navType);

  // The wide table can make the page scroll horizontally. Expose the horizontal
  // scroll offset as --sx so the top bar / controls / footer (which are only as
  // wide as the viewport) can translate along and stay pinned to the viewport.
  useEffect(() => {
    let raf = 0;
    // `--sx` defaults to 0. Reading scrollX in this effect forces a layout,
    // because the effect runs while the commit's layout is still dirty.
    // Read it on the next frame, after the browser has laid the page out.
    let applied = '0px';
    const update = () => {
      raf = 0;
      const next = window.scrollX + 'px';
      if (next === applied) return;
      applied = next;
      document.documentElement.style.setProperty('--sx', next);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    // After paint, so a restored horizontal scroll is picked up without reading
    // geometry in the commit.
    raf = requestAnimationFrame(update);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <>
      <TopBar />
      {/* Lazy pages: the web build fetches each section's catalogue on demand. The offline build inlines them. */}
      <Suspense fallback={<main className="wrap route-loading" role="status">Loading…</main>}>
        <RouteReady>
          <Routes>
            <Route path="/" element={<PerksSynergiesPage />} />
            <Route path="/perk/:id" element={<DetailPage kind="perk" />} />
            <Route path="/synergy/:id" element={<DetailPage kind="synergy" />} />
            <Route path="/traits" element={<TraitsPage />} />
            <Route path="/game-changers" element={<GameChangersPage />} />
            <Route path="/spells" element={<SpellsPage />} />
            <Route path="/classes" element={<ClassesPage />} />
            <Route path="/items" element={<ItemsPage />} />
            <Route path="/item/:id" element={<ItemDetailPage />} />
            <Route path="/items/drop-rules" element={<DropRulesPage />} />
            <Route path="/drop-rules" element={<Navigate to="/items/drop-rules" replace />} />
            <Route path="/shrines" element={<ShrinesPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Routes>
          <RouteTracker />
        </RouteReady>
      </Suspense>
      <footer className="wrap foot">
        <b>Source:</b> compiled from The Hell 4 v{VERSION} source (<code>PerksData.cpp</code>, <code>SynergyData.cpp</code>,{' '}
        <code>Perks.cpp</code>, <code>Traits.cpp</code>, <code>GameChangers.cpp</code>, <code>Spells.cpp</code>,{' '}
        <code>Missile.cpp</code>, <code>SpellPanel.cpp</code>, <code>th2_proposals.cpp</code>, <code>Item.cpp</code>,{' '}
        <code>Player.cpp</code>, <code>BaseItems.cpp</code>, <code>thehell4.rc</code>, <code>Object.cpp</code>,{' '}
        <code>dataseg.cpp</code>) as published in{' '}
        <a href="https://github.com/roboserg/the-hell-4-src" target="_blank" rel="noopener noreferrer">
          roboserg/the-hell-4-src
        </a>{' '}
        (an unofficial repository, not affiliated with the TH team), branch <code>upstream</code>.
        <br />
        <b>Rules:</b> perk points = clvl − 1 · synergy points = clvl / 5 · 1 point per rank · no respec · per-rank values are
        absolute, not cumulative · stat requirements use base stats (no item bonuses).
        <br />
        <b>Spells:</b> formulas from <code>GetDamageOfPlayerSpell()</code> — <code>MAG</code> = current Magic, <code>clvl</code> =
        character level, <code>slvl</code> = spell level, integer arithmetic · book requirement = <code>RequiredMagic</code> + 20
        per learned level.
        <br />
        <b>Classes:</b> stats &amp; gear from <code>FullPlayerClasses[]</code>, base damage from <code>CalcCharParams()</code>, base
        life/mana from <code>LimitPlayerParams()</code>, descriptions from <code>thehell4.rc</code>.
        <br />
        <b>Shrines:</b> names from <code>ShrineNamesPtr[]</code>, effects from <code>ApplyShrineEffect()</code>, messages from{' '}
        <code>OnScreenMessages[]</code>. Blessings last until the next level load.
        <br />
        <b>Items:</b> base items, affixes, uniques &amp; monsters from <code>BaseItems.cpp</code>, <code>Affixes.cpp</code>,{' '}
        <code>UniqueItems.cpp</code>, <code>BaseMonster.cpp</code>, <code>Item.cpp</code>, <code>thehell2.cpp</code>,{' '}
        <code>PlayerTrade.cpp</code>, <code>Crafting.cpp</code> and <code>Monster.cpp</code> via <code>scripts/build-items.mjs</code>; drop/shop
        rules evaluated in <code>src/lib/drops.ts</code> — read the{' '}
        <a
          href="#/items/drop-rules"
          onMouseEnter={() => preloadRoute('#/items/drop-rules')}
          onFocus={() => preloadRoute('#/items/drop-rules')}
        >
          Drop Rules
        </a>{' '}
        for how they work.
        <br />
        Live game is v0.87x; numbers may have shifted since v{VERSION}. “Your clvl” highlighting only checks character level (and
        class if a single class is selected) — verify prerequisites, stats and trait rules in the detail view. Press <kbd>Esc</kbd>{' '}
        to go back, <kbd>/</kbd> to search.
      </footer>
    </>
  );
}
