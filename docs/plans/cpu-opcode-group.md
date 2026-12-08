# Example plan: one group of the 6510's opcodes

The steps that implemented the 6510's documented opcodes, one addressing mode or one table of
[the CPU design](../designs/cpu.md), section 5, per step, for
[#20](https://github.com/NCodeGroup/c64/issues/20). A story labelled `plan:pattern` whose `Pattern plan:` line names
this file follows them, such as the undocumented opcodes of [#22](https://github.com/NCodeGroup/c64/issues/22)
([ADR-1016](../decisions/1016-fable-plans-the-timing-critical-stories-through-the-fable-planner-agent.md)). The steps
are copied below as they were planned, with the numbers of the plan that held them, whose earlier steps built the
fetch script, the CPU's frame and the Harte harness they rely on. Their boxes are left open, since they were copied
before they ran, and a plan that follows them starts its own steps open too.

## How a member of the family is planned

- Each step implements one group of opcodes in `packages/core/src/cpu/cpu.ts` and adds their `define` call to
  `packages/core/src/cpu/cpu-states.ts`: their last cycle and the cycles that write.
- A body of the CPU's `switch` is the code under one group of `case` labels, each label `(opcode << 4) | cycle` as a
  hexadecimal literal, and starts with a comment naming it. A step gives the code of each body it adds and the labels
  of every body it adds to, generated from `docs/lookups/opcodes.ts` by mode and access, so the executor copies
  labels instead of computing them.
- The work of each body follows Peddle's case for the same instruction and cycle, at VirtualC64 v6.2, commit
  `9ca323a3d51a68aa7a888ad7d948fac8b26ac89a`: Peddle's `<NAME>` is cycle 2 and its `<NAME>_<n>` is cycle n + 1.
- A step's Done-when builds, lints `packages/core/src/cpu` and `test/cpu`, fetches the `harte` set, and runs
  `test/cpu/harte.test.ts` with `HARTE_OPCODES` set to exactly the step's opcodes, so it fails until each of them
  is implemented and passes every bus cycle of its SingleStepTests file, and `test/cpu/cpu-states.test.ts`, which
  checks the `define` call against the opcode lookup.

## What changes from one member to the next

- The opcodes: their mnemonics, modes and access from `docs/lookups/opcodes.ts`, and each one's operation from the
  CPU design, section 9.
- The bodies: a member adds labels to the address bodies the earlier steps wrote, such as `OPERAND_LO`, `ABS_HI`,
  `ZP_X`, `ABS_X`, `POINTER`, `FIX_DUMMY` and `RMW_READ`, and adds a body only for an operation none of them does.
- The `define` call: the last cycle, counting a page crossing's or a taken branch's extra cycles, and the cycles that
  write, from the access column of section 5's table.
- The extra test: a member whose operation has a setting or an unstable result adds the test the design names for
  it, such as `test/cpu/magic.test.ts` for ANE and LXA.

## The steps

### [ ] 10. Implement the zero-page instructions
- Issue: #20
- Files: `packages/core/src/cpu/cpu.ts` (edit), `packages/core/src/cpu/cpu-states.ts` (edit)
- Change:
  - `cpu-states.ts`, at the end of the `define` list:
    ```ts
    define([0x05, 0x25, 0x45, 0x65, 0xa5, 0xc5, 0xe5, 0x24, 0xa4, 0xa6, 0xc4, 0xe4], 3, []); // zero page, read
    define([0x85, 0x84, 0x86], 3, [3]); // zero page, write
    define([0x06, 0x26, 0x46, 0x66, 0xc6, 0xe6], 5, [4, 5]); // zero page, read-modify-write
    ```
  - `cpu.ts`, new private helpers: `write(address: number, value: number): void`, which sets `this.addr = address`, `this.data = value` and `this.kind = KIND_WRITE`, then calls `this.bus.write(address, value)`; `bit(v)` (Z when `(this.a & v) === 0`, N and V from bits 7 and 6 of `v`: `this.p = (this.p & 0x3d) | (v & 0xc0) | ((this.a & v) === 0 ? 0x02 : 0)`), and `inc(v)` and `dec(v)`, which return `(v + 1) & 0xff` or `(v - 1) & 0xff` after setting N and Z from it.
  - `cpu.ts`, new bodies, each the work of section 5's zero-page table:
    - `OPERAND_LO`: `this.ad = this.read(this.pc); this.pc = (this.pc + 1) & 0xffff;` continue.
    - `READ_<MN>`, one per mnemonic: `const v = this.read(this.ad);`, the operation on `v`, `this.poll();`, done. The operations: ORA `this.ora(v)`, AND `this.and(v)`, EOR `this.eor(v)`, ADC `this.adc(v)`, SBC `this.sbc(v)`, CMP `this.compare(this.a, v)`, CPX `this.compare(this.x, v)`, CPY `this.compare(this.y, v)`, BIT `this.bit(v)`, LDA `this.a = v; this.setNZ(v)`, LDX and LDY the same with `x` and `y`.
    - `STORE_A`, `STORE_X`, `STORE_Y`: `this.write(this.ad, this.a);` (or `x`, `y`), `this.poll();`, done.
    - `RMW_READ`: `this.d = this.read(this.ad);` continue.
    - `RMW_OLD_<MN>`, one per mnemonic: `this.write(this.ad, this.d); this.d = this.asl(this.d);` continue, with `asl`, `rol`, `lsr`, `ror`, `dec` or `inc` for ASL, ROL, LSR, ROR, DEC and INC: the old value is written back, then the operation runs (section 9.1, "Read-modify-write").
    - `RMW_WRITE_NEW`: `this.write(this.ad, this.d); this.poll();` done.
  - The labels, all new bodies:
    ```text
    OPERAND_LO     0x052 0x062 0x242 0x252 0x262 0x452 0x462 0x652 0x662 0x842 0x852 0x862 0xa42 0xa52 0xa62 0xc42
                   0xc52 0xc62 0xe42 0xe52 0xe62
    RMW_READ       0x063 0x263 0x463 0x663 0xc63 0xe63
    READ_ADC 0x653   READ_AND 0x253   READ_BIT 0x243   READ_CMP 0xc53   READ_CPX 0xe43   READ_CPY 0xc43
    READ_EOR 0x453   READ_LDA 0xa53   READ_LDX 0xa63   READ_LDY 0xa43   READ_ORA 0x053   READ_SBC 0xe53
    RMW_OLD_ASL 0x064   RMW_OLD_DEC 0xc64   RMW_OLD_INC 0xe64   RMW_OLD_LSR 0x464   RMW_OLD_ROL 0x264   RMW_OLD_ROR 0x664
    RMW_WRITE_NEW  0x065 0x265 0x465 0x665 0xc65 0xe65
    STORE_A 0x853   STORE_X 0x863   STORE_Y 0x843
    ```
- Pattern: Peddle's `case ADC_zpg:` (the shared address step) and `case ADC_zpg_2:`, `case STA_zpg_2:`, `case ASL_zpg_2:` to `case ASL_zpg_4:` and their siblings.
- Done when: `pnpm run build; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings packages/core/src/cpu test/cpu; if (-not $? -or $LASTEXITCODE) { exit 1 }; node tools/fetch-test-data.mjs harte; if ($LASTEXITCODE) { exit 1 }; $env:HARTE_OPCODES = '05,06,24,25,26,45,46,65,66,84,85,86,a4,a5,a6,c4,c5,c6,e4,e5,e6'; pnpm exec vitest run test/cpu/harte.test.ts test/cpu/cpu-states.test.ts; if (-not $? -or $LASTEXITCODE) { exit 1 } else { exit 0 }`

### [ ] 11. Implement the zero-page indexed instructions
- Issue: #20
- Files: `packages/core/src/cpu/cpu.ts` (edit), `packages/core/src/cpu/cpu-states.ts` (edit)
- Change:
  - `cpu-states.ts`, at the end of the `define` list:
    ```ts
    define([0x15, 0x35, 0x55, 0x75, 0xb5, 0xd5, 0xf5, 0xb4, 0xb6], 4, []); // zero page indexed, read
    define([0x95, 0x94, 0x96], 4, [4]); // zero page indexed, write
    define([0x16, 0x36, 0x56, 0x76, 0xd6, 0xf6], 6, [5, 6]); // zero page indexed, read-modify-write
    ```
  - `cpu.ts`, two new bodies, cycle 3 of section 5's zero-page indexed table, whose sum stays in page zero:
    - `ZP_X`: `this.read(this.ad); this.ad = (this.ad + this.x) & 0xff;` continue.
    - `ZP_Y`: the same with `this.y`.
  - The labels; `new` marks a body this step adds, `add` labels for a body an earlier step wrote:
    ```text
    add OPERAND_LO   0x152 0x162 0x352 0x362 0x552 0x562 0x752 0x762 0x942 0x952 0x962 0xb42 0xb52 0xb62 0xd52 0xd62
                     0xf52 0xf62
    new ZP_X         0x153 0x163 0x353 0x363 0x553 0x563 0x753 0x763 0x943 0x953 0xb43 0xb53 0xd53 0xd63 0xf53 0xf63
    new ZP_Y         0x963 0xb63
    add RMW_READ     0x164 0x364 0x564 0x764 0xd64 0xf64
    add READ_ADC 0x754   add READ_AND 0x354   add READ_CMP 0xd54   add READ_EOR 0x554   add READ_LDA 0xb54
    add READ_LDX 0xb64   add READ_LDY 0xb44   add READ_ORA 0x154   add READ_SBC 0xf54
    add RMW_OLD_ASL 0x165   add RMW_OLD_DEC 0xd65   add RMW_OLD_INC 0xf65   add RMW_OLD_LSR 0x565
    add RMW_OLD_ROL 0x365   add RMW_OLD_ROR 0x765
    add RMW_WRITE_NEW 0x166 0x366 0x566 0x766 0xd66 0xf66
    add STORE_A 0x954   add STORE_X 0x964   add STORE_Y 0x944
    ```
- Pattern: Peddle's `case ADC_zpg_x:` and `case ADC_zpg_x_2:` and their siblings.
- Done when: `pnpm run build; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings packages/core/src/cpu test/cpu; if (-not $? -or $LASTEXITCODE) { exit 1 }; node tools/fetch-test-data.mjs harte; if ($LASTEXITCODE) { exit 1 }; $env:HARTE_OPCODES = '15,16,35,36,55,56,75,76,94,95,96,b4,b5,b6,d5,d6,f5,f6'; pnpm exec vitest run test/cpu/harte.test.ts test/cpu/cpu-states.test.ts; if (-not $? -or $LASTEXITCODE) { exit 1 } else { exit 0 }`

### [ ] 12. Implement the absolute instructions
- Issue: #20
- Files: `packages/core/src/cpu/cpu.ts` (edit), `packages/core/src/cpu/cpu-states.ts` (edit)
- Change:
  - `cpu-states.ts`, at the end of the `define` list:
    ```ts
    define([0x0d, 0x2d, 0x4d, 0x6d, 0xad, 0xcd, 0xed, 0x2c, 0xac, 0xae, 0xcc, 0xec], 4, []); // absolute, read
    define([0x8d, 0x8c, 0x8e], 4, [4]); // absolute, write
    define([0x0e, 0x2e, 0x4e, 0x6e, 0xce, 0xee], 6, [5, 6]); // absolute, read-modify-write
    ```
  - `cpu.ts`, one new body, cycle 3 of section 5's absolute table:
    - `ABS_HI`: `this.ad |= this.read(this.pc) << 8; this.pc = (this.pc + 1) & 0xffff;` continue.
  - The labels:
    ```text
    add OPERAND_LO   0x0d2 0x0e2 0x2c2 0x2d2 0x2e2 0x4d2 0x4e2 0x6d2 0x6e2 0x8c2 0x8d2 0x8e2 0xac2 0xad2 0xae2 0xcc2
                     0xcd2 0xce2 0xec2 0xed2 0xee2
    new ABS_HI       0x0d3 0x0e3 0x2c3 0x2d3 0x2e3 0x4d3 0x4e3 0x6d3 0x6e3 0x8c3 0x8d3 0x8e3 0xac3 0xad3 0xae3 0xcc3
                     0xcd3 0xce3 0xec3 0xed3 0xee3
    add RMW_READ     0x0e4 0x2e4 0x4e4 0x6e4 0xce4 0xee4
    add READ_ADC 0x6d4   add READ_AND 0x2d4   add READ_BIT 0x2c4   add READ_CMP 0xcd4   add READ_CPX 0xec4
    add READ_CPY 0xcc4   add READ_EOR 0x4d4   add READ_LDA 0xad4   add READ_LDX 0xae4   add READ_LDY 0xac4
    add READ_ORA 0x0d4   add READ_SBC 0xed4
    add RMW_OLD_ASL 0x0e5   add RMW_OLD_DEC 0xce5   add RMW_OLD_INC 0xee5   add RMW_OLD_LSR 0x4e5
    add RMW_OLD_ROL 0x2e5   add RMW_OLD_ROR 0x6e5
    add RMW_WRITE_NEW 0x0e6 0x2e6 0x4e6 0x6e6 0xce6 0xee6
    add STORE_A 0x8d4   add STORE_X 0x8e4   add STORE_Y 0x8c4
    ```
- Pattern: Peddle's `case ADC_abs:`, `case ADC_abs_2:`, `case ADC_abs_3:` and their siblings.
- Done when: `pnpm run build; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings packages/core/src/cpu test/cpu; if (-not $? -or $LASTEXITCODE) { exit 1 }; node tools/fetch-test-data.mjs harte; if ($LASTEXITCODE) { exit 1 }; $env:HARTE_OPCODES = '0d,0e,2c,2d,2e,4d,4e,6d,6e,8c,8d,8e,ac,ad,ae,cc,cd,ce,ec,ed,ee'; pnpm exec vitest run test/cpu/harte.test.ts test/cpu/cpu-states.test.ts; if (-not $? -or $LASTEXITCODE) { exit 1 } else { exit 0 }`

### [ ] 13. Implement the absolute indexed instructions
- Issue: #20
- Files: `packages/core/src/cpu/cpu.ts` (edit), `packages/core/src/cpu/cpu-states.ts` (edit)
- Change:
  - `cpu-states.ts`, at the end of the `define` list (a read's last cycle is 5, the page-crossing one):
    ```ts
    define([0x1d, 0x19, 0x3d, 0x39, 0x5d, 0x59, 0x7d, 0x79, 0xbd, 0xb9, 0xdd, 0xd9, 0xfd, 0xf9, 0xbc, 0xbe], 5, []); // absolute indexed, read
    define([0x9d, 0x99], 5, [5]); // absolute indexed, write
    define([0x1e, 0x3e, 0x5e, 0x7e, 0xde, 0xfe], 7, [6, 7]); // absolute indexed, read-modify-write
    ```
  - `cpu.ts`, new bodies from section 5's absolute indexed table, where the index is added to the low byte only and `cross` is the carry:
    - `ABS_X`: `const lo = (this.ad & 0xff) + this.x; this.ad = (this.read(this.pc) << 8) | (lo & 0xff); this.pc = (this.pc + 1) & 0xffff; this.cross = lo >> 8;` continue. `ABS_Y` the same with `this.y`.
    - `FIX_DUMMY`: `this.read(this.ad); if (this.cross !== 0) this.ad = (this.ad + 0x100) & 0xffff;` continue (the dummy read of a write or read-modify-write, at the address that may be a page low).
    - `READ_FIX_<MN>`, one per mnemonic: `const v = this.read(this.ad);` then, when `this.cross !== 0`, `this.ad = (this.ad + 0x100) & 0xffff;` and continue; otherwise the operation on `v` (as `READ_<MN>` has it), `this.poll();`, done.
  - The labels:
    ```text
    add OPERAND_LO   0x192 0x1d2 0x1e2 0x392 0x3d2 0x3e2 0x592 0x5d2 0x5e2 0x792 0x7d2 0x7e2 0x992 0x9d2 0xb92 0xbc2
                     0xbd2 0xbe2 0xd92 0xdd2 0xde2 0xf92 0xfd2 0xfe2
    new ABS_X        0x1d3 0x1e3 0x3d3 0x3e3 0x5d3 0x5e3 0x7d3 0x7e3 0x9d3 0xbc3 0xbd3 0xdd3 0xde3 0xfd3 0xfe3
    new ABS_Y        0x193 0x393 0x593 0x793 0x993 0xb93 0xbe3 0xd93 0xf93
    new FIX_DUMMY    0x1e4 0x3e4 0x5e4 0x7e4 0x994 0x9d4 0xde4 0xfe4
    add RMW_READ     0x1e5 0x3e5 0x5e5 0x7e5 0xde5 0xfe5
    new READ_FIX_ADC 0x794 0x7d4   new READ_FIX_AND 0x394 0x3d4   new READ_FIX_CMP 0xd94 0xdd4
    new READ_FIX_EOR 0x594 0x5d4   new READ_FIX_LDA 0xb94 0xbd4   new READ_FIX_LDX 0xbe4
    new READ_FIX_LDY 0xbc4         new READ_FIX_ORA 0x194 0x1d4   new READ_FIX_SBC 0xf94 0xfd4
    add READ_ADC 0x795 0x7d5   add READ_AND 0x395 0x3d5   add READ_CMP 0xd95 0xdd5   add READ_EOR 0x595 0x5d5
    add READ_LDA 0xb95 0xbd5   add READ_LDX 0xbe5         add READ_LDY 0xbc5         add READ_ORA 0x195 0x1d5
    add READ_SBC 0xf95 0xfd5
    add RMW_OLD_ASL 0x1e6   add RMW_OLD_DEC 0xde6   add RMW_OLD_INC 0xfe6   add RMW_OLD_LSR 0x5e6
    add RMW_OLD_ROL 0x3e6   add RMW_OLD_ROR 0x7e6
    add RMW_WRITE_NEW 0x1e7 0x3e7 0x5e7 0x7e7 0xde7 0xfe7
    add STORE_A 0x995 0x9d5
    ```
- Pattern: Peddle's `case ADC_abs_x:` to `case ADC_abs_x_4:`, `case STA_abs_x_2:` and `case ASL_abs_x_2:` to `case ASL_abs_x_6:`, with their `PAGE_BOUNDARY_CROSSED` and `FIX_ADDR_HI`.
- Done when: `pnpm run build; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings packages/core/src/cpu test/cpu; if (-not $? -or $LASTEXITCODE) { exit 1 }; node tools/fetch-test-data.mjs harte; if ($LASTEXITCODE) { exit 1 }; $env:HARTE_OPCODES = '19,1d,1e,39,3d,3e,59,5d,5e,79,7d,7e,99,9d,b9,bc,bd,be,d9,dd,de,f9,fd,fe'; pnpm exec vitest run test/cpu/harte.test.ts test/cpu/cpu-states.test.ts; if (-not $? -or $LASTEXITCODE) { exit 1 } else { exit 0 }`

### [ ] 14. Implement the indexed indirect and indirect indexed instructions
- Issue: #20
- Files: `packages/core/src/cpu/cpu.ts` (edit), `packages/core/src/cpu/cpu-states.ts` (edit)
- Change:
  - `cpu-states.ts`, at the end of the `define` list (an indirect indexed read's last cycle is 6, the page-crossing one):
    ```ts
    define([0x01, 0x21, 0x41, 0x61, 0xa1, 0xc1, 0xe1, 0x11, 0x31, 0x51, 0x71, 0xb1, 0xd1, 0xf1], 6, []); // indirect, read
    define([0x81, 0x91], 6, [6]); // indirect, write
    ```
  - `cpu.ts`, new bodies from section 5's two indirect tables; the pointer and its second byte stay in page zero:
    - `POINTER`: `this.ptr = this.read(this.pc); this.pc = (this.pc + 1) & 0xffff;` continue.
    - `POINTER_X`: `this.read(this.ptr); this.ptr = (this.ptr + this.x) & 0xff;` continue.
    - `POINTER_LO`: `this.ad = this.read(this.ptr); this.ptr = (this.ptr + 1) & 0xff;` continue.
    - `POINTER_HI`: `this.ad |= this.read(this.ptr) << 8;` continue.
    - `POINTER_HI_Y`: `const lo = (this.ad & 0xff) + this.y; this.ad = (this.read(this.ptr) << 8) | (lo & 0xff); this.cross = lo >> 8;` continue.
  - The labels:
    ```text
    new POINTER      0x012 0x112 0x212 0x312 0x412 0x512 0x612 0x712 0x812 0x912 0xa12 0xb12 0xc12 0xd12 0xe12 0xf12
    new POINTER_X    0x013 0x213 0x413 0x613 0x813 0xa13 0xc13 0xe13
    new POINTER_LO   0x014 0x113 0x214 0x313 0x414 0x513 0x614 0x713 0x814 0x913 0xa14 0xb13 0xc14 0xd13 0xe14 0xf13
    new POINTER_HI   0x015 0x215 0x415 0x615 0x815 0xa15 0xc15 0xe15
    new POINTER_HI_Y 0x114 0x314 0x514 0x714 0x914 0xb14 0xd14 0xf14
    add FIX_DUMMY    0x915
    add READ_FIX_ADC 0x715   add READ_FIX_AND 0x315   add READ_FIX_CMP 0xd15   add READ_FIX_EOR 0x515
    add READ_FIX_LDA 0xb15   add READ_FIX_ORA 0x115   add READ_FIX_SBC 0xf15
    add READ_ADC 0x616 0x716   add READ_AND 0x216 0x316   add READ_CMP 0xc16 0xd16   add READ_EOR 0x416 0x516
    add READ_LDA 0xa16 0xb16   add READ_ORA 0x016 0x116   add READ_SBC 0xe16 0xf16
    add STORE_A 0x816 0x916
    ```
- Pattern: Peddle's `case ADC_ind_x:` to `case ADC_ind_x_5:` and `case ADC_ind_y:` to `case ADC_ind_y_5:`, and the `STA` cases of both modes.
- Done when: `pnpm run build; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings packages/core/src/cpu test/cpu; if (-not $? -or $LASTEXITCODE) { exit 1 }; node tools/fetch-test-data.mjs harte; if ($LASTEXITCODE) { exit 1 }; $env:HARTE_OPCODES = '01,11,21,31,41,51,61,71,81,91,a1,b1,c1,d1,e1,f1'; pnpm exec vitest run test/cpu/harte.test.ts test/cpu/cpu-states.test.ts; if (-not $? -or $LASTEXITCODE) { exit 1 } else { exit 0 }`

### [ ] 15. Implement the branches
- Issue: #20
- Files: `packages/core/src/cpu/cpu.ts` (edit), `packages/core/src/cpu/cpu-states.ts` (edit)
- Change:
  - `cpu-states.ts`, at the end of the `define` list:
    ```ts
    define([0x10, 0x30, 0x50, 0x70, 0x90, 0xb0, 0xd0, 0xf0], 4, []); // relative
    ```
  - `cpu.ts`, a private helper `pollAgain()`, the second poll of a page-crossing branch, which keeps what the first found: `this.doIrq |= this.irqSeen & ((this.p >> 2) ^ 1) & 1; this.doNmi |= this.nmiSeen;` (Peddle's `POLL_INT_AGAIN`).
  - `cpu.ts`, new bodies from section 5's relative table and section 6.3's three branch rows:
    - `BRANCH_<MN>`, one per branch, cycle 2: `this.d = this.read(this.pc); this.pc = (this.pc + 1) & 0xffff; this.poll();` then continue when the condition holds, else done. BPL: N clear; BMI: N set; BVC: V clear; BVS: V set; BCC: C clear; BCS: C set; BNE: Z clear; BEQ: Z set.
    - `BRANCH_TAKEN`, cycle 3, with no poll: `this.read(this.pc); const old = this.pc; this.pc = (this.pc + ((this.d << 24) >> 24)) & 0xffff;` then done when `((old ^ this.pc) & 0xff00) === 0`, else continue.
    - `BRANCH_FIX`, cycle 4: `this.read((this.d & 0x80) !== 0 ? (this.pc + 0x100) & 0xffff : (this.pc - 0x100) & 0xffff); this.pollAgain();` done.
  - The labels:
    ```text
    new BRANCH_BPL 0x102   new BRANCH_BMI 0x302   new BRANCH_BVC 0x502   new BRANCH_BVS 0x702
    new BRANCH_BCC 0x902   new BRANCH_BCS 0xb02   new BRANCH_BNE 0xd02   new BRANCH_BEQ 0xf02
    new BRANCH_TAKEN 0x103 0x303 0x503 0x703 0x903 0xb03 0xd03 0xf03
    new BRANCH_FIX   0x104 0x304 0x504 0x704 0x904 0xb04 0xd04 0xf04
    ```
- Pattern: Peddle's `case BCC_rel:` and its seven siblings, `case BCC_rel_2:` and `case branch_3_underflow:` and `case branch_3_overflow:`.
- Done when: `pnpm run build; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings packages/core/src/cpu test/cpu; if (-not $? -or $LASTEXITCODE) { exit 1 }; node tools/fetch-test-data.mjs harte; if ($LASTEXITCODE) { exit 1 }; $env:HARTE_OPCODES = '10,30,50,70,90,b0,d0,f0'; pnpm exec vitest run test/cpu/harte.test.ts test/cpu/cpu-states.test.ts; if (-not $? -or $LASTEXITCODE) { exit 1 } else { exit 0 }`

### [ ] 16. Implement the stack instructions, the jumps, JSR and RTS
- Issue: #20
- Files: `packages/core/src/cpu/cpu.ts` (edit), `packages/core/src/cpu/cpu-states.ts` (edit)
- Change:
  - `cpu-states.ts`, at the end of the `define` list:
    ```ts
    define([0x48, 0x08], 3, [3]); // PHA, PHP
    define([0x68, 0x28], 4, []); // PLA, PLP
    define([0x4c], 3, []); // JMP absolute
    define([0x6c], 5, []); // JMP indirect
    define([0x20], 6, [4, 5]); // JSR
    define([0x60], 6, []); // RTS
    ```
  - `cpu.ts`, new bodies from section 5's "Jumps, calls and returns" and "Stack" tables; the stack is `0x100 | this.s`, and `s` wraps with `& 0xff`:
    - `DUMMY_PC`: `this.read(this.pc);` continue (cycle 2 of PHA, PHP, PLA, PLP and RTS).
    - `PUSH_A`: `this.write(0x100 | this.s, this.a); this.s = (this.s - 1) & 0xff; this.poll();` done. `PUSH_P` the same with `this.p | 0x30` (B and bit 5 set, section 9.1).
    - `STACK_DUMMY`: `this.read(0x100 | this.s); this.s = (this.s + 1) & 0xff;` continue (cycle 3 of PLA, PLP and RTS).
    - `PULL_A`: `this.a = this.read(0x100 | this.s); this.setNZ(this.a); this.poll();` done.
    - `PULL_P`: `this.poll(); this.p = this.read(0x100 | this.s) & 0xcf;` done: the poll comes before P is pulled (section 6.3).
    - `JUMP`: `this.pc = (this.read(this.pc) << 8) | this.ad; this.poll();` done (cycle 3 of JMP absolute and cycle 6 of JSR).
    - `JMP_IND_LO`: `this.pc = (this.pc & 0xff00) | this.read(this.ad); this.ad = (this.ad & 0xff00) | ((this.ad + 1) & 0xff);` continue: the pointer never carries into its high byte.
    - `JMP_IND_HI`: `this.pc = (this.read(this.ad) << 8) | (this.pc & 0xff); this.poll();` done.
    - `JSR_STACK`: `this.read(0x100 | this.s);` continue (no change to `s`).
    - `PUSH_PCH`: `this.write(0x100 | this.s, this.pc >> 8); this.s = (this.s - 1) & 0xff;` continue. `PUSH_PCL` the same with `this.pc & 0xff`.
    - `PULL_PCL`: `this.pc = (this.pc & 0xff00) | this.read(0x100 | this.s); this.s = (this.s + 1) & 0xff;` continue.
    - `RTS_PCH`: `this.pc = (this.read(0x100 | this.s) << 8) | (this.pc & 0xff);` continue.
    - `RTS_INC`: `this.read(this.pc); this.pc = (this.pc + 1) & 0xffff; this.poll();` done.
  - The labels:
    ```text
    add OPERAND_LO  0x202 0x4c2 0x6c2
    add ABS_HI      0x6c3
    new DUMMY_PC    0x082 0x282 0x482 0x602 0x682
    new PUSH_A 0x483   new PUSH_P 0x083   new PULL_A 0x684   new PULL_P 0x284
    new STACK_DUMMY 0x283 0x603 0x683
    new JUMP 0x206 0x4c3   new JMP_IND_LO 0x6c4   new JMP_IND_HI 0x6c5   new JSR_STACK 0x203
    new PUSH_PCH 0x204   new PUSH_PCL 0x205   new PULL_PCL 0x604   new RTS_PCH 0x605   new RTS_INC 0x606
    ```
- Pattern: Peddle's `case PHA:` to `case PLP_3:`, `case JMP_abs:` to `case JMP_abs_ind_4:`, `case JSR:` to `case JSR_5:` and `case RTS:` to `case RTS_5:`.
- Done when: `pnpm run build; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings packages/core/src/cpu test/cpu; if (-not $? -or $LASTEXITCODE) { exit 1 }; node tools/fetch-test-data.mjs harte; if ($LASTEXITCODE) { exit 1 }; $env:HARTE_OPCODES = '48,08,68,28,4c,6c,20,60'; pnpm exec vitest run test/cpu/harte.test.ts test/cpu/cpu-states.test.ts; if (-not $? -or $LASTEXITCODE) { exit 1 } else { exit 0 }`

### [ ] 17. Implement RTI and BRK
- Issue: #20
- Files: `packages/core/src/cpu/cpu.ts` (edit), `packages/core/src/cpu/cpu-states.ts` (edit)
- Change:
  - `cpu-states.ts`, at the end of the `define` list:
    ```ts
    define([0x40], 6, []); // RTI
    define([0x00], 7, [3, 4, 5]); // BRK
    ```
  - `cpu.ts`, new bodies from section 5's RTI column and BRK table and section 6.3's RTI and BRK rows:
    - `RTI_P`: `this.p = this.read(0x100 | this.s) & 0xcf; this.s = (this.s + 1) & 0xff;` continue.
    - `RTI_PCH`: `this.pc = (this.read(0x100 | this.s) << 8) | (this.pc & 0xff); this.poll();` done: the poll sees the I that cycle 4 pulled.
    - `BRK_PC`: `this.read(this.pc); this.pc = (this.pc + 1) & 0xffff;` continue.
    - `BRK_P`: first the vector: when `this.nmiSeen !== 0`, `this.nmiSeen = 0; this.ad = 0xfffa;`, else `this.ad = 0xfffe;`; then `this.write(0x100 | this.s, this.p | 0x30); this.s = (this.s - 1) & 0xff;` continue. An NMI seen by the end of cycle 4 hijacks the BRK, which still pushes B set (section 6.4).
    - `VECTOR_LO`: `this.pc = (this.pc & 0xff00) | this.read(this.ad); this.p |= 0x04;` continue (sets I; steps 19 and 21 add the IRQ's, the NMI's and reset's cycle 6 to it).
    - `BRK_VECTOR_HI`: `this.pc = (this.read((this.ad + 1) & 0xffff) << 8) | (this.pc & 0xff); this.doIrq = this.irqSeen & ((this.p >> 2) ^ 1) & 1; this.doNmi = 0;` done: BRK polls the IRQ only (section 6.3).
  - The labels:
    ```text
    add DUMMY_PC 0x402   add STACK_DUMMY 0x403   add PULL_PCL 0x405   add PUSH_PCH 0x003   add PUSH_PCL 0x004
    new RTI_P 0x404   new RTI_PCH 0x406   new BRK_PC 0x002   new BRK_P 0x005   new VECTOR_LO 0x006
    new BRK_VECTOR_HI 0x007
    ```
- Pattern: Peddle's `case RTI:` to `case RTI_5:` and `case BRK:` to `case BRK_6:` with `case BRK_nmi_4:` to `case BRK_nmi_6:`, whose two paths this CPU folds into the vector choice of cycle 5.
- Done when: `pnpm run build; if (-not $? -or $LASTEXITCODE) { exit 1 }; pnpm exec biome ci --error-on-warnings packages/core/src/cpu test/cpu; if (-not $? -or $LASTEXITCODE) { exit 1 }; node tools/fetch-test-data.mjs harte; if ($LASTEXITCODE) { exit 1 }; $env:HARTE_OPCODES = '40,00'; pnpm exec vitest run test/cpu/harte.test.ts test/cpu/cpu-states.test.ts; if (-not $? -or $LASTEXITCODE) { exit 1 } else { exit 0 }`

