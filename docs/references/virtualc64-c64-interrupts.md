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
- For the expansion port: `VCCore/Components/C64.cpp`, `VCCore/Components/CPU/CPU.cpp`,
  `VCCore/Ports/ExpansionPort.cpp` and `ExpansionPort.h`, `VCCore/Media/Cartridges/Cartridge.cpp`, `Cartridge.h`
  and `CartridgeTypes.h`, and in `VCCore/Media/Cartridges/CustomCartridges/` the `.cpp` and `.h` files of
  `ActionReplay`, `Comal80`, `Dinamic`, `EasyFlash`, `Epyx`, `Expert`, `FinalIII`, `FreezeFrame`, `Funplay`,
  `GameKiller`, `GeoRam`, `Isepic`, `Kcs`, `Kingsoft`, `Mach5`, `MagicDesk`, `Ocean`, `PageFox`, `Reu`, `Rex`,
  `SimonsBasic`, `StarDos`, `StructuredBasic`, `Westermann` and `Zaxxon`, at the same commit and from the same
  address, read 2026-12-12. Each of the 57 files carries the dual-licence header and
  `SPDX-License-Identifier: GPL-3.0-or-later OR MPL-2.0` (line 10).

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

## The expansion port, `C64.cpp` lines 952 to 963 and 1041 to 1044, `ExpansionPort.cpp` lines 321 to 337

- `C64::computeFrame` picks the loop's form for a frame. Its `execExp` is true when
  `expansionport.needsAccurateEmulation()` is (`C64.cpp` lines 952 to 963), which returns the attached cartridge's
  trait `needsExecution`, and false without a cartridge (`ExpansionPort.cpp` lines 327 to 331). The trait is "The
  cartridge needs to be executed every cycle" (`CartridgeTypes.h` line 283).
- With `execExp`, a cycle ends with `expansionport.execute()` (`C64.cpp` line 1044), after `cpu.execute` (line 1041)
  and the drives, under the clock value the cycle's other steps ran with (line 1027). It calls the cartridge's
  `execute()` (`ExpansionPort.cpp` lines 333 to 337), "Called after each cycle if the 'execution' flag is set in
  the traits" (`Cartridge.h` lines 454 and 455).
- `ExpansionPort::processEvent` handles nothing: "No events so far" (`ExpansionPort.cpp` lines 321 to 325).
- Of the 25 cartridges read, the REU alone sets `needsExecution` (`Reu.h` line 45) and overrides `execute()`.
- The REU, `Reu.cpp`. `Reu::execute()` runs the pending action (lines 454 to 474). The action `EXP_REU_INITIATE`
  calls `cpu.pullDownRdyLine(INTSRC_EXP)` (line 489); the end of a transfer and `finalizeDma` call
  `cpu.releaseRdyLine(INTSRC_EXP)` (lines 543 and 713). `triggerEndOfBlockIrq()` and `triggerVerifyErrorIrq()` do
  `sr |= 0x80; cpu.pullDownIrqLine(INTSRC_EXP);` when the interrupt is enabled (lines 716 to 738). `doDma` calls
  them (lines 685 and 699), inside `execute()`, so after the CPU's step of the cycle; a write of register `$09`,
  the interrupt mask, calls them too (`pokeIO2`, lines 318 to 322), inside the CPU's step. A read of register
  `$00`, the status register, clears its bits 5 to 7 and calls `cpu.releaseIrqLine(INTSRC_EXP)` (`peekIO2`, lines
  146 to 152), inside the CPU's step. The REU pulls no NMI.
- The other cartridges pull and release the NMI and IRQ lines with `INTSRC_EXP` from a button's or a switch's
  handler or a register write, never from `execute()`: `ActionReplay.cpp` lines 76, 77, 103, 104, 226, 227, 247,
  248, 282 and 283, `Expert.cpp` lines 162 to 164, `FinalIII.cpp` lines 127 and 129, `FreezeFrame.cpp` lines 67
  and 76, `Isepic.cpp` lines 163 and 164, and `Kcs.cpp` lines 88 and 97. The command `Cmd::CPU_NMI` pulls or
  releases the NMI line with `INTSRC_EXP` (`CPU.cpp` lines 189 to 195).
- From "The delay" and "The poll" above: a pull the REU's step makes in cycle `c` is written to the level detector
  under the clock of `c`, after the CPU's step of `c`, so the poll of `c` does not see it and the poll of `c + 1`
  does. `rdyLine` has no delay: the CPU's read micro-cycle of `c + 1` tests it.
- The hijack tests read `edgeDetector.current()` inside the CPU's step, in `irq_4` and in `BRK_3`
  (`PeddleExec_cpp.h` lines 432 and 1111), so they see an NMI edge written earlier in the same cycle, by an event
  or the VIC-II, and not one the expansion port's step writes later in it. No cartridge read pulls the NMI line
  from `execute()`.

## Differs from the design

From the delay above, a pull or release made in cycle `c` is visible to the CPU's poll in cycle `c + 1` and not to
its poll in cycle `c`, whichever step of `c` makes it: a CIA's event, the VIC-II, a drive or the expansion port all
run with the same clock value. The design gives the same cycle for every source ([cpu.md](../designs/cpu.md)
section 6.2, [ADR-1022](../decisions/1022-the-loop-steps-the-chips-in-the-oracles-order.md) decision 2 and
[ADR-1027](../decisions/1027-the-cpu-samples-its-interrupt-lines-after-the-cycles-last-step.md)), in a form of its
own: the CPU samples the lines into two latches at the end of its step, where the oracle delays its detectors by
one cycle, and samples them again after the expansion port's step. The expansion port's cycle is read from source
and no trace confirms it, since neither runner steps the expansion port in scope `c64`.

One difference stays. The design's hijack test reads the latch the second sample writes, so an NMI edge the
expansion port's step makes in the fourth cycle of an IRQ sequence or of BRK takes the NMI vector; the oracle's
test ran in the CPU's step of that cycle and leaves the edge to the next poll. No cartridge read pulls the NMI line
from `execute()`, so no comparison reaches it (ADR-1027 decision 4).

## Not read

- Where the cycle functions of `VICIICycles.cpp` call `checkForRasterIrq()` and the sprite and light pen triggers,
  and which raster cycle each `BA_LINE` belongs to.
- The register paths that release the VIC-II's and the CIAs' interrupt lines (`$D019`, the CIAs' ICR reads).
- The instruction bodies of `PeddleExec_cpp.h` between lines 800 and 3180 apart from the macro lines named above.
- The cartridges of `VCCore/Media/Cartridges/CustomCartridges/` other than the 25 named under Sources.
- The REU's transfer cycles, its `sniffBA()` and `busIsBlocked()`, and where the loop runs a command such as a
  button's press.
