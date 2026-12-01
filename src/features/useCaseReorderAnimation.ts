import { useLayoutEffect, useRef } from 'react';

export function useCaseReorderAnimation() {
  const listRef = useRef<HTMLDivElement>(null);
  const previous = useRef(new Map<HTMLElement, { left: number; top: number; checked: boolean }>());

  useLayoutEffect(() => {
    const lastPositions = previous.current;
    const entries = Array.from(listRef.current?.children ?? []) as HTMLElement[];
    const positions = new Map(
      entries.map((entry) => [
        entry,
        { left: entry.offsetLeft, top: entry.offsetTop, checked: entry.dataset.caseChecked === 'true' },
      ]),
    );
    previous.current = positions;

    const changed = entries.find((entry) => {
      const before = lastPositions.get(entry);
      return before && before.checked !== positions.get(entry)?.checked;
    });
    if (!changed || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    // Measure the layout positions of the same keyed rows, including ones already in motion.
    for (const [entry, position] of positions) {
      const before = lastPositions.get(entry);
      if (!before || (before.top === position.top && before.left === position.left)) continue;
      const animation = entry.getAnimations().find((animation) => animation.id === 'case-reorder');
      const [x, y] = animation ? getComputedStyle(entry).translate.split(' ').map(Number.parseFloat) : [];
      animation?.cancel();
      const translate = `${before.left - position.left + (x || 0)}px ${before.top - position.top + (y || 0)}px`;
      entry.animate([{ translate }, { translate: '0 0' }], {
        id: 'case-reorder',
        duration: 200,
        easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
      });
    }

    changed.querySelector('.checkbox svg')?.animate([{ scale: 0.6 }, { scale: 1 }], {
      duration: 140,
      easing: 'ease-out',
    });
  });

  return listRef;
}
