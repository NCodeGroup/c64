// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import * as L from '../../packages/core/src/protocol/layout.ts';

const pairs: readonly (readonly [string, number])[] = [
  ['CTL_BYTES', 1024],
  ['CTL_MAGIC', 0x43433634],
  ['CTL_LAYOUT_VERSION', 1],
  ['C_MAGIC', 0],
  ['C_VERSION', 1],
  ['I_SEQ', 16],
  ['I_KEYS_LO', 17],
  ['I_KEYS_HI', 18],
  ['I_SPECIAL', 19],
  ['I_JOY1', 20],
  ['I_JOY2', 21],
  ['I_POT1', 22],
  ['I_POT2', 23],
  ['I_PEN', 24],
  ['CTL_INPUT_FIRST', 16],
  ['CTL_INPUT_WORDS', 16],
  ['INPUT_SEQ_STEP', 2],
  ['INPUT_HOLD_FRAMES', 2],
  ['S_RUN_STATE', 32],
  ['S_PATH', 33],
  ['S_PACER', 34],
  ['S_MODEL', 35],
  ['S_FRAME', 36],
  ['S_CYCLE_LO', 37],
  ['S_CYCLE_HI', 38],
  ['S_EMU_US_AVG', 39],
  ['S_EMU_US_WORST', 40],
  ['S_AUDIO_FILL', 41],
  ['S_AUDIO_UNDERRUNS', 42],
  ['S_AUDIO_RATIO_PPM', 43],
  ['S_SPEED_PPM', 44],
  ['S_DRIVE8', 45],
  ['S_DRIVE9', 46],
  ['S_TAPE', 47],
  ['S_MEDIA_DIRTY', 48],
  ['S_WARNINGS', 49],
  ['S_INPUT_HELD', 50],
  ['CTL_STATUS_FIRST', 32],
  ['CTL_STATUS_WORDS', 64],
  ['RUN_OFF', 0],
  ['RUN_PAUSED', 1],
  ['RUN_RUNNING', 2],
  ['RUN_JAMMED', 3],
  ['RUN_ERROR', 4],
  ['PATH_SHARED', 1],
  ['PATH_TRANSFER', 2],
  ['PACER_AUDIO', 1],
  ['PACER_TIMER', 2],
  ['WARN_SLOW', 1],
  ['WARN_UNDERRUN', 2],
  ['WARN_UNKNOWN_ROM', 4],
  ['MODEL_6569', 0],
  ['MODEL_8565', 1],
  ['MODEL_6567R8', 2],
  ['MODEL_8562', 3],
  ['MODEL_6567R56A', 4],
  ['AUDIO_MAGIC', 0x41433634],
  ['AUDIO_LAYOUT_VERSION', 1],
  ['AUDIO_CAPACITY', 16384],
  ['AUDIO_HEADER_BYTES', 64],
  ['AUDIO_BYTES', 131136],
  ['A_MAGIC', 0],
  ['A_VERSION', 1],
  ['A_CAPACITY', 2],
  ['A_SAMPLE_RATE', 3],
  ['A_WRITE', 4],
  ['A_READ', 5],
  ['A_TARGET', 6],
  ['A_STATE', 7],
  ['A_UNDERRUNS', 8],
  ['A_RATIO_PPM', 9],
  ['A_WAKE', 10],
  ['AUDIO_STOPPED', 0],
  ['AUDIO_RUNNING', 1],
  ['AUDIO_CHANNELS', 2],
  ['AUDIO_HEADROOM_FRAMES', 4096],
  ['AUDIO_TARGET_MIN_MS', 20],
  ['AUDIO_TARGET_MAX_MS', 200],
  ['AUDIO_TARGET_DEFAULT_MS', 50],
  ['AUDIO_TARGET_TRANSFER_MS', 80],
  ['AUDIO_SLICE_MS', 2],
  ['AUDIO_BUDGET_MS', 4],
  ['AUDIO_WAIT_MS', 4],
  ['VIDEO_MAGIC', 0x56433634],
  ['VIDEO_LAYOUT_VERSION', 1],
  ['VIDEO_SLOTS', 3],
  ['VIDEO_SLOT_BYTES', 163840],
  ['VIDEO_HEADER_BYTES', 64],
  ['VIDEO_SLOT_HEADERS_OFFSET', 64],
  ['VIDEO_SLOT_HEADER_WORDS', 8],
  ['VIDEO_PIXELS_OFFSET', 256],
  ['VIDEO_BYTES', 491776],
  ['V_MAGIC', 0],
  ['V_VERSION', 1],
  ['V_READY', 2],
  ['V_SLOT_BYTES', 3],
  ['V_PUBLISHED', 4],
  ['V_TAKEN', 5],
  ['V_READY_SLOT_MASK', 3],
  ['V_READY_DIRTY', 4],
  ['VIDEO_INITIAL_BACK', 0],
  ['VIDEO_INITIAL_FRONT', 1],
  ['VIDEO_INITIAL_READY', 2],
  ['SH_FRAME', 0],
  ['SH_WIDTH', 1],
  ['SH_HEIGHT', 2],
  ['SH_MODEL', 3],
  ['SH_CYCLE_LO', 4],
  ['SH_CYCLE_HI', 5],
  ['SH_FLAGS', 6],
  ['TRANSFER_FRAME_POOL', 3],
  ['TRANSFER_AUDIO_FRAMES', 512],
  ['TRANSFER_AUDIO_POOL', 8],
  ['STATUS_INTERVAL_MS', 100],
  ['MS_PER_SECOND', 1000],
];

describe('protocol layout constants', () => {
  it.each(pairs)('%s is %d', (name, value) => {
    expect((L as Record<string, number>)[name]).toBe(value);
  });

  it('fits the input, status and header words in the ctl buffer', () => {
    expect((L.CTL_STATUS_FIRST + L.CTL_STATUS_WORDS) * 4).toBeLessThanOrEqual(L.CTL_BYTES);
  });

  it('fits the video header and three slot headers below the pixels', () => {
    expect(L.VIDEO_SLOT_HEADERS_OFFSET + L.VIDEO_SLOTS * L.VIDEO_SLOT_HEADER_WORDS * 4).toBeLessThanOrEqual(
      L.VIDEO_PIXELS_OFFSET,
    );
  });

  it('sizes the video buffer as the header plus three slots', () => {
    expect(L.VIDEO_BYTES).toBe(L.VIDEO_PIXELS_OFFSET + L.VIDEO_SLOTS * L.VIDEO_SLOT_BYTES);
  });

  it('sizes the audio buffer as the header plus the stereo ring', () => {
    expect(L.AUDIO_BYTES).toBe(L.AUDIO_HEADER_BYTES + L.AUDIO_CAPACITY * 2 * 4);
  });

  it('fits a 504 by 312 frame in a video slot', () => {
    expect(504 * 312).toBeLessThanOrEqual(L.VIDEO_SLOT_BYTES);
  });
});
