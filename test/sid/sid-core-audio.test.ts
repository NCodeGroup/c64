// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { SID_OUT_FRAMES } from '../../packages/core/src/sid/engine.ts';
import { SID_HELD_FRAMES } from '../../packages/core/src/sid/sid.ts';
import { BLOCK_48000 as B, createSidRig, fireAt } from './sid-rig.ts';

// The stand-in gives a frame for each 16 cycles of a run: 164 for a block of 2,627 cycles.
const BLOCK_FRAMES = 164;

describe("the SIDs' frames", () => {
  it('holds the frames of a catch-up and moves them out, left then right', () => {
    const rig = createSidRig();
    fireAt(rig, B);
    const out = new Float32Array(400);
    expect(rig.sid.takeAudio(out)).toBe(BLOCK_FRAMES);
    expect([...out.subarray(0, 4), ...out.subarray(326, 330)]).toEqual([1, -1, 2, -2, 164, -164, 0, 0]);
  });

  it('adds the frames of each catch-up after those it holds', () => {
    const rig = createSidRig();
    fireAt(rig, B);
    rig.clock.cycle = B + 79;
    rig.sid.read(0, 0x1b);
    const out = new Float32Array(400);
    expect(rig.sid.takeAudio(out)).toBe(BLOCK_FRAMES + 5);
    expect(out[2 * BLOCK_FRAMES]).toBe(BLOCK_FRAMES + 1);
  });

  it('gives no more frames than out has room for', () => {
    const rig = createSidRig();
    fireAt(rig, B);
    expect(rig.sid.takeAudio(new Float32Array(100))).toBe(50);
  });

  it('keeps the frames out had no room for, oldest first, for the next take', () => {
    const rig = createSidRig();
    fireAt(rig, B);
    rig.sid.takeAudio(new Float32Array(100));
    const out = new Float32Array(400);
    expect(rig.sid.takeAudio(out)).toBe(BLOCK_FRAMES - 50);
    expect([out[0], out[1]]).toEqual([51, -51]);
  });

  it('drops the oldest frames and counts them when nobody takes them', () => {
    const rig = createSidRig();
    rig.engine.cyclesPerFrame = 1;
    for (let block = 1; block <= 13; block++) fireAt(rig, block * B);
    const out = new Float32Array(2);
    rig.sid.takeAudio(out);
    expect([rig.sid.dropped, rig.sid.held + 1, out[0]]).toEqual([1383, SID_HELD_FRAMES, 1384]);
  });

  it('holds no frame of a run the engine answers below 0', () => {
    const rig = createSidRig();
    rig.engine.runAnswer = -2;
    fireAt(rig, B);
    expect(rig.sid.held).toBe(0);
  });

  it('limits the frames of a run to 32,768', () => {
    const rig = createSidRig();
    rig.engine.runAnswer = 40000;
    fireAt(rig, B);
    expect(rig.sid.held).toBe(SID_OUT_FRAMES);
  });
});
