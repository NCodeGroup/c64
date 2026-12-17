// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { instantiateSid } from '../../packages/web/src/machine/sid-instance.ts';
import { PAL_CLOCK_HZ, REQUIRE_SID_MODULE, SID_MODULE, SID_TIMEOUT, SID_WASM } from '../sid/sid-module.ts';

// The test project's types have no WebAssembly, which Node.js provides.
const WEB_ASSEMBLY = (globalThis as unknown as { WebAssembly: { Module: new (bytes: Uint8Array) => unknown } })
  .WebAssembly;

/** A module that imports a function `m.f`, so an instance made with no import object fails. */
const IMPORTING_MODULE = Uint8Array.of(
  ...[0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00],
  ...[0x01, 0x04, 0x01, 0x60, 0x00, 0x00],
  ...[0x02, 0x07, 0x01, 0x01, 0x6d, 0x01, 0x66, 0x00, 0x00],
);
/** A module with nothing in it: its instance exports no `_initialize`. */
const EMPTY_MODULE = Uint8Array.of(0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00);

/** The SID module, compiled. */
function sidModule(): unknown {
  if (SID_MODULE === undefined) {
    throw new Error(`${SID_WASM} is missing; run node tools/build-sid.mjs`);
  }
  return new WEB_ASSEMBLY.Module(SID_MODULE);
}

describe('instantiateSid', () => {
  it.skipIf(SID_MODULE === undefined && !REQUIRE_SID_MODULE)(
    "runs the instance's _initialize, which traps when called again",
    { timeout: SID_TIMEOUT },
    () => {
      const engine = instantiateSid(sidModule()) as unknown as { _initialize(): void };
      expect(() => engine._initialize()).toThrow('unreachable');
    },
  );

  it.skipIf(SID_MODULE === undefined && !REQUIRE_SID_MODULE)(
    'gives an engine that starts a SID on the PAL clock',
    { timeout: SID_TIMEOUT },
    () => {
      expect(instantiateSid(sidModule()).sid_init(PAL_CLOCK_HZ, 48_000, 1)).toBe(0);
    },
  );

  it('refuses a value that is not a WebAssembly.Module', () => {
    expect(() => instantiateSid(new Uint8Array(EMPTY_MODULE))).toThrow('sidModule is not a WebAssembly.Module');
  });

  it('passes on the error of an instance that fails', () => {
    expect(() => instantiateSid(new WEB_ASSEMBLY.Module(IMPORTING_MODULE))).toThrow(/Imports argument/);
  });

  it('refuses an instance that exports no _initialize', () => {
    expect(() => instantiateSid(new WEB_ASSEMBLY.Module(EMPTY_MODULE))).toThrow(
      'the SID module exports no _initialize',
    );
  });
});
