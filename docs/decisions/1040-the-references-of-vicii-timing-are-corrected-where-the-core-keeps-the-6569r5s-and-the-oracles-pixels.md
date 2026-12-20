# 1040. The references of `VICII/vicii_timing` are corrected where the core keeps the 6569R5's and the oracle's pixels

- **Status:** Accepted (amended by 1042)
- **Date:** 2026-12-15
- **Deciders:** Marcin Polewski
- **Amends:** 1038

## Context

The three programs of `VICII/vicii_timing`, `vicii_reg_timing.prg`, `-a5.prg` and `-ff.prg`, differ in the byte that
fills `$3400` to `$3FFF`: `$5A`, `$A5` and `$FF`. Each writes `$D011`, `$D016` and `$D021` on the lines of five text
rows, BMM, ECM, E+B, ROL and ASL, and ends by writing `$00` to `$D7FF`. VICE's list marks the three lines
`comment:unsafe reference`, and the only statements on how the references were made are two commit messages, that they
were tweaked "to match real c64 better" and "still need tweaking, its very hard to see on a CRT". The folder has no
capture of a 6569, only three photographs of a CRT that show an older program
([vice-vicii-captures.md](../references/vice-vicii-captures.md), "How the references were made" and "The photographs of
vicii_reg_timing").

The screenshot of each program differs from its reference in 45 pixels, in the same places in all three, in three
groups (the planning run of 2026-12-15 on the patched Open ROMs and on the oracle;
[vice-vicii-captures.md](../references/vice-vicii-captures.md), "The 45 pixels of vicii_reg_timing"):

- **After a write that clears BMM, 7 pixels,** column 109 of rows 172 to 178. The core shows the text mode from the
  sixth pixel of the step after the write (the VIC-II's design, Q14); the reference and the oracle show the bitmap's
  pixel there, and the text mode from the seventh.
- **After a write that clears ECM, 32 pixels,** columns 120 to 127 of rows 180 to 186. The core reads the g-access of
  the step after the write with ECM's mask (Q13) and draws the bytes at `$3001` to `$3007`; the reference and the oracle
  draw the bytes at `$3201` to `$3207`, which VICE's and the oracle's g-access read, since both take ECM from the
  written register alone.
- **In the first pixels past the window, 6 pixels,** column 353 or 355 of rows 197, 201, 202, 205, 209 and 210, in the
  ROL and ASL rows, whose write of `$D016` in cycle 56 clears CSEL and sets MCM while the border stays open. The core
  and the oracle draw black there, the second pixel of a multicolour pair; the reference draws the background, orange.
  The border is not the cause: in every write of `$D016` that changes CSEL in cycles 55 to 58 the oracle and VICE take
  the same pixels into the border. VICE's `draw_graphics` loads its shift register at the pixel of XSCROLL in every
  cycle, also in cycle 58, where it loads zeros, so a pair 00 starts there; the oracle loads nothing after cycle 57
  and the core only after a g-access. This is read from VICE's code and fits the core's pixels, and no run of VICE has
  shown it.

## Decision

1. **A cleared BMM and a cleared ECM show the core's pixels in these three programs,** as ADR-1038's second decision
   gives for the 6569R5. The three programs have no capture of their own, so this rests on the captures of
   `VICII/videomode`, whose writes are of the same kind: both captured 6569s show the sixth pixel after a cleared BMM in
   `videomode2.prg` and `videomode-w.prg`, and the 6569R5's shows the core's g-access after a cleared ECM in
   `videomode-v.prg`, `videomode-x.prg` and `videomode-z.prg`. A capture of a 6569R5 that runs one of the three programs
   settles the 39 pixels.
2. **Where no capture shows the pixel and the core draws what the oracle draws, the reference is corrected,** for the
   6 pixels of the third group, until a capture of a 6569 shows whether the pixel of XSCROLL in cycle 58 is the
   background's ([#264](https://github.com/NCodeGroup/c64/issues/264) tracks the capture). The core keeps the
   oracle's pixels, and VICE's reload in cycle 58 stays out of the core.
3. **A correction is a list of runs of pixels,** as ADR-1038's fifth decision says: `VICII_CORRECTIONS` in
   `test/vice/vicii-programs.ts` gives them, and the three lines of `test/vice/vicii.txt` expect `adr 1040`. Each of
   the three programs takes these 27 runs, each written as the palette indexes of its pixels:

   | Rows | From column | Pixels | Rule |
   | --- | --- | --- | --- |
   | 172 to 178, one run each | 109 | `0` in `vicii_reg_timing.prg`, `f` in the `-a5` and `-ff` programs | 1 |
   | 180 | 121 and 125 | `0` | 1 |
   | 181 and 182 | 121 and 125 | `f00` | 1 |
   | 183 and 184 | 120 and 124 | `00f` | 1 |
   | 185 | 120 and 124 | `ff` | 1 |
   | 186 | 122 and 126 | `0` | 1 |
   | 197, 205 | 353 | `0` | 2 |
   | 201, 202, 209, 210 | 355 | `0` | 2 |

4. **`test/vice/open-roms-vicii-timing.test.ts` runs the three programs on the Open ROMs on every push** and checks
   that each differs from its reference in 45 pixels and equals it with the correction drawn over it. The programs draw
   with a font of their own, so no pixel of the screen depends on the character generator, and the run needs no
   Commodore ROM.

## Options considered

- **Change the core to the reference's pixels.** Rejected: the 6569R5's captures show the core's pixels in the programs
  of `VICII/videomode` that clear the same bits, and the third group would add a load in cycle 58 that no capture
  and no oracle shows.
- **Keep the three lines as a Bug.** Rejected: a `bug` line names an open Bug, and no change of the core closes these
  pixels.
- **Correct the references in those pixels, by the rules above (chosen).**

## Consequences

- Each of the three lines proves every pixel of its screen: the 45 corrected ones against what the core draws, which
  the captures of `VICII/videomode` and the oracle support, and the rest against the reference.
- The first and the second group rest on the captures of other programs. The third rests on the core's and the oracle's
  agreement and on VICE's code alone. A capture of a 6569R5 running `vicii_reg_timing.prg`
  ([#264](https://github.com/NCodeGroup/c64/issues/264)) ends the correction of each group where it shows the core's
  pixels, and decides the core where it shows the reference's.
- On the oracle, `-a5.prg` and `-ff.prg` differ from their references in column 109 of rows 188 to 194 too, where the
  core shows the reference's pixel. The correction leaves those pixels alone.

## References

- [vice-vicii-captures.md](../references/vice-vicii-captures.md), "How the references were made", "The photographs of
  vicii_reg_timing" and "The 45 pixels of vicii_reg_timing".
- [The VIC-II's design](../designs/vic-ii.md), section 15, Q13, Q14 and Q21.
- [ADR-1038](1038-the-captured-6569r5-decides-where-6569s-differ-and-corrects-a-drawn-reference.md): The captured 6569R5
  decides where 6569s differ, and corrects a reference drawn to match a C64.
