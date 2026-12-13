// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Reads and writes the PNG files of VICE's reference screenshots: 8-bit RGB or RGBA images, not interlaced, as the
// PNG specification lays them out (docs/references/vice-testprogs.md, "Reference screenshots").

import { crc32, deflateSync, inflateSync } from 'node:zlib';

/** An image of `width` by `height` pixels, four bytes each, red, green, blue and alpha, row by row. */
export interface Rgba {
  readonly width: number;
  readonly height: number;
  readonly pixels: Uint8Array;
}

/** The eight bytes every PNG file starts with. */
export const PNG_SIGNATURE: readonly number[] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
export const COLOR_TYPE_RGB = 2;
export const COLOR_TYPE_RGBA = 6;
const BIT_DEPTH = 8;
const IHDR_SIZE = 13;
// A chunk's length, type and CRC around its data.
const CHUNK_HEAD = 8;
const CHUNK_CRC = 4;
// The filter types that precede each row's bytes.
const FILTER_NONE = 0;
const FILTER_SUB = 1;
const FILTER_UP = 2;
const FILTER_AVERAGE = 3;
const FILTER_PAETH = 4;

/** The type of a chunk as the four ASCII characters of its name. */
function typeOf(bytes: Uint8Array, at: number): string {
  return String.fromCharCode(...bytes.subarray(at, at + 4));
}

/** The predictor of the Paeth filter: whichever of left, up and up-left is nearest to left + up - up-left. */
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

/**
 * Decodes a PNG file of 8-bit RGB or RGBA pixels without interlace; throws an `Error` naming what it refuses: a wrong
 * signature, a chunk that runs past the file or fails its CRC, a missing IHDR or IDAT, another colour type, depth,
 * compression, filter method or interlace, or image data of the wrong size or with an unknown filter.
 */
export function decodePng(bytes: Uint8Array): Rgba {
  if (bytes.length < PNG_SIGNATURE.length || PNG_SIGNATURE.some((value, i) => bytes[i] !== value)) {
    throw new Error('not a PNG file: the signature differs');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let width = 0;
  let height = 0;
  let channels = 0;
  const data: Uint8Array[] = [];
  let at = PNG_SIGNATURE.length;
  while (at < bytes.length) {
    if (at + CHUNK_HEAD + CHUNK_CRC > bytes.length) throw new Error(`PNG chunk at ${at} runs past the file`);
    const length = view.getUint32(at);
    const type = typeOf(bytes, at + 4);
    const end = at + CHUNK_HEAD + length;
    if (end + CHUNK_CRC > bytes.length) throw new Error(`PNG chunk ${type} at ${at} runs past the file`);
    if (crc32(bytes.subarray(at + 4, end)) !== view.getUint32(end)) throw new Error(`PNG chunk ${type} fails its CRC`);
    const body = bytes.subarray(at + CHUNK_HEAD, end);
    if (type === 'IHDR') {
      if (length !== IHDR_SIZE) throw new Error(`PNG IHDR of ${length} bytes`);
      width = view.getUint32(at + CHUNK_HEAD);
      height = view.getUint32(at + CHUNK_HEAD + 4);
      const [depth, colorType, compression, filter, interlace] = body.subarray(8);
      if (depth !== BIT_DEPTH || (colorType !== COLOR_TYPE_RGB && colorType !== COLOR_TYPE_RGBA)) {
        throw new Error(`PNG of colour type ${colorType} and depth ${depth}: only 8-bit RGB and RGBA are read`);
      }
      if (compression !== 0 || filter !== 0 || interlace !== 0) {
        throw new Error('PNG with another compression, filter method or interlace: none is read');
      }
      channels = colorType === COLOR_TYPE_RGB ? 3 : 4;
    } else if (type === 'IDAT') data.push(body);
    else if (type === 'IEND') break;
    at = end + CHUNK_CRC;
  }
  if (channels === 0) throw new Error('PNG without IHDR');
  if (data.length === 0) throw new Error('PNG without IDAT');
  const raw = inflateSync(Buffer.concat(data));
  const stride = width * channels;
  if (raw.length !== height * (stride + 1)) {
    throw new Error(`PNG image data of ${raw.length} bytes, expected ${height * (stride + 1)}`);
  }
  const rows = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const src = y * (stride + 1) + 1;
    const row = y * stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? rows[row + i - channels]! : 0;
      const b = y > 0 ? rows[row - stride + i]! : 0;
      const c = i >= channels && y > 0 ? rows[row - stride + i - channels]! : 0;
      let predictor: number;
      if (filter === FILTER_NONE) predictor = 0;
      else if (filter === FILTER_SUB) predictor = a;
      else if (filter === FILTER_UP) predictor = b;
      else if (filter === FILTER_AVERAGE) predictor = (a + b) >> 1;
      else if (filter === FILTER_PAETH) predictor = paeth(a, b, c);
      else throw new Error(`PNG row ${y} has filter type ${filter}`);
      rows[row + i] = (raw[src + i]! + predictor) & 0xff;
    }
  }
  const pixels = new Uint8Array(width * height * 4);
  for (let p = 0; p < width * height; p++) {
    pixels.set(rows.subarray(p * channels, p * channels + 3), p * 4);
    pixels[p * 4 + 3] = channels === 4 ? rows[p * channels + 3]! : 0xff;
  }
  return { width, height, pixels };
}

/** One chunk: its length, type, data and the CRC of type and data. */
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(CHUNK_HEAD + data.length + CHUNK_CRC);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, CHUNK_HEAD);
  view.setUint32(CHUNK_HEAD + data.length, crc32(out.subarray(4, CHUNK_HEAD + data.length)));
  return out;
}

/** Encodes an image as a PNG file of 8-bit RGBA pixels, each row with filter type 0. */
export function encodePng(image: Rgba): Uint8Array {
  const { width, height, pixels } = image;
  if (pixels.length !== width * height * 4) {
    throw new RangeError(`${pixels.length} bytes of pixels for an image of ${width} by ${height}`);
  }
  const header = new Uint8Array(IHDR_SIZE);
  const view = new DataView(header.buffer);
  view.setUint32(0, width);
  view.setUint32(4, height);
  header.set([BIT_DEPTH, COLOR_TYPE_RGBA, 0, 0, 0], 8);
  const stride = width * 4;
  const raw = new Uint8Array(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = FILTER_NONE;
    raw.set(pixels.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const parts = [
    Uint8Array.from(PNG_SIGNATURE),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', new Uint8Array(0)),
  ];
  return Buffer.concat(parts);
}
