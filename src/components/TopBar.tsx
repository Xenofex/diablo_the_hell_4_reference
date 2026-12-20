import { Link, useLocation } from 'react-router-dom';
import { VERSION } from '../lib/data';

export default function TopBar() {
  const { pathname } = useLocation();
  const onTraits = pathname.startsWith('/traits');
  return (
    <header className="topbar">
      <div className="wrap topbar-inner">
        <Link className="brand" to="/">
          <span className="brand-mark">TH4</span>
          <span className="brand-text">
            <strong>The Hell 4</strong>
            <small>Perk &amp; Synergy Database · v{VERSION} source</small>
          </span>
        </Link>
        <nav className="nav">
          <Link to="/" className={onTraits ? '' : 'on'}>
            Browse
          </Link>
          <Link to="/traits" className={onTraits ? 'on' : ''}>
            Traits
          </Link>
        </nav>
      </div>
    </header>
  );
}
