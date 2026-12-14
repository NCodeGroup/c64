# Peddle (6502/6510 CPU core inside VirtualC64)

## Sources

- https://github.com/dirkwhoffmann/Peddle ("A cycle-accurate CPU emulator of the MOS Technology 65xx series").
- Also vendored in VirtualC64 at `VCCore/Components/CPU/Peddle/` (see `virtualc64.md`).

## Pinned version

- Latest release `v2.0`; repo HEAD when read `dc8ec1246076ee13a8235eaab689646f3fc72b06` (last push 2026-11-02). The `v2.0` tag's own commit SHA: UNCONFIRMED (not looked up). Not archived.

## Licence

MIT (GitHub SPDX `MIT`; source headers: "Copyright (C) Dirk W. Hoffmann ... Published under the terms of the MIT License"). Permissive: a reimplementation can borrow ideas freely; copying code needs the MIT notice kept.

## What the emulator uses it for

An independent cycle-accurate 6510 reference with documented interrupt-polling semantics and idle-access emulation, to compare per-cycle bus traces against our core.

## Files (VirtualC64 v6.2 copy)

`Peddle.cpp/.h`, `PeddleExec_cpp.h`, `PeddleInit_cpp.h`, `PeddleMemory_cpp.h`, `PeddleTypes.h`, `PeddleUtils.*`, `PeddleDebugger.*`, `PeddleDisassembler.*`, `SymbolTable.*`, `StrWriter.*`, `PeddleConfig.h`. The standalone repo's file list was not read: UNCONFIRMED.

## Design notes read from `Peddle.h` and `PeddleConfig.h`

- Table-driven micro-instructions: "Table storing the first microinstruction for each opcode" (`actionFunc[256]`), with mnemonic and addressing-mode tables.
- Templated on `CPURevision` (`reset<C>()`, `execute<C>()`, `execute<C>(int count)`, `executeInstruction<C>()`, `finishInstruction<C>()`); `hasProcessorPort<C>()` and `addrMask<C>()` select 6510 versus plain 6502 behaviour.
- Interrupts: comments describe sampling "the status of the NMI line during phi2 of each CPU cycle (i.e., during the second half of each cycle)" with an internal signal raised in phi1 of the next cycle, and IRQ polling "during the final cycle of the instruction". This is the behaviour to compare in interrupt-timing tests.
- `PEDDLE_EMULATE_IDLE_ACCESSES`: "The 65xx CPU is designed to perform a memory access in every clock cycle ... the result of an idle access can cause side effects, e.g., when a memory-mapped I/O register is read or written." Default `true`.
- Memory API: a "simple" API (`read`, `write`, `readDasm`) from which the higher-level accessors are synthesised, or an optimised high-level API (VirtualC64 implements its own).
- The $00/$01 processor port is virtual: `readPort/writePort/readPortDir/writePortDir/externalPortBits`.
- JAM handling: `cpuDidJam()` hook.

## Read at the pin (VirtualC64 v6.2)

Read on 2026-12-06 for [the CPU design](../designs/cpu.md), and again on 2026-12-07 for this section, at VirtualC64 v6.2, commit `9ca323a3d51a68aa7a888ad7d948fac8b26ac89a`, in `VCCore/Components/CPU/Peddle/`: `Peddle.h`, `Peddle.cpp`, `PeddleTypes.h`, `PeddleInit_cpp.h` and `PeddleExec_cpp.h`. Each file's header reads "Copyright (C) Dirk W. Hoffmann. www.dirkwhoffmann.de" and "Published under the terms of the MIT License". Every line of code below is quoted from them, with a macro's continuation lines joined into one.

### The executor

- `PeddleTypes.h` declares the micro-instructions as one dense enumeration, `enum MicroInstruction`. It starts `fetch,`, then `JAM, JAM_2,`, then `irq_2` to `irq_7` and `nmi_2` to `nmi_7`, then one entry per instruction, addressing mode and cycle, such as `ADC_zpg, ADC_zpg_2,`.
- `Peddle.h`: "Table storing the first microinstruction for each opcode", declared `static MicroInstruction actionFunc[256];`. The table holds numbers of that enumeration.
- `PeddleInit_cpp.h` fills the table through `registerCallback(u8 opcode, const char *mnemonic, AddrMode mode, MicroInstruction mInstr)`, commented "Table is write-once". Every opcode is first registered as `JAM`, by `registerCallback((u8)i, "???", AddrMode::ADDR_IMPLIED, JAM);`, and is then overwritten by its own entry, such as `registerCallback(0x8B, "ANE*", AddrMode::ADDR_IMMEDIATE, ANE_imm);`.
- `PeddleExec_cpp.h`: `execute<C>()`, called once per cycle, is one `switch (next)`. Its `case fetch:` checks `doNmi`, then `doIrq`, and otherwise runs `FETCH_IR` and `next = actionFunc[reg.ir];`.
- Instructions that share a step share its body, as in `case BCC_rel_2: case BCS_rel_2: case BEQ_rel_2: case BMI_rel_2:` and the other four branches.
- `#define CONTINUE next = (MicroInstruction)((int)next+1); return;` and `#define DONE     done<C>(); return;`. `done<C>()` ends with `reg.pc0 = reg.pc;` and `next = fetch;`.

### RDY

- `Peddle.h`, on `rdyLine`: "If the variable differs from 0, the RDY line is considered low. In this case, the CPU freezes on the next read (writes are unaffected)."
- Every read macro has the form `#define FETCH_IR if (likely(!rdyLine)) { LATCH_INSTR(read<C>(reg.pc++)); } else return;`. In a held cycle the step returns before it calls the memory, and `next` stays as it was. The write macros, such as `#define PUSH_PCH writeStack<C>(reg.sp--, HI_BYTE(reg.pc));`, have no such test.
- `rdyLineUp` is the "Cycle of the most recent rising edge of the RDY line", set in `releaseRdyLine`.
- SHA, SHX, SHY and TAS compute the stored value in the step that makes the dummy read, such as `case SHA_abs_y_3:`, with `reg.d = reg.a & reg.x & (rdyLineUp == clock ? 0xFF : reg.adh + 1);`. SHX has `reg.d = reg.x & (rdyLineUp == clock ? 0xFF : reg.adh + 1);` and SHY has `reg.y` in its place. On a page crossing, SHA continues `if (PAGE_BOUNDARY_CROSSED) { FIX_ADDR_HI; reg.adh = reg.a & reg.x & reg.adh; }`, and SHX and SHY do the same with `reg.x` and `reg.y`. TAS first sets `reg.sp = reg.a & reg.x;`.
- Read again on 2026-12-14 at the same commit: a statement that a step runs before its read macro runs in every cycle RDY holds the step, since the macro returns only where it stands. Of the steps of `execute<C>()`, a statement stands before the read macro in `case fetch:`, which calls the hook `nmiWillTrigger();` or `irqWillTrigger();` before its idle fetch, in `case PLP_3:`, whose `POLL_INT` the attempt that reads runs again, and in `case CLI:` and `case SEI:`.
- `case CLI:` is `POLL_INT`, `setI(0);`, `IDLE_READ_IMPLIED`, `DONE` (`PeddleExec_cpp.h`, lines 1239 to 1244), and `#define IDLE_READ_IMPLIED if (likely(!rdyLine)) readIdle<C>(reg.pc); else return;`. A CLI that RDY holds clears I in its first held cycle, and each later attempt, the one that reads among them, polls with I clear: an IRQ that is pending is taken right after the CLI.
- `case SEI:` is `POLL_IRQ`, `setI(1);`, `[[fallthrough]];` into `case SEI_cont:`, which is `next = SEI_cont;`, `IDLE_READ_IMPLIED`, `POLL_NMI`, `DONE` (lines 2234 to 2245). A SEI that RDY holds polls the IRQ once, in its first attempt, with the I it found, and sets I; the attempts after it are `SEI_cont`'s, and the one that reads polls only the NMI. An IRQ the detector shows at that first attempt is taken after the SEI, and one it first shows in a later held cycle is not.

### Interrupts

- `#define POLL_IRQ doIrq = (levelDetector.delayed() && !getI());`, `#define POLL_NMI doNmi = edgeDetector.delayed();` and `#define POLL_INT POLL_IRQ POLL_NMI`.
- `#define POLL_INT_AGAIN doIrq |= (levelDetector.delayed() != 0 && !getI()); doNmi |= (edgeDetector.delayed() != 0);`. It is used in `case branch_3_underflow:` and `case branch_3_overflow:`, the extra cycle of a taken branch that crosses a page.
- `case CLI:` runs `POLL_INT` before `setI(0);`. `case SEI:` runs `POLL_IRQ` before `setI(1);`, and `POLL_NMI` after its idle read.
- `case PLP_3:` runs `POLL_INT // Interrupts are polled before P is pulled`, then `PULL_P`.
- `case BRK_6:` runs `POLL_INT`, then `doNmi = false;`, commented "Only the level detector is polled here. This is the reason why only IRQs can be triggered right after a BRK command, but not NMIs."
- In `case fetch:`, with `doNmi` set, the step calls `nmiWillTrigger();`, makes an idle fetch, calls `edgeDetector.clear();`, and sets `doIrq = false; // NMI wins`. With only `doIrq` set, it calls `irqWillTrigger();` and makes an idle fetch.
- `Peddle.cpp`, `pullDownNmiLine`: "Check for falling edge on physical line", `if (!nmiLine) { edgeDetector.write(1); }`, then `nmiLine |= mask;`. A second source that pulls the line while another holds it makes no edge.

### Constants and P

- ANE: "Operation:   A = X & op & (A | 0xEE) (taken from Frodo)", coded `loadA(reg.x & reg.d & (reg.a | 0xEE));`.
- LXA: "Operation:   A = X = op & (A | 0xEE) (taken from Frodo)", coded `reg.x = reg.d & (reg.a | 0xEE);` then `loadA(reg.x);`.
- `Peddle.cpp`: `getP()` starts from `u8 result = 0b00100000;`, so bit 5 is set in every value it returns. `#define PUSH_P_WITH_B_SET writeStack<C>(reg.sp--, getP() | B_FLAG);` adds B.

### JAM and reset

- `case JAM:` is `cpuDidJam();` then `CONTINUE`, and `case JAM_2:` is `POLL_INT` then `DONE`. Neither step reads or writes.
- `reset<C>()` runs `reg = { };`, then `reg.pc = reg.pc0 = readResetVector();`, `setB(1);` and `setI(1);`. It loads the program counter inside the call, in no cycle of `execute<C>()`, and leaves the stack pointer at 0.

### Found by the trace comparison

- `case PLA_2:` is `reg.sp++;` then `CONTINUE` (`PeddleExec_cpp.h`, lines 1954 to 1957): it calls no memory function, while `PLP_2`, `RTI_2` and `RTS_2` start with `IDLE_PULL`. 64doc gives cycle 3 of PLA as a read of the stack ([6510-cpu.md](6510-cpu.md)), and SingleStepTests `68.json` records it ([singlestep-tests.md](singlestep-tests.md)). Measured on 2026-12-07 on Dormann's image: of 96,241,369 cycles, this project's trace and Peddle's differ in 2,647,625, each one cycle 3 of opcode `$68`, and in nothing else: addresses, data, kinds, registers, `p` and the line states are equal. RDY does not hold the step, because it runs none of the read macros that test `rdyLine`: under RDY low it is the one step that makes no access and raises the stack pointer, where `PLP_2`, `RTI_2` to `RTI_4`, `RTS_2`, `RTS_3`, `TXS` and the steps of LAS and TAS that set the stack pointer begin with a read macro and return (`PeddleExec_cpp.h` at the pin, read on 2026-12-12). The oracle's runner recognizes it by that and holds Peddle through its own RDY bit until the cycle the chip's read runs in ([ADR-1026](../decisions/1026-the-oracles-runner-holds-its-cpu-where-rdy-holds-plas-stack-read.md)); `test/trace/c64-pla-held.start.json` reaches it in cycle 6248.
- The model: `hasProcessorPort<C>()` is true for `MOS_6510` and `MOS_8502` (`Peddle.cpp`, lines 55 to 59), and then `read<C>` and `write<C>` send addresses 0 and 1 to `readPort`, `readPortDir`, `writePort` and `writePortDir` instead of `read` and `write` (`PeddleMemory_cpp.h`, lines 16 to 26 and 87 to 97). The executor's only other use of the model is `if constexpr (C != CPURevision::MOS_6507)` (`PeddleExec_cpp.h`, line 371). With `MOS_6502` the same instruction code runs over 64 KB of plain RAM.
- At an opcode fetch, `FETCH_IR` is `LATCH_INSTR(read<C>(reg.pc++))`, so inside `read` the address is the opcode's and `reg.pc` is already one past it; `done<C>()` sets `reg.pc0 = reg.pc`, so `reg.pc0` after an instruction is the next instruction's address.
