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

## VIC-II registers after the start

Read 2026-12-13. Commodore's KERNAL 901227-03 from two listings of Michael Steil's c64ref, https://github.com/mist64/c64ref, at commit `d9e288a9024d756e3216adc8ad6cba972fcb164e` (2026-12-01): `src/c64disasm/c64disasm_en.txt`, SHA-256 `441ad98bbf0bfe129609e5069c0c9fb62ec4e2f596ca0b08063310178beec616`, whose header says "The ROM is the 901227-03 version ($FF80 = 3)", and `src/c64disasm/c64disasm_insider.txt`, SHA-256 `caad480d2a3af3611cbcc0e6329238db39dfe565ee0d3c8b897e812299d053b6`, whose header says "The bytes and the disassembly are the ROM's (901226-01, 901227-03)". The two give the same bytes at `$ECB9` to `$ECE7`. A dump of KERNAL 901227-03, SHA-1 `1d503e56df85a62fee696e7618dc5b4e781df1bb`, holds the same bytes at its offsets `$0CB9` to `$0CE7` (compared 2026-12-13), which `test/vic/kernal-vic-start.test.ts` checks where `C64_ROMS` names a folder that holds it. The Open ROMs from the bytes of `packages/web/public/roms/open-roms/kernal_generic.rom`, the file `packages/web/assets.lock.json` pins, and from its source at the pinned commit, `src/kernal/init/e5a0.vicii_init.s`, SHA-256 `44987c0f72f765485d2156d4c02359357288ac0af1745826875db310e566cda0`.

- Commodore's KERNAL: the reset at `$FCE2` loads X with `$FF` and stores it to `$D016` at `$FCEF`, then calls `$FF5B` at `$FCFB`, which calls `$E518`, which calls `$E5A0` (`c64disasm_en.txt` lines 8843 to 8854, 9236 and 5369). The loop at `$E5A8`, `a2 2f bd b8 ec 9d ff cf ca d0 f7`, that is `LDX #$2F`, `LDA $ECB8,X`, `STA $CFFF,X`, `DEX` and `BNE` back, copies the 47 bytes at `$ECB9` to `$ECE7` into `$D000` to `$D02E`, from `$D02E` down (lines 5450 to 5455; the bytes, lines 6423 to 6501). The byte for `$D02E` is the one at `$ECE7`, `$4C`: "sprite 7 colour is actually the first character of "LOAD" ($4C)" (line 6498).
- Commodore's source text, which c64ref's `src/c64disasm/c64disasm_cbm.txt` lines up with the same ROM, gives the table's second row as `$1B,0,0,0,0,$08,0,$14,0,0,0,0,0,0,0` (line 1457): `$1B` for `$D011`, 0 for `$D012` and 0 for `$D019`, where the bytes of both listings are `$9B`, `$37` and `$0F`. The table below gives the bytes.
- The listing's other stores to `$D000` to `$D02E` are at `$EB5E` and `$EC58`, to `$D018`, in the routines its comments head "evaluate the SHIFT/CTRL/C= keys" and "check for special character codes", and at `$F892` and `$FC9A`, to `$D011`, in "tape read/write" and "restore everything for STOP".
- The Open ROMs: the reset stores `$28` to `$D016` at `$FCF4` (`a2 28 8e 16 d0`), then calls `$FF84`, `$FF87`, `$FF8A` and `$FF81`; `$FF81` jumps to `$FF5B` (`4c 5b ff`), which calls `$E518` (`20 18 e5`), which calls `$E5A0` (`20 a0 e5`). The bytes at `$E5A0`, `a9 00 a2 2e 9d 00 d0 ca 10 fa a9 1b 8d 11 d0 a9 c8 8d 16 d0 a9 14 8d 18 d0 a9 0f 8d 19 d0 a9 06 8d 20 d0 8d 21 d0 4c 36 f3`, are `LDA #$00`, `LDX #$2E`, `STA $D000,X`, `DEX` and `BPL` back, which write 0 to `$D000` to `$D02E`, then `$1B` to `$D011`, `$C8` to `$D016`, `$14` to `$D018`, `$0F` to `$D019`, `$06` to `$D020` and `$D021`, and `JMP $F336`. The source says "Clear everything - turn off sprites" and "We use a different colour scheme of white text on all blue by default"; its `$06` is `CONFIG_COLOR_BG` (`src/aliases/,aliases_config.s` line 410).
- The Open ROMs' other stores to `$D000` to `$D02E` in `src/kernal`, outside the MEGA65's folders `board_m65` and `screen_m65`, are the reset's above and those of its tape, JiffyDOS, panic and BRK routines, and those to `$D018` where `src/kernal/screen/chrout_screen_gfxtxt.s` and `src/kernal/keyboard/eb48.scnkey_set_keytab.s` switch the character set.

Each column gives the byte the start writes to the register last. What a read returns is as section 3.2 of [vic-ii-bauer.md](vic-ii-bauer.md) says, whose names the second column takes: `$D012` reads the raster counter, bit 7 of `$D011` reads its bit 8, `$D019` reads the latched interrupts, and `$D01E` and `$D01F` cannot be written.

| Register | Function | KERNAL 901227-03 | Open ROMs | Differ |
| --- | --- | --- | --- | --- |
| `$D000` to `$D00F` | X and Y coordinates of sprites 0 to 7 | `$00` | `$00` | no |
| `$D010` | MSBs of sprite X coordinates | `$00` | `$00` | no |
| `$D011` | Control register 1 | `$9B` | `$1B` | yes |
| `$D012` | Raster counter (write: compare value) | `$37` | `$00` | yes |
| `$D013` | Light pen X | `$00` | `$00` | no |
| `$D014` | Light pen Y | `$00` | `$00` | no |
| `$D015` | Sprite enabled | `$00` | `$00` | no |
| `$D016` | Control register 2 | `$08` | `$C8` | yes |
| `$D017` | Sprite Y expansion | `$00` | `$00` | no |
| `$D018` | Memory pointers | `$14` | `$14` | no |
| `$D019` | Interrupt register (latch) | `$0F` | `$0F` | no |
| `$D01A` | Interrupt enabled | `$00` | `$00` | no |
| `$D01B` to `$D01D` | Sprite data priority, multicolor and X expansion | `$00` | `$00` | no |
| `$D01E` to `$D01F` | Sprite-sprite and sprite-data collision | `$00` | `$00` | no |
| `$D020` | Border color | `$0E` | `$06` | yes |
| `$D021` | Background color 0 | `$06` | `$06` | no |
| `$D022` | Background color 1 | `$01` | `$00` | yes |
| `$D023` | Background color 2 | `$02` | `$00` | yes |
| `$D024` | Background color 3 | `$03` | `$00` | yes |
| `$D025` | Sprite multicolor 0 | `$04` | `$00` | yes |
| `$D026` | Sprite multicolor 1 | `$00` | `$00` | no |
| `$D027` to `$D02D` | Colors of sprites 0 to 6 | `$01` to `$07`, in order | `$00` | yes |
| `$D02E` | Color of sprite 7 | `$4C` | `$00` | yes |

A comparison of the core's run on the Open ROMs with a reference made on Commodore's ROMs, such as VICE's screenshots, adjusts for each register marked "yes" that the program reads without writing it first, as the local run of modesplit's whole screen wrote `$D022` as 1 after the start for ECM's background colour 1 ([vice-testprogs.md](vice-testprogs.md), "VICII/split-tests/modesplit").

## Where a program sees the Open ROMs differ

Read on 2026-12-14: the Open ROMs' `kernal_generic.rom` and `basic_generic.rom` as `packages/web/assets.lock.json` pins them, Commodore's KERNAL 901227-03 in the c64ref disassembly that section "VIC-II registers after the start" names, and the programs of VICE's `VICII/` folder at the pin of [vice-testprogs.md](vice-testprogs.md), run on 2026-12-14 in a Linux container with the harness of `test/vice/` (section "The VIC-II programs" there).

- The IRQ entry. Commodore's KERNAL enters an IRQ at `$FF48` (`c64disasm_en.txt` lines 9223 to 9233): `PHA`, `TXA`, `PHA`, `TYA`, `PHA`, `TSX`, `LDA $0104,X`, `AND #$10`, `BEQ $FF58` and `JMP ($0314)`, 29 cycles from `$FF48` to the handler for an IRQ. The Open ROMs' vector at `$FFFE` holds `$EA53`, whose bytes `48 8A 48 98 48 D8 BA BD 04 01 29 10 D0 0B AD 15 03 F0 03 6C 14 03` add a `CLD` after the pushes, branch past the IRQ's path with `BNE`, and read `$0315` with `LDA` and `BEQ` before `JMP ($0314)`: 36 cycles, 7 more. A program that steadies the raster with interrupts through `$0314` runs 7 cycles later on the Open ROMs: `den01-49-0.prg` and `den01-49-1.prg` of `VICII/dentest` show idle data on lines where their references show text. Written over the Open ROMs' bytes from `$EA53`, Commodore's 19 bytes from `$FF48` give the same timing.
- `$FEBC`. Commodore's KERNAL ends its NMI handler there with `PLA`, `TAY`, `PLA`, `TAX`, `PLA` and `RTI` (`c64disasm_en.txt` lines 9137 to 9142), and programs jump there to leave an interrupt. The Open ROMs hold other code there, `02 E6 C4 60`, and `$02` jams the CPU: `VICII/spritey/spritey.prg` and `VICII/frodotests/text26.prg` jam on the Open ROMs.
- `SYS(2080)`. The BASIC lines of `vicii_reg_timing.prg`, `vicii_reg_timing-a5.prg` and `vicii_reg_timing-ff.prg` of `VICII/vicii_timing`, line 2014, and of `VICII/spritevssprite/spritevssprite.prg`, line 2019, start with `SYS(2080)`. The Open ROMs' BASIC stops them with `?SYNTAX ERROR IN 2014` and `?SYNTAX ERROR IN 2019`; VICE's references of the three `vicii_reg_timing` programs show them running. Written as `SYS 2080`, the line of `spritevssprite.prg` runs on the Open ROMs, as `test/vice/open-roms-spritevssprite.test.ts` runs it on every push.

## Repo layout

`3rdparty/ assets/ bin/ doc/ src/ strings/ testsuite/ tools/`, `CONFIG.md`, `STATUS.md`, `CREDITS.md`, `CONTRIBUTORS.md`, `Makefile`. The toolchain for building the ROMs was not checked (see `doc/Development.md`): UNCONFIRMED.
