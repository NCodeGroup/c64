// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  BASIC_SIZE,
  C64Machine,
  CHARGEN_SIZE,
  KERNAL_SIZE,
  SID_REGISTER_MASK,
  STOP_AUDIO,
} from '../../packages/core/src/index.ts';
import { INPUT_POT1, POT_PLUGGED } from '../../packages/core/src/input/input.ts';
import { INP_WORD_COUNT } from '../../packages/core/src/state/layout.ts';
import {
  BLOCK_CYCLES,
  hashFrames,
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
const PROGRAM = 0x1000;
const REGISTERS = 0x1100; // the table of register numbers
const VALUES = 0x1200; // the table of values
// The SID's addresses: `$D400-$D7FF`.
const SID_FIRST = 0xd400;
const SID_END = 0xd800;
// LDY #0; LDX $1100,Y; LDA $1200,Y; STA $D400,X; LDA $D41B; INY; BNE $1002; JMP $1002: writes each value of the table
// to its register, reads the third oscillator after each write, and goes round the table for ever. STA $D400,X also
// reads its register a cycle before it writes it, so every write follows a catch-up to its own cycle.
const PLAYER = Uint8Array.of(
  ...[0xa0, 0x00, 0xbe, 0x00, 0x11, 0xb9, 0x00, 0x12, 0x9d, 0x00, 0xd4],
  ...[0xad, 0x1b, 0xd4, 0xc8, 0xd0, 0xf1, 0x4c, 0x02, 0x10],
);
// The table's first writes: the volume, a filter on voice 1 and a gated sawtooth, so the run sounds from its start.
const OPENING = [
  [0x18, 0x1f],
  [0x17, 0xf1],
  [0x16, 0x40],
  [0x05, 0x00],
  [0x06, 0xf0],
  [0x01, 0x1c],
  [0x04, 0x21],
] as const;
// LDA #$FF; STA $DC02; LDA #$7F; STA $DC00; LDA $D419; LDX $D41A; JMP $1010: makes CIA 1's port A an output with PA7 at
// 0, which puts control port 1's paddle lines on SID 0, then reads POTX into A and POTY into X, and loops on its JMP.
const POTS = Uint8Array.of(
  ...[0xa9, 0xff, 0x8d, 0x02, 0xdc, 0xa9, 0x7f, 0x8d, 0x00, 0xdc],
  ...[0xad, 0x19, 0xd4, 0xae, 0x1a, 0xd4, 0x4c, 0x10, 0x10],
);
// Control port 1's I_POT word: a paddle pair plugged in, POTX $12 and POTY $34.
const PORT1_POTS = POT_PLUGGED | 0x3412;
// More cycles than POTS takes to read POTY, and fewer than an audio block.
const POTS_CYCLES = 100;
const TABLE_SIZE = 256;
const WRITABLE_REGISTERS = 25;
const SEED = 0x2545f491;
// The audio blocks of the run, about four PAL frames.
const BLOCKS = 76;
// The frames and their SHA-256 after BLOCKS blocks, which a run of this test gave on the module that
// packages/sid-wasm/sid.lock.json pins; the first test below holds them to a direct run of the module.
const FRAMES = 9730;
const HASH = 'f3517703c78370b5dce37c9f4d12dcacef3bf6ca0ded79df717fe70a4146104d';

/** The two tables: OPENING, then any value to any writable register, from an xorshift generator. */
function tables(): { registers: Uint8Array; values: Uint8Array } {
  const registers = new Uint8Array(TABLE_SIZE);
  const values = new Uint8Array(TABLE_SIZE);
  let state = SEED;
  const next = (): number => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state;
  };
  for (let entry = 0; entry < TABLE_SIZE; entry++) {
    const opening = OPENING[entry];
    registers[entry] = opening === undefined ? next() % WRITABLE_REGISTERS : opening[0];
    values[entry] = opening === undefined ? next() & 0xff : opening[1];
  }
  return { registers, values };
}

interface Run {
  m: C64Machine;
  writes: SidWrite[];
  frames: Float32Array;
}

/** A machine with SIDs on the real module and `program` at its reset vector. */
function sidMachine(program: Uint8Array): C64Machine {
  const m = new C64Machine();
  const kernal = new Uint8Array(KERNAL_SIZE);
  kernal[KERNAL_SIZE - 4] = PROGRAM & 0xff;
  kernal[KERNAL_SIZE - 3] = PROGRAM >> 8;
  m.setRoms({ basic: new Uint8Array(BASIC_SIZE), kernal, chargen: new Uint8Array(CHARGEN_SIZE) });
  const engine = sidInstance();
  engine._initialize();
  m.attachSid(engine, PAL_CLOCK_HZ, SAMPLE_RATE);
  m.powerOn();
  m.poke(PROGRAM, program);
  return m;
}

/** A machine with SIDs on the real module, PLAYER at its reset vector, and each write of `$D400-$D7FF` recorded. */
function player(): Run {
  const m = sidMachine(PLAYER);
  const { registers, values } = tables();
  m.poke(REGISTERS, registers);
  m.poke(VALUES, values);
  const writes: SidWrite[] = [];
  const write = m.bus.write.bind(m.bus);
  m.bus.write = (address, value) => {
    if (address >= SID_FIRST && address < SID_END) writes.push([m.cycle, address & SID_REGISTER_MASK, value]);
    write(address, value);
  };
  return { m, writes, frames: new Float32Array(0) };
}

/** Runs `blocks` audio blocks and adds the frames the machine gives after each to the run's. */
function runBlocks(run: Run, blocks: number): void {
  const out = new Float32Array(2 * 4096);
  const chunks = [run.frames];
  for (let block = 0; block < blocks; ) {
    if ((run.m.run(BLOCK_CYCLES) & STOP_AUDIO) === 0) continue;
    block++;
    chunks.push(out.slice(0, 2 * run.m.takeAudio(out)));
  }
  const frames = new Float32Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
  let at = 0;
  for (const chunk of chunks) {
    frames.set(chunk, at);
    at += chunk.length;
  }
  run.frames = frames;
}

describe.skipIf(SID_MODULE === undefined && !REQUIRE_SID_MODULE)('the machine with the SID module', () => {
  it(
    'gives the frames of a direct run of the module on the writes of the program',
    () => {
      const run = player();
      runBlocks(run, BLOCKS);
      const direct = play(sidReady(SAMPLE_RATE), run.writes, 0, run.m.sid!.engineCycle, BLOCK_CYCLES);
      expect([run.frames.length, hashFrames(run.frames)]).toEqual([direct.length, hashFrames(direct)]);
    },
    SID_TIMEOUT,
  );

  it(
    "reads control port 1's paddles through POTX and POTY",
    () => {
      const m = sidMachine(POTS);
      const words = new Int32Array(INP_WORD_COUNT);
      words[INPUT_POT1] = PORT1_POTS;
      m.setInput(words);
      m.run(1);
      m.run(POTS_CYCLES);
      expect([m.cpu.a, m.cpu.x]).toEqual([0x12, 0x34]);
    },
    SID_TIMEOUT,
  );

  it(
    'gives the known frames for the known program',
    () => {
      const run = player();
      runBlocks(run, BLOCKS);
      expect([run.frames.length / 2, hashFrames(run.frames)]).toEqual([FRAMES, HASH]);
    },
    SID_TIMEOUT,
  );
});
