// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

/** One access per call. The C64's bus decodes the PLA and the processor port; a test's bus is 64 KB of RAM. */
export interface Bus {
  read(address: number): number; // 0..65535 in, 0..255 out
  write(address: number, value: number): void;
}

/** 64 KB of RAM with no decoding, for tests and the oracle's scope `cpu`. */
export class FlatBus implements Bus {
  readonly ram = new Uint8Array(0x10000);

  read(address: number): number {
    return this.ram[address & 0xffff]!;
  }

  write(address: number, value: number): void {
    this.ram[address & 0xffff] = value;
  }
}
