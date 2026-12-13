// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The status block as the performance panel shows it (docs/designs/emulator-design.md, section 4.4): the 64 words of
// `ctl` from word 32, read into named fields, and the rows of text the panel shows for them.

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
} from '@ncode-c64/core/protocol';

/** The status block's words that the performance panel shows. */
export interface StatusView {
  readonly runState: number;
  readonly path: number;
  readonly pacer: number;
  readonly model: number;
  readonly frame: number;
  readonly cycle: number;
  readonly emuUsAverage: number;
  readonly emuUsWorst: number;
  readonly speedPpm: number;
  readonly warnings: number;
}

/** One row of the performance panel: the id of the cell that shows its value, its label and its value. */
export interface StatusRow {
  readonly id: string;
  readonly label: string;
  readonly value: string;
}

const WORD_RANGE = 2 ** 32;
const PPM_PER_PERCENT = 10_000;
const PERCENT_DIGITS = 2;

const RUN_STATE_NAMES: ReadonlyMap<number, string> = new Map([
  [RUN_OFF, 'off'],
  [RUN_PAUSED, 'paused'],
  [RUN_RUNNING, 'running'],
  [RUN_JAMMED, 'CPU jammed'],
  [RUN_ERROR, 'error'],
]);

const PATH_NAMES: ReadonlyMap<number, string> = new Map([
  [PATH_SHARED, 'shared memory'],
  [PATH_TRANSFER, 'transfer fallback'],
]);

const PACER_NAMES: ReadonlyMap<number, string> = new Map([
  [PACER_AUDIO, 'audio clock'],
  [PACER_TIMER, 'timer'],
]);

const MODEL_NAMES: ReadonlyMap<number, string> = new Map([
  [MODEL_6569, '6569 (PAL)'],
  [MODEL_8565, '8565 (PAL)'],
  [MODEL_6567R8, '6567R8 (NTSC)'],
  [MODEL_8562, '8562 (NTSC)'],
  [MODEL_6567R56A, '6567R56A (old NTSC)'],
]);

const WARNING_NAMES: readonly (readonly [number, string])[] = [
  [WARN_SLOW, 'slower than real time'],
  [WARN_UNDERRUN, 'audio underrun'],
  [WARN_UNKNOWN_ROM, 'unknown ROM'],
];

/** Reads the status block's 64 words, word `CTL_STATUS_FIRST` first; throws for another count of words. */
export function readStatus(words: Int32Array): StatusView {
  if (words.length !== CTL_STATUS_WORDS) {
    throw new RangeError(`the status block has ${CTL_STATUS_WORDS} words, not ${words.length}`);
  }
  const word = (index: number): number => words[index - CTL_STATUS_FIRST] as number;
  return {
    runState: word(S_RUN_STATE),
    path: word(S_PATH),
    pacer: word(S_PACER),
    model: word(S_MODEL),
    frame: word(S_FRAME),
    cycle: (word(S_CYCLE_HI) >>> 0) * WORD_RANGE + (word(S_CYCLE_LO) >>> 0),
    emuUsAverage: word(S_EMU_US_AVG),
    emuUsWorst: word(S_EMU_US_WORST),
    speedPpm: word(S_SPEED_PPM),
    warnings: word(S_WARNINGS),
  };
}

function named(names: ReadonlyMap<number, string>, value: number): string {
  return names.get(value) ?? `unknown (${value})`;
}

/** The name of a run state of `S_RUN_STATE`, or `unknown (<value>)`. */
export function runStateName(state: number): string {
  return named(RUN_STATE_NAMES, state);
}

/** The name of a path of `S_PATH`, or `unknown (<value>)`. */
export function pathName(path: number): string {
  return named(PATH_NAMES, path);
}

/** The name of a pacer of `S_PACER`, or `unknown (<value>)`. */
export function pacerName(pacer: number): string {
  return named(PACER_NAMES, pacer);
}

/** The name of a VIC-II model id of `S_MODEL`, or `unknown (<value>)`. */
export function modelName(model: number): string {
  return named(MODEL_NAMES, model);
}

/** The warnings of `S_WARNINGS`' bits, joined by commas, or `none`. */
export function warningText(warnings: number): string {
  const set = WARNING_NAMES.filter(([bit]) => (warnings & bit) !== 0).map(([, name]) => name);
  return set.length === 0 ? 'none' : set.join(', ');
}

/** `S_SPEED_PPM` as a signed percentage of the nominal clock, such as `+0.25%`. */
export function speedText(ppm: number): string {
  const percent = (ppm / PPM_PER_PERCENT).toFixed(PERCENT_DIGITS);
  return ppm >= 0 ? `+${percent}%` : `${percent}%`;
}

/** The performance panel's rows, in the order it shows them. */
export function statusRows(status: StatusView): readonly StatusRow[] {
  return [
    { id: 'status-run-state', label: 'Machine', value: runStateName(status.runState) },
    { id: 'status-path', label: 'Path', value: pathName(status.path) },
    { id: 'status-pacer', label: 'Pacer', value: pacerName(status.pacer) },
    { id: 'status-model', label: 'VIC-II', value: modelName(status.model) },
    { id: 'status-frames', label: 'Frames', value: String(status.frame) },
    { id: 'status-cycles', label: 'Cycles', value: String(status.cycle) },
    { id: 'status-emulation-mean', label: 'Emulation per frame, mean of 64', value: `${status.emuUsAverage} µs` },
    { id: 'status-emulation-worst', label: 'Emulation per frame, worst of 64', value: `${status.emuUsWorst} µs` },
    { id: 'status-speed', label: 'Speed against the nominal clock', value: speedText(status.speedPpm) },
    { id: 'status-warnings', label: 'Warnings', value: warningText(status.warnings) },
  ];
}
