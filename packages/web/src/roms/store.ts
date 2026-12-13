// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// What the ROM manager keeps between visits (docs/designs/emulator-design.md, section 9): each image under its SHA-1,
// and one index that lists the images, the profiles and the profile in use. A `RomBackend` keeps them: the
// `MemoryBackend` below for the session alone, and those of `browser-store.ts` in the origin private file system or
// IndexedDB.

import type { RomKind } from '../lookups/roms.ts';
import type { RomRecord } from './identify.ts';

/** A profile: one image per slot, each named by its SHA-1. */
export interface RomProfile {
  readonly id: string;
  readonly name: string;
  readonly slots: Readonly<Partial<Record<RomKind, string>>>;
}

/** The version of the index's layout, the only one `isRomIndex` accepts. */
export const INDEX_VERSION = 1;

export interface RomIndex {
  readonly version: typeof INDEX_VERSION;
  readonly images: readonly RomRecord[];
  readonly profiles: readonly RomProfile[];
  /** The id of the profile in use. */
  readonly active: string;
}

/** Where the ROM manager keeps its index and its images. */
export interface RomBackend {
  /** Where it keeps them: the origin private file system, IndexedDB, or memory for the session. */
  readonly kind: 'opfs' | 'indexeddb' | 'memory';
  /**
   * The index as it was written, or undefined where none is kept. The manager checks it with `isRomIndex` and refuses a
   * value of another shape, such as the text of an index file that holds no JSON.
   */
  readIndex(): Promise<unknown>;
  writeIndex(index: RomIndex): Promise<void>;
  /** The image with SHA-1 `sha1`, or undefined where none is kept, as after the browser evicts it. */
  readImage(sha1: string): Promise<Uint8Array<ArrayBuffer> | undefined>;
  writeImage(sha1: string, bytes: Uint8Array<ArrayBuffer>): Promise<void>;
  /** Deletes the image with SHA-1 `sha1`; one it doesn't keep is no error. */
  deleteImage(sha1: string): Promise<void>;
  /** The SHA-1 of each image it keeps. */
  listImages(): Promise<string[]>;
}

/** The profile a new index starts with. */
export const FIRST_PROFILE: RomProfile = { id: 'profile-1', name: 'Profile 1', slots: {} };

/** The index of a manager that keeps nothing yet: one empty profile, in use. */
export function emptyIndex(): RomIndex {
  return { version: INDEX_VERSION, images: [], profiles: [FIRST_PROFILE], active: FIRST_PROFILE.id };
}

/** Whether `value` has an index's shape: this layout's version, its two lists, and a profile in use that it lists. */
export function isRomIndex(value: unknown): value is RomIndex {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const index = value as Partial<Record<keyof RomIndex, unknown>>;
  return (
    index.version === INDEX_VERSION &&
    Array.isArray(index.images) &&
    Array.isArray(index.profiles) &&
    index.profiles.some((profile: Partial<RomProfile> | null) => profile?.id === index.active)
  );
}

/** Keeps the index and the images in memory, for the session alone, where the browser keeps neither. */
export class MemoryBackend implements RomBackend {
  readonly kind = 'memory';
  private index: RomIndex | undefined;
  private readonly images = new Map<string, Uint8Array<ArrayBuffer>>();

  async readIndex(): Promise<RomIndex | undefined> {
    return this.index;
  }

  async writeIndex(index: RomIndex): Promise<void> {
    this.index = index;
  }

  async readImage(sha1: string): Promise<Uint8Array<ArrayBuffer> | undefined> {
    return this.images.get(sha1)?.slice();
  }

  async writeImage(sha1: string, bytes: Uint8Array<ArrayBuffer>): Promise<void> {
    this.images.set(sha1, bytes.slice());
  }

  async deleteImage(sha1: string): Promise<void> {
    this.images.delete(sha1);
  }

  async listImages(): Promise<string[]> {
    return [...this.images.keys()];
  }
}
