// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FRAME_WINDOW } from '../../packages/core/src/headless/c64-frame.ts';
import { traceC64Start, traceC64StartFrame } from '../../packages/core/src/headless/c64-headless.ts';
import { parseC64StartState } from '../../packages/core/src/headless/c64-start-state.ts';
import { COLUMN_OF_X0 } from '../../packages/core/src/protocol/video.ts';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { readOpenRoms } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA } from '../cpu/harte-runner.ts';
import { OPEN_ROMS_FETCHED } from '../roms.ts';

const TRACE = fileURLToPath(new URL('../trace/', import.meta.url));
const CI = fileURLToPath(new URL('../../.github/workflows/ci.yml', import.meta.url));
const C64_START = /^c64-.*\.start\.json$/; // a start state of scope c64 in TRACE
const SECOND_FRAME_END = 39_312; // the cycles of two frames of 312 lines of 63 cycles
const FIFTH_FRAME_END = 98_280; // the cycles of five frames of 312 lines of 63 cycles
/**
 * Room for each test that traces a start state through linesOf for 48,629 cycles or more, as far as c64-keys's
 * 610,211, writing a line for every cycle, while a full run loads the machine. A conservative bound, not a measurement:
 * see the test-timeout convention in AGENTS.md.
 */
const TRACE_TIMEOUT = 60_000;
/**
 * Room for each test that runs a start state through traceC64StartFrame to read a frame, for as many as the 300,000
 * cycles of c64-vic-side-border's whole run, while a full run loads the machine. A conservative bound, not a
 * measurement: see the test-timeout convention in AGENTS.md.
 */
const FRAME_TIMEOUT = 30_000;

/** The bytes of `test/trace/<path>`, a file a start state there names: the loader `parseC64StartState` takes. */
function loadTrace(path: string): Uint8Array {
  return new Uint8Array(readFileSync(resolve(TRACE, path)));
}

// The words the oracle comment in CI spells a count with: ONES[n] for n below 20, else TENS[n / 10], a hyphen and ONES.
const ONES = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

/** `count`, 0 to 99, in words, such as 'seventeen' or 'twenty-one'. */
function countWord(count: number): string {
  if (count < ONES.length) return ONES[count]!;
  const tens = TENS[Math.floor(count / 10)]!;
  return count % 10 === 0 ? tens : `${tens}-${ONES[count % 10]}`;
}

/** The lines after the header of `test/trace/<name>.start.json`, run for `cycles` cycles on the Open ROMs. */
function linesOf(name: string, cycles: number): string[] {
  const bytes = readFileSync(resolve(TRACE, `${name}.start.json`));
  const hash = createHash('sha256').update(bytes).digest('hex');
  const start = parseC64StartState(bytes.toString('utf8'), loadTrace);
  const texts: string[] = [];
  traceC64Start(start, readOpenRoms(), hash, { write: (text) => texts.push(text) }, cycles);
  const pieces = texts.join('').split('\n');
  pieces.pop();
  return pieces.slice(1);
}

// Each expected line is the oracle's: the line VirtualC64's runner writes at that index for
// test/trace/<name>.start.json (.cache/oracle/build/bin/oracle --start test/trace/<name>.start.json), and
// node tools/trace-compare.mjs test/trace/<name>.start.json --require-oracle, which CI's job Oracle runs, holds the
// core's whole trace equal to it.
describe.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA)('the start states on the Open ROMs', () => {
  it('c64-boot starts at the reset vector in cycle 0', () => {
    expect(linesOf('c64-boot', 3)).toEqual([
      '0 b r fffc e2 00 v 138 01 70 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 00 17',
      '1 b r fffd fc 00 v 000 02 71 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 00 17',
      '2 b s fce2 78 00 c fce2 00 00 00 fd 34 v 000 03 71 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 00 17',
    ]);
  });

  it('c64-reset runs the five reset cycles and both vector reads over the VIC-II', { timeout: TRACE_TIMEOUT }, () => {
    const lines = linesOf('c64-reset', 606_466);
    for (let i = 0; i < 5; i++) {
      const cycle = 606_457 + i;
      expect(lines[cycle]!.startsWith(`${cycle} b x ---- -- 00 v 10a ${14 + i} `)).toBe(true);
    }
    expect(lines[606_462]).toBe('606462 b r fffc e2 00 v 10a 19 71 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 00 17');
    expect(lines[606_464]).toBe(
      '606464 b s fce2 78 00 c fce2 00 00 08 f6 36 v 10a 1b 71 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 00 17',
    );
  });

  it('c64-vic-raster-irq raises and acknowledges the raster interrupt, with the VIC-II holding the bus', () => {
    const lines = linesOf('c64-vic-raster-irq', 4_000);
    expect(lines[138]).toBe('138 b w d01a 01 00 v 002 0d f1 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 2f 35');
    expect(lines[158]).toBe('158 b w d019 f1 01 v 002 21 70 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 2f 35');
    expect(lines[159]).toBe('159 b w d019 f2 00 v 002 22 70 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 2f 35');
    expect(lines.some((line) => /^\d+ b h [0-9a-f]{4} -- 0[cd] /.test(line))).toBe(true);
  });

  it('c64-vic-compare-312 writes $D012 in cycle 63 of line 311', { timeout: TRACE_TIMEOUT }, () => {
    const lines = linesOf('c64-vic-compare-312', 78_626);
    expect(lines[78_623]).toBe('78623 b w d012 38 00 v 137 3f 71 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 2f 35');
  });

  it('c64-vic-lightpen latches LPX and LPY in the step after the write that pulls PB4 low', () => {
    const lines = linesOf('c64-vic-lightpen', 140);
    expect(lines[128]).toBe('128 b w dc01 00 00 v 002 03 71 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 00 17');
    expect(lines[129]).toBe(
      '129 b s 8017 ad 00 c 8017 00 00 00 ff 37 v 002 04 79 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 00 17',
    );
    expect(lines[132]).toBe('132 b r d013 d6 00 v 002 07 79 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 00 17');
    expect(lines[136]).toBe('136 b r d014 02 00 v 002 0b 79 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 00 17');
  });

  it('c64-vic-bmm-charrom fetches the mixed g-access byte from the open bus after the write that sets BMM', () => {
    const lines = linesOf('c64-vic-bmm-charrom', 9_917);
    expect(lines[9_915]).toBe('9915 b w d011 3b 00 v 09d 19 71 1 ffff ffff 00 00 00 2 d9d0 ffff 00 81 08 p 2f 37');
    // $60, RTS: the Open ROMs' character generator at $062, row 2 of character $0C, which the mixed address reads.
    expect(lines[9_916]).toBe(
      '9916 b s de00 60 00 c de00 3b 00 00 fd 37 v 09d 1a 71 1 ffff ffff 00 00 00 2 d9cf ffff 00 81 08 p 2f 37',
    );
  });

  it('c64-vic-sprite-dma holds the CPU for sprite 0 after a bad line, and for sprite 7 after a crunch', () => {
    const lines = linesOf('c64-vic-sprite-dma', 6_627);
    const tail = '1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 2f 35';
    // Line $33 is a bad line and that of sprite 0's Y: the VIC-II holds the bus to cycle 59.
    expect(lines[3_271]).toBe(`3271 b h 802b -- 0c v 033 3b 71 ${tail}`);
    expect(lines[3_272]).toBe(`3272 b s 802b a9 00 c 802b 00 ff 00 ff 37 v 033 3c 71 ${tail}`);
    // Both collision registers read 0.
    expect(lines[3_287]).toBe(`3287 b r d01e 00 00 v 034 0c 71 ${tail}`);
    expect(lines[3_291]).toBe(`3291 b r d01f 00 00 v 034 10 71 ${tail}`);
    // The write of cycle 15 of line $68 crunches sprite 7's MCBASE, so its DMA holds the CPU in line $69.
    expect(lines[6_566]).toBe(`6566 b w d017 00 00 v 068 0f 71 ${tail}`);
    expect(lines[6_624]).toBe(`6624 b h 8031 -- 0c v 069 0a 71 ${tail}`);
  });

  // Line 59 of the second frame, which the first loop leaves as the program's table sets it: white (1) sprite 0 from
  // X 100, in front of the text's black (0) and purple (4) foreground, and light red (a) sprite 3 behind it from X 200.
  it('c64-vic-sprite-pixels shows a sprite in front of the text and one behind it in its second frame', {
    timeout: FRAME_TIMEOUT,
  }, () => {
    const text = readFileSync(resolve(TRACE, 'c64-vic-sprite-pixels.start.json'), 'utf8');
    const start = { ...parseC64StartState(text, loadTrace), stopCycles: SECOND_FRAME_END };
    const { frame } = traceC64StartFrame(start, readOpenRoms(), '', { write: () => {} });
    const runs = frame.split('\n')[1 + 59 - FRAME_WINDOW.top]!.trim().split(' ');
    const row = runs.map((run) => run[0]!.repeat(Number(run.slice(2)))).join('');
    const from = (x: number, count: number) => row.slice(x + COLUMN_OF_X0 - FRAME_WINDOW.left).slice(0, count);
    expect([from(100, 48), from(200, 24)]).toEqual([
      '1144006611440066bb440011114411111144006611440066',
      '0066ab44006aab440066ab44',
    ]);
  });

  // Line 153 of the fifth frame: a write of $D016 in cycle 43 sets MCM, so the step of cycle 44 draws its first four
  // pixels in standard text mode, the colour nibble's grey (c) on the background's blue (6), and from the fifth in
  // multicolour text mode's colours, whose pairing follows from the eighth: a set bit shows as the pair 10, $D023's
  // black (0).
  it('c64-vic-mcm-split shows the colours of a write that sets MCM from the fifth pixel of the next step', {
    timeout: FRAME_TIMEOUT,
  }, () => {
    const text = readFileSync(resolve(TRACE, 'c64-vic-mcm-split.start.json'), 'utf8');
    const start = { ...parseC64StartState(text, loadTrace), stopCycles: FIFTH_FRAME_END };
    const { frame } = traceC64StartFrame(start, readOpenRoms(), '', { write: () => {} });
    const runs = frame.split('\n')[1 + 153 - FRAME_WINDOW.top]!.trim().split(' ');
    const row = runs.map((run) => run[0]!.repeat(Number(run.slice(2)))).join('');
    expect(row.slice(232 + COLUMN_OF_X0 - FRAME_WINDOW.left).slice(0, 8)).toBe('666c0000');
  });

  it('c64-cia1-timer-irq reads $DC0D in the handler of CIA 1', () => {
    const lines = linesOf('c64-cia1-timer-irq', 300);
    expect(lines[226]).toBe('226 b r dc0d 81 01 v 003 26 71 1 0014 0002 80 01 41 2 ffff ffff 00 00 00 p 2f 35');
  });

  it('c64-cia2-timer-nmi reads $DD0D in the handler of CIA 2', () => {
    const lines = linesOf('c64-cia2-timer-nmi', 300);
    expect(lines[226]).toBe('226 b r dd0d 81 02 v 003 26 71 1 ffff ffff 00 00 00 2 0014 0002 80 01 41 p 2f 35');
  });

  it('c64-keys reads a key of each word of the matrix through $DC01', { timeout: TRACE_TIMEOUT }, () => {
    const lines = linesOf('c64-keys', 610_211);
    // lo: PA1, PB2
    expect(lines[511_233]!.startsWith('511233 b r dc01 fb ')).toBe(true);
    // hi: PA4, PB0, read when the scan drives PA4 alone low
    expect(lines[610_068]!.startsWith('610068 b w dc00 ef ')).toBe(true);
    expect(lines[610_076]!.startsWith('610076 b r dc01 fe ')).toBe(true);
    expect(lines[610_050]!.startsWith('610050 b r dc01 ff ')).toBe(true);
    expect(lines[610_210]!.startsWith('610210 b r dc01 ff ')).toBe(true);
  });

  it('c64-port-fade lets bit 5 of the port fade and then drives it again', { timeout: TRACE_TIMEOUT }, () => {
    const lines = linesOf('c64-port-fade', 350_127);
    expect(lines[350_124]!.endsWith(' p 2f f5')).toBe(true);
    expect(lines[350_125]!.endsWith(' p 2f 35')).toBe(true);
  });

  it('c64-jam stops the CPU on a JAM opcode', () => {
    const lines = linesOf('c64-jam', 114);
    expect(lines[111]!.startsWith('111 b s 8009 02 00 c 8009 c3 ')).toBe(true);
    expect(lines[112]!.startsWith('112 b j ffff -- 00 ')).toBe(true);
  });

  it('c64-cia1-tod reads the running time of day through its latch, before the first tenth', {
    timeout: TRACE_TIMEOUT,
  }, () => {
    const lines = linesOf('c64-cia1-tod', 90_000);
    expect(lines[200]).toBe('200 b w dc08 00 00 v 003 0c 71 1 ffff ffff 00 80 00 2 ffff ffff 00 00 00 p 2f 35');
    expect(lines[89_988]).toBe('89988 b r dc08 00 00 v 0b4 19 71 1 ffff ffff 00 80 00 2 ffff ffff 00 00 00 p 2f 35');
    expect(lines[89_999]).toBe('89999 b r dc0b 01 00 v 0b4 24 71 1 ffff ffff 00 80 00 2 ffff ffff 00 00 00 p 2f 35');
  });

  it('c64-cia2-tod starts the time of day and raises no alarm before the first tenth', {
    timeout: TRACE_TIMEOUT,
  }, () => {
    const lines = linesOf('c64-cia2-tod', 90_000);
    expect(lines[194]).toBe('194 b w dd08 00 00 v 003 06 71 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 2f 35');
    expect(lines[89_999]).toBe('89999 b w 0400 cf 00 v 0b4 24 71 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 2f 35');
  });

  it('c64-cia1-tod-alarm raises the IRQ of CIA 1 at each write of the time that meets the alarm', () => {
    const lines = linesOf('c64-cia1-tod-alarm', 400);
    const cia2 = '2 ffff ffff 00 00 00 p 2f 35';
    // 5 seconds meet the alarm, 01:00:05.0, on the clock the reset stopped; the handler reads the alarm's bit.
    expect(lines[178]).toBe(`178 b w dc09 05 00 v 002 35 71 1 ffff ffff 00 00 00 ${cia2}`);
    expect(lines[193]).toBe(`193 b r dc0d 84 01 v 003 05 71 1 ffff ffff 80 00 00 ${cia2}`);
    // After the handler: 5 again raises nothing, then 6 and 5 raise it a second time.
    expect(lines[224]).toBe(`224 b w dc09 05 00 v 003 24 71 1 ffff ffff 00 00 00 ${cia2}`);
    expect(lines[236]).toBe(`236 b w dc09 05 00 v 003 30 71 1 ffff ffff 00 00 00 ${cia2}`);
    expect(lines[251]).toBe(`251 b r dc0d 84 01 v 003 3f 71 1 ffff ffff 80 00 00 ${cia2}`);
    const reads = lines.filter((line) => line.includes(' b r dc0d ')).map((line) => line.split(' ')[0]);
    expect(reads).toEqual(['193', '251']);
  });

  it('c64-cia2-tod-alarm raises the NMI of CIA 2 at each write of the alarm that meets the time', () => {
    const lines = linesOf('c64-cia2-tod-alarm', 400);
    const cia1 = '1 ffff ffff 00 00 00';
    // Hours 1 make the alarm 01:00:00.0, the time the reset left; the handler reads the alarm's bit.
    expect(lines[158]).toBe(`158 b w dd0b 01 00 v 002 21 71 ${cia1} 2 ffff ffff 00 00 80 p 2f 35`);
    expect(lines[173]).toBe(`173 b r dd0d 84 02 v 002 30 71 ${cia1} 2 ffff ffff 80 00 80 p 2f 35`);
    // After the handler: hours 1 again raise nothing, then tenths 3 and 0 raise it a second time.
    expect(lines[204]).toBe(`204 b w dd0b 01 00 v 003 10 71 ${cia1} 2 ffff ffff 00 00 80 p 2f 35`);
    expect(lines[216]).toBe(`216 b w dd08 00 00 v 003 1c 71 ${cia1} 2 ffff ffff 00 00 80 p 2f 35`);
    expect(lines[231]).toBe(`231 b r dd0d 84 02 v 003 2b 71 ${cia1} 2 ffff ffff 80 00 80 p 2f 35`);
    const reads = lines.filter((line) => line.includes(' b r dd0d ')).map((line) => line.split(' ')[0]);
    expect(reads).toEqual(['173', '231']);
  });

  it('c64-cia1-sdr-switch raises the serial port’s flag three cycles after a switch to input cuts a byte short', () => {
    const lines = linesOf('c64-cia1-sdr-switch', 171);
    expect(lines[166]).toBe('166 b w dc0e 11 00 v 002 29 71 1 0002 ffff 01 01 00 2 ffff ffff 00 00 00 p 2f 35');
    // The oracle's line holds icr 01 here, and the skip vice-sdr-switch-flag of tools/oracle/skips.json masks it.
    expect(lines[169]).toBe('169 b r 8036 dc 00 v 002 2c 71 1 0003 ffff 09 01 00 2 ffff ffff 00 00 00 p 2f 35');
    expect(lines[170]).toBe('170 b r dc0d 09 00 v 002 2d 71 1 0002 ffff 00 01 00 2 ffff ffff 00 00 00 p 2f 35');
  });

  // The h lines' address and the read of $01FF are this CPU's: the oracle's lines there are `h ----` and
  // `n ---- --`, which the skip peddle-pla-stack-read masks (ADR-1026).
  it('c64-pla-held holds the dummy stack read of a PLA while BA is low and makes it in the cycle after', () => {
    const lines = linesOf('c64-pla-held', 6_294);
    const chips = '1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 00 17';
    expect(lines[6_246]).toBe(`6246 b s 800f 68 00 c 800f 00 00 00 ff 37 v 063 0a 71 ${chips}`);
    expect(lines[6_247]).toBe(`6247 b r 8010 48 00 v 063 0b 71 ${chips}`);
    expect(lines[6_248]).toBe(`6248 b h 01ff -- 04 v 063 0c 71 ${chips}`);
    expect(lines[6_290]).toBe(`6290 b h 01ff -- 0c v 063 36 71 ${chips}`);
    expect(lines[6_291]).toBe(`6291 b r 01ff fc 00 v 063 37 71 ${chips}`);
    expect(lines[6_292]).toBe(`6292 b r 0100 00 00 v 063 38 71 ${chips}`);
    expect(lines[6_293]).toBe(`6293 b s 8010 48 00 c 8010 00 00 00 00 37 v 063 39 71 ${chips}`);
  });

  // The loop at $8038 is CLI, SEI and JMP $8038; CIA 1's timer A pulls the IRQ every 41 cycles and CIA 2's the NMI
  // every 113, and the bad lines hold the CPU. The handlers are at $803D and $8041.
  it('c64-cli-sei-held takes an IRQ that is pending at a CLI a bad line holds right after the CLI', () => {
    const lines = linesOf('c64-cli-sei-held', 9_324);
    expect(lines[9_271]).toBe(
      '9271 b s 8038 58 01 c 8038 11 00 00 ff 35 v 093 0b 71 1 0026 ffff 81 01 00 2 0034 ffff 00 01 00 p 2f 35',
    );
    expect(lines[9_272]).toBe('9272 b h 8039 -- 05 v 093 0c 71 1 0025 ffff 81 01 00 2 0033 ffff 00 01 00 p 2f 35');
    expect(lines[9_314]).toBe('9314 b h 8039 -- 0d v 093 36 71 1 0024 ffff 81 01 00 2 0009 ffff 00 01 00 p 2f 35');
    expect(lines[9_315]).toBe('9315 b r 8039 78 01 v 093 37 71 1 0023 ffff 81 01 00 2 0008 ffff 00 01 00 p 2f 35');
    // The cycle after the CLI is the interrupt sequence's first, not the fetch of the SEI; it pushes P with I clear.
    expect(lines[9_316]).toBe('9316 b r 8039 78 01 v 093 38 71 1 0022 ffff 81 01 00 2 0007 ffff 00 01 00 p 2f 35');
    expect(lines[9_320]).toBe('9320 b w 01fd 21 01 v 093 3c 71 1 001e ffff 81 01 00 2 0003 ffff 00 01 00 p 2f 35');
    expect(lines[9_323]).toBe(
      '9323 b s 803d 2c 01 c 803d 11 00 00 fc 35 v 093 3f 71 1 001b ffff 81 01 00 2 0070 ffff 01 01 00 p 2f 35',
    );
  });

  it('c64-cli-sei-held takes an IRQ that is pending before a SEI a bad line holds after the SEI', () => {
    const lines = linesOf('c64-cli-sei-held', 5_796);
    expect(lines[5_743]).toBe(
      '5743 b s 8039 78 01 c 8039 11 00 00 ff 31 v 05b 0b 71 1 0028 ffff 81 01 00 2 004d ffff 00 01 00 p 2f 35',
    );
    expect(lines[5_744]).toBe('5744 b h 803a -- 05 v 05b 0c 71 1 0027 ffff 81 01 00 2 004c ffff 00 01 00 p 2f 35');
    expect(lines[5_786]).toBe('5786 b h 803a -- 0d v 05b 36 71 1 0026 ffff 81 01 00 2 0022 ffff 00 01 00 p 2f 35');
    expect(lines[5_787]).toBe('5787 b r 803a 4c 01 v 05b 37 71 1 0025 ffff 81 01 00 2 0021 ffff 00 01 00 p 2f 35');
    // The interrupt sequence follows the SEI and pushes P with I set.
    expect(lines[5_788]).toBe('5788 b r 803a 4c 01 v 05b 38 71 1 0024 ffff 81 01 00 2 0020 ffff 00 01 00 p 2f 35');
    expect(lines[5_792]).toBe('5792 b w 01fd 25 01 v 05b 3c 71 1 0020 ffff 81 01 00 2 001c ffff 00 01 00 p 2f 35');
    expect(lines[5_795]).toBe(
      '5795 b s 803d 2c 01 c 803d 11 00 00 fc 35 v 05b 3f 71 1 001d ffff 81 01 00 2 0019 ffff 00 01 00 p 2f 35',
    );
  });

  it('c64-cli-sei-held takes no IRQ that a SEI first sees while a bad line holds it after the SEI', {
    timeout: TRACE_TIMEOUT,
  }, () => {
    const lines = linesOf('c64-cli-sei-held', 48_629);
    expect(lines[48_583]).toBe(
      '48583 b s 8039 78 00 c 8039 11 00 00 ff 31 v 093 0b 71 1 0004 ffff 00 01 00 2 0040 ffff 00 01 00 p 2f 35',
    );
    expect(lines[48_584]).toBe('48584 b h 803a -- 04 v 093 0c 71 1 0003 ffff 00 01 00 2 003f ffff 00 01 00 p 2f 35');
    expect(lines[48_626]).toBe('48626 b h 803a -- 0d v 093 36 71 1 0002 ffff 81 01 00 2 0015 ffff 00 01 00 p 2f 35');
    expect(lines[48_627]).toBe('48627 b r 803a 4c 01 v 093 37 71 1 0001 ffff 81 01 00 2 0014 ffff 00 01 00 p 2f 35');
    // The cycle after the SEI fetches the JMP, with I set, while CIA 1 holds the IRQ line.
    expect(lines[48_628]).toBe(
      '48628 b s 803a 4c 01 c 803a 11 00 00 ff 35 v 093 38 71 1 0028 ffff 81 01 00 2 0013 ffff 00 01 00 p 2f 35',
    );
  });

  it('c64-cli-sei-held takes an NMI that a SEI first sees while a bad line holds it after the SEI', () => {
    const lines = linesOf('c64-cli-sei-held', 5_292);
    expect(lines[5_239]).toBe(
      '5239 b s 8039 78 00 c 8039 11 00 00 ff 31 v 053 0b 71 1 000b ffff 00 01 00 2 0010 ffff 00 01 00 p 2f 35',
    );
    expect(lines[5_240]).toBe('5240 b h 803a -- 04 v 053 0c 71 1 000a ffff 00 01 00 2 000f ffff 00 01 00 p 2f 35');
    expect(lines[5_282]).toBe('5282 b h 803a -- 0f v 053 36 71 1 0009 ffff 81 01 00 2 0056 ffff 81 01 00 p 2f 35');
    expect(lines[5_283]).toBe('5283 b r 803a 4c 03 v 053 37 71 1 0008 ffff 81 01 00 2 0055 ffff 81 01 00 p 2f 35');
    // The NMI sequence follows the SEI and fetches its handler at $8041.
    expect(lines[5_284]).toBe('5284 b r 803a 4c 03 v 053 38 71 1 0007 ffff 81 01 00 2 0054 ffff 81 01 00 p 2f 35');
    expect(lines[5_291]).toBe(
      '5291 b s 8041 2c 03 c 8041 11 00 00 fc 35 v 053 3f 71 1 0028 ffff 81 01 00 2 004d ffff 81 01 00 p 2f 35',
    );
  });

  it('c64-reset-ba holds the reset sequence while BA is low, before the vector read and in each vector read', () => {
    const lines = linesOf('c64-reset-ba', 5_285);
    const chips = '1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 00 17';
    // A reset while BA is low: every cycle is an x line until the fifth step has run.
    expect(lines[3_225]).toBe('3225 b h ---- -- 04 v 033 0d 70 1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 2f 35');
    expect(lines[3_226]).toBe(`3226 b x ---- -- 04 v 033 0e 70 ${chips}`);
    expect(lines[3_266]).toBe(`3266 b x ---- -- 0c v 033 36 70 ${chips}`);
    expect(lines[3_271]).toBe(`3271 b x ---- -- 00 v 033 3b 70 ${chips}`);
    expect(lines[3_272]).toBe(`3272 b r fffc e2 00 v 033 3c 70 ${chips}`);
    expect(lines[3_274]).toBe(`3274 b s fce2 78 00 c fce2 35 00 00 fc b5 v 033 3e 70 ${chips}`);
    // BA falls in the cycle of the read of $FFFC.
    expect(lines[4_231]).toBe(`4231 b x ---- -- 00 v 043 0b 70 ${chips}`);
    expect(lines[4_232]).toBe(`4232 b h fffc -- 04 v 043 0c 70 ${chips}`);
    expect(lines[4_274]).toBe(`4274 b h fffc -- 0c v 043 36 70 ${chips}`);
    expect(lines[4_275]).toBe(`4275 b r fffc e2 00 v 043 37 70 ${chips}`);
    expect(lines[4_277]).toBe(`4277 b s fce2 78 00 c fce2 45 00 00 fc b5 v 043 39 70 ${chips}`);
    // BA falls in the cycle of the read of $FFFD.
    expect(lines[5_239]).toBe(`5239 b r fffc e2 00 v 053 0b 70 ${chips}`);
    expect(lines[5_240]).toBe(`5240 b h fffd -- 04 v 053 0c 70 ${chips}`);
    expect(lines[5_282]).toBe(`5282 b h fffd -- 0c v 053 36 70 ${chips}`);
    expect(lines[5_283]).toBe(`5283 b r fffd fc 00 v 053 37 70 ${chips}`);
    expect(lines[5_284]).toBe(`5284 b s fce2 78 00 c fce2 55 00 00 fc b5 v 053 38 70 ${chips}`);
  });

  it('c64-reset-irq keeps the interrupt line low across a reset until the handler acknowledges it', () => {
    const lines = linesOf('c64-reset-irq', 4_440);
    const cias = '1 ffff ffff 00 00 00 2 ffff ffff 00 00 00';
    expect(lines[145]).toBe(`145 b x ---- -- 01 v 002 14 f1 ${cias} p 00 17`);
    expect(lines[150]).toBe(`150 b r fffc e2 01 v 002 19 f1 ${cias} p 00 17`);
    expect(lines[152]).toBe(`152 b s fce2 78 01 c fce2 01 00 00 fc 35 v 002 1b f1 ${cias} p 00 17`);
    expect(lines[289]).toBe(`289 b s 8020 58 01 c 8020 01 00 00 ff 35 v 004 26 f1 ${cias} p 2f 35`);
    // The second reset falls where the VIC-II both asserts its interrupt and pulls BA.
    expect(lines[4_234]).toBe(`4234 b x ---- -- 05 v 043 0e f1 ${cias} p 00 17`);
    expect(lines[4_274]).toBe(`4274 b x ---- -- 0d v 043 36 f1 ${cias} p 00 17`);
    expect(lines[4_280]).toBe(`4280 b r fffc e2 01 v 043 3c f1 ${cias} p 00 17`);
    expect(lines[4_439]).toBe(`4439 b w d019 f2 00 v 046 1e 70 ${cias} p 2f 35`);
  });

  it('c64-reset-cia releases the interrupt of CIA 1 and the NMI of CIA 2, and drops an NMI not yet taken', () => {
    const lines = linesOf('c64-reset-cia', 12_504);
    const reset = '1 ffff ffff 00 00 00 2 ffff ffff 00 00 00 p 00 17';
    const both = '1 0400 ffff 81 08 00 2 0c00 ffff 81 08 00 p 2f 35';
    // The first reset falls while CIA 1 holds IRQ, with the I flag set, and CIA 2's timer still counts.
    expect(lines[1_999]).toBe('1999 b r 8039 35 01 v 01f 2f 71 1 0400 ffff 81 08 00 2 04d8 ffff 00 09 00 p 2f 35');
    expect(lines[2_000]).toBe(`2000 b x ---- -- 00 v 01f 30 71 ${reset}`);
    // The second falls while both lines are low: the CPU took the NMI, and its handler returned without reading $DD0D.
    expect(lines[5_253]).toBe(`5253 b r fffa 3b 03 v 053 19 71 ${both}`);
    expect(lines[5_999]).toBe(`5999 b s 8035 ee 03 c 8035 19 00 00 ff 35 v 05f 0f 71 ${both}`);
    expect(lines[6_000]).toBe(`6000 b x ---- -- 00 v 05f 10 71 ${reset}`);
    // The third falls in the cycle the NMI sequence would start in, the poll having found the NMI in the cycle before.
    expect(lines[9_247]).toBe(`9247 b r 803a 80 03 v 092 32 71 ${both}`);
    expect(lines[9_248]).toBe(`9248 b x ---- -- 00 v 092 33 71 ${reset}`);
    expect(lines[9_255]).toBe(`9255 b s fce2 78 00 c fce2 19 00 00 fc b5 v 092 3a 71 ${reset}`);
    // The next boot's timer pulls NMI again, and the CPU takes it.
    expect(lines[12_501]).toBe(`12501 b r fffa 3b 03 v 0c6 1c 71 ${both}`);
  });

  // Where the write to $D016 falls in cycle 56 the right border stays open, so the row ends in the background colour, 1,
  // not the border's, 0 (docs/designs/emulator-design.md, section 11.5).
  it('c64-vic-side-border leaves the right border open on seven lines of its last whole frame', {
    timeout: FRAME_TIMEOUT,
  }, () => {
    const text = readFileSync(resolve(TRACE, 'c64-vic-side-border.start.json'), 'utf8');
    const { frame } = traceC64StartFrame(parseC64StartState(text, loadTrace), readOpenRoms(), '', { write: () => {} });
    const open = frame
      .split('\n')
      .slice(1)
      .flatMap((row, i) => (/(^| )1\*\d+$/.test(row) ? [FRAME_WINDOW.top + i] : []));
    expect(open).toEqual([52, 64, 69, 128, 133, 192, 197]);
  });

  it('the folder holds exactly the twenty-six start states of scope c64', () => {
    const names = readdirSync(TRACE)
      .filter((name) => C64_START.test(name))
      .sort();
    expect(names).toEqual(
      [
        'c64-boot',
        'c64-cia1-sdr-switch',
        'c64-cia1-timer-irq',
        'c64-cia1-tod-alarm',
        'c64-cia1-tod',
        'c64-cia2-timer-nmi',
        'c64-cia2-tod-alarm',
        'c64-cia2-tod',
        'c64-cli-sei-held',
        'c64-golden',
        'c64-jam',
        'c64-keys',
        'c64-pla-held',
        'c64-port-fade',
        'c64-reset-ba',
        'c64-reset-cia',
        'c64-reset-irq',
        'c64-reset',
        'c64-vic-bmm-charrom',
        'c64-vic-compare-312',
        'c64-vic-lightpen',
        'c64-vic-mcm-split',
        'c64-vic-raster-irq',
        'c64-vic-side-border',
        'c64-vic-sprite-dma',
        'c64-vic-sprite-pixels',
      ].map((name) => `${name}.start.json`),
    );
  });
});

// Reads only committed files, so it runs without the ROMs: the comment above the oracle job in ci.yml names how many
// start states of scope c64 both oracle jobs compare and the sum of their stop.cycles.
it('the oracle comment in ci.yml names the count of the c64 start states and the sum of their stop.cycles', () => {
  const names = readdirSync(TRACE).filter((name) => C64_START.test(name));
  const cycles = names
    .map((name) => parseC64StartState(readFileSync(resolve(TRACE, name), 'utf8'), loadTrace).stopCycles)
    .reduce((sum, stop) => sum + stop, 0);
  const comment = readFileSync(CI, 'utf8').replace(/\r?\n *# ?/g, ' ');
  const phrase = /compare the \S+ c64-\*\.start\.json on the Open ROMs, whose stop\.cycles sum to [\d,]+/.exec(comment);
  expect(phrase?.[0]).toBe(
    `compare the ${countWord(names.length)} c64-*.start.json on the Open ROMs, whose stop.cycles sum to ${cycles.toLocaleString('en-US')}`,
  );
});
