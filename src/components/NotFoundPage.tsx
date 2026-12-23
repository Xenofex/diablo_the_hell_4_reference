import { Link, useLocation } from 'react-router-dom';
import { useEffect } from 'react';

export default function NotFoundPage() {
  const location = useLocation();
  useEffect(() => {
    document.title = 'Not found — The Hell 4';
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
