import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Local draft for a search box. The input shows every keystroke immediately, while `commit`
 * (the URL / filter update) runs only after the user pauses typing for `delay` ms.
 * External value changes (Back/Forward, links, resets) are adopted by the draft; `clear`
 * empties the box and commits immediately (Escape).
 */
export function useDebouncedInput(external: string, commit: (value: string) => void, delay = 250) {
  const [value, setValue] = useState(external);
  const commitRef = useRef(commit);
  commitRef.current = commit;
  const timerRef = useRef<number | null>(null);
  const lastExternal = useRef(external);
  const justCommitted = useRef<string | null>(null);

  const cancel = useCallback(() => {
    if (timerRef.current != null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (external !== lastExternal.current) {
      lastExternal.current = external;
      if (justCommitted.current === external) {
        // Our own commit just landed — keep any newer keystrokes in the draft.
        justCommitted.current = null;
      } else {
        cancel();
        setValue(external);
      }
    }
  }, [external, cancel]);

  useEffect(() => {
    if (value === external) return;
    const id = window.setTimeout(() => {
      timerRef.current = null;
      justCommitted.current = value;
      commitRef.current(value);
    }, delay);
    timerRef.current = id;
    return () => {
      window.clearTimeout(id);
      if (timerRef.current === id) timerRef.current = null;
    };
  }, [value, external, delay]);

  useEffect(() => cancel, [cancel]);

  const onChange = useCallback((next: string) => setValue(next), []);
  const clear = useCallback(() => {
    cancel();
    lastExternal.current = '';
    justCommitted.current = null;
    setValue('');
    commitRef.current('');
  }, [cancel]);

  return { value, onChange, clear };
}
