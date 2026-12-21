import { useEffect, useState } from 'react';

/**
 * Layout width preference from the top bar ("Full width" toggle): `th4-width` in localStorage, applied to the
 * document as `body.full-width` (TopBar.tsx). Components that adapt to the available width can read it here.
 */
export function useFullWidth(): boolean {
  const [full, setFull] = useState<boolean>(() => {
    try {
      return localStorage.getItem('th4-width') !== 'fixed';
    } catch {
      return true;
    }
  });
  useEffect(() => {
    const read = () => setFull(document.body.classList.contains('full-width'));
    read();
    const mo = new MutationObserver(read);
    mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, []);
  return full;
}
