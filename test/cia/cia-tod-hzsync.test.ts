// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Replays what VICE's CIA/tod/hzsync0.prg to hzsync6.prg do to CIA 2's time of day, without the machine: each write
// and read of a pass at the cycle the program makes it, counted from the return of its `sync` routine in raster line
// $100, and the frames it counts until the tenths change (docs/references/vice-cia-tod.md, "The hzsync programs").

import { describe, expect, it } from 'vitest';
import { CRA_TOD_50, REG_CRA, REG_TOD_HOUR, REG_TOD_TENTH, TOD_PULSE } from '../../packages/core/src/cia/cia.ts';
import { SLOT_TOD1 } from '../../packages/core/src/state/layout.ts';
import { type CiaRig, createCia } from './helpers.ts';
import { FRAME, LINE, MEASURED_CRA, MEASURED_START, MEASURED_SYNC } from './hzsync.ts';

const PASSES = 256; // each program runs this many passes
const FIRST_POLL = 4; // hzsync2 to hzsync5 first read the tenths this many cycles after the write that starts the clock
const POLL_LOOP = 10; // and from this many cycles after it in a loop
const POLL = 7; // of this many cycles a turn, until the tenths are not 0
const HZSYNC6_TOLERATED = 5; // the results outside its range that hzsync6 lets pass
// hzsync6's margin: how far its first `sync` moves from the measured cycle, by cycles and by whole frames, and still
// leaves no more than HZSYNC6_TOLERATED results outside its range (ADR-1030 in docs/decisions/, decision 1).
const HZSYNC6_CYCLES_EARLIER = 143;
const HZSYNC6_CYCLES_LATER = 153;
const HZSYNC6_FRAMES_EARLIER = 7;
const HZSYNC6_FRAMES_LATER = 3;
/**
 * Room for the test that moves hzsync6's first sync cycle by cycle, replaying its PASSES passes at each shift from
 * HZSYNC6_CYCLES_EARLIER cycles earlier to HZSYNC6_CYCLES_LATER later and at one shift past each end, while a full
 * run loads the machine. A conservative bound, not a measurement: see the test-timeout convention in AGENTS.md.
 */
const HZSYNC6_SWEEP_TIMEOUT = 30_000;
/**
 * Room for each test that replays a program's PASSES passes at every phase of the mains, the program moved from 0
 * to TOD_PULSE cycles in steps of 199, while a full run loads the machine. A conservative bound, not a measurement:
 * see the test-timeout convention in AGENTS.md.
 */
const EVERY_PHASE_TIMEOUT = 30_000;

/** Runs the mains' events up to `cycle`, each pulse counted in the first cycle of the raster line after it is due. */
function runTo(rig: CiaRig, cycle: number): void {
  const { clock, events } = rig;
  while (clock.due[SLOT_TOD1]! <= cycle) {
    const due = clock.due[SLOT_TOD1]!;
    events.toNextLine = LINE - (due % LINE);
    clock.cycle = due;
    clock.runDue(due);
  }
  clock.cycle = cycle;
}

/** The program writes `value` to `register` in `cycle`. */
function write(rig: CiaRig, cycle: number, register: number, value: number): void {
  runTo(rig, cycle);
  rig.cia.write(register, value);
}

/** The program reads the tenths in `cycle`. */
function tenths(rig: CiaRig, cycle: number): number {
  runTo(rig, cycle);
  return rig.cia.read(REG_TOD_TENTH);
}

/** `wait4change`: a `sync` and a read of the tenths each frame from `sync`; the frames until they are not 0. */
function framesToChange(rig: CiaRig, sync: number): number {
  let frames = 1;
  while (tenths(rig, sync + frames * FRAME + 4) === 0) frames++;
  return frames;
}

type Waiting = keyof typeof MEASURED_START;
type Program = keyof typeof MEASURED_SYNC;

/** Whether `program` starts the clock and waits for the first tenth before its first pass. */
function waits(program: Program): program is Waiting {
  return program in MEASURED_START;
}

/**
 * hzsync2 to hzsync5 before their first pass, each moved `shift` cycles against the mains: 50 Hz and the start in
 * their measured cycles, then the wait for the first tenth. Returns the first `sync` after it, the first cycle at
 * or after the read that sees the tenth that lies where the measured first `sync` lies in its frame.
 */
function prologue(rig: CiaRig, program: Waiting, shift: number): number {
  const start = MEASURED_START[program] + shift;
  write(rig, MEASURED_CRA[program] + shift, REG_CRA, CRA_TOD_50);
  write(rig, start, REG_TOD_TENTH, 0);
  let cycle = start + FIRST_POLL;
  if (tenths(rig, cycle) === 0) {
    cycle = start + POLL_LOOP;
    while (tenths(rig, cycle) === 0) cycle += POLL;
  }
  return cycle + ((((MEASURED_SYNC[program] + shift - cycle) % FRAME) + FRAME) % FRAME);
}

type Pass = (rig: CiaRig, sync: number) => number;

/** One pass of each program from the `sync` it starts with: its writes, then the `sync` that `wait4change` counts from. */
const PASS: Record<Program, Pass> = {
  hzsync0(rig, sync) {
    write(rig, sync + 8, REG_TOD_HOUR, 0);
    write(rig, sync + 20, REG_TOD_TENTH, 0);
    write(rig, sync + 3 * FRAME + 4, REG_TOD_HOUR, 0);
    write(rig, sync + 3 * FRAME + 16, REG_TOD_TENTH, 0);
    return sync + 3 * FRAME;
  },
  hzsync1(rig, sync) {
    write(rig, sync + 8, REG_TOD_TENTH, 0);
    write(rig, sync + 3 * FRAME + 4, REG_TOD_TENTH, 0);
    return sync + 3 * FRAME;
  },
  hzsync2(rig, sync) {
    write(rig, sync + 4, REG_TOD_HOUR, 0);
    write(rig, sync + 8, REG_TOD_TENTH, 0);
    write(rig, sync + 3 * FRAME + 4, REG_TOD_HOUR, 0);
    write(rig, sync + 3 * FRAME + 8, REG_TOD_TENTH, 0);
    return sync + 3 * FRAME;
  },
  hzsync3(rig, sync) {
    write(rig, sync + 12, REG_TOD_TENTH, 0);
    write(rig, sync + 3 * FRAME + 12, REG_TOD_TENTH, 0);
    return sync + 3 * FRAME;
  },
  hzsync4(rig, sync) {
    write(rig, Math.max(rig.clock.cycle, sync - FRAME + 54), REG_CRA, CRA_TOD_50);
    write(rig, sync + 4, REG_TOD_HOUR, 0);
    write(rig, sync + 16, REG_TOD_TENTH, 0);
    write(rig, sync + 3 * FRAME + 4, REG_CRA, 0);
    return sync + 3 * FRAME;
  },
  hzsync5(rig, sync) {
    write(rig, sync + 4, REG_TOD_HOUR, 0);
    write(rig, sync + 8, REG_TOD_TENTH, 0);
    write(rig, sync + 12, REG_TOD_HOUR, 0);
    write(rig, sync + 3 * FRAME + 4, REG_TOD_TENTH, 0);
    return sync + 3 * FRAME;
  },
  hzsync6(rig, sync) {
    write(rig, sync + 8, REG_CRA, 0);
    write(rig, sync + 12, REG_TOD_HOUR, 0);
    write(rig, sync + 24, REG_TOD_TENTH, 0);
    write(rig, sync + 5 * FRAME + 6, REG_CRA, CRA_TOD_50);
    return sync + 5 * FRAME;
  },
};

/**
 * The frames each of the PASSES passes of `program` counts, the program moved `shift` cycles against the mains from
 * the cycles measured on the machine.
 */
function replay(program: Program, shift = 0): number[] {
  const rig = createCia();
  let sync = MEASURED_SYNC[program] + shift;
  if (waits(program)) sync = prologue(rig, program, shift);
  else if (program !== 'hzsync6') write(rig, MEASURED_CRA[program] + shift, REG_CRA, CRA_TOD_50);
  const counts: number[] = [];
  for (let pass = 0; pass < PASSES; pass++) {
    const from = PASS[program]!(rig, sync);
    const frames = framesToChange(rig, from);
    counts.push(frames);
    sync = from + (frames + 1) * FRAME;
  }
  return counts;
}

/** How many of `counts` each value takes, as `{ value: passes }`. */
function tally(counts: number[]): Record<number, number> {
  const passes: Record<number, number> = {};
  for (const count of counts) passes[count] = (passes[count] ?? 0) + 1;
  return passes;
}

/** The passes of hzsync6 that count neither 6 nor 7 frames, its first `sync` `shift` cycles from the measured one. */
function hzsync6Failures(shift: number): number {
  const passes = tally(replay('hzsync6', shift));
  return PASSES - (passes[6] ?? 0) - (passes[7] ?? 0);
}

describe("VICE's hzsync programs, replayed on the time of day", () => {
  it('holds the first sync of each program measured on the machine', () => {
    expect(MEASURED_SYNC).toEqual({
      hzsync0: 2256921,
      hzsync1: 2256925,
      hzsync2: 2335550,
      hzsync3: 2355200,
      hzsync4: 2355206,
      hzsync5: 2374862,
      hzsync6: 2256923,
    });
  });

  it.each<Waiting>(['hzsync2', 'hzsync3', 'hzsync4', 'hzsync5'])(
    '%s reaches its measured first sync from its measured start and the wait for the first tenth',
    (program) => {
      expect(prologue(createCia(), program, 0)).toBe(MEASURED_SYNC[program]);
    },
  );

  it.each<[Program, Record<number, number>]>([
    ['hzsync0', { 5: 252, 6: 4 }],
    ['hzsync1', { 1: 252, 2: 4 }],
    ['hzsync2', { 5: 253, 6: 3 }],
    ['hzsync3', { 1: 252, 2: 4 }],
    ['hzsync4', { 3: 252, 4: 4 }],
    ['hzsync5', { 5: 253, 6: 3 }],
  ])("%s counts only the frames it accepts at the machine's phase", (program, passes) => {
    expect(tally(replay(program))).toEqual(passes);
  });

  it("hzsync6 counts 6 or 7 frames in all but two passes at the machine's phase, and lets five pass", () => {
    expect(tally(replay('hzsync6'))).toEqual({ 1: 2, 6: 250, 7: 4 });
    expect(hzsync6Failures(0)).toBeLessThanOrEqual(HZSYNC6_TOLERATED);
  });

  it('hzsync6 passes with its first sync 143 cycles earlier to 153 later than measured, and fails next to them', {
    timeout: HZSYNC6_SWEEP_TIMEOUT,
  }, () => {
    const failures: number[] = [];
    for (let shift = -HZSYNC6_CYCLES_EARLIER; shift <= HZSYNC6_CYCLES_LATER; shift++) {
      failures.push(hzsync6Failures(shift));
    }
    expect(Math.max(...failures)).toBe(HZSYNC6_TOLERATED);
    expect(hzsync6Failures(-HZSYNC6_CYCLES_EARLIER - 1)).toBe(7);
    expect(hzsync6Failures(HZSYNC6_CYCLES_LATER + 1)).toBe(6);
  });

  it('hzsync6 passes with its first sync 7 frames earlier to 3 later than measured, and fails next to them', () => {
    const failures: number[] = [];
    for (let frames = -HZSYNC6_FRAMES_EARLIER; frames <= HZSYNC6_FRAMES_LATER; frames++) {
      failures.push(hzsync6Failures(frames * FRAME));
    }
    expect(Math.max(...failures)).toBe(HZSYNC6_TOLERATED);
    expect(hzsync6Failures(-(HZSYNC6_FRAMES_EARLIER + 1) * FRAME)).toBe(6);
    expect(hzsync6Failures((HZSYNC6_FRAMES_LATER + 1) * FRAME)).toBe(6);
  });

  it.each<[Program, number[]]>([
    ['hzsync0', [5, 6]],
    ['hzsync2', [5, 6]],
    ['hzsync4', [3, 4]],
    ['hzsync5', [5, 6]],
  ])(
    '%s counts only the frames it accepts at every phase of the mains',
    { timeout: EVERY_PHASE_TIMEOUT },
    (program, accepted) => {
      for (let shift = 0; shift < TOD_PULSE; shift += 199) {
        const counts = replay(program, shift);
        expect(counts.filter((count) => !accepted.includes(count))).toEqual([]);
      }
    },
  );

  it.each<Program>(['hzsync1', 'hzsync3'])(
    '%s counts 1 or 2 frames in every pass after its first at every phase',
    { timeout: EVERY_PHASE_TIMEOUT },
    (program) => {
      for (let shift = 0; shift < TOD_PULSE; shift += 199) {
        const counts = replay(program, shift).slice(1);
        expect(counts.filter((count) => count !== 1 && count !== 2)).toEqual([]);
      }
    },
  );
});
