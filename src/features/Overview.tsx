import { ArrowUpRight, Check } from 'lucide-react';
import { useState } from 'react';
import {
  type Case,
  type Category,
  categories,
  categoryLabels,
  isClosed,
  isSnoozed,
} from '../../shared/types';
import { OverviewSearch } from '../components/SearchDialog';
import { TrackingHistory, TrackingIcon, TrackingStatus } from '../components/TrackingStatus';
import { Button, CheckBox, IconButton, ViewHeader } from '../components/ui';
import { due, needsAttention, relative, sortCases } from '../lib/format';
import { ignoreError, useStore } from '../lib/store';
import { ConversationAvatars } from './conversations/ConversationAvatars';
import { useConversationPreviews } from './conversations/useConversationPreviews';

function UncertainRow({ item }: { item: Case }) {
  const { patch } = useStore();
  const [category, setCategory] = useState('');
  const [busy, setBusy] = useState(false);
  const apply = async () => {
    if (!category) return;
    setBusy(true);
    try {
      await patch(
        item,
        { category: category as Category },
        `Moved to ${categoryLabels[category as Category]}`,
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="uncertain-row">
      <div>
        <div className="flex items-center justify-between gap-row">
          <strong>{item.who}</strong>
          <span className="text-caption text-muted">{relative(item.updatedAt)}</span>
        </div>
        <h3>{item.title}</h3>
        <p>{item.summary}</p>
      </div>
      <div className="uncertain-controls">
        <select
          aria-label={`Category for ${item.title}`}
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="" disabled>
            Choose category
          </option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {categoryLabels[c]}
            </option>
          ))}
        </select>
        <Button disabled={!category} busy={busy} onClick={() => void apply().catch(ignoreError)}>
          Apply
        </Button>
      </div>
    </div>
  );
}
function SectionTitle({ category, count }: { category: Exclude<Category, 'unimportant'>; count: number }) {
  const { navigate } = useStore();
  return (
    <h2 className="overview-section-title">
      <button type="button" onClick={() => navigate(category)}>
        {categoryLabels[category]} <small>{count}</small>
        <ArrowUpRight size={17} />
      </button>
    </h2>
  );
}

export function Overview() {
  const { data, navigate, patch } = useStore();
  const [query, setQuery] = useState('');
  const searching = query.trim().length > 0;
  const previewFor = useConversationPreviews(data);
  const cases = data?.cases || [];
  const active = cases.filter((c) => !isClosed(c) && !isSnoozed(c) && c.status !== 'uncertain');
  const uncertain = cases.filter((c) => c.status === 'uncertain');
  const tasks = sortCases(
    active.filter((c) => c.category === 'tasks'),
    'priority',
  );
  const tracking = sortCases(
    active.filter((c) => c.category === 'tracking'),
    'priority',
  );
  const updates = sortCases(
    active.filter((c) => c.category === 'updates' && c.status === 'unseen'),
    'latest',
  );
  const conversations = sortCases(
    active.filter((c) => c.category === 'conversations'),
    'latest',
  ).map(previewFor);
  return (
    <main className="workspace overview-workspace">
      <ViewHeader title="Overview" />
      <OverviewSearch query={query} onQueryChange={setQuery} />
      {!searching && (
        <div className="overview-layout">
          <section className="correspondence">
            <SectionTitle category="conversations" count={conversations.length} />
            <div className="overview-list conversation-preview">
              {conversations.map(({ item, participants, contactName, excerpt }) => (
                <button
                  type="button"
                  key={item.id}
                  className="correspondent"
                  onClick={() => navigate('conversations', item.id)}
                >
                  <ConversationAvatars participants={participants} />
                  <span className="correspondent-copy">
                    <strong>{contactName || item.title}</strong>
                    {contactName && <small>{item.title}</small>}
                    {excerpt && <small>{excerpt}</small>}
                  </span>
                  <small>{item.status === 'waiting' ? 'Waiting' : 'To reply'}</small>
                </button>
              ))}
            </div>
            {!conversations.length && <p className="quiet-empty">No open conversations</p>}
          </section>
          <section className="delivery-register">
            <SectionTitle category="tracking" count={tracking.length} />
            <div className="deliveries overview-list">
              {tracking.map((item) => (
                <button type="button" key={item.id} onClick={() => navigate('tracking', item.id)}>
                  <strong>{item.title}</strong>
                  <span className="delivery-meta">
                    <small>
                      <TrackingIcon item={item} />
                      {item.tracking?.carrier || item.source}
                    </small>
                    <TrackingStatus item={item} />
                  </span>
                  <TrackingHistory item={item} />
                </button>
              ))}
            </div>
            {!tracking.length && <p className="quiet-empty">No open tracking</p>}
          </section>
          <section className="agenda">
            <SectionTitle category="tasks" count={tasks.length} />
            <div className="overview-list task-preview">
              {tasks.map((item) => (
                <div className="agenda-row" key={item.id}>
                  <CheckBox
                    checked={false}
                    label={`Complete ${item.title}`}
                    onChange={() =>
                      void patch(item, { status: 'completed' }, 'Task completed').catch(ignoreError)
                    }
                  />
                  <button type="button" onClick={() => navigate('tasks', item.id)}>
                    <span>
                      <strong>{item.title}</strong>
                      <small>{item.who}</small>
                    </span>
                    <small className={needsAttention(item) ? 'text-warning' : ''}>{due(item.dueAt)}</small>
                  </button>
                </div>
              ))}
            </div>
            {!tasks.length && <p className="quiet-empty">No open tasks</p>}
          </section>
          <section className="digest-strip">
            <div className="digest-cover painted">
              <SectionTitle category="updates" count={updates.length} />
            </div>
            <div className="digest-stories">
              {updates.slice(0, 3).map((item) => (
                <div className="digest-story" key={item.id}>
                  <button
                    type="button"
                    className="digest-story-link"
                    onClick={() => navigate('updates', item.id)}
                  >
                    <small>{item.who}</small>
                    <strong>{item.title}</strong>
                    <p>{item.summary}</p>
                  </button>
                  <IconButton
                    label={`Mark ${item.title} seen`}
                    onClick={() =>
                      void patch(item, { status: 'seen' }, 'Group marked seen').catch(ignoreError)
                    }
                  >
                    <Check size={18} strokeWidth={2.6} />
                  </IconButton>
                </div>
              ))}
              {updates.length > 3 && (
                <button
                  className="digest-more"
                  type="button"
                  onClick={() => navigate('updates')}
                  aria-label={`${updates.length - 3} more ${updates.length === 4 ? 'update' : 'updates'}`}
                >
                  +{updates.length - 3}
                </button>
              )}
              {!updates.length && <p className="quiet-empty">No unseen updates</p>}
            </div>
          </section>
        </div>
      )}
      {!searching && uncertain.length > 0 && (
        <section className="panel uncertain-panel">
          <div className="flex items-center justify-between gap-row">
            <h2 className="text-[17px]">Needs a category</h2>
            <span className="count-badge attention">{uncertain.length}</span>
          </div>
          {uncertain.map((c) => (
            <UncertainRow key={c.id} item={c} />
          ))}
        </section>
      )}
    </main>
  );
}
