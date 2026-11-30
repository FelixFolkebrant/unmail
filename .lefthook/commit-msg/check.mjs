#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const verbs = new Set(
  `Add Adjust Allow Apply Build Bump Cache Change Check Clarify Clean Configure Consolidate Correct Create
  Delete Disable Document Drop Enable Enforce Exclude Expand Extract Fix Handle Harden Hide Ignore Implement
  Improve Include Initialize Introduce Limit Make Merge Migrate Move Optimize Pin Prevent Refactor Release
  Remove Rename Replace Require Resolve Restore Restrict Revert Run Set Show Simplify Split Standardize Stop
  Support Test Track Update Upgrade Use Validate Verify`.split(/\s+/),
);
const message = execFileSync('git', ['stripspace', '--strip-comments'], {
  input: readFileSync(process.argv[2]),
  encoding: 'utf8',
});
const subject = message.split('\n', 1)[0].replace(/^(?:(?:amend|fixup|squash)! )+/, '');
const title = subject.replace(/ \(#[1-9]\d*\)$/, '');
const [, verb] = /^([A-Z][a-z]+) \S/.exec(title) ?? [];
const generatedRevert = /^Revert ".+"$/.test(title);

if (!verbs.has(verb) || (!generatedRevert && /\(#|(?:^|\s)#\d/.test(title))) {
  console.error('Start the commit title with an imperative verb such as Add, Fix, or Update.');
  console.error('When applicable, end it with an issue number like: Add profile editing (#142)');
  process.exitCode = 1;
}
