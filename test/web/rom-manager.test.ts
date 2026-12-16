// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ROM_SIZES, type RomDump, type RomKind } from '../../packages/web/src/lookups/roms.ts';
import { type RomLock, RomManager, UNREADABLE_INDEX } from '../../packages/web/src/roms/manager.ts';
import { emptyIndex, INDEX_VERSION, MemoryBackend, type RomIndex } from '../../packages/web/src/roms/store.ts';

const ADDED_AT = '2026-12-13T00:00:00.000Z';
const SHORT_BYTES = 100;

/** An image of `kind` whose every byte is `fill`. */
function image(kind: RomKind, fill: number): Uint8Array<ArrayBuffer> {
  return new Uint8Array(ROM_SIZES[kind]).fill(fill);
}

function sha1(bytes: Uint8Array): string {
  return createHash('sha1').update(bytes).digest('hex');
}

const KERNAL = image('kernal', 1);
const BASIC = image('basic', 2);
const CHARGEN = image('chargen', 3);
/** A second KERNAL, which replaces the first in its slot. */
const OTHER_KERNAL = image('kernal', 4);
/** The name a test gives a profile, and that name between blanks. */
const NAME = 'Commodore';
const BLANKS = ' \t ';
/** An index of a later layout than the manager reads. */
const LATER_INDEX = { ...emptyIndex(), version: INDEX_VERSION + 1 };
/** The table the tests identify against: the KERNAL above, as a known dump. */
const DUMPS: readonly RomDump[] = [
  {
    kind: 'kernal',
    part: 'test-01',
    label: 'KERNAL of ones',
    size: ROM_SIZES.kernal,
    sha1: sha1(KERNAL),
    crc32: '00000000',
    sha1Sources: 1,
    crc32Sources: 1,
  },
];

/** A backend that writes its index a moment after it is asked to, as the browser's storage does. */
class SlowBackend extends MemoryBackend {
  override async writeIndex(index: RomIndex): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 1));
    await super.writeIndex(index);
  }
}

/** A lock that runs each work once the work asked for before it has run, as a Web Lock does across an origin's tabs. */
function sharedLock(): RomLock {
  let last: Promise<unknown> = Promise.resolve();
  return (work) => {
    const result = last.then(work);
    last = result.catch(() => undefined);
    return result;
  };
}

/** Has `backend` run `then` once it has written an image, before the manager that writes it lists it. */
function afterImageWrite(backend: MemoryBackend, then: () => void): void {
  const writeImage = backend.writeImage.bind(backend);
  Object.assign(backend, {
    writeImage: async (hash: string, bytes: Uint8Array<ArrayBuffer>) => {
      await writeImage(hash, bytes);
      then();
    },
  });
}

/** A manager over `backend` that identifies against DUMPS, adds at ADDED_AT and counts its requests to persist. */
async function open(backend = new MemoryBackend(), persist = async () => true) {
  const calls = { persist: 0 };
  const manager = await RomManager.open(backend, {
    dumps: DUMPS,
    now: () => new Date(ADDED_AT),
    persist: () => {
      calls.persist++;
      return persist();
    },
  });
  return { backend, manager, calls };
}

describe('RomManager.open', () => {
  it('starts from an empty index where the backend keeps none', async () => {
    const { manager } = await open();
    expect(manager.index).toEqual(emptyIndex());
  });

  it('starts from the index the backend keeps', async () => {
    const backend = new MemoryBackend();
    const index: RomIndex = { ...emptyIndex(), profiles: [{ id: 'mine', name: 'Mine', slots: {} }], active: 'mine' };
    await backend.writeIndex(index);
    const { manager } = await open(backend);
    expect(manager.index).toEqual(index);
  });

  it('refuses an index of a later layout', async () => {
    const backend = new MemoryBackend();
    Object.assign(backend, { readIndex: async (): Promise<unknown> => LATER_INDEX });
    await expect(open(backend)).rejects.toEqual(new Error(UNREADABLE_INDEX));
  });

  it('deletes no stored image where its index is of a later layout', async () => {
    const backend = new MemoryBackend();
    await backend.writeImage(sha1(KERNAL), KERNAL);
    Object.assign(backend, { readIndex: async (): Promise<unknown> => LATER_INDEX });
    await open(backend).catch(() => undefined);
    expect(await backend.listImages()).toEqual([sha1(KERNAL)]);
  });

  it('deletes no stored image where the backend fails to read its index', async () => {
    const backend = new MemoryBackend();
    await backend.writeImage(sha1(KERNAL), KERNAL);
    Object.assign(backend, {
      readIndex: async () => {
        throw new Error('refused');
      },
    });
    await open(backend).catch(() => undefined);
    expect(await backend.listImages()).toEqual([sha1(KERNAL)]);
  });

  it('deletes each stored image its index does not list', async () => {
    const backend = new MemoryBackend();
    await backend.writeImage(sha1(KERNAL), KERNAL);
    await open(backend);
    expect(await backend.listImages()).toEqual([]);
  });

  it('keeps each stored image its index lists', async () => {
    const { manager, backend } = await open();
    await manager.add('kernal', KERNAL);
    await open(backend);
    expect(await backend.listImages()).toEqual([sha1(KERNAL)]);
  });
});

describe('RomManager.add', () => {
  it('identifies the image it adds', async () => {
    const { manager } = await open();
    expect(await manager.add('kernal', KERNAL)).toEqual({
      sha1: sha1(KERNAL),
      crc32: '4cb181fe',
      size: ROM_SIZES.kernal,
      kind: 'kernal',
      part: 'test-01',
      label: 'KERNAL of ones',
      addedAt: ADDED_AT,
    });
  });

  it('puts the image in the slot of the profile in use', async () => {
    const { manager } = await open();
    await manager.add('basic', BASIC);
    expect(manager.profile.slots).toEqual({ basic: sha1(BASIC) });
  });

  it('writes the image under its SHA-1', async () => {
    const { manager, backend } = await open();
    await manager.add('chargen', CHARGEN);
    expect(await backend.readImage(sha1(CHARGEN))).toEqual(CHARGEN);
  });

  it('writes the index that lists the image', async () => {
    const { manager, backend } = await open();
    await manager.add('chargen', CHARGEN);
    expect(await backend.readIndex()).toEqual(manager.index);
  });

  it('lists an image once, however many slots hold it', async () => {
    const { manager } = await open();
    await manager.add('kernal', KERNAL);
    await manager.add('basic', KERNAL);
    expect(manager.index.images.map((record) => record.sha1)).toEqual([sha1(KERNAL)]);
  });

  it('stores images added at once one after another', async () => {
    const { manager } = await open(new SlowBackend());
    await Promise.all([manager.add('kernal', KERNAL), manager.add('basic', BASIC), manager.add('chargen', CHARGEN)]);
    expect(manager.profile.slots).toEqual({ kernal: sha1(KERNAL), basic: sha1(BASIC), chargen: sha1(CHARGEN) });
  });

  it("refuses an image of another size than its slot's and stores nothing", async () => {
    const { manager, backend } = await open();
    await expect(manager.add('chargen', new Uint8Array(SHORT_BYTES))).rejects.toEqual(
      new RangeError(`character ROM image is ${SHORT_BYTES} bytes, expected 4096`),
    );
    expect(await backend.readIndex()).toBeUndefined();
  });

  it('stores an image added after one it refused', async () => {
    const { manager } = await open();
    const refused = manager.add('kernal', new Uint8Array(SHORT_BYTES)).catch(() => undefined);
    await manager.add('basic', BASIC);
    await refused;
    expect(manager.profile.slots).toEqual({ basic: sha1(BASIC) });
  });

  it('asks for persistent storage when it stores its first image', async () => {
    const { manager, calls } = await open();
    await manager.add('kernal', KERNAL);
    expect(calls.persist).toBe(1);
  });

  it('asks for persistent storage only once', async () => {
    const { manager, calls } = await open();
    await manager.add('kernal', KERNAL);
    await manager.add('basic', BASIC);
    expect(calls.persist).toBe(1);
  });

  it('asks for persistent storage after it releases the lock', async () => {
    let held = false;
    const lock: RomLock = async (work) => {
      held = true;
      try {
        return await work();
      } finally {
        held = false;
      }
    };
    let heldWhenAsked: boolean | undefined;
    const manager = await RomManager.open(new MemoryBackend(), {
      lock,
      persist: async () => {
        heldWhenAsked = held;
        return true;
      },
    });
    await manager.add('kernal', KERNAL);
    expect(heldWhenAsked).toBe(false);
  });

  it('answers an add before the browser answers its request for persistent storage', async () => {
    const asked = Promise.withResolvers<void>();
    const { manager } = await open(new MemoryBackend(), () => {
      asked.resolve();
      return new Promise<boolean>(() => {});
    });
    const added = manager.add('kernal', KERNAL).then(() => 'added');
    // A timer runs once every pending microtask has run, so an add that answers at once settles first.
    const waiting = asked.promise.then(() => new Promise<string>((resolve) => setTimeout(() => resolve('waiting'), 0)));
    expect(await Promise.race([added, waiting]), 'an add answers before the browser does').toBe('added');
  });

  it('stores the first image where the browser refuses persistent storage', async () => {
    const { manager, backend } = await open(new MemoryBackend(), () => Promise.reject(new Error('refused')));
    await manager.add('kernal', KERNAL);
    expect(await backend.readImage(sha1(KERNAL))).toEqual(KERNAL);
  });

  it('deletes the bytes of the image it replaces once no profile holds it', async () => {
    const { manager, backend } = await open();
    await manager.add('kernal', KERNAL);
    await manager.add('kernal', OTHER_KERNAL);
    expect(await backend.listImages()).toEqual([sha1(OTHER_KERNAL)]);
  });

  it('drops the image it replaces from the index once no profile holds it', async () => {
    const { manager } = await open();
    await manager.add('kernal', KERNAL);
    await manager.add('kernal', OTHER_KERNAL);
    expect(manager.index.images.map((record) => record.sha1)).toEqual([sha1(OTHER_KERNAL)]);
  });

  it('keeps the bytes of the image it replaces while another slot holds it', async () => {
    const { manager, backend } = await open();
    await manager.add('kernal', KERNAL);
    await manager.add('basic', KERNAL);
    await manager.add('kernal', OTHER_KERNAL);
    expect(await backend.listImages()).toEqual([sha1(KERNAL), sha1(OTHER_KERNAL)]);
  });
});

describe('RomManager.slots', () => {
  it('gives the image of each slot of the profile in use', async () => {
    const { manager } = await open();
    const kernal = await manager.add('kernal', KERNAL);
    const chargen = await manager.add('chargen', CHARGEN);
    expect(manager.slots()).toEqual({ kernal, chargen });
  });
});

describe('RomManager.warnings', () => {
  it('warns about the profile in use', async () => {
    const { manager } = await open();
    await manager.add('kernal', KERNAL);
    expect(manager.warnings().map((warning) => warning.code)).toEqual(['kernal-without-basic']);
  });
});

describe('RomManager.createProfile', () => {
  it('adds an empty profile named after its number', async () => {
    const { manager } = await open();
    expect(await manager.createProfile()).toEqual({ id: 'profile-2', name: 'Profile 2', slots: {} });
  });

  it('puts the profile it adds in use', async () => {
    const { manager } = await open();
    const profile = await manager.createProfile();
    expect(manager.profile).toBe(profile);
  });

  it('leaves the slots of the profile it leaves as they were', async () => {
    const { manager } = await open();
    await manager.add('kernal', KERNAL);
    await manager.createProfile();
    expect(manager.index.profiles[0]?.slots).toEqual({ kernal: sha1(KERNAL) });
  });

  it('gives a new profile an id no profile has', async () => {
    const { manager } = await open();
    await manager.createProfile();
    await manager.createProfile();
    await manager.deleteProfile('profile-2');
    expect((await manager.createProfile()).id).toBe('profile-4');
  });
});

describe('RomManager.selectProfile', () => {
  it('puts the profile in use in the index it writes', async () => {
    const { manager, backend } = await open();
    await manager.createProfile();
    await manager.selectProfile('profile-1');
    expect((await backend.readIndex()) as RomIndex).toMatchObject({ active: 'profile-1' });
  });

  it('refuses an id the index lacks', async () => {
    const { manager } = await open();
    await expect(manager.selectProfile('profile-9')).rejects.toEqual(
      new RangeError('no ROM profile has the id profile-9'),
    );
  });
});

describe('RomManager.images', () => {
  it('gives the bytes of each image of the profile in use', async () => {
    const { manager } = await open();
    await manager.add('kernal', KERNAL);
    await manager.add('chargen', CHARGEN);
    expect(await manager.images()).toEqual({ kernal: KERNAL, chargen: CHARGEN });
  });

  it('leaves out an image the backend no longer keeps', async () => {
    const { manager, backend } = await open();
    await manager.add('kernal', KERNAL);
    await manager.add('basic', BASIC);
    const readImage = backend.readImage.bind(backend);
    Object.assign(backend, {
      readImage: async (hash: string) => (hash === sha1(KERNAL) ? undefined : readImage(hash)),
    });
    expect(await manager.images()).toEqual({ basic: BASIC });
  });

  it('drops an image the backend no longer keeps from the index and every profile', async () => {
    const { manager, backend } = await open();
    await manager.add('kernal', KERNAL);
    await manager.createProfile();
    await manager.add('kernal', KERNAL);
    Object.assign(backend, { readImage: async () => undefined });
    await manager.images();
    expect([manager.index.images, manager.index.profiles.map((profile) => profile.slots)]).toEqual([[], [{}, {}]]);
  });
});

describe('RomManager.renameProfile', () => {
  it('names the profile', async () => {
    const { manager } = await open();
    await manager.renameProfile('profile-1', NAME);
    expect(manager.profile.name).toBe(NAME);
  });

  it('names the profile without the blanks around the name', async () => {
    const { manager } = await open();
    await manager.renameProfile('profile-1', `${BLANKS}${NAME}${BLANKS}`);
    expect(manager.profile.name).toBe(NAME);
  });

  it('writes the index with the name', async () => {
    const { manager, backend } = await open();
    await manager.renameProfile('profile-1', NAME);
    expect((await backend.readIndex()) as RomIndex).toEqual(manager.index);
  });

  it('refuses a name of blanks alone', async () => {
    const { manager } = await open();
    await expect(manager.renameProfile('profile-1', BLANKS)).rejects.toEqual(
      new RangeError('a ROM profile needs a name'),
    );
  });

  it('refuses an id the index lacks', async () => {
    const { manager } = await open();
    await expect(manager.renameProfile('profile-9', NAME)).rejects.toEqual(
      new RangeError('no ROM profile has the id profile-9'),
    );
  });
});

describe('RomManager.deleteProfile', () => {
  it('removes the profile from the index', async () => {
    const { manager } = await open();
    await manager.createProfile();
    await manager.deleteProfile('profile-1');
    expect(manager.index.profiles.map((profile) => profile.id)).toEqual(['profile-2']);
  });

  it('puts the first profile left in use as it deletes the profile in use', async () => {
    const { manager } = await open();
    await manager.createProfile();
    await manager.createProfile();
    await manager.deleteProfile('profile-3');
    expect(manager.index.active).toBe('profile-1');
  });

  it('keeps the profile in use as it deletes another', async () => {
    const { manager } = await open();
    await manager.createProfile();
    await manager.deleteProfile('profile-1');
    expect(manager.index.active).toBe('profile-2');
  });

  it('deletes the bytes of an image no profile left holds', async () => {
    const { manager, backend } = await open();
    await manager.add('kernal', KERNAL);
    await manager.createProfile();
    await manager.deleteProfile('profile-1');
    expect(await backend.listImages()).toEqual([]);
  });

  it('drops an image no profile left holds from the index', async () => {
    const { manager } = await open();
    await manager.add('kernal', KERNAL);
    await manager.createProfile();
    await manager.deleteProfile('profile-1');
    expect(manager.index.images).toEqual([]);
  });

  it('keeps the bytes of an image a profile left holds', async () => {
    const { manager, backend } = await open();
    await manager.add('kernal', KERNAL);
    await manager.createProfile();
    await manager.add('kernal', KERNAL);
    await manager.deleteProfile('profile-1');
    expect(await backend.listImages()).toEqual([sha1(KERNAL)]);
  });

  it('refuses the last profile', async () => {
    const { manager } = await open();
    await expect(manager.deleteProfile('profile-1')).rejects.toEqual(
      new RangeError('the last ROM profile cannot be deleted'),
    );
  });

  it('refuses an id the index lacks', async () => {
    const { manager } = await open();
    await manager.createProfile();
    await expect(manager.deleteProfile('profile-9')).rejects.toEqual(
      new RangeError('no ROM profile has the id profile-9'),
    );
  });
});

describe('RomManager.remove', () => {
  it('empties the slot of the profile in use', async () => {
    const { manager } = await open();
    await manager.add('kernal', KERNAL);
    await manager.add('basic', BASIC);
    await manager.remove('kernal');
    expect(manager.profile.slots).toEqual({ basic: sha1(BASIC) });
  });

  it('leaves the slots of the other profiles as they were', async () => {
    const { manager } = await open();
    await manager.add('kernal', KERNAL);
    await manager.createProfile();
    await manager.add('kernal', KERNAL);
    await manager.remove('kernal');
    expect(manager.index.profiles[0]?.slots).toEqual({ kernal: sha1(KERNAL) });
  });

  it('deletes the bytes of an image no profile holds any longer', async () => {
    const { manager, backend } = await open();
    await manager.add('kernal', KERNAL);
    await manager.remove('kernal');
    expect(await backend.listImages()).toEqual([]);
  });

  it('drops an image no profile holds any longer from the index', async () => {
    const { manager } = await open();
    await manager.add('kernal', KERNAL);
    await manager.remove('kernal');
    expect(manager.index.images).toEqual([]);
  });

  it('writes the index without an image before it deletes the image', async () => {
    const { manager, backend } = await open();
    await manager.add('kernal', KERNAL);
    Object.assign(backend, {
      deleteImage: async () => {
        throw new Error('refused');
      },
    });
    await manager.remove('kernal').catch(() => undefined);
    expect(((await backend.readIndex()) as RomIndex).images).toEqual([]);
  });

  it('keeps the bytes of an image another profile holds', async () => {
    const { manager, backend } = await open();
    await manager.add('kernal', KERNAL);
    await manager.createProfile();
    await manager.add('kernal', KERNAL);
    await manager.remove('kernal');
    expect(await backend.listImages()).toEqual([sha1(KERNAL)]);
  });
});

describe('RomManager beside another manager of the same backend', () => {
  it('keeps the profiles another manager adds as it changes the index', async () => {
    const backend = new MemoryBackend();
    const first = await RomManager.open(backend);
    const second = await RomManager.open(backend);
    await first.createProfile();
    await second.renameProfile('profile-1', NAME);
    expect(second.index.profiles.map((profile) => profile.id)).toEqual(['profile-1', 'profile-2']);
  });

  it('stores an image in its own profile in use as another manager puts another in use', async () => {
    const backend = new MemoryBackend();
    const first = await RomManager.open(backend);
    const second = await RomManager.open(backend);
    await first.createProfile();
    await second.add('kernal', KERNAL);
    expect(((await backend.readIndex()) as RomIndex).profiles.map((profile) => profile.slots)).toEqual([
      { kernal: sha1(KERNAL) },
      {},
    ]);
  });

  it('puts the stored profile in use where another manager deleted its own', async () => {
    const backend = new MemoryBackend();
    const first = await RomManager.open(backend);
    await first.createProfile();
    const second = await RomManager.open(backend);
    await first.deleteProfile('profile-2');
    await second.renameProfile('profile-1', NAME);
    expect(second.index.active).toBe('profile-1');
  });

  it('keeps an image another manager stores as it opens under their lock', async () => {
    const backend = new MemoryBackend();
    const lock = sharedLock();
    const first = await RomManager.open(backend, { lock });
    let opened: Promise<RomManager> | undefined;
    afterImageWrite(backend, () => {
      opened = RomManager.open(backend, { lock });
    });
    await first.add('kernal', KERNAL);
    await opened;
    expect(await backend.listImages()).toEqual([sha1(KERNAL)]);
  });

  it('keeps the profile another manager adds as it stores an image under their lock', async () => {
    const backend = new SlowBackend();
    const lock = sharedLock();
    const first = await RomManager.open(backend, { lock });
    const second = await RomManager.open(backend, { lock });
    let created: Promise<unknown> | undefined;
    afterImageWrite(backend, () => {
      created = second.createProfile();
    });
    await first.add('kernal', KERNAL);
    await created;
    expect(((await backend.readIndex()) as RomIndex).profiles.map((profile) => profile.slots)).toEqual([
      { kernal: sha1(KERNAL) },
      {},
    ]);
  });
});
