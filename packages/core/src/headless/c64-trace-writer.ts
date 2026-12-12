// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The trace lines of scope `c64`: docs/designs/emulator-design.md section 11.2 and docs/designs/cpu.md section 11. A
// line is the bus and CPU columns of scope `cpu`, then the VIC-II's, both CIAs' and the processor port's.

import { KIND_FETCH, KIND_HELD, KIND_WRITE, STATE_RESET_VECTOR } from '../cpu/cpu-states.ts';
import { CORE_VERSION } from '../index.ts';
import type { C64Machine } from '../machine.ts';
import type { TraceSink } from './trace-writer.ts';

/** The buffer is handed to the sink once it holds this many characters. */
const CHUNK_CHARS = 65_536;

/** Bit 4 of a CIA's control registers, the force-load strobe, which reads back as 0. */
const CIA_STROBE = 0x10;

/** The VIC-II's interrupt register, `$D019`. */
const VIC_IRR = 0x19;

const HEX2: string[] = [];
for (let i = 0; i < 256; i++) {
  HEX2.push(i.toString(16).padStart(2, '0'));
}

function hex2(value: number): string {
  return HEX2[value & 0xff]!;
}

function hex4(value: number): string {
  return HEX2[(value >> 8) & 0xff]! + HEX2[value & 0xff]!;
}

/** Writes the header and one line per cycle; a held cycle waits for the address of the next line written. */
export class C64TraceWriter {
  private readonly sink: TraceSink;
  private buffer = '';
  private beforeVector = false;
  private readonly heldCycles: number[] = [];
  private readonly heldRests: string[] = [];

  constructor(sink: TraceSink) {
    this.sink = sink;
  }

  header(startSha256: string): void {
    const json = JSON.stringify({
      v: 1,
      scope: 'c64',
      producer: `ncode-c64 ${CORE_VERSION}`,
      model: '6569',
      columns: ['bus', 'cpu', 'vic', 'cia1', 'cia2', 'port'],
      start: startSha256,
    });
    this.emit(`#ncode-c64-trace ${json}\n`);
  }

  /**
   * A reset sequence starts with the next cycle: every cycle before its vector read is written as `x`, the cycles RDY
   * holds among them (docs/designs/cpu.md, section 11).
   */
  resetSequence(): void {
    this.beforeVector = true;
  }

  /** Writes the line of `cycle`, after the CPU's step. */
  cycle(cycle: number, m: C64Machine): void {
    const cpu = m.cpu;
    const lines = m.clock.lines;
    const vic = m.vic;
    const cia1 = m.cia1;
    const cia2 = m.cia2;
    const bus = m.bus;
    const l =
      (lines.irqLine !== 0 ? 1 : 0) |
      (lines.nmiLine !== 0 ? 2 : 0) |
      (lines.baLow !== 0 ? 4 : 0) |
      (vic.holdsBus ? 8 : 0);
    const tail =
      ` v ${vic.raster.toString(16).padStart(3, '0')} ${hex2(vic.lineCycle)} ${hex2(vic.read(VIC_IRR))}` +
      ` 1 ${hex4(cia1.counterA)} ${hex4(cia1.counterB)} ${hex2(cia1.icr)} ${hex2(cia1.cra & ~CIA_STROBE)}` +
      ` ${hex2(cia1.crb & ~CIA_STROBE)}` +
      ` 2 ${hex4(cia2.counterA)} ${hex4(cia2.counterB)} ${hex2(cia2.icr)} ${hex2(cia2.cra & ~CIA_STROBE)}` +
      ` ${hex2(cia2.crb & ~CIA_STROBE)}` +
      ` p ${hex2(bus.direction)} ${hex2(bus.readPort())}`;
    if (this.beforeVector) {
      this.release('----');
      this.emit(`${cycle} b x ---- -- ${hex2(l)}${tail}\n`);
      // The step before the vector read has run once the CPU waits in the state that reads $FFFC.
      if (cpu.state === STATE_RESET_VECTOR) this.beforeVector = false;
    } else if (cpu.jammed !== 0) {
      this.release('ffff');
      this.emit(`${cycle} b j ffff -- ${hex2(l)}${tail}\n`);
    } else if (cpu.kind === KIND_HELD) {
      this.heldCycles.push(cycle);
      this.heldRests.push(` -- ${hex2(l)}${tail}`);
    } else {
      const addr = hex4(cpu.addr);
      this.release(addr);
      const k = cpu.kind === KIND_FETCH ? 's' : cpu.kind === KIND_WRITE ? 'w' : 'r';
      let line = `${cycle} b ${k} ${addr} ${hex2(cpu.data)} ${hex2(l)}`;
      if (k === 's') {
        line += ` c ${addr} ${hex2(cpu.a)} ${hex2(cpu.x)} ${hex2(cpu.y)} ${hex2(cpu.s)} ${hex2(cpu.p | 0x30)}`;
      }
      this.emit(`${line}${tail}\n`);
    }
  }

  end(): void {
    this.release('----');
    if (this.buffer.length > 0) {
      this.sink.write(this.buffer);
      this.buffer = '';
    }
  }

  private release(addr: string): void {
    for (let i = 0; i < this.heldCycles.length; i++) {
      this.emit(`${this.heldCycles[i]} b h ${addr}${this.heldRests[i]}\n`);
    }
    this.heldCycles.length = 0;
    this.heldRests.length = 0;
  }

  private emit(text: string): void {
    this.buffer += text;
    if (this.buffer.length >= CHUNK_CHARS) {
      this.sink.write(this.buffer);
      this.buffer = '';
    }
  }
}
