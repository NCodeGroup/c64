# VirtualC64's per-cycle loop (`C64::executeCycle`)

## Sources

- `VCCore/Components/C64.cpp`, `C64.h` and `C64Types.h`, `VCCore/Components/CIA/CIA.cpp` of
  https://github.com/dirkwhoffmann/VirtualC64 at the pinned commit `9ca323a3d51a68aa7a888ad7d948fac8b26ac89a` (`v6.2`,
  [virtualc64.md](virtualc64.md)). Fetched as
  `https://raw.githubusercontent.com/dirkwhoffmann/VirtualC64/9ca323a3d51a68aa7a888ad7d948fac8b26ac89a/VCCore/Components/<file>`.
  Line numbers below are of those files at that commit. Peddle and the interrupt lines are in
  [virtualc64-c64-interrupts.md](virtualc64-c64-interrupts.md).
- Headers of `C64.cpp`: "Copyright (C) Dirk W. Hoffmann", "dual-licensed ... GNU General Public License v3 (or any later
  version) - The Mozilla Public License v2", `SPDX-License-Identifier: GPL-3.0-or-later OR MPL-2.0` (lines 1 to 10).

## The cycle, `C64.cpp` lines 1004 to 1045

`executeCycle<enable8, enable9, execExp>()`, in this order:

1. Line 1027: `Cycle cycle = ++cpu.clock;` The master counter is `cpu.clock` (`typedef i64 Cycle`, `C64Types.h`
   line 26), incremented first, so the work of cycle `c` runs with `cpu.clock == c`.
2. Line 1033: `if (nextTrigger <= cycle) processEvents(cycle);` (first phase, "o2 low").
3. Line 1034: `(vic.*vic.vicfunc[rasterCycle])();` the VIC-II's handler for this raster cycle.
4. Line 1041: `cpu.execute<CPURevision::MOS_6510>();` (second phase, "o2 high").
5. Lines 1042 and 1043: `drive8.execute(durationOfOneCycle)` and `drive9.execute(...)`, each only if `needsEmulation`.
6. Line 1044: `expansionport.execute();` only when `execExp`.

The diagram comment (lines 1010 to 1024) draws CIA 1, CIA 2 and the VIC left of the phase border and the CPU right of
it, with the VC1541 on the right. The comment is not the order; the code is.

There are no direct `cia1.cycle()` or `cia2.cycle()` calls: each CIA is an event source (below).

## The loop around it, lines 970 to 1002

`execute()`: per scanline
`for (; rasterCycle <= lastCycle; rasterCycle++) { executeCycle(); if (flags) processFlags(); }`, then `endScanline()`
(line 1289): `cia1.tod.increment(); cia2.tod.increment(); vic.endScanline(); rasterCycle = 1; scanline++`, and
`endFrame()` after the last line. `lastCycle = vic.getCyclesPerLine()`.

## The scheduler, `C64.h` lines 89 to 94, 585 to 660; `C64Types.h` lines 101 to 129; `C64.cpp` lines 1487 to 1582

- Slots, in this order: primary `SLOT_CIA1`, `SLOT_CIA2`, `SLOT_SEC`; secondary `SLOT_SER`, `SLOT_DAT`, `SLOT_TER`;
  tertiary `SLOT_EXP`, `SLOT_TXD`, `SLOT_RXD`, `SLOT_MOT`, `SLOT_DC8`, `SLOT_DC9`, `SLOT_SNP`, `SLOT_RSH0`,
  `SLOT_RSH1`, `SLOT_RSH2`, `SLOT_KEY`, `SLOT_DBG`, `SLOT_ALA`, `SLOT_INS`; `SLOT_COUNT` is 20 at this commit.
  `NEVER = INT64_MAX` (`C64.h` line 94).
- Three tiers: `SLOT_SEC` and `SLOT_TER` hold the earliest trigger of the slots behind them, so `nextTrigger` is the
  minimum over the primary slots only (lines 1579 to 1585).
- `processEvents(cycle)` tests each slot in ascending order with `isDue` (`cycle >= trigger[s]`): `SLOT_CIA1` then
  `SLOT_CIA2` (lines 1493 to 1498), then `SLOT_SEC`, inside it `SER`, `DAT`, `TER`, inside that the tertiary slots in
  declaration order. A slot is not cleared before it is serviced; the handler reschedules or cancels it.
- `scheduleAbs` sets `trigger[s]` and `eventid[s]` and lowers `nextTrigger` (lines 597 to 610); `scheduleRel(c, id)` is
  `scheduleAbs(cpu.clock + c, id)` (line 643).

## The CIAs, `CIA.cpp` lines 125 to 165 and 500 to 541

`serviceEvent(CIA_EXECUTE)` calls `executeOneCycle()` (line 131), which ends with `scheduleNextExecution()`:
`c64.scheduleRel<SLOT_CIA1>(1, CIA_EXECUTE)` (line 148), so an awake CIA runs once per cycle, as an event at the start
of the cycle, before the VIC-II. After 8 idle cycles (`tiredness > 8 && config.idleSleep`, line 509) it sleeps and
schedules a `CIA_WAKEUP` at `wakeUpCycle` (lines 519 to 541). Both CIAs are first scheduled at `cpu.clock` on reset
(`C64.cpp` lines 382, 383).

## Differs from the design

The design's loop ([emulator-design.md](../designs/emulator-design.md) section 2,
[ADR-1022](../decisions/1022-the-loop-steps-the-chips-in-the-oracles-order.md)) steps the chips in the order above:
the due events, CIA 1, CIA 2, the VIC-II, the CPU, drive 8, drive 9 and the expansion port. It keeps four forms of its
own:

| The design's loop | VirtualC64 at the pin |
| --- | --- |
| Each CIA is stepped by a direct call every cycle | An awake CIA runs as an event it reschedules every cycle, and an idle one sleeps (`CIA.cpp` lines 500 to 541) |
| The counter is incremented at the end of the cycle: it counts completed cycles, and the first cycle run is cycle 0 | The counter is incremented at the start (line 1027), so during the cycle's work it reads one more |
| Every due event fires before the CIAs step | The two CIA events are serviced first and the other events after them (lines 1493 to 1498) |
| The time-of-day ticks are the scheduler events `TOD1` and `TOD2`, which count a tenth in the first cycle of the raster line after it is due, before any chip steps | TOD increments at the end of each scanline (`endScanline`, line 1291), after the line's last cycle: the same point between two cycles |

The comparisons in scope `c64` hold the first, second and fourth rows. No event the design's machine has shows
the third: [ADR-1025](../decisions/1025-the-time-of-day-ticks-in-the-first-cycle-of-a-raster-line.md) says why,
and which later slots compare their own order.

The CPU's sampling of the IRQ and NMI lines and the VIC-II's IRQ and BA are in
[virtualc64-c64-interrupts.md](virtualc64-c64-interrupts.md).
