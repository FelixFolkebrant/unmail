import { ArrowUpRight, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { categoryLabels } from '../../shared/types';
import { useStore } from '../lib/store';
import { Empty, Modal } from './ui';

export function SearchDialog({ onClose }: { onClose: () => void }) {
  const { data, navigate } = useStore();
  const [query, setQuery] = useState('');
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const bodyMatches = new Set(
      data?.messages
        .filter((m) => `${m.subject} ${m.body} ${m.fromEmail}`.toLowerCase().includes(q))
        .map((m) => m.threadId),
    );
    const matchedCases = new Set(
      data?.associations.filter((a) => bodyMatches.has(a.threadId)).map((a) => a.caseId),
    );
    return (
      data?.cases
        .filter(
          (c) =>
            !q ||
            `${c.title} ${c.summary} ${c.who} ${c.email} ${c.notes.map((n) => n.text).join(' ')} ${c.identifiers.map((i) => i.value).join(' ')}`
              .toLowerCase()
              .includes(q) ||
            matchedCases.has(c.id),
        )
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 20) || []
    );
  }, [query, data]);
  return (
    <Modal title="Search mail" onClose={onClose} className="search-modal">
      <label className="search-dialog-input">
        <Search size={19} />
        <input
          autoFocus
          aria-label="Search messages and cases"
          placeholder="Search messages and cases…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className="search-results">
        {results.length ? (
          results.map((c) => (
            <button
              type="button"
              key={c.id}
              onClick={() => {
                navigate(
                  c.category === 'unimportant' || c.status === 'uncertain' ? 'mail' : c.category,
                  c.id,
                );
                onClose();
              }}
            >
              <div>
                <strong>{c.title}</strong>
                <p>
                  {c.who} · {categoryLabels[c.category]}
                  {['completed', 'resolved'].includes(c.status) ? ' · Closed' : ''}
                </p>
              </div>
              <ArrowUpRight size={17} />
            </button>
          ))
        ) : (
          <Empty title="No matching mail" />
        )}
      </div>
    </Modal>
  );
}
