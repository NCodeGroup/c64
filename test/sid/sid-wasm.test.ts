// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  BLOCK_CYCLES,
  hashFrames,
  knownSequence,
  logWrite,
  PAL_CLOCK_HZ,
  play,
  REQUIRE_SID_MODULE,
  SID_ERR_ARGUMENT,
  SID_ERR_NOT_READY,
  SID_LOG_ENTRIES,
  SID_MEMORY_BYTES,
  SID_MODEL_8580,
  SID_MODULE,
  SID_RUN_MAX_CYCLES,
  SID_TIMEOUT,
  type SidExports,
  sidExports,
  sidImports,
  sidInstance,
  sidReady,
} from './sid-module.ts';

const SID_OK = 0;
const SECOND = 985248;
const WRITES = knownSequence(SECOND);

// The frames and hashes of the module this file was written with: a second of PAL cycles through the known sequence.
const FRAMES_48000 = 48011;
const HASH_6581_48000 = '991fcb087c7418f64221dd1f8553b99b081269ff510ed0f5fa1fa1b4b58c7434';
const FRAMES_44100 = 44110;
const HASH_6581_44100 = '817325b63bf6d5c49792f4b0a33fc1e1e489923c02f8b1533242860ab80d0e57';
const HASH_8580_44100 = 'af8276ead7dae5b0d0add39ff7001b86458d982ee6d6e3b3f310446dc12831c0';

const FUNCTIONS = [
  'sid_init',
  'sid_set_sample_rate',
  'sid_set_model',
  'sid_set_pan',
  'sid_set_paddles',
  'sid_reset',
  'sid_log_ptr',
  'sid_out_ptr',
  'sid_run',
  'sid_read',
  'sid_state_ptr',
  'sid_state_save',
  'sid_state_load',
];

const OSC3_FREQUENCY_HIGH = 0x0f;
const OSC3_CONTROL = 0x12;
const OSC3_READ = 0x1b;

/** Plays the first `cycles` cycles of the known sequence. */
function playCycles(sid: SidExports, cycles: number, sids: readonly number[] = [0]): Float32Array {
  return play(sid, WRITES, 0, cycles, BLOCK_CYCLES, sids);
}

/** Sets oscillator 3 to a sawtooth of frequency $1000 from cycle 1 and runs 1,001 cycles. */
function runOscillator3(sid: SidExports): void {
  logWrite(sid, 0, 1, 0, OSC3_FREQUENCY_HIGH, 0x10);
  logWrite(sid, 1, 1, 0, OSC3_CONTROL, 0x20);
  sid.sid_run(1001, 2);
}

describe.skipIf(SID_MODULE === undefined && !REQUIRE_SID_MODULE)('the SID module', () => {
  it('imports nothing', () => {
    expect(sidImports()).toEqual([]);
  });

  it('exports the wrapper, its memory and _initialize', () => {
    expect(sidExports()).toEqual(
      ['_initialize:function', 'memory:memory', ...FUNCTIONS.map((name) => `${name}:function`)].sort(),
    );
  });

  it('has a memory of 384 pages', () => {
    expect(sidInstance().memory.buffer.byteLength).toBe(SID_MEMORY_BYTES);
  });

  it('refuses to grow its memory', () => {
    expect(() => sidInstance().memory.grow(1)).toThrow(RangeError);
  });

  it('traps on a second _initialize', () => {
    const sid = sidInstance();
    sid._initialize();
    expect(() => sid._initialize()).toThrow('unreachable');
  });

  it('answers not ready before sid_init', () => {
    const sid = sidInstance();
    sid._initialize();
    expect([
      sid.sid_set_sample_rate(48000),
      sid.sid_set_model(0, 0),
      sid.sid_set_pan(0, 1, 1),
      sid.sid_set_paddles(0, 0, 0),
      sid.sid_reset(),
      sid.sid_run(1, 0),
      sid.sid_read(0, 0),
    ]).toEqual(Array(7).fill(SID_ERR_NOT_READY));
  });

  it.each([
    ['a clock of 899999', 899999, 48000, 1],
    ['a clock of 1100001', 1100001, 48000, 1],
    ['a clock of NaN', Number.NaN, 48000, 1],
    ['a rate of 7999', PAL_CLOCK_HZ, 7999, 1],
    ['a rate of 192001', PAL_CLOCK_HZ, 192001, 1],
    ['a rate of NaN', PAL_CLOCK_HZ, Number.NaN, 1],
    ['0 SIDs', PAL_CLOCK_HZ, 48000, 0],
    ['4 SIDs', PAL_CLOCK_HZ, 48000, 4],
  ])(
    'refuses sid_init with %s',
    (_name, clock, rate, count) => {
      const sid = sidInstance();
      sid._initialize();
      expect(sid.sid_init(clock, rate, count)).toBe(SID_ERR_ARGUMENT);
    },
    SID_TIMEOUT,
  );

  it(
    'plays the known sequence on a 6581 at 48,000 Hz',
    () => {
      const frames = playCycles(sidReady(48000), SECOND);
      expect([frames.length / 2, hashFrames(frames)]).toEqual([FRAMES_48000, HASH_6581_48000]);
    },
    SID_TIMEOUT,
  );

  it(
    'plays the known sequence on an 8580 at 44,100 Hz',
    () => {
      const sid = sidReady(44100);
      sid.sid_set_model(0, SID_MODEL_8580);
      const frames = playCycles(sid, SECOND);
      expect([frames.length / 2, hashFrames(frames)]).toEqual([FRAMES_44100, HASH_8580_44100]);
    },
    SID_TIMEOUT,
  );

  it(
    'gives the same frames however the cycles are cut into runs',
    () => {
      const hashes = new Set<string>();
      for (const block of [1, 97, BLOCK_CYCLES, SID_RUN_MAX_CYCLES]) {
        hashes.add(hashFrames(play(sidReady(48000), WRITES, 0, 200000, block)));
      }
      expect(hashes.size).toBe(1);
    },
    SID_TIMEOUT,
  );

  it(
    'starts every SID anew on a second sid_init',
    () => {
      const sid = sidReady(48000);
      playCycles(sid, 100000);
      sid.sid_init(PAL_CLOCK_HZ, 48000, 1);
      expect(hashFrames(playCycles(sid, SECOND))).toBe(HASH_6581_48000);
    },
    SID_TIMEOUT,
  );

  it(
    'resamples to the rate sid_set_sample_rate names',
    () => {
      const sid = sidReady(48000);
      sid.sid_set_sample_rate(44100);
      const frames = playCycles(sid, SECOND);
      expect([frames.length / 2, hashFrames(frames)]).toEqual([FRAMES_44100, HASH_6581_44100]);
    },
    SID_TIMEOUT,
  );

  it(
    'refuses a sample rate out of range',
    () => {
      const sid = sidReady(48000);
      expect([sid.sid_set_sample_rate(7999), sid.sid_set_sample_rate(192001)]).toEqual([
        SID_ERR_ARGUMENT,
        SID_ERR_ARGUMENT,
      ]);
    },
    SID_TIMEOUT,
  );

  it.each([
    ['a clock of 900000 and a rate of 8000', 900000, 8000],
    ['a clock of 1100000 and a rate of 192000', 1100000, 192000],
  ])(
    'accepts sid_init with %s',
    (_name, clock, rate) => {
      const sid = sidInstance();
      sid._initialize();
      expect(sid.sid_init(clock, rate, 1)).toBe(SID_OK);
    },
    SID_TIMEOUT,
  );

  it.each([8000, 192000])(
    'accepts a sample rate of %i',
    (rate) => {
      expect(sidReady(48000).sid_set_sample_rate(rate)).toBe(SID_OK);
    },
    SID_TIMEOUT,
  );

  it.each([0, 1])(
    'accepts a pan of %i on both sides',
    (pan) => {
      expect(sidReady(48000).sid_set_pan(0, pan, pan)).toBe(SID_OK);
    },
    SID_TIMEOUT,
  );

  it.each([0, 255])(
    'accepts a paddle value of %i on both axes',
    (value) => {
      expect(sidReady(48000).sid_set_paddles(0, value, value)).toBe(SID_OK);
    },
    SID_TIMEOUT,
  );

  it(
    'scales each side by the pan',
    () => {
      const plain = playCycles(sidReady(48000), 100000);
      const sid = sidReady(48000);
      sid.sid_set_pan(0, 0.5, 0.25);
      const panned = playCycles(sid, 100000);
      expect(hashFrames(panned)).toBe(hashFrames(plain.map((sample, i) => sample * (i % 2 === 0 ? 0.5 : 0.25))));
    },
    SID_TIMEOUT,
  );

  it(
    'adds the SIDs of a run',
    () => {
      const one = playCycles(sidReady(48000), 100000);
      const two = playCycles(sidReady(48000, 2), 100000, [0, 1]);
      expect(hashFrames(two)).toBe(hashFrames(one.map((sample) => sample * 2)));
    },
    SID_TIMEOUT,
  );

  it(
    'skips a log entry that names a SID that is not there',
    () => {
      const one = playCycles(sidReady(48000), 100000);
      const skipped = playCycles(sidReady(48000), 100000, [0, 2]);
      expect(hashFrames(skipped)).toBe(hashFrames(one));
    },
    SID_TIMEOUT,
  );

  it(
    'reads the value last written from a write-only register',
    () => {
      const sid = sidReady(48000);
      logWrite(sid, 0, 1, 0, 0x05, 0x5a);
      sid.sid_run(1, 1);
      expect(sid.sid_read(0, 0x05)).toBe(0x5a);
    },
    SID_TIMEOUT,
  );

  it(
    'applies a write stamped past the run at the end of the run',
    () => {
      const sid = sidReady(48000);
      logWrite(sid, 0, 99999, 0, 0x00, 0xa5);
      sid.sid_run(10, 1);
      expect(sid.sid_read(0, 0x00)).toBe(0xa5);
    },
    SID_TIMEOUT,
  );

  it(
    'reads the paddles',
    () => {
      const sid = sidReady(48000);
      sid.sid_set_paddles(0, 0x12, 0x34);
      expect([sid.sid_read(0, 0x19), sid.sid_read(0, 0x1a)]).toEqual([0x12, 0x34]);
    },
    SID_TIMEOUT,
  );

  // A sawtooth of frequency $1000 adds $3E8000 in 1,000 cycles to the $555555 a new SID's accumulator holds, and
  // oscillator 3 reads as the top eight bits of the sum, $93D555.
  it(
    'reads oscillator 3 after the cycles of a run',
    () => {
      const sid = sidReady(48000);
      runOscillator3(sid);
      expect(sid.sid_read(0, OSC3_READ)).toBe(0x93);
    },
    SID_TIMEOUT,
  );

  it(
    'clears oscillator 3 on sid_reset',
    () => {
      const sid = sidReady(48000);
      runOscillator3(sid);
      sid.sid_reset();
      expect(sid.sid_read(0, OSC3_READ)).toBe(0);
    },
    SID_TIMEOUT,
  );

  it(
    'refuses a SID that is not there',
    () => {
      const sid = sidReady(48000);
      expect([
        sid.sid_set_model(1, 0),
        sid.sid_set_pan(1, 1, 1),
        sid.sid_set_paddles(-1, 0, 0),
        sid.sid_read(3, 0),
      ]).toEqual(Array(4).fill(SID_ERR_ARGUMENT));
    },
    SID_TIMEOUT,
  );

  it(
    'refuses a model, a pan or a paddle value out of range',
    () => {
      const sid = sidReady(48000);
      expect([
        sid.sid_set_model(0, 2),
        sid.sid_set_pan(0, 1.5, 0),
        sid.sid_set_pan(0, 0, Number.NaN),
        sid.sid_set_paddles(0, 256, 0),
        sid.sid_set_paddles(0, 0, -1),
      ]).toEqual(Array(5).fill(SID_ERR_ARGUMENT));
    },
    SID_TIMEOUT,
  );

  it(
    'refuses a run longer than 32,768 cycles or a log longer than 4,096 entries',
    () => {
      const sid = sidReady(48000);
      expect([sid.sid_run(SID_RUN_MAX_CYCLES + 1, 0), sid.sid_run(1, SID_LOG_ENTRIES + 1), sid.sid_run(1, -1)]).toEqual(
        Array(3).fill(SID_ERR_ARGUMENT),
      );
    },
    SID_TIMEOUT,
  );

  it(
    'takes the longest run with a full log',
    () => {
      const sid = sidReady(48000);
      for (let e = 0; e < SID_LOG_ENTRIES; e++) {
        logWrite(sid, e, 1 + e * 8, 0, e % 25, (e * 37) & 0xff);
      }
      expect(sid.sid_run(SID_RUN_MAX_CYCLES, SID_LOG_ENTRIES)).toBe(1598);
    },
    SID_TIMEOUT,
  );
});
