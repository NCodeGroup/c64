// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

import { MODEL_6567R8, MODEL_6569 } from '../../packages/core/src/protocol/index.ts';
import { describe, expect, it } from 'vitest';
import { PIXEL_ASPECT } from '../../packages/web/src/lookups/pixel-aspect.ts';
import { letterbox, pixelAspect } from '../../packages/web/src/presenter/geometry.ts';

type LetterboxArgs = [number, number, number, number, number];

/** The names of the arguments of `letterbox`, in order. */
const ARGUMENTS = ['canvasWidth', 'canvasHeight', 'width', 'height', 'aspect'];

/** A valid value of each argument of `letterbox`. */
const VALID_ARGS: LetterboxArgs = [1000, 1000, 405, 284, PIXEL_ASPECT.PAL];

/** Values `letterbox` refuses for any of its arguments. */
const REFUSED_VALUES = [0, Number.NaN, Number.POSITIVE_INFINITY, -1];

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

  it('keeps a picture far wider than its canvas one pixel high', () => {
    expect(letterbox(10, 10, 1000, 20, 1)).toEqual({ x: 0, y: 4, width: 10, height: 1 });
  });

  it('keeps a picture far taller than its canvas one pixel wide', () => {
    expect(letterbox(10, 10, 20, 1000, 1)).toEqual({ x: 4, y: 0, width: 1, height: 10 });
  });

  it.each(ARGUMENTS.flatMap((name, index) => REFUSED_VALUES.map((value) => ({ name, index, value }))))(
    'throws RangeError when $name is $value',
    ({ index, value }) => {
      const args: LetterboxArgs = [...VALID_ARGS];
      args[index] = value;
      expect(() => letterbox(...args)).toThrow(RangeError);
    },
  );
});
