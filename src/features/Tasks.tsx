import { clsx } from 'clsx';
import { ArrowUpRight, Check, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import type { Case } from '../../shared/types';
import { isClosed, isSnoozed } from '../../shared/types';
import { CaseMenu, OriginalButton, SnoozeDialog } from '../components/CaseActions';
import { MailBody } from '../components/MailBody';
import {
  Button,
  ButtonLink,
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

const taskActionClassName = 'flex-1 compact:p-[9px] compact:text-[12px]';

function TaskRow({ item, selected, onSelect }: { item: Case; selected: boolean; onSelect: () => void }) {
  const { patch } = useStore();
  const complete = isClosed(item);
  return (
    <div
      className={clsx(
        'group/task relative flex gap-[14px] rounded-control pr-[20px] pl-row compact:gap-[9px] compact:pr-[10px] compact:pl-[9px]',
        selected ? 'bg-selected' : '[&:hover]:bg-soft',
      )}
    >
      <CheckBox
        checked={complete}
        className={clsx('mt-[18px] wide:mt-[22px]', selected && 'border-ink')}
        label={complete ? `Reopen ${item.title}` : `Complete ${item.title}`}
        onChange={() =>
          void patch(
            item,
            { status: complete ? 'open' : 'completed' },
            complete ? 'Task reopened' : 'Task completed',
          ).catch(ignoreError)
        }
      />
      <button
        type="button"
        className="min-h-[94px] w-full min-w-0 border-b border-line px-0 pt-[11px] pb-[15px] text-left group-last/task:border-transparent aria-pressed:border-transparent wide:min-h-[101px] wide:pt-[15px] mobile:min-h-[100px] mobile:py-[14px]"
        aria-pressed={selected}
        onClick={onSelect}
      >
        <h3
          className={clsx(
            'text-[15px] leading-[1.6] font-medium compact:text-[13px] mobile:text-[14px]',
            complete && 'text-muted',
          )}
        >
          {item.title}
        </h3>
        <p className="mt-px text-control leading-[1.6] text-muted compact:text-[12px]">
          {item.who}
          {item.context && ` · ${item.context}`}
        </p>
        <div className="mt-[9px] flex items-center justify-between gap-row text-[12px] text-muted compact:flex-wrap compact:gap-[4px] mobile:flex-nowrap">
          <span className={clsx(!complete && needsAttention(item) && 'text-warning')}>
            {isSnoozed(item)
              ? `Snoozed until ${shortDate(item.snoozedUntil || '')}`
              : overdue(item.dueAt) && !complete
                ? `Overdue · ${shortDate(item.dueAt || '')}`
                : due(item.dueAt)}
          </span>
          <small className="pr-[64px] narrow:pr-0 compact:text-[10px]">
            Last mail {relative(item.updatedAt)}
          </small>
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
      <div className="detail-eyebrow flex items-center justify-between gap-row">
        <span>Task / {item.kind}</span>
        <CaseMenu item={item} />
      </div>
      <h2>{item.title}</h2>
      {!complete && item.dueAt && (
        <div className={clsx('status-banner', { attention: needsAttention(item) })}>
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
        <div className="flex items-center justify-between gap-row text-[12px] compact:flex-wrap">
          <strong className="font-semibold">Latest email</strong>
          <span className="text-caption text-muted">{fullTime(item.updatedAt)}</span>
        </div>
        {latest ? (
          <MailBody message={latest} plain={(body) => <p>“{body || item.summary}”</p>} />
        ) : (
          <p>“{item.summary}”</p>
        )}
      </section>
      <div className="detail-buttons">
        {item.action?.url ? (
          <ButtonLink variant="primary" href={item.action.url} target="_blank" rel="noreferrer">
            {item.action.label}
            <ArrowUpRight size={15} />
          </ButtonLink>
        ) : (
          <OriginalButton item={item} label="Open original email" primary />
        )}
        <div className="flex gap-row compact:flex-wrap compact:gap-[8px]">
          <Button
            className={taskActionClassName}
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
              className={taskActionClassName}
              onClick={() => void patch(item, { snoozedUntil: null }, 'Task unsnoozed').catch(ignoreError)}
            >
              Unsnooze
            </Button>
          ) : (
            <Button className={taskActionClassName} disabled={complete} onClick={() => setSnooze(true)}>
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
        <div
          className={clsx('group-heading flex items-center justify-between gap-row', {
            'text-warning': label === 'Needs attention',
          })}
        >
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
      <ViewHeader title="Tasks" count={`${open.length} ${open.length === 1 ? 'task' : 'tasks'}`} />
      <div className="panel workspace-surface split-surface">
        <div className="workspace-tabs">
          <Tabs
            value={tab}
            onChange={setTab}
            tabs={[
              { id: 'open', label: 'Open', count: open.length },
              { id: 'completed', label: 'Completed' },
            ]}
          />
        </div>
        <div className="split-layout">
          <div className="list-panel tasks-list">
            <div className="group-heading list-tools flex items-center justify-between gap-row">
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
      </div>
    </main>
  );
}
