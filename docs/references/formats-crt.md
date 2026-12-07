# CRT cartridge image format

Retrieved 2026-12-06.

## Sources

- VICE manual source, section "The CRT cartridge image format": `vice/doc/vice.texi` in https://github.com/VICE-Team/svn-mirror (rendered at https://vice-emu.sourceforge.io/vice_17.html). The manual says: "This chapter is based on CRT.txt (rev1.14) compiled by Peter Schepers, with additional contributions from Per Hakan Sundell, Markus Brenner, Marco Van Den Heuvel, Groepaz."
- Pin: `main`, `vice.texi` last changed in commit `b9fc3cb2a78c2fc8d1470ae10dcfca51989a2025` (2026-12-05). The hardware type list below is the manual's list at that commit (IDs 0 to 87).
- Also relevant: VICE `cartconv` section "cartconv supported cartridge types" in the same file (not extracted).
- Licence: part of the VICE manual (GPL project); format is a community format (CCS64 origin). Cartridge ROM contents have their own copyright.

## What the emulator uses it for

Loading cartridge images; the emulator must at minimum support type 0 (generic 8K/16K/Ultimax) and, by priority, the banking types used by common cartridges (Ocean type 1, Magic Desk, EasyFlash, Action Replay, Final Cartridge III, ...).

## Header (64 bytes, "File header length" default $40)

All multi-byte fields are big-endian ("high/low format").

| Offset | Size | Description |
|---|---|---|
| $0000-$000F | 16 | Signature, padded with spaces: `C64 CARTRIDGE   ` (C64); `C128 CARTRIDGE  `; `CBM2 CARTRIDGE  `; `VIC20 CARTRIDGE `; `PLUS4 CARTRIDGE ` (the last four "added in v2.0") |
| $0010-$0013 | 4 | File header length, counting from offset $0000. Default and minimum `$40` ("Some cartridge images exist which use a value of $00000020, which is wrong") |
| $0014-$0015 | 2 | Cartridge version (high/low): `$0100` original v1.0; `$0101` VICE v1.1 (adds CRT sub type/hardware revision); `$0200` VICE v2.0 (VIC20, PLUS4, C128, CBM2) |
| $0016-$0017 | 2 | Cartridge hardware type (high/low), list below |
| $0018 | 1 | EXROM line status (C64 only) |
| $0019 | 1 | GAME line status (C64 only) |
| $001A | 1 | Hardware revision / subtype (usually 0; added in v1.01) |
| $001B-$001F | 5 | Reserved |
| $0020-$003F | 32 | Cartridge name, uppercase, padded with nulls |
| $0040-... | | CHIP packets |

EXROM/GAME start modes (exrom, game): (0,0) 16k Game; (0,1) 8k Game; (1,0) Ultimax; (1,1) RAM/off. Quote: "Emulators should only use this field with "generic" C64 cartridges (type 0), for all others the startup mode is implied by the type of the cartridge ... a lot of files with wrong values exist "in the wild"."

Worked sample from the manual ("Attack Of The Mutant Camels", 8 KiB generic): header `43 36 34 20 43 41 52 54 52 49 44 47 45 20 20 20 | 00 00 00 40 | 01 00 | 00 00 | 00 | 01 | 00 | 00 00 00 00 00 | "ATTACK OF THE MUTANT CAMELS"` followed by `43 48 49 50 00 00 20 10 00 00 00 00 80 00 20 00` and the ROM data. That is: header length $40, version 1.0, type 0, EXROM 0, GAME 1.

## CHIP packet

| Offset | Size | Description |
|---|---|---|
| $0000-$0003 | 4 | Signature `CHIP` (`43 48 49 50`) |
| $0004-$0007 | 4 | Total packet length (high/low) = ROM image size + $10 |
| $0008-$0009 | 2 | Chip type: 0 ROM, 1 RAM, 2 Flash ROM, 3 EEPROM ("informal only") |
| $000A-$000B | 2 | Bank number (`$0000` normal cartridge); a logical bank number, not a banking register value |
| $000C-$000D | 2 | Starting load address (high/low) |
| $000E-$000F | 2 | ROM image size in bytes (typically `$2000` or `$4000`) |
| $0010-... | | ROM data |

Generic cartridges (type 0): "one or two 8k CHIP packets, one for ROML and one for ROMH. ROML start address is always $8000, ROMH start address is either $a000 or $e000 depending on the GAME/EXROM config." Standard sizes: Normal 8KiB = $8000 (GAME hi, EXROM lo); Normal 16KiB = $8000 + $A000 (both lo); Ultimax 8KiB at $E000 (GAME lo, EXROM hi).

The manual includes the Programmers Reference Guide memory configuration chart for the LHGE (ROML, ROMH, GAME, EXROM) states, with `1111` default (Kernal, BASIC, IO), `0100`/`1100` etc. (the chart is in the source; not copied here).

## Hardware type numbers (C64 section of the manual)

0 generic cartridge; 1 Action Replay; 2 KCS Power Cartridge; 3 Final Cartridge III; 4 Simons' BASIC; 5 Ocean type 1 (note: includes Navy Seals, Robocop 2 & 3, Shadow of the Beast, Toki, Terminator 2 and more); 6 Expert Cartridge; 7 Fun Play, Power Play; 8 Super Games; 9 Atomic Power; 10 Epyx Fastload; 11 Westermann Learning; 12 Rex Utility; 13 Final Cartridge I; 14 Magic Formel; 15 C64 Game System, System 3; 16 Warp Speed; 17 Dinamic (includes Narco Police and more); 18 Zaxxon, Super Zaxxon (SEGA); 19 Magic Desk, Domark, HES Australia; 20 Super Snapshot V5; 21 Comal-80; 22 Structured BASIC; 23 Ross; 24 Dela EP64; 25 Dela EP7x8; 26 Dela EP256; 27 Rex EP256; 28 Mikro Assembler; 29 Final Cartridge Plus; 30 Action Replay 4; 31 Stardos; 32 EasyFlash; 33 EasyFlash Xbank; 34 Capture; 35 Action Replay 3; 36 Retro Replay (Subtype 1: Nordic Replay); 37 MMC64; 38 MMC Replay; 39 IDE64; 40 Super Snapshot V4; 41 IEEE-488; 42 Game Killer; 43 Prophet64; 44 EXOS; 45 Freeze Frame; 46 Freeze Machine; 47 Snapshot64; 48 Super Explode V5.0; 49 Magic Voice; 50 Action Replay 2; 51 MACH 5; 52 Diashow-Maker; 53 Pagefox; 54 Kingsoft; 55 Silverrock 128K Cartridge; 56 Formel 64; 57 RGCD (Subtype 1: Hucky); 58 RR-Net MK3; 59 EasyCalc; 60 GMod2; 61 MAX Basic; 62 GMod3; 63 ZIPP-CODE 48; 64 Blackbox V8; 65 Blackbox V3; 66 Blackbox V4; 67 REX RAM-Floppy; 68 BIS-Plus; 69 SD-BOX; 70 MultiMAX; 71 Blackbox V9; 72 Lt. Kernal Host Adaptor; 73 RAMLink; 74 H.E.R.O.; 75 IEEE Flash! 64; 76 Turtle Graphics II; 77 Freeze Frame MK2; 78 Partner 64; 79 Hyper-BASIC; 80 Universal Cartridge 1; 81 Universal Cartridge 1.5; 82 Universal Cartridge 2; 83 BMP Data Turbo 2000; 84 Profi-DOS; 85 Magic Desk 16; 86 Protovision "Megabyter"; 87 Magic Desk Plus (Subtype 0: SRAM + 32KiB EEPROM, 1: SRAM + 8KiB EEPROM, 2: 32KiB EEPROM, 3: 8KiB EEPROM or 4: SRAM only).

IDs above 87 may exist in newer VICE releases (UNCONFIRMED). Per-type banking behaviour (registers, bank layout) is described in the sections after the list in the manual and in VICE's `src/c64/cart/*.c`; neither was extracted here.
