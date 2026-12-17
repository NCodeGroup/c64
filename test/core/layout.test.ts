// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { checkBlock, createBlock, fourccName } from '../../packages/core/src/state/block.ts';
import * as L from '../../packages/core/src/state/layout.ts';

type Field = readonly [name: string, constant: number, offset: number, width: number, element?: number];

const cpuFields: readonly Field[] = [
  ['CPU_PC', L.CPU_PC, 16, 2],
  ['CPU_PC0', L.CPU_PC0, 18, 2],
  ['CPU_STATE', L.CPU_STATE, 20, 2],
  ['CPU_AD', L.CPU_AD, 22, 2],
  ['CPU_ADDR', L.CPU_ADDR, 24, 2],
  ['CPU_A', L.CPU_A, 28, 1],
  ['CPU_X', L.CPU_X, 29, 1],
  ['CPU_Y', L.CPU_Y, 30, 1],
  ['CPU_S', L.CPU_S, 31, 1],
  ['CPU_P', L.CPU_P, 32, 1],
  ['CPU_D', L.CPU_D, 33, 1],
  ['CPU_PTR', L.CPU_PTR, 34, 1],
  ['CPU_CROSS', L.CPU_CROSS, 35, 1],
  ['CPU_IRQ_SEEN', L.CPU_IRQ_SEEN, 36, 1],
  ['CPU_NMI_SEEN', L.CPU_NMI_SEEN, 37, 1],
  ['CPU_NMI_LEVEL', L.CPU_NMI_LEVEL, 38, 1],
  ['CPU_DO_IRQ', L.CPU_DO_IRQ, 39, 1],
  ['CPU_DO_NMI', L.CPU_DO_NMI, 40, 1],
  ['CPU_HELD', L.CPU_HELD, 41, 1],
  ['CPU_JAMMED', L.CPU_JAMMED, 42, 1],
  ['CPU_KIND', L.CPU_KIND, 43, 1],
  ['CPU_DATA', L.CPU_DATA, 44, 1],
];

const vicFields: readonly Field[] = [
  ['VIC_RASTER', L.VIC_RASTER, 16, 2],
  ['VIC_LINE', L.VIC_LINE, 18, 2],
  ['VIC_VC', L.VIC_VC, 20, 2],
  ['VIC_VC_BASE', L.VIC_VC_BASE, 22, 2],
  ['VIC_REGS', L.VIC_REGS, 24, 64, 1],
  ['VIC_LINE_CYCLE', L.VIC_LINE_CYCLE, 88, 1],
  ['VIC_IRR', L.VIC_IRR, 89, 1],
  ['VIC_IMR', L.VIC_IMR, 90, 1],
  ['VIC_RASTER_MATCH', L.VIC_RASTER_MATCH, 91, 1],
  ['VIC_BAD_LINE', L.VIC_BAD_LINE, 92, 1],
  ['VIC_DEN_SEEN', L.VIC_DEN_SEEN, 93, 1],
  ['VIC_BA_COUNT', L.VIC_BA_COUNT, 94, 1],
  ['VIC_LAST_PHI1', L.VIC_LAST_PHI1, 95, 1],
  ['VIC_REFRESH', L.VIC_REFRESH, 96, 1],
  ['VIC_SPRITE_DMA', L.VIC_SPRITE_DMA, 97, 1],
  ['VIC_RC', L.VIC_RC, 98, 1],
  ['VIC_VMLI', L.VIC_VMLI, 99, 1],
  ['VIC_DISPLAY_STATE', L.VIC_DISPLAY_STATE, 100, 1],
  ['VIC_MATRIX', L.VIC_MATRIX, 101, 40, 1],
  ['VIC_COLOR_LINE', L.VIC_COLOR_LINE, 141, 40, 1],
  ['VIC_REGS_PENDING', L.VIC_REGS_PENDING, 181, 1],
  ['VIC_SR_DATA', L.VIC_SR_DATA, 182, 1],
  ['VIC_SR_CHAR', L.VIC_SR_CHAR, 183, 1],
  ['VIC_SR_COLOR', L.VIC_SR_COLOR, 184, 1],
  ['VIC_G1', L.VIC_G1, 185, 3, 1],
  ['VIC_G2', L.VIC_G2, 188, 3, 1],
  ['VIC_REGS_DELAYED', L.VIC_REGS_DELAYED, 191, 64, 1],
  ['VIC_BORDER', L.VIC_BORDER, 255, 1],
  ['VIC_SR_MC_FLOP', L.VIC_SR_MC_FLOP, 256, 1],
  ['VIC_SR_COLOR_BITS', L.VIC_SR_COLOR_BITS, 257, 1],
  ['VIC_LP_X', L.VIC_LP_X, 258, 1],
  ['VIC_LP_Y', L.VIC_LP_Y, 259, 1],
  ['VIC_LP_LINES', L.VIC_LP_LINES, 260, 1],
  ['VIC_LP_EDGE', L.VIC_LP_EDGE, 261, 1],
  ['VIC_LP_TRIGGERED', L.VIC_LP_TRIGGERED, 262, 1],
  ['VIC_SPRITE_MC', L.VIC_SPRITE_MC, 263, 8, 1],
  ['VIC_SPRITE_MC_BASE', L.VIC_SPRITE_MC_BASE, 271, 8, 1],
  ['VIC_SPRITE_POINTER', L.VIC_SPRITE_POINTER, 279, 8, 1],
  ['VIC_SPRITE_DATA', L.VIC_SPRITE_DATA, 287, 24, 1],
  ['VIC_SPRITE_SR', L.VIC_SPRITE_SR, 311, 32, 1],
  ['VIC_SPRITE_COLOR_BITS', L.VIC_SPRITE_COLOR_BITS, 343, 8, 1],
  ['VIC_SPRITE_SR_ACTIVE', L.VIC_SPRITE_SR_ACTIVE, 351, 1],
  ['VIC_SPRITE_MC_FLOP', L.VIC_SPRITE_MC_FLOP, 352, 1],
  ['VIC_SPRITE_X_FLOP', L.VIC_SPRITE_X_FLOP, 353, 1],
  ['VIC_SPRITE_DISPLAY', L.VIC_SPRITE_DISPLAY, 354, 1],
  ['VIC_SPRITE_DISPLAY_DELAYED', L.VIC_SPRITE_DISPLAY_DELAYED, 355, 1],
  ['VIC_SPRITE_EXP', L.VIC_SPRITE_EXP, 356, 1],
  ['VIC_SPRITE_CRUNCH', L.VIC_SPRITE_CRUNCH, 357, 1],
  ['VIC_SPRITE_COLLISION', L.VIC_SPRITE_COLLISION, 358, 1],
  ['VIC_DATA_COLLISION', L.VIC_DATA_COLLISION, 359, 1],
  ['VIC_COLLISION_CLEAR', L.VIC_COLLISION_CLEAR, 360, 1],
  ['VIC_BUS_PHI2', L.VIC_BUS_PHI2, 361, 1],
];

const memFields: readonly Field[] = [
  ['MEM_RAM', L.MEM_RAM, 16, L.MEM_RAM_SIZE, 1],
  ['MEM_COLOR_RAM', L.MEM_COLOR_RAM, 65552, L.MEM_COLOR_RAM_SIZE, 1],
  ['MEM_PORT_DIRECTION', L.MEM_PORT_DIRECTION, 66576, 1],
  ['MEM_PORT_DATA', L.MEM_PORT_DATA, 66577, 1],
  ['MEM_PORT_CHARGE', L.MEM_PORT_CHARGE, 66578, 1],
  ['MEM_GAME', L.MEM_GAME, 66579, 1],
  ['MEM_EXROM', L.MEM_EXROM, 66580, 1],
  ['MEM_VIC_BANK', L.MEM_VIC_BANK, 66581, 1],
];

const ciaFields: readonly Field[] = [
  ['CIA_DELAY_LO', L.CIA_DELAY_LO, 16, 4],
  ['CIA_DELAY_HI', L.CIA_DELAY_HI, 20, 4],
  ['CIA_FEED_LO', L.CIA_FEED_LO, 24, 4],
  ['CIA_FEED_HI', L.CIA_FEED_HI, 28, 4],
  ['CIA_SDR_DELAY', L.CIA_SDR_DELAY, 32, 4],
  ['CIA_COUNTER_A', L.CIA_COUNTER_A, 36, 2],
  ['CIA_COUNTER_B', L.CIA_COUNTER_B, 38, 2],
  ['CIA_LATCH_A', L.CIA_LATCH_A, 40, 2],
  ['CIA_LATCH_B', L.CIA_LATCH_B, 42, 2],
  ['CIA_TOD', L.CIA_TOD, 44, L.CIA_TOD_SIZE, 1],
  ['CIA_CRA', L.CIA_CRA, 56, 1],
  ['CIA_CRB', L.CIA_CRB, 57, 1],
  ['CIA_ICR', L.CIA_ICR, 58, 1],
  ['CIA_ICR_ACK', L.CIA_ICR_ACK, 59, 1],
  ['CIA_IMR', L.CIA_IMR, 60, 1],
  ['CIA_PB67_MODE', L.CIA_PB67_MODE, 61, 1],
  ['CIA_PB67_OUT', L.CIA_PB67_OUT, 62, 1],
  ['CIA_PB67_TOGGLE', L.CIA_PB67_TOGGLE, 63, 1],
  ['CIA_PRA', L.CIA_PRA, 64, 1],
  ['CIA_PRB', L.CIA_PRB, 65, 1],
  ['CIA_DDRA', L.CIA_DDRA, 66, 1],
  ['CIA_DDRB', L.CIA_DDRB, 67, 1],
  ['CIA_PA', L.CIA_PA, 68, 1],
  ['CIA_PB', L.CIA_PB, 69, 1],
  ['CIA_SDR', L.CIA_SDR, 70, 1],
  ['CIA_SR_BITS', L.CIA_SR_BITS, 71, 1],
  ['CIA_SDR_VALID', L.CIA_SDR_VALID, 72, 1],
  ['CIA_SDR_FORCE_FINISH', L.CIA_SDR_FORCE_FINISH, 73, 1],
  ['CIA_CNT_OUT', L.CIA_CNT_OUT, 74, 1],
  ['CIA_CNT', L.CIA_CNT, 75, 1],
  ['CIA_INT', L.CIA_INT, 76, 1],
  ['CIA_TOD_FROZEN', L.CIA_TOD_FROZEN, 77, 1],
  ['CIA_TOD_STOPPED', L.CIA_TOD_STOPPED, 78, 1],
  ['CIA_TOD_MATCHING', L.CIA_TOD_MATCHING, 79, 1],
  ['CIA_TOD_LATE', L.CIA_TOD_LATE, 80, 1],
  ['CIA_TOD_DIV', L.CIA_TOD_DIV, 81, 1],
];

const clkFields: readonly Field[] = [
  ['CLK_CYCLE', L.CLK_CYCLE, 16, 8],
  ['CLK_DUE', L.CLK_DUE, 24, 256],
  ['CLK_DRIVE8_ACC', L.CLK_DRIVE8_ACC, 280, 4],
  ['CLK_DRIVE9_ACC', L.CLK_DRIVE9_ACC, 284, 4],
  ['CLK_IRQ_LINE', L.CLK_IRQ_LINE, 288, 1],
  ['CLK_NMI_LINE', L.CLK_NMI_LINE, 289, 1],
  ['CLK_BA_LOW', L.CLK_BA_LOW, 290, 1],
];

const sidFields: readonly Field[] = [
  ['SID_PAN', L.SID_PAN, 16, 4 * L.SID_PAN_COUNT, 4],
  ['SID_COUNT', L.SID_COUNT, 40, 1],
  ['SID_MODEL', L.SID_MODEL, 41, L.SID_MAX, 1],
  ['SID_REGS', L.SID_REGS, 44, L.SID_REGS_SIZE, 1],
];

const sidwFields: readonly Field[] = [
  ['SIDW_CLOCK', L.SIDW_CLOCK, 16, 8],
  ['SIDW_SAMPLE_RATE', L.SIDW_SAMPLE_RATE, 24, 8],
  ['SIDW_COUNT', L.SIDW_COUNT, 32, 4],
  ['SIDW_ENGINE_BYTES', L.SIDW_ENGINE_BYTES, 36, 4],
  ['SIDW_SIDS', L.SIDW_SIDS, 40, L.SID_MAX * L.SIDW_SID_SIZE, 1],
];

/** The alignment of a field: its element width, 8 for the 32 `Float64` entries of `CLK_DUE`. */
function elementWidth(field: Field): number {
  return field[4] ?? (field[3] === 256 ? 8 : field[3]);
}

function checkTable(fields: readonly Field[], size: number): void {
  for (const [name, constant, offset] of fields) {
    expect(constant, name).toBe(offset);
  }
  for (const field of fields) {
    expect(field[1] % elementWidth(field), field[0]).toBe(0);
  }
  const sorted = [...fields].sort((a, b) => a[1] - b[1]);
  let previousEnd = L.BLOCK_HEADER_SIZE;
  let previousWidth = Number.POSITIVE_INFINITY;
  for (const field of sorted) {
    expect(field[1], field[0]).toBeGreaterThanOrEqual(previousEnd);
    expect(elementWidth(field), field[0]).toBeLessThanOrEqual(previousWidth);
    previousEnd = field[1] + field[3];
    previousWidth = elementWidth(field);
  }
  expect(previousEnd).toBeLessThanOrEqual(size);
}

describe('the state layout', () => {
  it('has the block header of the design', () => {
    expect(L.BLOCK_FOURCC).toBe(0);
    expect(L.BLOCK_VERSION).toBe(4);
    expect(L.BLOCK_LENGTH).toBe(8);
    expect(L.BLOCK_HEADER_SIZE).toBe(16);
  });

  it('names every FourCC by its characters', () => {
    const names: ReadonlyArray<readonly [number, string]> = [
      [L.CLK_FOURCC, 'CLK '],
      [L.CPU_FOURCC, 'CPU '],
      [L.MEM_FOURCC, 'MEM '],
      [L.CIA1_FOURCC, 'CIA1'],
      [L.CIA2_FOURCC, 'CIA2'],
      [L.VIC_FOURCC, 'VIC '],
      [L.SID_FOURCC, 'SID '],
      [L.SIDW_FOURCC, 'SIDW'],
      [L.INP_FOURCC, 'INP '],
      [L.DRV8_FOURCC, 'DRV8'],
      [L.DRV9_FOURCC, 'DRV9'],
      [L.DSK8_FOURCC, 'DSK8'],
      [L.DSK9_FOURCC, 'DSK9'],
      [L.TAPE_FOURCC, 'TAPE'],
      [L.CART_FOURCC, 'CART'],
      [L.REU_FOURCC, 'REU '],
    ];
    for (const [fourcc, name] of names) {
      expect(fourccName(fourcc)).toBe(name);
    }
  });

  it('numbers the slots as the design does', () => {
    expect([
      L.SLOT_SID_FLUSH,
      L.SLOT_INPUT_LATCH,
      L.SLOT_TOD1,
      L.SLOT_TOD2,
      L.SLOT_PORT_FADE6,
      L.SLOT_PORT_FADE7,
      L.SLOT_TAPE_PULSE,
      L.SLOT_INJECT,
      L.SLOT_DRIVE8,
      L.SLOT_DRIVE9,
      L.SLOT_EXPANSION,
      L.SLOT_LIGHT_PEN,
    ]).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(L.SLOT_COUNT).toBe(32);
  });

  it('lays out the CPU block as cpu.md section 3 does', () => {
    expect(L.CPU_SIZE).toBe(48);
    expect(L.CPU_SIZE % 8).toBe(0);
    checkTable(cpuFields, L.CPU_SIZE);
  });

  it('lays out the CLK block as the design does', () => {
    expect(L.CLK_SIZE).toBe(296);
    expect(L.CLK_SIZE % 8).toBe(0);
    expect(L.CLK_DUE + 8 * L.SLOT_COUNT).toBe(L.CLK_DRIVE8_ACC);
    checkTable(clkFields, L.CLK_SIZE);
  });

  it('lays out the VIC block as vic-ii.md section 3 does', () => {
    expect(L.VIC_SIZE).toBe(368);
    expect(L.VIC_SIZE % 8).toBe(0);
    expect(L.VIC_VERSION).toBe(6);
    expect(L.VIC_SPRITE_COUNT).toBe(8);
    expect(L.VIC_SPRITE_DATA_SIZE).toBe(3 * L.VIC_SPRITE_COUNT);
    expect(L.VIC_SPRITE_SR_SIZE).toBe(4 * L.VIC_SPRITE_COUNT);
    expect(L.VIC_REGS + 64).toBe(L.VIC_LINE_CYCLE);
    expect(L.VIC_MATRIX_SIZE).toBe(40);
    expect(L.VIC_MATRIX + L.VIC_MATRIX_SIZE).toBe(L.VIC_COLOR_LINE);
    checkTable(vicFields, L.VIC_SIZE);
  });

  it('lays out the MEM block as cpu.md section 8 does', () => {
    expect(L.MEM_SIZE).toBe(66584);
    expect(L.MEM_SIZE % 8).toBe(0);
    expect(L.MEM_VERSION).toBe(1);
    expect(L.MEM_RAM_SIZE).toBe(65536);
    expect(L.MEM_COLOR_RAM_SIZE).toBe(1024);
    expect(L.MEM_RAM + L.MEM_RAM_SIZE).toBe(L.MEM_COLOR_RAM);
    expect(L.MEM_COLOR_RAM + L.MEM_COLOR_RAM_SIZE).toBe(L.MEM_PORT_DIRECTION);
    checkTable(memFields, L.MEM_SIZE);
  });

  it('lays out the CIA1 and CIA2 blocks as virtualc64-cia.md and cia-6526.md do', () => {
    expect(L.CIA_SIZE).toBe(88);
    expect(L.CIA_SIZE % 8).toBe(0);
    expect(L.CIA_VERSION).toBe(4);
    expect(L.CIA_TOD_SIZE).toBe(12);
    expect(L.CIA_TOD + L.CIA_TOD_SIZE).toBe(L.CIA_CRA);
    checkTable(ciaFields, L.CIA_SIZE);
  });

  it('lays out the INP block as section 4.3 of the design does', () => {
    expect(L.INP_SIZE).toBe(80);
    expect(L.INP_VERSION).toBe(1);
    expect(L.INP_WORD_COUNT).toBe(16);
    checkTable([['INP_WORDS', L.INP_WORDS, 16, 4 * L.INP_WORD_COUNT, 4]], L.INP_SIZE);
    expect(L.INP_WORDS + 4 * L.INP_WORD_COUNT).toBe(L.INP_SIZE);
  });

  it('lays out the SID block as sid.md section 7 does', () => {
    expect(L.SID_SIZE).toBe(144);
    expect(L.SID_VERSION).toBe(1);
    expect([L.SID_MAX, L.SID_PAN_COUNT, L.SID_REGS_PER_SID, L.SID_REGS_SIZE]).toEqual([3, 6, 32, 96]);
    checkTable(sidFields, L.SID_SIZE);
  });

  it('lays out the SIDW block as sid.md section 7 does', () => {
    expect(L.SIDW_SIZE).toBe(100240);
    expect(L.SIDW_VERSION).toBe(1);
    expect(L.SIDW_SID_SIZE).toBe(33400);
    expect(L.SIDW_SIDS + L.SID_MAX * L.SIDW_SID_SIZE).toBe(L.SIDW_SIZE);
    checkTable(sidwFields, L.SIDW_SIZE);
  });

  it('sketches the sizes of the other blocks in multiples of 8', () => {
    const sizes: ReadonlyArray<readonly [number, number]> = [
      [L.DRV_SIZE_SKETCH, 2304],
      [L.DSK_SIZE_SKETCH, 666320],
      [L.TAPE_SIZE_SKETCH, 64],
      [L.CART_SIZE_SKETCH, 1048832],
      [L.REU_SIZE_SKETCH, 16777280],
    ];
    for (const [size, expected] of sizes) {
      expect(size).toBe(expected);
      expect(size % 8).toBe(0);
      expect(size).toBeGreaterThanOrEqual(16);
    }
  });
});

describe('createBlock and checkBlock', () => {
  it('writes the header of a zero-filled block', () => {
    const block = createBlock(L.CLK_FOURCC, L.CLK_VERSION, L.CLK_SIZE);
    expect(block.byteLength).toBe(296);
    expect(new Uint32Array(block, 0, 4)[L.BLOCK_FOURCC / 4]).toBe(L.CLK_FOURCC);
    expect(new Uint16Array(block, 0, 8)[L.BLOCK_VERSION / 2]).toBe(1);
    expect(new Uint32Array(block, 0, 4)[L.BLOCK_LENGTH / 4]).toBe(296);
    expect(new Uint8Array(block).subarray(16).every((byte) => byte === 0)).toBe(true);
    expect(() => checkBlock(block, L.CLK_FOURCC, L.CLK_VERSION, L.CLK_SIZE)).not.toThrow();
  });

  it('refuses a size that is too small or not a multiple of 8', () => {
    expect(() => createBlock(L.CLK_FOURCC, 1, 8)).toThrow(RangeError);
    expect(() => createBlock(L.CLK_FOURCC, 1, 20)).toThrow(RangeError);
    expect(() => createBlock(L.CLK_FOURCC, 1, 16)).not.toThrow();
  });

  it('names what differs in a block it refuses', () => {
    expect(() => checkBlock(createBlock(L.CLK_FOURCC, 1, 296), L.CLK_FOURCC, 1, 48)).toThrow(/bytes/);
    expect(() => checkBlock(createBlock(L.CLK_FOURCC, 1, 48), L.CPU_FOURCC, 1, 48)).toThrow(/'CLK '.*'CPU '/);

    const wrongVersion = createBlock(L.CLK_FOURCC, 1, 296);
    new Uint16Array(wrongVersion, 0, 8)[L.BLOCK_VERSION / 2] = 2;
    expect(() => checkBlock(wrongVersion, L.CLK_FOURCC, 1, 296)).toThrow(/layout version 2/);

    const wrongLength = createBlock(L.CLK_FOURCC, 1, 296);
    new Uint32Array(wrongLength, 0, 4)[L.BLOCK_LENGTH / 4] = 304;
    expect(() => checkBlock(wrongLength, L.CLK_FOURCC, 1, 296)).toThrow(/header says 304/);
  });
});
