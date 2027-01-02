import { type SyntheticEvent, useLayoutEffect, useState } from 'react';

/** Kept with the page in the browser's history, so going back to it finds it as it was. */
type Kept = { scroll?: number; open?: Record<string, boolean> };

const kept = () => (window.history.state ?? {}) as Kept;
const keep = (more: Kept) => window.history.replaceState({ ...kept(), ...more }, '');

/** Goes back to where the reader was. Returns what to call when a link may be tapped. */
export function useKeptPlace() {
  useLayoutEffect(() => {
    const { scroll } = kept();
    if (scroll === undefined) return;
    window.scrollTo(0, scroll);
    keep({ scroll: undefined });
  }, []);
  return () => keep({ scroll: window.scrollY });
}

/**
 * For a section that opens and closes. Only the first value counts, so nothing closes by itself
 * while somebody is reading.
 */
export function useKeptOpen(name: string, startsOpen: boolean) {
  const [open] = useState(() => kept().open?.[name] ?? startsOpen);
  return {
    open,
    onToggle: (event: SyntheticEvent<HTMLDetailsElement>) =>
      keep({ open: { ...kept().open, [name]: event.currentTarget.open } }),
  };
}
