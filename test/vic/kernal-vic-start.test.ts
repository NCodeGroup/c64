// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The KERNAL column of the table under "VIC-II registers after the start" in docs/references/open-roms.md holds the
// 47 bytes that KERNAL 901227-03 copies from $ECB9 to $ECE7 into the VIC-II's registers $D000 to $D02E as it starts.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { KERNAL_BASE } from '../../packages/core/src/memory/c64-bus.ts';
import { NEEDS_ROMS, requireRoms } from '../roms.ts';

/** The summary that holds the table. */
const SUMMARY = fileURLToPath(new URL('../../docs/references/open-roms.md', import.meta.url));

/** The heading of the table's section. */
const SECTION = '## VIC-II registers after the start';

/** The table's column of KERNAL 901227-03, counted as `line.split('|')` counts it. */
const KERNAL_COLUMN = 3;

/** The VIC-II's first register (docs/references/c64-memory-map.md, "I/O area `$D000-$DFFF` layout"). */
const VIC_BASE = 0xd000;

/** The registers the start writes, `$D000` to `$D02E` (docs/references/open-roms.md). */
const VIC_TABLE_LENGTH = 47;

/** Where KERNAL 901227-03 holds the bytes it copies into the registers (docs/references/open-roms.md). */
const KERNAL_VIC_TABLE = 0xecb9;

/** The dump the table's KERNAL column names (packages/web/src/lookups/roms.ts). */
const KERNAL_PART = '901227-03';

/** A register cell, such as `$D000` or `$D000` to `$D00F`. */
const REGISTERS = /^`\$([0-9A-F]{4})`(?: to `\$([0-9A-F]{4})`)?$/;

/** A byte cell, such as `$9B`, or `$01` to `$07`, in order, which counts up by one from register to register. */
const BYTES = /^`\$([0-9A-F]{2})`(?: to `\$([0-9A-F]{2})`, in order)?$/;

/**
 * The KERNAL column's bytes, in the table's order, each with its register's offset from VIC_BASE. A row whose cells
 * don't match REGISTERS and BYTES, or whose bytes in order don't end at the register range's end, gives none. The scan
 * assumes the section holds no fenced code block, as it holds none today: a `## ` line inside one would end it early.
 */
function kernalColumn(text: string): [number, number][] {
  const start = text.indexOf(`\n${SECTION}\n`);
  const end = text.indexOf('\n## ', start + 1);
  const column: [number, number][] = [];
  for (const line of text.slice(start, end).split('\n')) {
    const cells = line.split('|').map((cell) => cell.trim());
    const registers = REGISTERS.exec(cells[1] ?? '');
    const bytes = BYTES.exec(cells[KERNAL_COLUMN] ?? '');
    if (registers === null || bytes === null) continue;
    const first = Number.parseInt(registers[1]!, 16) - VIC_BASE;
    const last = Number.parseInt(registers[2] ?? registers[1]!, 16) - VIC_BASE;
    const byte = Number.parseInt(bytes[1]!, 16);
    const step = bytes[2] === undefined ? 0 : 1;
    if (step === 1 && Number.parseInt(bytes[2]!, 16) !== byte + last - first) continue;
    for (let offset = first; offset <= last; offset++) column.push([offset, byte + step * (offset - first)]);
  }
  return column;
}

const column = kernalColumn(readFileSync(SUMMARY, 'utf8'));

describe('the VIC-II start table of docs/references/open-roms.md', () => {
  it('gives one KERNAL byte for each register from $D000 to $D02E, in order', () => {
    expect(column.map(([offset]) => offset)).toEqual(Array.from({ length: VIC_TABLE_LENGTH }, (_, offset) => offset));
  });

  it(`gives KERNAL 901227-03's bytes at $ECB9 to $ECE7 ${NEEDS_ROMS}`, (context) => {
    const set = requireRoms(context);
    expect(set.kernal.dump?.part).toBe(KERNAL_PART);
    const start = KERNAL_VIC_TABLE - KERNAL_BASE;
    expect([...set.kernal.bytes.subarray(start, start + VIC_TABLE_LENGTH)]).toEqual(column.map(([, byte]) => byte));
  });
});
