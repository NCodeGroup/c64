// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { MAGIC } from '../../docs/lookups/opcodes.ts';
import { frameText } from '../../packages/core/src/headless/c64-frame.ts';
import {
  HeadlessC64,
  NO_FRAME,
  traceC64Start,
  traceC64StartFrame,
} from '../../packages/core/src/headless/c64-headless.ts';
import { parseC64StartState } from '../../packages/core/src/headless/c64-start-state.ts';
import type { PreparedC64Start } from '../../packages/core/src/headless/c64-start-state.ts';
import { C64TraceWriter } from '../../packages/core/src/headless/c64-trace-writer.ts';
import { ORACLE_MAGIC } from '../../packages/core/src/headless/cpu-machine.ts';
import { STOP_BUDGET, STOP_FRAME, STOP_JAM } from '../../packages/core/src/machine.ts';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { readOpenRoms } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA } from '../cpu/harte-runner.ts';
import { CYCLES_PER_FRAME } from '../machine-helpers.ts';
import { OPEN_ROMS_FETCHED } from '../roms.ts';

const SKIP = !OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA;

// The minimum that starts a program on the Open ROMs: `CBM80` at $8004 and the program's address at $8000.
const CARTRIDGE_HEADER = [0x09, 0x80, 0x09, 0x80, 0xc3, 0xc2, 0xcd, 0x38, 0x30];
const PROGRAM = 0x8009;

interface StateOptions {
  program?: number[];
  ram?: Record<string, unknown>;
  events?: Record<string, unknown>[];
  cycles?: number;
}

function prepare(options: StateOptions): PreparedC64Start {
  const state = {
    v: 1,
    scope: 'c64',
    model: '6569',
    roms: 'open-roms',
    columns: ['bus', 'cpu', 'vic', 'cia1', 'cia2', 'port'],
    ram: options.ram,
    inject: [{ cycle: 0, address: 0x8000, bytes: [...CARTRIDGE_HEADER, ...(options.program ?? [0x4c, 0x09, 0x80])] }],
    events: options.events,
    stop: { cycles: options.cycles ?? 1000 },
  };
  return parseC64StartState(JSON.stringify(state), () => {
    throw new Error('no files');
  });
}

function started(options: StateOptions): { machine: HeadlessC64; lines: () => string[] } {
  const texts: string[] = [];
  const writer = new C64TraceWriter({ write: (text) => texts.push(text) });
  const machine = new HeadlessC64(prepare(options), readOpenRoms(), writer);
  return {
    machine,
    lines: () => {
      writer.end();
      return texts.join('').trimEnd().split('\n');
    },
  };
}

describe('HeadlessC64', () => {
  it.skipIf(SKIP)("runs ANE and LXA with the oracle's constant, as every comparison does (ADR-1021 item 3)", () => {
    const { machine } = started({});
    expect(ORACLE_MAGIC).toBe(MAGIC.oracle);
    expect([machine.cpu.aneMagic, machine.cpu.lxaMagic]).toEqual([MAGIC.oracle, MAGIC.oracle]);
  });

  it.skipIf(SKIP)('has an injection of cycle 0 in RAM when cycle 0 is traced', () => {
    const { machine, lines } = started({});
    expect(machine.runTo(1)).toBe(STOP_FRAME | STOP_BUDGET);
    expect(lines()).toHaveLength(1);
    expect(lines()[0]).toMatch(/^0 b r fffc e2 00 v 138 01 /);
    expect([...machine.bus.ram.subarray(0x8000, 0x8000 + CARTRIDGE_HEADER.length)]).toEqual(CARTRIDGE_HEADER);
    expect([...machine.bus.ram.subarray(PROGRAM, PROGRAM + 3)]).toEqual([0x4c, 0x09, 0x80]);
  });

  it.skipIf(SKIP)('has the ram pattern in RAM at cycle 0, outside the injected bytes', () => {
    const { machine } = started({ ram: { pattern: 'blocks', period: 2, first: 0xaa, second: 0x55 } });
    machine.runTo(1);
    expect([machine.bus.ram[0x2000], machine.bus.ram[0x2001], machine.bus.ram[0x8100]]).toEqual([0xaa, 0x55, 0xaa]);
    expect([...machine.bus.ram.subarray(0x8000, 0x8000 + CARTRIDGE_HEADER.length)]).toEqual(CARTRIDGE_HEADER);
  });

  it.skipIf(SKIP)('latches a keys event before any chip steps in its cycle', () => {
    // SEI; LDA #$FF; STA $DC02; LDA #$FD; STA $DC00; LDA $DC01; STA $0200; JMP *.
    const program = [
      0x78, 0xa9, 0xff, 0x8d, 0x02, 0xdc, 0xa9, 0xfd, 0x8d, 0x00, 0xdc, 0xad, 0x01, 0xdc, 0x8d, 0x00, 0x02, 0x4c, 0x1a,
      0x80,
    ];
    const { machine } = started({
      program,
      events: [{ cycle: 100, type: 'keys', words: [1 << 10, 0, 0] }],
    });
    machine.runTo(500);
    expect(machine.bus.ram[0x0200]).toBe(0xfb);
  });

  it.skipIf(SKIP)('writes five x lines, then the vector reads, after a reset event', () => {
    const { machine, lines } = started({ events: [{ cycle: 50, type: 'reset' }] });
    machine.runTo(60);
    const all = lines();
    expect(all).toHaveLength(60);
    expect(all[49]).not.toMatch(/^49 b x /);
    for (let c = 50; c < 55; c++) expect(all[c]).toMatch(new RegExp(`^${c} b x ---- -- `));
    expect(all[55]).toMatch(/^55 b r fffc e2 /);
    expect(all[56]).toMatch(/^56 b r fffd fc /);
  });

  it.skipIf(SKIP)('runs a JAM opcode to the end of the run, with a j line in every cycle from the next one', () => {
    const texts: string[] = [];
    const stop = traceC64Start(
      prepare({ program: [0x02] }),
      readOpenRoms(),
      'abc',
      { write: (t) => texts.push(t) },
      300,
    );
    expect(stop & STOP_JAM).toBe(STOP_JAM);
    const all = texts.join('').trimEnd().split('\n');
    expect(all[0]).toMatch(/^#ncode-c64-trace \{.*"start":"abc"\}$/);
    const lines = all.slice(1);
    expect(lines).toHaveLength(300);
    expect(lines[111]).toMatch(/^111 b s 8009 02 /);
    for (let c = 112; c < 300; c++) expect(lines[c]).toMatch(new RegExp(`^${c} b j ffff -- `));
  });
});

// INC $D020; JMP $8009: the border colour changes every pass, so each frame differs from the one before it.
const BORDER_LOOP = [0xee, 0x20, 0xd0, 0x4c, 0x09, 0x80];
const TWO_FRAMES = 2 * CYCLES_PER_FRAME;
const PAST_TWO_FRAMES = TWO_FRAMES + 10_000;
/**
 * Room for each test that runs BORDER_LOOP through traceC64StartFrame and again through frameAfter or traceC64Start,
 * for TWO_FRAMES or PAST_TWO_FRAMES cycles each time, while a full run loads the machine. A conservative bound, not a
 * measurement: see the test-timeout convention in AGENTS.md.
 */
const TWO_FRAMES_TIMEOUT = 30_000;

function framed(cycles: number): { stop: number; frame: string; text: string } {
  const texts: string[] = [];
  const result = traceC64StartFrame(prepare({ program: BORDER_LOOP, cycles }), readOpenRoms(), 'abc', {
    write: (text) => texts.push(text),
  });
  return { ...result, text: texts.join('') };
}

function frameAfter(cycles: number): string {
  const { machine } = started({ program: BORDER_LOOP, cycles });
  machine.runTo(cycles);
  return frameText(machine.vic);
}

describe('traceC64StartFrame', () => {
  it.skipIf(SKIP)(
    "returns the frame as it stands after the run's last whole frame",
    { timeout: TWO_FRAMES_TIMEOUT },
    () => {
      expect(framed(PAST_TWO_FRAMES).frame).toBe(frameAfter(TWO_FRAMES));
    },
  );

  it.skipIf(SKIP)(
    'returns another frame than the one that stands at a stop inside a frame',
    { timeout: TWO_FRAMES_TIMEOUT },
    () => {
      expect(framed(PAST_TWO_FRAMES).frame).not.toBe(frameAfter(PAST_TWO_FRAMES));
    },
  );

  it.skipIf(SKIP)(
    "returns the frame at the stop when the stop is a frame's last cycle",
    { timeout: TWO_FRAMES_TIMEOUT },
    () => {
      expect(framed(TWO_FRAMES).frame).toBe(frameAfter(TWO_FRAMES));
    },
  );

  it.skipIf(SKIP)('writes the trace traceC64Start writes', { timeout: TWO_FRAMES_TIMEOUT }, () => {
    const texts: string[] = [];
    traceC64Start(prepare({ program: BORDER_LOOP, cycles: PAST_TWO_FRAMES }), readOpenRoms(), 'abc', {
      write: (text) => texts.push(text),
    });
    expect(framed(PAST_TWO_FRAMES).text).toBe(texts.join(''));
  });

  it.skipIf(SKIP)('returns the stop bits of the end of the run', () => {
    expect(framed(PAST_TWO_FRAMES).stop).toBe(STOP_BUDGET);
  });

  it.skipIf(SKIP)('refuses a run that ends before its first frame is complete', () => {
    expect(NO_FRAME).toBe('the run ends before its first frame is complete');
    expect(() => framed(CYCLES_PER_FRAME - 1)).toThrow(NO_FRAME);
  });

  it.skipIf(SKIP)('writes nothing for a run it refuses', () => {
    const texts: string[] = [];
    const refused = prepare({ program: BORDER_LOOP, cycles: CYCLES_PER_FRAME - 1 });
    expect(() => traceC64StartFrame(refused, readOpenRoms(), 'abc', { write: (text) => texts.push(text) })).toThrow(
      NO_FRAME,
    );
    expect(texts).toEqual([]);
  });
});
