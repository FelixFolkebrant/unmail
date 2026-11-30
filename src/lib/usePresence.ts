import { useEffect, useState } from 'react';

export function usePresence(open: boolean, exitDuration: number) {
  const [present, setPresent] = useState(open);

  useEffect(() => {
    if (open) {
      setPresent(true);
      return;
    }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPresent(false);
      return;
    }
    const timer = window.setTimeout(() => setPresent(false), exitDuration);
    return () => window.clearTimeout(timer);
  }, [open, exitDuration]);

  return open || present;
}
