import { MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { isClosed } from '../../shared/types';
import { ProjectTags } from '../components/ProjectTags';
import { Button, Empty, IconButton, Popover, Tabs } from '../components/ui';
import { relative } from '../lib/format';
import { useCaseTab } from '../lib/navigation';
import { useStore } from '../lib/store';
import { usePresence } from '../lib/usePresence';

import { ConversationAvatars } from './conversations/ConversationAvatars';
import { ConversationThread } from './conversations/ConversationThread';
import { useConversationPreviews } from './conversations/useConversationPreviews';

export function Conversations() {
  const { data, selectedId, navigate } = useStore();
  const previewFor = useConversationPreviews(data);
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
  const contextPresent = usePresence(contextOpen, 110);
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
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map(previewFor);
  const selected = items.find(({ item }) => item.id === selectedId) || items[0];
  return (
    <main className={`workspace${selectedId ? ' thread-selected' : ''}`}>
      <div
        className={`panel workspace-surface conversations-workspace ${contextPresent ? 'with-context' : ''}`}
      >
        <section className="conversation-list">
          <div className="conversation-list-tools">
            <header className="conversation-banner painted">
              <div>
                <h1>Conversations</h1>
                <p className="mt-1 text-caption tabular-nums">
                  {tab === 'done' ? all.filter(isClosed).length : active.length} threads
                </p>
              </div>
              <Popover
                trigger={(toggle, open) => (
                  <IconButton
                    className="text-paper [&:hover]:bg-paper/20 [&:hover]:text-paper focus-visible:outline-paper"
                    label="Filter conversations"
                    aria-expanded={open}
                    onClick={toggle}
                  >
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
            </header>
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
          </div>
          <div className="conversation-rows">
            {items.length ? (
              items.map(({ item, participants, contactName, excerpt }) => (
                <button
                  type="button"
                  className={`conversation-row ${selected?.item.id === item.id ? 'selected' : ''}`}
                  key={item.id}
                  onClick={() => navigate('conversations', item.id)}
                  aria-pressed={selected?.item.id === item.id}
                >
                  <ConversationAvatars participants={participants} />
                  <div className="conversation-row-copy">
                    <div className="conversation-row-heading flex items-baseline justify-between gap-row">
                      {contactName ? (
                        <strong className="min-w-0 truncate">{contactName}</strong>
                      ) : (
                        <h3>{item.title}</h3>
                      )}
                      <time>{relative(item.updatedAt)}</time>
                    </div>
                    {contactName && <h3>{item.title}</h3>}
                    {excerpt && <p>{excerpt}</p>}
                    <ProjectTags caseId={item.id} />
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
            key={selected.item.id}
            item={selected.item}
            messages={selected.messages}
            participants={selected.participants}
            contextOpen={contextOpen}
            contextPresent={contextPresent}
            setContextOpen={setContextOpen}
          />
        ) : (
          <div className="conversation-thread">
            <Empty title="Select a conversation" />
          </div>
        )}
      </div>
    </main>
  );
}
