// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later
//
// The 6526 CIA, as docs/references/virtualc64-cia.md quotes the oracle. Its logic is ported from
// VCCore/Components/CIA/CIA.cpp, CIARegs.cpp and TOD.cpp of VirtualC64 v6.2, commit
// 9ca323a3d51a68aa7a888ad7d948fac8b26ac89a. Its serial register's logic and the time of day's divider are ported from
// vice/src/core/ciacore.c of VICE, tag r46514, commit f29db75f4810308875cfe4b37351b03ac30c949d, as
// docs/references/cia-6526.md and docs/references/vice-cia-tod.md quote it.
//
// VirtualC64: Copyright (C) Dirk W. Hoffmann. www.dirkwhoffmann.de
// Those files are dual-licensed, GPL-3.0-or-later OR MPL-2.0, and are used under GPL-3.0-or-later (ADR-1009).
//
// ciacore.c:
//  Written by
//   Andre Fachat <fachat@physik.tu-chemnitz.de>
//
//  Patches and improvements by
//   Ettore Perazzoli <ettore@comm2000.it>
//   Andreas Boose <viceteam@t-online.de>
//   Alexander Bluhm <mam96ehy@studserv.uni-leipzig.de>
//   Olaf Seibert <rhialto@falu.nl>
//
//  This file is part of VICE, the Versatile Commodore Emulator.
//  See README for copyright notice.
//
//  This program is free software; you can redistribute it and/or modify
//  it under the terms of the GNU General Public License as published by
//  the Free Software Foundation; either version 2 of the License, or
//  (at your option) any later version.
//
// It is used under GPL-3.0-or-later (ADR-1009, ADR-1019).

import type { Clock } from '../clock/clock.ts';
import type { LineState } from '../clock/lines.ts';
import { checkBlock, fourccName } from '../state/block.ts';
import {
  CIA_CNT,
  CIA_CNT_OUT,
  CIA_COUNTER_A,
  CIA_COUNTER_B,
  CIA_CRA,
  CIA_CRB,
  CIA_DDRA,
  CIA_DDRB,
  CIA_DELAY_HI,
  CIA_DELAY_LO,
  CIA_FEED_HI,
  CIA_FEED_LO,
  CIA_ICR,
  CIA_ICR_ACK,
  CIA_IMR,
  CIA_INT,
  CIA_LATCH_A,
  CIA_LATCH_B,
  CIA_PA,
  CIA_PB,
  CIA_PB67_MODE,
  CIA_PB67_OUT,
  CIA_PB67_TOGGLE,
  CIA_PRA,
  CIA_PRB,
  CIA_SDR,
  CIA_SDR_DELAY,
  CIA_SDR_FORCE_FINISH,
  CIA_SDR_VALID,
  CIA_SIZE,
  CIA_SR_BITS,
  CIA_TOD,
  CIA_TOD_DIV,
  CIA_TOD_FROZEN,
  CIA_TOD_LATE,
  CIA_TOD_MATCHING,
  CIA_TOD_SIZE,
  CIA_TOD_STOPPED,
  CIA_VERSION,
} from '../state/layout.ts';

// The registers, as offsets from the CIA's base address (cia-6526.md, "Register map").
export const REG_PRA = 0x0; // port A
export const REG_PRB = 0x1; // port B
export const REG_DDRA = 0x2; // data direction of port A
export const REG_DDRB = 0x3; // data direction of port B
export const REG_TA_LO = 0x4; // timer A, low byte
export const REG_TA_HI = 0x5; // timer A, high byte
export const REG_TB_LO = 0x6; // timer B, low byte
export const REG_TB_HI = 0x7; // timer B, high byte
export const REG_TOD_TENTH = 0x8; // time of day, tenths
export const REG_TOD_SEC = 0x9; // time of day, seconds
export const REG_TOD_MIN = 0xa; // time of day, minutes
export const REG_TOD_HOUR = 0xb; // time of day, hours
export const REG_SDR = 0xc; // serial data register
export const REG_ICR = 0xd; // interrupt control register
export const REG_CRA = 0xe; // control register A
export const REG_CRB = 0xf; // control register B
export const REGISTER_MASK = 0xf; // the CIA decodes the low four bits of the address
export const COUNTER_MAX = 0xffff; // a timer's counter and latch are 16 bits
export const BYTE_MASK = 0xff; // one byte
export const PORT_IDLE = 0xff; // all pins read high with nothing driving them
export const HIGH_BYTE_MASK = 0xff00; // the high byte of a 16-bit register
export const BYTE_BITS = 8; // the width of a register's half
export const FLAG_MASK = 1; // the bit a stored flag keeps

// The bits of control registers A and B.
export const CR_START = 0x01; // the timer runs
export const CR_PBON = 0x02; // the timer's output on PB6 or PB7
export const CR_TOGGLE = 0x04; // toggle the output, else pulse it for one cycle
export const CR_ONE_SHOT = 0x08; // stop after one underflow
export const CR_LOAD = 0x10; // force-load strobe; reads as 0
export const CRA_CNT = 0x20; // timer A counts the CNT pin, not the clock
export const CRA_SP_OUT = 0x40; // the shift register outputs
export const CRA_TOD_50 = 0x80; // the mains is 50 Hz
export const CRB_INMODE = 0x60; // timer B's input mode
export const CRB_CASCADE = 0x41; // CRB & CRB_CASCADE_CNT equals this: timer B counts timer A's underflows
export const CRB_CASCADE_CNT = 0x61; // the mask of that test; equal to it, timer B counts them while CNT is high
export const CRB_ALARM = 0x80; // writes to the time of day set the alarm

// The interrupt bits of the ICR and the IMR.
export const ICR_TA = 0x01; // timer A
export const ICR_TB = 0x02; // timer B
export const ICR_ALARM = 0x04; // the time of day's alarm
export const ICR_SP = 0x08; // the serial port
export const ICR_FLAG = 0x10; // the FLAG pin's bit; the core wires no FLAG pin
export const ICR_SOURCES = 0x1f; // the five sources
export const ICR_IR = 0x80; // an interrupt is pending

// The bits of port B that timers A and B drive.
export const PB6 = 0x40;
export const PB7 = 0x80;
export const PB67 = 0xc0;

// The time of day: the bytes of the block's twelve, the PM bit, the mains' pulses on the PAL clock and the divider that
// turns them into tenths (docs/references/vice-cia-tod.md, ADR-1028).
export const TOD_TENTH = 0; // the time: tenths, seconds, minutes, hours
export const TOD_SEC = 1;
export const TOD_MIN = 2;
export const TOD_HOUR = 3;
export const TOD_LATCH = 4; // the latch, filled by a read of the hours
export const TOD_ALARM = 8; // the alarm
export const TOD_PM = 0x80; // the hours' PM bit
export const TOD_CLOCK = 985249; // PAL::CLOCK_FREQUENCY
export const TOD_MAINS = 50; // the pulses a second on the TOD pin: the PAL machine's mains
export const TOD_PULSE = Math.round(TOD_CLOCK / TOD_MAINS); // the cycles from one pulse to the next
export const TOD_POWER_PHASE = 18070; // the cycles from power-on to the first pulse (ADR-1028, decision 2)
export const TOD_DIV_50 = 4; // the divider's count at which a pulse passes a tenth while CRA's bit 7 is set
export const TOD_DIV_60 = 5; // the same while CRA's bit 7 is clear
export const TOD_DIV_MAX = 5; // the divider's last count: a pulse that finds it and passes no tenth sets it to 0

const TOD_HOUR_MASK = 0x9f; // the hours' PM bit and the BCD of 1 to 12
const TOD_BCD_MASK = 0x7f; // seconds and minutes
const TOD_TENTH_MASK = 0x0f;
const TOD_HOUR_BCD = 0x1f; // the hours without their PM bit
const TOD_HOUR_11 = 0x11;
const TOD_HOUR_12 = 0x12;
const TOD_HOUR_9 = 0x09;
const TOD_HOUR_10 = 0x10;
const BCD_TENS = 0x10;
const BCD_59 = 0x59; // the last second of a minute and the last minute of an hour
const BCD_LOW = 0x0f;
const BCD_NINE = 0x09; // the digit nine of a BCD byte
const BCD_HIGH = 0xf0;

// The pipeline's flags: the bits 0 to 31 of the oracle's 64-bit `delay` and `feed` in `delayLo` and `feedLo`, the bits
// 32 to 42 as bits 0 to 10 in `delayHi` and `feedHi`.
export const COUNT_A0 = 1 << 0;
export const COUNT_A1 = 1 << 1;
export const COUNT_A2 = 1 << 2;
export const COUNT_A3 = 1 << 3;
export const COUNT_B0 = 1 << 4;
export const COUNT_B1 = 1 << 5;
export const COUNT_B2 = 1 << 6;
export const COUNT_B3 = 1 << 7;
export const LOAD_A0 = 1 << 8;
export const LOAD_A1 = 1 << 9;
export const LOAD_A2 = 1 << 10;
export const LOAD_B0 = 1 << 11;
export const LOAD_B1 = 1 << 12;
export const LOAD_B2 = 1 << 13;
export const PB6_LOW0 = 1 << 14;
export const PB6_LOW1 = 1 << 15;
export const PB7_LOW0 = 1 << 16;
export const PB7_LOW1 = 1 << 17;
export const SET_INT0 = 1 << 18;
export const SET_INT1 = 1 << 19;
export const CLEAR_INT0 = 1 << 20;
export const ONE_SHOT_A0 = 1 << 21;
export const ONE_SHOT_B0 = 1 << 22;
export const READ_ICR0 = 1 << 23;
export const READ_ICR1 = 1 << 24;
export const CLEAR_ICR0 = 1 << 25;
export const CLEAR_ICR1 = 1 << 26;
export const CLEAR_ICR2 = 1 << 27;
export const ACK_ICR0 = 1 << 28;
export const ACK_ICR1 = 1 << 29;
export const SET_ICR0 = 1 << 30;
export const SET_ICR1 = 1 << 31;
export const TOD_INT0 = 1 << (32 - 32);
// The oracle's bits 33 to 41 are its serial register's, which follows VICE's instead (below): they stay 0.
export const PIPE_LAST = 1 << (42 - 32);

// A first stage holds only what `feed` or a register write put there in this cycle, so the shift clears it.
export const DELAY_MASK_LO = ~(
  COUNT_A0 |
  COUNT_B0 |
  LOAD_A0 |
  LOAD_B0 |
  PB6_LOW0 |
  PB7_LOW0 |
  SET_INT0 |
  CLEAR_INT0 |
  ONE_SHOT_A0 |
  ONE_SHOT_B0 |
  READ_ICR0 |
  CLEAR_ICR0 |
  ACK_ICR0 |
  SET_ICR0
);
// Bit 31 shifts into the oracle's bit 32, `TOD_INT0`, which the mask clears: `delayLo` needs no carry into `delayHi`.
export const DELAY_MASK_HI = ~(PIPE_LAST | TOD_INT0);

// The serial register's delay line, VICE's `sdr_delay` (docs/references/cia-6526.md, "Serial port (SDR)"): every bit
// moves one place up in each cycle the line is active. TOGGLE_CNT counts down to a toggle of the CNT output, NOGGLE_CNT
// to an underflow of timer A too close to the last to toggle it, SET_SDR_IRQ to the serial port's flag in the ICR and
// SET to a load of the shifter from the SDR; CNT holds the CNT output of the last four cycles.
export const SDR_TOGGLE_CNT2 = 0x00001;
export const SDR_TOGGLE_CNT1 = 0x00002;
export const SDR_TOGGLE_CNT0 = 0x00004;
export const SDR_TOGGLE_CNT_1 = 0x00008;
export const SDR_NOGGLE_CNT2 = 0x00010;
export const SDR_NOGGLE_CNT1 = 0x00020;
export const SDR_NOGGLE_CNT0 = 0x00040;
export const SDR_NOGGLE_CNT_1 = 0x00080;
export const SDR_SET_SDR_IRQ3 = 0x00100;
export const SDR_SET_SDR_IRQ2 = 0x00200;
export const SDR_SET_SDR_IRQ1 = 0x00400;
export const SDR_SET_SDR_IRQ0 = 0x00800;
export const SDR_CNT0 = 0x01000;
export const SDR_CNT1 = 0x02000;
export const SDR_CNT2 = 0x04000;
export const SDR_CNT3 = 0x08000;
export const SDR_SET3 = 0x10000;
export const SDR_SET2 = 0x20000;
export const SDR_SET1 = 0x40000;
export const SDR_SET0 = 0x80000;
export const SDR_LEFTMOST = 0x100000;
export const SDR_MASK = SDR_LEFTMOST - 1; // the bits a stored delay line keeps
// A first stage holds only what this cycle put there, so the shift clears it, and the leftmost bit falls off.
export const SDR_CLEAR = SDR_NOGGLE_CNT2 | SDR_SET_SDR_IRQ3 | SDR_CNT0 | SDR_SET3 | SDR_LEFTMOST;
export const SDR_ALL_TOGGLE = SDR_TOGGLE_CNT2 | SDR_TOGGLE_CNT1 | SDR_TOGGLE_CNT0 | SDR_TOGGLE_CNT_1;
export const SDR_ALL_NOGGLE = SDR_NOGGLE_CNT2 | SDR_NOGGLE_CNT1 | SDR_NOGGLE_CNT0 | SDR_NOGGLE_CNT_1;
export const SDR_ALL_SET_SDR_IRQ = SDR_SET_SDR_IRQ3 | SDR_SET_SDR_IRQ2 | SDR_SET_SDR_IRQ1 | SDR_SET_SDR_IRQ0;
export const SDR_ALL_SET = SDR_SET3 | SDR_SET2 | SDR_SET1 | SDR_SET0;
export const SDR_ACTIVE = SDR_ALL_TOGGLE | SDR_ALL_NOGGLE | SDR_ALL_SET_SDR_IRQ | SDR_ALL_SET;
export const SDR_ALL_CNT = SDR_CNT0 | SDR_CNT1 | SDR_CNT2 | SDR_CNT3;
// A switch of the serial port to input finishes the byte unless CNT was high in both of the two cycles before.
export const SDR_CNT_WANTED = SDR_CNT1 | SDR_CNT2;
// The serial register's count of half-bits: a byte is 16, a falling CNT edge leaves an odd count, 1 is the last bit
// out, and 17 is a byte loaded as the last one goes out.
export const SR_BITS = 16;
export const SR_DONE = 1;
export const SR_LAST_BIT = 2;
export const SR_FIRST_FALL = SR_BITS - 1;
export const SR_RELOAD = SR_BITS + 1;
export const SR_ODD = 1; // the bit that is set in an odd half-bit count

/** Whether the serial register's delay line still moves: a countdown is under way, or CNT changed in its history. */
export function sdrMoves(delay: number): number {
  const cnt = delay & SDR_ALL_CNT;
  return (delay & SDR_ACTIVE) !== 0 || (cnt !== 0 && cnt !== SDR_ALL_CNT) ? 1 : 0;
}

/** The CIA chip: the 6526, or the 8521 of the C64C. */
export type CiaModel = '6526' | '8521';

/** One BCD step of the oracle's `incBCD`: a low digit of 9 carries into the tens, which may leave the byte at 0x60. */
export function incBcd(x: number): number {
  const next = (x & BCD_LOW) === BCD_NINE ? (x & BCD_HIGH) + BCD_TENS : (x & BCD_HIGH) + ((x + 1) & BCD_LOW);
  return next & BYTE_MASK;
}

/** The state and logic every CIA shares; an instance fixes its block, its time-of-day slot and its bits of the lines. */
export class Cia {
  readonly block: ArrayBuffer;
  /** Configuration, not state: the chip's model. */
  model: CiaModel = '6526';
  /** Configuration, not state: the 6526's timer B bug hides ICR bit 1 when the ICR is read. */
  timerBBug = true;
  counterA = 0;
  counterB = 0;
  latchA = 0;
  latchB = 0;
  delayLo = 0;
  delayHi = 0;
  feedLo = 0;
  feedHi = 0;
  cra = 0;
  crb = 0;
  icr = 0;
  icrAck = 0;
  imr = 0;
  pb67Mode = 0;
  pb67Out = 0;
  pb67Toggle = 0;
  pra = 0;
  prb = 0;
  ddra = 0;
  ddrb = 0;
  sdr = 0;
  /** The half-bits the serial register has left to shift out, 0 to SR_RELOAD; VICE's `sr_bits`. */
  srBits = 0;
  /** 1 while a byte written to the SDR waits for the shifter. */
  sdrValid = 0;
  /** 1 when a switch to input cut a byte short, so the switch back to output raises the serial port's flag. */
  sdrForceFinish = 0;
  /** The CNT pin's output while the serial register shifts out. */
  cntOut = 1;
  /** The serial register's delay line, the SDR_ bits. */
  sdrDelay = SDR_ALL_CNT;
  /** Not state: sdrMoves(sdrDelay), which cycle() keeps, so an idle serial register costs one test. */
  sdrActive = 0;
  todFrozen = 0;
  todMatching = 0;
  pa = PORT_IDLE;
  pb = PORT_IDLE;
  cnt = 1;
  int = 1;
  todStopped = 1;
  /** The divider: the pulses counted since it last stood at 0, 0 to TOD_DIV_MAX; VICE's `todtickcounter`. */
  todDiv = 0;
  /** The cycles a due pulse waits for its raster line to end, 1 to the line's length; 0 while none waits. */
  todLate = 0;
  /** The time of day: the time, its latch and the alarm, four BCD bytes each; a view on the block. */
  readonly tod: Uint8Array;

  protected readonly clock: Clock;
  protected readonly lines: LineState;

  private readonly fourcc: number;
  private readonly todSlot: number;
  private readonly irqBit: number;
  private readonly nmiBit: number;
  // Views on the whole block, indexed by a field's offset divided by the view's element size.
  private readonly i32: Int32Array;
  private readonly u16: Uint16Array;
  private readonly u8: Uint8Array;

  constructor(block: ArrayBuffer, fourcc: number, clock: Clock, todSlot: number, irqBit: number, nmiBit: number) {
    checkBlock(block, fourcc, CIA_VERSION, CIA_SIZE);
    this.block = block;
    this.fourcc = fourcc;
    this.clock = clock;
    this.lines = clock.lines;
    this.todSlot = todSlot;
    this.irqBit = irqBit;
    this.nmiBit = nmiBit;
    this.i32 = new Int32Array(block);
    this.u16 = new Uint16Array(block);
    this.u8 = new Uint8Array(block);
    this.tod = new Uint8Array(block, CIA_TOD, CIA_TOD_SIZE);
    this.powerOn();
  }

  /** Power-on: the mains' first pulse is due TOD_POWER_PHASE cycles from now, and the chip takes its reset image. */
  powerOn(): void {
    this.todLate = 0;
    this.clock.schedule(this.todSlot, this.clock.cycle + TOD_POWER_PHASE);
    this.reset();
  }

  /**
   * The reset line reaches the /RES pin: writes the reset image of the oracle's `_didReset` and flushes it into the
   * block. The mains pulses on: the scheduled pulse and a pulse that waits for its line stay as they are.
   */
  reset(): void {
    this.counterA = COUNTER_MAX;
    this.counterB = COUNTER_MAX;
    this.latchA = COUNTER_MAX;
    this.latchB = COUNTER_MAX;
    this.delayLo = 0;
    this.delayHi = 0;
    this.feedLo = 0;
    this.feedHi = 0;
    this.cra = 0;
    this.crb = 0;
    this.icr = 0;
    this.icrAck = 0;
    this.imr = 0;
    this.pb67Mode = 0;
    this.pb67Out = 0;
    this.pb67Toggle = 0;
    this.pra = 0;
    this.prb = 0;
    this.ddra = 0;
    this.ddrb = 0;
    this.sdr = 0;
    this.srBits = 0;
    this.sdrValid = 0;
    this.sdrForceFinish = 0;
    this.cntOut = 1;
    this.sdrDelay = SDR_ALL_CNT;
    this.sdrActive = 0;
    this.todFrozen = 0;
    this.todMatching = 0;
    this.cnt = 1;
    this.int = 1;
    this.tod.fill(0);
    this.tod[TOD_HOUR] = 1;
    this.todStopped = 1;
    this.todDiv = 0;
    this.releaseInterrupt();
    this.updatePA();
    this.updatePB();
    this.flush();
  }

  /**
   * One cycle of the oracle's `executeOneCycle`: the timers, the pins PB6 and PB7, the interrupt and the shift of the
   * delay pipeline. Bits 0 to 31 of the oracle's `delay` and `feed` are `lo` and `feedLo`, bits 32 to 42 are `hi` and
   * `feedHi`. The numbers are the oracle's own.
   */
  cycle(): void {
    // (0) The serial register's step for the last cycle, VICE's intsdr, which follows timer A's underflow in (6a).
    if (this.sdrActive !== 0) this.serialStep();
    let lo = this.delayLo;
    const hi = this.delayHi;
    let feedLo = this.feedLo;
    const feedHi = this.feedHi;

    // (1) Timer A counts down when its pipeline says so.
    if ((lo & COUNT_A3) !== 0) this.counterA = (this.counterA - 1) & COUNTER_MAX;

    // (2) Timer A underflows at zero.
    const outA = this.counterA === 0 && (lo & COUNT_A2) !== 0;
    if (outA) {
      this.icrAck &= ~ICR_TA;
      // (3) A one-shot timer stops.
      if (((lo | feedLo) & ONE_SHOT_A0) !== 0) {
        this.cra &= ~CR_START;
        lo &= ~(COUNT_A2 | COUNT_A1 | COUNT_A0);
        feedLo &= ~COUNT_A0;
      }
      // (4) Timer B counts timer A's underflows.
      const source = this.crb & CRB_CASCADE_CNT;
      if (source === CRB_CASCADE || (source === CRB_CASCADE_CNT && this.cnt !== 0)) lo |= COUNT_B1;
      // (5) The counter reloads from its latch.
      lo |= LOAD_A1;
    }
    if ((lo & LOAD_A1) !== 0) {
      this.counterA = this.latchA;
      lo &= ~COUNT_A2;
    }

    // (6) Timer B, as timer A without the cascade.
    if ((lo & COUNT_B3) !== 0) this.counterB = (this.counterB - 1) & COUNTER_MAX;
    const outB = this.counterB === 0 && (lo & COUNT_B2) !== 0;
    if (outB) {
      this.icrAck &= ~ICR_TB;
      if (((lo | feedLo) & ONE_SHOT_B0) !== 0) {
        this.crb &= ~CR_START;
        lo &= ~(COUNT_B2 | COUNT_B1 | COUNT_B0);
        feedLo &= ~COUNT_B0;
      }
      lo |= LOAD_B1;
    }
    if ((lo & LOAD_B1) !== 0) {
      this.counterB = this.latchB;
      lo &= ~COUNT_B2;
    }

    // (6a) Timer A's underflow toggles CNT for the serial register a cycle and a half later, VICE's intta; one too
    // close to the last toggles nothing.
    if (outA && (this.cra & CRA_SP_OUT) !== 0 && (this.srBits !== 0 || this.sdrValid !== 0)) {
      this.sdrDelay |= (this.sdrDelay & (SDR_TOGGLE_CNT0 | SDR_NOGGLE_CNT0)) !== 0 ? SDR_NOGGLE_CNT1 : SDR_TOGGLE_CNT1;
      this.sdrActive = 1;
    }

    // (7) Timer A's output on PB6: toggled, or a pulse of one cycle.
    if (outA) {
      this.pb67Toggle ^= PB6;
      if ((this.cra & CR_PBON) !== 0) {
        if ((this.cra & CR_TOGGLE) === 0) {
          this.pb67Out |= PB6;
          lo |= PB6_LOW0;
          lo &= ~PB6_LOW1;
        } else {
          this.pb67Out ^= PB6;
        }
      }
    }
    // (8) Timer B's output on PB7.
    if (outB) {
      this.pb67Toggle ^= PB7;
      if ((this.crb & CR_PBON) !== 0) {
        if ((this.crb & CR_TOGGLE) === 0) {
          this.pb67Out |= PB7;
          lo |= PB7_LOW0;
          lo &= ~PB7_LOW1;
        } else {
          this.pb67Out ^= PB7;
        }
      }
    }
    // (9) A pulse ends one cycle after it began.
    if ((lo & PB6_LOW1) !== 0) this.pb67Out &= ~PB6;
    if ((lo & PB7_LOW1) !== 0) this.pb67Out &= ~PB7;

    // (10) The timers' interrupt bits; the timer B bug hides timer B's bit while the ICR is read.
    if (outA) this.icr |= ICR_TA;
    if (outB && ((lo & READ_ICR0) === 0 || !this.timerBBug)) this.icr |= ICR_TB;

    // (11) An unmasked underflow raises the interrupt: the 8521 one cycle earlier unless the ICR was just read.
    if ((outA && (this.imr & ICR_TA) !== 0) || (outB && (this.imr & ICR_TB) !== 0)) {
      if (this.model === '8521') lo |= (lo & READ_ICR0) !== 0 ? SET_INT0 | SET_ICR0 : SET_INT1 | SET_ICR1;
      else lo |= SET_INT0 | SET_ICR0;
    }

    // (12) The time of day's alarm; serialStep() sets the serial port's bit.
    if ((hi & TOD_INT0) !== 0) {
      this.icr |= ICR_ALARM;
      if ((this.imr & ICR_ALARM) !== 0) lo |= SET_INT0 | SET_ICR0;
    }

    // (13) The interrupt register's bit 7 and the line follow the pipeline.
    if ((lo & CLEAR_ICR1) !== 0) this.icr &= ~ICR_IR;
    if ((lo & ACK_ICR1) !== 0) this.icr &= ~this.icrAck;
    if ((lo & SET_ICR1) !== 0) this.icr |= ICR_IR;
    if ((lo & SET_INT1) !== 0) {
      this.int = 0;
      this.pullInterrupt();
    }
    if ((lo & CLEAR_INT0) !== 0) {
      this.int = 1;
      this.releaseInterrupt();
    }

    // (14) The pipeline shifts and takes in what `feed` holds.
    this.delayLo = ((lo << 1) & DELAY_MASK_LO) | feedLo;
    this.delayHi = ((hi << 1) & DELAY_MASK_HI) | feedHi;
    this.feedLo = feedLo;
    this.feedHi = feedHi;
  }

  /** A read of one register; the CIA decodes the low four bits. */
  read(register: number): number {
    switch (register & REGISTER_MASK) {
      case REG_PRA:
        this.updatePA();
        return this.pa;
      case REG_PRB:
        this.updatePB();
        return this.pb;
      case REG_DDRA:
        return this.ddra;
      case REG_DDRB:
        return this.ddrb;
      case REG_TA_LO:
        return this.counterA & BYTE_MASK;
      case REG_TA_HI:
        return this.counterA >> BYTE_BITS;
      case REG_TB_LO:
        return this.counterB & BYTE_MASK;
      case REG_TB_HI:
        return this.counterB >> BYTE_BITS;
      case REG_TOD_TENTH: {
        const value = this.todRead(TOD_TENTH) & TOD_TENTH_MASK;
        this.todFrozen = 0;
        return value;
      }
      case REG_TOD_SEC:
        return this.todRead(TOD_SEC) & TOD_BCD_MASK;
      case REG_TOD_MIN:
        return this.todRead(TOD_MIN) & TOD_BCD_MASK;
      case REG_TOD_HOUR:
        if (!this.todFrozen) {
          this.tod.copyWithin(TOD_LATCH, TOD_TENTH, TOD_LATCH);
          this.todFrozen = 1;
        }
        return this.todRead(TOD_HOUR) & TOD_HOUR_MASK;
      case REG_SDR:
        return this.sdr;
      case REG_ICR:
        return this.readIcr();
      case REG_CRA:
        return this.cra & ~CR_LOAD;
      default:
        return this.crb & ~CR_LOAD;
    }
  }

  /** A write to one register; the CIA decodes the low four bits. */
  write(register: number, value: number): void {
    const v = value & BYTE_MASK;
    switch (register & REGISTER_MASK) {
      case REG_PRA:
        this.pra = v;
        this.updatePA();
        break;
      case REG_PRB:
        this.prb = v;
        this.updatePB();
        break;
      case REG_DDRA:
        this.ddra = v;
        this.updatePA();
        break;
      case REG_DDRB:
        this.ddrb = v;
        this.updatePB();
        break;
      case REG_TA_LO:
        this.latchA = (this.latchA & HIGH_BYTE_MASK) | v;
        if (this.delayLo & LOAD_A2) this.counterA = (this.counterA & HIGH_BYTE_MASK) | v;
        break;
      case REG_TA_HI:
        this.latchA = (this.latchA & BYTE_MASK) | (v << BYTE_BITS);
        if (this.delayLo & LOAD_A2) this.counterA = (this.counterA & BYTE_MASK) | (v << BYTE_BITS);
        if (!(this.cra & CR_START)) this.delayLo |= LOAD_A0;
        break;
      case REG_TB_LO:
        this.latchB = (this.latchB & HIGH_BYTE_MASK) | v;
        if (this.delayLo & LOAD_B2) this.counterB = (this.counterB & HIGH_BYTE_MASK) | v;
        break;
      case REG_TB_HI:
        this.latchB = (this.latchB & BYTE_MASK) | (v << BYTE_BITS);
        if (this.delayLo & LOAD_B2) this.counterB = (this.counterB & BYTE_MASK) | (v << BYTE_BITS);
        if (!(this.crb & CR_START)) this.delayLo |= LOAD_B0;
        break;
      case REG_TOD_TENTH:
        if (this.crb & CRB_ALARM) {
          this.todSet(TOD_ALARM + TOD_TENTH, v & TOD_TENTH_MASK);
        } else {
          this.todSet(TOD_TENTH, v & TOD_TENTH_MASK);
          if (this.todStopped) {
            this.todStopped = 0;
            this.todDiv = 0;
          }
        }
        break;
      case REG_TOD_SEC:
        this.todSet((this.crb & CRB_ALARM ? TOD_ALARM : 0) + TOD_SEC, v & TOD_BCD_MASK);
        break;
      case REG_TOD_MIN:
        this.todSet((this.crb & CRB_ALARM ? TOD_ALARM : 0) + TOD_MIN, v & TOD_BCD_MASK);
        break;
      case REG_TOD_HOUR:
        if (this.crb & CRB_ALARM) {
          this.todSet(TOD_ALARM + TOD_HOUR, v & TOD_HOUR_MASK);
        } else {
          // Writing 12 pm into the hours turns it to 12 am and vice versa.
          const hours = (v & TOD_HOUR_BCD) === TOD_HOUR_12 ? v ^ TOD_PM : v;
          this.todSet(TOD_HOUR, hours & TOD_HOUR_MASK);
          this.todStopped = 1;
        }
        break;
      case REG_SDR:
        // In output mode the byte reaches the shifter two cycles later, VICE's SET1.
        if ((this.cra & CRA_SP_OUT) !== 0) {
          this.sdrDelay |= SDR_SET1;
          this.sdrActive = 1;
        }
        this.sdr = v;
        break;
      case REG_ICR:
        this.writeIcr(v);
        break;
      case REG_CRA:
        this.writeCra(v);
        break;
      default:
        this.writeCrb(v);
        break;
    }
  }

  /**
   * One tenth passes: the time counts in BCD and the alarm is compared, as TOD::increment() does past its test. A
   * field carries only from 9 tenths or from 59: any other value, BCD or not, counts on (TOD.cpp).
   */
  todTick(): void {
    const tod = this.tod;
    if (tod[TOD_TENTH] !== BCD_NINE) {
      tod[TOD_TENTH] = incBcd(tod[TOD_TENTH]!);
    } else {
      tod[TOD_TENTH] = 0;
      if (tod[TOD_SEC] !== BCD_59) {
        tod[TOD_SEC] = incBcd(tod[TOD_SEC]!) & TOD_BCD_MASK;
      } else {
        tod[TOD_SEC] = 0;
        if (tod[TOD_MIN] !== BCD_59) {
          tod[TOD_MIN] = incBcd(tod[TOD_MIN]!) & TOD_BCD_MASK;
        } else {
          tod[TOD_MIN] = 0;
          tod[TOD_HOUR] = this.nextHour(tod[TOD_HOUR]!);
        }
      }
    }
    this.todCheck();
  }

  /**
   * One pulse of the mains reaches the divider, as VICE's ciacore_inttod() has it. A stopped clock counts nothing. A
   * pulse that finds the divider at the count CRA's bit 7 selects, as the bit is in this cycle, sets it to 0 and passes
   * a tenth; any other pulse counts, from TOD_DIV_MAX back to 0 (docs/references/vice-cia-tod.md, "Pre-divider").
   */
  todPulse(): void {
    if (this.todStopped) return;
    if (this.todDiv === (this.cra & CRA_TOD_50 ? TOD_DIV_50 : TOD_DIV_60)) {
      this.todDiv = 0;
      this.todTick();
    } else {
      this.todDiv = this.todDiv === TOD_DIV_MAX ? 0 : this.todDiv + 1;
    }
  }

  /**
   * The mains' event, in two firings a pulse, whether the clock runs or not. The first is in the cycle the pulse is
   * due: the pulse waits for `toNextLine` more cycles, to the first cycle of the next raster line. The second is in
   * that cycle, before any chip steps: the divider takes the pulse, and the next is due TOD_PULSE cycles after this
   * one was, whatever the wait, so the pulses do not drift (ADR-1025 decision 1, ADR-1028).
   */
  todEvent(cycle: number, toNextLine: number): void {
    if (this.todLate === 0) {
      this.todLate = toNextLine;
      this.clock.schedule(this.todSlot, cycle + toNextLine);
      return;
    }
    const due = cycle - this.todLate;
    this.todLate = 0;
    this.todPulse();
    this.clock.schedule(this.todSlot, due + TOD_PULSE);
  }

  /** Writes the numeric fields into the block, at a cycle boundary. */
  flush(): void {
    this.i32[CIA_DELAY_LO / 4] = this.delayLo;
    this.i32[CIA_DELAY_HI / 4] = this.delayHi;
    this.i32[CIA_FEED_LO / 4] = this.feedLo;
    this.i32[CIA_FEED_HI / 4] = this.feedHi;
    this.u16[CIA_COUNTER_A / 2] = this.counterA;
    this.u16[CIA_COUNTER_B / 2] = this.counterB;
    this.u16[CIA_LATCH_A / 2] = this.latchA;
    this.u16[CIA_LATCH_B / 2] = this.latchB;
    this.u8[CIA_CRA] = this.cra;
    this.u8[CIA_CRB] = this.crb;
    this.u8[CIA_ICR] = this.icr;
    this.u8[CIA_ICR_ACK] = this.icrAck;
    this.u8[CIA_IMR] = this.imr;
    this.u8[CIA_PB67_MODE] = this.pb67Mode;
    this.u8[CIA_PB67_OUT] = this.pb67Out;
    this.u8[CIA_PB67_TOGGLE] = this.pb67Toggle;
    this.u8[CIA_PRA] = this.pra;
    this.u8[CIA_PRB] = this.prb;
    this.u8[CIA_DDRA] = this.ddra;
    this.u8[CIA_DDRB] = this.ddrb;
    this.u8[CIA_PA] = this.pa;
    this.u8[CIA_PB] = this.pb;
    this.u8[CIA_SDR] = this.sdr;
    this.i32[CIA_SDR_DELAY / 4] = this.sdrDelay;
    this.u8[CIA_SR_BITS] = this.srBits;
    this.u8[CIA_SDR_VALID] = this.sdrValid;
    this.u8[CIA_SDR_FORCE_FINISH] = this.sdrForceFinish;
    this.u8[CIA_CNT_OUT] = this.cntOut;
    this.u8[CIA_CNT] = this.cnt;
    this.u8[CIA_INT] = this.int;
    this.u8[CIA_TOD_FROZEN] = this.todFrozen;
    this.u8[CIA_TOD_STOPPED] = this.todStopped;
    this.u8[CIA_TOD_LATE] = this.todLate;
    this.u8[CIA_TOD_DIV] = this.todDiv;
    this.u8[CIA_TOD_MATCHING] = this.todMatching;
  }

  /** Reads the block back, at a cycle boundary; refuses a bad block and then changes no field. */
  adopt(): void {
    checkBlock(this.block, this.fourcc, CIA_VERSION, CIA_SIZE);
    const srBits = this.u8[CIA_SR_BITS]!;
    if (srBits > SR_RELOAD) throw new Error(`'${fourccName(this.fourcc)}' block holds serial bit count ${srBits}`);
    const todDiv = this.u8[CIA_TOD_DIV]!;
    if (todDiv > TOD_DIV_MAX) throw new Error(`'${fourccName(this.fourcc)}' block holds time-of-day divider ${todDiv}`);
    this.delayLo = this.i32[CIA_DELAY_LO / 4]!;
    this.delayHi = this.i32[CIA_DELAY_HI / 4]!;
    this.feedLo = this.i32[CIA_FEED_LO / 4]!;
    this.feedHi = this.i32[CIA_FEED_HI / 4]!;
    this.counterA = this.u16[CIA_COUNTER_A / 2]!;
    this.counterB = this.u16[CIA_COUNTER_B / 2]!;
    this.latchA = this.u16[CIA_LATCH_A / 2]!;
    this.latchB = this.u16[CIA_LATCH_B / 2]!;
    this.cra = this.u8[CIA_CRA]!;
    this.crb = this.u8[CIA_CRB]!;
    // A field narrower than its byte or word keeps only its own bits, as flush() wrote them; the serial bit count, a
    // count, is refused instead.
    this.icr = this.u8[CIA_ICR]! & (ICR_IR | ICR_SOURCES);
    this.icrAck = this.u8[CIA_ICR_ACK]! & (ICR_IR | ICR_SOURCES);
    this.imr = this.u8[CIA_IMR]! & ICR_SOURCES;
    this.pb67Mode = this.u8[CIA_PB67_MODE]! & PB67;
    this.pb67Out = this.u8[CIA_PB67_OUT]! & PB67;
    this.pb67Toggle = this.u8[CIA_PB67_TOGGLE]! & PB67;
    this.pra = this.u8[CIA_PRA]!;
    this.prb = this.u8[CIA_PRB]!;
    this.ddra = this.u8[CIA_DDRA]!;
    this.ddrb = this.u8[CIA_DDRB]!;
    this.pa = this.u8[CIA_PA]!;
    this.pb = this.u8[CIA_PB]!;
    this.sdr = this.u8[CIA_SDR]!;
    this.sdrDelay = this.i32[CIA_SDR_DELAY / 4]! & SDR_MASK;
    this.sdrActive = sdrMoves(this.sdrDelay);
    this.srBits = srBits;
    this.sdrValid = this.u8[CIA_SDR_VALID]! & FLAG_MASK;
    this.sdrForceFinish = this.u8[CIA_SDR_FORCE_FINISH]! & FLAG_MASK;
    this.cntOut = this.u8[CIA_CNT_OUT]! & FLAG_MASK;
    this.cnt = this.u8[CIA_CNT]! & FLAG_MASK;
    this.int = this.u8[CIA_INT]! & FLAG_MASK;
    this.todFrozen = this.u8[CIA_TOD_FROZEN]! & FLAG_MASK;
    this.todStopped = this.u8[CIA_TOD_STOPPED]! & FLAG_MASK;
    this.todLate = this.u8[CIA_TOD_LATE]!;
    this.todDiv = todDiv;
    this.todMatching = this.u8[CIA_TOD_MATCHING]! & FLAG_MASK;
  }

  /** Recomputes the value of port A's pins from its register and direction. */
  protected updatePA(): void {
    this.pa = ((this.pra & this.ddra) | ~this.ddra) & BYTE_MASK;
  }

  /** Recomputes the value of port B's pins from its register, direction and the timers' outputs. */
  protected updatePB(): void {
    this.pb = this.timerOutputs(((this.prb & this.ddrb) | ~this.ddrb) & BYTE_MASK);
  }

  /** Replaces PB6 and PB7 by the timers' outputs where a timer drives them. */
  protected timerOutputs(value: number): number {
    return (value & ~this.pb67Mode) | (this.pb67Out & this.pb67Mode);
  }

  /** Pulls this CIA's bits of the interrupt lines. */
  protected pullInterrupt(): void {
    this.lines.irqLine |= this.irqBit;
    this.lines.nmiLine |= this.nmiBit;
  }

  /** Releases this CIA's bits of the interrupt lines. */
  protected releaseInterrupt(): void {
    this.lines.irqLine &= ~this.irqBit;
    this.lines.nmiLine &= ~this.nmiBit;
  }

  private readIcr(): number {
    if (this.delayLo & SET_INT1 && this.icr & ICR_SOURCES && this.model === '8521') this.icr |= ICR_IR;
    const result = this.icr;
    if (this.int === 0) this.delayLo |= CLEAR_INT0;
    this.delayLo &= ~(SET_INT0 | SET_INT1);
    if (this.model === '8521') {
      this.delayLo |= CLEAR_ICR0 | ACK_ICR0;
      this.icrAck = this.icr;
    } else {
      this.delayLo |= CLEAR_ICR0;
      this.icr &= ICR_IR;
    }
    this.delayLo |= READ_ICR0;
    return result;
  }

  private writeIcr(v: number): void {
    if (v & ICR_IR) this.imr |= v & ICR_SOURCES;
    else this.imr &= ~(v & ICR_SOURCES);
    if (this.imr & this.icr & ICR_SOURCES && this.int) {
      if (this.model === '8521') {
        if (!(this.delayLo & READ_ICR1)) this.delayLo |= SET_INT1 | SET_ICR1;
      } else {
        this.delayLo |= SET_INT0 | SET_ICR0;
      }
    } else if (this.delayLo & CLEAR_ICR2 && this.model === '6526') {
      // Taken from Hoxs64, as the oracle notes.
      this.delayLo &= ~(SET_INT1 | SET_ICR1);
    }
  }

  private writeCra(v: number): void {
    if (v & CR_START) {
      this.delayLo |= COUNT_A1 | COUNT_A0;
      this.feedLo |= COUNT_A0;
      if (!(this.cra & CR_START)) this.pb67Toggle |= PB6;
    } else {
      this.delayLo &= ~(COUNT_A1 | COUNT_A0);
      this.feedLo &= ~COUNT_A0;
    }
    if (v & CR_PBON) {
      this.pb67Mode |= PB6;
      if (!(v & CR_TOGGLE)) {
        // The oracle tests PB7_LOW1, timer B's pulse, here.
        this.pb67Out = (this.pb67Out & ~PB6) | (this.delayLo & PB7_LOW1 ? PB6 : 0);
      } else {
        this.pb67Out = (this.pb67Out & ~PB6) | (this.pb67Toggle & PB6);
      }
    } else {
      this.pb67Mode &= ~PB6;
    }
    this.feedLo = (this.feedLo & ~ONE_SHOT_A0) | (v & CR_ONE_SHOT ? ONE_SHOT_A0 : 0);
    if (v & CR_LOAD) this.delayLo |= LOAD_A0;
    if (v & CRA_CNT) {
      this.delayLo &= ~(COUNT_A1 | COUNT_A0);
      this.feedLo &= ~COUNT_A0;
    }
    if ((v ^ this.cra) & CRA_SP_OUT) {
      this.switchSerial(v);
      this.srBits = 0;
      this.sdrValid = 0;
      this.sdrDelay &= ~(SDR_ALL_TOGGLE | SDR_ALL_NOGGLE);
      this.cntOut = 1;
    }
    this.updatePB();
    this.cra = v;
  }

  private writeCrb(v: number): void {
    if (v & CR_START) {
      this.delayLo |= COUNT_B1 | COUNT_B0;
      this.feedLo |= COUNT_B0;
      if (!(this.crb & CR_START)) this.pb67Toggle |= PB7;
    } else {
      this.delayLo &= ~(COUNT_B1 | COUNT_B0);
      this.feedLo &= ~COUNT_B0;
    }
    if (v & CR_PBON) {
      this.pb67Mode |= PB7;
      if (!(v & CR_TOGGLE)) {
        this.pb67Out = (this.pb67Out & ~PB7) | (this.delayLo & PB7_LOW1 ? PB7 : 0);
      } else {
        this.pb67Out = (this.pb67Out & ~PB7) | (this.pb67Toggle & PB7);
      }
    } else {
      this.pb67Mode &= ~PB7;
    }
    this.feedLo = (this.feedLo & ~ONE_SHOT_B0) | (v & CR_ONE_SHOT ? ONE_SHOT_B0 : 0);
    if (v & CR_LOAD) this.delayLo |= LOAD_B0;
    if (v & CRB_INMODE) {
      this.delayLo &= ~(COUNT_B1 | COUNT_B0);
      this.feedLo &= ~COUNT_B0;
    }
    this.updatePB();
    this.crb = v;
  }

  /**
   * A write of CRA turns the serial port around, VICE's strange_extra_sdr_flags: a byte cut short raises the flag in
   * three cycles; a switch to input notes whether the byte must finish, and the switch back to output finishes it.
   */
  private switchSerial(v: number): void {
    const d = this.sdrDelay;
    if (
      (this.srBits > SR_DONE && this.srBits < SR_FIRST_FALL) ||
      (this.srBits === SR_FIRST_FALL && (d & SDR_CNT2) === 0)
    ) {
      this.sdrDelay |= SDR_SET_SDR_IRQ2;
      this.sdrActive = 1;
    }
    if ((v & CRA_SP_OUT) === 0) {
      const toggleNow =
        this.srBits !== SR_LAST_BIT && (d & (SDR_TOGGLE_CNT2 | SDR_TOGGLE_CNT1)) === 0 && (d & SDR_TOGGLE_CNT0) !== 0;
      this.sdrForceFinish = (d & SDR_CNT_WANTED) !== SDR_CNT_WANTED || toggleNow ? 1 : 0;
    } else if (this.sdrForceFinish !== 0) {
      this.sdrDelay |= SDR_SET_SDR_IRQ2;
      this.sdrActive = 1;
      this.sdrForceFinish = 0;
    }
  }

  /**
   * One cycle of the serial register's delay line, VICE's intsdr: SET0 loads the SDR, TOGGLE_CNT0 shifts half a bit
   * and turns CNT, and SET_SDR_IRQ0 sets the serial port's flag, with the interrupt where the mask lets it through.
   */
  private serialStep(): void {
    const d = this.sdrDelay;
    let feed = 0;
    if ((d & SDR_SET0) !== 0) {
      if (this.srBits === 0) {
        this.srBits = SR_BITS;
      } else if (this.srBits === SR_DONE) {
        this.srBits = SR_RELOAD;
      } else {
        this.sdrValid = 1;
      }
    }
    if ((d & SDR_TOGGLE_CNT0) !== 0) {
      if (this.srBits !== 0 && (--this.srBits & SR_ODD) !== 0) {
        this.cntOut = 0;
        if (this.srBits === SR_DONE) {
          feed |= SDR_SET_SDR_IRQ2;
          if (this.sdrValid !== 0) {
            this.sdrValid = 0;
            this.srBits = SR_RELOAD;
          }
        }
      } else {
        this.cntOut = 1;
      }
    }
    if ((d & SDR_SET_SDR_IRQ0) !== 0) {
      this.icr |= ICR_SP;
      if ((this.imr & ICR_SP) !== 0) this.delayLo |= SET_INT0 | SET_ICR0;
    }
    let next = ((d | feed) << 1) & ~SDR_CLEAR;
    if (this.cntOut !== 0) next |= SDR_CNT0;
    this.sdrDelay = next;
    this.sdrActive = sdrMoves(next);
  }

  /** A byte of the time, from the latch while a read of the hours holds it. */
  private todRead(index: number): number {
    return this.tod[this.todFrozen ? TOD_LATCH + index : index]!;
  }

  /** Stores a byte of the time or the alarm, then compares them. */
  private todSet(index: number, value: number): void {
    this.tod[index] = value;
    this.todCheck();
  }

  /** Raises the alarm on the edge where the time becomes equal to the alarm. */
  private todCheck(): void {
    const tod = this.tod;
    const equal =
      tod[TOD_TENTH] === tod[TOD_ALARM + TOD_TENTH] &&
      tod[TOD_SEC] === tod[TOD_ALARM + TOD_SEC] &&
      tod[TOD_MIN] === tod[TOD_ALARM + TOD_MIN] &&
      tod[TOD_HOUR] === tod[TOD_ALARM + TOD_HOUR];
    if (!this.todMatching && equal) this.delayHi |= TOD_INT0;
    this.todMatching = equal ? 1 : 0;
  }

  /** The hours after one more hour, keeping the PM bit, which flips when they leave 11. */
  private nextHour(hours: number): number {
    let pm = hours & TOD_PM;
    let h = hours & TOD_HOUR_BCD;
    if (h === TOD_HOUR_11) pm ^= TOD_PM;
    if (h === TOD_HOUR_12) h = 1;
    else if (h === TOD_HOUR_9) h = TOD_HOUR_10;
    else h = (h & TOD_HOUR_10) | ((h + 1) & BCD_LOW);
    return pm | h;
  }
}
