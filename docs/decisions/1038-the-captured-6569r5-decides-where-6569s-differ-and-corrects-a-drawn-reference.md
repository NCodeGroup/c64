# 1038. The captured 6569R5 decides where 6569s differ, and corrects a reference drawn to match a C64

- **Status:** Accepted (amended by 1040)
- **Date:** 2026-12-15
- **Deciders:** Marcin Polewski
- **Amends:** 1037

## Context

[ADR-1037](1037-a-measurement-of-the-6569-corrects-a-vice-reference-screenshot.md) corrects a reference screenshot where
a measurement of the 6569 contradicts it. It says "A reference is a screenshot of VICE, not a capture of a C64", gives a
correction as one byte of graphics in two colours, and ends a correction when a capture of a 6569 shows the reference's
pixels. The references of `VICII/videomode` are no screenshots of VICE: by the folder's readme they "were crafted to
match the supposed expected results", each "matched against my breadbox(m1) (gpz,17/12/2025)"; VICE's list marks their
lines `comment:unsafe reference`; and the readme says a split's delay "may depend on the type of VICII, and the
temperature of the chip" ([vice-vicii-captures.md](../references/vice-vicii-captures.md), "How the references were
made").

Five of the seven references differ from the core's screen, in three ways (vice-vicii-captures.md, "The core's
differences on the captures"; the pixels are those of the planning run of 2026-12-15 on the patched Open ROMs):

- **After a write that clears ECM,** the g-access reads with ECM's mask (the VIC-II's design, Q13). The folder's capture
  of a 6569R5 shows the core's pixels in `videomode-v.prg`, `videomode-x.prg` and `videomode-z.prg`; its capture of a
  6569R1 shows the reference's in `videomode-v.prg` and `videomode-z.prg` and decides neither in `videomode-x.prg`.
- **After a write that clears BMM,** the core shows the mode from the sixth pixel of the next step (Q14), as the
  reference of `videomode-y.prg` does; the references of `videomode2.prg`, `videomode-v.prg`, `videomode-w.prg` and
  `videomode-x.prg` show it from the seventh. Both captures show the sixth in `videomode2.prg` and `videomode-w.prg`,
  the 6569R5's in `videomode-x.prg`, and neither decides `videomode-v.prg`'s pixel, whose write is the one of
  `videomode-y.prg`: `$1B` over `$3B` in `$D011`, with `$D8` in `$D016`.
- **`videomode-w.prg`'s reference is older than its program.** The program at the pin, changed 2025-12-20 (`3d4cbce`),
  writes 7 to `$D022` and 5 to `$D023`; the reference, changed last on 2016-05-29 (`b3f86ac`), shows 1 and 2, white and
  red, in the 79 pixels of row 105 that take those two colours, in the same pairs of bits.

## Decision

1. **A reference is what its folder's readme and history say it is:** a screenshot of VICE, or a picture drawn to match
   a C64. ADR-1037's first decision holds for both.
2. **Where captures of two 6569s differ, or the 6569R5's alone decides, the 6569R5's capture decides.** The core draws
   what it shows, and a reference that shows other pixels is corrected there. A capture ends a correction, as ADR-1037's
   fourth decision says, only when it is of a 6569R5, or when every captured 6569 shows the reference's pixels.
3. **Where two references of one folder show one write differently** and no capture decides between them, the core
   keeps the pixel that the captures show for that kind of write elsewhere, and the reference that shows the other is
   corrected.
4. **Where a program's own writes contradict its reference,** the correction draws the colours the program writes.
5. **A correction is a list of patches,** each a byte of graphics in two colours or a run of pixels: a row, the first
   column and one palette index for each pixel. `VICII_CORRECTIONS` in `test/vice/vicii-programs.ts` gives the list, and
   the ROM tests draw it over the reference in its order.
6. **Five references of `VICII/videomode` take this record's corrections,** each run written as the palette indexes of
   its pixels:

   | Program | Row | From column | Pixels | Ground |
   | --- | --- | --- | --- | --- |
   | `videomode2.prg` | 110 | 149 | `6` | Both captures (ADR-1037) |
   | `videomode-v.prg` | 100 | 232 | `ee22` | The 6569R5's capture (2) |
   | `videomode-v.prg` | 100 | 239 | `6` | The 6569R5's capture (2) |
   | `videomode-v.prg` | 105 | 189 | `7` | `videomode-y.prg`'s reference (3) |
   | `videomode-w.prg` | 100 | 237 | `6` | Both captures (ADR-1037) |
   | `videomode-w.prg` | 105 | 205 | `555`, then `7755` 19 times | The program's writes (4) |
   | `videomode-x.prg` | 105 | 134 | `22` | The 6569R5's capture (2) |
   | `videomode-x.prg` | 105 | 285 | `e` | The 6569R5's capture (2) |
   | `videomode-z.prg` | 105 | 216 | `2` | The 6569R5's capture (2) |
   | `videomode-z.prg` | 105 | 221 | `3` | The 6569R5's capture (2) |
   | `videomode-z.prg` | 105 | 223 | `3` | The 6569R5's capture (2) |

## Options considered

- **Draw what each reference shows.** Rejected: no one rule shows `videomode-v.prg`'s pixel after its cleared BMM and
  `videomode-y.prg`'s, and the g-access the references of `videomode-v.prg` and `videomode-z.prg` show after a cleared
  ECM is the 6569R1's, where `VICII/split-tests/modesplit` passes with the 6569R5's (Q13).
- **Model the 6569R1 beside the 6569R5.** Rejected: one capture of each screen is the only source of the difference,
  and no source gives its rule.
- **Keep the five lines as Bugs.** Rejected: a `bug` line names an open Bug, and no fix of the core closes these.
- **Correct the references in those pixels, by the rules above (chosen).**

## Consequences

- Each of the five lines proves every pixel of its screen: the corrected ones against what the core draws there, which
  the captures and the folder's other references support, and the others against the reference.
- `videomode-v.prg`'s pixel in row 105 rests on `videomode-y.prg`'s reference alone: a capture of a 6569R5 that decides
  it settles it.
- A reference of `videomode-w.prg` made from the program at the pin ends its correction in row 105.

## References

- [vice-vicii-captures.md](../references/vice-vicii-captures.md), "How the references were made", "When each file was
  made" and "The core's differences on the captures".
- [The VIC-II's design](../designs/vic-ii.md), section 15, Q13 and Q14.
- [ADR-1037](1037-a-measurement-of-the-6569-corrects-a-vice-reference-screenshot.md): A measurement of the 6569 corrects
  a VICE reference screenshot.
