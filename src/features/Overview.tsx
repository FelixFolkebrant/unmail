import { useState } from 'react';
import {
  type Case,
  type Category,
  categories,
  categoryLabels,
  isClosed,
  isSnoozed,
} from '../../shared/types';
import updateThumbnail from '../assets/art/update-thumbnail.webp';
import { OverviewSearch } from '../components/SearchDialog';
import {
  TrackingHistory,
  TrackingIcon,
  TrackingStatus,
  trackingPresentation,
} from '../components/TrackingStatus';
import { Button, CheckBox, IconButton, ViewHeader } from '../components/ui';
import { due, relative, sortCases } from '../lib/format';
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
      <div className="uncertain-sender">
        <small>{item.who}</small>
        <h3>{item.title}</h3>
      </div>
      <p>{item.summary}</p>
      <time dateTime={item.updatedAt}>{relative(item.updatedAt)}</time>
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
        <Button
          className="apply-category"
          disabled={!category}
          busy={busy}
          onClick={() => void apply().catch(ignoreError)}
        >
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
        {categoryLabels[category]} <span className="count-badge">{count}</span>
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
      <div className="panel workspace-surface overview-surface">
        <OverviewSearch query={query} onQueryChange={setQuery} />
        {!searching && (
          <div className="overview-layout">
            <section>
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
                      {contactName && <span className="correspondent-subject">{item.title}</span>}
                      {excerpt && <small>{excerpt}</small>}
                    </span>
                    <small
                      className="conversation-status"
                      data-status={item.status === 'waiting' ? 'waiting' : 'reply'}
                    >
                      {item.status === 'waiting' ? 'Waiting' : 'To reply'}
                    </small>
                  </button>
                ))}
              </div>
              {!conversations.length && <p className="quiet-empty">No open conversations</p>}
            </section>
            <section>
              <SectionTitle category="tracking" count={tracking.length} />
              <div className="deliveries overview-list">
                {tracking.map((item) => {
                  const ready = trackingPresentation(item).state === 'ready';
                  return (
                    <div className="delivery-card" key={item.id}>
                      {ready && (
                        <CheckBox
                          checked={false}
                          className="delivery-check"
                          label={`Mark ${item.title} collected`}
                          onChange={() =>
                            void patch(item, { status: 'resolved' }, 'Marked collected').catch(ignoreError)
                          }
                        />
                      )}
                      <button type="button" onClick={() => navigate('tracking', item.id)}>
                        <span className="delivery-copy">
                          <strong>{item.title}</strong>
                          <span className="delivery-meta">
                            <small>
                              <TrackingIcon item={item} />
                              {item.tracking?.carrier || item.source}
                            </small>
                            <TrackingStatus item={item} />
                          </span>
                        </span>
                        <TrackingHistory item={item} />
                      </button>
                    </div>
                  );
                })}
              </div>
              {!tracking.length && <p className="quiet-empty">No open tracking</p>}
            </section>
            <section>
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
                      {item.dueAt && <time dateTime={item.dueAt}>{due(item.dueAt)}</time>}
                    </button>
                  </div>
                ))}
              </div>
              {!tasks.length && <p className="quiet-empty">No open tasks</p>}
            </section>
            <section className="digest-strip">
              <SectionTitle category="updates" count={updates.length} />
              <div className="digest-stories">
                {updates.slice(0, 3).map((item) => (
                  <div className="digest-story" key={item.id}>
                    <button
                      type="button"
                      className="digest-story-link"
                      onClick={() => navigate('updates', item.id)}
                    >
                      <span className="digest-source">
                        {item.who === 'GitHub' && <img src={updateThumbnail} alt="" width="37" height="34" />}
                        {item.who}
                      </span>
                      <strong>{item.title}</strong>
                      <p>{item.summary}</p>
                    </button>
                    <IconButton
                      className="digest-acknowledge"
                      label={`Mark ${item.title} seen`}
                      onClick={() =>
                        void patch(item, { status: 'seen' }, 'Group marked seen').catch(ignoreError)
                      }
                    >
                      <img src="/icons/pantheon/check.svg" alt="" />
                    </IconButton>
                  </div>
                ))}
                {!updates.length && <p className="quiet-empty">No unseen updates</p>}
              </div>
            </section>
          </div>
        )}
        {!searching && uncertain.length > 0 && (
          <section className="uncertain-panel">
            <div className="uncertain-heading">
              <h2>Needs a category</h2>
              <span className="count-badge">{uncertain.length}</span>
            </div>
            <div className="uncertain-rows">
              {uncertain.map((c) => (
                <UncertainRow key={c.id} item={c} />
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
