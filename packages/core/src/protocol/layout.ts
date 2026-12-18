// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

/** docs/designs/emulator-design.md, section 4.3 and 4.4 (the `ctl` buffer). */
export const CTL_BYTES = 1024;

/** docs/designs/emulator-design.md, section 4.3 and 4.4 (the `ctl` buffer). */
export const CTL_MAGIC = 0x43433634;

/** docs/designs/emulator-design.md, section 4.3 and 4.4 (the `ctl` buffer). */
export const CTL_LAYOUT_VERSION = 1;

/** docs/designs/emulator-design.md, section 4.3 and 4.4 (the `ctl` buffer). */
export const C_MAGIC = 0;

/** docs/designs/emulator-design.md, section 4.3 and 4.4 (the `ctl` buffer). */
export const C_VERSION = 1;

/** docs/designs/emulator-design.md, section 4.3 (input block, `ctl` words 16 to 31). */
export const I_SEQ = 16;

/** docs/designs/emulator-design.md, section 4.3 (input block, `ctl` words 16 to 31). */
export const I_KEYS_LO = 17;

/** docs/designs/emulator-design.md, section 4.3 (input block, `ctl` words 16 to 31). */
export const I_KEYS_HI = 18;

/** docs/designs/emulator-design.md, section 4.3 (input block, `ctl` words 16 to 31). */
export const I_SPECIAL = 19;

/** docs/designs/emulator-design.md, section 4.3 (input block, `ctl` words 16 to 31). */
export const I_JOY1 = 20;

/** docs/designs/emulator-design.md, section 4.3 (input block, `ctl` words 16 to 31). */
export const I_JOY2 = 21;

/** docs/designs/emulator-design.md, section 4.3 (input block, `ctl` words 16 to 31). */
export const I_POT1 = 22;

/** docs/designs/emulator-design.md, section 4.3 (input block, `ctl` words 16 to 31). */
export const I_POT2 = 23;

/** docs/designs/emulator-design.md, section 4.3 (input block, `ctl` words 16 to 31). */
export const I_PEN = 24;

/** docs/designs/emulator-design.md, section 4.3 (input block, `ctl` words 16 to 31). */
export const CTL_INPUT_FIRST = 16;

/** docs/designs/emulator-design.md, section 4.3 (input block, `ctl` words 16 to 31). */
export const CTL_INPUT_WORDS = 16;

/** docs/designs/emulator-design.md, section 4.3 (the step of the sequence number from one input block to the next). */
export const INPUT_SEQ_STEP = 2;

/** docs/designs/emulator-design.md, section 4.3 (the whole frames a block is held before `S_INPUT_HELD` names it). */
export const INPUT_HOLD_FRAMES = 2;

/** docs/designs/emulator-design.md, section 4.4 (status block, `ctl` words 32 to 95). */
export const S_RUN_STATE = 32;

/** docs/designs/emulator-design.md, section 4.4 (status block, `ctl` words 32 to 95). */
export const S_PATH = 33;

/** docs/designs/emulator-design.md, section 4.4 (status block, `ctl` words 32 to 95). */
export const S_PACER = 34;

/** docs/designs/emulator-design.md, section 4.4 (status block, `ctl` words 32 to 95). */
export const S_MODEL = 35;

/** docs/designs/emulator-design.md, section 4.4 (status block, `ctl` words 32 to 95). */
export const S_FRAME = 36;

/** docs/designs/emulator-design.md, section 4.4 (status block, `ctl` words 32 to 95). */
export const S_CYCLE_LO = 37;

/** docs/designs/emulator-design.md, section 4.4 (status block, `ctl` words 32 to 95). */
export const S_CYCLE_HI = 38;

/** docs/designs/emulator-design.md, section 4.4 (status block, `ctl` words 32 to 95). */
export const S_EMU_US_AVG = 39;

/** docs/designs/emulator-design.md, section 4.4 (status block, `ctl` words 32 to 95). */
export const S_EMU_US_WORST = 40;

/** docs/designs/emulator-design.md, section 4.4 (status block, `ctl` words 32 to 95). */
export const S_AUDIO_FILL = 41;

/** docs/designs/emulator-design.md, section 4.4 (status block, `ctl` words 32 to 95). */
export const S_AUDIO_UNDERRUNS = 42;

/** docs/designs/emulator-design.md, section 4.4 (status block, `ctl` words 32 to 95). */
export const S_AUDIO_RATIO_PPM = 43;

/** docs/designs/emulator-design.md, section 4.4 (status block, `ctl` words 32 to 95). */
export const S_SPEED_PPM = 44;

/** docs/designs/emulator-design.md, section 4.4 (status block, `ctl` words 32 to 95). */
export const S_DRIVE8 = 45;

/** docs/designs/emulator-design.md, section 4.4 (status block, `ctl` words 32 to 95). */
export const S_DRIVE9 = 46;

/** docs/designs/emulator-design.md, section 4.4 (status block, `ctl` words 32 to 95). */
export const S_TAPE = 47;

/** docs/designs/emulator-design.md, section 4.4 (status block, `ctl` words 32 to 95). */
export const S_MEDIA_DIRTY = 48;

/** docs/designs/emulator-design.md, section 4.4 (status block, `ctl` words 32 to 95). */
export const S_WARNINGS = 49;

/** docs/designs/emulator-design.md, section 4.4 (status block, `ctl` words 32 to 95). */
export const S_INPUT_HELD = 50;

/** docs/designs/emulator-design.md, section 4.4 (status block, `ctl` words 32 to 95). */
export const CTL_STATUS_FIRST = 32;

/** docs/designs/emulator-design.md, section 4.4 (status block, `ctl` words 32 to 95). */
export const CTL_STATUS_WORDS = 64;

/** docs/designs/emulator-design.md, section 4.4 (the run states of `S_RUN_STATE`). */
export const RUN_OFF = 0;

/** docs/designs/emulator-design.md, section 4.4 (the run states of `S_RUN_STATE`). */
export const RUN_PAUSED = 1;

/** docs/designs/emulator-design.md, section 4.4 (the run states of `S_RUN_STATE`). */
export const RUN_RUNNING = 2;

/** docs/designs/emulator-design.md, section 4.4 (the run states of `S_RUN_STATE`). */
export const RUN_JAMMED = 3;

/** docs/designs/emulator-design.md, section 4.4 (the run states of `S_RUN_STATE`). */
export const RUN_ERROR = 4;

/** docs/designs/emulator-design.md, section 4.4 (the values of `S_PATH` and `S_PACER`). */
export const PATH_SHARED = 1;

/** docs/designs/emulator-design.md, section 4.4 (the values of `S_PATH` and `S_PACER`). */
export const PATH_TRANSFER = 2;

/** docs/designs/emulator-design.md, section 4.4 (the values of `S_PATH` and `S_PACER`). */
export const PACER_AUDIO = 1;

/** docs/designs/emulator-design.md, section 4.4 (the values of `S_PATH` and `S_PACER`). */
export const PACER_TIMER = 2;

/** docs/designs/emulator-design.md, section 4.4 (the bits of `S_WARNINGS`). */
export const WARN_SLOW = 1;

/** docs/designs/emulator-design.md, section 4.4 (the bits of `S_WARNINGS`). */
export const WARN_UNDERRUN = 2;

/** docs/designs/emulator-design.md, section 4.4 (the bits of `S_WARNINGS`). */
export const WARN_UNKNOWN_ROM = 4;

/** docs/designs/emulator-design.md, section 4.4 (the ids of `S_MODEL`). */
export const MODEL_6569 = 0;

/** docs/designs/emulator-design.md, section 4.4 (the ids of `S_MODEL`). */
export const MODEL_8565 = 1;

/** docs/designs/emulator-design.md, section 4.4 (the ids of `S_MODEL`). */
export const MODEL_6567R8 = 2;

/** docs/designs/emulator-design.md, section 4.4 (the ids of `S_MODEL`). */
export const MODEL_8562 = 3;

/** docs/designs/emulator-design.md, section 4.4 (the ids of `S_MODEL`). */
export const MODEL_6567R56A = 4;

/** docs/designs/emulator-design.md, section 4.1 (audio ring). */
export const AUDIO_MAGIC = 0x41433634;

/** docs/designs/emulator-design.md, section 4.1 (audio ring). */
export const AUDIO_LAYOUT_VERSION = 1;

/** docs/designs/emulator-design.md, section 4.1 (audio ring). */
export const AUDIO_CAPACITY = 16384;

/** docs/designs/emulator-design.md, section 4.1 (audio ring). */
export const AUDIO_HEADER_BYTES = 64;

/** docs/designs/emulator-design.md, section 4.1 (audio ring). */
export const AUDIO_BYTES = 131136;

/** docs/designs/emulator-design.md, section 4.1 (audio ring). */
export const A_MAGIC = 0;

/** docs/designs/emulator-design.md, section 4.1 (audio ring). */
export const A_VERSION = 1;

/** docs/designs/emulator-design.md, section 4.1 (audio ring). */
export const A_CAPACITY = 2;

/** docs/designs/emulator-design.md, section 4.1 (audio ring). */
export const A_SAMPLE_RATE = 3;

/** docs/designs/emulator-design.md, section 4.1 (audio ring). */
export const A_WRITE = 4;

/** docs/designs/emulator-design.md, section 4.1 (audio ring). */
export const A_READ = 5;

/** docs/designs/emulator-design.md, section 4.1 (audio ring). */
export const A_TARGET = 6;

/** docs/designs/emulator-design.md, section 4.1 (audio ring). */
export const A_STATE = 7;

/** docs/designs/emulator-design.md, section 4.1 (audio ring). */
export const A_UNDERRUNS = 8;

/** docs/designs/emulator-design.md, section 4.1 (audio ring). */
export const A_RATIO_PPM = 9;

/** docs/designs/emulator-design.md, section 4.1 (audio ring). */
export const A_WAKE = 10;

/** docs/designs/emulator-design.md, section 4.1 (audio ring): the value of `A_STATE` while the page's audio is off. */
export const AUDIO_STOPPED = 0;

/** docs/designs/emulator-design.md, section 4.1 (audio ring): the value of `A_STATE` while the page's audio is on. */
export const AUDIO_RUNNING = 1;

/** docs/designs/emulator-design.md, section 4.1 (audio ring): the samples of a frame, left then right. */
export const AUDIO_CHANNELS = 2;

/** docs/designs/emulator-design.md, section 4.1 (audio ring): the frames the largest target fill leaves free. */
export const AUDIO_HEADROOM_FRAMES = 4096;

/** docs/designs/emulator-design.md, section 5 (`audioTarget`): the least latency setting, in milliseconds. */
export const AUDIO_TARGET_MIN_MS = 20;

/** docs/designs/emulator-design.md, section 5 (`audioTarget`): the greatest latency setting, in milliseconds. */
export const AUDIO_TARGET_MAX_MS = 200;

/** docs/designs/emulator-design.md, section 5 (`audioTarget`): the setting until the first `audioTarget`, in ms. */
export const AUDIO_TARGET_DEFAULT_MS = 50;

/** docs/designs/emulator-design.md, section 4.6 (the transfer path): the setting until the first `audioTarget`. */
export const AUDIO_TARGET_TRANSFER_MS = 80;

/** docs/designs/emulator-design.md, section 7 (producing): the machine time of one slice, in milliseconds. */
export const AUDIO_SLICE_MS = 2;

/** docs/designs/emulator-design.md, section 7 (producing): the real time an iteration's slices may take, in ms. */
export const AUDIO_BUDGET_MS = 4;

/** docs/designs/emulator-design.md, section 5 (the loop): the longest wait on `A_WAKE`, in milliseconds. */
export const AUDIO_WAIT_MS = 4;

/** docs/designs/emulator-design.md, section 4.2 (video triple buffer). */
export const VIDEO_MAGIC = 0x56433634;

/** docs/designs/emulator-design.md, section 4.2 (video triple buffer). */
export const VIDEO_LAYOUT_VERSION = 1;

/** docs/designs/emulator-design.md, section 4.2 (video triple buffer). */
export const VIDEO_SLOTS = 3;

/** docs/designs/emulator-design.md, section 4.2 (video triple buffer). */
export const VIDEO_SLOT_BYTES = 163840;

/** docs/designs/emulator-design.md, section 4.2 (video triple buffer). */
export const VIDEO_HEADER_BYTES = 64;

/** docs/designs/emulator-design.md, section 4.2 (video triple buffer). */
export const VIDEO_SLOT_HEADERS_OFFSET = 64;

/** docs/designs/emulator-design.md, section 4.2 (video triple buffer). */
export const VIDEO_SLOT_HEADER_WORDS = 8;

/** docs/designs/emulator-design.md, section 4.2 (video triple buffer). */
export const VIDEO_PIXELS_OFFSET = 256;

/** docs/designs/emulator-design.md, section 4.2 (video triple buffer). */
export const VIDEO_BYTES = 491776;

/** docs/designs/emulator-design.md, section 4.2 (video triple buffer). */
export const V_MAGIC = 0;

/** docs/designs/emulator-design.md, section 4.2 (video triple buffer). */
export const V_VERSION = 1;

/** docs/designs/emulator-design.md, section 4.2 (video triple buffer). */
export const V_READY = 2;

/** docs/designs/emulator-design.md, section 4.2 (video triple buffer). */
export const V_SLOT_BYTES = 3;

/** docs/designs/emulator-design.md, section 4.2 (video triple buffer). */
export const V_PUBLISHED = 4;

/** docs/designs/emulator-design.md, section 4.2 (video triple buffer). */
export const V_TAKEN = 5;

/** docs/designs/emulator-design.md, section 4.2 (video triple buffer). */
export const V_READY_SLOT_MASK = 3;

/** docs/designs/emulator-design.md, section 4.2 (video triple buffer). */
export const V_READY_DIRTY = 4;

/** docs/designs/emulator-design.md, section 4.2 (video triple buffer). */
export const VIDEO_INITIAL_BACK = 0;

/** docs/designs/emulator-design.md, section 4.2 (video triple buffer). */
export const VIDEO_INITIAL_FRONT = 1;

/** docs/designs/emulator-design.md, section 4.2 (video triple buffer). */
export const VIDEO_INITIAL_READY = 2;

/** docs/designs/emulator-design.md, section 4.2 (the words of a slot header). */
export const SH_FRAME = 0;

/** docs/designs/emulator-design.md, section 4.2 (the words of a slot header). */
export const SH_WIDTH = 1;

/** docs/designs/emulator-design.md, section 4.2 (the words of a slot header). */
export const SH_HEIGHT = 2;

/** docs/designs/emulator-design.md, section 4.2 (the words of a slot header). */
export const SH_MODEL = 3;

/** docs/designs/emulator-design.md, section 4.2 (the words of a slot header). */
export const SH_CYCLE_LO = 4;

/** docs/designs/emulator-design.md, section 4.2 (the words of a slot header). */
export const SH_CYCLE_HI = 5;

/** docs/designs/emulator-design.md, section 4.2 (the words of a slot header). */
export const SH_FLAGS = 6;

/** docs/designs/emulator-design.md, section 5 (the transfer path). */
export const TRANSFER_FRAME_POOL = 3;

/** docs/designs/emulator-design.md, section 4.6 (the transfer path): the stereo frames of an `audio` message. */
export const TRANSFER_AUDIO_FRAMES = 512;

/** docs/designs/emulator-design.md, section 4.6 (the transfer path): the buffers of the Worker's `audio` messages. */
export const TRANSFER_AUDIO_POOL = 8;

/** docs/designs/emulator-design.md, section 5 (the transfer path). */
export const STATUS_INTERVAL_MS = 100;

/** The milliseconds of a second: the protocol gives its times in milliseconds and its rates in hertz. */
export const MS_PER_SECOND = 1000;
