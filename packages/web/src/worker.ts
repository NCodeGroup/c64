// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The module the page starts as its Worker: the core's Worker shell, served over the Worker's scope
// (docs/designs/emulator-design.md, section 5).

import { startWorker } from '@ncode-c64/core/worker';

startWorker();
