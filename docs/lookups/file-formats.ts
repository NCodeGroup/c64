// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The header layouts of the media files the emulator reads: .d64, .g64, .tap, .t64, .crt, .sid and .p00.
//
// Sources, each summarized in docs/references/:
// - formats-disk.md (.d64, .g64), formats-tape.md (.tap, .t64), formats-crt.md (.crt) and formats-prg-p00.md
//   (.p00): the chapter "The emulator file formats" of the VICE manual, vice/doc/vice.texi at commit
//   b9fc3cb2a78c2fc8d1470ae10dcfca51989a2025 of https://github.com/VICE-Team/svn-mirror.
// - formats-sid.md (.sid): "SID FILE FORMAT DESCRIPTION (V1-V5)" of the High Voltage SID Collection, last updated
//   2026-10-09, https://www.hvsc.c64.org/download/C64Music/DOCUMENTS/SID_file_format.txt.
// docs/lookups/README.md lists the fields a summary marks UNCONFIRMED.
//
// A field is its offset from the start of the header or record, its size in bytes and its type: 'u8', 'u16le',
// 'u16be', 'u32le', 'u32be', 'ascii' (padded as the note says), 'petscii' or 'bytes'.

export type FieldType = 'u8' | 'u16le' | 'u16be' | 'u32le' | 'u32be' | 'ascii' | 'petscii' | 'bytes';

export interface Field {
  readonly offset: number;
  readonly size: number;
  readonly type: FieldType;
  readonly name: string;
  readonly note: string;
}

function f(offset: number, size: number, type: FieldType, name: string, note = ''): Field {
  return { offset, size, type, name, note };
}

// ---------------------------------------------------------------------------------------------------------------------
// .d64: a 1541 disk as 256-byte sectors, with no header. A reader tells the variants apart by the file's exact size.
// ---------------------------------------------------------------------------------------------------------------------

export const D64_SECTOR_SIZE = 256;

/** Sectors per track; tracks are numbered from 1 and sectors from 0. Tracks above 35 exist only in the variants. */
export const D64_ZONES = [
  { firstTrack: 1, lastTrack: 17, sectors: 21, speedZone: 3 },
  { firstTrack: 18, lastTrack: 24, sectors: 19, speedZone: 2 },
  { firstTrack: 25, lastTrack: 30, sectors: 18, speedZone: 1 },
  { firstTrack: 31, lastTrack: 42, sectors: 17, speedZone: 0 },
] as const;

/** With `errorBytes`, one byte per sector follows the sectors, in sector order. */
export const D64_VARIANTS = [
  { size: 174848, tracks: 35, sectors: 683, errorBytes: false },
  { size: 175531, tracks: 35, sectors: 683, errorBytes: true },
  { size: 196608, tracks: 40, sectors: 768, errorBytes: false },
  { size: 197376, tracks: 40, sectors: 768, errorBytes: true },
  { size: 205312, tracks: 42, sectors: 802, errorBytes: false },
  { size: 206114, tracks: 42, sectors: 802, errorBytes: true },
] as const;

/** The 1541 controller's code in an error byte, and the DOS error it reports. Codes 0 and 12 to 14 never occur. */
export const D64_ERROR_CODES = [
  { code: 0x01, dosError: 0, meaning: 'no error' },
  { code: 0x02, dosError: 20, meaning: 'header block not found' },
  { code: 0x03, dosError: 21, meaning: 'no sync sequence found' },
  { code: 0x04, dosError: 22, meaning: 'data descriptor byte not found' },
  { code: 0x05, dosError: 23, meaning: 'checksum error in data block' },
  { code: 0x06, dosError: 24, meaning: 'write verify on format' },
  { code: 0x07, dosError: 25, meaning: 'write verify error' },
  { code: 0x08, dosError: 26, meaning: 'write protect on' },
  { code: 0x09, dosError: 27, meaning: 'checksum error in header block' },
  { code: 0x0a, dosError: 28, meaning: 'write error' },
  { code: 0x0b, dosError: 29, meaning: 'disk sector ID mismatch' },
  { code: 0x0f, dosError: 74, meaning: 'drive not ready' },
] as const;

export const D64_BAM_TRACK = 18;
export const D64_BAM_SECTOR = 0;
export const D64_DIRECTORY_TRACK = 18;
export const D64_DIRECTORY_SECTOR = 1;

/** The BAM sector, track 18 sector 0. */
export const D64_BAM: readonly Field[] = [
  f(0x00, 2, 'bytes', 'directoryLink', 'track and sector of the first directory sector; a reader always uses 18/1'),
  f(0x02, 1, 'u8', 'dosVersion', '$41; any value but $41 and $00 write-protects the disk'),
  f(0x03, 1, 'u8', 'unused'),
  f(0x04, 140, 'bytes', 'bamEntries', '4 bytes per track from track 1: free sector count, then a 24-bit map, 1 = free'),
  f(0x90, 16, 'petscii', 'diskName', 'padded with $A0'),
  f(0xa0, 2, 'bytes', 'padding', '$A0'),
  f(0xa2, 2, 'petscii', 'diskId'),
  f(0xa4, 1, 'u8', 'padding', 'usually $A0'),
  f(0xa5, 2, 'petscii', 'dosType', 'usually "2A"'),
  f(0xa7, 4, 'bytes', 'padding', '$A0'),
  f(0xab, 1, 'u8', 'unused', '$00'),
  f(0xac, 20, 'bytes', 'dolphinDosBam', 'BAM entries of tracks 36 to 40 under Dolphin DOS; otherwise unused'),
  f(0xc0, 20, 'bytes', 'speedDosBam', 'BAM entries of tracks 36 to 40 under SpeedDOS; otherwise unused'),
  f(0xd4, 44, 'bytes', 'unused', '$00'),
];

/** A directory entry, 32 bytes; a directory sector holds eight. */
export const D64_DIRECTORY_ENTRY: readonly Field[] = [
  f(0x00, 2, 'bytes', 'nextDirectorySector', 'track and sector; first entry of a sector only; track 0 ends the chain'),
  f(0x02, 1, 'u8', 'fileType', 'bits 0-3: 0 DEL, 1 SEQ, 2 PRG, 3 USR, 4 REL; bit 6 locked; bit 7 closed'),
  f(0x03, 2, 'bytes', 'firstSector', 'track and sector of the file'),
  f(0x05, 16, 'petscii', 'fileName', 'padded with $A0'),
  f(0x15, 2, 'bytes', 'sideSector', 'track and sector of the first side sector; REL files only'),
  f(0x17, 1, 'u8', 'recordLength', 'REL files only; at most 254'),
  f(0x18, 6, 'bytes', 'unused', 'used by GEOS'),
  f(0x1e, 2, 'u16le', 'sizeInSectors'),
];

// ---------------------------------------------------------------------------------------------------------------------
// .g64: a 1541 disk as raw GCR tracks.
// ---------------------------------------------------------------------------------------------------------------------

export const G64_SIGNATURE = 'GCR-1541';

export const G64_HEADER: readonly Field[] = [
  f(0x0000, 8, 'ascii', 'signature', '"GCR-1541"'),
  f(0x0008, 1, 'u8', 'version', '$00'),
  f(0x0009, 1, 'u8', 'halfTracks', 'entries in each of the two tables; usually 84'),
  f(0x000a, 2, 'u16le', 'maxTrackSize', 'bytes stored per track; usually 7928'),
  f(0x000c, 336, 'bytes', 'trackOffsets', 'u32le per half track from 1.0; 0 = no data, else an offset into the file'),
  f(0x015c, 336, 'bytes', 'speedZones', 'u32le per half track; below 4 the zone of the whole track, else an offset'),
];

/** The sizes of the two tables above are for 84 half tracks; with another count each is `halfTracks * 4` bytes. */
export const G64_DEFAULT_HALF_TRACKS = 84;
export const G64_DEFAULT_TRACK_SIZE = 7928;
export const G64_FIRST_TRACK_OFFSET = 0x02ac;

/** What a track offset points at. The stored track is padded to `maxTrackSize` bytes, usually with $FF. */
export const G64_TRACK: readonly Field[] = [
  f(0x0000, 2, 'u16le', 'length', 'bytes of GCR data that follow'),
  f(0x0002, 0, 'bytes', 'data', '`length` bytes: the raw GCR stream as the read head sees it'),
];

/** A speed entry of 4 or more points at this many bytes, each holding four 2-bit speeds, the first in the top bits. */
export const G64_SPEED_BLOCK_SIZE = 1982;

// ---------------------------------------------------------------------------------------------------------------------
// .tap: a tape as pulse lengths.
// ---------------------------------------------------------------------------------------------------------------------

export const TAP_SIGNATURES = ['C64-TAPE-RAW', 'C16-TAPE-RAW'] as const;

/** 20 bytes; the manual's prose says 14, but its table and its example put the data at offset $14. */
export const TAP_HEADER: readonly Field[] = [
  f(0x00, 12, 'ascii', 'signature', '"C64-TAPE-RAW", or "C16-TAPE-RAW" in version 2'),
  f(0x0c, 1, 'u8', 'version', '0 original, 1 with exact long pulses, 2 half waves'),
  f(0x0d, 1, 'u8', 'platform', '0 C64, 1 VIC-20, 2 C16 and Plus/4, 3 PET, 4 C5x0, 5 C6x0 and C7x0'),
  f(0x0e, 1, 'u8', 'videoStandard', '0 PAL, 1 NTSC, 2 old NTSC, 3 PAL-N'),
  f(0x0f, 1, 'u8', 'reserved'),
  f(0x10, 4, 'u32le', 'dataSize', 'bytes of data after the header'),
];

export const TAP_HEADER_SIZE = 20;

/**
 * A data byte `n` above 0 is a pulse of `8 * n` cycles of the tape's clock. A byte of 0 is an overflow in version 0,
 * a pulse longer than `8 * 255` cycles; in versions 1 and 2 the next three bytes hold the pulse's length in cycles,
 * low byte first, not multiplied by 8.
 */
export const TAP_PULSE_UNIT = 8;

/** The clock a C64 tape's pulse lengths count in, in Hz, as the manual's table rounds them. */
export const TAP_C64_CLOCKS = { pal: 985248, ntsc: 1022730, ntscOld: 1022730, palN: 1023440 } as const;

// ---------------------------------------------------------------------------------------------------------------------
// .t64: a container of files, from the C64S emulator.
// ---------------------------------------------------------------------------------------------------------------------

/** The tape record, 64 bytes. The byte order of its words is not stated in the manual's table: UNCONFIRMED. */
export const T64_TAPE_RECORD: readonly Field[] = [
  f(0, 32, 'ascii', 'signature', '"C64S tape image file", padded with zeros'),
  f(32, 2, 'u16le', 'version', '$0100, $0101 or $0200'),
  f(34, 2, 'u16le', 'maxEntries'),
  f(36, 2, 'u16le', 'usedEntries'),
  f(38, 2, 'bytes', 'unused'),
  f(40, 24, 'ascii', 'description', 'padded with spaces'),
];

/** A file record, 32 bytes; the records start at offset 64. */
export const T64_FILE_RECORD: readonly Field[] = [
  f(0, 1, 'u8', 'entryType', '0 free, 1 tape file, 2 tape file with header, 3 snapshot, 4 tape block, 5 stream'),
  f(1, 1, 'u8', 'fileType', 'the 1541 file type, such as $82 for PRG'),
  f(2, 2, 'u16le', 'startAddress'),
  f(4, 2, 'u16le', 'endAddress', '$C3C6 is a known wrong value: take the length from the next file or the file end'),
  f(6, 2, 'bytes', 'unused'),
  f(8, 4, 'u32le', 'dataOffset', 'offset of the file contents within the .t64'),
  f(12, 4, 'bytes', 'unused'),
  f(16, 16, 'petscii', 'fileName', 'padded with spaces'),
];

export const T64_TAPE_RECORD_SIZE = 64;
export const T64_FILE_RECORD_SIZE = 32;

// ---------------------------------------------------------------------------------------------------------------------
// .crt: a cartridge as a header and CHIP packets. Every word is big-endian.
// ---------------------------------------------------------------------------------------------------------------------

export const CRT_SIGNATURE = 'C64 CARTRIDGE   ';

export const CRT_HEADER: readonly Field[] = [
  f(0x00, 16, 'ascii', 'signature', '"C64 CARTRIDGE", padded with spaces'),
  f(0x10, 4, 'u32be', 'headerLength', '$40; some files hold $20, which is wrong, and are read as $40'),
  f(0x14, 2, 'u16be', 'version', '$0100, $0101 or $0200'),
  f(0x16, 2, 'u16be', 'hardwareType', 'see cartridge-types.ts'),
  f(0x18, 1, 'u8', 'exrom', 'used for type 0 only'),
  f(0x19, 1, 'u8', 'game', 'used for type 0 only'),
  f(0x1a, 1, 'u8', 'subtype', 'hardware revision; from version $0101'),
  f(0x1b, 5, 'bytes', 'reserved'),
  f(0x20, 32, 'ascii', 'name', 'upper case, padded with zeros'),
];

export const CRT_HEADER_SIZE = 0x40;

export const CRT_CHIP_SIGNATURE = 'CHIP';

export const CRT_CHIP_PACKET: readonly Field[] = [
  f(0x00, 4, 'ascii', 'signature', '"CHIP"'),
  f(0x04, 4, 'u32be', 'packetLength', 'the image size plus $10'),
  f(0x08, 2, 'u16be', 'chipType', '0 ROM, 1 RAM, 2 flash ROM, 3 EEPROM'),
  f(0x0a, 2, 'u16be', 'bank'),
  f(0x0c, 2, 'u16be', 'loadAddress'),
  f(0x0e, 2, 'u16be', 'imageSize', 'usually $2000 or $4000'),
  f(0x10, 0, 'bytes', 'data', '`imageSize` bytes'),
];

// ---------------------------------------------------------------------------------------------------------------------
// .sid: a tune with its player, PSID or RSID, versions 1 to 5. Every header word is big-endian.
// ---------------------------------------------------------------------------------------------------------------------

export const SID_SIGNATURES = ['PSID', 'RSID'] as const;

export const SID_HEADER: readonly Field[] = [
  f(0x00, 4, 'ascii', 'magicId', '"PSID" or "RSID"'),
  f(0x04, 2, 'u16be', 'version', '1 to 5; an RSID is 2 to 5'),
  f(0x06, 2, 'u16be', 'dataOffset', '$76 in version 1, $7C from version 2'),
  f(0x08, 2, 'u16be', 'loadAddress', '0: the first two data bytes are the address, low byte first; an RSID has 0'),
  f(0x0a, 2, 'u16be', 'initAddress', '0: the load address'),
  f(0x0c, 2, 'u16be', 'playAddress', '0: the tune installs its own interrupt handler; an RSID has 0'),
  f(0x0e, 2, 'u16be', 'songs', '1 to 256'),
  f(0x10, 2, 'u16be', 'startSong', '1 to `songs`'),
  f(0x12, 4, 'u32be', 'speed', 'one bit per song: 0 vertical blank, 1 CIA 1 timer A; an RSID has 0'),
  f(0x16, 32, 'ascii', 'name', 'Windows-1252, padded with zeros'),
  f(0x36, 32, 'ascii', 'author', 'Windows-1252, padded with zeros'),
  f(0x56, 32, 'ascii', 'released', 'Windows-1252, padded with zeros'),
  f(0x76, 2, 'u16be', 'flags', 'from version 2; see SID_FLAGS'),
  f(0x78, 1, 'u8', 'startPage', 'from version 2: the first free page, 0 for a clean tune, $FF for none'),
  f(0x79, 1, 'u8', 'pageLength', 'from version 2: the number of free pages'),
  f(0x7a, 1, 'u8', 'secondSidAddress', 'versions 3 and 4: $42-$7E and $E0-$FE, even, are $D420-$D7E0 and $DE00-$DFE0'),
  f(0x7b, 1, 'u8', 'thirdSidAddress', 'version 4, encoded as the second'),
];

/** Version 5 reads $7A as its SID count and address configuration and $7B as the second SID's address. */
export const SID_HEADER_SIZES = { v1: 0x76, v2: 0x7c } as const;

/** Bit fields of `flags`: the lowest bit and the number of bits. */
export const SID_FLAGS = {
  musPlayer: { bit: 0, bits: 1 },
  psidSpecificOrBasic: { bit: 1, bits: 1 },
  clock: { bit: 2, bits: 2 },
  sidModel: { bit: 4, bits: 2 },
  secondSidModelOrPanning: { bit: 6, bits: 2 },
  thirdSidModelOrPanningMode: { bit: 8, bits: 2 },
  embeddedSongLengths: { bit: 10, bits: 1 },
  fmOplRequired: { bit: 11, bits: 1 },
} as const;

/** The values of the `clock` and `sidModel` bit fields, by index. */
export const SID_CLOCKS = ['unknown', 'PAL', 'NTSC', 'both'] as const;
export const SID_MODELS = ['unknown', '6581', '8580', 'both'] as const;

/** An RSID is rejected unless these header fields are 0, and its effective load address is at least $07E8. */
export const RSID_ZERO_FIELDS = ['loadAddress', 'playAddress', 'speed'] as const;
export const RSID_MIN_LOAD_ADDRESS = 0x07e8;

// ---------------------------------------------------------------------------------------------------------------------
// .p00: one file with a PC64 header. The data that follows is the file itself; for a program, its two-byte load
// address, low byte first, and then its bytes, as in a .prg.
// ---------------------------------------------------------------------------------------------------------------------

export const P00_SIGNATURE = 'C64File';

export const P00_HEADER: readonly Field[] = [
  f(0x00, 7, 'ascii', 'signature', '"C64File"'),
  f(0x07, 1, 'u8', 'zero', '$00'),
  f(0x08, 16, 'petscii', 'fileName', 'padded with $00'),
  f(0x18, 1, 'u8', 'zero', '$00'),
  f(0x19, 1, 'u8', 'recordSize', 'REL files only'),
];

export const P00_HEADER_SIZE = 0x1a;
