// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The SID module's instance as the page's Worker makes it: the core never names WebAssembly, so the Worker entry gives
// the core's shell this hook, which makes an instance of the module that `init` carries (docs/designs/sid.md,
// section 4).

import type { SidEngine } from '@ncode-c64/core/worker';

/** The parts of the WebAssembly API that `instantiateSid` calls. */
interface WebAssemblyApi {
  Module: abstract new (...args: never[]) => unknown;
  Instance: new (module: unknown) => { readonly exports: unknown };
}

/** `WebAssembly` of the global scope: the Worker's in a browser, or Node.js's in the tests. */
const WEB_ASSEMBLY = (globalThis as unknown as { WebAssembly: WebAssemblyApi }).WebAssembly;

/**
 * An instance of the compiled SID module `module`, made with no import object, whose `_initialize` has run once, as
 * the core's `SidEngine`. Throws a `TypeError` where `module` is not a `WebAssembly.Module` or the instance exports no
 * `_initialize`, and the error of the instantiation or of `_initialize` where either fails.
 */
export function instantiateSid(module: unknown): SidEngine {
  if (!(module instanceof WEB_ASSEMBLY.Module)) {
    throw new TypeError('sidModule is not a WebAssembly.Module');
  }
  const exports = new WEB_ASSEMBLY.Instance(module).exports as { _initialize?: unknown };
  if (typeof exports._initialize !== 'function') {
    throw new TypeError('the SID module exports no _initialize');
  }
  exports._initialize();
  return exports as unknown as SidEngine;
}
