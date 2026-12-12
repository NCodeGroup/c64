// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The parts ROMS_SHARD splits the suites' ROM tests into (test/roms.ts).

import { describe, expect, it } from 'vitest';
import { LORENZ_PROGRAMS } from './lorenz/programs.ts';
import { DEFAULT_ROM_SECONDS, lorenzRomKey, ROM_SECONDS, viceRomKey } from './rom-seconds.ts';
import { assignRomShards, inRomShard, parseRomShard, romSeconds } from './roms.ts';
import { VICE_PROGRAMS } from './vice/programs.ts';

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

describe('assignRomShards', () => {
  const seconds = (key: string): number => ({ a: 5, b: 4, c: 3, d: 3 })[key] ?? 1;

  it('gives the longest program first to the part whose programs take the fewest seconds', () => {
    expect(assignRomShards(['a', 'b', 'c', 'd'], 2, seconds)).toEqual([1, 2, 2, 1]);
    expect(assignRomShards(['d', 'c', 'b', 'a'], 2, seconds)).toEqual([2, 1, 2, 1]);
  });

  it('gives programs that take as long to the parts in turn, the earlier first', () => {
    expect(assignRomShards(['x', 'y', 'z'], 3, seconds)).toEqual([1, 2, 3]);
    expect(assignRomShards(['x', 'y', 'z'], 2, seconds)).toEqual([1, 2, 1]);
  });

  it('gives every program to part 1 of 1, and nothing to an empty list', () => {
    expect(assignRomShards(['a', 'b', 'x'], 1, seconds)).toEqual([1, 1, 1]);
    expect(assignRomShards([], 3, seconds)).toEqual([]);
  });
});

describe('ROM_SECONDS', () => {
  const vice = (folder: string): string[] =>
    VICE_PROGRAMS.filter((p) => p.path.startsWith(`${folder}/`))
      .filter((p) => !(typeof p.expect === 'object' && 'needs' in p.expect))
      .map((p) => viceRomKey(p.path, p.cia));
  const lorenz = (disk: number): string[] =>
    LORENZ_PROGRAMS.filter((p) => p.disk === disk && p.status !== 'drive').map((p) => lorenzRomKey(p.name));
  const describes = [vice('CPU'), vice('CIA'), vice('interrupts'), lorenz(1), lorenz(2), lorenz(3), lorenz(4)];
  const keys = describes.flat();

  it('names each program the suites run by a key of its own', () => {
    expect(keys.filter((key, index) => keys.indexOf(key) !== index)).toEqual([]);
  });

  it('lists only programs the suites run, each at more seconds than DEFAULT_ROM_SECONDS', () => {
    expect(Object.keys(ROM_SECONDS).filter((key) => !keys.includes(key))).toEqual([]);
    expect(Object.entries(ROM_SECONDS).filter(([, time]) => !(time > DEFAULT_ROM_SECONDS))).toEqual([]);
  });

  it("gives a program its entry's seconds, and one without an entry DEFAULT_ROM_SECONDS", () => {
    expect(romSeconds(viceRomKey('CPU/decimalmode/scanner.prg', 'old'))).toBe(32.5);
    expect(romSeconds(lorenzRomKey('ldab'))).toBe(DEFAULT_ROM_SECONDS);
  });

  it("splits each describe into three parts whose seconds differ by at most its longest program's", () => {
    for (const programs of describes) {
      const parts = assignRomShards(programs, 3);
      const loads = [1, 2, 3].map((part) =>
        programs.filter((_, index) => parts[index] === part).reduce((sum, key) => sum + romSeconds(key), 0),
      );
      // A hundredth of a second covers the rounding of sums of tenths, and is less than any entry's tenth.
      expect(Math.max(...loads) - Math.min(...loads)).toBeLessThanOrEqual(Math.max(...programs.map(romSeconds)) + 0.01);
    }
  });
});
