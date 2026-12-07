# VIC-II chip models and revisions (6569, 6567R8, 6567R56A, 8565, 8562, grey dots)

## Sources (all fetched 2026-12-06)

1. **VICE `viciisc` chip model tables**: `vice/src/viciisc/vicii-chip-model.c` (author header: Daniel Kahlin; "free software ... GNU General Public License ... version 2 ... or (at your option) any later version"), `vicii-resources.c`, `vicii-draw-cycle.c`, `vicii-cycle.c`, from <https://github.com/VICE-Team/svn-mirror/tree/main/vice/src/viciisc> (branch `main`; commit not recorded: UNCONFIRMED). This is cycle-exact emulator source built on hardware tests: it is the best machine-readable per-cycle table available, but it is an emulator's model, not Commodore documentation.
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
Access codes: `p<n>` sprite pointer (p-access), `s<n>.<0,1,2>` sprite data byte 0-2 (s-access), `r` refresh, `c` video-matrix c-access, `g` g-access, `i` idle, `-` none. `BA=C` means BA low for the badline c-fetch window (`BaFetch`), `(a,b,c)` means BA low for those sprites' DMA windows (`BaSpr*`). Flags are VICE's per-half-cycle housekeeping markers: `VC` = VCBASE->VC load (Bauer rule 2), `RC` = RC update/VCBASE reload check (rule 5), `MCBASE<-MC` = sprite MCBASE update (Bauer rule 7), `SprCrunch` = check sprite crunch (rule 7a), `SprDma` = check sprite DMA start (rule 2), `SprExp` = check Y-expansion flip-flop (rule 3), `SprDisp` = display on/off check (rule 4), `Brd*` = border flip-flop checks. A flag after `/` is attached to the phi2 row. Semantics relative to Bauer's "first phase of cycle N" wording were not verified: UNCONFIRMED; use Bauer's text for the rule and these tables for access/BA placement. Table x coordinates in the cycle where X wraps (cycle 14 starts at x=$004) agree with Bauer's X coordinate rows.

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

## Open items

- Verify VICE table semantics against Bauer cycle rules; verify NTSC R56A vs R8 sprite offsets with test programs (VICE `testprogs/VICII`).
- Luminance/colour numeric tables per revision: UNCONFIRMED.
- Which behaviours differ between 6569R3/R4/R5: UNCONFIRMED.
