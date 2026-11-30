import { MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { isClosed } from '../../shared/types';
import { SenderAvatar } from '../components/SenderAvatar';
import { Button, Empty, IconButton, Popover, Tabs } from '../components/ui';
import { relative } from '../lib/format';
import { useCaseTab } from '../lib/navigation';
import { useStore } from '../lib/store';

import { ConversationThread } from './conversations/ConversationThread';

export function Conversations() {
  const { data, selectedId, navigate } = useStore();
  const [tab, setTab] = useCaseTab('all', (item, current) =>
    isClosed(item)
      ? 'done'
      : current === 'done' ||
          (current === 'reply' && item.status === 'waiting') ||
          (current === 'waiting' && item.status !== 'waiting')
        ? 'all'
        : current,
  );
  const [query, setQuery] = useState('');
  const [contextOpen, setContextOpen] = useState(() => window.innerWidth > 1250);
  const all = data?.cases.filter((c) => c.category === 'conversations' && c.status !== 'uncertain') || [];
  const active = all.filter((c) => !isClosed(c));
  const items = all
    .filter(
      (c) =>
        (tab === 'done'
          ? isClosed(c)
          : !isClosed(c) &&
            (tab === 'all' ||
              (tab === 'reply' && c.status !== 'waiting') ||
              (tab === 'waiting' && c.status === 'waiting'))) &&
        `${c.title} ${c.who} ${c.summary}`.toLowerCase().includes(query.toLowerCase()),
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const selected = items.find((i) => i.id === selectedId) || items[0];
  return (
    <main
      className={`conversations-workspace ${selectedId ? 'thread-selected' : ''} ${contextOpen ? 'with-context' : ''}`}
    >
      <section className="conversation-list">
        <header className="painted">
          <div className="row-between">
            <h1>Conversations</h1>
            <Popover
              trigger={(toggle, open) => (
                <IconButton label="Filter conversations" aria-expanded={open} onClick={toggle}>
                  <MoreHorizontal size={20} />
                </IconButton>
              )}
            >
              <div className="filter-form">
                <label>
                  Search
                  <input
                    placeholder="Find a conversation…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
                <Button variant="ghost" data-close onClick={() => setTab(tab === 'done' ? 'all' : 'done')}>
                  {tab === 'done' ? 'Show active' : 'Show done'}
                </Button>
              </div>
            </Popover>
          </div>
          <p className="header-count">
            {tab === 'done' ? all.filter(isClosed).length : active.length} threads
          </p>
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={
              tab === 'done'
                ? [
                    { id: 'done', label: 'Done' },
                    { id: 'all', label: 'All', count: active.length },
                  ]
                : [
                    { id: 'all', label: 'All', count: active.length },
                    {
                      id: 'reply',
                      label: 'To reply',
                      count: active.filter((c) => c.status !== 'waiting').length,
                    },
                    {
                      id: 'waiting',
                      label: 'Waiting',
                      count: active.filter((c) => c.status === 'waiting').length,
                    },
                  ]
            }
          />
        </header>
        <div className="conversation-rows">
          {items.length ? (
            items.map((item) => (
              <button
                type="button"
                className={`conversation-row ${selected?.id === item.id ? 'selected' : ''}`}
                key={item.id}
                onClick={() => navigate('conversations', item.id)}
                aria-pressed={selected?.id === item.id}
              >
                <SenderAvatar name={item.who} email={item.email} />
                <div className="conversation-row-copy">
                  <div className="row-between">
                    <strong>{item.who}</strong>
                    <time>{relative(item.updatedAt)}</time>
                  </div>
                  <h3>{item.title}</h3>
                  <p>{item.summary}</p>
                </div>
              </button>
            ))
          ) : (
            <Empty title="No conversations" />
          )}
        </div>
      </section>
      {selected ? (
        <ConversationThread
          key={selected.id}
          item={selected}
          contextOpen={contextOpen}
          setContextOpen={setContextOpen}
        />
      ) : (
        <div className="conversation-thread">
          <Empty title="Select a conversation" />
        </div>
      )}
    </main>
  );
}
