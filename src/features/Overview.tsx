import { ArrowRight, ArrowUpRight, Package } from 'lucide-react';
import { useState } from 'react';
import {
  type Case,
  type Category,
  categories,
  categoryLabels,
  isClosed,
  isSnoozed,
} from '../../shared/types';
import { SenderAvatar } from '../components/SenderAvatar';
import { Button, CheckBox, ViewHeader } from '../components/ui';
import { due, needsAttention, relative, sortCases, todayLabel } from '../lib/format';
import { ignoreError, useStore } from '../lib/store';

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
        <div className="row-between">
          <strong>{item.who}</strong>
          <span className="muted small">{relative(item.updatedAt)}</span>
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
  );
  return (
    <main className="workspace overview-workspace">
      <ViewHeader title="Overview">
        <p className="overview-date">{todayLabel()}</p>
      </ViewHeader>
      {data?.account.syncError && (
        <div className="sync-error">
          <span>{data.account.syncError}</span>
          <Button variant="ghost" onClick={() => navigate('mail')}>
            Review mail
            <ArrowRight size={15} />
          </Button>
        </div>
      )}
      <div className="overview-layout">
        <section className="agenda">
          <SectionTitle category="tasks" count={tasks.length} />
          {tasks.slice(0, 4).map((item) => (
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
                <small className={needsAttention(item) ? 'attention-text' : ''}>{due(item.dueAt)}</small>
              </button>
            </div>
          ))}
          {!tasks.length && <p className="quiet-empty">No open tasks</p>}
        </section>
        <section className="correspondence">
          <SectionTitle category="conversations" count={conversations.length} />
          {conversations.slice(0, 3).map((item) => (
            <button
              type="button"
              key={item.id}
              className="correspondent"
              onClick={() => navigate('conversations', item.id)}
            >
              <SenderAvatar name={item.who} email={item.email} />
              <span>
                <strong>{item.who}</strong>
                <small>{item.title}</small>
              </span>
              <small>{item.status === 'waiting' ? 'Waiting' : 'To reply'}</small>
            </button>
          ))}
          {!conversations.length && <p className="quiet-empty">No open conversations</p>}
        </section>
        <section className="digest-strip">
          <div className="digest-cover painted">
            <SectionTitle category="updates" count={updates.length} />
          </div>
          <div className="digest-stories">
            {updates.slice(0, 3).map((item) => (
              <button type="button" key={item.id} onClick={() => navigate('updates', item.id)}>
                <small>{item.who}</small>
                <strong>{item.title}</strong>
                <p>{item.summary}</p>
              </button>
            ))}
            {!updates.length && <p className="quiet-empty">No unseen updates</p>}
          </div>
        </section>
        <section className="delivery-register">
          <SectionTitle category="tracking" count={tracking.length} />
          <div className="deliveries">
            {tracking.slice(0, 3).map((item) => (
              <button type="button" key={item.id} onClick={() => navigate('tracking', item.id)}>
                <small>
                  <Package size={15} />
                  {item.tracking?.carrier || item.source}
                </small>
                <strong>{item.title}</strong>
                <span className="stage-track" aria-hidden="true">
                  {item.tracking?.stages.map((stage, i, stages) => (
                    <i
                      key={stage}
                      className={i <= stages.indexOf(item.tracking?.stage || '') ? 'reached' : ''}
                    />
                  ))}
                </span>
                <span>{item.tracking?.stage || item.kind}</span>
              </button>
            ))}
          </div>
          {!tracking.length && <p className="quiet-empty">No open tracking</p>}
        </section>
      </div>
      {uncertain.length > 0 && (
        <section className="panel uncertain-panel">
          <div className="row-between">
            <h2>Needs a category</h2>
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
