// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The shell's SID: on init it makes an instance of the SID module through its hook and attaches it, or leaves the
// machine silent and logs why, and it takes the frames of each audio block a run stops at (docs/designs/sid.md,
// section 4).

import { afterEach, describe, expect, it } from 'vitest';
import { RUN_RUNNING } from '../../packages/core/src/protocol/layout.ts';
import type { LogMessage, ReadyMessage, StateMessage } from '../../packages/core/src/protocol/messages.ts';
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
    name: 'the engine refuses the rate',
    createSid: makeEngine,
    init: { sidModule: MODULE, sampleRate: REFUSED_RATE },
    refuse: new RangeError(RATE_REFUSAL),
    reason: RATE_REFUSAL,
  },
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
});
