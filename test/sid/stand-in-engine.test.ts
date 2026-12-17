// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { SID_LOG_ENTRY_BYTES, SID_OUT_FRAMES } from '../../packages/core/src/sid/engine.ts';
import { SIDW_CLOCK, SIDW_SIZE } from '../../packages/core/src/state/layout.ts';
import { STAND_IN_LOG, STAND_IN_ONE_SID, STAND_IN_OUT, STAND_IN_STATE, StandInEngine } from './stand-in-engine.ts';

describe('the stand-in SID engine', () => {
  it('records the cycles and the log entries of a run', () => {
    const engine = new StandInEngine();
    const view = new DataView(engine.memory.buffer);
    view.setUint32(STAND_IN_LOG, 7, true);
    view.setUint8(STAND_IN_LOG + 4, 0);
    view.setUint8(STAND_IN_LOG + 5, 0x18);
    view.setUint8(STAND_IN_LOG + 6, 0x0f);
    const second = STAND_IN_LOG + SID_LOG_ENTRY_BYTES;
    view.setUint32(second, 9, true);
    view.setUint8(second + 4, 1);
    view.setUint8(second + 5, 0x04);
    view.setUint8(second + 6, 0x21);
    engine.sid_run(100, 2);
    expect(engine.runs).toEqual([
      {
        cycles: 100,
        writes: [
          [7, 0, 0x18, 0x0f],
          [9, 1, 0x04, 0x21],
        ],
      },
    ]);
  });

  it('writes one frame for each 16 cycles of a run, numbered from 1 over the runs', () => {
    const engine = new StandInEngine();
    expect(engine.sid_run(40, 0)).toBe(2);
    expect(engine.sid_run(16, 0)).toBe(1);
    const out = new Float32Array(engine.memory.buffer, STAND_IN_OUT, 2);
    expect([out[0], out[1]]).toEqual([3, -3]);
  });

  it('records each call that changes the SIDs and answers what a test sets', () => {
    const engine = new StandInEngine();
    engine.modelAnswer = -1;
    const answers = [
      engine.sid_init(985248, 48000, 1),
      engine.sid_set_model(0, 1),
      engine.sid_set_pan(0, 0.5, 1),
      engine.sid_set_paddles(0, 0x12, 0x34),
      engine.sid_reset(),
    ];
    expect(answers).toEqual([0, -1, 0, 0, 0]);
    expect(engine.calls).toEqual([
      ['sid_init', 985248, 48000, 1],
      ['sid_set_model', 0, 1],
      ['sid_set_pan', 0, 0.5, 1],
      ['sid_set_paddles', 0, 0x12, 0x34],
      ['sid_reset'],
    ]);
  });

  it('records each call of the rate and the state and answers what a test sets', () => {
    const engine = new StandInEngine();
    engine.loadAnswer = -1;
    const answers = [
      engine.sid_set_sample_rate(44100),
      engine.sid_state_save(),
      engine.sid_state_load(STAND_IN_ONE_SID),
      engine.sid_state_ptr(),
    ];
    expect(answers).toEqual([0, STAND_IN_ONE_SID, -1, STAND_IN_STATE]);
    expect(engine.calls).toEqual([
      ['sid_set_sample_rate', 44100],
      ['sid_state_save'],
      ['sid_state_load', STAND_IN_ONE_SID],
    ]);
  });

  it('keeps its state region after its output frames and inside its memory', () => {
    const engine = new StandInEngine();
    const outEnd = STAND_IN_OUT + SID_OUT_FRAMES * 2 * Float32Array.BYTES_PER_ELEMENT;
    const stateEnd = STAND_IN_STATE + SIDW_SIZE - SIDW_CLOCK;
    expect([outEnd <= STAND_IN_STATE, stateEnd <= engine.memory.buffer.byteLength]).toEqual([true, true]);
  });
});
