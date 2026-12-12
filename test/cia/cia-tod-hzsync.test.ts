// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Replays what VICE's CIA/tod/hzsync0.prg to hzsync6.prg do to CIA 2's time of day, without the machine: each write
// and read of a pass at the cycle the program makes it, counted from the return of its `sync` routine in raster line
// $100, and the frames it counts until the tenths change (docs/references/vice-cia-tod.md, "The hzsync programs").

import { describe, expect, it } from 'vitest';
import { CRA_TOD_50, REG_CRA, REG_TOD_HOUR, REG_TOD_TENTH, TOD_PULSE } from '../../packages/core/src/cia/cia.ts';
import { VIC_GEOMETRY } from '../../packages/core/src/lookups/vic-cycles.ts';
import { SLOT_TOD1 } from '../../packages/core/src/state/layout.ts';
import { type CiaRig, createCia } from './helpers.ts';

const LINE = VIC_GEOMETRY['6569'].cyclesPerLine; // the PAL machine's cycles a raster line
const FRAME = VIC_GEOMETRY['6569'].lines * LINE; // its cycles a frame
const PASSES = 256; // each program runs this many passes
const SYNC_LINE = 0x100; // `sync` returns in this raster line
// The measured returns of the first `sync` of hzsync0, hzsync1 and hzsync6 on the whole machine with Commodore's ROMs
// come in frame 114, from this cycle on, and the replay models those of hzsync2 to hzsync5 from the same frame
// (docs/references/vice-cia-tod.md, "The hzsync programs").
const SYNC_BASE = 114 * FRAME + SYNC_LINE * LINE;
// The measured return of the first `sync` of the programs that start their first pass from it.
const MEASURED_SYNC = { hzsync0: SYNC_BASE + 9, hzsync1: SYNC_BASE + 13, hzsync6: SYNC_BASE + 11 };
// The first `sync` the replay gives hzsync2 to hzsync5, which wait for the first tenth before their first pass, and
// the sweeps of the mains' phase: within the 8 to 14 cycles after SYNC_BASE of the seven measured returns.
const FIRST_SYNC = SYNC_BASE + 10;
const PROLOGUE = 9000; // hzsync2 to hzsync5 start the clock this many cycles before FIRST_SYNC
const POLL = 7; // the cycles of one turn of the loop that waits for the first tenth
const HZSYNC6_TOLERATED = 5; // the results outside its range that hzsync6 lets pass
// hzsync6's margin: how far its first `sync` moves from the measured cycle, by cycles and by whole frames, and still
// leaves no more than HZSYNC6_TOLERATED results outside its range (ADR-1030 in docs/decisions/, decision 1).
const HZSYNC6_CYCLES_EARLIER = 143;
const HZSYNC6_CYCLES_LATER = 153;
const HZSYNC6_FRAMES_EARLIER = 7;
const HZSYNC6_FRAMES_LATER = 3;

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

/** hzsync2 to hzsync5 before their first pass: 50 Hz, a start, a wait for the first tenth; the first `sync` after. */
function prologue(rig: CiaRig, firstSync: number): number {
  const start = firstSync - PROLOGUE;
  write(rig, start - 6, REG_CRA, CRA_TOD_50);
  write(rig, start, REG_TOD_TENTH, 0);
  let cycle = start + 4;
  while (tenths(rig, cycle) === 0) cycle += POLL;
  let sync = firstSync;
  while (sync < cycle) sync += FRAME;
  return sync;
}

type Pass = (rig: CiaRig, sync: number) => number;

/** One pass of each program from the `sync` it starts with: its writes, then the `sync` that `wait4change` counts from. */
const PASS: Record<string, Pass> = {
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

const WITH_PROLOGUE = ['hzsync2', 'hzsync3', 'hzsync4', 'hzsync5'];

/** The frames each of the PASSES passes of `program` counts, its first `sync` returning in `firstSync`. */
function replay(program: string, firstSync: number): number[] {
  const rig = createCia();
  let sync = firstSync;
  if (WITH_PROLOGUE.includes(program)) sync = prologue(rig, firstSync);
  else if (program !== 'hzsync6') write(rig, firstSync - PROLOGUE, REG_CRA, CRA_TOD_50);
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

/** The passes of hzsync6 that count neither 6 nor 7 frames, its first `sync` returning in `firstSync`. */
function hzsync6Failures(firstSync: number): number {
  const passes = tally(replay('hzsync6', firstSync));
  return PASSES - (passes[6] ?? 0) - (passes[7] ?? 0);
}

describe("VICE's hzsync programs, replayed on the time of day", () => {
  it('starts hzsync0, hzsync1 and hzsync6 in the cycles measured on the machine', () => {
    expect(MEASURED_SYNC).toEqual({ hzsync0: 2256921, hzsync1: 2256925, hzsync6: 2256923 });
  });

  it.each([
    ['hzsync0', MEASURED_SYNC.hzsync0, { 5: 252, 6: 4 }],
    ['hzsync1', MEASURED_SYNC.hzsync1, { 1: 252, 2: 4 }],
    ['hzsync2', FIRST_SYNC, { 5: 254, 6: 2 }],
    ['hzsync3', FIRST_SYNC, { 1: 252, 2: 4 }],
    ['hzsync4', FIRST_SYNC, { 3: 252, 4: 4 }],
    ['hzsync5', FIRST_SYNC, { 5: 254, 6: 2 }],
  ])("%s counts only the frames it accepts at the machine's phase", (program, firstSync, passes) => {
    expect(tally(replay(program, firstSync))).toEqual(passes);
  });

  it("hzsync6 counts 6 or 7 frames in all but two passes at the machine's phase, and lets five pass", () => {
    expect(tally(replay('hzsync6', MEASURED_SYNC.hzsync6))).toEqual({ 1: 2, 6: 250, 7: 4 });
    expect(hzsync6Failures(MEASURED_SYNC.hzsync6)).toBeLessThanOrEqual(HZSYNC6_TOLERATED);
  });

  it('hzsync6 passes with its first sync 143 cycles earlier to 153 later than measured, and fails next to them', () => {
    const failures: number[] = [];
    for (let shift = -HZSYNC6_CYCLES_EARLIER; shift <= HZSYNC6_CYCLES_LATER; shift++) {
      failures.push(hzsync6Failures(MEASURED_SYNC.hzsync6 + shift));
    }
    expect(Math.max(...failures)).toBe(HZSYNC6_TOLERATED);
    expect(hzsync6Failures(MEASURED_SYNC.hzsync6 - HZSYNC6_CYCLES_EARLIER - 1)).toBe(7);
    expect(hzsync6Failures(MEASURED_SYNC.hzsync6 + HZSYNC6_CYCLES_LATER + 1)).toBe(6);
  });

  it('hzsync6 passes with its first sync 7 frames earlier to 3 later than measured, and fails next to them', () => {
    const failures: number[] = [];
    for (let frames = -HZSYNC6_FRAMES_EARLIER; frames <= HZSYNC6_FRAMES_LATER; frames++) {
      failures.push(hzsync6Failures(MEASURED_SYNC.hzsync6 + frames * FRAME));
    }
    expect(Math.max(...failures)).toBe(HZSYNC6_TOLERATED);
    expect(hzsync6Failures(MEASURED_SYNC.hzsync6 - (HZSYNC6_FRAMES_EARLIER + 1) * FRAME)).toBe(6);
    expect(hzsync6Failures(MEASURED_SYNC.hzsync6 + (HZSYNC6_FRAMES_LATER + 1) * FRAME)).toBe(6);
  });

  it.each([
    ['hzsync0', [5, 6]],
    ['hzsync2', [5, 6]],
    ['hzsync4', [3, 4]],
    ['hzsync5', [5, 6]],
  ])('%s counts only the frames it accepts at every phase of the mains', (program, accepted) => {
    for (let shift = 0; shift < TOD_PULSE; shift += 199) {
      const counts = replay(program, FIRST_SYNC + shift);
      expect(counts.filter((count) => !accepted.includes(count))).toEqual([]);
    }
  });

  it.each(['hzsync1', 'hzsync3'])('%s counts 1 or 2 frames in every pass after its first at every phase', (program) => {
    for (let shift = 0; shift < TOD_PULSE; shift += 199) {
      const counts = replay(program, FIRST_SYNC + shift).slice(1);
      expect(counts.filter((count) => count !== 1 && count !== 2)).toEqual([]);
    }
  });
});
