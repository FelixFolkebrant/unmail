import { ArrowLeft, File, Folder } from 'lucide-react';
import { useState } from 'react';
import type { DriveDraftFile } from '../../../shared/types';
import { DriveFolderBrowser } from '../../components/DriveFolderBrowser';
import { Button, Modal } from '../../components/ui';
import { useStore } from '../../lib/store';

export function ProjectFilePicker({
  caseId,
  selectedFiles,
  busy,
  onChoose,
  onClose,
}: {
  caseId: string;
  selectedFiles: DriveDraftFile[];
  busy: boolean;
  onChoose: (file: DriveDraftFile) => void;
  onClose: () => void;
}) {
  const { data, projectsForCase } = useStore();
  const [selection, setSelection] = useState<{ projectId: string; folderId: string }>();
  const related = new Set(projectsForCase.get(caseId)?.map(({ id }) => id));
  const projects = (data?.projects || [])
    .filter(({ folders, files }) => folders.length || files?.length)
    .sort((a, b) => Number(related.has(b.id)) - Number(related.has(a.id)));
  const project = projects.find(({ id }) => id === selection?.projectId);
  const folder = project?.folders.find(({ id }) => id === selection?.folderId);
  const selectedFileIds = new Set(selectedFiles.map(({ fileId }) => fileId));
  const limitReached = selectedFiles.length >= 20;
  return (
    <Modal title="Attach from project files" onClose={onClose}>
      {project && folder ? (
        <div className="grid gap-3">
          <Button className="justify-self-start" variant="ghost" onClick={() => setSelection(undefined)}>
            <ArrowLeft size={16} /> Project files
          </Button>
          <DriveFolderBrowser
            project={project}
            folder={folder}
            busy={busy || limitReached}
            selectedFileIds={selectedFileIds}
            onChoose={onChoose}
          />
        </div>
      ) : (
        <div className="grid gap-4">
          {projects.map(({ id, name, folders, files }) => (
            <section key={id} aria-label={name}>
              <h3 className="text-muted wrap-anywhere">{name}</h3>
              <ul>
                {folders.map((folder) => (
                  <li key={folder.id}>
                    <Button
                      variant="ghost"
                      className="max-w-full justify-start text-left wrap-anywhere"
                      onClick={() => setSelection({ projectId: id, folderId: folder.id })}
                    >
                      <Folder size={16} className="shrink-0" />
                      {folder.name}
                    </Button>
                  </li>
                ))}
                {files?.map((file) => (
                  <li key={file.id}>
                    <Button
                      variant="ghost"
                      className="max-w-full justify-start text-left wrap-anywhere"
                      aria-label={`Attach ${file.name}`}
                      disabled={busy || limitReached || !file.attachable || selectedFileIds.has(file.id)}
                      onClick={() => onChoose({ projectId: id, path: [], fileId: file.id, name: file.name })}
                    >
                      <File size={16} className="shrink-0" />
                      {file.name}
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
      <p className="mt-3 text-caption text-muted">
        {limitReached
          ? 'Attachment limit reached.'
          : 'Google Docs, Sheets, Slides, and Drawings attach as PDFs.'}
      </p>
    </Modal>
  );
}
