// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { startWorker } from '../../packages/core/src/worker/entry.ts';
import { findWorkerPort } from '../../packages/core/src/worker/port.ts';
import type { WorkerPort } from '../../packages/core/src/worker/shell.ts';

const parentPort = { postMessage() {}, onmessage: null } as WorkerPort;

describe('findWorkerPort', () => {
  it('returns the browser worker scope itself', () => {
    const scope = { WorkerGlobalScope: class {}, postMessage() {} };
    expect(findWorkerPort(scope)).toBe(scope);
  });

  it('returns the parent port of a worker thread', () => {
    const scope = { process: { getBuiltinModule: () => ({ isMainThread: false, parentPort }) } };
    expect(findWorkerPort(scope)).toBe(parentPort);
  });

  it('returns undefined on the main thread', () => {
    const scope = { process: { getBuiltinModule: () => ({ isMainThread: true, parentPort: null }) } };
    expect(findWorkerPort(scope)).toBeUndefined();
  });

  it('returns undefined for a scope with neither', () => {
    expect(findWorkerPort({})).toBeUndefined();
  });

  it('returns undefined when getBuiltinModule returns undefined', () => {
    expect(findWorkerPort({ process: { getBuiltinModule: () => undefined } })).toBeUndefined();
  });

  it('returns undefined for a WorkerGlobalScope without postMessage', () => {
    expect(findWorkerPort({ WorkerGlobalScope: class {} })).toBeUndefined();
  });
});

describe('startWorker', () => {
  it('serves nothing on the main thread', () => {
    expect(startWorker()).toBeUndefined();
  });
});
