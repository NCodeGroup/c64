# Visual6502 and perfect6502 (transistor-level 6502 reference)

## Sources

- perfect6502: https://github.com/mist64/perfect6502 (Michael Steil), default branch `master`.
- Visual6502 JS simulator: https://github.com/trebonian/visual6502 (the repo behind http://www.visual6502.org/JSSim). The visual6502.org site itself was not fetched.

## Pinned versions

- perfect6502: no releases or tags; HEAD `09fc542877a84318291aa42dab143a3e2c3db974` (last push 2026-04-06).
- visual6502 (trebonian): no release; HEAD `d8ecc129b34e0eaf320e0400fcf33329475bdb1e` (last push 2022-03-06).

## Licence

- perfect6502: MIT (GitHub SPDX; `LICENSE` begins "MIT License / Copyright (c) 2010-2020 Michael Steil, Brian Silverman, Barry Silverman").
- visual6502 (trebonian): GitHub reports no SPDX. `README`: "Note the various licenses and Copyright associated with each file." `chipsim.js` header: "Copyright (c) 2010 Brian Silverman, Barry Silverman. Permission is hereby granted, free of charge ..." (MIT-style). Other files, such as the data files, were not checked: UNCONFIRMED per file.

## What the emulator uses it for

An independent, transistor-level oracle for the NMOS 6502: compare half-cycle-exact bus traces (address, data, R/W) and registers against our core on test programs. It is the one source here that is not another emulator author's interpretation. Caveat: it simulates the 6502 netlist, not the 6510 (no I/O port at $00/$01) and nothing of the VIC-II or CIA.

## perfect6502 summary

README (verbatim): "*perfect6502* is a MOS 6502 CPU emulator that performs a simulation of the original NMOS 6502 netlist that was extracted by the visual6502.org project." It is "*perfect*: ... Its complete behavior, its internal state and its outputs are half-cycle exact" and "*slow*: ... only 1/30 of the speed of a 1 MHz 6502 on a high-end CPU of 2025". It is useful for "debugging 6502 emulators by running them side by side with perfect6502".

Files: `perfect6502.c/.h`, `netlist_sim.c/.h`, `netlist_6502.h` (the extracted netlist as data), `types.h`, `compare.c`, `measure.c`, `Makefile`, and `cbmbasic/` (runs Commodore BASIC V2 to the READY prompt as demo and regression test) and `apple1basic/`.

C API (`perfect6502.h`, confirmed): `initAndResetChip()`, `destroyChip(state)`, `step(state)` (one half-cycle), `chipStatus(state)`, `readPC/readA/readX/readY/readSP/readP(state)`, `readRW`, `readAddressBus`, `readDataBus`, `writeDataBus`, `readIR`, globals `unsigned char memory[65536]` and `unsigned long cycle`. README benchmark: 33155 half-cycles to reach the READY prompt.

Trace-compare design: step perfect6502 and our core over the same RAM image; compare (cycle, addr, rw, data) each cycle. Expect differences only around the 6510 port and undocumented behaviour that depends on analogue effects (for example unstable illegal opcodes).

## visual6502 notes

A JS transistor-level simulator and layout browser with "the data from a 6502 revD chip", plus a 6800 variant. Repo files: `chipsim.js`, `expert*.html`, `nodenames.js`, `segdefs.js`, `transdefs.js`, `wires.js`, `memtable.js`, `testprogram.js`, `3rdparty/`. The netlist data in `segdefs.js`, `transdefs.js` and `nodenames.js` is the source behind perfect6502's `netlist_6502.h` (relationship stated by perfect6502's README: derived from the JS implementation).

## Reset and RDY

Read on 2026-12-12 at both pins, for [#109](https://github.com/NCodeGroup/c64/issues/109), with the Visual6502 wiki's page on interrupt timing, <https://nesdev.org/wiki/Visual6502wiki/6502_Timing_of_Interrupt_Handling>:

- perfect6502's `initAndResetChip()` (`perfect6502.c`, lines 167 to 199) sets `rdy` high (line 181) while `res` is low, steps 16 half-cycles under the comment "hold RESET for 8 cycles" (line 188), then sets `res` high (line 193). `perfect6502.h` declares no function for RDY; a caller sets the pad with `setNode(state, rdy, 0)` from `netlist_sim.h`, where `netlist_6502.h` names the node `rdy = 89` (line 157).
- visual6502's `initChip()` (`macros.js`, lines 140 to 167) sets `rdy` high (line 154) before it releases reset. `expert.html` loads `expertWires.js`, whose `setupParams()` (from line 138) reads URL parameters that schedule a pin change at a value of the simulator's `cycle`: `reset0` and `reset1`, `irq0` and `irq1`, `nmi0` and `nmi1`, and `rdy0` and `rdy1`, which call `setLow('rdy')` and `setHigh('rdy')` (lines 199 to 214). `macros.js` applies such a change one step ahead, with `eval(clockTriggers[cycle+1])` (line 231).
- The wiki page does not mention RDY. So neither repository, the wiki page nor this summary records a run with RDY low during the reset sequence. A run of the expert page that pulls reset low again with `reset0` and `reset1` and sets `rdy0` and `rdy1` in a cycle of that sequence (`initChip()` has released the first reset and run 18 half-cycles by the time `cycle` is 0, and `cycle` counts half-cycles), or a perfect6502 driver that pulls `rdy` low in one cycle of the sequence at a time and logs the address bus, R/W and the stack pointer each cycle, would show what the chip does; this project has not run one.
