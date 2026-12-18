// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// A key tapped while the Worker runs no slice (docs/designs/emulator-design.md, section 4.3): the page's keyboard,
// input block and machine client drive the Worker's shell over a message channel, on the Open ROMs, with the Worker's
// timers and the page's in the test's hands. The screen row below READY. shows what the KERNAL's scan read.

import { MessageChannel } from 'node:worker_threads';
import { afterEach, describe, expect, it } from 'vitest';
import { CTL_INPUT_FIRST, I_KEYS_LO } from '../../packages/core/src/protocol/layout.ts';
import type { FromWorkerMessage } from '../../packages/core/src/protocol/messages.ts';
import { C64ShellMachine } from '../../packages/core/src/worker/machine.ts';
import { screenShowsReady } from '../../packages/core/src/worker/program.ts';
import { serveWorker, type WorkerPort } from '../../packages/core/src/worker/shell.ts';
import { InputBlock } from '../../packages/web/src/input/input-block.ts';
import { KEY_POLL_MS, type KeyClock, Keyboard, type KeyEvent } from '../../packages/web/src/input/keyboard.ts';
import { MachineClient } from '../../packages/web/src/machine/client.ts';
// @ts-expect-error the tools are plain JavaScript modules without type declarations
import { readOpenRoms } from '../../tools/roms.mjs';
import { REQUIRE_TEST_DATA } from '../cpu/harte-runner.ts';
import { screen, screenRow } from '../machine-helpers.ts';
import { OPEN_ROMS_FETCHED } from '../roms.ts';
import { FakeTimers } from '../worker/fake-timers.ts';
import { MODES } from '../worker/harness.ts';

/** The Worker's tick, in milliseconds of its timers. */
const TICK_MS = 4;
/** The ticks of `TICK_MS` the Open ROMs' boot gets to show READY.: 2,000 ms, about a hundred frames, with room. */
const BOOT_TICKS = 500;
/** A time the Worker runs no slice for, longer than two frames of the 6569, which take about 40 ms. */
const STALL_MS = 100;
/** The first request id of the probes, above those the client counts from 1. */
const PROBE_FIRST_ID = 0x40000000;
/** Room for the Open ROMs' boot to their start screen and a key typed after it, while a full run loads the machine. */
const KEY_HOLD_TIMEOUT = 30_000;

function keyEvent(code: string, key: string): KeyEvent {
  return { code, key, getModifierState: () => false, preventDefault: () => undefined };
}

/** Starts the page and the Worker's shell on one thread, joined by a message channel, and boots to READY. */
async function start(mode: (typeof MODES)[number]) {
  const timers = new FakeTimers();
  const machine = new C64ShellMachine();
  const { port1, port2 } = new MessageChannel();
  const shell = serveWorker(port2 as unknown as WorkerPort, { timers, createMachine: () => machine });
  const client = new MachineClient(mode, (message, transfer) => port1.postMessage(message, transfer));
  const probes = new Map<number, () => void>();
  let probeId = PROBE_FIRST_ID;
  port1.on('message', (message: FromWorkerMessage) => {
    const probe = message.type === 'error' ? probes.get(message.requestId ?? 0) : undefined;
    if (probe === undefined) {
      client.receive(message);
    } else {
      probe();
    }
  });
  const settle = () =>
    new Promise<void>((resolve) => {
      const requestId = probeId++;
      probes.set(requestId, resolve);
      port1.postMessage({ type: 'settle-probe', requestId });
    });
  const images = readOpenRoms() as { kernal: Uint8Array; basic: Uint8Array; chargen: Uint8Array };
  await client.init(undefined);
  await client.setRoms({
    kernal: images.kernal.slice().buffer,
    basic: images.basic.slice().buffer,
    chargen: images.chargen.slice().buffer,
  });
  await client.power(true);
  await client.run();
  for (let tick = 0; tick < BOOT_TICKS && !screenShowsReady(machine.ram); tick++) {
    timers.advance(TICK_MS);
  }
  const ready = screen(machine.machine).findIndex((row) => row.startsWith('READY.'));
  if (ready < 0) {
    throw new Error(`no READY. after ${BOOT_TICKS} ticks:\n${screen(machine.machine).join('\n')}`);
  }
  const sent: Int32Array[] = [];
  const block = new InputBlock((words) => {
    sent.push(words);
    return client.setInput(words);
  });
  const pageTimers = new FakeTimers();
  const clock: KeyClock = {
    after: (ms, run) => {
      const timer = pageTimers.setTimeout(run, ms);
      return () => pageTimers.clearTimeout(timer);
    },
  };
  const keyboard = new Keyboard(block, clock, () => client.inputHeld());
  const close = () => {
    keyboard.dispose();
    shell.dispose();
    port1.close();
    port2.close();
  };
  return { machine, timers, pageTimers, keyboard, sent, ready, settle, close };
}

type Rig = Awaited<ReturnType<typeof start>>;

/** Taps A, down and up at once, then lets the page's time run STALL_MS while the Worker runs no slice. */
async function tapWhileStalled(rig: Rig): Promise<void> {
  rig.keyboard.keydown(keyEvent('KeyA', 'a'));
  rig.keyboard.keyup(keyEvent('KeyA', 'a'));
  rig.pageTimers.advance(STALL_MS);
  await rig.settle();
}

/** Lets the Worker's time pass STALL_MS without a slice, then runs the one slice that is due. */
function runOneSlice(rig: Rig): void {
  rig.timers.skip(STALL_MS);
  rig.timers.advance(0);
}

describe.skipIf(!OPEN_ROMS_FETCHED && !REQUIRE_TEST_DATA).each(MODES)(
  'a key tapped while the Worker runs no slice, on the %s path',
  { timeout: KEY_HOLD_TIMEOUT },
  (mode) => {
    let rig: Rig | undefined;

    afterEach(() => {
      rig?.close();
      rig = undefined;
    });

    it('is typed by the KERNAL once the Worker runs one slice', async () => {
      rig = await start(mode);
      await tapWhileStalled(rig);
      runOneSlice(rig);
      expect(screenRow(rig.machine.machine, rig.ready + 1).trimEnd()).toBe('A');
    });

    it('is let go once the machine has held it two whole frames', async () => {
      rig = await start(mode);
      await tapWhileStalled(rig);
      runOneSlice(rig);
      await rig.settle();
      rig.pageTimers.advance(KEY_POLL_MS);
      expect(rig.sent.at(-1)?.[I_KEYS_LO - CTL_INPUT_FIRST]).toBe(0);
    });
  },
);
