import { Check, Undo2 } from 'lucide-react';
import { useState } from 'react';
import type { Case, Mail } from '../../shared/types';
import { CaseMenu, FullMailDialog } from '../components/CaseActions';
import { MailBody } from '../components/MailBody';
import { SenderAvatar } from '../components/SenderAvatar';
import {
  Button,
  Empty,
  emptyFilters,
  filterItems,
  IconButton,
  Tabs,
  ViewHeader,
  ViewTools,
} from '../components/ui';
import { api } from '../lib/api';
import { relative, type Sort, sortCases, time } from '../lib/format';
import { useCaseTab } from '../lib/navigation';
import { ignoreError, useStore } from '../lib/store';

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
  const { data, navigate, selectedId, refresh, notify, patch } = useStore();
  const [tab, setTab] = useCaseTab('unseen', (item) => (item.status === 'seen' ? 'seen' : 'unseen'));
  const [sort, setSort] = useState<Sort>('priority');
  const [filters, setFilters] = useState(emptyFilters);
  const [busy, setBusy] = useState(false);
  const all = data?.cases.filter((c) => c.category === 'updates' && c.status !== 'uncertain') || [];
  const unseen = all.filter((c) => c.status === 'unseen');
  const items = sortCases(
    filterItems(
      all.filter((c) => (tab === 'unseen' ? c.status !== 'seen' : c.status === 'seen')),
      filters,
    ),
    sort,
  );
  const selected = items.find((i) => i.id === selectedId) || items[0];
  const markAll = async () => {
    setBusy(true);
    try {
      await Promise.all(items.map((i) => api(`/cases/${i.id}`, { status: 'seen' }, 'PATCH')));
      await refresh();
      notify('All updates marked seen');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Could not mark updates seen.', true);
    } finally {
      setBusy(false);
    }
  };
  const tools = { sort, onSort: setSort, filters, onFilter: setFilters, items: all };
  return (
    <main className="workspace">
      <ViewHeader title="Updates" />
      <div className="panel workspace-surface split-surface">
        <div className="workspace-tabs">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'unseen', label: 'Unseen', count: unseen.length },
              { id: 'seen', label: 'Seen' },
            ]}
          />
        </div>
        <div className="split-layout">
          <div className="list-panel updates-list">
            <div className="group-heading list-tools flex items-center justify-between gap-row">
              {tab === 'unseen' && items.length > 0 && (
                <Button busy={busy} onClick={() => void markAll()}>
                  <Check size={15} />
                  Mark all seen
                </Button>
              )}
              <ViewTools {...tools} />
            </div>
            {items.length ? (
              items.map((item) => {
                const threads =
                  data?.associations.filter((a) => a.caseId === item.id).map((a) => a.threadId) || [];
                const count = data?.messages.filter((m) => threads.includes(m.threadId)).length || 0;
                return (
                  <div className={`update-row ${selected?.id === item.id ? 'selected' : ''}`} key={item.id}>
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
                        <strong>{item.title}</strong>
                        <span>{item.summary}</span>
                      </span>
                      <small>
                        Latest {relative(item.updatedAt)} · {count} {count === 1 ? 'email' : 'emails'}
                      </small>
                    </button>
                    <IconButton
                      label={`Mark ${item.title} ${item.status === 'seen' ? 'unseen' : 'seen'}`}
                      onClick={() =>
                        void patch(
                          item,
                          { status: item.status === 'seen' ? 'unseen' : 'seen' },
                          item.status === 'seen' ? 'Marked unseen' : 'Group marked seen',
                        ).catch(ignoreError)
                      }
                    >
                      {item.status === 'seen' ? <Undo2 size={17} /> : <Check size={18} strokeWidth={2.6} />}
                    </IconButton>
                  </div>
                );
              })
            ) : (
              <Empty title={tab === 'seen' ? 'No seen updates' : 'No unseen updates'} />
            )}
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
