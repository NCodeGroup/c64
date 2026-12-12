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

- Build a headless runner: write to `$D7FF` ends the run with that exit code; a cycle limit guards hangs; a screenshot at exit is compared with `references/<test>.png` after palette mapping (VICE reference screenshots use the Pepto PAL palette; see `palettes.md`).
- Many tests need specific chip models (old/new CIA, 6581/8580, VIC-II revision, PAL/NTSC): the runner must be able to select the model per test from the options column.
- Assembling tests from source needs `acme` (some use 64tass, e.g. the Lorenz sources); prebuilt `.prg` files are committed in the repository.
- The set `vice-testprogs` of `test/data.lock.json` pins these programs at the commit above, fetched by `node tools/fetch-test-data.mjs vice-testprogs` and never committed; `VICII/rasterirq/rasterirq_hold.prg` is of type `screenshot` in `testbench/c64-testlist.in`, so it gives a verdict only with pixels ([#6](https://github.com/NCodeGroup/c64/issues/6)); the `interrupts/irqdma` programs are of type `exitcode` and turn sprites on through `$D015`, so they give one only with sprite DMA ([#6](https://github.com/NCodeGroup/c64/issues/6)).

## `VICII/colorfetchbug`

Read 2026-12-08 at the pin: https://raw.githubusercontent.com/libsidplayfp/VICE-testprogs/e7aa2aab2e5ac4208fcd53acd4bb237902149e4f/VICII/colorfetchbug/readme.txt and the folder's file list.

- Files: `main.prg`, `main2.prg`, `main3.prg`, `main4.prg` and `bitmap.prg`, their `.asm` sources, a `Makefile`, `readme.txt` and `references/`. `testbench/c64-testlist.in` lists each `.prg` as type `screenshot`, timeout 7,100,000, option `vicii-pal`.
- "This program creates badlines after cycle 14 on every 4th rasterline, starting with rasterline $30."
- "On real C64s, the colors are mid grey (which is the color stored in $d800 ... $d827), which one would expect since the VIC c-accesses read 12 bits at a time."
- On its timing, counting the first cycle of a line as 0, the readme says that vscroll "is updated in cycle 15 (when first cycle is counted as zero), hence" the badline state "is active in cycle 16", and that it "disables idle mode but display logic recognize it in cycle 17."
- The readme links VICE's bug 1627, https://sourceforge.net/p/vice-emu/bugs/1627/, which this summary did not read.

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
- In that run 39 lines needed sprite DMA, which the core's VIC-II doesn't do yet: the 19 of `interrupts/irqdma/`,
  and `shaabsy2` to `shaabsy5` and `shazpy2` to `shazpy5` of `CPU/sha/`, `shsabsy2` to `shsabsy5` of `CPU/shs/`, and
  `shxy2` to `shxy5` and `shyx2` to `shyx5` of `CPU/shxy/`. Each wrote `$FF`, and a comparison with the oracle from
  the same start first differs where the oracle's VIC-II holds the CPU with BA and ours doesn't.
- `interrupts/irq-ackn-bug/irq-ack-vicii.prg` needs sprites too, which makes 40 lines of `needs sprites`. Its source,
  `interrupts/irq-ackn-bug/irq-ack-vicii.asm` at the pin (354 lines, SHA-256
  `4665225be9e5fac3bd7eab2101ec3189c6461094c0d7224e6e4f2d6161b4e222`), acknowledges an interrupt four ways, a `sta`, an
  `inc`, an `asl` and a `lda` of `$D019` (lines 193 to 211), first for the raster interrupt and then for the
  sprite-sprite collision interrupt, whose reference row is labelled `ss-col` (lines 308 to 320), and `end_of_tests`
  compares each row it wrote with its reference (lines 267 to 295). On the Open ROMs on 2026-12-12 the raster row
  matched; the collision row read `------ ------ ------ @@@@@@` where its reference reads `***-** ****** ****** DDDD@@`,
  since no collision interrupt came: the core's VIC-II has no sprites yet
  ([#6](https://github.com/NCodeGroup/c64/issues/6)). The trace comparison of
  [#94](https://github.com/NCodeGroup/c64/issues/94), from a start state that boots Commodore's ROMs, first differs at
  cycle 2,215,093, where the dummy read of `STA $D7FF,X` at `$D7EE`, in the SID's page, reads `$FF` in ours and `$00`
  in the oracle; the program throws that value away, so its own rows, not that difference, show its first failing check.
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
