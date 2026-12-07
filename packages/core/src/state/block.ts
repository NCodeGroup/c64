// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Helpers for the block header every chip's state block starts with (docs/designs/emulator-design.md section 4.5).

import { BLOCK_FOURCC, BLOCK_HEADER_SIZE, BLOCK_LENGTH, BLOCK_VERSION } from './layout.ts';

/** The four characters of a FourCC, most significant byte first. */
export function fourccName(fourcc: number): string {
  return String.fromCharCode((fourcc >>> 24) & 0xff, (fourcc >>> 16) & 0xff, (fourcc >>> 8) & 0xff, fourcc & 0xff);
}

/** A new zero-filled block of `size` bytes with its header written. */
export function createBlock(fourcc: number, version: number, size: number): ArrayBuffer {
  if (size < BLOCK_HEADER_SIZE || size % 8 !== 0) {
    throw new RangeError(`block size ${size} is not a multiple of 8 of at least ${BLOCK_HEADER_SIZE}`);
  }
  const block = new ArrayBuffer(size);
  const words = new Uint32Array(block, 0, 4);
  const halves = new Uint16Array(block, 0, 8);
  words[BLOCK_FOURCC / 4] = fourcc;
  halves[BLOCK_VERSION / 2] = version;
  words[BLOCK_LENGTH / 4] = size;
  return block;
}

/** Throws an `Error` naming what differs when `block` is not a block of this FourCC, version and size. */
export function checkBlock(block: ArrayBuffer, fourcc: number, version: number, size: number): void {
  const name = fourccName(fourcc);
  if (block.byteLength !== size) {
    throw new Error(`block is ${block.byteLength} bytes, '${name}' is ${size}`);
  }
  const words = new Uint32Array(block, 0, 4);
  const halves = new Uint16Array(block, 0, 8);
  const foundFourcc = words[BLOCK_FOURCC / 4]!;
  if (foundFourcc !== fourcc) {
    throw new Error(`block is '${fourccName(foundFourcc)}', expected '${name}'`);
  }
  const foundVersion = halves[BLOCK_VERSION / 2]!;
  if (foundVersion !== version) {
    throw new Error(`'${name}' block has layout version ${foundVersion}, this build reads version ${version}`);
  }
  const foundLength = words[BLOCK_LENGTH / 4]!;
  if (foundLength !== size) {
    throw new Error(`'${name}' block's header says ${foundLength} bytes, expected ${size}`);
  }
}
