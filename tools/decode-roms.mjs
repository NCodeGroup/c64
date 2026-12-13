// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Decodes the four secrets C64_ROM_KERNAL, C64_ROM_BASIC, C64_ROM_CHARGEN and C64_ROM_1541, each one image as base64,
// into kernal.bin, basic.bin, chargen.bin and dos1541.bin in a folder, for CI's ROM tests job (ADR-1011, decision 5).
// It writes nothing until all four decode to their kinds' sizes, and never prints a secret's value.
// Usage: node tools/decode-roms.mjs --out <folder>
// Exit code: 0 when it wrote the four images, 3 when a secret is unset or blank, so the job skips its tests, 1 when a
// secret is not base64 or decodes to another size than its image's, 2 on a usage error.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ROM_SIZES } from '../packages/web/src/lookups/roms.ts';
import { ROM_FILES } from './roms.mjs';

const SECRETS = {
  kernal: 'C64_ROM_KERNAL',
  basic: 'C64_ROM_BASIC',
  chargen: 'C64_ROM_CHARGEN',
  dos1541: 'C64_ROM_1541',
};
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

function fail(message) {
  console.error(`decode-roms: ${message}`);
  return 2;
}

function main(args, env) {
  let out;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out') {
      if (i + 1 >= args.length) return fail('--out needs a folder');
      out = resolve(process.cwd(), args[++i]);
    } else {
      return fail(`unexpected argument ${args[i]}`);
    }
  }
  if (out === undefined) return fail('usage: node tools/decode-roms.mjs --out <folder>');

  const unset = ROM_FILES.map((file) => SECRETS[file.slot]).filter((name) => (env[name] ?? '').trim() === '');
  if (unset.length > 0) {
    console.log(`decode-roms: ${unset.join(', ')} unset; the tests that need Commodore's ROMs are skipped`);
    return 3;
  }

  const images = [];
  for (const file of ROM_FILES) {
    const secret = SECRETS[file.slot];
    const text = env[secret].replace(/\s+/g, '');
    if (text.length % 4 !== 0 || !BASE64.test(text)) {
      console.error(`decode-roms: ${secret} is not base64`);
      return 1;
    }
    const bytes = Buffer.from(text, 'base64');
    if (bytes.length !== ROM_SIZES[file.kind]) {
      console.error(
        `decode-roms: ${secret} decodes to ${bytes.length} bytes; ${file.name} holds ${ROM_SIZES[file.kind]}`,
      );
      return 1;
    }
    images.push({ file, bytes });
  }

  mkdirSync(out, { recursive: true });
  for (const { file, bytes } of images) writeFileSync(join(out, file.name), bytes);
  console.log(`decode-roms: wrote kernal.bin, basic.bin, chargen.bin and dos1541.bin to ${out}`);
  return 0;
}

process.exitCode = main(process.argv.slice(2), process.env);
