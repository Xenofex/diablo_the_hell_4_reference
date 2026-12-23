import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { VERSION } from '../lib/data';

const WIDTH_KEY = 'th4-width';

export default function TopBar() {
  const { pathname } = useLocation();
  const onSpells = pathname.startsWith('/spells');
  const onClasses = pathname.startsWith('/classes');
  const onTraits = pathname.startsWith('/traits');
  const onGcs = pathname.startsWith('/game-changers');
  const onItems = pathname.startsWith('/items') || pathname.startsWith('/item/');
  const onRules = pathname.startsWith('/drop-rules');
  const onBrowse = !onSpells && !onClasses && !onTraits && !onGcs && !onItems && !onRules;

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

  return (
    <header className="topbar">
      <div className="wrap topbar-inner">
        <Link className="brand" to="/">
          <span className="brand-mark">TH4</span>
          <span className="brand-text">
            <strong>The Hell 4</strong>
            <small>Perk, Synergy, Spell &amp; Class Database · v{VERSION} source</small>
          </span>
        </Link>
        <div className="top-right">
          <nav className="nav">
            <Link to="/" className={onBrowse ? 'on' : ''}>
              Browse
            </Link>
            <Link to="/spells" className={onSpells ? 'on' : ''}>
              Spells
            </Link>
            <Link to="/items" className={onItems ? 'on' : ''}>
              Items
            </Link>
            <Link to="/drop-rules" className={onRules ? 'on' : ''}>
              Drop Rules
            </Link>
            <Link to="/classes" className={onClasses ? 'on' : ''}>
              Classes
            </Link>
            <Link to="/traits" className={onTraits ? 'on' : ''}>
              Traits
            </Link>
            <Link to="/game-changers" className={onGcs ? 'on' : ''}>
              Game Changers
            </Link>
          </nav>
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
    </header>
  );
}
