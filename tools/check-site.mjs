// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Checks the deployed site, as the Pages workflow does after each deploy: its page carries the three isolation headers
// that Cloudflare's proxy adds (ADR-1004, docs/decisions/1004-the-site-is-github-pages-behind-cloudflare-which-adds-
// the-isolation-headers.md, item 7), and it serves its About page and licenses.txt, which starts with NOTICE.md
// (ADR-1000, docs/decisions/1000-the-project-is-licensed-under-gpl-3-0-or-later.md), and Chromium finds the page
// cross-origin isolated and sees it start its machine, which needs the SID module the page fetches and compiles
// (docs/designs/sid.md), rather than show its error.
// Usage: node tools/check-site.mjs <site URL>, such as node tools/check-site.mjs https://c64.ncode.io/
// C64_CHROMIUM names a Chromium or headless shell to start instead of the one playwright-core installs.
// CHECK_SITE_START_TIMEOUT, a whole number of milliseconds, overrides how long the page may take to start its machine,
// which the test of a page that never starts shortens.
// Exit code: 0 when every check passes; 1 when a check fails or a request fails, each failure printed on stderr; 2
// when the URL is missing or is not an http or https URL.

import { chromium } from 'playwright-core';
import { ISOLATION_HEADERS, LICENSES_FILE, NOTICE_HEADING } from '../packages/web/vite.config.ts';

/** The About page, below the site's URL. */
const ABOUT_PATH = 'about/';
const OK = 200;
/** How long one request may take, in milliseconds: a conservative bound for one file of a static site. */
const REQUEST_TIMEOUT = 30_000;
/** How long Chromium may take to start: a conservative bound for a loaded runner, as test/web/browser.ts allows. */
const BROWSER_TIMEOUT = 60_000;
/**
 * Chromium's arguments for a runner without a GPU, which draws WebGL2 in software, as the browser tests' do
 * (ADR-1035, item 2): without them the page cannot create its WebGL2 context, shows its error and never starts. The
 * browser tests' CHROMIUM_ARGS in test/web/browser.ts holds the same flags, since a script of tools/ does not import
 * from test/: a change to one goes in both.
 */
const CHROMIUM_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
/**
 * The page's KERNAL ROM input, which the page enables once its Worker is ready, and the Worker starts only with the SID
 * module that the page fetches and compiles (packages/web/src/app/App.tsx).
 */
const STARTED = '#rom-kernal:enabled';
/** The page's error, which it shows where it cannot start, such as where it cannot fetch or compile the SID module. */
const PAGE_ERROR = '#error';
/** How long the page may take to start its machine once loaded: a conservative bound, as for one request. */
const START_TIMEOUT = 30_000;
const START_TIMEOUT_TEXT = process.env.CHECK_SITE_START_TIMEOUT ?? '';
const startTimeout = /^[1-9][0-9]{0,8}$/.test(START_TIMEOUT_TEXT) ? Number(START_TIMEOUT_TEXT) : START_TIMEOUT;
const USAGE = 'usage: node tools/check-site.mjs <site URL>, such as https://c64.ncode.io/';

/** The error's message and, for a failed fetch, its cause's, on one line. */
function describe(error) {
  if (!(error instanceof Error)) return String(error);
  const cause = error.cause instanceof Error ? `: ${error.cause.message}` : '';
  return `${error.message}${cause}`.split('\n')[0];
}

/** The site's URL, or undefined for a text that is not an http or https URL. */
function siteUrl(text) {
  let url;
  try {
    url = new URL(text ?? '');
  } catch {
    return undefined;
  }
  return url.protocol === 'https:' || url.protocol === 'http:' ? url : undefined;
}

/** Fetches `url`; returns `{ response, body }`, or `{ error }` naming the URL. */
async function get(url) {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT) });
    return { response, body: await response.text() };
  } catch (error) {
    return { error: `${url} cannot be fetched: ${describe(error)}` };
  }
}

/** The failures of the site's page, its About page and its licences, one message each. */
async function checkFiles(site) {
  const page = await get(site);
  if (page.error !== undefined) return [page.error];
  const failures = [];
  if (page.response.status !== OK) failures.push(`${site} answers ${page.response.status}, not ${OK}`);
  for (const [name, value] of Object.entries(ISOLATION_HEADERS)) {
    const sent = page.response.headers.get(name);
    if (sent !== value) failures.push(`${site} sends ${name}: ${sent ?? '(none)'}, not ${value}`);
  }
  const aboutUrl = new URL(ABOUT_PATH, site);
  const about = await get(aboutUrl);
  if (about.error !== undefined) failures.push(about.error);
  else if (about.response.status !== OK) failures.push(`${aboutUrl} answers ${about.response.status}, not ${OK}`);
  const licensesUrl = new URL(LICENSES_FILE, site);
  const licenses = await get(licensesUrl);
  if (licenses.error !== undefined) failures.push(licenses.error);
  else if (licenses.response.status !== OK) {
    failures.push(`${licensesUrl} answers ${licenses.response.status}, not ${OK}`);
  } else if (!licenses.body.startsWith(NOTICE_HEADING)) {
    failures.push(`${licensesUrl} does not start with ${NOTICE_HEADING}`);
  }
  return failures;
}

/** The failure of a page that shows its error or does not start its machine, which waits for the SID module. */
async function checkStarted(site, page) {
  try {
    await page.waitForSelector(`${STARTED}, ${PAGE_ERROR}`, { state: 'attached', timeout: startTimeout });
  } catch (error) {
    return [`${site} does not start its machine: ${describe(error)}`];
  }
  const shown = page.locator(PAGE_ERROR);
  return (await shown.count()) === 0 ? [] : [`${site} shows an error: ${await shown.first().textContent()}`];
}

/**
 * The failures of a site whose page Chromium does not find cross-origin isolated or that does not start its machine,
 * or of a Chromium that fails.
 */
async function checkInChromium(site) {
  const executablePath = process.env.C64_CHROMIUM ?? '';
  let browser;
  try {
    browser = await chromium.launch({
      args: CHROMIUM_ARGS,
      timeout: BROWSER_TIMEOUT,
      ...(executablePath === '' ? {} : { executablePath }),
    });
  } catch (error) {
    return [`Chromium does not start: ${describe(error)}`];
  }
  try {
    const page = await browser.newPage();
    await page.goto(site.href, { timeout: REQUEST_TIMEOUT });
    const isolated = await page.evaluate('crossOriginIsolated');
    const failures = isolated === true ? [] : [`${site} is not cross-origin isolated in Chromium`];
    return [...failures, ...(await checkStarted(site, page))];
  } catch (error) {
    return [`Chromium cannot open ${site}: ${describe(error)}`];
  } finally {
    await browser.close();
  }
}

async function main() {
  const site = siteUrl(process.argv[2]);
  if (site === undefined) {
    console.error(`check-site: ${USAGE}`);
    return 2;
  }
  const failures = [...(await checkFiles(site)), ...(await checkInChromium(site))];
  for (const failure of failures) console.error(`check-site: ${failure}`);
  if (failures.length > 0) return 1;
  console.log(`check-site: ${site} passes every check`);
  return 0;
}

process.exitCode = await main();
