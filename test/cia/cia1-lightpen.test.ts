// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// CIA 1's PB4 and the VIC-II's light pen input LP: port B's value drives LP, whether the port, a key on PB4's line or
// control port 1's fire button pulls PB4 low (docs/references/vic-ii-bauer.md, 3.11;
// docs/references/virtualc64-vicii.md, "The light pen").

import { describe, expect, it } from 'vitest';
import { REG_DDRA, REG_DDRB, REG_PRA, REG_PRB } from '../../packages/core/src/cia/cia.ts';
import { Cia1, type LightPenInput, PB4 } from '../../packages/core/src/cia/cia1.ts';
import { Clock, type EventHandler } from '../../packages/core/src/clock/clock.ts';
import { INPUT_JOY1, INPUT_KEYS_LO, Input } from '../../packages/core/src/input/input.ts';
import { createBlock } from '../../packages/core/src/state/block.ts';
import {
  CIA1_FOURCC,
  CIA_SIZE,
  CIA_VERSION,
  CLK_FOURCC,
  CLK_SIZE,
  CLK_VERSION,
  INP_FOURCC,
  INP_SIZE,
  INP_VERSION,
  INP_WORD_COUNT,
} from '../../packages/core/src/state/layout.ts';
import { LP_CIA1 } from '../../packages/core/src/vic/vic.ts';

const throwingHandler: EventHandler = {
  dispatch(slot: number): void {
    throw new Error(`unexpected event in slot ${slot}`);
  },
};

const FIRE = 0x10; // I_JOY1 bit 4, control port 1's fire button

/** An LP input that keeps each call. */
class LpCalls implements LightPenInput {
  readonly calls: Array<[number, boolean]> = [];

  setLp(source: number, low: boolean): void {
    this.calls.push([source, low]);
  }

  /** The last call's level: true when it pulled LP low. */
  get low(): boolean | undefined {
    return this.calls.at(-1)?.[1];
  }
}

function createRig(): { cia: Cia1; input: Input; lp: LpCalls } {
  const clock = new Clock(createBlock(CLK_FOURCC, CLK_VERSION, CLK_SIZE), throwingHandler);
  const input = new Input(createBlock(INP_FOURCC, INP_VERSION, INP_SIZE), clock);
  const cia = new Cia1(createBlock(CIA1_FOURCC, CIA_VERSION, CIA_SIZE), clock, input);
  const lp = new LpCalls();
  cia.attachLightPen(lp);
  return { cia, input, lp };
}

/** Latches the input words with `word` set to `value`, as the slot INPUT_LATCH would at the next cycle boundary. */
function hold(input: Input, word: number, value: number): void {
  const words = new Int32Array(INP_WORD_COUNT);
  words[word] = value;
  input.set(words);
  input.latch();
}

describe("CIA 1's PB4 and LP", () => {
  it('drives LP high from the power-on port when it is attached, as source LP_CIA1', () => {
    const { lp } = createRig();
    expect(lp.calls).toEqual([[LP_CIA1, false]]);
  });

  it('pulls LP low when port B drives PB4 low', () => {
    const { cia, lp } = createRig();
    cia.write(REG_DDRB, PB4);
    cia.write(REG_PRB, 0x00);
    expect(lp.low).toBe(true);
  });

  it('releases LP when port B drives PB4 high again', () => {
    const { cia, lp } = createRig();
    cia.write(REG_DDRB, PB4);
    cia.write(REG_PRB, 0x00);
    cia.write(REG_PRB, PB4);
    expect(lp.low).toBe(false);
  });

  it("pulls LP low when a key on PB4's line is down and port A selects its line", () => {
    const { cia, input, lp } = createRig();
    hold(input, INPUT_KEYS_LO, 1 << 4); // the key at PA0, PB4 (c64-keyboard-matrix.md)
    cia.write(REG_DDRA, 0xff);
    cia.write(REG_PRA, 0xfe);
    cia.read(REG_PRB);
    expect(lp.low).toBe(true);
  });

  it("pulls LP low when control port 1's fire button is down", () => {
    const { cia, input, lp } = createRig();
    hold(input, INPUT_JOY1, FIRE);
    cia.read(REG_PRB);
    expect(lp.low).toBe(true);
  });
});
