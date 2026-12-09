# Example plan: one instance of a chip, CIA 1

The steps that made CIA 1 of the C64 from the core's `Cia` class, for
[#57](https://github.com/NCodeGroup/c64/issues/57). A story labelled `plan:pattern` whose `Pattern plan:` line names
this file follows them, such as CIA 2 of [#58](https://github.com/NCodeGroup/c64/issues/58)
([ADR-1016](../decisions/1016-fable-plans-the-timing-critical-stories-through-the-fable-planner-agent.md)). The steps
are copied below as they were planned, with the numbers of the plan that held them, whose earlier steps recorded the
oracle's CIA in `docs/references/virtualc64-cia.md`, laid out the `CIA1` and `CIA2` blocks and built
`Cia` in `packages/core/src/cia/cia.ts`, which every instance shares. Their boxes are left open, since they were
copied before they ran, and a plan that follows them starts its own steps open too.

## How an instance is planned

- A subclass of `Cia` in `packages/core/src/cia/<name>.ts` gives the constructor its FourCC, its time-of-day slot
  and its bits of the IRQ and NMI lines, and overrides `updatePA` and `updatePB` only where the C64 wires its ports
  to something, as the oracle's `CIA1::` and `CIA2::` functions do. Its header names the oracle's file and commit,
  as ADR-1009 asks.
- `C64Bus` gets an `attach<Name>` method and maps the instance's page of `$D000-$DFFF` to its `read` and `write`,
  with the register number `a & REGISTER_MASK`.
- `createBusRig` in `test/memory/helpers.ts` builds the instance, and its `BusEvents` runs the instance's
  time-of-day slot.
- `packages/core/src/index.ts` exports the subclass, and a test runs `Cpu6510` beside `C64Bus`, `Vic` and the
  instance in the loop's order to show the CPU taking the instance's interrupt.

## What changes from one member to the next

- The block and the slot: `CIA1_FOURCC` and `SLOT_TOD1` for CIA 1, `CIA2_FOURCC` and `SLOT_TOD2` for CIA 2. The
  layout is shared.
- The line: CIA 1 pulls `IRQ_CIA1` of the IRQ line; CIA 2 pulls `NMI_CIA2` of the NMI line, which the CPU takes on
  an edge ([6510-interrupt-timing.md](../references/6510-interrupt-timing.md)), so its tests check the edge.
- The page: `$DC00-$DCFF` for CIA 1, `$DD00-$DDFF` for CIA 2, and the bus's comments that name what is not wired.
- The ports: CIA 1's read as `Cia`'s until the keyboard is wired; CIA 2's port A chooses the VIC-II's bank through
  `C64Bus.setVicBank` ([virtualc64-memory.md](../references/virtualc64-memory.md)).
- The end-to-end test: an IRQ handler for CIA 1, an NMI handler for CIA 2.

## The steps

### [ ] 8. Make CIA 1
- Files: `packages/core/src/cia/cia1.ts` (new), `test/cia/cia1.test.ts` (new)
- Change:
  - `cia1.ts`: the project's two lines, then a comment: CIA 1 of the C64, its block `CIA1`, its time of day on slot
    TOD1 and its interrupt on bit 1 of the IRQ line, as `CIA1::pullDownInterruptLine` and `releaseInterruptLine` of
    `VCCore/Components/CIA/CIA.cpp` of VirtualC64 v6.2, commit `9ca323a3d51a68aa7a888ad7d948fac8b26ac89a`, wire it
    (`docs/references/virtualc64-cia.md`); its ports read as `Cia`'s until the keyboard is wired; the copyright line
    and the ADR-1009 sentence of `cia.ts`. Then
    `export class Cia1 extends Cia { constructor(block: ArrayBuffer, clock: Clock) { super(block, CIA1_FOURCC, clock,
    SLOT_TOD1, IRQ_CIA1, 0); } }`.
  - `cia1.test.ts`, `describe('CIA 1')`, on a `Clock` whose handler throws and a `Cia1` on a `CIA1` block:
    - A `CIA2` block throws `/'CIA2', expected 'CIA1'/`.
    - `irqLine = IRQ_VIC`, `nmiLine = NMI_RESTORE`; TA 1, 0, ICR 0x81, CRA 0x01; six `cycle()`s: `irqLine` `IRQ_VIC |
      IRQ_CIA1`, `nmiLine` `NMI_RESTORE`; the ICR reads 0x81; one `cycle()`: `IRQ_VIC` and `NMI_RESTORE`.
    - `clock.cycle = 7`, tenths 0: `due[SLOT_TOD1]` is `7 + TOD_TENTH_60` and the first slot whose due is not `Infinity`.
- Pattern: `packages/core/src/vic/vic.ts`'s header; `test/cia/cia-registers.test.ts`.
- Done when: `pnpm run build; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings packages/core/src/cia test/cia; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec vitest run test/cia/cia1.test.ts; if (-not $? -or $LASTEXITCODE) { exit 1 } else { exit 0 }`

### [ ] 9. Map CIA 1 into the bus
- Files: `packages/core/src/memory/c64-bus.ts` (edit), `test/memory/helpers.ts` (edit), `test/memory/c64-bus.test.ts` (edit)
- Change:
  - `c64-bus.ts`: `import { type Cia, REGISTER_MASK } from '../cia/cia.ts';`; after `VIC_REGISTERS` the constant
    `const CIA1_PAGE = 0xc; // $DC00-$DCFF: CIA 1, its registers repeating every 16 bytes (virtualc64-memory.md)`; a
    field `private cia1!: Cia;` after `vic`; after `attachVic`, `attachCia1(cia: Cia): void` with the doc comment
    "Gives the bus CIA 1, whose registers fill `$DC00-$DCFF`." In `readIo`, before the last `return`,
    `if (chip === CIA1_PAGE) return this.cia1.read(a & REGISTER_MASK);`, and that return's comment loses `CIA 1, `. In
    `writeIo`, after the colour RAM line, `else if (chip === CIA1_PAGE) this.cia1.write(a & REGISTER_MASK, v);`, and
    the comment below it loses `CIA 1, `.
  - `test/memory/helpers.ts`: `BusEvents` gets `cia1: Cia1 | null = null`, and its `dispatch(slot, cycle)`
    calls `this.cia1!.todEvent(cycle, 1)` for `SLOT_TOD1`, else `portFade`; `BusRig` gets `cia1: Cia1`; `createBusRig` builds
    `const cia1 = new Cia1(createBlock(CIA1_FOURCC, CIA_VERSION, CIA_SIZE), clock);` after `attachVic`, sets
    `events.cia1`, calls `bus.attachCia1(cia1)` and returns it; its doc comment names the `Cia1`.
  - `c64-bus.test.ts`: in "reads lastPhi1 and ignores writes where nothing is wired yet", drop `0xdc00,` from the list.
    Before "reads lastPhi1 at the open addresses of Ultimax", add
    `it('maps CIA 1 into $DC00-$DCFF, its registers repeating every 16 bytes', ...)`: `ram[0xdc03] = RAM_BYTE`, a write
    of 0x5a to `$DC03`: `cia1.ddrb` 0x5a and `ram[0xdc03]` still `RAM_BYTE`; `$DC03`, `$DC13` and `$DCF3` read 0x5a; a
    write of 0x21 to `$DCF4`: `cia1.latchA` 0xff21.
- Pattern: `attachVic` and the VIC-II's case in `readIo` and `writeIo`.
- Done when: `pnpm run build; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings packages/core/src/memory test/memory; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec vitest run test/memory test/cia; if (-not $? -or $LASTEXITCODE) { exit 1 }; if (Select-String -LiteralPath test/memory/c64-bus.test.ts -SimpleMatch -CaseSensitive -Quiet 'maps CIA 1 into $DC00-$DCFF') { exit 0 } else { exit 1 }`

### [ ] 10. Take CIA 1's interrupt on the CPU
- Files: `packages/core/src/index.ts` (edit), `test/cia/cia1-cpu.test.ts` (new)
- Change:
  - `index.ts`, after `export * from './memory/c64-bus.ts';`: `export type { CiaModel } from './cia/cia.ts';`,
    `export { Cia } from './cia/cia.ts';` and `export { Cia1 } from './cia/cia1.ts';`.
  - `cia1-cpu.test.ts`, importing only from `packages/core/src/index.ts` as `test/memory/c64-bus-cpu.test.ts` does,
    `describe('CIA 1 beside Cpu6510, C64Bus and Vic')`, one `it`: a `Clock` whose handler throws, a `C64Bus`, a `Vic`
    attached, a `Cia1` attached, a KERNAL image of zeros with `$00` at 0x1ffe and `$C0` at 0x1fff (the IRQ vector
    `$C000`), and `Cpu6510` with `pc` 0xc100, `s` 0xff, `p` 0x04, `state` `FETCH`. RAM at `$C100`, LDA #5, STA $DC04,
    LDA #0, STA $DC05, LDA #$81, STA $DC0D, LDA #1, STA $DC0E, CLI, JMP $C115; at `$C000`, LDA $DC0D, STA $02, JMP $C005:
    ```ts
    const PROGRAM = [0xa9, 0x05, 0x8d, 0x04, 0xdc, 0xa9, 0x00, 0x8d, 0x05, 0xdc, 0xa9, 0x81, 0x8d, 0x0d, 0xdc, 0xa9,
      0x01, 0x8d, 0x0e, 0xdc, 0x58, 0x4c, 0x15, 0xc1];
    const HANDLER = [0xad, 0x0d, 0xdc, 0x85, 0x02, 0x4c, 0x05, 0xc0];
    ```
    Until `cpu.pc === 0xc005 && cpu.state === FETCH`, at most 200 times: `cia1.cycle(); vic.cycle(); cpu.cycle();
    clock.cycle++;`, the loop's order (ADR-1022). Then `ram[0x02]` is 0x81, the return address at `$1FE` and `$1FF`
    is 0xc115, bit 4 (B) of the P at `$1FD` is 0, and `irqLine & IRQ_CIA1` is 0.
- Pattern: `test/memory/c64-bus-cpu.test.ts`.
- Done when: `pnpm run build; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings packages/core/src/index.ts test/cia; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec vitest run test/cia/cia1-cpu.test.ts; if (-not $? -or $LASTEXITCODE) { exit 1 } else { exit 0 }`

