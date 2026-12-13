# The width of the 6569's visible picture

Retrieved 2026-12-13 with `curl`, the Stack Exchange answers through the Stack Exchange API. No source below is a
capture of a real chip's pixels; the last section says what such a capture would settle.

## Sources

- Christian Bauer's article, section 3.4, as the copy at <http://www.zimmers.net/cbmpics/cbm/c64/vic-ii.txt> prints it,
  lines 776 to 792: SHA-256 `073fc5cd3572878edb9c7756809f7159d548fa76f9c27d054a58c9623af566e3`. The summary
  [vic-ii-bauer.md](vic-ii-bauer.md) holds the same table.
- Retrocomputing Stack Exchange, "VIC-II Border Flip Flop Comparison Values",
  <https://retrocomputing.stackexchange.com/questions/31232/vic-ii-border-flip-flop-comparison-values>: answer 31233 by
  Justme, created 2025-02-05, read through
  <https://api.stackexchange.com/2.3/questions/31232/answers?site=retrocomputing&filter=withbody>, SHA-256
  `7882693d3fdcaabc1e59f21dba60890c4a2aa66cd7c26fc38cb2d830770d9f69`.
- Retrocomputing Stack Exchange, "Visible resolution of C64 video output, including borders",
  <https://retrocomputing.stackexchange.com/questions/7128/visible-resolution-of-c64-video-output-including-borders>:
  answers 7131 by Omar and Lorraine (last edited 2018-07-30), 7132 by Raffzahn (last edited 2019-02-09) and 7142 by
  JimmyB, read through
  <https://api.stackexchange.com/2.3/questions/7128/answers?site=retrocomputing&filter=withbody>, SHA-256
  `6f0295645c3c493dc7671f95c5928297c6a2d42624adba6222afe1d514df0afe`.
- MJoergen, "C64MEGA65", `doc/graphics.md` at `cc94ac843b2ed38107a07d29d19c3c23bace4605` (committed 2024-01-15), of
  <https://github.com/MJoergen/C64MEGA65>: SHA-256 `c06ef4bec256d239771c8e5f2c4e2b68006e76b4b07ba69d545c30242156a151`.
  It measures the output of the MiSTer C64 core, an FPGA re-implementation, not a VIC-II.
- Forum64, "Maximal darstellbarer Bereich des (PAL) VIC-II", <https://www.forum64.de/index.php?thread/154473>, and
  "Monitor-Geometrie einstellen mit Borderpolizei (PAL)", <https://www.forum64.de/index.php?thread/155345>. The site
  answers a scripted fetch of 2026-12-13 with a Cloudflare challenge page and HTTP 403, so only the text a web search
  returned for each was read, never the threads: what is quoted below is a search snippet.
- codebase64, "Visible area", <https://codebase64.org/doku.php?id=base:visible_area>. The page answers HTTP 404 on
  2026-12-13; the figure below is the MEGA65 note's report of it, not a reading of the page.

## Licence

Bauer's article states none ([the index of sources](../references.md)). The Stack Exchange answers are CC BY-SA 4.0 by
the site's convention; the line was not seen on them. `C64MEGA65` is GPL-3.0 by its `LICENSE` file. Each is quoted
briefly for its facts, and the arithmetic below is done here.

## Facts

- Bauer, section 3.4: the 6569 has 312 lines, 284 visible lines, 63 cycles a line and 403 "Visible pixels/line", and
  its "First visible X coo." is 480 (`$1e0`) and its "Last visible X coo." 380 (`$17c`). Its X coordinates "run up to
  `$1ff` (only `$1f7` on the 6569) within a line, then comes X coordinate 0", so the line has 504 of them.
- Justme: "the left border is 6 characters or 48 pixels wide. And the right border is known to be 36 pixels wide ...
  That adds up to 404 pixels of non-blanked video. Some sources say 403, which may be true if one white pixel before
  good video is ignored". Also: "a TV does not show you the full horizontal active portion, but it will crop left and
  right a bit", and the C64 image sits right of centre, as "there is more left border than right border".
- Omar and Lorraine: 63 cycles are 504 pixels, and the horizontal blanking "takes around 101 pixels. So the total
  horizontal "resolution" is 403 pixels"; it says its numbers "were mostly taken from" a page it links, which was not
  read.
- Raffzahn: no pixel count follows from the signal alone, because what is visible "does not depend on any definition
  but is how an individual TV set is adjusted"; of a PAL line's 64 µs, 52 µs are "a potential visible signal", which
  at 0.127 µs a pixel is 415.38 pixel times. JimmyB quotes Bauer's table.
- The MEGA65 note: the core's frame is 504 × 312 pixels, its horizontal sync starts at pixel 0, its left border at 89
  and its right border ends at 497, so the "visible (non-blanked) area is 408x312 pixels", the borders "widened with 2
  pixels each" against Bauer's 48 and 36. It compares Bauer's figures to "404x284" and reports codebase64's total
  visible area as "402x292 pixels". Its MiSTer framework crops to 382 × 270.
- Forum64, by its snippets: "nennt 403 x 284 Pixel als maximal anzeigbaren Bereich", and its author measured "am
  Monitor mit einem Lineal" and counted columns with the program Borderpolizei, then concluded "Der VIC-II kann maximal
  einen Bereich von 403 x 285 Pixel anzeigen" and "in der Praxis maximal 392 x 275 Pixel"; the second thread says "Im
  rechten Rahmen gibt der C64 maximal 37 Pixel aus". UNCONFIRMED: the threads were not read, and a monitor's own
  adjustment sets what it shows.

## Derivation

Arithmetic done here. On the 6569, the X coordinates from `$1e0` to `$1f7` are 24 and those from 0 to `$17c` are 381, so
the span from Bauer's first to last visible X coordinate is 405 pixels, two more than the 403 he prints beside it. The
same two-pixel gap holds for the 6567R8, from `$1e9` through `$1ff` and 0 to `$18c` (23 + 397 = 420, against 418), and
for the 6567R56A, from `$1e8` through `$1ff` and 0 to `$184` (24 + 389 = 413, against 411)
([vic-ii-bauer.md](vic-ii-bauer.md), `VIC_GEOMETRY` in `packages/core/src/lookups/vic-cycles.ts`). The sources give five
widths for one line: 402 (codebase64, by report), 403 (Bauer, Omar and Lorraine, the Forum64 snippet), 404 (48 + 320 +
36), 405 (Bauer's X coordinates) and 408 (a core's output).

## What the emulator uses it for

The presenter's window, `visibleWindow` of `@ncode-c64/core/protocol`, shows the whole span, 405 columns, and loses
none of the widths above. Nothing in the emulation depends on it: the frame is 504 pixels wide whichever width the
presenter crops to.

## Open

- Whether the chip's visible picture is 403, 404 or 405 pixels wide: UNCONFIRMED. Every figure above derives from
  Bauer's two tables or from a person's reading of an analogue picture, and none is a count of a real chip's pixels.
  What settles it is a capture of a real 6569's output, such as through a capture card at one sample per pixel, of a
  program that draws sprites at known X coordinates, so the first and last columns that carry them are counted. A
  person with the hardware does that; the issue that tracks it is #197.
