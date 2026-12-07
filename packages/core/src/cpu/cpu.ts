// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The 6510, ported from Peddle, the CPU of VirtualC64 (ADR-1017), as docs/designs/cpu.md describes: from
// VCCore/Components/CPU/Peddle/PeddleExec_cpp.h and VCCore/Components/CPU/Peddle/Peddle.cpp at VirtualC64 v6.2,
// commit 9ca323a3d51a68aa7a888ad7d948fac8b26ac89a.
//
// Peddle: Copyright (C) Dirk W. Hoffmann. www.dirkwhoffmann.de
// Published under the terms of the MIT License, whose text, from the LICENSE file of
// https://github.com/dirkwhoffmann/Peddle at commit dc8ec1246076ee13a8235eaab689646f3fc72b06, follows.
//
// MIT License
//
// Copyright (c) 2022 Dirk Hoffmann
//
// Permission is hereby granted, free of charge, to any person obtaining a copy
// of this software and associated documentation files (the "Software"), to deal
// in the Software without restriction, including without limitation the rights
// to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
// copies of the Software, and to permit persons to whom the Software is
// furnished to do so, subject to the following conditions:
//
// The above copyright notice and this permission notice shall be included in all
// copies or substantial portions of the Software.
//
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
// IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
// FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
// LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
// OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
// SOFTWARE.

import type { LineState } from '../clock/lines.ts';
import { checkBlock } from '../state/block.ts';
import {
  CPU_A,
  CPU_AD,
  CPU_ADDR,
  CPU_CROSS,
  CPU_D,
  CPU_DATA,
  CPU_DO_IRQ,
  CPU_DO_NMI,
  CPU_FOURCC,
  CPU_HELD,
  CPU_IRQ_SEEN,
  CPU_JAMMED,
  CPU_KIND,
  CPU_NMI_LEVEL,
  CPU_NMI_SEEN,
  CPU_P,
  CPU_PC,
  CPU_PC0,
  CPU_PTR,
  CPU_S,
  CPU_SIZE,
  CPU_STATE,
  CPU_VERSION,
  CPU_X,
  CPU_Y,
} from '../state/layout.ts';
import type { Bus } from './bus.ts';
import {
  FETCH,
  KIND_FETCH,
  KIND_HELD,
  KIND_JAM,
  KIND_READ,
  STATE_COUNT,
  VALID_STEP,
  WRITE_STEP,
} from './cpu-states.ts';

function noStep(state: number): never {
  throw new Error(`CPU state 0x${state.toString(16)} is not a step of any instruction`);
}

export class Cpu6510 {
  readonly block: ArrayBuffer;
  /** ANE's constant (docs/designs/cpu.md, section 9.4). */
  aneMagic = 0xef;
  /** LXA's constant (docs/designs/cpu.md, section 9.4). */
  lxaMagic = 0xef;

  /** Program counter. */
  pc = 0;
  /** Address of the opcode of the instruction in progress. */
  pc0 = 0;
  /** `(opcode << 4) | cycle`; `FETCH` (0) at an instruction boundary. */
  state = FETCH;
  /** Address latch: the effective address, or the vector's address in an interrupt sequence. */
  ad = 0;
  /** Address of the last access made. */
  addr = 0;
  /** Accumulator. */
  a = 0;
  /** Index X. */
  x = 0;
  /** Index Y. */
  y = 0;
  /** Stack pointer. */
  s = 0;
  /** N, V, D, I, Z and C in their bits; bits 4 and 5 are always 0 here. */
  p = 0;
  /** Data latch: the operand, or the value a read-modify-write instruction is working on. */
  d = 0;
  /** Zero-page pointer of the indirect modes. */
  ptr = 0;
  /** 1 when adding the index carried into the high byte. */
  cross = 0;
  /** The IRQ line as sampled at the end of the last cycle. */
  irqSeen = 0;
  /** 1 from the cycle a falling edge on NMI was sampled until an NMI sequence takes it. */
  nmiSeen = 0;
  /** The NMI line as sampled at the end of the last cycle. */
  nmiLevel = 0;
  /** The last poll found an IRQ to take. */
  doIrq = 0;
  /** The last poll found an NMI to take. */
  doNmi = 0;
  /** 1 when RDY held the last cycle. */
  held = 0;
  /** 1 after a JAM opcode. */
  jammed = 0;
  /** What the last cycle did: one of the `KIND_*` numbers, 0 before the first cycle. */
  kind = 0;
  /** The byte of the last access. */
  data = 0;

  private readonly bus: Bus;
  private readonly lines: LineState;
  // Views on the whole block, indexed by a field's offset divided by the view's element size.
  private readonly u16: Uint16Array;
  private readonly u8: Uint8Array;

  constructor(bus: Bus, lines: LineState, block: ArrayBuffer) {
    checkBlock(block, CPU_FOURCC, CPU_VERSION, CPU_SIZE);
    this.bus = bus;
    this.lines = lines;
    this.block = block;
    this.u16 = new Uint16Array(block);
    this.u8 = new Uint8Array(block);
  }

  /** One master cycle: at most one bus access (docs/designs/cpu.md, section 4). */
  cycle(): void {
    const lines = this.lines;
    const st = this.state;
    if (lines.baLow !== 0 && WRITE_STEP[st] === 0) {
      // RDY is low and this step reads: do nothing, repeat it next cycle.
      this.held = 1;
      this.kind = KIND_HELD;
    } else {
      switch (st) {
        case 0x000: {
          // FETCH: R pc -> opcode; pc++
          this.pc0 = this.pc;
          const opcode = this.read(this.pc);
          this.kind = KIND_FETCH;
          this.pc = (this.pc + 1) & 0xffff;
          this.state = (opcode << 4) | 2;
          break;
        }

        default:
          noStep(st);
      }
      this.held = 0;
    }
    // Sample the lines, held or not.
    const nmi = lines.nmiLine !== 0 ? 1 : 0;
    if (nmi > this.nmiLevel) this.nmiSeen = 1;
    this.nmiLevel = nmi;
    this.irqSeen = lines.irqLine !== 0 ? 1 : 0;
  }

  /** Writes every field into the block, at a cycle boundary. */
  flush(): void {
    this.u16[CPU_PC / 2] = this.pc;
    this.u16[CPU_PC0 / 2] = this.pc0;
    this.u16[CPU_STATE / 2] = this.state;
    this.u16[CPU_AD / 2] = this.ad;
    this.u16[CPU_ADDR / 2] = this.addr;
    this.u8[CPU_A] = this.a;
    this.u8[CPU_X] = this.x;
    this.u8[CPU_Y] = this.y;
    this.u8[CPU_S] = this.s;
    this.u8[CPU_P] = this.p;
    this.u8[CPU_D] = this.d;
    this.u8[CPU_PTR] = this.ptr;
    this.u8[CPU_CROSS] = this.cross;
    this.u8[CPU_IRQ_SEEN] = this.irqSeen;
    this.u8[CPU_NMI_SEEN] = this.nmiSeen;
    this.u8[CPU_NMI_LEVEL] = this.nmiLevel;
    this.u8[CPU_DO_IRQ] = this.doIrq;
    this.u8[CPU_DO_NMI] = this.doNmi;
    this.u8[CPU_HELD] = this.held;
    this.u8[CPU_JAMMED] = this.jammed;
    this.u8[CPU_KIND] = this.kind;
    this.u8[CPU_DATA] = this.data;
  }

  /** Reads the block back, at a cycle boundary; refuses a bad block and then changes no field. */
  adopt(): void {
    checkBlock(this.block, CPU_FOURCC, CPU_VERSION, CPU_SIZE);
    const state = this.u16[CPU_STATE / 2]!;
    if (!(state < STATE_COUNT && VALID_STEP[state] === 1)) {
      throw new Error(`'CPU ' block holds state 0x${state.toString(16)}, which is not a step of any instruction`);
    }
    const kind = this.u8[CPU_KIND]!;
    if (kind > KIND_JAM) {
      throw new Error(`'CPU ' block holds kind ${kind}`);
    }
    this.pc = this.u16[CPU_PC / 2]!;
    this.pc0 = this.u16[CPU_PC0 / 2]!;
    this.state = state;
    this.ad = this.u16[CPU_AD / 2]!;
    this.addr = this.u16[CPU_ADDR / 2]!;
    this.a = this.u8[CPU_A]!;
    this.x = this.u8[CPU_X]!;
    this.y = this.u8[CPU_Y]!;
    this.s = this.u8[CPU_S]!;
    this.p = this.u8[CPU_P]! & 0xcf;
    this.d = this.u8[CPU_D]!;
    this.ptr = this.u8[CPU_PTR]!;
    this.cross = this.u8[CPU_CROSS]! & 1;
    this.irqSeen = this.u8[CPU_IRQ_SEEN]! & 1;
    this.nmiSeen = this.u8[CPU_NMI_SEEN]! & 1;
    this.nmiLevel = this.u8[CPU_NMI_LEVEL]! & 1;
    this.doIrq = this.u8[CPU_DO_IRQ]! & 1;
    this.doNmi = this.u8[CPU_DO_NMI]! & 1;
    this.held = this.u8[CPU_HELD]! & 1;
    this.jammed = this.u8[CPU_JAMMED]! & 1;
    this.kind = kind;
    this.data = this.u8[CPU_DATA]!;
  }

  private read(address: number): number {
    this.addr = address;
    const value = this.bus.read(address);
    this.data = value;
    this.kind = KIND_READ;
    return value;
  }
}
