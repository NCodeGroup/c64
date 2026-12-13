// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { detectCapabilities, transportMode } from '../../packages/web/src/machine/capabilities.ts';

// The test project's types have no WebAssembly, which Node.js provides.
const WEB_ASSEMBLY = (globalThis as { WebAssembly?: unknown }).WebAssembly;
const ISOLATED = { WebAssembly: WEB_ASSEMBLY, SharedArrayBuffer, crossOriginIsolated: true };

describe('detectCapabilities', () => {
  it('finds WebAssembly where the scope has it', () => {
    expect(detectCapabilities(ISOLATED).webAssembly).toBe(true);
  });

  it('finds no WebAssembly where the scope lacks it', () => {
    expect(detectCapabilities({ SharedArrayBuffer, crossOriginIsolated: true }).webAssembly).toBe(false);
  });

  it('finds no WebAssembly where the scope holds null for it', () => {
    expect(detectCapabilities({ WebAssembly: null }).webAssembly).toBe(false);
  });

  it('finds no WebAssembly where the scope holds a value other than an object for it', () => {
    expect(detectCapabilities({ WebAssembly: 'WebAssembly' }).webAssembly).toBe(false);
  });

  it('finds shared memory where the scope is cross-origin isolated', () => {
    expect(detectCapabilities(ISOLATED).sharedMemory).toBe(true);
  });

  it('finds no shared memory where the scope is not cross-origin isolated', () => {
    expect(detectCapabilities({ ...ISOLATED, crossOriginIsolated: false }).sharedMemory).toBe(false);
  });

  it('finds no shared memory where the scope lacks SharedArrayBuffer', () => {
    expect(detectCapabilities({ WebAssembly: WEB_ASSEMBLY, crossOriginIsolated: true }).sharedMemory).toBe(false);
  });
});

describe('transportMode', () => {
  it('takes the shared path where there is shared memory', () => {
    expect(transportMode({ webAssembly: true, sharedMemory: true })).toBe('shared');
  });

  it('takes the transfer path where there is none', () => {
    expect(transportMode({ webAssembly: true, sharedMemory: false })).toBe('transfer');
  });
});
