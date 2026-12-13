// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ORIGIN, serve, startChromium } from './browser.ts';

const NOT_FOUND = 404;
const SERVER_ERROR = 500;
/** A folder whose name ends in `.ts`, which `serve` takes for a file and fails to read. */
const FOLDER = 'folder.ts';
const MISSING_CHROMIUM = '/c64-test/no-chromium-here';

describe('serve', () => {
  it('serves a .ts file as text/javascript', async () => {
    const served = await serve(`${ORIGIN}/packages/web/src/presenter/frames.ts`);
    expect(served.contentType).toBe('text/javascript');
  });

  it('strips the types of a .ts file', async () => {
    const served = await serve(`${ORIGIN}/packages/web/src/presenter/frames.ts`);
    expect(served.body).not.toContain('readonly pixels: Uint8Array');
  });

  it('keeps the code of a .ts file', async () => {
    const served = await serve(`${ORIGIN}/packages/web/src/presenter/frames.ts`);
    expect(served.body).toContain('export class SharedFrames');
  });

  it('serves the test page as text/html', async () => {
    const served = await serve(`${ORIGIN}/test/web/presenter.html`);
    expect(served).toMatchObject({ status: 200, contentType: 'text/html' });
  });

  it('refuses another origin', async () => {
    const served = await serve('https://example.com/packages/web/src/presenter/frames.ts');
    expect(served.status).toBe(NOT_FOUND);
  });

  it('refuses a path that leaves the repository', async () => {
    const served = await serve(`${ORIGIN}/..%2f..%2fetc%2fhostname.ts`);
    expect(served.status).toBe(NOT_FOUND);
  });

  it('refuses a file of another type', async () => {
    const served = await serve(`${ORIGIN}/package.json`);
    expect(served.status).toBe(NOT_FOUND);
  });

  it('refuses a file that does not exist', async () => {
    const served = await serve(`${ORIGIN}/test/web/no-such-file.ts`);
    expect(served.status).toBe(NOT_FOUND);
  });
});

describe('serve, for a path it cannot read', () => {
  let root = '';

  beforeAll(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'c64-serve-'));
    await mkdir(path.join(root, FOLDER));
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('answers a server error', async () => {
    const served = await serve(`${ORIGIN}/${FOLDER}`, root);
    expect(served.status).toBe(SERVER_ERROR);
  });

  it('names the path and the error', async () => {
    const served = await serve(`${ORIGIN}/${FOLDER}`, root);
    expect(served.body.split(': ').slice(0, 2)).toEqual([FOLDER, 'EISDIR']);
  });
});

describe('startChromium', () => {
  it('names why Chromium does not start', async () => {
    expect(await startChromium(MISSING_CHROMIUM, false)).toMatch(/^Chromium does not start: /);
  });

  it('rejects where Chromium is required', async () => {
    await expect(startChromium(MISSING_CHROMIUM, true)).rejects.toThrow();
  });
});
