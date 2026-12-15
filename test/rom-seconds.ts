// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The seconds each program of Lorenz's suite and VICE's is expected to take in CI's ROM tests, by which ROMS_SHARD's
// parts split the programs (test/roms.ts). Each entry is the median of three times measured on 2026-12-12, each scaled
// to the speed of the runner that ran every program in one job: that job
// (https://github.com/NCodeGroup/c64/actions/runs/48922113184/job/150463589332), the run that ran them all on a slower
// runner (https://github.com/NCodeGroup/c64/actions/runs/48921064914/job/150460207821) and the part that ran the
// program in the two parts of https://github.com/NCodeGroup/c64/actions/runs/48925461851 (jobs 150474759951 and
// 150474759717). `node tools/rom-seconds.mjs` prints the entries from those jobs' logs, given in that order. VICE's
// CIA/tod/hzsync1.prg, hzsync3.prg and hzsync6.prg run with the time of day of ADR-1029, so their three times were
// measured on 2026-12-12 in the parts that ran them in https://github.com/NCodeGroup/c64/actions/runs/48943746325 (jobs
// 150534581209 and 150534581601), https://github.com/NCodeGroup/c64/actions/runs/48943395069 (jobs 150533447085 and
// 150533447332) and https://github.com/NCodeGroup/c64/actions/runs/48943049692 (jobs 150532474118 and 150532474349),
// scaled the same way: the tool prints them from job 150463589332's log without those three programs' lines, then those
// six logs. hzsync1 and hzsync3 took 1.1 s. A program the table lacks took less than 2 s, and is expected to take
// DEFAULT_ROM_SECONDS, the mean of the programs that took less in those runs of 2026-12-12. test/rom-sequencer.ts holds
// the seconds of each test file, measured apart, by which the files are ordered.
//
// The entries of the programs of test/vice/vicii.txt and of interrupts/irqdma, which none of those runs ran, are the
// medians of three times measured on 2026-12-14 in the parts that ran them in
// https://github.com/NCodeGroup/c64/actions/runs/49416810783 (jobs 152106425480, 152106425242 and 152106424711),
// https://github.com/NCodeGroup/c64/actions/runs/49394583401 (jobs 152027603878, 152027604431 and 152027604421) and
// https://github.com/NCodeGroup/c64/actions/runs/49360772681 (jobs 151906956500, 151906956978 and 151906956480), each
// part's times scaled to the speed of job 150463589332 by the programs the part shares with that job: they are the
// tool's lines for those programs from job 150463589332's log without the lines of hzsync1, hzsync3 and hzsync6, then
// those nine logs. The other programs of test/vice/vicii.txt took 0.17 s on average, scaled the same way, so
// DEFAULT_ROM_SECONDS, which they are given, overestimates them.

import type { ViceCia } from './vice/runner.ts';

/** The key of VICE's program `path` on the `cia` CIA, from the first two fields of its line of programs.txt. */
export function viceRomKey(path: string, cia: ViceCia): string {
  return `vice:${path},${cia}`;
}

/** The key of the program `name` of Lorenz's suite. */
export function lorenzRomKey(name: string): string {
  return `lorenz:${name}`;
}

/** The seconds a program that ROM_SECONDS lacks is expected to take. */
export const DEFAULT_ROM_SECONDS = 0.6;

/** The seconds each program that took 2 s or more is expected to take, by its key. */
export const ROM_SECONDS: Readonly<Record<string, number>> = {
  'lorenz:adcay': 2.1,
  'lorenz:aneb': 3.8,
  'lorenz:beqr': 2.2,
  'lorenz:bner': 2,
  'lorenz:cia1ta': 4.2,
  'lorenz:cia1tb': 3.4,
  'lorenz:cia2ta': 3.2,
  'lorenz:cia2tb': 3.2,
  'lorenz:irq': 2.1,
  'lorenz:lasay': 3.1,
  'lorenz:lxab': 2.9,
  'lorenz:sbcay': 2.1,
  'lorenz:sbciy': 2.1,
  'lorenz:shaay': 5.4,
  'lorenz:shaiy': 2.9,
  'lorenz:shsay': 4.4,
  'lorenz:shxay': 5.4,
  'lorenz:shyax': 2.8,
  'vice:CIA/ciavarious/cia15.prg,old': 3.5,
  'vice:CIA/shiftregister/cia-sdr-icr/cia1-sdr-icr-0_7f.prg,new': 5.2,
  'vice:CIA/shiftregister/cia-sdr-icr/cia1-sdr-icr-0_7f.prg,old': 5.5,
  'vice:CIA/shiftregister/cia-sdr-icr/cia1-sdr-icr-1_7f.prg,new': 5.2,
  'vice:CIA/shiftregister/cia-sdr-icr/cia1-sdr-icr-1_7f.prg,old': 7.8,
  'vice:CIA/shiftregister/cia-sdr-icr/cia1-sdr-icr-4_7f.prg,new': 5.1,
  'vice:CIA/shiftregister/cia-sdr-icr/cia1-sdr-icr-4_7f.prg,old': 10.4,
  'vice:CIA/shiftregister/cia-sdr-icr/cia1-sdr-icr-generic-0_7f.prg,new': 5.2,
  'vice:CIA/shiftregister/cia-sdr-icr/cia1-sdr-icr-generic-0_7f.prg,old': 10.5,
  'vice:CIA/shiftregister/cia-sdr-icr/cia1-sdr-icr-generic-1_7f.prg,new': 5.2,
  'vice:CIA/shiftregister/cia-sdr-icr/cia1-sdr-icr-generic-1_7f.prg,old': 10.5,
  'vice:CIA/shiftregister/cia-sdr-icr/cia1-sdr-icr-generic-4_7f.prg,new': 5.1,
  'vice:CIA/shiftregister/cia-sdr-icr/cia1-sdr-icr-generic-4_7f.prg,old': 9.3,
  'vice:CIA/shiftregister/cia-sdr-icr/cia1-sdr-icr-test2-0_7f.prg,new': 5.4,
  'vice:CIA/shiftregister/cia-sdr-icr/cia1-sdr-icr-test2-0_7f.prg,old': 5.7,
  'vice:CIA/shiftregister/cia-sdr-icr/cia2-sdr-icr-0_7f.prg,new': 5.3,
  'vice:CIA/shiftregister/cia-sdr-icr/cia2-sdr-icr-0_7f.prg,old': 8,
  'vice:CIA/shiftregister/cia-sdr-icr/cia2-sdr-icr-1_7f.prg,new': 5.2,
  'vice:CIA/shiftregister/cia-sdr-icr/cia2-sdr-icr-1_7f.prg,old': 10.2,
  'vice:CIA/shiftregister/cia-sdr-icr/cia2-sdr-icr-4_7f.prg,new': 5.1,
  'vice:CIA/shiftregister/cia-sdr-icr/cia2-sdr-icr-4_7f.prg,old': 9.7,
  'vice:CIA/shiftregister/cia-sdr-icr/cia2-sdr-icr-generic-0_7f.prg,new': 5.3,
  'vice:CIA/shiftregister/cia-sdr-icr/cia2-sdr-icr-generic-0_7f.prg,old': 9.9,
  'vice:CIA/shiftregister/cia-sdr-icr/cia2-sdr-icr-generic-1_7f.prg,new': 5.2,
  'vice:CIA/shiftregister/cia-sdr-icr/cia2-sdr-icr-generic-1_7f.prg,old': 9.6,
  'vice:CIA/shiftregister/cia-sdr-icr/cia2-sdr-icr-generic-4_7f.prg,new': 5.1,
  'vice:CIA/shiftregister/cia-sdr-icr/cia2-sdr-icr-generic-4_7f.prg,old': 5.5,
  'vice:CIA/shiftregister/cia-sdr-icr/cia2-sdr-icr-test2-0_7f.prg,new': 5.5,
  'vice:CIA/shiftregister/cia-sdr-icr/cia2-sdr-icr-test2-0_7f.prg,old': 5.8,
  'vice:CIA/tod/fix-min.prg,old': 2,
  'vice:CIA/tod/hzsync0.prg,old': 2.1,
  'vice:CIA/tod/hzsync2.prg,old': 2.1,
  'vice:CIA/tod/hzsync5.prg,old': 2.3,
  'vice:CIA/tod/hzsync6.prg,old': 2.4,
  'vice:CPU/64doc/dadc.prg,old': 2.3,
  'vice:CPU/64doc/droradc.prg,old': 2.2,
  'vice:CPU/ane/ane-border.prg,old': 2.7,
  'vice:CPU/ane/ane-none.prg,old': 2.7,
  'vice:CPU/ane/ane.prg,old': 2.7,
  'vice:CPU/asap/cpu_decimal.prg,old': 5.3,
  'vice:CPU/bclark/decimalmode.prg,old': 2.6,
  'vice:CPU/decimalmode/scanner.prg,old': 32.5,
  'vice:CPU/kdormann/6502_functional_test.prg,old': 4.4,
  'vice:CPU/lax/lax-border.prg,old': 2.1,
  'vice:CPU/lax/lax-none.prg,old': 2.2,
  'vice:CPU/lax/lax.prg,old': 2.1,
  'vice:CPU/shxy/shx-test.prg,old': 6.5,
  'vice:VICII/split-tests/bascan/bascan.prg,old': 3.2,
  'vice:VICII/split-tests/lightpen/lightpen.prg,old': 3.6,
  'vice:VICII/split-tests/spritescan/spritescan.prg,old': 5.8,
  'vice:VICII/spritegap/spritegap2.prg,old': 22.2,
  'vice:VICII/spritegap/spritegap3.prg,old': 17.3,
  'vice:VICII/spritesteal/spritesteal.prg,old': 2,
  'vice:interrupts/irqdma/nmitest6.prg,new': 25.7,
  'vice:interrupts/irqdma/nmitest6.prg,old': 21.2,
  'vice:interrupts/irqdma/nmitest6b.prg,new': 29.7,
  'vice:interrupts/irqdma/nmitest6b.prg,old': 27.3,
  'vice:interrupts/irqdma/test1.prg,old': 14,
  'vice:interrupts/irqdma/test1b.prg,old': 32.8,
  'vice:interrupts/irqdma/test2.prg,old': 27.1,
  'vice:interrupts/irqdma/test2b.prg,old': 25.4,
  'vice:interrupts/irqdma/test3.prg,old': 15.8,
  'vice:interrupts/irqdma/test3b.prg,old': 15,
  'vice:interrupts/irqdma/test4.prg,old': 22,
  'vice:interrupts/irqdma/test4b.prg,old': 20.1,
  'vice:interrupts/irqdma/test5.prg,old': 19.4,
  'vice:interrupts/irqdma/test5b.prg,old': 22,
  'vice:interrupts/irqdma/test6.prg,old': 22,
  'vice:interrupts/irqdma/test6b.prg,new': 21.9,
  'vice:interrupts/irqdma/test6b.prg,old': 21.7,
  'vice:interrupts/irqdma/test7.prg,old': 15.1,
  'vice:interrupts/irqdma/test7b.prg,old': 16.8,
};
