// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Fetches the files that packages/web/assets.lock.json lists into packages/web/public/<path>, each checked against the
// lock's size and SHA-256 hash and never committed (ADR-1013, decision 1; the Open ROMs of ADR-1012). A cached file
// whose size and hash match is kept; any other is downloaded, hashed in memory and written only when both match, so a
// failed or mismatching download leaves the folder as it was. It runs on Node.js with built-ins only.
// Usage: node tools/fetch-assets.mjs [<id> ...] [--lock <file>] [--out <folder>]
// With no id it fetches every entry. A URL is https://, or http://127.0.0.1:<port>/ for its tests.
// Exit code: 0 when every file matches, 1 when a download fails or a size or hash differs, 2 on a usage or lock error.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ID = /^[a-z0-9-]+$/;
const URL_PATTERN = /^(https:\/\/[A-Za-z0-9.-]+|http:\/\/127\.0\.0\.1:[0-9]{1,5})\/[A-Za-z0-9._~/-]+$/;
const PATH = /^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*$/;
const HASH = /^[0-9a-f]{64}$/;

function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function fail(message) {
  console.error(`fetch-assets: ${message}`);
  return 2;
}

// Returns the problem with the lock's entry at the index, naming the field, or '' when every field is safe to put into
// a URL or a path. The ids and paths of the entries before it are in the two sets.
function validate(index, asset, ids, paths) {
  if (typeof asset !== 'object' || asset === null) return `assets[${index}] is not an object`;
  if (typeof asset.id !== 'string' || !ID.test(asset.id)) {
    return `assets[${index}]: id is not lowercase letters, digits and hyphens`;
  }
  const id = asset.id;
  if (typeof asset.url !== 'string' || !URL_PATTERN.test(asset.url)) {
    return `${id}: url is not https:// or http://127.0.0.1:<port>/ followed by a path`;
  }
  if (typeof asset.size !== 'number' || !Number.isSafeInteger(asset.size) || asset.size <= 0) {
    return `${id}: size is not a positive integer`;
  }
  if (typeof asset.sha256 !== 'string' || !HASH.test(asset.sha256)) {
    return `${id}: sha256 is not 64 lowercase hexadecimal digits`;
  }
  if (typeof asset.license !== 'string' || asset.license === '') return `${id}: license is not a non-empty string`;
  if (
    typeof asset.path !== 'string' ||
    !PATH.test(asset.path) ||
    asset.path.split('/').some((s) => s === '.' || s === '..')
  ) {
    return `${id}: path is not a relative path without . or .. segments`;
  }
  if (ids.has(id)) return `${id}: the id is listed twice`;
  if (paths.has(asset.path)) return `${id}: the path ${asset.path} is listed twice`;
  ids.add(id);
  paths.add(asset.path);
  return '';
}

// Downloads one file, trying up to 3 times with a back-off; returns its bytes, or undefined after printing the error.
// Only a thrown error (a network error or the timeout), a 429 and a 5xx status are tried again.
async function download(asset) {
  for (let attempt = 1; ; attempt++) {
    let retry;
    try {
      const response = await fetch(asset.url, { signal: AbortSignal.timeout(30000) });
      if (!response.ok) {
        console.error(`fetch-assets: ${asset.id}: HTTP ${response.status} from ${asset.url}`);
        if (response.status !== 429 && response.status < 500) return undefined;
        retry = true;
      } else {
        const length = Number(response.headers.get('content-length'));
        if (Number.isFinite(length) && length > asset.size) {
          console.error(`fetch-assets: ${asset.id}: ${length} bytes, the lock says ${asset.size}`);
          await response.body?.cancel();
          return undefined;
        }
        return Buffer.from(await response.arrayBuffer());
      }
    } catch (error) {
      console.error(`fetch-assets: ${asset.id}: ${error instanceof Error ? error.message : String(error)}`);
      retry = true;
    }
    if (!retry || attempt >= 3) return undefined;
    await new Promise((done) => setTimeout(done, 200 * 2 ** attempt + Math.random() * 100));
  }
}

// Makes sure one file is in the folder with the lock's size and hash; returns 'cached', 'downloaded' or 'failed'.
async function ensure(folder, asset) {
  const target = join(folder, asset.path);
  if (existsSync(target)) {
    try {
      const bytes = readFileSync(target);
      if (bytes.length === asset.size && sha256(bytes) === asset.sha256) return 'cached';
    } catch {
      // unreadable: download it again
    }
  }
  try {
    const bytes = await download(asset);
    if (bytes === undefined) return 'failed';
    if (bytes.length !== asset.size) {
      console.error(`fetch-assets: ${asset.id}: ${bytes.length} bytes, the lock says ${asset.size}`);
      return 'failed';
    }
    const actual = sha256(bytes);
    if (actual !== asset.sha256) {
      console.error(`fetch-assets: ${asset.id}: SHA-256 ${actual}, the lock says ${asset.sha256}`);
      return 'failed';
    }
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(`${target}.part`, bytes);
    renameSync(`${target}.part`, target);
    return 'downloaded';
  } catch (error) {
    console.error(`fetch-assets: ${asset.id}: ${error instanceof Error ? error.message : String(error)}`);
    return 'failed';
  }
}

async function main(args) {
  const wanted = [];
  let lockPath = join(ROOT, 'packages', 'web', 'assets.lock.json');
  let outFolder = join(ROOT, 'packages', 'web', 'public');
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--lock') {
      const value = args[++i];
      if (value === undefined) return fail('--lock needs a file');
      lockPath = resolve(process.cwd(), value);
    } else if (arg === '--out') {
      const value = args[++i];
      if (value === undefined) return fail('--out needs a folder');
      outFolder = resolve(process.cwd(), value);
    } else if (arg.startsWith('-')) {
      return fail(`unknown option ${arg}`);
    } else {
      wanted.push(arg);
    }
  }

  let lock;
  try {
    lock = JSON.parse(readFileSync(lockPath, 'utf8'));
  } catch (error) {
    return fail(`cannot read the lock ${lockPath}: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (typeof lock !== 'object' || lock === null || !Array.isArray(lock.assets)) {
    return fail(`the lock ${lockPath} has no assets array`);
  }
  const ids = new Set();
  const paths = new Set();
  for (let i = 0; i < lock.assets.length; i++) {
    const problem = validate(i, lock.assets[i], ids, paths);
    if (problem !== '') return fail(problem);
  }
  for (const id of wanted) {
    if (!ids.has(id)) return fail(`the lock has no asset "${id}"`);
  }

  const chosen = wanted.length === 0 ? lock.assets : lock.assets.filter((asset) => wanted.includes(asset.id));
  const counts = { cached: 0, downloaded: 0, failed: 0 };
  for (const asset of chosen) {
    counts[await ensure(outFolder, asset)]++;
  }

  console.log(`assets: ${counts.cached} cached, ${counts.downloaded} downloaded, ${counts.failed} failed`);
  return counts.failed > 0 ? 1 : 0;
}

process.exitCode = await main(process.argv.slice(2));
