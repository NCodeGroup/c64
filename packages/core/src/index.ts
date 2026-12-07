// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

/** The core's version, which the trace header's producer and the Worker's `ready` message carry. */
export const CORE_VERSION = '0.1.0';

export * from './state/layout.ts';
export { checkBlock, createBlock, fourccName } from './state/block.ts';
export type { Bus } from './cpu/bus.ts';
export { FlatBus } from './cpu/bus.ts';
export {
  BA_EXPANSION,
  BA_VIC,
  IRQ_CIA1,
  IRQ_EXPANSION,
  IRQ_VIC,
  LineState,
  NMI_CIA2,
  NMI_EXPANSION,
  NMI_RESTORE,
} from './clock/lines.ts';
export type { EventHandler } from './clock/clock.ts';
export { Clock } from './clock/clock.ts';
export type { Machine } from './machine.ts';
export {
  C64Machine,
  STOP_AUDIO,
  STOP_BREAKPOINT,
  STOP_BUDGET,
  STOP_DEBUG_CART,
  STOP_FRAME,
  STOP_JAM,
} from './machine.ts';
