import { MoreHorizontal } from 'lucide-react';
import { useMemo, useState } from 'react';
import { isClosed, type Mail } from '../../shared/types';
import { SenderAvatar } from '../components/SenderAvatar';
import { Button, Empty, IconButton, Popover, Tabs } from '../components/ui';
import { relative } from '../lib/format';
import { useCaseTab } from '../lib/navigation';
import { useStore } from '../lib/store';

import { ConversationThread } from './conversations/ConversationThread';
import { conversationParticipants } from './conversations/participants';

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
  const messagesByCase = useMemo(() => {
    const grouped = new Map<string, Mail[]>();
    const caseByThread = new Map(data?.associations.map(({ threadId, caseId }) => [threadId, caseId]));
    for (const message of data?.messages ?? []) {
      const caseId = caseByThread.get(message.threadId);
      if (!caseId) continue;
      const messages = grouped.get(caseId);
      if (messages) messages.push(message);
      else grouped.set(caseId, [message]);
    }
    for (const messages of grouped.values()) {
      messages.sort((a, b) => Date.parse(a.receivedAt) - Date.parse(b.receivedAt));
    }
    return grouped;
  }, [data?.associations, data?.messages]);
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
    .map((item) => {
      const messages = messagesByCase.get(item.id) ?? [];
      const participants = conversationParticipants(messages, item, data?.account.email ?? '');
      return { item, messages, participants };
    });
  const selected = items.find(({ item }) => item.id === selectedId) || items[0];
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
            items.map(({ item, messages, participants }) => {
              const latest = messages.at(-1);
              const preview = (latest?.body?.trim() || latest?.snippet?.trim() || '').slice(0, 240);
              const avatars = participants
                .toSorted(
                  (a, b) =>
                    Date.parse(b.messages.at(-1)?.receivedAt ?? '') -
                    Date.parse(a.messages.at(-1)?.receivedAt ?? ''),
                )
                .slice(0, 2);
              const person = participants.length === 1 ? participants[0] : undefined;
              return (
                <button
                  type="button"
                  className={`conversation-row ${selected?.item.id === item.id ? 'selected' : ''}`}
                  key={item.id}
                  onClick={() => navigate('conversations', item.id)}
                  aria-pressed={selected?.item.id === item.id}
                >
                  {avatars.length > 0 && (
                    <span className="conversation-avatars">
                      {avatars.map(({ id, name, email }) => (
                        <SenderAvatar key={id} name={name} email={email} />
                      ))}
                    </span>
                  )}
                  <div className="conversation-row-copy">
                    <div className="row-between">
                      {person ? <strong>{person.name}</strong> : <h3>{item.title}</h3>}
                      <time>{relative(item.updatedAt)}</time>
                    </div>
                    {person && <h3>{item.title}</h3>}
                    {preview && <p>{preview}</p>}
                  </div>
                </button>
              );
            })
          ) : (
            <Empty title="No conversations" />
          )}
        </div>
      </section>
      {selected ? (
        <ConversationThread
          key={selected.item.id}
          {...selected}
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
