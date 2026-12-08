# MEGA65 Open ROMs (free KERNAL / BASIC / character ROM)

## Sources

- https://github.com/MEGA65/open-roms

## Pinned version

- No tags and no GitHub Releases (the API returned zero of each). Pin by commit: HEAD `ad178dbe4d48cd6a317737a8e0e7e662f7e33d32` (2026-05-16). C64 Tank Wars ADR-1008 independently records "release DEV.210823.FC.1, unchanged at commit `ad178dbe` of 2026-05-16" and vendors `bin/kernal_generic.rom`, `bin/basic_generic.rom`, `bin/chargen_openroms.rom`.

## Licence

GitHub SPDX `NOASSERTION`. `LICENSE` (verbatim): "Copyright Paul Gardner-Stephen, 2019. Copyright Roman Standzikowski (FeralChild64), 2019-2021. This program is free software ... GNU Lesser General Public License ... either version 3 of the License, or (at your option) any later version." -> LGPL-3.0-or-later. Also: "Some BASIC files (noted in the specific files) are subject to this license and copyright: MIT License, Copyright (c) Microsoft Corporation." `COPYING` and `COPYING.LESSER` are in the repo. Shipping the ROM binaries with the emulator is possible under LGPL terms; include the licence texts and a source pointer (C64 Tank Wars does this).

## What the emulator uses it for

The default redistributable ROM set, so the emulator boots with no Commodore ROMs; Commodore ROMs stay user-supplied.

## Prebuilt binaries (`bin/`, sizes in bytes from the contents API)

`basic_generic.rom` 8192; `kernal_generic.rom` 8192; `chargen_openroms.rom` 4096; `chargen_pxlfont_2.3.rom` 4096; `basic_generic_crt.rom` 8192; `kernal_generic_crt.rom` 8192; `extrom_generic_crt.crt` 32896; `basic_ultimate64.rom` 8192; `kernal_ultimate64.rom` 8192; `mega65.rom` 131072; `mega65_orfont.rom` 131072; `README.md`. There is no 1541 drive ROM (C64 Tank Wars' ADR-1008 says the same).

`bin/README.md` rules (verbatim): "Don't mix ROMs for different platforms - use generic BASIC with generic KERNAL ..."; "Don't mix these ROMs with any other ROMs; exceptions: kernal_hybrid*.rom ... these hybrid ROMs cannot be distributed due to legal/copyright reasons"; "Don't mix ROMs from different builds/versions (again, CHARGEN is an exception)"; "The generic ROM set should be compatible with any C64-compatible machine". Use the generic set.

## Which C64 programs it can run

`STATUS.md`, missing features (verbatim): "most BASIC commands", "BASIC integer/float variables/arrays (strings work now, with the exception of undefined arrays)", "BASIC expression handling (again, strings should work now)", "RS-232 support", "NMI handling is incomplete"; not planned: "full tape support - VERIFY, SAVE, sequential files". Extras beyond Commodore's ROMs: improved keyboard scanning, JiffyDOS/DolphinDOS protocols, DOS wedge, BASIC extensions, "uses RAM under ROM and I/O: 51199 bytes free".

Practical consequence, measured in C64 Tank Wars ADR-1008 (VICE 3.10 x64sc, 2026-12-05):
- Machine-code programs that use the KERNAL for keyboard (`GETIN`) and interrupts run: the assembly Tank Wars played to a win on PAL and NTSC.
- BASIC programs fail: Open ROMs' BASIC "stops at once with `?NOT IMPLEMENTED ERROR IN 30`" because `FOR`, `NEXT`, `DATA`, `READ`, `GOSUB`, `RETURN`, `ON`, `DEF`, `GET`, `INPUT`, `OPEN`, `CLOSE` go to an unimplemented-command stub.
- Disk loading needs a 1541 ROM, which Open ROMs does not provide.
- VirtualC64's headless runner boots Open ROMs (`installOpenRoms()`), so it is a ready second oracle for machine-code tests.

`testsuite/` has `testdisk.d64`, `testtape-*.tap`, `program_traces/` and `unit/`. Their contents were not read: UNCONFIRMED.

## How the KERNAL starts a cartridge

Read from `packages/web/public/roms/open-roms/kernal_generic.rom` (the KERNAL's 8192 bytes, `$E000` to `$FFFF`; fetched, not committed), and checked against the bytes at `$FCE2`, `$F924`, `$F7B7` and `$FFFA`:

- The vectors at `$FFFA`: `81 f2` (NMI, `$F281`), `e2 fc` (reset, `$FCE2`) and `53 ea` (IRQ, `$EA53`).
- The reset routine at `$FCE2`: `78 d8 a9 00 8d 19 03 a2 ff 9a 20 24 f9 d0 03 6c 00 80`, that is `SEI`, `CLD`, `LDA #$00`, `STA $0319`, `LDX #$FF`, `TXS`, `JSR $F924`, `BNE $FCF4` and `JMP ($8000)`.
- The check at `$F924`: `a2 05 bd 03 80 dd b6 f7 d0 03 ca d0 f5 60`, that is `LDX #$05`, `LDA $8003,X`, `CMP $F7B6,X`, `BNE` out of the loop, `DEX`, `BNE` back and `RTS`. It compares `$8004` to `$8008` with the five bytes at `$F7B7`, `c3 c2 cd 38 30` ("CBM80", the first three bytes with bit 7 set), and returns with Z set when they are equal.
- What follows: with `CBM80` at `$8004` the check returns with Z set, the `BNE` is not taken and the routine jumps through `($8000)`. A start state that injects a cartridge image at `$8000` therefore starts the cartridge's code at the address in its first two bytes, in cycle 111 after the read of `$FFFC` (cycle 0 of the trace, `test/trace/c64-jam.start.json` with the cold-start vector `$8009`).

## Repo layout

`3rdparty/ assets/ bin/ doc/ src/ strings/ testsuite/ tools/`, `CONFIG.md`, `STATUS.md`, `CREDITS.md`, `CONTRIBUTORS.md`, `Makefile`. The toolchain for building the ROMs was not checked (see `doc/Development.md`): UNCONFIRMED.
