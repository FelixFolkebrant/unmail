import { Check, CheckCheck, LoaderCircle } from 'lucide-react';
import { useState } from 'react';
import type { Case, Mail } from '../../shared/types';
import { CaseMenu, FullMailDialog } from '../components/CaseActions';
import { MailBody } from '../components/MailBody';
import { ProjectTags } from '../components/ProjectTags';
import { SenderAvatar } from '../components/SenderAvatar';
import {
  CaseListToolbar,
  CheckBox,
  Empty,
  emptyFilters,
  filterItems,
  IconButton,
  ViewHeader,
} from '../components/ui';
import { api } from '../lib/api';
import { relative, type Sort, sortCases, time } from '../lib/format';
import { useStore } from '../lib/store';
import { isSeen, useCaseHistory } from './useCaseCompletion';
import { useCaseReorderAnimation } from './useCaseReorderAnimation';

function UpdateDetail({ item }: { item: Case }) {
  const { data } = useStore();
  const [overlayMessage, setOverlayMessage] = useState<Mail | null>(null);
  const threadIds = new Set(data?.associations.filter((a) => a.caseId === item.id).map((a) => a.threadId));
  const messages = data?.messages.filter((m) => threadIds.has(m.threadId)) || [];
  return (
    <aside className="panel detail-panel update-detail">
      <div className="detail-eyebrow flex items-center justify-between gap-row">
        <span>
          {item.source}
          {item.context && ` / ${item.context}`}
        </span>
        <CaseMenu item={item} />
      </div>
      <h2>{item.title}</h2>
      <ProjectTags caseId={item.id} />
      <div className="update-events">
        {messages.map((message) => (
          <article key={message.id}>
            <header>
              <Check size={14} className="event-check" aria-hidden="true" />
              <span className={message.from === item.who ? 'sr-only' : 'event-sender'}>
                From {message.from}
              </span>
              <time dateTime={message.receivedAt}>{time(message.receivedAt)}</time>
            </header>
            <MailBody
              message={message}
              onOpenOverlay={() => setOverlayMessage(message)}
              plain={(body) => {
                const [first, ...rest] = body.split('\n');
                return (
                  <>
                    <h3>{first || message.subject}</h3>
                    {rest.length > 0 && <p>{rest.join('\n')}</p>}
                  </>
                );
              }}
            />
          </article>
        ))}
      </div>
      {overlayMessage && (
        <FullMailDialog message={overlayMessage} onClose={() => setOverlayMessage(null)} wide />
      )}
    </aside>
  );
}
export function Updates() {
  const { data, navigate, selectedId, refresh, notify } = useStore();
  const { showHistory, toggleHistory, retainCases, retainedCasesFor, toggleCase } = useCaseHistory(
    isSeen,
    'seen',
    'unseen',
  );
  const listRef = useCaseReorderAnimation();
  const [sort, setSort] = useState<Sort>('priority');
  const [filters, setFilters] = useState(emptyFilters);
  const [busy, setBusy] = useState(false);
  const all = data?.cases.filter((c) => c.category === 'updates' && c.status !== 'uncertain') || [];
  const seen = all.filter(isSeen);
  const filtered = filterItems(showHistory ? seen : all, filters);
  const activeItems = sortCases(showHistory ? filtered : filtered.filter((item) => !isSeen(item)), sort);
  const items = showHistory ? activeItems : [...activeItems, ...retainedCasesFor(filtered)];
  const selected = items.find((i) => i.id === selectedId) || items[0];
  const markAll = async () => {
    setBusy(true);
    const forgetFailed = retainCases(activeItems);
    try {
      const results = await Promise.allSettled(
        activeItems.map((item) => api(`/cases/${item.id}`, { status: 'seen' }, 'PATCH')),
      );
      forgetFailed(activeItems.filter((_, index) => results[index].status === 'rejected'));
      await refresh();
      const failure = results.find((result) => result.status === 'rejected');
      if (failure)
        notify(
          failure.reason instanceof Error ? failure.reason.message : 'Could not mark updates seen.',
          true,
        );
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="workspace">
      <ViewHeader title="Updates" />
      <div className="panel workspace-surface split-surface">
        <div className="split-layout">
          <div className="list-panel updates-list">
            <CaseListToolbar
              count={items.length}
              unit="update"
              historyLabel="Update history"
              showHistory={showHistory}
              onToggleHistory={toggleHistory}
              sort={sort}
              onSort={setSort}
              filters={filters}
              onFilter={setFilters}
              items={showHistory ? seen : all}
            >
              {!showHistory && (activeItems.length > 0 || busy) && (
                <IconButton label="Mark all seen" disabled={busy} onClick={() => void markAll()}>
                  {busy ? (
                    <LoaderCircle size={17} className="motion-safe:animate-spin" aria-hidden="true" />
                  ) : (
                    <CheckCheck size={17} aria-hidden="true" />
                  )}
                </IconButton>
              )}
            </CaseListToolbar>
            <div className="relative flow-root" ref={listRef}>
              {items.length ? (
                items.map((item) => {
                  const checked = isSeen(item);
                  const threads =
                    data?.associations.filter((a) => a.caseId === item.id).map((a) => a.threadId) || [];
                  const count = data?.messages.filter((m) => threads.includes(m.threadId)).length || 0;
                  return (
                    <div
                      className={`update-row ${selected?.id === item.id ? 'selected' : ''}`}
                      data-case-checked={checked}
                      key={item.id}
                    >
                      <button
                        type="button"
                        className="digest-select"
                        onClick={() => navigate('updates', item.id)}
                        aria-pressed={selected?.id === item.id}
                      >
                        <SenderAvatar name={item.who} email={item.email} />
                        <span className="digest-copy">
                          <span>
                            {item.who}
                            {item.context && ` · ${item.context}`}
                          </span>
                          <strong className={checked ? 'text-muted' : undefined}>{item.title}</strong>
                          <span>{item.summary}</span>
                          <ProjectTags caseId={item.id} />
                        </span>
                        <small>
                          Latest {relative(item.updatedAt)} · {count} {count === 1 ? 'email' : 'emails'}
                        </small>
                      </button>
                      <CheckBox
                        expanded
                        checked={checked}
                        className="mx-[13px]"
                        label={`Mark ${item.title} ${checked ? 'unseen' : 'seen'}`}
                        onChange={() => toggleCase(item)}
                      />
                    </div>
                  );
                })
              ) : (
                <Empty
                  title={
                    filters.query || filters.source
                      ? 'No matching updates'
                      : showHistory
                        ? 'No seen updates'
                        : 'No unseen updates'
                  }
                />
              )}
            </div>
          </div>
          {selected ? (
            <UpdateDetail key={selected.id} item={selected} />
          ) : (
            <div className="panel detail-panel">
              <Empty title="Select an update" />
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
