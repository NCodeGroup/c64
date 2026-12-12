// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The 256 opcodes of the NMOS 6510.
//
// Sources, each summarized in docs/references/:
// - 6510-cpu.md, source 2: "Documentation for the NMOS 65xx/85xx Instruction Set" (64doc), $Id 1.8 of 1994-06-03,
//   https://ftp.funet.fi/pub/cbm/documents/chipdata/64doc. Its matrix "6510 Instructions by Addressing Modes" gives
//   the mnemonic, the addressing mode and the documented or undocumented mark of every opcode; its timing tables give
//   the cycles of every addressing mode and access class.
// - 6510-unintended-opcodes.md: "NMOS 6510 Unintended Opcodes - no more secrets" v0.98. Its overview table gives the
//   undocumented opcodes' names used here (ISC, ALR and TAS, which 64doc prints as ISB, ASR and SHS), and its
//   "Unstable Opcodes" section names the seven opcodes whose `stability` is not 'stable'.
// - singlestep-tests.md: SingleStepTests 65x02, 6502/v1 at commit 2f6980a. The cycle counts, the number of write
//   cycles and the program counter's advance of every row agree with a sample of at least 549 tests per opcode.
// docs/lookups/README.md lists the rows the sources disagree on and how each is settled.
//
// `cycles` is the count without a penalty. `penalty` 'index' adds one cycle when the index crosses a page; 'branch'
// adds one cycle when the branch is taken and one more when it lands in another page. A JAM opcode fetches the
// opcode and the byte after it and then never ends; its `cycles` is 2. BRK is one byte long and pushes the address
// two bytes after itself.

export type AddressingMode =
  | 'imp'
  | 'acc'
  | 'imm'
  | 'zp'
  | 'zpx'
  | 'zpy'
  | 'abs'
  | 'abx'
  | 'aby'
  | 'ind'
  | 'izx'
  | 'izy'
  | 'rel';

/** What the instruction does on the bus after its operand bytes. */
export type Access = 'none' | 'read' | 'write' | 'rmw' | 'push' | 'pull' | 'flow' | 'branch' | 'jam';

export type Penalty = 'none' | 'index' | 'branch';

/** 'high-byte': SHA, SHX, SHY and TAS. 'magic': ANE and LXA. */
export type Stability = 'stable' | 'high-byte' | 'magic';

export interface Opcode {
  readonly code: number;
  readonly mnemonic: string;
  readonly mode: AddressingMode;
  readonly bytes: number;
  readonly cycles: number;
  readonly penalty: Penalty;
  readonly access: Access;
  readonly documented: boolean;
  readonly stability: Stability;
}

export const MODE_BYTES: Readonly<Record<AddressingMode, number>> = {
  imp: 1,
  acc: 1,
  imm: 2,
  zp: 2,
  zpx: 2,
  zpy: 2,
  abs: 3,
  abx: 3,
  aby: 3,
  ind: 3,
  izx: 2,
  izy: 2,
  rel: 2,
};

function op(
  code: number,
  mnemonic: string,
  mode: AddressingMode,
  cycles: number,
  penalty: Penalty,
  access: Access,
  documented: boolean,
  stability: Stability,
): Opcode {
  return { code, mnemonic, mode, bytes: MODE_BYTES[mode], cycles, penalty, access, documented, stability };
}

export const OPCODES: readonly Opcode[] = [
  op(0x00, 'BRK', 'imp', 7, 'none', 'flow', true, 'stable'),
  op(0x01, 'ORA', 'izx', 6, 'none', 'read', true, 'stable'),
  op(0x02, 'JAM', 'imp', 2, 'none', 'jam', false, 'stable'),
  op(0x03, 'SLO', 'izx', 8, 'none', 'rmw', false, 'stable'),
  op(0x04, 'NOP', 'zp', 3, 'none', 'read', false, 'stable'),
  op(0x05, 'ORA', 'zp', 3, 'none', 'read', true, 'stable'),
  op(0x06, 'ASL', 'zp', 5, 'none', 'rmw', true, 'stable'),
  op(0x07, 'SLO', 'zp', 5, 'none', 'rmw', false, 'stable'),
  op(0x08, 'PHP', 'imp', 3, 'none', 'push', true, 'stable'),
  op(0x09, 'ORA', 'imm', 2, 'none', 'read', true, 'stable'),
  op(0x0a, 'ASL', 'acc', 2, 'none', 'none', true, 'stable'),
  op(0x0b, 'ANC', 'imm', 2, 'none', 'read', false, 'stable'),
  op(0x0c, 'NOP', 'abs', 4, 'none', 'read', false, 'stable'),
  op(0x0d, 'ORA', 'abs', 4, 'none', 'read', true, 'stable'),
  op(0x0e, 'ASL', 'abs', 6, 'none', 'rmw', true, 'stable'),
  op(0x0f, 'SLO', 'abs', 6, 'none', 'rmw', false, 'stable'),
  op(0x10, 'BPL', 'rel', 2, 'branch', 'branch', true, 'stable'),
  op(0x11, 'ORA', 'izy', 5, 'index', 'read', true, 'stable'),
  op(0x12, 'JAM', 'imp', 2, 'none', 'jam', false, 'stable'),
  op(0x13, 'SLO', 'izy', 8, 'none', 'rmw', false, 'stable'),
  op(0x14, 'NOP', 'zpx', 4, 'none', 'read', false, 'stable'),
  op(0x15, 'ORA', 'zpx', 4, 'none', 'read', true, 'stable'),
  op(0x16, 'ASL', 'zpx', 6, 'none', 'rmw', true, 'stable'),
  op(0x17, 'SLO', 'zpx', 6, 'none', 'rmw', false, 'stable'),
  op(0x18, 'CLC', 'imp', 2, 'none', 'none', true, 'stable'),
  op(0x19, 'ORA', 'aby', 4, 'index', 'read', true, 'stable'),
  op(0x1a, 'NOP', 'imp', 2, 'none', 'none', false, 'stable'),
  op(0x1b, 'SLO', 'aby', 7, 'none', 'rmw', false, 'stable'),
  op(0x1c, 'NOP', 'abx', 4, 'index', 'read', false, 'stable'),
  op(0x1d, 'ORA', 'abx', 4, 'index', 'read', true, 'stable'),
  op(0x1e, 'ASL', 'abx', 7, 'none', 'rmw', true, 'stable'),
  op(0x1f, 'SLO', 'abx', 7, 'none', 'rmw', false, 'stable'),
  op(0x20, 'JSR', 'abs', 6, 'none', 'flow', true, 'stable'),
  op(0x21, 'AND', 'izx', 6, 'none', 'read', true, 'stable'),
  op(0x22, 'JAM', 'imp', 2, 'none', 'jam', false, 'stable'),
  op(0x23, 'RLA', 'izx', 8, 'none', 'rmw', false, 'stable'),
  op(0x24, 'BIT', 'zp', 3, 'none', 'read', true, 'stable'),
  op(0x25, 'AND', 'zp', 3, 'none', 'read', true, 'stable'),
  op(0x26, 'ROL', 'zp', 5, 'none', 'rmw', true, 'stable'),
  op(0x27, 'RLA', 'zp', 5, 'none', 'rmw', false, 'stable'),
  op(0x28, 'PLP', 'imp', 4, 'none', 'pull', true, 'stable'),
  op(0x29, 'AND', 'imm', 2, 'none', 'read', true, 'stable'),
  op(0x2a, 'ROL', 'acc', 2, 'none', 'none', true, 'stable'),
  op(0x2b, 'ANC', 'imm', 2, 'none', 'read', false, 'stable'),
  op(0x2c, 'BIT', 'abs', 4, 'none', 'read', true, 'stable'),
  op(0x2d, 'AND', 'abs', 4, 'none', 'read', true, 'stable'),
  op(0x2e, 'ROL', 'abs', 6, 'none', 'rmw', true, 'stable'),
  op(0x2f, 'RLA', 'abs', 6, 'none', 'rmw', false, 'stable'),
  op(0x30, 'BMI', 'rel', 2, 'branch', 'branch', true, 'stable'),
  op(0x31, 'AND', 'izy', 5, 'index', 'read', true, 'stable'),
  op(0x32, 'JAM', 'imp', 2, 'none', 'jam', false, 'stable'),
  op(0x33, 'RLA', 'izy', 8, 'none', 'rmw', false, 'stable'),
  op(0x34, 'NOP', 'zpx', 4, 'none', 'read', false, 'stable'),
  op(0x35, 'AND', 'zpx', 4, 'none', 'read', true, 'stable'),
  op(0x36, 'ROL', 'zpx', 6, 'none', 'rmw', true, 'stable'),
  op(0x37, 'RLA', 'zpx', 6, 'none', 'rmw', false, 'stable'),
  op(0x38, 'SEC', 'imp', 2, 'none', 'none', true, 'stable'),
  op(0x39, 'AND', 'aby', 4, 'index', 'read', true, 'stable'),
  op(0x3a, 'NOP', 'imp', 2, 'none', 'none', false, 'stable'),
  op(0x3b, 'RLA', 'aby', 7, 'none', 'rmw', false, 'stable'),
  op(0x3c, 'NOP', 'abx', 4, 'index', 'read', false, 'stable'),
  op(0x3d, 'AND', 'abx', 4, 'index', 'read', true, 'stable'),
  op(0x3e, 'ROL', 'abx', 7, 'none', 'rmw', true, 'stable'),
  op(0x3f, 'RLA', 'abx', 7, 'none', 'rmw', false, 'stable'),
  op(0x40, 'RTI', 'imp', 6, 'none', 'flow', true, 'stable'),
  op(0x41, 'EOR', 'izx', 6, 'none', 'read', true, 'stable'),
  op(0x42, 'JAM', 'imp', 2, 'none', 'jam', false, 'stable'),
  op(0x43, 'SRE', 'izx', 8, 'none', 'rmw', false, 'stable'),
  op(0x44, 'NOP', 'zp', 3, 'none', 'read', false, 'stable'),
  op(0x45, 'EOR', 'zp', 3, 'none', 'read', true, 'stable'),
  op(0x46, 'LSR', 'zp', 5, 'none', 'rmw', true, 'stable'),
  op(0x47, 'SRE', 'zp', 5, 'none', 'rmw', false, 'stable'),
  op(0x48, 'PHA', 'imp', 3, 'none', 'push', true, 'stable'),
  op(0x49, 'EOR', 'imm', 2, 'none', 'read', true, 'stable'),
  op(0x4a, 'LSR', 'acc', 2, 'none', 'none', true, 'stable'),
  op(0x4b, 'ALR', 'imm', 2, 'none', 'read', false, 'stable'),
  op(0x4c, 'JMP', 'abs', 3, 'none', 'flow', true, 'stable'),
  op(0x4d, 'EOR', 'abs', 4, 'none', 'read', true, 'stable'),
  op(0x4e, 'LSR', 'abs', 6, 'none', 'rmw', true, 'stable'),
  op(0x4f, 'SRE', 'abs', 6, 'none', 'rmw', false, 'stable'),
  op(0x50, 'BVC', 'rel', 2, 'branch', 'branch', true, 'stable'),
  op(0x51, 'EOR', 'izy', 5, 'index', 'read', true, 'stable'),
  op(0x52, 'JAM', 'imp', 2, 'none', 'jam', false, 'stable'),
  op(0x53, 'SRE', 'izy', 8, 'none', 'rmw', false, 'stable'),
  op(0x54, 'NOP', 'zpx', 4, 'none', 'read', false, 'stable'),
  op(0x55, 'EOR', 'zpx', 4, 'none', 'read', true, 'stable'),
  op(0x56, 'LSR', 'zpx', 6, 'none', 'rmw', true, 'stable'),
  op(0x57, 'SRE', 'zpx', 6, 'none', 'rmw', false, 'stable'),
  op(0x58, 'CLI', 'imp', 2, 'none', 'none', true, 'stable'),
  op(0x59, 'EOR', 'aby', 4, 'index', 'read', true, 'stable'),
  op(0x5a, 'NOP', 'imp', 2, 'none', 'none', false, 'stable'),
  op(0x5b, 'SRE', 'aby', 7, 'none', 'rmw', false, 'stable'),
  op(0x5c, 'NOP', 'abx', 4, 'index', 'read', false, 'stable'),
  op(0x5d, 'EOR', 'abx', 4, 'index', 'read', true, 'stable'),
  op(0x5e, 'LSR', 'abx', 7, 'none', 'rmw', true, 'stable'),
  op(0x5f, 'SRE', 'abx', 7, 'none', 'rmw', false, 'stable'),
  op(0x60, 'RTS', 'imp', 6, 'none', 'flow', true, 'stable'),
  op(0x61, 'ADC', 'izx', 6, 'none', 'read', true, 'stable'),
  op(0x62, 'JAM', 'imp', 2, 'none', 'jam', false, 'stable'),
  op(0x63, 'RRA', 'izx', 8, 'none', 'rmw', false, 'stable'),
  op(0x64, 'NOP', 'zp', 3, 'none', 'read', false, 'stable'),
  op(0x65, 'ADC', 'zp', 3, 'none', 'read', true, 'stable'),
  op(0x66, 'ROR', 'zp', 5, 'none', 'rmw', true, 'stable'),
  op(0x67, 'RRA', 'zp', 5, 'none', 'rmw', false, 'stable'),
  op(0x68, 'PLA', 'imp', 4, 'none', 'pull', true, 'stable'),
  op(0x69, 'ADC', 'imm', 2, 'none', 'read', true, 'stable'),
  op(0x6a, 'ROR', 'acc', 2, 'none', 'none', true, 'stable'),
  op(0x6b, 'ARR', 'imm', 2, 'none', 'read', false, 'stable'),
  op(0x6c, 'JMP', 'ind', 5, 'none', 'flow', true, 'stable'),
  op(0x6d, 'ADC', 'abs', 4, 'none', 'read', true, 'stable'),
  op(0x6e, 'ROR', 'abs', 6, 'none', 'rmw', true, 'stable'),
  op(0x6f, 'RRA', 'abs', 6, 'none', 'rmw', false, 'stable'),
  op(0x70, 'BVS', 'rel', 2, 'branch', 'branch', true, 'stable'),
  op(0x71, 'ADC', 'izy', 5, 'index', 'read', true, 'stable'),
  op(0x72, 'JAM', 'imp', 2, 'none', 'jam', false, 'stable'),
  op(0x73, 'RRA', 'izy', 8, 'none', 'rmw', false, 'stable'),
  op(0x74, 'NOP', 'zpx', 4, 'none', 'read', false, 'stable'),
  op(0x75, 'ADC', 'zpx', 4, 'none', 'read', true, 'stable'),
  op(0x76, 'ROR', 'zpx', 6, 'none', 'rmw', true, 'stable'),
  op(0x77, 'RRA', 'zpx', 6, 'none', 'rmw', false, 'stable'),
  op(0x78, 'SEI', 'imp', 2, 'none', 'none', true, 'stable'),
  op(0x79, 'ADC', 'aby', 4, 'index', 'read', true, 'stable'),
  op(0x7a, 'NOP', 'imp', 2, 'none', 'none', false, 'stable'),
  op(0x7b, 'RRA', 'aby', 7, 'none', 'rmw', false, 'stable'),
  op(0x7c, 'NOP', 'abx', 4, 'index', 'read', false, 'stable'),
  op(0x7d, 'ADC', 'abx', 4, 'index', 'read', true, 'stable'),
  op(0x7e, 'ROR', 'abx', 7, 'none', 'rmw', true, 'stable'),
  op(0x7f, 'RRA', 'abx', 7, 'none', 'rmw', false, 'stable'),
  op(0x80, 'NOP', 'imm', 2, 'none', 'read', false, 'stable'),
  op(0x81, 'STA', 'izx', 6, 'none', 'write', true, 'stable'),
  op(0x82, 'NOP', 'imm', 2, 'none', 'read', false, 'stable'),
  op(0x83, 'SAX', 'izx', 6, 'none', 'write', false, 'stable'),
  op(0x84, 'STY', 'zp', 3, 'none', 'write', true, 'stable'),
  op(0x85, 'STA', 'zp', 3, 'none', 'write', true, 'stable'),
  op(0x86, 'STX', 'zp', 3, 'none', 'write', true, 'stable'),
  op(0x87, 'SAX', 'zp', 3, 'none', 'write', false, 'stable'),
  op(0x88, 'DEY', 'imp', 2, 'none', 'none', true, 'stable'),
  op(0x89, 'NOP', 'imm', 2, 'none', 'read', false, 'stable'),
  op(0x8a, 'TXA', 'imp', 2, 'none', 'none', true, 'stable'),
  op(0x8b, 'ANE', 'imm', 2, 'none', 'read', false, 'magic'),
  op(0x8c, 'STY', 'abs', 4, 'none', 'write', true, 'stable'),
  op(0x8d, 'STA', 'abs', 4, 'none', 'write', true, 'stable'),
  op(0x8e, 'STX', 'abs', 4, 'none', 'write', true, 'stable'),
  op(0x8f, 'SAX', 'abs', 4, 'none', 'write', false, 'stable'),
  op(0x90, 'BCC', 'rel', 2, 'branch', 'branch', true, 'stable'),
  op(0x91, 'STA', 'izy', 6, 'none', 'write', true, 'stable'),
  op(0x92, 'JAM', 'imp', 2, 'none', 'jam', false, 'stable'),
  op(0x93, 'SHA', 'izy', 6, 'none', 'write', false, 'high-byte'),
  op(0x94, 'STY', 'zpx', 4, 'none', 'write', true, 'stable'),
  op(0x95, 'STA', 'zpx', 4, 'none', 'write', true, 'stable'),
  op(0x96, 'STX', 'zpy', 4, 'none', 'write', true, 'stable'),
  op(0x97, 'SAX', 'zpy', 4, 'none', 'write', false, 'stable'),
  op(0x98, 'TYA', 'imp', 2, 'none', 'none', true, 'stable'),
  op(0x99, 'STA', 'aby', 5, 'none', 'write', true, 'stable'),
  op(0x9a, 'TXS', 'imp', 2, 'none', 'none', true, 'stable'),
  op(0x9b, 'TAS', 'aby', 5, 'none', 'write', false, 'high-byte'),
  op(0x9c, 'SHY', 'abx', 5, 'none', 'write', false, 'high-byte'),
  op(0x9d, 'STA', 'abx', 5, 'none', 'write', true, 'stable'),
  op(0x9e, 'SHX', 'aby', 5, 'none', 'write', false, 'high-byte'),
  op(0x9f, 'SHA', 'aby', 5, 'none', 'write', false, 'high-byte'),
  op(0xa0, 'LDY', 'imm', 2, 'none', 'read', true, 'stable'),
  op(0xa1, 'LDA', 'izx', 6, 'none', 'read', true, 'stable'),
  op(0xa2, 'LDX', 'imm', 2, 'none', 'read', true, 'stable'),
  op(0xa3, 'LAX', 'izx', 6, 'none', 'read', false, 'stable'),
  op(0xa4, 'LDY', 'zp', 3, 'none', 'read', true, 'stable'),
  op(0xa5, 'LDA', 'zp', 3, 'none', 'read', true, 'stable'),
  op(0xa6, 'LDX', 'zp', 3, 'none', 'read', true, 'stable'),
  op(0xa7, 'LAX', 'zp', 3, 'none', 'read', false, 'stable'),
  op(0xa8, 'TAY', 'imp', 2, 'none', 'none', true, 'stable'),
  op(0xa9, 'LDA', 'imm', 2, 'none', 'read', true, 'stable'),
  op(0xaa, 'TAX', 'imp', 2, 'none', 'none', true, 'stable'),
  op(0xab, 'LXA', 'imm', 2, 'none', 'read', false, 'magic'),
  op(0xac, 'LDY', 'abs', 4, 'none', 'read', true, 'stable'),
  op(0xad, 'LDA', 'abs', 4, 'none', 'read', true, 'stable'),
  op(0xae, 'LDX', 'abs', 4, 'none', 'read', true, 'stable'),
  op(0xaf, 'LAX', 'abs', 4, 'none', 'read', false, 'stable'),
  op(0xb0, 'BCS', 'rel', 2, 'branch', 'branch', true, 'stable'),
  op(0xb1, 'LDA', 'izy', 5, 'index', 'read', true, 'stable'),
  op(0xb2, 'JAM', 'imp', 2, 'none', 'jam', false, 'stable'),
  op(0xb3, 'LAX', 'izy', 5, 'index', 'read', false, 'stable'),
  op(0xb4, 'LDY', 'zpx', 4, 'none', 'read', true, 'stable'),
  op(0xb5, 'LDA', 'zpx', 4, 'none', 'read', true, 'stable'),
  op(0xb6, 'LDX', 'zpy', 4, 'none', 'read', true, 'stable'),
  op(0xb7, 'LAX', 'zpy', 4, 'none', 'read', false, 'stable'),
  op(0xb8, 'CLV', 'imp', 2, 'none', 'none', true, 'stable'),
  op(0xb9, 'LDA', 'aby', 4, 'index', 'read', true, 'stable'),
  op(0xba, 'TSX', 'imp', 2, 'none', 'none', true, 'stable'),
  op(0xbb, 'LAS', 'aby', 4, 'index', 'read', false, 'stable'),
  op(0xbc, 'LDY', 'abx', 4, 'index', 'read', true, 'stable'),
  op(0xbd, 'LDA', 'abx', 4, 'index', 'read', true, 'stable'),
  op(0xbe, 'LDX', 'aby', 4, 'index', 'read', true, 'stable'),
  op(0xbf, 'LAX', 'aby', 4, 'index', 'read', false, 'stable'),
  op(0xc0, 'CPY', 'imm', 2, 'none', 'read', true, 'stable'),
  op(0xc1, 'CMP', 'izx', 6, 'none', 'read', true, 'stable'),
  op(0xc2, 'NOP', 'imm', 2, 'none', 'read', false, 'stable'),
  op(0xc3, 'DCP', 'izx', 8, 'none', 'rmw', false, 'stable'),
  op(0xc4, 'CPY', 'zp', 3, 'none', 'read', true, 'stable'),
  op(0xc5, 'CMP', 'zp', 3, 'none', 'read', true, 'stable'),
  op(0xc6, 'DEC', 'zp', 5, 'none', 'rmw', true, 'stable'),
  op(0xc7, 'DCP', 'zp', 5, 'none', 'rmw', false, 'stable'),
  op(0xc8, 'INY', 'imp', 2, 'none', 'none', true, 'stable'),
  op(0xc9, 'CMP', 'imm', 2, 'none', 'read', true, 'stable'),
  op(0xca, 'DEX', 'imp', 2, 'none', 'none', true, 'stable'),
  op(0xcb, 'SBX', 'imm', 2, 'none', 'read', false, 'stable'),
  op(0xcc, 'CPY', 'abs', 4, 'none', 'read', true, 'stable'),
  op(0xcd, 'CMP', 'abs', 4, 'none', 'read', true, 'stable'),
  op(0xce, 'DEC', 'abs', 6, 'none', 'rmw', true, 'stable'),
  op(0xcf, 'DCP', 'abs', 6, 'none', 'rmw', false, 'stable'),
  op(0xd0, 'BNE', 'rel', 2, 'branch', 'branch', true, 'stable'),
  op(0xd1, 'CMP', 'izy', 5, 'index', 'read', true, 'stable'),
  op(0xd2, 'JAM', 'imp', 2, 'none', 'jam', false, 'stable'),
  op(0xd3, 'DCP', 'izy', 8, 'none', 'rmw', false, 'stable'),
  op(0xd4, 'NOP', 'zpx', 4, 'none', 'read', false, 'stable'),
  op(0xd5, 'CMP', 'zpx', 4, 'none', 'read', true, 'stable'),
  op(0xd6, 'DEC', 'zpx', 6, 'none', 'rmw', true, 'stable'),
  op(0xd7, 'DCP', 'zpx', 6, 'none', 'rmw', false, 'stable'),
  op(0xd8, 'CLD', 'imp', 2, 'none', 'none', true, 'stable'),
  op(0xd9, 'CMP', 'aby', 4, 'index', 'read', true, 'stable'),
  op(0xda, 'NOP', 'imp', 2, 'none', 'none', false, 'stable'),
  op(0xdb, 'DCP', 'aby', 7, 'none', 'rmw', false, 'stable'),
  op(0xdc, 'NOP', 'abx', 4, 'index', 'read', false, 'stable'),
  op(0xdd, 'CMP', 'abx', 4, 'index', 'read', true, 'stable'),
  op(0xde, 'DEC', 'abx', 7, 'none', 'rmw', true, 'stable'),
  op(0xdf, 'DCP', 'abx', 7, 'none', 'rmw', false, 'stable'),
  op(0xe0, 'CPX', 'imm', 2, 'none', 'read', true, 'stable'),
  op(0xe1, 'SBC', 'izx', 6, 'none', 'read', true, 'stable'),
  op(0xe2, 'NOP', 'imm', 2, 'none', 'read', false, 'stable'),
  op(0xe3, 'ISC', 'izx', 8, 'none', 'rmw', false, 'stable'),
  op(0xe4, 'CPX', 'zp', 3, 'none', 'read', true, 'stable'),
  op(0xe5, 'SBC', 'zp', 3, 'none', 'read', true, 'stable'),
  op(0xe6, 'INC', 'zp', 5, 'none', 'rmw', true, 'stable'),
  op(0xe7, 'ISC', 'zp', 5, 'none', 'rmw', false, 'stable'),
  op(0xe8, 'INX', 'imp', 2, 'none', 'none', true, 'stable'),
  op(0xe9, 'SBC', 'imm', 2, 'none', 'read', true, 'stable'),
  op(0xea, 'NOP', 'imp', 2, 'none', 'none', true, 'stable'),
  op(0xeb, 'SBC', 'imm', 2, 'none', 'read', false, 'stable'),
  op(0xec, 'CPX', 'abs', 4, 'none', 'read', true, 'stable'),
  op(0xed, 'SBC', 'abs', 4, 'none', 'read', true, 'stable'),
  op(0xee, 'INC', 'abs', 6, 'none', 'rmw', true, 'stable'),
  op(0xef, 'ISC', 'abs', 6, 'none', 'rmw', false, 'stable'),
  op(0xf0, 'BEQ', 'rel', 2, 'branch', 'branch', true, 'stable'),
  op(0xf1, 'SBC', 'izy', 5, 'index', 'read', true, 'stable'),
  op(0xf2, 'JAM', 'imp', 2, 'none', 'jam', false, 'stable'),
  op(0xf3, 'ISC', 'izy', 8, 'none', 'rmw', false, 'stable'),
  op(0xf4, 'NOP', 'zpx', 4, 'none', 'read', false, 'stable'),
  op(0xf5, 'SBC', 'zpx', 4, 'none', 'read', true, 'stable'),
  op(0xf6, 'INC', 'zpx', 6, 'none', 'rmw', true, 'stable'),
  op(0xf7, 'ISC', 'zpx', 6, 'none', 'rmw', false, 'stable'),
  op(0xf8, 'SED', 'imp', 2, 'none', 'none', true, 'stable'),
  op(0xf9, 'SBC', 'aby', 4, 'index', 'read', true, 'stable'),
  op(0xfa, 'NOP', 'imp', 2, 'none', 'none', false, 'stable'),
  op(0xfb, 'ISC', 'aby', 7, 'none', 'rmw', false, 'stable'),
  op(0xfc, 'NOP', 'abx', 4, 'index', 'read', false, 'stable'),
  op(0xfd, 'SBC', 'abx', 4, 'index', 'read', true, 'stable'),
  op(0xfe, 'INC', 'abx', 7, 'none', 'rmw', true, 'stable'),
  op(0xff, 'ISC', 'abx', 7, 'none', 'rmw', false, 'stable'),
];

/**
 * The value ANE ($8B) and LXA ($AB) OR into the accumulator. `harte` is the one value that satisfies all 10,000
 * tests of 8b.json and of ab.json in SingleStepTests 6502/v1; `oracle` is the constant in VirtualC64's Peddle at
 * v6.2. `aneDefault` and `lxaDefault` are the product's defaults (ADR-1021, ADR-1028): `aneDefault` meets both
 * programs 6510-unintended-opcodes.md names, and `lxaDefault` is none of the nine constants Wizball crashes with
 * (vice-testprogs.md, "The magic constants of ANE and LXA").
 */
export const MAGIC = {
  aneDefault: 0xef,
  lxaDefault: 0xee,
  harte: 0xee,
  oracle: 0xee,
} as const;
