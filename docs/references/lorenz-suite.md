# Wolfgang Lorenz C64 Emulator Test Suite (v2.15)

Retrieved 2026-12-06 with read-only `gh api`.

## Sources

- Distributed (maintained form) inside the VICE testprogs repository, directory `general/Lorenz-2.15/`.
  - GitHub mirror used here: https://github.com/libsidplayfp/VICE-testprogs (described as "mirror of VICE testprogs"; not an official VICE-Team repository).
  - Official home: the VICE Subversion repository, `testprogs` module: https://sourceforge.net/p/vice-emu/code/HEAD/tree/testprogs/ (the page showed revision r46514; it was not labelled HEAD).
- Original distribution: Lorenz's `Disk1..3.d64` images and sources (`src/org/` in the VICE copy keeps "the original source ... along with the original binaries"). Christer Palm repackaged v2.15 for non-C64 hosts as `testsuite-2.15.tar.gz` (2002; URL not re-fetched: UNCONFIRMED availability); his notes are in `general/Lorenz-2.15/testsuite-stub.txt`.
- The `readme.txt` and `testsuite-stub.txt` quoted below are in that directory.

## Pin

- libsidplayfp/VICE-testprogs, branch `master`, commit `e7aa2aab2e5ac4208fcd53acd4bb237902149e4f` (2026-10-27; commit message carries `git-svn-id: .../testprogs@46309`, i.e. SVN revision 46309).
- Directory `general/Lorenz-2.15/` holds `Disk1.d64`, `Disk2.d64`, `Disk3.d64`, `Disk4.d64`, `Disk3new.d64`, variants for DTV/plus4/c128, `Lorenz.d81`, `Lorenznew.d81`, `readme.txt`, `Makefile`, `refactoring-wip.txt`, `testsuite-stub.txt`, and `src/` (ASCII sources convertible with 64tass, plus `src/org/`).
- The project fetches the programs in `src/`, not the disk images: the set `lorenz` of `test/data.lock.json` holds the
  SHA-256 of each of the 300 programs its harness runs, computed at their first fetch on 2026-12-08. The disk images'
  hashes are not computed.

## Licence

The suite's own header: "C64 Emulator Test Suite - Public Domain, no Copyright" (`readme.txt`); sources carry "this file is part of the C64 Emulator Test Suite. public domain, no copyright" (e.g. `src/start.s`). The VICE testprogs repository as a whole has no repository-level licence file (none found in a full tree listing of the mirror); treat the Lorenz parts as public domain per their headers, and any other testprogs content per its own headers (UNCONFIRMED per file).

## What the emulator uses it for

Compatibility regression suite for the 6510 (all opcodes including undocumented), CPU port, memory banking and CIA behaviour on the whole machine. "Needs about 80 min to complete" on real hardware pace (`readme.txt`).

## Faithful summary

Purpose (quote): "to help C64 emulator authors improve the compatibility; ensure that updated emulators have no new bugs in old code parts". "The suite are a few hundred C64 programs which check the details of the C64 they are running on. The suite runs automated and stops only if it has detected an error."

Caveats from `readme.txt`:

- "While the Test Suite is running, the Datasette should be disconnected."
- Some tests "(irq, imr, nmi, icr01, cia1ta, cia1tb, cia1tab, cia2ta, cia2tb) depend on the type of CIAs in the C64 ("old" or "new") - use the respective programs/disk images." The `*new` disks/images are the new-CIA variants.
- "disable virtual device traps for best results in VICE".
- Tests with unstable undocumented opcodes (ANE, LXA, LAS, SHA, SHX, SHY, SHS) run only in the vertical border; ANE/LXA depend on a temperature-dependent "magic value" and were moved to disk 4 so they run last.
- Tests cover: basic 6510 commands (`start`), all 256 opcodes except the 12 HLT opcodes (02 12 22 32 42 52 62 72 92 B2 D2 F2) across addressing modes, `TRAP1..17` (page/IO boundaries, wrap-around), `BRANCHWRAP`, `MMUFETCH`, `MMU`, `CPUPORT`, `CPUTIMING`, CIA tests, interrupt tests (the full table is in the readme).

### How tests chain

Each test is a PRG whose name is the next test's file name; on success it loads the next one via the KERNAL, which the next BASIC `RUN` starts. In the converted sources: `thisname .null "start"` and `nextname .null "ldab"` ("name of next test, "-" means no more tests"). The loader in `refactoring-wip.txt` shows the sequence: it prints the name, then `lda #0 / sta $0a / sta $b9 / lda #namelen / sta $b7 / lda #<name / sta $bb / lda #>name / sta $bc`, i.e. sets LOAD/VERIFY flag ($0A=0), secondary address ($B9=0), filename length ($B7) and pointer ($BB/$BC), then pops the return address and jumps into the KERNAL LOAD-and-run path. Per Palm's notes, an emulator running it without a real KERNAL traps `$E16F` (Load), `$FFD2` (CHROUT) and `$FFE4` (GETIN returns 3 = STOP) and treats `$8000` / `$A474` as exit.

### Result convention

- Original: the suite "stops only if it has detected an error": a failing test prints its "before/after/right" register display and waits for a key (readme: "Either press STOP or any other key to continue"). Progress is judged on screen; the last test is the "finish"/"nextdisk" programs.
- VICE-modified sources add a machine-readable result: `#SET_EXIT_CODE_FAILURE` on failure and, on success, `lda #0 / sta $d7ff` ("success"), as shown in `refactoring-wip.txt`. Exit codes follow the testbench convention: `$00` success, `$ff` failure, written to the debug register (see `vice-testprogs.md`). The VICE test list lists the suite as `../general/Lorenz-2.15/src/,start.prg,exitcode,30000000` followed by `ldab.prg`, `ldaz.prg`, ... (type `exitcode`, with a timeout of 20,000,000 to 190,000,000 cycles per program; see "The programs in `src/`" below).
- For a standalone emulator harness (Palm's environment), initial state: `$0002=$00`, `$A002=$00`, `$A003=$80`, `$FFFE=$48`, `$FFFF=$FF`, `$01FE=$FF`, `$01FF=$7F`; KERNAL IRQ stub at `$FF48` (PHA/TXA/PHA/TYA/PHA/TSX/LDA $0104,X/AND #$10/BEQ/JMP ($0316)/JMP ($0314)); S=$FD, P=$04, PC=$0801; the first test is loaded as `" start"` (leading space; renamed to `start` in the VICE conversion) and trap17 is where the non-6510 part begins in his bench.

## The programs in `src/`

Read on 2026-12-08 at the pinned commit: `general/Lorenz-2.15/src/` (`common/startup.asm`, `common/target.inc`,
`common/waitkey.asm`, `start.s`, `ldab.s`, `nextdisk.s`, `finish.s` and `Makefile`) and `testbench/c64-testlist.in`.

- Every C64 program `<name>.prg` loads at `$0801` and holds one BASIC line, `2016 SYS02062`: after its load
  address come the bytes `0B 08 E0 07 9E 30 32 30 36 32 00 00 00` (`startup.asm`: the next line's address, the line
  number 2016, the token `$9E` for SYS, and `START`'s address in five decimal digits). `START`, the code, is at
  `$080E`.
- `START` prints the program's name and calls `main`. When `main` returns, it writes `$00` to `$D7FF`
  (`SET_EXIT_CODE_SUCCESS` in `target.inc`) and then runs `loadnext`, which loads the program `nextname` names with
  the KERNAL's LOAD from device 8 (`cbmk_load = $ffd5`) and runs it; a `nextname` of `-` jumps to `$A474` instead.
- A failed check prints what failed, writes `$FF` to `$D7FF` (`SET_EXIT_CODE_FAILURE`, in the program, as in
  `ldab.s`, or in `waitkey.asm`) and waits for a key with GETIN (`$FFE4`); in `waitkey.asm` STOP goes on to
  `loadnext`. `start.s` writes `$FF` and returns from `main`, so `START` writes `$00` after it. Every program
  writes `$D7FF` before its LOAD, and its first write is its result.
- The Makefile's disks for the old CIA, in order: `DISK1PROGS`, 143 programs from `start` to `jmpi`;
  `DISK2PROGS`, 99 from `beqr` to `cputiming`; `DISK3PROGSOLD`, 20 from `irq` to `cia2tb`; and `DISK4PROGS`, 38:
  `aneb`, `lxab`, `trap1ane` to `trap17ane`, `trap1lxa` to `trap17lxa`, `finish` and `template`.
  `DISK3PROGSNEW` holds the new CIA's variants instead: `irqnew`, `nminew`, `cia1tabnew`, `icr01new`, `imrnew`,
  `cia1tanew`, `cia1tbnew`, `cia2tanew` and `cia2tbnew`.
- Disks 1 to 3 end with `nextdisk1` to `nextdisk3` (`nextdisk.s`), each saved on its disk under the name of the
  next disk's first program. It prints "please insert disk" and the next disk's number, waits for a key with GETIN,
  and then loads that name from device 8. `finish` prints "test suite 2.15+ completed"; its `nextname` is `-`.
- VICE's `testbench/c64-testlist.in` runs each program alone, of type `exitcode`, with a timeout of 20,000,000 to
  190,000,000 cycles (`cia1ta`'s), the Disk3 programs with the option `cia-old` and their new variants with
  `cia-new`. It lists no `nextdisk`, `finish` or `template` program, and not `trap16ane`, `trap17ane`,
  `trap16lxa` or `trap17lxa`.
