# VirtualC64's interrupt and ready lines (Peddle, the VIC-II and the CIAs)

## Sources

- `VCCore/Components/CPU/Peddle/Peddle.h`, `Peddle.cpp` and `PeddleExec_cpp.h`,
  `VCCore/Infrastructure/TimeDelayed.h`, `VCCore/Components/VICII/VICII.cpp`, `VICII.h` and `VICIICycles.cpp`, and
  `VCCore/Components/CIA/CIA.cpp` of https://github.com/dirkwhoffmann/VirtualC64 at the pinned commit
  `9ca323a3d51a68aa7a888ad7d948fac8b26ac89a` (`v6.2`, [virtualc64.md](virtualc64.md)), read 2026-12-07. Fetched as
  `https://raw.githubusercontent.com/dirkwhoffmann/VirtualC64/9ca323a3d51a68aa7a888ad7d948fac8b26ac89a/VCCore/<path>`.
  Line numbers below are of those files at that commit. The loop that calls them is in
  [virtualc64-c64-loop.md](virtualc64-c64-loop.md).
- Headers: `Peddle.h`, `Peddle.cpp` and `PeddleExec_cpp.h` carry "Copyright (C) Dirk W. Hoffmann" and "Published
  under the terms of the MIT License" (lines 4 and 5). `TimeDelayed.h`, `VICII.cpp`, `VICII.h` and `CIA.cpp` carry the
  same copyright, "This FILE is dual-licensed" with the GNU General Public License v3 (or any later version) or the
  Mozilla Public License v2, and `SPDX-License-Identifier: GPL-3.0-or-later OR MPL-2.0` (line 10).

## The lines, `Peddle.h` lines 104 to 131, `Peddle.cpp` lines 94 to 127

- `rdyLine`, `nmiLine` and `irqLine` are `u8` bit masks, one bit for each source that holds the line low; a line is
  low exactly when a bit is set.
- `pullDownNmiLine(mask)`: when `nmiLine` is 0, `edgeDetector.write(1)`; then `nmiLine |= mask` (lines 95 to 103).
  `releaseNmiLine(mask)` clears the bits and writes nothing (lines 108 to 111).
- `pullDownIrqLine(mask)`: `irqLine |= mask; levelDetector.write(irqLine);` and `releaseIrqLine(mask)`:
  `irqLine &= ~mask; levelDetector.write(irqLine);` (lines 114 to 127).
- `edgeDetector` and `levelDetector` are `TimeDelayed<u8,1>` over Peddle's clock (`Peddle.h` lines 143 and 153), the
  counter that the loop increments first in each cycle.

## The delay, `TimeDelayed.h` lines 115 to 150

- `write(v)` records `v` at the time `*clock` (lines 115 to 130). `current()` returns the newest value (line 134).
- `delayed()` for a delay of 1 reads `offset = timeStamp - *clock + 1`; when `offset <= 0` it returns the newest
  value, otherwise the value written before it (lines 137 to 146).
- So a value written while the clock is `c` reads as the older value during cycle `c` and as the new value from
  cycle `c + 1` on, whichever step of cycle `c` wrote it.

## The poll, `PeddleExec_cpp.h` lines 139 to 143 and 365 to 397

- `POLL_IRQ` is `doIrq = (levelDetector.delayed() && !getI());` and `POLL_NMI` is `doNmi = edgeDetector.delayed();`
  (lines 139 and 140); `POLL_INT` is both; `POLL_INT_AGAIN` ORs the results into `doIrq` and `doNmi` (lines 142 and
  143). The poll runs inside the instructions' micro-cycles (`POLL_INT` at lines 410 and 819 to 918 and later,
  `POLL_INT_AGAIN` at lines 798 and 804); `Peddle.h` lines 155 to 164 quote the interrupt-timing text that places it
  at the end of an instruction.
- At the `fetch` micro-instruction (lines 369 to 397): when `doNmi`, the cycle runs `IDLE_FETCH`, clears the edge
  detector, continues at `nmi_2` and sets `doNmi` and `doIrq` to false, so the NMI wins; otherwise when `doIrq`, it
  runs `IDLE_FETCH`, continues at `irq_2` and sets `doIrq` to false; otherwise it fetches the opcode.
- In `irq_4` (lines 427 to 439), after the program counter's low byte is pushed, `edgeDetector.current()` true
  clears the edge detector and continues at `nmi_5`, so the NMI vector replaces the IRQ vector (a check of the same
  form is at lines 1111 to 1114). `irq_6` reads the vector at `$FFFE` (line 448).

## RDY, `PeddleExec_cpp.h` lines 66 to 115, `Peddle.h` lines 104 to 112

- Each read micro-cycle is `if (likely(!rdyLine)) { ...the read... } else return;`: with `rdyLine` not 0 the cycle
  reads nothing and the micro-instruction repeats. Writes are not gated: "the CPU freezes on the next read (writes
  are unaffected)".

## The VIC-II, `VICII.cpp` lines 326 to 455 and 745 to 783, `VICII.h` lines 1533 to 1542

- `checkForRasterIrq()` compares `rasterIrqLine` with `yCounter`, or `yCounter + 1` in the last cycle of a line
  (lines 329 to 332), and on a positive edge of the match calls `triggerIrq(1)` (lines 335 to 338).
- `triggerIrq(source)` does `irr |= source; delay |= VICUpdateIrqLine;` (lines 453 and 454).
- `END_CYCLE` ends with `if (unlikely(delay)) { processDelayedActions(); }` (`VICII.h` line 1537).
  `processDelayedActions()` pulls the line when `delay & VICUpdateIrqLine` and `irr & imr`, with
  `cpu.pullDownIrqLine(INTSRC_VIC)`, and releases it otherwise (`VICII.cpp` lines 747 to 753); it ends with
  `delay = (delay << 1) & VICClearanceMask;` (line 782).
- `BA_LINE(x)` is `updateBA(x);` (`VICII.h` line 1542). `updateBA(value)` acts only when `value` differs from
  `baLine.current()`: a non-zero value does `baLine.write(value)` and `cpu.pullDownRdyLine(INTSRC_VIC)`, zero does
  `baLine.clear()` and `cpu.releaseRdyLine(INTSRC_VIC)` (lines 431 to 446). So `rdyLine` changes at the call, inside
  the VIC-II's step of the cycle, and the CPU's step of the same cycle follows it (the loop's order).
- The calls are in `VICIICycles.cpp`: `BA_LINE(spriteDmaOnOff & ...)` with a sprite mask at lines 63 to 716 and
  later, and `BA_LINE(badLine)` at lines 352, 370, 401, 421, 447, 470, 494 and 516.

## The CIAs, `CIA.cpp` lines 477 to 499, 588 to 596 and 716 to 724

- In the CIA's cycle, `if (delay & CIASetInt1)` calls `pullDownInterruptLine()` (lines 488 to 490),
  `if (delay & CIAClearInt0)` calls `releaseInterruptLine()` (lines 492 to 494), and the step ends with
  `delay = ((delay << 1) & CIADelayMask) | feed;` (line 499). A timer underflow sets `CIASetInt0` and `CIASetIcr0`
  (`triggerTimerIrq`, lines 86 and 87).
- CIA 1: `pullDownInterruptLine()` is `cpu.pullDownIrqLine(INTSRC_CIA)` and `releaseInterruptLine()` is
  `cpu.releaseIrqLine(INTSRC_CIA)` (lines 588 to 596). CIA 2: they are `cpu.pullDownNmiLine(INTSRC_CIA)` and
  `cpu.releaseNmiLine(INTSRC_CIA)` (lines 716 to 724).

## Differs from the design

From the delay above, a pull or release made in cycle `c` is visible to the CPU's poll in cycle `c + 1` and not to
its poll in cycle `c`, whichever step of `c` makes it: a CIA's event, the VIC-II, a drive or the expansion port all
run with the same clock value. The design ([cpu.md](../designs/cpu.md) section 6.2) and
[ADR-1022](../decisions/1022-the-loop-steps-the-chips-in-the-oracles-order.md) decision 2 give this for the CIAs and
the VIC-II. For a line the expansion port pulls in cycle `c`, they give the CPU's sample at the end of `c + 1`, so a
poll in `c + 2`; the oracle's poll in `c + 1` already sees it. The difference is read from source and no trace
confirms it.

## Not read

- Where the cycle functions of `VICIICycles.cpp` call `checkForRasterIrq()` and the sprite and light pen triggers,
  and which raster cycle each `BA_LINE` belongs to.
- The register paths that release the VIC-II's and the CIAs' interrupt lines (`$D019`, the CIAs' ICR reads).
- The instruction bodies of `PeddleExec_cpp.h` between lines 800 and 3180 apart from the macro lines named above.
