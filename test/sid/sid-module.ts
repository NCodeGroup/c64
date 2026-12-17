// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The module `node tools/build-sid.mjs` builds. */
export const SID_WASM = fileURLToPath(new URL('../../packages/sid-wasm/dist/sid.wasm', import.meta.url));

/** Where `CI` is `true`, a missing module fails the tests instead of skipping them, as `REQUIRE_TEST_DATA` does. */
export const REQUIRE_SID_MODULE = process.env.CI === 'true';

/**
 * Room for a test that starts an instance, whose first `sid_init` builds 22 MB of filter tables, and plays a second or
 * more of the machine's cycles through it, while a full run loads the machine. A conservative bound, not a
 * measurement: see the test-timeout convention in AGENTS.md.
 */
export const SID_TIMEOUT = 60_000;

export const SID_LOG_ENTRIES = 4096;
export const SID_LOG_ENTRY_BYTES = 8;
export const SID_OUT_FRAMES = 32768;
export const SID_RUN_MAX_CYCLES = 32768;
export const SID_ERR_ARGUMENT = -1;
export const SID_ERR_NOT_READY = -2;
export const SID_MODEL_8580 = 1;
export const SID_MEMORY_BYTES = 384 * 65536;
/** What the engine's State::saveState writes for a SID that resamples. */
export const SID_ENGINE_STATE_BYTES = 33384;
/** The state region's header: the clock, the sample rate, the count and the engine's bytes for each SID. */
export const SID_STATE_HEADER_BYTES = 24;
/** Each SID's part of the state region: its engine state, its two noise words and its pan. */
export const SID_STATE_SID_BYTES = 33400;
export const PAL_CLOCK_HZ = 17734475 / 18;
export const BLOCK_CYCLES = 2627;

/** The module's exports. */
export interface SidExports {
  memory: { buffer: ArrayBuffer; grow(pages: number): number };
  _initialize(): void;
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

/** A register write: the cycle, the register and the value. */
export type SidWrite = readonly [cycle: number, register: number, value: number];

// The test project's types have no WebAssembly, which Node.js provides.
interface WebAssemblyApi {
  Module: {
    new (bytes: Uint8Array): unknown;
    imports(module: unknown): { module: string; name: string; kind: string }[];
    exports(module: unknown): { name: string; kind: string }[];
  };
  Instance: new (module: unknown) => { exports: unknown };
}

const WEB_ASSEMBLY = (globalThis as unknown as { WebAssembly: WebAssemblyApi }).WebAssembly;

function readModule(): Uint8Array | undefined {
  try {
    return readFileSync(SID_WASM);
  } catch {
    return undefined;
  }
}

/** The module's bytes, or `undefined` where it is not built. */
export const SID_MODULE = readModule();

let compiled: unknown;

function compiledModule(): unknown {
  if (SID_MODULE === undefined) {
    throw new Error(`${SID_WASM} is missing; run node tools/build-sid.mjs`);
  }
  compiled ??= new WEB_ASSEMBLY.Module(SID_MODULE);
  return compiled;
}

/** The module's imports, each as `<module>.<name>`. */
export function sidImports(): string[] {
  return WEB_ASSEMBLY.Module.imports(compiledModule()).map((entry) => `${entry.module}.${entry.name}`);
}

/** The module's exports, each as `<name>:<kind>`, sorted. */
export function sidExports(): string[] {
  return WEB_ASSEMBLY.Module.exports(compiledModule())
    .map((entry) => `${entry.name}:${entry.kind}`)
    .sort();
}

/** A new instance, with no import object, whose `_initialize` has not run. */
export function sidInstance(): SidExports {
  return new WEB_ASSEMBLY.Instance(compiledModule()).exports as SidExports;
}

/** A new instance after `_initialize` and a `sid_init` on the PAL clock. */
export function sidReady(sampleRate: number, sidCount = 1): SidExports {
  const sid = sidInstance();
  sid._initialize();
  if (sid.sid_init(PAL_CLOCK_HZ, sampleRate, sidCount) !== 0) {
    throw new Error(`sid_init refused ${sampleRate} Hz and ${sidCount} SIDs`);
  }
  return sid;
}

/** The first `length` bytes of the state region at `sid_state_ptr()`, as a view of the instance's memory. */
export function stateBytes(sid: SidExports, length: number): Uint8Array {
  return new Uint8Array(sid.memory.buffer, sid.sid_state_ptr(), length);
}

/** The hex SHA-256 of the frames' bytes. */
export function hashFrames(frames: Float32Array): string {
  return createHash('sha256')
    .update(new Uint8Array(frames.buffer, frames.byteOffset, frames.byteLength))
    .digest('hex');
}

/**
 * The known register sequence: the writes of the cycles below `cycles`, from an xorshift generator. Its first writes
 * set the volume, a filter on voice 1 and a gated sawtooth, so the sequence makes sound from its start; the others
 * write any value to any of the 25 writable registers, 1 to 997 cycles apart.
 */
export function knownSequence(cycles: number): SidWrite[] {
  const writes: SidWrite[] = [
    [0, 0x18, 0x1f],
    [1, 0x17, 0xf1],
    [2, 0x16, 0x40],
    [3, 0x05, 0x00],
    [4, 0x06, 0xf0],
    [5, 0x01, 0x1c],
    [6, 0x04, 0x21],
  ];
  let state = 0x2545f491;
  const next = (): number => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state;
  };
  for (let cycle = 7 + (next() % 997); cycle < cycles; cycle += 1 + (next() % 997)) {
    writes.push([cycle, next() % 25, next() & 0xff]);
  }
  return writes;
}

/** Writes entry `entry` of the write log: the stamp in cycles, the SID's index, the register and the value. */
export function logWrite(
  sid: SidExports,
  entry: number,
  cycles: number,
  index: number,
  register: number,
  value: number,
): void {
  const log = new DataView(sid.memory.buffer, sid.sid_log_ptr() + entry * SID_LOG_ENTRY_BYTES, SID_LOG_ENTRY_BYTES);
  log.setUint32(0, cycles, true);
  log.setUint8(4, index);
  log.setUint8(5, register);
  log.setUint8(6, value);
  log.setUint8(7, 0);
}

/**
 * Runs the cycles from `start` up to `end` in runs of `block` cycles and returns the frames, interleaved. A write of
 * cycle c goes into the log of the run that holds c, for each SID of `sids`, stamped c + 1 less the run's first
 * cycle: the engine clocks through the cycle of a write before the write lands (docs/designs/sid.md).
 */
export function play(
  sid: SidExports,
  writes: readonly SidWrite[],
  start: number,
  end: number,
  block: number,
  sids: readonly number[] = [0],
): Float32Array {
  const chunks: Float32Array[] = [];
  let total = 0;
  let next = writes.findIndex(([cycle]) => cycle >= start);
  if (next < 0) {
    next = writes.length;
  }
  for (let first = start; first < end; first += block) {
    const cycles = Math.min(block, end - first);
    let entries = 0;
    for (let write = writes[next]; write !== undefined && write[0] < first + cycles; write = writes[++next]) {
      const [cycle, register, value] = write;
      for (const index of sids) {
        logWrite(sid, entries++, cycle + 1 - first, index, register, value);
      }
    }
    const frames = sid.sid_run(cycles, entries);
    if (frames < 0 || frames > SID_OUT_FRAMES) {
      throw new Error(`sid_run returned ${frames}`);
    }
    chunks.push(new Float32Array(sid.memory.buffer, sid.sid_out_ptr(), frames * 2).slice());
    total += frames * 2;
  }
  const out = new Float32Array(total);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}
