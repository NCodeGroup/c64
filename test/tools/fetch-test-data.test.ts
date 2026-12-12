// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

const SCRIPT = fileURLToPath(new URL('../../tools/fetch-test-data.mjs', import.meta.url));
const CACHE = fileURLToPath(new URL('../../.cache/test-data/', import.meta.url));

/**
 * Room for each test's child process, node running tools/fetch-test-data.mjs, while a full run loads the machine. A
 * conservative bound, not a measurement: see the test-timeout convention in AGENTS.md.
 */
const NODE_TIMEOUT = 30_000;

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

function runWithLock(caseNumber: number, name: string, set: unknown) {
  const lockFile = join(dir, `${caseNumber}.json`);
  writeFileSync(lockFile, JSON.stringify({ sets: { [name]: set } }));
  return spawnSync(process.execPath, [SCRIPT, name, '--lock', lockFile], { encoding: 'utf8' });
}

describe('tools/fetch-test-data.mjs refuses a malformed lock', { timeout: NODE_TIMEOUT }, () => {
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
      'file name with an empty segment',
      9,
      'refusal-check',
      { ...base(), files: { 'a//b': '0'.repeat(64) } },
      'is not safe',
    ],
    [
      'file name that starts with a slash',
      20,
      'refusal-check',
      { ...base(), files: { '/a': '0'.repeat(64) } },
      'is not safe',
    ],
    [
      'file name that ends with a slash',
      21,
      'refusal-check',
      { ...base(), files: { 'a/': '0'.repeat(64) } },
      'is not safe',
    ],
    [
      'file name with a climbing folder',
      22,
      'refusal-check',
      { ...base(), files: { '../x': '0'.repeat(64) } },
      'is not safe',
    ],
    ['hash too short', 10, 'refusal-check', { ...base(), files: { '00.json': '0'.repeat(63) } }, 'hash is not'],
    ['hash in upper case', 11, 'refusal-check', { ...base(), files: { '00.json': 'A'.repeat(64) } }, 'hash is not'],
    ['empty files', 12, 'refusal-check', { ...base(), files: {} }, 'files is empty'],
    ['set name with an underscore', 13, 'Bad_Name', base(), 'set name'],
    ['path with a . segment', 14, 'refusal-check', { ...base(), path: '6502/./v1' }, 'path is not'],
    ['files as an array', 15, 'refusal-check', { ...base(), files: ['00.json'] }, 'files is not an object'],
    ['file named ..', 16, 'refusal-check', { ...base(), files: { '..': '0'.repeat(64) } }, 'is not safe'],
    ['file named .', 17, 'refusal-check', { ...base(), files: { '.': '0'.repeat(64) } }, 'is not safe'],
    ['hash that is a number', 18, 'refusal-check', { ...base(), files: { '00.json': 0 } }, 'hash is not'],
    ['set that is not an object', 19, 'refusal-check', 'not a set', 'the set is not an object'],
  ] as [string, number, string, unknown, string][])(
    'exits 2 before any download for a %s',
    (_label, caseNumber, name, set, text) => {
      const result = runWithLock(caseNumber, name, set);

      expect(result.status).toBe(2);
      expect(result.stderr).toContain(text);
      expect(existsSync(join(CACHE, name))).toBe(false);
    },
  );
});

describe('tools/fetch-test-data.mjs downloads and checks files', { timeout: NODE_TIMEOUT }, () => {
  const SET = 'fetch-check';
  const FOLDER = join(CACHE, SET);
  const COMMIT = 'a'.repeat(40);
  const GOOD = Buffer.from('the good file\n');
  const OTHER = Buffer.from('another file\n');
  const NESTED = Buffer.from('a file in a subfolder\n');

  function sha(bytes: Buffer): string {
    return createHash('sha256').update(bytes).digest('hex');
  }

  let requests = 0;
  let baseUrl = '';
  const server = createServer((request, response) => {
    requests++;
    if (request.url === `/example/fixtures/${COMMIT}/data/good.bin`) {
      response.writeHead(200);
      response.end(GOOD);
    } else if (request.url === `/example/fixtures/${COMMIT}/a/b/c.prg`) {
      response.writeHead(200);
      response.end(NESTED);
    } else {
      response.writeHead(404);
      response.end();
    }
  });

  beforeAll(async () => {
    await new Promise<void>((done) => {
      server.listen(0, '127.0.0.1', done);
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((done) => {
      server.close(() => done());
    });
    rmSync(FOLDER, { recursive: true, force: true });
  });

  beforeEach(() => {
    rmSync(FOLDER, { recursive: true, force: true });
    requests = 0;
  });

  let lockCount = 0;
  function lockOf(files: Record<string, string>, path = 'data'): string {
    const lockFile = join(dir, `download-${++lockCount}.json`);
    writeFileSync(
      lockFile,
      JSON.stringify({
        sets: { [SET]: { repository: 'example/fixtures', commit: COMMIT, path, license: 'MIT', files } },
      }),
    );
    return lockFile;
  }

  // Asynchronous: spawnSync would block the event loop, so the server in this process could never answer.
  function run(args: string[]): Promise<{ status: number | null; stdout: string; stderr: string }> {
    return new Promise((done) => {
      const child = spawn(process.execPath, [SCRIPT, ...args]);
      let stdout = '';
      let stderr = '';
      child.stdout.setEncoding('utf8');
      child.stderr.setEncoding('utf8');
      child.stdout.on('data', (chunk: string) => {
        stdout += chunk;
      });
      child.stderr.on('data', (chunk: string) => {
        stderr += chunk;
      });
      child.on('close', (status) => done({ status, stdout, stderr }));
    });
  }

  function stale(): void {
    mkdirSync(FOLDER, { recursive: true });
    writeFileSync(join(FOLDER, 'good.bin'), 'stale');
  }

  it('downloads a file whose hash matches', async () => {
    const result = await run([SET, '--lock', lockOf({ 'good.bin': sha(GOOD) }), '--base-url', baseUrl]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('fetch-check: 0 cached, 1 downloaded, 0 failed');
    expect(readFileSync(join(FOLDER, 'good.bin'))).toEqual(GOOD);
    expect(existsSync(join(FOLDER, 'good.bin.part'))).toBe(false);
  });

  it('downloads a file in a subfolder of the repository root into the same folders', async () => {
    const result = await run([SET, '--lock', lockOf({ 'a/b/c.prg': sha(NESTED) }, ''), '--base-url', baseUrl]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('0 cached, 1 downloaded, 0 failed');
    expect(readFileSync(join(FOLDER, 'a', 'b', 'c.prg'))).toEqual(NESTED);
    expect(existsSync(join(FOLDER, 'a', 'b', 'c.prg.part'))).toBe(false);
  });

  it('keeps a cached file whose hash matches without a request', async () => {
    mkdirSync(FOLDER, { recursive: true });
    writeFileSync(join(FOLDER, 'good.bin'), GOOD);

    const result = await run([SET, '--lock', lockOf({ 'good.bin': sha(GOOD) }), '--base-url', baseUrl]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('1 cached, 0 downloaded, 0 failed');
    expect(requests).toBe(0);
  });

  it('requests a cached path it cannot read as a file again', async () => {
    mkdirSync(join(FOLDER, 'good.bin'), { recursive: true });

    await run([SET, '--lock', lockOf({ 'good.bin': sha(GOOD) }), '--base-url', baseUrl]);

    expect(requests).toBe(1);
  });

  it('refuses a download whose hash differs', async () => {
    const result = await run([SET, '--lock', lockOf({ 'good.bin': sha(OTHER) }), '--base-url', baseUrl]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(sha(GOOD));
    expect(result.stderr).toContain(sha(OTHER));
    expect(existsSync(join(FOLDER, 'good.bin'))).toBe(false);
    expect(existsSync(join(FOLDER, 'good.bin.part'))).toBe(false);
  });

  it('replaces a stale cached file with a matching download', async () => {
    stale();

    const result = await run([SET, '--lock', lockOf({ 'good.bin': sha(GOOD) }), '--base-url', baseUrl]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('0 cached, 1 downloaded, 0 failed');
    expect(readFileSync(join(FOLDER, 'good.bin'))).toEqual(GOOD);
  });

  it("keeps a stale cached file when the download's hash differs", async () => {
    stale();

    const result = await run([SET, '--lock', lockOf({ 'good.bin': sha(OTHER) }), '--base-url', baseUrl]);

    expect(result.status).toBe(1);
    expect(readFileSync(join(FOLDER, 'good.bin'), 'utf8')).toBe('stale');
    expect(existsSync(join(FOLDER, 'good.bin.part'))).toBe(false);
  });

  it('fails on an HTTP error and names its status', async () => {
    const result = await run([SET, '--lock', lockOf({ 'missing.bin': sha(GOOD) }), '--base-url', baseUrl]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('HTTP 404');
  });

  it('fails when the request itself fails', async () => {
    const result = await run([SET, '--lock', lockOf({ 'good.bin': sha(GOOD) }), '--base-url', 'http://127.0.0.1:1']);

    expect(result.status).toBe(1);
    expect(result.stdout).toContain('0 cached, 0 downloaded, 1 failed');
  });

  const valid = lockOf({ 'good.bin': sha(GOOD) });

  it.each([
    ['an unknown option', [SET, '--nope'], 'unknown option'],
    ['--lock without a file', [SET, '--lock'], '--lock needs a file'],
    ['two set names', [SET, 'other', '--lock', valid], 'only one set'],
    ['a set the lock lacks', ['no-such-set', '--lock', valid], 'has no set'],
    ['an unreadable lock', [SET, '--lock', join(dir, 'absent.json')], 'cannot read the lock'],
    [
      "a base URL that isn't allowed",
      [SET, '--lock', valid, '--base-url', 'https://example.com'],
      '--base-url must be',
    ],
    ['--base-url without a URL', [SET, '--lock', valid, '--base-url'], '--base-url needs a URL'],
  ] as [string, string[], string][])('exits 2 on a usage error: %s', async (_label, args, text) => {
    const result = await run(args);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain(text);
  });
});
