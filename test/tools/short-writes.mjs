// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Loaded with node --import before a script, it makes fs.writeSync behave as it can on a pipe (issue #76): each call
// writes at most half of the bytes it is given and returns that count, call 3 of every 1,000 writes nothing and
// returns 0, and call 4 of every 1,000 fails with EAGAIN. test/tools/trace.test.ts runs tools/trace.mjs under it.

import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';

const write = fs.writeSync;
let calls = 0;

fs.writeSync = (fd, data, offset, length) => {
  calls += 1;
  if (calls % 1000 === 3) return 0;
  if (calls % 1000 === 4) {
    throw Object.assign(new Error('EAGAIN: resource temporarily unavailable, write'), { code: 'EAGAIN' });
  }
  if (typeof data === 'string') return write(fd, data.slice(0, Math.ceil(data.length / 2)));
  const start = offset ?? 0;
  const count = length ?? data.byteLength - start;
  return write(fd, data, start, Math.ceil(count / 2));
};
syncBuiltinESMExports();
