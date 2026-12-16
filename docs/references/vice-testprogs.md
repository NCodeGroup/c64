# VICE testprogs

Retrieved 2026-12-06 with read-only `gh api` and WebFetch.

## Sources

- Official: Subversion module `testprogs` of the VICE repository, https://sourceforge.net/p/vice-emu/code/HEAD/tree/testprogs/ (page header showed r46514; not labelled HEAD). It is NOT part of the `VICE-Team/svn-mirror` git mirror (that mirror holds only `vice/`; confirmed by tree listing: no `testprogs` path).
- Git mirror used for pinning: https://github.com/libsidplayfp/VICE-testprogs ("mirror of VICE testprogs", unofficial).
- Docs in the module: `readme.txt` (top level), `testbench/readme.txt`, `CPU/readme.txt`, `SID/readme.txt`, `drive/readme.txt`.

## Pin

`libsidplayfp/VICE-testprogs` branch `master`, commit `e7aa2aab2e5ac4208fcd53acd4bb237902149e4f` (2026-10-27, "add Makefile and .d81", `git-svn-id: ...testprogs@46309`, i.e. SVN r46309). Repository size about 309 MB (API `size` 308848 KB); full tree has about 11,994 entries.

## Licence

No repository-level licence file was found (none in the tree). `readme.txt` says only "a collection of test programs, primarily used for the VICE project, but useful for other commodore emulators too." The SourceForge page showed no licence. Individual programs carry their own headers (e.g. Lorenz suite: public domain). Licence of the collection as a whole is UNCONFIRMED; treat as "used as external fixtures, never vendored in bulk" and check per-test headers/readme before copying.

## What the emulator uses it for

Accuracy tests for VIC-II, CIA, SID, CPU, interrupts, 1541 drive, REU, cartridges and C64 specifics, run headless with an exit code, or compared with a reference screenshot.

## Layout (top-level directories of the pinned commit)

`C64`, `CBM2`, `CIA`, `CPU`, `CRTC`, `DTV`, `GEO-RAM`, `LTKernal`, `MIDI`, `Monitor`, `PET`, `Plus4`, `RAMLink`, `REU`, `RS232`, `RTC`, `SCPU`, `SID`, `TED`, `VDC`, `VIC20`, `VICII`, `audio-io`, `c128`, `c128-cpm`, `c1541`, `c64-cpm`, `cartconv`, `cp-clockf83`, `crtemulation`, `digimax`, `drive`, `general`, `interrupts`, `joystick`, `keypad`, `memory-expansions`, `mouse`, `petcat`, `plus256k`, `plus60k`, `printer`, `propmouse`, `ramcart`, `remotemonitor`, `sfx_soundexpander`, `sfx_soundsampler`, `tape`, `testbench`, `testjoy`, `userportrtc`, `userportsnes`, `vdrive`, `vsid` (+ `Makefile`, `readme.txt`).

Relevant subdirectories for this project (names from the tree): `CIA/` (cia-timer, timerbasics, tod, shiftregister, irqdelay, reload0, pb6pb7, ciaports, mirrors, ...), `VICII/` (spritecollisions, spritedma, rasterirq, border, dentest, lp-trigger, phi1timing, vicii_timing, greydot, ...), `SID/` (waveforms, envelope, resid-test, noisewriteback, ...), `CPU/` (64doc, Acid800, ane, lax, sha, shs, shxy, asap, bclark, cpuport, decimalmode, kdormann, ...), `interrupts/` (irqnmi, nmitest, irqdma, branchquirk, cia-int, ...), `drive/` (1541-testsuite, rpm, skew, viavarious, ...), `REU/`, `general/` (incl. `Lorenz-2.15`), `C64/` (bankio, openio, raminitpattern, carts, freezer, autostart).

## How results are reported (from `testbench/readme.txt`)

Debug cartridge register ("debug cartridge" register locations): C64 `$d7ff`, C128 `$d7ff`, VSID `$d7ff`, SCPU `$d7ff`, DTV `$d7ff`, VIC20 `$910f`, PLUS4 `$fdcf`, PET `$8bff`, CBM510/610 `$fdaff` (as written in the readme).

Quotes:

- "the test program writes its exit code to the "debug cartridge" register, $00 - for success, $ff - for failure".
- "when a value was written to the debug register, the emulator should exit with the value written as exit code."
- "a typical test program will print its name on screen, and end with green or red border, followed by the respective write to the debug register."
- Screenshot tests: "tests that have to be checked by screenshot must contain reference screenshots that are named the same as the tests with an additional .png extension, in a subdirectory called "references"", i.e. `./mytest.prg` and `./references/mytest.prg.png`.
- "the reference screenshots should be taken with default screen dimensions, with CRT emulation disabled; for C64: use the "pepto" palette (pepto-pal.vpl)". They "should wait a frame before writing their exit code".

Test lists (`testbench/c64-testlist.in`) have lines `<path to test>,<test executable name>,<test type>,<timeout>,<options>`; test types: `exitcode`, `screenshot`, `interactive`, `analyzer`. Options include `cia-old`, `cia-new`, `sid-old`, `sid-new`, `vicii-old`, `vicii-new`, `vicii-pal`, `vicii-ntsc`, `vicii-ntscold`, `vicii-drean`, `reu128k`..`reu16m`, `geo512k`, `mountd64:<image>`, `mountg64:<image>`, `mountcrt:<image>`, and so on. The timeout of the Lorenz entries is 30,000,000 (cycles).

Emulator-side requirements (readme, "adding support for another target/emulator"): `-debugcart` (virtual write-only register that exits with the written value), `-limitcycles <n>` (exit with code 1 after N cycles so hangs end), `-exitscreenshot <name>` (save a screenshot at exit), plus autostart of a program and mounting of disk/cartridge images, ideally warp mode. `testbench.sh` runs a target filter with options like `--pal`, `--ntsc`, `--ciaold`, `--cianew`, `--6581`, `--8580`, `--8562early` etc. Prerequisites: VICE (petcat, c1541), a C compiler, `acme` crossassembler, `micro64disktool`.

Environment variable `EMUDIR` selects the emulator binary directory; the default is a sibling `trunk` checkout. Known-incomplete status: the readme says "NOTE: this is still initial WIP".

## Implications for this project

- Build a headless runner: write to `$D7FF` ends the run with that exit code; a cycle limit guards hangs; a screenshot at exit is compared with `references/<test>.prg.png` after palette mapping (VICE reference screenshots use the Pepto PAL palette; see `palettes.md`).
- Many tests need specific chip models (old/new CIA, 6581/8580, VIC-II revision, PAL/NTSC): the runner must be able to select the model per test from the options column.
- Assembling tests from source needs `acme` (some use 64tass, e.g. the Lorenz sources); prebuilt `.prg` files are committed in the repository.
- The set `vice-testprogs` of `test/data.lock.json` pins these programs at the commit above, fetched by `node tools/fetch-test-data.mjs vice-testprogs` and never committed; the `interrupts/irqdma` programs are of type `exitcode` and turn sprites on through `$D015`, so they give a verdict only with sprite DMA ([#6](https://github.com/NCodeGroup/c64/issues/6)). The set also holds each program `test/vice/vicii.txt` lists and the reference of each of its screenshot lines, `VICII/rasterirq/rasterirq_hold.prg` and `VICII/split-tests/modesplit/modesplit.prg` among them (section "The VIC-II programs" below).

## `VICII/colorfetchbug`

Read 2026-12-08 at the pin: https://raw.githubusercontent.com/libsidplayfp/VICE-testprogs/e7aa2aab2e5ac4208fcd53acd4bb237902149e4f/VICII/colorfetchbug/readme.txt and the folder's file list.

- Files: `main.prg`, `main2.prg`, `main3.prg`, `main4.prg` and `bitmap.prg`, their `.asm` sources, a `Makefile`, `readme.txt` and `references/`. `testbench/c64-testlist.in` lists each `.prg` as type `screenshot`, timeout 7,100,000, option `vicii-pal`.
- "This program creates badlines after cycle 14 on every 4th rasterline, starting with rasterline $30."
- "On real C64s, the colors are mid grey (which is the color stored in $d800 ... $d827), which one would expect since the VIC c-accesses read 12 bits at a time."
- On its timing, counting the first cycle of a line as 0, the readme says that vscroll "is updated in cycle 15 (when first cycle is counted as zero), hence" the badline state "is active in cycle 16", and that it "disables idle mode but display logic recognize it in cycle 17."
- The readme links VICE's bug 1627, https://sourceforge.net/p/vice-emu/bugs/1627/, "VIC screen and color ram address mismatch for linecrunch and wrap around", read 2026-12-14: its reporter attaches screenshots of VICE 3.5's x64sc and VICE 3.1's x64 and writes that "Groepaz noticed that x64 matches a real breadbin in text mode, but x64sc does not", of the colours the bug is about; gpz answers "screenshots from VICE dont really help - screenshots from the real thing would :)"; VICE's r41978 fixes the bug. The page holds no capture of a C64. The readme's other link, https://csdb.dk/forums/?roomid=11&topicid=84186, was not read.

## `VICII/split-tests/modesplit`

Read 2026-12-13 at the pin, fetched from `https://raw.githubusercontent.com/libsidplayfp/VICE-testprogs/e7aa2aab2e5ac4208fcd53acd4bb237902149e4f/<path>`: `testbench/c64-testlist.in` and these files of `VICII/split-tests/modesplit/`.

| File | SHA-256 |
| --- | --- |
| `modesplit.prg` | `30155e1249056589f4139bbf5f31d138cca723febeac550ef4e44a4a73214a37` |
| `modesplit.asm` | `7a1b8e91508ce13935860762518ec56b9b7c875cb7014a0be4b13ef66100be08` |
| `references/modesplit.prg.png` | `d102212d5e64b8a6736221d6886f8d9784b1aa5f2b88c3e9fb232fddcedfb8f7` |

- `testbench/c64-testlist.in` lists `modesplit.prg` four times as type `screenshot`, timeout 20,000,000, once each with the options `vicii-pal,vicii-old`, `vicii-pal,vicii-new`, `vicii-ntsc` and `vicii-ntscold` (lines 983 to 986), and names no CIA; the folder's one reference is `references/modesplit.prg.png`, 384 by 272 pixels.
- `modesplit.asm`, "Copyright (c) 2010 Daniel Kahlin", sets the VIC-II's bank 2, `$8000` to `$BFFF` (`lda #$03 - USEBANK`, `sta $dd00`, with `USEBANK = 2`), and `$D018` to `$17`, "vram at $0400|charset at $1800/bitmap at $0000 (original value)": the character base `$1800` of the bank is `$9800`, in the character ROM, and the bitmap base `$0000` is RAM. It starts at raster line `LINE`, 56, with three `CHUNK`s, `section1` to `section3`; each `CHUNK` runs its section eight times with Y from 8 to 15 written to `$D016`, so the eight groups of lines have XSCROLL 0 to 7, and each section repeats its line six times.
- Each line of `section1` writes `$D011` in this order: `$1b` (text), `$5b` ("illegal text"), `$3b` ("mc bitmap"), `$7b` ("illegal bitmap1") and `$5b` ("ECM"), with MCM set in `$D016` from before the first `$5b` to before the `$7b`. The last write clears BMM with ECM set, from the bitmap at `$0000` to the ECM text at `$1800`, in the character ROM: the case of the oracle's `gAccessAddr65x` ([virtualc64-vicii.md](virtualc64-vicii.md)).
- In the core's run of the program (docs/designs/vic-ii.md, section 14), the g-access in the step after that write is the one of cycle 50, VMLI 34, of raster lines 60 + 8g to 65 + 8g for group g, 0 to 7, with RC 1 to 6 and VC 74 + 40g: the bitmap addresses `$0251` to `$0256`, `$0391` to `$0396`, `$04D1` to `$04D6`, `$0611` to `$0616` and on, mixed to `$1A51` to `$1A56`, `$1A91` to `$1A96`, `$1AD1` to `$1AD6` and `$1A11` to `$1A16`, in groups 0 to 3 and again in 4 to 7, which ECM's mask makes `$1851` and so on: the character ROM's bytes `$851` to `$856`, `$891` to `$896`, `$8D1` to `$8D6` and `$811` to `$816`.
- Those cells are the screenshot's rows 44 + 8g to 49 + 8g, row being raster line minus 16, and columns 304 + g to 311 + g. In the reference their set pixels are light blue, `$E`, and their clear ones white, `1`, ECM's background colour 1 for characters from `$40`; read as bytes, row by row, they are `06 00 06 06 06 06` in groups 0 and 4, `00 7C 66 60 60 60` in 1 and 5, `00 7E 0C 18 30 7E` in 2 and 6, and `60 60 7C 66 66 7C` in 3 and 7.
- The whole screen, against the core's run on the Open ROMs (docs/designs/vic-ii.md, sections 14 and 15), with `$D022` written 1 after the start, the white the reference shows as ECM's background colour 1, which the Open ROMs leave 0 where Commodore's KERNAL writes 1 ([open-roms.md](open-roms.md#vic-ii-registers-after-the-start)), and every pixel left out that changes where the character generator's bytes are inverted or XORed with `$55`, as the bullet "Comparing on the Open ROMs" of section "Reference screenshots" below says. Counting a line's cycles from 1, as section 14 does, each line of `section1` writes `$D011` `$1b` in cycle 7, `$D016` with MCM clear in 11 and with it set in 19, `$D011` `$5b` in 25 and `$3b` in 31, `$D016` with MCM clear in 37, and `$D011` `$7b` in 43 and `$5b` in 49. The step of cycle `n` draws the X coordinates `8 * (n - 15)` to `8 * (n - 15) + 7` (section 15), which are the screenshot's columns X + 8, its column 32 being X 24 (section "Reference screenshots" below). The reference differs from what VICE's and the oracle's code draw in the three places of the next bullets ([vic-ii-models.md](vic-ii-models.md), "The graphics pipeline at VICE's tag 3.10.0"; [virtualc64-vicii.md](virtualc64-vicii.md), "The drawing functions"), and with the core's rules for them the two agree in every other pixel left in (a local run, 2026-12-13). Those adjustments describe only that local run: its line of `test/vice/vicii.txt` runs the program unchanged on Commodore's ROMs and compares every pixel of its screenshot with the reference, leaving none out.
- Column 293, X 285, the sixth pixel of cycle 50, in the 48 rows 44 + 8g to 49 + 8g: in the step after the write of `$5b` in cycle 49, which clears BMM with ECM set, the reference shows ECM text mode's colours, white `1` or light blue `$E`, from this pixel on, where both emulators' code clears every mode bit of `$D011` from the seventh pixel and draws the invalid mode's black here. In the step after the write of `$3b` in cycle 31, which clears ECM with BMM and MCM set, the reference keeps the sixth pixel, column 149, black in the same rows: there ECM's clear shows from the seventh pixel.
- Columns 162 to 171 of rows 60 to 81, groups 2 to 4: the g-access of cycle 32, after the write of `$3b` in cycle 31 that clears ECM, reads the bitmap's address with lines 9 and 10 low, as ECM's mask does, where both emulators' code reads ECM from the written `$D011` alone. In raster line 76, row 60, VC 136 and RC 1, `$0441` holds the video matrix's `$5F` and `$0041` the bitmap's `$3C`, at `$8441` and `$8041` of bank 2, and the reference's pixels from the load at XSCROLL 2 in cycle 34, light blue `$E` for the pairs `11` and blue `6` for `00`, are those of `$3C` in multicolour bitmap mode. In groups 0, 1 and 5 to 7 both addresses hold `$3C`.
- Column 196, X 188, the fifth pixel of cycle 38, in rows 68 to 73, group 3, whose XSCROLL 3 loads at the fourth pixel: after the write of `$D016` in cycle 37 that clears MCM, the fifth pixel holds the pair the fourth took in multicolour bitmap mode and is drawn in standard bitmap mode's colours, and the reference shows the colour of the pair's high bit, light grey `$F`, as VICE's table `colors` gives it, where the oracle's switch takes the low bit, green `5`.
- The folder's `README.txt`, read 2026-12-14 ([vice-vicii-captures.md](vice-vicii-captures.md)), says "The reference "screenshots" were crafted to match the supposed expected results." and gives `modesplit.prg.png (PAL 6569)` as "(matched against my Breadbox, gpz 15/12/2025)": the reference is a picture made to match a C64, not a screenshot of VICE, and the three places above are where it differs from both emulators' code.

## Reference screenshots

Read 2026-12-13. VICE's source at tag `3.10.0`, commit `4d283a2e7dd59b7e378524878e81ecc7826b700c` of https://github.com/VICE-Team/svn-mirror ([vice.md](vice.md)), fetched from `https://raw.githubusercontent.com/VICE-Team/svn-mirror/4d283a2e7dd59b7e378524878e81ecc7826b700c/<path>`; two references of this module at the pin, fetched from `https://raw.githubusercontent.com/libsidplayfp/VICE-testprogs/e7aa2aab2e5ac4208fcd53acd4bb237902149e4f/<path>`; and the PNG specification, https://www.w3.org/TR/png-3/, "Portable Network Graphics (PNG) Specification (Third Edition)", W3C Recommendation 24 June 2025, SHA-256 `a3ac82bb9eb8664b93961a2a9ff6def3d70e3a9f63d92721143c1f391d04edec` as fetched.

| File | SHA-256 |
| --- | --- |
| `vice/src/viciisc/vicii-timing.h` | `2487b9811ad6417964c33206c3ced5725818debb0b47a2fe1dde88baa179b7df` |
| `vice/src/viciisc/vicii-timing.c` | `a059fa6ddddd812202fb5456546fe65e68dc0413764b2f5b93ad848f0b9ffb71` |
| `vice/src/viciisc/vicii-resources.c` | `17d69dd7a82a5df267ad82b6a6647d5a650862a21e4cb156a3087b34c22bf845` |
| `vice/src/viciisc/vicii.c` | `e61451296c0084b8506bf808a1fcac6109fca81bc3c126fa75f68231ad7c09ba` |
| `vice/src/viciisc/viciitypes.h` | `c6178cc2e026dcd85640a3ab4b9cd6609713731560e0bbbe4b1a7d8764588493` |
| `vice/src/vicii.h` | `868e88f8d2c53c76d3fb299b40ac6169008c14b8d0f3b16ebbe732ce11731f92` |
| `VICII/colorfetchbug/references/main.prg.png` | `11b47ecc8a7f87a718356053d52913b20f82576ccd21982653e0aba76d7fc5da` |
| `VICII/dentest/references/den01-49-0.prg.png` | `fcffeb1c7745f5a5877510991206d7ccd2c0630f04ee4d77bdafb2ab33d06c1f` |

- The default border mode: the resource `VICIIBorderMode` defaults to `VICII_NORMAL_BORDERS` (`vicii-resources.c` line 156), which `vicii.h` defines as 0 (lines 44 to 47). The testbench's readme asks for references "taken with default screen dimensions" (section "How results are reported" above).
- The screen per video standard: `vicii_timing_set` (`vicii-timing.c` line 36) sets the border widths and the first and last displayed line from the video standard and the border mode; normal borders is the `default` of each standard's switch (lines 51, 76, 101 and 127), and PAL is the default of the standards' switch (lines 124 and 125). With normal borders, `vicii-timing.h` (lines 31, 32, 38, 39, 45, 46, 68, 69, 95, 96, 102 and 103) gives, in hexadecimal, with the VIC-II model of each standard:

| Model | Left border | Right border | First line | Last line |
| --- | --- | --- | --- | --- |
| 6569 | 20 | 20 | 10 | 11f |
| 6567R8 | 20 | 20 | 1c | 112 |
| 6567R56A | 20 | 20 | 1c | 112 |

- The 6569's row is PAL's, `VICII_SCREEN_PAL_NORMAL_LEFTBORDERWIDTH` to `VICII_PAL_NORMAL_LAST_DISPLAYED_LINE`, the last two with the comments `16` and `287`; the 6567R8's is NTSC's and the 6567R56A's NTSCOLD's, whose line constants carry the comments `8 + 20` and `254 + 20`, which this summary did not read further.
- The canvas: `vicii_set_geometry` (`vicii.c` lines 170 to 186) makes it `screen_leftborderwidth + VICII_SCREEN_XPIX + screen_rightborderwidth` wide and `last_displayed_line - first_displayed_line + 1` high, with `VICII_SCREEN_XPIX` 320 (`viciitypes.h` line 36), and places the graphics at `screen_leftborderwidth` and line `VICII_NO_BORDER_FIRST_DISPLAYED_LINE`, 51 (`vicii-timing.h` line 92). So a PAL screen is 384 by 272 pixels, raster lines 16 to 287, and the 40-column window's first pixel is its column 32 and its first line its row 35.
- The two references: each is a PNG file of 384 by 272 pixels, bit depth 8, colour type 6, "Truecolor with alpha", not interlaced, and every pixel is one of the sixteen colours of the Pepto PAL palette ([palettes.md](palettes.md)). `den01-49-0.prg.png` shows a border of light blue, `6c5eb5`, around a window of blue, `352879`, with white text, `ffffff`, from column 32 to 351 and row 35 to 234: the 320 by 200 pixels of the window of RSEL and CSEL set.
- The PNG file (the specification's sections 5.2, 5.3, 5.5, 9.2, 9.4 and 11.2.1): the eight bytes `89 50 4E 47 0D 0A 1A 0A`, then chunks of a four-byte big-endian length of the data, a four-byte type, the data and a CRC-32 of the type and the data; `IHDR` first, 13 bytes of width, height, bit depth, colour type, compression method, filter method and interlace method; the image is the deflate stream of the `IDAT` chunks joined, each scanline led by a filter type byte, 0 None, 1 Sub, 2 Up, 3 Average or 4 Paeth, applied to bytes with `a` the byte one pixel left, `b` the byte above and `c` the one above and left, and the Paeth predictor `p = a + b - c`, then whichever of `a`, `b` and `c` is nearest to `p`, in that order on a tie. Colour type 2 is "Truecolor", an R,G,B triple per pixel, and 6 adds an alpha sample.
- Comparing on the Open ROMs: a reference shows the glyphs of Commodore's character generator, as a run on Commodore's ROMs or as a picture made to match a C64 (next bullet), and that character generator is not at hand where only the Open ROMs are, so a comparison of the core's run on the Open ROMs with a reference first finds the pixels that depend on the character generator. It runs the program three times, with the character generator's bytes as they are, each byte inverted and each byte XORed with `$55`, and compares with the reference only the pixels that are the same in all three runs. It also writes, after the start, Commodore's KERNAL's value to each register that the two starts set differently and that the program reads without writing it first ([open-roms.md](open-roms.md#vic-ii-registers-after-the-start)). The local run of modesplit's whole screen in section "VICII/split-tests/modesplit" above is such a comparison.
- How a reference was made: the testbench's readme asks for references taken in VICE (section "How results are reported" above), but the readmes of `VICII/videomode` and `VICII/split-tests/modesplit` say their references "were crafted to match the supposed expected results" and were matched against gpz's C64s in December 2025, and the commit messages of `VICII/vicii_timing` say its references were tweaked "to match real c64 better"; [vice-vicii-captures.md](vice-vicii-captures.md) gives those readmes, the captures and photographs of real chips beside them and a measurement of the captures (read 2026-12-14). A reference whose folder's readme and history were not read is not known to be either.

## The CPU, CIA and interrupt programs

Read on 2026-12-08 at the pin: `testbench/c64-testlist.in`; and VICE's `src/autostart.c` at the mirror's tag `3.10.0`,
https://github.com/VICE-Team/svn-mirror/blob/3.10.0/vice/src/autostart.c.

- `c64-testlist.in` has 343 lines of type `exitcode` in `CPU/`, `CIA/` and `interrupts/`. One, `../CPU/cpuport/`,
  names no program and mounts the cartridge `initvalue.crt`. The other 342 name 294 programs: a program that runs
  on both CIAs has a line with `cia-old` and one with `cia-new`.
- Their options: `cia-old`, `cia-new`, `vicii-pal`, `vicii-ntsc` (five lines), `mountd81:ciaflag.d81`
  (`CIA/1581/ciaflag.prg`), `comment:` notes, `expect:error` (24 lines, all in `CIA/shiftregister/cia-sdr-icr/`)
  and `expect:timeout` (17 lines: the 16 of `CPU/cpujam/` and `interrupts/irqnoack/ackraster.prg`). Timeouts run
  from 5,500,000 cycles (`CPU/cpuport/test1.prg`) to 750,000,000 (`CPU/decimalmode/scanner.prg`).
- `interrupts/nmitest/nmitest.prg` and `nmitest2.prg` are of type `interactive`, "repeatedly press RESTORE".
- VICE's autostart, once it has loaded a program, feeds its run command into the keyboard buffer with
  `kbdbuf_feed(AutostartRunCommand)`; the commands it offers are `"RUN\r"` and `"RUN:\r"` (`autostart.c`, lines
  208 to 209 and 978 to 986).
- A run on 2026-12-08 on the planning PC (Node.js 26.13.1, Commodore's ROMs), with the harness of `test/vice/`
  and the time of day's carry of [#64](https://github.com/NCodeGroup/c64/issues/64): of the 297 lines it runs,
  185 wrote `$00` as VICE expects, the 24
  `expect:error` lines wrote `$FF`, the 17 `expect:timeout` lines never wrote `$D7FF` (15 jammed the CPU), and 71
  wrote `$FF` where VICE expects `$00`: the other 64 lines of `cia-sdr-icr/`, `CIA/tod/hzsync1.prg`, `hzsync3.prg`
  and `hzsync6.prg`, `CPU/lax/lax.prg`, `lax-none.prg` and `lax-border.prg`, and
  `interrupts/irq-ackn-bug/irq-ack-vicii.prg`. The slowest pass, `CPU/decimalmode/scanner.prg`, wrote `$00` after
  712,147,247 of its 750,000,000 cycles, in 38 s.
- The 19 lines of `interrupts/irqdma/` time interrupts under sprite DMA. `interrupts/irqdma/irqdma.asm` at the pin (892
  lines, SHA-256 `cbef9c7e2bc0d47ac9b85b34f24ff69aa876d1e2bebc35b2ca842fc0bb3af0bf`) builds `test1.prg` to `test7.prg`
  and their `b` variants, and `nmidma.asm` (769 lines, SHA-256
  `28f2a02c0a608e1c0f3ddc108cc8fe9437970a20c21defbe88946366935b382e`) `nmitest6.prg` and `nmitest6b.prg`. A program sets
  `$01` to `$35` and its own vectors (`irqdma.asm`, lines 71 to 76), syncs to a raster interrupt, writes a sprite mask
  to `$D015` (lines 195 and 196) and starts a CIA timer whose interrupt, CIA 1's IRQ or in the `nmitest` programs CIA
  2's NMI, falls into a sequence of instructions; two timer values give the cycle the interrupt was taken in and the
  cycles the sequence had left. It takes 16,384 such measurements, over the sprite masks and the timer's start values,
  and compares each with a table it holds. Test 6 runs `php`, `cli`, `plp`, `cli` and `sei` (from line 435) and test 7
  `sei` and `cli` (from line 489), so their tables hold where an IRQ is taken when sprite DMA holds a CLI or a SEI
  ([peddle.md](peddle.md), "RDY"). A planning run on 2026-12-14, in the planning session's Linux container (Node.js
  26.15.0, 4 cores of an Intel Xeon at 2.30 GHz), ran each line with the harness of `test/vice/` on the Open ROMs as
  they are, three lines side by side: all 19 wrote `$00`, after 322,245,675 to 322,245,781 of their 450,000,000 cycles,
  in 27.1 to 28.8 s each. `test/vice/programs.txt` expects each to pass, and CI's ROM tests run them on Commodore's
  ROMs: on 2026-12-14, in https://github.com/NCodeGroup/c64/actions/runs/49416810783 on commit
  `9ec4c3a6fc6ed0acee1d63e5d3332ac97ef12723`, all 19 wrote `$00`, split between its three parts, in 28.6 to 87.9 s each.
- The 20 lines of variants 2 to 5 of `CPU/sha/`, `CPU/shs/` and `CPU/shxy/`, `shaabsy2` to `shaabsy5`, `shazpy2` to
  `shazpy5`, `shsabsy2` to `shsabsy5`, `shxy2` to `shxy5` and `shyx2` to `shyx5`, run SHA, TAS, SHX and SHY while
  sprite or character DMA holds the CPU. Their readmes at the pin, read on 2026-12-14, `CPU/sha/readme.txt` (133 lines,
  SHA-256 `c49c6c5bcebfbb45828f5a86e7ba9bdc4ddac31adf1b5fd1b4f5e20a4772f7be`), `CPU/shs/readme.txt` (141 lines, SHA-256
  `d706bf3cf10b0d5beae908f0200fc0de3b9da423b0f75e133b21473fd4fd9625`) and `CPU/shxy/readme.txt` (143 lines, SHA-256
  `a013aee943b69e7c4fd559b76b00728e2b6eb477594e58eb3e06a0f77614bc60`), say that the AND of the stored value with the
  high byte of the address plus one drops off when the VIC-II halts the CPU during the instruction; variants 2 and 3
  check that drop-off and its timing under sprite DMA, and variants 4 and 5 its timing under sprite and character DMA
  or with a page crossing ([cpu.md](../designs/cpu.md), section 9.3 and Q8). `test/vice/programs.txt` expects each to
  write `$00`, and CI's ROM tests run them on Commodore's ROMs.
- A planning run on 2026-12-14 on the planning PC (Windows, Node.js 26.13.0) ran each of those 20 lines with the
  harness of `test/vice/` on the Open ROMs. The 12 lines of variants 2 and 3 and of `shxy4` and `shyx4` wrote `$00`
  after 220,600 to 5,250,181 cycles, in under a second each, and `test/vice/open-roms-sh.test.ts` runs them on every
  push. The other eight, variants 4 and 5 of `CPU/sha/` and `CPU/shs/` and `shxy5` and `shyx5`, call `$E536` in the
  KERNAL (`JSR $E536` at `$0812`), where the CPU jammed on the Open ROMs after 186,265 cycles; with that call replaced
  by three NOPs, each wrote `$00` after 815,237 to 815,246 cycles. With rule 2 of section 9.3 of
  [cpu.md](../designs/cpu.md) taken out of the CPU, so that the value is always ANDed with the high byte plus one, each
  of the 12 wrote `$FF`, and so did each of the other eight with its call replaced.
- The source of `interrupts/irq-ackn-bug/irq-ack-vicii.prg`, `interrupts/irq-ackn-bug/irq-ack-vicii.asm` at the pin (354
  lines, SHA-256 `4665225be9e5fac3bd7eab2101ec3189c6461094c0d7224e6e4f2d6161b4e222`), acknowledges an interrupt four
  ways, a `sta`, an `inc`, an `asl` and a `lda` of `$D019` (lines 193 to 211), first for the raster interrupt and then
  for the sprite-sprite collision interrupt, whose reference row is labelled `ss-col` (lines 308 to 320), and
  `end_of_tests` compares each row it wrote with its reference (lines 267 to 295). On the Open ROMs on 2026-12-14, in
  the Linux container of the planning run of `interrupts/irqdma` above, both rows matched and the program wrote `$00`
  after 1,167,573 cycles, as it did in the planning run of the same day on the planning PC. `test/vice/programs.txt`
  expects it to pass, and CI's ROM tests run it on Commodore's ROMs. The trace comparison of
  [#94](https://github.com/NCodeGroup/c64/issues/94), from a start state that boots Commodore's ROMs, first differs at
  cycle 2,215,093, where the dummy read of `STA $D7FF,X` at `$D7EE`, in the SID's page, reads `$FF` in ours and `$00` in
  the oracle; the program throws that value away, so its own rows, not that difference, show its first failing check.
- The 64 lines of `cia-sdr-icr/` that VICE expects to pass do pass, with the serial register following VICE's
  `ciacore.c` at tag `r46514` ([cia-6526.md](cia-6526.md), "Serial port (SDR)"), and its 24 `expect:error` lines write
  `$FF`: a run of every line of `CIA/` and `interrupts/` on the Open ROMs on 2026-12-12, in the planning session's
  Linux container, ended every other line as `test/vice/programs.txt` lists it. The 48 lines whose limit is 16,000,000
  cycles end in under a second each, so `test/vice/open-roms-sdr-icr.test.ts` runs them on the Open ROMs on every push;
  the 40 lines of the `_7f` programs run 113 to 119 million cycles, about 8 s each and over a minute each under
  coverage, so only the ROM tests run them. The four lines of `cia1-sdr-icr-test2-0_7f.prg` and
  `cia2-sdr-icr-test2-0_7f.prg` pass only with VICE's rule for a byte that a switch to input cuts short.
- Typing RUN through the keyboard matrix instead failed `CPU/Acid800/cpu_timing.prg` and
  `CIA/shiftregister/cia-sp-test-oneshot-old.prg`, which pass from the keyboard buffer. Leaving BASIC's VARTAB as
  the boot left it failed `CIA/tod/hour-test.prg` and `ampmtest.prg` with "?OUT OF DATA ERROR IN 50". With the
  timer B bug on, the new CIA failed `CIA/cia-timer/cia-timer-newcias.prg` and `cia3new`, `cia3anew`, `cia4new`
  and `cia8new` of `CIA/ciavarious/`; VICE gives the bug to the old model alone (`docs/references/cia-6526.md`).

## The VIC-II programs

Read on 2026-12-14 at the pin, fetched from
`https://raw.githubusercontent.com/libsidplayfp/VICE-testprogs/e7aa2aab2e5ac4208fcd53acd4bb237902149e4f/<path>`:
`testbench/c64-testlist.in`, `testbench/testbench.sh`, `testbench/x64sc-hooks.sh`, the readmes of `VICII/dentest`,
`VICII/spritedma`, `VICII/lp-trigger`, `VICII/vsp-tester`, `VICII/spritevssprite`, `VICII/vicii_timing` and
`VICII/videomode`, and the sources `VICII/lp-trigger/test1.s` and `test2.s` and `VICII/lplatency/lplatency.asm`.

- `c64-testlist.in` has 361 lines in `VICII/`: 279 of type `screenshot`, 37 of type `exitcode`, 41 `interactive` and 4
  `analyzer`. Their options name the video standard, `vicii-pal`, `vicii-ntsc` or `vicii-ntscold`, and the chip's age,
  `vicii-old` or `vicii-new`, and add `warn:` and `comment:` notes; no line of `VICII/` names a CIA, a disk or a
  cartridge.
- `x64sc-hooks.sh` starts VICE's x64sc with `-model c64c` (line 3), a C64C with its 8565, and gives its default chip as
  `emu_default_videosubtype="8565"` (line 53). `vicii-pal` adds `-pal` (lines 66 to 68); `vicii-old` with PAL adds
  `-VICIImodel 6569` and `vicii-new` with PAL `-VICIImodel 8565` (lines 78 to 94). So a line that names `vicii-old` runs
  on the 6569, and a line that names neither runs on the 8565.
- `testbench.sh` picks a line's reference in `getscreenshotname` (lines 213 to 329): `references/<program>-<chip>.png`
  where it exists, the chip being 6569 for a line that names `vicii-old` and 8565 otherwise, then
  `references/<program>-ntsc.png` or `-ntscold.png` for an NTSC line, then `references/<program>.png`. No reference of
  `VICII/` at the pin is named for the 6569, so the plain reference is the one VICE compares a 6569 run with. 11
  programs of `vicii-pal` lines that name no age have a `-8565` reference beside the plain one, which VICE compares its
  8565 run with: `VICII/colorsplit/colorsplit.prg`, `VICII/greydot/greydot.prg`, `VICII/lp-trigger/test1.prg`,
  `VICII/rasterirq/rasterirq_hold.prg`, `VICII/screenpos/screenpos.prg`, `VICII/sequencer-bug/bug.prg` and
  `spriteenable1.prg` to `spriteenable5.prg` of `VICII/spriteenable`.
- `test/vice/vicii.txt` lists the 168 lines of type `exitcode` or `screenshot` that name no NTSC standard and not
  `vicii-new`: 139 of type `screenshot` and 29 of type `exitcode`, 168 programs, with limits from 6,500,000 cycles to
  1,000,000,000 (`VICII/split-tests/lightpen`, `spritescan` and `VICII/spritegap/spritegap2.prg` and `spritegap3.prg`).
  32 name `vicii-old`; 15 name no video standard, and run on the 6569 here as the lines that name one do. Each runs on
  the old CIA, as a line of `test/vice/programs.txt` without `cia-new` does, and each screenshot line is compared with
  the program's plain reference.
- `VICII/lp-trigger/test1.s` and `test2.s` and `VICII/lplatency/lplatency.asm` write `$01` or `$00` to `$D01A`
  (`test1.s` lines 13 and 14, `test2.s` lines 178 and 179, `lplatency.asm` lines 69 and 70): none of them enables the
  light pen's interrupt. `VICII/lp-trigger/readme.txt` says `test2.prg` "will pass on "old" VICII (6569)".
- `VICII/spritedma/readme.txt`: `D017-54.PRG` and `D017-57.PRG` "both should display a sprite with only 23 lines".
- A planning run on 2026-12-14, in the planning session's Linux container (Node.js 26.15, 4 cores of an Intel Xeon at
  2.30 GHz), ran every line of the list once with the harness of `test/vice/` on the Open ROMs, with Commodore's IRQ
  entry written over the Open ROMs' and Commodore's start values written to the VIC-II's registers after the start
  ([open-roms.md](open-roms.md#where-a-program-sees-the-open-roms-differ)), and compared each screenshot line as section
  "Reference screenshots" above says. A pixel the core draws from the character generator is left out, so such a
  comparison checks where the core draws text, idle data, bitmap or border, but not the glyphs; the eight
  `VICII/videomode` lines left out 60,562 to 63,840 of the window's 64,000 pixels each. The two lines whose programs
  jump to `$FEBC` ran with Commodore's code there, and the four whose BASIC line calls `SYS(2080)` with `SYS 2080`.
- In that run 156 lines matched: 27 lines of type `exitcode` wrote `$00`, and 129 screenshot lines matched their
  reference, among them the 21 of `VICII/dentest`, the 19 of `VICII/border` but `border-mcbm.prg`, `d017-54.prg` and
  `d017-57.prg` of `VICII/spritedma`, every pixel of both on the Open ROMs as they are, the 5 of `VICII/colorfetchbug`,
  where each of the 1,632 cells of 8 by 8 pixels of `main.prg` to `main4.prg` holds the colours of the reference's cell,
  `VICII/lp-trigger/test1.prg`, `VICII/rasterirq/rasterirq_hold.prg` and `VICII/split-tests/modesplit/modesplit.prg`.
  `VICII/lp-trigger/test2.prg`, `VICII/lplatency/lplatency.prg` and `VICII/split-tests/lightpen/lightpen.prg` wrote
  `$00`.
- That run gave two lines no verdict. `VICII/border/border-mcbm.prg` differed in 18,746 pixels of the window, rows 35 to
  234, where it shows a bitmap from screen and colour RAM, which hold what the boot leaves.
  `VICII/spritefetchbug/test-136-2a.prg` differed in 160 pixels of rows 43 to 80, where sprite 0 shows bytes of `$0440`
  to `$047F`, in the screen, which the run took for what the boot leaves: the program writes those bytes itself, and the
  160 pixels are the same on any ROMs (section "`VICII/spritefetchbug`" below).
- `VICII/vsp-tester/vsp-tester.prg` and `VICII/spritevssprite/spritevssprite.prg` are not in these counts: sections
  "`VICII/vsp-tester`" and "`VICII/spritevssprite`" below give the readme, the source and the run in the core of each,
  where it writes `$00`.
- Eight lines failed. `vicii_reg_timing.prg`, `-a5.prg` and `-ff.prg` of `VICII/vicii_timing` each differed in 45
  pixels, at column 109 of rows 172 to 178, columns 120 to 127 of rows 180 to 186 and columns 353 and 355 of rows 197 to
  210; `videomode2.prg` differed in 1 pixel of row 110, `videomode-v.prg` in 6 of rows 100 to 105, `videomode-w.prg` in
  1 of row 100, and `videomode-x.prg` and `videomode-z.prg` in 3 of row 105, while `videomode1.prg` and
  `videomode-y.prg` matched. `c64-testlist.in` marks the lines of the three `vicii_timing` programs and of all seven
  `videomode` programs, `videomode1.prg` and `videomode-y.prg` among them, with `comment:unsafe reference`, on its lines
  991 to 993 and 1002 to 1008. `VICII/videomode/readme.txt` says the splits "are delayed by a varying amount of pixels -
  caused by propagation delays and analog side effects. the amount of delay may depend on the type of VICII, and the
  temperature of the chip", and that each plain reference was "matched against my breadbox(m1) (gpz,17/12/2025)".
  [vice-vicii-captures.md](vice-vicii-captures.md) gives those readmes, the captures of a 6569R1 and a 6569R5 beside the
  references and how the captures show the pixels of these lines.
- All of that is the planning run's, on the Open ROMs patched and compared as the bullets above say. CI's ROM tests run
  each line on Commodore's ROMs and compare every pixel: on 2026-12-14, in attempts 1 and 2 of
  https://github.com/NCodeGroup/c64/actions/runs/49194339739 on commit `66c16258996a4248032b303a68621ba3075e7ecb`,
  `VICII/videomode/videomode1.prg` differed from its reference in 2 pixels and `VICII/spritefetchbug/test-136-2a.prg` in
  160 pixels, in both attempts, and each of the other lines ended as `test/vice/vicii.txt` expected of it at that
  commit, `VICII/colorfetchbug/main.prg` among them showing its reference in every pixel. Those two pixels of
  `videomode1.prg` follow a write that clears MCM with ECM set, and the core draws them as its reference shows them
  ([the VIC-II's design](../designs/vic-ii.md), Q19), so the list expects `pass` of it. It expects `adr 1038` of
  `videomode2.prg`, `videomode-v.prg`, `videomode-w.prg`, `videomode-x.prg` and `videomode-z.prg`:
  [ADR-1038](../decisions/1038-the-captured-6569r5-decides-where-6569s-differ-and-corrects-a-drawn-reference.md)
  corrects their references in the pixels the bullet above counts and, in `videomode-w.prg`'s row 105, in the 79 pixels
  of columns 205 to 283, which the planning run left out as pixels of the character generator: there the reference shows
  other colours than the program sets. It expects `adr 1040` of the three `vicii_timing` lines:
  [ADR-1040](../decisions/1040-the-references-of-vicii-timing-are-corrected-where-the-core-keeps-the-6569r5s-and-the-oracles-pixels.md)
  corrects their references in the 45 pixels the bullet above counts, which
  [vice-vicii-captures.md](vice-vicii-captures.md), "The 45 pixels of vicii_reg_timing", gives. It expects `adr 1037` of
  `VICII/colorfetchbug/main.prg`, whose reference
  [ADR-1037](../decisions/1037-a-measurement-of-the-6569-corrects-a-vice-reference-screenshot.md) corrects in the 7
  pixels that section "`VICII/vsp-tester`" below gives. It expects `adr 1039` of `test-136-2a.prg`, whose reference
  [ADR-1039](../decisions/1039-the-6569-shows-both-bits-of-a-frozen-sprites-multicolour-pair.md) corrects in those 160
  pixels, where the 6569R3 of its folder's readme shows both bits of a sprite's pair (section "`VICII/spritefetchbug`"
  below). In all it expects 158 lines to pass and 10 to show their corrected references.
- The run took 84.6 s for one run of each line, 55 s of it `spritegap2.prg` and `spritegap3.prg`, about 27.5 s and
  281,650,000 cycles each, and `VICII/split-tests/spritescan/spritescan.prg` 9.7 s.
- CI's ROM tests time each line on Commodore's ROMs. On 2026-12-14, in
  https://github.com/NCodeGroup/c64/actions/runs/49416810783 on commit `9ec4c3a6fc6ed0acee1d63e5d3332ac97ef12723`,
  `spritegap2.prg` took 59.3 s and `spritegap3.prg` 36.2 s. `test/rom-seconds.ts` gives each of the six lines whose
  times in that run and two others of 2026-12-14, scaled to one runner, have a median of 2 s or more that median, so
  `ROMS_SHARD` splits the lines by those seconds.

## `VICII/vsp-tester`

Read on 2026-12-14 at the pin, fetched from
`https://raw.githubusercontent.com/libsidplayfp/VICE-testprogs/e7aa2aab2e5ac4208fcd53acd4bb237902149e4f/<path>`:
`testbench/c64-testlist.in` and the files of the table.

| File | SHA-256 |
| --- | --- |
| `VICII/vsp-tester/readme.txt` | `76ff97ac6c3251b9639759fb9e13feb8b8f7b2345221cb7b7e15421c4c8f2639` |
| `VICII/vsp-tester/vsp-tester.asm` | `9415eac69fa05f212fd9ecd006202166c0f1a0b00420a508049c0f402f5d744b` |
| `VICII/vsp-tester/vsp-tester.prg` | `97ca5fe434c682b03a2f7c2a1b0379b2b149c76f96f2c6a1ef5c538437b0878b` |
| `VICII/colorfetchbug/main.asm` | `77a4e2bc358020ea221982055845a7ad449f32bd8f2406eeba9635c998e52096` |
| `VICII/colorfetchbug/main.prg` | `1cd8efd75ccf8c02e43b9c4c5cd72e09a0d7819e1e7b88e1ce1a0f3b1e5cd2a1` |
| `VICII/colorfetchbug/references/main.prg.png` | `11b47ecc8a7f87a718356053d52913b20f82576ccd21982653e0aba76d7fc5da` |

- `c64-testlist.in` lists `vsp-tester.prg` as type `exitcode`, timeout 15,000,000, option `vicii-pal` (line 1041), with
  no `vicii-old`, `vicii-new` or `expect:` option: VICE runs it on its 8565, and `test/vice/vicii.txt` as a 6569, as
  section "The VIC-II programs" above says of such a line. `vsp-tester-ntsc.prg` is listed with `vicii-ntsc` (line
  1042).
- `readme.txt`, which links VICE's bug 1855, https://sourceforge.net/p/vice-emu/bugs/1855/, which this summary did not
  read: "On real c64 hardware triggering a badline during idle state ("DMA delay") causes the VIC to retrieve a
  different idle byte than usual in the trigger cycle. Ordinarily idle bytes are sourced from $3fff (or $39ff when ECM
  enabled). When DMA delay is triggered on real hardware the idle byte is instead sourced from $38ff (6569 VICs) or
  $3807 (8565/8566 VICs) in the cycle the delay is triggered. This is visible in the cycle prior to the 3 cycles of
  "display mode" artefacts."
- Its table of machines gives `$38ff` for "6569 VICs", for two boards with a 6569 R5 and for one with a 6567R8, and
  `$3807` for "8565/8566 VICs"; of three boards with an 8565R2, one read `$3807`, one `$38D7` "(perhaps $38C7 when
  cold)" and one `$38ff`.
- It measured one trigger: "I am triggering a DMA delay in the 40th column, ie VIC cycle 53 with vertical borders open",
  and "On real hardware however, the idle byte changes in the preceding (39th) column." It says nothing of a trigger in
  another cycle, of ECM set in the trigger cycle or of the VIC-II's other idle accesses, and ends: "TODO: perhaps
  separate tests could be generated later, when we are sure what values to expect under what conditions."
- `vsp-tester.asm` turns BASIC and the KERNAL off (lines 119 and 120) and runs on two raster interrupts of its own.
  `open_border`, at raster line `$FA`, writes `$13` to `$D011` (lines 43 to 58). `vsp_irq`, at raster line `$32`, 50,
  waits by CIA 2's timer A and then writes `$1A` to `$D011` and increments it (lines 32 to 34): YSCROLL is 2 for some
  cycles of line 50, a bad line condition in idle state.
- It reads the address through the sprites: it fills the memory from `test_area`, the page after its own end, to `$3FFF`
  with the high byte of each byte's address (`fill_h`, lines 200 to 210), places eight sprites of one set pixel each
  behind the graphics, at the X coordinates `$148` to `$14F` of raster line 50, the eight pixels of the 39th column
  (lines 99 to 117 and 307 to 310), and reads `$D01F`, whose bits are the set bits of the byte the VIC-II showed there
  (lines 142 to 160); then it fills with the low bytes (`fill_l`, lines 272 to 284) and reads again (lines 162 to 178).
  It prints the two bytes as four hex digits at `$0424`, the last four columns of the screen's first row.
- `checkresult` (lines 212 to 263) writes `$00` to `$D7FF` where the digits read `38FF`, `3807` or `38D7`, or `3837`,
  which its comment calls `$38c7`, and `$FF` where they read anything else.
- In the core (docs/designs/vic-ii.md, section 14), counting a line's cycles from 1, the write of `$1A` is in cycle 53
  of raster line 50, and the step of cycle 54 finds the bad line condition in idle state: its g-access is the one whose
  byte shows at the X coordinates 328 to 335, the 39th column. The core reads `$38FF` there, the program prints `38FF`
  and writes `$00`, and `test/vice/open-roms-vsp-tester.test.ts` runs it on the Open ROMs on every push; it runs with
  BASIC and the KERNAL off, so the ROMs set only the state it starts from.
- Neither emulator reads `$38FF`. The oracle's `gAccess` reads `0x3FFF` in idle state, `0x39FF` with ECM
  ([virtualc64-vicii.md](virtualc64-vicii.md)), and VICE's `vicii_fetch_idle_gfx` at tag `3.10.0` reads the same two
  ([vic-ii-models.md](vic-ii-models.md), "The graphics pipeline at VICE's tag 3.10.0"). x64sc, built at that tag, reads
  `$3FFF` in the cycle that triggers the program's DMA delay, as an 8565 and as a 6569 (the next bullet), so a
  screenshot of it shows the byte at `$3FFF` in such a cycle.
- x64sc, built headless at VICE's tag `3.10.0` and run on 2026-12-16 in a planning session's Linux container on the Open
  ROMs, with the build and the command line that [vice.md](vice.md), "Command line used for headless testing", gives for
  a run without Commodore's ROMs, ran the program as an 8565, `MOS8565` in its log, as the list's line runs it, and as a
  6569, `MOS6569R3`. The program turns the ROMs off, so they set only the state it starts from. In each run it printed
  `3FFF` at `$0424`, the screen codes `$33 $06 $06 $06` that x64sc's monitor saved at the program's write to `$D7FF`,
  and wrote `$FF`, exit code 255: after 4,451,794 to 4,550,074 cycles as VICE counts them as an 8565, and after
  4,569,730 and 4,609,042 as a 6569. So x64sc at the pin fails the program on the chip its list runs it on and on the
  chip `test/vice/vicii.txt` runs it on.
- On Commodore's ROMs, x64sc, built and run on 2026-12-16 as the third headless build of [vice.md](vice.md), "Command
  line used for headless testing", ran the program as it is with `-drive8type 1541`, as an 8565, `MOS8565` in its log,
  and as a 6569, `MOS6569R3`, and its result equals the Open ROMs' runs': on both chips it printed `3FFF` at `$0424` and
  wrote `$FF`, exit code 255. The screen memory that x64sc's monitor saved at that write differs from that of x64sc's
  run on the Open ROMs in the same session in 173 bytes, in rows 0 to 3 and 5 to 9 of the screen, where the ROMs and the
  autostart print other text, and in none of the four digits, and the colour RAM is the same. Of the VIC-II's registers,
  `$D020` holds light blue, 14, against the Open ROMs' blue, 6, and `$D022` to `$D025` and `$D027` to `$D02E` differ
  too. The screenshot differs from that run's in every pixel of the side borders, columns 0 to 31 and 352 to 383, and in
  pixels between them.
- `VICII/colorfetchbug/main.prg` shows that byte. `main.asm` fills the memory from its own end to `$FFFF` with a count
  that leaves `$8A` at `$38FF` (lines 20 to 26), writes `$55` to `$3FFF` (lines 118 and 119) and writes no background
  colour, which the start leaves blue, 6. Its first bad line, in raster line `$30`, starts late (section
  "`VICII/colorfetchbug`" above): in the core the step of cycle 17 finds the condition in idle state, and its g-access
  shows in the screenshot's row 32, columns 40 to 47, the X coordinates 32 to 39. The reference has the pixels of `$55`
  there, blue and black in turn from column 40, and the core those of `$8A`, black in columns 40, 44 and 46: the two
  differ in the 7 pixels of columns 40, 41 and 43 to 47, and in no other pixel of the row, in a run of the program on
  the Open ROMs patched as section "The VIC-II programs" above says (2026-12-14, in the planning session's Linux
  container). The screens of `main2.prg` to `main4.prg` and of `bitmap.prg` were the same for both addresses in that
  run.
- In a run of each line of `test/vice/vicii.txt` on those ROMs on the same day, 17 programs reached a step of the cycles
  16 to 55 that finds a bad line condition in idle state. In 10 of them the bytes at `$38FF` and `$3FFF` differed in
  such a step, and the screenshot or the byte written to `$D7FF` changes with the address read there in two:
  `vsp-tester.prg` and `VICII/colorfetchbug/main.prg`. Of the 296 lines of `test/vice/programs.txt` that run, two
  reached such a step in their first 40,000,000 cycles, `cia6.prg` on the old CIA and `cia4new.prg` of `CIA/ciavarious`,
  once each, and both wrote `$00`.
- Of the screens of the five programs of `VICII/colorfetchbug`, the address changes those 7 pixels alone. A run of each
  of them on the Open ROMs as they are, once with the core reading `$38FF` in that g-access and once with it reading
  `$3FFF` (2026-12-14, in the planning session's Linux container, Node.js 26.15.0), gave each program the same screen
  with both addresses but `main.prg`, whose two screens differed in those 7 pixels and in no other. On Commodore's ROMs,
  CI's ROM tests showed `main.prg`'s reference in every pixel while the core read `$3FFF` there, in the job "ROM tests
  (1/3)" of attempt 2 of https://github.com/NCodeGroup/c64/actions/runs/49194339739 on commit
  `66c16258996a4248032b303a68621ba3075e7ecb` (2026-12-14), and a screen that differs from it while the core reads
  `$38FF`, in https://github.com/NCodeGroup/c64/actions/runs/49319557639 on commit
  `adbcc5e4f93ced48af1054c4a46d6ba809460f03` (2026-12-14). `test/vice/vicii.txt` expects `adr 1037` of its line:
  [ADR-1037](../decisions/1037-a-measurement-of-the-6569-corrects-a-vice-reference-screenshot.md) corrects the reference
  in row 32 from column 40 with the byte at `$38FF`, `$8A`, in black over blue.
- A reviewer without Commodore's ROMs checks that correction on the Open ROMs as they are: `runScreenshot` of
  `test/vice/screenshot.ts` runs `main.prg` three times, with the character generator's bytes as they are, each byte
  inverted and each byte XORed with `$55`, as the bullet "Comparing on the Open ROMs" of section "Reference screenshots"
  above says, and the pixels that are the same in the three runs are compared with the reference as the pin holds it,
  without the correction drawn over it. In such a run on 2026-12-16, in a planning session on Windows with Node.js
  26.15.0, they differed in the 17,408 pixels of the side borders, columns 0 to 31 and 352 to 383 of all 272 rows, where
  the Open ROMs leave the border blue, 6, and the reference shows light blue, 14, as Commodore's KERNAL sets it, and
  between the side borders in the 7 pixels of row 32 that ADR-1037 corrects, columns 40, 41 and 43 to 47, and in no
  other. A correction of another reference is checked the same way: outside the pixels that the two starts' register
  values explain, the pixels that differ are the ones the correction draws.

## `VICII/spritevssprite`

Read on 2026-12-14 at the pin, fetched from
`https://raw.githubusercontent.com/libsidplayfp/VICE-testprogs/e7aa2aab2e5ac4208fcd53acd4bb237902149e4f/<path>`:
`testbench/c64-testlist.in` and the files of the table.

| File | SHA-256 |
| --- | --- |
| `VICII/spritevssprite/readme.txt` | `7214ef42eeec0a207c0506d467b68b0ab900c36b96754d22eb4995817b7a477c` |
| `VICII/spritevssprite/spritevssprite.asm` | `44a355d1fdddcbd3dfd24cad6cb272341bd898f61cf3035cd05dae562ab47be2` |
| `VICII/spritevssprite/spritevssprite.prg` | `e73e06657d808fb46e9521209da08d423660e412f38dbdebc4cdcf1aca0d8a76` |

- `c64-testlist.in` lists `spritevssprite.prg` as type `exitcode`, timeout 32,000,000, option `vicii-pal` (line 1157),
  with no `vicii-old` or `vicii-new` option: VICE runs it on its 8565, and `test/vice/vicii.txt` as a 6569, as section
  "The VIC-II programs" above says of such a line.
- `readme.txt`: "This test examines the case when two (identical) sprites collide at the exact same vertical and
  horizontal position." Each frame "the (both) sprites are moved one pixel horizontally" and "the sprite/sprite
  collision register is read twice per rasterline, for the height of the sprite. the second value read is the one we
  investigate here." It names no machine or chip the expected values were read on.
- `spritevssprite.asm` shows sprites 0 and 1 with one shape at one place, Y 50 (lines 93 to 110): the shape has one set
  pixel a line, a diagonal that moves one pixel to the right each line (`sprite_bytes`, from line 308). In each of 40
  frames, numbered from 0, it sets both X coordinates to 60 plus the frame's number (lines 120 to 127) and runs the
  macro `test_mmc` in each of 20 raster lines in a row (lines 129 to 150): a write of `$D011`, then `lda $d01e` twice in
  a row, the second value stored to the screen (lines 42 to 50).
- After the 40th frame it compares the 800 stored bytes with its table `expected_result` (lines 352 to 392) and writes
  `$00` to `$D7FF` where all are equal and `$FF` otherwise (`verify`, from line 190). The first line's 40 bytes of the
  table are `$00`. Each of the other 19 lines' holds `$03`, the bits of the two sprites, in the frames of a window of 20
  frames, and `$00` in the others; counting the frames from 0, the window starts with frame 24 in the second line and
  one frame earlier in each next line.
- In the core (docs/designs/vic-ii.md, section 18), counting a line's cycles from 1, the 20 lines are the raster lines
  50 to 69, the first of them the line before the sprites show, and the two reads are in cycles 23 and 27 of each, whose
  steps draw up to the X coordinates 71 and 103. The table's `$03` are the frames in which the line's pixel of the two
  sprites is at X 84 to 103: the second read shows the sprites that meet from the fifth pixel of the second step after
  the first read's cycle to the last pixel of the step of its own cycle.
- Neither emulator's source gives that. The oracle clears a collision register at the end of the step after its read
  ([virtualc64-vicii.md](virtualc64-vicii.md)), and the next step sets it from its first pixel, X 80. VICE's `viciisc`
  at tag `3.10.0`, commit `4d283a2e7dd59b7e378524878e81ecc7826b700c` of `VICE-Team/svn-mirror`, read on 2026-12-14 in
  `vice/src/viciisc/`, sets `clear_collisions` in `d01e_read` (`vicii-mem.c`, lines 520 to 535) and clears the register
  in the next `vicii_cycle`, after that call's `vicii_draw_cycle` (`vicii-cycle.c`, lines 410 to 425): the same clear.
  x64sc, built at that tag, fails the program so, as an 8565 and as a 6569 (the next bullet).
- x64sc, built headless at VICE's tag `3.10.0` and run on 2026-12-16 in a planning session's Linux container on the Open
  ROMs, with the `SYS(2080)` of the program's BASIC line written as `SYS 2080` and with the build and the command line
  that [vice.md](vice.md), "Command line used for headless testing", gives for a run without Commodore's ROMs, ran the
  program as an 8565, `MOS8565` in its log, as the list's line runs it, and as a 6569, `MOS6569R3`. Each run wrote `$FF`
  to `$D7FF`, exit code 255: after 3,828,265 to 3,965,857 cycles as VICE counts them as an 8565, and after 3,828,265 and
  3,847,921 as a 6569. The 800 bytes it stored from `$0400`, which x64sc's monitor saved at that write, were the same on
  both chips and differed from the table in 76, `$03` where the table holds `$00`: in each of the 19 lines after the
  first, the four frames before the line's window of `$03`, frames 20 to 23 in the second line and one frame earlier in
  each next line, those in which the line's pixel is at X 80 to 83. They are the 76 bytes of the core's run without the
  hold (the next bullet), so x64sc at the pin fails the program as its list runs it, and as a 6569.
- On Commodore's ROMs, x64sc, built and run on 2026-12-16 as the third headless build of [vice.md](vice.md), "Command
  line used for headless testing", ran the program as it is, its `SYS(2080)` and all, with `-drive8type 1541`, as an
  8565, `MOS8565` in its log, and as a 6569, `MOS6569R3`, and its result equals the Open ROMs' runs': each run wrote
  `$FF` to `$D7FF`, exit code 255, and the 800 bytes it stored from `$0400` differ from the table in the same 76. The
  screen memory's 1,000 bytes and the colour RAM that x64sc's monitor saved at that write equal those of x64sc's run on
  the Open ROMs in the same session in every byte, and of the VIC-II's registers only `$D022` to `$D025` and `$D029` to
  `$D02E` differ, which the program's screen does not show: it is in the text mode, without ECM or MCM, and shows
  sprites 0 and 1 alone, neither in multicolour. The screenshots differ in 2,318 pixels, none in the side borders: with
  `$D018` at `$15` the VIC-II takes the characters from the character generator, so these are the pixels where
  Commodore's character generator and the Open ROMs' draw the program's characters otherwise.
- Two planning runs on 2026-12-14, in the planning session's Linux container and on the Open ROMs patched as section
  "The VIC-II programs" above says, ran each line of `test/vice/vicii.txt` for at most 40,000,000 cycles, one on the
  core with the hold of `$D01E` and one on the core without it. With the hold `spritevssprite.prg` wrote `$00` after
  997,298 cycles. Without it the program wrote `$FF` after 997,802 cycles: 76 of its 800 bytes were `$03` where the
  table holds `$00`, those of the frames in which a line's pixel is at X 80 to 83. Each of the other 167 lines ended the
  same in both runs, in the byte at `$D7FF`, the cycle count, the RAM and the frame.
- No VICE program measures a second read of `$D01F`. In a run of the list on the same day with the same hold on `$D01F`
  too, each line but `spritevssprite.prg` ended as it did without a hold, the 11 programs of `VICII/spritecollisions`
  and `VICII/spritecollclear/bug2135.prg` among them, which wrote `$00`.
- The program installs no interrupt handler: it turns interrupts off with `SEI` as its main loop starts
  (`spritevssprite.asm`, line 114), before it first waits for a raster line, and never turns them on again, so an IRQ
  entry of the ROMs that takes more cycles leaves its reads where they are. A run in another planning session on
  2026-12-14, on Windows with Node.js 26.13.1, on the Open ROMs as they are, with the `SYS(2080)` of its BASIC line
  written as `SYS 2080`, wrote `$00` after 997,298 cycles, the count that the Linux run with the hold above gave with
  Commodore's IRQ entry written over the Open ROMs'. `test/vice/open-roms-spritevssprite.test.ts` runs it so on every
  push, and `test/vice/vicii.txt` runs it as it is on Commodore's ROMs.

## `VICII/spritefetchbug`

Read on 2026-12-15 at the pin, fetched from
`https://raw.githubusercontent.com/libsidplayfp/VICE-testprogs/e7aa2aab2e5ac4208fcd53acd4bb237902149e4f/<path>`:
`testbench/c64-testlist.in` and the files of the table. The folder's history is the `git log` of a clone of the mirror
at the pin, read the same day.

| File | SHA-256 |
| --- | --- |
| `VICII/spritefetchbug/readme.txt` | `21187b81b6f709f3be8a6a19f72989b354bc1b5ee41d71e5163eba59ff3b1e01` |
| `VICII/spritefetchbug/Makefile` | `702c694d22c4f2cbf4cd37079c0edb450e3abb9f3f78bea38e2f8ddb4454ccac` |
| `VICII/spritefetchbug/test.asm` | `2014adc68e41101b3d5772068087f915fa3e8119ecabb3fbf4d63c21fc6f4235` |
| `VICII/spritefetchbug/test-136-2a.prg` | `febb9f08689675c0299a0851f446380bb25fe962e0c1f5cf5ba2fc455a9c5b74` |
| `VICII/spritefetchbug/references/test-136-2a.prg.png` | `f62a5a6f3d8e6442c8e0364dc0909072b31e175f961fb2aacaa6bc028bbaae7e` |

- `c64-testlist.in` lists `test-136-2a.prg` twice as type `screenshot`, timeout 10,000,000, with the options
  `vicii-pal,vicii-old` (line 1111) and `vicii-pal,vicii-new` (line 1112), and no `comment:` note: VICE compares its run
  as a 6569 and its run as an 8565 with the one reference. `test/vice/vicii.txt` lists the first.
- `readme.txt`: "this program shows sprite fetch bugs in sideborder as described in this bug report:
  https://sourceforge.net/p/vice-emu/bugs/217/ (and is based on the program posted there)". It quotes the report, "move
  sprites until the first number reads 136. On real C64, C128 and x64 the sprite bug is no longer multicolor, however
  that's not the case on x64sc.", and two answers: "Interestingly I cannot reproduce this on my x64 (6569R3). The bug is
  multicolor on my c64 exactly like in x64sc. I do not have a c64c (856x) based machine here but there may be a
  difference between those." (tlr), and "The bug can be reproduced on a C64C. Values of 136 and 13e (and 146, 14e, ...)
  show the "not multicolor" bug. ... and 13a and 142" (amatthies). It ends: "TODO: more testing, collect results and
  relate to chip revision(s)". It does not say what drew the reference.
- VICE's bug 217, "Sprite fetch bugs in sideborder not emulated 100% by x64sc", read on 2026-12-15 at the readme's
  address: created 2011-06-23, status open, updated last on 2020-07-21. Its comments hold the readme's two answers,
  Daniel Kahlin's of 2011-07-23 and Andreas Matthies's of 2011-07-25, and end with Michiel Boland's of 2020-07-21:
  "There is a race condition in the VIC-II chip. When the horizontal counter is at 356 ($164) the first data byte for
  sprite 0 is fetched. This can be made to happen at the same time that the shift register for the sprite is being
  shifted, for example by placing the sprite 2 pixels earlier at X=354. The effect will be that whatever was in bit 7 of
  the data bus at the previous cycle will race the sprite's 'next' pixel. This is normally not relevant but the next
  pixel value is used when the sprite is multicolor." No comment names the chip of the report's "real C64", and the last
  names no revision.
- The folder's history: the program and the readme were added 2013-09-06 (`c81cf95`, "added sprite fetch in sideborder
  bug test"), and `test-136-2a.prg` with its reference 2019-04-16 (`295ba09`, "prepared for automatic testing"); both
  last changed 2025-12-21 (`53d001c`, "made program not trigger accidential mid-line mode changes, so the screenshots
  can be compared better. Also updated the reference"). No commit says what drew a reference. The reference of `295ba09`
  holds the pin's pixels in columns 362 to 369 of rows 41 to 82, the pixels of the bullets below.
- `test.asm`, which the `Makefile` builds with `-DXPOS=310 -DNUMLINES=42`, fills the screen with spaces and writes a
  line of text to its first row (lines 20 to 40), writes `$01` to `$3FFF` (lines 42 and 43), copies 47 bytes to `$D000`
  to `$D02E` (lines 48 to 53), sets the eight sprite pointers to `$11` (lines 55 to 60) and writes the bytes `$C0` to
  `$FF` to `$0440` to `$047F` (lines 62 to 67): the sprites' data are the program's own, 21 lines of the three bytes
  `$C0 + 3k`, `$C1 + 3k` and `$C2 + 3k` for line k, and they lie in the screen's second to fourth text rows. All eight
  sprites are enabled, multicolour and expanded in X and Y, at Y `$38`; sprite 0 is at X `$136`, 310, with black, 0, in
  `$D025`, white, 1, in `$D026` and its own colour 15. In 42 raster lines of each frame the program opens the side
  border and writes YSCROLL ahead of the raster (lines 200 to 212), so no bad line falls in the raster lines 59 to 98,
  the screenshot's rows 43 to 82, which show the idle byte; after five frames it writes `$00` to `$D7FF` (lines 376 to
  379).
- In the core (docs/designs/vic-ii.md, section 18) sprite 0 takes the twelfth and last pair of a line at X 354, the
  third pixel of the step after its first data cycle, cycle 58. Its shift register is frozen from the next pixel and
  stops at the third pixel of the step after its last data cycle, X 362, so the pair shows for 8 pixels, X 354 to 361,
  the screenshot's columns 362 to 369, in the two rows of each line of data: rows 41 + 2k and 42 + 2k for line k.
- The reference shows the pair for those 8 pixels too, and of the pair its first bit alone: sprite 0's own colour, 15,
  for the pairs "10" and "11", and nothing for "00" and "01". The core shows both bits there, black for "01" and white
  for "11". So the two differ in the lines of data whose last pair has its second bit set, the ten odd lines 1 to 19: in
  rows 43, 44, 51, 52, 59, 60, 67, 68, 75 and 76, pair "01", and rows 47, 48, 55, 56, 63, 64, 71, 72, 79 and 80, pair
  "11", 160 pixels in all.
- Neither emulator's source draws the reference's pixels. The oracle's `drawSpritePixel`, which section 18 ports
  ([virtualc64-vicii.md](virtualc64-vicii.md), "The sprites"), draws a frozen register's colour bits, both of them: in a
  planning run of 2026-12-15, in the planning session's Linux container, `pnpm trace:compare` with `--frame` found the
  oracle's trace and frame equal to the core's for a start state made from the program, which is not committed. VICE's
  `viciisc` at tag `3.10.0`, commit `4d283a2e7dd59b7e378524878e81ecc7826b700c` of `VICE-Team/svn-mirror`, read on
  2026-12-15 in `vice/src/viciisc/vicii-draw-cycle.c`, halts a sprite's shifting from the fourth of the eight pixels it
  draws for the cycle of the sprite's pointer to the seventh of the next eight (`draw_sprites8`, lines 501 and 526) and
  draws a halted sprite's `sbuf_pixel_reg`, the two bits it took last (`draw_sprites`, lines 359 to 419); the file reads
  no data bus. x64sc, built at that tag, draws both bits there too, as a 6569 and as an 8565 (the next two bullets).
- x64sc, built headless at VICE's tag `3.10.0` and run on 2026-12-16 in a planning session's Docker container of
  `ubuntu:24.04` on Commodore's ROMs, with the build and the command line that [vice.md](vice.md), "Command line used
  for headless testing", gives, ran both lines of the list. As a 6569, `MOS6569R3` in its log, the program wrote `$00`
  to `$D7FF` after 6,866,341 cycles as VICE counts them, and as an 8565, `MOS8565`, after 6,807,373. Each screenshot,
  384 by 272 pixels, differs from the reference in the 160 pixels of the bullets above alone, where it shows both bits
  of the pair: black, `000000`, in the rows of the pair "01", where the reference shows the background's `444444`, and
  white, `ffffff`, in those of the pair "11", where it shows sprite 0's `959595`. Each equals the reference as ADR-1039
  corrects it, and the core's screen of the program on Commodore's ROMs and the old CIA, which `runScreenshot` of
  `test/vice/screenshot.ts` took in the same session on Windows with Node.js 26.15.0, in every pixel.
- VICE's own comparison fails both lines. `testbench/cmpscreens.c` at the pin, SHA-256
  `017c049213f9f8f4979075f2a1c5644230648cd2627b2ab324ac15ea4d53098f`, fetched on 2026-12-16 with its `stb_image.h`,
  SHA-256 `91f435e0fc6a620018b878b9859c74dff60d28046f87e649191ad6f35a98c722`, compares the whole of two screenshots
  whose offsets are equal (lines 740 to 761), as `x64sc-hooks.sh` passes them for a PAL line, 32 and 35 for both images
  (lines 322 to 325 and 345). Built with GCC and run so on the reference and each screenshot, it exits 255, its result
  for pixels that differ (line 810), and its `-v` names column 362 of row 43 first. So x64sc at the pin shows the
  reference neither as a 6569 nor as an 8565, and no emulator the project reads draws the reference's pixels
  ([ADR-1041](../decisions/1041-vices-x64sc-shows-both-bits-of-a-frozen-sprites-pair-as-a-6569-and-as-an-8565.md)).
- On the Open ROMs as they are (2026-12-15, in the planning session's Linux container, Node.js 26.15.0) the program
  wrote `$00` to `$D7FF` after 301,238 cycles, and its screen differed from the reference in 417 pixels: those 160, and
  257 in rows 35 to 41 and 83 to 105, where its text shows the Open ROMs' characters. Rows 43 to 82, the sprites' rows
  below the first text row, hold no character there and differed in the 160 pixels alone. On Commodore's ROMs, CI's ROM
  tests of 2026-12-14 counted 160 differing pixels (section "The VIC-II programs" above).
- `test/vice/vicii.txt` expects `adr 1039` of the line:
  [ADR-1039](../decisions/1039-the-6569-shows-both-bits-of-a-frozen-sprites-multicolour-pair.md) takes the readme's
  6569R3 as the measurement of the 6569 and corrects the reference in the 160 pixels.
  `test/vice/open-roms-spritefetchbug.test.ts` compares rows 43 to 82 with the corrected reference on the Open ROMs on
  every push, and `test/vice/vice-vicii.test.ts` the whole screen on Commodore's ROMs.

## Reset and RDY

Read on 2026-12-12 at the pin, for [#109](https://github.com/NCodeGroup/c64/issues/109): the path of each of the
tree's 11,513 files, and a search of the `.txt`, `.s` and `.asm` files of `CPU/`, `interrupts/`, `C64/`, `general/` and
`testbench/` for `rdy` and `reset`, and a read of the matching files.

- No path names RDY. The paths that name a reset are SID programs (`SID/exp_counter_reset/`,
  `SID/noise-reset_new.asm` and `SID/noise-reset_old.asm`) and `C64/autostart/defaults/refioreset.s` and
  `refmemreset.s`.
- In the files read, RDY is the subject only of `CPU/ane/`, `CPU/lax/` and `CPU/shxy/` and of comments in
  `CPU/decimalmode/scanner.asm`: the magic constant of ANE and LXA and the `& (H + 1)` drop-off of SHX, each under
  badline or sprite DMA.
- Where the files read reset the machine, they check the state it leaves, not its cycles:
  `C64/autostart/defaults/readme.txt` says "in cpu status, bit 5 (-) and bit 3 (I) must be set after reset" and has
  its `.crt` version "press reset two times"; `CPU/cpuport/readme.txt` says "DDR and DATA are both initialized to 0
  on powerup/reset"; and `CPU/cpujam/readme.txt` says "the only way to recover from a JAM is reset".
- So no file read holds a program that pulls the reset line while BA is low or reads a cycle of the reset sequence,
  and none shows what RDY does to it; the `.prg` files, which hold no text, and the files of other kinds were not
  searched. The text of `VICII/` and the other folders was not read beyond their paths.

## The magic constants of ANE and LXA

Read on 2026-12-12 at the pin, for [#93](https://github.com/NCodeGroup/c64/issues/93): `CPU/ane/readme.txt` (200
lines, SHA-256 `8690c412522619e231b80102dd082e0e98ffd198bee21c445f313746424bb0da`), `CPU/ane/ane.s` (756 lines,
SHA-256 `050e3d3e22f69ba66e540d1de55b319392ee4433fa1e99703909c0b68492ba54`), `CPU/lax/readme.txt` (100 lines,
SHA-256 `a38e57736ba4106e89efbb95cc8fbbea6cd2e45bf5cec37a589383662eba5a08`) and `CPU/lax/lax.s` (732 lines, SHA-256
`f01ea2614430089961304c170e37568a1549dee7aacf56c29ed253a0c9604426`).

- In each folder the program named after the opcode runs it where a bad line's DMA moves RDY, the `-border` program
  "in border with sprites", and the `-none` program "in border with no sprites to show there are no more side
  effects" (both readmes, lines 28 to 47).
- Both readmes say their programs are "verified on my c64c (gpz)" and that "the magic constant is being checked
  against the desirable properties outlined below in the code analysis from real world programs. THIS MEANS THE
  TEST WILL ALSO FAIL ON SOME REAL C64s." (lines 51 to 56). The result is green "when all stable bits match what we
  expect them to be" (lines 58 to 59).
- ANE, `CPU/ane/readme.txt`: "For Emulation the best compromise between "proper emulation" and "making things work"
  seems to be to use a "magic contant" of $EF in regular cycles, and $EE in the RDY cycle." (lines 66 to 68). The
  Mastertronic "burner" loader of BMX Racer and Spectipede: "the high nybble of the constant must be $4,$5,$e or $f
  and bit 0 must be 1, bits 3,2,1 are "don't care". -> constant $ef will work" (lines 106 to 107). Turrican 3:
  "we want a magic constant with at least these 1s: 01000011 ($ef will work)" (line 200).
- `CPU/ane/ane.s` fails a constant unless its bits 0 and 1 are set and its high nibble is `$4`, `$5`, `$E` or `$F`:
  its table `constbits` (lines 749 to 757), read by the check at lines 592 to 609.
- LXA, `CPU/lax/readme.txt`: "For Emulation the best compromise between "proper emulation" and "making things work"
  seems to be to use a "magic contant" of $EE in regular cycles, and $EE in the RDY cycle. This will "break" the
  "Blackmail FLI" program, but "Wizball" requires it, which seems to be a much more convincing reason." (lines 66
  to 69).
- Blackmail FLI runs `LXA #$00` and `SAX $D021`: "for the displayer to work with all colors, bit 0,1,2 must be 1
  -> constant $ef will work" (lines 75 to 86).
- Wizball runs `LDA #$00`, `LXA #$FF`, `DCP $FF97,X` at `$B589`, so the constant becomes A and X. "Some different
  Wizball binaries have been tested (in Emulation) with all possible “magic constants”, and the following values
  result in misbehaviour (crash) of the game: $63, $64, $67, $68, $69, $6A, $D1, $D2, $EF" (lines 88 to 100).
- `CPU/lax/lax.s` fails a constant that is one of those nine: its table `wizballconsts` (lines 724 to 733), read by
  the check at lines 562 to 577. Its check of Blackmail FLI's three bits is assembled out, inside `!if (0 = 1)`
  (lines 544 to 561 and 713 to 722).
- Runs on the Open ROMs on 2026-12-12, in the planning session's Linux container (Node.js 26.15.0), with the harness
  of `test/vice/` and each pair of constants set on the CPU:

  | `aneMagic` | `lxaMagic` | `CPU/ane/ane.prg`, `ane-none.prg`, `ane-border.prg` | `CPU/lax/lax.prg`, `lax-none.prg`, `lax-border.prg` |
  | --- | --- | --- | --- |
  | `$EF` | `$EF` | `$00` | `$FF` |
  | `$EE` | `$EE` | `$FF` | `$00` |
  | `$EF` | `$EE` | `$00` | `$00` |
  | `$EE` | `$EF` | `$FF` | `$FF` |

  Each run ended after 52,091,119 to 52,092,748 cycles. `CPU/asap/cpu_ane.prg` wrote `$00` under all four pairs.
  With `lxaMagic` at `$FF`, `$FE`, `$00` and `$6E`, `lax.prg` and `lax-border.prg` wrote `$00`.
- The same day and place, the 36 programs of Lorenz's disk 4 that test the two opcodes, `aneb`, `lxab`, `trap1ane`
  to `trap17ane` and `trap1lxa` to `trap17lxa`, wrote `$00` under `$EF` and `$EF`, under `$EF` and `$EE`, and under
  `$EE` and `$EE`.
- A run of every line `test/vice/programs.txt` runs and every program of `test/lorenz/programs.ts`, the same day and
  place with `lxaMagic` at `$EE`, counted the executions of LXA: 5,280 in each program of `CPU/lax/`, 1,281 in
  `CPU/asap/cpu_anx.prg`, 4 in `CPU/Acid800/cpu_illegal.prg`, 65,361 in Lorenz's `lxab`, 2 in each of `trap1lxa` to
  `trap17lxa`, `irq` and `nmi`, 1 in `cputiming`, and none in any other program. Each of those programs wrote `$00`.
