// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The page as Vite builds it, in Chromium (docs/decisions/1035-browser-tests-drive-chromium-through-playwright-core.md):
// it plays a .prg on the Open ROMs on the shared-memory path, where the page is cross-origin isolated, and on the
// transfer path, where it is not; it names the path, says what the browser lacks, shows the Worker's errors and
// pauses the machine while the page is hidden unless the setting keeps it running; and it wears NCode's theme, in
// the brand's typeface from the page's own origin, with the licence of each font in the build.

import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Browser, Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, it, type TestContext } from 'vitest';
import { ROM_SIZES } from '../../docs/lookups/roms.ts';
import { VICE_WINDOW_FIRST_LINE } from '../../docs/lookups/vice-screens.ts';
import { MODEL_6569 } from '../../packages/core/src/protocol/layout.ts';
import { visibleWindow } from '../../packages/core/src/protocol/video.ts';
import { COLOUR_NAMES, DEFAULT_PALETTE, PALETTES } from '../../packages/web/src/lookups/palettes.ts';
import { letterbox, pixelAspect } from '../../packages/web/src/presenter/geometry.ts';
import { ISOLATION_HEADERS } from '../../packages/web/vite.config.ts';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { readOpenRoms } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA } from '../cpu/harte-runner.ts';
import { OPEN_ROMS_FETCHED } from '../roms.ts';
import { ORIGIN, ROOT, routeBuild, startChromium } from './browser.ts';

const WEB = path.join(ROOT, 'packages', 'web');
/** Building the page and starting Chromium. */
const SITE_TIMEOUT = 60_000;
/** One test: the page boots the machine for 150 frames before it takes a program. */
const PAGE_TIMEOUT = 90_000;
/** How long the page is watched for the red border once the program is loaded. */
const BORDER_WAIT_MS = 30_000;
const VIEWPORT = { width: 1280, height: 1100 };
const ROM_SLOTS = ['kernal', 'basic', 'chargen'] as const;
const FILE_TYPE = 'application/octet-stream';
/** `10 POKE53280,2` as a PRG loaded at $0801: the border turns red. */
const RED_BORDER_PRG = [
  0x01, 0x08, 0x0e, 0x08, 0x0a, 0x00, 0x97, 0x35, 0x33, 0x32, 0x38, 0x30, 0x2c, 0x32, 0x00, 0x00, 0x00,
];
const RED_RGB = PALETTES[DEFAULT_PALETTE].rgb[COLOUR_NAMES.indexOf('red')] as number;
/** A KERNAL image of this many bytes is refused. */
const SHORT_KERNAL_BYTES = 100;
/** A PRG of this many bytes is refused: it needs a load address and a byte. */
const SHORT_PRG_BYTES = 2;
/**
 * The frames the machine must run past the count read once the page is hidden: half a second of a PAL machine, more
 * than it runs between the count and a pause that the page would send as it hides.
 */
const FRAMES_WHILE_HIDDEN = 25;
/** How long a machine started in a hidden page is given to run and then take the pause that follows the run. */
const HIDDEN_START_MS = 1_000;
/** How long the frames of a paused machine are watched: a running machine passes `FRAMES_WHILE_HIDDEN` in half of it. */
const HIDDEN_WATCH_MS = 1_000;
const HIDE =
  "Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); " +
  "document.dispatchEvent(new Event('visibilitychange'));";
const SHOW =
  "Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); " +
  "document.dispatchEvent(new Event('visibilitychange'));";
const NO_WEBASSEMBLY = 'delete globalThis.WebAssembly;';
/** Leaves every canvas without a WebGL2 context, as a browser without WebGL2 does. */
const NO_WEBGL2 =
  'const getContext = HTMLCanvasElement.prototype.getContext; ' +
  'HTMLCanvasElement.prototype.getContext = function (type, ...rest) { ' +
  "return type === 'webgl2' ? null : getContext.call(this, type, ...rest); };";
const SCREEN_SIZE = "[document.getElementById('screen').width, document.getElementById('screen').height]";
/** The brand's typeface for the page's text, as `css/fonts.css` names it. */
const BRAND_FONT = 'Instrument Sans Variable';
/** Loads the brand's typeface for the page's title and returns the family and status of each face it loaded. */
const LOAD_BRAND_FONT =
  `document.fonts.load('600 40px "${BRAND_FONT}"', 'NCode C64')` +
  ".then((faces) => faces.map((face) => [face.family.replaceAll('\"', ''), face.status]))";
const TITLE_FONT = "getComputedStyle(document.querySelector('h1')).fontFamily";
const BODY_BACKGROUND = 'getComputedStyle(document.body).backgroundColor';
/** The brand's page colour, `background.default` of `mui/instrument.json`, in the light and the dark scheme. */
const LIGHT_PAGE = 'rgb(233, 233, 228)';
const DARK_PAGE = 'rgb(10, 10, 8)';
/** The licences of the brand's fonts, vendored beside them and written into the build's `assets/`. */
const FONT_LICENSES = ['OFL-Instrument-Sans.txt', 'OFL-Martian-Mono.txt'];

interface OpenRoms {
  kernal: Uint8Array;
  basic: Uint8Array;
  chargen: Uint8Array;
}

/** A device pixel of the screen canvas, from its bottom left as `readPixels` counts, in the top border's middle. */
function borderPixel(canvasWidth: number, canvasHeight: number): { x: number; y: number } {
  const window = visibleWindow(MODEL_6569);
  const rect = letterbox(canvasWidth, canvasHeight, window.width, window.height, pixelAspect(MODEL_6569));
  const line = Math.floor((VICE_WINDOW_FIRST_LINE - window.top) / 2);
  const y = rect.y + Math.floor((rect.height * line) / window.height);
  return { x: rect.x + Math.floor(rect.width / 2), y: canvasHeight - 1 - y };
}

/**
 * The page's script that reads one pixel of the screen in each animation frame, after the presenter has drawn it,
 * until it is `want` or `BORDER_WAIT_MS` pass, and returns the last pixel read as 0xRRGGBB.
 */
function readPixelUntil(x: number, y: number, want: number): string {
  return `(async () => {
    const gl = document.getElementById('screen').getContext('webgl2');
    const until = performance.now() + ${BORDER_WAIT_MS};
    let rgb = -1;
    while (rgb !== ${want} && performance.now() < until) {
      rgb = await new Promise((resolve) => requestAnimationFrame(() => {
        const pixel = new Uint8Array(4);
        gl.readPixels(${x}, ${y}, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        resolve((pixel[0] << 16) | (pixel[1] << 8) | pixel[2]);
      }));
    }
    return rgb;
  })()`;
}

describe('the page in Chromium', () => {
  let browser: Browser | string = 'the page was not built';
  let site = '';

  beforeAll(async () => {
    site = await mkdtemp(path.join(tmpdir(), 'c64-page-'));
    // Vite takes NODE_ENV from vitest, which sets it to test, and would build React for development.
    const nodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      await build({ root: WEB, mode: 'production', logLevel: 'silent', build: { outDir: site, emptyOutDir: true } });
    } finally {
      if (nodeEnv === undefined) {
        Reflect.deleteProperty(process.env, 'NODE_ENV');
      } else {
        process.env.NODE_ENV = nodeEnv;
      }
    }
    browser = await startChromium();
  }, SITE_TIMEOUT);

  afterAll(async () => {
    if (typeof browser !== 'string') {
      await browser.close();
    }
    await rm(site, { recursive: true, force: true });
  });

  /** Opens the built page with `headers` on every response, running `initScript` first where one is given. */
  async function open(context: TestContext, headers: Readonly<Record<string, string>>, initScript = ''): Promise<Page> {
    const started = browser;
    if (typeof started === 'string') {
      return context.skip(started);
    }
    const page = await started.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
    context.onTestFinished(() => page.close());
    if (initScript !== '') {
      await page.addInitScript(initScript);
    }
    await routeBuild(page, site, { ...headers });
    await page.goto(`${ORIGIN}/`);
    return page;
  }

  /** Picks the three ROM images once the Worker is ready, which enables their inputs: before, the page drops them. */
  async function chooseRoms(page: Page, roms: OpenRoms): Promise<void> {
    await page.waitForSelector('#rom-kernal:enabled', { state: 'attached', timeout: PAGE_TIMEOUT });
    for (const slot of ROM_SLOTS) {
      await page.setInputFiles(`#rom-${slot}`, {
        name: `${slot}.rom`,
        mimeType: FILE_TYPE,
        buffer: Buffer.from(roms[slot]),
      });
    }
  }

  /** ROM images of zeros, on which the machine runs a loop of BRK: enough for a test that needs no program to run. */
  function zeroRoms(kernalBytes = ROM_SIZES.kernal): OpenRoms {
    return {
      kernal: new Uint8Array(kernalBytes),
      basic: new Uint8Array(ROM_SIZES.basic),
      chargen: new Uint8Array(ROM_SIZES.chargen),
    };
  }

  async function chooseProgram(page: Page, bytes: number[]): Promise<void> {
    await page.waitForSelector('#program:enabled', { state: 'attached', timeout: PAGE_TIMEOUT });
    await page.setInputFiles('#program', { name: 'test.prg', mimeType: FILE_TYPE, buffer: Buffer.from(bytes) });
  }

  /** Plays the red-border program on the Open ROMs and returns the border's colour as 0xRRGGBB. */
  async function playRedBorder(page: Page): Promise<number> {
    await chooseRoms(page, readOpenRoms() as OpenRoms);
    await chooseProgram(page, RED_BORDER_PRG);
    const [width, height] = (await page.evaluate(SCREEN_SIZE)) as [number, number];
    const { x, y } = borderPixel(width, height);
    return (await page.evaluate(readPixelUntil(x, y, RED_RGB))) as number;
  }

  async function waitForText(page: Page, id: string, text: string): Promise<void> {
    await page.locator(`#${id}`, { hasText: new RegExp(`^${text}$`) }).waitFor({ timeout: PAGE_TIMEOUT });
  }

  async function frames(page: Page): Promise<number> {
    return Number(await page.locator('#status-frames').textContent());
  }

  it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(
    'plays a .prg on the shared-memory path',
    { timeout: PAGE_TIMEOUT },
    async (context) => {
      const page = await open(context, ISOLATION_HEADERS);
      expect((await playRedBorder(page)).toString(16)).toBe(RED_RGB.toString(16));
    },
  );

  it.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)(
    'plays a .prg on the transfer path',
    { timeout: PAGE_TIMEOUT },
    async (context) => {
      const page = await open(context, {});
      expect((await playRedBorder(page)).toString(16)).toBe(RED_RGB.toString(16));
    },
  );

  it('names the shared-memory path in the performance panel', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'running');
    expect(await page.locator('#status-path').textContent()).toBe('shared memory');
  });

  it('names the transfer path in the performance panel', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, {});
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'running');
    expect(await page.locator('#status-path').textContent()).toBe('transfer fallback');
  });

  it('says WebAssembly is unavailable where the browser has none', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, NO_WEBASSEMBLY);
    await page.waitForSelector('#webassembly-unavailable');
    expect(await page.locator('#webassembly-unavailable').textContent()).toMatch(/^WebAssembly is unavailable/);
  });

  it('starts no machine where the browser has no WebAssembly', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, NO_WEBASSEMBLY);
    await page.waitForSelector('#webassembly-unavailable');
    expect(await page.locator('#screen').count()).toBe(0);
  });

  it('says shared memory is unavailable on the transfer path', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, {});
    await page.waitForSelector('#rom-kernal:enabled', { state: 'attached' });
    expect(await page.locator('#shared-memory-unavailable').textContent()).toMatch(/^Shared memory is unavailable/);
  });

  it('says nothing of shared memory on the shared-memory path', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await page.waitForSelector('#rom-kernal:enabled', { state: 'attached' });
    expect(await page.locator('#shared-memory-unavailable').count()).toBe(0);
  });

  it('shows the error for a ROM image of the wrong size', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await chooseRoms(page, zeroRoms(SHORT_KERNAL_BYTES));
    await page.waitForSelector('#error');
    expect(await page.locator('#error').textContent()).toBe(
      `KERNAL image is ${SHORT_KERNAL_BYTES} bytes, expected ${ROM_SIZES.kernal}`,
    );
  });

  it('shows the error for a program too short to load', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await chooseRoms(page, zeroRoms());
    await chooseProgram(page, new Array<number>(SHORT_PRG_BYTES).fill(0));
    await page.waitForSelector('#error');
    expect(await page.locator('#error').textContent()).toBe(`a PRG needs at least 3 bytes, got ${SHORT_PRG_BYTES}`);
  });

  it('pauses the machine while the page is hidden', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'running');
    await page.evaluate(HIDE);
    await waitForText(page, 'status-run-state', 'paused');
    expect(await page.locator('#status-run-state').textContent()).toBe('paused');
  });

  it('runs the machine again once the page is shown', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'running');
    await page.evaluate(HIDE);
    await waitForText(page, 'status-run-state', 'paused');
    await page.evaluate(SHOW);
    await waitForText(page, 'status-run-state', 'running');
    expect(await page.locator('#status-run-state').textContent()).toBe('running');
  });

  it('keeps the machine running while hidden where the setting says so', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'running');
    await page.getByLabel('Keep running while the tab is hidden').check();
    await page.evaluate(HIDE);
    const hidden = await frames(page);
    await expect.poll(() => frames(page), { timeout: PAGE_TIMEOUT }).toBeGreaterThan(hidden + FRAMES_WHILE_HIDDEN);
  });

  it('keeps a machine started in a hidden page paused', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, HIDE);
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'paused');
    await page.waitForTimeout(HIDDEN_START_MS);
    const paused = await frames(page);
    await page.waitForTimeout(HIDDEN_WATCH_MS);
    expect(await frames(page)).toBe(paused);
  });

  it('runs a machine started in a hidden page once the page is shown', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, HIDE);
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'paused');
    await page.waitForTimeout(HIDDEN_START_MS);
    const paused = await frames(page);
    await page.evaluate(SHOW);
    await expect.poll(() => frames(page), { timeout: PAGE_TIMEOUT }).toBeGreaterThan(paused + FRAMES_WHILE_HIDDEN);
  });

  it('shows the error where the canvas has no WebGL2 context', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS, NO_WEBGL2);
    await page.waitForSelector('#error');
    expect(await page.locator('#error').textContent()).toBe('the canvas has no WebGL2 context');
  });

  it("sets the page's title in the brand's typeface", { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await page.waitForSelector('h1');
    const family = (await page.evaluate(TITLE_FONT)) as string;
    expect(family.split(', ')[0]).toBe(`"${BRAND_FONT}"`);
  });

  it("loads the brand's typeface from the page's own origin", { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await page.waitForSelector('h1');
    expect(await page.evaluate(LOAD_BRAND_FONT)).toEqual([[BRAND_FONT, 'loaded']]);
  });

  it("draws the page on the brand's page colour", { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await page.waitForSelector('h1');
    expect(await page.evaluate(BODY_BACKGROUND)).toBe(LIGHT_PAGE);
  });

  it("draws the page on the brand's dark page colour where the system is dark", {
    timeout: PAGE_TIMEOUT,
  }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await page.waitForSelector('h1');
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect.poll(() => page.evaluate(BODY_BACKGROUND), { timeout: PAGE_TIMEOUT }).toBe(DARK_PAGE);
  });

  it('ships the licence of each brand font beside the fonts', async () => {
    const read = (folder: string) =>
      Promise.all(FONT_LICENSES.map((name) => readFile(path.join(folder, name), 'utf8')));
    expect(await read(path.join(site, 'assets'))).toEqual(await read(path.join(WEB, 'vendor', 'brand', 'fonts')));
  });

  it('keeps running while hidden where the setting was on at the start', { timeout: PAGE_TIMEOUT }, async (context) => {
    const page = await open(context, ISOLATION_HEADERS);
    await page.getByLabel('Keep running while the tab is hidden').check();
    await chooseRoms(page, zeroRoms());
    await waitForText(page, 'status-run-state', 'running');
    await page.evaluate(HIDE);
    const hidden = await frames(page);
    await expect.poll(() => frames(page), { timeout: PAGE_TIMEOUT }).toBeGreaterThan(hidden + FRAMES_WHILE_HIDDEN);
  });
});
