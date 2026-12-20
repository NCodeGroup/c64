# 1037. A measurement of the 6569 corrects a VICE reference screenshot

- **Status:** Accepted (amended by 1038)
- **Date:** 2026-12-14
- **Deciders:** Marcin Polewski
- **Amends:** 1014

## Context

[ADR-1014](1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md) has VICE's test programs
overrule the oracle, and `test/vice/vicii.txt` expects a screenshot line to show its reference screenshot,
`references/<program>.png`, pixel for pixel. A reference is a screenshot of VICE, not a capture of a C64. The
testbench's readme asks for references "taken with default screen dimensions, with CRT emulation disabled" in the
"pepto" palette; the two references vice-testprogs.md reads, `VICII/colorfetchbug/main.prg`'s among them, are VICE's
default PAL screen, 384 by 272 pixels, each pixel one of the sixteen colours of that palette; and in VICE's bug 1627,
which `VICII/colorfetchbug/readme.txt` links, gpz answers the bug's screenshots of VICE with "screenshots from VICE dont
really help - screenshots from the real thing would", and the reporter's remark that VICE's x64 "matches a real breadbin
in text mode" is of the colours the bug is about, with no capture of a C64 attached
([vice-testprogs.md](../references/vice-testprogs.md), "How results are reported", "Reference screenshots" and
"`VICII/colorfetchbug`"). Where VICE's VIC-II reads another byte than the 6569, its reference shows VICE's byte.

The idle g-access of the cycle that triggers a DMA delay is such a place. The readme of VICE's `VICII/vsp-tester` gives
`$38ff` for the 6569s it was measured on, and its program, which reads the address through `$D01F`, passes on the core,
which reads `$38ff` there; VICE's `vicii_fetch_idle_gfx` at tag 3.10.0 reads `$3fff`, as in every idle access
([vice-testprogs.md](../references/vice-testprogs.md), "`VICII/vsp-tester`"; [vic-ii.md](../designs/vic-ii.md), section
14 and Q17). `VICII/colorfetchbug/main.prg` leaves `$8A` at `$38FF` and `$55` at `$3FFF`, and its first bad line starts
in such a cycle: its reference shows `$55` in row 32, columns 40 to 47, and the core shows `$8A`, so the two differ in
the 7 pixels of columns 40, 41 and 43 to 47 and in no other, as the runs that vice-testprogs.md records with each
address show.

## Decision

1. **A measurement of the 6569 corrects a reference.** Where a measurement of the 6569 that the VIC-II's design follows,
   such as a readme's table of machines or a program that reads a value back through the chip, contradicts a VICE
   reference screenshot in some of its pixels, the test compares the screen with the reference corrected in those
   pixels, never with the reference as it is, and the core keeps the measured behaviour.
2. **The list names the record.** `test/vice/vicii.txt` expects such a line with `adr <n>`, the number of the record
   that makes the correction, and `VICII_CORRECTIONS` in `test/vice/vicii-programs.ts` gives the correction: the
   screenshot's row and column, the byte the 6569 shows there and its two colours. The ROM tests draw that byte over the
   reference and expect the screen to show the result pixel for pixel.
3. **`VICII/colorfetchbug/main.prg` takes this record's correction:** row 32, from column 40, the byte at `$38FF`,
   `$8A`, in black, palette index 0, over the background, blue, palette index 6.
4. **A capture overrules a correction.** A capture of a 6569 running the program that shows the reference's pixels ends
   the correction: the core then reads what the capture shows, and the line expects `pass`.

## Options considered

- **Read `$3fff` in the cycles where no program measured the address.** Rejected: the readme's sentence covers the cycle
  that triggers a DMA delay wherever it is, its one measurement is of the trigger it calls VIC cycle 53, and a rule that
  splits the range at a cycle no source names has no evidence either (the VIC-II's design, Q17).
- **Keep the line as a Bug.** Rejected: a `bug` line names an open Bug, and no fix of the core closes this one.
- **Expect the line to differ, in any pixels.** Rejected: such a test passes while the core breaks other pixels of the
  screen too.
- **Correct the reference in the pixels a measurement contradicts, named by a record (chosen).**

## Consequences

- The line proves every pixel of `main.prg`'s screen: the 7 pixels against the 6569's byte, the others against VICE.
- A correction rests on the measurement it cites, here the readme's one trigger, whose condition the core finds in cycle
  54, which its general sentence extends to `main.prg`'s, found in cycle 17; a capture of the program on a 6569 settles
  it.
- The 8565 reads `$3807` there by the same readme; its lines, E5's, need a correction of their own.

## References

- [The VIC-II's design](../designs/vic-ii.md), section 14 and Q17.
- [vice-testprogs.md](../references/vice-testprogs.md), "`VICII/colorfetchbug`", "The VIC-II programs" and
  "`VICII/vsp-tester`".
- [ADR-1014](1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md): VirtualC64 is the reference
  oracle, and VICE's test programs overrule it.
