// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  emptyIndex,
  FIRST_PROFILE,
  INDEX_VERSION,
  isRomIndex,
  MemoryBackend,
} from '../../packages/web/src/roms/store.ts';

const SHA1 = '0123456789abcdef0123456789abcdef01234567';
const OTHER_SHA1 = '89abcdef0123456789abcdef0123456789abcdef';
const IMAGE = Uint8Array.of(1, 2, 3);

describe('emptyIndex', () => {
  it('holds one empty profile, in use', () => {
    expect(emptyIndex()).toEqual({
      version: INDEX_VERSION,
      images: [],
      profiles: [{ id: 'profile-1', name: 'Profile 1', slots: {} }],
      active: 'profile-1',
    });
  });
});

describe('isRomIndex', () => {
  it('accepts an empty index', () => {
    expect(isRomIndex(emptyIndex())).toBe(true);
  });

  it('refuses a value that is no object', () => {
    expect([undefined, null, 'index', 1].map((value) => isRomIndex(value))).toEqual([false, false, false, false]);
  });

  it('refuses another version of the layout', () => {
    expect(isRomIndex({ ...emptyIndex(), version: INDEX_VERSION + 1 })).toBe(false);
  });

  it('refuses an index without its lists', () => {
    expect(
      [
        { ...emptyIndex(), images: {} },
        { ...emptyIndex(), profiles: 'none' },
      ].map(isRomIndex),
    ).toEqual([false, false]);
  });

  it('refuses an index whose profile in use it does not list', () => {
    expect(isRomIndex({ ...emptyIndex(), active: `${FIRST_PROFILE.id}-other` })).toBe(false);
  });
});

describe('MemoryBackend', () => {
  it('keeps no index before one is written', async () => {
    expect(await new MemoryBackend().readIndex()).toBeUndefined();
  });

  it('reads the index it was given', async () => {
    const backend = new MemoryBackend();
    await backend.writeIndex(emptyIndex());
    expect(await backend.readIndex()).toEqual(emptyIndex());
  });

  it('keeps no image it was not given', async () => {
    expect(await new MemoryBackend().readImage(SHA1)).toBeUndefined();
  });

  it('reads an image it was given', async () => {
    const backend = new MemoryBackend();
    await backend.writeImage(SHA1, IMAGE);
    expect(await backend.readImage(SHA1)).toEqual(IMAGE);
  });

  it('keeps a copy of an image, which a change to the bytes it was given leaves as it was', async () => {
    const backend = new MemoryBackend();
    const bytes = IMAGE.slice();
    await backend.writeImage(SHA1, bytes);
    bytes.fill(0);
    expect(await backend.readImage(SHA1)).toEqual(IMAGE);
  });

  it('deletes an image it was given', async () => {
    const backend = new MemoryBackend();
    await backend.writeImage(SHA1, IMAGE);
    await backend.deleteImage(SHA1);
    expect(await backend.readImage(SHA1)).toBeUndefined();
  });

  it('deletes an image it was not given without an error', async () => {
    await expect(new MemoryBackend().deleteImage(SHA1)).resolves.toBeUndefined();
  });

  it('lists no image before one is given', async () => {
    expect(await new MemoryBackend().listImages()).toEqual([]);
  });

  it('lists the SHA-1 of each image it was given', async () => {
    const backend = new MemoryBackend();
    await backend.writeImage(SHA1, IMAGE);
    await backend.writeImage(OTHER_SHA1, IMAGE);
    expect(await backend.listImages()).toEqual([SHA1, OTHER_SHA1]);
  });
});
