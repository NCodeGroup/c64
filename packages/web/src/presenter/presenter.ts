// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The WebGL2 presenter (docs/designs/emulator-design.md, section 8, steps 1 to 3 and the plain scaling of step 6): each
// animation frame it takes the newest frame, uploads it as an R8 texture, looks the colours up in a palette texture,
// crops to the visible window and letterboxes at the model's pixel aspect ratio.

import { type FrameWindow, visibleWindow } from '@ncode-c64/core/protocol';
import { DEFAULT_PALETTE, PALETTES, type PaletteId } from '../lookups/palettes.ts';
import type { FrameSource, IndexFrame } from './frames.ts';
import { letterbox, pixelAspect } from './geometry.ts';
import { DECODE_SHADER, SCREEN_SHADER, VERTEX_SHADER } from './shaders.ts';

/** The canvas's context attributes: a low-latency canvas with nothing the presenter does not use. */
export const CONTEXT_ATTRIBUTES: WebGLContextAttributes = {
  alpha: false,
  antialias: false,
  depth: false,
  stencil: false,
  desynchronized: true,
  premultipliedAlpha: false,
  preserveDrawingBuffer: false,
};

const COLOURS = 16;
const RGBA_BYTES = 4;
const OPAQUE = 0xff;
const FRAME_UNIT = 0;
const PALETTE_UNIT = 1;
const DECODED_UNIT = 2;
const TRIANGLE_VERTICES = 3;
const BYTE_BITS = 8;
const BYTE_MASK = 0xff;

interface Resources {
  readonly gl: WebGL2RenderingContext;
  readonly decode: WebGLProgram;
  readonly screen: WebGLProgram;
  readonly vertices: WebGLVertexArrayObject;
  readonly frame: WebGLTexture;
  readonly palette: WebGLTexture;
  readonly decoded: WebGLTexture;
  readonly framebuffer: WebGLFramebuffer;
  frameWidth: number;
  frameHeight: number;
  window: FrameWindow | null;
}

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (shader === null) {
    throw new Error('the context cannot create a shader');
  }
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`shader compilation failed: ${log}`);
  }
  return shader;
}

function link(gl: WebGL2RenderingContext, fragment: string): WebGLProgram {
  const program = gl.createProgram();
  const vertexShader = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragmentShader = compile(gl, gl.FRAGMENT_SHADER, fragment);
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);
  gl.deleteShader(vertexShader);
  gl.deleteShader(fragmentShader);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(`program link failed: ${log}`);
  }
  return program;
}

function texture(gl: WebGL2RenderingContext, filter: number): WebGLTexture {
  const created = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, created);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return created;
}

/** The palette's 16 colours as RGBA texels, opaque. */
export function paletteTexels(id: PaletteId): Uint8Array {
  const texels = new Uint8Array(COLOURS * RGBA_BYTES);
  PALETTES[id].rgb.forEach((rgb, index) => {
    texels.set(
      [(rgb >> (2 * BYTE_BITS)) & BYTE_MASK, (rgb >> BYTE_BITS) & BYTE_MASK, rgb & BYTE_MASK, OPAQUE],
      index * RGBA_BYTES,
    );
  });
  return texels;
}

/** Draws index frames on a canvas through WebGL2, and rebuilds its resources when the context is lost and restored. */
export class Presenter {
  private readonly canvas: HTMLCanvasElement;
  private palette: PaletteId;
  private resources: Resources | null = null;
  private last: IndexFrame | null = null;

  private readonly onLost = (event: Event): void => {
    event.preventDefault();
    this.resources = null;
  };

  private readonly onRestored = (): void => {
    this.resources = this.build();
    if (this.last !== null) {
      this.upload(this.last);
    }
    this.draw();
  };

  constructor(canvas: HTMLCanvasElement, palette: PaletteId = DEFAULT_PALETTE) {
    this.canvas = canvas;
    this.palette = palette;
    this.resources = this.build();
    canvas.addEventListener('webglcontextlost', this.onLost);
    canvas.addEventListener('webglcontextrestored', this.onRestored);
  }

  /** Whether the context is lost and not yet rebuilt. */
  get lost(): boolean {
    return this.resources === null;
  }

  /**
   * Draws `frame` and keeps it, not a copy, to draw again after a lost context, so its pixels must stay as they are
   * until the next `show`; throws for a model the presenter does not support.
   */
  show(frame: IndexFrame): void {
    visibleWindow(frame.model);
    pixelAspect(frame.model);
    this.last = frame;
    this.upload(frame);
    this.draw();
  }

  /** Switches the palette and decodes the last frame again. */
  setPalette(id: PaletteId): void {
    this.palette = id;
    const resources = this.resources;
    if (resources === null) {
      return;
    }
    this.uploadPalette(resources);
    if (resources.window !== null) {
      this.decode(resources, resources.window);
    }
  }

  /** Draws the last frame, scaled into the letterbox, on a black canvas. */
  draw(): void {
    const resources = this.resources;
    if (resources === null) {
      return;
    }
    const { gl, window } = resources;
    this.fitCanvas();
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const last = this.last;
    if (window === null || last === null || this.canvas.width === 0 || this.canvas.height === 0) {
      return;
    }
    const rect = letterbox(this.canvas.width, this.canvas.height, window.width, window.height, pixelAspect(last.model));
    gl.viewport(rect.x, this.canvas.height - rect.y - rect.height, rect.width, rect.height);
    gl.useProgram(resources.screen);
    gl.activeTexture(gl.TEXTURE0 + DECODED_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, resources.decoded);
    gl.uniform1i(gl.getUniformLocation(resources.screen, 'uDecoded'), DECODED_UNIT);
    gl.uniform2f(gl.getUniformLocation(resources.screen, 'uSize'), window.width, window.height);
    gl.uniform2f(
      gl.getUniformLocation(resources.screen, 'uScale'),
      rect.width / window.width,
      rect.height / window.height,
    );
    gl.bindVertexArray(resources.vertices);
    gl.drawArrays(gl.TRIANGLES, 0, TRIANGLE_VERTICES);
  }

  /** Removes the listeners and deletes every GL object. */
  dispose(): void {
    this.canvas.removeEventListener('webglcontextlost', this.onLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onRestored);
    const resources = this.resources;
    if (resources !== null) {
      const { gl } = resources;
      gl.deleteProgram(resources.decode);
      gl.deleteProgram(resources.screen);
      gl.deleteVertexArray(resources.vertices);
      gl.deleteTexture(resources.frame);
      gl.deleteTexture(resources.palette);
      gl.deleteTexture(resources.decoded);
      gl.deleteFramebuffer(resources.framebuffer);
    }
    this.resources = null;
  }

  private build(): Resources {
    const gl = this.canvas.getContext('webgl2', CONTEXT_ATTRIBUTES);
    if (gl === null) {
      throw new Error('the canvas has no WebGL2 context');
    }
    const resources: Resources = {
      gl,
      decode: link(gl, DECODE_SHADER),
      screen: link(gl, SCREEN_SHADER),
      vertices: gl.createVertexArray(),
      frame: texture(gl, gl.NEAREST),
      palette: texture(gl, gl.NEAREST),
      decoded: texture(gl, gl.LINEAR),
      framebuffer: gl.createFramebuffer(),
      frameWidth: 0,
      frameHeight: 0,
      window: null,
    };
    this.uploadPalette(resources);
    return resources;
  }

  private uploadPalette(resources: Resources): void {
    const { gl } = resources;
    gl.activeTexture(gl.TEXTURE0 + PALETTE_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, resources.palette);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, COLOURS, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, paletteTexels(this.palette));
  }

  private upload(frame: IndexFrame): void {
    const resources = this.resources;
    if (resources === null) {
      return;
    }
    const { gl } = resources;
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.activeTexture(gl.TEXTURE0 + FRAME_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, resources.frame);
    if (frame.width === resources.frameWidth && frame.height === resources.frameHeight) {
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, frame.width, frame.height, gl.RED, gl.UNSIGNED_BYTE, frame.pixels);
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, frame.width, frame.height, 0, gl.RED, gl.UNSIGNED_BYTE, frame.pixels);
      resources.frameWidth = frame.width;
      resources.frameHeight = frame.height;
    }
    const window = visibleWindow(frame.model);
    const stored = resources.window;
    if (stored === null || stored.width !== window.width || stored.height !== window.height) {
      gl.activeTexture(gl.TEXTURE0 + DECODED_UNIT);
      gl.bindTexture(gl.TEXTURE_2D, resources.decoded);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, window.width, window.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, resources.framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, resources.decoded, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    resources.window = window;
    this.decode(resources, window);
  }

  private decode(resources: Resources, window: FrameWindow): void {
    const { gl } = resources;
    gl.bindFramebuffer(gl.FRAMEBUFFER, resources.framebuffer);
    gl.viewport(0, 0, window.width, window.height);
    gl.useProgram(resources.decode);
    gl.activeTexture(gl.TEXTURE0 + FRAME_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, resources.frame);
    gl.activeTexture(gl.TEXTURE0 + PALETTE_UNIT);
    gl.bindTexture(gl.TEXTURE_2D, resources.palette);
    gl.uniform1i(gl.getUniformLocation(resources.decode, 'uFrame'), FRAME_UNIT);
    gl.uniform1i(gl.getUniformLocation(resources.decode, 'uPalette'), PALETTE_UNIT);
    gl.uniform4i(
      gl.getUniformLocation(resources.decode, 'uWindow'),
      window.left,
      window.top,
      window.width,
      window.height,
    );
    gl.bindVertexArray(resources.vertices);
    gl.drawArrays(gl.TRIANGLES, 0, TRIANGLE_VERTICES);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  private fitCanvas(): void {
    const width = Math.round(this.canvas.clientWidth * devicePixelRatio);
    const height = Math.round(this.canvas.clientHeight * devicePixelRatio);
    if (width > 0 && height > 0 && (width !== this.canvas.width || height !== this.canvas.height)) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  }
}

/**
 * Runs an animation-frame loop that shows each new frame of `source`, and returns the function that stops it. Each tick
 * asks for the next one first, so a frame the source or the presenter refuses throws to the page and the loop goes on.
 */
export function present(presenter: Presenter, source: FrameSource): () => void {
  let handle = 0;
  const tick = (): void => {
    handle = requestAnimationFrame(tick);
    const frame = source.take();
    if (frame !== null) {
      presenter.show(frame);
    } else {
      presenter.draw();
    }
  };
  handle = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(handle);
}
