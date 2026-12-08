// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

/** The core's version, which the trace header's producer and the Worker's `ready` message carry. */
export const CORE_VERSION = '0.1.0';

export * from './state/layout.ts';
export { checkBlock, createBlock, fourccName } from './state/block.ts';
export type { Bus } from './cpu/bus.ts';
export { FlatBus } from './cpu/bus.ts';
export { Cpu6510 } from './cpu/cpu.ts';
export {
  FETCH,
  KIND_FETCH,
  KIND_HELD,
  KIND_JAM,
  KIND_READ,
  KIND_WRITE,
  LAST_CYCLE,
  OP_IRQ,
  OP_JAM_LOOP,
  OP_NMI,
  OP_RESET,
  STATE_COUNT,
  VALID_STEP,
  WRITE_STEP,
} from './cpu/cpu-states.ts';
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
export * from './lookups/vic-cycles.ts';
export * from './vic/vic-table.ts';
export type { VicMemory } from './vic/vic.ts';
export { Vic } from './vic/vic.ts';
export * from './memory/bank-map.ts';
export * from './memory/c64-bus.ts';
export type { CiaModel } from './cia/cia.ts';
export { Cia } from './cia/cia.ts';
export { Cia1 } from './cia/cia1.ts';
export type { VicBankSelect } from './cia/cia2.ts';
export { Cia2, PA_SERIAL_OUT, PA_VIC_BANK } from './cia/cia2.ts';
export type { EventHandler } from './clock/clock.ts';
export { Clock } from './clock/clock.ts';
export type { Machine, RomSet } from './machine.ts';
export {
  C64Machine,
  NO_DEBUG_EXIT,
  STOP_AUDIO,
  STOP_BREAKPOINT,
  STOP_BUDGET,
  STOP_DEBUG_CART,
  STOP_FRAME,
  STOP_JAM,
} from './machine.ts';
export {
  Input,
  INPUT_JOY1,
  INPUT_JOY2,
  INPUT_KEYS_HI,
  INPUT_KEYS_LO,
  INPUT_PEN,
  INPUT_POT1,
  INPUT_POT2,
  INPUT_SEQ,
  INPUT_SPECIAL,
  JOY_LINES,
  SPECIAL_RESTORE,
  SPECIAL_SHIFT_LOCK,
} from './input/input.ts';
