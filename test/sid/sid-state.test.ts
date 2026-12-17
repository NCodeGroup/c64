// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  BLOCK_CYCLES,
  hashFrames,
  knownSequence,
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
  sidInstance,
  sidReady,
  stateBytes,
} from './sid-module.ts';

const SECOND = 985248;
/** The cycle the tests save the state at. */
const SAVED_AT = 400000;
const WRITES = knownSequence(SECOND);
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
/** Where a SID's pan follows its engine state and its two noise words. */
const TAIL_PAN_LEFT = SID_ENGINE_STATE_BYTES + 8;
const TAIL_PAN_RIGHT = SID_ENGINE_STATE_BYTES + 12;

/** Two SIDs, a 6581 and an 8580 with pans of their own, played up to `end`. */
function twoSids(end: number): { sid: SidExports; frames: Float32Array } {
  const sid = sidReady(48000, 2);
  sid.sid_set_model(1, SID_MODEL_8580);
  sid.sid_set_pan(0, 1, 0.5);
  sid.sid_set_pan(1, 0.25, 1);
  return { sid, frames: play(sid, WRITES, 0, end, BLOCK_CYCLES, [0, 1]) };
}

/** A new instance without `sid_init`, its state region holding `state`. */
function holding(state: Uint8Array): SidExports {
  const sid = sidInstance();
  sid._initialize();
  stateBytes(sid, state.length).set(state);
  return sid;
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
      'a second SID whose engine model is not one',
      TWO_SIDS,
      (state: DataView) => state.setInt32(SID1 + ENGINE_MODEL, 2, true),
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
