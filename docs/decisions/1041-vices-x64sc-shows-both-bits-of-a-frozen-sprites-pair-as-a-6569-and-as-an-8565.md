# 1041. VICE's x64sc shows both bits of a frozen sprite's pair as a 6569 and as an 8565

- **Status:** Accepted
- **Date:** 2026-12-16
- **Deciders:** Marcin Polewski
- **Amends:** 1039

## Context

[ADR-1039](1039-the-6569-shows-both-bits-of-a-frozen-sprites-multicolour-pair.md) corrects the reference of
`VICII/spritefetchbug/test-136-2a.prg` in the 160 pixels of sprite 0's last pair by the 6569R3 of the folder's readme.
Its context says that the oracle and VICE's source at the tag [vice.md](../references/vice.md) pins draw both bits of
the pair and that VICE was not run, and a consequence says that the correction rests on VICE's source as read, not run.
VICE's `testbench/c64-testlist.in` keeps the program on two lines, one with `vicii-old` and one with `vicii-new`, with
no `comment:` note, and compares both runs with the one reference ([vice-testprogs.md](../references/vice-testprogs.md),
"`VICII/spritefetchbug`").

In a planning session's run of 2026-12-16, x64sc, built headless at that tag, runs both lines on Commodore's ROMs, with
the testbench's options and the two more that [vice.md](../references/vice.md), "Command line used for headless
testing", gives with their reasons. As a 6569 and as an 8565 the program writes `$00` to `$D7FF`, and each screenshot
differs from the reference in those 160 pixels alone, where it shows both bits of the pair: it equals the reference as
ADR-1039 corrects it, and the core's screen, in every pixel. VICE's `cmpscreens`, run as the testbench runs it, fails
both. An accepted record's text is not edited beyond its status line ([this folder's rules](README.md)).

## Decision

1. **x64sc at the tag vice.md pins shows both bits of the frozen pair,** as a 6569 and as an 8565, in the 160 pixels
   where the reference shows the pair's first bit alone. ADR-1039's "VICE was not run" and its consequence that the
   correction rests on VICE's source "as read, not run" give way to the run, which
   [vice-testprogs.md](../references/vice-testprogs.md), "`VICII/spritefetchbug`", states with its date and its method.
2. **No emulator the project reads draws the reference's pixels:** neither the oracle nor x64sc at the pin, on either
   chip. So E5 has no code of VICE's at the pin to port for the picture the readme gives a C64C, and VICE's bug 217
   names the race with no rule for it.
3. **The rest of ADR-1039 holds:** the readme's 6569R3 is the measurement of the 6569, the correction stays until a
   capture ends it, and the 8565 is E5's.

## Options considered

- **Correct the sentences of ADR-1039.** Rejected: an accepted record's text is not edited beyond its status line.
- **Write the run into the summaries alone.** Rejected: plans read the record and the summaries as fact, and the two
  would differ with nothing to say which one holds.
- **A record that states the run and the sentences it replaces (chosen).**

## Consequences

- The correction rests on the readme's 6569R3 and on three emulators run on the program, which draw the same 160 pixels:
  the oracle, x64sc at the pin and the core.
- VICE's testbench fails both lines of the program on x64sc at the pin, and its list marks neither. An x64sc that shows
  the reference's pixels would be a source E5 can read for the race.
- The run is a planning session's, and no CI job repeats it: where vice.md pins another tag, the first decision holds
  for the tag the run names in vice-testprogs.md until x64sc is run at the other one.
- A wrong smell: a run of x64sc at the pin, with the command line vice.md gives, that shows the reference's pixels.

## References

- [ADR-1039](1039-the-6569-shows-both-bits-of-a-frozen-sprites-multicolour-pair.md): The 6569 shows both bits of a
  frozen sprite's multicolour pair.
- [vice-testprogs.md](../references/vice-testprogs.md), "`VICII/spritefetchbug`"
- [vice.md](../references/vice.md), "Command line used for headless testing"
- [The VIC-II's design](../designs/vic-ii.md), section 18 and Q20
