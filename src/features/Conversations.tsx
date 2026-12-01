import { MoreHorizontal } from 'lucide-react';
import { lazy, Suspense, useState } from 'react';
import { isClosed } from '../../shared/types';
import { Button, Empty, IconButton, Popover, Tabs } from '../components/ui';
import { useCaseTab } from '../lib/navigation';
import { useStore } from '../lib/store';
import { usePresence } from '../lib/usePresence';

import { ConversationRow } from './conversations/ConversationRow';
import { ConversationThread } from './conversations/ConversationThread';
import { useConversationPreviews } from './conversations/useConversationPreviews';

const Contacts = lazy(() => import('./conversations/Contacts'));

export function Conversations() {
  const { data, accountId, selectedId, navigate } = useStore();
  const previewFor = useConversationPreviews(data);
  const [tab, setTab] = useCaseTab('all', (item, current) =>
    isClosed(item)
      ? 'done'
      : current === 'contacts' ||
          current === 'done' ||
          (current === 'reply' && item.status === 'waiting') ||
          (current === 'waiting' && item.status !== 'waiting')
        ? 'all'
        : current,
  );
  const contactsOpen = tab === 'contacts';
  const [previousConversationTab, setPreviousConversationTab] = useState('all');
  const conversationTab = contactsOpen ? previousConversationTab : tab;
  const [query, setQuery] = useState('');
  const [contextOpen, setContextOpen] = useState(() => window.innerWidth > 1250);
  const contextPresent = usePresence(contextOpen, 110);
  const all = data?.cases.filter((c) => c.category === 'conversations' && c.status !== 'uncertain') || [];
  const active = all.filter((c) => !isClosed(c));
  const items = all
    .filter(
      (c) =>
        (conversationTab === 'done'
          ? isClosed(c)
          : !isClosed(c) &&
            (conversationTab === 'all' ||
              (conversationTab === 'reply' && c.status !== 'waiting') ||
              (conversationTab === 'waiting' && c.status === 'waiting'))) &&
        `${c.title} ${c.who} ${c.summary}`.toLowerCase().includes(query.toLowerCase()),
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map(previewFor);
  const selected = items.find(({ item }) => item.id === selectedId) || items[0];
  return (
    <main
      className={`workspace${contactsOpen ? ' contacts-selected' : selectedId ? ' thread-selected' : ''}`}
    >
      <div
        className={`panel workspace-surface conversations-workspace ${contextPresent ? 'with-context' : ''}`}
      >
        <section className="conversation-list">
          <div className="conversation-list-tools">
            <header className="conversation-banner painted">
              <div>
                <h1>Conversations</h1>
                {!contactsOpen && (
                  <p className="mt-1 text-caption tabular-nums">
                    {tab === 'done' ? all.filter(isClosed).length : active.length} threads
                  </p>
                )}
              </div>
              {!contactsOpen && (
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
                    <Button
                      variant="ghost"
                      data-close
                      onClick={() => setTab(tab === 'done' ? 'all' : 'done')}
                    >
                      {tab === 'done' ? 'Show active' : 'Show done'}
                    </Button>
                  </div>
                </Popover>
              )}
            </header>
            <Tabs
              value={tab}
              onChange={(value) => {
                if (value === 'contacts' && !contactsOpen) setPreviousConversationTab(tab);
                setTab(value);
              }}
              tabs={[
                ...(conversationTab === 'done'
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
                    ]),
                { id: 'contacts', label: 'Contacts' },
              ]}
            />
          </div>
          {contactsOpen ? (
            data?.account.id === accountId && (
              <Suspense
                fallback={
                  <p role="status" className="p-4 text-muted">
                    Loading contacts…
                  </p>
                }
              >
                <Contacts
                  key={accountId}
                  data={data}
                  openConversation={(caseId) => {
                    setQuery('');
                    navigate('conversations', caseId);
                  }}
                />
              </Suspense>
            )
          ) : (
            <div className="conversation-rows">
              {items.length ? (
                items.map((preview) => (
                  <ConversationRow
                    key={preview.item.id}
                    preview={preview}
                    selected={selected?.item.id === preview.item.id}
                    onOpen={() => navigate('conversations', preview.item.id)}
                  />
                ))
              ) : (
                <Empty title="No conversations" />
              )}
            </div>
          )}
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
