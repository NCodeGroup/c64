# SID file format (PSID / RSID, v1 to v5)

Retrieved 2026-12-06.

## Sources

- Canonical spec: "SID FILE FORMAT DESCRIPTION (V1-V5)" in the HVSC documents: https://www.hvsc.c64.org/download/C64Music/DOCUMENTS/SID_file_format.txt. The copy fetched says "Last updated: 2026-10-09". Contributors listed: Michael Schwendt (PSID v1/v2), Simon White (v2NG, RSID), Dag Lem (v2NG), LaLa, Wilfred Bos (v3, v4, v5).
- A second host, https://hvsc.brona.dk/HVSC/C64Music/DOCUMENTS/SID_file_format.txt, served an older, shorter document (title "SID FILE FORMAT DESCRIPTION", about 506 lines, no v5): use the first.
- Pin: the spec is a document, not versioned in git; pinned by its "Last updated: 2026-10-09" line. SHA-256 of the fetched file: UNCONFIRMED (not computed).
- Licence/terms: UNCONFIRMED (the document states none).

## What the emulator uses it for

A SID player mode (and loading tunes for tests/demos): parse the header, load the payload, set the PAL/NTSC and SID model, and run init/play under the documented C64 environment. Real-machine (RSID) tunes require full C64 emulation.

## Notation (from the spec)

WORD is 16-bit big-endian, LONGWORD 32-bit big-endian, STRING Windows-1252, offsets are hexadecimal from the file start. All header multi-byte fields are big-endian (the payload's own 2-byte load address is little-endian).

## Header

| Offset | Type | Field | Notes |
|---|---|---|---|
| +00 | 4 bytes | magicID | `PSID` (0x50534944) or `RSID` (0x52534944) |
| +04 | WORD | version | 0x0001 to 0x0005; RSID and PSID v2NG must be 2 to 5 |
| +06 | WORD | dataOffset | 0x0076 for v1, 0x007C for v2 to v5 |
| +08 | WORD | loadAddress | $0000 means: the first two bytes at dataOffset are the load address, little-endian, not loaded; RSID must be $0000 |
| +0A | WORD | initAddress | A is song number minus one on init; $0000 selects the effective load address; RSID with C64 BASIC flag: $0000 |
| +0C | WORD | playAddress | $0000 means the tune installs an interrupt handler; RSID must be $0000 |
| +0E | WORD | songs | 1 to 256 |
| +10 | WORD | startSong | 1 to songs |
| +12 | LONGWORD | speed | bit per song: 0 = vertical-blank (50 Hz PAL / 60 Hz NTSC), 1 = CIA 1 timer A (default 60 Hz); RSID: 0 |
| +16 | 32 bytes | name | Windows-1252, null-terminated/padded |
| +36 | 32 bytes | author | same |
| +56 | 32 bytes | released (copyright) | same |
| +76 | WORD | flags | v2 and later (v1 header ends at +76 with `<data>`) |
| +78 | BYTE | startPage (relocStartPage) | free-range start page; 0 = clean file; 0xFF = no free page |
| +79 | BYTE | pageLength (relocPages) | number of free pages; 0 when startPage is 0 or 0xFF |
| +7A | BYTE | secondSIDAddress (v3, v4); multiSidConfig (v5) | |
| +7B | BYTE | thirdSIDAddress (v4); sidAddressConfigStart (v5) | |
| +7C | | data | start of the C64 binary for v2 and later |

Speed detail: for PSID v1 and v2 or later with the PlaySID-specific flag set, "Bits 0-31 specify the speed for tunes 1-32 ... If there are more than 32 tunes, the bit pattern repeats"; with the flag cleared, bit 31 applies to tune 32 and all after. "Surplus bits in 'speed' SHOULD be set to 0."

v5 metadata: the 96 bytes from +16 hold three variable-length null-terminated strings (name, author, released) with optional padding; "Readers MUST first attempt the v5 layout. If it does not produce all three valid fields, they MUST fall back to the fixed-width field definitions" (name +16, author +36, released +56). The spec gives writer layout rules.

### flags (+76, WORD)

| Bits | Meaning |
|---|---|
| 0 | musPlayer: 0 built-in player, 1 Compute!'s Sidplayer MUS data (external player required); then initAddress and playAddress are $0000 for PSID |
| 1 | PSID: 0 C64 compatible, 1 PlaySID specific; RSID: 0 C64 machine code, 1 C64 BASIC (then initAddress must be $0000 and BASIC is started) |
| 2-3 | video standard (clock): 00 unknown, 01 PAL, 10 NTSC, 11 PAL and NTSC |
| 4-5 | SID model: 00 unknown, 01 MOS6581, 10 MOS8580, 11 both |
| 6-7 | v3/v4: model of the 2nd SID (00 same as first). v5: SID panning layout (00 standard, 01 L/C/R, 10 center first, 11 fully centered) |
| 8-9 | v4: model of the 3rd SID. v5: panning mode (00 direct, 01 reverse, 10 group, 11 spread) |
| 10 | v5: embedded song lengths: 1 = table appended after the payload |
| 11 | v5: FM OPL required (SFX Sound Expander / FM YAM compatible; whole $DF00-$DFFF reserved) |
| 12-15 | reserved, should be 0 |

In v5 all SIDs use the model in bits 4-5. The valid range of the flags field is stated as 0x0000-0x0FFF.

Embedded song lengths (v5, bit 10): the table is `songs x 4` bytes at the end of the file, offset = file length - songs x 4; each entry two big-endian WORDs, BCD `MM:SS` then BCD milliseconds, e.g. `02 44 05 54` = 2:44.554. The table must be excluded from the C64 payload.

Extra SIDs: v3/v4 second/third SID address bytes encode `$Dxx0` middle part: valid `0x42-0x7E` (even) = $D420-$D7E0 and `0xE0-0xFE` (even) = $DE00-$DFE0; invalid or 0x00 = absent; ranges $D000-$D410 and $D800-$DDF0 are invalid. v5: +7A bits 0-3 = total SID chip count (2 to 15; 0 for a single SID), bits 4-7 = address configuration (the table of step sizes at lines 980 to 1057 of the spec was not extracted: UNCONFIRMED), +7B = base address of SID #2 with the same validity rules; SID #1 is always $D400.

### RSID rules (spec)

RSID "is based on PSIDv2NG with the following modifications: magicID = RSID; version = 2, 3, 4 and 5 only; loadAddress = 0 (reserved); playAddress = 0 (reserved); speed = 0 (reserved); psidSpecific flag is called C64 BASIC flag". These "MUST be checked and if any differ ... the tune MUST be rejected". The effective load address must be at least $07E8; init address must be in the payload, not below $07E8 and not in $A000-$BFFF or $D000-$FFFF (unless BASIC flag).

## Environment before init/play (spec "The SID file environment")

- For RSID and PSID: `$02A6` = 0x01 for PAL, 0x00 for NTSC. CIA timer values for 60 Hz: 0x4025 (PAL), 0x4295 (NTSC). Cross-speed CIA values: NTSC tune on PAL machine 0x3FFB (312 x 63 x 50 / 60 - 1); PAL tune on NTSC machine 0x5021 (263 x 65 x 60 / 50 - 1).
- PSID: VIC IRQ at any raster below 0x100, enabled when speed bit is 0; CIA 1 timer A at 60 Hz running, IRQs active when speed bit is 1; other timers disabled and loaded with 0xFFFF. The bank register ($01) is written on every call: address < $A000 gives 0x37; < $D000 gives 0x36; >= $E000 gives 0x35; otherwise 0x34.
- RSID: VIC IRQ at raster 0x137 but not enabled; CIA 1 timer A 60 Hz running with IRQs active; other timers disabled loaded with 0xFFFF; bank register 0x37; with the BASIC flag set, `$030C` holds the song number (0x00 for song 1).
