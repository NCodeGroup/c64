// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Loaded with node --import before a script, it makes every fs.writeSync fail with EIO, an error that is not EAGAIN, as
// a disk or a pipe that fails in the middle of a trace does. test/tools/trace.test.ts runs tools/trace.mjs under it.

import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';

fs.writeSync = () => {
  throw Object.assign(new Error('EIO: i/o error, write'), { code: 'EIO' });
};
syncBuiltinESMExports();
