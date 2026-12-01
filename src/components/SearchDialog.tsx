import { ArrowUpRight, Search, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import { categoryLabels } from '../../shared/types';
import { useStore } from '../lib/store';
import { Empty, IconButton, Modal } from './ui';

interface SearchContentProps {
  query: string;
  onQueryChange: (query: string) => void;
  onClose?: () => void;
  inline?: boolean;
}

function SearchContent({ query, onQueryChange, onClose, inline = false }: SearchContentProps) {
  const { data, navigate } = useStore();
  const inputRef = useRef<HTMLInputElement>(null);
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
    <div
      className={inline ? 'overview-search' : undefined}
      onKeyDown={(event) => {
        if (inline && event.key === 'Escape') {
          onQueryChange('');
          inputRef.current?.focus();
        }
      }}
    >
      <div className={inline ? 'overview-search-field' : undefined}>
        <label className="search-dialog-input">
          {inline ? (
            <img src="/icons/pantheon/search-field.svg" alt="" />
          ) : (
            <Search size={19} aria-hidden="true" />
          )}
          <input
            ref={inputRef}
            autoFocus={!inline}
            aria-label="Search messages and cases"
            placeholder="Search messages and cases…"
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
          />
        </label>
        {inline && !query && <kbd>{/Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘ K' : 'Ctrl K'}</kbd>}
        {inline && query && (
          <IconButton
            label="Clear search"
            onClick={() => {
              onQueryChange('');
              inputRef.current?.focus();
            }}
          >
            <X size={17} />
          </IconButton>
        )}
      </div>
      {(!inline || query.trim()) && (
        <section className="search-results" aria-label="Search results">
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
                  onClose?.();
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
        </section>
      )}
    </div>
  );
}

export function SearchDialog({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState('');
  return (
    <Modal title="Search mail" onClose={onClose} className="search-modal">
      <SearchContent query={query} onQueryChange={setQuery} onClose={onClose} />
    </Modal>
  );
}

export function OverviewSearch({
  query,
  onQueryChange,
}: Pick<SearchContentProps, 'query' | 'onQueryChange'>) {
  return <SearchContent inline query={query} onQueryChange={onQueryChange} />;
}
