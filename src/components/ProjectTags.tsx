import { Folder } from 'lucide-react';
import { useState } from 'react';
import { ignoreError, useStore } from '../lib/store';
import { Modal } from './ui';

export const projectPath = (accountId: string, projectId?: string) =>
  `/accounts/${encodeURIComponent(accountId)}/projects${projectId ? `/${projectId}` : ''}`;

export function ProjectTags({ caseId }: { caseId: string }) {
  const { projectsForCase } = useStore();
  const projects = projectsForCase.get(caseId);
  if (!projects?.length) return null;
  return (
    <span className="flex min-w-0 flex-wrap gap-1">
      {projects.map(({ id, name }) => (
        <span
          key={id}
          className="inline-flex max-w-full items-center gap-1 rounded-control border border-line bg-paper px-1.5 py-0.5 text-caption leading-tight text-secondary"
          title={name}
        >
          <Folder size={11} className="shrink-0" aria-hidden="true" />
          <span className="truncate">{name}</span>
        </span>
      ))}
    </span>
  );
}

export function ProjectMembershipDialog({ caseId, onClose }: { caseId: string; onClose: () => void }) {
  const { data, projectsForCase, mutate } = useStore();
  const [busy, setBusy] = useState(false);
  const projects = data?.projects || [];
  const toggle = async (projectId: string, included: boolean) => {
    if (!data) return;
    setBusy(true);
    try {
      await mutate(`${projectPath(data.account.id, projectId)}/membership`, { caseId, included }, 'PUT');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Manage projects" onClose={onClose}>
      {projects.length ? (
        <div className="grid gap-2">
          {projects.map(({ id, name }) => (
            <label key={id} className="flex items-center gap-2 wrap-anywhere">
              <input
                type="checkbox"
                checked={projectsForCase.get(caseId)?.some((project) => project.id === id) || false}
                disabled={busy}
                onChange={(event) => void toggle(id, event.target.checked).catch(ignoreError)}
              />
              {name}
            </label>
          ))}
        </div>
      ) : (
        <p className="text-muted">Use the sidebar’s New project button to create your first project.</p>
      )}
    </Modal>
  );
}
