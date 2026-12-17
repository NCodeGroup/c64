// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The state layout: the block header, the scheduler's slots, the offsets of the `CLK `, `CPU `, `VIC `, `MEM `, `CIA1`,
// `CIA2`, `INP `, `SID ` and `SIDW` blocks, the last two as docs/designs/sid.md section 7 gives them, and a sketched
// size for every other block.
//
// Sources: docs/designs/emulator-design.md section 4.5 (the block header, the FourCCs, the order of the blocks),
// section 3 (the slots), docs/designs/cpu.md section 3 (the `CPU ` block) and section 8 (the `MEM ` block),
// docs/designs/vic-ii.md section 3 (the `VIC ` block), docs/references/virtualc64-cia.md (the `CIA1` and `CIA2` blocks)
// and ADR-1007 (each chip keeps its state in one block at offsets from this file). A FourCC constant is its four ASCII
// characters with the first in the most significant byte. A layout change raises the block's version in the same
// change.

// The block header, 16 bytes at the start of every block.
export const BLOCK_FOURCC = 0; // Uint32
export const BLOCK_VERSION = 4; // Uint16
export const BLOCK_LENGTH = 8; // Uint32
export const BLOCK_HEADER_SIZE = 16;

// The scheduler's slots (design section 3).
export const SLOT_SID_FLUSH = 0;
export const SLOT_INPUT_LATCH = 1;
export const SLOT_TOD1 = 2;
export const SLOT_TOD2 = 3;
export const SLOT_PORT_FADE6 = 4;
export const SLOT_PORT_FADE7 = 5;
export const SLOT_TAPE_PULSE = 6;
export const SLOT_INJECT = 7;
export const SLOT_DRIVE8 = 8;
export const SLOT_DRIVE9 = 9;
export const SLOT_EXPANSION = 10;
export const SLOT_LIGHT_PEN = 11;
export const SLOT_COUNT = 32;

// The `CLK ` block, layout version 1 (design section 4.5): the cycle counter, the 32 due cycles, the two drive
// accumulators and the three line numbers.
export const CLK_FOURCC = 0x434c4b20;
export const CLK_VERSION = 1;
export const CLK_SIZE = 296;
export const CLK_CYCLE = 16; // Float64
export const CLK_DUE = 24; // Float64 x SLOT_COUNT
export const CLK_DRIVE8_ACC = 280; // Uint32
export const CLK_DRIVE9_ACC = 284; // Uint32
export const CLK_IRQ_LINE = 288; // Uint8
export const CLK_NMI_LINE = 289; // Uint8
export const CLK_BA_LOW = 290; // Uint8

// The `CPU ` block, layout version 1 (docs/designs/cpu.md section 3).
export const CPU_FOURCC = 0x43505520;
export const CPU_VERSION = 1;
export const CPU_SIZE = 48;
export const CPU_PC = 16; // Uint16
export const CPU_PC0 = 18; // Uint16
export const CPU_STATE = 20; // Uint16
export const CPU_AD = 22; // Uint16
export const CPU_ADDR = 24; // Uint16
export const CPU_A = 28; // Uint8
export const CPU_X = 29;
export const CPU_Y = 30;
export const CPU_S = 31;
export const CPU_P = 32;
export const CPU_D = 33;
export const CPU_PTR = 34;
export const CPU_CROSS = 35;
export const CPU_IRQ_SEEN = 36;
export const CPU_NMI_SEEN = 37;
export const CPU_NMI_LEVEL = 38;
export const CPU_DO_IRQ = 39;
export const CPU_DO_NMI = 40;
export const CPU_HELD = 41;
export const CPU_JAMMED = 42;
export const CPU_KIND = 43;
export const CPU_DATA = 44;

// The `VIC ` block, layout version 6 (docs/designs/vic-ii.md section 3).
export const VIC_FOURCC = 0x56494320;
export const VIC_VERSION = 6;
export const VIC_SIZE = 368;
export const VIC_RASTER = 16; // Uint16
export const VIC_LINE = 18; // Uint16
export const VIC_VC = 20; // Uint16
export const VIC_VC_BASE = 22; // Uint16
export const VIC_REGS = 24; // Uint8 x 64
export const VIC_LINE_CYCLE = 88; // Uint8
export const VIC_IRR = 89;
export const VIC_IMR = 90;
export const VIC_RASTER_MATCH = 91;
export const VIC_BAD_LINE = 92;
export const VIC_DEN_SEEN = 93;
export const VIC_BA_COUNT = 94;
export const VIC_LAST_PHI1 = 95;
export const VIC_REFRESH = 96;
export const VIC_SPRITE_DMA = 97;
export const VIC_RC = 98;
export const VIC_VMLI = 99;
export const VIC_DISPLAY_STATE = 100;
export const VIC_MATRIX = 101; // Uint8 x 40: the video matrix line
export const VIC_COLOR_LINE = 141; // Uint8 x 40: the colour line
export const VIC_MATRIX_SIZE = 40;
export const VIC_REGS_PENDING = 181; // Uint8: 1 from a register write to the end of the next step
export const VIC_SR_DATA = 182; // Uint8: the graphics sequencer's shift register
export const VIC_SR_CHAR = 183; // Uint8: the video matrix byte of the character being shifted out
export const VIC_SR_COLOR = 184; // Uint8: its colour nibble
export const VIC_G1 = 185; // Uint8 x 3: the newest g-access's byte, video matrix byte, and colour nibble and fresh bit
export const VIC_G2 = 188; // Uint8 x 3: the same, one cycle older
export const VIC_REGS_DELAYED = 191; // Uint8 x 64: the registers one step behind VIC_REGS
export const VIC_BORDER = 255; // Uint8: the border unit's main and vertical flip-flops and the vertical set condition
export const VIC_SR_MC_FLOP = 256; // Uint8: the multicolour flip-flop, 1 where a pixel takes two new bits
export const VIC_SR_COLOR_BITS = 257; // Uint8: the colour bits of the pixel drawn last
export const VIC_LP_X = 258; // Uint8: LPX, $D013, the light pen's latched X coordinate divided by 2
export const VIC_LP_Y = 259; // Uint8: LPY, $D014, the low 8 bits of its latched raster line
export const VIC_LP_LINES = 260; // Uint8: the sources that pull LP low, LP_CIA1 and LP_PEN of vic.ts
export const VIC_LP_EDGE = 261; // Uint8: 1 from a falling edge of LP to the end of the next step
export const VIC_LP_TRIGGERED = 262; // Uint8: 1 from the frame's light pen trigger to the end of the frame
export const VIC_SPRITE_COUNT = 8;
export const VIC_SPRITE_MC = 263; // Uint8 x 8: each sprite's MC, 6 bits
export const VIC_SPRITE_MC_BASE = 271; // Uint8 x 8: each sprite's MCBASE, 6 bits
export const VIC_SPRITE_POINTER = 279; // Uint8 x 8: the byte each sprite's p-access read
export const VIC_SPRITE_DATA = 287; // Uint8 x 24: the three bytes each sprite's s-accesses read, sprite 0's first
export const VIC_SPRITE_DATA_SIZE = 24;
export const VIC_SPRITE_SR = 311; // Uint8 x 32: each sprite's shift register, four bytes with the lowest first
export const VIC_SPRITE_SR_SIZE = 32;
export const VIC_SPRITE_COLOR_BITS = 343; // Uint8 x 8: the colour bits of the pixel each sprite drew last
export const VIC_SPRITE_SR_ACTIVE = 351; // Uint8: one bit per sprite whose shift register runs
export const VIC_SPRITE_MC_FLOP = 352; // Uint8: one bit per sprite, its multicolour flip-flop
export const VIC_SPRITE_X_FLOP = 353; // Uint8: one bit per sprite, its X expansion flip-flop
export const VIC_SPRITE_DISPLAY = 354; // Uint8: one bit per sprite whose display is on
export const VIC_SPRITE_DISPLAY_DELAYED = 355; // Uint8: VIC_SPRITE_DISPLAY one step behind
export const VIC_SPRITE_EXP = 356; // Uint8: one bit per sprite, its Y expansion flip-flop
export const VIC_SPRITE_CRUNCH = 357; // Uint8: the bits of $D017 a write cleared whose flip-flops were clear
export const VIC_SPRITE_COLLISION = 358; // Uint8: $D01E, the sprite-sprite collisions
export const VIC_DATA_COLLISION = 359; // Uint8: $D01F, the sprite-data collisions
export const VIC_COLLISION_CLEAR = 360; // Uint8: the collision registers a read clears, and $D01E's hold
export const VIC_BUS_PHI2 = 361; // Uint8: the byte on the data bus in the second phase

// The `MEM ` block, layout version 1 (docs/designs/cpu.md section 8): RAM, colour RAM, the processor port, the
// cartridge port's GAME and EXROM lines and the VIC-II's bank bits.
export const MEM_FOURCC = 0x4d454d20;
export const MEM_VERSION = 1;
export const MEM_SIZE = 66584;
export const MEM_RAM = 16; // Uint8 x 65,536
export const MEM_RAM_SIZE = 65536;
export const MEM_COLOR_RAM = 65552; // Uint8 x 1,024
export const MEM_COLOR_RAM_SIZE = 1024;
export const MEM_PORT_DIRECTION = 66576; // Uint8
export const MEM_PORT_DATA = 66577;
export const MEM_PORT_CHARGE = 66578;
export const MEM_GAME = 66579;
export const MEM_EXROM = 66580;
export const MEM_VIC_BANK = 66581;

// The `CIA1` and `CIA2` blocks, layout version 4: the oracle's CIA and TOD fields (docs/references/virtualc64-cia.md,
// "State"), its 64-bit pipeline as two Int32 words, and the time of day as twelve BCD bytes; the scheduler's slot and
// CIA_TOD_LATE hold the mains' next pulse, and CIA_TOD_DIV is the divider that turns pulses into tenths, VICE's
// (docs/references/vice-cia-tod.md, ADR-1025, ADR-1029). The serial register's fields are VICE's
// (docs/references/cia-6526.md, "Serial port (SDR)").
export const CIA1_FOURCC = 0x43494131;
export const CIA2_FOURCC = 0x43494132;
export const CIA_VERSION = 4;
export const CIA_SIZE = 88;
export const CIA_DELAY_LO = 16; // Int32
export const CIA_DELAY_HI = 20;
export const CIA_FEED_LO = 24;
export const CIA_FEED_HI = 28;
export const CIA_SDR_DELAY = 32; // the serial register's delay line, VICE's sdr_delay
export const CIA_COUNTER_A = 36; // Uint16
export const CIA_COUNTER_B = 38;
export const CIA_LATCH_A = 40;
export const CIA_LATCH_B = 42;
export const CIA_TOD = 44; // Uint8 x 12: the time, its latch and the alarm
export const CIA_TOD_SIZE = 12;
export const CIA_CRA = 56; // Uint8
export const CIA_CRB = 57;
export const CIA_ICR = 58;
export const CIA_ICR_ACK = 59;
export const CIA_IMR = 60;
export const CIA_PB67_MODE = 61;
export const CIA_PB67_OUT = 62;
export const CIA_PB67_TOGGLE = 63;
export const CIA_PRA = 64;
export const CIA_PRB = 65;
export const CIA_DDRA = 66;
export const CIA_DDRB = 67;
export const CIA_PA = 68;
export const CIA_PB = 69;
export const CIA_SDR = 70;
export const CIA_SR_BITS = 71; // the half-bits the serial register has left to shift, 0 to 17
export const CIA_SDR_VALID = 72;
export const CIA_SDR_FORCE_FINISH = 73;
export const CIA_CNT_OUT = 74;
export const CIA_CNT = 75;
export const CIA_INT = 76;
export const CIA_TOD_FROZEN = 77;
export const CIA_TOD_STOPPED = 78;
export const CIA_TOD_MATCHING = 79;
export const CIA_TOD_LATE = 80; // the cycles a due pulse waits for its raster line to end; 0 while none waits
export const CIA_TOD_DIV = 81; // the divider: the pulses counted since it last stood at 0, 0 to 5

// The `INP ` block, layout version 1 (design section 4.3): the latched input block, its sixteen Int32 words in the
// order of `ctl` words 16 to 31.
export const INP_FOURCC = 0x494e5020;
export const INP_VERSION = 1;
export const INP_SIZE = 80;
export const INP_WORDS = 16; // Int32 x INP_WORD_COUNT
export const INP_WORD_COUNT = 16;

// The `SID ` block, layout version 1 (docs/designs/sid.md section 7): what the core keeps of its SIDs outside the
// engine. Bytes 140 to 143 are reserved.
export const SID_FOURCC = 0x53494420;
export const SID_VERSION = 1;
export const SID_SIZE = 144;
export const SID_MAX = 3; // the most SIDs the module holds
export const SID_PAN = 16; // Float32 x SID_PAN_COUNT: left, then right, for each SID
export const SID_PAN_COUNT = 6;
export const SID_COUNT = 40; // Uint8: the number of SIDs, 1 to SID_MAX
export const SID_MODEL = 41; // Uint8 x SID_MAX: 0 a 6581, 1 an 8580
export const SID_REGS = 44; // Uint8 x SID_REGS_SIZE: the last value written to each register
export const SID_REGS_PER_SID = 32;
export const SID_REGS_SIZE = 96;

// The `SIDW` block, layout version 1 (docs/designs/sid.md section 7; ADR-1043): the image of the SID module's state
// region, its 24-byte header, then 33,400 bytes for each SID that the core copies whole and never reads.
export const SIDW_FOURCC = 0x53494457;
export const SIDW_VERSION = 1;
export const SIDW_SIZE = 100240;
export const SIDW_CLOCK = 16; // Float64: the clock in Hz
export const SIDW_SAMPLE_RATE = 24; // Float64: the sample rate in Hz
export const SIDW_COUNT = 32; // Uint32: the number of SIDs, 0 in the power-on image
export const SIDW_ENGINE_BYTES = 36; // Uint32: the engine's bytes for each SID
export const SIDW_SIDS = 40; // Uint8 x SID_MAX x SIDW_SID_SIZE: each SID's engine state, noise words and pan
export const SIDW_SID_SIZE = 33400;

// Sketched blocks: each size is an estimate that its chip's design document replaces (ADR-1007, consequences).

// `DRV8`, `DRV9` sketch: 16 header + 48 for the 6502 + 2,048 RAM + 2 x 64 for the VIAs + 64 (design section 4.5).
export const DRV8_FOURCC = 0x44525638;
export const DRV9_FOURCC = 0x44525639;
export const DRV_SIZE_SKETCH = 2304;

// `DSK8`, `DSK9` sketch: 16 header + 84 half-tracks x 7,928 bytes + 84 x 4 + 16 (docs/references/formats-disk.md).
export const DSK8_FOURCC = 0x44534b38;
export const DSK9_FOURCC = 0x44534b39;
export const DSK_SIZE_SKETCH = 666320;

// `TAPE` sketch: 64 bytes, an estimate, the image not included.
export const TAPE_FOURCC = 0x54415045;
export const TAPE_SIZE_SKETCH = 64;

// `CART` sketch: 16 header + 1,048,576 image + 240 (design section 5).
export const CART_FOURCC = 0x43415254;
export const CART_SIZE_SKETCH = 1048832;

// `REU ` sketch: 16 header + 16,777,216 image + 48 (design section 5).
export const REU_FOURCC = 0x52455520;
export const REU_SIZE_SKETCH = 16777280;
