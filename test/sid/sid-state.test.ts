// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  BLOCK_CYCLES,
  hashFrames,
  knownSequence,
  PAL_CLOCK_HZ,
  play,
  REQUIRE_SID_MODULE,
  SID_ENGINE_STATE_BYTES,
  SID_ERR_ARGUMENT,
  SID_ERR_NOT_READY,
  SID_MODEL_8580,
  SID_MODULE,
  SID_STATE_HEADER_BYTES,
  SID_STATE_SID_BYTES,
  SID_TIMEOUT,
  type SidExports,
  type SidWrite,
  sidInstance,
  sidReady,
  stateBytes,
} from './sid-module.ts';

const SECOND = 985248;
/** The cycle the tests save the state at. */
const SAVED_AT = 400000;
const WRITES = knownSequence(SECOND);
/** The cutoff's registers: FC LO holds its bits 2 to 0, FC HI its bits 10 to 3 (docs/references/sid-6581-8580.md). */
const FC_LO = 0x15;
const FC_HI = 0x16;
/** The cycle after the known sequence's first writes, which make sound through the filter. */
const OPENING_END = 7;
/** The cycle the test of the cutoff saves the state at, and the cycle it plays to. */
const CUTOFF_SAVED_AT = 20000;
const CUTOFF_END = 40000;
/** The known sequence's first writes, then the cutoff's high bits, and after the save its low bits alone. */
const CUTOFF_WRITES: SidWrite[] = [
  ...knownSequence(OPENING_END),
  [OPENING_END, FC_HI, 0xff],
  [CUTOFF_SAVED_AT + 100, FC_LO, 0x07],
];
const TWO_SIDS = SID_STATE_HEADER_BYTES + 2 * SID_STATE_SID_BYTES;
/** Where the header keeps the sample rate. */
const HEADER_RATE = 8;
/** Where the header keeps the clock, the count of SIDs and the engine's bytes for each SID. */
const HEADER_CLOCK = 0;
const HEADER_COUNT = 16;
const HEADER_ENGINE_BYTES = 20;
/** Where SID 0's and SID 1's parts of the state region start. */
const SID0 = SID_STATE_HEADER_BYTES;
const SID1 = SID_STATE_HEADER_BYTES + SID_STATE_SID_BYTES;
// Where the engine's State object, the first bytes of a SID's part, keeps the fields the wrapper checks, in the build
// of libresidfp that packages/sid-wasm/vendor/libresidfp.lock.json pins (docs/designs/sid.md, section 7).
const ENGINE_MODEL = 12;
const ENGINE_WAVEFORMS = 16;
const ENGINE_CLOCK = 552;
const ENGINE_RATE = 560;
const ENGINE_METHOD = 568;
const ENGINE_RING_MASK = 72;
const ENGINE_WAVE_OUTPUT = 144;
const ENGINE_ACCUMULATOR = 156;
const ENGINE_TRI_SAW = 180;
const ENGINE_ATTACK = 384;
const ENGINE_DECAY = 387;
const ENGINE_RELEASE = 393;
const ENGINE_VOLUME = 434;
const ENGINE_SAMPLE_INDEX = 588;
const ENGINE_SAMPLE_OFFSET = 596;
/** Where the State object keeps each filter's cutoff byte, and where the wrapper keeps the 6581's and 8580's whole. */
const ENGINE_CUTOFF_BYTE = 432;
const ENGINE_CUTOFF_6581 = 572;
const ENGINE_CUTOFF_8580 = 576;
/** The bytes of each element of the engine's 32-bit arrays, and the second and third element of its arrays. */
const WORD = 4;
const ELEMENT_2 = 1;
const ELEMENT_3 = 2;
/** The first values past the ranges the engine keeps the fields it uses as indices in. */
const PAST_24_BITS = 0x1000000;
const PAST_12_BITS = 0x1000;
const PAST_4_BITS = 0x10;
/** The highest cutoff, 11 bits, its low byte, and the first value past it. */
const CUTOFF_MAX = 0x7ff;
const CUTOFF_MAX_BYTE = 0xff;
const PAST_11_BITS = CUTOFF_MAX + 1;
/** The samples in each resampler's ring, the first ring index past it. */
const RESAMPLER_RING = 2048;
/** Where a SID's pan follows its engine state and its two noise words. */
const TAIL_PAN_LEFT = SID_ENGINE_STATE_BYTES + 8;
const TAIL_PAN_RIGHT = SID_ENGINE_STATE_BYTES + 12;
/** The limits of the clock, the sample rate and each pan that sid_init and sid_state_load take, both included. */
const CLOCK_MIN = 900000;
const CLOCK_MAX = 1100000;
const RATE_MIN = 8000;
const RATE_MAX = 192000;
const PAN_MIN = 0;
const PAN_MAX = 1;
/** How far past a limit the refused clocks and rates, in Hz, and the refused pans sit. */
const PAST_HZ = 1;
const PAST_PAN = 0.01;

/** Two SIDs, a 6581 and an 8580 with pans of their own, given `writes` up to `end`. */
function twoSids(end: number, writes: readonly SidWrite[] = WRITES): { sid: SidExports; frames: Float32Array } {
  const sid = sidReady(48000, 2);
  sid.sid_set_model(1, SID_MODEL_8580);
  sid.sid_set_pan(0, 1, 0.5);
  sid.sid_set_pan(1, 0.25, 1);
  return { sid, frames: play(sid, writes, 0, end, BLOCK_CYCLES, [0, 1]) };
}

/** A new instance without `sid_init`, its state region holding `state`. */
function holding(state: Uint8Array): SidExports {
  const sid = sidInstance();
  sid._initialize();
  stateBytes(sid, state.length).set(state);
  return sid;
}

/** The state an instance saves after `sid_init` on `clockHz`, at `sampleRate` and with `count` SIDs. */
function savedState(clockHz: number, sampleRate: number, count: number): Uint8Array {
  const sid = sidInstance();
  sid._initialize();
  if (sid.sid_init(clockHz, sampleRate, count) !== 0) {
    throw new Error(`sid_init refused ${clockHz} Hz, ${sampleRate} Hz and ${count} SIDs`);
  }
  return stateBytes(sid, sid.sid_state_save()).slice();
}

/** Sets the header's field at `header` and each SID's engine field at `engine`, which must equal it, to `value`. */
function setWithEngines(state: DataView, header: number, engine: number, value: number): void {
  state.setFloat64(header, value, true);
  for (let i = 0; i < state.getUint32(HEADER_COUNT, true); i++) {
    state.setFloat64(SID0 + i * SID_STATE_SID_BYTES + engine, value, true);
  }
}

/** The offsets at which `again` holds another byte than `saved`, over the length of `saved`. */
function differences(saved: Uint8Array, again: Uint8Array): number[] {
  const offsets: number[] = [];
  for (let i = 0; i < saved.length; i++) {
    if (again[i] !== saved[i]) {
      offsets.push(i);
    }
  }
  return offsets;
}

function joined(head: Float32Array, tail: Float32Array): Float32Array {
  const all = new Float32Array(head.length + tail.length);
  all.set(head);
  all.set(tail, head.length);
  return all;
}

describe.skipIf(SID_MODULE === undefined && !REQUIRE_SID_MODULE)("the SID module's state", () => {
  it('answers not ready to sid_state_save before sid_init', () => {
    const sid = sidInstance();
    sid._initialize();
    expect(sid.sid_state_save()).toBe(SID_ERR_NOT_READY);
  });

  it(
    'saves 24 bytes and 33,400 for each SID',
    () => {
      expect(sidReady(48000, 2).sid_state_save()).toBe(TWO_SIDS);
    },
    SID_TIMEOUT,
  );

  it(
    'continues in a new instance as the saved one would have',
    () => {
      const whole = twoSids(SECOND).frames;
      const { sid, frames } = twoSids(SAVED_AT);
      const state = stateBytes(sid, sid.sid_state_save()).slice();
      const loaded = holding(state);
      expect(loaded.sid_state_load(state.length)).toBe(0);
      const tail = play(loaded, WRITES, SAVED_AT, SECOND, BLOCK_CYCLES, [0, 1]);
      expect(hashFrames(joined(frames, tail))).toBe(hashFrames(whole));
    },
    SID_TIMEOUT,
  );

  it(
    'saves in a new instance the bytes it loaded',
    () => {
      const { sid } = twoSids(SAVED_AT);
      const state = stateBytes(sid, sid.sid_state_save()).slice();
      const loaded = holding(state);
      expect(loaded.sid_state_load(state.length)).toBe(0);
      const again = stateBytes(loaded, loaded.sid_state_save());
      expect([again.length, differences(state, again)]).toEqual([state.length, []]);
    },
    SID_TIMEOUT,
  );

  it(
    'takes a new sample rate after a load',
    () => {
      const { sid } = twoSids(SAVED_AT);
      const state = stateBytes(sid, sid.sid_state_save()).slice();
      const loaded = holding(state);
      loaded.sid_state_load(state.length);
      expect(loaded.sid_set_sample_rate(44100)).toBe(0);
      const saved = stateBytes(loaded, loaded.sid_state_save());
      expect(new DataView(saved.buffer, saved.byteOffset).getFloat64(HEADER_RATE, true)).toBe(44100);
    },
    SID_TIMEOUT,
  );

  it(
    'keeps the high bits of each filter cutoff through a save and a load',
    () => {
      const whole = twoSids(CUTOFF_END, CUTOFF_WRITES).frames;
      const { sid, frames } = twoSids(CUTOFF_SAVED_AT, CUTOFF_WRITES);
      const state = stateBytes(sid, sid.sid_state_save()).slice();
      const loaded = holding(state);
      loaded.sid_state_load(state.length);
      const tail = play(loaded, CUTOFF_WRITES, CUTOFF_SAVED_AT, CUTOFF_END, BLOCK_CYCLES, [0, 1]);
      expect(hashFrames(joined(frames, tail)), 'the loaded SIDs set the cutoff from its saved high bits').toBe(
        hashFrames(whole),
      );
    },
    SID_TIMEOUT,
  );

  it.each([
    ['the lowest clock', CLOCK_MIN, 48000, 2, (_state: DataView) => {}],
    ['the highest clock', CLOCK_MAX, 48000, 2, (_state: DataView) => {}],
    ['the lowest sample rate', PAL_CLOCK_HZ, RATE_MIN, 2, (_state: DataView) => {}],
    ['the highest sample rate', PAL_CLOCK_HZ, RATE_MAX, 2, (_state: DataView) => {}],
    ['three SIDs', PAL_CLOCK_HZ, 48000, 3, (_state: DataView) => {}],
    [
      'pans of 0 and 1',
      PAL_CLOCK_HZ,
      48000,
      2,
      (state: DataView) => {
        state.setFloat32(SID0 + TAIL_PAN_LEFT, PAN_MIN, true);
        state.setFloat32(SID0 + TAIL_PAN_RIGHT, PAN_MAX, true);
        state.setFloat32(SID1 + TAIL_PAN_LEFT, PAN_MAX, true);
        state.setFloat32(SID1 + TAIL_PAN_RIGHT, PAN_MIN, true);
      },
    ],
    [
      'the highest cutoff',
      PAL_CLOCK_HZ,
      48000,
      2,
      (state: DataView) => {
        state.setInt32(SID0 + ENGINE_CUTOFF_6581, CUTOFF_MAX, true);
        state.setUint8(SID0 + ENGINE_CUTOFF_BYTE, CUTOFF_MAX_BYTE);
      },
    ],
  ])(
    'loads a state with %s',
    (_name, clockHz, sampleRate, count, change) => {
      const state = savedState(clockHz, sampleRate, count);
      change(new DataView(state.buffer));
      expect(holding(state).sid_state_load(state.length)).toBe(0);
    },
    SID_TIMEOUT,
  );

  it.each([
    ['a length that is not the header and its SIDs', TWO_SIDS - 1, (_state: DataView) => {}],
    ['no SID', TWO_SIDS, (state: DataView) => state.setUint32(HEADER_COUNT, 0, true)],
    ['four SIDs', TWO_SIDS, (state: DataView) => state.setUint32(HEADER_COUNT, 4, true)],
    ['another size of engine state', TWO_SIDS, (state: DataView) => state.setUint32(HEADER_ENGINE_BYTES, 616, true)],
    ['a clock out of range', TWO_SIDS, (state: DataView) => state.setFloat64(HEADER_CLOCK, 1e9, true)],
    ['a sample rate out of range', TWO_SIDS, (state: DataView) => state.setFloat64(HEADER_RATE, 1, true)],
    ['an engine model that is not one', TWO_SIDS, (state: DataView) => state.setInt32(SID0 + ENGINE_MODEL, 2, true)],
    [
      'combined waveforms that are not one',
      TWO_SIDS,
      (state: DataView) => state.setInt32(SID0 + ENGINE_WAVEFORMS, 3, true),
    ],
    [
      'an engine clock that is not the header',
      TWO_SIDS,
      (state: DataView) => state.setFloat64(SID0 + ENGINE_CLOCK, 1000000, true),
    ],
    [
      'an engine rate that is not the header',
      TWO_SIDS,
      (state: DataView) => state.setFloat64(SID0 + ENGINE_RATE, 44100, true),
    ],
    ['an engine that does not resample', TWO_SIDS, (state: DataView) => state.setInt32(SID0 + ENGINE_METHOD, 0, true)],
    ['a left pan above 1', TWO_SIDS, (state: DataView) => state.setFloat32(SID0 + TAIL_PAN_LEFT, 1.5, true)],
    [
      'a right pan that is NaN',
      TWO_SIDS,
      (state: DataView) => state.setFloat32(SID0 + TAIL_PAN_RIGHT, Number.NaN, true),
    ],
    [
      'a clock just under the lowest',
      TWO_SIDS,
      (state: DataView) => setWithEngines(state, HEADER_CLOCK, ENGINE_CLOCK, CLOCK_MIN - PAST_HZ),
    ],
    [
      'a clock just above the highest',
      TWO_SIDS,
      (state: DataView) => setWithEngines(state, HEADER_CLOCK, ENGINE_CLOCK, CLOCK_MAX + PAST_HZ),
    ],
    [
      'a sample rate just under the lowest',
      TWO_SIDS,
      (state: DataView) => setWithEngines(state, HEADER_RATE, ENGINE_RATE, RATE_MIN - PAST_HZ),
    ],
    [
      'a sample rate just above the highest',
      TWO_SIDS,
      (state: DataView) => setWithEngines(state, HEADER_RATE, ENGINE_RATE, RATE_MAX + PAST_HZ),
    ],
    [
      'a left pan just under 0',
      TWO_SIDS,
      (state: DataView) => state.setFloat32(SID0 + TAIL_PAN_LEFT, PAN_MIN - PAST_PAN, true),
    ],
    [
      'a left pan just above 1',
      TWO_SIDS,
      (state: DataView) => state.setFloat32(SID0 + TAIL_PAN_LEFT, PAN_MAX + PAST_PAN, true),
    ],
    [
      'a right pan just under 0',
      TWO_SIDS,
      (state: DataView) => state.setFloat32(SID1 + TAIL_PAN_RIGHT, PAN_MIN - PAST_PAN, true),
    ],
    [
      'a right pan just above 1',
      TWO_SIDS,
      (state: DataView) => state.setFloat32(SID1 + TAIL_PAN_RIGHT, PAN_MAX + PAST_PAN, true),
    ],
    [
      'a second SID whose engine model is not one',
      TWO_SIDS,
      (state: DataView) => state.setInt32(SID1 + ENGINE_MODEL, 2, true),
    ],
    [
      'an accumulator past 24 bits',
      TWO_SIDS,
      (state: DataView) => state.setUint32(SID0 + ENGINE_ACCUMULATOR + ELEMENT_3 * WORD, PAST_24_BITS, true),
    ],
    [
      'a ring modulation mask past 24 bits',
      TWO_SIDS,
      (state: DataView) => state.setUint32(SID0 + ENGINE_RING_MASK + ELEMENT_2 * WORD, PAST_24_BITS, true),
    ],
    [
      'a waveform output past 12 bits',
      TWO_SIDS,
      (state: DataView) => state.setUint32(SID0 + ENGINE_WAVE_OUTPUT + ELEMENT_3 * WORD, PAST_12_BITS, true),
    ],
    [
      'a triangle and sawtooth pipeline past 12 bits',
      TWO_SIDS,
      (state: DataView) => state.setUint32(SID0 + ENGINE_TRI_SAW, PAST_12_BITS, true),
    ],
    [
      'an attack past 4 bits',
      TWO_SIDS,
      (state: DataView) => state.setUint8(SID0 + ENGINE_ATTACK + ELEMENT_3, PAST_4_BITS),
    ],
    [
      'a decay past 4 bits',
      TWO_SIDS,
      (state: DataView) => state.setUint8(SID0 + ENGINE_DECAY + ELEMENT_2, PAST_4_BITS),
    ],
    ['a release past 4 bits', TWO_SIDS, (state: DataView) => state.setUint8(SID0 + ENGINE_RELEASE, PAST_4_BITS)],
    [
      'a volume past 4 bits',
      TWO_SIDS,
      (state: DataView) => state.setUint8(SID0 + ENGINE_VOLUME + ELEMENT_2, PAST_4_BITS),
    ],
    [
      'a resampler ring index past the ring',
      TWO_SIDS,
      (state: DataView) => state.setInt32(SID0 + ENGINE_SAMPLE_INDEX + ELEMENT_2 * WORD, RESAMPLER_RING, true),
    ],
    [
      'a negative resampler ring index',
      TWO_SIDS,
      (state: DataView) => state.setInt32(SID0 + ENGINE_SAMPLE_INDEX, -1, true),
    ],
    [
      'a 6581 cutoff past 11 bits',
      TWO_SIDS,
      (state: DataView) => state.setInt32(SID0 + ENGINE_CUTOFF_6581, PAST_11_BITS, true),
    ],
    [
      'a negative 6581 cutoff whose low byte is the byte of the engine',
      TWO_SIDS,
      (state: DataView) => {
        state.setInt32(SID0 + ENGINE_CUTOFF_6581, -1, true);
        state.setUint8(SID0 + ENGINE_CUTOFF_BYTE, CUTOFF_MAX_BYTE);
      },
    ],
    [
      'an 8580 cutoff past 11 bits whose low byte is the byte of the engine',
      TWO_SIDS,
      (state: DataView) => state.setInt32(SID1 + ENGINE_CUTOFF_8580, PAST_11_BITS, true),
    ],
    [
      'an 8580 cutoff whose low byte is not the byte of the engine',
      TWO_SIDS,
      (state: DataView) => state.setInt32(SID1 + ENGINE_CUTOFF_8580, CUTOFF_MAX, true),
    ],
    [
      'a negative resampler sample offset',
      TWO_SIDS,
      (state: DataView) => state.setInt32(SID0 + ENGINE_SAMPLE_OFFSET + ELEMENT_2 * WORD, -1, true),
    ],
  ])(
    'refuses a state with %s',
    (_name, bytes, damage) => {
      const source = sidReady(48000, 2);
      const state = stateBytes(source, source.sid_state_save()).slice();
      damage(new DataView(state.buffer));
      expect(holding(state).sid_state_load(bytes)).toBe(SID_ERR_ARGUMENT);
    },
    SID_TIMEOUT,
  );

  it(
    'leaves the SIDs as they were when it refuses a state',
    () => {
      const whole = twoSids(SECOND).frames;
      const { sid, frames } = twoSids(SAVED_AT);
      const state = new DataView(sid.memory.buffer, sid.sid_state_ptr(), sid.sid_state_save());
      state.setFloat32(SID1 + TAIL_PAN_RIGHT, 1.5, true);
      expect(sid.sid_state_load(TWO_SIDS)).toBe(SID_ERR_ARGUMENT);
      const tail = play(sid, WRITES, SAVED_AT, SECOND, BLOCK_CYCLES, [0, 1]);
      expect(hashFrames(joined(frames, tail))).toBe(hashFrames(whole));
    },
    SID_TIMEOUT,
  );
});
