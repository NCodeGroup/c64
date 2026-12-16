# Design: the VIC-II

- **Status:** In progress (phase 3 of 3)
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
    isCharRom(address: number): boolean; // whether the byte at a 14-bit address is the character ROM's (section 14)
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
ported. Where the two differ, the oracle's behaviour is built and the difference is an open question, unless the
reference screenshot of one of VICE's test programs settles it, which overrules them both
([ADR-1014](../decisions/1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md)):
`VICII/split-tests/modesplit` settles ECM in the g-access after a write that clears it (section 14, Q13), the pixel a
cleared BMM shows from (section 15, Q14) and the colour of a held pair (section 15). A program of VICE's also overrules
the two where they agree: `VICII/vsp-tester`, which reads an address through the sprites' collisions and whose readme
names the 6569s it was measured on, settles the address of the idle g-access in the step that finds a bad line condition
in idle state (section 14, Q17), and `VICII/spritevssprite`, whose table of expected values holds what a second read of
`$D01E` shows, settles the pixels in which that register stays clear after a read (section 18, D13).

### 3. State

The `VIC ` block, layout version 6, 368 bytes ([the whole design](emulator-design.md), section 4.5). The offsets are
constants of `packages/core/src/state/layout.ts`.

| Offset | Constant            | Type         | Holds                                                                                                                   |
| ------ | ------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------- |
| 0      | header              | 16 bytes     | FourCC `VIC `, version 6, length 368                                                                                    |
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
| 97     | `VIC_SPRITE_DMA`    | `Uint8`      | One bit per sprite whose DMA is on (section 17)                                                                         |
| 98     | `VIC_RC`            | `Uint8`      | RC, the row counter, 0 to 7                                                                                             |
| 99     | `VIC_VMLI`          | `Uint8`      | VMLI, the index into the video matrix line and the colour line, 0 to 40                                                 |
| 100    | `VIC_DISPLAY_STATE` | `Uint8`      | 1 in display state, 0 in idle state                                                                                     |
| 101    | `VIC_MATRIX`        | `Uint8` x 40 | The video matrix line: the byte each c-access read, by VMLI                                                             |
| 141    | `VIC_COLOR_LINE`    | `Uint8` x 40 | The colour line: the four bits of colour each c-access read, by VMLI                                                    |
| 181    | `VIC_REGS_PENDING`  | `Uint8`      | 1 from a write that stores a register to the end of the next step, which copies the registers (section 15)              |
| 182    | `VIC_SR_DATA`       | `Uint8`      | The graphics sequencer's shift register                                                                                 |
| 183    | `VIC_SR_CHAR`       | `Uint8`      | The video matrix byte of the character being shifted out                                                                |
| 184    | `VIC_SR_COLOR`      | `Uint8`      | Its colour nibble                                                                                                       |
| 185    | `VIC_G1`            | `Uint8` x 3  | The newest g-access: its byte, the video matrix byte, and a byte of the colour nibble with `G_FRESH` in bit 4           |
| 188    | `VIC_G2`            | `Uint8` x 3  | The same, one cycle older: what the sequencer loads                                                                     |
| 191    | `VIC_REGS_DELAYED`  | `Uint8` x 64 | The registers one step behind `VIC_REGS`, a `Uint8Array` view on the block                                              |
| 255    | `VIC_BORDER`        | `Uint8`      | The border unit: bit 0 the main flip-flop, bit 1 the vertical one, bit 2 its set condition (section 15)                 |
| 256    | `VIC_SR_MC_FLOP`    | `Uint8`      | The multicolour flip-flop: 1 where the next multicolour pixel takes two new bits (section 15)                           |
| 257    | `VIC_SR_COLOR_BITS` | `Uint8`      | The colour bits of the pixel drawn last, one or two                                                                     |
| 258    | `VIC_LP_X`          | `Uint8`      | LPX, `$D013`: the light pen's latched X coordinate, shifted right by one (section 16)                                   |
| 259    | `VIC_LP_Y`          | `Uint8`      | LPY, `$D014`: the low eight bits of its latched raster line                                                             |
| 260    | `VIC_LP_LINES`      | `Uint8`      | The sources that pull LP low: bit 0 `LP_CIA1`, CIA 1's PB4; bit 1 `LP_PEN`, the input block's light pen                 |
| 261    | `VIC_LP_EDGE`       | `Uint8`      | 1 from a falling edge of LP to the end of the next step, which latches it                                               |
| 262    | `VIC_LP_TRIGGERED`  | `Uint8`      | 1 from the frame's light pen trigger to the frame's end: one trigger a frame                                            |
| 263    | `VIC_SPRITE_MC`     | `Uint8` x 8  | Each sprite's MC, 6 bits                                                                                                |
| 271    | `VIC_SPRITE_MC_BASE` | `Uint8` x 8  | Each sprite's MCBASE, 6 bits                                                                                            |
| 279    | `VIC_SPRITE_POINTER` | `Uint8` x 8  | The byte each sprite's p-access read                                                                                    |
| 287    | `VIC_SPRITE_DATA`   | `Uint8` x 24 | The three bytes each sprite's s-accesses read, sprite 0's first                                                         |
| 311    | `VIC_SPRITE_SR`     | `Uint8` x 32 | Each sprite's shift register, four bytes with the lowest first; set by `drawSprites()`, section 18                      |
| 343    | `VIC_SPRITE_COLOR_BITS` | `Uint8` x 8  | The colour bits of the pixel each sprite drew last; set by `drawSprites()`, section 18                                  |
| 351    | `VIC_SPRITE_SR_ACTIVE` | `Uint8`      | One bit per sprite whose shift register runs; set by `drawSprites()`, section 18                                        |
| 352    | `VIC_SPRITE_MC_FLOP` | `Uint8`      | One bit per sprite, its multicolour flip-flop; set by `drawSprites()`, section 18                                       |
| 353    | `VIC_SPRITE_X_FLOP` | `Uint8`      | One bit per sprite, its X expansion flip-flop; set by `drawSprites()`, section 18                                       |
| 354    | `VIC_SPRITE_DISPLAY` | `Uint8`      | One bit per sprite whose display is on                                                                                  |
| 355    | `VIC_SPRITE_DISPLAY_DELAYED` | `Uint8`      | `VIC_SPRITE_DISPLAY` one step behind; set by `drawSprites()`, section 18                                                |
| 356    | `VIC_SPRITE_EXP`    | `Uint8`      | One bit per sprite, its Y expansion flip-flop                                                                           |
| 357    | `VIC_SPRITE_CRUNCH` | `Uint8`      | The bits of `$D017` a write cleared whose flip-flops were clear                                                         |
| 358    | `VIC_SPRITE_COLLISION` | `Uint8`      | `$D01E`, the sprite-sprite collisions                                                                                   |
| 359    | `VIC_DATA_COLLISION` | `Uint8`      | `$D01F`, the sprite-data collisions                                                                                     |
| 360    | `VIC_COLLISION_CLEAR` | `Uint8`      | The collision registers a read clears at the end of the next step, and the hold of `$D01E` in the step after its clear (section 18) |
| 361    | `VIC_BUS_PHI2`      | `Uint8`      | The byte on the data bus in the second phase                                                                            |
| 362    | —                   | 6 bytes      | Padding to a multiple of 8                                                                                              |

- `regs`, `videoMatrix` and `colorLine` are `Uint8Array` views on the block. Every other field is a numeric field of
  the class, written by `flush()` and read by `adopt()` at a cycle boundary (ADR-1007).
- The compare value is not stored: it is `regs[0x12] | ((regs[0x11] & 0x80) << 1)`, "bit 7 in register $d011 (RST8) is
  bit 8 of register $d012" (Bauer 3.2). `regs[0x12]` holds the value written, never the counter.
- The VIC-II's bits of `irqLine` and `baLow` are in the `CLK ` block with the other lines.
- `adopt()` refuses a block whose `VIC_LINE` is above 311, whose `VIC_LINE_CYCLE` is outside 1 to 63, whose
  `VIC_RASTER` is above 312, whose `VIC_BA_COUNT` is above 4 or whose `VIC_VMLI` is above 40, and masks every other
  field to its width.
- A change that adds fields raises the layout version in the same change: phase 2's are at version 2, the pixels' fields
  of section 15 at version 3, the border unit's byte at version 4 and the multicolour flip-flop, the colour bits and
  the light pen's fields of section 16 at version 5.
- The sprites' fields are at version 6 (section 17): `spriteMc`, `spriteMcBase`, `spritePointer` and `spriteData` are
  views on the block too, `adopt()` also refuses an MC or an MCBASE above 63, and `flush()` and `adopt()` carry the
  shift registers of section 18, each as four bytes with the lowest first, their colour bits and their flip-flops (D10).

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
| `SprCrunch`      | 15                | write | Bauer 3.8 rule 7a: a write that clears an MxYE bit in this cycle         | Section 17 |
| `MCBASE<-MC`     | 16                | step  | Bauer 3.8 rule 7                                                         | Section 17 |
| `BrdL1`, `BrdL0` | 17, 18            | step  | Bauer 3.9: the left comparison for CSEL 1 and CSEL 0                     | Section 15 |
| `SprDma`         | 55, 56            | step  | Bauer 3.8 rule 2                                                         | Section 17 |
| `SprExp`         | 56                | step  | Bauer 3.8 rule 3 (Q6)                                                    | Section 17 |
| `BrdR0`, `BrdR1` | 56, 57            | step  | Bauer 3.9: the right comparison for CSEL 0 and CSEL 1                    | Section 15 |
| `SprDisp`        | 58                | step  | Bauer 3.8 rule 4                                                         | Section 17 |
| `RC`             | 58                | step  | Bauer 3.7 rule 5: the RC=7 test, VCBASE from VC, RC incremented          | Phase 2  |

The step compiles every mark and acts on each: `VC` and `RC` (section 14), the border's four comparisons (section 15)
and the sprites' five (section 17).

### 6. One cycle

`cycle()`, in this order. `k` is the cycle of the line, `e` its table entry.

1. **Position.** `k = lineCycle + 1`; past 63, `k = 1` and `line` becomes `line + 1`, or 0 after 311. "The line starts
   with cycle 1 and consists of 63 cycles on the 6569" (Bauer 3.6.3); 312 lines (Bauer 3.4).
2. **The start of a line** (`k === 1`). On line 0, `refresh = $ff` and `vcBase = 0`. On any other line,
   `raster = raster + 1`. On line `$30`, `denSeen` becomes the DEN bit. Then `checkRaster(raster)` (section 7).
3. **The second cycle of line 0** (`k === 2` and `line === 0`). `raster = 0`, then `checkRaster(0)`.
4. **The bad line condition** (section 8), then the border unit's frame logic (section 15).
5. **The first-phase access**, by `VT_PHI1`, and `lastPhi1` (section 9).
6. **The step marks** of `e` (section 5): `VC` and `RC` (section 14), then the sprites' (section 17).
7. **BA** and `baCount` (section 8).
8. **The second-phase access**, by `VT_PHI2`: the c-access of a bad line (section 14). Then, on a bad line, the
   display state starts (section 14).
9. **The IRQ line:** bit 0 of `irqLine` is set when `irr & imr` is not 0 and cleared otherwise (section 7).

Before step 1, a step that follows a cycle with a sprite's first or third byte makes that second-phase access (section
17). After step 9, the step clears a collision register the CPU read in the cycle before, starts the hold of `$D01E`
with that register's clear and ends the hold of the step before (section 18), and sets `busPhi2` to `$ff` (section 10).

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
- **Sprites.** `spriteDma` is part of the rule and of the block: a sprite whose DMA is on pulls BA low in the cycles the
  lookup's `baSprites` names for it (section 17).

### 9. Bus accesses and the last VIC byte

"The VIC accesses in the first phase (phi2 low), the processor in the second phase" (Bauer 3.6). Every cycle has one
first-phase access, and its byte is stored in `lastPhi1`:

| `VT_PHI1` | Address                                                                                               | Source                                                                                                                                    |
| --------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `r`       | `$3f00 \| refresh`, then `refresh` is decremented modulo 256                                          | Bauer 3.13: "five read accesses in every raster line", REF "reset to $ff in raster line 0 and decremented by 1 after each refresh access" |
| `i`       | `$3fff`                                                                                               | Bauer 3.6: the idle access                                                                                                                |
| `g`       | In idle state `$3fff`, and `$38ff` in the step that finds a bad line condition; in display state the graphics mode's address (section 14); ANDed with `$39ff` with ECM set | Bauer 3.7; for `$38ff`, VICE's `VICII/vsp-tester` (Q17) |
| `p<n>`    | `((regs[0x18] & $f0) << 6) \| $3f8 \| n`                                                              | Bauer 3.8: "the p-accesses are always done, even if the sprite is turned off"                                                             |
| `s<n>.1`  | `$3fff` while the sprite's DMA is off; `pointer << 6 \| MC` while it is on (section 17)                    | The oracle's `sAccess2`, and VICE's `vicii_fetch_sprite_dma_1`                                                                            |

- **The interface.** `lastPhi1` is a public numeric field (D7). The bus reads it for an open address, "reading from
  open addresses fetches the last byte read by the VIC on many C64s" (Bauer 2.4, c64-memory-map.md), and for a write
  to `$00` or `$01`, where "the byte read by the VIC in the first clock phase will be written to RAM"
  (6510-processor-port.md; [the CPU's design](cpu.md), section 8). The oracle's `Memory.cpp` returns it for an open
  page, for I/O 1 and I/O 2 with no cartridge, and as the upper four bits of a colour RAM read, and the bus does the
  same ([virtualc64-memory.md](../references/virtualc64-memory.md); Q9).
- **Which cycle's byte.** The VIC-II steps before the CPU, so the CPU's access of cycle `c` finds the byte of the
  first phase of `c`, the phase just before it on the chip. VICE and the oracle store the byte at the same point of
  their cycle.
- **Memory.** `VicMemory.vicRead` takes the 14-bit address. The bank comes from "the inverted bits 0 and 1 of port A of
  CIA 2", and "the Char ROM is mapped in at the VIC addresses $1000-$1fff in banks 0 and 2" (Bauer 2.4): both are the
  implementer's, the memory story's. `VicMemory.isCharRom` says where the implementer maps the character ROM, as the
  oracle's `isCharRomAddr` does, for the g-access of section 14.
- **The second phase.** The c-access is made inside `cycle()`, at step 8 (section 14). A sprite's first and third byte
  are read as the next step begins, after the CPU's access of their cycle (section 17).

### 10. Registers, and when a write takes effect

`read(register)` returns the state after the step of the same cycle:

| Register                   | Value                                             |
| -------------------------- | ------------------------------------------------- |
| `$11`                      | `(regs[0x11] & $7f) \| ((raster & $100) >> 1)`    |
| `$12`                      | `raster & $ff`                                    |
| `$19`                      | `irr \| $70`, and `$80` when `irr & imr` is not 0 |
| `$1A`                      | `imr \| $f0`                                      |
| `$13`                      | `VIC_LP_X` (section 16)                           |
| `$14`                      | `VIC_LP_Y`                                        |
| `$1E`, `$1F`               | `spriteCollision`, `dataCollision`; the read clears the register at the end of the next step, and `$D01E` stays clear four pixels longer (section 18) |
| `$16`                      | `regs \| $c0`                                     |
| `$18`                      | `regs \| $01`                                     |
| `$20` to `$2E`             | `regs \| $f0`                                     |
| `$2F` to `$3F`             | `$ff`                                             |
| every other                | `regs`                                            |

"The bits marked with '-' are not connected and yield '1' on reading", and "the unused addresses $d02f-$d03f yield $ff
on reading, a write access is ignored" (Bauer 3.2).

`peek(register)` returns the same byte with no side effect, for the trace and the tests. `read` leaves its byte in
`busPhi2`, as every `write` does, until the end of the next step sets `$ff` (section 17).

`write(register, value)` runs inside the CPU's step, after the VIC-II's step of the same cycle:

| Register                                   | In the write, cycle `c`                                                                                                                           | First step that acts on it                        |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `$11`                                      | The byte is stored; `denSeen` is set when `line` is `$30` and DEN is written 1; `checkRaster` runs with the next cycle's counter and may set IRST | `c + 1`: the bad line condition, BA, the IRQ line |
| `$12`                                      | The byte is stored as the compare value; `checkRaster` runs the same way                                                                          | `c + 1`: the IRQ line                             |
| `$19`                                      | The latch bits written 1 are cleared                                                                                                              | `c + 1`: the IRQ line                             |
| `$1A`                                      | The low four bits become the enable                                                                                                               | `c + 1`: the IRQ line                             |
| `$18`                                      | The byte is stored                                                                                                                                | `c + 1`: the address of a p-access                |
| `$13`, `$14`, `$1E`, `$1F`, `$2F` to `$3F` | Ignored: "the registers $d01e and $d01f cannot be written" (Bauer 3.2)                                                                            | —                                                 |
| `$17` | The byte is stored; the flip-flop of each bit written 0 is set, and the bits whose flip-flops were clear are remembered in `spriteCrunch` (section 17) | `c + 1`: `MCBASE<-MC` in cycle 16, `SprExp` in cycle 56 |
| every other                                | The byte is stored                                                                                                                                | Phase 2, section 17 and [#6]                      |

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
- For pixels, a write of cycle `c` can change pixels of the second half of `c`. The oracle has one call per cycle too:
  it draws in the first-phase part of each cycle function ("Phi1.2 Draw"), from a pair of register sets, where a write
  goes to `reg.current` and reaches `reg.delayed` at the end of the next function (virtualc64-vicii.md). A step that
  draws the pixels the cycle before left knows both values and needs no second call. Section 15 builds that shape: a
  step draws eight pixels that lie 12 behind its cycle's X coordinate, so every pixel a write of cycle `c` can change is
  drawn by the step of `c + 1` or later (D11). Phase 1 does not depend on it; phase 2's g-access does in one cycle,
  after a write that changes BMM or clears ECM, where it reads both values of the bit (section 14).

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
| `spriteMcBase` | 63 | The oracle's hard reset: `0x3F` on the 6569 (Q10 covers the other models) |
| `spriteExp` | `$ff` | The oracle's hard reset |
| The sprites' other fields | 0 | The oracle's hard reset; `busPhi2` is `$ff` from the end of the first step |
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
  ([vice-testprogs.md](../references/vice-testprogs.md)). The g-access of the step that finds the condition, the cycle
  that triggers a DMA delay, reads `$38ff` where every other idle g-access reads `$3fff`, as the readme of VICE's
  `VICII/vsp-tester` gives it for the 6569 and its program checks ([vice-testprogs.md](../references/vice-testprogs.md),
  "`VICII/vsp-tester`"); ECM's mask leaves that address as it is. The oracle and VICE read `$3fff` there (Q17).
- **Accesses:** the c-access at step 8 of cycles 15 to 54 of a bad line reads `VM13..VM10 VC9..VC0` into the video
  matrix line at VMLI, and `VicMemory.vicColor` at VC into the colour line. The g-access in display state reads
  `CB13 VC9..VC0 RC2..RC0` with BMM set and `CB13 CB12 CB11 D7..D0 RC2..RC0` without, where D is the video matrix
  line's byte at VMLI, with address lines 9 and 10 held low when ECM is set; "VC and VMLI are incremented after
  each g-access in display state" (Bauer 3.7). The byte of every g-access is `lastPhi1`.
- **The registers.** The g-access reads `$D018` as written (D3). It reads BMM as set when the written register or the
  delayed one of section 15 has it, as the oracle's `gAccessAddr65x` does on the 6569. In the step after a write that
  changes BMM, where the written mode's address is in the character ROM, by `VicMemory.isCharRom`, and the other mode's
  is not, it reads bits 8 to 13 of the first and the low eight bits of the second, `gAccessAddr65x`'s mixed address,
  which a comment of the oracle says was seen in VICE; ECM's mask, applied after, holds lines 9 and 10 low, which
  neither the test nor the low eight bits read (Q11). In display state it reads ECM the same way, set when the written
  or the delayed register has it, as VICE's reference screenshot of `VICII/split-tests/modesplit` shows in the step
  after a write that clears ECM, where the oracle's `gAccessAddr65x` and VICE's `vicii_fetch_graphics` read the written
  ECM alone (Q13; [vice-testprogs.md](../references/vice-testprogs.md),
  [vic-ii-models.md](../references/vic-ii-models.md)). The idle access reads the written ECM, as both emulators do.
- **Before the VIC-II holds the bus,** a c-access of a bad line made mid-line stores `$ff` in the video matrix line
  and the low four bits of RAM at the CPU's program counter, from `VicMemory.opcodeNibble`, in the colour line, as
  the oracle's `cAccess` and VICE's `vicii_fetch_matrix` do (Q7).

### 15. Phase 3: pixels

The stories of [#6] draw the five valid modes, and black in the three invalid ones, with the border closed. The shape is
the oracle's, read in [virtualc64-vicii.md](../references/virtualc64-vicii.md), "The drawing functions", and the rules
are Bauer's, 3.7.3 ([vic-ii-bauer.md](../references/vic-ii-bauer.md)).

- **The frame.** `Vic.frame` is a `Uint8Array` of palette indexes, `frameWidth` by `frameHeight` pixels, 504 by 312 on
  the 6569, laid out as [the whole design](emulator-design.md), section 4.2, gives it: the pixel of line `y`, cycle `n`
  and position `p` is byte `y * frameWidth + (n - 1) * 8 + p`, with `y` the line of the frame, `VIC_LINE`. The chip owns
  the array and writes it; the Worker's shell, in `packages/core/src/worker/`, copies it at the machine's frame stop
  into a slot of the video buffer or a buffer of its frame pool. It is no state: `flush()` writes none of it and a
  block that `adopt()` takes changes none of it, as section 4.5 of the whole design says of the frame buffers.
- **What a step draws.** The step of cycle `n` writes the eight bytes of cycle `n`, before its bus access, and they are
  the pixels at the X coordinates `8 * (n - 15)` to `8 * (n - 15) + 7`, modulo the line's width: the oracle's cycle
  function draws those in its part "Phi1.2 Draw". The lookup's `x` for cycle 16 is `$014`, so they lie 12 pixels behind
  the X coordinate the cycle starts at, the delay Bauer gives between an access and its display: "there is in fact a
  delay of 12 pixels" (3.6.3). Column `c` of a frame row is X coordinate `c - 112`, modulo the width: X 24, the left
  edge of the 40-column window (Bauer 3.4), is column 136, the first pixel of cycle 18.
- **The register pipeline** of section 11. `VIC_REGS_DELAYED` holds the registers one step behind `VIC_REGS`: `write()`
  sets `VIC_REGS_PENDING` for a register it stores, and the next step copies the registers at its end and clears it, as
  the oracle's `processDelayedActions` does with `reg.delayed = reg.current`. So the step after a write of cycle `c`
  draws with the value before the write in the delayed registers and the written value in the registers, and the
  oracle's `drawCanvasSlowPath` and `drawBorder` say which of its eight pixels take which: the border colour and
  background colour 0 show from the second pixel; a mode bit the write set in `$D011` shows from the fifth; XSCROLL is
  the delayed register's for all eight. A mode bit the write cleared in `$D011` shows from the seventh pixel, as in the
  oracle and in VICE's `draw_graphics8`, except BMM, which shows from the sixth, as VICE's reference screenshot of
  `VICII/split-tests/modesplit` shows after a write that clears BMM with ECM set (Q14). MCM in `$D016` reaches the
  colour's mode from the fifth pixel and the pairing of bits from the eighth, before that pixel's load, where a rising
  MCM also clears the multicolour flip-flop. A write that clears MCM while ECM is set does otherwise: its mode shows
  from the sixth pixel, and the bits keep their pairing through the eighth, so the step after is the first to shift one
  bit a pixel, as VICE's references of `VICII/videomode/videomode1.prg` and `videomode-z.prg` show (Q19).
- **The sequencer.** "The heart of the sequencer is an 8-bit shift register that is shifted by 1 bit for every pixel,
  and reloaded with new graphics data after each g-access. With XSCROLL from register $d016 the reloading can be delayed
  by 0-7 pixels" (Bauer 3.7.3). `VIC_G1` holds what the newest g-access read, the byte with the video matrix byte and
  the colour nibble at VMLI, and a bit `G_FRESH`; each step moves it to `VIC_G2` and clears the bit in `VIC_G1`, as the
  oracle's `gAccessResult`, a delay of two cycles, does. The step of cycle `n` therefore finds in `VIC_G2` the g-access
  of cycle `n - 2` with `G_FRESH` set, and loads it into `VIC_SR_DATA`, `VIC_SR_CHAR` and `VIC_SR_COLOR` at the pixel
  whose position equals XSCROLL. The g-accesses of cycles 16 to 55 load in cycles 18 to 57, the cycles the oracle's
  `sr.canLoad` allows. A g-access in idle state gives its byte with the video matrix byte and the colour nibble 0: "the
  video matrix data, normally read in the c-accesses, being all "0" bits" (Bauer 3.7.3.9).
- **The colours** are the oracle's `drawCanvasPixel` (virtualc64-vicii.md, "The drawing functions") and Bauer's 3.7.3.1
  to 3.7.3.8. The mode is ECM and BMM of `$D011` with MCM of `$D016`, and the colour nibble's bit 3 is the MC flag.
  Standard text mode: a "1" bit is the colour nibble and a "0" bit is `$D021` (3.7.3.1). Multicolour text mode: with the
  MC flag clear, as standard text, the nibble's colours being 0 to 7; with it set, the pairs "00", "01" and "10" are
  `$D021`, `$D022` and `$D023`, and "11" is the nibble's bits 0 to 2 (3.7.3.2). Standard bitmap mode: a "1" bit is the
  video matrix byte's bits 4 to 7 and a "0" bit its bits 0 to 3 (3.7.3.3). Multicolour bitmap mode: "00" is `$D021`,
  "01" the video matrix byte's bits 4 to 7, "10" its bits 0 to 3 and "11" the colour nibble (3.7.3.4). ECM text mode: a
  "1" bit is the colour nibble and a "0" bit the one of `$D021` to `$D024` that the video matrix byte's bits 6 and 7
  pick (3.7.3.5); the g-access holds address lines 9 and 10 low (section 14). The three invalid modes are black, "Of the
  eight possible bit combinations, three are "invalid" and generate the same output: the color black" (3.7.3), and keep
  their graphics data as the bullet "The invalid modes" says. YSCROLL moves the display through the bad line condition
  of section 8 and needs nothing of the sequencer.
- **Multicolour pixels.** Where MCM is set and BMM or the MC flag is, two bits of the shift register make one pixel
  twice as wide (Bauer 3.7.3.2, 3.7.3.4). `VIC_SR_MC_FLOP`, set by each load and toggled after each pixel, takes two new
  bits where it is set; the pixel after holds them. `VIC_SR_COLOR_BITS` holds the bits of the pixel drawn last, so a
  pair that starts in a cycle's eighth pixel ends in the next cycle's first, as the oracle's `sr.colorbits` does. The
  colour index is `((mode | mcFlag) >> 1) | bits`, the oracle's switch, with the mode bits ECM `$40`, BMM `$20` and MCM
  `$10`. A pixel that holds a pair taken in a mode of two bits a pixel, where the colour's mode has become one of one
  bit a pixel, as from the fifth pixel after a write that clears MCM, shows the pair's high bit: VICE's table `colors`
  reads it so, and its reference screenshot of `VICII/split-tests/modesplit` shows it, where the oracle's switch takes
  the low bit ([vic-ii-models.md](../references/vic-ii-models.md), "The graphics pipeline at VICE's tag 3.10.0").
  `test/vic/vic-pixels.test.ts` tests it in multicolour bitmap and multicolour text mode. The oracle's frame differs
  from the core's in such a pixel, so no start state the oracle compares holds one: `c64-vic-mcm-split` writes `$D016`
  in every cycle of a line with XSCROLL even, so each load sets the flip-flop at an even pixel and the fifth pixel takes
  a new pair ([emulator-design.md](emulator-design.md), section 11.4).
- **ECM and XSCROLL.** The video matrix byte that picks the background colour in ECM text mode is the one loaded last,
  so with XSCROLL above 0 the pixels left of a line's first load take the colour that the line before's last character
  picked, as the oracle's do.
- **The invalid modes.** ECM with MCM, ECM with BMM, and all three bits draw black, yet "the graphics data sequencer
  internally generates valid graphics data that can trigger sprite collisions even in this mode" (Bauer 3.7.3.6), and
  the two invalid bitmap modes' pixels "can still be read out with the sprite collision trick" (3.7.3.7, 3.7.3.8). Their
  g-access reads ECM text mode's address or the bitmap's, with address lines 9 and 10 low (section 14). The drawing
  shifts their graphics data as the mode without ECM does: invalid text mode as multicolour text mode, two bits a pixel
  where the MC flag is set and one elsewhere; invalid bitmap mode 1 as standard bitmap mode, one bit a pixel; invalid
  bitmap mode 2 as multicolour bitmap mode, two bits a pixel. So each pixel has that mode's colour bits, and
  `VIC_SR_COLOR_BITS` carries a cycle's last ones into the next cycle; only the colour is black, the `default` of the
  oracle's switch. A pixel is foreground where its colour bits have bit 1 set in a mode that takes two bits a pixel, and
  where they are 1 in any other, as the oracle's `drawCanvasPixel` decides it (virtualc64-vicii.md, "One pixel") and
  Bauer's tables give it: "0" background and "1" foreground, and with two bits "00" and "01" background and "10" and
  "11" foreground (3.7.3.6 to 3.7.3.8). The sprites' priority and collisions take that foreground from each pixel's
  colour bits: "by setting the sprites to appear behind the foreground graphics, the foreground graphics will actually
  become visible as black pixels overlaying the sprite image" (3.8.2).
- **The border unit.** The main and the vertical flip-flop and the vertical one's set condition of Bauer 3.9 are three
  bits of the byte `VIC_BORDER`. `checkBorder()` ports `checkVerticalFrameFF`, `checkFrameFlipflopsLeft`,
  `checkFrameFlipflopsRight`, `setVerticalFrameFF` and `setMainFrameFF` of VICII.cpp. It runs in the frame logic, before
  the draw, in a cycle with a border mark, in cycle 1 and on the lines 51, 55, 247 and 251, the only places where
  anything changes. On the line of the upper comparison (51 with RSEL, 55 without) a set DEN clears the vertical
  flip-flop at once; on the line of the lower one (251, or 247) the set condition is set, and it sets the vertical
  flip-flop in the first cycle of the next line, or in the last cycle of its own. The left comparison (cycle 17 with
  CSEL, 18 without) clears the main flip-flop unless the vertical one or the set condition is set; the right one (cycle
  56 without CSEL, 57 with) sets it. A flip-flop changes only when its new value differs from the one the cycle began
  with, the oracle's `delayed` one. So a write that clears RSEL before the lower comparison and sets it after keeps the
  vertical flip-flop clear, and the display shows the idle state's graphics in the lower and upper border, and the same
  for CSEL in the side borders.
- **What the border shows.** In the cycles 14 to 61 a step draws the canvas, then overlays the border colour where the
  main flip-flop, as the cycle began, is set: the first pixel in the colour of `$D020` one step behind and the rest in
  the current one. In cycle 18 a cleared flip-flop leaves the last pixel to the canvas, the cut of 38 columns, and in
  cycle 56 a set one takes the last pixel for the border. The other cycles show the border colour, which the presenter
  crops. The sequencer loads only while the vertical flip-flop is clear, and its shift register and the colour bits stay
  empty under the main flip-flop, where the multicolour flip-flop keeps its state. FLI and VSP follow from the bad line
  condition of section 8, which `$D011` changes mid-line: the only code of their own is the address of the idle g-access
  in the step that finds the condition (section 14, Q17), and the unit tests of `test/vic/vic-border.test.ts` draw both.
- **One character at a time.** A step of the blanking, or of a closed border with the shift register empty and nothing
  to load, writes its eight pixels in `cycle()` itself, as two 32-bit words of the border colour, without a call to
  `draw()`. A step with XSCROLL 0, no write pending, one of the five valid modes and either a load or an empty shift
  register draws its eight pixels from the loaded byte, as two 32-bit words in a mode of two colours and pair by pair in
  a multicolour one, as the oracle's `drawCanvasFastPath` does; every other step, the invalid modes' included, runs the
  loop of eight pixels. The fast path and the loop give the same pixels and the same fields, and the unit tests of both
  compare whole lines.
- **Golden frames.** `test/vic/golden/` holds whole frames as text, a header line `#ncode-c64-frame <width> <height>`
  and one line per raster line of runs `<index>*<count>`, the index one hexadecimal digit. A test compares a frame with
  its file through vitest's `toMatchFileSnapshot`, which writes a file that is missing and, where `CI` is set, fails
  instead. A golden frame proves that the frame is unchanged; that it is right is a second test's, which draws the
  screen's memory by the mode's rule and compares the window.
- **What the sprites build on this:** `draw()` returns the step's pixels the border leaves open and the foreground's
  among them, read from the colour bits, in the invalid modes too; section 18 draws the sprites over them, also in the
  opened border, and finds the collisions that set `$D01E` and `$D01F`.

### 16. The light pen

The light pen is the oracle's, read in [virtualc64-vicii.md](../references/virtualc64-vicii.md), "The light pen", and
Bauer's 3.11 ([vic-ii-bauer.md](../references/vic-ii-bauer.md), "3.10 DEN, 3.11 Light pen, 3.12 IRQ, 3.13 refresh").

- **The input.** LP is low while any of its sources pulls it. `VIC_LP_LINES` holds a bit for each: `LP_CIA1` for bit 4
  of CIA 1's port B, which `Cia1` sets through `setLp` each time it computes port B, as the oracle's `CIA1::updatePB`
  does, the keyboard and joystick lines included; and `LP_PEN` for the input block's light pen. `setLp(source, low)`
  sets `VIC_LP_EDGE` where LP falls: where the first source pulls it.
- **The latch.** The step after the edge's cycle latches it at its end, as the oracle's `processDelayedActions` does,
  unless `VIC_LP_TRIGGERED` is set or the line is the frame's last, 311, and the cycle not its first: LPX is the
  lookup's X coordinate of the step's cycle shifted right by one, LPY the raster's low eight bits, and the latch sets
  ILP in `$D019` and `VIC_LP_TRIGGERED`. A write of PB4 in cycle 20 latches in cycle 21, whose X coordinate is `$03c`,
  so LPX is `$1e`, Bauer's example.
- **The frame's start.** The step of cycle 1 of line 0 clears `VIC_LP_TRIGGERED`: "The trigger is not released until the
  start of the next frame" (Bauer 3.11). The step of cycle 2 of line 0 latches LPX 209 and LPY 0, `LPX_FRAME_START` and
  `LPY_FRAME_START`, and sets ILP where LP is low, as the oracle's `checkForLightpenIrqAtStartOfFrame` does, so LP held
  low triggers once a frame with no new edge.
- **The interrupt.** ILP pulls the IRQ line in the step that sets it where `$D01A` enables it, as a raster interrupt
  does and as Bauer 3.12 says of every latch bit. The oracle sets the bit from an edge but loses its update of the line
  (Q8); the trace's `irqs` shows the bit either way.
- **The pen.** The machine's scheduler slot `LIGHT_PEN`, `SLOT_LIGHT_PEN`, pulls `LP_PEN` low for one step where the
  input block's `I_PEN` ([the whole design](emulator-design.md), section 4.3) names a pixel of the frame, X its column
  and Y its line: the step that draws that pixel, of cycle `floor(X / 8) + 1` in line Y (section 15), which latches the
  edge, once a frame. `cyclesUntil(line, cycle)` gives the cycles from the step about to run to that step. A latch of
  the input block aims the pulse again; a pen that is not active, or that names no pixel of the frame, pulls nothing.
- **Registers.** `$D013` reads `VIC_LP_X` and `$D014` reads `VIC_LP_Y`; a write to either is ignored (section 10).

### 17. The sprites' DMA and bus accesses

The rules are Bauer's, 3.8 ([vic-ii-bauer.md](../references/vic-ii-bauer.md)), and the shape is the oracle's
([virtualc64-vicii.md](../references/virtualc64-vicii.md), "The sprites"). A sprite's pixels, priority and collisions
are section 18's: this section ends at the bytes they are drawn from. Each sprite has MC and MCBASE, 6 bits each, the
byte of its p-access and the three bytes of its s-accesses; `spriteDma`, `spriteDisplay`, the Y expansion flip-flops
`spriteExp` and `spriteCrunch` hold one bit per sprite. The marks run in the step of their cycle (section 5):

| Mark | Cycle | The step |
| --- | --- | --- |
| `SprCrunch` | 15 | Clears `spriteCrunch`, which a write of `$D017` sets (section 10), so only a write of this cycle reaches the next step (rule 7a) |
| `MCBASE<-MC` | 16 | A sprite whose flip-flop is set takes MC into MCBASE; with its bit of `spriteCrunch` set, MCBASE's bits 5, 3 and 1 are those MC and MCBASE both have, and its bits 4, 2 and 0 those either has. Its DMA ends where MCBASE is 63 (rule 7) |
| `SprDma` | 55, 56 | The DMA of an enabled sprite whose Y is the low eight bits of the raster counter turns on, with MCBASE 0 and its flip-flop set (rule 2) |
| `SprExp` | 56 | After `SprDma`: each flip-flop whose bit of `$D017` is set is inverted (rule 3). The step sees `$D017` as the writes up to cycle 55 left it (Q6) |
| `SprDisp` | 58 | MC takes MCBASE for every sprite; the display turns on for an enabled sprite whose Y matches, and off for a sprite whose DMA is off (rule 4) |

- **The accesses.** The p-access reads the pointer in the first phase (section 9). The first data byte is read in the
  second phase of that cycle, the second in the first phase of the next and the third in its second phase, each at
  `pointer << 6 | MC`, and each counts MC modulo 64. A sprite whose DMA is off reads `$3fff` as its second byte and
  nothing else.
- **The second phase.** `cycle()` makes a sprite's first or third access as it begins, before the counters: the CPU's
  access of that cycle is done, and the oracle makes both at the start of its next cycle's function. A byte that is not
  read is `busPhi2`, the data bus's: `$ff`, or the byte of the CPU's access to a register of the VIC-II in that cycle.
- **The first byte** is read only where the VIC-II holds the bus, `holdsBus` as the step of its cycle left it (D6); MC
  counts either way. So it is not read for sprite 0 where its DMA starts in cycle 56, its p-access being the third cycle
  of BA low; the oracle reads it there (Q15).
- **The collision registers.** Section 18 sets `spriteCollision` and `dataCollision`. A read sets the register's bit of
  `collisionClear`, and the end of the next step clears the register: the oracle's delayed action. With the clear of
  `$D01E` that step sets a third bit of `collisionClear`, the hold of section 18, which the end of the step after it
  clears. `flush()` and `adopt()` carry the three bits in the byte the two had, so the block's layout and version stay.
- **Idle sprites.** While no sprite is enabled, has its DMA on or is displayed, the steps of `MCBASE<-MC`, `SprDma` and
  `SprDisp` change nothing, and while no sprite's DMA is on, no second-phase access is made. The oracle does both
  always, so the MC and MCBASE of a sprite whose DMA has not started can differ from the oracle's: MCBASE is 63 from
  power-on where the oracle's is 0 after the first line. Nothing shows the difference: a DMA start zeroes MCBASE, cycle
  58 loads MC from it, and a sprite's p-access follows its DMA start. It keeps the step short on a screen without
  sprites, the benchmark's workload. The bytes of a sprite whose DMA is off are section 18's.

### 18. The sprites' pixels and collisions

The rules are Bauer's, 3.8.1 and 3.8.2, and the shape is the slow path of the oracle's `VICIISprites.cpp`
([virtualc64-vicii.md](../references/virtualc64-vicii.md), "The sprites"). After a step's canvas and border,
`drawSprites()` draws the sprites' eight pixels and finds their collisions; `cycle()` calls it only while a sprite has
its DMA on, is displayed, was displayed a step ago or still shifts.

- **The shift register.** `spriteSr` holds a sprite's 24 bits of data in a 32-bit word and `spriteColorBits` the colour
  bits of its last pixel; `spriteSrActive`, `spriteXFlop` and `spriteMcFlop` hold a bit per sprite. The word takes the
  sprite's three bytes at the fifth pixel of the step after its last data cycle.
- **Start.** A displayed sprite whose register is not active starts it, with both flip-flops set, at the pixel whose X
  coordinate is the sprite's nine bits of X as the step before left them. In the first four pixels of the step after
  `SprDisp` the display is `spriteDisplayDelayed`, the one before that mark.
- **Shift.** An active register shifts at each pixel where its X flip-flop is set: at every pixel, or at every second
  one with X expansion. A shift takes bit 23 as the colour bits "10" or "00", and with multicolour the bits 23 and 22
  where the multicolour flip-flop is set, which toggles at each shift.
- **Stop.** The register is inactive once the word and the colour bits are 0, 32 shifts after its start for a row whose
  last bit is set, and from the third pixel of the step after its sprite's last data cycle.
- **Freeze.** A register neither starts nor shifts in the last five pixels of the step after its sprite's first data
  cycle and in the first seven of the step after its last; the lookup entry of the cycle before names both. Its colour
  bits still show there, both bits of a multicolour pair: a sprite whose pixels reach its own data cycles shows the pair
  it took last until its register stops. The oracle and VICE's x64sc, run at its pin as a 6569 and as an 8565
  ([ADR-1041](../decisions/1041-vices-x64sc-shows-both-bits-of-a-frozen-sprites-pair-as-a-6569-and-as-an-8565.md)), draw
  it so, and the 6569R3 of the readme of `VICII/spritefetchbug` shows the pair in multicolour; VICE's reference of
  `test-136-2a.prg` shows the pair's first bit alone in those pixels, as the readme says a C64C does, and
  [ADR-1039](../decisions/1039-the-6569-shows-both-bits-of-a-frozen-sprites-multicolour-pair.md) corrects it there (Q20;
  [vice-testprogs.md](../references/vice-testprogs.md), "`VICII/spritefetchbug`").
- **Register writes.** A step's first pixel takes the sprites' colours as the step before left them; X expansion and the
  priority change from the seventh pixel, and the multicolour bit at the eighth, where a changed bit clears its sprite's
  multicolour flip-flop.
- **Depth.** A pixel belongs to the lowest sprite whose colour bits are not 0 there. It reaches the frame where the
  border leaves the pixel open and either the pixel is not foreground or the sprite's bit of `$D01B` is clear, so the
  foreground also hides a higher sprite in front of it where a lower one is behind. The foreground is a set bit of the
  graphics, or a pair whose high bit is set (section 15). The colour is `$D025` for the bits "01", the sprite's own for
  "10" and `$D026` for "11".
- **Collisions.** A pixel where two or more sprites have colour bits sets their bits in `$D01E`, under the border too. A
  foreground pixel the border leaves open sets in `$D01F` the bit of every sprite with colour bits there, whatever its
  priority. Each sets its bit of `$D019`, IMMC or IMBC, only where its register was 0, and the interrupt pulls IRQ as a
  raster interrupt does (section 7).
- **The hold of `$D01E`.** In the step after the one that clears `$D01E`, two sprites that meet in the first four pixels
  set no bit of it and no IMMC; from the fifth pixel they do. So where the step of a read's cycle draws up to X
  coordinate `x`, the read returns the meetings up to `x` and the next read those from `x + 13`.
  `VICII/spritevssprite/spritevssprite.prg` measures it: it reads `$D01E` in cycles 23 and 27 of a line, whose steps
  draw up to X 71 and 103, and expects the second read to show two sprites that meet at X 84 to 103 and none that meet
  at X 80 to 83 ([vice-testprogs.md](../references/vice-testprogs.md), "`VICII/spritevssprite`"). The oracle and VICE's
  source set the bits from X 80, and the program overrules them (D13). `test/vice/open-roms-spritevssprite.test.ts` runs
  the program on the Open ROMs on every push, and `test/vice/vicii.txt` expects its pass on Commodore's ROMs in CI's ROM
  tests. `$D01F` keeps the oracle's clear (Q18).
- **The frame's window.** No pixel is open or foreground outside cycles 14 to 61 of the lines 16 to 299: no sprite shows
  or meets the foreground there, and two sprites still meet (Q16).
- **A sprite whose DMA is off.** Its p-access and the idle access after it are made in every line, so its pointer and
  second byte are always kept, and its first and third bytes are the data bus's of their cycles: `$ff`, or the byte of
  the CPU's access to a register of the VIC-II. A displayed sprite shows them in its first line where its X comes before
  its data cycles. While `drawSprites()` does not run, the step that turns a DMA on loads every register from its
  sprite's bytes.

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

The sprites' shift registers, colour bits and flip-flops are in the block at version 6 with the rest of the sprites'
state, and section 18 drives them.

### D11. A step draws the eight pixels 12 behind its cycle

Options: draw the pixels at the X coordinates of the step's own cycle, which a write of the same cycle can still change,
so the chip needs a second call after the CPU's access or must redraw; draw the pixels the oracle's cycle function
draws.

Chosen: the oracle's. Those pixels lie 12 behind the cycle's X coordinate, the delay Bauer gives, so nothing after the
step can change them, one call per cycle stands (D2), and each rule of the oracle's drawing functions ports as it is
written. The cost is that the frame's columns are neither the chip's X coordinates nor a cycle's own pixels: column `c`
is X coordinate `c - 112`, which section 15 and the presenter's rectangle carry.

### D12. The border unit is the oracle's, in one byte

Options: the flip-flops of Bauer 3.9 as rules of the specification, with the vertical comparison in cycle 63; the
oracle's functions, which compare in every cycle and change a flip-flop only against its `delayed` value.

Chosen: the oracle's. It is the reference of the comparison in scope `c64`, and VICE's `VICII/border` programs, which
`test/vice/vicii.txt` runs and which decide between them where they differ, give the verdict (Q12). The three bits share
the block's byte 255.

### D13. `$D01E` stays clear four pixels longer than the oracle's clear

Options: the oracle's delayed action for both collision registers, which fails `VICII/spritevssprite/spritevssprite.prg`
in 76 of its 800 cells; a hold of four pixels after the clear of `$D01E` alone; the same hold for `$D01F` too.

Chosen: the hold for `$D01E` alone. The program's table fixes both ends of what its second read shows, X 84 to 103 for
reads in cycles 23 and 27, and only a clear that lasts four pixels longer gives both. A VICE test program overrules the
oracle ([ADR-1014](../decisions/1014-virtualc64-is-the-reference-oracle-and-vice-test-programs-overrule-it.md)), and
`tools/oracle/skips.json` masks the lines of `c64-vic-sprite-pixels` that differ, with the program as their evidence. No
VICE program measures a second read of `$D01F` after its clear, so it keeps the oracle's (Q18). The table is the only
evidence: VICE's source clears the register as the oracle does, x64sc at its pin fails the program as an 8565 and as a
6569 in the 76 cells of the oracle's clear, and the readme does not say where the table comes from
([vice-testprogs.md](../references/vice-testprogs.md), "`VICII/spritevssprite`").

## Open Questions

Each is a fact the sources leave open or disagree on. The design's choice is in the section named; "settled by" is the
test or comparison that confirms or overturns it. VICE's test programs are named by their folder in
[vice-testprogs.md](../references/vice-testprogs.md).

| Q   | Question                                                                                                                                                                                                                                           | Choice                                                                   | Settled by                                                                                                                             |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Whether the IRQ line follows a write to `$D019` or `$D01A` in the write's cycle, as in VICE, or one step later, as in the oracle; and the cycle the CPU first sees a raster interrupt. It is the VIC-II's side of Q5 of [the CPU's design](cpu.md) | One step later (section 7)                                               | Settled for the oracle: equal to its trace in `c64-vic-raster-irq`, where IRST is latched, enabled by `$D01A` and acknowledged with `INC $D019`. VICE's verdict is two programs', each expected to pass on Commodore's ROMs, where CI's ROM tests give it. `test/vice/vicii.txt` expects `VICII/rasterirq/rasterirq_hold.prg` to show its reference screenshot, and it ended so in CI's ROM tests on 2026-12-14, in attempts 1 and 2 of [run 49194339739](https://github.com/NCodeGroup/c64/actions/runs/49194339739) ([vice-testprogs.md](../references/vice-testprogs.md), "The VIC-II programs"). `test/vice/programs.txt` expects the 19 lines of `interrupts/irqdma`, which sync to a raster interrupt and time a CIA's IRQ or NMI under sprite DMA, to write `$00`; all 19 wrote it on 2026-12-14 in the planning run on the Open ROMs as they are and in CI's ROM tests on Commodore's ROMs, in [run 49416810783](https://github.com/NCodeGroup/c64/actions/runs/49416810783) ([vice-testprogs.md](../references/vice-testprogs.md), "The CPU, CIA and interrupt programs") |
| Q2  | DEN written in the last cycle of line `$30`, and DEN cleared again within the line                                                                                                                                                                 | The oracle's latch (section 8); VICE agrees on both                      | `test/vice/vicii.txt` expects the 21 programs of `VICII/dentest` to show their reference screenshots on Commodore's ROMs, and all 21 showed them on 2026-12-14 in CI's ROM tests, in attempts 1 and 2 of [run 49194339739](https://github.com/NCodeGroup/c64/actions/runs/49194339739) on commit `66c16258996a4248032b303a68621ba3075e7ecb`, and in the planning run on the Open ROMs, patched and compared as [vice-testprogs.md](../references/vice-testprogs.md), "The VIC-II programs", records                                                                                                        |
| Q3  | A write in cycle 63 of line 311 with the compare value 312: the oracle sets the latch                                                                                                                                                              | The oracle's: the latch is set (section 7)                               | Settled for the oracle: `c64-vic-compare-312`. The 6569's counter ends at 311 (Bauer 3.4); no VICE test program was checked for a write in that cycle |
| Q4  | What the reset line does to the VIC-II                                                                                                                                                                                                             | Nothing (section 12)                                                     | Settled for the oracle: `c64-reset` compares across a reset, and the raster counter, the line cycle and `$D019` run on in both; `c64-reset-irq` and `c64-reset-ba` reset where the VIC-II asserts its interrupt and pulls BA |
| Q5  | The line and cycle of the VIC-II at the trace's cycle 0                                                                                                                                                                                            | Cycle 1 of line 0 in cycle 0, the read of `$FFFC` (section 12)           | Settled: the oracle's offset, set and recorded in [the CPU's design](cpu.md), D8; every comparison of scope `c64` holds it |
| Q6  | Whether the `SprExp` test of cycle 56 sees a write to `$D017` of the same cycle: Bauer says "in the second phase of cycle 56"                                                                                                                      | Settled for the oracle: a step mark. Its `cycle56` toggles the flip-flop from the written `$D017` before the CPU's access of that cycle, so a write of cycle 56 is not seen ([virtualc64-vicii.md](../references/virtualc64-vicii.md)) | Settled for the oracle by `c64-vic-sprite-dma`, which writes `$D017` in cycle 56. `test/vice/vicii.txt` expects `d017-54.prg` and `d017-57.prg` of `VICII/spritedma` to show their reference screenshots on Commodore's ROMs, and both showed them on 2026-12-14 in CI's ROM tests, in attempts 1 and 2 of [run 49194339739](https://github.com/NCodeGroup/c64/actions/runs/49194339739) on commit `66c16258996a4248032b303a68621ba3075e7ecb`, and in the planning run on the Open ROMs as they are ([vice-testprogs.md](../references/vice-testprogs.md), "The VIC-II programs") |
| Q7  | The nibble a c-access reads before the VIC-II holds the bus: Bauer's "the lower 4 bits of the opcode after the access to $d011", which both emulators take from RAM at the program counter                                                         | The oracle's (section 14)                                                | `test/vice/vicii.txt` expects `bitmap.prg` and `main2.prg` to `main4.prg` of `VICII/colorfetchbug` to show their reference screenshots on Commodore's ROMs, and all four showed them on 2026-12-15 in CI's ROM tests, in [run 49439079680](https://github.com/NCodeGroup/c64/actions/runs/49439079680) on commit `1d0ecd2b5927353466950f82b7fcdf58b7ef92bb`; it expects `main.prg` to show its reference as [ADR-1037](../decisions/1037-a-measurement-of-the-6569-corrects-a-vice-reference-screenshot.md) corrects it in the 7 pixels of Q17, and it did in that run too. Its readme says a real C64 shows colour RAM's colours on lines whose bad line starts after cycle 14 ([vice-testprogs.md](../references/vice-testprogs.md))                                                            |
| Q8  | The light pen: whether ILP pulls the IRQ line when an edge latches it. The oracle sets ILP inside `processDelayedActions`, after that function's update of the line, and the update it asks for is cleared ([virtualc64-vicii.md](../references/virtualc64-vicii.md), "The light pen") | ILP pulls the line in the step that latches it (section 16), as Bauer 3.12 says of every latch bit | The latch is settled for the oracle by `c64-vic-lightpen`, with the interrupt disabled, and for VICE by `test/vice/vicii.txt`, which expects `VICII/lp-trigger/test1.prg` to show its reference screenshot and `VICII/lp-trigger/test2.prg`, `VICII/lplatency/lplatency.prg` and `VICII/split-tests/lightpen/lightpen.prg` to write `$00` on Commodore's ROMs, and all four did on 2026-12-14 in CI's ROM tests, in attempts 1 and 2 of [run 49194339739](https://github.com/NCodeGroup/c64/actions/runs/49194339739) on commit `66c16258996a4248032b303a68621ba3075e7ecb`, and in the planning run on the patched Open ROMs. None of them enables the light pen's interrupt ([vice-testprogs.md](../references/vice-testprogs.md), "The VIC-II programs"), so whether ILP pulls the line is in no VICE program read |
| Q9  | Whether an open-bus read in the oracle returns its `dataBusPhi1`                                                                                                                                                                                   | `lastPhi1` (section 9)                                                   | Settled: the oracle's `Memory.cpp` reads it ([virtualc64-memory.md](../references/virtualc64-memory.md))                               |
| Q10 | The 8565's and the NTSC chips' differences: the counter's reset line, the tables' sprite cycles                                                                                                                                                    | The 6569 only                                                            | E5 ([the lookups' README](../lookups/README.md))                                                                                       |
| Q11 | Whether the g-access in the cycle after a write that changes BMM reads the written BMM: the oracle's `gAccessAddr65x` reads the written and the delayed BMM together there, and mixes the two addresses when the new one is in the character ROM | BMM is set when the written or the delayed register has it, and the address is mixed where the written mode's is in the character ROM and the other's is not (section 14) | Settled for the oracle: `c64-vic-bmm-charrom`, whose CPU fetches its opcode from the open bus in the step after a write that sets BMM onto the character ROM and reads the mixed address's byte. Settled for VICE by `VICII/split-tests/modesplit`: the core's screen on the Open ROMs matched its reference, the character generator's pixels left out, in the local run of 2026-12-13 ([vice-testprogs.md](../references/vice-testprogs.md)), and its line of `test/vice/vicii.txt` compares the whole screen with VICE's reference on Commodore's ROMs in CI's ROM tests; the reference's 48 rows of cells read the mixed address after a write that clears BMM onto the character ROM ([vice-testprogs.md](../references/vice-testprogs.md)) |
| Q12 | The border flip-flops' power-on values, which the oracle's reset code does not set, and whether Bauer's vertical check in cycle 63 or the oracle's check in every cycle is the chip's | All three bits are clear; the oracle's check | The first frame, for the power-on values. The vertical check: `test/vice/vicii.txt` expects the 19 programs of `VICII/border` to show their reference screenshots on Commodore's ROMs, and all 19 showed them on 2026-12-14 in CI's ROM tests, in attempts 1 and 2 of [run 49194339739](https://github.com/NCodeGroup/c64/actions/runs/49194339739) on commit `66c16258996a4248032b303a68621ba3075e7ecb`; 18 showed them in the planning run on the patched Open ROMs, and `border-mcbm.prg`, which shows what the boot leaves in RAM, got no verdict there ([vice-testprogs.md](../references/vice-testprogs.md), "The VIC-II programs") |
| Q13 | Whether the g-access in the step after a write that clears ECM reads with ECM's mask: the oracle's `gAccessAddr65x` and VICE's `vicii_fetch_graphics` read the written ECM alone, and VICE's reference screenshot of `VICII/split-tests/modesplit` shows the bitmap's address read with lines 9 and 10 low after a write of `$3B` over `$5B` ([vice-testprogs.md](../references/vice-testprogs.md)) | In display state ECM is set when the written or the delayed register has it; the idle access reads the written ECM (section 14) | Settled for VICE by `VICII/split-tests/modesplit`: the core matched its reference on the Open ROMs, the character generator's pixels left out, in the local run of 2026-12-13 ([vice-testprogs.md](../references/vice-testprogs.md)), and its line of `test/vice/vicii.txt` compares it on Commodore's ROMs in CI's ROM tests. The oracle's trace would differ from the core's where the CPU reads the open bus in that step, which no start state does. The capture of a 6569R5 shows the core's pixels after such a write in `VICII/videomode/videomode-v.prg`, `videomode-x.prg` and `videomode-z.prg`, and the capture of a 6569R1 the references' in the first and the last, so [ADR-1038](../decisions/1038-the-captured-6569r5-decides-where-6569s-differ-and-corrects-a-drawn-reference.md) corrects the three references there. The three programs of `VICII/vicii_timing` have no capture; their 32 pixels of the g-access after a write that clears ECM take the same correction by analogy, which [ADR-1040](../decisions/1040-the-references-of-vicii-timing-are-corrected-where-the-core-keeps-the-6569r5s-and-the-oracles-pixels.md) records ([vice-vicii-captures.md](../references/vice-vicii-captures.md)) |
| Q14 | The pixel from which a write that clears BMM shows: the oracle's `drawCanvasSlowPath` and VICE's `draw_graphics8` clear every mode bit of `$D011` from the seventh pixel, while VICE's reference screenshot of `VICII/split-tests/modesplit` shows ECM text mode from the sixth after a write of `$5B` over `$7B`, and keeps the sixth pixel black after a write of `$3B` over `$5B` with MCM set ([vice-testprogs.md](../references/vice-testprogs.md)) | BMM from the sixth pixel, ECM from the seventh (section 15) | Settled for VICE with ECM set by `VICII/split-tests/modesplit`: the core matched its reference on the Open ROMs, the character generator's pixels left out, in the local run of 2026-12-13 ([vice-testprogs.md](../references/vice-testprogs.md)), and its line of `test/vice/vicii.txt` compares it on Commodore's ROMs in CI's ROM tests. With ECM clear, the references of `VICII/videomode` disagree: `videomode-y.prg`'s shows the sixth pixel, and those of `videomode2.prg`, `videomode-v.prg`, `videomode-w.prg` and `videomode-x.prg` the seventh. The captures of a 6569R1 and a 6569R5 show the sixth in `videomode2.prg` and `videomode-w.prg`, the 6569R5's in `videomode-x.prg`, and neither decides `videomode-v.prg`'s, so [ADR-1038](../decisions/1038-the-captured-6569r5-decides-where-6569s-differ-and-corrects-a-drawn-reference.md) corrects the four. The 7 pixels of the three programs of `VICII/vicii_timing` after a write that clears BMM, which have no capture, take the same correction by analogy, which [ADR-1040](../decisions/1040-the-references-of-vicii-timing-are-corrected-where-the-core-keeps-the-6569r5s-and-the-oracles-pixels.md) records ([vice-vicii-captures.md](../references/vice-vicii-captures.md)) |
| Q15 | Whether a sprite's first byte is read in the third cycle of BA low, as the oracle's `sAccess1` reads it ([virtualc64-vicii.md](../references/virtualc64-vicii.md), "The sprites") | From the fourth, where `holdsBus` is true (section 17; D6). The two differ for sprite 0 alone, where its DMA starts in cycle 56 | The byte shows in the sprite's pixels and collisions (section 18), but no start state starts sprite 0's DMA in cycle 56. `test/vice/vicii.txt` lists 60 lines of `VICII/sprite*`: it expects 59 to pass or show their references on Commodore's ROMs, and `VICII/spritefetchbug/test-136-2a.prg` to show its reference as [ADR-1039](../decisions/1039-the-6569-shows-both-bits-of-a-frozen-sprites-multicolour-pair.md) corrects it (Q20). In the planning runs of 2026-12-14 on the patched Open ROMs, the 59 matched. None of the 60 is read for sprite 0's DMA in cycle 56 |
| Q16 | Whether a sprite meets the foreground, for `$D01F`, in a line of the vertical blanking or outside cycles 14 to 61, where the oracle draws no canvas | It does not, and two sprites still meet there, for `$D01E` (section 18) | The 12 programs, the 11 of `VICII/spritecollisions` and `VICII/spritecollclear/bug2135.prg`, are expected to write `$00` on Commodore's ROMs (`test/vice/vicii.txt`), and wrote it on 2026-12-14 in CI's ROM tests, in attempts 1 and 2 of [run 49194339739](https://github.com/NCodeGroup/c64/actions/runs/49194339739) on commit `66c16258996a4248032b303a68621ba3075e7ecb`, and in the planning run on the patched Open ROMs; none of them is read for a meeting in those lines. `VICII/spritevssprite/spritevssprite.prg`, two sprites at the same place, is read for the hold of `$D01E` (section 18; D13), not for a meeting in those lines |
| Q17 | The address of the idle g-access in the step that finds a bad line condition in idle state, the cycle that triggers a DMA delay: the oracle's `gAccess` and VICE's `vicii_fetch_idle_gfx` read `$3fff` there, as in every idle access, and so does VICE's x64sc, run at its pin as an 8565 and as a 6569, which fails `VICII/vsp-tester/vsp-tester.prg` with it; the readme of VICE's `VICII/vsp-tester` gives `$38ff` for the 6569s it was measured on ([vice-testprogs.md](../references/vice-testprogs.md), "`VICII/vsp-tester`") | `$38ff`, in each of the cycles 16 to 55 and with ECM set too, whose mask leaves it; the `i` accesses and a sprite's second byte without DMA keep `$3fff` (sections 9 and 14) | Settled for the 6569 by `VICII/vsp-tester/vsp-tester.prg`, which reads the address through `$D01F` and writes `$00` for it: `test/vice/open-roms-vsp-tester.test.ts` runs it on the Open ROMs on every push, and `test/vice/vicii.txt` expects its pass on Commodore's ROMs in CI's ROM tests. Its readme measured one trigger, a write in its cycle 53 with ECM clear: that a trigger in another cycle, or with ECM set, reads the same address is this design's reading of the readme's general sentence, which no program read checks. The oracle's frame would differ from the core's where that byte shows, and its trace where the CPU reads the open bus in that step, which no start state does. VICE's reference of `VICII/colorfetchbug/main.prg` shows the byte at `$3fff` in such a cycle, in 7 pixels, and its line of `test/vice/vicii.txt` compares the screen with the reference corrected there, as [ADR-1037](../decisions/1037-a-measurement-of-the-6569-corrects-a-vice-reference-screenshot.md) decides; a capture of the program on a 6569 would settle the trigger it makes, found in cycle 17 |
| Q18 | Whether `$D01F` too stays clear through the first four pixels of the step after its clear, and whether the 6569 and the 8565 differ in the hold of `$D01E`: VICE's list names no chip age for `VICII/spritevssprite/spritevssprite.prg`, so VICE runs it on its 8565 | `$D01F` keeps the oracle's clear, and the 6569 has the hold the program expects (section 18; D13) | Open: no VICE program measures either, and VICE's x64sc, run at its pin as an 8565, the chip its list runs the program on, and as a 6569, fails it in the 76 cells of the oracle's clear, with no hold on either chip. The 11 programs of `VICII/spritecollisions` and `VICII/spritecollclear/bug2135.prg` wrote `$00` in the planning runs of 2026-12-14 on the patched Open ROMs with the hold on `$D01E` alone and with it on both registers ([vice-testprogs.md](../references/vice-testprogs.md), "`VICII/spritevssprite`") |
| Q19 | The pixels of the step after a write that clears MCM while ECM is set: the oracle's `drawCanvasSlowPath` and VICE's `draw_graphics8` take the written MCM into the colour's mode before the fifth pixel and into the pairing before the eighth, whatever ECM is, while VICE's references of `VICII/videomode/videomode1.prg`, row 40, and `videomode-z.prg`, row 100, show the fifth pixel black and a held pair in the eighth | The mode from the sixth pixel and the pairing through the eighth (section 15) | Settled for VICE by the two references, which overrule the oracle: the captures of a 6569R1 and a 6569R5 both show the reference's edge at the fifth pixel of `videomode1.prg`, and no capture shows the eighth ([vice-vicii-captures.md](../references/vice-vicii-captures.md)). `test/vic/vic-pixels.test.ts` tests both pixels, and the two lines of `test/vice/vicii.txt` compare the screens on Commodore's ROMs in CI's ROM tests. The oracle's frame differs from the core's there, so no start state clears MCM with ECM set |
| Q20 | Which bits of a multicolour pair a frozen sprite shows: the oracle's `drawSpritePixel`, VICE's `draw_sprites` and VICE's x64sc, run at its pin as a 6569 and as an 8565, show both, VICE's reference of `VICII/spritefetchbug/test-136-2a.prg` shows the first alone in the 8 pixels of sprite 0's last pair, and the folder's readme gives the pair for a 6569R3 and "not multicolor" for a C64C ([vice-testprogs.md](../references/vice-testprogs.md), "`VICII/spritefetchbug`") | Both bits (section 18) | Settled for the 6569 by the readme's 6569R3, one report of one machine: [ADR-1039](../decisions/1039-the-6569-shows-both-bits-of-a-frozen-sprites-multicolour-pair.md) corrects the reference in its 160 pixels, `test/vice/open-roms-spritefetchbug.test.ts` compares the sprites' rows below the first text row with it on the Open ROMs on every push, and the line of `test/vice/vicii.txt` the whole screen on Commodore's ROMs in CI's ROM tests. A capture of the program on a 6569 would settle it. Open for the 8565: VICE's list also runs the program with `vicii-new` against the same reference, which x64sc at its pin fails as it fails the `vicii-old` line, and VICE's bug 217 names a race of the data bus's bit 7 of the cycle before with the sprite's next bit, with no rule for it, and no emulator the project reads draws it ([ADR-1041](../decisions/1041-vices-x64sc-shows-both-bits-of-a-frozen-sprites-pair-as-a-6569-and-as-an-8565.md)). The oracle's frame equals the core's there |
| Q21 | Whether the shift register loads again in cycle 58, after the display's last g-access: VICE's `draw_graphics` loads it at the pixel of XSCROLL in every cycle, from zeros once no g-access follows, which starts a pair 00 there, and VICE's x64sc, run at its pin as a 6569 and as an 8565, draws that pair's background in the six pixels of `VICII/vicii_timing` ([ADR-1042](../decisions/1042-vices-x64sc-draws-the-pixels-of-vicii-timing-past-the-window-as-its-references-do.md)), while the oracle sets `canLoad` false in cycle 57 ([vice-vicii-captures.md](../references/vice-vicii-captures.md), "The 45 pixels of vicii_reg_timing") | It loads only from a g-access, as the oracle does | Open: no capture of a 6569 runs `VICII/vicii_timing`, whose references show VICE's pixel, the one x64sc draws at its pin, at 6 pixels of each program in rows 197 to 210. `test/vice/vicii.txt` expects the three lines to show their references as [ADR-1040](../decisions/1040-the-references-of-vicii-timing-are-corrected-where-the-core-keeps-the-6569r5s-and-the-oracles-pixels.md) corrects them, and `test/vice/open-roms-vicii-timing.test.ts` proves the six pixels equal the core's on every push. A capture of a 6569R5 that runs the programs, which [#264](https://github.com/NCodeGroup/c64/issues/264) tracks, settles it |

## Rollout and Phases

| Phase                                                          | Epic                                                          | Builds from this document           | Proved by                                                                                                                                          |
| -------------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. The raster and bus timing core                              | [#5](https://github.com/NCodeGroup/c64/issues/5), story [#45] | Sections 1 to 13                    | Unit tests of a frame's raster values, the raster interrupt's cycle, BA on a bad line and the first-phase addresses; the CPU stopped for 43 cycles |
| 2. The display unit's bus accesses, the machine and the oracle | [#5](https://github.com/NCodeGroup/c64/issues/5)              | Section 14; the trace of section 13 | The whole-machine trace against the oracle in scope `c64`; the boot to READY                                                                       |
| 3. Pixels, sprites and the border                              | [#6](https://github.com/NCodeGroup/c64/issues/6)              | Sections 15 to 18                   | VICE's VIC-II test programs by screenshot                                                                                                          |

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
