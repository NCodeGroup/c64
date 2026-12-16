// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The ROM manager (docs/designs/emulator-design.md, section 9): it stores each image the user gives it in a backend,
// identified by its size and SHA-1, keeps profiles of one image per slot and the profile in use, and says what to
// warn about, never blocking an image. It deletes an image once no profile holds it, and asks for persistent storage
// when it stores its first image. Nothing it holds leaves the browser (ADR-1011). The managers of the page's tabs
// share the storage: each opens and makes each change under the lock they share where it is given one, on the index
// the storage keeps then, so no manager deletes an image another stores or writes over a profile another adds.

import { ROM_DUMPS, type RomDump, type RomKind } from '../lookups/roms.ts';
import { identifyRom, ROM_SLOTS, type RomRecord } from './identify.ts';
import { emptyIndex, isRomIndex, type RomBackend, type RomIndex, type RomProfile } from './store.ts';
import { type RomSlots, type RomWarning, romWarnings } from './warnings.ts';

/** Runs `work` while no other manager that shares the lock runs any, as a Web Lock does across an origin's tabs. */
export type RomLock = <T>(work: () => Promise<T>) => Promise<T>;

export interface RomManagerOptions {
  /** Asks the browser to keep the origin's storage, as `navigator.storage.persist()` does. */
  readonly persist?: () => Promise<boolean>;
  /** The time an image is added at. */
  readonly now?: () => Date;
  /** The table of known dumps an image is identified against. */
  readonly dumps?: readonly RomDump[];
  /** The lock the managers of the storage share; without one, the manager runs its work at once. */
  readonly lock?: RomLock | undefined;
}

/** The lock of a manager given none, which runs the work at once. */
const NO_LOCK: RomLock = (work) => work();

/** The error the manager refuses a stored index it cannot read with, damaged or of a later layout. */
export const UNREADABLE_INDEX =
  'the stored ROM index is damaged or of a later version of the page, so the ROM manager leaves it and every stored ' +
  'image as they are';

/** The id of the profile numbered `number`, as the first profile's, `profile-1`. */
function profileId(number: number): string {
  return `profile-${number}`;
}

/**
 * The index `backend` keeps, or an empty one where it keeps none. An index of another shape, damaged or of a later
 * layout, is refused with UNREADABLE_INDEX, so that nothing deletes the images it lists.
 */
async function storedIndex(backend: RomBackend): Promise<RomIndex> {
  const stored = await backend.readIndex();
  if (stored === undefined) {
    return emptyIndex();
  }
  if (!isRomIndex(stored)) {
    throw new Error(UNREADABLE_INDEX);
  }
  return stored;
}

export class RomManager {
  readonly backend: RomBackend;
  private readonly persist: () => Promise<boolean>;
  private readonly now: () => Date;
  private readonly dumps: readonly RomDump[];
  private readonly lock: RomLock;
  private state: RomIndex;
  /** The last change asked for, which the next waits for, so each reads the index the one before it wrote. */
  private queue: Promise<unknown> = Promise.resolve();

  private constructor(backend: RomBackend, index: RomIndex, options: RomManagerOptions) {
    this.backend = backend;
    this.state = index;
    this.persist = options.persist ?? (async () => false);
    this.now = options.now ?? (() => new Date());
    this.dumps = options.dumps ?? ROM_DUMPS;
    this.lock = options.lock ?? NO_LOCK;
  }

  /**
   * A manager over `backend`, with the index it keeps, or an empty one where it keeps none. It deletes each image the
   * backend keeps that the index doesn't list, such as one a failure left between writing the index and deleting the
   * image, under the lock of `options`, so it never deletes one another manager has stored and not yet listed. It
   * refuses an index it cannot read with UNREADABLE_INDEX, and then deletes nothing.
   */
  static async open(backend: RomBackend, options: RomManagerOptions = {}): Promise<RomManager> {
    const index = await (options.lock ?? NO_LOCK)(async () => {
      const stored = await storedIndex(backend);
      const listed = new Set(stored.images.map((record) => record.sha1));
      for (const sha1 of await backend.listImages()) {
        if (!listed.has(sha1)) {
          await backend.deleteImage(sha1);
        }
      }
      return stored;
    });
    return new RomManager(backend, index, options);
  }

  /** The index as the manager last read or wrote it. */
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
   * than the slot's with the RangeError of `identifyRom`. The index lists an image once, however many slots hold it,
   * and the image the slot held is deleted once no profile holds it. Storing the first image asks for persistent
   * storage after the lock is released and answers without waiting for the browser's answer, so a prompt the browser
   * shows holds neither another manager's change nor the page's restart; a refusal changes nothing, since the image is
   * stored either way.
   */
  async add(slot: RomKind, bytes: Uint8Array<ArrayBuffer>): Promise<RomRecord> {
    const { record, first } = await this.serial(() => this.store(slot, bytes));
    if (first) {
      void this.persist().catch(() => false);
    }
    return record;
  }

  /**
   * Adds an empty profile, named after its number, and puts it in use. Its number is the count of profiles with it, or
   * the first number after that which no profile's id has, as after a profile is deleted, so no two ids are the same.
   */
  createProfile(): Promise<RomProfile> {
    return this.serial(async () => {
      const taken = new Set(this.state.profiles.map((profile) => profile.id));
      let number = this.state.profiles.length + 1;
      while (taken.has(profileId(number))) {
        number++;
      }
      const profile: RomProfile = { id: profileId(number), name: `Profile ${number}`, slots: {} };
      await this.write({ ...this.state, profiles: [...this.state.profiles, profile], active: profile.id });
      return profile;
    });
  }

  /** Puts the profile `id` in use, refusing an id the index lacks with a RangeError. */
  selectProfile(id: string): Promise<void> {
    return this.serial(async () => {
      this.checkProfile(id);
      await this.write({ ...this.state, active: id });
    });
  }

  /**
   * Names the profile `id` `name`, without its leading and trailing blanks, refusing an id the index lacks and a name
   * of blanks alone with a RangeError.
   */
  renameProfile(id: string, name: string): Promise<void> {
    return this.serial(async () => {
      this.checkProfile(id);
      const trimmed = name.trim();
      if (trimmed === '') {
        throw new RangeError('a ROM profile needs a name');
      }
      await this.write({
        ...this.state,
        profiles: this.state.profiles.map((profile) => (profile.id === id ? { ...profile, name: trimmed } : profile)),
      });
    });
  }

  /**
   * Deletes the profile `id`, and the bytes of each of its images that no profile left holds. Deleting the profile in
   * use puts the first profile left in use. Refuses an id the index lacks, and the last profile, with a RangeError, so
   * a profile is always in use.
   */
  deleteProfile(id: string): Promise<void> {
    return this.serial(async () => {
      this.checkProfile(id);
      const profiles = this.state.profiles.filter((profile) => profile.id !== id);
      const [first] = profiles;
      if (first === undefined) {
        throw new RangeError('the last ROM profile cannot be deleted');
      }
      const active = this.state.active === id ? first.id : this.state.active;
      await this.commit({ ...this.state, profiles, active });
    });
  }

  /** Empties `slot` of the profile in use, deleting the bytes of the image it held once no profile holds it. */
  remove(slot: RomKind): Promise<void> {
    return this.serial(async () => {
      const active = this.state.active;
      await this.commit({
        ...this.state,
        profiles: this.state.profiles.map((profile) =>
          profile.id === active
            ? { ...profile, slots: Object.fromEntries(Object.entries(profile.slots).filter(([kind]) => kind !== slot)) }
            : profile,
        ),
      });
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

  /**
   * Runs `work` once every change asked for before it has run, failed or not, and under the lock, on the index the
   * backend keeps then, which another manager may have written.
   */
  private serial<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(() =>
      this.lock(async () => {
        await this.refresh();
        return work();
      }),
    );
    this.queue = result.catch(() => undefined);
    return result;
  }

  /**
   * Reads the index the backend keeps, as another manager may have written it, keeping this manager's profile in use
   * while the index lists it, so a change acts on the profile this manager shows.
   */
  private async refresh(): Promise<void> {
    const stored = await storedIndex(this.backend);
    const listed = stored.profiles.some((profile) => profile.id === this.state.active);
    this.state = { ...stored, active: listed ? this.state.active : stored.active };
  }

  /** Stores the image and puts it in `slot`; `first` says it is the first image the index lists. */
  private async store(slot: RomKind, bytes: Uint8Array<ArrayBuffer>): Promise<{ record: RomRecord; first: boolean }> {
    const identified = await identifyRom(slot, bytes, this.now().toISOString(), this.dumps);
    const listed = this.state.images.find((record) => record.sha1 === identified.sha1);
    const first = this.state.images.length === 0;
    await this.backend.writeImage(identified.sha1, bytes);
    const active = this.state.active;
    await this.commit({
      ...this.state,
      images: listed === undefined ? [...this.state.images, identified] : this.state.images,
      profiles: this.state.profiles.map((profile) =>
        profile.id === active ? { ...profile, slots: { ...profile.slots, [slot]: identified.sha1 } } : profile,
      ),
    });
    return { record: listed ?? identified, first };
  }

  private async write(index: RomIndex): Promise<void> {
    await this.backend.writeIndex(index);
    this.state = index;
  }

  /**
   * Writes `index` without the images no profile holds, then deletes their bytes: an image the index no longer lists
   * that a failure leaves in the backend goes the next time the manager opens.
   */
  private async commit(index: RomIndex): Promise<void> {
    const held = new Set(index.profiles.flatMap((profile) => Object.values(profile.slots)));
    await this.write({ ...index, images: index.images.filter((record) => held.has(record.sha1)) });
    for (const record of index.images) {
      if (!held.has(record.sha1)) {
        await this.backend.deleteImage(record.sha1);
      }
    }
  }

  /** Refuses an id the index lacks with a RangeError. */
  private checkProfile(id: string): void {
    if (!this.state.profiles.some((profile) => profile.id === id)) {
      throw new RangeError(`no ROM profile has the id ${id}`);
    }
  }
}
