# Tape image formats: TAP (v0/v1/v2) and T64

Retrieved 2026-12-06.

## Sources

- VICE manual source, chapter "The emulator file formats", nodes `TAP` and `T64`: `vice/doc/vice.texi` in https://github.com/VICE-Team/svn-mirror (rendered at https://vice-emu.sourceforge.io/vice_17.html).
- Pin: `main`, file last changed in commit `b9fc3cb2a78c2fc8d1470ae10dcfca51989a2025` (2026-12-05). Layouts below were read from the source text.
- Provenance stated in the manual: TAP "is based on v1.1 TAP specification by Per Hakan Sundell and Markus Brenner, additional format v2 expansion by Markus Brenner, plus some editing by groepaz"; "Designed by Per Hakan Sundell (author of the CCS64 C64 emulator) in 1997". T64 "was developed by Miha Peternel for use in the C64S emulator".
- unusedino.de's originals not fetched (connection refused): UNCONFIRMED against them.
- Licence: part of the VICE manual (GPL project); the formats are open community formats.

## What the emulator uses it for

TAP: datasette pulse playback to the CIA1 FLAG line, with the correct timer clock. T64: a container to extract PRG/SEQ files for autostart/LOAD (it is not suited to real tape emulation).

## TAP header (20 bytes before data)

| Offset | Description |
|---|---|
| $0000-$000B | File signature, `C64-TAPE-RAW` (v0 and v1) or `C16-TAPE-RAW` (v2 only) |
| $000C | TAP version: $00 original layout, $01 updated, $02 halfwave extension |
| $000D | Computer platform: 0 = C64, 1 = VIC-20, 2 = C16/Plus4, 3 = PET, 4 = C5x0, 5 = C6x0/C7x0 |
| $000E | Video standard: 0 = PAL, 1 = NTSC, 2 = OLD NTSC, 3 = PALN |
| $000F | reserved for future expansion |
| $0010-$0013 | File data size (not including the header), LOW/HIGH (little-endian) |
| $0014-... | File data |

(The manual says "a small 14-byte header"; the table puts data at $0014, i.e. a 20-byte header: the data starts at offset $14 = 20. The prose "14" is inconsistent with the table; the table and the size field at $0010-$0013 agree on a 20-byte header, which is the layout to implement. The example in the manual has data size `$00082151` starting after offset $13.)

Example from the manual: `43 36 34 2D 54 41 50 45 2D 52 41 57 00 00 00 00` then `51 21 08 00` = size `$00082151`.

### Data

- v0: each data byte is a pulse length: "pulse length (in seconds) = (8 * data byte) / (clock cycles)". "A data value of $00 represents an "overflow" condition, any pulse length which is more that 255 * 8 in length." Example: `$2F` on a PAL C64 is (47 x 8) / 985248 = .00038975 s.
- v1: "the data value of $00 has been re-purposed to represent cycle exact values ... When a $00 is encountered, three bytes will follow which are the actual time (in cycles) of a pulse ... stored in LOW/HIGH format." (Pulse length in cycles of the timer clock, not multiplied by 8.)
- v2: "version 1, but each value represents a halfwave, starting with a '0'->'1' transition. The time encoding doesn't change." (C16/Plus4 use.)
- Original files had no platform/video fields; the clock was "assumed to always be 985248, as if the tape was recorded on a PAL C64."

Timer clock by platform and video standard (manual table; the timers on tape count at these rates):

| Platform | PAL | NTSC | OLD NTSC | PAL-N |
|---|---|---|---|---|
| C64 | 985248 Hz | 1022730 Hz | 1022730 Hz | 1023440 Hz |
| VIC-20 | 1108405 Hz | 1022727 Hz | | |
| C16/Plus4 | 886724 Hz | 894886 Hz | | |
| PET | 1000000 Hz | 1000000 Hz | | |
| C5x0 | 985248 Hz | 1022730 Hz | | |
| C6x0/C7x0 | 2000000 Hz | 2000000 Hz | | |

Note the manual's NTSC C64 value is 1022730 Hz, a rounded figure; see `clocks-and-video-standards.md` for the crystal-derived 1022727.27 Hz.

Decoding idea (manual): "If the tape data changed before the timer ran out, we have a short pulse, or a "0" bit. If the timer ran out first, we have a long pulse, or a "1" bit."

## T64

Layout: tape record (64 bytes) at 0, then 32 x n file records (from offset 64), then file contents.

Tape record (header):

| Offset | Size | Description |
|---|---|---|
| 0 | 32 | "C64S tape image file", padded with zeros |
| 32 | 2 | T64 format version (v1.0: $0100, v1.1: $0101, v2.0: $0200) |
| 34 | 2 | number of directory entries (C64S supports a maximum of 63 files only) |
| 36 | 2 | number of used entries |
| 38 | 2 | free |
| 40 | 24 | user description, padded with spaces ($20) |

(Multi-byte fields are little-endian by the C64S convention; the manual writes the version as `$0100`, but byte order is not explicitly stated in the table: UNCONFIRMED.)

File record (32 bytes):

| Offset | Size | Description |
|---|---|---|
| 0 | 1 | entry type: 0 free entry, 1 normal tape file, 2 tape file with header (v1.1), 3 memory snapshot v0.9 (C64S specific), 4 tape block (v2.0), 5 digitized stream (v2.0) |
| 1 | 1 | CBM file type (0x82 for PRG, 0x81 for SEQ, etc); 0 indicates the C64S "FRZ" session snapshot |
| 2 | 2 | start address (0 for a snapshot) |
| 4 | 2 | end address (0 for a snapshot) |
| 6 | 2 | free |
| 8 | 4 | offset of file contents start within the T64 file |
| 12 | 4 | free |
| 16 | 16 | CBM file name, padded with spaces ($20) |

Notes: "VICE only supports file type 1." Known bug: "conv64" wrote an end address of `$c3c6` regardless of size; VICE detects and fixes this, so the data length should be derived from the next entry/file end rather than from the end address when it is `$C3C6`. File names are padded with `$20` not `$A0`; zero-length files are not allowed (minimum 2 bytes); T64 carries no relocatable/binary tape-header-type, so VICE "will always use "binary" by default". Deleting a directory entry requires removing it completely.
