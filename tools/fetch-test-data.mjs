// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Fetches one set of the test data that test/data.lock.json pins into .cache/test-data/<set>/, each file at its pinned
// commit and checked against the lock's SHA-256 hash, and never committed (docs/designs/emulator-design.md, section
// 11.4; ADR-1014, item 9, with ADR-1013's locked manifest). A set's path is a relative folder of the repository or ""
// for its root, and a file key is one or more segments joined by "/", so files in subfolders keep their folders under
// .cache/test-data/<set>/. A cached file whose hash matches is kept; any other is downloaded, hashed in memory and
// written only when the hash matches, so a failed or mismatching download leaves the cache as it was. It runs on
// Node.js with built-ins only.
// Usage: node tools/fetch-test-data.mjs <set> [--lock <file>] [--base-url <url>]
// --base-url takes only https://raw.githubusercontent.com, the default, or a loopback server,
// http://127.0.0.1:<port>, for its tests.
// Exit code: 0 when every file matches, 1 when a download fails or a hash differs, 2 on a usage or lock error.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const WORKERS = 8;
const SET_NAME = /^[a-z0-9-]+$/;
const REPOSITORY = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
const COMMIT = /^[0-9a-f]{40}$/;
const PATH = /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/;
const HASH = /^[0-9a-f]{64}$/;
const DEFAULT_BASE_URL = 'https://raw.githubusercontent.com';
const BASE_URL = /^(https:\/\/raw\.githubusercontent\.com|http:\/\/127\.0\.0\.1:[0-9]{1,5})$/;

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function fail(message) {
  console.error(`fetch-test-data: ${message}`);
  return 2;
}

// Returns the problem with the set's entry in the lock, naming the field, or '' when every field is safe to put into a
// URL or a path.
function validate(name, set) {
  if (!SET_NAME.test(name)) return `set name "${name}" is not lowercase letters, digits and hyphens`;
  if (typeof set !== 'object' || set === null) return `${name}: the set is not an object`;
  if (typeof set.repository !== 'string' || !REPOSITORY.test(set.repository)) {
    return `${name}: repository is not <owner>/<name>`;
  }
  if (typeof set.commit !== 'string' || !COMMIT.test(set.commit)) return `${name}: commit is not 40 hexadecimal digits`;
  if (
    typeof set.path !== 'string' ||
    (set.path !== '' && !PATH.test(set.path)) ||
    set.path.split('/').some((s) => s === '.' || s === '..')
  ) {
    return `${name}: path is not "" or a relative folder without . or .. segments`;
  }
  if (typeof set.files !== 'object' || set.files === null || Array.isArray(set.files)) {
    return `${name}: files is not an object`;
  }
  const entries = Object.entries(set.files);
  if (entries.length === 0) return `${name}: files is empty`;
  for (const [file, hash] of entries) {
    if (!PATH.test(file) || file.split('/').some((s) => s === '.' || s === '..')) {
      return `${name}: file name "${file}" is not safe`;
    }
    if (typeof hash !== 'string' || !HASH.test(hash))
      return `${name}/${file}: hash is not 64 lowercase hexadecimal digits`;
  }
  return '';
}

// Makes sure one file is in the folder with the lock's hash; returns 'cached', 'downloaded' or 'failed'.
async function ensure(base, name, set, folder, file, expected) {
  const target = join(folder, file);
  if (existsSync(target)) {
    try {
      if (sha256(readFileSync(target)) === expected) return 'cached';
    } catch {
      // unreadable: download it again
    }
  }
  const url = `${base}/${set.repository}/${set.commit}/${set.path === '' ? '' : `${set.path}/`}${file}`;
  try {
    const response = await fetch(url);
    if (!response.ok) {
      console.error(`fetch-test-data: ${name}/${file}: HTTP ${response.status} from ${url}`);
      return 'failed';
    }
    const bytes = Buffer.from(await response.arrayBuffer());
    const actual = sha256(bytes);
    if (actual !== expected) {
      console.error(`fetch-test-data: ${name}/${file}: SHA-256 ${actual}, the lock says ${expected}`);
      return 'failed';
    }
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(`${target}.part`, bytes);
    renameSync(`${target}.part`, target);
    return 'downloaded';
  } catch (error) {
    console.error(`fetch-test-data: ${name}/${file}: ${error instanceof Error ? error.message : String(error)}`);
    return 'failed';
  }
}

async function main(args) {
  let name = '';
  let lockPath = join(ROOT, 'test', 'data.lock.json');
  let baseUrl = DEFAULT_BASE_URL;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--lock') {
      const value = args[++i];
      if (value === undefined) return fail('--lock needs a file');
      lockPath = resolve(process.cwd(), value);
    } else if (arg === '--base-url') {
      const value = args[++i];
      if (value === undefined) return fail('--base-url needs a URL');
      if (!BASE_URL.test(value)) return fail(`--base-url must be ${DEFAULT_BASE_URL} or http://127.0.0.1:<port>`);
      baseUrl = value;
    } else if (arg.startsWith('-')) {
      return fail(`unknown option ${arg}`);
    } else if (name === '') {
      name = arg;
    } else {
      return fail('only one set can be fetched at a time');
    }
  }
  if (name === '') return fail('usage: node tools/fetch-test-data.mjs <set> [--lock <file>]');

  let lock;
  try {
    lock = JSON.parse(readFileSync(lockPath, 'utf8'));
  } catch (error) {
    return fail(`cannot read the lock ${lockPath}: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (typeof lock !== 'object' || lock === null || typeof lock.sets !== 'object' || lock.sets === null) {
    return fail(`the lock ${lockPath} has no sets`);
  }
  if (!Object.hasOwn(lock.sets, name)) {
    return fail(`the lock has no set "${name}"; its sets are ${Object.keys(lock.sets).join(', ')}`);
  }
  const problem = validate(name, lock.sets[name]);
  if (problem !== '') return fail(problem);

  const set = lock.sets[name];
  const folder = join(ROOT, '.cache', 'test-data', name);
  mkdirSync(folder, { recursive: true });

  const entries = Object.entries(set.files);
  const counts = { cached: 0, downloaded: 0, failed: 0 };
  let next = 0;
  async function worker() {
    while (next < entries.length) {
      const [file, expected] = entries[next++];
      counts[await ensure(baseUrl, name, set, folder, file, expected)]++;
    }
  }
  await Promise.all(Array.from({ length: Math.min(WORKERS, entries.length) }, worker));

  console.log(`${name}: ${counts.cached} cached, ${counts.downloaded} downloaded, ${counts.failed} failed`);
  return counts.failed > 0 ? 1 : 0;
}

process.exitCode = await main(process.argv.slice(2));
