// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// Starts the page's audio in the browser (docs/designs/emulator-design.md, sections 5 and 7, and ADR-1049): an
// AudioContext, the worklet's processor on it, and the `AudioOutput` that tells the Worker and the worklet as the
// context starts and stops. A browser runs a context only once a user's gesture has started it, so the page calls this
// from one.

import { audioRing } from '@ncode-c64/core/protocol';
import type { MachineClient } from '../machine/client.ts';
import {
  AudioOutput,
  PROCESSOR_NAME,
  type ProcessorOptions,
  sharedLink,
  transferLink,
  type WorkletMessage,
} from './output.ts';
import processorUrl from './processor.ts?worker&url';

/** The state of an AudioContext that renders. */
const CONTEXT_RUNNING = 'running';

/** The page's audio: its context, which the Sound switch suspends and resumes, and its output. */
export interface PageAudio {
  readonly context: AudioContext;
  readonly output: AudioOutput;
}

/**
 * Makes the AudioContext, loads the processor and connects it, with the audio ring on the shared path, or `port`, the
 * worklet's end of the channel whose other end `init` gave the Worker, on the transfer path; `ms` is the latency
 * setting and `fail` takes the error of a `resume` the context refused or of a command the Worker refused. Closes the
 * context and rejects where the processor does not load.
 */
export async function startAudio(
  machine: MachineClient,
  port: MessagePort | undefined,
  ms: number,
  fail: (error: unknown) => void,
): Promise<PageAudio> {
  const context = new AudioContext();
  // Within the gesture: a context the browser made suspended runs once it is resumed in one.
  context.resume().catch(fail);
  try {
    await context.audioWorklet.addModule(processorUrl);
  } catch (error) {
    await context.close();
    throw error;
  }
  const audio = machine.audio;
  const processorOptions: ProcessorOptions = audio === undefined ? {} : { audio };
  const node = new AudioWorkletNode(context, PROCESSOR_NAME, {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [2],
    processorOptions,
  });
  const post = (message: WorkletMessage, transfer: Transferable[] = []) => node.port.postMessage(message, transfer);
  if (port !== undefined) {
    post({ type: 'port', port }, [port]);
  }
  node.connect(context.destination);
  const link = audio === undefined ? transferLink(post) : sharedLink(audioRing(audio).header, context.sampleRate);
  const output = new AudioOutput(machine, link, context.sampleRate, audio === undefined, ms, fail);
  context.onstatechange = () => output.setContextRunning(context.state === CONTEXT_RUNNING);
  output.setContextRunning(context.state === CONTEXT_RUNNING);
  return { context, output };
}
