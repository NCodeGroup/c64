// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  BLOCK_CYCLES,
  hashFrames,
  knownSequence,
  play,
  REQUIRE_SID_MODULE,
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
});
