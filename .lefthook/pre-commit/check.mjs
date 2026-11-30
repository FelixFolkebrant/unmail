#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { symlinkSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import ts from 'typescript';
import { run, withSnapshot } from '../snapshot.mjs';

const files = execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMRT', '-z'], {
  encoding: 'utf8',
})
  .split('\0')
  .filter(Boolean);

if (files.length) {
  withSnapshot((directory) => {
    run('git', ['checkout-index', '--all', `--prefix=${directory}${sep}`]);
    symlinkSync(resolve('node_modules'), join(directory, 'node_modules'), 'junction');
    run('pnpm', ['exec', 'biome', 'check', '--no-errors-on-unmatched', '--', ...files], { cwd: directory });

    if (files.some((file) => /\.[cm]?tsx?$/.test(file))) {
      checkTypes(directory);
    }
  });
}

function checkTypes(directory) {
  const formatHost = {
    getCanonicalFileName: (file) => file,
    getCurrentDirectory: () => directory,
    getNewLine: () => '\n',
  };
  const configPath = join(directory, 'tsconfig.json');
  const config = ts.getParsedCommandLineOfConfigFile(
    configPath,
    {},
    {
      ...ts.sys,
      onUnRecoverableConfigFileDiagnostic(diagnostic) {
        throw new Error(ts.formatDiagnostics([diagnostic], formatHost));
      },
    },
  );
  const staged = new Set(files.map((file) => join(directory, file)));
  const changed = config.fileNames.filter((file) => staged.has(file));
  const diagnostics = [...config.errors];

  if (changed.length && !diagnostics.length) {
    const declarations = config.fileNames.filter((file) => /\.d\.[cm]?ts$/.test(file));
    const program = ts.createProgram({
      rootNames: [...new Set([...changed, ...declarations])],
      options: config.options,
    });
    diagnostics.push(...program.getOptionsDiagnostics(), ...program.getGlobalDiagnostics());

    for (const file of changed) {
      const source = program.getSourceFile(file);
      diagnostics.push(...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source));
    }
  }

  if (diagnostics.length) {
    console.error(ts.formatDiagnosticsWithColorAndContext(diagnostics, formatHost));
    process.exitCode = 1;
  }
}
