// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  CTL_STATUS_FIRST,
  RUN_ERROR,
  RUN_JAMMED,
  RUN_PAUSED,
  RUN_RUNNING,
  S_RUN_STATE,
} from '../../packages/core/src/protocol/layout.ts';
import type {
  DebugExitMessage,
  ErrorMessage,
  OkMessage,
  StateMessage,
} from '../../packages/core/src/protocol/messages.ts';
import { FakeMachine } from './fake-machine.ts';
import { FakeTimers } from './fake-timers.ts';
import { Host, MODES } from './harness.ts';

const CAP_CYCLES = 98_524;
const JAM_PC = 0x1234;

describe.each(MODES)('%s path', (mode) => {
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

  const stateOf = (runState: number) => host.waitFor<StateMessage>('state', (m) => m.runState === runState);
  const errorOf = (code: string) => host.waitFor<ErrorMessage>('error', (m) => m.code === code);

  const powerOn = async () => {
    host.post({ type: 'power', on: true });
    await stateOf(RUN_PAUSED);
  };

  const romImages = (kernal = 8192) => ({
    type: 'roms',
    kernal: new ArrayBuffer(kernal),
    basic: new ArrayBuffer(8192),
    chargen: new ArrayBuffer(4096),
  });

  it('hands the kernal image to the machine', async () => {
    host.post(romImages());
    await host.settle();
    expect(machine.roms?.kernal.length).toBe(8192);
  });

  it('hands the basic image to the machine', async () => {
    host.post(romImages());
    await host.settle();
    expect(machine.roms?.basic.length).toBe(8192);
  });

  it('hands the chargen image to the machine', async () => {
    host.post(romImages());
    await host.settle();
    expect(machine.roms?.chargen.length).toBe(4096);
  });

  it('answers a kernal of 10 bytes with rom', async () => {
    host.post(romImages(10));
    expect((await errorOf('rom')).code).toBe('rom');
  });

  it('answers roms without chargen with message', async () => {
    host.post({ type: 'roms', kernal: new ArrayBuffer(8192), basic: new ArrayBuffer(8192) });
    expect((await errorOf('message')).code).toBe('message');
  });

  it('answers power on with the paused state', async () => {
    host.post({ type: 'power', on: true });
    expect((await stateOf(RUN_PAUSED)).runState).toBe(RUN_PAUSED);
  });

  it('powers the machine on', async () => {
    await powerOn();
    expect(machine.powerOns).toBe(1);
  });

  it('refuses run before power with state', async () => {
    host.post({ type: 'run' });
    expect((await errorOf('state')).code).toBe('state');
  });

  it('answers run after power with the running state', async () => {
    await powerOn();
    host.post({ type: 'run' });
    expect((await stateOf(RUN_RUNNING)).runState).toBe(RUN_RUNNING);
  });

  it('runs 100 ms of cycles in 100 ms', async () => {
    await powerOn();
    host.post({ type: 'run' });
    await stateOf(RUN_RUNNING);
    timers.advance(100);
    expect(machine.cycle).toBe(CAP_CYCLES);
  });

  it('stops the cycles on pause', async () => {
    await powerOn();
    host.post({ type: 'run' });
    await stateOf(RUN_RUNNING);
    timers.advance(100);
    host.post({ type: 'pause' });
    await stateOf(RUN_PAUSED);
    timers.advance(100);
    expect(machine.cycle).toBe(CAP_CYCLES);
  });

  it('answers pause with the paused state', async () => {
    await powerOn();
    host.post({ type: 'run' });
    await stateOf(RUN_RUNNING);
    host.post({ type: 'pause' });
    expect((await stateOf(RUN_PAUSED)).runState).toBe(RUN_PAUSED);
  });

  it('makes up at most 100 ms after a stall', async () => {
    await powerOn();
    host.post({ type: 'run' });
    await stateOf(RUN_RUNNING);
    timers.skip(1000);
    timers.advance(0);
    expect(machine.cycle).toBe(CAP_CYCLES);
  });

  it('answers power off with the off state', async () => {
    await powerOn();
    host.post({ type: 'power', on: false });
    expect((await stateOf(0)).runState).toBe(0);
  });

  it('stops the pacer on power off', async () => {
    await powerOn();
    host.post({ type: 'run' });
    await stateOf(RUN_RUNNING);
    host.post({ type: 'power', on: false });
    await stateOf(0);
    timers.advance(100);
    expect(machine.cycle).toBe(0);
  });

  it('refuses reset while off with state', async () => {
    host.post({ type: 'reset' });
    expect((await errorOf('state')).code).toBe('state');
  });

  it('resets the machine while paused', async () => {
    await powerOn();
    host.post({ type: 'reset', requestId: 2 });
    await host.waitFor<OkMessage>('ok');
    expect(machine.resets).toBe(1);
  });

  it('answers a jam with the jammed state', async () => {
    await powerOn();
    machine.jamNext = true;
    host.post({ type: 'run' });
    await stateOf(RUN_RUNNING);
    timers.advance(4);
    const jam = await stateOf(RUN_JAMMED);
    expect([jam.reason, jam.pc]).toEqual(['jam', JAM_PC]);
  });

  it('refuses run while jammed with state', async () => {
    await powerOn();
    machine.jamNext = true;
    host.post({ type: 'run' });
    await stateOf(RUN_RUNNING);
    timers.advance(4);
    await stateOf(RUN_JAMMED);
    host.post({ type: 'run' });
    expect((await errorOf('state')).code).toBe('state');
  });

  it('returns a jammed machine to paused on reset', async () => {
    await powerOn();
    machine.jamNext = true;
    host.post({ type: 'run' });
    await stateOf(RUN_RUNNING);
    timers.advance(4);
    await stateOf(RUN_JAMMED);
    host.post({ type: 'reset' });
    expect((await stateOf(RUN_PAUSED)).runState).toBe(RUN_PAUSED);
  });

  it('posts debugExit with the code the machine holds', async () => {
    await powerOn();
    machine.debugExitNext = 0;
    host.post({ type: 'run' });
    await stateOf(RUN_RUNNING);
    timers.advance(4);
    expect((await host.waitFor<DebugExitMessage>('debugExit')).code).toBe(0);
  });

  const failTick = async () => {
    await powerOn();
    machine.throwNext = new Error('the machine broke');
    host.post({ type: 'run' });
    await stateOf(RUN_RUNNING);
    timers.advance(4);
  };

  it('answers a failing tick with the error run state', async () => {
    await failTick();
    const state = await stateOf(RUN_ERROR);
    expect([state.runState, state.reason]).toEqual([RUN_ERROR, 'error']);
  });

  it('answers a failing tick with an internal error carrying its text', async () => {
    await failTick();
    const error = await errorOf('internal');
    expect(error.message).toBe('the machine broke');
  });

  it('arms no tick after a failing tick', async () => {
    await failTick();
    await stateOf(RUN_ERROR);
    const cycle = machine.cycle;
    timers.advance(100);
    expect(machine.cycle).toBe(cycle);
  });

  it('answers run with ok and its requestId', async () => {
    await powerOn();
    host.post({ type: 'run', requestId: 5 });
    expect((await host.waitFor<OkMessage>('ok')).requestId).toBe(5);
  });

  it('follows the run state in the status words', async () => {
    await powerOn();
    host.post({ type: 'run' });
    await stateOf(RUN_RUNNING);
    timers.advance(100);
    await host.settle();
    expect(host.status()[S_RUN_STATE - CTL_STATUS_FIRST]).toBe(RUN_RUNNING);
  });
});
