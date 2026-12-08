// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../tools/oracle/fetch.mjs', import.meta.url));

const dir = mkdtempSync(join(tmpdir(), 'c64-oracle-'));
const upstream = join(dir, 'upstream');
const lockDir = join(dir, 'lock');
const badLockDir = join(dir, 'bad-lock');
const cache = join(dir, 'cache');

const FILES: Record<string, string> = {
  'VCCore/CMakeLists.txt': 'flags -Wall -Werror\n',
  'VCCore/a.txt': 'a\n',
};

const PATCH = [
  'diff --git a/VCCore/CMakeLists.txt b/VCCore/CMakeLists.txt',
  'index 0000000..1111111 100644',
  '--- a/VCCore/CMakeLists.txt',
  '+++ b/VCCore/CMakeLists.txt',
  '@@ -1 +1 @@',
  '-flags -Wall -Werror',
  '+flags -Wall',
  '',
].join('\n');

function sha256(bytes: Buffer | string) {
  return createHash('sha256').update(bytes).digest('hex');
}

function git(cwd: string, ...args: string[]) {
  const result = spawnSync('git', ['-c', 'user.name=test', '-c', 'user.email=test@example.invalid', ...args], {
    cwd,
    encoding: 'utf8',
  });
  expect(result.status, result.stderr).toBe(0);
  return result.stdout.trim();
}

let commit = '';

function writeLock(folder: string, fields: Record<string, unknown>) {
  mkdirSync(join(folder, 'patches'), { recursive: true });
  writeFileSync(join(folder, 'patches', '0001-test.patch'), PATCH);
  const lock = join(folder, 'oracle.lock.json');
  writeFileSync(lock, JSON.stringify(fields));
  return lock;
}

function run(lock: string, ...extra: string[]) {
  return spawnSync(
    process.execPath,
    [SCRIPT, '--lock', lock, '--cache', cache, '--remote', upstream, '--no-build', ...extra],
    {
      encoding: 'utf8',
    },
  );
}

let goodLock = '';
let sha = '';

beforeAll(() => {
  mkdirSync(join(upstream, 'VCCore'), { recursive: true });
  for (const [name, text] of Object.entries(FILES)) writeFileSync(join(upstream, name), text);
  git(dir, 'init', upstream);
  git(upstream, 'add', '-A');
  git(upstream, 'commit', '-m', 'upstream');
  commit = git(upstream, 'rev-parse', 'HEAD');
  const total = createHash('sha256');
  for (const name of Object.keys(FILES).sort()) total.update(`${sha256(FILES[name] ?? '')}  ${name}\n`);
  sha = total.digest('hex');
  goodLock = writeLock(lockDir, {
    repository: 'test/upstream',
    version: '1.0',
    commit,
    path: 'VCCore',
    files: Object.keys(FILES).length,
    sha256: sha,
  });
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('tools/oracle/fetch.mjs', () => {
  it('fetches the pinned commit, checks it and applies the patches', () => {
    const result = run(goodLock);
    expect(result.stderr).toContain('oracle:');
    expect(result.status).toBe(0);
    expect(result.stdout).toBe('');
    expect(readFileSync(join(cache, 'vc64', 'VCCore', 'CMakeLists.txt'), 'utf8')).toBe('flags -Wall\n');
  });

  it('can run again over the same checkout', () => {
    const result = run(goodLock);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe('');
    expect(readFileSync(join(cache, 'vc64', 'VCCore', 'CMakeLists.txt'), 'utf8')).toBe('flags -Wall\n');
  });

  it('exits 1 and names both hashes when the manifest hash differs', () => {
    const other = '0'.repeat(64);
    const lock = writeLock(badLockDir, {
      repository: 'test/upstream',
      version: '1.0',
      commit,
      path: 'VCCore',
      files: Object.keys(FILES).length,
      sha256: other,
    });
    const result = run(lock);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain(other);
    expect(result.stderr).toContain(sha);
  });

  it('exits 2 when the commit is not 40 hexadecimal digits', () => {
    const lock = writeLock(badLockDir, {
      repository: 'test/upstream',
      version: '1.0',
      commit: 'main',
      path: 'VCCore',
      files: 2,
      sha256: sha,
    });
    const result = run(lock);
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('commit');
  });

  it('exits 2 when --remote names a missing folder', () => {
    const result = spawnSync(
      process.execPath,
      [SCRIPT, '--lock', goodLock, '--cache', cache, '--remote', join(dir, 'missing'), '--no-build'],
      { encoding: 'utf8' },
    );
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
  });

  it('exits 2 on an unknown option', () => {
    const result = spawnSync(process.execPath, [SCRIPT, '--bogus'], { encoding: 'utf8' });
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
  });
});
