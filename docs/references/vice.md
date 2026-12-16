# VICE (reference emulator and test-program source)

## Sources

- Official git mirror of the SVN trunk: https://github.com/VICE-Team/svn-mirror ("The official git mirror of the official VICE subversion trunk."). Sources are under `vice/`.
- Upstream SVN: `https://svn.code.sf.net/p/vice-emu/code/` (named in `svn-instructions.txt`, at the mirror's root beside `vice/`).
- Test programs: SVN `testprogs/` (browse https://sourceforge.net/p/vice-emu/code/HEAD/tree/testprogs/). Git mirror of that directory: https://github.com/libsidplayfp/VICE-testprogs (description "mirror of VICE testprogs"; GitHub reports no licence; mirror HEAD `e7aa2aab2e5ac4208fcd53acd4bb237902149e4f`, 2026-10-27).

## Pinned version

- Release tag `3.10.0` in the mirror -> commit `4d283a2e7dd59b7e378524878e81ecc7826b700c`. It is SVN trunk r45923, committed 2025-12-24 ("if nothing goes wrong, this is the 3.10.0 release"). The `vice/README` header reads "VICE 3.10 Dez 2025".
- The source paths below were first read at mirror commit `f29db75f4810308875cfe4b37351b03ac30c949d` (tag `r46514`, SVN r46514, 2026-12-06), which is newer than 3.10.0; the mirror's `main` HEAD then was `72b2ec50a890083ab94f228015bf18904d01298d`. On 2026-12-08 every path in "Source file map" and every file "Command line used for headless testing" quotes was re-checked in the tree of the `3.10.0` tag: all are there except `sid/residfp.cc`, which SVN r46094 added on 2026-05-07, after the tag. The `testprogs/` listing below stays at r46514: `testprogs` is a separate SVN module, and the mirror's tag holds only `vice/`, `.github/` and `svn-instructions.txt`.
- The mirror has no GitHub Releases; its tags are `3.x.0` release tags plus one `rNNNNN` tag per SVN revision.
- `core/ciacore.c`, which the CIA's serial register follows, is pinned at tag `r46514`, commit `f29db75f4810308875cfe4b37351b03ac30c949d`, as [cia-6526.md](cia-6526.md) says under "Serial port (SDR)". On 2026-12-12 the file had the same SHA-256, `54964dc36e72fc893a778edae4e39b9a4e9271e992cc60230a4090d0488b9c29`, at tag `r46522` and on the mirror's `main` at commit `24875d3bab6a6d610ccc38d82214e2718cd29ede` (2026-12-09); at `3.10.0` it differs in its serial port.

## Licence

- `vice/COPYING` is the GNU GPL, "Version 2, June 1991", and does not itself say "or later"; GitHub reports no SPDX licence for the repo. Each source file's own header decides: the audit under "Licence clause per file (tag 3.10.0)" below found "either version 2 of the License, or (at your option) any later version" in all 526 files it read.
- `vice/README`, at the same tag, holds the copyright notice the source headers point to, quoted in full under "Copyright notice in `vice/README`" below. It gives VICE as a whole the same "either version 2 of the License, or (at your option) any later version" clause. It does not replace the per-file rule: a file's own header still decides, as [ADR-1009](../decisions/1009-upstream-code-is-placed-by-the-licence-of-each-file.md) says.
- Consequence: a file the audit covers may be ported into the emulator, under the per-file rule of [ADR-1009](../decisions/1009-upstream-code-is-placed-by-the-licence-of-each-file.md) as [ADR-1019](../decisions/1019-the-audit-of-vices-source-headers-meets-the-per-file-licence-check.md) applies it; a file outside the audit has its header read first, and a file without the clause is never ported. VICE is also run as an oracle and read for understanding, as the next section says.

## Copyright notice in `vice/README`

Read on 2026-12-07 from `https://raw.githubusercontent.com/VICE-Team/svn-mirror/4d283a2e7dd59b7e378524878e81ecc7826b700c/vice/README`, at tag `3.10.0`: 277 lines, 9,819 bytes, SHA-256 `0e3cda6c5fddb2a8a945bac5907f581a01dc990b8c9d2a0e331518aad7c60995`. Its section "Copyright notice", from the first line below its heading to the end of the file:

```text
 VICE, the Versatile Commodore Emulator

    Core Team Members:
    1999-2025 Pottendo
    2005-2025 Marco van den Heuvel
    2007-2025 Fabrizio Gennari
    2009-2025 Groepaz
    2009-2025 Errol Smith
    2009-2025 Ingo Korb
    2010-2025 Olaf Seibert
    2011-2025 Marcus Sutton
    2011-2025 Kajtar Zsolt
    2016-2025 AreaScout
    2016-2025 Bas Wassink
    2017-2025 Michael C. Martin
    2018-2025 Christopher Phillips
    2019-2025 David Hogan
    2020-2025 Empathic Qubit
    2020-2025 Roberto Muscedere
    2021-2025 June Tate-Gans
    2021-2025 Pablo Roldan

    Inactive/Ex Team Members:
    2011-2016 Stefan Haubenthal
    2015-2016 BSzili
    1999-2016 Andreas Matthies
    2007-2015 Daniel Kahlin
    2012-2014 Benjamin 'BeRo' Rosseaux
    2011-2014 Ulrich Schulz
    2011-2014 Thomas Giesel
    2008-2014 Antti S. Lankila
    2006-2014 Christian Vogelgsang
    1998-2014 Dag Lem
    2000-2011 Spiro Trikaliotis
    2007-2011 Hannu Nuotio
    1998-2010 Andreas Boose
    1998-2010 Tibor Biczo
    2007-2010 M. Kiesel
    1999-2007 Andreas Dehmel
    2003-2005 David Hansel
    2000-2004 Markus Brenner
    1999-2004 Thomas Bretz
    1997-2001 Daniel Sladic
    1996-2001 Andre Fachat
    1996-1999 Ettore Perazzoli
    1993-1994, 1997-1999 Teemu Rantanen
    1993-1996 Jouko Valta
    1993-1994 Jarkko Sonninen

    Translation Team Members:
    2009-2017 Mikkel Holm Olsen
    2000-2017 Pottendo
    2011-2017 Manuel Antonio Rodriguez Bas
    2004-2017 Paul Dube
    2006-2017 Czirkos Zoltan
    2006-2017 Karai Csaba
    2001-2017 Andrea Musuruane
    2011-2016 Jesse Lee
    2005-2017 Marco van den Heuvel
    2011-2017 Jarek Sobolewski
    2010-2017 Michael Litvinov
    2000-2017 Peter Krefting
    2008-2017 Emir Akaydin

  This program is free software; you can redistribute it and/or
  modify it under the terms of the GNU General Public License as
  published by the Free Software Foundation; either version 2 of the
  License, or (at your option) any later version.

  This program is distributed in the hope that it will be useful,
  but WITHOUT ANY WARRANTY; without even the implied warranty of
  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
  GNU General Public License for more details.

  You should have received a copy of the GNU General Public License
  along with this program; if not, write to the Free Software
  Foundation, Inc., 59 Temple Place, Suite 330, Boston, MA
  02111-1307  USA

 The ROM files in the `C128', `C64', `CBM-II', `DRIVES', `PET', `PLUS4'
 `PRINTER' and `VIC20' directories are Copyright C by Commodore
 Business Machines.

 The ROM files in the `C64DTV` directory are Copyright C by Commodore
 Business Machines, as well as Mammoth Toys, a division of nsi ltd.,
 Digital Concepts DC studios inc., Ironstone Partners ltd., and
 Toy:Lobster company ltd.
```

- It names 56 people with their years: 18 core team members, 25 inactive or former team members and 13 translation team members. Pottendo and Marco van den Heuvel appear in two of the lists.
- Its licence paragraph is the clause the audited headers carry, "either version 2 of the License, or (at your option) any later version", with the same 59 Temple Place address. It names no exception.
- Its last two paragraphs give the ROM files of the `C128`, `C64`, `CBM-II`, `DRIVES`, `PET`, `PLUS4`, `PRINTER` and `VIC20` directories to Commodore Business Machines, and those of `C64DTV` also to the companies they list. The project commits, ships and downloads none of them ([ADR-1011](../decisions/1011-commodores-roms-come-from-the-user-a-local-folder-or-ci-secrets.md)).

## What the emulator uses it for

1. Oracle: run the same test PRG in `x64sc` (the cycle-exact C64 build) and in our emulator; compare exit code and screenshot.
2. Source of the test programs (the testbench) used as the conformance suite.
3. Cross-check for CPU, VIC-II, CIA, VIA and 1541 timing.

## Source file map (paths under `vice/src/`, confirmed to exist at tag 3.10.0)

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
| SID wrappers | `sid/sid.c`, `sid/resid.cc`, `sid/resid-dtv.cc`, `sid/fastsid.c`, `sid/sid-resources.c`; engines in `resid/` and (DTV) `resid-dtv/`. The reSIDfp wrapper `sid/residfp.cc` is not in 3.10.0: SVN r46094 added it on 2026-05-07 |
| Tape | `tape/` (`tape.c`, `tap.c`, `t64.c`, `tapeimage.c`), `datasette/`, `tapeport/`, `c64/c64datasette.c` |
| Debug cartridge | `c64/cart/debugcart.c`, `c64/cart/debugcart.h`; VSID variant `c64/vsid-debugcart.c` |
| Command line | `initcmdline.c`, `machine.c` (exit-screenshot resource and option), `main.c`, `vsync.c` (warp option), `sound.c` (sound option) |

## Command line used for headless testing (from source)

Read 2026-12-08 at tag `3.10.0`, from `https://raw.githubusercontent.com/VICE-Team/svn-mirror/4d283a2e7dd59b7e378524878e81ecc7826b700c/vice/src/<file>`; each quote below is the file's text there, and line numbers are of the files at that tag. SHA-256: `initcmdline.c` (627 lines) `fd76e145f2c2dc57027816d40be915829529f263c619b9f5090987e124010d2c`, `c64/cart/debugcart.c` (156) `6ab1631d5aaf7087cc864ec91b5ba269580e73e01520866553f3ff31a86830eb`, `machine.c` (579) `a7085b5d7ca432a8b9a40039ede5d64709fa8e86209e25bdcdbe699fde0f85ca`, `main.c` (552) `cfed5b5147971600775ed87891fe527bdef5fc86be080c3267eec4b326c860db`, `vsync.c` (716) `838475b447203960b964a08a14432111d8e5bd00d53a045cf759f3afd6265e01`, `sound.c` (1,937) `cdb42660b9d0c1e4b44e99734fc36628f10a3ddfa2a732618790ac8bc75cf426`. In `initcmdline.c`, the `-limitcycles` entry is at lines 417 to 419 and its handler at 279 to 288; in `c64/cart/debugcart.c`, the options are at lines 141 to 146, the device's range at 53 to 54 and the store handler's two lines at 77 to 78.

`initcmdline.c`:

> `{ "-limitcycles", CALL_FUNCTION, CMDLINE_ATTRIB_NEED_ARGS, cmdline_limitcycles, ... "<value>", "Specify number of cycles to run before quitting with an error." }`

The handler parses `strtoull(param, NULL, 0)` into `maincpu_clk_limit` and rejects values above `CLOCK_MAX`.

`c64/cart/debugcart.c`:

> `{ "-debugcart", SET_RESOURCE, ..., "DebugCartEnable", (resource_value_t)1, NULL, "Enable Debug cartridge" }` (and `+debugcart` to disable)

The device is an I/O source at "`0xd7ff, 0xd7ff`", write-only ("read is never valid, device is write only"). Its store handler:

> `fprintf(stdout, "DBGCART: exit(%d) cycles elapsed: %"PRIu64"\n", n, maincpu_clk); archdep_vice_exit(n);`

So VICE prints `DBGCART: exit(<value>) cycles elapsed: <N>` and exits with the written byte.

`machine.c` keeps a string resource `ExitScreenshotName` and, on exit, calls `screenshot_save("PNG", ExitScreenshotName, canvas)` (line 332; a FIXME on line 331 notes the format is always PNG). Its option, in `cmdline_options[]`, lines 556 to 558:

> `{ "-exitscreenshot", SET_RESOURCE, CMDLINE_ATTRIB_NEED_ARGS, NULL, NULL, "ExitScreenshotName", NULL, "<Name>", "Set name of screenshot to save when emulator exits." }`

x128's table, `cmdline_options_c128[]`, also has `-exitscreenshotvicii`, which sets `ExitScreenshotName1` (lines 545 to 547). Comments in `initcmdline.c` (line 310) and `main.c` (line 270) say "video_disabled_mode = 1; Breaks exitscreenshot", and the testbench TODO says "crash when using -exitscreenshot with -console".

The other options a headless run may use, at the tag: `-autostart <Name>`, `"Attach and autostart tape/disk image <name>"` (`initcmdline.c` lines 441 to 443); `-warp`, `"Initially enable warp mode"` (`vsync.c` lines 238 to 240); `+sound`, which sets the resource `Sound` to 0, `"Disable sound playback"` (`sound.c` lines 774 to 776); `-console`, `"Console mode (for music playback)"` (`initcmdline.c` lines 421 to 423).

A headless build of the tag ran x64sc on 2026-12-16, in a planning session's Docker container of `ubuntu:24.04` (Ubuntu 24.04.5 LTS, GCC 13.3.0, on an Intel Core i7-10700K), with Commodore's ROMs from the folder `C64_ROMS` names: it ran `VICII/spritefetchbug/test-136-2a.prg` as `testbench/c64-testlist.in` at the pin of [vice-testprogs.md](vice-testprogs.md) lists it, on its line 1111 with `vicii-pal,vicii-old` and on its line 1112 with `vicii-pal,vicii-new`, and each run wrote its screenshot and ended with the program's write of `$00` to `$D7FF`, exit code 0. [vice-testprogs.md](vice-testprogs.md), "`VICII/spritefetchbug`", gives what the screenshots show. The build and the run, as made:

- Source: `git clone --filter=blob:none --no-checkout --depth 1 --branch 3.10.0 https://github.com/VICE-Team/svn-mirror.git` checks out no file; then `git sparse-checkout set --no-cone '/*' '!*.bin' '!/vice/data/C128/kernalfi' '!/vice/data/C128/kernalfr' '!/vice/data/C128/kernalit' '!/vice/data/C128/kernalno' '!/vice/data/PET/chargen.de' '!/vice/data/SCPU64/scpu64'` and `git checkout` check out commit `4d283a2e7dd59b7e378524878e81ecc7826b700c` without the tree's ROM images, every `.bin` file, 105 of them under `vice/data/`, and the six files the other patterns name, whose contents the partial clone never fetches, as [ADR-1011](../decisions/1011-commodores-roms-come-from-the-user-a-local-folder-or-ci-secrets.md)'s first decision asks.
- Packages: `apt-get install --no-install-recommends build-essential autoconf automake git ca-certificates flex bison xa65 dos2unix libpng-dev pkg-config texinfo file`.
- Build, in `vice/`: `./autogen.sh`, then `./configure --enable-headlessui --disable-html-docs --without-pulse --without-alsa --disable-realdevice --disable-hardsid --without-libcurl`, which stops without `--without-libcurl` with "libcurl support requested, but libcurl was not found", then `make -j16`, which builds `src/x64sc`, whose `--version` prints `x64sc (VICE 3.10)`, and then stops in `data/C64` with "No rule to make target 'basic-901226-01.bin'", an image the checkout leaves out.
- ROMs: `/usr/local/share/vice`, the system file directory x64sc's log names, is a link to `vice/data`, and the four images of the folder `C64_ROMS` names are copied into `~/.local/share/vice`, the first folder of its search path, under the names x64sc loads: `C64/kernal-901227-03.bin`, `C64/basic-901226-01.bin`, `C64/chargen-901225-01.bin` and `DRIVES/dos1541-325302-01+901229-05.bin`.
- Command line: `x64sc +logcolorize`, then the options of `testbench/x64sc-hooks.sh` at the pin, its lines 2 to 31 and 38, `-default -model c64c -VICIIfilter 0 -VICIIextpal -VICIIpalette pepto-pal.vpl -VICIIextpal -VICIIsaturation 1000 -VICIIbrightness 1000 -VICIIcontrast 1000 -VICIIgamma 1000 -VICIItint 1000 -warp -debugcart -jamaction 1 -drive8extend 0 +easyflashcrtwrite -console`, then `-drive8type 1541`, then the line's options as the hooks give them, `-pal -VICIImodel 6569` or `-pal -VICIImodel 8565`, and last, as `x64sc_run_screenshot` adds them (line 296), `-limitcycles 10000000 -exitscreenshot <file>.png test-136-2a.prg`. The program, the last argument, autostarts without `-autostart`: x64sc loads it through a disk image it makes, as its log says ("Loading PRG file ... with autostart disk image").
- `+logcolorize`, first: `log.c` at the tag (907 lines, SHA-256 `c866ba55a5d85d712d836490e13663de81ceb8e252a109c67b06c3ca7f86aaa4`) sets `LogColorize` to 1 by default (line 102), makes the text without colours only where it logs to a file or `LogColorize` is 0 (lines 746 to 749), and prints that text where the standard logger is not a terminal (lines 762 to 765), so `log_archdep` passes a null pointer to `strlen` (line 615). Without `+logcolorize` x64sc ended with SIGSEGV, exit code 139, at its first log line (`vice_banner`, `main.c` line 141) whenever its output was not a terminal: written to a file, as `x64sc_run_screenshot` writes it to `/dev/null` (line 296), or to the container's output without a terminal. Under a pseudo-terminal of `script` it went past that line.
- `-drive8type 1541`: drive 8 is a 1541-II by default (`c64/c64drive.c` line 43, SHA-256 `06600fe1d5f0fef72912b481629356506b029f1400875299a873360ad0b10076`), whose ROM, `dos1541ii-251968-03.bin`, is none of the four images ADR-1011 names. Without the option x64sc logged "1541-II ROM image not found", and its autostart stopped with "No idea what disk image format to use" (`autostart-prg.c` line 256, SHA-256 `9c6b5ecb6add23a02d5aa62dc039dce86c02285c0040273e78f81ce5db25221d`) and "Failed to autostart", exit code 1, before the program ran.
- `-console`: with it each run wrote its screenshot, so the crash that the FIXME of `x64sc-hooks.sh` (lines 34 and 35) warns of, "the emulators may crash when making screenshots when emu was started with -console", did not happen in the headless build. `+sound` was not given.

A second headless build of the tag ran x64sc on 2026-12-16, in a planning session's Linux container (Ubuntu 24.04.5 LTS, GCC 13.3.0, 4 cores of an Intel Xeon at 2.10 GHz), which holds none of Commodore's ROMs: it ran `VICII/vicii_timing/vicii_reg_timing.prg`, `-a5.prg` and `-ff.prg`, `VICII/vsp-tester/vsp-tester.prg` and `VICII/spritevssprite/spritevssprite.prg` on the Open ROMs ([open-roms.md](open-roms.md)), as a 6569 and as an 8565, which covers the chip models of their lines of `testbench/c64-testlist.in` at the pin of [vice-testprogs.md](vice-testprogs.md), and each run ended with the program's write to `$D7FF`. [vice-vicii-captures.md](vice-vicii-captures.md), "The 45 pixels of vicii_reg_timing", and [vice-testprogs.md](vice-testprogs.md), "`VICII/vsp-tester`" and "`VICII/spritevssprite`", give what the runs show. The build and the run differ from the ones above in these points:

- Build: the source, the packages and the build above, with `make -j4`; `flex`, `xa65`, `dos2unix`, `texinfo` and `file` were installed with `apt-get install --no-install-recommends`, and the container held the other packages. `src/x64sc --version` prints `x64sc (VICE 3.10)`, and `/usr/local/share/vice` is a link to `vice/data`, from which x64sc loads `C64/pepto-pal.vpl`.
- ROMs: the Open ROMs that `node tools/fetch-assets.mjs` fetches into `packages/web/public/roms/open-roms/` ([ADR-1012](../decisions/1012-the-site-offers-the-mega65-open-roms-as-a-free-rom-profile.md)), given by `-kernal <folder>/kernal_generic.rom -basic <folder>/basic_generic.rom -chargen <folder>/chargen_openroms.rom`. x64sc logs "Unknown Kernal image" and "Unknown Basic image" and runs them.
- `-autostartprgmode 1` in place of `-drive8type 1541`: the Open ROMs have no drive ROM, and with x64sc's autostart of a PRG through a disk image the run logged "No idea what disk image format to use" and "Failed to autostart", exit code 1, before the program ran. Mode 1 of `-autostartprgmode`, "Set autostart mode for PRG files (0: VirtualFS, 1: Inject, 2: Disk image)" (`autostart.c` lines 533 to 535; 2,274 lines, SHA-256 `ba20012085d953b9e81aeb9e9eafab0bdb4a88123d7776fe1937c479d0caf716`), writes the program into RAM and runs it without a drive, as its log says ("Injecting program data at $0801").
- `SYS 2080`: the BASIC lines of the three `vicii_reg_timing` programs and of `spritevssprite.prg` start with `SYS(2080)`, which the Open ROMs' BASIC stops with `?SYNTAX ERROR` ([open-roms.md](open-roms.md#where-a-program-sees-the-open-roms-differ)); `spritevssprite.prg`, run as it is, ran to its `-limitcycles` and exited with code 1. Each of the four ran from a copy whose bytes 6 to 12, `9e 28 32 30 38 30 29`, are `9e 20 32 30 38 30 20`, as `test/vice/open-roms-vicii-timing.test.ts` writes them: SHA-256 `4d7fe783fb2d0f57691761e9d1cad7fa43a5171a75960f991b6cf983767d04db` for `vicii_reg_timing.prg`, `4818f6abc1a724ada7b0d7c39bebec1501e27db7a8f9f58852a9686c410e3b70` for `-a5.prg`, `300b0b564f7fbedf2863c254ce1f9808c1ebac53d292756e897ecd729c5f69ae` for `-ff.prg` and `9d0842f1d70eab90328fd3d881ef8888893f9d71e5e1692321fa56d67b65f84e` for `spritevssprite.prg`. `vsp-tester.prg`, whose line is `SYS 2186`, ran as it is.
- Command line: `x64sc +logcolorize`, the options of `testbench/x64sc-hooks.sh` as above, the three ROM options, `-autostartprgmode 1`, then `-pal -VICIImodel 6569` or `-pal -VICIImodel 8565`, and last `-limitcycles <N> -exitscreenshot <file>.png <program>`, with the timeout of the program's line of the list as `<N>`: 35,000,000 for the three `vicii_reg_timing` programs, 15,000,000 for `vsp-tester.prg` and 32,000,000 for `spritevssprite.prg`.
- Screen memory: for `vsp-tester.prg` and `spritevssprite.prg`, which leave their result on the screen, `-moncommands <file>` with the two lines `break exec <address>` and `command 1 "bsave \"<file>\" 0 0400 07e7"` saved the screen's 1,000 bytes at the program's write to `$D7FF`, `STX $D7FF` at `$0A03` in `vsp-tester.prg` and `STA $D7FF` at `$0C25` in `spritevssprite.prg`.
- Cycle counts: x64sc delays an autostart by a random count of cycles, "up to 10 frames", by default (`AutostartDelayRandom`, `autostart.c` lines 419 and 420 and 1534 to 1538), so the count it prints at the write to `$D7FF` differs from one run to the next. A second run of each line wrote the same byte to `$D7FF` and a screenshot equal to the first in every byte.

A third headless build of the tag ran x64sc on {{date}}, in a session's Docker container of `ubuntu:24.04` (Ubuntu 24.04.5 LTS, GCC 13.3.0, on an Intel Core i7-10700K), with Commodore's ROMs from the folder `C64_ROMS` names: it ran the five programs of the second build's runs as they are on Commodore's ROMs, with `-drive8type 1541`, and from the second build's copies on the Open ROMs, each as a 6569 and as an 8565, and each run ended with the program's write to `$D7FF`. [vice-vicii-captures.md](vice-vicii-captures.md), "The 45 pixels of vicii_reg_timing", and [vice-testprogs.md](vice-testprogs.md), "`VICII/vsp-tester`" and "`VICII/spritevssprite`", compare the runs on the two sets of ROMs. The build and the runs, as made:

- Build: `docker build` of a Dockerfile `FROM ubuntu:24.04` that installs the first build's packages with `apt-get install -y --no-install-recommends`, takes the source as the first build does and runs its `./autogen.sh`, `./configure` and `make -j16`, which stops in `data/C64` as it does there after it builds `src/x64sc`. `src/x64sc --version` prints `x64sc (VICE 3.10)`, `/usr/local/share/vice` is a link to `vice/data`, and the checkout holds no `.bin` file.
- ROMs: `docker run` mounts the folder `C64_ROMS` names read-only, with `-v <folder>:/roms:ro`, and `~/.local/share/vice` holds links into it under the names the first build's copies take: `C64/kernal-901227-03.bin` to `kernal.bin`, `C64/basic-901226-01.bin` to `basic.bin`, `C64/chargen-901225-01.bin` to `chargen.bin` and `DRIVES/dos1541-325302-01+901229-05.bin` to `dos1541.bin`, so no image is copied ([ADR-1011](../decisions/1011-commodores-roms-come-from-the-user-a-local-folder-or-ci-secrets.md)). x64sc's log names each of the four links as it loads it.
- Command line on Commodore's ROMs: the first build's, `-drive8type 1541` among them, with the timeout of the program's line as `<N>` of `-limitcycles <N>`, as in the second build's runs, `-moncommands <file>` before `-limitcycles` for `vsp-tester.prg` and `spritevssprite.prg`, and the program as it is, with the SHA-256 that [vice-vicii-captures.md](vice-vicii-captures.md) or [vice-testprogs.md](vice-testprogs.md) gives for it. x64sc loads each through a disk image it makes and the emulated 1541, as its log says ("Loading PRG file ... with autostart disk image").
- Command line on the Open ROMs: the second build's, from its copies, with the SHA-256 hashes it gives, and without a folder `~/.local/share/vice`.
- Screen memory, colour RAM and registers: for `vsp-tester.prg` and `spritevssprite.prg`, `-moncommands <file>` holds three checkpoints at the program's write to `$D7FF`, each a `break exec <address>` line and a `command <n> "bsave \"<file>\" 0 <from> <to>"` line, which save the screen's 1,000 bytes, `0400` to `07e7`, the colour RAM's 1,000, `d800` to `dbe7`, and the VIC-II's 47 registers, `d000` to `d02e`.
- Cycle counts: where the Open ROMs' runs inject the program, these runs load it from the disk image through the emulated 1541, and the counts at the write to `$D7FF` are larger: {{timingCycles}} for the three `vicii_reg_timing` programs, of their lines' 35,000,000; {{vspCycles8565}} for `vsp-tester.prg` as an 8565 and {{vspCycles6569}} as a 6569, of 15,000,000; and {{sspCycles8565}} for `spritevssprite.prg` as an 8565 and {{sspCycles6569}} as a 6569, of 32,000,000.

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
| `core/ciacore.c` at tag `r46514`, commit `f29db75f4810308875cfe4b37351b03ac30c949d` (read 2026-12-12, outside the audit) | 1 | OR_LATER | Andre Fachat; patches by Ettore Perazzoli, Andreas Boose, Alexander Bluhm, Olaf Seibert |

Note on the `resid/*` row: all 36 reSID and reSID-DTV files read have the Dag Lem copyright line and the OR_LATER clause.

Note on the `r46514` row: the CIA's serial register follows `core/ciacore.c` at another tag than the audit's, so its header was read first, as rule 4 of [ADR-1019](../decisions/1019-the-audit-of-vices-source-headers-meets-the-per-file-licence-check.md) says. Its lines 1 to 29, read on 2026-12-12 from `https://raw.githubusercontent.com/VICE-Team/svn-mirror/f29db75f4810308875cfe4b37351b03ac30c949d/vice/src/core/ciacore.c`:

```text
/*
 * ciacore.c - Template file for MOS6526 (CIA) emulation.
 *
 * Written by
 *  Andre Fachat <fachat@physik.tu-chemnitz.de>
 *
 * Patches and improvements by
 *  Ettore Perazzoli <ettore@comm2000.it>
 *  Andreas Boose <viceteam@t-online.de>
 *  Alexander Bluhm <mam96ehy@studserv.uni-leipzig.de>
 *  Olaf Seibert <rhialto@falu.nl>
 *
 * This file is part of VICE, the Versatile Commodore Emulator.
 * See README for copyright notice.
 *
 *  This program is free software; you can redistribute it and/or modify
 *  it under the terms of the GNU General Public License as published by
 *  the Free Software Foundation; either version 2 of the License, or
 *  (at your option) any later version.
 *
 *  This program is distributed in the hope that it will be useful,
 *  but WITHOUT ANY WARRANTY; without even the implied warranty of
 *  MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
 *  GNU General Public License for more details.
 *
 *  You should have received a copy of the GNU General Public License
 *  along with this program; if not, write to the Free Software
 *  Foundation, Inc., 59 Temple Place, Suite 330, Boston, MA
 *  02111-1307  USA.
```

Note on the counts: the rows add up to 533 files, 7 more than the 526 read, and the VICE-authored rows (every row but `resid/*` and `resid-dtv/*`) to 497, 7 more than the 490 stated. `drive/*` names `rotation.*` among its files, so the `drive/rotation.c` row may count one of them a second time, which leaves 532 and 496. The rest of the difference is not traced: which group counts are high is UNCONFIRMED, and the 526, 490 and 36 totals are the audit's own. The `resid/*` and `resid-dtv/*` rows, 21 and 15, add up to the 36 stated.

The distinct clause texts found in `c64/cart/*` are one: "This program is free software; you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation; either version 2 of the License, or (at your option) any later version." plus the 59 Temple Place address. A few files wrap the lines differently (for example `c64/cart/uc1.c` splits "published by / the Free Software Foundation") but the words are the same.

### Files not OR_LATER or not read

- None found. All 526 files read from the pinned commit were OR_LATER; no "version 2 only", GPL-3 or headerless file was seen in the groups listed.
- UNCONFIRMED: files beyond the first 40 lines are not checked (a licence note lower in a file would be missed); non-source files in these directories (data, ROM images, assembly) were not read; `src/arch/*` and other directories were out of scope. `vice/README`, which the headers point to, is quoted under "Copyright notice in `vice/README`" above: it lists the copyright holders, names no licence exception, and gives the ROM images to Commodore, so these headers do not cover them.
