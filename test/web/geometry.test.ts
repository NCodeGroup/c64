// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { MODEL_6567R8, MODEL_6569 } from '../../packages/core/src/protocol/index.ts';
import { describe, expect, it } from 'vitest';
import { PIXEL_ASPECT } from '../../packages/web/src/lookups/pixel-aspect.ts';
import { letterbox, pixelAspect } from '../../packages/web/src/presenter/geometry.ts';

describe('pixelAspect', () => {
  it('is the PAL ratio for the 6569', () => {
    expect(pixelAspect(MODEL_6569)).toBe(0.93650794);
  });

  it('throws for the 6567R8', () => {
    expect(() => pixelAspect(MODEL_6567R8)).toThrow(RangeError);
  });
});

describe('letterbox', () => {
  it('fills the width of a square canvas and centres the height', () => {
    expect(letterbox(1000, 1000, 405, 284, PIXEL_ASPECT.PAL)).toEqual({ x: 0, y: 125, width: 1000, height: 749 });
  });

  it('fills the height of a wide canvas and centres the width', () => {
    expect(letterbox(1600, 600, 405, 284, PIXEL_ASPECT.PAL)).toEqual({ x: 399, y: 0, width: 801, height: 600 });
  });

  it('throws for a canvas without width', () => {
    expect(() => letterbox(0, 600, 405, 284, 1)).toThrow(RangeError);
  });
});
