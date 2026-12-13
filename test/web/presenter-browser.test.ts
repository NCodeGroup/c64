// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Reads the canvas back after a frame is shown and checks it against the frame's visible window mapped through the
// palette, in the letterbox of the model's pixel aspect ratio. Inside the letterbox it compares, exactly, each canvas
// pixel whose centre lies in the flat middle of a window pixel's sharp-bilinear footprint, where the filter blends in
// no neighbour, and asserts that every window pixel has such a canvas pixel; the blended canvas pixels between two
// window pixels are not compared. Each canvas pixel outside the letterbox must be black.

import type { Browser, Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it, type TestContext } from 'vitest';
import { MODEL_6569, visibleWindow } from '../../packages/core/src/protocol/index.ts';
import { PALETTES, type PaletteId } from '../../packages/web/src/lookups/palettes.ts';
import { letterbox, pixelAspect } from '../../packages/web/src/presenter/geometry.ts';
import { BROWSER_TIMEOUT, ORIGIN, routeRepository, startChromium } from './browser.ts';

interface Readback {
  width: number;
  height: number;
  rgba: string;
}

interface Harness {
  attributes(): { desynchronized?: boolean };
  shared(palette: PaletteId): Promise<Readback>;
  transfer(palette: PaletteId): Promise<Readback>;
  lose(): Promise<boolean>;
  restore(): Promise<Readback>;
  texels(palette: PaletteId): number[];
  recolour(from: PaletteId, to: PaletteId): Promise<Readback>;
  again(palette: PaletteId, seed: number): Promise<Readback>;
  refuse(): string | null;
  disposed(): boolean;
  otherContext(): string | null;
  setPalette(palette: PaletteId): void;
  afterRefused(palette: PaletteId, seed: number): Promise<Readback>;
  refuseShown(palette: PaletteId, seed: number): Promise<void>;
  errors(): (string | null)[];
}

type HarnessWindow = typeof globalThis & { c64: Harness };

const MARGIN = 0.05;
const WINDOW = visibleWindow(MODEL_6569);
const ALL_COMPARED = { differences: [], compared: WINDOW.width * WINDOW.height };
const MAX_DIFFERENCES = 10;
const BYTES_PER_PIXEL = 4;
const BYTE = 8;
const COLUMN_STEP = 5;
const ROW_STEP = 3;
const COLOUR_MASK = 15;
const VIEWPORT = { width: 1400, height: 900 };
const OPAQUE = 0xff;
const RED = 2;
const SECOND_SEED = 7;

/** The window pixel under device pixel `device`, and whether its centre lies in the flat middle of the footprint. */
function sample(device: number, size: number, pixels: number): { pixel: number; flat: boolean } {
  const texel = ((device + 0.5) / size) * pixels;
  const range = Math.max(0.5 - (0.5 * pixels) / size, 0);
  const pixel = Math.floor(texel);
  return { pixel, flat: Math.abs(texel - pixel - 0.5) <= range - MARGIN };
}

function compare(readback: Readback, palette: PaletteId, seed = 0): { differences: string[]; compared: number } {
  const { width, height } = readback;
  const bytes = Buffer.from(readback.rgba, 'base64');
  const rect = letterbox(width, height, WINDOW.width, WINDOW.height, pixelAspect(MODEL_6569));
  const differences: string[] = [];
  const compared = new Set<number>();
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = ((height - 1 - y) * width + x) * BYTES_PER_PIXEL;
      const actual = ((bytes[at] ?? 0) << (2 * BYTE)) | ((bytes[at + 1] ?? 0) << BYTE) | (bytes[at + 2] ?? 0);
      let expected = 0;
      const inside = x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height;
      if (inside) {
        const column = sample(x - rect.x, rect.width, WINDOW.width);
        const row = sample(y - rect.y, rect.height, WINDOW.height);
        if (!(column.flat && row.flat)) {
          continue;
        }
        compared.add(row.pixel * WINDOW.width + column.pixel);
        expected =
          PALETTES[palette].rgb[
            ((WINDOW.left + column.pixel) * COLUMN_STEP + (WINDOW.top + row.pixel) * ROW_STEP + seed) & COLOUR_MASK
          ] ?? -1;
      }
      if (actual !== expected && differences.length < MAX_DIFFERENCES) {
        differences.push(`(${x}, ${y}): ${actual.toString(16)} instead of ${expected.toString(16)}`);
      }
    }
  }
  return { differences, compared: compared.size };
}

describe('the presenter in Chromium', () => {
  let browser: Browser | string;

  beforeAll(async () => {
    browser = await startChromium();
  }, BROWSER_TIMEOUT);

  afterAll(async () => {
    if (typeof browser !== 'string') {
      await browser.close();
    }
  }, BROWSER_TIMEOUT);

  async function open(context: TestContext): Promise<Page> {
    const started = browser;
    if (typeof started === 'string') {
      return context.skip(started);
    }
    const page = await started.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
    context.onTestFinished(() => page.close());
    await routeRepository(page);
    await page.goto(`${ORIGIN}/test/web/presenter.html`);
    await page.waitForFunction(() => 'c64' in globalThis);
    return page;
  }

  it('asks for a desynchronized context', { timeout: BROWSER_TIMEOUT }, async (context) => {
    const page = await open(context);
    const attributes = await page.evaluate(() => (globalThis as HarnessWindow).c64.attributes());
    expect(attributes.desynchronized).toBe(true);
  });

  it('shows a shared frame as its visible window through the palette', {
    timeout: BROWSER_TIMEOUT,
  }, async (context) => {
    const page = await open(context);
    const readback = await page.evaluate(() => (globalThis as HarnessWindow).c64.shared('colodore'));
    expect(compare(readback, 'colodore')).toEqual(ALL_COMPARED);
  });

  it('shows a transferred frame as its visible window through the palette', {
    timeout: BROWSER_TIMEOUT,
  }, async (context) => {
    const page = await open(context);
    const readback = await page.evaluate(() => (globalThis as HarnessWindow).c64.transfer('peptoPal'));
    expect(compare(readback, 'peptoPal')).toEqual(ALL_COMPARED);
  });

  it('reports a lost context', { timeout: BROWSER_TIMEOUT }, async (context) => {
    const page = await open(context);
    await page.evaluate(() => (globalThis as HarnessWindow).c64.shared('colodore'));
    expect(await page.evaluate(() => (globalThis as HarnessWindow).c64.lose())).toBe(true);
  });

  it('redraws the last frame once the context is restored', { timeout: BROWSER_TIMEOUT }, async (context) => {
    const page = await open(context);
    await page.evaluate(() => (globalThis as HarnessWindow).c64.shared('colodore'));
    await page.evaluate(() => (globalThis as HarnessWindow).c64.lose());
    const readback = await page.evaluate(() => (globalThis as HarnessWindow).c64.restore());
    expect(compare(readback, 'colodore')).toEqual(ALL_COMPARED);
  });

  it('writes each colour of a palette as opaque RGBA bytes', { timeout: BROWSER_TIMEOUT }, async (context) => {
    const page = await open(context);
    const texels = await page.evaluate(() => (globalThis as HarnessWindow).c64.texels('colodore'));
    expect(texels.slice(RED * BYTES_PER_PIXEL, (RED + 1) * BYTES_PER_PIXEL)).toEqual([0x96, 0x28, 0x2e, OPAQUE]);
  });

  it('shows the last frame in another palette once the palette is set', {
    timeout: BROWSER_TIMEOUT,
  }, async (context) => {
    const page = await open(context);
    const readback = await page.evaluate(() => (globalThis as HarnessWindow).c64.recolour('colodore', 'peptoPal'));
    expect(compare(readback, 'peptoPal')).toEqual(ALL_COMPARED);
  });

  it('shows a second frame of the same size in place of the first', { timeout: BROWSER_TIMEOUT }, async (context) => {
    const page = await open(context);
    const readback = await page.evaluate(
      (seed) => (globalThis as HarnessWindow).c64.again('colodore', seed),
      SECOND_SEED,
    );
    expect(compare(readback, 'colodore', SECOND_SEED)).toEqual(ALL_COMPARED);
  });

  it('refuses a frame of a model other than the 6569', { timeout: BROWSER_TIMEOUT }, async (context) => {
    const page = await open(context);
    expect(await page.evaluate(() => (globalThis as HarnessWindow).c64.refuse())).toBe('RangeError');
  });

  it('gives up its resources when it is disposed', { timeout: BROWSER_TIMEOUT }, async (context) => {
    const page = await open(context);
    expect(await page.evaluate(() => (globalThis as HarnessWindow).c64.disposed())).toBe(true);
  });

  it('refuses a canvas that already holds another context', { timeout: BROWSER_TIMEOUT }, async (context) => {
    const page = await open(context);
    const message = await page.evaluate(() => (globalThis as HarnessWindow).c64.otherContext());
    expect(message).toBe('the canvas has no WebGL2 context');
  });

  it('shows a palette set while the context is lost once it is restored', {
    timeout: BROWSER_TIMEOUT,
  }, async (context) => {
    const page = await open(context);
    await page.evaluate(() => (globalThis as HarnessWindow).c64.shared('colodore'));
    await page.evaluate(() => (globalThis as HarnessWindow).c64.lose());
    await page.evaluate(() => (globalThis as HarnessWindow).c64.setPalette('peptoPal'));
    const readback = await page.evaluate(() => (globalThis as HarnessWindow).c64.restore());
    expect(compare(readback, 'peptoPal')).toEqual(ALL_COMPARED);
  });

  it('shows the frame after one it refuses', { timeout: BROWSER_TIMEOUT }, async (context) => {
    const page = await open(context);
    const readback = await page.evaluate(
      (seed) => (globalThis as HarnessWindow).c64.afterRefused('colodore', seed),
      SECOND_SEED,
    );
    expect(compare(readback, 'colodore', SECOND_SEED)).toEqual(ALL_COMPARED);
  });

  it('reports a refused frame as an error of the page', { timeout: BROWSER_TIMEOUT }, async (context) => {
    const page = await open(context);
    await page.evaluate((seed) => (globalThis as HarnessWindow).c64.afterRefused('colodore', seed), SECOND_SEED);
    expect(await page.evaluate(() => (globalThis as HarnessWindow).c64.errors())).toEqual(['RangeError']);
  });

  it('redraws the frame shown before a refused one once the context is restored', {
    timeout: BROWSER_TIMEOUT,
  }, async (context) => {
    const page = await open(context);
    await page.evaluate((seed) => (globalThis as HarnessWindow).c64.refuseShown('colodore', seed), SECOND_SEED);
    await page.evaluate(() => (globalThis as HarnessWindow).c64.lose());
    const readback = await page.evaluate(() => (globalThis as HarnessWindow).c64.restore());
    expect(compare(readback, 'colodore')).toEqual(ALL_COMPARED);
  });
});
