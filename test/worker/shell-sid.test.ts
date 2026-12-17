// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The shell's SID: on init it makes an instance of the SID module through its hook and attaches it, or leaves the
// machine silent and logs why, and it takes the frames of each audio block a run stops at (docs/designs/sid.md,
// section 4).

import { afterEach, describe, expect, it } from 'vitest';
import { RUN_ERROR, RUN_JAMMED, RUN_PAUSED, RUN_RUNNING } from '../../packages/core/src/protocol/layout.ts';
import type {
  ErrorMessage,
  LogMessage,
  ReadyMessage,
  StateMessage,
} from '../../packages/core/src/protocol/messages.ts';
import type { SidEngine } from '../../packages/core/src/sid/engine.ts';
import { PAL_PHI2_HZ } from '../../packages/core/src/worker/machine.ts';
import type { SidFactory } from '../../packages/core/src/worker/shell.ts';
import { StandInEngine } from '../sid/stand-in-engine.ts';
import { FakeMachine } from './fake-machine.ts';
import { FakeTimers } from './fake-timers.ts';
import { Host, MODES } from './harness.ts';

/** What init carries as `sidModule`: only the hook reads it. */
const MODULE = { module: 'the SID module' };
const SAMPLE_RATE = 44_100;
const ENGINE = new StandInEngine();
const AUDIO_BLOCK_CYCLES = 2627;
const BLOCK_FRAMES = 128;
/** The cycles the timer pacer runs in 100 ms, as test/worker/shell-run.test.ts has them. */
const CAP_CYCLES = 98_524;
/** The audio blocks of AUDIO_BLOCK_CYCLES cycles that end by cycle CAP_CYCLES. */
const BLOCKS_IN_CAP = 37;
const REFUSED_RATE = 7999;
const RATE_REFUSAL = `the SID module refused 1 SIDs on a clock of ${PAL_PHI2_HZ} Hz at ${REFUSED_RATE} Hz`;

const makeEngine: SidFactory = () => ENGINE;
/** The text of the exception that fails a run, as a trap of the SID module throws it. */
const TRAP = 'unreachable';
/** The requestId of the power-on whose answer a test reads. */
const POWER_REQUEST = 7;

/** One way init leaves the machine without a SID, and the reason the shell's log gives for it. */
interface Refusal {
  readonly name: string;
  readonly createSid: SidFactory | undefined;
  /** The fields init carries over the harness's own. */
  readonly init: object;
  /** What the machine's attachSid throws, as the engine's refusal of a rate does. */
  readonly refuse: Error | undefined;
  readonly reason: string;
}

const REFUSALS: readonly Refusal[] = [
  {
    name: 'init carries no sidModule',
    createSid: makeEngine,
    init: {},
    refuse: undefined,
    reason: 'init carries no sidModule',
  },
  {
    name: 'the Worker has no hook',
    createSid: undefined,
    init: { sidModule: MODULE },
    refuse: undefined,
    reason: 'this Worker cannot instantiate the SID module',
  },
  {
    name: 'the sampleRate is no number',
    createSid: makeEngine,
    init: { sidModule: MODULE, sampleRate: '44100' },
    refuse: undefined,
    reason: 'init carries no sampleRate as a number',
  },
  {
    name: 'the hook throws',
    createSid: () => {
      throw new TypeError('sidModule is not a WebAssembly.Module');
    },
    init: { sidModule: MODULE },
    refuse: undefined,
    reason: 'the SID module cannot be instantiated: sidModule is not a WebAssembly.Module',
  },
  {
    name: 'the hook throws a string',
    createSid: () => {
      throw 'refused';
    },
    init: { sidModule: MODULE },
    refuse: undefined,
    reason: 'the SID module cannot be instantiated: refused',
  },
  {
    name: 'the engine refuses the rate',
    createSid: makeEngine,
    init: { sidModule: MODULE, sampleRate: REFUSED_RATE },
    refuse: new RangeError(RATE_REFUSAL),
    reason: RATE_REFUSAL,
  },
];

/** One way the new instance of a power-on after a failed run fails, and the text the power-on's error gives for it. */
interface RenewalFailure {
  readonly name: string;
  /** What the hook throws instead of making an engine: an Error, or a string, which is not one. */
  readonly make: Error | string | undefined;
  /** What the machine's attachSid throws. */
  readonly attach: Error | undefined;
  readonly reason: string;
}

const RENEWAL_FAILURES: readonly RenewalFailure[] = [
  { name: 'the hook throws', make: new RangeError('out of memory'), attach: undefined, reason: 'out of memory' },
  { name: 'the hook throws a string', make: 'refused', attach: undefined, reason: 'refused' },
  { name: 'attachSid throws', make: undefined, attach: new RangeError(RATE_REFUSAL), reason: RATE_REFUSAL },
];

describe.each(MODES)('%s path', (mode) => {
  let host: Host;
  let timers: FakeTimers;
  let machine: FakeMachine;

  afterEach(async () => {
    await host.close();
  });

  /** Starts a shell with `createSid` on a fake machine that throws `refuse` from attachSid, and sends init. */
  const start = async (
    createSid: SidFactory | undefined,
    init: object = { sidModule: MODULE, sampleRate: SAMPLE_RATE },
    refuse: Error | undefined = undefined,
  ): Promise<ReadyMessage> => {
    timers = new FakeTimers();
    machine = new FakeMachine();
    machine.refuseSid = refuse;
    host = await Host.start({ mode, timers, machine, createSid });
    return host.init(init);
  };

  /** Starts a shell whose SID attaches, with audio blocks, and runs the machine for 100 ms of the timer pacer. */
  const runWithSid = async () => {
    await start(makeEngine);
    machine.audioBlockCycles = AUDIO_BLOCK_CYCLES;
    host.post({ type: 'power', on: true });
    host.post({ type: 'run' });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_RUNNING);
    timers.advance(100);
  };

  it('hands the hook the sidModule of init', async () => {
    const modules: unknown[] = [];
    await start((module) => {
      modules.push(module);
      return ENGINE;
    });
    expect(modules).toEqual([MODULE]);
  });

  it('attaches the engine the hook makes', async () => {
    await start(makeEngine);
    expect(machine.sids.map((sid) => sid.engine)).toEqual([ENGINE]);
  });

  it("attaches the SID on the machine's clock", async () => {
    await start(makeEngine);
    expect(machine.sids.map((sid) => sid.clockHz)).toEqual([PAL_PHI2_HZ]);
  });

  it('attaches the SID at the sampleRate of init', async () => {
    await start(makeEngine);
    expect(machine.sids.map((sid) => sid.sampleRate)).toEqual([SAMPLE_RATE]);
  });

  it('posts no log once the SID is attached', async () => {
    await start(makeEngine);
    await host.settle();
    expect(host.messages.filter((message) => message.type === 'log')).toEqual([]);
  });

  it.for(REFUSALS)('answers init with ready where $name', async (refusal) => {
    const ready = await start(refusal.createSid, refusal.init, refusal.refuse);
    expect(ready.mode).toBe(mode);
  });

  it.for(REFUSALS)('attaches no SID where $name', async (refusal) => {
    await start(refusal.createSid, refusal.init, refusal.refuse);
    expect(machine.sids).toEqual([]);
  });

  it.for(REFUSALS)('logs why the machine has no SID where $name', async (refusal) => {
    await start(refusal.createSid, refusal.init, refusal.refuse);
    const log = await host.waitFor<LogMessage>('log');
    expect([log.level, log.message]).toEqual(['warn', `the machine has no SID: ${refusal.reason}`]);
  });

  it('takes the frames of each audio block a run stops at', async () => {
    await runWithSid();
    expect(machine.audioTaken).toBe(BLOCKS_IN_CAP * BLOCK_FRAMES);
  });

  it('leaves no frame held after the runs', async () => {
    await runWithSid();
    expect(machine.audioHeld).toBe(0);
  });

  it('runs 100 ms of cycles in 100 ms while the runs stop at each audio block', async () => {
    await runWithSid();
    expect(machine.cycle).toBe(CAP_CYCLES);
  });

  /** The modules the hook of `startPowered` was handed, oldest first. */
  let handed: unknown[] = [];
  /** The engines the hook of `startPowered` made, oldest first. */
  let made: SidEngine[] = [];
  /** What the hook of `startPowered` throws instead of making an engine, while set. */
  let failMake: Error | string | undefined;

  /** Starts a shell whose hook makes a new engine at each call, sends init with `init` and powers the machine on. */
  const startPowered = async (init: object = { sidModule: MODULE, sampleRate: SAMPLE_RATE }) => {
    handed = [];
    made = [];
    failMake = undefined;
    await start((module) => {
      if (failMake !== undefined) throw failMake;
      const engine = new StandInEngine();
      handed.push(module);
      made.push(engine);
      return engine;
    }, init);
    host.post({ type: 'power', on: true });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_PAUSED);
  };

  /** Fails the next run with TRAP, as a trap of the SID module does, and waits for the run state 4. */
  const failRun = async () => {
    machine.throwNext = new Error(TRAP);
    host.post({ type: 'run' });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_RUNNING);
    timers.advance(4);
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_ERROR);
  };

  /** Powers the machine on again and waits until the Worker has handled it. */
  const powerOn = async () => {
    host.post({ type: 'power', on: true });
    await host.settle();
  };

  /** Starts a powered shell, fails a run and makes the next new instance fail as `failure` says. */
  const failRenewal = async (failure: RenewalFailure) => {
    await startPowered();
    await failRun();
    failMake = failure.make;
    machine.refuseSid = failure.attach;
  };

  it('makes a new instance at the power-on after a failed run', async () => {
    await startPowered();
    await failRun();
    await powerOn();
    expect(made.length).toBe(2);
  });

  it('hands the hook the sidModule of init again after a failed run', async () => {
    await startPowered();
    await failRun();
    await powerOn();
    expect(handed).toEqual([MODULE, MODULE]);
  });

  it('attaches the new instance it makes after a failed run', async () => {
    await startPowered();
    await failRun();
    await powerOn();
    expect(machine.sids.map((sid) => sid.engine === made[1])).toEqual([false, true]);
  });

  it("attaches the new instance on the machine's clock at the sampleRate of init", async () => {
    await startPowered();
    await failRun();
    await powerOn();
    expect([machine.sids[1]?.clockHz, machine.sids[1]?.sampleRate]).toEqual([PAL_PHI2_HZ, SAMPLE_RATE]);
  });

  it('attaches the new instance before it powers the machine on', async () => {
    await startPowered();
    await failRun();
    const sidsAtPowerOn: number[] = [];
    const powerOnMachine = machine.powerOn.bind(machine);
    machine.powerOn = () => {
      sidsAtPowerOn.push(machine.sids.length);
      powerOnMachine();
    };
    await powerOn();
    expect(sidsAtPowerOn).toEqual([2]);
  });

  it('powers the machine on after the new instance', async () => {
    await startPowered();
    await failRun();
    await powerOn();
    expect(machine.powerOns).toBe(2);
  });

  it('makes one new instance for a failed run however often it powers on', async () => {
    await startPowered();
    await failRun();
    await powerOn();
    await powerOn();
    expect(made.length).toBe(2);
  });

  it('makes no new instance at a power-on after runs that did not fail', async () => {
    await startPowered();
    await powerOn();
    expect(made.length).toBe(1);
  });

  it('makes no new instance at a power-on after a refused command', async () => {
    await startPowered();
    host.post({ type: 'power' });
    await host.waitFor<ErrorMessage>('error', (m) => m.code === 'message');
    await powerOn();
    expect(made.length).toBe(1);
  });

  it('makes no new instance after a failed run where init attached no SID', async () => {
    await startPowered({});
    await failRun();
    await powerOn();
    expect(made.length).toBe(0);
  });

  it('makes a new instance at the power-on after a command fails with internal', async () => {
    await startPowered();
    machine.reset = () => {
      throw new Error(TRAP);
    };
    host.post({ type: 'reset' });
    await host.waitFor<ErrorMessage>('error', (m) => m.code === 'internal');
    await powerOn();
    expect(made.length).toBe(2);
  });

  it.for(RENEWAL_FAILURES)('answers the power-on with internal where $name', async (failure) => {
    await failRenewal(failure);
    host.post({ type: 'power', on: true, requestId: POWER_REQUEST });
    const error = await host.waitFor<ErrorMessage>('error', (m) => m.requestId === POWER_REQUEST);
    expect([error.code, error.message]).toEqual([
      'internal',
      `a new instance of the SID module failed: ${failure.reason}`,
    ]);
  });

  it.for(RENEWAL_FAILURES)('leaves the machine unpowered where $name', async (failure) => {
    await failRenewal(failure);
    await powerOn();
    expect(machine.powerOns).toBe(1);
  });

  it.for(RENEWAL_FAILURES)('makes the new instance at the next power-on where $name', async (failure) => {
    await failRenewal(failure);
    await powerOn();
    failMake = undefined;
    machine.refuseSid = undefined;
    await powerOn();
    expect(machine.sids.length).toBe(2);
  });

  it('makes no new instance at a power-off after a failed run', async () => {
    await startPowered();
    await failRun();
    host.post({ type: 'power', on: false });
    await host.settle();
    expect(made.length).toBe(1);
  });

  it('makes the new instance at the power-on after a power-off that follows a failed run', async () => {
    await startPowered();
    await failRun();
    host.post({ type: 'power', on: false });
    await host.settle();
    await powerOn();
    expect(made.length).toBe(2);
  });

  /** Starts a powered shell, runs it and makes its next reset fail with TRAP, as a trap of the SID module does. */
  const failReset = async () => {
    await startPowered();
    host.post({ type: 'run' });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_RUNNING);
    machine.reset = () => {
      throw new Error(TRAP);
    };
    host.post({ type: 'reset' });
  };

  it('makes the run state 4 where a reset fails with internal', async () => {
    await failReset();
    const state = await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_ERROR);
    expect([state.runState, state.reason]).toEqual([RUN_ERROR, 'error']);
  });

  it('runs no more cycles after a reset fails with internal', async () => {
    await failReset();
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_ERROR);
    const cycle = machine.cycle;
    timers.advance(100);
    expect(machine.cycle).toBe(cycle);
  });

  /** Starts a powered shell, runs it and makes its next power-on fail with TRAP, as a trap in `sid_init` does. */
  const failPowerOn = async () => {
    await startPowered();
    host.post({ type: 'run' });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_RUNNING);
    const powerOnMachine = machine.powerOn.bind(machine);
    machine.powerOn = () => {
      machine.powerOn = powerOnMachine;
      throw new Error(TRAP);
    };
    host.post({ type: 'power', on: true });
  };

  it('makes the run state 4 where a power-on fails with internal', async () => {
    await failPowerOn();
    const state = await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_ERROR);
    expect([state.runState, state.reason]).toEqual([RUN_ERROR, 'error']);
  });

  it('makes a new instance at the power-on after a power-on fails with internal', async () => {
    await failPowerOn();
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_ERROR);
    await powerOn();
    expect(made.length).toBe(2);
  });

  /** Starts a powered shell with a SID and runs it, its next run ending an audio block in the cycle it stops in. */
  const startWithBlockInStop = async () => {
    await startPowered();
    machine.audioWithNext = true;
    host.post({ type: 'run' });
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_RUNNING);
  };

  it('takes the frames of an audio block that ends in the cycle of a jam', async () => {
    await startWithBlockInStop();
    machine.jamNext = true;
    timers.advance(4);
    await host.waitFor<StateMessage>('state', (m) => m.runState === RUN_JAMMED);
    expect(machine.audioTaken).toBe(BLOCK_FRAMES);
  });

  it('takes the frames of an audio block that ends in the cycle of a frame', async () => {
    await startWithBlockInStop();
    timers.advance(100);
    expect(machine.audioTaken).toBe(BLOCK_FRAMES);
  });

  it('takes the frames of an audio block that ends in the cycle of a debug-cartridge write', async () => {
    await startWithBlockInStop();
    machine.debugExitNext = 0;
    timers.advance(100);
    expect(machine.audioTaken).toBe(BLOCK_FRAMES);
  });
});
