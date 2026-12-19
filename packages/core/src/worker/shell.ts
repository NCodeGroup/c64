// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The Worker's logic, apart from the scope it runs in: it takes a port, timers and a machine, so tests drive it on the
// test thread with fakes (docs/designs/emulator-design.md, section 5).

import { CORE_VERSION } from '../index.ts';
import {
  type AudioRing,
  audioFill,
  audioRing,
  audioTargetFrames,
  silenceAudio,
  sliceFrames,
  writeAudio,
} from '../protocol/audio.ts';
import {
  A_RATIO_PPM,
  A_UNDERRUNS,
  A_WAKE,
  AUDIO_BUDGET_MS,
  AUDIO_BYTES,
  AUDIO_SLICE_MS,
  AUDIO_TARGET_DEFAULT_MS,
  AUDIO_TARGET_MAX_MS,
  AUDIO_TARGET_MIN_MS,
  AUDIO_TARGET_TRANSFER_MS,
  AUDIO_WAIT_MS,
  C_MAGIC,
  C_VERSION,
  CTL_BYTES,
  CTL_LAYOUT_VERSION,
  CTL_INPUT_WORDS,
  CTL_MAGIC,
  CTL_STATUS_FIRST,
  CTL_STATUS_WORDS,
  INPUT_HOLD_FRAMES,
  MS_PER_SECOND,
  PACER_AUDIO,
  PACER_TIMER,
  PATH_SHARED,
  PATH_TRANSFER,
  RUN_ERROR,
  RUN_JAMMED,
  RUN_OFF,
  RUN_PAUSED,
  RUN_RUNNING,
  S_AUDIO_FILL,
  S_AUDIO_RATIO_PPM,
  S_AUDIO_UNDERRUNS,
  S_EMU_US_AVG,
  S_EMU_US_WORST,
  S_FRAME,
  S_INPUT_HELD,
  S_MODEL,
  S_PACER,
  S_PATH,
  S_RUN_STATE,
  S_SPEED_PPM,
  S_WARNINGS,
  STATUS_INTERVAL_MS,
  VIDEO_BYTES,
  WARN_SLOW,
  WARN_UNDERRUN,
} from '../protocol/layout.ts';
import { readInput } from '../protocol/input.ts';
import type { ErrorCode, FromWorkerMessage, TransportMode } from '../protocol/messages.ts';
import { PROTOCOL_VERSION } from '../protocol/messages.ts';
import { STOP_AUDIO, STOP_DEBUG_CART, STOP_FRAME, STOP_JAM } from '../machine.ts';
import { SID_RATE_MAX, SID_RATE_MIN, type SidEngine } from '../sid/engine.ts';
import { SID_HELD_FRAMES } from '../sid/sid.ts';
import { type FrameSink, SharedFrameSink, TransferFrameSink } from './frame-sink.ts';
import { createC64ShellMachine, type ShellMachine } from './machine.ts';
import {
  BASIC_START,
  KEYBOARD_BUFFER,
  KEYBOARD_COUNT,
  parsePrg,
  screenShowsReady,
  startKeys,
  VARTAB,
} from './program.ts';
import { PACER_TICK_MS, systemTimers, type Timers, TimerPacer } from './pacer.ts';
import { FrameStats, StatusBlock } from './status.ts';
import { TransferAudio } from './transfer-audio.ts';

/** The side of a message channel the shell talks to: a browser worker scope or a worker thread's parent port. */
export interface WorkerPort {
  postMessage(message: unknown, transfer?: ArrayBuffer[]): void;
  onmessage: ((event: { readonly data: unknown }) => void) | null;
  close?(): void;
}

/**
 * Makes an instance of the SID module that `init` carries as `sidModule`, calls its `_initialize` and gives its
 * exports; throws where it cannot. The page's Worker entry gives it, since the core never names WebAssembly
 * (docs/designs/sid.md, section 4).
 */
export type SidFactory = (module: unknown) => SidEngine;

export interface ShellOptions {
  timers?: Timers;
  createMachine?: () => ShellMachine;
  createSid?: SidFactory;
}

/** The command types the shell serves. */
const SERVED_TYPES = [
  'init',
  'shutdown',
  'roms',
  'power',
  'reset',
  'run',
  'pause',
  'frameReturn',
  'input',
  'loadProgram',
  'audioClock',
  'audioTarget',
] as const;

/** The command types whose stories are not built: they answer `unsupported` once the Worker is initialised. */
const UNSUPPORTED_TYPES: ReadonlySet<string> = new Set([
  'configure',
  'attach',
  'detach',
  'typeText',
  'tape',
  'snapshot',
  'restore',
  'rewind',
  'mediaRead',
]);

const KNOWN_TYPES: readonly string[] = [...SERVED_TYPES, ...UNSUPPORTED_TYPES];

class ShellError extends Error {
  readonly code: ErrorCode;

  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

type Fields = Record<string, unknown>;

const US_PER_SECOND = 1e6;
/** The status ticks that find no other count of underruns before WARN_UNDERRUN is cleared: a second's (section 4.4). */
const UNDERRUN_WARN_TICKS = MS_PER_SECOND / STATUS_INTERVAL_MS;
const INT32_MAX = 2 ** 31 - 1;
const INT32_MIN = -(2 ** 31);
const ADDRESS_DIGITS = 4;
const US_PER_MS = 1000;
const BYTE_BITS = 8;
const BYTE_MASK = 0xff;

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export class WorkerShell {
  private readonly port: WorkerPort;
  private readonly timers: Timers;
  private readonly createMachine: () => ShellMachine;
  private readonly createSid: SidFactory | undefined;
  /**
   * Where the frames of each audio block go on their way to the audio ring, or to nowhere while the timer paces: room
   * for all the SID holds.
   */
  private readonly audioScratch = new Float32Array(SID_HELD_FRAMES * 2);
  /** The audio ring of the shared path's `audio` buffer; undefined on the transfer path. */
  private ring: AudioRing | undefined;
  /** The port to the AudioWorklet that `init` carried on the transfer path, and the audio that goes through it. */
  private audioPort: WorkerPort | undefined;
  private transferAudio: TransferAudio | undefined;
  /** True while the tick armed waits for the worklet's next `audioStatus`, which ends the wait at once. */
  private statusWait = false;
  /** Whether the page's audio is on, as the last `audioClock` said. */
  private audioRunning = false;
  /** The AudioContext's rate in hertz, as the last `audioClock` with `running` true said. */
  private audioRate = 0;
  /** The latency setting in milliseconds, as the last `audioTarget` said. */
  private targetMs = AUDIO_TARGET_DEFAULT_MS;
  /** Counts the ticks armed and stopped, so a tick that a yield holds runs only while it is the newest. */
  private tickId = 0;
  /**
   * The `sidModule` of `init` and the rate the SID has, once its SID attached: the `sampleRate` of `init` or the one an
   * `audioClock` gave it since. A power-on makes a new instance from them.
   */
  private sidSource: { readonly module: unknown; readonly sampleRate: number } | undefined;
  /** True once the shell answered an exception with `internal`, as a trap of the SID module makes it do. */
  private sidSpent = false;
  private mode: TransportMode | undefined;
  private machine: ShellMachine | undefined;
  private status: StatusBlock | undefined;
  private statusTimer: unknown;
  private pacer: TimerPacer | undefined;
  private tickTimer: unknown;
  private sink: FrameSink | undefined;
  private frameNumber = 0;
  private lastFrameCycle = 0;
  private readonly stats = new FrameStats();
  private frameMs = 0;
  private lastStatusTime = 0;
  private lastStatusCycle = 0;
  /** The `S_AUDIO_UNDERRUNS` the last status tick found, and the ticks WARN_UNDERRUN stays set for. */
  private underrunsSeen = 0;
  private underrunTicks = 0;
  private runState = RUN_OFF;
  private ctlWords: Int32Array | undefined;
  private readonly lastInput = new Int32Array(CTL_INPUT_WORDS);
  private readonly scratch = new Int32Array(CTL_INPUT_WORDS);
  /**
   * The newest block an `input` message gave, on the transfer path: applied at the start of every run slice, as the
   * shared path reads its block, so a machine that a power-on makes holds it too.
   */
  private sentInput: Int32Array | undefined;
  /** The sequence number of the input block latched last: word 0 of the block, on either path. */
  private latchedSeq = 0;
  /** The sequence number that was latched last at each of the last INPUT_HOLD_FRAMES frame ends, the oldest first. */
  private readonly heldSeqs = new Int32Array(INPUT_HOLD_FRAMES);
  private pendingKeys: Uint8Array | undefined;
  private disposed = false;

  constructor(port: WorkerPort, options: ShellOptions = {}) {
    this.port = port;
    this.timers = options.timers ?? systemTimers();
    this.createMachine = options.createMachine ?? createC64ShellMachine;
    this.createSid = options.createSid;
    port.onmessage = (event) => this.handle(event.data);
  }

  dispose(): void {
    this.disposed = true;
    this.stopStatusTimer();
    this.stopTick();
    this.port.onmessage = null;
    if (this.audioPort !== undefined) {
      this.audioPort.onmessage = null;
      this.audioPort.close?.();
    }
  }

  private post(message: FromWorkerMessage, transfer?: ArrayBuffer[]): void {
    this.port.postMessage(message, transfer);
  }

  private handle(data: unknown): void {
    let requestId: number | undefined;
    try {
      if (typeof data !== 'object' || data === null || typeof (data as Fields).type !== 'string') {
        throw new ShellError('message', 'a message is an object with a string type');
      }
      const message = data as Fields & { type: string };
      const id = message.requestId;
      if (id !== undefined) {
        if (typeof id !== 'number' || !Number.isSafeInteger(id)) {
          throw new ShellError('message', 'requestId is a safe integer');
        }
        requestId = id;
      }
      this.dispatch(message, requestId);
    } catch (error) {
      const code: ErrorCode = error instanceof ShellError ? error.code : 'internal';
      if (code === 'internal') this.sidSpent = true;
      const text = errorText(error);
      this.post(
        requestId === undefined
          ? { type: 'error', code, message: text }
          : { type: 'error', requestId, code, message: text },
      );
    }
  }

  private dispatch(message: Fields & { type: string }, requestId: number | undefined): void {
    const type = message.type;
    if (this.mode === undefined) {
      if (type !== 'init') {
        throw new ShellError('state', 'send init first');
      }
      this.init(message, requestId);
      return;
    }
    if (type === 'init') {
      throw new ShellError('state', 'the Worker is initialised already');
    }
    if (type === 'shutdown') {
      this.stopStatusTimer();
      this.ok(requestId);
      this.port.close?.();
      this.dispose();
      return;
    }
    switch (type) {
      case 'roms':
        this.roms(message);
        break;
      case 'power':
        this.power(message);
        break;
      case 'reset':
        this.reset();
        break;
      case 'run':
        this.run();
        break;
      case 'pause':
        this.pause();
        break;
      case 'frameReturn':
        this.frameReturn(message);
        break;
      case 'input':
        this.input(message);
        break;
      case 'loadProgram':
        this.loadProgram(message);
        break;
      case 'audioClock':
        this.audioClock(message);
        break;
      case 'audioTarget':
        this.audioTarget(message);
        break;
      default:
        if (UNSUPPORTED_TYPES.has(type)) {
          throw new ShellError('unsupported', `${type} is not served yet`);
        }
        throw new ShellError('message', `unknown message type ${type}; the types are ${KNOWN_TYPES.join(', ')}`);
    }
    this.ok(requestId);
  }

  private roms(message: Fields): void {
    const images: Record<string, Uint8Array> = {};
    for (const name of ['kernal', 'basic', 'chargen']) {
      const image = message[name];
      if (!(image instanceof ArrayBuffer)) {
        throw new ShellError('message', `roms needs ${name} as an ArrayBuffer`);
      }
      images[name] = new Uint8Array(image);
    }
    try {
      this.machine?.setRoms({
        kernal: images.kernal as Uint8Array,
        basic: images.basic as Uint8Array,
        chargen: images.chargen as Uint8Array,
      });
    } catch (error) {
      if (error instanceof RangeError) {
        throw new ShellError('rom', error.message);
      }
      throw error;
    }
  }

  private power(message: Fields): void {
    const on = message.on;
    if (typeof on !== 'boolean') {
      throw new ShellError('message', 'power needs on as a boolean');
    }
    if (on) this.renewSid();
    this.stopTick();
    if (on) {
      try {
        this.machine?.powerOn();
      } catch (error) {
        // The power-on calls the SIDs, and an exception there may be a trap, which ends the SID module's instance: the
        // tick is stopped already, so make the run state say so, as a failed run does, and let `handle` answer.
        this.stopRunOnError();
        throw error;
      }
      this.frameNumber = 0;
      this.stats.clear();
      this.frameMs = 0;
      this.pendingKeys = undefined;
      this.lastInput.fill(0);
      this.lastFrameCycle = this.machine?.cycle ?? 0;
      this.setRunState(RUN_PAUSED);
    } else {
      this.setRunState(RUN_OFF);
    }
  }

  private reset(): void {
    if (this.runState === RUN_OFF) {
      throw new ShellError('state', 'the machine is off');
    }
    try {
      this.machine?.reset();
    } catch (error) {
      // The reset calls the SIDs, and an exception there may be a trap, which ends the SID module's instance: stop the
      // run, as a failed run does, so none goes on in it, and let `handle` answer the command.
      this.stopRunOnError();
      throw error;
    }
    if (this.runState === RUN_JAMMED) {
      this.setRunState(RUN_PAUSED);
    }
  }

  private run(): void {
    if (this.runState === RUN_OFF || this.runState === RUN_JAMMED) {
      throw new ShellError('state', 'the machine is off or jammed');
    }
    if (this.runState === RUN_PAUSED) {
      this.setRunState(RUN_RUNNING);
      this.lastStatusTime = this.timers.now();
      this.lastStatusCycle = this.machine?.cycle ?? 0;
      this.pacer?.start(this.timers.now());
      this.armTick();
    }
  }

  private pause(): void {
    if (this.runState === RUN_RUNNING) {
      this.stopTick();
      this.setRunState(RUN_PAUSED);
    }
  }

  /**
   * Whether the page's audio is on, which the page says while its AudioContext runs and the machine's run state is
   * running, and the context's rate (docs/designs/emulator-design.md, sections 5 and 7, and ADR-1049): with `running`
   * true, the SID takes the rate where it has another, and where the command starts the audio clock or names another
   * rate than the last one, the audio the Worker holds is cleared: the ring's frames are silenced, and on the transfer
   * path the frames not posted yet are dropped. While the page's audio is on, the audio clock paces a machine with a
   * SID; when it turns off, the timer paces again from that moment and makes up nothing. `S_PACER` names the pacer in
   * charge, and `S_AUDIO_FILL` is the fill while the audio clock paces and 0 while the timer does.
   */
  private audioClock(message: Fields): void {
    const { running, sampleRate } = message;
    if (typeof running !== 'boolean') {
      throw new ShellError('message', 'audioClock needs running as a boolean');
    }
    if (typeof sampleRate !== 'number' || (sampleRate | 0) !== sampleRate || sampleRate <= 0) {
      throw new ShellError('message', 'audioClock needs sampleRate as a positive whole number of hertz');
    }
    if (running) {
      const starts = !this.audioRunning || sampleRate !== this.audioRate;
      this.setSidRate(sampleRate);
      this.audioRunning = true;
      this.audioRate = sampleRate;
      if (starts) {
        // Only the worklet moves A_READ, so the Worker cannot empty the ring: it silences the frames the ring holds
        // and leaves its fill (ADR-1044). On the transfer path it drops the frames it has not posted (ADR-1046).
        if (this.ring !== undefined) {
          silenceAudio(this.ring);
        } else {
          this.transferAudio?.clear();
        }
      }
    } else if (this.audioRunning) {
      this.audioRunning = false;
      (this.pacer as TimerPacer).start(this.timers.now());
    }
    const paces = this.audioPaces();
    const status = this.status as StatusBlock;
    status.set(S_PACER, paces ? PACER_AUDIO : PACER_TIMER);
    status.set(S_AUDIO_FILL, paces ? this.audioFill() : 0);
  }

  /**
   * Gives the SID `sampleRate` where it has another, at the cycle boundary the machine is at, and drops the frames it
   * held at the old rate (docs/designs/sid.md, section 4). A rate outside the engine's range, SID_RATE_MIN to
   * SID_RATE_MAX, answers an `error` of code `message` before the machine is called, whether the SID module's instance
   * runs or is spent, so no instance attaches at a rate the engine refuses, and a rate the engine refuses answers the
   * same: either changes nothing. While the instance is spent, only the rate the next instance attaches at changes
   * (section 8).
   */
  private setSidRate(sampleRate: number): void {
    const source = this.sidSource;
    if (source === undefined || source.sampleRate === sampleRate) {
      return;
    }
    if (!(sampleRate >= SID_RATE_MIN && sampleRate <= SID_RATE_MAX)) {
      throw new ShellError(
        'message',
        `audioClock needs sampleRate from ${SID_RATE_MIN} to ${SID_RATE_MAX} hertz for the SID`,
      );
    }
    if (!this.sidSpent) {
      const machine = this.machine as ShellMachine;
      try {
        machine.setSampleRate(sampleRate);
      } catch (error) {
        if (error instanceof RangeError) {
          throw new ShellError('message', error.message);
        }
        // The engine runs to the machine's cycle first, and an exception there may be a trap, which ends the SID
        // module's instance: stop the run, as a failed run does, so none goes on in it, and let `handle` answer.
        this.stopRunOnError();
        throw error;
      }
      // The frames the SID held at the old rate are taken and dropped: `audioScratch` has room for all it holds.
      machine.takeAudio(this.audioScratch);
    }
    this.sidSource = { module: source.module, sampleRate };
  }

  /**
   * The latency setting (docs/designs/emulator-design.md, section 5), a number of milliseconds from
   * AUDIO_TARGET_MIN_MS to AUDIO_TARGET_MAX_MS, to whose target fill the audio clock's loop fills the ring.
   */
  private audioTarget(message: Fields): void {
    const ms = message.ms;
    if (typeof ms !== 'number' || !(ms >= AUDIO_TARGET_MIN_MS && ms <= AUDIO_TARGET_MAX_MS)) {
      throw new ShellError(
        'message',
        `audioTarget needs ms as a number from ${AUDIO_TARGET_MIN_MS} to ${AUDIO_TARGET_MAX_MS}`,
      );
    }
    this.targetMs = ms;
  }

  private setRunState(state: number, extra: { reason?: string; pc?: number } = {}): void {
    const changed = state !== this.runState;
    this.runState = state;
    if (changed) {
      this.post({ type: 'state', runState: state, ...extra });
    }
    this.refreshStatus();
  }

  private refreshStatus(): void {
    if (this.status !== undefined && this.machine !== undefined) {
      this.status.set(S_RUN_STATE, this.runState);
      this.status.set(S_FRAME, this.frameNumber);
      this.status.setCycle(this.machine.cycle);
      this.status.set(S_EMU_US_AVG, this.stats.average);
      this.status.set(S_EMU_US_WORST, this.stats.worst);
      const slow = this.stats.average > (this.machine.frameCycles / this.machine.clockHz) * US_PER_SECOND;
      const warnings = this.status.get(S_WARNINGS);
      this.status.set(S_WARNINGS, slow ? warnings | WARN_SLOW : warnings & ~WARN_SLOW);
    }
  }

  /**
   * Arms the next tick: while the audio clock paces, a yield, since the shared path's wait on `A_WAKE` is its pause, or
   * on the transfer path, where `wait` says the iteration ended at its gate, a timeout of AUDIO_WAIT_MS that the
   * worklet's next `audioStatus` ends at once; otherwise a timeout of PACER_TICK_MS. A yield cannot be cleared, so a
   * tick runs only while it is the newest.
   */
  private armTick(wait = false): void {
    const id = ++this.tickId;
    const fire = (): void => {
      if (id !== this.tickId) {
        return;
      }
      this.tickTimer = undefined;
      this.statusWait = false;
      this.tick();
    };
    if (!this.audioPaces()) {
      this.tickTimer = this.timers.setTimeout(fire, PACER_TICK_MS);
    } else if (wait) {
      this.statusWait = true;
      this.tickTimer = this.timers.setTimeout(fire, AUDIO_WAIT_MS);
    } else {
      this.timers.yield(fire);
    }
  }

  private stopTick(): void {
    this.tickId++;
    this.statusWait = false;
    if (this.tickTimer !== undefined) {
      this.timers.clearTimeout(this.tickTimer);
      this.tickTimer = undefined;
    }
  }

  /**
   * Stops the run after an exception, which may be a trap that ended the SID module's instance: stops the tick, where
   * it is not stopped already, and makes the run state 4 with `reason` `error`, so no run goes on in that instance.
   */
  private stopRunOnError(): void {
    this.stopTick();
    this.setRunState(RUN_ERROR, { reason: 'error' });
  }

  private tick(): void {
    if (this.pacer === undefined) {
      return;
    }
    let wait = false;
    try {
      if (!this.audioPaces()) {
        this.applyInput();
        this.runCycles(this.pacer.due(this.timers.now()));
      } else {
        wait = this.audioTick();
      }
      this.refreshStatus();
    } catch (error) {
      this.sidSpent = true;
      this.stopRunOnError();
      this.post({ type: 'error', code: 'internal', message: errorText(error) });
      return;
    }
    if (this.runState === RUN_RUNNING) {
      this.armTick(wait);
    }
  }

  /**
   * Whether the audio clock paces: while the page's audio is on, for a machine with a SID, since only a SID gives
   * frames (ADR-1044), on the shared path and on a transfer path whose `init` carried an `audioPort` (ADR-1046).
   */
  private audioPaces(): boolean {
    return (
      this.audioRunning && this.sidSource !== undefined && (this.ring !== undefined || this.transferAudio !== undefined)
    );
  }

  /** The fill the audio clock paces by: the ring's, or on the transfer path the frames the worklet still holds. */
  private audioFill(): number {
    return this.ring !== undefined ? audioFill(this.ring.header) : (this.transferAudio as TransferAudio).fill;
  }

  /**
   * One iteration of the loop while the audio clock paces (docs/designs/emulator-design.md, sections 5 and 7,
   * ADR-1045 and ADR-1046): slices of AUDIO_SLICE_MS of machine time, each after a latch of the input, while the fill
   * is below its target fill and a slice and the slices have taken less than AUDIO_BUDGET_MS of real time. Where the
   * fill has reached that gate, the shared path waits at most AUDIO_WAIT_MS on `A_WAKE`, with `seen` read before the
   * slices, so a render quantum during them ends the wait at once, and the transfer path returns true, so the next tick
   * waits for the worklet's next `audioStatus` or AUDIO_WAIT_MS. An iteration that ends below the gate does not wait.
   */
  private audioTick(): boolean {
    const machine = this.machine as ShellMachine;
    const ring = this.ring;
    const seen = ring === undefined ? 0 : Atomics.load(ring.header, A_WAKE);
    const sliceCycles = Math.floor((AUDIO_SLICE_MS * machine.clockHz) / MS_PER_SECOND);
    const gate = audioTargetFrames(this.targetMs, this.audioRate) + sliceFrames(this.audioRate);
    const started = this.timers.now();
    let fill = this.audioFill();
    while (fill < gate && this.runState === RUN_RUNNING && this.timers.now() - started < AUDIO_BUDGET_MS) {
      this.applyInput();
      this.runCycles(sliceCycles);
      fill = this.audioFill();
    }
    (this.status as StatusBlock).set(S_AUDIO_FILL, fill);
    const full = fill >= gate && this.runState === RUN_RUNNING;
    if (full && ring !== undefined) {
      this.timers.wait(ring.header, A_WAKE, seen, AUDIO_WAIT_MS);
      return false;
    }
    return full;
  }

  /**
   * A message of the worklet on the transfer path: an `audioStatus` that `TransferAudio` takes, and counts in
   * `reports`, gives buffers back, the counts of the frames it consumed and of its underruns, which `S_AUDIO_UNDERRUNS`
   * shows, and where it gives one its ratio, which the next status tick shows, and ends the wait of the tick armed,
   * also where one of its buffers was refused. A message refused as a whole changes nothing and leaves the wait as it
   * is. Either refusal makes the Worker post a `log` message of level `warn` that names why (ADR-1046 and ADR-1049).
   */
  private audioStatus(data: unknown): void {
    const audio = this.transferAudio as TransferAudio;
    const reports = audio.reports;
    const refused = audio.take(data);
    if (refused !== undefined) {
      this.post({ type: 'log', level: 'warn', message: refused });
    }
    if (audio.reports === reports) {
      return;
    }
    (this.status as StatusBlock).set(S_AUDIO_UNDERRUNS, audio.underruns);
    if (this.statusWait) {
      this.stopTick();
      this.armTick();
    }
  }

  private applyInput(): void {
    if (this.ctlWords !== undefined) {
      if (readInput(this.ctlWords, this.scratch)) {
        this.applyBlock(this.scratch);
      }
    } else if (this.sentInput !== undefined) {
      this.applyBlock(this.sentInput);
    }
  }

  private applyBlock(words: Int32Array): void {
    this.latchedSeq = words[0] as number;
    let changed = false;
    for (let i = 1; i < CTL_INPUT_WORDS; i++) {
      if (words[i] !== this.lastInput[i]) {
        changed = true;
        break;
      }
    }
    if (changed) {
      this.machine?.setInput(words.slice());
      this.lastInput.set(words);
    }
  }

  private input(message: Fields): void {
    if (this.mode === 'shared') {
      throw new ShellError('state', 'the input block is shared');
    }
    const words = message.words;
    if (!(words instanceof Int32Array) || words.length !== CTL_INPUT_WORDS) {
      throw new ShellError('message', `input needs words as an Int32Array of ${CTL_INPUT_WORDS} words`);
    }
    this.sentInput = words.slice();
  }

  private loadProgram(message: Fields): void {
    if (this.runState === RUN_OFF) {
      throw new ShellError('state', 'the machine is off');
    }
    const data = message.data;
    if (!(data instanceof ArrayBuffer) && !(data instanceof Uint8Array)) {
      throw new ShellError('message', 'loadProgram needs data as an ArrayBuffer or a Uint8Array');
    }
    if (typeof message.name !== 'string') {
      throw new ShellError('message', 'loadProgram needs name as a string');
    }
    if (typeof message.run !== 'boolean') {
      throw new ShellError('message', 'loadProgram needs run as a boolean');
    }
    let program: { load: number; body: Uint8Array };
    try {
      program = parsePrg(new Uint8Array(data));
    } catch (error) {
      if (error instanceof RangeError) {
        throw new ShellError('program', error.message);
      }
      throw error;
    }
    const { load, body } = program;
    const machine = this.machine as ShellMachine;
    machine.poke(load, body);
    if (load === BASIC_START) {
      const end = load + body.length;
      machine.poke(VARTAB, Uint8Array.of(end & BYTE_MASK, end >> BYTE_BITS));
    }
    const address = load.toString(16).padStart(ADDRESS_DIGITS, '0');
    this.post({
      type: 'log',
      level: 'info',
      message: `loaded ${message.name}: ${body.length} bytes at $${address}`,
    });
    if (message.run) {
      this.pendingKeys = startKeys(load);
      this.tryAutostart();
    }
  }

  private tryAutostart(): void {
    const machine = this.machine;
    if (this.pendingKeys === undefined || machine === undefined || !screenShowsReady(machine.ram)) {
      return;
    }
    machine.poke(KEYBOARD_BUFFER, this.pendingKeys);
    machine.poke(KEYBOARD_COUNT, Uint8Array.of(this.pendingKeys.length));
    this.pendingKeys = undefined;
  }

  private runCycles(budget: number): void {
    const machine = this.machine;
    if (machine === undefined) {
      return;
    }
    let left = budget;
    while (left > 0 && this.runState === RUN_RUNNING) {
      const before = machine.cycle;
      const t0 = this.timers.now();
      const stop = machine.run(left);
      this.frameMs += this.timers.now() - t0;
      left -= machine.cycle - before;
      if (stop & STOP_DEBUG_CART) {
        this.post({ type: 'debugExit', code: machine.debugExit, cycle: machine.cycle });
      }
      if (stop & STOP_AUDIO) {
        const frames = machine.takeAudio(this.audioScratch);
        // While the timer paces, nothing plays the frames, so they are dropped (docs/designs/emulator-design.md,
        // section 7).
        if (this.audioPaces()) {
          if (this.ring !== undefined) {
            writeAudio(this.ring, this.audioScratch, frames);
          } else {
            (this.transferAudio as TransferAudio).write(this.audioScratch, frames);
          }
        }
      }
      if (stop & STOP_JAM) {
        this.stopTick();
        this.setRunState(RUN_JAMMED, { reason: 'jam', pc: machine.pc });
        return;
      }
      if (stop & STOP_FRAME) {
        this.onFrame();
      }
    }
  }

  private onFrame(): void {
    this.tryAutostart();
    const machine = this.machine;
    if (machine === undefined || this.sink === undefined || this.status === undefined) {
      return;
    }
    const delta = machine.cycle - this.lastFrameCycle;
    this.lastFrameCycle = machine.cycle;
    if (delta < machine.frameCycles) {
      return;
    }
    this.stats.push(Math.round(this.frameMs * US_PER_MS));
    this.frameMs = 0;
    this.frameNumber++;
    this.status.set(S_FRAME, this.frameNumber);
    this.status.setCycle(machine.cycle);
    this.reportHeldInput(this.status);
    this.sink.publish(machine.frame, {
      frameNumber: this.frameNumber,
      width: machine.frameWidth,
      height: machine.frameHeight,
      model: machine.model,
      cycle: machine.cycle,
    });
  }

  /**
   * A whole frame ended: names in `S_INPUT_HELD` the block that was the newest one latched INPUT_HOLD_FRAMES frame ends
   * ago, so the machine has run that many whole frames since its latch, and notes the block latched last for the frame
   * ends to come. Where the word changes on the transfer path, it posts the status at once, so the page lets go of a
   * tapped key without waiting for the status timer.
   */
  private reportHeldInput(status: StatusBlock): void {
    const held = this.heldSeqs[0] as number;
    this.heldSeqs.copyWithin(0, 1);
    this.heldSeqs[INPUT_HOLD_FRAMES - 1] = this.latchedSeq;
    if (held !== status.get(S_INPUT_HELD)) {
      status.set(S_INPUT_HELD, held);
      if (this.mode === 'transfer') {
        this.post({ type: 'status', words: status.snapshot() });
      }
    }
  }

  private frameReturn(message: Fields): void {
    if (!(this.sink instanceof TransferFrameSink)) {
      throw new ShellError('state', 'frames are shared, there is nothing to return');
    }
    const buffer = message.buffer;
    if (!(buffer instanceof ArrayBuffer)) {
      throw new ShellError('message', 'frameReturn needs buffer as an ArrayBuffer');
    }
    if (!this.sink.give(buffer)) {
      throw new ShellError('message', 'not a buffer this Worker sent');
    }
  }

  private ok(requestId: number | undefined): void {
    if (requestId !== undefined) {
      this.post({ type: 'ok', requestId });
    }
  }

  private init(message: Fields, requestId: number | undefined): void {
    if (message.protocol !== PROTOCOL_VERSION) {
      throw new ShellError(
        'protocol',
        `the Worker speaks protocol ${PROTOCOL_VERSION}, the page sent ${String(message.protocol)}`,
      );
    }
    const mode = message.mode;
    if (mode !== 'shared' && mode !== 'transfer') {
      throw new ShellError('message', 'mode is shared or transfer');
    }
    const config = message.config as { model?: unknown } | undefined;
    if (config?.model !== undefined && config.model !== '6569') {
      throw new ShellError('unsupported', `the machine builds the 6569 only, not ${String(config.model)}`);
    }
    let ctl: SharedArrayBuffer | undefined;
    if (mode === 'shared') {
      const buffers = message.buffers as Fields | undefined;
      const need: [string, number][] = [
        ['ctl', CTL_BYTES],
        ['audio', AUDIO_BYTES],
        ['video', VIDEO_BYTES],
      ];
      for (const [name, bytes] of need) {
        const buffer = buffers?.[name];
        if (!(buffer instanceof SharedArrayBuffer) || buffer.byteLength < bytes) {
          throw new ShellError('init', `buffers.${name} must be a SharedArrayBuffer of at least ${bytes} bytes`);
        }
      }
      ctl = buffers?.ctl as SharedArrayBuffer;
      this.ring = audioRing(buffers?.audio as SharedArrayBuffer);
    }
    const audioPort = mode === 'transfer' ? this.checkAudioPort(message.audioPort) : undefined;
    const machine = this.createMachine();
    this.machine = machine;
    this.pacer = new TimerPacer(machine.clockHz);
    this.attachSid(machine, message);
    let status: StatusBlock;
    if (ctl !== undefined) {
      const words = new Int32Array(ctl);
      this.ctlWords = words;
      Atomics.store(words, C_MAGIC, CTL_MAGIC);
      Atomics.store(words, C_VERSION, CTL_LAYOUT_VERSION);
      status = new StatusBlock(new Int32Array(ctl, CTL_STATUS_FIRST * Int32Array.BYTES_PER_ELEMENT, CTL_STATUS_WORDS));
    } else {
      status = new StatusBlock(new Int32Array(CTL_STATUS_WORDS));
    }
    this.status = status;
    this.mode = mode;
    if (audioPort !== undefined) {
      this.audioPort = audioPort;
      this.transferAudio = new TransferAudio((audio, transfer) => audioPort.postMessage(audio, transfer));
      audioPort.onmessage = (event) => this.audioStatus(event.data);
    }
    this.targetMs = mode === 'shared' ? AUDIO_TARGET_DEFAULT_MS : AUDIO_TARGET_TRANSFER_MS;
    this.sink =
      mode === 'shared'
        ? new SharedFrameSink((message.buffers as Fields).video as SharedArrayBuffer)
        : new TransferFrameSink((frame, transfer) => this.post(frame, transfer));
    status.set(S_PATH, mode === 'shared' ? PATH_SHARED : PATH_TRANSFER);
    status.set(S_PACER, PACER_TIMER);
    status.set(S_MODEL, this.machine.model);
    status.set(S_RUN_STATE, RUN_OFF);
    this.armStatusTimer();
    this.post(
      requestId === undefined
        ? { type: 'ready', protocol: PROTOCOL_VERSION, coreVersion: CORE_VERSION, mode }
        : { type: 'ready', requestId, protocol: PROTOCOL_VERSION, coreVersion: CORE_VERSION, mode },
    );
  }

  /**
   * The `audioPort` of a transfer path's `init`, the AudioWorklet's `MessagePort`, or undefined where `init` carried
   * none, which leaves the machine on the timer; anything else without a `postMessage` answers an `error` of code
   * `message` (ADR-1046).
   */
  private checkAudioPort(port: unknown): WorkerPort | undefined {
    if (port === undefined) {
      return undefined;
    }
    if (typeof port !== 'object' || port === null || typeof (port as Fields).postMessage !== 'function') {
      throw new ShellError('message', 'audioPort needs a postMessage function');
    }
    return port as WorkerPort;
  }

  /**
   * Gives the machine its SID on an instance of `init`'s `sidModule`, on the machine's clock at `init`'s `sampleRate`,
   * or leaves it silent and posts a `log` message of level `warn` that names why (docs/designs/sid.md, section 4).
   */
  private attachSid(machine: ShellMachine, message: Fields): void {
    const reason = this.sidRefusal(machine, message);
    if (reason !== undefined) {
      this.post({ type: 'log', level: 'warn', message: `the machine has no SID: ${reason}` });
    }
  }

  /** Attaches the SID and returns undefined, or returns why the machine stays silent. */
  private sidRefusal(machine: ShellMachine, message: Fields): string | undefined {
    const { sidModule, sampleRate } = message;
    if (sidModule === undefined) return 'init carries no sidModule';
    if (this.createSid === undefined) return 'this Worker cannot instantiate the SID module';
    if (typeof sampleRate !== 'number') return 'init carries no sampleRate as a number';
    let engine: SidEngine;
    try {
      engine = this.createSid(sidModule);
    } catch (error) {
      return `the SID module cannot be instantiated: ${errorText(error)}`;
    }
    try {
      machine.attachSid(engine, machine.clockHz, sampleRate);
    } catch (error) {
      return errorText(error);
    }
    this.sidSource = { module: sidModule, sampleRate };
    return undefined;
  }

  /**
   * Before a power-on, once the shell has answered an exception with `internal`, as a trap of the SID module makes it
   * do, gives the machine a new instance of `init`'s `sidModule` on its clock at the rate the SID last took, so the
   * SIDs power on in an instance that never trapped (docs/designs/sid.md, section 8). Where the hook or `attachSid`
   * fails, it throws an `internal` error and changes nothing, and the next power-on tries again. A shell whose `init`
   * attached no SID makes none.
   */
  private renewSid(): void {
    const source = this.sidSource;
    if (!this.sidSpent || source === undefined) return;
    const machine = this.machine as ShellMachine;
    try {
      machine.attachSid((this.createSid as SidFactory)(source.module), machine.clockHz, source.sampleRate);
    } catch (error) {
      throw new ShellError('internal', `a new instance of the SID module failed: ${errorText(error)}`);
    }
    this.sidSpent = false;
  }

  private armStatusTimer(): void {
    this.statusTimer = this.timers.setTimeout(() => {
      this.statusTimer = undefined;
      if (this.disposed) {
        return;
      }
      this.statusTick();
      this.armStatusTimer();
    }, STATUS_INTERVAL_MS);
  }

  private stopStatusTimer(): void {
    if (this.statusTimer !== undefined) {
      this.timers.clearTimeout(this.statusTimer);
      this.statusTimer = undefined;
    }
  }

  /**
   * The worklet's words of the status block (docs/designs/emulator-design.md, section 4.4, and ADR-1049): on the shared
   * path `S_AUDIO_UNDERRUNS` copies the ring's `A_UNDERRUNS`, and `S_AUDIO_RATIO_PPM` its `A_RATIO_PPM`; on the
   * transfer path `S_AUDIO_UNDERRUNS` holds what the last `audioStatus` gave, and `S_AUDIO_RATIO_PPM` the last
   * `ratioPpm` one gave. `S_AUDIO_RATIO_PPM` is 0 while the timer paces. WARN_UNDERRUN is set from the status tick that
   * finds another `S_AUDIO_UNDERRUNS` than the tick before it until UNDERRUN_WARN_TICKS ticks have found none.
   */
  private audioStatusWords(status: StatusBlock): void {
    const ring = this.ring;
    const paces = this.audioPaces();
    if (ring !== undefined) {
      status.set(S_AUDIO_UNDERRUNS, Atomics.load(ring.header, A_UNDERRUNS));
      status.set(S_AUDIO_RATIO_PPM, paces ? Atomics.load(ring.header, A_RATIO_PPM) : 0);
    } else if (this.transferAudio !== undefined) {
      status.set(S_AUDIO_RATIO_PPM, paces ? this.transferAudio.ratioPpm : 0);
    }
    const underruns = status.get(S_AUDIO_UNDERRUNS);
    if (underruns !== this.underrunsSeen) {
      this.underrunsSeen = underruns;
      this.underrunTicks = UNDERRUN_WARN_TICKS;
    } else if (this.underrunTicks > 0) {
      this.underrunTicks--;
    }
    const warnings = status.get(S_WARNINGS);
    status.set(S_WARNINGS, this.underrunTicks > 0 ? warnings | WARN_UNDERRUN : warnings & ~WARN_UNDERRUN);
  }

  private statusTick(): void {
    const machine = this.machine;
    if (this.status !== undefined && machine !== undefined) {
      const now = this.timers.now();
      const elapsedMs = now - this.lastStatusTime;
      let ppm = 0;
      if (this.runState === RUN_RUNNING && elapsedMs > 0) {
        const expected = (elapsedMs * machine.clockHz) / MS_PER_SECOND;
        ppm = Math.round(((machine.cycle - this.lastStatusCycle) / expected - 1) * US_PER_SECOND);
        ppm = Math.min(INT32_MAX, Math.max(INT32_MIN, ppm));
      }
      this.status.set(S_SPEED_PPM, ppm);
      this.lastStatusTime = now;
      this.lastStatusCycle = machine.cycle;
      this.audioStatusWords(this.status);
    }
    this.refreshStatus();
    if (this.mode === 'transfer' && this.status !== undefined) {
      this.post({ type: 'status', words: this.status.snapshot() });
    }
  }
}

/** Starts a shell on a port. */
export function serveWorker(port: WorkerPort, options?: ShellOptions): WorkerShell {
  return new WorkerShell(port, options);
}
