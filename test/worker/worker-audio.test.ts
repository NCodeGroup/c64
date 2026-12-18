// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The audio ring through the page's Worker entry on a worker thread, with the built SID module: while the test thread
// consumes the ring as a worklet does, the loop of the audio clock fills it, and the frames it reads are the ones a
// machine of the test's own gives through takeAudio for the same cycles and writes (docs/designs/emulator-design.md,
// sections 4.1 and 7).

import { afterEach, describe, expect, it } from 'vitest';
import { BASIC_SIZE, CHARGEN_SIZE, KERNAL_SIZE, SID_HELD_FRAMES } from '../../packages/core/src/index.ts';
import { STOP_AUDIO } from '../../packages/core/src/machine.ts';
import { audioFill, audioRing } from '../../packages/core/src/protocol/audio.ts';
import {
  A_READ,
  A_WAKE,
  AUDIO_CAPACITY,
  AUDIO_CHANNELS,
  CTL_STATUS_FIRST,
  MS_PER_SECOND,
  PACER_AUDIO,
  S_PACER,
} from '../../packages/core/src/protocol/layout.ts';
import { C64ShellMachine } from '../../packages/core/src/worker/machine.ts';
import { instantiateSid } from '../../packages/web/src/machine/sid-instance.ts';
import { BLOCK_CYCLES, REQUIRE_SID_MODULE, SID_MODULE, SID_TIMEOUT, SID_WASM } from '../sid/sid-module.ts';
import { Host } from './harness.ts';

// The test project's types have no WebAssembly, which Node.js provides.
const WEB_ASSEMBLY = (globalThis as unknown as { WebAssembly: { Module: new (bytes: Uint8Array) => unknown } })
  .WebAssembly;

const NO_SID_MODULE = SID_MODULE === undefined && !REQUIRE_SID_MODULE;
/** The rate the harness's init carries and the ring's header holds. */
const SAMPLE_RATE = 48_000;
/** The frames the tests read, 100 ms of sound, and the time the test thread sleeps between its reads. */
const FRAMES = 4800;
const READ_EVERY_MS = 2;
/**
 * Room for the Worker to give FRAMES frames, 100 ms of sound, while a full run loads the machine. A conservative
 * bound, not a measurement: see the test-timeout convention in AGENTS.md.
 */
const CONSUME_WAIT_MS = 20_000;
/** Where the KERNAL's image holds the reset vector, at $FFFC. */
const RESET_VECTOR = KERNAL_SIZE - 4;
/**
 * The program at $E000, which the reset vector names: it sets the volume to 15, voice 1's frequency to $2500 and its
 * sustain to 15, starts a triangle wave with the gate on, and loops.
 *
 *   E000 A9 0F     LDA #$0F      E00A A9 F0     LDA #$F0
 *   E002 8D 18 D4  STA $D418     E00C 8D 06 D4  STA $D406
 *   E005 A9 25     LDA #$25      E00F A9 11     LDA #$11
 *   E007 8D 01 D4  STA $D401     E011 8D 04 D4  STA $D404
 *                                E014 4C 14 E0  JMP $E014
 */
const PROGRAM = [
  ...[0xa9, 0x0f, 0x8d, 0x18, 0xd4, 0xa9, 0x25, 0x8d, 0x01, 0xd4],
  ...[0xa9, 0xf0, 0x8d, 0x06, 0xd4, 0xa9, 0x11, 0x8d, 0x04, 0xd4, 0x4c, 0x14, 0xe0],
];

/** A KERNAL image of zeros with PROGRAM at $E000 and the reset vector naming it. */
function kernal(): Uint8Array {
  const image = new Uint8Array(KERNAL_SIZE);
  image.set(PROGRAM);
  image[RESET_VECTOR] = 0x00;
  image[RESET_VECTOR + 1] = 0xe0;
  return image;
}

/** The SID module, compiled. */
function sidModule(): unknown {
  if (SID_MODULE === undefined) {
    throw new Error(`${SID_WASM} is missing; run node tools/build-sid.mjs`);
  }
  return new WEB_ASSEMBLY.Module(SID_MODULE);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The first FRAMES frames a machine of the test's own gives through takeAudio as it runs PROGRAM from its power-on. */
function reference(): Float32Array {
  const machine = new C64ShellMachine();
  machine.setRoms({ kernal: kernal(), basic: new Uint8Array(BASIC_SIZE), chargen: new Uint8Array(CHARGEN_SIZE) });
  machine.attachSid(instantiateSid(sidModule()), machine.clockHz, SAMPLE_RATE);
  machine.powerOn();
  const frames = new Float32Array(FRAMES * AUDIO_CHANNELS);
  const block = new Float32Array(SID_HELD_FRAMES * AUDIO_CHANNELS);
  let got = 0;
  while (got < FRAMES) {
    if (machine.run(BLOCK_CYCLES) & STOP_AUDIO) {
      const taken = Math.min(machine.takeAudio(block), FRAMES - got);
      frames.set(block.subarray(0, taken * AUDIO_CHANNELS), got * AUDIO_CHANNELS);
      got += taken;
    }
  }
  return frames;
}

describe('the audio ring on a worker thread with the SID module', { timeout: SID_TIMEOUT }, () => {
  let host: Host | undefined;

  afterEach(async () => {
    await host?.close();
    host = undefined;
  });

  /** Starts PROGRAM on a Worker whose pacer is the audio clock, and gives its `audio` buffer. */
  const start = async (): Promise<SharedArrayBuffer> => {
    const started = await Host.start({ mode: 'shared', transport: 'thread' });
    host = started;
    await started.init({ sidModule: sidModule() });
    started.post({
      type: 'roms',
      kernal: kernal().buffer,
      basic: new ArrayBuffer(BASIC_SIZE),
      chargen: new ArrayBuffer(CHARGEN_SIZE),
    });
    started.post({ type: 'audioClock', running: true, sampleRate: SAMPLE_RATE });
    started.post({ type: 'power', on: true });
    started.post({ type: 'run' });
    await started.settle();
    return (started.buffers as { audio: SharedArrayBuffer }).audio;
  };

  /** Consumes the ring as a worklet does, at SAMPLE_RATE on the wall clock, and gives its first FRAMES frames. */
  const consume = async (audio: SharedArrayBuffer): Promise<Float32Array> => {
    const { header, samples } = audioRing(audio);
    const frames = new Float32Array(FRAMES * AUDIO_CHANNELS);
    const began = performance.now();
    const deadline = began + CONSUME_WAIT_MS;
    let got = 0;
    while (got < FRAMES) {
      if (performance.now() > deadline) {
        throw new Error(`the Worker gave ${got} of ${FRAMES} frames within ${CONSUME_WAIT_MS} ms`);
      }
      await sleep(READ_EVERY_MS);
      const due = Math.floor(((performance.now() - began) * SAMPLE_RATE) / MS_PER_SECOND) - got;
      const taken = Math.min(due, audioFill(header), FRAMES - got);
      const read = Atomics.load(header, A_READ);
      for (let i = 0; i < taken; i++) {
        const at = ((read + i) & (AUDIO_CAPACITY - 1)) * AUDIO_CHANNELS;
        frames[(got + i) * AUDIO_CHANNELS] = samples[at] as number;
        frames[(got + i) * AUDIO_CHANNELS + 1] = samples[at + 1] as number;
      }
      got += taken;
      Atomics.store(header, A_READ, (read + taken) | 0);
      Atomics.add(header, A_WAKE, 1);
      Atomics.notify(header, A_WAKE);
    }
    return frames;
  };

  it.skipIf(NO_SID_MODULE)(
    'fills the ring with the frames takeAudio gives for the same cycles and writes',
    async () => {
      const played = await consume(await start());
      expect(played).toEqual(reference());
    },
  );

  it.skipIf(NO_SID_MODULE)('plays a program whose frames are not silence', () => {
    expect(reference().some((sample) => sample !== 0)).toBe(true);
  });

  it.skipIf(NO_SID_MODULE)('shows the audio clock in S_PACER', async () => {
    await start();
    expect(host?.status()[S_PACER - CTL_STATUS_FIRST]).toBe(PACER_AUDIO);
  });
});
