// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import type { WorkerPort } from './shell.ts';

/** The parts of the global scope that `findWorkerPort` reads; `globalThis` is cast to it. */
export interface HostScope {
  WorkerGlobalScope?: unknown;
  postMessage?: unknown;
  process?: { getBuiltinModule?(id: string): unknown };
}

interface WorkerThreads {
  isMainThread?: boolean;
  parentPort?: WorkerPort | null;
}

/**
 * Finds the port a Worker talks to its page through, synchronously: the browser's worker scope, else the
 * `parentPort` of a Node.js worker thread. Returns undefined on a main thread.
 */
export function findWorkerPort(scope: HostScope): WorkerPort | undefined {
  if (scope.WorkerGlobalScope !== undefined && typeof scope.postMessage === 'function') {
    return scope as unknown as WorkerPort;
  }
  const threads = scope.process?.getBuiltinModule?.('node:worker_threads') as WorkerThreads | undefined;
  if (threads !== undefined && threads.isMainThread === false && threads.parentPort) {
    return threads.parentPort;
  }
  return undefined;
}
