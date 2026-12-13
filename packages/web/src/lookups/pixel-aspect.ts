// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The pixel aspect ratio of the VIC-II's picture for each video standard: a pixel's width over its height.
//
// Source: docs/references/pixel-aspect-ratio.md, from VICE's vicii_get_pixel_aspect() in vice/src/viciisc/vicii.c at
// tag 3.10.0, commit 4d283a2e7dd59b7e378524878e81ecc7826b700c. That file is GPL-2.0-or-later by its header; the numbers
// are copied as facts about VICE's output and no code is copied. Each value equals the square pixels a line of its
// video standard over the chip's pixels a line, rounded to eight decimals, as the summary's section "Derivation"
// derives it from the standards' line timing. Each chip's standard comes from docs/references/vice-testprogs.md.

/** The video standards of VICE's `MachineVideoStandard`, without the `MACHINE_SYNC_` prefix. */
export type VideoSync = 'PAL' | 'PALN' | 'NTSC' | 'NTSCOLD';

/** A pixel's width over its height for each video standard, as VICE's vicii_get_pixel_aspect() returns it. */
export const PIXEL_ASPECT: Readonly<Record<VideoSync, number>> = {
  PAL: 0.93650794,
  PALN: 0.90769231,
  NTSC: 0.75,
  NTSCOLD: 0.76171875,
};

/** The video standard VICE runs each chip of `VIC_GEOMETRY` with. */
export const SYNC_OF_CHIP = {
  '6569': 'PAL',
  '6567R8': 'NTSC',
  '6567R56A': 'NTSCOLD',
} as const satisfies Record<string, VideoSync>;
