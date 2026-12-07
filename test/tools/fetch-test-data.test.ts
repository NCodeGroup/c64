// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../tools/fetch-test-data.mjs', import.meta.url));
const CACHE = fileURLToPath(new URL('../../.cache/test-data/', import.meta.url));

const dir = mkdtempSync(join(tmpdir(), 'c64-lock-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function base() {
  return {
    repository: 'SingleStepTests/65x02',
    commit: '2f6980a2d95757486c7bee24355c360e40e2a224',
    path: '6502/v1',
    license: 'MIT',
    files: { '00.json': '0'.repeat(64) } as Record<string, string>,
  };
}

function runWithLock(caseNumber: number, name: string, set: object) {
  const lockFile = join(dir, `${caseNumber}.json`);
  writeFileSync(lockFile, JSON.stringify({ sets: { [name]: set } }));
  return spawnSync(process.execPath, [SCRIPT, name, '--lock', lockFile], { encoding: 'utf8' });
}

describe('tools/fetch-test-data.mjs refuses a malformed lock', () => {
  it.each([
    ['repository with a third segment', 1, 'refusal-check', { ...base(), repository: 'a/b/c' }, 'repository is not'],
    [
      'repository as a URL',
      2,
      'refusal-check',
      { ...base(), repository: 'https://example.com/x' },
      'repository is not',
    ],
    ['commit that is a branch name', 3, 'refusal-check', { ...base(), commit: 'main' }, 'commit is not'],
    [
      'commit in upper case',
      4,
      'refusal-check',
      { ...base(), commit: '2F6980A2D95757486C7BEE24355C360E40E2A224' },
      'commit is not',
    ],
    ['path that climbs', 5, 'refusal-check', { ...base(), path: '../etc' }, 'path is not'],
    ['path with a .. segment', 6, 'refusal-check', { ...base(), path: '6502/../v1' }, 'path is not'],
    ['absolute path', 7, 'refusal-check', { ...base(), path: '/etc' }, 'path is not'],
    [
      'file name that climbs',
      8,
      'refusal-check',
      { ...base(), files: { '../00.json': '0'.repeat(64) } },
      'is not safe',
    ],
    [
      'file name with a slash',
      9,
      'refusal-check',
      { ...base(), files: { 'a/00.json': '0'.repeat(64) } },
      'is not safe',
    ],
    ['hash too short', 10, 'refusal-check', { ...base(), files: { '00.json': '0'.repeat(63) } }, 'hash is not'],
    ['hash in upper case', 11, 'refusal-check', { ...base(), files: { '00.json': 'A'.repeat(64) } }, 'hash is not'],
    ['empty files', 12, 'refusal-check', { ...base(), files: {} }, 'files is empty'],
    ['set name with an underscore', 13, 'Bad_Name', base(), 'set name'],
  ] as [string, number, string, object, string][])(
    'exits 2 before any download for a %s',
    (_label, caseNumber, name, set, text) => {
      const result = runWithLock(caseNumber, name, set);

      expect(result.status).toBe(2);
      expect(result.stderr).toContain(text);
      expect(existsSync(join(CACHE, name))).toBe(false);
    },
  );
});
