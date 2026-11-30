import { Link2, RotateCcw, Search } from 'lucide-react';
import { useState } from 'react';
import { type Case, type Category, categories, categoryLabels } from '../../shared/types';
import { OriginalEmails } from '../components/CaseActions';
import { SenderAvatar } from '../components/SenderAvatar';
import { Button, Empty, Modal, ViewHeader } from '../components/ui';
import { fullTime, relative } from '../lib/format';
import { ignoreError, useStore } from '../lib/store';

export function AllMail() {
  const { data, patch, mutate, notify, selectedId, navigate } = useStore();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [original, setOriginal] = useState<Case | null>(null);
  const [mergesOpen, setMergesOpen] = useState(false);
  const mapping = new Map(data?.associations.map((a) => [a.threadId, a.caseId]));
  const cases = new Map(data?.cases.map((c) => [c.id, c]));
  const messages =
    data?.messages
      .filter((m) => {
        const item = cases.get(mapping.get(m.threadId) || '');
        return (
          item &&
          (category === 'all' || category === 'uncertain'
            ? category !== 'uncertain' || item.status === 'uncertain'
            : item.category === category) &&
          `${m.from} ${m.subject} ${m.body}`.toLowerCase().includes(query.toLowerCase()) &&
          (!selectedId || item.id === selectedId)
        );
      })
      .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt)) || [];
  const activeMerges =
    data?.merges.filter((m) => !m.undone).sort((a, b) => b.createdAt.localeCompare(a.createdAt)) || [];
  return (
    <main className="workspace">
      <ViewHeader title="All mail" count={`${data?.messages.length || 0} messages`}>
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
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="all">All categories</option>
            <option value="uncertain">Needs a category</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {categoryLabels[c]}
              </option>
            ))}
          </select>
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
      </ViewHeader>
      <div className="panel mail-list">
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
              {messages.map((message) => {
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
                      <button type="button" className="mail-preview" onClick={() => setOriginal(item)}>
                        <strong>{message.subject}</strong>
                        <span>{message.snippet}</span>
                      </button>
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
            </tbody>
          </table>
        ) : (
          <Empty title="No matching mail" />
        )}
      </div>
      {original && <OriginalEmails item={original} onClose={() => setOriginal(null)} />}
      {mergesOpen && (
        <Modal title="Merge history" onClose={() => setMergesOpen(false)}>
          {activeMerges.length ? (
            activeMerges.map((merge, index) => (
              <div className="merge-history-item" key={merge.id}>
                <div>
                  <strong>{merge.sourceTitle}</strong>
                  <p className="muted small">{fullTime(merge.createdAt)}</p>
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
