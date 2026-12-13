// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The ROM manager's storage in Chromium (docs/decisions/1035-browser-tests-drive-chromium-through-playwright-core.md):
// it identifies an image by its SHA-1 there and keeps it and its profile across a reload, in the origin private file
// system and in IndexedDB; it lists and deletes the images it keeps; it reads an empty store, and an index file with
// no text, as holding nothing, and keeps every image where its index file holds no JSON; two managers of one origin
// keep each other's images and profiles under the Web Lock they share; and it keeps the images in IndexedDB or in
// memory where the browser lacks or refuses the origin private file system.

import { createHash } from 'node:crypto';
import type { Browser, Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it, type TestContext } from 'vitest';
import { ROM_SIZES, type RomDump } from '../../packages/web/src/lookups/roms.ts';
import type { RomRecord } from '../../packages/web/src/roms/identify.ts';
import type { RomProfile } from '../../packages/web/src/roms/store.ts';
import { BROWSER_TIMEOUT, ORIGIN, routeRepository, startChromium } from './browser.ts';

type BackendKind = 'opfs' | 'indexeddb';
type ScopeName = 'browser' | 'noCreateWritable' | 'refusedOpfs' | 'neither' | 'refusedIndexedDb';

interface Harness {
  store(kind: BackendKind, fill: number, dumps: readonly RomDump[]): Promise<RomRecord>;
  storedProfile(kind: BackendKind): Promise<RomProfile>;
  storedKernal(kind: BackendKind): Promise<number[] | null>;
  empty(kind: BackendKind, sha1: string): Promise<[unknown, unknown]>;
  notJson(text: string): Promise<unknown>;
  keptWithoutJson(fill: number, text: string): Promise<string[]>;
  otherError(): Promise<string | null>;
  listed(kind: BackendKind): Promise<string[]>;
  deleted(kind: BackendKind, sha1: string): Promise<unknown>;
  deleteMissing(kind: BackendKind, sha1: string): Promise<string | null>;
  otherDeleteError(): Promise<string | null>;
  laterDatabase(): Promise<string | null>;
  chosen(scope: ScopeName): Promise<string>;
  openWhileStoring(kind: BackendKind, fill: number): Promise<string[]>;
  addWhileStoring(kind: BackendKind, fill: number): Promise<RomProfile['slots'][]>;
  heldLocks(fill: number): Promise<string[]>;
  noLock(): Promise<unknown>;
}

type HarnessWindow = typeof globalThis & { c64: Harness };

const VIEWPORT = { width: 800, height: 600 };
const FILL = 7;
const KERNAL = new Uint8Array(ROM_SIZES.kernal).fill(FILL);
const KERNAL_SHA1 = createHash('sha1').update(KERNAL).digest('hex');
/** The text of an index file that holds no JSON, as a write cut short may leave it. */
const NOT_JSON = 'not JSON';
/** The text of an index file nothing was written to, as the first write leaves it where the tab closes early. */
const NO_TEXT = '';
/** The Web Lock the ROM managers take around each change, as ROM_LOCK of browser-store.ts names it. */
const ROM_LOCK = 'ncode-c64-roms';
/** The table the page identifies against: the KERNAL above, as a known dump. */
const DUMPS: readonly RomDump[] = [
  {
    kind: 'kernal',
    part: 'test-07',
    label: 'KERNAL of sevens',
    size: ROM_SIZES.kernal,
    sha1: KERNAL_SHA1,
    crc32: '00000000',
    sha1Sources: 1,
    crc32Sources: 1,
  },
];
const BACKENDS: readonly BackendKind[] = ['opfs', 'indexeddb'];
const CHOICES: readonly { kind: string; scope: ScopeName; when: string }[] = [
  { kind: 'opfs', scope: 'browser', when: 'has the origin private file system' },
  { kind: 'indexeddb', scope: 'noCreateWritable', when: 'lacks createWritable' },
  { kind: 'indexeddb', scope: 'refusedOpfs', when: 'refuses the origin private file system' },
  { kind: 'memory', scope: 'neither', when: 'has neither' },
  { kind: 'memory', scope: 'refusedIndexedDb', when: 'refuses IndexedDB' },
];

describe('the ROM storage in Chromium', () => {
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
    const page = await started.newPage({ viewport: VIEWPORT });
    context.onTestFinished(() => page.close());
    await routeRepository(page);
    await page.goto(`${ORIGIN}/test/web/roms.html`);
    await page.waitForFunction(() => 'c64' in globalThis);
    return page;
  }

  /** Stores the KERNAL in `kind` and reloads the page. */
  async function storeAndReload(page: Page, kind: BackendKind): Promise<void> {
    await page.evaluate(([k, fill, dumps]) => (globalThis as HarnessWindow).c64.store(k, fill, dumps), [
      kind,
      FILL,
      DUMPS,
    ] as const);
    await page.reload();
    await page.waitForFunction(() => 'c64' in globalThis);
  }

  it.for(BACKENDS)(
    'identifies an image it stores in %s by its SHA-1',
    { timeout: BROWSER_TIMEOUT },
    async (kind, context) => {
      const page = await open(context);
      const record = await page.evaluate(
        ([k, fill, dumps]) => (globalThis as HarnessWindow).c64.store(k, fill, dumps),
        [kind, FILL, DUMPS] as const,
      );
      expect([record.sha1, record.part]).toEqual([KERNAL_SHA1, 'test-07']);
    },
  );

  it.for(BACKENDS)('keeps an image in %s across a reload', { timeout: BROWSER_TIMEOUT }, async (kind, context) => {
    const page = await open(context);
    await storeAndReload(page, kind);
    expect(await page.evaluate((k) => (globalThis as HarnessWindow).c64.storedKernal(k), kind)).toEqual([
      FILL,
      FILL,
      FILL,
      FILL,
    ]);
  });

  it.for(BACKENDS)('keeps the profile in %s across a reload', { timeout: BROWSER_TIMEOUT }, async (kind, context) => {
    const page = await open(context);
    await storeAndReload(page, kind);
    expect(await page.evaluate((k) => (globalThis as HarnessWindow).c64.storedProfile(k), kind)).toEqual({
      id: 'profile-1',
      name: 'Profile 1',
      slots: { kernal: KERNAL_SHA1 },
    });
  });

  it.for(BACKENDS)(
    'reads no index and no image from an empty %s',
    { timeout: BROWSER_TIMEOUT },
    async (kind, context) => {
      const page = await open(context);
      expect(
        await page.evaluate(([k, sha1]) => (globalThis as HarnessWindow).c64.empty(k, sha1), [
          kind,
          KERNAL_SHA1,
        ] as const),
      ).toEqual([null, null]);
    },
  );

  it.for(BACKENDS)('lists the images it keeps in %s', { timeout: BROWSER_TIMEOUT }, async (kind, context) => {
    const page = await open(context);
    await storeAndReload(page, kind);
    expect(await page.evaluate((k) => (globalThis as HarnessWindow).c64.listed(k), kind)).toEqual([KERNAL_SHA1]);
  });

  it.for(BACKENDS)('deletes an image it keeps in %s', { timeout: BROWSER_TIMEOUT }, async (kind, context) => {
    const page = await open(context);
    await storeAndReload(page, kind);
    expect(
      await page.evaluate(([k, sha1]) => (globalThis as HarnessWindow).c64.deleted(k, sha1), [
        kind,
        KERNAL_SHA1,
      ] as const),
    ).toBeNull();
  });

  it.for(BACKENDS)(
    'deletes an image it does not keep in %s without an error',
    { timeout: BROWSER_TIMEOUT },
    async (kind, context) => {
      const page = await open(context);
      expect(
        await page.evaluate(([k, sha1]) => (globalThis as HarnessWindow).c64.deleteMissing(k, sha1), [
          kind,
          KERNAL_SHA1,
        ] as const),
      ).toBeNull();
    },
  );

  it('passes on an error of the file system other than a missing file as it deletes an image', {
    timeout: BROWSER_TIMEOUT,
  }, async (context) => {
    const page = await open(context);
    expect(await page.evaluate(() => (globalThis as HarnessWindow).c64.otherDeleteError())).toBe('TypeError');
  });

  it('reads an index file that holds no JSON as its text', { timeout: BROWSER_TIMEOUT }, async (context) => {
    const page = await open(context);
    expect(await page.evaluate((text) => (globalThis as HarnessWindow).c64.notJson(text), NOT_JSON)).toBe(NOT_JSON);
  });

  it('reads an index file with no text as no index', { timeout: BROWSER_TIMEOUT }, async (context) => {
    const page = await open(context);
    expect(await page.evaluate((text) => (globalThis as HarnessWindow).c64.notJson(text), NO_TEXT)).toBeNull();
  });

  it('keeps the images in opfs where the index file holds no JSON', {
    timeout: BROWSER_TIMEOUT,
  }, async (context) => {
    const page = await open(context);
    expect(
      await page.evaluate(([fill, text]) => (globalThis as HarnessWindow).c64.keptWithoutJson(fill, text), [
        FILL,
        NOT_JSON,
      ] as const),
    ).toEqual([KERNAL_SHA1]);
  });

  it('passes on an error of the file system other than a missing file', {
    timeout: BROWSER_TIMEOUT,
  }, async (context) => {
    const page = await open(context);
    expect(await page.evaluate(() => (globalThis as HarnessWindow).c64.otherError())).toBe('TypeError');
  });

  it('refuses an IndexedDB database of a later version', { timeout: BROWSER_TIMEOUT }, async (context) => {
    const page = await open(context);
    expect(await page.evaluate(() => (globalThis as HarnessWindow).c64.laterDatabase())).toBe('VersionError');
  });

  it.for(CHOICES)(
    'keeps the images in $kind where the browser $when',
    { timeout: BROWSER_TIMEOUT },
    async (choice, context) => {
      const page = await open(context);
      expect(await page.evaluate((scope) => (globalThis as HarnessWindow).c64.chosen(scope), choice.scope)).toBe(
        choice.kind,
      );
    },
  );

  it.for(BACKENDS)(
    'keeps the image one manager stores as another opens in %s',
    { timeout: BROWSER_TIMEOUT },
    async (kind, context) => {
      const page = await open(context);
      expect(
        await page.evaluate(([k, fill]) => (globalThis as HarnessWindow).c64.openWhileStoring(k, fill), [
          kind,
          FILL,
        ] as const),
      ).toEqual([KERNAL_SHA1]);
    },
  );

  it.for(BACKENDS)(
    'keeps the profile one manager adds as another stores an image in %s',
    { timeout: BROWSER_TIMEOUT },
    async (kind, context) => {
      const page = await open(context);
      expect(
        await page.evaluate(([k, fill]) => (globalThis as HarnessWindow).c64.addWhileStoring(k, fill), [
          kind,
          FILL,
        ] as const),
      ).toEqual([{ kernal: KERNAL_SHA1 }, {}]);
    },
  );

  it('holds the Web Lock of the ROM managers as it stores an image', { timeout: BROWSER_TIMEOUT }, async (context) => {
    const page = await open(context);
    expect(await page.evaluate((fill) => (globalThis as HarnessWindow).c64.heldLocks(fill), FILL)).toEqual([ROM_LOCK]);
  });

  it('takes no lock where the browser lacks the Web Locks API', { timeout: BROWSER_TIMEOUT }, async (context) => {
    const page = await open(context);
    expect(await page.evaluate(() => (globalThis as HarnessWindow).c64.noLock())).toBeNull();
  });
});
