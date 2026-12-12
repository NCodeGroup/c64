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
- The wiki page does not mention RDY, and neither repository records a run with RDY low during the reset sequence. A run of the expert page that pulls reset low again with `reset0` and `reset1` and sets `rdy0` and `rdy1` in a cycle of that sequence (`initChip()` has released the first reset and run 18 half-cycles by the time `cycle` is 0, and `cycle` counts half-cycles) would show it on Visual6502; this project ran perfect6502 instead, as the section below records.

### A perfect6502 run with RDY low during reset

Run on 2026-12-12 for [#118](https://github.com/NCodeGroup/c64/issues/118), with perfect6502 at `09fc542877a84318291aa42dab143a3e2c3db974`, cloned into a scratch folder outside this repository and built with gcc 13.3.0 on x86_64 Linux as `gcc -O2 -Wall -Isrc -o rdy-reset rdy-reset.c src/perfect6502.c src/netlist_sim.c`, where `src` is the clone and `rdy-reset.c` is the driver below. No file of perfect6502 is in this repository.

- **Program:** memory holds `$EA` (NOP) everywhere, `LDX #$40` and `TXS` at `$0400`, and the reset vector `$0400`. After `initAndResetChip()` the driver runs 20 cycles, which set S to `$40` and leave the program counter at `$0407`, then pulls `res` low for four cycles, numbered -4 to -1, and sets it high again before cycle 0.
- **A cycle** is two calls of `step()`: the first makes `clk0` fall, phase 1, and the second makes it rise, phase 2, in which perfect6502 makes the memory access. After phase 2 the driver prints the cycle, the address bus, `r` or `W` from `readRW()`, the data bus, `readSP()`, and the levels of `rdy` and `res`. Cycles are numbered as the driver prints them, from 0 at the first cycle with `res` high, so with RDY high throughout the read of `$FFFC` is cycle 6, as in the table of section 6.5 of the CPU design, and not cycle 0, as the trace numbers it.
- **RDY:** `./rdy-reset <k> <h> 2` sets `rdy` low with `setNode(s, NODE_RDY, 0)` before the phase-2 half-step of cycle k, and high again before the phase-2 half-step of cycle k + h, so RDY is low from phase 2 of cycle k through phase 1 of cycle k + h. `./rdy-reset <k> <h> 1` changes it before the phase-1 half-steps instead, so RDY is low through cycles k to k + h - 1. Each form ran for every k from 0 to 7 with h = 1 and h = 3, and once with RDY high throughout.

```c
/* Runs perfect6502 through a second reset with RDY low from cycle K for H cycles. */
#include <stdio.h>
#include <stdlib.h>
#include "types.h"
#include "netlist_sim.h"
#include "perfect6502.h"

enum { NODE_RDY = 89, NODE_RES = 159 }; /* netlist_6502.h: rdy = 89, res = 159 */

static int phase = 2; /* RDY changes before the half-step of this phase */

static void cycleOnce(void *s, int rdyLow, long n, int log)
{
    if (phase == 1)
        setNode(s, NODE_RDY, !rdyLow);
    step(s); /* clk0 falls: phase 1 */
    if (phase == 2)
        setNode(s, NODE_RDY, !rdyLow);
    step(s); /* clk0 rises: phase 2, the memory access */
    if (log)
        printf("%3ld %04x %c %02x s=%02x rdy=%d res=%d\n", n, readAddressBus(s), readRW(s) ? 'r' : 'W',
               readDataBus(s), readSP(s), !rdyLow, isNodeHigh(s, NODE_RES) ? 1 : 0);
}

int main(int argc, char **argv)
{
    long k = argc > 1 ? atol(argv[1]) : -1; /* first cycle with RDY low, 0 being the first with RES high */
    long h = argc > 2 ? atol(argv[2]) : 0;  /* cycles RDY stays low */
    phase = argc > 3 ? atoi(argv[3]) : 2;
    for (int i = 0; i < 65536; i++)
        memory[i] = 0xEA; /* NOP */
    memory[0x0400] = 0xA2; memory[0x0401] = 0x40; memory[0x0402] = 0x9A; /* LDX #$40; TXS */
    memory[0xFFFC] = 0x00; memory[0xFFFD] = 0x04;
    void *s = initAndResetChip();
    for (long n = 0; n < 20; n++)
        cycleOnce(s, 0, n, 0);
    printf("before the second reset: s=%02x pc=%04x\n", readSP(s), readPC(s));
    setNode(s, NODE_RES, 0);
    for (long n = -4; n < 0; n++)
        cycleOnce(s, 0, n, 1);
    setNode(s, NODE_RES, 1);
    for (long n = 0; n < 16; n++)
        cycleOnce(s, n >= k && n < k + h, n, 1);
    destroyChip(s);
    return 0;
}
```

Results:

- **Every run:** R/W is high in each cycle from -4 to 15, so the chip writes nothing; S reads `$40` up to the read of `$FFFC` and `$3D` from that read on; `$FFFC` and `$FFFD` read `$00` and `$04`.
- **RDY high throughout:** while `res` is low the chip reads `$0407`, `$0408`, `$EAFC` and `$EAE9`. From cycle 0 it reads `$EAE9` three times, the stack at `$0140`, `$013F` and `$013E`, then `$FFFC` and `$FFFD`, and fetches the opcode at `$0400` in cycle 8. Cycles 3 to 7 are the stack and vector reads of cycles 3 to 7 in [section 6.5 of the CPU design](../designs/cpu.md#65-reset).
- **RDY low for one cycle, changed before phase 2:** the read of cycle k runs again in cycle k + 1, and every read after it comes one cycle late:

| RDY low in | Addresses read in cycles 0 to 12 | Opcode fetch at `$0400` |
| --- | --- | --- |
| No cycle | `eae9 eae9 eae9 0140 013f 013e fffc fffd 0400 0401 0402 0403 0403` | Cycle 8 |
| Cycle 0 | `eae9 eae9 eae9 eae9 0140 013f 013e fffc fffd 0400 0401 0402 0403` | Cycle 9 |
| Cycle 1 | `eae9 eae9 eae9 eae9 0140 013f 013e fffc fffd 0400 0401 0402 0403` | Cycle 9 |
| Cycle 2 | `eae9 eae9 eae9 eae9 0140 013f 013e fffc fffd 0400 0401 0402 0403` | Cycle 9 |
| Cycle 3 | `eae9 eae9 eae9 0140 0140 013f 013e fffc fffd 0400 0401 0402 0403` | Cycle 9 |
| Cycle 4 | `eae9 eae9 eae9 0140 013f 013f 013e fffc fffd 0400 0401 0402 0403` | Cycle 9 |
| Cycle 5 | `eae9 eae9 eae9 0140 013f 013e 013e fffc fffd 0400 0401 0402 0403` | Cycle 9 |
| Cycle 6 | `eae9 eae9 eae9 0140 013f 013e fffc fffc fffd 0400 0401 0402 0403` | Cycle 9 |
| Cycle 7 | `eae9 eae9 eae9 0140 013f 013e fffc fffd fffd 0400 0401 0402 0403` | Cycle 9 |

- **RDY low for three cycles, changed before phase 2:** for each k from 0 to 7 the read of cycle k runs in cycles k to k + 3, and the opcode fetch at `$0400` comes in cycle 11.
- **RDY changed before phase 1:** for k from 1 to 7, cycle k repeats the read of cycle k - 1, and the reads after it follow in order, so RDY low in phase 1 of a cycle holds the read before it. For k from 1 to 7 the opcode fetch comes in cycle 9 with h = 1 and in cycle 11 with h = 3. For k = 0, the first cycle with `res` high, it comes in cycle 8 with h = 1, as with RDY high throughout, and in cycle 10 with h = 3; the run does not show why.

So in these runs, with RDY first low in each of cycles 0 to 7 after `res` rises, the 6502's netlist holds the read of the cycle while RDY is low, as it holds any read: the held read repeats at its address with R/W high, the stack pointer steps down three times in all, and the sequence goes on where it stopped. The exception is RDY low from phase 1 of cycle 0 for one cycle, which delays nothing; the runs do not pull RDY low while `res` is low, and they change it in one half-cycle only. This settles [Q15](../designs/cpu.md#open-questions) of the CPU design for the 6502; perfect6502 is not the 6510, as the caveat under [What the emulator uses it for](#what-the-emulator-uses-it-for) says.
