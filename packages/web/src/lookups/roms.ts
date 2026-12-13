// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Known dumps of the C64's and the 1541's ROMs: part number, size, SHA-1 and CRC32. No ROM is in the repository.
//
// Source: docs/references/rom-checksums.md. Its hashes were computed on 2026-12-06 over the files VICE ships in
// vice/data/C64 and vice/data/DRIVES of https://github.com/VICE-Team/svn-mirror at head
// 72b2ec50a890083ab94f228015bf18904d01298d. Part numbers come from VICE's file names and from comments in
// vice/src/c64/c64rom.h. On 2026-12-13 every hash was checked against MAME's ROM definitions at tag mame0289, commit
// f34f02505e32c1993c6a782b6814232cbfc74e36: src/mame/commodore/c64.cpp and src/devices/bus/cbmiec/c1541.cpp.
//
// `sha1Sources` and `crc32Sources` count the independent sources of each hash: 2 where VICE's c64rom.h or MAME's
// table gives the shipped file's value, 1 where the shipped file is the only source. The ROM manager identifies an
// image by its SHA-1 whatever the count, and warns about an image that matches no dump without blocking it.

export type RomKind = 'kernal' | 'basic' | 'chargen' | 'drive';

/** The number of independent sources of a hash. */
export type HashSources = 1 | 2;

export interface RomDump {
  readonly kind: RomKind;
  readonly part: string;
  readonly label: string;
  readonly size: number;
  readonly sha1: string;
  readonly crc32: string;
  readonly sha1Sources: HashSources;
  readonly crc32Sources: HashSources;
}

export const ROM_SIZES: Readonly<Record<RomKind, number>> = {
  kernal: 8192,
  basic: 8192,
  chargen: 4096,
  drive: 16384,
};

function rom(
  kind: RomKind,
  part: string,
  label: string,
  sha1: string,
  crc32: string,
  sha1Sources: HashSources,
  crc32Sources: HashSources = sha1Sources,
): RomDump {
  return { kind, part, label, size: ROM_SIZES[kind], sha1, crc32, sha1Sources, crc32Sources };
}

export const ROM_DUMPS: readonly RomDump[] = [
  rom('kernal', '901227-01', 'KERNAL revision 1', '87cc04d61fc748b82df09856847bb5c2754a2033', 'dce782fa', 2),
  rom('kernal', '901227-02', 'KERNAL revision 2', '0e2e4ee3f2d41f00bed72f9ab588b83e306fdb13', 'a5c687b3', 2),
  rom('kernal', '901227-03', 'KERNAL revision 3', '1d503e56df85a62fee696e7618dc5b4e781df1bb', 'dbe3e7c7', 2),
  rom('kernal', '906145-02', 'KERNAL, Japanese', '4ff0f11e80f4b57430d8f0c3799ed0f0e0f4565d', '3a9ef6f1', 2),
  rom('kernal', '251104-04', 'KERNAL, SX-64', 'aa136e91ecf3c5ac64f696b3dbcbfc5ba0871c98', '2c5965d4', 2),
  rom('kernal', '390852-01', 'KERNAL, C64 Games System', '3ad6cc1837c679a11f551ad1cf1a32dd84ace719', '505365d4', 2, 1),
  rom('kernal', '901246-01', 'KERNAL, Educator 64 (4064)', '6c4fa9465f6091b174df27dfe679499df447503c', '789c8cc5', 2),
  rom('basic', '901226-01', 'BASIC V2', '79015323128650c742a3694c9429aa91f355905e', 'f833d117', 2),
  rom('chargen', '901225-01', 'Character ROM', 'adc7c31e18c7c7413d54802ef2f4193da14711aa', 'ec4272ee', 2),
  rom('chargen', '906143-02', 'Character ROM, Japanese', '0fad19dbcdb12461c99657b2979dbb5c2e47b527', '1604f6c1', 2),
  rom('drive', '325302-01+901229-05', '1541', 'ab16f56989b27d89babe5f89c5a8cb3da71a82f0', '57224cde', 2),
  rom('drive', '251968-03', '1541-II', 'd3b78c3dbac55f5199f33f3fe0036439811f7fb3', '899fa3c5', 2),
  rom('drive', '325302+3-01', '1540', '3477c14e0c79faa445224dad16534f04ed143e44', '718d42b1', 1),
];

/**
 * VICE's additive 16-bit checksum of each KERNAL, from c64rom.h. Revision 2 and the SX-64 KERNAL share 50955, so
 * the checksum never identifies a dump: SHA-1 is the key.
 */
export const KERNAL_ADDITIVE_CHECKSUMS: Readonly<Record<string, number>> = {
  '901227-01': 54525,
  '901227-02': 50955,
  '901227-03': 50954,
  '906145-02': 53635,
  '251104-04': 50955,
  '390852-01': 46538,
  '901246-01': 49680,
};
