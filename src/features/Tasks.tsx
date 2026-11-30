import { ArrowUpRight, Check, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import type { Case } from '../../shared/types';
import { isClosed, isSnoozed } from '../../shared/types';
import { CaseMenu, OriginalButton, SnoozeDialog } from '../components/CaseActions';
import { MailBody } from '../components/MailBody';
import {
  Button,
  CheckBox,
  Empty,
  emptyFilters,
  filterItems,
  Tabs,
  ViewHeader,
  ViewTools,
} from '../components/ui';
import {
  due,
  fullTime,
  needsAttention,
  overdue,
  relative,
  type Sort,
  shortDate,
  sortCases,
} from '../lib/format';
import { useCaseTab } from '../lib/navigation';
import { ignoreError, useStore } from '../lib/store';

function TaskRow({ item, selected, onSelect }: { item: Case; selected: boolean; onSelect: () => void }) {
  const { patch } = useStore();
  const complete = isClosed(item);
  return (
    <div className={`task-row ${selected ? 'selected' : ''} ${complete ? 'completed' : ''}`}>
      <CheckBox
        checked={complete}
        label={complete ? `Reopen ${item.title}` : `Complete ${item.title}`}
        onChange={() =>
          void patch(
            item,
            { status: complete ? 'open' : 'completed' },
            complete ? 'Task reopened' : 'Task completed',
          ).catch(ignoreError)
        }
      />
      <button type="button" className="task-row-main" aria-pressed={selected} onClick={onSelect}>
        <h3>{item.title}</h3>
        <p>
          {item.who}
          {item.context && ` · ${item.context}`}
        </p>
        <div className="row-between task-meta">
          <span className={!complete && needsAttention(item) ? 'attention-text' : ''}>
            {isSnoozed(item)
              ? `Snoozed until ${shortDate(item.snoozedUntil || '')}`
              : overdue(item.dueAt) && !complete
                ? `Overdue · ${shortDate(item.dueAt || '')}`
                : due(item.dueAt)}
          </span>
          <small>Last mail {relative(item.updatedAt)}</small>
        </div>
      </button>
    </div>
  );
}
function TaskDetail({ item }: { item: Case }) {
  const { data, patch } = useStore();
  const [snooze, setSnooze] = useState(false);
  const threadIds = data?.associations.filter((a) => a.caseId === item.id).map((a) => a.threadId) || [];
  const latest = data?.messages.filter((m) => threadIds.includes(m.threadId)).at(-1);
  const complete = isClosed(item);
  return (
    <aside className="panel detail-panel task-detail">
      <div className="detail-eyebrow row-between">
        <span>Task / {item.kind}</span>
        <CaseMenu item={item} />
      </div>
      <h2>{item.title}</h2>
      {!complete && item.dueAt && (
        <div className={`status-banner ${needsAttention(item) ? 'attention' : ''}`}>
          <span>{overdue(item.dueAt) ? '!' : '◷'}</span>
          {overdue(item.dueAt) ? `Overdue since ${shortDate(item.dueAt)}` : `Due ${due(item.dueAt)}`}
        </div>
      )}
      {complete && (
        <div className="status-banner">
          <Check size={17} />
          Completed
        </div>
      )}
      <section className="detail-section">
        <h4>Details</h4>
        <p className="detail-text">{item.details || item.summary}</p>
        <p className="detail-from">
          From {item.who} · {item.email}
        </p>
      </section>
      <section className="latest-email">
        <div className="row-between">
          <strong>Latest email</strong>
          <span>{fullTime(item.updatedAt)}</span>
        </div>
        {latest ? (
          <MailBody message={latest} plain={(body) => <p>“{body || item.summary}”</p>} />
        ) : (
          <p>“{item.summary}”</p>
        )}
      </section>
      <div className="detail-buttons">
        {item.action?.url ? (
          <a className="button primary" href={item.action.url} target="_blank" rel="noreferrer">
            {item.action.label}
            <ArrowUpRight size={15} />
          </a>
        ) : (
          <OriginalButton item={item} label="Open original email" primary />
        )}
        <div className="button-pair">
          <Button
            onClick={() =>
              void patch(
                item,
                { status: complete ? 'open' : 'completed' },
                complete ? 'Task reopened' : 'Task completed',
              ).catch(ignoreError)
            }
          >
            {complete ? <RotateCcw size={16} /> : <Check size={16} />}
            {complete ? 'Reopen task' : 'Mark complete'}
          </Button>
          {isSnoozed(item) ? (
            <Button
              onClick={() => void patch(item, { snoozedUntil: null }, 'Task unsnoozed').catch(ignoreError)}
            >
              Unsnooze
            </Button>
          ) : (
            <Button disabled={complete} onClick={() => setSnooze(true)}>
              Snooze
            </Button>
          )}
        </div>
        <div className="original-action">
          <OriginalButton item={item} />
        </div>
      </div>
      {snooze && <SnoozeDialog item={item} onClose={() => setSnooze(false)} />}
    </aside>
  );
}
export function Tasks() {
  const { data, navigate, selectedId } = useStore();
  const [tab, setTab] = useCaseTab('open', (item) => (isClosed(item) ? 'completed' : 'open'));
  const [sort, setSort] = useState<Sort>('priority');
  const [filters, setFilters] = useState(emptyFilters);
  const all = data?.cases.filter((c) => c.category === 'tasks' && c.status !== 'uncertain') || [];
  const open = all.filter((c) => !isClosed(c) && !isSnoozed(c));
  const items = sortCases(
    filterItems(
      all.filter((c) =>
        tab === 'completed' ? isClosed(c) : !isClosed(c) && (filters.snoozed || !isSnoozed(c)),
      ),
      filters,
    ),
    sort,
  );
  const selected = items.find((i) => i.id === selectedId) || items[0];
  const attention = items.filter(needsAttention);
  const upcoming = items.filter((i) => !needsAttention(i));
  const group = (label: string, list: Case[]) =>
    list.length > 0 && (
      <section className="task-group">
        <div className={`group-heading row-between ${label === 'Needs attention' ? 'attention-text' : ''}`}>
          <h4>{label}</h4>
          <span>
            {list.length} {list.length === 1 ? 'task' : 'tasks'}
          </span>
        </div>
        {list.map((item) => (
          <TaskRow
            key={item.id}
            item={item}
            selected={selected?.id === item.id}
            onSelect={() => navigate('tasks', item.id)}
          />
        ))}
      </section>
    );
  return (
    <main className="workspace">
      <ViewHeader title="Tasks" count={`${open.length} ${open.length === 1 ? 'task' : 'tasks'}`}>
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'open', label: 'Open', count: open.length },
            { id: 'completed', label: 'Completed' },
          ]}
        />
      </ViewHeader>
      <div className="split-layout">
        <div className="panel list-panel tasks-list">
          <div className="group-heading row-between list-tools">
            <ViewTools
              sort={sort}
              onSort={setSort}
              filters={filters}
              onFilter={setFilters}
              items={all}
              allowSnoozed
            />
          </div>
          {!items.length ? (
            <Empty
              title={
                tab === 'completed'
                  ? 'No completed tasks'
                  : filters.query || filters.source
                    ? 'No matching tasks'
                    : 'No open tasks'
              }
            />
          ) : tab === 'completed' || sort !== 'priority' ? (
            group(tab === 'completed' ? 'Completed' : 'Tasks', items)
          ) : (
            <>
              {group('Needs attention', attention)}
              {group('Up next', upcoming)}
            </>
          )}
        </div>
        {selected ? (
          <TaskDetail key={selected.id} item={selected} />
        ) : (
          <div className="panel detail-panel">
            <Empty title="Select a task" />
          </div>
        )}
      </div>
    </main>
  );
}
