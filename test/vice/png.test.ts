// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The PNG reader and writer of the screenshot harness, on files the tests build as the PNG specification lays them
// out (docs/references/vice-testprogs.md, "Reference screenshots").

import { crc32, deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { COLOR_TYPE_RGB, COLOR_TYPE_RGBA, decodePng, encodePng, PNG_SIGNATURE, type Rgba } from './png.ts';

interface Header {
  width: number;
  height: number;
  depth?: number;
  colorType?: number;
  interlace?: number;
}

/** A chunk with its length, type, data and CRC, as the PNG specification lays it out. */
function chunk(type: string, data: Uint8Array): Uint8Array {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(8 + data.length + 4);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), 8 + data.length);
  return out;
}

/** An IHDR chunk. */
function ihdr(header: Header): Uint8Array {
  const data = Buffer.alloc(13);
  data.writeUInt32BE(header.width, 0);
  data.writeUInt32BE(header.height, 4);
  data.set([header.depth ?? 8, header.colorType ?? COLOR_TYPE_RGBA, 0, 0, header.interlace ?? 0], 8);
  return chunk('IHDR', data);
}

/** A PNG file of the signature, then `chunks`, then IEND. */
function file(...chunks: Uint8Array[]): Uint8Array {
  return Buffer.concat([Uint8Array.from(PNG_SIGNATURE), ...chunks, chunk('IEND', new Uint8Array(0))]);
}

/** The PNG specification's Paeth predictor. */
function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

/** The image data of `rows` of `channels` bytes a pixel, row `y` filtered with filter type `filters[y]`. */
function filtered(rows: number[][], channels: number, filters: number[]): Uint8Array {
  const out: number[] = [];
  rows.forEach((row, y) => {
    const above = y > 0 ? rows[y - 1]! : [];
    out.push(filters[y]!);
    row.forEach((value, i) => {
      const a = i >= channels ? row[i - channels]! : 0;
      const b = above[i] ?? 0;
      const c = i >= channels ? (above[i - channels] ?? 0) : 0;
      const predictor = [0, a, b, (a + b) >> 1, paeth(a, b, c)][filters[y]!]!;
      out.push((value - predictor) & 0xff);
    });
  });
  return Uint8Array.from(out);
}

/** A two-pixel RGBA image of one row, opaque red then translucent blue. */
const TWO_PIXELS: Rgba = { width: 2, height: 1, pixels: Uint8Array.of(0xff, 0, 0, 0xff, 0, 0, 0xff, 0x80) };

/** The bytes of a minimal RGBA file of TWO_PIXELS, which a refusal test then breaks. */
function twoPixelFile(): Uint8Array {
  return Uint8Array.from(encodePng(TWO_PIXELS));
}

describe('decodePng and encodePng', () => {
  it('read back the pixels they wrote', () => {
    expect(decodePng(encodePng(TWO_PIXELS))).toEqual(TWO_PIXELS);
  });

  it('read each of the five filter types', () => {
    const rows = [
      [10, 20, 30, 40, 50, 60, 70, 80],
      [200, 10, 250, 5, 1, 2, 3, 4],
      [7, 7, 7, 7, 250, 250, 250, 250],
      [0, 255, 0, 255, 128, 64, 32, 16],
      [99, 1, 201, 77, 33, 180, 2, 254],
    ];
    const png = file(ihdr({ width: 2, height: 5 }), chunk('IDAT', deflateSync(filtered(rows, 4, [0, 1, 2, 3, 4]))));
    expect(Array.from(decodePng(png).pixels)).toEqual(rows.flat());
  });

  it('read RGB pixels as opaque', () => {
    const png = file(
      ihdr({ width: 2, height: 1, colorType: COLOR_TYPE_RGB }),
      chunk('IDAT', deflateSync(Uint8Array.of(0, 1, 2, 3, 4, 5, 6))),
    );
    expect(Array.from(decodePng(png).pixels)).toEqual([1, 2, 3, 0xff, 4, 5, 6, 0xff]);
  });

  it('refuse a file whose signature differs', () => {
    const png = twoPixelFile();
    png[1] = 0;
    expect(() => decodePng(png)).toThrow('not a PNG file: the signature differs');
  });

  it("refuse a chunk whose length and type run past the file's end", () => {
    expect(() => decodePng(twoPixelFile().subarray(0, PNG_SIGNATURE.length + 6))).toThrow(
      'PNG chunk at 8 runs past the file',
    );
  });

  it("refuse a chunk whose data runs past the file's end", () => {
    const png = twoPixelFile();
    new DataView(png.buffer).setUint32(PNG_SIGNATURE.length, 0x1000);
    expect(() => decodePng(png)).toThrow('PNG chunk IHDR at 8 runs past the file');
  });

  it('refuse a chunk that fails its CRC', () => {
    const png = twoPixelFile();
    const at = PNG_SIGNATURE.length + 8; // the first byte of IHDR's data
    png[at] = png[at]! ^ 1;
    expect(() => decodePng(png)).toThrow('PNG chunk IHDR fails its CRC');
  });

  it('refuse an IHDR of another length', () => {
    const png = file(chunk('IHDR', new Uint8Array(12)), chunk('IDAT', deflateSync(new Uint8Array(1))));
    expect(() => decodePng(png)).toThrow('PNG IHDR of 12 bytes');
  });

  it('refuse a colour type other than RGB and RGBA', () => {
    const png = file(ihdr({ width: 1, height: 1, colorType: 3 }), chunk('IDAT', deflateSync(new Uint8Array(2))));
    expect(() => decodePng(png)).toThrow('PNG of colour type 3 and depth 8: only 8-bit RGB and RGBA are read');
  });

  it('refuse a depth other than 8 bits', () => {
    const png = file(ihdr({ width: 1, height: 1, depth: 16 }), chunk('IDAT', deflateSync(new Uint8Array(9))));
    expect(() => decodePng(png)).toThrow('PNG of colour type 6 and depth 16: only 8-bit RGB and RGBA are read');
  });

  it('refuse an interlaced image', () => {
    const png = file(ihdr({ width: 1, height: 1, interlace: 1 }), chunk('IDAT', deflateSync(new Uint8Array(5))));
    expect(() => decodePng(png)).toThrow('PNG with another compression, filter method or interlace: none is read');
  });

  it('refuse a file without IHDR', () => {
    expect(() => decodePng(file(chunk('IDAT', deflateSync(new Uint8Array(5)))))).toThrow('PNG without IHDR');
  });

  it('refuse a file without IDAT', () => {
    expect(() => decodePng(file(ihdr({ width: 1, height: 1 })))).toThrow('PNG without IDAT');
  });

  it('refuse image data of another size than the header gives', () => {
    const png = file(ihdr({ width: 1, height: 1 }), chunk('IDAT', deflateSync(new Uint8Array(4))));
    expect(() => decodePng(png)).toThrow('PNG image data of 4 bytes, expected 5');
  });

  it('refuse a row of an unknown filter type', () => {
    const png = file(ihdr({ width: 1, height: 1 }), chunk('IDAT', deflateSync(Uint8Array.of(5, 0, 0, 0, 0))));
    expect(() => decodePng(png)).toThrow('PNG row 0 has filter type 5');
  });

  it('refuse to write pixels of another size than the image', () => {
    expect(() => encodePng({ width: 2, height: 2, pixels: new Uint8Array(4) })).toThrow(
      '4 bytes of pixels for an image of 2 by 2',
    );
  });
});
