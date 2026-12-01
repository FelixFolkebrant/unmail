import { randomUUID } from 'node:crypto';
import type { Express } from 'express';
import { z } from 'zod';
import { type Drive, driveId, drivePath, driveResourceId } from '../providers/drive.ts';
import type { RouteContext } from './context.ts';

const projectName = z.object({ name: z.string().trim().min(1).max(100) });
const projectUpdate = projectName.partial().extend({ outreachEnabled: z.boolean().optional() }).strict();
const projectsPath = '/api/accounts/:accountId/projects';

export function projectInAccount(store: RouteContext['store'], accountId: string, projectId: string) {
  const project = store.project(accountId, projectId);
  if (!project) throw new Error('Project not found in this mailbox.');
  return project;
}

export function requireDrive(account: ReturnType<RouteContext['selected']>) {
  if (!account.driveConnected) throw new Error('Connect Google Drive in Projects first.');
}

export function registerProjectsRoutes(app: Express, context: RouteContext, drive: Drive) {
  const { store, selected, getCase } = context;
  app.post(projectsPath, (req, res) => {
    const account = selected(req.params.accountId);
    const { name } = projectName.parse(req.body);
    const project = { id: randomUUID(), accountId: account.id, name, folders: [], threadIds: [] };
    store.saveProject(project);
    res.status(201).json(project);
  });
  app.patch(`${projectsPath}/:projectId`, (req, res) => {
    const { accountId, projectId } = req.params;
    const project = projectInAccount(store, accountId, projectId);
    const next = { ...project, ...projectUpdate.parse(req.body) };
    store.saveProject(next);
    res.json(next);
  });
  app.put(`${projectsPath}/:projectId/membership`, (req, res) => {
    const { accountId, projectId } = req.params;
    const project = projectInAccount(store, accountId, projectId);
    const { caseId, included } = z.object({ caseId: z.string(), included: z.boolean() }).parse(req.body);
    const item = getCase(caseId);
    if (item.accountId !== accountId) throw new Error('Choose an item in this mailbox.');
    const threads = new Set(
      store
        .associations(accountId)
        .filter((entry) => entry.caseId === item.id)
        .map((entry) => entry.threadId),
    );
    if (!threads.size) throw new Error('No mail thread is available for this item.');
    const threadIds = included
      ? [...new Set([...project.threadIds, ...threads])]
      : project.threadIds.filter((thread) => !threads.has(thread));
    store.saveProject({ ...project, threadIds });
    res.json({ ok: true });
  });
  for (const route of ['drive-links', 'folders']) {
    app.post(`${projectsPath}/:projectId/${route}`, async (req, res) => {
      const { accountId, projectId } = req.params;
      requireDrive(selected(accountId));
      projectInAccount(store, accountId, projectId);
      const { link } = z.object({ link: z.string().trim().min(1).max(2048) }).parse(req.body);
      const { id, name, folder, attachable } = await drive.entry(accountId, driveResourceId(link));
      if (!folder && route === 'folders') throw new Error('Choose a Google Drive folder.');
      const project = projectInAccount(store, accountId, projectId);
      const next = folder
        ? { ...project, folders: [...project.folders.filter((item) => item.id !== id), { id, name }] }
        : {
            ...project,
            files: [...(project.files || []).filter((item) => item.id !== id), { id, name, attachable }],
          };
      store.saveProject(next);
      res.json(next);
    });
  }
  for (const collection of ['folders', 'files'] as const) {
    app.delete(`${projectsPath}/:projectId/${collection}/:driveId`, (req, res) => {
      const { accountId, projectId, driveId } = req.params;
      const project = projectInAccount(store, accountId, projectId);
      const next = {
        ...project,
        [collection]: (project[collection] || []).filter((item) => item.id !== driveId),
      };
      store.saveProject(next);
      res.json(next);
    });
  }
  app.get(`${projectsPath}/:projectId/folders/:folderId/files`, async (req, res) => {
    const { accountId, projectId, folderId } = req.params;
    requireDrive(selected(accountId));
    const project = projectInAccount(store, accountId, projectId);
    if (!project.folders.some((folder) => folder.id === folderId))
      throw new Error('Link this Drive folder first.');
    const path = drivePath.parse(z.string().optional().parse(req.query.path)?.split('/') || []);
    const pageToken = z.string().max(2048).optional().parse(req.query.pageToken);
    res.json(await drive.list(accountId, driveId.parse(folderId), path, pageToken));
  });
}
