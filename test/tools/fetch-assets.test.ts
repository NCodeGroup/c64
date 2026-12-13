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
import { ROM_SIZES } from '../../packages/web/src/lookups/roms.ts';

const SCRIPT = fileURLToPath(new URL('../../tools/fetch-assets.mjs', import.meta.url));

/**
 * Room for the child process a test starts, node running tools/fetch-assets.mjs or git check-ignore, while a full run
 * loads the machine. A conservative bound, not a measurement: see the test-timeout convention in
 * AGENTS.md.
 */
const CHILD_TIMEOUT = 30_000;

const dir = mkdtempSync(join(tmpdir(), 'c64-assets-'));

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

function entry(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'sample',
    url: 'https://example.com/files/sample.bin',
    size: 4,
    sha256: '0'.repeat(64),
    license: 'MIT',
    path: 'files/sample.bin',
    ...overrides,
  };
}

function runWithLock(caseNumber: number, lock: unknown, extra: string[] = []) {
  const lockFile = join(dir, `${caseNumber}.json`);
  writeFileSync(lockFile, typeof lock === 'string' ? lock : JSON.stringify(lock));
  const out = join(dir, `out-${caseNumber}`);
  const result = spawnSync(process.execPath, [SCRIPT, ...extra, '--lock', lockFile, '--out', out], {
    encoding: 'utf8',
  });
  return { ...result, out };
}

describe('tools/fetch-assets.mjs refuses a malformed lock or command line', { timeout: CHILD_TIMEOUT }, () => {
  it.each([
    ['lock without an assets array', 1, {}, 'has no assets array'],
    ['lock that is not JSON', 2, 'not json', 'cannot read the lock'],
    ['entry that is not an object', 3, { assets: ['x'] }, 'assets[0] is not an object'],
    ['id in upper case', 4, { assets: [entry({ id: 'Sample' })] }, 'id is not'],
    ['url over plain http', 5, { assets: [entry({ url: 'http://example.com/a.bin' })] }, 'url is not'],
    ['url without a path', 6, { assets: [entry({ url: 'https://example.com' })] }, 'url is not'],
    ['size of zero', 7, { assets: [entry({ size: 0 })] }, 'size is not'],
    ['size as a string', 8, { assets: [entry({ size: '4' })] }, 'size is not'],
    ['sha256 in upper case', 9, { assets: [entry({ sha256: 'A'.repeat(64) })] }, 'sha256 is not'],
    ['empty license', 10, { assets: [entry({ license: '' })] }, 'license is not'],
    ['path that climbs', 11, { assets: [entry({ path: '../sample.bin' })] }, 'path is not'],
    ['path with a .. segment', 12, { assets: [entry({ path: 'files/../sample.bin' })] }, 'path is not'],
    ['absolute path', 13, { assets: [entry({ path: '/sample.bin' })] }, 'path is not'],
    ['id listed twice', 14, { assets: [entry(), entry({ path: 'other.bin' })] }, 'the id is listed twice'],
    ['path listed twice', 15, { assets: [entry(), entry({ id: 'other' })] }, 'is listed twice'],
  ] as [string, number, unknown, string][])(
    'exits 2 before any download for a %s',
    (_label, caseNumber, lock, text) => {
      const result = runWithLock(caseNumber, lock);

      expect(result.status).toBe(2);
      expect(result.stderr).toContain(text);
      expect(existsSync(result.out)).toBe(false);
    },
  );

  it('exits 2 for an id the lock lacks', () => {
    const result = runWithLock(16, { assets: [entry()] }, ['missing-id']);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('the lock has no asset "missing-id"');
    expect(existsSync(result.out)).toBe(false);
  });

  it.each([
    [['--bogus'], 'unknown option --bogus'],
    [['--lock'], '--lock needs a file'],
    [['--out'], '--out needs a folder'],
  ])('exits 2 for the arguments %j', (args, text) => {
    const result = spawnSync(process.execPath, [SCRIPT, ...args], { encoding: 'utf8' });

    expect(result.status).toBe(2);
    expect(result.stderr).toContain(text);
  });
});

describe('tools/fetch-assets.mjs downloads and checks files', { timeout: CHILD_TIMEOUT }, () => {
  const OUT = join(dir, 'download');
  const GOOD = Buffer.from('the good file\n');
  const OTHER = Buffer.from('another file\n');

  function sha(bytes: Buffer): string {
    return createHash('sha256').update(bytes).digest('hex');
  }

  let requests = 0;
  let flakyRequests = 0;
  let baseUrl = '';
  const server = createServer((request, response) => {
    requests++;
    if (request.url === '/files/flaky.bin' && ++flakyRequests === 1) {
      response.writeHead(503);
      response.end();
    } else if (
      request.url === '/files/good.bin' ||
      request.url === '/files/second.bin' ||
      request.url === '/files/flaky.bin'
    ) {
      response.writeHead(200);
      response.end(GOOD);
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
  });

  beforeEach(() => {
    rmSync(OUT, { recursive: true, force: true });
    requests = 0;
    flakyRequests = 0;
  });

  let lockCount = 0;
  function lockOf(...entries: Record<string, unknown>[]): string {
    const lockFile = join(dir, `download-${++lockCount}.json`);
    writeFileSync(lockFile, JSON.stringify({ assets: entries }));
    return lockFile;
  }

  function good(overrides: Record<string, unknown> = {}): Record<string, unknown> {
    return entry({
      id: 'good',
      url: `${baseUrl}/files/good.bin`,
      size: GOOD.length,
      sha256: sha(GOOD),
      path: 'roms/good.bin',
      ...overrides,
    });
  }

  // Asynchronous: spawnSync would block the event loop, so the server in this process could never answer.
  function run(args: string[]): Promise<{ status: number | null; stdout: string; stderr: string }> {
    return new Promise((done) => {
      const child = spawn(process.execPath, [SCRIPT, ...args, '--out', OUT]);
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

  it('downloads a file whose size and hash match into its path', async () => {
    const result = await run(['--lock', lockOf(good())]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('assets: 0 cached, 1 downloaded, 0 failed');
    expect(readFileSync(join(OUT, 'roms', 'good.bin'))).toEqual(GOOD);
    expect(existsSync(join(OUT, 'roms', 'good.bin.part'))).toBe(false);
  });

  it('keeps a file whose size and hash match without a request', async () => {
    mkdirSync(join(OUT, 'roms'), { recursive: true });
    writeFileSync(join(OUT, 'roms', 'good.bin'), GOOD);

    const result = await run(['--lock', lockOf(good())]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('assets: 1 cached, 0 downloaded, 0 failed');
    expect(requests).toBe(0);
  });

  it('requests a cached path it cannot read as a file again', async () => {
    mkdirSync(join(OUT, 'roms', 'good.bin'), { recursive: true });

    await run(['--lock', lockOf(good())]);

    expect(requests).toBe(1);
  });

  it('replaces a file whose hash differs', async () => {
    mkdirSync(join(OUT, 'roms'), { recursive: true });
    writeFileSync(join(OUT, 'roms', 'good.bin'), 'stale');

    const result = await run(['--lock', lockOf(good())]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('assets: 0 cached, 1 downloaded, 0 failed');
    expect(readFileSync(join(OUT, 'roms', 'good.bin'))).toEqual(GOOD);
  });

  it('refuses a download whose hash differs and writes nothing', async () => {
    const result = await run(['--lock', lockOf(good({ sha256: sha(OTHER) }))]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`good: SHA-256 ${sha(GOOD)}, the lock says ${sha(OTHER)}`);
    expect(result.stdout).toContain('assets: 0 cached, 0 downloaded, 1 failed');
    expect(existsSync(join(OUT, 'roms', 'good.bin'))).toBe(false);
  });

  it('refuses a download whose size differs and writes nothing', async () => {
    const result = await run(['--lock', lockOf(good({ size: GOOD.length + 1 }))]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`good: ${GOOD.length} bytes, the lock says ${GOOD.length + 1}`);
    expect(existsSync(join(OUT, 'roms', 'good.bin'))).toBe(false);
  });

  it('fails on an HTTP error', async () => {
    const result = await run(['--lock', lockOf(good({ url: `${baseUrl}/files/gone.bin` }))]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`good: HTTP 404 from ${baseUrl}/files/gone.bin`);
    expect(existsSync(join(OUT, 'roms', 'good.bin'))).toBe(false);
    expect(requests).toBe(1);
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

    const result = await run(['--lock', lockOf(good({ url: `http://127.0.0.1:${port}/files/good.bin` }))]);

    expect(result.status).toBe(1);
    expect(result.stderr).toContain('good: ');
    expect(result.stdout).toContain('assets: 0 cached, 0 downloaded, 1 failed');
    expect(existsSync(join(OUT, 'roms', 'good.bin'))).toBe(false);
  });

  it('tries again after a 503', async () => {
    const result = await run(['--lock', lockOf(good({ url: `${baseUrl}/files/flaky.bin` }))]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('assets: 0 cached, 1 downloaded, 0 failed');
    expect(requests).toBe(2);
    expect(readFileSync(join(OUT, 'roms', 'good.bin'))).toEqual(GOOD);
  });

  it('fetches only the ids it is given', async () => {
    const second = good({ id: 'second', url: `${baseUrl}/files/second.bin`, path: 'roms/second.bin' });

    const result = await run(['second', '--lock', lockOf(good(), second)]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('assets: 0 cached, 1 downloaded, 0 failed');
    expect(existsSync(join(OUT, 'roms', 'second.bin'))).toBe(true);
    expect(existsSync(join(OUT, 'roms', 'good.bin'))).toBe(false);
  });
});

describe('packages/web/assets.lock.json', () => {
  const ROOT = fileURLToPath(new URL('../../', import.meta.url));
  const LOCK = join(ROOT, 'packages', 'web', 'assets.lock.json');
  const lock = JSON.parse(readFileSync(LOCK, 'utf8')) as { assets: Record<string, unknown>[] };
  const OPEN_ROMS = 'https://raw.githubusercontent.com/MEGA65/open-roms/ad178dbe4d48cd6a317737a8e0e7e662f7e33d32/';
  const LGPL = 'LGPL-3.0-or-later';

  it("pins the Open ROMs' generic set and their licence files at ADR-1012's commit", () => {
    expect(lock.assets.map((asset) => [asset.id, asset.url, asset.size, asset.license, asset.path])).toEqual([
      [
        'open-roms-kernal',
        `${OPEN_ROMS}bin/kernal_generic.rom`,
        ROM_SIZES.kernal,
        LGPL,
        'roms/open-roms/kernal_generic.rom',
      ],
      [
        'open-roms-basic',
        `${OPEN_ROMS}bin/basic_generic.rom`,
        ROM_SIZES.basic,
        LGPL,
        'roms/open-roms/basic_generic.rom',
      ],
      [
        'open-roms-chargen',
        `${OPEN_ROMS}bin/chargen_openroms.rom`,
        ROM_SIZES.chargen,
        LGPL,
        'roms/open-roms/chargen_openroms.rom',
      ],
      ['open-roms-license', `${OPEN_ROMS}LICENSE`, 2162, LGPL, 'roms/open-roms/LICENSE'],
      ['open-roms-copying', `${OPEN_ROMS}COPYING`, 35150, LGPL, 'roms/open-roms/COPYING'],
      ['open-roms-copying-lesser', `${OPEN_ROMS}COPYING.LESSER`, 7653, LGPL, 'roms/open-roms/COPYING.LESSER'],
    ]);
  });

  it('lists only paths that Git ignores', { timeout: CHILD_TIMEOUT }, () => {
    for (const asset of lock.assets) {
      const result = spawnSync('git', ['check-ignore', '-q', `packages/web/public/${asset.path}`], { cwd: ROOT });
      expect(result.status, String(asset.path)).toBe(0);
    }
  });
});
