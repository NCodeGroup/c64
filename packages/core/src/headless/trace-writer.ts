// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The trace lines of scope `cpu`: docs/designs/emulator-design.md section 11.2 and docs/designs/cpu.md section 11.

import type { LineState } from '../clock/lines.ts';
import { KIND_FETCH, KIND_HELD, KIND_WRITE } from '../cpu/cpu-states.ts';
import type { Cpu6510 } from '../cpu/cpu.ts';
import { CORE_VERSION } from '../index.ts';

/** Where the trace's text goes. */
export interface TraceSink {
  write(text: string): void;
}

/** The buffer is handed to the sink once it holds this many characters. */
const CHUNK_CHARS = 65_536;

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
export class TraceWriter {
  private readonly sink: TraceSink;
  private buffer = '';
  private readonly heldCycles: number[] = [];
  private readonly heldLines: number[] = [];

  constructor(sink: TraceSink) {
    this.sink = sink;
  }

  header(startSha256: string): void {
    const json = JSON.stringify({
      v: 1,
      scope: 'cpu',
      producer: `ncode-c64 ${CORE_VERSION}`,
      columns: ['bus', 'cpu'],
      start: startSha256,
    });
    this.emit(`#ncode-c64-trace ${json}\n`);
  }

  cycle(cycle: number, cpu: Cpu6510, lines: LineState): void {
    const l = (lines.irqLine !== 0 ? 1 : 0) | (lines.nmiLine !== 0 ? 2 : 0) | (lines.baLow !== 0 ? 4 : 0);
    if (cpu.jammed !== 0) {
      this.release('ffff');
      this.emit(`${cycle} b j ffff -- ${hex2(l)}\n`);
    } else if (cpu.kind === KIND_HELD) {
      this.heldCycles.push(cycle);
      this.heldLines.push(l);
    } else {
      const addr = hex4(cpu.addr);
      this.release(addr);
      const k = cpu.kind === KIND_FETCH ? 's' : cpu.kind === KIND_WRITE ? 'w' : 'r';
      let line = `${cycle} b ${k} ${addr} ${hex2(cpu.data)} ${hex2(l)}`;
      if (k === 's') {
        line += ` c ${addr} ${hex2(cpu.a)} ${hex2(cpu.x)} ${hex2(cpu.y)} ${hex2(cpu.s)} ${hex2(cpu.p | 0x30)}`;
      }
      this.emit(`${line}\n`);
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
      this.emit(`${this.heldCycles[i]} b h ${addr} -- ${hex2(this.heldLines[i]!)}\n`);
    }
    this.heldCycles.length = 0;
    this.heldLines.length = 0;
  }

  private emit(text: string): void {
    this.buffer += text;
    if (this.buffer.length >= CHUNK_CHARS) {
      this.sink.write(this.buffer);
      this.buffer = '';
    }
  }
}
