# 6510 IRQ / NMI / BRK timing, interrupt polling, branch delay

## Sources

1. **64doc** (West/Makela, 1994-06-03, `$Id: 64doc,v 1.8`), section "6510 Instruction Timing > Interrupts". <https://ftp.funet.fi/pub/cbm/documents/chipdata/64doc>. Licence UNCONFIRMED ("See README for copyright notice").
2. **NESdev Wiki, "CPU interrupts"** (6502 interrupt behaviour; derived from Visual 6502 and the `cpu_interrupts_v2` test ROM). <https://nesdev.org/wiki/CPU_interrupts>, fetched 2026-12-06. Licence: UNCONFIRMED (nesdev wiki; page text not showing a licence).
3. **Visual6502 wiki, "6502 Timing of Interrupt Handling"** (material by user Hydrophilic, "used by permission"). <https://nesdev.org/wiki/Visual6502wiki/6502_Timing_of_Interrupt_Handling>. States itself as "as-yet unpolished extracts ... work in progress". Licence UNCONFIRMED.
4. Visual6502 wiki "6502 Interrupt Recognition Stages and Tolerances" <https://nesdev.org/wiki/Visual6502wiki/6502_Interrupt_Recognition_Stages_and_Tolerances> (stage description, fetched but only the introductory stage description is quoted).
5. NMS document v0.98 (see `6510-unintended-opcodes.md`) for B-flag and interrupt-does-not-clear-D statements.
6. Bauer VIC article (see `vic-ii-bauer.md`) for when the VIC raises/clears IRQ.

## What the emulator uses it for

The CPU core's interrupt sequencing: when an IRQ/NMI line change becomes "visible" to the sequencer, the 7-cycle sequence, vector hijacking, the one-instruction delay after CLI/SEI/PLP, the taken-branch polling quirk, and RTI. These determine raster-IRQ jitter (cycles of delay from IRQ to first handler instruction) which demos depend on.

## Interrupt sequence (64doc)

"NMI and IRQ both take 7 cycles. Their timing diagram is much like BRK's. IRQ will be executed only when the I flag is clear. IRQ and BRK both set the I flag, whereas the NMI does not affect its state." (Contradicted for NMI by source 2 below, whose tick table says "set I flag" in cycle 6 for IRQ and NMI alike; the two sources disagree: UNCONFIRMED which is right for the C64 6510; source 2 says its table is derived from Visual 6502.)

"The processor will usually wait for the current instruction to complete before executing the interrupt sequence. To process the interrupt before the next instruction, the interrupt must occur before the last cycle of the current instruction."

BRK exception: "If a hardware interrupt (NMI or IRQ) occurs before the fourth (flags saving) cycle of BRK, the BRK instruction will be skipped, and the processor will jump to the hardware interrupt vector. This sequence will always take 7 cycles." "the B flag will be set in the pushed status register if a BRK instruction gets interrupted."

"After finishing the interrupt sequence, the processor will start to execute the first instruction of the interrupt routine. This proves that the processor uses a sort of pipelining."

"RESET does not push program counter on stack, and it lasts probably 6 cycles after deactivating the signal. Like NMI, RESET preserves all registers except PC." (Datasheet: "six clock cycles".)

BRK cycle table (64doc): 1 fetch opcode; 2 read next byte, PC++; 3 push PCH; 4 push PCL; 5 push P (B set); 6 fetch PCL from `$FFFE`; 7 fetch PCH from `$FFFF`.

NESdev tick table for IRQ/NMI (derived from Visual 6502; identical shape):

```
1 PC     R  fetch opcode (and discard it - $00 (BRK) is forced into the opcode register instead)
2 PC     R  read next instruction byte (same as above, since PC increment is suppressed)
3 $0100,S W push PCH, S--
4 $0100,S W push PCL, S--
*** At this point, the signal status determines which interrupt vector is used ***
5 $0100,S W push P on stack (with B flag *clear*), S--
6 A       R fetch PCL (A = FFFE for IRQ, FFFA for NMI), set I flag
7 A       R fetch PCH (A = FFFF for IRQ, FFFB for NMI)
```
"A reset also goes through the same sequence, but suppresses writes, decrementing the stack pointer thrice without modifying memory. This is why the I flag is always set on reset." For BRK the same page marks the vector decision point after cycle 4 (before cycle 5's push of P).

## Edge/level detection and polling (NESdev "CPU interrupts")

- "The NMI input is edge-sensitive (reacts to high-to-low transitions in the signal) while the IRQ input is level-sensitive ... Both inputs are active low."
- NMI: "an edge detector. This edge detector polls the status of the NMI line during phi2 of each CPU cycle ... and raises an internal signal if the input goes from being high during one cycle to being low during the next. The internal signal goes high during phi1 of the cycle that follows the one where the edge is detected, and stays high until the NMI has been handled."
- IRQ: "If a low level is detected on the IRQ input during phi2 of a cycle, an internal signal is raised during phi1 the following cycle, remaining high for that cycle only."
- "For most instructions, this polling happens during the final cycle of the instruction, before the opcode fetch for the next instruction ... it's really the status of the interrupt lines at the end of the second-to-last cycle that matters." (i.e. an IRQ asserted during the last cycle of an instruction is not taken after it; consistent with 64doc: "must occur before the last cycle".)
- "If both an NMI and an IRQ are pending at the end of an instruction, the NMI will be handled and the pending status of the IRQ forgotten."
- "The interrupt sequences themselves do not perform interrupt polling, meaning at least one instruction from the interrupt handler will execute before another interrupt is serviced."

## CLI / SEI / PLP / RTI

"The RTI instruction affects IRQ inhibition immediately ... RTI restoring the I flag from the stack before polling for interrupts. The CLI, SEI, and PLP instructions on the other hand change the I flag after polling for interrupts (like all two-cycle instructions they poll the interrupt lines at the end of the first cycle), meaning they can effectively delay an interrupt until after the next instruction. For example, if an interrupt is pending and the I flag is currently set, executing CLI will execute the next instruction before the CPU invokes the IRQ handler."

Visual6502 wiki examples: "IRQ during CLI (IRQ has no effect on following instruction, interrupt occurs on the one after that.) Described as 'effect of CLI is delayed by one opcode'"; "IRQ during SEI which does take effect before the I bit is set" vs one half-cycle later "does not take effect: I has been set and masks the interrupt".

## Branch instructions and interrupt polling ("branch delay")

NESdev: "Interrupts are always polled before the second CPU cycle (the operand fetch), but not before the third CPU cycle on a taken branch. Additionally, for taken branches that cross a page boundary, interrupts are polled before the PCH fixup cycle ... An interrupt being detected at either of these polling points (including only being detected at the first one) will trigger a CPU interrupt."

Visual6502 (Hydrophilic): "in the last cycle of BNE (branch taken, no page cross), although the IRQ has been asserted and 'do IRQ' has been set true (cycle 6), the 'normal' and INTG lines are not updated. So the CPU continues with the next instruction ... Note if the branch were not taken, it would be the last cycle of the instruction." Summary rule for the emulator: a taken branch with no page cross has no poll in its last cycle (cycle 3), so an IRQ that would otherwise be taken after the branch is delayed until after the next instruction. A not-taken branch polls at the end of cycle 2 as normal. A page-crossing taken branch polls before the PCH-fix cycle (cycle 3; i.e. poll after cycle 3 is not performed at cycle 4... the sources describe the poll before the fixup cycle only: UNCONFIRMED how many cycles earlier this is relative to cycle 4's end; implement per NESdev text and validate against the VICE testprogs `interrupts` / Lorenz `irq`/`branchwrap` tests).

Forum references cited by the wiki (not fetched): 6502.org "A taken branch delays interrupt handling by one instruction"; AtariAge "A Taken branch before NMI delays NMI execution by one full instruction".

## Interrupt hijacking and lost NMI

NESdev: "if NMI is asserted during the first four ticks of a BRK instruction, the BRK instruction will execute normally at first (PC increments will occur and the status word will be pushed with the B flag set), but execution will branch to the NMI vector instead of the IRQ/BRK vector." "Similarly, an NMI can hijack an IRQ, and an IRQ can hijack a BRK." In the BRK/IRQ table "the signal status determines which interrupt vector is used" after cycle 4.

Visual6502 notes: an NMI asserted during the IRQ vector fetch can be lost ("2.5 cycles is too short for an NMI to be serviced if it falls during this critical time of fetching the IRQ vector"); an NMI "just prior to vector fetch, too late to usurp the IRQ" is serviced after the first instruction of the handler. Marked by that wiki as "needs to be studied and verified": treat as UNCONFIRMED for implementation.

64doc's own guess (explicitly "not measured"): "the processor will most probably jump to the NMI vector in every case, and then jump to the IRQ vector after processing the first instruction of the NMI handler."

## Interrupt-related C64 facts (from the 64doc "How Real Programmers Acknowledge Interrupts" section)

- Acknowledging by RMW: `LSR $D019` cycle 5 writes the old value back (acknowledges), cycle 6 writes the shifted value.
- Acknowledging both CIAs in one instruction: `LDX #$10 : LDA $DCFD,X` reads `$DC0D` then `$DD0D` (cycle 4 reads wrong-page address `$DC0D`, cycle 5 reads `$DD0D`). `STA $DDFD,X` reads `$DD0D` (dummy) and writes `$DE0D`.
- Branch-based tricks fetch opcodes from `$DD0A`/`$DD0B` etc. (see 64doc lines "With branch instructions").
- Interrupt sources on the C64 (6510desc): IRQ: VIC-II pin 8, CIA #1, expansion port pin 4; NMI: RESTORE key, CIA #2, expansion port pin D. "the IRQ signal must be applied until the CPU has checked this pin; a short IRQ pulse is not sufficient."
- VIC raster IRQ compare timing: "The test for reaching the interrupt raster line is done in cycle 1 of every line (for line 0, in cycle 2)." (Bauer 3.12.)

## Open items

- Exact cycle at which a CIA/VIC line change reaches the CPU's IRQ detector (one-cycle latency in sources 2/4): quote the Visual6502 stage description (stage 0 at phi2, stage 1 at next phi1, stage 2 at T0/T2 phi2) and validate against VICE testprogs; UNCONFIRMED for exact emulation.
- Whether NMI sets I flag: sources disagree (see above): UNCONFIRMED for 64doc's claim.
- The page-cross branch poll point: UNCONFIRMED in detail.
