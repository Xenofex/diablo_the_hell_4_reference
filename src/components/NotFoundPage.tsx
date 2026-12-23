import { Link, useLocation } from 'react-router-dom';
import { useEffect } from 'react';
import { pageTitle, setPageMeta } from '../lib/pageMeta';

export default function NotFoundPage() {
  const location = useLocation();
  useEffect(() => {
    setPageMeta(pageTitle('Not found'), 'No page at this address in The Hell 4 Reference.');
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
