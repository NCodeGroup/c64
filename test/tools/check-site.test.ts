// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, type TestContext } from 'vitest';
import { ISOLATION_HEADERS, LICENSES_FILE, NOTICE_HEADING } from '../../packages/web/vite.config.ts';
import { startChromium } from '../web/browser.ts';

const SCRIPT = fileURLToPath(new URL('../../tools/check-site.mjs', import.meta.url));

/**
 * Room for each test's child process, node running tools/check-site.mjs, which starts Chromium, while a full run loads
 * the machine. A conservative bound, not a measurement: see the test-timeout convention in AGENTS.md.
 */
const NODE_TIMEOUT = 180_000;
const OK = 200;
const NOT_FOUND = 404;
const SERVER_ERROR = 500;
const PAGE = '/';
const ABOUT = '/about/';
const LICENSES = `/${LICENSES_FILE}`;
const SID_MODULE = '/assets/sid.wasm';
/** How long the check lets a page that never starts take, in milliseconds: short, since nothing will start it. */
const NEVER_STARTS_TIMEOUT = 1_000;
/** The bytes of the smallest WebAssembly module, its magic and its version, which compiles. */
const MODULE_BYTES = Buffer.from([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
/** A page without a script, as the About page is. */
const PLAIN_PAGE = '<!doctype html><title>site</title>';
/**
 * A stand-in for the site's page that gives the two signs tools/check-site.mjs reads on the real one: it fetches and
 * compiles the SID module, then adds the enabled `#rom-kernal` of the page's ROM panel, or shows why it cannot in
 * `#error`, as packages/web/src/app/App.tsx does.
 */
const STAND_IN_PAGE = [
  `${PLAIN_PAGE}<script type="module">`,
  'try {',
  `  const response = await fetch('${SID_MODULE}');`,
  `  if (!response.ok) throw new Error('the SID module ${SID_MODULE} cannot be fetched: HTTP ' + response.status);`,
  '  await WebAssembly.compile(await response.arrayBuffer());',
  "  document.body.append(Object.assign(document.createElement('input'), { id: 'rom-kernal', type: 'file' }));",
  '} catch (failure) {',
  "  document.body.append(Object.assign(document.createElement('p'), { id: 'error', textContent: failure.message }));",
  '}',
  '</script>',
].join('\n');
/** A licenses.txt that starts as NOTICE.md does. */
const NOTICES = `${NOTICE_HEADING}\n\nNCode C64 is licensed under GPL-3.0-or-later.\n`;
/** A path where no Chromium is, for the test of a Chromium that does not start. */
const NO_CHROMIUM = path.join(fileURLToPath(new URL('.', import.meta.url)), 'no-chromium');

/** What the test server answers. */
interface Site {
  /** The page's status. */
  status: number;
  /** The headers of every file it serves. */
  headers: Record<string, string>;
  /** What Chromium gets for the page: the same headers, none, or a connection closed before any answer. */
  chromium: 'headers' | 'none' | 'closed';
  /** The paths it answers with 404, and those whose connection it closes before any answer. */
  missing: string[];
  closed: string[];
  /** The text of licenses.txt. */
  licenses: string;
  /** The bytes of the SID module. */
  sidModule: Uint8Array;
  /** The page's HTML. */
  page: string;
}

function served(change: Partial<Site> = {}): Site {
  const site: Site = {
    status: OK,
    headers: { ...ISOLATION_HEADERS },
    chromium: 'headers',
    missing: [],
    closed: [],
    licenses: NOTICES,
    sidModule: MODULE_BYTES,
    page: STAND_IN_PAGE,
  };
  return { ...site, ...change };
}

let site = served();
let url = '';
/** Why Chromium does not start here, or empty where it does. */
let noBrowser = '';

/** The content type and the body of the file at `wanted`, one of the site's paths. */
function content(wanted: string): [string, string | Uint8Array] {
  if (wanted === LICENSES) {
    return ['text/plain', site.licenses];
  }
  if (wanted === SID_MODULE) {
    return ['application/wasm', site.sidModule];
  }
  return ['text/html', wanted === PAGE ? site.page : PLAIN_PAGE];
}

const server = createServer((request, response) => {
  const wanted = request.url ?? '';
  const fromChromium = (request.headers['user-agent'] ?? '').includes('Chrome');
  if (site.closed.includes(wanted) || (fromChromium && wanted === PAGE && site.chromium === 'closed')) {
    request.socket.destroy();
    return;
  }
  if (site.missing.includes(wanted) || ![PAGE, ABOUT, LICENSES, SID_MODULE].includes(wanted)) {
    response.writeHead(NOT_FOUND);
    response.end();
    return;
  }
  const headers = fromChromium && site.chromium === 'none' ? {} : site.headers;
  const [type, body] = content(wanted);
  response.writeHead(wanted === PAGE ? site.status : OK, { 'Content-Type': type, ...headers });
  response.end(body);
});

beforeAll(async () => {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  const browser = await startChromium();
  if (typeof browser === 'string') {
    noBrowser = browser;
  } else {
    await browser.close();
  }
}, NODE_TIMEOUT);

afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

interface Run {
  code: number | string | null;
  stdout: string;
  stderr: string;
}

/** Runs the script with `args`, without blocking the test server that answers it. */
function run(args: string[], env: NodeJS.ProcessEnv = process.env): Promise<Run> {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [SCRIPT, ...args],
      { encoding: 'utf8', env, timeout: NODE_TIMEOUT },
      (error, stdout, stderr) => {
        resolve({ code: error === null ? 0 : (error.code ?? null), stdout, stderr });
      },
    );
  });
}

/** A URL on which nothing listens: the port of a server that was closed. */
async function closedUrl(): Promise<string> {
  const closed = createServer();
  await new Promise<void>((resolve) => closed.listen(0, '127.0.0.1', resolve));
  const { port } = closed.address() as AddressInfo;
  await new Promise((resolve) => closed.close(resolve));
  return `http://127.0.0.1:${port}/`;
}

/** Skips a test that needs Chromium where it does not start; where CI is true, `beforeAll` has failed instead. */
function needChromium(context: TestContext): void {
  if (noBrowser !== '') {
    context.skip(noBrowser);
  }
}

describe('tools/check-site.mjs', { timeout: NODE_TIMEOUT }, () => {
  it('passes a site whose page sends the isolation headers and starts with the SID module', async (context) => {
    needChromium(context);
    site = served();
    const result = await run([url]);
    expect([result.code, result.stdout.trim()]).toEqual([0, `check-site: ${url} passes every check`]);
  });

  it.each(Object.keys(ISOLATION_HEADERS))('fails a site whose page does not send %s', async (name) => {
    const headers = { ...ISOLATION_HEADERS };
    Reflect.deleteProperty(headers, name);
    site = served({ headers });
    const result = await run([url]);
    expect([result.code, result.stderr]).toEqual([1, expect.stringContaining(`${url} sends ${name}: (none)`)]);
  });

  // Each header with a value it must not have and the one it must, spelled out rather than read from the config.
  it.each([
    ['Cross-Origin-Opener-Policy', 'same-origin-allow-popups', 'same-origin'],
    ['Cross-Origin-Embedder-Policy', 'unsafe-none', 'require-corp'],
    ['Cross-Origin-Resource-Policy', 'same-site', 'cross-origin'],
  ])('fails a site whose page sends %s: %s', async (name, wrong, expected) => {
    site = served({ headers: { ...ISOLATION_HEADERS, [name]: wrong } });
    const result = await run([url]);
    expect([result.code, result.stderr]).toEqual([
      1,
      expect.stringContaining(`${url} sends ${name}: ${wrong}, not ${expected}`),
    ]);
  });

  it('fails a site whose page answers with an error', async () => {
    site = served({ status: SERVER_ERROR });
    const result = await run([url]);
    expect([result.code, result.stderr]).toEqual([1, expect.stringContaining(`${url} answers ${SERVER_ERROR}`)]);
  });

  it('fails a site that cannot be reached', async () => {
    const closed = await closedUrl();
    const result = await run([closed]);
    expect([result.code, result.stderr]).toEqual([1, expect.stringContaining(`${closed} cannot be fetched`)]);
  });

  it('fails a site without its About page', async () => {
    site = served({ missing: [ABOUT] });
    const result = await run([url]);
    expect([result.code, result.stderr]).toEqual([1, expect.stringContaining(`${url}about/ answers ${NOT_FOUND}`)]);
  });

  it('fails a site whose About page cannot be fetched', async () => {
    site = served({ closed: [ABOUT] });
    const result = await run([url]);
    expect([result.code, result.stderr]).toEqual([1, expect.stringContaining(`${url}about/ cannot be fetched`)]);
  });

  it('fails a site without its licenses.txt', async () => {
    site = served({ missing: [LICENSES] });
    const result = await run([url]);
    expect([result.code, result.stderr]).toEqual([
      1,
      expect.stringContaining(`${url}${LICENSES_FILE} answers ${NOT_FOUND}`),
    ]);
  });

  it('fails a site whose licenses.txt cannot be fetched', async () => {
    site = served({ closed: [LICENSES] });
    const result = await run([url]);
    expect([result.code, result.stderr]).toEqual([
      1,
      expect.stringContaining(`${url}${LICENSES_FILE} cannot be fetched`),
    ]);
  });

  it('fails a site whose licenses.txt does not start with the notices', async () => {
    site = served({ licenses: 'MIT License\n' });
    const result = await run([url]);
    expect([result.code, result.stderr]).toEqual([
      1,
      expect.stringContaining(`${url}${LICENSES_FILE} does not start with ${NOTICE_HEADING}`),
    ]);
  });

  it('fails a site whose page Chromium does not find cross-origin isolated', async (context) => {
    needChromium(context);
    site = served({ chromium: 'none' });
    const result = await run([url]);
    expect([result.code, result.stderr]).toEqual([
      1,
      expect.stringContaining(`${url} is not cross-origin isolated in Chromium`),
    ]);
  });

  it('fails a site whose page cannot fetch the SID module', async (context) => {
    needChromium(context);
    site = served({ missing: [SID_MODULE] });
    const result = await run([url]);
    expect([result.code, result.stderr]).toEqual([
      1,
      expect.stringContaining(
        `${url} shows an error: the SID module ${SID_MODULE} cannot be fetched: HTTP ${NOT_FOUND}`,
      ),
    ]);
  });

  it('fails a site whose page cannot compile the SID module', async (context) => {
    needChromium(context);
    site = served({ sidModule: Buffer.from('not a module') });
    const result = await run([url]);
    expect([result.code, result.stderr]).toEqual([
      1,
      expect.stringContaining(`${url} shows an error: WebAssembly.compile()`),
    ]);
  });

  it('fails a site whose page neither starts its machine nor shows an error', async (context) => {
    needChromium(context);
    site = served({ page: PLAIN_PAGE });
    const result = await run([url], { ...process.env, CHECK_SITE_START_TIMEOUT: String(NEVER_STARTS_TIMEOUT) });
    expect([result.code, result.stderr]).toEqual([
      1,
      expect.stringContaining(
        `${url} does not start its machine: page.waitForSelector: Timeout ${NEVER_STARTS_TIMEOUT}ms exceeded.`,
      ),
    ]);
  });

  it('fails a site whose page Chromium cannot open', async (context) => {
    needChromium(context);
    site = served({ chromium: 'closed' });
    const result = await run([url]);
    expect([result.code, result.stderr]).toEqual([1, expect.stringContaining(`Chromium cannot open ${url}`)]);
  });

  it('fails where Chromium does not start', async () => {
    site = served();
    const result = await run([url], { ...process.env, C64_CHROMIUM: NO_CHROMIUM });
    expect([result.code, result.stderr]).toEqual([1, expect.stringContaining('Chromium does not start')]);
  });

  it('refuses a run without a site URL', async () => {
    const result = await run([]);
    expect([result.code, result.stderr]).toEqual([2, expect.stringContaining('usage: node tools/check-site.mjs')]);
  });

  it('refuses a URL that is neither http nor https', async () => {
    const result = await run(['ftp://c64.test/']);
    expect([result.code, result.stderr]).toEqual([2, expect.stringContaining('usage: node tools/check-site.mjs')]);
  });
});
