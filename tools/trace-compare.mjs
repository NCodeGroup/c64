// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Runs this project's 6510 and VirtualC64's Peddle from one start state in scope `cpu`, or this project's machine and
// VirtualC64's from one start state in scope `c64`, reads both traces line by line in step and reports the first cycle
// that differs (docs/designs/emulator-design.md, sections 11.1 to 11.3; ADR-1010, ADR-1014, ADR-1018, ADR-1024,
// ADR-1026). The columns are the fields of the groups `b`, `c`, `v`, `1`, `2` and `p`, named `b.data`, `v.raster`,
// `1.ta`, `p.data` and so on. Only the current buffer and the last 2,048 consumed bytes of each side are held, so a
// trace of any length is compared in constant memory. The entries of the skips file (tools/oracle/skips.json) mask the
// columns they list on the lines they select; an entry has evidence or the file is refused. The oracle is built by
// tools/oracle/fetch.mjs, which this tool starts. With --frame, in scope `c64`, two equal traces are followed by the
// comparison of the last whole frame of the run, pixel by pixel, from the frame file each runner writes (section 11.5;
// ADR-1036); no skip masks a pixel.
// Usage: node tools/trace-compare.mjs <file.start.json> [--skips <file>] [--ours <trace file>] [--oracle <trace file>]
// [--frame] [--ours-frame <frame file>] [--oracle-frame <frame file>] [--require-oracle]
// --ours and --oracle read a stored trace instead of starting that runner, and --ours-frame and --oracle-frame a stored
// frame file, either of which also asks for the frames' comparison.
// Exit code: 0 when the traces are equal (up to the skips), and the frames where they are compared, or the comparison
// is skipped because the oracle's tools are missing, 1 when the traces or the frames differ, 2 on a usage error, a
// wrong skips file, headers that do not match, a frame file that is missing or malformed or a runner that failed. With
// --require-oracle, or where CI is `true`, missing tools are exit 2.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LineReader } from './trace-lines.mjs';
import { startRunner } from './trace-runner.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DEFAULT_SKIPS = join(ROOT, 'tools', 'oracle', 'skips.json');
const DATA_LOCK = join(ROOT, 'test', 'data.lock.json');
const FETCH = join(ROOT, 'tools', 'oracle', 'fetch.mjs');
const RUNNER = join(ROOT, '.cache', 'oracle', 'build', 'bin', process.platform === 'win32' ? 'oracle.exe' : 'oracle');
const TRACE = join(ROOT, 'tools', 'trace.mjs');
const HEADER_PREFIX = '#ncode-c64-trace ';
const LINES_BEFORE = 16;
// A frame file (docs/designs/emulator-design.md, section 11.5): its header line holds the window's width and height and
// the frame's line and column of its first pixel, and each row is a list of runs, a palette index as one hexadecimal
// digit and a count.
const FRAME_HEADER = /^#ncode-c64-frame (\d+) (\d+) (\d+) (\d+)$/;
const FRAME_RUN = /^([0-9a-f])\*([1-9][0-9]*)$/;
// Column c of a row of the frame is X coordinate c - COLUMN_OF_X0 (docs/designs/vic-ii.md, section 15).
const COLUMN_OF_X0 = 112;
// A line starts `<cycle> b <k> <addr> <data>`: the offsets of `k` and `data` from the space after the cycle, and the
// two kinds the count of an instruction's cycles reads (docs/designs/emulator-design.md, section 11.2).
const KIND_OFFSET = 3;
const OPCODE_OFFSET = 10;
const KIND_FETCH = 0x73; // `s`, an opcode fetch, whose data is the opcode
const KIND_HELD = 0x68; // `h`, held by RDY, which counts as the cycle it waits for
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
      // A held line belongs to the cycle it waits for, the one after the last cycle counted (ADR-1026).
      const cycleOfLine = kind === KIND_HELD ? cycleInInstruction + 1 : cycleInInstruction;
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
          if (entry.columns.includes(column) && matches(entry, Number(cycle), opcode, cycleOfLine)) {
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

// Reads the frame file of `side`, 'ours' or 'oracle': its header's four numbers, its rows as palette indexes and its
// lines as text.
function readFrame(path, side) {
  let lines;
  try {
    lines = readFileSync(path, 'utf8').split(/\r?\n/);
  } catch (error) {
    throw new UsageError(`the ${side} frame ${path}: ${describe(error)}`);
  }
  const header = FRAME_HEADER.exec(lines[0]);
  if (header === null) throw new UsageError(`the ${side} frame has no header`);
  const [width, height, top, left] = header.slice(1).map(Number);
  // The file ends with a line break, so the piece after the last row is empty.
  if (lines.length !== height + 2 || lines[height + 1] !== '') {
    throw new UsageError(`the ${side} frame does not hold ${height} rows`);
  }
  const rows = [];
  for (let r = 0; r < height; r++) {
    const row = new Uint8Array(width);
    let x = 0;
    for (const run of lines[r + 1].split(' ')) {
      const match = FRAME_RUN.exec(run);
      const count = match === null ? width + 1 : Number(match[2]);
      if (x + count > width) throw new UsageError(`line ${top + r} of the ${side} frame is malformed: ${lines[r + 1]}`);
      row.fill(Number.parseInt(match[1], 16), x, x + count);
      x += count;
    }
    if (x !== width) throw new UsageError(`line ${top + r} of the ${side} frame is malformed: ${lines[r + 1]}`);
    rows.push(row);
  }
  return { header: lines[0], width, height, top, left, rows, lines };
}

// Compares two frames pixel by pixel and reports the first pixel that differs, in the order of the rows.
function compareFrames(ours, oracle) {
  if (ours.header !== oracle.header) {
    throw new UsageError(`the frame headers differ: ours ${ours.header}, oracle ${oracle.header}`);
  }
  let first = -1;
  let count = 0;
  for (let i = 0; i < ours.width * ours.height; i++) {
    const r = Math.floor(i / ours.width);
    if (ours.rows[r][i % ours.width] === oracle.rows[r][i % ours.width]) continue;
    if (count++ === 0) first = i;
  }
  if (count === 0) {
    report(`frame equal, ${ours.width} by ${ours.height} pixels`);
    return 0;
  }
  const r = Math.floor(first / ours.width);
  const x = first % ours.width;
  const column = ours.left + x;
  report(
    `first frame difference at line ${ours.top + r}, column ${column}, X ${column - COLUMN_OF_X0}: ` +
      `ours ${ours.rows[r][x].toString(16)}, oracle ${oracle.rows[r][x].toString(16)}`,
  );
  report(`  ${count} of the frame's ${ours.width * ours.height} pixels differ`);
  report(`ours:   ${ours.lines[r + 1]}`);
  report(`oracle: ${oracle.lines[r + 1]}`);
  return 1;
}

function parseArgs(args) {
  const options = {
    start: '',
    skips: DEFAULT_SKIPS,
    ours: '',
    oracle: '',
    frame: false,
    oursFrame: '',
    oracleFrame: '',
    required: false,
  };
  const value = (i, name) => {
    if (args[i + 1] === undefined) throw new UsageError(`${name} needs a file`);
    return args[i + 1];
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--skips') options.skips = resolve(process.cwd(), value(i++, arg));
    else if (arg === '--ours') options.ours = resolve(process.cwd(), value(i++, arg));
    else if (arg === '--oracle') options.oracle = resolve(process.cwd(), value(i++, arg));
    else if (arg === '--frame') options.frame = true;
    else if (arg === '--ours-frame') options.oursFrame = resolve(process.cwd(), value(i++, arg));
    else if (arg === '--oracle-frame') options.oracleFrame = resolve(process.cwd(), value(i++, arg));
    else if (arg === '--require-oracle') options.required = true;
    else if (arg.startsWith('-')) throw new UsageError(`unknown option ${arg}`);
    else if (options.start === '') options.start = resolve(process.cwd(), arg);
    else throw new UsageError(`unexpected argument ${arg}`);
  }
  if (options.start === '') {
    throw new UsageError(
      'usage: node tools/trace-compare.mjs <file.start.json> [--skips <file>] [--ours <trace file>] ' +
        '[--oracle <trace file>] [--frame] [--ours-frame <frame file>] [--oracle-frame <frame file>] [--require-oracle]',
    );
  }
  options.frame ||= options.oursFrame !== '' || options.oracleFrame !== '';
  for (const side of ['ours', 'oracle']) {
    if (options.frame && options[side] !== '' && options[`${side}Frame`] === '') {
      throw new UsageError(`--frame with --${side} needs --${side}-frame`);
    }
  }
  return options;
}

async function main(args) {
  const runners = [];
  let frameDir = '';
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
    // Each side's frame file: a stored one, or one in a temporary folder that its runner writes.
    const frames = { ours: options.oursFrame, oracle: options.oracleFrame };
    const frameArgs = (side) => {
      if (!options.frame || frames[side] !== '') return [];
      if (frameDir === '') frameDir = mkdtempSync(join(tmpdir(), 'trace-compare-'));
      frames[side] = join(frameDir, `${side}.frame.txt`);
      return ['--frame', frames[side]];
    };
    const ours =
      options.ours === ''
        ? startRunner(process.execPath, [TRACE, '--start', options.start, ...frameArgs('ours')])
        : fileSource(options.ours);
    runners.push(ours);
    const oracle =
      options.oracle === ''
        ? startRunner(RUNNER, ['--start', options.start, ...frameArgs('oracle')])
        : fileSource(options.oracle);
    runners.push(oracle);
    try {
      const result = await compare(ours, oracle, startHash, entries);
      if (result !== 0 || !options.frame) return result;
      return compareFrames(readFrame(frames.ours, 'ours'), readFrame(frames.oracle, 'oracle'));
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
    if (frameDir !== '') rmSync(frameDir, { recursive: true, force: true });
  }
}

process.exitCode = await main(process.argv.slice(2));
