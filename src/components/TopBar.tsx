import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { VERSION } from '../lib/classes';
import { preloadRoute } from '../routes';
import AgentShare from './AgentShare';

const warm = (path: string) => () => preloadRoute(path);
const warmClasses = warm('/classes');
const warmPerks = warm('/');
const warmTraits = warm('/traits');
const warmSpells = warm('/spells');
const warmItems = warm('/items');
const warmShrines = warm('/shrines');
const warmGameChangers = warm('/game-changers');

const WIDTH_KEY = 'th4-width';

export default function TopBar() {
  const { pathname } = useLocation();
  const onSpells = pathname.startsWith('/spells');
  const onClasses = pathname.startsWith('/classes');
  const onTraits = pathname.startsWith('/traits');
  const onGcs = pathname.startsWith('/game-changers');
  const onItems = pathname.startsWith('/items') || pathname.startsWith('/item/');
  const onShrines = pathname.startsWith('/shrines');
  const onPerks = !onSpells && !onClasses && !onTraits && !onGcs && !onItems && !onShrines;

  // Layout width preference: full viewport width (default) or centred 1240px
  const [fullWidth, setFullWidth] = useState<boolean>(() => {
    try {
      return localStorage.getItem(WIDTH_KEY) !== 'fixed';
    } catch {
      return true;
    }
  });
  useEffect(() => {
    document.body.classList.toggle('full-width', fullWidth);
    try {
      localStorage.setItem(WIDTH_KEY, fullWidth ? 'full' : 'fixed');
    } catch {
      /* storage unavailable (private mode etc.) — layout still toggles for this session */
    }
  }, [fullWidth]);

  // Landscape phones: compact the sticky nav once the page has left the top.
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => root.classList.toggle('nav-compact', window.scrollY > 4);
    sync();
    window.addEventListener('scroll', sync, { passive: true });
    return () => {
      window.removeEventListener('scroll', sync);
      root.classList.remove('nav-compact');
    };
  }, []);

  return (
    <header className="topbar">
      <div className="wrap topbar-inner">
        <Link className="brand" to="/">
          <span className="brand-mark">TH4</span>
          <span className="brand-text">
            <strong>The Hell 4 Reference</strong>
            <small>v{VERSION} source</small>
          </span>
        </Link>
        <div className="top-right">
          <nav className="nav">
            <Link to="/classes" className={onClasses ? 'on' : ''} onMouseEnter={warmClasses} onFocus={warmClasses}>
              Classes
            </Link>
            <Link to="/" className={onPerks ? 'on' : ''} onMouseEnter={warmPerks} onFocus={warmPerks}>
              Perks &amp; Synergies
            </Link>
            <Link to="/traits" className={onTraits ? 'on' : ''} onMouseEnter={warmTraits} onFocus={warmTraits}>
              Traits
            </Link>
            <Link to="/spells" className={onSpells ? 'on' : ''} onMouseEnter={warmSpells} onFocus={warmSpells}>
              Spells
            </Link>
            <Link to="/items" className={onItems ? 'on' : ''} onMouseEnter={warmItems} onFocus={warmItems}>
              Items
            </Link>
            <Link to="/shrines" className={onShrines ? 'on' : ''} onMouseEnter={warmShrines} onFocus={warmShrines}>
              Shrines
            </Link>
            <Link to="/game-changers" className={onGcs ? 'on' : ''} onMouseEnter={warmGameChangers} onFocus={warmGameChangers}>
              Game Changers
            </Link>
          </nav>
          <div className="top-actions">
            <AgentShare />
            <button
              type="button"
              className={'width-toggle' + (fullWidth ? ' on' : '')}
              onClick={() => setFullWidth(v => !v)}
              aria-pressed={fullWidth}
              title={fullWidth ? 'Layout: full width — click for centred 1240px' : 'Layout: centred 1240px — click for full width'}
            >
              <span className="wt-box" aria-hidden="true" />
              <span className="wt-label">Full width</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
