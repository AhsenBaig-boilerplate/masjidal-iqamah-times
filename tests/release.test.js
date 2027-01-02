import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readChangelog } from '../scripts/changelog.js';

const read = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

test('the version has a number and notes in the changelog', () => {
  const version = read('VERSION').trim();
  assert.match(version, /^\d+\.\d+\.\d+$/);
  const entry = readChangelog(read('CHANGELOG.md')).find(e => e.version === version);
  assert.ok(entry?.date && entry.notes.length, `add "## ${version} (date)" and its changes to CHANGELOG.md`);
});

test('the changelog is read per version, and a wrong heading is refused', () => {
  const log = readChangelog('# C\n\nIntro\n\n- not a note\n\n## Unreleased\n\n- Soon\n\n## 1.1.0 (May 1, 2027)\n\n- **A:** one\n- two\n');
  assert.deepEqual(log, [{ version: 'Unreleased', date: '', notes: ['Soon'] }, { version: '1.1.0', date: 'May 1, 2027', notes: ['**A:** one', 'two'] }]);
  assert.throws(() => readChangelog('## next'));
});
