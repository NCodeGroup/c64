// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Starts a runner that tools/trace-compare.mjs reads a trace from, tools/trace.mjs or the oracle, as a child process,
// apart so that tests can check it without the oracle's build.

import { spawn } from 'node:child_process';
import { PassThrough } from 'node:stream';

const TAIL_CHARS = 2000;

function describe(error) {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Starts a runner as a child process.
 * @param {string} command the program
 * @param {string[]} args its arguments
 * @returns {{ name: string, stream: import('node:stream').Readable, exit: Promise<number>, tail: () => string,
 *   stop: () => void }} its name, its standard output as a stream, its exit code (-1 when it fails to start or a signal
 *   ends it), the last 2,000 characters of its standard error, and a function that ends it and its stream
 */
export function startRunner(command, args) {
  const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  // Node.js resumes a child's standard output that nothing reads when the child exits, which drops what it holds, and
  // tools/trace-compare.mjs reads this stream only after the other runner's first line: piping it into a stream of our
  // own at once keeps the output of a runner that exits first.
  const stream = new PassThrough();
  child.stdout.pipe(stream);
  child.stdout.on('error', (error) => stream.destroy(error));
  let tail = '';
  child.stderr.on('data', (chunk) => {
    tail = (tail + chunk.toString('utf8')).slice(-TAIL_CHARS);
  });
  const exit = new Promise((resolveExit) => {
    child.on('error', (error) => {
      tail += `${describe(error)}\n`;
      resolveExit(-1);
    });
    child.on('close', (code) => resolveExit(code ?? -1));
  });
  return {
    name: command,
    stream,
    exit,
    tail: () => tail,
    stop() {
      child.kill();
      child.stdout.destroy();
      stream.destroy();
    },
  };
}
