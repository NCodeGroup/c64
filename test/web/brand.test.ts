// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The files the page vendors from an NCodeGroup/brand release (ADR-0095, item 3): `vendor-brand.mjs --check` finds
// each as `packages/web/vendor/brand/brand.lock.json` pins it and names one that differs, the lock takes every font
// `css/fonts.css` loads with the licence of its family and the brand's own terms, and the lint script runs the check.

import { spawnSync } from 'node:child_process';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const BRAND = path.join(ROOT, 'packages', 'web', 'vendor', 'brand');
const SCRIPT = path.join(BRAND, 'vendor-brand.mjs');
/** The lock's file name, in the vendored folder and in each copy of it. */
const LOCK_FILE = 'brand.lock.json';
const LOCK = path.join(BRAND, LOCK_FILE);
/** The vendored file a copy changes, removes or leaves unpinned. */
const STYLESHEET = 'css/fonts.css';
/** One run of `vendor-brand.mjs --check`, a child process. */
const CHECK_TIMEOUT = 30_000;
/** The release the lock pins. */
const VERSION = '0.28.0';
/**
 * The files the lock pins: the script, the brand's licence and copyright notice, the theme's data, the stylesheet, its
 * six fonts and their two licences.
 */
const VENDORED_FILES = 13;
/** The fonts `css/fonts.css` loads, in its order. */
const FONTS = [
  'fonts/instrument-sans-latin-wdth-normal.woff2',
  'fonts/instrument-sans-latin-ext-wdth-normal.woff2',
  'fonts/instrument-sans-latin-wdth-italic.woff2',
  'fonts/instrument-sans-latin-ext-wdth-italic.woff2',
  'fonts/martian-mono-latin-wdth-normal.woff2',
  'fonts/martian-mono-latin-ext-wdth-normal.woff2',
];
/** The licence of each font family, which the SIL Open Font License asks every copy of a font to carry. */
const FONT_LICENSES = ['fonts/OFL-Instrument-Sans.txt', 'fonts/OFL-Martian-Mono.txt'];
/** The terms of the brand's files, which the folder that holds them keeps beside them. */
const BRAND_TERMS = ['LICENSE.txt', 'COPYRIGHT.txt'];
/** A font file `css/fonts.css` loads, as its `src` names it. */
const FONT_URL = /url\("\.\.\/(fonts\/[^"]+)"\)/g;
/** The root script that runs the check. */
const BRAND_CHECK =
  'node packages/web/vendor/brand/vendor-brand.mjs --check --lock packages/web/vendor/brand/brand.lock.json';

interface Lock {
  version: string;
  files: Record<string, { source: string; sha256: string }>;
}

function check(lock: string) {
  return spawnSync(process.execPath, [SCRIPT, '--check', '--lock', lock], {
    encoding: 'utf8',
    timeout: CHECK_TIMEOUT,
  });
}

/** A copy of the vendored files and their lock in a new temporary folder. */
async function copyBrand(): Promise<string> {
  const folder = await mkdtemp(path.join(tmpdir(), 'c64-brand-'));
  await cp(BRAND, folder, { recursive: true });
  return folder;
}

async function readLock(): Promise<Lock> {
  return JSON.parse(await readFile(LOCK, 'utf8')) as Lock;
}

async function scripts(): Promise<Record<string, string>> {
  const manifest = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>;
  };
  return manifest.scripts;
}

describe('the vendored brand files', { timeout: CHECK_TIMEOUT }, () => {
  /** A copy whose stylesheet differs from the lock. */
  let changed = '';
  /** A copy without the stylesheet. */
  let missing = '';
  /** A copy whose lock has no SHA-256 for the stylesheet. */
  let unpinned = '';

  beforeAll(async () => {
    changed = await copyBrand();
    await writeFile(path.join(changed, STYLESHEET), '/* changed */\n');
    missing = await copyBrand();
    await rm(path.join(missing, STYLESHEET));
    unpinned = await copyBrand();
    const lock = await readLock();
    lock.files[STYLESHEET] = { source: STYLESHEET, sha256: '' };
    await writeFile(path.join(unpinned, LOCK_FILE), `${JSON.stringify(lock, null, 2)}\n`);
  });

  afterAll(async () => {
    for (const copy of [changed, missing, unpinned]) {
      await rm(copy, { recursive: true, force: true });
    }
  });

  it('match the lock', () => {
    const result = check(LOCK);
    expect([result.status, result.stdout.trim()]).toEqual([
      0,
      `brand ${VERSION}: ${VENDORED_FILES} vendored files match the lock.`,
    ]);
  });

  it('name a file that differs from the lock', () => {
    const result = check(path.join(changed, LOCK_FILE));
    expect([result.status, result.stderr.split('\n')[0]]).toEqual([
      1,
      `${STYLESHEET}: differs from ${STYLESHEET} of brand ${VERSION}`,
    ]);
  });

  it('name a file that is missing', () => {
    const result = check(path.join(missing, LOCK_FILE));
    expect([result.status, result.stderr.split('\n')[0]]).toEqual([1, `${STYLESHEET}: missing`]);
  });

  it('name a file the lock has no SHA-256 for', () => {
    const result = check(path.join(unpinned, LOCK_FILE));
    expect([result.status, result.stderr.split('\n')[0]]).toEqual([
      1,
      `${STYLESHEET}: the lock has no SHA-256 for it; run --update`,
    ]);
  });

  it('take every font css/fonts.css loads', async () => {
    const css = await readFile(path.join(BRAND, STYLESHEET), 'utf8');
    const lock = await readLock();
    const loaded = [...css.matchAll(FONT_URL)].map(([, font]) =>
      font !== undefined && font in lock.files ? font : `${font} is not locked`,
    );
    expect(loaded).toEqual(FONTS);
  });

  it('take the licence of each font family', async () => {
    const lock = await readLock();
    expect(FONT_LICENSES.map((file) => file in lock.files)).toEqual([true, true]);
  });

  it("take the brand's licence and copyright notice", async () => {
    const lock = await readLock();
    expect(BRAND_TERMS.map((file) => file in lock.files)).toEqual([true, true]);
  });
});

describe('the root scripts', () => {
  it('check the vendored brand files against the lock', async () => {
    expect((await scripts())['brand:check']).toBe(BRAND_CHECK);
  });

  it('run the brand check in the lint script', async () => {
    expect((await scripts()).lint).toBe(
      'biome ci --error-on-warnings . && pnpm run brand:check && pnpm run libresidfp:check',
    );
  });
});
