// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Runs one of VICE's test programs on the whole machine as VICE's autostart starts it: boots the ROMs to READY, puts
// the program into RAM at $0801, sets BASIC's VARTAB one past it, feeds RUN and RETURN into the keyboard buffer, and
// stops at the program's first write to the debug cartridge's register, $D7FF, $00 when it passed, or at the cycle
// limit, counted from power-on as VICE's -limitcycles counts it (docs/references/vice-testprogs.md, "The CPU, CIA and
// interrupt programs"; docs/references/c64-memory-map.md, "BASIC's pointers and the keyboard buffer").

import { OPCODES } from '../../docs/lookups/opcodes.ts';
import { KIND_FETCH, KIND_WRITE } from '../../packages/core/src/cpu/cpu-states.ts';
import { C64Machine, NO_DEBUG_EXIT, type RomSet, STOP_DEBUG_CART, STOP_JAM } from '../../packages/core/src/index.ts';
import { bootToReady, EARLY_STOPS, screen } from '../machine-helpers.ts';

/** The address every program of the list loads at (vice-testprogs.md). */
export const VICE_LOAD_ADDRESS = 0x0801;
/** VARTAB, BASIC's pointer to its variables, one past the program: low byte, then high byte (c64-memory-map.md). */
export const VARTAB = 0x2d;
/** KEYD, the KERNAL's keyboard buffer (c64-memory-map.md). */
export const KEYBOARD_BUFFER = 0x0277;
/** The number of keys in the keyboard buffer (c64-memory-map.md). */
export const KEYBOARD_COUNT = 0xc6;
/** R, U, N and RETURN: the run command VICE's autostart feeds into the keyboard buffer (vice-testprogs.md). */
export const RUN_COMMAND: readonly number[] = [0x52, 0x55, 0x4e, 0x0d];

/** JSR, whose operand is the address of the subroutine it calls (docs/lookups/opcodes.ts). */
const JSR = ((entry) => {
  if (!entry) {
    throw new Error('JSR is missing from the opcode table');
  }
  return entry;
})(OPCODES.find((o) => o.mnemonic === 'JSR'));

/** The CIA of a line of the list: `old`, the 6526, or `new`, the 8521 without the timer B bug (VICE's `cia-new`). */
export type ViceCia = 'old' | 'new';

/** How a run ended: at a write to $D7FF, at the cycle limit, or at a jam of the CPU. */
export type ViceEnd = 'exit' | 'limit' | 'jam';

/** The result of one run. */
export interface ViceRun {
  /** The first byte written to $D7FF, or `NO_DEBUG_EXIT`. */
  readonly exit: number;
  /** How the run ended. */
  readonly ended: ViceEnd;
  /** The master counter when the run ended: the cycles from power-on. */
  readonly cycles: number;
  /** Screen RAM as `screen` reads it when the run ended. */
  readonly screen: string[];
}

/**
 * A machine with `roms` and both CIAs of the model `cia` names, booted to READY, with `prg`, a PRG file (its load
 * address, low byte first, then its bytes), in RAM, RUN in the keyboard buffer and the debug cartridge plugged in.
 */
export function startVice(roms: RomSet, prg: Uint8Array, cia: ViceCia): C64Machine {
  if (prg.length < 3) throw new RangeError(`a PRG of ${prg.length} bytes holds no program`);
  const load = (prg[0] ?? 0) | ((prg[1] ?? 0) << 8);
  if (load !== VICE_LOAD_ADDRESS) throw new RangeError(`the PRG loads at $${load.toString(16)}, not at $0801`);
  const m = new C64Machine();
  m.setRoms(roms);
  if (cia === 'new') {
    for (const chip of [m.cia1, m.cia2]) {
      chip.model = '8521';
      chip.timerBBug = false;
    }
  }
  m.powerOn();
  bootToReady(m);
  const body = prg.subarray(2);
  const end = load + body.length;
  m.poke(load, body);
  m.poke(VARTAB, Uint8Array.of(end & 0xff, end >> 8));
  m.poke(KEYBOARD_BUFFER, Uint8Array.from(RUN_COMMAND));
  m.poke(KEYBOARD_COUNT, Uint8Array.of(RUN_COMMAND.length));
  m.setDebugCartridge(true);
  return m;
}

/** Runs `prg` as `startVice` starts it until it writes $D7FF, the CPU jams or the master counter reaches `limit`. */
export function runVice(roms: RomSet, prg: Uint8Array, cia: ViceCia, limit: number): ViceRun {
  return runStarted(startVice(roms, prg, cia), limit);
}

/** Runs `m`, as `startVice` leaves it, until its program writes $D7FF, the CPU jams or the counter reaches `limit`. */
export function runStarted(m: C64Machine, limit: number): ViceRun {
  let stop = 0;
  while (stop === 0 && m.cycle < limit) stop = m.run(limit - m.cycle) & EARLY_STOPS;
  const ended: ViceEnd = (stop & STOP_DEBUG_CART) !== 0 ? 'exit' : (stop & STOP_JAM) !== 0 ? 'jam' : 'limit';
  return { exit: ended === 'exit' ? m.debugExit : NO_DEBUG_EXIT, ended, cycles: m.cycle, screen: screen(m) };
}

/**
 * Runs `m`, as `startVice` leaves it, one cycle at a time until the program's first call of a subroutine of its own
 * returns: the first JSR it fetches at an address from VICE_LOAD_ADDRESS up to VARTAB whose operand is in that range
 * too, then the first opcode fetch at the address after that JSR. Returns the cycle before that fetch, `r` of
 * docs/references/vice-cia-tod.md, "The hzsync programs"; throws where the master counter reaches `limit` first.
 */
export function firstReturn(m: C64Machine, limit: number): number {
  const ram = m.bus.ram;
  const end = ram[VARTAB]! | (ram[VARTAB + 1]! << 8);
  const own = (address: number) => address >= VICE_LOAD_ADDRESS && address < end;
  const cpu = m.cpu;
  let after = -1;
  while (m.cycle < limit) {
    m.run(1);
    if (cpu.kind !== KIND_FETCH) continue;
    if (after >= 0) {
      // run(1) ends after the fetch's cycle, m.cycle - 1, so `r` is the cycle before it.
      if (cpu.addr === after) return m.cycle - 2;
    } else if (cpu.data === JSR.code && own(cpu.addr) && own(ram[cpu.addr + 1]! | (ram[cpu.addr + 2]! << 8))) {
      after = cpu.addr + JSR.bytes;
    }
  }
  throw new Error(`no subroutine of the program returned before cycle ${limit}`);
}

/**
 * Runs `m`, as `startVice` leaves it, one cycle at a time until the CPU writes `address`. Returns the cycle of that
 * write's bus access, counted from power-on as `firstReturn` counts; throws where the master counter reaches `limit`
 * first.
 */
export function firstWrite(m: C64Machine, address: number, limit: number): number {
  const cpu = m.cpu;
  while (m.cycle < limit) {
    m.run(1);
    // run(1) ends after the write's cycle, m.cycle - 1.
    if (cpu.kind === KIND_WRITE && cpu.addr === address) return m.cycle - 1;
  }
  throw new Error(`no write of $${address.toString(16)} before cycle ${limit}`);
}
