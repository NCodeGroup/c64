// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// What the browser offers the emulator, and the path it runs on (ADR-1002): WebAssembly, which the SID module needs,
// and shared memory, which a cross-origin isolated page has (ADR-1004).

import type { TransportMode } from '@ncode-c64/core/protocol';

/** The parts of the global scope that `detectCapabilities` reads; `globalThis` is one. */
export interface CapabilityScope {
  readonly WebAssembly?: unknown;
  readonly SharedArrayBuffer?: unknown;
  readonly crossOriginIsolated?: unknown;
}

export interface Capabilities {
  /** The scope has the `WebAssembly` namespace. */
  readonly webAssembly: boolean;
  /** The scope is cross-origin isolated and has `SharedArrayBuffer`. */
  readonly sharedMemory: boolean;
}

export function detectCapabilities(scope: CapabilityScope): Capabilities {
  return {
    webAssembly: typeof scope.WebAssembly === 'object' && scope.WebAssembly !== null,
    sharedMemory: scope.crossOriginIsolated === true && typeof scope.SharedArrayBuffer === 'function',
  };
}

/** The shared-memory path where the scope has shared memory, else the transfer path. */
export function transportMode(capabilities: Capabilities): TransportMode {
  return capabilities.sharedMemory ? 'shared' : 'transfer';
}
