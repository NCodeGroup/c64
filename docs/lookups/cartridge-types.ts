// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The hardware type numbers of the .crt cartridge image format, for the C64.
//
// Source: docs/references/formats-crt.md, which lists the C64 types of the VICE manual's section "The CRT cartridge
// image format" (vice/doc/vice.texi at commit b9fc3cb2a78c2fc8d1470ae10dcfca51989a2025 of
// https://github.com/VICE-Team/svn-mirror), numbers 0 to 87. A later VICE may define numbers above 87: UNCONFIRMED.
//
// `first` marks the types the project supports first, as docs/designs/emulator-prompt.md lists them under
// "Formats". The type number is the big-endian word at offset $16 of the file's header; see file-formats.ts.

export interface CartridgeType {
  readonly id: number;
  readonly name: string;
  readonly first: boolean;
  readonly note: string;
}

function ct(id: number, name: string, first: boolean, note = ''): CartridgeType {
  return { id, name, first, note };
}

export const CARTRIDGE_TYPES: readonly CartridgeType[] = [
  ct(0, 'Generic cartridge', true),
  ct(1, 'Action Replay', true),
  ct(2, 'KCS Power Cartridge', false),
  ct(3, 'Final Cartridge III', true),
  ct(4, "Simons' BASIC", false),
  ct(5, 'Ocean type 1', true, 'includes Navy Seals, Robocop 2 & 3, Shadow of the Beast, Toki, Terminator 2'),
  ct(6, 'Expert Cartridge', false),
  ct(7, 'Fun Play, Power Play', true),
  ct(8, 'Super Games', true),
  ct(9, 'Atomic Power', false),
  ct(10, 'Epyx Fastload', false),
  ct(11, 'Westermann Learning', false),
  ct(12, 'Rex Utility', false),
  ct(13, 'Final Cartridge I', false),
  ct(14, 'Magic Formel', false),
  ct(15, 'C64 Game System, System 3', true),
  ct(16, 'Warp Speed', false),
  ct(17, 'Dinamic', true, 'includes Narco Police'),
  ct(18, 'Zaxxon, Super Zaxxon', false, 'SEGA'),
  ct(19, 'Magic Desk, Domark, HES Australia', true),
  ct(20, 'Super Snapshot V5', false),
  ct(21, 'Comal-80', false),
  ct(22, 'Structured BASIC', false),
  ct(23, 'Ross', false),
  ct(24, 'Dela EP64', false),
  ct(25, 'Dela EP7x8', false),
  ct(26, 'Dela EP256', false),
  ct(27, 'Rex EP256', false),
  ct(28, 'Mikro Assembler', false),
  ct(29, 'Final Cartridge Plus', false),
  ct(30, 'Action Replay 4', false),
  ct(31, 'Stardos', false),
  ct(32, 'EasyFlash', true),
  ct(33, 'EasyFlash Xbank', false),
  ct(34, 'Capture', false),
  ct(35, 'Action Replay 3', false),
  ct(36, 'Retro Replay', true, 'Subtype 1: Nordic Replay'),
  ct(37, 'MMC64', false),
  ct(38, 'MMC Replay', false),
  ct(39, 'IDE64', false),
  ct(40, 'Super Snapshot V4', false),
  ct(41, 'IEEE-488', false),
  ct(42, 'Game Killer', false),
  ct(43, 'Prophet64', false),
  ct(44, 'EXOS', false),
  ct(45, 'Freeze Frame', false),
  ct(46, 'Freeze Machine', false),
  ct(47, 'Snapshot64', false),
  ct(48, 'Super Explode V5.0', false),
  ct(49, 'Magic Voice', false),
  ct(50, 'Action Replay 2', false),
  ct(51, 'MACH 5', false),
  ct(52, 'Diashow-Maker', false),
  ct(53, 'Pagefox', false),
  ct(54, 'Kingsoft', false),
  ct(55, 'Silverrock 128K Cartridge', false),
  ct(56, 'Formel 64', false),
  ct(57, 'RGCD', false, 'Subtype 1: Hucky'),
  ct(58, 'RR-Net MK3', false),
  ct(59, 'EasyCalc', false),
  ct(60, 'GMod2', false),
  ct(61, 'MAX Basic', false),
  ct(62, 'GMod3', false),
  ct(63, 'ZIPP-CODE 48', false),
  ct(64, 'Blackbox V8', false),
  ct(65, 'Blackbox V3', false),
  ct(66, 'Blackbox V4', false),
  ct(67, 'REX RAM-Floppy', false),
  ct(68, 'BIS-Plus', false),
  ct(69, 'SD-BOX', false),
  ct(70, 'MultiMAX', false),
  ct(71, 'Blackbox V9', false),
  ct(72, 'Lt. Kernal Host Adaptor', false),
  ct(73, 'RAMLink', false),
  ct(74, 'H.E.R.O.', false),
  ct(75, 'IEEE Flash! 64', false),
  ct(76, 'Turtle Graphics II', false),
  ct(77, 'Freeze Frame MK2', false),
  ct(78, 'Partner 64', false),
  ct(79, 'Hyper-BASIC', false),
  ct(80, 'Universal Cartridge 1', false),
  ct(81, 'Universal Cartridge 1.5', false),
  ct(82, 'Universal Cartridge 2', false),
  ct(83, 'BMP Data Turbo 2000', false),
  ct(84, 'Profi-DOS', false),
  ct(85, 'Magic Desk 16', false),
  ct(86, 'Protovision "Megabyter"', false),
  ct(
    87,
    'Magic Desk Plus',
    false,
    'Subtype 0: SRAM + 32KiB EEPROM, 1: SRAM + 8KiB EEPROM, 2: 32KiB EEPROM, 3: 8KiB EEPROM or 4: SRAM only',
  ),
];

/**
 * How a generic cartridge (type 0) starts, from the header's EXROM and GAME bytes. For every other type the type
 * number implies the mode, and the header's two bytes are ignored: the manual warns that many files hold wrong ones.
 * A file holds one CHIP packet per ROM it has, so an Ultimax image may hold ROMH alone.
 */
export const GENERIC_START_MODES = [
  { exrom: 0, game: 0, mode: '16K game', roml: 0x8000, romh: 0xa000 },
  { exrom: 0, game: 1, mode: '8K game', roml: 0x8000, romh: null },
  { exrom: 1, game: 0, mode: 'Ultimax', roml: 0x8000, romh: 0xe000 },
  { exrom: 1, game: 1, mode: 'off', roml: null, romh: null },
] as const;
