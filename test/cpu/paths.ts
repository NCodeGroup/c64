// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { FETCH, LAST_CYCLE, OP_IRQ, OP_NMI, OP_RESET } from '../../packages/core/src/cpu/cpu-states.ts';
import { createCpu, RecordingBus } from './helpers.ts';

/** The setups `[operand, index, p]`: between them every page crossing, no crossing and every branch path. */
const SETUPS: readonly (readonly [number, number, number])[] = [
  [0x10, 0x00, 0x00],
  [0x10, 0xff, 0xcf],
  [0x90, 0x00, 0xcf],
  [0x90, 0xff, 0x00],
];

/**
 * Runs every implemented opcode from four setups, then reset, an IRQ and an NMI, and calls `visit` once per cycle with
 * the state the cycle started in and whether it wrote.
 */
export function runPaths(visit: (opcode: number, state: number, wrote: boolean) => void): void {
  for (let opcode = 0; opcode < 0x100; opcode++) {
    if (LAST_CYCLE[opcode] === 0) continue;
    for (const [operand, index, p] of SETUPS) {
      const bus = new RecordingBus();
      const cpu = createCpu(bus);
      bus.ram.fill(0x80, 0x0000, 0x0100);
      bus.ram[0x0200] = opcode;
      bus.ram[0x0201] = operand;
      bus.ram[0x0202] = 0x10;
      cpu.pc = 0x0200;
      cpu.s = 0xfd;
      cpu.x = index;
      cpu.y = index;
      cpu.p = p;
      cpu.state = FETCH;
      for (let n = 0; n < 12; n++) {
        const state = cpu.state;
        const before = bus.writeCount;
        cpu.cycle();
        visit(opcode, state, bus.writeCount > before);
        if (cpu.state === FETCH) break;
      }
    }
  }
  const bus = new RecordingBus();
  const cpu = createCpu(bus);
  const pseudo = (opcode: number): void => {
    for (let n = 0; n < 7; n++) {
      const state = cpu.state;
      const before = bus.writeCount;
      cpu.cycle();
      visit(opcode, state, bus.writeCount > before);
    }
  };
  cpu.reset();
  pseudo(OP_RESET);
  cpu.doIrq = 1;
  pseudo(OP_IRQ);
  cpu.doNmi = 1;
  pseudo(OP_NMI);
}
