// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The screen VICE's reference screenshots show, per VIC-II model: the border's width left and right of the display
// window's 320 pixels, and the first and last raster line shown, for VICE's default border mode, normal borders.
//
// Source: docs/references/vice-testprogs.md, "Reference screenshots", which read vice/src/viciisc/vicii-timing.h,
// vicii-timing.c, vicii-resources.c and vicii.c and vice/src/vicii.h at VICE's tag 3.10.0, commit
// 4d283a2e7dd59b7e378524878e81ecc7826b700c: the 6569's row is PAL's normal borders, and the 6567R8's and 6567R56A's are
// NTSC's and NTSCOLD's, which VICE writes with comments `8 + 20` and `254 + 20` that the summary did not read further.
// Those files are GPL-2.0-or-later; the numbers are copied as facts about VICE's output.

export type ViceScreenModel = '6569' | '6567R8' | '6567R56A';

export interface ViceScreen {
  /** The pixels left of the display window: VICII_SCREEN_<standard>_NORMAL_LEFTBORDERWIDTH. */
  readonly leftBorder: number;
  /** The pixels right of it: VICII_SCREEN_<standard>_NORMAL_RIGHTBORDERWIDTH. */
  readonly rightBorder: number;
  /** The first raster line shown: VICII_<standard>_NORMAL_FIRST_DISPLAYED_LINE. */
  readonly firstLine: number;
  /** The last raster line shown: VICII_<standard>_NORMAL_LAST_DISPLAYED_LINE. */
  readonly lastLine: number;
}

/** The display window's width, VICII_SCREEN_XPIX of viciitypes.h. */
export const VICE_WINDOW_WIDTH = 320;

/** The raster line VICE places the display window's first line on, VICII_NO_BORDER_FIRST_DISPLAYED_LINE. */
export const VICE_WINDOW_FIRST_LINE = 51;

export const VICE_SCREENS: Readonly<Record<ViceScreenModel, ViceScreen>> = {
  '6569': { leftBorder: 0x20, rightBorder: 0x20, firstLine: 0x10, lastLine: 0x11f },
  '6567R8': { leftBorder: 0x20, rightBorder: 0x20, firstLine: 0x1c, lastLine: 0x112 },
  '6567R56A': { leftBorder: 0x20, rightBorder: 0x20, firstLine: 0x1c, lastLine: 0x112 },
};
