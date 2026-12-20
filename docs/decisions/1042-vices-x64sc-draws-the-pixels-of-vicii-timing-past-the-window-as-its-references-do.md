# 1042. VICE's x64sc draws the pixels of `VICII/vicii_timing` past the window as its references do

- **Status:** Accepted
- **Date:** 2026-12-16
- **Deciders:** Marcin Polewski
- **Amends:** 1040

## Context

[ADR-1040](1040-the-references-of-vicii-timing-are-corrected-where-the-core-keeps-the-6569r5s-and-the-oracles-pixels.md)
corrects the references of the three programs of `VICII/vicii_timing` in 45 pixels each. Its third group, 6 pixels past
the window in the ROL and ASL rows, rests on the core's and the oracle's agreement: its context reads from VICE's code
that `draw_graphics` loads the shift register in cycle 58 from zeros, which starts a pair of the background there, as
the references show it, and says that "no run of VICE has shown it", and a consequence says that the group rests "on
VICE's code alone". VICE's `testbench/c64-testlist.in` lists each program twice, with `vicii-old` and with `vicii-new`,
all six lines with `comment:unsafe reference` ([vice-vicii-captures.md](../references/vice-vicii-captures.md), "The 45
pixels of vicii_reg_timing").

In a planning session's run of 2026-12-16, x64sc, built headless at the tag [vice.md](../references/vice.md) pins, runs
the six lines on the Open ROMs, with the command line vice.md gives for a run without Commodore's ROMs. As a 6569 it
draws each reference's pixels in all 45, the background, orange, in the third group's six among them: the screenshot of
`vicii_reg_timing.prg` equals its reference in every pixel, and those of `-a5.prg` and `-ff.prg` differ from theirs in
column 109 of rows 188 to 194 alone, where x64sc draws black, as the oracle does, and the references and the core light
grey. As an 8565 it draws the same six pixels, and each screenshot differs from its reference in 589 to 603 pixels; no
reference of the folder is named for the 8565. An accepted record's text is not edited beyond its status line ([this
folder's rules](README.md)).

## Decision

1. **x64sc at the tag vice.md pins draws the background in the third group's six pixels,** as a 6569 and as an 8565,
   where the references show it and the core and the oracle draw black. ADR-1040's "no run of VICE has shown it" and its
   consequence that the group rests "on VICE's code alone" give way to the run, which
   [vice-vicii-captures.md](../references/vice-vicii-captures.md), "The 45 pixels of vicii_reg_timing", states with its
   date and its method.
2. **In the 45 pixels each reference shows what x64sc at the pin draws as a 6569,** so the corrections set the core's
   pixels against VICE's model there: the first two groups' rest on the 6569R5's captures of `VICII/videomode`, and the
   third's on the core and the oracle.
3. **The rest of ADR-1040 holds:** the corrections stay, the core keeps the oracle's pixels, VICE's reload in cycle 58
   stays out of the core, and a capture of a 6569R5 that runs the programs
   ([#264](https://github.com/NCodeGroup/c64/issues/264)) settles each group.

## Options considered

- **Correct the sentences of ADR-1040.** Rejected: an accepted record's text is not edited beyond its status line.
- **Write the run into the summaries alone.** Rejected: plans read the record and the summaries as fact, and the two
  would differ with nothing to say which one holds.
- **A record that states the run and the sentences it replaces (chosen).**

## Consequences

- The third group's correction rests on the core and the oracle, and the references and x64sc at the pin draw the other
  pixel; no capture of a 6569 shows either, and #264's decides between them.
- VICE's `cmpscreens`, run on each reference and screenshot as `x64sc-hooks.sh` runs it for a PAL line, accepts the
  screenshot of the `vicii-old` line of `vicii_reg_timing.prg` and rejects the other five: the `vicii-old` lines of
  `-a5.prg` and `-ff.prg` in the 7 pixels of column 109 where x64sc draws the oracle's black, and the three `vicii-new`
  lines. ADR-1040's correction leaves those 7 pixels alone, since the core draws the references' light grey there.
- The run is a planning session's, on the Open ROMs, and no CI job repeats it. The programs draw with a font of their
  own, so no pixel of their screens depends on the character generator (ADR-1040, decision 4). Where vice.md pins
  another tag, the first decision holds for the tag the run names until x64sc is run at the other one.
- A wrong smell: a run of x64sc at the pin, with a command line vice.md gives, that draws black in the third group's
  pixels.

## References

- [ADR-1040](1040-the-references-of-vicii-timing-are-corrected-where-the-core-keeps-the-6569r5s-and-the-oracles-pixels.md):
  The references of `VICII/vicii_timing` are corrected where the core keeps the 6569R5's and the oracle's pixels.
- [vice-vicii-captures.md](../references/vice-vicii-captures.md), "The 45 pixels of vicii_reg_timing"
- [vice.md](../references/vice.md), "Command line used for headless testing"
- [The VIC-II's design](../designs/vic-ii.md), Q21
