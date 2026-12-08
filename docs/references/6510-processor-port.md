# 6510 processor port ($00 / $01), bit fading and unused bits

## Sources

1. **6510 datasheet** (Commodore Semiconductor Group, see `6510-cpu.md`): "An 8-bit Bi-Directional I/O Port is located on-chip with the Output Register at Address 0001 and the Data-Direction Register at Address 0000."
2. **64doc** section "Memory Management" (West/Makela, 1994-06-03): <https://ftp.funet.fi/pub/cbm/documents/chipdata/64doc>. Licence UNCONFIRMED.
3. **VICE source** (header: "This program is free software; you can redistribute it and/or modify it..."; this fetch did not show the "or later" clause; at tag 3.10.0, `c64mem.c` carries "either version 2 of the License, or (at your option) any later version" by the audit in `vice.md`, and `c64.h` is outside that audit): `vice/src/c64/c64mem.c` and `vice/src/c64/c64.h` from the VICE-Team svn mirror, <https://github.com/VICE-Team/svn-mirror/tree/main/vice/src/c64>, fetched 2026-12-06 (revision not recorded: UNCONFIRMED which commit). These are an emulator authors' calibration, "not Commodore specifications".
4. Bauer VIC article section 4 (see `vic-ii-bauer.md`): reading/writing `$00/$01` via the VIC.
5. Secondary: code198x "6510: The C64's Custom Core" <https://code198x.com/vault/hardware/6510/> (summary of VICE comments; not primary). It cites Sheldon Leemon, *Mapping the Commodore 64* (COMPUTE!, 1984), pp. 1-3: locations 0 and 1 (D6510, R6510), bits 6 and 7 "Not connected".

## What the emulator uses it for

CPU reads/writes of `$0000/$0001` (never reach RAM; reads return port registers), derivation of LORAM/HIRAM/CHAREN for the PLA (`c64-pla.md`), datasette lines, and the emulation of the floating bits 6 and 7 that Wolfgang Lorenz's `cpuports` test checks.

## Register behaviour (64doc "Memory Management")

"The 6510 MPU has an integrated I/O port with six I/O lines. This port is accessed through the memory locations 0 and 1. The location 0 is the Data Direction Register for the Peripheral data Register, which is mapped to the other location. When a bit in the DDR is set, the corresponding PR bit controls the state of a corresponding Peripheral line as an output. When it is clear, the state of the Peripheral line is reflected by the Peripheral register."

| Dir (C64) | Line | Function |
|---|---|---|
| out | P5 | Cassette motor control (0 = motor spins) |
| in | P4 | Cassette sense (0 = PLAY button depressed) |
| out | P3 | Cassette write data |
| out | P2 | CHAREN |
| out | P1 | HIRAM |
| out | P0 | LORAM |

"The default value of the DDR register is $2F, so all lines except Cassette sense are outputs. The default PR value is $37 (Datassette motor stopped, and all three memory management lines high). If you turn any memory management line to input, the external pull-up resistors make it to look like it is outputting logical '1'. ... Pulling the -RESET line low resets all Peripheral lines to inputs, thus setting all three processor-driven memory management lines to logical '1' level." (By 64doc, a reset makes every port line an input, and `$2F` and `$37` are the defaults; what `$01` reads right after a reset, before the KERNAL runs, is UNCONFIRMED, as under Open items.)

"The 8502 processor, which is used in the Commodore 128, has seven Peripheral lines in its I/O port." (Not relevant to C64.)

Bits 6 and 7: exist as register bits but have no pin ("Not connected", Leemon via source 5). Bit 3 etc. on SX-64 board are not connected either (VICE comment: "NOTE: CPU port bits 3,4,5 are not connected on the SX64 board").

## Unused bits 6/7: fading ("capacitor") model in VICE

Verbatim comment from VICE `c64mem.c`:

```
/* $00/$01 unused bits emulation
   - There are 2 different unused bits, 1) the output bits, 2) the input bits
   - The output bits can be (re)set when the data-direction is set to output
     for those bits and the output bits will not drop-off to 0.
   - When the data-direction for the unused bits is set to output then the
     unused input bits can be (re)set by writing to them, when set to 1 the
     drop-off timer will start which will cause the unused input bits to drop
     down to 0 in a certain amount of time.
   - When an unused input bit already had the drop-off timer running, and is
     set to 1 again, the drop-off timer will restart.
   - when a an unused bit changes from output to input, and the current output
     bit is 1, the drop-off timer will restart again
    see testprogs/CPU/cpuport for details and tests */
```

Constants from `c64.h`:

```
/* $01 bits 6 and 7 fall-off cycles (1->0), average is about 350 msec for a 6510 */
/* NOTE: the unused bits of the 6510 seem to be much more temperature dependant and the fall-off time decreases quicker and more drastically than on a 8500 */
#define C64_CPU6510_DATA_PORT_FALL_OFF_CYCLES 350000
#define SX64_CPU6510_DATA_PORT_FALL_OFF_CYCLES 1500000   /* bits 3,4,5 on SX-64, "apparently they take a bit longer" */
/* cpuports.prg from the lorenz testsuite will fail when the falloff takes less than 5984 cycles. he explicitly delays by ~1280 cycles */
/* $01 bits 6 and 7 fall-off cycles (1->0), average is about 1500 msec for a 8500 */
#define C64_CPU8500_DATA_PORT_FALL_OFF_CYCLES 1500000
```
VICE adds a random jitter of 0..(fall-off/5) cycles each time the timer is started (`FALLOFF_RANDOM = FALL_OFF_CYCLES / 5`).

Read behaviour in VICE (`zero_read`): `$00` returns `pport.dir_read`; `$01` returns `pport.data_read` where, for bits 6 and 7 whose DDR bit is 0 (input), the value comes from the "capacitor" (`data_set_bit6/7`), which is cleared to 0 when its fall-off clock has passed ("discharge the capacitor"). Write behaviour: writing `$01` while DDR bit 7/6 = 1 stores the bit and (re)starts the timer; changing DDR bit 7/6 (when it was an output) from output to input restarts the timer (`pport.data_set_bit6 = pport.data & 0x40`).

Cycle-accuracy unit: the constants are in CPU cycles (`maincpu_clk`), ~350,000 cycles is about 0.35 s at ~1 MHz.

Direction of drift (1->0 vs 0->1): the VICE sources cited here say 1->0. code198x (secondary) reports a bit written low and then switched to input drifting toward 1 over ~350 ms in one hardware write-up: sources conflict; UNCONFIRMED which is physically right. Use VICE's model (it matches the Lorenz test) unless a test says otherwise.

## Writes to `$00` / `$01` also write RAM

VICE `zero_store` for address 1 does `mem_ram[1] = vicii_read_phi1_lowlevel()` (the `$00` case was not read: UNCONFIRMED): the byte the VIC read in the preceding phi1 is stored into RAM at `$00/$01`, because "the R/W line is still set to low state, and so the byte read by the VIC in the first clock phase will be written to RAM" (Bauer section 4). `$00/$01` can only be read from RAM via tricks (VIC bitmap collision, `$DE00`-area reads on some boards).

## PLA connection

LORAM/HIRAM/CHAREN: `mem_config = ((~pport.dir | pport.data) & 0x7) | (exrom << 3) | (game << 4)` in VICE: an input bit reads as 1 (pull-up) for banking purposes. See `c64-pla.md`.

## Open items

- Hardware-measured polarity and exact drift time of floating bits: UNCONFIRMED (only emulator-author calibration found).
- Value of `$01` immediately after reset on the hardware: UNCONFIRMED. The oracle reads `$17`, with every line an input ([virtualc64-memory.md](virtualc64-memory.md)), and the emulator takes its value ([the CPU's design](../designs/cpu.md), section 8). VirtualC64's soft reset zeroes the data register, while its power-on sets it to `$FF` ([virtualc64-memory.md](virtualc64-memory.md)), and `C64Bus.reset()` and `C64Bus.powerOn()` in `packages/core/src/memory/c64-bus.ts` do the same.
