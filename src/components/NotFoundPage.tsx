import { Link, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { setPageMeta } from '../lib/pageMeta';

export default function NotFoundPage() {
  const location = useLocation();
  useEffect(() => {
    setPageMeta('Not found — The Hell 4', 'No page at this address in The Hell 4 perk and item database.');
  }, []);
  return (
    <main className="wrap">
      <div className="detail">
        <div className="empty" style={{ marginTop: 24 }}>
          <b>Page not found</b>
          Unknown route “{location.pathname}”. <Link to="/">Go to Perks &amp; Synergies</Link>.
        </div>
      </div>
    </main>
  );
}
