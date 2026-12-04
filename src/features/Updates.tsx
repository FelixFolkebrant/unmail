import { CheckCheck, ChevronRight, LoaderCircle } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';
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
import { fullTime, type Sort, senderName, sortCases } from '../lib/format';
import { useStore } from '../lib/store';
import { isSeen, useCaseHistory } from './useCaseCompletion';
import { useCaseReorderAnimation } from './useCaseReorderAnimation';

function UpdateSender({ item }: { item: Case }) {
  const name = senderName({ from: item.who, fromEmail: item.email });
  return (
    <span className="flex min-w-0 items-center gap-2 font-medium text-muted">
      <SenderAvatar name={name} email={item.email} className="size-[22px]" />
      <span className="truncate" title={name}>
        {name}
      </span>
    </span>
  );
}

function UpdateSection({ title, children }: { title: 'Overview' | 'Original email'; children: ReactNode }) {
  const id = useId();
  const preference = title === 'Overview' ? 'unmail-update-overview-folded' : 'unmail-update-original-folded';
  const [folded, setFolded] = useState(() => localStorage.getItem(preference) === 'true');

  return (
    <section className="border-t border-line">
      <h3 className="m-0">
        <button
          type="button"
          className="flex w-full items-center gap-2 rounded-control py-3 text-left text-control font-semibold"
          aria-expanded={!folded}
          aria-controls={id}
          onClick={() => {
            setFolded(!folded);
            localStorage.setItem(preference, String(!folded));
          }}
        >
          <ChevronRight
            size={15}
            className={folded ? 'text-muted' : 'rotate-90 text-muted'}
            aria-hidden="true"
          />
          {title}
        </button>
      </h3>
      <div id={id} hidden={folded}>
        {!folded && children}
      </div>
    </section>
  );
}

function UpdateDetail({ item }: { item: Case }) {
  const { data } = useStore();
  const [overlayMessage, setOverlayMessage] = useState<Mail | null>(null);
  const sender = senderName({ from: item.who, fromEmail: item.email });
  const threadIds = new Set(data?.associations.filter((a) => a.caseId === item.id).map((a) => a.threadId));
  const messages = data?.messages.filter((m) => threadIds.has(m.threadId)) || [];
  return (
    <aside className="panel detail-panel update-detail">
      <div className="flex items-center justify-between gap-row text-control">
        <UpdateSender item={item} />
        <div className="shrink-0">
          <CaseMenu item={item} />
        </div>
      </div>
      <h2>{item.title}</h2>
      <ProjectTags caseId={item.id} />
      <div className="mt-4">
        <UpdateSection title="Overview">
          <p className="m-0 pb-4 text-control leading-relaxed wrap-anywhere whitespace-pre-wrap text-muted">
            {item.summary || item.details || 'No overview available.'}
          </p>
        </UpdateSection>
        <UpdateSection title="Original email">
          <div className="update-events divide-y divide-line">
            {messages.map((message) => (
              <article className="py-3 wrap-anywhere first:pt-0" key={message.id}>
                <header className="mb-2">
                  <div className="flex flex-wrap items-baseline gap-x-3 text-caption text-muted">
                    <span className={senderName(message) === sender ? 'sr-only' : undefined}>
                      From {senderName(message)}
                    </span>
                    <time className="ml-auto shrink-0" dateTime={message.receivedAt}>
                      {fullTime(message.receivedAt)}
                    </time>
                  </div>
                  {message.subject && message.subject !== item.title && (
                    <h4 className="mt-1 mb-0 text-control font-medium normal-case">{message.subject}</h4>
                  )}
                </header>
                <MailBody message={message} onOpenOverlay={() => setOverlayMessage(message)} />
              </article>
            ))}
            {!messages.length && (
              <p className="m-0 pb-3 text-control text-muted">No original email available.</p>
            )}
          </div>
        </UpdateSection>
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
                  return (
                    <div
                      className={`update-row mb-2 flex items-start rounded-control border border-line ${selected?.id === item.id ? 'selected bg-selected' : 'hover:bg-subtle'}`}
                      data-case-checked={checked}
                      key={item.id}
                    >
                      <button
                        type="button"
                        className="flex min-w-0 flex-1 flex-col gap-1.5 rounded-control px-3 py-2.5 text-left text-control"
                        onClick={() => navigate('updates', item.id)}
                        aria-pressed={selected?.id === item.id}
                      >
                        <UpdateSender item={item} />
                        <strong
                          className={`line-clamp-2 text-base leading-snug font-medium wrap-anywhere ${checked ? 'text-muted' : ''}`}
                          title={item.title}
                        >
                          {item.title}
                        </strong>
                      </button>
                      <CheckBox
                        expanded
                        checked={checked}
                        className="mt-3 mr-3"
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
