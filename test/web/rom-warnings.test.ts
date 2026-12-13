// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { ROM_SIZES, type RomKind } from '../../packages/web/src/lookups/roms.ts';
import type { RomRecord } from '../../packages/web/src/roms/identify.ts';
import { KERNAL_WITHOUT_BASIC, romWarnings } from '../../packages/web/src/roms/warnings.ts';

const ADDED_AT = '2026-12-13T00:00:00.000Z';
const UNKNOWN_SHA1 = '0123456789abcdef0123456789abcdef01234567';

/** An image of `kind`, named after the dump `part` of `dumpKind`, or an unknown dump where `part` is null. */
function image(kind: RomKind, part: string | null, dumpKind: RomKind = kind): RomRecord {
  return {
    sha1: UNKNOWN_SHA1,
    crc32: '01234567',
    size: ROM_SIZES[kind],
    kind: dumpKind,
    part,
    label: part === null ? null : `${dumpKind} ${part}`,
    addedAt: ADDED_AT,
  };
}

const KERNAL = image('kernal', '901227-03');
const BASIC = image('basic', '901226-01');
const CHARGEN = image('chargen', '901225-01');

describe('romWarnings', () => {
  it('gives no warning for an empty profile', () => {
    expect(romWarnings({})).toEqual([]);
  });

  it('gives no warning for known dumps in their own slots', () => {
    expect(romWarnings({ kernal: KERNAL, basic: BASIC, chargen: CHARGEN })).toEqual([]);
  });

  it('warns about a KERNAL without a BASIC', () => {
    expect(romWarnings({ kernal: KERNAL, chargen: CHARGEN })).toEqual([
      { code: 'kernal-without-basic', slot: 'kernal', text: KERNAL_WITHOUT_BASIC },
    ]);
  });

  it('warns about an image that matches no dump', () => {
    expect(romWarnings({ kernal: KERNAL, basic: image('basic', null) })).toEqual([
      {
        code: 'unknown-dump',
        slot: 'basic',
        text: `The BASIC image is an unknown dump, SHA-1 ${UNKNOWN_SHA1}: it runs as it is.`,
      },
    ]);
  });

  it('warns about a slot that holds a known dump of another kind', () => {
    expect(romWarnings({ kernal: image('kernal', '901226-01', 'basic'), basic: BASIC })).toEqual([
      {
        code: 'other-kind',
        slot: 'kernal',
        text: 'The KERNAL slot holds 901226-01, basic 901226-01, a BASIC image.',
      },
    ]);
  });

  it("puts the KERNAL's warning before each slot's", () => {
    const codes = romWarnings({ kernal: image('kernal', null) }).map((warning) => warning.code);
    expect(codes).toEqual(['kernal-without-basic', 'unknown-dump']);
  });
});
