#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { run, withSnapshot } from '../snapshot.mjs';

const branchPrefix = 'refs/heads/';
const branchName = /^[a-z\d]+(?:-[a-z\d]+)*\/[a-z\d]+(?:-[a-z\d]+)*$/i;
const commits = new Set();
const updates = readFileSync(0, 'utf8').trim();

if (updates) {
  for (const update of updates.split('\n')) {
    const [localRef, commit, remoteRef] = update.split(' ');
    if (localRef === '(delete)') continue;

    for (const ref of [localRef, remoteRef]) {
      if (ref.startsWith(branchPrefix) && !branchName.test(ref.slice(branchPrefix.length))) {
        console.error(`Branch ${ref.slice(branchPrefix.length)} must follow username/short-description.`);
        process.exit(1);
      }
    }

    commits.add(commit);
  }
}

for (const commit of commits) {
  console.log(`Checking ${commit}`);
  withSnapshot((directory) => {
    const archive = join(directory, 'source.tar');
    run('git', ['archive', `--output=${archive}`, commit]);
    run('tar', ['-xf', archive, '-C', directory]);

    run('pnpm', ['install', '--frozen-lockfile', '--prefer-offline'], {
      cwd: directory,
      env: { ...process.env, CI: 'true', LEFTHOOK: '0' },
    });
    for (const script of ['check', 'build', 'test', 'test:e2e']) {
      run('pnpm', ['run', script], { cwd: directory });
    }
  });
}
