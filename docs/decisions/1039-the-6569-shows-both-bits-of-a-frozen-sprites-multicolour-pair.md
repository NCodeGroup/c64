# 1039. The 6569 shows both bits of a frozen sprite's multicolour pair

- **Status:** Accepted (amended by 1041)
- **Date:** 2026-12-15
- **Deciders:** Marcin Polewski

## Context

`VICII/spritefetchbug/test-136-2a.prg` of VICE's test programs shows eight multicolour sprites, expanded in X and Y, in
42 raster lines with the side border open. Sprite 0 is at X `$136`, so it takes the last pair of bits of each line of
its data at X 354, one pixel before its shift register freezes for its own data cycles, and the pair shows for 8 pixels,
X 354 to 361, the screenshot's columns 362 to 369 ([the VIC-II's design](../designs/vic-ii.md), section 18). In the 20
rows whose pair has its second bit set, VICE's reference shows the pair's first bit alone in those pixels, sprite 0's
own colour for "11" and nothing for "01", and the core shows both bits, the colour of `$D026` or of `$D025`: 160 pixels,
on Commodore's ROMs and on the Open ROMs alike, since the program writes its sprites' data itself
([vice-testprogs.md](../references/vice-testprogs.md), "`VICII/spritefetchbug`").

The folder's readme gives both pictures, each with a machine. It quotes VICE's bug 217, that at this position "On real
C64, C128 and x64 the sprite bug is no longer multicolor, however that's not the case on x64sc", and two answers to it:
"I cannot reproduce this on my x64 (6569R3). The bug is multicolor on my c64 exactly like in x64sc", and "The bug can be
reproduced on a C64C". It ends "TODO: more testing, collect results and relate to chip revision(s)". The bug's last
comment explains the other picture as a race in the chip, in which the data bus's bit 7 of the cycle before races the
sprite's next bit, and names no revision. Neither the readme nor the folder's history says what drew the reference, and
VICE's list compares it with a run as a 6569 and with a run as an 8565. The oracle and VICE's source at the tag
[vice.md](../references/vice.md) pins draw both bits, as the core does; VICE was not run.

## Decision

1. **The readme's 6569R3 is the measurement of the 6569.** It names the machine, the chip's revision and what its screen
   shows, as [ADR-1037](1037-a-measurement-of-the-6569-corrects-a-vice-reference-screenshot.md)'s first decision asks of
   a measurement, and no source names a 6569 that shows the reference's pixels: the bug report's "real C64" has no chip
   named. The core keeps what the 6569R3 shows: a frozen shift register shows both bits of the multicolour pair it took
   last.
2. **`VICII/spritefetchbug/test-136-2a.prg` takes this record's correction:** runs of 8 pixels from column 362, as
   [ADR-1038](1038-the-captured-6569r5-decides-where-6569s-differ-and-corrects-a-drawn-reference.md)'s fifth decision
   writes a run, `00000000`, black, in rows 43, 44, 51, 52, 59, 60, 67, 68, 75 and 76, whose pair is "01", and
   `11111111`, white, in rows 47, 48, 55, 56, 63, 64, 71, 72, 79 and 80, whose pair is "11". `test/vice/vicii.txt`
   expects `adr 1039` of its line, and `VICII_CORRECTIONS` in `test/vice/vicii-programs.ts` gives the runs.
3. **A capture ends the correction,** as ADR-1037's fourth decision and ADR-1038's second say: a capture of a 6569R5
   running the program that shows the reference's pixels, or every captured 6569 showing them. The core then shows what
   the capture shows.
4. **The 8565 is not decided here.** The line of VICE's list that names `vicii-new` is E5's.

## Options considered

- **Show the reference's pixels on the 6569.** Rejected: the one 6569 a source names shows the pair, and no source gives
  the rule of the other picture. The reference shows one position of one sprite whose pointer has bit 7 clear, where a
  cleared second bit, a pixel drawn without multicolour and the data bus's bit 7 in the second bit's place look alike,
  and the readme lists further positions that show it on a C64C.
- **Keep the line as a Bug.** Rejected: a `bug` line names an open Bug, and no fix of the core closes this one.
- **Correct the reference in the 160 pixels, by the readme's 6569R3 (chosen).**

## Consequences

- The line proves every pixel of the program's screen: the 160 against the pair the 6569R3 shows, the others against
  VICE's reference, among them the 8 pixels a frozen pair shows for.
- The correction rests on one sentence about one 6569R3, written in 2011, and on VICE's source as read, not run. A
  capture of the program on a 6569 settles it.
- `test/vice/open-roms-spritefetchbug.test.ts` compares the sprites' rows below the screen's first text row with the
  corrected reference on the Open ROMs on every push, so a change of what a frozen sprite shows fails the test job, and
  not the ROM tests alone.
- By the readme a C64C shows the reference's pixels, so E5 needs the rule of the race from a source that gives it, at
  more positions than the reference shows.

## References

- [vice-testprogs.md](../references/vice-testprogs.md), "`VICII/spritefetchbug`" and "The VIC-II programs".
- [The VIC-II's design](../designs/vic-ii.md), section 18 and Q20.
- [ADR-1037](1037-a-measurement-of-the-6569-corrects-a-vice-reference-screenshot.md) and
  [ADR-1038](1038-the-captured-6569r5-decides-where-6569s-differ-and-corrects-a-drawn-reference.md).
