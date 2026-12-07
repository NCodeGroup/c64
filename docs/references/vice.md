# VICE (reference emulator and test-program source)

## Sources

- Official git mirror of the SVN trunk: https://github.com/VICE-Team/svn-mirror ("The official git mirror of the official VICE subversion trunk."). Sources are under `vice/`.
- Upstream SVN: `https://svn.code.sf.net/p/vice-emu/code/` (named in `vice/svn-instructions.txt`).
- Test programs: SVN `testprogs/` (browse https://sourceforge.net/p/vice-emu/code/HEAD/tree/testprogs/). Git mirror of that directory: https://github.com/libsidplayfp/VICE-testprogs (description "mirror of VICE testprogs"; GitHub reports no licence; mirror HEAD `e7aa2aab2e5ac4208fcd53acd4bb237902149e4f`, 2026-10-27).

## Pinned version

- Release tag `3.10.0` in the mirror -> commit `4d283a2e7dd59b7e378524878e81ecc7826b700c`. The `vice/README` header reads "VICE 3.10 Dez 2025".
- Source paths below were read at mirror commit `f29db75f4810308875cfe4b37351b03ac30c949d` (tag `r46514`, SVN r46514, 2026-12-06), which is newer than 3.10.0. Re-check paths at the 3.10.0 tag before relying on them. The mirror's `main` HEAD when read was `72b2ec50a890083ab94f228015bf18904d01298d`.
- The mirror has no GitHub Releases; its tags are `3.x.0` release tags plus one `rNNNNN` tag per SVN revision.

## Licence

- `vice/COPYING` is the GNU GPL, "Version 2, June 1991", and does not itself say "or later"; GitHub reports no SPDX licence for the repo. Each source file's own header decides: the audit under "Licence clause per file (tag 3.10.0)" below found "either version 2 of the License, or (at your option) any later version" in all 526 files it read.
- Consequence: a file the audit covers may be ported into the emulator, under the per-file rule of [ADR-1009](../decisions/1009-upstream-code-is-placed-by-the-licence-of-each-file.md) as [ADR-1019](../decisions/1019-the-audit-of-vices-source-headers-meets-the-per-file-licence-check.md) applies it; a file outside the audit has its header read first, and a file without the clause is never ported. VICE is also run as an oracle and read for understanding, as the next section says.

## What the emulator uses it for

1. Oracle: run the same test PRG in `x64sc` (the cycle-exact C64 build) and in our emulator; compare exit code and screenshot.
2. Source of the test programs (the testbench) used as the conformance suite.
3. Cross-check for CPU, VIC-II, CIA, VIA and 1541 timing.

## Source file map (paths under `vice/src/`, confirmed to exist at r46514)

| Area | Files |
|---|---|
| 6510 core (shared template) | `6510core.c`, `6510core.h`, `mos6510.h`; machine glue `mainc64cpu.c`, `maincpu.c`; C64 wrappers `c64/c64cpu.c`, `c64/c64cpusc.c` |
| VIC-II, cycle-exact (x64sc) | `viciisc/`: `vicii.c`, `vicii-cycle.c`, `vicii-draw-cycle.c`, `vicii-fetch.c`, `vicii-irq.c`, `vicii-lightpen.c`, `vicii-chip-model.c`, `vicii-timing.c`, `vicii-mem.c`, `vicii-phi1.c`, `viciitypes.h` |
| VIC-II, older line-based (x64) | `vicii/`: `vicii.c`, `vicii-badline.c`, `vicii-sprites.c`, `vicii-fetch.c`, `vicii-draw.c`, ... |
| CIA | `core/ciacore.c`, `core/ciatimer.c`, `core/ciatimer.h`; C64 wiring `c64/c64cia1.c`, `c64/c64cia2.c`, `c64/c64cia.h` |
| VIA (1541) | `core/viacore.c`, `via.h`; 1541 wiring `drive/iec/via1d1541.c`, `drive/iec/via1d1541.h` |
| PLA / memory | `c64/c64pla.c`, `c64/c64mem.c`, `c64/c64meminit.c`, `c64/c64memrom.c`, `c64/c64gluelogic.c`, `c64/c64memsc.c` (x64sc) |
| Drive CPU and mechanics | `drive/drive.c`, `drive/drivecpu.c`, `drive/rotation.c` (GCR bit-stream rotation), `drive/drivemem.c`, `drive/driverom.c`, `drive/iec/iec.c`, `drive/iec/memiec.c` |
| GCR / disk images | `gcr.c`, `gcr.h`, `diskimage/`, `vdrive/`, `drive/driveimage.c` |
| SID wrappers | `sid/sid.c`, `sid/resid.cc`, `sid/residfp.cc`, `sid/fastsid.c`, `sid/sid-resources.c`; engines in `resid/` and (DTV) `resid-dtv/` |
| Tape | `tape/` (`tape.c`, `tap.c`, `t64.c`, `tapeimage.c`), `datasette/`, `tapeport/`, `c64/c64datasette.c` |
| Debug cartridge | `c64/cart/debugcart.c`, `c64/cart/debugcart.h`; VSID variant `c64/vsid-debugcart.c` |
| Command line | `initcmdline.c`, `machine.c` (exit-screenshot resource), `main.c` |

## Command line used for headless testing (from source)

`initcmdline.c`:

> `{ "-limitcycles", CALL_FUNCTION, CMDLINE_ATTRIB_NEED_ARGS, cmdline_limitcycles, ... "<value>", "Specify number of cycles to run before quitting with an error." }`

The handler parses `strtoull(param, NULL, 0)` into `maincpu_clk_limit` and rejects values above `CLOCK_MAX`.

`c64/cart/debugcart.c`:

> `{ "-debugcart", SET_RESOURCE, ..., "DebugCartEnable", (resource_value_t)1, NULL, "Enable Debug cartridge" }` (and `+debugcart` to disable)

The device is an I/O source at "`0xd7ff, 0xd7ff`", write-only ("read is never valid, device is write only"). Its store handler:

> `fprintf(stdout, "DBGCART: exit(%d) cycles elapsed: %"PRIu64"\n", n, maincpu_clk); archdep_vice_exit(n);`

So VICE prints `DBGCART: exit(<value>) cycles elapsed: <N>` and exits with the written byte.

`machine.c` keeps a string resource `ExitScreenshotName` and, on exit, calls `screenshot_save("PNG", ExitScreenshotName, canvas)` (a FIXME notes the format is always PNG). The option spelling `-exitscreenshot` is not directly visible in the files read; GitHub code search lists `machine.c`, `main.c`, `initcmdline.c` as containing "exitscreenshot", and the testbench readme TODO mentions "`-exitscreenshot`". Exact option help text: UNCONFIRMED. Comments in `initcmdline.c` and `main.c` say "video_disabled_mode = 1; Breaks exitscreenshot", and the testbench TODO says "crash when using -exitscreenshot with -console".

A plausible headless invocation (assembled from the options above, not run): `x64sc -debugcart -limitcycles <N> -exitscreenshot out.png <test.prg>`, with `-autostart` to run a PRG. `-warp`, sound-off and `-console` use: UNCONFIRMED.

## `testprogs/` layout and result reporting

Top-level directories (SourceForge tree, r46514): `C64, CBM2, CIA, CPU, CRTC, DTV, GEO-RAM, LTKernal, MIDI, Monitor, PET, Plus4, RAMLink, REU, RS232, RTC, SCPU, SID, TED, VDC, VIC20, VICII, audio-io, c128, c128-cpm, c1541, c64-cpm, cartconv, cp-clockf83, crtemulation, digimax, drive, general, interrupts, joystick, keypad, memory-expansions, mouse, petcat, plus256k, plus60k, printer, propmouse, ramcart, remotemonitor, sfx_soundexpander, sfx_soundsampler, tape, testbench, testjoy, userportrtc, userportsnes, vdrive, vsid`; files `Makefile`, `readme.txt`. The git mirror lists the same directories.

`testprogs/testbench/` holds `readme.txt` ("this is still initial WIP"), `testbench.sh`, per-target `*-testlist.in`/`*-testlist.txt` (c64, c128, vic20, pet, plus4, dtv, scpu, vsid, x64sc, u64, ...), `*-hooks.sh` (map testbench options to each emulator's command line), `cmpscreens.c`, `maketable.c`, and `autostart/`, `results/`, `selftest/`.

From `testprogs/testbench/readme.txt` (verbatim):

> "debug cartridge" register locations: C64 $d7ff ... C128 $d7ff ... VSID $d7ff ...
>
> the test program writes its exit code to the "debug cartridge" register,
> $00 - for success
> $ff - for failure
>
> when a value was written to the debug register, the emulator should exit with the value written as exit code.
>
> a typical test program will print its name on screen, and end with green or red border, followed by the respective write to the debug register.

Screenshot tests: reference screenshots "named the same as the tests with an additional .png extension, in a subdirectory called 'references'" (`./mytest.prg` and `./references/mytest.prg.png`), "taken with default screen dimensions, with CRT emulation disabled"; for C64 use the "pepto" palette (`pepto-pal.vpl`). "typically tests that will be checked by screenshot should wait a frame before writing their exit code to the debug register."

Timeout: with `-limitcycles` the emulator quits with an error, so a hanging test cannot block a run (a secondary page summary gave exit code 1; the source text only says "quitting with an error").

Prerequisites in the readme: VICE installed (petcat, c1541), a C compiler, the `acme` cross-assembler, `micro64disktool`, and a copied `Makefile.config`.

## Notes for our runner

- The pass/fail contract is portable: a write-only register at $D7FF that ends the run with the written value ($00 pass, $FF fail) and reports the cycle count; compare screenshots to `references/<test>.prg.png` (pepto palette).
- Test sources are mostly assembled; many ship as ready `.prg`/`.d64`/`.crt`. Per-test licences are not uniform: UNCONFIRMED. Treat binaries as test inputs only and check before redistributing.

## Licence clause per file (tag 3.10.0)

Method: the first 3000 bytes (about 40 lines) of every `.c`, `.h`, `.cc`, `.cpp` file in the groups below were fetched from `raw.githubusercontent.com/VICE-Team/svn-mirror/4d283a2e7dd59b7e378524878e81ecc7826b700c/vice/src/...` and matched for the clause text. Paths below are relative to `vice/src/`. 526 files were read; none failed to fetch. Not covered: non-source data files (ROM images, `.inc`/`.s` assembly if any, `Makefile.am`, resid's `AUTHORS`/`README`/`NEWS`, the top-level `vice/COPYING` and `vice/README`).

Result: all 526 files carry the same GNU GPL clause, "either version 2 of the License, or (at your option) any later version" (OR_LATER), with the old FSF address "59 Temple Place, Suite 330, Boston, MA 02111-1307 USA". No file says "version 2 only", GPL-3, or has no header. Two header families exist:

- 490 files (all VICE-authored ones): "This file is part of VICE, the Versatile Commodore Emulator. See README for copyright notice." They carry no copyright year or holder line; the holders are the "Written by" authors listed in the header, and the copyright notice is in `vice/README`. The "Copyright line" column below therefore gives those authors.
- 36 files (reSID and reSID-DTV): their own header, "Copyright (C) 2010 Dag Lem <resid@nimrod.no>" (reSID; `voice.cc` says 2004) or "Copyright (C) 2004 Dag Lem" (reSID-DTV), then the same OR_LATER clause.

| Path (group) | Files | Clause | Copyright line / "Written by" |
|---|---|---|---|
| `6510core.c`, `6510core.h` | 2 | OR_LATER | Ettore Perazzoli, Andreas Boose |
| `core/ciacore.c`, `core/ciatimer.c` | 2 | OR_LATER | Andre Fachat |
| `core/viacore.c` | 1 | OR_LATER | Andre Fachat, Andreas Boose, Olaf Seibert |
| `c64/c64mem.c`, `c64mem.h`, `c64memsc.c` | 3 | OR_LATER | Andreas Boose, Ettore Perazzoli, Marco van den Heuvel |
| `c64/c64meminit.*`, `c64memlimit.*`, `c64pla.*` | 6 | OR_LATER | Andreas Boose, Marco van den Heuvel |
| `c64/c64memrom.*`, `c64memsnapshot.*` | 4 | OR_LATER | Andreas Boose (snapshot .c also Ettore Perazzoli) |
| `c64/c64cia1.c`, `c64cia2.c` | 2 | OR_LATER | Andre Fachat, Ettore Perazzoli, Andreas Boose, Marco van den Heuvel |
| `c64/c64cia.h` | 1 | OR_LATER | Andre Fachat |
| `viciisc/*` (VIC-II cycle-exact, x64sc) | 30 | OR_LATER | mostly Andreas Boose, Ettore Perazzoli, Daniel Kahlin, Hannu Nuotio; also Gunnar Ruthenberg, John Selck |
| `vicii/*` (VIC-II, x64) | 31 | OR_LATER | mostly Andreas Boose, Ettore Perazzoli; also Gunnar Ruthenberg, John Selck, Hannu Nuotio, Daniel Kahlin, Marco van den Heuvel |
| `drive/*` (recursive: `iec`, `iecieee`, `ieee`, `iec128dcr`, `c64exp`, `plus4exp`, `rotation.*`, `drive.c`, VIAs, WD1770, ...) | 119 | OR_LATER | mostly Andreas Boose; also Andre Fachat, Kajtar Zsolt, groepaz, Ettore Perazzoli, Daniel Sladic, Andreas Dehmel, Roberto Muscedere |
| `drive/rotation.c` | 1 | OR_LATER | Andreas Boose; "1541 circuitry simulation code by" Istvan Fabian; Benjamin 'BeRo' Rosseaux; "GCR Hardware tests by" (names truncated in my read) |
| `gcr.c`, `gcr.h` (outside `drive/`) | 2 | OR_LATER | Andreas Boose, Daniel Sladic, Kajtar Zsolt; `gcr.h` also Robert McIntyre, Benjamin 'BeRo' Rosseaux |
| `iecbus/iecbus.c`, `iecbus/iecbus.h`, `iecbus.h` | 3 | OR_LATER | Andreas Boose (`iecbus.h` has no "Written by" block) |
| `diskimage/*` (incl. `fsimage-p64.*` by Benjamin 'BeRo' Rosseaux, `fsimage-dxx.*` by Kajtar Zsolt) and `diskimage.h` | 22 | OR_LATER | mostly Andreas Boose |
| `vdrive/*` | 18 | OR_LATER | Andreas Boose; also Ingo Korb, Roberto Muscedere |
| `tape/*` | 10 | OR_LATER | Andreas Boose, Ettore Perazzoli, Andreas Matthies, Compyx, David Hansel |
| `sid/*` (VICE's SID wrappers, `resid.cc`, `fastsid.c`, `sid.c`, ...) | 19 | OR_LATER | Andreas Boose, Marco van den Heuvel, Teemu Rantanen, Ettore Perazzoli, Michael Schwendt, Dag Lem, Dirk Jagdmann, HardSID Support |
| `resid/*` (reSID) | 21 | OR_LATER | Copyright (C) 2010 Dag Lem (`voice.cc`: 2004) |
| `resid-dtv/*` (reSID-DTV) | 15 | OR_LATER | Copyright (C) 2004 Dag Lem |
| `c64/cart/*` | 221 | OR_LATER | one clause text throughout (OR_LATER, 59 Temple Place); authors mostly Marco van den Heuvel, groepaz/Groepaz/Groepaz-Hitmen, Andreas Boose, Andre Fachat, Roberto Muscedere, Thomas Winkler; all have "See README for copyright notice" |

Note on the `resid/*` row: all 36 reSID and reSID-DTV files read have the Dag Lem copyright line and the OR_LATER clause.

Note on the counts: the rows add up to 533 files, 7 more than the 526 read, and the VICE-authored rows (every row but `resid/*` and `resid-dtv/*`) to 497, 7 more than the 490 stated. `drive/*` names `rotation.*` among its files, so the `drive/rotation.c` row may count one of them a second time, which leaves 532 and 496. The rest of the difference is not traced: which group counts are high is UNCONFIRMED, and the 526, 490 and 36 totals are the audit's own. The `resid/*` and `resid-dtv/*` rows, 21 and 15, add up to the 36 stated.

The distinct clause texts found in `c64/cart/*` are one: "This program is free software; you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation; either version 2 of the License, or (at your option) any later version." plus the 59 Temple Place address. A few files wrap the lines differently (for example `c64/cart/uc1.c` splits "published by / the Free Software Foundation") but the words are the same.

### Files not OR_LATER or not read

- None found. All 526 files read from the pinned commit were OR_LATER; no "version 2 only", GPL-3 or headerless file was seen in the groups listed.
- UNCONFIRMED: files beyond the first 40 lines are not checked (a licence note lower in a file would be missed); non-source files in these directories (data, ROM images, assembly) were not read; `vice/README` (the copyright holders list the headers point to) and `vice/COPYING` were not read, so the full set of copyright holders and any whole-project licence exceptions are UNCONFIRMED; `src/arch/*` and other directories were out of scope; the status of ROM images (Commodore firmware, not VICE-authored) is UNCONFIRMED here and is not covered by these headers.
