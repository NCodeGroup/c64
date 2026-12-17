// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The module the page starts as its Worker: the core's Worker shell, served over the Worker's scope, with the hook that
// makes an instance of the SID module that `init` carries, since the core never names WebAssembly
// (docs/designs/emulator-design.md, section 5, and docs/designs/sid.md, section 4).

import { startWorker } from '@ncode-c64/core/worker';
import { instantiateSid } from './machine/sid-instance.ts';

startWorker({ createSid: instantiateSid });
