// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { type CompileModule, type FetchUrl, loadSidModule } from '../../packages/web/src/machine/sid-module.ts';

const URL_OF_MODULE = '/assets/sid-0123abcd.wasm';
/** The bytes a WebAssembly module starts with: its magic and its version. */
const BYTES = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00];
const NOT_FOUND = 404;

/** Answers every URL with `BYTES`, and records each URL it is asked for in `asked`. */
function answering(asked: string[] = []): FetchUrl {
  return async (url) => {
    asked.push(url);
    return new Response(new Uint8Array(BYTES));
  };
}

/** Compiles bytes into the list of their values, so that a test can see the bytes it was given. */
const listBytes: CompileModule = async (bytes) => Array.from(new Uint8Array(bytes));

describe('loadSidModule', () => {
  it('fetches the URL it is given', async () => {
    const asked: string[] = [];
    await loadSidModule(URL_OF_MODULE, answering(asked), listBytes);
    expect(asked).toEqual([URL_OF_MODULE]);
  });

  it('compiles the bytes the URL answers', async () => {
    expect(await loadSidModule(URL_OF_MODULE, answering(), listBytes)).toEqual(BYTES);
  });

  it('names the URL and the error where the fetch fails', async () => {
    const failing: FetchUrl = async () => {
      throw new TypeError('Failed to fetch');
    };
    await expect(loadSidModule(URL_OF_MODULE, failing, listBytes)).rejects.toThrow(
      `the SID module ${URL_OF_MODULE} cannot be fetched: Failed to fetch`,
    );
  });

  it('names a failure of the fetch that is not an Error', async () => {
    const failing: FetchUrl = () => Promise.reject('offline');
    await expect(loadSidModule(URL_OF_MODULE, failing, listBytes)).rejects.toThrow(
      `the SID module ${URL_OF_MODULE} cannot be fetched: offline`,
    );
  });

  it('names the URL and the status where the answer is not a success', async () => {
    const missing: FetchUrl = async () => new Response('not found', { status: NOT_FOUND });
    await expect(loadSidModule(URL_OF_MODULE, missing, listBytes)).rejects.toThrow(
      `the SID module ${URL_OF_MODULE} cannot be fetched: HTTP ${NOT_FOUND}`,
    );
  });

  it('passes on the error of a module that does not compile', async () => {
    const refusing: CompileModule = async () => {
      throw new Error('not a WebAssembly module');
    };
    await expect(loadSidModule(URL_OF_MODULE, answering(), refusing)).rejects.toThrow('not a WebAssembly module');
  });
});
