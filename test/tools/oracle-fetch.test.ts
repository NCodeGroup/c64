// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  closeSync,
  existsSync,
  fstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../tools/oracle/fetch.mjs', import.meta.url));

/**
 * Room for each test's child process, fetch.mjs and the git it starts against a patched checkout, and for the setup's
 * git, while a full run loads the machine. On 2026-12-12 the CI workflow's build-and-test job took 5,446 ms and
 * 11,212 ms for two of the tests, past vitest's 5,000 ms default
 * (https://github.com/NCodeGroup/c64/actions/runs/48920668787).
 */
const GIT_TIMEOUT = 30_000;

// Windows makes a symbolic link only in Developer Mode or with an administrator's rights; this file's CI job runs on
// Linux.
const NO_LINKS = process.platform === 'win32';

// Where CI is true, as in the CI workflow's build-and-test job, whose ubuntu-latest runner has CMake, a test that
// cannot start CMake fails instead of skipping, as REQUIRE_TEST_DATA in test/cpu/harte-runner.ts makes a test fail
// that lacks fetched test data.
const REQUIRE_CMAKE = process.env.CI === 'true';

// The tests that configure or build a runner start CMake, so they skip where it cannot be started.
const NO_CMAKE = spawnSync('cmake', ['--version']).error !== undefined && !REQUIRE_CMAKE;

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

// The same patch against a line the file doesn't have.
const STALE_PATCH = PATCH.replace('-flags -Wall -Werror', '-flags -O2');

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

function writeLock(folder: string, fields: Record<string, unknown>, patch = PATCH) {
  mkdirSync(join(folder, 'patches'), { recursive: true });
  writeFileSync(join(folder, 'patches', '0001-test.patch'), patch);
  const lock = join(folder, 'oracle.lock.json');
  writeFileSync(lock, JSON.stringify(fields));
  return lock;
}

function run(lock: string, ...extra: string[]) {
  return runIn(cache, lock, ...extra);
}

function runIn(cacheDir: string, lock: string, ...extra: string[]) {
  return spawnSync(
    process.execPath,
    [SCRIPT, '--lock', lock, '--cache', cacheDir, '--remote', upstream, '--no-build', ...extra],
    {
      encoding: 'utf8',
    },
  );
}

// A file's text and its modification time, read through one open file.
function readWithMtime(path: string): { text: string; mtimeMs: number } {
  const fd = openSync(path, 'r');
  try {
    return { text: readFileSync(fd, 'utf8'), mtimeMs: fstatSync(fd).mtimeMs };
  } finally {
    closeSync(fd);
  }
}

// A modification time well before any run of the tests.
const OLD = new Date('2001-01-01T00:00:00Z');

// The environment with an empty PATH, so that git and cmake can't be started.
function noPath(): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (name.toUpperCase() !== 'PATH') env[name] = value;
  }
  return { ...env, PATH: '' };
}

let goodLock = '';
let sha = '';

// A cache folder named `name` with the runner fetch.mjs builds, unless `runner` is false, and the stamp that matches
// goodLock, unless `stamp` is false.
function stampedCache(name: string, { runner = true, stamp = true } = {}): string {
  const folder = join(dir, name);
  mkdirSync(join(folder, 'build', 'bin'), { recursive: true });
  if (runner) writeFileSync(join(folder, 'build', 'bin', process.platform === 'win32' ? 'oracle.exe' : 'oracle'), '');
  if (stamp) {
    // fetch.mjs's fingerprint: the lock, then each patch's name, a NUL and its bytes; the lock's folder has no src/.
    const hash = createHash('sha256').update(readFileSync(goodLock));
    hash.update('0001-test.patch\0');
    hash.update(readFileSync(join(lockDir, 'patches', '0001-test.patch')));
    writeFileSync(join(folder, 'stamp.json'), JSON.stringify({ fingerprint: hash.digest('hex'), commit }));
  }
  return folder;
}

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
}, GIT_TIMEOUT);

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('tools/oracle/fetch.mjs', { timeout: GIT_TIMEOUT }, () => {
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

  it('leaves a patched checkout alone while the lock and the patches are unchanged', () => {
    const own = join(dir, 'kept-cache');
    const patched = join(own, 'vc64', 'VCCore', 'CMakeLists.txt');
    expect(runIn(own, goodLock).status).toBe(0);
    expect(existsSync(join(own, 'patched.json'))).toBe(true);
    utimesSync(patched, OLD, OLD);
    const result = runIn(own, goodLock);
    expect(result.status, result.stderr).toBe(0);
    const { text, mtimeMs } = readWithMtime(patched);
    expect(mtimeMs).toBe(OLD.getTime());
    expect(text).toBe('flags -Wall\n');
  });

  it('resets and applies the patches again after a patch file changes', () => {
    const own = join(dir, 'changed-cache');
    const patched = join(own, 'vc64', 'VCCore', 'CMakeLists.txt');
    expect(runIn(own, goodLock).status).toBe(0);
    utimesSync(patched, OLD, OLD);
    // The same change with another index line: other bytes, the same result.
    const lock = writeLock(
      join(dir, 'changed-lock'),
      JSON.parse(readFileSync(goodLock, 'utf8')),
      PATCH.replace('0000000..1111111', '0000000..2222222'),
    );
    const result = runIn(own, lock);
    expect(result.status, result.stderr).toBe(0);
    const { text, mtimeMs } = readWithMtime(patched);
    expect(mtimeMs).toBeGreaterThan(OLD.getTime());
    expect(text).toBe('flags -Wall\n');
  });

  it('resets and applies the patches again with --force', () => {
    const own = join(dir, 'forced-cache');
    const patched = join(own, 'vc64', 'VCCore', 'CMakeLists.txt');
    expect(runIn(own, goodLock).status).toBe(0);
    utimesSync(patched, OLD, OLD);
    const result = runIn(own, goodLock, '--force');
    expect(result.status, result.stderr).toBe(0);
    const { text, mtimeMs } = readWithMtime(patched);
    expect(mtimeMs).toBeGreaterThan(OLD.getTime());
    expect(text).toBe('flags -Wall\n');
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

  it('exits 2 when --remote names a file', () => {
    const file = join(dir, 'remote-file');
    writeFileSync(file, '');
    const result = spawnSync(
      process.execPath,
      [SCRIPT, '--lock', goodLock, '--cache', cache, '--remote', file, '--no-build'],
      { encoding: 'utf8' },
    );
    expect(result.status).toBe(2);
    expect(result.stderr).toContain('--remote must be an existing absolute local directory');
  });

  it.skipIf(NO_LINKS)('exits 2 and names the error when --remote cannot be opened', () => {
    // A link to itself: opening it fails with ELOOP, an error other than a missing path, without a refused permission.
    const looped = join(dir, 'looped-remote');
    symlinkSync('looped-remote', looped);
    const result = spawnSync(
      process.execPath,
      [SCRIPT, '--lock', goodLock, '--cache', cache, '--remote', looped, '--no-build'],
      { encoding: 'utf8' },
    );
    expect(result.status).toBe(2);
    expect(result.stderr).toContain(`oracle: cannot open --remote ${looped}: ELOOP`);
  });

  it.skipIf(NO_LINKS)("exits 1 and names the error when the checkout's .git cannot be opened", () => {
    const own = join(dir, 'looped-git-cache');
    mkdirSync(join(own, 'vc64'), { recursive: true });
    symlinkSync('.git', join(own, 'vc64', '.git'));
    const result = runIn(own, goodLock);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('oracle: ELOOP');
    expect(result.stderr).toContain(join(own, 'vc64', '.git'));
  });

  it('uses a checkout whose .git is a file without initializing it again', () => {
    // git init --separate-git-dir writes .git as a file that points to the repository, as a worktree's .git is.
    const own = join(dir, 'git-file-cache');
    git(dir, 'init', '--separate-git-dir', join(dir, 'git-file-repository'), join(own, 'vc64'));
    git(join(own, 'vc64'), 'remote', 'add', 'origin', upstream);
    // A second git remote add origin fails, so the run exits 0 only where it doesn't initialize the checkout again.
    const result = runIn(own, goodLock);
    expect(result.status, result.stderr).toBe(0);
  });

  it('stops with the error when the patches path is a file', () => {
    const folder = join(dir, 'file-patches-lock');
    mkdirSync(folder);
    writeFileSync(join(folder, 'patches'), '');
    const lock = join(folder, 'oracle.lock.json');
    writeFileSync(lock, readFileSync(goodLock));
    const result = run(lock);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('ENOTDIR');
  });

  it('exits 2 on an unknown option', () => {
    const result = spawnSync(process.execPath, [SCRIPT, '--bogus'], { encoding: 'utf8' });
    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
  });

  it('exits 1 and names the patch when a patch does not apply', () => {
    const lock = writeLock(join(dir, 'stale-lock'), JSON.parse(readFileSync(goodLock, 'utf8')), STALE_PATCH);
    const result = run(lock);
    expect(result.status).toBe(1);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('applying 0001-test.patch failed');
  });

  it.skipIf(NO_CMAKE)('exits 4 and names the configure step when CMake cannot configure the runner', () => {
    const lock = writeLock(join(dir, 'configure-lock'), JSON.parse(readFileSync(goodLock, 'utf8')));
    mkdirSync(join(dir, 'configure-lock', 'src'));
    writeFileSync(
      join(dir, 'configure-lock', 'src', 'CMakeLists.txt'),
      'cmake_minimum_required(VERSION 3.20)\nproject(unconfigurable NONE)\nmessage(FATAL_ERROR "no configure")\n',
    );
    const result = spawnSync(
      process.execPath,
      [SCRIPT, '--lock', lock, '--cache', join(dir, 'configure-cache'), '--remote', upstream],
      { encoding: 'utf8' },
    );
    expect(result.status, result.stderr).toBe(4);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('cmake configure failed with exit');
  });

  it('exits 3 when git is missing', () => {
    const result = spawnSync(process.execPath, [SCRIPT, '--lock', goodLock, '--cache', join(dir, 'no-git-cache')], {
      encoding: 'utf8',
      env: noPath(),
    });
    expect(result.status).toBe(3);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('git is missing');
  });

  it('exits 0 without starting git when the stamp matches a built runner', () => {
    const stamped = stampedCache('stamped-cache');
    const result = spawnSync(process.execPath, [SCRIPT, '--lock', goodLock, '--cache', stamped], {
      encoding: 'utf8',
      env: noPath(),
    });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('oracle: up to date');
  });

  it('goes on to build when the stamp matches but the runner is missing', () => {
    const own = stampedCache('stamp-only-cache', { runner: false });
    const result = spawnSync(process.execPath, [SCRIPT, '--lock', goodLock, '--cache', own], {
      encoding: 'utf8',
      env: noPath(),
    });
    expect(result.status, result.stderr).toBe(3);
  });

  it('goes on to build when the runner has no stamp', () => {
    const own = stampedCache('runner-only-cache', { stamp: false });
    const result = spawnSync(process.execPath, [SCRIPT, '--lock', goodLock, '--cache', own], {
      encoding: 'utf8',
      env: noPath(),
    });
    expect(result.status, result.stderr).toBe(3);
  });

  it.skipIf(NO_LINKS)('exits 1 and names the error when the runner cannot be opened', () => {
    const own = stampedCache('looped-runner-cache', { runner: false });
    const runner = join(own, 'build', 'bin', 'oracle');
    symlinkSync('oracle', runner);
    const result = spawnSync(process.execPath, [SCRIPT, '--lock', goodLock, '--cache', own], {
      encoding: 'utf8',
      env: noPath(),
    });
    expect(result.status, result.stderr).toBe(1);
    expect(result.stderr).toContain('oracle: ELOOP');
    expect(result.stderr).toContain(runner);
  });

  it.skipIf(NO_CMAKE)('exits 1 and names the runner when the build does not produce it', () => {
    const lock = writeLock(join(dir, 'no-runner-lock'), JSON.parse(readFileSync(goodLock, 'utf8')));
    mkdirSync(join(dir, 'no-runner-lock', 'src'));
    writeFileSync(
      join(dir, 'no-runner-lock', 'src', 'CMakeLists.txt'),
      'cmake_minimum_required(VERSION 3.20)\nproject(no_runner NONE)\nadd_custom_target(oracle)\n',
    );
    const result = spawnSync(
      process.execPath,
      [SCRIPT, '--lock', lock, '--cache', join(dir, 'no-runner-cache'), '--remote', upstream],
      { encoding: 'utf8' },
    );
    expect(result.status, result.stderr).toBe(1);
    expect(result.stderr).toContain('the build did not produce');
  });
});
