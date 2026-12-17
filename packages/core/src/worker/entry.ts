// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The core's side of the module a page starts as a Worker: `startWorker` serves the protocol only when it runs as a
// Worker (or a Node.js worker thread), with the options its host gives, such as the hook that makes the SID module's
// instance, and does nothing anywhere else. The page's Worker entry, packages/web/src/worker.ts, calls it.

import { findWorkerPort } from './port.ts';
import { type ShellOptions, serveWorker, type WorkerShell } from './shell.ts';

export type { SidEngine } from '../sid/engine.ts';
export type { ShellOptions, SidFactory } from './shell.ts';

/** Serves the protocol on this scope's port with `options`; returns undefined, serving nothing, on a main thread. */
export function startWorker(options?: ShellOptions): WorkerShell | undefined {
  const port = findWorkerPort(globalThis as never);
  return port === undefined ? undefined : serveWorker(port, options);
}
