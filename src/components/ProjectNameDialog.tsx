import { useState } from 'react';
import type { Project } from '../../shared/types';
import { ignoreError, useStore } from '../lib/store';
import { projectPath } from './ProjectTags';
import { Button, Modal } from './ui';

export function ProjectNameDialog({
  accountId,
  project,
  onClose,
  onSaved,
}: {
  accountId: string;
  project?: Project;
  onClose: () => void;
  onSaved?: (project: Project) => void;
}) {
  const { mutate } = useStore();
  const [name, setName] = useState(project?.name || '');
  const [busy, setBusy] = useState(false);
  const title = project ? 'Rename project' : 'New project';
  const save = async () => {
    setBusy(true);
    try {
      const result = await mutate<Project>(
        projectPath(accountId, project?.id),
        { name },
        project ? 'PATCH' : 'POST',
      );
      onSaved?.(result);
      onClose();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={title} onClose={onClose}>
      <form
        className="grid gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void save().catch(ignoreError);
        }}
      >
        <label className="grid gap-1">
          Project name
          <input required maxLength={100} value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <Button
          type="submit"
          variant="primary"
          className="justify-self-start"
          busy={busy}
          disabled={!name.trim()}
        >
          {project ? 'Save name' : 'Create project'}
        </Button>
      </form>
    </Modal>
  );
}
