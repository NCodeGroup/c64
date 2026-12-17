// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ORIGIN, serve, serveBuild, startChromium } from './browser.ts';

const NOT_FOUND = 404;
const SERVER_ERROR = 500;
/** A folder whose name ends in `.ts`, which `serve` takes for a file and fails to read. */
const FOLDER = 'folder.ts';
const MISSING_CHROMIUM = '/c64-test/no-chromium-here';
/** A folder whose name ends in `.js`, which `serveBuild` takes for a file and fails to read. */
const BUILD_FOLDER = 'folder.js';
const INDEX_TEXT = '<!doctype html><title>site</title>';
const SCRIPT_TEXT = 'export const site = 1;';
/** The bytes of a font file in the site: the signature a WOFF2 file starts with. */
const FONT_BYTES = Buffer.from('wOF2');
/** The bytes of a module in the site: the magic a WebAssembly module starts with. */
const MODULE_BYTES = Buffer.from([0x00, 0x61, 0x73, 0x6d]);
/** A script both in the site's root and in the folder that holds the site, which a path that leaves the site reaches. */
const OUTSIDE = 'outside.js';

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

describe('serveBuild', () => {
  let base = '';
  let site = '';

  beforeAll(async () => {
    base = await mkdtemp(path.join(tmpdir(), 'c64-site-'));
    site = path.join(base, 'site');
    await mkdir(site);
    await writeFile(path.join(base, OUTSIDE), SCRIPT_TEXT);
    await writeFile(path.join(site, OUTSIDE), SCRIPT_TEXT);
    await writeFile(path.join(site, 'index.html'), INDEX_TEXT);
    await mkdir(path.join(site, 'assets'));
    await writeFile(path.join(site, 'assets', 'page.js'), SCRIPT_TEXT);
    await writeFile(path.join(site, 'assets', 'font.woff2'), FONT_BYTES);
    await writeFile(path.join(site, 'assets', 'module.wasm'), MODULE_BYTES);
    await writeFile(path.join(site, 'site.json'), '{}');
    await mkdir(path.join(site, BUILD_FOLDER));
  });

  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('answers the origin root with index.html', async () => {
    const served = await serveBuild(`${ORIGIN}/`, site);
    expect([served.status, served.contentType, served.body.toString()]).toEqual([200, 'text/html', INDEX_TEXT]);
  });

  it('serves a .js file as text/javascript, as it is', async () => {
    const served = await serveBuild(`${ORIGIN}/assets/page.js`, site);
    expect([served.status, served.contentType, served.body.toString()]).toEqual([200, 'text/javascript', SCRIPT_TEXT]);
  });

  it('serves a .woff2 file as font/woff2, as it is', async () => {
    const served = await serveBuild(`${ORIGIN}/assets/font.woff2`, site);
    expect([served.status, served.contentType, served.body]).toEqual([200, 'font/woff2', FONT_BYTES]);
  });

  it('serves a .wasm file as application/wasm, as it is', async () => {
    const served = await serveBuild(`${ORIGIN}/assets/module.wasm`, site);
    expect([served.status, served.contentType, served.body]).toEqual([200, 'application/wasm', MODULE_BYTES]);
  });

  it('refuses another origin', async () => {
    const served = await serveBuild('https://example.com/assets/page.js', site);
    expect(served.status).toBe(NOT_FOUND);
  });

  it('serves a script in the site that has the name of the one outside it', async () => {
    const served = await serveBuild(`${ORIGIN}/${OUTSIDE}`, site);
    expect(served.status).toBe(200);
  });

  it('refuses a path that leaves the site', async () => {
    const served = await serveBuild(`${ORIGIN}/..%2f${OUTSIDE}`, site);
    expect(served.status).toBe(NOT_FOUND);
  });

  it('refuses a file of another type', async () => {
    const served = await serveBuild(`${ORIGIN}/site.json`, site);
    expect(served.status).toBe(NOT_FOUND);
  });

  it('refuses a file that does not exist', async () => {
    const served = await serveBuild(`${ORIGIN}/assets/no-such-file.js`, site);
    expect(served.status).toBe(NOT_FOUND);
  });

  it('answers a server error for a path it cannot read', async () => {
    const served = await serveBuild(`${ORIGIN}/${BUILD_FOLDER}`, site);
    expect(served.status).toBe(SERVER_ERROR);
  });

  it('names the path and the error it cannot read', async () => {
    const served = await serveBuild(`${ORIGIN}/${BUILD_FOLDER}`, site);
    expect(served.body.toString().split(': ').slice(0, 2)).toEqual([BUILD_FOLDER, 'EISDIR']);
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
