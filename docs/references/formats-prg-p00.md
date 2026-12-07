# PRG and P00 (PC64) file formats

Retrieved 2026-12-06.

## Sources

- P00: VICE manual source, section "The P00 image format": `vice/doc/vice.texi` in https://github.com/VICE-Team/svn-mirror, commit `b9fc3cb2a78c2fc8d1470ae10dcfca51989a2025` (file last changed 2026-12-05). The manual credits "Peter Schepers and slightly edited by Marco van den Heuvel" and says: "These files were created for use in the PC64 emulator, written by Wolfgang Lorenz."
- PRG: no dedicated canonical spec was retrieved (unusedino.de refused the connection; c64-wiki.com page not found). The statements below are supported only indirectly by (a) the SID spec ("the first two bytes at dataOffset contain the effective load address in little-endian order (low byte, high byte)") and (b) the VICE manual's T64 and cartridge text. The bare PRG definition is therefore marked UNCONFIRMED against a primary spec.
- Licence: part of the VICE manual (GPL project); the formats are open.

## What the emulator uses it for

PRG: direct injection of programs into RAM (autostart / "Inject into RAM", `AutostartPrgMode` = 1 in VICE terms) and the payload of D64/T64/P00 entries. P00: a PC64 wrapper around one file.

## PRG

A PRG file is the raw KERNAL SAVE form of a program: a 2-byte little-endian load address (low byte first) followed by the program bytes loaded from that address upwards (UNCONFIRMED against a primary spec; this is the widely used convention, and VICE's PET text notes the same rule: "obtains the load address for a program file from the first two bytes of the file"). A BASIC program usually has load address `$0801` and a stored link-pointer chain that ends with `00 00`. File size minus 2 is the data length; the end address is load address plus data length (exclusive).

## P00 (also S00, U00, R00)

The file type is in the DOS extension: "Pxx is a PRG, Sxx is a SEQ, Uxx is a USR and Rxx is a RELative file". The header is 26 bytes ($1A).

| Bytes | Description |
|---|---|
| $00-$06 | ASCII string "C64File" (`43 36 34 46 69 6C 65`) |
| $07 | Always $00 |
| $08-$17 | Filename in PETASCII, padded with $00 (not $A0, like a D64) |
| $18 | Always $00 |
| $19 | REL file record size ($00 if not a REL file) |
| $1A-?? | Program data (for a P00: a PRG including its 2-byte load address) |

Manual sample dump of a Pxx file: `43 36 34 46 69 6C 65 00 43 52 49 53 49 53 20 4D 4F 55 4E 54 41 49 4E 00 00 00` ("CRISIS MOUNTAIN").

The `xx` in the extension is normally `00`; when two C64 names would map to the same DOS name the number is incremented (x01, x02 up to x99). Each P00 holds one file only ("no multi-file containers"). Best used for single-file programs that load nothing else.

Implementation note: P00 data after offset $1A is the same as a PRG file's content (load address then data) for Pxx; the manual does not say this explicitly (UNCONFIRMED).
