// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The presenter's arithmetic, which needs no DOM: the pixel aspect ratio of a model and the letterbox of a picture in a
// canvas (docs/designs/emulator-design.md, section 8).

import { MODEL_6569 } from '@ncode-c64/core/protocol';
import { PIXEL_ASPECT, SYNC_OF_CHIP } from '../lookups/pixel-aspect.ts';

/** A rectangle of a canvas, in device pixels from its top left. */
export interface CanvasRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** A pixel's width over its height for `model`; throws for any model but the 6569. */
export function pixelAspect(model: number): number {
  if (model !== MODEL_6569) {
    throw new RangeError(`pixelAspect: model ${model} is not the 6569`);
  }
  return PIXEL_ASPECT[SYNC_OF_CHIP['6569']];
}

/**
 * The largest rectangle of the picture's shape that fits the canvas, centred: a picture of `width` by `height` pixels,
 * each `aspect` wide for one high. Throws for an argument that is not positive and finite.
 */
export function letterbox(
  canvasWidth: number,
  canvasHeight: number,
  width: number,
  height: number,
  aspect: number,
): CanvasRect {
  for (const value of [canvasWidth, canvasHeight, width, height, aspect]) {
    if (!(value > 0) || !Number.isFinite(value)) {
      throw new RangeError(`letterbox: ${value} is not positive and finite`);
    }
  }
  const shownWidth = width * aspect;
  const scale = Math.min(canvasWidth / shownWidth, canvasHeight / height);
  const w = Math.max(1, Math.round(shownWidth * scale));
  const h = Math.max(1, Math.round(height * scale));
  return { x: Math.floor((canvasWidth - w) / 2), y: Math.floor((canvasHeight - h) / 2), width: w, height: h };
}
