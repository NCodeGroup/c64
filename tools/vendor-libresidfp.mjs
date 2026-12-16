// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Vendors libresidfp at the commit that packages/sid-wasm/vendor/libresidfp.lock.json pins, unmodified, into
// packages/sid-wasm/vendor/libresidfp/, with the two headers autotools would generate from its .in templates in
// packages/sid-wasm/vendor/libresidfp-generated/, and checks them (ADR-1009). It runs on Node.js with built-ins only
// and starts git with argument arrays, never through a shell; git never asks for credentials, and a fetch that stalls
// or takes longer than 15 minutes fails.
//
//   node tools/vendor-libresidfp.mjs --check
//       Offline: every file the lock's files lists has the SHA-256 it pins, and the two folders hold no other file.
//       Exits 1, naming each file, when one is missing, differs or is not in the lock. pnpm run lint runs it.
//   node tools/vendor-libresidfp.mjs --update [--remote <folder>]
//       Fetches the lock's commit with git into a temporary folder, copies the files git tracks under the lock's paths
//       into libresidfp/, writes each generated header from its template with the lock's substitutions, replacing
//       each @NAME@, and refuses a template that holds a name the substitutions lack. The two folders are replaced
//       whole, and the lock's files then pins each file's SHA-256. --remote takes an existing absolute local folder
//       that is a git repository, for tests.
//   --lock <file>  the lock to use, packages/sid-wasm/vendor/libresidfp.lock.json by default. The vendored folders
//       are beside it.
// Exit code: 0 when the files match the lock or are vendored, 1 when a file differs, a fetch fails or a template holds
// an unknown name, 2 on a usage or lock error, 3 when git is missing.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  opendirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FETCH_TIMEOUT_MS, fetchArgs, gitEnv } from './oracle/commands.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DEFAULT_LOCK = join(ROOT, 'packages', 'sid-wasm', 'vendor', 'libresidfp.lock.json');
const USAGE = 'Usage: node tools/vendor-libresidfp.mjs --check | --update [--remote <folder>] [--lock <file>]';
/** The folders beside the lock that hold the vendored files and the generated headers. */
const VENDORED = 'libresidfp';
const GENERATED = 'libresidfp-generated';
const REPOSITORY = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
const TAG = /^v[0-9]+(\.[0-9]+)*$/;
const COMMIT = /^[0-9a-f]{40}$/;
const PATH = /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/;
const NAME = /^[A-Z][A-Z0-9_]*$/;
const VALUE = /^[A-Za-z0-9._]*$/;
const HASH = /^[0-9a-f]{64}$/;
/** A name autotools replaces in a template, such as @PACKAGE_VERSION@. */
const PLACEHOLDER = /@([A-Z][A-Z0-9_]*)@/g;

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function say(message) {
  console.error(`vendor-libresidfp: ${message}`);
}

function fail(message) {
  say(message);
  return 2;
}

function message(error) {
  return error instanceof Error ? error.message : String(error);
}

function isPath(path) {
  return typeof path === 'string' && PATH.test(path) && !path.split('/').some((s) => s === '.' || s === '..');
}

function isMap(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Returns the problem with the lock, naming the field, or '' when every field is safe to put into a path or a command.
function validate(lock) {
  if (!isMap(lock)) return 'the lock is not an object';
  if (typeof lock.repository !== 'string' || !REPOSITORY.test(lock.repository))
    return 'repository is not <owner>/<name>';
  if (typeof lock.tag !== 'string' || !TAG.test(lock.tag)) return 'tag is not v and a dotted number';
  if (typeof lock.commit !== 'string' || !COMMIT.test(lock.commit)) return 'commit is not 40 hexadecimal digits';
  if (!Array.isArray(lock.paths) || lock.paths.length === 0 || !lock.paths.every(isPath)) {
    return 'paths is not a list of relative paths without . or .. segments';
  }
  if (!isMap(lock.substitutions)) return 'substitutions is not an object';
  for (const [name, value] of Object.entries(lock.substitutions)) {
    if (!NAME.test(name) || typeof value !== 'string' || !VALUE.test(value)) {
      return `substitutions: ${name} is not an upper-case name with a value of letters, digits, dots and underscores`;
    }
  }
  if (!isMap(lock.generated)) return 'generated is not an object';
  for (const [header, template] of Object.entries(lock.generated)) {
    if (!isPath(header) || !isPath(template)) return `generated: ${header} or its template is not a relative path`;
  }
  if (!isMap(lock.files)) return 'files is not an object';
  for (const [path, hash] of Object.entries(lock.files)) {
    if (!isPath(path) || !(path.startsWith(`${VENDORED}/`) || path.startsWith(`${GENERATED}/`))) {
      return `files: ${path} is not a path in ${VENDORED}/ or ${GENERATED}/`;
    }
    if (typeof hash !== 'string' || !HASH.test(hash))
      return `files: the SHA-256 of ${path} is not 64 hexadecimal digits`;
  }
  return '';
}

// The paths of the files under one of root's folders, relative to root and written with /, sorted; none where the
// folder is missing. Any other error is thrown, naming the folder.
function listFiles(root, folder) {
  let entries;
  try {
    entries = readdirSync(join(root, folder), { recursive: true, withFileTypes: true });
  } catch (error) {
    if (error?.code === 'ENOENT') return [];
    error.path ??= join(root, folder);
    throw error;
  }
  return entries
    .filter((entry) => !entry.isDirectory())
    .map((entry) =>
      join(entry.parentPath, entry.name)
        .slice(root.length + 1)
        .replaceAll('\\', '/'),
    )
    .sort();
}

function check(root, lock) {
  const problems = [];
  for (const [path, hash] of Object.entries(lock.files)) {
    let bytes;
    try {
      bytes = readFileSync(join(root, path));
    } catch (error) {
      problems.push(error?.code === 'ENOENT' ? `${path}: missing` : `${path}: ${message(error)}`);
      continue;
    }
    if (sha256(bytes) !== hash) problems.push(`${path}: differs from the lock`);
  }
  for (const path of [...listFiles(root, VENDORED), ...listFiles(root, GENERATED)]) {
    if (!Object.hasOwn(lock.files, path)) problems.push(`${path}: not in the lock`);
  }
  if (Object.keys(lock.files).length === 0) problems.push('the lock pins no file; run --update');
  for (const problem of problems) console.error(problem);
  if (problems.length > 0) {
    console.error('Run "node tools/vendor-libresidfp.mjs --update" to restore the files.');
    return 1;
  }
  console.log(`libresidfp ${lock.tag}: ${Object.keys(lock.files).length} vendored files match the lock.`);
  return 0;
}

function git(args, timeout = 0) {
  return spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: gitEnv(), timeout });
}

function gitFailure(what, result) {
  const text = (result.stderr || '').trim() || (result.error ? result.error.message : `exit ${result.status}`);
  say(`${what} failed: ${text}`);
  return 1;
}

// Writes the template's text with each @NAME@ replaced, or returns the first name the substitutions lack.
function generate(text, substitutions) {
  const unknown = [...text.matchAll(PLACEHOLDER)]
    .map((match) => match[1])
    .find((name) => !Object.hasOwn(substitutions, name));
  if (unknown !== undefined) return { unknown };
  return { text: text.replace(PLACEHOLDER, (_match, name) => substitutions[name]) };
}

function update(root, lockPath, lock, remote) {
  if (git(['--version']).error?.code === 'ENOENT') {
    say('git is missing: it cannot be started');
    return 3;
  }
  const scratch = mkdtempSync(join(tmpdir(), 'vendor-libresidfp-'));
  const next = join(root, `.vendor-libresidfp-${process.pid}`);
  try {
    const checkout = join(scratch, 'checkout');
    let result = git(['init', '--quiet', checkout]);
    if (result.status !== 0) return gitFailure('git init', result);
    const repo = ['-C', checkout];
    result = git([...repo, 'config', 'core.autocrlf', 'false']);
    if (result.status !== 0) return gitFailure('git config', result);
    const url = remote !== '' ? remote : `https://github.com/${lock.repository}.git`;
    result = git([...repo, 'remote', 'add', 'origin', url]);
    if (result.status !== 0) return gitFailure('git remote add', result);
    say(`fetching ${lock.repository} ${lock.tag} at ${lock.commit}`);
    result = git(fetchArgs(checkout, lock.commit), FETCH_TIMEOUT_MS);
    if (result.error?.code === 'ETIMEDOUT') {
      say(`git fetch took longer than ${FETCH_TIMEOUT_MS / 60000} minutes`);
      return 1;
    }
    if (result.status !== 0) return gitFailure('git fetch', result);
    result = git([...repo, 'checkout', '--quiet', '--force', '--detach', 'FETCH_HEAD']);
    if (result.status !== 0) return gitFailure('git checkout', result);
    result = git([...repo, 'ls-files', '-z', '--', ...lock.paths]);
    if (result.status !== 0) return gitFailure('git ls-files', result);
    const tracked = result.stdout.split('\0').filter((name) => name !== '');

    // Every file is read and every header generated before anything is written beside the lock.
    const files = new Map();
    for (const name of tracked) files.set(`${VENDORED}/${name}`, readFileSync(join(checkout, name)));
    for (const [header, template] of Object.entries(lock.generated)) {
      const source = files.get(`${VENDORED}/${template}`);
      if (source === undefined) {
        say(`the template ${template} of ${header} is not among the files the lock's paths take`);
        return 1;
      }
      const made = generate(source.toString('utf8'), lock.substitutions);
      if (made.unknown !== undefined) {
        say(`the template ${template} holds @${made.unknown}@, which the lock's substitutions lack`);
        return 1;
      }
      files.set(`${GENERATED}/${header}`, Buffer.from(made.text, 'utf8'));
    }
    rmSync(next, { recursive: true, force: true });
    for (const [path, bytes] of files) {
      mkdirSync(dirname(join(next, path)), { recursive: true });
      writeFileSync(join(next, path), bytes);
    }
    for (const folder of [VENDORED, GENERATED]) {
      rmSync(join(root, folder), { recursive: true, force: true });
      renameSync(join(next, folder), join(root, folder));
    }
    lock.files = Object.fromEntries(
      [...files].sort(([a], [b]) => (a < b ? -1 : 1)).map(([path, bytes]) => [path, sha256(bytes)]),
    );
    writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
    console.log(`libresidfp ${lock.tag}: ${files.size} files vendored.`);
    return 0;
  } finally {
    rmSync(scratch, { recursive: true, force: true });
    rmSync(next, { recursive: true, force: true });
  }
}

function main(args) {
  let mode = '';
  let lockPath = DEFAULT_LOCK;
  let remote = '';
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--check' || arg === '--update') {
      if (mode !== '') return fail(`${arg} and ${mode} cannot be given together`);
      mode = arg;
    } else if (arg === '--lock') {
      const value = args[++i];
      if (value === undefined) return fail('--lock needs a file');
      lockPath = resolve(process.cwd(), value);
    } else if (arg === '--remote') {
      const value = args[++i];
      if (value === undefined) return fail('--remote needs a folder');
      // git takes the folder as the origin's URL and this script never opens it, so the probe only checks the argument.
      try {
        if (!isAbsolute(value)) return fail('--remote must be an existing absolute local folder');
        opendirSync(value).closeSync();
      } catch (error) {
        return fail(`cannot open --remote ${value}: ${message(error)}`);
      }
      remote = value;
    } else {
      return fail(`unknown option ${arg}`);
    }
  }
  if (mode === '') return fail(USAGE);
  if (remote !== '' && mode !== '--update') return fail('--remote goes only with --update');

  let lock;
  try {
    lock = JSON.parse(readFileSync(lockPath, 'utf8'));
  } catch (error) {
    return fail(`cannot read the lock ${lockPath}: ${message(error)}`);
  }
  const problem = validate(lock);
  if (problem !== '') return fail(`lock: ${problem}`);
  const root = dirname(lockPath);
  return mode === '--check' ? check(root, lock) : update(root, lockPath, lock, remote);
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  say(message(error));
  process.exitCode = 1;
}
