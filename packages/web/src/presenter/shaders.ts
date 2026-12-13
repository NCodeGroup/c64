// Copyright © NCode Group
// SPDX-License-Identifier: GPL-3.0-or-later

// The presenter's shaders, GLSL ES 3.00 (docs/designs/emulator-design.md, section 8).

/** Draws one triangle over the viewport from `gl_VertexID`, with `vUv` from (0, 0) to (1, 1) across the viewport. */
export const VERTEX_SHADER = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

/** The decode pass: looks the colour index of each pixel of the visible window up in the palette texture. */
export const DECODE_SHADER = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uFrame;
uniform sampler2D uPalette;
uniform ivec4 uWindow;
out vec4 colour;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 source = ivec2(uWindow.x + p.x, uWindow.y + uWindow.w - 1 - p.y);
  int index = int(texelFetch(uFrame, source, 0).r * 255.0 + 0.5) & 15;
  colour = texelFetch(uPalette, ivec2(index, 0), 0);
}
`;

/**
 * The screen pass: scales the decoded window into the letterbox. It keeps each pixel's middle a flat colour and blends
 * only a band of one device pixel at its edges.
 */
export const SCREEN_SHADER = `#version 300 es
precision highp float;
uniform sampler2D uDecoded;
uniform vec2 uSize;
uniform vec2 uScale;
in vec2 vUv;
out vec4 colour;
void main() {
  vec2 texel = vUv * uSize;
  vec2 base = floor(texel);
  vec2 offset = fract(texel) - 0.5;
  vec2 range = max(0.5 - 0.5 / uScale, 0.0);
  vec2 f = (offset - clamp(offset, -range, range)) * uScale + 0.5;
  colour = texture(uDecoded, (base + f) / uSize);
}
`;
