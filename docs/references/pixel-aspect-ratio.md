# The pixel aspect ratio of the VIC-II's picture

Retrieved 2026-12-13: the VICE files with `curl` from `raw.githubusercontent.com`, the Stack Exchange answers through
the Stack Exchange API, and the other pages with `curl`.

## Sources

- VICE `vice/src/viciisc/vicii.c` at tag 3.10.0, commit `4d283a2e7dd59b7e378524878e81ecc7826b700c`, of
  <https://github.com/VICE-Team/svn-mirror>: 736 lines, SHA-256
  `e61451296c0084b8506bf808a1fcac6109fca81bc3c126fa75f68231ad7c09ba`.
- VICE `vice/src/arch/gtk3/opengl_renderer.c` at the same commit, SHA-256
  `1feb8e33b9c6946d6c0325c515fcd071b246c8eced115cc593da5d15397c1253`.
- The page `vicii.c` names as its basis, <http://codebase64.com/doku.php?id=base:pixel_aspect_ratio>. On 2026-12-13 it
  answers "This page does not exist anymore", and the export of its one old revision listed, `rev=1429238001`, returns
  the same page. TeaRex's answer below links a Wayback Machine copy of 2024-07-25,
  <https://web.archive.org/web/20240725035135/https://codebase64.org/doku.php?id=base:pixel_aspect_ratio>, which was
  not read: the fetch of 2026-12-13 got no answer from `web.archive.org`.
- Chris Pirazzi, "Programmer's Guide to Video Systems", <https://lurkertech.com/lg/video-systems/>, the page as served
  on 2026-12-13, `Last-Modified: Fri, 06 Oct 2023 16:56:48 GMT`, SHA-256
  `5d8e615578f3ae9646a01b3a4b9dc7d9cb23514fb56afed350ecc1dd27c431ba`.
- Wikipedia, "PAL", <https://en.wikipedia.org/wiki/PAL>, section "PAL-N (Argentina, Paraguay, and Uruguay)", the
  wikitext as fetched 2026-12-13 with `action=raw`, SHA-256
  `0229830dff351d0d8f448b95500d3d4df10c64fb73d85d77d5bf7d580580988f`.
- Retrocomputing Stack Exchange, "Are pixels on the Commodore 64 square?",
  <https://retrocomputing.stackexchange.com/questions/13870/are-pixels-on-the-commodore-64-square>: answer 30011 by
  TeaRex, revision 7 of 2025-11-05, and answer 13872 by Tommy, last edited 2020-02-20, read through
  <https://api.stackexchange.com/2.3/questions/13870/answers?site=retrocomputing&filter=withbody>.

## Licence

Both VICE files say "either version 2 of the License, or (at your option) any later version" in their headers, lines
11 to 14 of `vicii.c` and 13 to 15 of `opengl_renderer.c`. The four numbers are copied as facts about VICE's output,
and no code is copied. Pirazzi's page says "All text and images copyright 1999-2023 Chris Pirazzi unless otherwise
indicated". The Stack Exchange answers and the Wikipedia page are CC BY-SA 4.0 by their sites' convention; the line
was not seen on them. Each of these is quoted briefly for its facts, and the derivation below is arithmetic done here.

## What the emulator uses it for

The presenter's letterbox. The picture's shown width is its width in pixels times the ratio, for its height in pixels.

## Facts

- `vicii.c`, lines 135 to 155: the comment "return pixel aspect ratio for current video mode / based on
  http://codebase64.com/doku.php?id=base:pixel_aspect_ratio", then `vicii_get_pixel_aspect()`, which returns, by the
  resource `MachineVideoStandard`, this table:

  | Video standard | Returned |
  | --- | --- |
  | `MACHINE_SYNC_PAL` | `0.93650794f` |
  | `MACHINE_SYNC_PALN` | `0.90769231f` |
  | `MACHINE_SYNC_NTSC` | `0.75000000f` |
  | `MACHINE_SYNC_NTSCOLD` | `0.76171875f` |

  Any other standard returns `1.0f`.
- `vicii.c`, line 195, in `vicii_set_geometry()`: `vicii.raster.geometry->pixel_aspect_ratio =
  vicii_get_pixel_aspect();`.
- `opengl_renderer.c`, lines 794 to 808: `emulated_aspect = (float)context->current_frame_width /
  (float)context->current_frame_height;`. Then, in the "true" aspect mode, `emulated_aspect *=
  context->pixel_aspect_ratio;`. The picture is scaled down in X when `emulated_aspect` is less than the viewport's
  width over its height, and in Y otherwise. So the ratio is a pixel's width over its height.
- Which chip runs which standard in VICE: the 6569 PAL, the 6567R8 NTSC and the 6567R56A NTSCOLD
  ([vice-testprogs.md](vice-testprogs.md), "Reference screenshots"). The 6572 is the PAL-N chip, with 312 lines and 65
  cycles a line by VICE's table ([vic-ii-models.md](vic-ii-models.md)).
- Cycles a line: 63 on the 6569, 64 on the 6567R56A and 65 on the 6567R8 ([vic-ii-bauer.md](vic-ii-bauer.md),
  [vic-ii-models.md](vic-ii-models.md)). The VIC-II draws 8 pixels a cycle: its dot clock is eight times phi2
  ([clocks-and-video-standards.md](clocks-and-video-standards.md)).
- Pirazzi, "The 480i/60 M Video System": "Rate 60 M fields per second", "Total Lines Per Frame 525", scanning
  "Field-based (2:1 interleaved)"; its square-pixel sampling has "640 points, spaced at exactly 12 3/11 MHz". From
  "Frame Rate or Field Rate and the Magic M": "If you see 60 M , then it's 60/1.001."
- Pirazzi, "The 576i/50 Video System": "Rate 50 fields per second", "Total Lines Per Frame 625", scanning "Field-based
  (2:1 interleaved)"; its square-pixel sampling has "768 points, spaced at 14.75 MHz".
- Wikipedia, "PAL": PAL-N "employs the 625 line/50 field per second waveform of PAL-B/G, D/K, H, and I".
- TeaRex's answer: "the pixel aspect ratio for a PAL C64 is a much simpler value. It is 59:63." Its table gives
  "C64,C128", "NTSC", "3:4" and "C64,C128", "PAL", "59:63", where "118:71" means "118 lines high equals 71 pixels
  wide", so each is a pixel's width over its height. For NTSC it derives: "the NTSC C64’s pixel aspect ratio comes out
  as (135/11)/(90/11)/2, exactly 3:4 or 0.75". It withdraws its first PAL value, "663750:709379, which comes out at
  about 0.93568", because "the PAL C64 uses a slightly non-standard line frequency". It gives no value for PAL-N or
  for the 6567R56A.
- Tommy's answer: "Your screen will have a PLL of some sort to bring itself into synchronisation with the horizontal
  sync period, but often that'll result in the line contents being slightly stretched or slightly compressed".

## Derivation

Arithmetic done here from the facts above. A screen locks its sweep to each line's sync, so a whole line of the
VIC-II, its cycles a line times 8 pixels, spans the screen's width, whatever the VIC-II's own line period. A square
pixel is as wide as the standard's square-pixel sampling makes it:

- 576i/50: 625 lines times 25 frames a second, 50 fields of 2:1 interlace, is 15,625 lines a second, a line of 64 µs.
  At 14.75 MHz that is 944 square samples a line.
- 480i/60 M: 525 lines times 30/1.001 frames a second is 15,734.27 lines a second, a line of 1.001/15,750 s, about
  63.56 µs. At 12 3/11 MHz, 135/11 MHz, that is 135/11 × 1,001,000/15,750 = 780 square samples a line.
- The VIC-II's picture is not interlaced: a line is as tall as two lines of the interlaced frame, so a square pixel is
  twice as wide: 472 a line on 625/50 and 390 a line on 525/60 M.

The ratio, a pixel's width over its height, is the square pixels a line over the VIC-II's pixels a line:

| Video standard | Chip | Scan | Square pixels a line | Cycles a line | VIC-II pixels a line | Ratio |
| --- | --- | --- | --- | --- | --- | --- |
| `PAL` | 6569 | 625/50 | 472 | 63 | 504 | 59/63 = 0.936507936… |
| `PALN` | 6572 | 625/50 | 472 | 65 | 520 | 59/65 = 0.907692307… |
| `NTSC` | 6567R8 | 525/60 M | 390 | 65 | 520 | 3/4 = 0.75 |
| `NTSCOLD` | 6567R56A | 525/60 M | 390 | 64 | 512 | 195/256 = 0.76171875 |

Rounded to eight decimals, each ratio is the value `vicii_get_pixel_aspect()` returns for its standard. TeaRex's answer
gives the same ratios for the PAL and the NTSC C64, 59:63 and 3:4. So VICE's four values are confirmed: PAL and NTSC
by a second source and by the derivation, PAL-N and old NTSC by the derivation alone.

A pixel's time measured against the standard's line period instead, a PAL pixel of 1/7.881989 MHz against a square
one of 1/7.375 MHz, half of 14.75 MHz, gives 663,750/709,379, about 0.93568: the value TeaRex's answer withdraws. It
differs from 59/63 by less than 0.1 percent. The lookup takes VICE's values, which follow the screen's lock to the
line's sync that Tommy's answer describes.
