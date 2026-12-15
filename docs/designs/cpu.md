# Design: the 6510 CPU

- **Status:** Accepted
- **Date:** 2026-12-06
- **Issue:** [#4](https://github.com/NCodeGroup/c64/issues/4), the epic E1 in [ROADMAP.md](../../ROADMAP.md)
- **Authors:** Marcin Polewski

This document is the design of the emulator's 6510: what it does in every cycle of every instruction, how it takes
interrupts, how the VIC-II stops it, and what state it keeps. It is built once E1's CPU stories are closed. It follows
[the whole design](emulator-design.md), whose sections it cites by number.

Every claim about hardware names its source. A fact a summary marks UNCONFIRMED is treated as unknown: the design picks
a behaviour, names the fact under [Open Questions](#open-questions) and says which test or oracle comparison settles it.

## Summary

The CPU is one TypeScript class that performs exactly one bus access per master cycle, dispatched by one `switch` on a
number that holds the opcode and the cycle within the instruction. It is a port of Peddle, the CPU of VirtualC64, and
its acceptance is suites that do not come from Peddle.

The central decisions:

1. [D1](#d1-the-cpu-is-ported-from-peddle): the CPU is ported from Peddle, not written from the documents.
2. [D2](#d2-the-dispatch-number-is-the-opcode-and-the-cycle): the dispatch number is `(opcode << 4) | cycle`, written
   as a hexadecimal literal in every `case`.
3. [D3](#d3-the-processor-port-belongs-to-the-bus): the processor port at `$00` and `$01` belongs to the bus, not to
   the CPU class.
4. [D4](#d4-interrupt-lines-are-sampled-into-two-latches-at-the-end-of-every-cycle): interrupt lines are sampled into
   two latches at the end of every cycle, and polled where Peddle polls them.
5. [D5](#d5-rdy-is-one-test-before-the-dispatch): RDY is one test before the dispatch.
6. [D6](#d6-the-magic-constants-are-configuration): the magic constants of ANE and LXA are configuration: `$EF` for
   ANE and `$EE` for LXA in the product, `$EE` for both in the test suites and the oracle.
7. [D7](#d7-a-jam-opcode-keeps-reading-the-bus): a JAM opcode keeps reading the bus as SingleStepTests records it.
8. [D8](#d8-reset-is-the-seven-cycle-sequence): reset is the seven-cycle sequence, power-on runs its first five cycles
   before the trace, and the trace starts at its sixth cycle.

## Goals and Non-Goals

- **G1.** Every opcode, documented or not, makes the bus accesses of SingleStepTests' `6502/v1` set in every cycle, and
  ends with its registers and memory: all 256 files pass.
- **G2.** Dormann's functional test reaches `$3469`.
- **G3.** The CPU's trace equals the oracle's in scope `cpu`, on every comparison E1 defines.
- **G4.** `cycle()` follows the brief's "Performance rules for the core's hot path": no allocation, one shape per
  function, a `switch`, numeric fields.
- **G5.** The same class serves the 1541's 6502 in E6: nothing in it knows the C64.

Non-goals: the 65C02, the 8502's seventh port line, the SO pin, a disassembler and a debugger. Breakpoints are the
headless runner's work, at instruction boundaries.

## Context

[ADR-1008](../decisions/1008-each-chip-is-ported-from-virtualc64-first.md) ports each chip from VirtualC64 and leaves
the CPU's case to this document. [ADR-1003](../decisions/1003-one-master-clock-steps-every-chip-each-cycle.md) fixes
the loop the CPU is called from, [ADR-1007](../decisions/1007-each-chip-keeps-its-state-in-one-block-at-offsets-from-one-layout-file.md)
its state block, and [ADR-1014](../decisions/1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md)
the oracle its trace is compared with.

The sources this document rests on, each a summary in `docs/references/`:

- [6510-cpu.md](../references/6510-cpu.md): the 6510 datasheet and 64doc, whose tables give the bus access of every
  cycle of every addressing mode.
- [6510-unintended-opcodes.md](../references/6510-unintended-opcodes.md): "No More Secrets" v0.98, for the
  undocumented opcodes.
- [6510-interrupt-timing.md](../references/6510-interrupt-timing.md): 64doc, the NESdev wiki and the Visual6502 wiki,
  for interrupts.
- [6510-processor-port.md](../references/6510-processor-port.md), [c64-pla.md](../references/c64-pla.md) and
  [vic-ii-bauer.md](../references/vic-ii-bauer.md): the port, the PLA and BA.
- [peddle.md](../references/peddle.md), [virtualc64.md](../references/virtualc64.md) and
  [singlestep-tests.md](../references/singlestep-tests.md): the port source, the oracle and the acceptance suite.

Three questions could not be decided from the summaries, so the primary sources they name were read on 2026-12-06, at
the pins the summaries record. What was found is cited below as "read at the pin":

- **Peddle**, `VCCore/Components/CPU/Peddle/` at VirtualC64 v6.2, commit
  `9ca323a3d51a68aa7a888ad7d948fac8b26ac89a`: `Peddle.h`, `Peddle.cpp`, `PeddleTypes.h` and `PeddleExec_cpp.h`.
- **64doc**, `$Id: 64doc,v 1.8 1994/06/03`: its matrix "6510 Instructions by Addressing Modes" and its section
  "6510/8502 Undocumented Commands".
- **SingleStepTests** `6502/v1` at commit `2f6980a2d95757486c7bee24355c360e40e2a224`: the whole of `00.json`,
  `02.json`, `6b.json`, `8b.json`, `93.json`, `9b.json`, `9c.json`, `9e.json`, `9f.json`, `ab.json` and `bb.json`, and
  the first 300,000 bytes of each of the 256 files, 186,553 tests in all.

[peddle.md](../references/peddle.md), [6510-cpu.md](../references/6510-cpu.md) and
[singlestep-tests.md](../references/singlestep-tests.md) quote what was read and measured there, each in a section of
its own, so a plan cites them rather than this document.

## Design

### 1. Shape

```ts
/** One access per call. The C64's bus decodes the PLA and the processor port; a test's bus is 64 KB of RAM. */
export interface Bus {
  read(address: number): number; // 0..65535 in, 0..255 out
  write(address: number, value: number): void;
}

/** The lines of section 2 of the whole design, one bit per source; the clock owns the object. */
export class LineState {
  irqLine = 0;
  nmiLine = 0;
  baLow = 0;
}

export class Cpu6510 {
  constructor(bus: Bus, lines: LineState, block: ArrayBuffer);

  aneMagic: number; // configuration, section 9.4
  lxaMagic: number;

  powerOn(): void; // every field to its power-on value, then reset()
  reset(): void; // the reset sequence starts with the next cycle()
  cycle(): void; // one master cycle: at most one bus access
  flush(): void; // fields -> block
  adopt(): void; // block -> fields

  // What the last cycle did, for the loop and the trace writer. Read-only outside the class.
  pc: number; a: number; x: number; y: number; s: number; p: number;
  state: number; // FETCH (0) at an instruction boundary
  kind: number; // KIND_READ, KIND_WRITE, KIND_FETCH, KIND_HELD or KIND_JAM
  addr: number; // the address of the last access made
  data: number; // the byte read or written
  jammed: number; // 1 from the second cycle of a JAM opcode until reset
}
```

Files, in `packages/core/src/`:

| File | Holds | Origin and header ([ADR-1009](../decisions/1009-upstream-code-is-placed-by-the-licence-of-each-file.md)) |
| --- | --- | --- |
| `cpu/cpu.ts` | `Cpu6510`: the fields, `cycle()` with its `switch`, the arithmetic helpers, `flush()` and `adopt()` | Ported from `PeddleExec_cpp.h` and `Peddle.cpp`. Outside `vendor/`: the project's two header lines, then the upstream files and commit, the line "Copyright (C) Dirk W. Hoffmann. www.dirkwhoffmann.de" and the MIT notice in full |
| `cpu/cpu-states.ts` | The pseudo-opcode numbers, the `KIND_*` numbers, and the tables `WRITE_STEP` (section 4) and `VALID_STEP` (section 3) | The project's own |
| `cpu/bus.ts` | `Bus` and a `FlatBus` over 64 KB for tests | The project's own |
| `clock/lines.ts` | `LineState` | The project's own |
| `state/layout.ts` | The offsets of section 3 | The project's own |

The step that ports a file quotes the header it read, as ADR-1009 asks. Peddle's files say "Published under the terms
of the MIT License" and do not hold the licence's text ([peddle.md](../references/peddle.md)); the step takes the text
from the `LICENSE` file of Peddle's repository and names the commit it read it at.

Nothing here is C64-specific. The C64's bus (E2) implements `Bus`; the 1541's 6502 (E6) is the same class over the
drive's bus and its own `LineState`. Whether E6 shares the class or stamps a second copy of the file, so that each
`this.bus.read` call site sees one bus class, is E6's decision by the benchmark.

### 2. What the port keeps and what it changes

Peddle's executor is one `switch (next)` over an enumeration of micro-instructions, one per instruction, addressing
mode and cycle, with instructions that share a cycle grouped under one body; `actionFunc[256]` holds the first
micro-instruction of each opcode, as a number, and `CONTINUE` is `next + 1` (read at the pin). That is the form the
hot-path rules ask for, so the port keeps Peddle's cases and their order of work inside each case.

The port changes five things:

| Peddle | This CPU | Why |
| --- | --- | --- |
| `next` is a dense enumeration, looked up in `actionFunc` after the fetch | `state = (opcode << 4) \| cycle`, with no lookup | [D2](#d2-the-dispatch-number-is-the-opcode-and-the-cycle) |
| The CPU answers `$00` and `$01` itself, through `readPort` and `writePort` | Every access goes to the bus | [D3](#d3-the-processor-port-belongs-to-the-bus) |
| `reset()` loads the program counter from the vector with no bus cycle | The seven-cycle sequence of section 6.5 | [D8](#d8-reset-is-the-seven-cycle-sequence) |
| A JAM opcode makes no access after its fetch | The reads of section 9.5 | [D7](#d7-a-jam-opcode-keeps-reading-the-bus) |
| ANE and LXA use `0xEE` | `aneMagic` and `lxaMagic` | [D6](#d6-the-magic-constants-are-configuration) |

Where a suite of G1 or G2 and Peddle disagree, the suite wins and the difference is recorded as
[ADR-1008](../decisions/1008-each-chip-is-ported-from-virtualc64-first.md), item 5, says.

### 3. State

The registers and the per-instruction state are numeric fields of the class, as
[ADR-1007](../decisions/1007-each-chip-keeps-its-state-in-one-block-at-offsets-from-one-layout-file.md) allows for hot
scalars. `flush()` writes every one of them into the `CPU ` block and `adopt()` reads every one back, at a cycle
boundary. The block is 48 bytes, layout version 1:

| Offset | Type | Field | Meaning |
| --- | --- | --- | --- |
| 0 | `Uint32` | FourCC | `CPU ` |
| 4 | `Uint16` | layout version | 1 |
| 6 | `Uint16` | reserved | 0 |
| 8 | `Uint32` | byte length | 48 |
| 12 | `Uint32` | reserved | 0 |
| 16 | `Uint16` | `pc` | Program counter |
| 18 | `Uint16` | `pc0` | Address of the opcode of the instruction in progress |
| 20 | `Uint16` | `state` | `(opcode << 4) \| cycle`; 0 at an instruction boundary |
| 22 | `Uint16` | `ad` | Address latch: the effective address, or the vector's address in an interrupt sequence |
| 24 | `Uint16` | `addr` | Address of the last access made |
| 26 | `Uint16` | reserved | 0 |
| 28 | `Uint8` | `a` | Accumulator |
| 29 | `Uint8` | `x` | Index X |
| 30 | `Uint8` | `y` | Index Y |
| 31 | `Uint8` | `s` | Stack pointer |
| 32 | `Uint8` | `p` | N, V, D, I, Z and C in their bits; bits 4 and 5 are always 0 here |
| 33 | `Uint8` | `d` | Data latch: the operand, or the value a read-modify-write instruction is working on |
| 34 | `Uint8` | `ptr` | Zero-page pointer of the indirect modes |
| 35 | `Uint8` | `cross` | 1 when adding the index carried into the high byte |
| 36 | `Uint8` | `irqSeen` | The IRQ line as sampled at the end of the last cycle |
| 37 | `Uint8` | `nmiSeen` | 1 from the cycle a falling edge on NMI was sampled until an NMI sequence takes it |
| 38 | `Uint8` | `nmiLevel` | The NMI line as sampled at the end of the last cycle |
| 39 | `Uint8` | `doIrq` | The last poll found an IRQ to take |
| 40 | `Uint8` | `doNmi` | The last poll found an NMI to take |
| 41 | `Uint8` | `held` | 1 when RDY held the last cycle |
| 42 | `Uint8` | `jammed` | 1 after a JAM opcode |
| 43 | `Uint8` | `kind` | What the last cycle did |
| 44 | `Uint8` | `data` | The byte of the last access |
| 45–47 | `Uint8` | reserved | 0 |

The B flag is not state: "the B flag doesn't actually exist in the CPU"
([6510-unintended-opcodes.md](../references/6510-unintended-opcodes.md)), and of bit 5 64doc says "To the current
knowledge, this flag is always 1" (read at the pin). A push of `p` adds them: `p | 0x30` for PHP and BRK, `p | 0x20`
for an IRQ or NMI. A pull clears them. SingleStepTests carries both bits through its `p` values (`00.json`: 106
before, 110 after, read at the pin), so the Harte harness compares `p` with bits 4 and 5 masked out.

`aneMagic` and `lxaMagic` are configuration, not state: they are in the machine's configuration, which a snapshot
carries beside its blocks ([the whole design](emulator-design.md#45-chip-state-and-snapshots)).

Power-on values: `a`, `x`, `y`, `s`, `p` and every latch are 0, and `powerOn()` then starts the reset sequence, which
leaves `s` at `$FD` and I set. The whole machine's power-on runs the sequence's first five cycles itself, with no
other chip stepped ([D8](#d8-reset-is-the-seven-cycle-sequence)). Reset changes no register but the program counter,
the stack pointer and I ([6510-cpu.md](../references/6510-cpu.md),
[6510-interrupt-timing.md](../references/6510-interrupt-timing.md)).

A snapshot may be taken in the middle of an instruction, since the machine saves at a cycle boundary, not an
instruction boundary: `state` and the latches carry the instruction on. `adopt()` refuses a block whose `state` is not
a step some instruction reaches, by a second table, `VALID_STEP`.

### 4. One cycle

```ts
cycle(): void {
  const lines = this.lines;
  const st = this.state;
  if (lines.baLow !== 0 && WRITE_STEP[st] === 0) {
    // RDY is low and this step reads: no bus access, and the step runs again next cycle (section 7)
    if (st === STATE_CLI) this.p &= 0xfb;
    else if (st === STATE_SEI && this.held === 0) {
      this.doIrq = this.irqSeen & ((this.p >> 2) ^ 1) & 1;
      this.p |= 0x04;
    }
    this.held = 1;
    this.kind = KIND_HELD;
  } else {
    switch (st) { /* section 5: exactly one this.bus.read or this.bus.write */ }
    this.held = 0;
  }
  const nmi = lines.nmiLine !== 0 ? 1 : 0;   // sample the lines, held or not
  if (nmi > this.nmiLevel) this.nmiSeen = 1;
  this.nmiLevel = nmi;
  this.irqSeen = lines.irqLine !== 0 ? 1 : 0;
}
```

- The loop calls `cycle()` after both CIAs and the VIC-II have stepped
  ([the whole design](emulator-design.md#2-order-of-events-within-a-cycle)), so `lines` holds what those chips drive in
  this cycle. The expansion port steps after the CPU, so the loop calls `sampleLines()` right after that step. It
  holds the four statements of the sample above and nothing else, so a line the expansion port changes in cycle `c`
  is in the latches at the end of `c`, as a CIA's is
  ([ADR-1027](../decisions/1027-the-cpu-samples-its-interrupt-lines-after-the-cycles-last-step.md)).
- `WRITE_STEP` is a `Uint8Array` indexed by `state`, 1 for the steps that write: the last cycle of a write instruction,
  the last two of a read-modify-write instruction, cycle 3 of PHA and PHP, cycles 4 and 5 of JSR, and cycles 3 to 5 of
  BRK and of the IRQ and NMI sequences ([6510-cpu.md](../references/6510-cpu.md)). It is built once, when the module
  loads. The array is read only while BA is low.
- A case of the `switch` reads `irqSeen` and `nmiSeen` before the end of the cycle updates them, so a poll sees the
  lines as they were at the end of the previous cycle (section 6.1).
- A case that tests `held` (SEI's, section 7, and those of section 9.3) does so before it is cleared.

### 5. Micro-steps

Cycle 1 of every instruction is `state` `FETCH` (0):

- When `doNmi` or `doIrq` is set: read `pc` and discard the byte, do not increment `pc`, and enter the NMI or IRQ
  sequence at its cycle 2 (section 6.4). `kind` is `KIND_READ`.
- Otherwise: `pc0 = pc`, read `pc` into the opcode, increment `pc`, and set `state = (opcode << 4) | 2`. `kind` is
  `KIND_FETCH`.

Every later cycle is one row below. The tables are 64doc's ([6510-cpu.md](../references/6510-cpu.md)); `R` is a read
and `W` a write. `I` is X or Y. "Dummy" means the byte read is discarded; the access still reaches the bus, because a
dummy access to an I/O register has its effect there. "Execute" applies the instruction's operation to `d` (section 9);
"poll" is the interrupt poll of section 6.2 and is always the last thing the instruction's final cycle does, except
where section 6.3 says otherwise. After "done", `state = FETCH`.

Which opcodes use which table is [the opcode lookup](../lookups/opcodes.ts): its `mode` picks the heading and its
`access` the column.

**Implied and accumulator** (`mode` `imp` or `acc`, `access` `none`), 2 cycles:

| Cycle | Access | Work |
| --- | --- | --- |
| 2 | R `pc`, dummy | Poll, then execute on the registers; done |

**Immediate** (`imm`), 2 cycles:

| Cycle | Access | Work |
| --- | --- | --- |
| 2 | R `pc` → `d` | `pc++`; execute; poll; done |

**Zero page** (`zp`):

| Cycle | Read, 3 cycles | Write, 3 cycles | Read-modify-write, 5 cycles |
| --- | --- | --- | --- |
| 2 | R `pc` → `ad`; `pc++` | the same | the same |
| 3 | R `ad` → `d`; execute; poll; done | W `ad` ← register; poll; done | R `ad` → `d` |
| 4 | | | W `ad` ← `d`, the old value; then execute on `d` |
| 5 | | | W `ad` ← `d`, the new value; poll; done |

**Zero page indexed** (`zpx`, `zpy`). The sum stays in page zero: "no carry is added to the high order 8 bits".

| Cycle | Read, 4 cycles | Write, 4 cycles | Read-modify-write, 6 cycles |
| --- | --- | --- | --- |
| 2 | R `pc` → `ad`; `pc++` | the same | the same |
| 3 | R `ad`, dummy; `ad = (ad + I) & 0xff` | the same | the same |
| 4 | R `ad` → `d`; execute; poll; done | W `ad` ← register; poll; done | R `ad` → `d` |
| 5 | | | W `ad` ← old; execute |
| 6 | | | W `ad` ← new; poll; done |

**Absolute** (`abs`):

| Cycle | Read, 4 cycles | Write, 4 cycles | Read-modify-write, 6 cycles |
| --- | --- | --- | --- |
| 2 | R `pc` → low byte of `ad`; `pc++` | the same | the same |
| 3 | R `pc` → high byte of `ad`; `pc++` | the same | the same |
| 4 | R `ad` → `d`; execute; poll; done | W `ad` ← register; poll; done | R `ad` → `d` |
| 5 | | | W `ad` ← old; execute |
| 6 | | | W `ad` ← new; poll; done |

**Absolute indexed** (`abx`, `aby`). In cycle 3 the index is added to the low byte only; `cross` is the carry. Until
the high byte is fixed, `ad` is "smaller by one page" than the right address.

| Cycle | Read, 4 or 5 cycles | Write, 5 cycles | Read-modify-write, 7 cycles |
| --- | --- | --- | --- |
| 2 | R `pc` → low byte of `ad`; `pc++` | the same | the same |
| 3 | R `pc` → high byte; `pc++`; add I to the low byte, set `cross` | the same | the same |
| 4 | R `ad` → `d`. Without `cross`: execute; poll; done. With it: `ad += 0x100` | R `ad`, dummy; if `cross`, `ad += 0x100` | R `ad`, dummy; if `cross`, `ad += 0x100` |
| 5 | R `ad` → `d`; execute; poll; done | W `ad` ← register; poll; done | R `ad` → `d` |
| 6 | | | W `ad` ← old; execute |
| 7 | | | W `ad` ← new; poll; done |

**Indexed indirect** (`izx`). The pointer and its second byte stay in page zero.

| Cycle | Read, 6 cycles | Write, 6 cycles | Read-modify-write, 8 cycles |
| --- | --- | --- | --- |
| 2 | R `pc` → `ptr`; `pc++` | the same | the same |
| 3 | R `ptr`, dummy; `ptr = (ptr + x) & 0xff` | the same | the same |
| 4 | R `ptr` → low byte of `ad`; `ptr = (ptr + 1) & 0xff` | the same | the same |
| 5 | R `ptr` → high byte of `ad` | the same | the same |
| 6 | R `ad` → `d`; execute; poll; done | W `ad` ← register; poll; done | R `ad` → `d` |
| 7 | | | W `ad` ← old; execute |
| 8 | | | W `ad` ← new; poll; done |

**Indirect indexed** (`izy`):

| Cycle | Read, 5 or 6 cycles | Write, 6 cycles | Read-modify-write, 8 cycles |
| --- | --- | --- | --- |
| 2 | R `pc` → `ptr`; `pc++` | the same | the same |
| 3 | R `ptr` → low byte of `ad`; `ptr = (ptr + 1) & 0xff` | the same | the same |
| 4 | R `ptr` → high byte; add Y to the low byte, set `cross` | the same | the same |
| 5 | R `ad` → `d`. Without `cross`: execute; poll; done. With it: `ad += 0x100` | R `ad`, dummy; if `cross`, `ad += 0x100` | R `ad`, dummy; if `cross`, `ad += 0x100` |
| 6 | R `ad` → `d`; execute; poll; done | W `ad` ← register; poll; done | R `ad` → `d` |
| 7 | | | W `ad` ← old; execute |
| 8 | | | W `ad` ← new; poll; done |

**Relative** (`rel`), 2, 3 or 4 cycles:

| Cycle | Access | Work |
| --- | --- | --- |
| 2 | R `pc` → `d` | `pc++`; poll. Branch not taken: done |
| 3 | R `pc`, dummy | Add `d`, as a signed byte, to `pc`. High byte of `pc` unchanged: done, with no poll |
| 4 | R at the new low byte with the old high byte, dummy | Poll again, keeping what cycle 2's poll found; done |

**Jumps, calls and returns:**

| Cycle | JMP `abs`, 3 | JMP `ind`, 5 | JSR, 6 | RTS, 6 | RTI, 6 |
| --- | --- | --- | --- | --- | --- |
| 2 | R `pc` → low byte of `ad`; `pc++` | the same | the same | R `pc`, dummy | R `pc`, dummy |
| 3 | R `pc` → high byte; `pc = ad`; poll; done | R `pc` → high byte of `ad`; `pc++` | R `$0100 + s`, dummy | R `$0100 + s`, dummy; `s++` | R `$0100 + s`, dummy; `s++` |
| 4 | | R `ad` → low byte of `pc`; add 1 to the low byte of `ad` only | W `$0100 + s` ← high byte of `pc`; `s--` | R `$0100 + s` → low byte of `pc`; `s++` | R `$0100 + s` → `p`; `s++` |
| 5 | | R `ad` → high byte of `pc`; poll; done | W `$0100 + s` ← low byte of `pc`; `s--` | R `$0100 + s` → high byte of `pc` | R `$0100 + s` → low byte of `pc`; `s++` |
| 6 | | | R `pc` → high byte of `ad`; `pc = ad`; poll; done | R `pc`, dummy; `pc++`; poll; done | R `$0100 + s` → high byte of `pc`; poll; done |

JMP `ind` never carries into the pointer's high byte: "JMP ($01FF) fetches PCL from $01FF and PCH from $0100". JSR
pushes the address of its own third byte, and RTS adds one to what it pulls.

**Stack:**

| Cycle | PHA, PHP, 3 | PLA, PLP, 4 |
| --- | --- | --- |
| 2 | R `pc`, dummy | R `pc`, dummy |
| 3 | W `$0100 + s` ← `a`, or `p \| 0x30`; `s--`; poll; done | R `$0100 + s`, dummy; `s++` |
| 4 | | PLA: R `$0100 + s` → `a`, set N and Z; poll; done. PLP: poll, then R `$0100 + s` → `p`; done |

**BRK**, 7 cycles:

| Cycle | Access | Work |
| --- | --- | --- |
| 2 | R `pc`, dummy | `pc++` |
| 3 | W `$0100 + s` ← high byte of `pc` | `s--` |
| 4 | W `$0100 + s` ← low byte of `pc` | `s--` |
| 5 | W `$0100 + s` ← `p \| 0x30` | First the vector: when `nmiSeen` is set, clear it and `ad = $FFFA`, else `ad = $FFFE`. Then `s--` |
| 6 | R `ad` → low byte of `pc` | Set I |
| 7 | R `ad + 1` → high byte of `pc` | Poll the IRQ only (section 6.3); done |

### 6. Interrupts

#### 6.1 Detectors

"The NMI input is edge-sensitive … while the IRQ input is level-sensitive." The NMI's edge detector "polls the status
of the NMI line during phi2 of each CPU cycle … and raises an internal signal if the input goes from being high during
one cycle to being low during the next. The internal signal goes high during phi1 of the cycle that follows the one
where the edge is detected, and stays high until the NMI has been handled." For the IRQ, "if a low level is detected on
the IRQ input during phi2 of a cycle, an internal signal is raised during phi1 the following cycle, remaining high for
that cycle only" ([6510-interrupt-timing.md](../references/6510-interrupt-timing.md)).

The end of `cycle()` is that phi2 sample: `irqSeen` is the level, and `nmiSeen` is set by a rise of `nmiLine` from zero
between two samples. Both are sampled in every master cycle, a held one included. The NMI line has three sources wired
together (CIA2, RESTORE and the expansion port), so a second source pulling it while the first still holds it makes no
edge, as in Peddle's `pullDownNmiLine` (read at the pin).

#### 6.2 The poll

A poll is:

```ts
this.doIrq = this.irqSeen & ((this.p >> 2) ^ 1) & 1;   // IRQ seen and I clear
this.doNmi = this.nmiSeen;
```

It runs inside the final cycle of an instruction, so it sees the lines as sampled at the end of the cycle before:
"it's really the status of the interrupt lines at the end of the second-to-last cycle that matters"
([6510-interrupt-timing.md](../references/6510-interrupt-timing.md)). Cycle 1 of the next instruction then starts an
NMI sequence when `doNmi` is set, else an IRQ sequence when `doIrq` is set: "if both an NMI and an IRQ are pending at
the end of an instruction, the NMI will be handled and the pending status of the IRQ forgotten". The IRQ, being a
level, is found again by a later poll.

With the loop's order, a line a CIA or the VIC-II pulls in its step of cycle `c` is sampled at the end of `c` and seen
by a poll in `c + 1`. When `c + 1` is an instruction's final cycle, the interrupt sequence runs in cycles `c + 2` to
`c + 8` and the handler's first opcode is fetched in `c + 9`. A line the expansion port pulls in its step of cycle
`c`, after the CPU's, is sampled by `sampleLines()` in `c` and has the same timing, as in the oracle
([virtualc64-c64-interrupts.md](../references/virtualc64-c64-interrupts.md), "The expansion port"). The hijack test
of section 6.4 reads `nmiSeen` too, so an NMI edge that sample finds in a sequence's fourth cycle takes the NMI
vector, where the oracle leaves it to the next poll; no cartridge read pulls NMI from its per-cycle step
([ADR-1027](../decisions/1027-the-cpu-samples-its-interrupt-lines-after-the-cycles-last-step.md), decision 4).

#### 6.3 Where the poll differs

| Instruction | Poll | Source |
| --- | --- | --- |
| CLI, SEI | Before the flag changes, so the change takes effect one instruction late. Where RDY holds the instruction's last cycle, the flag changes in the first held cycle (section 7) | NESdev: they "change the I flag after polling for interrupts"; Peddle, read at the pin |
| PLP | In cycle 4, before `p` is loaded | The same |
| RTI | In cycle 6, with the I that cycle 4 pulled: "RTI restoring the I flag from the stack before polling" | NESdev |
| Branch not taken | In cycle 2, as any two-cycle instruction | NESdev |
| Branch taken, same page | In cycle 2 only. Cycle 3 does not poll, so an interrupt first seen there waits for the end of the next instruction: the branch delay | NESdev: polled "before the second CPU cycle … but not before the third CPU cycle on a taken branch"; Visual6502 wiki |
| Branch taken, other page | In cycle 2 and again in cycle 4, either one enough | NESdev: "polled before the PCH fixup cycle"; Peddle's `POLL_INT_AGAIN`, read at the pin |
| BRK | In cycle 7, the IRQ only | Peddle, read at the pin: "only IRQs can be triggered right after a BRK command, but not NMIs" |
| IRQ and NMI sequences, reset | None: "at least one instruction from the interrupt handler will execute before another interrupt is serviced" | NESdev |
| JAM | None, ever | No More Secrets: "No hardware interrupts will execute either" |

#### 6.4 The IRQ and NMI sequences

Both take 7 cycles and have BRK's shape, with the program counter held and B pushed clear
([6510-interrupt-timing.md](../references/6510-interrupt-timing.md)). They are pseudo-opcodes `0x101` (IRQ) and `0x102`
(NMI), so their steps are the states `0x1012` to `0x1017` and `0x1022` to `0x1027`; cycle 1 is the `FETCH` state:

| Cycle | Access | Work |
| --- | --- | --- |
| 1 | R `pc`, dummy | The `FETCH` state's interrupt branch: `pc` is not incremented. For an NMI, clear `nmiSeen`. Clear `doIrq` and `doNmi` |
| 2 | R `pc`, dummy | |
| 3 | W `$0100 + s` ← high byte of `pc` | `s--` |
| 4 | W `$0100 + s` ← low byte of `pc` | `s--` |
| 5 | W `$0100 + s` ← `p \| 0x20` | First the vector. IRQ: when `nmiSeen` is set, clear it and `ad = $FFFA`, else `ad = $FFFE`. NMI: `ad = $FFFA`. Then `s--` |
| 6 | R `ad` → low byte of `pc` | Set I |
| 7 | R `ad + 1` → high byte of `pc` | Done, with no poll |

The vector is chosen after cycle 4: "at this point, the signal status determines which interrupt vector is used", so
"an NMI can hijack an IRQ", and a BRK likewise, which then still pushes B set
([6510-interrupt-timing.md](../references/6510-interrupt-timing.md)). The choice is the first thing cycle 5 does, so
it sees cycle 4's sample, which is the port of Peddle's `edgeDetector.current()` under this loop's order. An NMI edge
sampled after cycle 4 stays in `nmiSeen` and is taken after the handler's first instruction.

I is set in cycle 6 for the NMI too. 64doc says the NMI "does not affect its state"; the NESdev table, derived from
Visual6502, sets it for both, and so does Peddle. The transistor-level source is followed, and
[Q1](#open-questions) names what settles it.

Neither sequence touches D: "interrupts do not affect flags"
([6510-unintended-opcodes.md](../references/6510-unintended-opcodes.md)).

#### 6.5 Reset

Reset "goes through the same sequence, but suppresses writes, decrementing the stack pointer thrice without modifying
memory" ([6510-interrupt-timing.md](../references/6510-interrupt-timing.md)). It is pseudo-opcode `0x100`, whose
steps are the states `0x1001` to `0x1007`, cycle 1 included:

| Cycle | Access | Work |
| --- | --- | --- |
| 1, 2 | R `pc`, dummy | `reset()` clears `jammed`, `doIrq`, `doNmi`, `nmiSeen` and `held`, and sets `state` to `0x1001`, the first of these |
| 3, 4, 5 | R `$0100 + s`, dummy | `s--` |
| 6 | R `$FFFC` → low byte of `pc` | Set I |
| 7 | R `$FFFD` → high byte of `pc` | Done, with no poll |

None of its steps is in `WRITE_STEP`, so RDY can hold any of them. Power-on runs cycles 1 to 5 itself, with the master
counter at 0 and no other chip stepped, so the trace starts at cycle 6: cycle 0 of the counter and of the trace is the
read of `$FFFC`, and in it the VIC-II takes its first step ([D8](#d8-reset-is-the-seven-cycle-sequence);
[the whole design](emulator-design.md#112-the-trace-format)). A `reset` event runs all seven steps with the other chips
stepping, and takes more than seven cycles where BA is low, since a held step runs again in the next cycle: its three
stack cycles are reads, the three consecutive writes occurring "during interrupts except -RESET"
([6510-cpu.md](../references/6510-cpu.md)). The trace writes each cycle before the read of `$FFFC` as an `x` line
(section 11), and the start states `test/trace/c64-reset-ba.start.json` and `c64-reset-irq.start.json` reset where the
VIC-II pulls BA. `c64-reset-cia.start.json` resets three times while CIA 1 holds IRQ, the last two while CIA 2 also
holds NMI and the last in the cycle the NMI sequence that the poll has found would start in: each CIA's reset releases
its line, and `reset()` drops that NMI.

That RDY holds these steps follows from the rule for reads, and perfect6502 shows the 6502's netlist doing so: with
RDY first low in each of cycles 0 to 7 after the reset line rises (numbered as the run numbers them, with the read of
`$FFFC` in cycle 6, not as the trace does), that cycle's read repeats while RDY stays low, nothing is written, the
stack pointer steps down three times in all, and the sequence goes on where it stopped
([visual6502.md](../references/visual6502.md#a-perfect6502-run-with-rdy-low-during-reset), [Q15](#open-questions)).

### 7. RDY and BA

On the C64 the CPU's RDY input is BA: when BA is low "the processor may do write accesses, stops on first read", and
"RDY is ignored during writes (This is why you must wait 3 cycles before doing any DMA -- the maximum number of
consecutive writes is 3, which occurs during interrupts except -RESET.)"
([vic-ii-bauer.md](../references/vic-ii-bauer.md), [6510-cpu.md](../references/6510-cpu.md)).

- The test is the first line of `cycle()`. A held cycle makes no bus access, and the same step runs again in the next
  cycle. It changes nothing but `held`, `kind` and the two samples, except in the last cycle of CLI and of SEI, the two
  steps whose work Peddle does before its read macro tests RDY ([peddle.md](../references/peddle.md), "RDY"): a held CLI
  clears I, and a held SEI, in its first held cycle, polls the IRQ with the I it found and then sets I.
- A held read never reaches the bus, so it acknowledges nothing. This agrees with the PLA, which redirects the dummy
  reads of the three warning cycles to RAM ([c64-pla.md](../references/c64-pla.md)): in this design those reads do
  not happen at all, since the CPU stops on the first one.
- `baLow` has one bit for the VIC-II and one for the expansion port, so an REU's DMA stops the CPU the same way.
- The CPU does not model AEC. When the VIC-II holds the bus in the second phase, BA has been low for three cycles and
  the CPU is held; the VIC-II's own access in that phase is the VIC-II's work.
- The interrupt samples keep running while the CPU is held, and the poll runs when the held cycle finally completes,
  with the sample of the cycle before ([Q4](#open-questions)). After a held CLI that poll sees I clear, so an IRQ that
  is pending is taken right after the CLI, not one instruction late. After a held SEI the completing cycle polls only
  the NMI, so an IRQ that was pending when the hold began is taken after the SEI, and one first seen during the hold
  waits for I to clear. The oracle's `c64-cli-sei-held` holds all three cases, and tests 6 and 7 of VICE's
  `interrupts/irqdma` time them under sprite DMA ([vice-testprogs.md](../references/vice-testprogs.md)).

### 8. The processor port

The 6510 has "an 8-bit Bi-Directional I/O Port … with the Output Register at Address 0001 and the Data-Direction
Register at Address 0000" ([6510-processor-port.md](../references/6510-processor-port.md)). In this design the port is
part of the C64's bus, built in E2, not of `Cpu6510`:

- The CPU calls `bus.read` and `bus.write` for every address, `$0000` and `$0001` included.
- The C64's bus tests `address < 2` first. A read returns the direction register or the port's data as the summary
  describes them, with the fading bits 6 and 7. A write stores the register and then:
  1. computes the three banking lines as `(~direction | data) & 7`, an input reading 1 through its pull-up
     ([6510-processor-port.md](../references/6510-processor-port.md), [c64-pla.md](../references/c64-pla.md));
  2. hands them to the PLA, which rebuilds the banking configuration before the next access;
  3. updates the Datasette's motor and write lines, and schedules or cancels the fade events of scheduler slots
     `PORT_FADE6` and `PORT_FADE7`;
  4. writes the byte the VIC-II read in the cycle's first phase into RAM at that address, because "the byte read by
     the VIC in the first clock phase will be written to RAM" ([6510-processor-port.md](../references/6510-processor-port.md)).
- The port's state is in the `MEM ` block, and the trace's `p` group comes from the bus.

A write to `$01` therefore changes banking for the access of the next cycle, never for the write itself.

The port's own design is ported from the oracle ([virtualc64-memory.md](../references/virtualc64-memory.md)) and built
in `packages/core/src/memory/c64-bus.ts`:

- **Read.** `$00` returns the direction register. `$01` returns `(data & direction) | ((charge | $17) & ~direction)`:
  an output reads its data bit; an input reads 1 on bits 0 to 2, through their pull-ups, and on bit 4, the Datasette's
  sense line with no PLAY key down, 0 on bit 5, and its charge on bits 3, 6 and 7.
- **The charge.** A write to `$00` that turns bit 3, 6 or 7 from an output to an input while its data bit is 1 charges
  it, and one that turns it to an output clears its charge; a write to `$01` never changes a charge. Bits 6 and 7 lose
  their charge 350,000 cycles after it starts, the oracle's `dischargeCyclesVICE`, through the events of scheduler
  slots `PORT_FADE6` and `PORT_FADE7`, which the write to `$00` schedules or cancels; bit 3 keeps its charge, as in the
  oracle. The oracle adds no random jitter to the time, as VICE does
  ([6510-processor-port.md](../references/6510-processor-port.md)).
- **Power-on and reset.** Power-on sets the direction register to `$00` and the data register to `$FF`, the oracle's
  hard reset; the reset line sets both to `$00`, its soft reset. Both clear the charge and cancel both events, so right
  after either `$00` reads `$00` and `$01` reads `$17` ([Q13](#open-questions)). The data register is therefore `$FF`
  after power-on and `$00` after a reset: the machine's power-on does not call the bus's `reset()`
  ([D8](#d8-reset-is-the-seven-cycle-sequence)).
- **The Datasette's lines,** the motor on bit 5 and the sense on bit 4, are the Datasette's story's,
  [#10](https://github.com/NCodeGroup/c64/issues/10): until it lands, bit 4 reads as no key down and bit 5 drives
  nothing.

The `MEM ` block holds the bus's state, layout version 1, 66,584 bytes. The offsets are constants of
`packages/core/src/state/layout.ts`.

| Offset | Constant | Type | Holds |
| --- | --- | --- | --- |
| 0 | header | 16 bytes | FourCC `MEM `, version 1, length 66,584 |
| 16 | `MEM_RAM` | `Uint8` x 65,536 | RAM |
| 65552 | `MEM_COLOR_RAM` | `Uint8` x 1,024 | Colour RAM; the low four bits of each byte are its colour |
| 66576 | `MEM_PORT_DIRECTION` | `Uint8` | `$00`, the direction register |
| 66577 | `MEM_PORT_DATA` | `Uint8` | The data register as written |
| 66578 | `MEM_PORT_CHARGE` | `Uint8` | The charge of bits 3, 6 and 7 |
| 66579 | `MEM_GAME` | `Uint8` | The cartridge port's GAME line, 1 when high |
| 66580 | `MEM_EXROM` | `Uint8` | The cartridge port's EXROM line, 1 when high |
| 66581 | `MEM_VIC_BANK` | `Uint8` | Bits 0 and 1 of CIA 2's port A, as given; the VIC-II's bank is their inverse |
| 66582 | — | 2 bytes | Padding to a multiple of 8 |

The banking configuration is not stored: `adopt()` computes it from the port and the two lines. The fade events' due
cycles are in the `CLK ` block. The ROM images are not state: a snapshot names them by their SHA-1
([the whole design](emulator-design.md#45-chip-state-and-snapshots)).

### 9. Operations

#### 9.1 Documented instructions

The operations are Peddle's, case by case. The points a port gets wrong:

- **Flags pushed.** PHP and BRK push `p | 0x30`; an IRQ or NMI pushes `p | 0x20`
  ([6510-unintended-opcodes.md](../references/6510-unintended-opcodes.md)).
- **Read-modify-write.** The old value is written back before the new one: "INC effectively does LDX loc;STX loc;INX;STX
  loc" ([6510-cpu.md](../references/6510-cpu.md)). Both writes reach the bus.
- **ADC in decimal mode**, with `s` the operand ([6510-cpu.md](../references/6510-cpu.md)):
  1. `AL = (A & 15) + (s & 15) + C`; when `AL > 9`, `AL += 6`; then `AH = (A >> 4) + (s >> 4) + (AL > 15 ? 1 : 0)`.
     The carry into `AH` is taken after the fix-up of `AL`, as Peddle's `adcBcd` takes it (read at the pin). 64doc's
     routine takes it before, and gets 1,492 of the 10,000 tests of `69.json` wrong (measured at the pin, 2026-12-07).
  2. Z is set when `(A + s + C) & 255` is 0, as in binary mode.
  3. N is bit 3 of `AH`; V is set when `((AH << 4) ^ A) & 128` is set and `(A ^ s) & 128` is clear.
  4. When `AH > 9`, `AH += 6`. C is `AH > 15`. `A = ((AH << 4) | (AL & 15)) & 255`.
- **SBC in decimal mode.** N, V, Z and C are those of the binary subtraction; only the result is fixed, nibble by
  nibble: "$00 - $01 = $99, and the carry is clear" ([6510-unintended-opcodes.md](../references/6510-unintended-opcodes.md)).

About half of each arithmetic opcode's tests in SingleStepTests run with D set (5,017 of 10,000 in `6b.json`, read at
the pin), so G1 checks decimal mode.

#### 9.2 Undocumented instructions with fixed results

From [6510-unintended-opcodes.md](../references/6510-unintended-opcodes.md); each uses the micro-steps of its `mode`
and `access` in [the lookup](../lookups/opcodes.ts).

| Mnemonic | Operation |
| --- | --- |
| SLO | Shift the operand left as ASL does, write it, then `A \|= operand`; N and Z from A |
| RLA | Rotate left as ROL does, write, then `A &= operand`; N and Z from A |
| SRE | Shift right as LSR does, write, then `A ^= operand`; N and Z from A |
| RRA | Rotate right as ROR does, write, then ADC the operand with the carry the rotate produced; decimal mode applies |
| DCP | Decrement, write, then compare with A as CMP does |
| ISC | Increment, write, then SBC the operand; decimal mode applies |
| SAX | Write `A & X`; no flag |
| LAX | Load the operand into A and X; N and Z |
| ANC | `A &= operand`; N and Z; C = N |
| ALR | `A &= operand`, then LSR A |
| ARR | Binary mode: `A = ((A & operand) >> 1) \| (C << 7)`; N and Z from A; C is bit 6 of A; V is bit 6 XOR bit 5 of A. Decimal mode: 64doc's routine, below |
| SBX | `X = (A & X) - operand`; N, Z and C as CMP sets them; V and D have no part |
| SBC `$EB` | SBC, as `$E9` |
| LAS | `A = X = S = operand & S`; N and Z |
| NOP | Makes the accesses of its mode, a page-crossing fifth cycle included for `abx`, and nothing else |

ARR in decimal mode (64doc, read at the pin, with `t = A & operand`, `AH = t >> 4`, `AL = t & 15`):
`N = C`; `A = (t >> 1) | (C << 7)`; `Z = (A == 0)`; `V = ((t ^ A) & 64) != 0`; when `AL + (AL & 1) > 5`,
`A = (A & 0xF0) | ((A + 6) & 0xF)`; `C = (AH + (AH & 1) > 5)`, and when set, `A = (A + 0x60) & 0xFF`.

#### 9.3 SHA, SHX, SHY and TAS

"None of these opcodes affect the accumulator, the X register, the Y register, or the processor status register", and
their two instabilities are both deterministic ([6510-unintended-opcodes.md](../references/6510-unintended-opcodes.md)).
With `value` being `A & X` (SHA, TAS), `X` (SHX) or `Y` (SHY), and `H` the high byte of the address as the operand or
the pointer gives it, the step that makes the dummy read (cycle 4 of `abx` and `aby`, cycle 5 of `izy`) does this:

1. TAS only: `s = A & X`.
2. `d = held ? value : value & (H + 1)`: when RDY held this cycle before it ran, "the AND with <addrhi+1> part drops
   off".
3. When `cross` is set, the high byte of `ad` becomes `value & (H + 1)`; otherwise it stays `H`.

The last cycle writes `d` to `ad`. All five opcodes take the write column's cycles, TAS included.

This is Peddle's code (`rdyLineUp == clock`, read at the pin) and the document's table, and it reproduces the value
and the address of all 10,000 tests of each of `93.json`, `9b.json`, `9c.json`, `9e.json` and `9f.json`, about half of
which cross a page (measured at the pin; RDY is never low in that suite, so rule 2's held case is not covered there).
VICE's `CPU/sha`, `CPU/shs` and `CPU/shxy` programs cover the held case, under sprite and character DMA (Q8).

#### 9.4 ANE and LXA

`ANE: A = (A | aneMagic) & X & operand`. `LXA: A = X = (A | lxaMagic) & operand`. N and Z come from the result.

The constant "is chip- and/or temperature dependent (common values may be $ee, $00, $ff …)"
([6510-unintended-opcodes.md](../references/6510-unintended-opcodes.md)), so it is configuration:

| Setting | Default | Evidence |
| --- | --- | --- |
| `aneMagic` | `$EF` | The summary's two programs: Turrican 3 "expects $EF, works with $EE", and the Mastertronic loader needs a high nibble of `$4`, `$5`, `$E` or `$F` with bit 0 set, which `$EF` meets and `$EE` does not |
| `lxaMagic` | `$EE` | By [ADR-1028](../decisions/1028-lxas-magic-constant-is-ee-in-the-product.md): Wizball crashes with `$EF` and eight other constants, and VICE's `CPU/lax` programs fail on each of the nine; VICE's readme, 64doc and Peddle have `$EE` ([vice-testprogs.md](../references/vice-testprogs.md), "The magic constants of ANE and LXA") |

The suites and the oracle need `$EE` for both: `$EE` is the only value of 256 that satisfies all 10,000 tests of
`8b.json`, and the only one for `ab.json` (measured at the pin), and Peddle has `0xEE` in both cases (read at the pin).
So the Harte harness and every trace comparison set both constants to `$EE`; the constants are in
[the lookup](../lookups/opcodes.ts) as `MAGIC`. The tests that fix the values:

- `test/cpu/magic.test.ts`: with `aneMagic` and `lxaMagic` at `MAGIC.harte`, every test of `8b.json` and `ab.json`
  passes; `MAGIC.aneDefault` has bit 0 set and a high nibble of `$4`, `$5`, `$E` or `$F`.
- The lookup's own test: `MAGIC.harte === MAGIC.oracle`, so one setting serves both; `MAGIC.lxaDefault` is `$EE`
  and none of the nine constants Wizball crashes with.
- `test/cpu/cpu.test.ts`: the core's `ANE_MAGIC_DEFAULT` and `LXA_MAGIC_DEFAULT`, the values of a new `Cpu6510`,
  equal `MAGIC.aneDefault` and `MAGIC.lxaDefault`.
- On the whole machine, VICE's `CPU/ane` and `CPU/lax` programs pass with the two defaults: their six lines of
  `test/vice/programs.txt` are `pass`.

The weakening of bits 0 and 4 "in the first cycle of DMA when RDY goes low" is not emulated: both sources describe it
as occasional, and neither Peddle nor SingleStepTests has it. [Q6](#open-questions).

#### 9.5 JAM

The twelve JAM opcodes fetch "the byte following the opcode", after which "program execution ceases. No hardware
interrupts will execute either. Only a reset will restart execution"
([6510-unintended-opcodes.md](../references/6510-unintended-opcodes.md)). SingleStepTests records what the bus shows,
the same for all 10,000 tests of `02.json` (measured at the pin):

| Cycle | Access | Work |
| --- | --- | --- |
| 2 | R `pc`, dummy | `pc` is not incremented; `jammed = 1` |
| 3 | R `$FFFF`, dummy | |
| 4, 5 | R `$FFFE`, dummy | |
| 6 | R `$FFFF`, dummy | `state` becomes the jam loop, pseudo-opcode `0x103`, whose one state is `0x1030` |
| 7 onwards | R `$FFFF`, dummy | Stays in the jam loop; never polls |

`kind` is `KIND_JAM` from cycle 2. The machine's run stops with "CPU jammed" at the first of them
([the whole design](emulator-design.md#1-components)); a run started again steps the CPU through the jam loop while the
other chips go on. The Harte harness runs a JAM test for as many cycles as the test lists.

### 10. The dispatch and the hot path

- `state` is `(opcode << 4) | cycle`, with `cycle` the number of the cycle about to run, 2 to 8 for an opcode. Every
  `case` label is a hexadecimal literal whose first digits are the opcode and whose last digit is the cycle:
  `case 0xad4:` is cycle 4 of `$AD`, LDA absolute. Opcodes that share a step share its body, as in Peddle:
  `case 0xad2: case 0xae2: case 0xac2: …` is "read `pc` into the low byte of `ad`" for every absolute instruction.
- `FETCH` is 0. The pseudo-opcodes are `0x100` reset, `0x101` IRQ, `0x102` NMI and `0x103` the jam loop, numbers above
  every opcode, and their states follow the same rule: reset is `0x1001` to `0x1007`, its cycle 1 included, since
  `reset()` enters it without a `FETCH`; the IRQ is `0x1012` to `0x1017` and the NMI `0x1022` to `0x1027`, entered
  from the `FETCH` state at cycle 2; the jam loop is the one state `0x1030`, which repeats, so its last digit counts
  no cycle. So `state` is below `0x1040`, and `WRITE_STEP` and `VALID_STEP` each have that many entries.
- "Continue" is `this.state = st + 1`. "Done" is `this.state = FETCH`. No table is read to find the next step.
- Labels are literals, never expressions over named constants, so the engine sees integer cases. `default:` calls a
  function that throws: no `state` reaches it, and a test runs every opcode through every path to prove it.
- The registers are fields of the one `Cpu6510` shape, initialised in the constructor in one order and never added to
  or deleted. Every value is kept in range where it is produced: `& 0xff`, `& 0xffff`, and `(d << 24) >> 24` for a
  branch offset.
- The arithmetic helpers (ADC, SBC, ARR, compare) are methods that take and return numbers and set `p`; they allocate
  nothing.
- No `try`, no closure, no array or object literal, and no string inside `cycle()` or anything it calls.
- `kind`, `addr` and `data` are written in every cycle whether or not a trace is on: three stores cost less than a
  second copy of the `switch`.

The benchmark of [ADR-1015](../decisions/1015-a-benchmark-gates-the-average-frame-time.md) judges the form. Its
fallback, when an engine fails to optimise a `switch` this sparse or a function this large, is Peddle's own numbering:
a dense `state` with a 256-entry `Uint16Array` of first steps. The cases' bodies do not change.

### 11. The trace

The trace format is in [the whole design](emulator-design.md#112-the-trace-format). The CPU supplies the `b` group's
`k`, `addr` and `data` and the `c` group:

| `kind` | `k` | When | `addr` and `data` |
| --- | --- | --- | --- |
| `KIND_FETCH` | `s` | Cycle 1 of an instruction whose opcode is executed | `pc` and the opcode |
| `KIND_READ` | `r` | Any other read, cycle 1 of an IRQ or NMI sequence and the two vector reads of reset included | The access |
| `KIND_WRITE` | `w` | A write | The access |
| `KIND_HELD` | `h` | RDY held the cycle | The address of the read that is waiting; `--` |
| `KIND_JAM` | `j` | From cycle 2 of a JAM opcode | `ffff`; `--` |

- **The `c` group** is written on `s` lines only, from `pc`, `a`, `x`, `y`, `s` and `p | 0x30` as they are when the
  fetch is made: the registers "as the instruction about to be fetched finds them". Every instruction finishes its
  work in its own last cycle, as Peddle's does, so nothing of the previous instruction is still pending at the fetch;
  on the chip some of that work overlaps the next fetch ([6510-cpu.md](../references/6510-cpu.md)), which is why the
  group appears nowhere else.
- **A held cycle's address.** On the chip the address bus shows the waiting read's address. The CPU does not compute
  it before the step runs, and Peddle makes no call at all in a held cycle (read at the pin). So the trace writer, in
  both emulators, keeps `h` lines back and fills in `addr` from the next line that is not `h`. An `h` line still
  waiting when the trace ends is written with `----`.
- **A jammed CPU.** The writer prints `j ffff --` from cycle 2 of a JAM opcode, whatever the bus shows, because
  Peddle makes no access there and this CPU makes those of section 9.5.
- **The `x` kind.** After a `reset` event the writer prints `x ---- --` for every cycle of the reset sequence before
  the vector read, in both emulators: the five cycles of its first five steps and each cycle RDY holds one of them.
  This CPU's writer ends them with the cycle after which the CPU waits in `STATE_RESET_VECTOR`, the step that reads
  `$FFFC`. The oracle's soft reset loads the program counter at once and makes no access there, so its runner holds
  its CPU through its own RDY bit, counts the seven steps itself, one in each cycle in which the VIC-II does not hold
  RDY, and writes the `x` lines and the two vector reads; this CPU makes its dummy reads and the writer replaces their
  lines. A vector read RDY holds is an `h` line with the vector's address in both. A held line before an `x` line
  takes `----` as its address.
- **A cycle without an access.** Peddle's `PLA_2` makes no access in cycle 3 of PLA, where the chip reads the stack
  ([6510-cpu.md](../references/6510-cpu.md), 64doc's stack table; SingleStepTests `68.json`). The oracle's runner
  writes the line `n ---- --`, and `tools/oracle/skips.json` masks `b.k`, `b.addr` and `b.data` there with
  `6502/v1/68.json` as evidence
  ([ADR-1018](../decisions/1018-in-scope-cpu-a-singlesteptests-file-is-evidence-for-a-skip.md)). RDY does not hold
  `PLA_2` either, since Peddle tests RDY only in its read macros ([peddle.md](../references/peddle.md)). When RDY is
  low in that cycle, the oracle's runner holds Peddle through its own RDY bit until the first cycle after which no
  other source holds RDY, and writes that cycle as the `n` line, the cycle this CPU makes its held read in; the held
  lines before it carry `----` in the oracle's trace and the read's address in this CPU's, and the same skip entry
  masks them, because the comparison counts a held line as the cycle it waits for
  ([ADR-1026](../decisions/1026-the-oracles-runner-holds-its-cpu-where-rdy-holds-plas-stack-read.md)). The start state
  `test/trace/c64-pla-held.start.json` holds it.

What the oracle's runner does so that Peddle writes the same lines, for E1's oracle story:

1. It calls Peddle's `reset()`, which reads the vector itself and leaves the stack pointer at 0, and sets the stack
   pointer to `$FD`. Then it reads `$FFFC` at cycle 0 and `$FFFD` at cycle 1 from RAM itself, after each cycle's
   injections, writes their two lines and sets Peddle's program counter, because `reset()` reads the vector inside the
   call. So the lines of cycles 0 and 1 are the runner's, not Peddle's: a comparison checks Peddle there only through
   what follows, since the runner still passes each line event of those cycles to `pullDownIrqLine`,
   `releaseIrqLine`, `pullDownNmiLine` or `releaseNmiLine`. The start states `test/trace/reset-nmi.start.json`,
   `reset-irq-pulse.start.json` and `reset-nmi-pulse.start.json` move the IRQ and NMI lines in those cycles. The
   runner tests `pcLoop` from cycle 2, the first opcode fetch, and `test/trace/pcloop-irq.start.json`, whose reset
   vector is `$0000`, ends its run with an interrupt sequence under `pcLoop`.
2. It writes `r`, not `s`, for the access made after `irqWillTrigger()` or `nmiWillTrigger()` is called.
3. It leaves Peddle's `0xEE` as it is, and this CPU's runner sets both magic constants to `$EE`.
4. It sets Peddle's model to `MOS_6502`, so `$0000` and `$0001` are RAM, and sets `clock` to the cycle plus one before
   each cycle, since Peddle never advances it and its interrupt detectors read it.

## Security Analysis

| Threat | Mitigation | What remains |
| --- | --- | --- |
| A program the user runs is hostile | The CPU reaches nothing but its `Bus`: 16-bit addresses, 8-bit values, both masked where they are produced | The guest can do anything a C64 program can do to the emulated machine, which is the product |
| A crafted snapshot puts the CPU in a state no instruction reaches | `adopt()` accepts only a `state` that `VALID_STEP` holds, masks every register to its width and refuses a block whose FourCC, version or length differs | A snapshot can set any register, as a monitor could |
| A JAM opcode or a tight loop freezes the page | The CPU never loops inside `cycle()`: one call is one cycle, and the Worker's pacer bounds each run slice | — |

## Failure Modes

| Failure | Impact | Detection | Response |
| --- | --- | --- | --- |
| A JAM opcode is executed | The CPU stops fetching, as the chip does | `jammed` is 1 | The run stops with "CPU jammed"; reset clears it |
| `state` reaches `default:` | A bug in the `switch` | The thrown error names the state | The Worker reports `error`; the path test of section 10 keeps it out of a release |
| A Peddle case disagrees with SingleStepTests | The port fails G1 on that opcode | The Harte harness names the test and the cycle | The suite wins: the case is corrected, and the trace comparison gets a skip entry or the question in [Requests](#requests-to-other-documents) is answered |
| An engine does not optimise `cycle()` | The benchmark gate fails | [ADR-1015](../decisions/1015-a-benchmark-gates-the-average-frame-time.md)'s gate and the device runs | The dense numbering of section 10 |
| RDY is low for longer than a line | The CPU waits, as the chip does | — | None: an REU's DMA does exactly this |

## Decisions

### D1. The CPU is ported from Peddle

Options: port Peddle; port VICE's `6510core.c`; write the CPU from 64doc and the other documents.

Chosen: port Peddle, at the commit the oracle pins.

- **Its form already is the hot-path form.** [ADR-1008](../decisions/1008-each-chip-is-ported-from-virtualc64-first.md)
  left the question open because the summary describes a "table storing the first microinstruction for each opcode"
  and the rules ask for a `switch`. Read at the pin, that table holds numbers, and the executor is one `switch` over
  them with one case per cycle. A port is a transliteration, case by case.
- **Its licence is the simplest there is.** MIT, kept as a notice below the project's header
  ([ADR-1009](../decisions/1009-upstream-code-is-placed-by-the-licence-of-each-file.md)).
- **It is the oracle.** A trace that differs then points at a porting mistake in one case, which an executor can fix
  from the first differing line.
- **It already holds the answers the documents leave open:** the polls of section 6.3, the NMI's hijack, the RDY rule
  of SHA and its relatives. Each is cited to a document where one exists, and listed under Open Questions where Peddle
  is the only source.
- **Its acceptance does not depend on it.** SingleStepTests, Dormann's test and, from E2, Lorenz's suite and VICE's
  test programs come from other authors.

Rejected: VICE's core is GPL-2.0-or-later by its header ([vice.md](../references/vice.md)) and could be ported, but it
is a macro template shared by several machines, not a per-cycle `switch`, and its traces could not be compared case
by case with the oracle's. Writing from the documents would re-derive what section 6.3 shows the documents do not
settle.

Cost: the port and the oracle share their mistakes. G1 and G2 are the guard, and they run on every push with no ROM.

### D2. The dispatch number is the opcode and the cycle

Options: Peddle's dense enumeration with a first-step table; `(opcode << 3) | (cycle - 1)`; `(opcode << 4) | cycle`.

Chosen: `(opcode << 4) | cycle`. The brief asks for a `switch` "on the opcode and the cycle within the instruction",
a hexadecimal label then reads as both (`0xad4`), no table is consulted after a fetch, and a label needs no named
constant, which a JavaScript engine would compare one by one instead of jumping. The dense form stays the fallback the
benchmark can call for.

### D3. The processor port belongs to the bus

Options: the CPU answers `$00` and `$01`, as Peddle and the chip do; the bus does.

Chosen: the bus. The port's effects are all outside the CPU: the PLA's lines, the Datasette, the fade timers, the RAM
write of the VIC-II's byte ([6510-processor-port.md](../references/6510-processor-port.md)), and its state is in the
`MEM ` block. SingleStepTests assumes "the entire 64KiB memory space is RAM"
([singlestep-tests.md](../references/singlestep-tests.md)), and the 1541's 6502 has no port, so a CPU without one
serves both unchanged. The cost is one comparison per access in the C64's bus, which Peddle pays in the CPU.

### D4. Interrupt lines are sampled into two latches at the end of every cycle

Options: a shift register per line, as the CIAs' delays use; Peddle's `TimeDelayed` objects; two latches.

Chosen: two latches, `irqSeen` and `nmiSeen`, written after the cycle's access and read by the polls of the next
cycle. The delay is exactly one cycle, so a latch is the whole pipeline, and it gives Peddle's `delayed()` (a poll)
and `current()` (the hijack test, made after the sample) with no clock comparison.

### D5. RDY is one test before the dispatch

Options: a test inside every reading case, as Peddle's macros expand to; one test before the `switch` with a table of
writing steps.

Chosen: one test. It keeps every reading case free of a branch, and the table is read only while BA is low. Peddle's CLI
and SEI change I before their read macro makes its test, so the held branch does that work for those two states,
`STATE_CLI` and `STATE_SEI` (section 7). The only other statements Peddle runs before a read are PLP's poll, which the
completing cycle repeats, and a hook the fetch calls ([peddle.md](../references/peddle.md), "RDY").

### D6. The magic constants are configuration

Options: one fixed constant; one configurable constant for both opcodes; one per opcode.

Chosen: one per opcode, default `$EF` for ANE and `$EE` for LXA, with `$EE` for both wherever a suite or the oracle
is the judge, as
[ADR-1021](../decisions/1021-the-ane-and-lxa-magic-constants-are-ef-in-the-product-and-ee-under-test.md) and
[ADR-1028](../decisions/1028-lxas-magic-constant-is-ee-in-the-product.md) record. Section 9.4 has the evidence. A
fixed `$EE` would pass every suite and fail a loader the summary names; a fixed `$EF` would fail 8b.json, ab.json
and VICE's `CPU/lax`.

### D7. A JAM opcode keeps reading the bus

Options: no access after the fetch, as Peddle; the reads SingleStepTests records.

Chosen: the reads. They cost nothing, they make the twelve JAM files pass with no special case in the harness, and the
trace masks them.

### D8. Reset is the seven-cycle sequence

Options: load the program counter at once, as Peddle; the sequence the NESdev wiki describes.

Chosen: the sequence. It is what the sources describe, the stack pointer reaches `$FD` by the three suppressed
pushes instead of by an assignment, and a reset takes seven cycles, five of them before the vector fetch. The trace
starts at the vector fetch in both emulators, and the offset between the CPU and the other chips is the oracle's.
`C64Machine.powerOn()` runs the CPU's reset cycles 1 to 5 itself, with no other chip stepped and the master counter at
0. Cycle 0 of the counter and of the trace is therefore the read of `$FFFC`, and in it the VIC-II takes its first step,
cycle 1 of line 0 ([the VIC-II's design](vic-ii.md), section 12); cycle 1 is cycle 2 of line 0, and the first opcode
fetch, cycle 2, is cycle 3 of the line. No source gives the chip's phase at power-on. The oracle's `C64::_didReset`
loads the program counter from the vector at once, so its runner holds its CPU through RDY for two cycles and writes
the two vector reads itself, which puts its first fetch in cycle 2 as well. Every comparison of scope `c64` holds the
offset, `c64-boot` first.

## Open Questions

Each is a fact a summary marks UNCONFIRMED, or one only Peddle states. The design's choice is in the section named;
"settled by" is the test or comparison that confirms or overturns it. VICE's test programs are named by their folder
in [vice-testprogs.md](../references/vice-testprogs.md).

| # | Question | Choice | Settled by |
| --- | --- | --- | --- |
| Q1 | Does an NMI set I? 64doc says no; the NESdev table says yes | Yes (6.4) | Settled: the oracle's trace, `p` on the handler's first `s` line; on the whole machine VICE `interrupts/irqnmi` on both CIAs and Lorenz `nmi` pass ([#63](https://github.com/NCodeGroup/c64/issues/63), [#64](https://github.com/NCodeGroup/c64/issues/64)). VICE `interrupts/nmitest` waits for presses of RESTORE and gives no exit code |
| Q2 | Where does a page-crossing taken branch poll? | Cycles 2 and 4 (6.3) | Settled: VICE `interrupts/branchquirk`, its IRQ and NMI programs on both CIAs, and Lorenz `branchwrap` pass ([#63](https://github.com/NCodeGroup/c64/issues/63), [#64](https://github.com/NCodeGroup/c64/issues/64)) |
| Q3 | Is an NMI that falls during an IRQ's vector fetch lost? The Visual6502 wiki says it "needs to be studied" | Not lost: it stays in `nmiSeen` (6.4) | Settled: VICE `interrupts/irqnmi` passes on both CIAs ([#64](https://github.com/NCodeGroup/c64/issues/64)) |
| Q4 | Do the interrupt samples and the poll run while RDY holds the CPU? | Yes (7) | Settled: the oracle's `c64-vic-raster-irq`, whose bad lines hold the CPU while the raster interrupt is pending. The oracle's `c64-cli-sei-held`, whose bad lines hold a CLI and a SEI with an interrupt pending, holds what those two do in a held cycle (section 7). VICE `interrupts/irqdma` holds the CPU with sprite DMA: `test/vice/programs.txt` expects its 19 lines to write `$00` on Commodore's ROMs, and all 19 wrote it on 2026-12-14 in the planning run on the Open ROMs as they are and in CI's ROM tests on Commodore's ROMs, in [run 49416810783](https://github.com/NCodeGroup/c64/actions/runs/49416810783) ([vice-testprogs.md](../references/vice-testprogs.md), "The CPU, CIA and interrupt programs") |
| Q5 | The exact cycle a chip's line change reaches the detector | The loop's order, which is VirtualC64's ([virtualc64-c64-loop.md](../references/virtualc64-c64-loop.md), [virtualc64-c64-interrupts.md](../references/virtualc64-c64-interrupts.md)): the CIAs and the VIC-II step before the CPU, the expansion port after it; the CPU samples at the end of its cycle (6.2) and again after the expansion port's step ([ADR-1027](../decisions/1027-the-cpu-samples-its-interrupt-lines-after-the-cycles-last-step.md)) | Settled for the CIAs and the VIC-II; the expansion port's cycle is read from the oracle's source, and no comparison holds it until a story of E7 ([#10](https://github.com/NCodeGroup/c64/issues/10)) steps the expansion port in scope `c64`: the oracle's `c64-vic-raster-irq`, `c64-cia1-timer-irq` and `c64-cia2-timer-nmi`; on the whole machine VICE `interrupts/cia-int` and `CIA/irqdelay` pass on both CIAs ([#64](https://github.com/NCodeGroup/c64/issues/64)) |
| Q6 | Do bits 0 and 4 of the magic constant drop when RDY falls in ANE's or LXA's second cycle? | Not emulated (9.4) | VICE `CPU/ane` and `CPU/lax` pass without it ([#93](https://github.com/NCodeGroup/c64/issues/93)), so no program the suites run needs it |
| Q7 | Are ANE's N and Z from the result or from A before? | The result (9.4) | Settled: all 10,000 tests of `8b.json` have N and Z of the result. Lorenz `aneb` confirms on the whole machine |
| Q8 | The summary's table of SHA, SHX, SHY and TAS against the document's page 48 | Section 9.3 | Settled: for RDY high by SingleStepTests, and for the held case by VICE `CPU/sha`, `CPU/shs` and `CPU/shxy`, whose 20 lines of variants 2 to 5 run SHA, TAS, SHX and SHY while sprite or character DMA holds the CPU: `test/vice/programs.txt` expects each to write `$00` on Commodore's ROMs, where CI's ROM tests give VICE's verdict. In the planning run of 2026-12-14 on the Open ROMs, the 12 whose programs run there wrote it, as `test/vice/open-roms-sh.test.ts` checks on every push, and the other eight wrote it with their call of the KERNAL at `$E536` replaced by three NOPs; without rule 2, all 20 wrote `$FF` ([vice-testprogs.md](../references/vice-testprogs.md), "The CPU, CIA and interrupt programs") |
| Q9 | The cycle counts of SAX, LAS, SHX, SHY, TAS, ANC, ALR, ARR, SBX and the NOPs, garbled in the summary's extract | 64doc's tables by mode | Settled: SingleStepTests agrees on every opcode ([the lookups' README](../lookups/README.md)) |
| Q10 | BRK polls only the IRQ in its last cycle: Peddle alone says so | As Peddle (6.3) | Settled: VICE `interrupts/irqnmi` passes on both CIAs, and Lorenz `irq` and `nmi` pass ([#63](https://github.com/NCodeGroup/c64/issues/63), [#64](https://github.com/NCodeGroup/c64/issues/64)) |
| Q11 | The bus after a JAM: No More Secrets says address and data are `$FF`; SingleStepTests reads `$FFFF`, `$FFFE`, `$FFFE`, `$FFFF` first | As SingleStepTests (9.5) | Settled for G1; nothing on the C64 observes the difference |
| Q12 | Does Peddle pass all of SingleStepTests? No summary says | No: PLA's cycle 3 makes no access (section 11), and RDY does not hold that cycle, which the oracle's runner makes up for (ADR-1026); Dormann's image shows no other difference on the documented opcodes | Each failure is an entry of `tools/oracle/skips.json` (ADR-1018) |
| Q13 | The value of `$01` right after reset | `$17`, with every line an input, after power-on and after reset: the oracle's (section 8) | Settled: by the oracle's source ([virtualc64-memory.md](../references/virtualc64-memory.md)), and on the whole machine Lorenz `cpuport` and VICE `CPU/cpuport/test1.prg` pass ([#63](https://github.com/NCodeGroup/c64/issues/63), [#64](https://github.com/NCodeGroup/c64/issues/64)) |
| Q14 | How many cycles pass between the reset line and the vector fetch: "six clock cycles" in the datasheet, a seven-cycle sequence in the NESdev wiki | Seven, the vector in cycles 6 and 7 (6.5) | Settled: cycle 0 is the vector's first read, which nothing in the suites sees, and the other chips' phase is [D8](#d8-reset-is-the-seven-cycle-sequence)'s |
| Q15 | Does RDY hold the steps of the reset sequence? The rule for reads says so, since its stack cycles are reads ([6510-interrupt-timing.md](../references/6510-interrupt-timing.md), [6510-cpu.md](../references/6510-cpu.md)) | Yes: RDY holds each of the seven steps as it holds a read, and the oracle's runner holds its CPU the same way (6.5, 7) | Settled for the 6502 ([#118](https://github.com/NCodeGroup/c64/issues/118)): perfect6502 at `09fc542`, with RDY first low in each of cycles 0 to 7 after a second reset's line rises, in turn, for one cycle and for three, repeats that cycle's read while RDY is low, writes nothing, steps the stack pointer down three times and then reads the vector ([visual6502.md](../references/visual6502.md#a-perfect6502-run-with-rdy-low-during-reset)). It simulates the 6502's netlist, not the 6510's, and no VICE program searched reads a cycle of the sequence ([vice-testprogs.md](../references/vice-testprogs.md)) |

### Requests to other documents

Four of this document's findings are recorded where they belong:
[ADR-1017](../decisions/1017-the-6510-is-ported-from-peddle.md) says the CPU is ported from Peddle, whose table
holds micro-instruction numbers; [ADR-1018](../decisions/1018-in-scope-cpu-a-singlesteptests-file-is-evidence-for-a-skip.md)
accepts a SingleStepTests file as the evidence of a skip in scope `cpu`;
[the whole design](emulator-design.md#112-the-trace-format), section 11.2, carries the two trace rules of
section 11 here; and [peddle.md](../references/peddle.md), [6510-cpu.md](../references/6510-cpu.md) and
[singlestep-tests.md](../references/singlestep-tests.md) quote what was read at the pin: Peddle's executor and its
constants, 64doc's opcode matrix, and the JAM tests' bus pattern. No request is open.

## Rollout and Phases

All of it is E1; [ROADMAP.md](../../ROADMAP.md) links the epic, whose issue lists the stories.

| Step of E1 | Builds from this document | Proved by |
| --- | --- | --- |
| The clock, scheduler, bus and state layout | Sections 1 and 3: `Bus`, `FlatBus`, `LineState`, the `CPU ` block's offsets | Unit tests of the bus, the layout's offsets, and the clock's `flush()` and `adopt()` |
| The documented opcodes, ported | Sections 2, 4, 5, 6, 7, 9.1 and 10 | The 151 documented files of SingleStepTests; Dormann's test; unit tests of the CPU's `flush()` and `adopt()` |
| The undocumented opcodes | Sections 9.2 to 9.5 | The other 105 files; `test/cpu/magic.test.ts` |
| The reference oracle | Section 11 | `pnpm trace:compare` in scope `cpu` on Dormann's image and on an interrupt start state |

The interrupt questions Q1 to Q3, Q5 and Q10 are settled in E2 by Lorenz's suite and VICE's programs on the whole
machine ([#63](https://github.com/NCodeGroup/c64/issues/63), [#64](https://github.com/NCodeGroup/c64/issues/64)), and
none of them changes a case of the `switch`. Q4 is settled by the oracle's `c64-vic-raster-irq` and `c64-cli-sei-held`
and by VICE's `interrupts/irqdma`, which holds the CPU with sprite DMA; it gives CLI and SEI their work in a held cycle
(section 7).

## References

- [The whole design](emulator-design.md) and [the original brief](emulator-prompt.md).
- [The opcode lookup](../lookups/opcodes.ts) and [the lookups' README](../lookups/README.md).
- The summaries named under Context, and [the index of sources](../references.md).
- [ADR-1003](../decisions/1003-one-master-clock-steps-every-chip-each-cycle.md),
  [ADR-1007](../decisions/1007-each-chip-keeps-its-state-in-one-block-at-offsets-from-one-layout-file.md),
  [ADR-1008](../decisions/1008-each-chip-is-ported-from-virtualc64-first.md),
  [ADR-1009](../decisions/1009-upstream-code-is-placed-by-the-licence-of-each-file.md),
  [ADR-1014](../decisions/1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md) and
  [ADR-1015](../decisions/1015-a-benchmark-gates-the-average-frame-time.md).
