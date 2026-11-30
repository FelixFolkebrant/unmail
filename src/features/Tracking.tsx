import { ArrowRight, ArrowUpRight, Check, Clock3, CornerUpLeft, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import type { Case } from '../../shared/types';
import { isClosed } from '../../shared/types';
import { CaseMenu, OriginalButton } from '../components/CaseActions';
import { Button, Empty, emptyFilters, filterItems, Tabs, ViewHeader } from '../components/ui';
import { due, fullTime, relative, type Sort, shortDate, sortCases } from '../lib/format';
import { useCaseTab } from '../lib/navigation';
import { ignoreError, useStore } from '../lib/store';

function Stages({
  item,
  selectedStage,
  onSelect,
}: {
  item: Case;
  selectedStage?: string;
  onSelect?: (stage: string) => void;
}) {
  const stages = item.tracking?.stages || [];
  return (
    <div className="stages">
      {stages.map((stage) =>
        onSelect ? (
          <button
            type="button"
            key={stage}
            className={stage === (selectedStage || item.tracking?.stage) ? 'current' : ''}
            onClick={() => onSelect(stage)}
          >
            {stage}
            {stage === 'Receipt' && <ArrowUpRight size={12} />}
          </button>
        ) : (
          <span key={stage} className={stage === item.tracking?.stage ? 'current' : ''}>
            {stage}
            {stage === 'Receipt' && <ArrowUpRight size={12} />}
          </span>
        ),
      )}
    </div>
  );
}
function TrackingDetail({ item }: { item: Case }) {
  const { patch } = useStore();
  const tracking = item.tracking;
  const complete = isClosed(item);
  const [stage, setStage] = useState(tracking?.stage || '');
  const pickup = tracking?.stage === 'Ready for pickup';
  return (
    <aside className="panel detail-panel tracking-detail">
      <div className="row-between detail-eyebrow">
        <span>
          {item.kind} / {item.source}
        </span>
        <CaseMenu item={item} />
      </div>
      <h2>{item.title}</h2>
      {tracking?.deadline && !complete && (
        <div className={`status-banner ${pickup ? 'attention' : ''}`}>
          <span>{pickup ? '!' : <Clock3 size={16} />}</span>
          {pickup ? `Collect by ${shortDate(tracking.deadline)}` : `Expected ${due(tracking.deadline)}`}
        </div>
      )}
      {complete && (
        <div className="status-banner">
          <Check size={17} />
          Resolved
        </div>
      )}
      {tracking?.location && (
        <section className="detail-section pickup-location">
          <h4>Pickup location</h4>
          <h3>{tracking.location}</h3>
          <p className="muted">{tracking.address}</p>
        </section>
      )}
      <section className="detail-section tracking-events">
        <h4>Events</h4>
        <Stages item={item} selectedStage={stage} onSelect={setStage} />
        <div className="event-card">
          <h3>{stage || item.kind}</h3>
          <p className="small muted">
            {fullTime(item.updatedAt)}
            {tracking?.carrier && ` · ${tracking.carrier}`}
          </p>
          <p>{stage === tracking?.stage ? tracking.event : `${stage} · ${item.source}`}</p>
          <OriginalButton item={item} label="View original email" />
        </div>
      </section>
      <div className="detail-buttons">
        {item.action?.url ? (
          <a href={item.action.url} target="_blank" rel="noreferrer" className="button primary">
            {item.action.label}
            <ArrowUpRight size={15} />
          </a>
        ) : (
          <OriginalButton
            item={item}
            primary
            label={pickup ? 'View pickup instructions' : 'View latest email'}
          />
        )}
        <Button
          onClick={() =>
            void patch(
              item,
              { status: complete ? 'open' : 'resolved' },
              complete ? 'Tracking reopened' : pickup ? 'Marked collected' : 'Marked resolved',
            ).catch(ignoreError)
          }
        >
          {complete ? <RotateCcw size={16} /> : <Check size={16} />}
          {complete ? 'Reopen tracking' : pickup ? 'Mark collected' : 'Mark resolved'}
        </Button>
      </div>
    </aside>
  );
}
export function TrackingView() {
  const { data, navigate, selectedId } = useStore();
  const [tab, setTab] = useCaseTab('all', (item, current) =>
    isClosed(item) ? 'resolved' : current === 'resolved' ? 'all' : current,
  );
  const [sort, setSort] = useState<Sort>('priority');
  const [filters, setFilters] = useState(emptyFilters);
  const all = data?.cases.filter((c) => c.category === 'tracking' && c.status !== 'uncertain') || [];
  const items = sortCases(
    filterItems(
      all.filter((c) =>
        tab === 'resolved'
          ? isClosed(c)
          : !isClosed(c) && (tab !== 'jobs' || /job|application/i.test(c.kind)),
      ),
      filters,
    ),
    sort,
  );
  const selected = items.find((i) => i.id === selectedId) || items[0];
  return (
    <main className="workspace tracking-workspace">
      <ViewHeader
        title="Tracking"
        sort={sort}
        onSort={setSort}
        filters={filters}
        onFilter={setFilters}
        items={all}
      >
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'all', label: 'All tracking' },
            { id: 'jobs', label: 'Job applications' },
            { id: 'resolved', label: 'Resolved' },
          ]}
        />
      </ViewHeader>
      <div className="split-layout">
        <div className="panel list-panel tracking-list">
          <div className="group-heading row-between">
            <h4>Latest movement</h4>
            <span>Last update</span>
          </div>
          {items.length ? (
            items.map((item) => {
              const pickup = item.tracking?.stage === 'Ready for pickup';
              const Icon = /refund/i.test(item.kind)
                ? CornerUpLeft
                : /application/i.test(item.kind)
                  ? Clock3
                  : ArrowRight;
              return (
                <button
                  type="button"
                  key={item.id}
                  className={`tracking-row ${selected?.id === item.id ? 'selected' : ''}`}
                  onClick={() => navigate('tracking', item.id)}
                  aria-pressed={selected?.id === item.id}
                >
                  <span className={`tracking-icon ${pickup ? 'attention' : ''}`}>
                    {pickup ? '!' : <Icon size={21} />}
                  </span>
                  <div className="tracking-row-body">
                    <div className="row-between">
                      <h3>{item.title}</h3>
                      <small>{relative(item.updatedAt)}</small>
                    </div>
                    <p>
                      {item.who}
                      {item.context && ` · ${item.context}`}
                    </p>
                    <div className="row-between">
                      <span className={pickup ? 'attention-text' : 'green'}>
                        {isClosed(item) ? 'Resolved' : item.tracking?.stage || item.summary}
                      </span>
                      {item.tracking?.deadline && (
                        <small>
                          {pickup ? 'Collect by' : 'Expected'} {shortDate(item.tracking.deadline)}
                        </small>
                      )}
                    </div>
                    <Stages item={item} />
                  </div>
                </button>
              );
            })
          ) : (
            <Empty title={tab === 'resolved' ? 'No resolved tracking' : 'No tracking items'} />
          )}
        </div>
        {selected ? (
          <TrackingDetail item={selected} key={selected.id} />
        ) : (
          <div className="panel detail-panel">
            <Empty title="Select a tracking item" />
          </div>
        )}
      </div>
    </main>
  );
}
