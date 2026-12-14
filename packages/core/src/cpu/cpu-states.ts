// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The CPU's state numbers and step tables.
//
// Sources: docs/designs/cpu.md sections 3 (the state), 4 (the cycle), 10 (the state numbers) and 11 (the tables). A
// step that implements opcodes adds their `define` call here, in the same change as their cases in `cpu.ts`, so the
// tables never name a state the `switch` lacks.

export const FETCH = 0; // cycle 1 of every instruction
export const OP_RESET = 0x100; // states 0x1001 to 0x1007
export const OP_IRQ = 0x101; // states 0x1012 to 0x1017
export const OP_NMI = 0x102; // states 0x1022 to 0x1027
export const OP_JAM_LOOP = 0x103; // the one state 0x1030
// The cycles of the reset sequence before the read of $FFFC (docs/designs/cpu.md, section 6.5); its twin in the
// oracle's runner is RESET_CYCLES_BEFORE_VECTOR in tools/oracle/src/c64-scope.h.
export const RESET_CYCLES_BEFORE_VECTOR = 5;
// The reset sequence's state that reads $FFFC, the one after those cycles.
export const STATE_RESET_VECTOR = (OP_RESET << 4) | (RESET_CYCLES_BEFORE_VECTOR + 1);
// The last cycles of CLI and SEI, the two steps that act in a cycle RDY holds (docs/designs/cpu.md, section 7).
export const STATE_CLI = 0x582; // the case IMPLIED_CLI of the switch in cpu.ts
export const STATE_SEI = 0x782; // the case IMPLIED_SEI of the switch in cpu.ts
export const STATE_COUNT = 0x1040; // every state is below this
export const KIND_READ = 1; // Cpu6510.kind; 0 before the first cycle
export const KIND_WRITE = 2; // Cpu6510.kind: a write
export const KIND_FETCH = 3; // Cpu6510.kind: an opcode fetch
export const KIND_HELD = 4; // Cpu6510.kind: a cycle RDY held
export const KIND_JAM = 5; // Cpu6510.kind: a cycle of the jam loop
export const LAST_CYCLE = new Uint8Array(256); // each opcode's last cycle, page crossing and taken branch counted; 0 = not implemented
export const VALID_STEP = new Uint8Array(STATE_COUNT); // 1 for each state some instruction reaches
export const WRITE_STEP = new Uint8Array(STATE_COUNT); // 1 for each state that writes

function define(opcodes: readonly number[], lastCycle: number, writeCycles: readonly number[]): void {
  for (const opcode of opcodes) {
    LAST_CYCLE[opcode] = lastCycle;
    for (let c = 2; c <= lastCycle; c++) VALID_STEP[(opcode << 4) | c] = 1;
    for (const c of writeCycles) WRITE_STEP[(opcode << 4) | c] = 1;
  }
}

function definePseudo(first: number, last: number, writeStates: readonly number[]): void {
  for (let s = first; s <= last; s++) VALID_STEP[s] = 1;
  for (const s of writeStates) WRITE_STEP[s] = 1;
}

VALID_STEP[FETCH] = 1;

// The instructions the CPU implements, by the table of docs/designs/cpu.md section 5 each follows.
define(
  [
    0x18, 0x38, 0x58, 0x78, 0xb8, 0xd8, 0xf8, 0xaa, 0xa8, 0x8a, 0x98, 0xba, 0x9a, 0xe8, 0xc8, 0xca, 0x88, 0xea, 0x0a,
    0x2a, 0x4a, 0x6a,
  ],
  2,
  [],
); // implied, accumulator
define([0x09, 0x29, 0x49, 0x69, 0xa0, 0xa2, 0xa9, 0xc0, 0xc9, 0xe0, 0xe9], 2, []); // immediate
define([0x05, 0x25, 0x45, 0x65, 0xa5, 0xc5, 0xe5, 0x24, 0xa4, 0xa6, 0xc4, 0xe4], 3, []); // zero page, read
define([0x85, 0x84, 0x86], 3, [3]); // zero page, write
define([0x06, 0x26, 0x46, 0x66, 0xc6, 0xe6], 5, [4, 5]); // zero page, read-modify-write
define([0x15, 0x35, 0x55, 0x75, 0xb5, 0xd5, 0xf5, 0xb4, 0xb6], 4, []); // zero page indexed, read
define([0x95, 0x94, 0x96], 4, [4]); // zero page indexed, write
define([0x16, 0x36, 0x56, 0x76, 0xd6, 0xf6], 6, [5, 6]); // zero page indexed, read-modify-write
define([0x0d, 0x2d, 0x4d, 0x6d, 0xad, 0xcd, 0xed, 0x2c, 0xac, 0xae, 0xcc, 0xec], 4, []); // absolute, read
define([0x8d, 0x8c, 0x8e], 4, [4]); // absolute, write
define([0x0e, 0x2e, 0x4e, 0x6e, 0xce, 0xee], 6, [5, 6]); // absolute, read-modify-write
define([0x1d, 0x19, 0x3d, 0x39, 0x5d, 0x59, 0x7d, 0x79, 0xbd, 0xb9, 0xdd, 0xd9, 0xfd, 0xf9, 0xbc, 0xbe], 5, []); // absolute indexed, read
define([0x9d, 0x99], 5, [5]); // absolute indexed, write
define([0x1e, 0x3e, 0x5e, 0x7e, 0xde, 0xfe], 7, [6, 7]); // absolute indexed, read-modify-write
define([0x01, 0x21, 0x41, 0x61, 0xa1, 0xc1, 0xe1, 0x11, 0x31, 0x51, 0x71, 0xb1, 0xd1, 0xf1], 6, []); // indirect, read
define([0x81, 0x91], 6, [6]); // indirect, write
define([0x10, 0x30, 0x50, 0x70, 0x90, 0xb0, 0xd0, 0xf0], 4, []); // relative
define([0x48, 0x08], 3, [3]); // PHA, PHP
define([0x68, 0x28], 4, []); // PLA, PLP
define([0x4c], 3, []); // JMP absolute
define([0x6c], 5, []); // JMP indirect
define([0x20], 6, [4, 5]); // JSR
define([0x60], 6, []); // RTS
define([0x40], 6, []); // RTI
define([0x00], 7, [3, 4, 5]); // BRK
define([0x07, 0x27, 0x47, 0x67, 0xc7, 0xe7], 5, [4, 5]); // SLO, RLA, SRE, RRA, DCP, ISC: zero page
define([0x17, 0x37, 0x57, 0x77, 0xd7, 0xf7], 6, [5, 6]); // zero page indexed
define([0x0f, 0x2f, 0x4f, 0x6f, 0xcf, 0xef], 6, [5, 6]); // absolute
define([0x1f, 0x3f, 0x5f, 0x7f, 0xdf, 0xff, 0x1b, 0x3b, 0x5b, 0x7b, 0xdb, 0xfb], 7, [6, 7]); // absolute indexed
define([0x03, 0x23, 0x43, 0x63, 0xc3, 0xe3, 0x13, 0x33, 0x53, 0x73, 0xd3, 0xf3], 8, [7, 8]); // indirect
define([0x87], 3, [3]); // SAX zero page
define([0x97, 0x8f], 4, [4]); // SAX zero page Y, absolute
define([0x83], 6, [6]); // SAX indexed indirect
define([0xa7, 0x04, 0x44, 0x64], 3, []); // LAX, NOP: zero page
define([0xb7, 0xaf, 0x14, 0x34, 0x54, 0x74, 0xd4, 0xf4, 0x0c], 4, []); // LAX, NOP: zero page indexed, absolute
define([0xbf, 0xbb, 0x1c, 0x3c, 0x5c, 0x7c, 0xdc, 0xfc], 5, []); // LAX, LAS, NOP: absolute indexed
define([0xa3, 0xb3], 6, []); // LAX: indirect
define(
  [0x0b, 0x2b, 0x4b, 0x6b, 0xcb, 0xeb, 0x80, 0x82, 0x89, 0xc2, 0xe2, 0x8b, 0xab, 0x1a, 0x3a, 0x5a, 0x7a, 0xda, 0xfa],
  2,
  [],
); // immediate, implied
define([0x93], 6, [6]); // SHA indirect indexed
define([0x9f, 0x9b, 0x9c, 0x9e], 5, [5]); // SHA, TAS, SHY, SHX: absolute indexed
define([0x02, 0x12, 0x22, 0x32, 0x42, 0x52, 0x62, 0x72, 0x92, 0xb2, 0xd2, 0xf2], 6, []); // JAM
definePseudo(0x1001, 0x1007, []); // reset, cycles 1 to 7: no step writes
definePseudo(0x1012, 0x1017, [0x1013, 0x1014, 0x1015]); // IRQ, cycles 2 to 7
definePseudo(0x1022, 0x1027, [0x1023, 0x1024, 0x1025]); // NMI, cycles 2 to 7
definePseudo(0x1030, 0x1030, []); // the jam loop
