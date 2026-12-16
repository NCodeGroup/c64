// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Fetches the toolchains that tools/toolchains.lock.json pins into .cache/toolchains/<id>/: the archive of this
// machine's platform, checked against the lock's size and SHA-256 hash before it is unpacked, and never committed
// (ADR-1010, decision 3). A toolchain whose stamp, .cache/toolchains/<id>.json, names the archive's hash and whose
// folder opens is kept. Any other is downloaded into .cache/toolchains/<id>.tar.gz.part and hashed as it arrives; only
// once its size and hash match does tar unpack it, without the archive's top folder, into
// .cache/toolchains/<id>.unpacking/, which then replaces .cache/toolchains/<id>/. The stamp is written last and the
// archive deleted, so a failed or mismatching download leaves the toolchain that was there. It runs on Node.js with
// built-ins only and starts tar with an argument array, never through a shell.
// Usage: node tools/fetch-toolchains.mjs [--lock <file>] [--cache <folder>] [--platform <arch>-<os>]
// --platform takes another platform's archive than this machine's, such as x86_64-linux. A URL is https://, or
// http://127.0.0.1:<port>/ for its tests.
// Exit code: 0 when every toolchain matches, 1 when a download, a size, a hash or tar fails, 2 on a usage or lock error
// or when the lock has no archive for the platform, 3 when tar is missing.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  closeSync,
  createWriteStream,
  mkdirSync,
  openSync,
  opendirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ID = /^[a-z0-9-]+$/;
const PLATFORM = /^(x86_64|arm64)-(linux|macos|windows)$/;
const URL_PATTERN = /^(https:\/\/[A-Za-z0-9.-]+|http:\/\/127\.0\.0\.1:[0-9]{1,5})\/[A-Za-z0-9._~/-]+$/;
const HASH = /^[0-9a-f]{64}$/;
/** The platform names of the lock, by Node.js's names for the processor and the system. */
const ARCHES = { x64: 'x86_64', arm64: 'arm64' };
const SYSTEMS = { linux: 'linux', darwin: 'macos', win32: 'windows' };
/** How long a download may go without a byte before it fails, and the longest tar may take to unpack. */
const STALL_MS = 60_000;
const TAR_TIMEOUT_MS = 15 * 60 * 1000;
/** How many times a download is tried. */
const ATTEMPTS = 3;

function say(message) {
  console.error(`fetch-toolchains: ${message}`);
}

function fail(message) {
  say(message);
  return 2;
}

function message(error) {
  return error instanceof Error ? error.message : String(error);
}

/** This machine's platform as the lock names it, such as x86_64-linux. */
function hostPlatform() {
  return `${ARCHES[process.arch] ?? process.arch}-${SYSTEMS[process.platform] ?? process.platform}`;
}

// Returns the problem with the lock's toolchain, naming the field, or '' when every field this script reads is safe to
// put into a URL or a path.
function validate(id, toolchain) {
  if (!ID.test(id)) return `the toolchain "${id}" is not named in lowercase letters, digits and hyphens`;
  if (typeof toolchain !== 'object' || toolchain === null || Array.isArray(toolchain)) return `${id} is not an object`;
  const archives = toolchain.archives;
  if (typeof archives !== 'object' || archives === null || Array.isArray(archives))
    return `${id}: archives is not an object`;
  for (const [platform, archive] of Object.entries(archives)) {
    if (!PLATFORM.test(platform))
      return `${id}: the platform "${platform}" is not <x86_64|arm64>-<linux|macos|windows>`;
    if (typeof archive !== 'object' || archive === null) return `${id} ${platform} is not an object`;
    if (typeof archive.url !== 'string' || !URL_PATTERN.test(archive.url)) {
      return `${id} ${platform}: url is not https:// or http://127.0.0.1:<port>/ followed by a path`;
    }
    if (typeof archive.size !== 'number' || !Number.isSafeInteger(archive.size) || archive.size <= 0) {
      return `${id} ${platform}: size is not a positive integer`;
    }
    if (typeof archive.sha256 !== 'string' || !HASH.test(archive.sha256)) {
      return `${id} ${platform}: sha256 is not 64 lowercase hexadecimal digits`;
    }
  }
  return '';
}

// Whether the toolchain's folder holds the archive the lock pins: its stamp names the archive's hash and the folder
// opens. The stamp is written only once the folder is in place.
function cached(cache, id, archive) {
  try {
    if (JSON.parse(readFileSync(join(cache, `${id}.json`), 'utf8')).sha256 !== archive.sha256) return false;
    opendirSync(join(cache, id)).closeSync();
    return true;
  } catch {
    // no stamp, an unreadable one or no folder: fetch it again
    return false;
  }
}

// Downloads the archive into the file once, hashing it as it arrives. Returns { problem, retry }: problem is '' when
// the size and hash match the lock's, and retry is true for a problem another attempt can cure, a thrown error, a 429
// or a 5xx.
async function downloadOnce(id, archive, file) {
  const controller = new AbortController();
  let timer;
  const stall = () => {
    clearTimeout(timer);
    timer = setTimeout(() => controller.abort(new Error(`no data for ${STALL_MS / 1000} seconds`)), STALL_MS);
  };
  stall();
  try {
    const response = await fetch(archive.url, { signal: controller.signal });
    if (!response.ok) {
      await response.body?.cancel();
      return {
        problem: `${id}: HTTP ${response.status} from ${archive.url}`,
        retry: response.status === 429 || response.status >= 500,
      };
    }
    const length = Number(response.headers.get('content-length') ?? Number.NaN);
    if (Number.isFinite(length) && length !== archive.size) {
      await response.body?.cancel();
      return { problem: `${id}: ${length} bytes, the lock says ${archive.size}`, retry: false };
    }
    const hash = createHash('sha256');
    let bytes = 0;
    const meter = new Transform({
      transform(chunk, _encoding, done) {
        bytes += chunk.length;
        if (bytes > archive.size) {
          done(new Error(`more than ${archive.size} bytes, the lock says ${archive.size}`));
          return;
        }
        hash.update(chunk);
        stall();
        done(null, chunk);
      },
    });
    try {
      await pipeline(Readable.fromWeb(response.body), meter, createWriteStream(file));
    } catch (error) {
      if (bytes > archive.size) return { problem: `${id}: ${message(error)}`, retry: false };
      throw error;
    }
    if (bytes !== archive.size)
      return { problem: `${id}: ${bytes} bytes, the lock says ${archive.size}`, retry: false };
    const actual = hash.digest('hex');
    if (actual !== archive.sha256)
      return { problem: `${id}: SHA-256 ${actual}, the lock says ${archive.sha256}`, retry: false };
    return { problem: '', retry: false };
  } catch (error) {
    return { problem: `${id}: ${message(error)}`, retry: true };
  } finally {
    clearTimeout(timer);
  }
}

// Downloads the archive into the file, trying up to ATTEMPTS times with a back-off; returns whether its size and hash
// match the lock's, after printing each problem.
async function download(id, archive, file) {
  for (let attempt = 1; ; attempt++) {
    const { problem, retry } = await downloadOnce(id, archive, file);
    if (problem === '') return true;
    say(problem);
    if (!retry || attempt >= ATTEMPTS) return false;
    await new Promise((done) => setTimeout(done, 200 * 2 ** attempt + Math.random() * 100));
  }
}

// Unpacks the archive, which download checked, into the folder without its top folder; returns '' or the problem.
function unpack(file, folder) {
  const descriptor = openSync(file, 'r');
  try {
    const result = spawnSync('tar', ['-x', '-z', '-f', '-', '--strip-components=1'], {
      cwd: folder,
      stdio: [descriptor, 'ignore', 'pipe'],
      encoding: 'utf8',
      timeout: TAR_TIMEOUT_MS,
    });
    if (result.error) return `tar failed: ${result.error.message}`;
    if (result.status !== 0) return `tar failed: ${(result.stderr ?? '').trim() || `exit ${result.status}`}`;
    return '';
  } finally {
    closeSync(descriptor);
  }
}

// Makes sure one toolchain is in the cache as the lock pins it; returns 'cached', 'downloaded' or 'failed'.
async function ensure(cache, id, archive) {
  if (cached(cache, id, archive)) return 'cached';
  const part = join(cache, `${id}.tar.gz.part`);
  const unpacking = join(cache, `${id}.unpacking`);
  const folder = join(cache, id);
  try {
    mkdirSync(cache, { recursive: true });
    rmSync(part, { force: true });
    if (!(await download(id, archive, part))) return 'failed';
    rmSync(unpacking, { recursive: true, force: true });
    mkdirSync(unpacking);
    const problem = unpack(part, unpacking);
    if (problem !== '') {
      say(`${id}: ${problem}`);
      return 'failed';
    }
    rmSync(join(cache, `${id}.json`), { force: true });
    rmSync(folder, { recursive: true, force: true });
    renameSync(unpacking, folder);
    writeFileSync(
      join(cache, `${id}.json`),
      `${JSON.stringify({ sha256: archive.sha256, url: archive.url }, null, 2)}\n`,
    );
    return 'downloaded';
  } catch (error) {
    say(`${id}: ${message(error)}`);
    return 'failed';
  } finally {
    rmSync(part, { force: true });
    rmSync(unpacking, { recursive: true, force: true });
  }
}

async function main(args) {
  let lockPath = join(ROOT, 'tools', 'toolchains.lock.json');
  let cache = join(ROOT, '.cache', 'toolchains');
  let platform = hostPlatform();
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
    } else if (arg === '--platform') {
      const value = args[++i];
      if (value === undefined) return fail('--platform needs a platform');
      platform = value;
    } else {
      return fail(`unknown option ${arg}`);
    }
  }

  let lock;
  try {
    lock = JSON.parse(readFileSync(lockPath, 'utf8'));
  } catch (error) {
    return fail(`cannot read the lock ${lockPath}: ${message(error)}`);
  }
  const toolchains = lock?.toolchains;
  if (typeof toolchains !== 'object' || toolchains === null || Array.isArray(toolchains)) {
    return fail(`the lock ${lockPath} has no toolchains object`);
  }
  const chosen = [];
  for (const [id, toolchain] of Object.entries(toolchains)) {
    const problem = validate(id, toolchain);
    if (problem !== '') return fail(problem);
    if (!Object.hasOwn(toolchain.archives, platform)) return fail(`${id}: the lock has no archive for ${platform}`);
    chosen.push([id, toolchain.archives[platform]]);
  }

  const counts = { cached: 0, downloaded: 0, failed: 0 };
  let tarChecked = false;
  for (const [id, archive] of chosen) {
    if (!tarChecked && !cached(cache, id, archive)) {
      if (spawnSync('tar', ['--version'], { stdio: 'ignore' }).error?.code === 'ENOENT') {
        say('tar is missing: it cannot be started');
        return 3;
      }
      tarChecked = true;
    }
    counts[await ensure(cache, id, archive)]++;
  }

  console.log(`toolchains: ${counts.cached} cached, ${counts.downloaded} downloaded, ${counts.failed} failed`);
  return counts.failed > 0 ? 1 : 0;
}

process.exitCode = await main(process.argv.slice(2));
