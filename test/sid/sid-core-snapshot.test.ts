// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import type { Clock } from '../../packages/core/src/clock/clock.ts';
import { SID_MODEL_8580 } from '../../packages/core/src/sid/engine.ts';
import { SID_HELD_FRAMES, type Sid } from '../../packages/core/src/sid/sid.ts';
import { createClock, createSid, SidEvents } from './sid-rig.ts';
import {
  BLOCK_CYCLES,
  hashFrames,
  knownSequence,
  PAL_CLOCK_HZ,
  play,
  REQUIRE_SID_MODULE,
  SID_MODULE,
  SID_TIMEOUT,
  type SidWrite,
  sidInstance,
  sidReady,
} from './sid-module.ts';

const SAMPLE_RATE = 48000;
// The cycle at which the first SIDs write their blocks, and the cycle both SIDs play to after it.
const SPLIT = 40000;
const END = 100000;

interface Side {
  clock: Clock;
  sid: Sid;
}

/** A clock and the SIDs on a new instance of the module, on the PAL clock at SAMPLE_RATE. */
function side(): Side {
  const events = new SidEvents();
  const clock = createClock(events);
  const engine = sidInstance();
  engine._initialize();
  const sid = createSid(clock, engine, PAL_CLOCK_HZ, SAMPLE_RATE);
  events.sid = sid;
  return { clock, sid };
}

/** Moves the clock to `cycle`, running each event due on the way as the machine's loop does before the chips step. */
function advance(clock: Clock, cycle: number): void {
  while (clock.nextDue <= cycle) {
    clock.cycle = clock.nextDue;
    clock.runDue(clock.cycle);
  }
  clock.cycle = cycle;
}

/** Writes SID 0 each write of the cycles from the clock's up to `end`, moves the clock to `end` and takes the frames. */
function playTo(s: Side, writes: readonly SidWrite[], end: number): Float32Array {
  for (const [cycle, register, value] of writes) {
    if (cycle < s.clock.cycle || cycle >= end) continue;
    advance(s.clock, cycle);
    s.sid.write(0, register, value);
  }
  advance(s.clock, end);
  const out = new Float32Array(SID_HELD_FRAMES * 2);
  return out.slice(0, 2 * s.sid.takeAudio(out));
}

describe.skipIf(SID_MODULE === undefined && !REQUIRE_SID_MODULE)("the SIDs' blocks on the SID module", () => {
  it(
    'plays an 8580 after a change of model as a direct run of the module on an 8580',
    () => {
      const writes = knownSequence(SPLIT);
      const a = side();
      a.sid.setModel(0, SID_MODEL_8580);
      const frames = playTo(a, writes, SPLIT);
      const direct = sidReady(SAMPLE_RATE);
      direct.sid_set_model(0, SID_MODEL_8580);
      const expected = play(direct, writes, 0, a.sid.engineCycle, BLOCK_CYCLES);
      expect([frames.length, hashFrames(frames)]).toEqual([expected.length, hashFrames(expected)]);
    },
    SID_TIMEOUT,
  );

  it(
    'continues an 8580 at pan 0.5 and 0.25 bit for bit on a new instance after flush and adopt',
    () => {
      const writes = knownSequence(END);
      const a = side();
      a.sid.setModel(0, SID_MODEL_8580);
      a.sid.setPan(0, 0.5, 0.25);
      playTo(a, writes, SPLIT);
      a.clock.flush();
      a.sid.flush();
      // The frames of the flush's own run are played before the snapshot: the new instance starts after them.
      a.sid.takeAudio(new Float32Array(SID_HELD_FRAMES * 2));
      const b = side();
      new Uint8Array(b.clock.block).set(new Uint8Array(a.clock.block));
      b.clock.adopt();
      new Uint8Array(b.sid.block).set(new Uint8Array(a.sid.block));
      new Uint8Array(b.sid.stateBlock).set(new Uint8Array(a.sid.stateBlock));
      b.sid.adopt();
      const after = playTo(a, writes, END);
      const restored = playTo(b, writes, END);
      expect([restored.length, hashFrames(restored), after.some((sample) => sample !== 0)]).toEqual([
        after.length,
        hashFrames(after),
        true,
      ]);
    },
    SID_TIMEOUT,
  );
});
