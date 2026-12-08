// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const LOOP = [0x4c, 0x00, 0xe0]; // JMP $E000
export const JAM = [0x02]; // a JAM opcode (docs/lookups/opcodes.ts)

/** A workload folder whose KERNAL starts at $E000 with `code`; BASIC and the character ROM are zeros. */
export function workload(dir: string, name: string, code: number[]): string {
  const folder = join(dir, name);
  mkdirSync(folder);
  const kernal = new Uint8Array(0x2000);
  kernal.set(code);
  kernal[0x1ffc] = 0x00; // the reset vector at $FFFC: $E000
  kernal[0x1ffd] = 0xe0;
  writeFileSync(join(folder, 'kernal.bin'), kernal);
  writeFileSync(join(folder, 'basic.bin'), new Uint8Array(0x2000));
  writeFileSync(join(folder, 'chargen.bin'), new Uint8Array(0x1000));
  return folder;
}
