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
  KIND_WRITE,
  STATE_CLI,
  STATE_COUNT,
  STATE_SEI,
  VALID_STEP,
  WRITE_STEP,
} from './cpu-states.ts';

function noStep(state: number): never {
  throw new Error(`CPU state 0x${state.toString(16)} is not a step of any instruction`);
}

/**
 * The product's default of ANE's constant: MAGIC.aneDefault of docs/lookups/opcodes.ts, which the core does not
 * import (ADR-1021; docs/designs/cpu.md, section 9.4).
 */
export const ANE_MAGIC_DEFAULT = 0xef;
/**
 * The product's default of LXA's constant: MAGIC.lxaDefault of docs/lookups/opcodes.ts (ADR-1028;
 * docs/designs/cpu.md, section 9.4).
 */
export const LXA_MAGIC_DEFAULT = 0xee;

export class Cpu6510 {
  readonly block: ArrayBuffer;
  /** ANE's constant (docs/designs/cpu.md, section 9.4). */
  aneMagic = ANE_MAGIC_DEFAULT;
  /** LXA's constant (docs/designs/cpu.md, section 9.4). */
  lxaMagic = LXA_MAGIC_DEFAULT;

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

  /** Powers the CPU on: every field from `pc` to `data` is 0, then the reset sequence is armed. */
  powerOn(): void {
    this.pc = 0;
    this.pc0 = 0;
    this.state = FETCH;
    this.ad = 0;
    this.addr = 0;
    this.a = 0;
    this.x = 0;
    this.y = 0;
    this.s = 0;
    this.p = 0;
    this.d = 0;
    this.ptr = 0;
    this.cross = 0;
    this.irqSeen = 0;
    this.nmiSeen = 0;
    this.nmiLevel = 0;
    this.doIrq = 0;
    this.doNmi = 0;
    this.held = 0;
    this.jammed = 0;
    this.kind = 0;
    this.data = 0;
    this.reset();
  }

  /** Arms the seven-cycle reset sequence (docs/designs/cpu.md, section 6.5): it starts with the next `cycle()`. */
  reset(): void {
    this.jammed = 0;
    this.doIrq = 0;
    this.doNmi = 0;
    this.nmiSeen = 0;
    this.held = 0;
    this.ad = 0xfffc;
    this.state = 0x1001;
  }

  /** One master cycle: at most one bus access (docs/designs/cpu.md, section 4). */
  cycle(): void {
    const lines = this.lines;
    const st = this.state;
    if (lines.baLow !== 0 && WRITE_STEP[st] === 0) {
      // RDY is low and this step reads: it makes no bus access and runs again next cycle. CLI and SEI change I
      // before their read, so a held one has acted: CLI clears I in every held cycle, and SEI polls the IRQ with the
      // old I and sets I in its first one (docs/designs/cpu.md, section 7).
      if (st === STATE_CLI) this.p &= 0xfb;
      else if (st === STATE_SEI && this.held === 0) {
        this.doIrq = this.irqSeen & ((this.p >> 2) ^ 1) & 1;
        this.p |= 0x04;
      }
      this.held = 1;
      this.kind = KIND_HELD;
    } else {
      switch (st) {
        case 0x000: {
          // FETCH: R pc -> opcode; pc++ (an interrupt due: R pc (dummy), no pc++, and the interrupt sequence)
          if (this.doNmi !== 0) {
            this.read(this.pc);
            this.nmiSeen = 0;
            this.doIrq = 0;
            this.doNmi = 0;
            this.state = 0x1022;
          } else if (this.doIrq !== 0) {
            this.read(this.pc);
            this.doIrq = 0;
            this.state = 0x1012;
          } else {
            this.pc0 = this.pc;
            const opcode = this.read(this.pc);
            this.kind = KIND_FETCH;
            this.pc = (this.pc + 1) & 0xffff;
            this.state = (opcode << 4) | 2;
          }
          break;
        }

        case 0x182:
          // IMPLIED_CLC: R pc; poll; C = 0
          this.read(this.pc);
          this.poll();
          this.p &= 0xfe;
          this.state = FETCH;
          break;

        case 0x382:
          // IMPLIED_SEC: R pc; poll; C = 1
          this.read(this.pc);
          this.poll();
          this.p |= 0x01;
          this.state = FETCH;
          break;

        case 0x582:
          // IMPLIED_CLI: R pc; poll; I = 0 (the poll saw the old I: the instruction acts one late). After a held
          // cycle the poll sees I clear: the held branch of cycle() cleared it.
          this.read(this.pc);
          this.poll();
          this.p &= 0xfb;
          this.state = FETCH;
          break;

        case 0x782:
          // IMPLIED_SEI: R pc; poll; I = 1 (the poll saw the old I: the instruction acts one late). After a held
          // cycle only the NMI is polled: the held branch of cycle() polled the IRQ and set I.
          this.read(this.pc);
          if (this.held !== 0) this.doNmi = this.nmiSeen;
          else this.poll();
          this.p |= 0x04;
          this.state = FETCH;
          break;

        case 0xb82:
          // IMPLIED_CLV: R pc; poll; V = 0
          this.read(this.pc);
          this.poll();
          this.p &= 0xbf;
          this.state = FETCH;
          break;

        case 0xd82:
          // IMPLIED_CLD: R pc; poll; D = 0
          this.read(this.pc);
          this.poll();
          this.p &= 0xf7;
          this.state = FETCH;
          break;

        case 0xf82:
          // IMPLIED_SED: R pc; poll; D = 1
          this.read(this.pc);
          this.poll();
          this.p |= 0x08;
          this.state = FETCH;
          break;

        case 0xaa2:
          // IMPLIED_TAX: R pc; poll; X = A
          this.read(this.pc);
          this.poll();
          this.x = this.a;
          this.setNZ(this.x);
          this.state = FETCH;
          break;

        case 0xa82:
          // IMPLIED_TAY: R pc; poll; Y = A
          this.read(this.pc);
          this.poll();
          this.y = this.a;
          this.setNZ(this.y);
          this.state = FETCH;
          break;

        case 0x8a2:
          // IMPLIED_TXA: R pc; poll; A = X
          this.read(this.pc);
          this.poll();
          this.a = this.x;
          this.setNZ(this.a);
          this.state = FETCH;
          break;

        case 0x982:
          // IMPLIED_TYA: R pc; poll; A = Y
          this.read(this.pc);
          this.poll();
          this.a = this.y;
          this.setNZ(this.a);
          this.state = FETCH;
          break;

        case 0xba2:
          // IMPLIED_TSX: R pc; poll; X = S
          this.read(this.pc);
          this.poll();
          this.x = this.s;
          this.setNZ(this.x);
          this.state = FETCH;
          break;

        case 0x9a2:
          // IMPLIED_TXS: R pc; poll; S = X (no flags)
          this.read(this.pc);
          this.poll();
          this.s = this.x;
          this.state = FETCH;
          break;

        case 0xe82:
          // IMPLIED_INX: R pc; poll; X++
          this.read(this.pc);
          this.poll();
          this.x = (this.x + 1) & 0xff;
          this.setNZ(this.x);
          this.state = FETCH;
          break;

        case 0xc82:
          // IMPLIED_INY: R pc; poll; Y++
          this.read(this.pc);
          this.poll();
          this.y = (this.y + 1) & 0xff;
          this.setNZ(this.y);
          this.state = FETCH;
          break;

        case 0xca2:
          // IMPLIED_DEX: R pc; poll; X--
          this.read(this.pc);
          this.poll();
          this.x = (this.x - 1) & 0xff;
          this.setNZ(this.x);
          this.state = FETCH;
          break;

        case 0x882:
          // IMPLIED_DEY: R pc; poll; Y--
          this.read(this.pc);
          this.poll();
          this.y = (this.y - 1) & 0xff;
          this.setNZ(this.y);
          this.state = FETCH;
          break;

        case 0x1a2:
        case 0x3a2:
        case 0x5a2:
        case 0x7a2:
        case 0xda2:
        case 0xea2:
        case 0xfa2:
          // IMPLIED_NOP: R pc; poll
          this.read(this.pc);
          this.poll();
          this.state = FETCH;
          break;

        case 0x0a2:
          // IMPLIED_ASL: R pc; poll; A = A << 1
          this.read(this.pc);
          this.poll();
          this.a = this.asl(this.a);
          this.state = FETCH;
          break;

        case 0x2a2:
          // IMPLIED_ROL: R pc; poll; A = A rol 1
          this.read(this.pc);
          this.poll();
          this.a = this.rol(this.a);
          this.state = FETCH;
          break;

        case 0x4a2:
          // IMPLIED_LSR: R pc; poll; A = A >> 1
          this.read(this.pc);
          this.poll();
          this.a = this.lsr(this.a);
          this.state = FETCH;
          break;

        case 0x6a2:
          // IMPLIED_ROR: R pc; poll; A = A ror 1
          this.read(this.pc);
          this.poll();
          this.a = this.ror(this.a);
          this.state = FETCH;
          break;

        case 0x092: {
          // IMMEDIATE_ORA: R pc -> operand; pc++; A |= operand; poll
          const v = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.ora(v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0x292: {
          // IMMEDIATE_AND: R pc -> operand; pc++; A &= operand; poll
          const v = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.and(v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0x492: {
          // IMMEDIATE_EOR: R pc -> operand; pc++; A ^= operand; poll
          const v = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.eor(v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0x692: {
          // IMMEDIATE_ADC: R pc -> operand; pc++; A += operand + C; poll
          const v = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.adc(v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0xa02: {
          // IMMEDIATE_LDY: R pc -> operand; pc++; Y = operand; poll
          const v = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.y = v;
          this.setNZ(v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0xa22: {
          // IMMEDIATE_LDX: R pc -> operand; pc++; X = operand; poll
          const v = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.x = v;
          this.setNZ(v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0xa92: {
          // IMMEDIATE_LDA: R pc -> operand; pc++; A = operand; poll
          const v = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.a = v;
          this.setNZ(v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0xc02: {
          // IMMEDIATE_CPY: R pc -> operand; pc++; compare Y with operand; poll
          const v = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.compare(this.y, v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0xc92: {
          // IMMEDIATE_CMP: R pc -> operand; pc++; compare A with operand; poll
          const v = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.compare(this.a, v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0xe02: {
          // IMMEDIATE_CPX: R pc -> operand; pc++; compare X with operand; poll
          const v = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.compare(this.x, v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0xe92:
        case 0xeb2: {
          // IMMEDIATE_SBC: R pc -> operand; pc++; A -= operand + not C; poll
          const v = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.sbc(v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0x042:
        case 0x052:
        case 0x062:
        case 0x072:
        case 0x0c2:
        case 0x0d2:
        case 0x0e2:
        case 0x0f2:
        case 0x142:
        case 0x152:
        case 0x162:
        case 0x172:
        case 0x192:
        case 0x1b2:
        case 0x1c2:
        case 0x1d2:
        case 0x1e2:
        case 0x1f2:
        case 0x202:
        case 0x242:
        case 0x252:
        case 0x262:
        case 0x272:
        case 0x2c2:
        case 0x2d2:
        case 0x2e2:
        case 0x2f2:
        case 0x342:
        case 0x352:
        case 0x362:
        case 0x372:
        case 0x392:
        case 0x3b2:
        case 0x3c2:
        case 0x3d2:
        case 0x3e2:
        case 0x3f2:
        case 0x442:
        case 0x452:
        case 0x462:
        case 0x472:
        case 0x4c2:
        case 0x4d2:
        case 0x4e2:
        case 0x4f2:
        case 0x542:
        case 0x552:
        case 0x562:
        case 0x572:
        case 0x592:
        case 0x5b2:
        case 0x5c2:
        case 0x5d2:
        case 0x5e2:
        case 0x5f2:
        case 0x642:
        case 0x652:
        case 0x662:
        case 0x672:
        case 0x6c2:
        case 0x6d2:
        case 0x6e2:
        case 0x6f2:
        case 0x742:
        case 0x752:
        case 0x762:
        case 0x772:
        case 0x792:
        case 0x7b2:
        case 0x7c2:
        case 0x7d2:
        case 0x7e2:
        case 0x7f2:
        case 0x842:
        case 0x852:
        case 0x862:
        case 0x872:
        case 0x8c2:
        case 0x8d2:
        case 0x8e2:
        case 0x8f2:
        case 0x942:
        case 0x952:
        case 0x962:
        case 0x972:
        case 0x992:
        case 0x9b2:
        case 0x9c2:
        case 0x9d2:
        case 0x9e2:
        case 0x9f2:
        case 0xa42:
        case 0xa52:
        case 0xa62:
        case 0xa72:
        case 0xac2:
        case 0xad2:
        case 0xae2:
        case 0xaf2:
        case 0xb42:
        case 0xb52:
        case 0xb62:
        case 0xb72:
        case 0xb92:
        case 0xbb2:
        case 0xbc2:
        case 0xbd2:
        case 0xbe2:
        case 0xbf2:
        case 0xc42:
        case 0xc52:
        case 0xc62:
        case 0xc72:
        case 0xcc2:
        case 0xcd2:
        case 0xce2:
        case 0xcf2:
        case 0xd42:
        case 0xd52:
        case 0xd62:
        case 0xd72:
        case 0xd92:
        case 0xdb2:
        case 0xdc2:
        case 0xdd2:
        case 0xde2:
        case 0xdf2:
        case 0xe42:
        case 0xe52:
        case 0xe62:
        case 0xe72:
        case 0xec2:
        case 0xed2:
        case 0xee2:
        case 0xef2:
        case 0xf42:
        case 0xf52:
        case 0xf62:
        case 0xf72:
        case 0xf92:
        case 0xfb2:
        case 0xfc2:
        case 0xfd2:
        case 0xfe2:
        case 0xff2:
          // OPERAND_LO: R pc -> low byte of ad; pc++
          this.ad = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.state = st + 1;
          break;

        case 0x036:
        case 0x063:
        case 0x073:
        case 0x0e4:
        case 0x0f4:
        case 0x136:
        case 0x164:
        case 0x174:
        case 0x1b5:
        case 0x1e5:
        case 0x1f5:
        case 0x236:
        case 0x263:
        case 0x273:
        case 0x2e4:
        case 0x2f4:
        case 0x336:
        case 0x364:
        case 0x374:
        case 0x3b5:
        case 0x3e5:
        case 0x3f5:
        case 0x436:
        case 0x463:
        case 0x473:
        case 0x4e4:
        case 0x4f4:
        case 0x536:
        case 0x564:
        case 0x574:
        case 0x5b5:
        case 0x5e5:
        case 0x5f5:
        case 0x636:
        case 0x663:
        case 0x673:
        case 0x6e4:
        case 0x6f4:
        case 0x736:
        case 0x764:
        case 0x774:
        case 0x7b5:
        case 0x7e5:
        case 0x7f5:
        case 0xc36:
        case 0xc63:
        case 0xc73:
        case 0xce4:
        case 0xcf4:
        case 0xd36:
        case 0xd64:
        case 0xd74:
        case 0xdb5:
        case 0xde5:
        case 0xdf5:
        case 0xe36:
        case 0xe63:
        case 0xe73:
        case 0xee4:
        case 0xef4:
        case 0xf36:
        case 0xf64:
        case 0xf74:
        case 0xfb5:
        case 0xfe5:
        case 0xff5:
          // RMW_READ: R ad -> d
          this.d = this.read(this.ad);
          this.state = st + 1;
          break;

        case 0x616:
        case 0x653:
        case 0x6d4:
        case 0x716:
        case 0x754:
        case 0x795:
        case 0x7d5: {
          // READ_ADC: R ad -> operand; A += operand + C; poll
          const v = this.read(this.ad);
          this.adc(v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0x216:
        case 0x253:
        case 0x2d4:
        case 0x316:
        case 0x354:
        case 0x395:
        case 0x3d5: {
          // READ_AND: R ad -> operand; A &= operand; poll
          const v = this.read(this.ad);
          this.and(v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0x243:
        case 0x2c4: {
          // READ_BIT: R ad -> operand; Z from A & operand, N and V from operand; poll
          const v = this.read(this.ad);
          this.bit(v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0xc16:
        case 0xc53:
        case 0xcd4:
        case 0xd16:
        case 0xd54:
        case 0xd95:
        case 0xdd5: {
          // READ_CMP: R ad -> operand; compare A with operand; poll
          const v = this.read(this.ad);
          this.compare(this.a, v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0xe43:
        case 0xec4: {
          // READ_CPX: R ad -> operand; compare X with operand; poll
          const v = this.read(this.ad);
          this.compare(this.x, v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0xc43:
        case 0xcc4: {
          // READ_CPY: R ad -> operand; compare Y with operand; poll
          const v = this.read(this.ad);
          this.compare(this.y, v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0x416:
        case 0x453:
        case 0x4d4:
        case 0x516:
        case 0x554:
        case 0x595:
        case 0x5d5: {
          // READ_EOR: R ad -> operand; A ^= operand; poll
          const v = this.read(this.ad);
          this.eor(v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0xa16:
        case 0xa53:
        case 0xad4:
        case 0xb16:
        case 0xb54:
        case 0xb95:
        case 0xbd5: {
          // READ_LDA: R ad -> A; N and Z; poll
          const v = this.read(this.ad);
          this.a = v;
          this.setNZ(v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0xa63:
        case 0xae4:
        case 0xb64:
        case 0xbe5: {
          // READ_LDX: R ad -> X; N and Z; poll
          const v = this.read(this.ad);
          this.x = v;
          this.setNZ(v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0xa43:
        case 0xac4:
        case 0xb44:
        case 0xbc5: {
          // READ_LDY: R ad -> Y; N and Z; poll
          const v = this.read(this.ad);
          this.y = v;
          this.setNZ(v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0x016:
        case 0x053:
        case 0x0d4:
        case 0x116:
        case 0x154:
        case 0x195:
        case 0x1d5: {
          // READ_ORA: R ad -> operand; A |= operand; poll
          const v = this.read(this.ad);
          this.ora(v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0xe16:
        case 0xe53:
        case 0xed4:
        case 0xf16:
        case 0xf54:
        case 0xf95:
        case 0xfd5: {
          // READ_SBC: R ad -> operand; A -= operand + not C; poll
          const v = this.read(this.ad);
          this.sbc(v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0x037:
        case 0x064:
        case 0x074:
        case 0x0e5:
        case 0x0f5:
        case 0x137:
        case 0x165:
        case 0x175:
        case 0x1b6:
        case 0x1e6:
        case 0x1f6:
          // RMW_OLD_ASL: W ad <- old d; d = ASL d
          this.write(this.ad, this.d);
          this.d = this.asl(this.d);
          this.state = st + 1;
          break;

        case 0xc37:
        case 0xc64:
        case 0xc74:
        case 0xce5:
        case 0xcf5:
        case 0xd37:
        case 0xd65:
        case 0xd75:
        case 0xdb6:
        case 0xde6:
        case 0xdf6:
          // RMW_OLD_DEC: W ad <- old d; d = d - 1
          this.write(this.ad, this.d);
          this.d = this.dec(this.d);
          this.state = st + 1;
          break;

        case 0xe37:
        case 0xe64:
        case 0xe74:
        case 0xee5:
        case 0xef5:
        case 0xf37:
        case 0xf65:
        case 0xf75:
        case 0xfb6:
        case 0xfe6:
        case 0xff6:
          // RMW_OLD_INC: W ad <- old d; d = d + 1
          this.write(this.ad, this.d);
          this.d = this.inc(this.d);
          this.state = st + 1;
          break;

        case 0x437:
        case 0x464:
        case 0x474:
        case 0x4e5:
        case 0x4f5:
        case 0x537:
        case 0x565:
        case 0x575:
        case 0x5b6:
        case 0x5e6:
        case 0x5f6:
          // RMW_OLD_LSR: W ad <- old d; d = LSR d
          this.write(this.ad, this.d);
          this.d = this.lsr(this.d);
          this.state = st + 1;
          break;

        case 0x237:
        case 0x264:
        case 0x274:
        case 0x2e5:
        case 0x2f5:
        case 0x337:
        case 0x365:
        case 0x375:
        case 0x3b6:
        case 0x3e6:
        case 0x3f6:
          // RMW_OLD_ROL: W ad <- old d; d = ROL d
          this.write(this.ad, this.d);
          this.d = this.rol(this.d);
          this.state = st + 1;
          break;

        case 0x637:
        case 0x664:
        case 0x674:
        case 0x6e5:
        case 0x6f5:
        case 0x737:
        case 0x765:
        case 0x775:
        case 0x7b6:
        case 0x7e6:
        case 0x7f6:
          // RMW_OLD_ROR: W ad <- old d; d = ROR d
          this.write(this.ad, this.d);
          this.d = this.ror(this.d);
          this.state = st + 1;
          break;

        case 0x065:
        case 0x0e6:
        case 0x166:
        case 0x1e7:
        case 0x265:
        case 0x2e6:
        case 0x366:
        case 0x3e7:
        case 0x465:
        case 0x4e6:
        case 0x566:
        case 0x5e7:
        case 0x665:
        case 0x6e6:
        case 0x766:
        case 0x7e7:
        case 0xc65:
        case 0xce6:
        case 0xd66:
        case 0xde7:
        case 0xe65:
        case 0xee6:
        case 0xf66:
        case 0xfe7:
          // RMW_WRITE_NEW: W ad <- d; poll
          this.write(this.ad, this.d);
          this.poll();
          this.state = FETCH;
          break;

        case 0x816:
        case 0x853:
        case 0x8d4:
        case 0x916:
        case 0x954:
        case 0x995:
        case 0x9d5:
          // STORE_A: W ad <- A; poll
          this.write(this.ad, this.a);
          this.poll();
          this.state = FETCH;
          break;

        case 0x863:
        case 0x8e4:
        case 0x964:
          // STORE_X: W ad <- X; poll
          this.write(this.ad, this.x);
          this.poll();
          this.state = FETCH;
          break;

        case 0x843:
        case 0x8c4:
        case 0x944:
          // STORE_Y: W ad <- Y; poll
          this.write(this.ad, this.y);
          this.poll();
          this.state = FETCH;
          break;

        case 0x143:
        case 0x153:
        case 0x163:
        case 0x173:
        case 0x343:
        case 0x353:
        case 0x363:
        case 0x373:
        case 0x543:
        case 0x553:
        case 0x563:
        case 0x573:
        case 0x743:
        case 0x753:
        case 0x763:
        case 0x773:
        case 0x943:
        case 0x953:
        case 0xb43:
        case 0xb53:
        case 0xd43:
        case 0xd53:
        case 0xd63:
        case 0xd73:
        case 0xf43:
        case 0xf53:
        case 0xf63:
        case 0xf73:
          // ZP_X: R ad (dummy); ad = (ad + X) & $ff
          this.read(this.ad);
          this.ad = (this.ad + this.x) & 0xff;
          this.state = st + 1;
          break;

        case 0x963:
        case 0x973:
        case 0xb63:
        case 0xb73:
          // ZP_Y: R ad (dummy); ad = (ad + Y) & $ff
          this.read(this.ad);
          this.ad = (this.ad + this.y) & 0xff;
          this.state = st + 1;
          break;

        case 0x0c3:
        case 0x0d3:
        case 0x0e3:
        case 0x0f3:
        case 0x2c3:
        case 0x2d3:
        case 0x2e3:
        case 0x2f3:
        case 0x4d3:
        case 0x4e3:
        case 0x4f3:
        case 0x6c3:
        case 0x6d3:
        case 0x6e3:
        case 0x6f3:
        case 0x8c3:
        case 0x8d3:
        case 0x8e3:
        case 0x8f3:
        case 0xac3:
        case 0xad3:
        case 0xae3:
        case 0xaf3:
        case 0xcc3:
        case 0xcd3:
        case 0xce3:
        case 0xcf3:
        case 0xec3:
        case 0xed3:
        case 0xee3:
        case 0xef3:
          // ABS_HI: R pc -> high byte of ad; pc++
          this.ad |= this.read(this.pc) << 8;
          this.pc = (this.pc + 1) & 0xffff;
          this.state = st + 1;
          break;

        case 0x1c3:
        case 0x1d3:
        case 0x1e3:
        case 0x1f3:
        case 0x3c3:
        case 0x3d3:
        case 0x3e3:
        case 0x3f3:
        case 0x5c3:
        case 0x5d3:
        case 0x5e3:
        case 0x5f3:
        case 0x7c3:
        case 0x7d3:
        case 0x7e3:
        case 0x7f3:
        case 0x9c3:
        case 0x9d3:
        case 0xbc3:
        case 0xbd3:
        case 0xdc3:
        case 0xdd3:
        case 0xde3:
        case 0xdf3:
        case 0xfc3:
        case 0xfd3:
        case 0xfe3:
        case 0xff3: {
          // ABS_X: R pc -> high byte of ad; pc++; add X to the low byte, cross = carry
          const lo = (this.ad & 0xff) + this.x;
          this.ad = (this.read(this.pc) << 8) | (lo & 0xff);
          this.pc = (this.pc + 1) & 0xffff;
          this.cross = lo >> 8;
          this.state = st + 1;
          break;
        }

        case 0x193:
        case 0x1b3:
        case 0x393:
        case 0x3b3:
        case 0x593:
        case 0x5b3:
        case 0x793:
        case 0x7b3:
        case 0x993:
        case 0x9b3:
        case 0x9e3:
        case 0x9f3:
        case 0xb93:
        case 0xbb3:
        case 0xbe3:
        case 0xbf3:
        case 0xd93:
        case 0xdb3:
        case 0xf93:
        case 0xfb3: {
          // ABS_Y: R pc -> high byte of ad; pc++; add Y to the low byte, cross = carry
          const lo = (this.ad & 0xff) + this.y;
          this.ad = (this.read(this.pc) << 8) | (lo & 0xff);
          this.pc = (this.pc + 1) & 0xffff;
          this.cross = lo >> 8;
          this.state = st + 1;
          break;
        }

        case 0x135:
        case 0x1b4:
        case 0x1e4:
        case 0x1f4:
        case 0x335:
        case 0x3b4:
        case 0x3e4:
        case 0x3f4:
        case 0x535:
        case 0x5b4:
        case 0x5e4:
        case 0x5f4:
        case 0x735:
        case 0x7b4:
        case 0x7e4:
        case 0x7f4:
        case 0x915:
        case 0x994:
        case 0x9d4:
        case 0xd35:
        case 0xdb4:
        case 0xde4:
        case 0xdf4:
        case 0xf35:
        case 0xfb4:
        case 0xfe4:
        case 0xff4:
          // FIX_DUMMY: R ad (dummy, maybe a page low); fix the high byte when cross
          this.read(this.ad);
          if (this.cross !== 0) this.ad = (this.ad + 0x100) & 0xffff;
          this.state = st + 1;
          break;

        case 0x715:
        case 0x794:
        case 0x7d4: {
          // READ_FIX_ADC: R ad; when cross, fix the high byte and go on, else A += operand + C; poll
          const v = this.read(this.ad);
          if (this.cross !== 0) {
            this.ad = (this.ad + 0x100) & 0xffff;
            this.state = st + 1;
          } else {
            this.adc(v);
            this.poll();
            this.state = FETCH;
          }
          break;
        }

        case 0x315:
        case 0x394:
        case 0x3d4: {
          // READ_FIX_AND: R ad; when cross, fix the high byte and go on, else A &= operand; poll
          const v = this.read(this.ad);
          if (this.cross !== 0) {
            this.ad = (this.ad + 0x100) & 0xffff;
            this.state = st + 1;
          } else {
            this.and(v);
            this.poll();
            this.state = FETCH;
          }
          break;
        }

        case 0xd15:
        case 0xd94:
        case 0xdd4: {
          // READ_FIX_CMP: R ad; when cross, fix the high byte and go on, else compare A with operand; poll
          const v = this.read(this.ad);
          if (this.cross !== 0) {
            this.ad = (this.ad + 0x100) & 0xffff;
            this.state = st + 1;
          } else {
            this.compare(this.a, v);
            this.poll();
            this.state = FETCH;
          }
          break;
        }

        case 0x515:
        case 0x594:
        case 0x5d4: {
          // READ_FIX_EOR: R ad; when cross, fix the high byte and go on, else A ^= operand; poll
          const v = this.read(this.ad);
          if (this.cross !== 0) {
            this.ad = (this.ad + 0x100) & 0xffff;
            this.state = st + 1;
          } else {
            this.eor(v);
            this.poll();
            this.state = FETCH;
          }
          break;
        }

        case 0xb15:
        case 0xb94:
        case 0xbd4: {
          // READ_FIX_LDA: R ad; when cross, fix the high byte and go on, else A = operand; poll
          const v = this.read(this.ad);
          if (this.cross !== 0) {
            this.ad = (this.ad + 0x100) & 0xffff;
            this.state = st + 1;
          } else {
            this.a = v;
            this.setNZ(v);
            this.poll();
            this.state = FETCH;
          }
          break;
        }

        case 0xbe4: {
          // READ_FIX_LDX: R ad; when cross, fix the high byte and go on, else X = operand; poll
          const v = this.read(this.ad);
          if (this.cross !== 0) {
            this.ad = (this.ad + 0x100) & 0xffff;
            this.state = st + 1;
          } else {
            this.x = v;
            this.setNZ(v);
            this.poll();
            this.state = FETCH;
          }
          break;
        }

        case 0xbc4: {
          // READ_FIX_LDY: R ad; when cross, fix the high byte and go on, else Y = operand; poll
          const v = this.read(this.ad);
          if (this.cross !== 0) {
            this.ad = (this.ad + 0x100) & 0xffff;
            this.state = st + 1;
          } else {
            this.y = v;
            this.setNZ(v);
            this.poll();
            this.state = FETCH;
          }
          break;
        }

        case 0x115:
        case 0x194:
        case 0x1d4: {
          // READ_FIX_ORA: R ad; when cross, fix the high byte and go on, else A |= operand; poll
          const v = this.read(this.ad);
          if (this.cross !== 0) {
            this.ad = (this.ad + 0x100) & 0xffff;
            this.state = st + 1;
          } else {
            this.ora(v);
            this.poll();
            this.state = FETCH;
          }
          break;
        }

        case 0xf15:
        case 0xf94:
        case 0xfd4: {
          // READ_FIX_SBC: R ad; when cross, fix the high byte and go on, else A -= operand + not C; poll
          const v = this.read(this.ad);
          if (this.cross !== 0) {
            this.ad = (this.ad + 0x100) & 0xffff;
            this.state = st + 1;
          } else {
            this.sbc(v);
            this.poll();
            this.state = FETCH;
          }
          break;
        }

        case 0x012:
        case 0x032:
        case 0x112:
        case 0x132:
        case 0x212:
        case 0x232:
        case 0x312:
        case 0x332:
        case 0x412:
        case 0x432:
        case 0x512:
        case 0x532:
        case 0x612:
        case 0x632:
        case 0x712:
        case 0x732:
        case 0x812:
        case 0x832:
        case 0x912:
        case 0x932:
        case 0xa12:
        case 0xa32:
        case 0xb12:
        case 0xb32:
        case 0xc12:
        case 0xc32:
        case 0xd12:
        case 0xd32:
        case 0xe12:
        case 0xe32:
        case 0xf12:
        case 0xf32:
          // POINTER: R pc -> ptr; pc++
          this.ptr = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.state = st + 1;
          break;

        case 0x013:
        case 0x033:
        case 0x213:
        case 0x233:
        case 0x413:
        case 0x433:
        case 0x613:
        case 0x633:
        case 0x813:
        case 0x833:
        case 0xa13:
        case 0xa33:
        case 0xc13:
        case 0xc33:
        case 0xe13:
        case 0xe33:
          // POINTER_X: R ptr (dummy); ptr = ptr + X in page zero
          this.read(this.ptr);
          this.ptr = (this.ptr + this.x) & 0xff;
          this.state = st + 1;
          break;

        case 0x014:
        case 0x034:
        case 0x113:
        case 0x133:
        case 0x214:
        case 0x234:
        case 0x313:
        case 0x333:
        case 0x414:
        case 0x434:
        case 0x513:
        case 0x533:
        case 0x614:
        case 0x634:
        case 0x713:
        case 0x733:
        case 0x814:
        case 0x834:
        case 0x913:
        case 0x933:
        case 0xa14:
        case 0xa34:
        case 0xb13:
        case 0xb33:
        case 0xc14:
        case 0xc34:
        case 0xd13:
        case 0xd33:
        case 0xe14:
        case 0xe34:
        case 0xf13:
        case 0xf33:
          // POINTER_LO: R ptr -> low byte of ad; ptr++ in page zero
          this.ad = this.read(this.ptr);
          this.ptr = (this.ptr + 1) & 0xff;
          this.state = st + 1;
          break;

        case 0x015:
        case 0x035:
        case 0x215:
        case 0x235:
        case 0x415:
        case 0x435:
        case 0x615:
        case 0x635:
        case 0x815:
        case 0x835:
        case 0xa15:
        case 0xa35:
        case 0xc15:
        case 0xc35:
        case 0xe15:
        case 0xe35:
          // POINTER_HI: R ptr -> high byte of ad
          this.ad |= this.read(this.ptr) << 8;
          this.state = st + 1;
          break;

        case 0x114:
        case 0x134:
        case 0x314:
        case 0x334:
        case 0x514:
        case 0x534:
        case 0x714:
        case 0x734:
        case 0x914:
        case 0x934:
        case 0xb14:
        case 0xb34:
        case 0xd14:
        case 0xd34:
        case 0xf14:
        case 0xf34: {
          // POINTER_HI_Y: R ptr -> high byte of ad; add Y to the low byte, cross = carry
          const lo = (this.ad & 0xff) + this.y;
          this.ad = (this.read(this.ptr) << 8) | (lo & 0xff);
          this.cross = lo >> 8;
          this.state = st + 1;
          break;
        }

        case 0x102:
          // BRANCH_BPL: R pc -> offset; pc++; poll; taken when N is clear
          this.d = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.poll();
          this.state = (this.p & 0x80) === 0 ? st + 1 : FETCH;
          break;

        case 0x302:
          // BRANCH_BMI: R pc -> offset; pc++; poll; taken when N is set
          this.d = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.poll();
          this.state = (this.p & 0x80) !== 0 ? st + 1 : FETCH;
          break;

        case 0x502:
          // BRANCH_BVC: R pc -> offset; pc++; poll; taken when V is clear
          this.d = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.poll();
          this.state = (this.p & 0x40) === 0 ? st + 1 : FETCH;
          break;

        case 0x702:
          // BRANCH_BVS: R pc -> offset; pc++; poll; taken when V is set
          this.d = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.poll();
          this.state = (this.p & 0x40) !== 0 ? st + 1 : FETCH;
          break;

        case 0x902:
          // BRANCH_BCC: R pc -> offset; pc++; poll; taken when C is clear
          this.d = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.poll();
          this.state = (this.p & 0x01) === 0 ? st + 1 : FETCH;
          break;

        case 0xb02:
          // BRANCH_BCS: R pc -> offset; pc++; poll; taken when C is set
          this.d = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.poll();
          this.state = (this.p & 0x01) !== 0 ? st + 1 : FETCH;
          break;

        case 0xd02:
          // BRANCH_BNE: R pc -> offset; pc++; poll; taken when Z is clear
          this.d = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.poll();
          this.state = (this.p & 0x02) === 0 ? st + 1 : FETCH;
          break;

        case 0xf02:
          // BRANCH_BEQ: R pc -> offset; pc++; poll; taken when Z is set
          this.d = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.poll();
          this.state = (this.p & 0x02) !== 0 ? st + 1 : FETCH;
          break;

        case 0x103:
        case 0x303:
        case 0x503:
        case 0x703:
        case 0x903:
        case 0xb03:
        case 0xd03:
        case 0xf03: {
          // BRANCH_TAKEN: R pc; pc += offset; done unless the page changed
          this.read(this.pc);
          const old = this.pc;
          this.pc = (this.pc + ((this.d << 24) >> 24)) & 0xffff;
          this.state = ((old ^ this.pc) & 0xff00) === 0 ? FETCH : st + 1;
          break;
        }

        case 0x104:
        case 0x304:
        case 0x504:
        case 0x704:
        case 0x904:
        case 0xb04:
        case 0xd04:
        case 0xf04:
          // BRANCH_FIX: R pc -/+ $100 (the target before its high byte is fixed); poll again
          this.read((this.d & 0x80) !== 0 ? (this.pc + 0x100) & 0xffff : (this.pc - 0x100) & 0xffff);
          this.pollAgain();
          this.state = FETCH;
          break;

        case 0x082:
        case 0x282:
        case 0x402:
        case 0x482:
        case 0x602:
        case 0x682:
        case 0x1001:
        case 0x1002:
        case 0x1012:
        case 0x1022:
          // DUMMY_PC: R pc (dummy)
          this.read(this.pc);
          this.state = st + 1;
          break;

        case 0x483:
          // PUSH_A: W stack <- A; s--; poll
          this.write(0x100 | this.s, this.a);
          this.s = (this.s - 1) & 0xff;
          this.poll();
          this.state = FETCH;
          break;

        case 0x083:
          // PUSH_P: W stack <- P with B and bit 5 set; s--; poll
          this.write(0x100 | this.s, this.p | 0x30);
          this.s = (this.s - 1) & 0xff;
          this.poll();
          this.state = FETCH;
          break;

        case 0x283:
        case 0x403:
        case 0x603:
        case 0x683:
          // STACK_DUMMY: R stack (dummy); s++
          this.read(0x100 | this.s);
          this.s = (this.s + 1) & 0xff;
          this.state = st + 1;
          break;

        case 0x684:
          // PULL_A: R stack -> A; set N and Z; poll
          this.a = this.read(0x100 | this.s);
          this.setNZ(this.a);
          this.poll();
          this.state = FETCH;
          break;

        case 0x284:
          // PULL_P: poll before P is pulled; R stack -> P
          this.poll();
          this.p = this.read(0x100 | this.s) & 0xcf;
          this.state = FETCH;
          break;

        case 0x206:
        case 0x4c3:
          // JUMP: R pc -> high byte of pc, low byte from ad; poll
          this.pc = (this.read(this.pc) << 8) | this.ad;
          this.poll();
          this.state = FETCH;
          break;

        case 0x6c4:
          // JMP_IND_LO: R ad -> low byte of pc; the pointer's low byte wraps within its page
          this.pc = (this.pc & 0xff00) | this.read(this.ad);
          this.ad = (this.ad & 0xff00) | ((this.ad + 1) & 0xff);
          this.state = st + 1;
          break;

        case 0x6c5:
          // JMP_IND_HI: R ad -> high byte of pc; poll
          this.pc = (this.read(this.ad) << 8) | (this.pc & 0xff);
          this.poll();
          this.state = FETCH;
          break;

        case 0x203:
          // JSR_STACK: R stack (dummy)
          this.read(0x100 | this.s);
          this.state = st + 1;
          break;

        case 0x003:
        case 0x204:
        case 0x1013:
        case 0x1023:
          // PUSH_PCH: W stack <- high byte of pc; s--
          this.write(0x100 | this.s, this.pc >> 8);
          this.s = (this.s - 1) & 0xff;
          this.state = st + 1;
          break;

        case 0x004:
        case 0x205:
        case 0x1014:
        case 0x1024:
          // PUSH_PCL: W stack <- low byte of pc; s--
          this.write(0x100 | this.s, this.pc & 0xff);
          this.s = (this.s - 1) & 0xff;
          this.state = st + 1;
          break;

        case 0x405:
        case 0x604:
          // PULL_PCL: R stack -> low byte of pc; s++
          this.pc = (this.pc & 0xff00) | this.read(0x100 | this.s);
          this.s = (this.s + 1) & 0xff;
          this.state = st + 1;
          break;

        case 0x605:
          // RTS_PCH: R stack -> high byte of pc
          this.pc = (this.read(0x100 | this.s) << 8) | (this.pc & 0xff);
          this.state = st + 1;
          break;

        case 0x606:
          // RTS_INC: R pc (dummy); pc++; poll
          this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.poll();
          this.state = FETCH;
          break;

        case 0x404:
          // RTI_P: R stack -> P; s++
          this.p = this.read(0x100 | this.s) & 0xcf;
          this.s = (this.s + 1) & 0xff;
          this.state = st + 1;
          break;

        case 0x406:
          // RTI_PCH: R stack -> high byte of pc; poll (sees the I that cycle 4 pulled)
          this.pc = (this.read(0x100 | this.s) << 8) | (this.pc & 0xff);
          this.poll();
          this.state = FETCH;
          break;

        case 0x002:
          // BRK_PC: R pc (dummy); pc++
          this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.state = st + 1;
          break;

        case 0x005:
          // BRK_P: choose the vector (an NMI seen so far hijacks it); W stack <- P with B and bit 5 set; s--
          if (this.nmiSeen !== 0) {
            this.nmiSeen = 0;
            this.ad = 0xfffa;
          } else {
            this.ad = 0xfffe;
          }
          this.write(0x100 | this.s, this.p | 0x30);
          this.s = (this.s - 1) & 0xff;
          this.state = st + 1;
          break;

        case 0x006:
        case 0x1006:
        case 0x1016:
        case 0x1026:
          // VECTOR_LO: R vector -> low byte of pc; set I
          this.pc = (this.pc & 0xff00) | this.read(this.ad);
          this.p |= 0x04;
          this.state = st + 1;
          break;

        case 0x007:
          // BRK_VECTOR_HI: R vector + 1 -> high byte of pc; poll the IRQ only
          this.pc = (this.read((this.ad + 1) & 0xffff) << 8) | (this.pc & 0xff);
          this.doIrq = this.irqSeen & ((this.p >> 2) ^ 1) & 1;
          this.doNmi = 0;
          this.state = FETCH;
          break;

        case 0x1015:
          // IRQ_P: choose the vector (an NMI seen so far hijacks it); W stack <- P with B clear and bit 5 set; s--
          if (this.nmiSeen !== 0) {
            this.nmiSeen = 0;
            this.ad = 0xfffa;
          } else {
            this.ad = 0xfffe;
          }
          this.write(0x100 | this.s, this.p | 0x20);
          this.s = (this.s - 1) & 0xff;
          this.state = st + 1;
          break;

        case 0x1025:
          // NMI_P: W stack <- P with B clear and bit 5 set; s--
          this.ad = 0xfffa;
          this.write(0x100 | this.s, this.p | 0x20);
          this.s = (this.s - 1) & 0xff;
          this.state = st + 1;
          break;

        case 0x1007:
        case 0x1017:
        case 0x1027:
          // VECTOR_HI: R vector + 1 -> high byte of pc; no poll
          this.pc = (this.read((this.ad + 1) & 0xffff) << 8) | (this.pc & 0xff);
          this.state = FETCH;
          break;

        case 0x1003:
        case 0x1004:
        case 0x1005:
          // RESET_STACK: R stack (the push is suppressed); s--
          this.read(0x100 | this.s);
          this.s = (this.s - 1) & 0xff;
          this.state = st + 1;
          break;

        case 0x038:
        case 0x075:
        case 0x0f6:
        case 0x138:
        case 0x176:
        case 0x1b7:
        case 0x1f7:
          // RMW_NEW_SLO: W ad <- d; A |= d; poll
          this.write(this.ad, this.d);
          this.ora(this.d);
          this.poll();
          this.state = FETCH;
          break;

        case 0x238:
        case 0x275:
        case 0x2f6:
        case 0x338:
        case 0x376:
        case 0x3b7:
        case 0x3f7:
          // RMW_NEW_RLA: W ad <- d; A &= d; poll
          this.write(this.ad, this.d);
          this.and(this.d);
          this.poll();
          this.state = FETCH;
          break;

        case 0x438:
        case 0x475:
        case 0x4f6:
        case 0x538:
        case 0x576:
        case 0x5b7:
        case 0x5f7:
          // RMW_NEW_SRE: W ad <- d; A ^= d; poll
          this.write(this.ad, this.d);
          this.eor(this.d);
          this.poll();
          this.state = FETCH;
          break;

        case 0x638:
        case 0x675:
        case 0x6f6:
        case 0x738:
        case 0x776:
        case 0x7b7:
        case 0x7f7:
          // RMW_NEW_RRA: W ad <- d; A += d + C; poll
          this.write(this.ad, this.d);
          this.adc(this.d);
          this.poll();
          this.state = FETCH;
          break;

        case 0xc38:
        case 0xc75:
        case 0xcf6:
        case 0xd38:
        case 0xd76:
        case 0xdb7:
        case 0xdf7:
          // RMW_NEW_DCP: W ad <- d; compare A with d; poll
          this.write(this.ad, this.d);
          this.compare(this.a, this.d);
          this.poll();
          this.state = FETCH;
          break;

        case 0xe38:
        case 0xe75:
        case 0xef6:
        case 0xf38:
        case 0xf76:
        case 0xfb7:
        case 0xff7:
          // RMW_NEW_ISC: W ad <- d; A -= d + not C; poll
          this.write(this.ad, this.d);
          this.sbc(this.d);
          this.poll();
          this.state = FETCH;
          break;

        case 0xa36:
        case 0xa73:
        case 0xaf4:
        case 0xb36:
        case 0xb74:
        case 0xbf5: {
          // READ_LAX: R ad -> A and X; N and Z; poll
          const v = this.read(this.ad);
          this.x = v;
          this.a = v;
          this.setNZ(v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0xb35:
        case 0xbf4: {
          // READ_FIX_LAX: R ad; when cross, fix the high byte and go on, else A and X = operand; poll
          const v = this.read(this.ad);
          if (this.cross !== 0) {
            this.ad = (this.ad + 0x100) & 0xffff;
            this.state = st + 1;
          } else {
            this.x = v;
            this.a = v;
            this.setNZ(v);
            this.poll();
            this.state = FETCH;
          }
          break;
        }

        case 0xbb5: {
          // READ_LAS: R ad -> operand; A, X and S = operand & S; N and Z; poll
          const v = this.read(this.ad);
          const r = v & this.s;
          this.s = r;
          this.x = r;
          this.a = r;
          this.setNZ(r);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0xbb4: {
          // READ_FIX_LAS: R ad; when cross, fix the high byte and go on, else A, X and S = operand & S; poll
          const v = this.read(this.ad);
          if (this.cross !== 0) {
            this.ad = (this.ad + 0x100) & 0xffff;
            this.state = st + 1;
          } else {
            const r = v & this.s;
            this.s = r;
            this.x = r;
            this.a = r;
            this.setNZ(r);
            this.poll();
            this.state = FETCH;
          }
          break;
        }

        case 0x043:
        case 0x0c4:
        case 0x144:
        case 0x1c5:
        case 0x344:
        case 0x3c5:
        case 0x443:
        case 0x544:
        case 0x5c5:
        case 0x643:
        case 0x744:
        case 0x7c5:
        case 0xd44:
        case 0xdc5:
        case 0xf44:
        case 0xfc5:
          // READ_NOP: R ad (the value is unused); poll
          this.read(this.ad);
          this.poll();
          this.state = FETCH;
          break;

        case 0x1c4:
        case 0x3c4:
        case 0x5c4:
        case 0x7c4:
        case 0xdc4:
        case 0xfc4:
          // READ_FIX_NOP: R ad; when cross, fix the high byte and go on, else poll
          this.read(this.ad);
          if (this.cross !== 0) {
            this.ad = (this.ad + 0x100) & 0xffff;
            this.state = st + 1;
          } else {
            this.poll();
            this.state = FETCH;
          }
          break;

        case 0x836:
        case 0x873:
        case 0x8f4:
        case 0x974:
          // STORE_AX: W ad <- A & X; poll
          this.write(this.ad, this.a & this.x);
          this.poll();
          this.state = FETCH;
          break;

        case 0x0b2:
        case 0x2b2: {
          // IMMEDIATE_ANC: R pc -> operand; pc++; A &= operand; C = N; poll
          const v = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.and(v);
          this.p = (this.p & 0xfe) | (this.p >> 7);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0x4b2: {
          // IMMEDIATE_ALR: R pc -> operand; pc++; A &= operand; A = A >> 1; poll
          const v = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.and(v);
          this.a = this.lsr(this.a);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0x6b2: {
          // IMMEDIATE_ARR: R pc -> operand; pc++; A = (A & operand) ror 1, flags as ARR sets them; poll
          const v = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.arr(v);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0xcb2: {
          // IMMEDIATE_SBX: R pc -> operand; pc++; X = (A & X) - operand, C as CMP sets it; poll
          const v = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          const t = this.a & this.x;
          const r = (t - v) & 0xff;
          this.p = (this.p & 0xfe) | (t >= v ? 0x01 : 0);
          this.setNZ(r);
          this.x = r;
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0x802:
        case 0x822:
        case 0x892:
        case 0xc22:
        case 0xe22: {
          // IMMEDIATE_NOP: R pc (the value is unused); pc++; poll
          this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0x8b2: {
          // IMMEDIATE_ANE: R pc -> operand; pc++; A = (A | aneMagic) & X & operand; poll
          const v = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          this.a = (this.a | this.aneMagic) & this.x & v;
          this.setNZ(this.a);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0xab2: {
          // IMMEDIATE_LXA: R pc -> operand; pc++; A = X = (A | lxaMagic) & operand; poll
          const v = this.read(this.pc);
          this.pc = (this.pc + 1) & 0xffff;
          const r = (this.a | this.lxaMagic) & v;
          this.x = r;
          this.a = r;
          this.setNZ(r);
          this.poll();
          this.state = FETCH;
          break;
        }

        case 0x935:
        case 0x9f4: {
          // SH_SHA: R ad (dummy); d = A & X, & (high byte + 1) unless held; when cross, the high byte becomes that
          this.read(this.ad);
          const h = this.ad >> 8;
          const value = this.a & this.x;
          this.d = this.held !== 0 ? value : value & (h + 1);
          if (this.cross !== 0) this.ad = ((value & (h + 1)) << 8) | (this.ad & 0xff);
          this.state = st + 1;
          break;
        }

        case 0x9b4: {
          // SH_TAS: R ad (dummy); S = A & X; d = S, & (high byte + 1) unless held; when cross,
          // the high byte becomes that
          this.read(this.ad);
          const h = this.ad >> 8;
          this.s = this.a & this.x;
          const value = this.a & this.x;
          this.d = this.held !== 0 ? value : value & (h + 1);
          if (this.cross !== 0) this.ad = ((value & (h + 1)) << 8) | (this.ad & 0xff);
          this.state = st + 1;
          break;
        }

        case 0x9c4: {
          // SH_SHY: R ad (dummy); d = Y, & (high byte + 1) unless held; when cross, the high byte becomes that
          this.read(this.ad);
          const h = this.ad >> 8;
          const value = this.y;
          this.d = this.held !== 0 ? value : value & (h + 1);
          if (this.cross !== 0) this.ad = ((value & (h + 1)) << 8) | (this.ad & 0xff);
          this.state = st + 1;
          break;
        }

        case 0x9e4: {
          // SH_SHX: R ad (dummy); d = X, & (high byte + 1) unless held; when cross, the high byte becomes that
          this.read(this.ad);
          const h = this.ad >> 8;
          const value = this.x;
          this.d = this.held !== 0 ? value : value & (h + 1);
          if (this.cross !== 0) this.ad = ((value & (h + 1)) << 8) | (this.ad & 0xff);
          this.state = st + 1;
          break;
        }

        case 0x936:
        case 0x9b5:
        case 0x9c5:
        case 0x9e5:
        case 0x9f5:
          // STORE_D: W ad <- d; poll
          this.write(this.ad, this.d);
          this.poll();
          this.state = FETCH;
          break;

        case 0x022:
        case 0x122:
        case 0x222:
        case 0x322:
        case 0x422:
        case 0x522:
        case 0x622:
        case 0x722:
        case 0x922:
        case 0xb22:
        case 0xd22:
        case 0xf22:
          // JAM_HALT: R pc (pc stays); jammed
          this.read(this.pc);
          this.jammed = 1;
          this.kind = KIND_JAM;
          this.state = st + 1;
          break;

        case 0x023:
        case 0x123:
        case 0x223:
        case 0x323:
        case 0x423:
        case 0x523:
        case 0x623:
        case 0x723:
        case 0x923:
        case 0xb23:
        case 0xd23:
        case 0xf23:
          // JAM_FFFF: R $ffff
          this.read(0xffff);
          this.kind = KIND_JAM;
          this.state = st + 1;
          break;

        case 0x024:
        case 0x025:
        case 0x124:
        case 0x125:
        case 0x224:
        case 0x225:
        case 0x324:
        case 0x325:
        case 0x424:
        case 0x425:
        case 0x524:
        case 0x525:
        case 0x624:
        case 0x625:
        case 0x724:
        case 0x725:
        case 0x924:
        case 0x925:
        case 0xb24:
        case 0xb25:
        case 0xd24:
        case 0xd25:
        case 0xf24:
        case 0xf25:
          // JAM_FFFE: R $fffe
          this.read(0xfffe);
          this.kind = KIND_JAM;
          this.state = st + 1;
          break;

        case 0x026:
        case 0x126:
        case 0x226:
        case 0x326:
        case 0x426:
        case 0x526:
        case 0x626:
        case 0x726:
        case 0x926:
        case 0xb26:
        case 0xd26:
        case 0xf26:
          // JAM_ENTER: R $ffff; enter the jam loop
          this.read(0xffff);
          this.kind = KIND_JAM;
          this.state = 0x1030;
          break;

        case 0x1030:
          // JAM_LOOP: R $ffff, forever
          this.read(0xffff);
          this.kind = KIND_JAM;
          break;

        default:
          noStep(st);
      }
      this.held = 0;
    }
    // Sample the lines, held or not. sampleLines() holds a copy of these four statements, for the sample after the
    // expansion port's step (ADR-1027): a change to one changes the other. A copy keeps a call out of every cycle.
    const nmi = lines.nmiLine !== 0 ? 1 : 0;
    if (nmi > this.nmiLevel) this.nmiSeen = 1;
    this.nmiLevel = nmi;
    this.irqSeen = lines.irqLine !== 0 ? 1 : 0;
  }

  /**
   * Samples the IRQ and NMI lines again, as the end of `cycle()` does. The loop calls it after a step that follows
   * the CPU's in a cycle and can change a line, the expansion port's, so a poll in the next cycle sees the change
   * (ADR-1027).
   */
  sampleLines(): void {
    const lines = this.lines;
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

  // Peddle's write8 into memory: every write goes through here.
  private write(address: number, value: number): void {
    this.addr = address;
    this.data = value;
    this.kind = KIND_WRITE;
    this.bus.write(address, value);
  }

  // Peddle's POLL_INT (docs/designs/cpu.md, section 6.2).
  private poll(): void {
    this.doIrq = this.irqSeen & ((this.p >> 2) ^ 1) & 1;
    this.doNmi = this.nmiSeen;
  }

  // Peddle's POLL_INT_AGAIN: the second poll of a page-crossing branch keeps what the first found.
  private pollAgain(): void {
    this.doIrq |= this.irqSeen & ((this.p >> 2) ^ 1) & 1;
    this.doNmi |= this.nmiSeen;
  }

  // Peddle's setN and setZ.
  private setNZ(v: number): void {
    this.p = (this.p & 0x7d) | (v & 0x80) | (v === 0 ? 0x02 : 0);
  }

  // Peddle's ORA case: loadA(reg.a | op).
  private ora(v: number): void {
    this.a |= v;
    this.setNZ(this.a);
  }

  // Peddle's AND case: loadA(reg.a & op).
  private and(v: number): void {
    this.a &= v;
    this.setNZ(this.a);
  }

  // Peddle's EOR case: loadA(reg.a ^ op).
  private eor(v: number): void {
    this.a ^= v;
    this.setNZ(this.a);
  }

  // Peddle's adc, adcBinary and adcBcd.
  private adc(v: number): void {
    const a = this.a;
    const c = this.p & 0x01;
    if ((this.p & 0x08) === 0) {
      const sum = a + v + c;
      const r = sum & 0xff;
      this.a = r;
      this.setNZ(r);
      this.p =
        (this.p & 0xbe) | (sum > 0xff ? 0x01 : 0) | (((a ^ v) & 0x80) === 0 && ((a ^ r) & 0x80) !== 0 ? 0x40 : 0);
    } else {
      let lo = (a & 0x0f) + (v & 0x0f) + c;
      if (lo > 9) lo += 6;
      let hi = (a >> 4) + (v >> 4) + (lo > 0x0f ? 1 : 0);
      const z = ((a + v + c) & 0xff) === 0 ? 0x02 : 0;
      const n = hi & 0x08 ? 0x80 : 0;
      const o = (((hi << 4) ^ a) & 0x80) !== 0 && ((a ^ v) & 0x80) === 0 ? 0x40 : 0;
      if (hi > 9) hi += 6;
      this.a = ((hi << 4) | (lo & 0x0f)) & 0xff;
      this.p = (this.p & 0x3c) | z | n | o | (hi > 0x0f ? 0x01 : 0);
    }
  }

  // Peddle's sbc, sbcBinary and sbcBcd.
  private sbc(v: number): void {
    const a = this.a;
    const borrow = (this.p & 0x01) ^ 1;
    const sum = a - v - borrow;
    const r = sum & 0xff;
    const o = ((a ^ r) & 0x80) !== 0 && ((a ^ v) & 0x80) !== 0 ? 0x40 : 0;
    if ((this.p & 0x08) === 0) {
      this.a = r;
    } else {
      let lo = (a & 0x0f) - (v & 0x0f) - borrow;
      let hi = (a >> 4) - (v >> 4);
      if (lo & 0x10) {
        lo -= 6;
        hi -= 1;
      }
      if (hi & 0x10) hi -= 6;
      this.a = ((hi << 4) | (lo & 0x0f)) & 0xff;
    }
    this.p = (this.p & 0x3c) | (sum >= 0 ? 0x01 : 0) | o | (r & 0x80) | (r === 0 ? 0x02 : 0);
  }

  // ARR (docs/designs/cpu.md, section 9.2): A = (A & v) ror 1, with its own flags; decimal mode follows
  // 64doc's routine.
  private arr(v: number): void {
    const c = this.p & 0x01;
    const t = this.a & v;
    let r = (t >> 1) | (c << 7);
    if ((this.p & 0x08) === 0) {
      this.a = r;
      this.p =
        (this.p & 0x3c) | (r & 0x80) | (r === 0 ? 0x02 : 0) | ((r >> 6) & 0x01) | ((((r >> 6) ^ (r >> 5)) & 0x01) << 6);
    } else {
      let flags = (c << 7) | (r === 0 ? 0x02 : 0) | ((t ^ r) & 0x40);
      if ((t & 0x0f) + (t & 0x01) > 5) {
        r = (r & 0xf0) | ((r + 6) & 0x0f);
      }
      if ((t >> 4) + ((t >> 4) & 0x01) > 5) {
        flags |= 0x01;
        r = (r + 0x60) & 0xff;
      }
      this.a = r;
      this.p = (this.p & 0x3c) | flags;
    }
  }

  // Peddle's cmp.
  private compare(register: number, v: number): void {
    const t = (register - v) & 0xff;
    this.p = (this.p & 0x7c) | (register >= v ? 0x01 : 0) | (t & 0x80) | (t === 0 ? 0x02 : 0);
  }

  // Peddle's BIT case: Z from A & operand, N and V from bits 7 and 6 of the operand.
  private bit(v: number): void {
    this.p = (this.p & 0x3d) | (v & 0xc0) | ((this.a & v) === 0 ? 0x02 : 0);
  }

  // Peddle's INC case: N and Z from the incremented byte.
  private inc(v: number): number {
    const r = (v + 1) & 0xff;
    this.setNZ(r);
    return r;
  }

  // Peddle's DEC case: N and Z from the decremented byte.
  private dec(v: number): number {
    const r = (v - 1) & 0xff;
    this.setNZ(r);
    return r;
  }

  // Peddle's ASL case: the old bit 7 goes to C.
  private asl(v: number): number {
    const r = (v << 1) & 0xff;
    this.setNZ(r);
    this.p = (this.p & 0xfe) | (v >> 7);
    return r;
  }

  // Peddle's LSR case: the old bit 0 goes to C.
  private lsr(v: number): number {
    const r = v >> 1;
    this.setNZ(r);
    this.p = (this.p & 0xfe) | (v & 0x01);
    return r;
  }

  // Peddle's ROL case: the old C enters bit 0, the old bit 7 goes to C.
  private rol(v: number): number {
    const r = ((v << 1) | (this.p & 0x01)) & 0xff;
    this.setNZ(r);
    this.p = (this.p & 0xfe) | (v >> 7);
    return r;
  }

  // Peddle's ROR case: the old C enters bit 7, the old bit 0 goes to C.
  private ror(v: number): number {
    const r = (v >> 1) | ((this.p & 0x01) << 7);
    this.setNZ(r);
    this.p = (this.p & 0xfe) | (v & 0x01);
    return r;
  }
}
