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

const SCRIPT = fileURLToPath(new URL('../../tools/fetch-toolchains.mjs', import.meta.url));

/**
 * Room for the child process a test starts, node running tools/fetch-toolchains.mjs and the tar it starts, or tar
 * packing the test's archive, while a full run loads the machine. A conservative bound, not a measurement: see the
 * test-timeout convention in AGENTS.md.
 */
const CHILD_TIMEOUT = 30_000;

/** Every platform the lock may name, so a test lock has an archive for the machine the tests run on. */
const PLATFORMS = ['x86_64-linux', 'arm64-linux', 'x86_64-windows', 'arm64-windows', 'x86_64-macos', 'arm64-macos'];

const dir = mkdtempSync(join(tmpdir(), 'c64-toolchains-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function sha(bytes: Buffer): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function archive(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { url: 'https://example.com/files/tool.tar.gz', size: 4, sha256: '0'.repeat(64), ...overrides };
}

/** A lock whose one toolchain, `tool`, has the archive for every platform. */
function toolLock(entry: Record<string, unknown>): unknown {
  return { toolchains: { tool: { archives: Object.fromEntries(PLATFORMS.map((platform) => [platform, entry])) } } };
}

let lockCount = 0;
function writeLock(lock: unknown): string {
  const lockFile = join(dir, `lock-${++lockCount}.json`);
  writeFileSync(lockFile, typeof lock === 'string' ? lock : JSON.stringify(lock));
  return lockFile;
}

describe('tools/fetch-toolchains.mjs refuses a malformed lock or command line', { timeout: CHILD_TIMEOUT }, () => {
  function runWithLock(lock: unknown, extra: string[] = []) {
    const cache = join(dir, `refused-${lockCount + 1}`);
    const result = spawnSync(process.execPath, [SCRIPT, '--lock', writeLock(lock), '--cache', cache, ...extra], {
      encoding: 'utf8',
    });
    return { ...result, cache };
  }

  it.each([
    ['lock that is not JSON', 'not json', 'cannot read the lock'],
    ['lock without a toolchains object', { toolchains: [] }, 'has no toolchains object'],
    ['toolchain named in upper case', { toolchains: { Tool: { archives: {} } } }, 'the toolchain "Tool" is not named'],
    ['toolchain that is not an object', { toolchains: { tool: 'x' } }, 'tool is not an object'],
    ['toolchain without archives', { toolchains: { tool: {} } }, 'tool: archives is not an object'],
    [
      'platform the lock may not name',
      { toolchains: { tool: { archives: { 'riscv64-linux': archive() } } } },
      'tool: the platform "riscv64-linux" is not',
    ],
    ['archive that is not an object', toolLock('x' as unknown as Record<string, unknown>), 'is not an object'],
    ['url over plain http', toolLock(archive({ url: 'http://example.com/tool.tar.gz' })), 'url is not'],
    ['url without a path', toolLock(archive({ url: 'https://example.com' })), 'url is not'],
    ['size of zero', toolLock(archive({ size: 0 })), 'size is not a positive integer'],
    ['size as a string', toolLock(archive({ size: '4' })), 'size is not a positive integer'],
    ['sha256 in upper case', toolLock(archive({ sha256: 'A'.repeat(64) })), 'sha256 is not'],
  ] as [string, unknown, string][])('exits 2 before any download for a %s', (_label, lock, text) => {
    const result = runWithLock(lock);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain(text);
    expect(existsSync(result.cache)).toBe(false);
  });

  it('exits 2 when the lock has no archive for the platform', () => {
    const result = runWithLock(toolLock(archive()), ['--platform', 'riscv64-linux']);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('tool: the lock has no archive for riscv64-linux');
    expect(existsSync(result.cache)).toBe(false);
  });

  it.each([
    [['--bogus'], 'unknown option --bogus'],
    [['--lock'], '--lock needs a file'],
    [['--cache'], '--cache needs a folder'],
    [['--platform'], '--platform needs a platform'],
  ])('exits 2 for the arguments %j', (args, text) => {
    const result = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain(text);
  });
});

describe('tools/fetch-toolchains.mjs downloads, checks and unpacks an archive', { timeout: CHILD_TIMEOUT }, () => {
  const CACHE = join(dir, 'cache');
  /** The archive's top folder, which the script leaves out, and the files it holds. */
  const TOP = 'tool-1.0-test';
  const VERSION = 'tool 1.0\n';
  const TOOL = 'the tool\n';
  /** A gzipped tar of TOP, which tar packs in beforeAll. */
  let GOOD = Buffer.alloc(0);
  /** Bytes that are not an archive. */
  const NOT_ARCHIVE = Buffer.from('not an archive\n');
  /** How many times tools/fetch-toolchains.mjs tries a download, its ATTEMPTS, which the script doesn't export. */
  const ATTEMPTS = 3;

  let requests = 0;
  let flakyRequests = 0;
  let limitedRequests = 0;
  let baseUrl = '';
  const server = createServer((request, response) => {
    requests++;
    if (request.url === '/files/flaky.tar.gz' && ++flakyRequests === 1) {
      response.writeHead(503);
      response.end();
    } else if (request.url === '/files/limited.tar.gz' && ++limitedRequests === 1) {
      response.writeHead(429);
      response.end();
    } else if (request.url === '/files/down.tar.gz') {
      response.writeHead(503);
      response.end();
    } else if (
      request.url === '/files/tool.tar.gz' ||
      request.url === '/files/flaky.tar.gz' ||
      request.url === '/files/limited.tar.gz'
    ) {
      response.writeHead(200, { 'content-length': GOOD.length });
      response.end(GOOD);
    } else if (request.url === '/files/unsized.tar.gz') {
      // No content-length: the response is chunked, so only the bytes that arrive tell its size.
      response.writeHead(200);
      response.write(GOOD);
      response.end(GOOD);
    } else if (request.url === '/files/broken.tar.gz') {
      response.writeHead(200, { 'content-length': NOT_ARCHIVE.length });
      response.end(NOT_ARCHIVE);
    } else {
      response.writeHead(404);
      response.end();
    }
  });

  beforeAll(async () => {
    const source = join(dir, 'source');
    mkdirSync(join(source, TOP, 'bin'), { recursive: true });
    writeFileSync(join(source, TOP, 'VERSION'), VERSION);
    writeFileSync(join(source, TOP, 'bin', 'tool.txt'), TOOL);
    const packed = spawnSync('tar', ['-c', '-z', '-f', '-', TOP], { cwd: source });
    expect(packed.status, String(packed.stderr)).toBe(0);
    GOOD = packed.stdout;
    await new Promise<void>((done) => {
      server.listen(0, '127.0.0.1', done);
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }, CHILD_TIMEOUT);

  afterAll(async () => {
    // A child that a timed-out test left running holds its connection open, which close would wait for.
    server.closeAllConnections();
    await new Promise<void>((done) => {
      server.close(() => done());
    });
  });

  beforeEach(() => {
    rmSync(CACHE, { recursive: true, force: true });
    requests = 0;
    flakyRequests = 0;
    limitedRequests = 0;
  });

  function good(overrides: Record<string, unknown> = {}): string {
    return writeLock(
      toolLock(archive({ url: `${baseUrl}/files/tool.tar.gz`, size: GOOD.length, sha256: sha(GOOD), ...overrides })),
    );
  }

  // Asynchronous: spawnSync would block the event loop, so the server in this process could never answer.
  function run(
    args: string[],
    env: NodeJS.ProcessEnv = process.env,
  ): Promise<{ status: number | null; stdout: string; stderr: string }> {
    return new Promise((done) => {
      const child = spawn(process.execPath, [SCRIPT, ...args, '--cache', CACHE], { env });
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

  /** The files the cache holds besides the toolchain's folder and its stamp, such as a partial download. */
  function leftovers(): boolean[] {
    return [existsSync(join(CACHE, 'tool.tar.gz.part')), existsSync(join(CACHE, 'tool.unpacking'))];
  }

  it('unpacks an archive whose size and hash match into its folder, without its top folder', async () => {
    const result = await run(['--lock', good()]);

    expect([result.status, result.stdout.trim()]).toEqual([0, 'toolchains: 0 cached, 1 downloaded, 0 failed']);
    expect(readFileSync(join(CACHE, 'tool', 'VERSION'), 'utf8')).toBe(VERSION);
    expect(readFileSync(join(CACHE, 'tool', 'bin', 'tool.txt'), 'utf8')).toBe(TOOL);
  });

  it("writes a stamp that names the archive's hash", async () => {
    await run(['--lock', good()]);

    expect(JSON.parse(readFileSync(join(CACHE, 'tool.json'), 'utf8')).sha256).toBe(sha(GOOD));
  });

  it('deletes the archive and the folder it unpacked into', async () => {
    await run(['--lock', good()]);

    expect(leftovers()).toEqual([false, false]);
  });

  it('keeps a toolchain whose stamp names the archive without a request', async () => {
    const lock = good();
    await run(['--lock', lock]);
    requests = 0;

    const result = await run(['--lock', lock]);

    expect([result.status, result.stdout.trim()]).toEqual([0, 'toolchains: 1 cached, 0 downloaded, 0 failed']);
    expect(requests).toBe(0);
  });

  it('fetches a toolchain again whose folder is gone', async () => {
    const lock = good();
    await run(['--lock', lock]);
    rmSync(join(CACHE, 'tool'), { recursive: true, force: true });

    const result = await run(['--lock', lock]);

    expect([result.status, readFileSync(join(CACHE, 'tool', 'VERSION'), 'utf8')]).toEqual([0, VERSION]);
  });

  it('replaces a toolchain whose stamp names another archive', async () => {
    mkdirSync(join(CACHE, 'tool'), { recursive: true });
    writeFileSync(join(CACHE, 'tool', 'stale.txt'), 'stale\n');
    writeFileSync(join(CACHE, 'tool.json'), JSON.stringify({ sha256: '0'.repeat(64) }));

    const result = await run(['--lock', good()]);

    expect([result.status, existsSync(join(CACHE, 'tool', 'stale.txt'))]).toEqual([0, false]);
  });

  it('keeps the earlier toolchain and its stamp when the new archive is refused', async () => {
    await run(['--lock', good()]);

    const result = await run(['--lock', good({ sha256: '1'.repeat(64) })]);

    const stamp = JSON.parse(readFileSync(join(CACHE, 'tool.json'), 'utf8'));
    expect([result.status, readFileSync(join(CACHE, 'tool', 'VERSION'), 'utf8'), stamp.sha256]).toEqual([
      1,
      VERSION,
      sha(GOOD),
    ]);
  });

  it('refuses a download whose hash differs and unpacks nothing', async () => {
    const other = '1'.repeat(64);
    const result = await run(['--lock', good({ sha256: other })]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`tool: SHA-256 ${sha(GOOD)}, the lock says ${other}`);
    expect(result.stdout.trim()).toBe('toolchains: 0 cached, 0 downloaded, 1 failed');
    expect([existsSync(join(CACHE, 'tool')), ...leftovers()]).toEqual([false, false, false]);
  });

  it('refuses a download whose length differs from the size and unpacks nothing', async () => {
    const result = await run(['--lock', good({ size: GOOD.length + 1 })]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`tool: ${GOOD.length} bytes, the lock says ${GOOD.length + 1}`);
    expect([existsSync(join(CACHE, 'tool')), ...leftovers()]).toEqual([false, false, false]);
  });

  it('stops a download without a length once it runs past the size', async () => {
    const url = `${baseUrl}/files/unsized.tar.gz`;
    const result = await run(['--lock', good({ url })]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`tool: more than ${GOOD.length} bytes, the lock says ${GOOD.length}`);
    expect([existsSync(join(CACHE, 'tool')), ...leftovers()]).toEqual([false, false, false]);
  });

  it('refuses a download without a length that ends short of the size', async () => {
    const url = `${baseUrl}/files/unsized.tar.gz`;
    const result = await run(['--lock', good({ url, size: GOOD.length * 3 })]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`tool: ${GOOD.length * 2} bytes, the lock says ${GOOD.length * 3}`);
  });

  it('fails on an HTTP error without trying again', async () => {
    const url = `${baseUrl}/files/gone.tar.gz`;
    const result = await run(['--lock', good({ url })]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`tool: HTTP 404 from ${url}`);
    expect(requests).toBe(1);
  });

  it('tries again after a 503', async () => {
    const result = await run(['--lock', good({ url: `${baseUrl}/files/flaky.tar.gz` })]);

    expect([result.status, result.stdout.trim()]).toEqual([0, 'toolchains: 0 cached, 1 downloaded, 0 failed']);
    expect(requests).toBe(2);
  });

  it('tries again after a 429', async () => {
    const result = await run(['--lock', good({ url: `${baseUrl}/files/limited.tar.gz` })]);

    expect([result.status, result.stdout.trim()], result.stderr).toEqual([
      0,
      'toolchains: 0 cached, 1 downloaded, 0 failed',
    ]);
    expect(requests).toBe(2);
  });

  it('gives up with exit 1 after its last try when every request answers 503', async () => {
    const result = await run(['--lock', good({ url: `${baseUrl}/files/down.tar.gz` })]);

    expect([result.status, requests], result.stderr).toEqual([1, ATTEMPTS]);
  });

  it('fails when the connection is refused', async () => {
    const closed = createServer();
    await new Promise<void>((done) => {
      closed.listen(0, '127.0.0.1', done);
    });
    const port = (closed.address() as AddressInfo).port;
    await new Promise<void>((done) => {
      closed.close(() => done());
    });

    const result = await run(['--lock', good({ url: `http://127.0.0.1:${port}/files/tool.tar.gz` })]);

    expect(result.status).toBe(1);
    expect(result.stdout.trim()).toBe('toolchains: 0 cached, 0 downloaded, 1 failed');
    expect(existsSync(join(CACHE, 'tool'))).toBe(false);
  });

  it('fails when tar cannot unpack an archive whose hash matches, and keeps no folder', async () => {
    const url = `${baseUrl}/files/broken.tar.gz`;
    const result = await run(['--lock', good({ url, size: NOT_ARCHIVE.length, sha256: sha(NOT_ARCHIVE) })]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('tool: tar failed: ');
    expect([existsSync(join(CACHE, 'tool')), existsSync(join(CACHE, 'tool.json')), ...leftovers()]).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  it('exits 3 before any download when tar cannot be started', async () => {
    const env: NodeJS.ProcessEnv = {};
    for (const [name, value] of Object.entries(process.env)) {
      if (name.toUpperCase() !== 'PATH') env[name] = value;
    }

    const result = await run(['--lock', good()], { ...env, PATH: '' });

    expect([result.status, result.stderr.trim()]).toEqual([
      3,
      'fetch-toolchains: tar is missing: it cannot be started',
    ]);
    expect(requests).toBe(0);
  });
});

describe('tools/toolchains.lock.json', () => {
  const ROOT = fileURLToPath(new URL('../../', import.meta.url));
  const lock = JSON.parse(readFileSync(join(ROOT, 'tools', 'toolchains.lock.json'), 'utf8')) as {
    toolchains: Record<string, Record<string, unknown> & { archives: Record<string, Record<string, unknown>> }>;
  };
  const RELEASE = 'https://github.com/WebAssembly/wasi-sdk/releases/download/wasi-sdk-35/';

  it('pins the release wasi-sdk 35 by its tag and commit', () => {
    const { archives: _archives, ...release } = lock.toolchains['wasi-sdk'] ?? { archives: {} };
    expect([Object.keys(lock.toolchains), release]).toEqual([
      ['wasi-sdk'],
      {
        version: '35.0',
        tag: 'wasi-sdk-35',
        commit: 'cd0673eeb91c404ee808e4215dbc157ee9a5cca4',
        released: '2026-12-11',
        license: 'Apache-2.0',
        reference: 'docs/references/resid-fp.md',
      },
    ]);
  });

  it("pins the size and SHA-256 of each of the release's six archives", () => {
    const archives = Object.entries(lock.toolchains['wasi-sdk']?.archives ?? {});
    expect(archives.map(([platform, archive]) => [platform, archive.url, archive.size, archive.sha256])).toEqual([
      [
        'x86_64-linux',
        `${RELEASE}wasi-sdk-35.0-x86_64-linux.tar.gz`,
        195366330,
        '92848e3c1e3ba924d88489232ab916af7e7ff143ae9dd5f0e437ee0ba4e88d72',
      ],
      [
        'arm64-linux',
        `${RELEASE}wasi-sdk-35.0-arm64-linux.tar.gz`,
        195694314,
        '9f80f1cf1a9fcbcd205a9ac1f0a73b3e979b1f21a91838969429a4fd6401c76d',
      ],
      [
        'x86_64-windows',
        `${RELEASE}wasi-sdk-35.0-x86_64-windows.tar.gz`,
        674205817,
        '1b7b1a913800d15a033e70ec0d2ea5809023e683e08d0d57fd88c752545935ab',
      ],
      [
        'arm64-windows',
        `${RELEASE}wasi-sdk-35.0-arm64-windows.tar.gz`,
        674810302,
        '954213d3a1dd008ae82d0b028a1721f51dc1dd4c41b1ec12595b8c7ebff4e7c5',
      ],
      [
        'x86_64-macos',
        `${RELEASE}wasi-sdk-35.0-x86_64-macos.tar.gz`,
        181040218,
        '6499bc021cfe4d9130505ea54e3fa2334c994db8839051fb400eefbbe55f3b52',
      ],
      [
        'arm64-macos',
        `${RELEASE}wasi-sdk-35.0-arm64-macos.tar.gz`,
        178394605,
        '257b6c4cf1fa06006418c59e7c53a5ccf7d7020a8f18698ddef5550c17db3109',
      ],
    ]);
  });

  it('is fetched into a folder that Git ignores', { timeout: CHILD_TIMEOUT }, () => {
    const result = spawnSync('git', ['check-ignore', '-q', '.cache/toolchains/wasi-sdk/VERSION'], { cwd: ROOT });
    expect(result.status).toBe(0);
  });
});
