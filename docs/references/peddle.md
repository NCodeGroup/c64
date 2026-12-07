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
