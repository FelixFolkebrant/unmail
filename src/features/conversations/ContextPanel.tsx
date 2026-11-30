import { ArrowUp, ChevronDown, ChevronUp, FileText, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import type { Case } from '../../../shared/types';
import { SenderAvatar } from '../../components/SenderAvatar';
import { Button, IconButton, Tabs } from '../../components/ui';
import { ignoreError, useStore } from '../../lib/store';

export function ContextPanel({
  item,
  onClose,
  uploadRef,
}: {
  item: Case;
  onClose: () => void;
  uploadRef: React.RefObject<HTMLInputElement | null>;
}) {
  const { mutate } = useStore();
  const [tab, setTab] = useState('context');
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState('');
  const [filesOpen, setFilesOpen] = useState(true);
  const [busy, setBusy] = useState(false);
  const [question, setQuestion] = useState('');
  const [chat, setChat] = useState<{ id: string; role: string; text: string }[]>([]);
  const addNote = async () => {
    if (!note.trim()) return;
    setBusy(true);
    try {
      await mutate(`/cases/${item.id}/notes`, { text: note });
      setNote('');
      setAdding(false);
    } finally {
      setBusy(false);
    }
  };
  const ask = async () => {
    if (!question.trim()) return;
    const text = question;
    setQuestion('');
    setChat((c) => [...c, { id: crypto.randomUUID(), role: 'you', text }]);
    setBusy(true);
    try {
      const result = await mutate<{ text: string }>(`/cases/${item.id}/ai`, {
        instruction: text,
        question: true,
      });
      setChat((c) => [...c, { id: crypto.randomUUID(), role: 'ai', text: result.text }]);
    } finally {
      setBusy(false);
    }
  };
  return (
    <aside className="conversation-context">
      <div className="context-tabs">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'context', label: 'Context' },
            { id: 'ai', label: '✧  AI chat' },
          ]}
        />
        <IconButton label="Close context" className="context-close" onClick={onClose}>
          <X size={18} />
        </IconButton>
      </div>
      {tab === 'context' ? (
        <div className="context-body">
          <SenderAvatar name={item.who} email={item.email} className="contact-avatar" />
          <h3 className="contact-name">{item.who}</h3>
          <section className="related-context">
            <p className="muted">Related context</p>
            <h3>{item.source || item.kind}</h3>
            <p>{item.context || item.summary}</p>
          </section>
          <section className="notes-section">
            <div className="row-between">
              <h3>My notes</h3>
              <Button variant="ghost" className="text-link" onClick={() => setAdding(true)}>
                <Plus size={13} />
                Add
              </Button>
            </div>
            {item.notes.length ? (
              <div className="notes">
                {item.notes.map((n) => (
                  <div className="note" key={n.id}>
                    <p>{n.text}</p>
                    <IconButton
                      label="Delete note"
                      onClick={() =>
                        void mutate(`/cases/${item.id}/notes/${n.id}`, undefined, 'DELETE').catch(ignoreError)
                      }
                    >
                      <Trash2 size={13} />
                    </IconButton>
                  </div>
                ))}
              </div>
            ) : (
              !adding && <p className="muted no-notes">No notes yet</p>
            )}
            {adding ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void addNote().catch(ignoreError);
                }}
              >
                <textarea
                  autoFocus
                  aria-label="Note"
                  placeholder="Add a note…"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={2}
                />
                <div className="row-between">
                  <Button variant="ghost" onClick={() => setAdding(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" busy={busy} disabled={!note.trim()}>
                    Save
                  </Button>
                </div>
              </form>
            ) : (
              <button type="button" className="add-note" onClick={() => setAdding(true)}>
                Add a note…
              </button>
            )}
          </section>
          <section className="documents-section">
            <button
              type="button"
              className="row-between section-toggle"
              onClick={() => setFilesOpen((v) => !v)}
              aria-expanded={filesOpen}
            >
              <h3>Files & documents</h3>
              {filesOpen ? <ChevronDown size={16} /> : <ChevronUp size={16} />}
            </button>
            {filesOpen && (
              <>
                {item.documents.length ? (
                  item.documents.map((doc) => (
                    <div className="document" key={doc.id}>
                      <a href={`/api/cases/${item.id}/documents/${doc.id}`} download>
                        <FileText size={16} />
                        <span>{doc.name}</span>
                      </a>
                      <IconButton
                        label={`Remove ${doc.name}`}
                        onClick={() =>
                          void mutate(`/cases/${item.id}/documents/${doc.id}`, undefined, 'DELETE').catch(
                            ignoreError,
                          )
                        }
                      >
                        <X size={13} />
                      </IconButton>
                    </div>
                  ))
                ) : (
                  <p className="muted no-files">No files attached</p>
                )}
                <Button variant="ghost" className="text-link" onClick={() => uploadRef.current?.click()}>
                  <Plus size={13} />
                  Upload document
                </Button>
              </>
            )}
          </section>
        </div>
      ) : (
        <div className="chat-panel">
          <div className="chat-messages">
            {chat.length ? (
              chat.map((m) => (
                <div key={m.id} className={`chat-message ${m.role}`}>
                  <small>{m.role === 'you' ? 'You' : 'Unmail'}</small>
                  <p>{m.text}</p>
                </div>
              ))
            ) : (
              <div className="chat-start">
                <Sparkles size={23} />
                <Button onClick={() => setQuestion('What do I need to do next?')}>
                  What do I need to do next?
                </Button>
                <Button onClick={() => setQuestion('Summarize this conversation.')}>
                  Summarize this conversation
                </Button>
              </div>
            )}
          </div>
          <form
            className="chat-input"
            onSubmit={(e) => {
              e.preventDefault();
              void ask().catch(ignoreError);
            }}
          >
            <textarea
              aria-label="Ask about this conversation"
              placeholder="Ask about this conversation…"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              rows={2}
            />
            <IconButton
              label="Ask AI"
              disabled={busy || !question.trim()}
              onClick={() => void ask().catch(ignoreError)}
            >
              <ArrowUp size={18} />
            </IconButton>
          </form>
        </div>
      )}
    </aside>
  );
}
