// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The SID through the page's Worker entry on a worker thread, with the built module: the sidModule of init gives the
// machine a SID, so $D400-$D7FF answer, where without it they are open addresses.

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BASIC_SIZE, CHARGEN_SIZE, KERNAL_SIZE } from '../../packages/core/src/index.ts';
import { REQUIRE_SID_MODULE, SID_MODULE, SID_TIMEOUT, SID_WASM } from '../sid/sid-module.ts';
import { Host, MODES } from './harness.ts';

// The test project's types have no WebAssembly, which Node.js provides.
const WEB_ASSEMBLY = (globalThis as unknown as { WebAssembly: { Module: new (bytes: Uint8Array) => unknown } })
  .WebAssembly;

const NO_SID_MODULE = SID_MODULE === undefined && !REQUIRE_SID_MODULE;
const WIDTH = 504;
const BORDER_PIXEL = 20 * WIDTH + 300;
/** The border colours the program sets: green where both reads give back what it wrote, red where either does not. */
const PASS = 5;
const FAIL = 2;
/** The frame whose border the tests read: the program sets the border in its first hundred cycles. */
const SETTLED_FRAME = 3;
/** Where the KERNAL's image holds the reset vector, at $FFFC. */
const RESET_VECTOR = KERNAL_SIZE - 4;
/**
 * The program at $E000, which the reset vector names: it writes $05 to $D400 and reads $D401, a write-only register,
 * which answers the SID's bus value, the byte last written; then the same with $0A. Only where the SID answers do both
 * reads give back what was written; the program then sets the border to PASS, else to FAIL, and loops.
 *
 *   E000 A9 05     LDA #$05      E011 AD 01 D4  LDA $D401
 *   E002 8D 00 D4  STA $D400     E014 C9 0A     CMP #$0A
 *   E005 AD 01 D4  LDA $D401     E016 D0 05     BNE $E01D
 *   E008 C9 05     CMP #$05      E018 A9 05     LDA #PASS
 *   E00A D0 11     BNE $E01D     E01A 4C 1F E0  JMP $E01F
 *   E00C A9 0A     LDA #$0A      E01D A9 02     LDA #FAIL
 *   E00E 8D 00 D4  STA $D400     E01F 8D 20 D0  STA $D020
 *                                E022 4C 22 E0  JMP $E022
 */
const PROGRAM = [
  ...[0xa9, 0x05, 0x8d, 0x00, 0xd4, 0xad, 0x01, 0xd4, 0xc9, 0x05, 0xd0, 0x11],
  ...[0xa9, 0x0a, 0x8d, 0x00, 0xd4, 0xad, 0x01, 0xd4, 0xc9, 0x0a, 0xd0, 0x05],
  ...[0xa9, PASS, 0x4c, 0x1f, 0xe0, 0xa9, FAIL, 0x8d, 0x20, 0xd0, 0x4c, 0x22, 0xe0],
];

/** A KERNAL image of zeros with PROGRAM at $E000 and the reset vector naming it. */
function kernal(): ArrayBuffer {
  const image = new Uint8Array(KERNAL_SIZE);
  image.set(PROGRAM);
  image[RESET_VECTOR] = 0x00;
  image[RESET_VECTOR + 1] = 0xe0;
  return image.buffer;
}

/** The SID module, compiled. */
function sidModule(): unknown {
  if (SID_MODULE === undefined) {
    throw new Error(`${SID_WASM} is missing; run node tools/build-sid.mjs`);
  }
  return new WEB_ASSEMBLY.Module(SID_MODULE);
}

describe.each(MODES)('%s path on a worker thread with the SID module', { timeout: SID_TIMEOUT }, (mode) => {
  let host: Host;

  beforeEach(async () => {
    host = await Host.start({ mode, transport: 'thread' });
  });

  afterEach(async () => {
    await host.close();
  });

  /** Sends init with `fields`, runs PROGRAM and gives the border's colour in frame SETTLED_FRAME. */
  const border = async (fields: object): Promise<number> => {
    await host.init(fields);
    host.post({
      type: 'roms',
      kernal: kernal(),
      basic: new ArrayBuffer(BASIC_SIZE),
      chargen: new ArrayBuffer(CHARGEN_SIZE),
    });
    host.post({ type: 'power', on: true });
    host.post({ type: 'run' });
    let frame = await host.waitFrame();
    while (frame.frameNumber < SETTLED_FRAME) {
      frame = await host.waitFrame();
    }
    return frame.pixels[BORDER_PIXEL] as number;
  };

  it.skipIf(NO_SID_MODULE)('answers $D400-$D7FF once init carries the SID module', async () => {
    expect(await border({ sidModule: sidModule() })).toBe(PASS);
  });

  it('leaves $D400-$D7FF open where init carries no SID module', async () => {
    expect(await border({})).toBe(FAIL);
  });
});
