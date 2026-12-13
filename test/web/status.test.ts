// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  CTL_STATUS_FIRST,
  CTL_STATUS_WORDS,
  MODEL_6567R8,
  MODEL_6567R56A,
  MODEL_6569,
  MODEL_8562,
  MODEL_8565,
  PACER_AUDIO,
  PACER_TIMER,
  PATH_SHARED,
  PATH_TRANSFER,
  RUN_ERROR,
  RUN_JAMMED,
  RUN_OFF,
  RUN_PAUSED,
  RUN_RUNNING,
  S_CYCLE_HI,
  S_CYCLE_LO,
  S_EMU_US_AVG,
  S_EMU_US_WORST,
  S_FRAME,
  S_MODEL,
  S_PACER,
  S_PATH,
  S_RUN_STATE,
  S_SPEED_PPM,
  S_WARNINGS,
  WARN_SLOW,
  WARN_UNDERRUN,
  WARN_UNKNOWN_ROM,
} from '../../packages/core/src/protocol/layout.ts';
import {
  modelName,
  pacerName,
  pathName,
  readStatus,
  runStateName,
  speedText,
  statusRows,
  warningText,
} from '../../packages/web/src/machine/status.ts';

const FRAMES = 1234;
const CYCLE_LO = -1;
const CYCLE_HI = 2;
const CYCLE = 3 * 2 ** 32 - 1;
const MEAN_US = 4321;
const WORST_US = 9876;
const SPEED_PPM = -2500;
const UNKNOWN = 99;

function words(): Int32Array {
  const block = new Int32Array(CTL_STATUS_WORDS);
  const set = (word: number, value: number) => {
    block[word - CTL_STATUS_FIRST] = value;
  };
  set(S_RUN_STATE, RUN_RUNNING);
  set(S_PATH, PATH_TRANSFER);
  set(S_PACER, PACER_TIMER);
  set(S_MODEL, MODEL_6569);
  set(S_FRAME, FRAMES);
  set(S_CYCLE_LO, CYCLE_LO);
  set(S_CYCLE_HI, CYCLE_HI);
  set(S_EMU_US_AVG, MEAN_US);
  set(S_EMU_US_WORST, WORST_US);
  set(S_SPEED_PPM, SPEED_PPM);
  set(S_WARNINGS, WARN_SLOW);
  return block;
}

describe('readStatus', () => {
  it('reads each word into its field', () => {
    expect(readStatus(words())).toEqual({
      runState: RUN_RUNNING,
      path: PATH_TRANSFER,
      pacer: PACER_TIMER,
      model: MODEL_6569,
      frame: FRAMES,
      cycle: CYCLE,
      emuUsAverage: MEAN_US,
      emuUsWorst: WORST_US,
      speedPpm: SPEED_PPM,
      warnings: WARN_SLOW,
    });
  });

  it('refuses a block of another size', () => {
    expect(() => readStatus(new Int32Array(CTL_STATUS_WORDS - 1))).toThrow(RangeError);
  });
});

describe('the names of the status words', () => {
  it.each([
    [RUN_OFF, 'off'],
    [RUN_PAUSED, 'paused'],
    [RUN_RUNNING, 'running'],
    [RUN_JAMMED, 'CPU jammed'],
    [RUN_ERROR, 'error'],
    [UNKNOWN, 'unknown (99)'],
  ])('names run state %i %s', (state, name) => {
    expect(runStateName(state)).toBe(name);
  });

  it.each([
    [PATH_SHARED, 'shared memory'],
    [PATH_TRANSFER, 'transfer fallback'],
    [UNKNOWN, 'unknown (99)'],
  ])('names path %i %s', (path, name) => {
    expect(pathName(path)).toBe(name);
  });

  it.each([
    [PACER_AUDIO, 'audio clock'],
    [PACER_TIMER, 'timer'],
    [UNKNOWN, 'unknown (99)'],
  ])('names pacer %i %s', (pacer, name) => {
    expect(pacerName(pacer)).toBe(name);
  });

  it.each([
    [MODEL_6569, '6569 (PAL)'],
    [MODEL_8565, '8565 (PAL)'],
    [MODEL_6567R8, '6567R8 (NTSC)'],
    [MODEL_8562, '8562 (NTSC)'],
    [MODEL_6567R56A, '6567R56A (old NTSC)'],
    [UNKNOWN, 'unknown (99)'],
  ])('names model %i %s', (model, name) => {
    expect(modelName(model)).toBe(name);
  });

  it('names no warning as none', () => {
    expect(warningText(0)).toBe('none');
  });

  it('names each warning bit set, in bit order', () => {
    expect(warningText(WARN_SLOW | WARN_UNDERRUN | WARN_UNKNOWN_ROM)).toBe(
      'slower than real time, audio underrun, unknown ROM',
    );
  });

  it('writes a speed at or above the nominal clock with a plus sign', () => {
    expect(speedText(0)).toBe('+0.00%');
  });

  it('writes a speed below the nominal clock with a minus sign', () => {
    expect(speedText(SPEED_PPM)).toBe('-0.25%');
  });
});

describe('statusRows', () => {
  it('writes the rows in the order the panel shows them', () => {
    expect(statusRows(readStatus(words())).map((row) => [row.id, row.value])).toEqual([
      ['status-run-state', 'running'],
      ['status-path', 'transfer fallback'],
      ['status-pacer', 'timer'],
      ['status-model', '6569 (PAL)'],
      ['status-frames', '1234'],
      ['status-cycles', '12884901887'],
      ['status-emulation-mean', '4321 µs'],
      ['status-emulation-worst', '9876 µs'],
      ['status-speed', '-0.25%'],
      ['status-warnings', 'slower than real time'],
    ]);
  });
});
