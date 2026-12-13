// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Where the page keeps the ROM manager's images between visits (docs/designs/emulator-design.md, section 9): the
// origin private file system, one file per image named by its SHA-1 and the index in `index.json`, in the folder
// `roms`; IndexedDB, one record per image keyed by its SHA-1 and the index under one key, where the browser lacks the
// first, its `createWritable` or refuses it; and memory alone, for the session, where it has neither. This module runs
// only in a browser: test/web/rom-store-browser.test.ts tests it in Chromium.

import type { RomLock } from './manager.ts';
import { MemoryBackend, type RomBackend, type RomIndex } from './store.ts';

/** The folder of the origin private file system that holds the images and the index. */
export const ROM_FOLDER = 'roms';
/** The file of that folder that holds the index, as JSON. */
export const INDEX_FILE = 'index.json';
/** The IndexedDB database that holds them where the origin private file system is missing. */
export const ROM_DATABASE = 'ncode-c64-roms';
/** The version of that database's object stores. */
const DATABASE_VERSION = 1;
/** Its object store of images, each keyed by its SHA-1. */
export const IMAGE_STORE = 'images';
/** Its object store that holds the index under INDEX_KEY. */
export const INDEX_STORE = 'index';
export const INDEX_KEY = 'index';
/** The Web Lock the ROM managers of the origin's tabs take around each change to the storage. */
export const ROM_LOCK = 'ncode-c64-roms';

/** The name of the error the origin private file system throws for a file that is not there. */
const NOT_FOUND = 'NotFoundError';
/** The name of an image's file, its SHA-1 in hexadecimal; the folder's other files, such as INDEX_FILE, hold none. */
const IMAGE_NAME = /^[0-9a-f]{40}$/;

/** Whether `error` is the one the origin private file system throws for a file that is not there. */
function isMissing(error: unknown): boolean {
  return error instanceof DOMException && error.name === NOT_FOUND;
}

/** Keeps the images and the index in the folder ROM_FOLDER of the origin private file system. */
export class OpfsBackend implements RomBackend {
  readonly kind = 'opfs';
  private readonly folder: FileSystemDirectoryHandle;

  constructor(folder: FileSystemDirectoryHandle) {
    this.folder = folder;
  }

  /** The backend over the folder ROM_FOLDER of the origin private file system, made where it is missing. */
  static async open(storage: StorageManager): Promise<OpfsBackend> {
    const root = await storage.getDirectory();
    return new OpfsBackend(await root.getDirectoryHandle(ROM_FOLDER, { create: true }));
  }

  async readIndex(): Promise<unknown> {
    const file = await this.read(INDEX_FILE);
    if (file === undefined) {
      return undefined;
    }
    const text = await file.text();
    if (text === '') {
      // A file with no text holds no index yet, as the first write leaves it where the tab closes before `close`
      // commits the index: it reads as a missing file does.
      return undefined;
    }
    try {
      return JSON.parse(text);
    } catch {
      // A file that holds no JSON, such as one a failed write cut short, reads as its text, which the manager refuses
      // as an index it cannot read, deleting no image.
      return text;
    }
  }

  async writeIndex(index: RomIndex): Promise<void> {
    await this.write(INDEX_FILE, JSON.stringify(index));
  }

  async readImage(sha1: string): Promise<Uint8Array<ArrayBuffer> | undefined> {
    const file = await this.read(sha1);
    return file === undefined ? undefined : new Uint8Array(await file.arrayBuffer());
  }

  async writeImage(sha1: string, bytes: Uint8Array<ArrayBuffer>): Promise<void> {
    await this.write(sha1, bytes);
  }

  async deleteImage(sha1: string): Promise<void> {
    try {
      await this.folder.removeEntry(sha1);
    } catch (error) {
      if (!isMissing(error)) {
        throw error;
      }
    }
  }

  async listImages(): Promise<string[]> {
    const names: string[] = [];
    for await (const name of this.folder.keys()) {
      if (IMAGE_NAME.test(name)) {
        names.push(name);
      }
    }
    return names;
  }

  /** The file `name` of the folder, or undefined where the folder has none. */
  private async read(name: string): Promise<File | undefined> {
    try {
      return await (await this.folder.getFileHandle(name)).getFile();
    } catch (error) {
      if (isMissing(error)) {
        return undefined;
      }
      throw error;
    }
  }

  /** Replaces the file `name` of the folder with `data`, which `close` commits whole. */
  private async write(name: string, data: string | Uint8Array<ArrayBuffer>): Promise<void> {
    const writable = await (await this.folder.getFileHandle(name, { create: true })).createWritable();
    await writable.write(data);
    await writable.close();
  }
}

/** The result of `request` once it succeeds, or its error. */
function settle<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Keeps the images and the index in the IndexedDB database ROM_DATABASE. */
export class IndexedDbBackend implements RomBackend {
  readonly kind = 'indexeddb';
  private readonly database: IDBDatabase;

  constructor(database: IDBDatabase) {
    this.database = database;
  }

  /** The backend over the database ROM_DATABASE of `factory`, made with its two object stores where it is missing. */
  static async open(factory: IDBFactory): Promise<IndexedDbBackend> {
    const request = factory.open(ROM_DATABASE, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(IMAGE_STORE);
      request.result.createObjectStore(INDEX_STORE);
    };
    return new IndexedDbBackend(await settle(request));
  }

  async readIndex(): Promise<unknown> {
    return this.get(INDEX_STORE, INDEX_KEY);
  }

  async writeIndex(index: RomIndex): Promise<void> {
    await this.put(INDEX_STORE, INDEX_KEY, index);
  }

  async readImage(sha1: string): Promise<Uint8Array<ArrayBuffer> | undefined> {
    const bytes = await this.get(IMAGE_STORE, sha1);
    return bytes instanceof Uint8Array ? new Uint8Array(bytes) : undefined;
  }

  async writeImage(sha1: string, bytes: Uint8Array<ArrayBuffer>): Promise<void> {
    await this.put(IMAGE_STORE, sha1, bytes);
  }

  async deleteImage(sha1: string): Promise<void> {
    await this.change(IMAGE_STORE, (objects) => objects.delete(sha1));
  }

  async listImages(): Promise<string[]> {
    const objects = this.database.transaction(IMAGE_STORE, 'readonly').objectStore(IMAGE_STORE);
    return (await settle(objects.getAllKeys())).map(String);
  }

  private async get(store: string, key: string): Promise<unknown> {
    return await settle(this.database.transaction(store, 'readonly').objectStore(store).get(key));
  }

  /** Puts `value` under `key` in `store`, resolving once its transaction commits. */
  private async put(store: string, key: string, value: unknown): Promise<void> {
    await this.change(store, (objects) => objects.put(value, key));
  }

  /** Makes the request `change` makes of `store` in a transaction of its own, resolving once that commits. */
  private async change(store: string, change: (objects: IDBObjectStore) => IDBRequest): Promise<void> {
    const transaction = this.database.transaction(store, 'readwrite');
    change(transaction.objectStore(store));
    await new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  }
}

/** The parts of the page's global scope that `openRomBackend` reads. */
export interface StorageScope {
  readonly navigator: { readonly storage?: StorageManager };
  readonly indexedDB?: IDBFactory;
  readonly FileSystemFileHandle?: { readonly prototype: object };
}

/**
 * The backend the page keeps its images in: the origin private file system where `scope` has it with its
 * `createWritable` and opens it, else IndexedDB where `scope` has it and opens it, else memory, for the session alone.
 */
export async function openRomBackend(scope: StorageScope = globalThis): Promise<RomBackend> {
  const storage = scope.navigator.storage;
  if (
    typeof storage?.getDirectory === 'function' &&
    'createWritable' in (scope.FileSystemFileHandle?.prototype ?? {})
  ) {
    try {
      return await OpfsBackend.open(storage);
    } catch {
      // A browser that refuses the origin private file system, as some do in a private window, may have IndexedDB.
    }
  }
  if (scope.indexedDB !== undefined) {
    try {
      return await IndexedDbBackend.open(scope.indexedDB);
    } catch {
      // A browser that refuses IndexedDB too keeps the images for the session alone.
    }
  }
  return new MemoryBackend();
}

/** The parts of the page's global scope that `romLock` reads. */
export interface LockScope {
  readonly navigator: { readonly locks?: LockManager };
}

/**
 * The lock the ROM managers of the origin's tabs share, the Web Lock ROM_LOCK, where `scope` has the Web Locks API, so
 * they change the storage one at a time; undefined where it lacks it, as in Node. A manager given no lock runs its
 * work at once, so the tabs of a browser without the API change the storage without one.
 */
export function romLock(scope: LockScope = globalThis): RomLock | undefined {
  const locks = scope.navigator.locks;
  return locks === undefined ? undefined : (work) => locks.request(ROM_LOCK, work);
}
