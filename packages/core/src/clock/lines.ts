// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

/** The lines of section 2 of the whole design, one bit per source; the clock owns the object. */
export class LineState {
  irqLine = 0;
  nmiLine = 0;
  baLow = 0;
}

// The sources of each line are from docs/references/6510-interrupt-timing.md and
// docs/references/c64-keyboard-matrix.md.

/** `irqLine` bit 0: the VIC-II. */
export const IRQ_VIC = 1;
/** `irqLine` bit 1: CIA 1. */
export const IRQ_CIA1 = 2;
/** `irqLine` bit 2: the expansion port. */
export const IRQ_EXPANSION = 4;

/** `nmiLine` bit 0: CIA 2. */
export const NMI_CIA2 = 1;
/** `nmiLine` bit 1: the RESTORE key. */
export const NMI_RESTORE = 2;
/** `nmiLine` bit 2: the expansion port. */
export const NMI_EXPANSION = 4;

/** `baLow` bit 0: the VIC-II. */
export const BA_VIC = 1;
/** `baLow` bit 1: the expansion port (DMA). */
export const BA_EXPANSION = 2;
