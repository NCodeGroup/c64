// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The parts ROMS_SHARD splits the suites' ROM tests into (test/roms.ts).

import { describe, expect, it } from 'vitest';
import { inRomShard, parseRomShard } from './roms.ts';

describe('ROMS_SHARD', () => {
  it('takes the whole of each suite where it is unset or empty', () => {
    expect(parseRomShard(undefined)).toEqual({ index: 1, count: 1 });
    expect(parseRomShard('')).toEqual({ index: 1, count: 1 });
  });

  it('reads <index>/<count>', () => {
    expect(parseRomShard('1/2')).toEqual({ index: 1, count: 2 });
    expect(parseRomShard('2/2')).toEqual({ index: 2, count: 2 });
    expect(parseRomShard('3/4')).toEqual({ index: 3, count: 4 });
  });

  it.each(['0/2', '3/2', '1/0', '2', '1/2/3', 'a/b', ' 1/2', '01/2'])('refuses %s', (text) => {
    expect(() => parseRomShard(text)).toThrow(`ROMS_SHARD is ${text}, not <index>/<count>`);
  });

  it('gives each position to one part, the parts taking turns', () => {
    const positions = [0, 1, 2, 3, 4, 5, 6];
    expect(positions.filter((p) => inRomShard(p, { index: 1, count: 2 }))).toEqual([0, 2, 4, 6]);
    expect(positions.filter((p) => inRomShard(p, { index: 2, count: 2 }))).toEqual([1, 3, 5]);
    expect(positions.filter((p) => inRomShard(p, { index: 1, count: 1 }))).toEqual(positions);
  });
});
