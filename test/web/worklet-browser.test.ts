// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// An AudioWorklet's module in Chromium (docs/decisions/1035-browser-tests-drive-chromium-through-playwright-core.md):
// a plain `addModule` of an address only a Playwright route serves fails, since the routes never see the request, and
// the init script WORKLET_THROUGH_FETCH of test/web/browser.ts loads such a module, as the page's browser test does.

import type { Browser, Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it, type TestContext } from 'vitest';
import { BROWSER_TIMEOUT, ORIGIN, startChromium, WORKLET_THROUGH_FETCH } from './browser.ts';

const VIEWPORT = { width: 800, height: 600 };
const OK = 200;
const PAGE_HTML = '<!doctype html><title>worklet</title>';
/** The module the page loads, and the processor it registers. */
const MODULE_PATH = '/probe.js';
const PROCESSOR = 'probe';
/** The processor's class, which does nothing, and the module that registers it. */
const PROCESSOR_CLASS = 'class extends AudioWorkletProcessor { process() { return true; } }';
const MODULE_JS = `registerProcessor('${PROCESSOR}', ${PROCESSOR_CLASS});`;
/** What LOAD_MODULE answers where a node of the processor was made; elsewhere it answers the error's name. */
const LOADED = 'loaded';
/** The error `addModule` rejects with where it cannot fetch the module. */
const ABORT = 'AbortError';
/** Loads the module into a new AudioContext and makes a node of its processor. */
const LOAD_MODULE = `(async () => {
  const context = new AudioContext();
  try {
    await context.audioWorklet.addModule('${MODULE_PATH}');
    new AudioWorkletNode(context, '${PROCESSOR}');
    return '${LOADED}';
  } catch (error) {
    return error.name;
  } finally {
    await context.close();
  }
})()`;

describe('an AudioWorklet module in Chromium', () => {
  let browser: Browser | string;

  beforeAll(async () => {
    browser = await startChromium();
  }, BROWSER_TIMEOUT);

  afterAll(async () => {
    if (typeof browser !== 'string') {
      await browser.close();
    }
  }, BROWSER_TIMEOUT);

  /** Opens a page whose route serves the module, running `initScript` first where one is given. */
  async function open(context: TestContext, initScript = ''): Promise<Page> {
    const started = browser;
    if (typeof started === 'string') {
      return context.skip(started);
    }
    const page = await started.newPage({ viewport: VIEWPORT });
    context.onTestFinished(() => page.close());
    if (initScript !== '') {
      await page.addInitScript(initScript);
    }
    await page.route(`${ORIGIN}/**`, async (route) => {
      const module = new URL(route.request().url()).pathname === MODULE_PATH;
      await route.fulfill({
        status: OK,
        contentType: module ? 'text/javascript' : 'text/html',
        body: module ? MODULE_JS : PAGE_HTML,
      });
    });
    await page.goto(`${ORIGIN}/`);
    return page;
  }

  it('does not load a module that only a route serves with a plain addModule', {
    timeout: BROWSER_TIMEOUT,
  }, async (context) => {
    const page = await open(context);
    expect(await page.evaluate(LOAD_MODULE)).toBe(ABORT);
  });

  it('loads a module that only a route serves through WORKLET_THROUGH_FETCH', {
    timeout: BROWSER_TIMEOUT,
  }, async (context) => {
    const page = await open(context, WORKLET_THROUGH_FETCH);
    expect(await page.evaluate(LOAD_MODULE)).toBe(LOADED);
  });
});
