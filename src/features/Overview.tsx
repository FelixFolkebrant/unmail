import { ArrowRight, ArrowUpRight, CheckSquare2, Clock3, MessageCircle, Package } from 'lucide-react';
import { useState } from 'react';
import {
  type Case,
  type Category,
  categories,
  categoryLabels,
  isClosed,
  isSnoozed,
} from '../../shared/types';
import { Button, Empty, ViewHeader } from '../components/ui';
import { due, relative, todayLabel } from '../lib/format';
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
export function Overview() {
  const { data, navigate } = useStore();
  const cases = data?.cases || [];
  const active = cases.filter((c) => !isClosed(c) && !isSnoozed(c) && c.status !== 'uncertain');
  const uncertain = cases.filter((c) => c.status === 'uncertain');
  const groups: { category: Exclude<Category, 'unimportant'>; icon: typeof Clock3; items: Case[] }[] = [
    {
      category: 'tasks',
      icon: CheckSquare2,
      items: active
        .filter((c) => c.category === 'tasks')
        .sort((a, b) => (a.dueAt || '9999').localeCompare(b.dueAt || '9999')),
    },
    {
      category: 'tracking',
      icon: Package,
      items: active
        .filter((c) => c.category === 'tracking')
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    },
    {
      category: 'updates',
      icon: Clock3,
      items: active
        .filter((c) => c.category === 'updates' && c.status === 'unseen')
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    },
    {
      category: 'conversations',
      icon: MessageCircle,
      items: active
        .filter((c) => c.category === 'conversations')
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    },
  ];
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
      <div className="overview-grid">
        {groups.map(({ category, icon: Icon, items }) => (
          <section className="panel overview-card" key={category}>
            <button type="button" className="overview-card-heading" onClick={() => navigate(category)}>
              <div>
                <Icon size={20} />
                <h2>{categoryLabels[category]}</h2>
                <span className="count-badge">{items.length}</span>
              </div>
              <ArrowUpRight size={20} />
            </button>
            {items.length ? (
              items.slice(0, 3).map((item) => (
                <button
                  type="button"
                  className="overview-item"
                  key={item.id}
                  onClick={() => navigate(category, item.id)}
                >
                  <div>
                    <strong>{item.title}</strong>
                    <p>{item.who}</p>
                  </div>
                  <span
                    className={
                      category === 'tracking' && item.tracking?.stage === 'Ready for pickup'
                        ? 'attention-text'
                        : ''
                    }
                  >
                    {category === 'tasks'
                      ? due(item.dueAt)
                      : category === 'tracking'
                        ? item.tracking?.stage
                        : category === 'conversations'
                          ? item.status === 'waiting'
                            ? 'Waiting'
                            : 'To reply'
                          : relative(item.updatedAt)}
                  </span>
                </button>
              ))
            ) : (
              <Empty title={`No ${category === 'updates' ? 'unseen updates' : `open ${category}`}`} />
            )}
            <button type="button" className="overview-view-all" onClick={() => navigate(category)}>
              View {categoryLabels[category].toLowerCase()}
              <ArrowRight size={15} />
            </button>
          </section>
        ))}
      </div>
    </main>
  );
}
