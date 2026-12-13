// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The module a page starts as a Worker. It serves the protocol only when it runs as a Worker (or a Node.js worker
// thread) and does nothing when it is imported anywhere else.

import { findWorkerPort } from './port.ts';
import { serveWorker } from './shell.ts';

const port = findWorkerPort(globalThis as never);
if (port !== undefined) serveWorker(port);
