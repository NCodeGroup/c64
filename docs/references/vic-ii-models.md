# VIC-II chip models and revisions (6569, 6567R8, 6567R56A, 8565, 8562, grey dots)

## Sources (all fetched 2026-12-06)

1. **VICE `viciisc` chip model tables**: `vice/src/viciisc/vicii-chip-model.c` (author header: Daniel Kahlin; "free software ... GNU General Public License ... version 2 ... or (at your option) any later version"), `vicii-resources.c`, `vicii-draw-cycle.c`, `vicii-cycle.c`, from <https://github.com/VICE-Team/svn-mirror/tree/main/vice/src/viciisc> (read 2026-12-06 on branch `main`, and 2026-12-08 at tag `3.10.0`, commit `4d283a2e7dd59b7e378524878e81ecc7826b700c`: section "The re-read at VICE's tag 3.10.0"). This is cycle-exact emulator source built on hardware tests: it is the best machine-readable per-cycle table available, but it is an emulator's model, not Commodore documentation.
2. **Bauer VIC article** (`vic-ii-bauer.md`), section 3.4 for lines/cycles per model.
3. **C64-Wiki "VIC"** <https://www.c64-wiki.com/wiki/VIC> (licence: UNCONFIRMED, wiki content). Revision lists and the grey-dots statement.
4. **Wikipedia "MOS Technology VIC-II"** <https://en.wikipedia.org/wiki/MOS_Technology_VIC-II> (CC BY-SA 4.0 per Wikipedia convention; licence line not seen in the fetched extract: UNCONFIRMED). Revision/part list and process history.
5. VirtualC64 documentation was NOT fetched; no statement here is sourced from it (UNCONFIRMED whether it documents anything different).

## What the emulator uses it for

Model selection (PAL 6569 / NTSC 6567R8 / old NTSC 6567R56A / newer 8565 and 8562): lines per frame, cycles per line, the full per-half-cycle fetch/BA table, light pen IRQ mode, colour latency/grey-dot behaviour, luminance table choice.

## Model summary

| Chip | Video | Lines | Cycles/line | Luma levels | Notes |
|---|---|---|---|---|---|
| 6569R1 | PAL-B | 312 | 63 | 5 (VICE "5 luma", C64-Wiki "R1 = only 5 lumas") | "old" luminances; old light-pen IRQ mode (VICE) |
| 6569 (R3/R4/R5) | PAL-B | 312 | 63 | 9 ("new luminances" flag = 1) | VICE `chip_model_mos6569r3`; old light pen IRQ mode off |
| 8565 (R2 most common) | PAL-B | 312 | 63 | 9 | HMOS-II, +5 V only; VICE `color_latency = 0` (grey dots) |
| 6567R8 | NTSC-M | 263 | 65 | 9 | VICE `chip_model_mos6567r8`, `color_latency = 1` |
| 8562 | NTSC-M | 263 | 65 | 9 | HMOS-II; VICE `color_latency = 0` (grey dots) |
| 6567R56A | NTSC-M ("old NTSC") | 262 | 64 | VICE: "5? luma" (flagged uncertain by VICE) | old light-pen IRQ mode on; ceramic early chip per Wikipedia |
| 6572 | PAL-N | VICE table says 312 lines, 65 cycles | "9? luma, ?" (uncertain in VICE) | uses the NTSC cycle table |

- Lines/cycles per Bauer 3.4: 6567R56A 262 lines, 64 cycles, 234 visible lines, 411 visible pixels per line; 6567R8 263 lines, 65 cycles, 235 visible lines, 418 pixels; 6569 312 lines, 63 cycles, 284 visible lines, 403 pixels.
- Revisions listed by C64-Wiki: 6567 "R56A/R7/R8/R9"; 6569 "R1/R3/R4/R5"; 8565 "R2". Wikipedia: "6569R1 (usually gold plated), 6569R3, 6569R4 and 6569R5. The most common version of 8565 is 8565R2." Early (1982-early 1983) chips: ceramic, "generated 64 NTSC color clocks per line ... did not output separated chroma and luminance"; later "65 color clocks per line (for NTSC, 63 for PAL)". (Wikipedia text; the original source is unspecified.)
- Wikipedia also records that "The 85xx VIC-II used in C64Cs was made with the more modern 3.5 um HMOS process and requires only a single 5V power rail instead of the dual 12V and 5V rails of the 65xx". C64-Wiki: "The NMOS variants 6566/67/69 require +12V on Pin 13/Vdd; the HMOS-II variants (8562/65) require only +5V DC."
- Luminance: Bauer 3.3: "Older revisions (6569R1) produced five distinct levels, while newer version increased this to nine levels." Pepto's palette calculations: <https://www.pepto.de/projects/colorvic/> (not fetched). Marko Makela measured luminance voltages for 6569R1, R3, R4, R5, 6567R56A and R8 (file listed in the funet chipdata index; not fetched): numeric luminance values UNCONFIRMED here.

## Grey dots

- C64-Wiki: "The 856x variants exhibit the Grey Dots problem." (i.e. 8565 / 8562; also 8566/8564 in the C128, per the search snippet).
- VICE implementation (what the emulator can copy): the two model flags `color_latency` (1 for 6569R1, 6569R3, 6567R8, 6567R56A, 6572; 0 for 8565, 8562) and, in `vicii-draw-cycle.c`, for `color_latency == 0` the function `draw_colors_8565`: `/* special case for grey dot handling */ if (i == 0 && pixel_buffer[lookup_index] == last_color_reg) { pixel_buffer[lookup_index] = 0x0f; }` i.e. the first pixel of the 8-pixel group drawn in the same cycle as a colour-register write to that colour index gets colour 15 (light grey) instead. Plus differences in sprite multicolor-bit update timing (`update_sprite_mc_bits_8565()` at pixel 6 versus `update_sprite_mc_bits_6569()` at pixel 7) and `vmode11_pipe` (ECM/BMM latch) timing for latency models. The physical cause is not documented in the fetched sources: UNCONFIRMED.
- `vicii_cycle` retriggers the light pen with `x_extra_bits = (vicii.color_latency ? 2 : 1)`: the LPX offset differs by model.
- `lightpen_old_irq_mode` = 1 for 6569R1 and 6567R56A (old chips deliver the light-pen IRQ differently); exact semantics not fetched: UNCONFIRMED.

## Differences known to affect timing-critical code

Only those stated in the sources: cycles per line (63/64/65) and lines per frame (312/262/263), the sprite/refresh/idle positions (tables below), the `color_latency` pixel pipeline, the light-pen offset, and the 6567R56A/6569R1 luminance and light-pen IRQ differences. Other known revision differences (e.g. the VSP bug, badline/DEN details, "6569R1 vs R3 sprite crunch", 6567R56A LPX offset) are NOT confirmed by fetched sources: UNCONFIRMED. Wikipedia only says VSP "did not work reliably on some VIC-II revisions".

## VICE per-half-cycle tables (vicii-chip-model.c), condensed

Columns: `cycle(s): x=<X coordinate at start of phi1, hex> <phi1 access>|<phi2 access> BA=<BA-related sprite set>|<same for phi2> <flags>`.
Access codes: `p<n>` sprite pointer (p-access), `s<n>.<0,1,2>` sprite data byte 0-2 (s-access), `r` refresh, `c` video-matrix c-access, `g` g-access, `i` idle, `-` none. `BA=C` means BA low for the badline c-fetch window (`BaFetch`), `(a,b,c)` means BA low for those sprites' DMA windows (`BaSpr*`). Flags are VICE's per-half-cycle housekeeping markers: `VC` = VCBASE->VC load (Bauer rule 2), `RC` = RC update/VCBASE reload check (rule 5), `MCBASE<-MC` = sprite MCBASE update (Bauer rule 7), `SprCrunch` = check sprite crunch (rule 7a), `SprDma` = check sprite DMA start (rule 2), `SprExp` = check Y-expansion flip-flop (rule 3), `SprDisp` = display on/off check (rule 4), `Brd*` = border flip-flop checks. A flag after `/` is attached to the phi2 row. The half-cycle row VICE gives each flag is in "The re-read at VICE's tag 3.10.0", and [the VIC-II's design](../designs/vic-ii.md), section 5, says how each is applied. Table x coordinates in the cycle where X wraps (cycle 14 starts at x=$004) agree with Bauer's X coordinate rows.

```
== 6569 (PAL, 63 cycles)
1: x=0x194 p3|s3.0 BA=(3,4)|(3,4)
2: x=0x19c s3.1|s3.2 BA=(3,4,5)|(3,4,5)
3: x=0x1a4 p4|s4.0 BA=(4,5)|(4,5)
4: x=0x1ac s4.1|s4.2 BA=(4,5,6)|(4,5,6)
5: x=0x1b4 p5|s5.0 BA=(5,6)|(5,6)
6: x=0x1bc s5.1|s5.2 BA=(5,6,7)|(5,6,7)
7: x=0x1c4 p6|s6.0 BA=(6,7)|(6,7)
8: x=0x1cc s6.1|s6.2 BA=(6,7)|(6,7)
9: x=0x1d4 p7|s7.0 BA=(7)|(7)
10: x=0x1dc s7.1|s7.2 BA=(7)|(7)
11: x=0x1e4 r|- BA=-|-
12-13: x=0x1ec r|- BA=C|C
14: x=0x004 r|- BA=C|C /VC
15: x=0x00c r|c BA=C|C /SprCrunch
16: x=0x014 g|c BA=C|C /MCBASE<-MC
17: x=0x01c g|c BA=C|C /BrdL1
18: x=0x024 g|c BA=C|C /BrdL0
19-54: x=0x02c g|c BA=C|C
55: x=0x14c g|- BA=(0)|(0) SprDma
56: x=0x154 i|- BA=(0)|(0) SprDma /BrdR0 | SprExp
57: x=0x15c i|- BA=(0,1)|(0,1) /BrdR1
58: x=0x164 p0|s0.0 BA=(0,1)|(0,1) SprDisp /RC
59: x=0x16c s0.1|s0.2 BA=(0,1,2)|(0,1,2)
60: x=0x174 p1|s1.0 BA=(1,2)|(1,2)
61: x=0x17c s1.1|s1.2 BA=(1,2,3)|(1,2,3)
62: x=0x184 p2|s2.0 BA=(2,3)|(2,3)
63: x=0x18c s2.1|s2.2 BA=(2,3,4)|(2,3,4)
== 6567R8 (NTSC, 65 cycles), also used for 8562
1: x=0x19c s3.1|s3.2 BA=(3,4,5)|(3,4,5)
2: x=0x1a4 p4|s4.0 BA=(4,5)|(4,5)
3: x=0x1ac s4.1|s4.2 BA=(4,5,6)|(4,5,6)
4: x=0x1b4 p5|s5.0 BA=(5,6)|(5,6)
5: x=0x1bc s5.1|s5.2 BA=(5,6,7)|(5,6,7)
6: x=0x1c4 p6|s6.0 BA=(6,7)|(6,7)
7: x=0x1cc s6.1|s6.2 BA=(6,7)|(6,7)
8: x=0x1d4 p7|s7.0 BA=(7)|(7)
9: x=0x1dc s7.1|s7.2 BA=(7)|(7)
10: x=0x1e4 i|- BA=-|-
11: x=0x1ec r|- BA=-|-
12-13: x=0x1f4 r|- BA=C|C
14: x=0x004 r|- BA=C|C /VC
15: x=0x00c r|c BA=C|C /SprCrunch
16: x=0x014 g|c BA=C|C /MCBASE<-MC
17: x=0x01c g|c BA=C|C /BrdL1
18: x=0x024 g|c BA=C|C /BrdL0
19-54: x=0x02c g|c BA=C|C
55: x=0x14c g|- BA=-|-
56: x=0x154 i|- BA=(0)|(0) SprDma /BrdR0 | SprExp
57: x=0x15c i|- BA=(0)|(0) SprDma /BrdR1
58: x=0x164 i|- BA=(0,1)|(0,1) /RC
59: x=0x16c p0|s0.0 BA=(0,1)|(0,1) SprDisp
60: x=0x174 s0.1|s0.2 BA=(0,1,2)|(0,1,2)
61: x=0x17c p1|s1.0 BA=(1,2)|(1,2)
62: x=0x184 s1.1|s1.2 BA=(1,2,3)|(1,2,3)
63: x=0x184 p2|s2.0 BA=(2,3)|(2,3)
64: x=0x18c s2.1|s2.2 BA=(2,3,4)|(2,3,4)
65: x=0x194 p3|s3.0 BA=(3,4)|(3,4)
== 6567R56A (old NTSC, 64 cycles)
1: x=0x19c p3|s3.0 BA=(3,4)|(3,4)
2: x=0x1a4 s3.1|s3.2 BA=(3,4,5)|(3,4,5)
3: x=0x1ac p4|s4.0 BA=(4,5)|(4,5)
4: x=0x1b4 s4.1|s4.2 BA=(4,5,6)|(4,5,6)
5: x=0x1bc p5|s5.0 BA=(5,6)|(5,6)
6: x=0x1c4 s5.1|s5.2 BA=(5,6,7)|(5,6,7)
7: x=0x1cc p6|s6.0 BA=(6,7)|(6,7)
8: x=0x1d4 s6.1|s6.2 BA=(6,7)|(6,7)
9: x=0x1dc p7|s7.0 BA=(7)|(7)
10: x=0x1e4 s7.1|s7.2 BA=(7)|(7)
11: x=0x1ec r|- BA=-|-
12-13: x=0x1f4 r|- BA=C|C
14: x=0x004 r|- BA=C|C /VC
15: x=0x00c r|c BA=C|C /SprCrunch
16: x=0x014 g|c BA=C|C /MCBASE<-MC
17: x=0x01c g|c BA=C|C /BrdL1
18: x=0x024 g|c BA=C|C /BrdL0
19-54: x=0x02c g|c BA=C|C
55: x=0x14c g|- BA=-|-
56: x=0x154 i|- BA=(0)|(0) SprDma /BrdR0 | SprExp
57: x=0x15c i|- BA=(0)|(0) SprDma /BrdR1
58: x=0x164 i|- BA=(0,1)|(0,1) SprDisp /RC
59: x=0x16c p0|s0.0 BA=(0,1)|(0,1)
60: x=0x174 s0.1|s0.2 BA=(0,1,2)|(0,1,2)
61: x=0x17c p1|s1.0 BA=(1,2)|(1,2)
62: x=0x184 s1.1|s1.2 BA=(1,2,3)|(1,2,3)
63: x=0x18c p2|s2.0 BA=(2,3)|(2,3)
64: x=0x194 s2.1|s2.2 BA=(2,3,4)|(2,3,4)
```

(Cycles 19-54 are identical in all three tables: `g|c`, x increments by 8 per cycle from $02c; BA=C|C. In the 6567R8 table cycle numbering shifts because sprite 3's p-access is the last cycle (65) of the previous line.)

## The re-read at VICE's tag 3.10.0

Read 2026-12-08 at tag `3.10.0`, commit `4d283a2e7dd59b7e378524878e81ecc7826b700c` ([vice.md](vice.md)), from
`https://raw.githubusercontent.com/VICE-Team/svn-mirror/4d283a2e7dd59b7e378524878e81ecc7826b700c/vice/src/viciisc/<file>`.
Line numbers are of the files at that tag. SHA-256: `vicii-chip-model.c`
`95ea3ef61e59a1c850ff516c1a827ae849521dce3199307586e061af97db639d`, `vicii-cycle.c`
`561876187fde8bfe8636e64593543aa77a5e0855ebbd9fe56d9da4fa6eb564ba`, `vicii-mem.c`
`f8e2bdd30fbe8abf60a7e77647723f4615834e5b414f2695698ed28b31857edf`, `vicii-irq.c`
`527433a575005fc89a4f6fce9c9c0681db95b65468de8bd9929f8f5a66a38d39`. Also read: `vicii-fetch.c`, `vicii.c`,
`vicii-phi1.c`, `viciitypes.h`, `vicii-chip-model.h`. Each file's header says "either version 2 of the License,
or (at your option) any later version".

- **The tables equal the lookup.** `cycle_tab_pal` (lines 111 to 238), `cycle_tab_ntsc` (272 to 403) and
  `cycle_tab_ntsc_old` (437 to 566) were parsed and compared with the three arrays of
  `packages/core/src/lookups/vic-cycles.ts`, field by field: the X coordinate of the first-phase row, the access
  of each phase, BA of both half-cycles, and the flags of both half-cycles as `marks`. All 63, 65 and 64 rows
  are identical. The 6567R8's X of `$184` in both cycle 62 and cycle 63 is the file's own (lines 396 to 397).
- **The flags** (lines 86 to 97) and the lookup's marks: `UpdateVc` is `VC`, `ChkSprCrunch` `SprCrunch`,
  `UpdateMcBase` `MCBASE<-MC`, `ChkBrdL1`, `ChkBrdL0`, `ChkBrdR0` and `ChkBrdR1` the four `Brd` marks, `ChkSprDma`
  `SprDma`, `ChkSprExp` `SprExp`, `ChkSprDisp` `SprDisp`, `UpdateRc` `RC`.
- **The half-cycle row of each flag in the 6569's table:** `UpdateVc` on `Phi2(14)`, `ChkSprCrunch` on
  `Phi2(15)`, `UpdateMcBase` on `Phi2(16)`, `ChkBrdL1` on `Phi2(17)`, `ChkBrdL0` on `Phi2(18)`, `ChkSprDma` on
  `Phi1(55)` and `Phi1(56)`, `ChkBrdR0 | ChkSprExp` on `Phi2(56)`, `ChkBrdR1` on `Phi2(57)`, `ChkSprDisp` on
  `Phi1(58)`, `UpdateRc` on `Phi2(58)`.
- **One entry per cycle.** `vicii_chip_model_set` (lines 579 to 811) merges the two rows of a cycle:
  `unsigned int f = flags_phi[0] | flags_phi[1];` (line 731), so the row of a flag is not kept. BA is the
  first-phase row's (lines 735 to 736).
- **`vicii_cycle()`** (`vicii-cycle.c` line 374) is called once per cycle and applies every flag of the cycle in
  that call, in this order: the second-phase sprite fetch of the cycle before (line 383, "perform phi2 fetch after
  the cpu has executed"); the first-phase fetch, `vicii.last_read_phi1 = cycle_phi1_fetch(...)` (line 402); the
  end and start of a line in cycle 1 and the counter (lines 447 to 460); the raster compare (464 to 474); the
  sprite flags (492 to 511); the bad line check (523 to 531); `UpdateVc` (543) and `UpdateRc` (553); BA (572 to
  592); the matrix fetch (594 to 602). The sprite crunch is tested in the `$D017` write (`vicii-mem.c` line 198).
- **The raster counter.** In cycle 1 `raster_line++`, except after the last line, where `start_of_frame` is set
  and `vicii_cycle_start_of_frame()` (line 202) sets `raster_line = 0` and `refresh_counter = 0xff` in cycle 2.
  The compare: `if (raster_line == raster_irq_line) { if (!raster_irq_triggered) { vicii_irq_raster_trigger();
raster_irq_triggered = 1; } } else raster_irq_triggered = 0;`, in every call.
- **The bad line.** `check_badline()` (line 51) sets `bad_line` to whether `(raster_line & 7) == ysmooth`, in
  every call while `allow_bad_lines` is set. `allow_bad_lines` becomes the DEN bit in any call on line `$30`
  while it is 0, and once more in cycle 1 of the line after `$30` (line 228 on), and is cleared at the start of
  the frame and after line `$f7`.
- **BA and the three cycles** (lines 572 to 592): `ba_low` is set when `bad_line` and the cycle's `BaFetch`, or
  a sprite's DMA and its BA bit. "If ba_low transitioning from non-active to active, always count 3 cycles before
  allowing any Phi2 accesses": `prefetch_cycles` is `3 + 1` while BA is high and counts down by one in each
  call with BA low, so it is 0 from the fourth consecutive cycle of BA low. While it is not 0, the matrix fetch
  stores `0xff` and `ram_base_phi2[reg_pc] & 0xf` (`vicii-fetch.c` lines 194 to 196).
- **The first-phase byte.** `uint8_t vicii_read_phi1(void) { return vicii.last_read_phi1; }` (`vicii-phi1.c` lines
  34 to 37). The fetches: refresh `fetch_phi1(0x3f00 + vicii.refresh_counter--)` (`vicii-fetch.c` line 203), idle
  `fetch_phi1(0x3fff)` (line 208), the sprite pointer (line 275), and `vicii_fetch_sprite_dma_1` (line 282), which
  returns the idle fetch while the sprite's DMA is off.
- **Register writes** (`vicii-mem.c`). `$D011` (line 145) and `$D012` (line 158) store the value and the compare
  line, `regs[0x12] | (regs[0x11] & 0x80) << 1`, and compare nothing: the next `vicii_cycle()` does. `$D019` (line
  227): `irq_status &= ~((value & 0xf) | 0x80); vicii_irq_set_line();`. `$D01A` (line 235): `regs[0x1a] = value &
0xf; vicii_irq_set_line();`. `vicii_irq_set_line()` (`vicii-irq.c` lines 36 to 44) asserts or releases the CPU's
  IRQ at once. Reads: `$D011` and `$D012` give `raster_line`; `$D019` gives `irq_status | 0x70`.
- **Power-up and reset** (`vicii.c`). `vicii_powerup()` (line 330) clears the registers, `irq_status`, the compare
  line and `allow_bad_lines`, and calls `vicii_reset()`. `vicii_reset()` (line 286, "Reset the VIC-II chip") sets `raster_line = 0`, `raster_cycle = 6`, `raster_irq_triggered = 0` and `regs[0x1a] = 0`.

## The graphics pipeline at VICE's tag 3.10.0

Read 2026-12-13 at tag `3.10.0`, commit `4d283a2e7dd59b7e378524878e81ecc7826b700c` ([vice.md](vice.md)), from
`https://raw.githubusercontent.com/VICE-Team/svn-mirror/4d283a2e7dd59b7e378524878e81ecc7826b700c/vice/src/viciisc/<file>`.
Line numbers are of the files at that tag. SHA-256: `vicii-draw-cycle.c`
`78f70f99f77d26c507d7ebb2dba46ea5e8d2083f71c28d1c4c56420486dafaf6`, `vicii-fetch.c`
`83fe621bfd6c3f9aadfe7c725f02392ba04db70c36248cdfea88d79883bb21d0`, and `vicii-cycle.c` as in the section above. Each
file's header says "either version 2 of the License, or (at your option) any later version". The 6569's `color_latency`
is 1 (section "Grey dots").

- **The mode bits of `$D011` in the drawing.** `draw_graphics8` (`vicii-draw-cycle.c` lines 227 to 295) draws a cycle's
  eight pixels with `draw_graphics(0)` to `draw_graphics(7)`. With `color_latency` set, before pixel 4 it sets the bits
  a write set, `vmode11_pipe |= ( vicii.regs[0x11] & 0x60 ) >> 2;` (line 246), and before pixel 6 it clears the bits a
  write cleared, `vmode11_pipe &= ( vicii.regs[0x11] & 0x60 ) >> 2;` (line 254): ECM and BMM alike, from the fifth and
  from the seventh pixel. MCM's colour mode, `vmode16_pipe`, follows `$D016` before pixel 4 (line 243), and its pairing,
  `vmode16_pipe2`, before pixel 7, where a rising MCM clears `gbuf_mc_flop` (lines 258 to 261).

- **A held pair's colour.** `draw_graphics` (lines 144 to 225) takes the pixel's bits `px` by the pairing,
  `vmode16_pipe2`: where it is set and the pixel takes two bits, a new pair, `gbuf_reg >> 6`, only where `gbuf_mc_flop`
  is set, so the pixel after holds the pair (lines 164 to 169); a pixel of one bit is 3 or 0 (lines 172 and 185). The
  colour is `colors[vmode | px]` (line 197), with the colour mode `vmode = vmode11_pipe | vmode16_pipe` (line 195), and
  the table `colors` (lines 133 to 142) gives each mode of one bit a pixel one colour for `px` 0 and 1 and one for 2 and
  3, such as `COL_D021, COL_D021, COL_CBUF, COL_CBUF` for standard text mode and
  `COL_VBUF_L, COL_VBUF_L, COL_VBUF_H, COL_VBUF_H` for standard bitmap mode: there a held pair's high bit picks the
  colour.

- **ECM in the g-access.** `vicii_fetch_graphics` (`vicii-fetch.c` lines 234 to 273) builds the address, with
  `color_latency` set, as `g_fetch_addr((uint8_t)(vicii.regs[0x11] | (vicii.reg11_delay & 0x20)))` (line 240): BMM of
  the written or the delayed `$D011`, ECM of the written one. `g_fetch_addr` (lines 163 to 182) masks the address with
  `0x39ff` where its mode has ECM, `0x40` (lines 177 to 179). `reg11_delay` is `$D011` one cycle behind:
  `vicii.reg11_delay = vicii.regs[0x11];` near the end of `vicii_cycle()`, after its fetches, "delay video mode for
  fetches by one cycle" (`vicii-cycle.c` lines 607 and 608). The idle access, `vicii_fetch_idle_gfx` (lines 213 to 232),
  reads `0x39ff` or `0x3fff` by ECM of the written register.

## Open items

- Verify NTSC R56A vs R8 sprite offsets with test programs (VICE `testprogs/VICII`).
- Luminance/colour numeric tables per revision: UNCONFIRMED.
- Which behaviours differ between 6569R3/R4/R5: UNCONFIRMED.
