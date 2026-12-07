// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { LineState } from '../../packages/core/src/clock/lines.ts';
import { type Bus, FlatBus } from '../../packages/core/src/cpu/bus.ts';
import { Cpu6510 } from '../../packages/core/src/cpu/cpu.ts';
import { createBlock } from '../../packages/core/src/state/block.ts';
import { CPU_FOURCC, CPU_SIZE, CPU_VERSION } from '../../packages/core/src/state/layout.ts';

/** A `FlatBus` that counts its accesses and records the first 16 since `clear()`. */
export class RecordingBus extends FlatBus {
  count = 0;
  writeCount = 0;
  readonly addresses = new Uint16Array(16);
  readonly values = new Uint8Array(16);
  readonly isWrite = new Uint8Array(16);

  clear(): void {
    this.count = 0;
    this.writeCount = 0;
  }

  override read(address: number): number {
    const value = super.read(address);
    if (this.count < 16) {
      this.addresses[this.count] = address & 0xffff;
      this.values[this.count] = value;
      this.isWrite[this.count] = 0;
    }
    this.count++;
    return value;
  }

  override write(address: number, value: number): void {
    super.write(address, value);
    if (this.count < 16) {
      this.addresses[this.count] = address & 0xffff;
      this.values[this.count] = value & 0xff;
      this.isWrite[this.count] = 1;
    }
    this.count++;
    this.writeCount++;
  }
}

/** A CPU over `bus` and its own CPU block. */
export function createCpu(bus: Bus, lines: LineState = new LineState()): Cpu6510 {
  return new Cpu6510(bus, lines, createBlock(CPU_FOURCC, CPU_VERSION, CPU_SIZE));
}
