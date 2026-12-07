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

- `vice/COPYING` is the GNU GPL, "Version 2, June 1991". The brief says GPL-2.0-or-later; the COPYING text alone does not say "or later" (per-file notices not checked: UNCONFIRMED). GitHub reports no SPDX licence for the repo.
- Consequence: do not copy VICE code into the emulator. Use it as a behavioural oracle: run it, compare exit codes, traces and screenshots, and read it for understanding only.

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
