// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Fetches VirtualC64 at the commit that tools/oracle/oracle.lock.json pins into .cache/oracle/vc64/, checks the files
// of its core against the lock's manifest hash, applies the patches of tools/oracle/patches/ and builds the project's
// runner, tools/oracle/src/, with CMake (docs/designs/emulator-design.md, section 11.3; ADR-1010). The built runner is
// identified by a fingerprint of the lock, the patches and the runner's sources, which is written to
// .cache/oracle/stamp.json; a runner that is current is not built again. A checkout at the lock's commit whose patches
// are applied is recorded in .cache/oracle/patched.json by a fingerprint of the lock and the patches; while that
// fingerprint holds, the checkout is left alone (no reset, no manifest check, no patching), so that CMake recompiles
// only what changed. --force deletes the record. It runs on Node.js with built-ins only and starts git and cmake with
// argument arrays, never through a shell. git never asks for credentials, and a fetch that stalls or takes longer than
// 15 minutes fails. Every message goes to standard error.
// Usage: node tools/oracle/fetch.mjs [--lock <file>] [--cache <dir>] [--remote <dir>] [--no-build] [--force]
// --remote takes only an existing absolute local directory that is a git repository, for tests.
// Exit code: 0 when the runner is built and current (with --no-build: the checkout is checked and patched), 1 when a
// fetch, a hash, a patch or the build fails, 2 on a usage or lock error, 3 when git, cmake or a C++ compiler is missing,
// 4 when CMake's configure step fails, which is what a build tree restored from a cache does when it cannot be reused:
// the CI jobs delete it and run this script once more on that exit code alone. A file or folder that is there but
// cannot be opened, read or written stops it with exit 1 and one line that names the error's code and the path.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdirSync, opendirSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildJobs, FETCH_TIMEOUT_MS, fetchArgs, gitEnv } from './commands.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const DEFAULT_LOCK = join(ROOT, 'tools', 'oracle', 'oracle.lock.json');
const REPOSITORY = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
const VERSION = /^[0-9]+(\.[0-9]+)*$/;
const COMMIT = /^[0-9a-f]{40}$/;
const PATH = /^[A-Za-z0-9._-]+$/;
const HASH = /^[0-9a-f]{64}$/;
const PATCH_NAME = /^[A-Za-z0-9._-]+\.patch$/;
// The error code of a path with nothing at its end, and of a program that cannot be started.
const NO_ENTRY = 'ENOENT';
// The error code of a path one of whose folders is a file, and of a file opened as a folder.
const NOT_FOLDER = 'ENOTDIR';
// The error codes of a path that names nothing to open.
const MISSING = Object.freeze([NO_ENTRY, NOT_FOLDER]);
const NO_COMPILER = [
  'No CMAKE_CXX_COMPILER could be found',
  'CMAKE_CXX_COMPILER not set',
  'could not find any instance of Visual Studio',
];

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function say(message) {
  console.error(`oracle: ${message}`);
}

// An error's message and the path it names: Node.js's message names the error's code, and not always the path.
function reason(error) {
  if (!(error instanceof Error)) return String(error);
  const path = error.path;
  return typeof path === 'string' && !error.message.includes(path) ? `${error.message} '${path}'` : error.message;
}

function fail(message) {
  say(message);
  return 2;
}

function slashes(path) {
  return path.replaceAll('\\', '/');
}

// Returns the problem with the lock, naming the field, or '' when every field is safe to put into a path or a command.
function validate(lock) {
  if (typeof lock !== 'object' || lock === null || Array.isArray(lock)) return 'the lock is not an object';
  if (typeof lock.repository !== 'string' || !REPOSITORY.test(lock.repository)) {
    return 'repository is not <owner>/<name>';
  }
  if (typeof lock.version !== 'string' || !VERSION.test(lock.version)) return 'version is not a dotted number';
  if (typeof lock.commit !== 'string' || !COMMIT.test(lock.commit)) return 'commit is not 40 hexadecimal digits';
  if (typeof lock.path !== 'string' || !PATH.test(lock.path) || lock.path === '.' || lock.path === '..') {
    return 'path is not a folder name';
  }
  if (!Number.isInteger(lock.files) || lock.files <= 0) return 'files is not a positive integer';
  if (typeof lock.sha256 !== 'string' || !HASH.test(lock.sha256))
    return 'sha256 is not 64 lowercase hexadecimal digits';
  return '';
}

// Whether a file opens for reading: it is opened and closed again, so that no check of its metadata comes first. A path
// that names nothing gives false; any other error, such as a refused permission or a loop of links, is thrown.
function opensAsFile(path) {
  try {
    closeSync(openSync(path, 'r'));
    return true;
  } catch (error) {
    if (MISSING.includes(error?.code)) return false;
    throw error;
  }
}

// Whether a folder opens for listing: it is opened and closed again, so that no check of its metadata comes first. A
// path that names nothing, or a file, gives false; any other error is thrown.
function opensAsFolder(path) {
  try {
    opendirSync(path).closeSync();
    return true;
  } catch (error) {
    if (MISSING.includes(error?.code)) return false;
    // opendirSync's error, unlike openSync's, has no path: it is added, so that the report names it.
    error.path ??= path;
    throw error;
  }
}

// Whether a path opens as a folder or as a file, on every platform: Windows refuses to open a folder as a file, and
// every platform refuses to list a file. A path that names nothing gives false; any other error is thrown.
function opensAsFileOrFolder(path) {
  return opensAsFolder(path) || opensAsFile(path);
}

// The names of the files directly in a folder, sorted, or none where the folder is missing; any other error is thrown.
function listFiles(folder) {
  try {
    return readdirSync(folder, { withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .sort();
  } catch (error) {
    if (error?.code === NO_ENTRY) return [];
    throw error;
  }
}

// Feeds the lock's bytes, then each patch's name and bytes in name order, into the hash.
function hashPatches(hash, lockPath, patchesDir) {
  hash.update(readFileSync(lockPath));
  for (const name of listFiles(patchesDir).filter((n) => n.endsWith('.patch'))) {
    hash.update(`${name}\0`);
    hash.update(readFileSync(join(patchesDir, name)));
  }
}

// The SHA-256 over the lock and each patch: what the patched checkout depends on.
function patchedFingerprint(lockPath, patchesDir) {
  const hash = createHash('sha256');
  hashPatches(hash, lockPath, patchesDir);
  return hash.digest('hex');
}

// The SHA-256 over the lock, each patch and each file directly in the runner's sources, each with its name.
function fingerprint(lockPath, patchesDir, srcDir) {
  const hash = createHash('sha256');
  hashPatches(hash, lockPath, patchesDir);
  for (const name of listFiles(srcDir)) {
    hash.update(`${name}\0`);
    hash.update(readFileSync(join(srcDir, name)));
  }
  return hash.digest('hex');
}

function git(args, timeout = 0) {
  return spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: gitEnv(), timeout });
}

function gitFailure(what, result) {
  say(
    `${what} failed: ${(result.stderr || '').trim() || (result.error ? result.error.message : `exit ${result.status}`)}`,
  );
  return 1;
}

function runnerPath(cache) {
  return join(cache, 'build', 'bin', process.platform === 'win32' ? 'oracle.exe' : 'oracle');
}

function main(args) {
  let lockPath = DEFAULT_LOCK;
  let cache = join(ROOT, '.cache', 'oracle');
  let remote = '';
  let build = true;
  let force = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--lock') {
      const value = args[++i];
      if (value === undefined) return fail('--lock needs a file');
      lockPath = resolve(process.cwd(), value);
    } else if (arg === '--cache') {
      const value = args[++i];
      if (value === undefined) return fail('--cache needs a folder');
      cache = resolve(process.cwd(), value);
    } else if (arg === '--remote') {
      const value = args[++i];
      if (value === undefined) return fail('--remote needs a folder');
      // git takes the folder as the origin's URL and this script never opens it, so the probe only checks the argument.
      try {
        if (!isAbsolute(value) || !opensAsFolder(value)) {
          return fail('--remote must be an existing absolute local directory');
        }
      } catch (error) {
        return fail(`cannot open --remote ${value}: ${reason(error)}`);
      }
      remote = value;
    } else if (arg === '--no-build') {
      build = false;
    } else if (arg === '--force') {
      force = true;
    } else {
      return fail(`unknown option ${arg}`);
    }
  }

  let lock;
  try {
    lock = JSON.parse(readFileSync(lockPath, 'utf8'));
  } catch (error) {
    return fail(`cannot read the lock ${lockPath}: ${reason(error)}`);
  }
  const problem = validate(lock);
  if (problem !== '') return fail(`lock: ${problem}`);

  const lockDir = dirname(lockPath);
  const patchesDir = join(lockDir, 'patches');
  const srcDir = join(lockDir, 'src');
  const patches = listFiles(patchesDir);
  for (const name of patches) {
    if (!PATCH_NAME.test(name)) return fail(`patch name "${name}" does not match ${PATCH_NAME}`);
  }
  const stampPath = join(cache, 'stamp.json');
  const runner = runnerPath(cache);
  const current = fingerprint(lockPath, patchesDir, srcDir);

  // The trace tools run the runner and this script never opens it, so the probe is the whole use: it asks whether a
  // build left the runner in place, and the stamp then says whether that build is current.
  if (build && !force && opensAsFile(runner)) {
    try {
      if (JSON.parse(readFileSync(stampPath, 'utf8')).fingerprint === current) {
        say('up to date');
        return 0;
      }
    } catch {
      // a missing or unreadable stamp: build again
    }
  }

  const checkout = join(cache, 'vc64');
  if (git(['--version']).error?.code === NO_ENTRY) {
    say('git is missing: it cannot be started');
    return 3;
  }
  mkdirSync(cache, { recursive: true });
  const repo = ['-C', checkout];
  // git, not this script, reads .git, a folder or the file git writes for a worktree or a submodule. git itself can't
  // tell: in a folder without .git, git -C walks up into a parent repository, such as this repository when the cache
  // is .cache/oracle.
  if (!opensAsFileOrFolder(join(checkout, '.git'))) {
    mkdirSync(checkout, { recursive: true });
    let result = git(['init', checkout]);
    if (result.status !== 0) return gitFailure('git init', result);
    result = git([
      ...repo,
      'remote',
      'add',
      'origin',
      remote !== '' ? remote : `https://github.com/${lock.repository}.git`,
    ]);
    if (result.status !== 0) return gitFailure('git remote add', result);
  }
  let result = git([...repo, 'config', 'core.autocrlf', 'false']);
  if (result.status !== 0) return gitFailure('git config', result);

  const patchedPath = join(cache, 'patched.json');
  const patchedCurrent = patchedFingerprint(lockPath, patchesDir);
  let patchedHolds = false;
  if (!force) {
    try {
      patchedHolds = JSON.parse(readFileSync(patchedPath, 'utf8')).fingerprint === patchedCurrent;
    } catch {
      // no marker, or an unreadable one: the checkout is patched again
    }
  }

  result = git([...repo, 'rev-parse', '--verify', '--quiet', 'HEAD']);
  if (result.stdout.trim() !== lock.commit) {
    patchedHolds = false;
    rmSync(patchedPath, { force: true });
    say(`fetching ${lock.repository} at ${lock.commit}`);
    result = git(fetchArgs(checkout, lock.commit), FETCH_TIMEOUT_MS);
    if (result.error?.code === 'ETIMEDOUT') {
      say(`git fetch took longer than ${FETCH_TIMEOUT_MS / 60000} minutes`);
      return 1;
    }
    if (result.status !== 0) return gitFailure('git fetch', result);
    result = git([...repo, 'checkout', '--force', '--detach', 'FETCH_HEAD']);
    if (result.status !== 0) return gitFailure('git checkout', result);
    result = git([...repo, 'rev-parse', 'HEAD']);
    if (result.stdout.trim() !== lock.commit) {
      say(`the checkout is at ${result.stdout.trim()}, the lock says ${lock.commit}`);
      return 1;
    }
  }
  rmSync(stampPath, { force: true });
  if (patchedHolds) {
    say('the checkout is patched and unchanged');
  } else {
    rmSync(patchedPath, { force: true });
    result = git([...repo, 'reset', '--hard', lock.commit]);
    if (result.status !== 0) return gitFailure('git reset', result);

    result = git([...repo, 'ls-files', '-z', '--', lock.path]);
    if (result.status !== 0) return gitFailure('git ls-files', result);
    const files = result.stdout
      .split('\0')
      .filter((name) => name !== '')
      .sort();
    const total = createHash('sha256');
    for (const file of files) {
      total.update(`${sha256(readFileSync(join(checkout, file)))}  ${file}\n`);
    }
    const digest = total.digest('hex');
    if (files.length !== lock.files || digest !== lock.sha256) {
      say(
        `the checkout has ${files.length} files with SHA-256 ${digest}; the lock says ${lock.files} and ${lock.sha256}`,
      );
      return 1;
    }

    for (const name of patches) {
      result = git([...repo, 'apply', '--unidiff-zero', '--whitespace=nowarn', join(patchesDir, name)]);
      if (result.status !== 0) return gitFailure(`applying ${name}`, result);
    }
    writeFileSync(patchedPath, `${JSON.stringify({ fingerprint: patchedCurrent }, null, 2)}\n`);
  }
  if (!build) return 0;

  const configure = spawnSync(
    'cmake',
    [
      '-S',
      slashes(srcDir),
      '-B',
      slashes(join(cache, 'build')),
      '-DCMAKE_BUILD_TYPE=Release',
      `-DVC64_DIR=${slashes(checkout)}`,
      `-DORACLE_PRODUCER=virtualc64 ${lock.version} ${lock.commit}`,
    ],
    { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  if (configure.error?.code === NO_ENTRY) {
    say('cmake is missing: it cannot be started');
    return 3;
  }
  process.stderr.write(configure.stdout ?? '');
  process.stderr.write(configure.stderr ?? '');
  const output = `${configure.stdout ?? ''}${configure.stderr ?? ''}`;
  if (configure.status !== 0) {
    if (NO_COMPILER.some((text) => output.includes(text))) {
      say('cmake cannot find a C++ compiler');
      return 3;
    }
    say(`cmake configure failed with exit ${configure.status}`);
    return 4;
  }
  const built = spawnSync(
    'cmake',
    [
      '--build',
      slashes(join(cache, 'build')),
      '--config',
      'Release',
      '--target',
      'oracle',
      '--parallel',
      String(buildJobs()),
    ],
    { stdio: ['ignore', 2, 2] },
  );
  if (built.status !== 0) {
    say(`cmake build failed with exit ${built.status}`);
    return 1;
  }
  // As before the build, the probe only asks whether the build left the runner, which this script never opens.
  if (!opensAsFile(runner)) {
    say(`the build did not produce ${runner}`);
    return 1;
  }
  writeFileSync(stampPath, `${JSON.stringify({ fingerprint: current, commit: lock.commit }, null, 2)}\n`);
  return 0;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  say(reason(error));
  process.exitCode = 1;
}
