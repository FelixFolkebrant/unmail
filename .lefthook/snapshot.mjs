import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function run(command, args, options) {
  execFileSync(command, args, { stdio: 'inherit', ...options });
}

export function withSnapshot(check) {
  const directory = mkdtempSync(join(tmpdir(), 'unmail-hook-'));
  try {
    check(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
