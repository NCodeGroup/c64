# Clocks, frame rates and video standards

Retrieved 2026-12-06.

## Sources

- Christian Bauer, "The MOS 6567/6569 video controller (VIC-II) and its application in the Commodore 64": https://www.cebix.net/VIC-Article.txt (read through WebFetch, first 100,000 of 131,954 characters; sections 2.2, 2.3, 3.4). Document version/date: UNCONFIRMED (not recorded).
- VICE source: `vice/src/c64/c64.h` lines 35-50 in https://github.com/VICE-Team/svn-mirror (head `72b2ec50a890083ab94f228015bf18904d01298d`, 2026-12-06).
- VICE manual TAP table (`vice/doc/vice.texi`, commit `b9fc3cb2a78c2fc8d1470ae10dcfca51989a2025`): timer clock rates by machine and video standard.
- Licence: article terms UNCONFIRMED; VICE is GPL (`COPYING` is GPLv2). The numbers are facts; only derivations are recorded here.

## What the emulator uses it for

The master timing: cycles per second, cycles per raster line, lines per frame (frame length in cycles), colour-clock-derived dot clock, and tape/drive timing.

## Facts from the sources

Bauer, VIC-II dimensions (section 3.4), verbatim rows:

```
 6567R56A | NTSC-M |  262  |   234   |   64    |    411
  6567R8  | NTSC-M |  263  |   235   |   65    |    418
   6569   |  PAL-B |  312  |   284   |   63    |    403
```
(columns: type, video system, number of lines, visible lines, cycles per line, visible pixels per line.)

Bauer on the clocks: section 2.2: "Its frequency is 1022.7 kHz (NTSC models) or 985.248 kHz (PAL models)." (the phi2 clock). Section 2.3: pixel clock "8.18 MHz (NTSC) or 7.88 MHz"; phi0 "1.023 MHz (NTSC) or 0.985 MHz (PAL) by dividing phi-IN by eight"; phi-COLOR "14.31818 MHz (NTSC) or 17.734475 MHz (PAL)" signals "of 3.579545 MHz and 4.43361875 MHz, respectively". The article "never gives a crystal frequency value" itself; the colour-clock input is generated from the crystal.

VICE `c64.h` constants: `C64_PAL_CYCLES_PER_SEC 985248`, `C64_PAL_CYCLES_PER_LINE 63`, `C64_PAL_SCREEN_LINES 312`; `C64_NTSC_CYCLES_PER_SEC 1022730`, `C64_NTSC_CYCLES_PER_LINE 65`, `C64_NTSC_SCREEN_LINES 263`; `C64_NTSCOLD_CYCLES_PER_SEC 1022730` (old NTSC: 64 cycles per line, 262 lines per Bauer's 6567R56A row; the VICE line count for old NTSC was not read: UNCONFIRMED). VICE computes the refresh rate as cycles per second divided by (lines x cycles per line).

## Derivation (arithmetic done here; the divisors are inferred, not quoted)

Using Bauer's colour-clock figures as the crystal frequencies:

- PAL: 17,734,475 Hz is the PAL crystal (4 x 4.43361875 MHz). Dot clock = 17,734,475 x 4 / 9 = 7,881,988.9 Hz (Bauer: 7.88 MHz). CPU phi2 = dot clock / 8 = 17,734,475 / 18 = 985,248.61 Hz (VICE uses the rounded integer 985248).
- NTSC: 14,318,181.8 Hz crystal (4 x 3.579545 MHz = 14.31818 MHz). Dot clock = 14,318,181.8 x 4 / 7 = 8,181,818 Hz (Bauer: 8.18 MHz). CPU phi2 = dot clock / 8 = 14,318,181.8 / 14 = 1,022,727.27 Hz. So NTSC is 1022727 Hz (nominal). VICE's `1022730` and the TAP table's `1022730` are rounded.
- That the dot-clock divisors are exactly 9/4 (PAL) and 7/4 (NTSC) of the crystal is derived from matching Bauer's rounded numbers, not read from a quote: UNCONFIRMED against a schematic or datasheet.

Frame rate = phi2 / (lines x cycles per line):

| Standard | Cycles/line | Lines | Cycles/frame | phi2 (Hz) | Frame rate |
|---|---|---|---|---|---|
| PAL (6569) | 63 | 312 | 19,656 | 985,248.61 | 50.1245 Hz |
| NTSC (6567R8) | 65 | 263 | 17,095 | 1,022,727.27 | 59.8261 Hz |
| NTSC old (6567R56A) | 64 | 262 | 16,768 | 1,022,727.27 | 60.9928 Hz |

PAL-N (Drean) and the VICE `vicii-drean` option exist (testbench options list), with a TAP timer clock of 1,023,440 Hz in the manual's table; VIC-II line/cycle figures for the Drean model were not read: UNCONFIRMED.

## Other clocks

- TAP timer clocks per machine (VICE manual): C64 PAL 985248 Hz, NTSC 1022730 Hz, PAL-N 1023440 Hz; VIC-20 PAL 1108405 Hz, NTSC 1022727 Hz; Plus/4 PAL 886724 Hz, NTSC 894886 Hz; PET 1000000 Hz.
- 1541 drive CPU clock: 1 MHz. Only an indirect confirmation was found: VICE `drivetypes.h` has "Clock frequency of this disk unit in 1MHz units" (`int clock_frequency`); the value for the 1541 was not read. The 1541's 6502 is conventionally clocked at 1 MHz from a 16 MHz crystal divided by 16: UNCONFIRMED against a primary source. Note it is not locked to the C64 clock, so the drive needs its own cycle accumulator.
- Raster line time: PAL 63 / 985248.61 = 63.94 microseconds; NTSC 65 / 1022727.27 = 63.55 microseconds (arithmetic).
