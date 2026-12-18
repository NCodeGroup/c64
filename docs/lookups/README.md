# Lookups

Data tables the emulator and its tests read: facts about the hardware and the file formats, each copied from a source
summary in [docs/references/](../references/) and each checked by a test. [The index of sources](../references.md) has
every source's version and licence.

## Format

Every table is a TypeScript module of typed constant objects, with no JSON twin.

- **Why TypeScript:** a Vitest test imports the module as it is; the types reject a row with a missing or misspelled
  field before any test runs; and a comment at the top of each file names its source, which JSON cannot hold.
- **No imports, erasable syntax only:** a module imports nothing and uses no `enum`, `namespace` or parameter
  property, so a Node tool can load it through Node's own type stripping, with no build. The files pass TypeScript 5.9
  with `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and `erasableSyntaxOnly`, and Biome 2's `ci`
  with the formatter settings of `biome.json` (checked 2026-12-06 on a copy outside the repository).
- **When a JSON twin is added:** only when a consumer that cannot read TypeScript needs a table, such as the oracle's
  C++ runner. A script then generates the JSON from the module, and a test compares the two; none is needed for E1.
- **One home:** a table lives in this folder until a package reads it at run time; the story that first does puts it
  in `packages/<package>/src/lookups/` and gives its row below that path. `vic-cycles.ts` is in
  `packages/core/src/lookups/`, where the VIC-II reads it, `palettes.ts` and `pixel-aspect.ts` are in
  `packages/web/src/lookups/`, where the presenter reads them, `roms.ts` is there too, where the ROM manager reads it,
  and so is `keyboard.ts`, where the page's keyboard reads it. The tests import each file by relative path from
  `test/lookups/`. A table never exists twice.
- **Header:** each file starts with the project's copyright and SPDX lines, which `.template/Test-FileHeaders.ps1`
  asks of every TypeScript file.

## The tables

| File | Holds | Source summary | Test in `test/lookups/` and what it checks |
| --- | --- | --- | --- |
| [opcodes.ts](opcodes.ts) | `OPCODES`: the 256 opcodes with mnemonic, addressing mode, bytes, cycles, page-cross penalty, access class, documented or not, stability. `MAGIC`: the ANE and LXA constants | [6510-cpu.md](../references/6510-cpu.md), [6510-unintended-opcodes.md](../references/6510-unintended-opcodes.md), [singlestep-tests.md](../references/singlestep-tests.md) | `opcodes.test.ts`: 256 rows with `code` equal to the index; 151 documented and 105 not; 12 JAM; 7 not stable; `bytes` equals `MODE_BYTES[mode]`; `cycles` equals the count the mode and access give in [the CPU design](../designs/cpu.md), section 5; `penalty` is `index` exactly for reads in `abx`, `aby` and `izy` and `branch` exactly for `rel`; `MAGIC.harte === MAGIC.oracle`; `MAGIC.aneDefault` is `$EF` and `MAGIC.lxaDefault` is `$EE`, none of the nine constants Wizball crashes with. The CPU's Harte harness then checks every row's cycles against every test |
| [vic-cycles.ts](../../packages/core/src/lookups/vic-cycles.ts), in the core package | `VIC_CYCLES_6569`, `VIC_CYCLES_6567R8`, `VIC_CYCLES_6567R56A`: the VIC-II's access in each phase of each cycle, and BA. `VIC_GEOMETRY`: lines, cycles and the visible window. `VIC_TABLE_OF_MODEL`. All three tables equal `vicii-chip-model.c` at VICE's tag 3.10.0, and [the VIC-II's design](../designs/vic-ii.md), sections 4 and 5, says how the step reads the rows and applies the marks | [vic-ii-models.md](../references/vic-ii-models.md), [vic-ii-bauer.md](../references/vic-ii-bauer.md) | `vic-cycles.test.ts`: 63, 65 and 64 rows numbered from 1; per line 5 refreshes, 40 c-accesses, 40 g-accesses, 8 pointer accesses and 24 sprite data accesses; BA for a bad line is low in cycles 12 to 54; BA for sprite `n` is low from three cycles before its pointer access to the cycle after it; `x` rises by 8 per cycle except where the summary's table repeats or wraps it; rows × 8 equals the frame width of [ADR-1006](../decisions/1006-the-core-outputs-palette-indexes-and-webgl2-draws-them.md) |
| [keyboard.ts](../../packages/web/src/lookups/keyboard.ts), in the web package | `KEY_MATRIX`: the 64 keys' positions. `JOYSTICK_BITS`. `POSITIONAL_KEY_MAP`, `SYMBOLIC_KEY_MAP` | [c64-keyboard-matrix.md](../references/c64-keyboard-matrix.md) | `keyboard.test.ts`: 64 keys on 64 distinct positions, each 0 to 7; every key a map names is a matrix key or a special key; the positional map reaches every matrix key and RESTORE |
| [palettes.ts](../../packages/web/src/lookups/palettes.ts), in the web package | `PALETTES`: Colodore, Pepto PAL, Pepto NTSC and VICE's, sixteen RGB values each | [palettes.md](../references/palettes.md) | `palettes.test.ts`: sixteen values from `0x000000` to `0xffffff` per palette; index 0 is black in all four; the default and the screenshot palette exist; every value equals the summary's table, which the test holds as text |
| [pixel-aspect.ts](../../packages/web/src/lookups/pixel-aspect.ts), in the web package | `PIXEL_ASPECT`: a pixel's width over its height for VICE's four video standards. `SYNC_OF_CHIP`: the standard of each chip of `VIC_GEOMETRY` | [pixel-aspect-ratio.md](../references/pixel-aspect-ratio.md) | `pixel-aspect.test.ts`: every value equals the summary's table, which the test holds as text; every value equals the summary's derivation, the square pixels a line over the chip's cycles a line times 8, rounded to eight decimals, with a row for each standard, which the test also holds as text; a standard for each chip of `VIC_GEOMETRY`, PAL for a PAL chip and NTSC or NTSCOLD for an NTSC one; each chip's row of the derivation has the chip's standard and the cycles a line of `VIC_GEOMETRY` |
| [vice-screens.ts](vice-screens.ts) | `VICE_SCREENS`: per VIC-II model, the border's width left and right of the display window and the first and last raster line of VICE's reference screenshots, in its default border mode. `VICE_WINDOW_WIDTH`, `VICE_WINDOW_FIRST_LINE` | [vice-testprogs.md](../references/vice-testprogs.md) | `vice-screens.test.ts`: a row for each model of `VIC_GEOMETRY`; every value equals the summary's table, which the test holds as text; the 6569's screen is 384 by 272 pixels, the size of VICE's PAL references, with the window's first line at row 35; its lines are within its frame; every border is a multiple of 8 pixels |
| [roms.ts](../../packages/web/src/lookups/roms.ts), in the web package | `ROM_DUMPS`: part number, size, SHA-1 and CRC32 of thirteen known dumps, with the number of sources of each hash | [rom-checksums.md](../references/rom-checksums.md) | `roms.test.ts`: every SHA-1 is 40 and every CRC32 8 lower-case hexadecimal digits; no hash appears twice; `size` equals `ROM_SIZES[kind]`; only the 1540 has one SHA-1 source, and only the 1540 and the C64 Games System KERNAL one CRC32 source. Where `C64_ROMS` is set, the folder holds all four files, each at its kind's size and named in the test's output by its dump's part number, or by its SHA-1 when the table lacks it; a missing file, a wrong size or a known dump of another kind fails it, and without the folder it is skipped with a message. Git tracks no file named as a ROM folder's, no `.rom` file, and no file whose SHA-1 is in the table or whose SHA-256 is in `packages/web/assets.lock.json` |
| [cartridge-types.ts](cartridge-types.ts) | `CARTRIDGE_TYPES`: the `.crt` hardware types 0 to 87. `GENERIC_START_MODES` | [formats-crt.md](../references/formats-crt.md) | `cartridge-types.test.ts`: 88 rows with `id` equal to the index; the eleven types the brief names first are marked `first` |
| [file-formats.ts](file-formats.ts) | Header and record layouts of `.d64`, `.g64`, `.tap`, `.t64`, `.crt`, `.sid` and `.p00`, with the `.d64`'s zones, sizes and error codes | [formats-disk.md](../references/formats-disk.md), [formats-tape.md](../references/formats-tape.md), [formats-crt.md](../references/formats-crt.md), [formats-sid.md](../references/formats-sid.md), [formats-prg-p00.md](../references/formats-prg-p00.md) | `file-formats.test.ts`: in each layout the fields are in order, do not overlap and end at the header's size; the `.d64` zones sum to 683, 768 and 802 sectors, and each variant's size is its sectors × 256, plus one byte per sector with error bytes; a `.g64` of 84 half tracks puts its first track at `$02AC`; every `.crt`, `.tap`, `.sid` and `.p00` field has the offset, size and type its summary's table gives, written in the test as numbers; the manual's sample `.crt` header and CHIP packet, `.tap` header and `.p00` header, held in the test as bytes, decode to the values the summaries give |

## The opcode table

The table is computed, not typed in, and three sources were read for it on 2026-12-06:

1. **64doc**, `$Id 1.8` of 1994-06-03: its matrix "6510 Instructions by Addressing Modes" gives each opcode's
   mnemonic, mode and its mark as documented, undocumented or jamming. [6510-cpu.md](../references/6510-cpu.md) names
   the document and quotes its timing tables but not the matrix, so the matrix was read from the document itself, at
   the URL the summary gives.
2. **"No More Secrets" v0.98**, through the overview table of
   [6510-unintended-opcodes.md](../references/6510-unintended-opcodes.md): the undocumented opcodes by name and mode.
3. **SingleStepTests** `6502/v1` at commit `2f6980a2d95757486c7bee24355c360e40e2a224`: the first 300,000 bytes of each
   of the 256 files, 186,553 tests, at least 549 per opcode. For every opcode the set of cycle counts, the number of
   write cycles and the program counter's advance were compared with the row.

`cycles`, `penalty` and `access` come from 64doc's timing tables by mode and class, as
[6510-cpu.md](../references/6510-cpu.md) quotes them.

The three agree on all 256 rows in mnemonic (allowing for the names below), mode, bytes, cycles and writes. Every
undocumented opcode of 64doc's matrix is in the "No More Secrets" list and the reverse, so no row rests on one of the
two alone. The points where the sources differ in wording, or where a summary marks its own data UNCONFIRMED:

| Rows | What differs or is unconfirmed | The table says | Settled by |
| --- | --- | --- | --- |
| `$E7` and its six siblings; `$4B`; `$9B` | Names: 64doc prints ISB, ASR and SHS; "No More Secrets" ISC, ALR and TAS | ISC, ALR, TAS | A name only |
| `$AB`; `$BB` | Names: "No More Secrets" calls `$AB` "LAX #imm"; 64doc's timing table calls `$BB` LAE | LXA, LAS, as 64doc's matrix | A name only |
| `$82`, `$C2`, `$E2` | 64doc marks them "jams very rarely"; "No More Secrets" lists them as NOP immediate | NOP `imm`, 2 cycles, stable | SingleStepTests: 2 cycles in every sampled test, none jams |
| `$9B` TAS | 64doc's list for the absolute indexed read table includes SHS, and its write list leaves it out; "No More Secrets" gives the write pattern, 5 cycles | `write`, 5 cycles | SingleStepTests: 5 cycles and one write in all 10,000 tests |
| `$BB` LAS | The summary marks its `4(+1)` cycles UNCONFIRMED. Lorenz's readme lists LAS with the unstable opcodes; "No More Secrets" names seven unstable opcodes and LAS is not one | `read`, 4 cycles, `index` penalty, stable | SingleStepTests: 4 or 5 cycles in all 10,000 tests |
| `$87`, `$97`, `$83`, `$8F` SAX; `$9C` SHY; `$9E` SHX; `$0B`, `$2B`, `$4B`, `$6B`, `$CB`; the 27 undocumented NOPs | The summary could not read their cycle columns in the PDF and marks them UNCONFIRMED | 64doc's count for the mode and class | SingleStepTests agrees on each |
| `$93`, `$9F` SHA; `$9B` TAS; `$9C` SHY; `$9E` SHX | `stability` is `high-byte`: the value written and the address depend on a page crossing and on RDY. The summary asks for its table to be checked against the document's page 48 | [The CPU design](../designs/cpu.md), section 9.3 | SingleStepTests for RDY high: all 50,000 tests' value and address. VICE's `CPU/sha`, `CPU/shs` and `CPU/shxy` for RDY low |
| `$8B` ANE; `$AB` LXA | `stability` is `magic`: the result depends on a constant no source fixes | `MAGIC`, and [the CPU design](../designs/cpu.md), section 9.4 | `$EE` is the only constant that satisfies all 10,000 tests of `8b.json`, and of `ab.json` |
| The 12 JAM rows | "No More Secrets": the opcode and the next byte are fetched, then nothing. SingleStepTests lists 11 cycles of reads | `cycles` 2, `access` `jam` | A convention; the bus pattern is in [the CPU design](../designs/cpu.md), section 9.5 |
| `$EB` | An undocumented opcode with a documented name | SBC `imm`, not documented | — |
| `$00` BRK | One byte long, yet it pushes the address two bytes on | `bytes` 1, `mode` `imp` | SingleStepTests' `00.json` |

## What else rests on unconfirmed data

| Table | What | Settled by |
| --- | --- | --- |
| `vic-cycles.ts` | **The 6567R8's sprite accesses.** The table follows VICE: sprite 0's pointer in cycle 59 and sprite 3's in cycle 65, with an idle access in cycle 10. Bauer's shortened 6567R8 diagram, as [vic-ii-bauer.md](../references/vic-ii-bauer.md) prints it, puts sprite 0's pointer in cycle 60 and sprite 3's in cycle 1, one cycle later. The 6569 and 6567R56A rows agree with Bauer's diagrams | E5's 6567R8 story: VICE's `VICII/spritedma` and its neighbours on that model, and the oracle |
| `vic-cycles.ts` | That the 8565 uses the 6569's table | E5, VICE's VIC-II test programs on the 8565 |
| `vic-cycles.ts` | The 6567R8's `x` is `$184` in both cycle 62 and cycle 63, as the summary's table has it | E5's 6567R8 story |
| `vic-cycles.ts` | `visiblePixelsPerLine`: Bauer's 403, 418 and 411 are each two fewer than the X coordinates from `firstVisibleX` to `lastVisibleX` span. The presenter's window, `visibleWindow` of the core's protocol, shows the whole span, which loses no pixel under any width the sources give: 402 to 405, and 408 for an FPGA core ([vic-ii-visible-width.md](../references/vic-ii-visible-width.md)) | A capture of a real chip's picture; no source read has one, and the issue that tracks it is #197 |
| `keyboard.ts` | The characters the C64 types with SHIFT, which `SYMBOLIC_KEY_MAP` uses, are in no summary | E4's input story: the same test through the symbolic map |
| `palettes.ts` | The terms under which the values may be shipped are stated by none of Colodore, Pepto and VICE | A licence question, in [the index of sources](../references.md); `NOTICE.md` credits all three |
| `palettes.ts` | `pepto-ntsc.vpl` prints some values unpadded: black as `0  0  0` and brown as `42 38 0` | Settled: the file at VICE's tag 3.10.0, commit `4d283a2e7dd59b7e378524878e81ecc7826b700c`, read on 2026-12-13 with SHA-256 `10763039b2282e24f737c6ffae40c92e68407e13a5eda76acfd67612591d2365`, holds the sixteen values of `peptoNtsc` |
| `roms.ts` | The 1540's SHA-1 and CRC32, and the C64 Games System KERNAL's CRC32, have one source: the file VICE ships. MAME's table, the second source of every other hash, lists the 1540's ROM only as its two halves and the C64 Games System's KERNAL only inside one 16,384-byte image ([rom-checksums.md](../references/rom-checksums.md)) | A published table that lists them; until then their `sha1Sources` or `crc32Sources` is 1. The ROM manager warns about any image that matches no dump, whatever the count, and never blocks it |
| `roms.ts` | That the 1541 file's halves are 325302-01 and 901229-05, and the 1540 file's 325302-01 and 325303-01 | Settled: MAME's 325302-01 and 901229-05 joined end to end have the 1541 file's CRC32, `57224cde`, and its 325302-01 and 325303-01 the 1540 file's, `718d42b1` ([rom-checksums.md](../references/rom-checksums.md)) |
| `cartridge-types.ts` | Types above 87 may exist in a later VICE | E7's cartridge framework story re-reads the manual at VICE's tag |
| `file-formats.ts` | `.tap`: the manual's prose says a 14-byte header, its table and example 20 | The table says 20; E7's Datasette story loads a real `.tap` |
| `file-formats.ts` | `.t64`: the byte order of the tape record's words is not stated | The table says little-endian; E7's `.t64` story reads a real file |
| `file-formats.ts` | `.sid` version 5: the address configuration in the high bits of `$7A` is not in the summary, so it is not in the table | E7's SID player story, from the specification |
| `file-formats.ts` | `.p00`: that the data after the header is a `.prg`'s content; and the `.prg` layout itself has no primary source | E7's `.prg` and `.p00` story |
