// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { RUN_PAUSED, RUN_RUNNING } from '../../packages/core/src/protocol/layout.ts';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ErrorMessage, LogMessage, OkMessage, StateMessage } from '../../packages/core/src/protocol/messages.ts';
import {
  BASIC_START,
  KEYBOARD_BUFFER,
  KEYBOARD_COUNT,
  READY_CODES,
  SCREEN_COLUMNS,
  SCREEN_RAM,
  VARTAB,
} from '../../packages/core/src/worker/program.ts';
import { FakeMachine } from './fake-machine.ts';
import { FakeTimers } from './fake-timers.ts';
import { Host, MODES } from './harness.ts';

const ADVANCE_MS = 100;
const REQUEST_ID = 7;
const ASCII_RUN = [0x52, 0x55, 0x4e, 0x0d];
const ASCII_SYS_49152 = [0x53, 0x59, 0x53, 0x34, 0x39, 0x31, 0x35, 0x32, 0x0d];
const READY_ROW = 4;

const basicPrg = () => Uint8Array.of(0x01, 0x08, 0xaa, 0xbb);
const machinePrg = () => Uint8Array.of(0x00, 0xc0, 0x60);

describe.each(MODES)('%s path loadProgram', (mode) => {
  let host: Host;
  let timers: FakeTimers;
  let machine: FakeMachine;

  beforeEach(async () => {
    timers = new FakeTimers();
    machine = new FakeMachine();
    host = await Host.start({ mode, timers, machine });
    await host.init();
  });

  afterEach(async () => {
    await host.close();
  });

  const powerOn = async () => {
    host.post({ type: 'power', on: true });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_PAUSED);
  };

  const load = (data: unknown, run: boolean, requestId?: number) => {
    host.post({ type: 'loadProgram', data, name: 'game', run, ...(requestId === undefined ? {} : { requestId }) });
  };

  const showReady = () => {
    READY_CODES.forEach((code, i) => {
      machine.ram[SCREEN_RAM + READY_ROW * SCREEN_COLUMNS + i] = code;
    });
  };

  const startRunning = async () => {
    host.post({ type: 'run' });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_RUNNING);
  };

  const typed = () => Array.from(machine.ram.subarray(KEYBOARD_BUFFER, KEYBOARD_BUFFER + ASCII_SYS_49152.length));

  it('pokes the body at the load address', async () => {
    await powerOn();
    load(basicPrg(), false);
    await host.waitFor<LogMessage>('log', (m) => m.level === 'info');
    const poke = machine.pokes.find((p) => p.address === BASIC_START);
    expect(Array.from(poke?.bytes ?? [])).toEqual([0xaa, 0xbb]);
  });

  it('sets VARTAB to the end of a BASIC program', async () => {
    await powerOn();
    load(basicPrg(), false);
    await host.waitFor<LogMessage>('log', (m) => m.level === 'info');
    const poke = machine.pokes.find((p) => p.address === VARTAB);
    expect(Array.from(poke?.bytes ?? [])).toEqual([0x03, 0x08]);
  });

  it('answers ok with the request id', async () => {
    await powerOn();
    load(basicPrg(), false, REQUEST_ID);
    const ok = await host.waitFor<OkMessage>('ok');
    expect(ok.requestId).toBe(REQUEST_ID);
  });

  it('logs the load', async () => {
    await powerOn();
    load(basicPrg(), false);
    const log = await host.waitFor<LogMessage>('log', (m) => m.level === 'info');
    expect(log.message).toBe('loaded game: 2 bytes at $0801');
  });

  it('sets no VARTAB for a program elsewhere', async () => {
    await powerOn();
    load(machinePrg(), false);
    await host.waitFor<LogMessage>('log', (m) => m.level === 'info');
    expect(machine.pokes.some((p) => p.address === VARTAB)).toBe(false);
  });

  it('types RUN when the screen shows READY.', async () => {
    await powerOn();
    showReady();
    load(basicPrg(), true);
    await host.waitFor<LogMessage>('log', (m) => m.level === 'info');
    expect(Array.from(machine.ram.subarray(KEYBOARD_BUFFER, KEYBOARD_BUFFER + ASCII_RUN.length))).toEqual(ASCII_RUN);
  });

  it('sets the keyboard count to the keys typed', async () => {
    await powerOn();
    showReady();
    load(basicPrg(), true);
    await host.waitFor<LogMessage>('log', (m) => m.level === 'info');
    expect(machine.ram[KEYBOARD_COUNT]).toBe(ASCII_RUN.length);
  });

  it('types nothing until the screen shows READY.', async () => {
    await powerOn();
    load(basicPrg(), true);
    await host.waitFor<LogMessage>('log', (m) => m.level === 'info');
    await startRunning();
    timers.advance(ADVANCE_MS);
    expect(machine.ram[KEYBOARD_COUNT]).toBe(0);
  });

  it('types once the screen shows READY.', async () => {
    await powerOn();
    load(basicPrg(), true);
    await host.waitFor<LogMessage>('log', (m) => m.level === 'info');
    await startRunning();
    timers.advance(ADVANCE_MS);
    showReady();
    timers.advance(ADVANCE_MS);
    expect(machine.ram[KEYBOARD_COUNT]).toBe(ASCII_RUN.length);
  });

  it('types SYS and the address for a program elsewhere', async () => {
    await powerOn();
    showReady();
    load(machinePrg(), true);
    await host.waitFor<LogMessage>('log', (m) => m.level === 'info');
    expect(typed()).toEqual(ASCII_SYS_49152);
  });

  it('sets the keyboard count for SYS', async () => {
    await powerOn();
    showReady();
    load(machinePrg(), true);
    await host.waitFor<LogMessage>('log', (m) => m.level === 'info');
    expect(machine.ram[KEYBOARD_COUNT]).toBe(ASCII_SYS_49152.length);
  });

  it('types nothing when run is false', async () => {
    await powerOn();
    showReady();
    load(basicPrg(), false);
    await host.waitFor<LogMessage>('log', (m) => m.level === 'info');
    await startRunning();
    timers.advance(ADVANCE_MS);
    expect(machine.ram[KEYBOARD_COUNT]).toBe(0);
  });

  it('answers a program of two bytes with program', async () => {
    await powerOn();
    load(Uint8Array.of(0x01, 0x08), false);
    const error = await host.waitFor<ErrorMessage>('error');
    expect(error.code).toBe('program');
  });

  it('answers data that is not bytes with message', async () => {
    await powerOn();
    load('x', false);
    const error = await host.waitFor<ErrorMessage>('error');
    expect(error.code).toBe('message');
  });

  it('answers loadProgram while off with state', async () => {
    load(basicPrg(), false);
    const error = await host.waitFor<ErrorMessage>('error');
    expect(error.code).toBe('state');
  });

  it('drops pending keys at power on', async () => {
    await powerOn();
    load(basicPrg(), true);
    await host.waitFor<LogMessage>('log', (m) => m.level === 'info');
    host.post({ type: 'power', on: true });
    await host.settle();
    showReady();
    await startRunning();
    timers.advance(ADVANCE_MS);
    expect(machine.ram[KEYBOARD_COUNT]).toBe(0);
  });
});
