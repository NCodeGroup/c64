// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  BASIC_SIZE,
  C64Machine,
  CHARGEN_SIZE,
  KERNAL_SIZE,
  type RomSet,
  SLOT_SID_FLUSH,
  SLOT_TOD1,
  SLOT_TOD2,
  STOP_AUDIO,
  STOP_BUDGET,
  STOP_FRAME,
} from '../../packages/core/src/index.ts';
import { REG_DDRA, REG_PRA } from '../../packages/core/src/cia/cia.ts';
import { INPUT_POT1, POT_PLUGGED } from '../../packages/core/src/input/input.ts';
import { SID_POTX } from '../../packages/core/src/sid/engine.ts';
import { PAL_PHI2_HZ } from '../../packages/core/src/worker/machine.ts';
import { StandInEngine } from '../sid/stand-in-engine.ts';

const PROGRAM = 0x1000;
// LDA #$0F; STA $D418; LDA $D41B; JMP $1008: writes the volume in cycle 7, reads the oscillator in cycle 11, then
// loops on its own JMP.
const SID_PROGRAM = Uint8Array.of(0xa9, 0x0f, 0x8d, 0x18, 0xd4, 0xad, 0x1b, 0xd4, 0x4c, 0x08, 0x10);
const WRITE_CYCLE = 7;
const READ_CYCLE = 11;
// The cycles of an audio block on the PAL clock at 48,000 Hz.
const BLOCK = 2627;
// The stand-in gives a frame for each 16 cycles of a run: none for the 12 cycles up to the read, 163 for the rest.
const BLOCK_FRAMES = 163;

/** ROM images of zeros, with the KERNAL's reset vector at `$FFFC` pointing to `vector`. */
function roms(vector: number): RomSet {
  const kernal = new Uint8Array(KERNAL_SIZE);
  kernal[KERNAL_SIZE - 4] = vector & 0xff;
  kernal[KERNAL_SIZE - 3] = vector >> 8;
  return { basic: new Uint8Array(BASIC_SIZE), kernal, chargen: new Uint8Array(CHARGEN_SIZE) };
}

/** A machine at power-on with SIDs on a stand-in engine, at 48,000 Hz, and SID_PROGRAM at its reset vector. */
function sidMachine(): { m: C64Machine; engine: StandInEngine } {
  const m = new C64Machine();
  const engine = new StandInEngine();
  m.setRoms(roms(PROGRAM));
  m.attachSid(engine, PAL_PHI2_HZ, 48000);
  m.powerOn();
  m.poke(PROGRAM, SID_PROGRAM);
  return { m, engine };
}

/** The scheduler's slots that hold an event. */
function scheduled(m: C64Machine): number[] {
  return [...m.clock.due].flatMap((cycle, slot) => (cycle === Number.POSITIVE_INFINITY ? [] : [slot]));
}

describe('C64Machine with SIDs', () => {
  it('has no SID until one is attached', () => {
    const m = new C64Machine();
    expect([m.sid, scheduled(m)]).toEqual([null, [SLOT_TOD1, SLOT_TOD2]]);
  });

  it('takes no audio with no SID and leaves out as it was', () => {
    const out = new Float32Array(4).fill(9);
    expect(new C64Machine().takeAudio(out)).toBe(0);
    expect([...out]).toEqual([9, 9, 9, 9]);
  });

  it('has no handler for slot SID_FLUSH with no SID', () => {
    expect(() => new C64Machine().dispatch(SLOT_SID_FLUSH, 5)).toThrow(
      new Error('scheduler slot 0 has no handler (cycle 5)'),
    );
  });

  it('arms the audio block at a power-on', () => {
    const { m } = sidMachine();
    expect(scheduled(m)).toEqual([SLOT_SID_FLUSH, SLOT_TOD1, SLOT_TOD2]);
    expect(m.clock.due[SLOT_SID_FLUSH]).toBe(BLOCK);
  });

  it('leaves the machine without a SID where the engine refuses the rate', () => {
    const m = new C64Machine();
    const engine = new StandInEngine();
    engine.initAnswer = -1;
    expect(() => m.attachSid(engine, PAL_PHI2_HZ, 7999)).toThrow(RangeError);
    expect([m.sid, scheduled(m)]).toEqual([null, [SLOT_TOD1, SLOT_TOD2]]);
  });

  it('logs a write of cycle c of the CPU with the stamp c + 1 and runs the engine through the cycle of a read', () => {
    const { m, engine } = sidMachine();
    expect(m.run(1)).toBe(STOP_FRAME | STOP_BUDGET);
    expect(m.run(READ_CYCLE)).toBe(STOP_BUDGET);
    expect(engine.runs).toEqual([{ cycles: READ_CYCLE + 1, writes: [[WRITE_CYCLE + 1, 0, 0x18, 0x0f]] }]);
    expect(engine.reads).toEqual([[0, 0x1b]]);
  });

  it('gives the CPU the byte the engine answers to a read', () => {
    const { m } = sidMachine();
    m.run(1);
    m.run(READ_CYCLE);
    expect(m.cpu.a).toBe(0x5a);
  });

  it('stops the run with STOP_AUDIO at the audio block, the engine caught up to it', () => {
    const { m } = sidMachine();
    m.run(1);
    expect(m.run(100000)).toBe(STOP_AUDIO);
    expect([m.cycle, m.sid!.engineCycle, m.clock.due[SLOT_SID_FLUSH]]).toEqual([BLOCK + 1, BLOCK, 2 * BLOCK]);
  });

  it('moves the frames of the block out of the machine', () => {
    const { m } = sidMachine();
    m.run(1);
    m.run(100000);
    const out = new Float32Array(400);
    expect(m.takeAudio(out)).toBe(BLOCK_FRAMES);
    expect([out[0], out[1], out[324], out[325], out[326]]).toEqual([1, -1, BLOCK_FRAMES, -BLOCK_FRAMES, 0]);
  });

  it('starts the engine again at a power-on', () => {
    const { m, engine } = sidMachine();
    m.run(1);
    m.run(READ_CYCLE);
    engine.calls.length = 0;
    m.powerOn();
    expect(engine.calls[0]).toEqual(['sid_init', PAL_PHI2_HZ, 48000, 1]);
    expect([m.sid!.engineCycle, m.clock.due[SLOT_SID_FLUSH]]).toEqual([0, BLOCK]);
  });

  it('resets the engine at a reset, caught up to its cycle', () => {
    const { m, engine } = sidMachine();
    m.run(1);
    m.run(8);
    engine.calls.length = 0;
    m.reset();
    expect(engine.runs).toEqual([{ cycles: 9, writes: [[WRITE_CYCLE + 1, 0, 0x18, 0x0f]] }]);
    expect(engine.calls).toEqual([['sid_reset']]);
  });

  it('gives SID 0 the paddles of the control port CIA 1 selects', () => {
    const { m, engine } = sidMachine();
    m.cia1.write(REG_DDRA, 0xff);
    m.cia1.write(REG_PRA, 0x7f);
    m.input.words[INPUT_POT1] = POT_PLUGGED | 0x3412;
    engine.calls.length = 0;
    m.sid!.read(0, SID_POTX);
    expect(engine.calls).toEqual([['sid_set_paddles', 0, 0x12, 0x34]]);
  });

  it('replaces the SIDs at a second attach', () => {
    const { m } = sidMachine();
    const first = m.sid;
    m.attachSid(new StandInEngine(), PAL_PHI2_HZ, 44100);
    expect([m.sid === first, m.sid!.blockCycles, m.clock.due[SLOT_SID_FLUSH]]).toEqual([false, 2859, 2859]);
  });
});
