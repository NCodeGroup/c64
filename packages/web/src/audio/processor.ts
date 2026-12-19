// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The AudioWorklet's processor (docs/designs/emulator-design.md, sections 4.1, 4.6 and 7, and ADR-1049): each render
// quantum a `RingPlayer` plays the shared ring, which `processorOptions.audio` holds on the shared path, or the private
// ring of a `TransferFeed`, which on the transfer path takes the Worker's `audio` messages from the port the page hands
// over and answers them with `audioStatus`. It runs in the worklet's global scope only, so it holds no logic of its
// own: the player, the feed and the page's messages are in modules that the tests drive in Node.

import { audioRing } from '@ncode-c64/core/protocol';
import { PROCESSOR_NAME, type ProcessorOptions, type WorkletMessage } from './output.ts';
import { RingPlayer, SHARED_REST_FRAMES, TRANSFER_REST_FRAMES } from './player.ts';
import { TransferFeed } from './transfer-feed.ts';

// The worklet's global scope, which the DOM library of TypeScript does not declare.
declare const sampleRate: number;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}
declare function registerProcessor(
  name: string,
  processor: new (options: { readonly processorOptions: ProcessorOptions }) => AudioWorkletProcessor,
): void;

class C64Audio extends AudioWorkletProcessor {
  private readonly player: RingPlayer;
  private readonly feed: TransferFeed | undefined;
  /** The processor's end of the channel to the Worker, once the page has handed it over. */
  private worker: MessagePort | undefined;

  constructor(options: { readonly processorOptions: ProcessorOptions }) {
    super();
    const audio = options.processorOptions.audio;
    if (audio !== undefined) {
      this.player = new RingPlayer(audioRing(audio), SHARED_REST_FRAMES);
      return;
    }
    const feed = new TransferFeed(sampleRate);
    this.feed = feed;
    this.player = new RingPlayer(feed.ring, TRANSFER_REST_FRAMES);
    this.port.onmessage = (event: MessageEvent<WorkletMessage>) => {
      const message = event.data;
      if (message.type === 'port') {
        this.worker = message.port;
        // The feed takes each `audio` message and changes nothing for another, which the Worker never posts here.
        message.port.onmessage = (audio) => feed.take(audio.data);
      } else {
        feed.control(message.running, message.target);
      }
    };
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const [left, right] = outputs[0] as [Float32Array, Float32Array];
    this.player.process(left, right);
    const status = this.feed?.quantum();
    if (status !== undefined) {
      this.worker?.postMessage(status, [...status.buffers]);
    }
    return true;
  }
}

registerProcessor(PROCESSOR_NAME, C64Audio);
