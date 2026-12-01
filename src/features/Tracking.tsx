import { ArrowUpRight, Check, Clock3, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import type { Case } from '../../shared/types';
import { isClosed } from '../../shared/types';
import { CaseMenu, OriginalButton } from '../components/CaseActions';
import { ProjectTags } from '../components/ProjectTags';
import { TrackingStatus, trackingPresentation } from '../components/TrackingStatus';
import {
  Button,
  ButtonLink,
  CaseListToolbar,
  CheckBox,
  Empty,
  emptyFilters,
  filterItems,
  ViewHeader,
} from '../components/ui';
import { due, fullTime, relative, type Sort, shortDate, sortCases } from '../lib/format';
import { useStore } from '../lib/store';
import { useCaseHistory } from './useCaseCompletion';
import { useCaseReorderAnimation } from './useCaseReorderAnimation';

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
function TrackingDetail({ item, onToggle }: { item: Case; onToggle: () => void }) {
  const tracking = item.tracking;
  const complete = isClosed(item);
  const [stage, setStage] = useState(tracking?.stage || '');
  const pickup = tracking?.stage === 'Ready for pickup';
  return (
    <aside className="panel detail-panel tracking-detail">
      <div className="detail-eyebrow flex items-center justify-between gap-row">
        <span>
          {item.kind} / {item.source}
        </span>
        <CaseMenu item={item} />
      </div>
      <h2>{item.title}</h2>
      <ProjectTags caseId={item.id} />
      {tracking?.deadline && !complete && (
        <div className={`status-banner ${pickup ? 'ready' : ''}`}>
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
          <p className="text-muted">{tracking.address}</p>
        </section>
      )}
      <section className="detail-section tracking-events">
        <h4>Events</h4>
        <Stages item={item} selectedStage={stage} onSelect={setStage} />
        <div className="event-card">
          <h3>{stage || item.kind}</h3>
          <p className="text-caption text-muted">
            {fullTime(item.updatedAt)}
            {tracking?.carrier && ` · ${tracking.carrier}`}
          </p>
          <p>{stage === tracking?.stage ? tracking.event : `${stage} · ${item.source}`}</p>
          <OriginalButton item={item} label="View original email" />
        </div>
      </section>
      <div className="detail-buttons">
        {item.action?.url ? (
          <ButtonLink href={item.action.url} target="_blank" rel="noreferrer" variant="primary">
            {item.action.label}
            <ArrowUpRight size={15} />
          </ButtonLink>
        ) : (
          <OriginalButton
            item={item}
            primary
            label={pickup ? 'View pickup instructions' : 'View latest email'}
          />
        )}
        <Button onClick={onToggle}>
          {complete ? <RotateCcw size={16} /> : <Check size={16} />}
          {complete ? 'Reopen tracking' : pickup ? 'Mark collected' : 'Mark resolved'}
        </Button>
      </div>
    </aside>
  );
}
export function TrackingView() {
  const { data, navigate, selectedId } = useStore();
  const { showHistory, toggleHistory, retainedCasesFor, toggleCase } = useCaseHistory(isClosed, 'resolved');
  const listRef = useCaseReorderAnimation();
  const [sort, setSort] = useState<Sort>('priority');
  const [filters, setFilters] = useState(emptyFilters);
  const all = data?.cases.filter((c) => c.category === 'tracking' && c.status !== 'uncertain') || [];
  const resolved = all.filter(isClosed);
  const filtered = filterItems(showHistory ? resolved : all, filters);
  const activeItems = sortCases(showHistory ? filtered : filtered.filter((item) => !isClosed(item)), sort);
  const items = showHistory ? activeItems : [...activeItems, ...retainedCasesFor(filtered)];
  const selected = items.find((i) => i.id === selectedId) || items[0];
  return (
    <main className="workspace">
      <ViewHeader title="Tracking" />
      <div className="panel workspace-surface split-surface">
        <div className="split-layout">
          <div className="list-panel tracking-list">
            <CaseListToolbar
              count={items.length}
              unit="item"
              historyLabel="Tracking history"
              showHistory={showHistory}
              onToggleHistory={toggleHistory}
              sort={sort}
              onSort={setSort}
              filters={filters}
              onFilter={setFilters}
              items={showHistory ? resolved : all}
            />
            <div className="relative flow-root" ref={listRef}>
              {items.length ? (
                items.map((item) => {
                  const pickup = item.tracking?.stage === 'Ready for pickup';
                  const checked = isClosed(item);
                  const { Icon } = trackingPresentation(item);
                  return (
                    <div
                      key={item.id}
                      className={`tracking-row ${selected?.id === item.id ? 'selected' : ''}`}
                      data-case-checked={checked}
                    >
                      <button
                        type="button"
                        className="tracking-select"
                        onClick={() => navigate('tracking', item.id)}
                        aria-pressed={selected?.id === item.id}
                      >
                        <span className="tracking-icon">
                          <Icon size={21} aria-hidden="true" />
                        </span>
                        <div className="tracking-row-body">
                          <div className="tracking-row-meta flex items-center justify-between gap-row">
                            <h3 className={checked ? 'text-muted' : undefined}>{item.title}</h3>
                            <small>{relative(item.updatedAt)}</small>
                          </div>
                          <p>
                            {item.who}
                            {item.context && ` · ${item.context}`}
                          </p>
                          <ProjectTags caseId={item.id} />
                          <div className="tracking-row-meta flex items-center justify-between gap-row">
                            <TrackingStatus item={item} />
                            {item.tracking?.deadline && !checked && (
                              <small>
                                {pickup ? 'Collect by' : 'Expected'} {shortDate(item.tracking.deadline)}
                              </small>
                            )}
                          </div>
                          <Stages item={item} />
                        </div>
                      </button>
                      <CheckBox
                        expanded
                        checked={checked}
                        className="mx-[13px] mt-[18px]"
                        label={
                          checked
                            ? `Reopen ${item.title}`
                            : `Mark ${item.title} ${pickup ? 'collected' : 'resolved'}`
                        }
                        onChange={() => toggleCase(item)}
                      />
                    </div>
                  );
                })
              ) : (
                <Empty
                  title={
                    filters.query || filters.source
                      ? 'No matching tracking items'
                      : showHistory
                        ? 'No resolved tracking'
                        : 'No tracking items'
                  }
                />
              )}
            </div>
          </div>
          {selected ? (
            <TrackingDetail item={selected} key={selected.id} onToggle={() => toggleCase(selected)} />
          ) : (
            <div className="panel detail-panel">
              <Empty title="Select a tracking item" />
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
