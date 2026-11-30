import { useEffect, useRef, useState } from 'react';
import type { Case } from '../../shared/types';
import { useStore } from './store';

export function useCaseTab(initial: string, tabFor: (item: Case, current: string) => string) {
  const { selectedId, data, navigationKey } = useStore();
  const [tab, setTab] = useState(initial);
  const lastSelection = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (lastSelection.current === navigationKey) return;
    lastSelection.current = navigationKey;
    const selected = data?.cases.find((item) => item.id === selectedId);
    if (selected) setTab((current) => tabFor(selected, current));
  }, [selectedId, data?.cases, tabFor, navigationKey]);
  return [tab, setTab] as const;
}

export function useMobileDetailScroll() {
  const { selectedId, page } = useStore();
  useEffect(() => {
    if (!selectedId || !['tasks', 'updates', 'tracking'].includes(page) || window.innerWidth > 680) return;
    const frame = requestAnimationFrame(() =>
      document.querySelector('.detail-panel')?.scrollIntoView({
        block: 'start',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      }),
    );
    return () => cancelAnimationFrame(frame);
  }, [selectedId, page]);
}
