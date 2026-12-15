// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Prints the seconds each program of Lorenz's suite and VICE's took in the logs of ROM test runs, such as the logs of
// CI's ROM tests jobs, which run vitest with the verbose reporter, as the entries of ROM_SECONDS in
// test/rom-seconds.ts. It reads a log with its escape characters, as GitHub's API gives it, or with each written as ^[,
// as `gh run view --job <job> --log` prints it. The first log is the reference: each other log's times are scaled so
// the programs it shares with the first take as long in all as they took there, since one runner label assigns machines
// of different speeds. A program's seconds are the median of its scaled times, rounded to a tenth. It prints, sorted by
// key, one line `  '<key>': <seconds>,` for each program of at least --min seconds, 2 by default, then the line
// `// DEFAULT_ROM_SECONDS: <seconds>` with the mean of the others, rounded to a tenth.
// Usage: node tools/rom-seconds.mjs [--min <seconds>] <log> [<log> ...]
// Exit code: 0 when the lines are printed, 1 when a log cannot be read, holds no program's time or shares no program
// with the first log, 2 on a usage error.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { stripVTControlCharacters } from 'node:util';

const TEST = /[✓×] (test\/(?:vice|lorenz)\/[\w.-]+\.test\.ts) > (.+) \(needs C64_ROMS\) (\d+)ms\s*$/;
const VICE = /^(\S+\.prg) on the (old|new) CIA /;
const LORENZ = /^(\S+) /;
const MIN = /^(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/;
const MS_PER_SECOND = 1000;
const TENTHS_PER_SECOND = 10;
const DEFAULT_MIN_SECONDS = 2;
/** The escape character, and the two characters that `gh run view --log` prints for it. */
const ESCAPE = '\u001b';
const CARET_ESCAPE = '^[';

function fail(message, code) {
  console.error(`rom-seconds: ${message}`);
  return code;
}

/** The milliseconds of each program in a log's text, by its key, as test/rom-seconds.ts writes the keys. */
function readTimes(text) {
  const times = new Map();
  for (const line of stripVTControlCharacters(text.replaceAll(CARET_ESCAPE, ESCAPE)).split('\n')) {
    const match = TEST.exec(line);
    if (match === null) continue;
    const name = match[2].split(' > ').at(-1);
    const vice = VICE.exec(name);
    const lorenz = LORENZ.exec(name);
    const key = match[1].startsWith('test/vice/')
      ? vice && `vice:${vice[1]},${vice[2]}`
      : lorenz && `lorenz:${lorenz[1]}`;
    if (key) times.set(key, Number(match[3]));
  }
  return times;
}

/** The median of a list of numbers: the middle one, or the mean of the middle two for an even count. */
function median(values) {
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

/** `ms` in seconds, rounded to a tenth. */
function tenths(ms) {
  return Math.round((ms / MS_PER_SECOND) * TENTHS_PER_SECOND) / TENTHS_PER_SECOND;
}

function main(args) {
  let min = DEFAULT_MIN_SECONDS;
  const logs = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--min') {
      if (args[i + 1] === undefined || !MIN.test(args[i + 1])) return fail('--min needs a number of seconds', 2);
      min = Number(args[++i]);
    } else {
      logs.push(args[i]);
    }
  }
  if (logs.length === 0) return fail('usage: node tools/rom-seconds.mjs [--min <seconds>] <log> [<log> ...]', 2);

  const all = new Map();
  let reference;
  for (const log of logs) {
    let text;
    try {
      text = readFileSync(resolve(process.cwd(), log), 'utf8');
    } catch (error) {
      return fail(`cannot read ${log}: ${error instanceof Error ? error.message : String(error)}`, 1);
    }
    const times = readTimes(text);
    if (times.size === 0) return fail(`${log} holds no time of a program of Lorenz's suite or VICE's`, 1);
    reference ??= times;
    const shared = [...times.keys()].filter((key) => reference.has(key));
    if (shared.length === 0) return fail(`${log} shares no program with ${logs[0]}`, 1);
    const scale =
      shared.reduce((sum, key) => sum + reference.get(key), 0) / shared.reduce((s, k) => s + times.get(k), 0);
    for (const [key, ms] of times) all.set(key, [...(all.get(key) ?? []), ms * scale]);
  }

  const rest = [];
  for (const key of [...all.keys()].sort()) {
    const ms = median(all.get(key));
    if (ms >= min * MS_PER_SECOND) console.log(`  '${key}': ${tenths(ms)},`);
    else rest.push(ms);
  }
  const mean = rest.length === 0 ? 0 : rest.reduce((sum, ms) => sum + ms, 0) / rest.length;
  console.log(`// DEFAULT_ROM_SECONDS: ${tenths(mean)}`);
  return 0;
}

process.exitCode = main(process.argv.slice(2));
