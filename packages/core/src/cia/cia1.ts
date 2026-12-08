// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later
//
// CIA 1 of the C64: its block is `CIA1`, its time of day runs on the slot TOD1 and its interrupt pulls bit 1 of the IRQ
// line, as CIA1::pullDownInterruptLine and releaseInterruptLine of VCCore/Components/CIA/CIA.cpp of VirtualC64 v6.2,
// commit 9ca323a3d51a68aa7a888ad7d948fac8b26ac89a, wire it (docs/references/virtualc64-cia.md). Its ports read as
// `Cia`'s do until the keyboard is wired.
//
// VirtualC64: Copyright (C) Dirk W. Hoffmann. www.dirkwhoffmann.de
// That file is dual-licensed, GPL-3.0-or-later OR MPL-2.0, and is used under GPL-3.0-or-later (ADR-1009).

import type { Clock } from '../clock/clock.ts';
import { IRQ_CIA1 } from '../clock/lines.ts';
import { CIA1_FOURCC, SLOT_TOD1 } from '../state/layout.ts';
import { Cia } from './cia.ts';

export class Cia1 extends Cia {
  constructor(block: ArrayBuffer, clock: Clock) {
    super(block, CIA1_FOURCC, clock, SLOT_TOD1, IRQ_CIA1, 0);
  }
}
