// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  parsePrg,
  READY_CODES,
  SCREEN_COLUMNS,
  SCREEN_RAM,
  screenShowsReady,
  startKeys,
} from '../../packages/core/src/worker/program.ts';

const ascii = (text: string): number[] => [...text].map((c) => c.charCodeAt(0));

describe('parsePrg', () => {
  it('reads the load address and the body', () => {
    const prg = parsePrg(Uint8Array.of(0x01, 0x08, 0xaa, 0xbb));
    expect(prg.load).toBe(0x0801);
    expect([...prg.body]).toEqual([0xaa, 0xbb]);
  });

  it('throws for two bytes', () => {
    expect(() => parsePrg(Uint8Array.of(0x01, 0x08))).toThrow(RangeError);
  });

  it('throws when the body runs past the address space', () => {
    expect(() => parsePrg(Uint8Array.of(0xff, 0xff, 1, 2))).toThrow(RangeError);
  });
});

describe('startKeys', () => {
  it('types RUN for a BASIC program', () => {
    expect([...startKeys(0x0801)]).toEqual([...ascii('RUN'), 13]);
  });

  it('types SYS and the address for a machine-code program', () => {
    expect([...startKeys(49152)]).toEqual([...ascii('SYS49152'), 13]);
  });
});

describe('screenShowsReady', () => {
  const put = (ram: Uint8Array, row: number, column: number, mask = 0): void => {
    READY_CODES.forEach((code, i) => {
      ram[SCREEN_RAM + row * SCREEN_COLUMNS + column + i] = code | mask;
    });
  };

  it('is false for zeroed RAM', () => {
    expect(screenShowsReady(new Uint8Array(65536))).toBe(false);
  });

  it('is true with the codes at row 4 column 0', () => {
    const ram = new Uint8Array(65536);
    put(ram, 4, 0);
    expect(screenShowsReady(ram)).toBe(true);
  });

  it('is true in reverse video', () => {
    const ram = new Uint8Array(65536);
    put(ram, 4, 0, 0x80);
    expect(screenShowsReady(ram)).toBe(true);
  });

  it('is false with the codes at column 1', () => {
    const ram = new Uint8Array(65536);
    put(ram, 4, 1);
    expect(screenShowsReady(ram)).toBe(false);
  });
});
