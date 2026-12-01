import { ChevronDown, ChevronRight, Link2, Paperclip, RotateCcw, Search } from 'lucide-react';
import { Fragment, useState } from 'react';
import { type Case, type Category, categories, categoryLabels, type Mail } from '../../shared/types';
import { OriginalEmails } from '../components/CaseActions';
import { ProjectTags } from '../components/ProjectTags';
import { SenderAvatar } from '../components/SenderAvatar';
import { Button, Empty, Modal, ViewHeader } from '../components/ui';
import { fullTime, relative } from '../lib/format';
import { ignoreError, useStore } from '../lib/store';

type Group = { key: string; label: string; messages: Mail[] };

function dateGroup(value: string, now: Date): { key: string; label: string } {
  const date = new Date(value);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  const week = new Date(today);
  week.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const month = new Date(today.getFullYear(), today.getMonth(), 1);
  if (day.getTime() === today.getTime()) return { key: 'today', label: 'Today' };
  if (day.getTime() === yesterday.getTime()) return { key: 'yesterday', label: 'Yesterday' };
  if (day >= week && day < today) return { key: 'week', label: 'This week' };
  if (day >= month && day < today) return { key: 'month', label: 'This month' };
  return {
    key: `${date.getFullYear()}-${date.getMonth()}`,
    label: date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }),
  };
}

export function AllMail() {
  const { data, patch, mutate, notify, selectedId, navigate } = useStore();
  const [query, setQuery] = useState('');
  const [selectedCategories, setSelectedCategories] = useState<string[]>([]);
  const [sender, setSender] = useState('');
  const [dateFilter, setDateFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [attachment, setAttachment] = useState('all');
  const [direction, setDirection] = useState('all');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState('newest');
  const [groupBy, setGroupBy] = useState('none');
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [original, setOriginal] = useState<Case | null>(null);
  const [mergesOpen, setMergesOpen] = useState(false);
  const mapping = new Map(data?.associations.map((a) => [a.threadId, a.caseId]));
  const cases = new Map(data?.cases.map((c) => [c.id, c]));
  const itemFor = (message: Mail) => cases.get(mapping.get(message.threadId) || '');
  const requiredItemFor = (message: Mail) => {
    const item = itemFor(message);
    if (!item) throw new Error('Mail has no associated case');
    return item;
  };
  const categoryFor = (item: Case) => (item.status === 'uncertain' ? 'uncertain' : item.category);
  const categoryOrder = [...categories, 'uncertain'];
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const messages = (data?.messages || [])
    .filter((m) => {
      const item = itemFor(m);
      if (!item || (selectedId && item.id !== selectedId)) return false;
      const date = new Date(m.receivedAt);
      const start = new Date(today);
      if (dateFilter === '7') start.setDate(start.getDate() - 6);
      if (dateFilter === '30') start.setDate(start.getDate() - 29);
      const localDate = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      return (
        (!selectedCategories.length || selectedCategories.includes(categoryFor(item))) &&
        `${m.from} ${m.fromEmail} ${m.subject} ${m.body}`.toLowerCase().includes(query.toLowerCase()) &&
        `${m.from} ${m.fromEmail}`.toLowerCase().includes(sender.toLowerCase()) &&
        (dateFilter === 'all' || dateFilter === 'custom' || (date >= start && date <= now)) &&
        (dateFilter !== 'custom' ||
          ((!dateFrom || localDate >= dateFrom) && (!dateTo || localDate <= dateTo))) &&
        (attachment === 'all' ||
          (attachment === 'yes' ? m.attachments.length > 0 : m.attachments.length === 0)) &&
        (direction === 'all' || (direction === 'sent' ? m.outgoing : !m.outgoing)) &&
        (status === 'all' || item.status === status)
      );
    })
    .sort((a, b) => {
      if (sort === 'sender-asc' || sort === 'sender-desc') {
        const result = a.from.localeCompare(b.from, undefined, { sensitivity: 'base' });
        return (sort === 'sender-desc' ? -result : result) || b.receivedAt.localeCompare(a.receivedAt);
      }
      if (sort === 'category') {
        return (
          categoryOrder.indexOf(categoryFor(requiredItemFor(a))) -
            categoryOrder.indexOf(categoryFor(requiredItemFor(b))) || b.receivedAt.localeCompare(a.receivedAt)
        );
      }
      return sort === 'oldest'
        ? a.receivedAt.localeCompare(b.receivedAt)
        : b.receivedAt.localeCompare(a.receivedAt);
    });
  const groups: Group[] = [];
  for (const message of messages) {
    const category = categoryFor(requiredItemFor(message));
    const group =
      groupBy === 'category'
        ? {
            key: category,
            label: category === 'uncertain' ? 'Needs a category' : categoryLabels[category as Category],
          }
        : groupBy === 'date'
          ? dateGroup(message.receivedAt, now)
          : { key: 'all', label: 'All mail' };
    let target = groups.find((entry) => entry.key === group.key);
    if (!target) {
      target = { ...group, messages: [] };
      groups.push(target);
    }
    target.messages.push(message);
  }
  if (groupBy === 'category')
    groups.sort((a, b) => categoryOrder.indexOf(a.key) - categoryOrder.indexOf(b.key));
  if (groupBy === 'date')
    groups.sort((a, b) => {
      const latest = (group: Group) =>
        Math.max(...group.messages.map((message) => new Date(message.receivedAt).getTime()));
      return (sort === 'oldest' ? 1 : -1) * (latest(a) - latest(b));
    });
  const hasFilters = Boolean(
    query ||
      selectedCategories.length ||
      sender ||
      dateFilter !== 'all' ||
      attachment !== 'all' ||
      direction !== 'all' ||
      status !== 'all',
  );
  function clearFilters() {
    setQuery('');
    setSelectedCategories([]);
    setSender('');
    setDateFilter('all');
    setDateFrom('');
    setDateTo('');
    setAttachment('all');
    setDirection('all');
    setStatus('all');
  }
  const activeMerges =
    data?.merges.filter((m) => !m.undone).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) || [];
  return (
    <main className="workspace">
      <ViewHeader
        title="All mail"
        count={`${messages.length} ${messages.length === 1 ? 'message' : 'messages'}`}
      />
      <div className="panel workspace-surface mail-surface">
        <div className="mail-filters">
          <label className="mail-search">
            <Search size={17} />
            <input
              aria-label="Search all mail"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search mail…"
            />
          </label>
          <details className="mail-controls">
            <summary>Filter, sort &amp; group{hasFilters ? ' •' : ''}</summary>
            <div className="mail-control-options">
              <details className="mail-category-filter">
                <summary>
                  Categories{selectedCategories.length > 0 ? ` (${selectedCategories.length})` : ''}
                </summary>
                <div className="mail-category-options">
                  {[...categories, 'uncertain'].map((category) => (
                    <label key={category}>
                      <input
                        type="checkbox"
                        checked={selectedCategories.includes(category)}
                        onChange={(event) =>
                          setSelectedCategories(
                            event.target.checked
                              ? [...selectedCategories, category]
                              : selectedCategories.filter((value) => value !== category),
                          )
                        }
                      />
                      {category === 'uncertain' ? 'Needs a category' : categoryLabels[category as Category]}
                    </label>
                  ))}
                </div>
              </details>
              <select
                aria-label="Filter by date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
              >
                <option value="all">Any date</option>
                <option value="today">Today</option>
                <option value="7">Last 7 days</option>
                <option value="30">Last 30 days</option>
                <option value="custom">Custom range</option>
              </select>
              {dateFilter === 'custom' && (
                <>
                  <label>
                    From{' '}
                    <input
                      aria-label="From date"
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                    />
                  </label>
                  <label>
                    To{' '}
                    <input
                      aria-label="To date"
                      type="date"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                    />
                  </label>
                </>
              )}
              <select
                aria-label="Filter by attachment"
                value={attachment}
                onChange={(e) => setAttachment(e.target.value)}
              >
                <option value="all">Any attachment</option>
                <option value="yes">Has attachments</option>
                <option value="no">No attachments</option>
              </select>
              <input
                aria-label="Filter by sender"
                placeholder="Sender name or email"
                value={sender}
                onChange={(e) => setSender(e.target.value)}
              />
              <select
                aria-label="Filter by direction"
                value={direction}
                onChange={(e) => setDirection(e.target.value)}
              >
                <option value="all">All mail</option>
                <option value="received">Received</option>
                <option value="sent">Sent</option>
              </select>
              <select
                aria-label="Filter by status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
              >
                <option value="all">All statuses</option>
                {['unseen', 'seen', 'open', 'waiting', 'completed', 'resolved', 'uncertain'].map((value) => (
                  <option key={value} value={value}>
                    {value[0].toUpperCase() + value.slice(1)}
                  </option>
                ))}
              </select>
              <select aria-label="Sort mail" value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
                <option value="sender-asc">Sender A–Z</option>
                <option value="sender-desc">Sender Z–A</option>
                <option value="category">Category</option>
              </select>
              <select
                aria-label="Group mail"
                value={groupBy}
                onChange={(e) => {
                  setGroupBy(e.target.value);
                  setCollapsed([]);
                }}
              >
                <option value="none">No grouping</option>
                <option value="category">Group by category</option>
                <option value="date">Group by date</option>
              </select>
              {hasFilters && (
                <Button variant="ghost" onClick={clearFilters}>
                  Clear filters
                </Button>
              )}
            </div>
          </details>
          {selectedId && (
            <Button variant="ghost" onClick={() => navigate('mail')}>
              Show all mail
            </Button>
          )}
          {activeMerges.length > 0 && (
            <Button onClick={() => setMergesOpen(true)}>
              <Link2 size={15} />
              Merge history
            </Button>
          )}
        </div>

        <div className="mail-list">
          {messages.length ? (
            <table>
              <thead>
                <tr>
                  <th>From</th>
                  <th>Message</th>
                  <th>Category</th>
                  <th>Received</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((group) => (
                  <Fragment key={group.key}>
                    {groupBy !== 'none' && (
                      <tr className="mail-group">
                        <td colSpan={4}>
                          <button
                            type="button"
                            aria-expanded={!collapsed.includes(group.key)}
                            onClick={() =>
                              setCollapsed(
                                collapsed.includes(group.key)
                                  ? collapsed.filter((key) => key !== group.key)
                                  : [...collapsed, group.key],
                              )
                            }
                          >
                            {collapsed.includes(group.key) ? (
                              <ChevronRight size={15} />
                            ) : (
                              <ChevronDown size={15} />
                            )}
                            {group.label} <span>({group.messages.length})</span>
                          </button>
                        </td>
                      </tr>
                    )}
                    {!collapsed.includes(group.key) &&
                      group.messages.map((message) => {
                        const item = cases.get(mapping.get(message.threadId) || '');
                        if (!item) return null;
                        return (
                          <tr key={message.id}>
                            <td>
                              <button type="button" className="mail-from" onClick={() => setOriginal(item)}>
                                <SenderAvatar name={message.from} email={message.fromEmail} />
                                <span>{message.outgoing ? 'You' : message.from}</span>
                              </button>
                            </td>
                            <td>
                              <button
                                type="button"
                                className="mail-preview"
                                onClick={() => setOriginal(item)}
                              >
                                <strong>
                                  {message.subject}{' '}
                                  {message.attachments.length > 0 && (
                                    <Paperclip size={13} aria-label="Has attachments" />
                                  )}
                                </strong>
                                <span>{message.snippet}</span>
                              </button>
                              <ProjectTags caseId={item.id} />
                            </td>
                            <td>
                              <select
                                aria-label={`Category for ${message.subject}`}
                                className={`category-select category-${item.category} ${item.status === 'uncertain' ? 'uncertain' : ''}`}
                                value={item.status === 'uncertain' ? 'uncertain' : item.category}
                                onChange={(e) =>
                                  void patch(
                                    item,
                                    { category: e.target.value as Category },
                                    `Moved to ${categoryLabels[e.target.value as Category]}`,
                                  ).catch(ignoreError)
                                }
                              >
                                {item.status === 'uncertain' && (
                                  <option value="uncertain" disabled>
                                    Uncertain
                                  </option>
                                )}
                                {categories.map((c) => (
                                  <option key={c} value={c}>
                                    {categoryLabels[c]}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td title={fullTime(message.receivedAt)}>{relative(message.receivedAt)}</td>
                          </tr>
                        );
                      })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty title="No matching mail" />
          )}
        </div>
      </div>
      {original && <OriginalEmails item={original} onClose={() => setOriginal(null)} />}
      {mergesOpen && (
        <Modal title="Merge history" onClose={() => setMergesOpen(false)}>
          {activeMerges.length ? (
            activeMerges.map((merge, index) => (
              <div className="merge-history-item" key={merge.id}>
                <div>
                  <strong>{merge.sourceTitle}</strong>
                  <p className="text-caption text-muted">{fullTime(merge.createdAt)}</p>
                </div>
                <Button
                  disabled={index !== 0}
                  onClick={() =>
                    void mutate(`/merges/${merge.id}/undo`, {})
                      .then(() => notify('Merge undone'))
                      .catch(ignoreError)
                  }
                >
                  <RotateCcw size={15} />
                  Undo merge
                </Button>
              </div>
            ))
          ) : (
            <Empty title="No active merges" />
          )}
        </Modal>
      )}
    </main>
  );
}
