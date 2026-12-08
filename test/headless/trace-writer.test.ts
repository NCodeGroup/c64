// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { LineState } from '../../packages/core/src/clock/lines.ts';
import { FlatBus } from '../../packages/core/src/cpu/bus.ts';
import { KIND_FETCH, KIND_HELD, KIND_READ, KIND_WRITE } from '../../packages/core/src/cpu/cpu-states.ts';
import { TraceWriter } from '../../packages/core/src/headless/trace-writer.ts';
import { CORE_VERSION } from '../../packages/core/src/index.ts';
import { createCpu } from '../cpu/helpers.ts';

function setup() {
  const lines = new LineState();
  const cpu = createCpu(new FlatBus(), lines);
  const texts: string[] = [];
  const writer = new TraceWriter({ write: (text) => texts.push(text) });
  return { lines, cpu, texts, writer };
}

describe('TraceWriter', () => {
  it('writes the header with the start state hash', () => {
    const { texts, writer } = setup();
    writer.header('abc123');
    writer.end();
    expect(texts.join('')).toBe(
      `#ncode-c64-trace {"v":1,"scope":"cpu","producer":"ncode-c64 ${CORE_VERSION}","columns":["bus","cpu"],"start":"abc123"}\n`,
    );
  });

  it('writes a fetch line with its cpu group', () => {
    const { cpu, lines, texts, writer } = setup();
    cpu.kind = KIND_FETCH;
    cpu.addr = 0x0400;
    cpu.data = 0xd8;
    cpu.s = 0xfd;
    cpu.p = 0x04;
    writer.cycle(2, cpu, lines);
    writer.end();
    expect(texts.join('')).toBe('2 b s 0400 d8 00 c 0400 00 00 00 fd 34\n');
  });

  it('writes read and write lines without a cpu group', () => {
    const { cpu, lines, texts, writer } = setup();
    cpu.kind = KIND_READ;
    cpu.addr = 0x00fb;
    cpu.data = 0x12;
    writer.cycle(3, cpu, lines);
    cpu.kind = KIND_WRITE;
    cpu.addr = 0x01fd;
    cpu.data = 0xab;
    writer.cycle(4, cpu, lines);
    writer.end();
    expect(texts.join('')).toBe('3 b r 00fb 12 00\n4 b w 01fd ab 00\n');
  });

  it('puts the three lines in the lines field', () => {
    const { cpu, lines, texts, writer } = setup();
    lines.irqLine = 2;
    lines.nmiLine = 1;
    lines.baLow = 3;
    cpu.kind = KIND_READ;
    cpu.addr = 0x0001;
    cpu.data = 0x00;
    writer.cycle(0, cpu, lines);
    writer.end();
    expect(texts.join('')).toBe('0 b r 0001 00 07\n');
  });

  it('writes held cycles with the address of the next line', () => {
    const { cpu, lines, texts, writer } = setup();
    lines.baLow = 1;
    cpu.kind = KIND_HELD;
    writer.cycle(5, cpu, lines);
    writer.cycle(6, cpu, lines);
    expect(texts).toEqual([]);
    lines.baLow = 0;
    cpu.kind = KIND_READ;
    cpu.addr = 0x1234;
    cpu.data = 0x56;
    writer.cycle(7, cpu, lines);
    writer.end();
    expect(texts.join('')).toBe('5 b h 1234 -- 04\n6 b h 1234 -- 04\n7 b r 1234 56 00\n');
  });

  it('writes held cycles still waiting at the end with ----', () => {
    const { cpu, lines, texts, writer } = setup();
    lines.baLow = 1;
    cpu.kind = KIND_HELD;
    writer.cycle(9, cpu, lines);
    writer.end();
    expect(texts.join('')).toBe('9 b h ---- -- 04\n');
  });

  it('writes a jam line whatever the kind says', () => {
    const { cpu, lines, texts, writer } = setup();
    lines.baLow = 1;
    cpu.kind = KIND_HELD;
    writer.cycle(1, cpu, lines);
    lines.baLow = 0;
    cpu.jammed = 1;
    writer.cycle(2, cpu, lines);
    writer.end();
    expect(texts.join('')).toBe('1 b h ffff -- 04\n2 b j ffff -- 00\n');
  });

  it('holds the text back until the buffer is full or the trace ends', () => {
    const { cpu, lines, texts, writer } = setup();
    cpu.kind = KIND_READ;
    cpu.addr = 0x0200;
    cpu.data = 0x00;
    for (let i = 0; i < 100; i++) {
      writer.cycle(i, cpu, lines);
    }
    expect(texts).toEqual([]);
    for (let i = 100; i < 5000; i++) {
      writer.cycle(i, cpu, lines);
    }
    expect(texts.length).toBeGreaterThan(0);
    expect(texts[0]!.length).toBeGreaterThanOrEqual(65_536);
    const before = texts.length;
    writer.end();
    expect(texts.length).toBe(before + 1);
    expect(texts.join('').split('\n').length).toBe(5001);
  });
});
