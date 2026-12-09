// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Reads a trace line by line for tools/trace-compare.mjs, apart so that tests can feed it chunks cut at any place.

// The consumed bytes a reader keeps for the lines before a difference.
const KEEP_BYTES = 2048;

// Reads one trace line by line from an async iterator of chunks, keeping the last consumed bytes for the report.
export class LineReader {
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
