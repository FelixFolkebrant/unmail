import { useState } from 'react';
import { type ClassificationPreview, categories, categoryLabels } from '../../shared/types';
import { api } from '../lib/api';
import { Button, Modal } from './ui';

const percentage = (score: number) => `${Number((score * 100).toFixed(2))}%`;

export function ClassificationPreviewDialog({
  caseId,
  messageId,
  onClose,
}: {
  caseId: string;
  messageId?: string;
  onClose: () => void;
}) {
  const [result, setResult] = useState<ClassificationPreview>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    setError('');
    setResult(undefined);
    try {
      setResult(
        await api<ClassificationPreview>(`/cases/${encodeURIComponent(caseId)}/classification-preview`, {
          messageId,
        }),
      );
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Classification preview failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Classification preview" onClose={onClose} className="classification-preview">
      <p className="text-muted">
        Run the current prompts on {messageId ? 'this email' : 'the latest email in this case'} without
        changing your mailbox.
      </p>
      <Button variant="primary" busy={busy} onClick={() => void run()}>
        {busy ? 'Classifying…' : result ? 'Run again' : 'Run classification'}
      </Button>
      {error && <p role="alert">{error}</p>}
      {result && (
        <div className="classification-result" aria-live="polite">
          <h3>{result.subject || '(No subject)'}</h3>
          <dl>
            <dt>Jev category</dt>
            <dd>
              {categoryLabels[result.firstPass.category]} · {percentage(result.firstPass.categoryProbability)}
            </dd>
            <dt>Needs a reply</dt>
            <dd>{percentage(result.firstPass.reply)}</dd>
            <dt>Needs an action</dt>
            <dd>{percentage(result.firstPass.action)}</dd>
            <dt>Important information</dt>
            <dd>{percentage(result.firstPass.information)}</dd>
            <dt>Second model</dt>
            <dd>{result.usedExtractionModel ? 'Ran' : 'Skipped'}</dd>
            <dt>Suggested category</dt>
            <dd>
              {categoryLabels[result.suggestedCategory]} · {percentage(result.confidence)}
            </dd>
            <dt>Case outcome</dt>
            <dd>{result.needsReview ? 'Needs review' : categoryLabels[result.resultingCategory]}</dd>
            <dt>Gmail archiving</dt>
            <dd>{result.wouldArchive ? 'Would archive inbox mail' : 'Would keep inbox mail'}</dd>
          </dl>
          <details>
            <summary>All Jev category scores</summary>
            <dl>
              {categories.map((category) => {
                const score = result.firstPass.categoryScores[category];
                return (
                  <div key={category}>
                    <dt>{categoryLabels[category]}</dt>
                    <dd>{score === undefined ? 'Unavailable' : percentage(score)}</dd>
                  </div>
                );
              })}
            </dl>
          </details>
        </div>
      )}
    </Modal>
  );
}
