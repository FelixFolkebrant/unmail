import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cn } from '../src/lib/classes.ts';

test('named type styles compose with the theme palette', () => {
  assert.equal(cn('text-caption', { 'text-muted': true }), 'text-caption text-muted');
  assert.equal(
    cn('text-control leading-control text-ink', 'text-[12px] text-paper'),
    'leading-control text-[12px] text-paper',
  );
});

test('caller utilities replace conflicting defaults at the same breakpoint', () => {
  assert.equal(
    cn('gap-row compact:gap-row rounded-control', 'gap-2 compact:gap-3 rounded-none'),
    'gap-2 compact:gap-3 rounded-none',
  );
  assert.equal(cn('gap-row', 'compact:gap-3'), 'gap-row compact:gap-3');
});
