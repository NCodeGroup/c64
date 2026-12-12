# Design: the VIC-II

- **Status:** In progress (phase 2 of 3)
- **Date:** 2026-12-08
- **Issue:** [#45](https://github.com/NCodeGroup/c64/issues/45), the kickoff of the epic E2,
  [#5](https://github.com/NCodeGroup/c64/issues/5), in [ROADMAP.md](../../ROADMAP.md)
- **Authors:** Marcin Polewski

This document is the design of the emulator's VIC-II: what it does in every cycle of a raster line, when it pulls the
IRQ line and BA, what a register write changes and when, and what state it keeps. Phase 1, built by [#45], is the raster
and bus timing core on the 6569. Phase 2, the display unit's bus accesses, is a story of [#5]. Phase 3, pixels, sprites
and the border, is the epic E3, [#6](https://github.com/NCodeGroup/c64/issues/6). It follows
[the whole design](emulator-design.md), whose sections it cites by number, and [the CPU's design](cpu.md).

Every claim about hardware names its source. A fact a summary marks UNCONFIRMED, or one the two emulators read for
this document disagree on, is treated as unknown: the design picks a behaviour, names the fact under
[Open Questions](#open-questions) and says which test or oracle comparison settles it.

## Summary

The VIC-II is one TypeScript class, `Vic`, stepped once per master cycle before the CPU. Its step looks up the cycle
of the raster line in a table compiled from [the cycle lookup](../lookups/README.md), counts the raster, evaluates the
raster compare and the bad line condition, makes the first-phase bus access, and drives BA and the IRQ line. Its
behaviour is ported from VirtualC64, the oracle; its dispatch is the table, not the oracle's 63 functions.

The central decisions:

1. [D1](#d1-the-logic-is-ported-from-virtualc64-and-the-dispatch-is-the-lookups-table): the logic is ported from
   VirtualC64, and the dispatch is the lookup's table.
2. [D2](#d2-no-hook-after-the-cpus-access): the VIC-II has no hook after the CPU's access. `write()` is that hook.
3. [D3](#d3-a-write-changes-the-registers-at-once-and-the-lines-in-the-next-step): a register write changes the
   register state at once, and BA and the IRQ line in the VIC-II's next step.
4. [D4](#d4-the-raster-compare-is-an-edge-evaluated-in-cycle-1-and-in-the-writes): the raster compare is an edge,
   evaluated in cycle 1 of a line, in cycle 2 of line 0, and in the writes to `$D011` and `$D012`.
5. [D5](#d5-the-bad-line-condition-is-evaluated-in-every-step): the bad line condition is evaluated in every step,
   and DEN is latched for line `$30`.
6. [D6](#d6-the-vic-ii-holds-the-bus-from-the-fourth-cycle-of-ba-low): the VIC-II holds the bus in the second phase
   from the fourth consecutive cycle of BA low.
7. [D7](#d7-the-last-vic-byte-is-a-field): the last VIC byte is the numeric field `lastPhi1`.
8. [D8](#d8-power-on-is-the-oracles-and-reset-changes-nothing): power-on is the oracle's state, and the reset line
   changes nothing in the VIC-II.
9. [D9](#d9-a-mark-has-no-phase): a mark of the lookup has no phase: it is applied in the step of its cycle, or in
   the write that lands in its cycle.
10. [D10](#d10-the-vic-block-lays-out-only-what-is-built): the `VIC ` block lays out only what is built.

## Goals and Non-Goals

- **G1.** The raster counter, read through `$D011` and `$D012`, has Bauer's value in every cycle of a frame of the
  6569: 312 lines of 63 cycles, with line 0's reset one cycle late.
- **G2.** The raster interrupt sets its latch and pulls the IRQ line in the cycle Bauer names, and `$D019` and `$D01A`
  read and write as his register map says.
- **G3.** BA is low in the lookup's cycles of a bad line, the CPU is stopped as [the CPU's design](cpu.md), section 7,
  says, and the VIC-II holds the bus after the three warning cycles.
- **G4.** The byte of every first-phase access is available to the bus as the last VIC byte.
- **G5.** The trace's `v` group and the `lines` bits of [the whole design](emulator-design.md), section 11.2, equal
  the oracle's in scope `c64`.
- **G6.** `cycle()` follows the brief's "Performance rules for the core's hot path": no allocation, one shape, a
  `switch`, numeric fields.

Non-goals of phase 1: the c-accesses and the g-accesses in display state (phase 2); pixels, sprites, the border, the
collision registers and the light pen ([#6]); the 6567, the 8565 and the 8562 (E5).

## Context

[ADR-1003](../decisions/1003-one-master-clock-steps-every-chip-each-cycle.md) and
[ADR-1022](../decisions/1022-the-loop-steps-the-chips-in-the-oracles-order.md) fix the loop: scheduler events, the
CIAs, the VIC-II, the CPU. [ADR-1007](../decisions/1007-each-chip-keeps-its-state-in-one-block-at-offsets-from-one-layout-file.md)
fixes the state block, [ADR-1008](../decisions/1008-each-chip-is-ported-from-virtualc64-first.md) the port source,
[ADR-1009](../decisions/1009-upstream-code-is-placed-by-the-licence-of-each-file.md) where ported code lives, and
[ADR-1014](../decisions/1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md) the oracle.

The sources this document rests on, each a summary in `docs/references/`:

- [vic-ii-bauer.md](../references/vic-ii-bauer.md): Christian Bauer's article, the rules of the chip. "Bauer" below.
- [virtualc64-vicii.md](../references/virtualc64-vicii.md): VirtualC64's VIC-II at the oracle's pin, the port source.
  "The oracle" below.
- [vic-ii-models.md](../references/vic-ii-models.md): VICE's per-cycle tables, and its section "The re-read at VICE's
  tag 3.10.0", which records what `viciisc` does with them. "VICE" below.
- [virtualc64-c64-loop.md](../references/virtualc64-c64-loop.md) and
  [virtualc64-c64-interrupts.md](../references/virtualc64-c64-interrupts.md): the oracle's loop and its lines.
- [c64-pla.md](../references/c64-pla.md), [c64-memory-map.md](../references/c64-memory-map.md) and
  [6510-processor-port.md](../references/6510-processor-port.md): who reads the last VIC byte.

The table is `packages/core/src/lookups/vic-cycles.ts`, indexed by [the lookups' README](../lookups/README.md). It
equals `vicii-chip-model.c` at VICE's tag 3.10.0 row for row, in all three models (vic-ii-models.md, "The re-read at
VICE's tag 3.10.0").

What the loop gives the VIC-II ([the whole design](emulator-design.md), section 2): `vic.cycle()` runs after both CIAs
and before `cpu.cycle()`. A register the CPU reads in cycle `c` shows the VIC-II after its step of `c`; a register the
CPU writes in cycle `c` is first seen by the step of `c + 1`; a line the VIC-II pulls in its step of `c` is sampled by
the CPU at the end of `c` ([the CPU's design](cpu.md), sections 4 and 6.2).

## Design

### 1. Shape

```ts
// packages/core/src/vic/vic.ts
export interface VicMemory {
    /** The byte at a 14-bit VIC-II address. The implementer adds the bank and maps the character ROM. */
    vicRead(address: number): number;
    vicColor(address: number): number; // colour RAM's four bits at the low 10 bits of the address
    opcodeNibble(): number; // the low four bits of RAM at the CPU's program counter
}

export class Vic {
    constructor(block: ArrayBuffer, lines: LineState, memory: VicMemory);
    readonly block: ArrayBuffer;
    raster: number; // the raster counter, 9 bits
    line: number; // the line of the frame, 0..311
    lineCycle: number; // the cycle of the line, 1..63, of the last step
    irr: number; // the interrupt latch, 4 bits
    imr: number; // the interrupt enable, 4 bits
    badLine: number; // 1 while the bad line condition holds
    lastPhi1: number; // the byte of the last first-phase access
    vc: number; // the video counter VC, 10 bits
    vcBase: number; // VCBASE, 10 bits
    rc: number; // the row counter RC, 3 bits
    vmli: number; // the video matrix line index VMLI, 0..40
    displayState: number; // 1 in display state, 0 in idle state
    readonly videoMatrix: Uint8Array; // the 40 bytes of the video matrix line
    readonly colorLine: Uint8Array; // the 40 colour nibbles of the colour line
    readonly holdsBus: boolean; // a getter: the VIC-II owns the second phase of this cycle
    powerOn(): void;
    reset(): void;
    cycle(): void;
    read(register: number): number; // register is address & 0x3f
    write(register: number, value: number): void;
    flush(): void;
    adopt(): void;
}
```

- `packages/core/src/vic/vic-table.ts` compiles the lookup's rows into a `Uint32Array` (section 4).
- `packages/core/src/lookups/vic-cycles.ts` is the lookup itself, the one copy of the table.
- The bus of the memory story maps `$D000-$D3FF` to `read` and `write` with `address & 0x3f`, since "the registers
  repeat every 64 bytes" (Bauer 3.2), implements `VicMemory`, and reads `lastPhi1`. Its `attachCpu` gives
  `opcodeNibble` the CPU's program counter.
- The machine calls `vic.cycle()` as step 2 of the loop. Nothing else calls the VIC-II in a cycle (D2).

### 2. What the port keeps and what it changes

The behaviour is the oracle's, function by function ([virtualc64-vicii.md](../references/virtualc64-vicii.md)):

| This design                      | The oracle's function                                         | What changes                                                                                                 |
| -------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| The start of a line in `cycle()` | `beginScanline()`, `beginFrame()`                             | `line` and `lineCycle` belong to the VIC-II; the oracle keeps them in its `C64`                              |
| `checkRaster()`                  | `checkForRasterIrq()`                                         | Nothing: the write in the last cycle of the frame's last line compares with 312, as the oracle does (Q3)     |
| The bad line condition           | `badLineCondition()`                                          | Evaluated in every step instead of cached at the line's start and at each write; the result is the same (D5) |
| BA and `baCount`                 | `updateBA()`, `baLine`, `BApulledDownForAtLeastThreeCycles()` | A counter instead of a three-cycle delay line (D6)                                                           |
| The IRQ line at the step's end   | `triggerIrq()`, `processDelayedActions()`, `VICUpdateIrqLine` | Recomputed in every step instead of on a delay bit; the result is the same (D3)                              |
| `read()`, `write()`              | `peek()`, `poke()`                                            | One byte array for the registers without a special rule                                                      |
| The first-phase accesses         | `rAccess`, `iAccess`, `gAccess`, `pAccess`, `sAccess2`        | Chosen by the table's entry                                                                                  |
| The order of the cycle           | The 63 functions `cycle1` to `cycle63`                        | One function and the table (D1)                                                                              |

VICE is the second source: it was read to understand a behaviour and to cross-check the oracle, and none of its code is
ported. Where the two differ, the oracle's behaviour is built and the difference is an open question.

### 3. State

The `VIC ` block, layout version 2, 184 bytes ([the whole design](emulator-design.md), section 4.5). The offsets are
constants of `packages/core/src/state/layout.ts`.

| Offset | Constant            | Type         | Holds                                                                                                                   |
| ------ | ------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------- |
| 0      | header              | 16 bytes     | FourCC `VIC `, version 2, length 184                                                                                    |
| 16     | `VIC_RASTER`        | `Uint16`     | The raster counter, 0 to 311; 312 from power-on until the first reset (section 12)                                      |
| 18     | `VIC_LINE`          | `Uint16`     | The line of the frame, 0 to 311                                                                                         |
| 20     | `VIC_VC`            | `Uint16`     | VC, the video counter, 10 bits (Bauer 3.7)                                                                              |
| 22     | `VIC_VC_BASE`       | `Uint16`     | VCBASE, 10 bits                                                                                                         |
| 24     | `VIC_REGS`          | `Uint8` x 64 | The registers as written, by `address & 0x3f`. Bytes `$13`, `$14`, `$19`, `$1A`, `$1E`, `$1F` and `$2F` to `$3F` stay 0 |
| 88     | `VIC_LINE_CYCLE`    | `Uint8`      | The cycle of the line of the last step, 1 to 63                                                                         |
| 89     | `VIC_IRR`           | `Uint8`      | The interrupt latch: bit 0 IRST, 1 IMBC, 2 IMMC, 3 ILP (Bauer 3.2)                                                      |
| 90     | `VIC_IMR`           | `Uint8`      | The interrupt enable, the same four bits                                                                                |
| 91     | `VIC_RASTER_MATCH`  | `Uint8`      | 1 while the counter equals the compare value, as last evaluated                                                         |
| 92     | `VIC_BAD_LINE`      | `Uint8`      | 1 while the bad line condition holds, as the last step evaluated it                                                     |
| 93     | `VIC_DEN_SEEN`      | `Uint8`      | 1 when DEN was set in line `$30`                                                                                        |
| 94     | `VIC_BA_COUNT`      | `Uint8`      | Consecutive cycles of BA low, saturating at 4                                                                           |
| 95     | `VIC_LAST_PHI1`     | `Uint8`      | The byte of the last first-phase access                                                                                 |
| 96     | `VIC_REFRESH`       | `Uint8`      | The refresh counter REF                                                                                                 |
| 97     | `VIC_SPRITE_DMA`    | `Uint8`      | One bit per sprite whose DMA is on; 0 until [#6] sets it                                                                |
| 98     | `VIC_RC`            | `Uint8`      | RC, the row counter, 0 to 7                                                                                             |
| 99     | `VIC_VMLI`          | `Uint8`      | VMLI, the index into the video matrix line and the colour line, 0 to 40                                                 |
| 100    | `VIC_DISPLAY_STATE` | `Uint8`      | 1 in display state, 0 in idle state                                                                                     |
| 101    | `VIC_MATRIX`        | `Uint8` x 40 | The video matrix line: the byte each c-access read, by VMLI                                                             |
| 141    | `VIC_COLOR_LINE`    | `Uint8` x 40 | The colour line: the four bits of colour each c-access read, by VMLI                                                    |
| 181    | —                   | 3 bytes      | Padding to a multiple of 8                                                                                              |

- `regs`, `videoMatrix` and `colorLine` are `Uint8Array` views on the block. Every other field is a numeric field of
  the class, written by `flush()` and read by `adopt()` at a cycle boundary (ADR-1007).
- The compare value is not stored: it is `regs[0x12] | ((regs[0x11] & 0x80) << 1)`, "bit 7 in register $d011 (RST8) is
  bit 8 of register $d012" (Bauer 3.2). `regs[0x12]` holds the value written, never the counter.
- The VIC-II's bits of `irqLine` and `baLow` are in the `CLK ` block with the other lines.
- `adopt()` refuses a block whose `VIC_LINE` is above 311, whose `VIC_LINE_CYCLE` is outside 1 to 63, whose
  `VIC_RASTER` is above 312, whose `VIC_BA_COUNT` is above 4 or whose `VIC_VMLI` is above 40, and masks every other
  field to its width.
- A change that adds fields raises the layout version in the same change: phase 2's are at version 2.

### 4. How the step reads the lookup

`compileVicTable(cycles: readonly VicCycle[]): Uint32Array` runs once, when a `Vic` is built. Its result has one
entry per cycle, at the index of the cycle's number, and entry 0 is 0. The step reads one entry and never a string.

| Bits     | Name             | From the lookup's row                                                                                                                        |
| -------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 0 to 7   | `VT_BA_SPRITES`  | `baSprites`: one bit per sprite whose DMA pulls BA low in this cycle                                                                         |
| 8        | `VT_BA_BAD_LINE` | `baBadLine`                                                                                                                                  |
| 9 to 11  | `VT_PHI1`        | `phi1`: 0 `i`, 1 `r`, 2 `g`, 3 `p<n>`, 4 `s<n>.1`                                                                                            |
| 12 to 14 | `VT_SPRITE`      | The sprite `n` of a `p` or `s` access                                                                                                        |
| 15 to 16 | `VT_PHI2`        | `phi2`: 0 `-`, 1 `c`, 2 `s<n>.0`, 3 `s<n>.2`                                                                                                 |
| 17 to 27 | `VT_MARK_*`      | `marks`, one bit each, in the order `VC`, `SprCrunch`, `MCBASE<-MC`, `BrdL1`, `BrdL0`, `SprDma`, `BrdR0`, `SprExp`, `BrdR1`, `SprDisp`, `RC` |

The compiler throws on a row it cannot encode: a cycle number that is not the row's position, an unknown access or
mark, a first-phase data access that is not byte 1, or a second-phase sprite access whose sprite or byte does not pair
with the first phase (`p<n>` with `s<n>.0`, `s<n>.1` with `s<n>.2`). All three tables of the lookup pair that way. The
`x` column is not compiled: [#6] reads it for the pixels.

From the table the design takes the access of each phase and the BA columns, which need no further rule: "BA goes low
three cycles before the first access it is for, so the three-cycle warning is already in the rows" (the lookup's
header). The 6569's rows agree with Bauer's diagrams (3.6.3): BA of a bad line is low in cycles 12 to 54, the
c-accesses are in the second phase of cycles 15 to 54, and the processor "may do write accesses, stops on first read"
in cycles 12, 13 and 14.

### 5. The marks

A mark names the housekeeping Bauer's rules place in a cycle. VICE's table puts each on a half-cycle row, and VICE
itself merges the two rows of a cycle and applies every mark in one call, after its first-phase fetch and before the
CPU's access of the same cycle (vic-ii-models.md, "The re-read at VICE's tag 3.10.0"). The oracle does the same in
its "Phi2.2 Sprite logic" and "Phi2.3 VC/RC logic" (virtualc64-vicii.md). In this loop a half-cycle could matter only
against the CPU's access, and that always follows the whole step. So a mark has no phase (D9):

- A **step mark** is applied inside `cycle()` of its cycle, after the bad line condition and the first-phase access
  and before BA, in the order of the table below. It sees the registers as the CPU's writes up to the cycle before
  left them, which is what Bauer's "in the first phase of cycle N" asks.
- A **write mark** is tested by `write()`: the write that lands in the marked cycle does the marked thing.

| Mark             | Cycle on the 6569 | Kind  | Rule                                                                     | Built by |
| ---------------- | ----------------- | ----- | ------------------------------------------------------------------------ | -------- |
| `VC`             | 14                | step  | Bauer 3.7 rule 2: VC from VCBASE, VMLI cleared, RC cleared on a bad line | Phase 2  |
| `SprCrunch`      | 15                | write | Bauer 3.8 rule 7a: a write that clears an MxYE bit in this cycle         | [#6]     |
| `MCBASE<-MC`     | 16                | step  | Bauer 3.8 rule 7                                                         | [#6]     |
| `BrdL1`, `BrdL0` | 17, 18            | step  | Bauer 3.9: the left comparison for CSEL 1 and CSEL 0                     | [#6]     |
| `SprDma`         | 55, 56            | step  | Bauer 3.8 rule 2                                                         | [#6]     |
| `SprExp`         | 56                | step  | Bauer 3.8 rule 3 (Q6)                                                    | [#6]     |
| `BrdR0`, `BrdR1` | 56, 57            | step  | Bauer 3.9: the right comparison for CSEL 0 and CSEL 1                    | [#6]     |
| `SprDisp`        | 58                | step  | Bauer 3.8 rule 4                                                         | [#6]     |
| `RC`             | 58                | step  | Bauer 3.7 rule 5: the RC=7 test, VCBASE from VC, RC incremented          | Phase 2  |

The step compiles every mark and acts on `VC` and `RC` (section 14); the others are [#6]'s. Where within the cycle's
eight pixels a border comparison falls is [#6]'s kickoff to place, from the table's `x`.

### 6. One cycle

`cycle()`, in this order. `k` is the cycle of the line, `e` its table entry.

1. **Position.** `k = lineCycle + 1`; past 63, `k = 1` and `line` becomes `line + 1`, or 0 after 311. "The line starts
   with cycle 1 and consists of 63 cycles on the 6569" (Bauer 3.6.3); 312 lines (Bauer 3.4).
2. **The start of a line** (`k === 1`). On line 0, `refresh = $ff` and `vcBase = 0`. On any other line,
   `raster = raster + 1`. On line `$30`, `denSeen` becomes the DEN bit. Then `checkRaster(raster)` (section 7).
3. **The second cycle of line 0** (`k === 2` and `line === 0`). `raster = 0`, then `checkRaster(0)`.
4. **The bad line condition** (section 8).
5. **The first-phase access**, by `VT_PHI1`, and `lastPhi1` (section 9).
6. **The step marks** of `e` (section 5): `VC` and `RC` (section 14).
7. **BA** and `baCount` (section 8).
8. **The second-phase access**, by `VT_PHI2`: the c-access of a bad line (section 14). Then, on a bad line, the
   display state starts (section 14).
9. **The IRQ line:** bit 0 of `irqLine` is set when `irr & imr` is not 0 and cleared otherwise (section 7).

The order follows the oracle's cycle functions: the frame and line logic, the first-phase fetch, the raster
interrupt, the sprite and VC/RC logic, BA, and the delayed actions at the end (virtualc64-vicii.md). Steps 2 to 4 come
before the access here and after it in the oracle's `cycle1`; nothing an access reads depends on them.

### 7. The raster counter, the compare and the interrupt

- **The counter.** It is incremented in the step of cycle 1, so a read of `$D012` in cycle 1 of line `n` returns `n`.
  "The beginning of a raster line [is] the negative edge of IRQ ... (this is also the moment in which the RASTER
  register is incremented). Raster line 0 is, however, an exception: In this line, IRQ and incrementing (resp.
  resetting) of RASTER are performed one cycle later than in the other lines" (Bauer 3.4). So in cycle 1 of line 0 the
  counter still reads 311, and from cycle 2 it reads 0. The oracle and VICE do the same (virtualc64-vicii.md;
  vic-ii-models.md).
- **Reading.** `$D012` is `raster & $ff`. `$D011` is the written value's bits 0 to 6 with the counter's bit 8 as bit 7
  (Bauer 3.2).
- **`checkRaster(counter)`.** `match = counter === compare`; when `match` and not `rasterMatch`, `irr |= 1`; then
  `rasterMatch = match`. It is the oracle's `checkForRasterIrq()`. The edge gives Bauer's "the interrupt can never
  occur more than once per raster line" (3.12): after the latch is cleared, the match stays, so nothing sets it again
  until the counter or the compare value has left the match and come back.
- **In the step.** "The test for reaching the interrupt raster line is done in cycle 1 of every line (for line 0, in
  cycle 2)" (Bauer 3.12): steps 2 and 3 of section 6.
- **In a write.** "It is possible to trigger an interrupt immediately by writing to $d011/$d012" (Bauer 3.12). A write
  to either register calls `checkRaster` with the counter the next cycle has: `raster`, or `raster + 1` when the
  write lands in cycle 63 of a line, the frame's last line included. The CPU's write lands at the end of its cycle,
  and the next step increments the counter. So a write in cycle 63 of line `n` that sets the compare to `n` raises
  nothing, and one that sets it to `n + 1` sets the latch at once. In cycle 63 of line 311 the write compares with 312,
  the oracle's test, which compares with `yCounter + 1` in the last cycle of every line: with the compare value 312
  (`$D012` `$38` and bit 7 of `$D011`) the latch is set in the write's cycle (Q3; `c64-vic-compare-312`).
- **The latch and the enable.** `$D019` reads `irr | $70`, with bit 7 set when `irr & imr` is not 0: the unconnected
  bits "yield '1' on reading", and bit 7 "reflects the inverted state of the IRQ output" (Bauer 3.2, 3.12). A write
  clears the latch bits written as 1. `$D01A` reads `imr | $f0` and a write stores its low four bits.
- **The line.** Step 9 sets the VIC-II's bit of `irqLine` from `irr & imr` at the end of every step, and `write()`
  never touches the line. A raster match in the step of cycle `c` pulls the line in `c`; the CPU samples it at the end
  of `c` and its poll sees it in `c + 1` ([the CPU's design](cpu.md), section 6.2). A write to `$D011`, `$D012`,
  `$D019` or `$D01A` in cycle `c` changes the line in the step of `c + 1`. That is the oracle's timing: its events
  inside a cycle function reach the line at that function's end, and its register writes at the end of the next
  function (virtualc64-vicii.md). VICE changes the line inside its `$D019` and `$D01A` writes (Q1).

The interrupt of line `n` therefore pulls the line in cycle 1 of line `n`, or in cycle 2 for line 0. When the cycle
after it is an instruction's last, the handler's first opcode is fetched nine cycles after the match
([the CPU's design](cpu.md), section 6.2).

### 8. The bad line condition and BA

- **The condition.** "A Bad Line Condition is given at any arbitrary clock cycle if, at the negative edge of phi0 at
  the beginning of the cycle, RASTER >= $30 and RASTER <= $f7 and the lower three bits of RASTER are equal to YSCROLL,
  and if the DEN bit was set during an arbitrary cycle of raster line $30" (Bauer 3.5). Step 4 of every cycle
  computes `badLine` from `raster`, `regs[0x11] & 7` and `denSeen`, after the counter's step. A write to `$D011` in
  cycle `c` is seen in `c + 1`, so "you can produce or cancel a Bad Line Condition multiple times within an arbitrary
  raster line" (Bauer 3.5) holds cycle by cycle.
- **DEN.** `denSeen` becomes the DEN bit at the start of line `$30`, and a write to `$D011` with DEN set while `line`
  is `$30` sets it, in any cycle of the line, the last included. It is never cleared elsewhere: the condition's range
  starts at `$30`, so an older value is never used. This is the oracle's `DENwasSetInLine30`, and VICE's
  `allow_bad_lines` gives the same lines (Q2).
- **BA.** BA is low in a cycle when `badLine` is 1 and the entry has `VT_BA_BAD_LINE`, or when
  `spriteDma & VT_BA_SPRITES` is not 0. "If there is a Bad Line Condition in cycles 12-54, BA is set low" (Bauer 3.7
  rule 3). The table's window is the whole rule: a bad line that a write creates in cycle `c` pulls BA low from `c + 1`
  to 54, and one that a write cancels releases BA in `c + 1`. Step 7 sets or clears the VIC-II's bit of `baLow`.
- **The three warning cycles.** "BA will then go low 3 cycles before the VIC takes over the bus completely (3 cycles
  is the maximum number of successive write accesses of the 6510). After 3 cycles, AEC stays low during the second
  clock phase" (Bauer 3.6). `baCount` is 0 while BA is high and counts the consecutive cycles of BA low up to 4.
  `holdsBus` is `baCount === 4`: BA was low in the three cycles before this one and is low in it (D6). On a bad line
  from its start that is cycles 15 to 54, the cycles of the table's c-accesses. The count does not restart when the
  reason for BA changes from a sprite to the bad line without BA going high.
- **The CPU.** With the VIC-II's bit of `baLow` set, the CPU does nothing on a read and completes a write
  ([the CPU's design](cpu.md), section 7). The VIC-II's step runs first, so BA of cycle `c` stops a read in `c`. On a
  bad line a CPU that only reads is stopped for the 43 cycles 12 to 54, and one that enters with three writes for 40:
  Bauer's "40-43 cycles" (3.5). In a cycle where the VIC-II holds the bus the CPU is always stopped, since three
  cycles are its longest run of writes, so the order of the second-phase access and the CPU's access never matters
  there.
- **Sprites.** `spriteDma` is part of the rule and of the block, and stays 0 until [#6] turns a sprite's DMA on.

### 9. Bus accesses and the last VIC byte

"The VIC accesses in the first phase (phi2 low), the processor in the second phase" (Bauer 3.6). Every cycle has one
first-phase access, and its byte is stored in `lastPhi1`:

| `VT_PHI1` | Address                                                                                               | Source                                                                                                                                    |
| --------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `r`       | `$3f00 \| refresh`, then `refresh` is decremented modulo 256                                          | Bauer 3.13: "five read accesses in every raster line", REF "reset to $ff in raster line 0 and decremented by 1 after each refresh access" |
| `i`       | `$3fff`                                                                                               | Bauer 3.6: the idle access                                                                                                                |
| `g`       | In idle state `$3fff`, in display state the graphics mode's address (section 14); ANDed with `$39ff` with ECM set | Bauer 3.7                                                                                                                                 |
| `p<n>`    | `((regs[0x18] & $f0) << 6) \| $3f8 \| n`                                                              | Bauer 3.8: "the p-accesses are always done, even if the sprite is turned off"                                                             |
| `s<n>.1`  | `$3fff` while the sprite's DMA is off; the sprite's data in [#6]                                      | The oracle's `sAccess2`, and VICE's `vicii_fetch_sprite_dma_1`                                                                            |

- **The interface.** `lastPhi1` is a public numeric field (D7). The bus reads it for an open address, "reading from
  open addresses fetches the last byte read by the VIC on many C64s" (Bauer 2.4, c64-memory-map.md), and for a write
  to `$00` or `$01`, where "the byte read by the VIC in the first clock phase will be written to RAM"
  (6510-processor-port.md; [the CPU's design](cpu.md), section 8). The oracle's `Memory.cpp` returns it for an open
  page, for I/O 1 and I/O 2 with no cartridge, and as the upper four bits of a colour RAM read, and the bus does the
  same ([virtualc64-memory.md](../references/virtualc64-memory.md); Q9).
- **Which cycle's byte.** The VIC-II steps before the CPU, so the CPU's access of cycle `c` finds the byte of the
  first phase of `c`, the phase just before it on the chip. VICE and the oracle store the byte at the same point of
  their cycle.
- **Memory.** `VicMemory.vicRead` takes the 14-bit address. The bank comes from "the inverted bits 0 and 1 of port A
  of CIA 2", and "the Char ROM is mapped in at the VIC addresses $1000-$1fff in banks 0 and 2" (Bauer 2.4): both are
  the implementer's, the memory story's.
- **The second phase.** The c-access is made inside `cycle()`, at step 8 (section 14). The s-accesses are [#6]'s, made
  at the same step when `holdsBus` is true.

### 10. Registers, and when a write takes effect

`read(register)` returns the state after the step of the same cycle:

| Register                   | Value                                             |
| -------------------------- | ------------------------------------------------- |
| `$11`                      | `(regs[0x11] & $7f) \| ((raster & $100) >> 1)`    |
| `$12`                      | `raster & $ff`                                    |
| `$19`                      | `irr \| $70`, and `$80` when `irr & imr` is not 0 |
| `$1A`                      | `imr \| $f0`                                      |
| `$13`, `$14`, `$1E`, `$1F` | 0: the light pen and the collisions are [#6]'s    |
| `$16`                      | `regs \| $c0`                                     |
| `$18`                      | `regs \| $01`                                     |
| `$20` to `$2E`             | `regs \| $f0`                                     |
| `$2F` to `$3F`             | `$ff`                                             |
| every other                | `regs`                                            |

"The bits marked with '-' are not connected and yield '1' on reading", and "the unused addresses $d02f-$d03f yield $ff
on reading, a write access is ignored" (Bauer 3.2).

`write(register, value)` runs inside the CPU's step, after the VIC-II's step of the same cycle:

| Register                                   | In the write, cycle `c`                                                                                                                           | First step that acts on it                        |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `$11`                                      | The byte is stored; `denSeen` is set when `line` is `$30` and DEN is written 1; `checkRaster` runs with the next cycle's counter and may set IRST | `c + 1`: the bad line condition, BA, the IRQ line |
| `$12`                                      | The byte is stored as the compare value; `checkRaster` runs the same way                                                                          | `c + 1`: the IRQ line                             |
| `$19`                                      | The latch bits written 1 are cleared                                                                                                              | `c + 1`: the IRQ line                             |
| `$1A`                                      | The low four bits become the enable                                                                                                               | `c + 1`: the IRQ line                             |
| `$18`                                      | The byte is stored                                                                                                                                | `c + 1`: the address of a p-access                |
| `$13`, `$14`, `$1E`, `$1F`, `$2F` to `$3F` | Ignored: "the registers $d01e and $d01f cannot be written" (Bauer 3.2)                                                                            | —                                                 |
| every other                                | The byte is stored                                                                                                                                | Phase 2 and [#6]                                  |

A write changes what `read` returns from the end of its own cycle: the trace's `irqs` shows a latch bit a write set or
cleared on the line of the write. The CPU cannot read in the cycle it writes, so it first sees the change in `c + 1`
either way. During the three warning cycles a CPU write proceeds and reaches these registers; a read does not happen.

### 11. No hook after the CPU's access

[The whole design](emulator-design.md), section 2, asks whether the VIC-II needs a second call in a cycle, after the
CPU's access. It does not (D2):

- `write()` is called from the CPU's step, after the VIC-II's step of the same cycle. It is the place a register
  write is seen, and it changes the register state at once.
- Everything the timing core derives from a register is evaluated at the start of a cycle on the chip: the bad line
  condition "at the negative edge of phi0 at the beginning of the cycle" (Bauer 3.5), and with it BA. The step of
  `c + 1` is that moment for a write of cycle `c`.
- The raster compare is the one effect Bauer calls immediate, and `write()` makes it.
- For pixels, a write of cycle `c` can change pixels of the second half of `c`. The oracle has one call per cycle
  too: it draws in the first-phase part of each cycle function ("Phi1.2 Draw"), from a pair of register sets, where a
  write goes to `reg.current` and reaches `reg.delayed` at the end of the next function (virtualc64-vicii.md). A step
  that draws the pixels the cycle before left knows both values and needs no second call. [#6]'s kickoff takes that
  shape from the oracle's drawing functions, which no summary has read yet, or records here why it cannot. Phase 1
  does not depend on it; phase 2's g-access does in one cycle, after a write that changes BMM (Q11).

### 12. Power-on and reset

`powerOn()` writes this state:

| Field                                                                   | Value   | Why                                                                                     |
| ----------------------------------------------------------------------- | ------- | --------------------------------------------------------------------------------------- |
| `regs`, `irr`, `imr`                                                    | 0       | The oracle's hard reset clears them, and VICE's power-up clears its registers and latch |
| `raster`                                                                | 312     | The oracle's hard reset sets its counter to the lines of the frame                      |
| `line`, `lineCycle`                                                     | 311, 63 | The first step is cycle 1 of line 0                                                     |
| `rasterMatch`, `badLine`, `denSeen`, `baCount`, `lastPhi1`, `spriteDma` | 0       | The oracle's hard reset                                                                 |
| `vc`, `vcBase`, `rc`, `vmli`, `displayState`                            | 0       | The oracle's hard reset                                                                 |
| `videoMatrix`, `colorLine`                                              | 0       | The oracle's hard reset clears the video matrix and the colour line                     |
| `refresh`                                                               | `$ff`   | Bauer 3.13                                                                              |
| The VIC-II's bits of `irqLine` and `baLow`                              | 0       |                                                                                         |

- The first frame after power-on reads 312 from the counter in its first cycle: `$38` from `$D012` and bit 7 of
  `$D011` set. The second cycle resets the counter to 0, the compare value is 0, and IRST is set, with nothing enabled.
  The chip's own phase at power-on is in no source; the oracle's is taken so that a trace from power-on can equal it.
- The VIC-II's first step is cycle 1 of line 0, in the trace's cycle 0, the read of `$FFFC`: `C64Machine.powerOn()` runs
  the CPU's first five reset cycles with no other chip stepped and the counter at 0. Cycle 1 of the trace is cycle 2
  of line 0, and the first opcode fetch, cycle 2, is cycle 3 of the line. No source gives the chip's phase at power-on;
  the offset is the oracle's ([the CPU's design](cpu.md), D8; Q5).
- `reset()` changes nothing. The oracle's soft reset leaves every field of its VIC-II as it is
  (virtualc64-vicii.md), and the comparison `c64-reset` holds it: the raster counter, the line cycle and `$D019` run
  on across a reset in both emulators. So do the VIC-II's bits of `irqLine` and `baLow`, which each step sets from
  that state: `c64-reset-irq` resets where the VIC-II asserts its interrupt and `c64-reset-ba` where it pulls BA.
  VICE's reset clears `$D01A` and restarts the raster at line 0 (vic-ii-models.md) (Q4).

### 13. The trace

The `v` group and the `lines` field of [the whole design](emulator-design.md), section 11.2, as the whole-machine
oracle's story, [#62](https://github.com/NCodeGroup/c64/issues/62), built them: both runners sample after the whole
cycle.

| Field         | Value at the cycle's end           |
| ------------- | ---------------------------------- |
| `raster`      | `raster`, three hexadecimal digits |
| `linecycle`   | `lineCycle`, from 1                |
| `irqs`        | `read($19)`                        |
| `lines` bit 2 | `baLow` is not 0                   |
| `lines` bit 3 | `holdsBus`                         |

The oracle's runner takes bit 2 from `vic.baLine.current()`, not from `cpu.getRdyLine()`, which also holds the
runner's own bit, and bit 3 from `vic.baLine.delayed()`, the body of `BApulledDownForAtLeastThreeCycles()`
([virtualc64-vicii.md](../references/virtualc64-vicii.md)).

### 14. Phase 2: the display unit's bus accesses

Built by [#60](https://github.com/NCodeGroup/c64/issues/60), a story of [#5], from the oracle's `cycle14`, `cycle58`,
`cAccess` and `gAccess` ([virtualc64-vicii.md](../references/virtualc64-vicii.md)).

- **State:** VC and VCBASE (10 bits), RC (3 bits), VMLI (6 bits), the display state, and the 40 bytes and 40
  nibbles of the video matrix line and the colour line (Bauer 3.7), in the block's layout version 2 (section 3).
- **Rules:** Bauer 3.7, rules 1 to 5. VCBASE is cleared at the start of line 0, where the oracle does it. The step
  mark `VC` in cycle 14 loads VC and clears VMLI, and clears RC on a bad line. The step mark `RC` in cycle 58 does
  rule 5.
- **The display state.** "The transition from idle to display state occurs as soon as there is a Bad Line
  Condition" (Bauer 3.7): it starts at the end of the step that finds the condition, after that step's g-access, as
  the oracle's `VICSetDisplayState` does. A bad line that a write in cycle `c` makes therefore puts the g-access of
  `c + 2` in display state, the cycle VICE's `VICII/colorfetchbug` describes
  ([vice-testprogs.md](../references/vice-testprogs.md)).
- **Accesses:** the c-access at step 8 of cycles 15 to 54 of a bad line reads `VM13..VM10 VC9..VC0` into the video
  matrix line at VMLI, and `VicMemory.vicColor` at VC into the colour line. The g-access in display state reads
  `CB13 VC9..VC0 RC2..RC0` with BMM set and `CB13 CB12 CB11 D7..D0 RC2..RC0` without, where D is the video matrix
  line's byte at VMLI, with address lines 9 and 10 held low when ECM is set; "VC and VMLI are incremented after
  each g-access in display state" (Bauer 3.7). The byte of every g-access is `lastPhi1`.
- **The registers.** The g-access reads `$D011` and `$D018` as written (D3). The oracle's 6569 reads BMM from both
  the written and the delayed register in the cycle after a write that changes it (Q11).
- **Before the VIC-II holds the bus,** a c-access of a bad line made mid-line stores `$ff` in the video matrix line
  and the low four bits of RAM at the CPU's program counter, from `VicMemory.opcodeNibble`, in the colour line, as
  the oracle's `cAccess` and VICE's `vicii_fetch_matrix` do (Q7).

### 15. Phase 3: what [#6] builds on this

The pixels and the one-cycle register pipeline (section 11), the sprites with `spriteDma` and the second-phase
s-accesses, the border, the collision registers and their interrupts, the light pen with scheduler slot `LIGHT_PEN`,
and the frame buffer of [ADR-1006](../decisions/1006-the-core-outputs-palette-indexes-and-webgl2-draws-them.md). Each
is a mark or an access the table already names.

## Security Analysis

| Threat                                                         | Mitigation                                                                                                                                                | What remains                                                                                 |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| A program the user runs is hostile                             | The VIC-II reaches memory only through `VicMemory`, with 14-bit addresses it masks, and changes only its own block and its two line bits                  | The guest can do anything a C64 program can do to the emulated machine, which is the product |
| A crafted snapshot puts the VIC-II in a state no frame reaches | `adopt()` refuses a block whose FourCC, version or length differs, or whose line, cycle, counter or BA count is out of range, and masks every other field | A snapshot can set any register, as a monitor could                                          |
| A table row the step cannot run                                | `compileVicTable` throws when the `Vic` is built, before any cycle                                                                                        | —                                                                                            |

## Failure Modes

| Failure                                                    | Impact                           | Detection                                                              | Response                                                                              |
| ---------------------------------------------------------- | -------------------------------- | ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| The lookup is edited into a row the compiler cannot encode | No machine starts                | `compileVicTable` throws, naming the row; `test/vic/vic-table.test.ts` | Fix the row from vic-ii-models.md                                                     |
| `adopt()` is given a block of another layout version       | A snapshot does not load         | `checkBlock` throws, naming both versions                              | The loader refuses the snapshot ([the whole design](emulator-design.md), section 4.5) |
| A behaviour ported from the oracle is wrong on the chip    | A VICE test program fails        | The suites of [#5] and [#6]                                            | The fix cites the test program; the comparison gets a skip entry (ADR-1014, item 6)   |
| `VicMemory.vicRead` returns more than 8 bits               | `lastPhi1` leaves the byte range | The memory story's tests                                               | `cycle()` masks the byte to 8 bits                                                    |

## Decisions

### D1. The logic is ported from VirtualC64, and the dispatch is the lookup's table

Options: port the oracle's 63 cycle functions as they are; write the chip from Bauer's rules; port the logic and
dispatch by the table.

Chosen: the third. ADR-1008 ports each chip from the oracle, so every rule in sections 7 to 10 is the oracle's
function, cited by its name. The cycle functions differ from each other only in which access they make and which BA
value they pass, and that is what the lookup holds for all three models; one function and a table is a third of the
code, has one shape for the engine, and reads the model's differences as data in E5. The ported file is
`packages/core/src/vic/vic.ts`, from `VICII.cpp`, `VICIICycles.cpp` and `VICIIMemory.cpp`, each
`GPL-3.0-or-later OR MPL-2.0` by its header and taken under GPL-3.0-or-later (ADR-1009). The table's compiler is the
project's own.

### D2. No hook after the CPU's access

Options: one call per cycle; a second call after the CPU's access; half-cycle steps, which ADR-1003 rejects.

Chosen: one call. Section 11 has the reasons. ADR-1003 lets a chip ask for a second hook in its design document, and
this one does not.

### D3. A write changes the registers at once, and the lines in the next step

Options: defer the whole write to the next step, as VICE defers its raster compare; apply everything in the write,
lines included, as VICE does for `$D019` and `$D01A`; change the register state in the write and the lines in the next
step, as the oracle does.

Chosen: the oracle's. It is what ADR-1022 already says of every chip, "a CPU write is seen by their next step", it
makes the trace's `irqs` equal the oracle's on the line of the write, and the CPU sees the same values under the first
and third options. Only the line's timing differs from VICE (Q1).

### D4. The raster compare is an edge, evaluated in cycle 1 and in the writes

Options: compare in every step, as VICE; compare where the counter or the compare value changes, as the oracle.

Chosen: the oracle's, with the counter plus 1 for a write in the last cycle of a line, the frame's last line included.
In line 311 that is 312, a value the 6569's counter holds only in the first frame after power-on, so the latch is set
where Bauer's counter would not hold the match; the oracle's trace is the evidence (Q3). Both options give Bauer's
cycle and his once-per-line rule, and the oracle's places the latch bit on the trace line of the write.

### D5. The bad line condition is evaluated in every step

Options: cache it at the line's start and at each `$D011` write, as the oracle; evaluate it in every step, as VICE.

Chosen: every step. It is Bauer's sentence as code, three comparisons per cycle, and it equals the oracle's cache
because the condition's inputs change only at the points where the oracle recomputes. DEN is the oracle's latch,
because a per-step sample would miss a write in the last cycle of line `$30`, which both emulators count.

### D6. The VIC-II holds the bus from the fourth cycle of BA low

Options: the table's `phi2` column alone; a three-cycle delay line of BA, as the oracle; a saturating counter, as
VICE's `prefetch_cycles`.

Chosen: the counter. The table's column is right only for a bad line that starts before cycle 12; a bad line made
mid-line needs the count. A counter is one byte of state and gives the oracle's
`BApulledDownForAtLeastThreeCycles()` for a continuous run of BA low.

### D7. The last VIC byte is a field

Options: a method on `Vic`; a field of the bus that the VIC-II writes; a public numeric field of `Vic`.

Chosen: the field `lastPhi1`. The bus reads it on the hot path without a call, the VIC-II needs no reference to the
bus, and it is in the block with the rest of the state.

### D8. Power-on is the oracle's, and reset changes nothing

Options: VICE's power-up and reset, which restart the raster and clear `$D01A` on every reset; the oracle's, which sets
a state at a hard reset and leaves the VIC-II alone at a soft one.

Chosen: the oracle's, so the whole-machine trace equals it from power-on and across a reset (ADR-1014): `c64-reset`,
`c64-reset-ba` and `c64-reset-irq` hold the reset, and [the CPU's design](cpu.md), D8, the offset. No source states
what the chip does, so the oracle's trace is the evidence (Q4, Q5).

### D9. A mark has no phase

Options: keep VICE's half-cycle for each mark; give each mark Bauer's phase; apply every mark in the one step.

Chosen: the one step, with write marks tested in `write()`. Section 5 has the reasons. This settles the row of
[the lookups' README](../lookups/README.md) that left the marks' phase open.

### D10. The VIC block lays out only what is built

Options: keep the sketch of 1,024 bytes and fill it as phases land; lay out only what is built.

Chosen: what is built. A reserved region would be state `flush()` does not write, which ADR-1007 calls a wrong smell,
and the project is before its first release, so a later phase raises the version freely.

## Open Questions

Each is a fact the sources leave open or disagree on. The design's choice is in the section named; "settled by" is the
test or comparison that confirms or overturns it. VICE's test programs are named by their folder in
[vice-testprogs.md](../references/vice-testprogs.md).

| Q   | Question                                                                                                                                                                                                                                           | Choice                                                                   | Settled by                                                                                                                             |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Whether the IRQ line follows a write to `$D019` or `$D01A` in the write's cycle, as in VICE, or one step later, as in the oracle; and the cycle the CPU first sees a raster interrupt. It is the VIC-II's side of Q5 of [the CPU's design](cpu.md) | One step later (section 7)                                               | Settled for the oracle: equal to its trace in `c64-vic-raster-irq`, where IRST is latched, enabled by `$D01A` and acknowledged with `INC $D019`. VICE's verdict (`VICII/rasterirq`, `interrupts/irqdma`) needs pixels or sprite DMA ([#6]) |
| Q2  | DEN written in the last cycle of line `$30`, and DEN cleared again within the line                                                                                                                                                                 | The oracle's latch (section 8); VICE agrees on both                      | VICE's `VICII/dentest`, in [#6]                                                                                                        |
| Q3  | A write in cycle 63 of line 311 with the compare value 312: the oracle sets the latch                                                                                                                                                              | The oracle's: the latch is set (section 7)                               | Settled for the oracle: `c64-vic-compare-312`. The 6569's counter ends at 311 (Bauer 3.4); no VICE test program was checked for a write in that cycle |
| Q4  | What the reset line does to the VIC-II                                                                                                                                                                                                             | Nothing (section 12)                                                     | Settled for the oracle: `c64-reset` compares across a reset, and the raster counter, the line cycle and `$D019` run on in both; `c64-reset-irq` and `c64-reset-ba` reset where the VIC-II asserts its interrupt and pulls BA |
| Q5  | The line and cycle of the VIC-II at the trace's cycle 0                                                                                                                                                                                            | Cycle 1 of line 0 in cycle 0, the read of `$FFFC` (section 12)           | Settled: the oracle's offset, set and recorded in [the CPU's design](cpu.md), D8; every comparison of scope `c64` holds it |
| Q6  | Whether the `SprExp` test of cycle 56 sees a write to `$D017` of the same cycle: Bauer says "in the second phase of cycle 56"                                                                                                                      | Open; a step mark until then (section 5)                                 | [#6]'s kickoff, from the oracle's `cycle56` and VICE's `VICII/spritedma`                                                               |
| Q7  | The nibble a c-access reads before the VIC-II holds the bus: Bauer's "the lower 4 bits of the opcode after the access to $d011", which both emulators take from RAM at the program counter                                                         | The oracle's (section 14)                                                | VICE's `VICII/colorfetchbug`, by screenshot, in [#6]: its readme says a real C64 shows colour RAM's colours on lines whose bad line starts after cycle 14 ([vice-testprogs.md](../references/vice-testprogs.md))                                                            |
| Q8  | The light pen: `$D013`, `$D014`, ILP and the trigger through CIA 1                                                                                                                                                                                 | Reads 0, never triggers                                                  | A story of [#6]; VICE's `VICII/lp-trigger`                                                                                             |
| Q9  | Whether an open-bus read in the oracle returns its `dataBusPhi1`                                                                                                                                                                                   | `lastPhi1` (section 9)                                                   | Settled: the oracle's `Memory.cpp` reads it ([virtualc64-memory.md](../references/virtualc64-memory.md))                               |
| Q10 | The 8565's and the NTSC chips' differences: the counter's reset line, the tables' sprite cycles                                                                                                                                                    | The 6569 only                                                            | E5 ([the lookups' README](../lookups/README.md))                                                                                       |
| Q11 | Whether the g-access in the cycle after a write that changes BMM reads the written BMM: the oracle's `gAccessAddr65x` reads the written and the delayed BMM together there, and mixes the two addresses when the new one is in the character ROM | The written value, by D3 (section 14) | [#6]'s kickoff, which builds the register pipeline of section 11; VICE's `VICII/split-tests/modesplit`, which the oracle names ([virtualc64-vicii.md](../references/virtualc64-vicii.md)) |

## Rollout and Phases

| Phase                                                          | Epic                                                          | Builds from this document           | Proved by                                                                                                                                          |
| -------------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. The raster and bus timing core                              | [#5](https://github.com/NCodeGroup/c64/issues/5), story [#45] | Sections 1 to 13                    | Unit tests of a frame's raster values, the raster interrupt's cycle, BA on a bad line and the first-phase addresses; the CPU stopped for 43 cycles |
| 2. The display unit's bus accesses, the machine and the oracle | [#5](https://github.com/NCodeGroup/c64/issues/5)              | Section 14; the trace of section 13 | The whole-machine trace against the oracle in scope `c64`; the boot to READY                                                                       |
| 3. Pixels, sprites and the border                              | [#6](https://github.com/NCodeGroup/c64/issues/6)              | Section 15                          | VICE's VIC-II test programs by screenshot                                                                                                          |

The whole-machine oracle compares the VIC-II's `v` group in scope `c64`, so phase 1 is proved by it and by unit tests
whose expected values come from Bauer and the lookup.

## References

- [The whole design](emulator-design.md), sections 2, 3, 4.5 and 11, and [the CPU's design](cpu.md), sections 4, 6, 7
  and 8.
- [ADR-1003](../decisions/1003-one-master-clock-steps-every-chip-each-cycle.md),
  [ADR-1007](../decisions/1007-each-chip-keeps-its-state-in-one-block-at-offsets-from-one-layout-file.md),
  [ADR-1008](../decisions/1008-each-chip-is-ported-from-virtualc64-first.md),
  [ADR-1009](../decisions/1009-upstream-code-is-placed-by-the-licence-of-each-file.md),
  [ADR-1014](../decisions/1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md) and
  [ADR-1022](../decisions/1022-the-loop-steps-the-chips-in-the-oracles-order.md).
- [vic-ii-bauer.md](../references/vic-ii-bauer.md), [vic-ii-models.md](../references/vic-ii-models.md),
  [virtualc64-vicii.md](../references/virtualc64-vicii.md), [virtualc64-c64-loop.md](../references/virtualc64-c64-loop.md),
  [virtualc64-c64-interrupts.md](../references/virtualc64-c64-interrupts.md) and
  [vice-testprogs.md](../references/vice-testprogs.md).
- [The lookups' README](../lookups/README.md), whose row for `vic-cycles.ts` names the table and its test.

[#5]: https://github.com/NCodeGroup/c64/issues/5
[#6]: https://github.com/NCodeGroup/c64/issues/6
[#45]: https://github.com/NCodeGroup/c64/issues/45
