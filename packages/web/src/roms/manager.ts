// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The ROM manager (docs/designs/emulator-design.md, section 9): it stores each image the user gives it in a backend,
// identified by its size and SHA-1, keeps profiles of one image per slot and the profile in use, and says what to
// warn about, never blocking an image. It asks for persistent storage when it stores its first image. Nothing it holds
// leaves the browser (ADR-1011).

import { ROM_DUMPS, type RomDump, type RomKind } from '../lookups/roms.ts';
import { identifyRom, ROM_SLOTS, type RomRecord } from './identify.ts';
import { emptyIndex, isRomIndex, type RomBackend, type RomIndex, type RomProfile } from './store.ts';
import { type RomSlots, type RomWarning, romWarnings } from './warnings.ts';

export interface RomManagerOptions {
  /** Asks the browser to keep the origin's storage, as `navigator.storage.persist()` does. */
  readonly persist?: () => Promise<boolean>;
  /** The time an image is added at. */
  readonly now?: () => Date;
  /** The table of known dumps an image is identified against. */
  readonly dumps?: readonly RomDump[];
}

export class RomManager {
  readonly backend: RomBackend;
  private readonly persist: () => Promise<boolean>;
  private readonly now: () => Date;
  private readonly dumps: readonly RomDump[];
  private state: RomIndex;
  /** The last change asked for, which the next waits for, so each reads the index the one before it wrote. */
  private queue: Promise<unknown> = Promise.resolve();

  private constructor(backend: RomBackend, index: RomIndex, options: RomManagerOptions) {
    this.backend = backend;
    this.state = index;
    this.persist = options.persist ?? (async () => false);
    this.now = options.now ?? (() => new Date());
    this.dumps = options.dumps ?? ROM_DUMPS;
  }

  /** A manager over `backend`, with the index it keeps, or an empty one where it keeps none or one of another shape. */
  static async open(backend: RomBackend, options: RomManagerOptions = {}): Promise<RomManager> {
    const stored = await backend.readIndex();
    return new RomManager(backend, isRomIndex(stored) ? stored : emptyIndex(), options);
  }

  /** The index as the manager last wrote it. */
  get index(): RomIndex {
    return this.state;
  }

  /** The profile in use. */
  get profile(): RomProfile {
    return this.state.profiles.find((profile) => profile.id === this.state.active)!;
  }

  /** The images of the slots of `profile`, the profile in use where it is left out. */
  slots(profile: RomProfile = this.profile): RomSlots {
    const slots: Partial<Record<RomKind, RomRecord>> = {};
    for (const slot of ROM_SLOTS) {
      const image = this.state.images.find((record) => record.sha1 === profile.slots[slot]);
      if (image !== undefined) {
        slots[slot] = image;
      }
    }
    return slots;
  }

  /** The warnings about the profile in use. */
  warnings(): RomWarning[] {
    return romWarnings(this.slots());
  }

  /**
   * Stores `bytes` under their SHA-1 and puts them in `slot` of the profile in use, refusing an image of another size
   * than the slot's with the RangeError of `identifyRom`. The index lists an image once, however many slots hold it.
   * Storing the first image asks for persistent storage; a refusal changes nothing, since the image is stored either
   * way.
   */
  add(slot: RomKind, bytes: Uint8Array<ArrayBuffer>): Promise<RomRecord> {
    return this.serial(() => this.store(slot, bytes));
  }

  /** Adds an empty profile, named after its number, and puts it in use. */
  createProfile(): Promise<RomProfile> {
    return this.serial(async () => {
      const number = this.state.profiles.length + 1;
      const profile: RomProfile = { id: `profile-${number}`, name: `Profile ${number}`, slots: {} };
      await this.write({ ...this.state, profiles: [...this.state.profiles, profile], active: profile.id });
      return profile;
    });
  }

  /** Puts the profile `id` in use, refusing an id the index lacks with a RangeError. */
  selectProfile(id: string): Promise<void> {
    return this.serial(async () => {
      if (!this.state.profiles.some((profile) => profile.id === id)) {
        throw new RangeError(`no ROM profile has the id ${id}`);
      }
      await this.write({ ...this.state, active: id });
    });
  }

  /**
   * The bytes of each image of the profile in use, by slot. An image the backend no longer keeps, as after the browser
   * evicts the origin's storage, leaves the index and every profile, so the page asks for it again.
   */
  images(): Promise<Partial<Record<RomKind, Uint8Array<ArrayBuffer>>>> {
    return this.serial(async () => {
      const images: Partial<Record<RomKind, Uint8Array<ArrayBuffer>>> = {};
      const lost = new Set<string>();
      for (const [slot, record] of Object.entries(this.slots()) as [RomKind, RomRecord][]) {
        const bytes = await this.backend.readImage(record.sha1);
        if (bytes === undefined) {
          lost.add(record.sha1);
        } else {
          images[slot] = bytes;
        }
      }
      if (lost.size > 0) {
        await this.write({
          ...this.state,
          images: this.state.images.filter((record) => !lost.has(record.sha1)),
          profiles: this.state.profiles.map((profile) => ({
            ...profile,
            slots: Object.fromEntries(Object.entries(profile.slots).filter(([, sha1]) => !lost.has(sha1))),
          })),
        });
      }
      return images;
    });
  }

  /** Runs `work` once every change asked for before it has run, failed or not. */
  private serial<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(work);
    this.queue = result.catch(() => undefined);
    return result;
  }

  private async store(slot: RomKind, bytes: Uint8Array<ArrayBuffer>): Promise<RomRecord> {
    const identified = await identifyRom(slot, bytes, this.now().toISOString(), this.dumps);
    const listed = this.state.images.find((record) => record.sha1 === identified.sha1);
    const first = this.state.images.length === 0;
    await this.backend.writeImage(identified.sha1, bytes);
    const active = this.state.active;
    await this.write({
      ...this.state,
      images: listed === undefined ? [...this.state.images, identified] : this.state.images,
      profiles: this.state.profiles.map((profile) =>
        profile.id === active ? { ...profile, slots: { ...profile.slots, [slot]: identified.sha1 } } : profile,
      ),
    });
    if (first) {
      await this.persist().catch(() => false);
    }
    return listed ?? identified;
  }

  private async write(index: RomIndex): Promise<void> {
    await this.backend.writeIndex(index);
    this.state = index;
  }
}
