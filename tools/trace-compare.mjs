// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Runs this project's 6510 and VirtualC64's Peddle from one start state in scope `cpu`, or this project's machine and
// VirtualC64's from one start state in scope `c64`, reads both traces line by line in step and reports the first cycle
// that differs (docs/designs/emulator-design.md, sections 11.1 to 11.3; ADR-1010, ADR-1014, ADR-1018, ADR-1024). The
// columns are the fields of the groups `b`, `c`, `v`, `1`, `2` and `p`, named `b.data`, `v.raster`, `1.ta`, `p.data`
// and so on. Only the current buffer and the last 2,048 consumed bytes of each side are held, so a trace of any length
// is compared in constant memory. The entries of the skips file (tools/oracle/skips.json) mask the columns they list on
// the lines they select; an entry has evidence or the file is refused. The oracle is built by tools/oracle/fetch.mjs,
// which this tool starts.
// Usage: node tools/trace-compare.mjs <file.start.json> [--skips <file>] [--ours <trace file>] [--oracle <trace file>]
// [--require-oracle]
// --ours and --oracle read a stored trace instead of starting that runner.
// Exit code: 0 when the traces are equal (up to the skips) or the comparison is skipped because the oracle's tools are
// missing, 1 when they differ, 2 on a usage error, a wrong skips file, headers that do not match or a runner that
// failed. With --require-oracle, or where CI is `true`, missing tools are exit 2.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startRunner } from './trace-runner.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DEFAULT_SKIPS = join(ROOT, 'tools', 'oracle', 'skips.json');
const DATA_LOCK = join(ROOT, 'test', 'data.lock.json');
const FETCH = join(ROOT, 'tools', 'oracle', 'fetch.mjs');
const RUNNER = join(ROOT, '.cache', 'oracle', 'build', 'bin', process.platform === 'win32' ? 'oracle.exe' : 'oracle');
const TRACE = join(ROOT, 'tools', 'trace.mjs');
const HEADER_PREFIX = '#ncode-c64-trace ';
const KEEP_BYTES = 2048;
const LINES_BEFORE = 16;
// A line starts `<cycle> b <k> <addr> <data>`: the offsets of `k` and `data` from the space after the cycle, and the
// two kinds the count of an instruction's cycles reads (docs/designs/emulator-design.md, section 11.2).
const KIND_OFFSET = 3;
const OPCODE_OFFSET = 10;
const KIND_FETCH = 0x73; // `s`, an opcode fetch, whose data is the opcode
const KIND_HELD = 0x68; // `h`, held by RDY, which is no cycle of the instruction
const KIND_RESET = 0x78; // `x`, a cycle of the reset sequence before the vector read, which has no current opcode
const GROUPS = {
  b: ['k', 'addr', 'data', 'lines'],
  c: ['pc', 'a', 'x', 'y', 's', 'p'],
  v: ['raster', 'linecycle', 'irqs'],
  1: ['ta', 'tb', 'icr', 'cra', 'crb'],
  2: ['ta', 'tb', 'icr', 'cra', 'crb'],
  p: ['dir', 'data'],
};
const GROUP_ORDER = ['b', 'c', 'v', '1', '2', 'p'];
const COLUMNS = ['cycle', ...GROUP_ORDER.flatMap((letter) => GROUPS[letter].map((f) => `${letter}.${f}`))];
const ID = /^[a-z0-9-]+$/;
const OPCODE = /^[0-9a-f]{2}$/;
const VICE_PATH = /^[A-Za-z0-9._/-]+$/;
const ENTRY_KEYS = new Set(['id', 'tests', 'columns', 'from', 'to', 'when', 'reason', 'evidence']);

class UsageError extends Error {}

function say(message) {
  console.error(`trace-compare: ${message}`);
}

function report(message) {
  console.log(`trace-compare: ${message}`);
}

function describe(error) {
  return error instanceof Error ? error.message : String(error);
}

function isObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isCycle(value, min) {
  return Number.isSafeInteger(value) && value >= min;
}

function slashes(path) {
  return path.replaceAll('\\', '/');
}

// The names of the `harte` set's files and the folder they are in, from test/data.lock.json.
function harteFiles() {
  let lock;
  try {
    lock = JSON.parse(readFileSync(DATA_LOCK, 'utf8'));
  } catch (error) {
    throw new UsageError(`test/data.lock.json: ${describe(error)}`);
  }
  const set = lock?.sets?.harte;
  if (!isObject(set) || typeof set.path !== 'string' || !isObject(set.files)) {
    throw new UsageError('test/data.lock.json has no set "harte"');
  }
  return { path: set.path, files: new Set(Object.keys(set.files)) };
}

// Returns the problem with one entry, or '' when it follows the rules of the design's section 11.1.
function entryProblem(entry, harte) {
  if (!isObject(entry)) return 'is not an object';
  for (const key of Object.keys(entry)) {
    if (!ENTRY_KEYS.has(key)) return `has the unknown field ${key}`;
  }
  if (typeof entry.id !== 'string' || !ID.test(entry.id)) return 'needs an id of [a-z0-9-]';
  const name = `entry ${entry.id}`;
  if (!Array.isArray(entry.tests) || entry.tests.length === 0) return `${name}: tests is not a non-empty array`;
  for (const test of entry.tests) {
    if (typeof test !== 'string' || test === '' || test.includes('\\')) {
      return `${name}: tests holds "*" or start-state paths with forward slashes`;
    }
  }
  if (!Array.isArray(entry.columns) || entry.columns.length === 0) return `${name}: columns is not a non-empty array`;
  for (const column of entry.columns) {
    if (!COLUMNS.includes(column)) return `${name}: unknown column ${JSON.stringify(column)}`;
  }
  if (entry.from !== undefined && !isCycle(entry.from, 0)) return `${name}: from is not a cycle`;
  if (entry.to !== undefined && !isCycle(entry.to, 0)) return `${name}: to is not a cycle`;
  if (entry.from !== undefined && entry.to !== undefined && entry.from > entry.to) return `${name}: from is after to`;
  if (entry.when !== undefined) {
    const when = entry.when;
    if (!isObject(when) || Object.keys(when).some((k) => k !== 'opcode' && k !== 'cycle')) {
      return `${name}: when holds only opcode and cycle`;
    }
    if (typeof when.opcode !== 'string' || !OPCODE.test(when.opcode)) {
      return `${name}: when.opcode is not two lowercase hexadecimal digits`;
    }
    if (!isCycle(when.cycle, 1)) return `${name}: when.cycle is not an integer from 1`;
  }
  if (typeof entry.reason !== 'string' || entry.reason.trim() === '') return `${name}: reason is empty`;
  if (typeof entry.evidence !== 'string' || entry.evidence.trim() === '') {
    return `${name}: evidence is empty, an entry without evidence never masks`;
  }
  if (entry.evidence.startsWith(`${harte.path}/`)) {
    if (!harte.files.has(entry.evidence.slice(harte.path.length + 1))) {
      return `${name}: evidence ${entry.evidence} is not a file of the harte set`;
    }
  } else if (!VICE_PATH.test(entry.evidence) || entry.evidence.split('/').includes('..')) {
    return `${name}: evidence is neither a ${harte.path}/<xx>.json file nor the path of a VICE test program`;
  }
  return '';
}

function loadSkips(path) {
  let skips;
  try {
    skips = JSON.parse(readFileSync(path, 'utf8'));
  } catch (error) {
    throw new UsageError(`skips file ${path}: ${describe(error)}`);
  }
  if (!isObject(skips) || skips.v !== 1 || !Array.isArray(skips.skips)) {
    throw new UsageError(`skips file ${path}: expected { "v": 1, "skips": [...] }`);
  }
  const harte = harteFiles();
  const ids = new Set();
  for (const entry of skips.skips) {
    const problem = entryProblem(entry, harte);
    if (problem !== '') throw new UsageError(`skips file ${path}: ${problem}`);
    if (ids.has(entry.id)) throw new UsageError(`skips file ${path}: duplicate id ${entry.id}`);
    ids.add(entry.id);
  }
  return skips.skips;
}

// Reads one trace line by line from an async iterator of chunks, keeping the last consumed bytes for the report.
class LineReader {
  constructor(iterable) {
    this.iterator = iterable[Symbol.asyncIterator]();
    this.buf = Buffer.alloc(0);
    this.pos = 0;
    this.start = 0;
    this.end = 0;
    this.done = false;
    this.partial = false;
  }

  // Makes the next whole line the current one when the buffer holds it.
  take() {
    const nl = this.buf.indexOf(10, this.pos);
    if (nl !== -1) {
      this.start = this.pos;
      this.end = nl;
      this.pos = nl + 1;
      return true;
    }
    if (this.done && this.pos < this.buf.length) {
      this.start = this.pos;
      this.end = this.buf.length;
      this.pos = this.buf.length;
      return true;
    }
    return false;
  }

  async read() {
    for (;;) {
      if (this.take()) return true;
      if (this.done) return false;
      const result = await this.iterator.next();
      if (result.done) {
        this.done = true;
        continue;
      }
      const keep = Math.max(0, this.pos - KEEP_BYTES);
      if (keep > 0) this.partial = this.buf[keep - 1] !== 10;
      this.buf = Buffer.concat([this.buf.subarray(keep), result.value]);
      this.pos -= keep;
    }
  }

  text(start, end) {
    return this.buf.toString('latin1', start, end);
  }

  // The lines before the one that starts at `lineStart`, oldest first, at most `max` and only whole ones.
  before(lineStart, max) {
    const lines = [];
    let end = this.buf[lineStart - 1] === 10 ? lineStart - 1 : lineStart;
    while (lines.length < max && end > 0) {
      const prev = this.buf.lastIndexOf(10, end - 1);
      if (prev === -1 && this.partial) break;
      lines.push(this.text(prev + 1, end));
      end = prev === -1 ? 0 : prev;
    }
    return lines.reverse();
  }
}

function fileSource(path) {
  return { name: path, stream: createReadStream(path), exit: Promise.resolve(0), tail: () => '', stop() {} };
}

function parseHeader(reader, side) {
  const line = reader.text(reader.start, reader.end);
  if (!line.startsWith(HEADER_PREFIX)) throw new UsageError(`the ${side} trace has no header`);
  try {
    const header = JSON.parse(line.slice(HEADER_PREFIX.length));
    if (!isObject(header)) throw new Error('not an object');
    return header;
  } catch (error) {
    throw new UsageError(`the ${side} header is not JSON: ${describe(error)}`);
  }
}

function checkHeaders(ours, oracle, startHash) {
  const keys = ['v', 'scope', 'columns', 'start'];
  if (ours.model !== undefined || oracle.model !== undefined) keys.push('model');
  for (const key of keys) {
    if (JSON.stringify(ours[key]) !== JSON.stringify(oracle[key])) {
      throw new UsageError(
        `the headers differ in ${key}: ours ${JSON.stringify(ours[key])}, oracle ${JSON.stringify(oracle[key])}`,
      );
    }
  }
  if (ours.start !== startHash) throw new UsageError("the headers' start is not the SHA-256 of the start-state file");
}

// Splits a trace line into { column name: value }; a group a line lacks is absent.
function columnsOf(text) {
  const tokens = text.split(' ');
  const values = new Map([['cycle', tokens[0]]]);
  let i = 1;
  while (i < tokens.length) {
    const fields = GROUPS[tokens[i]];
    if (fields === undefined || i + 1 + fields.length > tokens.length) throw new UsageError(`malformed line: ${text}`);
    for (let f = 0; f < fields.length; f++) values.set(`${tokens[i]}.${fields[f]}`, tokens[i + 1 + f]);
    i += 1 + fields.length;
  }
  return values;
}

function matches(entry, cycle, opcode, cycleInInstruction) {
  if (entry.from !== undefined && cycle < entry.from) return false;
  if (entry.to !== undefined && cycle > entry.to) return false;
  if (entry.when !== undefined && (entry.when.opcode !== opcode || entry.when.cycle !== cycleInInstruction)) {
    return false;
  }
  return true;
}

function printSkips(entries, counts) {
  for (const entry of entries) {
    const count = counts.get(entry.id) ?? 0;
    if (count > 0) report(`skip ${entry.id} masked ${count} lines (${entry.evidence}): ${entry.reason}`);
  }
}

async function compare(ours, oracle, startHash, entries) {
  const a = new LineReader(ours.stream);
  const b = new LineReader(oracle.stream);
  const counts = new Map();

  if (!(await a.read())) throw new UsageError('the ours trace is empty');
  if (!(await b.read())) throw new UsageError('the oracle trace is empty');
  checkHeaders(parseHeader(a, 'ours'), parseHeader(b, 'oracle'), startHash);

  let cycles = 0;
  let opcode = '';
  let cycleInInstruction = 0;
  for (;;) {
    const aHas = a.take() || (await a.read());
    const bHas = b.take() || (await b.read());
    if (!aHas && !bHas) break;

    let differing;
    let cycle;
    let aText = '';
    let bText = '';
    if (!aHas || !bHas) {
      const rest = aHas ? a : b;
      aText = aHas ? a.text(a.start, a.end) : '(end of trace)';
      bText = bHas ? b.text(b.start, b.end) : '(end of trace)';
      cycle = rest.text(rest.start, rest.end).split(' ', 1)[0];
      differing = [['(end)', aHas ? 'a line' : 'the end', bHas ? 'a line' : 'the end']];
    } else {
      let i = a.start;
      while (a.buf[i] !== 32 && i < a.end) i++;
      const kind = a.buf[i + KIND_OFFSET];
      if (kind === KIND_FETCH) {
        opcode = a.text(i + OPCODE_OFFSET, i + OPCODE_OFFSET + 2);
        cycleInInstruction = 1;
      } else if (kind === KIND_RESET) {
        opcode = '';
        cycleInInstruction = 0;
      } else if (kind !== KIND_HELD) {
        cycleInInstruction += 1;
      }
      if (a.end - a.start === b.end - b.start && a.buf.compare(b.buf, b.start, b.end, a.start, a.end) === 0) {
        cycles++;
        continue;
      }
      aText = a.text(a.start, a.end);
      bText = b.text(b.start, b.end);
      const av = columnsOf(aText);
      const bv = columnsOf(bText);
      differing = [];
      for (const column of COLUMNS) {
        const x = av.get(column) ?? '(none)';
        const y = bv.get(column) ?? '(none)';
        if (x !== y) differing.push([column, x, y]);
      }
      cycle = av.get('cycle');
      const masking = new Set();
      const unmasked = differing.filter(([column]) => {
        let masked = false;
        for (const entry of entries) {
          if (entry.columns.includes(column) && matches(entry, Number(cycle), opcode, cycleInInstruction)) {
            masking.add(entry.id);
            masked = true;
          }
        }
        return !masked;
      });
      if (unmasked.length === 0) {
        for (const id of masking) counts.set(id, (counts.get(id) ?? 0) + 1);
        cycles++;
        continue;
      }
    }

    ours.stop();
    oracle.stop();
    report(`first difference at cycle ${cycle}`);
    for (const [column, x, y] of differing) {
      report(column === '(end)' ? `  (end): ours ${x}, oracle ${y}` : `  ${column}: ours ${x}, oracle ${y}`);
    }
    const max = Math.min(LINES_BEFORE, cycles);
    const ended = (reader, has) => (has ? reader.start : reader.buf.length);
    report(`ours, the ${LINES_BEFORE} lines before:`);
    for (const line of a.before(ended(a, aHas), max)) report(`  ${line}`);
    report(`oracle, the ${LINES_BEFORE} lines before:`);
    for (const line of b.before(ended(b, bHas), max)) report(`  ${line}`);
    report(`ours:   ${aText}`);
    report(`oracle: ${bText}`);
    printSkips(entries, counts);
    return 1;
  }

  const codes = await Promise.all([ours.exit, oracle.exit]);
  for (const [i, runner] of [ours, oracle].entries()) {
    if (codes[i] !== 0) {
      say(`${runner.name} exited with ${codes[i]}`);
      if (runner.tail() !== '') console.error(runner.tail());
      return 2;
    }
  }
  report(`equal, ${cycles} cycles`);
  printSkips(entries, counts);
  return 0;
}

function parseArgs(args) {
  const options = { start: '', skips: DEFAULT_SKIPS, ours: '', oracle: '', required: false };
  const value = (i, name) => {
    if (args[i + 1] === undefined) throw new UsageError(`${name} needs a file`);
    return args[i + 1];
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--skips') options.skips = resolve(process.cwd(), value(i++, arg));
    else if (arg === '--ours') options.ours = resolve(process.cwd(), value(i++, arg));
    else if (arg === '--oracle') options.oracle = resolve(process.cwd(), value(i++, arg));
    else if (arg === '--require-oracle') options.required = true;
    else if (arg.startsWith('-')) throw new UsageError(`unknown option ${arg}`);
    else if (options.start === '') options.start = resolve(process.cwd(), arg);
    else throw new UsageError(`unexpected argument ${arg}`);
  }
  if (options.start === '') {
    throw new UsageError(
      'usage: node tools/trace-compare.mjs <file.start.json> [--skips <file>] [--ours <trace file>] ' +
        '[--oracle <trace file>] [--require-oracle]',
    );
  }
  return options;
}

async function main(args) {
  const runners = [];
  try {
    const options = parseArgs(args);
    let bytes;
    let scope;
    try {
      bytes = readFileSync(options.start);
      scope = JSON.parse(bytes.toString('utf8'))?.scope;
    } catch (error) {
      throw new UsageError(`${options.start}: ${describe(error)}`);
    }
    if (scope !== 'cpu' && scope !== 'c64') throw new UsageError(`scope ${JSON.stringify(scope)} is not compared`);
    const startHash = createHash('sha256').update(bytes).digest('hex');
    const startPath = slashes(relative(ROOT, options.start));
    const entries = loadSkips(options.skips).filter((e) => e.tests.includes('*') || e.tests.includes(startPath));

    if (options.oracle === '') {
      const fetched = spawnSync(process.execPath, [FETCH], { cwd: ROOT, stdio: ['ignore', 2, 2] });
      if (fetched.status === 3) {
        if (options.required || process.env.CI === 'true') {
          say('the oracle is required and its tools are missing');
          return 2;
        }
        say('skipped: the oracle is not built, see the message above');
        return 0;
      }
      if (fetched.status !== 0) {
        say('building the oracle failed');
        return 2;
      }
    }
    const ours =
      options.ours === '' ? startRunner(process.execPath, [TRACE, '--start', options.start]) : fileSource(options.ours);
    runners.push(ours);
    const oracle = options.oracle === '' ? startRunner(RUNNER, ['--start', options.start]) : fileSource(options.oracle);
    runners.push(oracle);
    try {
      return await compare(ours, oracle, startHash, entries);
    } catch (error) {
      if (!(error instanceof UsageError)) throw error;
      ours.stop();
      oracle.stop();
      say(error.message);
      for (const runner of runners) {
        if ((await runner.exit) !== 0 && runner.tail() !== '') console.error(runner.tail());
      }
      return 2;
    }
  } catch (error) {
    say(describe(error));
    return 2;
  } finally {
    for (const runner of runners) runner.stop();
  }
}

process.exitCode = await main(process.argv.slice(2));
