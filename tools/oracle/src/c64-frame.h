// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The frame file of scope `c64` (docs/designs/emulator-design.md, section 11.5): the frame VirtualC64's VIC-II
// finished last, read through tools/oracle/patches/0003-stable-frame.patch. Its twin is frameText in
// packages/core/src/headless/c64-frame.ts.

#pragma once

#include "vcconfig.h"
#include "C64.h"

#include <cstdio>
#include <stdexcept>

using namespace vc64;

namespace c64_frame_detail
{

constexpr int COLORS = 16; // the VIC-II's palette
// A texel's digit by its place in the palette; `?` stands for a texel that is none of the 16 colours.
constexpr char DIGITS[] = "0123456789abcdef?";

} // namespace c64_frame_detail

// Writes the last frame c64 finished to out: the header line, then one line of runs per row of the window. A texel
// holds a colour, so each one is looked up in the VIC-II's own palette.
inline void writeC64Frame(const C64 &c64, std::FILE *out)
{
    using namespace c64_frame_detail;

    if (c64.frame == 0)
        throw std::runtime_error("the run ends before its first frame is complete");
    u32 palette[COLORS];
    for (int i = 0; i < COLORS; i++)
        palette[i] = c64.vic.getColor(i);
    const long top = PAL::FIRST_VISIBLE_LINE;
    const long left = PAL::FIRST_VISIBLE_PIXEL;
    const long width = PAL::VISIBLE_PIXELS;
    const long height = static_cast<long>(c64.vic.numVisibleLines());
    const u32 *pixels = c64.vic.oracleFrame().pixels.ptr;
    std::fprintf(out, "#ncode-c64-frame %ld %ld %ld %ld\n", width, height, top, left);
    for (long row = 0; row < height; row++)
    {
        const u32 *texels = pixels + (top + row) * Texture::width + left;
        int run = -1; // the palette index of the run being counted
        long count = 0;
        for (long x = 0; x < width; x++)
        {
            int index = 0;
            while (index < COLORS && palette[index] != texels[x])
                index++;
            if (index == run)
            {
                count++;
                continue;
            }
            if (run >= 0)
                std::fprintf(out, "%c*%ld ", DIGITS[run], count);
            run = index;
            count = 1;
        }
        std::fprintf(out, "%c*%ld\n", DIGITS[run], count);
    }
}
