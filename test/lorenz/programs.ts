// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The programs of Lorenz's suite the harness lists, disk by disk in the order of the suite's Makefile for the old CIA,
// the 6526 the core's CIAs default to, and what it does with each (docs/references/lorenz-suite.md, "The programs in
// src/"; docs/references/cia-6526.md). nextdisk1 to nextdisk3 wait for a key and load the next disk's first program
// from drive 8, which comes with E6 (#9): they are listed as the drive's and not run.

/** What the harness does with a program. */
export type LorenzStatus =
  | 'pass' // runs it and expects $00 at $D7FF
  | 'drive' // lists it as needing the drive and runs nothing
  | { readonly bug: number }; // runs it and expects it to fail, as the open Bug of that number records

export interface LorenzProgram {
  readonly name: string;
  readonly disk: number;
  readonly status: LorenzStatus;
}

const DISKS: readonly string[] = [
  'start ldab ldaz ldazx ldaa ldaax ldaay ldaix ldaiy staz stazx staa staax staay staix staiy ldxb ldxz ldxzy ldxa ' +
    'ldxay stxz stxzy stxa ldyb ldyz ldyzx ldya ldyax styz styzx stya taxn tayn txan tyan tsxn txsn phan plan phpn ' +
    'plpn inxn inyn dexn deyn incz inczx inca incax decz deczx deca decax asln aslz aslzx asla aslax lsrn lsrz lsrzx ' +
    'lsra lsrax roln rolz rolzx rola rolax rorn rorz rorzx rora rorax andb andz andzx anda andax anday andix andiy ' +
    'orab oraz orazx oraa oraax oraay oraix oraiy eorb eorz eorzx eora eorax eoray eorix eoriy clcn secn cldn sedn ' +
    'clin sein clvn adcb adcz adczx adca adcax adcay adcix adciy sbcb sbcz sbczx sbca sbcax sbcay sbcix sbciy cmpb ' +
    'cmpz cmpzx cmpa cmpax cmpay cmpix cmpiy cpxb cpxz cpxa cpyb cpyz cpya bitz bita brkn rtin jsrw rtsn jmpw jmpi ' +
    'nextdisk1',
  'beqr bner bmir bplr bcsr bccr bvsr bvcr nopn nopb nopz nopzx nopa nopax asoz asozx asoa asoax asoay asoix asoiy ' +
    'rlaz rlazx rlaa rlaax rlaay rlaix rlaiy lsez lsezx lsea lseax lseay lseix lseiy rraz rrazx rraa rraax rraay ' +
    'rraix rraiy dcmz dcmzx dcma dcmax dcmay dcmix dcmiy insz inszx insa insax insay insix insiy laxz laxzy laxa ' +
    'laxay laxix laxiy axsz axszy axsa axsix alrb arrb sbxb shaay shaiy shxay shyax shsay ancb lasay sbcb-eb trap1 ' +
    'trap2 trap3 trap4 trap5 trap6 trap7 trap8 trap9 trap10 trap11 trap12 trap13 trap14 trap15 trap16 trap17 ' +
    'branchwrap mmufetch mmu cpuport cputiming nextdisk2',
  'irq nmi cia1tb123 cia2tb123 cia1pb6 cia1pb7 cia2pb6 cia2pb7 cia1tab loadth cnto2 icr01 imr flipos oneshot cntdef ' +
    'cia1ta cia1tb cia2ta cia2tb nextdisk3',
  'aneb lxab trap1ane trap2ane trap3ane trap4ane trap5ane trap6ane trap7ane trap8ane trap9ane trap10ane trap11ane ' +
    'trap12ane trap13ane trap14ane trap15ane trap16ane trap17ane trap1lxa trap2lxa trap3lxa trap4lxa trap5lxa ' +
    'trap6lxa trap7lxa trap8lxa trap9lxa trap10lxa trap11lxa trap12lxa trap13lxa trap14lxa trap15lxa trap16lxa ' +
    'trap17lxa finish template',
];

/** The programs that need the drive. */
export const LORENZ_NEEDS_DRIVE: readonly string[] = ['nextdisk1', 'nextdisk2', 'nextdisk3'];

/** Each program that fails in CI, with the number of its open Bug, a sub-issue of #5 naming its first failing check. */
export const LORENZ_BUGS: Readonly<Record<string, number>> = {};

/** Every program, disk 1 first. */
export const LORENZ_PROGRAMS: readonly LorenzProgram[] = DISKS.flatMap((names, index) =>
  names.split(' ').map(
    (name): LorenzProgram => ({
      name,
      disk: index + 1,
      status: LORENZ_NEEDS_DRIVE.includes(name)
        ? 'drive'
        : Object.hasOwn(LORENZ_BUGS, name)
          ? { bug: LORENZ_BUGS[name]! }
          : 'pass',
    }),
  ),
);
