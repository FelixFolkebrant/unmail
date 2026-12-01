import { useCallback, useEffect, useState } from 'react';
import type { Case, CaseStatus } from '../../shared/types';
import { useCaseTab } from '../lib/navigation';
import { useStore } from '../lib/store';

export const isSeen = (item: Case) => item.status === 'seen';

export function useCaseCompletion(
  isComplete: (item: Case) => boolean,
  done: CaseStatus,
  open: CaseStatus = 'open',
) {
  const { patch } = useStore();
  const [retained, setRetained] = useState<ReadonlyMap<string, symbol>>(() => new Map());
  const clearRetained = useCallback(() => setRetained(new Map()), []);

  function retainedCasesFor(items: Case[]) {
    const closed = new Map(items.filter(isComplete).map((item) => [item.id, item]));
    return [...retained.keys()].flatMap((id) => closed.get(id) ?? []);
  }

  function retainCases(items: Case[]) {
    const attempt = Symbol();
    setRetained((cases) => {
      const next = new Map(cases);
      for (const { id } of items) {
        next.delete(id);
        next.set(id, attempt);
      }
      return next;
    });
    return (failed: Case[]) => {
      if (!failed.length) return;
      setRetained((cases) => {
        const next = new Map(cases);
        for (const { id } of failed) {
          if (next.get(id) === attempt) next.delete(id);
        }
        return next;
      });
    };
  }

  function toggleCase(item: Case) {
    const complete = isComplete(item);
    const forgetFailed = complete ? undefined : retainCases([item]);
    void patch(item, { status: complete ? open : done }).catch(() => forgetFailed?.([item]));
  }

  return { retained, retainCases, retainedCasesFor, clearRetained, toggleCase };
}

export function useCaseHistory(isComplete: (item: Case) => boolean, done: CaseStatus, open?: CaseStatus) {
  const { retained, retainCases, retainedCasesFor, clearRetained, toggleCase } = useCaseCompletion(
    isComplete,
    done,
    open,
  );
  const [view, setView] = useCaseTab('active', (item) =>
    isComplete(item) && !retained.has(item.id) ? 'history' : 'active',
  );
  const showHistory = view === 'history';
  useEffect(() => {
    if (showHistory) clearRetained();
  }, [showHistory, clearRetained]);

  return {
    showHistory,
    toggleHistory: () => setView(showHistory ? 'active' : 'history'),
    retainCases,
    retainedCasesFor,
    toggleCase,
  };
}
