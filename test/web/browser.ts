// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Serves the repository to Chromium and starts it, for the browser tests
// (docs/decisions/1035-browser-tests-drive-chromium-through-playwright-core.md).

import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Browser, chromium, type Page } from 'playwright-core';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));
export const ORIGIN = 'https://c64.test';

/** The headers that make the page cross-origin isolated, so it has `SharedArrayBuffer`. */
export const ISOLATION = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export const BROWSER_TIMEOUT = 60_000;
/** Where CI has Chromium, a test that cannot start it fails instead of skipping. */
export const REQUIRE_BROWSER = process.env.CI === 'true';
/**
 * Chromium's arguments for a runner without a GPU, which draws WebGL2 in software (ADR-1035, item 2). CHROMIUM_ARGS in
 * tools/check-site.mjs, the live site's check, holds a copy, since a script of tools/ does not import from test/: a
 * change to one goes in both.
 */
export const CHROMIUM_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];

const OK = 200;
const NOT_FOUND = 404;
const SERVER_ERROR = 500;
/** The `code` of the error `readFile` throws for a path where nothing is. */
const MISSING = 'ENOENT';
const CONTENT_TYPES: Record<string, string> = { '.ts': 'text/javascript', '.html': 'text/html' };

export interface Served {
  status: number;
  contentType: string;
  body: string;
}

const NOT_SERVED: Served = { status: NOT_FOUND, contentType: 'text/plain', body: 'not found' };

/** A file a request names below a server's root, and the content type it is sent with. */
interface Located {
  relative: string;
  contentType: string;
}

/**
 * The file below `root` that `url` names, with `index` added to a path that ends in `/` where one is given, and its
 * content type from `types`; `undefined` for another origin, a path that leaves `root` or a type `types` lacks.
 */
function locate(
  url: string,
  root: string,
  types: Readonly<Record<string, string>>,
  index?: string,
): Located | undefined {
  const parsed = new URL(url);
  if (parsed.origin !== ORIGIN) {
    return undefined;
  }
  const pathname = decodeURIComponent(parsed.pathname);
  const wanted = index !== undefined && pathname.endsWith('/') ? `${pathname}${index}` : pathname;
  const relative = path.relative(root, path.resolve(root, `.${wanted}`));
  if (relative.startsWith('..') || path.isAbsolute(relative)) {
    return undefined;
  }
  const contentType = types[path.extname(relative)];
  if (contentType === undefined) {
    return undefined;
  }
  return { relative, contentType };
}

/**
 * What the server answers for `url`: a `.ts` or `.html` file under `root`, not found where there is none, or a server
 * error naming the path and the error where reading it fails otherwise.
 */
export async function serve(url: string, root = ROOT): Promise<Served> {
  const located = locate(url, root, CONTENT_TYPES);
  if (located === undefined) {
    return NOT_SERVED;
  }
  const { relative, contentType } = located;
  let text: string;
  try {
    text = await readFile(path.join(root, relative), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === MISSING) {
      return NOT_SERVED;
    }
    const message = error instanceof Error ? error.message : String(error);
    return { status: SERVER_ERROR, contentType: 'text/plain', body: `${relative}: ${message}` };
  }
  return { status: OK, contentType, body: path.extname(relative) === '.ts' ? stripTypeScriptTypes(text) : text };
}

/** Starts Chromium; where it does not start, returns why, or throws when `required`. */
export async function startChromium(
  executablePath = process.env.C64_CHROMIUM ?? '',
  required = REQUIRE_BROWSER,
): Promise<Browser | string> {
  const options = { args: CHROMIUM_ARGS, timeout: BROWSER_TIMEOUT };
  try {
    return await chromium.launch({ ...options, ...(executablePath === '' ? {} : { executablePath }) });
  } catch (error) {
    if (required) {
      throw error;
    }
    const message = error instanceof Error ? error.message : String(error);
    return `Chromium does not start: ${message.split('\n')[0]}`;
  }
}

/** Answers every request to the origin from the repository, with the isolation headers. */
export async function routeRepository(page: Page): Promise<void> {
  await page.route(`${ORIGIN}/**`, async (route) => {
    const served = await serve(route.request().url());
    await route.fulfill({
      status: served.status,
      contentType: served.contentType,
      body: served.body,
      headers: ISOLATION,
    });
  });
}

/** The content types `serveBuild` sends, by extension. */
const BUILD_TYPES: Record<string, string> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.md': 'text/markdown',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

/** The file a request for a folder, such as the origin's root, is answered with. */
const INDEX = 'index.html';

export interface ServedBytes {
  status: number;
  contentType: string;
  body: Buffer;
}

/**
 * What the server answers for `url` from a built site in `root`: a file of a type `BUILD_TYPES` names, as it is,
 * `index.html` for a path that ends in `/`, not found where there is none, or a server error naming the path and the
 * error where reading it fails otherwise.
 */
export async function serveBuild(url: string, root: string): Promise<ServedBytes> {
  const notFound = { status: NOT_FOUND, contentType: 'text/plain', body: Buffer.from('not found') };
  const located = locate(url, root, BUILD_TYPES, INDEX);
  if (located === undefined) {
    return notFound;
  }
  const { relative, contentType } = located;
  try {
    return { status: OK, contentType, body: await readFile(path.join(root, relative)) };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === MISSING) {
      return notFound;
    }
    const message = error instanceof Error ? error.message : String(error);
    return { status: SERVER_ERROR, contentType: 'text/plain', body: Buffer.from(`${relative}: ${message}`) };
  }
}

/** Answers every request to the origin, from the page's and its Worker's alike, from a built site in `root`. */
export async function routeBuild(page: Page, root: string, headers: Record<string, string>): Promise<void> {
  await page.route(`${ORIGIN}/**`, async (route) => {
    const served = await serveBuild(route.request().url(), root);
    await route.fulfill({ status: served.status, contentType: served.contentType, body: served.body, headers });
  });
}

/**
 * An init script that has each AudioWorklet load its module from a blob of the text the page fetches from the module's
 * address. Playwright's routes, which `routeRepository` and `routeBuild` answer through, never see the request an
 * AudioWorklet makes for its module, so a plain `addModule` of an address only a route serves fails with a network
 * error; a fetch from the page is a request they see.
 */
export const WORKLET_THROUGH_FETCH =
  '{ const addModule = AudioWorklet.prototype.addModule; ' +
  'AudioWorklet.prototype.addModule = async function (url, options) { ' +
  "const blob = new Blob([await (await fetch(url)).text()], { type: 'text/javascript' }); " +
  'return addModule.call(this, URL.createObjectURL(blob), options); }; }';
