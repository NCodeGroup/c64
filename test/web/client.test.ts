// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  CTL_INPUT_FIRST,
  CTL_INPUT_WORDS,
  CTL_STATUS_FIRST,
  CTL_STATUS_WORDS,
  I_KEYS_LO,
  I_SEQ,
  INPUT_SEQ_STEP,
  MODEL_6569,
  RUN_RUNNING,
  S_INPUT_HELD,
  VIDEO_SLOT_BYTES,
} from '../../packages/core/src/protocol/layout.ts';
import type {
  LogMessage,
  SharedBuffers,
  StateMessage,
  ToWorkerMessage,
  TransportMode,
} from '../../packages/core/src/protocol/messages.ts';
import { PROTOCOL_VERSION } from '../../packages/core/src/protocol/messages.ts';
import {
  type ClientEvents,
  DEFAULT_SAMPLE_RATE,
  MachineClient,
  type Transfer,
  WorkerError,
} from '../../packages/web/src/machine/client.ts';

const WIDTH = 504;
const HEIGHT = 312;
const FRAME_NUMBER = 7;
const STATUS_WORD = 3;
const STATUS_VALUE = 12345;
const KERNAL_BYTES = 8192;
const BASIC_BYTES = 8192;
const CHARGEN_BYTES = 4096;
const PROGRAM_BYTES = 17;
/** A keyboard word of the input block: A, at PA1 and PB2, bit 10 of I_KEYS_LO. */
const KEYS_VALUE = 0x400;
/** A sequence number a status gives as the held block's. */
const HELD_SEQ = 6;
/** A stand-in for the compiled SID module, which `init` carries as it is. */
const SID_MODULE = { compiled: 'sid.wasm' };
/** The AudioContext's rate and the latency setting that the audio commands carry. */
const AUDIO_RATE = 44_100;
const LATENCY_MS = 80;

interface Posted {
  readonly message: ToWorkerMessage;
  readonly transfer: Transfer[];
}

function setUp(mode: TransportMode, events: ClientEvents = {}): { client: MachineClient; posted: Posted[] } {
  const posted: Posted[] = [];
  const client = new MachineClient(mode, (message, transfer) => posted.push({ message, transfer }), events);
  return { client, posted };
}

function requestIdOf(posted: Posted): number {
  return (posted.message as { requestId: number }).requestId;
}

/** Settles to the text `pending` when the promise has neither resolved nor rejected after the queued answers ran. */
async function stateOf(promise: Promise<void>): Promise<string> {
  return Promise.race([
    promise.then(
      () => 'resolved',
      () => 'rejected',
    ),
    new Promise<string>((resolve) => setTimeout(() => resolve('pending'), 0)),
  ]);
}

function frameMessage(buffer: ArrayBuffer): {
  type: 'frame';
  buffer: ArrayBuffer;
  width: number;
  height: number;
  frameNumber: number;
  model: number;
} {
  return { type: 'frame', buffer, width: WIDTH, height: HEIGHT, frameNumber: FRAME_NUMBER, model: MODEL_6569 };
}

describe('MachineClient init', () => {
  it('sends the shared buffers on the shared path', () => {
    const { client, posted } = setUp('shared');
    void client.init(SID_MODULE);
    const message = posted[0]?.message as { buffers?: SharedBuffers };
    expect(message.buffers?.ctl).toBeInstanceOf(SharedArrayBuffer);
  });

  it('sends the protocol version, the path, the SID module, the sample rate and the first request id', () => {
    const { client, posted } = setUp('transfer');
    void client.init(SID_MODULE);
    expect(posted[0]?.message).toEqual({
      type: 'init',
      protocol: PROTOCOL_VERSION,
      mode: 'transfer',
      sidModule: SID_MODULE,
      sampleRate: DEFAULT_SAMPLE_RATE,
      config: {},
      requestId: 1,
    });
  });

  it('sends the audioPort it is given', () => {
    const { client, posted } = setUp('transfer');
    const { port1 } = new MessageChannel();
    void client.init(SID_MODULE, port1);
    port1.close();
    const message = posted[0]?.message as { audioPort?: unknown };
    expect(message.audioPort).toBe(port1);
  });

  it('transfers the audioPort it is given', () => {
    const { client, posted } = setUp('transfer');
    const { port1 } = new MessageChannel();
    void client.init(SID_MODULE, port1);
    port1.close();
    expect(posted[0]?.transfer).toEqual([port1]);
  });

  it('transfers nothing with init where it is given no audioPort', () => {
    const { client, posted } = setUp('transfer');
    void client.init(SID_MODULE);
    expect(posted[0]?.transfer).toEqual([]);
  });

  it('settles on ready', async () => {
    const { client, posted } = setUp('transfer');
    const ready = client.init(SID_MODULE);
    client.receive({ type: 'ready', requestId: requestIdOf(posted[0] as Posted), protocol: 1, mode: 'transfer' });
    expect(await stateOf(ready)).toBe('resolved');
  });
});

describe('MachineClient requests', () => {
  it('gives each request the next request id', () => {
    const { client, posted } = setUp('transfer');
    void client.run();
    void client.pause();
    expect(posted.map(requestIdOf)).toEqual([1, 2]);
  });

  it('settles a request on its ok', async () => {
    const { client, posted } = setUp('transfer');
    const run = client.run();
    client.receive({ type: 'ok', requestId: requestIdOf(posted[0] as Posted) });
    expect(await stateOf(run)).toBe('resolved');
  });

  it('leaves a request pending on an ok for another', async () => {
    const { client, posted } = setUp('transfer');
    const run = client.run();
    client.receive({ type: 'ok', requestId: requestIdOf(posted[0] as Posted) + 1 });
    expect(await stateOf(run)).toBe('pending');
  });

  it('leaves a request pending on an ok without a request id', async () => {
    const { client } = setUp('transfer');
    const run = client.run();
    client.receive({ type: 'ok' });
    expect(await stateOf(run)).toBe('pending');
  });

  it('rejects a request with the error that answers it', async () => {
    const { client, posted } = setUp('transfer');
    const loaded = client.loadProgram(new ArrayBuffer(PROGRAM_BYTES), 'red.prg');
    client.receive({ type: 'error', requestId: requestIdOf(posted[0] as Posted), code: 'program', message: 'bad' });
    await expect(loaded).rejects.toMatchObject({ name: 'WorkerError', code: 'program', message: 'bad' });
  });

  it('sends the power switch', () => {
    const { client, posted } = setUp('transfer');
    void client.power(true);
    expect(posted[0]?.message).toEqual({ type: 'power', on: true, requestId: 1 });
  });

  it('sends run', () => {
    const { client, posted } = setUp('transfer');
    void client.run();
    expect(posted[0]?.message).toEqual({ type: 'run', requestId: 1 });
  });

  it('sends pause', () => {
    const { client, posted } = setUp('transfer');
    void client.pause();
    expect(posted[0]?.message).toEqual({ type: 'pause', requestId: 1 });
  });

  it('transfers the three ROM images', () => {
    const { client, posted } = setUp('transfer');
    const roms = {
      kernal: new ArrayBuffer(KERNAL_BYTES),
      basic: new ArrayBuffer(BASIC_BYTES),
      chargen: new ArrayBuffer(CHARGEN_BYTES),
    };
    void client.setRoms(roms);
    expect(posted[0]?.transfer).toEqual([roms.kernal, roms.basic, roms.chargen]);
  });

  it('sends a program to run once the screen is ready, transferring its buffer', () => {
    const { client, posted } = setUp('transfer');
    const data = new ArrayBuffer(PROGRAM_BYTES);
    void client.loadProgram(data, 'red.prg');
    expect(posted[0]).toEqual({
      message: { type: 'loadProgram', data, name: 'red.prg', run: true, requestId: 1 },
      transfer: [data],
    });
  });
});

describe('MachineClient audio', () => {
  it('gives the buffer of the audio ring that init sends on the shared path', () => {
    const { client, posted } = setUp('shared');
    void client.init(SID_MODULE);
    const message = posted[0]?.message as { buffers?: SharedBuffers };
    expect(client.audio).toBe(message.buffers?.audio);
  });

  it('gives a shared buffer as the audio ring on the shared path', () => {
    expect(setUp('shared').client.audio).toBeInstanceOf(SharedArrayBuffer);
  });

  it('gives no audio ring on the transfer path', () => {
    expect(setUp('transfer').client.audio).toBeUndefined();
  });

  it('sends the audio clock', () => {
    const { client, posted } = setUp('transfer');
    void client.audioClock(true, AUDIO_RATE);
    expect(posted[0]?.message).toEqual({ type: 'audioClock', running: true, sampleRate: AUDIO_RATE, requestId: 1 });
  });

  it('sends the latency setting', () => {
    const { client, posted } = setUp('transfer');
    void client.audioTarget(LATENCY_MS);
    expect(posted[0]?.message).toEqual({ type: 'audioTarget', ms: LATENCY_MS, requestId: 1 });
  });
});

describe('MachineClient events', () => {
  it('reports an error without a request id', () => {
    const errors: WorkerError[] = [];
    const { client } = setUp('transfer', { onError: (error) => errors.push(error) });
    client.receive({ type: 'error', code: 'internal', message: 'lost' });
    expect(errors).toEqual([new WorkerError('internal', 'lost')]);
  });

  it('reports an error for a request it does not know', () => {
    const errors: string[] = [];
    const { client } = setUp('transfer', { onError: (error) => errors.push(error.code) });
    client.receive({ type: 'error', requestId: 9, code: 'rom', message: 'short' });
    expect(errors).toEqual(['rom']);
  });

  it('reports a state message', () => {
    const states: StateMessage[] = [];
    const { client } = setUp('transfer', { onState: (message) => states.push(message) });
    client.receive({ type: 'state', runState: RUN_RUNNING });
    expect(states).toEqual([{ type: 'state', runState: RUN_RUNNING }]);
  });

  it('reports a log message', () => {
    const logs: LogMessage[] = [];
    const { client } = setUp('transfer', { onLog: (message) => logs.push(message) });
    client.receive({ type: 'log', level: 'info', message: 'hello' });
    expect(logs).toEqual([{ type: 'log', level: 'info', message: 'hello' }]);
  });

  it('ignores a message of a type it does not know', () => {
    const { client, posted } = setUp('transfer');
    client.receive({ type: 'debugExit', code: 0, cycle: 0 });
    expect(posted).toEqual([]);
  });
});

describe('MachineClient frames', () => {
  it('hands a transferred frame to the presenter', () => {
    const { client } = setUp('transfer');
    client.receive(frameMessage(new ArrayBuffer(VIDEO_SLOT_BYTES)));
    expect(client.frames.take()?.frameNumber).toBe(FRAME_NUMBER);
  });

  it('gives a transferred frame back to the Worker once the presenter takes it', () => {
    const { client, posted } = setUp('transfer');
    const buffer = new ArrayBuffer(VIDEO_SLOT_BYTES);
    client.receive(frameMessage(buffer));
    client.frames.take();
    expect(posted).toEqual([{ message: { type: 'frameReturn', buffer }, transfer: [buffer] }]);
  });

  it('ignores a frame message on the shared path', () => {
    const { client } = setUp('shared');
    client.receive(frameMessage(new ArrayBuffer(VIDEO_SLOT_BYTES)));
    expect(client.frames.take()).toBeNull();
  });
});

describe('MachineClient status', () => {
  it('keeps the words of the newest status message on the transfer path', () => {
    const { client } = setUp('transfer');
    const words = new Int32Array(CTL_STATUS_WORDS);
    words[STATUS_WORD] = STATUS_VALUE;
    client.receive({ type: 'status', words });
    expect(client.status()[STATUS_WORD]).toBe(STATUS_VALUE);
  });

  it('reads the status block of the shared control buffer on the shared path', () => {
    const { client, posted } = setUp('shared');
    void client.init(SID_MODULE);
    const buffers = ((posted[0] as Posted).message as { buffers: SharedBuffers }).buffers;
    new Int32Array(buffers.ctl)[CTL_STATUS_FIRST + STATUS_WORD] = STATUS_VALUE;
    expect(client.status()[STATUS_WORD]).toBe(STATUS_VALUE);
  });

  it('returns a copy of the status block', () => {
    const { client } = setUp('transfer');
    client.status()[STATUS_WORD] = STATUS_VALUE;
    expect(client.status()[STATUS_WORD]).toBe(0);
  });
});

describe('MachineClient input', () => {
  /** An input block of sixteen words with KEYS_VALUE in I_KEYS_LO. */
  function keyWords(): Int32Array {
    const words = new Int32Array(CTL_INPUT_WORDS);
    words[I_KEYS_LO - CTL_INPUT_FIRST] = KEYS_VALUE;
    return words;
  }

  it('writes the input block into the shared control buffer on the shared path', () => {
    const { client, posted } = setUp('shared');
    void client.init(SID_MODULE);
    const buffers = ((posted[0] as Posted).message as { buffers: SharedBuffers }).buffers;
    client.setInput(keyWords());
    expect(new Int32Array(buffers.ctl)[I_KEYS_LO]).toBe(KEYS_VALUE);
  });

  it('leaves the shared input block consistent after a write', () => {
    const { client, posted } = setUp('shared');
    void client.init(SID_MODULE);
    const buffers = ((posted[0] as Posted).message as { buffers: SharedBuffers }).buffers;
    client.setInput(keyWords());
    expect(new Int32Array(buffers.ctl)[I_SEQ]).toBe(2);
  });

  it('posts nothing for the input block on the shared path', () => {
    const { client, posted } = setUp('shared');
    client.setInput(keyWords());
    expect(posted).toEqual([]);
  });

  it('returns the sequence number the write leaves in I_SEQ on the shared path', () => {
    const { client, posted } = setUp('shared');
    void client.init(SID_MODULE);
    const buffers = ((posted[0] as Posted).message as { buffers: SharedBuffers }).buffers;
    client.setInput(keyWords());
    expect(client.setInput(keyWords())).toBe(new Int32Array(buffers.ctl)[I_SEQ]);
  });

  it('posts the input block as an input message on the transfer path, its sequence number in word 0', () => {
    const { client, posted } = setUp('transfer');
    client.setInput(keyWords());
    const words = keyWords();
    words[0] = INPUT_SEQ_STEP;
    expect(posted).toEqual([{ message: { type: 'input', words }, transfer: [] }]);
  });

  it('returns the sequence number of the input message on the transfer path', () => {
    const { client } = setUp('transfer');
    client.setInput(keyWords());
    expect(client.setInput(keyWords())).toBe(2 * INPUT_SEQ_STEP);
  });

  it('wraps the sequence number of the input message as a 32-bit integer on the transfer path', () => {
    const { client, posted } = setUp('transfer');
    const counter = client as unknown as { inputSeq: number };
    counter.inputSeq = 0x7fffffff - INPUT_SEQ_STEP + 1;
    const wrapped = client.setInput(keyWords());
    const sent = (posted[0] as Posted).message as { words: Int32Array };
    expect([wrapped, sent.words[0]]).toEqual([-0x80000000, -0x80000000]);
  });

  it('posts a copy of the input block on the transfer path', () => {
    const { client, posted } = setUp('transfer');
    const words = keyWords();
    client.setInput(words);
    words[I_KEYS_LO - CTL_INPUT_FIRST] = 0;
    const sent = (posted[0] as Posted).message as { words: Int32Array };
    expect(sent.words[I_KEYS_LO - CTL_INPUT_FIRST]).toBe(KEYS_VALUE);
  });

  it('refuses an input block of another size', () => {
    const { client } = setUp('transfer');
    expect(() => client.setInput(new Int32Array(CTL_INPUT_WORDS - 1))).toThrow(RangeError);
  });

  it('reads the held block from S_INPUT_HELD of the newest status message on the transfer path', () => {
    const { client } = setUp('transfer');
    const words = new Int32Array(CTL_STATUS_WORDS);
    words[S_INPUT_HELD - CTL_STATUS_FIRST] = HELD_SEQ;
    client.receive({ type: 'status', words });
    expect(client.inputHeld()).toBe(HELD_SEQ);
  });

  it('reads the held block from S_INPUT_HELD of the shared control buffer on the shared path', () => {
    const { client, posted } = setUp('shared');
    void client.init(SID_MODULE);
    const buffers = ((posted[0] as Posted).message as { buffers: SharedBuffers }).buffers;
    new Int32Array(buffers.ctl)[S_INPUT_HELD] = HELD_SEQ;
    expect(client.inputHeld()).toBe(HELD_SEQ);
  });

  it('gives 0 for the held block before a status message arrived on the transfer path', () => {
    const { client } = setUp('transfer');
    expect(client.inputHeld()).toBe(0);
  });
});
