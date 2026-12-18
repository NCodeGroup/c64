// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// What the core knows of the SID module, packages/sid-wasm: the exports it calls, the layout of the write log and the
// module's limits, as docs/designs/sid.md sections 2 to 4 give them. The core never loads the module: its host
// instantiates it, calls `_initialize` once and gives the machine the instance's exports.

/** The module's exports that the core calls; an answer below 0 is a refusal (docs/designs/sid.md, section 2). */
export interface SidEngine {
  readonly memory: { readonly buffer: ArrayBuffer };
  sid_init(clockHz: number, sampleRate: number, sidCount: number): number;
  sid_set_sample_rate(sampleRate: number): number;
  sid_set_model(index: number, model: number): number;
  sid_set_pan(index: number, left: number, right: number): number;
  sid_set_paddles(index: number, x: number, y: number): number;
  sid_reset(): number;
  sid_log_ptr(): number;
  sid_out_ptr(): number;
  sid_run(cycles: number, entries: number): number;
  sid_read(index: number, register: number): number;
  sid_state_ptr(): number;
  sid_state_save(): number;
  sid_state_load(bytes: number): number;
}

/** What the bus reads and writes of the SIDs: SID `index`'s register, 0 to SID_REGISTER_MASK. */
export interface SidRegisters {
  read(index: number, register: number): number;
  write(index: number, register: number, value: number): void;
}

// The write log: SID_LOG_ENTRIES entries of SID_LOG_ENTRY_BYTES bytes (docs/designs/sid.md, section 3).
export const SID_LOG_ENTRIES = 4096;
export const SID_LOG_ENTRY_BYTES = 8;
export const SID_LOG_STAMP = 0; // Uint32: the run's cycles after which the write lands
export const SID_LOG_SID = 4; // Uint8
export const SID_LOG_REGISTER = 5; // Uint8
export const SID_LOG_VALUE = 6; // Uint8
export const SID_LOG_RESERVED = 7; // Uint8: 0

/** The most cycles of one `sid_run`, and the most frames it writes. */
export const SID_RUN_MAX_CYCLES = 32768;
export const SID_OUT_FRAMES = 32768;
/**
 * The least and the greatest sample rate in hertz that `sid_init` and `sid_set_sample_rate` take, both included:
 * SID_RATE_MIN and SID_RATE_MAX of packages/sid-wasm/src/sid.cpp.
 */
export const SID_RATE_MIN = 8000;
export const SID_RATE_MAX = 192000;
/** A SID's registers repeat every 32 bytes; the wrapper masks a register with this too. */
export const SID_REGISTER_MASK = 0x1f;
/** The read-only registers POTX and POTY: the counts of the paddle lines. */
export const SID_POTX = 0x19;
export const SID_POTY = 0x1a;
export const SID_MODEL_6581 = 0;
export const SID_MODEL_8580 = 1;
/** The frames of an audio block: slot `SID_FLUSH` fires every this many frames' worth of cycles. */
export const SID_BLOCK_FRAMES = 128;
