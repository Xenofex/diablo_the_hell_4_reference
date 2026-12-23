import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App';
import { preloadRoute } from './routes';
import './styles.css';

// Start the current section's chunk before React renders so its download overlaps first paint.
preloadRoute(window.location.hash);

// HashRouter keeps the app fully static: the built dist/index.html can be
// opened directly from disk (file://) and deep links look like #/perk/PERK_STRONG_ARM.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>,
);
