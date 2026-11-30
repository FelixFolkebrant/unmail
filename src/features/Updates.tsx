import { Check, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import type { Case } from '../../shared/types';
import { CaseMenu, OriginalButton } from '../components/CaseActions';
import { MailBody } from '../components/MailBody';
import { SenderAvatar } from '../components/SenderAvatar';
import { Button, Empty, emptyFilters, filterItems, Tabs, ViewHeader } from '../components/ui';
import { api } from '../lib/api';
import { relative, type Sort, sortCases, time, todayLabel } from '../lib/format';
import { useCaseTab } from '../lib/navigation';
import { ignoreError, useStore } from '../lib/store';

function UpdateDetail({ item }: { item: Case }) {
  const { data, patch } = useStore();
  const threadIds = new Set(data?.associations.filter((a) => a.caseId === item.id).map((a) => a.threadId));
  const messages = data?.messages.filter((m) => threadIds.has(m.threadId)) || [];
  return (
    <aside className="panel detail-panel update-detail">
      <div className="row-between detail-eyebrow">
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
            <SenderAvatar name={message.from} email={message.fromEmail} />
            <div>
              <header className="row-between update-message-meta">
                <strong>{message.from}</strong>
                <time dateTime={message.receivedAt}>{time(message.receivedAt)}</time>
              </header>
              <MailBody
                message={message}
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
            </div>
          </article>
        ))}
      </div>
      <div className="detail-buttons">
        <Button
          variant="primary"
          onClick={() =>
            void patch(
              item,
              { status: item.status === 'seen' ? 'unseen' : 'seen' },
              item.status === 'seen' ? 'Marked unseen' : 'Group marked seen',
            ).catch(ignoreError)
          }
        >
          <Check size={16} />
          {item.status === 'seen' ? 'Mark group unseen' : 'Mark group seen'}
        </Button>
        <OriginalButton
          item={item}
          label={`View ${messages.length} original ${messages.length === 1 ? 'email' : 'emails'}`}
          primary={false}
        />
      </div>
    </aside>
  );
}
export function Updates() {
  const { data, navigate, selectedId, refresh, notify } = useStore();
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
  return (
    <main className="workspace">
      <ViewHeader
        title="Updates"
        sort={sort}
        onSort={setSort}
        filters={filters}
        onFilter={setFilters}
        items={all}
      >
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'unseen', label: 'Unseen', count: unseen.length },
            { id: 'seen', label: 'Seen' },
          ]}
        />
      </ViewHeader>
      <div className="split-layout">
        <div className="panel list-panel updates-list">
          <div className="group-heading row-between">
            <h4>Today · {todayLabel()}</h4>
            {tab === 'unseen' && items.length > 0 && (
              <Button busy={busy} onClick={() => void markAll()}>
                <Check size={15} />
                Mark all seen
              </Button>
            )}
          </div>
          {items.length ? (
            items.map((item) => {
              const threads =
                data?.associations.filter((a) => a.caseId === item.id).map((a) => a.threadId) || [];
              const count = data?.messages.filter((m) => threads.includes(m.threadId)).length || 0;
              return (
                <button
                  type="button"
                  className={`update-row ${selected?.id === item.id ? 'selected' : ''}`}
                  key={item.id}
                  onClick={() => navigate('updates', item.id)}
                  aria-pressed={selected?.id === item.id}
                >
                  <span className="update-row-avatar">
                    <SenderAvatar name={item.who} email={item.email} />
                    {item.status === 'unseen' && <span className="unseen-dot" aria-hidden="true" />}
                  </span>
                  <div className="update-row-body">
                    <div className="row-between">
                      <span>
                        {item.who}
                        {item.context && ` · ${item.context}`}
                      </span>
                      <small>
                        Latest {relative(item.updatedAt)} · {count} {count === 1 ? 'email' : 'emails'}
                      </small>
                    </div>
                    <h3>{item.title}</h3>
                    <p>{item.summary}</p>
                  </div>
                  <ChevronRight size={19} />
                </button>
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
    </main>
  );
}
